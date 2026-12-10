import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SqliteDriver } from '../electron/worker/drivers/sqlite';
import { transferTablesBetweenDrivers } from '../electron/worker/transfer';
import {
  buildCreateTableFromHeaders,
  exportTablesToExcelBytes,
  readExcelWorkbook,
} from '../src/utils/excelUtils';
import { splitSqlStatements } from '../src/utils/sqlSplitter';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('Universal Import/Export & DB-to-DB Transfer', () => {
  it('splitSqlStatements string içindeki ; ve yorumları koruyarak deyimleri ayırır', () => {
    const sql = `
      -- İlk yorum; bu bölünmemeli
      CREATE TABLE test (id INT, notlar TEXT);
      /* Blok yorum; içeride noktalı virgül */
      INSERT INTO test VALUES (1, 'Merhaba; Dünya');
      INSERT INTO test VALUES (2, 'İkinci ''satır''');
    `;
    const stmts = splitSqlStatements(sql);
    expect(stmts).toHaveLength(3);
    expect(stmts[1]).toContain("'Merhaba; Dünya'");
    expect(stmts[2]).toContain("'İkinci ''satır'''");
  });

  it('exportTablesToExcelBytes ve readExcelWorkbook çoklu sayfa + Türkçe karakterleri korur', () => {
    const bytes = exportTablesToExcelBytes([
      {
        name: 'Kullanıcılar',
        columns: ['id', 'ad_soyad'],
        rows: [{ id: 1, ad_soyad: 'Ayşe Yılmaz' }],
      },
      {
        name: 'Ürünler',
        columns: ['id', 'fiyat'],
        rows: [{ id: 10, fiyat: 2450.5 }],
      },
    ]);

    const wb = readExcelWorkbook(bytes);
    expect(wb.sheetNames).toEqual(['Kullanıcılar', 'Ürünler']);
    expect(wb.sheets['Kullanıcılar']?.rows[0]?.ad_soyad).toBe('Ayşe Yılmaz');
    expect(wb.sheets['Ürünler']?.rows[0]?.fiyat).toBe(2450.5);
  });

  it('buildCreateTableFromHeaders kolon tiplerini tahmin ederek DDL üretir', () => {
    const ddl = buildCreateTableFromHeaders(
      'postgres',
      'public',
      'satislar',
      ['adet', 'tutar', 'aciklama'],
      [{ adet: 5, tutar: 199.9, aciklama: 'Deneme' }],
    );
    expect(ddl).toContain('"adet" BIGINT');
    expect(ddl).toContain('"tutar" DOUBLE PRECISION');
    expect(ddl).toContain('"aciklama" TEXT');
  });

  it('transferTablesBetweenDrivers bir SQLite veritabanından diğerine şema ve verileri aktarır', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pardus-xfer-'));
    tempDirs.push(dir);
    const srcPath = path.join(dir, 'source.db');
    const dstPath = path.join(dir, 'target.db');
    SqliteDriver.createSampleDatabase(srcPath);

    const src = new SqliteDriver();
    const dst = new SqliteDriver();
    await src.connect({
      id: 'src',
      name: 'Src',
      driver: 'sqlite',
      env: 'local',
      filePath: srcPath,
      createdAt: '',
      updatedAt: '',
    });
    await dst.connect({
      id: 'dst',
      name: 'Dst',
      driver: 'sqlite',
      env: 'local',
      filePath: dstPath,
      createdAt: '',
      updatedAt: '',
    });

    const res = await transferTablesBetweenDrivers(
      src,
      'main',
      dst,
      'sqlite',
      'main',
      ['kullanicilar', 'urunler'],
      true,
    );

    expect(res.errors).toEqual([]);
    expect(res.tablesTransferred).toBe(2);
    expect(res.rowsTransferred).toBe(6);

    const dstUsers = await dst.fetchTableRows('main', 'kullanicilar', { limit: 50, offset: 0 });
    expect(dstUsers.totalCount).toBe(3);

    await src.disconnect();
    await dst.disconnect();
  });
});
