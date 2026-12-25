import React, { useState } from 'react';
import { Video, Layers, Mic, ShieldCheck, ArrowDown, Cpu } from 'lucide-react';
import { checkAudioVideoSync } from '../engine/cropMath';

interface PipelineNode {
  id: 'camera' | 'egl' | 'encoders' | 'audio' | 'muxer';
  title: string;
  shortTitle: string;
  subtitle: string;
  guarantees: string[];
  code: string;
}

const PIPELINE_NODES: PipelineNode[] = [
  {
    id: 'camera',
    title: 'Physical Camera Sensor (Camera2 API)',
    shortTitle: 'Camera2 Sensor',
    subtitle: 'Single capture session feeding an external SurfaceTexture',
    guarantees: [
      'Opens the physical camera device exactly once per session.',
      'Queries CameraCharacteristics to pick the highest supported 4K UHD stream.',
      'Uses TEMPLATE_RECORD with continuous autofocus and video stabilization.',
      'Zero secondary capture session or software frame copy overhead.'
    ],
    code: `cameraManager.openCamera(selectedCameraId, object : CameraDevice.StateCallback() {
    override fun onOpened(device: CameraDevice) {
        val builder = device.createCaptureRequest(CameraDevice.TEMPLATE_RECORD)
        builder.addTarget(sharedFrameRenderer.cameraInputSurface)
        device.createCaptureSession(listOf(sharedFrameRenderer.cameraInputSurface), ...)
    }
})`
  },
  {
    id: 'egl',
    title: 'EGL14 and OpenGL ES SharedFrameRenderer',
    shortTitle: 'EGL14 Shared Renderer',
    subtitle: 'GL_TEXTURE_EXTERNAL_OES zero-copy dispatch to both encoders',
    guarantees: [
      'Binds camera frames as a single external OES texture on a dedicated render thread.',
      'Draws the live preview with identity projection.',
      'Draws the 9:16 encoder surface using a clamped column-major crop matrix.',
      'Draws the 16:9 encoder surface using full native width without stretching.',
      'Applies identical nanosecond timestamps via eglPresentationTimeANDROID.'
    ],
    code: `core.makeCurrent(verticalEncoderEglSurface)
glProgram.draw(textureId, texMatrix, verticalCropMatrix)
core.setPresentationTime(verticalEncoderEglSurface, frameTimestampNs)
core.swapBuffers(verticalEncoderEglSurface)

core.makeCurrent(horizontalEncoderEglSurface)
glProgram.draw(textureId, texMatrix, horizontalCropMatrix)
core.setPresentationTime(horizontalEncoderEglSurface, frameTimestampNs)
core.swapBuffers(horizontalEncoderEglSurface)`
  },
  {
    id: 'encoders',
    title: 'Dual Hardware MediaCodec Video Encoders',
    shortTitle: 'Dual MediaCodec',
    subtitle: 'Independent H.264 High Profile or HEVC encoders with surface input',
    guarantees: [
      'Configured with COLOR_FormatSurface for direct GPU-to-hardware transfer.',
      'Dynamic bitrate scaling from resolution, frame rate, and codec efficiency.',
      '1-second keyframe interval for immediate timeline scrubbing.',
      'Dedicated drain threads feeding NAL units to the synchronized muxer.'
    ],
    code: `val format = MediaFormat.createVideoFormat(MIMETYPE_VIDEO_AVC, width, height).apply {
    setInteger(MediaFormat.KEY_COLOR_FORMAT, CodecCapabilities.COLOR_FormatSurface)
    setInteger(MediaFormat.KEY_BIT_RATE, calculateRecommendedBitrate(resolution, fps))
    setInteger(MediaFormat.KEY_FRAME_RATE, fps)
    setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1)
}`
  },
  {
    id: 'audio',
    title: 'AudioRecord and Single AAC-LC Encoder',
    shortTitle: '48 kHz Audio Engine',
    subtitle: 'Captured once, encoded once, muxed identically into both MP4 files',
    guarantees: [
      '48,000 Hz stereo 16-bit PCM capture without resampling stages.',
      'Single hardware AAC-LC encoder running at 256 kbps.',
      'Monotonic presentation timestamps locked to the same nanosecond clock.',
      'Exact same encoded audio buffer written to both vertical and horizontal tracks.'
    ],
    code: `val audioFormat = MediaFormat.createAudioFormat(MIMETYPE_AUDIO_AAC, 48000, 2).apply {
    setInteger(MediaFormat.KEY_AAC_PROFILE, CodecProfileLevel.AACObjectLC)
    setInteger(MediaFormat.KEY_BIT_RATE, 256000)
}
verticalMuxer.writeSampleData(verticalAudioTrack, buffer, bufferInfo)
horizontalMuxer.writeSampleData(horizontalAudioTrack, buffer, bufferInfo)`
  },
  {
    id: 'muxer',
    title: 'SynchronizedDualMuxer and MediaStore',
    shortTitle: 'MediaStore Auto-Save',
    subtitle: 'Start-latch coordination and automatic pending-state publishing',
    guarantees: [
      'Waits for output formats from both encoders and audio before starting mux.',
      'Mutex-guarded sample writes eliminate cross-thread corruption.',
      'Inserts into Movies/DuoCapture with IS_PENDING = 1 while writing.',
      'Automatically clears IS_PENDING = 0 on stop so videos appear in Gallery immediately.'
    ],
    code: `val values = ContentValues().apply {
    put(MediaStore.Video.Media.DISPLAY_NAME, "DuoCapture_\${time}_VERTICAL.mp4")
    put(MediaStore.Video.Media.RELATIVE_PATH, "Movies/DuoCapture")
    put(MediaStore.Video.Media.IS_PENDING, 1)
}
// Finalize muxers and flush streams...
values.clear()
values.put(MediaStore.Video.Media.IS_PENDING, 0)
resolver.update(uri, values, null, null)`
  }
];

