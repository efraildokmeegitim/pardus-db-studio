import { describe, expect, it } from 'vitest';
import { exportToCsv, exportToJson, exportToSqlInsert } from '../src/utils/exportData';

describe('Export Data Utilities', () => {
  const columns = [
    { name: 'id' },
    { name: 'ad' },
    { name: 'not' },
  ];

  const rows = [
    { id: 1, ad: 'Pardus "25"', not: 'Açıklama, virgüllü\nyeni satır' },
    { id: 2, ad: "O'Reilly", not: null },
  ];

  it('UTF-8 BOM ve RFC 4180 kaçışlarıyla CSV üretir', () => {
    const csv = exportToCsv(columns, rows);
    expect(csv.startsWith('\uFEFFid,ad,not\r\n')).toBe(true);
    expect(csv).toContain('"Pardus ""25"""');
    expect(csv).toContain('"Açıklama, virgüllü\nyeni satır"');
  });

  it('JSON formatında çıktı üretir', () => {
    const json = exportToJson(rows);
    const parsed = JSON.parse(json);
    expect(parsed).toHaveLength(2);
    expect(parsed[0].ad).toBe('Pardus "25"');
  });

  it('veritabanı lehçesine uygun INSERT SQL deyimleri üretir', () => {
    const pgSql = exportToSqlInsert('postgres', 'public', 'urunler', columns, rows);
    expect(pgSql).toContain('INSERT INTO "public"."urunler" ("id", "ad", "not") VALUES');
    expect(pgSql).toContain("'O''Reilly'");
    expect(pgSql).toContain('NULL');

    const mySql = exportToSqlInsert('mysql', 'shop', 'urunler', columns, rows);
    expect(mySql).toContain('INSERT INTO `shop`.`urunler` (`id`, `ad`, `not`) VALUES');

    const mssqlSql = exportToSqlInsert('mssql', 'dbo', 'urunler', columns, rows);
    expect(mssqlSql).toContain('INSERT INTO [dbo].[urunler] ([id], [ad], [not]) VALUES');
  });
});
