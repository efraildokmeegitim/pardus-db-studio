import type { ColumnInfo } from '../types/database';

const FIRST_NAMES = ['Ayşe', 'Mehmet', 'Zeynep', 'Ahmet', 'Elif', 'Emre', 'Fatma', 'Burak'];
const LAST_NAMES = ['Yılmaz', 'Kaya', 'Demir', 'Çelik', 'Şahin', 'Öztürk', 'Aydın', 'Arslan'];
const CITIES = ['Ankara', 'İstanbul', 'İzmir', 'Bursa', 'Antalya', 'Eskişehir', 'Trabzon'];
const STATUSES = ['beklemede', 'hazirlaniyor', 'tamamlandi', 'aktif'];

function pick<T>(arr: T[], idx: number): T {
  return arr[idx % arr.length]!;
}

export function generateMockRows(
  columns: ColumnInfo[],
  count: number,
  fkPools: Record<string, unknown[]> = {},
): Record<string, unknown>[] {
  const rows: Record<string, unknown>[] = [];
  const seedBase = Math.floor(Date.now() % 10000);

  for (let i = 0; i < count; i += 1) {
    const idx = seedBase + i;
    const row: Record<string, unknown> = {};

    for (const col of columns) {
      if (col.isAutoIncrement && col.isPrimaryKey) continue;

      const fkPool = fkPools[col.name];
      if (col.isForeignKey && fkPool && fkPool.length > 0) {
        row[col.name] = pick(fkPool, i);
        continue;
      }

      const name = col.name.toLowerCase();
      const type = col.dataType.toUpperCase();

      if (/BOOL/.test(type) || /^(aktif|is_|has_)/.test(name)) {
        row[col.name] = i % 2 === 0 ? 1 : 0;
      } else if (/eposta|email|mail/.test(name)) {
        row[col.name] = `kullanici${idx}_${i}@pardus.org.tr`;
      } else if (/telefon|phone|tel/.test(name)) {
        row[col.name] = `+90 532 ${String(100 + (idx % 899))} ${String(1000 + (i * 37) % 8999)}`;
      } else if (/ad_soyad|fullname/.test(name)) {
        row[col.name] = `${pick(FIRST_NAMES, i)} ${pick(LAST_NAMES, i + 2)}`;
      } else if (/sehir|city|il/.test(name)) {
        row[col.name] = pick(CITIES, i);
      } else if (/durum|status|rol|role/.test(name)) {
        row[col.name] = pick(STATUSES, i);
      } else if (/tarih|date|time|created/.test(name)) {
        const d = new Date(Date.now() - i * 86400000);
        row[col.name] = d.toISOString().slice(0, 19).replace('T', ' ');
      } else if (/fiyat|tutar|ucret|price|amount|total/.test(name)) {
        row[col.name] = Number((125 + ((idx * 17 + i * 43) % 4500) + 0.5).toFixed(2));
      } else if (/INT/.test(type) || /stok|adet|miktar|qty|count/.test(name)) {
        row[col.name] = 1 + ((idx + i * 7) % 100);
      } else if (/REAL|FLOAT|NUMERIC|DECIMAL|DOUBLE/.test(type)) {
        row[col.name] = Number((10 + ((idx + i * 13) % 900) * 0.25).toFixed(2));
      } else {
        row[col.name] = `${col.name}_${idx}_${i}`;
      }
    }

    rows.push(row);
  }

  return rows;
}
