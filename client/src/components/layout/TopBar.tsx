'use client';

import { useAuthStore } from '@/store/auth.store';
import { useUIStore } from '@/store/ui.store';
import { Button } from '@/components/ui/Button';

export function TopBar() {
  const { user, logout } = useAuthStore();
  const { toggleSidebar, openBrainDump, openYouTubeExtractor, openAgent } = useUIStore();

  return (
    <header className="h-16 aero-glass border-b border-[var(--color-border-default)] flex items-center justify-between px-5 gap-4 z-30">
      {/* Left: Sidebar Toggle & Recessed Search Bar */}
      <div className="flex items-center gap-3 flex-1 min-w-0">
        <button
          onClick={toggleSidebar}
          className="p-2 rounded-xl aero-pill-dark text-[var(--color-text-secondary)] hover:text-white transition-all cursor-pointer flex-shrink-0"
          aria-label="Toggle sidebar"
        >
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <line x1="3" y1="6" x2="21" y2="6" />
            <line x1="3" y1="12" x2="21" y2="12" />
            <line x1="3" y1="18" x2="21" y2="18" />
          </svg>
        </button>

        {/* Tactile Recessed Search Pill (matching reference top bar) */}
        <div className="hidden md:flex items-center gap-2.5 px-3.5 py-1.5 rounded-full aero-input-well max-w-xs w-full">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-[var(--color-text-muted)] flex-shrink-0">
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            type="search"
            placeholder="Search goals, tasks, projects..."
            aria-label="Search workspace"
            className="bg-transparent text-xs text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] focus:outline-none w-full"
          />
          <kbd className="hidden lg:inline-flex items-center px-2 py-0.5 text-[10px] font-mono text-[var(--color-text-secondary)] bg-white/[0.06] border border-white/[0.1] rounded-md flex-shrink-0">
            Ctrl K
          </kbd>
        </div>

        {/* Glossy Capsule Action Pills */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={openBrainDump}
            className="aero-pill-emerald inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-emerald-300">
              <path d="M12 3a6 6 0 0 0-6 6c0 4 6 9 6 9s6-5 6-9a6 6 0 0 0-6-6z" />
            </svg>
            <span>Brain Dump</span>
          </button>

          <button
            type="button"
            onClick={openYouTubeExtractor}
            className="aero-pill-dark inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" className="text-sky-400">
              <polygon points="6 3 20 12 6 21 6 3" />
            </svg>
            <span>YouTube</span>
          </button>

          <button
            type="button"
            onClick={openAgent}
            className="aero-pill-violet inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-sky-200">
              <path d="M12 2l2.2 6.6L21 11l-6.8 2.4L12 20l-2.2-6.6L3 11l6.8-2.4L12 2z" />
            </svg>
            <span>Agent</span>
          </button>
        </div>
      </div>

      {/* Right: Status & User Profile Capsule */}
      <div className="flex items-center gap-3 flex-shrink-0">
        {user && (
          <div className="flex items-center gap-2.5 pl-1.5 pr-3 py-1 rounded-full aero-pill-dark">
            <div
              className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold text-white shadow-inner"
              style={{
                background: 'linear-gradient(135deg, #38BDF8 0%, #10B981 100%)',
                boxShadow: 'inset 0 1px 1px rgba(255,255,255,0.45)',
              }}
              aria-hidden="true"
            >
              {user.displayName?.charAt(0).toUpperCase() || 'U'}
            </div>
            <span className="text-xs font-semibold tracking-wide text-[var(--color-text-primary)] max-w-[140px] truncate">
              {user.displayName}
            </span>
          </div>
        )}
        <Button variant="ghost" size="sm" onClick={logout}>
          Sign out
        </Button>
      </div>
    </header>
  );
}
