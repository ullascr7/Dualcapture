import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Grid3X3,
  Upload,
  Camera,
  SlidersHorizontal,
  Crosshair,
  RotateCcw,
  Maximize2,
  MoveHorizontal,
  Volume2,
  Scan,
  SwitchCamera,
  AlertCircle,
  Loader2
} from 'lucide-react';
import {
  CameraDeviceInfo,
  CameraPermissionState,
  CINEMA_SCENE_PRESETS,
  CinemaSourceId,
  DualRecorderService
} from '../services/dualRecorder';
import { calculateRecommendedBitrate } from '../engine/cropMath';
import { CameraSettings, DualRecordingSession, FrameRate, RecordingMode, VideoResolution } from '../types/camera';

interface CameraViewfinderProps {
  recorder: DualRecorderService;
  settings: CameraSettings;
  onUpdateSettings: (settings: CameraSettings) => void;
  onRecordingCompleted: (session: DualRecordingSession) => void;
  onOpenFraming: () => void;
  onOpenSettings: () => void;
}

export const CameraViewfinder: React.FC<CameraViewfinderProps> = ({
  recorder,
  settings,
  onUpdateSettings,
  onRecordingCompleted,
  onOpenFraming,
  onOpenSettings
}) => {
  const monitorCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const miniVertRef = useRef<HTMLCanvasElement | null>(null);
  const miniHorizRef = useRef<HTMLCanvasElement | null>(null);
  const monitorContainerRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isRecording, setIsRecording] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [activeSource, setActiveSource] = useState<CinemaSourceId>(recorder.getActiveSource());
  const [permState, setPermState] = useState<CameraPermissionState>(recorder.getPermissionState());
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [hasAudioTrack, setHasAudioTrack] = useState<boolean>(recorder.hasMicrophone());
  const [deviceLabels, setDeviceLabels] = useState(recorder.getDeviceLabels());
  const [videoDevices, setVideoDevices] = useState<CameraDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>(recorder.getActiveVideoDeviceId());
  const [facing, setFacing] = useState<'user' | 'environment'>(recorder.getFacingMode());

  const [isMuted, setIsMuted] = useState(recorder.isMuted);
  const [autoTrack, setAutoTrack] = useState(recorder.getAutoTrack());
  const [isDraggingCrop, setIsDraggingCrop] = useState(false);
  const [vPan, setVPan] = useState(recorder.cropOffsets.vertical.pan);
  const [audioLevels, setAudioLevels] = useState<[number, number]>([0, 0]);
  const [recStartWall, setRecStartWall] = useState(0);
  const [countdown, setCountdown] = useState<number | null>(null);

  const activateCamera = useCallback(
    async (targetFacing: 'user' | 'environment' = facing, deviceId?: string) => {
      setActiveSource('webcam');
      setPermState('requesting');
      setCameraError(null);

      const res = await recorder.initWebcam(targetFacing, deviceId);
      setPermState(res.state);
      setHasAudioTrack(res.hasAudio);
      setDeviceLabels(recorder.getDeviceLabels());
      setFacing(targetFacing);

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

  // Immediately request real physical camera & microphone on first mount
  useEffect(() => {
    if (!recorder.isLiveCameraActive() && recorder.getActiveSource() === 'webcam' && recorder.getPermissionState() === 'idle') {
      void activateCamera('environment');
    } else {
      setPermState(recorder.getPermissionState());
      setHasAudioTrack(recorder.hasMicrophone());
      setDeviceLabels(recorder.getDeviceLabels());
      if (recorder.isLiveCameraActive()) {
        setSelectedDeviceId(recorder.getActiveVideoDeviceId());
        void recorder.listVideoDevices().then(setVideoDevices);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync settings into engine
  useEffect(() => {
    recorder.settings = settings;
    recorder.audioEnabled = settings.audioEnabled;
  }, [settings, recorder]);

  // Live compositor loop: master monitor + simultaneous 9:16 & 16:9 mini-monitors + real microphone VU bars
  useEffect(() => {
    let rafId = 0;
    let meterTick = 0;

    const loop = () => {
      const mSrc = recorder.getMasterCanvas();
      const vSrc = recorder.getVerticalCanvas();
      const hSrc = recorder.getHorizontalCanvas();

      if (monitorCanvasRef.current) {
        const ctx = monitorCanvasRef.current.getContext('2d');
        if (ctx) {
          ctx.drawImage(mSrc, 0, 0, monitorCanvasRef.current.width, monitorCanvasRef.current.height);
        }
      }
      if (miniVertRef.current) {
        const ctx = miniVertRef.current.getContext('2d');
        if (ctx) {
          ctx.drawImage(vSrc, 0, 0, miniVertRef.current.width, miniVertRef.current.height);
        }
      }
      if (miniHorizRef.current) {
        const ctx = miniHorizRef.current.getContext('2d');
        if (ctx) {
          ctx.drawImage(hSrc, 0, 0, miniHorizRef.current.width, miniHorizRef.current.height);
        }
      }

      meterTick++;
      if (meterTick % 3 === 0) {
        setAudioLevels(recorder.getAudioLevels());
        if (recorder.getAutoTrack()) {
          setVPan(recorder.cropOffsets.vertical.pan);
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [recorder]);

  // Recording timecode clock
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

  const handleToggleRecord = async () => {
    if (countdown !== null) {
      setCountdown(null);
      return;
    }

    // If user clicks record while on webcam without permission yet, request permission first
    if (!isRecording && activeSource === 'webcam' && permState !== 'granted') {
      await activateCamera(facing);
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
    const nextFacing = facing === 'environment' ? 'user' : 'environment';
    void activateCamera(nextFacing);
  };

  const handleSelectScene = (sceneId: Exclude<CinemaSourceId, 'webcam' | 'upload'>) => {
    setCameraError(null);
    recorder.setScene(sceneId);
    setActiveSource(sceneId);
    setVPan(recorder.cropOffsets.vertical.pan);
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCameraError(null);
    const res = await recorder.loadUploadedVideo(file);
    if (res.ok) {
      setActiveSource('upload');
    } else {
      setCameraError('Could not decode selected video clip. Try MP4 or WebM.');
    }
    e.target.value = '';
  };

  // Direct pointer drag manipulation for 9:16 vertical crop box on the monitor
  const updatePanFromPointer = (clientX: number) => {
    const rect = monitorContainerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const relX = (clientX - rect.left) / rect.width;
    const cropWidthFrac = 9 / 16 / (16 / 9);
    const maxPanFrac = (1 - cropWidthFrac) / 2;
    let pan = (relX - 0.5) / maxPanFrac;
    pan = Math.max(-1, Math.min(1, pan));
    if (Math.abs(pan) < 0.04) pan = 0;
    if (autoTrack) {
      setAutoTrack(false);
      recorder.setAutoTrack(false);
    }
    setVPan(pan);
    recorder.cropOffsets.vertical.pan = pan;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (settings.mode === 'LANDSCAPE' || (activeSource === 'webcam' && permState !== 'granted')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDraggingCrop(true);
    updatePanFromPointer(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingCrop) return;
    updatePanFromPointer(e.clientX);
  };

  const handlePointerUp = () => {
    setIsDraggingCrop(false);
  };

  const handleToggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    recorder.setMuted(next);
  };

  const handleToggleAutoTrack = () => {
    const next = !autoTrack;
    setAutoTrack(next);
    recorder.setAutoTrack(next);
  };

  const isCameraBlockedOrWaiting = activeSource === 'webcam' && permState !== 'granted';
  const cropWidthPct = (9 / 16 / (16 / 9)) * 100;
  const cropLeftPct = 50 + vPan * ((100 - cropWidthPct) / 2) - cropWidthPct / 2;

  const isHevc = settings.codec.includes('HEVC');
  const bitrateBps = calculateRecommendedBitrate(settings.resolution, settings.fps, isHevc);
  const bitrateMbps = Number((bitrateBps / 1_000_000).toFixed(1));
  const estMbPerMinSingle = Math.round((bitrateBps * 60) / 8 / 1_000_000);
  const estMbPerMinTotal = settings.mode === 'DUAL' ? estMbPerMinSingle * 2 : estMbPerMinSingle;

  const timecode = recorder.formatTimecode(elapsedMs / 1000, settings.fps);
  const srcDims = recorder.getSourceDimensions();
  const vuBars = 12;

  return (
    <div className="w-full max-w-[1440px] mx-auto px-5 sm:px-8 py-6 lg:py-8 space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white text-balance">
            Live dual-format camera
          </h1>
          <p className="text-sm text-[#A1A1AA] mt-1">
            {activeSource === 'webcam' && permState === 'granted'
              ? `${deviceLabels.camera || 'Active camera'} · ${hasAudioTrack ? deviceLabels.mic || 'Microphone connected' : 'Video only (no mic)'}`
              : 'Records your real camera and microphone into synchronized 9:16 vertical and 16:9 widescreen files.'}
          </p>
        </div>

        <div className="flex items-center gap-4 text-xs text-[#A1A1AA] font-mono-tech shrink-0">
          <span>{srcDims.width}×{srcDims.height}</span>
          <span aria-hidden="true">·</span>
          <span>{settings.fps} fps</span>
          <span aria-hidden="true">·</span>
          <span>
            {!hasAudioTrack
              ? 'Mic off'
              : isMuted
              ? 'Mic muted'
              : `${settings.audioSampleRate / 1000} kHz live`}
          </span>
        </div>
      </div>

      {/* Main Asymmetric Cinema Desk */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Live Camera Viewfinder */}
        <div className="lg:col-span-8 flex flex-col gap-3">
          <div
            ref={monitorContainerRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className={`relative w-full aspect-[16/9] rounded-xl overflow-hidden bg-[#070809] border border-white/[0.1] select-none touch-none ${
              !isCameraBlockedOrWaiting && settings.mode !== 'LANDSCAPE' ? 'cursor-ew-resize' : 'cursor-default'
            }`}
          >
            {/* Shared Master Sensor Feed */}
            <canvas
              ref={monitorCanvasRef}
              width={1280}
              height={720}
              className="w-full h-full object-cover block"
            />

            {/* Honest Camera & Microphone Permission Overlay (never fakes a static photo as camera) */}
            {isCameraBlockedOrWaiting && (
              <div className="absolute inset-0 bg-[#070809]/95 flex flex-col items-center justify-center p-6 text-center z-20">
                {permState === 'requesting' ? (
                  <div className="space-y-3 max-w-md">
                    <Loader2 className="w-8 h-8 text-[#F59E0B] animate-spin mx-auto" />
                    <h2 className="font-display text-lg font-medium text-white">
                      Waiting for camera and microphone permission
                    </h2>
                    <p className="text-xs text-[#A1A1AA] leading-relaxed">
                      Approve the browser prompt to start streaming your live camera and microphone into both 9:16 and 16:9 recorders.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4 max-w-md">
                    <div className="w-12 h-12 rounded-full bg-[#171A1E] border border-white/10 flex items-center justify-center mx-auto">
                      {permState === 'denied' || permState === 'unavailable' ? (
                        <AlertCircle className="w-6 h-6 text-[#F59E0B]" />
                      ) : (
                        <Camera className="w-6 h-6 text-white" />
                      )}
                    </div>
                    <div className="space-y-1.5">
                      <h2 className="font-display text-xl font-semibold text-white">
                        {permState === 'denied'
                          ? 'Camera permission blocked'
                          : permState === 'unavailable'
                          ? 'No camera available on this device'
                          : 'Enable camera and microphone'}
                      </h2>
                      <p className="text-xs text-[#A1A1AA] leading-relaxed">
                        {cameraError ||
                          'DuoCapture needs your physical camera and microphone to capture live synchronized 9:16 and 16:9 video.'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => void activateCamera(facing)}
                        className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#E53935] hover:bg-[#DC2626] text-white text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <Camera className="w-4 h-4" />
                        <span>{permState === 'denied' ? 'Retry Camera Access' : 'Allow Camera & Mic'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#171A1E] hover:bg-[#1F2329] text-white text-xs font-medium border border-white/10 transition-colors cursor-pointer"
                      >
                        <Upload className="w-4 h-4" />
                        <span>Upload Video</span>
                      </button>
                    </div>

                    <p className="text-[11px] text-[#71717A] pt-2">
                      No webcam attached? Use Upload Video above or pick an optional sample scene below to test crop framing.
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Optical Framing Guides (active whenever a live camera, clip, or scene is streaming) */}
            {!isCameraBlockedOrWaiting && (
              <>
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background:
                      'linear-gradient(to bottom, rgba(0,0,0,0.5) 0%, rgba(0,0,0,0) 20%, rgba(0,0,0,0) 78%, rgba(0,0,0,0.6) 100%)'
                  }}
                />

                <div className="absolute inset-0 pointer-events-none">
                  {settings.gridLines && (
                    <div className="absolute inset-0 grid grid-cols-3 grid-rows-3">
                      <div className="border-r border-b border-white/[0.14]" />
                      <div className="border-r border-b border-white/[0.14]" />
                      <div className="border-b border-white/[0.14]" />
                      <div className="border-r border-b border-white/[0.14]" />
                      <div className="border-r border-b border-white/[0.14]" />
                      <div className="border-b border-white/[0.14]" />
                      <div className="border-r border-b border-white/[0.14]" />
                      <div className="border-r border-b border-white/[0.14]" />
                      <div />
                    </div>
                  )}

                  {settings.mode !== 'LANDSCAPE' && (
                    <>
                      <div
                        className="absolute top-0 bottom-0 left-0 bg-black/38"
                        style={{ width: `${Math.max(0, cropLeftPct)}%` }}
                      />
                      <div
                        className="absolute top-0 bottom-0 right-0 bg-black/38"
                        style={{ width: `${Math.max(0, 100 - (cropLeftPct + cropWidthPct))}%` }}
                      />
                    </>
                  )}

                  {settings.mode !== 'PORTRAIT' && (
                    <div className="absolute inset-2 border border-[#F59E0B]/45 rounded-sm">
                      <span className="absolute top-2 left-2.5 text-[11px] font-mono-tech text-[#F59E0B]">
                        16:9
                      </span>
                    </div>
                  )}

                  {settings.mode !== 'LANDSCAPE' && (
                    <div
                      className="absolute top-0 bottom-0 border-x border-[#22C55E]"
                      style={{
                        left: `${cropLeftPct}%`,
                        width: `${cropWidthPct}%`
                      }}
                    >
                      <div className="absolute top-2 left-2 w-3.5 h-3.5 border-t-2 border-l-2 border-[#22C55E]" />
                      <div className="absolute top-2 right-2 w-3.5 h-3.5 border-t-2 border-r-2 border-[#22C55E]" />
                      <div className="absolute bottom-2 left-2 w-3.5 h-3.5 border-b-2 border-l-2 border-[#22C55E]" />
                      <div className="absolute bottom-2 right-2 w-3.5 h-3.5 border-b-2 border-r-2 border-[#22C55E]" />

                      <div
                        className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 transition-opacity ${
                          Math.abs(vPan) < 0.04 ? 'opacity-90' : 'opacity-40'
                        }`}
                      >
                        <Crosshair className="w-4 h-4 text-[#22C55E]" />
                      </div>

                      <div className="absolute bottom-3 inset-x-0 flex justify-center">
                        <span className="flex items-center gap-1.5 text-[11px] font-mono-tech text-[#22C55E]">
                          <MoveHorizontal className="w-3 h-3" />
                          9:16 · {vPan === 0 ? 'CENTER' : `${vPan > 0 ? '+' : ''}${Math.round(vPan * 100)}%`}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Top Optical Readout */}
                <div className="absolute top-4 inset-x-5 flex items-center justify-between text-xs font-mono-tech pointer-events-none">
                  <div className="flex items-center gap-3">
                    {isRecording ? (
                      <span className="flex items-center gap-2 text-[#E53935] font-semibold">
                        <span className="w-2 h-2 rounded-full bg-[#E53935] animate-tally" />
                        REC
                      </span>
                    ) : (
                      <span className="text-white/85">
                        {activeSource === 'webcam'
                          ? 'LIVE CAMERA'
                          : activeSource === 'upload'
                          ? 'UPLOADED CLIP'
                          : 'SAMPLE SCENE'}
                      </span>
                    )}
                    <span className="text-white font-medium">{timecode}</span>
                  </div>

                  <div className="flex items-center gap-4 text-white/80">
                    <span>{settings.codec === 'HEVC (H.265)' ? 'HEVC' : 'H.264'}</span>
                    <span>{bitrateMbps} Mbps</span>
                  </div>
                </div>

                {countdown !== null && (
                  <div className="absolute inset-0 bg-black/50 flex items-center justify-center pointer-events-none z-10">
                    <span className="font-display text-8xl font-semibold text-white tabular-nums">
                      {countdown}
                    </span>
                  </div>
                )}

                {/* Bottom Live Microphone VU Meter */}
                <div className="absolute bottom-4 inset-x-5 flex items-center justify-between pointer-events-none">
                  <div className="flex items-center gap-3">
                    <span className="text-[11px] font-mono-tech text-white/80 flex items-center gap-1.5">
                      {isMuted || !hasAudioTrack ? (
                        <MicOff className="w-3.5 h-3.5 text-[#E53935]" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5 text-[#22C55E]" />
                      )}
                      {isMuted
                        ? 'MIC MUTED'
                        : activeSource === 'webcam' && !hasAudioTrack
                        ? 'NO MIC'
                        : `${settings.audioSampleRate / 1000} kHz`}
                    </span>
                    <div className="flex flex-col gap-[3px]" aria-label="Live microphone level meter">
                      {[0, 1].map((ch) => (
                        <div key={ch} className="flex items-center gap-[2px]">
                          {Array.from({ length: vuBars }).map((_, idx) => {
                            const threshold = (idx + 1) / vuBars;
                            const active = !isMuted && audioLevels[ch] >= threshold * 0.85;
                            const color = idx >= 10 ? '#E53935' : idx >= 8 ? '#F59E0B' : '#22C55E';
                            return (
                              <span
                                key={idx}
                                className="w-2 h-[3px] rounded-[1px]"
                                style={{
                                  backgroundColor: active ? color : 'rgba(255,255,255,0.16)'
                                }}
                              />
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  </div>

                  <span className="text-[11px] font-mono-tech text-white/70 hidden sm:inline">
                    {settings.mode !== 'LANDSCAPE'
                      ? 'Drag frame to reposition 9:16 crop'
                      : 'Full 16:9 native capture'}
                  </span>
                </div>
              </>
            )}
          </div>

          {/* Source & Device Selector Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={isRecording}
                onClick={() => void activateCamera(facing)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                  activeSource === 'webcam'
                    ? 'bg-[#171A1E] text-white border border-white/20'
                    : 'text-[#A1A1AA] hover:text-white hover:bg-white/[0.04] border border-transparent'
                }`}
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Live Camera</span>
              </button>

              {activeSource === 'webcam' && permState === 'granted' && (
                <button
                  type="button"
                  disabled={isRecording}
                  onClick={handleFlipCamera}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-[#A1A1AA] hover:text-white hover:bg-white/[0.04] border border-transparent transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                  title="Switch front and rear camera"
                >
                  <SwitchCamera className="w-3.5 h-3.5" />
                  <span>{facing === 'environment' ? 'Rear' : 'Front'}</span>
                </button>
              )}

              {videoDevices.length > 1 && activeSource === 'webcam' && (
                <select
                  aria-label="Select camera device"
                  disabled={isRecording}
                  value={selectedDeviceId}
                  onChange={(e) => {
                    if (e.target.value) {
                      setSelectedDeviceId(e.target.value);
                      void activateCamera(facing, e.target.value);
                    }
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-[#111315] border border-white/10 text-xs text-[#E4E4E7] max-w-[180px] truncate cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  {videoDevices.map((d) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                disabled={isRecording}
                onClick={() => fileInputRef.current?.click()}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                  activeSource === 'upload'
                    ? 'bg-[#171A1E] text-white border border-white/20'
                    : 'text-[#A1A1AA] hover:text-white hover:bg-white/[0.04] border border-transparent'
                }`}
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Upload Clip</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="video/*"
                onChange={handleUploadFile}
                className="hidden"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-[#71717A]">Samples:</span>
              {CINEMA_SCENE_PRESETS.map((scene) => (
                <button
                  key={scene.id}
                  type="button"
                  disabled={isRecording}
                  onClick={() => handleSelectScene(scene.id)}
                  className={`px-2 py-1 rounded text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    activeSource === scene.id
                      ? 'text-[#F59E0B] font-medium'
                      : 'text-[#71717A] hover:text-[#E4E4E7]'
                  }`}
                >
                  {scene.label}
                </button>
              ))}
              {!isCameraBlockedOrWaiting && (
                <button
                  type="button"
                  onClick={() => {
                    setAutoTrack(false);
                    recorder.setAutoTrack(false);
                    setVPan(0);
                    recorder.cropOffsets.vertical.pan = 0;
                    recorder.cropOffsets.horizontal.tilt = 0;
                  }}
                  className="flex items-center gap-1 pl-2 ml-1 border-l border-white/10 text-[#A1A1AA] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  title="Reset crop to optical center"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Center</span>
                </button>
              )}
            </div>
          </div>

          {cameraError && !isCameraBlockedOrWaiting && (
            <p className="text-xs text-[#F59E0B]">{cameraError}</p>
          )}
        </div>

        {/* Right Machined Graphite Control Deck */}
        <aside className="lg:col-span-4 bg-[#111315] border border-white/[0.08] rounded-xl flex flex-col justify-between">
          <div>
            {/* Mode & Simultaneous Mini Dual-Output Previews */}
            <div className="p-5 border-b border-white/[0.08] space-y-4">
              <div className="flex items-center p-1 rounded-lg bg-[#090A0B]" role="tablist" aria-label="Recording mode">
                {(
                  [
                    { id: 'DUAL', label: 'Dual Output' },
                    { id: 'PORTRAIT', label: '9:16 Only' },
                    { id: 'LANDSCAPE', label: '16:9 Only' }
                  ] as { id: RecordingMode; label: string }[]
                ).map((item) => {
                  const selected = settings.mode === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      disabled={isRecording}
                      onClick={() => onUpdateSettings({ ...settings, mode: item.id })}
                      className={`flex-1 py-1.5 px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                        selected ? 'bg-[#1F2329] text-white' : 'text-[#A1A1AA] hover:text-white'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-12 gap-3 items-center">
                <div className="col-span-4 space-y-1.5">
                  <div
                    className={`aspect-[9/16] rounded-md overflow-hidden bg-black border transition-opacity ${
                      settings.mode === 'LANDSCAPE'
                        ? 'opacity-30 border-white/10'
                        : 'border-[#22C55E]/70'
                    }`}
                  >
                    <canvas ref={miniVertRef} width={180} height={320} className="w-full h-full object-cover" />
                  </div>
                  <div className="text-[11px] font-mono-tech text-[#A1A1AA] flex items-center justify-between">
                    <span className="text-[#22C55E]">9:16</span>
                    <span>{settings.resolution === '4K' ? '2160×3840' : settings.resolution === '720P' ? '720×1280' : '1080×1920'}</span>
                  </div>
                </div>

                <div className="col-span-8 space-y-1.5">
                  <div
                    className={`aspect-[16/9] rounded-md overflow-hidden bg-black border transition-opacity ${
                      settings.mode === 'PORTRAIT'
                        ? 'opacity-30 border-white/10'
                        : 'border-[#F59E0B]/70'
                    }`}
                  >
                    <canvas ref={miniHorizRef} width={320} height={180} className="w-full h-full object-cover" />
                  </div>
                  <div className="text-[11px] font-mono-tech text-[#A1A1AA] flex items-center justify-between">
                    <span className="text-[#F59E0B]">16:9</span>
                    <span>{settings.resolution === '4K' ? '3840×2160' : settings.resolution === '720P' ? '1280×720' : '1920×1080'}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Format Controls */}
            <div className="p-5 border-b border-white/[0.08] space-y-4">
              <div className="flex items-center justify-between gap-4">
                <span className="text-xs text-[#A1A1AA]">Resolution</span>
                <div className="flex items-center gap-1">
                  {(['4K', '1080P', '720P'] as VideoResolution[]).map((res) => {
                    const active = settings.resolution === res;
                    return (
                      <button
                        key={res}
                        type="button"
                        disabled={isRecording}
                        onClick={() => onUpdateSettings({ ...settings, resolution: res })}
                        className={`px-2.5 py-1 rounded text-xs font-mono-tech font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                          active ? 'bg-[#F59E0B] text-[#090A0B]' : 'text-[#A1A1AA] hover:text-white hover:bg-white/[0.05]'
                        }`}
                      >
                        {res}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between gap-4">
                <span className="text-xs text-[#A1A1AA]">Frame rate</span>
                <div className="flex items-center gap-1">
                  {([24, 30, 60] as FrameRate[]).map((fps) => {
                    const active = settings.fps === fps;
                    return (
                      <button
                        key={fps}
                        type="button"
                        disabled={isRecording}
                        onClick={() => onUpdateSettings({ ...settings, fps })}
                        className={`px-2.5 py-1 rounded text-xs font-mono-tech font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                          active ? 'bg-[#F59E0B] text-[#090A0B]' : 'text-[#A1A1AA] hover:text-white hover:bg-white/[0.05]'
                        }`}
                      >
                        {fps}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleToggleMute}
                  className={`flex flex-col items-center justify-center gap-1 py-2.5 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                    isMuted ? 'bg-[#E53935]/15 text-[#E53935]' : 'bg-[#090A0B] text-[#A1A1AA] hover:text-white'
                  }`}
                  title="Mute or unmute microphone"
                >
                  {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  <span>{isMuted ? 'Muted' : 'Mic'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onUpdateSettings({ ...settings, gridLines: !settings.gridLines })}
                  className={`flex flex-col items-center justify-center gap-1 py-2.5 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                    settings.gridLines ? 'bg-[#F59E0B]/15 text-[#F59E0B]' : 'bg-[#090A0B] text-[#A1A1AA] hover:text-white'
                  }`}
                  title="Toggle rule of thirds grid"
                >
                  <Grid3X3 className="w-4 h-4" />
                  <span>Grid</span>
                </button>

                <button
                  type="button"
                  onClick={handleToggleAutoTrack}
                  className={`flex flex-col items-center justify-center gap-1 py-2.5 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                    autoTrack ? 'bg-[#22C55E]/15 text-[#22C55E]' : 'bg-[#090A0B] text-[#A1A1AA] hover:text-white'
                  }`}
                  title="Auto-pan 9:16 crop window smoothly"
                >
                  <Scan className="w-4 h-4" />
                  <span>Track</span>
                </button>

                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="flex flex-col items-center justify-center gap-1 py-2.5 rounded-lg text-[11px] font-medium bg-[#090A0B] text-[#A1A1AA] hover:text-white transition-colors cursor-pointer"
                  title="Open encoder and audio settings"
                >
                  <SlidersHorizontal className="w-4 h-4" />
                  <span>Rig</span>
                </button>
              </div>
            </div>
          </div>

          {/* Shutter & Throughput */}
          <div className="p-5 flex flex-col items-center gap-4">
            <div className="w-full flex items-center justify-between text-xs">
              <div className="space-y-0.5">
                <span className="text-[#A1A1AA] block">Estimated throughput</span>
                <span className="font-mono-tech text-white font-medium">
                  {bitrateMbps} Mbps · ~{estMbPerMinTotal} MB/min
                </span>
              </div>
              <button
                type="button"
                onClick={onOpenFraming}
                className="flex items-center gap-1.5 text-xs font-medium text-[#F59E0B] hover:text-[#FBBF24] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span>Framing</span>
              </button>
            </div>

            <div className="flex items-center justify-center gap-6 py-1">
              <button
                type="button"
                onClick={() => void handleToggleRecord()}
                aria-label={
                  isRecording
                    ? 'Stop recording and auto-save'
                    : isCameraBlockedOrWaiting
                    ? 'Enable camera and microphone'
                    : 'Start dual recording'
                }
                className={`relative w-[76px] h-[76px] rounded-full flex items-center justify-center border-[3px] transition-all duration-150 cursor-pointer active:scale-95 ${
                  isRecording ? 'border-[#E53935]' : 'border-white/80 hover:border-white'
                }`}
              >
                {isRecording ? (
                  <span className="w-7 h-7 rounded-[6px] bg-[#E53935] transition-all duration-150" />
                ) : (
                  <span className="w-14 h-14 rounded-full bg-[#E53935] hover:bg-[#DC2626] transition-colors duration-150" />
                )}
              </button>
            </div>

            <p className="text-xs text-[#71717A] text-center">
              {isRecording
                ? 'Recording live — press stop to save both files automatically.'
                : isCameraBlockedOrWaiting
                ? 'Allow camera and microphone access to begin live recording.'
                : `Auto-saves ${settings.mode === 'DUAL' ? '9:16 & 16:9 outputs' : 'selected output'} to Vault on stop.`}
            </p>
          </div>
        </aside>
      </div>

      {/* Bottom Specs Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-4 border-t border-white/[0.08]">
        <div>
          <h2 className="text-sm font-medium text-white">01. Real Camera &amp; Mic Stream</h2>
          <p className="text-xs text-[#A1A1AA] mt-1 leading-relaxed">
            Opens your physical camera and microphone once, feeds live frames to both crop canvases, and records real audio into both files.
          </p>
        </div>
        <div>
          <h2 className="text-sm font-medium text-white">02. Hardware Mute &amp; VU Metering</h2>
          <p className="text-xs text-[#A1A1AA] mt-1 leading-relaxed">
            Real-time Web Audio frequency metering shows actual microphone levels; muting disables the live audio track directly.
          </p>
        </div>
        <div>
          <h2 className="text-sm font-medium text-white">03. Automatic Dual Save</h2>
          <p className="text-xs text-[#A1A1AA] mt-1 leading-relaxed">
            Stopping a take immediately finalizes both synchronized files in Vault and targets Movies/DuoCapture on Android.
          </p>
        </div>
      </div>
    </div>
  );
};
