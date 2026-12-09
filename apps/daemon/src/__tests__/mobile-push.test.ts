import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  MobileDeviceRegistry,
  MobilePushDispatcher,
  signApnsJwt,
  signFcmServiceAccountJwt
} from '../services/mobile-push.js';

const cleanups: Array<() => void> = [];

afterEach(() => {
  while (cleanups.length > 0) {
    cleanups.pop()?.();
  }
});

describe('MobilePushDispatcher (APNs ES256 & FCM HTTP v1)', () => {
  it('signs valid ES256 APNs JWT and RS256 FCM JWT tokens', () => {
    const ec = crypto.generateKeyPairSync('ec', {
      namedCurve: 'P-256',
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      publicKeyEncoding: { type: 'spki', format: 'pem' }
    });
    const apnsJwt = signApnsJwt(
      {
        keyId: 'KEY1234567',
        teamId: 'TEAM123456',
        bundleId: 'dev.phasor.mobile',
        privateKeyPem: ec.privateKey,
        sandbox: true
      },
      1_700_000_000
    );
    const [h, p, sig] = apnsJwt.split('.');
    expect(JSON.parse(Buffer.from(h!, 'base64url').toString('utf8'))).toMatchObject({
      alg: 'ES256',
      kid: 'KEY1234567'
    });
    expect(JSON.parse(Buffer.from(p!, 'base64url').toString('utf8'))).toMatchObject({
      iss: 'TEAM123456',
      iat: 1_700_000_000
    });
    const verified = crypto.verify(
      'sha256',
      Buffer.from(`${h}.${p}`, 'utf8'),
      { key: ec.publicKey, dsaEncoding: 'ieee-p1363' },
      Buffer.from(sig!, 'base64url')
    );
    expect(verified).toBe(true);

    const rsa = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      publicKeyEncoding: { type: 'spki', format: 'pem' }
    });
    const fcmJwt = signFcmServiceAccountJwt(
      {
        project_id: 'phasor-prod',
        client_email: 'fcm@phasor-prod.iam.gserviceaccount.com',
        private_key: rsa.privateKey
      },
      1_700_000_000
    );
    const [fh, fp, fsig] = fcmJwt.split('.');
    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${fh}.${fp}`);
    expect(verifier.verify(rsa.publicKey, Buffer.from(fsig!, 'base64url'))).toBe(true);
  });

  it('dispatches Android notifications over FCM HTTP v1 and prunes 404 unregistered tokens', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-push-'));
    const prevFcm = process.env.PHASOR_FCM_SERVICE_ACCOUNT_JSON;
    cleanups.push(() => {
      if (prevFcm === undefined) delete process.env.PHASOR_FCM_SERVICE_ACCOUNT_JSON;
      else process.env.PHASOR_FCM_SERVICE_ACCOUNT_JSON = prevFcm;
      fs.rmSync(dir, { recursive: true, force: true });
    });

    const rsa = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      publicKeyEncoding: { type: 'spki', format: 'pem' }
    });
    process.env.PHASOR_FCM_SERVICE_ACCOUNT_JSON = JSON.stringify({
      project_id: 'phasor-demo',
      client_email: 'bot@phasor-demo.iam.gserviceaccount.com',
      private_key: rsa.privateKey
    });

    const registry = new MobileDeviceRegistry(dir);
    registry.register({
      deviceId: 'android-ok',
      platform: 'android',
      pushToken: 'fcm-token-good',
      deviceName: 'Pixel',
      appVersion: '0.4.0',
      biometricEnabled: true,
      supportsTwoWayAudio: true
    });
    registry.register({
      deviceId: 'android-stale',
      platform: 'android',
      pushToken: 'fcm-token-dead',
      deviceName: 'OldPhone',
      appVersion: '0.4.0',
      biometricEnabled: false,
      supportsTwoWayAudio: true
    });

    const calls: string[] = [];
    const dispatcher = new MobilePushDispatcher(registry, async (url, init) => {
      const u = String(url);
      calls.push(u);
      if (u.includes('oauth2.googleapis.com')) {
        return new Response(JSON.stringify({ access_token: 'ya29.mock', expires_in: 3600 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      const bodyStr = String(init?.body ?? '');
      if (bodyStr.includes('fcm-token-dead')) {
        return new Response('UNREGISTERED', { status: 404 });
      }
      return new Response(JSON.stringify({ name: 'projects/phasor-demo/messages/1' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    });

    const results = await dispatcher.dispatchToAll({
      title: 'Approval Required',
      body: 'Approve bash command in Phasor',
      category: 'approval',
      taskId: 'task-1'
    });

    expect(results).toHaveLength(2);
    expect(results.find((r) => r.deviceId === 'android-ok')?.ok).toBe(true);
    expect(results.find((r) => r.deviceId === 'android-stale')?.ok).toBe(false);
    // Stale 404 token must be automatically pruned from registry
    expect(registry.list().map((d) => d.deviceId)).toEqual(['android-ok']);
    expect(calls.some((u) => u.includes('/projects/phasor-demo/messages:send'))).toBe(true);
  });
});
