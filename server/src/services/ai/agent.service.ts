import mongoose from 'mongoose';
import { generateStructuredOutput } from './gemini.client';
import { agentPlanSchema } from './schemas/agent.schema';
import { AIAnalysis } from '../../models/AIAnalysis.model';
import { Goal } from '../../models/Goal.model';
import { Task } from '../../models/Task.model';
import { Event } from '../../models/Event.model';
import { ActivityLog } from '../../models/ActivityLog.model';
import { AgentMemory } from '../../models/AgentMemory.model';
import { AgentRun } from '../../models/AgentRun.model';
import { sanitizeString } from '../../utils/sanitize';
import { logger } from '../../utils/logger';
import { createAppError } from '../../middleware/error-handler.middleware';

export type AgentAction = {
  type: 'create_task' | 'update_task';
  goalId?: string;
  taskId?: string;
  title?: string;
  description?: string;
  status?: 'planned' | 'active' | 'completed' | 'blocked';
  priority?: 'critical' | 'high' | 'medium' | 'low';
  estimatedHours?: number;
  deadline?: string;
  reason: string;
};

export interface AgentPlanResult {
  analysisId: string;
  summary: string;
  actions: AgentAction[];
}

export async function createAgentPlan(
  userId: string,
  instruction: string,
  trigger: 'manual' | 'monitor' = 'manual'
): Promise<AgentPlanResult> {
  const [goals, tasks, events, memories] = await Promise.all([
    Goal.find({ userId }).sort({ updatedAt: -1 }).limit(100).lean(),
    Task.find({ userId }).sort({ updatedAt: -1 }).limit(200).lean(),
    Event.find({ userId, endDate: { $gte: new Date() } }).sort({ startDate: 1 }).limit(100).lean(),
    AgentMemory.find({ userId }).sort({ updatedAt: -1 }).limit(20).lean(),
  ]);

  const workspace = {
    goals: goals.map((goal) => ({
      id: goal._id.toString(),
      title: goal.title,
      status: goal.status,
      priority: goal.priority,
      deadline: goal.deadline?.toISOString() || '',
      completionPercentage: goal.completionPercentage,
    })),
    tasks: tasks.map((task) => ({
      id: task._id.toString(),
      goalId: task.goalId.toString(),
      title: task.title,
      status: task.status,
      priority: task.priority,
      estimatedHours: task.estimatedHours,
      deadline: task.deadline?.toISOString() || '',
    })),
    events: events.map((event) => ({
      title: event.title,
      startDate: event.startDate.toISOString(),
      endDate: event.endDate.toISOString(),
    })),
    memories: memories.map((memory) => ({ type: memory.type, key: memory.key, value: memory.value })),
  };

  const prompt = `You are the LifeOS planning agent. Inspect the user's workspace and propose the smallest useful set of actions for this instruction.

User instruction:
"""
${instruction}
"""

Workspace:
${JSON.stringify(workspace)}

Rules:
- Only propose create_task or update_task actions.
- Use IDs exactly as provided in the workspace.
- Never invent a goalId or taskId.
- Prefer updating an existing task over creating a duplicate.
- Keep the action list to at most 10 actions.
- Keep summary and each reason concise (under 200 characters).
- Do not claim that actions were completed; they are only proposals.
- Every action must include a short reason.
- For create_task, include goalId, title, estimatedHours, priority, and deadline when relevant.
- For update_task, include taskId and only the fields that should change.
- If the instruction is unclear or cannot be fulfilled with these tools, return an empty actions array and explain why in summary.`;

  const response = await generateStructuredOutput({
    prompt,
    systemInstruction: 'You are a careful tool-using productivity agent. Return compact, valid JSON only. Plan changes conservatively and leave all execution to the application after user approval.',
    responseSchema: agentPlanSchema,
  });

  if (!response.parsed) {
    logger.error('Agent plan parsing failed');
    throw createAppError('Failed to create an agent plan. Please try again.', 502);
  }

  const parsed = response.parsed as { summary: string; actions: AgentAction[] };
  const actions = parsed.actions.slice(0, 10);

  const analysis = await AIAnalysis.create({
    userId,
    type: 'agent-plan',
    inputText: instruction,
    rawOutput: response.text,
    parsedOutput: { summary: parsed.summary, actions },
    validationStatus: 'pending',
    tokenUsage: response.tokenUsage,
  });

  await AgentRun.create({
    userId,
    analysisId: analysis._id,
    trigger,
    status: 'planned',
    steps: actions.map((action) => ({
      type: action.type,
      payload: action as unknown as Record<string, unknown>,
      status: 'pending',
      result: {},
      error: null,
    })),
  });

  await AgentMemory.findOneAndUpdate(
    { userId, key: 'last-agent-plan' },
    {
      $set: {
        type: 'outcome',
        value: `${instruction}\n\n${parsed.summary}`.slice(0, 2000),
        source: trigger,
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  return { analysisId: analysis._id.toString(), summary: parsed.summary, actions };
}

export async function executeAgentPlan(userId: string, analysisId: string): Promise<{ executed: number }> {
  const analysis = await AIAnalysis.findOne({ _id: analysisId, userId, type: 'agent-plan' });
  if (!analysis) throw createAppError('Agent plan not found', 404);
  if (analysis.userApproved) throw createAppError('Agent plan already executed', 400);

  const run = await AgentRun.findOneAndUpdate(
    { analysisId: analysis._id, userId, status: { $in: ['planned', 'failed'] } },
    { $set: { status: 'running', error: null } },
    { new: true }
  );
  if (!run) throw createAppError('Agent plan is already running', 409);

  const actions = run.steps.map((step) => step.payload as unknown as AgentAction);
  let executed = 0;

  try {
    for (let stepIndex = 0; stepIndex < run.steps.length; stepIndex += 1) {
      const step = run.steps[stepIndex];
      if (step.status === 'completed' || step.status === 'skipped') continue;

      run.currentStep = stepIndex;
      const result = await executeAgentAction(userId, actions[stepIndex]);
      step.status = result.executed ? 'completed' : 'skipped';
      step.result = result.result;
      step.error = null;
      if (result.executed) executed += 1;
      await run.save();
    }

    run.status = 'completed';
    run.currentStep = run.steps.length;
    await run.save();
    analysis.userApproved = true;
    analysis.validationStatus = 'validated';
    await analysis.save();
    await AgentMemory.findOneAndUpdate(
      { userId, key: 'last-agent-execution' },
      { $set: { type: 'outcome', value: `Executed ${executed} action(s) from plan ${analysisId}.`, source: 'manual-approval' } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    return { executed };
  } catch (error) {
    run.status = 'failed';
    run.error = error instanceof Error ? error.message : 'Agent step failed';
    const failedStep = run.steps[run.currentStep];
    if (failedStep) {
      failedStep.status = 'failed';
      failedStep.error = run.error;
    }
    await run.save();
    throw error;
  }
}

async function executeAgentAction(
  userId: string,
  action: AgentAction
): Promise<{ executed: boolean; result: Record<string, unknown> }> {
  if (action.type === 'create_task') {
    if (!action.goalId || !action.title) return { executed: false, result: { reason: 'Missing goalId or title' } };
    if (!mongoose.Types.ObjectId.isValid(action.goalId)) return { executed: false, result: { reason: 'Invalid goalId format' } };
    const title = normalizeCreateTitle(action.title);
    if (!title) return { executed: false, result: { reason: 'Invalid title' } };
    const createDeadline = parseAgentDate(action.deadline);
    if (action.deadline && !createDeadline) return { executed: false, result: { reason: 'Invalid deadline' } };
    const goal = await Goal.findOne({ _id: action.goalId, userId });
    if (!goal) return { executed: false, result: { reason: 'Goal not found' } };

    const duplicate = await Task.findOne({ userId, goalId: goal._id, title });
    if (duplicate) return { executed: false, result: { reason: 'Equivalent task already exists', taskId: duplicate._id.toString() } };
    const taskCount = await Task.countDocuments({ goalId: goal._id, userId });
    const task = await Task.create({
      userId,
      goalId: goal._id,
      title: sanitizeString(title),
      description: sanitizeString(normalizeDescription(action.description)),
      priority: action.priority || 'medium',
      estimatedHours: Math.max(0, Math.min(action.estimatedHours || 0, 1000)),
      deadline: createDeadline,
      order: taskCount,
      canvasPosition: { x: 100, y: 400 + taskCount * 120 },
    });
    await ActivityLog.create({ userId, action: 'created', entityType: 'task', entityId: task._id, metadata: { title: task.title, goalId: goal._id, source: 'agent-plan' } });
    return { executed: true, result: { taskId: task._id.toString() } };
  }

  if (!action.taskId) return { executed: false, result: { reason: 'Missing taskId' } };
  if (!mongoose.Types.ObjectId.isValid(action.taskId)) return { executed: false, result: { reason: 'Invalid taskId format' } };
  const updates: Record<string, unknown> = {};
  if (action.title && action.title.trim().length <= 200) updates.title = sanitizeString(action.title.trim());
  if (action.description) updates.description = sanitizeString(normalizeDescription(action.description));
  if (action.status) updates.status = action.status;
  if (action.priority) updates.priority = action.priority;
  if (action.estimatedHours !== undefined) updates.estimatedHours = Math.max(0, Math.min(action.estimatedHours, 1000));
  if (action.deadline !== undefined) {
    const updateDeadline = parseAgentDate(action.deadline);
    if (action.deadline && !updateDeadline) return { executed: false, result: { reason: 'Invalid deadline' } };
    updates.deadline = updateDeadline;
  }
  if (Object.keys(updates).length === 0) return { executed: false, result: { reason: 'No changes requested' } };

  const task = await Task.findOneAndUpdate({ _id: action.taskId, userId }, { $set: updates }, { new: true, runValidators: true });
  if (!task) return { executed: false, result: { reason: 'Task not found' } };
  if (updates.status) {
    const siblingTasks = await Task.find({ goalId: task.goalId, userId }).lean();
    if (siblingTasks.length > 0) {
      const completedCount = siblingTasks.filter((t) => t.status === 'completed').length;
      const percentage = Math.round((completedCount / siblingTasks.length) * 100);
      await Goal.findByIdAndUpdate(task.goalId, { $set: { completionPercentage: percentage } });
    }
  }
  await ActivityLog.create({ userId, action: action.status ? 'status-changed' : 'updated', entityType: 'task', entityId: task._id, metadata: { fields: Object.keys(updates), source: 'agent-plan' } });
  return { executed: true, result: { taskId: task._id.toString(), fields: Object.keys(updates) } };
}

function parseAgentDate(value: string | undefined): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function normalizeCreateTitle(title: string): string {
  const trimmed = title.trim();
  if (trimmed.length <= 200) return trimmed;
  return `${trimmed.slice(0, 197).trimEnd()}...`;
}

function normalizeDescription(description: string | undefined): string {
  return (description || '').trim().slice(0, 2000);
}