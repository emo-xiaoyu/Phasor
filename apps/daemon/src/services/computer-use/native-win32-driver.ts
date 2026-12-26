import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import type {
  ComputerDriver,
  ComputerRegion,
  ComputerScreenshotRaw,
  ComputerUiTreeResult,
  DesktopWindowInfo
} from './types.js';

interface PendingCall {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export function resolveNativeWin32ComputerBinary(): string | null {
  if (process.platform !== 'win32') return null;

  const currentDir =
    typeof __dirname === 'string'
      ? __dirname
      : import.meta.url
        ? path.dirname(fileURLToPath(import.meta.url))
        : process.cwd();

  const exe = 'phasor-computer-use-win.exe';
  const candidates = [
    process.env.PHASOR_COMPUTER_USE_WIN_BIN?.trim() || '',
    path.resolve(currentDir, '../../../../../native/computer-use-win/target/release', exe),
    path.resolve(currentDir, '../../../../native/computer-use-win/target/release', exe),
    path.resolve(process.cwd(), 'native/computer-use-win/target/release', exe),
    path.resolve(currentDir, '../native', exe),
    path.resolve(currentDir, '../../native', exe)
  ].filter(Boolean);

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    } catch {
      // Ignore inaccessible candidate
    }
  }
  return null;
}

export class NativeWin32ComputerDriver implements ComputerDriver {
  readonly driverName = 'native-rust-win32';
  private readonly binPath: string | null;
  private proc: ChildProcessWithoutNullStreams | null = null;
  private readonly pending = new Map<string, PendingCall>();

  constructor(binPath?: string | null) {
    this.binPath = binPath === undefined ? resolveNativeWin32ComputerBinary() : binPath;
  }

  get supported(): boolean {
    return process.platform === 'win32' && Boolean(this.binPath);
  }

  private ensureProcess(): ChildProcessWithoutNullStreams {
    if (!this.binPath) {
      throw new Error('Native Windows Computer Use binary not found.');
    }
    if (this.proc && !this.proc.killed && this.proc.exitCode === null) {
      return this.proc;
    }

    const child = spawn(this.binPath, [], {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe']
    });
    child.stdin.on('error', () => {});
    child.stderr.resume();
    this.proc = child;

    const rl = readline.createInterface({ input: child.stdout });
    rl.on('line', (line) => {
      if (!line.trim()) return;
      try {
        const msg = JSON.parse(line) as {
          id?: string;
          ok?: boolean;
          result?: unknown;
          error?: string;
        };
        if (!msg.id) return;
        const call = this.pending.get(msg.id);
        if (!call) return;
        clearTimeout(call.timer);
        this.pending.delete(msg.id);
        if (msg.ok) {
          call.resolve(msg.result);
        } else {
          call.reject(new Error(msg.error || 'Native computer-use call failed'));
        }
      } catch {
        // Ignore non-JSON stdout line
      }
    });

    const cleanupChild = (reason: string) => {
      try {
        rl.close();
      } catch {
        // Ignore
      }
      if (this.proc === child) {
        this.proc = null;
      }
      for (const [id, call] of this.pending.entries()) {
        clearTimeout(call.timer);
        call.reject(new Error(reason));
        this.pending.delete(id);
      }
    };

    child.on('error', (err) => {
      cleanupChild(`Native computer-use helper error: ${err.message}`);
    });
    child.on('exit', () => {
      cleanupChild('Native computer-use helper exited unexpectedly.');
    });

    return child;
  }

  private call<T>(
    op: string,
    params: Record<string, unknown> = {},
    timeoutMs = 15_000
  ): Promise<T> {
    if (!this.supported) {
      return Promise.reject(new Error('Native Windows Computer Use driver is unavailable.'));
    }
    const child = this.ensureProcess();
    const id = crypto.randomUUID().slice(0, 12);

    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Native computer-use "${op}" timed out after ${timeoutMs}ms`));
      }, timeoutMs);

      this.pending.set(id, {
        resolve: (v) => resolve(v as T),
        reject,
        timer
      });

      try {
        child.stdin.write(`${JSON.stringify({ id, op, params })}\n`);
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  listWindows(includeMinimized = false): Promise<DesktopWindowInfo[]> {
    return this.call<DesktopWindowInfo[]>('listWindows', { includeMinimized });
  }

  focusWindow(hwnd: number): Promise<boolean> {
    return this.call<boolean>('focusWindow', { hwnd });
  }

  getUiTree(hwnd: number, maxDepth = 5, maxNodes = 250): Promise<ComputerUiTreeResult> {
    return this.call<ComputerUiTreeResult>('getUiTree', { hwnd, maxDepth, maxNodes });
  }

  invokeAtPoint(x: number, y: number): Promise<boolean> {
    return this.call<boolean>('invokeAtPoint', { x, y });
  }

  setValueAtPoint(x: number, y: number, value: string): Promise<boolean> {
    return this.call<boolean>('setValueAtPoint', { x, y, value });
  }

  drag(opts: {
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
    steps?: number;
  }): Promise<boolean> {
    return this.call<boolean>('drag', opts);
  }

  clipboardGet(): Promise<{ text: string }> {
    return this.call<{ text: string }>('clipboardGet');
  }

  clipboardSet(text: string): Promise<{ ok: boolean }> {
    return this.call<{ ok: boolean }>('clipboardSet', { text });
  }

  screenshot(opts?: { hwnd?: number; region?: ComputerRegion }): Promise<ComputerScreenshotRaw> {
    return this.call<ComputerScreenshotRaw>('screenshot', {
      ...(opts?.hwnd !== undefined ? { hwnd: opts.hwnd } : {}),
      ...(opts?.region ? { region: opts.region } : {})
    });
  }

  click(opts: {
    x: number;
    y: number;
    button?: 'left' | 'right' | 'middle';
    clickCount?: number;
  }): Promise<boolean> {
    return this.call<boolean>('click', opts);
  }

  type(text: string): Promise<boolean> {
    return this.call<boolean>('type', { text });
  }

  hotkey(keys: string[]): Promise<boolean> {
    return this.call<boolean>('hotkey', { keys });
  }

  scroll(opts: { x: number; y: number; deltaY: number }): Promise<boolean> {
    return this.call<boolean>('scroll', opts);
  }

  dispose(): void {
    for (const [id, call] of this.pending.entries()) {
      clearTimeout(call.timer);
      call.reject(new Error('Native computer-use driver disposed.'));
      this.pending.delete(id);
    }
    if (this.proc) {
      try {
        this.proc.kill('SIGTERM');
      } catch {
        // Ignore kill error
      }
      this.proc = null;
    }
  }
}
