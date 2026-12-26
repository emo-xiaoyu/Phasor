export interface FetchLikeResponse {
  ok: boolean;
  status: number;
  text(): Promise<string>;
  json(): Promise<unknown>;
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<FetchLikeResponse>;

export class PhasorApiError extends Error {
  readonly status: number;
  readonly body: string;
  readonly path: string;

  constructor(status: number, body: string, path: string) {
    super(body || `HTTP ${status}`);
    this.name = 'PhasorApiError';
    this.status = status;
    this.body = body;
    this.path = path;
  }
}

export function normalizeBaseUrl(raw?: string | null): string {
  if (!raw) return '';
  return raw.trim().replace(/\/+$/, '');
}

export function appendQueryParam(url: string, key: string, value?: string | null): string {
  const clean = value?.trim();
  if (!clean) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}${encodeURIComponent(key)}=${encodeURIComponent(clean)}`;
}

export function appendQueryToken(url: string, token?: string | null): string {
  return appendQueryParam(url, 'token', token);
}

export function buildPhasorWsUrl(opts: {
  baseUrl?: string | null;
  path: string;
  token?: string | null;
  ticket?: string | null;
  fallbackOrigin?: { protocol: string; host: string } | null;
}): string {
  const cleanPath = opts.path.startsWith('/') ? opts.path : `/${opts.path}`;
  const base = normalizeBaseUrl(opts.baseUrl);
  const attachAuth = (rawUrl: string): string => {
    if (opts.ticket?.trim()) {
      return appendQueryParam(rawUrl, 'ticket', opts.ticket);
    }
    return appendQueryToken(rawUrl, opts.token);
  };
  if (base) {
    const wsBase = base.replace(/^http/i, 'ws');
    return attachAuth(`${wsBase}${cleanPath}`);
  }
  if (opts.fallbackOrigin) {
    const proto = opts.fallbackOrigin.protocol === 'https:' ? 'wss:' : 'ws:';
    return attachAuth(`${proto}//${opts.fallbackOrigin.host}${cleanPath}`);
  }
  return attachAuth(`ws://127.0.0.1:4318${cleanPath}`);
}

export interface PhasorHttpTransportOptions {
  getBaseUrl: () => string;
  getAccessToken?: () => string;
  fetchImpl?: FetchLike;
  defaultTimeoutMs?: number;
}

export class PhasorHttpTransport {
  private readonly getBaseUrl: () => string;
  private readonly getAccessToken: () => string;
  private readonly fetchImpl: FetchLike;
  private readonly defaultTimeoutMs: number;

  constructor(options: PhasorHttpTransportOptions) {
    this.getBaseUrl = options.getBaseUrl;
    this.getAccessToken = options.getAccessToken ?? (() => '');
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
    this.defaultTimeoutMs = options.defaultTimeoutMs ?? 30_000;
  }

  async request<T>(
    path: string,
    init?: RequestInit & { timeoutMs?: number; baseUrlOverride?: string }
  ): Promise<T> {
    const base = normalizeBaseUrl(init?.baseUrlOverride ?? this.getBaseUrl());
    const token = this.getAccessToken().trim();
    const timeoutMs = init?.timeoutMs ?? this.defaultTimeoutMs;
    const controller =
      typeof AbortController !== 'undefined' && !init?.signal ? new AbortController() : null;
    let timedOut = false;
    const timer =
      controller && timeoutMs > 0
        ? setTimeout(() => {
            timedOut = true;
            controller.abort(
              new Error(`Request timed out after ${Math.round(timeoutMs / 1000)}s (${path})`)
            );
          }, timeoutMs)
        : null;

    try {
      const res = await this.fetchImpl(`${base}${path}`, {
        ...init,
        signal: init?.signal ?? controller?.signal,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(init?.headers ?? {})
        }
      });
      if (!res.ok) {
        const text = await res.text();
        throw new PhasorApiError(res.status, text, path);
      }
      return (await res.json()) as T;
    } catch (err) {
      if (timedOut) {
        throw new Error(`Request timed out after ${Math.round(timeoutMs / 1000)}s (${path})`);
      }
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}
