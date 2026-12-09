import fs from 'node:fs';
import path from 'node:path';
import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  shell,
  Tray,
  webContents
} from 'electron';
import { ensureDaemonRunning } from './daemon-manager';

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let activeDaemonUrl: string | null = null;
let isQuitting = false;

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

  ipcMain.handle('phasor:webview-capture', async (_event, webContentsId: unknown) => {
    if (typeof webContentsId !== 'number' || !Number.isInteger(webContentsId)) return null;
    const wc = webContents.fromId(webContentsId);
    if (!wc || wc.isDestroyed()) return null;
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

  ipcMain.handle(
    'phasor:webview-input',
    (_event, payload: unknown) => {
      if (!payload || typeof payload !== 'object') return false;
      const { webContentsId, inputEvent } = payload as {
        webContentsId?: number;
        inputEvent?: Electron.MouseInputEvent | Electron.MouseWheelInputEvent | Electron.KeyboardInputEvent;
      };
      if (typeof webContentsId !== 'number' || !Number.isInteger(webContentsId) || !inputEvent) {
        return false;
      }
      const wc = webContents.fromId(webContentsId);
      if (!wc || wc.isDestroyed()) return false;
      try {
        wc.sendInputEvent(inputEvent);
        return true;
      } catch {
        return false;
      }
    }
  );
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

  win.on('closed', () => {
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

async function showMainWindow(): Promise<void> {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (!mainWindow.isVisible()) {
      mainWindow.show();
    }
    if (mainWindow.isMinimized()) {
      mainWindow.restore();
    }
    mainWindow.focus();
    return;
  }
  if (activeDaemonUrl) {
    mainWindow = await createMainWindow(activeDaemonUrl);
  }
}

function createSystemTray(): void {
  if (tray) return;
  const iconPath = resolveAppIconPath();
  if (!iconPath) return;

  const icon = nativeImage.createFromPath(iconPath);
  tray = new Tray(process.platform === 'darwin' ? icon.resize({ width: 18, height: 18 }) : icon);
  tray.setToolTip('Phasor — Multi-Agent Orchestration Workbench');

  const contextMenu = Menu.buildFromTemplate([
    {
      label: '打开 Phasor',
      click: () => {
        void showMainWindow();
      }
    },
    { type: 'separator' },
    {
      label: '退出 Phasor',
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
  app.on('second-instance', () => {
    void showMainWindow();
  });

  app.on('before-quit', () => {
    isQuitting = true;
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
  });

  app.whenReady()
    .then(async () => {
      if (process.platform === 'darwin') {
        const iconPath = resolveAppIconPath();
        if (iconPath) {
          app.dock?.setIcon(iconPath);
        }
      } else {
        Menu.setApplicationMenu(null);
      }
      registerIpcHandlers();
      const daemonUrl = await ensureDaemonRunning();
      activeDaemonUrl = daemonUrl;
      process.env.PHASOR_DAEMON_URL = daemonUrl;
      registerGlobalEmergencyStopHotkey(daemonUrl);
      createSystemTray();
      mainWindow = await createMainWindow(daemonUrl);

      app.on('web-contents-created', (_event, contents) => {
    if (contents.getType() !== 'webview') return;
    contents.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//i.test(url) && mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('phasor:webview-open-tab', url);
      }
      return { action: 'deny' };
    });
  });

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
