export type RecordingMode = 'DUAL' | 'PORTRAIT' | 'LANDSCAPE';

export type VideoResolution = '4K' | '1080P' | '720P';

export type FrameRate = 24 | 30 | 60;

export type VideoCodec = 'H.264 High Profile' | 'HEVC (H.265)';

export interface CropOffset {
  pan: number;  // -1 to +1
  tilt: number; // -1 to +1
}

export interface RecordedVideoFile {
  blob: Blob;
  url: string;
  filename: string;
  width: number;
  height: number;
  aspectRatio: string;
  sizeBytes: number;
  durationSec: number;
  bitrateBps: number;
  isVertical: boolean;
  audioSampleRateHz: number;
}

export interface TechnicalRecordingMetadata {
  sourceSensorResolution: string;
  verticalOutputResolution: string;
  horizontalOutputResolution: string;
  videoBitrateBps: number;
  videoBitrateMbps: number;
  frameRateFps: number;
  audioSampleRateHz: number;
  audioBitrateKbps: number;
  audioChannels: number;
  syncDriftMs: number;
  exactDurationSec: number;
  mediaStorePath: string;
  mediaStorePendingState: number; // 1 during save, 0 when published
  publishedToGallery: boolean;
  codec: VideoCodec;
}

export interface DualRecordingSession {
  id: string;
  timestamp: number;
  formattedDate: string;
  durationSec: number;
  mode: RecordingMode;
  verticalFile?: RecordedVideoFile;
  horizontalFile?: RecordedVideoFile;
  audioIncluded: boolean;
  technicalMetadata: TechnicalRecordingMetadata;
  diagnostics: {
    syncDriftMs: number;
    verticalAspectVerified: boolean;
    horizontalAspectVerified: boolean;
    dualMuxSuccess: boolean;
    autoGallerySaved: boolean;
  };
}

export interface CameraSettings {
  mode: RecordingMode;
  resolution: VideoResolution;
  fps: FrameRate;
  codec: VideoCodec;
  audioEnabled: boolean;
  audioSampleRate: 48000 | 44100;
  audioBitrateKbps: 256 | 192 | 128;
  gridLines: boolean;
  stabilization: boolean;
  countdownSec: number;
}
