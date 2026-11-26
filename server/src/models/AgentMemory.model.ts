import mongoose, { Schema, Document, Types } from 'mongoose';

export const AGENT_MEMORY_TYPES = ['preference', 'fact', 'instruction', 'outcome'] as const;
export type AgentMemoryType = typeof AGENT_MEMORY_TYPES[number];

export interface IAgentMemory extends Document {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  type: AgentMemoryType;
  key: string;
  value: string;
  source: string;
  createdAt: Date;
  updatedAt: Date;
}

const agentMemorySchema = new Schema<IAgentMemory>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: AGENT_MEMORY_TYPES, required: true },
    key: { type: String, required: true, trim: true, maxlength: 100 },
    value: { type: String, required: true, maxlength: 2000 },
    source: { type: String, required: true, maxlength: 100 },
  },
  { timestamps: true }
);

agentMemorySchema.index({ userId: 1, key: 1 }, { unique: true });
agentMemorySchema.index({ userId: 1, updatedAt: -1 });

export const AgentMemory = mongoose.model<IAgentMemory>('AgentMemory', agentMemorySchema);