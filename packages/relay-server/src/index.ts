import crypto from 'node:crypto';
import http from 'node:http';
import { type RawData, type WebSocket, WebSocketServer } from 'ws';

export interface RelayServerOptions {
  host?: string;
  port?: number;
  maxRooms?: number;
  maxPayloadBytes?: number;
}

export interface RelayServerHandle {
  server: http.Server;
  wss: WebSocketServer;
  port: number;
  url: string;
  wsUrl: string;
  getStats: () => { rooms: number; connections: number; uptimeSec: number };
  close: () => Promise<void>;
}

interface RelayRoom {
  deviceId: string;
  authDigest: Buffer;
  daemon: WebSocket | null;
  clients: Set<WebSocket>;
  updatedAt: number;
}

/**
 * Computes the room authorization digest from deviceId + sharedSecret.
 * The relay server only ever sees this HMAC digest and never receives the raw sharedSecret.
 */
export function deriveRelayAuthToken(deviceId: string, sharedSecret: string): string {
  return crypto
    .createHmac('sha256', sharedSecret)
    .update(`phasor-relay:v1:${deviceId}`)
    .digest('hex');
}

function hashAuthToken(token: string): Buffer {
  return crypto.createHash('sha256').update(token, 'utf8').digest();
}

function timingSafeDigestEqual(a: Buffer, b: Buffer): boolean {
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function sendJson(ws: WebSocket | null, payload: Record<string, unknown>): void {
  if (ws?.readyState !== 1) return;
  try {
    ws.send(JSON.stringify(payload));
  } catch {
    // Ignore closed socket send error
  }
}

export async function createRelayServer(
  options: RelayServerOptions = {}
): Promise<RelayServerHandle> {
  const host = options.host ?? '127.0.0.1';
  const requestedPort = options.port ?? 8787;
  const maxRooms = options.maxRooms ?? 2000;
  const maxPayloadBytes = options.maxPayloadBytes ?? 4 * 1024 * 1024;
  const startedAt = Date.now();

  const rooms = new Map<string, RelayRoom>();

  const getStats = () => {
    let connections = 0;
    for (const room of rooms.values()) {
      if (room.daemon && room.daemon.readyState === 1) connections += 1;
      connections += room.clients.size;
    }
    return {
      rooms: rooms.size,
      connections,
      uptimeSec: Math.round((Date.now() - startedAt) / 1000)
    };
  };

  const server = http.createServer((req, res) => {
    if (req.url === '/health' || req.url === '/') {
      const stats = getStats();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, service: 'phasor-relay', ...stats }));
      return;
    }
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
  });

  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: maxPayloadBytes
  });

  server.on('upgrade', (request, socket, head) => {
    socket.on('error', () => {
      try {
        socket.destroy();
      } catch {
        // Ignore socket cleanup errors
      }
    });

    const parsed = new URL(request.url ?? '/', `http://${request.headers.host ?? '127.0.0.1'}`);
    if (parsed.pathname !== '/ws' && parsed.pathname !== '/') {
      socket.destroy();
      return;
    }

    const deviceId = (parsed.searchParams.get('deviceId') ?? '').trim();
    const role = parsed.searchParams.get('role') === 'daemon' ? 'daemon' : 'client';
    const authToken =
      (parsed.searchParams.get('auth') ?? '').trim() ||
      String(request.headers['x-phasor-relay-auth'] ?? '').trim();

    if (!deviceId || deviceId.length > 80 || !authToken || authToken.length < 16) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    const authDigest = hashAuthToken(authToken);
    const existing = rooms.get(deviceId);
    if (existing) {
      if (!timingSafeDigestEqual(existing.authDigest, authDigest)) {
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }
    } else if (role !== 'daemon') {
      // Only an authenticated daemon may initialize a new device room to prevent client room-squatting
      socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
      socket.destroy();
      return;
    } else if (rooms.size >= maxRooms) {
      socket.write('HTTP/1.1 503 Service Unavailable\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
      ws.on('error', () => {
        try {
          ws.terminate();
        } catch {
          // Ignore ws cleanup errors
        }
      });

      let room = rooms.get(deviceId);
      if (room) {
        // Re-verify authDigest synchronously inside handleUpgrade to eliminate TOCTOU upgrade race
        if (!timingSafeDigestEqual(room.authDigest, authDigest)) {
          try {
            ws.close(1008, 'Forbidden');
          } catch {
            ws.terminate();
          }
          return;
        }
      } else {
        if (role !== 'daemon' || rooms.size >= maxRooms) {
          try {
            ws.close(1008, role !== 'daemon' ? 'Daemon offline' : 'Server capacity reached');
          } catch {
            ws.terminate();
          }
          return;
        }
        room = {
          deviceId,
          authDigest,
          daemon: null,
          clients: new Set(),
          updatedAt: Date.now()
        };
        rooms.set(deviceId, room);
      }
      room.updatedAt = Date.now();

      if (role === 'daemon') {
        if (room.daemon && room.daemon !== ws) {
          try {
            room.daemon.close(1000, 'Replaced by newer daemon connection');
          } catch {
            // Ignore
          }
        }
        room.daemon = ws;
        sendJson(ws, {
          type: 'relay.ready',
          deviceId,
          role: 'daemon',
          clientCount: room.clients.size
        });
        for (const client of room.clients) {
          sendJson(client, { type: 'relay.peer', role: 'daemon', online: true });
        }
      } else {
        const MAX_CLIENTS_PER_ROOM = 32;
        if (room.clients.size >= MAX_CLIENTS_PER_ROOM) {
          try {
            ws.close(1013, 'Too many clients in room');
          } catch {
            ws.terminate();
          }
          return;
        }
        room.clients.add(ws);
        sendJson(ws, {
          type: 'relay.ready',
          deviceId,
          role: 'client',
          daemonOnline: Boolean(room.daemon && room.daemon.readyState === 1)
        });
        sendJson(room.daemon, {
          type: 'relay.peer',
          role: 'client',
          online: true,
          clientCount: room.clients.size
        });
      }

      ws.on('message', (data: RawData, isBinary: boolean) => {
        const activeRoom = rooms.get(deviceId);
        if (!activeRoom) return;
        activeRoom.updatedAt = Date.now();

        const MAX_BUFFERED_BYTES = maxPayloadBytes * 2;
        // Forward opaque ciphertext frames strictly between daemon <-> authorized clients
        if (role === 'daemon') {
          for (const client of activeRoom.clients) {
            if (client.readyState === 1 && client.bufferedAmount < MAX_BUFFERED_BYTES) {
              client.send(data, { binary: isBinary });
            }
          }
        } else if (
          activeRoom.daemon &&
          activeRoom.daemon.readyState === 1 &&
          activeRoom.daemon.bufferedAmount < MAX_BUFFERED_BYTES
        ) {
          activeRoom.daemon.send(data, { binary: isBinary });
        }
      });

      ws.on('close', () => {
        const activeRoom = rooms.get(deviceId);
        if (!activeRoom) return;
        if (role === 'daemon' && activeRoom.daemon === ws) {
          activeRoom.daemon = null;
          for (const client of activeRoom.clients) {
            sendJson(client, { type: 'relay.peer', role: 'daemon', online: false });
          }
        } else if (role === 'client') {
          activeRoom.clients.delete(ws);
          sendJson(activeRoom.daemon, {
            type: 'relay.peer',
            role: 'client',
            online: activeRoom.clients.size > 0,
            clientCount: activeRoom.clients.size
          });
        }
        if (!activeRoom.daemon && activeRoom.clients.size === 0) {
          rooms.delete(deviceId);
        }
      });
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(requestedPort, host, () => {
      server.removeListener('error', reject);
      resolve();
    });
  });

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : requestedPort;

  return {
    server,
    wss,
    port: actualPort,
    url: `http://${host}:${actualPort}`,
    wsUrl: `ws://${host}:${actualPort}/ws`,
    getStats,
    close: async () => {
      for (const client of wss.clients) {
        try {
          client.terminate();
        } catch {
          // Ignore
        }
      }
      await new Promise<void>((resolve) => wss.close(() => resolve()));
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  };
}
