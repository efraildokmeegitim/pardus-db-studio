import type {
  ColumnInfo,
  DbDriverType,
  ForeignKeyInfo,
  TableInfo,
} from '../types/database';

export type IssueSeverity = 'critical' | 'warning' | 'info';

export interface SchemaIssue {
  id: string;
  severity: IssueSeverity;
  table: string;
  column?: string;
  titleKey: string;
  descriptionKey: string;
  params: Record<string, string | number>;
  suggestedSql?: string;
}

export interface SchemaHealthReport {
  score: number;
  issues: SchemaIssue[];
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

function qualify(driver: DbDriverType, schema: string, table: string): string {
  const t = esc(driver, table);
  if (!schema || (driver === 'sqlite' && schema === 'main')) {
    return t;
  }
  return `${esc(driver, schema)}.${t}`;
}

export function analyzeSchemaHealth(
  driver: DbDriverType,
  tables: TableInfo[],
  columnsByTable: Record<string, ColumnInfo[]>,
  foreignKeys: ForeignKeyInfo[],
): SchemaHealthReport {
  const issues: SchemaIssue[] = [];
  const tableOnlyList = tables.filter((t) => t.type === 'table');
  const tableNameSet = new Set(tableOnlyList.map((t) => t.name.toLowerCase()));

  let penalty = 0;

  for (const tbl of tableOnlyList) {
    const key = `${tbl.schema}.${tbl.name}`;
    const cols = columnsByTable[key] ?? [];
    if (cols.length === 0) continue;

    // 1. PK Kontrolü
    const hasPk = cols.some((c) => c.isPrimaryKey);
    if (!hasPk) {
      penalty += 18;
      issues.push({
        id: `no-pk-${key}`,
        severity: 'critical',
        table: tbl.name,
        titleKey: 'advisor.noPkTitle',
        descriptionKey: 'advisor.noPkDesc',
        params: { table: tbl.name },
        suggestedSql:
          driver === 'sqlite'
            ? undefined
            : `ALTER TABLE ${qualify(driver, tbl.schema, tbl.name)} ADD COLUMN id ${
                driver === 'postgres' ? 'SERIAL' : 'INT'
              } PRIMARY KEY;`,
      });
    }

    // 2. FK kolonları için indeks önerisi
    const tableFks = foreignKeys.filter(
      (fk) => fk.sourceSchema === tbl.schema && fk.sourceTable === tbl.name,
    );
    for (const fk of tableFks) {
      const col = cols.find((c) => c.name === fk.sourceColumn);
      if (col && !col.isPrimaryKey && !col.isUnique) {
        penalty += 4;
        const idxName = `idx_${tbl.name}_${fk.sourceColumn}`;
        issues.push({
          id: `fk-idx-${key}-${fk.sourceColumn}`,
          severity: 'warning',
          table: tbl.name,
          column: fk.sourceColumn,
          titleKey: 'advisor.fkIndexTitle',
          descriptionKey: 'advisor.fkIndexDesc',
          params: { table: tbl.name, column: fk.sourceColumn },
          suggestedSql: `CREATE INDEX IF NOT EXISTS ${esc(driver, idxName)} ON ${qualify(
            driver,
            tbl.schema,
            tbl.name,
          )} (${esc(driver, fk.sourceColumn)});`,
        });
      }
    }

    // 3. Gizli FK tespiti (*_id olup FK olmayan kolonlar)
    for (const col of cols) {
      if (!col.isForeignKey && col.name.toLowerCase().endsWith('_id')) {
        const stem = col.name.slice(0, -3).toLowerCase();
        const candidate = [stem, `${stem}s`, `${stem}lar`, `${stem}ler`].find((c) =>
          tableNameSet.has(c),
        );
        if (candidate && candidate !== tbl.name.toLowerCase()) {
          const matchedTable = tableOnlyList.find((t) => t.name.toLowerCase() === candidate);
          if (matchedTable) {
            penalty += 3;
            const fkName = `fk_${tbl.name}_${col.name}`;
            issues.push({
              id: `missing-fk-${key}-${col.name}`,
              severity: 'info',
              table: tbl.name,
              column: col.name,
              titleKey: 'advisor.missingFkTitle',
              descriptionKey: 'advisor.missingFkDesc',
              params: {
                table: tbl.name,
                column: col.name,
                target: matchedTable.name,
              },
              suggestedSql:
                driver === 'sqlite'
                  ? undefined
                  : `ALTER TABLE ${qualify(driver, tbl.schema, tbl.name)} ADD CONSTRAINT ${esc(
                      driver,
                      fkName,
                    )} FOREIGN KEY (${esc(driver, col.name)}) REFERENCES ${qualify(
                      driver,
                      matchedTable.schema,
                      matchedTable.name,
                    )} (${esc(driver, 'id')});`,
            });
          }
        }
      }
    }

    // 4. Geniş tablo uyarısı (15+ kolon)
    if (cols.length >= 15) {
      penalty += 3;
      issues.push({
        id: `wide-table-${key}`,
        severity: 'info',
        table: tbl.name,
        titleKey: 'advisor.wideTableTitle',
        descriptionKey: 'advisor.wideTableDesc',
        params: { table: tbl.name, count: cols.length },
      });
    }
  }

  const score = Math.max(0, Math.min(100, 100 - penalty));
  return { score, issues };
}
