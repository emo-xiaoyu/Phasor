import path from 'node:path';
import { BrowserWindow, screen, shell } from 'electron';

export interface MiniHudDesktopConfig {
  visibility: 'on-minimize' | 'always' | 'off';
  edge: 'left' | 'right' | 'top' | 'bottom';
  edgeOffsetPercent: number;
  formFactor: string;
  displayId?: number | null;
  scale?: number;
  agentCount?: number;
}

export interface MiniHudBoundsSizing {
  scale?: number;
  agentCount?: number;
}

export interface MiniHudDisplayWorkArea {
  id: number;
  label?: string;
  workArea: { x: number; y: number; width: number; height: number };
}

export interface MiniHudSnapResult {
  displayId: number;
  edge: MiniHudDesktopConfig['edge'];
  edgeOffsetPercent: number;
}

export interface MiniHudDisplayOption {
  id: number;
  label: string;
  primary: boolean;
  width: number;
  height: number;
}

const DEFAULT_CONFIG: MiniHudDesktopConfig = {
  visibility: 'on-minimize',
  edge: 'right',
  edgeOffsetPercent: 50,
  formFactor: 'edge-capsule',
  displayId: null,
  scale: 100,
  agentCount: 6
};

export function computeMiniHudBounds(
  workArea: { x: number; y: number; width: number; height: number },
  edge: MiniHudDesktopConfig['edge'],
  edgeOffsetPercent: number,
  sizing?: MiniHudBoundsSizing
): { x: number; y: number; width: number; height: number } {
  const pct =
    Math.max(5, Math.min(95, Number.isFinite(edgeOffsetPercent) ? edgeOffsetPercent : 50)) / 100;
  const isVertical = edge === 'left' || edge === 'right';
  const scale =
    typeof sizing?.scale === 'number' && Number.isFinite(sizing.scale)
      ? Math.max(80, Math.min(140, sizing.scale))
      : 100;
  const agentCount =
    typeof sizing?.agentCount === 'number' && Number.isFinite(sizing.agentCount)
      ? Math.max(1, Math.min(20, Math.round(sizing.agentCount)))
      : 6;

  // Keep default 640x660 / 820x620 footprint for standard configs; expand gracefully for large rosters or scale
  const extraAgents = Math.max(0, agentCount - 7);
  const scaleBump = scale > 105 ? Math.round(((scale - 105) / 35) * 90) : 0;
  const targetWidth = isVertical
    ? 640 + Math.min(60, Math.round(scaleBump * 0.5))
    : 820 + Math.min(140, extraAgents * 26 + scaleBump);
  const targetHeight = isVertical
    ? 660 + Math.min(160, extraAgents * 28 + scaleBump)
    : 620 + Math.min(80, Math.round(scaleBump * 0.6));

  const width = Math.min(targetWidth, workArea.width);
  const height = Math.min(targetHeight, workArea.height);

  if (edge === 'right') {
    const x = workArea.x + workArea.width - width;
    const rawY = workArea.y + Math.round(workArea.height * pct - height / 2);
    const y = Math.max(workArea.y, Math.min(workArea.y + workArea.height - height, rawY));
    return { x, y, width, height };
  }
  if (edge === 'left') {
    const x = workArea.x;
    const rawY = workArea.y + Math.round(workArea.height * pct - height / 2);
    const y = Math.max(workArea.y, Math.min(workArea.y + workArea.height - height, rawY));
    return { x, y, width, height };
  }
  if (edge === 'top') {
    const y = workArea.y;
    const rawX = workArea.x + Math.round(workArea.width * pct - width / 2);
    const x = Math.max(workArea.x, Math.min(workArea.x + workArea.width - width, rawX));
    return { x, y, width, height };
  }
  const y = workArea.y + workArea.height - height;
  const rawX = workArea.x + Math.round(workArea.width * pct - width / 2);
  const x = Math.max(workArea.x, Math.min(workArea.x + workArea.width - width, rawX));
  return { x, y, width, height };
}

function pointDistanceToRect(
  px: number,
  py: number,
  rect: { x: number; y: number; width: number; height: number }
): number {
  const dx = Math.max(rect.x - px, 0, px - (rect.x + rect.width));
  const dy = Math.max(rect.y - py, 0, py - (rect.y + rect.height));
  return Math.hypot(dx, dy);
}

