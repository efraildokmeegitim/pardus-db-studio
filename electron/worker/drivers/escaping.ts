import type { DbDriverType } from '../../../src/types/database';

/**
 * Veritabanı lehçesine göre tablo, şema veya kolon adını güvenli şekilde kaçış karakterleriyle sarmalar.
 * SQL enjeksiyonunu önlemek için tanımlayıcı içindeki kaçış karakterlerini çiftler.
 */
export function escapeIdentifier(driver: DbDriverType, identifier: string): string {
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

/**
 * Şema ve tablo adını veritabanı lehçesine uygun şekilde birleştirir.
 */
export function qualifyTableName(
  driver: DbDriverType,
  schema: string | undefined,
  table: string,
): string {
  const escapedTable = escapeIdentifier(driver, table);
  if (!schema || (driver === 'sqlite' && schema === 'main')) {
    return escapedTable;
  }
  return `${escapeIdentifier(driver, schema)}.${escapedTable}`;
}
