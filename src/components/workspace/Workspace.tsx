import React from 'react';
import { Database, KeyRound, Link2, Plus, Sparkles, Table2 } from 'lucide-react';
import { useT } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';

export const Workspace: React.FC = () => {
  const t = useT();
  const {
    tabs,
    activeTabId,
    columnsByTable,
    foreignKeysBySchema,
    connections,
    openConnectionModal,
    createAndConnectSample,
    connectTo,
  } = useAppStore();

  const activeTab = tabs.find((tab) => tab.id === activeTabId);

  if (!activeTab) {
    return (
      <main className="flex-1 overflow-y-auto bg-canvas flex items-center justify-center p-8">
        <div className="max-w-xl w-full space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-accent/30 bg-accent/10 text-accent text-xs font-medium">
            <Sparkles className="w-3.5 h-3.5" />
            <span>{t('welcome.phaseBadge')}</span>
          </div>

          <div className="space-y-2">
            <h1 className="text-2xl font-bold tracking-tight text-text-primary">
              {t('welcome.title')}
            </h1>
            <p className="text-sm text-text-secondary leading-relaxed">
              {t('welcome.description')}
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => openConnectionModal(null)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-accent hover:bg-accent-hover text-slate-950 text-sm font-semibold transition-colors"
            >
              <Plus className="w-4 h-4" />
              {t('welcome.createConnection')}
            </button>

            <button
              type="button"
              onClick={() => createAndConnectSample()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-border bg-surface hover:bg-elevated text-text-primary text-sm font-medium transition-colors"
            >
              <Database className="w-4 h-4 text-accent" />
              {t('welcome.launchSample')}
            </button>
          </div>

          {connections.length > 0 && (
            <div className="pt-4 border-t border-border">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-text-muted mb-2.5">
                {t('welcome.recentConnections')}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {connections.slice(0, 4).map((conn) => (
                  <button
                    key={conn.id}
                    type="button"
                    onClick={() => connectTo(conn.id)}
                    className="flex items-center justify-between p-3 rounded-lg border border-border bg-surface hover:border-accent/50 hover:bg-elevated/60 text-left transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-text-primary truncate">
                        {conn.name}
                      </p>
                      <p className="text-[11px] font-mono text-text-muted uppercase mt-0.5">
                        {conn.driver}
                      </p>
                    </div>
                    <Database className="w-4 h-4 text-text-muted shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </main>
    );
  }

  const schema = activeTab.schema ?? 'main';
  const table = activeTab.table ?? '';
  const columns = columnsByTable[`${schema}.${table}`] ?? [];
  const fks = (foreignKeysBySchema[schema] ?? []).filter((fk) => fk.sourceTable === table);

  return (
    <main className="flex-1 overflow-y-auto bg-canvas p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Başlık */}
        <div className="flex items-center justify-between border-b border-border pb-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-accent/15 text-accent">
              <Table2 className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs font-mono text-text-muted">{schema}</div>
              <h2 className="text-lg font-semibold text-text-primary">{table}</h2>
            </div>
          </div>

          <span className="text-xs text-text-muted bg-surface border border-border px-2.5 py-1 rounded-md">
            {t('tableView.phase2Hint')}
          </span>
        </div>

        {/* Kolon Tablosu */}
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

        {/* FK İlişkileri */}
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
                <li key={fk.name} className="px-4 py-2.5 flex items-center justify-between gap-4">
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
    </main>
  );
};
