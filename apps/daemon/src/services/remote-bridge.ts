import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  RuntimeTarget,
  RuntimeTargetConnectionState,
  RuntimeTargetEntry,
  SshHostProfile,
  WslDistroInfo
} from '@phasor/protocol';

export interface LocalDaemonDescriptor {
  host: string;
  port: number;
  url: string;
  pid: number;
}

export interface RemoteHealthInfo {
  ok: boolean;
  service: string;
  pid: number | null;
  platform: string | null;
  hostname: string | null;
  latencyMs: number;
}

interface ManagedConnection {
  target: RuntimeTarget;
  state: RuntimeTargetConnectionState;
  tunnelProcess?: ChildProcess;
  cleanup?: () => void;
}

export interface LoopbackTcpForwarderHandle {
  port: number;
  close: () => void;
}

export interface TcpBridgeStream {
  stdin: NodeJS.WritableStream | null;
  stdout: NodeJS.ReadableStream | null;
  kill: () => void;
  onExit: (cb: () => void) => void;
}

export function buildWslTcpBridgeArgs(distro: string, remotePort: number): string[] {
  const port = Math.floor(remotePort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid WSL remote port: ${remotePort}`);
  }
  const script = `const net=require('net');const s=net.connect(${port},'127.0.0.1');process.stdin.pipe(s);s.pipe(process.stdout);s.on('error',()=>process.exit(1));s.on('close',()=>process.exit(0));process.stdin.on('end',()=>s.end());`;
  return ['-d', distro, '--', 'node', '-e', script];
}

export async function startLoopbackTcpForwarder(opts: {
  localPort: number;
  createUpstream: () => TcpBridgeStream;
}): Promise<LoopbackTcpForwarderHandle> {
  const activeSockets = new Set<net.Socket>();
  const activeBridges = new Set<TcpBridgeStream>();

  const server = net.createServer((socket) => {
    activeSockets.add(socket);
    const bridge = opts.createUpstream();
    activeBridges.add(bridge);

    let cleaned = false;
    const teardown = () => {
      if (cleaned) return;
      cleaned = true;
      activeSockets.delete(socket);
      activeBridges.delete(bridge);
      try {
        bridge.kill();
      } catch {
        // Ignore cleanup error
      }
      if (!socket.destroyed) {
        socket.destroy();
      }
    };

    if (!bridge.stdin || !bridge.stdout) {
      teardown();
      return;
    }

    socket.pipe(bridge.stdin);
    bridge.stdout.pipe(socket);
    socket.on('close', teardown);
    socket.on('error', teardown);
    bridge.stdin.on('error', teardown);
    bridge.stdout.on('error', teardown);
    bridge.onExit(teardown);
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(opts.localPort, '127.0.0.1', () => {
      server.off('error', reject);
      resolve();
    });
  });

  const addr = server.address();
  const boundPort = typeof addr === 'object' && addr ? addr.port : opts.localPort;

  const close = () => {
    for (const bridge of [...activeBridges]) {
      try {
        bridge.kill();
      } catch {
        // Ignore
      }
    }
    activeBridges.clear();
    for (const sock of [...activeSockets]) {
      try {
        sock.destroy();
      } catch {
        // Ignore
      }
    }
    activeSockets.clear();
    try {
      server.close();
    } catch {
      // Ignore
    }
  };

  return { port: boundPort, close };
}

export function buildWslTargetId(distro: string): string {
  return `wsl:${distro}`;
}

export function buildSshTargetId(hostId: string): string {
  return `ssh:${hostId}`;
}

export function windowsPathToWslPath(winPath: string): string | null {
  const normalized = winPath.trim().replace(/\\/g, '/');
  const match = normalized.match(/^([a-zA-Z]):\/(.*)$/);
  if (!match) return null;
  const drive = match[1].toLowerCase();
  const rest = match[2].replace(/^\/+/, '');
  return `/mnt/${drive}/${rest}`;
}

export function shellQuotePosix(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

export function assertSafeSshTarget(opts: {
  host: string;
  user: string;
  identityFile?: string;
}): void {
  const user = opts.user.trim();
  const host = opts.host.trim();
  const id = opts.identityFile?.trim() ?? '';
  if (!/^[a-zA-Z0-9._-]+$/.test(user) || user.startsWith('-')) {
    throw new Error(`Invalid SSH user: "${opts.user}"`);
  }
  if (!/^[a-zA-Z0-9._:[\]-]+$/.test(host) || host.startsWith('-')) {
    throw new Error(`Invalid SSH host: "${opts.host}"`);
  }
  if (id?.startsWith('-')) {
    throw new Error('Invalid SSH identityFile starting with "-"');
  }
}

export function buildSshBaseArgs(profile: {
  host: string;
  port?: number;
  user: string;
  identityFile?: string;
}): string[] {
  assertSafeSshTarget(profile);
  const args = [
    '-o',
    'BatchMode=yes',
    '-o',
    'StrictHostKeyChecking=accept-new',
    '-o',
    'ConnectTimeout=6',
    '-o',
    'ServerAliveInterval=15',
    '-o',
    'ServerAliveCountMax=3',
    '-p',
    String(profile.port ?? 22)
  ];
  if (profile.identityFile?.trim()) {
    args.push('-i', profile.identityFile.trim());
  }
  return args;
}

export function buildSshTunnelArgs(opts: {
  host: string;
  port?: number;
  user: string;
  identityFile?: string;
  localPort: number;
  remotePort: number;
}): string[] {
  assertSafeSshTarget(opts);
  return [
    '-N',
    '-T',
    '-o',
    'ExitOnForwardFailure=yes',
    ...buildSshBaseArgs(opts),
    '-L',
    `127.0.0.1:${opts.localPort}:127.0.0.1:${opts.remotePort}`,
    '--',
    `${opts.user.trim()}@${opts.host.trim()}`
  ];
}

function isLoopbackPortFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.once('listening', () => {
      server.close(() => resolve(true));
    });
    server.listen(port, '127.0.0.1');
  });
}

export async function allocateLocalLoopbackPort(
  startPort = 4330,
  reserved: Set<number> = new Set()
): Promise<number> {
  for (let port = startPort; port < startPort + 120; port += 1) {
    if (reserved.has(port)) continue;
    if (await isLoopbackPortFree(port)) {
      return port;
    }
  }
  throw new Error(`No free loopback port available in range ${startPort}-${startPort + 119}`);
}

export async function probeDaemonHealth(
  url: string,
  timeoutMs = 1800
): Promise<RemoteHealthInfo | null> {
  const started = Date.now();
  try {
    const res = await fetch(`${url}/api/health`, {
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      ok?: boolean;
      service?: string;
      pid?: number;
      platform?: string;
      hostname?: string;
    };
    if (data.ok !== true || data.service !== 'phasor-daemon') {
      return null;
    }
    return {
      ok: true,
      service: data.service,
      pid: typeof data.pid === 'number' ? data.pid : null,
      platform: typeof data.platform === 'string' ? data.platform : null,
      hostname: typeof data.hostname === 'string' ? data.hostname : null,
      latencyMs: Date.now() - started
    };
  } catch {
    return null;
  }
}

function runCommand(
  cmd: string,
  args: string[],
  timeoutMs = 10_000
): Promise<{ code: number | null; stdout: string; stderr: string; timedOut: boolean }> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    let timedOut = false;

    const finish = (code: number | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, stdout: stdout.trim(), stderr: stderr.trim(), timedOut });
    };

    const timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill('SIGTERM');
      } catch {
        // Ignore kill error
      }
      finish(null);
    }, timeoutMs);

    child.stdout?.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', (err) => {
      stderr += err.message;
      finish(-1);
    });
    child.on('close', (code) => finish(code));
  });
}

function resolveBundledDaemonPath(): string | null {
  const currentDir =
    typeof __dirname === 'string'
      ? __dirname
      : import.meta.url
        ? path.dirname(fileURLToPath(import.meta.url))
        : process.cwd();

  const candidates = [
    process.env.PHASOR_DAEMON_BUNDLE,
    path.resolve(currentDir, '../../dist/bundle/index.js'),
    path.resolve(currentDir, '../bundle/index.js'),
    path.resolve(process.cwd(), 'apps/daemon/dist/bundle/index.js'),
    path.resolve(currentDir, '../../dist/index.js'),
    path.resolve(process.cwd(), 'apps/daemon/dist/index.js')
  ].filter(Boolean) as string[];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

export class RemoteBridgeManager {
  private readonly connections = new Map<string, ManagedConnection>();
  private readonly inflightConnects = new Map<string, Promise<RuntimeTargetConnectionState>>();
  private readonly localInfo: LocalDaemonDescriptor;
  private readonly onLog?: (level: 'info' | 'warn' | 'error', msg: string) => void;

  constructor(
    localInfo: LocalDaemonDescriptor,
    onLog?: (level: 'info' | 'warn' | 'error', msg: string) => void
  ) {
    this.localInfo = localInfo;
    this.onLog = onLog;
  }

  private log(level: 'info' | 'warn' | 'error', msg: string): void {
    this.onLog?.(level, msg);
  }

  getLocalTargetEntry(): RuntimeTargetEntry {
    const target: RuntimeTarget = {
      id: 'local',
      kind: 'local',
      label: `Local (${os.hostname()})`,
      remotePort: this.localInfo.port,
      remoteDaemonCommand: '',
      autoBootstrap: false
    };
    const state: RuntimeTargetConnectionState = {
      targetId: 'local',
      kind: 'local',
      label: target.label,
      status: 'connected',
      localUrl: this.localInfo.url,
      remoteUrl: this.localInfo.url,
      localPort: this.localInfo.port,
      remotePort: this.localInfo.port,
      platform: process.platform,
      hostname: os.hostname(),
      pid: this.localInfo.pid,
      latencyMs: 0,
      error: null,
      connectedAt: null
    };
    return { target, state };
  }

  buildAvailableTargets(
    wslDistros: WslDistroInfo[],
    sshHosts: SshHostProfile[]
  ): RuntimeTargetEntry[] {
    const entries: RuntimeTargetEntry[] = [this.getLocalTargetEntry()];

    for (let i = 0; i < wslDistros.length; i += 1) {
      const distro = wslDistros[i];
      const id = buildWslTargetId(distro.name);
      const existing = this.connections.get(id);
      const target: RuntimeTarget = existing?.target ?? {
        id,
        kind: 'wsl',
        label: `WSL · ${distro.name}`,
        wslDistro: distro.name,
        remotePort: 4330 + i,
        remoteDaemonCommand: '',
        autoBootstrap: true
      };
      const state: RuntimeTargetConnectionState = existing?.state ?? {
        targetId: id,
        kind: 'wsl',
        label: target.label,
        status: 'disconnected',
        localUrl: null,
        remoteUrl: null,
        localPort: null,
        remotePort: target.remotePort,
        platform: 'linux',
        hostname: distro.name,
        pid: null,
        latencyMs: null,
        error: null,
        connectedAt: null
      };
      entries.push({ target, state });
    }

    for (const host of sshHosts) {
      if (!host.enabled) continue;
      const id = buildSshTargetId(host.id);
      const existing = this.connections.get(id);
      const target: RuntimeTarget = {
        id,
        kind: 'ssh',
        label: `SSH · ${host.name}`,
        sshHostId: host.id,
        host: host.host,
        port: host.port,
        user: host.user,
        identityFile: host.identityFile,
        remoteWorkspacePath: host.remoteWorkspacePath,
        remotePort: host.remoteDaemonPort ?? 4318,
        remoteDaemonCommand: host.remoteDaemonCommand ?? '',
        autoBootstrap: host.autoBootstrap ?? true
      };
      const state: RuntimeTargetConnectionState = existing?.state ?? {
        targetId: id,
        kind: 'ssh',
        label: target.label,
        status: 'disconnected',
        localUrl: null,
        remoteUrl: `http://127.0.0.1:${target.remotePort}`,
        localPort: null,
        remotePort: target.remotePort,
        platform: 'linux',
        hostname: host.host,
        pid: null,
        latencyMs: null,
        error: null,
        connectedAt: null
      };
      entries.push({ target, state });
    }

    return entries;
  }

  getConnectionState(targetId: string): RuntimeTargetConnectionState | null {
    if (targetId === 'local') {
      return this.getLocalTargetEntry().state;
    }
    return this.connections.get(targetId)?.state ?? null;
  }

  async connectTarget(target: RuntimeTarget): Promise<RuntimeTargetConnectionState> {
    if (target.kind === 'local') {
      return this.getLocalTargetEntry().state;
    }

    const inflight = this.inflightConnects.get(target.id);
    if (inflight) {
      return inflight;
    }

    const work = this.connectTargetInternal(target).finally(() => {
      if (this.inflightConnects.get(target.id) === work) {
        this.inflightConnects.delete(target.id);
      }
    });
    this.inflightConnects.set(target.id, work);
    return work;
  }

  private async connectTargetInternal(
    target: RuntimeTarget
  ): Promise<RuntimeTargetConnectionState> {
    const existing = this.connections.get(target.id);
    if (existing?.state.status === 'connected' && existing.state.localUrl) {
      const health = await probeDaemonHealth(existing.state.localUrl, 1500);
      if (health) {
        existing.state = {
          ...existing.state,
          latencyMs: health.latencyMs,
          pid: health.pid,
          platform: health.platform ?? existing.state.platform,
          hostname: health.hostname ?? existing.state.hostname,
          error: null
        };
        return existing.state;
      }
      await this.disconnectTarget(target.id);
    }

    const connectingState: RuntimeTargetConnectionState = {
      targetId: target.id,
      kind: target.kind,
      label: target.label,
      status: 'connecting',
      localUrl: null,
      remoteUrl: `http://127.0.0.1:${target.remotePort}`,
      localPort: null,
      remotePort: target.remotePort,
      platform: 'linux',
      hostname: target.wslDistro ?? target.host ?? null,
      pid: null,
      latencyMs: null,
      error: null,
      connectedAt: null
    };
    this.connections.set(target.id, { target, state: connectingState });

    try {
      if (target.kind === 'wsl') {
        return await this.connectWslTarget(target);
      }
      return await this.connectSshTarget(target);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.log('error', `Failed to connect target ${target.id}: ${message}`);
      const errorState: RuntimeTargetConnectionState = {
        ...connectingState,
        status: 'error',
        error: message
      };
      this.connections.set(target.id, { target, state: errorState });
      return errorState;
    }
  }

  private async connectWslTarget(target: RuntimeTarget): Promise<RuntimeTargetConnectionState> {
    if (process.platform !== 'win32') {
      throw new Error('WSL runtime targets are only supported on Windows hosts');
    }
    const distro = target.wslDistro?.trim();
    if (!distro) {
      throw new Error('Missing WSL distro name');
    }

    const reserved = new Set<number>([this.localInfo.port]);
    for (const conn of this.connections.values()) {
      if (conn.state.localPort) reserved.add(conn.state.localPort);
    }
    const targetPort =
      target.remotePort && !reserved.has(target.remotePort)
        ? target.remotePort
        : await allocateLocalLoopbackPort(4330, reserved);

    // 1. Check if a Linux Phasor daemon is already reachable on localhost:<targetPort>
    const localhostUrl = `http://127.0.0.1:${targetPort}`;
    const existingHealth = await probeDaemonHealth(localhostUrl, 1000);
    if (existingHealth && existingHealth.platform === 'linux') {
      const state: RuntimeTargetConnectionState = {
        targetId: target.id,
        kind: 'wsl',
        label: target.label,
        status: 'connected',
        localUrl: localhostUrl,
        remoteUrl: localhostUrl,
        localPort: targetPort,
        remotePort: targetPort,
        platform: existingHealth.platform,
        hostname: existingHealth.hostname ?? distro,
        pid: existingHealth.pid,
        latencyMs: existingHealth.latencyMs,
        error: null,
        connectedAt: new Date().toISOString()
      };
      this.connections.set(target.id, { target, state });
      this.log('info', `Reused existing WSL daemon in ${distro} at ${localhostUrl}`);
      return state;
    }

    // 2. Auto-bootstrap daemon inside WSL if requested
    if (target.autoBootstrap) {
      const nodeCheck = await runCommand(
        'wsl.exe',
        ['-d', distro, '--', 'sh', '-lc', 'command -v node'],
        6000
      );
      if (nodeCheck.code !== 0 || !nodeCheck.stdout) {
        throw new Error(
          `Node.js was not found inside WSL distro "${distro}". Please install Node.js >= 20 in WSL.`
        );
      }

      let launchCmd = target.remoteDaemonCommand?.trim() ?? '';
      if (!launchCmd) {
        const localBundle = resolveBundledDaemonPath();
        const wslBundlePath = localBundle ? windowsPathToWslPath(localBundle) : null;
        if (!wslBundlePath) {
          throw new Error('Could not resolve local daemon bundle path for WSL bridge');
        }
        launchCmd = `node ${shellQuotePosix(wslBundlePath)}`;
      }

      const logFile = `/tmp/phasor-daemon-${targetPort}.log`;
      const allowedOriginsEnv = shellQuotePosix(
        `http://127.0.0.1:${this.localInfo.port},http://localhost:${this.localInfo.port}`
      );
      const bootstrapScript = `nohup env PHASOR_HOST=127.0.0.1 PHASOR_PORT=${targetPort} PHASOR_ALLOWED_ORIGINS=${allowedOriginsEnv} PHASOR_DATA_DIR="$HOME/.phasor" ${launchCmd} >${logFile} 2>&1 </dev/null &`;
      const bootRes = await runCommand(
        'wsl.exe',
        ['-d', distro, '--', 'sh', '-lc', bootstrapScript],
        8000
      );
      if (bootRes.code !== 0) {
        throw new Error(
          `Failed to start daemon in WSL "${distro}": ${bootRes.stderr || 'unknown error'}`
        );
      }
      this.log('info', `Bootstrapped Phasor daemon inside WSL "${distro}" on port ${targetPort}`);
    }

    // 3. Probe WSL2 localhost forwarding first; if unavailable, bridge via local 127.0.0.1 TCP forwarder
    // into WSL loopback so traffic always stays direct loopback (never hitting LAN 403).
    let wslForwarder: LoopbackTcpForwarderHandle | null = null;
    let forwarderUrl: string | null = null;
    let probeAttempts = 0;
    const deadline = Date.now() + 12_000;
    try {
      while (Date.now() < deadline) {
        probeAttempts += 1;
        const health = await probeDaemonHealth(localhostUrl, 1200);
        if (health && health.platform === 'linux') {
          wslForwarder?.close();
          wslForwarder = null;
          const state: RuntimeTargetConnectionState = {
            targetId: target.id,
            kind: 'wsl',
            label: target.label,
            status: 'connected',
            localUrl: localhostUrl,
            remoteUrl: localhostUrl,
            localPort: targetPort,
            remotePort: targetPort,
            platform: health.platform,
            hostname: health.hostname ?? distro,
            pid: health.pid,
            latencyMs: health.latencyMs,
            error: null,
            connectedAt: new Date().toISOString()
          };
          this.connections.set(target.id, { target, state });
          return state;
        }

        if (!wslForwarder && probeAttempts >= 2) {
          try {
            const forwardReserved = new Set<number>([...reserved, targetPort]);
            const forwardPort = await allocateLocalLoopbackPort(4340, forwardReserved);
            const bridgeArgs = buildWslTcpBridgeArgs(distro, targetPort);
            wslForwarder = await startLoopbackTcpForwarder({
              localPort: forwardPort,
              createUpstream: () => {
                const child = spawn('wsl.exe', bridgeArgs, {
                  stdio: ['pipe', 'pipe', 'ignore'],
                  windowsHide: true
                });
                return {
                  stdin: child.stdin,
                  stdout: child.stdout,
                  kill: () => {
                    try {
                      child.kill('SIGTERM');
                    } catch {
                      // Ignore
                    }
                  },
                  onExit: (cb) => {
                    child.once('exit', cb);
                    child.once('error', cb);
                  }
                };
              }
            });
            forwarderUrl = `http://127.0.0.1:${wslForwarder.port}`;
          } catch (err) {
            this.log(
              'warn',
              `Failed to start WSL loopback forwarder for "${distro}": ${err instanceof Error ? err.message : String(err)}`
            );
          }
        }

        if (wslForwarder && forwarderUrl) {
          const bridgedHealth = await probeDaemonHealth(forwarderUrl, 1500);
          if (bridgedHealth) {
            const activeForwarder = wslForwarder;
            wslForwarder = null;
            const state: RuntimeTargetConnectionState = {
              targetId: target.id,
              kind: 'wsl',
              label: target.label,
              status: 'connected',
              localUrl: forwarderUrl,
              remoteUrl: localhostUrl,
              localPort: activeForwarder.port,
              remotePort: targetPort,
              platform: bridgedHealth.platform ?? 'linux',
              hostname: bridgedHealth.hostname ?? distro,
              pid: bridgedHealth.pid,
              latencyMs: bridgedHealth.latencyMs,
              error: null,
              connectedAt: new Date().toISOString()
            };
            this.connections.set(target.id, {
              target,
              state,
              cleanup: activeForwarder.close
            });
            this.log(
              'info',
              `Connected WSL daemon in "${distro}" via loopback forwarder ${forwarderUrl} -> 127.0.0.1:${targetPort}`
            );
            return state;
          }
        }

        await new Promise((r) => setTimeout(r, 400));
      }
    } finally {
      wslForwarder?.close();
    }

    const tailRes = await runCommand(
      'wsl.exe',
      [
        '-d',
        distro,
        '--',
        'sh',
        '-lc',
        `tail -n 8 /tmp/phasor-daemon-${targetPort}.log 2>/dev/null || true`
      ],
      3000
    );
    const detail = tailRes.stdout ? ` (${tailRes.stdout.slice(0, 200)})` : '';
    throw new Error(
      `Timed out waiting for Phasor daemon in WSL "${distro}" on port ${targetPort}${detail}`
    );
  }

  private async connectSshTarget(target: RuntimeTarget): Promise<RuntimeTargetConnectionState> {
    if (!target.host || !target.user) {
      throw new Error('SSH target requires host and user');
    }
    const sshOpts = {
      host: target.host,
      port: target.port ?? 22,
      user: target.user,
      identityFile: target.identityFile
    };
    const remotePort = target.remotePort ?? 4318;
    const baseArgs = buildSshBaseArgs(sshOpts);
    const remoteDest = `${sshOpts.user}@${sshOpts.host}`;

    // 1. Optional remote bootstrap over SSH
    if (target.autoBootstrap) {
      const checkScript = `node -e "fetch('http://127.0.0.1:${remotePort}/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" 2>/dev/null || curl -sf http://127.0.0.1:${remotePort}/api/health >/dev/null 2>&1`;
      const probeRes = await runCommand('ssh', [...baseArgs, '--', remoteDest, checkScript], 8000);

      if (probeRes.code !== 0) {
        let launchCmd = target.remoteDaemonCommand?.trim() ?? '';
        if (!launchCmd) {
          const remoteBundle = '$HOME/.phasor/daemon/index.js';
          const existsRes = await runCommand(
            'ssh',
            [...baseArgs, '--', remoteDest, `test -f ${remoteBundle}`],
            6000
          );
          if (existsRes.code !== 0) {
            const localBundle = resolveBundledDaemonPath();
            if (localBundle?.includes('bundle')) {
              await runCommand(
                'ssh',
                [...baseArgs, '--', remoteDest, 'mkdir -p "$HOME/.phasor/daemon"'],
                6000
              );
              const scpArgs = [
                '-o',
                'BatchMode=yes',
                '-o',
                'StrictHostKeyChecking=accept-new',
                '-P',
                String(sshOpts.port),
                ...(sshOpts.identityFile?.trim() ? ['-i', sshOpts.identityFile.trim()] : []),
                '--',
                localBundle,
                `${remoteDest}:.phasor/daemon/index.js`
              ];
              const scpRes = await runCommand('scp', scpArgs, 20_000);
              if (scpRes.code !== 0) {
                throw new Error(
                  `Failed to upload daemon bundle via scp: ${scpRes.stderr || 'unknown error'}`
                );
              }
              this.log(
                'info',
                `Uploaded Phasor daemon bundle to ${remoteDest}:~/.phasor/daemon/index.js`
              );
            } else {
              throw new Error(
                'Remote daemon is not running and no local bundle was found. Set "Remote Daemon Command" or run `pnpm --filter @phasor/desktop bundle:daemon` first.'
              );
            }
          }
          launchCmd = `node ${remoteBundle}`;
        }

        const logFile = `/tmp/phasor-daemon-${remotePort}.log`;
        const bootScript = `nohup env PHASOR_HOST=127.0.0.1 PHASOR_PORT=${remotePort} PHASOR_DATA_DIR="$HOME/.phasor" ${launchCmd} >${logFile} 2>&1 </dev/null &`;
        const bootRes = await runCommand('ssh', [...baseArgs, '--', remoteDest, bootScript], 8000);
        if (bootRes.code !== 0) {
          throw new Error(
            `Failed to bootstrap remote daemon on ${remoteDest}: ${bootRes.stderr || 'unknown error'}`
          );
        }
        this.log('info', `Bootstrapped remote daemon on ${remoteDest}:${remotePort}`);
      }
    }

    // 2. Allocate free local port & establish persistent SSH port forward
    const reserved = new Set<number>([this.localInfo.port]);
    for (const conn of this.connections.values()) {
      if (conn.state.localPort) reserved.add(conn.state.localPort);
    }
    const localPort = await allocateLocalLoopbackPort(4340, reserved);
    const localUrl = `http://127.0.0.1:${localPort}`;
    const tunnelArgs = buildSshTunnelArgs({
      ...sshOpts,
      localPort,
      remotePort
    });

    const tunnelProcess = spawn('ssh', tunnelArgs, {
      stdio: ['ignore', 'ignore', 'pipe'],
      windowsHide: true
    });

    let tunnelStderr = '';
    let tunnelExited = false;
    tunnelProcess.on('error', (err) => {
      tunnelExited = true;
      tunnelStderr += err.message;
      const cur = this.connections.get(target.id);
      if (cur && cur.tunnelProcess === tunnelProcess) {
        cur.tunnelProcess = undefined;
        cur.state = {
          ...cur.state,
          status: 'error',
          localUrl: null,
          localPort: null,
          error: `SSH tunnel spawn error: ${err.message}`
        };
      }
      this.log('warn', `SSH tunnel spawn error for ${target.id}: ${err.message}`);
    });
    tunnelProcess.stderr?.on('data', (chunk: Buffer) => {
      tunnelStderr += chunk.toString('utf8');
    });
    tunnelProcess.on('exit', (code) => {
      tunnelExited = true;
      const cur = this.connections.get(target.id);
      if (cur && cur.tunnelProcess === tunnelProcess) {
        cur.tunnelProcess = undefined;
        if (cur.state.status === 'connected') {
          cur.state = {
            ...cur.state,
            status: 'disconnected',
            localUrl: null,
            localPort: null,
            error: code ? `SSH tunnel closed (exit ${code})` : null
          };
          this.log('warn', `SSH tunnel for ${target.id} exited with code ${code ?? 0}`);
        }
      }
    });

    const managed: ManagedConnection = {
      target,
      tunnelProcess,
      state: {
        targetId: target.id,
        kind: 'ssh',
        label: target.label,
        status: 'connecting',
        localUrl,
        remoteUrl: `http://127.0.0.1:${remotePort}`,
        localPort,
        remotePort,
        platform: 'linux',
        hostname: sshOpts.host,
        pid: null,
        latencyMs: null,
        error: null,
        connectedAt: null
      }
    };
    this.connections.set(target.id, managed);

    // 3. Wait for remote daemon health through tunnel
    const deadline = Date.now() + 12_000;
    while (Date.now() < deadline) {
      if (tunnelExited) {
        throw new Error(
          `SSH tunnel exited prematurely: ${tunnelStderr.trim() || 'check SSH auth/host'}`
        );
      }
      const health = await probeDaemonHealth(localUrl, 1200);
      if (health) {
        managed.state = {
          ...managed.state,
          status: 'connected',
          platform: health.platform ?? 'linux',
          hostname: health.hostname ?? sshOpts.host,
          pid: health.pid,
          latencyMs: health.latencyMs,
          error: null,
          connectedAt: new Date().toISOString()
        };
        this.log(
          'info',
          `SSH tunnel connected: ${target.id} -> ${localUrl} (remote :${remotePort})`
        );
        return managed.state;
      }
      await new Promise((r) => setTimeout(r, 400));
    }

    await this.disconnectTarget(target.id);
    throw new Error(
      `Timed out waiting for remote daemon through SSH tunnel (${remoteDest}:${remotePort})${tunnelStderr.trim() ? `: ${tunnelStderr.trim().slice(0, 180)}` : ''}`
    );
  }

  async disconnectTarget(targetId: string): Promise<RuntimeTargetConnectionState | null> {
    const existing = this.connections.get(targetId);
    if (!existing) return null;
    if (existing.cleanup) {
      const cleanup = existing.cleanup;
      existing.cleanup = undefined;
      try {
        cleanup();
      } catch {
        // Ignore cleanup error
      }
    }
    if (existing.tunnelProcess) {
      const proc = existing.tunnelProcess;
      existing.tunnelProcess = undefined;
      try {
        proc.kill('SIGTERM');
      } catch {
        // Ignore kill error
      }
    }
    existing.state = {
      ...existing.state,
      status: 'disconnected',
      localUrl: null,
      localPort: null,
      latencyMs: null,
      error: null
    };
    this.log('info', `Disconnected runtime target ${targetId}`);
    return existing.state;
  }

  disposeAll(): void {
    for (const [id, conn] of this.connections) {
      if (conn.cleanup) {
        try {
          conn.cleanup();
        } catch {
          // Ignore cleanup error
        }
        conn.cleanup = undefined;
      }
      if (conn.tunnelProcess) {
        try {
          conn.tunnelProcess.kill('SIGTERM');
        } catch {
          // Ignore kill error
        }
        conn.tunnelProcess = undefined;
        this.log('info', `Closed SSH tunnel for ${id} during shutdown`);
      }
    }
    this.connections.clear();
  }
}
