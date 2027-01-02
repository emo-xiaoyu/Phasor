import type { AgentId } from '@phasor/protocol';
import {
  ArrowLeft,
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
  Plus,
  Power,
  Radio,
  Search,
  Server,
  Settings,
  ShieldAlert,
  Terminal,
  Trophy,
  Users,
  X
} from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  lazy,
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react';
import { useShallow } from 'zustand/react/shallow';
import { type AppUpdateCheckInfo, api, connectWs, setStoredAccessToken } from './api';
import { AgentBrandIcon } from './components/AgentBrandIcon';
import { ApprovalDock } from './components/ApprovalDock';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FluidPillBar } from './components/FluidPillBar';
import type { MobileHomeTab } from './components/MobileAppHome';
import { PhasorLogo } from './components/PhasorLogo';
import { Sidebar } from './components/Sidebar';
import { useI18n } from './i18n';
import { registerBrowserPanelOpener, startBrowserBridgeClient } from './lib/browserBridge';
import {
  computeMilestones,
  isOnboardingCompleted,
  type MilestoneLocalFlags,
  patchMilestoneFlags,
  readMilestoneFlags
} from './lib/milestones';
import {
  drawerLeftVariants,
  modalBackdropVariants,
  modalPanelVariants,
  popoverDownVariants,
  SILK_EXIT_EASE,
  silkPanelSpring,
  viewTransitionVariants
} from './lib/motion';
import { isSettingsTab, type MainViewMode, parsePhasorDeepLink, usePhasorStore } from './store';

