import crypto from 'node:crypto';
import { timingSafeTokenEqual } from '../routes/middleware.js';

interface PairingCodeRecord {
  normalizedCode: string;
  formattedCode: string;
  expiresAtMs: number;
  consumed: boolean;
  failedAttempts: number;
}

const DEFAULT_TTL_SEC = 300;
const MAX_FAILED_ATTEMPTS = 5;

export function generateAccessToken(): string {
  return crypto.randomBytes(24).toString('hex');
}

export function normalizePairingCode(raw: string): string {
  return raw.replace(/[\s-]+/g, '').trim();
}

export class PairingManager {
  private readonly activeCodes = new Map<string, PairingCodeRecord>();

  private pruneExpired(nowMs = Date.now()): void {
    for (const [key, rec] of this.activeCodes) {
      if (rec.consumed || rec.expiresAtMs <= nowMs) {
        this.activeCodes.delete(key);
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

  redeemPairingCode(input: string): { ok: true } | { ok: false; reason: string } {
    const nowMs = Date.now();
    this.pruneExpired(nowMs);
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
      // Track failed attempts across active codes to deter brute force
      for (const rec of this.activeCodes.values()) {
        rec.failedAttempts += 1;
        if (rec.failedAttempts >= MAX_FAILED_ATTEMPTS) {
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

    matched.consumed = true;
    this.activeCodes.delete(matched.normalizedCode);
    return { ok: true };
  }

  clearAll(): void {
    this.activeCodes.clear();
  }
}
