import {
  type AccountBalanceInfo,
  type AgentDetection,
  type AgentGroupConfig,
  type AgentGroupEligibility,
  type AgentGroupPresence,
  type AgentId,
  type AgentInstallJob,
  type AgentLoginMode,
  type AgentLoginSession,
  type ApprovalRequest,
  type Artifact,
  type BotActionKind,
  type BotChatInput,
  type BotGroup,
  type BotProfile,
  type BotStateSnapshot,
  type BrowserActivityState,
  type BrowserControlState,
  type BrowserOriginApprovalRequest,
  type BrowserTimelineEntry,
  type CanvasAccent,
  type CanvasLayoutPreset,
  type CanvasPipelineEdge,
  type CanvasWindowLayout,
  type ChimePreset,
  type CreateBotGroupInput,
  type CreateBotProfileInput,
  type CreateSubTopicInput,
  createDefaultSettings,
  type DanmakuMode,
  type DanmakuSkin,
  type DiffResponse,
  type EventNode,
  type GroupReplyQuote,
  type MergeSubTopicBackInput,
  type PhasorSettings,
  type QuotaProfile,
  type ResourceSnapshot,
  type Run,
  type RuntimeTargetConnectionState,
  type RuntimeTargetEntry,
  type SpawnAgentGroupWorktreeInput,
  type SpawnBotGroupWorktreeInput,
  type SpecialistPreset,
  type Task,
  type UpdateBotGroupInput,
  type UpdateBotProfileInput,
  type UpsertBotMemoryInput,
  type UpsertBotPlaybookInput,
  type UserQuestionRequest,
  type WsEvent
} from '@phasor/protocol';
import { create } from 'zustand';
import { api, openExternalBrowserUrl, setActiveTargetUrl } from './api';
import type { Locale } from './i18n';
import { resolveAgentSelectionDefaults } from './lib/agent-defaults';
import type { PickedBrowserElement } from './lib/browserElementPicker';
import type { FileDiffSummary } from './lib/diff-utils';
import { parseFileReference } from './lib/file-ref';
import { speakPhasorNotice } from './lib/voice';

let liveQuotaRefreshTimer: ReturnType<typeof setTimeout> | null = null;
let lastLiveQuotaRefreshAt = 0;

function scheduleLiveQuotaRefresh(refreshFn: () => Promise<void>): void {
  const now = Date.now();
  if (now - lastLiveQuotaRefreshAt < 15_000) return;
  if (liveQuotaRefreshTimer) clearTimeout(liveQuotaRefreshTimer);
  liveQuotaRefreshTimer = setTimeout(() => {
    liveQuotaRefreshTimer = null;
    lastLiveQuotaRefreshAt = Date.now();
    void refreshFn().catch(() => {});
  }, 2500);
}

export interface PreviewFileState {
  path: string;
  content: string;
  highlightRange?: { start: number; end: number } | null;
  preferDiff?: boolean;
  stepDiff?: FileDiffSummary | null;
  jumpNonce?: number;
}

export interface OpenFileOptions {
  lineStart?: number | null;
  lineEnd?: number | null;
  preferDiff?: boolean;
  stepDiff?: FileDiffSummary | null;
}

export type MainViewMode = 'chat' | 'board' | 'canvas';
export type SidebarTab = 'bot' | 'sessions' | 'tasks';
export type BotSectionTab = 'chat' | 'alerts' | 'briefings' | 'playbooks' | 'memories';
export type BotTargetSelection = { kind: 'bot'; id: string } | { kind: 'group'; id: string };
export type InspectorTab = 'files' | 'diff' | 'tree' | 'preview' | 'terminal';
export const INSPECTOR_PANEL_ORDER: InspectorTab[] = [
  'files',
  'diff',
  'tree',
  'preview',
  'terminal'
];
export const INSPECTOR_MIN_WIDTH = 380;
export const INSPECTOR_MAX_WIDTH = 1120;
export type SettingsTab =
  | 'bot'
  | 'agents'
  | 'accounts'
  | 'providers'
  | 'quotas'
  | 'usage'
  | 'notifications'
  | 'miniHud'
  | 'voice'
  | 'plugins'
  | 'specialists'
  | 'proxy'
  | 'permissions'
  | 'git'
  | 'projects'
  | 'skills'
  | 'orchestration'
  | 'deviceControl'
  | 'webSearch'
  | 'mcp'
  | 'channels'
  | 'remote'
  | 'general'
  | 'experimental';

const VALID_SETTINGS_TABS = new Set<SettingsTab>([
  'bot',
  'agents',
  'accounts',
  'providers',
  'quotas',
  'usage',
  'notifications',
  'miniHud',
  'voice',
  'plugins',
  'specialists',
  'proxy',
  'permissions',
  'git',
  'projects',
  'skills',
  'orchestration',
  'deviceControl',
  'webSearch',
  'mcp',
  'channels',
  'remote',
  'general',
  'experimental'
]);

export function isSettingsTab(value: unknown): value is SettingsTab {
  return typeof value === 'string' && VALID_SETTINGS_TABS.has(value as SettingsTab);
}

export interface ParsedPhasorDeepLink {
  pairCode?: string;
  taskId?: string;
  openSettings?: boolean;
  settingsTab?: SettingsTab;
}

export function parsePhasorDeepLink(rawUrl: string): ParsedPhasorDeepLink | null {
  const trimmed = rawUrl.trim();
  if (!trimmed.toLowerCase().startsWith('phasor://')) return null;
  try {
    const parsed = new URL(trimmed);
    const segments = [parsed.hostname, ...parsed.pathname.split('/')]
      .map((seg) => {
        try {
          return decodeURIComponent(seg.trim());
        } catch {
          return seg.trim();
        }
      })
      .filter(Boolean);
    const firstLower = segments[0]?.toLowerCase() ?? '';
    const pairCode =
      parsed.searchParams.get('pair')?.trim() ||
      (firstLower === 'pair'
        ? segments[1]?.trim() || parsed.searchParams.get('code')?.trim()
        : undefined) ||
      undefined;

    if (firstLower === 'task' || firstLower === 'tasks') {
      const taskId = segments[1]?.trim() || parsed.searchParams.get('id')?.trim() || undefined;
      return {
        ...(pairCode ? { pairCode } : {}),
        ...(taskId ? { taskId } : {})
      };
    }

    if (firstLower === 'settings') {
      const rawTab = segments[1]?.trim() || parsed.searchParams.get('tab')?.trim();
      return {
        openSettings: true,
        ...(isSettingsTab(rawTab) ? { settingsTab: rawTab } : {}),
        ...(pairCode ? { pairCode } : {})
      };
    }

    if (pairCode) {
      return { pairCode };
    }
    return {};
  } catch {
    return null;
  }
}

export type OpticalSkin = 'prism' | 'cyber' | 'aurora' | 'solar';
export type OpticalMode = 'island' | 'stream' | 'stack';

export interface DanmakuItem {
  id: string;
  badge: string;
  text: string;
  kind: 'info' | 'progress' | 'milestone' | 'warning' | 'crit';
  skin: OpticalSkin;
  mode: OpticalMode;
  lane: number;
  agentId?: AgentId;
  taskId?: string;
  approvalId?: string;
  metrics?: string;
  createdAt: number;
}

const DEFAULT_SETTINGS: PhasorSettings = createDefaultSettings();

let sharedChimeAudioCtx: AudioContext | null = null;

export function playPhasorChime(
  preset: ChimePreset = 'crystal',
  kind: DanmakuItem['kind'] = 'info'
): void {
  if (preset === 'mute') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedChimeAudioCtx || sharedChimeAudioCtx.state === 'closed') {
      sharedChimeAudioCtx = new AudioCtx();
    }
    const ctx = sharedChimeAudioCtx;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    const t0 = ctx.currentTime;

    const scheduleNote = (
      freq: number,
      start: number,
      dur: number,
      peak: number,
      type: OscillatorType = 'sine'
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(peak, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0008, start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + dur + 0.02);
    };

    if (preset === 'harmonic') {
      const freqs = kind === 'warning' ? [440, 523.25, 659.25] : [523.25, 659.25, 783.99];
      freqs.forEach((f, i) => {
        scheduleNote(f, t0 + i * 0.045, 0.34, 0.035, 'triangle');
      });
    } else if (preset === 'sonar') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, t0);
      osc.frequency.exponentialRampToValueAtTime(kind === 'warning' ? 370 : 660, t0 + 0.18);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(0.05, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.3);
    } else {
      // Crystalline fifth (or ascending triad for milestone/crit)
      const notes =
        kind === 'milestone' || kind === 'crit'
          ? [587.33, 739.99, 880]
          : kind === 'warning'
            ? [587.33, 493.88]
            : [587.33, 880];
      notes.forEach((f, i) => {
        scheduleNote(f, t0 + i * 0.075, 0.24, 0.045, 'sine');
      });
    }
  } catch {
    // Ignore audio errors
  }
}

const DESKTOP_NOTIFICATION_COOLDOWN_MS = 12_000;
const URGENT_NOTIFICATION_COOLDOWN_MS = 4_000;
const SOUND_CHIME_COOLDOWN_MS = 4_000;
const BOT_ALERT_TOAST_COOLDOWN_MS = 15_000;

let lastDesktopNotificationAtMs = 0;
let lastChimeAtMs = 0;
let lastBotAlertToastAtMs = 0;

function isAppWindowFocused(): boolean {
  if (typeof document === 'undefined') return false;
  if (document.visibilityState !== 'visible') return false;
  return typeof document.hasFocus === 'function' ? document.hasFocus() : true;
}

export function shouldTriggerDesktopNotification(opts: {
  kind: DanmakuItem['kind'];
  isWindowFocused: boolean;
  isViewingSameTask?: boolean;
  urgent?: boolean;
  nowMs?: number;
  lastDesktopNotifAtMs?: number;
}): boolean {
  const now = opts.nowMs ?? Date.now();
  const lastAt = opts.lastDesktopNotifAtMs ?? lastDesktopNotificationAtMs;

  // Routine completion / info notices never pop OS bottom-right toasts while Phasor is actively focused
  if (!opts.urgent && opts.isWindowFocused) {
    return false;
  }
  // Even urgent notices skip OS toast if the user is literally staring at that exact task in the foreground
  if (opts.urgent && opts.isWindowFocused && opts.isViewingSameTask) {
    return false;
  }
  const cooldown = opts.urgent ? URGENT_NOTIFICATION_COOLDOWN_MS : DESKTOP_NOTIFICATION_COOLDOWN_MS;
  return now - lastAt >= cooldown;
}

export function shouldTriggerInAppRunToast(opts: {
  run: Pick<Run, 'taskId' | 'status' | 'groupMemberId'>;
  selectedTaskId: string | null;
  isWindowFocused: boolean;
}): boolean {
  // Never spam per-member completion notifications inside a multi-agent group chat
  if (opts.run.groupMemberId && opts.run.status === 'completed') {
    return false;
  }
  // When watching the active chat in the foreground, routine completion needs no extra toast
  if (
    opts.run.status === 'completed' &&
    opts.isWindowFocused &&
    opts.run.taskId === opts.selectedTaskId
  ) {
    return false;
  }
  return true;
}

function maybeNotifyUser(
  title: string,
  body: string,
  gen: PhasorSettings['general'],
  notif?: PhasorSettings['notifications'],
  kind: DanmakuItem['kind'] = 'info',
  opts?: { urgent?: boolean; isViewingSameTask?: boolean }
): void {
  const now = Date.now();
  const isWindowFocused = isAppWindowFocused();
  const soundOn = notif?.soundEnabled ?? gen.soundEffects;
  const desktopOn = notif?.desktopEnabled ?? gen.desktopNotifications;
  if (soundOn && now - lastChimeAtMs >= SOUND_CHIME_COOLDOWN_MS) {
    lastChimeAtMs = now;
    playPhasorChime(notif?.chimePreset ?? 'crystal', kind);
  }
  if (
    desktopOn &&
    shouldTriggerDesktopNotification({
      kind,
      isWindowFocused,
      isViewingSameTask: opts?.isViewingSameTask,
      urgent: opts?.urgent,
      nowMs: now,
      lastDesktopNotifAtMs: lastDesktopNotificationAtMs
    })
  ) {
    lastDesktopNotificationAtMs = now;
    if (window.phasorDesktop?.showNotification) {
      void window.phasorDesktop.showNotification(title, body);
    } else if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      try {
        new Notification(title, { body });
      } catch {
        // Ignore notification errors
      }
    }
  }
}

export function normalizeOpticalSkin(pref: DanmakuSkin, kind: DanmakuItem['kind']): OpticalSkin {
  if (pref === 'prism' || pref === 'glass') return 'prism';
  if (pref === 'cyber' || pref === 'neon') return 'cyber';
  if (pref === 'aurora' || pref === 'banner') return 'aurora';
  if (pref === 'solar' || pref === 'sticker') return 'solar';
  if (kind === 'crit') return 'solar';
  if (kind === 'milestone') return 'aurora';
  if (kind === 'warning') return 'cyber';
  return 'prism';
}

export function normalizeOpticalMode(pref: DanmakuMode, kind: DanmakuItem['kind']): OpticalMode {
  if (pref === 'island' || pref === 'popup') return 'island';
  if (pref === 'stream' || pref === 'floating') return 'stream';
  if (pref === 'stack') return 'stack';
  return kind === 'crit' || kind === 'warning' || kind === 'milestone' ? 'island' : 'stream';
}

const CANVAS_STORAGE_KEY = 'phasor.canvas.v1';
const CANVAS_MAX_UNDO = 30;
const CANVAS_DEFAULT_ACCENTS: CanvasAccent[] = ['slate', 'slate', 'violet', 'sage', 'sky', 'amber'];
const inFlightHydrations = new Set<string>();
const inFlightFileFetches = new Map<string, Promise<string[]>>();
const TASK_PAYLOAD_LRU_LIMIT = 6;
const openedLoginSessionIds = new Set<string>();
const taskWsVersion = new Map<string, number>();

export function shouldAutoOpenLoginBrowser(
  session: Pick<AgentLoginSession, 'id' | 'authUrl' | 'browserOpenedByCli'>,
  alreadyOpenedIds: Set<string> = openedLoginSessionIds
): boolean {
  if (!session.authUrl) return false;
  if (session.browserOpenedByCli) return false;
  if (alreadyOpenedIds.has(session.id)) return false;
  return true;
}

function bumpTaskWsVersion(taskId: string): void {
  taskWsVersion.set(taskId, (taskWsVersion.get(taskId) ?? 0) + 1);
}

const TERMINAL_RUN_STATUSES = new Set<Run['status']>([
  'completed',
  'failed',
  'cancelled',
  'rate_limited'
]);

export function mergeFetchedRunsWithLive(fetched: Run[], live: Run[] | undefined): Run[] {
  if (!live || live.length === 0) return fetched;
  const liveById = new Map(live.map((r) => [r.id, r]));
  const seen = new Set<string>();
  const merged: Run[] = fetched.map((fRun) => {
    seen.add(fRun.id);
    const lRun = liveById.get(fRun.id);
    if (!lRun) return fRun;
    const fTerminal = TERMINAL_RUN_STATUSES.has(fRun.status);
    const lTerminal = TERMINAL_RUN_STATUSES.has(lRun.status);
    if (lTerminal && !fTerminal) return lRun;
    if (!lTerminal && fTerminal) return fRun;
    if (lRun.endedAt && !fRun.endedAt) return lRun;
    if (
      (lRun.outputTokens ?? 0) > (fRun.outputTokens ?? 0) ||
      (lRun.contextUsedTokens ?? 0) > (fRun.contextUsedTokens ?? 0)
    ) {
      return lRun;
    }
    return fRun;
  });
  for (const lRun of live) {
    if (!seen.has(lRun.id)) {
      merged.push(lRun);
    }
  }
  return merged;
}

export function mergeFetchedNodesWithLive(
  fetched: EventNode[],
  live: EventNode[] | undefined
): EventNode[] {
  if (!live || live.length === 0) return fetched;
  const liveById = new Map(live.map((n) => [n.id, n]));
  const seen = new Set<string>();
  const merged: EventNode[] = fetched.map((fNode) => {
    seen.add(fNode.id);
    const lNode = liveById.get(fNode.id);
    if (lNode && (lNode.content?.length ?? 0) > (fNode.content?.length ?? 0)) {
      return lNode;
    }
    return fNode;
  });
  for (const lNode of live) {
    if (!seen.has(lNode.id)) {
      merged.push(lNode);
    }
  }
  return merged;
}

function evictInactiveTaskPayloads(params: {
  accessOrder: string[];
  touchedIds: string[];
  selectedTaskId: string | null;
  viewMode: MainViewMode;
  tasks: Task[];
  runsByTask: Record<string, Run[]>;
  canvasItems: CanvasWindowLayout[];
  nodesByTask: Record<string, EventNode[]>;
  artifactsByTask: Record<string, Artifact[]>;
  diffByTask: Record<string, DiffResponse>;
  filesByTask: Record<string, string[]>;
  hydratedTaskIds: Record<string, boolean>;
}): {
  taskAccessOrder: string[];
  nodesByTask: Record<string, EventNode[]>;
  artifactsByTask: Record<string, Artifact[]>;
  diffByTask: Record<string, DiffResponse>;
  filesByTask: Record<string, string[]>;
  hydratedTaskIds: Record<string, boolean>;
} {
  const { accessOrder, touchedIds, selectedTaskId, viewMode, tasks, runsByTask, canvasItems } =
    params;

  const nextOrder = [
    ...touchedIds.filter(Boolean),
    ...accessOrder.filter((id) => id && !touchedIds.includes(id))
  ].slice(0, 32);

  const pinned = new Set<string>();
  if (selectedTaskId) {
    pinned.add(selectedTaskId);
    const sel = tasks.find((t) => t.id === selectedTaskId);
    const rootId = sel?.parentTaskId ?? selectedTaskId;
    pinned.add(rootId);
    for (const t of tasks) {
      if (t.parentTaskId === rootId && !t.archived) {
        pinned.add(t.id);
      }
    }
  }
  if (viewMode === 'canvas') {
    for (const item of canvasItems) {
      pinned.add(item.taskId);
    }
  }
  for (const t of tasks) {
    if (t.status === 'running' || (runsByTask[t.id] ?? []).some((r) => r.status === 'running')) {
      pinned.add(t.id);
    }
  }

  let lruKept = 0;
  for (const id of nextOrder) {
    if (pinned.has(id)) continue;
    if (lruKept < TASK_PAYLOAD_LRU_LIMIT) {
      pinned.add(id);
      lruKept += 1;
    }
  }

  let evictedAny = false;
  for (const key of Object.keys(params.hydratedTaskIds)) {
    if (!pinned.has(key)) {
      evictedAny = true;
      break;
    }
  }
  if (!evictedAny) {
    for (const key of Object.keys(params.filesByTask)) {
      if (!pinned.has(key)) {
        evictedAny = true;
        break;
      }
    }
  }

  if (!evictedAny) {
    return {
      taskAccessOrder: nextOrder,
      nodesByTask: params.nodesByTask,
      artifactsByTask: params.artifactsByTask,
      diffByTask: params.diffByTask,
      filesByTask: params.filesByTask,
      hydratedTaskIds: params.hydratedTaskIds
    };
  }

  const filterRecord = <T>(rec: Record<string, T>): Record<string, T> => {
    const out: Record<string, T> = {};
    for (const [k, v] of Object.entries(rec)) {
      if (pinned.has(k)) out[k] = v;
    }
    return out;
  };

  return {
    taskAccessOrder: nextOrder,
    nodesByTask: filterRecord(params.nodesByTask),
    artifactsByTask: filterRecord(params.artifactsByTask),
    diffByTask: filterRecord(params.diffByTask),
    filesByTask: filterRecord(params.filesByTask),
    hydratedTaskIds: filterRecord(params.hydratedTaskIds)
  };
}