const ChatView = lazy(() => import('./components/ChatView').then((m) => ({ default: m.ChatView })));
const AgentGroupLobbyView = lazy(() =>
  import('./components/AgentGroupLobbyView').then((m) => ({ default: m.AgentGroupLobbyView }))
);
const MobileAppHome = lazy(() =>
  import('./components/MobileAppHome').then((m) => ({ default: m.MobileAppHome }))
);
const MobilePairGate = lazy(() =>
  import('./components/MobilePairGate').then((m) => ({ default: m.MobilePairGate }))
);
const DanmakuOverlay = lazy(() =>
  import('./components/DanmakuOverlay').then((m) => ({ default: m.DanmakuOverlay }))
);
const AppUpdateModal = lazy(() =>
  import('./components/AppUpdateModal').then((m) => ({ default: m.AppUpdateModal }))
);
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
const AgentAuthModal = lazy(() =>
  import('./components/settings/AgentAuthModal').then((m) => ({ default: m.AgentAuthModal }))
);
const StatusBarQuotaPopover = lazy(() =>
  import('./components/StatusBarQuotaPopover').then((m) => ({ default: m.StatusBarQuotaPopover }))
);
const ResourceMonitorPopover = lazy(() =>
  import('./components/ResourceMonitorPopover').then((m) => ({ default: m.ResourceMonitorPopover }))
);
const ArenaModal = lazy(() =>
  import('./components/ArenaModal').then((m) => ({ default: m.ArenaModal }))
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
const MobileDownloadModal = lazy(() =>
  import('./components/MobileDownloadModal').then((m) => ({ default: m.MobileDownloadModal }))
);
const CommandPaletteModal = lazy(() =>
  import('./components/CommandPaletteModal').then((m) => ({ default: m.CommandPaletteModal }))
);

function ViewFallback({ label }: { label: string }) {
  return (
    <div className="flex flex-1 items-center justify-center bg-[var(--surface-bg)] text-xs text-slate-400">
      <span>{label}</span>
    </div>
  );
}

/**
 * Defers lazy bundle loading until first open, then keeps the host mounted
 * so internal <AnimatePresence> exit animations always run to completion.
 */
function LazyEverMounted({
  active,
  fallback = null,
  children
}: {
  active: boolean;
  fallback?: ReactNode;
  children: ReactNode;
}) {
  const [everActive, setEverActive] = useState(active);
  useEffect(() => {
    if (active) setEverActive(true);
  }, [active]);
  if (!active && !everActive) return null;
  return <Suspense fallback={fallback}>{children}</Suspense>;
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
    inspectorWidth,
    inspectorMaximized,
    showInspector,
    showTerminal,
    showBotDock,
    showCreateModal,
    showAgentGroupLobby,
    showQuotaModal,
    showSettingsModal,
    authModalOpen,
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
      inspectorWidth: s.inspectorWidth,
      inspectorMaximized: s.inspectorMaximized,
      showInspector: s.showInspector,
      showTerminal: s.showTerminal,
      showBotDock: s.showBotDock,
      showCreateModal: s.showCreateModal,
      showAgentGroupLobby: s.showAgentGroupLobby,
      showQuotaModal: s.showQuotaModal,
      showSettingsModal: s.showSettingsModal,
      authModalOpen: Boolean(s.authModalState?.open),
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
      changedCount: s.selectedTaskId
        ? (s.diffByTask[s.selectedTaskId]?.changedFiles.length ?? 0)
        : 0,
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
    closeSettings,
    closeAuthModal,
    setShowCreateModal,
    openAgentGroupLobby,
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
      closeSettings: s.closeSettings,
      closeAuthModal: s.closeAuthModal,
      setShowCreateModal: s.setShowCreateModal,
      openAgentGroupLobby: s.openAgentGroupLobby,
      bootstrap: s.bootstrap,
      refreshResources: s.refreshResources,
      applyWsEvent: s.applyWsEvent,
      connectRuntimeTarget: s.connectRuntimeTarget,
      selectRuntimeTarget: s.selectRuntimeTarget
    }))
  );
  const resourceSnapshot = usePhasorStore((s) => s.resourceSnapshot);
  const showResourceStatusBar = usePhasorStore(
    (s) => s.settings.resources?.showStatusBar !== false
  );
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
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)').matches : false
  );
  const [mobileScreen, setMobileScreen] = useState<'home' | 'chat' | 'board' | 'canvas'>('home');
  const [mobileHomeTab, setMobileHomeTab] = useState<MobileHomeTab>('tasks');
  const prevTaskCountRef = useRef<number>(tasks.length);

  useEffect(() => {
    const prev = prevTaskCountRef.current;
    prevTaskCountRef.current = tasks.length;
    if (isMobileViewport && prev > 0 && tasks.length > prev) {
      setMobileScreen('chat');
    }
  }, [tasks.length, isMobileViewport]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = (e: MediaQueryListEvent) => setIsMobileViewport(e.matches);
    setIsMobileViewport(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  const [authState, setAuthState] = useState<
    'checking' | 'authenticated' | 'required' | 'unreachable'
  >('checking');
  const [authRemoteAvailable, setAuthRemoteAvailable] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authRetryTick, setAuthRetryTick] = useState(0);
  const [appUpdateInfo, setAppUpdateInfo] = useState<AppUpdateCheckInfo | null>(null);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [showOnboardingModal, setShowOnboardingModal] = useState(false);
  const [showMilestonesModal, setShowMilestonesModal] = useState(false);
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [showMobileDownloadModal, setShowMobileDownloadModal] = useState(false);
  const [showArenaModal, setShowArenaModal] = useState(false);
  const [milestoneFlags, setMilestoneFlags] = useState<MilestoneLocalFlags>(() =>
    readMilestoneFlags()
  );
  const [onboardingDone, setOnboardingDone] = useState<boolean>(() => isOnboardingCompleted());

  useEffect(() => {
    if (authState !== 'authenticated') return;
    const isRemoteWebClient =
      typeof window !== 'undefined' &&
      !window.phasorDesktop?.isElectron &&
      window.location.hostname !== '127.0.0.1' &&
      window.location.hostname !== 'localhost';
    if (isRemoteWebClient) return;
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

  const handleUpdateCheckedFromMenu = (info: AppUpdateCheckInfo, openModalIfAvailable: boolean) => {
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
      setAuthState('checking');
      try {
        const params = new URLSearchParams(window.location.search);
        const pairCode = params.get('pair')?.trim();
        if (pairCode) {
          try {
            const res = await api.exchangePairingCode(pairCode, navigator.userAgent.slice(0, 220));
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
                err instanceof Error ? err.message : 'Pairing code expired or already used.'
              );
              setAuthRemoteAvailable(true);
              setAuthState('required');
            }
            return;
          }
        }

        const status = await api.getAuthStatus();
        if (cancelled) return;
        setAuthRemoteAvailable(status.remoteAccessAvailable ?? status.allowLanAccess);
        setAuthState(status.authenticated ? 'authenticated' : 'required');
      } catch (err) {
        if (cancelled) return;
        const isLocalDesktop =
          Boolean(window.phasorDesktop?.isElectron) ||
          window.location.hostname === '127.0.0.1' ||
          window.location.hostname === 'localhost';
        if (isLocalDesktop) {
          setAuthState('authenticated');
        } else {
          setAuthError(err instanceof Error ? err.message : null);
          setAuthState('unreachable');
        }
      }
    };
    void initAuth();
    return () => {
      cancelled = true;
    };
  }, [authRetryTick]);

  // Initial bootstrap + pending desktop wake intent drain runs below after navigation helpers are defined

  useEffect(() => {
    if (authState !== 'authenticated') return;
    void targetConnectionVersion;
    const disconnect = connectWs(applyWsEvent, setConnected, () => {
      void bootstrap();
      void refreshResources();
    });
    // Only attach the built-in browser automation bridge on Electron desktop so remote phones never hijack it
    const isElectronDesktop = Boolean(window.phasorDesktop?.isElectron);
    const stopBridge = isElectronDesktop ? startBrowserBridgeClient() : () => {};
    if (isElectronDesktop) {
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
    }
    return () => {
      disconnect();
      stopBridge();
      if (isElectronDesktop) {
        registerBrowserPanelOpener(null);
      }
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
      void api
        .listQuotas()
        .then((quotas) => usePhasorStore.setState({ quotas }))
        .catch(() => {});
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
    void sidebarTab;
    void showCreateModal;
    void showSettingsModal;
    setMobileSidebarOpen(false);
  }, [selectedTaskId, sidebarTab, showCreateModal, showSettingsModal]);

  useEffect(() => {
    document.documentElement.dataset.theme = settingsGeneral.surfaceTheme;
    document.documentElement.dataset.density = settingsGeneral.uiDensity;
    document.documentElement.dataset.laser = settingsGeneral.laserIntensity;
  }, [settingsGeneral]);

  // Apply active community plugin theme CSS custom properties dynamically
  const pluginsRevision = usePhasorStore((s) => s.pluginsRevision);
  useEffect(() => {
    const activeThemeKey = settingsGeneral.activePluginThemeId ?? null;
    const MANAGED_TOKENS = [
      '--surface-bg',
      '--surface-rail',
      '--surface-inspector',
      '--surface-panel',
      '--surface-card',
      '--surface-elevated',
      '--surface-subtle',
      '--surface-hover',
      '--border-subtle',
      '--border-strong',
      '--ink-1',
      '--ink-2',
      '--ink-3',
      '--ink-4',
      '--control-primary',
      '--control-primary-fg',
      '--phasor-accent',
      '--phasor-accent-soft',
      '--phasor-accent-border',
      '--user-bubble-bg',
      '--user-bubble-fg',
      '--user-bubble-border',
      '--status-ok',
      '--status-warn',
      '--status-err'
    ];
    const clearTokens = () => {
      for (const k of MANAGED_TOKENS) {
        document.documentElement.style.removeProperty(k);
      }
      delete document.documentElement.dataset.pluginTheme;
    };
    if (!activeThemeKey) {
      clearTokens();
      return;
    }
    let cancelled = false;
    void api
      .listPluginThemes()
      .then((themes) => {
        if (cancelled) return;
        const found = themes.find((t) => t.key === activeThemeKey);
        if (!found) {
          clearTokens();
          return;
        }
        clearTokens();
        document.documentElement.dataset.pluginTheme = found.key;
        for (const [k, v] of Object.entries(found.tokens)) {
          if (k.startsWith('--') && typeof v === 'string' && v.trim()) {
            document.documentElement.style.setProperty(k, v.trim());
          }
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [settingsGeneral.activePluginThemeId, pluginsRevision]);

  const [showCommandPalette, setShowCommandPalette] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowCommandPalette((v) => !v);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'n') {
        const target = e.target as HTMLElement | null;
        const isEditable =
          target &&
          (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
        if (!isEditable) {
          e.preventDefault();
          closeSettings();
          closeAuthModal();
          setShowCreateModal(true);
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key === '`') {
        e.preventDefault();
        setShowTerminal(!usePhasorStore.getState().showTerminal);
      } else if ((e.metaKey || e.ctrlKey) && e.key === ',') {
        e.preventDefault();
        const st = usePhasorStore.getState();
        if (st.showSettingsModal && !st.authModalState?.open) {
          closeSettings();
        } else {
          openSettings();
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key === '.') {
        e.preventDefault();
        const nextOpen = !usePhasorStore.getState().showBotDock;
        if (nextOpen) {
          closeSettings();
          closeAuthModal();
        }
        setShowBotDock(nextOpen);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    setShowCreateModal,
    setShowTerminal,
    setShowBotDock,
    openSettings,
    closeSettings,
    closeAuthModal
  ]);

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
    () => (openQuotaAgentId ? (agents.find((a) => a.id === openQuotaAgentId) ?? null) : null),
    [agents, openQuotaAgentId]
  );

  const mainPaneResetKey = `${viewMode}:${sidebarTab}:${botDockTab}:${selectedTaskId ?? ''}`;

  const isMacElectron =
    typeof window !== 'undefined' &&
    Boolean(window.phasorDesktop?.isElectron && window.phasorDesktop?.platform === 'darwin');
  const reducedMotionMode = settingsGeneral.laserIntensity === 'off' ? 'always' : 'user';

  const [closePromptOpen, setClosePromptOpen] = useState(false);
  const [rememberCloseChoice, setRememberCloseChoice] = useState(false);
  const settingsMiniHud = usePhasorStore((s) => s.settings.miniHud);
  const selectTask = usePhasorStore((s) => s.selectTask);
  const selectBotTarget = usePhasorStore((s) => s.selectBotTarget);

  useEffect(() => {
    const desktop = window.phasorDesktop;
    if (!desktop?.syncMiniHudConfig || !settingsMiniHud) return;
    void desktop.syncMiniHudConfig({
      visibility: settingsMiniHud.visibility,
      edge: settingsMiniHud.edge,
      edgeOffsetPercent: settingsMiniHud.edgeOffsetPercent,
      formFactor: settingsMiniHud.formFactor,
      displayId: settingsMiniHud.displayId ?? null,
      scale: settingsMiniHud.scale,
      agentCount: settingsMiniHud.visibleAgents?.length ?? 6
    });
  }, [
    settingsMiniHud?.visibility,
    settingsMiniHud?.edge,
    settingsMiniHud?.edgeOffsetPercent,
    settingsMiniHud?.formFactor,
    settingsMiniHud?.displayId,
    settingsMiniHud?.scale,
    settingsMiniHud?.visibleAgents?.length
  ]);

  useEffect(() => {
    const desktop = window.phasorDesktop;
    if (!desktop?.setMiniHudGlobalHotkey || !settingsMiniHud) return;
    void desktop.setMiniHudGlobalHotkey(
      Boolean(settingsMiniHud.hotkeyEnabled),
      settingsMiniHud.hotkeyAccelerator || 'Alt+Shift+H'
    );
  }, [settingsMiniHud?.hotkeyEnabled, settingsMiniHud?.hotkeyAccelerator]);

  const initialBootstrapDoneRef = useRef(false);
  const queuedDeepLinksBeforeBootRef = useRef<string[]>([]);

  const dismissBlockingModals = useCallback(() => {
    closeSettings();
    closeAuthModal();
    setShowCreateModal(false);
    setShowBotDock(false);
    setShowCommandPalette(false);
    setShowArenaModal(false);
    setShowOnboardingModal(false);
    setShowMilestonesModal(false);
    setShowFeedbackModal(false);
    setShowMobileDownloadModal(false);
    setShowUpdateModal(false);
  }, [closeSettings, closeAuthModal, setShowCreateModal, setShowBotDock]);

  const applyMiniHudNavigate = useCallback(
    (payload: {
      taskId?: string | null;
      botGroupId?: string | null;
      openSettingsTab?: string | null;
      openArena?: boolean;
    }) => {
      if (payload.openArena) {
        closeSettings();
        closeAuthModal();
        setShowCreateModal(false);
        setShowCommandPalette(false);
        setShowArenaModal(true);
        return;
      }
      if (payload.openSettingsTab && isSettingsTab(payload.openSettingsTab)) {
        closeAuthModal();
        setShowCreateModal(false);
        setShowCommandPalette(false);
        setShowArenaModal(false);
        openSettings(payload.openSettingsTab);
        return;
      }
      if (payload.botGroupId) {
        closeSettings();
        closeAuthModal();
        setShowCreateModal(false);
        setShowCommandPalette(false);
        setShowArenaModal(false);
        selectBotTarget({ kind: 'group', id: payload.botGroupId });
        return;
      }
      if (payload.taskId) {
        dismissBlockingModals();
        void selectTask(payload.taskId);
        setViewMode('chat');
      }
    },
    [
      openSettings,
      closeSettings,
      closeAuthModal,
      setShowCreateModal,
      selectTask,
      selectBotTarget,
      setViewMode,
      dismissBlockingModals
    ]
  );

  const executeDeepLinkNavigation = useCallback(
    (rawUrl: string) => {
      const parsed = parsePhasorDeepLink(rawUrl);
      if (!parsed) return;
      if (parsed.openSettings) {
        closeAuthModal();
        setShowCreateModal(false);
        setShowCommandPalette(false);
        setShowArenaModal(false);
        openSettings(parsed.settingsTab);
        return;
      }
      if (parsed.taskId) {
        dismissBlockingModals();
        void selectTask(parsed.taskId);
        setViewMode('chat');
      }
    },
    [
      openSettings,
      closeAuthModal,
      setShowCreateModal,
      selectTask,
      setViewMode,
      dismissBlockingModals
    ]
  );

  const handleIncomingDeepLink = useCallback(
    async (rawUrl: string) => {
      const parsed = parsePhasorDeepLink(rawUrl);
      if (!parsed) return;
      if (parsed.pairCode) {
        try {
          const res = await api.exchangePairingCode(
            parsed.pairCode,
            navigator.userAgent.slice(0, 220)
          );
          setStoredAccessToken(res.accessToken);
          setAuthError(null);
          setAuthState('authenticated');
        } catch (err) {
          setAuthError(
            err instanceof Error ? err.message : 'Pairing code expired or already used.'
          );
          setAuthRemoteAvailable(true);
          setAuthState('required');
          return;
        }
      }
      if (parsed.taskId || parsed.openSettings) {
        if (initialBootstrapDoneRef.current) {
          executeDeepLinkNavigation(rawUrl);
        } else {
          queuedDeepLinksBeforeBootRef.current.push(rawUrl);
        }
      }
    },
    [executeDeepLinkNavigation]
  );

  useEffect(() => {
    if (authState !== 'authenticated') {
      initialBootstrapDoneRef.current = false;
      return;
    }
    let cancelled = false;
    const runInitialBoot = async () => {
      await bootstrap();
      if (cancelled) return;
      initialBootstrapDoneRef.current = true;

      const earlyLinks = queuedDeepLinksBeforeBootRef.current.splice(0);
      for (const link of earlyLinks) {
        executeDeepLinkNavigation(link);
      }

      const pending = await window.phasorDesktop?.consumePendingDesktopIntents?.();
      if (cancelled || !pending) return;
      if (Array.isArray(pending.deepLinks)) {
        for (const link of pending.deepLinks) {
          await handleIncomingDeepLink(link);
        }
      }
      if (pending.miniHudNavigate) {
        applyMiniHudNavigate(pending.miniHudNavigate);
      }
      if (pending.voiceHotkey) {
        dismissBlockingModals();
        setViewMode('chat');
        usePhasorStore.setState({ pendingVoiceHotkey: true });
      }
    };
    void runInitialBoot();
    void refreshResources();
    return () => {
      cancelled = true;
    };
  }, [
    authState,
    bootstrap,
    refreshResources,
    applyMiniHudNavigate,
    executeDeepLinkNavigation,
    handleIncomingDeepLink,
    dismissBlockingModals,
    setViewMode
  ]);

  useEffect(() => {
    const desktop = window.phasorDesktop;
    if (!desktop?.onMiniHudNavigate) return;
    return desktop.onMiniHudNavigate((payload) => {
      applyMiniHudNavigate(payload);
    });
  }, [applyMiniHudNavigate]);

  useEffect(() => {
    const desktop = window.phasorDesktop;
    if (!desktop?.onDeepLink) return;
    return desktop.onDeepLink((url) => {
      void handleIncomingDeepLink(url);
    });
  }, [handleIncomingDeepLink]);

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
      <div className="flex h-dvh w-screen items-center justify-center bg-[var(--surface-bg)] text-xs text-slate-500">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-sky-600" />
        <span>{isZh ? '正在校验工作台连接...' : 'Connecting to Phasor...'}</span>
      </div>
    );
  }

  if (authState === 'unreachable') {
    return (
      <div className="flex min-h-dvh w-screen items-center justify-center bg-[var(--surface-bg)] px-4 py-8 text-slate-900">
        <div className="w-full max-w-sm rounded-3xl border border-slate-200/90 bg-[var(--surface-card)] p-6 text-center shadow-xl">
          <div className="flex justify-center">
            <PhasorLogo size={44} />
          </div>
          <h1 className="mt-3 text-base font-bold text-slate-900">
            {isZh ? '暂时无法连接桌面端 Phasor' : 'Unable to Reach Desktop Phasor'}
          </h1>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
            {isZh
              ? '请确认桌面端 Phasor 正在运行，且局域网或外网 HTTPS 隧道处于开启状态。'
              : 'Make sure Phasor is running on your desktop and that LAN access or your HTTPS tunnel is active.'}
          </p>
          {authError && (
            <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 font-mono text-[10.5px] text-rose-700">
              {authError}
            </div>
          )}
          <button
            type="button"
            onClick={() => setAuthRetryTick((n) => n + 1)}
            className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--control-primary)] py-2.5 text-xs font-semibold text-[var(--control-primary-fg)] transition hover:opacity-92"
          >
            <span>{isZh ? '重新连接' : 'Retry Connection'}</span>
          </button>
        </div>
      </div>
    );
  }

  if (authState === 'required') {
    return (
      <Suspense fallback={null}>
        <MobilePairGate
          remoteAccessAvailable={authRemoteAvailable}
          initialError={authError}
          onAuthenticated={() => {
            setAuthError(null);
            setAuthState('authenticated');
          }}
        />
      </Suspense>
    );
  }

  return (
    <MotionConfig reducedMotion={reducedMotionMode}>
      <div
        className={`flex h-dvh w-screen flex-col overflow-hidden text-slate-900 ${
          isMacElectron ? 'bg-transparent' : 'bg-[var(--surface-bg)]'
        }`}
      >
        {/* Minimal Porcelain Frame Top Bar (Desktop Only — Mobile uses dedicated App-first headers) */}
        <header
          className={`apple-drag-region hidden min-h-11 shrink-0 items-center justify-between gap-1.5 pt-[env(safe-area-inset-top)] pr-2 sm:gap-2 sm:pr-3.5 md:flex ${
            isMacElectron ? 'pl-[82px]' : 'pl-2 sm:pl-3.5'
          }`}
        >
          <div className="apple-no-drag flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen((v) => !v)}
              aria-label="Toggle navigation sidebar"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-black/[0.05] md:hidden"
            >
              {mobileSidebarOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
            <div className="flex items-center gap-1.5 sm:gap-2">
              <PhasorLogo size={22} />
              <span className="hidden text-[13.5px] font-semibold tracking-tight text-slate-900 min-[420px]:inline">
                Phasor
              </span>
            </div>

            {/* RuntimeTarget Switcher Pill */}
            <div className="relative hidden sm:block">
              <button
                type="button"
                onClick={() => setShowTargetMenu((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                  activeTargetId !== 'local'
                    ? 'bg-[var(--surface-card)] text-slate-800 ring-[0.5px] ring-[var(--phasor-accent-border)] shadow-2xs hover:bg-sky-50/60'
                    : 'bg-[var(--surface-subtle)]/85 text-slate-600 ring-[0.5px] ring-[var(--border-subtle)] hover:bg-[var(--surface-card)] hover:text-slate-900'
                }`}
                title={t.settings.remoteTab.targetsTitle}
              >
                {switchingTargetId ? (
                  <Loader2 className="h-3 w-3 animate-spin text-slate-600" />
                ) : activeTargetId !== 'local' ? (
                  <Server className="h-3 w-3 text-sky-600" />
                ) : (
                  <Cpu className="h-3 w-3 text-slate-400" />
                )}
                <span className="max-w-32 truncate">
                  {activeTargetEntry && activeTargetEntry.target.kind !== 'local'
                    ? activeTargetEntry.target.label
                    : t.settings.remoteTab.localLabel}
                </span>
                <ChevronDown className="h-3 w-3 opacity-50" />
              </button>

              <AnimatePresence>
                {showTargetMenu && (
                  <div key="runtime-target-menu-layer">
                    <button
                      type="button"
                      aria-label="Close runtime target menu"
                      onClick={() => setShowTargetMenu(false)}
                      className="fixed inset-0 z-40 cursor-default"
                    />
                    <motion.div
                      variants={popoverDownVariants}
                      initial="hidden"
                      animate="visible"
                      exit="exit"
                      style={{ transformOrigin: 'top left' }}
                      className="absolute top-full left-0 z-50 mt-1.5 w-64 rounded-2xl border border-slate-200/90 bg-[var(--surface-card)] p-1.5 shadow-xl"
                    >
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
                    </motion.div>
                  </div>
                )}
              </AnimatePresence>
            </div>
          </div>

          {/* Segmented View Switcher + Prominent Agent Group Chat Entry */}
          <div className="apple-no-drag flex shrink-0 items-center gap-2">
            <nav aria-label="Main Views" className="shrink-0">
              <FluidPillBar
                groupId="main-views"
                variant="header"
                value={viewMode}
                onChange={(id) => setViewMode(id)}
                buttonClassName="px-2 py-1 text-[11.5px] sm:px-3 sm:text-[12px]"
                options={viewTabs.map((tab) => {
                  const Icon = tab.icon;
                  const active = viewMode === tab.id && !showAgentGroupLobby;
                  return {
                    id: tab.id,
                    label: (
                      <>
                        <Icon
                          strokeWidth={1.75}
                          className={`h-3.5 w-3.5 ${active ? 'text-[var(--phasor-accent)]' : 'text-slate-400'}`}
                        />
                        <span className="hidden sm:inline">{tab.label}</span>
                      </>
                    )
                  };
                })}
              />
            </nav>

            <button
              type="button"
              onClick={() => openAgentGroupLobby()}
              title={t.botFleet.agentGroup.newGroupLongBtn}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-[11.5px] font-semibold transition sm:px-3 sm:text-[12px] ${
                showAgentGroupLobby
                  ? 'bg-sky-600 text-white shadow-xs ring-1 ring-sky-600'
                  : 'border border-sky-200/90 bg-sky-50/80 text-sky-800 shadow-2xs hover:border-sky-300 hover:bg-sky-100/80 hover:text-sky-950'
              }`}
            >
              <Users
                strokeWidth={1.9}
                className={`h-3.5 w-3.5 shrink-0 ${showAgentGroupLobby ? 'text-white' : 'text-sky-600'}`}
              />
              <span className="hidden sm:inline">{t.botFleet.agentGroup.navBtn}</span>
            </button>
          </div>

          {/* Right Controls — Quiet Unified Porcelain Actions */}
          <div className="apple-no-drag flex min-w-0 shrink-0 items-center gap-1 text-xs">
            {!connected && (
              <div
                title={t.app.offline}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-rose-200/90 bg-rose-50 px-2.5 py-0.5 text-[11px] font-medium text-rose-700"
              >
                <Radio className="h-3 w-3 shrink-0" />
                <span className="hidden sm:inline">{t.app.offline}</span>
              </div>
            )}

            {approvalsCount > 0 && (
              <div className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-amber-300/90 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 sm:gap-1.5 sm:px-2.5">
                <ShieldAlert className="h-3.5 w-3.5 shrink-0 animate-pulse text-amber-600" />
                <span className="hidden sm:inline">{t.app.pendingApprovals}</span>
                <span>({approvalsCount})</span>
              </div>
            )}

            {appUpdateInfo?.updateAvailable && appUpdateInfo.latestVersion && (
              <button
                type="button"
                onClick={() => setShowUpdateModal(true)}
                title={`${t.app.updateModalTitle} (v${appUpdateInfo.latestVersion})`}
                className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[var(--surface-card)] px-2.5 py-1 text-[11px] font-medium text-slate-800 ring-[0.5px] ring-[var(--border-subtle)] shadow-2xs transition hover:bg-emerald-50/70 sm:inline-flex"
              >
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600" />
                <span>v{appUpdateInfo.latestVersion}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              title={t.board.newTask}
              aria-label={t.board.newTask}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--control-primary)] text-[var(--control-primary-fg)] shadow-2xs transition active:scale-95 md:hidden"
            >
              <Plus strokeWidth={2} className="h-4 w-4" />
            </button>

            <div
              className={`inline-flex shrink-0 items-center overflow-hidden rounded-lg transition ${
                botEnabled
                  ? 'bg-[var(--surface-card)]/90 text-slate-800 ring-[0.5px] ring-[var(--border-subtle)] shadow-2xs'
                  : 'text-slate-600 hover:bg-black/[0.04]'
              }`}
            >
              <button
                type="button"
                onClick={() => setShowBotDock(!showBotDock)}
                title={t.app.openBotDock}
                className="inline-flex h-8 items-center gap-1.5 px-2 py-1 text-[12px] font-medium transition hover:text-slate-950 sm:h-auto"
              >
                <span className="relative flex items-center">
                  <Bot
                    strokeWidth={1.75}
                    className={`h-3.5 w-3.5 ${botEnabled ? 'text-slate-700' : 'text-slate-500'}`}
                  />
                  {botEnabled && (
                    <span className="absolute -top-0.5 -right-0.5 h-1.5 w-1.5 rounded-full bg-emerald-600" />
                  )}
                </span>
                <span className="hidden min-[1180px]:inline">
                  {botEnabled ? t.app.botOn : t.app.bot}
                </span>
                {botActiveAlertsCount > 0 && (
                  <span className="rounded-full bg-emerald-600 px-1.5 py-0 font-mono text-[9.5px] font-bold text-white">
                    {botActiveAlertsCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => void toggleBot(!botEnabled)}
                title={botEnabled ? t.botDock.disableBtn : t.botDock.enableBtn}
                className={`hidden border-l px-1.5 py-1 transition sm:inline-flex ${
                  botEnabled
                    ? 'border-[var(--border-subtle)] text-emerald-700 hover:bg-emerald-500/10'
                    : 'border-black/[0.06] text-slate-400 hover:text-slate-700'
                }`}
              >
                <Power className="h-3 w-3" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowCommandPalette(true)}
              title={
                isZh ? '全局命令面板与全文搜索 (Ctrl + K)' : 'Command Palette & Search (Ctrl + K)'
              }
              className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[var(--surface-subtle)]/90 px-2 py-1 text-[11.5px] font-medium text-slate-600 ring-[0.5px] ring-[var(--border-subtle)] transition hover:bg-[var(--surface-card)] hover:text-slate-950 sm:inline-flex"
            >
              <Search strokeWidth={1.75} className="h-3.5 w-3.5 shrink-0 text-slate-500" />
              <span className="hidden min-[1240px]:inline">{isZh ? '搜索' : 'Search'}</span>
              <kbd className="rounded bg-[var(--surface-card)] px-1 py-0 font-mono text-[10px] text-slate-400 ring-[0.5px] ring-[var(--border-subtle)]">
                ⌘K
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => setShowArenaModal(true)}
              title={t.app.openArena}
              className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-1 text-[12px] font-medium text-slate-600 transition hover:bg-black/[0.045] hover:text-slate-950 sm:inline-flex"
            >
              <Trophy strokeWidth={1.75} className="h-3.5 w-3.5 shrink-0 text-slate-500" />
              <span className="hidden min-[1240px]:inline">{t.app.arena}</span>
            </button>

            <button
              type="button"
              onClick={() => openSettings('quotas')}
              title={t.app.quotas}
              className={`hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-1 text-[12px] font-medium transition sm:inline-flex ${
                exhaustedCount > 0
                  ? 'bg-rose-500/10 text-rose-700 ring-[0.5px] ring-rose-500/20 hover:bg-rose-500/15'
                  : 'text-slate-600 hover:bg-black/[0.045] hover:text-slate-950'
              }`}
            >
              <Gauge strokeWidth={1.75} className="h-3.5 w-3.5 shrink-0 text-slate-500" />
              <span className="hidden min-[1240px]:inline">{t.app.quotas}</span>
              <span className="font-mono text-[11px] text-slate-400">{quotas.length}</span>
            </button>

            <button
              type="button"
              onClick={toggleLocale}
              title="Switch Language / 切换语言"
              className="hidden h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 text-[11.5px] font-medium text-slate-500 transition hover:bg-black/[0.045] hover:text-slate-900 sm:inline-flex"
            >
              <Languages strokeWidth={1.75} className="h-3.5 w-3.5 shrink-0" />
              <span>{t.app.langSwitch}</span>
            </button>

            <button
              type="button"
              onClick={() => openSettings()}
              title={`${t.app.settings} (Ctrl + ,)`}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:bg-black/[0.045] hover:text-slate-900 sm:h-7 sm:w-7"
            >
              <Settings strokeWidth={1.75} className="h-4 w-4 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => setShowInspector(!showInspector)}
              title={showInspector ? t.app.hideInspector : t.app.showInspector}
              className={`hidden h-7 w-7 shrink-0 items-center justify-center rounded-lg transition md:inline-flex ${
                showInspector
                  ? 'bg-[var(--surface-card)] text-slate-900 ring-[0.5px] ring-[var(--border-subtle)] shadow-2xs'
                  : 'text-slate-500 hover:bg-black/[0.045] hover:text-slate-900'
              }`}
            >
              {showInspector ? (
                <PanelRightClose strokeWidth={1.75} className="h-4 w-4" />
              ) : (
                <PanelRightOpen strokeWidth={1.75} className="h-4 w-4" />
              )}
            </button>
          </div>
        </header>

        {/* Main 3-Pane Workspace: Seamless Shell Sidebar + Inset Rounded Porcelain Canvas */}
        <div className="relative flex flex-1 overflow-hidden">
          <div className="hidden h-full md:flex">
            <Sidebar
              milestoneSummary={milestoneSummary}
              updateAvailable={Boolean(appUpdateInfo?.updateAvailable)}
              onOpenMilestones={() => setShowMilestonesModal(true)}
              onOpenFeedback={() => setShowFeedbackModal(true)}
              onOpenOnboarding={() => setShowOnboardingModal(true)}
              onOpenMobileDownload={() => setShowMobileDownloadModal(true)}
              onUpdateChecked={handleUpdateCheckedFromMenu}
            />
          </div>
          <AnimatePresence>
            {mobileSidebarOpen && (
              <div key="mobile-sidebar-drawer" className="fixed inset-0 z-50 flex md:hidden">
                <motion.button
                  type="button"
                  aria-label="Close sidebar"
                  variants={modalBackdropVariants}
                  initial="hidden"
                  animate="visible"
                  exit="exit"
                  onClick={() => setMobileSidebarOpen(false)}
                  className="fixed inset-0 bg-slate-900/35 backdrop-blur-[1px]"
                />
                <motion.div
                  variants={drawerLeftVariants}
                  initial="hidden"
                  animate="visible"
                  exit="exit"
                  className="relative z-10 flex h-full max-w-[88vw] bg-[var(--surface-bg)] shadow-2xl"
                >
                  <Sidebar
                    mobileDrawer
                    onCloseDrawer={() => setMobileSidebarOpen(false)}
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
                    onOpenMobileDownload={() => {
                      setMobileSidebarOpen(false);
                      setShowMobileDownloadModal(true);
                    }}
                    onUpdateChecked={handleUpdateCheckedFromMenu}
                  />
                </motion.div>
              </div>
            )}
          </AnimatePresence>

          {/* Inset Porcelain Sheet */}
          <div className="phasor-inset-canvas flex min-w-0 flex-1 overflow-hidden bg-[var(--surface-card)] md:mr-2 md:mb-0.5 md:rounded-2xl">
            <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
              {isMobileViewport && mobileScreen === 'home' ? (
                <Suspense fallback={<ViewFallback label={t.app.loadingView} />}>
                  <MobileAppHome
                    activeTab={mobileHomeTab}
                    onSelectTab={setMobileHomeTab}
                    onOpenTask={(taskId) => {
                      usePhasorStore.getState().setSidebarTab('tasks');
                      setViewMode('chat');
                      void usePhasorStore.getState().selectTask(taskId);
                      setMobileScreen('chat');
                    }}
                    onOpenDesktopView={(mode) => {
                      setViewMode(mode);
                      setMobileScreen(mode);
                    }}
                  />
                </Suspense>
              ) : (
                <>
                  {isMobileViewport && (mobileScreen === 'board' || mobileScreen === 'canvas') && (
                    <div className="flex shrink-0 items-center justify-between border-b border-slate-200/80 bg-white/95 px-3 pt-[max(0.55rem,env(safe-area-inset-top))] pb-2">
                      <button
                        type="button"
                        onClick={() => setMobileScreen('home')}
                        className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-800"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        <span>{isZh ? '返回' : 'Back'}</span>
                      </button>
                      <span className="text-xs font-bold text-slate-900">
                        {mobileScreen === 'board' ? t.app.tabs.board : t.app.tabs.canvas}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowCreateModal(true)}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-slate-900 text-white"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                  <main className="relative flex flex-1 overflow-hidden">
                    <ErrorBoundary scope="pane" resetKey={mainPaneResetKey}>
                      <Suspense fallback={<ViewFallback label={t.app.loadingView} />}>
                        <AnimatePresence mode="popLayout" initial={false}>
                          {viewMode === 'chat' && (
                            <motion.div
                              key={
                                showAgentGroupLobby
                                  ? 'view-agent-group-lobby'
                                  : sidebarTab === 'bot'
                                    ? botDockTab === 'chat'
                                      ? 'view-bot-fleet'
                                      : 'view-bot'
                                    : 'view-chat'
                              }
                              variants={viewTransitionVariants}
                              initial="initial"
                              animate="animate"
                              exit="exit"
                              className="flex h-full w-full flex-1 overflow-hidden"
                            >
                              {showAgentGroupLobby ? (
                                <AgentGroupLobbyView />
                              ) : sidebarTab === 'bot' && !isMobileViewport ? (
                                botDockTab === 'chat' ? (
                                  <BotFleetWorkspace />
                                ) : (
                                  <BotWorkspaceView />
                                )
                              ) : (
                                <ChatView
                                  onMobileBack={
                                    isMobileViewport ? () => setMobileScreen('home') : undefined
                                  }
                                />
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
                              className="flex h-full w-full flex-1 overflow-hidden"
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
                              className="flex h-full w-full flex-1 overflow-hidden"
                            >
                              <CanvasView />
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </Suspense>
                    </ErrorBoundary>
                  </main>
                  {!isMobileViewport && (
                    <LazyEverMounted active={showTerminal}>
                      <ErrorBoundary scope="pane">
                        <TerminalDrawer />
                      </ErrorBoundary>
                    </LazyEverMounted>
                  )}
                </>
              )}
            </div>
            <AnimatePresence initial={false}>
              {showInspector && (
                <motion.div
                  key="inspector-panel-wrap"
                  data-inspector-shell="true"
                  initial={isMobileViewport ? { opacity: 0, y: 18 } : { width: 0, opacity: 0 }}
                  animate={
                    isMobileViewport
                      ? { opacity: 1, y: 0 }
                      : {
                          width: inspectorMaximized ? '70vw' : inspectorWidth,
                          opacity: 1
                        }
                  }
                  exit={
                    isMobileViewport
                      ? {
                          opacity: 0,
                          y: 14,
                          transition: { duration: 0.14, ease: SILK_EXIT_EASE }
                        }
                      : {
                          width: 0,
                          opacity: 0,
                          transition: { duration: 0.17, ease: SILK_EXIT_EASE }
                        }
                  }
                  transition={silkPanelSpring}
                  className={`fixed inset-0 z-40 flex shrink-0 overflow-hidden bg-white md:static md:inset-auto md:z-auto md:bg-transparent ${
                    inspectorMaximized ? 'md:max-w-none' : 'md:max-w-[calc(100vw-640px)]'
                  }`}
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
        </div>

        <Suspense fallback={null}>
          <DanmakuOverlay />
        </Suspense>
        <AnimatePresence>
          {(computerBanner.recentlyActive || computerBanner.emergencyStopped) && (
            <motion.div
              key="computer-control-banner"
              initial={{ opacity: 0, y: -12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.96, transition: { duration: 0.12 } }}
              transition={silkPanelSpring}
              className="fixed top-3 left-1/2 z-50 -translate-x-1/2"
            >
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
            </motion.div>
          )}
        </AnimatePresence>
        <ApprovalDock />
        <LazyEverMounted active={showBotDock}>
          <BotAssistantDock />
        </LazyEverMounted>
        <LazyEverMounted active={showCreateModal}>
          <CreateTaskModal />
        </LazyEverMounted>
        <Suspense fallback={null}>
          <TaskDeleteModal />
        </Suspense>
        <LazyEverMounted active={showQuotaModal}>
          <QuotaModal />
        </LazyEverMounted>
        <LazyEverMounted active={showSettingsModal}>
          <SettingsModal />
        </LazyEverMounted>
        <LazyEverMounted active={authModalOpen}>
          <AgentAuthModal />
        </LazyEverMounted>
        <Suspense fallback={null}>
          <AnimatePresence mode="wait">
            {openQuotaAgent && (
              <StatusBarQuotaPopover
                key={`quota-pop-${openQuotaAgent.id}`}
                agent={openQuotaAgent}
                profiles={quotas.filter((q) => q.agentId === openQuotaAgent.id)}
                onClose={() => setOpenQuotaAgentId(null)}
              />
            )}
          </AnimatePresence>
        </Suspense>
        <Suspense fallback={null}>
          <AnimatePresence>
            {showResourcePopover && resourceSnapshot && (
              <ResourceMonitorPopover
                key="resource-monitor-popover"
                snapshot={resourceSnapshot}
                onRefresh={() => void refreshResources()}
                onClose={() => setShowResourcePopover(false)}
              />
            )}
          </AnimatePresence>
        </Suspense>

        {/* Seamless Shell Bottom Status & Workbench Dock Bar (Desktop Only — Mobile uses Home 3-Tab Bar & Chat Workbench Sheet) */}
        <footer className="hidden min-h-8 shrink-0 items-center justify-between gap-2 px-3 pb-[env(safe-area-inset-bottom)] text-[11px] text-slate-500 md:flex">
          <div className="hidden items-center gap-2 overflow-x-auto md:flex">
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
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-0.5 font-mono text-[10.5px] transition ${
                  resourceSnapshot.alerts.some((a) => a.level === 'critical')
                    ? 'bg-rose-500/10 text-rose-700 ring-[0.5px] ring-rose-500/20'
                    : resourceSnapshot.alerts.length > 0
                      ? 'bg-amber-500/10 text-amber-800 ring-[0.5px] ring-amber-500/20'
                      : showResourcePopover
                        ? 'bg-white text-slate-900 shadow-2xs ring-[0.5px] ring-slate-900/10'
                        : 'text-slate-500 hover:bg-black/[0.04] hover:text-slate-900'
                }`}
              >
                <Cpu className="h-3 w-3 shrink-0 text-slate-400" />
                <span>CPU {Math.round(resourceSnapshot.cpuPercent)}%</span>
                <span className="text-slate-300">·</span>
                <span>RAM {Math.round(resourceSnapshot.memoryPercent)}%</span>
                {resourceSnapshot.tasks.length > 0 && (
                  <>
                    <span className="text-slate-300">·</span>
                    <span className="text-slate-700">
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
                className="inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-0.5 text-[10.5px] font-medium text-slate-600 transition hover:bg-black/[0.04] hover:text-slate-900"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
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
                      : 'bg-slate-600';
                const isSelected = openQuotaAgentId === agent.id;
                return (
                  <button
                    key={agent.id}
                    type="button"
                    data-quota-chip-trigger="true"
                    onClick={() =>
                      setOpenQuotaAgentId((cur) => (cur === agent.id ? null : agent.id))
                    }
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-1.5 py-0.5 transition ${
                      isSelected
                        ? 'bg-white text-slate-900 shadow-2xs ring-[0.5px] ring-slate-900/10'
                        : 'hover:bg-black/[0.04] hover:text-slate-900'
                    }`}
                  >
                    <AgentBrandIcon agentId={agent.id} size={12} />
                    <span className="font-medium text-slate-600">{agent.label}</span>
                    {agent.liveQuotaPercent == null &&
                    agent.balanceInfo?.currency === 'credits' &&
                    agent.balanceInfo.usedAmount != null ? (
                      <span className="font-mono text-[10px] text-slate-500">
                        {agent.balanceInfo.usedAmount} {locale === 'zh' ? '积分' : 'pts'}
                      </span>
                    ) : (
                      <>
                        <span className="h-1 w-7 overflow-hidden rounded-full bg-black/[0.08]">
                          <span
                            className={`block h-full ${barColor}`}
                            style={{ width: `${usedPct}%` }}
                          />
                        </span>
                        <span className="font-mono text-[10px] text-slate-400">{displayPct}%</span>
                      </>
                    )}
                  </button>
                );
              })}
          </div>

          {/* Right-Side Built-in Workbench Dock Toggles — Unified Neutral Porcelain Pills */}
          <div className="grid w-full shrink-0 grid-cols-5 items-center gap-0.5 md:ml-auto md:flex md:w-auto md:justify-end">
            {[
              {
                id: 'files' as const,
                icon: FileCode2,
                label: isZh ? '文件' : 'Files',
                count: workspaceFileCount,
                highlightCount: false
              },
              {
                id: 'diff' as const,
                icon: GitBranch,
                label: 'Git',
                count: changedCount,
                highlightCount: changedCount > 0
              },
              {
                id: 'tree' as const,
                icon: GitFork,
                label: t.app.tabs.tree,
                shortLabel: isZh ? '过程' : 'Tree',
                count: treeNodeCount,
                highlightCount: false
              },
              {
                id: 'preview' as const,
                icon: Globe,
                label: isZh ? '浏览器' : 'Browser',
                shortLabel: isZh ? '预览' : 'Web',
                count: 0,
                highlightCount: false
              },
              {
                id: 'terminal' as const,
                icon: Terminal,
                label: isZh ? '终端' : 'Terminal',
                count: 0,
                highlightCount: false
              }
            ].map((item) => {
              const Icon = item.icon;
              const active = showInspector && inspectorPanels.includes(item.id);
              const isSoloActive = active && inspectorPanels.length === 1;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (typeof window !== 'undefined' && window.innerWidth < 768) {
                      if (
                        showInspector &&
                        inspectorPanels.length === 1 &&
                        inspectorPanels[0] === item.id
                      ) {
                        setShowInspector(false);
                      } else {
                        usePhasorStore.getState().soloInspectorPanel(item.id);
                      }
                    } else {
                      toggleInspectorDockTab(item.id);
                    }
                  }}
                  className={`relative inline-flex flex-col items-center justify-center gap-0.5 rounded-lg px-1.5 py-1 text-[10px] font-medium transition md:flex-row md:gap-1 md:rounded-md md:px-2 md:py-0.5 md:text-[11px] ${
                    active
                      ? isSoloActive
                        ? 'text-slate-950'
                        : 'bg-slate-100 text-slate-950 md:bg-white md:shadow-[0_1px_2px_rgba(15,23,42,0.08)] md:ring-[0.5px] md:ring-slate-900/10'
                      : 'text-slate-500 hover:bg-black/[0.045] hover:text-slate-900'
                  }`}
                >
                  {isSoloActive && (
                    <motion.span
                      layoutId="footer-inspector-dock-solo-pill"
                      transition={silkPanelSpring}
                      className="absolute inset-0 rounded-lg bg-slate-100 md:rounded-md md:bg-white md:shadow-[0_1px_2px_rgba(15,23,42,0.08)] md:ring-[0.5px] md:ring-slate-900/10"
                    />
                  )}
                  <Icon strokeWidth={1.75} className="relative z-10 h-4 w-4 md:h-3.5 md:w-3.5" />
                  <span className="relative z-10 truncate md:hidden">
                    {'shortLabel' in item ? item.shortLabel : item.label}
                  </span>
                  <span className="relative z-10 hidden md:inline">{item.label}</span>
                  {item.count > 0 && (
                    <span
                      className={`relative z-10 absolute top-0.5 right-1.5 rounded-full px-1 py-0 font-mono text-[9px] font-semibold md:static md:px-1.5 md:text-[9.5px] ${
                        item.highlightCount
                          ? 'bg-sky-500/15 text-sky-700'
                          : 'bg-black/[0.06] text-slate-600'
                      }`}
                    >
                      {item.count > 99 ? '99+' : item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </footer>

        {showUpdateModal && appUpdateInfo && (
          <Suspense fallback={null}>
            <AppUpdateModal
              updateInfo={appUpdateInfo}
              onClose={() => setShowUpdateModal(false)}
              onRechecked={(fresh) => setAppUpdateInfo(fresh)}
            />
          </Suspense>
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

        <Suspense fallback={null}>
          <AnimatePresence>
            {showMilestonesModal && (
              <MilestonesModal
                key="milestones-modal"
                summary={milestoneSummary}
                onClose={() => setShowMilestonesModal(false)}
                onOpenOnboarding={() => setShowOnboardingModal(true)}
              />
            )}
          </AnimatePresence>
        </Suspense>

        <Suspense fallback={null}>
          <AnimatePresence>
            {showFeedbackModal && (
              <FeedbackModal
                key="feedback-modal"
                appVersion={appUpdateInfo?.currentVersion}
                onClose={() => setShowFeedbackModal(false)}
              />
            )}
          </AnimatePresence>
        </Suspense>

        <Suspense fallback={null}>
          <AnimatePresence>
            {showMobileDownloadModal && (
              <MobileDownloadModal
                key="mobile-download-modal"
                onClose={() => setShowMobileDownloadModal(false)}
                onOpenRemotePairing={() => openSettings('channels')}
              />
            )}
          </AnimatePresence>
        </Suspense>

        <LazyEverMounted active={showCommandPalette}>
          <CommandPaletteModal
            open={showCommandPalette}
            onClose={() => setShowCommandPalette(false)}
          />
        </LazyEverMounted>

        <LazyEverMounted active={showArenaModal}>
          <ArenaModal open={showArenaModal} onClose={() => setShowArenaModal(false)} />
        </LazyEverMounted>

        <AnimatePresence>
          {closePromptOpen && (
            <motion.div
              key="close-prompt-backdrop"
              variants={modalBackdropVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-[2px]"
              onMouseDown={() => setClosePromptOpen(false)}
            >
              <motion.div
                key="close-prompt-panel"
                variants={modalPanelVariants}
                initial="hidden"
                animate="visible"
                exit="exit"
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
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
