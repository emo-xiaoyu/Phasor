import crypto from 'node:crypto';
import fs from 'node:fs';
import http2 from 'node:http2';
import path from 'node:path';
import type {
  MobileDeviceRegistration,
  RegisterMobileDeviceInput
} from '@phasor/protocol';

export interface MobilePushMessage {
  title: string;
  body: string;
  category?: 'approval' | 'completed' | 'failed' | 'test';
  taskId?: string;
  approvalId?: string;
  deepLink?: string;
}

export interface MobilePushDeliveryRecord {
  deviceId: string;
  platform: 'ios' | 'android';
  channel: 'apns' | 'fcm' | 'webhook' | 'skipped';
  ok: boolean;
  statusCode?: number;
  error?: string;
  sentAt: string;
}

export interface FcmServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

export interface ApnsConfig {
  keyId: string;
  teamId: string;
  bundleId: string;
  privateKeyPem: string;
  sandbox: boolean;
}

function base64Url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

/**
 * Signs an ES256 (ECDSA P-256) JWT provider token for Apple Push Notification service (APNs).
 */
export function signApnsJwt(config: ApnsConfig, nowSec = Math.floor(Date.now() / 1000)): string {
  const header = base64Url(JSON.stringify({ alg: 'ES256', kid: config.keyId }));
  const payload = base64Url(JSON.stringify({ iss: config.teamId, iat: nowSec }));
  const signingInput = `${header}.${payload}`;
  const sig = crypto.sign('sha256', Buffer.from(signingInput, 'utf8'), {
    key: config.privateKeyPem,
    dsaEncoding: 'ieee-p1363'
  });
  return `${signingInput}.${sig.toString('base64url')}`;
}

/**
 * Signs an RS256 OAuth2 assertion JWT for Google FCM HTTP v1 service account exchange.
 */
