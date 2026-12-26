import { describe, expect, it, vi } from 'vitest';
import {
  buildPhasorWsUrl,
  PhasorApiError,
  PhasorClient,
  PhasorWsClient,
  type WebSocketLike
} from '../index.js';

describe('@phasor/client-sdk', () => {
  it('builds HTTP and WS URLs with token query and fallback origin', () => {
    expect(
      buildPhasorWsUrl({
        baseUrl: 'http://127.0.0.1:4318/',
        path: '/ws',
        token: 'abc+123'
      })
    ).toBe('ws://127.0.0.1:4318/ws?token=abc%2B123');

    expect(
      buildPhasorWsUrl({
        baseUrl: '',
        path: '/ws/terminal?taskId=t1',
        token: 'secret',
        fallbackOrigin: { protocol: 'https:', host: 'phasor.example.com' }
      })
    ).toBe('wss://phasor.example.com/ws/terminal?taskId=t1&token=secret');

    expect(
      buildPhasorWsUrl({
        baseUrl: 'https://demo.trycloudflare.com',
        path: '/ws',
        token: 'long-lived-secret',
        ticket: 'wst_short_123'
      })
    ).toBe('wss://demo.trycloudflare.com/ws?ticket=wst_short_123');
  });

  it('sends Bearer authorization headers and wraps non-2xx responses in PhasorApiError', async () => {
    const calls: Array<{ url: string; headers: Record<string, string> }> = [];
    const client = new PhasorClient({
      baseUrl: 'http://127.0.0.1:4318',
      accessToken: 'tok-99',
      fetchImpl: async (url, init) => {
        calls.push({ url, headers: (init?.headers ?? {}) as Record<string, string> });
        if (url.endsWith('/api/health')) {
          return {
            ok: true,
            status: 200,
            text: async () => '{}',
            json: async () => ({
              ok: true,
              service: 'phasor-daemon',
              pid: 100,
              port: 4318,
              host: '127.0.0.1',
              platform: 'win32',
              arch: 'x64',
              hostname: 'dev',
              activeRunsCount: 0
            })
          };
        }
        return {
          ok: false,
          status: 401,
          text: async () => 'Unauthorized',
          json: async () => ({})
        };
      }
    });

    const health = await client.getHealth();
    expect(health.ok).toBe(true);
    expect(calls[0]?.headers.Authorization).toBe('Bearer tok-99');

    await expect(client.listTasks()).rejects.toBeInstanceOf(PhasorApiError);
  });

  it('reconnects with backoff and fires onReconnect after subsequent open', () => {
    vi.useFakeTimers();
    const sockets: WebSocketLike[] = [];
    const statuses: string[] = [];
    const reconnectAttempts: number[] = [];
    const events: string[] = [];

    const wsClient = new PhasorWsClient({
      getUrl: () => 'ws://127.0.0.1:4318/ws',
      minReconnectDelayMs: 500,
      maxReconnectDelayMs: 4000,
      createWebSocket: () => {
        const sock: WebSocketLike = {
          onopen: null,
          onclose: null,
          onerror: null,
          onmessage: null,
          close() {}
        };
        sockets.push(sock);
        return sock;
      },
      onStatusChange: (s) => statuses.push(s),
      onReconnect: (attempt) => reconnectAttempts.push(attempt),
      onEvent: (evt) => events.push(evt.event)
    });

    wsClient.start();
    expect(sockets.length).toBe(1);
    sockets[0]!.onopen?.();
    sockets[0]!.onmessage?.({
      data: JSON.stringify({ event: 'task.deleted', payload: { id: 't1' } })
    });
    expect(events).toEqual(['task.deleted']);
    expect(wsClient.getTelemetry().status).toBe('connected');

    sockets[0]!.onclose?.();
    expect(wsClient.getTelemetry().status).toBe('reconnecting');

    vi.advanceTimersByTime(1000);
    expect(sockets.length).toBe(2);
    sockets[1]!.onopen?.();

    expect(reconnectAttempts).toEqual([1]);
    expect(wsClient.getTelemetry().reconnectCount).toBe(1);
    expect(statuses).toContain('connected');

    wsClient.stop();
    expect(wsClient.getTelemetry().status).toBe('disconnected');
    vi.useRealTimers();
  });

  it('ignores stale socket close and message events after repeated start()', () => {
    const sockets: Array<WebSocketLike & { closedCount: number }> = [];
    const events: string[] = [];

    const wsClient = new PhasorWsClient({
      getUrl: () => 'ws://127.0.0.1:4318/ws',
      createWebSocket: () => {
        const sock: WebSocketLike & { closedCount: number } = {
          onopen: null,
          onclose: null,
          onerror: null,
          onmessage: null,
          closedCount: 0,
          close() {
            this.closedCount += 1;
          }
        };
        sockets.push(sock);
        return sock;
      },
      onEvent: (evt) => events.push(evt.event)
    });

    wsClient.start();
    wsClient.start();
    expect(sockets.length).toBe(2);
    expect(sockets[0]!.closedCount).toBe(1);

    sockets[1]!.onopen?.();
    expect(wsClient.getTelemetry().status).toBe('connected');

    // Stale socket events must be ignored
    sockets[0]!.onmessage?.({
      data: JSON.stringify({ event: 'task.deleted', payload: { id: 'stale' } })
    });
    sockets[0]!.onclose?.();
    expect(events).toEqual([]);
    expect(wsClient.getTelemetry().status).toBe('connected');

    wsClient.stop();
  });

  it('closes any in-flight connecting socket when reconnectNow() is called', () => {
    const sockets: Array<WebSocketLike & { closedCount: number }> = [];

    const wsClient = new PhasorWsClient({
      getUrl: () => 'ws://127.0.0.1:4318/ws',
      createWebSocket: () => {
        const sock: WebSocketLike & { closedCount: number } = {
          onopen: null,
          onclose: null,
          onerror: null,
          onmessage: null,
          closedCount: 0,
          close() {
            this.closedCount += 1;
          }
        };
        sockets.push(sock);
        return sock;
      },
      onEvent: () => {}
    });

    wsClient.start();
    expect(sockets.length).toBe(1);
    expect(sockets[0]!.closedCount).toBe(0);

    // Calling reconnectNow while still connecting must close the superseded socket
    wsClient.reconnectNow();
    expect(sockets.length).toBe(2);
    expect(sockets[0]!.closedCount).toBe(1);

    wsClient.stop();
  });

  it('supports async resolveUrl for short-lived WS tickets and immediate reconnectNow()', async () => {
    vi.useFakeTimers();
    const openedUrls: string[] = [];
    const sockets: WebSocketLike[] = [];
    let counter = 0;

    const wsClient = new PhasorWsClient({
      getUrl: () => 'ws://127.0.0.1:4318/ws?token=fallback',
      resolveUrl: async () => {
        counter += 1;
        return `ws://127.0.0.1:4318/ws?ticket=wst_${counter}`;
      },
      minReconnectDelayMs: 5000,
      maxReconnectDelayMs: 15_000,
      createWebSocket: (url) => {
        openedUrls.push(url);
        const sock: WebSocketLike = {
          onopen: null,
          onclose: null,
          onerror: null,
          onmessage: null,
          close() {}
        };
        sockets.push(sock);
        return sock;
      }
    });

    wsClient.start();
    await Promise.resolve();
    expect(openedUrls).toEqual(['ws://127.0.0.1:4318/ws?ticket=wst_1']);
    sockets[0]!.onopen?.();

    // Simulate network drop and immediate foreground wake before 5s backoff elapses
    sockets[0]!.onclose?.();
    expect(wsClient.getTelemetry().status).toBe('reconnecting');
    wsClient.reconnectNow();
    await Promise.resolve();
    expect(openedUrls).toEqual([
      'ws://127.0.0.1:4318/ws?ticket=wst_1',
      'ws://127.0.0.1:4318/ws?ticket=wst_2'
    ]);

    wsClient.stop();
    vi.useRealTimers();
  });
});
