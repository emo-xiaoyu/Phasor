import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { PhasorRuntime } from '../runtime.js';
import { createDaemonApp } from '../server.js';
import { normalizePairingCode, PairingManager } from '../services/pairing.js';
import { TerminalManager } from '../terminal.js';

const cleanups: Array<() => void> = [];

afterEach(() => {
  while (cleanups.length > 0) {
    cleanups.pop()?.();
  }
});

describe('PairingManager', () => {
  it('normalizes formatted pairing codes and enforces one-time redemption', () => {
    expect(normalizePairingCode('123-456')).toBe('123456');
    expect(normalizePairingCode(' 123 456 ')).toBe('123456');

    const mgr = new PairingManager();
    const created = mgr.createPairingCode(120);
    expect(created.code).toMatch(/^\d{3}-\d{3}$/);

    // First redemption succeeds
    expect(mgr.redeemPairingCode(created.code)).toEqual({ ok: true });
    // Second redemption fails (one-time)
    expect(mgr.redeemPairingCode(created.code).ok).toBe(false);
  });

  it('invalidates active pairing codes after repeated wrong guesses', () => {
    const mgr = new PairingManager();
    const created = mgr.createPairingCode(120);
    for (let i = 0; i < 5; i += 1) {
      const wrong = created.rawCode === '000000' ? '111111' : '000000';
      expect(mgr.redeemPairingCode(wrong).ok).toBe(false);
    }
    // Original code is now burned
    expect(mgr.redeemPairingCode(created.code).ok).toBe(false);
  });

  it('locks out a brute-forcing IP with 429 without burning the pairing code for a legitimate client IP', () => {
    const mgr = new PairingManager();
    const created = mgr.createPairingCode(120);
    const wrong = created.rawCode === '000000' ? '111111' : '000000';

    for (let i = 0; i < 5; i += 1) {
      const res = mgr.redeemPairingCode(wrong, '192.168.1.200');
      expect(res.ok).toBe(false);
    }
    // 6th attempt from attacker IP is rate-limited
    const locked = mgr.redeemPairingCode(created.code, '192.168.1.200');
    expect(locked).toMatchObject({ ok: false, rateLimited: true });

    // Legitimate device IP can still redeem the active pairing code!
    const legit = mgr.redeemPairingCode(created.code, '192.168.1.50');
    expect(legit).toEqual({ ok: true });
  });
});

describe('daemon pairing & auth status routes', () => {
  it('creates one-time pairing code, exchanges for access token, and supports token rotation', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-pair-test-'));
    const runtime = new PhasorRuntime(dataDir);
    const terminals = new TerminalManager();
    const app = createDaemonApp({
      runtime,
      terminals,
      host: '127.0.0.1',
      port: 4318,
      dataDir
    });
    cleanups.push(() => {
      terminals.closeAll();
      runtime.dispose();
      fs.rmSync(dataDir, { recursive: true, force: true });
    });

    const createRes = await app.request('/api/auth/pair/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ttlSec: 180 })
    });
    expect(createRes.status).toBe(200);
    const created = (await createRes.json()) as {
      code: string;
      pairUrls: string[];
      requireAccessToken: boolean;
    };
    expect(created.code).toMatch(/^\d{3}-\d{3}$/);
    expect(created.pairUrls.length).toBeGreaterThan(0);
    expect(created.requireAccessToken).toBe(true);

    const exchangeRes = await app.request('/api/auth/pair/exchange', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: created.code, deviceName: 'iPhone Safari' })
    });
    expect(exchangeRes.status).toBe(200);
    const exchanged = (await exchangeRes.json()) as {
      ok: boolean;
      accessToken: string;
      deviceName: string;
    };
    expect(exchanged.ok).toBe(true);
    expect(exchanged.accessToken.length).toBeGreaterThanOrEqual(32);
    expect(exchanged.deviceName).toBe('iPhone Safari');

    // Replaying the same one-time code fails with 401
    const replayRes = await app.request('/api/auth/pair/exchange', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: created.code })
    });
    expect(replayRes.status).toBe(401);

    // Token rotation changes the stored token
    const rotateRes = await app.request('/api/auth/token/rotate', { method: 'POST' });
    expect(rotateRes.status).toBe(200);
    expect(runtime.getAccessControlConfig().accessToken).not.toBe(exchanged.accessToken);

    const statusRes = await app.request('/api/auth/status');
    expect(statusRes.status).toBe(200);
    const status = (await statusRes.json()) as {
      authenticated: boolean;
      requireAccessToken: boolean;
    };
    expect(status.authenticated).toBe(true);
    expect(status.requireAccessToken).toBe(true);
  });
});
