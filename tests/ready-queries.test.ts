import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SqliteDriver } from '../electron/worker/drivers/sqlite';
import type { ColumnInfo } from '../src/types/database';
import { generateReadyQueries } from '../src/utils/readyQueries';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('Ready Queries Catalog', () => {
  it('örnek SQLite şemasından JOIN, analitik, özet ve önizleme sorguları üretir ve hepsini hatasız çalıştırır', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pardus-rq-'));
    tempDirs.push(dir);
    const dbPath = path.join(dir, 'sample.db');
    SqliteDriver.createSampleDatabase(dbPath);

    const driver = new SqliteDriver();
    await driver.connect({
      id: 'rq-1',
      name: 'RQ',
      driver: 'sqlite',
      env: 'local',
      filePath: dbPath,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    const tables = await driver.listTables('main');
    const fks = await driver.getForeignKeys('main');
    const columnsByTable: Record<string, ColumnInfo[]> = {};
    for (const tbl of tables) {
      columnsByTable[`${tbl.schema}.${tbl.name}`] = await driver.getTableColumns(
        tbl.schema,
        tbl.name,
      );
    }

    const queries = generateReadyQueries('sqlite', tables, columnsByTable, fks);
    expect(queries.some((q) => q.category === 'join')).toBe(true);
    expect(queries.some((q) => q.category === 'analytics')).toBe(true);
    expect(queries.some((q) => q.category === 'summary')).toBe(true);
    expect(queries.some((q) => q.category === 'preview')).toBe(true);

    // Üretilen tüm hazır sorguların gerçek veritabanında hatasız çalıştığını doğrula
    for (const q of queries) {
      const res = await driver.executeQuery(q.id, q.sql);
      expect(res.columns.length).toBeGreaterThan(0);
    }

    await driver.disconnect();
  });
});
