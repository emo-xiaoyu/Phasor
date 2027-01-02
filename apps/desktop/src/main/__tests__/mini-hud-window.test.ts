import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockState = vi.hoisted(() => ({
  openExternalMock: vi.fn(() => Promise.resolve()),
  screenListeners: new Map<string, Set<(...args: unknown[]) => void>>(),
  displays: [
    { id: 101, label: 'Primary', workArea: { x: 0, y: 0, width: 1920, height: 1040 } },
    { id: 202, label: 'Side', workArea: { x: 1920, y: 0, width: 1440, height: 900 } }
  ],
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
    sentEvents: Array<{ channel: string; args: unknown[] }>;
    showInactiveCalls: number;
    hideCalls: number;
    focusCalls: number;
    blurCalls: number;
    setPositionCalls: Array<{ x: number; y: number }>;
    setBoundsCalls: Array<{ x: number; y: number; width: number; height: number }>;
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
      send: (channel: string, ...args: unknown[]) => void;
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
        sentEvents: [],
        showInactiveCalls: 0,
        hideCalls: 0,
        focusCalls: 0,
        blurCalls: 0,
        setPositionCalls: [],
        setBoundsCalls: [],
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
        },
        send: (channel, ...args) => {
          inst.sentEvents.push({ channel, args });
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
    setPosition(x: number, y: number) {
      this.inst.setPositionCalls.push({ x, y });
    }
    setBounds(bounds: { x: number; y: number; width: number; height: number }) {
      this.inst.setBoundsCalls.push(bounds);
    }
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
      getPrimaryDisplay: () => mockState.displays[0],
      getAllDisplays: () => mockState.displays,
      on: (event: string, fn: (...args: unknown[]) => void) => {
        const set = mockState.screenListeners.get(event) ?? new Set();
        set.add(fn);
        mockState.screenListeners.set(event, set);
      },
      removeListener: (event: string, fn: (...args: unknown[]) => void) => {
        mockState.screenListeners.get(event)?.delete(fn);
      }
    }
  };
});

import {
  computeMiniHudBounds,
  MiniHudWindowController,
  snapMiniHudPointerToEdge
} from '../mini-hud-window';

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

  it('expands gracefully for large agent rosters and higher scale without exceeding workArea', () => {
    const expanded = computeMiniHudBounds(workArea, 'right', 50, { agentCount: 12, scale: 130 });
    expect(expanded.height).toBeGreaterThan(660);
    expect(expanded.height).toBeLessThanOrEqual(workArea.height);
    expect(expanded.width).toBeGreaterThan(640);
  });
});

describe('snapMiniHudPointerToEdge', () => {
  const displays = [
    { id: 101, workArea: { x: 0, y: 0, width: 1920, height: 1040 } },
    { id: 202, workArea: { x: 1920, y: 0, width: 1440, height: 900 } }
  ];

  it('stays on current edge with hysteresis while sliding near the right edge', () => {
    const snapped = snapMiniHudPointerToEdge(1870, 80, 'right', 101, displays);
    expect(snapped.displayId).toBe(101);
    expect(snapped.edge).toBe('right');
    expect(snapped.edgeOffsetPercent).toBe(8);
  });

  it('snaps to top or left edge when pulled cleanly away from right edge', () => {
    const leftSnap = snapMiniHudPointerToEdge(60, 520, 'right', 101, displays);
    expect(leftSnap.edge).toBe('left');
    expect(leftSnap.edgeOffsetPercent).toBe(50);

    const topSnap = snapMiniHudPointerToEdge(960, 45, 'right', 101, displays);
    expect(topSnap.edge).toBe('top');
    expect(topSnap.edgeOffsetPercent).toBe(50);
  });

  it('snaps seamlessly onto a secondary monitor when dragged across displays', () => {
    const sideSnap = snapMiniHudPointerToEdge(3300, 450, 'right', 101, displays);
    expect(sideSnap.displayId).toBe(202);
    expect(sideSnap.edge).toBe('right');
    expect(sideSnap.edgeOffsetPercent).toBe(50);
  });
});

describe('MiniHudWindowController security, multi-monitor drag, hotkey & async show race', () => {
  beforeEach(() => {
    createdWindows.length = 0;
    mockState.screenListeners.clear();
    mockState.holdNextLoadUrl = false;
    openExternalMock.mockClear();
  });

  it('creates window with focusable: false, deduplicates in-flight ensureWindow, and aborts show if restored mid-load', async () => {
    mockState.holdNextLoadUrl = true;
    const ctrl = new MiniHudWindowController();
    ctrl.setBaseUrl('http://127.0.0.1:4318');

    ctrl.setMainWindowHiddenOrMinimized(true);
    const secondSync = ctrl.syncVisibility();
    expect(createdWindows).toHaveLength(1);
    const win = createdWindows[0]!;
    expect(win.options.focusable).toBe(false);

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

    expect(win.windowOpenHandler?.({ url: 'https://phasor.dev/docs' })).toEqual({ action: 'deny' });
    expect(openExternalMock).toHaveBeenCalledWith('https://phasor.dev/docs');
    openExternalMock.mockClear();
    expect(win.windowOpenHandler?.({ url: 'file:///etc/passwd' })).toEqual({ action: 'deny' });
    expect(openExternalMock).not.toHaveBeenCalled();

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

    const attachEvt = { preventDefault: vi.fn() };
    win.webContentsListeners['will-attach-webview']?.(attachEvt);
    expect(attachEvt.preventDefault).toHaveBeenCalledTimes(1);

    ctrl.setFocusable(true);
    expect(win.setFocusableCalls).toEqual([true]);
    expect(win.focusCalls).toBe(1);

    ctrl.setFocusable(false);
    expect(win.setFocusableCalls).toEqual([true, false]);
    expect(win.blurCalls).toBe(1);
    expect(win.focusable).toBe(false);

    ctrl.dispose();
  });

  it('uses setPosition during same-edge drag, resizes on edge flip, emits visibility & hotkey events, and cleans screen listeners', async () => {
    const ctrl = new MiniHudWindowController();
    ctrl.setBaseUrl('http://127.0.0.1:4318');
    await ctrl.triggerHotkey();

    expect(createdWindows).toHaveLength(1);
    const win = createdWindows[0]!;
    expect(win.visible).toBe(true);
    expect(
      win.sentEvents.some((e) => e.channel === 'phasor:mini-hud-visibility' && e.args[0] === true)
    ).toBe(true);
    expect(win.sentEvents.some((e) => e.channel === 'phasor:mini-hud-hotkey-triggered')).toBe(true);

    // Same-edge vertical slide uses setPosition (no bounds resize churn)
    const slide = ctrl.dragToScreenPoint(1880, 260);
    expect(slide.edge).toBe('right');
    expect(win.setPositionCalls.length).toBeGreaterThan(0);
    expect(win.setBoundsCalls.length).toBe(0);

    // Flipping from right edge to top edge changes dimensions -> uses setBounds
    const flipped = ctrl.dragToScreenPoint(960, 32);
    expect(flipped.edge).toBe('top');
    expect(win.setBoundsCalls.length).toBe(1);

    ctrl.hide();
    expect(
      win.sentEvents.some((e) => e.channel === 'phasor:mini-hud-visibility' && e.args[0] === false)
    ).toBe(true);

    expect(ctrl.listDisplays()).toHaveLength(2);
    ctrl.dispose();
    for (const set of mockState.screenListeners.values()) {
      expect(set.size).toBe(0);
    }
  });
});
