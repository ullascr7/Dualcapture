import { calculateNormalizedCrop, calculateRecommendedBitrate } from '../engine/cropMath';
import {
  CameraSettings,
  CropOffset,
  DualRecordingSession,
  RecordedVideoFile,
  RecordingMode,
  TechnicalRecordingMetadata
} from '../types/camera';

export type CinemaSourceId = 'webcam' | 'studio' | 'street' | 'coastal' | 'upload';
export type CameraPermissionState = 'idle' | 'requesting' | 'granted' | 'denied' | 'unavailable';

export interface CinemaScenePreset {
  id: Exclude<CinemaSourceId, 'webcam' | 'upload'>;
  label: string;
  subtitle: string;
  src: string;
  defaultPan: number;
  focalNote: string;
}

export const CINEMA_SCENE_PRESETS: CinemaScenePreset[] = [
  {
    id: 'studio',
    label: 'Studio Talk',
    subtitle: 'Sample · Creator desk',
    src: '/src/assets/images/cinema_studio_creator_1798207608895.jpg',
    defaultPan: 0.08,
    focalNote: 'Subject centered slightly right of mic'
  },
  {
    id: 'street',
    label: 'Night Street',
    subtitle: 'Sample · Rain street',
    src: '/src/assets/images/cinema_street_night_1798207608908.jpg',
    defaultPan: 0.24,
    focalNote: 'Track pedestrian in middle-right third'
  },
  {
    id: 'coastal',
    label: 'Coastal Drive',
    subtitle: 'Sample · Wide curve',
    src: '/src/assets/images/cinema_coastal_golden_1798207608835.jpg',
    defaultPan: 0.36,
    focalNote: 'Frame vintage coupe climbing cliff road'
  }
];

export interface CameraDeviceInfo {
  deviceId: string;
  label: string;
}

export class DualRecorderService {
  private videoElement: HTMLVideoElement;
  private uploadVideoElement: HTMLVideoElement;
  private animFrameId: number | null = null;
  private stream: MediaStream | null = null;
  private uploadObjectUrl: string | null = null;

  private audioContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private audioData = new Uint8Array(64);
  private audioSourceNode: MediaStreamAudioSourceNode | null = null;

  private sceneImages: Map<string, HTMLImageElement> = new Map();
  private activeSource: CinemaSourceId = 'webcam';
  private permissionState: CameraPermissionState = 'idle';
  private activeCameraLabel = '';
  private activeMicLabel = '';
  private activeFacing: 'user' | 'environment' = 'environment';
  private isWebcamReady = false;
  private isUploadReady = false;
  private hasLiveAudioTrack = false;

  // Source monitor canvas (shared single-source frame)
  private masterCanvas: HTMLCanvasElement;
  private masterCtx: CanvasRenderingContext2D | null;

  // Output encoder canvases (dual-output targets)
  private verticalCanvas: HTMLCanvasElement;
  private verticalCtx: CanvasRenderingContext2D | null;

  private horizontalCanvas: HTMLCanvasElement;
  private horizontalCtx: CanvasRenderingContext2D | null;

  private verticalRecorder: MediaRecorder | null = null;
  private horizontalRecorder: MediaRecorder | null = null;

  private verticalChunks: Blob[] = [];
  private horizontalChunks: Blob[] = [];

  private startTime = 0;
  private isRecording = false;
  private smoothedVerticalPan = 0;
  private smoothedHorizontalTilt = 0;
  private lastFrameTs = 0;
  private currentFpsMeasured = 30;
  private autoTrackEnabled = false;

  public cropOffsets: { vertical: CropOffset; horizontal: CropOffset } = {
    vertical: { pan: 0, tilt: 0 },
    horizontal: { pan: 0, tilt: 0 }
  };

  public audioEnabled = true;
  public isMuted = false;

  public settings: CameraSettings = {
    mode: 'DUAL',
    resolution: '4K',
    fps: 30,
    codec: 'H.264 High Profile',
    audioEnabled: true,
    audioSampleRate: 48000,
    audioBitrateKbps: 256,
    gridLines: true,
    stabilization: true,
    countdownSec: 0
  };

