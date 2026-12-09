import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ENC_PREFIX = 'enc:v1:';
const ALGORITHM = 'aes-256-gcm';
const KEY_BYTES = 32;
const IV_BYTES = 12;

/**
 * Local symmetric secret box backed by a per-dataDir 256-bit key file.
 * Keeps secrets encrypted at rest in state.json while remaining transparent
 * to in-memory runtime operations and backward-compatible with plaintext values.
 */
export class LocalSecretVault {
  private readonly keyFile: string;
  private key: Buffer;
  private osKeychainBacked = false;

  constructor(dataDir: string) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.keyFile = path.join(dataDir, '.phasor-key');
    this.key = this.loadOrCreateKey();
  }

  isOsKeychainBacked(): boolean {
    return this.osKeychainBacked;
  }

  private loadOrCreateKey(): Buffer {
    const envHex = process.env.PHASOR_MASTER_KEY_HEX?.trim();
    if (envHex && /^[0-9a-fA-F]{64}$/.test(envHex)) {
      const buf = Buffer.from(envHex, 'hex');
      if (buf.length === KEY_BYTES) {
        this.osKeychainBacked = true;
        return buf;
      }
    }
    if (fs.existsSync(this.keyFile)) {
      try {
        const hex = fs.readFileSync(this.keyFile, 'utf8').trim();
        const buf = Buffer.from(hex, 'hex');
        if (buf.length === KEY_BYTES) {
          return buf;
        }
      } catch {
        // Fall through to regenerate if unreadable
      }
    }
    const fresh = crypto.randomBytes(KEY_BYTES);
    fs.writeFileSync(this.keyFile, fresh.toString('hex'), {
      encoding: 'utf8',
      mode: 0o600
    });
    try {
      fs.chmodSync(this.keyFile, 0o600);
    } catch {
      // Ignore chmod errors on platforms/filesystems that do not support POSIX modes
    }
    return fresh;
  }

  isEncrypted(value: string): boolean {
    return value.startsWith(ENC_PREFIX);
  }

  encrypt(plaintext: string): string {
    if (!plaintext) return '';
    if (this.isEncrypted(plaintext)) return plaintext;
    const iv = crypto.randomBytes(IV_BYTES);
    const cipher = crypto.createCipheriv(ALGORITHM, this.key, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${ENC_PREFIX}${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
  }

  decrypt(value: string): string {
    if (!value) return '';
    if (!this.isEncrypted(value)) return value;
    const payload = value.slice(ENC_PREFIX.length);
    const parts = payload.split(':');
    if (parts.length !== 3) return '';
    try {
      const iv = Buffer.from(parts[0], 'base64url');
      const tag = Buffer.from(parts[1], 'base64url');
      const data = Buffer.from(parts[2], 'base64url');
      const decipher = crypto.createDecipheriv(ALGORITHM, this.key, iv);
      decipher.setAuthTag(tag);
      const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
      return decrypted.toString('utf8');
    } catch {
      return '';
    }
  }

  encryptRecord(record: Record<string, string>): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(record)) {
      out[k] = this.encrypt(v);
    }
    return out;
  }

  decryptRecord(record: Record<string, string>): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(record)) {
      out[k] = this.decrypt(v);
    }
    return out;
  }
}
