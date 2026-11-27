'use client';

import Link from 'next/link';
import { useAuthStore } from '@/store/auth.store';
import Silk from '@/components/ui/Silk';
import Carousel, { type CarouselItemObject } from '@/components/ui/Carousel';

const FEATURE_CARDS: CarouselItemObject[] = [
  {
    id: 'brain-dump',
    title: 'Smart Brain Dump',
    description:
      'Describe goals in natural language. AI extracts structured objectives with tasks, realistic estimates, and priorities.',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#34d399" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3a6 6 0 0 0-6 6c0 4 6 9 6 9s6-5 6-9a6 6 0 0 0-6-6z" />
      </svg>
    ),
  },
  {
    id: 'visual-canvas',
    title: 'Visual Canvas',
    description:
      'Infinite interactive canvas with draggable Goal, Project, and Task blocks, dependency edges, and real-time autosave.',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#38bdf8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <rect x="14" y="14" width="7" height="7" rx="1.5" />
      </svg>
    ),
  },
  {
    id: 'conflict-detection',
    title: 'Conflict Detection',
    description:
      'Automatically detects overlapping deadlines, workload excess, and unrealistic schedules across your weekly execution plan.',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#a78bfa" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="10" />
        <path d="M12 6v6l4 2" />
      </svg>
    ),
  },
  {
    id: 'youtube-roadmap',
    title: 'YouTube to Roadmap',
    description:
      'Paste any tutorial or lecture video link and convert its transcript into a step-by-step learning roadmap on your canvas.',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#38bdf8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <polygon points="5 3 19 12 5 21 5 3" />
      </svg>
    ),
  },
  {
    id: 'ai-agent',
    title: 'LifeOS AI Agent',
    description:
      'Your personal execution partner that plans goals, creates projects, schedules tasks, and links dependencies with approval control.',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#34d399" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3z" />
      </svg>
    ),
  },
];

export default function LandingPage() {
  const { isAuthenticated } = useAuthStore();

  return (
    <div className="min-h-screen flex flex-col relative overflow-hidden">
      {/* Interactive WebGL2 Silk Background */}
      <div className="absolute inset-0 z-0">
        <Silk
          color="#10b981"
          sheenColor="#ffffff"
          speed={5}
          scale={1}
          rotation={0}
          sheen={0.5}
          depth={0.5}
          glow={0.3}
          noiseIntensity={1.5}
          mouseInteraction
          clickRipple
          intro
          ripple={1}
          wave={1}
          variation={0}
          interactionStrength={1}
          fade={0}
          lightMode={false}
        />
        {/* Subtle atmospheric dark vignette so hero typography and glass cards stay high-contrast */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 38%, rgba(7, 11, 22, 0.35) 0%, rgba(7, 11, 22, 0.72) 70%, rgba(7, 11, 22, 0.88) 100%)',
          }}
          aria-hidden="true"
        />
      </div>

      {/* Nav */}
      <header className="aero-glass border-b border-[var(--color-border-default)] relative z-10">
        <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center"
              style={{
                background: 'linear-gradient(135deg, #38BDF8 0%, #6366F1 55%, #A855F7 100%)',
                boxShadow: '0 6px 18px rgba(99, 102, 241, 0.45), inset 0 1px 1px rgba(255, 255, 255, 0.5)',
              }}
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 2L3 7v10l9 5 9-5V7l-9-5z" />
                <path d="M3 7l9 5 9-5M12 12v10" />
              </svg>
            </div>
            <div>
              <span className="block text-base font-bold tracking-tight text-white leading-none">LifeOS</span>
              <span className="block text-[10px] text-[var(--color-text-secondary)] mt-0.5">Plan • Build • Execute</span>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {isAuthenticated ? (
              <Link
                href="/canvas"
                className="aero-pill-emerald px-5 py-2 text-sm font-semibold rounded-full transition-all"
              >
                Open App
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="px-4 py-1.5 text-sm font-medium text-[var(--color-text-secondary)] hover:text-white transition-colors"
                >
                  Sign in
                </Link>
                <Link
                  href="/register"
                  className="aero-pill-emerald px-5 py-2 text-sm font-semibold rounded-full transition-all"
                >
                  Get Started
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero */}
      <main className="flex-1 flex items-center justify-center px-6 py-16 relative z-10">
        <div className="max-w-3xl text-center space-y-10">
          <div className="space-y-5">
            <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full aero-pill-emerald text-xs font-semibold uppercase tracking-wider">
              <span className="w-2 h-2 rounded-full bg-emerald-300 shadow-[0_0_8px_#34D399]" />
              AI-Powered Visual Second Brain
            </span>
            <h1 className="text-4xl sm:text-5xl font-bold leading-tight tracking-tight text-white drop-shadow-sm">
              Transform thoughts into
              <br />
              <span className="bg-gradient-to-r from-emerald-300 via-sky-300 to-violet-300 bg-clip-text text-transparent">
                structured action plans
              </span>
            </h1>
            <p className="text-base text-[var(--color-text-secondary)] max-w-xl mx-auto leading-relaxed">
              Capture unstructured goals in natural language. LifeOS extracts objectives,
              builds visual roadmaps, detects conflicts, and generates realistic schedules — all powered by AI.
            </p>
          </div>

          <div className="flex items-center justify-center gap-4">
            <Link
              href="/register"
              className="px-7 py-3 text-sm font-semibold rounded-full bg-gradient-to-b from-emerald-400 via-emerald-500 to-emerald-600 text-white border border-emerald-300/50 shadow-[0_10px_28px_rgba(16,185,129,0.38),inset_0_1px_1px_rgba(255,255,255,0.45)] hover:brightness-110 transition-all"
            >
              Start Planning
            </Link>
            <Link
              href="/login"
              className="px-7 py-3 text-sm font-semibold rounded-full aero-pill-dark transition-all"
            >
              Sign In
            </Link>
          </div>

          {/* Interactive Feature Carousel */}
          <div className="pt-4 flex justify-center">
            <Carousel
              items={FEATURE_CARDS}
              baseWidth={640}
              aspectRatio={1.6}
              effect="scale"
              indicator="bars"
              frame={false}
              arrows
              loop
              autoplay
              autoplayDelay={4000}
              pauseOnHover
              theme="dark"
              peek={64}
              gap={16}
              radius={20}
              draggable
              round={false}
            />
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-[var(--color-border-muted)] py-4 relative z-10">
        <p className="text-center text-xs text-[var(--color-text-muted)]">
          LifeOS — Built for focused productivity
        </p>
      </footer>
    </div>
  );
}
