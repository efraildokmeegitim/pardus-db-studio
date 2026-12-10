import { create } from 'zustand';
import type {
  ColumnInfo,
  ConnectionConfig,
  ForeignKeyInfo,
  QueryResult,
  SchemaInfo,
  TableInfo,
} from '../types/database';
import type { Locale } from '../i18n';
import { buildExplainQuery } from '../utils/sqlExplain';

export type ThemeMode = 'dark' | 'light';

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

export interface QueryHistoryItem {
  id: string;
  connectionName: string;
  sql: string;
  executedAt: string;
  executionTimeMs?: number;
  rowCount?: number;
  error?: string;
}

export interface SqlSnippet {
  id: string;
  title: string;
  sql: string;
  createdAt: string;
}

export interface ConnectionRuntimeState {
  status: 'disconnected' | 'connecting' | 'connected' | 'error';
  serverVersion?: string;
  error?: string;
}

export interface WorkspaceTab {
  id: string;
  type: 'table' | 'sql' | 'diagram' | 'dashboard';
  title: string;
  connectionId: string;
  schema?: string;
  table?: string;
}

export interface SqlTabRuntime {
  sql: string;
  mode?: 'code' | 'visual';
  isRunning: boolean;
  activeQueryId: string | null;
  result: QueryResult | null;
  error: string | null;
}

interface AppState {
  theme: ThemeMode;
  locale: Locale;
  sidebarCollapsed: boolean;
  ribbonCollapsed: boolean;
  searchQuery: string;

  connections: ConnectionConfig[];
  activeConnectionId: string | null;
  connectionStates: Record<string, ConnectionRuntimeState>;

  schemas: SchemaInfo[];
  tablesBySchema: Record<string, TableInfo[]>;
  columnsByTable: Record<string, ColumnInfo[]>;
  foreignKeysBySchema: Record<string, ForeignKeyInfo[]>;

  tabs: WorkspaceTab[];
  activeTabId: string | null;
  sqlTabsState: Record<string, SqlTabRuntime>;
  backgroundTaskCount: number;

  connectionModalOpen: boolean;
  editingConnection: ConnectionConfig | null;
  commandPaletteOpen: boolean;
  backupModalOpen: boolean;
  universalImportOpen: boolean;
  schemaSearchOpen: boolean;
  toasts: ToastItem[];
  queryHistory: QueryHistoryItem[];
  savedSnippets: SqlSnippet[];

  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setLocale: (locale: Locale) => void;
  toggleSidebar: () => void;
  toggleRibbon: () => void;
  setSearchQuery: (q: string) => void;

  openConnectionModal: (editing?: ConnectionConfig | null) => void;
  closeConnectionModal: () => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setBackupModalOpen: (open: boolean) => void;
  setUniversalImportOpen: (open: boolean) => void;
  setSchemaSearchOpen: (open: boolean) => void;
  pushToast: (type: ToastItem['type'], message: string) => void;
  dismissToast: (id: string) => void;
  clearQueryHistory: () => void;
  saveSnippet: (title: string, sql: string) => void;
  deleteSnippet: (id: string) => void;

  loadConnections: () => Promise<void>;
  saveConnection: (config: ConnectionConfig) => Promise<ConnectionConfig>;
  deleteConnection: (id: string) => Promise<void>;
  connectTo: (id: string) => Promise<void>;
  disconnectFrom: (id: string) => Promise<void>;
  createAndConnectSample: () => Promise<void>;

  loadTablesForSchema: (connectionId: string, schema: string) => Promise<void>;
  loadColumnsForTable: (connectionId: string, schema: string, table: string) => Promise<void>;
  openTableTab: (connectionId: string, schema: string, table: string) => Promise<void>;
  openSqlTab: (connectionId?: string, initialSql?: string, initialMode?: 'code' | 'visual') => void;
  openAndRunSqlTab: (connectionId: string, title: string, sql: string) => Promise<void>;
  openDiagramTab: (connectionId?: string, schema?: string) => void;
  openDashboardTab: (connectionId?: string) => void;
  updateSqlText: (tabId: string, sql: string) => void;
  runSqlInTab: (tabId: string, sqlOverride?: string) => Promise<void>;
  runExplainInTab: (tabId: string, sqlOverride?: string) => Promise<void>;
  cancelSqlInTab: (tabId: string) => Promise<void>;
  closeTab: (tabId: string) => void;
  setActiveTab: (tabId: string) => void;
}

