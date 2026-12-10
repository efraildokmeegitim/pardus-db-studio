import { Pool, type PoolConfig } from 'pg';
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

function buildPoolConfig(config: ConnectionConfig): PoolConfig {
  return {
    host: config.host || 'localhost',
    port: config.port || 5432,
    database: config.database || 'postgres',
    user: config.username || 'postgres',
    password: config.password,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
    max: 6,
    ssl: config.ssl ? { rejectUnauthorized: false } : undefined,
  };
}

export class PostgresDriver implements DatabaseDriver {
  private pool: Pool | null = null;
  private activePids = new Map<string, number>();

  async connect(config: ConnectionConfig): Promise<{ serverVersion: string }> {
    this.pool = new Pool(buildPoolConfig(config));
    const client = await this.pool.connect();
    try {
      const res = await client.query<{ version: string }>('SELECT version() AS version');
      const full = res.rows[0]?.version ?? 'PostgreSQL';
      const shortVersion = full.split(' on ')[0] || full;
      return { serverVersion: shortVersion };
    } finally {
      client.release();
    }
  }

  async disconnect(): Promise<void> {
    if (this.pool) {
      await this.pool.end();
      this.pool = null;
    }
  }

  async testConnection(config: ConnectionConfig): Promise<ConnectionTestResult> {
    const started = performance.now();
    const tempPool = new Pool({ ...buildPoolConfig(config), max: 1 });
    try {
      const res = await tempPool.query<{ version: string }>('SELECT version() AS version');
      const full = res.rows[0]?.version ?? 'PostgreSQL';
      return {
        success: true,
        latencyMs: Math.max(1, Math.round(performance.now() - started)),
        serverVersion: full.split(' on ')[0] || full,
      };
    } catch (err) {
      return {
        success: false,
        latencyMs: Math.max(1, Math.round(performance.now() - started)),
        error: err instanceof Error ? err.message : String(err),
      };
    } finally {
      await tempPool.end().catch(() => undefined);
    }
  }

  private getPool(): Pool {
    if (!this.pool) {
      throw new Error('PostgreSQL bağlantısı açık değil');
    }
    return this.pool;
  }

  async listSchemas(): Promise<SchemaInfo[]> {
    const pool = this.getPool();
    const res = await pool.query<{ schema_name: string }>(
      `SELECT schema_name
       FROM information_schema.schemata
       WHERE schema_name NOT IN ('pg_catalog', 'information_schema')
         AND schema_name NOT LIKE 'pg_toast%'
         AND schema_name NOT LIKE 'pg_temp_%'
       ORDER BY CASE WHEN schema_name = 'public' THEN 0 ELSE 1 END, schema_name ASC`,
    );
    return res.rows.map((r) => ({ name: r.schema_name }));
  }

  async listTables(schema: string): Promise<TableInfo[]> {
    const pool = this.getPool();
    const res = await pool.query<{ table_name: string; table_type: string }>(
      `SELECT table_name, table_type
       FROM information_schema.tables
       WHERE table_schema = $1
       ORDER BY table_type ASC, table_name ASC`,
      [schema],
    );
    return res.rows.map((r) => ({
      schema,
      name: r.table_name,
      type: r.table_type === 'VIEW' ? 'view' : 'table',
    }));
  }

