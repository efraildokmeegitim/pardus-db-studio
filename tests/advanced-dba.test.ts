import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SqliteDriver } from '../electron/worker/drivers/sqlite';
import type { ColumnInfo } from '../src/types/database';
import { autoMapColumns, parseCsvText, parseJsonText } from '../src/utils/importData';
import { generateMockRows } from '../src/utils/mockDataGenerator';
import { generateSchemaDumpSql } from '../src/utils/sqlDump';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('Advanced DBA Tools — Import, SQL Dump & Mock Data', () => {
  it('parseCsvText UTF-8 BOM, noktalı virgül ve tırnaklı satırları doğru ayrıştırır', () => {
    const csv = '\uFEFF"Ad Soyad";Eposta;Not\r\n"Ayşe ""Yılmaz""";ayse@pardus.org.tr;"Satır 1; detay"\r\n';
    const parsed = parseCsvText(csv);
    expect(parsed.headers).toEqual(['Ad Soyad', 'Eposta', 'Not']);
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0]?.['Ad Soyad']).toBe('Ayşe "Yılmaz"');
    expect(parsed.rows[0]?.['Not']).toBe('Satır 1; detay');
  });

  it('parseJsonText ve autoMapColumns kolonları Türkçe karakter duyarlı eşleştirir', () => {
    const json = JSON.stringify([{ adSoyad: 'Mehmet Kaya', eposta: 'm@pardus.org.tr' }]);
    const parsed = parseJsonText(json);
    expect(parsed.headers).toEqual(['adSoyad', 'eposta']);

    const targetCols: ColumnInfo[] = [
      {
        name: 'ad_soyad',
        dataType: 'TEXT',
        nullable: false,
        defaultValue: null,
        isPrimaryKey: false,
        isForeignKey: false,
        isUnique: false,
        isAutoIncrement: false,
      },
      {
        name: 'eposta',
        dataType: 'TEXT',
        nullable: false,
        defaultValue: null,
        isPrimaryKey: false,
        isForeignKey: false,
        isUnique: true,
        isAutoIncrement: false,
      },
    ];
    const map = autoMapColumns(parsed.headers, targetCols);
    expect(map.adSoyad).toBe('ad_soyad');
    expect(map.eposta).toBe('eposta');
  });

  it('generateSchemaDumpSql şema ve veri içeren eksiksiz SQL yedeği üretir', () => {
    const dump = generateSchemaDumpSql(
      'postgres',
      [{ schema: 'public', name: 'kategoriler', type: 'table' }],
      {
        'public.kategoriler': [
          {
            name: 'id',
            dataType: 'INTEGER',
            nullable: false,
            defaultValue: null,
            isPrimaryKey: true,
            isForeignKey: false,
            isUnique: true,
            isAutoIncrement: true,
          },
          {
            name: 'ad',
            dataType: 'TEXT',
            nullable: false,
            defaultValue: null,
            isPrimaryKey: false,
            isForeignKey: false,
            isUnique: false,
            isAutoIncrement: false,
          },
        ],
      },
      [],
      { 'public.kategoriler': [{ id: 1, ad: 'Donanım' }] },
      { includeSchema: true, includeData: true },
    );

    expect(dump).toContain('CREATE TABLE "public"."kategoriler"');
    expect(dump).toContain('INSERT INTO "public"."kategoriler" ("id", "ad") VALUES (1, \'Donanım\');');
  });

  it('generateMockRows örnek SQLite veritabanına FK uyumlu 10 yeni sipariş ekler', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pardus-mock-'));
    tempDirs.push(dir);
    const dbPath = path.join(dir, 'sample.db');
    SqliteDriver.createSampleDatabase(dbPath);

    const driver = new SqliteDriver();
    await driver.connect({
      id: 'mock-1',
      name: 'Mock',
      driver: 'sqlite',
      env: 'local',
      filePath: dbPath,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    const cols = await driver.getTableColumns('main', 'siparisler');
    const users = await driver.fetchTableRows('main', 'kullanicilar', { limit: 100, offset: 0 });
    const userIds = users.rows.map((r) => r.id);

    const mockRows = generateMockRows(cols, 10, { kullanici_id: userIds });
    expect(mockRows).toHaveLength(10);

    for (const row of mockRows) {
      await driver.insertRow('main', 'siparisler', row);
    }

    const after = await driver.fetchTableRows('main', 'siparisler', { limit: 100, offset: 0 });
    expect(after.totalCount).toBe(12); // 2 örnek + 10 yeni

    await driver.disconnect();
  });
});
