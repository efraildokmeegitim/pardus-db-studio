import React from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { useT } from '../../i18n';
import type { DiagramColumn, DiagramTableNodeData } from './types';

const TABLE_COLORS = [
  '#14B8A6',
  '#38BDF8',
  '#F59E0B',
  '#8B5CF6',
  '#EC4899',
  '#10B981',
];

const COMMON_TYPES = [
  'INTEGER',
  'BIGINT',
  'TEXT',
  'VARCHAR(255)',
  'BOOLEAN',
  'REAL',
  'NUMERIC(10,2)',
  'TIMESTAMP',
  'UUID',
  'JSONB',
];

interface TableInspectorProps {
  nodeId: string;
  data: DiagramTableNodeData;
  onUpdateTable: (nodeId: string, updater: (prev: DiagramTableNodeData) => DiagramTableNodeData) => void;
  onDeleteNewTable: (nodeId: string) => void;
  onClose: () => void;
}

export const TableInspector: React.FC<TableInspectorProps> = ({
  nodeId,
  data,
  onUpdateTable,
  onDeleteNewTable,
  onClose,
}) => {
  const t = useT();

  const updateColumn = (colId: string, patch: Partial<DiagramColumn>) => {
    onUpdateTable(nodeId, (prev) => ({
      ...prev,
      columns: prev.columns.map((c) => (c.id === colId ? { ...c, ...patch } : c)),
    }));
  };

  const addColumn = () => {
    const idx = data.columns.length + 1;
    const newCol: DiagramColumn = {
      id: `col-${crypto.randomUUID()}`,
      name: `kolon_${idx}`,
      dataType: 'TEXT',
      nullable: true,
      defaultValue: null,
      isPrimaryKey: false,
      isForeignKey: false,
      isUnique: false,
      isAutoIncrement: false,
      isNew: true,
    };
    onUpdateTable(nodeId, (prev) => ({
      ...prev,
      columns: [...prev.columns, newCol],
    }));
  };

  const removeColumn = (colId: string) => {
    onUpdateTable(nodeId, (prev) => ({
      ...prev,
      columns: prev.columns.filter((c) => c.id !== colId),
    }));
  };

  return (
    <aside className="w-80 shrink-0 border-l border-border bg-surface flex flex-col min-h-0">
      <div className="h-10 px-3 border-b border-border flex items-center justify-between">
        <span className="text-xs font-semibold text-text-primary">
          {t('diagram.inspectorTitle')}
        </span>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded text-text-muted hover:text-text-primary hover:bg-elevated"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-4 text-xs">
        {/* Tablo Adı */}
        <div>
          <label className="block mb-1 text-text-secondary font-medium">
            {t('diagram.tableName')}
          </label>
          <input
            type="text"
            value={data.tableName}
            disabled={!data.isNew}
            onChange={(e) =>
              onUpdateTable(nodeId, (prev) => ({ ...prev, tableName: e.target.value }))
            }
            className="w-full rounded-md border border-border bg-canvas px-2.5 py-1.5 font-mono text-text-primary disabled:opacity-60 focus:outline-none focus:border-accent"
          />
        </div>

        {/* Renk Seçici */}
        <div>
          <label className="block mb-1.5 text-text-secondary font-medium">
            {t('diagram.tableColor')}
          </label>
          <div className="flex items-center gap-2">
            {TABLE_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                onClick={() => onUpdateTable(nodeId, (prev) => ({ ...prev, color }))}
                className={`w-5 h-5 rounded-full border-2 transition-transform ${
                  data.color === color ? 'border-text-primary scale-110' : 'border-transparent'
                }`}
                style={{ backgroundColor: color }}
              />
            ))}
          </div>
        </div>

        {/* Kolonlar */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-text-secondary uppercase tracking-wider text-[11px]">
              {t('sidebar.columns')}
            </span>
            <button
              type="button"
              onClick={addColumn}
              className="inline-flex items-center gap-1 text-accent hover:text-accent-hover font-medium"
            >
              <Plus className="w-3.5 h-3.5" />
              {t('diagram.addColumn')}
            </button>
          </div>

          <div className="space-y-2">
            {data.columns.map((col) => {
              const editableCol = data.isNew || Boolean(col.isNew);
              return (
                <div
                  key={col.id}
                  className="rounded-lg border border-border bg-canvas/60 p-2.5 space-y-2"
                >
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={col.name}
                      disabled={!editableCol}
                      onChange={(e) => updateColumn(col.id, { name: e.target.value })}
                      className="flex-1 min-w-0 rounded border border-border bg-surface px-2 py-1 font-mono text-text-primary disabled:opacity-60 focus:outline-none focus:border-accent"
                    />
                    {editableCol && (
                      <button
                        type="button"
                        onClick={() => removeColumn(col.id)}
                        className="p-1 rounded text-text-muted hover:text-danger hover:bg-surface"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      value={COMMON_TYPES.includes(col.dataType) ? col.dataType : '__custom__'}
                      disabled={!editableCol}
                      onChange={(e) => {
                        if (e.target.value !== '__custom__') {
                          updateColumn(col.id, { dataType: e.target.value });
                        }
                      }}
                      className="rounded border border-border bg-surface px-1.5 py-1 font-mono text-[11px] text-text-primary disabled:opacity-60"
                    >
                      {COMMON_TYPES.map((tp) => (
                        <option key={tp} value={tp}>
                          {tp}
                        </option>
                      ))}
                      {!COMMON_TYPES.includes(col.dataType) && (
                        <option value="__custom__">{col.dataType}</option>
                      )}
                    </select>

                    <input
                      type="text"
                      value={col.defaultValue ?? ''}
                      disabled={!editableCol}
                      placeholder="DEFAULT"
                      onChange={(e) =>
                        updateColumn(col.id, {
                          defaultValue: e.target.value ? e.target.value : null,
                        })
                      }
                      className="rounded border border-border bg-surface px-2 py-1 font-mono text-[11px] text-text-primary placeholder:text-text-muted disabled:opacity-60"
                    />
                  </div>

                  <div className="flex items-center gap-3 text-[11px] text-text-secondary">
                    <label className="inline-flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={col.isPrimaryKey}
                        disabled={!editableCol}
                        onChange={(e) =>
                          updateColumn(col.id, {
                            isPrimaryKey: e.target.checked,
                            nullable: e.target.checked ? false : col.nullable,
                          })
                        }
                      />
                      PK
                    </label>
                    <label className="inline-flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={!col.nullable}
                        disabled={!editableCol || col.isPrimaryKey}
                        onChange={(e) => updateColumn(col.id, { nullable: !e.target.checked })}
                      />
                      NOT NULL
                    </label>
                    <label className="inline-flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={col.isUnique}
                        disabled={!editableCol || col.isPrimaryKey}
                        onChange={(e) => updateColumn(col.id, { isUnique: e.target.checked })}
                      />
                      UNIQUE
                    </label>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {data.isNew && (
          <button
            type="button"
            onClick={() => onDeleteNewTable(nodeId)}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md border border-danger/40 bg-danger/10 hover:bg-danger/20 text-danger font-medium"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {t('diagram.deleteDraftTable')}
          </button>
        )}
      </div>
    </aside>
  );
};
