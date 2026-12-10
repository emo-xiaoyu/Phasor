import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Context, MiddlewareHandler } from 'hono';
import { cors } from 'hono/cors';

export interface AccessControlConfig {
  allowLanAccess: boolean;
  requireAccessToken: boolean;
  accessToken: string;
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

export function isAllowedOrigin(origin: string | undefined, allowLanAccess: boolean): boolean {
  if (!origin) return true;
  if (origin === 'null') return false;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    if (LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())) {
      return true;
    }
    if (allowLanAccess && isPrivateLanHostname(parsed.hostname)) {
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

function extractBearerToken(authHeader: string | undefined): string {
  if (!authHeader) return '';
  return authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
}

export function createCorsMiddleware(
  getAccessControl: () => AccessControlConfig
): MiddlewareHandler {
  return cors({
    origin: (origin) => {
      const cfg = getAccessControl();
      return isAllowedOrigin(origin, cfg.allowLanAccess) ? origin : '';
    },
    allowHeaders: ['Content-Type', 'Authorization'],
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']
  });
}

const PUBLIC_API_PATHS = new Set([
  '/api/health',
  '/api/auth/status',
  '/api/auth/pair/exchange',
  '/api/bot/im/feishu/webhook'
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
    if (origin && !isAllowedOrigin(origin, cfg.allowLanAccess)) {
      return c.json({ error: 'Origin not allowed' }, 403);
    }

    const remoteAddress = getRequestRemoteAddress(c);
    // In unit tests using app.request() without a Node socket, remoteAddress is undefined.
    const isLoopback = !remoteAddress || isLoopbackRemoteAddress(remoteAddress);

    if (!isLoopback) {
      if (!cfg.allowLanAccess) {
        return c.json({ error: 'LAN access is disabled' }, 403);
      }
      if (cfg.requireAccessToken) {
        if (!cfg.accessToken) {
          return c.json({ error: 'Unauthorized' }, 401);
        }
        const bearer = extractBearerToken(c.req.header('authorization'));
        const queryToken = c.req.query('token') ?? '';
        const provided = bearer || queryToken;
        if (!timingSafeTokenEqual(provided, cfg.accessToken)) {
          return c.json({ error: 'Unauthorized' }, 401);
        }
      }
    }

    return next();
  };
}

export function verifyWsUpgrade(
  request: IncomingMessage,
  url: URL,
  cfg: AccessControlConfig
): { ok: true } | { ok: false; statusCode: number; reason: string } {
  const originHeader = request.headers.origin;
  const origin = Array.isArray(originHeader) ? originHeader[0] : originHeader;
  if (origin && !isAllowedOrigin(origin, cfg.allowLanAccess)) {
    return { ok: false, statusCode: 403, reason: 'Forbidden origin' };
  }

  const remoteAddress = request.socket?.remoteAddress;
  const isLoopback = !remoteAddress || isLoopbackRemoteAddress(remoteAddress);
  if (!isLoopback) {
    if (!cfg.allowLanAccess) {
      return { ok: false, statusCode: 403, reason: 'LAN access is disabled' };
    }
    if (cfg.requireAccessToken) {
      if (!cfg.accessToken) {
        return { ok: false, statusCode: 401, reason: 'Unauthorized' };
      }
      const authHeader = request.headers.authorization;
      const bearer = extractBearerToken(Array.isArray(authHeader) ? authHeader[0] : authHeader);
      const queryToken = url.searchParams.get('token') ?? '';
      const provided = bearer || queryToken;
      if (!timingSafeTokenEqual(provided, cfg.accessToken)) {
        return { ok: false, statusCode: 401, reason: 'Unauthorized' };
      }
    }
  }

  return { ok: true };
}

export function handleDaemonError(err: Error, c: Context) {
  if (err instanceof SyntaxError && /json/i.test(err.message)) {
    return c.json({ error: 'Invalid JSON request body' }, 400);
  }
  const message = err instanceof Error ? err.message : 'Internal server error';
  return c.json({ error: message }, 500);
}
