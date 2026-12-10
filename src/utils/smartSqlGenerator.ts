import type {
  ColumnInfo,
  DbDriverType,
  ForeignKeyInfo,
  TableInfo,
} from '../types/database';

function normalizeTr(text: string): string {
  return text
    .toLowerCase()
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ı/g, 'i')
    .replace(/İ/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c');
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

export interface SmartSqlResult {
  sql: string;
  matchedTable?: string;
  explanation: string;
}

export function generateSmartSql(
  rawPrompt: string,
  driver: DbDriverType,
  schema: string,
  tables: TableInfo[],
  columnsByTable: Record<string, ColumnInfo[]>,
  foreignKeys: ForeignKeyInfo[],
): SmartSqlResult {
  const normPrompt = normalizeTr(rawPrompt.trim());
  const words = normPrompt.split(/[^a-z0-9_]+/).filter(Boolean);

  // 1. En uygun tabloyu bul
  const tableScores = tables.map((tbl) => {
    const normName = normalizeTr(tbl.name);
    let score = 0;
    if (normPrompt.includes(normName)) score += 10;
    for (const w of words) {
      if (w.length >= 3 && (normName.includes(w) || w.includes(normName.slice(0, 4)))) {
        score += 3;
      }
    }
    return { tbl, score };
  });

  tableScores.sort((a, b) => b.score - a.score);
  const primaryTable =
    (tableScores[0]?.score ?? 0) > 0 ? tableScores[0]!.tbl : tables[0];

  if (!primaryTable) {
    return {
      sql: '-- Aktif şemada tablo bulunamadı.',
      explanation: 'No tables found',
    };
  }

  const cols = columnsByTable[`${primaryTable.schema}.${primaryTable.name}`] ?? [];
  const qPrimary = qualify(driver, schema || primaryTable.schema, primaryTable.name);

  // Sayısal veya fiyat/tutar/adet gibi bir kolon bul
  const numericCol =
    cols.find((c) =>
      /fiyat|tutar|ucret|miktar|adet|stok|price|amount|total|qty/i.test(c.name),
    ) ??
    cols.find((c) => /INT|REAL|FLOAT|NUMERIC|DECIMAL|DOUBLE|MONEY/i.test(c.dataType) && !c.isPrimaryKey);

  // Tarih veya sıralama kolonu
  const dateCol = cols.find((c) => /tarih|date|created|time/i.test(c.name)) ?? cols[0];

  // Limit tespiti ("ilk 10", "top 5", "en pahalı 5")
  const limitMatch = normPrompt.match(/\b(?:ilk|son|top|limit)\s+(\d+)\b|\b(\d+)\s+(?:tane|adet|kayit|satir)\b/);
  const limitNum = limitMatch ? Number(limitMatch[1] ?? limitMatch[2]) : 100;

  // 2. Sayım sorgusu ("kaç", "sayısı", "count")
  if (/\b(kac|sayisi|sayisini|toplam kayit|count)\b/.test(normPrompt)) {
    // İkinci bir tablo varsa ve "göre" geçiyorsa GROUP BY + JOIN yap
    const secondTable = tableScores[1]?.score && tableScores[1].score >= 3 ? tableScores[1].tbl : undefined;
    if (secondTable && /\b(gore|bazinda|by)\b/.test(normPrompt)) {
      const fk = foreignKeys.find(
        (f) =>
          (f.sourceTable === primaryTable.name && f.targetTable === secondTable.name) ||
          (f.targetTable === primaryTable.name && f.sourceTable === secondTable.name),
      );
      if (fk) {
        const groupCols = columnsByTable[`${secondTable.schema}.${secondTable.name}`] ?? [];
        const labelCol =
          groupCols.find((c) => /ad|name|baslik|title|eposta/i.test(c.name)) ?? groupCols[0];
        const qSecond = qualify(driver, secondTable.schema, secondTable.name);
        return {
          matchedTable: primaryTable.name,
          explanation: `${secondTable.name} bazında ${primaryTable.name} sayımı`,
          sql: `SELECT s.${esc(driver, labelCol?.name ?? 'id')}, COUNT(*) AS toplam\nFROM ${qPrimary} p\nJOIN ${qSecond} s ON p.${esc(driver, fk.sourceTable === primaryTable.name ? fk.sourceColumn : fk.targetColumn)} = s.${esc(driver, fk.sourceTable === primaryTable.name ? fk.targetColumn : fk.sourceColumn)}\nGROUP BY s.${esc(driver, labelCol?.name ?? 'id')}\nORDER BY toplam DESC;`,
        };
      }
    }

    return {
      matchedTable: primaryTable.name,
      explanation: `${primaryTable.name} toplam kayıt sayısı`,
      sql: `SELECT COUNT(*) AS toplam_kayit FROM ${qPrimary};`,
    };
  }

  // 3. Toplam / Ortalama ("toplam", "ortalama", "sum", "avg")
  if (numericCol && /\b(toplam|ciro|ortalama|sum|avg|average)\b/.test(normPrompt)) {
    const fn = /\b(ortalama|avg|average)\b/.test(normPrompt) ? 'AVG' : 'SUM';
    return {
      matchedTable: primaryTable.name,
      explanation: `${primaryTable.name}.${numericCol.name} için ${fn}`,
      sql: `SELECT ${fn}(${esc(driver, numericCol.name)}) AS sonuc FROM ${qPrimary};`,
    };
  }

  // 4. En yüksek / En pahalı / En düşük / Son kayıtlar
  if (/\b(en yuksek|en pahali|en buyuk|max|highest|most expensive)\b/.test(normPrompt) && numericCol) {
    const topPart = driver === 'mssql' ? `TOP ${limitNum} ` : '';
    const limitPart = driver === 'mssql' ? '' : `\nLIMIT ${limitNum}`;
    return {
      matchedTable: primaryTable.name,
      explanation: `${numericCol.name} azalan sıralama`,
      sql: `SELECT ${topPart}* FROM ${qPrimary}\nORDER BY ${esc(driver, numericCol.name)} DESC${limitPart};`,
    };
  }

  if (/\b(en dusuk|en ucuz|en kucuk|min|lowest|cheapest)\b/.test(normPrompt) && numericCol) {
    const topPart = driver === 'mssql' ? `TOP ${limitNum} ` : '';
    const limitPart = driver === 'mssql' ? '' : `\nLIMIT ${limitNum}`;
    return {
      matchedTable: primaryTable.name,
      explanation: `${numericCol.name} artan sıralama`,
      sql: `SELECT ${topPart}* FROM ${qPrimary}\nORDER BY ${esc(driver, numericCol.name)} ASC${limitPart};`,
    };
  }

  if (/\b(son|en yeni|latest|recent)\b/.test(normPrompt) && dateCol) {
    const topPart = driver === 'mssql' ? `TOP ${limitNum} ` : '';
    const limitPart = driver === 'mssql' ? '' : `\nLIMIT ${limitNum}`;
    return {
      matchedTable: primaryTable.name,
      explanation: `En son ${limitNum} kayıt`,
      sql: `SELECT ${topPart}* FROM ${qPrimary}\nORDER BY ${esc(driver, dateCol.name)} DESC${limitPart};`,
    };
  }

  // 5. Varsayılan önizleme sorgusu
  const topPart = driver === 'mssql' ? `TOP ${limitNum} ` : '';
  const limitPart = driver === 'mssql' ? '' : ` LIMIT ${limitNum}`;
  return {
    matchedTable: primaryTable.name,
    explanation: `${primaryTable.name} listesi`,
    sql: `SELECT ${topPart}* FROM ${qPrimary}${limitPart};`,
  };
}

export function getSmartPromptSuggestions(
  tables: TableInfo[],
  foreignKeys: ForeignKeyInfo[],
): string[] {
  const list = tables.filter((t) => t.type === 'table');
  if (list.length === 0) return [];

  const first = list[0]!.name;
  const suggestions = [
    `${first} tablosunda kaç kayıt var?`,
    `${first} tablosundaki son 10 kaydı getir`,
  ];

  const second = list[1]?.name;
  if (second) {
    suggestions.push(`En yüksek değerli ${second} kayıtları`);
  }

  if (foreignKeys[0]) {
    suggestions.push(
      `${foreignKeys[0].targetTable} bazında ${foreignKeys[0].sourceTable} sayısı`,
    );
  }

  return suggestions.slice(0, 4);
}
