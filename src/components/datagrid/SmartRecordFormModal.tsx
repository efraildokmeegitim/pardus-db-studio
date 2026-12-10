import React, { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { KeyRound, Link2, Loader2, X } from 'lucide-react';
import { useT } from '../../i18n';
import type { ColumnInfo } from '../../types/database';

interface LookupOption {
  value: string;
  label: string;
}

interface SmartRecordFormModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  connectionId: string;
  schema: string;
  table: string;
  columns: ColumnInfo[];
  initialValues?: Record<string, unknown>;
  onSubmit: (values: Record<string, unknown>) => Promise<void>;
  onClose: () => void;
}

function buildDisplayLabel(row: Record<string, unknown>, pkCol: string): string {
  const pkVal = row[pkCol];
  const entries = Object.entries(row).filter(
    ([k, v]) => k !== pkCol && v !== null && v !== undefined && String(v).trim() !== '',
  );
  const preferred = entries
    .filter(([k]) => /ad|name|baslik|title|eposta|email|kod/i.test(k))
    .slice(0, 2);
  const picked = preferred.length > 0 ? preferred : entries.slice(0, 2);
  const suffix = picked.map(([, v]) => String(v)).join(' · ');
  return suffix ? `#${String(pkVal)} — ${suffix}` : `#${String(pkVal)}`;
}

