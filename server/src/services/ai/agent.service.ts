import mongoose, { Types } from 'mongoose';
import { generateStructuredOutput } from './gemini.client';
import {
  agentPlanSchema,
  agentPlanZodSchema,
  agentActionZodSchema,
  deduplicateAgentActions,
  type AgentActionType,
  type ValidatedAgentAction,
} from './schemas/agent.schema';
import { AIAnalysis } from '../../models/AIAnalysis.model';
import { Goal } from '../../models/Goal.model';
import { Task } from '../../models/Task.model';
import { Project } from '../../models/Project.model';
import { Connection } from '../../models/Connection.model';
import { Event } from '../../models/Event.model';
import { ActivityLog } from '../../models/ActivityLog.model';
import { AgentMemory } from '../../models/AgentMemory.model';
import { AgentRun } from '../../models/AgentRun.model';
import { sanitizeString } from '../../utils/sanitize';
import { logger } from '../../utils/logger';
import { createAppError } from '../../middleware/error-handler.middleware';

export type AgentAction = ValidatedAgentAction & {
  type: AgentActionType;
};

export interface AgentPlanResult {
  analysisId: string;
  summary: string;
  actions: AgentAction[];
}

export interface AgentWorkspaceSnapshot {
  goals: Array<{
    id: string;
    title: string;
    category: string;
    status: string;
    priority: string;
    deadline: string;
    completionPercentage: number;
  }>;
  projects: Array<{
    id: string;
    title: string;
    status: string;
    goalIds: string[];
    deadline: string;
  }>;
  tasks: Array<{
    id: string;
    goalId: string;
    title: string;
    status: string;
    priority: string;
    estimatedHours: number;
    deadline: string;
  }>;
  connections: Array<{
    id: string;
    sourceType: string;
    sourceId: string;
    targetType: string;
    targetId: string;
    relationshipType: string;
  }>;
  events: Array<{
    title: string;
    startDate: string;
    endDate: string;
  }>;
  memories: Array<{
    type: string;
    key: string;
    value: string;
  }>;
}

/**
 * Validates raw AI plan output against the strict Zod schema, checks for text corruption,
 * resolves/verifies all entity references against the workspace or earlier in-plan `refId`s,
 * and deduplicates identical actions.
 */
