import type { DbDriverType } from '../../types/database';
import type {
  BaselineTableSnapshot,
  DiagramColumn,
  DiagramRelationEdgeData,
  DiagramTableNodeData,
} from './types';

function esc(driver: DbDriverType, identifier: string): string {
  if (!identifier || identifier.includes('\0')) {
    throw new Error('Geçersiz SQL tanımlayıcısı');
  }
  switch (driver) {
    case 'mysql':
      return `\`${identifier.replace(/`/g, '``')}\``;
    case 'mssql':
      return `[${identifier.replace(/\]/g, ']]')}]`;
    case 'postgres':
    case 'sqlite':
    default:
      return `"${identifier.replace(/"/g, '""')}"`;
  }
}

function qualify(driver: DbDriverType, schema: string, table: string): string {
  const t = esc(driver, table);
  if (!schema || (driver === 'sqlite' && schema === 'main')) {
    return t;
  }
  return `${esc(driver, schema)}.${t}`;
}

function formatColumnType(driver: DbDriverType, col: DiagramColumn): string {
  if (col.isAutoIncrement && col.isPrimaryKey) {
    if (driver === 'postgres') return 'SERIAL';
    if (driver === 'sqlite') return 'INTEGER';
    if (driver === 'mysql') return `${col.dataType || 'INT'} AUTO_INCREMENT`;
    if (driver === 'mssql') return `${col.dataType || 'INT'} IDENTITY(1,1)`;
  }
  return col.dataType || 'TEXT';
}

function buildColumnDefinition(driver: DbDriverType, col: DiagramColumn, includeInlinePk: boolean): string {
  const parts: string[] = [esc(driver, col.name), formatColumnType(driver, col)];

  if (includeInlinePk && col.isPrimaryKey) {
    parts.push('PRIMARY KEY');
    if (driver === 'sqlite' && col.isAutoIncrement) {
      parts.push('AUTOINCREMENT');
    }
  } else {
    if (!col.nullable) parts.push('NOT NULL');
    if (col.isUnique) parts.push('UNIQUE');
  }

  if (col.defaultValue !== null && col.defaultValue.trim() !== '') {
    parts.push(`DEFAULT ${col.defaultValue.trim()}`);
  }

  return parts.join(' ');
}

export interface GeneratedDdlResult {
  statements: string[];
  fullSql: string;
  changeCount: number;
}

export function generateDiagramDdl(
  driver: DbDriverType,
  baselineTables: Record<string, BaselineTableSnapshot>,
  currentTables: DiagramTableNodeData[],
  currentRelations: DiagramRelationEdgeData[],
): GeneratedDdlResult {
  const statements: string[] = [];
  let changeCount = 0;

  // 1. Yeni tablolar için CREATE TABLE
  for (const tbl of currentTables) {
    if (!tbl.isNew) continue;
    changeCount += 1;

    const pkCols = tbl.columns.filter((c) => c.isPrimaryKey);
    const singlePk = pkCols.length === 1;
    const colLines = tbl.columns.map(
      (col) => `  ${buildColumnDefinition(driver, col, singlePk)}`,
    );

    if (pkCols.length > 1) {
      const pkList = pkCols.map((c) => esc(driver, c.name)).join(', ');
      colLines.push(`  PRIMARY KEY (${pkList})`);
    }

    // Yeni tabloya bağlı yeni FK kısıtlarını CREATE TABLE içine ekle (özellikle SQLite için gerekli)
    const tableFks = currentRelations.filter(
      (rel) => rel.isNew && rel.sourceTable === tbl.tableName,
    );
    for (const fk of tableFks) {
      const targetTableObj = currentTables.find((t) => t.tableName === fk.targetTable);
      const targetQualified = qualify(
        driver,
        targetTableObj?.schema ?? tbl.schema,
        fk.targetTable,
      );
      colLines.push(
        `  CONSTRAINT ${esc(driver, fk.constraintName)} FOREIGN KEY (${esc(driver, fk.sourceColumn)}) REFERENCES ${targetQualified} (${esc(driver, fk.targetColumn)}) ON DELETE ${fk.onDelete} ON UPDATE ${fk.onUpdate}`,
      );
    }

    const qTable = qualify(driver, tbl.schema, tbl.tableName);
    statements.push(`CREATE TABLE ${qTable} (\n${colLines.join(',\n')}\n);`);
  }

  // 2. Mevcut tablolara eklenen yeni kolonlar için ALTER TABLE ADD COLUMN
  for (const tbl of currentTables) {
    if (tbl.isNew) continue;
    const baseline = baselineTables[tbl.tableName];
    const baseCols = new Set(baseline?.columns ?? []);

    for (const col of tbl.columns) {
      if (!col.isNew && baseCols.has(col.name)) continue;
      if (baseCols.has(col.name)) continue;
      changeCount += 1;

      const qTable = qualify(driver, tbl.schema, tbl.tableName);
      const colDef = buildColumnDefinition(driver, { ...col, nullable: true }, false);
      const addKeyword = driver === 'mssql' ? 'ADD' : 'ADD COLUMN';
      statements.push(`ALTER TABLE ${qTable} ${addKeyword} ${colDef};`);
    }
  }

  // 3. Mevcut tablolara eklenen yeni FK ilişkileri için ALTER TABLE ADD CONSTRAINT
  const newTableNames = new Set(currentTables.filter((t) => t.isNew).map((t) => t.tableName));
  for (const fk of currentRelations) {
    if (!fk.isNew) continue;
    if (newTableNames.has(fk.sourceTable)) {
      // CREATE TABLE içinde zaten eklendi, sadece değişiklik sayacını artır
      changeCount += 1;
      continue;
    }

    changeCount += 1;
    const sourceTbl = currentTables.find((t) => t.tableName === fk.sourceTable);
    const targetTbl = currentTables.find((t) => t.tableName === fk.targetTable);
    const sourceQ = qualify(driver, sourceTbl?.schema ?? 'main', fk.sourceTable);
    const targetQ = qualify(driver, targetTbl?.schema ?? 'main', fk.targetTable);

    if (driver === 'sqlite') {
      statements.push(
        `-- SQLite mevcut bir tabloya sonradan ALTER TABLE ADD CONSTRAINT FOREIGN KEY desteklemez.\n-- Tablo: ${fk.sourceTable}.${fk.sourceColumn} -> ${fk.targetTable}.${fk.targetColumn} (${fk.onDelete})`,
      );
    } else {
      statements.push(
        `ALTER TABLE ${sourceQ} ADD CONSTRAINT ${esc(driver, fk.constraintName)} FOREIGN KEY (${esc(driver, fk.sourceColumn)}) REFERENCES ${targetQ} (${esc(driver, fk.targetColumn)}) ON DELETE ${fk.onDelete} ON UPDATE ${fk.onUpdate};`,
      );
    }
  }

  return {
    statements,
    fullSql: statements.join('\n\n'),
    changeCount,
  };
}
