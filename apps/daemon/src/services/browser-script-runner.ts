import vm from 'node:vm';
import type { BrowserCommandAction } from './browser-bridge.js';

export interface BrowserScriptRunDeps {
  executeAction: (
    action: BrowserCommandAction,
    params: Record<string, unknown>
  ) => Promise<Record<string, unknown>>;
  requestHandoff: (params: {
    taskId?: string;
    tabId?: string;
    reason: string;
    waitForResume?: boolean;
    timeoutMs?: number;
  }) => Promise<Record<string, unknown>>;
  getConsoleLogs: (filter?: {
    taskId?: string;
    level?: string;
    limit?: number;
  }) => Array<Record<string, unknown>>;
}

export interface BrowserScriptRunInput {
  code: string;
  taskId?: string;
  tabId?: string;
  vars?: Record<string, unknown>;
  timeoutMs?: number;
  maxOps?: number;
}

export interface BrowserScriptRunResult {
  ok: boolean;
  returnValue: unknown;
  logs: string[];
  opsCount: number;
  durationMs: number;
  error?: string;
}

const MAX_LOG_BYTES = 32_768;

function parseTarget(target: unknown): { ref?: string; selector?: string } {
  if (typeof target !== 'string' || !target.trim()) {
    throw new Error('Target must be a non-empty ref (e.g. "@e3" / "e3") or selector string.');
  }
  const trimmed = target.trim();
  if (/^@?e\d+$/i.test(trimmed)) {
    return { ref: trimmed.replace(/^@/, '') };
  }
  return { selector: trimmed };
}

function safeFormatArg(val: unknown): string {
  if (typeof val === 'string') return val;
  if (val === undefined) return 'undefined';
  if (val === null) return 'null';
  try {
    return JSON.stringify(val);
  } catch {
    return String(val);
  }
}

function safeCloneJson(val: unknown): unknown {
  if (val === undefined) return null;
  try {
    return JSON.parse(JSON.stringify(val));
  } catch {
    return String(val);
  }
}

