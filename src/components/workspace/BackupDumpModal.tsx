import React, { useMemo, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {
  Check,
  CheckCircle2,
  Copy,
  Database,
  Download,
  FileCode2,
  FileSpreadsheet,
  HardDriveDownload,
  Loader2,
  X,
} from 'lucide-react';
import { useT } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';
import { downloadBinaryFile, exportTablesToExcelBytes } from '../../utils/excelUtils';
import { downloadBlob } from '../../utils/exportData';
import { generateSchemaDumpSql } from '../../utils/sqlDump';

type ExportFormat = 'sql' | 'excel' | 'sqlite';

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
    pushToast,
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

  const [format, setFormat] = useState<ExportFormat>('sql');
  const [includeSchema, setIncludeSchema] = useState(true);
  const [includeData, setIncludeData] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [dumpSql, setDumpSql] = useState('');
  const [copied, setCopied] = useState(false);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);

  const handleGenerateSql = async () => {
    if (!activeConnectionId) return;
    setGenerating(true);
    setDoneMsg(null);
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

  const handleExportExcel = async () => {
    if (!activeConnectionId) return;
    setGenerating(true);
    setDoneMsg(null);
    try {
      const sheets = [];
      for (const tbl of allTables) {
        const res = await window.pardusDb.db.fetchTableRows(
          activeConnectionId,
          tbl.schema,
          tbl.name,
          { limit: 2000, offset: 0 },
        );
        sheets.push({
          name: tbl.name,
          columns: res.columns.map((c) => c.name),
          rows: res.rows,
        });
      }
      const bytes = exportTablesToExcelBytes(sheets);
      const fname = `${conn?.name.toLowerCase().replace(/\s+/g, '_') ?? 'veritabani'}.xlsx`;
      downloadBinaryFile(fname, bytes);
      const msg = t('transfer.excelExported', { count: sheets.length });
      setDoneMsg(msg);
      pushToast('success', msg);
    } finally {
      setGenerating(false);
    }
  };

  const handleExportSqlite = async () => {
    if (!activeConnectionId) return;
    const targetPath = await window.pardusDb.dialog.saveSqliteFile();
    if (!targetPath) return;

    setGenerating(true);
    setDoneMsg(null);
    try {
      const schema = allTables[0]?.schema ?? 'main';
      const res = await window.pardusDb.db.exportToSqliteFile(
        activeConnectionId,
        schema,
        allTables.map((tb) => tb.name),
        targetPath,
      );
      const msg = t('transfer.completed', {
        tables: res.tablesTransferred,
        rows: res.rowsTransferred,
      });
      setDoneMsg(msg);
      pushToast('success', msg);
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

          {/* Format Seçici */}
          <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
            {[
              { id: 'sql' as const, icon: <FileCode2 className="w-3.5 h-3.5" />, label: 'SQL (.sql)' },
              { id: 'excel' as const, icon: <FileSpreadsheet className="w-3.5 h-3.5" />, label: 'Excel (.xlsx)' },
              { id: 'sqlite' as const, icon: <Database className="w-3.5 h-3.5" />, label: 'SQLite (.db)' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setDoneMsg(null);
                  setFormat(item.id);
                }}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-lg border font-medium transition-colors ${
                  format === item.id
                    ? 'bg-accent/15 border-accent text-accent'
                    : 'bg-canvas border-border text-text-secondary hover:text-text-primary'
                }`}
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </div>

          <div className="mt-4 space-y-3 text-xs">
            {format === 'sql' && (
              <>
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
                    onClick={() => void handleGenerateSql()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-accent hover:bg-accent-hover text-slate-950 font-semibold disabled:opacity-40"
                  >
                    {generating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    {t('backup.generate')}
                  </button>
                </div>

                {dumpSql ? (
                  <pre className="max-h-72 overflow-auto rounded-lg border border-border bg-canvas p-3 font-mono text-[11px] text-text-primary whitespace-pre-wrap">
                    {dumpSql}
                  </pre>
                ) : (
                  <p className="py-8 text-center text-text-muted border border-dashed border-border rounded-lg">
                    {t('backup.hint', { count: allTables.length })}
                  </p>
                )}
              </>
            )}

            {format === 'excel' && (
              <div className="rounded-lg border border-border bg-canvas p-5 text-center space-y-3">
                <p className="text-text-secondary">
                  {t('transfer.excelAllTablesDesc', { count: allTables.length })}
                </p>
                <button
                  type="button"
                  disabled={generating || allTables.length === 0}
                  onClick={() => void handleExportExcel()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-accent hover:bg-accent-hover text-slate-950 font-semibold disabled:opacity-40"
                >
                  {generating ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <FileSpreadsheet className="w-4 h-4" />
                  )}
                  {t('transfer.downloadExcel')}
                </button>
              </div>
            )}

            {format === 'sqlite' && (
              <div className="rounded-lg border border-border bg-canvas p-5 text-center space-y-3">
                <p className="text-text-secondary">
                  {t('transfer.sqliteExportDesc', { count: allTables.length })}
                </p>
                <button
                  type="button"
                  disabled={generating || allTables.length === 0}
                  onClick={() => void handleExportSqlite()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-accent hover:bg-accent-hover text-slate-950 font-semibold disabled:opacity-40"
                >
                  {generating ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Database className="w-4 h-4" />
                  )}
                  {t('transfer.saveAsSqlite')}
                </button>
              </div>
            )}

            {doneMsg && (
              <div className="rounded-lg border border-success/30 bg-success/10 p-2.5 flex items-center gap-2 text-success">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{doneMsg}</span>
              </div>
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-border flex items-center justify-between text-xs">
            {format === 'sql' ? (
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
            ) : (
              <div />
            )}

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
