import React, { useEffect, useRef } from 'react';
import Editor, { loader, type OnMount } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';
import { format as formatSql } from 'sql-formatter';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Loader2,
  Play,
  Sparkles,
  Square,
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
    updateSqlText,
    runSqlInTab,
    cancelSqlInTab,
  } = useAppStore();

  const state = sqlTabsState[tabId] ?? {
    sql: '',
    isRunning: false,
    activeQueryId: null,
    result: null,
    error: null,
  };

  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);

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

  const executeSelectedOrAll = () => {
    const editor = editorRef.current;
    if (editor) {
      const sel = editor.getSelection();
      if (sel && !sel.isEmpty()) {
        const selectedSql = editor.getModel()?.getValueInRange(sel);
        if (selectedSql?.trim()) {
          void runSqlInTab(tabId, selectedSql);
          return;
        }
      }
    }
    void runSqlInTab(tabId);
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

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-canvas">
      {/* Araç Çubuğu */}
      <div className="h-10 px-3 border-b border-border bg-surface flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2">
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
            onClick={handleFormat}
            disabled={!state.sql.trim()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-border bg-elevated hover:bg-canvas text-text-primary text-xs disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5 text-accent" />
            {t('sqlEditor.format')}
          </button>
        </div>

        <div className="flex items-center gap-3 text-xs text-text-secondary">
          {state.isRunning && (
            <span className="inline-flex items-center gap-1.5 text-accent">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              {t('sqlEditor.running')}
            </span>
          )}
          {state.result && !state.isRunning && (
            <div className="flex items-center gap-3 font-mono tabular-nums text-[11px]">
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
        </div>
      </div>

      {/* Monaco SQL Editörü */}
      <div className="h-[44%] min-h-[160px] border-b border-border">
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
  );
};
