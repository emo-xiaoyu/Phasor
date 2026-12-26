import type { BrowserSnapshotScope, BrowserTabSummary } from '@phasor/protocol';
import { getBrowserBridgeWsUrl } from '../api';
import { buildElementInspectScript } from './browserElementPicker';
import { type BrowserCursorRect, emitBrowserCursorSignal } from './multiCursorBus';

export interface ElectronWebviewElement extends HTMLElement {
  getWebContentsId?: () => number;
  getURL?: () => string;
  getTitle?: () => string;
  isLoading?: () => boolean;
  reload?: () => void;
  goBack?: () => void;
  goForward?: () => void;
  loadURL?: (url: string) => Promise<void> | void;
  executeJavaScript?: <T = unknown>(code: string, userGesture?: boolean) => Promise<T>;
}

export interface BrowserBridgeHandlers {
  getWebview: (target?: {
    taskId?: string;
    tabId?: string;
  }) => { tabId: string; webview: ElectronWebviewElement | null } | null;
  getTaskId: () => string | null;
  listTabs: (taskId?: string | null) => BrowserTabSummary[];
  newTab: (opts: {
    url?: string;
    taskId?: string | null;
    profileId?: string;
    partition?: string;
    focus?: boolean;
  }) => string;
  closeTab: (tabId: string) => boolean;
  focusTab: (
    target: { taskId?: string; tabId?: string },
    autoOpenInspector?: boolean
  ) => string | null;
  onNavigate: (
    url: string,
    autoOpenInspector: boolean,
    options?: {
      taskId?: string;
      tabId?: string;
      newTab?: boolean;
      profileId?: string;
      partition?: string;
      backgroundTaskTabs?: boolean;
    }
  ) => string;
}

let activeHandlers: BrowserBridgeHandlers | null = null;
let openBrowserPanelCallback: ((url: string, autoOpenInspector: boolean) => void) | null = null;
let pendingNavigateUrl: string | null = null;
const domReadyWebviews = new WeakSet<ElectronWebviewElement>();
let bridgeWs: WebSocket | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let started = false;

export function registerBrowserBridgeHandlers(handlers: BrowserBridgeHandlers | null): void {
  activeHandlers = handlers;
}

export function registerBrowserPanelOpener(
  opener: ((url: string, autoOpenInspector: boolean) => void) | null
): void {
  openBrowserPanelCallback = opener;
}

export function getPendingBrowserUrl(): string | null {
  return pendingNavigateUrl;
}

export function clearPendingBrowserUrl(): void {
  pendingNavigateUrl = null;
}

export function markWebviewDomReady(wv: ElectronWebviewElement | null): void {
  if (wv) {
    domReadyWebviews.add(wv);
  }
}

export function emitBrowserConsoleEntry(entry: {
  taskId: string;
  level: 'log' | 'warn' | 'error' | 'info';
  message: string;
  source?: string;
  line?: number;
}): void {
  if (bridgeWs && bridgeWs.readyState === WebSocket.OPEN) {
    bridgeWs.send(
      JSON.stringify({
        type: 'browser.console',
        entry: {
          ...entry,
          timestamp: new Date().toISOString()
        }
      })
    );
  }
}

function buildSnapshotScript(maxElements: number, viewportOnly: boolean): string {
  return `(() => {
    const MAX = ${Math.max(10, Math.min(300, maxElements))};
    const VIEWPORT_ONLY = ${viewportOnly};
    const vpW = window.innerWidth || 1280;
    const vpH = window.innerHeight || 800;
    document.querySelectorAll('[data-phasor-ref]').forEach((el) => el.removeAttribute('data-phasor-ref'));
    const selector = 'a,button,input,textarea,select,[role="button"],[role="link"],[role="textbox"],[role="combobox"],[role="listbox"],[role="option"],[role="tab"],[role="checkbox"],[role="switch"],[role="slider"],[role="menuitem"],[contenteditable="true"],[draggable="true"],h1,h2,h3,iframe';
    const nodes = Array.from(document.querySelectorAll(selector));
    const lines = [];
    let count = 0;
    for (const el of nodes) {
      if (count >= MAX) break;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      if (VIEWPORT_ONLY && (rect.bottom < 0 || rect.top > vpH || rect.right < 0 || rect.left > vpW)) continue;
      const style = window.getComputedStyle(el);
      if (style.visibility === 'hidden' || style.display === 'none' || style.opacity === '0') continue;
      count += 1;
      const ref = 'e' + count;
      el.setAttribute('data-phasor-ref', ref);
      const tag = el.tagName.toLowerCase();
      const role = el.getAttribute('role') || tag;
      const rawText = (el.innerText || el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.getAttribute('title') || '').replace(/\\s+/g, ' ').trim().slice(0, 80);
      const val = ('value' in el && typeof el.value === 'string' && el.type !== 'password') ? el.value.slice(0, 60) : '';
      const flags = [];
      if (val) flags.push('value=' + JSON.stringify(val));
      if (tag === 'select' && el.options) {
        const opts = Array.from(el.options).slice(0, 8).map((o) => (o.selected ? '*' : '') + (o.textContent || o.value || '').trim()).join('|');
        if (opts) flags.push('options=[' + opts + ']');
      }
      if (el.draggable || el.getAttribute('draggable') === 'true') flags.push('draggable');
      if (el.disabled || el.getAttribute('aria-disabled') === 'true') flags.push('disabled');
      if (el.checked || el.getAttribute('aria-checked') === 'true') flags.push('checked');
      if (el.getAttribute('aria-expanded') === 'true') flags.push('expanded');
      const extra = flags.length > 0 ? ' ' + flags.join(' ') : '';
      lines.push('[' + ref + '] ' + role + (rawText ? ' ' + JSON.stringify(rawText) : '') + extra + ' (x=' + Math.round(rect.left + rect.width / 2) + ', y=' + Math.round(rect.top + rect.height / 2) + ', ' + Math.round(rect.width) + 'x' + Math.round(rect.height) + ')');
    }
    return {
      url: location.href,
      title: document.title,
      scope: VIEWPORT_ONLY ? 'viewport' : 'full_page',
      engine: 'dom-fallback',
      elementCount: count,
      treeText: 'URL: ' + location.href + '\\nTitle: ' + document.title + '\\n' + lines.join('\\n')
    };
  })()`;
}

function isWebviewDomReady(wv: ElectronWebviewElement): boolean {
  if (domReadyWebviews.has(wv)) return true;
  if (typeof wv.getWebContentsId === 'function') {
    try {
      const id = wv.getWebContentsId();
      if (typeof id === 'number' && id > 0) {
        domReadyWebviews.add(wv);
        return true;
      }
    } catch {
      return false;
    }
  }
  return false;
}

