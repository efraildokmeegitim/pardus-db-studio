import React, { useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { useT } from '../../i18n';
import type { QueryColumn } from '../../types/database';

interface ResultChartViewProps {
  columns: QueryColumn[];
  rows: Record<string, unknown>[];
}

export const ResultChartView: React.FC<ResultChartViewProps> = ({ columns, rows }) => {
  const t = useT();

  const numericCols = useMemo(
    () =>
      columns.filter((c) =>
        rows.some((r) => typeof r[c.name] === 'number' && Number.isFinite(r[c.name] as number)),
      ),
    [columns, rows],
  );

  const labelCols = useMemo(
    () => columns.filter((c) => !numericCols.some((nc) => nc.name === c.name)),
    [columns, numericCols],
  );

  const [labelCol, setLabelCol] = useState<string>(
    labelCols[0]?.name ?? columns[0]?.name ?? '',
  );
  const [valueCol, setValueCol] = useState<string>(numericCols[0]?.name ?? '');

  const activeLabel = columns.some((c) => c.name === labelCol)
    ? labelCol
    : (labelCols[0]?.name ?? columns[0]?.name ?? '');
  const activeValue = numericCols.some((c) => c.name === valueCol)
    ? valueCol
    : (numericCols[0]?.name ?? '');

  const chartItems = useMemo(() => {
    if (!activeLabel || !activeValue) return [];
    return rows.slice(0, 25).map((r, idx) => ({
      label: String(r[activeLabel] ?? `#${idx + 1}`),
      value: Number(r[activeValue] ?? 0),
    }));
  }, [rows, activeLabel, activeValue]);

  const maxVal = useMemo(
    () => Math.max(1, ...chartItems.map((i) => Math.abs(i.value))),
    [chartItems],
  );

  if (numericCols.length === 0 || rows.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-2 text-xs text-text-muted p-6">
        <BarChart3 className="w-6 h-6 opacity-50" />
        <span>{t('chart.noNumericData')}</span>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-canvas overflow-y-auto p-4 space-y-4">
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <div className="flex items-center gap-1.5">
          <span className="text-text-muted">{t('chart.labelAxis')}:</span>
          <select
            value={activeLabel}
            onChange={(e) => setLabelCol(e.target.value)}
            className="rounded border border-border bg-surface px-2 py-1 font-mono text-text-primary"
          >
            {columns.map((c) => (
              <option key={c.name} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="text-text-muted">{t('chart.valueAxis')}:</span>
          <select
            value={activeValue}
            onChange={(e) => setValueCol(e.target.value)}
            className="rounded border border-border bg-surface px-2 py-1 font-mono text-accent"
          >
            {numericCols.map((c) => (
              <option key={c.name} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-surface p-4 space-y-2.5">
        {chartItems.map((item, idx) => {
          const pct = Math.max(2, Math.round((Math.abs(item.value) / maxVal) * 100));
          return (
            <div key={`${item.label}-${idx}`} className="flex items-center gap-3 text-xs">
              <span
                className="w-36 shrink-0 truncate font-mono text-text-secondary text-right"
                title={item.label}
              >
                {item.label}
              </span>
              <div className="flex-1 h-6 rounded bg-canvas overflow-hidden flex items-center">
                <div
                  className="h-full bg-accent/85 hover:bg-accent transition-all rounded-r"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <span className="w-24 shrink-0 font-mono tabular-nums text-fk-cyan text-right">
                {item.value.toLocaleString('tr-TR')}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
