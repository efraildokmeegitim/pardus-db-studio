import type { DbDriverType } from '../types/database';

function escId(driver: DbDriverType, identifier: string): string {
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

function qualify(driver: DbDriverType, schema: string | undefined, table: string): string {
  const t = escId(driver, table);
  if (!schema || (driver === 'sqlite' && schema === 'main')) {
    return t;
  }
  return `${escId(driver, schema)}.${t}`;
}

export function buildExplainQuery(driver: DbDriverType, rawSql: string): string {
  const cleaned = rawSql.trim().replace(/;+$/, '');
  if (!cleaned) return '';

  switch (driver) {
    case 'postgres':
      return `EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT) ${cleaned}`;
    case 'mysql':
      return `EXPLAIN ${cleaned}`;
    case 'mssql':
      return `SET SHOWPLAN_TEXT ON;\n${cleaned};\nSET SHOWPLAN_TEXT OFF;`;
    case 'sqlite':
    default:
      return `EXPLAIN QUERY PLAN ${cleaned}`;
  }
}

export function buildSelectPreviewQuery(
  driver: DbDriverType,
  schema: string | undefined,
  table: string,
  limit = 100,
): string {
  const qTable = qualify(driver, schema, table);
  const safeLimit = Math.max(1, Math.min(limit, 5000));
  if (driver === 'mssql') {
    return `SELECT TOP ${safeLimit} * FROM ${qTable};`;
  }
  return `SELECT * FROM ${qTable} LIMIT ${safeLimit};`;
}
