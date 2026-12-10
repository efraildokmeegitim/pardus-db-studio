import React from 'react';
import { Table2, X } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';

export const TabBar: React.FC = () => {
  const { tabs, activeTabId, setActiveTab, closeTab } = useAppStore();

  if (tabs.length === 0) {
    return (
      <div className="h-11 border-b border-border bg-surface/60 px-4 flex items-center text-xs text-text-muted">
        Pardus DB Studio
      </div>
    );
  }

  return (
    <div className="h-11 border-b border-border bg-surface flex items-center overflow-x-auto px-1.5 gap-1">
      {tabs.map((tab) => {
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
            <Table2 className="w-3.5 h-3.5 text-accent shrink-0" />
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
      })}
    </div>
  );
};
