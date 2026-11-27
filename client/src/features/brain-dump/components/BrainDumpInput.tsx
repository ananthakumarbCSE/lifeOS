'use client';

import { useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { apiClient, getApiErrorMessage } from '@/lib/api-client';
import type { BrainDumpResponse, BrainDumpObjective } from '@/types/api.types';
import { CATEGORY_LABELS, PRIORITY_LABELS } from '@/types/node.types';
import type { GoalCategory, PriorityLevel } from '@/types/node.types';

interface BrainDumpInputProps {
  isOpen: boolean;
  onClose: () => void;
  onApproved: () => void;
}

type Phase = 'input' | 'loading' | 'preview' | 'approving';

export function BrainDumpInput({ isOpen, onClose, onApproved }: BrainDumpInputProps) {
  const [text, setText] = useState('');
  const [phase, setPhase] = useState<Phase>('input');
  const [result, setResult] = useState<BrainDumpResponse | null>(null);
  const [error, setError] = useState('');

  async function handleAnalyze() {
    if (text.trim().length < 10) {
      setError('Please provide at least 10 characters.');
      return;
    }

    setPhase('loading');
    setError('');

    try {
      const { data } = await apiClient.post('/ai/brain-dump', { text });
      setResult(data);
      setPhase('preview');
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to analyze input. Please try again.'));
      setPhase('input');
    }
  }

  async function handleApprove() {
    if (!result) return;

    setPhase('approving');
    try {
      await apiClient.post('/ai/brain-dump/approve', { analysisId: result.analysisId });
      onApproved();
      handleReset();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to create goals. Please try again.'));
      setPhase('preview');
    }
  }

  function handleReset() {
    setText('');
    setPhase('input');
    setResult(null);
    setError('');
    onClose();
  }

  return (
    <Modal isOpen={isOpen} onClose={handleReset} title="Brain Dump" maxWidth="42rem">
      {phase === 'input' && (
        <div className="space-y-4">
          <div className="flex items-center gap-3 p-3.5 rounded-2xl aero-card">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 border border-emerald-300/40"
              style={{
                background: 'radial-gradient(circle at 30% 30%, rgba(16, 185, 129, 0.4), rgba(5, 150, 105, 0.2))',
                boxShadow: '0 0 16px rgba(16, 185, 129, 0.3), inset 0 1px 1px rgba(255, 255, 255, 0.35)',
              }}
              aria-hidden="true"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#6EE7B7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 3a6 6 0 0 0-6 6c0 4 6 9 6 9s6-5 6-9a6 6 0 0 0-6-6z" />
              </svg>
            </div>
            <p className="text-xs text-[var(--color-text-secondary)] leading-relaxed">
              Describe your goals, tasks, and plans in natural language. LifeOS AI will extract structured objectives, priorities, and sub-tasks for your canvas.
            </p>
          </div>

          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="e.g., I need to finish DSA preparation, complete my ML project, participate in a hackathon, and prepare for placements..."
            className="w-full h-44 px-4 py-3 text-sm aero-input-well text-[var(--color-text-primary)] rounded-2xl placeholder:text-[var(--color-text-muted)] focus:outline-none resize-none leading-relaxed"
            aria-label="Brain dump text input"
          />
          {error && (
            <p className="text-xs text-rose-300 bg-rose-500/15 border border-rose-400/30 px-3.5 py-2 rounded-xl" role="alert">
              {error}
            </p>
          )}
          <div className="flex justify-end">
            <Button onClick={handleAnalyze} disabled={text.trim().length < 10}>
              Analyze with AI
            </Button>
          </div>
        </div>
      )}

      {phase === 'loading' && (
        <div className="flex flex-col items-center justify-center py-12 space-y-4">
          <div className="w-11 h-11 border-2 border-emerald-400 border-t-transparent rounded-full animate-spin shadow-[0_0_16px_rgba(16,185,129,0.4)]" />
          <p className="text-sm font-medium text-white">Analyzing your thoughts...</p>
          <p className="text-xs text-[var(--color-text-muted)]">Extracting structured goals and action items</p>
        </div>
      )}

      {phase === 'preview' && result && (
        <div className="space-y-4">
          <p className="text-sm text-[var(--color-text-secondary)]">
            Found <strong className="text-emerald-300 font-semibold">{result.objectives.length}</strong> objectives. Review before adding to your canvas:
          </p>

          <div className="space-y-3 max-h-[48vh] overflow-y-auto pr-1">
            {result.objectives.map((obj: BrainDumpObjective, i: number) => (
              <div
                key={i}
                className="p-4 aero-card space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <h4 className="text-sm font-semibold text-white">{obj.title}</h4>
                  <Badge variant={obj.priority === 'critical' ? 'danger' : obj.priority === 'high' ? 'warning' : 'info'}>
                    {PRIORITY_LABELS[obj.priority as PriorityLevel]}
                  </Badge>
                </div>
                <p className="text-xs text-[var(--color-text-secondary)] leading-relaxed">{obj.description}</p>
                <div className="flex items-center gap-2 text-[10px] text-[var(--color-text-muted)]">
                  <Badge>{CATEGORY_LABELS[obj.category as GoalCategory]}</Badge>
                  <span>{obj.estimatedHours}h estimated</span>
                  {obj.deadline && <span>• Due: {obj.deadline}</span>}
                </div>
                {obj.suggestedTasks.length > 0 && (
                  <div className="pl-3.5 pt-1 border-l-2 border-emerald-400/40 space-y-1.5">
                    {obj.suggestedTasks.map((task, j) => (
                      <p key={j} className="text-xs text-[var(--color-text-secondary)] flex items-center justify-between">
                        <span>{task.order}. {task.title}</span>
                        <span className="text-[10px] text-[var(--color-text-muted)] font-mono">{task.estimatedHours}h</span>
                      </p>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          {error && (
            <p className="text-xs text-rose-300 bg-rose-500/15 border border-rose-400/30 px-3.5 py-2 rounded-xl" role="alert">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2.5 pt-1">
            <Button variant="secondary" onClick={() => { setPhase('input'); setResult(null); }}>
              Edit Input
            </Button>
            <Button onClick={handleApprove}>
              Create {result.objectives.length} Goals
            </Button>
          </div>
        </div>
      )}

      {phase === 'approving' && (
        <div className="flex flex-col items-center justify-center py-12 space-y-4">
          <div className="w-11 h-11 border-2 border-emerald-400 border-t-transparent rounded-full animate-spin shadow-[0_0_16px_rgba(16,185,129,0.4)]" />
          <p className="text-sm font-medium text-white">Creating goals and tasks on your canvas...</p>
        </div>
      )}
    </Modal>
  );
}
