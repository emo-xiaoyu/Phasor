import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  ComputerActionAuditRecord,
  ComputerUseLayer,
  ComputerUseSettings
} from '@phasor/protocol';
import { LinuxAtSpiComputerDriver } from './linux-driver.js';
import { MacOsSwiftComputerDriver } from './macos-driver.js';
import {
  NativeWin32ComputerDriver,
  resolveNativeWin32ComputerBinary
} from './native-win32-driver.js';
import type {
  ComputerDriver,
  ComputerRegion,
  ComputerUiNodeRef,
  DesktopWindowInfo
} from './types.js';
import { Win32UiaDriver } from './win32-host.js';

export {
  NativeWin32ComputerDriver,
  resolveNativeWin32ComputerBinary
} from './native-win32-driver.js';
export type {
  ComputerDriver,
  ComputerRegion,
  ComputerUiNodeRef,
  DesktopWindowInfo
} from './types.js';

const ALWAYS_DENIED_PROCESSES = new Set([
  '1password',
  'bitwarden',
  'keepass',
  'keepassxc',
  'enpass',
  'credentialuibroker'
]);

const MAX_AUDIT_RECORDS = 100;

export function normalizeProcessName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\.exe$/i, '');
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

export function parseTreeRefsFromText(treeText: string): ComputerUiNodeRef[] {
  const nodes: ComputerUiNodeRef[] = [];
  const rx =
    /\[(u\d+)\]\s+([A-Za-z0-9_]+)\s+"([^"]*)"(?:\s+\(x=(-?\d+),\s*y=(-?\d+),\s*(\d+)x(\d+)\))?/;
  for (const line of treeText.split(/\r?\n/)) {
    const m = rx.exec(line);
    if (!m) continue;
    const width = m[6] ? Number(m[6]) : 0;
    const height = m[7] ? Number(m[7]) : 0;
    const cx = m[4] ? Number(m[4]) : 0;
    const cy = m[5] ? Number(m[5]) : 0;
    nodes.push({
      ref: m[1]!,
      role: m[2]!,
      name: m[3]!,
      bounds: {
        x: Math.round(cx - width / 2),
        y: Math.round(cy - height / 2),
        width,
        height
      }
    });
  }
  return nodes;
}

export function recommendComputerUseLayer(opts: {
  targetUrl?: string;
  processName?: string;
  hasUiRefs?: boolean;
  browserBridgeConnected: boolean;
  settings: ComputerUseSettings;
}): { layer: ComputerUseLayer; reason: string } {
  const proc = normalizeProcessName(opts.processName ?? '');
  const isBrowserProc = ['chrome', 'msedge', 'firefox', 'brave', 'arc', 'safari'].includes(proc);

  if (
    opts.settings.preferBrowserLayer !== false &&
    opts.browserBridgeConnected &&
    (Boolean(opts.targetUrl?.trim()) || isBrowserProc)
  ) {
    return {
      layer: 'L1_browser',
      reason:
        'Use built-in browser DOM/CDP bridge for web targets (faster and more reliable than OS input).'
    };
  }
  if (opts.hasUiRefs !== false) {
    return {
      layer: 'L2_accessibility',
      reason:
        'Inspect UI Automation tree and act by element ref (u1, u2...) before falling back to raw coordinates.'
    };
  }
  return {
    layer: 'L3_vision',
    reason: 'Fall back to window screenshot and coordinate actions for custom-rendered canvases.'
  };
}

export class ComputerUseManager {
  private readonly customDriver: ComputerDriver | null;
  private readonly nativeDriver: NativeWin32ComputerDriver;
  private readonly fallbackDriver: Win32UiaDriver;
  private readonly macDriver: MacOsSwiftComputerDriver;
  private readonly linuxDriver: LinuxAtSpiComputerDriver;
  private readonly capturesDir: string;
  private readonly uiRefCache = new Map<number, Map<string, ComputerUiNodeRef>>();
  private readonly auditRecords: ComputerActionAuditRecord[] = [];
  private windowListCache: {
    driver: ComputerDriver;
    windows: DesktopWindowInfo[];
    expiresAt: number;
  } | null = null;
  private emergencyStopped = false;
  private lastActionAt: number | null = null;

  constructor(dataDir: string, driver?: ComputerDriver) {
    this.capturesDir = path.join(dataDir, 'computer-captures');
    this.customDriver = driver ?? null;
    this.nativeDriver = new NativeWin32ComputerDriver();
    this.fallbackDriver = new Win32UiaDriver();
    this.macDriver = new MacOsSwiftComputerDriver();
    this.linuxDriver = new LinuxAtSpiComputerDriver();
  }

