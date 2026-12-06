import fs from 'node:fs';
import path from 'node:path';
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  Notification,
  shell
} from 'electron';
import { ensureDaemonRunning } from './daemon-manager';

let mainWindow: BrowserWindow | null = null;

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
      if (mainWindow) {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.focus();
      }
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

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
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
      process.env.PHASOR_DAEMON_URL = daemonUrl;
      mainWindow = await createMainWindow(daemonUrl);

      app.on('activate', async () => {
        if (BrowserWindow.getAllWindows().length === 0) {
          mainWindow = await createMainWindow(daemonUrl);
        }
      });
    })
    .catch((err) => {
      console.error('[Phasor Desktop] Failed to start:', err);
    });
}

// Closing the desktop window leaves the detached daemon running in the background
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
