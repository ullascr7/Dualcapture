import React from 'react';
import { X } from 'lucide-react';
import { CameraSettings, FrameRate, VideoCodec, VideoResolution } from '../types/camera';

interface SettingsModalProps {
  settings: CameraSettings;
  onUpdateSettings: (settings: CameraSettings) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onUpdateSettings,
  onClose
}) => {
  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl bg-[#111315] border border-white/[0.1] rounded-xl overflow-hidden max-h-[90vh] flex flex-col animate-surface-enter">
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold text-white">Camera and encoder rig</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#A1A1AA] hover:text-white cursor-pointer"
            aria-label="Close settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="divide-y divide-white/[0.08] overflow-y-auto text-xs">
          {/* Video */}
          <div className="p-6 space-y-4">
            <h3 className="text-sm font-medium text-white">Video capture</h3>

            <div className="space-y-1.5">
              <span className="text-[#A1A1AA] block">Shared sensor resolution</span>
              <div className="grid grid-cols-3 gap-2">
                {(['4K', '1080P', '720P'] as VideoResolution[]).map((res) => (
                  <button
                    key={res}
                    type="button"
                    onClick={() => onUpdateSettings({ ...settings, resolution: res })}
                    className={`py-2 px-3 rounded-lg font-mono-tech font-medium border transition-colors cursor-pointer ${
                      settings.resolution === res
                        ? 'bg-[#F59E0B] text-[#090A0B] border-[#F59E0B]'
                        : 'bg-[#090A0B] text-[#A1A1AA] border-white/[0.08] hover:text-white'
                    }`}
                  >
                    {res === '4K' ? '4K UHD' : res === '1080P' ? '1080p FHD' : '720p HD'}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-[#A1A1AA] block">Frame rate</span>
              <div className="grid grid-cols-3 gap-2">
                {([24, 30, 60] as FrameRate[]).map((fps) => (
                  <button
                    key={fps}
                    type="button"
                    onClick={() => onUpdateSettings({ ...settings, fps })}
                    className={`py-2 px-3 rounded-lg font-mono-tech font-medium border transition-colors cursor-pointer ${
                      settings.fps === fps
                        ? 'bg-[#F59E0B] text-[#090A0B] border-[#F59E0B]'
                        : 'bg-[#090A0B] text-[#A1A1AA] border-white/[0.08] hover:text-white'
                    }`}
                  >
                    {fps} fps
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-[#A1A1AA] block">Hardware codec</span>
              <div className="grid grid-cols-2 gap-2">
                {(['H.264 High Profile', 'HEVC (H.265)'] as VideoCodec[]).map((codec) => (
                  <button
                    key={codec}
                    type="button"
                    onClick={() => onUpdateSettings({ ...settings, codec })}
                    className={`py-2 px-3 rounded-lg font-medium border transition-colors cursor-pointer ${
                      settings.codec === codec
                        ? 'bg-[#F59E0B] text-[#090A0B] border-[#F59E0B]'
                        : 'bg-[#090A0B] text-[#A1A1AA] border-white/[0.08] hover:text-white'
                    }`}
                  >
                    {codec}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Audio */}
          <div className="p-6 space-y-4">
            <h3 className="text-sm font-medium text-white">Audio capture</h3>

            <button
              type="button"
              onClick={() => onUpdateSettings({ ...settings, audioEnabled: !settings.audioEnabled })}
              className="w-full flex items-center justify-between text-left cursor-pointer"
            >
              <div>
                <span className="text-white block font-medium">Include microphone audio</span>
                <span className="text-[#71717A] block">Single stereo AAC-LC stream muxed to both files</span>
              </div>
              <span
                className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center ${
                  settings.audioEnabled ? 'bg-[#22C55E] justify-end' : 'bg-white/15 justify-start'
                }`}
              >
                <span className="w-4 h-4 rounded-full bg-white" />
              </span>
            </button>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <span className="text-[#A1A1AA] block">Sample rate</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {([48000, 44100] as (48000 | 44100)[]).map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => onUpdateSettings({ ...settings, audioSampleRate: rate })}
                      className={`py-1.5 rounded-lg font-mono-tech border transition-colors cursor-pointer ${
                        settings.audioSampleRate === rate
                          ? 'bg-[#22C55E] text-[#090A0B] border-[#22C55E] font-medium'
                          : 'bg-[#090A0B] text-[#A1A1AA] border-white/[0.08] hover:text-white'
                      }`}
                    >
                      {rate / 1000} kHz
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-[#A1A1AA] block">AAC bitrate</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {([256, 192, 128] as (256 | 192 | 128)[]).map((br) => (
                    <button
                      key={br}
                      type="button"
                      onClick={() => onUpdateSettings({ ...settings, audioBitrateKbps: br })}
                      className={`py-1.5 rounded-lg font-mono-tech border transition-colors cursor-pointer ${
                        settings.audioBitrateKbps === br
                          ? 'bg-[#22C55E] text-[#090A0B] border-[#22C55E] font-medium'
                          : 'bg-[#090A0B] text-[#A1A1AA] border-white/[0.08] hover:text-white'
                      }`}
                    >
                      {br}k
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Operator Aids */}
          <div className="p-6 space-y-4">
            <h3 className="text-sm font-medium text-white">Operator aids</h3>

            <div className="space-y-1.5">
              <span className="text-[#A1A1AA] block">Shutter countdown</span>
              <div className="grid grid-cols-3 gap-2">
                {[0, 3, 5].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => onUpdateSettings({ ...settings, countdownSec: sec })}
                    className={`py-2 rounded-lg font-mono-tech border transition-colors cursor-pointer ${
                      settings.countdownSec === sec
                        ? 'bg-[#1F2329] text-white border-white/25'
                        : 'bg-[#090A0B] text-[#A1A1AA] border-white/[0.08] hover:text-white'
                    }`}
                  >
                    {sec === 0 ? 'Off' : `${sec}s`}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => onUpdateSettings({ ...settings, stabilization: !settings.stabilization })}
              className="w-full flex items-center justify-between text-left cursor-pointer"
            >
              <div>
                <span className="text-white block font-medium">Video stabilization</span>
                <span className="text-[#71717A] block">Requests hardware OIS/EIS on Camera2 session</span>
              </div>
              <span
                className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center ${
                  settings.stabilization ? 'bg-[#F59E0B] justify-end' : 'bg-white/15 justify-start'
                }`}
              >
                <span className="w-4 h-4 rounded-full bg-[#090A0B]" />
              </span>
            </button>
          </div>
        </div>

        <div className="px-6 py-4 border-t border-white/[0.08] bg-[#0B0C0E] flex items-center justify-between text-xs">
          <span className="text-[#71717A] font-mono-tech">Movies/DuoCapture · API 26+</span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-[#F59E0B] hover:bg-[#D97706] text-[#090A0B] font-semibold cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