  private resolveDriver(settings?: ComputerUseSettings): ComputerDriver {
    if (this.customDriver) return this.customDriver;
    const pref = settings?.preferredDriver ?? 'auto';
    if (process.platform === 'darwin' || pref === 'macos-swift') {
      return this.macDriver;
    }
    if (process.platform === 'linux' || pref === 'linux-atspi') {
      return this.linuxDriver;
    }
    if (pref === 'powershell-uia') {
      return this.fallbackDriver;
    }
    if (this.nativeDriver.supported) {
      return this.nativeDriver;
    }
    if (pref === 'native-rust') {
      return this.nativeDriver;
    }
    return this.fallbackDriver;
  }

  getActiveDriverName(settings?: ComputerUseSettings): string {
    const drv = this.resolveDriver(settings);
    if (drv.driverName) return drv.driverName;
    if (drv === this.fallbackDriver) return 'powershell-uia';
    return 'custom';
  }

  isSupported(settings?: ComputerUseSettings): boolean {
    return this.resolveDriver(settings).supported;
  }

  isEmergencyStopped(): boolean {
    return this.emergencyStopped;
  }

  isRecentlyActive(windowMs = 15000): boolean {
    return this.lastActionAt !== null && Date.now() - this.lastActionAt < windowMs;
  }

  getStatus(settings?: ComputerUseSettings) {
    return {
      supported: this.isSupported(settings),
      driver: this.getActiveDriverName(settings),
      nativeBinaryAvailable: Boolean(resolveNativeWin32ComputerBinary()),
      emergencyStopped: this.emergencyStopped,
      recentlyActive: this.isRecentlyActive(),
      lastActionAt: this.lastActionAt ? new Date(this.lastActionAt).toISOString() : null,
      auditCount: this.auditRecords.length
    };
  }

  recordAudit(record: ComputerActionAuditRecord): ComputerActionAuditRecord {
    this.auditRecords.unshift(record);
    if (this.auditRecords.length > MAX_AUDIT_RECORDS) {
      this.auditRecords.splice(MAX_AUDIT_RECORDS);
    }
    return record;
  }

  listAuditRecords(limit = 30, taskId?: string): ComputerActionAuditRecord[] {
    const filtered = taskId
      ? this.auditRecords.filter((r) => r.taskId === taskId)
      : this.auditRecords;
    return filtered.slice(0, Math.max(1, Math.min(100, limit)));
  }

  resolveCaptureFile(filename: string): string | null {
    const safeName = path.basename(filename.trim());
    if (
      !safeName ||
      safeName !== filename.trim() ||
      !/^screen_[a-zA-Z0-9_.-]+\.png$/i.test(safeName)
    ) {
      return null;
    }
    const resolved = path.resolve(this.capturesDir, safeName);
    const root = path.resolve(this.capturesDir);
    if (!resolved.startsWith(root + path.sep) && resolved !== root) {
      return null;
    }
    return fs.existsSync(resolved) ? resolved : null;
  }

  triggerEmergencyStop(): void {
    this.emergencyStopped = true;
    this.windowListCache = null;
    this.customDriver?.dispose();
    this.nativeDriver.dispose();
    this.fallbackDriver.dispose();
    this.macDriver.dispose();
    this.linuxDriver.dispose();
  }

  clearEmergencyStop(): void {
    this.emergencyStopped = false;
  }

  private assertReady(settings: ComputerUseSettings): ComputerDriver {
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
    const driver = this.resolveDriver(settings);
    if (!driver.supported) {
      throw new Error(
        `COMPUTER_USE_UNSUPPORTED: Computer control is not supported on ${process.platform}.`
      );
    }
    return driver;
  }

  private async getCachedAllWindows(driver: ComputerDriver): Promise<DesktopWindowInfo[]> {
    const now = Date.now();
    if (
      this.windowListCache &&
      this.windowListCache.driver === driver &&
      this.windowListCache.expiresAt > now
    ) {
      return this.windowListCache.windows;
    }
    const windows = await driver.listWindows(true);
    this.windowListCache = {
      driver,
      windows,
      expiresAt: now + 2000
    };
    return windows;
  }

  async resolveWindowMeta(
    settings: ComputerUseSettings,
    hwnd: number
  ): Promise<DesktopWindowInfo | null> {
    const driver = this.resolveDriver(settings);
    if (!driver.supported) return null;
    const windows = await this.getCachedAllWindows(driver);
    return windows.find((w) => w.hwnd === hwnd) ?? null;
  }

