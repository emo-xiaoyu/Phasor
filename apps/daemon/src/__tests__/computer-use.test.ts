import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { type ComputerUseSettings, DEFAULT_SETTINGS } from '@phasor/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import { PhasorRuntime } from '../runtime.js';
import { createDaemonApp } from '../server.js';
import {
  type ComputerDriver,
  ComputerUseManager,
  isProcessAllowed
} from '../services/computer-use/index.js';
import { TerminalManager } from '../terminal.js';

const cleanups: Array<() => void> = [];

afterEach(() => {
  while (cleanups.length > 0) {
    try {
      cleanups.pop()?.();
    } catch {
      // Ignore Windows cleanup race
    }
  }
});

function createTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  cleanups.push(() => {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    } catch {
      // Ignore cleanup race
    }
  });
  return dir;
}

function createMockDriver(): ComputerDriver & { disposedCount: number } {
  const tinyPng =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const driver: ComputerDriver & { disposedCount: number } = {
    supported: true,
    disposedCount: 0,
    async listWindows() {
      return [
        {
          hwnd: 1001,
          pid: 10,
          processName: 'notepad',
          title: 'Notes - Notepad',
          bounds: { x: 0, y: 0, width: 800, height: 600 },
          isForeground: true,
          isMinimized: false
        },
        {
          hwnd: 1002,
          pid: 20,
          processName: '1Password.exe',
          title: '1Password Vault',
          bounds: { x: 100, y: 100, width: 500, height: 500 },
          isForeground: false,
          isMinimized: false
        }
      ];
    },
    async focusWindow() {
      return true;
    },
    async getUiTree(hwnd) {
      return {
        hwnd,
        windowTitle: 'Notes - Notepad',
        nodeCount: 2,
        treeText: '[u1] Window "Notes - Notepad"\n  [u2] Edit "Text Editor" (x=400, y=300, 780x540)'
      };
    },
    async screenshot() {
      return { base64: tinyPng, width: 800, height: 600, scaleFactor: 1 };
    },
    async click() {
      return true;
    },
    async type() {
      return true;
    },
    async hotkey() {
      return true;
    },
    async scroll() {
      return true;
    },
    dispose() {
      driver.disposedCount += 1;
    }
  };
  return driver;
}

