import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { ComputerUseSettings } from '@phasor/protocol';
import type { ComputerDriver, ComputerRegion, DesktopWindowInfo } from './types.js';
import { Win32UiaDriver } from './win32-host.js';

export type { ComputerDriver, ComputerRegion, DesktopWindowInfo } from './types.js';

const ALWAYS_DENIED_PROCESSES = new Set([
  '1password',
  'bitwarden',
  'keepass',
  'keepassxc',
  'enpass',
  'credentialuibroker'
]);

export function normalizeProcessName(raw: string): string {
  return raw.trim().toLowerCase().replace(/\.exe$/i, '');
}

export function isProcessAllowed(processName: string, settings: ComputerUseSettings): boolean {
  const norm = normalizeProcessName(processName);
  if (!norm) return true;
  if (ALWAYS_DENIED_PROCESSES.has(norm)) return false;

  const denied = new Set(settings.deniedProcesses.map(normalizeProcessName));
  if (denied.has(norm)) return false;

  if (settings.accessMode === 'allowlist') {
    const allowed = new Set(settings.allowedProcesses.map(normalizeProcessName));
    return allowed.has(norm);
  }
  return true;
}

export class ComputerUseManager {
  private readonly driver: ComputerDriver;
  private readonly capturesDir: string;
  private emergencyStopped = false;
  private lastActionAt: number | null = null;

  constructor(dataDir: string, driver?: ComputerDriver) {
    this.capturesDir = path.join(dataDir, 'computer-captures');
    this.driver = driver ?? new Win32UiaDriver();
  }

  isSupported(): boolean {
    return this.driver.supported;
  }

  isEmergencyStopped(): boolean {
    return this.emergencyStopped;
  }

  isRecentlyActive(windowMs = 15000): boolean {
    return this.lastActionAt !== null && Date.now() - this.lastActionAt < windowMs;
  }

  getStatus() {
    return {
      supported: this.driver.supported,
      emergencyStopped: this.emergencyStopped,
      recentlyActive: this.isRecentlyActive(),
      lastActionAt: this.lastActionAt ? new Date(this.lastActionAt).toISOString() : null
    };
  }

  triggerEmergencyStop(): void {
    this.emergencyStopped = true;
    this.driver.dispose();
  }

  clearEmergencyStop(): void {
    this.emergencyStopped = false;
  }

  private assertReady(settings: ComputerUseSettings): void {
    if (!this.driver.supported) {
      throw new Error(`COMPUTER_USE_UNSUPPORTED: Computer control is not supported on ${process.platform}.`);
    }
    if (!settings.enabled) {
      throw new Error(
        'COMPUTER_USE_DISABLED: Computer control is disabled by default. Enable it in Phasor Settings first.'
      );
    }
    if (this.emergencyStopped) {
      throw new Error(
        'COMPUTER_USE_EMERGENCY_STOPPED: Computer control is locked by Emergency Stop. Resume it in Phasor Settings.'
      );
    }
  }

  private async assertWindowAllowed(hwnd: number, settings: ComputerUseSettings): Promise<void> {
    const windows = await this.driver.listWindows(true);
    const match = windows.find((w) => w.hwnd === hwnd);
    if (match && !isProcessAllowed(match.processName, settings)) {
      throw new Error(
        `COMPUTER_USE_BLOCKED_PROCESS: Process "${match.processName}" is blocked by Phasor computer-use policy.`
      );
    }
  }

  async listWindows(settings: ComputerUseSettings, includeMinimized = false): Promise<DesktopWindowInfo[]> {
    this.assertReady(settings);
    this.lastActionAt = Date.now();
    const windows = await this.driver.listWindows(includeMinimized);
    return windows.filter((w) => isProcessAllowed(w.processName, settings));
  }

  async focusWindow(settings: ComputerUseSettings, hwnd: number): Promise<{ ok: boolean }> {
    this.assertReady(settings);
    await this.assertWindowAllowed(hwnd, settings);
    this.lastActionAt = Date.now();
    const ok = await this.driver.focusWindow(hwnd);
    return { ok };
  }

  async getUiTree(
    settings: ComputerUseSettings,
    hwnd: number,
    maxDepth = 5,
    maxNodes?: number
  ) {
    this.assertReady(settings);
    await this.assertWindowAllowed(hwnd, settings);
    this.lastActionAt = Date.now();
    const cappedNodes = Math.min(settings.maxUiTreeNodes, maxNodes ?? settings.maxUiTreeNodes);
    return await this.driver.getUiTree(hwnd, maxDepth, cappedNodes);
  }

  async screenshot(
    settings: ComputerUseSettings,
    opts?: { hwnd?: number; region?: ComputerRegion }
  ): Promise<{ filePath: string; width: number; height: number; bytes: number }> {
    this.assertReady(settings);
    if (opts?.hwnd) {
      await this.assertWindowAllowed(opts.hwnd, settings);
    }
    this.lastActionAt = Date.now();
    const raw = await this.driver.screenshot(opts);
    fs.mkdirSync(this.capturesDir, { recursive: true });
    const filePath = path.join(
      this.capturesDir,
      `screen_${Date.now()}_${crypto.randomUUID().slice(0, 6)}.png`
    );
    const buf = Buffer.from(raw.base64, 'base64');
    fs.writeFileSync(filePath, buf);
    return {
      filePath,
      width: raw.width,
      height: raw.height,
      bytes: buf.length
    };
  }

  async click(
    settings: ComputerUseSettings,
    opts: { x: number; y: number; button?: 'left' | 'right' | 'middle'; clickCount?: number; hwnd?: number }
  ): Promise<{ ok: boolean }> {
    this.assertReady(settings);
    if (opts.hwnd) {
      await this.assertWindowAllowed(opts.hwnd, settings);
      await this.driver.focusWindow(opts.hwnd);
    }
    this.lastActionAt = Date.now();
    const ok = await this.driver.click(opts);
    return { ok };
  }

  async type(settings: ComputerUseSettings, opts: { text: string; hwnd?: number }): Promise<{ ok: boolean }> {
    this.assertReady(settings);
    if (opts.hwnd) {
      await this.assertWindowAllowed(opts.hwnd, settings);
      await this.driver.focusWindow(opts.hwnd);
    }
    this.lastActionAt = Date.now();
    const ok = await this.driver.type(opts.text);
    return { ok };
  }

  async hotkey(settings: ComputerUseSettings, keys: string[]): Promise<{ ok: boolean }> {
    this.assertReady(settings);
    this.lastActionAt = Date.now();
    const ok = await this.driver.hotkey(keys);
    return { ok };
  }

  async scroll(
    settings: ComputerUseSettings,
    opts: { x: number; y: number; deltaY: number }
  ): Promise<{ ok: boolean }> {
    this.assertReady(settings);
    this.lastActionAt = Date.now();
    const ok = await this.driver.scroll(opts);
    return { ok };
  }

  dispose(): void {
    this.driver.dispose();
  }
}
