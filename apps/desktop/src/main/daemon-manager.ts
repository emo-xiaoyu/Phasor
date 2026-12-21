import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

export interface DaemonInfo {
  pid: number;
  host: string;
  port: number;
  url: string;
}

const DEFAULT_PORT = Number(process.env.PHASOR_PORT ?? 4318);
const DEFAULT_HOST = process.env.PHASOR_HOST ?? '127.0.0.1';
const DATA_DIR = process.env.PHASOR_DATA_DIR ?? path.join(os.homedir(), '.phasor');

interface HealthInfo {
  ok?: boolean;
  service?: string;
  version?: string | null;
  bundleMtimeMs?: number | null;
  activeRunsCount?: number;
}

async function probeHealth(url: string): Promise<HealthInfo | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1200);
    const res = await fetch(`${url}/api/health`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = (await res.json()) as HealthInfo;
    if (data.ok === true && data.service === 'phasor-daemon') {
      return data;
    }
    return null;
  } catch {
    return null;
  }
}

async function shutdownStaleDaemonIfIdle(
  url: string,
  health: HealthInfo,
  daemonEntry: string,
  expectedVersion?: string
): Promise<boolean> {
  if ((health.activeRunsCount ?? 0) > 0) return false;
  const cleanExpectedVersion = expectedVersion?.trim().replace(/^v/i, '');
  const cleanRunningVersion = health.version?.trim().replace(/^v/i, '');
  const versionMismatch = Boolean(
    cleanExpectedVersion && cleanRunningVersion !== cleanExpectedVersion
  );

  let localMtimeMs: number | null = null;
  try {
    localMtimeMs = fs.statSync(daemonEntry).mtimeMs;
  } catch {
    localMtimeMs = null;
  }
  const mtimeMismatch = localMtimeMs !== null && health.bundleMtimeMs !== localMtimeMs;
  if (!versionMismatch && !mtimeMismatch) {
    return false;
  }
  try {
    await fetch(`${url}/api/daemon/shutdown`, {
      method: 'POST',
      signal: AbortSignal.timeout(1000)
    });
  } catch {
    // Ignore shutdown socket close
  }
  const deadline = Date.now() + 4000;
  while (Date.now() < deadline) {
    if (!(await probeHealth(url))) {
      return true;
    }
    await new Promise((r) => setTimeout(r, 120));
  }
  // Once /api/daemon/shutdown was requested, never reuse the dying daemon
  return true;
}

function readLockFile(): DaemonInfo | null {
  const lockPath = path.join(DATA_DIR, 'daemon.json');
  if (!fs.existsSync(lockPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(lockPath, 'utf8')) as DaemonInfo;
  } catch {
    return null;
  }
}

function resolveDaemonEntry(): string {
  const candidates = [
    process.env.PHASOR_DAEMON_ENTRY,
    path.resolve(__dirname, '../../../daemon/dist/index.js'),
    path.resolve(process.resourcesPath ?? '', 'daemon/index.js')
  ].filter(Boolean) as string[];

  for (const entry of candidates) {
    if (fs.existsSync(entry)) return entry;
  }
  throw new Error(`Daemon bundle not found. Searched: ${candidates.join(', ')}`);
}

function resolveWebDist(): string | undefined {
  const candidates = [
    process.env.PHASOR_WEB_DIST,
    path.resolve(__dirname, '../../../web/dist'),
    path.resolve(process.resourcesPath ?? '', 'web-dist')
  ].filter(Boolean) as string[];

  return candidates.find((dir) => fs.existsSync(path.join(dir, 'index.html')));
}

function isPortFree(host: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.once('listening', () => {
      server.close(() => resolve(true));
    });
    server.listen(port, host);
  });
}

async function selectAvailablePort(host: string, preferred: number): Promise<number> {
  if (process.env.PHASOR_PORT) {
    return preferred;
  }
  const candidates = [preferred, ...Array.from({ length: 16 }, (_, idx) => 4310 + idx)];
  const tried = new Set<number>();
  for (const port of candidates) {
    if (tried.has(port)) continue;
    tried.add(port);
    if (await isPortFree(host, port)) {
      return port;
    }
  }
  return preferred;
}

export async function ensureDaemonRunning(options?: {
  masterKeyHex?: string;
  appVersion?: string;
}): Promise<string> {
  const daemonEntry = resolveDaemonEntry();
  const appVersion = options?.appVersion?.trim();
  const existing = readLockFile();
  if (existing?.url) {
    const health = await probeHealth(existing.url);
    if (health) {
      const restarted = await shutdownStaleDaemonIfIdle(
        existing.url,
        health,
        daemonEntry,
        appVersion
      );
      if (!restarted) {
        return existing.url;
      }
    }
  }

  const fallbackUrl = `http://${DEFAULT_HOST}:${DEFAULT_PORT}`;
  const fallbackHealth = await probeHealth(fallbackUrl);
  if (fallbackHealth) {
    const restarted = await shutdownStaleDaemonIfIdle(
      fallbackUrl,
      fallbackHealth,
      daemonEntry,
      appVersion
    );
    if (!restarted) {
      return fallbackUrl;
    }
  }

  const selectedPort = await selectAvailablePort(DEFAULT_HOST, DEFAULT_PORT);
  const targetUrl = `http://${DEFAULT_HOST}:${selectedPort}`;
  const webDist = resolveWebDist();

  // Launch standalone background Node daemon using Electron's bundled Node runtime
  // Only forward PHASOR_HOST when explicitly overridden in the parent environment;
  // otherwise let the daemon bind 0.0.0.0 or 127.0.0.1 based on persisted LAN settings.
  const childEnv: NodeJS.ProcessEnv = {
    ...process.env,
    ELECTRON_RUN_AS_NODE: '1',
    PHASOR_PORT: String(selectedPort),
    PHASOR_DATA_DIR: DATA_DIR,
    ...(appVersion ? { PHASOR_APP_VERSION: appVersion } : {}),
    ...(options?.masterKeyHex ? { PHASOR_MASTER_KEY_HEX: options.masterKeyHex } : {}),
    ...(webDist ? { PHASOR_WEB_DIST: webDist } : {})
  };
  if (process.env.PHASOR_HOST?.trim()) {
    childEnv.PHASOR_HOST = process.env.PHASOR_HOST.trim();
  } else {
    delete childEnv.PHASOR_HOST;
  }

  const child = spawn(process.execPath, [daemonEntry], {
    detached: true,
    windowsHide: true,
    stdio: 'ignore',
    env: childEnv
  });
  child.unref();

  for (let i = 0; i < 160; i += 1) {
    if (await probeHealth(targetUrl)) {
      return targetUrl;
    }
    await new Promise((r) => setTimeout(r, 250));
  }

  throw new Error(`Timed out waiting for Phasor daemon at ${targetUrl}`);
}
