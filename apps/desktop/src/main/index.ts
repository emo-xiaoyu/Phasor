import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  app,
  BrowserWindow,
  dialog,
  session as electronSession,
  globalShortcut,
  ipcMain,
  Menu,
  Notification,
  nativeImage,
  safeStorage,
  shell,
  Tray,
  webContents
} from 'electron';
import { CdpSessionManager } from './browser-cdp';
import { DesktopBrowserHost, sanitizeBrowserPartition } from './browser-host';
import { ensureDaemonRunning } from './daemon-manager';
import {
  DesktopIntentBuffer,
  hasMiniHudNavigateTarget,
  resolveAllowedMainOrigins,
  resolveOwnedGuestWebviewFromDeps
} from './desktop-security';
import { MiniHudWindowController } from './mini-hud-window';

const TRAY_IDLE_RECLAIM_MS = 60_000;
const cdpManager = new CdpSessionManager();
const desktopBrowserHost = new DesktopBrowserHost(cdpManager);
const miniHudController = new MiniHudWindowController();
const desktopIntents = new DesktopIntentBuffer();

let mainWindow: BrowserWindow | null = null;
let pendingWindowPromise: Promise<BrowserWindow> | null = null;
let trayReclaimTimer: ReturnType<typeof setTimeout> | null = null;
let tray: Tray | null = null;
let activeDaemonUrl: string | null = null;
let isQuitting = false;
let osKeychainActive = false;
let protocolRegistered = false;
let activeVoiceHotkey: string | null = null;
let activeMiniHudHotkey: string | null = null;

function cancelTrayReclaimTimer(): void {
  if (trayReclaimTimer) {
    clearTimeout(trayReclaimTimer);
    trayReclaimTimer = null;
  }
}

function hasAttachedGuestWebviews(win: BrowserWindow): boolean {
  if (win.isDestroyed() || win.webContents.isDestroyed()) return false;
  const hostId = win.webContents.id;
  return webContents
    .getAllWebContents()
    .some(
      (wc) => !wc.isDestroyed() && wc.getType() === 'webview' && wc.hostWebContents?.id === hostId
    );
}

function scheduleTrayWindowReclaim(): void {
  cancelTrayReclaimTimer();
  if (!tray || isQuitting) return;
  trayReclaimTimer = setTimeout(() => {
    trayReclaimTimer = null;
    if (isQuitting || !tray || !mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isVisible()) return;
    // Keep window resident if a live built-in Browser <webview> guest is currently mounted
    if (hasAttachedGuestWebviews(mainWindow)) return;
    const target = mainWindow;
    mainWindow = null;
    desktopIntents.markRendererUnready(
      target.webContents.isDestroyed() ? undefined : target.webContents.id
    );
    target.destroy();
  }, TRAY_IDLE_RECLAIM_MS);
  trayReclaimTimer.unref?.();
}

if (process.platform === 'win32') {
  app.setAppUserModelId('dev.phasor.workbench');
}