/**
 * Snap a screen-space drag pointer to the nearest monitor and screen edge with gentle
 * hysteresis so sliding along the current edge stays steady while pulling inward or
 * across monitors cleanly switches edge/display.
 */
export function snapMiniHudPointerToEdge(
  cursorX: number,
  cursorY: number,
  currentEdge: MiniHudDesktopConfig['edge'],
  currentDisplayId: number | null,
  displays: MiniHudDisplayWorkArea[]
): MiniHudSnapResult {
  const list =
    displays.length > 0
      ? displays
      : [{ id: 0, workArea: { x: 0, y: 0, width: 1920, height: 1040 } }];
  let target = list.find(
    (d) =>
      cursorX >= d.workArea.x &&
      cursorX <= d.workArea.x + d.workArea.width &&
      cursorY >= d.workArea.y &&
      cursorY <= d.workArea.y + d.workArea.height
  );
  if (!target) {
    target = list.reduce((best, item) =>
      pointDistanceToRect(cursorX, cursorY, item.workArea) <
      pointDistanceToRect(cursorX, cursorY, best.workArea)
        ? item
        : best
    );
  }

  const wa = target.workArea;
  const distances: Record<MiniHudDesktopConfig['edge'], number> = {
    left: Math.max(0, cursorX - wa.x),
    right: Math.max(0, wa.x + wa.width - cursorX),
    top: Math.max(0, cursorY - wa.y),
    bottom: Math.max(0, wa.y + wa.height - cursorY)
  };

  const edges: MiniHudDesktopConfig['edge'][] = ['left', 'right', 'top', 'bottom'];
  let nearestEdge: MiniHudDesktopConfig['edge'] = edges[0]!;
  for (const e of edges) {
    if (distances[e] < distances[nearestEdge]) {
      nearestEdge = e;
    }
  }

  const switchedDisplay = currentDisplayId !== null && target.id !== currentDisplayId;
  let nextEdge: MiniHudDesktopConfig['edge'] = currentEdge;
  if (switchedDisplay) {
    nextEdge = nearestEdge;
  } else if (nearestEdge !== currentEdge) {
    const distCur = distances[currentEdge];
    const distNear = distances[nearestEdge];
    if (distCur > 150 || (distNear < 72 && distCur > 96)) {
      nextEdge = nearestEdge;
    }
  }

  const rawPct =
    nextEdge === 'left' || nextEdge === 'right'
      ? ((cursorY - wa.y) / Math.max(1, wa.height)) * 100
      : ((cursorX - wa.x) / Math.max(1, wa.width)) * 100;
  const edgeOffsetPercent = Math.max(8, Math.min(92, Math.round(rawPct)));

  return {
    displayId: target.id,
    edge: nextEdge,
    edgeOffsetPercent
  };
}

export class MiniHudWindowController {
  private hudWindow: BrowserWindow | null = null;
  private ensureWindowPromise: Promise<BrowserWindow | null> | null = null;
  private config: MiniHudDesktopConfig = { ...DEFAULT_CONFIG };
  private baseUrl: string | null = null;
  private mainHiddenOrMinimized = false;
  private previewForced = false;
  private disposed = false;
  private lastBounds: { x: number; y: number; width: number; height: number } | null = null;
  private screenListenerAttached = false;
  private readonly onDisplayChanged = () => {
    this.reposition();
  };

  setBaseUrl(url: string): void {
    this.baseUrl = url;
    void this.syncVisibility();
  }

