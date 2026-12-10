import type {
  ColumnInfo,
  ConnectionConfig,
  ConnectionTestResult,
  ForeignKeyInfo,
  QueryResult,
  SchemaInfo,
  TableInfo,
} from '../../../src/types/database';

export interface DatabaseDriver {
  connect(config: ConnectionConfig): Promise<{ serverVersion: string }>;
  disconnect(): Promise<void>;
  testConnection(config: ConnectionConfig): Promise<ConnectionTestResult>;
  listSchemas(): Promise<SchemaInfo[]>;
  listTables(schema: string): Promise<TableInfo[]>;
  getTableColumns(schema: string, table: string): Promise<ColumnInfo[]>;
  getForeignKeys(schema: string): Promise<ForeignKeyInfo[]>;
  executeQuery(queryId: string, sql: string, params?: unknown[]): Promise<QueryResult>;
  cancelQuery(queryId: string): Promise<boolean>;
}
