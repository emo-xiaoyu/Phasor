import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockState = vi.hoisted(() => ({
  openExternalMock: vi.fn(() => Promise.resolve()),
  createdWindows: [] as Array<{
    options: Record<string, unknown>;
    destroyed: boolean;
    visible: boolean;
    focused: boolean;
    focusable: boolean;
    loadUrlGate: (() => void) | null;
    windowOpenHandler: ((details: { url: string }) => { action: string }) | null;
    webContentsListeners: Record<string, (...args: unknown[]) => void>;
    windowListeners: Record<string, (...args: unknown[]) => void>;
    showInactiveCalls: number;
    hideCalls: number;
    focusCalls: number;
    blurCalls: number;
    setFocusableCalls: boolean[];
  }>,
  holdNextLoadUrl: false
}));

const openExternalMock = mockState.openExternalMock;
const createdWindows = mockState.createdWindows;

vi.mock('electron', () => {
  class MockBrowserWindow {
    private inst: (typeof mockState.createdWindows)[number];
    webContents: {
      setWindowOpenHandler: (fn: (details: { url: string }) => { action: string }) => void;
      on: (event: string, fn: (...args: unknown[]) => void) => void;
    };

    constructor(options: Record<string, unknown>) {
      const inst: (typeof mockState.createdWindows)[number] = {
        options,
        destroyed: false,
        visible: false,
        focused: false,
        focusable: Boolean(options.focusable),
        loadUrlGate: null,
        windowOpenHandler: null,
        webContentsListeners: {},
        windowListeners: {},
        showInactiveCalls: 0,
        hideCalls: 0,
        focusCalls: 0,
        blurCalls: 0,
        setFocusableCalls: []
      };
      this.inst = inst;
      mockState.createdWindows.push(inst);
      this.webContents = {
        setWindowOpenHandler: (fn) => {
          inst.windowOpenHandler = fn;
        },
        on: (event, fn) => {
          inst.webContentsListeners[event] = fn;
        }
      };
    }

    isDestroyed() {
      return this.inst.destroyed;
    }
    isVisible() {
      return this.inst.visible;
    }
    isFocused() {
      return this.inst.focused;
    }
    setAlwaysOnTop() {}
    setVisibleOnAllWorkspaces() {}
    setIgnoreMouseEvents() {}
    setResizable() {}
    setBounds() {}
    setFocusable(val: boolean) {
      this.inst.focusable = val;
      this.inst.setFocusableCalls.push(val);
    }
    focus() {
      this.inst.focused = true;
      this.inst.focusCalls += 1;
    }
    blur() {
      this.inst.focused = false;
      this.inst.blurCalls += 1;
    }
    showInactive() {
      this.inst.visible = true;
      this.inst.showInactiveCalls += 1;
    }
    hide() {
      this.inst.visible = false;
      this.inst.hideCalls += 1;
    }
    destroy() {
      this.inst.destroyed = true;
      this.inst.visible = false;
    }
    on(event: string, fn: (...args: unknown[]) => void) {
      this.inst.windowListeners[event] = fn;
    }
    loadURL() {
      if (!mockState.holdNextLoadUrl) return Promise.resolve();
      return new Promise<void>((resolve) => {
        this.inst.loadUrlGate = resolve;
      });
    }
  }

  return {
    BrowserWindow: MockBrowserWindow,
    shell: {
      openExternal: mockState.openExternalMock
    },
    screen: {
      getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }),
      getAllDisplays: () => [],
      on: () => {},
      removeListener: () => {}
    }
  };
});

import { computeMiniHudBounds, MiniHudWindowController } from '../mini-hud-window';