function resolveAppIconPath(): string | undefined {
  const assetsDir = path.resolve(__dirname, '../../assets');
  const candidates =
    process.platform === 'win32'
      ? [path.join(assetsDir, 'icon.ico'), path.join(assetsDir, 'icon.png')]
      : [path.join(assetsDir, 'icon.png'), path.join(assetsDir, 'icon-256.png')];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

function resolveOwnedGuestWebview(
  sender: Electron.WebContents,
  webContentsId: unknown
): Electron.WebContents | null {
  return resolveOwnedGuestWebviewFromDeps({
    mainWindow,
    sender,
    webContentsId,
    lookupWebContents: (id) => webContents.fromId(id)
  });
}

function registerIpcHandlers(): void {
  ipcMain.handle('phasor:select-folder', async (_event, defaultPath?: unknown) => {
    const win = mainWindow ?? BrowserWindow.getFocusedWindow();
    const initialDir =
      typeof defaultPath === 'string' && defaultPath.trim() && fs.existsSync(defaultPath.trim())
        ? defaultPath.trim()
        : undefined;
    const dialogOpts: Electron.OpenDialogOptions = {
      properties: ['openDirectory', 'createDirectory'],
      ...(initialDir ? { defaultPath: initialDir } : {})
    };
    const result = win
      ? await dialog.showOpenDialog(win, dialogOpts)
      : await dialog.showOpenDialog(dialogOpts);
    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }
    return result.filePaths[0] ?? null;
  });

  ipcMain.handle('phasor:open-external', async (_event, url: unknown) => {
    if (typeof url !== 'string') return false;
    if (!/^https?:\/\//i.test(url)) return false;
    await shell.openExternal(url);
    return true;
  });

  ipcMain.handle('phasor:show-notification', (_event, payload: unknown) => {
    if (!payload || typeof payload !== 'object') return false;
    const { title, body } = payload as { title?: string; body?: string };
    if (!title || !Notification.isSupported()) return false;
    const iconPath = resolveAppIconPath();
    const n = new Notification({
      title,
      body: body ?? '',
      ...(iconPath ? { icon: iconPath } : {})
    });
    n.on('click', () => {
      void showMainWindow();
    });
    n.show();
    return true;
  });

  ipcMain.handle('phasor:app-info', () => ({
    version: app.getVersion(),
    platform: process.platform,
    arch: process.arch,
    electronVersion: process.versions.electron
  }));

  ipcMain.handle('phasor:webview-capture', async (event, webContentsId: unknown) => {
    const wc = resolveOwnedGuestWebview(event.sender, webContentsId);
    if (!wc) return null;
    try {
      const img = await wc.capturePage();
      const size = img.getSize();
      return {
        base64: img.toPNG().toString('base64'),
        width: size.width,
        height: size.height
      };
    } catch {
      return null;
    }
  });

  ipcMain.handle('phasor:webview-input', (event, payload: unknown) => {
    if (!payload || typeof payload !== 'object') return false;
    const { webContentsId, inputEvent } = payload as {
      webContentsId?: number;
      inputEvent?:
        | Electron.MouseInputEvent
        | Electron.MouseWheelInputEvent
        | Electron.KeyboardInputEvent;
    };
    if (!inputEvent) {
      return false;
    }
    const wc = resolveOwnedGuestWebview(event.sender, webContentsId);
    if (!wc) return false;
    try {
      wc.sendInputEvent(inputEvent);
      return true;
    } catch {
      return false;
    }
  });

  ipcMain.handle('phasor:webview-cdp-snapshot', async (event, payload: unknown) => {
    if (!payload || typeof payload !== 'object') {
      return { fallbackRequired: true, reason: 'Invalid payload' };
    }
    const { webContentsId, scope, rootRef, maxElements, tabId } = payload as {
      webContentsId?: number;
      scope?: 'viewport' | 'full_page' | 'subtree';
      rootRef?: string;
      maxElements?: number;
      tabId?: string;
    };
    const wc = resolveOwnedGuestWebview(event.sender, webContentsId);
    if (!wc) {
      return { fallbackRequired: true, reason: 'Unauthorized or invalid guest webview' };
    }
    try {
      return await cdpManager.captureSnapshot(wc.id, {
        scope,
        rootRef,
        maxElements,
        tabId
      });
    } catch (err) {
      return {
        fallbackRequired: true,
        reason: err instanceof Error ? err.message : String(err)
      };
    }
  });

  ipcMain.handle('phasor:webview-cdp-action', async (event, payload: unknown) => {
    if (!payload || typeof payload !== 'object') {
      return { fallbackRequired: true, reason: 'Invalid payload' };
    }
    const { webContentsId, action, params } = payload as {
      webContentsId?: number;
      action?: string;
      params?: Record<string, unknown>;
    };
    if (!action) {
      return { fallbackRequired: true, reason: 'Invalid webContentsId or action' };
    }
    const wc = resolveOwnedGuestWebview(event.sender, webContentsId);
    if (!wc) {
      return { ok: false, error: 'Unauthorized or invalid guest webview' };
    }
    try {
      return await cdpManager.executeAction(wc.id, action, params ?? {});
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err)
      };
    }
  });

  ipcMain.handle('phasor:webview-clear-partition', async (_event, partitionRaw: unknown) => {
    const partition = sanitizeBrowserPartition(partitionRaw);
    try {
      const ses = electronSession.fromPartition(partition);
      await ses.clearStorageData();
      await ses.clearCache();
      return { ok: true, partition };
    } catch (err) {
      return {
        ok: false,
        partition,
        error: err instanceof Error ? err.message : String(err)
      };
    }
  });

  ipcMain.handle('phasor:webview-downloads', (_event, limit?: unknown) => {
    const cap = typeof limit === 'number' && Number.isFinite(limit) ? limit : 15;
    return cdpManager.getRecentDownloads(cap);
  });

  ipcMain.handle('phasor:confirm-close', (_event, action: unknown) => {
    if (action === 'quit') {
      isQuitting = true;
      app.quit();
      return true;
    }
    if (action === 'minimize') {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.hide();
      }
      return true;
    }
    return false;
  });

  ipcMain.handle('phasor:restart-app', () => {
    isQuitting = true;
    app.relaunch();
    app.exit(0);
    return true;
  });

  ipcMain.handle('phasor:mini-hud-sync-config', (_event, payload: unknown) => {
    if (payload && typeof payload === 'object') {
      miniHudController.updateConfig(payload as Record<string, unknown>);
    }
    return true;
  });

  ipcMain.handle('phasor:mini-hud-drag-to', (_event, payload: unknown) => {
    if (!payload || typeof payload !== 'object') return null;
    const { screenX, screenY } = payload as { screenX?: unknown; screenY?: unknown };
    if (typeof screenX !== 'number' || typeof screenY !== 'number') return null;
    return miniHudController.dragToScreenPoint(screenX, screenY);
  });

  ipcMain.handle('phasor:mini-hud-list-displays', () => {
    return miniHudController.listDisplays();
  });

  ipcMain.handle('phasor:set-mini-hud-hotkey', (_event, payload: unknown) => {
    const { enabled, accelerator } = (payload ?? {}) as {
      enabled?: boolean;
      accelerator?: string;
    };
    if (activeMiniHudHotkey) {
      try {
        globalShortcut.unregister(activeMiniHudHotkey);
      } catch {
        // Ignore unregister error
      }
      activeMiniHudHotkey = null;
    }
    if (!enabled) {
      return { ok: true, registered: false };
    }
    const accel = (accelerator || 'Alt+Shift+H').trim();
    try {
      const ok = globalShortcut.register(accel, () => {
        void miniHudController.triggerHotkey();
      });
      if (ok) activeMiniHudHotkey = accel;
      return { ok, registered: ok, accelerator: accel };
    } catch (err) {
      return {
        ok: false,
        registered: false,
        error: err instanceof Error ? err.message : String(err)
      };
    }
  });

  ipcMain.handle('phasor:mini-hud-toggle-preview', async (_event, show?: unknown) => {
    return miniHudController.togglePreview(typeof show === 'boolean' ? show : undefined);
  });

  ipcMain.on('phasor:mini-hud-ignore-mouse', (_event, payload: unknown) => {
    if (!payload || typeof payload !== 'object') return;
    const { ignore, forward } = payload as { ignore?: boolean; forward?: boolean };
    miniHudController.setIgnoreMouseEvents(Boolean(ignore), forward !== false);
  });

  ipcMain.on('phasor:mini-hud-set-focusable', (_event, focusable: unknown) => {
    miniHudController.setFocusable(Boolean(focusable));
  });

  ipcMain.handle('phasor:consume-pending-intents', (event) => {
    return desktopIntents.consumeForSender(mainWindow, event.sender.id);
  });

  ipcMain.handle('phasor:mini-hud-open-main', async (_event, payload: unknown) => {
    const hasTarget = hasMiniHudNavigateTarget(payload);
    if (desktopIntents.isRendererReady(mainWindow)) {
      await showMainWindow(true);
      if (
        hasTarget &&
        mainWindow &&
        !mainWindow.isDestroyed() &&
        desktopIntents.isRendererReady(mainWindow)
      ) {
        mainWindow.webContents.send('phasor:mini-hud-navigate', payload);
      } else if (hasTarget) {
        desktopIntents.queueMiniHudNavigate(payload);
      }
    } else {
      if (hasTarget) {
        desktopIntents.queueMiniHudNavigate(payload);
      }
      await showMainWindow(true);
    }
    return true;
  });

  ipcMain.handle('phasor:get-system-integration', () => {
    let launchAtLogin = false;
    try {
      launchAtLogin = Boolean(app.getLoginItemSettings().openAtLogin);
    } catch {
      launchAtLogin = false;
    }
    return {
      osKeychainActive,
      protocolRegistered,
      launchAtLogin,
      platform: process.platform
    };
  });

  ipcMain.handle('phasor:set-launch-at-login', (_event, enabled: unknown) => {
    const openAtLogin = Boolean(enabled);
    try {
      app.setLoginItemSettings({ openAtLogin });
      return { ok: true, launchAtLogin: Boolean(app.getLoginItemSettings().openAtLogin) };
    } catch (err) {
      return {
        ok: false,
        launchAtLogin: false,
        error: err instanceof Error ? err.message : String(err)
      };
    }
  });

  ipcMain.handle('phasor:set-voice-hotkey', (_event, payload: unknown) => {
    const { enabled, accelerator } = (payload ?? {}) as {
      enabled?: boolean;
      accelerator?: string;
    };
    if (activeVoiceHotkey) {
      try {
        globalShortcut.unregister(activeVoiceHotkey);
      } catch {
        // Ignore unregister error
      }
      activeVoiceHotkey = null;
    }
    if (!enabled) {
      return { ok: true, registered: false };
    }
    const accel = (accelerator || 'Alt+Space').trim();
    try {
      const ok = globalShortcut.register(accel, () => {
        if (desktopIntents.isRendererReady(mainWindow)) {
          void showMainWindow().then(() => {
            if (
              mainWindow &&
              !mainWindow.isDestroyed() &&
              desktopIntents.isRendererReady(mainWindow)
            ) {
              mainWindow.webContents.send('phasor:voice-hotkey-triggered');
            } else {
              desktopIntents.queueVoiceHotkey();
            }
          });
        } else {
          desktopIntents.queueVoiceHotkey();
          void showMainWindow();
        }
      });
      if (ok) activeVoiceHotkey = accel;
      return { ok, registered: ok, accelerator: accel };
    } catch (err) {
      return {
        ok: false,
        registered: false,
        error: err instanceof Error ? err.message : String(err)
      };
    }
  });

  ipcMain.handle('phasor:download-and-launch-update', async (event, rawUrl: unknown) => {
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) {
      return { ok: false, error: 'Unauthorized update request sender' };
    }
    if (typeof rawUrl !== 'string') {
      return { ok: false, error: 'Missing download URL' };
    }
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      return { ok: false, error: 'Invalid download URL' };
    }
    const isOfficialReleaseUrl =
      parsed.protocol === 'https:' &&
      parsed.hostname === 'github.com' &&
      /^\/emo-xiaoyu\/Phasor\/releases\/download\/[^/]+\/[^/]+$/i.test(parsed.pathname);
    if (!isOfficialReleaseUrl) {
      return {
        ok: false,
        error: 'Blocked untrusted update URL (only official Phasor releases are allowed)'
      };
    }
    try {
      const res = await fetch(parsed.toString(), { redirect: 'follow' });
      if (!res.ok) {
        return { ok: false, error: `Download failed with HTTP ${res.status}` };
      }
      if (res.url) {
        const finalUrl = new URL(res.url);
        const trustedFinalHost =
          finalUrl.protocol === 'https:' &&
          (finalUrl.hostname === 'github.com' ||
            finalUrl.hostname.endsWith('.githubusercontent.com'));
        if (!trustedFinalHost) {
          return { ok: false, error: 'Blocked untrusted redirect host during update download' };
        }
      }
      const bytes = Buffer.from(await res.arrayBuffer());
      const fileName =
        path.basename(parsed.pathname).replace(/[^a-zA-Z0-9._-]/g, '_') || 'Phasor-Update.exe';
      const destPath = path.join(app.getPath('downloads'), fileName);
      fs.writeFileSync(destPath, bytes);
      const confirm = await dialog.showMessageBox(mainWindow, {
        type: 'question',
        buttons: ['Install Update', 'Cancel'],
        defaultId: 0,
        cancelId: 1,
        title: 'Phasor Update Downloaded',
        message: `Run installer "${fileName}"?`,
        detail: `Downloaded to: ${destPath}`
      });
      if (confirm.response !== 0) {
        return { ok: false, filePath: destPath, error: 'User cancelled installer launch' };
      }
      const openErr = await shell.openPath(destPath);
      if (openErr) {
        return { ok: false, filePath: destPath, error: openErr };
      }
      return { ok: true, filePath: destPath };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });
}

