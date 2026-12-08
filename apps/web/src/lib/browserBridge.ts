import { getBrowserBridgeWsUrl } from '../api';

export interface ElectronWebviewElement extends HTMLElement {
  getWebContentsId?: () => number;
  getURL?: () => string;
  getTitle?: () => string;
  reload?: () => void;
  goBack?: () => void;
  goForward?: () => void;
  loadURL?: (url: string) => Promise<void> | void;
  executeJavaScript?: <T = unknown>(code: string, userGesture?: boolean) => Promise<T>;
}

export interface BrowserBridgeHandlers {
  getWebview: () => ElectronWebviewElement | null;
  getTaskId: () => string | null;
  onNavigate: (url: string, autoOpenInspector: boolean) => void;
}

let activeHandlers: BrowserBridgeHandlers | null = null;
let openBrowserPanelCallback: ((url: string, autoOpenInspector: boolean) => void) | null = null;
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

async function waitForWebviewReady(timeoutMs = 3500): Promise<ElectronWebviewElement> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const wv = activeHandlers?.getWebview() ?? null;
    if (wv && typeof wv.executeJavaScript === 'function') {
      return wv;
    }
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error('Built-in browser webview is not mounted yet. Open the Inspector Browser tab first.');
}

async function handleCommand(action: string, params: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (action === 'navigate') {
    const url = String(params.url ?? '');
    const autoOpen = params.autoOpenInspector !== false;
    if (activeHandlers) {
      activeHandlers.onNavigate(url, autoOpen);
    } else if (openBrowserPanelCallback) {
      openBrowserPanelCallback(url, autoOpen);
    } else {
      throw new Error('No active Phasor workspace renderer is ready to handle browser commands.');
    }
    const wv = await waitForWebviewReady(4500);
    if (typeof wv.loadURL === 'function') {
      try {
        await wv.loadURL(url);
      } catch {
        // loadURL may reject on immediate redirect; continue
      }
    }
    await new Promise((r) => setTimeout(r, 350));
    return {
      url: wv.getURL?.() || url,
      title: wv.getTitle?.() || '',
      status: 'navigated'
    };
  }

  const wv = await waitForWebviewReady(2500);

  if (action === 'reload') {
    wv.reload?.();
    return { ok: true, url: wv.getURL?.() || '' };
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
          url: wv.getURL?.() || ''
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