function safeGetUrl(wv: ElectronWebviewElement, fallback = ''): string {
  try {
    return wv.getURL?.() || fallback;
  } catch {
    return fallback;
  }
}

function safeGetTitle(wv: ElectronWebviewElement): string {
  try {
    return wv.getTitle?.() || '';
  } catch {
    return '';
  }
}

function safeGetWebContentsId(wv: ElectronWebviewElement): number | null {
  try {
    const id = wv.getWebContentsId?.();
    return typeof id === 'number' && id > 0 ? id : null;
  } catch {
    return null;
  }
}

async function waitForWebviewMounted(
  target?: { taskId?: string; tabId?: string },
  timeoutMs = 5000
): Promise<{ tabId: string; webview: ElectronWebviewElement }> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const resolved = activeHandlers?.getWebview(target) ?? null;
    if (resolved?.webview && typeof resolved.webview.executeJavaScript === 'function') {
      return { tabId: resolved.tabId, webview: resolved.webview };
    }
    await new Promise((r) => setTimeout(r, 80));
  }
  throw new Error(
    'WEBVIEW_NOT_MOUNTED: Built-in browser webview is not mounted yet. Open the Inspector Browser tab first.'
  );
}

async function waitForWebviewDomReady(wv: ElectronWebviewElement, timeoutMs = 8000): Promise<void> {
  if (isWebviewDomReady(wv)) return;
  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      wv.removeEventListener('dom-ready', onReady);
      wv.removeEventListener('did-fail-load', onDone);
      resolve();
    };
    const onReady = () => {
      domReadyWebviews.add(wv);
      finish();
    };
    const onDone = () => {
      finish();
    };
    const timer = setTimeout(finish, timeoutMs);
    wv.addEventListener('dom-ready', onReady, { once: true });
    wv.addEventListener('did-fail-load', onDone, { once: true });
  });
}

async function waitForWebviewLoadSettle(
  wv: ElectronWebviewElement,
  timeoutMs = 4500
): Promise<void> {
  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      wv.removeEventListener('dom-ready', onSettle);
      wv.removeEventListener('did-stop-loading', onSettle);
      wv.removeEventListener('did-fail-load', onSettle);
      resolve();
    };
    const onSettle = () => {
      if (isWebviewDomReady(wv)) {
        domReadyWebviews.add(wv);
      }
      finish();
    };
    const timer = setTimeout(finish, timeoutMs);
    wv.addEventListener('dom-ready', onSettle, { once: true });
    wv.addEventListener('did-stop-loading', onSettle, { once: true });
    wv.addEventListener('did-fail-load', onSettle, { once: true });
  });
}

async function waitForWebviewReady(
  target?: { taskId?: string; tabId?: string },
  timeoutMs = 5000
): Promise<{ tabId: string; webview: ElectronWebviewElement }> {
  const mounted = await waitForWebviewMounted(target, timeoutMs);
  await waitForWebviewDomReady(mounted.webview, timeoutMs);
  return mounted;
}

function normalizeUrlForCompare(raw: string): string {
  try {
    const u = new URL(raw);
    return u.toString().replace(/\/$/, '');
  } catch {
    return raw.trim().replace(/\/$/, '');
  }
}

function assertSafeBrowserNavigationUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error('Missing navigation URL');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid navigation URL: "${trimmed}"`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(
      `Blocked unsupported URL protocol "${parsed.protocol}". Only http:// and https:// are allowed.`
    );
  }
  if (
    typeof window !== 'undefined' &&
    window.location?.origin &&
    parsed.origin === window.location.origin &&
    parsed.pathname.startsWith('/api/')
  ) {
    throw new Error('Blocked navigation to internal Phasor daemon API endpoint.');
  }
  return parsed.toString();
}

function normalizeRefInput(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().replace(/^@/, '') : '';
}

async function tryCdpAction(
  wv: ElectronWebviewElement,
  action: string,
  params: Record<string, unknown>
): Promise<{ handled: true; result: Record<string, unknown> } | { handled: false }> {
  const wcId = safeGetWebContentsId(wv);
  if (wcId === null || !window.phasorDesktop?.cdpAction) {
    return { handled: false };
  }
  const res = await window.phasorDesktop.cdpAction({
    webContentsId: wcId,
    action,
    params
  });
  if (res?.fallbackRequired) {
    return { handled: false };
  }
  if (res?.ok === false && typeof res.error === 'string') {
    throw new Error(res.error);
  }
  return { handled: true, result: res };
}

function attachTabSummary(
  res: Record<string, unknown>,
  tabId: string | null,
  taskId?: string
): Record<string, unknown> {
  const tabs = activeHandlers?.listTabs(taskId ?? null);
  return {
    ...res,
    ...(tabId ? { tabId } : {}),
    ...(tabs ? { tabs } : {})
  };
}

