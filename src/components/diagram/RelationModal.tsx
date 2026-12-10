import React, { useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { ArrowRight, GitFork, X } from 'lucide-react';
import { useT } from '../../i18n';
import type { ReferentialAction, RelationType } from './types';

interface RelationModalProps {
  open: boolean;
  sourceTable: string;
  sourceColumn: string;
  targetTable: string;
  targetColumn: string;
  onConfirm: (config: {
    relationType: RelationType;
    onDelete: ReferentialAction;
    onUpdate: ReferentialAction;
  }) => void;
  onCancel: () => void;
}

const ACTIONS: ReferentialAction[] = ['CASCADE', 'SET NULL', 'RESTRICT', 'NO ACTION'];

export const RelationModal: React.FC<RelationModalProps> = ({
  open,
  sourceTable,
  sourceColumn,
  targetTable,
  targetColumn,
  onConfirm,
  onCancel,
}) => {
  const t = useT();
  const [relationType, setRelationType] = useState<RelationType>('1:N');
  const [onDelete, setOnDelete] = useState<ReferentialAction>('CASCADE');
  const [onUpdate, setOnUpdate] = useState<ReferentialAction>('CASCADE');

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen) onCancel();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/60 z-40" />
        <Dialog.Content className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-full max-w-md rounded-xl border border-border bg-surface p-5 shadow-2xl">
          <div className="flex items-center justify-between pb-3 border-b border-border">
            <div className="flex items-center gap-2">
              <GitFork className="w-4 h-4 text-accent" />
              <Dialog.Title className="text-sm font-semibold text-text-primary">
                {t('diagram.relationModalTitle')}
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

          <div className="mt-4 space-y-4 text-xs">
            {/* Kaynak -> Hedef Özeti */}
            <div className="rounded-lg border border-border bg-canvas px-3 py-2.5 flex items-center justify-between gap-2 font-mono">
              <span className="text-text-primary truncate">
                {sourceTable}.{sourceColumn}
              </span>
              <ArrowRight className="w-4 h-4 text-accent shrink-0" />
              <span className="text-fk-cyan truncate">
                {targetTable}.{targetColumn}
              </span>
            </div>

            {/* İlişki Türü */}
            <div>
              <label className="block mb-1.5 font-medium text-text-secondary">
                {t('diagram.relationType')}
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(['1:N', '1:1', 'N:M'] as RelationType[]).map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setRelationType(type)}
                    className={`py-2 rounded-md border font-mono font-semibold transition-colors ${
                      relationType === type
                        ? 'bg-accent/15 border-accent text-accent'
                        : 'bg-canvas border-border text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    {type}
                  </button>
                ))}
              </div>
              {relationType === 'N:M' && (
                <p className="mt-1.5 text-[11px] text-accent">
                  {t('diagram.nmJunctionHint', {
                    junction: `${sourceTable}_${targetTable}`,
                  })}
                </p>
              )}
            </div>

            {/* Referans Kuralları */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block mb-1 font-medium text-text-secondary">ON DELETE</label>
                <select
                  value={onDelete}
                  onChange={(e) => setOnDelete(e.target.value as ReferentialAction)}
                  className="w-full rounded-md border border-border bg-canvas px-2.5 py-2 font-mono text-text-primary focus:outline-none focus:border-accent"
                >
                  {ACTIONS.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block mb-1 font-medium text-text-secondary">ON UPDATE</label>
                <select
                  value={onUpdate}
                  onChange={(e) => setOnUpdate(e.target.value as ReferentialAction)}
                  className="w-full rounded-md border border-border bg-canvas px-2.5 py-2 font-mono text-text-primary focus:outline-none focus:border-accent"
                >
                  {ACTIONS.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="mt-5 pt-3 border-t border-border flex justify-end gap-2 text-xs">
            <button
              type="button"
              onClick={onCancel}
              className="px-3 py-1.5 rounded-md text-text-secondary hover:bg-elevated"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              onClick={() => onConfirm({ relationType, onDelete, onUpdate })}
              className="px-3.5 py-1.5 rounded-md bg-accent hover:bg-accent-hover text-slate-950 font-semibold"
            >
              {t('diagram.createRelation')}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
