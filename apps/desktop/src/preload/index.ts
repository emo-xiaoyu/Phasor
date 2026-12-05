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
  }> => ipcRenderer.invoke('phasor:app-info')
});