function loadOrCreateOsProtectedMasterKey(): string | undefined {
  const dataDir = process.env.PHASOR_DATA_DIR ?? path.join(os.homedir(), '.phasor');
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    if (!safeStorage.isEncryptionAvailable()) {
      osKeychainActive = false;
      return undefined;
    }
    const encPath = path.join(dataDir, '.phasor-key.osenc');
    const legacyPath = path.join(dataDir, '.phasor-key');

    if (fs.existsSync(encPath)) {
      const cipherBuf = fs.readFileSync(encPath);
      const hex = safeStorage.decryptString(cipherBuf).trim();
      if (/^[0-9a-fA-F]{64}$/.test(hex)) {
        osKeychainActive = true;
        return hex;
      }
    }

    // Transparently migrate existing local key into OS Keychain (DPAPI / Keychain)
    let keyHex = '';
    if (fs.existsSync(legacyPath)) {
      const existing = fs.readFileSync(legacyPath, 'utf8').trim();
      if (/^[0-9a-fA-F]{64}$/.test(existing)) {
        keyHex = existing;
      }
    }
    if (!keyHex) {
      keyHex = crypto.randomBytes(32).toString('hex');
    }
    const encrypted = safeStorage.encryptString(keyHex);
    fs.writeFileSync(encPath, encrypted, { mode: 0o600 });
    // Verify round-trip decryption before removing legacy plaintext key file
    if (
      safeStorage.decryptString(fs.readFileSync(encPath)).trim() === keyHex &&
      fs.existsSync(legacyPath)
    ) {
      try {
        fs.unlinkSync(legacyPath);
      } catch {
        // Ignore legacy key removal failure
      }
    }
    osKeychainActive = true;
    return keyHex;
  } catch {
    osKeychainActive = false;
    return undefined;
  }
}

