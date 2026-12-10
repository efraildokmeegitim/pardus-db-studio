import mssql, { type config as MssqlConfig, type ConnectionPool, type Request } from 'mssql';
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
} from '../../../src/types/database';
import { escapeIdentifier, qualifyTableName } from './escaping';
import type { DatabaseDriver } from './types';

function buildMssqlConfig(config: ConnectionConfig): MssqlConfig {
  return {
    server: config.host || 'localhost',
    port: config.port || 1433,
    database: config.database || 'master',
    user: config.username || 'sa',
    password: config.password || '',
    connectionTimeout: 5000,
    requestTimeout: 60000,
    options: {
      encrypt: Boolean(config.ssl),
      trustServerCertificate: true,
    },
  };
}

export class MssqlDriver implements DatabaseDriver {
  private pool: ConnectionPool | null = null;
  private activeRequests = new Map<string, Request>();

  async connect(config: ConnectionConfig): Promise<{ serverVersion: string }> {
    this.pool = await new mssql.ConnectionPool(buildMssqlConfig(config)).connect();
    const res = await this.pool.request().query<{ version: string }>('SELECT @@VERSION AS version');
    const firstLine = (res.recordset[0]?.version ?? 'SQL Server').split('\n')[0] || 'SQL Server';
    return { serverVersion: firstLine.trim() };
  }

  async disconnect(): Promise<void> {
    if (this.pool) {
      await this.pool.close();
      this.pool = null;
    }
  }

  async testConnection(config: ConnectionConfig): Promise<ConnectionTestResult> {
    const started = performance.now();
    let tempPool: ConnectionPool | null = null;
    try {
      tempPool = await new mssql.ConnectionPool(buildMssqlConfig(config)).connect();
      const res = await tempPool.request().query<{ version: string }>('SELECT @@VERSION AS version');
      const firstLine = (res.recordset[0]?.version ?? 'SQL Server').split('\n')[0] || 'SQL Server';
      return {
        success: true,
        latencyMs: Math.max(1, Math.round(performance.now() - started)),
        serverVersion: firstLine.trim(),
      };
    } catch (err) {
      return {
        success: false,
        latencyMs: Math.max(1, Math.round(performance.now() - started)),
        error: err instanceof Error ? err.message : String(err),
      };
    } finally {
      await tempPool?.close().catch(() => undefined);
    }
  }

  private getPool(): ConnectionPool {
    if (!this.pool) {
      throw new Error('MSSQL bağlantısı açık değil');
    }
    return this.pool;
  }

  async listSchemas(): Promise<SchemaInfo[]> {
    const pool = this.getPool();
    const res = await pool.request().query<{ name: string }>(
      `SELECT name
       FROM sys.schemas
       WHERE name NOT IN ('sys', 'INFORMATION_SCHEMA', 'guest')
         AND name NOT LIKE 'db_%'
       ORDER BY CASE WHEN name = 'dbo' THEN 0 ELSE 1 END, name ASC`,
    );
    return res.recordset.map((r) => ({ name: r.name }));
  }

  async listTables(schema: string): Promise<TableInfo[]> {
    const pool = this.getPool();
    const req = pool.request();
    req.input('schema', mssql.NVarChar, schema);
    const res = await req.query<{ table_name: string; table_type: string }>(
      `SELECT TABLE_NAME AS table_name, TABLE_TYPE AS table_type
       FROM INFORMATION_SCHEMA.TABLES
       WHERE TABLE_SCHEMA = @schema
       ORDER BY TABLE_TYPE ASC, TABLE_NAME ASC`,
    );
    return res.recordset.map((r) => ({
      schema,
      name: r.table_name,
      type: r.table_type === 'VIEW' ? 'view' : 'table',
    }));
  }

