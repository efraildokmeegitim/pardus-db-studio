import React, { useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { AlertCircle, Check, Copy, Download, Loader2, Play, X } from 'lucide-react';
import { useT } from '../../i18n';

interface DdlPreviewModalProps {
  open: boolean;
  sql: string;
  statements: string[];
  onClose: () => void;
  onApply: (executableStatements: string[]) => Promise<void>;
}

export const DdlPreviewModal: React.FC<DdlPreviewModalProps> = ({
  open,
  sql,
  statements,
  onClose,
  onApply,
}) => {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const executableStatements = statements.filter((s) => !s.trim().startsWith('--'));

  const handleCopy = async () => {
    await navigator.clipboard.writeText(sql);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = () => {
    const blob = new Blob([sql], { type: 'text/sql;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'pardus_schema_diff.sql';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleApply = async () => {
    if (executableStatements.length === 0) return;
    setApplying(true);
    setError(null);
    try {
      await onApply(executableStatements);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setApplying(false);
    }
  };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/60 z-40" />
        <Dialog.Content className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-full max-w-2xl rounded-xl border border-border bg-surface p-5 shadow-2xl">
          <div className="flex items-center justify-between pb-3 border-b border-border">
            <Dialog.Title className="text-sm font-semibold text-text-primary">
              {t('diagram.ddlPreviewTitle')}
            </Dialog.Title>
            <Dialog.Close asChild>
              <button
                type="button"
                className="p-1 rounded text-text-muted hover:text-text-primary hover:bg-elevated"
              >
                <X className="w-4 h-4" />
              </button>
            </Dialog.Close>
          </div>

          <div className="mt-4 space-y-3">
            {sql.trim() ? (
              <pre className="max-h-80 overflow-auto rounded-lg border border-border bg-canvas p-3.5 font-mono text-xs text-text-primary whitespace-pre-wrap">
                {sql}
              </pre>
            ) : (
              <p className="text-xs text-text-muted py-6 text-center">{t('diagram.noPendingDdl')}</p>
            )}

            {error && (
              <div className="rounded-lg border border-danger/30 bg-danger/10 p-3 flex items-start gap-2 text-xs text-danger">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="font-mono break-words">{error}</span>
              </div>
            )}
          </div>

          <div className="mt-5 pt-3 border-t border-border flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!sql.trim()}
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-border bg-elevated hover:bg-canvas text-text-primary disabled:opacity-40"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? t('diagram.copied') : t('diagram.copySql')}
              </button>
              <button
                type="button"
                disabled={!sql.trim()}
                onClick={handleDownload}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-border bg-elevated hover:bg-canvas text-text-primary disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5" />
                {t('diagram.exportSql')}
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 rounded-md text-text-secondary hover:bg-elevated"
              >
                {t('common.close')}
              </button>
              <button
                type="button"
                disabled={executableStatements.length === 0 || applying}
                onClick={handleApply}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-accent hover:bg-accent-hover text-slate-950 font-semibold disabled:opacity-40"
              >
                {applying ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Play className="w-3.5 h-3.5 fill-current" />
                )}
                {t('diagram.applyToDb')}
              </button>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
