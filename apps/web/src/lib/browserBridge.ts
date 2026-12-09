import { getBrowserBridgeWsUrl } from '../api';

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
  getWebview: () => ElectronWebviewElement | null;
  getTaskId: () => string | null;
  onNavigate: (url: string, autoOpenInspector: boolean, options?: { newTab?: boolean }) => void;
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

function buildSnapshotScript(maxElements: number): string {
  return `(() => {
    const MAX = ${Math.max(10, Math.min(300, maxElements))};
    document.querySelectorAll('[data-phasor-ref]').forEach((el) => el.removeAttribute('data-phasor-ref'));
    const selector = 'a,button,input,textarea,select,[role="button"],[role="link"],[role="textbox"],[role="tab"],[role="checkbox"],[role="menuitem"],[contenteditable="true"],h1,h2,h3';
    const nodes = Array.from(document.querySelectorAll(selector));
    const lines = [];
    let count = 0;
    for (const el of nodes) {
      if (count >= MAX) break;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      const style = window.getComputedStyle(el);
      if (style.visibility === 'hidden' || style.display === 'none' || style.opacity === '0') continue;
      count += 1;
      const ref = 'e' + count;
      el.setAttribute('data-phasor-ref', ref);
      const tag = el.tagName.toLowerCase();
      const role = el.getAttribute('role') || tag;
      const rawText = (el.innerText || el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.getAttribute('title') || '').replace(/\\s+/g, ' ').trim().slice(0, 80);
      const val = ('value' in el && typeof el.value === 'string' && el.type !== 'password') ? el.value.slice(0, 60) : '';
      const extra = val ? ' value=' + JSON.stringify(val) : '';
      lines.push('[' + ref + '] ' + role + (rawText ? ' ' + JSON.stringify(rawText) : '') + extra + ' (x=' + Math.round(rect.left + rect.width / 2) + ', y=' + Math.round(rect.top + rect.height / 2) + ', ' + Math.round(rect.width) + 'x' + Math.round(rect.height) + ')');
    }
    return {
      url: location.href,
      title: document.title,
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

async function waitForWebviewMounted(timeoutMs = 5000): Promise<ElectronWebviewElement> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const wv = activeHandlers?.getWebview() ?? null;
    if (wv && typeof wv.executeJavaScript === 'function') {
      return wv;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('Built-in browser webview is not mounted yet. Open the Inspector Browser tab first.');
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

async function waitForWebviewLoadSettle(wv: ElectronWebviewElement, timeoutMs = 4500): Promise<void> {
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

async function waitForWebviewReady(timeoutMs = 5000): Promise<ElectronWebviewElement> {
  const wv = await waitForWebviewMounted(timeoutMs);
  await waitForWebviewDomReady(wv, timeoutMs);
  return wv;
}

function normalizeUrlForCompare(raw: string): string {
  try {
    const u = new URL(raw);
    return u.toString().replace(/\/$/, '');
  } catch {
    return raw.trim().replace(/\/$/, '');
  }
}

async function handleCommand(action: string, params: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (action === 'navigate') {
    const url = String(params.url ?? '');
    const autoOpen = params.autoOpenInspector !== false;
    const newTab = Boolean(params.newTab);
    pendingNavigateUrl = url;
    if (activeHandlers) {
      activeHandlers.onNavigate(url, autoOpen, { newTab });
    } else if (openBrowserPanelCallback) {
      openBrowserPanelCallback(url, autoOpen);
    } else {
      throw new Error('No active Phasor workspace renderer is ready to handle browser commands.');
    }

    if (!window.phasorDesktop?.isElectron) {
      await new Promise((r) => setTimeout(r, 150));
      return {
        url,
        title: '',
        status: 'navigated',
        mode: 'iframe'
      };
    }

    const wv = await waitForWebviewMounted(5000);
    await new Promise((r) => setTimeout(r, 80));
    await waitForWebviewDomReady(wv, 8000);

    const currentUrl = safeGetUrl(wv);
    const srcAttr = wv.getAttribute('src') || '';
    const alreadyMatchesTarget =
      normalizeUrlForCompare(currentUrl) === normalizeUrlForCompare(url);
    const alreadyLoadingTarget =
      Boolean(wv.isLoading?.()) &&
      normalizeUrlForCompare(srcAttr) === normalizeUrlForCompare(url);

    if (alreadyLoadingTarget) {
      await waitForWebviewLoadSettle(wv, 5000);
    } else if (!alreadyMatchesTarget && typeof wv.loadURL === 'function') {
      const settlePromise = waitForWebviewLoadSettle(wv, 5000);
      try {
        await wv.loadURL(url);
      } catch {
        // loadURL may reject with ERR_ABORTED on immediate redirect; continue waiting
      }
      await settlePromise;
    }

    return {
      url: safeGetUrl(wv, url),
      title: safeGetTitle(wv),
      status: 'navigated'
    };
  }

  const wv = await waitForWebviewReady(5000);

  if (action === 'reload') {
    wv.reload?.();
    return { ok: true, url: safeGetUrl(wv) };
  }

  if (action === 'back') {
    wv.goBack?.();
    return { ok: true, url: safeGetUrl(wv) };
  }

  if (action === 'forward') {
    wv.goForward?.();
    return { ok: true, url: safeGetUrl(wv) };
  }

  if (action === 'snapshot') {
    const maxElements = typeof params.maxElements === 'number' ? params.maxElements : 120;
    const res = await wv.executeJavaScript!<Record<string, unknown>>(buildSnapshotScript(maxElements));
    return res ?? {};
  }

  if (action === 'screenshot') {
    const wcId = wv.getWebContentsId?.();
    if (typeof wcId === 'number' && window.phasorDesktop?.captureWebview) {
      const captured = await window.phasorDesktop.captureWebview(wcId);
      if (captured) {
        return {
          ...captured,
          url: safeGetUrl(wv)
        };
      }
    }
    throw new Error('Screenshot capture is only available inside the Phasor Electron desktop app.');
  }

  if (action === 'click') {
    const ref = typeof params.ref === 'string' ? params.ref.trim() : '';
    const selector = typeof params.selector === 'string' ? params.selector.trim() : '';
    let x = typeof params.x === 'number' ? params.x : NaN;
    let y = typeof params.y === 'number' ? params.y : NaN;
    let targetSummary = '';

    if (ref || selector) {
      const locateCode = `(() => {
        const el = ${ref ? `document.querySelector('[data-phasor-ref=${JSON.stringify(ref)}]')` : `document.querySelector(${JSON.stringify(selector)})`};
        if (!el) return null;
        el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
        const rect = el.getBoundingClientRect();
        return {
          x: Math.round(rect.left + rect.width / 2),
          y: Math.round(rect.top + rect.height / 2),
          summary: el.tagName.toLowerCase() + ' ' + ((el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 60))
        };
      })()`;
      const found = await wv.executeJavaScript!<{ x: number; y: number; summary: string } | null>(locateCode);
      if (!found) {
        throw new Error(`Element not found for ${ref ? `ref="${ref}"` : `selector="${selector}"`}`);
      }
      x = found.x;
      y = found.y;
      targetSummary = found.summary;
    }

    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      throw new Error('Provide ref, selector, or numeric (x, y) coordinates to click.');
    }

    const wcId = wv.getWebContentsId?.();
    if (typeof wcId === 'number' && window.phasorDesktop?.sendWebviewInput) {
      await window.phasorDesktop.sendWebviewInput(wcId, { type: 'mouseMove', x, y });
      await window.phasorDesktop.sendWebviewInput(wcId, { type: 'mouseDown', x, y, button: 'left', clickCount: 1 });
      await window.phasorDesktop.sendWebviewInput(wcId, { type: 'mouseUp', x, y, button: 'left', clickCount: 1 });
    } else if (ref || selector) {
      await wv.executeJavaScript!(
        `(() => { const el = ${ref ? `document.querySelector('[data-phasor-ref=${JSON.stringify(ref)}]')` : `document.querySelector(${JSON.stringify(selector)})`}; el?.click(); })()`,
        true
      );
    }
    return { ok: true, x, y, targetSummary };
  }

  if (action === 'type') {
    const ref = typeof params.ref === 'string' ? params.ref.trim() : '';
    const selector = typeof params.selector === 'string' ? params.selector.trim() : '';
    const text = String(params.text ?? '');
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
      return { ok: true };
    })()`;
    const res = await wv.executeJavaScript!<{ ok: boolean; error?: string }>(typeCode, true);
    if (!res?.ok) {
      throw new Error(res?.error || 'Failed to type into target element');
    }
    return { ok: true };
  }

  if (action === 'scroll') {
    const ref = typeof params.ref === 'string' ? params.ref.trim() : '';
    const deltaY = typeof params.deltaY === 'number' ? params.deltaY : 400;
    const deltaX = typeof params.deltaX === 'number' ? params.deltaX : 0;
    const scrollCode = ref
      ? `(() => { const el = document.querySelector('[data-phasor-ref=${JSON.stringify(ref)}]'); if (!el) return { ok: false }; el.scrollIntoView({ block: 'center', behavior: 'instant' }); return { ok: true, scrollY: window.scrollY }; })()`
      : `(() => { window.scrollBy(${deltaX}, ${deltaY}); return { ok: true, scrollY: window.scrollY }; })()`;
    const res = await wv.executeJavaScript!<Record<string, unknown>>(scrollCode);
    return res ?? { ok: true };
  }

  if (action === 'eval') {
    const expression = String(params.expression ?? '');
    if (!expression.trim()) {
      throw new Error('expression is required');
    }
    const value = await wv.executeJavaScript!(expression, true);
    return { value: value ?? null };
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
