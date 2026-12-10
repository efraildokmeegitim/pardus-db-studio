import type {
  ColumnInfo,
  DbDriverType,
  ForeignKeyInfo,
  TableInfo,
} from '../types/database';

export type ReadyQueryCategory = 'join' | 'analytics' | 'summary' | 'preview';

export interface ReadyQueryItem {
  id: string;
  category: ReadyQueryCategory;
  title: string;
  description: string;
  table: string;
  sql: string;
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

function pickLabelColumn(cols: ColumnInfo[]): ColumnInfo | undefined {
  return (
    cols.find((c) => /ad_soyad|ad|name|baslik|title|eposta|email/i.test(c.name)) ??
    cols.find((c) => /TEXT|VARCHAR|CHAR/i.test(c.dataType) && !c.isPrimaryKey) ??
    cols[0]
  );
}

function pickNumericColumn(cols: ColumnInfo[]): ColumnInfo | undefined {
  return (
    cols.find((c) => /toplam|fiyat|tutar|ucret|miktar|adet|stok|price|amount|total/i.test(c.name)) ??
    cols.find(
      (c) => /INT|REAL|FLOAT|NUMERIC|DECIMAL|DOUBLE|MONEY/i.test(c.dataType) && !c.isPrimaryKey,
    )
  );
}

export function generateReadyQueries(
  driver: DbDriverType,
  tables: TableInfo[],
  columnsByTable: Record<string, ColumnInfo[]>,
  foreignKeys: ForeignKeyInfo[],
): ReadyQueryItem[] {
  const items: ReadyQueryItem[] = [];
  const tableOnly = tables.filter((t) => t.type === 'table');

  // 1. FK İlişkileri üzerinden JOIN ve Grup Analizi sorguları
  for (const fk of foreignKeys) {
    const srcCols = columnsByTable[`${fk.sourceSchema}.${fk.sourceTable}`] ?? [];
    const tgtCols = columnsByTable[`${fk.targetSchema}.${fk.targetTable}`] ?? [];
    const tgtLabel = pickLabelColumn(tgtCols);
    const srcNum = pickNumericColumn(srcCols);

    const qSrc = qualify(driver, fk.sourceSchema, fk.sourceTable);
    const qTgt = qualify(driver, fk.targetSchema, fk.targetTable);
    const top25 = driver === 'mssql' ? 'TOP 25 ' : '';
    const limit25 = driver === 'mssql' ? '' : '\nLIMIT 25';

    // 1a. İlişkili detaylı JOIN listesi
    const labelSelect = tgtLabel
      ? `, t.${esc(driver, tgtLabel.name)} AS ${esc(driver, `${fk.targetTable}_${tgtLabel.name}`)}`
      : '';
    items.push({
      id: `rq-join-${fk.name}`,
      category: 'join',
      table: fk.sourceTable,
      title: `${fk.sourceTable} + ${fk.targetTable} Birleştirilmiş Liste`,
      description: `${fk.sourceTable}.${fk.sourceColumn} ilişkisi üzerinden birleştirilmiş son kayıtlar`,
      sql: `SELECT ${top25}s.*${labelSelect}\nFROM ${qSrc} s\nINNER JOIN ${qTgt} t ON s.${esc(driver, fk.sourceColumn)} = t.${esc(driver, fk.targetColumn)}${limit25};`,
    });

    // 1b. Hedef tablo bazında gruplama (COUNT + varsa SUM)
    if (tgtLabel) {
      const sumExpr = srcNum
        ? `, COALESCE(SUM(s.${esc(driver, srcNum.name)}), 0) AS ${esc(driver, `toplam_${srcNum.name}`)}`
        : '';
      items.push({
        id: `rq-group-${fk.name}`,
        category: 'analytics',
        table: fk.targetTable,
        title: `${fk.targetTable} Bazında ${fk.sourceTable} Dağılımı`,
        description: `Her ${fk.targetTable} kaydına ait ${fk.sourceTable} sayısı${srcNum ? ` ve ${srcNum.name} toplamı` : ''}`,
        sql: `SELECT t.${esc(driver, fk.targetColumn)}, t.${esc(driver, tgtLabel.name)}, COUNT(s.${esc(driver, fk.sourceColumn)}) AS ${esc(driver, 'kayit_sayisi')}${sumExpr}\nFROM ${qTgt} t\nLEFT JOIN ${qSrc} s ON t.${esc(driver, fk.targetColumn)} = s.${esc(driver, fk.sourceColumn)}\nGROUP BY t.${esc(driver, fk.targetColumn)}, t.${esc(driver, tgtLabel.name)}\nORDER BY ${esc(driver, 'kayit_sayisi')} DESC;`,
      });
    }

    // 1c. İlişkisiz / Yetim kayıt analizi
    items.push({
      id: `rq-orphan-${fk.name}`,
      category: 'analytics',
      table: fk.targetTable,
      title: `${fk.sourceTable} Kaydı Olmayan ${fk.targetTable}`,
      description: `Henüz ${fk.sourceTable} ile eşleşmemiş ${fk.targetTable} kayıtlarını bulur`,
      sql: `SELECT t.*\nFROM ${qTgt} t\nLEFT JOIN ${qSrc} s ON t.${esc(driver, fk.targetColumn)} = s.${esc(driver, fk.sourceColumn)}\nWHERE s.${esc(driver, fk.sourceColumn)} IS NULL;`,
    });
  }

  // 2. Sayısal Özetler (summary) ve Son Kayıtlar (preview)
  for (const tbl of tableOnly) {
    const cols = columnsByTable[`${tbl.schema}.${tbl.name}`] ?? [];
    const qTbl = qualify(driver, tbl.schema, tbl.name);
    const numCol = pickNumericColumn(cols);
    const pkCol = cols.find((c) => c.isPrimaryKey) ?? cols[0];

    if (numCol) {
      const cRef = esc(driver, numCol.name);
      items.push({
        id: `rq-summary-${tbl.schema}.${tbl.name}`,
        category: 'summary',
        table: tbl.name,
        title: `${tbl.name} İstatistik Özeti (${numCol.name})`,
        description: `Toplam satır ve ${numCol.name} için MIN / MAX / AVG / SUM değerleri`,
        sql: `SELECT COUNT(*) AS ${esc(driver, 'toplam_satir')}, MIN(${cRef}) AS ${esc(driver, 'en_az')}, MAX(${cRef}) AS ${esc(driver, 'en_cok')}, AVG(${cRef}) AS ${esc(driver, 'ortalama')}, SUM(${cRef}) AS ${esc(driver, 'toplam')} FROM ${qTbl};`,
      });
    }

    const orderExpr = pkCol ? `\nORDER BY ${esc(driver, pkCol.name)} DESC` : '';
    const top25 = driver === 'mssql' ? 'TOP 25 ' : '';
    const limit25 = driver === 'mssql' ? '' : '\nLIMIT 25';
    items.push({
      id: `rq-preview-${tbl.schema}.${tbl.name}`,
      category: 'preview',
      table: tbl.name,
      title: `${tbl.name} — Son 25 Kayıt`,
      description: `${tbl.name} tablosundaki en güncel 25 satırı listeler`,
      sql: `SELECT ${top25}* FROM ${qTbl}${orderExpr}${limit25};`,
    });
  }

  return items;
}