describe('Phasor Computer Control & Safety Guardrails', () => {
  it('enforces always-denied password managers, denylist, and allowlist modes', () => {
    const denySettings: ComputerUseSettings = {
      ...DEFAULT_SETTINGS.computerUse,
      enabled: true,
      accessMode: 'denylist',
      deniedProcesses: ['custom-secret']
    };
    expect(isProcessAllowed('notepad.exe', denySettings)).toBe(true);
    expect(isProcessAllowed('1Password.exe', denySettings)).toBe(false);
    expect(isProcessAllowed('bitwarden', denySettings)).toBe(false);
    expect(isProcessAllowed('custom-secret.exe', denySettings)).toBe(false);

    const allowSettings: ComputerUseSettings = {
      ...DEFAULT_SETTINGS.computerUse,
      enabled: true,
      accessMode: 'allowlist',
      allowedProcesses: ['chrome', 'code']
    };
    expect(isProcessAllowed('chrome.exe', allowSettings)).toBe(true);
    expect(isProcessAllowed('notepad.exe', allowSettings)).toBe(false);
    // Always-denied overrides allowlist
    expect(
      isProcessAllowed('1password', { ...allowSettings, allowedProcesses: ['1password'] })
    ).toBe(false);
  });

  it('enforces disabled gate, process blocking, screenshot persistence, and emergency stop', async () => {
    const dataDir = createTempDir('phasor-cu-mgr-');
    const driver = createMockDriver();
    const mgr = new ComputerUseManager(dataDir, driver);

    // Disabled by default
    await expect(mgr.listWindows(DEFAULT_SETTINGS.computerUse)).rejects.toThrow(
      /COMPUTER_USE_DISABLED/
    );

    const enabledSettings: ComputerUseSettings = {
      ...DEFAULT_SETTINGS.computerUse,
      enabled: true
    };

    // Filters blocked windows automatically
    const windows = await mgr.listWindows(enabledSettings);
    expect(windows.map((w) => w.processName)).toEqual(['notepad']);

    // Direct access to blocked window is rejected
    await expect(mgr.focusWindow(enabledSettings, 1002)).rejects.toThrow(
      /COMPUTER_USE_BLOCKED_PROCESS/
    );

    // Allowed window UI tree & screenshot succeed
    const tree = await mgr.getUiTree(enabledSettings, 1001);
    expect(tree.nodeCount).toBe(2);

    const shot = await mgr.screenshot(enabledSettings, { hwnd: 1001 });
    expect(fs.existsSync(shot.filePath)).toBe(true);
    expect(shot.bytes).toBeGreaterThan(20);

    // Emergency Stop disposes driver and locks all actions
    mgr.triggerEmergencyStop();
    expect(driver.disposedCount).toBe(1);
    expect(mgr.isEmergencyStopped()).toBe(true);
    await expect(mgr.listWindows(enabledSettings)).rejects.toThrow(
      /COMPUTER_USE_EMERGENCY_STOPPED/
    );

    // Clearing emergency stop unlocks control
    mgr.clearEmergencyStop();
    expect(mgr.isEmergencyStopped()).toBe(false);
    const resumed = await mgr.listWindows(enabledSettings);
    expect(resumed.length).toBe(1);
  });

  it('serves computer-use HTTP guard endpoints and live skill guide', async () => {
    const dataDir = createTempDir('phasor-cu-app-');
    const runtime = new PhasorRuntime(dataDir);
    const terminals = new TerminalManager();
    const app = createDaemonApp({
      runtime,
      terminals,
      host: '127.0.0.1',
      port: 4318,
      dataDir
    });
    cleanups.push(() => {
      terminals.closeAll();
      runtime.dispose();
    });

    const stRes = await app.request('/api/computer/status');
    expect(stRes.status).toBe(200);
    const st = (await stRes.json()) as { enabled: boolean; emergencyStopped: boolean };
    expect(st.enabled).toBe(false);
    expect(st.emergencyStopped).toBe(false);

    // Disabled by default -> 403
    const winRes = await app.request('/api/computer/windows');
    expect(winRes.status).toBe(403);

    // Trigger & clear emergency stop via HTTP
    const stopRes = await app.request('/api/computer/emergency-stop', { method: 'POST' });
    expect(stopRes.status).toBe(200);
    expect(((await stopRes.json()) as { emergencyStopped: boolean }).emergencyStopped).toBe(true);

    const resumeRes = await app.request('/api/computer/resume', { method: 'POST' });
    expect(resumeRes.status).toBe(200);
    expect(((await resumeRes.json()) as { emergencyStopped: boolean }).emergencyStopped).toBe(
      false
    );

    // Live skill guide reflects policy
    const guideRes = await app.request('/api/skills/builtin/phasor-computer/guide');
    expect(guideRes.status).toBe(200);
    expect(await guideRes.text()).toContain('Computer control enabled: `false`');
  });

  it('supports L2 actByRef, layered routeHint, audit capture security, and mobile device registry', async () => {
    const dataDir = createTempDir('phasor-cu-phase6-');
    const mockDriver = createMockDriver();
    let invokedPoint: { x: number; y: number } | null = null;
    mockDriver.invokeAtPoint = async (x, y) => {
      invokedPoint = { x, y };
      return true;
    };

    const mgr = new ComputerUseManager(dataDir, mockDriver);
    const enabledSettings: ComputerUseSettings = {
      ...DEFAULT_SETTINGS.computerUse,
      enabled: true
    };

    const tree = await mgr.getUiTree(enabledSettings, 1001);
    expect(tree.nodes.length).toBe(2);
    expect(tree.nodes[1]?.ref).toBe('u2');

    const actRes = await mgr.actByRef(enabledSettings, {
      hwnd: 1001,
      ref: 'u2',
      action: 'click'
    });
    expect(actRes.ok).toBe(true);
    expect(actRes.invokedInBackground).toBe(true);
    expect(invokedPoint).toEqual({ x: 400, y: 300 });

    // Path traversal capture lookup must be rejected
    expect(mgr.resolveCaptureFile('../state.json')).toBeNull();
    expect(mgr.resolveCaptureFile('..\\state.json')).toBeNull();

    // HTTP routes for route-hint, audit, and mobile device registration
    const runtime = new PhasorRuntime(dataDir);
    const terminals = new TerminalManager();
    const app = createDaemonApp({
      runtime,
      terminals,
      host: '127.0.0.1',
      port: 4318,
      dataDir
    });
    cleanups.push(() => {
      terminals.closeAll();
      runtime.dispose();
    });

    const routeRes = await app.request('/api/computer/route-hint', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ processName: 'notepad', hasUiRefs: true })
    });
    expect(routeRes.status).toBe(200);
    expect(((await routeRes.json()) as { layer: string }).layer).toBe('L2_accessibility');

    const regRes = await app.request('/api/mobile/devices/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceId: 'pixel-9',
        platform: 'android',
        deviceName: 'Pixel 9 Pro',
        pushToken: 'fcm-token-xyz'
      })
    });
    expect(regRes.status).toBe(201);

    const listRes = await app.request('/api/mobile/devices');
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as { devices: Array<{ deviceId: string }> };
    expect(listBody.devices.map((d) => d.deviceId)).toEqual(['pixel-9']);
  });
});
