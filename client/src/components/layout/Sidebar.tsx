'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useUIStore } from '@/store/ui.store';

const navItems = [
  {
    label: 'Canvas',
    href: '/canvas',
    icon: (
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6h-5v6H4a1 1 0 0 1-1-1v-9.5z" />
      </svg>
    ),
  },
  {
    label: 'Matrix',
    href: '/matrix',
    icon: (
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="3" width="7.5" height="7.5" rx="2" />
        <rect x="13.5" y="3" width="7.5" height="7.5" rx="2" />
        <rect x="3" y="13.5" width="7.5" height="7.5" rx="2" />
        <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2" />
      </svg>
    ),
  },
  {
    label: 'Weekly',
    href: '/weekly',
    icon: (
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="4" width="18" height="18" rx="3" ry="3" />
        <line x1="16" y1="2" x2="16" y2="6" />
        <line x1="8" y1="2" x2="8" y2="6" />
        <line x1="3" y1="10" x2="21" y2="10" />
      </svg>
    ),
  },
  {
    label: 'Progress',
    href: '/progress',
    icon: (
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <line x1="18" y1="20" x2="18" y2="10" />
        <line x1="12" y1="20" x2="12" y2="4" />
        <line x1="6" y1="20" x2="6" y2="14" />
      </svg>
    ),
  },
];

const blockLegendItems = [
  { label: 'Projects', color: 'text-violet-400', dot: 'bg-violet-400 shadow-[0_0_8px_#8B5CF6]' },
  { label: 'Goals', color: 'text-emerald-400', dot: 'bg-emerald-400 shadow-[0_0_8px_#10B981]' },
  { label: 'Tasks', color: 'text-sky-400', dot: 'bg-sky-400 shadow-[0_0_8px_#38BDF8]' },
  { label: 'Events', color: 'text-amber-400', dot: 'bg-amber-400 shadow-[0_0_8px_#F59E0B]' },
];