export const PipelineVisualizer: React.FC = () => {
  const [selectedId, setSelectedId] = useState<PipelineNode['id']>('egl');
  const [simulatedLoadPct, setSimulatedLoadPct] = useState<number>(28);

  const active = PIPELINE_NODES.find((n) => n.id === selectedId) ?? PIPELINE_NODES[1];

  // Interactive PTS drift calculation demonstrating monotonic timestamp lock vs unsynced clocks
  const lockedDriftUs = Math.round(600 + (simulatedLoadPct / 100) * 1400); // 0.6ms - 2.0ms
  const unlockedDriftUs = Math.round(14000 + (simulatedLoadPct / 100) * 86000); // 14ms - 100ms
  const lockedCheck = checkAudioVideoSync(lockedDriftUs, 0, 40000);
  const unlockedCheck = checkAudioVideoSync(unlockedDriftUs, 0, 40000);

  return (
    <div className="w-full max-w-[1440px] mx-auto px-5 sm:px-8 py-6 lg:py-8 space-y-8">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white">
          Pipeline architecture
        </h1>
        <p className="text-sm text-[#A1A1AA] mt-1">
          Select any stage to inspect its zero-copy design, synchronization guarantee, and Kotlin implementation.
        </p>
      </div>

      {/* Main Split: Interactive Diagram + Code Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Interactive Structural Flow */}
        <div className="lg:col-span-6 bg-[#111315] border border-white/[0.08] rounded-xl p-6 sm:p-8 flex flex-col items-center gap-4">
          <button
            type="button"
            onClick={() => setSelectedId('camera')}
            className={`w-full max-w-sm px-5 py-4 rounded-xl border text-left transition-colors cursor-pointer ${
              selectedId === 'camera'
                ? 'bg-[#171A1E] border-[#F59E0B] text-white'
                : 'bg-[#0B0C0E] border-white/[0.08] hover:border-white/20 text-[#A1A1AA]'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-white flex items-center gap-2">
                <Video className="w-4 h-4 text-[#F59E0B]" />
                Camera2 Physical Sensor
              </span>
              <span className="text-[11px] font-mono-tech">1 session</span>
            </div>
            <p className="text-xs text-[#71717A] mt-1">4K UHD / 1080p shared capture target</p>
          </button>

          <ArrowDown className="w-4 h-4 text-[#71717A]" />

          <button
            type="button"
            onClick={() => setSelectedId('egl')}
            className={`w-full max-w-md px-5 py-4 rounded-xl border text-left transition-colors cursor-pointer ${
              selectedId === 'egl'
                ? 'bg-[#171A1E] border-[#F59E0B] text-white'
                : 'bg-[#0B0C0E] border-white/[0.08] hover:border-white/20 text-[#A1A1AA]'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-white flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#F59E0B]" />
                EGL14 SharedFrameRenderer
              </span>
              <span className="text-[11px] font-mono-tech">Zero-copy</span>
            </div>
            <p className="text-xs text-[#71717A] mt-1">External OES texture split with identical PTS stamps</p>
          </button>

          <div className="w-full max-w-md flex justify-around text-[#71717A]">
            <ArrowDown className="w-4 h-4" />
            <ArrowDown className="w-4 h-4" />
            <ArrowDown className="w-4 h-4" />
          </div>

          <div className="w-full grid grid-cols-1 sm:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() => setSelectedId('encoders')}
              className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                selectedId === 'encoders'
                  ? 'bg-[#171A1E] border-[#22C55E]'
                  : 'bg-[#0B0C0E] border-white/[0.08] hover:border-white/20'
              }`}
            >
              <span className="text-[11px] font-mono-tech text-[#22C55E] block">MediaCodec 1</span>
              <span className="text-xs font-medium text-white block mt-1">9:16 Vertical</span>
              <span className="text-[11px] text-[#71717A] block mt-0.5">1080×1920 / 4K</span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedId('audio')}
              className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                selectedId === 'audio'
                  ? 'bg-[#171A1E] border-[#22C55E]'
                  : 'bg-[#0B0C0E] border-white/[0.08] hover:border-white/20'
              }`}
            >
              <span className="text-[11px] font-mono-tech text-[#A1A1AA] flex items-center gap-1">
                <Mic className="w-3 h-3" /> AudioRecord
              </span>
              <span className="text-xs font-medium text-white block mt-1">48 kHz AAC</span>
              <span className="text-[11px] text-[#71717A] block mt-0.5">256 kbps stereo</span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedId('encoders')}
              className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                selectedId === 'encoders'
                  ? 'bg-[#171A1E] border-[#F59E0B]'
                  : 'bg-[#0B0C0E] border-white/[0.08] hover:border-white/20'
              }`}
            >
              <span className="text-[11px] font-mono-tech text-[#F59E0B] block">MediaCodec 2</span>
              <span className="text-xs font-medium text-white block mt-1">16:9 Wide</span>
              <span className="text-[11px] text-[#71717A] block mt-0.5">1920×1080 / 4K</span>
            </button>
          </div>

          <ArrowDown className="w-4 h-4 text-[#71717A]" />

          <button
            type="button"
            onClick={() => setSelectedId('muxer')}
            className={`w-full max-w-md px-5 py-4 rounded-xl border text-left transition-colors cursor-pointer ${
              selectedId === 'muxer'
                ? 'bg-[#171A1E] border-[#22C55E] text-white'
                : 'bg-[#0B0C0E] border-white/[0.08] hover:border-white/20 text-[#A1A1AA]'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#22C55E]" />
                SynchronizedDualMuxer &amp; MediaStore
              </span>
              <span className="text-[11px] font-mono-tech text-[#22C55E]">Auto-save</span>
            </div>
            <p className="text-xs text-[#71717A] mt-1">Movies/DuoCapture · published on stop</p>
          </button>
        </div>

        {/* Selected Node Details & Code */}
        <div className="lg:col-span-6 bg-[#111315] border border-white/[0.08] rounded-xl flex flex-col">
          <div className="p-6 border-b border-white/[0.08]">
            <div className="flex items-center gap-2 text-xs font-mono-tech text-[#F59E0B]">
              <Cpu className="w-3.5 h-3.5" />
              <span>{active.shortTitle}</span>
            </div>
            <h2 className="font-display text-xl font-semibold text-white mt-1.5">
              {active.title}
            </h2>
            <p className="text-sm text-[#A1A1AA] mt-1">{active.subtitle}</p>
          </div>

          <div className="p-6 border-b border-white/[0.08] space-y-2.5">
            <h3 className="text-xs font-medium text-[#A1A1AA]">Engineering guarantees</h3>
            <ul className="space-y-2 text-sm text-[#E4E4E7]">
              {active.guarantees.map((line, i) => (
                <li key={i} className="flex items-start gap-2.5">
                  <span className="text-[#22C55E] mt-0.5 font-mono-tech text-xs">{String(i + 1).padStart(2, '0')}</span>
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="p-6">
            <h3 className="text-xs font-medium text-[#A1A1AA] mb-2.5">Native Kotlin reference</h3>
            <pre className="p-4 rounded-lg bg-[#090A0B] font-mono-tech text-xs text-[#E4E4E7] overflow-x-auto leading-relaxed">
              <code>{active.code}</code>
            </pre>
          </div>
        </div>
      </div>

      {/* Interactive PTS Synchronization Drift Explorer */}
      <section className="bg-[#111315] border border-white/[0.08] rounded-xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-medium text-white">
              Presentation timestamp lock simulator
            </h2>
            <p className="text-xs text-[#A1A1AA] mt-0.5">
              Compare DuoCapture monotonic EGL timestamps against separate unsynced camera sessions under encoder load.
            </p>
          </div>

          <div className="w-full md:w-72 space-y-1.5">
            <div className="flex justify-between text-xs font-mono-tech">
              <span className="text-[#A1A1AA]">Simulated SoC load</span>
              <span className="text-white">{simulatedLoadPct}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              value={simulatedLoadPct}
              onChange={(e) => setSimulatedLoadPct(parseInt(e.target.value, 10))}
              className="studio-slider studio-slider-amber w-full"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-white font-medium">DuoCapture shared PTS clock</span>
              <span className="font-mono-tech text-[#22C55E]">
                {lockedCheck.driftMs.toFixed(1)} ms drift · In sync
              </span>
            </div>
            <div className="h-2.5 rounded-full bg-[#090A0B] overflow-hidden">
              <div
                className="h-full bg-[#22C55E] transition-all duration-150"
                style={{ width: `${Math.min(100, (lockedCheck.driftMs / 100) * 100)}%` }}
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#A1A1AA] font-medium">Two separate recording sessions</span>
              <span
                className={`font-mono-tech ${
                  unlockedCheck.inSync ? 'text-[#F59E0B]' : 'text-[#E53935]'
                }`}
              >
                {unlockedCheck.driftMs.toFixed(1)} ms drift · {unlockedCheck.inSync ? 'Marginal' : 'Out of sync'}
              </span>
            </div>
            <div className="h-2.5 rounded-full bg-[#090A0B] overflow-hidden">
              <div
                className={`h-full transition-all duration-150 ${
                  unlockedCheck.inSync ? 'bg-[#F59E0B]' : 'bg-[#E53935]'
                }`}
                style={{ width: `${Math.min(100, (unlockedCheck.driftMs / 100) * 100)}%` }}
              />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
