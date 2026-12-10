import React from 'react';
import { Languages, Loader2, Moon, Sun } from 'lucide-react';
import { useT } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';

export const StatusBar: React.FC = () => {
  const t = useT();
  const {
    theme,
    toggleTheme,
    locale,
    setLocale,
    connections,
    activeConnectionId,
    connectionStates,
    backgroundTaskCount,
  } = useAppStore();

  const activeConn = connections.find((c) => c.id === activeConnectionId);
  const activeState = activeConnectionId ? connectionStates[activeConnectionId] : undefined;

  return (
    <footer className="h-7 shrink-0 border-t border-border bg-surface px-3 flex items-center justify-between text-[11px] text-text-secondary select-none">
      <div className="flex items-center gap-3 min-w-0">
        <span className="flex items-center gap-1.5">
          <span
            className={`w-2 h-2 rounded-full ${
              activeState?.status === 'connected'
                ? 'bg-success'
                : activeState?.status === 'connecting'
                  ? 'bg-warning animate-pulse'
                  : 'bg-text-muted'
            }`}
          />
          <span className="truncate font-medium text-text-primary">
            {activeConn ? activeConn.name : t('statusBar.disconnected')}
          </span>
        </span>

        {activeState?.serverVersion && (
          <span className="text-text-muted font-mono truncate hidden sm:inline">
            {activeState.serverVersion}
          </span>
        )}

        {backgroundTaskCount > 0 && (
          <span className="inline-flex items-center gap-1 text-accent">
            <Loader2 className="w-3 h-3 animate-spin" />
            <span>{t('statusBar.tasksRunning', { count: backgroundTaskCount })}</span>
          </span>
        )}
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setLocale(locale === 'tr' ? 'en' : 'tr')}
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-elevated text-text-secondary hover:text-text-primary"
        >
          <Languages className="w-3 h-3" />
          <span className="font-mono uppercase">{locale}</span>
        </button>

        <button
          type="button"
          onClick={toggleTheme}
          title={theme === 'dark' ? t('statusBar.themeDark') : t('statusBar.themeLight')}
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-elevated text-text-secondary hover:text-text-primary"
        >
          {theme === 'dark' ? <Moon className="w-3 h-3" /> : <Sun className="w-3 h-3" />}
          <span>{theme === 'dark' ? 'Koyu' : 'Açık'}</span>
        </button>
      </div>
    </footer>
  );
};
