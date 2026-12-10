import React, { useMemo, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { KeyRound, Link2, Search, Table2, X } from 'lucide-react';
import { useT } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';

interface SearchHit {
  id: string;
  kind: 'table' | 'column' | 'fk';
  schema: string;
  table: string;
  title: string;
  detail: string;
}

export const GlobalSchemaSearchModal: React.FC = () => {
  const t = useT();
  const {
    schemaSearchOpen,
    setSchemaSearchOpen,
    activeConnectionId,
    tablesBySchema,
    columnsByTable,
    foreignKeysBySchema,
    openTableTab,
  } = useAppStore();

  const [query, setQuery] = useState('');

  const hits = useMemo<SearchHit[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q || !activeConnectionId) return [];

    const out: SearchHit[] = [];

    for (const [schema, tables] of Object.entries(tablesBySchema)) {
      for (const tbl of tables) {
        if (tbl.name.toLowerCase().includes(q)) {
          out.push({
            id: `t-${schema}.${tbl.name}`,
            kind: 'table',
            schema,
            table: tbl.name,
            title: tbl.name,
            detail: `${schema} · ${tbl.type.toUpperCase()}`,
          });
        }
        const cols = columnsByTable[`${schema}.${tbl.name}`] ?? [];
        for (const col of cols) {
          if (
            col.name.toLowerCase().includes(q) ||
            col.dataType.toLowerCase().includes(q)
          ) {
            out.push({
              id: `c-${schema}.${tbl.name}.${col.name}`,
              kind: 'column',
              schema,
              table: tbl.name,
              title: `${tbl.name}.${col.name}`,
              detail: `${col.dataType}${col.isPrimaryKey ? ' · PK' : ''}${col.isForeignKey ? ' · FK' : ''}`,
            });
          }
        }
      }
    }

    for (const fks of Object.values(foreignKeysBySchema)) {
      for (const fk of fks) {
        if (
          fk.name.toLowerCase().includes(q) ||
          fk.sourceTable.toLowerCase().includes(q) ||
          fk.targetTable.toLowerCase().includes(q)
        ) {
          out.push({
            id: `fk-${fk.name}-${fk.sourceColumn}`,
            kind: 'fk',
            schema: fk.sourceSchema,
            table: fk.sourceTable,
            title: `${fk.sourceTable}.${fk.sourceColumn} → ${fk.targetTable}.${fk.targetColumn}`,
            detail: `FK · ON DELETE ${fk.onDelete}`,
          });
        }
      }
    }

    return out.slice(0, 40);
  }, [query, activeConnectionId, tablesBySchema, columnsByTable, foreignKeysBySchema]);

  return (
    <Dialog.Root open={schemaSearchOpen} onOpenChange={setSchemaSearchOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/60 backdrop-blur-[1px] z-50" />
        <Dialog.Content className="fixed left-1/2 top-[15%] -translate-x-1/2 z-50 w-full max-w-xl rounded-xl border border-border bg-surface shadow-2xl overflow-hidden">
          <div className="flex items-center gap-2.5 px-3.5 py-3 border-b border-border">
            <Search className="w-4 h-4 text-accent shrink-0" />
            <input
              autoFocus
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('schemaSearch.placeholder')}
              className="flex-1 bg-transparent text-sm text-text-primary placeholder:text-text-muted focus:outline-none"
            />
            <Dialog.Close asChild>
              <button
                type="button"
                className="p-1 rounded text-text-muted hover:text-text-primary hover:bg-elevated"
              >
                <X className="w-4 h-4" />
              </button>
            </Dialog.Close>
          </div>

          <div className="max-h-80 overflow-y-auto p-1.5 text-xs">
            {!query.trim() ? (
              <p className="py-8 text-center text-text-muted">{t('schemaSearch.hint')}</p>
            ) : hits.length === 0 ? (
              <p className="py-8 text-center text-text-muted">{t('palette.noResults')}</p>
            ) : (
              hits.map((hit) => (
                <button
                  key={hit.id}
                  type="button"
                  onClick={() => {
                    if (activeConnectionId) {
                      void openTableTab(activeConnectionId, hit.schema, hit.table);
                    }
                    setSchemaSearchOpen(false);
                  }}
                  className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg hover:bg-elevated/70 text-left"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {hit.kind === 'table' ? (
                      <Table2 className="w-4 h-4 text-accent shrink-0" />
                    ) : hit.kind === 'fk' ? (
                      <Link2 className="w-4 h-4 text-fk-cyan shrink-0" />
                    ) : (
                      <KeyRound className="w-4 h-4 text-pk-gold shrink-0" />
                    )}
                    <span className="font-mono text-text-primary truncate">{hit.title}</span>
                  </div>
                  <span className="font-mono text-[10px] text-text-muted shrink-0">
                    {hit.detail}
                  </span>
                </button>
              ))
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