  updateConfig(partial: Partial<MiniHudDesktopConfig>): void {
    const nextEdge =
      partial.edge === 'left' ||
      partial.edge === 'right' ||
      partial.edge === 'top' ||
      partial.edge === 'bottom'
        ? partial.edge
        : this.config.edge;
    const nextVis =
      partial.visibility === 'on-minimize' ||
      partial.visibility === 'always' ||
      partial.visibility === 'off'
        ? partial.visibility
        : this.config.visibility;
    const nextOffset =
      typeof partial.edgeOffsetPercent === 'number' && Number.isFinite(partial.edgeOffsetPercent)
        ? Math.max(0, Math.min(100, partial.edgeOffsetPercent))
        : this.config.edgeOffsetPercent;
    const nextForm =
      typeof partial.formFactor === 'string' && partial.formFactor.trim()
        ? partial.formFactor.trim()
        : this.config.formFactor;
    const nextDisplayId =
      partial.displayId === null
        ? null
        : typeof partial.displayId === 'number' && Number.isFinite(partial.displayId)
          ? Math.round(partial.displayId)
          : this.config.displayId;
    const nextScale =
      typeof partial.scale === 'number' && Number.isFinite(partial.scale)
        ? Math.max(80, Math.min(140, partial.scale))
        : this.config.scale;
    const nextAgentCount =
      typeof partial.agentCount === 'number' && Number.isFinite(partial.agentCount)
        ? Math.max(1, Math.min(20, Math.round(partial.agentCount)))
        : this.config.agentCount;

    this.config = {
      visibility: nextVis,
      edge: nextEdge,
      edgeOffsetPercent: nextOffset,
      formFactor: nextForm,
      displayId: nextDisplayId,
      scale: nextScale,
      agentCount: nextAgentCount
    };
    if (nextVis === 'off') {
      this.previewForced = false;
    }
    this.reposition();
    void this.syncVisibility();
  }

  private queryDisplays(): MiniHudDisplayWorkArea[] {
    try {
      const all = screen.getAllDisplays?.() ?? [];
      if (all.length > 0) {
        return all.map((d, idx) => ({
          id: typeof d.id === 'number' ? d.id : idx,
          label: (d as { label?: string }).label,
          workArea: d.workArea
        }));
      }
      const primary = screen.getPrimaryDisplay();
      return [
        {
          id: typeof primary.id === 'number' ? primary.id : 0,
          label: (primary as { label?: string }).label,
          workArea: primary.workArea
        }
      ];
    } catch {
      return [{ id: 0, workArea: { x: 0, y: 0, width: 1920, height: 1040 } }];
    }
  }

  private resolveTargetDisplay(): MiniHudDisplayWorkArea {
    const displays = this.queryDisplays();
    if (typeof this.config.displayId === 'number') {
      const matched = displays.find((d) => d.id === this.config.displayId);
      if (matched) return matched;
    }
    try {
      const primary = screen.getPrimaryDisplay();
      return {
        id: typeof primary.id === 'number' ? primary.id : (displays[0]?.id ?? 0),
        label: (primary as { label?: string }).label,
        workArea: primary.workArea
      };
    } catch {
      return displays[0]!;
    }
  }

  listDisplays(): MiniHudDisplayOption[] {
    try {
      const primary = screen.getPrimaryDisplay();
      const primaryId = typeof primary.id === 'number' ? primary.id : null;
      const all = this.queryDisplays();
      return all.map((d, idx) => ({
        id: d.id,
        label: d.label?.trim() || `Display ${idx + 1}`,
        primary: primaryId !== null ? d.id === primaryId : idx === 0,
        width: d.workArea.width,
        height: d.workArea.height
      }));
    } catch {
      return [];
    }
  }

  dragToScreenPoint(screenX: number, screenY: number): MiniHudSnapResult {
    const displays = this.queryDisplays();
    const snapped = snapMiniHudPointerToEdge(
      screenX,
      screenY,
      this.config.edge,
      this.config.displayId ?? null,
      displays
    );
    const changed =
      snapped.edge !== this.config.edge ||
      snapped.edgeOffsetPercent !== this.config.edgeOffsetPercent ||
      snapped.displayId !== this.config.displayId;
    if (changed) {
      this.config = {
        ...this.config,
        edge: snapped.edge,
        edgeOffsetPercent: snapped.edgeOffsetPercent,
        displayId: snapped.displayId
      };
      this.reposition();
    }
    return snapped;
  }

  setMainWindowHiddenOrMinimized(hiddenOrMinimized: boolean): void {
    this.mainHiddenOrMinimized = hiddenOrMinimized;
    if (!hiddenOrMinimized && this.config.visibility === 'on-minimize' && !this.previewForced) {
      this.hide();
      return;
    }
    void this.syncVisibility();
  }

  async togglePreview(force?: boolean): Promise<{ visible: boolean }> {
    const next = typeof force === 'boolean' ? force : !this.isVisible();
    this.previewForced = next;
    if (next) {
      await this.show();
    } else {
      await this.syncVisibility();
    }
    return { visible: this.isVisible() };
  }

