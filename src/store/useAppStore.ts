import { create } from 'zustand';
import type {
  ColumnInfo,
  ConnectionConfig,
  ForeignKeyInfo,
  SchemaInfo,
  TableInfo,
} from '../types/database';
import type { Locale } from '../i18n';

export type ThemeMode = 'dark' | 'light';

export interface ConnectionRuntimeState {
  status: 'disconnected' | 'connecting' | 'connected' | 'error';
  serverVersion?: string;
  error?: string;
}

export interface WorkspaceTab {
  id: string;
  type: 'table' | 'sql' | 'diagram';
  title: string;
  connectionId: string;
  schema?: string;
  table?: string;
}

interface AppState {
  theme: ThemeMode;
  locale: Locale;
  sidebarCollapsed: boolean;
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
  backgroundTaskCount: number;

  connectionModalOpen: boolean;
  editingConnection: ConnectionConfig | null;

  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setLocale: (locale: Locale) => void;
  toggleSidebar: () => void;
  setSearchQuery: (q: string) => void;

  openConnectionModal: (editing?: ConnectionConfig | null) => void;
  closeConnectionModal: () => void;

  loadConnections: () => Promise<void>;
  saveConnection: (config: ConnectionConfig) => Promise<ConnectionConfig>;
  deleteConnection: (id: string) => Promise<void>;
  connectTo: (id: string) => Promise<void>;
  disconnectFrom: (id: string) => Promise<void>;
  createAndConnectSample: () => Promise<void>;

  loadTablesForSchema: (connectionId: string, schema: string) => Promise<void>;
  loadColumnsForTable: (connectionId: string, schema: string, table: string) => Promise<void>;
  openTableTab: (connectionId: string, schema: string, table: string) => Promise<void>;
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

applyThemeClass(getInitialTheme());

export const useAppStore = create<AppState>((set, get) => ({
  theme: getInitialTheme(),
  locale: getInitialLocale(),
  sidebarCollapsed: false,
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
  backgroundTaskCount: 0,

  connectionModalOpen: false,
  editingConnection: null,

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

  setSearchQuery: (searchQuery) => set({ searchQuery }),

  openConnectionModal: (editing = null) =>
    set({ connectionModalOpen: true, editingConnection: editing }),

  closeConnectionModal: () => set({ connectionModalOpen: false, editingConnection: null }),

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
