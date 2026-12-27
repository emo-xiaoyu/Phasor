import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Context, MiddlewareHandler } from 'hono';
import { cors } from 'hono/cors';

export interface VerifiedSessionInfo {
  id: string;
  deviceName: string;
}

export interface AccessControlConfig {
  allowLanAccess: boolean;
  requireAccessToken: boolean;
  accessToken: string;
  bridgeAccessToken?: string;
  daemonPort?: number;
  remoteTunnelActive?: boolean;
  allowedOrigins?: string[];
  verifySessionToken?: (token: string, clientIp?: string) => VerifiedSessionInfo | null;
  redeemWsTicket?: (ticket: string) => { ok: true; sessionId: string | null } | { ok: false };
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

export function isLoopbackRemoteAddress(remoteAddress: string | undefined): boolean {
  if (!remoteAddress) return false;
  const addr = remoteAddress.toLowerCase();
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}

export function getRequestRemoteAddress(c: { env?: unknown }): string | undefined {
  const incoming = (c.env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined)
    ?.incoming;
  return incoming?.socket?.remoteAddress;
}

function normalizeHostHeaderHostname(hostHeader: string | undefined): string {
  if (!hostHeader) return '';
  const trimmed = hostHeader.trim().toLowerCase();
  if (!trimmed) return '';
  if (trimmed.startsWith('[')) {
    const endIdx = trimmed.indexOf(']');
    return endIdx > 0 ? trimmed.slice(0, endIdx + 1) : trimmed;
  }
  return trimmed.split(':')[0] ?? '';
}

function getHeaderValue(
  headers: Record<string, string | string[] | undefined> | ((name: string) => string | undefined),
  name: string
): string | undefined {
  if (typeof headers === 'function') {
    return headers(name);
  }
  const raw = headers[name.toLowerCase()] ?? headers[name];
  return Array.isArray(raw) ? raw[0] : raw;
}

/**
 * Detects requests arriving through a local reverse proxy or tunnel (e.g. cloudflared, tailscale serve, nginx).
 * Such requests have socket.remoteAddress === 127.0.0.1, but MUST be treated as remote and authenticated.
 */
export function isProxiedRequestHeaders(
  headers: Record<string, string | string[] | undefined> | ((name: string) => string | undefined)
): boolean {
  if (
    getHeaderValue(headers, 'cf-connecting-ip') ||
    getHeaderValue(headers, 'tailscale-user-login') ||
    getHeaderValue(headers, 'x-forwarded-for') ||
    getHeaderValue(headers, 'x-forwarded-host') ||
    getHeaderValue(headers, 'forwarded')
  ) {
    return true;
  }
  const hostHeader = getHeaderValue(headers, 'host');
  const hostname = normalizeHostHeaderHostname(hostHeader);
  if (hostname && !LOOPBACK_HOSTS.has(hostname)) {
    return true;
  }
  return false;
}

export function extractClientIp(
  remoteAddress: string | undefined,
  headers: Record<string, string | string[] | undefined> | ((name: string) => string | undefined)
): string {
  const cfIp = getHeaderValue(headers, 'cf-connecting-ip')?.trim();
  if (cfIp) return cfIp;
  const xff = getHeaderValue(headers, 'x-forwarded-for')?.trim();
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first;
  }
  return remoteAddress ?? '';
}

export function detectRequestChannel(
  headers: Record<string, string | string[] | undefined> | ((name: string) => string | undefined),
  remoteAddress: string | undefined
): 'lan' | 'tailscale' | 'cloudflare' | 'proxy' | 'local' {
  const host = normalizeHostHeaderHostname(
    getHeaderValue(headers, 'x-forwarded-host') || getHeaderValue(headers, 'host')
  );
  if (getHeaderValue(headers, 'cf-connecting-ip') || host.endsWith('.trycloudflare.com')) {
    return 'cloudflare';
  }
  if (
    getHeaderValue(headers, 'tailscale-user-login') ||
    isTailscaleHostname(host) ||
    (remoteAddress && isTailscaleHostname(remoteAddress.replace(/^::ffff:/i, '')))
  ) {
    return 'tailscale';
  }
  if (isProxiedRequestHeaders(headers)) {
    return 'proxy';
  }
  if (!remoteAddress || isLoopbackRemoteAddress(remoteAddress)) {
    return 'local';
  }
  return 'lan';
}

