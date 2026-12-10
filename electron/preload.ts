import { contextBridge, ipcRenderer } from 'electron';
import type {
  ColumnInfo,
  ConnectionConfig,
  ConnectionTestResult,
  ForeignKeyInfo,
  QueryResult,
  SchemaInfo,
  TableInfo,
} from '../src/types/database';

export interface PardusDbApi {
  connections: {
    list: () => Promise<ConnectionConfig[]>;
    save: (config: ConnectionConfig) => Promise<ConnectionConfig>;
    delete: (id: string) => Promise<boolean>;
    test: (config: ConnectionConfig) => Promise<ConnectionTestResult>;
  };
  db: {
    connect: (id: string) => Promise<{ serverVersion: string }>;
    disconnect: (id: string) => Promise<boolean>;
    listSchemas: (connectionId: string) => Promise<SchemaInfo[]>;
    listTables: (connectionId: string, schema: string) => Promise<TableInfo[]>;
    getTableColumns: (
      connectionId: string,
      schema: string,
      table: string,
    ) => Promise<ColumnInfo[]>;
    getForeignKeys: (connectionId: string, schema: string) => Promise<ForeignKeyInfo[]>;
    executeQuery: (
      connectionId: string,
      queryId: string,
      sql: string,
      params?: unknown[],
    ) => Promise<QueryResult>;
    cancelQuery: (connectionId: string, queryId: string) => Promise<boolean>;
    createSampleSqlite: () => Promise<ConnectionConfig>;
  };
  dialog: {
    openSqliteFile: () => Promise<string | null>;
    saveSqliteFile: () => Promise<string | null>;
  };
}

const api: PardusDbApi = {
  connections: {
    list: () => ipcRenderer.invoke('connections:list'),
    save: (config) => ipcRenderer.invoke('connections:save', config),
    delete: (id) => ipcRenderer.invoke('connections:delete', id),
    test: (config) => ipcRenderer.invoke('connections:test', config),
  },
  db: {
    connect: (id) => ipcRenderer.invoke('db:connect', id),
    disconnect: (id) => ipcRenderer.invoke('db:disconnect', id),
    listSchemas: (connectionId) => ipcRenderer.invoke('db:listSchemas', connectionId),
    listTables: (connectionId, schema) => ipcRenderer.invoke('db:listTables', connectionId, schema),
    getTableColumns: (connectionId, schema, table) =>
      ipcRenderer.invoke('db:getTableColumns', connectionId, schema, table),
    getForeignKeys: (connectionId, schema) =>
      ipcRenderer.invoke('db:getForeignKeys', connectionId, schema),
    executeQuery: (connectionId, queryId, sql, params) =>
      ipcRenderer.invoke('db:executeQuery', connectionId, queryId, sql, params),
    cancelQuery: (connectionId, queryId) =>
      ipcRenderer.invoke('db:cancelQuery', connectionId, queryId),
    createSampleSqlite: () => ipcRenderer.invoke('db:createSampleSqlite'),
  },
  dialog: {
    openSqliteFile: () => ipcRenderer.invoke('dialog:openSqliteFile'),
    saveSqliteFile: () => ipcRenderer.invoke('dialog:saveSqliteFile'),
  },
};

contextBridge.exposeInMainWorld('pardusDb', api);