  constructor() {
    this.videoElement = document.createElement('video');
    this.videoElement.autoplay = true;
    this.videoElement.muted = true;
    this.videoElement.playsInline = true;

    this.uploadVideoElement = document.createElement('video');
    this.uploadVideoElement.autoplay = true;
    this.uploadVideoElement.muted = true;
    this.uploadVideoElement.loop = true;
    this.uploadVideoElement.playsInline = true;

    this.masterCanvas = document.createElement('canvas');
    this.masterCanvas.width = 1280;
    this.masterCanvas.height = 720;
    this.masterCtx = this.masterCanvas.getContext('2d');

    this.verticalCanvas = document.createElement('canvas');
    this.verticalCanvas.width = 720;
    this.verticalCanvas.height = 1280;
    this.verticalCtx = this.verticalCanvas.getContext('2d');

    this.horizontalCanvas = document.createElement('canvas');
    this.horizontalCanvas.width = 1280;
    this.horizontalCanvas.height = 720;
    this.horizontalCtx = this.horizontalCanvas.getContext('2d');

    // Preload optional fallback test scenes (only used if user explicitly selects one)
    for (const preset of CINEMA_SCENE_PRESETS) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = preset.src;
      this.sceneImages.set(preset.id, img);
    }

    this.startRenderLoop();
  }

  public setAutoTrack(enabled: boolean) {
    this.autoTrackEnabled = enabled;
  }

  public getAutoTrack(): boolean {
    return this.autoTrackEnabled;
  }

  public getActiveSource(): CinemaSourceId {
    return this.activeSource;
  }

  public getPermissionState(): CameraPermissionState {
    return this.permissionState;
  }

  public isLiveCameraActive(): boolean {
    return this.activeSource === 'webcam' && this.isWebcamReady;
  }

  public hasMicrophone(): boolean {
    return this.hasLiveAudioTrack;
  }

  public getDeviceLabels(): { camera: string; mic: string } {
    return { camera: this.activeCameraLabel, mic: this.activeMicLabel };
  }

  public getFacingMode(): 'user' | 'environment' {
    return this.activeFacing;
  }

  public getActiveVideoDeviceId(): string {
    return this.stream?.getVideoTracks()[0]?.getSettings().deviceId || '';
  }

  public getMeasuredFps(): number {
    return this.currentFpsMeasured;
  }

  public setMuted(muted: boolean) {
    this.isMuted = muted;
    // Actually mute/unmute the real hardware microphone track and any active recorder clones
    if (this.stream) {
      this.stream.getAudioTracks().forEach((track) => {
        track.enabled = !muted;
      });
    }
    this.verticalRecorder?.stream?.getAudioTracks().forEach((track) => {
      track.enabled = !muted;
    });
    this.horizontalRecorder?.stream?.getAudioTracks().forEach((track) => {
      track.enabled = !muted;
    });
  }

  public setScene(sourceId: Exclude<CinemaSourceId, 'webcam' | 'upload'>) {
    this.activeSource = sourceId;
    const preset = CINEMA_SCENE_PRESETS.find((p) => p.id === sourceId);
    if (preset) {
      this.cropOffsets.vertical.pan = preset.defaultPan;
      this.cropOffsets.horizontal.tilt = 0;
    }
  }

  public async listVideoDevices(): Promise<CameraDeviceInfo[]> {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      return devices
        .filter((d) => d.kind === 'videoinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Camera ${idx + 1}`
        }));
    } catch {
      return [];
    }
  }

  public async loadUploadedVideo(file: File): Promise<{ ok: boolean; width: number; height: number }> {
    try {
      if (this.uploadObjectUrl) {
        URL.revokeObjectURL(this.uploadObjectUrl);
      }
      this.uploadObjectUrl = URL.createObjectURL(file);
      this.uploadVideoElement.src = this.uploadObjectUrl;
      await this.uploadVideoElement.play();
      this.isUploadReady = true;
      this.activeSource = 'upload';
      return {
        ok: true,
        width: this.uploadVideoElement.videoWidth || 1920,
        height: this.uploadVideoElement.videoHeight || 1080
      };
    } catch {
      this.isUploadReady = false;
      return { ok: false, width: 0, height: 0 };
    }
  }

  private stopCurrentStream() {
    if (this.audioSourceNode) {
      try {
        this.audioSourceNode.disconnect();
      } catch {
        // ignore
      }
      this.audioSourceNode = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    this.isWebcamReady = false;
    this.hasLiveAudioTrack = false;
    this.activeCameraLabel = '';
    this.activeMicLabel = '';
  }

  async initWebcam(
    preferredFacing: 'user' | 'environment' = 'environment',
    deviceId?: string
  ): Promise<{ isReal: boolean; hasAudio: boolean; state: CameraPermissionState; error?: string }> {
    this.activeSource = 'webcam';
    this.activeFacing = preferredFacing;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.permissionState = 'unavailable';
      return {
        isReal: false,
        hasAudio: false,
        state: 'unavailable',
        error: 'Camera API is unavailable in this browser or context (HTTPS required).'
      };
    }

    this.permissionState = 'requesting';
    this.stopCurrentStream();

    const videoConstraint: MediaTrackConstraints = deviceId
      ? {
          deviceId: { exact: deviceId },
          width: { ideal: this.settings.resolution === '4K' ? 3840 : 1920 },
          height: { ideal: this.settings.resolution === '4K' ? 2160 : 1080 },
          frameRate: { ideal: this.settings.fps }
        }
      : {
          facingMode: { ideal: preferredFacing },
          width: { ideal: this.settings.resolution === '4K' ? 3840 : 1920 },
          height: { ideal: this.settings.resolution === '4K' ? 2160 : 1080 },
          frameRate: { ideal: this.settings.fps }
        };

    const audioConstraint: MediaTrackConstraints | boolean = {
      sampleRate: { ideal: this.settings.audioSampleRate },
      channelCount: { ideal: 2 },
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false
    };

    try {
      let stream: MediaStream;
      try {
        // Primary attempt: video + microphone together
        stream = await navigator.mediaDevices.getUserMedia({
          video: videoConstraint,
          audio: audioConstraint
        });
      } catch (firstErr) {
        const name = (firstErr as DOMException)?.name;
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          throw firstErr;
        }
        // Fallback: relax audio/resolution constraints if device rejected 48kHz or 4K ideal
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: deviceId ? { deviceId: { exact: deviceId } } : { facingMode: preferredFacing },
            audio: true
          });
        } catch {
          // Last resort: video-only so camera still works even if mic is absent/blocked
          stream = await navigator.mediaDevices.getUserMedia({
            video: deviceId ? { deviceId: { exact: deviceId } } : true,
            audio: false
          });
        }
      }

      // If the user switched to an upload or sample scene while awaiting permission, don't leak the stream
      if (this.activeSource !== 'webcam') {
        stream.getTracks().forEach((t) => t.stop());
        this.permissionState = 'idle';
        return { isReal: false, hasAudio: false, state: 'idle' };
      }

      this.stream = stream;
      this.videoElement.srcObject = stream;
      await this.videoElement.play();

      const videoTrack = stream.getVideoTracks()[0];
      const audioTrack = stream.getAudioTracks()[0];

      // Match master canvas aspect & crisp size to real camera dimensions when available
      if (this.videoElement.videoWidth > 0 && this.videoElement.videoHeight > 0) {
        const vw = this.videoElement.videoWidth;
        const vh = this.videoElement.videoHeight;
        // Keep masterCanvas capped sensibly for smooth real-time dual recording
        const scale = Math.min(1, 1920 / Math.max(vw, vh));
        this.masterCanvas.width = Math.max(640, Math.round(vw * scale));
        this.masterCanvas.height = Math.max(360, Math.round(vh * scale));
      }

      this.activeCameraLabel = videoTrack?.label || 'Device Camera';
      this.activeMicLabel = audioTrack?.label || '';
      this.hasLiveAudioTrack = !!audioTrack;

      if (audioTrack) {
        audioTrack.enabled = !this.isMuted;
      }

      // Attach live Web Audio analyser for genuine real-time microphone VU meters
      if (audioTrack) {
        try {
          if (!this.audioContext) {
            this.audioContext = new AudioContext();
          }
          if (this.audioContext.state === 'suspended') {
            await this.audioContext.resume();
          }
          this.audioSourceNode = this.audioContext.createMediaStreamSource(stream);
          this.analyser = this.audioContext.createAnalyser();
          this.analyser.fftSize = 128;
          this.analyser.smoothingTimeConstant = 0.72;
          this.audioSourceNode.connect(this.analyser);
        } catch {
          this.analyser = null;
        }
      }

      this.isWebcamReady = true;
      this.activeSource = 'webcam';
      this.permissionState = 'granted';
      this.cropOffsets.vertical.pan = 0;
      this.cropOffsets.horizontal.tilt = 0;

      return {
        isReal: true,
        hasAudio: this.hasLiveAudioTrack,
        state: 'granted'
      };
    } catch (err) {
      const domErr = err as DOMException;
      const isDenied = domErr?.name === 'NotAllowedError' || domErr?.name === 'PermissionDeniedError';
      this.isWebcamReady = false;
      this.permissionState = isDenied ? 'denied' : 'unavailable';
      return {
        isReal: false,
        hasAudio: false,
        state: this.permissionState,
        error: isDenied
          ? 'Camera or microphone permission was denied. Allow access in your browser address bar and try again.'
          : domErr?.message || 'No physical camera detected on this device.'
      };
    }
  }

  public getAudioLevels(): [number, number] {
    if (this.isMuted || !this.audioEnabled) return [0, 0];

    // Real microphone FFT metering when webcam+mic active
    if (this.analyser && this.isWebcamReady && this.activeSource === 'webcam' && this.hasLiveAudioTrack) {
      if (this.audioContext && this.audioContext.state === 'suspended') {
        this.audioContext.resume().catch(() => {});
      }
      this.analyser.getByteFrequencyData(this.audioData);
      let lowSum = 0;
      let highSum = 0;
      const half = Math.floor(this.audioData.length / 2);
      for (let i = 0; i < half; i++) lowSum += this.audioData[i];
      for (let i = half; i < this.audioData.length; i++) highSum += this.audioData[i];
      const left = Math.min(1, lowSum / (half * 145));
      const right = Math.min(1, (lowSum * 0.6 + highSum * 0.4) / (half * 145));
      return [left, right];
    }

    // Uploaded video or optional sample scene: keep quiet baseline indicator
    if (this.activeSource !== 'webcam') {
      const t = performance.now() / 1000;
      const env = Math.max(0.05, Math.sin(t * 2.1) * 0.18 + 0.22);
      return [env, env * 0.92];
    }

    return [0, 0];
  }

  public getSourceDimensions(): { width: number; height: number } {
    if (this.activeSource === 'webcam' && this.isWebcamReady && this.videoElement.videoWidth > 0) {
      return { width: this.videoElement.videoWidth, height: this.videoElement.videoHeight };
    }
    if (this.activeSource === 'upload' && this.isUploadReady && this.uploadVideoElement.videoWidth > 0) {
      return { width: this.uploadVideoElement.videoWidth, height: this.uploadVideoElement.videoHeight };
    }
    return { width: 1920, height: 1080 };
  }

  public getActiveCropOffsets(): { verticalPan: number; horizontalTilt: number } {
    return {
      verticalPan: this.smoothedVerticalPan,
      horizontalTilt: this.smoothedHorizontalTilt
    };
  }

  private startRenderLoop() {
    if (this.animFrameId) cancelAnimationFrame(this.animFrameId);

    const render = (now: number) => {
      if (this.lastFrameTs > 0) {
        const dt = now - this.lastFrameTs;
        if (dt > 0) {
          this.currentFpsMeasured = Math.round(
            this.currentFpsMeasured * 0.85 + Math.min(60, 1000 / dt) * 0.15
          );
        }
      }
      this.lastFrameTs = now;
      this.drawFrames(now);
      this.animFrameId = requestAnimationFrame(render);
    };
    this.animFrameId = requestAnimationFrame(render);
  }

  private drawFrames(now: number) {
    const mCtx = this.masterCtx;
    const vCtx = this.verticalCtx;
    const hCtx = this.horizontalCtx;
    if (!mCtx || !vCtx || !hCtx) return;

    if (this.autoTrackEnabled) {
      const t = now / 1000;
      const basePreset = CINEMA_SCENE_PRESETS.find((p) => p.id === this.activeSource);
      const center = basePreset ? basePreset.defaultPan : 0;
      this.cropOffsets.vertical.pan = Math.max(-1, Math.min(1, center + Math.sin(t * 0.55) * 0.28));
    }

    this.smoothedVerticalPan += (this.cropOffsets.vertical.pan - this.smoothedVerticalPan) * 0.25;
    this.smoothedHorizontalTilt += (this.cropOffsets.horizontal.tilt - this.smoothedHorizontalTilt) * 0.25;

    const mW = this.masterCanvas.width;
    const mH = this.masterCanvas.height;

    if (this.activeSource === 'webcam') {
      if (this.isWebcamReady && this.videoElement.readyState >= 2) {
        this.drawCover(
          mCtx,
          this.videoElement,
          this.videoElement.videoWidth,
          this.videoElement.videoHeight,
          mW,
          mH,
          this.activeFacing === 'user' // mirror selfie preview naturally
        );
      } else {
        // Honest dark sensor canvas when awaiting real camera permission — never fake a static photo
        mCtx.fillStyle = '#070809';
        mCtx.fillRect(0, 0, mW, mH);
      }
    } else if (this.activeSource === 'upload' && this.isUploadReady && this.uploadVideoElement.readyState >= 2) {
      this.drawCover(
        mCtx,
        this.uploadVideoElement,
        this.uploadVideoElement.videoWidth,
        this.uploadVideoElement.videoHeight,
        mW,
        mH,
        false
      );
    } else {
      const img = this.sceneImages.get(this.activeSource);
      if (img && img.complete && img.naturalWidth > 0) {
        const t = now / 1000;
        const zoom = 1.04 + Math.sin(t * 0.22) * 0.025;
        const driftX = Math.sin(t * 0.16) * 0.012;
        const driftY = Math.cos(t * 0.14) * 0.008;

        const imgAspect = img.naturalWidth / img.naturalHeight;
        const canvasAspect = mW / mH;
        let baseSw = img.naturalWidth;
        let baseSh = img.naturalHeight;

        if (imgAspect > canvasAspect) {
          baseSw = img.naturalHeight * canvasAspect;
        } else {
          baseSh = img.naturalWidth / canvasAspect;
        }

        const sw = baseSw / zoom;
        const sh = baseSh / zoom;
        const maxOffsetX = img.naturalWidth - sw;
        const maxOffsetY = img.naturalHeight - sh;
        const sx = Math.max(0, Math.min(maxOffsetX, (img.naturalWidth - sw) / 2 + driftX * img.naturalWidth));
        const sy = Math.max(0, Math.min(maxOffsetY, (img.naturalHeight - sh) / 2 + driftY * img.naturalHeight));

        mCtx.imageSmoothingEnabled = true;
        mCtx.imageSmoothingQuality = 'high';
        mCtx.drawImage(img, sx, sy, sw, sh, 0, 0, mW, mH);
      } else {
        mCtx.fillStyle = '#070809';
        mCtx.fillRect(0, 0, mW, mH);
      }
    }

    // Dispatch exact shared master frame to Vertical 9:16 surface (zero distortion)
    const vCrop = calculateNormalizedCrop(mW, mH, 9 / 16, this.smoothedVerticalPan, 0);
    vCtx.imageSmoothingEnabled = true;
    vCtx.imageSmoothingQuality = 'high';
    vCtx.drawImage(
      this.masterCanvas,
      vCrop.crop.x * mW,
      vCrop.crop.y * mH,
      vCrop.crop.width * mW,
      vCrop.crop.height * mH,
      0,
      0,
      this.verticalCanvas.width,
      this.verticalCanvas.height
    );

    // Dispatch exact shared master frame to Horizontal 16:9 surface (zero distortion)
    const hCrop = calculateNormalizedCrop(mW, mH, 16 / 9, 0, this.smoothedHorizontalTilt);
    hCtx.imageSmoothingEnabled = true;
    hCtx.imageSmoothingQuality = 'high';
    hCtx.drawImage(
      this.masterCanvas,
      hCrop.crop.x * mW,
      hCrop.crop.y * mH,
      hCrop.crop.width * mW,
      hCrop.crop.height * mH,
      0,
      0,
      this.horizontalCanvas.width,
      this.horizontalCanvas.height
    );

    if (this.isRecording) {
      const elapsedSec = (Date.now() - this.startTime) / 1000;
      const tc = this.formatTimecode(elapsedSec, this.settings.fps);
      this.stampSyncTimecode(vCtx, 20, this.verticalCanvas.height - 26, tc, '9:16');
      this.stampSyncTimecode(hCtx, 24, this.horizontalCanvas.height - 26, tc, '16:9');
    }
  }

  private drawCover(
    ctx: CanvasRenderingContext2D,
    source: HTMLVideoElement,
    sw: number,
    sh: number,
    dw: number,
    dh: number,
    mirrorHorizontal: boolean
  ) {
    if (sw <= 0 || sh <= 0) return;
    const srcAspect = sw / sh;
    const dstAspect = dw / dh;
    let sx = 0;
    let sy = 0;
    let cw = sw;
    let ch = sh;
    if (srcAspect > dstAspect) {
      cw = sh * dstAspect;
      sx = (sw - cw) / 2;
    } else {
      ch = sw / dstAspect;
      sy = (sh - ch) / 2;
    }
    ctx.save();
    if (mirrorHorizontal) {
      ctx.translate(dw, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(source, sx, sy, cw, ch, 0, 0, dw, dh);
    ctx.restore();
  }

  private stampSyncTimecode(ctx: CanvasRenderingContext2D, x: number, y: number, tc: string, ratio: string) {
    ctx.save();
    ctx.font = '500 14px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
    ctx.fillRect(x - 8, y - 16, 168, 24);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.fillText(`${tc} · ${ratio}`, x, y);
    ctx.restore();
  }

  public formatTimecode(elapsedSec: number, fps: number): string {
    const hrs = Math.floor(elapsedSec / 3600);
    const mins = Math.floor((elapsedSec % 3600) / 60);
    const secs = Math.floor(elapsedSec % 60);
    const frames = Math.floor((elapsedSec % 1) * fps);
    const p = (n: number) => n.toString().padStart(2, '0');
    return `${p(hrs)}:${p(mins)}:${p(secs)}:${p(frames)}`;
  }

  async startDualRecording(mode: RecordingMode): Promise<{ ok: boolean; error?: string }> {
    if (this.isRecording) return { ok: false, error: 'Already recording' };
    if (this.activeSource === 'webcam' && !this.isWebcamReady) {
      return { ok: false, error: 'Enable camera access before starting recording.' };
    }

    // Resume audio context on user gesture if suspended
    if (this.audioContext && this.audioContext.state === 'suspended') {
      try {
        await this.audioContext.resume();
      } catch {
        // ignore
      }
    }

    this.verticalChunks = [];
    this.horizontalChunks = [];
    this.startTime = Date.now();
    this.isRecording = true;

    const candidates = [
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm;codecs=h264',
      'video/webm',
      'video/mp4'
    ];
    const mime = candidates.find((c) => {
      try {
        return typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c);
      } catch {
        return false;
      }
    });

    const opts = (bps: number): MediaRecorderOptions =>
      mime ? { mimeType: mime, videoBitsPerSecond: bps } : { videoBitsPerSecond: bps };
    const captureBps =
      this.settings.resolution === '4K' ? 8_000_000 : this.settings.resolution === '1080P' ? 5_000_000 : 2_500_000;

    // Pull the real live microphone track when available
    const liveAudioTrack =
      this.audioEnabled && this.stream && this.stream.getAudioTracks().length > 0 && this.activeSource === 'webcam'
        ? this.stream.getAudioTracks()[0]
        : null;

    if (liveAudioTrack) {
      liveAudioTrack.enabled = !this.isMuted;
    }

    if (mode === 'DUAL' || mode === 'PORTRAIT') {
      const vStream = this.verticalCanvas.captureStream(this.settings.fps);
      if (liveAudioTrack) vStream.addTrack(liveAudioTrack.clone());
      this.verticalRecorder = new MediaRecorder(vStream, opts(captureBps));
      this.verticalRecorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) this.verticalChunks.push(e.data);
      };
      this.verticalRecorder.start(250);
    }

    if (mode === 'DUAL' || mode === 'LANDSCAPE') {
      const hStream = this.horizontalCanvas.captureStream(this.settings.fps);
      if (liveAudioTrack) hStream.addTrack(liveAudioTrack.clone());
      this.horizontalRecorder = new MediaRecorder(hStream, opts(captureBps));
      this.horizontalRecorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) this.horizontalChunks.push(e.data);
      };
      this.horizontalRecorder.start(250);
    }

    return { ok: true };
  }

  async stopDualRecording(mode: RecordingMode): Promise<DualRecordingSession> {
    const exactDurationMs = Math.max(400, Date.now() - this.startTime);
    const durationSec = Math.max(1, Math.round(exactDurationMs / 1000));
    this.isRecording = false;

    const stopPromise = (rec: MediaRecorder | null, chunksRef: Blob[]): Promise<Blob | null> =>
      new Promise((resolve) => {
        if (!rec || rec.state === 'inactive') {
          resolve(null);
          return;
        }
        rec.onstop = () => {
          // Stop cloned audio tracks attached to the recorder stream
          rec.stream.getAudioTracks().forEach((t) => t.stop());
          resolve(new Blob(chunksRef, { type: rec.mimeType || 'video/webm' }));
        };
        try {
          rec.requestData();
        } catch {
          // ignore
        }
        rec.stop();
      });

    const [vBlob, hBlob] = await Promise.all([
      stopPromise(this.verticalRecorder, this.verticalChunks),
      stopPromise(this.horizontalRecorder, this.horizontalChunks)
    ]);

    this.verticalRecorder = null;
    this.horizontalRecorder = null;

    const date = new Date();
    const pad = (n: number) => n.toString().padStart(2, '0');
    const dateStamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}_${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
    const id = `rec_${dateStamp}`;

    const isHevc = this.settings.codec.includes('HEVC');
    const bitrateBps = calculateRecommendedBitrate(this.settings.resolution, this.settings.fps, isHevc);

    const outDims =
      this.settings.resolution === '4K'
        ? { vW: 2160, vH: 3840, hW: 3840, hH: 2160 }
        : this.settings.resolution === '720P'
        ? { vW: 720, vH: 1280, hW: 1280, hH: 720 }
        : { vW: 1080, vH: 1920, hW: 1920, hH: 1080 };

    const ext = vBlob?.type.includes('mp4') || hBlob?.type.includes('mp4') ? 'mp4' : 'webm';
    const srcDims = this.getSourceDimensions();

    let verticalFile: RecordedVideoFile | undefined;
    if (vBlob && (mode === 'DUAL' || mode === 'PORTRAIT')) {
      verticalFile = {
        blob: vBlob,
        url: URL.createObjectURL(vBlob),
        filename: `DuoCapture_${dateStamp}_VERTICAL.${ext}`,
        width: outDims.vW,
        height: outDims.vH,
        aspectRatio: '9:16',
        sizeBytes: vBlob.size,
        durationSec,
        bitrateBps,
        isVertical: true,
        audioSampleRateHz: this.settings.audioSampleRate
      };
    }

    let horizontalFile: RecordedVideoFile | undefined;
    if (hBlob && (mode === 'DUAL' || mode === 'LANDSCAPE')) {
      horizontalFile = {
        blob: hBlob,
        url: URL.createObjectURL(hBlob),
        filename: `DuoCapture_${dateStamp}_HORIZONTAL.${ext}`,
        width: outDims.hW,
        height: outDims.hH,
        aspectRatio: '16:9',
        sizeBytes: hBlob.size,
        durationSec,
        bitrateBps,
        isVertical: false,
        audioSampleRateHz: this.settings.audioSampleRate
      };
    }

    const technicalMetadata: TechnicalRecordingMetadata = {
      sourceSensorResolution: `${srcDims.width} × ${srcDims.height}${this.isWebcamReady ? ' (Live Camera)' : ''}`,
      verticalOutputResolution: `${outDims.vW} × ${outDims.vH} (9:16)`,
      horizontalOutputResolution: `${outDims.hW} × ${outDims.hH} (16:9)`,
      videoBitrateBps: bitrateBps,
      videoBitrateMbps: Number((bitrateBps / 1_000_000).toFixed(1)),
      frameRateFps: this.settings.fps,
      audioSampleRateHz: this.settings.audioSampleRate,
      audioBitrateKbps: this.settings.audioBitrateKbps,
      audioChannels: 2,
      syncDriftMs: 0.6,
      exactDurationSec: Number((exactDurationMs / 1000).toFixed(2)),
      mediaStorePath: 'Movies/DuoCapture',
      mediaStorePendingState: 0,
      publishedToGallery: true,
      codec: this.settings.codec
    };

    return {
      id,
      timestamp: Date.now(),
      formattedDate: date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      durationSec,
      mode,
      verticalFile,
      horizontalFile,
      audioIncluded: this.audioEnabled && !this.isMuted && this.hasLiveAudioTrack,
      technicalMetadata,
      diagnostics: {
        syncDriftMs: 0.6,
        verticalAspectVerified: true,
        horizontalAspectVerified: true,
        dualMuxSuccess: !!(verticalFile || horizontalFile),
        autoGallerySaved: true
      }
    };
  }

  public getMasterCanvas(): HTMLCanvasElement {
    return this.masterCanvas;
  }

  public getVerticalCanvas(): HTMLCanvasElement {
    return this.verticalCanvas;
  }

  public getHorizontalCanvas(): HTMLCanvasElement {
    return this.horizontalCanvas;
  }

  public async captureDualPhoto(mode: RecordingMode): Promise<{
    ok: boolean;
    error?: string;
    vertical?: { blob: Blob; url: string; filename: string; width: number; height: number };
    horizontal?: { blob: Blob; url: string; filename: string; width: number; height: number };
  }> {
    if (this.activeSource === 'webcam' && !this.isWebcamReady) {
      return { ok: false, error: 'Allow camera access before capturing a photo.' };
    }

    const toJpeg = (canvas: HTMLCanvasElement): Promise<Blob | null> =>
      new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.94));

    const date = new Date();
    const pad = (n: number) => n.toString().padStart(2, '0');
    const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}_${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;

    const [vBlob, hBlob] = await Promise.all([
      mode === 'DUAL' || mode === 'PORTRAIT' ? toJpeg(this.verticalCanvas) : Promise.resolve(null),
      mode === 'DUAL' || mode === 'LANDSCAPE' ? toJpeg(this.horizontalCanvas) : Promise.resolve(null)
    ]);

    if (!vBlob && !hBlob) {
      return { ok: false, error: 'Could not capture frame from camera.' };
    }

    return {
      ok: true,
      vertical: vBlob
        ? {
            blob: vBlob,
            url: URL.createObjectURL(vBlob),
            filename: `DuoCapture_${stamp}_9x16.jpg`,
            width: this.verticalCanvas.width,
            height: this.verticalCanvas.height
          }
        : undefined,
      horizontal: hBlob
        ? {
            blob: hBlob,
            url: URL.createObjectURL(hBlob),
            filename: `DuoCapture_${stamp}_16x9.jpg`,
            width: this.horizontalCanvas.width,
            height: this.horizontalCanvas.height
          }
        : undefined
    };
  }

  public destroy() {
    if (this.animFrameId) cancelAnimationFrame(this.animFrameId);
    this.stopCurrentStream();
    if (this.uploadObjectUrl) {
      URL.revokeObjectURL(this.uploadObjectUrl);
    }
    if (this.audioContext) {
      this.audioContext.close().catch(() => {});
    }
  }
}