export interface AgentAuthModalState {
  open: boolean;
  agentId: AgentId;
  profileId?: string | null;
  createNewSlot?: boolean;
  initialMode?: 'oauth' | 'apikey';
  initialOAuthProvider?: string | null;
}

export type CanvasWidgetKind = 'sticky' | 'preview' | 'section' | 'file-diff' | 'browser';

export interface CanvasWidgetItem {
  id: string;
  kind: CanvasWidgetKind;
  title: string;
  x: number;
  y: number;
  width: number;
  height: number;
  accent: CanvasAccent;
  collapsed?: boolean;
  /** Markdown content for sticky note, or HTML/SVG/Mermaid source for preview card */
  content?: string;
  /** Preview type when kind === 'preview' */
  previewLang?: 'html' | 'svg' | 'mermaid';
  sourceTaskId?: string | null;
  /** Relative file path when kind === 'file-diff' */
  filePath?: string;
  /** Show Git diff instead of source when kind === 'file-diff' */
  diffMode?: boolean;
  /** Live preview URL when kind === 'browser' */
  url?: string;
}

export type { CanvasPipelineEdge };

export interface CanvasBoardViewport {
  x: number;
  y: number;
  zoom: number;
}

export interface CanvasBoardWorkspace {
  id: string;
  name: string;
  items: CanvasWindowLayout[];
  widgets: CanvasWidgetItem[];
  pipelines: CanvasPipelineEdge[];
  viewport?: CanvasBoardViewport | null;
}

const CANVAS_BOARDS_STORAGE_KEY = 'phasor.canvas.boards.v1';

interface PersistedCanvasState {
  items: CanvasWindowLayout[];
  initialized: boolean;
  showMinimap: boolean;
  showRelations: boolean;
}

interface PersistedCanvasBoardsState {
  activeBoardId: string;
  boards: CanvasBoardWorkspace[];
}

export function loadPersistedCanvasState(): PersistedCanvasState {
  try {
    const raw = window.localStorage.getItem(CANVAS_STORAGE_KEY);
    if (!raw) {
      return { items: [], initialized: false, showMinimap: true, showRelations: false };
    }
    const parsed = JSON.parse(raw) as Partial<PersistedCanvasState>;
    const items = Array.isArray(parsed.items) ? parsed.items : [];
    return {
      items,
      initialized: Boolean(parsed.initialized),
      showMinimap: typeof parsed.showMinimap === 'boolean' ? parsed.showMinimap : true,
      showRelations: typeof parsed.showRelations === 'boolean' ? parsed.showRelations : false
    };
  } catch {
    return { items: [], initialized: false, showMinimap: true, showRelations: false };
  }
}

export function loadPersistedCanvasBoards(
  fallbackItems: CanvasWindowLayout[]
): PersistedCanvasBoardsState {
  try {
    const raw = window.localStorage.getItem(CANVAS_BOARDS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedCanvasBoardsState>;
      if (Array.isArray(parsed.boards) && parsed.boards.length > 0) {
        const boards = parsed.boards.map((b) => ({
          id: b.id || `board-${Math.random().toString(36).slice(2, 8)}`,
          name: b.name || 'Workspace',
          items: Array.isArray(b.items) ? b.items : [],
          widgets: Array.isArray(b.widgets) ? b.widgets : [],
          pipelines: Array.isArray(b.pipelines) ? b.pipelines : [],
          viewport: b.viewport ?? null
        }));
        const activeBoardId =
          parsed.activeBoardId && boards.some((b) => b.id === parsed.activeBoardId)
            ? parsed.activeBoardId
            : boards[0].id;
        return { activeBoardId, boards };
      }
    }
  } catch {
    // Fall through to default board migration
  }
  return {
    activeBoardId: 'default',
    boards: [
      {
        id: 'default',
        name: '默认画布',
        items: fallbackItems,
        widgets: [],
        pipelines: []
      }
    ]
  };
}

function collectAllBoardPipelines(boards: CanvasBoardWorkspace[]): CanvasPipelineEdge[] {
  const byId = new Map<string, CanvasPipelineEdge>();
  for (const board of boards) {
    for (const edge of board.pipelines ?? []) {
      byId.set(edge.id, edge);
    }
  }
  return [...byId.values()];
}

function mergeDaemonPipelinesIntoBoards(
  boards: CanvasBoardWorkspace[],
  activeBoardId: string,
  daemonPipelines: CanvasPipelineEdge[]
): { boards: CanvasBoardWorkspace[]; activePipelines: CanvasPipelineEdge[] } {
  const daemonById = new Map(daemonPipelines.map((p) => [p.id, p]));
  const placedIds = new Set<string>();
  let nextBoards = boards.map((board) => {
    const updated = (board.pipelines ?? [])
      .filter((edge) => daemonById.has(edge.id))
      .map((edge) => {
        placedIds.add(edge.id);
        return daemonById.get(edge.id)!;
      });
    return { ...board, pipelines: updated };
  });
  const unplaced = daemonPipelines.filter((edge) => !placedIds.has(edge.id));
  if (unplaced.length > 0) {
    nextBoards = nextBoards.map((board) =>
      board.id === activeBoardId
        ? { ...board, pipelines: [...board.pipelines, ...unplaced] }
        : board
    );
  }
  const activeBoard = nextBoards.find((b) => b.id === activeBoardId) ?? nextBoards[0];
  return {
    boards: nextBoards,
    activePipelines: activeBoard?.pipelines ?? []
  };
}

function syncBoardPipelinesToDaemon(boards: CanvasBoardWorkspace[]): void {
  const allPipelines = collectAllBoardPipelines(boards);
  void api.updateSettings({ canvasPipelines: allPipelines }).catch(() => {
    // Keep local optimistic state if daemon settings sync temporarily fails
  });
}

