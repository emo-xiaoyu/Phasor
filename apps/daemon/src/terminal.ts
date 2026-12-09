import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import fs from 'node:fs';
import type { WebSocket } from 'ws';

interface TerminalSession {
  taskId: string;
  cwd: string;
  child: ChildProcessWithoutNullStreams | null;
  clients: Set<WebSocket>;
  buffer: string[];
}

const MAX_BUFFER_CHUNKS = 200;

export class TerminalManager {
  private readonly sessions = new Map<string, TerminalSession>();

  private getOrCreate(taskId: string, cwd: string): TerminalSession {
    const existing = this.sessions.get(taskId);
    if (existing) {
      if (!existing.child || existing.child.killed) {
        this.spawnShell(existing);
      }
      return existing;
    }

    const session: TerminalSession = {
      taskId,
      cwd,
      child: null,
      clients: new Set(),
      buffer: []
    };
    this.sessions.set(taskId, session);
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
    const isWindows = process.platform === 'win32';
    const command = isWindows ? 'powershell.exe' : (process.env.SHELL || '/bin/bash');
    const args = isWindows
      ? ['-NoLogo', '-NoExit', '-Command', '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8']
      : ['-i'];
    const safeCwd = fs.existsSync(session.cwd) ? session.cwd : process.cwd();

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

  attach(taskId: string, cwd: string, ws: WebSocket): void {
    const session = this.getOrCreate(taskId, cwd);
    session.clients.add(ws);

    if (session.buffer.length > 0 && ws.readyState === 1) {
      ws.send(JSON.stringify({ type: 'output', data: session.buffer.join('') }));
    }

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as { type?: string; data?: string };
        if (msg.type === 'input' && typeof msg.data === 'string') {
          if (!session.child || session.child.killed) {
            this.spawnShell(session);
          }
          session.child?.stdin.write(msg.data);
        } else if (msg.type === 'restart') {
          try {
            session.child?.kill('SIGTERM');
          } catch {
            // Ignore kill error
          }
          this.spawnShell(session);
        }
      } catch {
        // Ignore malformed terminal messages
      }
    });

    ws.on('close', () => {
      session.clients.delete(ws);
    });
  }

  closeTask(taskId: string): void {
    const session = this.sessions.get(taskId);
    if (!session) return;
    try {
      session.child?.kill('SIGTERM');
    } catch {
      // Ignore kill error
    }
    for (const client of session.clients) {
      try {
        client.close();
      } catch {
        // Ignore close error
      }
    }
    this.sessions.delete(taskId);
  }

  getTaskPids(): Map<string, number> {
    const result = new Map<string, number>();
    for (const [taskId, session] of this.sessions.entries()) {
      const pid = session.child?.pid;
      if (typeof pid === 'number' && pid > 0 && !session.child?.killed) {
        result.set(taskId, pid);
      }
    }
    return result;
  }

  closeAll(): void {
    for (const taskId of [...this.sessions.keys()]) {
      this.closeTask(taskId);
    }
  }
}
