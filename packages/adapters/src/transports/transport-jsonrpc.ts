import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import readline from 'node:readline';
import {
  buildSubprocessEnv,
  killChildProcessTree,
  normalizeWindowsShellSpawn,
  resolveSpawnTarget
} from '../process-helper.js';

export interface JsonRpcMessage {
  jsonrpc?: string;
  id?: number | string;
  method?: string;
  params?: Record<string, unknown>;
  result?: Record<string, unknown>;
  error?: { code?: number; message?: string; data?: unknown };
}

export interface JsonRpcClientOptions {
  command: string;
  args: string[];
  cwd: string;
  envOverrides?: Record<string, string>;
  unsetEnvKeys?: string[];
  label: string;
  onNotification?: (method: string, params: Record<string, unknown>) => void;
  onServerRequest?: (
    id: number | string,
    method: string,
    params: Record<string, unknown>
  ) => Promise<Record<string, unknown>> | Record<string, unknown>;
  onStderrLine?: (line: string) => void;
  onExit?: (code: number | null, err?: Error) => void;
}

/**
 * Reusable bidirectional JSON-RPC 2.0 client over stdio.
 * Supports client requests, server-initiated approval/tool requests, notifications, and graceful teardown.
 */
export class JsonRpcStdioClient {
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly pending = new Map<
    number,
    { resolve: (value: Record<string, unknown>) => void; reject: (err: Error) => void }
  >();
  private readonly exitPromise: Promise<number>;
  private readonly outRl: readline.Interface;
  private readonly errRl: readline.Interface;
  private nextId = 1;
  private closed = false;

  constructor(options: JsonRpcClientOptions) {
    const rawTarget = resolveSpawnTarget(options.command, options.args);
    const target = normalizeWindowsShellSpawn(rawTarget.command, rawTarget.args, rawTarget.shell);
    const spawnEnvOverrides =
      target.command === process.execPath && process.versions.electron
        ? { ...(options.envOverrides ?? {}), ELECTRON_RUN_AS_NODE: '1' }
        : options.envOverrides;
    this.child = spawn(target.command, target.args, {
      cwd: options.cwd,
      env: buildSubprocessEnv(spawnEnvOverrides, options.unsetEnvKeys),
      shell: target.shell,
      ...(target.windowsVerbatimArguments ? { windowsVerbatimArguments: true } : {}),
      detached: process.platform !== 'win32',
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe']
    });
    this.child.stdin.on('error', () => {
      // Prevent unhandled EPIPE/EOF errors when child exits while stdin is writing
    });

    this.outRl = readline.createInterface({ input: this.child.stdout });
    this.outRl.on('line', (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;

      let msg: JsonRpcMessage;
      try {
        msg = JSON.parse(trimmed) as JsonRpcMessage;
      } catch {
        return;
      }

      // Response to outgoing request
      if (msg.id !== undefined && !msg.method) {
        const waiter = this.pending.get(Number(msg.id));
        if (!waiter) return;
        this.pending.delete(Number(msg.id));
        if (msg.error) {
          waiter.reject(new Error(msg.error.message ?? JSON.stringify(msg.error)));
        } else {
          waiter.resolve(msg.result ?? {});
        }
        return;
      }

      // Server-initiated request (e.g. approval gate)
      if (msg.id !== undefined && msg.method) {
        const reqId = msg.id;
        const method = msg.method;
        const params = msg.params ?? {};
        if (!options.onServerRequest) {
          this.sendRaw({
            id: reqId,
            error: { code: -32601, message: `Unsupported client method: ${method}` }
          });
          return;
        }
        void Promise.resolve(options.onServerRequest(reqId, method, params))
          .then((result) => {
            this.sendRaw({ id: reqId, result });
          })
          .catch((err) => {
            this.sendRaw({
              id: reqId,
              error: {
                code: -32000,
                message: err instanceof Error ? err.message : String(err)
              }
            });
          });
        return;
      }

      // Server notification
      if (msg.method) {
        options.onNotification?.(msg.method, msg.params ?? {});
      }
    });

    this.errRl = readline.createInterface({ input: this.child.stderr });
    this.errRl.on('line', (line) => {
      const trimmed = line.trim();
      if (trimmed) options.onStderrLine?.(trimmed);
    });

    this.exitPromise = new Promise<number>((resolve, reject) => {
      this.child.on('error', (err) => {
        this.closed = true;
        for (const [, waiter] of this.pending) {
          waiter.reject(err);
        }
        this.pending.clear();
        options.onExit?.(null, err);
        reject(err);
      });
      this.child.on('close', (code) => {
        this.closed = true;
        for (const [, waiter] of this.pending) {
          waiter.reject(new Error(`${options.label} JSON-RPC process exited (code ${code ?? -1})`));
        }
        this.pending.clear();
        options.onExit?.(code ?? null);
        resolve(code ?? 0);
      });
    });
    // Attach default rejection handler immediately to prevent UnhandledPromiseRejection before close()
    this.exitPromise.catch(() => {});
  }

  sendRaw(payload: Record<string, unknown>): void {
    if (this.closed || this.child.stdin.destroyed) return;
    this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...payload })}\n`);
  }

  notify(method: string, params: Record<string, unknown> = {}): void {
    this.sendRaw({ method, params });
  }

  request(method: string, params: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    if (this.closed) {
      return Promise.reject(new Error(`Cannot send "${method}" on closed JSON-RPC transport`));
    }
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.sendRaw({ id, method, params });
    });
  }

  abort(reason = 'Run cancelled by user'): void {
    const err = new Error(reason);
    for (const [, waiter] of this.pending) {
      waiter.reject(err);
    }
    this.pending.clear();
  }

  async close(): Promise<void> {
    this.abort('JSON-RPC transport closed');
    try {
      this.outRl.close();
      this.errRl.close();
    } catch {
      // Ignore readline close errors
    }

    if (!this.closed) {
      killChildProcessTree(this.child);
    }

    let timeoutTimer: ReturnType<typeof setTimeout> | null = null;
    await Promise.race([
      this.exitPromise.catch(() => 0),
      new Promise<number>((resolve) => {
        timeoutTimer = setTimeout(() => {
          this.closed = true;
          try {
            this.child.stdout.destroy();
            this.child.stderr.destroy();
          } catch {
            // Ignore stream destroy errors
          }
          resolve(0);
        }, 1000);
        timeoutTimer.unref?.();
      })
    ]);
    if (timeoutTimer) {
      clearTimeout(timeoutTimer);
    }
  }
}
