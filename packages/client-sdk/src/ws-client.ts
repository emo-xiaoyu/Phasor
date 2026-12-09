import type { WsEvent } from '@phasor/protocol';

export type PhasorConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

export interface WebSocketLike {
  onopen: ((ev?: unknown) => void) | null;
  onclose: ((ev?: unknown) => void) | null;
  onerror: ((ev?: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  close(): void;
  send?(data: string): void;
}

export type WebSocketFactory = (url: string) => WebSocketLike;

export interface PhasorWsClientOptions {
  getUrl: () => string;
  createWebSocket?: WebSocketFactory;
  minReconnectDelayMs?: number;
  maxReconnectDelayMs?: number;
  onEvent?: (event: WsEvent) => void;
  onStatusChange?: (status: PhasorConnectionStatus) => void;
  onReconnect?: (attempt: number) => void;
}

export interface PhasorWsTelemetry {
  status: PhasorConnectionStatus;
  reconnectCount: number;
  eventsReceived: number;
  lastEventAt: number | null;
  lastConnectedAt: number | null;
}

export class PhasorWsClient {
  private readonly getUrl: () => string;
  private readonly createWebSocket: WebSocketFactory;
  private readonly minReconnectDelayMs: number;
  private readonly maxReconnectDelayMs: number;
  private readonly eventListeners = new Set<(event: WsEvent) => void>();
  private readonly statusListeners = new Set<(status: PhasorConnectionStatus) => void>();
  private readonly reconnectListeners = new Set<(attempt: number) => void>();

  private ws: WebSocketLike | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private closed = false;
  private hasConnectedOnce = false;
  private attempt = 0;

  private status: PhasorConnectionStatus = 'disconnected';
  private reconnectCount = 0;
  private eventsReceived = 0;
  private lastEventAt: number | null = null;
  private lastConnectedAt: number | null = null;

  constructor(options: PhasorWsClientOptions) {
    this.getUrl = options.getUrl;
    this.createWebSocket =
      options.createWebSocket ??
      ((url: string) => new WebSocket(url) as unknown as WebSocketLike);
    this.minReconnectDelayMs = options.minReconnectDelayMs ?? 1000;
    this.maxReconnectDelayMs = options.maxReconnectDelayMs ?? 15_000;

    if (options.onEvent) this.eventListeners.add(options.onEvent);
    if (options.onStatusChange) this.statusListeners.add(options.onStatusChange);
    if (options.onReconnect) this.reconnectListeners.add(options.onReconnect);
  }

  getTelemetry(): PhasorWsTelemetry {
    return {
      status: this.status,
      reconnectCount: this.reconnectCount,
      eventsReceived: this.eventsReceived,
      lastEventAt: this.lastEventAt,
      lastConnectedAt: this.lastConnectedAt
    };
  }

  subscribe(listener: (event: WsEvent) => void): () => void {
    this.eventListeners.add(listener);
    return () => {
      this.eventListeners.delete(listener);
    };
  }

  onStatus(listener: (status: PhasorConnectionStatus) => void): () => void {
    this.statusListeners.add(listener);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  onReconnect(listener: (attempt: number) => void): () => void {
    this.reconnectListeners.add(listener);
    return () => {
      this.reconnectListeners.delete(listener);
    };
  }

  start(): void {
    this.closed = false;
    this.openSocket();
  }

  stop(): void {
    this.closed = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    const current = this.ws;
    this.ws = null;
    if (current) {
      try {
        current.close();
      } catch {
        // Ignore socket close errors
      }
    }
    this.setStatus('disconnected');
  }

  computeNextDelayMs(attemptNumber: number): number {
    const exp = Math.min(
      this.maxReconnectDelayMs,
      this.minReconnectDelayMs * 2 ** Math.max(0, attemptNumber - 1)
    );
    const jitter = Math.round(exp * 0.15 * Math.random());
    return Math.min(this.maxReconnectDelayMs, exp + jitter);
  }

  private setStatus(next: PhasorConnectionStatus): void {
    if (this.status === next) return;
    this.status = next;
    for (const listener of this.statusListeners) {
      listener(next);
    }
  }

  private openSocket(): void {
    if (this.closed) return;
    this.setStatus(this.hasConnectedOnce ? 'reconnecting' : 'connecting');

    let socket: WebSocketLike;
    try {
      socket = this.createWebSocket(this.getUrl());
    } catch {
      this.scheduleReconnect();
      return;
    }

    this.ws = socket;

    socket.onopen = () => {
      if (this.closed || this.ws !== socket) return;
      const wasReconnect = this.hasConnectedOnce;
      this.hasConnectedOnce = true;
      const completedAttempt = this.attempt;
      this.attempt = 0;
      this.lastConnectedAt = Date.now();
      this.setStatus('connected');
      if (wasReconnect) {
        this.reconnectCount += 1;
        for (const listener of this.reconnectListeners) {
          listener(completedAttempt);
        }
      }
    };

    socket.onclose = () => {
      if (this.ws === socket) {
        this.ws = null;
      }
      if (this.closed) {
        this.setStatus('disconnected');
        return;
      }
      this.setStatus('reconnecting');
      this.scheduleReconnect();
    };

    socket.onerror = () => {
      try {
        socket.close();
      } catch {
        // Ignore close errors
      }
    };

    socket.onmessage = (ev) => {
      if (this.closed) return;
      try {
        const raw = typeof ev.data === 'string' ? ev.data : String(ev.data ?? '');
        const parsed = JSON.parse(raw) as WsEvent;
        this.eventsReceived += 1;
        this.lastEventAt = Date.now();
        for (const listener of this.eventListeners) {
          listener(parsed);
        }
      } catch {
        // Ignore malformed event payloads
      }
    };
  }

  private scheduleReconnect(): void {
    if (this.closed || this.reconnectTimer) return;
    this.attempt += 1;
    const delayMs = this.computeNextDelayMs(this.attempt);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.openSocket();
    }, delayMs);
  }
}