  async triggerHotkey(): Promise<{ visible: boolean }> {
    if (!this.isVisible()) {
      this.previewForced = true;
      await this.show();
    }
    if (this.hudWindow && !this.hudWindow.isDestroyed()) {
      try {
        this.hudWindow.webContents.send('phasor:mini-hud-hotkey-triggered');
      } catch {
        // Ignore if renderer not ready
      }
    }
    return { visible: this.isVisible() };
  }

  isVisible(): boolean {
    return Boolean(this.hudWindow && !this.hudWindow.isDestroyed() && this.hudWindow.isVisible());
  }

  setIgnoreMouseEvents(ignore: boolean, forward = true): void {
    if (!this.hudWindow || this.hudWindow.isDestroyed()) return;
    try {
      this.hudWindow.setIgnoreMouseEvents(
        ignore,
        ignore && forward ? { forward: true } : undefined
      );
    } catch {
      // Ignore unsupported platform option errors
    }
  }

  setFocusable(focusable: boolean): void {
    if (!this.hudWindow || this.hudWindow.isDestroyed()) return;
    try {
      this.hudWindow.setFocusable(focusable);
      if (focusable) {
        this.hudWindow.focus();
      } else {
        this.hudWindow.blur();
      }
    } catch {
      // Ignore focus transition errors
    }
  }

  private applyBounds(bounds: { x: number; y: number; width: number; height: number }): void {
    if (!this.hudWindow || this.hudWindow.isDestroyed()) return;
    const prev = this.lastBounds;
    if (
      prev &&
      prev.x === bounds.x &&
      prev.y === bounds.y &&
      prev.width === bounds.width &&
      prev.height === bounds.height
    ) {
      return;
    }

    const sizeChanged = !prev || prev.width !== bounds.width || prev.height !== bounds.height;
    if (!sizeChanged && typeof this.hudWindow.setPosition === 'function') {
      this.hudWindow.setPosition(bounds.x, bounds.y, false);
    } else {
      // Temporarily allow programmatic bounds resize on Windows when size or edge orientation changes
      this.hudWindow.setResizable(true);
      this.hudWindow.setBounds(bounds, false);
      this.hudWindow.setResizable(false);
    }
    this.lastBounds = { ...bounds };
  }

  reposition(): void {
    if (!this.hudWindow || this.hudWindow.isDestroyed()) return;
    try {
      const display = this.resolveTargetDisplay();
      const bounds = computeMiniHudBounds(
        display.workArea,
        this.config.edge,
        this.config.edgeOffsetPercent,
        { scale: this.config.scale, agentCount: this.config.agentCount }
      );
      this.applyBounds(bounds);
    } catch {
      // Ignore display query errors during shutdown
    }
  }

  private attachScreenListeners(): void {
    if (this.screenListenerAttached) return;
    try {
      screen.on?.('display-added', this.onDisplayChanged);
      screen.on?.('display-removed', this.onDisplayChanged);
      screen.on?.('display-metrics-changed', this.onDisplayChanged);
      this.screenListenerAttached = true;
    } catch {
      // Ignore unsupported screen events
    }
  }

  private detachScreenListeners(): void {
    if (!this.screenListenerAttached) return;
    try {
      screen.removeListener?.('display-added', this.onDisplayChanged);
      screen.removeListener?.('display-removed', this.onDisplayChanged);
      screen.removeListener?.('display-metrics-changed', this.onDisplayChanged);
    } catch {
      // Ignore cleanup errors
    }
    this.screenListenerAttached = false;
  }

  private notifyVisibility(visible: boolean): void {
    if (!this.hudWindow || this.hudWindow.isDestroyed()) return;
    try {
      this.hudWindow.webContents.send('phasor:mini-hud-visibility', visible);
    } catch {
      // Ignore send errors when renderer is still loading
    }
  }

  private shouldBeVisible(): boolean {
    if (this.disposed || !this.baseUrl) return false;
    if (this.previewForced) return true;
    if (this.config.visibility === 'always') return true;
    if (this.config.visibility === 'on-minimize') return this.mainHiddenOrMinimized;
    return false;
  }

