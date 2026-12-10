import React, { useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { AlertCircle, FileUp, Loader2, Upload, X } from 'lucide-react';
import { useT } from '../../i18n';
import type { ColumnInfo } from '../../types/database';
import {
  autoMapColumns,
  parseCsvText,
  parseJsonText,
  type ParsedTabularData,
} from '../../utils/importData';

interface ImportDataModalProps {
  open: boolean;
  connectionId: string;
  schema: string;
  table: string;
  columns: ColumnInfo[];
  onImported: (count: number) => Promise<void>;
  onClose: () => void;
}

export const ImportDataModal: React.FC<ImportDataModalProps> = ({
  open,
  connectionId,
  schema,
  table,
  columns,
  onImported,
  onClose,
}) => {
  const t = useT();
  const [parsed, setParsed] = useState<ParsedTabularData | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [fileName, setFileName] = useState('');
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setFileName(file.name);

    try {
      const text = await file.text();
      const data = file.name.toLowerCase().endsWith('.json')
        ? parseJsonText(text)
        : parseCsvText(text);
      if (data.headers.length === 0 || data.rows.length === 0) {
        throw new Error(t('importModal.emptyFile'));
      }
      setParsed(data);
      setMapping(autoMapColumns(data.headers, columns));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setParsed(null);
    }
  };

  const handleImport = async () => {
    if (!parsed) return;
    const activePairs = Object.entries(mapping).filter(([, target]) => Boolean(target));
    if (activePairs.length === 0) {
      setError(t('importModal.noMapping'));
      return;
    }

    setImporting(true);
    setProgress(0);
    setError(null);
    let inserted = 0;

    try {
      for (let i = 0; i < parsed.rows.length; i += 1) {
        const srcRow = parsed.rows[i]!;
        const values: Record<string, unknown> = {};
        for (const [srcHeader, targetCol] of activePairs) {
          if (srcRow[srcHeader] !== undefined) {
            values[targetCol] = srcRow[srcHeader];
          }
        }
        await window.pardusDb.db.insertRow(connectionId, schema, table, values);
        inserted += 1;
        setProgress(Math.round(((i + 1) / parsed.rows.length) * 100));
      }

      await onImported(inserted);
      setParsed(null);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setImporting(false);
    }
  };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(v) => {
        if (!v && !importing) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/60 z-50" />
        <Dialog.Content className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-full max-w-2xl rounded-xl border border-border bg-surface p-5 shadow-2xl">
          <div className="flex items-center justify-between pb-3 border-b border-border">
            <div className="flex items-center gap-2">
              <FileUp className="w-4 h-4 text-accent" />
              <Dialog.Title className="text-sm font-semibold text-text-primary">
                {t('importModal.title')} — {table}
              </Dialog.Title>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                disabled={importing}
                className="p-1 rounded text-text-muted hover:text-text-primary hover:bg-elevated"
              >
                <X className="w-4 h-4" />
              </button>
            </Dialog.Close>
          </div>

          <div className="mt-4 space-y-4 text-xs">
            <label className="flex items-center justify-center gap-2 rounded-lg border-2 border-dashed border-border hover:border-accent/60 bg-canvas/60 p-4 cursor-pointer transition-colors">
              <Upload className="w-4 h-4 text-accent" />
              <span className="text-text-secondary">
                {fileName ? fileName : t('importModal.pickFile')}
              </span>
              <input
                type="file"
                accept=".csv,.json,text/csv,application/json"
                onChange={(e) => void handleFileChange(e)}
                className="hidden"
              />
            </label>

            {parsed && (
              <>
                <div className="flex items-center justify-between text-text-secondary">
                  <span>{t('importModal.mappingTitle')}</span>
                  <span className="font-mono tabular-nums text-accent">
                    {t('importModal.rowsDetected', { count: parsed.rows.length })}
                  </span>
                </div>

                <div className="max-h-56 overflow-y-auto rounded-lg border border-border bg-canvas divide-y divide-border/60">
                  {parsed.headers.map((header) => (
                    <div
                      key={header}
                      className="px-3 py-2 flex items-center justify-between gap-3"
                    >
                      <span className="font-mono text-text-primary truncate flex-1">
                        {header}
                      </span>
                      <span className="text-text-muted">→</span>
                      <select
                        value={mapping[header] ?? ''}
                        onChange={(e) =>
                          setMapping((prev) => ({ ...prev, [header]: e.target.value }))
                        }
                        className="flex-1 rounded border border-border bg-surface px-2 py-1 font-mono text-text-primary"
                      >
                        <option value="">{t('importModal.skipColumn')}</option>
                        {columns.map((c) => (
                          <option key={c.name} value={c.name}>
                            {c.name} ({c.dataType})
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </>
            )}

            {importing && (
              <div className="space-y-1">
                <div className="h-2 rounded-full bg-canvas overflow-hidden border border-border">
                  <div
                    className="h-full bg-accent transition-all"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <p className="text-[11px] font-mono text-text-muted text-right">{progress}%</p>
              </div>
            )}

            {error && (
              <div className="rounded-lg border border-danger/30 bg-danger/10 p-2.5 flex items-center gap-2 text-danger">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}
          </div>

          <div className="mt-5 pt-3 border-t border-border flex justify-end gap-2 text-xs">
            <button
              type="button"
              disabled={importing}
              onClick={onClose}
              className="px-3 py-1.5 rounded-md text-text-secondary hover:bg-elevated"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              disabled={!parsed || importing}
              onClick={() => void handleImport()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-accent hover:bg-accent-hover text-slate-950 font-semibold disabled:opacity-40"
            >
              {importing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {t('importModal.startImport')}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
