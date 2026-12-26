import type {
  BrowserProfile,
  BrowserRecipeSummary,
  BrowserTabSummary,
  Task
} from '@phasor/protocol';
import {
  ArrowLeft,
  ArrowRight,
  BookmarkPlus,
  Bot,
  Check,
  Clock,
  Copy,
  Crosshair,
  ExternalLink,
  FileCode2,
  Globe,
  Hand,
  Loader2,
  Monitor,
  Pin,
  Play,
  Plus,
  RefreshCw,
  Send,
  Shield,
  ShieldAlert,
  Smartphone,
  Square,
  Tablet,
  Trash2,
  X
} from 'lucide-react';
import { type FormEvent, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { api, openExternalBrowserUrl } from '../api';
import { useI18n } from '../i18n';
import {
  clearPendingBrowserUrl,
  type ElectronWebviewElement,
  emitBrowserConsoleEntry,
  getPendingBrowserUrl,
  markWebviewDomReady,
  registerBrowserBridgeHandlers
} from '../lib/browserBridge';
import {
  buildElementPickerStartScript,
  buildElementPickerStopScript,
  formatPickedElementForPrompt,
  formatPickedElementSummary,
  formatSourceLocation,
  type PickedBrowserElement,
  type PickerConsoleEvent,
  parsePickerConsoleMessage
} from '../lib/browserElementPicker';
import { extractRealRunActivity } from '../lib/multiCursorBus';
import { usePhasorStore } from '../store';
import {
  BrowserHeatmapReplayLayer,
  BrowserLabToolbarPills,
  BrowserMarkupSummonLayer,
  BrowserSplitCurtainHandle,
  type HeatmapPoint
} from './BrowserLabOverlays';
import { ContextMenu, type ContextMenuEntry, type ContextMenuState } from './ContextMenu';
import { MultiCursorOverlay } from './MultiCursorOverlay';

interface BrowserTabItem {
  id: string;
  /** Target URL bound to the <webview>/<iframe> src attribute */
  srcUrl: string;
  /** Live URL reflected in the address bar (updated by did-navigate without forcing reload) */
  currentUrl: string;
  title: string;
  loading: boolean;
  reloadNonce: number;
  taskId: string | null;
  owner: 'user' | 'agent';
  profileId: string;
  partition: string;
  openerTabId: string | null;
}

const FALLBACK_PROFILES: BrowserProfile[] = [
  { id: 'default', name: 'Default', partition: 'persist:phasor-default' },
  { id: 'clean', name: 'Clean Sandbox', partition: 'persist:phasor-clean' }
];

const QUICK_PORTS = ['http://localhost:3000', 'http://localhost:5173', 'http://localhost:8080'];

function createTabId(): string {
  return `btab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function deriveTabTitle(url: string, isZh: boolean): string {
  const trimmed = url.trim();
  if (!trimmed) return isZh ? '新标签页' : 'New Tab';
  try {
    const parsed = new URL(trimmed);
    const host = parsed.host.replace(/^www\./, '');
    return host || trimmed;
  } catch {
    return trimmed;
  }
}

function normalizeInputUrl(raw: string): string {
  const cleaned = raw.trim();
  if (!cleaned) return '';
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(cleaned) && !/^https?:/i.test(cleaned)) {
    return '';
  }
  const candidate = /^https?:\/\//i.test(cleaned) ? cleaned : `http://${cleaned}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    if (
      typeof window !== 'undefined' &&
      window.location?.origin &&
      parsed.origin === window.location.origin &&
      parsed.pathname.startsWith('/api/')
    ) {
      return '';
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

function isSameOriginUrl(url: string): boolean {
  try {
    return typeof window !== 'undefined' && new URL(url).origin === window.location.origin;
  } catch {
    return true;
  }
}

interface BrowserTabSurfaceProps {
  tab: BrowserTabItem;
  isActive: boolean;
  curtainClipPct?: number | null;
  isElectron: boolean;
  selectedTaskId: string | null;
  isZh: boolean;
  emptyHint: string;
  onRegisterWebview: (tabId: string, el: HTMLElement | null) => void;
  onUpdateTab: (tabId: string, patch: Partial<BrowserTabItem>) => void;
  onQuickOpen: (tabId: string, url: string) => void;
  onPickerEvent: (evt: PickerConsoleEvent) => void;
}

function BrowserTabSurface({
  tab,
  isActive,
  curtainClipPct,
  isElectron,
  selectedTaskId,
  isZh,
  emptyHint,
  onRegisterWebview,
  onUpdateTab,
  onQuickOpen,
  onPickerEvent
}: BrowserTabSurfaceProps) {
  const localRef = useRef<HTMLElement | null>(null);

  const setRef = useCallback(
    (node: HTMLElement | null) => {
      localRef.current = node;
      onRegisterWebview(tab.id, node);
    },
    [onRegisterWebview, tab.id]
  );

  useEffect(() => {
    const wv = localRef.current;
    if (!wv || !isElectron || !tab.srcUrl) return;

    const onDomReady = () => {
      markWebviewDomReady(wv as unknown as ElectronWebviewElement);
      const el = wv as unknown as ElectronWebviewElement;
      try {
        const title = el.getTitle?.();
        const url = el.getURL?.();
        onUpdateTab(tab.id, {
          loading: false,
          ...(title ? { title } : {}),
          ...(url ? { currentUrl: url } : {})
        });
      } catch {
        onUpdateTab(tab.id, { loading: false });
      }
    };
    const onStartLoading = () => {
      onUpdateTab(tab.id, { loading: true });
    };
    const onStopLoading = () => {
      onUpdateTab(tab.id, { loading: false });
    };
    const onDidNavigate = (evt: Event) => {
      const e = evt as unknown as { url?: string };
      if (e.url) {
        onUpdateTab(tab.id, {
          currentUrl: e.url,
          title: deriveTabTitle(e.url, isZh)
        });
      }
    };
    const onTitleUpdated = (evt: Event) => {
      const e = evt as unknown as { title?: string };
      if (e.title?.trim()) {
        onUpdateTab(tab.id, { title: e.title.trim() });
      }
    };
    const onConsoleMessage = (evt: Event) => {
      const e = evt as unknown as {
        level?: number;
        message?: string;
        sourceId?: string;
        line?: number;
      };
      const rawMessage = e.message || '';
      const pickerEvt = parsePickerConsoleMessage(rawMessage);
      if (pickerEvt) {
        onPickerEvent(pickerEvt);
        return;
      }
      const levelMap: Record<number, 'log' | 'info' | 'warn' | 'error'> = {
        0: 'info',
        1: 'warn',
        2: 'error'
      };
      emitBrowserConsoleEntry({
        taskId: selectedTaskId || 'global',
        level: levelMap[e.level ?? 0] ?? 'log',
        message: rawMessage,
        source: e.sourceId,
        line: e.line
      });
    };

    wv.addEventListener('dom-ready', onDomReady);
    wv.addEventListener('did-start-loading', onStartLoading);
    wv.addEventListener('did-stop-loading', onStopLoading);
    wv.addEventListener('did-fail-load', onStopLoading);
    wv.addEventListener('did-navigate', onDidNavigate);
    wv.addEventListener('did-navigate-in-page', onDidNavigate);
    wv.addEventListener('page-title-updated', onTitleUpdated);
    wv.addEventListener('console-message', onConsoleMessage);

    return () => {
      wv.removeEventListener('dom-ready', onDomReady);
      wv.removeEventListener('did-start-loading', onStartLoading);
      wv.removeEventListener('did-stop-loading', onStopLoading);
      wv.removeEventListener('did-fail-load', onStopLoading);
      wv.removeEventListener('did-navigate', onDidNavigate);
      wv.removeEventListener('did-navigate-in-page', onDidNavigate);
      wv.removeEventListener('page-title-updated', onTitleUpdated);
      wv.removeEventListener('console-message', onConsoleMessage);
    };
  }, [isElectron, isZh, onPickerEvent, onUpdateTab, selectedTaskId, tab.id, tab.srcUrl]);

  const isCurtainVisible = typeof curtainClipPct === 'number';
  return (
    <div
      style={isCurtainVisible ? { clipPath: `inset(0 0 0 ${curtainClipPct}%)` } : undefined}
      className={`absolute inset-0 h-full w-full ${
        isCurtainVisible
          ? 'z-20 visible opacity-100 pointer-events-auto'
          : isActive
            ? 'z-10 visible opacity-100 pointer-events-auto'
            : 'z-0 invisible opacity-0 pointer-events-none'
      }`}
    >
      {tab.srcUrl ? (
        isElectron ? (
          <webview
            key={`${tab.id}-${tab.partition}`}
            ref={setRef as unknown as React.RefObject<HTMLElement>}
            src={tab.srcUrl}
            {...({ partition: tab.partition } as Record<string, unknown>)}
            className="h-full w-full"
          />
        ) : (
          <iframe
            key={`${tab.id}-${tab.srcUrl}-${tab.reloadNonce}`}
            src={tab.srcUrl}
            title={tab.title || 'Phasor Live Preview'}
            sandbox={
              isSameOriginUrl(tab.srcUrl)
                ? 'allow-scripts allow-forms allow-popups'
                : 'allow-scripts allow-same-origin allow-forms allow-popups'
            }
            className="h-full w-full border-0"
          />
        )
      ) : (
        <div className="flex h-full flex-col items-center justify-center gap-3 bg-slate-50/70 p-6 text-center">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-violet-50 text-violet-600 ring-1 ring-violet-200/70">
            <Globe className="h-5 w-5" />
          </div>
          <p className="max-w-xs text-xs text-slate-500">{emptyHint}</p>
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {QUICK_PORTS.map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => onQuickOpen(tab.id, u)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-[11px] text-slate-600 shadow-2xs transition hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700"
              >
                {u}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

interface BrowserWorkbenchPaneProps {
  task?: Task;
  selectedTaskId: string | null;
  header?: ReactNode;
}

export function BrowserWorkbenchPane({ task, selectedTaskId, header }: BrowserWorkbenchPaneProps) {
  const { locale, t } = useI18n();
  const isZh = locale === 'zh';
  const isElectron = Boolean(window.phasorDesktop?.isElectron);

  const browserSkillSettings = usePhasorStore((s) => s.settings.browserSkill);
  const profiles =
    browserSkillSettings?.profiles && browserSkillSettings.profiles.length > 0
      ? browserSkillSettings.profiles
      : FALLBACK_PROFILES;
  const defaultProfile =
    profiles.find((p) => p.id === browserSkillSettings?.defaultProfileId) ?? profiles[0]!;
  const [selectedProfileId, setSelectedProfileId] = useState<string>(defaultProfile.id);
  const activeProfile = profiles.find((p) => p.id === selectedProfileId) ?? defaultProfile;

  const [tabs, setTabs] = useState<BrowserTabItem[]>(() => {
    const initialUrl = normalizeInputUrl(getPendingBrowserUrl() || task?.previewUrl || '');
    return [
      {
        id: createTabId(),
        srcUrl: initialUrl,
        currentUrl: initialUrl,
        title: deriveTabTitle(initialUrl, isZh),
        loading: false,
        reloadNonce: 0,
        taskId: selectedTaskId ?? null,
        owner: 'user',
        profileId: defaultProfile.id,
        partition: defaultProfile.partition,
        openerTabId: null
      }
    ];
  });
  const [activeTabId, setActiveTabId] = useState<string>(() => tabs[0].id);
  const [urlDraft, setUrlDraft] = useState<string>(() => tabs[0].currentUrl);
  const [isPicking, setIsPicking] = useState(false);
  const [pickedElement, setPickedElement] = useState<PickedBrowserElement | null>(null);
  const [pickerNotice, setPickerNotice] = useState<string | null>(null);
  const [copiedPicked, setCopiedPicked] = useState(false);
  const [attachedPicked, setAttachedPicked] = useState(false);
  const [recipeStatus, setRecipeStatus] = useState<string | null>(null);
  const [savingRecipe, setSavingRecipe] = useState(false);
  const [savedRecipes, setSavedRecipes] = useState<BrowserRecipeSummary[]>([]);
  const [runningRecipeName, setRunningRecipeName] = useState<string | null>(null);
  const [controlBusy, setControlBusy] = useState(false);
  const [stoppingBrowser, setStoppingBrowser] = useState(false);
  const [approvalBusyId, setApprovalBusyId] = useState<string | null>(null);
  const [showTimeline, setShowTimeline] = useState(false);
  const [viewportPreset, setViewportPreset] = useState<'default' | 'desktop' | 'tablet' | 'mobile'>(
    'default'
  );
  const [hudNowMs, setHudNowMs] = useState<number>(() => Date.now());

  const browserControlByTask = usePhasorStore((s) => s.browserControlByTask);
  const browserActivityByTask = usePhasorStore((s) => s.browserActivityByTask);
  const browserTimelineByTask = usePhasorStore((s) => s.browserTimelineByTask);
  const browserOriginApprovals = usePhasorStore((s) => s.browserOriginApprovals);
  const controlKey = selectedTaskId || 'global';
  const currentControl = browserControlByTask[controlKey] ?? browserControlByTask.global ?? null;
  const isUserInControl = Boolean(currentControl && currentControl.owner !== 'agent');
  const currentActivity = browserActivityByTask[controlKey] ?? browserActivityByTask.global ?? null;
  const isBrowserAgentActive = Boolean(currentActivity && currentActivity.status !== 'idle');
  const timelineEntries = browserTimelineByTask[controlKey] ?? [];
  const pendingApprovalsForTask = browserOriginApprovals.filter(
    (req) => !selectedTaskId || req.taskId === selectedTaskId || req.taskId === 'global'
  );

  const attachPickedBrowserElement = usePhasorStore((s) => s.attachPickedBrowserElement);
  const insertTextIntoComposer = usePhasorStore((s) => s.insertTextIntoComposer);
  const openFileInInspector = usePhasorStore((s) => s.openFileInInspector);
  const taskRuns = usePhasorStore((s) =>
    selectedTaskId ? s.runsByTask[selectedTaskId] : undefined
  );
  const taskNodes = usePhasorStore((s) =>
    selectedTaskId ? s.nodesByTask[selectedTaskId] : undefined
  );
  const activeRun = taskRuns?.find((r) => r.status === 'running') ?? null;
  const hasRealBrowserActivity = Boolean(
    activeRun && extractRealRunActivity(taskNodes, activeRun.id, locale).hasBrowserActivity
  );
  const experimentalLab = usePhasorStore((s) => s.settings.general?.experimentalLab);
  const [markupDrawing, setMarkupDrawing] = useState(false);
  const [heatmapPoints, setHeatmapPoints] = useState<HeatmapPoint[]>([]);
  const [replayingHeatmap, setReplayingHeatmap] = useState(false);
  const [curtainActive, setCurtainActive] = useState(false);
  const [curtainSplitPct, setCurtainSplitPct] = useState(50);

  const webviewMapRef = useRef<Map<string, HTMLElement | null>>(new Map());
  const tabsRef = useRef<BrowserTabItem[]>(tabs);
  tabsRef.current = tabs;
  const taskTabMapRef = useRef<Map<string, string>>(new Map());
  const activeTabIdRef = useRef(activeTabId);
  activeTabIdRef.current = activeTabId;

  const activeTab = tabs.find((item) => item.id === activeTabId) ?? tabs[0];

  // Hydrate initial browser control, activity, approvals, and timeline from daemon on mount/task switch
  useEffect(() => {
    void api
      .getBrowserControl(selectedTaskId ?? undefined)
      .then((res) => {
        usePhasorStore.setState((s) => ({
          ...(res.active
            ? {
                browserControlByTask: {
                  ...s.browserControlByTask,
                  [res.active.taskId]: res.active
                }
              }
            : {}),
          ...(res.activity
            ? {
                browserActivityByTask: {
                  ...s.browserActivityByTask,
                  [res.activity.taskId]: res.activity
                }
              }
            : {}),
          ...(Array.isArray(res.pendingOriginApprovals)
            ? { browserOriginApprovals: res.pendingOriginApprovals }
            : {})
        }));
      })
      .catch(() => {});

    void api
      .getBrowserTimeline(selectedTaskId ?? undefined, 60)
      .then((res) => {
        usePhasorStore.setState((s) => ({
          browserTimelineByTask: {
            ...s.browserTimelineByTask,
            [controlKey]: res.entries
          }
        }));
      })
      .catch(() => {});
  }, [controlKey, selectedTaskId]);

  useEffect(() => {
    if (!isBrowserAgentActive) return;
    setHudNowMs(Date.now());
    const timer = setInterval(() => setHudNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [isBrowserAgentActive]);

  const handleStopBrowserActivity = useCallback(async () => {
    if (stoppingBrowser) return;
    setStoppingBrowser(true);
    try {
      const res = await api.stopBrowserActivity({ taskId: selectedTaskId ?? undefined });
      usePhasorStore.setState((s) => ({
        browserActivityByTask: {
          ...s.browserActivityByTask,
          [res.activity.taskId]: res.activity
        }
      }));
    } catch {
      // Ignore transient stop error
    } finally {
      setStoppingBrowser(false);
    }
  }, [selectedTaskId, stoppingBrowser]);

  const handleOriginApprovalDecision = useCallback(
    async (requestId: string, decision: 'allow_once' | 'allow_always' | 'deny') => {
      if (approvalBusyId) return;
      setApprovalBusyId(requestId);
      try {
        await api.decideBrowserOriginApproval(requestId, decision);
        usePhasorStore.setState((s) => ({
          browserOriginApprovals: s.browserOriginApprovals.filter(
            (item) => item.requestId !== requestId
          )
        }));
      } catch {
        // Ignore transient error
      } finally {
        setApprovalBusyId(null);
      }
    },
    [approvalBusyId]
  );

  const handleViewportPreset = useCallback(
    async (preset: 'default' | 'desktop' | 'tablet' | 'mobile') => {
      setViewportPreset(preset);
      try {
        if (preset === 'default') {
          await api.emulateBrowserViewport({
            taskId: selectedTaskId ?? undefined,
            tabId: activeTab?.id,
            reset: true
          });
        } else {
          await api.emulateBrowserViewport({
            taskId: selectedTaskId ?? undefined,
            tabId: activeTab?.id,
            preset
          });
        }
      } catch {
        // Ignore if bridge not ready
      }
    },
    [activeTab?.id, selectedTaskId]
  );

  const handleClearTimeline = useCallback(async () => {
    try {
      await api.clearBrowserTimeline(selectedTaskId ?? undefined);
      usePhasorStore.setState((s) => ({
        browserTimelineByTask: {
          ...s.browserTimelineByTask,
          [controlKey]: []
        }
      }));
    } catch {
      // Ignore
    }
  }, [controlKey, selectedTaskId]);

  const handleToggleUserControl = useCallback(async () => {
    setControlBusy(true);
    try {
      const next = isUserInControl
        ? await api.resumeBrowserControl({
            taskId: selectedTaskId ?? undefined,
            tabId: activeTab?.id
          })
        : await api.takeBrowserControl({
            taskId: selectedTaskId ?? undefined,
            tabId: activeTab?.id,
            reason: isZh
              ? '用户在浏览器面板手动接管页面'
              : 'User manually took control in browser pane'
          });
      usePhasorStore.setState((s) => ({
        browserControlByTask: {
          ...s.browserControlByTask,
          [next.taskId]: next
        }
      }));
    } catch {
      // Ignore transient API error
    } finally {
      setControlBusy(false);
    }
  }, [activeTab?.id, isUserInControl, isZh, selectedTaskId]);

  const refreshSavedRecipes = useCallback(async () => {
    try {
      const res = await api.listBrowserRecipes(selectedTaskId ?? undefined);
      setSavedRecipes(res.recipes ?? []);
    } catch {
      // Ignore transient recipe list error
    }
  }, [selectedTaskId]);

  useEffect(() => {
    if (!showTimeline) return;
    void refreshSavedRecipes();
  }, [showTimeline, refreshSavedRecipes]);

  const handleSaveTraceAsRecipe = useCallback(async () => {
    if (savingRecipe) return;
    setSavingRecipe(true);
    setRecipeStatus(null);
    try {
      const slug = `qa-${
        (activeTab?.title || 'flow')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 24) || 'flow'
      }-${Date.now().toString(36).slice(-4)}`;
      const saved = await api.saveBrowserRecipe({
        name: slug,
        description:
          `${activeTab?.title || 'Browser flow'} (${activeTab?.currentUrl || ''})`.trim(),
        fromTrace: true,
        taskId: selectedTaskId ?? undefined
      });
      setRecipeStatus(`${t.inspector.browserSaveRecipeSaved}: ${saved.name}`);
      void refreshSavedRecipes();
      setTimeout(() => setRecipeStatus(null), 3500);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      setRecipeStatus(
        msg.includes('BROWSER_TRACE_EMPTY') ? t.inspector.browserSaveRecipeEmpty : msg || 'Failed'
      );
      setTimeout(() => setRecipeStatus(null), 3500);
    } finally {
      setSavingRecipe(false);
    }
  }, [
    activeTab?.currentUrl,
    activeTab?.title,
    refreshSavedRecipes,
    savingRecipe,
    selectedTaskId,
    t.inspector.browserSaveRecipeEmpty,
    t.inspector.browserSaveRecipeSaved
  ]);

  const handleRunRecipe = useCallback(
    async (recipeName: string) => {
      if (runningRecipeName) return;
      setRunningRecipeName(recipeName);
      setRecipeStatus(null);
      try {
        await api.runBrowserRecipe({
          name: recipeName,
          taskId: selectedTaskId ?? undefined,
          tabId: activeTab?.id
        });
        setRecipeStatus(`${t.inspector.browserRecipeRunSuccess}: ${recipeName}`);
        setTimeout(() => setRecipeStatus(null), 3500);
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        setRecipeStatus(`${t.inspector.browserRecipeRunFailed}: ${msg || recipeName}`);
        setTimeout(() => setRecipeStatus(null), 4000);
      } finally {
        setRunningRecipeName(null);
      }
    },
    [
      activeTab?.id,
      runningRecipeName,
      selectedTaskId,
      t.inspector.browserRecipeRunFailed,
      t.inspector.browserRecipeRunSuccess
    ]
  );

  const handleRecordHeatmapPoint = useCallback((pt: HeatmapPoint) => {
    setHeatmapPoints((prev) => [...prev.slice(-23), pt]);
  }, []);

  const handleTriggerReplay = useCallback(() => {
    setHeatmapPoints((prev) => {
      if (prev.length > 0) return prev;
      const now = Date.now();
      return [
        {
          id: `demo-1-${now}`,
          x: 110,
          y: 74,
          action: 'inspect',
          label: isZh ? '检查导航栏' : 'Inspect nav',
          timestamp: now
        },
        {
          id: `demo-2-${now}`,
          x: 240,
          y: 165,
          action: 'click',
          label: isZh ? '点击主卡片' : 'Click card',
          timestamp: now + 1
        },
        {
          id: `demo-3-${now}`,
          x: 180,
          y: 260,
          action: 'type',
          label: isZh ? '输入测试数据' : 'Type input',
          timestamp: now + 2
        },
        {
          id: `demo-4-${now}`,
          x: 310,
          y: 315,
          action: 'click',
          label: isZh ? '点击提交按钮' : 'Click submit',
          timestamp: now + 3
        }
      ];
    });
    setReplayingHeatmap(true);
  }, [isZh]);

  const handleToggleCurtain = useCallback(() => {
    setCurtainActive((prev) => {
      const next = !prev;
      if (next && tabs.length < 2) {
        const cloneId = createTabId();
        const url = activeTab.currentUrl || activeTab.srcUrl || QUICK_PORTS[0]!;
        setTabs((old) => [
          ...old,
          {
            id: cloneId,
            srcUrl: url,
            currentUrl: url,
            title: `${deriveTabTitle(url, isZh)} (B)`,
            loading: false,
            reloadNonce: 0,
            taskId: selectedTaskId ?? null,
            owner: 'user',
            profileId: activeProfile.id,
            partition: activeProfile.partition,
            openerTabId: activeTab.id
          }
        ]);
      }
      return next;
    });
  }, [tabs.length, activeTab.currentUrl, activeTab.srcUrl, isZh]);

  const compareTab = curtainActive ? (tabs.find((item) => item.id !== activeTab.id) ?? null) : null;

  const stopElementPicker = useCallback(async () => {
    setIsPicking(false);
    const wv = webviewMapRef.current.get(
      activeTabIdRef.current
    ) as unknown as ElectronWebviewElement | null;
    if (wv?.executeJavaScript) {
      try {
        await wv.executeJavaScript(buildElementPickerStopScript());
      } catch {
        // Ignore if webview navigated away or is not mounted
      }
    }
  }, []);

  const startElementPicker = useCallback(async () => {
    setPickerNotice(null);
    setAttachedPicked(false);
    if (!isElectron) {
      setPickerNotice(t.inspector.pickElementUnsupported);
      setTimeout(() => setPickerNotice(null), 3200);
      return;
    }
    const wv = webviewMapRef.current.get(
      activeTabIdRef.current
    ) as unknown as ElectronWebviewElement | null;
    if (!wv?.executeJavaScript) {
      setPickerNotice(t.inspector.previewEmpty);
      setTimeout(() => setPickerNotice(null), 3000);
      return;
    }
    try {
      await wv.executeJavaScript(buildElementPickerStartScript());
      setIsPicking(true);
    } catch {
      setIsPicking(false);
      setPickerNotice(
        isZh
          ? '页面尚未加载完成，请稍后重试拾取。'
          : 'Page is still loading. Try picking again in a moment.'
      );
      setTimeout(() => setPickerNotice(null), 3000);
    }
  }, [isElectron, isZh, t.inspector.pickElementUnsupported, t.inspector.previewEmpty]);

  const toggleElementPicker = useCallback(() => {
    if (isPicking) {
      void stopElementPicker();
    } else {
      void startElementPicker();
    }
  }, [isPicking, startElementPicker, stopElementPicker]);

  const handlePickerEvent = useCallback((evt: PickerConsoleEvent) => {
    setIsPicking(false);
    if (evt.type === 'picked') {
      setPickedElement(evt.element);
      setAttachedPicked(false);
      setCopiedPicked(false);
    }
  }, []);

  const handleSendPickedToAgent = useCallback(
    (el: PickedBrowserElement) => {
      if (!selectedTaskId) return;
      attachPickedBrowserElement(selectedTaskId, el);
      setAttachedPicked(true);
      setTimeout(() => setAttachedPicked(false), 2400);
    },
    [attachPickedBrowserElement, selectedTaskId]
  );

  const handleCopyPicked = useCallback(
    async (el: PickedBrowserElement) => {
      try {
        await navigator.clipboard.writeText(formatPickedElementForPrompt(el, locale));
        setCopiedPicked(true);
        setTimeout(() => setCopiedPicked(false), 1800);
      } catch {
        // Ignore clipboard errors
      }
    },
    [locale]
  );

  // Stop active picker cleanly when switching tabs
  useEffect(() => {
    if (isPicking) {
      setIsPicking(false);
    }
  }, [activeTabId]);

  // Keep address bar synced when switching tabs or when the active tab navigates
  useEffect(() => {
    setUrlDraft(activeTab?.currentUrl ?? '');
  }, [activeTab?.id, activeTab?.currentUrl]);

  const handleRegisterWebview = useCallback((tabId: string, el: HTMLElement | null) => {
    if (el) {
      webviewMapRef.current.set(tabId, el);
    } else {
      webviewMapRef.current.delete(tabId);
    }
  }, []);

  const handleUpdateTab = useCallback((tabId: string, patch: Partial<BrowserTabItem>) => {
    setTabs((prev) =>
      prev.map((item) => {
        if (item.id !== tabId) return item;
        return { ...item, ...patch };
      })
    );
  }, []);

  const openNewTab = useCallback(
    (
      rawUrl = '',
      opts?: {
        taskId?: string | null;
        owner?: 'user' | 'agent';
        profileId?: string;
        partition?: string;
        openerTabId?: string | null;
        focus?: boolean;
      }
    ): string => {
      const url = rawUrl ? normalizeInputUrl(rawUrl) : '';
      const id = createTabId();
      const chosenProfile =
        (opts?.profileId ? profiles.find((p) => p.id === opts.profileId) : null) ?? activeProfile;
      const partition = opts?.partition || chosenProfile.partition;
      const nextTab: BrowserTabItem = {
        id,
        srcUrl: url,
        currentUrl: url,
        title: deriveTabTitle(url, isZh),
        loading: Boolean(url),
        reloadNonce: 0,
        taskId: opts?.taskId !== undefined ? opts.taskId : (selectedTaskId ?? null),
        owner: opts?.owner ?? 'user',
        profileId: chosenProfile.id,
        partition,
        openerTabId: opts?.openerTabId ?? null
      };
      setTabs((prev) => [...prev, nextTab]);
      if (nextTab.taskId && nextTab.owner === 'agent') {
        taskTabMapRef.current.set(nextTab.taskId, id);
      }
      if (opts?.focus !== false) {
        setActiveTabId(id);
        setUrlDraft(url);
      }
      if (url && selectedTaskId && opts?.focus !== false) {
        void api.updateTask(selectedTaskId, { previewUrl: url }).catch(() => {});
      }
      return id;
    },
    [activeProfile, isZh, profiles, selectedTaskId]
  );

  const navigateTab = useCallback(
    (tabId: string, rawUrl: string) => {
      const normalized = normalizeInputUrl(rawUrl);
      if (!normalized) return;
      setTabs((prev) =>
        prev.map((item) => {
          if (item.id !== tabId) return item;
          if (item.srcUrl === normalized) {
            const wv = webviewMapRef.current.get(tabId) as unknown as ElectronWebviewElement | null;
            if (wv?.loadURL) {
              try {
                void wv.loadURL(normalized);
              } catch {
                // Ignore transient webview load error
              }
            }
            return {
              ...item,
              currentUrl: normalized,
              title: deriveTabTitle(normalized, isZh),
              reloadNonce: item.reloadNonce + 1
            };
          }
          return {
            ...item,
            srcUrl: normalized,
            currentUrl: normalized,
            title: deriveTabTitle(normalized, isZh),
            loading: true
          };
        })
      );
      if (tabId === activeTabIdRef.current) {
        setUrlDraft(normalized);
      }
      if (selectedTaskId) {
        void api.updateTask(selectedTaskId, { previewUrl: normalized }).catch(() => {});
      }
    },
    [isZh, selectedTaskId]
  );

  const closeTab = useCallback(
    (tabId: string) => {
      webviewMapRef.current.delete(tabId);
      for (const [tId, mappedTabId] of taskTabMapRef.current.entries()) {
        if (mappedTabId === tabId) taskTabMapRef.current.delete(tId);
      }
      setTabs((prev) => {
        const idx = prev.findIndex((item) => item.id === tabId);
        if (idx === -1) return prev;
        if (prev.length === 1) {
          const blank: BrowserTabItem = {
            id: createTabId(),
            srcUrl: '',
            currentUrl: '',
            title: deriveTabTitle('', isZh),
            loading: false,
            reloadNonce: 0,
            taskId: selectedTaskId ?? null,
            owner: 'user',
            profileId: activeProfile.id,
            partition: activeProfile.partition,
            openerTabId: null
          };
          setActiveTabId(blank.id);
          setUrlDraft('');
          return [blank];
        }
        const next = prev.filter((item) => item.id !== tabId);
        if (activeTabIdRef.current === tabId) {
          const fallback = next[Math.min(idx, next.length - 1)];
          setActiveTabId(fallback.id);
          setUrlDraft(fallback.currentUrl);
        }
        return next;
      });
    },
    [activeProfile.id, activeProfile.partition, isZh, selectedTaskId]
  );

  // Sync task.previewUrl into the initial blank tab when switching tasks
  useEffect(() => {
    const safePreviewUrl = normalizeInputUrl(task?.previewUrl || '');
    if (!safePreviewUrl) return;
    setTabs((prev) => {
      if (prev.length === 1 && !prev[0].srcUrl) {
        return [
          {
            ...prev[0],
            srcUrl: safePreviewUrl,
            currentUrl: safePreviewUrl,
            title: deriveTabTitle(safePreviewUrl, isZh)
          }
        ];
      }
      return prev;
    });
  }, [task?.id, task?.previewUrl, isZh]);

  // Open target="_blank" webview links in a new built-in tab, preserving opener task attribution
  useEffect(() => {
    if (!window.phasorDesktop?.onWebviewOpenTab) return;
    return window.phasorDesktop.onWebviewOpenTab((payload) => {
      const url = typeof payload === 'string' ? payload : payload.url;
      const openerWcId = typeof payload === 'string' ? undefined : payload.openerWebContentsId;
      let openerTab: BrowserTabItem | undefined;
      if (typeof openerWcId === 'number') {
        for (const [tid, el] of webviewMapRef.current.entries()) {
          const wv = el as unknown as ElectronWebviewElement | null;
          try {
            if (wv?.getWebContentsId?.() === openerWcId) {
              openerTab = tabsRef.current.find((tItem) => tItem.id === tid);
              break;
            }
          } catch {
            // Ignore unmounted webview
          }
        }
      }
      const isBackgroundAgentPopup =
        openerTab?.owner === 'agent' &&
        openerTab.id !== activeTabIdRef.current &&
        browserSkillSettings?.backgroundTaskTabs !== false;
      openNewTab(url, {
        taskId: openerTab?.taskId ?? selectedTaskId ?? null,
        owner: openerTab?.owner ?? 'user',
        profileId: openerTab?.profileId,
        partition: openerTab?.partition,
        openerTabId: openerTab?.id ?? null,
        focus: !isBackgroundAgentPopup
      });
    });
  }, [browserSkillSettings?.backgroundTaskTabs, openNewTab, selectedTaskId]);

  // Register bridge handlers with Task-Scoped Tab routing & background silent execution
  useEffect(() => {
    const pending = getPendingBrowserUrl();
    if (pending) {
      navigateTab(activeTabIdRef.current, pending);
      clearPendingBrowserUrl();
    }

    const resolveTabIdForTarget = (target?: { taskId?: string; tabId?: string }): string => {
      if (target?.tabId && tabsRef.current.some((item) => item.id === target.tabId)) {
        return target.tabId;
      }
      if (target?.taskId) {
        const mapped = taskTabMapRef.current.get(target.taskId);
        if (mapped && tabsRef.current.some((item) => item.id === mapped)) {
          return mapped;
        }
        const owned = tabsRef.current.find((item) => item.taskId === target.taskId);
        if (owned) {
          taskTabMapRef.current.set(target.taskId, owned.id);
          return owned.id;
        }
      }
      return activeTabIdRef.current;
    };

    registerBrowserBridgeHandlers({
      getWebview: (target) => {
        const tid = resolveTabIdForTarget(target);
        const wv =
          (webviewMapRef.current.get(tid) as unknown as ElectronWebviewElement | undefined) ?? null;
        return { tabId: tid, webview: wv };
      },
      getTaskId: () => selectedTaskId,
      listTabs: (filterTaskId) => {
        const curActive = activeTabIdRef.current;
        return tabsRef.current
          .filter((item) => !filterTaskId || item.taskId === filterTaskId)
          .map(
            (item): BrowserTabSummary => ({
              tabId: item.id,
              taskId: item.taskId,
              owner: item.owner,
              profileId: item.profileId,
              url: item.currentUrl || item.srcUrl,
              title: item.title,
              active: item.id === curActive,
              loading: item.loading,
              openerTabId: item.openerTabId
            })
          );
      },
      newTab: (opts) =>
        openNewTab(opts.url ?? '', {
          taskId: opts.taskId ?? selectedTaskId ?? null,
          owner: 'agent',
          profileId: opts.profileId,
          partition: opts.partition,
          focus: opts.focus
        }),
      closeTab: (tid) => {
        if (!tabsRef.current.some((item) => item.id === tid)) return false;
        closeTab(tid);
        return true;
      },
      focusTab: (target, autoOpenInspector) => {
        const tid = resolveTabIdForTarget(target);
        if (!tabsRef.current.some((item) => item.id === tid)) return null;
        setActiveTabId(tid);
        if (autoOpenInspector !== false) {
          const state = usePhasorStore.getState();
          if (!state.showInspector) {
            state.soloInspectorPanel('preview');
          } else if (!state.inspectorPanels.includes('preview')) {
            state.setInspectorTab('preview');
          }
        }
        return tid;
      },
      onNavigate: (url, autoOpenInspector, options) => {
        const taskId = options?.taskId;
        const backgroundMode = options?.backgroundTaskTabs !== false;
        let targetTabId: string;

        if (options?.newTab) {
          targetTabId = openNewTab(url, {
            taskId: taskId ?? selectedTaskId ?? null,
            owner: 'agent',
            profileId: options?.profileId,
            partition: options?.partition,
            focus: !backgroundMode
          });
        } else if (options?.tabId && tabsRef.current.some((tItem) => tItem.id === options.tabId)) {
          targetTabId = options.tabId;
          navigateTab(targetTabId, url);
        } else if (taskId) {
          const existingBound = taskTabMapRef.current.get(taskId);
          const boundValid =
            existingBound && tabsRef.current.some((tItem) => tItem.id === existingBound)
              ? existingBound
              : null;
          if (boundValid) {
            targetTabId = boundValid;
            navigateTab(targetTabId, url);
          } else {
            const currentActiveTab = tabsRef.current.find(
              (tItem) => tItem.id === activeTabIdRef.current
            );
            // Reuse an empty initial tab; otherwise open a dedicated task-scoped tab without stealing focus
            if (currentActiveTab && !currentActiveTab.srcUrl && currentActiveTab.owner === 'user') {
              targetTabId = currentActiveTab.id;
              taskTabMapRef.current.set(taskId, targetTabId);
              handleUpdateTab(targetTabId, {
                taskId,
                owner: 'agent',
                ...(options?.profileId ? { profileId: options.profileId } : {}),
                ...(options?.partition ? { partition: options.partition } : {})
              });
              navigateTab(targetTabId, url);
            } else {
              const shouldFocus = !backgroundMode || taskId === selectedTaskId;
              targetTabId = openNewTab(url, {
                taskId,
                owner: 'agent',
                profileId: options?.profileId,
                partition: options?.partition,
                focus: shouldFocus
              });
            }
          }
        } else {
          targetTabId = activeTabIdRef.current;
          navigateTab(targetTabId, url);
        }

        clearPendingBrowserUrl();
        const shouldAutoOpen =
          autoOpenInspector && (!backgroundMode || !taskId || taskId === selectedTaskId);
        if (shouldAutoOpen) {
          const state = usePhasorStore.getState();
          if (!state.showInspector) {
            state.soloInspectorPanel('preview');
          } else if (!state.inspectorPanels.includes('preview')) {
            state.setInspectorTab('preview');
          }
        }
        return targetTabId;
      }
    });
    return () => {
      registerBrowserBridgeHandlers(null);
    };
  }, [closeTab, handleUpdateTab, navigateTab, openNewTab, selectedTaskId]);

  const handleLoadUrl = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = urlDraft.trim();
    if (!cleaned || !activeTab) return;
    navigateTab(activeTab.id, cleaned);
  };

  const getActiveWebview = (): ElectronWebviewElement | null =>
    (webviewMapRef.current.get(activeTab.id) as unknown as ElectronWebviewElement) ?? null;

  const pinBrowserToCanvas = usePhasorStore((s) => s.pinBrowserToCanvas);
  const [browserCtx, setBrowserCtx] = useState<ContextMenuState<{ tabId: string }> | null>(null);
  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-white text-xs">
      {header}

      {/* Browser Multi-Tab Strip */}
      <div className="flex shrink-0 items-end gap-1 overflow-x-auto border-b border-slate-200/80 bg-slate-100/80 px-2 pt-1.5">
        {tabs.map((tab) => {
          const isActive = tab.id === activeTab.id;
          return (
            <div
              key={tab.id}
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTabId(tab.id)}
              onAuxClick={(e) => {
                if (e.button === 1) {
                  e.preventDefault();
                  closeTab(tab.id);
                }
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setBrowserCtx({ x: e.clientX, y: e.clientY, data: { tabId: tab.id } });
              }}
              title={tab.currentUrl || tab.title}
              className={`group flex max-w-[180px] min-w-[92px] shrink-0 cursor-pointer items-center gap-1.5 rounded-t-lg px-2.5 py-1.5 text-[11px] transition select-none ${
                isActive
                  ? 'border border-b-0 border-slate-200/90 bg-white font-medium text-slate-800 shadow-2xs'
                  : 'text-slate-500 hover:bg-white/60 hover:text-slate-800'
              }`}
            >
              {tab.loading ? (
                <Loader2 className="h-3 w-3 shrink-0 animate-spin text-violet-500" />
              ) : tab.owner === 'agent' ? (
                <Bot
                  className={`h-3 w-3 shrink-0 ${isActive ? 'text-indigo-600' : 'text-indigo-500'}`}
                />
              ) : (
                <Globe
                  className={`h-3 w-3 shrink-0 ${isActive ? 'text-violet-600' : 'text-slate-400'}`}
                />
              )}
              <span className="min-w-0 flex-1 truncate">{tab.title}</span>
              {tab.owner === 'agent' && (
                <span className="shrink-0 rounded bg-indigo-50 px-1 py-0.25 text-[9px] font-semibold text-indigo-600 ring-1 ring-indigo-200/70">
                  {t.inspector.browserAgentTabBadge}
                </span>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  closeTab(tab.id);
                }}
                title={isZh ? '关闭标签页' : 'Close tab'}
                className={`rounded p-0.5 transition ${
                  isActive
                    ? 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
                    : 'opacity-0 text-slate-400 group-hover:opacity-100 hover:bg-slate-200/70 hover:text-slate-700'
                }`}
              >
                <X className="h-2.5 w-2.5" />
              </button>
            </div>
          );
        })}
        <button
          type="button"
          onClick={() => openNewTab('')}
          title={isZh ? '新建标签页' : 'New tab'}
          className="mb-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-500 transition hover:bg-white/80 hover:text-slate-800"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Address & Quick Navigation Bar */}
      <div className="flex min-h-0 flex-1 flex-col p-2.5">
        <form onSubmit={handleLoadUrl} className="mb-2 flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              try {
                getActiveWebview()?.goBack?.();
              } catch {
                // Ignore if webview not ready
              }
            }}
            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-800"
            title={isZh ? '后退' : 'Back'}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              try {
                getActiveWebview()?.goForward?.();
              } catch {
                // Ignore if webview not ready
              }
            }}
            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-800"
            title={isZh ? '前进' : 'Forward'}
          >
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              const wv = getActiveWebview();
              if (wv?.reload) {
                try {
                  wv.reload();
                  return;
                } catch {
                  // Fallback to nonce bump
                }
              }
              handleUpdateTab(activeTab.id, { reloadNonce: activeTab.reloadNonce + 1 });
            }}
            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-800"
            title={isZh ? '刷新' : 'Reload'}
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
          <input
            value={urlDraft}
            onChange={(e) => setUrlDraft(e.target.value)}
            placeholder={activeTab.currentUrl || 'http://localhost:3000'}
            className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] text-slate-800 outline-none focus:border-violet-400 focus:bg-white"
          />
          <button
            type="submit"
            className="rounded-lg border border-sky-200/95 bg-sky-50 px-2.5 py-1.5 font-medium text-sky-700 transition hover:bg-sky-100"
          >
            {t.inspector.openBtn}
          </button>
          <button
            type="button"
            disabled={controlBusy}
            onClick={() => void handleToggleUserControl()}
            title={t.inspector.browserTakeControlTip}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 font-medium transition disabled:opacity-50 ${
              isUserInControl
                ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            {isUserInControl ? (
              <Play className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Hand className="h-3.5 w-3.5" />
            )}
            <span className="hidden xl:inline">
              {isUserInControl
                ? t.inspector.browserResumeAgentBtn
                : t.inspector.browserTakeControlBtn}
            </span>
          </button>
          <button
            type="button"
            disabled={!activeTab.srcUrl}
            onClick={toggleElementPicker}
            title={t.inspector.pickElementTip}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 font-medium transition disabled:cursor-not-allowed disabled:opacity-45 ${
              isPicking
                ? 'border-indigo-500 bg-indigo-600 text-white shadow-xs'
                : 'border-indigo-200 bg-indigo-50/70 text-indigo-700 hover:border-indigo-300 hover:bg-indigo-100/80'
            }`}
          >
            <Crosshair className={`h-3.5 w-3.5 ${isPicking ? 'animate-pulse' : ''}`} />
            <span className="hidden sm:inline">{t.inspector.pickElementBtn}</span>
          </button>
          {activeTab.currentUrl && (
            <button
              type="button"
              onClick={() => {
                if (window.phasorDesktop?.openExternal) {
                  void window.phasorDesktop.openExternal(activeTab.currentUrl);
                } else {
                  window.open(activeTab.currentUrl, '_blank', 'noopener,noreferrer');
                }
              }}
              title={isZh ? '在外部浏览器打开' : 'Open externally'}
              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-800"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </button>
          )}
        </form>

        <div className="mb-2 flex flex-wrap items-center gap-1 text-[10px]">
          <span className="text-slate-400">{isZh ? '快捷端口：' : 'Quick:'}</span>
          {QUICK_PORTS.map((u) => (
            <button
              key={u}
              type="button"
              onClick={() => navigateTab(activeTab.id, u)}
              className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-slate-600 hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700"
            >
              {u.replace('http://localhost', '')}
            </button>
          ))}
          {profiles.length > 1 && (
            <label className="ml-1 inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-slate-600">
              <Shield className="h-2.5 w-2.5 text-slate-400" />
              <span className="text-slate-400">{t.inspector.browserProfileLabel}:</span>
              <select
                value={activeTab.profileId}
                onChange={(e) => {
                  const chosen = profiles.find((p) => p.id === e.target.value);
                  if (!chosen) return;
                  setSelectedProfileId(chosen.id);
                  handleUpdateTab(activeTab.id, {
                    profileId: chosen.id,
                    partition: chosen.partition
                  });
                }}
                className="bg-transparent text-[10px] font-medium text-slate-700 outline-none"
              >
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button
            type="button"
            disabled={savingRecipe}
            onClick={() => void handleSaveTraceAsRecipe()}
            title={t.inspector.browserSaveRecipeTip}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-slate-600 transition hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700 disabled:opacity-50"
          >
            <BookmarkPlus className="h-2.5 w-2.5" />
            <span>{t.inspector.browserSaveRecipeBtn}</span>
          </button>
          <div className="inline-flex items-center overflow-hidden rounded-md border border-slate-200 bg-white">
            {(
              [
                { id: 'desktop', icon: Monitor, label: t.inspector.browserViewportDesktop },
                { id: 'tablet', icon: Tablet, label: t.inspector.browserViewportTablet },
                { id: 'mobile', icon: Smartphone, label: t.inspector.browserViewportMobile }
              ] as const
            ).map(({ id, icon: Icon, label }) => {
              const active = viewportPreset === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => void handleViewportPreset(active ? 'default' : id)}
                  title={active ? t.inspector.browserViewportReset : label}
                  className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 transition ${
                    active
                      ? 'bg-sky-50 text-sky-700'
                      : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800'
                  }`}
                >
                  <Icon className="h-2.5 w-2.5" />
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => setShowTimeline((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 transition ${
              showTimeline
                ? 'border-sky-300 bg-sky-50 text-sky-800'
                : 'border-slate-200 bg-white text-slate-600 hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700'
            }`}
          >
            <Clock className="h-2.5 w-2.5" />
            <span>{t.inspector.browserTimelineBtn}</span>
            {timelineEntries.length > 0 && (
              <span className="rounded-full bg-slate-100 px-1 font-mono text-[9px] font-semibold text-slate-700">
                {timelineEntries.length}
              </span>
            )}
          </button>
          <BrowserLabToolbarPills
            isZh={isZh}
            markupEnabled={Boolean(experimentalLab?.previewMarkupSummon)}
            markupDrawing={markupDrawing}
            onToggleMarkupDrawing={() => setMarkupDrawing((v) => !v)}
            heatmapEnabled={Boolean(experimentalLab?.previewHeatmapReplay)}
            heatmapCount={heatmapPoints.length}
            replaying={replayingHeatmap}
            onTriggerReplay={handleTriggerReplay}
            onClearHeatmap={() => setHeatmapPoints([])}
            curtainEnabled={Boolean(experimentalLab?.previewSplitCurtain)}
            curtainActive={curtainActive}
            onToggleCurtain={handleToggleCurtain}
          />
        </div>

        {pendingApprovalsForTask.map((req) => (
          <div
            key={req.requestId}
            className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50/95 px-2.5 py-2 text-[11px] text-slate-800 shadow-2xs"
          >
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0 text-sky-600" />
              <div className="min-w-0">
                <div className="font-semibold text-slate-900">
                  {t.inspector.browserOriginApprovalTitle} ·{' '}
                  <span className="font-mono text-sky-700">{req.origin}</span>
                </div>
                <div className="truncate font-mono text-[10px] text-slate-500">{req.url}</div>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                disabled={approvalBusyId === req.requestId}
                onClick={() => void handleOriginApprovalDecision(req.requestId, 'allow_once')}
                className="rounded-lg border border-sky-300 bg-white px-2 py-1 text-[10.5px] font-medium text-sky-800 transition hover:bg-sky-100 disabled:opacity-50"
              >
                {t.inspector.browserOriginAllowOnce}
              </button>
              <button
                type="button"
                disabled={approvalBusyId === req.requestId}
                onClick={() => void handleOriginApprovalDecision(req.requestId, 'allow_always')}
                className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[10.5px] font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-50"
              >
                {t.inspector.browserOriginAllowAlways}
              </button>
              <button
                type="button"
                disabled={approvalBusyId === req.requestId}
                onClick={() => void handleOriginApprovalDecision(req.requestId, 'deny')}
                className="rounded-lg border border-rose-200 bg-white px-2 py-1 text-[10.5px] font-medium text-rose-700 transition hover:bg-rose-50 disabled:opacity-50"
              >
                {t.inspector.browserOriginDeny}
              </button>
            </div>
          </div>
        ))}

        {showTimeline && (
          <div className="mb-2 rounded-xl border border-slate-200/90 bg-slate-50/90 p-2 shadow-2xs">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-800">
                <Clock className="h-3.5 w-3.5 text-sky-600" />
                <span>{t.inspector.browserTimelineTitle}</span>
              </span>
              <div className="flex items-center gap-1">
                {timelineEntries.length > 0 && (
                  <>
                    <button
                      type="button"
                      disabled={savingRecipe}
                      onClick={() => void handleSaveTraceAsRecipe()}
                      title={t.inspector.browserSaveRecipeTip}
                      className="inline-flex items-center gap-1 rounded-md border border-violet-200/90 bg-white px-2 py-0.5 text-[10px] font-medium text-violet-700 transition hover:bg-violet-50 disabled:opacity-50"
                    >
                      <BookmarkPlus className="h-2.5 w-2.5" />
                      <span>{t.inspector.browserSaveRecipeBtn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleClearTimeline()}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] text-slate-600 hover:border-rose-200 hover:text-rose-700"
                    >
                      <Trash2 className="h-2.5 w-2.5" />
                      <span>{t.inspector.browserTimelineClear}</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setShowTimeline(false)}
                  className="rounded-md p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            </div>
            {timelineEntries.length === 0 ? (
              <div className="py-2 text-center text-[11px] text-slate-400">
                {t.inspector.browserTimelineEmpty}
              </div>
            ) : (
              <div className="flex max-h-36 gap-1.5 overflow-x-auto pb-1">
                {timelineEntries.map((item) => (
                  <div
                    key={item.id}
                    className="flex w-44 shrink-0 flex-col justify-between rounded-lg border border-slate-200/80 bg-white p-1.5 text-[10px] shadow-2xs"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="inline-flex items-center gap-1 font-mono font-semibold text-slate-700">
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            item.ok ? 'bg-emerald-500' : 'bg-rose-500'
                          }`}
                        />
                        #{item.stepIndex}
                      </span>
                      <span className="font-mono text-[9px] text-slate-400">
                        {item.durationMs}ms
                      </span>
                    </div>
                    <div
                      className="mt-0.5 line-clamp-2 font-medium text-slate-800"
                      title={item.summary}
                    >
                      {item.summary}
                    </div>
                    {item.error && (
                      <div className="mt-0.5 truncate text-[9px] text-rose-600" title={item.error}>
                        {item.error}
                      </div>
                    )}
                    {item.url && (
                      <div
                        className="mt-1 truncate font-mono text-[9px] text-slate-400"
                        title={item.url}
                      >
                        {item.url}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
            {savedRecipes.length > 0 && (
              <div className="mt-1.5 border-t border-slate-200/80 pt-1.5">
                <div className="mb-1 flex items-center justify-between text-[10px] font-medium text-slate-500">
                  <span>
                    {t.inspector.browserRecipesSection} ({savedRecipes.length})
                  </span>
                </div>
                <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                  {savedRecipes.map((rec) => {
                    const isRunning = runningRecipeName === rec.name;
                    return (
                      <div
                        key={rec.name}
                        title={rec.description || rec.name}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200/90 bg-white px-2 py-1 text-[10px] shadow-2xs"
                      >
                        <span className="max-w-[140px] truncate font-mono font-medium text-slate-700">
                          {rec.name}
                        </span>
                        <button
                          type="button"
                          disabled={Boolean(runningRecipeName)}
                          onClick={() => void handleRunRecipe(rec.name)}
                          className="inline-flex items-center gap-0.5 rounded-md bg-violet-600 px-1.5 py-0.5 text-[9.5px] font-semibold text-white transition hover:bg-violet-700 disabled:opacity-50"
                        >
                          {isRunning ? (
                            <Loader2 className="h-2.5 w-2.5 animate-spin" />
                          ) : (
                            <Play className="h-2.5 w-2.5" />
                          )}
                          <span>
                            {isRunning
                              ? t.inspector.browserRecipeRunning
                              : t.inspector.browserRecipeReplayBtn}
                          </span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {isUserInControl && (
          <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/95 px-2.5 py-1.5 text-[11px] text-amber-900 shadow-2xs">
            <span className="flex min-w-0 items-center gap-1.5 font-medium">
              <Hand className="h-3.5 w-3.5 shrink-0 text-amber-600" />
              <span className="truncate">
                {currentControl?.owner === 'user_requested_handoff'
                  ? currentControl.reason || t.inspector.browserHandoffDefaultReason
                  : t.inspector.browserUserControlNotice}
              </span>
            </span>
            <button
              type="button"
              disabled={controlBusy}
              onClick={() => void handleToggleUserControl()}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-sky-200/95 bg-sky-50 px-2.5 py-1 text-[10.5px] font-semibold text-sky-700 transition hover:bg-sky-100 disabled:opacity-50"
            >
              <Play className="h-3 w-3" />
              <span>{t.inspector.browserResumeAgentBtn}</span>
            </button>
          </div>
        )}

        {recipeStatus && (
          <div className="mb-2 rounded-xl border border-violet-200 bg-violet-50 px-2.5 py-1.5 text-[11px] text-violet-800">
            {recipeStatus}
          </div>
        )}

        {isPicking && (
          <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50/90 px-2.5 py-1.5 text-[11px] text-indigo-900">
            <span className="flex min-w-0 items-center gap-1.5 font-medium">
              <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-indigo-600" />
              <span className="truncate">{t.inspector.pickingElementHint}</span>
            </span>
            <button
              type="button"
              onClick={() => void stopElementPicker()}
              className="shrink-0 rounded-md border border-indigo-200 bg-white px-2 py-0.5 text-[10.5px] font-medium text-indigo-700 hover:bg-indigo-100/60"
            >
              {t.inspector.pickElementCancel}
            </button>
          </div>
        )}

        {pickerNotice && (
          <div className="mb-2 rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">
            {pickerNotice}
          </div>
        )}

        {pickedElement && (
          <div className="mb-2 space-y-1.5 rounded-xl border border-indigo-200/90 bg-slate-50/90 p-2.5 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-white">
                  <Crosshair className="h-2.5 w-2.5" />
                  {formatPickedElementSummary(pickedElement)}
                </span>
                <span className="rounded-md bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-500 ring-1 ring-slate-200">
                  {pickedElement.rect.width}×{pickedElement.rect.height}
                </span>
                {formatSourceLocation(pickedElement.frameworkSource) && (
                  <button
                    type="button"
                    onClick={() => {
                      const loc = formatSourceLocation(pickedElement.frameworkSource);
                      if (loc && selectedTaskId) {
                        void openFileInInspector(selectedTaskId, loc);
                      }
                    }}
                    title={t.inspector.pickedOpenSourceTip}
                    className="inline-flex max-w-[260px] items-center gap-1 truncate rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-emerald-800 transition hover:bg-emerald-100"
                  >
                    <FileCode2 className="h-3 w-3 shrink-0 text-emerald-600" />
                    <span className="truncate">
                      {formatSourceLocation(pickedElement.frameworkSource)}
                    </span>
                  </button>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  disabled={!selectedTaskId}
                  onClick={() => handleSendPickedToAgent(pickedElement)}
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white shadow-2xs transition hover:bg-indigo-700 disabled:opacity-45"
                >
                  {attachedPicked ? (
                    <>
                      <Check className="h-3 w-3" />
                      <span>{t.inspector.pickedSentBadge}</span>
                    </>
                  ) : (
                    <>
                      <Send className="h-3 w-3" />
                      <span>{t.inspector.pickedSendToAgent}</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void startElementPicker()}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-medium text-slate-700 transition hover:border-indigo-300 hover:text-indigo-700"
                >
                  <Crosshair className="h-3 w-3" />
                  <span>{t.inspector.pickedContinueBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyPicked(pickedElement)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-medium text-slate-600 transition hover:bg-slate-100"
                >
                  {copiedPicked ? (
                    <Check className="h-3 w-3 text-emerald-600" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  <span>
                    {copiedPicked ? t.inspector.pickedCopiedBtn : t.inspector.pickedCopyBtn}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setPickedElement(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-600">
              <span className="max-w-full truncate rounded bg-white px-1.5 py-0.5 font-mono text-slate-700 ring-1 ring-slate-200/80">
                {pickedElement.selector}
              </span>
              {(
                [
                  'display',
                  'font-size',
                  'color',
                  'background-color',
                  'padding',
                  'border-radius'
                ] as const
              )
                .filter((prop) => pickedElement.computedStyles[prop])
                .slice(0, 5)
                .map((prop) => (
                  <span
                    key={prop}
                    className="rounded bg-white px-1.5 py-0.5 font-mono text-slate-500 ring-1 ring-slate-200/70"
                  >
                    {prop}: {pickedElement.computedStyles[prop]}
                  </span>
                ))}
            </div>
          </div>
        )}

        {/* Keep all open tab surfaces mounted so switching tabs preserves scroll & session state */}
        <div className="relative min-h-0 flex-1 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-inner">
          {tabs.map((tab) => (
            <BrowserTabSurface
              key={tab.id}
              tab={tab}
              isActive={tab.id === activeTab.id}
              curtainClipPct={compareTab?.id === tab.id ? curtainSplitPct : null}
              isElectron={isElectron}
              selectedTaskId={selectedTaskId}
              isZh={isZh}
              emptyHint={t.inspector.previewEmpty}
              onRegisterWebview={handleRegisterWebview}
              onUpdateTab={handleUpdateTab}
              onQuickOpen={navigateTab}
              onPickerEvent={handlePickerEvent}
            />
          ))}
          <BrowserHeatmapReplayLayer
            enabled={Boolean(experimentalLab?.previewHeatmapReplay)}
            taskId={selectedTaskId}
            replaying={replayingHeatmap}
            onReplayEnd={() => setReplayingHeatmap(false)}
            points={heatmapPoints}
            onRecordPoint={handleRecordHeatmapPoint}
          />
          <BrowserMarkupSummonLayer
            drawingActive={markupDrawing}
            isZh={isZh}
            taskId={selectedTaskId}
            currentUrl={activeTab.currentUrl || activeTab.srcUrl}
            onCloseDrawing={() => setMarkupDrawing(false)}
            onSubmitMarkup={(promptText) => {
              if (selectedTaskId) {
                insertTextIntoComposer(selectedTaskId, promptText);
              }
            }}
          />
          {curtainActive && compareTab && (
            <BrowserSplitCurtainHandle
              splitPct={curtainSplitPct}
              onChangeSplitPct={setCurtainSplitPct}
              leftLabel={activeTab.title}
              rightLabel={compareTab.title}
              isZh={isZh}
              onClose={() => setCurtainActive(false)}
            />
          )}
          <MultiCursorOverlay
            surface="browser"
            active={Boolean(hasRealBrowserActivity && activeTab.srcUrl && !replayingHeatmap)}
            primaryAgentId={activeRun?.agentId ?? task?.activeAgentId}
            taskId={selectedTaskId}
            runId={activeRun?.id}
          />
          {isBrowserAgentActive && currentActivity && (
            <>
              {/* Top-right porcelain status & elapsed timer HUD */}
              <div className="pointer-events-none absolute top-2.5 right-2.5 z-30 flex max-w-[75%] items-center gap-2 rounded-full border border-slate-200/90 bg-white/95 px-3 py-1 text-[11px] font-medium text-slate-800 shadow-md backdrop-blur-sm">
                <span className="relative flex h-2 w-2 shrink-0">
                  <span
                    className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${
                      currentActivity.status === 'waiting_user'
                        ? 'bg-amber-400'
                        : currentActivity.status === 'acting'
                          ? 'bg-emerald-400'
                          : 'bg-violet-400'
                    }`}
                  />
                  <span
                    className={`relative inline-flex h-2 w-2 rounded-full ${
                      currentActivity.status === 'waiting_user'
                        ? 'bg-amber-500'
                        : currentActivity.status === 'acting'
                          ? 'bg-emerald-500'
                          : 'bg-violet-600'
                    }`}
                  />
                </span>
                <span className="truncate">
                  {currentActivity.status === 'waiting_user'
                    ? t.inspector.browserHudWaitingUser
                    : currentActivity.status === 'acting' && currentActivity.actionLabel
                      ? currentActivity.actionLabel
                      : t.inspector.browserHudThinking}
                </span>
                {currentActivity.startedAt && (
                  <span className="shrink-0 font-mono text-[10.5px] text-slate-500">
                    (
                    {Math.max(
                      0,
                      Math.floor((hudNowMs - Date.parse(currentActivity.startedAt)) / 1000)
                    )}
                    s)
                  </span>
                )}
                {currentActivity.stepCount > 0 && (
                  <span className="shrink-0 rounded-full bg-slate-100 px-1.5 py-0.2 font-mono text-[9.5px] text-slate-600">
                    {currentActivity.stepCount} {t.inspector.browserHudStep}
                  </span>
                )}
              </div>

              {/* Bottom-center quick Stop & Take Control floating bar */}
              <div className="absolute bottom-3 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-slate-200/90 bg-white/95 p-1 shadow-lg backdrop-blur-sm">
                <button
                  type="button"
                  disabled={stoppingBrowser}
                  onClick={() => void handleStopBrowserActivity()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-3.5 py-1 text-[11.5px] font-semibold text-white shadow-xs transition hover:bg-rose-700 disabled:opacity-60"
                >
                  <Square className="h-3 w-3 fill-current" />
                  <span>
                    {stoppingBrowser
                      ? t.inspector.browserHudStopping
                      : t.inspector.browserHudStopBtn}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={controlBusy}
                  onClick={() => void handleToggleUserControl()}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                >
                  <Hand className="h-3 w-3 text-amber-600" />
                  <span>
                    {isUserInControl
                      ? t.inspector.browserResumeAgentBtn
                      : t.inspector.browserTakeControlBtn}
                  </span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
      <ContextMenu
        open={Boolean(browserCtx)}
        x={browserCtx?.x ?? 0}
        y={browserCtx?.y ?? 0}
        onClose={() => setBrowserCtx(null)}
        items={(() => {
          if (!browserCtx) return [] as ContextMenuEntry[];
          const targetTab = tabs.find((tItem) => tItem.id === browserCtx.data.tabId) ?? activeTab;
          const tabUrl = targetTab.currentUrl || targetTab.srcUrl;
          const items: ContextMenuEntry[] = [
            { kind: 'label', label: targetTab.title },
            ...(tabUrl
              ? [
                  {
                    id: 'brw-pin-canvas',
                    label: isZh ? '钉到空间画布（实时浏览器卡）' : 'Pin to Spatial Canvas',
                    icon: <Pin className="h-3.5 w-3.5 text-sky-600" />,
                    accent: 'sky',
                    onSelect: () =>
                      pinBrowserToCanvas({
                        title: targetTab.title,
                        url: tabUrl,
                        sourceTaskId: selectedTaskId
                      })
                  } as ContextMenuEntry
                ]
              : []),
            {
              id: 'brw-new-tab',
              label: isZh ? '新建标签页' : 'New Tab',
              icon: <Plus className="h-3.5 w-3.5 text-slate-500" />,
              onSelect: () => openNewTab('')
            },
            {
              id: 'brw-reload',
              label: isZh ? '刷新当前页' : 'Reload Tab',
              icon: <RefreshCw className="h-3.5 w-3.5 text-slate-500" />,
              onSelect: () => {
                setActiveTabId(targetTab.id);
                const wv = webviewMapRef.current.get(targetTab.id) as unknown as
                  | ElectronWebviewElement
                  | undefined;
                if (wv?.reload) {
                  wv.reload();
                } else if (tabUrl) {
                  handleUpdateTab(targetTab.id, { reloadNonce: targetTab.reloadNonce + 1 });
                }
              }
            },
            ...(tabUrl
              ? [
                  { kind: 'separator' } as ContextMenuEntry,
                  {
                    id: 'brw-copy-url',
                    label: isZh ? '复制 URL' : 'Copy URL',
                    icon: <Copy className="h-3.5 w-3.5 text-slate-500" />,
                    onSelect: () => void navigator.clipboard?.writeText(tabUrl)
                  } as ContextMenuEntry,
                  {
                    id: 'brw-open-ext',
                    label: isZh ? '在系统浏览器打开' : 'Open in External Browser',
                    icon: <ExternalLink className="h-3.5 w-3.5 text-slate-500" />,
                    onSelect: () => void openExternalBrowserUrl(tabUrl)
                  } as ContextMenuEntry
                ]
              : []),
            { kind: 'separator' },
            ...(tabs.length > 1
              ? [
                  {
                    id: 'brw-close-others',
                    label: isZh ? '关闭其他标签页' : 'Close Other Tabs',
                    onSelect: () => {
                      for (const tItem of tabs) {
                        if (tItem.id !== targetTab.id) closeTab(tItem.id);
                      }
                    }
                  } as ContextMenuEntry
                ]
              : []),
            {
              id: 'brw-close',
              label: isZh ? '关闭标签页' : 'Close Tab',
              icon: <X className="h-3.5 w-3.5 text-rose-500" />,
              danger: true,
              onSelect: () => closeTab(targetTab.id)
            }
          ];
          return items;
        })()}
      />
    </div>
  );
}
