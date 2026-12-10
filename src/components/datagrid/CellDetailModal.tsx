import React, { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Braces, Check, Copy, X } from 'lucide-react';
import { useT } from '../../i18n';

interface CellDetailModalProps {
  open: boolean;
  columnName: string;
  value: unknown;
  editable: boolean;
  onSave?: (newValue: unknown) => Promise<void>;
  onClose: () => void;
}

function toPrettyText(val: unknown): { text: string; isJson: boolean } {
  if (val === null || val === undefined) return { text: 'NULL', isJson: false };
  if (typeof val === 'object') {
    return { text: JSON.stringify(val, null, 2), isJson: true };
  }
  const str = String(val);
  if ((str.startsWith('{') && str.endsWith('}')) || (str.startsWith('[') && str.endsWith(']'))) {
    try {
      const parsed = JSON.parse(str);
      return { text: JSON.stringify(parsed, null, 2), isJson: true };
    } catch {
      return { text: str, isJson: false };
    }
  }
  return { text: str, isJson: false };
}

export const CellDetailModal: React.FC<CellDetailModalProps> = ({
  open,
  columnName,
  value,
  editable,
  onSave,
  onClose,
}) => {
  const t = useT();
  const [draft, setDraft] = useState('');
  const [isJson, setIsJson] = useState(false);
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const pretty = toPrettyText(value);
    setDraft(pretty.text);
    setIsJson(pretty.isJson);
    setCopied(false);
  }, [open, value]);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(draft);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const handleSave = async () => {
    if (!onSave) return;
    setSaving(true);
    try {
      await onSave(draft === 'NULL' ? null : draft);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/60 z-50" />
        <Dialog.Content className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-full max-w-xl rounded-xl border border-border bg-surface p-5 shadow-2xl">
          <div className="flex items-center justify-between pb-3 border-b border-border">
            <div className="flex items-center gap-2">
              <Braces className="w-4 h-4 text-accent" />
              <Dialog.Title className="text-sm font-semibold font-mono text-text-primary">
                {columnName}
              </Dialog.Title>
              {isJson && (
                <span className="px-1.5 py-0.5 rounded bg-fk-cyan/15 text-fk-cyan text-[10px] font-mono">
                  JSON
                </span>
              )}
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

          <div className="mt-3">
            <textarea
              value={draft}
              readOnly={!editable}
              onChange={(e) => setDraft(e.target.value)}
              rows={12}
              className="w-full rounded-lg border border-border bg-canvas p-3 font-mono text-xs text-text-primary focus:outline-none focus:border-accent"
            />
          </div>

          <div className="mt-4 pt-3 border-t border-border flex items-center justify-between text-xs">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-border bg-elevated hover:bg-canvas text-text-primary"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? t('diagram.copied') : t('tableView.copyCell')}
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 rounded-md text-text-secondary hover:bg-elevated"
              >
                {t('common.close')}
              </button>
              {editable && onSave && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave()}
                  className="px-3.5 py-1.5 rounded-md bg-accent hover:bg-accent-hover text-slate-950 font-semibold disabled:opacity-50"
                >
                  {t('common.save')}
                </button>
              )}
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
