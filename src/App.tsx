import React, { useEffect } from 'react';
import { Sidebar } from './components/layout/Sidebar';
import { TabBar } from './components/layout/TabBar';
import { StatusBar } from './components/layout/StatusBar';
import { Workspace } from './components/workspace/Workspace';
import { ConnectionModal } from './components/connection/ConnectionModal';
import { useAppStore } from './store/useAppStore';

export const App: React.FC = () => {
  const loadConnections = useAppStore((s) => s.loadConnections);

  useEffect(() => {
    void loadConnections();
  }, [loadConnections]);

  return (
    <div className="h-screen w-screen flex flex-col bg-canvas text-text-primary overflow-hidden">
      <div className="flex-1 flex min-h-0">
        <Sidebar />
        <div className="flex-1 flex flex-col min-w-0">
          <TabBar />
          <Workspace />
        </div>
      </div>
      <StatusBar />
      <ConnectionModal />
    </div>
  );
};

export default App;
