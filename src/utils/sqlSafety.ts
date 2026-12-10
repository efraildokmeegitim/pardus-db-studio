import type { ForeignKeyInfo } from '../types/database';

export interface SqlSafetyWarning {
  level: 'danger' | 'info';
  code: 'DESTRUCTIVE_NO_WHERE' | 'SCHEMA_DROP' | 'UNBOUNDED_SELECT';
  requiresConfirmation: boolean;
}

export interface JoinSuggestion {
  label: string;
  joinClause: string;
}

function stripSqlComments(sql: string): string {
  return sql
    .replace(/--[^\n]*/g, ' ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .trim();
}

export function analyzeSqlSafety(rawSql: string): SqlSafetyWarning[] {
  const cleaned = stripSqlComments(rawSql);
  if (!cleaned) return [];

  const upper = cleaned.toUpperCase();
  const warnings: SqlSafetyWarning[] = [];

  if (/\b(DROP\s+TABLE|DROP\s+DATABASE|DROP\s+SCHEMA|TRUNCATE\s+TABLE)\b/.test(upper)) {
    warnings.push({
      level: 'danger',
      code: 'SCHEMA_DROP',
      requiresConfirmation: true,
    });
  }

  const hasDeleteOrUpdate =
    /\bDELETE\s+FROM\b/.test(upper) || /\bUPDATE\s+\S+\s+SET\b/.test(upper);
  if (hasDeleteOrUpdate && !/\bWHERE\b/.test(upper)) {
    warnings.push({
      level: 'danger',
      code: 'DESTRUCTIVE_NO_WHERE',
      requiresConfirmation: true,
    });
  }

  if (
    /^SELECT\s+\*/.test(upper) &&
    !/\bLIMIT\b/.test(upper) &&
    !/\bTOP\s+\d+\b/.test(upper)
  ) {
    warnings.push({
      level: 'info',
      code: 'UNBOUNDED_SELECT',
      requiresConfirmation: false,
    });
  }

  return warnings;
}

export function suggestJoinsForSql(
  rawSql: string,
  foreignKeys: ForeignKeyInfo[],
): JoinSuggestion[] {
  const cleaned = stripSqlComments(rawSql);
  if (!cleaned || foreignKeys.length === 0) return [];

  const fromMatch = cleaned.match(/\bFROM\s+["`\[]?([A-Za-z0-9_]+)["`\]]?/i);
  if (!fromMatch?.[1]) return [];

  const baseTable = fromMatch[1].toLowerCase();
  const upperSql = cleaned.toUpperCase();
  const suggestions: JoinSuggestion[] = [];
  const seen = new Set<string>();

  for (const fk of foreignKeys) {
    if (fk.sourceTable.toLowerCase() === baseTable) {
      const target = fk.targetTable;
      if (upperSql.includes(`JOIN ${target.toUpperCase()}`) || seen.has(target)) continue;
      seen.add(target);
      suggestions.push({
        label: `+ JOIN ${target}`,
        joinClause: `JOIN ${target} ON ${fk.sourceTable}.${fk.sourceColumn} = ${target}.${fk.targetColumn}`,
      });
    } else if (fk.targetTable.toLowerCase() === baseTable) {
      const source = fk.sourceTable;
      if (upperSql.includes(`JOIN ${source.toUpperCase()}`) || seen.has(source)) continue;
      seen.add(source);
      suggestions.push({
        label: `+ JOIN ${source}`,
        joinClause: `JOIN ${source} ON ${source}.${fk.sourceColumn} = ${fk.targetTable}.${fk.targetColumn}`,
      });
    }
  }

  return suggestions.slice(0, 4);
}
