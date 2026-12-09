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
            json: async () => ({ ok: true, service: 'phasor-daemon', pid: 100, port: 4318, host: '127.0.0.1', platform: 'win32', arch: 'x64', hostname: 'dev', activeRunsCount: 0 })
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
});