  async syncVisibility(): Promise<void> {
    if (this.shouldBeVisible()) {
      await this.show();
    } else {
      this.hide();
    }
  }

  private async ensureWindow(): Promise<BrowserWindow | null> {
    if (this.disposed || !this.baseUrl) return null;
    if (this.hudWindow && !this.hudWindow.isDestroyed()) {
      return this.hudWindow;
    }
    if (this.ensureWindowPromise) {
      return this.ensureWindowPromise;
    }

    const pending = this.createAndLoadWindow().finally(() => {
      if (this.ensureWindowPromise === pending) {
        this.ensureWindowPromise = null;
      }
    });
    this.ensureWindowPromise = pending;
    return pending;
  }

  private async createAndLoadWindow(): Promise<BrowserWindow | null> {
    if (this.disposed || !this.baseUrl) return null;
    const display = this.resolveTargetDisplay();
    const bounds = computeMiniHudBounds(
      display.workArea,
      this.config.edge,
      this.config.edgeOffsetPercent,
      { scale: this.config.scale, agentCount: this.config.agentCount }
    );
    const isMac = process.platform === 'darwin';

    const win = new BrowserWindow({
      ...bounds,
      show: false,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      hasShadow: false,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      focusable: false,
      alwaysOnTop: true,
      ...(isMac ? { type: 'panel' as const } : {}),
      webPreferences: {
        preload: path.join(__dirname, '../preload/index.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false
      }
    });

    win.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//i.test(url)) {
        void shell.openExternal(url);
      }
      return { action: 'deny' };
    });

    win.webContents.on('will-navigate', (event, targetUrl) => {
      try {
        if (!this.baseUrl) {
          event.preventDefault();
          return;
        }
        const allowedOrigin = new URL(this.baseUrl).origin;
        const parsed = new URL(targetUrl);
        if (parsed.origin === allowedOrigin) return;
        event.preventDefault();
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          void shell.openExternal(targetUrl);
        }
      } catch {
        event.preventDefault();
      }
    });

    win.webContents.on('will-attach-webview', (event) => {
      event.preventDefault();
    });

    win.setAlwaysOnTop(true, 'floating');
    if (isMac) {
      win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    }
    win.setIgnoreMouseEvents(true, { forward: true });

    win.on('closed', () => {
      if (this.hudWindow === win) {
        this.hudWindow = null;
        this.lastBounds = null;
      }
    });

    this.hudWindow = win;
    this.lastBounds = { ...bounds };
    this.attachScreenListeners();
    const target = this.buildHudUrl(this.baseUrl);
    try {
      await win.loadURL(target);
    } catch {
      if (!win.isDestroyed()) {
        win.destroy();
      }
      if (this.hudWindow === win) {
        this.hudWindow = null;
        this.lastBounds = null;
      }
      return null;
    }
    if (this.disposed || win.isDestroyed()) {
      if (!win.isDestroyed()) {
        win.destroy();
      }
      if (this.hudWindow === win) {
        this.hudWindow = null;
        this.lastBounds = null;
      }
      return null;
    }
    return win;
  }

  private buildHudUrl(base: string): string {
    try {
      const parsed = new URL(base);
      parsed.searchParams.set('mode', 'mini-hud');
      return parsed.toString();
    } catch {
      const sep = base.includes('?') ? '&' : '?';
      return `${base}${sep}mode=mini-hud`;
    }
  }

  private async show(): Promise<void> {
    const win = await this.ensureWindow();
    if (!win || win.isDestroyed() || !this.shouldBeVisible()) {
      this.hide();
      return;
    }
    this.reposition();
    if (!win.isVisible()) {
      win.showInactive();
      this.notifyVisibility(true);
    }
  }

  hide(): void {
    if (!this.hudWindow || this.hudWindow.isDestroyed()) return;
    if (this.hudWindow.isVisible()) {
      this.notifyVisibility(false);
      this.hudWindow.hide();
    }
  }

  dispose(): void {
    this.disposed = true;
    this.previewForced = false;
    this.detachScreenListeners();
    if (this.hudWindow && !this.hudWindow.isDestroyed()) {
      this.hudWindow.destroy();
    }
    this.hudWindow = null;
    this.lastBounds = null;
  }
}