function getInitialTheme(): ThemeMode {
  const saved = typeof localStorage !== 'undefined' ? localStorage.getItem('pardus-theme') : null;
  return saved === 'light' ? 'light' : 'dark';
}

function getInitialLocale(): Locale {
  const saved = typeof localStorage !== 'undefined' ? localStorage.getItem('pardus-locale') : null;
  return saved === 'en' ? 'en' : 'tr';
}

function applyThemeClass(theme: ThemeMode): void {
  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }
}

function loadStoredJson<T>(key: string, fallback: T): T {
  if (typeof localStorage === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

applyThemeClass(getInitialTheme());

export const useAppStore = create<AppState>((set, get) => ({
  theme: getInitialTheme(),
  locale: getInitialLocale(),
  sidebarCollapsed: false,
  ribbonCollapsed:
    typeof localStorage !== 'undefined' && localStorage.getItem('pardus-ribbon-collapsed') === '1',
  searchQuery: '',

  connections: [],
  activeConnectionId: null,
  connectionStates: {},

  schemas: [],
  tablesBySchema: {},
  columnsByTable: {},
  foreignKeysBySchema: {},

  tabs: [],
  activeTabId: null,
  sqlTabsState: {},
  backgroundTaskCount: 0,

  connectionModalOpen: false,
  editingConnection: null,
  commandPaletteOpen: false,
  backupModalOpen: false,
  universalImportOpen: false,
  schemaSearchOpen: false,
  toasts: [],
  queryHistory: loadStoredJson<QueryHistoryItem[]>('pardus-query-history', []),
  savedSnippets: loadStoredJson<SqlSnippet[]>('pardus-sql-snippets', []),

  setTheme: (theme) => {
    localStorage.setItem('pardus-theme', theme);
    applyThemeClass(theme);
    set({ theme });
  },

  toggleTheme: () => {
    const next: ThemeMode = get().theme === 'dark' ? 'light' : 'dark';
    get().setTheme(next);
  },

  setLocale: (locale) => {
    localStorage.setItem('pardus-locale', locale);
    set({ locale });
  },

  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),

  toggleRibbon: () =>
    set((s) => {
      const next = !s.ribbonCollapsed;
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('pardus-ribbon-collapsed', next ? '1' : '0');
      }
      return { ribbonCollapsed: next };
    }),

  setSearchQuery: (searchQuery) => set({ searchQuery }),

  openConnectionModal: (editing = null) =>
    set({ connectionModalOpen: true, editingConnection: editing }),

  closeConnectionModal: () => set({ connectionModalOpen: false, editingConnection: null }),

  setCommandPaletteOpen: (commandPaletteOpen) => set({ commandPaletteOpen }),

  setBackupModalOpen: (backupModalOpen) => set({ backupModalOpen }),

  setUniversalImportOpen: (universalImportOpen) => set({ universalImportOpen }),

  setSchemaSearchOpen: (schemaSearchOpen) => set({ schemaSearchOpen }),

  pushToast: (type, message) => {
    const id = crypto.randomUUID();
    set((s) => ({ toasts: [...s.toasts.slice(-4), { id, type, message }] }));
    setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, 3500);
  },

  dismissToast: (id) =>
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  clearQueryHistory: () => {
    localStorage.removeItem('pardus-query-history');
    set({ queryHistory: [] });
  },

  saveSnippet: (title, sql) => {
    const next: SqlSnippet = {
      id: crypto.randomUUID(),
      title: title.trim() || 'SQL Parçacığı',
      sql,
      createdAt: new Date().toISOString(),
    };
    const updated = [next, ...get().savedSnippets];
    localStorage.setItem('pardus-sql-snippets', JSON.stringify(updated));
    set({ savedSnippets: updated });
  },

  deleteSnippet: (id) => {
    const updated = get().savedSnippets.filter((s) => s.id !== id);
    localStorage.setItem('pardus-sql-snippets', JSON.stringify(updated));
    set({ savedSnippets: updated });
  },

  loadConnections: async () => {
    const connections = await window.pardusDb.connections.list();
    set({ connections });
  },

  saveConnection: async (config) => {
    const saved = await window.pardusDb.connections.save(config);
    await get().loadConnections();
    return saved;
  },

  deleteConnection: async (id) => {
    await window.pardusDb.connections.delete(id);
    const { activeConnectionId, tabs } = get();
    const nextTabs = tabs.filter((t) => t.connectionId !== id);
    set({
      activeConnectionId: activeConnectionId === id ? null : activeConnectionId,
      schemas: activeConnectionId === id ? [] : get().schemas,
      tabs: nextTabs,
      activeTabId: nextTabs.some((t) => t.id === get().activeTabId)
        ? get().activeTabId
        : (nextTabs[0]?.id ?? null),
    });
    await get().loadConnections();
  },

  connectTo: async (id) => {
    set((s) => ({
      backgroundTaskCount: s.backgroundTaskCount + 1,
      connectionStates: {
        ...s.connectionStates,
        [id]: { status: 'connecting' },
      },
    }));

    try {
      const { serverVersion } = await window.pardusDb.db.connect(id);
      const schemas = await window.pardusDb.db.listSchemas(id);
      set((s) => ({
        activeConnectionId: id,
        schemas,
        tablesBySchema: {},
        columnsByTable: {},
        foreignKeysBySchema: {},
        connectionStates: {
          ...s.connectionStates,
          [id]: { status: 'connected', serverVersion },
        },
      }));

      if (schemas[0]) {
        await get().loadTablesForSchema(id, schemas[0].name);
      }
    } catch (err) {
      set((s) => ({
        connectionStates: {
          ...s.connectionStates,
          [id]: {
            status: 'error',
            error: err instanceof Error ? err.message : String(err),
          },
        },
      }));
    } finally {
      set((s) => ({ backgroundTaskCount: Math.max(0, s.backgroundTaskCount - 1) }));
    }
  },

  disconnectFrom: async (id) => {
    await window.pardusDb.db.disconnect(id);
    set((s) => ({
      activeConnectionId: s.activeConnectionId === id ? null : s.activeConnectionId,
      schemas: s.activeConnectionId === id ? [] : s.schemas,
      connectionStates: {
        ...s.connectionStates,
        [id]: { status: 'disconnected' },
      },
    }));
  },

  createAndConnectSample: async () => {
    set((s) => ({ backgroundTaskCount: s.backgroundTaskCount + 1 }));
    try {
      const saved = await window.pardusDb.db.createSampleSqlite();
      await get().loadConnections();
      await get().connectTo(saved.id);
      const firstTables = get().tablesBySchema.main ?? [];
      if (firstTables[0]) {
        await get().openTableTab(saved.id, 'main', firstTables[0].name);
      }
    } finally {
      set((s) => ({ backgroundTaskCount: Math.max(0, s.backgroundTaskCount - 1) }));
    }
  },

  loadTablesForSchema: async (connectionId, schema) => {
    set((s) => ({ backgroundTaskCount: s.backgroundTaskCount + 1 }));
    try {
      const [tables, fks] = await Promise.all([
        window.pardusDb.db.listTables(connectionId, schema),
        window.pardusDb.db.getForeignKeys(connectionId, schema),
      ]);
      set((s) => ({
        tablesBySchema: { ...s.tablesBySchema, [schema]: tables },
        foreignKeysBySchema: { ...s.foreignKeysBySchema, [schema]: fks },
      }));

      // Arka planda Monaco IntelliSense için kolonları önbellekle
      void Promise.all(
        tables.slice(0, 40).map(async (tbl) => {
          const key = `${schema}.${tbl.name}`;
          if (!get().columnsByTable[key]) {
            const cols = await window.pardusDb.db
              .getTableColumns(connectionId, schema, tbl.name)
              .catch(() => null);
            if (cols) {
              set((s) => ({
                columnsByTable: { ...s.columnsByTable, [key]: cols },
              }));
            }
          }
        }),
      );
    } finally {
      set((s) => ({ backgroundTaskCount: Math.max(0, s.backgroundTaskCount - 1) }));
    }
  },

  loadColumnsForTable: async (connectionId, schema, table) => {
    const key = `${schema}.${table}`;
    const columns = await window.pardusDb.db.getTableColumns(connectionId, schema, table);
    set((s) => ({
      columnsByTable: { ...s.columnsByTable, [key]: columns },
    }));
  },

  openTableTab: async (connectionId, schema, table) => {
    const tabId = `table:${connectionId}:${schema}.${table}`;
    const existing = get().tabs.find((t) => t.id === tabId);
    if (!existing) {
      const nextTab: WorkspaceTab = {
        id: tabId,
        type: 'table',
        title: table,
        connectionId,
        schema,
        table,
      };
      set((s) => ({
        tabs: [...s.tabs, nextTab],
        activeTabId: tabId,
      }));
    } else {
      set({ activeTabId: tabId });
    }

    const key = `${schema}.${table}`;
    if (!get().columnsByTable[key]) {
      await get().loadColumnsForTable(connectionId, schema, table);
    }
  },

  openDiagramTab: (connectionId, schema) => {
    const targetConnId = connectionId ?? get().activeConnectionId;
    if (!targetConnId) return;
    const targetSchema = schema ?? get().schemas[0]?.name ?? 'main';
    const tabId = `diagram:${targetConnId}:${targetSchema}`;
    const existing = get().tabs.find((t) => t.id === tabId);
    if (existing) {
      set({ activeTabId: tabId });
      return;
    }
    const nextTab: WorkspaceTab = {
      id: tabId,
      type: 'diagram',
      title: `ER: ${targetSchema}`,
      connectionId: targetConnId,
      schema: targetSchema,
    };
    set((s) => ({
      tabs: [...s.tabs, nextTab],
      activeTabId: tabId,
    }));
  },

  openDashboardTab: (connectionId) => {
    const targetConnId = connectionId ?? get().activeConnectionId;
    if (!targetConnId) return;
    const conn = get().connections.find((c) => c.id === targetConnId);
    const tabId = `dashboard:${targetConnId}`;
    const existing = get().tabs.find((t) => t.id === tabId);
    if (existing) {
      set({ activeTabId: tabId });
      return;
    }
    const nextTab: WorkspaceTab = {
      id: tabId,
      type: 'dashboard',
      title: conn ? conn.name : 'Özet',
      connectionId: targetConnId,
    };
    set((s) => ({
      tabs: [...s.tabs, nextTab],
      activeTabId: tabId,
    }));
  },

  openSqlTab: (connectionId, initialSql = '', initialMode = 'code') => {
    const targetConnId = connectionId ?? get().activeConnectionId;
    if (!targetConnId) return;
    const sqlCount = get().tabs.filter((t) => t.type === 'sql').length + 1;
    const tabId = `sql:${crypto.randomUUID()}`;
    const nextTab: WorkspaceTab = {
      id: tabId,
      type: 'sql',
      title: initialMode === 'visual' ? `Görsel SQL ${sqlCount}` : `SQL ${sqlCount}`,
      connectionId: targetConnId,
    };
    set((s) => ({
      tabs: [...s.tabs, nextTab],
      activeTabId: tabId,
      sqlTabsState: {
        ...s.sqlTabsState,
        [tabId]: {
          sql: initialSql,
          mode: initialMode,
          isRunning: false,
          activeQueryId: null,
          result: null,
          error: null,
        },
      },
    }));
  },

  openAndRunSqlTab: async (connectionId, title, sql) => {
    const tabId = `sql:${crypto.randomUUID()}`;
    const nextTab: WorkspaceTab = {
      id: tabId,
      type: 'sql',
      title,
      connectionId,
    };
    set((s) => ({
      tabs: [...s.tabs, nextTab],
      activeTabId: tabId,
      sqlTabsState: {
        ...s.sqlTabsState,
        [tabId]: {
          sql,
          mode: 'code',
          isRunning: false,
          activeQueryId: null,
          result: null,
          error: null,
        },
      },
    }));
    await get().runSqlInTab(tabId, sql);
  },

  updateSqlText: (tabId, sql) => {
    set((s) => {
      const prev = s.sqlTabsState[tabId] ?? {
        sql: '',
        isRunning: false,
        activeQueryId: null,
        result: null,
        error: null,
      };
      return {
        sqlTabsState: {
          ...s.sqlTabsState,
          [tabId]: { ...prev, sql },
        },
      };
    });
  },

  runSqlInTab: async (tabId, sqlOverride) => {
    const tab = get().tabs.find((t) => t.id === tabId);
    const state = get().sqlTabsState[tabId];
    if (!tab || !state) return;

    const sqlToRun = (sqlOverride ?? state.sql).trim();
    if (!sqlToRun) return;

    const queryId = crypto.randomUUID();
    set((s) => ({
      backgroundTaskCount: s.backgroundTaskCount + 1,
      sqlTabsState: {
        ...s.sqlTabsState,
        [tabId]: {
          ...state,
          isRunning: true,
          activeQueryId: queryId,
          error: null,
        },
      },
    }));

    const connName =
      get().connections.find((c) => c.id === tab.connectionId)?.name ?? tab.connectionId;

    try {
      const result = await window.pardusDb.db.executeQuery(tab.connectionId, queryId, sqlToRun);
      const historyItem: QueryHistoryItem = {
        id: queryId,
        connectionName: connName,
        sql: sqlToRun,
        executedAt: new Date().toISOString(),
        executionTimeMs: result.executionTimeMs,
        rowCount: result.rowCount,
      };
      const nextHistory = [historyItem, ...get().queryHistory].slice(0, 100);
      localStorage.setItem('pardus-query-history', JSON.stringify(nextHistory));

      set((s) => ({
        queryHistory: nextHistory,
        sqlTabsState: {
          ...s.sqlTabsState,
          [tabId]: {
            ...(s.sqlTabsState[tabId] ?? state),
            isRunning: false,
            activeQueryId: null,
            result,
            error: null,
          },
        },
      }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const historyItem: QueryHistoryItem = {
        id: queryId,
        connectionName: connName,
        sql: sqlToRun,
        executedAt: new Date().toISOString(),
        error: msg,
      };
      const nextHistory = [historyItem, ...get().queryHistory].slice(0, 100);
      localStorage.setItem('pardus-query-history', JSON.stringify(nextHistory));

      set((s) => ({
        queryHistory: nextHistory,
        sqlTabsState: {
          ...s.sqlTabsState,
          [tabId]: {
            ...(s.sqlTabsState[tabId] ?? state),
            isRunning: false,
            activeQueryId: null,
            error: msg,
          },
        },
      }));
    } finally {
      set((s) => ({ backgroundTaskCount: Math.max(0, s.backgroundTaskCount - 1) }));
    }
  },

  runExplainInTab: async (tabId, sqlOverride) => {
    const tab = get().tabs.find((t) => t.id === tabId);
    const state = get().sqlTabsState[tabId];
    if (!tab || !state) return;
    const rawSql = (sqlOverride ?? state.sql).trim();
    if (!rawSql) return;

    const conn = get().connections.find((c) => c.id === tab.connectionId);
    const explainSql = buildExplainQuery(conn?.driver ?? 'sqlite', rawSql);
    await get().runSqlInTab(tabId, explainSql);
  },

  cancelSqlInTab: async (tabId) => {
    const tab = get().tabs.find((t) => t.id === tabId);
    const state = get().sqlTabsState[tabId];
    if (!tab || !state?.activeQueryId) return;
    await window.pardusDb.db.cancelQuery(tab.connectionId, state.activeQueryId);
    set((s) => ({
      sqlTabsState: {
        ...s.sqlTabsState,
        [tabId]: {
          ...(s.sqlTabsState[tabId] ?? state),
          isRunning: false,
          activeQueryId: null,
          error: 'Sorgu kullanıcı tarafından iptal edildi.',
        },
      },
    }));
  },

  closeTab: (tabId) => {
    set((s) => {
      const next = s.tabs.filter((t) => t.id !== tabId);
      const nextActive =
        s.activeTabId === tabId ? (next[next.length - 1]?.id ?? null) : s.activeTabId;
      return { tabs: next, activeTabId: nextActive };
    });
  },

  setActiveTab: (activeTabId) => set({ activeTabId }),
}));
