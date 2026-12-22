import fs from 'node:fs';
import type { IncomingMessage } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createAuthMiddleware, verifyWsUpgrade } from '../routes/middleware.js';
import { PhasorRuntime } from '../runtime.js';
import { createDaemonApp } from '../server.js';
import { TerminalManager } from '../terminal.js';

const cleanups: Array<() => void> = [];

function createTestHarness() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-auth-hardening-'));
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
  return { runtime, app };
}

afterEach(() => {
  while (cleanups.length > 0) {
    cleanups.pop()?.();
  }
});

describe('LAN auth hardening', () => {
  it('fails closed on HTTP API when requireAccessToken is true and accessToken is empty', async () => {
    const middleware = createAuthMiddleware(() => ({
      allowLanAccess: true,
      requireAccessToken: true,
      accessToken: ''
    }));

    const { Hono } = await import('hono');
    const app = new Hono();
    app.use('/api/*', middleware);
    app.get('/api/tasks', (c) => c.json({ ok: true }));

    const remoteRes = await app.request(
      '/api/tasks',
      { method: 'GET' },
      { incoming: { socket: { remoteAddress: '192.168.1.50' } } } as never
    );
    expect(remoteRes.status).toBe(401);

    const localRes = await app.request(
      '/api/tasks',
      { method: 'GET' },
      { incoming: { socket: { remoteAddress: '127.0.0.1' } } } as never
    );
    expect(localRes.status).toBe(200);
  });

  it('fails closed on WS and terminal WS upgrades when requireAccessToken is true and accessToken is empty', () => {
    const req = {
      headers: { host: '192.168.1.10:4318' },
      socket: { remoteAddress: '192.168.1.50' }
    } as unknown as IncomingMessage;

    const wsEmptyToken = verifyWsUpgrade(
      req,
      new URL('ws://192.168.1.10:4318/ws'),
      { allowLanAccess: true, requireAccessToken: true, accessToken: '' }
    );
    expect(wsEmptyToken).toEqual({ ok: false, statusCode: 401, reason: 'Unauthorized' });

    const termEmptyToken = verifyWsUpgrade(
      req,
      new URL('ws://192.168.1.10:4318/ws/terminal?taskId=t1'),
      { allowLanAccess: true, requireAccessToken: true, accessToken: '' }
    );
    expect(termEmptyToken).toEqual({ ok: false, statusCode: 401, reason: 'Unauthorized' });

    const maskedToken = verifyWsUpgrade(
      req,
      new URL(`ws://192.168.1.10:4318/ws/terminal?taskId=t1&token=${encodeURIComponent('••••••••')}`),
      { allowLanAccess: true, requireAccessToken: true, accessToken: 'real-secret-123' }
    );
    expect(maskedToken).toEqual({ ok: false, statusCode: 401, reason: 'Unauthorized' });

    const validToken = verifyWsUpgrade(
      req,
      new URL('ws://192.168.1.10:4318/ws/terminal?taskId=t1&token=real-secret-123'),
      { allowLanAccess: true, requireAccessToken: true, accessToken: 'real-secret-123' }
    );
    expect(validToken).toMatchObject({
      ok: true,
      isDirectLoopback: false,
      sessionId: null,
      authMethod: 'access_token'
    });
  });

  it('reports authenticated: false from /api/auth/status when requireAccessToken is true with empty accessToken', async () => {
    const { runtime, app } = createTestHarness();
    const current = runtime.getSanitizedSettings();
    runtime.updateSettings({
      channels: {
        ...current.channels,
        allowLanAccess: true,
        requireAccessToken: true,
        accessToken: ''
      }
    });

    const res = await app.request(
      '/api/auth/status',
      { method: 'GET' },
      { incoming: { socket: { remoteAddress: '192.168.1.50' } } } as never
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { authenticated: boolean; requireAccessToken: boolean };
    expect(body.requireAccessToken).toBe(true);
    expect(body.authenticated).toBe(false);
  });

  it('requires configured and matching verification token on HTTP /api/bot/im/feishu/webhook', async () => {
    const { runtime, app } = createTestHarness();

    // Unconfigured verification token must reject public HTTP webhook
    const unconfiguredRes = await app.request('/api/bot/im/feishu/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: { message: { content: '{"text":"hi"}' } } })
    });
    expect(unconfiguredRes.status).toBe(401);

    // Configure verification token
    const current = runtime.getSanitizedSettings();
    runtime.updateSettings({
      bot: {
        ...current.bot,
        im: {
          ...current.bot.im,
          feishuVerificationToken: 'feishu-verify-secret'
        }
      }
    });

    // Omitted header.token must be rejected (not bypassed)
    const missingTokenRes = await app.request('/api/bot/im/feishu/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: { message: { content: '{"text":"hi"}' } } })
    });
    expect(missingTokenRes.status).toBe(401);

    // Wrong token must be rejected
    const wrongTokenRes = await app.request('/api/bot/im/feishu/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        header: { event_id: 'evt-1', token: 'wrong-token' },
        event: { message: { content: '{"text":"hi"}' } }
      })
    });
    expect(wrongTokenRes.status).toBe(401);

    // Matching challenge must succeed
    const challengeRes = await app.request('/api/bot/im/feishu/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ challenge: 'ch-123', token: 'feishu-verify-secret' })
    });
    expect(challengeRes.status).toBe(200);
    expect(await challengeRes.json()).toEqual({ challenge: 'ch-123' });

    // Matching v2 event must succeed
    const validEventRes = await app.request('/api/bot/im/feishu/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        header: { event_id: 'evt-2', token: 'feishu-verify-secret' },
        event: { message: { chat_id: 'oc_1' } }
      })
    });
    expect(validEventRes.status).toBe(200);
    expect(await validEventRes.json()).toEqual({ ok: true });
  });
});
