import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import Editor, { loader, type OnMount } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';
import { format as formatSql } from 'sql-formatter';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  BarChart3,
  Bookmark,
  BookmarkPlus,
  CheckCircle2,
  Clock,
  Code2,
  Download,
  History,
  Link2,
  Loader2,
  Play,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Square,
  Table2,
  Trash2,
  Wand2,
} from 'lucide-react';
import { useT } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';
import { downloadBinaryFile, exportTablesToExcelBytes } from '../../utils/excelUtils';
import { downloadBlob, exportToCsv, exportToJson } from '../../utils/exportData';
import { generateSmartSql, getSmartPromptSuggestions } from '../../utils/smartSqlGenerator';
import { analyzeSqlSafety, suggestJoinsForSql } from '../../utils/sqlSafety';
import { DataGrid } from '../datagrid/DataGrid';
import { ResultChartView } from '../datagrid/ResultChartView';
import { VisualQueryBuilder } from './VisualQueryBuilder';

// Pardus'ta çevrimdışı (CDN'siz) yerel Monaco paketini kullan
loader.config({ monaco });

const SQL_KEYWORDS = [
  'SELECT',
  'FROM',
  'WHERE',
  'INSERT INTO',
  'VALUES',
  'UPDATE',
  'SET',
  'DELETE FROM',
  'JOIN',
  'LEFT JOIN',
  'INNER JOIN',
  'ON',
  'GROUP BY',
  'ORDER BY',
  'HAVING',
  'LIMIT',
  'OFFSET',
  'AS',
  'AND',
  'OR',
  'NOT',
  'IN',
  'IS NULL',
  'IS NOT NULL',
  'COUNT',
  'SUM',
  'AVG',
  'CREATE TABLE',
  'ALTER TABLE',
  'DROP TABLE',
];

let completionRegistered = false;

