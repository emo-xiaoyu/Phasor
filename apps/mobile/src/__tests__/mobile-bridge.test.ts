import { PhasorClient } from '@phasor/client-sdk';
import { describe, expect, it } from 'vitest';
import {
  buildMobileDiffChunks,
  MobileDaemonSession,
  type PhasorMobileNativeBridge,
  parsePhasorDeepLink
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

  it('chunks large unified diffs with line numbers and truncation guards for mobile rendering', () => {
    const sampleDiff = [
      'diff --git a/src/app.ts b/src/app.ts',
      'index 1111111..2222222 100644',
      '--- a/src/app.ts',
      '+++ b/src/app.ts',
      '@@ -10,3 +10,4 @@ export function run() {',
      ' const a = 1;',
      '-const b = 2;',
      '+const b = 3;',
      '+const c = 4;'
    ].join('\n');

    const chunks = buildMobileDiffChunks(sampleDiff, 3);
    expect(chunks).toHaveLength(1);
    expect(chunks[0]?.filePath).toBe('src/app.ts');
    expect(chunks[0]?.additions).toBe(2);
    expect(chunks[0]?.deletions).toBe(1);
    expect(chunks[0]?.hunks).toBe(1);
    expect(chunks[0]?.lines.length).toBe(3);
    expect(chunks[0]?.truncated).toBe(true);
  });

  it('syncs Browser HUD activity, emergency stop, and origin approval decisions', async () => {
    const calls: Array<{ url: string; method: string; body: string }> = [];
    const client = new PhasorClient({
      baseUrl: 'https://phasor.tailnet.ts.net:4318',
      accessToken: 'tok-mobile',
      fetchImpl: async (url, init) => {
        calls.push({ url, method: init?.method ?? 'GET', body: String(init?.body ?? '') });
        if (url.includes('/api/browser/activity/stop')) {
          return {
            ok: true,
            status: 200,
            text: async () => '{}',
            json: async () => ({
              taskId: 'task-7',
              status: 'stopped',
              stepCount: 3,
              updatedAt: '2026-12-23T12:00:00Z'
            })
          };
        }
        if (url.includes('/api/browser/activity')) {
          return {
            ok: true,
            status: 200,
            text: async () => '{}',
            json: async () => ({
              taskId: 'task-7',
              status: 'running',
              actionLabel: 'Click Deploy',
              stepCount: 3,
              updatedAt: '2026-12-23T11:59:59Z'
            })
          };
        }
        if (url.includes('/api/browser/origin-approvals') && (init?.method ?? 'GET') === 'GET') {
          return {
            ok: true,
            status: 200,
            text: async () => '[]',
            json: async () => [
              {
                requestId: 'orig-9',
                taskId: 'task-7',
                origin: 'https://github.com',
                url: 'https://github.com/settings',
                reason: 'External origin',
                createdAt: '2026-12-23T11:59:59Z'
              }
            ]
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
      deviceId: 'pixel-9',
      deviceName: 'Pixel 9',
      requireBiometric: false,
      bridge: createMockBridge('android'),
      client
    });

    const activity = await session.getBrowserActivity('task-7');
    expect(activity.status).toBe('running');
    expect(activity.actionLabel).toBe('Click Deploy');

    const origins = await session.listBrowserOriginApprovals('task-7');
    expect(origins).toHaveLength(1);
    expect(origins[0]?.origin).toBe('https://github.com');

    await session.decideBrowserOriginApproval('orig-9', 'allow_once');
    const stopped = await session.stopBrowserActivity('task-7');
    expect(stopped.status).toBe('stopped');
    expect(calls.some((c) => c.url.includes('/api/browser/origin-approvals/orig-9/decide'))).toBe(
      true
    );
    expect(calls.some((c) => c.url.includes('/api/browser/activity/stop'))).toBe(true);
  });
});
