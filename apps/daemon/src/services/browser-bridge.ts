import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  BrowserActivityState,
  BrowserActivityStatus,
  BrowserControlOwner,
  BrowserControlState,
  BrowserOriginApprovalDecision,
  BrowserOriginApprovalRequest,
  BrowserTimelineEntry
} from '@phasor/protocol';
import type { WebSocket } from 'ws';

export type BrowserCommandAction =
  | 'navigate'
  | 'snapshot'
  | 'screenshot'
  | 'click'
  | 'type'
  | 'select'
  | 'drag'
  | 'hover'
  | 'press_key'
  | 'wait'
  | 'inspect'
  | 'scroll'
  | 'eval'
  | 'reload'
  | 'back'
  | 'forward'
  | 'batch'
  | 'list_tabs'
  | 'new_tab'
  | 'close_tab'
  | 'focus_tab'
  | 'set_files'
  | 'handle_dialog'
  | 'fetch'
  | 'get_state'
  | 'clipboard'
  | 'select_text'
  | 'find'
  | 'zoom'
  | 'network_logs'
  | 'downloads'
  | 'emulate'
  | 'storage'
  | 'pdf';

export type BrowserBridgeClientRole = 'renderer' | 'desktop-host';

export interface BrowserConsoleEntry {
  taskId: string;
  level: 'log' | 'warn' | 'error' | 'info';
  message: string;
  source?: string;
  line?: number;
  timestamp: string;
}

export interface RecordedBrowserStep {
  action: BrowserCommandAction;
  params: Record<string, unknown>;
  url?: string;
  timestamp: string;
}

interface PendingCommand {
  resolve: (value: Record<string, unknown>) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

interface HandoffWaiter {
  resolve: (result: { resumed: boolean; timedOut: boolean; state: BrowserControlState }) => void;
  timer: NodeJS.Timeout;
}

interface OriginApprovalWaiter {
  request: BrowserOriginApprovalRequest;
  resolve: (result: {
    allowed: boolean;
    decision: BrowserOriginApprovalDecision | 'timeout';
    persistOrigin: boolean;
  }) => void;
  timer: NodeJS.Timeout;
}

const READ_ONLY_ACTIONS = new Set<BrowserCommandAction>([
  'list_tabs',
  'get_state',
  'network_logs',
  'downloads',
  'find'
]);

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]', '0.0.0.0']);

export function isLocalBrowserOrigin(rawUrlOrOrigin: string): boolean {
  try {
    const parsed = new URL(rawUrlOrOrigin);
    const host = parsed.hostname.toLowerCase();
    return LOCAL_HOSTS.has(host) || host.endsWith('.local') || host.endsWith('.localhost');
  } catch {
    return false;
  }
}

export function extractBrowserOrigin(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.origin.toLowerCase();
  } catch {
    return null;
  }
}

const SENSITIVE_HOST_PATTERNS = [
  /(^|\.)checkout\.stripe\.com$/i,
  /(^|\.)pay\.stripe\.com$/i,
  /(^|\.)paypal\.com$/i,
  /(^|\.)alipay\.com$/i,
  /(^|\.)pay\.weixin\.qq\.com$/i,
  /(^|\.)adyen\.com$/i,
  /(^|\.)braintreegateway\.com$/i
];

const SENSITIVE_PATH_PATTERN =
  /\/(checkout|payment|billing\/pay|pay\/confirm|order\/pay|cashier|wallet\/transfer)(\/|$|\?)/i;

export function detectSensitiveBrowserPage(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (isLocalBrowserOrigin(parsed.origin)) return null;
    const host = parsed.hostname.toLowerCase();
    for (const pat of SENSITIVE_HOST_PATTERNS) {
      if (pat.test(host)) {
        return `Payment or checkout host detected (${host}). Please review and complete this step manually.`;
      }
    }
    if (SENSITIVE_PATH_PATTERN.test(parsed.pathname)) {
      return `Checkout or payment page detected (${parsed.host}${parsed.pathname}). Please review and complete this step manually.`;
    }
    return null;
  } catch {
    return null;
  }
}

export function validateBrowserUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error('URL is required');
  }
  const hasExplicitScheme =
    /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed) ||
    /^(javascript|data|vbscript|file|chrome|about|edge|electron):/i.test(trimmed);
  const normalized = hasExplicitScheme ? trimmed : `http://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    throw new Error(`Invalid URL: ${rawUrl}`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(
      `Blocked browser protocol "${parsed.protocol}". Only http:// and https:// are allowed.`
    );
  }
  return parsed.toString();
}

