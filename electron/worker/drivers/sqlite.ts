import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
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
import { escapeIdentifier } from './escaping';
import type { DatabaseDriver } from './types';

const DEFAULT_ROW_LIMIT = 500;

function serializeCellValue(value: unknown): unknown {
  if (typeof value === 'bigint') {
    const num = Number(value);
    return Number.isSafeInteger(num) ? num : value.toString();
  }
  if (value instanceof Uint8Array) {
    return `0x${Buffer.from(value).toString('hex')}`;
  }
  return value;
}

function normalizeRow(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(row)) {
    out[key] = serializeCellValue(val);
  }
  return out;
}

function isSelectLike(sql: string): boolean {
  const trimmed = sql.trim().replace(/^(--[^\n]*\n|\/\*[\s\S]*?\*\/\s*)*/g, '').toUpperCase();
  return (
    trimmed.startsWith('SELECT') ||
    trimmed.startsWith('WITH') ||
    trimmed.startsWith('PRAGMA') ||
    trimmed.startsWith('EXPLAIN')
  );
}

export class SqliteDriver implements DatabaseDriver {
  private db: DatabaseSync | null = null;
  private cancelledQueries = new Set<string>();

  async connect(config: ConnectionConfig): Promise<{ serverVersion: string }> {
    const filePath = config.filePath;
    if (!filePath) {
      throw new Error('SQLite dosya yolu belirtilmedi');
    }

    if (filePath !== ':memory:') {
      const dir = path.dirname(filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    }

    this.db = new DatabaseSync(filePath);
    this.db.exec('PRAGMA foreign_keys = ON;');
    const row = this.db.prepare('SELECT sqlite_version() AS version').get() as
      | { version: string }
      | undefined;

    return {
      serverVersion: `SQLite ${row?.version ?? '3'}`,
    };
  }

  async disconnect(): Promise<void> {
    if (this.db) {
      this.db.close();
      this.db = null;
    }
  }

  async testConnection(config: ConnectionConfig): Promise<ConnectionTestResult> {
    const started = performance.now();
    let tempDb: DatabaseSync | null = null;
    try {
      if (!config.filePath) {
        throw new Error('SQLite dosya yolu belirtilmedi');
      }
      if (config.filePath !== ':memory:' && !fs.existsSync(config.filePath)) {
        const dir = path.dirname(config.filePath);
        if (!fs.existsSync(dir)) {
          fs.mkdirSync(dir, { recursive: true });
        }
      }
      tempDb = new DatabaseSync(config.filePath);
      const row = tempDb.prepare('SELECT sqlite_version() AS version').get() as
        | { version: string }
        | undefined;
      return {
        success: true,
        latencyMs: Math.max(1, Math.round(performance.now() - started)),
        serverVersion: `SQLite ${row?.version ?? '3'}`,
      };
    } catch (err) {
      return {
        success: false,
        latencyMs: Math.max(1, Math.round(performance.now() - started)),
        error: err instanceof Error ? err.message : String(err),
      };
    } finally {
      tempDb?.close();
    }
  }

  private getDb(): DatabaseSync {
    if (!this.db) {
      throw new Error('SQLite bağlantısı açık değil');
    }
    return this.db;
  }

  async listSchemas(): Promise<SchemaInfo[]> {
    this.getDb();
    return [{ name: 'main' }];
  }

  async listTables(_schema: string): Promise<TableInfo[]> {
    const db = this.getDb();
    const rows = db
      .prepare(
        `SELECT name, type FROM sqlite_master
         WHERE type IN ('table', 'view')
           AND name NOT LIKE 'sqlite_%'
         ORDER BY type ASC, name ASC`,
      )
      .all() as Array<{ name: string; type: 'table' | 'view' }>;

    return rows.map((row) => ({
      schema: 'main',
      name: row.name,
      type: row.type,
    }));
  }

  async getTableColumns(_schema: string, table: string): Promise<ColumnInfo[]> {
    const db = this.getDb();
    const escapedTable = escapeIdentifier('sqlite', table);

    const tableInfoRows = db
      .prepare(`PRAGMA table_info(${escapedTable})`)
      .all() as Array<{
      cid: number;
      name: string;
      type: string;
      notnull: number;
      dflt_value: string | null;
      pk: number;
    }>;

    const fkRows = db
      .prepare(`PRAGMA foreign_key_list(${escapedTable})`)
      .all() as Array<{
      id: number;
      seq: number;
      table: string;
      from: string;
      to: string;
      on_update: string;
      on_delete: string;
    }>;

    const uniqueCols = new Set<string>();
    const indexRows = db
      .prepare(`PRAGMA index_list(${escapedTable})`)
      .all() as Array<{ name: string; unique: number }>;

    for (const idx of indexRows) {
      if (idx.unique === 1) {
        const idxInfo = db
          .prepare(`PRAGMA index_info(${escapeIdentifier('sqlite', idx.name)})`)
          .all() as Array<{ name: string }>;
        if (idxInfo.length === 1 && idxInfo[0]?.name) {
          uniqueCols.add(idxInfo[0].name);
        }
      }
    }

    const ddlRow = db
      .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?`)
      .get(table) as { sql?: string } | undefined;
    const hasAutoincrementKeyword = Boolean(ddlRow?.sql?.toUpperCase().includes('AUTOINCREMENT'));

    const fkMap = new Map<string, (typeof fkRows)[number]>();
    for (const fk of fkRows) {
      fkMap.set(fk.from, fk);
    }

    const pkCount = tableInfoRows.filter((r) => r.pk > 0).length;

    return tableInfoRows.map((col) => {
      const fk = fkMap.get(col.name);
      const isPk = col.pk > 0;
      return {
        name: col.name,
        dataType: col.type || 'TEXT',
        nullable: col.notnull === 0 && !isPk,
        defaultValue: col.dflt_value,
        isPrimaryKey: isPk,
        isForeignKey: Boolean(fk),
        isUnique: isPk || uniqueCols.has(col.name),
        isAutoIncrement:
          isPk &&
          pkCount === 1 &&
          col.type.toUpperCase() === 'INTEGER' &&
          (hasAutoincrementKeyword || true),
        references: fk
          ? {
              constraintName: `fk_${table}_${col.name}`,
              targetSchema: 'main',
              targetTable: fk.table,
              targetColumn: fk.to,
              onDelete: fk.on_delete,
              onUpdate: fk.on_update,
            }
          : undefined,
      };
    });
  }

  async getForeignKeys(_schema: string): Promise<ForeignKeyInfo[]> {
    const db = this.getDb();
    const tables = await this.listTables('main');
    const result: ForeignKeyInfo[] = [];

    for (const table of tables) {
      if (table.type !== 'table') continue;
      const escapedTable = escapeIdentifier('sqlite', table.name);
      const fkRows = db
        .prepare(`PRAGMA foreign_key_list(${escapedTable})`)
        .all() as Array<{
        id: number;
        table: string;
        from: string;
        to: string;
        on_update: string;
        on_delete: string;
      }>;

      for (const fk of fkRows) {
        result.push({
          name: `fk_${table.name}_${fk.from}_${fk.id}`,
          sourceSchema: 'main',
          sourceTable: table.name,
          sourceColumn: fk.from,
          targetSchema: 'main',
          targetTable: fk.table,
          targetColumn: fk.to,
          onDelete: fk.on_delete,
          onUpdate: fk.on_update,
        });
      }
    }

    return result;
  }

  async executeQuery(queryId: string, sql: string, params: unknown[] = []): Promise<QueryResult> {
    const db = this.getDb();
    const started = performance.now();

    if (this.cancelledQueries.has(queryId)) {
      this.cancelledQueries.delete(queryId);
      throw new Error('Sorgu kullanıcı tarafından iptal edildi');
    }

    const bindParams = params as SQLInputValue[];
    if (isSelectLike(sql)) {
      const stmt = db.prepare(sql);
      const rawRows = stmt.all(...bindParams) as Record<string, unknown>[];
      const truncated = rawRows.length > DEFAULT_ROW_LIMIT;
      const sliced = truncated ? rawRows.slice(0, DEFAULT_ROW_LIMIT) : rawRows;
      const rows = sliced.map(normalizeRow);
      const colNames =
        rows.length > 0
          ? Object.keys(rows[0])
          : stmt.columns().map((c) => c.name);

      return {
        queryId,
        columns: colNames.map((name) => ({ name })),
        rows,
        rowCount: rows.length,
        executionTimeMs: Math.max(1, Math.round(performance.now() - started)),
        truncated,
      };
    }

    const stmt = db.prepare(sql);
    const info = stmt.run(...bindParams);
    return {
      queryId,
      columns: [],
      rows: [],
      rowCount: 0,
      affectedRows: Number(info.changes ?? 0),
      executionTimeMs: Math.max(1, Math.round(performance.now() - started)),
    };
  }

  async cancelQuery(queryId: string): Promise<boolean> {
    this.cancelledQueries.add(queryId);
    return true;
  }

  async fetchTableRows(
    schema: string,
    table: string,
    options: TableRowsOptions,
  ): Promise<TableRowsResult> {
    const db = this.getDb();
    const started = performance.now();
    const escapedTable = escapeIdentifier('sqlite', table);
    const cols = await this.getTableColumns(schema, table);

    let whereSql = '';
    const whereParams: SQLInputValue[] = [];
    const filter = options.filterText?.trim();
    if (filter && cols.length > 0) {
      const pattern = `%${filter}%`;
      const clauses = cols.map((c) => `CAST(${escapeIdentifier('sqlite', c.name)} AS TEXT) LIKE ?`);
      whereSql = `WHERE (${clauses.join(' OR ')})`;
      for (let i = 0; i < cols.length; i += 1) {
        whereParams.push(pattern);
      }
    }

    const countRow = db
      .prepare(`SELECT COUNT(*) AS total FROM ${escapedTable} ${whereSql}`)
      .get(...whereParams) as { total: number } | undefined;
    const totalCount = Number(countRow?.total ?? 0);

    let orderSql = '';
    if (options.orderBy && cols.some((c) => c.name === options.orderBy)) {
      const dir = options.orderDir === 'DESC' ? 'DESC' : 'ASC';
      orderSql = `ORDER BY ${escapeIdentifier('sqlite', options.orderBy)} ${dir}`;
    }

    const limit = Math.max(1, Math.min(options.limit || DEFAULT_ROW_LIMIT, 2000));
    const offset = Math.max(0, options.offset || 0);

    const rawRows = db
      .prepare(`SELECT * FROM ${escapedTable} ${whereSql} ${orderSql} LIMIT ? OFFSET ?`)
      .all(...whereParams, limit, offset) as Record<string, unknown>[];

    const rows = rawRows.map(normalizeRow);
    return {
      columns: cols.map((c) => ({ name: c.name, dataType: c.dataType })),
      rows,
      totalCount,
      limit,
      offset,
      executionTimeMs: Math.max(1, Math.round(performance.now() - started)),
    };
  }

  async updateCell(
    _schema: string,
    table: string,
    pkColumn: string,
    pkValue: unknown,
    targetColumn: string,
    newValue: unknown,
  ): Promise<number> {
    const db = this.getDb();
    const sql = `UPDATE ${escapeIdentifier('sqlite', table)} SET ${escapeIdentifier('sqlite', targetColumn)} = ? WHERE ${escapeIdentifier('sqlite', pkColumn)} = ?`;
    const info = db.prepare(sql).run(newValue as SQLInputValue, pkValue as SQLInputValue);
    return Number(info.changes ?? 0);
  }

  async insertRow(
    _schema: string,
    table: string,
    values: Record<string, unknown>,
  ): Promise<number> {
    const db = this.getDb();
    const entries = Object.entries(values).filter(([, v]) => v !== undefined);
    const escapedTable = escapeIdentifier('sqlite', table);
    if (entries.length === 0) {
      const info = db.prepare(`INSERT INTO ${escapedTable} DEFAULT VALUES`).run();
      return Number(info.changes ?? 0);
    }
    const colsSql = entries.map(([k]) => escapeIdentifier('sqlite', k)).join(', ');
    const placeholders = entries.map(() => '?').join(', ');
    const params = entries.map(([, v]) => v as SQLInputValue);
    const info = db
      .prepare(`INSERT INTO ${escapedTable} (${colsSql}) VALUES (${placeholders})`)
      .run(...params);
    return Number(info.changes ?? 0);
  }

  async deleteRows(
    _schema: string,
    table: string,
    pkColumn: string,
    pkValues: unknown[],
  ): Promise<number> {
    if (pkValues.length === 0) return 0;
    const db = this.getDb();
    const placeholders = pkValues.map(() => '?').join(', ');
    const sql = `DELETE FROM ${escapeIdentifier('sqlite', table)} WHERE ${escapeIdentifier('sqlite', pkColumn)} IN (${placeholders})`;
    const info = db.prepare(sql).run(...(pkValues as SQLInputValue[]));
    return Number(info.changes ?? 0);
  }

  static createSampleDatabase(targetPath: string): void {
    const dir = path.dirname(targetPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (fs.existsSync(targetPath)) {
      fs.unlinkSync(targetPath);
    }

    const db = new DatabaseSync(targetPath);
    try {
      db.exec(`
        PRAGMA foreign_keys = ON;

        CREATE TABLE kullanicilar (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          ad_soyad TEXT NOT NULL,
          eposta TEXT NOT NULL UNIQUE,
          rol TEXT NOT NULL DEFAULT 'uye',
          olusturma_tarihi TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE kategoriler (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          ad TEXT NOT NULL UNIQUE,
          aciklama TEXT
        );

        CREATE TABLE urunler (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          kategori_id INTEGER NOT NULL,
          ad TEXT NOT NULL,
          fiyat REAL NOT NULL,
          stok INTEGER NOT NULL DEFAULT 0,
          FOREIGN KEY (kategori_id) REFERENCES kategoriler(id) ON DELETE RESTRICT ON UPDATE CASCADE
        );

        CREATE TABLE siparisler (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          kullanici_id INTEGER NOT NULL,
          durum TEXT NOT NULL DEFAULT 'beklemede',
          toplam_tutar REAL NOT NULL DEFAULT 0,
          siparis_tarihi TEXT NOT NULL DEFAULT (datetime('now')),
          FOREIGN KEY (kullanici_id) REFERENCES kullanicilar(id) ON DELETE CASCADE ON UPDATE CASCADE
        );

        CREATE TABLE siparis_kalemleri (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          siparis_id INTEGER NOT NULL,
          urun_id INTEGER NOT NULL,
          adet INTEGER NOT NULL,
          birim_fiyat REAL NOT NULL,
          FOREIGN KEY (siparis_id) REFERENCES siparisler(id) ON DELETE CASCADE ON UPDATE CASCADE,
          FOREIGN KEY (urun_id) REFERENCES urunler(id) ON DELETE RESTRICT ON UPDATE CASCADE
        );

        INSERT INTO kullanicilar (ad_soyad, eposta, rol) VALUES
          ('Ayşe Yılmaz', 'ayse@pardus.org.tr', 'yonetici'),
          ('Mehmet Kaya', 'mehmet@pardus.org.tr', 'uye'),
          ('Zeynep Demir', 'zeynep@pardus.org.tr', 'uye');

        INSERT INTO kategoriler (ad, aciklama) VALUES
          ('Donanım', 'Bilgisayar ve çevre birimleri'),
          ('Yazılım', 'Açık kaynak ve kurumsal lisanslar');

        INSERT INTO urunler (kategori_id, ad, fiyat, stok) VALUES
          (1, 'Pardus Uyumlu Dizüstü', 24500.00, 12),
          (1, 'Mekanik Klavye TR-Q', 2150.00, 45),
          (2, 'Kurumsal Destek Paketi', 8900.00, 100);

        INSERT INTO siparisler (kullanici_id, durum, toplam_tutar) VALUES
          (1, 'tamamlandi', 26650.00),
          (2, 'hazirlaniyor', 8900.00);

        INSERT INTO siparis_kalemleri (siparis_id, urun_id, adet, birim_fiyat) VALUES
          (1, 1, 1, 24500.00),
          (1, 2, 1, 2150.00),
          (2, 3, 1, 8900.00);
      `);
    } finally {
      db.close();
    }
  }
}
