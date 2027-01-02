import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('phasorDesktop', {
  daemonUrl: process.env.PHASOR_DAEMON_URL || 'http://127.0.0.1:4318',
  isElectron: true,
  platform: process.platform,
  selectFolder: (defaultPath?: string): Promise<string | null> =>
    ipcRenderer.invoke('phasor:select-folder', defaultPath),
  openExternal: (url: string): Promise<boolean> => ipcRenderer.invoke('phasor:open-external', url),
  showNotification: (title: string, body: string): Promise<boolean> =>
    ipcRenderer.invoke('phasor:show-notification', { title, body }),
  getAppInfo: (): Promise<{
    version: string;
    platform: string;
    arch: string;
    electronVersion: string;
  }> => ipcRenderer.invoke('phasor:app-info'),
  captureWebview: (
    webContentsId: number
  ): Promise<{ base64: string; width: number; height: number } | null> =>
    ipcRenderer.invoke('phasor:webview-capture', webContentsId),
  sendWebviewInput: (
    webContentsId: number,
    inputEvent: Record<string, unknown>
  ): Promise<boolean> => ipcRenderer.invoke('phasor:webview-input', { webContentsId, inputEvent }),
  cdpSnapshot: (payload: {
    webContentsId: number;
    scope?: 'viewport' | 'full_page' | 'subtree';
    rootRef?: string;
    maxElements?: number;
    tabId?: string;
  }): Promise<Record<string, unknown>> =>
    ipcRenderer.invoke('phasor:webview-cdp-snapshot', payload),
  cdpAction: (payload: {
    webContentsId: number;
    action: string;
    params?: Record<string, unknown>;
  }): Promise<Record<string, unknown>> => ipcRenderer.invoke('phasor:webview-cdp-action', payload),
  clearBrowserPartition: (
    partition: string
  ): Promise<{ ok: boolean; partition: string; error?: string }> =>
    ipcRenderer.invoke('phasor:webview-clear-partition', partition),
  getBrowserDownloads: (limit?: number): Promise<Array<Record<string, unknown>>> =>
    ipcRenderer.invoke('phasor:webview-downloads', limit),
  onWebviewOpenTab: (
    callback: (payload: string | { url: string; openerWebContentsId?: number }) => void
  ): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: unknown) => {
      if (typeof payload === 'string' && payload) {
        callback(payload);
      } else if (
        payload &&
        typeof payload === 'object' &&
        typeof (payload as { url?: unknown }).url === 'string'
      ) {
        callback(payload as { url: string; openerWebContentsId?: number });
      }
    };
    ipcRenderer.on('phasor:webview-open-tab', listener);
    return () => {
      ipcRenderer.removeListener('phasor:webview-open-tab', listener);
    };
  },
  getSystemIntegrationStatus: (): Promise<{
    osKeychainActive: boolean;
    protocolRegistered: boolean;
    launchAtLogin: boolean;
    platform: string;
  }> => ipcRenderer.invoke('phasor:get-system-integration'),
  setLaunchAtLogin: (
    enabled: boolean
  ): Promise<{ ok: boolean; launchAtLogin: boolean; error?: string }> =>
    ipcRenderer.invoke('phasor:set-launch-at-login', enabled),
  setVoiceGlobalHotkey: (
    enabled: boolean,
    accelerator: string
  ): Promise<{ ok: boolean; registered: boolean; error?: string }> =>
    ipcRenderer.invoke('phasor:set-voice-hotkey', { enabled, accelerator }),
  onVoiceHotkey: (callback: () => void): (() => void) => {
    const listener = () => callback();
    ipcRenderer.on('phasor:voice-hotkey-triggered', listener);
    return () => {
      ipcRenderer.removeListener('phasor:voice-hotkey-triggered', listener);
    };
  },
  onDeepLink: (callback: (url: string) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, url: unknown) => {
      if (typeof url === 'string' && url) callback(url);
    };
    ipcRenderer.on('phasor:deep-link', listener);
    return () => {
      ipcRenderer.removeListener('phasor:deep-link', listener);
    };
  },
  consumePendingDesktopIntents: (): Promise<{
    miniHudNavigate: {
      taskId?: string | null;
      botGroupId?: string | null;
      openSettingsTab?: string | null;
      openArena?: boolean;
    } | null;
    voiceHotkey: boolean;
    deepLinks: string[];
  }> => ipcRenderer.invoke('phasor:consume-pending-intents'),
  downloadAndLaunchUpdate: (
    downloadUrl: string
  ): Promise<{ ok: boolean; filePath?: string; error?: string }> =>
    ipcRenderer.invoke('phasor:download-and-launch-update', downloadUrl),
  onCloseRequested: (callback: () => void): (() => void) => {
    const listener = () => callback();
    ipcRenderer.on('phasor:close-requested', listener);
    return () => {
      ipcRenderer.removeListener('phasor:close-requested', listener);
    };
  },
  confirmClose: (action: 'minimize' | 'quit'): Promise<boolean> =>
    ipcRenderer.invoke('phasor:confirm-close', action),
  restartApp: (): Promise<boolean> => ipcRenderer.invoke('phasor:restart-app'),
  syncMiniHudConfig: (cfg: {
    visibility: string;
    edge: string;
    edgeOffsetPercent: number;
    formFactor: string;
    displayId?: number | null;
    scale?: number;
    agentCount?: number;
  }): Promise<boolean> => ipcRenderer.invoke('phasor:mini-hud-sync-config', cfg),
  miniHudDragTo: (
    screenX: number,
    screenY: number
  ): Promise<{
    displayId: number;
    edge: 'left' | 'right' | 'top' | 'bottom';
    edgeOffsetPercent: number;
  } | null> => ipcRenderer.invoke('phasor:mini-hud-drag-to', { screenX, screenY }),
  listMiniHudDisplays: (): Promise<
    Array<{ id: number; label: string; primary: boolean; width: number; height: number }>
  > => ipcRenderer.invoke('phasor:mini-hud-list-displays'),
  setMiniHudGlobalHotkey: (
    enabled: boolean,
    accelerator: string
  ): Promise<{ ok: boolean; registered: boolean; accelerator?: string; error?: string }> =>
    ipcRenderer.invoke('phasor:set-mini-hud-hotkey', { enabled, accelerator }),
  onMiniHudHotkey: (callback: () => void): (() => void) => {
    const listener = () => callback();
    ipcRenderer.on('phasor:mini-hud-hotkey-triggered', listener);
    return () => {
      ipcRenderer.removeListener('phasor:mini-hud-hotkey-triggered', listener);
    };
  },
  onMiniHudVisibility: (callback: (visible: boolean) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, visible: unknown) => {
      callback(Boolean(visible));
    };
    ipcRenderer.on('phasor:mini-hud-visibility', listener);
    return () => {
      ipcRenderer.removeListener('phasor:mini-hud-visibility', listener);
    };
  },
  toggleMiniHudPreview: (show?: boolean): Promise<{ visible: boolean }> =>
    ipcRenderer.invoke('phasor:mini-hud-toggle-preview', show),
  miniHudSetIgnoreMouseEvents: (ignore: boolean, forward = true): void => {
    ipcRenderer.send('phasor:mini-hud-ignore-mouse', { ignore, forward });
  },
  miniHudSetFocusable: (focusable: boolean): void => {
    ipcRenderer.send('phasor:mini-hud-set-focusable', Boolean(focusable));
  },
  miniHudOpenMain: (payload?: {
    taskId?: string | null;
    botGroupId?: string | null;
    openSettingsTab?: string | null;
    openArena?: boolean;
  }): Promise<boolean> => ipcRenderer.invoke('phasor:mini-hud-open-main', payload ?? {}),
  onMiniHudNavigate: (
    callback: (payload: {
      taskId?: string | null;
      botGroupId?: string | null;
      openSettingsTab?: string | null;
      openArena?: boolean;
    }) => void
  ): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: unknown) => {
      if (payload && typeof payload === 'object') {
        callback(
          payload as {
            taskId?: string | null;
            botGroupId?: string | null;
            openSettingsTab?: string | null;
            openArena?: boolean;
          }
        );
      }
    };
    ipcRenderer.on('phasor:mini-hud-navigate', listener);
    return () => {
      ipcRenderer.removeListener('phasor:mini-hud-navigate', listener);
    };
  }
});
