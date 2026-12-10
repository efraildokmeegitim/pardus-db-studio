import { describe, expect, it } from 'vitest';
import { SqliteDriver } from '../electron/worker/drivers/sqlite';
import type { ColumnInfo, ForeignKeyInfo, TableInfo } from '../src/types/database';
import { analyzeSchemaHealth } from '../src/utils/schemaAdvisor';
import { generateSmartSql } from '../src/utils/smartSqlGenerator';
import { analyzeSqlSafety, suggestJoinsForSql } from '../src/utils/sqlSafety';

describe('Smart Features — Schema Advisor, SQL Safety & Natural Language SQL', () => {
  const tables: TableInfo[] = [
    { schema: 'main', name: 'kullanicilar', type: 'table' },
    { schema: 'main', name: 'siparisler', type: 'table' },
    { schema: 'main', name: 'loglar', type: 'table' },
  ];

  const columnsByTable: Record<string, ColumnInfo[]> = {
    'main.kullanicilar': [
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
        name: 'ad_soyad',
        dataType: 'TEXT',
        nullable: false,
        defaultValue: null,
        isPrimaryKey: false,
        isForeignKey: false,
        isUnique: false,
        isAutoIncrement: false,
      },
    ],
    'main.siparisler': [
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
        name: 'kullanici_id',
        dataType: 'INTEGER',
        nullable: false,
        defaultValue: null,
        isPrimaryKey: false,
        isForeignKey: true,
        isUnique: false,
        isAutoIncrement: false,
      },
      {
        name: 'toplam_tutar',
        dataType: 'REAL',
        nullable: false,
        defaultValue: '0',
        isPrimaryKey: false,
        isForeignKey: false,
        isUnique: false,
        isAutoIncrement: false,
      },
    ],
    'main.loglar': [
      {
        name: 'mesaj',
        dataType: 'TEXT',
        nullable: true,
        defaultValue: null,
        isPrimaryKey: false,
        isForeignKey: false,
        isUnique: false,
        isAutoIncrement: false,
      },
    ],
  };

  const fks: ForeignKeyInfo[] = [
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
  ];

  it('analyzeSchemaHealth PK eksikliğini ve indekssiz FK kolonunu tespit eder', () => {
    const report = analyzeSchemaHealth('postgres', tables, columnsByTable, fks);
    expect(report.score).toBeLessThan(100);
    expect(report.issues.some((i) => i.severity === 'critical' && i.table === 'loglar')).toBe(true);
    expect(
      report.issues.some(
        (i) => i.severity === 'warning' && i.table === 'siparisler' && i.column === 'kullanici_id',
      ),
    ).toBe(true);
  });

  it('analyzeSqlSafety WHERE olmayan DELETE/UPDATE ve DROP TABLE sorgularını yakalar', () => {
    const delWarn = analyzeSqlSafety('DELETE FROM siparisler;');
    expect(delWarn.some((w) => w.code === 'DESTRUCTIVE_NO_WHERE' && w.requiresConfirmation)).toBe(
      true,
    );

    const safeDel = analyzeSqlSafety('DELETE FROM siparisler WHERE id = 5;');
    expect(safeDel.some((w) => w.requiresConfirmation)).toBe(false);

    const dropWarn = analyzeSqlSafety('DROP TABLE loglar;');
    expect(dropWarn.some((w) => w.code === 'SCHEMA_DROP' && w.requiresConfirmation)).toBe(true);
  });

  it('suggestJoinsForSql FROM tablosuna göre JOIN önerir', () => {
    const joins = suggestJoinsForSql('SELECT * FROM siparisler', fks);
    expect(joins).toHaveLength(1);
    expect(joins[0]?.joinClause).toContain('JOIN kullanicilar ON siparisler.kullanici_id = kullanicilar.id');
  });

  it('generateSmartSql Türkçe doğal dil komutunu geçerli SQLite SQL sorgusuna çevirir ve çalıştırır', async () => {
    const driver = new SqliteDriver();
    await driver.connect({
      id: 'smart-mem',
      name: 'Smart Mem',
      driver: 'sqlite',
      env: 'local',
      filePath: ':memory:',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    await driver.executeQuery(
      'init-1',
      'CREATE TABLE kullanicilar (id INTEGER PRIMARY KEY, ad_soyad TEXT);',
    );
    await driver.executeQuery(
      'init-2',
      "INSERT INTO kullanicilar VALUES (1, 'Ayşe'), (2, 'Mehmet');",
    );

    const generated = generateSmartSql(
      'kullanıcılar tablosunda kaç kayıt var?',
      'sqlite',
      'main',
      tables,
      columnsByTable,
      fks,
    );
    expect(generated.sql).toContain('COUNT(*)');
    const res = await driver.executeQuery('smart-1', generated.sql);
    expect(res.rows[0]?.toplam_kayit).toBe(2);

    await driver.disconnect();
  });
});