export function signFcmServiceAccountJwt(
  account: FcmServiceAccount,
  nowSec = Math.floor(Date.now() / 1000)
): string {
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64Url(
    JSON.stringify({
      iss: account.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: nowSec,
      exp: nowSec + 3600
    })
  );
  const signingInput = `${header}.${payload}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const sig = signer.sign(account.private_key);
  return `${signingInput}.${sig.toString('base64url')}`;
}

export function loadFcmConfigFromEnv(): FcmServiceAccount | null {
  try {
    let raw = process.env.PHASOR_FCM_SERVICE_ACCOUNT_JSON?.trim() || '';
    if (!raw && process.env.PHASOR_FCM_SERVICE_ACCOUNT_FILE?.trim()) {
      const filePath = process.env.PHASOR_FCM_SERVICE_ACCOUNT_FILE.trim();
      if (fs.existsSync(filePath)) {
        raw = fs.readFileSync(filePath, 'utf8');
      }
    }
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<FcmServiceAccount>;
    if (parsed.project_id && parsed.client_email && parsed.private_key) {
      return {
        project_id: parsed.project_id,
        client_email: parsed.client_email,
        private_key: parsed.private_key
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function loadApnsConfigFromEnv(): ApnsConfig | null {
  try {
    const keyId = process.env.PHASOR_APNS_KEY_ID?.trim() || '';
    const teamId = process.env.PHASOR_APNS_TEAM_ID?.trim() || '';
    const bundleId = process.env.PHASOR_APNS_BUNDLE_ID?.trim() || 'dev.phasor.mobile';
    let privateKeyPem = process.env.PHASOR_APNS_PRIVATE_KEY?.trim() || '';
    if (!privateKeyPem && process.env.PHASOR_APNS_KEY_FILE?.trim()) {
      const filePath = process.env.PHASOR_APNS_KEY_FILE.trim();
      if (fs.existsSync(filePath)) {
        privateKeyPem = fs.readFileSync(filePath, 'utf8');
      }
    }
    if (!keyId || !teamId || !privateKeyPem) return null;
    const sandbox =
      process.env.PHASOR_APNS_SANDBOX === '1' ||
      process.env.PHASOR_APNS_SANDBOX === 'true';
    return {
      keyId,
      teamId,
      bundleId,
      privateKeyPem: privateKeyPem.replace(/\\n/g, '\n'),
      sandbox
    };
  } catch {
    return null;
  }
}

export class MobileDeviceRegistry {
  private readonly filePath: string;
  private devices = new Map<string, MobileDeviceRegistration>();

  constructor(dataDir: string) {
    this.filePath = path.join(dataDir, 'mobile-devices.json');
    this.load();
  }

  private load(): void {
    try {
      if (!fs.existsSync(this.filePath)) return;
      const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as MobileDeviceRegistration[];
      if (Array.isArray(raw)) {
        for (const item of raw) {
          if (item?.deviceId) {
            this.devices.set(item.deviceId, item);
          }
        }
      }
    } catch {
      // Ignore corrupt registry file
    }
  }

  private save(): void {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.writeFileSync(
        this.filePath,
        JSON.stringify([...this.devices.values()], null, 2),
        'utf8'
      );
    } catch {
      // Ignore write error
    }
  }

  register(input: RegisterMobileDeviceInput): MobileDeviceRegistration {
    const now = new Date().toISOString();
    const existing = this.devices.get(input.deviceId);
    const entry: MobileDeviceRegistration = {
      ...input,
      registeredAt: existing?.registeredAt ?? now,
      lastSeenAt: now
    };
    this.devices.set(entry.deviceId, entry);
    this.save();
    return entry;
  }

  list(): MobileDeviceRegistration[] {
    return [...this.devices.values()].sort(
      (a, b) => Date.parse(b.lastSeenAt) - Date.parse(a.lastSeenAt)
    );
  }

  remove(deviceId: string): boolean {
    const existed = this.devices.delete(deviceId);
    if (existed) this.save();
    return existed;
  }
}

export class MobilePushDispatcher {
  private readonly registry: MobileDeviceRegistry;
  private readonly fetchImpl: typeof fetch;
  private cachedFcmToken: { token: string; expiresAt: number } | null = null;
  private cachedApnsJwt: { jwt: string; expiresAt: number } | null = null;
  private recentDeliveries: MobilePushDeliveryRecord[] = [];

  constructor(registry: MobileDeviceRegistry, fetchImpl: typeof fetch = fetch) {
    this.registry = registry;
    this.fetchImpl = fetchImpl;
  }

  getStatus() {
    const fcm = loadFcmConfigFromEnv();
    const apns = loadApnsConfigFromEnv();
    const webhookUrl = process.env.PHASOR_MOBILE_PUSH_WEBHOOK_URL?.trim() || '';
    const devices = this.registry.list();
    return {
      fcmConfigured: Boolean(fcm),
      apnsConfigured: Boolean(apns),
      webhookConfigured: Boolean(webhookUrl),
      registeredDevices: devices.length,
      iosCount: devices.filter((d) => d.platform === 'ios').length,
      androidCount: devices.filter((d) => d.platform === 'android').length,
      recentDeliveries: this.recentDeliveries.slice(0, 20)
    };
  }

  private record(rec: MobilePushDeliveryRecord): MobilePushDeliveryRecord {
    this.recentDeliveries.unshift(rec);
    if (this.recentDeliveries.length > 30) {
      this.recentDeliveries.splice(30);
    }
    return rec;
  }

  private async getFcmAccessToken(account: FcmServiceAccount): Promise<string> {
    if (this.cachedFcmToken && Date.now() < this.cachedFcmToken.expiresAt) {
      return this.cachedFcmToken.token;
    }
    const assertion = signFcmServiceAccountJwt(account);
    const body = new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion
    });
    const res = await this.fetchImpl('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString()
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`FCM OAuth2 token exchange failed (${res.status}): ${text.slice(0, 200)}`);
    }
    const data = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!data.access_token) {
      throw new Error('FCM OAuth2 response missing access_token');
    }
    this.cachedFcmToken = {
      token: data.access_token,
      expiresAt: Date.now() + Math.max(60, (data.expires_in ?? 3600) - 300) * 1000
    };
    return data.access_token;
  }

  private getApnsProviderJwt(config: ApnsConfig): string {
    if (this.cachedApnsJwt && Date.now() < this.cachedApnsJwt.expiresAt) {
      return this.cachedApnsJwt.jwt;
    }
    const jwt = signApnsJwt(config);
    this.cachedApnsJwt = {
      jwt,
      expiresAt: Date.now() + 45 * 60 * 1000
    };
    return jwt;
  }

  private async sendFcm(
    device: MobileDeviceRegistration,
    msg: MobilePushMessage,
    account: FcmServiceAccount
  ): Promise<MobilePushDeliveryRecord> {
    const sentAt = new Date().toISOString();
    try {
      const accessToken = await this.getFcmAccessToken(account);
      const res = await this.fetchImpl(
        `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(account.project_id)}/messages:send`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            message: {
              token: device.pushToken,
              notification: { title: msg.title, body: msg.body },
              data: {
                category: msg.category ?? 'completed',
                ...(msg.taskId ? { taskId: msg.taskId } : {}),
                ...(msg.approvalId ? { approvalId: msg.approvalId } : {}),
                ...(msg.deepLink ? { deepLink: msg.deepLink } : {})
              },
              android: {
                priority: msg.category === 'approval' ? 'HIGH' : 'NORMAL',
                notification: {
                  channel_id: msg.category === 'approval' ? 'phasor_approvals' : 'phasor_updates'
                }
              }
            }
          })
        }
      );
      if (res.status === 404) {
        this.registry.remove(device.deviceId);
      }
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        return this.record({
          deviceId: device.deviceId,
          platform: 'android',
          channel: 'fcm',
          ok: false,
          statusCode: res.status,
          error: text.slice(0, 240),
          sentAt
        });
      }
      return this.record({
        deviceId: device.deviceId,
        platform: 'android',
        channel: 'fcm',
        ok: true,
        statusCode: res.status,
        sentAt
      });
    } catch (err) {
      return this.record({
        deviceId: device.deviceId,
        platform: 'android',
        channel: 'fcm',
        ok: false,
        error: err instanceof Error ? err.message : String(err),
        sentAt
      });
    }
  }

  private async sendApns(
    device: MobileDeviceRegistration,
    msg: MobilePushMessage,
    config: ApnsConfig
  ): Promise<MobilePushDeliveryRecord> {
    const sentAt = new Date().toISOString();
    const authority = config.sandbox
      ? 'https://api.sandbox.push.apple.com'
      : 'https://api.push.apple.com';
    const jwt = this.getApnsProviderJwt(config);
    const payload = JSON.stringify({
      aps: {
        alert: { title: msg.title, body: msg.body },
        sound: 'default',
        category: msg.category === 'approval' ? 'PHASOR_APPROVAL' : 'PHASOR_UPDATE',
        'interruption-level': msg.category === 'approval' ? 'time-sensitive' : 'active'
      },
      taskId: msg.taskId ?? null,
      approvalId: msg.approvalId ?? null,
      deepLink: msg.deepLink ?? null
    });

    return await new Promise<MobilePushDeliveryRecord>((resolve) => {
      let settled = false;
      const done = (rec: MobilePushDeliveryRecord) => {
        if (settled) return;
        settled = true;
        resolve(this.record(rec));
      };
      try {
        const client = http2.connect(authority);
        client.on('error', (err) => {
          done({
            deviceId: device.deviceId,
            platform: 'ios',
            channel: 'apns',
            ok: false,
            error: err.message,
            sentAt
          });
        });

        const req = client.request({
          ':method': 'POST',
          ':path': `/3/device/${encodeURIComponent(device.pushToken)}`,
          authorization: `bearer ${jwt}`,
          'apns-topic': config.bundleId,
          'apns-push-type': 'alert',
          'apns-priority': msg.category === 'approval' ? '10' : '5',
          'content-type': 'application/json'
        });

        let statusCode = 0;
        let body = '';
        req.on('response', (headers) => {
          statusCode = Number(headers[':status'] ?? 0);
        });
        req.setEncoding('utf8');
        req.on('data', (chunk) => {
          body += chunk;
        });
        req.on('end', () => {
          client.close();
          if (statusCode === 410) {
            this.registry.remove(device.deviceId);
          }
          done({
            deviceId: device.deviceId,
            platform: 'ios',
            channel: 'apns',
            ok: statusCode >= 200 && statusCode < 300,
            statusCode,
            ...(statusCode >= 300 ? { error: body.slice(0, 240) } : {}),
            sentAt
          });
        });
        req.on('error', (err) => {
          client.close();
          done({
            deviceId: device.deviceId,
            platform: 'ios',
            channel: 'apns',
            ok: false,
            error: err.message,
            sentAt
          });
        });
        req.setTimeout(8000, () => {
          req.close();
          client.close();
          done({
            deviceId: device.deviceId,
            platform: 'ios',
            channel: 'apns',
            ok: false,
            error: 'APNs request timed out',
            sentAt
          });
        });
        req.end(payload);
      } catch (err) {
        done({
          deviceId: device.deviceId,
          platform: 'ios',
          channel: 'apns',
          ok: false,
          error: err instanceof Error ? err.message : String(err),
          sentAt
        });
      }
    });
  }

  async dispatchToAll(msg: MobilePushMessage): Promise<MobilePushDeliveryRecord[]> {
    const devices = this.registry.list();
    if (devices.length === 0) return [];

    const fcm = loadFcmConfigFromEnv();
    const apns = loadApnsConfigFromEnv();
    const webhookUrl = process.env.PHASOR_MOBILE_PUSH_WEBHOOK_URL?.trim() || '';
    const sentAt = new Date().toISOString();

    const results: MobilePushDeliveryRecord[] = [];
    for (const device of devices) {
      if (device.platform === 'android' && fcm) {
        results.push(await this.sendFcm(device, msg, fcm));
      } else if (device.platform === 'ios' && apns) {
        results.push(await this.sendApns(device, msg, apns));
      } else if (webhookUrl) {
        try {
          const res = await this.fetchImpl(webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ device, message: msg })
          });
          results.push(
            this.record({
              deviceId: device.deviceId,
              platform: device.platform,
              channel: 'webhook',
              ok: res.ok,
              statusCode: res.status,
              sentAt
            })
          );
        } catch (err) {
          results.push(
            this.record({
              deviceId: device.deviceId,
              platform: device.platform,
              channel: 'webhook',
              ok: false,
              error: err instanceof Error ? err.message : String(err),
              sentAt
            })
          );
        }
      } else {
        results.push(
          this.record({
            deviceId: device.deviceId,
            platform: device.platform,
            channel: 'skipped',
            ok: false,
            error:
              device.platform === 'ios'
                ? 'APNs credentials not configured (PHASOR_APNS_KEY_ID / TEAM_ID / KEY_FILE)'
                : 'FCM credentials not configured (PHASOR_FCM_SERVICE_ACCOUNT_JSON / FILE)',
            sentAt
          })
        );
      }
    }
    return results;
  }
}