export class BrowserBridgeManager {
  private clients = new Map<WebSocket, BrowserBridgeClientRole>();
  private pending = new Map<string, PendingCommand>();
  private consoleLogs: BrowserConsoleEntry[] = [];
  private controlStates = new Map<string, BrowserControlState>();
  private activityStates = new Map<string, BrowserActivityState>();
  private handoffWaiters = new Map<string, HandoffWaiter[]>();
  private originApprovalWaiters = new Map<string, OriginApprovalWaiter>();
  private sessionAllowedOrigins = new Map<string, Set<string>>();
  private actionTraces = new Map<string, RecordedBrowserStep[]>();
  private timelines = new Map<string, BrowserTimelineEntry[]>();
  private readonly capturesDir: string;
  private lastPruneAt = 0;

  onControlChanged?: (state: BrowserControlState) => void;
  onActivityChanged?: (state: BrowserActivityState) => void;
  onTimelineEntry?: (entry: BrowserTimelineEntry) => void;
  onOriginApprovalRequested?: (request: BrowserOriginApprovalRequest) => void;
  onOriginApprovalResolved?: (payload: {
    requestId: string;
    taskId: string;
    origin: string;
    decision: BrowserOriginApprovalDecision;
  }) => void;

  constructor(dataDir: string) {
    this.capturesDir = path.join(dataDir, 'browser-captures');
  }

  isConnected(): boolean {
    for (const ws of this.clients.keys()) {
      if (ws.readyState === 1) return true;
    }
    return false;
  }

  getConnectionInfo(): {
    connected: boolean;
    rendererConnected: boolean;
    desktopHostConnected: boolean;
  } {
    let rendererConnected = false;
    let desktopHostConnected = false;
    for (const [ws, role] of this.clients.entries()) {
      if (ws.readyState !== 1) continue;
      if (role === 'desktop-host') desktopHostConnected = true;
      else rendererConnected = true;
    }
    return {
      connected: rendererConnected || desktopHostConnected,
      rendererConnected,
      desktopHostConnected
    };
  }

