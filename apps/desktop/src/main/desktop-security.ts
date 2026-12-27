import type { BrowserWindow, WebContents } from 'electron';

export interface MiniHudNavigateIntent {
  taskId?: string | null;
  botGroupId?: string | null;
  openSettingsTab?: string | null;
  openArena?: boolean;
}

export interface PendingDesktopIntentsSnapshot {
  miniHudNavigate: MiniHudNavigateIntent | null;
  voiceHotkey: boolean;
  deepLinks: string[];
}

export function hasMiniHudNavigateTarget(payload: unknown): payload is MiniHudNavigateIntent {
  if (!payload || typeof payload !== 'object') return false;
  const candidate = payload as MiniHudNavigateIntent;
  return Boolean(
    (typeof candidate.taskId === 'string' && candidate.taskId.trim()) ||
      (typeof candidate.botGroupId === 'string' && candidate.botGroupId.trim()) ||
      (typeof candidate.openSettingsTab === 'string' && candidate.openSettingsTab.trim()) ||
      candidate.openArena === true
  );
}

export function resolveOwnedGuestWebviewFromDeps(params: {
  mainWindow: Pick<BrowserWindow, 'isDestroyed' | 'webContents'> | null;
  sender: Pick<WebContents, 'id'>;
  webContentsId: unknown;
  lookupWebContents: (id: number) => WebContents | undefined;
}): WebContents | null {
  const { mainWindow, sender, webContentsId, lookupWebContents } = params;
  if (
    !mainWindow ||
    mainWindow.isDestroyed() ||
    mainWindow.webContents.isDestroyed() ||
    sender.id !== mainWindow.webContents.id
  ) {
    return null;
  }
  if (typeof webContentsId !== 'number' || !Number.isInteger(webContentsId)) {
    return null;
  }
  const wc = lookupWebContents(webContentsId);
  if (
    !wc ||
    wc.isDestroyed() ||
    wc.getType() !== 'webview' ||
    wc.hostWebContents?.id !== sender.id
  ) {
    return null;
  }
  return wc;
}

export function resolveAllowedMainOrigins(
  daemonUrl: string,
  env: Record<string, string | undefined> = process.env
): Set<string> {
  const allowed = new Set<string>();
  for (const candidate of [daemonUrl, env.PHASOR_DEV_URL, env.PHASOR_WEB_DEV_URL]) {
    if (!candidate) continue;
    try {
      allowed.add(new URL(candidate).origin);
    } catch {
      // Ignore malformed URL candidate
    }
  }
  return allowed;
}

export class DesktopIntentBuffer {
  private readyWebContentsId: number | null = null;
  private miniHudNavigate: MiniHudNavigateIntent | null = null;
  private voiceHotkey = false;
  private deepLinks: string[] = [];

  isRendererReady(mainWindow: Pick<BrowserWindow, 'isDestroyed' | 'webContents'> | null): boolean {
    return Boolean(
      mainWindow &&
        !mainWindow.isDestroyed() &&
        !mainWindow.webContents.isDestroyed() &&
        this.readyWebContentsId === mainWindow.webContents.id
    );
  }

  markRendererUnready(webContentsId?: number): void {
    if (webContentsId === undefined || this.readyWebContentsId === webContentsId) {
      this.readyWebContentsId = null;
    }
  }

  queueMiniHudNavigate(payload: MiniHudNavigateIntent): void {
    this.miniHudNavigate = { ...payload };
  }

  queueVoiceHotkey(): void {
    this.voiceHotkey = true;
  }

  queueDeepLink(rawUrl: string): void {
    if (!rawUrl?.toLowerCase().startsWith('phasor://')) return;
    this.deepLinks = [...this.deepLinks.filter((u) => u !== rawUrl), rawUrl].slice(-16);
  }

  consumeForSender(
    mainWindow: Pick<BrowserWindow, 'isDestroyed' | 'webContents'> | null,
    senderId: number
  ): PendingDesktopIntentsSnapshot {
    if (
      !mainWindow ||
      mainWindow.isDestroyed() ||
      mainWindow.webContents.isDestroyed() ||
      mainWindow.webContents.id !== senderId
    ) {
      return {
        miniHudNavigate: null,
        voiceHotkey: false,
        deepLinks: []
      };
    }
    this.readyWebContentsId = senderId;
    const snapshot: PendingDesktopIntentsSnapshot = {
      miniHudNavigate: this.miniHudNavigate,
      voiceHotkey: this.voiceHotkey,
      deepLinks: [...this.deepLinks]
    };
    this.miniHudNavigate = null;
    this.voiceHotkey = false;
    this.deepLinks = [];
    return snapshot;
  }
}
