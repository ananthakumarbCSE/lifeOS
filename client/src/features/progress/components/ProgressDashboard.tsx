'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { Spinner } from '@/components/ui/Spinner';
import { Button } from '@/components/ui/Button';
import type { ProgressData, ConflictData } from '@/types/api.types';
import { CATEGORY_LABELS } from '@/types/node.types';
import type { GoalCategory } from '@/types/node.types';

export function ProgressDashboard() {
  const [conflicts, setConflicts] = useState<ConflictData[]>([]);
  const [detecting, setDetecting] = useState(false);
  const [error, setError] = useState('');

  const { data: progress, isLoading: loading, isError, refetch } = useQuery({
    queryKey: ['progress-dashboard'],
    queryFn: async () => {
      const [progressRes, conflictsRes] = await Promise.all([
        apiClient.get('/progress'),
        apiClient.get('/progress/conflicts'),
      ]);
      setConflicts(conflictsRes.data.conflicts as ConflictData[]);
      setError('');
      return progressRes.data as ProgressData;
    },
    staleTime: 30_000,
    retry: 1,
  });

  const displayError = error || (isError ? 'Unable to load your progress data right now.' : '');

  async function handleDetectConflicts() {
    setDetecting(true);
    setError('');
    try {
      const { data } = await apiClient.post('/ai/conflicts/detect');
      setConflicts(data.conflicts.map((c: ConflictData, i: number) => ({ ...c, _id: `temp-${i}` })));
      await refetch();
    } catch (error) {
      console.error('Failed to detect conflicts:', error);
      setError('Conflict analysis could not run. Please try again.');
    } finally {
      setDetecting(false);
    }
  }

  async function handleResolveConflict(id: string) {
    try {
      await apiClient.patch(`/progress/conflicts/${id}/resolve`);
      setConflicts((prev) => prev.filter((c) => c._id !== id));
    } catch (error) {
      console.error('Failed to resolve conflict:', error);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Spinner size="lg" />
      </div>
    );
  }
  if (!progress) return null;

  return (
    <div className="h-full flex flex-col p-6 space-y-6 overflow-auto">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">Progress</h1>
        <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">
          Real-time execution analytics, conflict detection, and workspace activity.
        </p>
      </div>

      {displayError && (
        <p className="text-xs text-rose-300 bg-rose-500/15 border border-rose-400/30 px-3.5 py-2 rounded-xl" role="alert">
          {displayError}
        </p>
      )}

      {/* KPI Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Goals"
          value={progress.goals.total}
          sub={`${progress.goals.completed} completed`}
          accentColor="#10B981"
          dotClass="bg-emerald-400 shadow-[0_0_8px_#10B981]"
        />
        <StatCard
          label="Tasks"
          value={progress.tasks.total}
          sub={`${progress.tasks.completionRate}% done`}
          accentColor="#38BDF8"
          dotClass="bg-sky-400 shadow-[0_0_8px_#38BDF8]"
        />
        <StatCard
          label="Projects"
          value={progress.projects.total}
          sub={`${progress.projects.active} active`}
          accentColor="#8B5CF6"
          dotClass="bg-violet-400 shadow-[0_0_8px_#8B5CF6]"
        />
        <StatCard
          label="Avg Completion"
          value={`${progress.goals.averageCompletion}%`}
          sub="across all goals"
          accentColor="#34D399"
          dotClass="bg-emerald-300 shadow-[0_0_8px_#34D399]"
        />
      </div>

      {/* Goal Status & Category Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-5 aero-card">
          <h3 className="text-sm font-semibold text-white mb-4">Goal Status</h3>
          <div className="space-y-3">
            {(['planned', 'active', 'completed', 'blocked'] as const).map((status) => {
              const count = progress.goals[status];
              const pct = progress.goals.total > 0 ? (count / progress.goals.total) * 100 : 0;
              const colors: Record<string, string> = {
                planned: '#64748B',
                active: '#38BDF8',
                completed: '#10B981',
                blocked: '#F43F5E',
              };
              return (
                <div key={status} className="flex items-center gap-3">
                  <span className="w-20 text-xs font-medium text-[var(--color-text-secondary)] capitalize">
                    {status}
                  </span>
                  <div className="flex-1 h-2.5 bg-slate-950/70 rounded-full overflow-hidden border border-white/[0.06]">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: colors[status],
                        boxShadow: `0 0 10px ${colors[status]}`,
                      }}
                    />
                  </div>
                  <span className="w-8 text-xs font-mono text-[var(--color-text-secondary)] text-right">
                    {count}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="p-5 aero-card">
          <h3 className="text-sm font-semibold text-white mb-4">By Category</h3>
          <div className="space-y-2.5">
            {Object.entries(progress.categoryBreakdown).map(([cat, data]) => (
              <div
                key={cat}
                className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-900/55 border border-white/[0.06]"
              >
                <span className="text-xs font-medium text-[var(--color-text-primary)]">
                  {CATEGORY_LABELS[cat as GoalCategory] || cat}
                </span>
                <span className="text-xs font-mono text-emerald-300">
                  {data.completed}/{data.total}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Conflicts */}
      <div className="aero-card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">
            Conflicts{' '}
            {conflicts.length > 0 && (
              <span className="text-rose-400">({conflicts.length})</span>
            )}
          </h3>
          <Button variant="secondary" size="sm" onClick={handleDetectConflicts} loading={detecting}>
            Detect Conflicts
          </Button>
        </div>

        {conflicts.length === 0 && (
          <p className="text-xs text-[var(--color-text-muted)] py-4 text-center">
            No active conflicts detected.
          </p>
        )}

        {conflicts.map((conflict) => (
          <div
            key={conflict._id}
            className={`p-4 border rounded-2xl space-y-2 ${
              conflict.severity === 'critical'
                ? 'border-rose-400/45 bg-rose-500/12'
                : 'border-amber-400/45 bg-amber-500/12'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-white uppercase tracking-wider">
                  {conflict.severity === 'critical' ? '🔴' : '⚠️'} {conflict.type.replace(/-/g, ' ')}
                </p>
                <p className="text-xs text-[var(--color-text-primary)] mt-1 leading-relaxed">
                  {conflict.description}
                </p>
                {conflict.suggestion && (
                  <p className="text-[11px] text-[var(--color-text-secondary)] mt-1.5 italic">
                    💡 {conflict.suggestion}
                  </p>
                )}
              </div>
              <Button variant="ghost" size="sm" onClick={() => handleResolveConflict(conflict._id)}>
                Resolve
              </Button>
            </div>
          </div>
        ))}
      </div>

      {/* Recent Activity */}
      <div className="aero-card p-5 space-y-3">
        <h3 className="text-sm font-semibold text-white">Recent Activity</h3>
        <div className="divide-y divide-white/[0.06]">
          {progress.recentActivity.slice(0, 10).map((activity, i) => (
            <div key={i} className="flex items-center gap-3 py-2 text-xs text-[var(--color-text-secondary)]">
              <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#10B981] flex-shrink-0" />
              <span className="capitalize font-medium text-white">{activity.action}</span>
              <span className="text-sky-300">{activity.entityType}</span>
              <span className="ml-auto text-[10px] font-mono text-[var(--color-text-muted)]">
                {new Date(activity.createdAt).toLocaleString()}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  sub,
  accentColor,
  dotClass,
}: {
  label: string;
  value: string | number;
  sub: string;
  accentColor: string;
  dotClass: string;
}) {
  return (
    <div className="p-5 aero-card space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium text-[var(--color-text-secondary)]">{label}</p>
        <span className={`w-2.5 h-2.5 rounded-full ${dotClass}`} />
      </div>
      <p className="text-3xl font-bold tracking-tight" style={{ color: accentColor }}>
        {value}
      </p>
      <p className="text-[11px] text-[var(--color-text-muted)]">{sub}</p>
    </div>
  );
}
