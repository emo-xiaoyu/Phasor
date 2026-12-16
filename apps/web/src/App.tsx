import type { AgentId } from '@phasor/protocol';
import {
  Bot,
  ChevronDown,
  Cpu,
  FileCode2,
  Gauge,
  GitBranch,
  GitFork,
  Globe,
  Kanban,
  Languages,
  Loader2,
  Menu,
  MessageSquare,
  Network,
  PanelRightClose,
  PanelRightOpen,
  Power,
  Radio,
  Server,
  Settings,
  ShieldAlert,
  Sparkles,
  Terminal,
  X
} from 'lucide-react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { api, connectWs, setStoredAccessToken, type AppUpdateCheckInfo } from './api';
import { registerBrowserPanelOpener, startBrowserBridgeClient } from './lib/browserBridge';
import {
  computeMilestones,
  isOnboardingCompleted,
  type MilestoneLocalFlags,
  patchMilestoneFlags,
  readMilestoneFlags
} from './lib/milestones';
import { applePanelSpring, viewTransitionVariants } from './lib/motion';
import { AgentBrandIcon } from './components/AgentBrandIcon';
import { ApprovalDock } from './components/ApprovalDock';
import { AppUpdateModal } from './components/AppUpdateModal';
import { ChatView } from './components/ChatView';
import { DanmakuOverlay } from './components/DanmakuOverlay';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FluidPillBar } from './components/FluidPillBar';
import { MobilePairGate } from './components/MobilePairGate';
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
const TaskDeleteModal = lazy(() =>
  import('./components/TaskDeleteModal').then((m) => ({ default: m.TaskDeleteModal }))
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
const ResourceMonitorPopover = lazy(() =>
  import('./components/ResourceMonitorPopover').then((m) => ({ default: m.ResourceMonitorPopover }))
);
const OnboardingModal = lazy(() =>
  import('./components/OnboardingModal').then((m) => ({ default: m.OnboardingModal }))
);
const MilestonesModal = lazy(() =>
  import('./components/MilestonesModal').then((m) => ({ default: m.MilestonesModal }))
);
const FeedbackModal = lazy(() =>
  import('./components/FeedbackModal').then((m) => ({ default: m.FeedbackModal }))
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
    selectedTaskId,
    runtimeTargets,
    activeTargetId,
    switchingTargetId,
    targetConnectionVersion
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
      selectedTaskId: s.selectedTaskId,
      runtimeTargets: s.runtimeTargets,
      activeTargetId: s.activeTargetId,
      switchingTargetId: s.switchingTargetId,
      targetConnectionVersion: s.targetConnectionVersion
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
    refreshResources,
    applyWsEvent,
    connectRuntimeTarget,
    selectRuntimeTarget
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
      refreshResources: s.refreshResources,
      applyWsEvent: s.applyWsEvent,
      connectRuntimeTarget: s.connectRuntimeTarget,
      selectRuntimeTarget: s.selectRuntimeTarget
    }))
  );
  const resourceSnapshot = usePhasorStore((s) => s.resourceSnapshot);
  const showResourceStatusBar = usePhasorStore((s) => s.settings.resources?.showStatusBar !== false);
  const [showResourcePopover, setShowResourcePopover] = useState(false);

  const { tasks, runsByTask, canvasItemsCount, botState, settingsProjects, settingsProviders } =
    usePhasorStore(
      useShallow((s) => ({
        tasks: s.tasks,
        runsByTask: s.runsByTask,
        canvasItemsCount: s.canvasItems.length,
        botState: s.botState,
        settingsProjects: s.settings.projects,
        settingsProviders: s.settings.providers
      }))
    );

  const { locale, t, toggleLocale } = useI18n();
  const isZh = locale === 'zh';
  const [openQuotaAgentId, setOpenQuotaAgentId] = useState<AgentId | null>(null);
  const [showTargetMenu, setShowTargetMenu] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [authState, setAuthState] = useState<'checking' | 'authenticated' | 'required'>('checking');
  const [authAllowLan, setAuthAllowLan] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [appUpdateInfo, setAppUpdateInfo] = useState<AppUpdateCheckInfo | null>(null);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [showOnboardingModal, setShowOnboardingModal] = useState(false);
  const [showMilestonesModal, setShowMilestonesModal] = useState(false);
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [milestoneFlags, setMilestoneFlags] = useState<MilestoneLocalFlags>(() =>
    readMilestoneFlags()
  );
  const [onboardingDone, setOnboardingDone] = useState<boolean>(() => isOnboardingCompleted());

  useEffect(() => {
    if (authState !== 'authenticated') return;
    if (!isOnboardingCompleted()) {
      setShowOnboardingModal(true);
    }
  }, [authState]);

  useEffect(() => {
    if (viewMode === 'board' || viewMode === 'canvas') {
      if (!milestoneFlags.visitedBoardOrCanvas) {
        setMilestoneFlags(patchMilestoneFlags({ visitedBoardOrCanvas: true }));
      }
    }
  }, [viewMode, milestoneFlags.visitedBoardOrCanvas]);

  useEffect(() => {
    if (showInspector && !milestoneFlags.openedInspector) {
      setMilestoneFlags(patchMilestoneFlags({ openedInspector: true }));
    }
  }, [showInspector, milestoneFlags.openedInspector]);

  const milestoneSummary = useMemo(
    () =>
      computeMilestones({
        agents,
        tasks,
        runsByTask,
        canvasItemsCount,
        botState,
        settings: {
          projects: settingsProjects,
          providers: settingsProviders
        },
        flags: milestoneFlags,
        onboardingCompleted: onboardingDone
      }),
    [
      agents,
      tasks,
      runsByTask,
      canvasItemsCount,
      botState,
      settingsProjects,
      settingsProviders,
      milestoneFlags,
      onboardingDone
    ]
  );

  const handleUpdateCheckedFromMenu = (
    info: AppUpdateCheckInfo,
    openModalIfAvailable: boolean
  ) => {
    setAppUpdateInfo(info);
    if (openModalIfAvailable && info.updateAvailable) {
      setShowUpdateModal(true);
    }
  };

  useEffect(() => {
    if (authState !== 'authenticated') return;
    let active = true;
    const runCheck = async () => {
      try {
        const res = await api.checkForUpdates();
        if (active) setAppUpdateInfo(res);
      } catch {
        // Ignore offline/network check errors
      }
    };
    const startupTimer = window.setTimeout(() => void runCheck(), 3500);
    const interval = window.setInterval(() => void runCheck(), 6 * 60 * 60 * 1000);
    return () => {
      active = false;
      window.clearTimeout(startupTimer);
      window.clearInterval(interval);
    };
  }, [authState]);

  const activeTargetEntry = useMemo(
    () => runtimeTargets.find((entry) => entry.target.id === activeTargetId) ?? null,
    [runtimeTargets, activeTargetId]
  );

  const viewTabs: Array<{ id: MainViewMode; label: string; icon: typeof MessageSquare }> = [
    { id: 'chat', label: t.app.tabs.chat, icon: MessageSquare },
    { id: 'board', label: t.app.tabs.board, icon: Kanban },
    { id: 'canvas', label: t.app.tabs.canvas, icon: Network }
  ];

  useEffect(() => {
    let cancelled = false;
    const initAuth = async () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const pairCode = params.get('pair')?.trim();
        if (pairCode) {
          try {
            const res = await api.exchangePairingCode(pairCode, navigator.userAgent.slice(0, 60));
            setStoredAccessToken(res.accessToken);
            params.delete('pair');
            const nextQuery = params.toString();
            const cleanUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}${window.location.hash}`;
            window.history.replaceState({}, '', cleanUrl);
            if (!cancelled) setAuthState('authenticated');
            return;
          } catch (err) {
            if (!cancelled) {
              setAuthError(
                err instanceof Error
                  ? err.message
                  : 'Pairing code expired or already used.'
              );
              setAuthAllowLan(true);
              setAuthState('required');
            }
            return;
          }
        }

        const status = await api.getAuthStatus();
        if (cancelled) return;
        setAuthAllowLan(status.allowLanAccess);
        setAuthState(status.authenticated ? 'authenticated' : 'required');
      } catch {
        if (!cancelled) setAuthState('authenticated');
      }
    };
    void initAuth();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (authState !== 'authenticated') return;
    void bootstrap();
    void refreshResources();
  }, [authState, bootstrap, refreshResources]);

  useEffect(() => {
    if (authState !== 'authenticated') return;
    void targetConnectionVersion;
    const disconnect = connectWs(applyWsEvent, setConnected, () => {
      void bootstrap();
      void refreshResources();
    });
    const stopBridge = startBrowserBridgeClient();
    registerBrowserPanelOpener((url, autoOpenInspector) => {
      if (autoOpenInspector) {
        const state = usePhasorStore.getState();
        if (!state.showInspector) {
          state.soloInspectorPanel('preview');
        } else if (!state.inspectorPanels.includes('preview')) {
          state.setInspectorTab('preview');
        }
      }
      const taskId = usePhasorStore.getState().selectedTaskId;
      if (taskId && url) {
        void api.updateTask(taskId, { previewUrl: url }).catch(() => {});
      }
    });
    return () => {
      disconnect();
      stopBridge();
      registerBrowserPanelOpener(null);
    };
  }, [authState, applyWsEvent, setConnected, targetConnectionVersion]);

  const [computerBanner, setComputerBanner] = useState<{
    recentlyActive: boolean;
    emergencyStopped: boolean;
  }>({ recentlyActive: false, emergencyStopped: false });
  const computerUseEnabled = Boolean(usePhasorStore((s) => s.settings.computerUse?.enabled));

  useEffect(() => {
    if (authState !== 'authenticated' || !computerUseEnabled) {
      setComputerBanner({ recentlyActive: false, emergencyStopped: false });
      return;
    }
    let cancelled = false;
    const poll = async () => {
      try {
        const st = await api.getComputerUseStatus();
        if (!cancelled) {
          setComputerBanner({
            recentlyActive: st.recentlyActive,
            emergencyStopped: st.emergencyStopped
          });
        }
      } catch {
        // Ignore polling errors
      }
    };
    void poll();
    const timer = setInterval(() => void poll(), 3000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [authState, computerUseEnabled]);

  useEffect(() => {
    if (authState !== 'authenticated') return;
    let lastAutoRefreshAt = Date.now();
    const runRefresh = () => {
      if (document.visibilityState !== 'visible') return;
      lastAutoRefreshAt = Date.now();
      void usePhasorStore.getState().refreshProviderBalances(true);
      void api.listQuotas().then((quotas) => usePhasorStore.setState({ quotas })).catch(() => {});
    };
    const timer = setInterval(runRefresh, 60_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastAutoRefreshAt > 30_000) {
        lastAutoRefreshAt = Date.now();
        void usePhasorStore.getState().refreshAgents();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [authState]);

  useEffect(() => {
    void selectedTaskId;
    setMobileSidebarOpen(false);
  }, [selectedTaskId]);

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

  const [closePromptOpen, setClosePromptOpen] = useState(false);
  const [rememberCloseChoice, setRememberCloseChoice] = useState(false);

  useEffect(() => {
    const desktop = window.phasorDesktop;
    if (!desktop?.onCloseRequested) return;
    return desktop.onCloseRequested(() => {
      try {
        const saved = window.localStorage.getItem('phasor:closeBehavior');
        if (saved === 'minimize' || saved === 'quit') {
          void desktop.confirmClose?.(saved);
          return;
        }
      } catch {
        // Ignore storage errors
      }
      setRememberCloseChoice(false);
      setClosePromptOpen(true);
    });
  }, []);

  const handleConfirmClose = (action: 'minimize' | 'quit') => {
    if (rememberCloseChoice) {
      try {
        window.localStorage.setItem('phasor:closeBehavior', action);
      } catch {
        // Ignore storage errors
      }
    }
    setClosePromptOpen(false);
    void window.phasorDesktop?.confirmClose?.(action);
  };

  if (authState === 'checking') {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[#F5F6F8] text-xs text-slate-500">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-sky-600" />
        <span>{isZh ? '正在校验工作台连接...' : 'Connecting to Phasor...'}</span>
      </div>
    );
  }

  if (authState === 'required') {
    return (
      <MobilePairGate
        allowLanAccess={authAllowLan}
        initialError={authError}
        onAuthenticated={() => {
          setAuthError(null);
          setAuthState('authenticated');
        }}
      />
    );
  }

  return (
    <MotionConfig reducedMotion={reducedMotionMode}>
    <div
      className={`flex h-screen w-screen flex-col overflow-hidden text-slate-900 ${
        isMacElectron ? 'bg-transparent' : 'bg-[var(--surface-bg)]'
      }`}
    >
      {/* Frosted Light Top Bar */}
      <header
        className={`apple-drag-region flex h-13 shrink-0 items-center justify-between gap-2 border-b border-slate-200/75 bg-white/78 pr-2.5 backdrop-blur-2xl backdrop-saturate-150 sm:pr-3 xl:pr-4 ${
          isMacElectron ? 'pl-[82px]' : 'pl-2.5 sm:pl-3 xl:pl-4'
        }`}
      >
        <div className="apple-no-drag flex shrink-0 items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => setMobileSidebarOpen((v) => !v)}
            aria-label="Toggle navigation sidebar"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 md:hidden"
          >
            {mobileSidebarOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
          <div className="flex items-center gap-2.5">
            <PhasorLogo size={32} />
            <div className="leading-tight">
              <div className="text-sm font-bold tracking-tight text-slate-900">Phasor</div>
              <div className="hidden text-[10px] font-medium text-slate-400 xl:block">
                {t.app.subtitle}
              </div>
            </div>
          </div>

          {/* RuntimeTarget Switcher Pill */}
          <div className="relative hidden sm:block">
            <button
              type="button"
              onClick={() => setShowTargetMenu((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                activeTargetId !== 'local'
                  ? 'border-violet-200 bg-violet-50 text-violet-800 hover:bg-violet-100/80'
                  : 'border-slate-200/90 bg-slate-50/80 text-slate-700 hover:bg-slate-100'
              }`}
              title={t.settings.remoteTab.targetsTitle}
            >
              {switchingTargetId ? (
                <Loader2 className="h-3 w-3 animate-spin text-sky-600" />
              ) : activeTargetId !== 'local' ? (
                <Server className="h-3 w-3 text-violet-600" />
              ) : (
                <Cpu className="h-3 w-3 text-sky-600" />
              )}
              <span className="max-w-32 truncate">
                {activeTargetEntry && activeTargetEntry.target.kind !== 'local'
                  ? activeTargetEntry.target.label
                  : t.settings.remoteTab.localLabel}
              </span>
              <ChevronDown className="h-3 w-3 opacity-60" />
            </button>

            {showTargetMenu && (
              <>
                <button
                  type="button"
                  aria-label="Close runtime target menu"
                  onClick={() => setShowTargetMenu(false)}
                  className="fixed inset-0 z-40 cursor-default"
                />
                <div className="absolute top-full left-0 z-50 mt-1.5 w-64 rounded-2xl border border-slate-200/90 bg-white p-1.5 shadow-xl">
                  <div className="px-2.5 py-1.5 text-[10px] font-semibold tracking-wide text-slate-400 uppercase">
                    {t.settings.remoteTab.targetsTitle}
                  </div>
                  <div className="max-h-64 space-y-0.5 overflow-y-auto">
                    {runtimeTargets.map(({ target, state }) => {
                      const isActive = activeTargetId === target.id;
                      const isConnected = state.status === 'connected';
                      const isBusy = switchingTargetId === target.id;
                      return (
                        <button
                          key={target.id}
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            setShowTargetMenu(false);
                            if (isActive) return;
                            try {
                              if (isConnected) {
                                await selectRuntimeTarget(target.id);
                              } else {
                                await connectRuntimeTarget(target.id);
                              }
                            } catch {
                              openSettings('remote');
                            }
                          }}
                          className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition ${
                            isActive
                              ? 'bg-sky-50 font-semibold text-sky-900'
                              : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="truncate">
                              {target.kind === 'local'
                                ? t.settings.remoteTab.localLabel
                                : target.label}
                            </div>
                            <div className="truncate font-mono text-[10px] text-slate-400">
                              {state.hostname || target.kind}
                              {typeof state.latencyMs === 'number' && isConnected
                                ? ` · ${state.latencyMs}ms`
                                : ''}
                            </div>
                          </div>
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${
                              isActive
                                ? 'bg-sky-500'
                                : isConnected
                                  ? 'bg-emerald-500'
                                  : state.status === 'error'
                                    ? 'bg-rose-500'
                                    : 'bg-slate-300'
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-1 border-t border-slate-100 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setShowTargetMenu(false);
                        openSettings('remote');
                      }}
                      className="flex w-full items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px] font-medium text-sky-700 hover:bg-sky-50"
                    >
                      <Settings className="h-3.5 w-3.5" />
                      <span>{t.settings.remoteTab.manageTargets}</span>
                    </button>
                  </div>
                </div>
              </>
            )}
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
                <span className="rounded-full bg-emerald-600 px-1.5 py-0 text-[9px] font-bold text-white">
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

          {appUpdateInfo?.updateAvailable && appUpdateInfo.latestVersion && (
            <button
              type="button"
              onClick={() => setShowUpdateModal(true)}
              title={`${t.app.updateModalTitle} (v${appUpdateInfo.latestVersion})`}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-emerald-200/90 bg-emerald-50/90 px-2.5 py-1.5 text-[11.5px] font-semibold text-emerald-700 shadow-2xs transition hover:border-emerald-300 hover:bg-emerald-100/80"
            >
              <span className="relative flex h-2 w-2 shrink-0">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
              </span>
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
              <span>
                {t.app.updateAvailableBadge} v{appUpdateInfo.latestVersion}
              </span>
            </button>
          )}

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
      <div className="relative flex flex-1 overflow-hidden">
        <div className="hidden h-full md:flex">
          <Sidebar
            milestoneSummary={milestoneSummary}
            updateAvailable={Boolean(appUpdateInfo?.updateAvailable)}
            onOpenMilestones={() => setShowMilestonesModal(true)}
            onOpenFeedback={() => setShowFeedbackModal(true)}
            onOpenOnboarding={() => setShowOnboardingModal(true)}
            onUpdateChecked={handleUpdateCheckedFromMenu}
          />
        </div>
        {mobileSidebarOpen && (
          <div className="fixed inset-0 z-50 flex md:hidden">
            <button
              type="button"
              aria-label="Close sidebar"
              onClick={() => setMobileSidebarOpen(false)}
              className="fixed inset-0 bg-slate-900/35 backdrop-blur-[1px]"
            />
            <div className="relative z-10 flex h-full max-w-[85vw] shadow-2xl">
              <Sidebar
                milestoneSummary={milestoneSummary}
                updateAvailable={Boolean(appUpdateInfo?.updateAvailable)}
                onOpenMilestones={() => {
                  setMobileSidebarOpen(false);
                  setShowMilestonesModal(true);
                }}
                onOpenFeedback={() => {
                  setMobileSidebarOpen(false);
                  setShowFeedbackModal(true);
                }}
                onOpenOnboarding={() => {
                  setMobileSidebarOpen(false);
                  setShowOnboardingModal(true);
                }}
                onUpdateChecked={handleUpdateCheckedFromMenu}
              />
            </div>
          </div>
        )}
        <div
          className={`flex min-w-0 flex-1 flex-col overflow-hidden ${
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
              className="fixed inset-0 z-40 flex shrink-0 overflow-hidden bg-white md:static md:inset-auto md:z-auto md:bg-transparent"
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
      {(computerBanner.recentlyActive || computerBanner.emergencyStopped) && (
        <div className="fixed top-3 left-1/2 z-50 -translate-x-1/2">
          <div className="flex items-center gap-2.5 rounded-full border border-rose-200 bg-white/95 px-3.5 py-1.5 text-xs shadow-md backdrop-blur">
            <span
              className={`h-2 w-2 rounded-full ${
                computerBanner.emergencyStopped ? 'bg-rose-600' : 'animate-pulse bg-amber-500'
              }`}
            />
            <span className="font-medium text-slate-800">
              {computerBanner.emergencyStopped
                ? locale === 'zh'
                  ? '计算机控制已急停锁定'
                  : 'Computer control locked'
                : locale === 'zh'
                  ? 'Agent 正在控制桌面'
                  : 'Agent controlling desktop'}
            </span>
            <button
              type="button"
              onClick={async () => {
                if (computerBanner.emergencyStopped) {
                  await api.resumeComputerUse();
                  setComputerBanner((prev) => ({ ...prev, emergencyStopped: false }));
                } else {
                  await api.triggerComputerEmergencyStop();
                  setComputerBanner({ recentlyActive: false, emergencyStopped: true });
                }
              }}
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition ${
                computerBanner.emergencyStopped
                  ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                  : 'bg-rose-600 text-white hover:bg-rose-700'
              }`}
            >
              {computerBanner.emergencyStopped
                ? locale === 'zh'
                  ? '解除'
                  : 'Resume'
                : locale === 'zh'
                  ? '一键急停'
                  : 'Emergency Stop'}
            </button>
          </div>
        </div>
      )}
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
      <Suspense fallback={null}>
        <TaskDeleteModal />
      </Suspense>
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
      {showResourcePopover && resourceSnapshot && (
        <Suspense fallback={null}>
          <ResourceMonitorPopover
            snapshot={resourceSnapshot}
            onRefresh={() => void refreshResources()}
            onClose={() => setShowResourcePopover(false)}
          />
        </Suspense>
      )}

      {/* Bottom Quota & 5-in-1 Right Workbench Dock Status Bar */}
      <footer className="flex h-9 shrink-0 items-center justify-between gap-2 border-t border-slate-200/80 bg-white/95 px-2.5 text-[11px] text-slate-500 sm:h-8 sm:px-3">
        <div className="hidden items-center gap-2.5 overflow-x-auto md:flex">
          {showResourceStatusBar && resourceSnapshot && (
            <button
              type="button"
              data-resource-chip-trigger="true"
              onClick={() => setShowResourcePopover((v) => !v)}
              title={
                isZh
                  ? '查看宿主机资源、工作区磁盘与任务进程树归因'
                  : 'Inspect host resources, workspace disk, and task process tree'
              }
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-[10px] transition ${
                resourceSnapshot.alerts.some((a) => a.level === 'critical')
                  ? 'border-rose-200 bg-rose-50 text-rose-700'
                  : resourceSnapshot.alerts.length > 0
                    ? 'border-amber-200 bg-amber-50 text-amber-800'
                    : showResourcePopover
                      ? 'border-sky-200 bg-sky-50 text-sky-800'
                      : 'border-slate-200/80 bg-slate-50/70 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Cpu className="h-3 w-3 shrink-0 text-sky-600" />
              <span>CPU {Math.round(resourceSnapshot.cpuPercent)}%</span>
              <span className="text-slate-300">·</span>
              <span>RAM {Math.round(resourceSnapshot.memoryPercent)}%</span>
              {resourceSnapshot.tasks.length > 0 && (
                <>
                  <span className="text-slate-300">·</span>
                  <span className="text-sky-700">
                    {resourceSnapshot.tasks.length} {isZh ? '任务' : 'tasks'}
                  </span>
                </>
              )}
            </button>
          )}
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
                  {agent.liveQuotaPercent == null &&
                  agent.balanceInfo?.currency === 'credits' &&
                  agent.balanceInfo.usedAmount != null ? (
                    <span className="font-mono text-[10px] text-emerald-700">
                      {agent.balanceInfo.usedAmount} {locale === 'zh' ? '积分' : 'pts'}
                    </span>
                  ) : (
                    <>
                      <span className="h-1.5 w-8 overflow-hidden rounded-full bg-slate-200">
                        <span className={`block h-full ${barColor}`} style={{ width: `${usedPct}%` }} />
                      </span>
                      <span className="font-mono text-[10px] text-slate-400">{displayPct}%</span>
                    </>
                  )}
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

      {showUpdateModal && appUpdateInfo && (
        <AppUpdateModal
          updateInfo={appUpdateInfo}
          onClose={() => setShowUpdateModal(false)}
          onRechecked={(fresh) => setAppUpdateInfo(fresh)}
        />
      )}

      {showOnboardingModal && (
        <Suspense fallback={null}>
          <OnboardingModal
            onClose={() => {
              setShowOnboardingModal(false);
              setOnboardingDone(true);
              setMilestoneFlags(readMilestoneFlags());
            }}
          />
        </Suspense>
      )}

      {showMilestonesModal && (
        <Suspense fallback={null}>
          <MilestonesModal
            summary={milestoneSummary}
            onClose={() => setShowMilestonesModal(false)}
            onOpenOnboarding={() => setShowOnboardingModal(true)}
          />
        </Suspense>
      )}

      {showFeedbackModal && (
        <Suspense fallback={null}>
          <FeedbackModal
            appVersion={appUpdateInfo?.currentVersion}
            onClose={() => setShowFeedbackModal(false)}
          />
        </Suspense>
      )}

      {closePromptOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-[2px]"
          onMouseDown={() => setClosePromptOpen(false)}
        >
          <div
            onMouseDown={(e) => e.stopPropagation()}
            className="w-full max-w-[420px] rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xl"
          >
            <h3 className="text-[15px] font-semibold text-slate-900">
              {isZh ? '关闭 Phasor' : 'Close Phasor'}
            </h3>
            <p className="mt-2 text-[12.5px] leading-relaxed text-slate-600">
              {isZh
                ? '最小化到系统托盘会保持应用在后台继续运行，随时可从托盘重新打开；直接退出将关闭主窗口，后台运行中的 Agent 不受影响。'
                : 'Minimizing to the system tray keeps Phasor ready in the background; quitting closes the desktop window while background daemon runs remain preserved.'}
            </p>
            <label className="mt-3.5 flex cursor-pointer items-center gap-2 text-[12px] text-slate-600 select-none">
              <input
                type="checkbox"
                checked={rememberCloseChoice}
                onChange={(e) => setRememberCloseChoice(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
              />
              <span>{isZh ? '记住我的选择' : 'Remember my choice'}</span>
            </label>
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setClosePromptOpen(false)}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-[12.5px] font-medium text-slate-700 transition hover:bg-slate-50"
              >
                {isZh ? '取消' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => handleConfirmClose('quit')}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-[12.5px] font-medium text-slate-800 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
              >
                {isZh ? '直接退出' : 'Quit'}
              </button>
              <button
                type="button"
                onClick={() => handleConfirmClose('minimize')}
                className="rounded-xl bg-sky-600 px-3.5 py-1.5 text-[12.5px] font-semibold text-white shadow-xs transition hover:bg-sky-700"
              >
                {isZh ? '最小化到托盘' : 'Minimize to Tray'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
    </MotionConfig>
  );
}
