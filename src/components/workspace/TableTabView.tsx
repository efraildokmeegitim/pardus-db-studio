import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Download,
  FileUp,
  KeyRound,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Table2,
  Trash2,
} from 'lucide-react';
import { useT } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';
import type { TableRowsResult } from '../../types/database';
import {
  downloadBinaryFile,
  exportTablesToExcelBytes,
} from '../../utils/excelUtils';
import {
  downloadBlob,
  exportToCsv,
  exportToJson,
  exportToSqlInsert,
} from '../../utils/exportData';
import { generateMockRows } from '../../utils/mockDataGenerator';
import { ColumnStatsBar } from '../datagrid/ColumnStatsBar';
import { DataGrid } from '../datagrid/DataGrid';
import { ImportDataModal } from '../datagrid/ImportDataModal';
import { SmartRecordFormModal } from '../datagrid/SmartRecordFormModal';

interface TableTabViewProps {
  connectionId: string;
  schema: string;
  table: string;
}

export const TableTabView: React.FC<TableTabViewProps> = ({ connectionId, schema, table }) => {
  const t = useT();
  const { connections, columnsByTable, foreignKeysBySchema, pushToast } = useAppStore();
  const driver = connections.find((c) => c.id === connectionId)?.driver ?? 'sqlite';

  const [subTab, setSubTab] = useState<'data' | 'structure'>('data');
  const [showStats, setShowStats] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [generatingMock, setGeneratingMock] = useState(false);
  const [rowsResult, setRowsResult] = useState<TableRowsResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [limit, setLimit] = useState(500);
  const [offset, setOffset] = useState(0);
  const [orderBy, setOrderBy] = useState<string | undefined>(undefined);
  const [orderDir, setOrderDir] = useState<'ASC' | 'DESC'>('ASC');
  const [filterText, setFilterText] = useState('');
  const [selectedPkValues, setSelectedPkValues] = useState<Set<unknown>>(new Set());

  const [formState, setFormState] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    initialValues?: Record<string, unknown>;
  }>({ open: false, mode: 'create' });

  const columns = columnsByTable[`${schema}.${table}`] ?? [];
  const fks = (foreignKeysBySchema[schema] ?? []).filter((fk) => fk.sourceTable === table);
  const pkCol = columns.find((c) => c.isPrimaryKey)?.name;

  const loadRows = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await window.pardusDb.db.fetchTableRows(connectionId, schema, table, {
        limit,
        offset,
        orderBy,
        orderDir,
        filterText,
      });
      setRowsResult(res);
      setSelectedPkValues(new Set());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [connectionId, schema, table, limit, offset, orderBy, orderDir, filterText]);

  useEffect(() => {
    void loadRows();
  }, [loadRows]);

  const handleSort = (colName: string) => {
    if (orderBy === colName) {
      setOrderDir((d) => (d === 'ASC' ? 'DESC' : 'ASC'));
    } else {
      setOrderBy(colName);
      setOrderDir('ASC');
    }
    setOffset(0);
  };

  const handleUpdateCell = async (pkValue: unknown, columnName: string, newValue: unknown) => {
    if (!pkCol) return;
    await window.pardusDb.db.updateCell(
      connectionId,
      schema,
      table,
      pkCol,
      pkValue,
      columnName,
      newValue,
    );
    await loadRows();
    pushToast('success', t('tableView.cellUpdated'));
  };

  const handleToggleSelectRow = (pkValue: unknown) => {
    setSelectedPkValues((prev) => {
      const next = new Set(prev);
      if (next.has(pkValue)) {
        next.delete(pkValue);
      } else {
        next.add(pkValue);
      }
      return next;
    });
  };

  const handleDeleteSelected = async () => {
    if (!pkCol || selectedPkValues.size === 0) return;
    await window.pardusDb.db.deleteRows(
      connectionId,
      schema,
      table,
      pkCol,
      Array.from(selectedPkValues),
    );
    await loadRows();
    pushToast('success', t('tableView.rowsDeleted'));
  };

  const handleFormSubmit = async (values: Record<string, unknown>) => {
    if (formState.mode === 'create') {
      await window.pardusDb.db.insertRow(connectionId, schema, table, values);
      await loadRows();
      pushToast('success', t('tableView.rowInserted'));
      return;
    }
    if (!pkCol || !formState.initialValues) return;
    const pkVal = formState.initialValues[pkCol];
    for (const [colName, val] of Object.entries(values)) {
      if (colName === pkCol) continue;
      if (formState.initialValues[colName] !== val) {
        await window.pardusDb.db.updateCell(connectionId, schema, table, pkCol, pkVal, colName, val);
      }
    }
    await loadRows();
    pushToast('success', t('tableView.cellUpdated'));
  };

  const handleGenerateMockData = async () => {
    setGeneratingMock(true);
    try {
      const fkPools: Record<string, unknown[]> = {};
      for (const col of columns) {
        if (col.isForeignKey && col.references) {
          const res = await window.pardusDb.db.fetchTableRows(
            connectionId,
            col.references.targetSchema || schema,
            col.references.targetTable,
            { limit: 100, offset: 0 },
          );
          fkPools[col.name] = res.rows
            .map((r) => r[col.references!.targetColumn])
            .filter((v) => v !== undefined && v !== null);
        }
      }

      const mockRows = generateMockRows(columns, 10, fkPools);
      for (const row of mockRows) {
        await window.pardusDb.db.insertRow(connectionId, schema, table, row);
      }
      await loadRows();
      pushToast('success', t('tableView.mockGenerated', { count: mockRows.length }));
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    } finally {
      setGeneratingMock(false);
    }
  };

  const totalCount = rowsResult?.totalCount ?? 0;
  const rangeStart = totalCount === 0 ? 0 : offset + 1;
  const rangeEnd = Math.min(offset + limit, totalCount);

  return (
    <main className="flex-1 flex flex-col min-h-0 bg-canvas">
      {/* Üst Sekme ve Bilgi Çubuğu */}
      <div className="h-10 px-4 border-b border-border bg-surface flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs">
            <Table2 className="w-4 h-4 text-accent" />
            <span className="font-mono text-text-muted">{schema}.</span>
            <span className="font-semibold text-text-primary">{table}</span>
          </div>

          <div className="h-4 w-px bg-border" />

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setSubTab('data')}
              className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                subTab === 'data'
                  ? 'bg-accent/15 text-accent'
                  : 'text-text-secondary hover:text-text-primary hover:bg-elevated'
              }`}
            >
              {t('tableView.dataTab')}
            </button>
            <button
              type="button"
              onClick={() => setSubTab('structure')}
              className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                subTab === 'structure'
                  ? 'bg-accent/15 text-accent'
                  : 'text-text-secondary hover:text-text-primary hover:bg-elevated'
              }`}
            >
              {t('tableView.structureTab')}
            </button>
          </div>
        </div>

        <span className="text-[11px] text-text-muted hidden md:inline">
          {pkCol ? t('tableView.inlineEditHint') : t('tableView.pkRequiredHint')}
        </span>
      </div>

      {subTab === 'data' ? (
        <div className="flex-1 flex flex-col min-h-0">
          {/* Veri Araç Çubuğu */}
          <div className="px-3 py-2 border-b border-border bg-surface/60 flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs">
            <div className="flex items-center gap-2">
              <div className="relative flex items-center">
                <Search className="w-3.5 h-3.5 text-text-muted absolute left-2.5 pointer-events-none" />
                <input
                  type="text"
                  value={filterText}
                  onChange={(e) => {
                    setFilterText(e.target.value);
                    setOffset(0);
                  }}
                  placeholder={t('tableView.filterPlaceholder')}
                  className="bg-canvas border border-border rounded-md pl-8 pr-2.5 py-1 text-xs text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent w-52"
                />
              </div>

              <button
                type="button"
                onClick={() => void loadRows()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-border bg-elevated hover:bg-canvas text-text-primary"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                {t('common.refresh')}
              </button>

              <button
                type="button"
                onClick={() => setShowStats((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-xs ${
                  showStats
                    ? 'bg-accent/15 border-accent/40 text-accent'
                    : 'border-border bg-elevated hover:bg-canvas text-text-primary'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                {t('stats.toggle')}
              </button>

              <button
                type="button"
                onClick={() => setFormState({ open: true, mode: 'create' })}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-accent/15 hover:bg-accent/25 border border-accent/30 text-accent font-medium"
              >
                <Plus className="w-3.5 h-3.5" />
                {t('tableView.addRow')}
              </button>

              <button
                type="button"
                onClick={() => setImportOpen(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-border bg-elevated hover:bg-canvas text-text-primary"
              >
                <FileUp className="w-3.5 h-3.5 text-fk-cyan" />
                {t('importModal.button')}
              </button>

              <button
                type="button"
                disabled={generatingMock}
                onClick={() => void handleGenerateMockData()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-border bg-elevated hover:bg-canvas text-text-primary disabled:opacity-50"
              >
                <Sparkles className={`w-3.5 h-3.5 text-pk-gold ${generatingMock ? 'animate-spin' : ''}`} />
                {t('tableView.generateMock')}
              </button>

              {pkCol && selectedPkValues.size > 0 && (
                <button
                  type="button"
                  onClick={() => void handleDeleteSelected()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-danger/15 hover:bg-danger/25 border border-danger/30 text-danger font-medium"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {t('tableView.deleteSelected', { count: selectedPkValues.size })}
                </button>
              )}

              {rowsResult && rowsResult.rows.length > 0 && (
                <div className="flex items-center gap-1 ml-1">
                  <button
                    type="button"
                    onClick={() =>
                      downloadBlob(
                        `${table}.csv`,
                        exportToCsv(rowsResult.columns, rowsResult.rows),
                        'text/csv;charset=utf-8',
                      )
                    }
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-border bg-elevated hover:bg-canvas text-[11px] text-text-secondary hover:text-text-primary"
                  >
                    <Download className="w-3 h-3" />
                    {t('export.csv')}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadBlob(
                        `${table}.json`,
                        exportToJson(rowsResult.rows),
                        'application/json;charset=utf-8',
                      )
                    }
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-border bg-elevated hover:bg-canvas text-[11px] text-text-secondary hover:text-text-primary"
                  >
                    <Download className="w-3 h-3" />
                    {t('export.json')}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadBlob(
                        `${table}.sql`,
                        exportToSqlInsert(
                          driver,
                          schema,
                          table,
                          rowsResult.columns,
                          rowsResult.rows,
                        ),
                        'text/sql;charset=utf-8',
                      )
                    }
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-border bg-elevated hover:bg-canvas text-[11px] text-text-secondary hover:text-text-primary"
                  >
                    <Download className="w-3 h-3" />
                    {t('export.sql')}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadBinaryFile(
                        `${table}.xlsx`,
                        exportTablesToExcelBytes([
                          {
                            name: table,
                            columns: rowsResult.columns.map((c) => c.name),
                            rows: rowsResult.rows,
                          },
                        ]),
                      )
                    }
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-border bg-elevated hover:bg-canvas text-[11px] text-success hover:text-text-primary"
                  >
                    <Download className="w-3 h-3" />
                    Excel
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 text-text-secondary tabular-nums font-mono text-[11px]">
              {rowsResult && (
                <span>
                  {t('tableView.showingRange', {
                    start: rangeStart,
                    end: rangeEnd,
                    total: totalCount,
                  })}
                </span>
              )}

              <select
                value={limit}
                onChange={(e) => {
                  setLimit(Number(e.target.value));
                  setOffset(0);
                }}
                className="bg-canvas border border-border rounded px-1.5 py-1 text-[11px] text-text-primary"
              >
                <option value={100}>100</option>
                <option value={500}>500</option>
                <option value={1000}>1000</option>
              </select>

              <button
                type="button"
                disabled={offset === 0 || loading}
                onClick={() => setOffset(Math.max(0, offset - limit))}
                title={t('tableView.prevPage')}
                className="p-1 rounded border border-border bg-elevated hover:bg-canvas disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={offset + limit >= totalCount || loading}
                onClick={() => setOffset(offset + limit)}
                title={t('tableView.nextPage')}
                className="p-1 rounded border border-border bg-elevated hover:bg-canvas disabled:opacity-40"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {showStats && rowsResult && (
            <ColumnStatsBar columns={rowsResult.columns} rows={rowsResult.rows} />
          )}

          {error ? (
            <div className="p-4 text-xs text-danger">{error}</div>
          ) : loading && !rowsResult ? (
            <div className="flex-1 flex items-center justify-center text-xs text-text-muted gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-accent" />
              <span>{t('common.loading')}</span>
            </div>
          ) : (
            <DataGrid
              columns={rowsResult?.columns ?? columns.map((c) => ({ name: c.name, dataType: c.dataType }))}
              rows={rowsResult?.rows ?? []}
              editable={Boolean(pkCol)}
              primaryKeyColumn={pkCol}
              orderBy={orderBy}
              orderDir={orderDir}
              onSort={handleSort}
              onUpdateCell={handleUpdateCell}
              selectedPkValues={selectedPkValues}
              onToggleSelectRow={handleToggleSelectRow}
              onEditRowInForm={(row) =>
                setFormState({ open: true, mode: 'edit', initialValues: row })
              }
            />
          )}
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-6">
          <div className="max-w-5xl mx-auto space-y-6">
            <section className="rounded-xl border border-border bg-surface overflow-hidden">
              <div className="px-4 py-2.5 border-b border-border flex items-center justify-between bg-elevated/40">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
                  {t('tableView.columnsTitle')}
                </h3>
                <span className="text-xs font-mono text-text-muted tabular-nums">
                  {columns.length}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-border text-text-muted bg-canvas/50">
                      <th className="py-2 px-4 font-medium">{t('tableView.colName')}</th>
                      <th className="py-2 px-4 font-medium">{t('tableView.colType')}</th>
                      <th className="py-2 px-4 font-medium">{t('tableView.colKeys')}</th>
                      <th className="py-2 px-4 font-medium">{t('tableView.colNullable')}</th>
                      <th className="py-2 px-4 font-medium">{t('tableView.colDefault')}</th>
                      <th className="py-2 px-4 font-medium">{t('tableView.colRef')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {columns.map((col) => (
                      <tr key={col.name} className="hover:bg-elevated/40">
                        <td className="py-2.5 px-4 font-mono font-medium text-text-primary">
                          {col.name}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-accent">{col.dataType}</td>
                        <td className="py-2.5 px-4">
                          <div className="flex items-center gap-1.5">
                            {col.isPrimaryKey && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-pk-gold/15 text-pk-gold font-mono text-[10px] font-semibold">
                                <KeyRound className="w-3 h-3" /> PK
                              </span>
                            )}
                            {col.isForeignKey && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-fk-cyan/15 text-fk-cyan font-mono text-[10px] font-semibold">
                                <Link2 className="w-3 h-3" /> FK
                              </span>
                            )}
                            {col.isUnique && !col.isPrimaryKey && (
                              <span className="px-1.5 py-0.5 rounded bg-elevated text-text-secondary font-mono text-[10px]">
                                UQ
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-4 text-text-secondary">
                          {col.nullable ? t('tableView.yes') : t('tableView.no')}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-text-muted">
                          {col.defaultValue ?? '—'}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-fk-cyan">
                          {col.references
                            ? `${col.references.targetTable}.${col.references.targetColumn}`
                            : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="rounded-xl border border-border bg-surface overflow-hidden">
              <div className="px-4 py-2.5 border-b border-border bg-elevated/40">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
                  {t('tableView.relationsTitle')}
                </h3>
              </div>
              {fks.length === 0 ? (
                <p className="p-4 text-xs text-text-muted">{t('tableView.noRelations')}</p>
              ) : (
                <ul className="divide-y divide-border/70 text-xs">
                  {fks.map((fk) => (
                    <li
                      key={fk.name}
                      className="px-4 py-2.5 flex items-center justify-between gap-4"
                    >
                      <span className="font-mono text-text-primary">
                        {fk.sourceColumn} →{' '}
                        <span className="text-fk-cyan">
                          {fk.targetTable}.{fk.targetColumn}
                        </span>
                      </span>
                      <span className="font-mono text-[11px] text-text-muted">
                        ON DELETE {fk.onDelete} · ON UPDATE {fk.onUpdate}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}

      {/* İlişki Farkındalıklı Akıllı Veri Giriş / Düzenleme Formu */}
      <SmartRecordFormModal
        open={formState.open}
        mode={formState.mode}
        connectionId={connectionId}
        schema={schema}
        table={table}
        columns={columns}
        initialValues={formState.initialValues}
        onSubmit={handleFormSubmit}
        onClose={() => setFormState((p) => ({ ...p, open: false }))}
      />

      <ImportDataModal
        open={importOpen}
        connectionId={connectionId}
        schema={schema}
        table={table}
        columns={columns}
        onImported={async (count) => {
          await loadRows();
          pushToast('success', t('importModal.successToast', { count }));
        }}
        onClose={() => setImportOpen(false)}
      />
    </main>
  );
};
