export const agentPlanSchema = {
  type: 'object',
  properties: {
    summary: { type: 'string', description: 'A concise explanation of the proposed plan' },
    actions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['create_task', 'update_task'] },
          goalId: { type: 'string', description: 'Required for create_task' },
          taskId: { type: 'string', description: 'Required for update_task' },
          title: { type: 'string' },
          description: { type: 'string' },
          status: { type: 'string', enum: ['planned', 'active', 'completed', 'blocked'] },
          priority: { type: 'string', enum: ['critical', 'high', 'medium', 'low'] },
          estimatedHours: { type: 'number' },
          deadline: { type: 'string', description: 'ISO 8601 date or empty string' },
          reason: { type: 'string', description: 'Why this action helps the user' },
        },
        required: ['type', 'reason'],
      },
    },
  },
  required: ['summary', 'actions'],
} as const;