  async getTableColumns(schema: string, table: string): Promise<ColumnInfo[]> {
    const pool = this.getPool();

    const colsRes = await pool.query<{
      column_name: string;
      data_type: string;
      udt_name: string;
      is_nullable: string;
      column_default: string | null;
      character_maximum_length: number | null;
    }>(
      `SELECT column_name, data_type, udt_name, is_nullable, column_default, character_maximum_length
       FROM information_schema.columns
       WHERE table_schema = $1 AND table_name = $2
       ORDER BY ordinal_position ASC`,
      [schema, table],
    );

    const pkRes = await pool.query<{ column_name: string }>(
      `SELECT kcu.column_name
       FROM information_schema.table_constraints tc
       JOIN information_schema.key_column_usage kcu
         ON tc.constraint_name = kcu.constraint_name
        AND tc.table_schema = kcu.table_schema
       WHERE tc.constraint_type = 'PRIMARY KEY'
         AND tc.table_schema = $1
         AND tc.table_name = $2`,
      [schema, table],
    );
    const pkSet = new Set(pkRes.rows.map((r) => r.column_name));

    const uniqueRes = await pool.query<{ column_name: string }>(
      `SELECT kcu.column_name
       FROM information_schema.table_constraints tc
       JOIN information_schema.key_column_usage kcu
         ON tc.constraint_name = kcu.constraint_name
        AND tc.table_schema = kcu.table_schema
       WHERE tc.constraint_type = 'UNIQUE'
         AND tc.table_schema = $1
         AND tc.table_name = $2`,
      [schema, table],
    );
    const uniqueSet = new Set(uniqueRes.rows.map((r) => r.column_name));

    const fks = await this.getForeignKeys(schema);
    const fkMap = new Map<string, ForeignKeyInfo>();
    for (const fk of fks) {
      if (fk.sourceTable === table) {
        fkMap.set(fk.sourceColumn, fk);
      }
    }

    return colsRes.rows.map((col) => {
      const fk = fkMap.get(col.column_name);
      const isPk = pkSet.has(col.column_name);
      const typeLabel = col.character_maximum_length
        ? `${col.udt_name}(${col.character_maximum_length})`
        : col.udt_name || col.data_type;

      return {
        name: col.column_name,
        dataType: typeLabel.toUpperCase(),
        nullable: col.is_nullable === 'YES',
        defaultValue: col.column_default,
        isPrimaryKey: isPk,
        isForeignKey: Boolean(fk),
        isUnique: isPk || uniqueSet.has(col.column_name),
        isAutoIncrement: Boolean(
          col.column_default?.includes('nextval(') ||
            col.data_type.toLowerCase().includes('serial'),
        ),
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
    const res = await pool.query<{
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
         tc.constraint_name,
         tc.table_name AS source_table,
         kcu.column_name AS source_column,
         ccu.table_schema AS target_schema,
         ccu.table_name AS target_table,
         ccu.column_name AS target_column,
         rc.delete_rule,
         rc.update_rule
       FROM information_schema.table_constraints tc
       JOIN information_schema.key_column_usage kcu
         ON tc.constraint_name = kcu.constraint_name
        AND tc.table_schema = kcu.table_schema
       JOIN information_schema.constraint_column_usage ccu
         ON ccu.constraint_name = tc.constraint_name
        AND ccu.constraint_schema = tc.constraint_schema
       JOIN information_schema.referential_constraints rc
         ON rc.constraint_name = tc.constraint_name
        AND rc.constraint_schema = tc.constraint_schema
       WHERE tc.constraint_type = 'FOREIGN KEY'
         AND tc.table_schema = $1`,
      [schema],
    );

    return res.rows.map((r) => ({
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
    const client = await pool.connect();

    try {
      const pidRes = await client.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');
      const pid = pidRes.rows[0]?.pid;
      if (pid) {
        this.activePids.set(queryId, pid);
      }

      const res = await client.query(sql, params);
      const rows = (res.rows ?? []) as Record<string, unknown>[];
      const columns = (res.fields ?? []).map((f) => ({ name: f.name }));

      return {
        queryId,
        columns,
        rows,
        rowCount: rows.length,
        affectedRows: typeof res.rowCount === 'number' ? res.rowCount : undefined,
        executionTimeMs: Math.max(1, Math.round(performance.now() - started)),
      };
    } finally {
      this.activePids.delete(queryId);
      client.release();
    }
  }

  async cancelQuery(queryId: string): Promise<boolean> {
    const pid = this.activePids.get(queryId);
    if (!pid || !this.pool) {
      return false;
    }
    const res = await this.pool.query<{ cancelled: boolean }>(
      'SELECT pg_cancel_backend($1) AS cancelled',
      [pid],
    );
    return Boolean(res.rows[0]?.cancelled);
  }

  async fetchTableRows(
    schema: string,
    table: string,
    options: TableRowsOptions,
  ): Promise<TableRowsResult> {
    const pool = this.getPool();
    const started = performance.now();
    const qualified = qualifyTableName('postgres', schema, table);
    const cols = await this.getTableColumns(schema, table);

    let whereSql = '';
    const whereParams: unknown[] = [];
    const filter = options.filterText?.trim();
    if (filter && cols.length > 0) {
      whereParams.push(`%${filter}%`);
      const clauses = cols.map((c) => `CAST(${escapeIdentifier('postgres', c.name)} AS TEXT) ILIKE $1`);
      whereSql = `WHERE (${clauses.join(' OR ')})`;
    }

    const countRes = await pool.query<{ total: string }>(
      `SELECT COUNT(*)::text AS total FROM ${qualified} ${whereSql}`,
      whereParams,
    );
    const totalCount = Number(countRes.rows[0]?.total ?? 0);

    let orderSql = '';
    if (options.orderBy && cols.some((c) => c.name === options.orderBy)) {
      const dir = options.orderDir === 'DESC' ? 'DESC' : 'ASC';
      orderSql = `ORDER BY ${escapeIdentifier('postgres', options.orderBy)} ${dir}`;
    }

    const limit = Math.max(1, Math.min(options.limit || 500, 2000));
    const offset = Math.max(0, options.offset || 0);
    const limitIdx = whereParams.length + 1;
    const offsetIdx = whereParams.length + 2;

    const dataRes = await pool.query(
      `SELECT * FROM ${qualified} ${whereSql} ${orderSql} LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
      [...whereParams, limit, offset],
    );

    return {
      columns: cols.map((c) => ({ name: c.name, dataType: c.dataType })),
      rows: dataRes.rows as Record<string, unknown>[],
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
    const qualified = qualifyTableName('postgres', schema, table);
    const sql = `UPDATE ${qualified} SET ${escapeIdentifier('postgres', targetColumn)} = $1 WHERE ${escapeIdentifier('postgres', pkColumn)} = $2`;
    const res = await pool.query(sql, [newValue, pkValue]);
    return res.rowCount ?? 0;
  }

  async insertRow(
    schema: string,
    table: string,
    values: Record<string, unknown>,
  ): Promise<number> {
    const pool = this.getPool();
    const qualified = qualifyTableName('postgres', schema, table);
    const entries = Object.entries(values).filter(([, v]) => v !== undefined);
    if (entries.length === 0) {
      const res = await pool.query(`INSERT INTO ${qualified} DEFAULT VALUES`);
      return res.rowCount ?? 0;
    }
    const colsSql = entries.map(([k]) => escapeIdentifier('postgres', k)).join(', ');
    const placeholders = entries.map((_, i) => `$${i + 1}`).join(', ');
    const params = entries.map(([, v]) => v);
    const res = await pool.query(
      `INSERT INTO ${qualified} (${colsSql}) VALUES (${placeholders})`,
      params,
    );
    return res.rowCount ?? 0;
  }

  async deleteRows(
    schema: string,
    table: string,
    pkColumn: string,
    pkValues: unknown[],
  ): Promise<number> {
    if (pkValues.length === 0) return 0;
    const pool = this.getPool();
    const qualified = qualifyTableName('postgres', schema, table);
    const placeholders = pkValues.map((_, i) => `$${i + 1}`).join(', ');
    const sql = `DELETE FROM ${qualified} WHERE ${escapeIdentifier('postgres', pkColumn)} IN (${placeholders})`;
    const res = await pool.query(sql, pkValues);
    return res.rowCount ?? 0;
  }
}
