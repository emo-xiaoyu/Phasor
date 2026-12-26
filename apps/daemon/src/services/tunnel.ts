import { type ChildProcess, execFile, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { buildSubprocessEnv } from '@phasor/adapters';
import type { RelaySettings, RemoteAccessOverview, RemoteTunnelToolStatus } from '@phasor/protocol';

const CLOUDFLARED_URL_REGEX = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i;
const CLOUDFLARED_NAMED_CONNECTED_REGEX =
  /Registered tunnel connection|Connection [a-f0-9-]+ registered/i;
const TAILSCALE_ENABLE_SERVE_URL_REGEX = /https:\/\/login\.tailscale\.com\/[^\s]+/i;

export function normalizeHttpsPublicUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:') return null;
    if (!parsed.hostname || parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export function isCloudflaredNamedConnected(output: string): boolean {
  return CLOUDFLARED_NAMED_CONNECTED_REGEX.test(output);
}

export interface ProvisionedQuickTunnel {
  id: string;
  publicUrl: string;
  accountTag: string;
  secret: string;
}

export function parseQuickTunnelProvisionResponse(rawJson: string): ProvisionedQuickTunnel | null {
  if (!rawJson.trim()) return null;
  try {
    const parsed = JSON.parse(rawJson) as {
      success?: boolean;
      result?: {
        id?: string;
        hostname?: string;
        account_tag?: string;
        secret?: string;
      };
    };
    if (!parsed?.success || !parsed.result) return null;
    const id = parsed.result.id?.trim() ?? '';
    const rawHost =
      parsed.result.hostname
        ?.trim()
        .replace(/^https?:\/\//i, '')
        .replace(/\/+$/, '') ?? '';
    const accountTag = parsed.result.account_tag?.trim() ?? '';
    const secret = parsed.result.secret?.trim() ?? '';
    if (!id || !rawHost || !accountTag || !secret) return null;
    if (!/^[a-z0-9-]+\.trycloudflare\.com$/i.test(rawHost)) return null;
    return {
      id,
      publicUrl: `https://${rawHost}`,
      accountTag,
      secret
    };
  } catch {
    return null;
  }
}

function runCommandSafe(
  command: string,
  args: string[],
  timeoutMs = 5000,
  env?: NodeJS.ProcessEnv
): Promise<{ ok: boolean; stdout: string; stderr: string; code: number | null }> {
  return new Promise((resolve) => {
    try {
      execFile(
        command,
        args,
        {
          timeout: timeoutMs,
          windowsHide: true,
          maxBuffer: 2 * 1024 * 1024,
          ...(env ? { env } : {})
        },
        (error, stdout, stderr) => {
          if (error) {
            const code =
              typeof (error as { code?: unknown }).code === 'number'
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

function killProcessTree(proc: ChildProcess | null): void {
  if (!proc) return;
  const pid = proc.pid;
  try {
    proc.kill('SIGTERM');
  } catch {
    // Ignore kill errors
  }
  if (process.platform === 'win32' && pid && pid > 0) {
    try {
      const killer = spawn('taskkill', ['/PID', String(pid), '/T', '/F'], {
        windowsHide: true,
        stdio: 'ignore'
      });
      killer.unref();
    } catch {
      // Ignore taskkill errors
    }
  }
}

export function extractCloudflaredPublicUrl(output: string): string | null {
  const match = output.match(CLOUDFLARED_URL_REGEX);
  return match ? match[0].replace(/\/+$/, '') : null;
}

export function parseTailscaleServeStatus(
  rawJson: string,
  port: number
): { running: boolean; httpsUrl: string | null } {
  if (!rawJson.trim()) return { running: false, httpsUrl: null };
  try {
    const parsed = JSON.parse(rawJson) as {
      Web?: Record<
        string,
        {
          Handlers?: Record<
            string,
            {
              Proxy?: string;
            }
          >;
        }
      >;
    };
    const web = parsed?.Web;
    if (!web || typeof web !== 'object') {
      return { running: false, httpsUrl: null };
    }
    const targetPattern = new RegExp(
      `https?:\\/\\/(127\\.0\\.0\\.1|localhost):${port}(\\/|$)`,
      'i'
    );
    for (const [hostPort, cfg] of Object.entries(web)) {
      const handlers = cfg?.Handlers;
      if (!handlers || typeof handlers !== 'object') continue;
      for (const handler of Object.values(handlers)) {
        if (typeof handler?.Proxy === 'string' && targetPattern.test(handler.Proxy)) {
          const cleanHostPort = hostPort.replace(/\.$/, '').trim();
          const httpsUrl = cleanHostPort.endsWith(':443')
            ? `https://${cleanHostPort.slice(0, -4)}`
            : `https://${cleanHostPort}`;
          return { running: true, httpsUrl };
        }
      }
    }
    return { running: false, httpsUrl: null };
  } catch {
    return { running: false, httpsUrl: null };
  }
}

export function getCloudflaredInstallAsset(
  platform: string = process.platform,
  arch: string = process.arch
): { url: string; fileName: string; isTgz: boolean } | null {
  const base = 'https://github.com/cloudflare/cloudflared/releases/latest/download';
  if (platform === 'win32') {
    const asset = arch === 'ia32' ? 'cloudflared-windows-386.exe' : 'cloudflared-windows-amd64.exe';
    return { url: `${base}/${asset}`, fileName: 'cloudflared.exe', isTgz: false };
  }
  if (platform === 'linux') {
    const asset =
      arch === 'arm64'
        ? 'cloudflared-linux-arm64'
        : arch === 'arm'
          ? 'cloudflared-linux-arm'
          : 'cloudflared-linux-amd64';
    return { url: `${base}/${asset}`, fileName: 'cloudflared', isTgz: false };
  }
  if (platform === 'darwin') {
    const asset =
      arch === 'arm64' ? 'cloudflared-darwin-arm64.tgz' : 'cloudflared-darwin-amd64.tgz';
    return { url: `${base}/${asset}`, fileName: 'cloudflared', isTgz: true };
  }
  return null;
}

export async function probeTailscaleStatus(port: number): Promise<RemoteTunnelToolStatus> {
  const versionRes = await runCommandSafe('tailscale', ['version'], 3000);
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
  const statusRes = await runCommandSafe('tailscale', ['status', '--json'], 3500);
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

export async function probeCloudflaredStatus(
  port: number,
  customBinaryPath?: string | null
): Promise<RemoteTunnelToolStatus> {
  const candidates = [customBinaryPath, 'cloudflared'].filter(Boolean) as string[];
  for (const bin of candidates) {
    const versionRes = await runCommandSafe(bin, ['--version'], 3000);
    if (versionRes.ok || versionRes.stdout.trim()) {
      const version = versionRes.stdout.split(/\r?\n/)[0]?.trim() || null;
      return {
        installed: true,
        running: false,
        version,
        hostname: null,
        addresses: [],
        accessUrls: [],
        canInstall: false,
        detail: `Ready — click Start to expose http://127.0.0.1:${port} over HTTPS.`
      };
    }
  }

  return {
    installed: false,
    running: false,
    version: null,
    hostname: null,
    addresses: [],
    accessUrls: [],
    canInstall: Boolean(getCloudflaredInstallAsset()),
    detail: 'cloudflared CLI not detected. Click Install to download into Phasor automatically.'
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

export class TunnelManager {
  private readonly dataDir: string;
  private readonly port: number;
  private readonly onLog?: (level: 'info' | 'warn' | 'error', msg: string) => void;

  private cloudflaredProc: ChildProcess | null = null;
  private cloudflaredPublicUrl: string | null = null;
  private cloudflaredMode: 'quick' | 'named' | undefined = undefined;
  private cloudflaredStartedAt: string | null = null;
  private cloudflaredError: string | null = null;
  private cloudflaredInstalling = false;
  private cloudflaredTempCredPath: string | null = null;

  private tailscaleServeUrl: string | null = null;
  private tailscaleServeManaged = false;
  private tailscaleServeStartedAt: string | null = null;
  private tailscaleServeError: string | null = null;
  private tailscaleServePort = 443;

  constructor(options: {
    dataDir: string;
    port: number;
    onLog?: (level: 'info' | 'warn' | 'error', msg: string) => void;
  }) {
    this.dataDir = options.dataDir;
    this.port = options.port;
    this.onLog = options.onLog;
  }

  private getManagedCloudflaredPath(): string {
    const fileName = process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared';
    return path.join(this.dataDir, 'bin', fileName);
  }

  private async resolveCloudflaredBinary(): Promise<string | null> {
    const managed = this.getManagedCloudflaredPath();
    if (fs.existsSync(managed)) {
      const check = await runCommandSafe(managed, ['--version'], 2500);
      if (check.ok || check.stdout.trim()) return managed;
    }
    const sys = await runCommandSafe('cloudflared', ['--version'], 2500);
    if (sys.ok || sys.stdout.trim()) return 'cloudflared';
    return null;
  }

  hasActiveTunnel(): boolean {
    return Boolean(this.cloudflaredPublicUrl || this.tailscaleServeUrl);
  }

  getActiveTunnelEndpoints(): Array<{
    channel: 'cloudflare' | 'tailscale';
    url: string;
    label: string;
    isHttps: boolean;
  }> {
    const endpoints: Array<{
      channel: 'cloudflare' | 'tailscale';
      url: string;
      label: string;
      isHttps: boolean;
    }> = [];
    if (this.cloudflaredPublicUrl) {
      endpoints.push({
        channel: 'cloudflare',
        url: this.cloudflaredPublicUrl,
        label: this.cloudflaredMode === 'named' ? 'Cloudflare Fixed HTTPS' : 'Cloudflare HTTPS',
        isHttps: true
      });
    }
    if (this.tailscaleServeUrl) {
      endpoints.push({
        channel: 'tailscale',
        url: this.tailscaleServeUrl,
        label: 'Tailscale HTTPS',
        isHttps: true
      });
    }
    return endpoints;
  }

  getAllowedTunnelOrigins(): string[] {
    const origins: string[] = [];
    for (const raw of [this.cloudflaredPublicUrl, this.tailscaleServeUrl]) {
      if (!raw) continue;
      try {
        origins.push(new URL(raw).origin);
      } catch {
        // Ignore malformed URL
      }
    }
    return origins;
  }

  async installCloudflared(): Promise<RemoteTunnelToolStatus> {
    if (this.cloudflaredInstalling) {
      return this.getCloudflaredStatus();
    }
    const asset = getCloudflaredInstallAsset();
    if (!asset) {
      this.cloudflaredError = `Automatic install is not supported on ${process.platform}/${process.arch}.`;
      return this.getCloudflaredStatus();
    }

    this.cloudflaredInstalling = true;
    this.cloudflaredError = null;
    try {
      const binDir = path.join(this.dataDir, 'bin');
      fs.mkdirSync(binDir, { recursive: true });
      const targetPath = path.join(binDir, asset.fileName);
      const downloadPath = asset.isTgz
        ? path.join(binDir, 'cloudflared-download.tgz')
        : `${targetPath}.tmp`;

      const subprocessEnv = buildSubprocessEnv();
      const hasProxy = Boolean(
        subprocessEnv.HTTPS_PROXY ||
          subprocessEnv.HTTP_PROXY ||
          subprocessEnv.https_proxy ||
          subprocessEnv.http_proxy
      );
      const candidateUrls = hasProxy
        ? [asset.url, `https://gh-proxy.com/${asset.url}`]
        : [asset.url, `https://gh-proxy.com/${asset.url}`, `https://ghfast.top/${asset.url}`];

      const curlCmd = process.platform === 'win32' ? 'curl.exe' : 'curl';
      let downloaded = false;
      let lastErr = 'Download failed.';

      for (const url of candidateUrls) {
        try {
          fs.rmSync(downloadPath, { force: true });
        } catch {
          // Ignore stale temp file
        }
        this.onLog?.('info', `Downloading cloudflared via ${curlCmd}: ${url}`);
        const curlRes = await runCommandSafe(
          curlCmd,
          [
            '-fsSL',
            '--retry',
            '1',
            '--connect-timeout',
            hasProxy ? '15' : '10',
            '--max-time',
            '120',
            '-o',
            downloadPath,
            url
          ],
          130_000,
          subprocessEnv
        );
        if (
          curlRes.ok &&
          fs.existsSync(downloadPath) &&
          fs.statSync(downloadPath).size >= 1024 * 1024
        ) {
          downloaded = true;
          break;
        }
        lastErr =
          curlRes.stderr.trim() ||
          `Download from ${url} failed (code ${curlRes.code ?? 'unknown'}).`;
      }

      // Fallback to Node fetch when curl is unavailable
      if (!downloaded) {
        for (const url of candidateUrls) {
          try {
            const controller = new AbortController();
            const timer = setTimeout(
              () => controller.abort(new Error('Download timed out (45s)')),
              45_000
            );
            try {
              const res = await fetch(url, { redirect: 'follow', signal: controller.signal });
              if (!res.ok) {
                lastErr = `HTTP ${res.status} (${url})`;
                continue;
              }
              const buffer = Buffer.from(await res.arrayBuffer());
              if (buffer.length < 1024 * 1024) {
                lastErr = 'Downloaded cloudflared binary appears incomplete.';
                continue;
              }
              fs.writeFileSync(downloadPath, buffer);
              downloaded = true;
              break;
            } finally {
              clearTimeout(timer);
            }
          } catch (err) {
            lastErr = err instanceof Error ? err.message : String(err);
          }
        }
      }

      if (!downloaded) {
        try {
          fs.rmSync(downloadPath, { force: true });
        } catch {
          // Ignore cleanup error
        }
        throw new Error(lastErr);
      }

      if (asset.isTgz) {
        const untar = await runCommandSafe('tar', ['-xzf', downloadPath, '-C', binDir], 15_000);
        try {
          fs.unlinkSync(downloadPath);
        } catch {
          // Ignore temp cleanup error
        }
        if (!untar.ok) {
          throw new Error(untar.stderr.trim() || 'Failed to extract cloudflared archive.');
        }
      } else {
        fs.renameSync(downloadPath, targetPath);
      }

      if (process.platform !== 'win32' && fs.existsSync(targetPath)) {
        fs.chmodSync(targetPath, 0o755);
      }

      const verify = await runCommandSafe(targetPath, ['--version'], 4000);
      if (!verify.ok && !verify.stdout.trim()) {
        throw new Error(verify.stderr.trim() || 'cloudflared binary failed verification.');
      }
      this.onLog?.('info', `Installed cloudflared to ${targetPath}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.cloudflaredError = msg;
      this.onLog?.('error', `Failed to install cloudflared: ${msg}`);
    } finally {
      this.cloudflaredInstalling = false;
    }

    return this.getCloudflaredStatus();
  }

  async startCloudflared(options?: {
    mode?: 'quick' | 'named';
    token?: string;
    publicUrl?: string;
  }): Promise<RemoteTunnelToolStatus> {
    const requestedMode: 'quick' | 'named' =
      options?.mode === 'named' || options?.token?.trim() ? 'named' : 'quick';

    if (
      this.cloudflaredProc &&
      this.cloudflaredPublicUrl &&
      !this.cloudflaredProc.killed &&
      this.cloudflaredMode === requestedMode
    ) {
      return this.getCloudflaredStatus();
    }

    await this.stopCloudflared();
    this.cloudflaredError = null;

    const bin = await this.resolveCloudflaredBinary();
    if (!bin) {
      this.cloudflaredError = 'cloudflared CLI not found. Please install it first.';
      return this.getCloudflaredStatus();
    }

    let namedToken = '';
    let namedPublicUrl: string | null = null;
    if (requestedMode === 'named') {
      namedToken = options?.token?.trim() ?? '';
      namedPublicUrl = normalizeHttpsPublicUrl(options?.publicUrl ?? '');
      if (!namedToken) {
        this.cloudflaredError = 'Cloudflare Named Tunnel token is required.';
        return this.getCloudflaredStatus();
      }
      if (!namedPublicUrl) {
        this.cloudflaredError =
          'A valid HTTPS public URL (e.g. https://phasor.yourdomain.com) is required for Named Tunnel mode.';
        return this.getCloudflaredStatus();
      }
    }

    const baseEnv = buildSubprocessEnv();
    const hasProxy = Boolean(
      baseEnv.HTTPS_PROXY || baseEnv.HTTP_PROXY || baseEnv.https_proxy || baseEnv.http_proxy
    );
    const noProxy = [baseEnv.NO_PROXY, baseEnv.no_proxy, '127.0.0.1', 'localhost']
      .filter(Boolean)
      .join(',');

    // cloudflared's built-in quick-tunnel bootstrap ignores HTTP(S)_PROXY when calling
    // api.trycloudflare.com, which frequently hits Cloudflare 429 on shared/CGNAT links.
    // When a proxy is active, provision the quick tunnel via curl using the active proxy
    // and run cloudflared with the resulting temporary credentials file.
    let provisionedQuick: ProvisionedQuickTunnel | null = null;
    let tempCredPath: string | null = null;
    if (requestedMode === 'quick' && hasProxy) {
      const curlCmd = process.platform === 'win32' ? 'curl.exe' : 'curl';
      const provRes = await runCommandSafe(
        curlCmd,
        [
          '-fsSL',
          '-X',
          'POST',
          '--connect-timeout',
          '8',
          '--max-time',
          '15',
          'https://api.trycloudflare.com/tunnel'
        ],
        18_000,
        baseEnv
      );
      if (provRes.ok) {
        provisionedQuick = parseQuickTunnelProvisionResponse(provRes.stdout);
      }
      if (provisionedQuick) {
        const binDir = path.join(this.dataDir, 'bin');
        fs.mkdirSync(binDir, { recursive: true });
        tempCredPath = path.join(
          binDir,
          `.quick-tunnel-${crypto.randomBytes(6).toString('hex')}.json`
        );
        fs.writeFileSync(
          tempCredPath,
          JSON.stringify({
            AccountTag: provisionedQuick.accountTag,
            TunnelSecret: provisionedQuick.secret,
            TunnelID: provisionedQuick.id
          }),
          { encoding: 'utf8', mode: 0o600 }
        );
        this.cloudflaredTempCredPath = tempCredPath;
      }
    }

    // Use HTTP/2 transport for resilient traversal across corporate/ISP firewalls where UDP QUIC may be dropped.
    // Pass TUNNEL_TOKEN strictly via subprocess environment so it never leaks in OS process command lines.
    const args =
      requestedMode === 'named'
        ? ['tunnel', '--protocol', 'http2', '--no-autoupdate', 'run']
        : provisionedQuick && tempCredPath
          ? [
              'tunnel',
              '--protocol',
              'http2',
              '--no-autoupdate',
              '--credentials-file',
              tempCredPath,
              '--url',
              `http://127.0.0.1:${this.port}`,
              'run',
              provisionedQuick.id
            ]
          : [
              'tunnel',
              '--protocol',
              'http2',
              '--url',
              `http://127.0.0.1:${this.port}`,
              '--no-autoupdate'
            ];

    const waitForRegistration = requestedMode === 'named' || Boolean(provisionedQuick);
    const expectedPublicUrl =
      requestedMode === 'named' ? namedPublicUrl : (provisionedQuick?.publicUrl ?? null);

    this.onLog?.(
      'info',
      requestedMode === 'named'
        ? `Starting Cloudflare Named Tunnel via ${bin} (${namedPublicUrl})`
        : provisionedQuick
          ? `Starting Cloudflare quick tunnel via ${bin} (${provisionedQuick.publicUrl} -> 127.0.0.1:${this.port})`
          : `Starting Cloudflare quick tunnel via ${bin} for 127.0.0.1:${this.port}`
    );
    const proc = spawn(bin, args, {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...baseEnv,
        NO_PROXY: noProxy,
        no_proxy: noProxy,
        ...(requestedMode === 'named' ? { TUNNEL_TOKEN: namedToken } : {})
      }
    });
    this.cloudflaredProc = proc;

    const cleanupTempCred = (credFile: string | null) => {
      if (!credFile) return;
      try {
        fs.rmSync(credFile, { force: true });
      } catch {
        // Ignore temp credential cleanup error
      }
      if (this.cloudflaredTempCredPath === credFile) {
        this.cloudflaredTempCredPath = null;
      }
    };

    const discoveredUrl = await new Promise<string | null>((resolve) => {
      let settled = false;
      let capturedLogs = '';

      const finish = (url: string | null, errMsg?: string) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (errMsg && !url) {
          this.cloudflaredError = errMsg;
        }
        resolve(url);
      };

      const onChunk = (chunk: Buffer) => {
        const text = chunk.toString('utf8');
        capturedLogs = (capturedLogs + text).slice(-4000);
        if (waitForRegistration) {
          if (isCloudflaredNamedConnected(capturedLogs)) {
            finish(expectedPublicUrl);
          }
        } else {
          const found = extractCloudflaredPublicUrl(capturedLogs);
          if (found) {
            finish(found);
          }
        }
      };

      proc.stdout?.on('data', onChunk);
      proc.stderr?.on('data', onChunk);

      proc.once('error', (err) => {
        cleanupTempCred(tempCredPath);
        finish(null, `Failed to start cloudflared: ${err.message}`);
      });

      proc.once('exit', (code) => {
        cleanupTempCred(tempCredPath);
        if (this.cloudflaredProc === proc) {
          this.cloudflaredProc = null;
          this.cloudflaredPublicUrl = null;
          this.cloudflaredMode = undefined;
          this.cloudflaredStartedAt = null;
        }
        if (!settled) {
          const tail = capturedLogs
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter(Boolean)
            .slice(-2)
            .join(' ');
          finish(null, tail || `cloudflared exited unexpectedly (code ${code ?? 'unknown'}).`);
        } else {
          this.onLog?.('warn', `Cloudflare tunnel exited (code ${code ?? 'unknown'})`);
        }
      });

      const timer = setTimeout(() => {
        finish(
          null,
          requestedMode === 'named'
            ? 'Timed out waiting for Cloudflare Named Tunnel registration (35s). Verify your Tunnel Token and network.'
            : 'Timed out waiting for Cloudflare Tunnel connection (35s). Check your proxy/network or use a Fixed Named Tunnel.'
        );
      }, 35_000);
    });

    if (!discoveredUrl) {
      killProcessTree(proc);
      cleanupTempCred(tempCredPath);
      if (this.cloudflaredProc === proc) {
        this.cloudflaredProc = null;
      }
      this.cloudflaredPublicUrl = null;
      this.cloudflaredMode = undefined;
      this.cloudflaredStartedAt = null;
      return this.getCloudflaredStatus();
    }

    this.cloudflaredPublicUrl = discoveredUrl;
    this.cloudflaredMode = requestedMode;
    this.cloudflaredStartedAt = new Date().toISOString();
    this.cloudflaredError = null;
    this.onLog?.('info', `Cloudflare ${requestedMode} tunnel active at ${discoveredUrl}`);
    return this.getCloudflaredStatus();
  }

  async stopCloudflared(): Promise<RemoteTunnelToolStatus> {
    const proc = this.cloudflaredProc;
    const credPath = this.cloudflaredTempCredPath;
    this.cloudflaredProc = null;
    this.cloudflaredTempCredPath = null;
    this.cloudflaredPublicUrl = null;
    this.cloudflaredMode = undefined;
    this.cloudflaredStartedAt = null;
    this.cloudflaredError = null;
    if (proc) {
      killProcessTree(proc);
      this.onLog?.('info', 'Stopped Cloudflare tunnel.');
    }
    if (credPath) {
      try {
        fs.rmSync(credPath, { force: true });
      } catch {
        // Ignore cleanup errors
      }
    }
    return this.getCloudflaredStatus();
  }

  async getCloudflaredStatus(): Promise<RemoteTunnelToolStatus> {
    const managedPath = this.getManagedCloudflaredPath();
    const base = await probeCloudflaredStatus(
      this.port,
      fs.existsSync(managedPath) ? managedPath : null
    );
    const activeUrl = this.cloudflaredPublicUrl;
    const running = Boolean(activeUrl && this.cloudflaredProc && !this.cloudflaredProc.killed);

    let hostname: string | null = null;
    if (activeUrl) {
      try {
        hostname = new URL(activeUrl).hostname;
      } catch {
        hostname = null;
      }
    }

    return {
      ...base,
      running,
      managed: running,
      mode: running ? this.cloudflaredMode : undefined,
      hostname,
      publicUrl: running ? activeUrl : null,
      accessUrls: running && activeUrl ? [activeUrl] : [],
      installing: this.cloudflaredInstalling,
      error: this.cloudflaredError,
      startedAt: running ? this.cloudflaredStartedAt : null,
      detail:
        running && activeUrl
          ? `${this.cloudflaredMode === 'named' ? 'Fixed' : 'Quick'} HTTPS tunnel active: ${activeUrl}`
          : this.cloudflaredInstalling
            ? 'Downloading cloudflared binary...'
            : this.cloudflaredError || base.detail
    };
  }

  async probeTailscaleServeStatus(): Promise<RemoteTunnelToolStatus> {
    const ts = await probeTailscaleStatus(this.port);
    if (!ts.installed || !ts.running) {
      this.tailscaleServeUrl = null;
      return {
        installed: ts.installed,
        running: false,
        version: ts.version,
        hostname: ts.hostname,
        addresses: ts.addresses,
        accessUrls: [],
        managed: false,
        publicUrl: null,
        error: this.tailscaleServeError,
        detail: ts.installed
          ? 'Connect Tailscale first to enable Tailscale Serve HTTPS.'
          : 'Tailscale CLI not detected on PATH.'
      };
    }

    const serveRes = await runCommandSafe('tailscale', ['serve', 'status', '--json'], 3500);
    const parsed = serveRes.ok
      ? parseTailscaleServeStatus(serveRes.stdout, this.port)
      : { running: false, httpsUrl: null };

    this.tailscaleServeUrl = parsed.running ? parsed.httpsUrl : null;
    if (!parsed.running) {
      this.tailscaleServeManaged = false;
    }

    let hostname = ts.hostname;
    if (parsed.httpsUrl) {
      try {
        hostname = new URL(parsed.httpsUrl).hostname;
      } catch {
        // Keep detected hostname
      }
    }

    return {
      installed: true,
      running: parsed.running,
      version: ts.version,
      hostname,
      addresses: ts.addresses,
      accessUrls: parsed.httpsUrl ? [parsed.httpsUrl] : [],
      managed: this.tailscaleServeManaged,
      publicUrl: parsed.httpsUrl,
      error: this.tailscaleServeError,
      startedAt: parsed.running ? this.tailscaleServeStartedAt : null,
      detail:
        parsed.running && parsed.httpsUrl
          ? `Tailscale Serve HTTPS active: ${parsed.httpsUrl}`
          : this.tailscaleServeError ||
            `Ready — click Start to expose 127.0.0.1:${this.port} over Tailscale HTTPS.`
    };
  }

  async startTailscaleServe(httpsPort = 443): Promise<RemoteTunnelToolStatus> {
    this.tailscaleServeError = null;
    const boundedPort =
      Number.isInteger(httpsPort) && httpsPort >= 1 && httpsPort <= 65535 ? httpsPort : 443;
    this.tailscaleServePort = boundedPort;

    const args =
      boundedPort === 443
        ? ['serve', '--bg', `http://127.0.0.1:${this.port}`]
        : ['serve', '--bg', `--https=${boundedPort}`, `http://127.0.0.1:${this.port}`];

    this.onLog?.('info', `Enabling Tailscale Serve: tailscale ${args.join(' ')}`);
    const res = await runCommandSafe('tailscale', args, 10_000);
    if (!res.ok) {
      const combined = `${res.stderr}\n${res.stdout}`.trim();
      const enableUrl = combined.match(TAILSCALE_ENABLE_SERVE_URL_REGEX)?.[0];
      this.tailscaleServeError = enableUrl
        ? `Tailscale Serve is not enabled on your tailnet yet. Open ${enableUrl} to enable it, then retry.`
        : combined || 'Failed to start Tailscale Serve.';
      this.onLog?.('warn', `Tailscale Serve failed: ${this.tailscaleServeError}`);
      return this.probeTailscaleServeStatus();
    }

    this.tailscaleServeManaged = true;
    this.tailscaleServeStartedAt = new Date().toISOString();
    const status = await this.probeTailscaleServeStatus();
    if (status.publicUrl) {
      this.onLog?.('info', `Tailscale Serve HTTPS active at ${status.publicUrl}`);
    }
    return status;
  }

  async stopTailscaleServe(httpsPort?: number): Promise<RemoteTunnelToolStatus> {
    this.tailscaleServeError = null;
    const targetPort = httpsPort ?? this.tailscaleServePort;
    const res = await runCommandSafe('tailscale', ['serve', `--https=${targetPort}`, 'off'], 6000);
    if (!res.ok) {
      await runCommandSafe('tailscale', ['serve', 'reset'], 6000);
    }
    this.tailscaleServeUrl = null;
    this.tailscaleServeManaged = false;
    this.tailscaleServeStartedAt = null;
    this.onLog?.('info', 'Disabled Tailscale Serve HTTPS.');
    return this.probeTailscaleServeStatus();
  }

  async inspectOverview(
    relay?: RelaySettings,
    extra?: { boundHost?: string; allowLanAccess?: boolean }
  ): Promise<RemoteAccessOverview> {
    const [tailscale, tailscaleServe, cloudflared] = await Promise.all([
      probeTailscaleStatus(this.port),
      this.probeTailscaleServeStatus(),
      this.getCloudflaredStatus()
    ]);

    return {
      tailscale,
      tailscaleServe,
      cloudflared,
      boundHost: extra?.boundHost,
      allowLanAccess: extra?.allowLanAccess,
      relay: evaluateRelayStatus(relay)
    };
  }

  dispose(): void {
    if (this.cloudflaredProc) {
      killProcessTree(this.cloudflaredProc);
      this.cloudflaredProc = null;
      this.cloudflaredPublicUrl = null;
    }
    if (this.cloudflaredTempCredPath) {
      try {
        fs.rmSync(this.cloudflaredTempCredPath, { force: true });
      } catch {
        // Ignore cleanup errors
      }
      this.cloudflaredTempCredPath = null;
    }
  }
}
