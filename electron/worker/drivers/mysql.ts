import mysql, { type FieldPacket, type Pool, type PoolOptions, type ResultSetHeader } from 'mysql2/promise';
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

function buildMysqlOptions(config: ConnectionConfig): PoolOptions {
  return {
    host: config.host || 'localhost',
    port: config.port || 3306,
    database: config.database || undefined,
    user: config.username || 'root',
    password: config.password,
    connectTimeout: 5000,
    waitForConnections: true,
    connectionLimit: 6,
    ssl: config.ssl ? { rejectUnauthorized: false } : undefined,
  };
}

export class MysqlDriver implements DatabaseDriver {
  private pool: Pool | null = null;
  private activeThreadIds = new Map<string, number>();

  async connect(config: ConnectionConfig): Promise<{ serverVersion: string }> {
    this.pool = mysql.createPool(buildMysqlOptions(config));
    const [rows] = await this.pool.query('SELECT VERSION() AS version');
    const first = (rows as Array<{ version: string }>)[0];
    return {
      serverVersion: `MySQL ${first?.version ?? ''}`.trim(),
    };
  }

  async disconnect(): Promise<void> {
    if (this.pool) {
      await this.pool.end();
      this.pool = null;
    }
  }

  async testConnection(config: ConnectionConfig): Promise<ConnectionTestResult> {
    const started = performance.now();
    let conn: mysql.Connection | null = null;
    try {
      conn = await mysql.createConnection(buildMysqlOptions(config));
      const [rows] = await conn.query('SELECT VERSION() AS version');
      const first = (rows as Array<{ version: string }>)[0];
      return {
        success: true,
        latencyMs: Math.max(1, Math.round(performance.now() - started)),
        serverVersion: `MySQL ${first?.version ?? ''}`.trim(),
      };
    } catch (err) {
      return {
        success: false,
        latencyMs: Math.max(1, Math.round(performance.now() - started)),
        error: err instanceof Error ? err.message : String(err),
      };
    } finally {
      await conn?.end().catch(() => undefined);
    }
  }

  private getPool(): Pool {
    if (!this.pool) {
      throw new Error('MySQL / MariaDB bağlantısı açık değil');
    }
    return this.pool;
  }

  async listSchemas(): Promise<SchemaInfo[]> {
    const pool = this.getPool();
    const [rows] = await pool.query(
      `SELECT SCHEMA_NAME AS schema_name
       FROM information_schema.SCHEMATA
       WHERE SCHEMA_NAME NOT IN ('information_schema', 'mysql', 'performance_schema', 'sys')
       ORDER BY SCHEMA_NAME ASC`,
    );
    return (rows as Array<{ schema_name: string }>).map((r) => ({ name: r.schema_name }));
  }

  async listTables(schema: string): Promise<TableInfo[]> {
    const pool = this.getPool();
    const [rows] = await pool.query(
      `SELECT TABLE_NAME AS table_name, TABLE_TYPE AS table_type
       FROM information_schema.TABLES
       WHERE TABLE_SCHEMA = ?
       ORDER BY TABLE_TYPE ASC, TABLE_NAME ASC`,
      [schema],
    );
    return (rows as Array<{ table_name: string; table_type: string }>).map((r) => ({
      schema,
      name: r.table_name,
      type: r.table_type === 'VIEW' ? 'view' : 'table',
    }));
  }

