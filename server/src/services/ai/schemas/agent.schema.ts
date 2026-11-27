import { z } from 'zod';
import { GOAL_CATEGORIES, PRIORITY_LEVELS, NODE_STATUSES } from '../../../models/Goal.model';
import { RELATIONSHIP_TYPES } from '../../../models/Connection.model';

export const AGENT_ACTION_TYPES = [
  'create_goal',
  'create_project',
  'create_task',
  'update_goal',
  'update_project',
  'update_task',
  'connect_task_to_goal',
  'connect_task_to_project',
  'create_task_dependency',
  'update_task_relationship',
] as const;

export type AgentActionType = (typeof AGENT_ACTION_TYPES)[number];

export const MAX_AGENT_ACTIONS = 10;
export const MAX_AGENT_TITLE_LENGTH = 200;
export const MAX_AGENT_DESCRIPTION_LENGTH = 500;
export const MAX_AGENT_REASON_LENGTH = 300;

/**
 * Gemini JSON response schema for structured output.
 */
export const agentPlanSchema = {
  type: 'object',
  properties: {
    summary: {
      type: 'string',
      description: 'Concise 1-2 sentence explanation of the proposed plan (max 300 chars).',
    },
    actions: {
      type: 'array',
      description: 'Ordered list of up to 10 proposed workspace actions.',
      items: {
        type: 'object',
        properties: {
          type: {
            type: 'string',
            enum: [...AGENT_ACTION_TYPES],
            description: 'The exact tool operation to perform.',
          },
          refId: {
            type: 'string',
            description:
              'Optional short symbolic ID (e.g. "goal_1", "project_1", "task_1") so later actions in this same plan can reference this newly created item.',
          },
          goalId: {
            type: 'string',
            description: 'Target Goal ID (existing 24-hex ObjectId or refId from an earlier create_goal action).',
          },
          projectId: {
            type: 'string',
            description: 'Target Project ID (existing 24-hex ObjectId or refId from an earlier create_project action).',
          },
          taskId: {
            type: 'string',
            description: 'Target Task ID (existing 24-hex ObjectId or refId from an earlier create_task action).',
          },
          sourceTaskId: {
            type: 'string',
            description: 'For create_task_dependency or update_task_relationship: the source/dependent task ID or refId.',
          },
          targetTaskId: {
            type: 'string',
            description: 'For create_task_dependency or update_task_relationship: the prerequisite/target task ID or refId.',
          },
          connectionId: {
            type: 'string',
            description: 'Optional existing Connection ID when updating an explicit relationship.',
          },
          relationshipType: {
            type: 'string',
            enum: [...RELATIONSHIP_TYPES],
            description: 'Relationship type: depends-on, blocks, related-to, or part-of.',
          },
          title: {
            type: 'string',
            description: 'Clean, concise title (3 to 120 chars). Required for create_goal, create_project, create_task.',
          },
          description: {
            type: 'string',
            description: 'Concrete 1-2 sentence description (max 300 chars). Never repeat words or filler adverbs.',
          },
          category: {
            type: 'string',
            enum: [...GOAL_CATEGORIES],
            description: 'Goal category (for create_goal or update_goal).',
          },
          status: {
            type: 'string',
            enum: [...NODE_STATUSES],
            description: 'Block status: planned, active, completed, or blocked.',
          },
          priority: {
            type: 'string',
            enum: [...PRIORITY_LEVELS],
            description: 'Priority level: critical, high, medium, or low.',
          },
          estimatedHours: {
            type: 'number',
            description: 'Realistic effort estimate in hours (0.25 to 1000).',
          },
          deadline: {
            type: 'string',
            description: 'Optional ISO 8601 date string (e.g. 2026-12-15T00:00:00.000Z). Omit if no deadline.',
          },
          reason: {
            type: 'string',
            description: 'One short sentence explaining why this action helps the user (max 200 chars).',
          },
        },
        required: ['type', 'reason'],
      },
    },
  },
  required: ['summary', 'actions'],
} as const;

const FILLER_ADVERBS = new Set([
  'nicely',
  'safely',
  'always',
  'forever',
  'completely',
  'totally',
  'truly',
  'purely',
  'merely',
  'simply',
  'fully',
  'deeply',
  'greatly',
  'highly',
  'constantly',
  'endlessly',
  'eternally',
  'smoothly',
  'happily',
  'quietly',
  'boldly',
  'freely',
  'clearly',
  'Saturdays',
  'today',
  'tomorrow',
  'yesterday',
]);

/**
 * Detects LLM token degeneration / adverb repetition loops such as
 * "nicely today safely always forever completely..." or excessive word repetition.
 */
export function isCorruptedText(value: string | undefined | null): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;

  // 1. Single token longer than 80 chars without spaces
  const tokens = trimmed.split(/\s+/);
  if (tokens.some((t) => t.length > 80)) return true;

  const words = trimmed
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  if (words.length < 6) return false;

  // 2. Consecutive chain of >=4 filler adverbs / "-ly" words (e.g. "nicely today safely always forever completely")
  let adverbRun = 0;
  for (const w of words) {
    if (FILLER_ADVERBS.has(w) || (w.length >= 5 && w.endsWith('ly'))) {
      adverbRun += 1;
      if (adverbRun >= 4) return true;
    } else {
      adverbRun = 0;
    }
  }

  // 3. High concentration of filler adverbs across the text
  const fillerCount = words.filter((w) => FILLER_ADVERBS.has(w)).length;
  if (words.length >= 8 && fillerCount / words.length >= 0.4) {
    return true;
  }

  // 4. Immediate or window word repetition (same content word repeated >=5 times in 20-word window)
  const contentWords = words.filter((w) => w.length >= 4);
  if (contentWords.length >= 12) {
    const uniqueRatio = new Set(contentWords).size / contentWords.length;
    if (uniqueRatio < 0.35) return true;

    const counts = new Map<string, number>();
    for (const w of contentWords) {
      const next = (counts.get(w) || 0) + 1;
      counts.set(w, next);
      if (next >= 6 && next / contentWords.length > 0.25) return true;
    }
  }

  return false;
}

