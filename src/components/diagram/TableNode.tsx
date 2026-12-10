import React from 'react';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { KeyRound, Link2, Plus, Table2 } from 'lucide-react';
import type { DiagramTableNodeData } from './types';

export const TableNode: React.FC<NodeProps<Node<DiagramTableNodeData>>> = ({
  id,
  data,
  selected,
}) => {
  return (
    <div
      className={`w-[276px] rounded-xl border bg-surface shadow-lg transition-shadow overflow-hidden ${
        selected
          ? 'border-accent ring-2 ring-accent/35'
          : 'border-border hover:border-text-muted'
      }`}
    >
      {/* Üst Renk Şeridi ve Başlık */}
      <div
        className="h-1.5 w-full"
        style={{ backgroundColor: data.color || '#14B8A6' }}
      />
      <div className="px-3 py-2 border-b border-border bg-elevated/50 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Table2 className="w-3.5 h-3.5 text-accent shrink-0" />
          <span className="font-mono text-xs font-semibold text-text-primary truncate">
            {data.tableName}
          </span>
          {data.isNew && (
            <span className="px-1.5 py-0.5 rounded bg-accent/20 text-accent text-[9px] font-bold uppercase tracking-wide shrink-0">
              YENİ
            </span>
          )}
        </div>

        {data.onQuickAddColumn && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              data.onQuickAddColumn?.(id);
            }}
            title="Kolon Ekle"
            className="p-1 rounded text-text-muted hover:text-accent hover:bg-surface nodrag"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Kolon Listesi */}
      <div className="divide-y divide-border/50">
        {data.columns.map((col) => (
          <div
            key={col.id}
            className="group relative h-7 px-3 flex items-center justify-between gap-2 text-[11px] hover:bg-elevated/40"
          >
            <Handle
              type="target"
              position={Position.Left}
              id={`target:${col.name}`}
              className="!w-2.5 !h-2.5 !bg-fk-cyan !border-2 !border-surface opacity-0 group-hover:opacity-100 transition-opacity"
              style={{ left: -5 }}
            />

            <div className="flex items-center gap-1.5 min-w-0">
              {col.isPrimaryKey ? (
                <KeyRound className="w-3 h-3 text-pk-gold shrink-0" />
              ) : col.isForeignKey ? (
                <Link2 className="w-3 h-3 text-fk-cyan shrink-0" />
              ) : (
                <span className="w-3 shrink-0" />
              )}
              <span
                className={`font-mono truncate ${
                  col.isNew ? 'text-accent font-semibold' : 'text-text-primary'
                }`}
              >
                {col.name}
              </span>
              {!col.nullable && !col.isPrimaryKey && (
                <span className="text-[9px] font-mono text-text-muted">NN</span>
              )}
            </div>

            <span className="font-mono text-[10px] text-text-muted shrink-0">
              {col.dataType}
            </span>

            <Handle
              type="source"
              position={Position.Right}
              id={`source:${col.name}`}
              className="!w-2.5 !h-2.5 !bg-accent !border-2 !border-surface opacity-0 group-hover:opacity-100 transition-opacity"
              style={{ right: -5 }}
            />
          </div>
        ))}
      </div>
    </div>
  );
};
