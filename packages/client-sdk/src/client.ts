import type {
  AuthStatusResponse,
  PairedSession,
  RemoteAccessOverview,
  ResourceSnapshot,
  Task,
  VoiceCorrectInput,
  VoiceCorrectResult,
  VoiceStatusResponse,
  VoiceTranscribeInput,
  VoiceTranscribeResult,
  WsEvent,
  WsTicketResponse
} from '@phasor/protocol';
import {
  buildPhasorWsUrl,
  type FetchLike,
  normalizeBaseUrl,
  PhasorHttpTransport
} from './transport.js';
import {
  type PhasorConnectionStatus,
  PhasorWsClient,
  type WebSocketFactory
} from './ws-client.js';

export interface PhasorClientOptions {
  baseUrl?: string;
  accessToken?: string;
  getBaseUrl?: () => string;
  getAccessToken?: () => string;
  fallbackOrigin?: () => { protocol: string; host: string } | null;
  fetchImpl?: FetchLike;
  createWebSocket?: WebSocketFactory;
  defaultTimeoutMs?: number;
}

export class PhasorClient {
  private baseUrl: string;
  private accessToken: string;
  private readonly baseUrlResolver?: () => string;
  private readonly accessTokenResolver?: () => string;
  private readonly fallbackOrigin?: () => { protocol: string; host: string } | null;
  private readonly createWebSocket?: WebSocketFactory;
  readonly http: PhasorHttpTransport;

  constructor(options: PhasorClientOptions = {}) {
    this.baseUrl = normalizeBaseUrl(options.baseUrl);
    this.accessToken = options.accessToken?.trim() ?? '';
    this.baseUrlResolver = options.getBaseUrl;
    this.accessTokenResolver = options.getAccessToken;
    this.fallbackOrigin = options.fallbackOrigin;
    this.createWebSocket = options.createWebSocket;
    this.http = new PhasorHttpTransport({
      getBaseUrl: () => this.getBaseUrl(),
      getAccessToken: () => this.getAccessToken(),
      fetchImpl: options.fetchImpl,
      defaultTimeoutMs: options.defaultTimeoutMs
    });
  }

  getBaseUrl(): string {
    return normalizeBaseUrl(this.baseUrlResolver ? this.baseUrlResolver() : this.baseUrl);
  }

  setBaseUrl(url: string | null): void {
    this.baseUrl = normalizeBaseUrl(url);
  }

  getAccessToken(): string {
    return (this.accessTokenResolver ? this.accessTokenResolver() : this.accessToken).trim();
  }

  setAccessToken(token: string | null): void {
    this.accessToken = token?.trim() ?? '';
  }

  getWsUrl(path = '/ws', ticket?: string | null): string {
    return buildPhasorWsUrl({
      baseUrl: this.getBaseUrl(),
      path,
      token: ticket ? undefined : this.getAccessToken(),
      ticket,
      fallbackOrigin: this.fallbackOrigin?.() ?? null
    });
  }

  async getWsUrlWithTicket(path = '/ws'): Promise<string> {
    if (this.getAccessToken()) {
      try {
        const res = await this.createWsTicket();
        if (res.ticket) {
          return this.getWsUrl(path, res.ticket);
        }
      } catch {
        // Fall back to direct URL if ticket endpoint is unavailable
      }
    }
    return this.getWsUrl(path);
  }

  createEventStream(handlers: {
    onEvent?: (event: WsEvent) => void;
    onStatusChange?: (status: PhasorConnectionStatus) => void;
    onReconnect?: (attempt: number) => void;
    minReconnectDelayMs?: number;
    maxReconnectDelayMs?: number;
    useWsTicket?: boolean;
  }): PhasorWsClient {
    const useTicket = handlers.useWsTicket !== false;
    return new PhasorWsClient({
      getUrl: () => this.getWsUrl('/ws'),
      ...(useTicket ? { resolveUrl: () => this.getWsUrlWithTicket('/ws') } : {}),
      createWebSocket: this.createWebSocket,
      ...handlers
    });
  }

  getHealth() {
    return this.http.request<{
      ok: boolean;
      service: string;
      pid: number;
      port: number;
      host: string;
      platform: string;
      arch: string;
      hostname: string;
      activeRunsCount: number;
    }>('/api/health');
  }

  getAuthStatus() {
    return this.http.request<AuthStatusResponse>('/api/auth/status');
  }

  createWsTicket() {
    return this.http.request<WsTicketResponse>('/api/auth/ws-ticket', { method: 'POST' });
  }

  listPairedSessions() {
    return this.http.request<{ sessions: PairedSession[] }>('/api/auth/sessions');
  }

  revokePairedSession(sessionId: string) {
    return this.http.request<{ ok: boolean }>(
      `/api/auth/sessions/${encodeURIComponent(sessionId)}`,
      { method: 'DELETE' }
    );
  }

  listTasks() {
    return this.http.request<Task[]>('/api/tasks');
  }

  getResources() {
    return this.http.request<ResourceSnapshot>('/api/system/resources');
  }

  killResourceProcess(pid: number) {
    return this.http.request<{ ok: boolean; pid: number; detail: string }>(
      '/api/system/resources/kill',
      {
        method: 'POST',
        body: JSON.stringify({ pid })
      }
    );
  }

  getRemoteTunnels() {
    return this.http.request<RemoteAccessOverview>('/api/remote/tunnels');
  }

  generateRelaySecret() {
    return this.http.request<{ deviceId: string; sharedSecret: string }>(
      '/api/remote/relay/generate-secret',
      { method: 'POST' }
    );
  }

  getVoiceStatus() {
    return this.http.request<VoiceStatusResponse>('/api/voice/status');
  }

  transcribeVoice(input: VoiceTranscribeInput) {
    return this.http.request<VoiceTranscribeResult>('/api/voice/transcribe', {
      method: 'POST',
      body: JSON.stringify(input),
      timeoutMs: 60_000
    });
  }

  correctVoiceText(input: VoiceCorrectInput) {
    return this.http.request<VoiceCorrectResult>('/api/voice/correct', {
      method: 'POST',
      body: JSON.stringify(input)
    });
  }
}
