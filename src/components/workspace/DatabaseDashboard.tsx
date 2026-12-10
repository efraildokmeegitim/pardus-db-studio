import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Database,
  Eye,
  FileCode2,
  GitFork,
  Info,
  KeyRound,
  Link2,
  Play,
  ShieldCheck,
  Sparkles,
  Table2,
} from 'lucide-react';
import { useT } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';
import { generateReadyQueries, type ReadyQueryCategory } from '../../utils/readyQueries';
import { analyzeSchemaHealth } from '../../utils/schemaAdvisor';
import { buildSelectPreviewQuery } from '../../utils/sqlExplain';

export const DatabaseDashboard: React.FC<{ connectionId: string }> = ({ connectionId }) => {
  const t = useT();
  const {
    connections,
    connectionStates,
    schemas,
    tablesBySchema,
    columnsByTable,
    foreignKeysBySchema,
    openTableTab,
    openSqlTab,
    openAndRunSqlTab,
    openDiagramTab,
  } = useAppStore();

  const [readyFilter, setReadyFilter] = useState<'all' | ReadyQueryCategory>('all');

  const conn = connections.find((c) => c.id === connectionId);
  const state = connectionStates[connectionId];

  const allTables = useMemo(
    () => schemas.flatMap((s) => tablesBySchema[s.name] ?? []),
    [schemas, tablesBySchema],
  );
  const allFks = useMemo(
    () => schemas.flatMap((s) => foreignKeysBySchema[s.name] ?? []),
    [schemas, foreignKeysBySchema],
  );

  const tableOnlyCount = allTables.filter((tb) => tb.type === 'table').length;
  const viewOnlyCount = allTables.filter((tb) => tb.type === 'view').length;
  const totalColsCount = allTables.reduce(
    (sum, tb) => sum + (columnsByTable[`${tb.schema}.${tb.name}`]?.length ?? 0),
    0,
  );
  const totalFkCount = allFks.length;

  const health = useMemo(
    () => analyzeSchemaHealth(conn?.driver ?? 'sqlite', allTables, columnsByTable, allFks),
    [conn?.driver, allTables, columnsByTable, allFks],
  );

  const readyQueries = useMemo(
    () => generateReadyQueries(conn?.driver ?? 'sqlite', allTables, columnsByTable, allFks),
    [conn?.driver, allTables, columnsByTable, allFks],
  );

  const filteredReadyQueries = useMemo(
    () =>
      readyFilter === 'all'
        ? readyQueries
        : readyQueries.filter((q) => q.category === readyFilter),
    [readyQueries, readyFilter],
  );

  const scoreColor =
    health.score >= 85 ? 'text-success' : health.score >= 60 ? 'text-warning' : 'text-danger';
  const strokeColor =
    health.score >= 85 ? '#34D399' : health.score >= 60 ? '#FBBF24' : '#F87171';
  const circumference = 2 * Math.PI * 30;
  const dashOffset = circumference - (health.score / 100) * circumference;

  return (
    <main className="flex-1 overflow-y-auto bg-canvas p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Başlık & Hızlı Eylemler */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-accent/15 text-accent border border-accent/30">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-text-primary">{conn?.name}</h1>
              <p className="text-xs font-mono text-text-muted">
                {conn?.driver.toUpperCase()} · {state?.serverVersion ?? t('statusBar.connected')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => openSqlTab(connectionId)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-accent hover:bg-accent-hover text-slate-950 font-semibold"
            >
              <FileCode2 className="w-4 h-4" />
              {t('sqlEditor.newSqlTab')}
            </button>
            <button
              type="button"
              onClick={() => openDiagramTab(connectionId)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border bg-surface hover:bg-elevated text-text-primary font-medium"
            >
              <GitFork className="w-4 h-4 text-fk-cyan" />
              {t('diagram.openDiagram')}
            </button>
          </div>
        </div>

        {/* KPI Kartları */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-border bg-surface p-4">
            <div className="flex items-center justify-between text-xs text-text-muted">
              <span>{t('sidebar.tables')}</span>
              <Table2 className="w-4 h-4 text-accent" />
            </div>
            <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-text-primary">
              {tableOnlyCount}
            </div>
          </div>

          <div className="rounded-xl border border-border bg-surface p-4">
            <div className="flex items-center justify-between text-xs text-text-muted">
              <span>{t('sidebar.views')}</span>
              <Eye className="w-4 h-4 text-fk-cyan" />
            </div>
            <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-text-primary">
              {viewOnlyCount}
            </div>
          </div>

          <div className="rounded-xl border border-border bg-surface p-4">
            <div className="flex items-center justify-between text-xs text-text-muted">
              <span>{t('sidebar.columns')}</span>
              <KeyRound className="w-4 h-4 text-pk-gold" />
            </div>
            <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-text-primary">
              {totalColsCount}
            </div>
          </div>

          <div className="rounded-xl border border-border bg-surface p-4">
            <div className="flex items-center justify-between text-xs text-text-muted">
              <span>{t('dashboard.relations')}</span>
              <Link2 className="w-4 h-4 text-success" />
            </div>
            <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-text-primary">
              {totalFkCount}
            </div>
          </div>
        </div>

        {/* Akıllı Şema Sağlık Skoru ve Öneriler */}
        <section className="rounded-xl border border-border bg-surface overflow-hidden">
          <div className="p-4 border-b border-border flex flex-wrap items-center justify-between gap-4 bg-elevated/30">
            <div className="flex items-center gap-4">
              <div className="relative w-18 h-18 flex items-center justify-center shrink-0">
                <svg className="w-18 h-18 -rotate-90" viewBox="0 0 72 72">
                  <circle
                    cx="36"
                    cy="36"
                    r="30"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="6"
                    className="text-border"
                  />
                  <circle
                    cx="36"
                    cy="36"
                    r="30"
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={dashOffset}
                  />
                </svg>
                <span className={`absolute text-base font-bold font-mono tabular-nums ${scoreColor}`}>
                  {health.score}
                </span>
              </div>

              <div>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-accent" />
                  <h2 className="text-sm font-semibold text-text-primary">
                    {t('advisor.healthTitle')}
                  </h2>
                </div>
                <p className="text-xs text-text-secondary mt-0.5">
                  {health.issues.length === 0
                    ? t('advisor.allGood')
                    : t('advisor.issuesFound', { count: health.issues.length })}
                </p>
              </div>
            </div>
          </div>

          {health.issues.length === 0 ? (
            <div className="p-4 flex items-center gap-2 text-xs text-success">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{t('advisor.allGood')}</span>
            </div>
          ) : (
            <ul className="divide-y divide-border/70">
              {health.issues.map((issue) => (
                <li
                  key={issue.id}
                  className="p-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-elevated/30"
                >
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    {issue.severity === 'critical' ? (
                      <AlertCircle className="w-4 h-4 text-danger shrink-0 mt-0.5" />
                    ) : issue.severity === 'warning' ? (
                      <AlertTriangle className="w-4 h-4 text-warning shrink-0 mt-0.5" />
                    ) : (
                      <Info className="w-4 h-4 text-fk-cyan shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-text-primary">
                        {t(issue.titleKey, issue.params)}
                      </p>
                      <p className="text-[11px] text-text-secondary mt-0.5">
                        {t(issue.descriptionKey, issue.params)}
                      </p>
                    </div>
                  </div>

                  {issue.suggestedSql && (
                    <button
                      type="button"
                      onClick={() => openSqlTab(connectionId, issue.suggestedSql)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-accent/35 bg-accent/10 hover:bg-accent/20 text-accent text-xs font-medium shrink-0"
                    >
                      <FileCode2 className="w-3.5 h-3.5" />
                      {t('advisor.applyWithSql')}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Otomatik Hazır Sorgular Kataloğu */}
        <section className="rounded-xl border border-border bg-surface overflow-hidden">
          <div className="px-4 py-3 border-b border-border bg-elevated/30 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-accent" />
              <h2 className="text-sm font-semibold text-text-primary">
                {t('readyQueries.title')}
              </h2>
              <span className="text-xs font-mono text-text-muted tabular-nums">
                ({filteredReadyQueries.length})
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1 text-[11px]">
              {(['all', 'join', 'analytics', 'summary', 'preview'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setReadyFilter(cat)}
                  className={`px-2.5 py-1 rounded-full border transition-colors ${
                    readyFilter === cat
                      ? 'bg-accent/15 border-accent text-accent font-medium'
                      : 'bg-canvas border-border text-text-secondary hover:text-text-primary'
                  }`}
                >
                  {t(`readyQueries.cat_${cat}`)}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-4">
            {filteredReadyQueries.slice(0, 12).map((rq) => (
              <div
                key={rq.id}
                className="rounded-lg border border-border bg-canvas/60 p-3 flex flex-col justify-between gap-2.5 hover:border-accent/40 transition-colors"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-text-primary truncate">
                      {rq.title}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-elevated text-[10px] font-mono uppercase text-fk-cyan shrink-0">
                      {rq.category}
                    </span>
                  </div>
                  <p className="text-[11px] text-text-secondary mt-1">{rq.description}</p>
                  <pre className="mt-2 rounded border border-border/70 bg-surface p-2 font-mono text-[10px] text-text-muted line-clamp-3 overflow-hidden">
                    {rq.sql}
                  </pre>
                </div>

                <div className="flex items-center justify-end gap-1.5 text-xs">
                  <button
                    type="button"
                    onClick={() => openSqlTab(connectionId, rq.sql)}
                    className="px-2.5 py-1 rounded border border-border bg-elevated hover:bg-surface text-text-primary text-[11px]"
                  >
                    {t('readyQueries.openInEditor')}
                  </button>
                  <button
                    type="button"
                    onClick={() => void openAndRunSqlTab(connectionId, rq.title, rq.sql)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-accent hover:bg-accent-hover text-slate-950 font-semibold text-[11px]"
                  >
                    <Play className="w-3 h-3 fill-current" />
                    {t('sqlEditor.run')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Tablo Envanteri */}
        <section className="rounded-xl border border-border bg-surface overflow-hidden">
          <div className="px-4 py-2.5 border-b border-border bg-elevated/40 flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
              {t('dashboard.inventoryTitle')}
            </h2>
            <span className="text-xs font-mono text-text-muted tabular-nums">
              {allTables.length}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-border text-text-muted bg-canvas/50">
                  <th className="py-2 px-4 font-medium">{t('dashboard.schema')}</th>
                  <th className="py-2 px-4 font-medium">{t('dashboard.objectName')}</th>
                  <th className="py-2 px-4 font-medium">{t('dashboard.type')}</th>
                  <th className="py-2 px-4 font-medium">{t('sidebar.columns')}</th>
                  <th className="py-2 px-4 font-medium text-right">{t('dashboard.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {allTables.map((tbl) => {
                  const cols = columnsByTable[`${tbl.schema}.${tbl.name}`] ?? [];
                  return (
                    <tr key={`${tbl.schema}.${tbl.name}`} className="hover:bg-elevated/40">
                      <td className="py-2.5 px-4 font-mono text-text-muted">{tbl.schema}</td>
                      <td className="py-2.5 px-4 font-mono font-medium text-text-primary">
                        {tbl.name}
                      </td>
                      <td className="py-2.5 px-4">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-mono uppercase ${
                            tbl.type === 'view'
                              ? 'bg-fk-cyan/15 text-fk-cyan'
                              : 'bg-accent/15 text-accent'
                          }`}
                        >
                          {tbl.type}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-text-secondary">
                        {cols.length || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right space-x-1.5">
                        <button
                          type="button"
                          onClick={() => openTableTab(connectionId, tbl.schema, tbl.name)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-border bg-elevated hover:bg-canvas text-text-primary"
                        >
                          <Table2 className="w-3 h-3 text-accent" />
                          {t('tableView.dataTab')}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const sql = buildSelectPreviewQuery(
                              conn?.driver ?? 'sqlite',
                              tbl.schema,
                              tbl.name,
                            );
                            openSqlTab(connectionId, sql);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-border bg-elevated hover:bg-canvas text-text-primary"
                        >
                          <Play className="w-3 h-3 text-pk-gold" />
                          SELECT *
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </main>
  );
};
