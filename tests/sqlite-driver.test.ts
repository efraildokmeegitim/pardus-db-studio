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

  it('fetchTableRows, insertRow, updateCell, deleteRows ve cancelQuery işlemlerini doğru çalıştırır', async () => {
    const dbPath = makeTempDbPath('crud.db');
    SqliteDriver.createSampleDatabase(dbPath);

    const driver = new SqliteDriver();
    await driver.connect({
      id: 'crud-1',
      name: 'CRUD Test',
      driver: 'sqlite',
      env: 'local',
      filePath: dbPath,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    // Sayfalama + sıralama
    const page1 = await driver.fetchTableRows('main', 'urunler', {
      limit: 2,
      offset: 0,
      orderBy: 'fiyat',
      orderDir: 'DESC',
    });
    expect(page1.totalCount).toBe(3);
    expect(page1.rows).toHaveLength(2);
    expect(Number(page1.rows[0]?.fiyat)).toBeGreaterThanOrEqual(Number(page1.rows[1]?.fiyat));

    // Filtreleme
    const filtered = await driver.fetchTableRows('main', 'kullanicilar', {
      limit: 50,
      offset: 0,
      filterText: 'ayse@pardus.org.tr',
    });
    expect(filtered.totalCount).toBe(1);
    expect(filtered.rows[0]?.ad_soyad).toBe('Ayşe Yılmaz');

    // Satır ekleme + güncelleme + silme
    const inserted = await driver.insertRow('main', 'kategoriler', {
      ad: 'Aksesuar',
      aciklama: 'Kablo ve adaptörler',
    });
    expect(inserted).toBe(1);

    const cats = await driver.fetchTableRows('main', 'kategoriler', {
      limit: 50,
      offset: 0,
      filterText: 'Aksesuar',
    });
    const newId = cats.rows[0]?.id;
    expect(newId).toBeDefined();

    const updated = await driver.updateCell(
      'main',
      'kategoriler',
      'id',
      newId,
      'aciklama',
      'Güncellenmiş açıklama',
    );
    expect(updated).toBe(1);

    const deleted = await driver.deleteRows('main', 'kategoriler', 'id', [newId]);
    expect(deleted).toBe(1);

    // İptal edilen sorgu
    await driver.cancelQuery('q-cancel');
    await expect(driver.executeQuery('q-cancel', 'SELECT 1')).rejects.toThrow(/iptal/i);

    await driver.disconnect();
  });
});
