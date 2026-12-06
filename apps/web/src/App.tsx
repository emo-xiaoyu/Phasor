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
import { useEffect } from 'react';
import { connectWs } from './api';
import { applePanelSpring, viewTransitionVariants } from './lib/motion';
import { AgentBrandIcon } from './components/AgentBrandIcon';
import { PhasorLogo } from './components/PhasorLogo';
import { ApprovalDock } from './components/ApprovalDock';
import { BoardView } from './components/BoardView';
import { BotAssistantDock, BotWorkspaceView } from './components/BotAssistantDock';
import { CanvasView } from './components/CanvasView';
import { ChatView } from './components/ChatView';
import { CreateTaskModal } from './components/CreateTaskModal';
import { DanmakuOverlay } from './components/DanmakuOverlay';
import { FluidPillBar } from './components/FluidPillBar';
import { InspectorPanel } from './components/InspectorPanel';
import { QuotaModal } from './components/QuotaModal';
import { SettingsModal } from './components/settings/SettingsModal';
import { Sidebar } from './components/Sidebar';
import { TerminalDrawer } from './components/TerminalDrawer';
import { useI18n } from './i18n';
import { type MainViewMode, usePhasorStore } from './store';

export function App() {
  const {
    connected,
    viewMode,
    quotas,
    agents,
    settings,
    selectedTaskId,
    nodesByTask,
    diffByTask,
    filesByTask,
    approvals,
    inspectorPanels,
    showInspector,
    showTerminal,
    botState,
    showBotDock,
    sidebarTab,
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
  } = usePhasorStore();
  const { locale, t, toggleLocale } = useI18n();
  const isZh = locale === 'zh';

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
    const gen = settings.general;
    document.documentElement.dataset.theme = gen.surfaceTheme;
    document.documentElement.dataset.density = gen.uiDensity;
    document.documentElement.dataset.laser = gen.laserIntensity;
  }, [settings.general]);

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

  const exhaustedCount = quotas.filter((q) => q.status === 'exhausted').length;
  const changedCount = selectedTaskId ? (diffByTask[selectedTaskId]?.changedFiles.length ?? 0) : 0;
  const workspaceFileCount = selectedTaskId ? (filesByTask[selectedTaskId]?.length ?? 0) : 0;
  const treeNodeCount = selectedTaskId ? (nodesByTask[selectedTaskId]?.length ?? 0) : 0;
  const quotaChips = agents
    .filter(
      (a) =>
        a.id !== 'simulator' &&
        a.available &&
        settings.engines[a.id]?.enabled !== false &&
        settings.engines[a.id]?.showInStatusBar !== false
    )
    .map((a) => {
      const prof = quotas.find((q) => q.agentId === a.id && q.isDefault) ?? quotas.find((q) => q.agentId === a.id);
      return { agent: a, profile: prof };
    })
    .filter(({ agent, profile }) => agent.hasQuotaData || profile?.status === 'exhausted');

  const isMacElectron =
    typeof window !== 'undefined' &&
    Boolean(window.phasorDesktop?.isElectron && window.phasorDesktop?.platform === 'darwin');
  const reducedMotionMode = settings.general.laserIntensity === 'off' ? 'always' : 'user';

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
              <div className="hidden text-[10px] font-medium text-slate-400 xl:block">{t.app.subtitle}</div>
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
          {approvals.length > 0 && (
            <div className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0 animate-pulse text-amber-600" />
              <span>
                {t.app.pendingApprovals} ({approvals.length})
              </span>
            </div>
          )}

          <div
            className={`inline-flex shrink-0 items-center overflow-hidden rounded-lg border transition ${
              botState.status.enabled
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
                <Bot className={`h-3.5 w-3.5 ${botState.status.enabled ? 'text-emerald-600' : 'text-slate-500'}`} />
                {botState.status.enabled && (
                  <span className="absolute -top-0.5 -right-0.5 h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                )}
              </span>
              <span className="hidden min-[1100px]:inline">
                {botState.status.enabled ? t.app.botOn : t.app.bot}
              </span>
              {botState.status.activeAlertsCount > 0 && (
                <span className="rounded-full bg-amber-500 px-1.5 py-0 text-[9px] font-bold text-white">
                  {botState.status.activeAlertsCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => void toggleBot(!botState.status.enabled)}
              title={botState.status.enabled ? t.botDock.disableBtn : t.botDock.enableBtn}
              className={`border-l px-1.5 py-1.5 transition ${
                botState.status.enabled
                  ? 'border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                  : 'border-slate-200 text-slate-400 hover:bg-slate-100 hover:text-sky-600'
              }`}
            >
              <Power className="h-3 w-3" />
            </button>
          </div>

          <button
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
            onClick={toggleLocale}
            title="Switch Language / 切换语言"
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 transition hover:border-sky-300 hover:text-sky-700"
          >
            <Languages className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            <span>{t.app.langSwitch}</span>
          </button>

          <button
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
            <AnimatePresence mode="wait" initial={false}>
              {viewMode === 'chat' && (
                <motion.div
                  key={sidebarTab === 'bot' ? 'view-bot' : 'view-chat'}
                  variants={viewTransitionVariants}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  className="flex flex-1 overflow-hidden"
                >
                  {sidebarTab === 'bot' ? <BotWorkspaceView /> : <ChatView />}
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
          </main>
          <TerminalDrawer />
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
              <InspectorPanel />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <DanmakuOverlay />
      <ApprovalDock />
      <BotAssistantDock />
      <CreateTaskModal />
      <QuotaModal />
      <SettingsModal />

      {/* Bottom Quota & 4-in-1 Right Workbench Dock Status Bar */}
      <footer className="flex h-8 shrink-0 items-center justify-between border-t border-slate-200/80 bg-white/95 px-3 text-[11px] text-slate-500">
        <div className="flex items-center gap-2.5 overflow-x-auto">
          {botState.status.enabled && (
            <button
              type="button"
              onClick={() => setShowBotDock(!showBotDock)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200/80 hover:bg-emerald-100"
            >
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
              <span>{settings.bot.name || 'Phasor Bot'}</span>
            </button>
          )}
          {settings.quotaDisplay.showStatusBar &&
            quotaChips.map(({ agent, profile }) => {
              const usedPct = agent.liveQuotaPercent ?? profile?.quotaUsedPercent ?? 0;
              const displayPct =
                settings.quotaDisplay.percentMode === 'remaining'
                  ? Math.max(0, 100 - usedPct)
                  : usedPct;
              const barColor =
                profile?.status === 'exhausted'
                  ? 'bg-rose-500'
                  : usedPct >= settings.quotaDisplay.warnThresholdPercent
                    ? 'bg-amber-500'
                    : 'bg-sky-500';
              return (
                <button
                  key={agent.id}
                  type="button"
                  onClick={() => openSettings('accounts')}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded px-1.5 py-0.5 transition hover:bg-slate-100 hover:text-slate-900"
                >
                  <AgentBrandIcon agentId={agent.id} size={12} />
                  <span className="font-medium text-slate-600">{agent.label}</span>
                  <span className="h-1.5 w-8 overflow-hidden rounded-full bg-slate-200">
                    <span className={`block h-full ${barColor}`} style={{ width: `${usedPct}%` }} />
                  </span>
                  <span className="font-mono text-[10px] text-slate-400">
                    {displayPct}%
                  </span>
                </button>
              );
            })}
        </div>

        {/* Right-Side Built-in Workbench Dock Toggles: 文件 / Git / 过程树 / 浏览器 / 终端 */}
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
