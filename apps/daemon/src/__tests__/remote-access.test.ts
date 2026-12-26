import fs from 'node:fs';
import type { IncomingMessage } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { getLanInterfaces } from '../extensions.js';
import {
  isAllowedOrigin,
  isProxiedRequestHeaders,
  isTailscaleHostname,
  verifyWsUpgrade
} from '../routes/middleware.js';
import { PhasorRuntime } from '../runtime.js';
import { createDaemonApp } from '../server.js';
import { inferFriendlyDeviceName, PairingManager } from '../services/pairing.js';
import {
  extractCloudflaredPublicUrl,
  getCloudflaredInstallAsset,
  isCloudflaredNamedConnected,
  normalizeHttpsPublicUrl,
  parseQuickTunnelProvisionResponse,
  parseTailscaleServeStatus,
  TunnelManager
} from '../services/tunnel.js';
import { TerminalManager } from '../terminal.js';

const cleanups: Array<() => void> = [];

afterEach(() => {
  while (cleanups.length > 0) {
    cleanups.pop()?.();
  }
});

describe('remote access security, sessions & tunnel integration', () => {
  it('treats proxied loopback requests as remote and enforces auth even when requireAccessToken is false', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-proxy-auth-'));
    const runtime = new PhasorRuntime(dataDir);
    const terminals = new TerminalManager();
    const pairingManager = new PairingManager(dataDir);
    const tunnelManager = new TunnelManager({ dataDir, port: 4318 });
    // Simulate active Cloudflare tunnel by probing helper logic through allowedOrigins
    const current = runtime.getSanitizedSettings();
    runtime.updateSettings({
      channels: {
        ...current.channels,
        allowLanAccess: true,
        requireAccessToken: false,
        accessToken: 'master-token-99',
        allowedOrigins: ['https://demo-abc.trycloudflare.com']
      }
    });

    const app = createDaemonApp({
      runtime,
      terminals,
      host: '127.0.0.1',
      port: 4318,
      dataDir,
      pairingManager,
      tunnelManager
    });
    cleanups.push(() => {
      tunnelManager.dispose();
      terminals.closeAll();
      runtime.dispose();
      fs.rmSync(dataDir, { recursive: true, force: true });
    });

    expect(isProxiedRequestHeaders({ 'cf-connecting-ip': '203.0.113.10' })).toBe(true);
    expect(isProxiedRequestHeaders({ 'x-forwarded-for': '203.0.113.10' })).toBe(true);
    expect(isProxiedRequestHeaders({ 'tailscale-user-login': 'dev@example.com' })).toBe(true);
    expect(isProxiedRequestHeaders({ host: 'demo-abc.trycloudflare.com' })).toBe(true);
    expect(isProxiedRequestHeaders({ host: '127.0.0.1:4318' })).toBe(false);
    expect(isProxiedRequestHeaders({ host: 'localhost:4318' })).toBe(false);

    // Unauthenticated proxied request from loopback TCP socket MUST fail closed with 401
    const unauthProxied = await app.request(
      '/api/tasks',
      {
        headers: {
          Host: 'demo-abc.trycloudflare.com',
          Origin: 'https://demo-abc.trycloudflare.com',
          'CF-Connecting-IP': '203.0.113.10'
        }
      },
      { incoming: { socket: { remoteAddress: '127.0.0.1' } } } as never
    );
    expect(unauthProxied.status).toBe(401);

    // Authenticated proxied request with allowed origin succeeds
    const authProxied = await app.request(
      '/api/tasks',
      {
        headers: {
          Host: 'demo-abc.trycloudflare.com',
          Origin: 'https://demo-abc.trycloudflare.com',
          'CF-Connecting-IP': '203.0.113.10',
          Authorization: 'Bearer master-token-99'
        }
      },
      { incoming: { socket: { remoteAddress: '127.0.0.1' } } } as never
    );
    expect(authProxied.status).toBe(200);

    // Proxied shutdown MUST be rejected even with valid token
    const shutdownProxied = await app.request(
      '/api/daemon/shutdown',
      {
        method: 'POST',
        headers: {
          Host: 'demo-abc.trycloudflare.com',
          Origin: 'https://demo-abc.trycloudflare.com',
          'CF-Connecting-IP': '203.0.113.10',
          Authorization: 'Bearer master-token-99'
        }
      },
      { incoming: { socket: { remoteAddress: '127.0.0.1' } } } as never
    );
    expect(shutdownProxied.status).toBe(403);
  });

  it('allows Tailscale and explicitly registered tunnel origins while rejecting untrusted origins', () => {
    expect(isTailscaleHostname('100.64.0.1')).toBe(true);
    expect(isTailscaleHostname('100.127.255.254')).toBe(true);
    expect(isTailscaleHostname('100.63.0.1')).toBe(false);
    expect(isTailscaleHostname('workstation.tailnet-abc.ts.net')).toBe(true);

    expect(isAllowedOrigin('http://100.88.12.5:4318', true)).toBe(true);
    expect(
      isAllowedOrigin('https://workstation.tailnet-abc.ts.net', false, { remoteTunnelActive: true })
    ).toBe(true);
    expect(
      isAllowedOrigin('https://live-slug.trycloudflare.com', false, {
        remoteTunnelActive: true,
        allowedOrigins: ['https://live-slug.trycloudflare.com']
      })
    ).toBe(true);
    expect(
      isAllowedOrigin('https://other-slug.trycloudflare.com', false, {
        remoteTunnelActive: true,
        allowedOrigins: ['https://live-slug.trycloudflare.com']
      })
    ).toBe(false);
    expect(isAllowedOrigin('https://evil.example.com', true, { remoteTunnelActive: true })).toBe(
      false
    );
  });

  it('persists per-device paired sessions, revokes individual devices, and enforces one-time WS tickets', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-sessions-test-'));
    const runtime = new PhasorRuntime(dataDir);
    const terminals = new TerminalManager();
    const pairingManager = new PairingManager(dataDir);
    const rebindCalls: Array<'127.0.0.1' | '0.0.0.0'> = [];
    let liveBoundHost: '127.0.0.1' | '0.0.0.0' = '127.0.0.1';

    const app = createDaemonApp({
      runtime,
      terminals,
      host: '127.0.0.1',
      port: 4318,
      dataDir,
      pairingManager,
      getBoundHost: () => liveBoundHost,
      onRebindHost: (next) => {
        rebindCalls.push(next);
        liveBoundHost = next;
      }
    });
    cleanups.push(() => {
      terminals.closeAll();
      runtime.dispose();
      fs.rmSync(dataDir, { recursive: true, force: true });
    });

    // Toggling allowLanAccess via PATCH /api/settings triggers hot-rebind without daemon restart
    const toggleRes = await app.request('/api/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channels: { allowLanAccess: true } })
    });
    expect(toggleRes.status).toBe(200);
    expect(rebindCalls).toEqual(['0.0.0.0']);

    const infoRes = await app.request('/api/channels/info');
    const info = (await infoRes.json()) as { boundHost: string; needsRebind: boolean };
    expect(info.boundHost).toBe('0.0.0.0');
    expect(info.needsRebind).toBe(false);

    // Pair Device A
    const pairA = (await (
      await app.request('/api/auth/pair/create', { method: 'POST' })
    ).json()) as {
      code: string;
      pairEndpoints: Array<{ url: string; channel: string }>;
    };
    expect(pairA.pairEndpoints.length).toBeGreaterThan(0);

    const exA = (await (
      await app.request(
        '/api/auth/pair/exchange',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code: pairA.code,
            deviceName:
              'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'
          })
        },
        { incoming: { socket: { remoteAddress: '192.168.1.44' } } } as never
      )
    ).json()) as { ok: boolean; accessToken: string; sessionId: string; deviceName: string };

    expect(exA.ok).toBe(true);
    expect(exA.deviceName).toBe('iPhone · Safari');
    expect(exA.sessionId).toMatch(/^sess_/);

    // Pair Device B
    const pairB = (await (
      await app.request('/api/auth/pair/create', { method: 'POST' })
    ).json()) as {
      code: string;
    };
    const exB = (await (
      await app.request(
        '/api/auth/pair/exchange',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: pairB.code, deviceName: 'My Pixel' })
        },
        { incoming: { socket: { remoteAddress: '192.168.1.45' } } } as never
      )
    ).json()) as { ok: boolean; accessToken: string; sessionId: string; deviceName: string };
    expect(exB.deviceName).toBe('My Pixel');
    expect(exB.accessToken).not.toBe(exA.accessToken);

    // Raw tokens must NEVER be stored on disk
    const rawStore = fs.readFileSync(path.join(dataDir, 'paired-sessions.json'), 'utf8');
    expect(rawStore).not.toContain(exA.accessToken);
    expect(rawStore).not.toContain(exB.accessToken);

    // Both devices authenticate cleanly and can mint single-use WS tickets
    const ticketRes = await app.request(
      '/api/auth/ws-ticket',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${exA.accessToken}` }
      },
      { incoming: { socket: { remoteAddress: '192.168.1.44' } } } as never
    );
    expect(ticketRes.status).toBe(200);
    const ticketBody = (await ticketRes.json()) as { ticket: string; ttlSec: number };
    expect(ticketBody.ticket).toMatch(/^wst_/);

    const wsReq = {
      headers: { host: '192.168.1.10:4318' },
      socket: { remoteAddress: '192.168.1.44' }
    } as unknown as IncomingMessage;
    const wsCfg = {
      allowLanAccess: true,
      requireAccessToken: true,
      accessToken: runtime.getAccessControlConfig().accessToken,
      verifySessionToken: (tok: string, ip?: string) => pairingManager.verifySessionToken(tok, ip),
      redeemWsTicket: (t: string) => pairingManager.redeemWsTicket(t)
    };
    const firstUpgrade = verifyWsUpgrade(
      wsReq,
      new URL(`ws://192.168.1.10:4318/ws?ticket=${ticketBody.ticket}`),
      wsCfg
    );
    expect(firstUpgrade).toMatchObject({
      ok: true,
      isDirectLoopback: false,
      authMethod: 'ticket'
    });

    // Replaying the exact same single-use WS ticket MUST fail
    const replayUpgrade = verifyWsUpgrade(
      wsReq,
      new URL(`ws://192.168.1.10:4318/ws?ticket=${ticketBody.ticket}`),
      wsCfg
    );
    expect(replayUpgrade).toEqual({ ok: false, statusCode: 401, reason: 'Unauthorized' });

    // Revoke Device A only; Device B must stay authenticated
    const delRes = await app.request(`/api/auth/sessions/${exA.sessionId}`, { method: 'DELETE' });
    expect(delRes.status).toBe(200);

    const statusA = (await (
      await app.request(
        '/api/auth/status',
        { headers: { Authorization: `Bearer ${exA.accessToken}` } },
        { incoming: { socket: { remoteAddress: '192.168.1.44' } } } as never
      )
    ).json()) as { authenticated: boolean };
    expect(statusA.authenticated).toBe(false);

    const statusB = (await (
      await app.request(
        '/api/auth/status',
        { headers: { Authorization: `Bearer ${exB.accessToken}` } },
        { incoming: { socket: { remoteAddress: '192.168.1.45' } } } as never
      )
    ).json()) as { authenticated: boolean; deviceName: string | null };
    expect(statusB.authenticated).toBe(true);
    expect(statusB.deviceName).toBe('My Pixel');

    // Reloading PairingManager from disk preserves Device B
    const reloaded = new PairingManager(dataDir);
    expect(reloaded.verifySessionToken(exB.accessToken)?.id).toBe(exB.sessionId);
    expect(reloaded.verifySessionToken(exA.accessToken)).toBeNull();
  });

  it('parses cloudflared URLs, tailscale serve JSON, device names, and LAN interface metadata', () => {
    const cfBanner = [
      '2026-12-18T01:00:00Z INF +------------------------------------------------------------+',
      '2026-12-18T01:00:00Z INF |  Your quick Tunnel has been created! Visit it at:          |',
      '2026-12-18T01:00:00Z INF |  https://solar-prism-wave.trycloudflare.com                |',
      '2026-12-18T01:00:00Z INF +------------------------------------------------------------+'
    ].join('\n');
    expect(extractCloudflaredPublicUrl(cfBanner)).toBe(
      'https://solar-prism-wave.trycloudflare.com'
    );
    expect(extractCloudflaredPublicUrl('no url here')).toBeNull();

    expect(normalizeHttpsPublicUrl('phasor.example.com')).toBe('https://phasor.example.com');
    expect(normalizeHttpsPublicUrl('https://phasor.example.com/path')).toBe(
      'https://phasor.example.com'
    );
    expect(normalizeHttpsPublicUrl('http://phasor.example.com')).toBeNull();
    expect(normalizeHttpsPublicUrl('https://localhost:4318')).toBeNull();
    expect(
      isCloudflaredNamedConnected(
        '2026-12-18T02:00:00Z INF Registered tunnel connection connIndex=0'
      )
    ).toBe(true);
    expect(
      parseQuickTunnelProvisionResponse(
        JSON.stringify({
          success: true,
          result: {
            id: '425db879-f959-465e-8323-f493636fd6d1',
            hostname: 'solar-prism-wave.trycloudflare.com',
            account_tag: 'acct123',
            secret: 'secret456'
          }
        })
      )
    ).toEqual({
      id: '425db879-f959-465e-8323-f493636fd6d1',
      publicUrl: 'https://solar-prism-wave.trycloudflare.com',
      accountTag: 'acct123',
      secret: 'secret456'
    });
    expect(parseQuickTunnelProvisionResponse(JSON.stringify({ success: false }))).toBeNull();
    expect(
      parseQuickTunnelProvisionResponse(
        JSON.stringify({
          success: true,
          result: { id: '1', hostname: 'evil.example.com', account_tag: 'a', secret: 'b' }
        })
      )
    ).toBeNull();

    const tsJson = JSON.stringify({
      Web: {
        'workstation.tail1234.ts.net:443': {
          Handlers: {
            '/': { Proxy: 'http://127.0.0.1:4318' }
          }
        }
      }
    });
    expect(parseTailscaleServeStatus(tsJson, 4318)).toEqual({
      running: true,
      httpsUrl: 'https://workstation.tail1234.ts.net'
    });
    expect(parseTailscaleServeStatus(tsJson, 9999)).toEqual({
      running: false,
      httpsUrl: null
    });

    expect(getCloudflaredInstallAsset('win32', 'x64')?.fileName).toBe('cloudflared.exe');
    expect(getCloudflaredInstallAsset('darwin', 'arm64')?.isTgz).toBe(true);
    expect(inferFriendlyDeviceName('Mozilla/5.0 (Linux; Android 15) Chrome/130.0.0.0 Mobile')).toBe(
      'Android · Chrome'
    );

    const ifaces = getLanInterfaces(4318);
    expect(Array.isArray(ifaces)).toBe(true);
    if (ifaces.length > 0) {
      expect(ifaces.filter((item) => item.recommended).length).toBe(1);
    }
  });
});
