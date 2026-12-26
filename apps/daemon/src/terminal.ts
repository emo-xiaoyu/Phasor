import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { killChildProcessTree } from '@phasor/adapters';
import type { TerminalHostStatus } from '@phasor/protocol';
import type { WebSocket } from 'ws';

interface TerminalSession {
  sessionKey: string;
  taskId: string;
  cwd: string;
  cols: number;
  rows: number;
  child: ChildProcessWithoutNullStreams | null;
  remotePid: number | null;
  clients: Set<WebSocket>;
  buffer: string[];
}

const MAX_BUFFER_CHUNKS = 200;

export function resolveNativeTerminalHostBinary(): string | null {
  const exe = process.platform === 'win32' ? 'phasor-terminal-host.exe' : 'phasor-terminal-host';
  const currentDir =
    typeof __dirname === 'string'
      ? __dirname
      : import.meta.url
        ? path.dirname(fileURLToPath(import.meta.url))
        : process.cwd();

  const candidates = [
    process.env.PHASOR_TERMINAL_HOST_BIN?.trim() || '',
    path.resolve(currentDir, '../../../native/terminal-host/target/release', exe),
    path.resolve(currentDir, '../../native/terminal-host/target/release', exe),
    path.resolve(process.cwd(), 'native/terminal-host/target/release', exe),
    path.resolve(currentDir, '../native', exe)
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

export class TerminalManager {
  private readonly sessions = new Map<string, TerminalSession>();
  private readonly nativeHostBin: string | null;
  private hostProc: ChildProcessWithoutNullStreams | null = null;
  private hostPid: number | null = null;

  constructor(opts?: { enableNativeHost?: boolean; nativeHostBin?: string | null }) {
    const enabled =
      opts?.enableNativeHost !== false && process.env.PHASOR_DISABLE_RUST_TERMINAL_HOST !== '1';
    this.nativeHostBin = enabled
      ? opts?.nativeHostBin !== undefined
        ? opts.nativeHostBin
        : resolveNativeTerminalHostBinary()
      : null;
  }

  getStatus(): TerminalHostStatus {
    return {
      mode:
        this.hostProc && !this.hostProc.killed
          ? 'rust-host'
          : this.nativeHostBin
            ? 'rust-host'
            : 'node-direct',
      nativeBinaryAvailable: Boolean(this.nativeHostBin),
      hostPid: this.hostPid,
      activeSessions: this.sessions.size
    };
  }

  private ensureNativeHost(): ChildProcessWithoutNullStreams | null {
    if (!this.nativeHostBin) return null;
    if (this.hostProc && !this.hostProc.killed && this.hostProc.exitCode === null) {
      return this.hostProc;
    }

    try {
      const proc = spawn(this.nativeHostBin, [], {
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe']
      });
      this.hostProc = proc;
      this.hostPid = proc.pid ?? null;

      const rl = readline.createInterface({ input: proc.stdout });
      rl.on('line', (line) => {
        if (!line.trim()) return;
        try {
          const msg = JSON.parse(line) as {
            event?: string;
            taskId?: string;
            data?: string;
            pid?: number;
            hostPid?: number;
            code?: number;
            message?: string;
          };
          if (msg.event === 'ready' && typeof msg.hostPid === 'number') {
            this.hostPid = msg.hostPid;
            return;
          }
          if (!msg.taskId) return;
          const session = this.sessions.get(msg.taskId);
          if (!session) return;
          if (msg.event === 'spawned' && typeof msg.pid === 'number') {
            session.remotePid = msg.pid;
          } else if (msg.event === 'output' && typeof msg.data === 'string') {
            this.pushOutput(session, msg.data);
          } else if (msg.event === 'exit') {
            session.remotePid = null;
            this.pushOutput(
              session,
              `\r\n[phasor-terminal-host] Shell exited with code ${msg.code ?? 0}\r\n`
            );
          } else if (msg.event === 'error' && msg.message) {
            this.pushOutput(session, `\r\n[phasor-terminal-host] Error: ${msg.message}\r\n`);
          }
        } catch {
          // Ignore non-JSON lines
        }
      });

      proc.on('exit', () => {
        try {
          rl.close();
        } catch {
          // Ignore readline close error
        }
        if (this.hostProc === proc) {
          this.hostProc = null;
          this.hostPid = null;
          for (const s of this.sessions.values()) {
            s.remotePid = null;
          }
        }
      });

      return proc;
    } catch {
      return null;
    }
  }

  private getOrCreate(taskId: string, cwd: string, tabId = 'default'): TerminalSession {
    const sessionKey = tabId && tabId !== 'default' ? `${taskId}::${tabId}` : taskId;
    const existing = this.sessions.get(sessionKey);
    if (existing) {
      if (this.nativeHostBin) {
        if (!existing.remotePid) {
          this.spawnShell(existing);
        }
      } else if (!existing.child || existing.child.killed) {
        this.spawnShell(existing);
      }
      return existing;
    }

    const session: TerminalSession = {
      sessionKey,
      taskId,
      cwd,
      cols: 100,
      rows: 28,
      child: null,
      remotePid: null,
      clients: new Set(),
      buffer: []
    };
    this.sessions.set(sessionKey, session);
    this.spawnShell(session);
    return session;
  }

  private pushOutput(session: TerminalSession, data: string): void {
    session.buffer.push(data);
    if (session.buffer.length > MAX_BUFFER_CHUNKS) {
      session.buffer.splice(0, session.buffer.length - MAX_BUFFER_CHUNKS);
    }
    const payload = JSON.stringify({ type: 'output', data });
    for (const client of session.clients) {
      if (client.readyState === 1) {
        client.send(payload);
      }
    }
  }

  private spawnShell(session: TerminalSession): void {
    const safeCwd = fs.existsSync(session.cwd) ? session.cwd : process.cwd();
    const host = this.ensureNativeHost();
    if (host) {
      host.stdin.write(
        `${JSON.stringify({
          op: 'spawn',
          taskId: session.sessionKey,
          cwd: safeCwd,
          cols: session.cols,
          rows: session.rows
        })}\n`
      );
      return;
    }

    const isWindows = process.platform === 'win32';
    const command = isWindows ? 'powershell.exe' : process.env.SHELL || '/bin/bash';
    const args = isWindows
      ? [
          '-NoLogo',
          '-NoExit',
          '-Command',
          '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8'
        ]
      : ['-i'];

    const child = spawn(command, args, {
      cwd: safeCwd,
      windowsHide: true,
      env: { ...process.env, TERM: 'xterm-256color' },
      stdio: ['pipe', 'pipe', 'pipe']
    });
    session.child = child;

    this.pushOutput(session, `\r\n[phasor-terminal] Started shell in ${safeCwd}\r\n`);

    child.stdout.on('data', (chunk: Buffer) => {
      this.pushOutput(session, chunk.toString('utf8'));
    });

    child.stderr.on('data', (chunk: Buffer) => {
      this.pushOutput(session, chunk.toString('utf8'));
    });

    child.on('close', (code) => {
      if (session.child === child) {
        session.child = null;
        this.pushOutput(session, `\r\n[phasor-terminal] Shell exited with code ${code ?? 0}\r\n`);
      }
    });
  }

  attach(taskId: string, cwd: string, ws: WebSocket, tabId = 'default'): void {
    const session = this.getOrCreate(taskId, cwd, tabId);
    session.clients.add(ws);

    if (session.buffer.length > 0 && ws.readyState === 1) {
      ws.send(JSON.stringify({ type: 'output', data: session.buffer.join('') }));
    }

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as {
          type?: string;
          data?: string;
          cols?: number;
          rows?: number;
        };
        if (msg.type === 'input' && typeof msg.data === 'string') {
          const host = this.hostProc && !this.hostProc.killed ? this.hostProc : null;
          if (host) {
            host.stdin.write(
              `${JSON.stringify({ op: 'write', taskId: session.sessionKey, data: msg.data })}\n`
            );
          } else {
            if (!session.child || session.child.killed) {
              this.spawnShell(session);
            }
            session.child?.stdin.write(msg.data);
          }
        } else if (
          msg.type === 'resize' &&
          typeof msg.cols === 'number' &&
          typeof msg.rows === 'number'
        ) {
          session.cols = Math.max(20, Math.min(400, Math.floor(msg.cols)));
          session.rows = Math.max(5, Math.min(160, Math.floor(msg.rows)));
          const host = this.hostProc && !this.hostProc.killed ? this.hostProc : null;
          if (host) {
            host.stdin.write(
              `${JSON.stringify({
                op: 'resize',
                taskId: session.sessionKey,
                cols: session.cols,
                rows: session.rows
              })}\n`
            );
          }
        } else if (msg.type === 'restart') {
          const host = this.hostProc && !this.hostProc.killed ? this.hostProc : null;
          if (host) {
            host.stdin.write(`${JSON.stringify({ op: 'kill', taskId: session.sessionKey })}\n`);
            session.remotePid = null;
          } else if (session.child) {
            killChildProcessTree(session.child);
          }
          session.buffer = [];
          this.spawnShell(session);
        } else if (msg.type === 'close') {
          this.closeSession(session.sessionKey);
        }
      } catch {
        // Ignore malformed terminal messages
      }
    });

    ws.on('close', () => {
      session.clients.delete(ws);
    });
  }

  closeSession(sessionKey: string): void {
    const session = this.sessions.get(sessionKey);
    if (!session) return;
    if (this.hostProc && !this.hostProc.killed) {
      try {
        this.hostProc.stdin.write(`${JSON.stringify({ op: 'kill', taskId: sessionKey })}\n`);
      } catch {
        // Ignore write error
      }
    }
    if (session.child) {
      killChildProcessTree(session.child);
    }
    for (const client of session.clients) {
      try {
        client.close();
      } catch {
        // Ignore close error
      }
    }
    this.sessions.delete(sessionKey);
  }

  closeTask(taskId: string): void {
    for (const [key, session] of [...this.sessions.entries()]) {
      if (key === taskId || session.taskId === taskId) {
        this.closeSession(key);
      }
    }
  }

  getTaskPids(): Map<string, number> {
    const result = new Map<string, number>();
    for (const session of this.sessions.values()) {
      const pid = session.remotePid ?? session.child?.pid;
      if (typeof pid === 'number' && pid > 0 && !session.child?.killed) {
        result.set(session.taskId, pid);
      }
    }
    return result;
  }

  closeAll(): void {
    for (const sessionKey of [...this.sessions.keys()]) {
      this.closeSession(sessionKey);
    }
    if (this.hostProc) {
      killChildProcessTree(this.hostProc);
      this.hostProc = null;
      this.hostPid = null;
    }
  }
}
