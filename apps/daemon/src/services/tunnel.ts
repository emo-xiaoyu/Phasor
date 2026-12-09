import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import type {
  RelaySettings,
  RemoteAccessOverview,
  RemoteTunnelToolStatus
} from '@phasor/protocol';

function runCommandSafe(
  command: string,
  args: string[],
  timeoutMs = 2500
): Promise<{ ok: boolean; stdout: string; stderr: string; code: number | null }> {
  return new Promise((resolve) => {
    try {
      execFile(
        command,
        args,
        {
          timeout: timeoutMs,
          windowsHide: true,
          maxBuffer: 1024 * 1024
        },
        (error, stdout, stderr) => {
          if (error) {
            const code = typeof (error as { code?: unknown }).code === 'number'
              ? ((error as { code?: number }).code ?? null)
              : null;
            resolve({
              ok: false,
              stdout: String(stdout ?? ''),
              stderr: String(stderr ?? error.message ?? ''),
              code
            });
            return;
          }
          resolve({
            ok: true,
            stdout: String(stdout ?? ''),
            stderr: String(stderr ?? ''),
            code: 0
          });
        }
      );
    } catch (err) {
      resolve({
        ok: false,
        stdout: '',
        stderr: err instanceof Error ? err.message : String(err),
        code: null
      });
    }
  });
}

export async function probeTailscaleStatus(port: number): Promise<RemoteTunnelToolStatus> {
  const versionRes = await runCommandSafe('tailscale', ['version']);
  if (!versionRes.ok && !versionRes.stdout.trim()) {
    return {
      installed: false,
      running: false,
      version: null,
      hostname: null,
      addresses: [],
      accessUrls: [],
      detail: 'Tailscale CLI not detected on PATH.'
    };
  }

  const version = versionRes.stdout.split(/\r?\n/)[0]?.trim() || null;
  const statusRes = await runCommandSafe('tailscale', ['status', '--json']);
  if (!statusRes.ok || !statusRes.stdout.trim()) {
    return {
      installed: true,
      running: false,
      version,
      hostname: null,
      addresses: [],
      accessUrls: [],
      detail: statusRes.stderr.trim() || 'Tailscale is installed but not connected.'
    };
  }

  try {
    const parsed = JSON.parse(statusRes.stdout) as {
      BackendState?: string;
      Self?: {
        DNSName?: string;
        HostName?: string;
        TailscaleIPs?: string[];
      };
    };
    const backendState = parsed.BackendState ?? 'Unknown';
    const running = backendState === 'Running';
    const dnsName = parsed.Self?.DNSName?.replace(/\.$/, '').trim() || null;
    const hostname = dnsName || parsed.Self?.HostName?.trim() || null;
    const addresses = (parsed.Self?.TailscaleIPs ?? []).filter((ip) => Boolean(ip?.trim()));

    const accessUrls: string[] = [];
    if (running) {
      if (dnsName) accessUrls.push(`http://${dnsName}:${port}`);
      for (const ip of addresses) {
        if (!ip.includes(':')) {
          accessUrls.push(`http://${ip}:${port}`);
        }
      }
    }

    return {
      installed: true,
      running,
      version,
      hostname,
      addresses,
      accessUrls,
      detail: running ? `Tailscale connected (${backendState})` : `Tailscale state: ${backendState}`
    };
  } catch {
    return {
      installed: true,
      running: false,
      version,
      hostname: null,
      addresses: [],
      accessUrls: [],
      detail: 'Unable to parse Tailscale status output.'
    };
  }
}

export async function probeCloudflaredStatus(port: number): Promise<RemoteTunnelToolStatus> {
  const versionRes = await runCommandSafe('cloudflared', ['--version']);
  if (!versionRes.ok && !versionRes.stdout.trim()) {
    return {
      installed: false,
      running: false,
      version: null,
      hostname: null,
      addresses: [],
      accessUrls: [],
      detail: 'cloudflared CLI not detected on PATH.'
    };
  }

  const version = versionRes.stdout.split(/\r?\n/)[0]?.trim() || null;
  return {
    installed: true,
    running: false,
    version,
    hostname: null,
    addresses: [],
    accessUrls: [],
    detail: `Ready — run "cloudflared tunnel --url http://127.0.0.1:${port}" for a temporary HTTPS tunnel.`
  };
}

export function evaluateRelayStatus(relay?: RelaySettings): RemoteAccessOverview['relay'] {
  const enabled = Boolean(relay?.enabled);
  const relayUrl = relay?.relayUrl?.trim() ?? '';
  const deviceId = relay?.deviceId?.trim() ?? '';
  const hasSecret = Boolean(relay?.sharedSecret?.trim() || relay?.hasSharedSecret);
  const e2eeEnabled = relay?.e2eeEnabled !== false;
  const configured = Boolean(relayUrl && deviceId && (!e2eeEnabled || hasSecret));

  if (!enabled) {
    return {
      enabled: false,
      configured,
      relayUrl,
      deviceId,
      e2eeEnabled,
      status: 'disabled',
      detail: configured
        ? 'Relay profile configured (currently disabled).'
        : 'Enable and configure a WebSocket Relay URL + Device ID for out-of-LAN access.'
    };
  }

  if (!configured) {
    return {
      enabled: true,
      configured: false,
      relayUrl,
      deviceId,
      e2eeEnabled,
      status: 'error',
      detail: 'Missing Relay URL, Device ID, or E2EE pairing secret.'
    };
  }

  if (!/^wss?:\/\//i.test(relayUrl)) {
    return {
      enabled: true,
      configured: false,
      relayUrl,
      deviceId,
      e2eeEnabled,
      status: 'error',
      detail: 'Relay URL must start with ws:// or wss://.'
    };
  }

  return {
    enabled: true,
    configured: true,
    relayUrl,
    deviceId,
    e2eeEnabled,
    status: 'ready',
    detail: e2eeEnabled
      ? 'E2EE Relay pairing profile ready for remote clients.'
      : 'Relay profile ready.'
  };
}

export function generateRelayCredentials(): { deviceId: string; sharedSecret: string } {
  const deviceId = `phasor-${crypto.randomBytes(6).toString('hex')}`;
  const sharedSecret = crypto.randomBytes(32).toString('base64url');
  return { deviceId, sharedSecret };
}

export async function inspectRemoteAccessOverview(
  port: number,
  relay?: RelaySettings
): Promise<RemoteAccessOverview> {
  const [tailscale, cloudflared] = await Promise.all([
    probeTailscaleStatus(port),
    probeCloudflaredStatus(port)
  ]);

  return {
    tailscale,
    cloudflared,
    relay: evaluateRelayStatus(relay)
  };
}
