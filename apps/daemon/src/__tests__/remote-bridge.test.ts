import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { PhasorRuntime } from '../runtime.js';
import { createDaemonApp } from '../server.js';
import {
  buildSshTargetId,
  buildSshTunnelArgs,
  buildWslTargetId,
  RemoteBridgeManager,
  shellQuotePosix,
  windowsPathToWslPath
} from '../services/remote-bridge.js';
import { TerminalManager } from '../terminal.js';

const cleanups: Array<() => void> = [];

afterEach(() => {
  while (cleanups.length > 0) {
    cleanups.pop()?.();
  }
});

describe('remote bridge helpers', () => {
  it('converts Windows drive paths to WSL /mnt paths', () => {
    expect(windowsPathToWslPath('D:\\Phasor\\apps\\daemon\\dist\\index.js')).toBe(
      '/mnt/d/Phasor/apps/daemon/dist/index.js'
    );
    expect(windowsPathToWslPath('c:/Users/dev/project')).toBe('/mnt/c/Users/dev/project');
    expect(windowsPathToWslPath('/usr/local/bin/node')).toBeNull();
  });

  it('quotes POSIX shell arguments safely', () => {
    expect(shellQuotePosix('/mnt/d/My Files/index.js')).toBe("'/mnt/d/My Files/index.js'");
    expect(shellQuotePosix("it's/a/path")).toBe("'it'\\''s/a/path'");
  });

  it('builds OpenSSH local port-forwarding tunnel arguments', () => {
    const args = buildSshTunnelArgs({
      host: '10.0.0.12',
      port: 2222,
      user: 'ubuntu',
      identityFile: '~/.ssh/id_ed25519',
      localPort: 4340,
      remotePort: 4318
    });
    expect(args).toContain('-N');
    expect(args).toContain('-T');
    expect(args).toContain('ExitOnForwardFailure=yes');
    expect(args).toContain('127.0.0.1:4340:127.0.0.1:4318');
    expect(args).toContain('-p');
    expect(args).toContain('2222');
    expect(args).toContain('-i');
    expect(args).toContain('~/.ssh/id_ed25519');
    expect(args[args.length - 1]).toBe('ubuntu@10.0.0.12');
  });
});

describe('RemoteBridgeManager & daemon target routes', () => {
  it('builds available targets from local, WSL distros, and enabled SSH profiles', () => {
    const bridge = new RemoteBridgeManager({
      host: '127.0.0.1',
      port: 4318,
      url: 'http://127.0.0.1:4318',
      pid: process.pid
    });

    const targets = bridge.buildAvailableTargets(
      [{ name: 'Ubuntu-24.04', state: 'Running', version: '2', isDefault: true }],
      [
        {
          id: 'prod-1',
          name: 'Prod Linux',
          host: '10.0.0.8',
          port: 22,
          user: 'deploy',
          identityFile: '',
          remoteWorkspacePath: '/srv/app',
          remoteDaemonPort: 4318,
          remoteDaemonCommand: '',
          autoBootstrap: true,
          enabled: true
        },
        {
          id: 'disabled-1',
          name: 'Disabled Box',
          host: '10.0.0.9',
          port: 22,
          user: 'deploy',
          identityFile: '',
          remoteWorkspacePath: '~',
          remoteDaemonPort: 4318,
          remoteDaemonCommand: '',
          autoBootstrap: true,
          enabled: false
        }
      ]
    );

    expect(targets.map((t) => t.target.id)).toEqual([
      'local',
      buildWslTargetId('Ubuntu-24.04'),
      buildSshTargetId('prod-1')
    ]);
    expect(targets[0].state.status).toBe('connected');
    expect(targets[1].target.kind).toBe('wsl');
    expect(targets[2].target.kind).toBe('ssh');
    bridge.disposeAll();
  });

  it('serves /api/health metadata and /api/remote/targets endpoints', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-remote-test-'));
    const runtime = new PhasorRuntime(dataDir);
    const terminals = new TerminalManager();
    const remoteBridge = new RemoteBridgeManager({
      host: '127.0.0.1',
      port: 4318,
      url: 'http://127.0.0.1:4318',
      pid: process.pid
    });
    const app = createDaemonApp({
      runtime,
      terminals,
      host: '127.0.0.1',
      port: 4318,
      dataDir,
      remoteBridge
    });
    cleanups.push(() => {
      remoteBridge.disposeAll();
      terminals.closeAll();
      runtime.dispose();
      fs.rmSync(dataDir, { recursive: true, force: true });
    });

    const healthRes = await app.request('/api/health');
    expect(healthRes.status).toBe(200);
    const health = (await healthRes.json()) as {
      ok: boolean;
      platform: string;
      hostname: string;
    };
    expect(health.ok).toBe(true);
    expect(health.platform).toBe(process.platform);
    expect(typeof health.hostname).toBe('string');

    const listRes = await app.request('/api/remote/targets');
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      activeTargetId: string;
      targets: Array<{ target: { id: string } }>;
    };
    expect(listBody.activeTargetId).toBe('local');
    expect(listBody.targets.some((t) => t.target.id === 'local')).toBe(true);

    const selectLocal = await app.request('/api/remote/targets/select', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetId: 'local' })
    });
    expect(selectLocal.status).toBe(200);

    const selectMissing = await app.request('/api/remote/targets/select', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetId: 'ssh:nonexistent' })
    });
    expect(selectMissing.status).toBe(400);
  });
});
