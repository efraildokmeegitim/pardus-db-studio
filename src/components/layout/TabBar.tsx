import React from 'react';
import { FileCode2, GitFork, Plus, Table2, X } from 'lucide-react';
import { useT } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';

export const TabBar: React.FC = () => {
  const t = useT();
  const {
    tabs,
    activeTabId,
    activeConnectionId,
    setActiveTab,
    closeTab,
    openSqlTab,
    openDiagramTab,
  } = useAppStore();

  return (
    <div className="h-11 border-b border-border bg-surface flex items-center justify-between px-2 gap-2 shrink-0">
      <div className="flex items-center overflow-x-auto gap-1 min-w-0">
        {tabs.length === 0 ? (
          <span className="px-2 text-xs text-text-muted">Pardus DB Studio</span>
        ) : (
          tabs.map((tab) => {
            const active = tab.id === activeTabId;
            return (
              <div
                key={tab.id}
                className={`group flex items-center gap-2 h-8 px-3 rounded-md text-xs border transition-colors cursor-pointer shrink-0 ${
                  active
                    ? 'bg-canvas border-border text-text-primary font-medium'
                    : 'bg-transparent border-transparent text-text-secondary hover:bg-elevated/60 hover:text-text-primary'
                }`}
                onClick={() => setActiveTab(tab.id)}
              >
                {tab.type === 'sql' ? (
                  <FileCode2 className="w-3.5 h-3.5 text-pk-gold shrink-0" />
                ) : tab.type === 'diagram' ? (
                  <GitFork className="w-3.5 h-3.5 text-fk-cyan shrink-0" />
                ) : (
                  <Table2 className="w-3.5 h-3.5 text-accent shrink-0" />
                )}
                <span className="truncate max-w-[160px]">{tab.title}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    closeTab(tab.id);
                  }}
                  className="p-0.5 rounded text-text-muted hover:text-text-primary hover:bg-elevated"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            );
          })
        )}
      </div>

      {activeConnectionId && (
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => openDiagramTab(activeConnectionId)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-border bg-elevated hover:bg-canvas text-xs font-medium text-text-primary shrink-0"
          >
            <GitFork className="w-3.5 h-3.5 text-fk-cyan" />
            {t('diagram.openDiagram')}
          </button>
          <button
            type="button"
            onClick={() => openSqlTab(activeConnectionId)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-border bg-elevated hover:bg-canvas text-xs font-medium text-text-primary shrink-0"
          >
            <Plus className="w-3.5 h-3.5 text-accent" />
            {t('sqlEditor.newSqlTab')}
          </button>
        </div>
      )}
    </div>
  );
};
