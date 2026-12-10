import type { DbDriverType, ForeignKeyInfo } from '../types/database';

export type AggregateFn = 'NONE' | 'COUNT' | 'SUM' | 'AVG' | 'MIN' | 'MAX';
export type JoinKind = 'INNER' | 'LEFT' | 'RIGHT';
export type FilterOperator =
  | '='
  | '!='
  | '>'
  | '>='
  | '<'
  | '<='
  | 'LIKE'
  | 'IS NULL'
  | 'IS NOT NULL';

export interface VisualSelectedColumn {
  id: string;
  table: string;
  column: string;
  aggregate: AggregateFn;
  alias?: string;
}

export interface VisualJoin {
  id: string;
  kind: JoinKind;
  sourceTable: string;
  sourceColumn: string;
  targetTable: string;
  targetColumn: string;
}

export interface VisualFilter {
  id: string;
  logic: 'AND' | 'OR';
  table: string;
  column: string;
  operator: FilterOperator;
  value: string;
}

export interface VisualOrderBy {
  id: string;
  table: string;
  column: string;
  direction: 'ASC' | 'DESC';
}

export interface VisualQueryState {
  schema: string;
  baseTable: string;
  distinct: boolean;
  selectedColumns: VisualSelectedColumn[];
  joins: VisualJoin[];
  filters: VisualFilter[];
  groupBy: Array<{ table: string; column: string }>;
  orderBy: VisualOrderBy[];
  limit: number;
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

function colRef(driver: DbDriverType, table: string, column: string): string {
  return `${esc(driver, table)}.${esc(driver, column)}`;
}

function formatLiteral(raw: string): string {
  const trimmed = raw.trim();
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
    return trimmed;
  }
  if (/^(true|false)$/i.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  return `'${trimmed.replace(/'/g, "''")}'`;
}

export function buildVisualQuerySql(driver: DbDriverType, state: VisualQueryState): string {
  if (!state.baseTable) {
    return '';
  }

  const distinctPart = state.distinct ? 'DISTINCT ' : '';
  const topPart = driver === 'mssql' && state.limit > 0 ? `TOP ${state.limit} ` : '';

  const selectCols =
    state.selectedColumns.length === 0
      ? '*'
      : state.selectedColumns
          .map((c) => {
            const ref = colRef(driver, c.table, c.column);
            const expr = c.aggregate === 'NONE' ? ref : `${c.aggregate}(${ref})`;
            const alias = c.alias?.trim();
            return alias ? `${expr} AS ${esc(driver, alias)}` : expr;
          })
          .join(', ');

  const lines: string[] = [
    `SELECT ${distinctPart}${topPart}${selectCols}`,
    `FROM ${qualify(driver, state.schema, state.baseTable)}`,
  ];

  for (const j of state.joins) {
    lines.push(
      `${j.kind} JOIN ${qualify(driver, state.schema, j.targetTable)} ON ${colRef(
        driver,
        j.sourceTable,
        j.sourceColumn,
      )} = ${colRef(driver, j.targetTable, j.targetColumn)}`,
    );
  }

  if (state.filters.length > 0) {
    const whereParts = state.filters.map((f, idx) => {
      const prefix = idx === 0 ? 'WHERE ' : `  ${f.logic} `;
      const ref = colRef(driver, f.table, f.column);
      if (f.operator === 'IS NULL' || f.operator === 'IS NOT NULL') {
        return `${prefix}${ref} ${f.operator}`;
      }
      if (f.operator === 'LIKE') {
        const val = f.value.includes('%') ? f.value : `%${f.value}%`;
        return `${prefix}${ref} LIKE ${formatLiteral(val)}`;
      }
      return `${prefix}${ref} ${f.operator} ${formatLiteral(f.value)}`;
    });
    lines.push(whereParts.join('\n'));
  }

  if (state.groupBy.length > 0) {
    const groups = state.groupBy.map((g) => colRef(driver, g.table, g.column)).join(', ');
    lines.push(`GROUP BY ${groups}`);
  }

  if (state.orderBy.length > 0) {
    const orders = state.orderBy
      .map((o) => `${colRef(driver, o.table, o.column)} ${o.direction}`)
      .join(', ');
    lines.push(`ORDER BY ${orders}`);
  }

  if (driver !== 'mssql' && state.limit > 0) {
    lines.push(`LIMIT ${state.limit}`);
  }

  return `${lines.join('\n')};`;
}

export interface SuggestedJoinOption {
  label: string;
  join: Omit<VisualJoin, 'id'>;
}

export function findSuggestedTableJoins(
  activeTables: string[],
  foreignKeys: ForeignKeyInfo[],
): SuggestedJoinOption[] {
  const activeSet = new Set(activeTables);
  const suggestions: SuggestedJoinOption[] = [];
  const seen = new Set<string>();

  for (const fk of foreignKeys) {
    if (activeSet.has(fk.sourceTable) && !activeSet.has(fk.targetTable)) {
      const key = `${fk.sourceTable}->${fk.targetTable}.${fk.sourceColumn}`;
      if (seen.has(key)) continue;
      seen.add(key);
      suggestions.push({
        label: `+ ${fk.targetTable} (${fk.sourceTable}.${fk.sourceColumn})`,
        join: {
          kind: 'INNER',
          sourceTable: fk.sourceTable,
          sourceColumn: fk.sourceColumn,
          targetTable: fk.targetTable,
          targetColumn: fk.targetColumn,
        },
      });
    } else if (activeSet.has(fk.targetTable) && !activeSet.has(fk.sourceTable)) {
      const key = `${fk.targetTable}->${fk.sourceTable}.${fk.sourceColumn}`;
      if (seen.has(key)) continue;
      seen.add(key);
      suggestions.push({
        label: `+ ${fk.sourceTable} (${fk.sourceTable}.${fk.sourceColumn})`,
        join: {
          kind: 'LEFT',
          sourceTable: fk.targetTable,
          sourceColumn: fk.targetColumn,
          targetTable: fk.sourceTable,
          targetColumn: fk.sourceColumn,
        },
      });
    }
  }

  return suggestions;
}