  private async assertWindowAllowed(
    driver: ComputerDriver,
    hwnd: number,
    settings: ComputerUseSettings
  ): Promise<DesktopWindowInfo | null> {
    const windows = await this.getCachedAllWindows(driver);
    const match = windows.find((w) => w.hwnd === hwnd) ?? null;
    if (match && !isProcessAllowed(match.processName, settings)) {
      throw new Error(
        `COMPUTER_USE_BLOCKED_PROCESS: Process "${match.processName}" is blocked by Phasor computer-use policy.`
      );
    }
    return match;
  }

  async listWindows(
    settings: ComputerUseSettings,
    includeMinimized = false
  ): Promise<DesktopWindowInfo[]> {
    const driver = this.assertReady(settings);
    this.lastActionAt = Date.now();
    const windows = await driver.listWindows(includeMinimized);
    if (includeMinimized) {
      this.windowListCache = {
        driver,
        windows,
        expiresAt: Date.now() + 2000
      };
    }
    return windows.filter((w) => isProcessAllowed(w.processName, settings));
  }

  async focusWindow(settings: ComputerUseSettings, hwnd: number): Promise<{ ok: boolean }> {
    const driver = this.assertReady(settings);
    await this.assertWindowAllowed(driver, hwnd, settings);
    this.lastActionAt = Date.now();
    const ok = await driver.focusWindow(hwnd);
    return { ok };
  }

  async getUiTree(settings: ComputerUseSettings, hwnd: number, maxDepth = 5, maxNodes?: number) {
    const driver = this.assertReady(settings);
    await this.assertWindowAllowed(driver, hwnd, settings);
    this.lastActionAt = Date.now();
    const cappedNodes = Math.min(settings.maxUiTreeNodes, maxNodes ?? settings.maxUiTreeNodes);
    const result = await driver.getUiTree(hwnd, maxDepth, cappedNodes);

    const nodes =
      Array.isArray(result.nodes) && result.nodes.length > 0
        ? result.nodes
        : parseTreeRefsFromText(result.treeText);

    const map = new Map<string, ComputerUiNodeRef>();
    for (const node of nodes) {
      map.set(node.ref, node);
    }
    this.uiRefCache.set(hwnd, map);

    return { ...result, nodes };
  }

  async actByRef(
    settings: ComputerUseSettings,
    opts: {
      hwnd: number;
      ref: string;
      action: 'click' | 'type';
      text?: string;
      button?: 'left' | 'right' | 'middle';
      clickCount?: number;
    }
  ): Promise<{
    ok: boolean;
    ref: string;
    x: number;
    y: number;
    invokedInBackground: boolean;
  }> {
    const driver = this.assertReady(settings);
    await this.assertWindowAllowed(driver, opts.hwnd, settings);
    let node = this.uiRefCache.get(opts.hwnd)?.get(opts.ref);
    if (!node) {
      await this.getUiTree(settings, opts.hwnd);
      node = this.uiRefCache.get(opts.hwnd)?.get(opts.ref);
    }
    if (!node) {
      throw new Error(
        `COMPUTER_USE_REF_NOT_FOUND: Element ref "${opts.ref}" not found for hwnd ${opts.hwnd}.`
      );
    }

    const x = Math.round(node.bounds.x + node.bounds.width / 2);
    const y = Math.round(node.bounds.y + node.bounds.height / 2);
    this.lastActionAt = Date.now();

    if (opts.action === 'click') {
      if (
        driver.invokeAtPoint &&
        (opts.button ?? 'left') === 'left' &&
        (opts.clickCount ?? 1) === 1
      ) {
        const invoked = await driver.invokeAtPoint(x, y).catch(() => false);
        if (invoked) {
          return { ok: true, ref: opts.ref, x, y, invokedInBackground: true };
        }
      }
      await driver.focusWindow(opts.hwnd);
      const ok = await driver.click({
        x,
        y,
        button: opts.button ?? 'left',
        clickCount: opts.clickCount ?? 1
      });
      return { ok, ref: opts.ref, x, y, invokedInBackground: false };
    }

    if (driver.setValueAtPoint && typeof opts.text === 'string') {
      const setOk = await driver.setValueAtPoint(x, y, opts.text).catch(() => false);
      if (setOk) {
        return { ok: true, ref: opts.ref, x, y, invokedInBackground: true };
      }
    }

    await driver.focusWindow(opts.hwnd);
    await driver.click({ x, y, button: 'left', clickCount: 1 });
    const ok = await driver.type(opts.text ?? '');
    return { ok, ref: opts.ref, x, y, invokedInBackground: false };
  }

