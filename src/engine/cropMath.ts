/**
 * DuoCapture Crop & Timestamp Engine
 * Core mathematical functions for calculating 9:16 and 16:9 crop matrices,
 * viewports, and monotonic timestamp alignment.
 */

export interface CropRect {
  x: number;      // normalized [0, 1] left
  y: number;      // normalized [0, 1] top
  width: number;  // normalized [0, 1] width
  height: number; // normalized [0, 1] height
}

export interface AspectCropResult {
  crop: CropRect;
  aspectRatio: number; // width / height
  scaleX: number;
  scaleY: number;
  offsetX: number;
  offsetY: number;
}

export type RecordingState = 
  | 'IDLE'
  | 'INITIALIZING'
  | 'RECORDING'
  | 'STOPPING'
  | 'FINALIZING'
  | 'COMPLETED'
  | 'ERROR';

export type RecordingMode = 'DUAL' | 'PORTRAIT' | 'LANDSCAPE';

/**
 * Calculates normalized UV crop rectangle from source camera dimensions
 * to target aspect ratio (9:16 for portrait, 16:9 for landscape),
 * clamped with pan/tilt offset [-1.0 to +1.0].
 *
 * @param sourceWidth Physical camera frame width (e.g., 3840 for 4K)
 * @param sourceHeight Physical camera frame height (e.g., 2160 for 4K)
 * @param targetAspect Target aspect ratio (e.g., 9/16 = 0.5625, 16/9 = 1.7778)
 * @param panOffset Horizontal shift [-1.0 to 1.0], 0 is centered
 * @param tiltOffset Vertical shift [-1.0 to 1.0], 0 is centered
 */
export function calculateNormalizedCrop(
  sourceWidth: number,
  sourceHeight: number,
  targetAspect: number,
  panOffset = 0,
  tiltOffset = 0
): AspectCropResult {
  if (sourceWidth <= 0 || sourceHeight <= 0 || targetAspect <= 0) {
    throw new Error('Invalid dimensions or target aspect');
  }

  const sourceAspect = sourceWidth / sourceHeight;
  let cropWidthNorm: number;
  let cropHeightNorm: number;

  if (sourceAspect > targetAspect) {
    // Source is wider than target: fit height, crop width (pillar-crop)
    cropHeightNorm = 1.0;
    cropWidthNorm = targetAspect / sourceAspect;
  } else {
    // Source is taller than target: fit width, crop height (letter-crop)
    cropWidthNorm = 1.0;
    cropHeightNorm = sourceAspect / targetAspect;
  }

  // Clamping pan & tilt so crop rect never exceeds [0, 1]
  const maxPan = (1.0 - cropWidthNorm) / 2.0;
  const maxTilt = (1.0 - cropHeightNorm) / 2.0;

  const clampedPan = Math.max(-1.0, Math.min(1.0, panOffset));
  const clampedTilt = Math.max(-1.0, Math.min(1.0, tiltOffset));

  const centerNormX = 0.5 + clampedPan * maxPan;
  const centerNormY = 0.5 + clampedTilt * maxTilt;

  const x = centerNormX - cropWidthNorm / 2.0;
  const y = centerNormY - cropHeightNorm / 2.0;

  return {
    crop: {
      x: Math.max(0, Math.min(1.0 - cropWidthNorm, x)),
      y: Math.max(0, Math.min(1.0 - cropHeightNorm, y)),
      width: cropWidthNorm,
      height: cropHeightNorm
    },
    aspectRatio: targetAspect,
    scaleX: cropWidthNorm,
    scaleY: cropHeightNorm,
    offsetX: clampedPan,
    offsetY: clampedTilt
  };
}

/**
 * Creates 4x4 OpenGL column-major transformation matrix that maps
 * external OES texture coordinates [0, 1] to cropped sub-region.
 */
export function generateGlCropMatrix(crop: CropRect): Float32Array {
  // OpenGL column-major matrix
  // [ sx   0   0   tx ]
  // [ 0   sy   0   ty ]
  // [ 0    0   1    0 ]
  // [ 0    0   0    1 ]
  const mat = new Float32Array(16);
  mat[0] = crop.width;
  mat[5] = crop.height;
  mat[10] = 1.0;
  mat[15] = 1.0;
  mat[12] = crop.x;
  mat[13] = crop.y;
  return mat;
}

/**
 * Validates timestamp synchronization between video frame presentation time
 * and audio sample presentation time against monotonic clock.
 *
 * @param videoPtsUs Video presentation timestamp in microseconds
 * @param audioPtsUs Audio presentation timestamp in microseconds
 * @param maxAllowedDriftUs Maximum allowable jitter (default 40ms = 40,000us)
 */
export function checkAudioVideoSync(
  videoPtsUs: number,
  audioPtsUs: number,
  maxAllowedDriftUs = 40000
): { inSync: boolean; driftUs: number; driftMs: number } {
  const driftUs = Math.abs(videoPtsUs - audioPtsUs);
  return {
    inSync: driftUs <= maxAllowedDriftUs,
    driftUs,
    driftMs: driftUs / 1000
  };
}

/**
 * State machine validator for DuoCapture recording pipeline.
 * Enforces valid transitions and prevents duplicate starts or invalid stops.
 */
export function transitionRecordingState(
  current: RecordingState,
  action: 'START' | 'INITIALIZED' | 'STOP' | 'MUX_DONE' | 'RESET' | 'FAIL'
): RecordingState {
  switch (current) {
    case 'IDLE':
      if (action === 'START') return 'INITIALIZING';
      break;
    case 'INITIALIZING':
      if (action === 'INITIALIZED') return 'RECORDING';
      if (action === 'FAIL') return 'ERROR';
      if (action === 'STOP') return 'STOPPING';
      break;
    case 'RECORDING':
      if (action === 'STOP') return 'STOPPING';
      if (action === 'FAIL') return 'ERROR';
      break;
    case 'STOPPING':
      if (action === 'MUX_DONE') return 'FINALIZING';
      if (action === 'FAIL') return 'ERROR';
      break;
    case 'FINALIZING':
      if (action === 'MUX_DONE') return 'COMPLETED';
      if (action === 'FAIL') return 'ERROR';
      break;
    case 'COMPLETED':
    case 'ERROR':
      if (action === 'RESET') return 'IDLE';
      break;
  }
  return current;
}

/**
 * Calculates optimal recommended hardware encoding bitrate (in bps)
 * based on output resolution, target frame rate, and video codec.
 */
export function calculateRecommendedBitrate(
  resolution: '4K' | '1080P' | '720P',
  fps: number,
  isHevc = false
): number {
  let baseBps: number;
  switch (resolution) {
    case '4K':
      baseBps = 35_000_000; // 35 Mbps at 30 fps
      break;
    case '1080P':
      baseBps = 16_000_000; // 16 Mbps at 30 fps
      break;
    case '720P':
    default:
      baseBps = 8_000_000;  // 8 Mbps at 30 fps
      break;
  }

  // Adjust for frame rate
  const fpsFactor = fps === 60 ? 1.35 : fps === 24 ? 0.85 : 1.0;
  // HEVC provides ~25-30% bitrate efficiency for equal perceptual quality
  const codecFactor = isHevc ? 0.78 : 1.0;

  return Math.round(baseBps * fpsFactor * codecFactor);
}

