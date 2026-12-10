import crypto from 'node:crypto';
import type { ColumnInfo, DbDriverType, TransferResult } from '../../src/types/database';
import { escapeIdentifier, qualifyTableName } from './drivers/escaping';
import type { DatabaseDriver } from './drivers/types';

function mapColumnType(targetDriver: DbDriverType, rawType: string): string {
  const upper = (rawType || 'TEXT').toUpperCase();
  if (targetDriver === 'sqlite') {
    if (/INT/.test(upper)) return 'INTEGER';
    if (/REAL|FLOAT|DOUBLE|NUMERIC|DECIMAL/.test(upper)) return 'REAL';
    if (/BLOB|BYTEA/.test(upper)) return 'BLOB';
    return 'TEXT';
  }
  if (targetDriver === 'postgres') {
    if (/AUTOINCREMENT|SERIAL/.test(upper)) return 'BIGINT';
    if (/INT/.test(upper)) return 'INTEGER';
    if (/REAL|FLOAT|DOUBLE/.test(upper)) return 'DOUBLE PRECISION';
    if (/BOOL|BIT/.test(upper)) return 'BOOLEAN';
    return 'TEXT';
  }
  if (targetDriver === 'mysql') {
    if (/INT/.test(upper)) return 'BIGINT';
    if (/REAL|FLOAT|DOUBLE/.test(upper)) return 'DOUBLE';
    if (/BOOL/.test(upper)) return 'TINYINT(1)';
    return 'TEXT';
  }
  if (/INT/.test(upper)) return 'BIGINT';
  if (/REAL|FLOAT|DOUBLE/.test(upper)) return 'FLOAT';
  if (/BOOL/.test(upper)) return 'BIT';
  return 'NVARCHAR(MAX)';
}

function buildCreateTableSql(
  targetDriver: DbDriverType,
  targetSchema: string,
  tableName: string,
  columns: ColumnInfo[],
): string {
  const pkCols = columns.filter((c) => c.isPrimaryKey);
  const singlePk = pkCols.length === 1;

  const lines = columns.map((col) => {
    const parts = [escapeIdentifier(targetDriver, col.name), mapColumnType(targetDriver, col.dataType)];
    if (singlePk && col.isPrimaryKey) {
      parts.push('PRIMARY KEY');
    } else if (!col.nullable) {
      parts.push('NOT NULL');
    }
    return `  ${parts.join(' ')}`;
  });

  if (pkCols.length > 1) {
    lines.push(
      `  PRIMARY KEY (${pkCols.map((c) => escapeIdentifier(targetDriver, c.name)).join(', ')})`,
    );
  }

  return `CREATE TABLE IF NOT EXISTS ${qualifyTableName(targetDriver, targetSchema, tableName)} (\n${lines.join(',\n')}\n);`;
}

export async function transferTablesBetweenDrivers(
  sourceDriver: DatabaseDriver,
  sourceSchema: string,
  targetDriver: DatabaseDriver,
  targetDriverType: DbDriverType,
  targetSchema: string,
  tableNames: string[],
  createIfMissing = true,
): Promise<TransferResult> {
  let tablesTransferred = 0;
  let rowsTransferred = 0;
  const errors: string[] = [];

  for (const tableName of tableNames) {
    try {
      const cols = await sourceDriver.getTableColumns(sourceSchema, tableName);
      if (cols.length === 0) continue;

      if (createIfMissing) {
        if (targetDriverType === 'mssql') {
          const createSql = buildCreateTableSql(targetDriverType, targetSchema, tableName, cols).replace(
            'CREATE TABLE IF NOT EXISTS ',
            'CREATE TABLE ',
          );
          await targetDriver.executeQuery(crypto.randomUUID(), createSql).catch(() => undefined);
        } else {
          const createSql = buildCreateTableSql(targetDriverType, targetSchema, tableName, cols);
          await targetDriver.executeQuery(crypto.randomUUID(), createSql);
        }
      }

      let offset = 0;
      const batchSize = 500;
      while (true) {
        const page = await sourceDriver.fetchTableRows(sourceSchema, tableName, {
          limit: batchSize,
          offset,
        });
        if (page.rows.length === 0) break;

        for (const row of page.rows) {
          await targetDriver.insertRow(targetSchema, tableName, row);
          rowsTransferred += 1;
        }

        if (page.rows.length < batchSize || offset + page.rows.length >= page.totalCount) {
          break;
        }
        offset += batchSize;
      }

      tablesTransferred += 1;
    } catch (err) {
      errors.push(`${tableName}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return { tablesTransferred, rowsTransferred, errors };
}
