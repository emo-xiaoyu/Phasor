import type { AgentId } from '@phasor/protocol';
import {
  Bot,
  FileCode2,
  Gauge,
  GitBranch,
  GitFork,
  Globe,
  Kanban,
  Languages,
  MessageSquare,
  Network,
  PanelRightClose,
  PanelRightOpen,
  Power,
  Radio,
  Settings,
  ShieldAlert,
  Terminal
} from 'lucide-react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { connectWs } from './api';
import { applePanelSpring, viewTransitionVariants } from './lib/motion';
import { AgentBrandIcon } from './components/AgentBrandIcon';
import { ApprovalDock } from './components/ApprovalDock';
import { ChatView } from './components/ChatView';
import { DanmakuOverlay } from './components/DanmakuOverlay';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FluidPillBar } from './components/FluidPillBar';
import { PhasorLogo } from './components/PhasorLogo';
import { Sidebar } from './components/Sidebar';
import { useI18n } from './i18n';
import { type MainViewMode, usePhasorStore } from './store';

const BoardView = lazy(() =>
  import('./components/BoardView').then((m) => ({ default: m.BoardView }))
);
const CanvasView = lazy(() =>
  import('./components/CanvasView').then((m) => ({ default: m.CanvasView }))
);
const BotFleetWorkspace = lazy(() =>
  import('./components/BotFleetWorkspace').then((m) => ({ default: m.BotFleetWorkspace }))
);
const BotWorkspaceView = lazy(() =>
  import('./components/BotAssistantDock').then((m) => ({ default: m.BotWorkspaceView }))
);
const BotAssistantDock = lazy(() =>
  import('./components/BotAssistantDock').then((m) => ({ default: m.BotAssistantDock }))
);
const InspectorPanel = lazy(() =>
  import('./components/InspectorPanel').then((m) => ({ default: m.InspectorPanel }))
);
const TerminalDrawer = lazy(() =>
  import('./components/TerminalDrawer').then((m) => ({ default: m.TerminalDrawer }))
);
const CreateTaskModal = lazy(() =>
  import('./components/CreateTaskModal').then((m) => ({ default: m.CreateTaskModal }))
);
const QuotaModal = lazy(() =>
  import('./components/QuotaModal').then((m) => ({ default: m.QuotaModal }))
);
const SettingsModal = lazy(() =>
  import('./components/settings/SettingsModal').then((m) => ({ default: m.SettingsModal }))
);
const StatusBarQuotaPopover = lazy(() =>
  import('./components/StatusBarQuotaPopover').then((m) => ({ default: m.StatusBarQuotaPopover }))
);

function ViewFallback({ label }: { label: string }) {
  return (
    <div className="flex flex-1 items-center justify-center bg-[var(--surface-bg)] text-xs text-slate-400">
      <span>{label}</span>
    </div>
  );
}

