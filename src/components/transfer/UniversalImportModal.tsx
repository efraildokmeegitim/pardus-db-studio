import React, { useMemo, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {
  AlertCircle,
  ArrowLeftRight,
  CheckCircle2,
  ClipboardPaste,
  Database,
  FileCode2,
  FileSpreadsheet,
  FolderOpen,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import { useT } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';
import type { TransferTableSummary } from '../../types/database';
import { buildCreateTableFromHeaders, readExcelWorkbook } from '../../utils/excelUtils';
import { autoMapColumns, parseCsvText, parseJsonText, type ParsedTabularData } from '../../utils/importData';
import { splitSqlStatements } from '../../utils/sqlSplitter';

type ImportSourceTab = 'file' | 'sql' | 'sqlite' | 'connection';

export const UniversalImportModal: React.FC = () => {
  const t = useT();
  const {
    universalImportOpen,
    setUniversalImportOpen,
    activeConnectionId,
    connections,
    schemas,
    tablesBySchema,
    columnsByTable,
    loadTablesForSchema,
    pushToast,
  } = useAppStore();

  const activeConn = connections.find((c) => c.id === activeConnectionId);
  const targetSchema = schemas[0]?.name ?? 'main';
  const targetTables = useMemo(
    () => (tablesBySchema[targetSchema] ?? []).filter((tb) => tb.type === 'table'),
    [tablesBySchema, targetSchema],
  );
  const otherConnections = useMemo(
    () => connections.filter((c) => c.id !== activeConnectionId),
    [connections, activeConnectionId],
  );

  const [tab, setTab] = useState<ImportSourceTab>('file');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [resultMsg, setResultMsg] = useState<string | null>(null);

  // 1. Excel / CSV / JSON state
  const [fileName, setFileName] = useState('');
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState('');
  const [sheetsMap, setSheetsMap] = useState<Record<string, ParsedTabularData>>({});
  const [targetMode, setTargetMode] = useState<'new' | 'existing'>('new');
  const [newTableName, setNewTableName] = useState('');
  const [existingTable, setExistingTable] = useState('');
  const [colMapping, setColMapping] = useState<Record<string, string>>({});
  const [showPasteArea, setShowPasteArea] = useState(false);
  const [rawText, setRawText] = useState('');

  // 2. SQL Script state
  const [sqlFileName, setSqlFileName] = useState('');
  const [sqlStatements, setSqlStatements] = useState<string[]>([]);
  const [skipSqlErrors, setSkipSqlErrors] = useState(false);

  // 3. SQLite state
  const [sqlitePath, setSqlitePath] = useState('');
  const [sqliteTables, setSqliteTables] = useState<TransferTableSummary[]>([]);
  const [selectedSqliteTables, setSelectedSqliteTables] = useState<Set<string>>(new Set());

  // 4. Other DB Connection state
  const [sourceConnId, setSourceConnId] = useState('');
  const [remoteTables, setRemoteTables] = useState<TransferTableSummary[]>([]);
  const [selectedRemoteTables, setSelectedRemoteTables] = useState<Set<string>>(new Set());

  const activeTabular = selectedSheet ? sheetsMap[selectedSheet] : undefined;

  const resetFeedback = () => {
    setError(null);
    setResultMsg(null);
    setProgress(0);
  };

  const handlePickTabularFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    resetFeedback();
    setFileName(file.name);

    try {
      const lower = file.name.toLowerCase();
      const baseName = file.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_]/g, '_').toLowerCase() || 'yeni_tablo';
      setNewTableName(baseName);

      if (lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.ods')) {
        const buf = await file.arrayBuffer();
        const wb = readExcelWorkbook(buf);
        if (wb.sheetNames.length === 0) throw new Error(t('importModal.emptyFile'));
        setSheetNames(wb.sheetNames);
        setSelectedSheet(wb.sheetNames[0]!);
        setSheetsMap(wb.sheets);
        const firstData = wb.sheets[wb.sheetNames[0]!];
        if (firstData && targetTables[0]) {
          const tgt = existingTable || targetTables[0].name;
          setExistingTable(tgt);
          setColMapping(autoMapColumns(firstData.headers, columnsByTable[`${targetSchema}.${tgt}`] ?? []));
        }
      } else {
        const text = await file.text();
        const data = lower.endsWith('.json') ? parseJsonText(text) : parseCsvText(text);
        if (data.headers.length === 0 || data.rows.length === 0) {
          throw new Error(t('importModal.emptyFile'));
        }
        setSheetNames(['Veri']);
        setSelectedSheet('Veri');
        setSheetsMap({ Veri: data });
        if (targetTables[0]) {
          const tgt = existingTable || targetTables[0].name;
          setExistingTable(tgt);
          setColMapping(autoMapColumns(data.headers, columnsByTable[`${targetSchema}.${tgt}`] ?? []));
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleParseRawText = () => {
    const trimmed = rawText.trim();
    if (!trimmed) return;
    resetFeedback();
    try {
      const normalizedJson = trimmed.startsWith('{') ? `[${trimmed}]` : trimmed;
      const data =
        trimmed.startsWith('[') || trimmed.startsWith('{')
          ? parseJsonText(normalizedJson)
          : parseCsvText(trimmed);
      if (data.headers.length === 0 || data.rows.length === 0) {
        throw new Error(t('importModal.emptyFile'));
      }
      setFileName(trimmed.startsWith('[') || trimmed.startsWith('{') ? 'pasted.json' : 'pasted.csv');
      if (!newTableName.trim()) {
        setNewTableName('yapistirilan_veri');
      }
      setSheetNames(['Metin']);
      setSelectedSheet('Metin');
      setSheetsMap({ Metin: data });
      if (targetTables[0]) {
        const tgt = existingTable || targetTables[0].name;
        setExistingTable(tgt);
        setColMapping(autoMapColumns(data.headers, columnsByTable[`${targetSchema}.${tgt}`] ?? []));
      }
      setShowPasteArea(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleExecuteTabularImport = async () => {
    if (!activeConnectionId || !activeTabular) return;
    resetFeedback();
    setBusy(true);

    try {
      let targetTbl = existingTable;
      let pairs: Array<[string, string]> = [];

      if (targetMode === 'new') {
        targetTbl = newTableName.trim().replace(/[^a-zA-Z0-9_]/g, '_');
        if (!targetTbl) throw new Error(t('transfer.tableNameRequired'));
        const ddl = buildCreateTableFromHeaders(
          activeConn?.driver ?? 'sqlite',
          targetSchema,
          targetTbl,
          activeTabular.headers,
          activeTabular.rows,
        );
        await window.pardusDb.db.executeQuery(activeConnectionId, crypto.randomUUID(), ddl);
        pairs = activeTabular.headers.map((h) => [h, h]);
      } else {
        pairs = Object.entries(colMapping).filter(([, tgt]) => Boolean(tgt));
        if (pairs.length === 0) throw new Error(t('importModal.noMapping'));
      }

      for (let i = 0; i < activeTabular.rows.length; i += 1) {
        const srcRow = activeTabular.rows[i]!;
        const values: Record<string, unknown> = {};
        for (const [srcCol, tgtCol] of pairs) {
          if (srcRow[srcCol] !== undefined) values[tgtCol] = srcRow[srcCol];
        }
        await window.pardusDb.db.insertRow(activeConnectionId, targetSchema, targetTbl, values);
        setProgress(Math.round(((i + 1) / activeTabular.rows.length) * 100));
      }

      await loadTablesForSchema(activeConnectionId, targetSchema);
      const msg = t('importModal.successToast', { count: activeTabular.rows.length });
      setResultMsg(msg);
      pushToast('success', msg);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handlePickSqlFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    resetFeedback();
    setSqlFileName(file.name);
    const text = await file.text();
    const stmts = splitSqlStatements(text);
    setSqlStatements(stmts);
  };

  const handleExecuteSqlFile = async () => {
    if (!activeConnectionId || sqlStatements.length === 0) return;
    resetFeedback();
    setBusy(true);
    let okCount = 0;
    let errCount = 0;

    try {
      for (let i = 0; i < sqlStatements.length; i += 1) {
        try {
          await window.pardusDb.db.executeQuery(
            activeConnectionId,
            crypto.randomUUID(),
            sqlStatements[i]!,
          );
          okCount += 1;
        } catch (err) {
          errCount += 1;
          if (!skipSqlErrors) {
            throw err;
          }
        }
        setProgress(Math.round(((i + 1) / sqlStatements.length) * 100));
      }
      await loadTablesForSchema(activeConnectionId, targetSchema);
      const msg = t('transfer.sqlExecuted', { ok: okCount, err: errCount });
      setResultMsg(msg);
      pushToast('success', msg);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handlePickSqliteFile = async () => {
    resetFeedback();
    const chosen = await window.pardusDb.dialog.openSqliteFile();
    if (!chosen) return;
    setSqlitePath(chosen);
    setBusy(true);
    try {
      const list = await window.pardusDb.db.inspectSqliteFile(chosen);
      setSqliteTables(list);
      setSelectedSqliteTables(new Set(list.map((tb) => tb.name)));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleTransferFromSqlite = async () => {
    if (!activeConnectionId || !sqlitePath || selectedSqliteTables.size === 0) return;
    resetFeedback();
    setBusy(true);
    try {
      const res = await window.pardusDb.db.transferFromSqlite(
        sqlitePath,
        activeConnectionId,
        targetSchema,
        Array.from(selectedSqliteTables),
        true,
      );
      await loadTablesForSchema(activeConnectionId, targetSchema);
      const msg = t('transfer.completed', {
        tables: res.tablesTransferred,
        rows: res.rowsTransferred,
      });
      setResultMsg(msg);
      if (res.errors.length > 0) setError(res.errors.join(' | '));
      pushToast('success', msg);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleLoadRemoteTables = async (connId: string) => {
    resetFeedback();
    setSourceConnId(connId);
    if (!connId) {
      setRemoteTables([]);
      return;
    }
    setBusy(true);
    try {
      const list = await window.pardusDb.db.listTablesForConnection(connId);
      setRemoteTables(list);
      setSelectedRemoteTables(new Set(list.map((tb) => tb.name)));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleTransferFromConnection = async () => {
    if (!activeConnectionId || !sourceConnId || selectedRemoteTables.size === 0) return;
    resetFeedback();
    setBusy(true);
    try {
      const srcSchema = remoteTables[0]?.schema ?? 'main';
      const res = await window.pardusDb.db.transferFromConnection(
        sourceConnId,
        srcSchema,
        activeConnectionId,
        targetSchema,
        Array.from(selectedRemoteTables),
        true,
      );
      await loadTablesForSchema(activeConnectionId, targetSchema);
      const msg = t('transfer.completed', {
        tables: res.tablesTransferred,
        rows: res.rowsTransferred,
      });
      setResultMsg(msg);
      if (res.errors.length > 0) setError(res.errors.join(' | '));
      pushToast('success', msg);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog.Root
      open={universalImportOpen}
      onOpenChange={(v) => {
        if (!v && !busy) setUniversalImportOpen(false);
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/60 backdrop-blur-[1px] z-50" />
        <Dialog.Content className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-full max-w-2xl rounded-xl border border-border bg-surface p-5 shadow-2xl">
          <div className="flex items-center justify-between pb-3 border-b border-border">
            <div className="flex items-center gap-2">
              <ArrowLeftRight className="w-4 h-4 text-accent" />
              <Dialog.Title className="text-sm font-semibold text-text-primary">
                {t('transfer.universalImportTitle')} → {activeConn?.name}
              </Dialog.Title>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                disabled={busy}
                className="p-1 rounded text-text-muted hover:text-text-primary hover:bg-elevated"
              >
                <X className="w-4 h-4" />
              </button>
            </Dialog.Close>
          </div>

          {/* Kaynak Sekmeleri */}
          <div className="mt-3 grid grid-cols-4 gap-1.5 text-xs">
            {[
              { id: 'file' as const, icon: <FileSpreadsheet className="w-3.5 h-3.5" />, label: 'Excel / CSV / JSON' },
              { id: 'sql' as const, icon: <FileCode2 className="w-3.5 h-3.5" />, label: 'SQL (.sql)' },
              { id: 'sqlite' as const, icon: <Database className="w-3.5 h-3.5" />, label: 'SQLite (.db)' },
              { id: 'connection' as const, icon: <ArrowLeftRight className="w-3.5 h-3.5" />, label: t('transfer.otherDb') },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  resetFeedback();
                  setTab(item.id);
                }}
                className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg border font-medium transition-colors ${
                  tab === item.id
                    ? 'bg-accent/15 border-accent text-accent'
                    : 'bg-canvas border-border text-text-secondary hover:text-text-primary'
                }`}
              >
                {item.icon}
                <span className="truncate">{item.label}</span>
              </button>
            ))}
          </div>

          <div className="mt-4 space-y-3 text-xs">
            {tab === 'file' && (
              <>
                <div className="flex items-stretch gap-2">
                  <label className="flex-1 flex items-center justify-center gap-2 rounded-lg border-2 border-dashed border-border hover:border-accent/60 bg-canvas/60 p-4 cursor-pointer">
                    <Upload className="w-4 h-4 text-accent" />
                    <span className="text-text-secondary">
                      {fileName || t('transfer.pickExcelCsvJson')}
                    </span>
                    <input
                      type="file"
                      accept=".xlsx,.xls,.ods,.csv,.json"
                      onChange={(e) => void handlePickTabularFile(e)}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPasteArea((prev) => !prev)}
                    className={`flex items-center gap-1.5 px-3 rounded-lg border text-xs font-medium transition-colors ${
                      showPasteArea
                        ? 'bg-accent/15 border-accent text-accent'
                        : 'bg-canvas border-border text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    <ClipboardPaste className="w-3.5 h-3.5" />
                    <span>{t('transfer.pasteRaw')}</span>
                  </button>
                </div>

                {showPasteArea && (
                  <div className="space-y-2 rounded-lg border border-border bg-canvas/70 p-3">
                    <textarea
                      rows={5}
                      value={rawText}
                      onChange={(e) => setRawText(e.target.value)}
                      placeholder={t('transfer.pastePlaceholder')}
                      className="w-full rounded border border-border bg-panel px-2.5 py-2 font-mono text-[11px] text-text-primary focus:outline-none focus:border-accent"
                    />
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={handleParseRawText}
                        disabled={!rawText.trim()}
                        className="px-3 py-1.5 rounded bg-accent text-white font-medium hover:bg-accent-hover disabled:opacity-40"
                      >
                        {t('transfer.parseText')}
                      </button>
                    </div>
                  </div>
                )}

                {activeTabular && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      {sheetNames.length > 1 && (
                        <div>
                          <label className="block mb-1 text-text-muted">{t('transfer.sheetLabel')}</label>
                          <select
                            value={selectedSheet}
                            onChange={(e) => {
                              const nextSheet = e.target.value;
                              setSelectedSheet(nextSheet);
                              const nextData = sheetsMap[nextSheet];
                              if (nextData && existingTable) {
                                setColMapping(
                                  autoMapColumns(
                                    nextData.headers,
                                    columnsByTable[`${targetSchema}.${existingTable}`] ?? [],
                                  ),
                                );
                              }
                            }}
                            className="w-full rounded border border-border bg-canvas px-2 py-1.5 text-text-primary"
                          >
                            {sheetNames.map((sn) => (
                              <option key={sn} value={sn}>
                                {sn}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      <div>
                        <label className="block mb-1 text-text-muted">{t('transfer.targetMode')}</label>
                        <select
                          value={targetMode}
                          onChange={(e) => setTargetMode(e.target.value as 'new' | 'existing')}
                          className="w-full rounded border border-border bg-canvas px-2 py-1.5 text-text-primary"
                        >
                          <option value="new">{t('transfer.createNewTable')}</option>
                          <option value="existing">{t('transfer.appendExistingTable')}</option>
                        </select>
                      </div>
                    </div>

                    {targetMode === 'new' ? (
                      <div>
                        <label className="block mb-1 text-text-muted">{t('diagram.tableName')}</label>
                        <input
                          type="text"
                          value={newTableName}
                          onChange={(e) => setNewTableName(e.target.value)}
                          className="w-full rounded border border-border bg-canvas px-2.5 py-1.5 font-mono text-text-primary"
                        />
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div>
                          <label className="block mb-1 text-text-muted">{t('transfer.targetTable')}</label>
                          <select
                            value={existingTable}
                            onChange={(e) => {
                              const tbl = e.target.value;
                              setExistingTable(tbl);
                              setColMapping(
                                autoMapColumns(
                                  activeTabular.headers,
                                  columnsByTable[`${targetSchema}.${tbl}`] ?? [],
                                ),
                              );
                            }}
                            className="w-full rounded border border-border bg-canvas px-2 py-1.5 font-mono text-text-primary"
                          >
                            {targetTables.map((tb) => (
                              <option key={tb.name} value={tb.name}>
                                {tb.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        {existingTable && (
                          <div className="max-h-36 overflow-y-auto rounded border border-border bg-canvas/60 p-2 space-y-1.5">
                            {activeTabular.headers.map((srcCol) => (
                              <div key={srcCol} className="grid grid-cols-2 items-center gap-2 text-[11px]">
                                <span className="truncate font-mono text-text-secondary">{srcCol}</span>
                                <select
                                  value={colMapping[srcCol] ?? ''}
                                  onChange={(e) =>
                                    setColMapping((prev) => ({
                                      ...prev,
                                      [srcCol]: e.target.value,
                                    }))
                                  }
                                  className="rounded border border-border bg-panel px-2 py-1 font-mono text-text-primary"
                                >
                                  <option value="">{t('importModal.skipColumn')}</option>
                                  {(columnsByTable[`${targetSchema}.${existingTable}`] ?? []).map((col) => (
                                    <option key={col.name} value={col.name}>
                                      {col.name}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    <p className="text-[11px] font-mono text-accent">
                      {t('importModal.rowsDetected', { count: activeTabular.rows.length })} ·{' '}
                      {activeTabular.headers.length} {t('sidebar.columns')}
                    </p>

                    <div className="rounded border border-border bg-canvas/50 overflow-hidden">
                      <div className="px-2.5 py-1 bg-canvas border-b border-border text-[10px] font-semibold uppercase tracking-wider text-text-muted">
                        {t('transfer.previewRows', { count: Math.min(5, activeTabular.rows.length) })}
                      </div>
                      <div className="overflow-x-auto max-h-36">
                        <table className="w-full text-left font-mono text-[11px]">
                          <thead className="bg-canvas/80 text-text-muted">
                            <tr>
                              {activeTabular.headers.map((h) => (
                                <th key={h} className="px-2 py-1 border-b border-border whitespace-nowrap">
                                  {h}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {activeTabular.rows.slice(0, 5).map((row, rIdx) => (
                              <tr key={rIdx} className="border-b border-border/50 last:border-b-0">
                                {activeTabular.headers.map((h) => (
                                  <td
                                    key={h}
                                    className="px-2 py-1 text-text-secondary whitespace-nowrap max-w-[160px] truncate"
                                  >
                                    {row[h] === null || row[h] === undefined ? '' : String(row[h])}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}

            {tab === 'sql' && (
              <>
                <label className="flex items-center justify-center gap-2 rounded-lg border-2 border-dashed border-border hover:border-accent/60 bg-canvas/60 p-4 cursor-pointer">
                  <FileCode2 className="w-4 h-4 text-pk-gold" />
                  <span className="text-text-secondary">
                    {sqlFileName || t('transfer.pickSqlFile')}
                  </span>
                  <input
                    type="file"
                    accept=".sql,.txt"
                    onChange={(e) => void handlePickSqlFile(e)}
                    className="hidden"
                  />
                </label>

                {sqlStatements.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-accent">
                        {t('transfer.statementsReady', { count: sqlStatements.length })}
                      </span>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer text-text-secondary">
                        <input
                          type="checkbox"
                          checked={skipSqlErrors}
                          onChange={(e) => setSkipSqlErrors(e.target.checked)}
                        />
                        <span>{t('transfer.skipSqlErrors')}</span>
                      </label>
                    </div>
                    <pre className="max-h-40 overflow-auto rounded border border-border bg-canvas p-2.5 font-mono text-[11px] text-text-muted">
                      {sqlStatements.slice(0, 5).join(';\n\n')}
                    </pre>
                  </div>
                )}
              </>
            )}

            {tab === 'sqlite' && (
              <>
                <div className="flex gap-2">
                  <input
                    type="text"
                    readOnly
                    value={sqlitePath}
                    placeholder={t('transfer.pickSqliteHint')}
                    className="flex-1 rounded border border-border bg-canvas px-2.5 py-2 font-mono text-text-primary"
                  />
                  <button
                    type="button"
                    onClick={() => void handlePickSqliteFile()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-border bg-elevated hover:bg-canvas text-text-primary"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    {t('connection.browseFile')}
                  </button>
                </div>

                {sqliteTables.length > 0 && (
                  <div className="max-h-48 overflow-y-auto rounded border border-border bg-canvas divide-y divide-border/60">
                    {sqliteTables.map((tb) => (
                      <label
                        key={tb.name}
                        className="px-3 py-2 flex items-center justify-between cursor-pointer hover:bg-elevated/40"
                      >
                        <span className="inline-flex items-center gap-2 font-mono text-text-primary">
                          <input
                            type="checkbox"
                            checked={selectedSqliteTables.has(tb.name)}
                            onChange={(e) => {
                              const next = new Set(selectedSqliteTables);
                              if (e.target.checked) next.add(tb.name);
                              else next.delete(tb.name);
                              setSelectedSqliteTables(next);
                            }}
                          />
                          {tb.name}
                        </span>
                        <span className="font-mono text-[11px] text-text-muted tabular-nums">
                          {tb.rowCount} satır
                        </span>
                      </label>
                    ))}
                  </div>
                )}
              </>
            )}

            {tab === 'connection' && (
              <>
                <div>
                  <label className="block mb-1 text-text-muted">{t('transfer.sourceConnection')}</label>
                  <select
                    value={sourceConnId}
                    onChange={(e) => void handleLoadRemoteTables(e.target.value)}
                    className="w-full rounded border border-border bg-canvas px-2.5 py-2 text-text-primary"
                  >
                    <option value="">{t('transfer.selectConnection')}</option>
                    {otherConnections.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.driver.toUpperCase()})
                      </option>
                    ))}
                  </select>
                </div>

                {remoteTables.length > 0 && (
                  <div className="max-h-48 overflow-y-auto rounded border border-border bg-canvas divide-y divide-border/60">
                    {remoteTables.map((tb) => (
                      <label
                        key={tb.name}
                        className="px-3 py-2 flex items-center justify-between cursor-pointer hover:bg-elevated/40"
                      >
                        <span className="inline-flex items-center gap-2 font-mono text-text-primary">
                          <input
                            type="checkbox"
                            checked={selectedRemoteTables.has(tb.name)}
                            onChange={(e) => {
                              const next = new Set(selectedRemoteTables);
                              if (e.target.checked) next.add(tb.name);
                              else next.delete(tb.name);
                              setSelectedRemoteTables(next);
                            }}
                          />
                          {tb.name}
                        </span>
                        <span className="font-mono text-[11px] text-text-muted tabular-nums">
                          {tb.rowCount} satır
                        </span>
                      </label>
                    ))}
                  </div>
                )}
              </>
            )}

            {busy && progress > 0 && (
              <div className="h-2 rounded-full bg-canvas overflow-hidden border border-border">
                <div className="h-full bg-accent transition-all" style={{ width: `${progress}%` }} />
              </div>
            )}

            {resultMsg && (
              <div className="rounded-lg border border-success/30 bg-success/10 p-2.5 flex items-center gap-2 text-success">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{resultMsg}</span>
              </div>
            )}

            {error && (
              <div className="rounded-lg border border-danger/30 bg-danger/10 p-2.5 flex items-center gap-2 text-danger">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span className="break-words">{error}</span>
              </div>
            )}
          </div>

          <div className="mt-5 pt-3 border-t border-border flex justify-end gap-2 text-xs">
            <button
              type="button"
              disabled={busy}
              onClick={() => setUniversalImportOpen(false)}
              className="px-3 py-1.5 rounded-md text-text-secondary hover:bg-elevated"
            >
              {t('common.close')}
            </button>

            {tab === 'file' && (
              <button
                type="button"
                disabled={!activeTabular || busy}
                onClick={() => void handleExecuteTabularImport()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-accent hover:bg-accent-hover text-slate-950 font-semibold disabled:opacity-40"
              >
                {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {t('importModal.startImport')}
              </button>
            )}
            {tab === 'sql' && (
              <button
                type="button"
                disabled={sqlStatements.length === 0 || busy}
                onClick={() => void handleExecuteSqlFile()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-accent hover:bg-accent-hover text-slate-950 font-semibold disabled:opacity-40"
              >
                {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {t('transfer.runSqlFile')}
              </button>
            )}
            {tab === 'sqlite' && (
              <button
                type="button"
                disabled={selectedSqliteTables.size === 0 || busy}
                onClick={() => void handleTransferFromSqlite()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-accent hover:bg-accent-hover text-slate-950 font-semibold disabled:opacity-40"
              >
                {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {t('transfer.startTransfer')}
              </button>
            )}
            {tab === 'connection' && (
              <button
                type="button"
                disabled={selectedRemoteTables.size === 0 || busy}
                onClick={() => void handleTransferFromConnection()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-accent hover:bg-accent-hover text-slate-950 font-semibold disabled:opacity-40"
              >
                {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {t('transfer.startTransfer')}
              </button>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
