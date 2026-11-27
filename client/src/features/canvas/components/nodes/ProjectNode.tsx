'use client';

import { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import type { ProjectNodeData } from '@/types/node.types';
import { StatusDot } from '@/components/ui/Badge';

type ProjectNodeProps = NodeProps & { data: ProjectNodeData };

function ProjectNodeComponent({ data, selected }: ProjectNodeProps) {
  return (
    <div
      className={`
        min-w-[240px] max-w-[300px] aero-node-project relative overflow-hidden
        transition-all duration-200
        ${selected ? 'ring-2 ring-violet-400/80 shadow-[0_0_26px_rgba(139,92,246,0.45)]' : ''}
      `}
    >
      {/* Bottom violet specular glow bar (matching reference Project blocks) */}
      <div
        className="pointer-events-none absolute bottom-0 left-6 right-6 h-[2px] rounded-full bg-gradient-to-r from-transparent via-violet-300 to-transparent opacity-85"
        aria-hidden="true"
      />

      <Handle
        type="target"
        position={Position.Top}
        className="!bg-violet-400 !w-2.5 !h-2.5 !border-2 !border-[#0c0e24] !shadow-[0_0_8px_#8B5CF6]"
      />
      <Handle
        type="target"
        position={Position.Left}
        className="!bg-violet-400 !w-2.5 !h-2.5 !border-2 !border-[#0c0e24] !shadow-[0_0_8px_#8B5CF6]"
      />

      <div className="px-4 py-3 flex items-center gap-3">
        {/* Glowing 3D Cube Icon Badge */}
        <div
          className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 border border-violet-300/45"
          style={{
            background: 'radial-gradient(circle at 30% 30%, rgba(167, 139, 250, 0.45), rgba(109, 40, 217, 0.28))',
            boxShadow: '0 0 14px rgba(139, 92, 246, 0.35), inset 0 1px 1px rgba(255, 255, 255, 0.38)',
          }}
          aria-hidden="true"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#DDD6FE" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
            <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
            <line x1="12" y1="22.08" x2="12" y2="12" />
          </svg>
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-sm font-semibold text-white leading-snug line-clamp-2">
              {data.title}
            </h3>
            <StatusDot status={data.status} />
          </div>
          <div className="flex items-center gap-2 mt-1.5">
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-violet-500/25 text-violet-200 border border-violet-300/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]">
              Project
            </span>
            <span className="text-[10px] text-violet-200/70">
              {data.goalCount} goal{data.goalCount !== 1 ? 's' : ''} linked
            </span>
          </div>
        </div>
      </div>

      <Handle
        type="source"
        position={Position.Bottom}
        className="!bg-violet-400 !w-2.5 !h-2.5 !border-2 !border-[#0c0e24] !shadow-[0_0_8px_#8B5CF6]"
      />
      <Handle
        type="source"
        position={Position.Right}
        className="!bg-violet-400 !w-2.5 !h-2.5 !border-2 !border-[#0c0e24] !shadow-[0_0_8px_#8B5CF6]"
      />
    </div>
  );
}

export const ProjectNode = memo(ProjectNodeComponent);
