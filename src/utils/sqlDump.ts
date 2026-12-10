import type {
  ColumnInfo,
  DbDriverType,
  ForeignKeyInfo,
  TableInfo,
} from '../types/database';
import { exportToSqlInsert } from './exportData';

function esc(driver: DbDriverType, id: string): string {
  switch (driver) {
    case 'mysql':
      return `\`${id.replace(/`/g, '``')}\``;
    case 'mssql':
      return `[${id.replace(/\]/g, ']]')}]`;
    case 'postgres':
    case 'sqlite':
    default:
      return `"${id.replace(/"/g, '""')}"`;
  }
}

function qualify(driver: DbDriverType, schema: string, table: string): string {
  const t = esc(driver, table);
  if (!schema || (driver === 'sqlite' && schema === 'main')) {
    return t;
  }
  return `${esc(driver, schema)}.${t}`;
}

export interface DumpOptions {
  includeSchema: boolean;
  includeData: boolean;
}

export function generateSchemaDumpSql(
  driver: DbDriverType,
  tables: TableInfo[],
  columnsByTable: Record<string, ColumnInfo[]>,
  foreignKeys: ForeignKeyInfo[],
  rowsByTable: Record<string, Record<string, unknown>[]>,
  options: DumpOptions,
): string {
  const parts: string[] = [
    `-- Pardus DB Studio SQL Yedeği (${driver.toUpperCase()})`,
    `-- Tarih: ${new Date().toISOString()}`,
    '',
  ];

  const tableOnly = tables.filter((t) => t.type === 'table');

  if (options.includeSchema) {
    for (const tbl of tableOnly) {
      const cols = columnsByTable[`${tbl.schema}.${tbl.name}`] ?? [];
      if (cols.length === 0) continue;

      const pkCols = cols.filter((c) => c.isPrimaryKey);
      const singlePk = pkCols.length === 1;
      const lines: string[] = [];

      for (const col of cols) {
        const colParts = [esc(driver, col.name), col.dataType || 'TEXT'];
        if (singlePk && col.isPrimaryKey) {
          colParts.push('PRIMARY KEY');
          if (driver === 'sqlite' && col.isAutoIncrement) {
            colParts.push('AUTOINCREMENT');
          }
        } else {
          if (!col.nullable) colParts.push('NOT NULL');
          if (col.isUnique) colParts.push('UNIQUE');
        }
        if (col.defaultValue !== null && col.defaultValue.trim() !== '') {
          colParts.push(`DEFAULT ${col.defaultValue.trim()}`);
        }
        lines.push(`  ${colParts.join(' ')}`);
      }

      if (pkCols.length > 1) {
        lines.push(`  PRIMARY KEY (${pkCols.map((c) => esc(driver, c.name)).join(', ')})`);
      }

      const tblFks = foreignKeys.filter(
        (fk) => fk.sourceSchema === tbl.schema && fk.sourceTable === tbl.name,
      );
      for (const fk of tblFks) {
        lines.push(
          `  CONSTRAINT ${esc(driver, fk.name)} FOREIGN KEY (${esc(
            driver,
            fk.sourceColumn,
          )}) REFERENCES ${qualify(driver, fk.targetSchema, fk.targetTable)} (${esc(
            driver,
            fk.targetColumn,
          )}) ON DELETE ${fk.onDelete} ON UPDATE ${fk.onUpdate}`,
        );
      }

      parts.push(`CREATE TABLE ${qualify(driver, tbl.schema, tbl.name)} (\n${lines.join(',\n')}\n);`);
      parts.push('');
    }
  }

  if (options.includeData) {
    for (const tbl of tableOnly) {
      const cols = columnsByTable[`${tbl.schema}.${tbl.name}`] ?? [];
      const rows = rowsByTable[`${tbl.schema}.${tbl.name}`] ?? [];
      if (rows.length === 0 || cols.length === 0) continue;

      parts.push(`-- Veri: ${tbl.name} (${rows.length} satır)`);
      parts.push(
        exportToSqlInsert(
          driver,
          tbl.schema,
          tbl.name,
          cols.map((c) => ({ name: c.name })),
          rows,
        ),
      );
      parts.push('');
    }
  }

  return parts.join('\n').trim() + '\n';
}
