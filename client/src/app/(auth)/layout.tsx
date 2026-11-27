export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-10 relative overflow-hidden">
      {/* Ambient Aero glass glow */}
      <div
        className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[36rem] h-72 rounded-full opacity-35 blur-3xl"
        style={{
          background:
            'radial-gradient(circle, rgba(56, 189, 248, 0.35), rgba(16, 185, 129, 0.25), rgba(139, 92, 246, 0.15), transparent 75%)',
        }}
        aria-hidden="true"
      />
      <div className="w-full max-w-md relative z-10">
        {/* Logo */}
        <div className="flex items-center justify-center gap-3 mb-7">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center"
            style={{
              background: 'linear-gradient(135deg, #38BDF8 0%, #6366F1 55%, #A855F7 100%)',
              boxShadow: '0 8px 22px rgba(99, 102, 241, 0.45), inset 0 1px 1px rgba(255, 255, 255, 0.5)',
            }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 2L3 7v10l9 5 9-5V7l-9-5z" />
              <path d="M3 7l9 5 9-5M12 12v10" />
            </svg>
          </div>
          <div>
            <span className="block text-lg font-bold tracking-tight text-white leading-none">LifeOS</span>
            <span className="block text-[11px] text-[var(--color-text-secondary)] mt-0.5">Plan • Build • Execute</span>
          </div>
        </div>
        <div className="aero-glass rounded-[var(--radius-xl)] p-7">
          {children}
        </div>
      </div>
    </div>
  );
}
