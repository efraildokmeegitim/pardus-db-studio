import React, { useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { useT } from '../../i18n';
import type { QueryColumn } from '../../types/database';

interface ColumnStatsBarProps {
  columns: QueryColumn[];
  rows: Record<string, unknown>[];
}

export const ColumnStatsBar: React.FC<ColumnStatsBarProps> = ({ columns, rows }) => {
  const t = useT();
  const [selectedCol, setSelectedCol] = useState<string>(columns[0]?.name ?? '');

  const activeCol = columns.some((c) => c.name === selectedCol)
    ? selectedCol
    : (columns[0]?.name ?? '');

  const stats = useMemo(() => {
    if (!activeCol || rows.length === 0) return null;

    let nullCount = 0;
    const freq = new Map<string, number>();
    const nums: number[] = [];

    for (const row of rows) {
      const val = row[activeCol];
      if (val === null || val === undefined) {
        nullCount += 1;
        continue;
      }
      const str = typeof val === 'object' ? JSON.stringify(val) : String(val);
      freq.set(str, (freq.get(str) ?? 0) + 1);
      if (typeof val === 'number' && Number.isFinite(val)) {
        nums.push(val);
      }
    }

    const total = rows.length;
    const nullPct = Math.round((nullCount / total) * 100);
    const uniqueCount = freq.size;

    const isNumeric = nums.length > 0 && nums.length === total - nullCount;
    let min = 0;
    let max = 0;
    let sum = 0;
    let avg = 0;

    if (isNumeric) {
      min = Math.min(...nums);
      max = Math.max(...nums);
      sum = nums.reduce((a, b) => a + b, 0);
      avg = sum / nums.length;
    }

    const topValues = Array.from(freq.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([val, count]) => ({
        val,
        count,
        pct: Math.round((count / total) * 100),
      }));

    return { total, nullCount, nullPct, uniqueCount, isNumeric, min, max, sum, avg, topValues };
  }, [activeCol, rows]);

  if (columns.length === 0 || rows.length === 0) return null;

  return (
    <div className="border-b border-border bg-surface/80 px-3 py-2 flex flex-wrap items-center gap-4 text-xs shrink-0">
      <div className="flex items-center gap-2">
        <BarChart3 className="w-3.5 h-3.5 text-accent" />
        <select
          value={activeCol}
          onChange={(e) => setSelectedCol(e.target.value)}
          className="rounded border border-border bg-canvas px-2 py-1 font-mono text-[11px] text-text-primary focus:outline-none focus:border-accent"
        >
          {columns.map((c) => (
            <option key={c.name} value={c.name}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      {stats && (
        <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums text-[11px] text-text-secondary">
          <span>
            {t('stats.unique')}: <strong className="text-text-primary">{stats.uniqueCount}</strong>
          </span>
          <span>
            NULL: <strong className="text-text-primary">{stats.nullPct}%</strong>
          </span>

          {stats.isNumeric ? (
            <>
              <span>
                Min: <strong className="text-fk-cyan">{stats.min}</strong>
              </span>
              <span>
                Max: <strong className="text-fk-cyan">{stats.max}</strong>
              </span>
              <span>
                {t('stats.avg')}: <strong className="text-accent">{stats.avg.toFixed(2)}</strong>
              </span>
              <span>
                {t('stats.sum')}: <strong className="text-accent">{stats.sum.toFixed(2)}</strong>
              </span>
            </>
          ) : (
            <div className="flex items-center gap-2 font-sans">
              <span className="text-text-muted">{t('stats.topValues')}:</span>
              {stats.topValues.map((item) => (
                <span
                  key={item.val}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-canvas border border-border text-[10px]"
                >
                  <span className="font-mono text-text-primary truncate max-w-[90px]">
                    {item.val}
                  </span>
                  <span className="font-mono text-accent">{item.pct}%</span>
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
