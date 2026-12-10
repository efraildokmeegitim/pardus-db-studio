import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Copy,
  Database,
  Eye,
  KeyRound,
  LayoutDashboard,
  Link2,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Play,
  Plug,
  Plus,
  Search,
  Table2,
  Trash2,
  Unplug,
} from 'lucide-react';
import { useT } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';
import type { ConnectionEnv } from '../../types/database';
import { buildSelectPreviewQuery } from '../../utils/sqlExplain';

const ENV_BADGE_CLASS: Record<ConnectionEnv, string> = {
  local: 'bg-success/15 text-success border-success/30',
  staging: 'bg-warning/15 text-warning border-warning/30',
  production: 'bg-danger/15 text-danger border-danger/30',
};

export const Sidebar: React.FC = () => {
  const t = useT();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const {
    sidebarCollapsed,
    toggleSidebar,
    searchQuery,
    setSearchQuery,
    connections,
    activeConnectionId,
    connectionStates,
    schemas,
    tablesBySchema,
    columnsByTable,
    openConnectionModal,
    deleteConnection,
    connectTo,
    disconnectFrom,
    loadTablesForSchema,
    loadColumnsForTable,
    openTableTab,
    openSqlTab,
    openDashboardTab,
    pushToast,
  } = useAppStore();

  const [sidebarWidth, setSidebarWidth] = useState(288);
  const [expandedSchemas, setExpandedSchemas] = useState<Record<string, boolean>>({ main: true, public: true });
  const [expandedTables, setExpandedTables] = useState<Record<string, boolean>>({});

  const handleStartSidebarResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const onMove = (moveEvent: MouseEvent) => {
      setSidebarWidth(Math.max(220, Math.min(440, moveEvent.clientX)));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        if (sidebarCollapsed) toggleSidebar();
        setTimeout(() => searchInputRef.current?.focus(), 40);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sidebarCollapsed, toggleSidebar]);

  if (sidebarCollapsed) {
    return (
      <aside className="w-12 shrink-0 border-r border-border bg-surface flex flex-col items-center py-3 gap-3">
        <button
          type="button"
          onClick={toggleSidebar}
          title={t('sidebar.expand')}
          className="p-2 rounded-md text-text-secondary hover:text-text-primary hover:bg-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <PanelLeftOpen className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => openConnectionModal(null)}
          title={t('sidebar.newConnection')}
          className="p-2 rounded-md text-accent hover:bg-accent/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <Plus className="w-4 h-4" />
        </button>
      </aside>
    );
  }

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const handleToggleSchema = async (schemaName: string) => {
    const next = !expandedSchemas[schemaName];
    setExpandedSchemas((prev) => ({ ...prev, [schemaName]: next }));
    if (next && activeConnectionId && !tablesBySchema[schemaName]) {
      await loadTablesForSchema(activeConnectionId, schemaName);
    }
  };

  const handleToggleTable = async (schema: string, table: string) => {
    const key = `${schema}.${table}`;
    const next = !expandedTables[key];
    setExpandedTables((prev) => ({ ...prev, [key]: next }));
    if (next && activeConnectionId && !columnsByTable[key]) {
      await loadColumnsForTable(activeConnectionId, schema, table);
    }
  };

  return (
    <aside
      style={{ width: sidebarWidth }}
      className="relative shrink-0 border-r border-border bg-surface flex flex-col select-none"
    >
      <div
        onMouseDown={handleStartSidebarResize}
        className="absolute right-0 top-0 bottom-0 w-1 cursor-col-resize hover:bg-accent/70 transition-colors z-20"
      />
      {/* Üst Başlık */}
      <div className="h-11 px-3 border-b border-border flex items-center justify-between">
        <div className="flex items-center gap-2 min-w-0">
          <Database className="w-4 h-4 text-accent shrink-0" />
          <span className="font-semibold text-sm tracking-tight truncate">{t('app.name')}</span>
        </div>
        <button
          type="button"
          onClick={toggleSidebar}
          title={t('sidebar.collapse')}
          className="p-1.5 rounded text-text-secondary hover:text-text-primary hover:bg-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <PanelLeftClose className="w-4 h-4" />
        </button>
      </div>

      {/* Hızlı Arama */}
      <div className="p-2.5 border-b border-border">
        <div className="relative flex items-center">
          <Search className="w-3.5 h-3.5 text-text-muted absolute left-2.5 pointer-events-none" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('sidebar.searchPlaceholder')}
            className="w-full bg-canvas border border-border rounded-md pl-8 pr-2.5 py-1.5 text-xs text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {/* Bağlantılar Bölümü */}
        <div className="p-2.5 border-b border-border">
          <div className="flex items-center justify-between mb-2 px-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
              {t('sidebar.connections')}
            </span>
            <button
              type="button"
              onClick={() => openConnectionModal(null)}
              className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:text-accent-hover px-1.5 py-0.5 rounded hover:bg-accent/10"
            >
              <Plus className="w-3.5 h-3.5" />
              {t('sidebar.newConnection')}
            </button>
          </div>

          {connections.length === 0 ? (
            <p className="text-xs text-text-muted px-1 py-2">{t('sidebar.noConnections')}</p>
          ) : (
            <ul className="space-y-1">
              {connections.map((conn) => {
                const state = connectionStates[conn.id];
                const isConnected = state?.status === 'connected';
                const isConnecting = state?.status === 'connecting';
                const isActive = activeConnectionId === conn.id;

                const envLabel =
                  conn.env === 'production'
                    ? t('connection.envProduction')
                    : conn.env === 'staging'
                      ? t('connection.envStaging')
                      : t('connection.envLocal');

                return (
                  <li
                    key={conn.id}
                    className={`group rounded-md border px-2.5 py-2 transition-colors ${
                      isActive
                        ? 'bg-accent/10 border-accent/40'
                        : 'bg-canvas/50 border-transparent hover:border-border hover:bg-elevated/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <button
                        type="button"
                        onClick={() => (isConnected ? undefined : connectTo(conn.id))}
                        className="flex items-center gap-2 min-w-0 flex-1 text-left"
                      >
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            isConnected
                              ? 'bg-success'
                              : isConnecting
                                ? 'bg-warning animate-pulse'
                                : state?.status === 'error'
                                  ? 'bg-danger'
                                  : 'bg-text-muted'
                          }`}
                        />
                        <span className="text-xs font-medium truncate text-text-primary">
                          {conn.name}
                        </span>
                      </button>

                      <div className="flex items-center gap-0.5 opacity-80 group-hover:opacity-100">
                        {isConnected ? (
                          <button
                            type="button"
                            onClick={() => disconnectFrom(conn.id)}
                            title={t('common.disconnect')}
                            className="p-1 rounded text-text-secondary hover:text-warning hover:bg-surface"
                          >
                            <Unplug className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => connectTo(conn.id)}
                            title={t('common.connect')}
                            className="p-1 rounded text-text-secondary hover:text-accent hover:bg-surface"
                          >
                            <Plug className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openConnectionModal(conn)}
                          title={t('common.edit')}
                          className="p-1 rounded text-text-secondary hover:text-text-primary hover:bg-surface"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteConnection(conn.id)}
                          title={t('common.delete')}
                          className="p-1 rounded text-text-secondary hover:text-danger hover:bg-surface"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-1 flex items-center justify-between text-[10px]">
                      <span className="font-mono uppercase text-text-muted">{conn.driver}</span>
                      <span
                        className={`px-1.5 py-0.2 rounded border text-[10px] font-medium ${ENV_BADGE_CLASS[conn.env]}`}
                      >
                        {envLabel}
                      </span>
                    </div>

                    {state?.status === 'error' && state.error && (
                      <p className="mt-1 text-[11px] text-danger break-words">{state.error}</p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Nesne Gezgini */}
        {activeConnectionId && (
          <div className="p-2.5">
            <div className="px-1 mb-2 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                {t('sidebar.objectExplorer')}
              </span>
              <button
                type="button"
                onClick={() => openDashboardTab(activeConnectionId)}
                className="inline-flex items-center gap-1 text-[11px] text-accent hover:text-accent-hover px-1.5 py-0.5 rounded hover:bg-accent/10"
              >
                <LayoutDashboard className="w-3 h-3" />
                {t('dashboard.tabTitle')}
              </button>
            </div>

            <div className="space-y-1">
              {schemas.map((schema) => {
                const isSchemaOpen = Boolean(expandedSchemas[schema.name]);
                const tables = tablesBySchema[schema.name] ?? [];
                const filteredTables = normalizedQuery
                  ? tables.filter((tb) => tb.name.toLowerCase().includes(normalizedQuery))
                  : tables;

                return (
                  <div key={schema.name}>
                    <button
                      type="button"
                      onClick={() => handleToggleSchema(schema.name)}
                      className="w-full flex items-center gap-1.5 px-1.5 py-1 rounded text-xs font-medium text-text-primary hover:bg-elevated"
                    >
                      {isSchemaOpen ? (
                        <ChevronDown className="w-3.5 h-3.5 text-text-muted" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-text-muted" />
                      )}
                      <span className="truncate">{schema.name}</span>
                      <span className="ml-auto text-[10px] text-text-muted tabular-nums">
                        {filteredTables.length}
                      </span>
                    </button>

                    {isSchemaOpen && (
                      <div className="ml-3 mt-0.5 space-y-0.5 border-l border-border pl-2">
                        {filteredTables.map((tbl) => {
                          const tableKey = `${schema.name}.${tbl.name}`;
                          const isTableOpen = Boolean(expandedTables[tableKey]);
                          const cols = columnsByTable[tableKey] ?? [];

                          return (
                            <div key={tableKey}>
                              <div className="flex items-center group rounded hover:bg-elevated">
                                <button
                                  type="button"
                                  onClick={() => handleToggleTable(schema.name, tbl.name)}
                                  className="p-1 text-text-muted hover:text-text-primary"
                                >
                                  {isTableOpen ? (
                                    <ChevronDown className="w-3 h-3" />
                                  ) : (
                                    <ChevronRight className="w-3 h-3" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    openTableTab(activeConnectionId, schema.name, tbl.name)
                                  }
                                  className="flex-1 flex items-center gap-1.5 py-1 pr-1 text-left text-xs text-text-primary truncate"
                                >
                                  {tbl.type === 'view' ? (
                                    <Eye className="w-3.5 h-3.5 text-fk-cyan shrink-0" />
                                  ) : (
                                    <Table2 className="w-3.5 h-3.5 text-accent shrink-0" />
                                  )}
                                  <span className="truncate">{tbl.name}</span>
                                </button>
                                <div className="hidden group-hover:flex items-center gap-0.5 pr-1">
                                  <button
                                    type="button"
                                    title="SELECT * (100)"
                                    onClick={() => {
                                      const conn = connections.find((c) => c.id === activeConnectionId);
                                      const sql = buildSelectPreviewQuery(
                                        conn?.driver ?? 'sqlite',
                                        schema.name,
                                        tbl.name,
                                      );
                                      openSqlTab(activeConnectionId, sql);
                                    }}
                                    className="p-1 rounded text-text-muted hover:text-pk-gold hover:bg-surface"
                                  >
                                    <Play className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    title={t('tableView.copyCell')}
                                    onClick={() => {
                                      void navigator.clipboard.writeText(tbl.name);
                                      pushToast('info', `${tbl.name} kopyalandı`);
                                    }}
                                    className="p-1 rounded text-text-muted hover:text-text-primary hover:bg-surface"
                                  >
                                    <Copy className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>

                              {isTableOpen && cols.length > 0 && (
                                <ul className="ml-4 my-0.5 space-y-0.5 border-l border-border/70 pl-2">
                                  {cols.map((col) => (
                                    <li
                                      key={col.name}
                                      className="flex items-center justify-between gap-2 py-0.5 px-1 text-[11px] text-text-secondary"
                                    >
                                      <span className="flex items-center gap-1 min-w-0 truncate">
                                        {col.isPrimaryKey && (
                                          <KeyRound className="w-3 h-3 text-pk-gold shrink-0" />
                                        )}
                                        {col.isForeignKey && (
                                          <Link2 className="w-3 h-3 text-fk-cyan shrink-0" />
                                        )}
                                        <span className="truncate font-mono">{col.name}</span>
                                      </span>
                                      <span className="text-[10px] font-mono text-text-muted shrink-0">
                                        {col.dataType}
                                      </span>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
