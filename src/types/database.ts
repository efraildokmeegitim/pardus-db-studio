export type DbDriverType = 'sqlite' | 'postgres' | 'mysql' | 'mssql';

export type ConnectionEnv = 'local' | 'staging' | 'production';

export interface ConnectionConfig {
  id: string;
  name: string;
  driver: DbDriverType;
  env: ConnectionEnv;
  host?: string;
  port?: number;
  database?: string;
  username?: string;
  password?: string;
  hasPassword?: boolean;
  filePath?: string;
  ssl?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ConnectionTestResult {
  success: boolean;
  latencyMs: number;
  serverVersion?: string;
  error?: string;
}

export interface SchemaInfo {
  name: string;
}

export interface TableInfo {
  schema: string;
  name: string;
  type: 'table' | 'view';
  rowCountEstimate?: number;
}

export interface ForeignKeyReference {
  constraintName: string;
  targetSchema: string;
  targetTable: string;
  targetColumn: string;
  onDelete: string;
  onUpdate: string;
}

export interface ColumnInfo {
  name: string;
  dataType: string;
  nullable: boolean;
  defaultValue: string | null;
  isPrimaryKey: boolean;
  isForeignKey: boolean;
  isUnique: boolean;
  isAutoIncrement: boolean;
  references?: ForeignKeyReference;
}

export interface ForeignKeyInfo {
  name: string;
  sourceSchema: string;
  sourceTable: string;
  sourceColumn: string;
  targetSchema: string;
  targetTable: string;
  targetColumn: string;
  onDelete: string;
  onUpdate: string;
}

export interface QueryColumn {
  name: string;
  dataType?: string;
}

export interface QueryResult {
  queryId: string;
  columns: QueryColumn[];
  rows: Record<string, unknown>[];
  rowCount: number;
  affectedRows?: number;
  executionTimeMs: number;
  truncated?: boolean;
}

export interface TableRowsOptions {
  limit: number;
  offset: number;
  orderBy?: string;
  orderDir?: 'ASC' | 'DESC';
  filterText?: string;
}

export interface TableRowsResult {
  columns: QueryColumn[];
  rows: Record<string, unknown>[];
  totalCount: number;
  limit: number;
  offset: number;
  executionTimeMs: number;
}

export interface TransferTableSummary {
  schema: string;
  name: string;
  rowCount: number;
}

export interface TransferResult {
  tablesTransferred: number;
  rowsTransferred: number;
  errors: string[];
}

export type WorkerAction =
  | 'testConnection'
  | 'connect'
  | 'disconnect'
  | 'listSchemas'
  | 'listTables'
  | 'getTableColumns'
  | 'getForeignKeys'
  | 'executeQuery'
  | 'cancelQuery'
  | 'createSampleSqlite'
  | 'fetchTableRows'
  | 'updateCell'
  | 'insertRow'
  | 'deleteRows'
  | 'inspectSqliteFile'
  | 'transferFromSqlite'
  | 'exportToSqliteFile'
  | 'listTablesForConfig'
  | 'transferBetweenConnections';

export interface WorkerRequest {
  requestId: string;
  action: WorkerAction;
  connectionId?: string;
  config?: ConnectionConfig;
  schema?: string;
  table?: string;
  sql?: string;
  params?: unknown[];
  queryId?: string;
  filePath?: string;
  options?: TableRowsOptions;
  pkColumn?: string;
  pkValue?: unknown;
  pkValues?: unknown[];
  targetColumn?: string;
  newValue?: unknown;
  values?: Record<string, unknown>;
  tableNames?: string[];
  targetSchema?: string;
  targetDriver?: DbDriverType;
  createIfMissing?: boolean;
}

export interface WorkerResponse<T = unknown> {
  requestId: string;
  ok: boolean;
  data?: T;
  error?: string;
}
