'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ReactFlow,
  MiniMap,
  Controls,
  Background,
  BackgroundVariant,
  useNodesState,
  useEdgesState,
  addEdge,
  type Connection,
  type Node,
  type Edge,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

import { GoalNode } from './nodes/GoalNode';
import { TaskNode } from './nodes/TaskNode';
import { ProjectNode } from './nodes/ProjectNode';
import { EventNode } from './nodes/EventNode';
import { WarningNode } from './nodes/WarningNode';
import { apiClient } from '@/lib/api-client';
import { useDebounce } from '@/hooks/useDebounce';
import { Spinner } from '@/components/ui/Spinner';
import { useUIStore } from '@/store/ui.store';

const nodeTypes = {
  goalNode: GoalNode,
  taskNode: TaskNode,
  projectNode: ProjectNode,
  eventNode: EventNode,
  warningNode: WarningNode,
};

function buildAdaptiveLayout(rawNodes: Node[], rawEdges: Edge[] = [], forceOrganize = false): Node[] {
  if (rawNodes.length === 0) return rawNodes;

  const nodeById = new Map(rawNodes.map((node) => [node.id, node]));
  const connectedTo = new Map<string, string[]>();
  rawEdges.forEach((edge) => {
    connectedTo.set(edge.source, [...(connectedTo.get(edge.source) || []), edge.target]);
    connectedTo.set(edge.target, [...(connectedTo.get(edge.target) || []), edge.source]);
  });

  const goals = rawNodes.filter((node) => node.type === 'goalNode');
  const goalPositions = new Map<string, { x: number; y: number }>();
  const goalRadius = goals.length <= 1 ? 0 : goals.length === 2 ? 430 : 540;
  goals.forEach((goal, index) => {
    const angle = goals.length === 1
      ? -Math.PI / 2
      : -Math.PI / 2 + (index * Math.PI * 2) / goals.length;
    goalPositions.set(goal.id, {
      x: Math.cos(angle) * goalRadius,
      y: Math.sin(angle) * goalRadius,
    });
  });

  const fallbackPositions: Record<string, { x: number; y: number }> = {
    projectNode: { x: -720, y: -500 },
    eventNode: { x: 720, y: -500 },
    warningNode: { x: 0, y: 620 },
  };
  const typeCounts = new Map<string, number>();

  return rawNodes.map((node) => {
    const hasPosition = typeof node.position?.x === 'number'
      && typeof node.position?.y === 'number'
      && (node.position.x !== 0 || node.position.y !== 0);

    if (hasPosition && !forceOrganize) return node;

    if (node.type === 'goalNode') {
      return { ...node, position: goalPositions.get(node.id) || { x: 0, y: 0 } };
    }

    const type = node.type || 'goalNode';
    const index = typeCounts.get(type) || 0;
    typeCounts.set(type, index + 1);
    const connectedGoal = (connectedTo.get(node.id) || [])
      .map((id) => nodeById.get(id))
      .find((connectedNode) => connectedNode?.type === 'goalNode');
    const anchor = connectedGoal ? goalPositions.get(connectedGoal.id) : undefined;

    if (anchor && connectedGoal) {
      const siblings = connectedTo.get(connectedGoal.id) || [];
      const clusterIndex = siblings.indexOf(node.id);
      const ring = Math.floor(clusterIndex / 6);
      const ringSize = Math.min(6, Math.max(3, siblings.length));
      const angle = -Math.PI / 2 + ((clusterIndex % ringSize) * Math.PI * 2) / ringSize;
      return {
        ...node,
        position: {
          x: anchor.x + Math.cos(angle) * (330 + ring * 210),
          y: anchor.y + Math.sin(angle) * (230 + ring * 145),
        },
      };
    }

    const fallback = fallbackPositions[type] || { x: 0, y: 0 };
    return {
      ...node,
      position: {
        x: fallback.x + (index % 3) * 290,
        y: fallback.y + Math.floor(index / 3) * 210,
      },
    };
  });
}

