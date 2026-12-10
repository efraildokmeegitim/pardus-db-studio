import React, { useMemo, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Check, Copy, Download, HardDriveDownload, Loader2, X } from 'lucide-react';
import { useT } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';
import { downloadBlob } from '../../utils/exportData';
import { generateSchemaDumpSql } from '../../utils/sqlDump';

export const BackupDumpModal: React.FC = () => {
  const t = useT();
  const {
    backupModalOpen,
    setBackupModalOpen,
    activeConnectionId,
    connections,
    schemas,
    tablesBySchema,
    columnsByTable,
    foreignKeysBySchema,
  } = useAppStore();

  const conn = connections.find((c) => c.id === activeConnectionId);
  const allTables = useMemo(
    () => schemas.flatMap((s) => tablesBySchema[s.name] ?? []).filter((tb) => tb.type === 'table'),
    [schemas, tablesBySchema],
  );
  const allFks = useMemo(
    () => schemas.flatMap((s) => foreignKeysBySchema[s.name] ?? []),
    [schemas, foreignKeysBySchema],
  );

  const [includeSchema, setIncludeSchema] = useState(true);
  const [includeData, setIncludeData] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [dumpSql, setDumpSql] = useState('');
  const [copied, setCopied] = useState(false);

  const handleGenerate = async () => {
    if (!activeConnectionId) return;
    setGenerating(true);
    try {
      const rowsByTable: Record<string, Record<string, unknown>[]> = {};
      if (includeData) {
        for (const tbl of allTables) {
          const res = await window.pardusDb.db.fetchTableRows(
            activeConnectionId,
            tbl.schema,
            tbl.name,
            { limit: 2000, offset: 0 },
          );
          rowsByTable[`${tbl.schema}.${tbl.name}`] = res.rows;
        }
      }
      const sql = generateSchemaDumpSql(
        conn?.driver ?? 'sqlite',
        allTables,
        columnsByTable,
        allFks,
        rowsByTable,
        { includeSchema, includeData },
      );
      setDumpSql(sql);
    } finally {
      setGenerating(false);
    }
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(dumpSql);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <Dialog.Root open={backupModalOpen} onOpenChange={setBackupModalOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/60 z-50" />
        <Dialog.Content className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-full max-w-2xl rounded-xl border border-border bg-surface p-5 shadow-2xl">
          <div className="flex items-center justify-between pb-3 border-b border-border">
            <div className="flex items-center gap-2">
              <HardDriveDownload className="w-4 h-4 text-accent" />
              <Dialog.Title className="text-sm font-semibold text-text-primary">
                {t('backup.title')} — {conn?.name}
              </Dialog.Title>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                className="p-1 rounded text-text-muted hover:text-text-primary hover:bg-elevated"
              >
                <X className="w-4 h-4" />
              </button>
            </Dialog.Close>
          </div>

          <div className="mt-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-4">
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-text-primary">
                  <input
                    type="checkbox"
                    checked={includeSchema}
                    onChange={(e) => setIncludeSchema(e.target.checked)}
                  />
                  <span>{t('backup.includeSchema')}</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-text-primary">
                  <input
                    type="checkbox"
                    checked={includeData}
                    onChange={(e) => setIncludeData(e.target.checked)}
                  />
                  <span>{t('backup.includeData')}</span>
                </label>
              </div>

              <button
                type="button"
                disabled={generating || (!includeSchema && !includeData)}
                onClick={() => void handleGenerate()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-accent hover:bg-accent-hover text-slate-950 font-semibold disabled:opacity-40"
              >
                {generating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {t('backup.generate')}
              </button>
            </div>

            {dumpSql ? (
              <pre className="max-h-80 overflow-auto rounded-lg border border-border bg-canvas p-3 font-mono text-[11px] text-text-primary whitespace-pre-wrap">
                {dumpSql}
              </pre>
            ) : (
              <p className="py-10 text-center text-text-muted border border-dashed border-border rounded-lg">
                {t('backup.hint', { count: allTables.length })}
              </p>
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-border flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!dumpSql}
                onClick={() => void handleCopy()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-border bg-elevated hover:bg-canvas text-text-primary disabled:opacity-40"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? t('diagram.copied') : t('diagram.copySql')}
              </button>
              <button
                type="button"
                disabled={!dumpSql}
                onClick={() =>
                  downloadBlob(
                    `${conn?.name.toLowerCase().replace(/\s+/g, '_') ?? 'yedek'}.sql`,
                    dumpSql,
                    'text/sql;charset=utf-8',
                  )
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-border bg-elevated hover:bg-canvas text-text-primary disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5" />
                {t('diagram.exportSql')}
              </button>
            </div>

            <button
              type="button"
              onClick={() => setBackupModalOpen(false)}
              className="px-3 py-1.5 rounded-md text-text-secondary hover:bg-elevated"
            >
              {t('common.close')}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
