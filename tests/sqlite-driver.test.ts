import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SqliteDriver } from '../electron/worker/drivers/sqlite';
import type { ConnectionConfig } from '../src/types/database';

const tempFiles: string[] = [];

function makeTempDbPath(name: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pardus-db-test-'));
  const filePath = path.join(dir, name);
  tempFiles.push(dir);
  return filePath;
}

afterEach(() => {
  while (tempFiles.length > 0) {
    const dir = tempFiles.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('SqliteDriver', () => {
  it('örnek veritabanını oluşturur, şemaları, tabloları, kolonları ve FK ilişkilerini okur', async () => {
    const dbPath = makeTempDbPath('ornek.db');
    SqliteDriver.createSampleDatabase(dbPath);

    const config: ConnectionConfig = {
      id: 'test-1',
      name: 'Örnek SQLite',
      driver: 'sqlite',
      env: 'local',
      filePath: dbPath,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const driver = new SqliteDriver();
    const testRes = await driver.testConnection(config);
    expect(testRes.success).toBe(true);
    expect(testRes.serverVersion).toContain('SQLite');

    const connInfo = await driver.connect(config);
    expect(connInfo.serverVersion).toContain('SQLite');

    const schemas = await driver.listSchemas();
    expect(schemas).toEqual([{ name: 'main' }]);

    const tables = await driver.listTables('main');
    const tableNames = tables.map((t) => t.name);
    expect(tableNames).toContain('kullanicilar');
    expect(tableNames).toContain('siparisler');
    expect(tableNames).toContain('siparis_kalemleri');

    const siparisCols = await driver.getTableColumns('main', 'siparisler');
    const idCol = siparisCols.find((c) => c.name === 'id');
    const userIdCol = siparisCols.find((c) => c.name === 'kullanici_id');

    expect(idCol?.isPrimaryKey).toBe(true);
    expect(userIdCol?.isForeignKey).toBe(true);
    expect(userIdCol?.references?.targetTable).toBe('kullanicilar');
    expect(userIdCol?.references?.targetColumn).toBe('id');
    expect(userIdCol?.references?.onDelete).toBe('CASCADE');

    const fks = await driver.getForeignKeys('main');
    expect(fks.length).toBeGreaterThanOrEqual(4);

    const queryRes = await driver.executeQuery(
      'q-1',
      'SELECT ad_soyad, eposta FROM kullanicilar WHERE rol = ?',
      ['yonetici'],
    );
    expect(queryRes.rowCount).toBe(1);
    expect(queryRes.rows[0]?.eposta).toBe('ayse@pardus.org.tr');

    await driver.disconnect();
  });

  it('geçersiz SQL sorgusunda anlamlı hata fırlatır', async () => {
    const driver = new SqliteDriver();
    await driver.connect({
      id: 'mem',
      name: 'Memory',
      driver: 'sqlite',
      env: 'local',
      filePath: ':memory:',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    await expect(driver.executeQuery('q-err', 'SELECT * FROM olmayan_tablo')).rejects.toThrow();
    await driver.disconnect();
  });
});
