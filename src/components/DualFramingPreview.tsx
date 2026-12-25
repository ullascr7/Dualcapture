import React, { useEffect, useRef, useState } from 'react';
import {
  RotateCcw,
  Copy,
  Check,
  Smartphone,
  Monitor,
  Heart,
  MessageCircle,
  Share2,
  Music2,
  ArrowLeft,
  Scan
} from 'lucide-react';
import { DualRecorderService } from '../services/dualRecorder';
import { calculateNormalizedCrop, generateGlCropMatrix } from '../engine/cropMath';

interface DualFramingPreviewProps {
  recorder: DualRecorderService;
  onReturnToCamera: () => void;
}

export const DualFramingPreview: React.FC<DualFramingPreviewProps> = ({
  recorder,
  onReturnToCamera
}) => {
  const vPreviewRef = useRef<HTMLCanvasElement | null>(null);
  const hPreviewRef = useRef<HTMLCanvasElement | null>(null);

  const [vPan, setVPan] = useState(recorder.cropOffsets.vertical.pan);
  const [hTilt, setHTilt] = useState(recorder.cropOffsets.horizontal.tilt);
  const [viewMode, setViewMode] = useState<'split' | 'vertical' | 'horizontal'>('split');
  const [showSafeZones, setShowSafeZones] = useState(true);
  const [autoTrack, setAutoTrack] = useState(recorder.getAutoTrack());
  const [copiedMatrix, setCopiedMatrix] = useState(false);

  useEffect(() => {
    let animId = 0;
    let tick = 0;

    const loop = () => {
      const vSrc = recorder.getVerticalCanvas();
      const hSrc = recorder.getHorizontalCanvas();

      if (vPreviewRef.current) {
        const ctx = vPreviewRef.current.getContext('2d');
        if (ctx) ctx.drawImage(vSrc, 0, 0, vPreviewRef.current.width, vPreviewRef.current.height);
      }
      if (hPreviewRef.current) {
        const ctx = hPreviewRef.current.getContext('2d');
        if (ctx) ctx.drawImage(hSrc, 0, 0, hPreviewRef.current.width, hPreviewRef.current.height);
      }

      tick++;
      if (tick % 6 === 0 && recorder.getAutoTrack()) {
        setVPan(recorder.cropOffsets.vertical.pan);
      }

      animId = requestAnimationFrame(loop);
    };

    animId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animId);
  }, [recorder]);

  const handleUpdateVPan = (val: number) => {
    if (autoTrack) {
      setAutoTrack(false);
      recorder.setAutoTrack(false);
    }
    const snapped = Math.abs(val) < 0.03 ? 0 : val;
    setVPan(snapped);
    recorder.cropOffsets.vertical.pan = snapped;
  };

  const handleUpdateHTilt = (val: number) => {
    const snapped = Math.abs(val) < 0.03 ? 0 : val;
    setHTilt(snapped);
    recorder.cropOffsets.horizontal.tilt = snapped;
  };

  const handleToggleAutoTrack = () => {
    const next = !autoTrack;
    setAutoTrack(next);
    recorder.setAutoTrack(next);
  };

  const srcDims = recorder.getSourceDimensions();
  const vCropMath = calculateNormalizedCrop(srcDims.width, srcDims.height, 9 / 16, vPan, 0);
  const hCropMath = calculateNormalizedCrop(srcDims.width, srcDims.height, 16 / 9, 0, hTilt);
  const glMatrix = generateGlCropMatrix(vCropMath.crop);

  const matrixString = Array.from({ length: 4 })
    .map((_, row) =>
      Array.from({ length: 4 })
        .map((__, col) => glMatrix[col * 4 + row].toFixed(3).padStart(6, ' '))
        .join('  ')
    )
    .join('\n');

  const handleCopyMatrix = () => {
    navigator.clipboard?.writeText(`mat4 uCropMatrix = mat4(\n  ${Array.from(glMatrix).map((n) => n.toFixed(4)).join(', ')}\n);`);
    setCopiedMatrix(true);
    setTimeout(() => setCopiedMatrix(false), 1800);
  };

  return (
    <div className="w-full max-w-[1440px] mx-auto px-5 sm:px-8 py-6 lg:py-8 space-y-6">
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white">
            Dual framing studio
          </h1>
          <p className="text-sm text-[#A1A1AA] mt-1">
            Inspect both aspect outputs side by side with platform UI safe zones and live OpenGL UV matrix values.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center p-1 rounded-lg bg-[#111315] border border-white/[0.08] text-xs">
            {(
              [
                { id: 'split', label: 'Split View' },
                { id: 'vertical', label: '9:16 Vertical' },
                { id: 'horizontal', label: '16:9 Wide' }
              ] as { id: 'split' | 'vertical' | 'horizontal'; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setViewMode(opt.id)}
                className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  viewMode === opt.id ? 'bg-[#1F2329] text-white' : 'text-[#A1A1AA] hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onReturnToCamera}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F59E0B] hover:bg-[#D97706] text-[#090A0B] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Studio</span>
          </button>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Live Preview Canvas Surface */}
        <div className="lg:col-span-8 bg-[#050607] border border-white/[0.08] rounded-xl p-6 sm:p-8 min-h-[520px] flex items-center justify-center">
          {viewMode === 'split' && (
            <div className="w-full flex flex-col md:flex-row items-center justify-center gap-8">
              {/* Vertical 9:16 Preview with optional Reels/Shorts Safe-Zone Overlay */}
              <div className="flex flex-col items-center gap-2.5 shrink-0">
                <div className="w-full flex items-center justify-between text-xs font-mono-tech">
                  <span className="flex items-center gap-1.5 text-[#22C55E]">
                    <Smartphone className="w-3.5 h-3.5" />
                    9:16 Vertical
                  </span>
                  <span className="text-[#71717A]">1080×1920</span>
                </div>

                <div className="relative w-[228px] aspect-[9/16] rounded-xl overflow-hidden bg-black border border-[#22C55E]/70">
                  <canvas ref={vPreviewRef} width={540} height={960} className="w-full h-full object-cover block" />

                  {showSafeZones && (
                    <div className="absolute inset-0 pointer-events-none">
                      {/* Right platform icon column safe zone */}
                      <div className="absolute right-2.5 bottom-20 flex flex-col items-center gap-3 text-white/70">
                        <Heart className="w-4 h-4" />
                        <MessageCircle className="w-4 h-4" />
                        <Share2 className="w-4 h-4" />
                        <Music2 className="w-4 h-4" />
                      </div>
                      {/* Bottom caption occluded band */}
                      <div className="absolute inset-x-0 bottom-0 h-[18%] bg-gradient-to-t from-black/75 via-black/35 to-transparent border-t border-dashed border-white/30 flex items-end p-3">
                        <span className="text-[10px] font-mono-tech text-white/70">
                          Caption safe zone
                        </span>
                      </div>
                      {/* Top status bar margin */}
                      <div className="absolute inset-x-0 top-0 h-[9%] border-b border-dashed border-white/25" />
                    </div>
                  )}
                </div>
              </div>

              {/* Horizontal 16:9 Preview */}
              <div className="flex flex-col gap-2.5 w-full max-w-[500px]">
                <div className="flex items-center justify-between text-xs font-mono-tech">
                  <span className="flex items-center gap-1.5 text-[#F59E0B]">
                    <Monitor className="w-3.5 h-3.5" />
                    16:9 Widescreen
                  </span>
                  <span className="text-[#71717A]">1920×1080</span>
                </div>

                <div className="relative w-full aspect-[16/9] rounded-xl overflow-hidden bg-black border border-[#F59E0B]/70">
                  <canvas ref={hPreviewRef} width={960} height={540} className="w-full h-full object-cover block" />

                  {showSafeZones && (
                    <div className="absolute inset-0 pointer-events-none">
                      {/* Title-safe 90% broadcast frame */}
                      <div className="absolute inset-[5%] border border-dashed border-white/30 rounded-sm">
                        <span className="absolute bottom-1.5 right-2 text-[10px] font-mono-tech text-white/65">
                          Title safe (90%)
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                <p className="text-xs text-[#71717A] leading-relaxed">
                  Both previews sample the identical shared source frame without aspect distortion or transcoding.
                </p>
              </div>
            </div>
          )}

          {viewMode === 'vertical' && (
            <div className="flex flex-col items-center gap-3">
              <span className="text-xs font-mono-tech text-[#22C55E]">
                9:16 Vertical · Pan {vPan === 0 ? 'CENTER' : `${vPan > 0 ? '+' : ''}${Math.round(vPan * 100)}%`}
              </span>
              <div className="relative w-[290px] aspect-[9/16] rounded-xl overflow-hidden bg-black border border-[#22C55E]/70">
                <canvas ref={vPreviewRef} width={540} height={960} className="w-full h-full object-cover block" />
                {showSafeZones && (
                  <div className="absolute inset-0 pointer-events-none">
                    <div className="absolute right-3 bottom-24 flex flex-col items-center gap-4 text-white/75">
                      <Heart className="w-5 h-5" />
                      <MessageCircle className="w-5 h-5" />
                      <Share2 className="w-5 h-5" />
                    </div>
                    <div className="absolute inset-x-0 bottom-0 h-[18%] bg-black/45 border-t border-dashed border-white/35 flex items-end p-3">
                      <span className="text-[11px] font-mono-tech text-white/80">Reels / Shorts UI clearance</span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {viewMode === 'horizontal' && (
            <div className="flex flex-col items-center gap-3 w-full">
              <span className="text-xs font-mono-tech text-[#F59E0B]">
                16:9 Widescreen · Tilt {hTilt === 0 ? 'CENTER' : `${hTilt > 0 ? '+' : ''}${Math.round(hTilt * 100)}%`}
              </span>
              <div className="relative w-full max-w-3xl aspect-[16/9] rounded-xl overflow-hidden bg-black border border-[#F59E0B]/70">
                <canvas ref={hPreviewRef} width={960} height={540} className="w-full h-full object-cover block" />
                {showSafeZones && (
                  <div className="absolute inset-[5%] border border-dashed border-white/35 rounded-sm pointer-events-none">
                    <span className="absolute bottom-2 right-2.5 text-[11px] font-mono-tech text-white/75">
                      Broadcast title safe (90%)
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right Controls & OpenGL Matrix Panel (Single surface, hairline dividers) */}
        <aside className="lg:col-span-4 bg-[#111315] border border-white/[0.08] rounded-xl">
          {/* Sliders */}
          <div className="p-5 border-b border-white/[0.08] space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-medium text-white">Crop Centering</h2>
              <button
                type="button"
                onClick={() => {
                  handleUpdateVPan(0);
                  handleUpdateHTilt(0);
                }}
                className="flex items-center gap-1 text-xs text-[#A1A1AA] hover:text-white transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#22C55E] font-medium">9:16 Horizontal Pan</span>
                <span className="font-mono-tech text-white">{Math.round(vPan * 100)}%</span>
              </div>
              <input
                type="range"
                min="-1"
                max="1"
                step="0.01"
                value={vPan}
                onChange={(e) => handleUpdateVPan(parseFloat(e.target.value))}
                className="studio-slider studio-slider-green w-full"
              />
              <div className="flex justify-between text-[11px] text-[#71717A]">
                <span>Left edge</span>
                <span>Center</span>
                <span>Right edge</span>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#F59E0B] font-medium">16:9 Vertical Tilt</span>
                <span className="font-mono-tech text-white">{Math.round(hTilt * 100)}%</span>
              </div>
              <input
                type="range"
                min="-1"
                max="1"
                step="0.01"
                value={hTilt}
                onChange={(e) => handleUpdateHTilt(parseFloat(e.target.value))}
                className="studio-slider studio-slider-amber w-full"
              />
              <div className="flex justify-between text-[11px] text-[#71717A]">
                <span>Top</span>
                <span>Center</span>
                <span>Bottom</span>
              </div>
            </div>
          </div>

          {/* Framing Aids */}
          <div className="p-5 border-b border-white/[0.08] space-y-3">
            <h2 className="text-sm font-medium text-white">Overlays &amp; Motion</h2>

            <button
              type="button"
              onClick={() => setShowSafeZones(!showSafeZones)}
              className="w-full flex items-center justify-between py-2 text-xs text-left cursor-pointer group"
            >
              <div>
                <span className="text-white block">Platform safe zones</span>
                <span className="text-[#71717A] block">Reels/Shorts buttons &amp; 90% broadcast frame</span>
              </div>
              <span
                className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center ${
                  showSafeZones ? 'bg-[#22C55E] justify-end' : 'bg-white/15 justify-start'
                }`}
              >
                <span className="w-4 h-4 rounded-full bg-white" />
              </span>
            </button>

            <button
              type="button"
              onClick={handleToggleAutoTrack}
              className="w-full flex items-center justify-between py-2 text-xs text-left cursor-pointer"
            >
              <div>
                <span className="text-white flex items-center gap-1.5">
                  <Scan className="w-3.5 h-3.5 text-[#F59E0B]" />
                  Smooth gimbal pan
                </span>
                <span className="text-[#71717A] block">Auto-sweeps 9:16 crop window across frame</span>
              </div>
              <span
                className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center ${
                  autoTrack ? 'bg-[#F59E0B] justify-end' : 'bg-white/15 justify-start'
                }`}
              >
                <span className="w-4 h-4 rounded-full bg-[#090A0B]" />
              </span>
            </button>
          </div>

          {/* Live OpenGL 4x4 Column-Major Matrix */}
          <div className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-medium text-white">OpenGL uCropMatrix (9:16)</h2>
              <button
                type="button"
                onClick={handleCopyMatrix}
                className="flex items-center gap-1 text-xs text-[#A1A1AA] hover:text-white transition-colors cursor-pointer"
              >
                {copiedMatrix ? <Check className="w-3.5 h-3.5 text-[#22C55E]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedMatrix ? 'Copied' : 'Copy'}</span>
              </button>
            </div>

            <pre className="p-3 rounded-lg bg-[#090A0B] font-mono-tech text-[11px] text-[#E4E4E7] overflow-x-auto leading-relaxed">
              {matrixString}
            </pre>

            <div className="grid grid-cols-2 gap-3 text-[11px] font-mono-tech text-[#A1A1AA]">
              <div>
                <span className="text-[#22C55E] block">9:16 window</span>
                <span>
                  x {vCropMath.crop.x.toFixed(3)} · w {(vCropMath.crop.width * 100).toFixed(1)}%
                </span>
              </div>
              <div>
                <span className="text-[#F59E0B] block">16:9 window</span>
                <span>
                  y {hCropMath.crop.y.toFixed(3)} · h {(hCropMath.crop.height * 100).toFixed(1)}%
                </span>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
