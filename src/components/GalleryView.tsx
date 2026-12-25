import React, { useEffect, useRef, useState } from 'react';
import {
  Play,
  Pause,
  Download,
  Trash2,
  X,
  Film,
  Volume2,
  VolumeX
} from 'lucide-react';
import { DualRecordingSession, RecordedVideoFile } from '../types/camera';
import { triggerDownload } from '../services/zipExporter';

interface GalleryViewProps {
  sessions: DualRecordingSession[];
  onDeleteSession: (id: string) => void;
  onDeleteSingleFile: (sessionId: string, isVertical: boolean) => void;
  onStartRecording: () => void;
}

type FilterMode = 'ALL' | 'DUAL' | 'PORTRAIT' | 'LANDSCAPE';

export const GalleryView: React.FC<GalleryViewProps> = ({
  sessions,
  onDeleteSession,
  onStartRecording
}) => {
  const [filter, setFilter] = useState<FilterMode>('ALL');
  const [activeSession, setActiveSession] = useState<DualRecordingSession | null>(null);
  const [playerLayout, setPlayerLayout] = useState<'sync' | 'vertical' | 'horizontal'>('sync');
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(false);

  const vertVideoRef = useRef<HTMLVideoElement | null>(null);
  const horizVideoRef = useRef<HTMLVideoElement | null>(null);

  const filteredSessions = sessions.filter((s) => {
    if (filter === 'ALL') return true;
    return s.mode === filter;
  });

  useEffect(() => {
    if (!activeSession) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveSession(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeSession]);

  const toggleSyncPlay = () => {
    const v = vertVideoRef.current;
    const h = horizVideoRef.current;
    if (isPlaying) {
      v?.pause();
      h?.pause();
      setIsPlaying(false);
    } else {
      // Re-align both videos to exact same timestamp before resuming
      if (v && h) {
        const t = Math.min(v.currentTime, h.currentTime);
        v.currentTime = t;
        h.currentTime = t;
      }
      void v?.play();
      void h?.play();
      setIsPlaying(true);
    }
  };

  const handleOpenSession = (session: DualRecordingSession, mode: 'sync' | 'vertical' | 'horizontal') => {
    setActiveSession(session);
    setPlayerLayout(mode);
    setIsPlaying(true);
  };

  const formatBytes = (bytes: number) => {
    if (bytes <= 0) return '—';
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const handleDownload = (file: RecordedVideoFile) => {
    triggerDownload(file.blob, file.filename);
  };

  const handleDownloadBoth = (session: DualRecordingSession) => {
    if (session.verticalFile) triggerDownload(session.verticalFile.blob, session.verticalFile.filename);
    if (session.horizontalFile) triggerDownload(session.horizontalFile.blob, session.horizontalFile.filename);
  };

  return (
    <div className="w-full max-w-[1440px] mx-auto px-5 sm:px-8 py-6 lg:py-8 space-y-6">
      {/* Header & Filter Controls */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white">
            Recording vault
          </h1>
          <p className="text-sm text-[#A1A1AA] mt-1">
            Synchronized dual masters automatically published to Movies/DuoCapture.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center p-1 rounded-lg bg-[#111315] border border-white/[0.08] text-xs">
            {(
              [
                { id: 'ALL', label: 'All' },
                { id: 'DUAL', label: 'Dual' },
                { id: 'PORTRAIT', label: '9:16' },
                { id: 'LANDSCAPE', label: '16:9' }
              ] as { id: FilterMode; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilter(opt.id)}
                className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filter === opt.id ? 'bg-[#1F2329] text-white' : 'text-[#A1A1AA] hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onStartRecording}
            className="px-4 py-2 rounded-lg bg-[#E53935] hover:bg-[#DC2626] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            New Recording
          </button>
        </div>
      </div>

      {/* Empty State */}
      {filteredSessions.length === 0 ? (
        <div className="bg-[#111315] border border-white/[0.08] rounded-xl py-20 px-6 flex flex-col items-center text-center gap-4">
          <Film className="w-8 h-8 text-[#71717A]" />
          <div>
            <h2 className="font-display text-lg font-medium text-white">
              {sessions.length === 0 ? 'No recordings in vault yet' : 'No takes match this filter'}
            </h2>
            <p className="text-sm text-[#A1A1AA] mt-1 max-w-md">
              {sessions.length === 0
                ? 'Open the Studio monitor and press the shutter button to capture your first synchronized 9:16 and 16:9 video pair.'
                : 'Switch the filter above to view your other captured formats.'}
            </p>
          </div>
          <button
            type="button"
            onClick={sessions.length === 0 ? onStartRecording : () => setFilter('ALL')}
            className="px-4 py-2 rounded-lg bg-[#F59E0B] hover:bg-[#D97706] text-[#090A0B] text-xs font-semibold transition-colors cursor-pointer"
          >
            {sessions.length === 0 ? 'Open Studio Monitor' : 'Show All Takes'}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {filteredSessions.map((session) => {
            const totalBytes =
              (session.verticalFile?.sizeBytes || 0) + (session.horizontalFile?.sizeBytes || 0);

            return (
              <article
                key={session.id}
                className="bg-[#111315] border border-white/[0.08] rounded-xl overflow-hidden flex flex-col"
              >
                {/* Media Preview Strip */}
                <div className="grid grid-cols-12 gap-2 p-4 pb-3 bg-[#0B0C0E]">
                  {session.verticalFile ? (
                    <button
                      type="button"
                      onClick={() => handleOpenSession(session, session.horizontalFile ? 'sync' : 'vertical')}
                      className="col-span-4 relative aspect-[9/16] rounded-lg overflow-hidden bg-black group cursor-pointer border border-[#22C55E]/40"
                    >
                      <video
                        src={session.verticalFile.url}
                        muted
                        playsInline
                        preload="metadata"
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-black/30 group-hover:bg-black/15 transition-colors flex items-center justify-center">
                        <span className="w-9 h-9 rounded-full bg-black/70 text-white flex items-center justify-center group-hover:scale-105 transition-transform">
                          <Play className="w-4 h-4 ml-0.5 fill-current" />
                        </span>
                      </div>
                      <span className="absolute bottom-2 left-2 text-[11px] font-mono-tech text-[#22C55E] bg-black/70 px-1.5 py-0.5 rounded">
                        9:16
                      </span>
                    </button>
                  ) : (
                    <div className="col-span-4 aspect-[9/16] rounded-lg bg-[#111315] border border-dashed border-white/10 flex items-center justify-center text-[11px] text-[#71717A]">
                      Omitted
                    </div>
                  )}

                  {session.horizontalFile ? (
                    <button
                      type="button"
                      onClick={() => handleOpenSession(session, session.verticalFile ? 'sync' : 'horizontal')}
                      className="col-span-8 relative aspect-[16/9] self-center rounded-lg overflow-hidden bg-black group cursor-pointer border border-[#F59E0B]/40"
                    >
                      <video
                        src={session.horizontalFile.url}
                        muted
                        playsInline
                        preload="metadata"
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-black/30 group-hover:bg-black/15 transition-colors flex items-center justify-center">
                        <span className="w-10 h-10 rounded-full bg-black/70 text-white flex items-center justify-center group-hover:scale-105 transition-transform">
                          <Play className="w-4 h-4 ml-0.5 fill-current" />
                        </span>
                      </div>
                      <span className="absolute bottom-2 left-2 text-[11px] font-mono-tech text-[#F59E0B] bg-black/70 px-1.5 py-0.5 rounded">
                        16:9
                      </span>
                    </button>
                  ) : (
                    <div className="col-span-8 aspect-[16/9] self-center rounded-lg bg-[#111315] border border-dashed border-white/10 flex items-center justify-center text-[11px] text-[#71717A]">
                      Omitted
                    </div>
                  )}
                </div>

                {/* Unboxed Editorial Metadata & Actions */}
                <div className="p-4 flex items-center justify-between gap-4 border-t border-white/[0.06]">
                  <div className="min-w-0">
                    <h2 className="text-sm font-medium text-white truncate">
                      Take {session.id.replace('rec_', '')}
                    </h2>
                    <p className="text-xs text-[#A1A1AA] font-mono-tech mt-0.5 truncate">
                      {session.durationSec}s · {formatBytes(totalBytes)} · {session.technicalMetadata.audioSampleRateHz / 1000} kHz · Saved
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleOpenSession(session, session.verticalFile && session.horizontalFile ? 'sync' : session.verticalFile ? 'vertical' : 'horizontal')}
                      className="px-3 py-1.5 rounded-lg bg-[#171A1E] hover:bg-[#1F2329] text-white text-xs font-medium transition-colors cursor-pointer"
                    >
                      Play
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadBoth(session)}
                      className="p-2 rounded-lg text-[#A1A1AA] hover:text-white hover:bg-white/[0.05] transition-colors cursor-pointer"
                      title="Download files"
                    >
                      <Download className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteSession(session.id)}
                      className="p-2 rounded-lg text-[#A1A1AA] hover:text-[#E53935] hover:bg-[#E53935]/10 transition-colors cursor-pointer"
                      title="Delete recording"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Synchronized Dual Playback Lightbox */}
      {activeSession && (
        <div
          className="fixed inset-0 z-50 bg-black/92 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6"
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveSession(null);
          }}
        >
          <div className="w-full max-w-5xl bg-[#111315] border border-white/[0.1] rounded-xl overflow-hidden animate-surface-enter">
            {/* Header */}
            <div className="px-5 py-3.5 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-4">
                <span className="font-display text-sm font-medium text-white">
                  Take {activeSession.id.replace('rec_', '')}
                </span>

                <div className="flex items-center p-0.5 rounded-md bg-[#090A0B] text-xs">
                  {activeSession.verticalFile && activeSession.horizontalFile && (
                    <button
                      type="button"
                      onClick={() => setPlayerLayout('sync')}
                      className={`px-2.5 py-1 rounded font-medium cursor-pointer ${
                        playerLayout === 'sync' ? 'bg-[#1F2329] text-white' : 'text-[#A1A1AA] hover:text-white'
                      }`}
                    >
                      Sync Side-by-Side
                    </button>
                  )}
                  {activeSession.verticalFile && (
                    <button
                      type="button"
                      onClick={() => setPlayerLayout('vertical')}
                      className={`px-2.5 py-1 rounded font-medium cursor-pointer ${
                        playerLayout === 'vertical' ? 'bg-[#22C55E] text-[#090A0B]' : 'text-[#A1A1AA] hover:text-white'
                      }`}
                    >
                      9:16
                    </button>
                  )}
                  {activeSession.horizontalFile && (
                    <button
                      type="button"
                      onClick={() => setPlayerLayout('horizontal')}
                      className={`px-2.5 py-1 rounded font-medium cursor-pointer ${
                        playerLayout === 'horizontal' ? 'bg-[#F59E0B] text-[#090A0B]' : 'text-[#A1A1AA] hover:text-white'
                      }`}
                    >
                      16:9
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                {playerLayout === 'sync' && (
                  <>
                    <button
                      type="button"
                      onClick={toggleSyncPlay}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1F2329] text-white text-xs font-medium cursor-pointer"
                    >
                      {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      <span>{isPlaying ? 'Pause' : 'Play'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsMuted(!isMuted)}
                      className="p-1.5 rounded-lg text-[#A1A1AA] hover:text-white cursor-pointer"
                      aria-label={isMuted ? 'Unmute playback' : 'Mute playback'}
                    >
                      {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => setActiveSession(null)}
                  className="p-1.5 rounded-lg text-[#A1A1AA] hover:text-white cursor-pointer"
                  aria-label="Close player"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Viewport */}
            <div className="p-6 bg-[#050607] min-h-[420px] flex items-center justify-center">
              {playerLayout === 'sync' && activeSession.verticalFile && activeSession.horizontalFile && (
                <div className="w-full flex flex-col md:flex-row items-center justify-center gap-6">
                  <div className="flex flex-col items-center gap-2 shrink-0">
                    <video
                      ref={vertVideoRef}
                      src={activeSession.verticalFile.url}
                      autoPlay
                      loop
                      muted={isMuted}
                      playsInline
                      className="h-[46vh] max-h-[420px] aspect-[9/16] rounded-lg border border-[#22C55E]/60 bg-black"
                    />
                    <span className="text-[11px] font-mono-tech text-[#22C55E]">9:16 Vertical</span>
                  </div>
                  <div className="flex flex-col items-center gap-2 w-full max-w-xl">
                    <video
                      ref={horizVideoRef}
                      src={activeSession.horizontalFile.url}
                      autoPlay
                      loop
                      muted
                      playsInline
                      className="w-full max-h-[420px] aspect-[16/9] rounded-lg border border-[#F59E0B]/60 bg-black"
                    />
                    <span className="text-[11px] font-mono-tech text-[#F59E0B]">16:9 Widescreen</span>
                  </div>
                </div>
              )}

              {playerLayout === 'vertical' && activeSession.verticalFile && (
                <video
                  src={activeSession.verticalFile.url}
                  controls
                  autoPlay
                  loop
                  className="max-h-[62vh] aspect-[9/16] rounded-lg border border-[#22C55E]/60 bg-black"
                />
              )}

              {playerLayout === 'horizontal' && activeSession.horizontalFile && (
                <video
                  src={activeSession.horizontalFile.url}
                  controls
                  autoPlay
                  loop
                  className="w-full max-w-3xl max-h-[62vh] aspect-[16/9] rounded-lg border border-[#F59E0B]/60 bg-black"
                />
              )}
            </div>

            {/* Footer actions */}
            <div className="px-5 py-3 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-3 text-xs text-[#A1A1AA]">
              <span className="font-mono-tech">
                {activeSession.technicalMetadata.videoBitrateMbps} Mbps · {activeSession.technicalMetadata.audioSampleRateHz / 1000} kHz AAC · Drift {activeSession.diagnostics.syncDriftMs.toFixed(1)} ms
              </span>

              <div className="flex items-center gap-3">
                {activeSession.verticalFile && (
                  <button
                    type="button"
                    onClick={() => handleDownload(activeSession.verticalFile!)}
                    className="text-[#22C55E] hover:underline font-medium cursor-pointer"
                  >
                    Download 9:16
                  </button>
                )}
                {activeSession.horizontalFile && (
                  <button
                    type="button"
                    onClick={() => handleDownload(activeSession.horizontalFile!)}
                    className="text-[#F59E0B] hover:underline font-medium cursor-pointer"
                  >
                    Download 16:9
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
