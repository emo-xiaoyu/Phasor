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

export function resolveMacComputerBinary(): string | null {
  if (process.platform !== 'darwin') return null;
  const currentDir =
    typeof __dirname === 'string'
      ? __dirname
      : import.meta.url
        ? path.dirname(fileURLToPath(import.meta.url))
        : process.cwd();
  const candidates = [
    process.env.PHASOR_COMPUTER_USE_MAC_BIN?.trim() || '',
    path.resolve(
      currentDir,
      '../../../../../native/computer-use-mac/.build/release/phasor-computer-use-mac'
    ),
    path.resolve(process.cwd(), 'native/computer-use-mac/.build/release/phasor-computer-use-mac'),
    path.resolve(currentDir, '../../native/phasor-computer-use-mac')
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

export class MacOsSwiftComputerDriver implements ComputerDriver {
  readonly driverName = 'macos-swift';
  private readonly binPath: string | null;
  private proc: ChildProcessWithoutNullStreams | null = null;
  private readonly pending = new Map<string, PendingCall>();

  constructor(binPath?: string | null) {
    this.binPath = binPath === undefined ? resolveMacComputerBinary() : binPath;
  }

  get supported(): boolean {
    return process.platform === 'darwin' && Boolean(this.binPath);
  }

  private ensureProcess(): ChildProcessWithoutNullStreams {
    if (!this.binPath) throw new Error('macOS Swift Computer Use helper binary not built.');
    if (this.proc && !this.proc.killed && this.proc.exitCode === null) return this.proc;

    const child = spawn(this.binPath, [], { stdio: ['pipe', 'pipe', 'pipe'] });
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
        if (msg.ok) call.resolve(msg.result);
        else call.reject(new Error(msg.error || 'macOS computer-use call failed'));
      } catch {
        // Ignore non-JSON lines
      }
    });
    const cleanupChild = (reason: string) => {
      try {
        rl.close();
      } catch {
        // Ignore
      }
      if (this.proc === child) this.proc = null;
      for (const [id, call] of this.pending.entries()) {
        clearTimeout(call.timer);
        call.reject(new Error(reason));
        this.pending.delete(id);
      }
    };
    child.on('error', (err) => {
      cleanupChild(`macOS computer-use helper error: ${err.message}`);
    });
    child.on('exit', () => {
      cleanupChild('macOS computer-use helper exited unexpectedly.');
    });
    return child;
  }

  private call<T>(
    op: string,
    params: Record<string, unknown> = {},
    timeoutMs = 15_000
  ): Promise<T> {
    if (!this.supported) {
      return Promise.reject(new Error('macOS Swift Computer Use driver is unavailable.'));
    }
    const child = this.ensureProcess();
    const id = crypto.randomUUID().slice(0, 12);
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`macOS computer-use "${op}" timed out`));
      }, timeoutMs);
      this.pending.set(id, { resolve: (v) => resolve(v as T), reject, timer });
      child.stdin.write(`${JSON.stringify({ id, op, params })}\n`);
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
      call.reject(new Error('macOS computer-use driver disposed.'));
      this.pending.delete(id);
    }
    this.proc?.kill('SIGTERM');
    this.proc = null;
  }
}
