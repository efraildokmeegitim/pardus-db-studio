import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SqliteDriver } from '../electron/worker/drivers/sqlite';
import {
  buildVisualQuerySql,
  findSuggestedTableJoins,
  type VisualQueryState,
} from '../src/utils/visualQueryBuilder';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('Visual Query Builder', () => {
  it('JOIN, WHERE, GROUP BY, ORDER BY ve LIMIT içeren PostgreSQL/MySQL/MSSQL/SQLite SQL üretir', () => {
    const state: VisualQueryState = {
      schema: 'public',
      baseTable: 'siparisler',
      distinct: true,
      selectedColumns: [
        { id: '1', table: 'kullanicilar', column: 'ad_soyad', aggregate: 'NONE' },
        { id: '2', table: 'siparisler', column: 'id', aggregate: 'COUNT', alias: 'siparis_sayisi' },
      ],
      joins: [
        {
          id: 'j1',
          kind: 'INNER',
          sourceTable: 'siparisler',
          sourceColumn: 'kullanici_id',
          targetTable: 'kullanicilar',
          targetColumn: 'id',
        },
      ],
      filters: [
        {
          id: 'f1',
          logic: 'AND',
          table: 'siparisler',
          column: 'toplam_tutar',
          operator: '>',
          value: '100',
        },
        {
          id: 'f2',
          logic: 'AND',
          table: 'kullanicilar',
          column: 'ad_soyad',
          operator: 'LIKE',
          value: 'Ayşe',
        },
      ],
      groupBy: [{ table: 'kullanicilar', column: 'ad_soyad' }],
      orderBy: [{ id: 'o1', table: 'siparisler', column: 'id', direction: 'DESC' }],
      limit: 50,
    };

    const pgSql = buildVisualQuerySql('postgres', state);
    expect(pgSql).toContain('SELECT DISTINCT "kullanicilar"."ad_soyad", COUNT("siparisler"."id") AS "siparis_sayisi"');
    expect(pgSql).toContain('INNER JOIN "public"."kullanicilar" ON "siparisler"."kullanici_id" = "kullanicilar"."id"');
    expect(pgSql).toContain('"siparisler"."toplam_tutar" > 100');
    expect(pgSql).toContain('"kullanicilar"."ad_soyad" LIKE \'%Ayşe%\'');
    expect(pgSql).toContain('GROUP BY "kullanicilar"."ad_soyad"');
    expect(pgSql).toContain('LIMIT 50;');

    const mssqlSql = buildVisualQuerySql('mssql', state);
    expect(mssqlSql).toContain('SELECT DISTINCT TOP 50 [kullanicilar].[ad_soyad]');
    expect(mssqlSql).not.toContain('LIMIT 50');

    const mysqlSql = buildVisualQuerySql('mysql', state);
    expect(mysqlSql).toContain('FROM `public`.`siparisler`');
  });

  it('findSuggestedTableJoins FK üzerinden bağlı tabloları önerir', () => {
    const suggestions = findSuggestedTableJoins(
      ['siparisler'],
      [
        {
          name: 'fk_siparis_kullanici',
          sourceSchema: 'main',
          sourceTable: 'siparisler',
          sourceColumn: 'kullanici_id',
          targetSchema: 'main',
          targetTable: 'kullanicilar',
          targetColumn: 'id',
          onDelete: 'CASCADE',
          onUpdate: 'CASCADE',
        },
      ],
    );
    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]?.join.targetTable).toBe('kullanicilar');
  });

  it('üretilen görsel sorguyu gerçek örnek SQLite veritabanı üzerinde çalıştırır', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pardus-vqb-'));
    tempDirs.push(dir);
    const dbPath = path.join(dir, 'sample.db');
    SqliteDriver.createSampleDatabase(dbPath);

    const driver = new SqliteDriver();
    await driver.connect({
      id: 'vqb-1',
      name: 'VQB',
      driver: 'sqlite',
      env: 'local',
      filePath: dbPath,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    const sql = buildVisualQuerySql('sqlite', {
      schema: 'main',
      baseTable: 'siparisler',
      distinct: false,
      selectedColumns: [
        { id: '1', table: 'kullanicilar', column: 'ad_soyad', aggregate: 'NONE' },
        { id: '2', table: 'siparisler', column: 'toplam_tutar', aggregate: 'SUM', alias: 'toplam' },
      ],
      joins: [
        {
          id: 'j1',
          kind: 'INNER',
          sourceTable: 'siparisler',
          sourceColumn: 'kullanici_id',
          targetTable: 'kullanicilar',
          targetColumn: 'id',
        },
      ],
      filters: [],
      groupBy: [{ table: 'kullanicilar', column: 'ad_soyad' }],
      orderBy: [{ id: 'o1', table: 'siparisler', column: 'toplam_tutar', direction: 'DESC' }],
      limit: 10,
    });

    const res = await driver.executeQuery('vqb-q1', sql);
    expect(res.rowCount).toBe(2);
    expect(res.rows[0]?.ad_soyad).toBe('Ayşe Yılmaz');
    expect(Number(res.rows[0]?.toplam)).toBe(26650);

    await driver.disconnect();
  });
});
