'use client';

import { useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { apiClient, getApiErrorMessage } from '@/lib/api-client';
import { useAuthStore } from '@/store/auth.store';
import type { AgentAction, AgentPlanResponse } from '@/types/api.types';

interface AgentPanelProps {
  isOpen: boolean;
  onClose: () => void;
  onExecuted: () => void;
}

function actionLabel(action: AgentAction): string {
  if (action.type === 'create_task') return `Create task${action.title ? `: ${action.title}` : ''}`;
  return `Update task${action.taskId ? ` (${action.taskId.slice(-6)})` : ''}`;
}

export function AgentPanel({ isOpen, onClose, onExecuted }: AgentPanelProps) {
  const [instruction, setInstruction] = useState('');
  const [plan, setPlan] = useState<AgentPlanResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [error, setError] = useState('');
  const { user, setUser } = useAuthStore();

  function handleClose() {
    setPlan(null);
    setError('');
    onClose();
  }

  async function handlePlan() {
    setLoading(true);
    setError('');
    try {
      const { data } = await apiClient.post<AgentPlanResponse>(
        '/ai/agent/plan',
        { instruction },
        { timeout: 120000 }
      );
      setPlan(data);
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Failed to create an agent plan.'));
    } finally {
      setLoading(false);
    }
  }

  async function handleExecute() {
    if (!plan) return;
    setExecuting(true);
    setError('');
    try {
      await apiClient.post('/ai/agent/execute', { analysisId: plan.analysisId });
      onExecuted();
      handleClose();
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Failed to execute the agent plan.'));
    } finally {
      setExecuting(false);
    }
  }

  async function handleMonitoringChange(enabled: boolean) {
    if (!user) return;
    try {
      const { data } = await apiClient.patch('/auth/preferences', { agentMonitoringEnabled: enabled });
      setUser(data.user);
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Failed to update monitoring preference.'));
    }
  }

  return (
    <Modal isOpen={isOpen} onClose={handleClose} title="LifeOS Agent" maxWidth="40rem">
      {!plan ? (
        <div className="space-y-4">
          <div>
            <p className="text-sm text-[var(--color-text-secondary)]">
              Describe a planning task. The agent will inspect your goals and tasks, then propose changes for your approval.
            </p>
          </div>
          <textarea
            value={instruction}
            onChange={(event) => setInstruction(event.target.value)}
            placeholder="Break my active career goal into the next three concrete tasks"
            rows={5}
            className="w-full resize-y px-3 py-2 text-sm bg-[var(--color-bg-elevated)] text-[var(--color-text-primary)] border border-[var(--color-border-default)] rounded-[var(--radius-md)] placeholder:text-[var(--color-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)]"
          />
          <label className="flex items-start gap-3 p-3 bg-[var(--color-bg-elevated)] border border-[var(--color-border-default)] rounded-[var(--radius-md)] cursor-pointer">
            <input
              type="checkbox"
              checked={user?.preferences.agentMonitoringEnabled ?? false}
              onChange={(event) => void handleMonitoringChange(event.target.checked)}
              className="mt-0.5 accent-[var(--color-accent)]"
            />
            <span>
              <span className="block text-sm font-medium text-[var(--color-text-primary)]">Monitor due tasks</span>
              <span className="block mt-0.5 text-xs text-[var(--color-text-muted)]">Periodically prepare a review plan for overdue or soon-due tasks. Nothing executes without approval.</span>
            </span>
          </label>
          {error && <p className="text-sm text-[var(--color-danger)]" role="alert">{error}</p>}
          <div className="flex justify-end">
            <Button onClick={handlePlan} loading={loading} disabled={instruction.trim().length < 10}>
              Inspect and plan
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div>
            <p className="text-sm font-medium text-[var(--color-text-primary)]">{plan.summary}</p>
            <p className="mt-1 text-xs text-[var(--color-text-muted)]">Review these tool actions before anything changes.</p>
          </div>
          {plan.actions.length === 0 ? (
            <p className="p-3 text-sm text-[var(--color-text-muted)] bg-[var(--color-bg-elevated)] rounded-[var(--radius-md)]">
              The agent found no safe action for this instruction.
            </p>
          ) : (
            <div className="space-y-2">
              {plan.actions.map((action, index) => (
                <div key={`${action.type}-${index}`} className="p-3 bg-[var(--color-bg-elevated)] border border-[var(--color-border-default)] rounded-[var(--radius-md)]">
                  <p className="text-sm font-medium text-[var(--color-text-primary)]">{actionLabel(action)}</p>
                  <p className="mt-1 text-xs text-[var(--color-text-secondary)]">{action.reason}</p>
                </div>
              ))}
            </div>
          )}
          {error && <p className="text-sm text-[var(--color-danger)]" role="alert">{error}</p>}
          <div className="flex justify-between gap-2">
            <Button variant="secondary" onClick={() => setPlan(null)}>Back</Button>
            <Button onClick={handleExecute} loading={executing} disabled={plan.actions.length === 0}>
              Approve and execute
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}