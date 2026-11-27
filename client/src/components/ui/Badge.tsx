'use client';

interface BadgeProps {
  children: React.ReactNode;
  variant?: 'default' | 'success' | 'warning' | 'danger' | 'info';
  size?: 'sm' | 'md';
}

const variantStyles = {
  default:
    'bg-slate-800/75 text-slate-300 border-slate-600/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]',
  success:
    'bg-emerald-500/18 text-emerald-300 border-emerald-400/40 shadow-[0_0_10px_rgba(16,185,129,0.15),inset_0_1px_0_rgba(255,255,255,0.16)]',
  warning:
    'bg-amber-500/18 text-amber-300 border-amber-400/40 shadow-[0_0_10px_rgba(245,158,11,0.15),inset_0_1px_0_rgba(255,255,255,0.16)]',
  danger:
    'bg-rose-500/18 text-rose-300 border-rose-400/40 shadow-[0_0_10px_rgba(244,63,94,0.15),inset_0_1px_0_rgba(255,255,255,0.16)]',
  info:
    'bg-sky-500/18 text-sky-300 border-sky-400/40 shadow-[0_0_10px_rgba(56,189,248,0.15),inset_0_1px_0_rgba(255,255,255,0.16)]',
};

export function Badge({ children, variant = 'default', size = 'sm' }: BadgeProps) {
  return (
    <span
      className={`
        inline-flex items-center font-medium border rounded-full tracking-wide
        ${size === 'sm' ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-0.5 text-xs'}
        ${variantStyles[variant]}
      `}
    >
      {children}
    </span>
  );
}

export function StatusDot({ status }: { status: string }) {
  const colorMap: Record<string, string> = {
    planned: 'bg-slate-400 shadow-[0_0_6px_rgba(148,163,184,0.5)]',
    active: 'bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.8)]',
    completed: 'bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.85)]',
    blocked: 'bg-rose-400 shadow-[0_0_8px_rgba(244,63,94,0.85)]',
  };

  return (
    <span
      className={`inline-block w-2.5 h-2.5 rounded-full flex-shrink-0 ${colorMap[status] || colorMap.planned}`}
      aria-label={`Status: ${status}`}
    />
  );
}