function forwardDeepLink(rawUrl: string): void {
  if (!rawUrl.toLowerCase().startsWith('phasor://')) return;
  if (desktopIntents.isRendererReady(mainWindow)) {
    void showMainWindow().then(() => {
      if (mainWindow && !mainWindow.isDestroyed() && desktopIntents.isRendererReady(mainWindow)) {
        mainWindow.webContents.send('phasor:deep-link', rawUrl);
      } else {
        desktopIntents.queueDeepLink(rawUrl);
      }
    });
  } else {
    desktopIntents.queueDeepLink(rawUrl);
    void showMainWindow();
  }
}

async function createMainWindow(daemonUrl: string): Promise<BrowserWindow> {
  const iconPath = resolveAppIconPath();
  const isMac = process.platform === 'darwin';
  const win = new BrowserWindow({
    width: 1500,
    height: 940,
    minWidth: 1100,
    minHeight: 720,
    show: false,
    backgroundColor: isMac ? '#00000000' : '#F5F6F8',
    autoHideMenuBar: true,
    ...(iconPath ? { icon: iconPath } : {}),
    ...(isMac
      ? {
          transparent: true,
          titleBarStyle: 'hiddenInset' as const,
          trafficLightPosition: { x: 16, y: 16 },
          vibrancy: 'sidebar' as const,
          visualEffectState: 'followWindow' as const
        }
      : {
          titleBarStyle: 'default' as const
        }),
    title: 'Phasor — Multi-Agent Orchestration Workbench',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webviewTag: true
    }
  });

  if (process.platform !== 'darwin') {
    win.setMenuBarVisibility(false);
  }

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const allowedMainOrigins = resolveAllowedMainOrigins(daemonUrl, process.env);

  win.webContents.on('did-start-navigation', (_event, _url, isInPlace, isMainFrame) => {
    if (isMainFrame && !isInPlace) {
      desktopIntents.markRendererUnready(win.webContents.id);
    }
  });

  win.webContents.on('will-navigate', (event, targetUrl) => {
    try {
      const parsed = new URL(targetUrl);
      if (allowedMainOrigins.has(parsed.origin)) return;
      event.preventDefault();
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        void shell.openExternal(targetUrl);
      }
    } catch {
      event.preventDefault();
    }
  });

  win.webContents.on('will-attach-webview', (event, webPreferences, params) => {
    delete webPreferences.preload;
    webPreferences.nodeIntegration = false;
    webPreferences.contextIsolation = true;
    webPreferences.sandbox = true;
    if (typeof params.partition === 'string' && params.partition.trim()) {
      const safePartition = sanitizeBrowserPartition(params.partition);
      params.partition = safePartition;
      webPreferences.partition = safePartition;
      cdpManager.hookDownloadPartition(safePartition);
    } else {
      cdpManager.hookDownloadPartition('persist:phasor-default');
    }
    const src = typeof params.src === 'string' ? params.src.trim() : '';
    if (src && src !== 'about:blank' && !/^https?:\/\//i.test(src)) {
      event.preventDefault();
    }
  });

  attachNativeContextMenu(win.webContents);

  win.on('close', (event) => {
    if (!isQuitting && tray) {
      event.preventDefault();
      if (!win.webContents.isDestroyed()) {
        win.webContents.send('phasor:close-requested');
      } else {
        win.hide();
      }
    }
  });

  win.on('hide', () => {
    miniHudController.setMainWindowHiddenOrMinimized(true);
    scheduleTrayWindowReclaim();
  });

  win.on('minimize', () => {
    miniHudController.setMainWindowHiddenOrMinimized(true);
  });

  win.on('restore', () => {
    miniHudController.setMainWindowHiddenOrMinimized(false);
  });

  win.on('show', () => {
    miniHudController.setMainWindowHiddenOrMinimized(false);
    cancelTrayReclaimTimer();
  });

  win.on('closed', () => {
    cancelTrayReclaimTimer();
    desktopIntents.markRendererUnready();
    if (mainWindow === win) {
      mainWindow = null;
    }
  });

  win.once('ready-to-show', () => {
    win.show();
    win.focus();
  });

  const devUrl = process.env.PHASOR_DEV_URL;
  await win.loadURL(devUrl || daemonUrl);
  if (!win.isVisible()) {
    win.show();
    win.focus();
  }
  return win;
}