  async getTableColumns(schema: string, table: string): Promise<ColumnInfo[]> {
    const pool = this.getPool();
    const req = pool.request();
    req.input('schema', mssql.NVarChar, schema);
    req.input('table', mssql.NVarChar, table);

    const colsRes = await req.query<{
      COLUMN_NAME: string;
      DATA_TYPE: string;
      IS_NULLABLE: string;
      COLUMN_DEFAULT: string | null;
      CHARACTER_MAXIMUM_LENGTH: number | null;
      IS_PK: number;
      IS_IDENTITY: number;
    }>(
      `SELECT
         c.COLUMN_NAME,
         c.DATA_TYPE,
         c.IS_NULLABLE,
         c.COLUMN_DEFAULT,
         c.CHARACTER_MAXIMUM_LENGTH,
         CASE WHEN EXISTS (
           SELECT 1
           FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS tc
           JOIN INFORMATION_SCHEMA.KEY_COLUMN_USAGE kcu
             ON tc.CONSTRAINT_NAME = kcu.CONSTRAINT_NAME
            AND tc.TABLE_SCHEMA = kcu.TABLE_SCHEMA
           WHERE tc.CONSTRAINT_TYPE = 'PRIMARY KEY'
             AND tc.TABLE_SCHEMA = c.TABLE_SCHEMA
             AND tc.TABLE_NAME = c.TABLE_NAME
             AND kcu.COLUMN_NAME = c.COLUMN_NAME
         ) THEN 1 ELSE 0 END AS IS_PK,
         COLUMNPROPERTY(OBJECT_ID(QUOTENAME(c.TABLE_SCHEMA) + '.' + QUOTENAME(c.TABLE_NAME)), c.COLUMN_NAME, 'IsIdentity') AS IS_IDENTITY
       FROM INFORMATION_SCHEMA.COLUMNS c
       WHERE c.TABLE_SCHEMA = @schema AND c.TABLE_NAME = @table
       ORDER BY c.ORDINAL_POSITION ASC`,
    );

    const fks = await this.getForeignKeys(schema);
    const fkMap = new Map<string, ForeignKeyInfo>();
    for (const fk of fks) {
      if (fk.sourceTable === table) {
        fkMap.set(fk.sourceColumn, fk);
      }
    }

    return colsRes.recordset.map((col) => {
      const fk = fkMap.get(col.COLUMN_NAME);
      const isPk = col.IS_PK === 1;
      const typeLabel =
        col.CHARACTER_MAXIMUM_LENGTH && col.CHARACTER_MAXIMUM_LENGTH > 0
          ? `${col.DATA_TYPE}(${col.CHARACTER_MAXIMUM_LENGTH})`
          : col.DATA_TYPE;

      return {
        name: col.COLUMN_NAME,
        dataType: typeLabel.toUpperCase(),
        nullable: col.IS_NULLABLE === 'YES',
        defaultValue: col.COLUMN_DEFAULT,
        isPrimaryKey: isPk,
        isForeignKey: Boolean(fk),
        isUnique: isPk,
        isAutoIncrement: col.IS_IDENTITY === 1,
        references: fk
          ? {
              constraintName: fk.name,
              targetSchema: fk.targetSchema,
              targetTable: fk.targetTable,
              targetColumn: fk.targetColumn,
              onDelete: fk.onDelete,
              onUpdate: fk.onUpdate,
            }
          : undefined,
      };
    });
  }

  async getForeignKeys(schema: string): Promise<ForeignKeyInfo[]> {
    const pool = this.getPool();
    const req = pool.request();
    req.input('schema', mssql.NVarChar, schema);
    const res = await req.query<{
      constraint_name: string;
      source_table: string;
      source_column: string;
      target_schema: string;
      target_table: string;
      target_column: string;
      delete_rule: string;
      update_rule: string;
    }>(
      `SELECT
         fk.name AS constraint_name,
         tp.name AS source_table,
         cp.name AS source_column,
         sr.name AS target_schema,
         tr.name AS target_table,
         cr.name AS target_column,
         fk.delete_referential_action_desc AS delete_rule,
         fk.update_referential_action_desc AS update_rule
       FROM sys.foreign_keys fk
       JOIN sys.foreign_key_columns fkc ON fk.object_id = fkc.constraint_object_id
       JOIN sys.tables tp ON fkc.parent_object_id = tp.object_id
       JOIN sys.schemas sp ON tp.schema_id = sp.schema_id
       JOIN sys.columns cp ON fkc.parent_object_id = cp.object_id AND fkc.parent_column_id = cp.column_id
       JOIN sys.tables tr ON fkc.referenced_object_id = tr.object_id
       JOIN sys.schemas sr ON tr.schema_id = sr.schema_id
       JOIN sys.columns cr ON fkc.referenced_object_id = cr.object_id AND fkc.referenced_column_id = cr.column_id
       WHERE sp.name = @schema`,
    );

    return res.recordset.map((r) => ({
      name: r.constraint_name,
      sourceSchema: schema,
      sourceTable: r.source_table,
      sourceColumn: r.source_column,
      targetSchema: r.target_schema,
      targetTable: r.target_table,
      targetColumn: r.target_column,
      onDelete: r.delete_rule.replace('_', ' '),
      onUpdate: r.update_rule.replace('_', ' '),
    }));
  }

  async executeQuery(queryId: string, sql: string, params: unknown[] = []): Promise<QueryResult> {
    const pool = this.getPool();
    const started = performance.now();
    const req = pool.request();
    params.forEach((val, i) => req.input(`p${i}`, val));
    this.activeRequests.set(queryId, req);

    try {
      const res = await req.query(sql);
      const rows = (res.recordset ?? []) as Record<string, unknown>[];
      const colNames = rows.length > 0 ? Object.keys(rows[0]) : [];
      return {
        queryId,
        columns: colNames.map((name) => ({ name })),
        rows,
        rowCount: rows.length,
        affectedRows: res.rowsAffected?.[0],
        executionTimeMs: Math.max(1, Math.round(performance.now() - started)),
      };
    } finally {
      this.activeRequests.delete(queryId);
    }
  }

