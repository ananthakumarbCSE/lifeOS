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

function shortRef(id: string | undefined): string {
  if (!id) return '';
  return id.length > 10 ? id.slice(-6) : id;
}

function actionBadgeStyle(type: AgentAction['type']): string {
  if (type.includes('goal')) return 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40';
  if (type.includes('project')) return 'bg-violet-500/20 text-violet-300 border-violet-400/40';
  if (type.includes('dependency') || type.includes('connect') || type.includes('relationship')) {
    return 'bg-amber-500/20 text-amber-300 border-amber-400/40';
  }
  return 'bg-sky-500/20 text-sky-300 border-sky-400/40';
}

function actionLabel(action: AgentAction): string {
  switch (action.type) {
    case 'create_goal':
      return `Create Goal${action.title ? `: ${action.title}` : ''}`;
    case 'create_project':
      return `Create Project${action.title ? `: ${action.title}` : ''}`;
    case 'create_task':
      return `Create Task${action.title ? `: ${action.title}` : ''}`;
    case 'update_goal':
      return `Update Goal${action.title ? `: ${action.title}` : action.goalId ? ` (${shortRef(action.goalId)})` : ''}`;
    case 'update_project':
      return `Update Project${action.title ? `: ${action.title}` : action.projectId ? ` (${shortRef(action.projectId)})` : ''}`;
    case 'update_task':
      return `Update Task${action.title ? `: ${action.title}` : action.taskId ? ` (${shortRef(action.taskId)})` : ''}`;
    case 'connect_task_to_goal':
      return `Connect Task (${shortRef(action.taskId)}) → Goal (${shortRef(action.goalId)})`;
    case 'connect_task_to_project':
      return `Connect Task (${shortRef(action.taskId)}) → Project (${shortRef(action.projectId)})`;
    case 'create_task_dependency':
      return `Task Dependency: (${shortRef(action.sourceTaskId || action.taskId)}) ${action.relationshipType || 'depends-on'} (${shortRef(action.targetTaskId)})`;
    case 'update_task_relationship':
      return `Update Task Relationship (${shortRef(action.taskId || action.sourceTaskId)})`;
    default:
      return action.type;
  }
}

export function AgentPanel({ isOpen, onClose, onExecuted }: AgentPanelProps) {
  const [instruction, setInstruction] = useState('');
  const [plan, setPlan] = useState<AgentPlanResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [rejecting, setRejecting] = useState(false);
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

  async function handleReject() {
    if (!plan) return;
    setRejecting(true);
    setError('');
    try {
      await apiClient.post('/ai/agent/reject', { analysisId: plan.analysisId });
      setPlan(null);
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Failed to reject the agent plan.'));
    } finally {
      setRejecting(false);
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
    <Modal isOpen={isOpen} onClose={handleClose} title="LifeOS AI Agent" maxWidth="42rem">
      {!plan ? (
        <div className="space-y-4">
          {/* AI Assistant Hero Banner matching reference right-hand AI Agent card */}
          <div
            className="flex items-center gap-3.5 p-4 rounded-2xl border border-violet-400/35 relative overflow-hidden"
            style={{
              background:
                'radial-gradient(circle at 85% 20%, rgba(56, 189, 248, 0.25), transparent 55%), linear-gradient(135deg, rgba(99, 102, 241, 0.25) 0%, rgba(19, 30, 54, 0.9) 100%)',
              boxShadow: '0 10px 26px rgba(2, 6, 23, 0.55), inset 0 1px 1px rgba(255, 255, 255, 0.22)',
            }}
          >
            <div
              className="w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0 border border-sky-300/45"
              style={{
                background: 'linear-gradient(135deg, rgba(99, 102, 241, 0.6), rgba(56, 189, 248, 0.5))',
                boxShadow: '0 0 18px rgba(56, 189, 248, 0.35), inset 0 1px 1px rgba(255, 255, 255, 0.45)',
              }}
              aria-hidden="true"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 2l2.2 6.6L21 11l-6.8 2.4L12 20l-2.2-6.6L3 11l6.8-2.4L12 2z" />
              </svg>
            </div>
            <div>
              <h3 className="text-sm font-semibold text-white">Your personal execution partner</h3>
              <p className="text-xs text-[var(--color-text-secondary)] mt-0.5 leading-relaxed">
                Ask the agent to create or update Goals, Projects, Tasks, and Dependencies. Nothing executes without your explicit approval.
              </p>
            </div>
          </div>

          <textarea
            value={instruction}
            onChange={(event) => setInstruction(event.target.value)}
            placeholder="Create a new goal, project, or break an active goal into connected tasks"
            rows={5}
            className="w-full resize-y px-4 py-3 text-sm aero-input-well text-[var(--color-text-primary)] rounded-2xl placeholder:text-[var(--color-text-muted)] focus:outline-none leading-relaxed"
          />

          <label className="flex items-start gap-3 p-3.5 aero-card cursor-pointer">
            <input
              type="checkbox"
              checked={user?.preferences.agentMonitoringEnabled ?? false}
              onChange={(event) => void handleMonitoringChange(event.target.checked)}
              className="mt-0.5 accent-emerald-400"
            />
            <span>
              <span className="block text-sm font-semibold text-white">Monitor due tasks</span>
              <span className="block mt-0.5 text-xs text-[var(--color-text-secondary)]">
                Periodically prepare a review plan for overdue or soon-due tasks. Nothing executes without approval.
              </span>
            </span>
          </label>

          {error && (
            <p className="text-xs text-rose-300 bg-rose-500/15 border border-rose-400/30 px-3.5 py-2 rounded-xl" role="alert">
              {error}
            </p>
          )}

          <div className="flex justify-end">
            <Button onClick={handlePlan} loading={loading} disabled={instruction.trim().length < 10}>
              Inspect and plan
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="p-3.5 rounded-2xl aero-card border-violet-400/30">
            <p className="text-sm font-semibold text-white">{plan.summary}</p>
            <p className="mt-1 text-xs text-[var(--color-text-secondary)]">
              Review these proposed tool actions before anything changes in your workspace.
            </p>
          </div>

          {plan.actions.length === 0 ? (
            <p className="p-4 text-sm text-[var(--color-text-muted)] aero-card text-center">
              The agent found no safe action for this instruction.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-[44vh] overflow-y-auto pr-1">
              {plan.actions.map((action, index) => (
                <div
                  key={`${action.type}-${index}`}
                  className="p-3.5 aero-card space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-white">{actionLabel(action)}</p>
                    <span
                      className={`text-[10px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${actionBadgeStyle(action.type)}`}
                    >
                      {action.type.replace(/_/g, ' ')}
                    </span>
                  </div>
                  {action.description && (
                    <p className="text-xs text-[var(--color-text-primary)] leading-relaxed">{action.description}</p>
                  )}
                  <p className="text-xs text-[var(--color-text-secondary)]">{action.reason}</p>
                </div>
              ))}
            </div>
          )}

          {error && (
            <p className="text-xs text-rose-300 bg-rose-500/15 border border-rose-400/30 px-3.5 py-2 rounded-xl" role="alert">
              {error}
            </p>
          )}

          <div className="flex justify-between gap-3 pt-1">
            <Button variant="secondary" onClick={handleReject} loading={rejecting} disabled={executing}>
              Reject plan
            </Button>
            <Button onClick={handleExecute} loading={executing} disabled={plan.actions.length === 0 || rejecting}>
              Approve and execute
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