export function validateAndNormalizeAgentPlan(
  rawPayload: unknown,
  workspace: Pick<AgentWorkspaceSnapshot, 'goals' | 'projects' | 'tasks'>,
  options: { strictReferences?: boolean } = {}
): { summary: string; actions: AgentAction[] } {
  const strictReferences = options.strictReferences ?? true;
  const parsedResult = agentPlanZodSchema.safeParse(rawPayload);

  if (!parsedResult.success) {
    const issueSummary = parsedResult.error.issues
      .map((i) => `${i.path.join('.') || 'plan'}: ${i.message}`)
      .join('; ');
    throw createAppError(`Invalid agent plan arguments: ${issueSummary}`, 400);
  }

  const goalIds = new Set(workspace.goals.map((g) => g.id));
  const projectIds = new Set(workspace.projects.map((p) => p.id));
  const taskIds = new Set(workspace.tasks.map((t) => t.id));

  const goalByTitle = new Map(workspace.goals.map((g) => [g.title.trim().toLowerCase(), g.id]));
  const projectByTitle = new Map(workspace.projects.map((p) => [p.title.trim().toLowerCase(), p.id]));
  const taskByTitle = new Map(workspace.tasks.map((t) => [t.title.trim().toLowerCase(), t.id]));

  const createdGoalRefs = new Set<string>();
  const createdProjectRefs = new Set<string>();
  const createdTaskRefs = new Set<string>();

  const resolveRef = (
    ref: string | undefined,
    existingIds: Set<string>,
    titleMap: Map<string, string>,
    inPlanRefs: Set<string>,
    entityLabel: string
  ): string | undefined => {
    if (!ref) return undefined;
    const trimmed = ref.trim();
    if (!trimmed) return undefined;

    if (existingIds.has(trimmed) || inPlanRefs.has(trimmed) || inPlanRefs.has(trimmed.toLowerCase())) {
      return trimmed;
    }

    const byTitle = titleMap.get(trimmed.toLowerCase());
    if (byTitle) return byTitle;

    if (strictReferences) {
      throw createAppError(`Referenced ${entityLabel} "${trimmed}" does not exist in workspace or plan`, 400);
    }
    return trimmed;
  };

  const normalizedActions: AgentAction[] = [];

  for (let idx = 0; idx < parsedResult.data.actions.length; idx += 1) {
    const action = { ...parsedResult.data.actions[idx] };

    if (action.type === 'create_goal') {
      const refId = action.refId || `goal_${idx + 1}`;
      action.refId = refId;
      createdGoalRefs.add(refId);
      createdGoalRefs.add(refId.toLowerCase());
      if (action.title) createdGoalRefs.add(action.title.trim().toLowerCase());
    } else if (action.type === 'create_project') {
      if (action.goalId) {
        action.goalId = resolveRef(action.goalId, goalIds, goalByTitle, createdGoalRefs, 'goalId');
      }
      const refId = action.refId || `project_${idx + 1}`;
      action.refId = refId;
      createdProjectRefs.add(refId);
      createdProjectRefs.add(refId.toLowerCase());
      if (action.title) createdProjectRefs.add(action.title.trim().toLowerCase());
    } else if (action.type === 'create_task') {
      if (action.goalId) {
        action.goalId = resolveRef(action.goalId, goalIds, goalByTitle, createdGoalRefs, 'goalId');
      }
      if (action.projectId) {
        action.projectId = resolveRef(action.projectId, projectIds, projectByTitle, createdProjectRefs, 'projectId');
      }
      const refId = action.refId || `task_${idx + 1}`;
      action.refId = refId;
      createdTaskRefs.add(refId);
      createdTaskRefs.add(refId.toLowerCase());
      if (action.title) createdTaskRefs.add(action.title.trim().toLowerCase());
    } else if (action.type === 'update_goal') {
      action.goalId = resolveRef(action.goalId, goalIds, goalByTitle, createdGoalRefs, 'goalId');
    } else if (action.type === 'update_project') {
      action.projectId = resolveRef(action.projectId, projectIds, projectByTitle, createdProjectRefs, 'projectId');
      if (action.goalId) {
        action.goalId = resolveRef(action.goalId, goalIds, goalByTitle, createdGoalRefs, 'goalId');
      }
    } else if (action.type === 'update_task') {
      action.taskId = resolveRef(action.taskId, taskIds, taskByTitle, createdTaskRefs, 'taskId');
    } else if (action.type === 'connect_task_to_goal') {
      action.taskId = resolveRef(action.taskId, taskIds, taskByTitle, createdTaskRefs, 'taskId');
      action.goalId = resolveRef(action.goalId, goalIds, goalByTitle, createdGoalRefs, 'goalId');
    } else if (action.type === 'connect_task_to_project') {
      action.taskId = resolveRef(action.taskId, taskIds, taskByTitle, createdTaskRefs, 'taskId');
      action.projectId = resolveRef(action.projectId, projectIds, projectByTitle, createdProjectRefs, 'projectId');
    } else if (action.type === 'create_task_dependency') {
      const source = action.sourceTaskId || action.taskId;
      action.sourceTaskId = resolveRef(source, taskIds, taskByTitle, createdTaskRefs, 'sourceTaskId');
      action.targetTaskId = resolveRef(action.targetTaskId, taskIds, taskByTitle, createdTaskRefs, 'targetTaskId');
      if (action.sourceTaskId === action.targetTaskId) {
        throw createAppError('A task cannot depend on itself', 400);
      }
    } else if (action.type === 'update_task_relationship') {
      const source = action.taskId || action.sourceTaskId;
      action.taskId = resolveRef(source, taskIds, taskByTitle, createdTaskRefs, 'taskId');
      if (action.targetTaskId) {
        action.targetTaskId = resolveRef(action.targetTaskId, taskIds, taskByTitle, createdTaskRefs, 'targetTaskId');
      }
      if (action.goalId) {
        action.goalId = resolveRef(action.goalId, goalIds, goalByTitle, createdGoalRefs, 'goalId');
      }
      if (action.projectId) {
        action.projectId = resolveRef(action.projectId, projectIds, projectByTitle, createdProjectRefs, 'projectId');
      }
    }

    normalizedActions.push(action);
  }

  return {
    summary: parsedResult.data.summary.trim(),
    actions: deduplicateAgentActions(normalizedActions),
  };
}

