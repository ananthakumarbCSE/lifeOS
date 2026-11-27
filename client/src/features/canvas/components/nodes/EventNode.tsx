'use client';

import { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import type { EventNodeData } from '@/types/node.types';

type EventNodeProps = NodeProps & { data: EventNodeData };

function EventNodeComponent({ data, selected }: EventNodeProps) {
  const start = new Date(data.startDate);
  const end = new Date(data.endDate);
  const dateStr =
    start.toLocaleDateString() === end.toLocaleDateString()
      ? start.toLocaleDateString()
      : `${start.toLocaleDateString()} – ${end.toLocaleDateString()}`;

  return (
    <div
      className={`
        min-w-[210px] max-w-[270px] aero-node-event
        transition-all duration-200
        ${selected ? 'ring-2 ring-amber-400/80 shadow-[0_0_24px_rgba(245,158,11,0.4)]' : ''}
      `}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!bg-amber-400 !w-2.5 !h-2.5 !border-2 !border-[#141224] !shadow-[0_0_8px_#F59E0B]"
      />

      <div className="px-3.5 py-2.5 flex items-center gap-2.5">
        <div
          className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 border border-amber-300/45"
          style={{
            background: 'radial-gradient(circle at 30% 30%, rgba(251, 191, 36, 0.4), rgba(217, 119, 6, 0.22))',
            boxShadow: '0 0 12px rgba(245, 158, 11, 0.3), inset 0 1px 1px rgba(255, 255, 255, 0.35)',
          }}
          aria-hidden="true"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#FDE68A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="4" width="18" height="18" rx="2" />
            <line x1="16" y1="2" x2="16" y2="6" />
            <line x1="8" y1="2" x2="8" y2="6" />
            <line x1="3" y1="10" x2="21" y2="10" />
          </svg>
        </div>

        <div className="min-w-0">
          <h3 className="text-xs font-semibold text-white truncate">{data.title}</h3>
          <p className="text-[10px] text-amber-300/90 font-medium mt-0.5">{dateStr}</p>
        </div>
      </div>

      <Handle
        type="source"
        position={Position.Right}
        className="!bg-amber-400 !w-2.5 !h-2.5 !border-2 !border-[#141224] !shadow-[0_0_8px_#F59E0B]"
      />
    </div>
  );
}

export const EventNode = memo(EventNodeComponent);