async function showMainWindow(smoothFade = false): Promise<void> {
  cancelTrayReclaimTimer();
  if (mainWindow && !mainWindow.isDestroyed()) {
    const wasHiddenOrMin = !mainWindow.isVisible() || mainWindow.isMinimized();
    if (smoothFade && wasHiddenOrMin) {
      try {
        mainWindow.setOpacity(0.28);
      } catch {
        // Ignore platform opacity errors
      }
    }
    if (!mainWindow.isVisible()) {
      mainWindow.show();
    }
    if (mainWindow.isMinimized()) {
      mainWindow.restore();
    }
    mainWindow.focus();
    if (smoothFade && wasHiddenOrMin) {
      const steps = [0.55, 0.78, 0.92, 1];
      steps.forEach((op, idx) => {
        setTimeout(
          () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
              try {
                mainWindow.setOpacity(op);
              } catch {
                // Ignore
              }
            }
          },
          (idx + 1) * 28
        );
      });
    }
    return;
  }
  if (!activeDaemonUrl) return;
  if (!pendingWindowPromise) {
    const targetUrl = activeDaemonUrl;
    pendingWindowPromise = createMainWindow(targetUrl).finally(() => {
      pendingWindowPromise = null;
    });
  }
  mainWindow = await pendingWindowPromise;
}

