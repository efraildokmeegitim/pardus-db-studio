import { contextBridge, ipcRenderer } from 'electron';
import type {
  ColumnInfo,
  ConnectionConfig,
  ConnectionTestResult,
  ForeignKeyInfo,
  QueryResult,
  SchemaInfo,
  TableInfo,
  TableRowsOptions,
  TableRowsResult,
  TransferResult,
  TransferTableSummary,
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
    fetchTableRows: (
      connectionId: string,
      schema: string,
      table: string,
      options: TableRowsOptions,
    ) => Promise<TableRowsResult>;
    updateCell: (
      connectionId: string,
      schema: string,
      table: string,
      pkColumn: string,
      pkValue: unknown,
      targetColumn: string,
      newValue: unknown,
    ) => Promise<number>;
    insertRow: (
      connectionId: string,
      schema: string,
      table: string,
      values: Record<string, unknown>,
    ) => Promise<number>;
    deleteRows: (
      connectionId: string,
      schema: string,
      table: string,
      pkColumn: string,
      pkValues: unknown[],
    ) => Promise<number>;
    inspectSqliteFile: (filePath: string) => Promise<TransferTableSummary[]>;
    transferFromSqlite: (
      filePath: string,
      targetConnectionId: string,
      targetSchema: string,
      tableNames: string[],
      createIfMissing?: boolean,
    ) => Promise<TransferResult>;
    exportToSqliteFile: (
      sourceConnectionId: string,
      sourceSchema: string,
      tableNames: string[],
      targetFilePath: string,
    ) => Promise<TransferResult>;
    listTablesForConnection: (sourceConnectionId: string) => Promise<TransferTableSummary[]>;
    transferFromConnection: (
      sourceConnectionId: string,
      sourceSchema: string,
      targetConnectionId: string,
      targetSchema: string,
      tableNames: string[],
      createIfMissing?: boolean,
    ) => Promise<TransferResult>;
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
    fetchTableRows: (connectionId, schema, table, options) =>
      ipcRenderer.invoke('db:fetchTableRows', connectionId, schema, table, options),
    updateCell: (connectionId, schema, table, pkColumn, pkValue, targetColumn, newValue) =>
      ipcRenderer.invoke('db:updateCell', connectionId, schema, table, pkColumn, pkValue, targetColumn, newValue),
    insertRow: (connectionId, schema, table, values) =>
      ipcRenderer.invoke('db:insertRow', connectionId, schema, table, values),
    deleteRows: (connectionId, schema, table, pkColumn, pkValues) =>
      ipcRenderer.invoke('db:deleteRows', connectionId, schema, table, pkColumn, pkValues),
    inspectSqliteFile: (filePath) => ipcRenderer.invoke('db:inspectSqliteFile', filePath),
    transferFromSqlite: (filePath, targetConnectionId, targetSchema, tableNames, createIfMissing) =>
      ipcRenderer.invoke(
        'db:transferFromSqlite',
        filePath,
        targetConnectionId,
        targetSchema,
        tableNames,
        createIfMissing,
      ),
    exportToSqliteFile: (sourceConnectionId, sourceSchema, tableNames, targetFilePath) =>
      ipcRenderer.invoke(
        'db:exportToSqliteFile',
        sourceConnectionId,
        sourceSchema,
        tableNames,
        targetFilePath,
      ),
    listTablesForConnection: (sourceConnectionId) =>
      ipcRenderer.invoke('db:listTablesForConnection', sourceConnectionId),
    transferFromConnection: (
      sourceConnectionId,
      sourceSchema,
      targetConnectionId,
      targetSchema,
      tableNames,
      createIfMissing,
    ) =>
      ipcRenderer.invoke(
        'db:transferFromConnection',
        sourceConnectionId,
        sourceSchema,
        targetConnectionId,
        targetSchema,
        tableNames,
        createIfMissing,
      ),
    createSampleSqlite: () => ipcRenderer.invoke('db:createSampleSqlite'),
  },
  dialog: {
    openSqliteFile: () => ipcRenderer.invoke('dialog:openSqliteFile'),
    saveSqliteFile: () => ipcRenderer.invoke('dialog:saveSqliteFile'),
  },
};

contextBridge.exposeInMainWorld('pardusDb', api);
