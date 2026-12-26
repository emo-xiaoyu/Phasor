import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { PairedSession, PairedSessionChannel } from '@phasor/protocol';
import { timingSafeTokenEqual } from '../routes/middleware.js';

interface PairingCodeRecord {
  normalizedCode: string;
  formattedCode: string;
  expiresAtMs: number;
  consumed: boolean;
  failedAttempts: number;
}

interface StoredPairedSession extends PairedSession {
  tokenHash: string;
}

interface WsTicketRecord {
  ticketHash: string;
  sessionId: string | null;
  expiresAtMs: number;
  consumed: boolean;
}

const DEFAULT_TTL_SEC = 300;
const MAX_FAILED_ATTEMPTS = 5;
const MAX_GLOBAL_IP_SCOPED_ATTEMPTS = 25;
const IP_LOCKOUT_TTL_MS = 10 * 60 * 1000;
const DEFAULT_WS_TICKET_TTL_SEC = 30;
const TOUCH_PERSIST_INTERVAL_MS = 60_000;
const MAX_STORED_SESSIONS = 64;

export function generateAccessToken(): string {
  return crypto.randomBytes(24).toString('hex');
}

export function normalizePairingCode(raw: string): string {
  return raw.replace(/[\s-]+/g, '').trim();
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function inferFriendlyDeviceName(userAgent: string | undefined, explicit?: string): string {
  const cleanExplicit = explicit?.trim();
  if (cleanExplicit && !/^Mozilla\//i.test(cleanExplicit)) {
    return cleanExplicit.slice(0, 64);
  }
  const ua = [cleanExplicit, userAgent].filter(Boolean).join(' ').trim();
  if (!ua) return 'Mobile Device';

  const platform = /iPhone/i.test(ua)
    ? 'iPhone'
    : /iPad/i.test(ua)
      ? 'iPad'
      : /Android/i.test(ua)
        ? 'Android'
        : /Macintosh|Mac OS/i.test(ua)
          ? 'macOS'
          : /Windows/i.test(ua)
            ? 'Windows'
            : /Linux/i.test(ua)
              ? 'Linux'
              : 'Remote Device';

  const browser = /Edg\//i.test(ua)
    ? 'Edge'
    : /CriOS|Chrome\//i.test(ua)
      ? 'Chrome'
      : /FxiOS|Firefox\//i.test(ua)
        ? 'Firefox'
        : /Safari\//i.test(ua)
          ? 'Safari'
          : '';

  return browser ? `${platform} · ${browser}` : platform;
}

export class PairingManager {
  private readonly activeCodes = new Map<string, PairingCodeRecord>();
  private readonly sessions = new Map<string, StoredPairedSession>();
  private readonly wsTickets = new Map<string, WsTicketRecord>();
  private readonly failedAttemptsByIp = new Map<string, { count: number; expiresAtMs: number }>();
  private readonly sessionsFile: string | null;
  private lastTouchPersistAt = 0;

  constructor(dataDir?: string) {
    this.sessionsFile = dataDir ? path.join(dataDir, 'paired-sessions.json') : null;
    this.loadSessions();
  }

  private loadSessions(): void {
    if (!this.sessionsFile || !fs.existsSync(this.sessionsFile)) return;
    try {
      const parsed = JSON.parse(fs.readFileSync(this.sessionsFile, 'utf8')) as unknown;
      if (!Array.isArray(parsed)) return;
      for (const item of parsed) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Partial<StoredPairedSession>;
        if (
          typeof rec.id === 'string' &&
          typeof rec.tokenHash === 'string' &&
          rec.tokenHash.length === 64
        ) {
          this.sessions.set(rec.id, {
            id: rec.id,
            tokenHash: rec.tokenHash,
            deviceName:
              typeof rec.deviceName === 'string' && rec.deviceName
                ? rec.deviceName
                : 'Remote Device',
            userAgent: typeof rec.userAgent === 'string' ? rec.userAgent : '',
            channel:
              rec.channel === 'lan' ||
              rec.channel === 'tailscale' ||
              rec.channel === 'cloudflare' ||
              rec.channel === 'proxy' ||
              rec.channel === 'local'
                ? rec.channel
                : 'lan',
            createdAt: typeof rec.createdAt === 'string' ? rec.createdAt : new Date().toISOString(),
            lastSeenAt:
              typeof rec.lastSeenAt === 'string' ? rec.lastSeenAt : new Date().toISOString(),
            lastIp: typeof rec.lastIp === 'string' ? rec.lastIp : ''
          });
        }
      }
    } catch {
      // Ignore corrupt session store
    }
  }

  private saveSessions(): void {
    if (!this.sessionsFile) return;
    try {
      fs.mkdirSync(path.dirname(this.sessionsFile), { recursive: true });
      const tmp = `${this.sessionsFile}.tmp`;
      const payload = Array.from(this.sessions.values());
      fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
      fs.renameSync(tmp, this.sessionsFile);
    } catch {
      // Ignore persistence errors
    }
  }

  private toPublicSession(rec: StoredPairedSession): PairedSession {
    return {
      id: rec.id,
      deviceName: rec.deviceName,
      userAgent: rec.userAgent,
      channel: rec.channel,
      createdAt: rec.createdAt,
      lastSeenAt: rec.lastSeenAt,
      lastIp: rec.lastIp
    };
  }

  private pruneExpired(nowMs = Date.now()): void {
    for (const [key, rec] of this.activeCodes) {
      if (rec.consumed || rec.expiresAtMs <= nowMs) {
        this.activeCodes.delete(key);
      }
    }
    for (const [key, ticket] of this.wsTickets) {
      if (ticket.consumed || ticket.expiresAtMs <= nowMs) {
        this.wsTickets.delete(key);
      }
    }
    for (const [ipKey, bucket] of this.failedAttemptsByIp) {
      if (bucket.expiresAtMs <= nowMs) {
        this.failedAttemptsByIp.delete(ipKey);
      }
    }
  }

  createPairingCode(ttlSec = DEFAULT_TTL_SEC): {
    code: string;
    rawCode: string;
    expiresAt: string;
    ttlSec: number;
  } {
    const nowMs = Date.now();
    this.pruneExpired(nowMs);
    const boundedTtl = Math.min(Math.max(Math.floor(ttlSec), 30), 900);
    const digits = String(crypto.randomInt(100000, 1000000));
    const formattedCode = `${digits.slice(0, 3)}-${digits.slice(3)}`;
    const expiresAtMs = nowMs + boundedTtl * 1000;

    this.activeCodes.set(digits, {
      normalizedCode: digits,
      formattedCode,
      expiresAtMs,
      consumed: false,
      failedAttempts: 0
    });

    return {
      code: formattedCode,
      rawCode: digits,
      expiresAt: new Date(expiresAtMs).toISOString(),
      ttlSec: boundedTtl
    };
  }

  redeemPairingCode(
    input: string,
    clientIp?: string
  ): { ok: true } | { ok: false; reason: string; rateLimited?: boolean } {
    const nowMs = Date.now();
    this.pruneExpired(nowMs);
    const ipKey = clientIp?.trim() ?? '';
    if (ipKey) {
      const bucket = this.failedAttemptsByIp.get(ipKey);
      if (bucket && bucket.expiresAtMs > nowMs && bucket.count >= MAX_FAILED_ATTEMPTS) {
        return {
          ok: false,
          reason: 'Too many failed pairing attempts from this address; please retry later',
          rateLimited: true
        };
      }
    }
    const normalized = normalizePairingCode(input);
    if (!/^\d{6}$/.test(normalized)) {
      return { ok: false, reason: 'Invalid pairing code format' };
    }

    let matched: PairingCodeRecord | null = null;
    for (const rec of this.activeCodes.values()) {
      if (timingSafeTokenEqual(normalized, rec.normalizedCode)) {
        matched = rec;
        break;
      }
    }

    if (!matched) {
      if (ipKey) {
        const prev = this.failedAttemptsByIp.get(ipKey);
        this.failedAttemptsByIp.set(ipKey, {
          count: (prev?.count ?? 0) + 1,
          expiresAtMs: nowMs + IP_LOCKOUT_TTL_MS
        });
      }
      // Track failed attempts; when IP-scoped rate limiting is active, use a higher global breaker
      // so a single external scanner IP cannot burn the legitimate owner's active pairing code.
      const maxCodeFailures = ipKey ? MAX_GLOBAL_IP_SCOPED_ATTEMPTS : MAX_FAILED_ATTEMPTS;
      for (const rec of this.activeCodes.values()) {
        rec.failedAttempts += 1;
        if (rec.failedAttempts >= maxCodeFailures) {
          rec.consumed = true;
        }
      }
      this.pruneExpired(nowMs);
      return { ok: false, reason: 'Pairing code is invalid or expired' };
    }

    if (matched.consumed || matched.expiresAtMs <= nowMs) {
      this.activeCodes.delete(matched.normalizedCode);
      return { ok: false, reason: 'Pairing code has already been used or expired' };
    }

    if (ipKey) {
      this.failedAttemptsByIp.delete(ipKey);
    }
    matched.consumed = true;
    this.activeCodes.delete(matched.normalizedCode);
    return { ok: true };
  }

  createDeviceSession(input: {
    deviceName?: string;
    userAgent?: string;
    channel?: PairedSessionChannel;
    ip?: string;
  }): { session: PairedSession; accessToken: string } {
    const now = new Date().toISOString();
    const id = `sess_${crypto.randomBytes(8).toString('hex')}`;
    const accessToken = `ph_dev_${crypto.randomBytes(24).toString('hex')}`;
    const record: StoredPairedSession = {
      id,
      tokenHash: sha256Hex(accessToken),
      deviceName: inferFriendlyDeviceName(input.userAgent, input.deviceName),
      userAgent: (input.userAgent ?? '').slice(0, 160),
      channel: input.channel ?? 'lan',
      createdAt: now,
      lastSeenAt: now,
      lastIp: (input.ip ?? '').slice(0, 80)
    };

    // Enforce bounded session storage by evicting the oldest idle session if needed
    if (this.sessions.size >= MAX_STORED_SESSIONS) {
      const oldest = Array.from(this.sessions.values()).sort((a, b) =>
        a.lastSeenAt.localeCompare(b.lastSeenAt)
      )[0];
      if (oldest) {
        this.sessions.delete(oldest.id);
      }
    }

    this.sessions.set(id, record);
    this.saveSessions();
    return {
      session: this.toPublicSession(record),
      accessToken
    };
  }

  verifySessionToken(token: string, touchIp?: string): PairedSession | null {
    const clean = token.trim();
    if (!clean) return null;
    const candidateHash = sha256Hex(clean);
    for (const rec of this.sessions.values()) {
      if (timingSafeTokenEqual(candidateHash, rec.tokenHash)) {
        const nowMs = Date.now();
        rec.lastSeenAt = new Date(nowMs).toISOString();
        if (touchIp) {
          rec.lastIp = touchIp.slice(0, 80);
        }
        if (nowMs - this.lastTouchPersistAt >= TOUCH_PERSIST_INTERVAL_MS) {
          this.lastTouchPersistAt = nowMs;
          this.saveSessions();
        }
        return this.toPublicSession(rec);
      }
    }
    return null;
  }

  listSessions(): PairedSession[] {
    return Array.from(this.sessions.values())
      .map((rec) => this.toPublicSession(rec))
      .sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt));
  }

  revokeSession(sessionId: string): boolean {
    const existed = this.sessions.delete(sessionId);
    if (existed) {
      this.saveSessions();
    }
    return existed;
  }

  revokeAllSessions(): void {
    this.sessions.clear();
    this.wsTickets.clear();
    this.saveSessions();
  }

  createWsTicket(opts?: { sessionId?: string | null; ttlSec?: number }): {
    ticket: string;
    expiresAt: string;
    ttlSec: number;
  } {
    const nowMs = Date.now();
    this.pruneExpired(nowMs);
    const ttlSec = Math.min(
      Math.max(Math.floor(opts?.ttlSec ?? DEFAULT_WS_TICKET_TTL_SEC), 10),
      120
    );
    const ticket = `wst_${crypto.randomBytes(20).toString('hex')}`;
    const ticketHash = sha256Hex(ticket);
    const expiresAtMs = nowMs + ttlSec * 1000;
    this.wsTickets.set(ticketHash, {
      ticketHash,
      sessionId: opts?.sessionId ?? null,
      expiresAtMs,
      consumed: false
    });
    return {
      ticket,
      expiresAt: new Date(expiresAtMs).toISOString(),
      ttlSec
    };
  }

  redeemWsTicket(ticket: string): { ok: true; sessionId: string | null } | { ok: false } {
    const clean = ticket.trim();
    if (!clean) return { ok: false };
    const nowMs = Date.now();
    this.pruneExpired(nowMs);
    const candidateHash = sha256Hex(clean);

    let matched: WsTicketRecord | null = null;
    for (const rec of this.wsTickets.values()) {
      if (timingSafeTokenEqual(candidateHash, rec.ticketHash)) {
        matched = rec;
        break;
      }
    }
    if (!matched || matched.consumed || matched.expiresAtMs <= nowMs) {
      return { ok: false };
    }
    matched.consumed = true;
    this.wsTickets.delete(matched.ticketHash);
    return { ok: true, sessionId: matched.sessionId };
  }

  clearAll(): void {
    this.activeCodes.clear();
    this.wsTickets.clear();
  }
}