  async cancelQuery(queryId: string): Promise<boolean> {
    const req = this.activeRequests.get(queryId);
    if (!req) return false;
    req.cancel();
    return true;
  }

  async fetchTableRows(
    schema: string,
    table: string,
    options: TableRowsOptions,
  ): Promise<TableRowsResult> {
    const pool = this.getPool();
    const started = performance.now();
    const qualified = qualifyTableName('mssql', schema, table);
    const cols = await this.getTableColumns(schema, table);

    const req = pool.request();
    let whereSql = '';
    const filter = options.filterText?.trim();
    if (filter && cols.length > 0) {
      req.input('filter', mssql.NVarChar, `%${filter}%`);
      const clauses = cols.map(
        (c) => `CAST(${escapeIdentifier('mssql', c.name)} AS NVARCHAR(MAX)) LIKE @filter`,
      );
      whereSql = `WHERE (${clauses.join(' OR ')})`;
    }

    const countRes = await req.query<{ total: number }>(
      `SELECT COUNT(*) AS total FROM ${qualified} ${whereSql}`,
    );
    const totalCount = Number(countRes.recordset[0]?.total ?? 0);

    const orderCol =
      options.orderBy && cols.some((c) => c.name === options.orderBy)
        ? escapeIdentifier('mssql', options.orderBy)
        : cols[0]
          ? escapeIdentifier('mssql', cols[0].name)
          : '(SELECT NULL)';
    const dir = options.orderDir === 'DESC' ? 'DESC' : 'ASC';

    const limit = Math.max(1, Math.min(options.limit || 500, 2000));
    const offset = Math.max(0, options.offset || 0);
    req.input('offset', mssql.Int, offset);
    req.input('limit', mssql.Int, limit);

    const dataRes = await req.query(
      `SELECT * FROM ${qualified} ${whereSql} ORDER BY ${orderCol} ${dir} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
    );

    return {
      columns: cols.map((c) => ({ name: c.name, dataType: c.dataType })),
      rows: (dataRes.recordset ?? []) as Record<string, unknown>[],
      totalCount,
      limit,
      offset,
      executionTimeMs: Math.max(1, Math.round(performance.now() - started)),
    };
  }

  async updateCell(
    schema: string,
    table: string,
    pkColumn: string,
    pkValue: unknown,
    targetColumn: string,
    newValue: unknown,
  ): Promise<number> {
    const pool = this.getPool();
    const qualified = qualifyTableName('mssql', schema, table);
    const req = pool.request();
    req.input('val', newValue);
    req.input('pk', pkValue);
    const sql = `UPDATE ${qualified} SET ${escapeIdentifier('mssql', targetColumn)} = @val WHERE ${escapeIdentifier('mssql', pkColumn)} = @pk`;
    const res = await req.query(sql);
    return Number(res.rowsAffected?.[0] ?? 0);
  }

  async insertRow(
    schema: string,
    table: string,
    values: Record<string, unknown>,
  ): Promise<number> {
    const pool = this.getPool();
    const qualified = qualifyTableName('mssql', schema, table);
    const entries = Object.entries(values).filter(([, v]) => v !== undefined);
    if (entries.length === 0) {
      const res = await pool.request().query(`INSERT INTO ${qualified} DEFAULT VALUES`);
      return Number(res.rowsAffected?.[0] ?? 0);
    }
    const req = pool.request();
    const colsSql = entries.map(([k]) => escapeIdentifier('mssql', k)).join(', ');
    const placeholders = entries
      .map(([, v], i) => {
        req.input(`v${i}`, v);
        return `@v${i}`;
      })
      .join(', ');
    const res = await req.query(`INSERT INTO ${qualified} (${colsSql}) VALUES (${placeholders})`);
    return Number(res.rowsAffected?.[0] ?? 0);
  }

  async deleteRows(
    schema: string,
    table: string,
    pkColumn: string,
    pkValues: unknown[],
  ): Promise<number> {
    if (pkValues.length === 0) return 0;
    const pool = this.getPool();
    const qualified = qualifyTableName('mssql', schema, table);
    const req = pool.request();
    const placeholders = pkValues
      .map((v, i) => {
        req.input(`pk${i}`, v);
        return `@pk${i}`;
      })
      .join(', ');
    const sql = `DELETE FROM ${qualified} WHERE ${escapeIdentifier('mssql', pkColumn)} IN (${placeholders})`;
    const res = await req.query(sql);
    return Number(res.rowsAffected?.[0] ?? 0);
  }
}
