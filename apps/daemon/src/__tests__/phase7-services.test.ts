import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { PhasorRuntime } from '../runtime.js';
import { createDaemonApp } from '../server.js';
import { SandboxDesktopManager } from '../services/sandbox-desktop.js';
import { resolveNativeTerminalHostBinary, TerminalManager } from '../terminal.js';

const cleanups: Array<() => void> = [];

afterEach(() => {
  while (cleanups.length > 0) {
    try {
      cleanups.pop()?.();
    } catch {
      // Ignore cleanup race
    }
  }
});

describe('Phase 7 cross-platform sandbox & Rust terminal host', () => {
  it('manages isolated Docker Xvfb/noVNC sandbox lifecycle cleanly', async () => {
    let running = false;
    const mgr = new SandboxDesktopManager({
      noVncPort: 6088,
      runCmd: async (_cmd, args) => {
        if (args[0] === 'version') return { ok: true, stdout: '27.1.0\n', stderr: '' };
        if (args[0] === 'inspect') {
          return { ok: running, stdout: running ? 'true\n' : '', stderr: '' };
        }
        if (args[0] === 'image') return { ok: true, stdout: 'sha256:abc', stderr: '' };
        if (args[0] === 'run') {
          running = true;
          return { ok: true, stdout: 'container-id\n', stderr: '' };
        }
        if (args[0] === 'rm') {
          running = false;
          return { ok: true, stdout: '', stderr: '' };
        }
        return { ok: true, stdout: '', stderr: '' };
      }
    });

    const initial = await mgr.getStatus();
    expect(initial.dockerAvailable).toBe(true);
    expect(initial.running).toBe(false);
    expect(initial.previewUrl).toBeNull();

    const started = await mgr.start();
    expect(started.running).toBe(true);
    expect(started.previewUrl).toContain('127.0.0.1:6088/vnc.html');

    const stopped = await mgr.stop();
    expect(stopped.running).toBe(false);
  });

  it('exposes terminal-host status and detects compiled Rust host binary when present', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-p7-'));
    cleanups.push(() => fs.rmSync(dir, { recursive: true, force: true }));

    const runtime = new PhasorRuntime(dir);
    const terminals = new TerminalManager();
    const app = createDaemonApp({
      runtime,
      terminals,
      host: '127.0.0.1',
      port: 4318,
      dataDir: dir
    });
    cleanups.push(() => {
      terminals.closeAll();
      runtime.dispose();
    });

    const res = await app.request('/api/system/terminal-host');
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      mode: string;
      nativeBinaryAvailable: boolean;
      activeSessions: number;
    };
    const expectedNative = Boolean(resolveNativeTerminalHostBinary());
    expect(body.nativeBinaryAvailable).toBe(expectedNative);
    expect(body.mode).toBe(expectedNative ? 'rust-host' : 'node-direct');
    expect(body.activeSessions).toBe(0);
  });
});