const nonCorruptedText = (maxLen: number, fieldName: string) =>
  z
    .string()
    .trim()
    .max(maxLen, `${fieldName} must not exceed ${maxLen} characters`)
    .refine((val) => !isCorruptedText(val), {
      message: `${fieldName} contains corrupted or repetitive text`,
    });

export const agentActionZodSchema = z
  .object({
    type: z.enum(AGENT_ACTION_TYPES),
    refId: z.string().trim().max(64).optional(),
    goalId: z.string().trim().max(120).optional(),
    projectId: z.string().trim().max(120).optional(),
    taskId: z.string().trim().max(120).optional(),
    sourceTaskId: z.string().trim().max(120).optional(),
    targetTaskId: z.string().trim().max(120).optional(),
    connectionId: z.string().trim().max(120).optional(),
    relationshipType: z.enum(RELATIONSHIP_TYPES).optional(),
    title: nonCorruptedText(MAX_AGENT_TITLE_LENGTH, 'title').optional(),
    description: nonCorruptedText(MAX_AGENT_DESCRIPTION_LENGTH, 'description').optional(),
    category: z.enum(GOAL_CATEGORIES).optional(),
    status: z.enum(NODE_STATUSES).optional(),
    priority: z.enum(PRIORITY_LEVELS).optional(),
    estimatedHours: z.coerce.number().finite().min(0).max(1000).optional(),
    deadline: z
      .string()
      .trim()
      .max(64)
      .optional()
      .refine((val) => !val || !Number.isNaN(new Date(val).getTime()), {
        message: 'deadline must be a valid ISO date string',
      }),
    reason: nonCorruptedText(MAX_AGENT_REASON_LENGTH, 'reason').refine((val) => val.length >= 3, {
      message: 'reason is required',
    }),
  })
  .superRefine((action, ctx) => {
    switch (action.type) {
      case 'create_goal':
      case 'create_project':
        if (!action.title || action.title.trim().length < 2) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['title'], message: `${action.type} requires a valid title` });
        }
        break;
      case 'create_task':
        if (!action.title || action.title.trim().length < 2) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['title'], message: 'create_task requires a valid title' });
        }
        if (!action.goalId && !action.projectId) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['goalId'],
            message: 'create_task requires goalId or projectId',
          });
        }
        break;
      case 'update_goal':
        if (!action.goalId) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['goalId'], message: 'update_goal requires goalId' });
        }
        break;
      case 'update_project':
        if (!action.projectId) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['projectId'], message: 'update_project requires projectId' });
        }
        break;
      case 'update_task':
        if (!action.taskId) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['taskId'], message: 'update_task requires taskId' });
        }
        break;
      case 'connect_task_to_goal':
        if (!action.taskId || !action.goalId) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['taskId'],
            message: 'connect_task_to_goal requires both taskId and goalId',
          });
        }
        break;
      case 'connect_task_to_project':
        if (!action.taskId || !action.projectId) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['taskId'],
            message: 'connect_task_to_project requires both taskId and projectId',
          });
        }
        break;
      case 'create_task_dependency': {
        const src = action.sourceTaskId || action.taskId;
        const tgt = action.targetTaskId;
        if (!src || !tgt) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['sourceTaskId'],
            message: 'create_task_dependency requires sourceTaskId (or taskId) and targetTaskId',
          });
        } else if (src === tgt) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['targetTaskId'],
            message: 'A task cannot depend on itself',
          });
        }
        break;
      }
      case 'update_task_relationship': {
        const src = action.taskId || action.sourceTaskId;
        const hasTarget = Boolean(action.targetTaskId || action.goalId || action.projectId);
        if (!src || !hasTarget) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['taskId'],
            message: 'update_task_relationship requires taskId/sourceTaskId and a target (targetTaskId, goalId, or projectId)',
          });
        }
        if (src && action.targetTaskId && src === action.targetTaskId) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['targetTaskId'],
            message: 'A task cannot relate to itself',
          });
        }
        break;
      }
    }
  });

export const agentPlanZodSchema = z.object({
  summary: nonCorruptedText(500, 'summary').refine((v) => v.length >= 3, {
    message: 'summary is required',
  }),
  actions: z.array(agentActionZodSchema).max(MAX_AGENT_ACTIONS, `Maximum ${MAX_AGENT_ACTIONS} actions allowed per request`),
});

export type ValidatedAgentAction = z.infer<typeof agentActionZodSchema>;
export type ValidatedAgentPlan = z.infer<typeof agentPlanZodSchema>;

/**
 * Deduplicates identical proposed actions within a single plan while preserving order.
 */
export function deduplicateAgentActions(actions: ValidatedAgentAction[]): ValidatedAgentAction[] {
  const seen = new Set<string>();
  const result: ValidatedAgentAction[] = [];

  for (const action of actions) {
    const key = [
      action.type,
      (action.goalId || '').toLowerCase(),
      (action.projectId || '').toLowerCase(),
      (action.taskId || '').toLowerCase(),
      (action.sourceTaskId || '').toLowerCase(),
      (action.targetTaskId || '').toLowerCase(),
      (action.title || '').trim().toLowerCase(),
      action.status || '',
      action.priority || '',
      action.relationshipType || '',
    ].join('|');

    if (seen.has(key)) continue;
    seen.add(key);
    result.push(action);
  }

  return result.slice(0, MAX_AGENT_ACTIONS);
}
