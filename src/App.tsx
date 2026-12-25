import { useEffect, useMemo, useState } from 'react';
import { SpeedInsights } from '@vercel/speed-insights/react';
import { Navbar, AppTab } from './components/Navbar';
import { CameraViewfinder } from './components/CameraViewfinder';
import { DualFramingPreview } from './components/DualFramingPreview';
import { GalleryView } from './components/GalleryView';
import { AndroidProjectExplorer } from './components/AndroidProjectExplorer';
import { PipelineVisualizer } from './components/PipelineVisualizer';
import { SettingsModal } from './components/SettingsModal';
import { RecordingCompleteModal } from './components/RecordingCompleteModal';
import { DualRecorderService } from './services/dualRecorder';
import { CameraSettings, DualRecordingSession } from './types/camera';

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('camera');
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [sessions, setSessions] = useState<DualRecordingSession[]>([]);

  const [completedSession, setCompletedSession] = useState<DualRecordingSession | null>(null);
  const [isCompleteModalOpen, setIsCompleteModalOpen] = useState(false);
  const [previewVideo, setPreviewVideo] = useState<{ url: string; title: string } | null>(null);

  const [settings, setSettings] = useState<CameraSettings>({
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
  });

  const recorder = useMemo(() => new DualRecorderService(), []);

  useEffect(() => {
    return () => recorder.destroy();
  }, [recorder]);

  const handleRecordingCompleted = (newSession: DualRecordingSession) => {
    setSessions((prev) => [newSession, ...prev]);
    setCompletedSession(newSession);
    setIsCompleteModalOpen(true);
  };

  const handleDeleteSession = (id: string) => {
    setSessions((prev) => prev.filter((s) => s.id !== id));
    if (completedSession?.id === id) setCompletedSession(null);
  };

  const handleDeleteSingleFile = (sessionId: string, isVertical: boolean) => {
    setSessions((prev) =>
      prev.map((s) =>
        s.id !== sessionId
          ? s
          : {
              ...s,
              verticalFile: isVertical ? undefined : s.verticalFile,
              horizontalFile: !isVertical ? undefined : s.horizontalFile
            }
      )
    );
  };

  return (
    <div className="min-h-screen bg-[#090A0B] text-[#F4F4F5] flex flex-col">
      <Navbar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        galleryCount={sessions.length}
      />

      <main className="flex-1 flex flex-col">
        {activeTab === 'camera' && (
          <CameraViewfinder
            recorder={recorder}
            settings={settings}
            onUpdateSettings={setSettings}
            onRecordingCompleted={handleRecordingCompleted}
            onOpenFraming={() => setActiveTab('framing')}
            onOpenSettings={() => setIsSettingsOpen(true)}
          />
        )}

        {activeTab === 'framing' && (
          <DualFramingPreview
            recorder={recorder}
            onReturnToCamera={() => setActiveTab('camera')}
          />
        )}

        {activeTab === 'gallery' && (
          <GalleryView
            sessions={sessions}
            onDeleteSession={handleDeleteSession}
            onDeleteSingleFile={handleDeleteSingleFile}
            onStartRecording={() => setActiveTab('camera')}
          />
        )}

        {activeTab === 'pipeline' && <PipelineVisualizer />}

        {activeTab === 'code' && (
          <AndroidProjectExplorer latestSession={sessions[0]} />
        )}
      </main>

      <footer className="border-t border-white/[0.06] py-5 mt-8">
        <div className="max-w-[1440px] mx-auto px-5 sm:px-8 flex flex-wrap items-center justify-between gap-3 text-xs text-[#71717A]">
          <span>DuoCapture — Native Android Dual-Aspect Camera</span>
          <span className="font-mono-tech">Camera2 · EGL14 · MediaCodec · MediaStore</span>
        </div>
      </footer>

      <RecordingCompleteModal
        session={completedSession}
        isOpen={isCompleteModalOpen}
        onClose={() => setIsCompleteModalOpen(false)}
        onOpenGallery={() => {
          setIsCompleteModalOpen(false);
          setActiveTab('gallery');
        }}
        onPlayVideo={(url, title) => setPreviewVideo({ url, title })}
      />

      {isSettingsOpen && (
        <SettingsModal
          settings={settings}
          onUpdateSettings={setSettings}
          onClose={() => setIsSettingsOpen(false)}
        />
      )}

      {previewVideo && (
        <div
          className="fixed inset-0 z-[60] bg-black/94 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewVideo(null);
          }}
        >
          <div className="w-full max-w-3xl bg-[#111315] border border-white/[0.1] rounded-xl overflow-hidden animate-surface-enter">
            <div className="px-5 py-3 border-b border-white/[0.08] flex items-center justify-between gap-4">
              <span className="text-xs font-mono-tech text-white truncate">{previewVideo.title}</span>
              <button
                type="button"
                onClick={() => setPreviewVideo(null)}
                className="px-3 py-1 rounded-md bg-[#1F2329] hover:bg-[#272C34] text-xs font-medium text-white cursor-pointer"
              >
                Close
              </button>
            </div>
            <div className="p-5 bg-[#050607] flex items-center justify-center">
              <video
                src={previewVideo.url}
                controls
                autoPlay
                className="max-h-[68vh] rounded-lg"
              />
            </div>
          </div>
        </div>
      )}

      <SpeedInsights />
    </div>
  );
}
