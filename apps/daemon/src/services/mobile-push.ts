import fs from 'node:fs';
import path from 'node:path';
import type {
  MobileDeviceRegistration,
  RegisterMobileDeviceInput
} from '@phasor/protocol';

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
