import crypto from 'node:crypto';
import { BrowserWindow } from 'electron';
import type { CompactSnapshotScope } from './browser-ax-compact';
import type { CdpSessionManager } from './browser-cdp';

interface ManagedBackgroundTab {
  tabId: string;
  taskId: string | null;
  profileId: string;
  partition: string;
  openerTabId: string | null;
  window: BrowserWindow;
  createdAt: string;
}

const ALLOWED_PARTITION_RE = /^persist:phasor-[a-z0-9_-]{1,48}$/i;

export function sanitizeBrowserPartition(raw: unknown): string {
  if (typeof raw === 'string' && ALLOWED_PARTITION_RE.test(raw.trim())) {
    return raw.trim();
  }
  return 'persist:phasor-default';
}

function assertSafeUrl(rawUrl: string, daemonOrigin: string | null): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) throw new Error('Missing navigation URL');
  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Blocked unsupported URL protocol "${parsed.protocol}".`);
  }
  if (daemonOrigin && parsed.origin === daemonOrigin && parsed.pathname.startsWith('/api/')) {
    throw new Error('Blocked navigation to internal Phasor daemon API endpoint.');
  }
  return parsed.toString();
}

export class DesktopBrowserHost {
  private ws: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;
  private tabs = new Map<string, ManagedBackgroundTab>();
  private taskDefaultTab = new Map<string, string>();
  private daemonUrl = '';
  private daemonOrigin: string | null = null;

  constructor(private readonly cdp: CdpSessionManager) {}

  start(daemonUrl: string): void {
    this.daemonUrl = daemonUrl.replace(/\/+$/, '');
    try {
      this.daemonOrigin = new URL(this.daemonUrl).origin;
    } catch {
      this.daemonOrigin = null;
    }
    this.connect();
  }

  private buildWsUrl(): string {
    const base = this.daemonUrl.replace(/^http/i, 'ws');
    return `${base}/ws/browser-bridge?role=desktop-host`;
  }

  private connect(): void {
    if (this.disposed || typeof globalThis.WebSocket !== 'function') return;
    try {
      const ws = new globalThis.WebSocket(this.buildWsUrl());
      this.ws = ws;

      ws.onmessage = (evt) => {
        void (async () => {
          try {
            const msg = JSON.parse(String(evt.data)) as {
              type?: string;
              requestId?: string;
              action?: string;
              params?: Record<string, unknown>;
            };
            if (msg.type !== 'browser.command' || !msg.requestId || !msg.action) return;
            try {
              const result = await this.handleCommand(msg.action, msg.params ?? {});
              if (ws.readyState === 1) {
                ws.send(
                  JSON.stringify({
                    type: 'browser.response',
                    requestId: msg.requestId,
                    ok: true,
                    result
                  })
                );
              }
            } catch (err) {
              if (ws.readyState === 1) {
                ws.send(
                  JSON.stringify({
                    type: 'browser.response',
                    requestId: msg.requestId,
                    ok: false,
                    error: err instanceof Error ? err.message : String(err)
                  })
                );
              }
            }
          } catch {
            // Ignore malformed bridge frames
          }
        })();
      };

      ws.onclose = () => {
        if (this.ws === ws) this.ws = null;
        if (!this.disposed) {
          this.reconnectTimer = setTimeout(() => this.connect(), 3000);
          this.reconnectTimer.unref?.();
        }
      };

      ws.onerror = () => {
        try {
          ws.close();
        } catch {
          // Ignore close error
        }
      };
    } catch {
      if (!this.disposed) {
        this.reconnectTimer = setTimeout(() => this.connect(), 3500);
        this.reconnectTimer.unref?.();
      }
    }
  }

  private createTab(opts: {
    taskId: string | null;
    profileId?: string;
    partition?: string;
    openerTabId?: string | null;
  }): ManagedBackgroundTab {
    const tabId = `bg_${Date.now().toString(36)}_${crypto.randomUUID().slice(0, 5)}`;
    const partition = sanitizeBrowserPartition(opts.partition);
    const profileId = opts.profileId?.trim() || 'default';
    this.cdp.hookDownloadPartition(partition);

    const win = new BrowserWindow({
      show: false,
      width: 1280,
      height: 800,
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        partition
      }
    });

    win.webContents.setWindowOpenHandler(({ url }) => {
      try {
        const safe = assertSafeUrl(url, this.daemonOrigin);
        const popup = this.createTab({
          taskId: opts.taskId,
          profileId,
          partition,
          openerTabId: tabId
        });
        void popup.window.loadURL(safe).catch(() => {});
      } catch {
        // Ignore unsafe popup URLs
      }
      return { action: 'deny' };
    });

    win.on('closed', () => {
      this.tabs.delete(tabId);
      if (opts.taskId && this.taskDefaultTab.get(opts.taskId) === tabId) {
        this.taskDefaultTab.delete(opts.taskId);
      }
    });

    const entry: ManagedBackgroundTab = {
      tabId,
      taskId: opts.taskId,
      profileId,
      partition,
      openerTabId: opts.openerTabId ?? null,
      window: win,
      createdAt: new Date().toISOString()
    };
    this.tabs.set(tabId, entry);
    if (opts.taskId && !this.taskDefaultTab.has(opts.taskId)) {
      this.taskDefaultTab.set(opts.taskId, tabId);
    }
    return entry;
  }

  private resolveTab(
    params: Record<string, unknown>,
    createIfMissing = false
  ): ManagedBackgroundTab {
    const explicitTabId = typeof params.tabId === 'string' ? params.tabId.trim() : '';
    const taskId =
      typeof params.taskId === 'string' && params.taskId.trim() ? params.taskId.trim() : null;

    if (explicitTabId) {
      const found = this.tabs.get(explicitTabId);
      if (found && !found.window.isDestroyed()) return found;
      throw new Error(`TAB_NOT_FOUND: Background tab "${explicitTabId}" does not exist.`);
    }

    if (taskId) {
      const boundId = this.taskDefaultTab.get(taskId);
      if (boundId) {
        const found = this.tabs.get(boundId);
        if (found && !found.window.isDestroyed()) return found;
      }
    }

    // Fallback to any alive tab if taskId omitted
    if (!taskId) {
      for (const tab of this.tabs.values()) {
        if (!tab.window.isDestroyed()) return tab;
      }
    }

    if (createIfMissing) {
      return this.createTab({
        taskId,
        profileId: typeof params.profileId === 'string' ? params.profileId : 'default',
        partition: typeof params.partition === 'string' ? params.partition : undefined
      });
    }

    throw new Error('NO_ACTIVE_BACKGROUND_TAB: Call navigate or new_tab first.');
  }

  private listTabsSummary(taskId?: string | null) {
    const items = Array.from(this.tabs.values())
      .filter((t) => !t.window.isDestroyed() && (!taskId || t.taskId === taskId))
      .map((t) => ({
        tabId: t.tabId,
        taskId: t.taskId,
        owner: 'agent' as const,
        profileId: t.profileId,
        url: t.window.webContents.getURL(),
        title: t.window.webContents.getTitle(),
        active: t.taskId ? this.taskDefaultTab.get(t.taskId) === t.tabId : true,
        loading: t.window.webContents.isLoading(),
        openerTabId: t.openerTabId
      }));
    return items;
  }

  async handleCommand(
    action: string,
    params: Record<string, unknown>
  ): Promise<Record<string, unknown>> {
    const taskId =
      typeof params.taskId === 'string' && params.taskId.trim() ? params.taskId.trim() : null;

    if (action === 'list_tabs') {
      const tabs = this.listTabsSummary(params.allTasks ? null : taskId);
      return { ok: true, host: 'desktop-main', tabs };
    }

    if (action === 'new_tab') {
      const tab = this.createTab({
        taskId,
        profileId: typeof params.profileId === 'string' ? params.profileId : 'default',
        partition: typeof params.partition === 'string' ? params.partition : undefined
      });
      if (taskId) this.taskDefaultTab.set(taskId, tab.tabId);
      if (typeof params.url === 'string' && params.url.trim()) {
        const safeUrl = assertSafeUrl(params.url, this.daemonOrigin);
        await tab.window.loadURL(safeUrl);
      }
      return {
        ok: true,
        host: 'desktop-main',
        tabId: tab.tabId,
        url: tab.window.webContents.getURL(),
        title: tab.window.webContents.getTitle(),
        tabs: this.listTabsSummary(taskId)
      };
    }

    if (action === 'close_tab') {
      const tab = this.resolveTab(params, false);
      const id = tab.tabId;
      if (!tab.window.isDestroyed()) tab.window.destroy();
      this.tabs.delete(id);
      return { ok: true, closedTabId: id, tabs: this.listTabsSummary(taskId) };
    }

    if (action === 'focus_tab') {
      const tab = this.resolveTab(params, false);
      if (taskId) this.taskDefaultTab.set(taskId, tab.tabId);
      return { ok: true, tabId: tab.tabId, tabs: this.listTabsSummary(taskId) };
    }

    if (action === 'batch') {
      const rawActions = Array.isArray(params.actions) ? params.actions : [];
      const stopOnError = params.stopOnError !== false;
      const results: Array<{
        index: number;
        action: string;
        ok: boolean;
        result?: Record<string, unknown>;
        error?: string;
      }> = [];
      for (let i = 0; i < rawActions.length; i += 1) {
        const step = rawActions[i] as Record<string, unknown> | undefined;
        if (!step || typeof step !== 'object') continue;
        const stepAction = String(step.action ?? '').trim();
        const { action: _ignored, ...stepParams } = step;
        try {
          const stepRes = await this.handleCommand(stepAction, {
            ...(taskId ? { taskId } : {}),
            ...(typeof params.tabId === 'string' ? { tabId: params.tabId } : {}),
            ...stepParams
          });
          results.push({ index: i, action: stepAction, ok: true, result: stepRes });
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : String(err);
          results.push({ index: i, action: stepAction, ok: false, error: errMsg });
          if (stopOnError) {
            return {
              ok: false,
              host: 'desktop-main',
              executedCount: results.length,
              results,
              error: errMsg
            };
          }
        }
      }
      let finalSnapshot: Record<string, unknown> | undefined;
      if (params.includeFinalSnapshot === true) {
        try {
          finalSnapshot = await this.handleCommand('snapshot', {
            ...(taskId ? { taskId } : {}),
            ...(typeof params.tabId === 'string' ? { tabId: params.tabId } : {}),
            ...(typeof params.scope === 'string' ? { scope: params.scope } : {}),
            ...(typeof params.maxElements === 'number' ? { maxElements: params.maxElements } : {})
          });
        } catch {
          // Non-fatal
        }
      }
      return {
        ok: results.every((r) => r.ok),
        host: 'desktop-main',
        executedCount: results.length,
        results,
        ...(finalSnapshot ? { finalSnapshot } : {})
      };
    }

    if (action === 'navigate') {
      const safeUrl = assertSafeUrl(String(params.url ?? ''), this.daemonOrigin);
      const tab = params.newTab
        ? this.createTab({
            taskId,
            profileId: typeof params.profileId === 'string' ? params.profileId : 'default',
            partition: typeof params.partition === 'string' ? params.partition : undefined
          })
        : this.resolveTab(params, true);
      if (taskId) this.taskDefaultTab.set(taskId, tab.tabId);
      await tab.window.loadURL(safeUrl);
      return {
        ok: true,
        host: 'desktop-main',
        tabId: tab.tabId,
        url: tab.window.webContents.getURL(),
        title: tab.window.webContents.getTitle(),
        status: 'navigated',
        tabs: this.listTabsSummary(taskId)
      };
    }

    const tab = this.resolveTab(params, false);
    const wc = tab.window.webContents;
    const wcId = wc.id;

    if (action === 'reload') {
      wc.reload();
      return { ok: true, tabId: tab.tabId, url: wc.getURL() };
    }
    if (action === 'back') {
      if (wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
      return { ok: true, tabId: tab.tabId, url: wc.getURL() };
    }
    if (action === 'forward') {
      if (wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward();
      return { ok: true, tabId: tab.tabId, url: wc.getURL() };
    }
    if (action === 'screenshot') {
      const wantsEnhanced =
        params.mode === 'full_page' || params.mode === 'element' || params.annotate === true;
      if (wantsEnhanced) {
        const cdpShot = await this.cdp.executeAction(wcId, 'screenshot', params);
        if (!cdpShot.fallbackRequired) {
          return { ...cdpShot, tabId: tab.tabId, host: 'desktop-main' };
        }
      }
      const img = await wc.capturePage();
      const size = img.getSize();
      return {
        base64: img.toPNG().toString('base64'),
        width: size.width,
        height: size.height,
        mode: 'viewport',
        url: wc.getURL(),
        tabId: tab.tabId
      };
    }
    if (action === 'snapshot') {
      const scope: CompactSnapshotScope =
        params.scope === 'full_page' || params.scope === 'subtree' ? params.scope : 'viewport';
      const snap = await this.cdp.captureSnapshot(wcId, {
        scope,
        rootRef: typeof params.root === 'string' ? params.root : undefined,
        maxElements: typeof params.maxElements === 'number' ? params.maxElements : 160,
        tabId: tab.tabId
      });
      return { ...snap, tabId: tab.tabId, tabs: this.listTabsSummary(taskId) };
    }
    if (action === 'eval') {
      const expression = String(params.expression ?? '');
      if (!expression.trim()) throw new Error('expression is required');
      const value = await wc.executeJavaScript(expression, true);
      return { value: value ?? null, tabId: tab.tabId };
    }
    if (action === 'scroll') {
      const deltaY = typeof params.deltaY === 'number' ? params.deltaY : 400;
      const deltaX = typeof params.deltaX === 'number' ? params.deltaX : 0;
      const scrollY = await wc.executeJavaScript(
        `(() => { window.scrollBy(${deltaX}, ${deltaY}); return window.scrollY; })()`,
        true
      );
      return { ok: true, scrollY, tabId: tab.tabId };
    }

    const cdpRes = await this.cdp.executeAction(wcId, action, params);
    if (cdpRes.fallbackRequired) {
      throw new Error(String(cdpRes.reason || `Unsupported background action "${action}"`));
    }
    return { ...cdpRes, tabId: tab.tabId, host: 'desktop-main' };
  }

  dispose(): void {
    this.disposed = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    try {
      this.ws?.close();
    } catch {
      // Ignore
    }
    this.ws = null;
    for (const tab of this.tabs.values()) {
      try {
        if (!tab.window.isDestroyed()) tab.window.destroy();
      } catch {
        // Ignore
      }
    }
    this.tabs.clear();
    this.taskDefaultTab.clear();
  }
}
