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
        : 'var(--color-text-muted)',
      strokeWidth: edge.data?.relationshipType === 'blocks' ? 2.5 : 2,
      opacity: 0.9,
    },
    markerEnd: { type: 'arrowclosed', color: edge.data?.relationshipType === 'blocks' ? 'var(--color-danger)' : 'var(--color-text-muted)' },
  }));
}

export function CanvasView() {
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [hasLoaded, setHasLoaded] = useState(false);
  const pendingPositions = useRef<Map<string, { nodeId: string; type: string; position: { x: number; y: number } }>>(new Map());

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
    <div className="w-full h-full canvas-surface">
      <div className="canvas-actions">
        <button type="button" className="canvas-action" onClick={handleOrganize} title="Arrange nodes into spatial clusters">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 7h5M15 7h5M9 7l3 0M12 7v5M7 17h10M12 12v5" />
            <circle cx="4" cy="7" r="2" /><circle cx="20" cy="7" r="2" /><circle cx="12" cy="17" r="2" />
          </svg>
          Organize
        </button>
      </div>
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
          style: { stroke: 'var(--color-text-muted)', strokeWidth: 2, opacity: 0.9 },
          markerEnd: { type: 'arrowclosed', color: 'var(--color-text-muted)' },
        }}
        connectionLineStyle={{ stroke: 'var(--color-accent)', strokeWidth: 2, strokeDasharray: '6 5' }}
        proOptions={{ hideAttribution: true }}
        className="bg-[var(--color-bg-primary)]"
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={22}
          size={1}
          color="var(--color-border-muted)"
        />
        <Controls
          showInteractive={false}
          className="!bg-[var(--color-bg-surface)] !border-[var(--color-border-default)]"
        />
        <MiniMap
          nodeStrokeWidth={3}
          nodeColor={(node) => {
            const colorMap: Record<string, string> = {
              goalNode: 'var(--color-node-goal)',
              taskNode: 'var(--color-node-task)',
              projectNode: 'var(--color-node-project)',
              eventNode: 'var(--color-node-event)',
              warningNode: 'var(--color-node-warning)',
            };
            return colorMap[node.type || ''] || '#666';
          }}
          className="!bg-[var(--color-bg-surface)]"
        />
        <div className="canvas-legend" aria-label="Canvas node types">
          <span className="canvas-legend__title">Life map</span>
          <span><i className="canvas-legend__dot canvas-legend__dot--goal" />Goals</span>
          <span><i className="canvas-legend__dot canvas-legend__dot--task" />Tasks</span>
          <span><i className="canvas-legend__dot canvas-legend__dot--project" />Projects</span>
          <span><i className="canvas-legend__dot canvas-legend__dot--event" />Events</span>
        </div>
      </ReactFlow>

      {hasLoaded && nodes.length === 0 && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="text-center space-y-3 pointer-events-auto">
            <div className="w-16 h-16 rounded-full bg-[var(--color-bg-elevated)] flex items-center justify-center mx-auto shadow-[var(--shadow-md)]">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--color-text-muted)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 3a6 6 0 0 0-6 6c0 4 6 9 6 9s6-5 6-9a6 6 0 0 0-6-6z" />
              </svg>
            </div>
            <h3 className="text-base font-medium text-[var(--color-text-primary)]">Your canvas is empty</h3>
            <p className="text-sm text-[var(--color-text-muted)] max-w-xs">
              Use Brain Dump to describe your goals in natural language, or create nodes manually.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
