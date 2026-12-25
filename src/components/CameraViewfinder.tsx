import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  SlidersHorizontal,
  Camera,
  Mic,
  MicOff,
  SwitchCamera,
  Upload,
  AlertCircle,
  Loader2,
  Download,
  X,
  Grid3X3
} from 'lucide-react';
import {
  CameraDeviceInfo,
  CameraPermissionState,
  CinemaSourceId,
  DualRecorderService
} from '../services/dualRecorder';
import { triggerDownload } from '../services/zipExporter';
import { CameraSettings, DualRecordingSession, RecordingMode } from '../types/camera';

interface CameraViewfinderProps {
  recorder: DualRecorderService;
  settings: CameraSettings;
  onUpdateSettings: (settings: CameraSettings) => void;
  onRecordingCompleted: (session: DualRecordingSession) => void;
  onOpenGallery: () => void;
  onOpenSettings: () => void;
}

type CaptureKind = 'PHOTO' | 'VIDEO';

interface SavedPhotoToast {
  vertical?: { blob: Blob; url: string; filename: string };
  horizontal?: { blob: Blob; url: string; filename: string };
}

export const CameraViewfinder: React.FC<CameraViewfinderProps> = ({
  recorder,
  settings,
  onUpdateSettings,
  onRecordingCompleted,
  onOpenGallery,
  onOpenSettings
}) => {
  const mainCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pipCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewfinderRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [captureKind, setCaptureKind] = useState<CaptureKind>('VIDEO');
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [recStartWall, setRecStartWall] = useState(0);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [shutterFlash, setShutterFlash] = useState(false);
  const [photoToast, setPhotoToast] = useState<SavedPhotoToast | null>(null);
  const [swapMainAndPip, setSwapMainAndPip] = useState(false);

  const [activeSource, setActiveSource] = useState<CinemaSourceId>(recorder.getActiveSource());
  const [permState, setPermState] = useState<CameraPermissionState>(recorder.getPermissionState());
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [hasAudioTrack, setHasAudioTrack] = useState<boolean>(recorder.hasMicrophone());
  const [videoDevices, setVideoDevices] = useState<CameraDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>(recorder.getActiveVideoDeviceId());
  const [facing, setFacing] = useState<'user' | 'environment'>(recorder.getFacingMode());
  const [isMuted, setIsMuted] = useState(recorder.isMuted);

  const [isDraggingCrop, setIsDraggingCrop] = useState(false);
  const [vPan, setVPan] = useState(recorder.cropOffsets.vertical.pan);
  const [srcDims, setSrcDims] = useState(recorder.getSourceDimensions());
  const [audioLevel, setAudioLevel] = useState(0);

  const activateCamera = useCallback(
    async (targetFacing: 'user' | 'environment' = facing, deviceId?: string) => {
      setActiveSource('webcam');
      setPermState('requesting');
      setCameraError(null);

      const res = await recorder.initWebcam(targetFacing, deviceId);
      setPermState(res.state);
      setHasAudioTrack(res.hasAudio);
      setFacing(targetFacing);
      setSrcDims(recorder.getSourceDimensions());

      if (res.isReal) {
        const list = await recorder.listVideoDevices();
        setVideoDevices(list);
        setSelectedDeviceId(recorder.getActiveVideoDeviceId());
      } else if (res.error) {
        setCameraError(res.error);
      }
    },
    [facing, recorder]
  );

  // Immediately request real physical camera & microphone on mount
  useEffect(() => {
    if (
      !recorder.isLiveCameraActive() &&
      recorder.getActiveSource() === 'webcam' &&
      recorder.getPermissionState() === 'idle'
    ) {
      void activateCamera('environment');
    } else {
      setPermState(recorder.getPermissionState());
      setHasAudioTrack(recorder.hasMicrophone());
      setSrcDims(recorder.getSourceDimensions());
      if (recorder.isLiveCameraActive()) {
        setSelectedDeviceId(recorder.getActiveVideoDeviceId());
        void recorder.listVideoDevices().then(setVideoDevices);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep recorder settings synchronized
  useEffect(() => {
    recorder.settings = settings;
    recorder.audioEnabled = settings.audioEnabled;
  }, [settings, recorder]);

  // Which canvas goes to main viewfinder vs top-right PiP
  const showLandscapeMain =
    settings.mode === 'LANDSCAPE' || (settings.mode === 'DUAL' && swapMainAndPip);
  const showPip = settings.mode === 'DUAL';

  // Live 60fps canvas blitting from the shared camera engine
  useEffect(() => {
    let rafId = 0;
    let tick = 0;

    const loop = () => {
      const vSrc = recorder.getVerticalCanvas();
      const hSrc = recorder.getHorizontalCanvas();
      const primarySrc = showLandscapeMain ? hSrc : vSrc;
      const secondarySrc = showLandscapeMain ? vSrc : hSrc;

      if (mainCanvasRef.current) {
        const c = mainCanvasRef.current;
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.drawImage(primarySrc, 0, 0, c.width, c.height);
        }
      }

      if (pipCanvasRef.current && showPip) {
        const c = pipCanvasRef.current;
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.drawImage(secondarySrc, 0, 0, c.width, c.height);
        }
      }

      tick++;
      if (tick % 8 === 0) {
        const [l, r] = recorder.getAudioLevels();
        setAudioLevel(Math.max(l, r));
        if (recorder.isLiveCameraActive()) {
          const d = recorder.getSourceDimensions();
          setSrcDims((prev) =>
            prev.width !== d.width || prev.height !== d.height ? d : prev
          );
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [recorder, showLandscapeMain, showPip]);

  // Active recording timecode clock
  useEffect(() => {
    if (!isRecording) {
      setElapsedMs(0);
      return;
    }
    const id = window.setInterval(() => {
      setElapsedMs(Date.now() - recStartWall);
    }, 50);
    return () => window.clearInterval(id);
  }, [isRecording, recStartWall]);

  const startCaptureNow = async () => {
    setCameraError(null);
    const result = await recorder.startDualRecording(settings.mode);
    if (!result.ok) {
      setCameraError(result.error || 'Could not start recording.');
      return;
    }
    setRecStartWall(Date.now());
    setIsRecording(true);
  };

  const handlePhotoCapture = async () => {
    setCameraError(null);
    setShutterFlash(true);
    window.setTimeout(() => setShutterFlash(false), 180);

    const res = await recorder.captureDualPhoto(settings.mode);
    if (!res.ok) {
      setCameraError(res.error || 'Photo capture failed.');
      return;
    }

    if (res.vertical) triggerDownload(res.vertical.blob, res.vertical.filename);
    if (res.horizontal) triggerDownload(res.horizontal.blob, res.horizontal.filename);
    setPhotoToast({ vertical: res.vertical, horizontal: res.horizontal });
    window.setTimeout(() => {
      setPhotoToast((prev) => (prev?.vertical?.url === res.vertical?.url ? null : prev));
    }, 6000);
  };

  const handleShutterPress = async () => {
    if (countdown !== null) {
      setCountdown(null);
      return;
    }

    if (!isRecording && activeSource === 'webcam' && permState !== 'granted') {
      await activateCamera(facing);
      return;
    }

    if (captureKind === 'PHOTO') {
      await handlePhotoCapture();
      return;
    }

    if (!isRecording) {
      if (settings.countdownSec > 0) {
        let remaining = settings.countdownSec;
        setCountdown(remaining);
        const timer = window.setInterval(() => {
          remaining -= 1;
          if (remaining <= 0) {
            window.clearInterval(timer);
            setCountdown(null);
            void startCaptureNow();
          } else {
            setCountdown(remaining);
          }
        }, 1000);
      } else {
        await startCaptureNow();
      }
    } else {
      setIsRecording(false);
      const session = await recorder.stopDualRecording(settings.mode);
      onRecordingCompleted(session);
    }
  };

  const handleFlipCamera = () => {
    if (isRecording) return;
    if (videoDevices.length > 1) {
      const idx = videoDevices.findIndex((d) => d.deviceId === selectedDeviceId);
      const next = videoDevices[(idx + 1) % videoDevices.length];
      setSelectedDeviceId(next.deviceId);
      void activateCamera(facing === 'environment' ? 'user' : 'environment', next.deviceId);
    } else {
      const nextFacing = facing === 'environment' ? 'user' : 'environment';
      void activateCamera(nextFacing);
    }
  };

  const handleToggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    recorder.setMuted(next);
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCameraError(null);
    const res = await recorder.loadUploadedVideo(file);
    if (res.ok) {
      setActiveSource('upload');
      setSrcDims({ width: res.width, height: res.height });
    } else {
      setCameraError('Could not decode selected video clip. Try MP4 or WebM.');
    }
    e.target.value = '';
  };

  // Drag horizontally inside the 9:16 viewfinder to pan the crop window
  const panStartXRef = useRef(0);
  const panStartValRef = useRef(0);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (showLandscapeMain || (activeSource === 'webcam' && permState !== 'granted')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDraggingCrop(true);
    panStartXRef.current = e.clientX;
    panStartValRef.current = vPan;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingCrop) return;
    const width = viewfinderRef.current?.getBoundingClientRect().width || 360;
    const delta = (e.clientX - panStartXRef.current) / (width * 0.45);
    let next = Math.max(-1, Math.min(1, panStartValRef.current - delta));
    if (Math.abs(next) < 0.04) next = 0;
    setVPan(next);
    recorder.cropOffsets.vertical.pan = next;
  };

  const handlePointerUp = () => {
    setIsDraggingCrop(false);
  };

  const isCameraBlockedOrWaiting = activeSource === 'webcam' && permState !== 'granted';
  const isLiveReady =
    (activeSource === 'webcam' && permState === 'granted') || activeSource === 'upload';

  const audioStatusText = !isLiveReady
    ? 'Mic ready'
    : activeSource === 'webcam' && !hasAudioTrack
    ? 'No mic'
    : isMuted
    ? 'Muted'
    : `${settings.audioSampleRate / 1000} kHz live`;

  const modeOptions: { id: RecordingMode; label: string }[] = [
    { id: 'DUAL', label: 'Dual Output' },
    { id: 'PORTRAIT', label: '9:16 Only' },
    { id: 'LANDSCAPE', label: '16:9 Only' }
  ];

  const timecode = recorder.formatTimecode(elapsedMs / 1000, settings.fps);

  return (
    <div className="flex-1 w-full bg-[#090A0D] flex flex-col items-center justify-between overflow-x-hidden">
      <div
        className={`w-full flex-1 flex flex-col justify-between px-4 sm:px-5 pt-2 pb-5 transition-all duration-200 ${
          settings.mode === 'LANDSCAPE' ? 'max-w-[780px]' : 'max-w-[460px]'
        }`}
      >
        {/* Top Camera Utility Bar (mirrors reference layout) */}
        <div>
          <div className="flex items-center justify-between gap-3 h-11 border-b border-white/[0.08]">
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={onOpenGallery}
                aria-label="Open Vault recordings"
                title="Open Vault"
                className="w-9 h-9 -ml-1.5 rounded-lg flex items-center justify-center text-[#E4E4E7] hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={onOpenSettings}
                aria-label="Camera and audio settings"
                title="Rig Settings"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[#E4E4E7] hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                <SlidersHorizontal className="w-[18px] h-[18px]" />
              </button>
            </div>

            <div className="flex items-center gap-2 text-[11px] sm:text-xs font-mono-tech text-[#D4D4D8] truncate">
              {isRecording ? (
                <>
                  <span className="w-2 h-2 rounded-full bg-[#EF3B2D] animate-tally shrink-0" />
                  <span className="text-[#EF3B2D] font-semibold">REC</span>
                  <span className="text-white">{timecode}</span>
                </>
              ) : (
                <>
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      isLiveReady
                        ? isMuted
                          ? 'bg-[#F59E0B]'
                          : 'bg-[#22C55E]'
                        : 'bg-[#52525B]'
                    }`}
                  />
                  <span className="truncate">
                    {isLiveReady
                      ? `${srcDims.width}×${srcDims.height} · ${settings.fps} fps · ${audioStatusText}`
                      : permState === 'requesting'
                      ? 'Requesting camera…'
                      : `${settings.fps} fps · Camera off`}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Output Mode Segmented Control Pill */}
          <div
            role="tablist"
            aria-label="Recording format mode"
            className="mt-3.5 flex items-center p-1 rounded-full bg-[#111317] border border-white/[0.08]"
          >
            {modeOptions.map((item) => {
              const selected = settings.mode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  disabled={isRecording}
                  onClick={() => {
                    onUpdateSettings({ ...settings, mode: item.id });
                    if (item.id !== 'DUAL') setSwapMainAndPip(false);
                  }}
                  className={`flex-1 py-2 px-3 rounded-full text-xs sm:text-[13px] font-medium transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                    selected
                      ? 'bg-[#1D2129] text-white border border-white/[0.16] shadow-sm'
                      : 'text-[#8E929B] hover:text-white border border-transparent'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Center Hero Live Camera Viewfinder */}
        <div className="my-4 flex-1 flex items-center justify-center min-h-0">
          <div
            ref={viewfinderRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className={`relative w-full overflow-hidden rounded-[22px] bg-[#060709] select-none touch-none ${
              showLandscapeMain
                ? 'aspect-[16/9] max-h-[62vh] border-[1.5px] border-[#F59E0B]/85 shadow-[0_0_24px_rgba(245,158,11,0.16)]'
                : 'aspect-[9/16] max-h-[58vh] sm:max-h-[62vh] border border-white/[0.08] cursor-ew-resize'
            }`}
          >
            {/* Primary Live Camera Canvas */}
            <canvas
              ref={mainCanvasRef}
              width={showLandscapeMain ? 1280 : 720}
              height={showLandscapeMain ? 720 : 1280}
              className="w-full h-full object-cover block"
            />

            {/* Optional Rule of Thirds Grid */}
            {!isCameraBlockedOrWaiting && settings.gridLines && (
              <div className="absolute inset-0 pointer-events-none grid grid-cols-3 grid-rows-3 opacity-35">
                <div className="border-r border-b border-white/25" />
                <div className="border-r border-b border-white/25" />
                <div className="border-b border-white/25" />
                <div className="border-r border-b border-white/25" />
                <div className="border-r border-b border-white/25" />
                <div className="border-b border-white/25" />
                <div className="border-r border-b border-white/25" />
                <div className="border-r border-b border-white/25" />
                <div />
              </div>
            )}

            {/* Subtle Translucent Corner Framing Brackets (exact match to screenshot) */}
            {!isCameraBlockedOrWaiting && !showLandscapeMain && (
              <>
                <div
                  aria-hidden="true"
                  className="absolute top-3.5 left-3.5 w-7 h-7 border-t-[1.5px] border-l-[1.5px] border-white/45 rounded-tl-md pointer-events-none"
                />
                <div
                  aria-hidden="true"
                  className="absolute bottom-3.5 right-3.5 w-7 h-7 border-b-[1.5px] border-r-[1.5px] border-white/45 rounded-br-md pointer-events-none"
                />
              </>
            )}

            {/* Top-Right Picture-in-Picture Secondary Live Stream */}
            {!isCameraBlockedOrWaiting && showPip && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSwapMainAndPip((prev) => !prev);
                }}
                onPointerDown={(e) => e.stopPropagation()}
                title={`Tap to swap ${showLandscapeMain ? '9:16' : '16:9'} to main preview`}
                className={`absolute top-3 right-3 overflow-hidden rounded-xl bg-black transition-transform active:scale-95 cursor-pointer z-10 ${
                  showLandscapeMain
                    ? 'w-[22%] aspect-[9/16] border-[1.5px] border-[#22C55E] shadow-[0_0_20px_rgba(34,197,94,0.28)]'
                    : 'w-[44%] aspect-[16/9] border-[1.5px] border-[#F59E0B] shadow-[0_0_20px_rgba(245,158,11,0.28)]'
                }`}
              >
                <canvas
                  ref={pipCanvasRef}
                  width={showLandscapeMain ? 180 : 320}
                  height={showLandscapeMain ? 320 : 180}
                  className="w-full h-full object-cover block"
                />
                <span
                  className={`absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/65 backdrop-blur-sm text-[10px] font-mono-tech font-medium leading-none ${
                    showLandscapeMain ? 'text-[#4ADE80]' : 'text-[#FBBF24]'
                  }`}
                >
                  {showLandscapeMain ? '9:16' : '16:9'}
                </span>
              </button>
            )}

            {/* Bottom-Left Active Ratio Label */}
            {!isCameraBlockedOrWaiting && (
              <span
                className={`absolute bottom-3 left-3 px-2.5 py-1 rounded-md bg-black/60 backdrop-blur-sm text-[11px] font-mono-tech font-medium leading-none pointer-events-none ${
                  showLandscapeMain ? 'text-[#FBBF24]' : 'text-[#4ADE80]'
                }`}
              >
                {showLandscapeMain ? '16:9' : '9:16'}
              </span>
            )}

            {/* Pan Indicator (only while actively dragging 9:16 crop) */}
            {!isCameraBlockedOrWaiting && isDraggingCrop && !showLandscapeMain && (
              <div className="absolute top-3.5 left-1/2 -translate-x-1/2 px-2.5 py-1 rounded-full bg-black/70 backdrop-blur-sm text-[11px] font-mono-tech text-white pointer-events-none">
                Crop {vPan === 0 ? 'Center' : `${vPan > 0 ? '+' : ''}${Math.round(vPan * 100)}%`}
              </div>
            )}

            {/* Subtle Live Mic Activity Bar (top-center when active & unmuted in Video mode) */}
            {!isCameraBlockedOrWaiting && isRecording && hasAudioTrack && !isMuted && (
              <div className="absolute bottom-3.5 left-1/2 -translate-x-1/2 flex items-center gap-1 pointer-events-none">
                {Array.from({ length: 5 }).map((_, i) => {
                  const active = audioLevel >= (i + 1) * 0.16;
                  return (
                    <span
                      key={i}
                      className="w-1 rounded-full transition-all duration-75"
                      style={{
                        height: active ? `${6 + i * 2}px` : '4px',
                        backgroundColor: active
                          ? i === 4
                            ? '#F59E0B'
                            : '#4ADE80'
                          : 'rgba(255,255,255,0.25)'
                      }}
                    />
                  );
                })}
              </div>
            )}

            {/* Countdown Overlay */}
            {countdown !== null && (
              <div className="absolute inset-0 bg-black/50 flex items-center justify-center pointer-events-none z-20">
                <span className="font-display text-7xl font-semibold text-white tabular-nums">
                  {countdown}
                </span>
              </div>
            )}

            {/* Photo Shutter Flash */}
            {shutterFlash && (
              <div className="absolute inset-0 bg-white/85 pointer-events-none z-30" />
            )}

            {/* Honest Camera & Mic Permission Overlay (never displays a baked fake image) */}
            {isCameraBlockedOrWaiting && (
              <div className="absolute inset-0 bg-[#07080B] flex flex-col items-center justify-center p-6 text-center z-20">
                {permState === 'requesting' ? (
                  <div className="space-y-3 max-w-[260px]">
                    <Loader2 className="w-7 h-7 text-[#F59E0B] animate-spin mx-auto" />
                    <h2 className="font-display text-base font-medium text-white">
                      Waiting for camera access
                    </h2>
                    <p className="text-xs text-[#8E929B] leading-relaxed">
                      Allow camera and microphone permissions in your browser to start the live dual viewfinder.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4 max-w-[280px]">
                    <div className="w-12 h-12 rounded-full bg-[#15181F] border border-white/10 flex items-center justify-center mx-auto">
                      {permState === 'denied' || permState === 'unavailable' ? (
                        <AlertCircle className="w-5 h-5 text-[#F59E0B]" />
                      ) : (
                        <Camera className="w-5 h-5 text-white" />
                      )}
                    </div>
                    <div className="space-y-1.5">
                      <h2 className="font-display text-lg font-semibold text-white">
                        {permState === 'denied'
                          ? 'Camera permission blocked'
                          : permState === 'unavailable'
                          ? 'No camera detected'
                          : 'Enable camera & mic'}
                      </h2>
                      <p className="text-xs text-[#8E929B] leading-relaxed">
                        {cameraError ||
                          'Use your live camera and microphone to capture synchronized 9:16 and 16:9 photos or video.'}
                      </p>
                    </div>
                    <div className="flex flex-col gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => void activateCamera(facing)}
                        className="w-full py-2.5 px-4 rounded-full bg-[#EF3B2D] hover:bg-[#DC2626] text-white text-xs font-semibold transition-colors cursor-pointer"
                      >
                        {permState === 'denied' ? 'Retry Camera Access' : 'Allow Camera & Mic'}
                      </button>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="w-full py-2 px-4 rounded-full bg-[#15181F] hover:bg-[#1D2129] text-[#D4D4D8] text-xs font-medium border border-white/10 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>Upload Video Instead</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Photo Saved Confirmation Toast inside viewfinder */}
            {photoToast && (
              <div className="absolute inset-x-3 bottom-12 bg-[#111317]/95 backdrop-blur-md border border-white/12 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 z-20 animate-surface-enter">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-white">
                    {photoToast.vertical && photoToast.horizontal
                      ? 'Saved 9:16 & 16:9 photos'
                      : photoToast.vertical
                      ? 'Saved 9:16 photo'
                      : 'Saved 16:9 photo'}
                  </p>
                  <div className="flex items-center gap-3 mt-0.5 text-[11px]">
                    {photoToast.vertical && (
                      <button
                        type="button"
                        onClick={() => triggerDownload(photoToast.vertical!.blob, photoToast.vertical!.filename)}
                        className="text-[#4ADE80] hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <Download className="w-3 h-3" />
                        9:16
                      </button>
                    )}
                    {photoToast.horizontal && (
                      <button
                        type="button"
                        onClick={() => triggerDownload(photoToast.horizontal!.blob, photoToast.horizontal!.filename)}
                        className="text-[#FBBF24] hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <Download className="w-3 h-3" />
                        16:9
                      </button>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPhotoToast(null)}
                  className="p-1 text-[#8E929B] hover:text-white cursor-pointer"
                  aria-label="Dismiss"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Bottom Capture Mode Switcher & Iconic Shutter Row */}
        <div className="pt-1 pb-2 flex flex-col items-center gap-4">
          {cameraError && !isCameraBlockedOrWaiting && (
            <p className="text-[11px] text-[#F59E0B] text-center">{cameraError}</p>
          )}

          {/* PHOTO | VIDEO Switcher */}
          <div className="flex items-center justify-center gap-6" role="tablist" aria-label="Capture type">
            {(['PHOTO', 'VIDEO'] as CaptureKind[]).map((kind) => {
              const active = captureKind === kind;
              return (
                <button
                  key={kind}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  disabled={isRecording}
                  onClick={() => setCaptureKind(kind)}
                  className={`text-xs sm:text-[13px] font-medium tracking-[0.08em] transition-colors cursor-pointer disabled:opacity-45 ${
                    active ? 'text-white' : 'text-[#7C8088] hover:text-[#D4D4D8]'
                  }`}
                >
                  {kind}
                </button>
              );
            })}
          </div>

          {/* Shutter + Quiet Flanking Utility Controls */}
          <div className="w-full flex items-center justify-between px-4">
            {/* Left subtle utility controls: Mic Mute & Grid */}
            <div className="flex items-center gap-2 min-w-[84px]">
              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
                title={isMuted ? 'Unmute microphone' : 'Mute microphone'}
                className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                  isMuted
                    ? 'bg-[#EF3B2D]/18 text-[#EF3B2D]'
                    : 'bg-[#14161B] text-[#A1A1AA] hover:text-white'
                }`}
              >
                {isMuted ? <MicOff className="w-[18px] h-[18px]" /> : <Mic className="w-[18px] h-[18px]" />}
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ ...settings, gridLines: !settings.gridLines })}
                aria-label="Toggle rule of thirds grid"
                title="Grid lines"
                className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                  settings.gridLines
                    ? 'bg-[#F59E0B]/15 text-[#FBBF24]'
                    : 'bg-[#14161B] text-[#A1A1AA] hover:text-white'
                }`}
              >
                <Grid3X3 className="w-[17px] h-[17px]" />
              </button>
            </div>

            {/* Iconic Dual-Ring Shutter Button */}
            <button
              type="button"
              onClick={() => void handleShutterPress()}
              aria-label={
                isRecording
                  ? 'Stop recording'
                  : captureKind === 'PHOTO'
                  ? 'Capture dual photo'
                  : isCameraBlockedOrWaiting
                  ? 'Enable camera and microphone'
                  : 'Start dual recording'
              }
              className={`relative w-[78px] h-[78px] rounded-full flex items-center justify-center border-[2.5px] border-white/85 transition-transform duration-150 cursor-pointer active:scale-95 ${
                captureKind === 'VIDEO'
                  ? 'shadow-[0_0_28px_rgba(239,59,45,0.34)]'
                  : 'shadow-[0_0_20px_rgba(255,255,255,0.16)]'
              }`}
            >
              {captureKind === 'VIDEO' ? (
                isRecording ? (
                  <span className="w-7 h-7 rounded-[6px] bg-[#EF3B2D] transition-all duration-150" />
                ) : (
                  <span className="w-[62px] h-[62px] rounded-full bg-[#EF3B2D] hover:bg-[#E03224] transition-colors duration-150" />
                )
              ) : (
                <span className="w-[62px] h-[62px] rounded-full bg-white hover:bg-[#E4E4E7] transition-colors duration-150" />
              )}
            </button>

            {/* Right subtle utility controls: Upload clip & Flip Camera */}
            <div className="flex items-center justify-end gap-2 min-w-[84px]">
              <button
                type="button"
                disabled={isRecording}
                onClick={() => fileInputRef.current?.click()}
                aria-label="Upload video clip"
                title="Upload video clip"
                className="w-10 h-10 rounded-full bg-[#14161B] text-[#A1A1AA] hover:text-white flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40"
              >
                <Upload className="w-[17px] h-[17px]" />
              </button>
              <button
                type="button"
                disabled={isRecording || isCameraBlockedOrWaiting}
                onClick={handleFlipCamera}
                aria-label="Switch camera"
                title="Switch front/rear camera"
                className="w-10 h-10 rounded-full bg-[#14161B] text-[#A1A1AA] hover:text-white flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40"
              >
                <SwitchCamera className="w-[18px] h-[18px]" />
              </button>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="video/*"
            onChange={handleUploadFile}
            className="hidden"
          />
        </div>
      </div>
    </div>
  );
};