export function isTailscaleHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase();
  if (!host) return false;
  if (host.endsWith('.ts.net')) return true;
  const m100 = host.match(/^100\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/);
  if (m100) {
    const second = Number(m100[1]);
    return second >= 64 && second <= 127;
  }
  return false;
}

function isPrivateLanHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (host.endsWith('.local')) return true;
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
  const m172 = host.match(/^172\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/);
  if (m172) {
    const second = Number(m172[1]);
    return second >= 16 && second <= 31;
  }
  return false;
}

function normalizeOrigin(raw: string): string | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin.toLowerCase();
  } catch {
    return null;
  }
}

export function isAllowedOrigin(
  origin: string | undefined,
  allowLanAccess: boolean,
  extra?: {
    daemonPort?: number;
    remoteTunnelActive?: boolean;
    allowedOrigins?: string[];
  }
): boolean {
  if (!origin) return true;
  if (origin === 'null') return false;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    const hostname = parsed.hostname.toLowerCase();
    const normalizedIncoming = parsed.origin.toLowerCase();
    for (const candidate of extra?.allowedOrigins ?? []) {
      const normalizedAllowed = normalizeOrigin(candidate);
      if (normalizedAllowed && normalizedAllowed === normalizedIncoming) {
        return true;
      }
    }
    if (LOOPBACK_HOSTS.has(hostname)) {
      const effectivePort = parsed.port || (parsed.protocol === 'https:' ? '443' : '80');
      const daemonPortStr = String(extra?.daemonPort ?? 4318);
      // Only trust Phasor's own daemon origin and Vite dev workbench port on loopback;
      // reject arbitrary local dev server ports (e.g. :3000, :8080) to prevent cross-port CSRF/RCE.
      return effectivePort === daemonPortStr || effectivePort === '5173';
    }
    if (allowLanAccess && (isPrivateLanHostname(hostname) || isTailscaleHostname(hostname))) {
      return true;
    }
    if (extra?.remoteTunnelActive && isTailscaleHostname(hostname)) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function timingSafeTokenEqual(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function extractBearerToken(authHeader: string | undefined): string {
  if (!authHeader) return '';
  return authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
}

export function verifyAccessCredential(
  providedToken: string,
  cfg: AccessControlConfig,
  clientIp?: string
): { ok: true; session: VerifiedSessionInfo | null } | { ok: false } {
  const clean = providedToken.trim();
  if (!clean) return { ok: false };
  const session = cfg.verifySessionToken?.(clean, clientIp) ?? null;
  if (session) {
    return { ok: true, session };
  }
  if (cfg.accessToken && timingSafeTokenEqual(clean, cfg.accessToken)) {
    return { ok: true, session: null };
  }
  if (cfg.bridgeAccessToken && timingSafeTokenEqual(clean, cfg.bridgeAccessToken)) {
    return { ok: true, session: null };
  }
  return { ok: false };
}

export function createCorsMiddleware(
  getAccessControl: () => AccessControlConfig
): MiddlewareHandler {
  return cors({
    origin: (origin) => {
      const cfg = getAccessControl();
      return isAllowedOrigin(origin, cfg.allowLanAccess, {
        daemonPort: cfg.daemonPort,
        remoteTunnelActive: cfg.remoteTunnelActive,
        allowedOrigins: cfg.allowedOrigins
      })
        ? origin
        : '';
    },
    allowHeaders: ['Content-Type', 'Authorization', 'X-Phasor-Device-Id'],
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']
  });
}

const PUBLIC_API_PATHS = new Set([
  '/api/health',
  '/api/auth/status',
  '/api/auth/pair/exchange',
  '/api/bot/im/feishu/webhook',
  '/api/bot/webhooks/github',
  '/api/bot/webhooks/generic'
]);

export function createAuthMiddleware(
  getAccessControl: () => AccessControlConfig
): MiddlewareHandler {
  return async (c, next) => {
    if (c.req.method === 'OPTIONS') {
      return next();
    }
    const reqPath = c.req.path;
    if (PUBLIC_API_PATHS.has(reqPath)) {
      return next();
    }

    const cfg = getAccessControl();
    const origin = c.req.header('origin');
    if (
      origin &&
      !isAllowedOrigin(origin, cfg.allowLanAccess, {
        daemonPort: cfg.daemonPort,
        remoteTunnelActive: cfg.remoteTunnelActive,
        allowedOrigins: cfg.allowedOrigins
      })
    ) {
      return c.json({ error: 'Origin not allowed' }, 403);
    }

    const remoteAddress = getRequestRemoteAddress(c);
    const isProxied = isProxiedRequestHeaders((name) => c.req.header(name));
    // In unit tests using app.request() without a Node socket, remoteAddress is undefined.
    const isDirectLoopback =
      (!remoteAddress || isLoopbackRemoteAddress(remoteAddress)) && !isProxied;

    if (!isDirectLoopback) {
      const remoteAllowed = cfg.allowLanAccess || Boolean(cfg.remoteTunnelActive);
      if (!remoteAllowed) {
        return c.json({ error: 'LAN access is disabled' }, 403);
      }
      // Proxied traffic (Cloudflare Tunnel / Tailscale Serve / custom reverse proxy) always requires auth.
      const requireToken = cfg.requireAccessToken || isProxied;
      if (requireToken) {
        const bearer = extractBearerToken(c.req.header('authorization'));
        const queryToken = c.req.query('token') ?? '';
        const provided = bearer || queryToken;
        const clientIp = extractClientIp(remoteAddress, (name) => c.req.header(name));
        const verified = verifyAccessCredential(provided, cfg, clientIp);
        if (!verified.ok) {
          return c.json({ error: 'Unauthorized' }, 401);
        }
      }
    }

    return next();
  };
}

export type WsUpgradeAuthResult =
  | {
      ok: true;
      isDirectLoopback: boolean;
      sessionId: string | null;
      authMethod: 'loopback' | 'ticket' | 'session' | 'access_token' | 'open';
    }
  | { ok: false; statusCode: number; reason: string };

export function verifyWsUpgrade(
  request: IncomingMessage,
  url: URL,
  cfg: AccessControlConfig
): WsUpgradeAuthResult {
  const originHeader = request.headers.origin;
  const origin = Array.isArray(originHeader) ? originHeader[0] : originHeader;
  if (
    origin &&
    !isAllowedOrigin(origin, cfg.allowLanAccess, {
      daemonPort: cfg.daemonPort,
      remoteTunnelActive: cfg.remoteTunnelActive,
      allowedOrigins: cfg.allowedOrigins
    })
  ) {
    return { ok: false, statusCode: 403, reason: 'Forbidden origin' };
  }

  const remoteAddress = request.socket?.remoteAddress;
  const isProxied = isProxiedRequestHeaders(request.headers);
  const isDirectLoopback = (!remoteAddress || isLoopbackRemoteAddress(remoteAddress)) && !isProxied;
  if (!isDirectLoopback) {
    const remoteAllowed = cfg.allowLanAccess || Boolean(cfg.remoteTunnelActive);
    if (!remoteAllowed) {
      return { ok: false, statusCode: 403, reason: 'LAN access is disabled' };
    }
    const requireToken = cfg.requireAccessToken || isProxied;
    if (requireToken) {
      const ticket = url.searchParams.get('ticket') ?? '';
      const redeemed = ticket ? cfg.redeemWsTicket?.(ticket) : undefined;
      if (redeemed?.ok) {
        return {
          ok: true,
          isDirectLoopback: false,
          sessionId: redeemed.sessionId ?? null,
          authMethod: 'ticket'
        };
      }
      const authHeader = request.headers.authorization;
      const bearer = extractBearerToken(Array.isArray(authHeader) ? authHeader[0] : authHeader);
      const queryToken = url.searchParams.get('token') ?? '';
      const provided = bearer || queryToken;
      const clientIp = extractClientIp(remoteAddress, request.headers);
      const verified = verifyAccessCredential(provided, cfg, clientIp);
      if (!verified.ok) {
        return { ok: false, statusCode: 401, reason: 'Unauthorized' };
      }
      return {
        ok: true,
        isDirectLoopback: false,
        sessionId: verified.session?.id ?? null,
        authMethod: verified.session ? 'session' : 'access_token'
      };
    }
    return { ok: true, isDirectLoopback: false, sessionId: null, authMethod: 'open' };
  }

  return { ok: true, isDirectLoopback: true, sessionId: null, authMethod: 'loopback' };
}

export function handleDaemonError(err: Error, c: Context) {
  if (err instanceof SyntaxError && /json/i.test(err.message)) {
    return c.json({ error: 'Invalid JSON request body' }, 400);
  }
  const message = err instanceof Error ? err.message : 'Internal server error';
  return c.json({ error: message }, 500);
}
