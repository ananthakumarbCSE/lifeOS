'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Spinner } from '@/components/ui/Spinner';
import { QUADRANT_LABELS, CATEGORY_LABELS } from '@/types/node.types';
import type { EisenhowerQuadrant, GoalCategory } from '@/types/node.types';

interface Goal {
  _id: string;
  title: string;
  category: GoalCategory;
  priority: string;
  status: string;
  eisenhowerQuadrant: EisenhowerQuadrant | null;
  estimatedHours: number;
  deadline: string | null;
}

const quadrantConfig: Record<
  EisenhowerQuadrant,
  { title: string; subtitle: string; borderColor: string; headerGradient: string; dotClass: string }
> = {
  'urgent-important': {
    title: 'Do First',
    subtitle: 'Urgent & Important',
    borderColor: 'rgba(244, 63, 94, 0.45)',
    headerGradient: 'linear-gradient(180deg, rgba(244, 63, 94, 0.22), rgba(15, 23, 42, 0.4))',
    dotClass: 'bg-rose-400 shadow-[0_0_8px_#F43F5E]',
  },
  'important-not-urgent': {
    title: 'Schedule',
    subtitle: 'Important, Not Urgent',
    borderColor: 'rgba(16, 185, 129, 0.45)',
    headerGradient: 'linear-gradient(180deg, rgba(16, 185, 129, 0.22), rgba(15, 23, 42, 0.4))',
    dotClass: 'bg-emerald-400 shadow-[0_0_8px_#10B981]',
  },
  'urgent-not-important': {
    title: 'Delegate',
    subtitle: 'Urgent, Not Important',
    borderColor: 'rgba(245, 158, 11, 0.45)',
    headerGradient: 'linear-gradient(180deg, rgba(245, 158, 11, 0.22), rgba(15, 23, 42, 0.4))',
    dotClass: 'bg-amber-400 shadow-[0_0_8px_#F59E0B]',
  },
  neither: {
    title: 'Eliminate',
    subtitle: 'Neither Urgent nor Important',
    borderColor: 'rgba(148, 163, 184, 0.24)',
    headerGradient: 'linear-gradient(180deg, rgba(148, 163, 184, 0.14), rgba(15, 23, 42, 0.4))',
    dotClass: 'bg-slate-400',
  },
};

const quadrants: EisenhowerQuadrant[] = [
  'urgent-important',
  'important-not-urgent',
  'urgent-not-important',
  'neither',
];

export function MatrixView() {
  const [goals, setGoals] = useState<Goal[]>([]);
  const [classifying, setClassifying] = useState(false);

  const { isLoading: loading } = useQuery({
    queryKey: ['matrix-goals'],
    queryFn: async () => {
      const { data } = await apiClient.get('/goals?limit=100');
      setGoals(data.goals);
      return data.goals as Goal[];
    },
    staleTime: 30_000,
    retry: 1,
  });

  async function handleClassify() {
    setClassifying(true);
    try {
      const { data } = await apiClient.post('/ai/eisenhower');
      const updated = goals.map((g) => {
        const classification = data.classifications.find((c: { goalId: string }) => c.goalId === g._id);
        if (classification) {
          return { ...g, eisenhowerQuadrant: classification.quadrant as EisenhowerQuadrant };
        }
        return g;
      });
      setGoals(updated);

      for (const c of data.classifications) {
        await apiClient.patch(`/goals/${c.goalId}`, { eisenhowerQuadrant: c.quadrant });
      }
    } catch (error) {
      console.error('Failed to classify:', error);
    } finally {
      setClassifying(false);
    }
  }

  async function handleOverride(goalId: string, newQuadrant: EisenhowerQuadrant) {
    setGoals((prev) =>
      prev.map((g) => (g._id === goalId ? { ...g, eisenhowerQuadrant: newQuadrant } : g))
    );
    try {
      await apiClient.patch(`/goals/${goalId}`, { eisenhowerQuadrant: newQuadrant });
    } catch (error) {
      console.error('Failed to update quadrant:', error);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Spinner size="lg" />
      </div>
    );
  }

  const activeGoals = goals.filter((g) => g.status !== 'completed');

  return (
    <div className="h-full flex flex-col p-6 space-y-5 overflow-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Eisenhower Matrix</h1>
          <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">
            Prioritize your {activeGoals.length} active goal{activeGoals.length !== 1 ? 's' : ''} by urgency and strategic impact.
          </p>
        </div>
        <Button onClick={handleClassify} loading={classifying} disabled={activeGoals.length === 0}>
          Classify with AI
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 flex-1 min-h-0">
        {quadrants.map((q) => {
          const config = quadrantConfig[q];
          const quadrantGoals = activeGoals.filter((g) => g.eisenhowerQuadrant === q);

          return (
            <div
              key={q}
              className="flex flex-col aero-card overflow-hidden"
              style={{ borderColor: config.borderColor }}
            >
              <div
                className="px-4 py-3 border-b flex items-center justify-between"
                style={{ borderColor: config.borderColor, background: config.headerGradient }}
              >
                <div className="flex items-center gap-2.5">
                  <span className={`w-2.5 h-2.5 rounded-full ${config.dotClass}`} />
                  <div>
                    <h3 className="text-sm font-semibold text-white leading-tight">{config.title}</h3>
                    <p className="text-[10px] text-[var(--color-text-secondary)]">{config.subtitle}</p>
                  </div>
                </div>
                <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-white/[0.06] text-white border border-white/[0.1]">
                  {quadrantGoals.length}
                </span>
              </div>
              <div className="flex-1 p-3.5 space-y-2.5 overflow-y-auto">
                {quadrantGoals.length === 0 && (
                  <p className="text-xs text-[var(--color-text-muted)] text-center py-6">No goals in this quadrant</p>
                )}
                {quadrantGoals.map((goal) => (
                  <div
                    key={goal._id}
                    className="p-3 rounded-xl bg-slate-900/65 border border-white/[0.08] shadow-inner space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-xs font-semibold text-white">{goal.title}</h4>
                      {goal.estimatedHours > 0 && (
                        <span className="text-[10px] font-mono text-emerald-300/85 flex-shrink-0">
                          {goal.estimatedHours}h
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <Badge size="sm">{CATEGORY_LABELS[goal.category]}</Badge>
                      <select
                        value={q}
                        onChange={(e) => handleOverride(goal._id, e.target.value as EisenhowerQuadrant)}
                        className="text-[11px] px-2.5 py-1 aero-input-well text-[var(--color-text-secondary)] rounded-lg cursor-pointer"
                        aria-label={`Change quadrant for ${goal.title}`}
                      >
                        {quadrants.map((opt) => (
                          <option key={opt} value={opt} className="bg-[#0D1527] text-white">
                            {QUADRANT_LABELS[opt]}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {/* Unclassified goals */}
      {activeGoals.filter((g) => !g.eisenhowerQuadrant).length > 0 && (
        <div className="aero-card p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)] mb-2.5">
            Unclassified Goals ({activeGoals.filter((g) => !g.eisenhowerQuadrant).length})
          </h3>
          <div className="flex flex-wrap gap-2">
            {activeGoals
              .filter((g) => !g.eisenhowerQuadrant)
              .map((goal) => (
                <span
                  key={goal._id}
                  className="text-xs px-3 py-1 aero-pill-dark rounded-full"
                >
                  {goal.title}
                </span>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
