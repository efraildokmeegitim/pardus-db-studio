import type { ColumnInfo } from '../types/database';

export interface ParsedTabularData {
  headers: string[];
  rows: Record<string, unknown>[];
}

function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ı/g, 'i')
    .replace(/İ/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/[^a-z0-9]/g, '');
}

function detectCsvDelimiter(firstLine: string): ',' | ';' | '\t' {
  let commas = 0;
  let semis = 0;
  let tabs = 0;
  let inQuotes = false;
  for (let i = 0; i < firstLine.length; i += 1) {
    const ch = firstLine[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === ',') commas += 1;
      else if (ch === ';') semis += 1;
      else if (ch === '\t') tabs += 1;
    }
  }
  if (semis > commas && semis >= tabs) return ';';
  if (tabs > commas && tabs > semis) return '\t';
  return ',';
}

export function parseCsvText(rawText: string): ParsedTabularData {
  const text = rawText.replace(/^\uFEFF/, '').trim();
  if (!text) return { headers: [], rows: [] };

  const firstNewline = text.search(/\r?\n/);
  const firstLine = firstNewline >= 0 ? text.slice(0, firstNewline) : text;
  const delimiter = detectCsvDelimiter(firstLine);

  const matrix: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell);
      matrix.push(row);
      row = [];
      cell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell);
      matrix.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell);
  matrix.push(row);

  if (matrix.length === 0) return { headers: [], rows: [] };
  const headers = matrix[0]!.map((h) => h.trim()).filter(Boolean);
  const rows: Record<string, unknown>[] = [];

  for (let r = 1; r < matrix.length; r += 1) {
    const values = matrix[r]!;
    if (values.length === 1 && values[0] === '') continue;
    const obj: Record<string, unknown> = {};
    headers.forEach((h, idx) => {
      const val = values[idx];
      obj[h] = val === '' || val === undefined ? null : val;
    });
    rows.push(obj);
  }

  return { headers, rows };
}

export function parseJsonText(rawText: string): ParsedTabularData {
  const parsed = JSON.parse(rawText);
  if (!Array.isArray(parsed)) {
    throw new Error('JSON verisi bir dizi ([...]) olmalıdır');
  }
  const headerSet = new Set<string>();
  const rows: Record<string, unknown>[] = [];
  for (const item of parsed) {
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      const rec = item as Record<string, unknown>;
      Object.keys(rec).forEach((k) => headerSet.add(k));
      rows.push(rec);
    }
  }
  return { headers: Array.from(headerSet), rows };
}

export function autoMapColumns(
  sourceHeaders: string[],
  targetColumns: ColumnInfo[],
): Record<string, string> {
  const mapping: Record<string, string> = {};
  for (const header of sourceHeaders) {
    const normHeader = normalizeName(header);
    const exact = targetColumns.find((c) => c.name === header);
    if (exact) {
      mapping[header] = exact.name;
      continue;
    }
    const fuzzy = targetColumns.find((c) => normalizeName(c.name) === normHeader);
    if (fuzzy) {
      mapping[header] = fuzzy.name;
    }
  }
  return mapping;
}
