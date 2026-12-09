import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import {
  type RelayServerHandle,
  createRelayServer,
  deriveRelayAuthToken
} from '../index.js';

const handles: RelayServerHandle[] = [];

afterEach(async () => {
  while (handles.length > 0) {
    await handles.pop()?.close();
  }
});

function waitForMessage(ws: WebSocket): Promise<string> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timed out waiting for WS message')), 4000);
    ws.once('message', (data) => {
      clearTimeout(timer);
      resolve(String(data));
    });
  });
}

describe('@phasor/relay-server', () => {
  it('relays opaque E2EE payloads between authorized daemon and client and rejects wrong auth', async () => {
    const relay = await createRelayServer({ host: '127.0.0.1', port: 0 });
    handles.push(relay);

    const deviceId = 'phasor-dev-123456';
    const secret = 'super-secret-shared-key-for-e2ee-relay';
    const goodAuth = deriveRelayAuthToken(deviceId, secret);
    const badAuth = deriveRelayAuthToken(deviceId, 'wrong-secret-key-000000');

    const daemonWs = new WebSocket(
      `${relay.wsUrl}?deviceId=${deviceId}&role=daemon&auth=${goodAuth}`
    );
    const daemonReady = JSON.parse(await waitForMessage(daemonWs)) as {
      type: string;
      role: string;
    };
    expect(daemonReady.type).toBe('relay.ready');
    expect(daemonReady.role).toBe('daemon');

    // Unauthorized client must be rejected with 403
    const badClientStatus = await new Promise<number>((resolve) => {
      const badWs = new WebSocket(
        `${relay.wsUrl}?deviceId=${deviceId}&role=client&auth=${badAuth}`
      );
      badWs.on('unexpected-response', (_req, res) => {
        resolve(res.statusCode ?? 0);
      });
      badWs.on('open', () => {
        badWs.close();
        resolve(200);
      });
    });
    expect(badClientStatus).toBe(403);

    // Authorized client connects and exchanges opaque ciphertext with daemon
    const daemonPeerNoticeP = waitForMessage(daemonWs);
    const clientWs = new WebSocket(
      `${relay.wsUrl}?deviceId=${deviceId}&role=client&auth=${goodAuth}`
    );
    const clientReady = JSON.parse(await waitForMessage(clientWs)) as {
      type: string;
      daemonOnline: boolean;
    };
    expect(clientReady.type).toBe('relay.ready');
    expect(clientReady.daemonOnline).toBe(true);
    expect(JSON.parse(await daemonPeerNoticeP)).toMatchObject({
      type: 'relay.peer',
      role: 'client',
      online: true
    });

    const envelope = JSON.stringify({
      type: 'e2ee',
      iv: 'abc123',
      ciphertext: 'opaque-encrypted-blob'
    });
    const daemonRxP = waitForMessage(daemonWs);
    clientWs.send(envelope);
    expect(await daemonRxP).toBe(envelope);

    const health = (await (await fetch(`${relay.url}/health`)).json()) as {
      ok: boolean;
      rooms: number;
      connections: number;
    };
    expect(health.ok).toBe(true);
    expect(health.rooms).toBe(1);
    expect(health.connections).toBe(2);

    clientWs.close();
    daemonWs.close();
  });
});
