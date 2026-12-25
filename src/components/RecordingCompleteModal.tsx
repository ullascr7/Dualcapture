import React, { useState } from 'react';
import { CheckCircle2, Play, Download, Share2, X, ChevronDown, ChevronUp } from 'lucide-react';
import { DualRecordingSession } from '../types/camera';
import { triggerDownload } from '../services/zipExporter';

interface RecordingCompleteModalProps {
  session: DualRecordingSession | null;
  isOpen: boolean;
  onClose: () => void;
  onOpenGallery: () => void;
  onPlayVideo: (url: string, title: string) => void;
}

export const RecordingCompleteModal: React.FC<RecordingCompleteModalProps> = ({
  session,
  isOpen,
  onClose,
  onOpenGallery,
  onPlayVideo
}) => {
  const [showAudit, setShowAudit] = useState(true);

  if (!isOpen || !session) return null;

  const { verticalFile, horizontalFile, technicalMetadata, diagnostics } = session;

  const formatBytes = (bytes: number) => {
    if (bytes <= 0) return '—';
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const formatDuration = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const s = sec % 60;
    return `${mins.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const handleShare = async (file?: { blob: Blob; filename: string }) => {
    if (!file) return;
    const shareFile = new File([file.blob], file.filename, { type: file.blob.type || 'video/webm' });
    if (navigator.share && navigator.canShare && navigator.canShare({ files: [shareFile] })) {
      try {
        await navigator.share({ title: file.filename, files: [shareFile] });
        return;
      } catch {
        // fallback to download
      }
    }
    triggerDownload(file.blob, file.filename);
  };

  const handleDownloadBoth = () => {
    if (verticalFile) triggerDownload(verticalFile.blob, verticalFile.filename);
    if (horizontalFile) triggerDownload(horizontalFile.blob, horizontalFile.filename);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/82 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl max-h-[92vh] overflow-y-auto bg-[#111315] border border-white/[0.1] rounded-xl animate-surface-enter">
        {/* Header with clear semantic confirmation */}
        <div className="p-5 sm:p-6 border-b border-white/[0.08] flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-[#22C55E] mt-0.5 shrink-0" />
            <div>
              <h2 className="font-display text-lg font-semibold text-white">
                Recording complete and saved
              </h2>
              <p className="text-xs text-[#A1A1AA] mt-0.5">
                Automatically published to <span className="font-mono-tech text-[#22C55E]">{technicalMetadata.mediaStorePath}</span> (pending flag cleared).
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#A1A1AA] hover:text-white cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Dual Output File Rows (Clean single-surface hairline separation) */}
        <div className="divide-y divide-white/[0.08]">
          {verticalFile && (
            <div className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                <video
                  src={verticalFile.url}
                  muted
                  playsInline
                  preload="metadata"
                  className="w-12 aspect-[9/16] rounded object-cover bg-black border border-[#22C55E]/60 shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-xs font-mono-tech text-[#22C55E]">9:16 Vertical · {verticalFile.width}×{verticalFile.height}</div>
                  <p className="text-sm font-medium text-white truncate mt-0.5">{verticalFile.filename}</p>
                  <p className="text-xs text-[#A1A1AA] font-mono-tech mt-0.5">
                    {formatDuration(verticalFile.durationSec)} · {formatBytes(verticalFile.sizeBytes)} · {verticalFile.audioSampleRateHz / 1000} kHz AAC
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onPlayVideo(verticalFile.url, verticalFile.filename)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#22C55E] hover:bg-[#16A34A] text-[#090A0B] text-xs font-semibold cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Play</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleShare(verticalFile)}
                  className="p-2 rounded-lg text-[#A1A1AA] hover:text-white hover:bg-white/[0.05] cursor-pointer"
                  title="Share vertical file"
                >
                  <Share2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => triggerDownload(verticalFile.blob, verticalFile.filename)}
                  className="p-2 rounded-lg text-[#A1A1AA] hover:text-white hover:bg-white/[0.05] cursor-pointer"
                  title="Download vertical file"
                >
                  <Download className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {horizontalFile && (
            <div className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                <video
                  src={horizontalFile.url}
                  muted
                  playsInline
                  preload="metadata"
                  className="w-20 aspect-[16/9] rounded object-cover bg-black border border-[#F59E0B]/60 shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-xs font-mono-tech text-[#F59E0B]">16:9 Widescreen · {horizontalFile.width}×{horizontalFile.height}</div>
                  <p className="text-sm font-medium text-white truncate mt-0.5">{horizontalFile.filename}</p>
                  <p className="text-xs text-[#A1A1AA] font-mono-tech mt-0.5">
                    {formatDuration(horizontalFile.durationSec)} · {formatBytes(horizontalFile.sizeBytes)} · {horizontalFile.audioSampleRateHz / 1000} kHz AAC
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onPlayVideo(horizontalFile.url, horizontalFile.filename)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F59E0B] hover:bg-[#D97706] text-[#090A0B] text-xs font-semibold cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Play</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleShare(horizontalFile)}
                  className="p-2 rounded-lg text-[#A1A1AA] hover:text-white hover:bg-white/[0.05] cursor-pointer"
                  title="Share horizontal file"
                >
                  <Share2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => triggerDownload(horizontalFile.blob, horizontalFile.filename)}
                  className="p-2 rounded-lg text-[#A1A1AA] hover:text-white hover:bg-white/[0.05] cursor-pointer"
                  title="Download horizontal file"
                >
                  <Download className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Collapsible Technical Metadata Audit Table */}
          <div className="p-5 sm:p-6">
            <button
              type="button"
              onClick={() => setShowAudit(!showAudit)}
              className="w-full flex items-center justify-between text-xs font-medium text-[#A1A1AA] hover:text-white cursor-pointer"
            >
              <span>Technical capture audit</span>
              {showAudit ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>

            {showAudit && (
              <dl className="grid grid-cols-2 sm:grid-cols-4 gap-y-4 gap-x-6 mt-4 text-xs">
                <div>
                  <dt className="text-[#71717A]">Source sensor</dt>
                  <dd className="font-mono-tech text-white mt-0.5">{technicalMetadata.sourceSensorResolution}</dd>
                </div>
                <div>
                  <dt className="text-[#71717A]">Encoder profile</dt>
                  <dd className="font-mono-tech text-white mt-0.5">{technicalMetadata.videoBitrateMbps} Mbps · {technicalMetadata.codec}</dd>
                </div>
                <div>
                  <dt className="text-[#71717A]">Audio stream</dt>
                  <dd className="font-mono-tech text-white mt-0.5">
                    {technicalMetadata.audioSampleRateHz / 1000} kHz · {technicalMetadata.audioBitrateKbps} kbps
                  </dd>
                </div>
                <div>
                  <dt className="text-[#71717A]">Sync offset</dt>
                  <dd className="font-mono-tech text-[#22C55E] mt-0.5">{diagnostics.syncDriftMs.toFixed(1)} ms drift</dd>
                </div>
              </dl>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 sm:px-6 py-4 bg-[#0B0C0E] border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onOpenGallery}
              className="text-xs font-medium text-[#A1A1AA] hover:text-white transition-colors cursor-pointer"
            >
              Open Vault
            </button>
            {verticalFile && horizontalFile && (
              <button
                type="button"
                onClick={handleDownloadBoth}
                className="text-xs font-medium text-[#F59E0B] hover:underline cursor-pointer"
              >
                Download both
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-[#E53935] hover:bg-[#DC2626] text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            Record another take
          </button>
        </div>
      </div>
    </div>
  );
};
