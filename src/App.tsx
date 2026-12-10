import React, { useEffect } from 'react';
import { ShieldAlert } from 'lucide-react';
import { Sidebar } from './components/layout/Sidebar';
import { RibbonMenu } from './components/layout/RibbonMenu';
import { TabBar } from './components/layout/TabBar';
import { StatusBar } from './components/layout/StatusBar';
import { Workspace } from './components/workspace/Workspace';
import { ConnectionModal } from './components/connection/ConnectionModal';
import { CommandPalette } from './components/layout/CommandPalette';
import { GlobalSchemaSearchModal } from './components/layout/GlobalSchemaSearchModal';
import { ToastContainer } from './components/layout/ToastContainer';
import { BackupDumpModal } from './components/workspace/BackupDumpModal';
import { UniversalImportModal } from './components/transfer/UniversalImportModal';
import { useT } from './i18n';
import { useAppStore } from './store/useAppStore';

export const App: React.FC = () => {
  const t = useT();
  const {
    loadConnections,
    connections,
    activeConnectionId,
    activeTabId,
    setCommandPaletteOpen,
    setSchemaSearchOpen,
    openSqlTab,
    toggleSidebar,
    closeTab,
  } = useAppStore();

  useEffect(() => {
    void loadConnections();
  }, [loadConnections]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();

      if (e.shiftKey && key === 'f' && activeConnectionId) {
        e.preventDefault();
        setSchemaSearchOpen(true);
      } else if (key === 'k') {
        e.preventDefault();
        setCommandPaletteOpen(true);
      } else if (key === 'n' && activeConnectionId) {
        e.preventDefault();
        openSqlTab(activeConnectionId);
      } else if (key === 'b') {
        e.preventDefault();
        toggleSidebar();
      } else if (key === 'w' && activeTabId) {
        e.preventDefault();
        closeTab(activeTabId);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeConnectionId,
    activeTabId,
    setCommandPaletteOpen,
    setSchemaSearchOpen,
    openSqlTab,
    toggleSidebar,
    closeTab,
  ]);

  const activeConn = connections.find((c) => c.id === activeConnectionId);
  const isProduction = activeConn?.env === 'production';

  return (
    <div className="h-screen w-screen flex flex-col bg-canvas text-text-primary overflow-hidden">
      {isProduction && (
        <div className="h-6 shrink-0 bg-danger/15 border-b border-danger/35 px-3 flex items-center justify-center gap-2 text-[11px] font-medium text-danger">
          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
          <span>{t('app.productionWarning', { name: activeConn.name })}</span>
        </div>
      )}

      <RibbonMenu />

      <div className="flex-1 flex min-h-0">
        <Sidebar />
        <div className="flex-1 flex flex-col min-w-0">
          <TabBar />
          <Workspace />
        </div>
      </div>

      <StatusBar />
      <ConnectionModal />
      <CommandPalette />
      <GlobalSchemaSearchModal />
      <BackupDumpModal />
      <UniversalImportModal />
      <ToastContainer />
    </div>
  );
};

export default App;
