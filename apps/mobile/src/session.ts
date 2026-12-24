import { PhasorClient } from '@phasor/client-sdk';
import type {
  BrowserActivityState,
  BrowserOriginApprovalDecision,
  BrowserOriginApprovalRequest,
  MobileDeviceRegistration
} from '@phasor/protocol';
import {
  createCapacitorMobileBridge,
  type MobilePushActionEvent,
  type PhasorMobileNativeBridge
} from './bridge.js';

export interface MobileDaemonSessionOptions {
  daemonUrl: string;
  accessToken?: string;
  deviceId: string;
  deviceName: string;
  appVersion?: string;
  requireBiometric?: boolean;
  bridge?: PhasorMobileNativeBridge;
  client?: PhasorClient;
}

export class MobileDaemonSession {
  readonly client: PhasorClient;
  readonly bridge: PhasorMobileNativeBridge;
  private readonly deviceId: string;
  private readonly deviceName: string;
  private readonly appVersion: string;
  private readonly requireBiometric: boolean;
  private unlocked = false;

  constructor(options: MobileDaemonSessionOptions) {
    this.bridge = options.bridge ?? createCapacitorMobileBridge();
    this.client =
      options.client ??
      new PhasorClient({
        baseUrl: options.daemonUrl,
        accessToken: options.accessToken
      });
    this.deviceId = options.deviceId;
    this.deviceName = options.deviceName;
    this.appVersion = options.appVersion ?? '0.1.0';
    this.requireBiometric = Boolean(options.requireBiometric);
  }

  isUnlocked(): boolean {
    return !this.requireBiometric || this.unlocked;
  }

  async unlock(reason = 'Unlock Phasor remote workbench'): Promise<boolean> {
    if (!this.requireBiometric) {
      this.unlocked = true;
      return true;
    }
    const res = await this.bridge.authenticateBiometric(reason);
    this.unlocked = res.authenticated;
    return this.unlocked;
  }

  async registerDeviceWithDaemon(): Promise<MobileDeviceRegistration> {
    if (!this.isUnlocked()) {
      throw new Error('MOBILE_LOCKED: Biometric unlock is required before connecting.');
    }
    const push = await this.bridge.requestPushRegistration();
    const platform = this.bridge.platform === 'ios' ? 'ios' : 'android';
    return this.client.http.request<MobileDeviceRegistration>('/api/mobile/devices/register', {
      method: 'POST',
      body: JSON.stringify({
        deviceId: this.deviceId,
        platform,
        deviceName: this.deviceName,
        pushToken: push.token,
        appVersion: this.appVersion,
        biometricEnabled: this.requireBiometric,
        supportsTwoWayAudio: this.bridge.isNative
      })
    });
  }

  async getBrowserActivity(taskId?: string): Promise<BrowserActivityState> {
    const query = taskId ? `?taskId=${encodeURIComponent(taskId)}` : '';
    return this.client.http.request<BrowserActivityState>(`/api/browser/activity${query}`);
  }

  async stopBrowserActivity(taskId?: string): Promise<BrowserActivityState> {
    return this.client.http.request<BrowserActivityState>('/api/browser/activity/stop', {
      method: 'POST',
      body: JSON.stringify(taskId ? { taskId } : {})
    });
  }

  async listBrowserOriginApprovals(taskId?: string): Promise<BrowserOriginApprovalRequest[]> {
    const query = taskId ? `?taskId=${encodeURIComponent(taskId)}` : '';
    return this.client.http.request<BrowserOriginApprovalRequest[]>(
      `/api/browser/origin-approvals${query}`
    );
  }

  async decideBrowserOriginApproval(
    requestId: string,
    decision: BrowserOriginApprovalDecision
  ): Promise<{ ok: boolean }> {
    if (!this.isUnlocked()) {
      const ok = await this.unlock('Verify identity to approve browser origin access');
      if (!ok) throw new Error('MOBILE_LOCKED: Biometric unlock is required.');
    }
    return this.client.http.request<{ ok: boolean }>(
      `/api/browser/origin-approvals/${encodeURIComponent(requestId)}/decide`,
      {
        method: 'POST',
        body: JSON.stringify({ decision })
      }
    );
  }

  async handlePushAction(action: MobilePushActionEvent): Promise<{ handled: boolean }> {
    if (!this.isUnlocked()) {
      const ok = await this.unlock('Verify identity to resolve Phasor approval');
      if (!ok) return { handled: false };
    }
    if (action.approvalId && (action.actionId === 'approve' || action.actionId === 'deny')) {
      const decision = action.actionId === 'approve' ? 'allow_once' : 'reject_once';
      await this.client.http.request(
        `/api/approvals/${encodeURIComponent(action.approvalId)}/resolve`,
        {
          method: 'POST',
          body: JSON.stringify({ decision })
        }
      );
      return { handled: true };
    }
    return { handled: Boolean(action.taskId) };
  }
}