export async function loadAgentWorkspace(userId: string): Promise<AgentWorkspaceSnapshot> {
  const [goals, projects, tasks, connections, events, memories] = await Promise.all([
    Goal.find({ userId }).sort({ updatedAt: -1 }).limit(100).lean(),
    Project.find({ userId }).sort({ updatedAt: -1 }).limit(100).lean(),
    Task.find({ userId }).sort({ updatedAt: -1 }).limit(200).lean(),
    Connection.find({ userId }).sort({ createdAt: -1 }).limit(200).lean(),
    Event.find({ userId, endDate: { $gte: new Date() } }).sort({ startDate: 1 }).limit(100).lean(),
    AgentMemory.find({ userId }).sort({ updatedAt: -1 }).limit(20).lean(),
  ]);

  return {
    goals: goals.map((goal) => ({
      id: goal._id.toString(),
      title: goal.title,
      category: goal.category,
      status: goal.status,
      priority: goal.priority,
      deadline: goal.deadline?.toISOString() || '',
      completionPercentage: goal.completionPercentage,
    })),
    projects: projects.map((project) => ({
      id: project._id.toString(),
      title: project.title,
      status: project.status,
      goalIds: project.goalIds.map((id) => id.toString()),
      deadline: project.deadline?.toISOString() || '',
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
    connections: connections.map((conn) => ({
      id: conn._id.toString(),
      sourceType: conn.sourceType,
      sourceId: conn.sourceId.toString(),
      targetType: conn.targetType,
      targetId: conn.targetId.toString(),
      relationshipType: conn.relationshipType,
    })),
    events: events.map((event) => ({
      title: event.title,
      startDate: event.startDate.toISOString(),
      endDate: event.endDate.toISOString(),
    })),
    memories: memories.map((memory) => ({
      type: memory.type,
      key: memory.key,
      value: memory.value,
    })),
  };
}

export async function createAgentPlan(
  userId: string,
  instruction: string,
  trigger: 'manual' | 'monitor' = 'manual'
): Promise<AgentPlanResult> {
  const workspace = await loadAgentWorkspace(userId);

  const prompt = `You are the LifeOS planning agent. Inspect the user's workspace and propose the smallest accurate set of actions to fulfill the instruction.

User instruction:
"""
${instruction}
"""

Workspace:
${JSON.stringify(workspace)}

Supported action types and required fields:
1. "create_goal": Create a new Goal block. Fields: title (required), description, category (career|academic|personal|project|event|health|finance), priority (critical|high|medium|low), status (planned|active|completed|blocked), estimatedHours, deadline, refId (e.g. "goal_1"), reason.
2. "create_project": Create a new Project block. Fields: title (required), description, status, goalId (optional existing Goal ID or refId), deadline, refId (e.g. "project_1"), reason.
3. "create_task": Create a new Task block. Fields: title (required), goalId (existing Goal ID or refId from create_goal) OR projectId (existing Project ID or refId from create_project), description, priority, status, estimatedHours, deadline, refId (e.g. "task_1"), reason.
4. "update_goal": Update an existing Goal. Fields: goalId (required), and only changed fields (title, description, category, priority, status, estimatedHours, deadline), reason.
5. "update_project": Update an existing Project. Fields: projectId (required), and only changed fields (title, description, status, goalId, deadline), reason.
6. "update_task": Update an existing Task. Fields: taskId (required), and only changed fields (title, description, status, priority, estimatedHours, deadline), reason.
7. "connect_task_to_goal": Move or link a Task to a Goal. Fields: taskId (required), goalId (required), reason.
8. "connect_task_to_project": Link a Task to a Project. Fields: taskId (required), projectId (required), reason.
9. "create_task_dependency": Create a dependency between two Tasks. Fields: sourceTaskId (required, the dependent task), targetTaskId (required, the prerequisite task), relationshipType ("depends-on"|"blocks"|"related-to"), reason.
10. "update_task_relationship": Update a task's relationship to another task, goal, or project. Fields: taskId (required), targetTaskId or goalId or projectId, relationshipType, connectionId (optional), reason.

Strict rules:
- Match the requested block type exactly: never convert a requested Goal or Project into a Task.
- Use existing IDs from the workspace when referencing existing Goals, Projects, or Tasks. Never invent random hex IDs.
- When creating multiple related items in the same plan (for example, creating a Goal/Project and its Tasks, or creating Tasks and dependencies between them), set a short refId ("goal_1", "project_1", "task_1", "task_2") on each created item and reference that refId in subsequent actions.
- Keep every title concise (under 100 chars).
- Keep every description to 1-2 clear, factual sentences (under 200 chars) about concrete deliverables. NEVER output repeated words, filler adverbs, or padding text.
- Keep summary and each reason to 1 short sentence (under 160 chars).
- Propose at most 10 actions.
- Return a JSON object with exact top-level keys:
  {
    "summary": "string",
    "actions": [
      {
        "type": "create_goal | create_project | create_task | update_goal | update_project | update_task | connect_task_to_goal | connect_task_to_project | create_task_dependency | update_task_relationship",
        "refId": "optional symbolic id like goal_1",
        "goalId": "optional 24-hex ObjectId or refId",
        "projectId": "optional 24-hex ObjectId or refId",
        "taskId": "optional 24-hex ObjectId or refId",
        "sourceTaskId": "optional 24-hex ObjectId or refId",
        "targetTaskId": "optional 24-hex ObjectId or refId",
        "relationshipType": "optional depends-on | blocks | related-to | part-of",
        "title": "optional string",
        "description": "optional 1-2 sentence string",
        "category": "optional career | academic | personal | project | event | health | finance",
        "status": "optional planned | active | completed | blocked",
        "priority": "optional critical | high | medium | low",
        "estimatedHours": 2,
        "deadline": "optional ISO 8601 string",
        "reason": "required 1 sentence string"
      }
    ]
  }`;

  let validatedPlan: { summary: string; actions: AgentAction[] } | null = null;
  let rawText = '';
  let tokenUsage = { input: 0, output: 0 };
  let lastValidationError: unknown = null;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await generateStructuredOutput({
      prompt:
        attempt === 0
          ? prompt
          : `${prompt}\n\nIMPORTANT: Your previous output failed validation (${
              lastValidationError instanceof Error ? lastValidationError.message : 'invalid fields'
            }). Use exact workspace IDs or valid in-plan refIds, include required fields (goalId or projectId for create_task), and keep descriptions concise.`,
      systemInstruction:
        'You are a precise tool-using productivity agent. Return compact, valid JSON only matching the requested schema. Never repeat words or adverbs in descriptions. Leave all execution to the application after user approval.',
      responseSchema: agentPlanSchema,
      useJsonModeWithoutSchema: true,
    });

    if (!response.parsed) {
      lastValidationError = new Error('Model returned unparseable JSON');
      continue;
    }

    try {
      validatedPlan = validateAndNormalizeAgentPlan(response.parsed, workspace, { strictReferences: true });
      rawText = response.text;
      tokenUsage = response.tokenUsage;
      break;
    } catch (validationError) {
      lastValidationError = validationError;
      logger.warn(`Agent plan validation failed on attempt ${attempt + 1}:`, {
        error: validationError instanceof Error ? validationError.message : String(validationError),
      });
    }
  }

  if (!validatedPlan) {
    logger.error('Agent plan generation failed validation after retries:', lastValidationError);
    throw createAppError('Failed to generate a valid agent plan. Please refine your instruction and try again.', 502);
  }

  const { summary, actions } = validatedPlan;

  const analysis = await AIAnalysis.create({
    userId,
    type: 'agent-plan',
    inputText: instruction,
    rawOutput: rawText,
    parsedOutput: { summary, actions },
    validationStatus: 'pending',
    tokenUsage,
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
        value: `${instruction}\n\n${summary}`.slice(0, 2000),
        source: trigger,
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  return { analysisId: analysis._id.toString(), summary, actions };
}

export async function rejectAgentPlan(userId: string, analysisId: string): Promise<{ status: 'rejected' }> {
  const analysis = await AIAnalysis.findOne({ _id: analysisId, userId, type: 'agent-plan' });
  if (!analysis) throw createAppError('Agent plan not found', 404);
  if (analysis.userApproved) throw createAppError('Agent plan has already been executed', 400);

  analysis.validationStatus = 'rejected';
  analysis.userApproved = false;
  await analysis.save();

  await AgentRun.findOneAndUpdate(
    { analysisId: analysis._id, userId },
    { $set: { status: 'failed', error: 'Rejected by user' } }
  );

  await AgentMemory.findOneAndUpdate(
    { userId, key: 'last-agent-rejection' },
    {
      $set: {
        type: 'outcome',
        value: `Rejected agent plan ${analysisId}. No changes were executed.`,
        source: 'manual-rejection',
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  return { status: 'rejected' };
}

interface ExecutionRefContext {
  goals: Map<string, Types.ObjectId>;
  projects: Map<string, Types.ObjectId>;
  tasks: Map<string, Types.ObjectId>;
}

export async function executeAgentPlan(userId: string, analysisId: string): Promise<{ executed: number }> {
  const analysis = await AIAnalysis.findOne({ _id: analysisId, userId, type: 'agent-plan' });
  if (!analysis) throw createAppError('Agent plan not found', 404);
  if (analysis.validationStatus === 'rejected') {
    throw createAppError('Agent plan was rejected and cannot be executed', 400);
  }
  if (analysis.userApproved) throw createAppError('Agent plan already executed', 400);

  const run = await AgentRun.findOneAndUpdate(
    { analysisId: analysis._id, userId, status: { $in: ['planned', 'failed'] } },
    { $set: { status: 'running', error: null } },
    { new: true }
  );
  if (!run) throw createAppError('Agent plan is already running', 409);

  const refContext: ExecutionRefContext = {
    goals: new Map(),
    projects: new Map(),
    tasks: new Map(),
  };

  // Pre-seed completed step outputs in case this is a resumed/retried run
  for (const step of run.steps) {
    if (step.status !== 'completed') continue;
    const payload = step.payload as Record<string, unknown>;
    const refId = typeof payload?.refId === 'string' ? payload.refId : undefined;
    const title = typeof payload?.title === 'string' ? payload.title.trim().toLowerCase() : undefined;
    if (typeof step.result?.goalId === 'string' && mongoose.Types.ObjectId.isValid(step.result.goalId)) {
      const id = new Types.ObjectId(step.result.goalId);
      if (refId) {
        refContext.goals.set(refId, id);
        refContext.goals.set(refId.toLowerCase(), id);
      }
      if (title) refContext.goals.set(title, id);
    }
    if (typeof step.result?.projectId === 'string' && mongoose.Types.ObjectId.isValid(step.result.projectId)) {
      const id = new Types.ObjectId(step.result.projectId);
      if (refId) {
        refContext.projects.set(refId, id);
        refContext.projects.set(refId.toLowerCase(), id);
      }
      if (title) refContext.projects.set(title, id);
    }
    if (typeof step.result?.taskId === 'string' && mongoose.Types.ObjectId.isValid(step.result.taskId)) {
      const id = new Types.ObjectId(step.result.taskId);
      if (refId) {
        refContext.tasks.set(refId, id);
        refContext.tasks.set(refId.toLowerCase(), id);
      }
      if (title) refContext.tasks.set(title, id);
    }
  }

  const actions = run.steps.map((step) => step.payload as unknown as AgentAction);
  let executed = 0;

  try {
    for (let stepIndex = 0; stepIndex < run.steps.length; stepIndex += 1) {
      const step = run.steps[stepIndex];
      if (step.status === 'completed' || step.status === 'skipped') continue;

      run.currentStep = stepIndex;
      const result = await executeAgentAction(userId, actions[stepIndex], refContext);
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
      {
        $set: {
          type: 'outcome',
          value: `Executed ${executed} action(s) from plan ${analysisId}.`,
          source: 'manual-approval',
        },
      },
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

async function resolveGoalObjectId(
  userId: string,
  ref: string | undefined,
  refContext: ExecutionRefContext
): Promise<Types.ObjectId | null> {
  if (!ref) return null;
  const trimmed = ref.trim();
  const fromMap = refContext.goals.get(trimmed) || refContext.goals.get(trimmed.toLowerCase());
  if (fromMap) return fromMap;

  if (mongoose.Types.ObjectId.isValid(trimmed)) {
    const goal = await Goal.findOne({ _id: trimmed, userId }).select('_id').lean();
    if (goal) return goal._id;
  }

  const byTitle = await Goal.findOne({ userId, title: { $in: [trimmed, sanitizeString(trimmed)] } }).select('_id').lean();
  return byTitle ? byTitle._id : null;
}

async function resolveProjectObjectId(
  userId: string,
  ref: string | undefined,
  refContext: ExecutionRefContext
): Promise<Types.ObjectId | null> {
  if (!ref) return null;
  const trimmed = ref.trim();
  const fromMap = refContext.projects.get(trimmed) || refContext.projects.get(trimmed.toLowerCase());
  if (fromMap) return fromMap;

  if (mongoose.Types.ObjectId.isValid(trimmed)) {
    const project = await Project.findOne({ _id: trimmed, userId }).select('_id').lean();
    if (project) return project._id;
  }

  const byTitle = await Project.findOne({ userId, title: { $in: [trimmed, sanitizeString(trimmed)] } }).select('_id').lean();
  return byTitle ? byTitle._id : null;
}

async function resolveTaskObjectId(
  userId: string,
  ref: string | undefined,
  refContext: ExecutionRefContext
): Promise<Types.ObjectId | null> {
  if (!ref) return null;
  const trimmed = ref.trim();
  const fromMap = refContext.tasks.get(trimmed) || refContext.tasks.get(trimmed.toLowerCase());
  if (fromMap) return fromMap;

  if (mongoose.Types.ObjectId.isValid(trimmed)) {
    const task = await Task.findOne({ _id: trimmed, userId }).select('_id').lean();
    if (task) return task._id;
  }

  const byTitle = await Task.findOne({ userId, title: { $in: [trimmed, sanitizeString(trimmed)] } }).select('_id').lean();
  return byTitle ? byTitle._id : null;
}

async function recalculateGoalCompletion(goalId: Types.ObjectId | string, userId: string): Promise<void> {
  const siblingTasks = await Task.find({ goalId, userId }).lean();
  const percentage =
    siblingTasks.length > 0
      ? Math.round((siblingTasks.filter((t) => t.status === 'completed').length / siblingTasks.length) * 100)
      : 0;
  await Goal.findByIdAndUpdate(goalId, { $set: { completionPercentage: percentage } });
}

export async function executeAgentAction(
  userId: string,
  rawAction: AgentAction,
  refContext: ExecutionRefContext = { goals: new Map(), projects: new Map(), tasks: new Map() }
): Promise<{ executed: boolean; result: Record<string, unknown> }> {
  // Validate arguments against schema & corruption rules before touching MongoDB
  const validated = agentActionZodSchema.safeParse(rawAction);
  if (!validated.success) {
    const reason = validated.error.issues.map((i) => `${i.path.join('.') || 'action'}: ${i.message}`).join('; ');
    return { executed: false, result: { reason: `Invalid action payload (${reason})` } };
  }
  const action = validated.data;

  // 1. CREATE GOAL
  if (action.type === 'create_goal') {
    const title = normalizeCreateTitle(action.title || '');
    if (!title) return { executed: false, result: { reason: 'Invalid title' } };
    const deadline = parseAgentDate(action.deadline);
    if (action.deadline && !deadline) return { executed: false, result: { reason: 'Invalid deadline' } };

    const sanitizedTitle = sanitizeString(title);
    const existing = await Goal.findOne({ userId, title: { $in: [title, sanitizedTitle] } });
    if (existing) {
      registerRef(refContext.goals, action.refId, title, existing._id);
      return { executed: false, result: { reason: 'Equivalent goal already exists', goalId: existing._id.toString() } };
    }

    const goalCount = await Goal.countDocuments({ userId });
    const goal = await Goal.create({
      userId,
      title: sanitizedTitle,
      description: sanitizeString(normalizeDescription(action.description)),
      category: action.category || 'personal',
      priority: action.priority || 'medium',
      status: action.status || 'planned',
      estimatedHours: Math.max(0, Math.min(action.estimatedHours || 0, 1000)),
      deadline,
      canvasPosition: { x: 100 + (goalCount % 4) * 340, y: 120 + Math.floor(goalCount / 4) * 260 },
    });

    registerRef(refContext.goals, action.refId, title, goal._id);
    await ActivityLog.create({
      userId,
      action: 'created',
      entityType: 'goal',
      entityId: goal._id,
      metadata: { title: goal.title, source: 'agent-plan' },
    });
    return { executed: true, result: { goalId: goal._id.toString() } };
  }

  // 2. CREATE PROJECT
  if (action.type === 'create_project') {
    const title = normalizeCreateTitle(action.title || '');
    if (!title) return { executed: false, result: { reason: 'Invalid title' } };
    const deadline = parseAgentDate(action.deadline);
    if (action.deadline && !deadline) return { executed: false, result: { reason: 'Invalid deadline' } };

    const sanitizedTitle = sanitizeString(title);
    const existing = await Project.findOne({ userId, title: { $in: [title, sanitizedTitle] } });
    if (existing) {
      registerRef(refContext.projects, action.refId, title, existing._id);
      return {
        executed: false,
        result: { reason: 'Equivalent project already exists', projectId: existing._id.toString() },
      };
    }

    const linkedGoalIds: Types.ObjectId[] = [];
    if (action.goalId) {
      const resolvedGoalId = await resolveGoalObjectId(userId, action.goalId, refContext);
      if (!resolvedGoalId) return { executed: false, result: { reason: 'Linked goal not found' } };
      linkedGoalIds.push(resolvedGoalId);
    }

    const projectCount = await Project.countDocuments({ userId });
    const project = await Project.create({
      userId,
      title: sanitizedTitle,
      description: sanitizeString(normalizeDescription(action.description)),
      status: action.status || 'planned',
      goalIds: linkedGoalIds,
      deadline,
      canvasPosition: { x: -420, y: 120 + projectCount * 220 },
    });

    registerRef(refContext.projects, action.refId, title, project._id);
    await ActivityLog.create({
      userId,
      action: 'created',
      entityType: 'project',
      entityId: project._id,
      metadata: { title: project.title, source: 'agent-plan' },
    });
    return { executed: true, result: { projectId: project._id.toString() } };
  }

  // 3. CREATE TASK
  if (action.type === 'create_task') {
    const title = normalizeCreateTitle(action.title || '');
    if (!title) return { executed: false, result: { reason: 'Invalid title' } };
    const createDeadline = parseAgentDate(action.deadline);
    if (action.deadline && !createDeadline) return { executed: false, result: { reason: 'Invalid deadline' } };

    let resolvedGoalId = await resolveGoalObjectId(userId, action.goalId, refContext);
    const resolvedProjectId = await resolveProjectObjectId(userId, action.projectId, refContext);

    if (action.goalId && !resolvedGoalId) {
      return { executed: false, result: { reason: 'Goal not found' } };
    }
    if (action.projectId && !resolvedProjectId) {
      return { executed: false, result: { reason: 'Project not found' } };
    }

    // If task was created under a Project without an explicit Goal, resolve or create a backing Goal for the Project
    if (!resolvedGoalId && resolvedProjectId) {
      const project = await Project.findOne({ _id: resolvedProjectId, userId });
      if (!project) return { executed: false, result: { reason: 'Project not found' } };

      if (project.goalIds.length > 0) {
        resolvedGoalId = project.goalIds[0];
      } else {
        let projectGoal = await Goal.findOne({ userId, title: project.title });
        if (!projectGoal) {
          projectGoal = await Goal.create({
            userId,
            title: project.title,
            description: project.description || `Goal for project ${project.title}`,
            category: 'project',
            status: project.status,
            deadline: project.deadline,
            canvasPosition: { x: project.canvasPosition.x + 320, y: project.canvasPosition.y },
          });
        }
        project.goalIds.push(projectGoal._id);
        await project.save();
        resolvedGoalId = projectGoal._id;
      }
    }

    if (!resolvedGoalId) {
      return { executed: false, result: { reason: 'Missing goalId or projectId' } };
    }

    const sanitizedTitle = sanitizeString(title);
    const duplicate = await Task.findOne({ userId, goalId: resolvedGoalId, title: { $in: [title, sanitizedTitle] } });
    if (duplicate) {
      registerRef(refContext.tasks, action.refId, title, duplicate._id);
      return { executed: false, result: { reason: 'Equivalent task already exists', taskId: duplicate._id.toString() } };
    }

    const taskCount = await Task.countDocuments({ goalId: resolvedGoalId, userId });
    const task = await Task.create({
      userId,
      goalId: resolvedGoalId,
      title: sanitizedTitle,
      description: sanitizeString(normalizeDescription(action.description)),
      status: action.status || 'planned',
      priority: action.priority || 'medium',
      estimatedHours: Math.max(0, Math.min(action.estimatedHours || 0, 1000)),
      deadline: createDeadline,
      order: taskCount,
      canvasPosition: { x: 100, y: 400 + taskCount * 120 },
    });

    registerRef(refContext.tasks, action.refId, title, task._id);

    if (resolvedProjectId) {
      await Project.updateOne({ _id: resolvedProjectId, userId }, { $addToSet: { goalIds: resolvedGoalId } });
      await Connection.findOneAndUpdate(
        {
          userId,
          sourceId: task._id,
          sourceType: 'task',
          targetId: resolvedProjectId,
          targetType: 'project',
        },
        { $set: { relationshipType: 'part-of', label: 'project task' } },
        { upsert: true, new: true }
      );
    }

    await recalculateGoalCompletion(resolvedGoalId, userId);
    await ActivityLog.create({
      userId,
      action: 'created',
      entityType: 'task',
      entityId: task._id,
      metadata: {
        title: task.title,
        goalId: resolvedGoalId,
        ...(resolvedProjectId ? { projectId: resolvedProjectId } : {}),
        source: 'agent-plan',
      },
    });
    return {
      executed: true,
      result: {
        taskId: task._id.toString(),
        goalId: resolvedGoalId.toString(),
        ...(resolvedProjectId ? { projectId: resolvedProjectId.toString() } : {}),
      },
    };
  }

  // 4. UPDATE GOAL
  if (action.type === 'update_goal') {
    const goalId = await resolveGoalObjectId(userId, action.goalId, refContext);
    if (!goalId) return { executed: false, result: { reason: 'Goal not found' } };

    const updates: Record<string, unknown> = {};
    if (action.title) updates.title = sanitizeString(normalizeCreateTitle(action.title));
    if (action.description !== undefined) updates.description = sanitizeString(normalizeDescription(action.description));
    if (action.category) updates.category = action.category;
    if (action.priority) updates.priority = action.priority;
    if (action.status) {
      updates.status = action.status;
      if (action.status === 'completed') updates.completionPercentage = 100;
    }
    if (action.estimatedHours !== undefined) updates.estimatedHours = Math.max(0, Math.min(action.estimatedHours, 1000));
    if (action.deadline !== undefined) {
      const deadline = parseAgentDate(action.deadline);
      if (action.deadline && !deadline) return { executed: false, result: { reason: 'Invalid deadline' } };
      updates.deadline = deadline;
    }
    if (Object.keys(updates).length === 0) return { executed: false, result: { reason: 'No changes requested' } };

    const goal = await Goal.findOneAndUpdate({ _id: goalId, userId }, { $set: updates }, { new: true, runValidators: true });
    if (!goal) return { executed: false, result: { reason: 'Goal not found' } };

    await ActivityLog.create({
      userId,
      action: action.status ? 'status-changed' : 'updated',
      entityType: 'goal',
      entityId: goal._id,
      metadata: { fields: Object.keys(updates), source: 'agent-plan' },
    });
    return { executed: true, result: { goalId: goal._id.toString(), fields: Object.keys(updates) } };
  }

  // 5. UPDATE PROJECT
  if (action.type === 'update_project') {
    const projectId = await resolveProjectObjectId(userId, action.projectId, refContext);
    if (!projectId) return { executed: false, result: { reason: 'Project not found' } };

    const setUpdates: Record<string, unknown> = {};
    if (action.title) setUpdates.title = sanitizeString(normalizeCreateTitle(action.title));
    if (action.description !== undefined) setUpdates.description = sanitizeString(normalizeDescription(action.description));
    if (action.status) setUpdates.status = action.status;
    if (action.deadline !== undefined) {
      const deadline = parseAgentDate(action.deadline);
      if (action.deadline && !deadline) return { executed: false, result: { reason: 'Invalid deadline' } };
      setUpdates.deadline = deadline;
    }

    let linkedGoalId: Types.ObjectId | null = null;
    if (action.goalId) {
      linkedGoalId = await resolveGoalObjectId(userId, action.goalId, refContext);
      if (!linkedGoalId) return { executed: false, result: { reason: 'Linked goal not found' } };
    }

    if (Object.keys(setUpdates).length === 0 && !linkedGoalId) {
      return { executed: false, result: { reason: 'No changes requested' } };
    }

    const updateDoc: Record<string, unknown> = {};
    if (Object.keys(setUpdates).length > 0) updateDoc.$set = setUpdates;
    if (linkedGoalId) updateDoc.$addToSet = { goalIds: linkedGoalId };

    const project = await Project.findOneAndUpdate({ _id: projectId, userId }, updateDoc, { new: true, runValidators: true });
    if (!project) return { executed: false, result: { reason: 'Project not found' } };

    await ActivityLog.create({
      userId,
      action: 'updated',
      entityType: 'project',
      entityId: project._id,
      metadata: { fields: [...Object.keys(setUpdates), ...(linkedGoalId ? ['goalIds'] : [])], source: 'agent-plan' },
    });
    return { executed: true, result: { projectId: project._id.toString() } };
  }

  // 6. UPDATE TASK
  if (action.type === 'update_task') {
    const taskId = await resolveTaskObjectId(userId, action.taskId, refContext);
    if (!taskId) return { executed: false, result: { reason: 'Task not found' } };

    const updates: Record<string, unknown> = {};
    if (action.title) updates.title = sanitizeString(normalizeCreateTitle(action.title));
    if (action.description !== undefined) updates.description = sanitizeString(normalizeDescription(action.description));
    if (action.status) updates.status = action.status;
    if (action.priority) updates.priority = action.priority;
    if (action.estimatedHours !== undefined) updates.estimatedHours = Math.max(0, Math.min(action.estimatedHours, 1000));
    if (action.deadline !== undefined) {
      const updateDeadline = parseAgentDate(action.deadline);
      if (action.deadline && !updateDeadline) return { executed: false, result: { reason: 'Invalid deadline' } };
      updates.deadline = updateDeadline;
    }
    if (Object.keys(updates).length === 0) return { executed: false, result: { reason: 'No changes requested' } };

    const task = await Task.findOneAndUpdate({ _id: taskId, userId }, { $set: updates }, { new: true, runValidators: true });
    if (!task) return { executed: false, result: { reason: 'Task not found' } };

    if (updates.status) {
      await recalculateGoalCompletion(task.goalId, userId);
    }
    await ActivityLog.create({
      userId,
      action: action.status ? 'status-changed' : 'updated',
      entityType: 'task',
      entityId: task._id,
      metadata: { fields: Object.keys(updates), source: 'agent-plan' },
    });
    return { executed: true, result: { taskId: task._id.toString(), fields: Object.keys(updates) } };
  }

  // 7. CONNECT TASK TO GOAL
  if (action.type === 'connect_task_to_goal') {
    const taskId = await resolveTaskObjectId(userId, action.taskId, refContext);
    const goalId = await resolveGoalObjectId(userId, action.goalId, refContext);
    if (!taskId || !goalId) return { executed: false, result: { reason: 'Task or Goal not found' } };

    const task = await Task.findOne({ _id: taskId, userId });
    if (!task) return { executed: false, result: { reason: 'Task not found' } };

    const previousGoalId = task.goalId;
    task.goalId = goalId;
    await task.save();

    await Connection.findOneAndUpdate(
      { userId, sourceId: task._id, sourceType: 'task', targetId: goalId, targetType: 'goal' },
      { $set: { relationshipType: 'part-of', label: 'task for goal' } },
      { upsert: true, new: true }
    );

    await recalculateGoalCompletion(goalId, userId);
    if (!previousGoalId.equals(goalId)) {
      await recalculateGoalCompletion(previousGoalId, userId);
    }

    await ActivityLog.create({
      userId,
      action: 'updated',
      entityType: 'task',
      entityId: task._id,
      metadata: { connectedGoalId: goalId.toString(), source: 'agent-plan' },
    });
    return { executed: true, result: { taskId: task._id.toString(), goalId: goalId.toString() } };
  }

  // 8. CONNECT TASK TO PROJECT
  if (action.type === 'connect_task_to_project') {
    const taskId = await resolveTaskObjectId(userId, action.taskId, refContext);
    const projectId = await resolveProjectObjectId(userId, action.projectId, refContext);
    if (!taskId || !projectId) return { executed: false, result: { reason: 'Task or Project not found' } };

    const [task, project] = await Promise.all([
      Task.findOne({ _id: taskId, userId }),
      Project.findOne({ _id: projectId, userId }),
    ]);
    if (!task || !project) return { executed: false, result: { reason: 'Task or Project not found' } };

    await Project.updateOne({ _id: project._id, userId }, { $addToSet: { goalIds: task.goalId } });
    const connection = await Connection.findOneAndUpdate(
      { userId, sourceId: task._id, sourceType: 'task', targetId: project._id, targetType: 'project' },
      { $set: { relationshipType: 'part-of', label: 'project task' } },
      { upsert: true, new: true }
    );

    await ActivityLog.create({
      userId,
      action: 'updated',
      entityType: 'project',
      entityId: project._id,
      metadata: { connectedTaskId: task._id.toString(), source: 'agent-plan' },
    });
    return {
      executed: true,
      result: {
        taskId: task._id.toString(),
        projectId: project._id.toString(),
        connectionId: connection._id.toString(),
      },
    };
  }

  // 9. CREATE TASK DEPENDENCY
  if (action.type === 'create_task_dependency') {
    const sourceId = await resolveTaskObjectId(userId, action.sourceTaskId || action.taskId, refContext);
    const targetId = await resolveTaskObjectId(userId, action.targetTaskId, refContext);
    if (!sourceId || !targetId) return { executed: false, result: { reason: 'Source or target task not found' } };
    if (sourceId.equals(targetId)) return { executed: false, result: { reason: 'A task cannot depend on itself' } };

    const relationshipType = action.relationshipType || 'depends-on';
    const connection = await Connection.findOneAndUpdate(
      { userId, sourceId, sourceType: 'task', targetId, targetType: 'task' },
      { $set: { relationshipType, label: relationshipType } },
      { upsert: true, new: true }
    );

    await ActivityLog.create({
      userId,
      action: 'updated',
      entityType: 'task',
      entityId: sourceId,
      metadata: { dependencyTargetId: targetId.toString(), relationshipType, source: 'agent-plan' },
    });
    return {
      executed: true,
      result: {
        connectionId: connection._id.toString(),
        sourceTaskId: sourceId.toString(),
        targetTaskId: targetId.toString(),
        relationshipType,
      },
    };
  }

  // 10. UPDATE TASK RELATIONSHIP
  if (action.type === 'update_task_relationship') {
    const taskId = await resolveTaskObjectId(userId, action.taskId || action.sourceTaskId, refContext);
    if (!taskId) return { executed: false, result: { reason: 'Task not found' } };

    if (action.goalId) {
      return executeAgentAction(userId, { ...action, type: 'connect_task_to_goal', taskId: taskId.toString() }, refContext);
    }
    if (action.projectId) {
      return executeAgentAction(userId, { ...action, type: 'connect_task_to_project', taskId: taskId.toString() }, refContext);
    }
    if (action.targetTaskId) {
      const targetTaskId = await resolveTaskObjectId(userId, action.targetTaskId, refContext);
      if (!targetTaskId) return { executed: false, result: { reason: 'Target task not found' } };
      if (taskId.equals(targetTaskId)) return { executed: false, result: { reason: 'A task cannot relate to itself' } };

      const relationshipType = action.relationshipType || 'depends-on';
      const connection = await Connection.findOneAndUpdate(
        { userId, sourceId: taskId, sourceType: 'task', targetId: targetTaskId, targetType: 'task' },
        { $set: { relationshipType, label: relationshipType } },
        { upsert: true, new: true }
      );
      return {
        executed: true,
        result: {
          connectionId: connection._id.toString(),
          sourceTaskId: taskId.toString(),
          targetTaskId: targetTaskId.toString(),
          relationshipType,
        },
      };
    }

    return { executed: false, result: { reason: 'No valid relationship target provided' } };
  }

  return { executed: false, result: { reason: 'Unsupported action type' } };
}

function registerRef(
  map: Map<string, Types.ObjectId>,
  refId: string | undefined,
  title: string | undefined,
  id: Types.ObjectId
): void {
  if (refId) {
    map.set(refId, id);
    map.set(refId.toLowerCase(), id);
  }
  if (title) {
    map.set(title.trim().toLowerCase(), id);
  }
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
  return (description || '').trim().slice(0, 500);
}