function savePersistedCanvasBoards(state: PersistedCanvasBoardsState): void {
  try {
    window.localStorage.setItem(CANVAS_BOARDS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage write errors
  }
}

function savePersistedCanvasState(state: PersistedCanvasState): void {
  try {
    window.localStorage.setItem(CANVAS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage write errors
  }
}

function syncActiveBoardItems(
  boards: CanvasBoardWorkspace[],
  activeBoardId: string,
  items: CanvasWindowLayout[]
): CanvasBoardWorkspace[] {
  return boards.map((b) => (b.id === activeBoardId ? { ...b, items } : b));
}

function persistCanvasItemsAndBoards(params: {
  items: CanvasWindowLayout[];
  initialized: boolean;
  showMinimap: boolean;
  showRelations: boolean;
  activeBoardId: string;
  boards: CanvasBoardWorkspace[];
}): void {
  savePersistedCanvasState({
    items: params.items,
    initialized: params.initialized,
    showMinimap: params.showMinimap,
    showRelations: params.showRelations
  });
  savePersistedCanvasBoards({
    activeBoardId: params.activeBoardId,
    boards: params.boards
  });
}

const initialCanvasBoards = loadPersistedCanvasBoards(loadPersistedCanvasState().items);
const initialActiveBoard =
  initialCanvasBoards.boards.find((b) => b.id === initialCanvasBoards.activeBoardId) ??
  initialCanvasBoards.boards[0];

export function computePresetLayout(
  items: CanvasWindowLayout[],
  preset: CanvasLayoutPreset
): CanvasWindowLayout[] {
  const config =
    preset === 'columns-2'
      ? { cols: 2, width: 680, height: 680, gapX: 36, gapY: 36 }
      : preset === 'grid-3col'
        ? { cols: 3, width: 560, height: 500, gapX: 32, gapY: 32 }
        : { cols: 2, width: 620, height: 520, gapX: 36, gapY: 36 };

  return items.map((item, idx) => {
    const col = idx % config.cols;
    const row = Math.floor(idx / config.cols);
    return {
      ...item,
      x: 40 + col * (config.width + config.gapX),
      y: 40 + row * (config.height + config.gapY),
      width: config.width,
      height: config.height,
      minimized: false
    };
  });
}

function nextCanvasSlotPosition(items: CanvasWindowLayout[]): { x: number; y: number } {
  const width = 620;
  const height = 520;
  const gapX = 36;
  const gapY = 36;
  const idx = items.length;
  const col = idx % 2;
  const row = Math.floor(idx / 2);
  return {
    x: 40 + col * (width + gapX),
    y: 40 + row * (height + gapY)
  };
}

export function detectSystemLocale(languages?: readonly string[], primaryLang?: string): Locale {
  const candidates: string[] = [];
  if (Array.isArray(languages)) {
    candidates.push(...languages);
  }
  if (primaryLang) {
    candidates.push(primaryLang);
  }
  const first = candidates
    .find((l) => typeof l === 'string' && l.trim().length > 0)
    ?.trim()
    .toLowerCase();
  if (!first) return 'en';
  return first.startsWith('zh') ? 'zh' : 'en';
}

function loadInitialLocale(): Locale {
  let resolved: Locale = 'en';
  try {
    const saved = window.localStorage.getItem('phasor.locale');
    if (saved === 'en' || saved === 'zh') {
      resolved = saved;
    } else if (typeof navigator !== 'undefined') {
      resolved = detectSystemLocale(navigator.languages, navigator.language);
    }
  } catch {
    if (typeof navigator !== 'undefined') {
      resolved = detectSystemLocale(navigator.languages, navigator.language);
    }
  }
  try {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = resolved === 'zh' ? 'zh-CN' : 'en';
      document.title =
        resolved === 'zh'
          ? 'Phasor — 多 Agent 编排工作台'
          : 'Phasor — Multi-Agent Orchestration Workbench';
    }
  } catch {
    // Ignore non-DOM environments
  }
  return resolved;
}

interface PhasorUiState {
  locale: Locale;
  connected: boolean;
  agents: AgentDetection[];
  specialists: SpecialistPreset[];
  tasks: Task[];
  selectedTaskId: string | null;
  runsByTask: Record<string, Run[]>;
  nodesByTask: Record<string, EventNode[]>;
  artifactsByTask: Record<string, Artifact[]>;
  diffByTask: Record<string, DiffResponse>;
  filesByTask: Record<string, string[]>;
  hydratedTaskIds: Record<string, boolean>;
  taskAccessOrder: string[];
  quotas: QuotaProfile[];
  settings: PhasorSettings;
  systemProxy: string | null;
  approvals: ApprovalRequest[];
  questions: UserQuestionRequest[];
  streamingNodeIds: Record<string, boolean>;
  runtimeTargets: RuntimeTargetEntry[];
  activeTargetId: string;
  switchingTargetId: string | null;
  targetConnectionVersion: number;

  viewMode: MainViewMode;
  sidebarTab: SidebarTab;
  inspectorTab: InspectorTab;
  inspectorPanels: InspectorTab[];
  showInspector: boolean;
  showTerminal: boolean;
  highlightedNodeId: string | null;
  chatFocusTarget: {
    taskId: string;
    nodeId: string | null;
    runId: string | null;
    seq: number;
  } | null;
  showQuotaModal: boolean;
  showCreateModal: boolean;
  createModalDefaultRepo: string | null;
  showAgentGroupLobby: boolean;
  agentGroupLobbyDefaultRepo: string | null;
  agentGroupEligibility: AgentGroupEligibility[];
  loadingGroupEligibility: boolean;
  pendingDeleteTaskId: string | null;
  showSettingsModal: boolean;
  settingsTab: SettingsTab;
  installJobs: Record<string, AgentInstallJob>;
  providerBalances: Record<string, AccountBalanceInfo>;
  activeLoginSession: AgentLoginSession | null;
  authModalState: AgentAuthModalState | null;
  previewFile: PreviewFileState | null;
  pickedBrowserElementsByTask: Record<string, PickedBrowserElement[]>;
  browserControlByTask: Record<string, BrowserControlState>;
  browserActivityByTask: Record<string, BrowserActivityState>;
  browserTimelineByTask: Record<string, BrowserTimelineEntry[]>;
  browserOriginApprovals: BrowserOriginApprovalRequest[];
  pluginsRevision: number;
  pendingComposerInsert: { taskId: string; text: string; nonce: number } | null;
  composerFocusNonce: number;
  pendingVoiceHotkey: boolean;
  danmakuItems: DanmakuItem[];
  resourceSnapshot: ResourceSnapshot | null;
  inspectorWidth: number;
  inspectorMaximized: boolean;
  agentGroupPresences: Record<string, AgentGroupPresence>;
  pendingReplyQuoteByTask: Record<string, GroupReplyQuote | null>;

  botState: BotStateSnapshot;
  showBotDock: boolean;
  showBotInspector: boolean;
  botDockTab: BotSectionTab;
  activeBotTarget: BotTargetSelection;

  canvasItems: CanvasWindowLayout[];
  canvasInitialized: boolean;
  canvasPast: CanvasWindowLayout[][];
  canvasFuture: CanvasWindowLayout[][];
  canvasShowMinimap: boolean;
  canvasShowRelations: boolean;
  canvasBroadcastOpen: boolean;
  canvasBroadcastTaskIds: string[];
  canvasFocusSeq: { taskId: string; seq: number } | null;
  canvasLayoutVersion: number;
  canvasWidgets: CanvasWidgetItem[];
  canvasPipelines: CanvasPipelineEdge[];
  canvasBoards: CanvasBoardWorkspace[];
  activeCanvasBoardId: string;

  setLocale: (locale: Locale) => void;
  setConnected: (connected: boolean) => void;
  setViewMode: (mode: MainViewMode) => void;
  setSidebarTab: (tab: SidebarTab) => void;
  createQuickSession: (repoPath?: string) => Promise<Task>;
  createAgentGroupSession: (input: {
    title: string;
    repoPath: string;
    groupConfig: AgentGroupConfig;
  }) => Promise<Task>;
  setPendingReplyQuote: (taskId: string, quote: GroupReplyQuote | null) => void;
  continueAgentGroupRound: (taskId: string, prompt?: string) => Promise<void>;
  stopAgentGroupRound: (taskId: string) => Promise<void>;
  spawnAgentGroupWorktree: (
    taskId: string,
    input: SpawnAgentGroupWorktreeInput
  ) => Promise<{ worker: Task; run: Run | null }>;
  toggleTaskNodeReaction: (taskId: string, nodeId: string, emoji: string) => Promise<void>;
  promoteSessionToTask: (taskId: string) => Promise<void>;
  createSubTopic: (parentId: string, input?: Partial<CreateSubTopicInput>) => Promise<Task>;
  mergeSubTopicToParent: (
    subTaskId: string,
    input?: Partial<MergeSubTopicBackInput>
  ) => Promise<void>;
  promoteSubTopic: (subTaskId: string) => Promise<void>;
  openTopicTreeOnCanvas: (parentId: string) => void;
  setInspectorTab: (tab: InspectorTab) => void;
  setShowInspector: (open: boolean) => void;
  setInspectorWidth: (width: number) => void;
  setInspectorMaximized: (maximized: boolean) => void;
  toggleInspectorDockTab: (tab: InspectorTab) => void;
  closeInspectorPanel: (tab: InspectorTab) => void;
  soloInspectorPanel: (tab: InspectorTab) => void;
  setShowTerminal: (open: boolean) => void;
  pushDanmaku: (
    item: Omit<DanmakuItem, 'id' | 'skin' | 'mode' | 'lane' | 'createdAt'> & {
      skin?: OpticalSkin;
      mode?: OpticalMode;
    }
  ) => void;
  dismissDanmaku: (id: string) => void;
  clearDanmaku: () => void;
  setHighlightedNodeId: (id: string | null) => void;
  openProcessTreeInInspector: (nodeId?: string | null) => void;
  focusNodeInChat: (taskId: string, nodeId: string | null, runId?: string | null) => Promise<void>;
  openTaskReviewInInspector: (taskId: string) => Promise<void>;
  setShowQuotaModal: (open: boolean) => void;
  setShowCreateModal: (open: boolean, defaultRepoPath?: string | null) => void;
  openAgentGroupLobby: (defaultRepoPath?: string | null) => void;
  closeAgentGroupLobby: () => void;
  refreshAgentGroupEligibility: (refresh?: boolean) => Promise<void>;
  requestDeleteTask: (taskId: string) => void;
  closeDeleteTaskDialog: () => void;
  openSettings: (tab?: SettingsTab) => void;
  closeSettings: () => void;
  openAuthModal: (opts: Omit<AgentAuthModalState, 'open'>) => void;
  closeAuthModal: () => void;
  clearStaleLoginSession: () => void;
  startAgentInstall: (agentId: AgentId, useMirror?: boolean) => Promise<AgentInstallJob>;
  cancelAgentInstall: (jobId: string) => Promise<void>;
  checkAgentUpdates: (agentId?: AgentId) => Promise<AgentDetection[]>;
  updateAllAgents: (useMirror?: boolean) => Promise<AgentInstallJob[]>;
  startAgentLogin: (input: {
    agentId: AgentId;
    profileId?: string | null;
    createNewSlot?: boolean;
    setAsDefault?: boolean;
    loginMode?: AgentLoginMode;
    oauthProvider?: string;
    oauthMethod?: string;
    forceReauth?: boolean;
    labelHint?: string;
  }) => Promise<AgentLoginSession>;
  submitAgentLoginCode: (sessionId: string, code: string) => Promise<void>;
  cancelAgentLogin: (sessionId: string) => Promise<void>;
  switchAgentAccount: (profileId: string) => Promise<void>;
  deleteQuota: (profileId: string) => Promise<void>;
  saveSettings: (patch: Partial<PhasorSettings>) => Promise<void>;
  setPreviewFile: (file: PreviewFileState | null) => void;
  openFileInInspector: (
    taskId: string,
    filePath: string,
    options?: OpenFileOptions
  ) => Promise<void>;
  attachPickedBrowserElement: (taskId: string, element: PickedBrowserElement) => void;
  removePickedBrowserElement: (taskId: string, elementId: string) => void;
  clearPickedBrowserElements: (taskId: string) => void;
  insertTextIntoComposer: (taskId: string, text: string) => void;
  consumeComposerInsert: (nonce: number) => void;
  consumePendingVoiceHotkey: () => void;

  bootstrap: () => Promise<void>;
  refreshResources: () => Promise<void>;
  refreshRuntimeTargets: () => Promise<void>;
  connectRuntimeTarget: (targetId: string) => Promise<RuntimeTargetConnectionState>;
  disconnectRuntimeTarget: (targetId: string) => Promise<void>;
  selectRuntimeTarget: (targetId: string) => Promise<void>;
  refreshAgents: () => Promise<void>;
  refreshProviderBalances: (force?: boolean) => Promise<void>;
  selectTask: (taskId: string | null) => Promise<void>;
  hydrateTasks: (taskIds: string[]) => Promise<void>;
  refreshDiff: (taskId: string) => Promise<void>;
  refreshTaskFiles: (taskId: string, force?: boolean) => Promise<string[]>;
  applyWsEvent: (evt: WsEvent) => void;

  ensureCanvasInitialized: () => void;
  addTaskToCanvas: (taskId: string, position?: { x: number; y: number }, focus?: boolean) => void;
  removeTaskFromCanvas: (taskId: string) => void;
  updateCanvasWindow: (
    taskId: string,
    patch: Partial<CanvasWindowLayout>,
    recordUndo?: boolean
  ) => void;
  commitCanvasPositions: (
    updates: Array<{ taskId: string; x: number; y: number; width?: number; height?: number }>,
    recordUndo?: boolean
  ) => void;
  applyCanvasPreset: (preset: CanvasLayoutPreset) => void;
  populateActiveToCanvas: () => void;
  clearCanvas: () => void;
  undoCanvasLayout: () => void;
  redoCanvasLayout: () => void;
  setCanvasShowMinimap: (show: boolean) => void;
  setCanvasShowRelations: (show: boolean) => void;
  setCanvasBroadcastOpen: (open: boolean) => void;
  toggleCanvasBroadcastTask: (taskId: string) => void;
  setCanvasBroadcastTasks: (ids: string[]) => void;
  requestCanvasFocus: (taskId: string) => void;
  addCanvasWidget: (widget: Omit<CanvasWidgetItem, 'id'> & { id?: string }) => string;
  updateCanvasWidget: (id: string, patch: Partial<CanvasWidgetItem>) => void;
  removeCanvasWidget: (id: string) => void;
  pinPreviewToCanvas: (input: {
    title: string;
    content: string;
    previewLang: 'html' | 'svg' | 'mermaid';
    sourceTaskId?: string | null;
  }) => void;
  pinFileToCanvas: (input: { taskId: string; filePath: string; diffMode?: boolean }) => void;
  pinBrowserToCanvas: (input: {
    title?: string;
    url: string;
    sourceTaskId?: string | null;
  }) => void;
  addCanvasPipeline: (sourceTaskId: string, targetTaskId: string, promptPrefix?: string) => void;
  removeCanvasPipeline: (id: string) => void;
  toggleCanvasPipeline: (id: string) => void;
  updateCanvasPipeline: (
    id: string,
    patch: Partial<
      Pick<
        CanvasPipelineEdge,
        'promptPrefix' | 'enabled' | 'lastTriggeredAt' | 'lastTriggeredRunId'
      >
    >
  ) => void;
  triggerCanvasPipelineNow: (id: string) => Promise<boolean>;
  setCanvasBoardViewport: (boardId: string, viewport: CanvasBoardViewport) => void;
  createCanvasBoard: (name: string) => void;
  switchCanvasBoard: (boardId: string) => void;
  renameCanvasBoard: (boardId: string, name: string) => void;
  deleteCanvasBoard: (boardId: string) => void;
  applyCanvasRepoClusterLayout: () => void;
  batchUpdateCanvasWindows: (taskIds: string[], patch: Partial<CanvasWindowLayout>) => void;

  setShowBotDock: (open: boolean) => void;
  setShowBotInspector: (open: boolean) => void;
  setBotDockTab: (tab: BotSectionTab) => void;
  toggleBot: (enabled: boolean) => Promise<void>;
  refreshBotState: () => Promise<void>;
  selectBotTarget: (target: BotTargetSelection) => void;
  sendBotMessage: (message: string, repoPath?: string) => Promise<void>;
  sendBotChannelMessage: (input: BotChatInput) => Promise<void>;
  cancelBotChat: (botId?: string, groupId?: string) => Promise<void>;
  retryBotMessage: (messageId: string) => Promise<void>;
  clearBotMessages: (channelKind?: 'direct' | 'group', channelId?: string) => Promise<void>;
  createBotProfile: (input: CreateBotProfileInput) => Promise<BotProfile>;
  updateBotProfile: (id: string, patch: UpdateBotProfileInput) => Promise<BotProfile>;
  deleteBotProfile: (id: string) => Promise<void>;
  retryBotBootstrap: (id: string) => Promise<void>;
  runBotAutomation: (
    botId: string,
    automationId: string
  ) => Promise<{ ok: boolean; summary: string }>;
  retryBotJob: (jobId: string) => Promise<void>;
  cancelBotJob: (jobId: string) => Promise<void>;
  resolveBotInboxItem: (
    id: string,
    input: { optionId?: string; decision?: string; note?: string }
  ) => Promise<void>;
  dismissBotInboxItem: (id: string) => Promise<void>;
  createBotGroup: (input: CreateBotGroupInput) => Promise<BotGroup>;
  updateBotGroup: (id: string, patch: UpdateBotGroupInput) => Promise<BotGroup>;
  deleteBotGroup: (id: string) => Promise<void>;
  continueBotGroupDiscussion: (groupId: string, prompt?: string) => Promise<void>;
  removeQueuedBotGroupMessage: (groupId: string, queueId: string) => Promise<void>;
  pinBotGroupDecision: (
    groupId: string,
    input: { content: string; sourceMessageId?: string | null; authorName?: string | null }
  ) => Promise<void>;
  unpinBotGroupDecision: (groupId: string, pinId: string) => Promise<void>;
  spawnBotGroupWorktree: (
    groupId: string,
    input: SpawnBotGroupWorktreeInput
  ) => Promise<{ task: Task; run: Run }>;
  toggleBotMessageReaction: (messageId: string, emoji: string) => Promise<void>;
  executeBotAction: (input: {
    messageId?: string;
    actionId?: string;
    kind: BotActionKind;
    payload: Record<string, unknown>;
  }) => Promise<void>;
  runBotPatrol: () => Promise<void>;
  generateBotBriefing: () => Promise<void>;
  upsertBotMemory: (input: UpsertBotMemoryInput) => Promise<void>;
  deleteBotMemory: (id: string) => Promise<void>;
  upsertBotPlaybook: (input: UpsertBotPlaybookInput) => Promise<void>;
  deleteBotPlaybook: (id: string) => Promise<void>;
  runBotPlaybook: (id: string, topic?: string, repoPath?: string) => Promise<void>;
  stopRun: (runId: string, taskId?: string) => Promise<void>;
}

const initialCanvas = loadPersistedCanvasState();

interface PendingNodeDelta {
  taskId: string;
  nodeId: string;
  delta: string;
  done: boolean;
}

const pendingNodeDeltas = new Map<string, PendingNodeDelta>();
let deltaFlushRafId: number | null = null;

function flushNodeDeltas(
  setState: (
    partial:
      | Partial<PhasorUiState>
      | ((state: PhasorUiState) => Partial<PhasorUiState> | PhasorUiState)
  ) => void
): void {
  if (deltaFlushRafId !== null && typeof cancelAnimationFrame !== 'undefined') {
    cancelAnimationFrame(deltaFlushRafId);
  }
  deltaFlushRafId = null;
  if (pendingNodeDeltas.size === 0) return;

  const batch = Array.from(pendingNodeDeltas.values());
  pendingNodeDeltas.clear();

  const byTask = new Map<string, Map<string, PendingNodeDelta>>();
  for (const item of batch) {
    let taskMap = byTask.get(item.taskId);
    if (!taskMap) {
      taskMap = new Map();
      byTask.set(item.taskId, taskMap);
    }
    taskMap.set(item.nodeId, item);
  }

  setState((state) => {
    const nextNodesByTask = { ...state.nodesByTask };
    const nextStreaming = { ...state.streamingNodeIds };
    let nodesChanged = false;

    for (const [taskId, nodeMap] of byTask) {
      const list = nextNodesByTask[taskId];
      if (!list || list.length === 0) {
        for (const [nodeId, item] of nodeMap) {
          if (item.done) {
            delete nextStreaming[nodeId];
          } else {
            nextStreaming[nodeId] = true;
          }
        }
        continue;
      }

      let taskModified = false;
      const updatedList = list.map((n) => {
        const entry = nodeMap.get(n.id);
        if (!entry) return n;
        taskModified = true;
        return { ...n, content: n.content + entry.delta };
      });

      if (taskModified) {
        nextNodesByTask[taskId] = updatedList;
        nodesChanged = true;
      }

      for (const [nodeId, item] of nodeMap) {
        if (item.done) {
          delete nextStreaming[nodeId];
        } else {
          nextStreaming[nodeId] = true;
        }
      }
    }

    return {
      ...(nodesChanged ? { nodesByTask: nextNodesByTask } : {}),
      streamingNodeIds: nextStreaming
    };
  });
}

export const usePhasorStore = create<PhasorUiState>((set, get) => ({
  locale: loadInitialLocale(),
  connected: false,
  agents: [],
  specialists: [],
  tasks: [],
  selectedTaskId: null,
  runsByTask: {},
  nodesByTask: {},
  artifactsByTask: {},
  diffByTask: {},
  filesByTask: {},
  hydratedTaskIds: {},
  taskAccessOrder: [],
  quotas: [],
  settings: DEFAULT_SETTINGS,
  systemProxy: null,
  approvals: [],
  questions: [],
  streamingNodeIds: {},
  runtimeTargets: [],
  activeTargetId: 'local',
  switchingTargetId: null,
  targetConnectionVersion: 0,

  viewMode: 'chat',
  sidebarTab: 'tasks',
  inspectorTab: 'files',
  inspectorPanels: [],
  showInspector: false,
  showTerminal: false,
  highlightedNodeId: null,
  chatFocusTarget: null,
  showQuotaModal: false,
  showCreateModal: false,
  createModalDefaultRepo: null,
  showAgentGroupLobby: false,
  agentGroupLobbyDefaultRepo: null,
  agentGroupEligibility: [],
  loadingGroupEligibility: false,
  pendingDeleteTaskId: null,
  showSettingsModal: false,
  settingsTab: 'agents',
  installJobs: {},
  providerBalances: {},
  activeLoginSession: null,
  authModalState: null,
  previewFile: null,
  pickedBrowserElementsByTask: {},
  agentGroupPresences: {},
  pendingReplyQuoteByTask: {},
  browserControlByTask: {},
  browserActivityByTask: {},
  browserTimelineByTask: {},
  browserOriginApprovals: [],
  pluginsRevision: 0,
  pendingComposerInsert: null,
  composerFocusNonce: 0,
  pendingVoiceHotkey: false,
  danmakuItems: [],
  resourceSnapshot: null,
  inspectorWidth: 640,
  inspectorMaximized: false,

  botState: {
    status: {
      enabled: false,
      busy: false,
      busyBotIds: [],
      lastPatrolAt: null,
      activeAlertsCount: 0,
      telegramConnected: false,
      feishuReady: false,
      feishuWsConnected: false,
      memoriesCount: 0,
      playbooksCount: 0,
      botsCount: 0,
      groupsCount: 0
    },
    profiles: [],
    groups: [],
    workItems: [],
    jobs: [],
    runs: [],
    inbox: [],
    triggers: [],
    messages: [],
    memories: [],
    playbooks: []
  },
  showBotDock: false,
  showBotInspector:
    typeof window !== 'undefined' &&
    window.localStorage.getItem('phasor_bot_inspector_open') === '1',
  botDockTab: 'chat',
  activeBotTarget: { kind: 'bot', id: 'default-bot' },

  canvasItems: initialActiveBoard?.items ?? initialCanvas.items,
  canvasInitialized: initialCanvas.initialized,
  canvasPast: [],
  canvasFuture: [],
  canvasShowMinimap: initialCanvas.showMinimap,
  canvasShowRelations: initialCanvas.showRelations,
  canvasBroadcastOpen: false,
  canvasBroadcastTaskIds: [],
  canvasFocusSeq: null,
  canvasLayoutVersion: 0,
  canvasWidgets: initialActiveBoard?.widgets ?? [],
  canvasPipelines: initialActiveBoard?.pipelines ?? [],
  canvasBoards: initialCanvasBoards.boards,
  activeCanvasBoardId: initialCanvasBoards.activeBoardId,

  setLocale: (locale) => {
    try {
      window.localStorage.setItem('phasor.locale', locale);
      document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en';
      document.title =
        locale === 'zh'
          ? 'Phasor — 多 Agent 编排工作台'
          : 'Phasor — Multi-Agent Orchestration Workbench';
    } catch {
      // Ignore storage errors
    }
    set({ locale });
  },
  setConnected: (connected) => set({ connected }),
  setViewMode: (viewMode) => set({ viewMode, showAgentGroupLobby: false }),
  setSidebarTab: (sidebarTab) =>
    set((_state) => ({
      sidebarTab,
      ...(sidebarTab === 'bot'
        ? { viewMode: 'chat' as const, showBotDock: false, showAgentGroupLobby: false }
        : {})
    })),
  async createQuickSession(repoPathOverride) {
    const state = get();
    const selectedTask = state.tasks.find((t) => t.id === state.selectedTaskId);
    const repoPath =
      repoPathOverride?.trim() ||
      selectedTask?.repoPath ||
      state.settings.projects[0]?.repoPath ||
      'D:\\Phasor';
    const preferredAgent =
      state.agents.find((a) => a.mode === 'cli' && a.authStatus === 'ready') ??
      state.agents.find((a) => a.available) ??
      state.agents[0];
    const agentId = preferredAgent?.id ?? 'simulator';
    const resolved = resolveAgentSelectionDefaults(
      agentId,
      state.settings,
      state.agents,
      state.quotas
    );
    const created = await api.createTask({
      title: state.locale === 'zh' ? '新会话' : 'New Session',
      description: '',
      repoPath,
      useWorktree: false,
      activeAgentId: agentId,
      activeProfileId: resolved.profileId,
      activeModel: resolved.model,
      executionMode: state.settings.permissions.defaultExecutionMode ?? 'full-auto',
      reasoningEffort: resolved.reasoningEffort,
      previewUrl: null,
      kind: 'session'
    });
    await get().selectTask(created.id);
    set({ sidebarTab: 'sessions', viewMode: 'chat' });
    return created;
  },
  async createAgentGroupSession(input) {
    const state = get();
    const lead = input.groupConfig.members[0];
    const resolved = resolveAgentSelectionDefaults(
      lead.agentId,
      state.settings,
      state.agents,
      state.quotas
    );
    const created = await api.createTask({
      title: input.title.trim(),
      description: input.groupConfig.systemPrompt || '',
      repoPath: input.repoPath.trim(),
      useWorktree: false,
      worktreeMode: 'shared_parent',
      kind: 'session',
      activeAgentId: lead.agentId,
      activeProfileId: lead.profileId ?? resolved.profileId,
      activeModel: lead.model ?? resolved.model,
      executionMode: state.settings.permissions.defaultExecutionMode ?? 'full-auto',
      reasoningEffort: lead.reasoningEffort ?? resolved.reasoningEffort,
      previewUrl: null,
      groupConfig: input.groupConfig
    });
    await get().selectTask(created.id);
    set({ sidebarTab: 'sessions', viewMode: 'chat' });
    return created;
  },
  setPendingReplyQuote(taskId, quote) {
    set((state) => ({
      pendingReplyQuoteByTask: {
        ...state.pendingReplyQuoteByTask,
        [taskId]: quote
      }
    }));
  },
  async continueAgentGroupRound(taskId, prompt) {
    await api.continueAgentGroupRound(taskId, prompt);
  },
  async stopAgentGroupRound(taskId) {
    await api.stopAgentGroupRound(taskId);
  },
  async spawnAgentGroupWorktree(taskId, input) {
    return api.spawnAgentGroupWorktree(taskId, input);
  },
  async toggleTaskNodeReaction(taskId, nodeId, emoji) {
    const updated = await api.toggleTaskNodeReaction(taskId, nodeId, {
      emoji,
      actorId: 'user',
      actorName: 'You'
    });
    set((state) => ({
      tasks: state.tasks.map((t) => (t.id === updated.id ? { ...t, ...updated } : t))
    }));
  },
  async promoteSessionToTask(taskId) {
    await api.updateTask(taskId, { kind: 'task' });
    set({ sidebarTab: 'tasks' });
  },
  async createSubTopic(parentId, input = {}) {
    const created = await api.createSubTopic(parentId, input);
    set((state) => ({
      tasks: [created, ...state.tasks.filter((t) => t.id !== created.id)]
    }));
    await get().selectTask(created.id);
    return created;
  },
  async mergeSubTopicToParent(subTaskId, input = {}) {
    const { parentTask } = await api.mergeSubTopicToParent(subTaskId, input);
    await get().selectTask(parentTask.id);
  },
  async promoteSubTopic(subTaskId) {
    const promoted = await api.promoteSubTopic(subTaskId);
    set((state) => ({
      tasks: state.tasks.map((t) => (t.id === promoted.id ? promoted : t))
    }));
  },
  openTopicTreeOnCanvas(parentId) {
    const all = get().tasks;
    const root = all.find((t) => t.id === parentId);
    if (!root) return;
    const children = all.filter((t) => t.parentTaskId === parentId && !t.archived);
    set({ viewMode: 'canvas' });
    get().addTaskToCanvas(root.id, undefined, true);
    for (const child of children) {
      get().addTaskToCanvas(child.id, undefined, false);
    }
    get().applyCanvasPreset('columns-2');
  },
  setInspectorTab: (tab) =>
    set((state) => {
      if (!state.showInspector) {
        return { showInspector: true, inspectorTab: tab, inspectorPanels: [tab] };
      }
      const next = state.inspectorPanels.includes(tab)
        ? state.inspectorPanels
        : INSPECTOR_PANEL_ORDER.filter((p) => p === tab || state.inspectorPanels.includes(p));
      return { showInspector: true, inspectorTab: tab, inspectorPanels: next };
    }),
  setShowInspector: (showInspector) =>
    set((state) => {
      if (showInspector && state.inspectorPanels.length === 0) {
        const fallbackTab = state.inspectorTab || 'files';
        return { showInspector: true, inspectorPanels: [fallbackTab], inspectorTab: fallbackTab };
      }
      return { showInspector };
    }),
  setInspectorWidth: (inspectorWidth) =>
    set({
      inspectorWidth: Math.max(
        INSPECTOR_MIN_WIDTH,
        Math.min(INSPECTOR_MAX_WIDTH, Math.round(inspectorWidth))
      )
    }),
  setInspectorMaximized: (inspectorMaximized) => set({ inspectorMaximized }),
  toggleInspectorDockTab: (tab) =>
    set((state) => {
      if (!state.showInspector) {
        return { showInspector: true, inspectorPanels: [tab], inspectorTab: tab };
      }
      if (state.inspectorPanels.includes(tab)) {
        const next = state.inspectorPanels.filter((p) => p !== tab);
        if (next.length === 0) {
          return { showInspector: false, inspectorMaximized: false };
        }
        return { inspectorPanels: next, inspectorTab: next[0] };
      }
      const next = INSPECTOR_PANEL_ORDER.filter(
        (p) => p === tab || state.inspectorPanels.includes(p)
      );
      return { showInspector: true, inspectorPanels: next, inspectorTab: tab };
    }),
  closeInspectorPanel: (tab) =>
    set((state) => {
      const next = state.inspectorPanels.filter((p) => p !== tab);
      if (next.length === 0) {
        return { showInspector: false, inspectorMaximized: false };
      }
      return {
        inspectorPanels: next,
        inspectorTab: state.inspectorTab === tab ? next[0] : state.inspectorTab
      };
    }),
  soloInspectorPanel: (tab) =>
    set({ showInspector: true, inspectorPanels: [tab], inspectorTab: tab }),
  setShowTerminal: (showTerminal) => set({ showTerminal }),
  pushDanmaku: (item) => {
    const notif = get().settings.notifications;
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const next: DanmakuItem = {
      id,
      badge: item.badge,
      text: item.text,
      kind: item.kind,
      skin: item.skin ?? normalizeOpticalSkin(notif.danmakuSkin, item.kind),
      mode: item.mode ?? normalizeOpticalMode(notif.danmakuMode, item.kind),
      lane: Math.floor(Math.random() * 4),
      agentId: item.agentId,
      taskId: item.taskId,
      approvalId: item.approvalId,
      metrics: item.metrics,
      createdAt: Date.now()
    };
    set((state) => ({ danmakuItems: [...state.danmakuItems.slice(-14), next] }));
    setTimeout(() => {
      set((state) => ({ danmakuItems: state.danmakuItems.filter((d) => d.id !== id) }));
    }, 18000);
  },
  dismissDanmaku: (id) =>
    set((state) => ({ danmakuItems: state.danmakuItems.filter((d) => d.id !== id) })),
  clearDanmaku: () => set({ danmakuItems: [] }),
  setHighlightedNodeId: (highlightedNodeId) => set({ highlightedNodeId }),
  openProcessTreeInInspector: (nodeId = null) =>
    set((state) => {
      if (!state.showInspector) {
        return {
          showInspector: true,
          inspectorTab: 'tree',
          inspectorPanels: ['tree'],
          highlightedNodeId: nodeId
        };
      }
      const next = state.inspectorPanels.includes('tree')
        ? state.inspectorPanels
        : INSPECTOR_PANEL_ORDER.filter((p) => p === 'tree' || state.inspectorPanels.includes(p));
      return {
        showInspector: true,
        inspectorTab: 'tree',
        inspectorPanels: next,
        highlightedNodeId: nodeId
      };
    }),
  async focusNodeInChat(taskId, nodeId, runId = null) {
    if (get().selectedTaskId !== taskId) {
      await get().selectTask(taskId);
    }
    set((state) => ({
      viewMode: 'chat',
      highlightedNodeId: nodeId,
      chatFocusTarget: {
        taskId,
        nodeId,
        runId,
        seq: (state.chatFocusTarget?.seq ?? 0) + 1
      }
    }));
  },
  async openTaskReviewInInspector(taskId) {
    if (get().selectedTaskId !== taskId) {
      await get().selectTask(taskId);
    } else {
      void get().refreshDiff(taskId);
    }
    set((state) => {
      if (!state.showInspector) {
        return {
          showInspector: true,
          inspectorTab: 'diff',
          inspectorPanels: ['diff']
        };
      }
      const next = INSPECTOR_PANEL_ORDER.filter(
        (p) => p === 'diff' || p === 'tree' || state.inspectorPanels.includes(p)
      );
      return {
        showInspector: true,
        inspectorTab: 'diff',
        inspectorPanels: next
      };
    });
  },
  setShowQuotaModal: (showQuotaModal) => set({ showQuotaModal }),
  setShowCreateModal: (showCreateModal, defaultRepoPath = null) =>
    set({
      showCreateModal,
      createModalDefaultRepo: showCreateModal ? (defaultRepoPath ?? null) : null
    }),
  openAgentGroupLobby: (defaultRepoPath = null) => {
    set((state) => ({
      showAgentGroupLobby: true,
      agentGroupLobbyDefaultRepo: defaultRepoPath ?? null,
      viewMode: 'chat',
      sidebarTab: state.sidebarTab === 'bot' ? 'sessions' : state.sidebarTab
    }));
    void get().refreshAgentGroupEligibility(false);
  },
  closeAgentGroupLobby: () =>
    set({
      showAgentGroupLobby: false,
      agentGroupLobbyDefaultRepo: null
    }),
  async refreshAgentGroupEligibility(refresh = false) {
    set({ loadingGroupEligibility: true });
    try {
      const list = await api.listAgentGroupEligibility(refresh);
      set({ agentGroupEligibility: list });
      if (refresh) {
        const agents = await api.getAgents(false);
        const quotas = await api.listQuotas();
        set({ agents, quotas });
      }
    } catch {
      // Keep existing eligibility snapshot if daemon request fails transiently
    } finally {
      set({ loadingGroupEligibility: false });
    }
  },
  requestDeleteTask: (taskId) => set({ pendingDeleteTaskId: taskId }),
  closeDeleteTaskDialog: () => set({ pendingDeleteTaskId: null }),
  openSettings: (tab) => {
    set((state) => ({
      showSettingsModal: true,
      settingsTab: tab ?? state.settingsTab
    }));
    const target = tab ?? get().settingsTab;
    if (target === 'accounts' || target === 'providers' || target === 'usage') {
      scheduleLiveQuotaRefresh(() => get().refreshAgents());
    }
  },
  closeSettings: () => set({ showSettingsModal: false }),
  openAuthModal: (opts) =>
    set((state) => {
      const cur = state.activeLoginSession;
      const clearStale =
        cur &&
        (cur.status === 'completed' || cur.status === 'failed' || cur.status === 'cancelled');
      return {
        authModalState: { open: true, ...opts },
        ...(clearStale ? { activeLoginSession: null } : {})
      };
    }),
  closeAuthModal: () =>
    set((state) => {
      const cur = state.activeLoginSession;
      const clearStale =
        cur &&
        (cur.status === 'completed' || cur.status === 'failed' || cur.status === 'cancelled');
      return {
        authModalState: null,
        ...(clearStale ? { activeLoginSession: null } : {})
      };
    }),
  clearStaleLoginSession: () =>
    set((state) => {
      const cur = state.activeLoginSession;
      if (
        cur &&
        (cur.status === 'completed' || cur.status === 'failed' || cur.status === 'cancelled')
      ) {
        return { activeLoginSession: null };
      }
      return state;
    }),
  async startAgentInstall(agentId, useMirror = false) {
    const job = await api.startAgentInstall(agentId, useMirror);
    set((state) => ({
      installJobs: { ...state.installJobs, [agentId]: job }
    }));
    return job;
  },
  async cancelAgentInstall(jobId) {
    const job = await api.cancelAgentInstall(jobId);
    set((state) => ({
      installJobs: { ...state.installJobs, [job.agentId]: job }
    }));
  },
  async checkAgentUpdates(agentId) {
    const agents = await api.checkAgentUpdates(agentId);
    set({ agents });
    return agents;
  },
  async updateAllAgents(useMirror = true) {
    const jobs = await api.updateAllAgents(useMirror);
    set((state) => {
      const nextJobs = { ...state.installJobs };
      for (const job of jobs) {
        nextJobs[job.agentId] = job;
      }
      return { installJobs: nextJobs };
    });
    return jobs;
  },
  async startAgentLogin(input) {
    const session = await api.startAgentLogin(input.agentId, {
      profileId: input.profileId,
      createNewSlot: input.createNewSlot,
      setAsDefault: input.setAsDefault,
      loginMode: input.loginMode,
      oauthProvider: input.oauthProvider,
      oauthMethod: input.oauthMethod,
      forceReauth: input.forceReauth,
      labelHint: input.labelHint
    });
    set({ activeLoginSession: session });
    if (shouldAutoOpenLoginBrowser(session, openedLoginSessionIds) && session.authUrl) {
      openedLoginSessionIds.add(session.id);
      void openExternalBrowserUrl(session.authUrl);
    }
    return session;
  },
  async submitAgentLoginCode(sessionId, code) {
    const session = await api.submitAgentLoginCode(sessionId, code);
    set({ activeLoginSession: session });
  },
  async cancelAgentLogin(sessionId) {
    const session = await api.cancelAgentLogin(sessionId);
    set({ activeLoginSession: session });
  },
  async switchAgentAccount(profileId) {
    await api.setDefaultQuota(profileId);
    const quotas = await api.listQuotas();
    set({ quotas });
  },
  async deleteQuota(profileId) {
    await api.deleteQuota(profileId);
    set((state) => ({
      quotas: state.quotas.filter((q) => q.id !== profileId)
    }));
    void api
      .listQuotas()
      .then((quotas) => set({ quotas }))
      .catch(() => {});
  },
  async saveSettings(patch) {
    const res = await api.updateSettings(patch);
    set({ settings: res.settings, systemProxy: res.systemProxy });
  },
  setPreviewFile: (previewFile) => set({ previewFile }),
  attachPickedBrowserElement: (taskId, element) =>
    set((s) => {
      const prev = s.pickedBrowserElementsByTask[taskId] ?? [];
      const deduped = prev.filter(
        (item) => item.id !== element.id && item.selector !== element.selector
      );
      return {
        pickedBrowserElementsByTask: {
          ...s.pickedBrowserElementsByTask,
          [taskId]: [...deduped, element].slice(-6)
        },
        composerFocusNonce: s.composerFocusNonce + 1
      };
    }),
  removePickedBrowserElement: (taskId, elementId) =>
    set((s) => {
      const prev = s.pickedBrowserElementsByTask[taskId] ?? [];
      return {
        pickedBrowserElementsByTask: {
          ...s.pickedBrowserElementsByTask,
          [taskId]: prev.filter((item) => item.id !== elementId)
        }
      };
    }),
  clearPickedBrowserElements: (taskId) =>
    set((s) => {
      if (!(taskId in s.pickedBrowserElementsByTask)) return s;
      const next = { ...s.pickedBrowserElementsByTask };
      delete next[taskId];
      return { pickedBrowserElementsByTask: next };
    }),
  insertTextIntoComposer: (taskId, text) =>
    set((s) => ({
      pendingComposerInsert: { taskId, text, nonce: s.composerFocusNonce + 1 },
      composerFocusNonce: s.composerFocusNonce + 1
    })),
  consumeComposerInsert: (nonce) =>
    set((s) => (s.pendingComposerInsert?.nonce === nonce ? { pendingComposerInsert: null } : s)),
  consumePendingVoiceHotkey: () => set({ pendingVoiceHotkey: false }),
  async openFileInInspector(taskId, filePath, options) {
    const stateNow = get();
    const task = stateNow.tasks.find((t) => t.id === taskId);
    const workspaceFiles = stateNow.filesByTask[taskId] ?? (await get().refreshTaskFiles(taskId));
    const parsed = parseFileReference(filePath, {
      worktreePath: task?.worktreePath,
      repoPath: task?.repoPath,
      workspaceFiles
    });
    const cleanPath = parsed.path || filePath;
    const lineStart = options?.lineStart ?? parsed.lineStart;
    const lineEnd = options?.lineEnd ?? parsed.lineEnd ?? lineStart;
    const highlightRange =
      lineStart !== null && lineStart !== undefined && lineStart > 0
        ? { start: lineStart, end: Math.max(lineStart, lineEnd ?? lineStart) }
        : null;
    const jumpNonce = Date.now();

    set((state) => {
      if (!state.showInspector) {
        return { showInspector: true, inspectorTab: 'files', inspectorPanels: ['files'] };
      }
      const next = state.inspectorPanels.includes('files')
        ? state.inspectorPanels
        : INSPECTOR_PANEL_ORDER.filter((p) => p === 'files' || state.inspectorPanels.includes(p));
      return { showInspector: true, inspectorTab: 'files', inspectorPanels: next };
    });
    try {
      const res = await api.readArtifact(taskId, cleanPath);
      set({
        previewFile: {
          path: cleanPath,
          content: res.content,
          highlightRange,
          preferDiff: Boolean(options?.preferDiff),
          stepDiff: options?.stepDiff ?? null,
          jumpNonce
        }
      });
    } catch {
      set({
        previewFile: {
          path: cleanPath,
          content: 'Unable to read file from workspace.',
          highlightRange,
          preferDiff: Boolean(options?.preferDiff),
          stepDiff: options?.stepDiff ?? null,
          jumpNonce
        }
      });
    }
  },

  async bootstrap() {
    const [agents, specialists, tasks, quotas, approvals, questions, settingsRes, botState] =
      await Promise.all([
        api.getAgents(),
        api.getSpecialists(),
        api.listTasks(),
        api.listQuotas(),
        api.listApprovals(),
        api.listQuestions(),
        api.getSettings(),
        api.getBotState()
      ]);
    const currentSelected = get().selectedTaskId;
    const nextSelected =
      currentSelected && tasks.some((t) => t.id === currentSelected)
        ? currentSelected
        : (tasks[0]?.id ?? null);

    const daemonPipelines = settingsRes.settings.canvasPipelines ?? [];
    const curState = get();
    let syncedBoards = curState.canvasBoards;
    let syncedActivePipelines = curState.canvasPipelines;
    if (daemonPipelines.length > 0) {
      const merged = mergeDaemonPipelinesIntoBoards(
        curState.canvasBoards,
        curState.activeCanvasBoardId,
        daemonPipelines
      );
      syncedBoards = merged.boards;
      syncedActivePipelines = merged.activePipelines;
      savePersistedCanvasBoards({
        activeBoardId: curState.activeCanvasBoardId,
        boards: syncedBoards
      });
    } else {
      const legacyPipelines = collectAllBoardPipelines(curState.canvasBoards);
      if (legacyPipelines.length > 0) {
        syncBoardPipelinesToDaemon(curState.canvasBoards);
      }
    }

    set({
      agents,
      specialists,
      tasks,
      quotas,
      approvals,
      questions,
      settings: settingsRes.settings,
      systemProxy: settingsRes.systemProxy,
      botState,
      selectedTaskId: nextSelected,
      canvasBoards: syncedBoards,
      canvasPipelines: syncedActivePipelines
    });
    if (nextSelected) {
      await get().selectTask(nextSelected);
    }
    const existingIds = new Set(tasks.map((t) => t.id));
    const afterSetState = get();
    const validCanvasItems = afterSetState.canvasItems.filter((item) =>
      existingIds.has(item.taskId)
    );
    const cleanedBoards = afterSetState.canvasBoards.map((b) => ({
      ...b,
      items:
        b.id === afterSetState.activeCanvasBoardId
          ? validCanvasItems
          : b.items.filter((item) => existingIds.has(item.taskId))
    }));
    const boardsChanged = cleanedBoards.some(
      (b, idx) => b.items.length !== afterSetState.canvasBoards[idx]?.items.length
    );
    if (validCanvasItems.length !== afterSetState.canvasItems.length || boardsChanged) {
      set({
        canvasItems: validCanvasItems,
        canvasBoards: cleanedBoards,
        canvasLayoutVersion: afterSetState.canvasLayoutVersion + 1
      });
      persistCanvasItemsAndBoards({
        items: validCanvasItems,
        initialized: afterSetState.canvasInitialized,
        showMinimap: afterSetState.canvasShowMinimap,
        showRelations: afterSetState.canvasShowRelations,
        activeBoardId: afterSetState.activeCanvasBoardId,
        boards: cleanedBoards
      });
    }
    if (validCanvasItems.length > 0 && get().viewMode === 'canvas') {
      void get().hydrateTasks(validCanvasItems.map((i) => i.taskId));
    }
    void get().refreshRuntimeTargets();
    void get().refreshProviderBalances(false);
  },
  async refreshRuntimeTargets() {
    try {
      const res = await api.listRuntimeTargets();
      set({
        runtimeTargets: res.targets,
        activeTargetId: res.activeTargetId
      });
    } catch {
      // Ignore if control daemon is unreachable
    }
  },
  async connectRuntimeTarget(targetId) {
    set({ switchingTargetId: targetId });
    try {
      const res = await api.connectRuntimeTarget({ targetId });
      await get().refreshRuntimeTargets();
      if (res.state.status === 'connected') {
        setActiveTargetUrl(targetId === 'local' ? null : res.state.localUrl);
        set((s) => ({
          activeTargetId: res.activeTargetId,
          selectedTaskId: null,
          runsByTask: {},
          nodesByTask: {},
          artifactsByTask: {},
          diffByTask: {},
          filesByTask: {},
          hydratedTaskIds: {},
          previewFile: null,
          targetConnectionVersion: s.targetConnectionVersion + 1
        }));
        await get().bootstrap();
      }
      return res.state;
    } finally {
      set({ switchingTargetId: null });
    }
  },
  async selectRuntimeTarget(targetId) {
    set({ switchingTargetId: targetId });
    try {
      const res = await api.selectRuntimeTarget(targetId);
      setActiveTargetUrl(targetId === 'local' ? null : res.state.localUrl);
      set((s) => ({
        activeTargetId: res.activeTargetId,
        selectedTaskId: null,
        runsByTask: {},
        nodesByTask: {},
        artifactsByTask: {},
        diffByTask: {},
        filesByTask: {},
        hydratedTaskIds: {},
        previewFile: null,
        targetConnectionVersion: s.targetConnectionVersion + 1
      }));
      await get().bootstrap();
    } finally {
      set({ switchingTargetId: null });
    }
  },
  async disconnectRuntimeTarget(targetId) {
    set({ switchingTargetId: targetId });
    try {
      const wasActive = get().activeTargetId === targetId;
      await api.disconnectRuntimeTarget(targetId);
      await get().refreshRuntimeTargets();
      if (wasActive) {
        setActiveTargetUrl(null);
        set((s) => ({
          activeTargetId: 'local',
          selectedTaskId: null,
          runsByTask: {},
          nodesByTask: {},
          artifactsByTask: {},
          diffByTask: {},
          filesByTask: {},
          hydratedTaskIds: {},
          previewFile: null,
          targetConnectionVersion: s.targetConnectionVersion + 1
        }));
        await get().bootstrap();
      }
    } finally {
      set({ switchingTargetId: null });
    }
  },

  async refreshProviderBalances(force = false) {
    try {
      const res = await api.listProviderBalances(force);
      const map: Record<string, AccountBalanceInfo> = {};
      for (const item of res.balances) {
        map[item.providerId] = item.balance;
      }
      set({ providerBalances: map });
    } catch {
      // Best-effort live balance check
    }
  },

  async refreshAgents() {
    const agents = await api.getAgents(true);
    const quotas = await api.listQuotas();
    set({ agents, quotas });
    void get().refreshProviderBalances(true);
    void get().refreshAgentGroupEligibility(false);
  },

  async selectTask(taskId) {
    const isSwitchingTask = taskId !== get().selectedTaskId;
    set({
      selectedTaskId: taskId,
      showAgentGroupLobby: false,
      highlightedNodeId: null,
      ...(isSwitchingTask
        ? {
            showInspector: false,
            inspectorPanels: [],
            inspectorMaximized: false,
            previewFile: null
          }
        : {})
    });
    if (!taskId) return;

    // Eagerly hydrate the rest of the parent/child topic tree in parallel so
    // DispatchedAgentsBanner and sibling tabs never appear empty when opening a parent or child topic.
    const allTasks = get().tasks;
    const selectedTarget = allTasks.find((t) => t.id === taskId);
    if (selectedTarget) {
      const rootId = selectedTarget.parentTaskId ?? selectedTarget.id;
      const relatedTopicIds = [
        ...(rootId !== taskId ? [rootId] : []),
        ...allTasks
          .filter((t) => t.parentTaskId === rootId && !t.archived && t.id !== taskId)
          .map((t) => t.id)
      ];
      if (relatedTopicIds.length > 0) {
        void get().hydrateTasks(relatedTopicIds);
      }
    }

    const wsVersionAtStart = taskWsVersion.get(taskId) ?? 0;
    let runs: Run[];
    let nodes: EventNode[];
    let artifacts: Artifact[];
    let diff: Awaited<ReturnType<typeof api.getDiff>>;
    try {
      [runs, nodes, artifacts, diff] = await Promise.all([
        api.listRuns(taskId),
        api.listTree(taskId),
        api.listArtifacts(taskId),
        api.getDiff(taskId)
      ]);
    } catch {
      return;
    }
    const wsMutatedDuringFetch = (taskWsVersion.get(taskId) ?? 0) !== wsVersionAtStart;
    set((state) => {
      const nextTaskNodes = wsMutatedDuringFetch
        ? mergeFetchedNodesWithLive(nodes, state.nodesByTask[taskId])
        : nodes;
      const nextTaskRuns = wsMutatedDuringFetch
        ? mergeFetchedRunsWithLive(runs, state.runsByTask[taskId])
        : runs;
      const mergedNodes = { ...state.nodesByTask, [taskId]: nextTaskNodes };
      const mergedArtifacts = { ...state.artifactsByTask, [taskId]: artifacts };
      const mergedDiff = { ...state.diffByTask, [taskId]: diff };
      const mergedHydrated = { ...state.hydratedTaskIds, [taskId]: true };
      const mergedRuns = { ...state.runsByTask, [taskId]: nextTaskRuns };
      const evicted = evictInactiveTaskPayloads({
        accessOrder: state.taskAccessOrder,
        touchedIds: [taskId],
        selectedTaskId: state.selectedTaskId,
        viewMode: state.viewMode,
        tasks: state.tasks,
        runsByTask: mergedRuns,
        canvasItems: state.canvasItems,
        nodesByTask: mergedNodes,
        artifactsByTask: mergedArtifacts,
        diffByTask: mergedDiff,
        filesByTask: state.filesByTask,
        hydratedTaskIds: mergedHydrated
      });
      return {
        runsByTask: mergedRuns,
        ...evicted
      };
    });
  },

  async hydrateTasks(taskIds) {
    const state = get();
    const toFetch = Array.from(new Set(taskIds)).filter(
      (id) => id && !state.hydratedTaskIds[id] && !inFlightHydrations.has(id)
    );
    if (toFetch.length === 0) return;

    for (const id of toFetch) inFlightHydrations.add(id);
    try {
      const results = await Promise.all(
        toFetch.map(async (id) => {
          const wsVersionAtStart = taskWsVersion.get(id) ?? 0;
          try {
            const [runs, nodes, artifacts, diff] = await Promise.all([
              api.listRuns(id),
              api.listTree(id),
              api.listArtifacts(id),
              api.getDiff(id)
            ]);
            return { id, wsVersionAtStart, runs, nodes, artifacts, diff, ok: true as const };
          } catch {
            return { id, ok: false as const };
          }
        })
      );

      const okResults = results.filter(
        (res): res is Extract<(typeof results)[number], { ok: true }> => res.ok
      );
      if (okResults.length === 0) return;

      set((prev) => {
        const nextRuns = { ...prev.runsByTask };
        const nextNodes = { ...prev.nodesByTask };
        const nextArtifacts = { ...prev.artifactsByTask };
        const nextDiff = { ...prev.diffByTask };
        const nextHydrated = { ...prev.hydratedTaskIds };
        const hydratedNow: string[] = [];

        for (const res of okResults) {
          const wsMutated = (taskWsVersion.get(res.id) ?? 0) !== res.wsVersionAtStart;
          nextRuns[res.id] = wsMutated
            ? mergeFetchedRunsWithLive(res.runs, prev.runsByTask[res.id])
            : res.runs;
          nextNodes[res.id] = wsMutated
            ? mergeFetchedNodesWithLive(res.nodes, prev.nodesByTask[res.id])
            : res.nodes;
          nextArtifacts[res.id] = res.artifacts;
          nextDiff[res.id] = res.diff;
          nextHydrated[res.id] = true;
          hydratedNow.push(res.id);
        }

        const evicted = evictInactiveTaskPayloads({
          accessOrder: prev.taskAccessOrder,
          touchedIds: hydratedNow,
          selectedTaskId: prev.selectedTaskId,
          viewMode: prev.viewMode,
          tasks: prev.tasks,
          runsByTask: nextRuns,
          canvasItems: prev.canvasItems,
          nodesByTask: nextNodes,
          artifactsByTask: nextArtifacts,
          diffByTask: nextDiff,
          filesByTask: prev.filesByTask,
          hydratedTaskIds: nextHydrated
        });

        return {
          runsByTask: nextRuns,
          ...evicted
        };
      });
    } finally {
      for (const id of toFetch) inFlightHydrations.delete(id);
    }
  },

  async refreshTaskFiles(taskId, force = false) {
    if (!taskId) return [];
    const existing = get().filesByTask[taskId];
    if (!force && existing) return existing;
    const inflight = inFlightFileFetches.get(taskId);
    if (inflight) return inflight;

    const req = api
      .listTaskFiles(taskId)
      .then((files) => {
        set((state) => ({
          filesByTask: { ...state.filesByTask, [taskId]: files }
        }));
        return files;
      })
      .catch(() => get().filesByTask[taskId] ?? [])
      .finally(() => {
        inFlightFileFetches.delete(taskId);
      });
    inFlightFileFetches.set(taskId, req);
    return req;
  },

  async refreshDiff(taskId) {
    const diff = await api.getDiff(taskId);
    set((state) => ({
      diffByTask: { ...state.diffByTask, [taskId]: diff }
    }));
  },

  async refreshResources() {
    try {
      const snap = await api.getSystemResources();
      set({ resourceSnapshot: snap });
    } catch {
      // Ignore resource polling errors when unavailable
    }
  },

  applyWsEvent(evt) {
    if (evt.event === 'settings.updated') {
      set((state) => {
        const merged = mergeDaemonPipelinesIntoBoards(
          state.canvasBoards,
          state.activeCanvasBoardId,
          evt.payload.canvasPipelines ?? []
        );
        savePersistedCanvasBoards({
          activeBoardId: state.activeCanvasBoardId,
          boards: merged.boards
        });
        return {
          settings: evt.payload,
          canvasBoards: merged.boards,
          canvasPipelines: merged.activePipelines
        };
      });
      return;
    }
    if (evt.event === 'resource.updated') {
      set({ resourceSnapshot: evt.payload });
      return;
    }
    if (evt.event === 'browser.control_changed') {
      const ctrl = evt.payload;
      set((state) => ({
        browserControlByTask: {
          ...state.browserControlByTask,
          [ctrl.taskId]: ctrl
        }
      }));
      return;
    }
    if (evt.event === 'browser.activity_changed') {
      const act = evt.payload;
      set((state) => ({
        browserActivityByTask: {
          ...state.browserActivityByTask,
          [act.taskId]: act
        }
      }));
      return;
    }
    if (evt.event === 'browser.timeline_entry') {
      const entry = evt.payload;
      set((state) => {
        const prev = state.browserTimelineByTask[entry.taskId] ?? [];
        const next = [...prev.filter((item) => item.id !== entry.id), entry].slice(-60);
        return {
          browserTimelineByTask: {
            ...state.browserTimelineByTask,
            [entry.taskId]: next
          }
        };
      });
      return;
    }
    if (evt.event === 'browser.origin_approval_requested') {
      const req = evt.payload;
      set((state) => {
        const matchesActiveTask =
          !state.selectedTaskId || req.taskId === state.selectedTaskId || req.taskId === 'global';
        const nextPanels: InspectorTab[] = state.inspectorPanels.includes('preview')
          ? state.inspectorPanels
          : [...state.inspectorPanels, 'preview'];
        return {
          browserOriginApprovals: [
            ...state.browserOriginApprovals.filter((item) => item.requestId !== req.requestId),
            req
          ],
          ...(matchesActiveTask
            ? {
                showInspector: true,
                inspectorTab: 'preview' as const,
                inspectorPanels: nextPanels
              }
            : {})
        };
      });
      return;
    }
    if (evt.event === 'browser.origin_approval_resolved') {
      const { requestId } = evt.payload;
      set((state) => ({
        browserOriginApprovals: state.browserOriginApprovals.filter(
          (item) => item.requestId !== requestId
        )
      }));
      return;
    }
    if (evt.event === 'plugins.updated') {
      set((state) => ({ pluginsRevision: state.pluginsRevision + 1 }));
      void api
        .getSpecialists()
        .then((specialists) => set({ specialists }))
        .catch(() => {});
      return;
    }
    if (evt.event === 'task.updated') {
      const task = evt.payload;
      set((state) => {
        const exists = state.tasks.some((t) => t.id === task.id);
        const tasks = exists
          ? state.tasks.map((t) => (t.id === task.id ? task : t))
          : [task, ...state.tasks];
        return { tasks };
      });
    } else if (evt.event === 'task.deleted') {
      const id = evt.payload.id;
      const wasSelected = get().selectedTaskId === id;
      let nextSelectedId: string | null = null;
      set((state) => {
        const tasks = state.tasks.filter((t) => t.id !== id);
        const selectedTaskId =
          state.selectedTaskId === id ? (tasks[0]?.id ?? null) : state.selectedTaskId;
        nextSelectedId = selectedTaskId;
        const canvasItems = state.canvasItems.filter((item) => item.taskId !== id);
        const canvasBoards = state.canvasBoards.map((b) => ({
          ...b,
          items:
            b.id === state.activeCanvasBoardId
              ? canvasItems
              : b.items.filter((item) => item.taskId !== id)
        }));
        const canvasBroadcastTaskIds = state.canvasBroadcastTaskIds.filter((tid) => tid !== id);
        const nextHydrated = { ...state.hydratedTaskIds };
        delete nextHydrated[id];
        const nextRuns = { ...state.runsByTask };
        delete nextRuns[id];
        const nextNodes = { ...state.nodesByTask };
        delete nextNodes[id];
        const nextArtifacts = { ...state.artifactsByTask };
        delete nextArtifacts[id];
        const nextDiff = { ...state.diffByTask };
        delete nextDiff[id];
        const nextFiles = { ...state.filesByTask };
        delete nextFiles[id];
        persistCanvasItemsAndBoards({
          items: canvasItems,
          initialized: state.canvasInitialized,
          showMinimap: state.canvasShowMinimap,
          showRelations: state.canvasShowRelations,
          activeBoardId: state.activeCanvasBoardId,
          boards: canvasBoards
        });
        return {
          tasks,
          selectedTaskId,
          previewFile: wasSelected ? null : state.previewFile,
          runsByTask: nextRuns,
          nodesByTask: nextNodes,
          artifactsByTask: nextArtifacts,
          diffByTask: nextDiff,
          filesByTask: nextFiles,
          canvasItems,
          canvasBoards,
          canvasBroadcastTaskIds,
          hydratedTaskIds: nextHydrated,
          canvasLayoutVersion:
            canvasItems.length !== state.canvasItems.length
              ? state.canvasLayoutVersion + 1
              : state.canvasLayoutVersion
        };
      });
      if (wasSelected && nextSelectedId) {
        void get().selectTask(nextSelectedId);
      }
    } else if (evt.event === 'run.updated') {
      const run = evt.payload;
      bumpTaskWsVersion(run.taskId);
      set((state) => {
        const list = state.runsByTask[run.taskId] ?? [];
        const exists = list.some((r) => r.id === run.id);
        const next = exists ? list.map((r) => (r.id === run.id ? run : r)) : [...list, run];
        return {
          runsByTask: { ...state.runsByTask, [run.taskId]: next }
        };
      });
      if (run.status === 'completed' || run.status === 'rate_limited') {
        void get().refreshDiff(run.taskId);
      }
      if (run.status === 'completed' || run.status === 'failed' || run.status === 'rate_limited') {
        scheduleLiveQuotaRefresh(() => get().refreshAgents());
      }
      // Downstream Canvas Pipeline triggers are executed authoritatively by Daemon's CanvasPipelineRunner.
      if (run.status === 'completed' || run.status === 'failed' || run.status === 'rate_limited') {
        const s = get().settings;
        const isGroupMemberCompleted = Boolean(run.groupMemberId && run.status === 'completed');
        const isViewingSameTask = run.taskId === get().selectedTaskId;
        const isFocused = isAppWindowFocused();
        const shouldNotify =
          !isGroupMemberCompleted &&
          ((run.status === 'completed' && s.notifications.notifyOnComplete) ||
            (run.status === 'rate_limited' && s.notifications.notifyOnRateLimit) ||
            run.status === 'failed');
        if (shouldNotify) {
          maybeNotifyUser(
            `Phasor · ${run.status === 'completed' ? 'Run Completed' : run.status === 'rate_limited' ? 'Quota Rate Limited' : 'Run Failed'}`,
            `${run.agentId}${run.model ? ` (${run.model})` : ''}`,
            s.general,
            s.notifications,
            run.status === 'completed'
              ? 'milestone'
              : run.status === 'rate_limited'
                ? 'warning'
                : 'crit',
            {
              urgent: run.status === 'rate_limited' || run.status === 'failed',
              isViewingSameTask
            }
          );
        }
        if (!isGroupMemberCompleted && s.voice?.ttsEngine === 'browser-tts') {
          const taskTitle = get().tasks.find((t) => t.id === run.taskId)?.title ?? '';
          if (run.status === 'completed' && s.voice.announceOnComplete) {
            speakPhasorNotice(
              get().locale === 'zh'
                ? `任务 ${taskTitle || run.agentId} 已完成，等待验收。`
                : `Task ${taskTitle || run.agentId} completed.`,
              s.voice
            );
          } else if (run.status === 'failed' && s.voice.announceOnFailure) {
            speakPhasorNotice(
              get().locale === 'zh'
                ? `任务 ${taskTitle || run.agentId} 执行失败，请检查日志。`
                : `Task ${taskTitle || run.agentId} failed.`,
              s.voice
            );
          }
        }
        if (
          s.notifications.danmakuEnabled &&
          (s.notifications.danmakuScope === 'all' || isViewingSameTask) &&
          shouldTriggerInAppRunToast({
            run,
            selectedTaskId: get().selectedTaskId,
            isWindowFocused: isFocused
          })
        ) {
          const isWitty = s.notifications.danmakuStyle === 'witty';
          const durSec =
            run.startedAt && run.endedAt
              ? Math.max(
                  1,
                  Math.round((Date.parse(run.endedAt) - Date.parse(run.startedAt)) / 1000)
                )
              : null;
          get().pushDanmaku({
            badge:
              run.status === 'completed'
                ? isWitty
                  ? '名场面'
                  : '完成'
                : run.status === 'rate_limited'
                  ? '限流'
                  : '异常',
            text:
              run.status === 'completed'
                ? isWitty
                  ? `好家伙，${run.agentId} 一口气干完一轮任务，快去验收！`
                  : `${run.agentId} 已完成本轮执行`
                : run.status === 'rate_limited'
                  ? `${run.agentId} 触发额度上限，准备切换备用账号`
                  : `${run.agentId} 执行遇到异常，请查看过程树`,
            kind:
              run.status === 'completed'
                ? 'milestone'
                : run.status === 'rate_limited'
                  ? 'warning'
                  : 'crit',
            agentId: run.agentId,
            taskId: run.taskId,
            metrics: durSec ? `${durSec}s` : undefined
          });
        }
      }
    } else if (evt.event === 'node.appended') {
      if (pendingNodeDeltas.size > 0) {
        flushNodeDeltas(set);
      }
      const node = evt.payload;
      bumpTaskWsVersion(node.taskId);
      set((state) => {
        const list = state.nodesByTask[node.taskId] ?? [];
        if (list.some((n) => n.id === node.id)) return state;
        const isStreaming = Boolean(node.meta?.streaming);
        return {
          nodesByTask: { ...state.nodesByTask, [node.taskId]: [...list, node] },
          streamingNodeIds: isStreaming
            ? { ...state.streamingNodeIds, [node.id]: true }
            : state.streamingNodeIds
        };
      });
    } else if (evt.event === 'node.delta') {
      const { taskId, nodeId, delta, done } = evt.payload;
      bumpTaskWsVersion(taskId);
      const key = `${taskId}::${nodeId}`;
      const existing = pendingNodeDeltas.get(key);
      if (existing) {
        existing.delta += delta;
        existing.done = existing.done || Boolean(done);
      } else {
        pendingNodeDeltas.set(key, { taskId, nodeId, delta, done: Boolean(done) });
      }
      if (done || typeof requestAnimationFrame === 'undefined') {
        flushNodeDeltas(set);
      } else if (deltaFlushRafId === null) {
        deltaFlushRafId = requestAnimationFrame(() => flushNodeDeltas(set));
      }
    } else if (evt.event === 'approval.requested') {
      const req = evt.payload;
      set((state) => {
        if (state.approvals.some((a) => a.id === req.id)) return state;
        return { approvals: [req, ...state.approvals] };
      });
      const s = get().settings;
      if (s.notifications.notifyOnApproval) {
        maybeNotifyUser(
          `Phasor · Approval Required`,
          req.title,
          s.general,
          s.notifications,
          'warning',
          { urgent: true, isViewingSameTask: req.taskId === get().selectedTaskId }
        );
      }
      if (s.voice?.ttsEngine === 'browser-tts' && s.voice.announceOnApproval) {
        speakPhasorNotice(
          get().locale === 'zh'
            ? `${req.agentId} 正在等待你的权限审批：${req.title}`
            : `${req.agentId} requires your approval for ${req.title}`,
          s.voice
        );
      }
      if (
        s.notifications.danmakuEnabled &&
        (s.notifications.danmakuScope === 'all' || req.taskId === get().selectedTaskId)
      ) {
        get().pushDanmaku({
          badge: '审批',
          text: `${req.agentId} 请求放行：${req.title}`,
          kind: 'warning',
          agentId: req.agentId,
          taskId: req.taskId,
          approvalId: req.id
        });
      }
    } else if (evt.event === 'approval.resolved') {
      const resolved = evt.payload;
      set((state) => ({
        approvals: state.approvals.filter((a) => a.id !== resolved.id)
      }));
    } else if (evt.event === 'question.requested') {
      const req = evt.payload;
      set((state) => {
        if (state.questions.some((q) => q.id === req.id)) return state;
        return { questions: [req, ...state.questions] };
      });
    } else if (evt.event === 'question.resolved') {
      const resolved = evt.payload;
      set((state) => ({
        questions: state.questions.filter((q) => q.id !== resolved.id)
      }));
    } else if (evt.event === 'artifact.recorded') {
      const artifact = evt.payload;
      set((state) => {
        const list = state.artifactsByTask[artifact.taskId] ?? [];
        if (list.some((a) => a.id === artifact.id)) return state;
        return {
          artifactsByTask: { ...state.artifactsByTask, [artifact.taskId]: [artifact, ...list] }
        };
      });
      void get().refreshDiff(artifact.taskId);
    } else if (evt.event === 'quota.updated') {
      const profile = evt.payload;
      set((state) => {
        const exists = state.quotas.some((q) => q.id === profile.id);
        const quotas = exists
          ? state.quotas.map((q) => (q.id === profile.id ? profile : q))
          : [...state.quotas, profile];
        return { quotas };
      });
    } else if (evt.event === 'quota.deleted') {
      const deletedId = evt.payload.id;
      set((state) => ({
        quotas: state.quotas.filter((q) => q.id !== deletedId)
      }));
    } else if (evt.event === 'agents.updated') {
      set({ agents: evt.payload });
      void api
        .listQuotas()
        .then((quotas) => set({ quotas }))
        .catch(() => {});
      void get().refreshProviderBalances(true);
    } else if (evt.event === 'agent.install.updated') {
      const job = evt.payload;
      set((state) => ({
        installJobs: { ...state.installJobs, [job.agentId]: job }
      }));
      if (job.status === 'completed' && job.agentId === 'antigravity') {
        void get().refreshAgents();
      }
    } else if (evt.event === 'agent.login.updated') {
      const session = evt.payload;
      set({ activeLoginSession: session });
      if (shouldAutoOpenLoginBrowser(session, openedLoginSessionIds) && session.authUrl) {
        openedLoginSessionIds.add(session.id);
        void openExternalBrowserUrl(session.authUrl);
      }
      if (session.status === 'completed') {
        void get().refreshAgents();
      }
    } else if (evt.event === 'bot.status') {
      set((state) => ({
        botState: { ...state.botState, status: evt.payload }
      }));
    } else if (evt.event === 'bot.message') {
      const msg = evt.payload;
      set((state) => {
        const exists = state.botState.messages.some((m) => m.id === msg.id);
        const messages = exists
          ? state.botState.messages.map((m) => (m.id === msg.id ? msg : m))
          : [...state.botState.messages.slice(-199), msg];
        return {
          botState: { ...state.botState, messages }
        };
      });
      if (msg.role === 'assistant' && !msg.streaming) {
        scheduleLiveQuotaRefresh(() => get().refreshAgents());
      }
      if (
        msg.role === 'alert' &&
        get().settings.notifications.danmakuEnabled &&
        Date.now() - lastBotAlertToastAtMs >= BOT_ALERT_TOAST_COOLDOWN_MS
      ) {
        lastBotAlertToastAtMs = Date.now();
        get().pushDanmaku({
          badge: 'Bot 巡检',
          text: msg.content.replace(/[*#`]/g, '').slice(0, 72),
          kind: 'warning'
        });
      }
    } else if (evt.event === 'bot.delta') {
      const { messageId, delta, channel, done } = evt.payload;
      set((state) => ({
        botState: {
          ...state.botState,
          messages: state.botState.messages.map((m) => {
            if (m.id !== messageId) return m;
            if (channel === 'thought') {
              return { ...m, thinking: (m.thinking ?? '') + delta };
            }
            return {
              ...m,
              content: m.content + delta,
              streaming: done ? false : m.streaming
            };
          })
        }
      }));
    } else if (evt.event === 'bot.trace') {
      const { messageId, step } = evt.payload;
      set((state) => ({
        botState: {
          ...state.botState,
          messages: state.botState.messages.map((m) => {
            if (m.id !== messageId) return m;
            const prevTrace = m.trace ?? [];
            const idx = prevTrace.findIndex((s) => s.id === step.id);
            const nextTrace =
              idx >= 0
                ? prevTrace.map((s, i) => (i === idx ? step : s))
                : [...prevTrace.slice(-59), step];
            return { ...m, trace: nextTrace };
          })
        }
      }));
    } else if (evt.event === 'bot.cleared') {
      const { channelKind, channelId } = evt.payload;
      set((state) => ({
        botState: {
          ...state.botState,
          messages:
            channelKind && channelId
              ? state.botState.messages.filter(
                  (m) => !(m.channelKind === channelKind && m.channelId === channelId)
                )
              : []
        }
      }));
    } else if (evt.event === 'bot.profile.updated') {
      const prof = evt.payload;
      set((state) => {
        const exists = state.botState.profiles.some((p) => p.id === prof.id);
        const profiles = exists
          ? state.botState.profiles.map((p) => (p.id === prof.id ? prof : p))
          : [...state.botState.profiles, prof];
        return { botState: { ...state.botState, profiles } };
      });
    } else if (evt.event === 'bot.profile.deleted') {
      const { id } = evt.payload;
      set((state) => {
        const profiles = state.botState.profiles.filter((p) => p.id !== id);
        const activeBotTarget =
          state.activeBotTarget.kind === 'bot' && state.activeBotTarget.id === id
            ? { kind: 'bot' as const, id: profiles[0]?.id || 'default-bot' }
            : state.activeBotTarget;
        return {
          botState: { ...state.botState, profiles },
          activeBotTarget
        };
      });
    } else if (evt.event === 'bot.group.updated') {
      const grp = evt.payload;
      set((state) => {
        const exists = state.botState.groups.some((g) => g.id === grp.id);
        const groups = exists
          ? state.botState.groups.map((g) => (g.id === grp.id ? grp : g))
          : [grp, ...state.botState.groups];
        return { botState: { ...state.botState, groups } };
      });
    } else if (evt.event === 'bot.group.deleted') {
      const { id } = evt.payload;
      set((state) => {
        const groups = state.botState.groups.filter((g) => g.id !== id);
        const activeBotTarget =
          state.activeBotTarget.kind === 'group' && state.activeBotTarget.id === id
            ? { kind: 'bot' as const, id: state.botState.profiles[0]?.id || 'default-bot' }
            : state.activeBotTarget;
        return {
          botState: { ...state.botState, groups },
          activeBotTarget
        };
      });
    } else if (evt.event === 'bot.group.presence') {
      const presence = evt.payload;
      set((state) => ({
        botState: {
          ...state.botState,
          groupPresences: {
            ...(state.botState.groupPresences ?? {}),
            [presence.groupId]: presence
          }
        }
      }));
    } else if (evt.event === 'task.group.presence') {
      const presence = evt.payload;
      const prevPresence = get().agentGroupPresences[presence.taskId];
      set((state) => ({
        agentGroupPresences: {
          ...state.agentGroupPresences,
          [presence.taskId]: presence
        }
      }));
      // Consolidated single notification when an entire group discussion round finishes while user is away
      if (prevPresence && prevPresence.phase !== 'idle' && presence.phase === 'idle') {
        const s = get().settings;
        const isViewingSameTask = presence.taskId === get().selectedTaskId;
        const isFocused = isAppWindowFocused();
        const groupTask = get().tasks.find((t) => t.id === presence.taskId);
        if (s.notifications.notifyOnComplete && !isFocused) {
          maybeNotifyUser(
            get().locale === 'zh' ? 'Phasor · 群聊本轮讨论完成' : 'Phasor · Group Discussion Finished',
            groupTask?.title || (get().locale === 'zh' ? 'Agent 群聊有新回复' : 'New group replies'),
            s.general,
            s.notifications,
            'milestone',
            { urgent: false, isViewingSameTask }
          );
        }
        if (
          s.notifications.danmakuEnabled &&
          s.notifications.danmakuScope === 'all' &&
          !isViewingSameTask
        ) {
          get().pushDanmaku({
            badge: get().locale === 'zh' ? '群聊' : 'Group',
            text:
              get().locale === 'zh'
                ? `${groupTask?.title || 'Agent 群聊'} 本轮讨论已结束`
                : `${groupTask?.title || 'Agent Group'} finished this round`,
            kind: 'milestone',
            taskId: presence.taskId
          });
        }
      }
    } else if (evt.event === 'bot.item.updated') {
      const item = evt.payload;
      set((state) => {
        const exists = state.botState.workItems.some((w) => w.id === item.id);
        const workItems = exists
          ? state.botState.workItems.map((w) => (w.id === item.id ? item : w))
          : [item, ...state.botState.workItems.slice(0, 199)];
        return { botState: { ...state.botState, workItems } };
      });
    } else if (evt.event === 'bot.job.updated') {
      const job = evt.payload;
      set((state) => {
        const prev = state.botState.jobs ?? [];
        const exists = prev.some((j) => j.id === job.id);
        const jobs = exists
          ? prev.map((j) => (j.id === job.id ? job : j))
          : [job, ...prev.slice(0, 199)];
        return { botState: { ...state.botState, jobs } };
      });
    } else if (evt.event === 'bot.run.updated') {
      const run = evt.payload;
      set((state) => {
        const prev = state.botState.runs ?? [];
        const exists = prev.some((r) => r.id === run.id);
        const runs = exists
          ? prev.map((r) => (r.id === run.id ? run : r))
          : [run, ...prev.slice(0, 199)];
        return { botState: { ...state.botState, runs } };
      });
    } else if (evt.event === 'bot.inbox.updated') {
      const item = evt.payload;
      set((state) => {
        const prev = state.botState.inbox ?? [];
        const exists = prev.some((i) => i.id === item.id);
        const inbox = exists
          ? prev.map((i) => (i.id === item.id ? item : i))
          : [item, ...prev.slice(0, 199)];
        return { botState: { ...state.botState, inbox } };
      });
    } else if (evt.event === 'bot.trigger.updated') {
      const trigger = evt.payload;
      set((state) => {
        const prev = state.botState.triggers ?? [];
        const exists = prev.some((t) => t.id === trigger.id);
        const triggers = exists
          ? prev.map((t) => (t.id === trigger.id ? trigger : t))
          : [...prev, trigger];
        return { botState: { ...state.botState, triggers } };
      });
    }
  },

  setShowBotDock: (showBotDock) => set({ showBotDock }),
  setBotDockTab: (botDockTab) => set({ botDockTab }),
  async toggleBot(enabled) {
    const res = await api.toggleBot(enabled);
    set({ botState: res.state, settings: res.settings });
  },
  async refreshBotState() {
    const botState = await api.getBotState();
    set({ botState });
  },
  selectBotTarget(target) {
    set({ activeBotTarget: target, sidebarTab: 'bot', viewMode: 'chat' });
  },
  async sendBotMessage(message, repoPath) {
    await api.chatWithBot(message, 'desktop', repoPath);
  },
  setShowBotInspector(open) {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('phasor_bot_inspector_open', open ? '1' : '0');
    }
    set({ showBotInspector: open });
  },
  async sendBotChannelMessage(input) {
    await api.sendBotChannelMessage(input);
  },
  async cancelBotChat(botId, groupId) {
    await api.cancelBotChat(botId, groupId);
  },
  async retryBotMessage(messageId) {
    await api.retryBotMessage(messageId);
  },
  async clearBotMessages(channelKind, channelId) {
    await api.clearBotMessages(channelKind, channelId);
  },
  async createBotProfile(input) {
    const created = await api.createBotProfile(input);
    set((state) => {
      const exists = state.botState.profiles.some((p) => p.id === created.id);
      return {
        botState: {
          ...state.botState,
          profiles: exists ? state.botState.profiles : [...state.botState.profiles, created]
        },
        activeBotTarget: { kind: 'bot', id: created.id },
        sidebarTab: 'bot',
        viewMode: 'chat'
      };
    });
    return created;
  },
  async updateBotProfile(id, patch) {
    const updated = await api.updateBotProfile(id, patch);
    set((state) => ({
      botState: {
        ...state.botState,
        profiles: state.botState.profiles.map((p) => (p.id === id ? updated : p))
      }
    }));
    return updated;
  },
  async deleteBotProfile(id) {
    await api.deleteBotProfile(id);
    await get().refreshBotState();
  },
  async retryBotBootstrap(id) {
    await api.retryBotBootstrap(id);
    await get().refreshBotState();
  },
  async runBotAutomation(botId, automationId) {
    const res = await api.runBotAutomation(botId, automationId);
    await get().refreshBotState();
    return res;
  },
  async retryBotJob(jobId) {
    await api.retryBotJob(jobId);
    await get().refreshBotState();
  },
  async cancelBotJob(jobId) {
    await api.cancelBotJob(jobId);
    await get().refreshBotState();
  },
  async resolveBotInboxItem(id, input) {
    await api.resolveBotInboxItem(id, input);
    await get().refreshBotState();
  },
  async dismissBotInboxItem(id) {
    await api.dismissBotInboxItem(id);
    await get().refreshBotState();
  },
  async createBotGroup(input) {
    const created = await api.createBotGroup(input);
    set((state) => {
      const exists = state.botState.groups.some((g) => g.id === created.id);
      return {
        botState: {
          ...state.botState,
          groups: exists ? state.botState.groups : [created, ...state.botState.groups]
        },
        activeBotTarget: { kind: 'group', id: created.id },
        sidebarTab: 'bot',
        viewMode: 'chat'
      };
    });
    return created;
  },
  async updateBotGroup(id, patch) {
    const updated = await api.updateBotGroup(id, patch);
    set((state) => ({
      botState: {
        ...state.botState,
        groups: state.botState.groups.map((g) => (g.id === id ? updated : g))
      }
    }));
    return updated;
  },
  async deleteBotGroup(id) {
    await api.deleteBotGroup(id);
    await get().refreshBotState();
  },
  async continueBotGroupDiscussion(groupId, prompt) {
    await api.continueBotGroupDiscussion(groupId, prompt);
  },
  async removeQueuedBotGroupMessage(groupId, queueId) {
    await api.removeQueuedBotGroupMessage(groupId, queueId);
  },
  async pinBotGroupDecision(groupId, input) {
    const updated = await api.pinBotGroupDecision(groupId, input);
    set((state) => ({
      botState: {
        ...state.botState,
        groups: state.botState.groups.map((g) => (g.id === groupId ? updated : g))
      }
    }));
  },
  async unpinBotGroupDecision(groupId, pinId) {
    const updated = await api.unpinBotGroupDecision(groupId, pinId);
    set((state) => ({
      botState: {
        ...state.botState,
        groups: state.botState.groups.map((g) => (g.id === groupId ? updated : g))
      }
    }));
  },
  async spawnBotGroupWorktree(groupId, input) {
    const res = await api.spawnBotGroupWorktree(groupId, input);
    return { task: res.task, run: res.run };
  },
  async toggleBotMessageReaction(messageId, emoji) {
    const updated = await api.toggleBotMessageReaction(messageId, {
      emoji,
      actorId: 'user',
      actorName: 'You'
    });
    set((state) => ({
      botState: {
        ...state.botState,
        messages: state.botState.messages.map((m) => (m.id === updated.id ? updated : m))
      }
    }));
  },
  async executeBotAction(input) {
    const res = await api.executeBotAction(input);
    if (
      res.taskId &&
      (input.kind === 'open_task' || input.kind === 'create_task' || input.kind === 'handover_task')
    ) {
      await get().selectTask(res.taskId);
      set({ viewMode: 'chat' });
    }
  },
  async runBotPatrol() {
    await api.runBotPatrol();
  },
  async generateBotBriefing() {
    await api.generateBotBriefing();
  },
  async upsertBotMemory(input) {
    await api.upsertBotMemory(input);
    await get().refreshBotState();
  },
  async deleteBotMemory(id) {
    await api.deleteBotMemory(id);
    await get().refreshBotState();
  },
  async upsertBotPlaybook(input) {
    await api.upsertBotPlaybook(input);
    await get().refreshBotState();
  },
  async deleteBotPlaybook(id) {
    await api.deleteBotPlaybook(id);
    await get().refreshBotState();
  },
  async runBotPlaybook(id, topic, repoPath) {
    const res = await api.runBotPlaybook(id, topic, repoPath);
    if (res.tasks[0]?.id) {
      await get().selectTask(res.tasks[0].id);
    }
  },
  async stopRun(runId, taskId) {
    const res = await api.cancelRun(runId);
    const updatedRun = res.run;
    if (updatedRun) {
      set((state) => {
        const list = state.runsByTask[updatedRun.taskId] ?? [];
        const exists = list.some((r) => r.id === updatedRun.id);
        const nextRuns = exists
          ? list.map((r) => (r.id === updatedRun.id ? updatedRun : r))
          : [...list, updatedRun];
        const stillRunning = nextRuns.some((r) => r.status === 'running' || r.status === 'queued');
        const nextTasks =
          updatedRun.status === 'cancelled' && !stillRunning
            ? state.tasks.map((t) =>
                t.id === updatedRun.taskId && t.status === 'running'
                  ? { ...t, status: 'review' as const }
                  : t
              )
            : state.tasks;
        return {
          runsByTask: { ...state.runsByTask, [updatedRun.taskId]: nextRuns },
          tasks: nextTasks
        };
      });
    } else if (taskId) {
      await get().selectTask(taskId);
    }
  },

  ensureCanvasInitialized() {
    const state = get();
    const existingIds = new Set(state.tasks.map((t) => t.id));
    const filtered = state.canvasItems.filter((item) => existingIds.has(item.taskId));

    if (state.canvasInitialized && (filtered.length > 0 || state.tasks.length === 0)) {
      if (filtered.length !== state.canvasItems.length) {
        const nextBoards = syncActiveBoardItems(
          state.canvasBoards,
          state.activeCanvasBoardId,
          filtered
        );
        set({
          canvasItems: filtered,
          canvasBoards: nextBoards,
          canvasLayoutVersion: state.canvasLayoutVersion + 1
        });
        persistCanvasItemsAndBoards({
          items: filtered,
          initialized: true,
          showMinimap: state.canvasShowMinimap,
          showRelations: state.canvasShowRelations,
          activeBoardId: state.activeCanvasBoardId,
          boards: nextBoards
        });
      }
      if (filtered.length > 0) {
        void get().hydrateTasks(filtered.map((i) => i.taskId));
      }
      return;
    }

    if (state.tasks.length === 0) {
      const nextBoards = syncActiveBoardItems(state.canvasBoards, state.activeCanvasBoardId, []);
      set({ canvasInitialized: true, canvasItems: [], canvasBoards: nextBoards });
      persistCanvasItemsAndBoards({
        items: [],
        initialized: true,
        showMinimap: state.canvasShowMinimap,
        showRelations: state.canvasShowRelations,
        activeBoardId: state.activeCanvasBoardId,
        boards: nextBoards
      });
      return;
    }

    const sorted = [...state.tasks].sort((a, b) => {
      const aRun = a.status === 'running' ? 1 : 0;
      const bRun = b.status === 'running' ? 1 : 0;
      if (aRun !== bRun) return bRun - aRun;
      return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
    });
    const top4 = sorted.slice(0, 4);
    const seed: CanvasWindowLayout[] = top4.map((task, idx) => ({
      taskId: task.id,
      x: 40,
      y: 40,
      width: 620,
      height: 520,
      accent: CANVAS_DEFAULT_ACCENTS[idx % CANVAS_DEFAULT_ACCENTS.length] ?? 'slate',
      minimized: false,
      zIndex: idx + 1
    }));
    const arranged = computePresetLayout(seed, 'grid-2x2');
    const nextBoards = syncActiveBoardItems(
      state.canvasBoards,
      state.activeCanvasBoardId,
      arranged
    );
    set({
      canvasItems: arranged,
      canvasBoards: nextBoards,
      canvasInitialized: true,
      canvasLayoutVersion: state.canvasLayoutVersion + 1
    });
    persistCanvasItemsAndBoards({
      items: arranged,
      initialized: true,
      showMinimap: state.canvasShowMinimap,
      showRelations: state.canvasShowRelations,
      activeBoardId: state.activeCanvasBoardId,
      boards: nextBoards
    });
    void get().hydrateTasks(arranged.map((i) => i.taskId));
  },

  addTaskToCanvas(taskId, position, focus = true) {
    const state = get();
    const maxZ = state.canvasItems.reduce((acc, item) => Math.max(acc, item.zIndex), 0);
    const existing = state.canvasItems.find((item) => item.taskId === taskId);

    if (existing) {
      const nextItems = state.canvasItems.map((item) =>
        item.taskId === taskId ? { ...item, minimized: false, zIndex: maxZ + 1 } : item
      );
      const nextBoards = syncActiveBoardItems(
        state.canvasBoards,
        state.activeCanvasBoardId,
        nextItems
      );
      set({
        canvasItems: nextItems,
        canvasBoards: nextBoards,
        canvasInitialized: true,
        selectedTaskId: taskId,
        canvasLayoutVersion: state.canvasLayoutVersion + 1,
        ...(focus ? { canvasFocusSeq: { taskId, seq: (state.canvasFocusSeq?.seq ?? 0) + 1 } } : {})
      });
      persistCanvasItemsAndBoards({
        items: nextItems,
        initialized: true,
        showMinimap: state.canvasShowMinimap,
        showRelations: state.canvasShowRelations,
        activeBoardId: state.activeCanvasBoardId,
        boards: nextBoards
      });
      void get().hydrateTasks([taskId]);
      return;
    }

    const pos = position ?? nextCanvasSlotPosition(state.canvasItems);
    const nextAccent =
      CANVAS_DEFAULT_ACCENTS[state.canvasItems.length % CANVAS_DEFAULT_ACCENTS.length] ?? 'slate';
    const newItem: CanvasWindowLayout = {
      taskId,
      x: Math.round(pos.x),
      y: Math.round(pos.y),
      width: 620,
      height: 520,
      accent: nextAccent,
      minimized: false,
      zIndex: maxZ + 1
    };
    const nextItems = [...state.canvasItems, newItem];
    const nextBoards = syncActiveBoardItems(
      state.canvasBoards,
      state.activeCanvasBoardId,
      nextItems
    );
    const nextPast = [...state.canvasPast.slice(-(CANVAS_MAX_UNDO - 1)), state.canvasItems];

    set({
      canvasItems: nextItems,
      canvasBoards: nextBoards,
      canvasInitialized: true,
      canvasPast: nextPast,
      canvasFuture: [],
      selectedTaskId: taskId,
      canvasLayoutVersion: state.canvasLayoutVersion + 1,
      ...(focus ? { canvasFocusSeq: { taskId, seq: (state.canvasFocusSeq?.seq ?? 0) + 1 } } : {})
    });
    persistCanvasItemsAndBoards({
      items: nextItems,
      initialized: true,
      showMinimap: state.canvasShowMinimap,
      showRelations: state.canvasShowRelations,
      activeBoardId: state.activeCanvasBoardId,
      boards: nextBoards
    });
    void get().hydrateTasks([taskId]);
  },

  removeTaskFromCanvas(taskId) {
    const state = get();
    if (!state.canvasItems.some((item) => item.taskId === taskId)) return;
    const nextItems = state.canvasItems.filter((item) => item.taskId !== taskId);
    const nextBoards = syncActiveBoardItems(
      state.canvasBoards,
      state.activeCanvasBoardId,
      nextItems
    );
    const nextPast = [...state.canvasPast.slice(-(CANVAS_MAX_UNDO - 1)), state.canvasItems];
    set({
      canvasItems: nextItems,
      canvasBoards: nextBoards,
      canvasPast: nextPast,
      canvasFuture: [],
      canvasBroadcastTaskIds: state.canvasBroadcastTaskIds.filter((id) => id !== taskId),
      canvasLayoutVersion: state.canvasLayoutVersion + 1
    });
    persistCanvasItemsAndBoards({
      items: nextItems,
      initialized: state.canvasInitialized,
      showMinimap: state.canvasShowMinimap,
      showRelations: state.canvasShowRelations,
      activeBoardId: state.activeCanvasBoardId,
      boards: nextBoards
    });
  },

  updateCanvasWindow(taskId, patch, recordUndo = false) {
    const state = get();
    if (!state.canvasItems.some((item) => item.taskId === taskId)) return;
    const nextItems = state.canvasItems.map((item) =>
      item.taskId === taskId ? { ...item, ...patch } : item
    );
    const nextBoards = syncActiveBoardItems(
      state.canvasBoards,
      state.activeCanvasBoardId,
      nextItems
    );
    const nextPast = recordUndo
      ? [...state.canvasPast.slice(-(CANVAS_MAX_UNDO - 1)), state.canvasItems]
      : state.canvasPast;
    const needsSync =
      patch.accent !== undefined || patch.minimized !== undefined || patch.zIndex !== undefined;

    set({
      canvasItems: nextItems,
      canvasBoards: nextBoards,
      canvasPast: nextPast,
      ...(recordUndo ? { canvasFuture: [] } : {}),
      ...(needsSync ? { canvasLayoutVersion: state.canvasLayoutVersion + 1 } : {})
    });
    persistCanvasItemsAndBoards({
      items: nextItems,
      initialized: state.canvasInitialized,
      showMinimap: state.canvasShowMinimap,
      showRelations: state.canvasShowRelations,
      activeBoardId: state.activeCanvasBoardId,
      boards: nextBoards
    });
  },

  commitCanvasPositions(updates, recordUndo = true) {
    const state = get();
    if (updates.length === 0) return;
    const map = new Map(updates.map((u) => [u.taskId, u]));
    const nextItems = state.canvasItems.map((item) => {
      const u = map.get(item.taskId);
      if (!u) return item;
      return {
        ...item,
        x: Math.round(u.x),
        y: Math.round(u.y),
        ...(u.width !== undefined ? { width: Math.round(u.width) } : {}),
        ...(u.height !== undefined ? { height: Math.round(u.height) } : {})
      };
    });
    const nextBoards = syncActiveBoardItems(
      state.canvasBoards,
      state.activeCanvasBoardId,
      nextItems
    );
    const nextPast = recordUndo
      ? [...state.canvasPast.slice(-(CANVAS_MAX_UNDO - 1)), state.canvasItems]
      : state.canvasPast;

    set({
      canvasItems: nextItems,
      canvasBoards: nextBoards,
      canvasPast: nextPast,
      ...(recordUndo ? { canvasFuture: [] } : {})
    });
    persistCanvasItemsAndBoards({
      items: nextItems,
      initialized: state.canvasInitialized,
      showMinimap: state.canvasShowMinimap,
      showRelations: state.canvasShowRelations,
      activeBoardId: state.activeCanvasBoardId,
      boards: nextBoards
    });
  },

  applyCanvasPreset(preset) {
    const state = get();
    if (state.canvasItems.length === 0) return;
    const nextItems = computePresetLayout(state.canvasItems, preset);
    const nextBoards = syncActiveBoardItems(
      state.canvasBoards,
      state.activeCanvasBoardId,
      nextItems
    );
    const nextPast = [...state.canvasPast.slice(-(CANVAS_MAX_UNDO - 1)), state.canvasItems];
    set({
      canvasItems: nextItems,
      canvasBoards: nextBoards,
      canvasPast: nextPast,
      canvasFuture: [],
      canvasLayoutVersion: state.canvasLayoutVersion + 1
    });
    persistCanvasItemsAndBoards({
      items: nextItems,
      initialized: state.canvasInitialized,
      showMinimap: state.canvasShowMinimap,
      showRelations: state.canvasShowRelations,
      activeBoardId: state.activeCanvasBoardId,
      boards: nextBoards
    });
  },

  populateActiveToCanvas() {
    const state = get();
    if (state.tasks.length === 0) return;
    const existingMap = new Map(state.canvasItems.map((i) => [i.taskId, i]));
    const running = state.tasks.filter((t) => t.status === 'running');
    const rest = state.tasks
      .filter((t) => t.status !== 'running')
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    const chosen = [...running, ...rest].slice(0, running.length > 4 ? 6 : 4);
    const seed: CanvasWindowLayout[] = chosen.map((task, idx) => {
      const prev = existingMap.get(task.id);
      return {
        taskId: task.id,
        x: 40,
        y: 40,
        width: 620,
        height: 520,
        accent:
          prev?.accent ?? CANVAS_DEFAULT_ACCENTS[idx % CANVAS_DEFAULT_ACCENTS.length] ?? 'slate',
        minimized: false,
        zIndex: idx + 1
      };
    });
    const preset: CanvasLayoutPreset = seed.length > 4 ? 'grid-3col' : 'grid-2x2';
    const nextItems = computePresetLayout(seed, preset);
    const nextBoards = syncActiveBoardItems(
      state.canvasBoards,
      state.activeCanvasBoardId,
      nextItems
    );
    const nextPast = [...state.canvasPast.slice(-(CANVAS_MAX_UNDO - 1)), state.canvasItems];

    set({
      canvasItems: nextItems,
      canvasBoards: nextBoards,
      canvasInitialized: true,
      canvasPast: nextPast,
      canvasFuture: [],
      canvasLayoutVersion: state.canvasLayoutVersion + 1
    });
    persistCanvasItemsAndBoards({
      items: nextItems,
      initialized: true,
      showMinimap: state.canvasShowMinimap,
      showRelations: state.canvasShowRelations,
      activeBoardId: state.activeCanvasBoardId,
      boards: nextBoards
    });
    void get().hydrateTasks(nextItems.map((i) => i.taskId));
  },

  clearCanvas() {
    const state = get();
    if (state.canvasItems.length === 0) return;
    const nextBoards = syncActiveBoardItems(state.canvasBoards, state.activeCanvasBoardId, []);
    const nextPast = [...state.canvasPast.slice(-(CANVAS_MAX_UNDO - 1)), state.canvasItems];
    set({
      canvasItems: [],
      canvasBoards: nextBoards,
      canvasInitialized: true,
      canvasPast: nextPast,
      canvasFuture: [],
      canvasBroadcastTaskIds: [],
      canvasLayoutVersion: state.canvasLayoutVersion + 1
    });
    persistCanvasItemsAndBoards({
      items: [],
      initialized: true,
      showMinimap: state.canvasShowMinimap,
      showRelations: state.canvasShowRelations,
      activeBoardId: state.activeCanvasBoardId,
      boards: nextBoards
    });
  },

  undoCanvasLayout() {
    const state = get();
    if (state.canvasPast.length === 0) return;
    const previous = state.canvasPast[state.canvasPast.length - 1];
    const nextPast = state.canvasPast.slice(0, -1);
    const nextFuture = [state.canvasItems, ...state.canvasFuture].slice(0, CANVAS_MAX_UNDO);
    const existingIds = new Set(state.tasks.map((t) => t.id));
    const validPrev = previous.filter((i) => existingIds.has(i.taskId));
    const nextBoards = syncActiveBoardItems(
      state.canvasBoards,
      state.activeCanvasBoardId,
      validPrev
    );

    set({
      canvasItems: validPrev,
      canvasBoards: nextBoards,
      canvasPast: nextPast,
      canvasFuture: nextFuture,
      canvasLayoutVersion: state.canvasLayoutVersion + 1
    });
    persistCanvasItemsAndBoards({
      items: validPrev,
      initialized: state.canvasInitialized,
      showMinimap: state.canvasShowMinimap,
      showRelations: state.canvasShowRelations,
      activeBoardId: state.activeCanvasBoardId,
      boards: nextBoards
    });
    void get().hydrateTasks(validPrev.map((i) => i.taskId));
  },

  redoCanvasLayout() {
    const state = get();
    if (state.canvasFuture.length === 0) return;
    const next = state.canvasFuture[0];
    const nextFuture = state.canvasFuture.slice(1);
    const nextPast = [...state.canvasPast.slice(-(CANVAS_MAX_UNDO - 1)), state.canvasItems];
    const existingIds = new Set(state.tasks.map((t) => t.id));
    const validNext = next.filter((i) => existingIds.has(i.taskId));
    const nextBoards = syncActiveBoardItems(
      state.canvasBoards,
      state.activeCanvasBoardId,
      validNext
    );

    set({
      canvasItems: validNext,
      canvasBoards: nextBoards,
      canvasPast: nextPast,
      canvasFuture: nextFuture,
      canvasLayoutVersion: state.canvasLayoutVersion + 1
    });
    persistCanvasItemsAndBoards({
      items: validNext,
      initialized: state.canvasInitialized,
      showMinimap: state.canvasShowMinimap,
      showRelations: state.canvasShowRelations,
      activeBoardId: state.activeCanvasBoardId,
      boards: nextBoards
    });
    void get().hydrateTasks(validNext.map((i) => i.taskId));
  },

  setCanvasShowMinimap(show) {
    const state = get();
    set({ canvasShowMinimap: show });
    savePersistedCanvasState({
      items: state.canvasItems,
      initialized: state.canvasInitialized,
      showMinimap: show,
      showRelations: state.canvasShowRelations
    });
  },

  setCanvasShowRelations(show) {
    const state = get();
    set({ canvasShowRelations: show });
    savePersistedCanvasState({
      items: state.canvasItems,
      initialized: state.canvasInitialized,
      showMinimap: state.canvasShowMinimap,
      showRelations: show
    });
  },

  setCanvasBroadcastOpen(open) {
    set({ canvasBroadcastOpen: open });
  },

  toggleCanvasBroadcastTask(taskId) {
    set((state) => {
      const exists = state.canvasBroadcastTaskIds.includes(taskId);
      const next = exists
        ? state.canvasBroadcastTaskIds.filter((id) => id !== taskId)
        : [...state.canvasBroadcastTaskIds, taskId];
      return { canvasBroadcastTaskIds: next };
    });
  },

  setCanvasBroadcastTasks(ids) {
    set({ canvasBroadcastTaskIds: ids });
  },

  requestCanvasFocus(taskId) {
    set((state) => ({
      canvasFocusSeq: { taskId, seq: (state.canvasFocusSeq?.seq ?? 0) + 1 }
    }));
  },

  addCanvasWidget(input) {
    const state = get();
    const id =
      input.id ?? `widget-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const nextWidget: CanvasWidgetItem = { ...input, id };
    const nextWidgets = [...state.canvasWidgets, nextWidget];
    const nextBoards = state.canvasBoards.map((b) =>
      b.id === state.activeCanvasBoardId
        ? { ...b, items: state.canvasItems, widgets: nextWidgets, pipelines: state.canvasPipelines }
        : b
    );
    set({
      canvasWidgets: nextWidgets,
      canvasBoards: nextBoards,
      canvasLayoutVersion: state.canvasLayoutVersion + 1
    });
    savePersistedCanvasBoards({ activeBoardId: state.activeCanvasBoardId, boards: nextBoards });
    return id;
  },

  updateCanvasWidget(id, patch) {
    const state = get();
    const nextWidgets = state.canvasWidgets.map((w) => (w.id === id ? { ...w, ...patch } : w));
    const nextBoards = state.canvasBoards.map((b) =>
      b.id === state.activeCanvasBoardId
        ? { ...b, items: state.canvasItems, widgets: nextWidgets, pipelines: state.canvasPipelines }
        : b
    );
    set({
      canvasWidgets: nextWidgets,
      canvasBoards: nextBoards
    });
    savePersistedCanvasBoards({ activeBoardId: state.activeCanvasBoardId, boards: nextBoards });
  },

  removeCanvasWidget(id) {
    const state = get();
    const nextWidgets = state.canvasWidgets.filter((w) => w.id !== id);
    const nextBoards = state.canvasBoards.map((b) =>
      b.id === state.activeCanvasBoardId
        ? { ...b, items: state.canvasItems, widgets: nextWidgets, pipelines: state.canvasPipelines }
        : b
    );
    set({
      canvasWidgets: nextWidgets,
      canvasBoards: nextBoards,
      canvasLayoutVersion: state.canvasLayoutVersion + 1
    });
    savePersistedCanvasBoards({ activeBoardId: state.activeCanvasBoardId, boards: nextBoards });
  },

  pinPreviewToCanvas(input) {
    const state = get();
    const basePos = nextCanvasSlotPosition(state.canvasItems);
    const offset = state.canvasWidgets.filter((w) => w.kind === 'preview').length * 36;
    get().addCanvasWidget({
      kind: 'preview',
      title: input.title,
      content: input.content,
      previewLang: input.previewLang,
      sourceTaskId: input.sourceTaskId ?? null,
      x: basePos.x + offset,
      y: basePos.y + offset,
      width: 560,
      height: 440,
      accent: 'violet'
    });
    set({ viewMode: 'canvas' });
  },

  pinFileToCanvas(input) {
    const state = get();
    const basePos = nextCanvasSlotPosition(state.canvasItems);
    const offset = state.canvasWidgets.filter((w) => w.kind === 'file-diff').length * 36;
    const fileName = input.filePath.split('/').pop() || input.filePath;
    get().addCanvasWidget({
      kind: 'file-diff',
      title: input.diffMode ? `Diff: ${fileName}` : fileName,
      filePath: input.filePath,
      diffMode: Boolean(input.diffMode),
      sourceTaskId: input.taskId,
      x: basePos.x + offset,
      y: basePos.y + offset,
      width: 580,
      height: 460,
      accent: input.diffMode ? 'sage' : 'sky'
    });
    set({ viewMode: 'canvas' });
  },

  pinBrowserToCanvas(input) {
    const state = get();
    const basePos = nextCanvasSlotPosition(state.canvasItems);
    const offset = state.canvasWidgets.filter((w) => w.kind === 'browser').length * 36;
    get().addCanvasWidget({
      kind: 'browser',
      title: input.title?.trim() || input.url,
      url: input.url,
      sourceTaskId: input.sourceTaskId ?? null,
      x: basePos.x + offset,
      y: basePos.y + offset,
      width: 640,
      height: 480,
      accent: 'sky'
    });
    set({ viewMode: 'canvas' });
  },

  addCanvasPipeline(sourceTaskId, targetTaskId, promptPrefix) {
    if (!sourceTaskId || !targetTaskId || sourceTaskId === targetTaskId) return;
    const state = get();
    const exists = state.canvasPipelines.some(
      (p) => p.sourceTaskId === sourceTaskId && p.targetTaskId === targetTaskId
    );
    if (exists) return;
    const nextPipelines: CanvasPipelineEdge[] = [
      ...state.canvasPipelines,
      {
        id: `pipe-${sourceTaskId}-${targetTaskId}-${Date.now().toString(36)}`,
        sourceTaskId,
        targetTaskId,
        mode: 'auto-pipe',
        promptPrefix: promptPrefix?.trim() || undefined,
        enabled: true,
        lastTriggeredRunId: null
      }
    ];
    const nextBoards = state.canvasBoards.map((b) =>
      b.id === state.activeCanvasBoardId
        ? { ...b, items: state.canvasItems, widgets: state.canvasWidgets, pipelines: nextPipelines }
        : b
    );
    set({ canvasPipelines: nextPipelines, canvasBoards: nextBoards });
    savePersistedCanvasBoards({ activeBoardId: state.activeCanvasBoardId, boards: nextBoards });
    syncBoardPipelinesToDaemon(nextBoards);
  },

  removeCanvasPipeline(id) {
    const state = get();
    const nextPipelines = state.canvasPipelines.filter((p) => p.id !== id);
    const nextBoards = state.canvasBoards.map((b) =>
      b.id === state.activeCanvasBoardId
        ? { ...b, items: state.canvasItems, widgets: state.canvasWidgets, pipelines: nextPipelines }
        : b
    );
    set({ canvasPipelines: nextPipelines, canvasBoards: nextBoards });
    savePersistedCanvasBoards({ activeBoardId: state.activeCanvasBoardId, boards: nextBoards });
    syncBoardPipelinesToDaemon(nextBoards);
  },

  toggleCanvasPipeline(id) {
    const state = get();
    const nextPipelines = state.canvasPipelines.map((p) =>
      p.id === id ? { ...p, enabled: !p.enabled } : p
    );
    const nextBoards = state.canvasBoards.map((b) =>
      b.id === state.activeCanvasBoardId
        ? { ...b, items: state.canvasItems, widgets: state.canvasWidgets, pipelines: nextPipelines }
        : b
    );
    set({ canvasPipelines: nextPipelines, canvasBoards: nextBoards });
    savePersistedCanvasBoards({ activeBoardId: state.activeCanvasBoardId, boards: nextBoards });
    syncBoardPipelinesToDaemon(nextBoards);
  },

  updateCanvasPipeline(id, patch) {
    const state = get();
    const nextPipelines = state.canvasPipelines.map((p) => (p.id === id ? { ...p, ...patch } : p));
    const nextBoards = state.canvasBoards.map((b) =>
      b.id === state.activeCanvasBoardId
        ? { ...b, items: state.canvasItems, widgets: state.canvasWidgets, pipelines: nextPipelines }
        : b
    );
    set({ canvasPipelines: nextPipelines, canvasBoards: nextBoards });
    savePersistedCanvasBoards({ activeBoardId: state.activeCanvasBoardId, boards: nextBoards });
    syncBoardPipelinesToDaemon(nextBoards);
  },

  async triggerCanvasPipelineNow(id) {
    const state = get();
    const pipe = state.canvasPipelines.find((p) => p.id === id);
    if (!pipe) return false;
    const srcTask = state.tasks.find((t) => t.id === pipe.sourceTaskId);
    const dstTask = state.tasks.find((t) => t.id === pipe.targetTaskId);
    if (!dstTask) return false;
    const cachedNodes = state.nodesByTask[pipe.sourceTaskId];
    const srcNodes =
      cachedNodes && cachedNodes.length > 0
        ? cachedNodes
        : await api.listTree(pipe.sourceTaskId).catch(() => []);
    const lastMsg = [...srcNodes].reverse().find((n) => n.type === 'message' && n.content.trim());
    const conclusion = (lastMsg?.content ?? '').trim().slice(0, 6000);
    const srcTitle = srcTask?.title ?? pipe.sourceTaskId;
    const header = pipe.promptPrefix?.trim()
      ? `${pipe.promptPrefix.trim()}\n\n[Upstream: ${srcTitle}]\n\n`
      : `[Canvas Pipeline ← ${srcTitle}]\n\n`;
    const payload = conclusion
      ? `${header}${conclusion}`
      : `${header}Upstream task "${srcTitle}" completed. Please review and proceed.`;
    get().updateCanvasPipeline(id, { lastTriggeredAt: Date.now() });
    await api.startRun(dstTask.id, {
      prompt: payload,
      profileId: dstTask.activeProfileId ?? null,
      model: dstTask.activeModel ?? null,
      executionMode: dstTask.executionMode ?? 'full-auto',
      reasoningEffort: dstTask.reasoningEffort ?? 'medium'
    });
    return true;
  },

  setCanvasBoardViewport(boardId, viewport) {
    const state = get();
    const cur = state.canvasBoards.find((b) => b.id === boardId)?.viewport;
    if (
      cur &&
      Math.abs(cur.x - viewport.x) < 1 &&
      Math.abs(cur.y - viewport.y) < 1 &&
      Math.abs(cur.zoom - viewport.zoom) < 0.005
    ) {
      return;
    }
    const nextBoards = state.canvasBoards.map((b) => (b.id === boardId ? { ...b, viewport } : b));
    set({ canvasBoards: nextBoards });
    savePersistedCanvasBoards({ activeBoardId: state.activeCanvasBoardId, boards: nextBoards });
  },

  createCanvasBoard(name) {
    const state = get();
    const cleanName = name.trim() || `画布 ${state.canvasBoards.length + 1}`;
    const savedBoards = state.canvasBoards.map((b) =>
      b.id === state.activeCanvasBoardId
        ? {
            ...b,
            items: state.canvasItems,
            widgets: state.canvasWidgets,
            pipelines: state.canvasPipelines
          }
        : b
    );
    const nextBoard: CanvasBoardWorkspace = {
      id: `board-${Date.now().toString(36)}`,
      name: cleanName,
      items: [],
      widgets: [],
      pipelines: []
    };
    const nextBoards = [...savedBoards, nextBoard];
    set({
      canvasBoards: nextBoards,
      activeCanvasBoardId: nextBoard.id,
      canvasItems: [],
      canvasWidgets: [],
      canvasPipelines: [],
      canvasPast: [],
      canvasFuture: [],
      canvasBroadcastTaskIds: [],
      canvasLayoutVersion: state.canvasLayoutVersion + 1
    });
    persistCanvasItemsAndBoards({
      items: [],
      initialized: state.canvasInitialized,
      showMinimap: state.canvasShowMinimap,
      showRelations: state.canvasShowRelations,
      activeBoardId: nextBoard.id,
      boards: nextBoards
    });
  },

  switchCanvasBoard(boardId) {
    const state = get();
    if (boardId === state.activeCanvasBoardId) return;
    const savedBoards = state.canvasBoards.map((b) =>
      b.id === state.activeCanvasBoardId
        ? {
            ...b,
            items: state.canvasItems,
            widgets: state.canvasWidgets,
            pipelines: state.canvasPipelines
          }
        : b
    );
    const target = savedBoards.find((b) => b.id === boardId);
    if (!target) return;
    const existingTaskIds = new Set(state.tasks.map((t) => t.id));
    const validItems = target.items.filter((i) => existingTaskIds.has(i.taskId));
    set({
      canvasBoards: savedBoards,
      activeCanvasBoardId: target.id,
      canvasItems: validItems,
      canvasWidgets: target.widgets,
      canvasPipelines: target.pipelines,
      canvasPast: [],
      canvasFuture: [],
      canvasBroadcastTaskIds: [],
      canvasLayoutVersion: state.canvasLayoutVersion + 1
    });
    savePersistedCanvasBoards({ activeBoardId: target.id, boards: savedBoards });
    savePersistedCanvasState({
      items: validItems,
      initialized: true,
      showMinimap: state.canvasShowMinimap,
      showRelations: state.canvasShowRelations
    });
    if (validItems.length > 0) {
      void get().hydrateTasks(validItems.map((i) => i.taskId));
    }
  },

  renameCanvasBoard(boardId, name) {
    const clean = name.trim();
    if (!clean) return;
    const state = get();
    const nextBoards = state.canvasBoards.map((b) =>
      b.id === boardId ? { ...b, name: clean } : b
    );
    set({ canvasBoards: nextBoards });
    savePersistedCanvasBoards({ activeBoardId: state.activeCanvasBoardId, boards: nextBoards });
  },

  deleteCanvasBoard(boardId) {
    const state = get();
    if (state.canvasBoards.length <= 1) return;
    const nextBoards = state.canvasBoards.filter((b) => b.id !== boardId);
    const nextActive =
      state.activeCanvasBoardId === boardId
        ? nextBoards[0]
        : (nextBoards.find((b) => b.id === state.activeCanvasBoardId) ?? nextBoards[0]);
    set({
      canvasBoards: nextBoards,
      activeCanvasBoardId: nextActive.id,
      canvasItems: nextActive.items,
      canvasWidgets: nextActive.widgets,
      canvasPipelines: nextActive.pipelines,
      canvasPast: [],
      canvasFuture: [],
      canvasLayoutVersion: state.canvasLayoutVersion + 1
    });
    persistCanvasItemsAndBoards({
      items: nextActive.items,
      initialized: state.canvasInitialized,
      showMinimap: state.canvasShowMinimap,
      showRelations: state.canvasShowRelations,
      activeBoardId: nextActive.id,
      boards: nextBoards
    });
    syncBoardPipelinesToDaemon(nextBoards);
  },

  applyCanvasRepoClusterLayout() {
    const state = get();
    if (state.canvasItems.length === 0) return;
    const byRepo = new Map<string, CanvasWindowLayout[]>();
    for (const item of state.canvasItems) {
      const task = state.tasks.find((t) => t.id === item.taskId);
      const repoKey = (task?.repoPath || '__general__').replace(/\\/g, '/').toLowerCase();
      const list = byRepo.get(repoKey) ?? [];
      list.push(item);
      byRepo.set(repoKey, list);
    }
    const arranged: CanvasWindowLayout[] = [];
    let offsetY = 48;
    const w = 600;
    const h = 500;
    const gapX = 36;
    const gapY = 48;
    for (const group of byRepo.values()) {
      const cols = Math.min(3, Math.max(1, group.length));
      group.forEach((item, idx) => {
        arranged.push({
          ...item,
          x: 48 + (idx % cols) * (w + gapX),
          y: offsetY + Math.floor(idx / cols) * (h + 32),
          width: w,
          height: h,
          minimized: false
        });
      });
      offsetY += Math.ceil(group.length / cols) * (h + 32) + gapY;
    }
    const nextBoards = syncActiveBoardItems(
      state.canvasBoards,
      state.activeCanvasBoardId,
      arranged
    );
    const nextPast = [...state.canvasPast.slice(-(CANVAS_MAX_UNDO - 1)), state.canvasItems];
    set({
      canvasItems: arranged,
      canvasBoards: nextBoards,
      canvasPast: nextPast,
      canvasFuture: [],
      canvasLayoutVersion: state.canvasLayoutVersion + 1
    });
    persistCanvasItemsAndBoards({
      items: arranged,
      initialized: state.canvasInitialized,
      showMinimap: state.canvasShowMinimap,
      showRelations: state.canvasShowRelations,
      activeBoardId: state.activeCanvasBoardId,
      boards: nextBoards
    });
  },

  batchUpdateCanvasWindows(taskIds, patch) {
    if (taskIds.length === 0) return;
    const idSet = new Set(taskIds);
    const state = get();
    const nextItems = state.canvasItems.map((item) =>
      idSet.has(item.taskId) ? { ...item, ...patch } : item
    );
    const nextBoards = syncActiveBoardItems(
      state.canvasBoards,
      state.activeCanvasBoardId,
      nextItems
    );
    const nextPast = [...state.canvasPast.slice(-(CANVAS_MAX_UNDO - 1)), state.canvasItems];
    set({
      canvasItems: nextItems,
      canvasBoards: nextBoards,
      canvasPast: nextPast,
      canvasFuture: [],
      canvasLayoutVersion: state.canvasLayoutVersion + 1
    });
    persistCanvasItemsAndBoards({
      items: nextItems,
      initialized: state.canvasInitialized,
      showMinimap: state.canvasShowMinimap,
      showRelations: state.canvasShowRelations,
      activeBoardId: state.activeCanvasBoardId,
      boards: nextBoards
    });
  }
}));
