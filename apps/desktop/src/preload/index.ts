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
  ): Promise<boolean> =>
    ipcRenderer.invoke('phasor:webview-input', { webContentsId, inputEvent }),
  onWebviewOpenTab: (callback: (url: string) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, url: unknown) => {
      if (typeof url === 'string' && url) callback(url);
    };
    ipcRenderer.on('phasor:webview-open-tab', listener);
    return () => {
      ipcRenderer.removeListener('phasor:webview-open-tab', listener);
    };
  },
  onCloseRequested: (callback: () => void): (() => void) => {
    const listener = () => callback();
    ipcRenderer.on('phasor:close-requested', listener);
    return () => {
      ipcRenderer.removeListener('phasor:close-requested', listener);
    };
  },
  confirmClose: (action: 'minimize' | 'quit'): Promise<boolean> =>
    ipcRenderer.invoke('phasor:confirm-close', action)
});
