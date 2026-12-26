import type { MobileDevicePlatform } from '@phasor/protocol';

export interface MobileSafeAreaInsets {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface MobilePushActionEvent {
  actionId: 'open' | 'approve' | 'deny';
  taskId?: string;
  approvalId?: string;
}

export interface MobileAudioSessionOptions {
  enableEchoCancellation: boolean;
  allowBluetooth: boolean;
  sampleRateHz?: number;
}

export interface PhasorMobileNativeBridge {
  readonly platform: MobileDevicePlatform | 'web';
  readonly isNative: boolean;
  requestPushRegistration(): Promise<{ granted: boolean; token: string }>;
  setBadgeCount(count: number): Promise<void>;
  authenticateBiometric(reason: string): Promise<{ authenticated: boolean; biometryType: string }>;
  getSafeAreaInsets(): Promise<MobileSafeAreaInsets>;
  configureTwoWayAudio(options: MobileAudioSessionOptions): Promise<{ active: boolean }>;
  startNativeDictation(locale: string): Promise<{ text: string }>;
  stopNativeDictation(): Promise<void>;
  setBackgroundKeepAlive(enabled: boolean): Promise<{ active: boolean }>;
}

interface CapacitorPluginHandle {
  [method: string]:
    | ((args?: Record<string, unknown>) => Promise<Record<string, unknown>>)
    | undefined;
}

interface GlobalCapacitorLike {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  Plugins?: {
    PhasorPush?: CapacitorPluginHandle;
    PhasorAudio?: CapacitorPluginHandle;
    PhasorBiometric?: CapacitorPluginHandle;
  };
}

export interface ParsedPhasorDeepLink {
  kind: 'approval' | 'task' | 'pair' | 'bot' | 'unknown';
  taskId?: string;
  approvalId?: string;
  pairCode?: string;
  decision?: 'allow_once' | 'reject_once';
}

export function parsePhasorDeepLink(rawUrl: string): ParsedPhasorDeepLink {
  try {
    const url = new URL(rawUrl);
    const host = url.hostname.toLowerCase();
    const segments = url.pathname.split('/').filter(Boolean);

    if (host === 'approval' || segments[0] === 'approval') {
      const approvalId = host === 'approval' ? segments[0] : segments[1];
      const action = url.searchParams.get('decision');
      return {
        kind: 'approval',
        approvalId,
        taskId: url.searchParams.get('taskId') ?? undefined,
        decision: action === 'allow_once' || action === 'reject_once' ? action : undefined
      };
    }

    if (host === 'task' || segments[0] === 'task') {
      const taskId = host === 'task' ? segments[0] : segments[1];
      return { kind: 'task', taskId };
    }

    if (host === 'pair' || url.searchParams.has('pair')) {
      return {
        kind: 'pair',
        pairCode: url.searchParams.get('code') ?? url.searchParams.get('pair') ?? segments[0]
      };
    }

    if (host === 'bot' || segments[0] === 'bot') {
      return { kind: 'bot' };
    }
  } catch {
    // Ignore malformed URLs
  }
  return { kind: 'unknown' };
}

export function createCapacitorMobileBridge(): PhasorMobileNativeBridge {
  const cap = (globalThis as unknown as { Capacitor?: GlobalCapacitorLike }).Capacitor;
  const isNative = Boolean(cap?.isNativePlatform?.());
  const rawPlatform = cap?.getPlatform?.();
  const platform: MobileDevicePlatform | 'web' =
    rawPlatform === 'ios' || rawPlatform === 'android' ? rawPlatform : 'web';

  return {
    platform,
    isNative,

    async requestPushRegistration() {
      const fn = cap?.Plugins?.PhasorPush?.registerPush;
      if (!isNative || !fn) {
        return { granted: false, token: '' };
      }
      const res = await fn();
      return {
        granted: Boolean(res.granted),
        token: typeof res.token === 'string' ? res.token : ''
      };
    },

    async setBadgeCount(count: number) {
      const fn = cap?.Plugins?.PhasorPush?.setBadgeCount;
      if (isNative && fn) {
        await fn({ count: Math.max(0, Math.floor(count)) });
      }
    },

    async authenticateBiometric(reason: string) {
      const fn = cap?.Plugins?.PhasorBiometric?.authenticate;
      if (!isNative || !fn) {
        return { authenticated: false, biometryType: 'none' };
      }
      const res = await fn({ reason });
      return {
        authenticated: Boolean(res.authenticated),
        biometryType: typeof res.biometryType === 'string' ? res.biometryType : 'biometric'
      };
    },

    async getSafeAreaInsets() {
      const fn = cap?.Plugins?.PhasorBiometric?.getSafeAreaInsets;
      if (!isNative || !fn) {
        return { top: 0, bottom: 0, left: 0, right: 0 };
      }
      const res = await fn();
      return {
        top: Number(res.top ?? 0),
        bottom: Number(res.bottom ?? 0),
        left: Number(res.left ?? 0),
        right: Number(res.right ?? 0)
      };
    },

    async configureTwoWayAudio(options: MobileAudioSessionOptions) {
      const fn = cap?.Plugins?.PhasorAudio?.configureTwoWayAudio;
      if (!isNative || !fn) {
        return { active: false };
      }
      const res = await fn({
        enableEchoCancellation: options.enableEchoCancellation,
        allowBluetooth: options.allowBluetooth,
        sampleRateHz: options.sampleRateHz ?? 24_000
      });
      return { active: Boolean(res.active) };
    },

    async startNativeDictation(locale: string) {
      const fn = cap?.Plugins?.PhasorAudio?.startDictation;
      if (!isNative || !fn) {
        return { text: '' };
      }
      const res = await fn({ locale });
      return { text: typeof res.text === 'string' ? res.text : '' };
    },

    async stopNativeDictation() {
      const fn = cap?.Plugins?.PhasorAudio?.stopDictation;
      if (isNative && fn) {
        await fn();
      }
    },

    async setBackgroundKeepAlive(enabled: boolean) {
      const fn = cap?.Plugins?.PhasorBiometric?.setBackgroundKeepAlive;
      if (!isNative || !fn) {
        return { active: false };
      }
      const res = await fn({ enabled });
      return { active: Boolean(res.active) };
    }
  };
}
