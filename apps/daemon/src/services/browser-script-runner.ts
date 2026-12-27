import { type MessagePort, Worker } from 'node:worker_threads';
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

function safeCloneJson(val: unknown): unknown {
  if (val === undefined) return null;
  try {
    return JSON.parse(JSON.stringify(val));
  } catch {
    return String(val);
  }
}

const ISOLATED_BROWSER_WORKER_SOURCE = `'use strict';
const {
  MessageChannel,
  parentPort,
  receiveMessageOnPort,
  workerData
} = require('node:worker_threads');
const vm = require('node:vm');

const postToParent = parentPort.postMessage.bind(parentPort);
const onParentMessage = parentPort.on.bind(parentPort);
const SafeSharedArrayBuffer = SharedArrayBuffer;
const SafeInt32Array = Int32Array;
const SafeAtomics = Atomics;
const SafeMessageChannel = MessageChannel;
const safeReceiveOnPort = receiveMessageOnPort;
const safeSetTimeout = setTimeout;
const safeJsonParse = JSON.parse;
const safeJsonStringify = JSON.stringify;
const inputData = workerData;

function safeFormatArg(val) {
  if (typeof val === 'string') return val;
  if (val === undefined) return 'undefined';
  if (val === null) return 'null';
  try {
    return safeJsonStringify(val);
  } catch {
    return String(val);
  }
}

function safeClone(val) {
  if (val === undefined) return null;
  try {
    return safeJsonParse(safeJsonStringify(val));
  } catch {
    return String(val);
  }
}

let nextRpcId = 1;
const pendingRpc = new Map();

onParentMessage('message', (msg) => {
  if (!msg || typeof msg !== 'object') return;
  if (msg.type === 'rpc_response') {
    const entry = pendingRpc.get(msg.id);
    if (!entry) return;
    pendingRpc.delete(msg.id);
    if (msg.ok) {
      entry.resolve(msg.result);
    } else {
      entry.reject(new Error(String(msg.error || 'Browser operation failed')));
    }
  }
});

function callParentAsync(kind, payload) {
  const id = nextRpcId++;
  return new Promise((resolve, reject) => {
    pendingRpc.set(id, { resolve, reject });
    postToParent({
      type: 'rpc_request',
      id,
      kind,
      payload: safeClone(payload)
    });
  });
}

function callParentConsoleLogsSync(opts) {
  const sab = new SafeSharedArrayBuffer(4);
  const flag = new SafeInt32Array(sab);
  const channel = new SafeMessageChannel();
  postToParent(
    {
      type: 'rpc_sync_logs',
      opts: safeClone(opts || {}),
      port: channel.port2,
      sab
    },
    [channel.port2]
  );
  SafeAtomics.wait(flag, 0, 0, 5000);
  const received = safeReceiveOnPort(channel.port1);
  channel.port1.close();
  return received && received.message && Array.isArray(received.message.logs)
    ? received.message.logs
    : [];
}

function pushWorkerLog(prefix, args) {
  const formatted = Array.isArray(args) ? args.map(safeFormatArg).join(' ') : String(args || '');
  postToParent({ type: 'log', line: prefix + formatted });
}

function sleepInWorker(ms) {
  const clamped = Math.max(0, Math.min(10000, Number(ms) || 0));
  return new Promise((resolve) => {
    safeSetTimeout(() => resolve(), clamped);
  });
}

const CONTEXT_SETUP_SOURCE = \`(function(__bridge) {
  'use strict';
  function parseTarget(target) {
    if (typeof target !== 'string' || !target.trim()) {
      throw new Error('Target must be a non-empty ref (e.g. "@e3" / "e3") or selector string.');
    }
    const trimmed = target.trim();
    if (/^@?e\\\\d+$/i.test(trimmed)) {
      return { ref: trimmed.replace(/^@/, '') };
    }
    return { selector: trimmed };
  }

  const runAction = (action, params) => __bridge.callAsync('action', { action, params });

  function makePageHandle(boundTabId) {
    const tabArg = boundTabId ? { tabId: boundTabId } : {};
    return Object.freeze({
      tabId: boundTabId ?? null,
      goto: async (url, opts) => await runAction('navigate', { ...tabArg, url, ...(opts ?? {}) }),
      reload: async () => await runAction('reload', { ...tabArg }),
      back: async () => await runAction('back', { ...tabArg }),
      forward: async () => await runAction('forward', { ...tabArg }),
      url: async () => {
        const st = await runAction('get_state', { ...tabArg });
        return typeof st.url === 'string' ? st.url : '';
      },
      title: async () => {
        const st = await runAction('get_state', { ...tabArg });
        return typeof st.title === 'string' ? st.title : '';
      },
      snapshot: async (opts) => await runAction('snapshot', { ...tabArg, ...(opts ?? {}) }),
      screenshot: async (opts) => {
        const targetArg = opts?.target ? parseTarget(opts.target) : {};
        return await runAction('screenshot', {
          ...tabArg,
          ...targetArg,
          ...(opts?.mode ? { mode: opts.mode } : {}),
          ...(typeof opts?.padding === 'number' ? { padding: opts.padding } : {}),
          ...(opts?.annotate ? { annotate: true } : {})
        });
      },
      pdf: async (opts) => await runAction('pdf', { ...tabArg, ...(opts ?? {}) }),
      click: async (target, opts) =>
        await runAction('click', { ...tabArg, ...parseTarget(target), ...(opts ?? {}) }),
      dblclick: async (target, opts) =>
        await runAction('click', { ...tabArg, ...parseTarget(target), clickCount: 2, ...(opts ?? {}) }),
      rightClick: async (target, opts) =>
        await runAction('click', { ...tabArg, ...parseTarget(target), button: 'right', ...(opts ?? {}) }),
      clickAt: async (x, y, opts) =>
        await runAction('click', { ...tabArg, x, y, ...(opts ?? {}) }),
      clipboard: async (mode, opts) =>
        await runAction('clipboard', {
          ...tabArg,
          mode,
          ...(opts?.text !== undefined ? { text: opts.text } : {}),
          ...(opts?.target ? parseTarget(opts.target) : {})
        }),
      selectText: async (targetOrCoords, opts) =>
        await runAction('select_text', {
          ...tabArg,
          ...(typeof targetOrCoords === 'string' ? parseTarget(targetOrCoords) : targetOrCoords),
          ...(opts?.copy ? { copy: true } : {})
        }),
      find: async (text, opts) => await runAction('find', { ...tabArg, text, ...(opts ?? {}) }),
      zoom: async (factor) => await runAction('zoom', { ...tabArg, factor }),
      networkLogs: async (opts) => await runAction('network_logs', { ...tabArg, ...(opts ?? {}) }),
      downloads: async (opts) => await runAction('downloads', { ...tabArg, ...(opts ?? {}) }),
      emulate: async (opts) => await runAction('emulate', { ...tabArg, ...opts }),
      storage: async (opts) => await runAction('storage', { ...tabArg, ...opts }),
      fill: async (target, text, opts) =>
        await runAction('type', {
          ...tabArg,
          ...parseTarget(target),
          text: String(text ?? ''),
          clear: opts?.clear !== false,
          ...(opts?.pressEnter ? { pressEnter: true } : {}),
          ...(opts?.includeSnapshot ? { includeSnapshot: true } : {})
        }),
      type: async (target, text, opts) =>
        await runAction('type', {
          ...tabArg,
          ...parseTarget(target),
          text: String(text ?? ''),
          clear: opts?.clear ?? false,
          ...(opts?.pressEnter ? { pressEnter: true } : {})
        }),
      select: async (target, opts) => {
        const selectOpts = typeof opts === 'string' ? { label: opts } : opts;
        return await runAction('select', { ...tabArg, ...parseTarget(target), ...selectOpts });
      },
      hover: async (target) => await runAction('hover', { ...tabArg, ...parseTarget(target) }),
      drag: async (source, target, opts) => {
        const src = parseTarget(source);
        const dst = parseTarget(target);
        return await runAction('drag', {
          ...tabArg,
          ...(src.ref ? { sourceRef: src.ref } : { sourceSelector: src.selector }),
          ...(dst.ref ? { targetRef: dst.ref } : { targetSelector: dst.selector }),
          ...(opts ?? {})
        });
      },
      press: async (key, modifiers, target) =>
        await runAction('press_key', {
          ...tabArg,
          key,
          ...(modifiers ? { modifiers } : {}),
          ...(target ? parseTarget(target) : {})
        }),
      scroll: async (opts) => await runAction('scroll', { ...tabArg, ...(opts ?? {}) }),
      wait: async (ms) => await runAction('wait', { ...tabArg, ms }),
      waitForSelector: async (selector, opts) =>
        await runAction('wait', {
          ...tabArg,
          selector,
          state: opts?.state ?? 'visible',
          ...(opts?.timeoutMs ? { timeoutMs: opts.timeoutMs } : {})
        }),
      waitForText: async (text, opts) =>
        await runAction('wait', {
          ...tabArg,
          text,
          state: opts?.state ?? 'visible',
          ...(opts?.timeoutMs ? { timeoutMs: opts.timeoutMs } : {})
        }),
      waitForURL: async (urlIncludes, opts) =>
        await runAction('wait', {
          ...tabArg,
          url: urlIncludes,
          ...(opts?.timeoutMs ? { timeoutMs: opts.timeoutMs } : {})
        }),
      waitForNetworkIdle: async (idleMs = 500, timeoutMsWait) =>
        await runAction('wait', {
          ...tabArg,
          networkIdleMs: idleMs,
          ...(timeoutMsWait ? { timeoutMs: timeoutMsWait } : {})
        }),
      setFiles: async (target, files) =>
        await runAction('set_files', { ...tabArg, ...parseTarget(target), files }),
      handleDialog: async (accept = true, promptText) =>
        await runAction('handle_dialog', {
          ...tabArg,
          accept,
          ...(promptText !== undefined ? { promptText } : {})
        }),
      inspect: async (target) => await runAction('inspect', { ...tabArg, ...parseTarget(target) }),
      evaluate: async (fnOrExpression, arg) => {
        const expr =
          typeof fnOrExpression === 'function'
            ? '(' + fnOrExpression.toString() + ')(' + (arg !== undefined ? JSON.stringify(arg) : '') + ')'
            : String(fnOrExpression ?? '');
        const res = await runAction('eval', { ...tabArg, expression: expr });
        return res.value;
      },
      fetch: async (url, init) => await runAction('fetch', { ...tabArg, url, ...(init ?? {}) }),
      consoleLogs: (opts) => __bridge.callSyncLogs(opts)
    });
  }

  globalThis.page = makePageHandle(__bridge.tabId);
  globalThis.task = Object.freeze({
    id: __bridge.taskId ?? null,
    listTabs: async () => await runAction('list_tabs', {}),
    newTab: async (url, opts) => {
      const created = await runAction('new_tab', {
        ...(url ? { url } : {}),
        ...(opts ?? {})
      });
      const newTabId = typeof created.tabId === 'string' ? created.tabId : undefined;
      return makePageHandle(newTabId);
    },
    tab: (tabId) => makePageHandle(tabId),
    closeTab: async (tabId) => await runAction('close_tab', { tabId }),
    focusTab: async (tabId) => await runAction('focus_tab', { tabId }),
    handoff: async (reason, opts) =>
      await __bridge.callAsync('handoff', {
        reason,
        waitForResume: opts?.waitForResume ?? true,
        timeoutMs: opts?.timeoutMs
      })
  });
  globalThis.vars = Object.freeze(JSON.parse(__bridge.varsJson));
  globalThis.console = Object.freeze({
    log: (...args) => __bridge.pushLog('', args),
    info: (...args) => __bridge.pushLog('[info] ', args),
    warn: (...args) => __bridge.pushLog('[warn] ', args),
    error: (...args) => __bridge.pushLog('[error] ', args)
  });
  globalThis.sleep = (ms) => __bridge.sleep(ms);
  globalThis.URL = __bridge.SafeURL;
  globalThis.URLSearchParams = __bridge.SafeURLSearchParams;
})\`;

const context = vm.createContext(Object.create(null), {
  name: 'phasor-browser-worker-sandbox',
  codeGeneration: {
    strings: false,
    wasm: false
  }
});

const setupScript = new vm.Script(CONTEXT_SETUP_SOURCE, { filename: 'phasor-browser-setup.mjs' });
const wrappedUserSource = '(async () => {\\n' + inputData.code + '\\n})()';
let userScript;
try {
  userScript = new vm.Script(wrappedUserSource, { filename: 'phasor-browser-script.mjs' });
} catch (err) {
  postToParent({
    type: 'syntax_error',
    error: err instanceof Error ? err.message : String(err)
  });
  process.exit(0);
}

const RawURL = URL;
const RawURLSearchParams = URLSearchParams;

// Sever constructor prototype chains & global process/require inside the isolated Worker before user code runs
const denyCodegen = function () {
  throw new EvalError('Code generation from strings disallowed for this context');
};
Object.setPrototypeOf(denyCodegen, null);

const AsyncFnProto = Object.getPrototypeOf(async function () {});
const GenFnProto = Object.getPrototypeOf(function* () {});
const AsyncGenFnProto = Object.getPrototypeOf(async function* () {});
for (const proto of [Function.prototype, AsyncFnProto, GenFnProto, AsyncGenFnProto]) {
  try {
    Object.defineProperty(proto, 'constructor', {
      value: denyCodegen,
      writable: false,
      configurable: false
    });
  } catch {}
}

for (const key of ['process', 'require', 'module', '__dirname', '__filename']) {
  try {
    Object.defineProperty(globalThis, key, {
      value: undefined,
      writable: false,
      configurable: false
    });
  } catch {}
}

const bridgeCallAsync = (kind, payload) => callParentAsync(kind, payload);
const bridgeCallSyncLogs = (opts) => callParentConsoleLogsSync(opts);
const bridgePushLog = (prefix, args) => pushWorkerLog(prefix, args);
const bridgeSleep = (ms) => sleepInWorker(ms);
for (const fn of [bridgeCallAsync, bridgeCallSyncLogs, bridgePushLog, bridgeSleep]) {
  Object.setPrototypeOf(fn, null);
}

const bridge = Object.create(null);
bridge.taskId = inputData.taskId ?? null;
bridge.tabId = inputData.tabId ?? undefined;
bridge.varsJson = safeJsonStringify(inputData.vars ?? {});
bridge.callAsync = bridgeCallAsync;
bridge.callSyncLogs = bridgeCallSyncLogs;
bridge.pushLog = bridgePushLog;
bridge.sleep = bridgeSleep;
bridge.SafeURL = RawURL;
bridge.SafeURLSearchParams = RawURLSearchParams;
Object.freeze(bridge);

const setupFn = setupScript.runInContext(context);
setupFn(bridge);

Promise.resolve(userScript.runInContext(context))
  .then((val) => {
    postToParent({
      type: 'done',
      returnValue: safeClone(val)
    });
  })
  .catch((err) => {
    postToParent({
      type: 'runtime_error',
      error: err instanceof Error ? err.message : String(err)
    });
  });
`;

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

  const pushLogLine = (line: string) => {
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

  const worker = new Worker(ISOLATED_BROWSER_WORKER_SOURCE, {
    eval: true,
    env: {},
    workerData: {
      code,
      taskId: input.taskId ?? null,
      tabId: input.tabId,
      vars: safeCloneJson(input.vars ?? {})
    }
  });

  let timer: NodeJS.Timeout | undefined;
  try {
    return await new Promise<BrowserScriptRunResult>((resolve) => {
      let settled = false;
      const finish = (res: BrowserScriptRunResult) => {
        if (settled) return;
        settled = true;
        resolve(res);
      };

      timer = setTimeout(() => {
        aborted = true;
        abortReason = `BROWSER_SCRIPT_TIMEOUT: Browser script timed out after ${timeoutMs}ms.`;
        finish({
          ok: false,
          returnValue: null,
          logs,
          opsCount,
          durationMs: Date.now() - startedAt,
          error: abortReason
        });
      }, timeoutMs);

      worker.on('message', (msg: Record<string, unknown>) => {
        if (!msg || typeof msg !== 'object') return;
        const type = msg.type;

        if (type === 'log') {
          pushLogLine(String(msg.line ?? ''));
          return;
        }

        if (type === 'rpc_sync_logs') {
          const port = msg.port as MessagePort | undefined;
          const sab = msg.sab as SharedArrayBuffer | undefined;
          const opts =
            msg.opts && typeof msg.opts === 'object' ? (msg.opts as Record<string, unknown>) : {};
          const entries = safeCloneJson(
            deps.getConsoleLogs({
              ...(input.taskId ? { taskId: input.taskId } : {}),
              ...(typeof opts.level === 'string' ? { level: opts.level } : {}),
              ...(typeof opts.limit === 'number' ? { limit: opts.limit } : {})
            })
          );
          if (port) {
            port.postMessage({ logs: Array.isArray(entries) ? entries : [] });
            port.close();
          }
          if (sab) {
            const flag = new Int32Array(sab);
            Atomics.store(flag, 0, 1);
            Atomics.notify(flag, 0);
          }
          return;
        }

        if (type === 'rpc_request') {
          const id = msg.id;
          const kind = String(msg.kind ?? '');
          const payload =
            msg.payload && typeof msg.payload === 'object'
              ? (msg.payload as Record<string, unknown>)
              : {};

          void (async () => {
            try {
              let result: unknown = null;
              if (kind === 'action') {
                const action = String(payload.action ?? '') as BrowserCommandAction;
                const params =
                  payload.params && typeof payload.params === 'object'
                    ? (payload.params as Record<string, unknown>)
                    : {};
                result = await guardAndRun(action, params);
              } else if (kind === 'handoff') {
                if (aborted) {
                  throw new Error(abortReason || 'BROWSER_SCRIPT_ABORTED');
                }
                result = await deps.requestHandoff({
                  taskId: input.taskId,
                  tabId: input.tabId,
                  reason: String(payload.reason ?? ''),
                  waitForResume: payload.waitForResume !== false,
                  timeoutMs:
                    typeof payload.timeoutMs === 'number' ? payload.timeoutMs : undefined
                });
              } else {
                throw new Error(`Unsupported worker RPC kind: ${kind}`);
              }
              if (!settled) {
                worker.postMessage({
                  type: 'rpc_response',
                  id,
                  ok: true,
                  result: safeCloneJson(result)
                });
              }
            } catch (err) {
              if (!settled) {
                worker.postMessage({
                  type: 'rpc_response',
                  id,
                  ok: false,
                  error: err instanceof Error ? err.message : String(err)
                });
              }
            }
          })();
          return;
        }

        if (type === 'syntax_error') {
          finish({
            ok: false,
            returnValue: null,
            logs,
            opsCount,
            durationMs: Date.now() - startedAt,
            error: `SYNTAX_ERROR: ${String(msg.error ?? 'Invalid JavaScript syntax')}`
          });
          return;
        }

        if (type === 'done') {
          finish({
            ok: true,
            returnValue: safeCloneJson(msg.returnValue),
            logs,
            opsCount,
            durationMs: Date.now() - startedAt
          });
          return;
        }

        if (type === 'runtime_error') {
          finish({
            ok: false,
            returnValue: null,
            logs,
            opsCount,
            durationMs: Date.now() - startedAt,
            error: String(msg.error ?? 'Browser script execution failed')
          });
        }
      });

      worker.on('error', (err) => {
        finish({
          ok: false,
          returnValue: null,
          logs,
          opsCount,
          durationMs: Date.now() - startedAt,
          error: err instanceof Error ? err.message : String(err)
        });
      });

      worker.on('exit', (code) => {
        if (!settled) {
          finish({
            ok: false,
            returnValue: null,
            logs,
            opsCount,
            durationMs: Date.now() - startedAt,
            error: `Browser script worker exited unexpectedly (code ${code})`
          });
        }
      });
    });
  } finally {
    if (timer) clearTimeout(timer);
    await worker.terminate().catch(() => {});
  }
}
