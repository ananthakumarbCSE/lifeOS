'use client';

import { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import type { GoalNodeData } from '@/types/node.types';
import { Badge, StatusDot } from '@/components/ui/Badge';
import { PRIORITY_LABELS, CATEGORY_LABELS } from '@/types/node.types';

type GoalNodeProps = NodeProps & { data: GoalNodeData };

const priorityVariants: Record<string, 'danger' | 'warning' | 'info' | 'default'> = {
  critical: 'danger',
  high: 'warning',
  medium: 'info',
  low: 'default',
};

function GoalNodeComponent({ data, selected }: GoalNodeProps) {
  return (
    <div
      className={`
        min-w-[260px] max-w-[330px] aero-node-goal relative overflow-hidden
        transition-all duration-200
        ${selected ? 'ring-2 ring-emerald-400/80 shadow-[0_0_28px_rgba(16,185,129,0.45)]' : ''}
      `}
    >
      {/* Bottom emerald neon reflection bar (matching reference Goal block) */}
      <div
        className="pointer-events-none absolute bottom-0 left-6 right-6 h-[2px] rounded-full bg-gradient-to-r from-transparent via-emerald-300 to-transparent opacity-85"
        aria-hidden="true"
      />

      <Handle
        type="target"
        position={Position.Top}
        className="!bg-emerald-400 !w-3 !h-3 !border-2 !border-[#07131c] !shadow-[0_0_10px_#10B981]"
      />

      <div className="px-4 py-3.5 space-y-2.5">
        {/* Header with circular glowing target icon */}
        <div className="flex items-start gap-3">
          <div
            className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 border border-emerald-300/45"
            style={{
              background: 'radial-gradient(circle at 30% 30%, rgba(52, 211, 153, 0.45), rgba(5, 150, 105, 0.25))',
              boxShadow: '0 0 16px rgba(16, 185, 129, 0.35), inset 0 1px 1px rgba(255, 255, 255, 0.4)',
            }}
            aria-hidden="true"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#A7F3D0" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="9" />
              <circle cx="12" cy="12" r="5" />
              <circle cx="12" cy="12" r="1.5" fill="#A7F3D0" />
            </svg>
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-sm font-semibold text-white leading-snug line-clamp-2 drop-shadow-sm">
                {data.title}
              </h3>
              <StatusDot status={data.status} />
            </div>

            {/* Badges row */}
            <div className="flex items-center gap-1.5 flex-wrap mt-2">
              <Badge variant="success">Goal</Badge>
              <Badge variant={priorityVariants[data.priority]}>
                {PRIORITY_LABELS[data.priority]}
              </Badge>
              <Badge>{CATEGORY_LABELS[data.category]}</Badge>
            </div>
          </div>
        </div>

        {/* Progress bar */}
        {data.completionPercentage > 0 && (
          <div className="space-y-1 pt-0.5">
            <div className="h-1.5 bg-black/40 rounded-full overflow-hidden border border-white/[0.06]">
              <div
                className="h-full bg-gradient-to-r from-emerald-400 to-teal-300 rounded-full transition-all duration-300 shadow-[0_0_10px_#10B981]"
                style={{ width: `${data.completionPercentage}%` }}
              />
            </div>
            <p className="text-[10px] text-emerald-200/80 font-medium">
              {data.completionPercentage}% complete
            </p>
          </div>
        )}

        {/* Footer */}
        {(data.estimatedHours > 0 || data.deadline) && (
          <div className="flex items-center justify-between text-[10px] text-emerald-100/70 pt-0.5">
            {data.estimatedHours > 0 && <span>{data.estimatedHours}h est.</span>}
            {data.deadline && <span>{new Date(data.deadline).toLocaleDateString()}</span>}
          </div>
        )}
      </div>

      <Handle
        type="source"
        position={Position.Bottom}
        className="!bg-emerald-400 !w-3 !h-3 !border-2 !border-[#07131c] !shadow-[0_0_10px_#10B981]"
      />
    </div>
  );
}

export const GoalNode = memo(GoalNodeComponent);
