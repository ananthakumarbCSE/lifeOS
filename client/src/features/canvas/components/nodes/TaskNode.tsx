'use client';

import { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import type { TaskNodeData } from '@/types/node.types';
import { PRIORITY_LABELS } from '@/types/node.types';

type TaskNodeProps = NodeProps & { data: TaskNodeData };

function TaskNodeComponent({ data, selected }: TaskNodeProps) {
  const isCompleted = data.status === 'completed';
  const isActive = data.status === 'active';
  const isBlocked = data.status === 'blocked';

  return (
    <div
      className={`
        min-w-[210px] max-w-[260px] aero-node-task
        transition-all duration-200
        ${selected ? 'ring-2 ring-sky-400/80 shadow-[0_0_22px_rgba(56,189,248,0.35)]' : ''}
      `}
    >
      <Handle
        type="target"
        position={Position.Top}
        className="!bg-sky-400 !w-2.5 !h-2.5 !border-2 !border-[#0b1326] !shadow-[0_0_6px_#38BDF8]"
      />

      <div className="px-3.5 py-2.5 flex items-start gap-2.5">
        {/* Circular status ring matching reference Task cards */}
        <span
          className={`
            mt-0.5 w-4 h-4 rounded-full flex items-center justify-center flex-shrink-0 border
            ${
              isCompleted
                ? 'bg-emerald-500/30 border-emerald-400 text-emerald-300 shadow-[0_0_8px_rgba(16,185,129,0.5)]'
                : isActive
                ? 'bg-sky-500/20 border-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.45)]'
                : isBlocked
                ? 'bg-rose-500/20 border-rose-400'
                : 'bg-slate-900/60 border-slate-500/60'
            }
          `}
          aria-label={`Status: ${data.status}`}
        >
          {isCompleted && (
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="20 6 9 17 4 12" />
            </svg>
          )}
        </span>

        <div className="flex-1 min-w-0">
          <h4 className="text-xs font-medium text-white leading-snug line-clamp-2">
            {data.title}
          </h4>
          <p className="text-[10px] text-[var(--color-text-secondary)] mt-1 flex items-center gap-1.5">
            <span>{PRIORITY_LABELS[data.priority] || 'Medium'}</span>
            {data.estimatedHours > 0 && (
              <>
                <span>•</span>
                <span>{data.estimatedHours}h</span>
              </>
            )}
          </p>
        </div>
      </div>

      <Handle
        type="source"
        position={Position.Bottom}
        className="!bg-sky-400 !w-2.5 !h-2.5 !border-2 !border-[#0b1326] !shadow-[0_0_6px_#38BDF8]"
      />
    </div>
  );
}

export const TaskNode = memo(TaskNodeComponent);
