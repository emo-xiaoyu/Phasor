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

  private readExistingKey(): Buffer | null {
    let raw: string;
    try {
      raw = fs.readFileSync(this.keyFile, 'utf8').trim();
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code === 'ENOENT') {
        return null;
      }
      throw new Error(
        `Failed to read Phasor master key file (${this.keyFile}): ${err instanceof Error ? err.message : String(err)}. Refusing to regenerate so existing encrypted secrets are not lost.`
      );
    }
    if (!/^[0-9a-fA-F]{64}$/.test(raw)) {
      throw new Error(
        `Existing Phasor master key file (${this.keyFile}) is invalid or corrupted. Refusing to overwrite it so existing encrypted secrets are not lost.`
      );
    }
    return Buffer.from(raw, 'hex');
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
    const existing = this.readExistingKey();
    if (existing) {
      return existing;
    }
    const osEncFile = path.join(path.dirname(this.keyFile), '.phasor-key.osenc');
    if (fs.existsSync(osEncFile)) {
      throw new Error(
        `Detected OS-keychain-protected key (${osEncFile}) without PHASOR_MASTER_KEY_HEX. Start Phasor Desktop or pass PHASOR_MASTER_KEY_HEX so existing encrypted secrets are not overwritten.`
      );
    }
    const fresh = crypto.randomBytes(KEY_BYTES);
    const freshHex = fresh.toString('hex');
    const tmpFile = `${this.keyFile}.tmp.${process.pid}.${crypto.randomBytes(6).toString('hex')}`;
    let committed = false;
    try {
      fs.writeFileSync(tmpFile, freshHex, {
        encoding: 'utf8',
        mode: 0o600,
        flag: 'wx'
      });
      try {
        fs.chmodSync(tmpFile, 0o600);
      } catch {
        // Ignore chmod errors on platforms/filesystems that do not support POSIX modes
      }
      try {
        // Atomic create-only link: fails with EEXIST if a concurrent process won the race
        fs.linkSync(tmpFile, this.keyFile);
        committed = true;
      } catch (linkErr) {
        const linkCode = (linkErr as NodeJS.ErrnoException)?.code;
        if (linkCode === 'EEXIST') {
          const winner = this.readExistingKey();
          if (winner) return winner;
          throw linkErr;
        }
        // Fallback for filesystems without hard-link support: exclusive create via wx
        try {
          fs.writeFileSync(this.keyFile, freshHex, {
            encoding: 'utf8',
            mode: 0o600,
            flag: 'wx'
          });
          committed = true;
        } catch (wxErr) {
          const wxCode = (wxErr as NodeJS.ErrnoException)?.code;
          if (wxCode === 'EEXIST') {
            const winner = this.readExistingKey();
            if (winner) return winner;
          }
          throw wxErr;
        }
      }
    } finally {
      try {
        if (fs.existsSync(tmpFile)) {
          fs.unlinkSync(tmpFile);
        }
      } catch {
        // Ignore temp file cleanup errors
      }
    }
    if (committed) {
      try {
        fs.chmodSync(this.keyFile, 0o600);
      } catch {
        // Ignore chmod errors on platforms/filesystems that do not support POSIX modes
      }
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
      // Preserve ciphertext instead of returning '' so a mismatched key never silently wipes secrets on save()
      return value;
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
