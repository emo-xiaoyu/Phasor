import fs from 'node:fs';
import type { IncomingMessage } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  isAllowedOrigin,
  timingSafeTokenEqual,
  verifyWsUpgrade
} from '../routes/middleware.js';
import { PhasorRuntime } from '../runtime.js';
import { createDaemonApp } from '../server.js';
import { TerminalManager } from '../terminal.js';

const cleanups: Array<() => void> = [];

afterEach(() => {
  while (cleanups.length > 0) {
    cleanups.pop()!();
  }
});

function createTestDaemon() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-daemon-test-'));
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
  return { app, runtime, dataDir };
}

describe('daemon security helpers', () => {
  it('enforces origin whitelist for loopback and optional LAN access', () => {
    expect(isAllowedOrigin('http://127.0.0.1:4318', false)).toBe(true);
    expect(isAllowedOrigin('http://localhost:5173', false)).toBe(true);
    expect(isAllowedOrigin('https://evil.example.com', false)).toBe(false);
    expect(isAllowedOrigin('null', true)).toBe(false);
    expect(isAllowedOrigin('http://192.168.1.50:4318', false)).toBe(false);
    expect(isAllowedOrigin('http://192.168.1.50:4318', true)).toBe(true);
  });

  it('compares tokens in constant time', () => {
    expect(timingSafeTokenEqual('secret-123', 'secret-123')).toBe(true);
    expect(timingSafeTokenEqual('secret-123', 'secret-124')).toBe(false);
    expect(timingSafeTokenEqual('', 'secret-123')).toBe(false);
  });

  it('validates WebSocket upgrades against origin, LAN flag, and access token', () => {
    const mkReq = (remoteAddress: string, headers: Record<string, string> = {}) =>
      ({
        headers,
        socket: { remoteAddress }
      }) as unknown as IncomingMessage;

    const url = new URL('http://127.0.0.1:4318/ws/terminal?taskId=t1');

    // Malicious cross-site origin blocked even on loopback
    const badOrigin = verifyWsUpgrade(
      mkReq('127.0.0.1', { origin: 'https://attacker.tld' }),
      url,
      { allowLanAccess: false, requireAccessToken: false, accessToken: '' }
    );
    expect(badOrigin.ok).toBe(false);

    // Remote IP blocked when LAN disabled
    const lanBlocked = verifyWsUpgrade(mkReq('192.168.1.99'), url, {
      allowLanAccess: false,
      requireAccessToken: false,
      accessToken: ''
    });
    expect(lanBlocked.ok).toBe(false);

    // Remote IP requires valid token when requireAccessToken is true
    const missingToken = verifyWsUpgrade(mkReq('192.168.1.99'), url, {
      allowLanAccess: true,
      requireAccessToken: true,
      accessToken: 'top-secret'
    });
    expect(missingToken.ok).toBe(false);

    const validTokenUrl = new URL('http://192.168.1.10:4318/ws/terminal?taskId=t1&token=top-secret');
    const allowed = verifyWsUpgrade(mkReq('192.168.1.99'), validTokenUrl, {
      allowLanAccess: true,
      requireAccessToken: true,
      accessToken: 'top-secret'
    });
    expect(allowed.ok).toBe(true);
  });
});

describe('daemon HTTP app', () => {
  it('serves health check and rejects malicious cross-origin requests', async () => {
    const { app } = createTestDaemon();

    const health = await app.request('/api/health');
    expect(health.status).toBe(200);
    const healthBody = (await health.json()) as { ok: boolean; service: string };
    expect(healthBody.ok).toBe(true);
    expect(healthBody.service).toBe('phasor-daemon');

    const crossSite = await app.request('/api/tasks', {
      headers: { Origin: 'https://evil.example.com' }
    });
    expect(crossSite.status).toBe(403);
  });

  it('returns 400 on malformed JSON instead of unhandled 500', async () => {
    const { app } = createTestDaemon();
    const res = await app.request('/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{ bad json'
    });
    expect(res.status).toBe(400);
  });

  it('enforces real unmasked accessToken on remote requests', async () => {
    const { app, runtime } = createTestDaemon();
    runtime.updateSettings({
      channels: {
        allowLanAccess: true,
        requireAccessToken: true,
        accessToken: 'real-lan-token-99',
        webhooks: []
      }
    });

    // Verify sanitized settings still mask the token
    expect(runtime.getSanitizedSettings().channels.accessToken).toBe('••••••••');
    // Verify access control config uses the real unmasked token
    expect(runtime.getAccessControlConfig().accessToken).toBe('real-lan-token-99');

    const resUnauth = await app.request(
      '/api/tasks',
      {},
      { incoming: { socket: { remoteAddress: '192.168.1.42' } } }
    );
    expect(resUnauth.status).toBe(401);

    const resMasked = await app.request(
      `/api/tasks?token=${encodeURIComponent('••••••••')}`,
      {},
      { incoming: { socket: { remoteAddress: '192.168.1.42' } } }
    );
    expect(resMasked.status).toBe(401);

    const resValid = await app.request(
      '/api/tasks',
      { headers: { Authorization: 'Bearer real-lan-token-99' } },
      { incoming: { socket: { remoteAddress: '192.168.1.42' } } }
    );
    expect(resValid.status).toBe(200);
  });
});
