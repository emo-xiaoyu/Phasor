import path from 'node:path';
import { BrowserWindow, screen, shell } from 'electron';

export interface MiniHudDesktopConfig {
  visibility: 'on-minimize' | 'always' | 'off';
  edge: 'left' | 'right' | 'top' | 'bottom';
  edgeOffsetPercent: number;
  formFactor: string;
}

const DEFAULT_CONFIG: MiniHudDesktopConfig = {
  visibility: 'on-minimize',
  edge: 'right',
  edgeOffsetPercent: 50,
  formFactor: 'edge-capsule'
};

export function computeMiniHudBounds(
  workArea: { x: number; y: number; width: number; height: number },
  edge: MiniHudDesktopConfig['edge'],
  edgeOffsetPercent: number
): { x: number; y: number; width: number; height: number } {
  const pct =
    Math.max(5, Math.min(95, Number.isFinite(edgeOffsetPercent) ? edgeOffsetPercent : 50)) / 100;
  const isVertical = edge === 'left' || edge === 'right';
  const width = Math.min(isVertical ? 640 : 820, workArea.width);
  const height = Math.min(isVertical ? 660 : 620, workArea.height);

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

export class MiniHudWindowController {
  private hudWindow: BrowserWindow | null = null;
  private ensureWindowPromise: Promise<BrowserWindow | null> | null = null;
  private config: MiniHudDesktopConfig = { ...DEFAULT_CONFIG };
  private baseUrl: string | null = null;
  private mainHiddenOrMinimized = false;
  private previewForced = false;
  private disposed = false;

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

    this.config = {
      visibility: nextVis,
      edge: nextEdge,
      edgeOffsetPercent: nextOffset,
      formFactor: nextForm
    };
    if (nextVis === 'off') {
      this.previewForced = false;
    }
    this.reposition();
    void this.syncVisibility();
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

  reposition(): void {
    if (!this.hudWindow || this.hudWindow.isDestroyed()) return;
    try {
      const display = screen.getPrimaryDisplay();
      const bounds = computeMiniHudBounds(
        display.workArea,
        this.config.edge,
        this.config.edgeOffsetPercent
      );
      // Temporarily allow programmatic bounds resize on Windows when switching between vertical & horizontal edges
      this.hudWindow.setResizable(true);
      this.hudWindow.setBounds(bounds, false);
      this.hudWindow.setResizable(false);
    } catch {
      // Ignore display query errors during shutdown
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
    const display = screen.getPrimaryDisplay();
    const bounds = computeMiniHudBounds(
      display.workArea,
      this.config.edge,
      this.config.edgeOffsetPercent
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
      }
    });

    this.hudWindow = win;
    const target = this.buildHudUrl(this.baseUrl);
    try {
      await win.loadURL(target);
    } catch {
      if (!win.isDestroyed()) {
        win.destroy();
      }
      if (this.hudWindow === win) {
        this.hudWindow = null;
      }
      return null;
    }
    if (this.disposed || win.isDestroyed()) {
      if (!win.isDestroyed()) {
        win.destroy();
      }
      if (this.hudWindow === win) {
        this.hudWindow = null;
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
    }
  }

  hide(): void {
    if (!this.hudWindow || this.hudWindow.isDestroyed()) return;
    if (this.hudWindow.isVisible()) {
      this.hudWindow.hide();
    }
  }

  dispose(): void {
    this.disposed = true;
    this.previewForced = false;
    if (this.hudWindow && !this.hudWindow.isDestroyed()) {
      this.hudWindow.destroy();
    }
    this.hudWindow = null;
  }
}
