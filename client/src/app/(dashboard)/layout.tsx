'use client';

import { Sidebar } from '@/components/layout/Sidebar';
import { TopBar } from '@/components/layout/TopBar';
import { useUIStore } from '@/store/ui.store';
import { BrainDumpInput } from '@/features/brain-dump/components/BrainDumpInput';
import { YouTubeInput } from '@/features/youtube/components/YouTubeInput';
import { AgentPanel } from '@/features/agent/components/AgentPanel';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const {
    sidebarOpen,
    activeBrainDump,
    closeBrainDump,
    activeYouTubeExtractor,
    closeYouTubeExtractor,
    activeAgent,
    closeAgent,
  } = useUIStore();

  function handleBrainDumpApproved() {
    closeBrainDump();
    window.location.reload();
  }

  function handleYouTubeApproved() {
    closeYouTubeExtractor();
    window.location.reload();
  }

  return (
    <div className="h-screen flex overflow-hidden relative">
      {/* Ambient Frutiger Aero top-right glass light refraction */}
      <div
        className="pointer-events-none fixed -top-28 right-1/4 w-[28rem] h-56 rounded-full opacity-30 blur-3xl z-0"
        style={{
          background:
            'radial-gradient(ellipse, rgba(56, 189, 248, 0.45) 0%, rgba(16, 185, 129, 0.25) 50%, transparent 75%)',
        }}
        aria-hidden="true"
      />

      <Sidebar />

      <div
        className="flex-1 flex flex-col transition-all duration-200 relative z-10 min-w-0"
        style={{ marginLeft: sidebarOpen ? '15rem' : '4rem' }}
      >
        <TopBar />
        <main className="flex-1 overflow-hidden">
          {children}
        </main>
      </div>

      {/* Global modals */}
      <BrainDumpInput
        isOpen={activeBrainDump}
        onClose={closeBrainDump}
        onApproved={handleBrainDumpApproved}
      />
      <YouTubeInput
        isOpen={activeYouTubeExtractor}
        onClose={closeYouTubeExtractor}
        onApproved={handleYouTubeApproved}
      />
      <AgentPanel
        isOpen={activeAgent}
        onClose={closeAgent}
        onExecuted={() => window.location.reload()}
      />
    </div>
  );
}
