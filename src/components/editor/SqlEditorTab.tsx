import React, { useEffect, useRef, useState } from 'react';
import Editor, { loader, type OnMount } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';
import { format as formatSql } from 'sql-formatter';
import {
  Activity,
  AlertCircle,
  Bookmark,
  BookmarkPlus,
  CheckCircle2,
  Clock,
  Download,
  History,
  Loader2,
  Play,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import { useT } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';
import { downloadBlob, exportToCsv, exportToJson } from '../../utils/exportData';
import { DataGrid } from '../datagrid/DataGrid';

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
    void runSqlInTab(tabId, getSelectedOrAllSql());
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
          {/* Monaco SQL Editörü */}
          <div style={{ height: `${splitPct}%` }} className="min-h-[120px]">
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
                  {state.result.truncated && (
                    <div className="px-3 py-1.5 bg-warning/10 border-b border-warning/30 text-[11px] text-warning">
                      {t('sqlEditor.truncatedWarning', { count: state.result.rowCount })}
                    </div>
                  )}
                  <DataGrid columns={state.result.columns} rows={state.result.rows} />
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
    </div>
  );
};
