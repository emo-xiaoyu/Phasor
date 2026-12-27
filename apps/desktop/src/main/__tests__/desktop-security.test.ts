import type { BrowserWindow, WebContents } from 'electron';
import { describe, expect, it } from 'vitest';
import {
  DesktopIntentBuffer,
  hasMiniHudNavigateTarget,
  resolveAllowedMainOrigins,
  resolveOwnedGuestWebviewFromDeps
} from '../desktop-security';

function mockMainWindow(id: number, destroyed = false) {
  return {
    isDestroyed: () => destroyed,
    webContents: {
      id,
      isDestroyed: () => destroyed
    }
  } as unknown as Pick<BrowserWindow, 'isDestroyed' | 'webContents'>;
}

function mockGuestWebview(opts: {
  id: number;
  type?: string;
  hostId?: number | null;
  destroyed?: boolean;
}): WebContents {
  return {
    id: opts.id,
    isDestroyed: () => Boolean(opts.destroyed),
    getType: () => opts.type ?? 'webview',
    hostWebContents:
      opts.hostId !== undefined && opts.hostId !== null ? { id: opts.hostId } : undefined
  } as unknown as WebContents;
}

describe('resolveOwnedGuestWebviewFromDeps', () => {
  it('allows only an undestroyed guest <webview> owned by mainWindow', () => {
    const mainWin = mockMainWindow(10);
    const ownedGuest = mockGuestWebview({ id: 25, type: 'webview', hostId: 10 });
    const hudWinContents = mockGuestWebview({ id: 11, type: 'window', hostId: null });
    const mainSelfContents = mockGuestWebview({ id: 10, type: 'window', hostId: null });
    const foreignGuest = mockGuestWebview({ id: 26, type: 'webview', hostId: 99 });
    const destroyedGuest = mockGuestWebview({
      id: 27,
      type: 'webview',
      hostId: 10,
      destroyed: true
    });

    const map = new Map<number, WebContents>([
      [10, mainSelfContents],
      [11, hudWinContents],
      [25, ownedGuest],
      [26, foreignGuest],
      [27, destroyedGuest]
    ]);
    const lookup = (id: number) => map.get(id);

    // Valid owned guest webview
    expect(
      resolveOwnedGuestWebviewFromDeps({
        mainWindow: mainWin,
        sender: { id: 10 } as WebContents,
        webContentsId: 25,
        lookupWebContents: lookup
      })
    ).toBe(ownedGuest);

    // Rejects self-attachment to mainWindow or hudWindow
    expect(
      resolveOwnedGuestWebviewFromDeps({
        mainWindow: mainWin,
        sender: { id: 10 } as WebContents,
        webContentsId: 10,
        lookupWebContents: lookup
      })
    ).toBeNull();
    expect(
      resolveOwnedGuestWebviewFromDeps({
        mainWindow: mainWin,
        sender: { id: 10 } as WebContents,
        webContentsId: 11,
        lookupWebContents: lookup
      })
    ).toBeNull();

    // Rejects IPC call sent from hudWindow (sender.id !== mainWindow.webContents.id)
    expect(
      resolveOwnedGuestWebviewFromDeps({
        mainWindow: mainWin,
        sender: { id: 11 } as WebContents,
        webContentsId: 25,
        lookupWebContents: lookup
      })
    ).toBeNull();

    // Rejects guest webview belonging to a different hostWebContents or destroyed guest
    expect(
      resolveOwnedGuestWebviewFromDeps({
        mainWindow: mainWin,
        sender: { id: 10 } as WebContents,
        webContentsId: 26,
        lookupWebContents: lookup
      })
    ).toBeNull();
    expect(
      resolveOwnedGuestWebviewFromDeps({
        mainWindow: mainWin,
        sender: { id: 10 } as WebContents,
        webContentsId: 27,
        lookupWebContents: lookup
      })
    ).toBeNull();

    // Rejects non-integer webContentsId or destroyed mainWindow
    expect(
      resolveOwnedGuestWebviewFromDeps({
        mainWindow: mainWin,
        sender: { id: 10 } as WebContents,
        webContentsId: '25',
        lookupWebContents: lookup
      })
    ).toBeNull();
    expect(
      resolveOwnedGuestWebviewFromDeps({
        mainWindow: mockMainWindow(10, true),
        sender: { id: 10 } as WebContents,
        webContentsId: 25,
        lookupWebContents: lookup
      })
    ).toBeNull();
  });
});

describe('resolveAllowedMainOrigins & DesktopIntentBuffer', () => {
  it('includes daemonUrl, PHASOR_DEV_URL, and PHASOR_WEB_DEV_URL origins', () => {
    const allowed = resolveAllowedMainOrigins('http://127.0.0.1:4318', {
      PHASOR_DEV_URL: 'http://localhost:5173/index.html',
      PHASOR_WEB_DEV_URL: 'http://127.0.0.1:5174'
    });
    expect([...allowed]).toEqual([
      'http://127.0.0.1:4318',
      'http://localhost:5173',
      'http://127.0.0.1:5174'
    ]);
  });

  it('buffers wake intents across 60s tray reclaim and drains only for mainWindow sender', () => {
    const buf = new DesktopIntentBuffer();
    const firstWin = mockMainWindow(101);

    expect(buf.isRendererReady(firstWin)).toBe(false);
    buf.queueMiniHudNavigate({ taskId: 'task-99' });
    buf.queueVoiceHotkey();
    buf.queueDeepLink('phasor://task/task-99');

    // Unauthorized sender (e.g. hudWindow id 202) cannot drain pending intents
    expect(buf.consumeForSender(firstWin, 202)).toEqual({
      miniHudNavigate: null,
      voiceHotkey: false,
      deepLinks: []
    });
    expect(buf.isRendererReady(firstWin)).toBe(false);

    // Main window consumes intents once bootstrap finishes
    expect(buf.consumeForSender(firstWin, 101)).toEqual({
      miniHudNavigate: { taskId: 'task-99' },
      voiceHotkey: true,
      deepLinks: ['phasor://task/task-99']
    });
    expect(buf.isRendererReady(firstWin)).toBe(true);

    // Subsequent drain is empty
    expect(buf.consumeForSender(firstWin, 101)).toEqual({
      miniHudNavigate: null,
      voiceHotkey: false,
      deepLinks: []
    });

    // Simulate 60s tray window reclaim & recreation under a new webContentsId
    buf.markRendererUnready(101);
    const recreatedWin = mockMainWindow(303);
    expect(buf.isRendererReady(recreatedWin)).toBe(false);
    expect(hasMiniHudNavigateTarget({ botGroupId: 'grp-1' })).toBe(true);
    expect(hasMiniHudNavigateTarget({})).toBe(false);

    buf.queueMiniHudNavigate({ botGroupId: 'grp-1' });
    expect(buf.consumeForSender(recreatedWin, 303)).toEqual({
      miniHudNavigate: { botGroupId: 'grp-1' },
      voiceHotkey: false,
      deepLinks: []
    });
    expect(buf.isRendererReady(recreatedWin)).toBe(true);
  });
});
