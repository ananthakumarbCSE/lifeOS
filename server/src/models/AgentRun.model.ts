import mongoose, { Schema, Document, Types } from 'mongoose';

export const AGENT_RUN_STATUSES = ['planned', 'running', 'completed', 'failed'] as const;
export const AGENT_RUN_TRIGGERS = ['manual', 'monitor'] as const;
export const AGENT_STEP_STATUSES = ['pending', 'completed', 'skipped', 'failed'] as const;

export type AgentRunStatus = typeof AGENT_RUN_STATUSES[number];
export type AgentRunTrigger = typeof AGENT_RUN_TRIGGERS[number];
export type AgentStepStatus = typeof AGENT_STEP_STATUSES[number];

export interface IAgentRunStep {
  type: string;
  payload: Record<string, unknown>;
  status: AgentStepStatus;
  result: Record<string, unknown>;
  error: string | null;
}

export interface IAgentRun extends Document {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  analysisId: Types.ObjectId;
  trigger: AgentRunTrigger;
  status: AgentRunStatus;
  currentStep: number;
  steps: IAgentRunStep[];
  error: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const agentRunStepSchema = new Schema<IAgentRunStep>(
  {
    type: { type: String, required: true },
    payload: { type: Schema.Types.Mixed, default: {} },
    status: { type: String, enum: AGENT_STEP_STATUSES, default: 'pending' },
    result: { type: Schema.Types.Mixed, default: {} },
    error: { type: String, default: null },
  },
  { _id: false }
);

const agentRunSchema = new Schema<IAgentRun>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    analysisId: { type: Schema.Types.ObjectId, ref: 'AIAnalysis', required: true, unique: true },
    trigger: { type: String, enum: AGENT_RUN_TRIGGERS, required: true },
    status: { type: String, enum: AGENT_RUN_STATUSES, default: 'planned' },
    currentStep: { type: Number, default: 0, min: 0 },
    steps: { type: [agentRunStepSchema], default: [] },
    error: { type: String, default: null },
  },
  { timestamps: true }
);

agentRunSchema.index({ userId: 1, createdAt: -1 });
agentRunSchema.index({ status: 1, updatedAt: 1 });

export const AgentRun = mongoose.model<IAgentRun>('AgentRun', agentRunSchema);