export async function runBrowserScript(
  deps: BrowserScriptRunDeps,
  input: BrowserScriptRunInput
): Promise<BrowserScriptRunResult> {
  const code = String(input.code ?? '').trim();
  if (!code) {
    throw new Error('BROWSER_SCRIPT_EMPTY: code is required for phasor_browser_run.');
  }

  const timeoutMs = Math.max(1000, Math.min(60_000, input.timeoutMs ?? 30_000));
  const maxOps = Math.max(1, Math.min(80, input.maxOps ?? 40));
  const startedAt = Date.now();
  const logs: string[] = [];
  let logBytes = 0;
  let opsCount = 0;
  let aborted = false;
  let abortReason = '';

  const pushLog = (prefix: string, args: unknown[]) => {
    const line = `${prefix}${args.map(safeFormatArg).join(' ')}`;
    if (logBytes >= MAX_LOG_BYTES) return;
    const remaining = MAX_LOG_BYTES - logBytes;
    const clipped = line.length > remaining ? `${line.slice(0, remaining)}...[truncated]` : line;
    logs.push(clipped);
    logBytes += clipped.length;
  };

  const guardAndRun = async (
    action: BrowserCommandAction,
    params: Record<string, unknown>
  ): Promise<Record<string, unknown>> => {
    if (aborted) {
      throw new Error(
        abortReason || `BROWSER_SCRIPT_ABORTED: Script timed out after ${timeoutMs}ms.`
      );
    }
    opsCount += 1;
    if (opsCount > maxOps) {
      throw new Error(
        `BROWSER_SCRIPT_OP_LIMIT: Exceeded maximum of ${maxOps} browser operations in a single script run.`
      );
    }
    return await deps.executeAction(action, {
      ...(input.taskId ? { taskId: input.taskId } : {}),
      ...params
    });
  };

  const makePageHandle = (boundTabId?: string) => {
    const tabArg = boundTabId ? { tabId: boundTabId } : {};
    return Object.freeze({
      tabId: boundTabId ?? null,
      goto: async (url: string, opts?: { newTab?: boolean; profileId?: string }) =>
        await guardAndRun('navigate', { ...tabArg, url, ...(opts ?? {}) }),
      reload: async () => await guardAndRun('reload', { ...tabArg }),
      back: async () => await guardAndRun('back', { ...tabArg }),
      forward: async () => await guardAndRun('forward', { ...tabArg }),
      url: async () => {
        const st = await guardAndRun('get_state', { ...tabArg });
        return typeof st.url === 'string' ? st.url : '';
      },
      title: async () => {
        const st = await guardAndRun('get_state', { ...tabArg });
        return typeof st.title === 'string' ? st.title : '';
      },
      snapshot: async (opts?: {
        scope?: 'viewport' | 'full_page' | 'subtree';
        root?: string;
        maxElements?: number;
      }) => await guardAndRun('snapshot', { ...tabArg, ...(opts ?? {}) }),
      screenshot: async (opts?: {
        mode?: 'viewport' | 'full_page' | 'element';
        target?: string;
        padding?: number;
        annotate?: boolean;
      }) => {
        const targetArg = opts?.target ? parseTarget(opts.target) : {};
        return await guardAndRun('screenshot', {
          ...tabArg,
          ...targetArg,
          ...(opts?.mode ? { mode: opts.mode } : {}),
          ...(typeof opts?.padding === 'number' ? { padding: opts.padding } : {}),
          ...(opts?.annotate ? { annotate: true } : {})
        });
      },
      pdf: async (opts?: { landscape?: boolean; pageSize?: 'A4' | 'Letter' | 'Legal' }) =>
        await guardAndRun('pdf', { ...tabArg, ...(opts ?? {}) }),
      click: async (
        target: string,
        opts?: {
          force?: boolean;
          includeSnapshot?: boolean;
          button?: 'left' | 'right' | 'middle';
          clickCount?: 1 | 2 | 3;
          modifiers?: string[];
        }
      ) => await guardAndRun('click', { ...tabArg, ...parseTarget(target), ...(opts ?? {}) }),
      dblclick: async (target: string, opts?: { force?: boolean; modifiers?: string[] }) =>
        await guardAndRun('click', {
          ...tabArg,
          ...parseTarget(target),
          clickCount: 2,
          ...(opts ?? {})
        }),
      rightClick: async (target: string, opts?: { force?: boolean; modifiers?: string[] }) =>
        await guardAndRun('click', {
          ...tabArg,
          ...parseTarget(target),
          button: 'right',
          ...(opts ?? {})
        }),
      clickAt: async (
        x: number,
        y: number,
        opts?: {
          button?: 'left' | 'right' | 'middle';
          clickCount?: 1 | 2 | 3;
          modifiers?: string[];
        }
      ) => await guardAndRun('click', { ...tabArg, x, y, ...(opts ?? {}) }),
      clipboard: async (
        mode: 'read' | 'write' | 'copy_selection' | 'paste',
        opts?: { text?: string; target?: string }
      ) =>
        await guardAndRun('clipboard', {
          ...tabArg,
          mode,
          ...(opts?.text !== undefined ? { text: opts.text } : {}),
          ...(opts?.target ? parseTarget(opts.target) : {})
        }),
      selectText: async (
        targetOrCoords: string | { fromX: number; fromY: number; toX: number; toY: number },
        opts?: { copy?: boolean }
      ) =>
        await guardAndRun('select_text', {
          ...tabArg,
          ...(typeof targetOrCoords === 'string' ? parseTarget(targetOrCoords) : targetOrCoords),
          ...(opts?.copy ? { copy: true } : {})
        }),
      find: async (text: string, opts?: { matchCase?: boolean; occurrence?: number }) =>
        await guardAndRun('find', { ...tabArg, text, ...(opts ?? {}) }),
      zoom: async (factor: number) => await guardAndRun('zoom', { ...tabArg, factor }),
      networkLogs: async (opts?: {
        failedOnly?: boolean;
        statusMin?: number;
        urlContains?: string;
        resourceType?: string;
        limit?: number;
        requestId?: string;
        includeBody?: boolean;
        clear?: boolean;
      }) => await guardAndRun('network_logs', { ...tabArg, ...(opts ?? {}) }),
      downloads: async (opts?: { mode?: 'list' | 'wait'; limit?: number; timeoutMs?: number }) =>
        await guardAndRun('downloads', { ...tabArg, ...(opts ?? {}) }),
      emulate: async (opts: {
        preset?: 'desktop' | 'tablet' | 'mobile';
        width?: number;
        height?: number;
        deviceScaleFactor?: number;
        mobile?: boolean;
        colorScheme?: 'light' | 'dark' | 'no-preference';
        reset?: boolean;
      }) => await guardAndRun('emulate', { ...tabArg, ...opts }),
      storage: async (opts: {
        mode: 'inspect' | 'clear';
        targets?: string[];
        includeValues?: boolean;
      }) => await guardAndRun('storage', { ...tabArg, ...opts }),
      fill: async (
        target: string,
        text: string,
        opts?: { clear?: boolean; pressEnter?: boolean; includeSnapshot?: boolean }
      ) =>
        await guardAndRun('type', {
          ...tabArg,
          ...parseTarget(target),
          text: String(text ?? ''),
          clear: opts?.clear !== false,
          ...(opts?.pressEnter ? { pressEnter: true } : {}),
          ...(opts?.includeSnapshot ? { includeSnapshot: true } : {})
        }),
      type: async (
        target: string,
        text: string,
        opts?: { clear?: boolean; pressEnter?: boolean }
      ) =>
        await guardAndRun('type', {
          ...tabArg,
          ...parseTarget(target),
          text: String(text ?? ''),
          clear: opts?.clear ?? false,
          ...(opts?.pressEnter ? { pressEnter: true } : {})
        }),
      select: async (
        target: string,
        opts: { value?: string; label?: string; index?: number } | string
      ) => {
        const selectOpts = typeof opts === 'string' ? { label: opts } : opts;
        return await guardAndRun('select', { ...tabArg, ...parseTarget(target), ...selectOpts });
      },
      hover: async (target: string) =>
        await guardAndRun('hover', { ...tabArg, ...parseTarget(target) }),
      drag: async (
        source: string,
        target: string,
        opts?: { steps?: number; mode?: 'auto' | 'pointer' | 'html5' }
      ) => {
        const src = parseTarget(source);
        const dst = parseTarget(target);
        return await guardAndRun('drag', {
          ...tabArg,
          ...(src.ref ? { sourceRef: src.ref } : { sourceSelector: src.selector }),
          ...(dst.ref ? { targetRef: dst.ref } : { targetSelector: dst.selector }),
          ...(opts ?? {})
        });
      },
      press: async (key: string, modifiers?: string[], target?: string) =>
        await guardAndRun('press_key', {
          ...tabArg,
          key,
          ...(modifiers ? { modifiers } : {}),
          ...(target ? parseTarget(target) : {})
        }),
      scroll: async (opts?: { ref?: string; deltaY?: number; deltaX?: number }) =>
        await guardAndRun('scroll', { ...tabArg, ...(opts ?? {}) }),
      wait: async (ms: number) => await guardAndRun('wait', { ...tabArg, ms }),
      waitForSelector: async (
        selector: string,
        opts?: { state?: 'visible' | 'hidden'; timeoutMs?: number }
      ) =>
        await guardAndRun('wait', {
          ...tabArg,
          selector,
          state: opts?.state ?? 'visible',
          ...(opts?.timeoutMs ? { timeoutMs: opts.timeoutMs } : {})
        }),
      waitForText: async (
        text: string,
        opts?: { state?: 'visible' | 'hidden'; timeoutMs?: number }
      ) =>
        await guardAndRun('wait', {
          ...tabArg,
          text,
          state: opts?.state ?? 'visible',
          ...(opts?.timeoutMs ? { timeoutMs: opts.timeoutMs } : {})
        }),
      waitForURL: async (urlIncludes: string, opts?: { timeoutMs?: number }) =>
        await guardAndRun('wait', {
          ...tabArg,
          url: urlIncludes,
          ...(opts?.timeoutMs ? { timeoutMs: opts.timeoutMs } : {})
        }),
      waitForNetworkIdle: async (idleMs = 500, timeoutMsWait?: number) =>
        await guardAndRun('wait', {
          ...tabArg,
          networkIdleMs: idleMs,
          ...(timeoutMsWait ? { timeoutMs: timeoutMsWait } : {})
        }),
      setFiles: async (target: string, files: string[]) =>
        await guardAndRun('set_files', { ...tabArg, ...parseTarget(target), files }),
      handleDialog: async (accept = true, promptText?: string) =>
        await guardAndRun('handle_dialog', {
          ...tabArg,
          accept,
          ...(promptText !== undefined ? { promptText } : {})
        }),
      inspect: async (target: string) =>
        await guardAndRun('inspect', { ...tabArg, ...parseTarget(target) }),
      evaluate: async (fnOrExpression: string | ((arg?: unknown) => unknown), arg?: unknown) => {
        const expr =
          typeof fnOrExpression === 'function'
            ? `(${fnOrExpression.toString()})(${arg !== undefined ? JSON.stringify(arg) : ''})`
            : String(fnOrExpression ?? '');
        const res = await guardAndRun('eval', { ...tabArg, expression: expr });
        return res.value;
      },
      fetch: async (
        url: string,
        init?: {
          method?: string;
          headers?: Record<string, string>;
          body?: string;
          timeoutMs?: number;
        }
      ) => await guardAndRun('fetch', { ...tabArg, url, ...(init ?? {}) }),
      consoleLogs: (opts?: { level?: string; limit?: number }) =>
        deps.getConsoleLogs({
          ...(input.taskId ? { taskId: input.taskId } : {}),
          ...(opts ?? {})
        })
    });
  };

  const defaultPage = makePageHandle(input.tabId);
  const taskApi = Object.freeze({
    id: input.taskId ?? null,
    listTabs: async () => await guardAndRun('list_tabs', {}),
    newTab: async (url?: string, opts?: { profileId?: string }) => {
      const created = await guardAndRun('new_tab', {
        ...(url ? { url } : {}),
        ...(opts ?? {})
      });
      const newTabId = typeof created.tabId === 'string' ? created.tabId : undefined;
      return makePageHandle(newTabId);
    },
    tab: (tabId: string) => makePageHandle(tabId),
    closeTab: async (tabId: string) => await guardAndRun('close_tab', { tabId }),
    focusTab: async (tabId: string) => await guardAndRun('focus_tab', { tabId }),
    handoff: async (reason: string, opts?: { waitForResume?: boolean; timeoutMs?: number }) => {
      if (aborted) {
        throw new Error(abortReason || 'BROWSER_SCRIPT_ABORTED');
      }
      return await deps.requestHandoff({
        taskId: input.taskId,
        tabId: input.tabId,
        reason,
        waitForResume: opts?.waitForResume ?? true,
        timeoutMs: opts?.timeoutMs
      });
    }
  });

  const sandbox = Object.create(null) as Record<string, unknown>;
  sandbox.page = defaultPage;
  sandbox.task = taskApi;
  sandbox.vars = Object.freeze(safeCloneJson(input.vars ?? {}) as Record<string, unknown>);
  sandbox.console = Object.freeze({
    log: (...args: unknown[]) => pushLog('', args),
    info: (...args: unknown[]) => pushLog('[info] ', args),
    warn: (...args: unknown[]) => pushLog('[warn] ', args),
    error: (...args: unknown[]) => pushLog('[error] ', args)
  });
  sandbox.sleep = (ms: number) =>
    new Promise<void>((resolve, reject) => {
      const clamped = Math.max(0, Math.min(10_000, Number(ms) || 0));
      setTimeout(() => {
        if (aborted) reject(new Error(abortReason || 'BROWSER_SCRIPT_ABORTED'));
        else resolve();
      }, clamped);
    });
  sandbox.URL = URL;
  sandbox.URLSearchParams = URLSearchParams;

  const context = vm.createContext(sandbox, {
    name: 'phasor-browser-sandbox',
    codeGeneration: {
      strings: false,
      wasm: false
    }
  });

  const wrappedSource = `(async () => {\n${code}\n})()`;
  let script: vm.Script;
  try {
    script = new vm.Script(wrappedSource, {
      filename: 'phasor-browser-script.mjs'
    });
  } catch (err) {
    return {
      ok: false,
      returnValue: null,
      logs,
      opsCount,
      durationMs: Date.now() - startedAt,
      error: `SYNTAX_ERROR: ${err instanceof Error ? err.message : String(err)}`
    };
  }

  let timer: NodeJS.Timeout | undefined;
  try {
    const execPromise = Promise.resolve(
      script.runInContext(context, {
        timeout: Math.min(timeoutMs, 10_000),
        breakOnSigint: true
      })
    );
    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        aborted = true;
        abortReason = `BROWSER_SCRIPT_TIMEOUT: Browser script timed out after ${timeoutMs}ms.`;
        reject(new Error(abortReason));
      }, timeoutMs);
    });

    const value = await Promise.race([execPromise, timeoutPromise]);
    return {
      ok: true,
      returnValue: safeCloneJson(value),
      logs,
      opsCount,
      durationMs: Date.now() - startedAt
    };
  } catch (err) {
    return {
      ok: false,
      returnValue: null,
      logs,
      opsCount,
      durationMs: Date.now() - startedAt,
      error: err instanceof Error ? err.message : String(err)
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
