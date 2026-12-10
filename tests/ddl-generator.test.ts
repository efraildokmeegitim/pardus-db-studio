import { describe, expect, it } from 'vitest';
import { SqliteDriver } from '../electron/worker/drivers/sqlite';
import { generateDiagramDdl } from '../src/components/diagram/ddlGenerator';
import type {
  BaselineTableSnapshot,
  DiagramRelationEdgeData,
  DiagramTableNodeData,
} from '../src/components/diagram/types';

describe('DDL Generator', () => {
  it('PostgreSQL için CREATE TABLE, ALTER TABLE ADD COLUMN ve ADD CONSTRAINT FOREIGN KEY üretir', () => {
    const baseline: Record<string, BaselineTableSnapshot> = {
      kullanicilar: {
        schema: 'public',
        tableName: 'kullanicilar',
        columns: ['id', 'ad'],
      },
    };

    const currentTables: DiagramTableNodeData[] = [
      {
        schema: 'public',
        tableName: 'kullanicilar',
        color: '#14B8A6',
        isNew: false,
        columns: [
          {
            id: '1',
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
            id: '2',
            name: 'ad',
            dataType: 'TEXT',
            nullable: false,
            defaultValue: null,
            isPrimaryKey: false,
            isForeignKey: false,
            isUnique: false,
            isAutoIncrement: false,
          },
          {
            id: '3',
            name: 'telefon',
            dataType: 'VARCHAR(32)',
            nullable: true,
            defaultValue: null,
            isPrimaryKey: false,
            isForeignKey: false,
            isUnique: false,
            isAutoIncrement: false,
            isNew: true,
          },
        ],
      },
      {
        schema: 'public',
        tableName: 'faturalar',
        color: '#38BDF8',
        isNew: true,
        columns: [
          {
            id: '4',
            name: 'id',
            dataType: 'INTEGER',
            nullable: false,
            defaultValue: null,
            isPrimaryKey: true,
            isForeignKey: false,
            isUnique: true,
            isAutoIncrement: true,
            isNew: true,
          },
          {
            id: '5',
            name: 'kullanici_id',
            dataType: 'INTEGER',
            nullable: false,
            defaultValue: null,
            isPrimaryKey: false,
            isForeignKey: true,
            isUnique: false,
            isAutoIncrement: false,
            isNew: true,
          },
        ],
      },
    ];

    const relations: DiagramRelationEdgeData[] = [
      {
        constraintName: 'fk_faturalar_kullanici',
        sourceTable: 'faturalar',
        sourceColumn: 'kullanici_id',
        targetTable: 'kullanicilar',
        targetColumn: 'id',
        relationType: '1:N',
        onDelete: 'CASCADE',
        onUpdate: 'NO ACTION',
        isNew: true,
      },
    ];

    const res = generateDiagramDdl('postgres', baseline, currentTables, relations);
    expect(res.changeCount).toBe(3);
    expect(res.fullSql).toContain('CREATE TABLE "public"."faturalar"');
    expect(res.fullSql).toContain('SERIAL PRIMARY KEY');
    expect(res.fullSql).toContain(
      'CONSTRAINT "fk_faturalar_kullanici" FOREIGN KEY ("kullanici_id") REFERENCES "public"."kullanicilar" ("id") ON DELETE CASCADE ON UPDATE NO ACTION',
    );
    expect(res.fullSql).toContain(
      'ALTER TABLE "public"."kullanicilar" ADD COLUMN "telefon" VARCHAR(32);',
    );
  });

  it('üretilen SQLite DDL betiğini gerçek bellek içi SqliteDriver üzerinde çalıştırır', async () => {
    const driver = new SqliteDriver();
    await driver.connect({
      id: 'ddl-mem',
      name: 'DDL Mem',
      driver: 'sqlite',
      env: 'local',
      filePath: ':memory:',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    await driver.executeQuery(
      'init',
      'CREATE TABLE kullanicilar (id INTEGER PRIMARY KEY AUTOINCREMENT, ad TEXT NOT NULL);',
    );

    const baseline: Record<string, BaselineTableSnapshot> = {
      kullanicilar: {
        schema: 'main',
        tableName: 'kullanicilar',
        columns: ['id', 'ad'],
      },
    };

    const currentTables: DiagramTableNodeData[] = [
      {
        schema: 'main',
        tableName: 'kullanicilar',
        color: '#14B8A6',
        isNew: false,
        columns: [
          {
            id: '1',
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
            id: '2',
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
      {
        schema: 'main',
        tableName: 'notlar',
        color: '#38BDF8',
        isNew: true,
        columns: [
          {
            id: '3',
            name: 'id',
            dataType: 'INTEGER',
            nullable: false,
            defaultValue: null,
            isPrimaryKey: true,
            isForeignKey: false,
            isUnique: true,
            isAutoIncrement: true,
            isNew: true,
          },
          {
            id: '4',
            name: 'kullanici_id',
            dataType: 'INTEGER',
            nullable: false,
            defaultValue: null,
            isPrimaryKey: false,
            isForeignKey: true,
            isUnique: false,
            isAutoIncrement: false,
            isNew: true,
          },
          {
            id: '5',
            name: 'icerik',
            dataType: 'TEXT',
            nullable: false,
            defaultValue: null,
            isPrimaryKey: false,
            isForeignKey: false,
            isUnique: false,
            isAutoIncrement: false,
            isNew: true,
          },
        ],
      },
    ];

    const relations: DiagramRelationEdgeData[] = [
      {
        constraintName: 'fk_notlar_kullanici',
        sourceTable: 'notlar',
        sourceColumn: 'kullanici_id',
        targetTable: 'kullanicilar',
        targetColumn: 'id',
        relationType: '1:N',
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE',
        isNew: true,
      },
    ];

    const res = generateDiagramDdl('sqlite', baseline, currentTables, relations);
    for (const stmt of res.statements) {
      if (!stmt.trim().startsWith('--')) {
        await driver.executeQuery('ddl-apply', stmt);
      }
    }

    const tables = await driver.listTables('main');
    expect(tables.map((t) => t.name)).toContain('notlar');

    const fks = await driver.getForeignKeys('main');
    expect(fks.some((fk) => fk.sourceTable === 'notlar' && fk.targetTable === 'kullanicilar')).toBe(
      true,
    );

    await driver.disconnect();
  });
});