function isChineseDesktopLocale(): boolean {
  try {
    const envLocale = (process.env.LC_ALL || process.env.LC_MESSAGES || process.env.LANG || '')
      .trim()
      .toLowerCase();
    if (envLocale && envLocale !== 'c' && envLocale !== 'posix') {
      return envLocale.startsWith('zh');
    }
    const appLocale = (app.getLocale() || '').trim().toLowerCase();
    return appLocale.startsWith('zh');
  } catch {
    return false;
  }
}

function createSystemTray(): void {
  if (tray) return;
  const iconPath = resolveAppIconPath();
  if (!iconPath) return;

  const isZh = isChineseDesktopLocale();
  const icon = nativeImage.createFromPath(iconPath);
  tray = new Tray(process.platform === 'darwin' ? icon.resize({ width: 18, height: 18 }) : icon);
  tray.setToolTip('Phasor — Multi-Agent Orchestration Workbench');

  const contextMenu = Menu.buildFromTemplate([
    {
      label: isZh ? '打开 Phasor' : 'Open Phasor',
      click: () => {
        void showMainWindow();
      }
    },
    {
      label: isZh ? '切换桌面浮窗 (Mini HUD)' : 'Toggle Mini HUD',
      click: () => {
        void miniHudController.togglePreview();
      }
    },
    { type: 'separator' },
    {
      label: isZh ? '退出 Phasor' : 'Quit Phasor',
      click: () => {
        isQuitting = true;
        app.quit();
      }
    }
  ]);
  tray.setContextMenu(contextMenu);

  tray.on('click', () => {
    void showMainWindow();
  });
  tray.on('double-click', () => {
    void showMainWindow();
  });
}

