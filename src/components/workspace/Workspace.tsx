import React from 'react';
import { Database, Keyboard, Plus, Sparkles } from 'lucide-react';
import { useT } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';
import { DiagramCanvas } from '../diagram/DiagramCanvas';
import { SqlEditorTab } from '../editor/SqlEditorTab';
import { DatabaseDashboard } from './DatabaseDashboard';
import { TableTabView } from './TableTabView';

export const Workspace: React.FC = () => {
  const t = useT();
  const {
    tabs,
    activeTabId,
    connections,
    openConnectionModal,
    createAndConnectSample,
    connectTo,
  } = useAppStore();

  const activeTab = tabs.find((tab) => tab.id === activeTabId);

  if (!activeTab) {
    return (
      <main className="flex-1 overflow-y-auto bg-canvas flex items-center justify-center p-8">
        <div className="max-w-2xl w-full space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-accent/30 bg-accent/10 text-accent text-xs font-medium">
            <Sparkles className="w-3.5 h-3.5" />
            <span>{t('welcome.phaseBadge')}</span>
          </div>

          <div className="flex items-center gap-4">
            <img
              src="./icon.png"
              alt="Pardus DB Studio"
              className="w-12 h-12 rounded-xl shadow-lg shadow-accent/15 border border-border/60 shrink-0"
            />
            <div className="space-y-1">
              <h1 className="text-2xl font-bold tracking-tight text-text-primary">
                {t('welcome.title')}
              </h1>
              <p className="text-sm text-text-secondary leading-relaxed">
                {t('welcome.description')}
              </p>
            </div>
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

          {/* Kısayol İpuçları */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2">
            {[
              { key: 'Ctrl+K', label: t('palette.trigger') },
              { key: 'Ctrl+P', label: t('welcome.shortcutSearch') },
              { key: 'Ctrl+N', label: t('sqlEditor.newSqlTab') },
              { key: 'Ctrl+Enter', label: t('sqlEditor.run') },
            ].map((sc) => (
              <div
                key={sc.key}
                className="rounded-lg border border-border bg-surface/70 px-3 py-2 flex items-center justify-between gap-2 text-xs"
              >
                <span className="text-text-secondary truncate flex items-center gap-1.5">
                  <Keyboard className="w-3.5 h-3.5 text-text-muted shrink-0" />
                  {sc.label}
                </span>
                <kbd className="px-1.5 py-0.5 rounded bg-canvas border border-border font-mono text-[10px] text-accent shrink-0">
                  {sc.key}
                </kbd>
              </div>
            ))}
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

  if (activeTab.type === 'sql') {
    return <SqlEditorTab key={activeTab.id} tabId={activeTab.id} />;
  }

  if (activeTab.type === 'diagram') {
    return (
      <DiagramCanvas
        key={activeTab.id}
        connectionId={activeTab.connectionId}
        schema={activeTab.schema ?? 'main'}
      />
    );
  }

  if (activeTab.type === 'dashboard') {
    return <DatabaseDashboard key={activeTab.id} connectionId={activeTab.connectionId} />;
  }

  return (
    <TableTabView
      key={activeTab.id}
      connectionId={activeTab.connectionId}
      schema={activeTab.schema ?? 'main'}
      table={activeTab.table ?? ''}
    />
  );
};
