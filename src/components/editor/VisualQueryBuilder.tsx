import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Code2,
  Filter,
  Link2,
  ListOrdered,
  Play,
  Plus,
  Table2,
  Trash2,
} from 'lucide-react';
import { useT } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';
import {
  buildVisualQuerySql,
  findSuggestedTableJoins,
  type AggregateFn,
  type FilterOperator,
  type JoinKind,
  type VisualFilter,
  type VisualJoin,
  type VisualOrderBy,
  type VisualQueryState,
  type VisualSelectedColumn,
} from '../../utils/visualQueryBuilder';

interface VisualQueryBuilderProps {
  connectionId: string;
  onRunSql: (sql: string) => void;
  onTransferToEditor: (sql: string) => void;
}

const AGGREGATES: AggregateFn[] = ['NONE', 'COUNT', 'SUM', 'AVG', 'MIN', 'MAX'];
const OPERATORS: FilterOperator[] = [
  '=',
  '!=',
  '>',
  '>=',
  '<',
  '<=',
  'LIKE',
  'IS NULL',
  'IS NOT NULL',
];

export const VisualQueryBuilder: React.FC<VisualQueryBuilderProps> = ({
  connectionId,
  onRunSql,
  onTransferToEditor,
}) => {
  const t = useT();
  const { connections, schemas, tablesBySchema, columnsByTable, foreignKeysBySchema } =
    useAppStore();

  const conn = connections.find((c) => c.id === connectionId);
  const driver = conn?.driver ?? 'sqlite';
  const activeSchema = schemas[0]?.name ?? 'main';
  const tables = useMemo(
    () => (tablesBySchema[activeSchema] ?? []).filter((tb) => tb.type === 'table'),
    [tablesBySchema, activeSchema],
  );
  const fks = useMemo(
    () => foreignKeysBySchema[activeSchema] ?? [],
    [foreignKeysBySchema, activeSchema],
  );

  const [state, setState] = useState<VisualQueryState>({
    schema: activeSchema,
    baseTable: tables[0]?.name ?? '',
    distinct: false,
    selectedColumns: [],
    joins: [],
    filters: [],
    groupBy: [],
    orderBy: [],
    limit: 100,
  });

  useEffect(() => {
    if (!state.baseTable && tables[0]) {
      setState((prev) => ({
        ...prev,
        schema: activeSchema,
        baseTable: tables[0]!.name,
      }));
    }
  }, [activeSchema, tables, state.baseTable]);

  const activeTables = useMemo(() => {
    const set = new Set<string>();
    if (state.baseTable) set.add(state.baseTable);
    for (const j of state.joins) {
      set.add(j.targetTable);
    }
    return Array.from(set);
  }, [state.baseTable, state.joins]);

  const availableColumns = useMemo(() => {
    const out: Array<{ table: string; column: string; dataType: string }> = [];
    for (const tbl of activeTables) {
      const cols = columnsByTable[`${activeSchema}.${tbl}`] ?? [];
      for (const c of cols) {
        out.push({ table: tbl, column: c.name, dataType: c.dataType });
      }
    }
    return out;
  }, [activeTables, activeSchema, columnsByTable]);

  const suggestedJoins = useMemo(
    () => findSuggestedTableJoins(activeTables, fks),
    [activeTables, fks],
  );

  const generatedSql = useMemo(() => buildVisualQuerySql(driver, state), [driver, state]);

  const handleBaseTableChange = (nextTable: string) => {
    setState({
      schema: activeSchema,
      baseTable: nextTable,
      distinct: false,
      selectedColumns: [],
      joins: [],
      filters: [],
      groupBy: [],
      orderBy: [],
      limit: 100,
    });
  };

  const toggleColumn = (table: string, column: string) => {
    setState((prev) => {
      const exists = prev.selectedColumns.some(
        (c) => c.table === table && c.column === column,
      );
      if (exists) {
        return {
          ...prev,
          selectedColumns: prev.selectedColumns.filter(
            (c) => !(c.table === table && c.column === column),
          ),
        };
      }
      const nextCol: VisualSelectedColumn = {
        id: `${table}.${column}`,
        table,
        column,
        aggregate: 'NONE',
      };
      return {
        ...prev,
        selectedColumns: [...prev.selectedColumns, nextCol],
      };
    });
  };

  const updateSelectedCol = (id: string, patch: Partial<VisualSelectedColumn>) => {
    setState((prev) => ({
      ...prev,
      selectedColumns: prev.selectedColumns.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    }));
  };

  const addJoin = (join: Omit<VisualJoin, 'id'>) => {
    setState((prev) => ({
      ...prev,
      joins: [...prev.joins, { ...join, id: crypto.randomUUID() }],
    }));
  };

  const removeJoin = (id: string) => {
    setState((prev) => ({
      ...prev,
      joins: prev.joins.filter((j) => j.id !== id),
    }));
  };

  const addFilter = () => {
    const first = availableColumns[0];
    if (!first) return;
    const nextFilter: VisualFilter = {
      id: crypto.randomUUID(),
      logic: 'AND',
      table: first.table,
      column: first.column,
      operator: '=',
      value: '',
    };
    setState((prev) => ({ ...prev, filters: [...prev.filters, nextFilter] }));
  };

  const updateFilter = (id: string, patch: Partial<VisualFilter>) => {
    setState((prev) => ({
      ...prev,
      filters: prev.filters.map((f) => (f.id === id ? { ...f, ...patch } : f)),
    }));
  };

  const removeFilter = (id: string) => {
    setState((prev) => ({
      ...prev,
      filters: prev.filters.filter((f) => f.id !== id),
    }));
  };

  const toggleGroupBy = (table: string, column: string) => {
    setState((prev) => {
      const exists = prev.groupBy.some((g) => g.table === table && g.column === column);
      return {
        ...prev,
        groupBy: exists
          ? prev.groupBy.filter((g) => !(g.table === table && g.column === column))
          : [...prev.groupBy, { table, column }],
      };
    });
  };

  const addOrderBy = () => {
    const first = availableColumns[0];
    if (!first) return;
    const nextOrder: VisualOrderBy = {
      id: crypto.randomUUID(),
      table: first.table,
      column: first.column,
      direction: 'DESC',
    };
    setState((prev) => ({ ...prev, orderBy: [...prev.orderBy, nextOrder] }));
  };

  const updateOrderBy = (id: string, patch: Partial<VisualOrderBy>) => {
    setState((prev) => ({
      ...prev,
      orderBy: prev.orderBy.map((o) => (o.id === id ? { ...o, ...patch } : o)),
    }));
  };

  const removeOrderBy = (id: string) => {
    setState((prev) => ({
      ...prev,
      orderBy: prev.orderBy.filter((o) => o.id !== id),
    }));
  };

  return (
    <div className="flex-1 overflow-y-auto p-3 space-y-3 bg-canvas text-xs">
      {/* 1. Tablo & Akıllı JOIN Seçimi */}
      <div className="rounded-xl border border-border bg-surface p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Table2 className="w-4 h-4 text-accent" />
            <span className="font-semibold text-text-primary">{t('vqb.baseTable')}</span>
            <select
              value={state.baseTable}
              onChange={(e) => handleBaseTableChange(e.target.value)}
              className="rounded-md border border-border bg-canvas px-2.5 py-1 font-mono text-text-primary focus:outline-none focus:border-accent"
            >
              {tables.map((tb) => (
                <option key={tb.name} value={tb.name}>
                  {tb.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-3">
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-text-secondary">
              <input
                type="checkbox"
                checked={state.distinct}
                onChange={(e) => setState((p) => ({ ...p, distinct: e.target.checked }))}
              />
              <span className="font-mono">DISTINCT</span>
            </label>

            <div className="flex items-center gap-1.5">
              <span className="text-text-muted">LIMIT:</span>
              <select
                value={state.limit}
                onChange={(e) => setState((p) => ({ ...p, limit: Number(e.target.value) }))}
                className="rounded border border-border bg-canvas px-2 py-1 font-mono text-text-primary"
              >
                <option value={25}>25</option>
                <option value={100}>100</option>
                <option value={500}>500</option>
                <option value={1000}>1000</option>
              </select>
            </div>
          </div>
        </div>

        {/* Önerilen FK JOIN'ler */}
        {suggestedJoins.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-border/60">
            <span className="text-text-muted inline-flex items-center gap-1 mr-1">
              <Link2 className="w-3.5 h-3.5 text-fk-cyan" />
              {t('vqb.quickJoin')}:
            </span>
            {suggestedJoins.map((sj) => (
              <button
                key={sj.label}
                type="button"
                onClick={() => addJoin(sj.join)}
                className="px-2 py-0.5 rounded-full border border-fk-cyan/35 bg-fk-cyan/10 hover:bg-fk-cyan/20 text-fk-cyan font-mono text-[11px]"
              >
                {sj.label}
              </button>
            ))}
          </div>
        )}

        {/* Aktif JOIN Listesi */}
        {state.joins.length > 0 && (
          <div className="space-y-1.5 pt-1">
            {state.joins.map((j) => (
              <div
                key={j.id}
                className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-canvas/70 px-2.5 py-1.5 font-mono text-[11px]"
              >
                <select
                  value={j.kind}
                  onChange={(e) =>
                    setState((prev) => ({
                      ...prev,
                      joins: prev.joins.map((item) =>
                        item.id === j.id
                          ? { ...item, kind: e.target.value as JoinKind }
                          : item,
                      ),
                    }))
                  }
                  className="rounded border border-border bg-surface px-1.5 py-0.5 text-accent font-semibold"
                >
                  <option value="INNER">INNER JOIN</option>
                  <option value="LEFT">LEFT JOIN</option>
                  <option value="RIGHT">RIGHT JOIN</option>
                </select>
                <span className="text-text-primary">{j.targetTable}</span>
                <span className="text-text-muted">ON</span>
                <span className="text-text-secondary">
                  {j.sourceTable}.{j.sourceColumn} = {j.targetTable}.{j.targetColumn}
                </span>
                <button
                  type="button"
                  onClick={() => removeJoin(j.id)}
                  className="ml-auto p-1 text-text-muted hover:text-danger"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 2. Kolon Seçimi ve Özet Fonksiyonlar */}
      <div className="rounded-xl border border-border bg-surface p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-text-primary">{t('vqb.columnsTitle')}</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setState((prev) => ({
                  ...prev,
                  selectedColumns: availableColumns.map((c) => ({
                    id: `${c.table}.${c.column}`,
                    table: c.table,
                    column: c.column,
                    aggregate: 'NONE',
                  })),
                }))
              }
              className="text-[11px] text-accent hover:underline"
            >
              {t('vqb.selectAll')}
            </button>
            <button
              type="button"
              onClick={() => setState((prev) => ({ ...prev, selectedColumns: [] }))}
              className="text-[11px] text-text-muted hover:text-text-primary"
            >
              {t('vqb.clearAll')}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {availableColumns.map((c) => {
            const active = state.selectedColumns.some(
              (sc) => sc.table === c.table && sc.column === c.column,
            );
            return (
              <button
                key={`${c.table}.${c.column}`}
                type="button"
                onClick={() => toggleColumn(c.table, c.column)}
                className={`px-2 py-1 rounded-md border font-mono text-[11px] transition-colors ${
                  active
                    ? 'bg-accent/15 border-accent text-accent font-semibold'
                    : 'bg-canvas border-border text-text-secondary hover:text-text-primary'
                }`}
              >
                {activeTables.length > 1 ? `${c.table}.${c.column}` : c.column}
              </button>
            );
          })}
        </div>

        {state.selectedColumns.length > 0 && (
          <div className="pt-2 border-t border-border/60 flex flex-wrap gap-2">
            {state.selectedColumns.map((sc) => (
              <div
                key={sc.id}
                className="flex items-center gap-1.5 rounded-md border border-border bg-canvas px-2 py-1 text-[11px]"
              >
                <span className="font-mono text-text-primary">
                  {activeTables.length > 1 ? `${sc.table}.${sc.column}` : sc.column}
                </span>
                <select
                  value={sc.aggregate}
                  onChange={(e) =>
                    updateSelectedCol(sc.id, { aggregate: e.target.value as AggregateFn })
                  }
                  className="rounded border border-border bg-surface px-1 py-0.5 font-mono text-[10px] text-pk-gold"
                >
                  {AGGREGATES.map((agg) => (
                    <option key={agg} value={agg}>
                      {agg === 'NONE' ? 'RAW' : agg}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={sc.alias ?? ''}
                  onChange={(e) => updateSelectedCol(sc.id, { alias: e.target.value })}
                  placeholder="alias"
                  className="w-20 rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] text-text-primary placeholder:text-text-muted"
                />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3. Filtreler (WHERE) & Sıralama / Gruplama */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {/* Filtreler */}
        <div className="rounded-xl border border-border bg-surface p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-text-primary inline-flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5 text-accent" />
              {t('vqb.filtersTitle')}
            </span>
            <button
              type="button"
              onClick={addFilter}
              className="inline-flex items-center gap-1 text-accent hover:text-accent-hover font-medium"
            >
              <Plus className="w-3.5 h-3.5" />
              {t('vqb.addFilter')}
            </button>
          </div>

          {state.filters.length === 0 ? (
            <p className="text-[11px] text-text-muted py-1">{t('vqb.noFilters')}</p>
          ) : (
            <div className="space-y-1.5">
              {state.filters.map((f, idx) => (
                <div key={f.id} className="flex flex-wrap items-center gap-1.5">
                  {idx > 0 && (
                    <select
                      value={f.logic}
                      onChange={(e) =>
                        updateFilter(f.id, { logic: e.target.value as 'AND' | 'OR' })
                      }
                      className="rounded border border-border bg-canvas px-1.5 py-1 font-mono text-[11px] text-pk-gold"
                    >
                      <option value="AND">AND</option>
                      <option value="OR">OR</option>
                    </select>
                  )}

                  <select
                    value={`${f.table}.${f.column}`}
                    onChange={(e) => {
                      const [tbl, col] = e.target.value.split('.');
                      if (tbl && col) updateFilter(f.id, { table: tbl, column: col });
                    }}
                    className="rounded border border-border bg-canvas px-2 py-1 font-mono text-[11px] text-text-primary"
                  >
                    {availableColumns.map((c) => (
                      <option key={`${c.table}.${c.column}`} value={`${c.table}.${c.column}`}>
                        {activeTables.length > 1 ? `${c.table}.${c.column}` : c.column}
                      </option>
                    ))}
                  </select>

                  <select
                    value={f.operator}
                    onChange={(e) =>
                      updateFilter(f.id, { operator: e.target.value as FilterOperator })
                    }
                    className="rounded border border-border bg-canvas px-1.5 py-1 font-mono text-[11px] text-fk-cyan"
                  >
                    {OPERATORS.map((op) => (
                      <option key={op} value={op}>
                        {op}
                      </option>
                    ))}
                  </select>

                  {f.operator !== 'IS NULL' && f.operator !== 'IS NOT NULL' && (
                    <input
                      type="text"
                      value={f.value}
                      onChange={(e) => updateFilter(f.id, { value: e.target.value })}
                      placeholder={t('vqb.valuePlaceholder')}
                      className="flex-1 min-w-[90px] rounded border border-border bg-canvas px-2 py-1 font-mono text-[11px] text-text-primary focus:outline-none focus:border-accent"
                    />
                  )}

                  <button
                    type="button"
                    onClick={() => removeFilter(f.id)}
                    className="p-1 text-text-muted hover:text-danger"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Sıralama ve Gruplama */}
        <div className="rounded-xl border border-border bg-surface p-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-text-primary inline-flex items-center gap-1.5">
              <ListOrdered className="w-3.5 h-3.5 text-fk-cyan" />
              {t('vqb.sortAndGroup')}
            </span>
            <button
              type="button"
              onClick={addOrderBy}
              className="inline-flex items-center gap-1 text-accent hover:text-accent-hover font-medium"
            >
              <Plus className="w-3.5 h-3.5" />
              {t('vqb.addSort')}
            </button>
          </div>

          {state.orderBy.map((o) => (
            <div key={o.id} className="flex items-center gap-1.5">
              <select
                value={`${o.table}.${o.column}`}
                onChange={(e) => {
                  const [tbl, col] = e.target.value.split('.');
                  if (tbl && col) updateOrderBy(o.id, { table: tbl, column: col });
                }}
                className="flex-1 rounded border border-border bg-canvas px-2 py-1 font-mono text-[11px] text-text-primary"
              >
                {availableColumns.map((c) => (
                  <option key={`${c.table}.${c.column}`} value={`${c.table}.${c.column}`}>
                    {activeTables.length > 1 ? `${c.table}.${c.column}` : c.column}
                  </option>
                ))}
              </select>
              <select
                value={o.direction}
                onChange={(e) =>
                  updateOrderBy(o.id, { direction: e.target.value as 'ASC' | 'DESC' })
                }
                className="rounded border border-border bg-canvas px-2 py-1 font-mono text-[11px] text-accent"
              >
                <option value="ASC">ASC</option>
                <option value="DESC">DESC</option>
              </select>
              <button
                type="button"
                onClick={() => removeOrderBy(o.id)}
                className="p-1 text-text-muted hover:text-danger"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}

          {/* GROUP BY Çipleri */}
          <div className="pt-1 border-t border-border/60">
            <span className="text-[11px] text-text-muted block mb-1">GROUP BY:</span>
            <div className="flex flex-wrap gap-1">
              {availableColumns.slice(0, 12).map((c) => {
                const grouped = state.groupBy.some(
                  (g) => g.table === c.table && g.column === c.column,
                );
                return (
                  <button
                    key={`gb-${c.table}.${c.column}`}
                    type="button"
                    onClick={() => toggleGroupBy(c.table, c.column)}
                    className={`px-1.5 py-0.5 rounded border font-mono text-[10px] ${
                      grouped
                        ? 'bg-pk-gold/15 border-pk-gold text-pk-gold'
                        : 'bg-canvas border-border text-text-muted hover:text-text-primary'
                    }`}
                  >
                    {activeTables.length > 1 ? `${c.table}.${c.column}` : c.column}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* 4. Canlı SQL Önizleme ve Aksiyonlar */}
      <div className="rounded-xl border border-accent/30 bg-surface p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-text-primary inline-flex items-center gap-1.5">
            <Code2 className="w-4 h-4 text-accent" />
            {t('vqb.liveSql')}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!generatedSql}
              onClick={() => onTransferToEditor(generatedSql)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-border bg-elevated hover:bg-canvas text-text-primary font-medium disabled:opacity-50"
            >
              <ArrowRight className="w-3.5 h-3.5 text-fk-cyan" />
              {t('vqb.transferToEditor')}
            </button>
            <button
              type="button"
              disabled={!generatedSql}
              onClick={() => onRunSql(generatedSql)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-accent hover:bg-accent-hover text-slate-950 font-semibold disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              {t('sqlEditor.run')}
            </button>
          </div>
        </div>

        <pre className="rounded-lg border border-border bg-canvas p-2.5 font-mono text-[11px] text-text-primary overflow-x-auto whitespace-pre-wrap">
          {generatedSql || '--'}
        </pre>
      </div>
    </div>
  );
};