function attachNativeContextMenu(contents: Electron.WebContents): void {
  contents.on('context-menu', (_event, params) => {
    const isZh = isChineseDesktopLocale();
    const template: Electron.MenuItemConstructorOptions[] = [];
    if (params.isEditable) {
      template.push(
        { role: 'undo', label: isZh ? '撤销' : 'Undo' },
        { role: 'redo', label: isZh ? '重做' : 'Redo' },
        { type: 'separator' },
        { role: 'cut', label: isZh ? '剪切' : 'Cut' },
        { role: 'copy', label: isZh ? '复制' : 'Copy' },
        { role: 'paste', label: isZh ? '粘贴' : 'Paste' },
        { role: 'selectAll', label: isZh ? '全选' : 'Select All' }
      );
    } else {
      if (params.selectionText.trim().length > 0) {
        template.push({ role: 'copy', label: isZh ? '复制' : 'Copy' });
      }
      if (params.linkURL && /^https?:\/\//i.test(params.linkURL)) {
        template.push({
          label: isZh ? '在外部浏览器打开链接' : 'Open Link in External Browser',
          click: () => {
            void shell.openExternal(params.linkURL);
          }
        });
      }
      template.push({ role: 'selectAll', label: isZh ? '全选' : 'Select All' });
    }
    if (contents.getType() === 'webview') {
      template.push(
        { type: 'separator' },
        {
          label: isZh ? '重新加载页面' : 'Reload Page',
          click: () => contents.reload()
        }
      );
    }
    if (template.length > 0) {
      Menu.buildFromTemplate(template).popup();
    }
  });
}