describe('computeMiniHudBounds', () => {
  const workArea = { x: 0, y: 0, width: 1920, height: 1040 };

  it('docks cleanly on the right edge centered at offset', () => {
    const b = computeMiniHudBounds(workArea, 'right', 50);
    expect(b.width).toBe(640);
    expect(b.height).toBe(660);
    expect(b.x).toBe(1920 - 640);
    expect(b.y).toBe(Math.round(1040 * 0.5 - 660 / 2));
  });

  it('clamps bounds safely inside workArea on extreme offsets', () => {
    const topRight = computeMiniHudBounds(workArea, 'right', 0);
    expect(topRight.y).toBe(0);
    const bottomRight = computeMiniHudBounds(workArea, 'right', 100);
    expect(bottomRight.y + bottomRight.height).toBe(1040);
  });

  it('respects secondary monitor non-zero workArea origins on top/bottom edges', () => {
    const secondMonitor = { x: 1920, y: 40, width: 1440, height: 860 };
    const topDock = computeMiniHudBounds(secondMonitor, 'top', 50);
    expect(topDock.y).toBe(40);
    expect(topDock.x).toBe(1920 + Math.round(1440 * 0.5 - 820 / 2));
    const bottomDock = computeMiniHudBounds(secondMonitor, 'bottom', 50);
    expect(bottomDock.y).toBe(40 + 860 - 620);
  });
});

describe('MiniHudWindowController security, focusability & async show race', () => {
  beforeEach(() => {
    createdWindows.length = 0;
    mockState.holdNextLoadUrl = false;
    openExternalMock.mockClear();
  });

  it('creates window with focusable: false, deduplicates in-flight ensureWindow, and aborts show if restored mid-load', async () => {
    mockState.holdNextLoadUrl = true;
    const ctrl = new MiniHudWindowController();
    ctrl.setBaseUrl('http://127.0.0.1:4318');

    // Minimize mainWindow twice concurrently while loadURL is still in flight
    ctrl.setMainWindowHiddenOrMinimized(true);
    const secondSync = ctrl.syncVisibility();
    expect(createdWindows).toHaveLength(1);
    const win = createdWindows[0]!;
    expect(win.options.focusable).toBe(false);

    // Restore mainWindow BEFORE loadURL finishes -> HUD must NOT pop onto screen
    ctrl.setMainWindowHiddenOrMinimized(false);
    win.loadUrlGate?.();
    await secondSync;
    expect(win.showInactiveCalls).toBe(0);
    expect(ctrl.isVisible()).toBe(false);
    ctrl.dispose();
  });

  it('restricts navigation to baseUrl origin, blocks webview attachment, and toggles focusable + focus/blur cleanly', async () => {
    const ctrl = new MiniHudWindowController();
    ctrl.setBaseUrl('http://127.0.0.1:4318');
    await ctrl.togglePreview(true);

    expect(createdWindows).toHaveLength(1);
    const win = createdWindows[0]!;
    expect(win.visible).toBe(true);

    // Window open handler denies popups and forwards https:// to external browser
    expect(win.windowOpenHandler?.({ url: 'https://phasor.dev/docs' })).toEqual({ action: 'deny' });
    expect(openExternalMock).toHaveBeenCalledWith('https://phasor.dev/docs');
    openExternalMock.mockClear();
    expect(win.windowOpenHandler?.({ url: 'file:///etc/passwd' })).toEqual({ action: 'deny' });
    expect(openExternalMock).not.toHaveBeenCalled();

    // will-navigate allows baseUrl origin and blocks external/file navigation
    const sameOriginEvt = { preventDefault: vi.fn() };
    win.webContentsListeners['will-navigate']?.(
      sameOriginEvt,
      'http://127.0.0.1:4318/?mode=mini-hud'
    );
    expect(sameOriginEvt.preventDefault).not.toHaveBeenCalled();

    const crossOriginEvt = { preventDefault: vi.fn() };
    win.webContentsListeners['will-navigate']?.(crossOriginEvt, 'https://evil.example.com/phish');
    expect(crossOriginEvt.preventDefault).toHaveBeenCalledTimes(1);
    expect(openExternalMock).toHaveBeenCalledWith('https://evil.example.com/phish');

    // will-attach-webview is unconditionally prevented
    const attachEvt = { preventDefault: vi.fn() };
    win.webContentsListeners['will-attach-webview']?.(attachEvt);
    expect(attachEvt.preventDefault).toHaveBeenCalledTimes(1);

    // setFocusable toggles OS focusability and calls focus() / blur()
    ctrl.setFocusable(true);
    expect(win.setFocusableCalls).toEqual([true]);
    expect(win.focusCalls).toBe(1);

    ctrl.setFocusable(false);
    expect(win.setFocusableCalls).toEqual([true, false]);
    expect(win.blurCalls).toBe(1);
    expect(win.focusable).toBe(false);

    ctrl.dispose();
  });
});
