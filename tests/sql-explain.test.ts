import { describe, expect, it } from 'vitest';
import { SqliteDriver } from '../electron/worker/drivers/sqlite';
import { buildExplainQuery, buildSelectPreviewQuery } from '../src/utils/sqlExplain';

describe('SQL Explain & Preview Helpers', () => {
  it('tüm veritabanı lehçeleri için doğru EXPLAIN sorgusu üretir', () => {
    expect(buildExplainQuery('sqlite', 'SELECT * FROM users;')).toBe(
      'EXPLAIN QUERY PLAN SELECT * FROM users',
    );
    expect(buildExplainQuery('postgres', 'SELECT * FROM users')).toBe(
      'EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT) SELECT * FROM users',
    );
    expect(buildExplainQuery('mysql', 'SELECT * FROM users')).toBe('EXPLAIN SELECT * FROM users');
    expect(buildExplainQuery('mssql', 'SELECT * FROM users')).toContain('SET SHOWPLAN_TEXT ON;');
  });

  it('tüm lehçeler için güvenli SELECT önizleme sorgusu üretir', () => {
    expect(buildSelectPreviewQuery('sqlite', 'main', 'siparisler', 100)).toBe(
      'SELECT * FROM "siparisler" LIMIT 100;',
    );
    expect(buildSelectPreviewQuery('postgres', 'public', 'siparisler', 50)).toBe(
      'SELECT * FROM "public"."siparisler" LIMIT 50;',
    );
    expect(buildSelectPreviewQuery('mysql', 'shop', 'orders', 25)).toBe(
      'SELECT * FROM `shop`.`orders` LIMIT 25;',
    );
    expect(buildSelectPreviewQuery('mssql', 'dbo', 'orders', 100)).toBe(
      'SELECT TOP 100 * FROM [dbo].[orders];',
    );
  });

  it('üretilen EXPLAIN QUERY PLAN sorgusunu gerçek SqliteDriver üzerinde çalıştırır', async () => {
    const driver = new SqliteDriver();
    await driver.connect({
      id: 'exp-mem',
      name: 'Explain Mem',
      driver: 'sqlite',
      env: 'local',
      filePath: ':memory:',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    await driver.executeQuery('t1', 'CREATE TABLE urunler (id INTEGER PRIMARY KEY, ad TEXT);');

    const explainSql = buildExplainQuery('sqlite', 'SELECT * FROM urunler WHERE id = 1');
    const res = await driver.executeQuery('exp-1', explainSql);
    expect(res.rowCount).toBeGreaterThan(0);
    await driver.disconnect();
  });
});