export function Sidebar() {
  const pathname = usePathname();
  const { sidebarOpen, openBrainDump, openAgent } = useUIStore();

  return (
    <aside
      className={`
        fixed left-0 top-0 h-full z-40
        aero-glass border-r border-[var(--color-border-default)]
        transition-all duration-200 flex flex-col select-none
        ${sidebarOpen ? 'w-60' : 'w-16'}
      `}
      role="navigation"
      aria-label="Main navigation"
    >
      {/* Dimensional Brand Header */}
      <div className="flex items-center gap-3 px-4 h-16 border-b border-[var(--color-border-muted)]">
        <div
          className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 relative overflow-hidden"
          style={{
            background: 'linear-gradient(135deg, #38BDF8 0%, #6366F1 55%, #A855F7 100%)',
            boxShadow: '0 6px 18px rgba(99, 102, 241, 0.45), inset 0 1px 1px rgba(255, 255, 255, 0.5)',
          }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
            <path
              d="M12 2L3 7v10l9 5 9-5V7l-9-5z"
              stroke="white"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="rgba(255,255,255,0.18)"
            />
            <path d="M3 7l9 5 9-5M12 12v10" stroke="white" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </div>
        {sidebarOpen && (
          <div className="min-w-0">
            <span className="block text-base font-bold text-white tracking-tight leading-none">
              LifeOS
            </span>
            <span className="block text-[10px] font-medium text-[var(--color-text-secondary)] tracking-wider mt-1">
              Plan • Build • Execute
            </span>
          </div>
        )}
      </div>

      {/* Primary Navigation */}
      <nav className="flex-1 py-4 px-3 space-y-1.5 overflow-y-auto">
        {navItems.map((item) => {
          const isActive = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`
                group relative flex items-center gap-3 px-3.5 py-2.5 rounded-full
                text-sm font-medium transition-all duration-200
                ${
                  isActive
                    ? 'aero-pill-emerald text-white'
                    : 'text-[var(--color-text-secondary)] hover:bg-white/[0.06] hover:text-white'
                }
              `}
              aria-current={isActive ? 'page' : undefined}
            >
              <span className={`flex-shrink-0 ${isActive ? 'text-emerald-300' : 'text-[var(--color-text-secondary)] group-hover:text-white'}`}>
                {item.icon}
              </span>
              {sidebarOpen && (
                <>
                  <span className="flex-1 truncate">{item.label}</span>
                  {isActive && (
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="opacity-80">
                      <polyline points="9 18 15 12 9 6" />
                    </svg>
                  )}
                </>
              )}
            </Link>
          );
        })}

        {/* Quick AI Actions in Sidebar (matching reference image) */}
        <div className="pt-2 space-y-1">
          <button
            type="button"
            onClick={openBrainDump}
            className="w-full flex items-center gap-3 px-3.5 py-2 rounded-full text-sm font-medium text-[var(--color-text-secondary)] hover:bg-white/[0.06] hover:text-white transition-all cursor-pointer"
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-emerald-400 flex-shrink-0">
              <path d="M12 3a6 6 0 0 0-6 6c0 4 6 9 6 9s6-5 6-9a6 6 0 0 0-6-6z" />
            </svg>
            {sidebarOpen && <span>Brain Dump</span>}
          </button>

          <button
            type="button"
            onClick={openAgent}
            className="w-full flex items-center gap-3 px-3.5 py-2 rounded-full text-sm font-medium text-[var(--color-text-secondary)] hover:bg-white/[0.06] hover:text-white transition-all cursor-pointer"
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-amber-400 flex-shrink-0">
              <path d="M12 2l2.4 7.2L22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8L12 2z" />
            </svg>
            {sidebarOpen && <span>AI Agent</span>}
          </button>
        </div>

        {/* Workspace Block Types Section (matching reference sidebar) */}
        {sidebarOpen && (
          <div className="pt-4 mt-4 border-t border-[var(--color-border-muted)] space-y-1">
            <p className="px-3.5 pb-1 text-[10px] font-semibold uppercase tracking-widest text-[var(--color-text-muted)]">
              Workspace Blocks
            </p>
            {blockLegendItems.map((b) => (
              <Link
                key={b.label}
                href="/canvas"
                className="flex items-center gap-3 px-3.5 py-1.5 rounded-full text-xs font-medium text-[var(--color-text-secondary)] hover:text-white hover:bg-white/[0.04] transition-colors"
              >
                <span className={`w-2 h-2 rounded-full ${b.dot}`} />
                <span>{b.label}</span>
              </Link>
            ))}
          </div>
        )}
      </nav>

      {/* Frutiger Aero Glass Orb Accent & Footer */}
      {sidebarOpen ? (
        <div className="p-3 space-y-2.5">
          <div
            className="relative h-20 rounded-2xl overflow-hidden border border-sky-300/25 p-3 flex flex-col justify-end"
            style={{
              background:
                'radial-gradient(circle at 30% 25%, rgba(255,255,255,0.35), transparent 45%), linear-gradient(180deg, rgba(56,189,248,0.32) 0%, rgba(16,185,129,0.38) 68%, rgba(6,78,59,0.75) 100%)',
              boxShadow:
                '0 10px 24px rgba(2, 6, 23, 0.55), inset 0 1px 2px rgba(255, 255, 255, 0.45), inset 0 -4px 12px rgba(16, 185, 129, 0.35)',
            }}
            aria-hidden="true"
          >
            <div className="absolute -top-6 -right-4 w-20 h-20 rounded-full bg-sky-300/25 blur-md" />
            <span className="relative text-[11px] font-semibold text-white drop-shadow">
              Visual Second Brain
            </span>
            <span className="relative text-[10px] text-emerald-100/85">
              AI Planning Workspace
            </span>
          </div>
          <div className="flex items-center justify-between px-2 text-[11px] text-[var(--color-text-muted)]">
            <span>v1.0</span>
            <span className="font-medium text-[var(--color-text-secondary)]">LifeOS</span>
          </div>
        </div>
      ) : (
        <div className="py-3 border-t border-[var(--color-border-muted)] text-center">
          <span className="text-[10px] text-[var(--color-text-muted)]">v1.0</span>
        </div>
      )}
    </aside>
  );
}
