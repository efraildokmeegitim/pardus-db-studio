import React, { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  FileCode2,
  GitFork,
  HardDriveDownload,
  Languages,
  LayoutDashboard,
  Moon,
  PanelLeft,
  Play,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Unplug,
  Wand2,
} from 'lucide-react';
import { useT } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';

type RibbonTabId = 'home' | 'query' | 'design' | 'data' | 'view';

interface RibbonBtnProps {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  accent?: boolean;
}

const RibbonBtn: React.FC<RibbonBtnProps> = ({ icon, label, onClick, disabled, accent }) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    className={`flex flex-col items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg min-w-[66px] max-w-[92px] text-[11px] transition-colors disabled:opacity-40 disabled:pointer-events-none ${
      accent
        ? 'bg-accent/15 hover:bg-accent/25 text-accent border border-accent/30 font-medium'
        : 'hover:bg-elevated text-text-secondary hover:text-text-primary border border-transparent'
    }`}
  >
    {icon}
    <span className="truncate w-full text-center leading-tight">{label}</span>
  </button>
);

const RibbonDivider: React.FC = () => <div className="h-9 w-px bg-border mx-1 shrink-0" />;

export const RibbonMenu: React.FC = () => {
  const t = useT();
  const {
    theme,
    locale,
    ribbonCollapsed,
    activeConnectionId,
    tabs,
    activeTabId,
    toggleTheme,
    setLocale,
    toggleSidebar,
    toggleRibbon,
    setCommandPaletteOpen,
    setBackupModalOpen,
    setUniversalImportOpen,
    setSchemaSearchOpen,
    openConnectionModal,
    createAndConnectSample,
    disconnectFrom,
    openDashboardTab,
    openSqlTab,
    openDiagramTab,
    runSqlInTab,
  } = useAppStore();

  const [activeRibbonTab, setActiveRibbonTab] = useState<RibbonTabId>('home');
  const activeWorkspaceTab = tabs.find((tb) => tb.id === activeTabId);

  useEffect(() => {
    if (!activeWorkspaceTab) return;
    if (activeWorkspaceTab.type === 'sql') setActiveRibbonTab('query');
    else if (activeWorkspaceTab.type === 'diagram') setActiveRibbonTab('design');
    else if (activeWorkspaceTab.type === 'table') setActiveRibbonTab('data');
    else if (activeWorkspaceTab.type === 'dashboard') setActiveRibbonTab('home');
  }, [activeWorkspaceTab]);

  const ribbonTabs: Array<{ id: RibbonTabId; label: string }> = [
    { id: 'home', label: t('ribbon.home') },
    { id: 'query', label: t('ribbon.query') },
    { id: 'design', label: t('ribbon.design') },
    { id: 'data', label: t('ribbon.data') },
    { id: 'view', label: t('ribbon.view') },
  ];

  return (
    <header className="shrink-0 border-b border-border bg-surface select-none">
      {/* Üst Sekme Şeridi */}
      <div className="h-8 px-2.5 flex items-center justify-between border-b border-border/70 bg-canvas/50">
        <div className="flex items-center gap-1">
          <div className="flex items-center gap-1.5 pr-3 mr-1 border-r border-border">
            <img
              src="./icon.png"
              alt="Pardus DB Studio"
              className="w-4 h-4 rounded-[4px] shrink-0"
            />
            <span className="text-xs font-bold tracking-tight text-text-primary">
              Pardus DB Studio
            </span>
          </div>

          {ribbonTabs.map((rt) => {
            const isActive = activeRibbonTab === rt.id && !ribbonCollapsed;
            return (
              <button
                key={rt.id}
                type="button"
                onClick={() => {
                  if (ribbonCollapsed) toggleRibbon();
                  setActiveRibbonTab(rt.id);
                }}
                onDoubleClick={toggleRibbon}
                className={`px-3 py-1 rounded-t-md text-xs font-medium transition-colors ${
                  isActive
                    ? 'bg-surface text-accent border-b-2 border-accent'
                    : 'text-text-secondary hover:text-text-primary hover:bg-elevated/60'
                }`}
              >
                {rt.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCommandPaletteOpen(true)}
            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded border border-border bg-surface hover:bg-elevated text-[11px] text-text-secondary hover:text-text-primary"
          >
            <Search className="w-3 h-3 text-accent" />
            <span className="hidden sm:inline">{t('palette.trigger')}</span>
            <kbd className="font-mono text-[10px] text-text-muted">Ctrl+K</kbd>
          </button>

          <button
            type="button"
            onClick={toggleRibbon}
            title={ribbonCollapsed ? t('ribbon.expand') : t('ribbon.collapse')}
            className="p-1 rounded text-text-secondary hover:text-text-primary hover:bg-elevated"
          >
            {ribbonCollapsed ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronUp className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Komut Şeridi */}
      {!ribbonCollapsed && (
        <div className="h-[58px] px-2.5 flex items-center gap-1 overflow-x-auto bg-surface">
          {activeRibbonTab === 'home' && (
            <>
              <RibbonBtn
                accent
                icon={<Plus className="w-4 h-4" />}
                label={t('sidebar.newConnection')}
                onClick={() => openConnectionModal(null)}
              />
              <RibbonBtn
                icon={<Sparkles className="w-4 h-4 text-accent" />}
                label={t('ribbon.sampleDb')}
                onClick={() => void createAndConnectSample()}
              />
              <RibbonBtn
                disabled={!activeConnectionId}
                icon={<Unplug className="w-4 h-4 text-warning" />}
                label={t('common.disconnect')}
                onClick={() => activeConnectionId && void disconnectFrom(activeConnectionId)}
              />
              <RibbonDivider />
              <RibbonBtn
                disabled={!activeConnectionId}
                icon={<LayoutDashboard className="w-4 h-4 text-success" />}
                label={t('dashboard.tabTitle')}
                onClick={() => activeConnectionId && openDashboardTab(activeConnectionId)}
              />
              <RibbonBtn
                disabled={!activeConnectionId}
                icon={<FileCode2 className="w-4 h-4 text-pk-gold" />}
                label={t('sqlEditor.newSqlTab')}
                onClick={() => activeConnectionId && openSqlTab(activeConnectionId)}
              />
              <RibbonBtn
                disabled={!activeConnectionId}
                icon={<GitFork className="w-4 h-4 text-fk-cyan" />}
                label={t('diagram.openDiagram')}
                onClick={() => activeConnectionId && openDiagramTab(activeConnectionId)}
              />
              <RibbonDivider />
              <RibbonBtn
                disabled={!activeConnectionId}
                icon={<ArrowLeftRight className="w-4 h-4 text-pk-gold" />}
                label={t('transfer.ribbonImport')}
                onClick={() => setUniversalImportOpen(true)}
              />
              <RibbonBtn
                disabled={!activeConnectionId}
                icon={<HardDriveDownload className="w-4 h-4 text-accent" />}
                label={t('backup.ribbonLabel')}
                onClick={() => setBackupModalOpen(true)}
              />
              <RibbonBtn
                disabled={!activeConnectionId}
                icon={<Search className="w-4 h-4 text-fk-cyan" />}
                label={t('schemaSearch.ribbonLabel')}
                onClick={() => setSchemaSearchOpen(true)}
              />
            </>
          )}

          {activeRibbonTab === 'query' && (
            <>
              <RibbonBtn
                accent
                disabled={!activeConnectionId}
                icon={<FileCode2 className="w-4 h-4" />}
                label={t('sqlEditor.newSqlTab')}
                onClick={() => activeConnectionId && openSqlTab(activeConnectionId)}
              />
              <RibbonBtn
                disabled={!activeConnectionId}
                icon={<SlidersHorizontal className="w-4 h-4 text-pk-gold" />}
                label={t('vqb.modeVisual')}
                onClick={() => activeConnectionId && openSqlTab(activeConnectionId, '', 'visual')}
              />
              <RibbonDivider />
              <RibbonBtn
                disabled={!activeWorkspaceTab || activeWorkspaceTab.type !== 'sql'}
                icon={<Play className="w-4 h-4 text-success" />}
                label={t('sqlEditor.run')}
                onClick={() => activeWorkspaceTab && void runSqlInTab(activeWorkspaceTab.id)}
              />
              <RibbonBtn
                disabled={!activeConnectionId}
                icon={<Wand2 className="w-4 h-4 text-accent" />}
                label={t('ribbon.readyQueries')}
                onClick={() => activeConnectionId && openDashboardTab(activeConnectionId)}
              />
            </>
          )}

          {activeRibbonTab === 'design' && (
            <>
              <RibbonBtn
                accent
                disabled={!activeConnectionId}
                icon={<GitFork className="w-4 h-4" />}
                label={t('diagram.openDiagram')}
                onClick={() => activeConnectionId && openDiagramTab(activeConnectionId)}
              />
              <RibbonBtn
                disabled={!activeConnectionId}
                icon={<LayoutDashboard className="w-4 h-4 text-success" />}
                label={t('advisor.healthTitle')}
                onClick={() => activeConnectionId && openDashboardTab(activeConnectionId)}
              />
            </>
          )}

          {activeRibbonTab === 'data' && (
            <>
              <RibbonBtn
                accent
                disabled={!activeConnectionId}
                icon={<ArrowLeftRight className="w-4 h-4" />}
                label={t('transfer.ribbonImport')}
                onClick={() => setUniversalImportOpen(true)}
              />
              <RibbonBtn
                disabled={!activeConnectionId}
                icon={<HardDriveDownload className="w-4 h-4 text-accent" />}
                label={t('backup.ribbonLabel')}
                onClick={() => setBackupModalOpen(true)}
              />
              <RibbonDivider />
              <RibbonBtn
                disabled={!activeConnectionId}
                icon={<LayoutDashboard className="w-4 h-4 text-accent" />}
                label={t('dashboard.tabTitle')}
                onClick={() => activeConnectionId && openDashboardTab(activeConnectionId)}
              />
              <RibbonBtn
                disabled={!activeConnectionId}
                icon={<SlidersHorizontal className="w-4 h-4 text-fk-cyan" />}
                label={t('vqb.modeVisual')}
                onClick={() => activeConnectionId && openSqlTab(activeConnectionId, '', 'visual')}
              />
            </>
          )}

          {activeRibbonTab === 'view' && (
            <>
              <RibbonBtn
                icon={<PanelLeft className="w-4 h-4 text-accent" />}
                label={t('ribbon.toggleSidebar')}
                onClick={toggleSidebar}
              />
              <RibbonBtn
                icon={
                  theme === 'dark' ? (
                    <Sun className="w-4 h-4 text-pk-gold" />
                  ) : (
                    <Moon className="w-4 h-4 text-fk-cyan" />
                  )
                }
                label={theme === 'dark' ? t('statusBar.themeLight') : t('statusBar.themeDark')}
                onClick={toggleTheme}
              />
              <RibbonBtn
                icon={<Languages className="w-4 h-4 text-success" />}
                label={locale === 'tr' ? 'English (EN)' : 'Türkçe (TR)'}
                onClick={() => setLocale(locale === 'tr' ? 'en' : 'tr')}
              />
              <RibbonDivider />
              <RibbonBtn
                icon={<Search className="w-4 h-4 text-text-primary" />}
                label={t('palette.trigger')}
                onClick={() => setCommandPaletteOpen(true)}
              />
            </>
          )}
        </div>
      )}
    </header>
  );
};
