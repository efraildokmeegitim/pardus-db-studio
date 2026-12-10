import * as XLSX from 'xlsx';
import type { DbDriverType } from '../types/database';
import type { ParsedTabularData } from './importData';

export interface ParsedExcelWorkbook {
  sheetNames: string[];
  sheets: Record<string, ParsedTabularData>;
}

export function readExcelWorkbook(buffer: ArrayBuffer | Uint8Array): ParsedExcelWorkbook {
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheets: Record<string, ParsedTabularData> = {};

  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    if (!ws) continue;
    const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, {
      defval: null,
    });
    const headerSet = new Set<string>();
    for (const r of rawRows) {
      Object.keys(r).forEach((k) => headerSet.add(k));
    }
    sheets[name] = {
      headers: Array.from(headerSet),
      rows: rawRows,
    };
  }

  return {
    sheetNames: wb.SheetNames,
    sheets,
  };
}

export interface ExcelExportSheet {
  name: string;
  columns: string[];
  rows: Record<string, unknown>[];
}

export function exportTablesToExcelBytes(sheets: ExcelExportSheet[]): Uint8Array {
  const wb = XLSX.utils.book_new();

  for (const sheet of sheets) {
    const safeName = sheet.name.slice(0, 31).replace(/[\\/*?:[\]]/g, '_') || 'Sayfa';
    const normalizedRows = sheet.rows.map((r) => {
      const out: Record<string, unknown> = {};
      for (const col of sheet.columns) {
        const val = r[col];
        out[col] = val !== null && typeof val === 'object' ? JSON.stringify(val) : (val ?? null);
      }
      return out;
    });

    const ws =
      normalizedRows.length > 0
        ? XLSX.utils.json_to_sheet(normalizedRows, { header: sheet.columns })
        : XLSX.utils.aoa_to_sheet([sheet.columns]);
    XLSX.utils.book_append_sheet(wb, ws, safeName);
  }

  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer | Uint8Array;
  return out instanceof Uint8Array ? out : new Uint8Array(out);
}

export function downloadBinaryFile(
  filename: string,
  bytes: Uint8Array,
  mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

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

function qualify(driver: DbDriverType, schema: string | undefined, table: string): string {
  const t = esc(driver, table);
  if (!schema || (driver === 'sqlite' && schema === 'main')) {
    return t;
  }
  return `${esc(driver, schema)}.${t}`;
}

function inferColumnType(
  driver: DbDriverType,
  values: unknown[],
): string {
  const nonNull = values.filter((v) => v !== null && v !== undefined && String(v).trim() !== '');
  if (nonNull.length === 0) return driver === 'mssql' ? 'NVARCHAR(MAX)' : 'TEXT';

  const allNumbers = nonNull.every((v) => typeof v === 'number' || /^-?\d+(\.\d+)?$/.test(String(v).trim()));
  if (allNumbers) {
    const allInts = nonNull.every((v) => Number.isInteger(Number(v)));
    if (allInts) return driver === 'postgres' ? 'BIGINT' : 'INTEGER';
    return driver === 'postgres' ? 'DOUBLE PRECISION' : driver === 'mssql' ? 'FLOAT' : 'REAL';
  }

  const allBools = nonNull.every((v) => typeof v === 'boolean' || /^(true|false)$/i.test(String(v).trim()));
  if (allBools) {
    return driver === 'mssql' ? 'BIT' : driver === 'sqlite' ? 'INTEGER' : 'BOOLEAN';
  }

  return driver === 'mysql' ? 'TEXT' : driver === 'mssql' ? 'NVARCHAR(MAX)' : 'TEXT';
}

export function buildCreateTableFromHeaders(
  driver: DbDriverType,
  schema: string | undefined,
  tableName: string,
  headers: string[],
  sampleRows: Record<string, unknown>[],
): string {
  const colDefs = headers.map((header) => {
    const samples = sampleRows.slice(0, 50).map((r) => r[header]);
    const dataType = inferColumnType(driver, samples);
    return `  ${esc(driver, header)} ${dataType}`;
  });
  return `CREATE TABLE ${qualify(driver, schema, tableName)} (\n${colDefs.join(',\n')}\n);`;
}