  async screenshot(
    settings: ComputerUseSettings,
    opts?: { hwnd?: number; region?: ComputerRegion }
  ): Promise<{
    filePath: string;
    fileName: string;
    url: string;
    width: number;
    height: number;
    bytes: number;
  }> {
    const driver = this.assertReady(settings);
    if (opts?.hwnd) {
      await this.assertWindowAllowed(driver, opts.hwnd, settings);
    }
    this.lastActionAt = Date.now();
    const raw = await driver.screenshot(opts);
    fs.mkdirSync(this.capturesDir, { recursive: true });
    const fileName = `screen_${Date.now()}_${crypto.randomUUID().slice(0, 6)}.png`;
    const filePath = path.join(this.capturesDir, fileName);
    const buf = Buffer.from(raw.base64, 'base64');
    fs.writeFileSync(filePath, buf);
    return {
      filePath,
      fileName,
      url: `/api/computer/captures/${encodeURIComponent(fileName)}`,
      width: raw.width,
      height: raw.height,
      bytes: buf.length
    };
  }

  async click(
    settings: ComputerUseSettings,
    opts: {
      x: number;
      y: number;
      button?: 'left' | 'right' | 'middle';
      clickCount?: number;
      hwnd?: number;
    }
  ): Promise<{ ok: boolean }> {
    const driver = this.assertReady(settings);
    if (opts.hwnd) {
      await this.assertWindowAllowed(driver, opts.hwnd, settings);
      await driver.focusWindow(opts.hwnd);
    }
    this.lastActionAt = Date.now();
    const ok = await driver.click(opts);
    return { ok };
  }

  async type(
    settings: ComputerUseSettings,
    opts: { text: string; hwnd?: number }
  ): Promise<{ ok: boolean }> {
    const driver = this.assertReady(settings);
    if (opts.hwnd) {
      await this.assertWindowAllowed(driver, opts.hwnd, settings);
      await driver.focusWindow(opts.hwnd);
    }
    this.lastActionAt = Date.now();
    const ok = await driver.type(opts.text);
    return { ok };
  }

  async hotkey(settings: ComputerUseSettings, keys: string[]): Promise<{ ok: boolean }> {
    const driver = this.assertReady(settings);
    this.lastActionAt = Date.now();
    const ok = await driver.hotkey(keys);
    return { ok };
  }

  async scroll(
    settings: ComputerUseSettings,
    opts: { x: number; y: number; deltaY: number }
  ): Promise<{ ok: boolean }> {
    const driver = this.assertReady(settings);
    this.lastActionAt = Date.now();
    const ok = await driver.scroll(opts);
    return { ok };
  }

  async drag(
    settings: ComputerUseSettings,
    opts: { fromX: number; fromY: number; toX: number; toY: number; steps?: number; hwnd?: number }
  ): Promise<{ ok: boolean }> {
    const driver = this.assertReady(settings);
    if (opts.hwnd) {
      await this.assertWindowAllowed(driver, opts.hwnd, settings);
      await driver.focusWindow(opts.hwnd);
    }
    if (!driver.drag) {
      throw new Error('COMPUTER_USE_UNSUPPORTED: Drag is not supported by the active driver.');
    }
    this.lastActionAt = Date.now();
    const ok = await driver.drag(opts);
    return { ok };
  }

  async clipboard(
    settings: ComputerUseSettings,
    opts: { mode: 'get' | 'set'; text?: string }
  ): Promise<{ ok: boolean; text?: string }> {
    const driver = this.assertReady(settings);
    this.lastActionAt = Date.now();
    if (opts.mode === 'get') {
      if (!driver.clipboardGet) {
        throw new Error(
          'COMPUTER_USE_UNSUPPORTED: Clipboard get is not supported by the active driver.'
        );
      }
      const res = await driver.clipboardGet();
      return { ok: true, text: res.text };
    }
    if (!driver.clipboardSet) {
      throw new Error(
        'COMPUTER_USE_UNSUPPORTED: Clipboard set is not supported by the active driver.'
      );
    }
    const res = await driver.clipboardSet(opts.text ?? '');
    return { ok: res.ok };
  }

  dispose(): void {
    this.windowListCache = null;
    this.customDriver?.dispose();
    this.nativeDriver.dispose();
    this.fallbackDriver.dispose();
    this.macDriver.dispose();
    this.linuxDriver.dispose();
  }
}
