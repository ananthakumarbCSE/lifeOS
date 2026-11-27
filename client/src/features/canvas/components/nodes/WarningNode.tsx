'use client';

import { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import type { WarningNodeData } from '@/types/node.types';

type WarningNodeProps = NodeProps & { data: WarningNodeData };

function WarningNodeComponent({ data, selected }: WarningNodeProps) {
  const isCritical = data.severity === 'critical';

  return (
    <div
      className={`
        min-w-[230px] max-w-[310px] aero-node-warning
        transition-all duration-200
        ${selected ? 'ring-2 ring-rose-400/80 shadow-[0_0_24px_rgba(244,63,94,0.45)]' : ''}
      `}
    >
      <Handle
        type="target"
        position={Position.Top}
        className="!bg-rose-400 !w-2.5 !h-2.5 !border-2 !border-[#1a0e1c] !shadow-[0_0_8px_#F43F5E]"
      />

      <div className="px-3.5 py-3 space-y-1.5">
        <div className="flex items-center gap-2">
          <span className="text-sm">{isCritical ? '🔴' : '⚠️'}</span>
          <span
            className={`text-[11px] font-bold uppercase tracking-wider ${
              isCritical ? 'text-rose-300' : 'text-amber-300'
            }`}
          >
            {data.type.replace(/-/g, ' ')}
          </span>
        </div>
        <p className="text-xs text-[var(--color-text-primary)] leading-relaxed">
          {data.description}
        </p>
        {data.suggestion && (
          <p className="text-[10px] text-rose-200/75 italic pt-0.5">
            💡 {data.suggestion}
          </p>
        )}
      </div>
    </div>
  );
}

export const WarningNode = memo(WarningNodeComponent);