export function App() {
  const {
    connected,
    viewMode,
    quotas,
    agents,
    settingsGeneral,
    settingsEngines,
    settingsQuotaDisplay,
    settingsBotName,
    approvalsCount,
    inspectorPanels,
    showInspector,
    showTerminal,
    showBotDock,
    showCreateModal,
    showQuotaModal,
    showSettingsModal,
    botEnabled,
    botActiveAlertsCount,
    botDockTab,
    sidebarTab,
    selectedTaskId
  } = usePhasorStore(
    useShallow((s) => ({
      connected: s.connected,
      viewMode: s.viewMode,
      quotas: s.quotas,
      agents: s.agents,
      settingsGeneral: s.settings.general,
      settingsEngines: s.settings.engines,
      settingsQuotaDisplay: s.settings.quotaDisplay,
      settingsBotName: s.settings.bot.name,
      approvalsCount: s.approvals.length,
      inspectorPanels: s.inspectorPanels,
      showInspector: s.showInspector,
      showTerminal: s.showTerminal,
      showBotDock: s.showBotDock,
      showCreateModal: s.showCreateModal,
      showQuotaModal: s.showQuotaModal,
      showSettingsModal: s.showSettingsModal,
      botEnabled: s.botState.status.enabled,
      botActiveAlertsCount: s.botState.status.activeAlertsCount,
      botDockTab: s.botDockTab,
      sidebarTab: s.sidebarTab,
      selectedTaskId: s.selectedTaskId
    }))
  );

  const { changedCount, workspaceFileCount, treeNodeCount } = usePhasorStore(
    useShallow((s) => ({
      changedCount: s.selectedTaskId ? (s.diffByTask[s.selectedTaskId]?.changedFiles.length ?? 0) : 0,
      workspaceFileCount: s.selectedTaskId ? (s.filesByTask[s.selectedTaskId]?.length ?? 0) : 0,
      treeNodeCount: s.selectedTaskId ? (s.nodesByTask[s.selectedTaskId]?.length ?? 0) : 0
    }))
  );

  const {
    setConnected,
    setViewMode,
    setShowInspector,
    toggleInspectorDockTab,
    setShowTerminal,
    setShowBotDock,
    toggleBot,
    openSettings,
    setShowCreateModal,
    bootstrap,
    applyWsEvent
  } = usePhasorStore(
    useShallow((s) => ({
      setConnected: s.setConnected,
      setViewMode: s.setViewMode,
      setShowInspector: s.setShowInspector,
      toggleInspectorDockTab: s.toggleInspectorDockTab,
      setShowTerminal: s.setShowTerminal,
      setShowBotDock: s.setShowBotDock,
      toggleBot: s.toggleBot,
      openSettings: s.openSettings,
      setShowCreateModal: s.setShowCreateModal,
      bootstrap: s.bootstrap,
      applyWsEvent: s.applyWsEvent
    }))
  );

  const { locale, t, toggleLocale } = useI18n();
  const isZh = locale === 'zh';
  const [openQuotaAgentId, setOpenQuotaAgentId] = useState<AgentId | null>(null);

  const viewTabs: Array<{ id: MainViewMode; label: string; icon: typeof MessageSquare }> = [
    { id: 'chat', label: t.app.tabs.chat, icon: MessageSquare },
    { id: 'board', label: t.app.tabs.board, icon: Kanban },
    { id: 'canvas', label: t.app.tabs.canvas, icon: Network }
  ];

  useEffect(() => {
    void bootstrap();
    const disconnect = connectWs(applyWsEvent, setConnected);
    return disconnect;
  }, [bootstrap, applyWsEvent, setConnected]);

  useEffect(() => {
    document.documentElement.dataset.theme = settingsGeneral.surfaceTheme;
    document.documentElement.dataset.density = settingsGeneral.uiDensity;
    document.documentElement.dataset.laser = settingsGeneral.laserIntensity;
  }, [settingsGeneral]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowCreateModal(true);
      } else if ((e.metaKey || e.ctrlKey) && e.key === '`') {
        e.preventDefault();
        setShowTerminal(!usePhasorStore.getState().showTerminal);
      } else if ((e.metaKey || e.ctrlKey) && e.key === ',') {
        e.preventDefault();
        openSettings();
      } else if ((e.metaKey || e.ctrlKey) && e.key === '.') {
        e.preventDefault();
        setShowBotDock(!usePhasorStore.getState().showBotDock);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setShowCreateModal, setShowTerminal, setShowBotDock, openSettings]);

  const exhaustedCount = useMemo(
    () => quotas.filter((q) => q.status === 'exhausted').length,
    [quotas]
  );

  const quotaChips = useMemo(
    () =>
      agents
        .filter(
          (a) =>
            a.id !== 'simulator' &&
            a.available &&
            settingsEngines[a.id]?.enabled !== false &&
            settingsEngines[a.id]?.showInStatusBar !== false
        )
        .map((a) => {
          const prof =
            quotas.find((q) => q.agentId === a.id && q.isDefault) ??
            quotas.find((q) => q.agentId === a.id);
          return { agent: a, profile: prof };
        })
        .filter(
          ({ agent, profile }) =>
            agent.hasQuotaData ||
            agent.authStatus === 'ready' ||
            Boolean(profile) ||
            profile?.status === 'exhausted'
        ),
    [agents, quotas, settingsEngines]
  );

  const openQuotaAgent = useMemo(
    () => (openQuotaAgentId ? agents.find((a) => a.id === openQuotaAgentId) ?? null : null),
    [agents, openQuotaAgentId]
  );

  const mainPaneResetKey = `${viewMode}:${sidebarTab}:${botDockTab}:${selectedTaskId ?? ''}`;

  const isMacElectron =
    typeof window !== 'undefined' &&
    Boolean(window.phasorDesktop?.isElectron && window.phasorDesktop?.platform === 'darwin');
  const reducedMotionMode = settingsGeneral.laserIntensity === 'off' ? 'always' : 'user';

  return (
    <MotionConfig reducedMotion={reducedMotionMode}>
    <div
      className={`flex h-screen w-screen flex-col overflow-hidden text-slate-900 ${
        isMacElectron ? 'bg-transparent' : 'bg-[var(--surface-bg)]'
      }`}
    >
      {/* Frosted Light Top Bar */}
      <header
        className={`apple-drag-region flex h-13 shrink-0 items-center justify-between gap-2 border-b border-slate-200/75 bg-white/78 pr-3 backdrop-blur-2xl backdrop-saturate-150 xl:pr-4 ${
          isMacElectron ? 'pl-[82px]' : 'pl-3 xl:pl-4'
        }`}
      >
        <div className="apple-no-drag flex shrink-0 items-center gap-3">
          <div className="flex items-center gap-2.5">
            <PhasorLogo size={32} />
            <div className="leading-tight">
              <div className="text-sm font-bold tracking-tight text-slate-900">Phasor</div>
              <div className="hidden text-[10px] font-medium text-slate-400 xl:block">
                {t.app.subtitle}
              </div>
            </div>
          </div>
        </div>

        {/* Segmented View Switcher */}
        <nav aria-label="Main Views" className="apple-no-drag shrink-0">
          <FluidPillBar
            groupId="main-views"
            variant="header"
            value={viewMode}
            onChange={(id) => setViewMode(id)}
            options={viewTabs.map((tab) => {
              const Icon = tab.icon;
              const active = viewMode === tab.id;
              return {
                id: tab.id,
                label: (
                  <>
                    <Icon className={`h-3.5 w-3.5 ${active ? 'text-sky-600' : 'text-slate-400'}`} />
                    <span>{tab.label}</span>
                  </>
                )
              };
            })}
          />
        </nav>

        {/* Right Controls */}
        <div className="apple-no-drag flex min-w-0 shrink-0 items-center gap-1.5 text-xs xl:gap-2">
          {approvalsCount > 0 && (
            <div className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0 animate-pulse text-amber-600" />
              <span>
                {t.app.pendingApprovals} ({approvalsCount})
              </span>
            </div>
          )}

          <div
            className={`inline-flex shrink-0 items-center overflow-hidden rounded-lg border transition ${
              botEnabled
                ? 'border-emerald-300 bg-emerald-50/90 text-emerald-800'
                : 'border-slate-200 bg-white text-slate-700'
            }`}
          >
            <button
              type="button"
              onClick={() => setShowBotDock(!showBotDock)}
              title={t.app.openBotDock}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 font-medium transition hover:bg-black/5"
            >
              <span className="relative flex items-center">
                <Bot className={`h-3.5 w-3.5 ${botEnabled ? 'text-emerald-600' : 'text-slate-500'}`} />
                {botEnabled && (
                  <span className="absolute -top-0.5 -right-0.5 h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                )}
              </span>
              <span className="hidden min-[1100px]:inline">
                {botEnabled ? t.app.botOn : t.app.bot}
              </span>
              {botActiveAlertsCount > 0 && (
                <span className="rounded-full bg-amber-500 px-1.5 py-0 text-[9px] font-bold text-white">
                  {botActiveAlertsCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => void toggleBot(!botEnabled)}
              title={botEnabled ? t.botDock.disableBtn : t.botDock.enableBtn}
              className={`border-l px-1.5 py-1.5 transition ${
                botEnabled
                  ? 'border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                  : 'border-slate-200 text-slate-400 hover:bg-slate-100 hover:text-sky-600'
              }`}
            >
              <Power className="h-3 w-3" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowTerminal(!showTerminal)}
            title={`${t.app.terminal} (Ctrl + \`)`}
            className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 py-1.5 font-medium transition ${
              showTerminal
                ? 'border-sky-300 bg-sky-50 text-sky-700'
                : 'border-slate-200 bg-white text-slate-700 hover:border-sky-300 hover:text-sky-700'
            }`}
          >
            <Terminal className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden min-[1180px]:inline">{t.app.terminal}</span>
          </button>

          <button
            type="button"
            onClick={toggleLocale}
            title="Switch Language / 切换语言"
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 transition hover:border-sky-300 hover:text-sky-700"
          >
            <Languages className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            <span>{t.app.langSwitch}</span>
          </button>

          <button
            type="button"
            onClick={() => openSettings('quotas')}
            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1.5 font-medium transition ${
              exhaustedCount > 0
                ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                : 'border-slate-200 bg-white text-slate-700 hover:border-sky-300 hover:text-sky-700'
            }`}
          >
            <Gauge className="h-3.5 w-3.5 shrink-0 text-sky-600" />
            <span>
              {t.app.quotas} ({quotas.length})
            </span>
          </button>

          <button
            type="button"
            onClick={() => openSettings()}
            title={`${t.app.settings} (Ctrl + ,)`}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 transition hover:border-sky-300 hover:text-sky-700"
          >
            <Settings className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            <span className="hidden min-[1180px]:inline">{t.app.settings}</span>
          </button>

          <div
            title={connected ? t.app.live : t.app.offline}
            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-medium ${
              connected
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-rose-200 bg-rose-50 text-rose-700'
            }`}
          >
            <Radio className={`h-3 w-3 shrink-0 ${connected ? 'animate-pulse text-emerald-500' : ''}`} />
            <span className="hidden min-[1180px]:inline">{connected ? t.app.live : t.app.offline}</span>
          </div>

          <button
            type="button"
            onClick={() => setShowInspector(!showInspector)}
            title={showInspector ? t.app.hideInspector : t.app.showInspector}
            className="shrink-0 rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 transition hover:bg-slate-50 hover:text-slate-900"
          >
            {showInspector ? (
              <PanelRightClose className="h-4 w-4" />
            ) : (
              <PanelRightOpen className="h-4 w-4" />
            )}
          </button>
        </div>
      </header>

      {/* Main 3-Pane Workspace */}
      <div className="flex flex-1 overflow-hidden">
        <Sidebar />
        <div
          className={`flex flex-1 flex-col overflow-hidden ${
            isMacElectron ? 'bg-[var(--surface-bg)]' : ''
          }`}
        >
          <main className="relative flex flex-1 overflow-hidden">
            <ErrorBoundary scope="pane" resetKey={mainPaneResetKey}>
              <Suspense fallback={<ViewFallback label={t.app.loadingView} />}>
                <AnimatePresence mode="wait" initial={false}>
                  {viewMode === 'chat' && (
                    <motion.div
                      key={
                        sidebarTab === 'bot'
                          ? botDockTab === 'chat'
                            ? 'view-bot-fleet'
                            : 'view-bot'
                          : 'view-chat'
                      }
                      variants={viewTransitionVariants}
                      initial="initial"
                      animate="animate"
                      exit="exit"
                      className="flex flex-1 overflow-hidden"
                    >
                      {sidebarTab === 'bot' ? (
                        botDockTab === 'chat' ? (
                          <BotFleetWorkspace />
                        ) : (
                          <BotWorkspaceView />
                        )
                      ) : (
                        <ChatView />
                      )}
                    </motion.div>
                  )}
                  {viewMode === 'board' && (
                    <motion.div
                      key="view-board"
                      variants={viewTransitionVariants}
                      initial="initial"
                      animate="animate"
                      exit="exit"
                      className="flex flex-1 overflow-hidden"
                    >
                      <BoardView />
                    </motion.div>
                  )}
                  {viewMode === 'canvas' && (
                    <motion.div
                      key="view-canvas"
                      variants={viewTransitionVariants}
                      initial="initial"
                      animate="animate"
                      exit="exit"
                      className="flex flex-1 overflow-hidden"
                    >
                      <CanvasView />
                    </motion.div>
                  )}
                </AnimatePresence>
              </Suspense>
            </ErrorBoundary>
          </main>
          {showTerminal && (
            <ErrorBoundary scope="pane">
              <Suspense fallback={null}>
                <TerminalDrawer />
              </Suspense>
            </ErrorBoundary>
          )}
        </div>
        <AnimatePresence initial={false}>
          {showInspector && (
            <motion.div
              key="inspector-panel-wrap"
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 20 }}
              transition={applePanelSpring}
              className="flex shrink-0 overflow-hidden"
            >
              <ErrorBoundary scope="pane">
                <Suspense fallback={<ViewFallback label={t.app.loadingView} />}>
                  <InspectorPanel />
                </Suspense>
              </ErrorBoundary>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <DanmakuOverlay />
      <ApprovalDock />
      {showBotDock && (
        <Suspense fallback={null}>
          <BotAssistantDock />
        </Suspense>
      )}
      {showCreateModal && (
        <Suspense fallback={null}>
          <CreateTaskModal />
        </Suspense>
      )}
      {showQuotaModal && (
        <Suspense fallback={null}>
          <QuotaModal />
        </Suspense>
      )}
      {showSettingsModal && (
        <Suspense fallback={null}>
          <SettingsModal />
        </Suspense>
      )}
      {openQuotaAgent && (
        <Suspense fallback={null}>
          <StatusBarQuotaPopover
            agent={openQuotaAgent}
            profiles={quotas.filter((q) => q.agentId === openQuotaAgent.id)}
            onClose={() => setOpenQuotaAgentId(null)}
          />
        </Suspense>
      )}

      {/* Bottom Quota & 5-in-1 Right Workbench Dock Status Bar */}
      <footer className="flex h-8 shrink-0 items-center justify-between border-t border-slate-200/80 bg-white/95 px-3 text-[11px] text-slate-500">
        <div className="flex items-center gap-2.5 overflow-x-auto">
          {botEnabled && (
            <button
              type="button"
              onClick={() => setShowBotDock(!showBotDock)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200/80 hover:bg-emerald-100"
            >
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
              <span>{settingsBotName || 'Phasor Bot'}</span>
            </button>
          )}
          {settingsQuotaDisplay.showStatusBar &&
            quotaChips.map(({ agent, profile }) => {
              const usedPct = agent.liveQuotaPercent ?? profile?.quotaUsedPercent ?? 0;
              const displayPct =
                settingsQuotaDisplay.percentMode === 'remaining'
                  ? Math.max(0, 100 - usedPct)
                  : usedPct;
              const barColor =
                profile?.status === 'exhausted'
                  ? 'bg-rose-500'
                  : usedPct >= settingsQuotaDisplay.warnThresholdPercent
                    ? 'bg-amber-500'
                    : 'bg-sky-500';
              const isSelected = openQuotaAgentId === agent.id;
              return (
                <button
                  key={agent.id}
                  type="button"
                  data-quota-chip-trigger="true"
                  onClick={() =>
                    setOpenQuotaAgentId((cur) => (cur === agent.id ? null : agent.id))
                  }
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded px-1.5 py-0.5 transition ${
                    isSelected
                      ? 'bg-sky-50 text-sky-900 ring-1 ring-sky-200/90'
                      : 'hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <AgentBrandIcon agentId={agent.id} size={12} />
                  <span className="font-medium text-slate-600">{agent.label}</span>
                  <span className="h-1.5 w-8 overflow-hidden rounded-full bg-slate-200">
                    <span className={`block h-full ${barColor}`} style={{ width: `${usedPct}%` }} />
                  </span>
                  <span className="font-mono text-[10px] text-slate-400">{displayPct}%</span>
                </button>
              );
            })}
        </div>

        {/* Right-Side Built-in Workbench Dock Toggles */}
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => toggleInspectorDockTab('files')}
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition ${
              showInspector && inspectorPanels.includes('files')
                ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <FileCode2 className="h-3.5 w-3.5" />
            <span>{isZh ? '文件' : 'Files'}</span>
            {workspaceFileCount > 0 && (
              <span className="rounded-full bg-slate-200/70 px-1.5 py-0 text-[9px] font-semibold text-slate-600">
                {workspaceFileCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => toggleInspectorDockTab('diff')}
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition ${
              showInspector && inspectorPanels.includes('diff')
                ? 'bg-sky-50 text-sky-700 ring-1 ring-sky-200/80'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <GitBranch className="h-3.5 w-3.5" />
            <span>Git</span>
            {changedCount > 0 && (
              <span className="rounded-full bg-sky-100 px-1.5 py-0 text-[9px] font-bold text-sky-700">
                {changedCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => toggleInspectorDockTab('tree')}
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition ${
              showInspector && inspectorPanels.includes('tree')
                ? 'bg-cyan-50 text-cyan-700 ring-1 ring-cyan-200/80'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <GitFork className="h-3.5 w-3.5" />
            <span>{t.app.tabs.tree}</span>
            {treeNodeCount > 0 && (
              <span className="rounded-full bg-cyan-100 px-1.5 py-0 text-[9px] font-bold text-cyan-700">
                {treeNodeCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => toggleInspectorDockTab('preview')}
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition ${
              showInspector && inspectorPanels.includes('preview')
                ? 'bg-violet-50 text-violet-700 ring-1 ring-violet-200/80'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Globe className="h-3.5 w-3.5" />
            <span>{isZh ? '浏览器' : 'Browser'}</span>
          </button>
          <button
            type="button"
            onClick={() => toggleInspectorDockTab('terminal')}
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition ${
              showInspector && inspectorPanels.includes('terminal')
                ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200/80'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Terminal className="h-3.5 w-3.5" />
            <span>{isZh ? '终端' : 'Terminal'}</span>
          </button>
        </div>
      </footer>
    </div>
    </MotionConfig>
  );
}
