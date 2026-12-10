import type { DbDriverType, QueryColumn } from '../types/database';

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = typeof value === 'object' ? JSON.stringify(value) : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportToCsv(columns: QueryColumn[], rows: Record<string, unknown>[]): string {
  const header = columns.map((c) => escapeCsvCell(c.name)).join(',');
  const lines = rows.map((row) =>
    columns.map((c) => escapeCsvCell(row[c.name])).join(','),
  );
  // UTF-8 BOM ekleyerek Excel/LibreOffice Calc Türkçe karakter uyumluluğu sağla
  return `\uFEFF${[header, ...lines].join('\r\n')}`;
}

export function exportToJson(rows: Record<string, unknown>[]): string {
  return JSON.stringify(rows, null, 2);
}

function escapeSqlId(driver: DbDriverType, id: string): string {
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

function serializeSqlValue(value: unknown): string {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'NULL';
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  const str = typeof value === 'object' ? JSON.stringify(value) : String(value);
  return `'${str.replace(/'/g, "''")}'`;
}

export function exportToSqlInsert(
  driver: DbDriverType,
  schema: string | undefined,
  table: string,
  columns: QueryColumn[],
  rows: Record<string, unknown>[],
): string {
  if (rows.length === 0 || columns.length === 0) return '';
  const qualified =
    !schema || (driver === 'sqlite' && schema === 'main')
      ? escapeSqlId(driver, table)
      : `${escapeSqlId(driver, schema)}.${escapeSqlId(driver, table)}`;
  const colsSql = columns.map((c) => escapeSqlId(driver, c.name)).join(', ');

  return rows
    .map((row) => {
      const vals = columns.map((c) => serializeSqlValue(row[c.name])).join(', ');
      return `INSERT INTO ${qualified} (${colsSql}) VALUES (${vals});`;
    })
    .join('\n');
}

export function downloadBlob(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
