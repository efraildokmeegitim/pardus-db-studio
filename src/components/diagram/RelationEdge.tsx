import React from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  getSmoothStepPath,
  type Edge,
  type EdgeProps,
} from '@xyflow/react';
import type { DiagramRelationEdgeData } from './types';

export const RelationEdge: React.FC<EdgeProps<Edge<DiagramRelationEdgeData>>> = ({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  selected,
}) => {
  const [edgePath, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: 10,
  });

  const isNew = Boolean(data?.isNew);
  const strokeColor = selected
    ? '#F59E0B'
    : isNew
      ? '#14B8A6'
      : '#38BDF8';

  const relBadge = data?.relationType ?? '1:N';

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        style={{
          stroke: strokeColor,
          strokeWidth: selected ? 2.4 : 1.75,
          strokeDasharray: isNew ? '5 3' : undefined,
        }}
      />
      <EdgeLabelRenderer>
        <div
          style={{
            position: 'absolute',
            transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
            pointerEvents: 'all',
          }}
          className={`px-1.5 py-0.5 rounded border text-[10px] font-mono font-semibold shadow-sm ${
            isNew
              ? 'bg-accent/20 border-accent text-accent'
              : 'bg-surface border-border text-fk-cyan'
          }`}
          title={
            data
              ? `${data.sourceTable}.${data.sourceColumn} → ${data.targetTable}.${data.targetColumn} (ON DELETE ${data.onDelete})`
              : undefined
          }
        >
          {relBadge}
        </div>
      </EdgeLabelRenderer>
    </>
  );
};
