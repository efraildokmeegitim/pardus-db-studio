import React, { useMemo, useRef, useState } from 'react';
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
} from '@tanstack/react-table';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ArrowDown, ArrowUp, ArrowUpDown, CheckSquare, FileEdit, Maximize2, Square } from 'lucide-react';
import type { QueryColumn } from '../../types/database';
import { useT } from '../../i18n';
import { CellDetailModal } from './CellDetailModal';

interface DataGridProps {
  columns: QueryColumn[];
  rows: Record<string, unknown>[];
  editable?: boolean;
  primaryKeyColumn?: string;
  orderBy?: string;
  orderDir?: 'ASC' | 'DESC';
  onSort?: (colName: string) => void;
  onUpdateCell?: (pkValue: unknown, columnName: string, newValue: unknown) => Promise<void>;
  selectedPkValues?: Set<unknown>;
  onToggleSelectRow?: (pkValue: unknown) => void;
  onEditRowInForm?: (row: Record<string, unknown>) => void;
}

function formatDisplayValue(val: unknown): string {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'object') return JSON.stringify(val);
  return String(val);
}

export const DataGrid: React.FC<DataGridProps> = ({
  columns,
  rows,
  editable = false,
  primaryKeyColumn,
  orderBy,
  orderDir,
  onSort,
  onUpdateCell,
  selectedPkValues,
  onToggleSelectRow,
  onEditRowInForm,
}) => {
  const t = useT();
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [editingCell, setEditingCell] = useState<{
    rowIndex: number;
    colName: string;
    draft: string;
  } | null>(null);
  const [savingCell, setSavingCell] = useState(false);
  const [inspectCell, setInspectCell] = useState<{
    rowIndex: number;
    colName: string;
    value: unknown;
  } | null>(null);

  const canMutate = Boolean(editable && primaryKeyColumn && onUpdateCell);

  const tableColumns = useMemo<ColumnDef<Record<string, unknown>>[]>(() => {
    const defs: ColumnDef<Record<string, unknown>>[] = [];

    if (canMutate && primaryKeyColumn && onToggleSelectRow) {
      defs.push({
        id: '__select__',
        header: () => <span className="text-[10px] text-text-muted">#</span>,
        cell: ({ row }) => {
          const pkVal = row.original[primaryKeyColumn];
          const isSelected = selectedPkValues?.has(pkVal) ?? false;
          return (
            <div className="flex items-center justify-center gap-1">
              <button
                type="button"
                onClick={() => onToggleSelectRow(pkVal)}
                className="p-0.5 text-text-muted hover:text-accent"
              >
                {isSelected ? (
                  <CheckSquare className="w-3.5 h-3.5 text-accent" />
                ) : (
                  <Square className="w-3.5 h-3.5" />
                )}
              </button>
              {onEditRowInForm && (
                <button
                  type="button"
                  title={t('form.editTitle')}
                  onClick={() => onEditRowInForm(row.original)}
                  className="p-0.5 text-text-muted hover:text-pk-gold"
                >
                  <FileEdit className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          );
        },
        size: onEditRowInForm ? 56 : 36,
      });
    }

    for (const col of columns) {
      defs.push({
        id: col.name,
        accessorFn: (row) => row[col.name],
        header: () => {
          const isSorted = orderBy === col.name;
          return (
            <button
              type="button"
              onClick={() => onSort?.(col.name)}
              disabled={!onSort}
              className="w-full flex items-center justify-between gap-1.5 text-left font-mono text-[11px] font-semibold text-text-secondary hover:text-text-primary disabled:cursor-default"
            >
              <span className="truncate">{col.name}</span>
              {onSort && (
                <span className="shrink-0 text-text-muted">
                  {isSorted ? (
                    orderDir === 'DESC' ? (
                      <ArrowDown className="w-3 h-3 text-accent" />
                    ) : (
                      <ArrowUp className="w-3 h-3 text-accent" />
                    )
                  ) : (
                    <ArrowUpDown className="w-3 h-3 opacity-40" />
                  )}
                </span>
              )}
            </button>
          );
        },
        size: 170,
      });
    }

    return defs;
  }, [
    columns,
    canMutate,
    primaryKeyColumn,
    selectedPkValues,
    onToggleSelectRow,
    onEditRowInForm,
    orderBy,
    orderDir,
    onSort,
    t,
  ]);

  const table = useReactTable({
    data: rows,
    columns: tableColumns,
    getCoreRowModel: getCoreRowModel(),
  });

  const { rows: tableRows } = table.getRowModel();

  const rowVirtualizer = useVirtualizer({
    count: tableRows.length,
    getScrollElement: () => scrollContainerRef.current,
    estimateSize: () => 32,
    overscan: 12,
  });

  const virtualItems = rowVirtualizer.getVirtualItems();
  const totalHeight = rowVirtualizer.getTotalSize();

  const commitEdit = async (rowIndex: number, colName: string) => {
    if (!editingCell || !primaryKeyColumn || !onUpdateCell || savingCell) return;
    const originalRow = rows[rowIndex];
    if (!originalRow) return;
    const pkVal = originalRow[primaryKeyColumn];
    const nextVal: unknown = editingCell.draft === 'NULL' ? null : editingCell.draft;

    setSavingCell(true);
    try {
      await onUpdateCell(pkVal, colName, nextVal);
      setEditingCell(null);
    } finally {
      setSavingCell(false);
    }
  };

  if (columns.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center text-xs text-text-muted p-6">
        {t('tableView.noRows')}
      </div>
    );
  }

  return (
    <div ref={scrollContainerRef} className="flex-1 overflow-auto bg-canvas relative">
      <table className="w-max min-w-full border-collapse text-xs">
        <thead className="sticky top-0 z-10 bg-surface border-b border-border shadow-sm">
          {table.getHeaderGroups().map((headerGroup) => (
            <tr key={headerGroup.id}>
              {headerGroup.headers.map((header) => (
                <th
                  key={header.id}
                  style={{ width: header.getSize(), minWidth: header.id === '__select__' ? 36 : 120 }}
                  className="px-3 py-2 border-r border-border/60 last:border-r-0 select-none"
                >
                  {header.isPlaceholder
                    ? null
                    : flexRender(header.column.columnDef.header, header.getContext())}
                </th>
              ))}
            </tr>
          ))}
        </thead>

        <tbody>
          {virtualItems.length === 0 ? (
            <tr>
              <td colSpan={tableColumns.length} className="py-8 text-center text-text-muted">
                {t('tableView.noRows')}
              </td>
            </tr>
          ) : (
            <>
              {virtualItems[0] && virtualItems[0].start > 0 && (
                <tr>
                  <td colSpan={tableColumns.length} style={{ height: virtualItems[0].start }} />
                </tr>
              )}

              {virtualItems.map((virtualRow) => {
                const row = tableRows[virtualRow.index];
                if (!row) return null;
                const pkVal = primaryKeyColumn ? row.original[primaryKeyColumn] : undefined;
                const isSelected =
                  primaryKeyColumn && selectedPkValues ? selectedPkValues.has(pkVal) : false;

                return (
                  <tr
                    key={row.id}
                    style={{ height: 32 }}
                    className={`border-b border-border/50 transition-colors ${
                      isSelected ? 'bg-accent/10' : 'hover:bg-elevated/50'
                    }`}
                  >
                    {row.getVisibleCells().map((cell) => {
                      const colId = cell.column.id;
                      if (colId === '__select__') {
                        return (
                          <td
                            key={cell.id}
                            className="px-2.5 border-r border-border/40 text-center"
                          >
                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                          </td>
                        );
                      }

                      const rawVal = row.original[colId];
                      const isEditing =
                        editingCell?.rowIndex === virtualRow.index &&
                        editingCell?.colName === colId;
                      const isNumeric = typeof rawVal === 'number';
                      const isNull = rawVal === null || rawVal === undefined;

                      return (
                        <td
                          key={cell.id}
                          onDoubleClick={() => {
                            if (!canMutate || colId === primaryKeyColumn) return;
                            setEditingCell({
                              rowIndex: virtualRow.index,
                              colName: colId,
                              draft: isNull ? '' : formatDisplayValue(rawVal),
                            });
                          }}
                          className={`group/cell relative px-3 border-r border-border/40 last:border-r-0 max-w-[320px] truncate font-mono ${
                            isNumeric ? 'tabular-nums text-fk-cyan' : 'text-text-primary'
                          } ${canMutate && colId !== primaryKeyColumn ? 'cursor-text' : ''}`}
                        >
                          {isEditing ? (
                            <input
                              autoFocus
                              type="text"
                              value={editingCell.draft}
                              disabled={savingCell}
                              onChange={(e) =>
                                setEditingCell({ ...editingCell, draft: e.target.value })
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  void commitEdit(virtualRow.index, colId);
                                } else if (e.key === 'Escape') {
                                  setEditingCell(null);
                                }
                              }}
                              onBlur={() => setEditingCell(null)}
                              className="w-full bg-surface border border-accent rounded px-1.5 py-0.5 text-xs text-text-primary focus:outline-none"
                            />
                          ) : (
                            <div className="flex items-center justify-between gap-1.5">
                              {isNull ? (
                                <span className="italic text-[11px] text-text-muted px-1.5 py-0.5 rounded bg-elevated/70">
                                  NULL
                                </span>
                              ) : (
                                <span className="truncate" title={formatDisplayValue(rawVal)}>
                                  {formatDisplayValue(rawVal)}
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setInspectCell({
                                    rowIndex: virtualRow.index,
                                    colName: colId,
                                    value: rawVal,
                                  });
                                }}
                                title={t('tableView.inspectCell')}
                                className="opacity-0 group-hover/cell:opacity-100 p-0.5 rounded text-text-muted hover:text-accent hover:bg-surface shrink-0 transition-opacity"
                              >
                                <Maximize2 className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}

              {virtualItems.length > 0 && (
                <tr>
                  <td
                    colSpan={tableColumns.length}
                    style={{
                      height: Math.max(
                        0,
                        totalHeight - (virtualItems[virtualItems.length - 1]?.end ?? 0),
                      ),
                    }}
                  />
                </tr>
              )}
            </>
          )}
        </tbody>
      </table>

      {inspectCell && (
        <CellDetailModal
          open={Boolean(inspectCell)}
          columnName={inspectCell.colName}
          value={inspectCell.value}
          editable={Boolean(canMutate && inspectCell.colName !== primaryKeyColumn)}
          onSave={
            canMutate && primaryKeyColumn && onUpdateCell
              ? async (newVal) => {
                  const rowObj = rows[inspectCell.rowIndex];
                  if (!rowObj) return;
                  await onUpdateCell(rowObj[primaryKeyColumn], inspectCell.colName, newVal);
                }
              : undefined
          }
          onClose={() => setInspectCell(null)}
        />
      )}
    </div>
  );
};
