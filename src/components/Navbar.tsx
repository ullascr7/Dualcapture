import React, { useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { exportAndroidProjectZip, triggerDownload } from '../services/zipExporter';

export type AppTab = 'camera' | 'framing' | 'gallery' | 'pipeline' | 'code';

interface NavbarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  galleryCount: number;
}

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  onSelectTab,
  galleryCount
}) => {
  const [isExporting, setIsExporting] = useState(false);

  const handleExportZip = async () => {
    setIsExporting(true);
    try {
      const zipBlob = await exportAndroidProjectZip();
      triggerDownload(zipBlob, 'DuoCapture-Android-Project.zip');
    } catch (e) {
      console.error('Export failed:', e);
    } finally {
      setIsExporting(false);
    }
  };

  const navItems: { id: AppTab; label: string }[] = [
    { id: 'camera', label: 'Studio' },
    { id: 'framing', label: 'Framing' },
    { id: 'gallery', label: galleryCount > 0 ? `Vault (${galleryCount})` : 'Vault' },
    { id: 'pipeline', label: 'Pipeline' },
    { id: 'code', label: 'Source' }
  ];

  return (
    <header className="sticky top-0 z-40 h-16 bg-[#090A0B]/92 backdrop-blur-md border-b border-white/[0.08]">
      <div className="max-w-[1440px] mx-auto px-5 sm:px-8 h-full flex items-center justify-between gap-8">
        {/* Zone 1: Clean single-line wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('camera')}
          className="font-display text-lg font-semibold tracking-tight text-white hover:opacity-85 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
        >
          DuoCapture
        </button>

        {/* Zone 2: 5 clean single-line text navigation links */}
        <nav className="hidden md:flex items-center gap-7 h-full" aria-label="Primary">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative h-full flex items-center text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive ? 'text-white' : 'text-[#A1A1AA] hover:text-white'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#F59E0B] transition-transform duration-200"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={handleExportZip}
            disabled={isExporting}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#F59E0B] hover:bg-[#D97706] text-[#090A0B] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            {isExporting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span>Export Android .ZIP</span>
          </button>
        </div>
      </div>

      {/* Compact mobile navigation row */}
      <nav
        className="md:hidden flex items-center gap-5 px-5 h-10 bg-[#090A0B] border-b border-white/[0.08] overflow-x-auto"
        aria-label="Mobile navigation"
      >
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`relative h-full flex items-center text-xs font-medium whitespace-nowrap shrink-0 ${
                isActive ? 'text-white' : 'text-[#A1A1AA]'
              }`}
            >
              {item.label}
              {isActive && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#F59E0B]" aria-hidden="true" />
              )}
            </button>
          );
        })}
      </nav>
    </header>
  );
};