async function handleCommand(
  action: string,
  params: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const taskId =
    typeof params.taskId === 'string' && params.taskId.trim() ? params.taskId.trim() : undefined;
  const tabIdParam =
    typeof params.tabId === 'string' && params.tabId.trim() ? params.tabId.trim() : undefined;

  if (action === 'batch') {
    const rawActions = Array.isArray(params.actions) ? params.actions : [];
    const stopOnError = params.stopOnError !== false;
    let currentTabId = tabIdParam;
    const results: Array<{
      index: number;
      action: string;
      ok: boolean;
      result?: Record<string, unknown>;
      error?: string;
    }> = [];

    for (let i = 0; i < rawActions.length; i += 1) {
      const item = rawActions[i];
      if (!item || typeof item !== 'object') continue;
      const stepObj = item as Record<string, unknown>;
      const stepAction = String(stepObj.action ?? '').trim();
      const { action: _ignored, ...stepParams } = stepObj;
      try {
        const stepRes = await handleCommand(stepAction, {
          ...(taskId ? { taskId } : {}),
          ...(currentTabId ? { tabId: currentTabId } : {}),
          ...(typeof params.profileId === 'string' ? { profileId: params.profileId } : {}),
          ...(typeof params.partition === 'string' ? { partition: params.partition } : {}),
          autoOpenInspector: params.autoOpenInspector,
          backgroundTaskTabs: params.backgroundTaskTabs,
          ...stepParams
        });
        if (typeof stepRes.tabId === 'string' && stepRes.tabId) {
          currentTabId = stepRes.tabId;
        }
        results.push({ index: i, action: stepAction, ok: true, result: stepRes });
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        results.push({ index: i, action: stepAction, ok: false, error: errMsg });
        if (stopOnError) {
          return attachTabSummary(
            { ok: false, executedCount: results.length, results, error: errMsg },
            currentTabId ?? null,
            taskId
          );
        }
      }
    }

    let finalSnapshot: Record<string, unknown> | undefined;
    if (params.includeFinalSnapshot === true) {
      try {
        finalSnapshot = await handleCommand('snapshot', {
          ...(taskId ? { taskId } : {}),
          ...(currentTabId ? { tabId: currentTabId } : {}),
          ...(typeof params.scope === 'string' ? { scope: params.scope } : {}),
          ...(typeof params.maxElements === 'number' ? { maxElements: params.maxElements } : {})
        });
      } catch {
        // Non-fatal follow-up snapshot error
      }
    }

    return attachTabSummary(
      {
        ok: results.every((r) => r.ok),
        executedCount: results.length,
        results,
        ...(finalSnapshot ? { finalSnapshot } : {})
      },
      currentTabId ?? null,
      taskId
    );
  }

  if (action === 'list_tabs') {
    if (!activeHandlers) {
      throw new Error('WEBVIEW_NOT_MOUNTED: Browser panel is not currently mounted.');
    }
    const tabs = activeHandlers.listTabs(params.allTasks ? null : (taskId ?? null));
    return { ok: true, tabs };
  }

  if (action === 'new_tab') {
    if (!activeHandlers && openBrowserPanelCallback) {
      openBrowserPanelCallback(
        typeof params.url === 'string' ? params.url : '',
        params.autoOpenInspector !== false
      );
      await waitForWebviewMounted(undefined, 3000).catch(() => {});
    }
    if (!activeHandlers) {
      throw new Error('WEBVIEW_NOT_MOUNTED: Browser panel is not currently mounted.');
    }
    const url =
      typeof params.url === 'string' && params.url.trim()
        ? assertSafeBrowserNavigationUrl(params.url)
        : '';
    const createdTabId = activeHandlers.newTab({
      url,
      taskId: taskId ?? null,
      profileId: typeof params.profileId === 'string' ? params.profileId : undefined,
      partition: typeof params.partition === 'string' ? params.partition : undefined,
      focus: params.backgroundTaskTabs === false || params.focus === true
    });
    if (url && window.phasorDesktop?.isElectron) {
      const mounted = await waitForWebviewMounted({ tabId: createdTabId }, 5000);
      await waitForWebviewDomReady(mounted.webview, 8000);
      await waitForWebviewLoadSettle(mounted.webview, 3000);
      return attachTabSummary(
        {
          ok: true,
          url: safeGetUrl(mounted.webview, url),
          title: safeGetTitle(mounted.webview)
        },
        createdTabId,
        taskId
      );
    }
    return attachTabSummary({ ok: true, url }, createdTabId, taskId);
  }

  if (action === 'close_tab') {
    if (!activeHandlers) {
      throw new Error('WEBVIEW_NOT_MOUNTED: Browser panel is not currently mounted.');
    }
    const targetId = tabIdParam ?? activeHandlers.getWebview({ taskId })?.tabId ?? '';
    if (!targetId) throw new Error('No tab found to close.');
    const closed = activeHandlers.closeTab(targetId);
    return attachTabSummary({ ok: closed, closedTabId: targetId }, null, taskId);
  }

  if (action === 'focus_tab') {
    if (!activeHandlers && openBrowserPanelCallback) {
      openBrowserPanelCallback('', true);
    }
    if (!activeHandlers) {
      throw new Error('WEBVIEW_NOT_MOUNTED: Browser panel is not currently mounted.');
    }
    const focused = activeHandlers.focusTab(
      { taskId, tabId: tabIdParam },
      params.autoOpenInspector !== false
    );
    return attachTabSummary({ ok: Boolean(focused), focusedTabId: focused }, focused, taskId);
  }

  if (action === 'navigate') {
    const url = assertSafeBrowserNavigationUrl(String(params.url ?? ''));
    const autoOpen = params.autoOpenInspector !== false;
    const backgroundTaskTabs = params.backgroundTaskTabs !== false;
    const newTab = Boolean(params.newTab);
    pendingNavigateUrl = url;
    let targetTabId: string | undefined = tabIdParam;
    if (activeHandlers) {
      targetTabId = activeHandlers.onNavigate(url, autoOpen, {
        taskId,
        tabId: tabIdParam,
        newTab,
        profileId: typeof params.profileId === 'string' ? params.profileId : undefined,
        partition: typeof params.partition === 'string' ? params.partition : undefined,
        backgroundTaskTabs
      });
    } else if (openBrowserPanelCallback && autoOpen) {
      openBrowserPanelCallback(url, autoOpen);
    } else {
      throw new Error(
        'WEBVIEW_NOT_MOUNTED: Built-in browser panel is not open and autoOpenInspector is disabled.'
      );
    }

    if (!window.phasorDesktop?.isElectron) {
      await new Promise((r) => setTimeout(r, 150));
      return attachTabSummary(
        {
          url,
          title: '',
          status: 'navigated',
          mode: 'iframe'
        },
        targetTabId ?? null,
        taskId
      );
    }

    const mounted = await waitForWebviewMounted({ taskId, tabId: targetTabId }, 5000);
    const wv = mounted.webview;
    targetTabId = mounted.tabId;
    if (!domReadyWebviews.has(wv)) {
      await new Promise((r) => setTimeout(r, 20));
      await waitForWebviewDomReady(wv, 8000);
    }

    const currentUrl = safeGetUrl(wv);
    const srcAttr = wv.getAttribute('src') || '';
    const alreadyMatchesTarget = normalizeUrlForCompare(currentUrl) === normalizeUrlForCompare(url);
    const alreadyLoadingTarget =
      Boolean(wv.isLoading?.()) && normalizeUrlForCompare(srcAttr) === normalizeUrlForCompare(url);

    if (alreadyLoadingTarget) {
      await waitForWebviewLoadSettle(wv, 2500);
    } else if (!alreadyMatchesTarget && typeof wv.loadURL === 'function') {
      const settlePromise = waitForWebviewLoadSettle(wv, 3500);
      try {
        await wv.loadURL(url);
      } catch {
        // loadURL may reject with ERR_ABORTED on immediate redirect; continue waiting
      }
      await settlePromise;
    }

    return attachTabSummary(
      {
        url: safeGetUrl(wv, url),
        title: safeGetTitle(wv),
        status: 'navigated'
      },
      targetTabId,
      taskId
    );
  }

  if (!activeHandlers) {
    if (openBrowserPanelCallback && params.autoOpenInspector !== false) {
      openBrowserPanelCallback('', true);
    } else {
      throw new Error('WEBVIEW_NOT_MOUNTED: Built-in browser panel is not mounted.');
    }
  }

  const mounted = await waitForWebviewReady({ taskId, tabId: tabIdParam }, 5000);
  const wv = mounted.webview;
  const resolvedTabId = mounted.tabId;
  const signalTaskId = taskId ?? activeHandlers?.getTaskId() ?? null;

  if (action === 'reload') {
    wv.reload?.();
    return attachTabSummary({ ok: true, url: safeGetUrl(wv) }, resolvedTabId, taskId);
  }

  if (action === 'back') {
    wv.goBack?.();
    return attachTabSummary({ ok: true, url: safeGetUrl(wv) }, resolvedTabId, taskId);
  }

  if (action === 'forward') {
    wv.goForward?.();
    return attachTabSummary({ ok: true, url: safeGetUrl(wv) }, resolvedTabId, taskId);
  }

  if (action === 'snapshot') {
    const scope: BrowserSnapshotScope =
      params.scope === 'full_page' || params.scope === 'subtree' ? params.scope : 'viewport';
    const maxElements = typeof params.maxElements === 'number' ? params.maxElements : 140;
    const rootRef = normalizeRefInput(params.root);

    const wcId = safeGetWebContentsId(wv);
    if (wcId !== null && window.phasorDesktop?.cdpSnapshot) {
      const cdpRes = await window.phasorDesktop.cdpSnapshot({
        webContentsId: wcId,
        scope,
        ...(rootRef ? { rootRef } : {}),
        maxElements,
        tabId: resolvedTabId
      });
      if (!cdpRes?.fallbackRequired) {
        return attachTabSummary(cdpRes, resolvedTabId, taskId);
      }
    }

    const res = await wv.executeJavaScript!<Record<string, unknown>>(
      buildSnapshotScript(maxElements, scope === 'viewport')
    );
    return attachTabSummary(res ?? {}, resolvedTabId, taskId);
  }

  if (action === 'screenshot') {
    const wantsEnhanced =
      params.mode === 'full_page' || params.mode === 'element' || params.annotate === true;
    if (wantsEnhanced) {
      const cdp = await tryCdpAction(wv, 'screenshot', params);
      if (cdp.handled) {
        return attachTabSummary(cdp.result, resolvedTabId, taskId);
      }
    }
    const wcId = safeGetWebContentsId(wv);
    if (wcId !== null && window.phasorDesktop?.captureWebview) {
      const captured = await window.phasorDesktop.captureWebview(wcId);
      if (captured) {
        return attachTabSummary(
          {
            ...captured,
            mode: 'viewport',
            url: safeGetUrl(wv)
          },
          resolvedTabId,
          taskId
        );
      }
    }
    throw new Error('Screenshot capture is only available inside the Phasor Electron desktop app.');
  }

  if (
    action === 'get_state' ||
    action === 'handle_dialog' ||
    action === 'set_files' ||
    action === 'clipboard' ||
    action === 'select_text' ||
    action === 'find' ||
    action === 'zoom' ||
    action === 'network_logs' ||
    action === 'downloads' ||
    action === 'emulate' ||
    action === 'storage' ||
    action === 'pdf'
  ) {
    const cdp = await tryCdpAction(wv, action, params);
    if (cdp.handled) {
      return attachTabSummary(cdp.result, resolvedTabId, taskId);
    }
    if (action === 'get_state') {
      return attachTabSummary(
        { ok: true, url: safeGetUrl(wv), title: safeGetTitle(wv) },
        resolvedTabId,
        taskId
      );
    }
    throw new Error(`Action "${action}" requires Electron CDP bridge support.`);
  }

  if (action === 'fetch') {
    const cdp = await tryCdpAction(wv, 'fetch', params);
    if (cdp.handled) {
      return attachTabSummary(cdp.result, resolvedTabId, taskId);
    }
    const targetUrl = String(params.url ?? '').trim();
    const method = typeof params.method === 'string' ? params.method.toUpperCase() : 'GET';
    const headers =
      params.headers && typeof params.headers === 'object' ? params.headers : undefined;
    const body = typeof params.body === 'string' ? params.body : undefined;
    const res = await wv.executeJavaScript!<Record<string, unknown>>(
      `(async () => {
        const res = await window.fetch(${JSON.stringify(targetUrl)}, {
          method: ${JSON.stringify(method)},
          ${headers ? `headers: ${JSON.stringify(headers)},` : ''}
          ${body !== undefined ? `body: ${JSON.stringify(body)},` : ''}
          credentials: 'include'
        });
        const hdrs = {};
        res.headers.forEach((v, k) => { hdrs[k] = v; });
        const text = await res.text();
        return { ok: res.ok, status: res.status, statusText: res.statusText, url: res.url, headers: hdrs, body: text.slice(0, 65536), truncated: text.length > 65536 };
      })()`,
      true
    );
    return attachTabSummary(res ?? { ok: false }, resolvedTabId, taskId);
  }

  if (action === 'click') {
    const cdp = await tryCdpAction(wv, 'click', params);
    if (cdp.handled) {
      emitBrowserCursorSignal({
        taskId: signalTaskId,
        action: 'click',
        x: typeof cdp.result.x === 'number' ? cdp.result.x : undefined,
        y: typeof cdp.result.y === 'number' ? cdp.result.y : undefined,
        rect: cdp.result.rect as BrowserCursorRect | undefined,
        label:
          typeof cdp.result.targetSummary === 'string' && cdp.result.targetSummary
            ? `Click ${cdp.result.targetSummary.slice(0, 28)}`
            : 'Click'
      });
      return attachTabSummary(cdp.result, resolvedTabId, taskId);
    }

    const ref = normalizeRefInput(params.ref);
    const selector = typeof params.selector === 'string' ? params.selector.trim() : '';
    let x = typeof params.x === 'number' ? params.x : NaN;
    let y = typeof params.y === 'number' ? params.y : NaN;
    let targetSummary = '';
    let targetRect: BrowserCursorRect | undefined;

    if (ref || selector) {
      const locateCode = `(() => {
        const el = ${ref ? `document.querySelector('[data-phasor-ref=${JSON.stringify(ref)}]')` : `document.querySelector(${JSON.stringify(selector)})`};
        if (!el) return null;
        if (el.disabled || el.getAttribute?.('aria-disabled') === 'true') {
          return { disabled: true };
        }
        el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
        const rect = el.getBoundingClientRect();
        return {
          x: Math.round(rect.left + rect.width / 2),
          y: Math.round(rect.top + rect.height / 2),
          rect: {
            left: Math.round(rect.left),
            top: Math.round(rect.top),
            width: Math.round(rect.width),
            height: Math.round(rect.height)
          },
          summary: el.tagName.toLowerCase() + ' ' + ((el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 60))
        };
      })()`;
      const found = await wv.executeJavaScript!<{
        disabled?: boolean;
        x?: number;
        y?: number;
        rect?: BrowserCursorRect;
        summary?: string;
      } | null>(locateCode);
      if (!found) {
        throw new Error(`Element not found for ${ref ? `ref="${ref}"` : `selector="${selector}"`}`);
      }
      if (found.disabled && !params.force) {
        throw new Error(`ELEMENT_DISABLED: Target ${ref || selector} is disabled.`);
      }
      x = found.x ?? NaN;
      y = found.y ?? NaN;
      targetSummary = found.summary ?? '';
      targetRect = found.rect;
    }

    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      throw new Error('Provide ref, selector, or numeric (x, y) coordinates to click.');
    }

    emitBrowserCursorSignal({
      taskId: signalTaskId,
      action: 'click',
      x,
      y,
      rect: targetRect,
      label: targetSummary ? `Click ${targetSummary.slice(0, 28)}` : 'Click'
    });

    const wcId = safeGetWebContentsId(wv);
    if (wcId !== null && window.phasorDesktop?.sendWebviewInput) {
      // Strictly serial input dispatch so pointer sequence never reorders
      await window.phasorDesktop.sendWebviewInput(wcId, { type: 'mouseMove', x, y });
      await window.phasorDesktop.sendWebviewInput(wcId, {
        type: 'mouseDown',
        x,
        y,
        button: 'left',
        clickCount: 1
      });
      await window.phasorDesktop.sendWebviewInput(wcId, {
        type: 'mouseUp',
        x,
        y,
        button: 'left',
        clickCount: 1
      });
    } else if (ref || selector) {
      await wv.executeJavaScript!(
        `(() => { const el = ${ref ? `document.querySelector('[data-phasor-ref=${JSON.stringify(ref)}]')` : `document.querySelector(${JSON.stringify(selector)})`}; el?.click(); })()`,
        true
      );
    }
    return attachTabSummary({ ok: true, x, y, targetSummary }, resolvedTabId, taskId);
  }

  if (action === 'type') {
    const text = String(params.text ?? '');
    const cdp = await tryCdpAction(wv, 'type', params);
    if (cdp.handled) {
      emitBrowserCursorSignal({
        taskId: signalTaskId,
        action: 'type',
        x: typeof cdp.result.x === 'number' ? cdp.result.x : undefined,
        y: typeof cdp.result.y === 'number' ? cdp.result.y : undefined,
        rect: cdp.result.rect as BrowserCursorRect | undefined,
        label: text.trim() ? `Type "${text.trim().slice(0, 18)}"` : 'Type'
      });
      return attachTabSummary(cdp.result, resolvedTabId, taskId);
    }

    const ref = normalizeRefInput(params.ref);
    const selector = typeof params.selector === 'string' ? params.selector.trim() : '';
    const clear = params.clear !== false;
    const pressEnter = Boolean(params.pressEnter);

    const typeCode = `(() => {
      const el = ${
        ref
          ? `document.querySelector('[data-phasor-ref=${JSON.stringify(ref)}]')`
          : selector
            ? `document.querySelector(${JSON.stringify(selector)})`
            : 'document.activeElement'
      };
      if (!el) return { ok: false, error: 'Target input element not found' };
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
      el.focus();
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
        const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
        const nextVal = ${clear ? JSON.stringify(text) : `(el.value || '') + ${JSON.stringify(text)}`};
        if (setter) setter.call(el, nextVal);
        else el.value = nextVal;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      } else if (el.isContentEditable) {
        if (${clear}) el.textContent = '';
        el.textContent = (el.textContent || '') + ${JSON.stringify(text)};
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
      if (${pressEnter}) {
        el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }));
        el.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', bubbles: true }));
      }
      const rect = el.getBoundingClientRect();
      return {
        ok: true,
        x: Math.round(rect.left + rect.width / 2),
        y: Math.round(rect.top + rect.height / 2),
        rect: {
          left: Math.round(rect.left),
          top: Math.round(rect.top),
          width: Math.round(rect.width),
          height: Math.round(rect.height)
        }
      };
    })()`;
    const res = await wv.executeJavaScript!<{
      ok: boolean;
      error?: string;
      x?: number;
      y?: number;
      rect?: BrowserCursorRect;
    }>(typeCode, true);
    if (!res?.ok) {
      throw new Error(res?.error || 'Failed to type into target element');
    }
    emitBrowserCursorSignal({
      taskId: signalTaskId,
      action: 'type',
      x: res.x,
      y: res.y,
      rect: res.rect,
      label: text.trim() ? `Type "${text.trim().slice(0, 18)}"` : 'Type'
    });
    return attachTabSummary({ ok: true }, resolvedTabId, taskId);
  }

  if (action === 'select') {
    const ref = normalizeRefInput(params.ref);
    const selector = typeof params.selector === 'string' ? params.selector.trim() : '';
    const value = typeof params.value === 'string' ? params.value : undefined;
    const label = typeof params.label === 'string' ? params.label : undefined;
    const index =
      typeof params.index === 'number' && Number.isInteger(params.index) ? params.index : undefined;

    if (!ref && !selector) {
      throw new Error('Provide ref or selector for the dropdown element.');
    }
    if (value === undefined && label === undefined && index === undefined) {
      throw new Error('Provide value, label, or index to select an option.');
    }

    const targetExpr = ref
      ? `document.querySelector('[data-phasor-ref=${JSON.stringify(ref)}]')`
      : `document.querySelector(${JSON.stringify(selector)})`;

    const selectCode = `(() => {
      const el = ${targetExpr};
      if (!el) return { ok: false, error: 'Dropdown element not found' };
      el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
      if (el instanceof HTMLSelectElement) {
        const opts = Array.from(el.options);
        let chosen = null;
        if (${value !== undefined}) {
          chosen = opts.find((o) => o.value === ${JSON.stringify(value ?? '')}) || null;
        }
        if (!chosen && ${label !== undefined}) {
          const want = ${JSON.stringify((label ?? '').trim().toLowerCase())};
          chosen =
            opts.find((o) => (o.textContent || '').trim().toLowerCase() === want) ||
            opts.find((o) => (o.textContent || '').trim().toLowerCase().includes(want)) ||
            null;
        }
        if (!chosen && ${index !== undefined}) {
          chosen = opts[${index ?? -1}] || null;
        }
        if (!chosen) {
          return {
            ok: false,
            error: 'Option not found in <select>. Available: ' + opts.map((o) => o.label + '(' + o.value + ')').join(', ')
          };
        }
        const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
        if (setter) setter.call(el, chosen.value);
        else el.value = chosen.value;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return {
          ok: true,
          mode: 'native-select',
          selectedValue: chosen.value,
          selectedLabel: (chosen.textContent || '').trim()
        };
      }
      el.focus();
      el.click();
      return { ok: true, mode: 'custom-trigger-opened' };
    })()`;

    const initialRes = await wv.executeJavaScript!<{
      ok: boolean;
      mode?: string;
      selectedValue?: string;
      selectedLabel?: string;
      error?: string;
    }>(selectCode, true);

    if (!initialRes?.ok) {
      throw new Error(initialRes?.error || 'Failed to select dropdown option');
    }

    if (initialRes.mode === 'custom-trigger-opened') {
      await new Promise((r) => setTimeout(r, 160));
      const wantLabel = (label ?? value ?? '').trim();
      const pickCustomCode = `(() => {
        const want = ${JSON.stringify(wantLabel.toLowerCase())};
        const candidates = Array.from(
          document.querySelectorAll('[role="option"],[role="menuitem"],[role="menuitemradio"],[data-value],li,button')
        ).filter((node) => {
          const rect = node.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) return false;
          const st = window.getComputedStyle(node);
          return st.visibility !== 'hidden' && st.display !== 'none';
        });
        const match =
          candidates.find((n) => (n.getAttribute('data-value') || '').toLowerCase() === want) ||
          candidates.find((n) => (n.innerText || n.textContent || '').trim().toLowerCase() === want) ||
          candidates.find((n) => (n.innerText || n.textContent || '').trim().toLowerCase().includes(want));
        if (!match) {
          return { ok: false, error: 'Custom dropdown option matching ' + JSON.stringify(${JSON.stringify(wantLabel)}) + ' not found' };
        }
        match.scrollIntoView({ block: 'center', behavior: 'instant' });
        match.click();
        return {
          ok: true,
          mode: 'custom-dropdown',
          selectedLabel: (match.innerText || match.textContent || '').trim().slice(0, 120)
        };
      })()`;
      const customRes = await wv.executeJavaScript!<{
        ok: boolean;
        mode?: string;
        selectedLabel?: string;
        error?: string;
      }>(pickCustomCode, true);
      if (!customRes?.ok) {
        throw new Error(customRes?.error || 'Failed to pick custom dropdown option');
      }
      return attachTabSummary(
        customRes as unknown as Record<string, unknown>,
        resolvedTabId,
        taskId
      );
    }

    return attachTabSummary(
      initialRes as unknown as Record<string, unknown>,
      resolvedTabId,
      taskId
    );
  }

  if (action === 'drag') {
    const sourceRef = normalizeRefInput(params.sourceRef);
    const sourceSelector =
      typeof params.sourceSelector === 'string' ? params.sourceSelector.trim() : '';
    const targetRef = normalizeRefInput(params.targetRef);
    const targetSelector =
      typeof params.targetSelector === 'string' ? params.targetSelector.trim() : '';
    let fromX = typeof params.fromX === 'number' ? params.fromX : NaN;
    let fromY = typeof params.fromY === 'number' ? params.fromY : NaN;
    let toX = typeof params.toX === 'number' ? params.toX : NaN;
    let toY = typeof params.toY === 'number' ? params.toY : NaN;
    const steps = Math.max(
      4,
      Math.min(40, typeof params.steps === 'number' ? Math.round(params.steps) : 12)
    );
    const mode = typeof params.mode === 'string' ? params.mode : 'auto';

    const locatePoint = async (ref: string, selector: string, roleName: string) => {
      const expr = ref
        ? `document.querySelector('[data-phasor-ref=${JSON.stringify(ref)}]')`
        : `document.querySelector(${JSON.stringify(selector)})`;
      const found = await wv.executeJavaScript!<{
        x: number;
        y: number;
        draggable: boolean;
        summary: string;
      } | null>(`(() => {
        const el = ${expr};
        if (!el) return null;
        el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
        const rect = el.getBoundingClientRect();
        return {
          x: Math.round(rect.left + rect.width / 2),
          y: Math.round(rect.top + rect.height / 2),
          draggable: Boolean(el.draggable || el.getAttribute('draggable') === 'true'),
          summary: el.tagName.toLowerCase() + ' ' + ((el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 50))
        };
      })()`);
      if (!found) {
        throw new Error(
          `${roleName} element not found for ${ref ? `ref="${ref}"` : `selector="${selector}"`}`
        );
      }
      return found;
    };

    let sourceDraggable = false;
    if (sourceRef || sourceSelector) {
      const src = await locatePoint(sourceRef, sourceSelector, 'Source');
      fromX = src.x;
      fromY = src.y;
      sourceDraggable = src.draggable;
    }
    if (targetRef || targetSelector) {
      const dst = await locatePoint(targetRef, targetSelector, 'Target');
      toX = dst.x;
      toY = dst.y;
    }

    if (
      !Number.isFinite(fromX) ||
      !Number.isFinite(fromY) ||
      !Number.isFinite(toX) ||
      !Number.isFinite(toY)
    ) {
      throw new Error(
        'Provide source/target refs, selectors, or numeric (fromX, fromY, toX, toY) coordinates for drag.'
      );
    }

    const useHtml5 = mode === 'html5' || (mode === 'auto' && sourceDraggable);
    if (useHtml5) {
      const srcExpr = sourceRef
        ? `document.querySelector('[data-phasor-ref=${JSON.stringify(sourceRef)}]')`
        : sourceSelector
          ? `document.querySelector(${JSON.stringify(sourceSelector)})`
          : `document.elementFromPoint(${fromX}, ${fromY})`;
      const dstExpr = targetRef
        ? `document.querySelector('[data-phasor-ref=${JSON.stringify(targetRef)}]')`
        : targetSelector
          ? `document.querySelector(${JSON.stringify(targetSelector)})`
          : `document.elementFromPoint(${toX}, ${toY})`;

      await wv.executeJavaScript!(
        `(() => {
          const src = ${srcExpr};
          const dst = ${dstExpr};
          if (!src || !dst) return { ok: false };
          const dt = typeof DataTransfer !== 'undefined' ? new DataTransfer() : undefined;
          const mkMouse = (type, x, y) => new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, buttons: type === 'mouseup' ? 0 : 1 });
          const mkDrag = (type, x, y) => {
            try {
              return new DragEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt });
            } catch {
              const e = new Event(type, { bubbles: true, cancelable: true });
              Object.defineProperty(e, 'dataTransfer', { value: dt });
              return e;
            }
          };
          src.dispatchEvent(mkMouse('mousedown', ${fromX}, ${fromY}));
          src.dispatchEvent(mkDrag('dragstart', ${fromX}, ${fromY}));
          dst.dispatchEvent(mkDrag('dragenter', ${toX}, ${toY}));
          dst.dispatchEvent(mkDrag('dragover', ${toX}, ${toY}));
          dst.dispatchEvent(mkDrag('drop', ${toX}, ${toY}));
          src.dispatchEvent(mkDrag('dragend', ${toX}, ${toY}));
          dst.dispatchEvent(mkMouse('mouseup', ${toX}, ${toY}));
          return { ok: true };
        })()`,
        true
      );
    }

    const wcId = safeGetWebContentsId(wv);
    if (mode !== 'html5' && wcId !== null && window.phasorDesktop?.sendWebviewInput) {
      await window.phasorDesktop.sendWebviewInput(wcId, { type: 'mouseMove', x: fromX, y: fromY });
      await window.phasorDesktop.sendWebviewInput(wcId, {
        type: 'mouseDown',
        x: fromX,
        y: fromY,
        button: 'left',
        clickCount: 1
      });
      for (let i = 1; i <= steps; i += 1) {
        const ratio = i / steps;
        const curX = Math.round(fromX + (toX - fromX) * ratio);
        const curY = Math.round(fromY + (toY - fromY) * ratio);
        await window.phasorDesktop.sendWebviewInput(wcId, {
          type: 'mouseMove',
          x: curX,
          y: curY,
          button: 'left',
          modifiers: ['leftButtonDown']
        });
        await new Promise((r) => setTimeout(r, 18));
      }
      await window.phasorDesktop.sendWebviewInput(wcId, {
        type: 'mouseUp',
        x: toX,
        y: toY,
        button: 'left',
        clickCount: 1
      });
    }

    return attachTabSummary(
      {
        ok: true,
        from: { x: fromX, y: fromY },
        to: { x: toX, y: toY },
        strategy: useHtml5 ? 'html5+pointer' : 'pointer'
      },
      resolvedTabId,
      taskId
    );
  }

  if (action === 'hover') {
    const cdp = await tryCdpAction(wv, 'hover', params);
    if (cdp.handled) {
      emitBrowserCursorSignal({
        taskId: signalTaskId,
        action: 'hover',
        x: typeof cdp.result.x === 'number' ? cdp.result.x : undefined,
        y: typeof cdp.result.y === 'number' ? cdp.result.y : undefined,
        label: 'Hover'
      });
      return attachTabSummary(cdp.result, resolvedTabId, taskId);
    }

    const ref = normalizeRefInput(params.ref);
    const selector = typeof params.selector === 'string' ? params.selector.trim() : '';
    let x = typeof params.x === 'number' ? params.x : NaN;
    let y = typeof params.y === 'number' ? params.y : NaN;

    if (ref || selector) {
      const expr = ref
        ? `document.querySelector('[data-phasor-ref=${JSON.stringify(ref)}]')`
        : `document.querySelector(${JSON.stringify(selector)})`;
      const found = await wv.executeJavaScript!<{ x: number; y: number } | null>(`(() => {
        const el = ${expr};
        if (!el) return null;
        el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
        const rect = el.getBoundingClientRect();
        el.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 }));
        el.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false, clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 }));
        return { x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2) };
      })()`);
      if (!found) {
        throw new Error(`Element not found for ${ref ? `ref="${ref}"` : `selector="${selector}"`}`);
      }
      x = found.x;
      y = found.y;
    }

    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      throw new Error('Provide ref, selector, or numeric (x, y) coordinates to hover.');
    }

    const wcId = safeGetWebContentsId(wv);
    if (wcId !== null && window.phasorDesktop?.sendWebviewInput) {
      await window.phasorDesktop.sendWebviewInput(wcId, { type: 'mouseMove', x, y });
    }
    emitBrowserCursorSignal({
      taskId: signalTaskId,
      action: 'hover',
      x,
      y,
      label: 'Hover'
    });
    return attachTabSummary({ ok: true, x, y }, resolvedTabId, taskId);
  }

  if (action === 'press_key') {
    const cdp = await tryCdpAction(wv, 'press_key', params);
    if (cdp.handled) {
      return attachTabSummary(cdp.result, resolvedTabId, taskId);
    }

    const key = typeof params.key === 'string' ? params.key.trim() : '';
    if (!key) {
      throw new Error('key is required for press_key');
    }
    const modifiers = Array.isArray(params.modifiers)
      ? params.modifiers.filter((m): m is string => typeof m === 'string')
      : [];
    const ref = normalizeRefInput(params.ref);
    const selector = typeof params.selector === 'string' ? params.selector.trim() : '';

    if (ref || selector) {
      const expr = ref
        ? `document.querySelector('[data-phasor-ref=${JSON.stringify(ref)}]')`
        : `document.querySelector(${JSON.stringify(selector)})`;
      await wv.executeJavaScript!(`(() => { const el = ${expr}; el?.focus?.(); })()`, true);
    }

    const wcId = safeGetWebContentsId(wv);
    if (wcId !== null && window.phasorDesktop?.sendWebviewInput) {
      await window.phasorDesktop.sendWebviewInput(wcId, {
        type: 'keyDown',
        keyCode: key,
        modifiers
      });
      if (key.length === 1) {
        await window.phasorDesktop.sendWebviewInput(wcId, {
          type: 'char',
          keyCode: key,
          modifiers
        });
      }
      await window.phasorDesktop.sendWebviewInput(wcId, {
        type: 'keyUp',
        keyCode: key,
        modifiers
      });
    } else {
      await wv.executeJavaScript!(
        `(() => {
          const target = document.activeElement || document.body;
          const opts = {
            key: ${JSON.stringify(key)},
            bubbles: true,
            cancelable: true,
            shiftKey: ${modifiers.includes('shift')},
            ctrlKey: ${modifiers.includes('control')},
            altKey: ${modifiers.includes('alt')},
            metaKey: ${modifiers.includes('meta')}
          };
          target.dispatchEvent(new KeyboardEvent('keydown', opts));
          target.dispatchEvent(new KeyboardEvent('keyup', opts));
        })()`,
        true
      );
    }
    return attachTabSummary({ ok: true, key, modifiers }, resolvedTabId, taskId);
  }

  if (action === 'wait') {
    const cdp = await tryCdpAction(wv, 'wait', params);
    if (cdp.handled) {
      return attachTabSummary(cdp.result, resolvedTabId, taskId);
    }

    const selector = typeof params.selector === 'string' ? params.selector.trim() : '';
    const text = typeof params.text === 'string' ? params.text.trim() : '';
    const urlIncludes =
      typeof params.url === 'string' && params.url.trim()
        ? params.url.trim()
        : typeof params.urlIncludes === 'string' && params.urlIncludes.trim()
          ? params.urlIncludes.trim()
          : '';
    const state: 'visible' | 'hidden' = params.state === 'hidden' ? 'hidden' : 'visible';
    const ms = typeof params.ms === 'number' ? Math.max(0, Math.min(10000, params.ms)) : 0;
    const timeoutMs = Math.max(
      500,
      Math.min(20000, typeof params.timeoutMs === 'number' ? params.timeoutMs : 8000)
    );

    if (!selector && !text && !urlIncludes) {
      const delay = ms > 0 ? ms : 500;
      await new Promise((r) => setTimeout(r, delay));
      return attachTabSummary({ ok: true, waitedMs: delay }, resolvedTabId, taskId);
    }

    const startedAt = Date.now();
    while (Date.now() - startedAt < timeoutMs) {
      if (urlIncludes) {
        const curUrl = safeGetUrl(wv);
        if (curUrl.includes(urlIncludes)) {
          return attachTabSummary(
            { ok: true, matched: 'url', url: curUrl, waitedMs: Date.now() - startedAt },
            resolvedTabId,
            taskId
          );
        }
      }
      if (selector || text) {
        const matched = await wv.executeJavaScript!<boolean>(`(() => {
          const wantHidden = ${state === 'hidden'};
          let found = false;
          if (${Boolean(selector)}) {
            const el = document.querySelector(${JSON.stringify(selector)});
            if (el) {
              const rect = el.getBoundingClientRect();
              const st = window.getComputedStyle(el);
              if ((rect.width > 0 || rect.height > 0) && st.display !== 'none' && st.visibility !== 'hidden') {
                found = true;
              }
            }
          }
          if (!found && ${Boolean(text)}) {
            const bodyText = (document.body?.innerText || '').toLowerCase();
            if (bodyText.includes(${JSON.stringify(text.toLowerCase())})) found = true;
          }
          return wantHidden ? !found : found;
        })()`);
        if (matched) {
          return attachTabSummary(
            { ok: true, matched: true, state, waitedMs: Date.now() - startedAt },
            resolvedTabId,
            taskId
          );
        }
      }
      await new Promise((r) => setTimeout(r, 80));
    }
    throw new Error(
      `Timed out after ${timeoutMs}ms waiting for ${
        urlIncludes
          ? `url="${urlIncludes}"`
          : selector
            ? `selector="${selector}" (${state})`
            : `text="${text}" (${state})`
      }`
    );
  }

  if (action === 'inspect') {
    const ref = normalizeRefInput(params.ref);
    const selector = typeof params.selector === 'string' ? params.selector.trim() : '';
    if (!ref && !selector) {
      throw new Error('Provide ref or selector to inspect an element.');
    }
    const targetExpr = ref
      ? `document.querySelector('[data-phasor-ref=${JSON.stringify(ref)}]')`
      : `document.querySelector(${JSON.stringify(selector)})`;
    const inspected = await wv.executeJavaScript!<Record<string, unknown> | null>(
      buildElementInspectScript(targetExpr)
    );
    if (!inspected) {
      throw new Error(`Element not found for ${ref ? `ref="${ref}"` : `selector="${selector}"`}`);
    }
    const bbox = inspected.boundingBox as
      | { x?: number; y?: number; width?: number; height?: number }
      | undefined;
    emitBrowserCursorSignal({
      taskId: signalTaskId,
      action: 'inspect',
      x:
        typeof bbox?.x === 'number' && typeof bbox?.width === 'number'
          ? Math.round(bbox.x + bbox.width / 2)
          : undefined,
      y:
        typeof bbox?.y === 'number' && typeof bbox?.height === 'number'
          ? Math.round(bbox.y + bbox.height / 2)
          : undefined,
      rect:
        typeof bbox?.x === 'number' &&
        typeof bbox?.y === 'number' &&
        typeof bbox?.width === 'number' &&
        typeof bbox?.height === 'number'
          ? {
              left: Math.round(bbox.x),
              top: Math.round(bbox.y),
              width: Math.round(bbox.width),
              height: Math.round(bbox.height)
            }
          : undefined,
      label: `Inspect ${String(inspected.tagName || 'node').toLowerCase()}`
    });
    return attachTabSummary(inspected, resolvedTabId, taskId);
  }

  if (action === 'scroll') {
    const ref = normalizeRefInput(params.ref);
    const deltaY = typeof params.deltaY === 'number' ? params.deltaY : 400;
    const deltaX = typeof params.deltaX === 'number' ? params.deltaX : 0;
    const scrollCode = ref
      ? `(() => { const el = document.querySelector('[data-phasor-ref=${JSON.stringify(ref)}]'); if (!el) return { ok: false }; el.scrollIntoView({ block: 'center', behavior: 'instant' }); return { ok: true, scrollY: window.scrollY }; })()`
      : `(() => { window.scrollBy(${deltaX}, ${deltaY}); return { ok: true, scrollY: window.scrollY }; })()`;
    const res = await wv.executeJavaScript!<Record<string, unknown>>(scrollCode);
    emitBrowserCursorSignal({
      taskId: signalTaskId,
      action: 'scroll',
      label: deltaY >= 0 ? 'Scroll down' : 'Scroll up'
    });
    return attachTabSummary(res ?? { ok: true }, resolvedTabId, taskId);
  }

  if (action === 'eval') {
    const expression = String(params.expression ?? '');
    if (!expression.trim()) {
      throw new Error('expression is required');
    }
    const value = await wv.executeJavaScript!(expression, true);
    return attachTabSummary({ value: value ?? null }, resolvedTabId, taskId);
  }

  throw new Error(`Unsupported browser command: ${action}`);
}

export function startBrowserBridgeClient(): () => void {
  if (started) return () => {};
  started = true;
  let closed = false;

  const connect = () => {
    if (closed) return;
    try {
      const ws = new WebSocket(getBrowserBridgeWsUrl());
      bridgeWs = ws;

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
              const result = await handleCommand(msg.action, msg.params ?? {});
              if (ws.readyState === WebSocket.OPEN) {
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
              if (ws.readyState === WebSocket.OPEN) {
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
            // Ignore malformed messages
          }
        })();
      };

      ws.onclose = () => {
        if (bridgeWs === ws) bridgeWs = null;
        if (!closed) {
          retryTimer = setTimeout(connect, 2500);
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    } catch {
      if (!closed) {
        retryTimer = setTimeout(connect, 3000);
      }
    }
  };

  connect();

  return () => {
    closed = true;
    started = false;
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    bridgeWs?.close();
    bridgeWs = null;
  };
}
