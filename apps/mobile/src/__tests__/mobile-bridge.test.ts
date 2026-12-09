import { PhasorClient } from '@phasor/client-sdk';
import { describe, expect, it } from 'vitest';
import {
  MobileDaemonSession,
  parsePhasorDeepLink,
  type PhasorMobileNativeBridge
} from '../index.js';

function createMockBridge(platform: 'ios' | 'android' = 'ios'): PhasorMobileNativeBridge {
  return {
    platform,
    isNative: true,
    async requestPushRegistration() {
      return { granted: true, token: 'apns-token-123456' };
    },
    async setBadgeCount() {},
    async authenticateBiometric() {
      return { authenticated: true, biometryType: platform === 'ios' ? 'faceID' : 'biometric' };
    },
    async getSafeAreaInsets() {
      return { top: 47, bottom: 34, left: 0, right: 0 };
    },
    async configureTwoWayAudio() {
      return { active: true };
    },
    async startNativeDictation() {
      return { text: '检查 Phasor 构建状态' };
    },
    async stopNativeDictation() {},
    async setBackgroundKeepAlive(enabled) {
      return { active: enabled };
    }
  };
}

describe('@phasor/mobile native shell bridge & session', () => {
  it('parses phasor:// deep links for approvals, tasks, and pairing', () => {
    expect(
      parsePhasorDeepLink('phasor://approval/appr-42?taskId=task-7&decision=allow_once')
    ).toEqual({
      kind: 'approval',
      approvalId: 'appr-42',
      taskId: 'task-7',
      decision: 'allow_once'
    });

    expect(parsePhasorDeepLink('phasor://task/task-99')).toEqual({
      kind: 'task',
      taskId: 'task-99'
    });

    expect(parsePhasorDeepLink('phasor://pair?code=849201')).toEqual({
      kind: 'pair',
      pairCode: '849201'
    });
  });

  it('enforces biometric unlock, registers push token, and resolves lock-screen approval', async () => {
    const requests: Array<{ url: string; body: string }> = [];
    const client = new PhasorClient({
      baseUrl: 'https://phasor.tailnet.ts.net:4318',
      accessToken: 'tok-mobile',
      fetchImpl: async (url, init) => {
        requests.push({ url, body: String(init?.body ?? '') });
        if (url.endsWith('/api/mobile/devices/register')) {
          const parsed = JSON.parse(String(init?.body ?? '{}'));
          return {
            ok: true,
            status: 201,
            text: async () => '{}',
            json: async () => ({
              ...parsed,
              registeredAt: '2026-12-09T00:00:00Z',
              lastSeenAt: '2026-12-09T00:00:00Z'
            })
          };
        }
        return {
          ok: true,
          status: 200,
          text: async () => '{}',
          json: async () => ({ ok: true })
        };
      }
    });

    const session = new MobileDaemonSession({
      daemonUrl: 'https://phasor.tailnet.ts.net:4318',
      accessToken: 'tok-mobile',
      deviceId: 'iphone-16-pro',
      deviceName: 'iPhone 16 Pro',
      requireBiometric: true,
      bridge: createMockBridge('ios'),
      client
    });

    await expect(session.registerDeviceWithDaemon()).rejects.toThrow(/MOBILE_LOCKED/);
    expect(await session.unlock()).toBe(true);

    const registered = await session.registerDeviceWithDaemon();
    expect(registered.platform).toBe('ios');
    expect(registered.pushToken).toBe('apns-token-123456');

    const pushHandled = await session.handlePushAction({
      actionId: 'approve',
      approvalId: 'appr-42',
      taskId: 'task-7'
    });
    expect(pushHandled.handled).toBe(true);
    expect(requests[1]?.url).toContain('/api/approvals/appr-42/resolve');
    expect(requests[1]?.body).toContain('allow_once');
  });
});
