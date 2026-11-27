'use client';

import { useState } from 'react';
import { apiClient } from '@/lib/api-client';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import type { WeeklyPlanResponse, WeeklyDay, WeeklySession } from '@/types/api.types';

const timeSlotColors: Record<string, string> = {
  morning: '#F59E0B',
  afternoon: '#10B981',
  evening: '#38BDF8',
};

export function WeeklyView() {
  const [plan, setPlan] = useState<WeeklyPlanResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleGenerate() {
    setLoading(true);
    setError('');
    try {
      const { data } = await apiClient.post('/ai/weekly/generate');
      setPlan(data);
    } catch {
      setError('Failed to generate weekly plan. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="h-full flex flex-col p-6 space-y-5 overflow-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Weekly Plan</h1>
          <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">
            AI-generated 7-day schedule tailored to your active goals and daily working hours.
          </p>
        </div>
        <Button onClick={handleGenerate} loading={loading}>
          {plan ? 'Regenerate' : 'Generate Plan'}
        </Button>
      </div>

      {error && (
        <p className="text-xs text-rose-300 bg-rose-500/15 border border-rose-400/30 px-3.5 py-2 rounded-xl" role="alert">
          {error}
        </p>
      )}

      {loading && (
        <div className="flex-1 flex items-center justify-center">
          <div className="aero-card p-8 text-center space-y-3">
            <Spinner size="lg" />
            <p className="text-sm font-medium text-white">Generating your weekly schedule...</p>
          </div>
        </div>
      )}

      {!loading && !plan && (
        <div className="flex-1 flex items-center justify-center">
          <div className="aero-card p-8 text-center space-y-3.5 max-w-sm">
            <div
              className="w-16 h-16 rounded-2xl flex items-center justify-center mx-auto border border-sky-300/35"
              style={{
                background: 'radial-gradient(circle at 30% 30%, rgba(56, 189, 248, 0.35), rgba(99, 102, 241, 0.2))',
                boxShadow: '0 8px 24px rgba(56, 189, 248, 0.22), inset 0 1px 1px rgba(255, 255, 255, 0.35)',
              }}
            >
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#7DD3FC" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="4" width="18" height="18" rx="3" />
                <line x1="16" y1="2" x2="16" y2="6" />
                <line x1="8" y1="2" x2="8" y2="6" />
                <line x1="3" y1="10" x2="21" y2="10" />
              </svg>
            </div>
            <h3 className="text-base font-semibold text-white">No plan generated yet</h3>
            <p className="text-xs text-[var(--color-text-secondary)] leading-relaxed">
              Add goals to your workspace first, then generate a balanced 7-day execution schedule.
            </p>
          </div>
        </div>
      )}

      {plan && (
        <>
          {/* Summary Banner */}
          <div className="flex items-center gap-5 p-4 aero-card">
            <div className="px-4 py-2 rounded-xl aero-pill-emerald text-center">
              <p className="text-xl font-bold text-white leading-none">{plan.totalWeekHours}h</p>
              <p className="text-[10px] text-emerald-100/80 mt-1">Weekly Total</p>
            </div>
            <div className="flex-1 text-xs text-[var(--color-text-secondary)] leading-relaxed">
              {plan.notes}
            </div>
          </div>

          {/* 7-Day Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3 flex-1 min-h-0">
            {plan.days.map((day: WeeklyDay) => (
              <div
                key={day.dayName}
                className="flex flex-col aero-card overflow-hidden"
              >
                <div className="px-3.5 py-2.5 border-b border-[var(--color-border-default)] bg-white/[0.02] flex items-center justify-between">
                  <div>
                    <p className="text-xs font-bold text-white">{day.dayName.substring(0, 3)}</p>
                    <p className="text-[10px] text-[var(--color-text-muted)]">{day.date}</p>
                  </div>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                    {day.totalHours}h
                  </span>
                </div>
                <div className="flex-1 p-2.5 space-y-2 overflow-y-auto">
                  {day.sessions.length === 0 && (
                    <p className="text-[11px] text-[var(--color-text-muted)] text-center py-6">Rest day</p>
                  )}
                  {day.sessions.map((session: WeeklySession, i: number) => (
                    <div
                      key={i}
                      className="p-2.5 rounded-xl bg-slate-900/70 border border-white/[0.07] border-l-3 space-y-1"
                      style={{ borderLeftColor: timeSlotColors[session.timeSlot] || '#38BDF8' }}
                    >
                      <p className="text-[11px] font-semibold text-white line-clamp-2 leading-snug">
                        {session.taskTitle}
                      </p>
                      <p className="text-[10px] text-[var(--color-text-secondary)]">
                        {session.goalTitle} · {session.durationHours}h · {session.timeSlot}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