function normalizeEdges(rawEdges: Edge[]): Edge[] {
  return rawEdges.map((edge) => ({
    ...edge,
    type: 'default',
    animated: false,
    style: {
      stroke: edge.data?.relationshipType === 'blocks'
        ? 'var(--color-danger)'
        : 'rgba(129, 140, 248, 0.72)',
      strokeWidth: edge.data?.relationshipType === 'blocks' ? 2.5 : 2.2,
      opacity: 0.92,
    },
    markerEnd: {
      type: 'arrowclosed',
      color: edge.data?.relationshipType === 'blocks' ? 'var(--color-danger)' : '#818CF8',
    },
  }));
}

export function CanvasView() {
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [hasLoaded, setHasLoaded] = useState(false);
  const pendingPositions = useRef<Map<string, { nodeId: string; type: string; position: { x: number; y: number } }>>(new Map());
  const { openBrainDump, openAgent } = useUIStore();

  useEffect(() => {
    async function loadCanvas() {
      try {
        const { data } = await apiClient.get('/canvas');
        const adaptedNodes = buildAdaptiveLayout(data.nodes as Node[], data.edges as Edge[]);
        setNodes(adaptedNodes);
        setEdges(normalizeEdges(data.edges as Edge[]));
        setHasLoaded(true);
      } catch (error) {
        console.error('Failed to load canvas:', error);
      }
    }
    loadCanvas();
  }, [setNodes, setEdges]);

  const savePositions = useDebounce(async () => {
    if (pendingPositions.current.size === 0) return;

    const updates = Array.from(pendingPositions.current.values());
    pendingPositions.current.clear();

    try {
      await apiClient.patch('/canvas/positions', { updates });
    } catch (error) {
      console.error('Failed to save positions:', error);
    }
  }, 500);

  const handleOrganize = useCallback(() => {
    const organizedNodes = buildAdaptiveLayout(nodes, edges, true);
    setNodes(organizedNodes);

    for (const node of organizedNodes) {
      const [type, id] = node.id.split('-');
      pendingPositions.current.set(node.id, {
        nodeId: id,
        type,
        position: node.position,
      });
    }
    savePositions();
  }, [edges, nodes, savePositions, setNodes]);

  const handleNodesChange = useCallback(
    (changes: Parameters<typeof onNodesChange>[0]) => {
      onNodesChange(changes);

      if (!hasLoaded) return;

      for (const change of changes) {
        if (change.type === 'position' && change.position && !change.dragging) {
          const node = nodes.find((n) => n.id === change.id);
          if (node) {
            const [type, id] = node.id.split('-');
            pendingPositions.current.set(node.id, {
              nodeId: id,
              type,
              position: change.position,
            });
          }
        }
      }

      if (pendingPositions.current.size > 0) {
        savePositions();
      }
    },
    [hasLoaded, nodes, onNodesChange, savePositions]
  );

  const onConnect = useCallback(
    async (connection: Connection) => {
      setEdges((eds) => addEdge({ ...connection, type: 'default', animated: false }, eds));

      const [sourceType, sourceId] = (connection.source || '').split('-');
      const [targetType, targetId] = (connection.target || '').split('-');

      try {
        await apiClient.post('/canvas/connections', {
          sourceId,
          sourceType,
          targetId,
          targetType,
          relationshipType: 'related-to',
        });
      } catch (error) {
        console.error('Failed to create connection:', error);
      }
    },
    [setEdges]
  );

  if (!hasLoaded && nodes.length === 0) {
    return (
      <div className="flex items-center justify-center h-full">
        <Spinner size="lg" />
      </div>
    );
  }

  return (
    <div className="w-full h-full flex flex-col px-5 pt-4 pb-5 gap-3">
      {/* Dimensional Page Header matching reference image */}
      <div className="flex flex-wrap items-end justify-between gap-3 px-1">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white drop-shadow-sm leading-tight">
            Canvas
          </h1>
          <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">
            Visualize your goals, projects and tasks in one intelligent workspace.
          </p>
        </div>

        {/* Right Toolbar Pills */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={openBrainDump}
            className="canvas-action"
            title="Add goals or tasks with Brain Dump"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            Add
          </button>
          <button
            type="button"
            className="canvas-action"
            onClick={handleOrganize}
            title="Arrange nodes into spatial clusters"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="text-sky-300">
              <path d="M12 2l1.8 5.4L19 9.2l-5.2 1.8L12 16.4l-1.8-5.4L5 9.2l5.2-1.8L12 2z" />
            </svg>
            Organize
          </button>
          <button
            type="button"
            onClick={openAgent}
            className="canvas-action"
            title="Open AI Planning Agent"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-violet-300">
              <polygon points="12 2 2 7 12 12 22 7 12 2" />
              <polyline points="2 17 12 22 22 17" />
              <polyline points="2 12 12 17 22 12" />
            </svg>
            Agent
          </button>
        </div>
      </div>

      {/* Main Interactive Glass Canvas Frame */}
      <div className="flex-1 min-h-0 w-full canvas-surface">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={handleNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          nodeTypes={nodeTypes}
          fitView
          fitViewOptions={{ padding: 0.18, minZoom: 0.42 }}
          minZoom={0.2}
          maxZoom={1.8}
          defaultViewport={{ x: 0, y: 0, zoom: 0.7 }}
          panOnScroll
          selectionOnDrag
          defaultEdgeOptions={{
            type: 'default',
            animated: false,
            style: { stroke: 'rgba(129, 140, 248, 0.72)', strokeWidth: 2.2, opacity: 0.92 },
            markerEnd: { type: 'arrowclosed', color: '#818CF8' },
          }}
          connectionLineStyle={{ stroke: 'var(--color-cyan)', strokeWidth: 2.2, strokeDasharray: '6 5' }}
          proOptions={{ hideAttribution: true }}
          className="bg-transparent"
        >
          <Background
            variant={BackgroundVariant.Dots}
            gap={24}
            size={1.2}
            color="rgba(148, 163, 184, 0.18)"
          />
          <Controls
            showInteractive={false}
          />
          <MiniMap
            position="top-right"
            nodeStrokeWidth={3}
            maskColor="rgba(6, 10, 20, 0.65)"
            nodeColor={(node) => {
              const colorMap: Record<string, string> = {
                goalNode: '#10B981',
                projectNode: '#8B5CF6',
                taskNode: '#38BDF8',
                eventNode: '#F59E0B',
                warningNode: '#F43F5E',
              };
              return colorMap[node.type || ''] || '#64748B';
            }}
          />
          <div className="canvas-legend" aria-label="Canvas node types">
            <span className="canvas-legend__title">Life map</span>
            <span><i className="canvas-legend__dot canvas-legend__dot--goal" />Goals</span>
            <span><i className="canvas-legend__dot canvas-legend__dot--project" />Projects</span>
            <span><i className="canvas-legend__dot canvas-legend__dot--task" />Tasks</span>
            <span><i className="canvas-legend__dot canvas-legend__dot--event" />Events</span>
          </div>
        </ReactFlow>

        {hasLoaded && nodes.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="aero-card p-8 text-center space-y-4 pointer-events-auto max-w-sm">
              <div
                className="w-16 h-16 rounded-2xl flex items-center justify-center mx-auto border border-emerald-300/35"
                style={{
                  background: 'radial-gradient(circle at 30% 30%, rgba(16, 185, 129, 0.35), rgba(56, 189, 248, 0.15))',
                  boxShadow: '0 8px 24px rgba(16, 185, 129, 0.25), inset 0 1px 1px rgba(255, 255, 255, 0.35)',
                }}
              >
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#6EE7B7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 3a6 6 0 0 0-6 6c0 4 6 9 6 9s6-5 6-9a6 6 0 0 0-6-6z" />
                </svg>
              </div>
              <div className="space-y-1.5">
                <h3 className="text-base font-semibold text-white">Your canvas is empty</h3>
                <p className="text-xs text-[var(--color-text-secondary)] leading-relaxed">
                  Use Brain Dump to describe your goals in natural language, extract a YouTube roadmap, or ask the AI Agent to build your plan.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