  async getTableColumns(schema: string, table: string): Promise<ColumnInfo[]> {
    const pool = this.getPool();
    const [cols] = await pool.query(
      `SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT, COLUMN_KEY, EXTRA
       FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?
       ORDER BY ORDINAL_POSITION ASC`,
      [schema, table],
    );

    const fks = await this.getForeignKeys(schema);
    const fkMap = new Map<string, ForeignKeyInfo>();
    for (const fk of fks) {
      if (fk.sourceTable === table) {
        fkMap.set(fk.sourceColumn, fk);
      }
    }

    return (
      cols as Array<{
        COLUMN_NAME: string;
        COLUMN_TYPE: string;
        IS_NULLABLE: string;
        COLUMN_DEFAULT: string | null;
        COLUMN_KEY: string;
        EXTRA: string;
      }>
    ).map((col) => {
      const fk = fkMap.get(col.COLUMN_NAME);
      const isPk = col.COLUMN_KEY === 'PRI';
      return {
        name: col.COLUMN_NAME,
        dataType: col.COLUMN_TYPE.toUpperCase(),
        nullable: col.IS_NULLABLE === 'YES',
        defaultValue: col.COLUMN_DEFAULT,
        isPrimaryKey: isPk,
        isForeignKey: Boolean(fk),
        isUnique: isPk || col.COLUMN_KEY === 'UNI',
        isAutoIncrement: col.EXTRA.toLowerCase().includes('auto_increment'),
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
    const [rows] = await pool.query(
      `SELECT
         kcu.CONSTRAINT_NAME AS constraint_name,
         kcu.TABLE_NAME AS source_table,
         kcu.COLUMN_NAME AS source_column,
         kcu.REFERENCED_TABLE_SCHEMA AS target_schema,
         kcu.REFERENCED_TABLE_NAME AS target_table,
         kcu.REFERENCED_COLUMN_NAME AS target_column,
         rc.DELETE_RULE AS delete_rule,
         rc.UPDATE_RULE AS update_rule
       FROM information_schema.KEY_COLUMN_USAGE kcu
       JOIN information_schema.REFERENTIAL_CONSTRAINTS rc
         ON rc.CONSTRAINT_SCHEMA = kcu.CONSTRAINT_SCHEMA
        AND rc.CONSTRAINT_NAME = kcu.CONSTRAINT_NAME
       WHERE kcu.TABLE_SCHEMA = ?
         AND kcu.REFERENCED_TABLE_NAME IS NOT NULL`,
      [schema],
    );

    return (
      rows as Array<{
        constraint_name: string;
        source_table: string;
        source_column: string;
        target_schema: string;
        target_table: string;
        target_column: string;
        delete_rule: string;
        update_rule: string;
      }>
    ).map((r) => ({
      name: r.constraint_name,
      sourceSchema: schema,
      sourceTable: r.source_table,
      sourceColumn: r.source_column,
      targetSchema: r.target_schema,
      targetTable: r.target_table,
      targetColumn: r.target_column,
      onDelete: r.delete_rule,
      onUpdate: r.update_rule,
    }));
  }

  async executeQuery(queryId: string, sql: string, params: unknown[] = []): Promise<QueryResult> {
    const pool = this.getPool();
    const started = performance.now();
    const conn = await pool.getConnection();

    try {
      this.activeThreadIds.set(queryId, conn.threadId);
      const [result, fields] = (await conn.query(sql, params)) as [
        Record<string, unknown>[] | ResultSetHeader,
        FieldPacket[] | undefined,
      ];

      if (Array.isArray(result)) {
        return {
          queryId,
          columns: (fields ?? []).map((f) => ({ name: f.name })),
          rows: result,
          rowCount: result.length,
          executionTimeMs: Math.max(1, Math.round(performance.now() - started)),
        };
      }

      return {
        queryId,
        columns: [],
        rows: [],
        rowCount: 0,
        affectedRows: Number(result.affectedRows ?? 0),
        executionTimeMs: Math.max(1, Math.round(performance.now() - started)),
      };
    } finally {
      this.activeThreadIds.delete(queryId);
      conn.release();
    }
  }

  async cancelQuery(queryId: string): Promise<boolean> {
    const threadId = this.activeThreadIds.get(queryId);
    if (!threadId || !this.pool) {
      return false;
    }
    await this.pool.query('KILL QUERY ?', [threadId]);
    return true;
  }

  async fetchTableRows(
    schema: string,
    table: string,
    options: TableRowsOptions,
  ): Promise<TableRowsResult> {
    const pool = this.getPool();
    const started = performance.now();
    const qualified = qualifyTableName('mysql', schema, table);
    const cols = await this.getTableColumns(schema, table);

    let whereSql = '';
    const whereParams: unknown[] = [];
    const filter = options.filterText?.trim();
    if (filter && cols.length > 0) {
      const pattern = `%${filter}%`;
      const clauses = cols.map((c) => `CAST(${escapeIdentifier('mysql', c.name)} AS CHAR) LIKE ?`);
      whereSql = `WHERE (${clauses.join(' OR ')})`;
      for (let i = 0; i < cols.length; i += 1) {
        whereParams.push(pattern);
      }
    }

    const [countRows] = await pool.query(
      `SELECT COUNT(*) AS total FROM ${qualified} ${whereSql}`,
      whereParams,
    );
    const totalCount = Number((countRows as Array<{ total: number }>)[0]?.total ?? 0);

    let orderSql = '';
    if (options.orderBy && cols.some((c) => c.name === options.orderBy)) {
      const dir = options.orderDir === 'DESC' ? 'DESC' : 'ASC';
      orderSql = `ORDER BY ${escapeIdentifier('mysql', options.orderBy)} ${dir}`;
    }

    const limit = Math.max(1, Math.min(options.limit || 500, 2000));
    const offset = Math.max(0, options.offset || 0);

    const [dataRows] = await pool.query(
      `SELECT * FROM ${qualified} ${whereSql} ${orderSql} LIMIT ? OFFSET ?`,
      [...whereParams, limit, offset],
    );

    return {
      columns: cols.map((c) => ({ name: c.name, dataType: c.dataType })),
      rows: dataRows as Record<string, unknown>[],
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
    const qualified = qualifyTableName('mysql', schema, table);
    const sql = `UPDATE ${qualified} SET ${escapeIdentifier('mysql', targetColumn)} = ? WHERE ${escapeIdentifier('mysql', pkColumn)} = ?`;
    const [res] = await pool.query<ResultSetHeader>(sql, [newValue, pkValue]);
    return Number(res.affectedRows ?? 0);
  }

  async insertRow(
    schema: string,
    table: string,
    values: Record<string, unknown>,
  ): Promise<number> {
    const pool = this.getPool();
    const qualified = qualifyTableName('mysql', schema, table);
    const entries = Object.entries(values).filter(([, v]) => v !== undefined);
    if (entries.length === 0) {
      const [res] = await pool.query<ResultSetHeader>(`INSERT INTO ${qualified} () VALUES ()`);
      return Number(res.affectedRows ?? 0);
    }
    const colsSql = entries.map(([k]) => escapeIdentifier('mysql', k)).join(', ');
    const placeholders = entries.map(() => '?').join(', ');
    const params = entries.map(([, v]) => v);
    const [res] = await pool.query<ResultSetHeader>(
      `INSERT INTO ${qualified} (${colsSql}) VALUES (${placeholders})`,
      params,
    );
    return Number(res.affectedRows ?? 0);
  }

  async deleteRows(
    schema: string,
    table: string,
    pkColumn: string,
    pkValues: unknown[],
  ): Promise<number> {
    if (pkValues.length === 0) return 0;
    const pool = this.getPool();
    const qualified = qualifyTableName('mysql', schema, table);
    const placeholders = pkValues.map(() => '?').join(', ');
    const sql = `DELETE FROM ${qualified} WHERE ${escapeIdentifier('mysql', pkColumn)} IN (${placeholders})`;
    const [res] = await pool.query<ResultSetHeader>(sql, pkValues);
    return Number(res.affectedRows ?? 0);
  }
}
