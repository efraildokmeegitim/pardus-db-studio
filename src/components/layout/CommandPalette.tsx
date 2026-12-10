import React, { useEffect, useMemo, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {
  Bookmark,
  Database,
  FileCode2,
  GitFork,
  Languages,
  LayoutDashboard,
  Moon,
  Plus,
  Search,
  SlidersHorizontal,
  Table2,
} from 'lucide-react';
import { useT } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';
import { generateReadyQueries } from '../../utils/readyQueries';

interface PaletteItem {
  id: string;
  label: string;
  sublabel?: string;
  group: string;
  icon: React.ReactNode;
  onSelect: () => void;
}

export const CommandPalette: React.FC = () => {
  const t = useT();
  const {
    commandPaletteOpen,
    setCommandPaletteOpen,
    activeConnectionId,
    connections,
    tablesBySchema,
    columnsByTable,
    foreignKeysBySchema,
    savedSnippets,
    locale,
    openConnectionModal,
    createAndConnectSample,
    openSqlTab,
    openAndRunSqlTab,
    openDiagramTab,
    openDashboardTab,
    openTableTab,
    connectTo,
    toggleTheme,
    setLocale,
  } = useAppStore();

  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    if (commandPaletteOpen) {
      setQuery('');
      setSelectedIndex(0);
    }
  }, [commandPaletteOpen]);

  const allItems = useMemo<PaletteItem[]>(() => {
    const items: PaletteItem[] = [];

    if (activeConnectionId) {
      items.push(
        {
          id: 'act-new-sql',
          label: t('sqlEditor.newSqlTab'),
          sublabel: 'Ctrl+N',
          group: t('palette.actions'),
          icon: <FileCode2 className="w-4 h-4 text-pk-gold" />,
          onSelect: () => openSqlTab(activeConnectionId),
        },
        {
          id: 'act-visual-sql',
          label: t('vqb.modeVisual'),
          group: t('palette.actions'),
          icon: <SlidersHorizontal className="w-4 h-4 text-accent" />,
          onSelect: () => openSqlTab(activeConnectionId, '', 'visual'),
        },
        {
          id: 'act-diagram',
          label: t('diagram.openDiagram'),
          group: t('palette.actions'),
          icon: <GitFork className="w-4 h-4 text-fk-cyan" />,
          onSelect: () => openDiagramTab(activeConnectionId),
        },
        {
          id: 'act-dashboard',
          label: t('dashboard.tabTitle'),
          group: t('palette.actions'),
          icon: <LayoutDashboard className="w-4 h-4 text-accent" />,
          onSelect: () => openDashboardTab(activeConnectionId),
        },
      );

      for (const [schema, tables] of Object.entries(tablesBySchema)) {
        for (const tbl of tables) {
          items.push({
            id: `tbl-${schema}.${tbl.name}`,
            label: tbl.name,
            sublabel: `${schema} · ${tbl.type}`,
            group: t('sidebar.tables'),
            icon: <Table2 className="w-4 h-4 text-accent" />,
            onSelect: () => {
              void openTableTab(activeConnectionId, schema, tbl.name);
            },
          });
        }
      }
    }

    items.push(
      {
        id: 'act-new-conn',
        label: t('welcome.createConnection'),
        group: t('palette.actions'),
        icon: <Plus className="w-4 h-4 text-accent" />,
        onSelect: () => openConnectionModal(null),
      },
      {
        id: 'act-sample',
        label: t('welcome.launchSample'),
        group: t('palette.actions'),
        icon: <Database className="w-4 h-4 text-accent" />,
        onSelect: () => {
          void createAndConnectSample();
        },
      },
      {
        id: 'act-theme',
        label: t('palette.toggleTheme'),
        group: t('palette.actions'),
        icon: <Moon className="w-4 h-4 text-text-secondary" />,
        onSelect: () => toggleTheme(),
      },
      {
        id: 'act-lang',
        label: t('palette.toggleLanguage'),
        group: t('palette.actions'),
        icon: <Languages className="w-4 h-4 text-text-secondary" />,
        onSelect: () => setLocale(locale === 'tr' ? 'en' : 'tr'),
      },
    );

    for (const conn of connections) {
      items.push({
        id: `conn-${conn.id}`,
        label: conn.name,
        sublabel: conn.driver.toUpperCase(),
        group: t('sidebar.connections'),
        icon: <Database className="w-4 h-4 text-success" />,
        onSelect: () => {
          void connectTo(conn.id);
        },
      });
    }

    if (activeConnectionId) {
      for (const snip of savedSnippets) {
        items.push({
          id: `snip-${snip.id}`,
          label: snip.title,
          sublabel: snip.sql.slice(0, 60),
          group: t('sqlEditor.snippets'),
          icon: <Bookmark className="w-4 h-4 text-pk-gold" />,
          onSelect: () => openSqlTab(activeConnectionId, snip.sql),
        });
      }

      const activeConn = connections.find((c) => c.id === activeConnectionId);
      const allTbls = Object.values(tablesBySchema).flat();
      const allFks = Object.values(foreignKeysBySchema).flat();
      const readyList = generateReadyQueries(
        activeConn?.driver ?? 'sqlite',
        allTbls,
        columnsByTable,
        allFks,
      );
      for (const rq of readyList.slice(0, 12)) {
        items.push({
          id: rq.id,
          label: rq.title,
          sublabel: rq.description,
          group: t('ribbon.readyQueries'),
          icon: <FileCode2 className="w-4 h-4 text-accent" />,
          onSelect: () => {
            void openAndRunSqlTab(activeConnectionId, rq.title, rq.sql);
          },
        });
      }
    }

    return items;
  }, [
    activeConnectionId,
    connections,
    tablesBySchema,
    columnsByTable,
    foreignKeysBySchema,
    savedSnippets,
    locale,
    t,
    openSqlTab,
    openAndRunSqlTab,
    openDiagramTab,
    openDashboardTab,
    openTableTab,
    openConnectionModal,
    createAndConnectSample,
    toggleTheme,
    setLocale,
    connectTo,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allItems.slice(0, 20);
    return allItems
      .filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          (item.sublabel?.toLowerCase().includes(q) ?? false),
      )
      .slice(0, 25);
  }, [allItems, query]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((i) => (filtered.length === 0 ? 0 : (i + 1) % filtered.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((i) =>
        filtered.length === 0 ? 0 : (i - 1 + filtered.length) % filtered.length,
      );
    } else if (e.key === 'Enter' && filtered[selectedIndex]) {
      e.preventDefault();
      filtered[selectedIndex].onSelect();
      setCommandPaletteOpen(false);
    }
  };

  return (
    <Dialog.Root open={commandPaletteOpen} onOpenChange={setCommandPaletteOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/60 backdrop-blur-[1px] z-50" />
        <Dialog.Content
          onKeyDown={handleKeyDown}
          className="fixed left-1/2 top-[16%] -translate-x-1/2 z-50 w-full max-w-xl rounded-xl border border-border bg-surface shadow-2xl overflow-hidden focus:outline-none"
        >
          <div className="flex items-center gap-2.5 px-3.5 py-3 border-b border-border">
            <Search className="w-4 h-4 text-accent shrink-0" />
            <input
              autoFocus
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setSelectedIndex(0);
              }}
              placeholder={t('palette.placeholder')}
              className="flex-1 bg-transparent text-sm text-text-primary placeholder:text-text-muted focus:outline-none"
            />
            <kbd className="px-1.5 py-0.5 rounded bg-canvas border border-border text-[10px] font-mono text-text-muted">
              ESC
            </kbd>
          </div>

          <div className="max-h-80 overflow-y-auto p-1.5">
            {filtered.length === 0 ? (
              <p className="py-8 text-center text-xs text-text-muted">{t('palette.noResults')}</p>
            ) : (
              filtered.map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => {
                    item.onSelect();
                    setCommandPaletteOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg text-left text-xs transition-colors ${
                    idx === selectedIndex
                      ? 'bg-accent/15 text-text-primary'
                      : 'text-text-secondary hover:bg-elevated/60'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {item.icon}
                    <div className="min-w-0">
                      <div className="font-medium text-text-primary truncate">{item.label}</div>
                      {item.sublabel && (
                        <div className="text-[11px] font-mono text-text-muted truncate">
                          {item.sublabel}
                        </div>
                      )}
                    </div>
                  </div>
                  <span className="text-[10px] uppercase tracking-wider text-text-muted shrink-0">
                    {item.group}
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