export const SqlEditorTab: React.FC<{ tabId: string }> = ({ tabId }) => {
  const t = useT();
  const {
    theme,
    tabs,
    connections,
    schemas,
    tablesBySchema,
    columnsByTable,
    foreignKeysBySchema,
    sqlTabsState,
    queryHistory,
    savedSnippets,
    updateSqlText,
    runSqlInTab,
    runExplainInTab,
    cancelSqlInTab,
    saveSnippet,
    deleteSnippet,
    clearQueryHistory,
    pushToast,
  } = useAppStore();

  const currentTab = tabs.find((tb) => tb.id === tabId);
  const currentConn = connections.find((c) => c.id === currentTab?.connectionId);
  const activeSchema = schemas[0]?.name ?? 'main';
  const allTables = useMemo(() => Object.values(tablesBySchema).flat(), [tablesBySchema]);
  const allFks = useMemo(() => Object.values(foreignKeysBySchema).flat(), [foreignKeysBySchema]);

  const state = sqlTabsState[tabId] ?? {
    sql: '',
    isRunning: false,
    activeQueryId: null,
    result: null,
    error: null,
  };

  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const [splitPct, setSplitPct] = useState(46);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'history' | 'snippets'>('history');
  const [snippetTitle, setSnippetTitle] = useState('');
  const [savingSnippet, setSavingSnippet] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [assistantPrompt, setAssistantPrompt] = useState('');
  const [confirmDangerSql, setConfirmDangerSql] = useState<string | null>(null);
  const [editorMode, setEditorMode] = useState<'code' | 'visual'>(state.mode ?? 'code');
  const [resultView, setResultView] = useState<'table' | 'chart'>('table');

  const safetyWarnings = useMemo(() => analyzeSqlSafety(state.sql), [state.sql]);
  const dangerWarning = safetyWarnings.find((w) => w.requiresConfirmation);
  const joinSuggestions = useMemo(
    () => suggestJoinsForSql(state.sql, allFks),
    [state.sql, allFks],
  );
  const promptChips = useMemo(
    () => getSmartPromptSuggestions(allTables, allFks),
    [allTables, allFks],
  );

  useEffect(() => {
    if (completionRegistered) return;
    completionRegistered = true;

    monaco.languages.registerCompletionItemProvider('sql', {
      provideCompletionItems: (model, position) => {
        const word = model.getWordUntilPosition(position);
        const range = {
          startLineNumber: position.lineNumber,
          endLineNumber: position.lineNumber,
          startColumn: word.startColumn,
          endColumn: word.endColumn,
        };

        const storeState = useAppStore.getState();
        const suggestions: monaco.languages.CompletionItem[] = [];

        for (const kw of SQL_KEYWORDS) {
          suggestions.push({
            label: kw,
            kind: monaco.languages.CompletionItemKind.Keyword,
            insertText: kw,
            range,
          });
        }

        const seenTables = new Set<string>();
        for (const tables of Object.values(storeState.tablesBySchema)) {
          for (const tbl of tables) {
            if (seenTables.has(tbl.name)) continue;
            seenTables.add(tbl.name);
            suggestions.push({
              label: tbl.name,
              kind: monaco.languages.CompletionItemKind.Class,
              detail: tbl.type === 'view' ? 'View' : 'Table',
              insertText: tbl.name,
              range,
            });
          }
        }

        const seenCols = new Set<string>();
        for (const [tableKey, cols] of Object.entries(storeState.columnsByTable)) {
          const tableName = tableKey.split('.')[1] ?? tableKey;
          for (const col of cols) {
            const label = `${tableName}.${col.name}`;
            if (!seenCols.has(col.name)) {
              seenCols.add(col.name);
              suggestions.push({
                label: col.name,
                kind: monaco.languages.CompletionItemKind.Field,
                detail: `${tableName} (${col.dataType})`,
                insertText: col.name,
                range,
              });
            }
            suggestions.push({
              label,
              kind: monaco.languages.CompletionItemKind.Property,
              detail: col.dataType,
              insertText: label,
              range,
            });
          }
        }

        return { suggestions };
      },
    });
  }, []);

  const getSelectedOrAllSql = (): string | undefined => {
    const editor = editorRef.current;
    if (editor) {
      const sel = editor.getSelection();
      if (sel && !sel.isEmpty()) {
        const selectedSql = editor.getModel()?.getValueInRange(sel);
        if (selectedSql?.trim()) return selectedSql;
      }
    }
    return undefined;
  };

  const executeSelectedOrAll = () => {
    const sqlToRun = getSelectedOrAllSql() ?? state.sql;
    const warnings = analyzeSqlSafety(sqlToRun);
    if (warnings.some((w) => w.requiresConfirmation)) {
      setConfirmDangerSql(sqlToRun);
      return;
    }
    void runSqlInTab(tabId, getSelectedOrAllSql());
  };

  const handleGenerateFromPrompt = (promptText: string) => {
    const cleaned = promptText.trim();
    if (!cleaned) return;
    const generated = generateSmartSql(
      cleaned,
      currentConn?.driver ?? 'sqlite',
      activeSchema,
      allTables,
      columnsByTable,
      allFks,
    );
    updateSqlText(tabId, generated.sql);
    pushToast('info', `${t('sqlEditor.assistantGenerated')}: ${generated.explanation}`);
  };

  const handleInsertJoin = (joinClause: string) => {
    const nextSql = state.sql.replace(/;\s*$/, '').trimEnd() + `\n${joinClause};`;
    updateSqlText(tabId, nextSql);
  };

  const executeExplain = () => {
    void runExplainInTab(tabId, getSelectedOrAllSql());
  };

  const handleMount: OnMount = (editor, monacoInstance) => {
    editorRef.current = editor;
    editor.addCommand(monacoInstance.KeyMod.CtrlCmd | monacoInstance.KeyCode.Enter, () => {
      executeSelectedOrAll();
    });
  };

  const handleFormat = () => {
    if (!state.sql.trim()) return;
    try {
      const formatted = formatSql(state.sql, { language: 'sql' });
      updateSqlText(tabId, formatted);
    } catch {
      // Sözdizimi eksikse sessizce koru
    }
  };

  const handleStartResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const onMove = (moveEvent: MouseEvent) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect || rect.height <= 0) return;
      const pct = ((moveEvent.clientY - rect.top) / rect.height) * 100;
      setSplitPct(Math.max(22, Math.min(76, Math.round(pct))));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleSaveSnippet = (e: React.FormEvent) => {
    e.preventDefault();
    if (!state.sql.trim()) return;
    saveSnippet(snippetTitle || 'SQL Sorgusu', state.sql);
    setSnippetTitle('');
    setSavingSnippet(false);
    pushToast('success', t('sqlEditor.snippetSaved'));
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-canvas">
      {/* Araç Çubuğu */}
      <div className="h-10 px-3 border-b border-border bg-surface flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5">
          {/* Kod / Görsel Mod Geçişi */}
          <div className="inline-flex rounded-md border border-border bg-canvas p-0.5 mr-1">
            <button
              type="button"
              onClick={() => setEditorMode('code')}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium ${
                editorMode === 'code'
                  ? 'bg-accent/20 text-accent'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              {t('vqb.modeCode')}
            </button>
            <button
              type="button"
              onClick={() => setEditorMode('visual')}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium ${
                editorMode === 'visual'
                  ? 'bg-accent/20 text-accent'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              {t('vqb.modeVisual')}
            </button>
          </div>

          {state.isRunning ? (
            <button
              type="button"
              onClick={() => cancelSqlInTab(tabId)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-danger/15 hover:bg-danger/25 border border-danger/40 text-danger text-xs font-semibold transition-colors"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              {t('sqlEditor.cancel')}
            </button>
          ) : (
            <button
              type="button"
              onClick={executeSelectedOrAll}
              disabled={!state.sql.trim()}
              title={t('sqlEditor.runHint')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-accent hover:bg-accent-hover text-slate-950 text-xs font-semibold disabled:opacity-50 transition-colors"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              {t('sqlEditor.run')}
            </button>
          )}

          <button
            type="button"
            onClick={executeExplain}
            disabled={!state.sql.trim() || state.isRunning}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-border bg-elevated hover:bg-canvas text-text-primary text-xs disabled:opacity-50"
          >
            <Activity className="w-3.5 h-3.5 text-fk-cyan" />
            {t('sqlEditor.explain')}
          </button>

          <button
            type="button"
            onClick={handleFormat}
            disabled={!state.sql.trim()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-border bg-elevated hover:bg-canvas text-text-primary text-xs disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5 text-accent" />
            {t('sqlEditor.format')}
          </button>

          <button
            type="button"
            onClick={() => setSavingSnippet((v) => !v)}
            disabled={!state.sql.trim()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-border bg-elevated hover:bg-canvas text-text-primary text-xs disabled:opacity-50"
          >
            <BookmarkPlus className="w-3.5 h-3.5 text-pk-gold" />
            {t('sqlEditor.saveSnippet')}
          </button>

          <button
            type="button"
            onClick={() => setAssistantOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs font-medium transition-colors ${
              assistantOpen
                ? 'bg-accent/20 border-accent text-accent'
                : 'border-accent/35 bg-accent/10 hover:bg-accent/20 text-accent'
            }`}
          >
            <Wand2 className="w-3.5 h-3.5" />
            {t('sqlEditor.assistantToggle')}
          </button>
        </div>

        <div className="flex items-center gap-2.5 text-xs text-text-secondary">
          {state.isRunning && (
            <span className="inline-flex items-center gap-1.5 text-accent">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              {t('sqlEditor.running')}
            </span>
          )}
          {state.result && !state.isRunning && (
            <div className="flex items-center gap-2.5 font-mono tabular-nums text-[11px]">
              <span className="text-success">
                {t('sqlEditor.executionTime', { ms: state.result.executionTimeMs })}
              </span>
              {state.result.columns.length > 0 ? (
                <>
                  <span className="text-text-muted">
                    {t('sqlEditor.rowsReturned', { count: state.result.rowCount })}
                  </span>
                  {state.result.rows.length > 0 && (
                    <div className="flex items-center gap-1 font-sans">
                      <button
                        type="button"
                        onClick={() =>
                          downloadBlob(
                            'sorgu_sonucu.csv',
                            exportToCsv(state.result!.columns, state.result!.rows),
                            'text/csv;charset=utf-8',
                          )
                        }
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-border bg-elevated hover:bg-canvas text-[11px] text-text-secondary hover:text-text-primary"
                      >
                        <Download className="w-3 h-3" />
                        {t('export.csv')}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadBlob(
                            'sorgu_sonucu.json',
                            exportToJson(state.result!.rows),
                            'application/json;charset=utf-8',
                          )
                        }
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-border bg-elevated hover:bg-canvas text-[11px] text-text-secondary hover:text-text-primary"
                      >
                        <Download className="w-3 h-3" />
                        {t('export.json')}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadBinaryFile(
                            'sorgu_sonucu.xlsx',
                            exportTablesToExcelBytes([
                              {
                                name: 'Sonuc',
                                columns: state.result!.columns.map((c) => c.name),
                                rows: state.result!.rows,
                              },
                            ]),
                          )
                        }
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-border bg-elevated hover:bg-canvas text-[11px] text-success hover:text-text-primary"
                      >
                        <Download className="w-3 h-3" />
                        Excel
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <span className="text-text-muted">
                  {t('sqlEditor.affectedRows', { count: state.result.affectedRows ?? 0 })}
                </span>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => setDrawerOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs ${
              drawerOpen
                ? 'bg-accent/15 border-accent/40 text-accent'
                : 'border-border bg-elevated hover:bg-canvas text-text-primary'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            {t('sqlEditor.historyAndSnippets')}
          </button>
        </div>
      </div>

      {/* Akıllı SQL Asistanı Çubuğu */}
      {assistantOpen && (
        <div className="px-3 py-2.5 border-b border-accent/30 bg-accent/5 space-y-2 text-xs shrink-0">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleGenerateFromPrompt(assistantPrompt);
            }}
            className="flex items-center gap-2"
          >
            <Wand2 className="w-4 h-4 text-accent shrink-0" />
            <input
              autoFocus
              type="text"
              value={assistantPrompt}
              onChange={(e) => setAssistantPrompt(e.target.value)}
              placeholder={t('sqlEditor.assistantPlaceholder')}
              className="flex-1 rounded-md border border-border bg-canvas px-3 py-1.5 text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent"
            />
            <button
              type="submit"
              disabled={!assistantPrompt.trim()}
              className="px-3 py-1.5 rounded-md bg-accent hover:bg-accent-hover text-slate-950 font-semibold disabled:opacity-50"
            >
              {t('sqlEditor.assistantGenerate')}
            </button>
          </form>

          {promptChips.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {promptChips.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => {
                    setAssistantPrompt(chip);
                    handleGenerateFromPrompt(chip);
                  }}
                  className="px-2 py-0.5 rounded-full border border-border bg-surface hover:border-accent/50 text-[11px] text-text-secondary hover:text-text-primary"
                >
                  {chip}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Canlı Güvenlik Kalkanı ve Akıllı JOIN Önerileri */}
      {(dangerWarning || joinSuggestions.length > 0) && (
        <div className="px-3 py-1.5 border-b border-border bg-surface/80 flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
          <div className="flex items-center gap-2">
            {dangerWarning && (
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-danger/15 border border-danger/30 text-danger font-medium">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                {dangerWarning.code === 'DESTRUCTIVE_NO_WHERE'
                  ? t('sqlEditor.warnNoWhere')
                  : t('sqlEditor.warnSchemaDrop')}
              </span>
            )}
          </div>

          {joinSuggestions.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-text-muted inline-flex items-center gap-1">
                <Link2 className="w-3 h-3 text-fk-cyan" />
                {t('sqlEditor.suggestedJoins')}:
              </span>
              {joinSuggestions.map((js) => (
                <button
                  key={js.label}
                  type="button"
                  onClick={() => handleInsertJoin(js.joinClause)}
                  className="px-2 py-0.5 rounded border border-fk-cyan/35 bg-fk-cyan/10 hover:bg-fk-cyan/20 text-fk-cyan font-mono"
                >
                  {js.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Hızlı Snippet Kaydetme Çubuğu */}
      {savingSnippet && (
        <form
          onSubmit={handleSaveSnippet}
          className="px-3 py-2 border-b border-border bg-elevated/60 flex items-center gap-2 text-xs shrink-0"
        >
          <input
            autoFocus
            type="text"
            value={snippetTitle}
            onChange={(e) => setSnippetTitle(e.target.value)}
            placeholder={t('sqlEditor.snippetTitlePlaceholder')}
            className="flex-1 max-w-xs rounded border border-border bg-canvas px-2.5 py-1 text-text-primary focus:outline-none focus:border-accent"
          />
          <button
            type="submit"
            className="px-3 py-1 rounded bg-accent hover:bg-accent-hover text-slate-950 font-semibold"
          >
            {t('common.save')}
          </button>
          <button
            type="button"
            onClick={() => setSavingSnippet(false)}
            className="px-2.5 py-1 rounded text-text-secondary hover:bg-surface"
          >
            {t('common.cancel')}
          </button>
        </form>
      )}

      {/* Ana Alan + Opsiyonel Sağ Geçmiş/Snippets Çekmecesi */}
      <div className="flex-1 flex min-h-0">
        <div ref={containerRef} className="flex-1 flex flex-col min-w-0 min-h-0">
          {/* Monaco SQL Editörü veya Görsel Sorgu Oluşturucu */}
          <div style={{ height: `${splitPct}%` }} className="min-h-[160px] flex flex-col min-h-0">
            {editorMode === 'visual' && currentTab ? (
              <VisualQueryBuilder
                connectionId={currentTab.connectionId}
                onRunSql={(sql) => {
                  updateSqlText(tabId, sql);
                  void runSqlInTab(tabId, sql);
                }}
                onTransferToEditor={(sql) => {
                  updateSqlText(tabId, sql);
                  setEditorMode('code');
                }}
              />
            ) : (
              <Editor
                height="100%"
                defaultLanguage="sql"
                theme={theme === 'dark' ? 'vs-dark' : 'vs'}
                value={state.sql}
                onChange={(val) => updateSqlText(tabId, val ?? '')}
                onMount={handleMount}
                options={{
                  minimap: { enabled: false },
                  fontSize: 13,
                  fontFamily: 'JetBrains Mono, Fira Code, ui-monospace, monospace',
                  lineNumbers: 'on',
                  scrollBeyondLastLine: false,
                  automaticLayout: true,
                  tabSize: 2,
                  wordWrap: 'on',
                  padding: { top: 10 },
                }}
              />
            )}
          </div>

          {/* Sürüklenebilir Bölme Çubuğu */}
          <div
            onMouseDown={handleStartResize}
            className="h-1.5 shrink-0 bg-border/60 hover:bg-accent cursor-row-resize transition-colors"
          />

          {/* Sonuç Paneli */}
          <div className="flex-1 flex flex-col min-h-0">
            {state.error ? (
              <div className="p-4">
                <div className="rounded-lg border border-danger/30 bg-danger/10 p-3 flex items-start gap-2.5 text-xs text-danger">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <pre className="font-mono whitespace-pre-wrap break-words">{state.error}</pre>
                </div>
              </div>
            ) : state.result ? (
              state.result.columns.length > 0 ? (
                <>
                  <div className="px-3 py-1 border-b border-border bg-surface/60 flex items-center justify-between text-[11px] shrink-0">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setResultView('table')}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-medium ${
                          resultView === 'table'
                            ? 'bg-accent/15 text-accent'
                            : 'text-text-secondary hover:text-text-primary'
                        }`}
                      >
                        <Table2 className="w-3 h-3" />
                        {t('chart.tableView')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setResultView('chart')}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-medium ${
                          resultView === 'chart'
                            ? 'bg-accent/15 text-accent'
                            : 'text-text-secondary hover:text-text-primary'
                        }`}
                      >
                        <BarChart3 className="w-3 h-3" />
                        {t('chart.chartView')}
                      </button>
                    </div>
                    {state.result.truncated && (
                      <span className="text-warning">
                        {t('sqlEditor.truncatedWarning', { count: state.result.rowCount })}
                      </span>
                    )}
                  </div>
                  {resultView === 'chart' ? (
                    <ResultChartView columns={state.result.columns} rows={state.result.rows} />
                  ) : (
                    <DataGrid columns={state.result.columns} rows={state.result.rows} />
                  )}
                </>
              ) : (
                <div className="p-4">
                  <div className="rounded-lg border border-success/30 bg-success/10 p-3 flex items-center gap-2 text-xs text-success">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      {t('sqlEditor.querySuccess')} —{' '}
                      {t('sqlEditor.affectedRows', { count: state.result.affectedRows ?? 0 })}
                    </span>
                  </div>
                </div>
              )
            ) : (
              <div className="flex-1 flex items-center justify-center text-xs text-text-muted">
                {t('sqlEditor.placeholderHint')}
              </div>
            )}
          </div>
        </div>

        {/* Geçmiş & Parçacıklar Sağ Çekmecesi */}
        {drawerOpen && (
          <aside className="w-72 shrink-0 border-l border-border bg-surface flex flex-col min-h-0">
            <div className="p-2 border-b border-border flex items-center gap-1 text-xs">
              <button
                type="button"
                onClick={() => setDrawerTab('history')}
                className={`flex-1 py-1.5 rounded font-medium flex items-center justify-center gap-1.5 ${
                  drawerTab === 'history'
                    ? 'bg-accent/15 text-accent'
                    : 'text-text-secondary hover:bg-elevated'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                {t('sqlEditor.history')}
              </button>
              <button
                type="button"
                onClick={() => setDrawerTab('snippets')}
                className={`flex-1 py-1.5 rounded font-medium flex items-center justify-center gap-1.5 ${
                  drawerTab === 'snippets'
                    ? 'bg-accent/15 text-accent'
                    : 'text-text-secondary hover:bg-elevated'
                }`}
              >
                <Bookmark className="w-3.5 h-3.5" />
                {t('sqlEditor.snippets')}
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-2 text-xs">
              {drawerTab === 'history' ? (
                <>
                  {queryHistory.length > 0 && (
                    <button
                      type="button"
                      onClick={clearQueryHistory}
                      className="w-full py-1 text-[11px] text-text-muted hover:text-danger text-right"
                    >
                      {t('sqlEditor.clearHistory')}
                    </button>
                  )}
                  {queryHistory.length === 0 ? (
                    <p className="py-6 text-center text-text-muted">{t('sqlEditor.noHistory')}</p>
                  ) : (
                    queryHistory.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => updateSqlText(tabId, item.sql)}
                        className="w-full text-left p-2 rounded-lg border border-border bg-canvas/60 hover:border-accent/40 space-y-1"
                      >
                        <div className="flex items-center justify-between text-[10px] text-text-muted">
                          <span className="truncate">{item.connectionName}</span>
                          {item.error ? (
                            <span className="text-danger">{t('common.error')}</span>
                          ) : (
                            <span className="font-mono tabular-nums text-success">
                              {item.executionTimeMs} ms
                            </span>
                          )}
                        </div>
                        <pre className="font-mono text-[11px] text-text-primary line-clamp-3 whitespace-pre-wrap break-all">
                          {item.sql}
                        </pre>
                      </button>
                    ))
                  )}
                </>
              ) : savedSnippets.length === 0 ? (
                <p className="py-6 text-center text-text-muted">{t('sqlEditor.noSnippets')}</p>
              ) : (
                savedSnippets.map((snip) => (
                  <div
                    key={snip.id}
                    className="p-2 rounded-lg border border-border bg-canvas/60 hover:border-accent/40 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => updateSqlText(tabId, snip.sql)}
                        className="font-medium text-text-primary truncate text-left flex-1 hover:text-accent"
                      >
                        {snip.title}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteSnippet(snip.id)}
                        className="p-0.5 text-text-muted hover:text-danger"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                    <pre
                      onClick={() => updateSqlText(tabId, snip.sql)}
                      className="font-mono text-[11px] text-text-secondary line-clamp-3 whitespace-pre-wrap cursor-pointer"
                    >
                      {snip.sql}
                    </pre>
                  </div>
                ))
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Tehlikeli Sorgu Onay Modalı */}
      <Dialog.Root
        open={Boolean(confirmDangerSql)}
        onOpenChange={(open) => {
          if (!open) setConfirmDangerSql(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 bg-black/65 z-50" />
          <Dialog.Content className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-full max-w-md rounded-xl border border-danger/40 bg-surface p-5 shadow-2xl">
            <div className="flex items-center gap-2.5 text-danger pb-3 border-b border-border">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <Dialog.Title className="text-sm font-semibold">
                {t('sqlEditor.dangerConfirmTitle')}
              </Dialog.Title>
            </div>
            <p className="mt-3 text-xs text-text-secondary leading-relaxed">
              {t('sqlEditor.dangerConfirmDesc')}
            </p>
            <pre className="mt-3 max-h-36 overflow-auto rounded-lg border border-border bg-canvas p-2.5 font-mono text-[11px] text-text-primary">
              {confirmDangerSql}
            </pre>
            <div className="mt-4 pt-3 border-t border-border flex justify-end gap-2 text-xs">
              <button
                type="button"
                onClick={() => setConfirmDangerSql(null)}
                className="px-3 py-1.5 rounded-md text-text-secondary hover:bg-elevated"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  const sql = confirmDangerSql;
                  setConfirmDangerSql(null);
                  if (sql) void runSqlInTab(tabId, sql);
                }}
                className="px-3.5 py-1.5 rounded-md bg-danger hover:bg-danger/90 text-white font-semibold"
              >
                {t('sqlEditor.dangerConfirmAction')}
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
};
