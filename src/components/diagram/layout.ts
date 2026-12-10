import dagre from '@dagrejs/dagre';
import type { Edge, Node } from '@xyflow/react';
import type { DiagramRelationEdgeData, DiagramTableNodeData } from './types';

const NODE_WIDTH = 276;
const HEADER_HEIGHT = 44;
const ROW_HEIGHT = 28;
const FOOTER_HEIGHT = 16;

export function estimateNodeHeight(colCount: number): number {
  return HEADER_HEIGHT + Math.max(1, colCount) * ROW_HEIGHT + FOOTER_HEIGHT;
}

export function applyDagreLayout(
  nodes: Node<DiagramTableNodeData>[],
  edges: Edge<DiagramRelationEdgeData>[],
  direction: 'LR' | 'TB' = 'LR',
): Node<DiagramTableNodeData>[] {
  const graph = new dagre.graphlib.Graph();
  graph.setDefaultEdgeLabel(() => ({}));
  graph.setGraph({
    rankdir: direction,
    nodesep: 64,
    ranksep: 110,
    marginx: 40,
    marginy: 40,
  });

  for (const node of nodes) {
    const height = estimateNodeHeight(node.data.columns.length);
    graph.setNode(node.id, { width: NODE_WIDTH, height });
  }

  for (const edge of edges) {
    if (graph.hasNode(edge.source) && graph.hasNode(edge.target)) {
      graph.setEdge(edge.source, edge.target);
    }
  }

  dagre.layout(graph);

  return nodes.map((node) => {
    const pos = graph.node(node.id);
    if (!pos) return node;
    const height = estimateNodeHeight(node.data.columns.length);
    return {
      ...node,
      position: {
        x: Math.round(pos.x - NODE_WIDTH / 2),
        y: Math.round(pos.y - height / 2),
      },
    };
  });
}