export const SmartRecordFormModal: React.FC<SmartRecordFormModalProps> = ({
  open,
  mode,
  connectionId,
  schema,
  table,
  columns,
  initialValues,
  onSubmit,
  onClose,
}) => {
  const t = useT();
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [nullFlags, setNullFlags] = useState<Record<string, boolean>>({});
  const [fkOptions, setFkOptions] = useState<Record<string, LookupOption[]>>({});
  const [loadingLookups, setLoadingLookups] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);

    const nextDraft: Record<string, string> = {};
    const nextNulls: Record<string, boolean> = {};
    for (const col of columns) {
      const val = initialValues?.[col.name];
      if (mode === 'edit') {
        if (val === null || val === undefined) {
          nextDraft[col.name] = '';
          nextNulls[col.name] = true;
        } else {
          nextDraft[col.name] = typeof val === 'object' ? JSON.stringify(val) : String(val);
          nextNulls[col.name] = false;
        }
      } else {
        nextDraft[col.name] = '';
        nextNulls[col.name] = false;
      }
    }
    setDraft(nextDraft);
    setNullFlags(nextNulls);

    const fkCols = columns.filter((c) => c.isForeignKey && c.references);
    if (fkCols.length === 0) {
      setFkOptions({});
      return;
    }

    setLoadingLookups(true);
    void Promise.all(
      fkCols.map(async (col) => {
        const ref = col.references!;
        try {
          const res = await window.pardusDb.db.fetchTableRows(
            connectionId,
            ref.targetSchema || schema,
            ref.targetTable,
            { limit: 200, offset: 0 },
          );
          const options: LookupOption[] = res.rows.map((r) => ({
            value: String(r[ref.targetColumn] ?? ''),
            label: buildDisplayLabel(r, ref.targetColumn),
          }));
          return [col.name, options] as const;
        } catch {
          return [col.name, [] as LookupOption[]] as const;
        }
      }),
    )
      .then((pairs) => {
        const map: Record<string, LookupOption[]> = {};
        for (const [k, opts] of pairs) {
          map[k] = opts;
        }
        setFkOptions(map);
      })
      .finally(() => setLoadingLookups(false));
  }, [open, mode, connectionId, schema, columns, initialValues]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const values: Record<string, unknown> = {};
    for (const col of columns) {
      if (mode === 'edit' && col.isPrimaryKey) continue;
      if (mode === 'create' && col.isAutoIncrement && !draft[col.name]?.trim()) continue;

      if (nullFlags[col.name]) {
        values[col.name] = null;
        continue;
      }

      const raw = draft[col.name] ?? '';
      if (raw === '') {
        if (mode === 'create') {
          if (!col.nullable && col.defaultValue === null && !col.isAutoIncrement) {
            setError(t('form.requiredError', { field: col.name }));
            return;
          }
          continue;
        }
        values[col.name] = col.nullable ? null : '';
        continue;
      }

      if (/BOOL/i.test(col.dataType)) {
        values[col.name] = raw === 'true' || raw === '1';
      } else if (/INT|REAL|FLOAT|NUMERIC|DECIMAL|DOUBLE/i.test(col.dataType)) {
        const num = Number(raw);
        values[col.name] = Number.isNaN(num) ? raw : num;
      } else {
        values[col.name] = raw;
      }
    }

    setSubmitting(true);
    try {
      await onSubmit(values);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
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
        <Dialog.Overlay className="fixed inset-0 bg-black/60 backdrop-blur-[1px] z-50" />
        <Dialog.Content className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-full max-w-lg rounded-xl border border-border bg-surface p-5 shadow-2xl">
          <div className="flex items-center justify-between pb-3 border-b border-border">
            <div>
              <Dialog.Title className="text-sm font-semibold text-text-primary">
                {mode === 'create' ? t('form.createTitle') : t('form.editTitle')} — {table}
              </Dialog.Title>
              <p className="text-[11px] text-text-muted mt-0.5">{t('form.subtitle')}</p>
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

          <form onSubmit={handleSubmit} className="mt-3 space-y-3 text-xs">
            {loadingLookups && (
              <div className="flex items-center gap-2 text-[11px] text-accent">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>{t('form.loadingRelations')}</span>
              </div>
            )}

            <div className="max-h-96 overflow-y-auto space-y-3 pr-1">
              {columns.map((col) => {
                const isPkLocked = mode === 'edit' && col.isPrimaryKey;
                const isRequired =
                  mode === 'create' &&
                  !col.nullable &&
                  col.defaultValue === null &&
                  !col.isAutoIncrement;
                const lookupList = fkOptions[col.name];
                const isBool = /BOOL/i.test(col.dataType);
                const isNum = /INT|REAL|FLOAT|NUMERIC|DECIMAL|DOUBLE/i.test(col.dataType);
                const isLongText = /JSON|TEXT/i.test(col.dataType) && /aciklama|not|icerik|detay|json/i.test(col.name);

                return (
                  <div key={col.name} className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-1.5 font-mono font-medium text-text-primary">
                        {col.isPrimaryKey && <KeyRound className="w-3 h-3 text-pk-gold" />}
                        {col.isForeignKey && <Link2 className="w-3 h-3 text-fk-cyan" />}
                        <span>{col.name}</span>
                        {isRequired && <span className="text-danger">*</span>}
                      </label>

                      <div className="flex items-center gap-2">
                        {col.references && (
                          <span className="text-[10px] font-mono text-fk-cyan">
                            → {col.references.targetTable}.{col.references.targetColumn}
                          </span>
                        )}
                        <span className="text-[10px] font-mono text-text-muted">
                          {col.dataType}
                        </span>
                        {col.nullable && !isPkLocked && (
                          <label className="inline-flex items-center gap-1 text-[10px] text-text-muted cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(nullFlags[col.name])}
                              onChange={(e) =>
                                setNullFlags((p) => ({ ...p, [col.name]: e.target.checked }))
                              }
                            />
                            NULL
                          </label>
                        )}
                      </div>
                    </div>

                    {col.isForeignKey && lookupList && lookupList.length > 0 ? (
                      <select
                        disabled={isPkLocked || Boolean(nullFlags[col.name])}
                        value={draft[col.name] ?? ''}
                        onChange={(e) =>
                          setDraft((p) => ({ ...p, [col.name]: e.target.value }))
                        }
                        className="w-full rounded-md border border-fk-cyan/40 bg-canvas px-2.5 py-2 font-mono text-text-primary focus:outline-none focus:border-accent disabled:opacity-50"
                      >
                        <option value="">{t('form.selectRelated')}</option>
                        {lookupList.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    ) : isBool ? (
                      <label className="inline-flex items-center gap-2 py-1 text-text-secondary cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={isPkLocked || Boolean(nullFlags[col.name])}
                          checked={draft[col.name] === 'true' || draft[col.name] === '1'}
                          onChange={(e) =>
                            setDraft((p) => ({
                              ...p,
                              [col.name]: e.target.checked ? 'true' : 'false',
                            }))
                          }
                        />
                        <span className="font-mono">{draft[col.name] === 'true' ? 'TRUE' : 'FALSE'}</span>
                      </label>
                    ) : isLongText ? (
                      <textarea
                        rows={3}
                        disabled={isPkLocked || Boolean(nullFlags[col.name])}
                        value={draft[col.name] ?? ''}
                        onChange={(e) =>
                          setDraft((p) => ({ ...p, [col.name]: e.target.value }))
                        }
                        placeholder={col.defaultValue ?? 'NULL'}
                        className="w-full rounded-md border border-border bg-canvas px-2.5 py-1.5 font-mono text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent disabled:opacity-50"
                      />
                    ) : (
                      <input
                        type={isNum ? 'number' : 'text'}
                        step={isNum ? 'any' : undefined}
                        disabled={isPkLocked || Boolean(nullFlags[col.name])}
                        value={draft[col.name] ?? ''}
                        onChange={(e) =>
                          setDraft((p) => ({ ...p, [col.name]: e.target.value }))
                        }
                        placeholder={
                          col.isAutoIncrement
                            ? 'AUTO_INCREMENT'
                            : col.defaultValue !== null
                              ? `DEFAULT: ${col.defaultValue}`
                              : 'NULL'
                        }
                        className="w-full rounded-md border border-border bg-canvas px-2.5 py-1.5 font-mono text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent disabled:opacity-50"
                      />
                    )}
                  </div>
                );
              })}
            </div>

            {error && (
              <div className="rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-danger">
                {error}
              </div>
            )}

            <div className="pt-3 border-t border-border flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 rounded-md text-text-secondary hover:bg-elevated"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-accent hover:bg-accent-hover text-slate-950 font-semibold disabled:opacity-50"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {t('common.save')}
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