  attachClient(ws: WebSocket, role: BrowserBridgeClientRole = 'renderer'): void {
    this.clients.set(ws, role);

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as {
          type?: string;
          requestId?: string;
          ok?: boolean;
          result?: Record<string, unknown>;
          error?: string;
          entry?: BrowserConsoleEntry;
        };

        if (msg.type === 'browser.response' && msg.requestId) {
          const item = this.pending.get(msg.requestId);
          if (!item) return;
          clearTimeout(item.timer);
          this.pending.delete(msg.requestId);
          if (msg.ok) {
            item.resolve(msg.result ?? {});
          } else {
            item.reject(new Error(msg.error || 'Browser command failed'));
          }
          return;
        }

        if (msg.type === 'browser.console' && msg.entry) {
          this.consoleLogs.push({
            taskId: msg.entry.taskId || 'global',
            level: msg.entry.level || 'log',
            message: String(msg.entry.message ?? '').slice(0, 2000),
            ...(msg.entry.source ? { source: msg.entry.source } : {}),
            ...(typeof msg.entry.line === 'number' ? { line: msg.entry.line } : {}),
            timestamp: msg.entry.timestamp || new Date().toISOString()
          });
          if (this.consoleLogs.length > 200) {
            this.consoleLogs.splice(0, this.consoleLogs.length - 200);
          }
        }
      } catch {
        // Ignore malformed bridge frames
      }
    });

    ws.on('close', () => {
      this.clients.delete(ws);
    });
    ws.on('error', () => {
      this.clients.delete(ws);
    });
  }

  private normalizeControlKey(taskId?: string | null): string {
    return typeof taskId === 'string' && taskId.trim() ? taskId.trim() : 'global';
  }

  getControlState(taskId?: string | null): BrowserControlState {
    const key = this.normalizeControlKey(taskId);
    const existing = this.controlStates.get(key);
    if (existing) return existing;
    return {
      taskId: key,
      tabId: null,
      owner: 'agent',
      reason: null,
      updatedAt: new Date().toISOString()
    };
  }

  listControlStates(): BrowserControlState[] {
    return Array.from(this.controlStates.values());
  }

  private setControlState(
    taskId: string | null | undefined,
    owner: BrowserControlOwner,
    opts?: { tabId?: string | null; reason?: string | null }
  ): BrowserControlState {
    const key = this.normalizeControlKey(taskId);
    const prev = this.controlStates.get(key);
    const next: BrowserControlState = {
      taskId: key,
      tabId: opts?.tabId !== undefined ? opts.tabId : (prev?.tabId ?? null),
      owner,
      reason: opts?.reason !== undefined ? opts.reason : null,
      updatedAt: new Date().toISOString()
    };
    this.controlStates.set(key, next);
    this.onControlChanged?.(next);

    if (owner === 'agent') {
      const waiters = this.handoffWaiters.get(key);
      if (waiters && waiters.length > 0) {
        this.handoffWaiters.delete(key);
        for (const w of waiters) {
          clearTimeout(w.timer);
          w.resolve({ resumed: true, timedOut: false, state: next });
        }
      }
    }

    return next;
  }

  assertAgentControl(taskId: string | null | undefined, action: BrowserCommandAction): void {
    if (READ_ONLY_ACTIONS.has(action)) return;
    const key = this.normalizeControlKey(taskId);
    const state = this.controlStates.get(key);
    if (state && state.owner !== 'agent') {
      const detail = state.reason ? ` (${state.reason})` : '';
      const err = new Error(
        `BROWSER_USER_IN_CONTROL: Browser control for task "${key}" is currently held by the user [${state.owner}]${detail}. Stop issuing mutating browser actions until the user hands control back.`
      );
      err.name = 'BrowserUserInControlError';
      throw err;
    }
  }

  async requestHandoff(params: {
    taskId?: string | null;
    tabId?: string | null;
    reason: string;
    waitForResume?: boolean;
    timeoutMs?: number;
  }): Promise<{ resumed: boolean; timedOut: boolean; state: BrowserControlState }> {
    const state = this.setControlState(params.taskId, 'user_requested_handoff', {
      tabId: params.tabId ?? null,
      reason: params.reason.trim() || 'Manual user action required'
    });

    if (params.waitForResume === false) {
      return { resumed: false, timedOut: false, state };
    }

    const key = state.taskId;
    const timeoutMs = Math.max(2000, Math.min(600_000, params.timeoutMs ?? 300_000));
    return await new Promise((resolve) => {
      const list = this.handoffWaiters.get(key) ?? [];
      const waiter: HandoffWaiter = {
        resolve,
        timer: setTimeout(() => {
          const current = this.handoffWaiters.get(key) ?? [];
          this.handoffWaiters.set(
            key,
            current.filter((w) => w !== waiter)
          );
          resolve({
            resumed: false,
            timedOut: true,
            state: this.getControlState(key)
          });
        }, timeoutMs)
      };
      list.push(waiter);
      this.handoffWaiters.set(key, list);
    });
  }

  takeUserControl(params: {
    taskId?: string | null;
    tabId?: string | null;
    reason?: string;
  }): BrowserControlState {
    return this.setControlState(params.taskId, 'user_taken_over', {
      tabId: params.tabId ?? null,
      reason: params.reason?.trim() || 'User took manual control of the browser'
    });
  }

  resumeAgentControl(params: {
    taskId?: string | null;
    tabId?: string | null;
  }): BrowserControlState {
    return this.setControlState(params.taskId, 'agent', {
      tabId: params.tabId ?? null,
      reason: null
    });
  }

  recordAction(taskId: string | null | undefined, step: RecordedBrowserStep): void {
    const key = this.normalizeControlKey(taskId);
    const list = this.actionTraces.get(key) ?? [];
    list.push(step);
    if (list.length > 40) {
      list.splice(0, list.length - 40);
    }
    this.actionTraces.set(key, list);
  }

  getRecordedTrace(taskId?: string | null): RecordedBrowserStep[] {
    const key = this.normalizeControlKey(taskId);
    return [...(this.actionTraces.get(key) ?? [])];
  }

  getActivityState(taskId?: string | null): BrowserActivityState {
    const key = this.normalizeControlKey(taskId);
    const existing = this.activityStates.get(key);
    if (existing) return existing;
    return {
      taskId: key,
      tabId: null,
      status: 'idle',
      agentId: null,
      model: null,
      actionLabel: null,
      stepCount: 0,
      startedAt: null,
      updatedAt: new Date().toISOString(),
      subagentRunId: null
    };
  }

  listActivityStates(): BrowserActivityState[] {
    return Array.from(this.activityStates.values());
  }

  setActivityState(
    taskId: string | null | undefined,
    patch: {
      status?: BrowserActivityStatus;
      tabId?: string | null;
      agentId?: string | null;
      model?: string | null;
      actionLabel?: string | null;
      incrementStep?: boolean;
      stepCount?: number;
      startedAt?: string | null;
      subagentRunId?: string | null;
    }
  ): BrowserActivityState {
    const key = this.normalizeControlKey(taskId);
    const prev = this.activityStates.get(key);
    const now = new Date().toISOString();
    const nextStatus = patch.status ?? prev?.status ?? 'idle';
    const isBecomingActive = nextStatus !== 'idle' && (!prev || prev.status === 'idle');
    const next: BrowserActivityState = {
      taskId: key,
      tabId: patch.tabId !== undefined ? patch.tabId : (prev?.tabId ?? null),
      status: nextStatus,
      agentId: patch.agentId !== undefined ? patch.agentId : (prev?.agentId ?? null),
      model: patch.model !== undefined ? patch.model : (prev?.model ?? null),
      actionLabel:
        nextStatus === 'idle'
          ? null
          : patch.actionLabel !== undefined
            ? patch.actionLabel
            : (prev?.actionLabel ?? null),
      stepCount:
        patch.stepCount !== undefined
          ? patch.stepCount
          : nextStatus === 'idle'
            ? 0
            : (prev?.stepCount ?? 0) + (patch.incrementStep ? 1 : 0),
      startedAt:
        nextStatus === 'idle'
          ? null
          : patch.startedAt !== undefined
            ? patch.startedAt
            : isBecomingActive
              ? now
              : (prev?.startedAt ?? now),
      updatedAt: now,
      subagentRunId:
        nextStatus === 'idle'
          ? null
          : patch.subagentRunId !== undefined
            ? patch.subagentRunId
            : (prev?.subagentRunId ?? null)
    };
    this.activityStates.set(key, next);
    this.onActivityChanged?.(next);
    return next;
  }

  clearActivityState(taskId?: string | null): BrowserActivityState {
    return this.setActivityState(taskId, {
      status: 'idle',
      actionLabel: null,
      stepCount: 0,
      startedAt: null,
      subagentRunId: null
    });
  }

  recordTimelineEntry(
    taskId: string | null | undefined,
    input: {
      action: string;
      summary: string;
      url?: string | null;
      durationMs?: number;
      ok?: boolean;
      error?: string | null;
      screenshotPath?: string | null;
    }
  ): BrowserTimelineEntry {
    const key = this.normalizeControlKey(taskId);
    const list = this.timelines.get(key) ?? [];
    const lastStep = list.length > 0 ? list[list.length - 1]!.stepIndex : 0;
    const entry: BrowserTimelineEntry = {
      id: `btl_${Date.now().toString(36)}_${crypto.randomUUID().slice(0, 6)}`,
      stepIndex: lastStep + 1,
      taskId: key,
      action: input.action,
      summary: input.summary,
      url: input.url ?? null,
      durationMs: Math.max(0, Math.round(input.durationMs ?? 0)),
      ok: input.ok !== false,
      error: input.error ?? null,
      screenshotPath: input.screenshotPath ?? null,
      timestamp: new Date().toISOString()
    };
    list.push(entry);
    if (list.length > 60) {
      list.splice(0, list.length - 60);
    }
    this.timelines.set(key, list);
    this.onTimelineEntry?.(entry);
    return entry;
  }

  getTimeline(taskId?: string | null, limit = 60): BrowserTimelineEntry[] {
    const key = this.normalizeControlKey(taskId);
    const list = this.timelines.get(key) ?? [];
    return list.slice(-Math.max(1, Math.min(60, limit)));
  }

  clearTimeline(taskId?: string | null): void {
    const key = this.normalizeControlKey(taskId);
    this.timelines.delete(key);
  }

  isSessionOriginAllowed(taskId: string | null | undefined, origin: string): boolean {
    const key = this.normalizeControlKey(taskId);
    const set = this.sessionAllowedOrigins.get(key);
    return Boolean(set?.has(origin.toLowerCase()));
  }

  allowOriginForSession(taskId: string | null | undefined, origin: string): void {
    const key = this.normalizeControlKey(taskId);
    let set = this.sessionAllowedOrigins.get(key);
    if (!set) {
      set = new Set<string>();
      this.sessionAllowedOrigins.set(key, set);
    }
    set.add(origin.toLowerCase());
  }

  listPendingOriginApprovals(taskId?: string | null): BrowserOriginApprovalRequest[] {
    const filterKey = taskId ? this.normalizeControlKey(taskId) : null;
    const list: BrowserOriginApprovalRequest[] = [];
    for (const waiter of this.originApprovalWaiters.values()) {
      if (!filterKey || waiter.request.taskId === filterKey) {
        list.push(waiter.request);
      }
    }
    return list;
  }

  async requestOriginApproval(params: {
    taskId?: string | null;
    origin: string;
    url: string;
    reason?: string;
    timeoutMs?: number;
  }): Promise<{
    allowed: boolean;
    decision: BrowserOriginApprovalDecision | 'timeout';
    persistOrigin: boolean;
  }> {
    const key = this.normalizeControlKey(params.taskId);
    const normalizedOrigin = params.origin.toLowerCase();
    const request: BrowserOriginApprovalRequest = {
      requestId: `borg_${crypto.randomUUID().slice(0, 10)}`,
      taskId: key,
      origin: normalizedOrigin,
      url: params.url,
      reason:
        params.reason?.trim() || `Agent requested access to external site ${normalizedOrigin}`,
      createdAt: new Date().toISOString()
    };
    const timeoutMs = Math.max(5000, Math.min(300_000, params.timeoutMs ?? 120_000));
    this.onOriginApprovalRequested?.(request);

    return await new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.originApprovalWaiters.delete(request.requestId);
        resolve({ allowed: false, decision: 'timeout', persistOrigin: false });
      }, timeoutMs);
      this.originApprovalWaiters.set(request.requestId, {
        request,
        resolve,
        timer
      });
    });
  }

  resolveOriginApproval(
    requestId: string,
    decision: BrowserOriginApprovalDecision
  ): { resolved: boolean; request?: BrowserOriginApprovalRequest } {
    const waiter = this.originApprovalWaiters.get(requestId);
    if (!waiter) return { resolved: false };
    clearTimeout(waiter.timer);
    this.originApprovalWaiters.delete(requestId);

    const allowed = decision === 'allow_once' || decision === 'allow_always';
    if (allowed) {
      this.allowOriginForSession(waiter.request.taskId, waiter.request.origin);
    }
    waiter.resolve({
      allowed,
      decision,
      persistOrigin: decision === 'allow_always'
    });
    this.onOriginApprovalResolved?.({
      requestId,
      taskId: waiter.request.taskId,
      origin: waiter.request.origin,
      decision
    });
    return { resolved: true, request: waiter.request };
  }

  savePdf(params: { taskId?: string; base64: string; retentionHours?: number }): {
    filePath: string;
    bytes: number;
  } {
    const safeTask = (params.taskId || 'global').replace(/[^a-zA-Z0-9_-]/g, '_');
    const dir = path.join(this.capturesDir, safeTask);
    fs.mkdirSync(dir, { recursive: true });
    const fileName = `page_${Date.now()}_${crypto.randomUUID().slice(0, 6)}.pdf`;
    const filePath = path.join(dir, fileName);
    const buffer = Buffer.from(params.base64, 'base64');
    fs.writeFileSync(filePath, buffer);
    return { filePath, bytes: buffer.length };
  }

  getConsoleLogs(filter?: {
    taskId?: string;
    level?: string;
    limit?: number;
  }): BrowserConsoleEntry[] {
    let items = this.consoleLogs;
    if (filter?.taskId) {
      items = items.filter((e) => e.taskId === filter.taskId);
    }
    if (filter?.level) {
      items = items.filter((e) => e.level === filter.level);
    }
    const limit = Math.max(1, Math.min(200, filter?.limit ?? 50));
    return items.slice(-limit);
  }

  clearConsoleLogs(taskId?: string): void {
    if (!taskId) {
      this.consoleLogs = [];
      return;
    }
    this.consoleLogs = this.consoleLogs.filter((e) => e.taskId !== taskId);
  }

  private pickClient(role?: BrowserBridgeClientRole): WebSocket | null {
    const entries = Array.from(this.clients.entries()).reverse();
    if (role) {
      const hit = entries.find(([ws, r]) => ws.readyState === 1 && r === role);
      return hit ? hit[0] : null;
    }
    const renderer = entries.find(([ws, r]) => ws.readyState === 1 && r === 'renderer');
    if (renderer) return renderer[0];
    const desktopHost = entries.find(([ws, r]) => ws.readyState === 1 && r === 'desktop-host');
    return desktopHost ? desktopHost[0] : null;
  }

  private async dispatchToClient(
    client: WebSocket,
    action: BrowserCommandAction,
    params: Record<string, unknown>,
    timeoutMs: number
  ): Promise<Record<string, unknown>> {
    const requestId = `br_${crypto.randomUUID().slice(0, 12)}`;
    return await new Promise<Record<string, unknown>>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(requestId);
        reject(new Error(`Browser command "${action}" timed out after ${timeoutMs}ms`));
      }, timeoutMs);

      this.pending.set(requestId, { resolve, reject, timer });
      try {
        client.send(
          JSON.stringify({
            type: 'browser.command',
            requestId,
            action,
            params
          })
        );
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(requestId);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  async sendCommand(
    action: BrowserCommandAction,
    params: Record<string, unknown> = {},
    timeoutMs = 15000,
    options?: { preferHost?: boolean }
  ): Promise<Record<string, unknown>> {
    const primaryRole: BrowserBridgeClientRole | undefined = options?.preferHost
      ? 'desktop-host'
      : undefined;
    const activeClient = this.pickClient(primaryRole) ?? this.pickClient();
    if (!activeClient) {
      const err = new Error(
        'BROWSER_BRIDGE_OFFLINE: No Phasor desktop browser bridge is connected. Open the Phasor desktop app to use built-in browser control.'
      );
      err.name = 'BrowserBridgeOfflineError';
      throw err;
    }

    const chosenRole = this.clients.get(activeClient);
    try {
      return await this.dispatchToClient(activeClient, action, params, timeoutMs);
    } catch (err) {
      // Automatic fallback from foreground Renderer to Main DesktopBrowserHost when panel/webview is unmounted
      const msg = err instanceof Error ? err.message : String(err);
      const isRendererUnmounted =
        chosenRole === 'renderer' &&
        /not mounted|No active Phasor workspace renderer|WEBVIEW_NOT_MOUNTED/i.test(msg);
      if (isRendererUnmounted) {
        const hostClient = this.pickClient('desktop-host');
        if (hostClient) {
          return await this.dispatchToClient(hostClient, action, params, timeoutMs);
        }
      }
      throw err;
    }
  }

  saveScreenshot(params: { taskId?: string; base64: string; retentionHours?: number }): {
    filePath: string;
    bytes: number;
  } {
    const safeTask = (params.taskId || 'global').replace(/[^a-zA-Z0-9_-]/g, '_');
    const dir = path.join(this.capturesDir, safeTask);
    fs.mkdirSync(dir, { recursive: true });
    const fileName = `shot_${Date.now()}_${crypto.randomUUID().slice(0, 6)}.png`;
    const filePath = path.join(dir, fileName);
    const buffer = Buffer.from(params.base64, 'base64');
    fs.writeFileSync(filePath, buffer);
    const now = Date.now();
    if (now - this.lastPruneAt > 10 * 60 * 1000) {
      this.lastPruneAt = now;
      const retentionHours = params.retentionHours ?? 24;
      setTimeout(() => {
        this.pruneOldScreenshots(retentionHours);
      }, 0).unref?.();
    }
    return { filePath, bytes: buffer.length };
  }

  pruneOldScreenshots(retentionHours: number): void {
    const cutoff = Date.now() - Math.max(1, retentionHours) * 3600 * 1000;
    try {
      if (!fs.existsSync(this.capturesDir)) return;
      for (const sub of fs.readdirSync(this.capturesDir)) {
        const subDir = path.join(this.capturesDir, sub);
        if (!fs.statSync(subDir).isDirectory()) continue;
        for (const file of fs.readdirSync(subDir)) {
          const full = path.join(subDir, file);
          try {
            if (fs.statSync(full).mtimeMs < cutoff) {
              fs.unlinkSync(full);
            }
          } catch {
            // Ignore per-file cleanup errors
          }
        }
      }
    } catch {
      // Ignore cleanup errors
    }
  }

  dispose(): void {
    for (const [id, item] of this.pending.entries()) {
      clearTimeout(item.timer);
      item.reject(new Error('BrowserBridgeManager disposed'));
      this.pending.delete(id);
    }
    for (const waiters of this.handoffWaiters.values()) {
      for (const w of waiters) {
        clearTimeout(w.timer);
      }
    }
    this.handoffWaiters.clear();
    for (const waiter of this.originApprovalWaiters.values()) {
      clearTimeout(waiter.timer);
      waiter.resolve({ allowed: false, decision: 'deny', persistOrigin: false });
    }
    this.originApprovalWaiters.clear();
    for (const ws of this.clients.keys()) {
      try {
        ws.close();
      } catch {
        // Ignore
      }
    }
    this.clients.clear();
  }
}