function installMacApplicationMenu(): void {
  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: app.name,
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'pasteAndMatchStyle' },
        { role: 'delete' },
        { role: 'selectAll' }
      ]
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' }
      ]
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        { type: 'separator' },
        { role: 'front' },
        { role: 'close' }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function registerGlobalEmergencyStopHotkey(daemonUrl: string): void {
  const accelerator = 'CommandOrControl+Shift+X';
  try {
    globalShortcut.unregister(accelerator);
    globalShortcut.register(accelerator, () => {
      void fetch(`${daemonUrl.replace(/\/+$/, '')}/api/computer/emergency-stop`, {
        method: 'POST'
      })
        .then(() => {
          if (Notification.isSupported()) {
            const iconPath = resolveAppIconPath();
            new Notification({
              title: 'Phasor · Computer Control Locked',
              body: 'Global emergency stop triggered (Ctrl+Shift+X). All desktop automation halted.',
              ...(iconPath ? { icon: iconPath } : {})
            }).show();
          }
        })
        .catch(() => {
          // Ignore network errors if daemon is restarting
        });
    });
  } catch {
    // Ignore unsupported shortcut registration
  }
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    const deepLink = argv.find((arg) => arg.toLowerCase().startsWith('phasor://'));
    if (deepLink) {
      forwardDeepLink(deepLink);
    } else {
      void showMainWindow();
    }
  });

  app.on('open-url', (event, url) => {
    event.preventDefault();
    forwardDeepLink(url);
  });

  app.on('before-quit', () => {
    isQuitting = true;
    cancelTrayReclaimTimer();
    miniHudController.dispose();
    desktopBrowserHost.dispose();
    cdpManager.dispose();
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
  });

  app
    .whenReady()
    .then(async () => {
      try {
        if (process.defaultApp && process.argv.length >= 2) {
          protocolRegistered = app.setAsDefaultProtocolClient('phasor', process.execPath, [
            path.resolve(process.argv[1])
          ]);
        } else {
          protocolRegistered = app.setAsDefaultProtocolClient('phasor');
        }
      } catch {
        protocolRegistered = false;
      }

      if (process.platform === 'darwin') {
        const iconPath = resolveAppIconPath();
        if (iconPath) {
          app.dock?.setIcon(iconPath);
        }
        installMacApplicationMenu();
      } else {
        Menu.setApplicationMenu(null);
      }
      const masterKeyHex = loadOrCreateOsProtectedMasterKey();
      registerIpcHandlers();
      const daemonUrl = await ensureDaemonRunning({
        masterKeyHex,
        appVersion: app.getVersion()
      });
      activeDaemonUrl = daemonUrl;
      process.env.PHASOR_DAEMON_URL = daemonUrl;
      cdpManager.hookDownloadPartition('persist:phasor-default');
      desktopBrowserHost.start(daemonUrl);
      registerGlobalEmergencyStopHotkey(daemonUrl);
      createSystemTray();
      app.on('web-contents-created', (_event, contents) => {
        if (contents.getType() !== 'webview') return;
        attachNativeContextMenu(contents);
        contents.on('will-navigate', (navEvent, targetUrl) => {
          if (targetUrl !== 'about:blank' && !/^https?:\/\//i.test(targetUrl)) {
            navEvent.preventDefault();
          }
        });
        contents.setWindowOpenHandler(({ url }) => {
          if (/^https?:\/\//i.test(url) && mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('phasor:webview-open-tab', {
              url,
              openerWebContentsId: contents.id
            });
          }
          return { action: 'deny' };
        });
      });

      const startupDeepLink = process.argv.find((arg) => arg.toLowerCase().startsWith('phasor://'));
      if (startupDeepLink) {
        desktopIntents.queueDeepLink(startupDeepLink);
      }

      const devUrl = process.env.PHASOR_DEV_URL;
      miniHudController.setBaseUrl(devUrl || daemonUrl);
      mainWindow = await createMainWindow(daemonUrl);

      app.on('activate', () => {
        void showMainWindow();
      });
    })
    .catch((err) => {
      console.error('[Phasor Desktop] Failed to start:', err);
    });
}

// Keep app alive in system tray when closed; detached daemon stays running in background
app.on('window-all-closed', () => {
  if (isQuitting || (!tray && process.platform !== 'darwin')) {
    app.quit();
  }
});
