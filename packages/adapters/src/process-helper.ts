import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import type { ProxySettings } from '@phasor/protocol';

let cachedSystemProxy: { value: string | null; expiresAt: number } | null = null;
let cachedNodeExe: string | null = null;
let cachedBunExe: string | null = null;
let customCommandPaths: Partial<Record<string, string | null>> = {};
let runtimeProxySettings: ProxySettings = {
  mode: 'system',
  proxyUrl: 'http://127.0.0.1:7897',
  noProxy: '127.0.0.1,localhost'
};

export function setRuntimeProxySettings(settings: ProxySettings): void {
  runtimeProxySettings = { ...settings };
}

export function setCustomCommandPaths(paths: Partial<Record<string, string | null>>): void {
  customCommandPaths = { ...paths };
}

export function clearResolvedBinaryCache(): void {
  resolvedBinaryCache.clear();
}

export function getExtraCliBinDirs(): string[] {
  const home = os.homedir();
  const raw =
    process.platform === 'win32'
      ? [
          process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'agy', 'bin') : '',
          process.env.APPDATA ? path.join(process.env.APPDATA, 'npm') : '',
          path.join(home, '.bun', 'bin'),
          path.join(home, '.codebuddy', 'bin'),
          path.join(home, '.local', 'bin'),
          path.join(home, '.phasor', 'bin'),
          process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'pnpm') : ''
        ]
      : [
          path.join(home, '.local', 'bin'),
          path.join(home, '.bun', 'bin'),
          path.join(home, '.antigravity', 'bin'),
          path.join(home, '.opencode', 'bin'),
          path.join(home, '.codebuddy', 'bin'),
          path.join(home, '.phasor', 'bin'),
          '/opt/homebrew/bin',
          '/usr/local/bin'
        ];
  const seen = new Set<string>();
  const existing: string[] = [];
  for (const dir of raw) {
    if (!dir) continue;
    const resolved = path.resolve(dir);
    const key = process.platform === 'win32' ? resolved.toLowerCase() : resolved;
    if (seen.has(key)) continue;
    try {
      if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) {
        seen.add(key);
        existing.push(resolved);
      }
    } catch {
      // Ignore inaccessible dir
    }
  }
  return existing;
}

export function getDetectedSystemProxy(): string | null {
  return getWindowsSystemProxy();
}

interface ResolvedBinaryTarget {
  command: string;
  prefixArgs: string[];
  shell: boolean;
  displayPath: string;
}

const resolvedBinaryCache = new Map<string, ResolvedBinaryTarget | null>();

function parseSemverTuple(text: string): [number, number, number] {
  const m = text.match(/(\d+)\.(\d+)\.(\d+)/);
  if (!m) return [0, 0, 0];
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function compareSemver(a: [number, number, number], b: [number, number, number]): number {
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}

export function detectShimRuntimeFromCmd(shimContent: string): 'bun' | 'node' {
  if (
    /SET\s+"_prog=(?:%dp0%\\)?bun(?:\.exe)?"/i.test(shimContent) ||
    /IF\s+EXIST\s+"%dp0%\\bun\.exe"/i.test(shimContent)
  ) {
    return 'bun';
  }
  return 'node';
}

function unwrapWindowsCandidate(candidatePath: string): ResolvedBinaryTarget {
  if (/\.(exe|com)$/i.test(candidatePath)) {
    return { command: candidatePath, prefixArgs: [], shell: false, displayPath: candidatePath };
  }
  if (/\.(cmd|bat)$/i.test(candidatePath) && fs.existsSync(candidatePath)) {
    const dir = path.dirname(candidatePath);
    const shim = fs.readFileSync(candidatePath, 'utf8');
    const shimRuntime = detectShimRuntimeFromCmd(shim);

    if (shimRuntime !== 'bun') {
      const exeMatch = shim.match(/"%dp0%\\([^"]+\.exe)"/i);
      if (exeMatch?.[1]) {
        const resolvedExe = path.resolve(dir, exeMatch[1]);
        if (fs.existsSync(resolvedExe)) {
          return { command: resolvedExe, prefixArgs: [], shell: false, displayPath: candidatePath };
        }
      }
    }

    const jsMatch =
      shim.match(/"%dp0%\\([^"]+\.(?:mjs|cjs|js))"/i) ??
      shim.match(/"%_prog%"\s+"%dp0%\\([^"]+)"/i);
    if (jsMatch?.[1]) {
      const resolvedJs = path.resolve(dir, jsMatch[1]);
      if (fs.existsSync(resolvedJs)) {
        if (shimRuntime === 'bun') {
          const localBun = path.resolve(dir, 'bun.exe');
          const bunExe = fs.existsSync(localBun) ? localBun : resolveBunExecutable();
          if (bunExe) {
            return {
              command: bunExe,
              prefixArgs: [resolvedJs],
              shell: false,
              displayPath: candidatePath
            };
          }
          return { command: candidatePath, prefixArgs: [], shell: true, displayPath: candidatePath };
        }
        return {
          command: resolveNodeExecutable(),
          prefixArgs: [resolvedJs],
          shell: false,
          displayPath: candidatePath
        };
      }
    }
  }
  return { command: candidatePath, prefixArgs: [], shell: true, displayPath: candidatePath };
}

function probeCandidateVersion(target: ResolvedBinaryTarget): [number, number, number] {
  try {
    const out = execFileSync(target.command, [...target.prefixArgs, '--version'], {
      encoding: 'utf8',
      timeout: 2000,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    return parseSemverTuple(out);
  } catch {
    return [0, 0, 0];
  }
}

function resolveBestBinary(command: string): ResolvedBinaryTarget | null {
  if (resolvedBinaryCache.has(command)) {
    return resolvedBinaryCache.get(command) ?? null;
  }

  const customPath = customCommandPaths[command];
  if (customPath && customPath.trim()) {
    const trimmedCustom = customPath.trim();
    if (fs.existsSync(trimmedCustom)) {
      const target = unwrapWindowsCandidate(trimmedCustom);
      resolvedBinaryCache.set(command, target);
      return target;
    }
  }

  const finder = process.platform === 'win32' ? 'where.exe' : 'which';
  const finderArgs = process.platform === 'win32' ? [command] : ['-a', command];
  let candidates: string[] = [];
  try {
    const out = execFileSync(finder, finderArgs, {
      encoding: 'utf8',
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore']
    });
    candidates = out.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  } catch {
    candidates = [];
  }

  for (const dir of getExtraCliBinDirs()) {
    const names =
      process.platform === 'win32'
        ? [`${command}.exe`, `${command}.com`, `${command}.cmd`, `${command}.bat`, command]
        : [command];
    for (const fileName of names) {
      const candidatePath = path.join(dir, fileName);
      try {
        if (fs.existsSync(candidatePath) && fs.statSync(candidatePath).isFile()) {
          candidates.push(candidatePath);
        }
      } catch {
        // Ignore stat errors
      }
    }
  }

  if (candidates.length === 0) {
    resolvedBinaryCache.set(command, null);
    return null;
  }

  if (process.platform !== 'win32') {
    const uniqueDirs = new Map<string, ResolvedBinaryTarget>();
    for (const c of candidates) {
      const dir = path.dirname(c);
      if (!uniqueDirs.has(dir)) {
        uniqueDirs.set(dir, { command: c, prefixArgs: [], shell: false, displayPath: c });
      }
    }
    const list = [...uniqueDirs.values()];
    if (list.length === 1) {
      resolvedBinaryCache.set(command, list[0]);
      return list[0];
    }
    let best = list[0];
    let bestVer = probeCandidateVersion(best);
    for (const item of list.slice(1)) {
      const ver = probeCandidateVersion(item);
      if (compareSemver(ver, bestVer) > 0) {
        best = item;
        bestVer = ver;
      }
    }
    resolvedBinaryCache.set(command, best);
    return best;
  }

  // Group Windows candidates by directory so foo + foo.cmd in the same dir don't duplicate
  const byDir = new Map<string, string[]>();
  for (const c of candidates) {
    const dir = path.dirname(c).toLowerCase();
    const list = byDir.get(dir) ?? [];
    list.push(c);
    byDir.set(dir, list);
  }

  const perDirTargets: ResolvedBinaryTarget[] = [];
  for (const dirCandidates of byDir.values()) {
    const picked =
      dirCandidates.find((c) => /\.(exe|com)$/i.test(c)) ??
      dirCandidates.find((c) => /\.(cmd|bat)$/i.test(c)) ??
      dirCandidates[0];
    if (picked) {
      perDirTargets.push(unwrapWindowsCandidate(picked));
    }
  }

  if (perDirTargets.length === 0) {
    resolvedBinaryCache.set(command, null);
    return null;
  }

  if (perDirTargets.length === 1) {
    resolvedBinaryCache.set(command, perDirTargets[0]);
    return perDirTargets[0];
  }

  // Compare --version across multiple installations and pick the highest semver
  let best = perDirTargets[0];
  let bestVer = probeCandidateVersion(best);
  for (const item of perDirTargets.slice(1)) {
    const ver = probeCandidateVersion(item);
    if (compareSemver(ver, bestVer) > 0) {
      best = item;
      bestVer = ver;
    }
  }
  resolvedBinaryCache.set(command, best);
  return best;
}

export function resolveCommand(command: string): string | null {
  return resolveBestBinary(command)?.displayPath ?? null;
}

function resolveNodeExecutable(): string {
  if (cachedNodeExe) return cachedNodeExe;
  if (process.platform === 'win32') {
    try {
      const out = execFileSync('where.exe', ['node'], {
        encoding: 'utf8',
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'ignore']
      });
      const found = out
        .split(/\r?\n/)
        .map((s) => s.trim())
        .find((c) => /\.(exe|com)$/i.test(c));
      if (found) {
        cachedNodeExe = found;
        return found;
      }
    } catch {
      // Fall back to process.execPath
    }
  }
  cachedNodeExe = process.execPath;
  return cachedNodeExe;
}

function resolveBunExecutable(): string | null {
  if (cachedBunExe !== null) return cachedBunExe || null;
  const homeBun = path.join(
    os.homedir(),
    '.bun',
    'bin',
    process.platform === 'win32' ? 'bun.exe' : 'bun'
  );
  if (fs.existsSync(homeBun)) {
    cachedBunExe = homeBun;
    return homeBun;
  }
  try {
    const finder = process.platform === 'win32' ? 'where.exe' : 'which';
    const out = execFileSync(finder, ['bun'], {
      encoding: 'utf8',
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore']
    });
    const found = out
      .split(/\r?\n/)
      .map((s) => s.trim())
      .find((c) => (process.platform === 'win32' ? /\.(exe|com)$/i.test(c) : Boolean(c)));
    if (found) {
      cachedBunExe = found;
      return found;
    }
  } catch {
    // Ignore lookup failures
  }
  cachedBunExe = '';
  return null;
}

/**
 * Reads the active Windows system proxy (HKCU Internet Settings) with a 30s TTL
 * so spawned CLI processes can reach external APIs behind local proxies.
 */
function getWindowsSystemProxy(): string | null {
  if (process.platform !== 'win32') return null;
  const now = Date.now();
  if (cachedSystemProxy && now < cachedSystemProxy.expiresAt) {
    return cachedSystemProxy.value;
  }

  let result: string | null = null;
  try {
    const out = execFileSync(
      'reg.exe',
      [
        'query',
        'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings',
        '/v',
        'ProxyEnable'
      ],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
    );
    if (/ProxyEnable\s+REG_DWORD\s+0x1\b/i.test(out)) {
      const serverOut = execFileSync(
        'reg.exe',
        [
          'query',
          'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings',
          '/v',
          'ProxyServer'
        ],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
      );
      const match = serverOut.match(/ProxyServer\s+REG_SZ\s+(\S+)/i);
      if (match?.[1]) {
        const raw = match[1].trim();
        // Handle per-protocol entries like "http=127.0.0.1:7897;https=127.0.0.1:7897"
        const httpEntry = raw.includes('=')
          ? raw
              .split(';')
              .map((part) => part.trim())
              .find((part) => /^https?=/i.test(part))
              ?.split('=')[1]
          : raw;
        if (httpEntry) {
          const clean = httpEntry.replace(/^https?:\/\//i, '');
          result = `http://${clean}`;
        }
      }
    }
  } catch {
    result = null;
  }

  cachedSystemProxy = { value: result, expiresAt: now + 30_000 };
  return result;
}

/**
 * Builds subprocess environment variables by merging user overrides and, when not
 * explicitly overridden, propagating the active Windows system proxy while
 * bypassing localhost/127.0.0.1 traffic.
 */
export function buildSubprocessEnv(
  envOverrides: Record<string, string> = {},
  unsetKeys: string[] = []
): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of unsetKeys) {
    if (key && !(key in envOverrides)) {
      delete env[key];
    }
  }
  Object.assign(env, envOverrides);
  if (!('ELECTRON_RUN_AS_NODE' in envOverrides)) {
    delete env.ELECTRON_RUN_AS_NODE;
  }

  const disableSystemProxy = envOverrides.PHASOR_DISABLE_SYSTEM_PROXY === '1';
  delete env.PHASOR_DISABLE_SYSTEM_PROXY;

  const hasExplicitProxy = Boolean(
    envOverrides.HTTP_PROXY ||
      envOverrides.HTTPS_PROXY ||
      envOverrides.http_proxy ||
      envOverrides.https_proxy
  );

  if (!hasExplicitProxy) {
    if (disableSystemProxy || runtimeProxySettings.mode === 'direct') {
      delete env.HTTP_PROXY;
      delete env.HTTPS_PROXY;
      delete env.ALL_PROXY;
      delete env.http_proxy;
      delete env.https_proxy;
      delete env.all_proxy;
    } else if (runtimeProxySettings.mode === 'manual' && runtimeProxySettings.proxyUrl.trim()) {
      const clean = runtimeProxySettings.proxyUrl.trim();
      const normalized = /^https?:\/\//i.test(clean) ? clean : `http://${clean}`;
      env.HTTP_PROXY = normalized;
      env.HTTPS_PROXY = normalized;
    } else if (process.platform === 'win32') {
      const sysProxy = getWindowsSystemProxy();
      if (sysProxy) {
        env.HTTP_PROXY = sysProxy;
        env.HTTPS_PROXY = sysProxy;
      }
    }
  }

  const extraDirs = getExtraCliBinDirs();
  if (extraDirs.length > 0) {
    const currentPath = env.PATH || env.Path || '';
    const existingEntries = currentPath.split(path.delimiter).filter(Boolean);
    const seenPath = new Set(
      existingEntries.map((p) => (process.platform === 'win32' ? p.toLowerCase() : p))
    );
    const toAppend: string[] = [];
    for (const dir of extraDirs) {
      const key = process.platform === 'win32' ? dir.toLowerCase() : dir;
      if (!seenPath.has(key)) {
        seenPath.add(key);
        toAppend.push(dir);
      }
    }
    if (toAppend.length > 0) {
      const mergedPath = [...existingEntries, ...toAppend].join(path.delimiter);
      env.PATH = mergedPath;
      if (process.platform === 'win32' && 'Path' in env) {
        env.Path = mergedPath;
      }
    }
  }

  const existingNoProxy = env.NO_PROXY || env.no_proxy || '';
  const parts = new Set(
    [...existingNoProxy.split(','), ...runtimeProxySettings.noProxy.split(','), '127.0.0.1', 'localhost']
      .map((s) => s.trim())
      .filter(Boolean)
  );
  env.NO_PROXY = [...parts].join(',');

  return env;
}

/**
 * Resolves a CLI command directly to its native .exe or Node .js entry point on Windows
 * by inspecting npm .cmd shims, avoiding cmd.exe argument mangling and PowerShell stdin buffering.
 */
export function resolveSpawnTarget(
  command: string,
  args: string[]
): { command: string; args: string[]; shell: boolean } {
  const best = resolveBestBinary(command);
  if (best) {
    return {
      command: best.command,
      args: [...best.prefixArgs, ...args],
      shell: best.shell
    };
  }
  return { command, args, shell: process.platform === 'win32' };
}

export function isRateLimitText(text: string): boolean {
  return /rate[\s_-]?limit|quota[\s_-]?(?:exceeded|exhausted|balance[\s_-]?exhausted)|no available credits|credit(?:s)?[\s_-]?exhausted|insufficient[\s_-]?credits|too many requests|429|usage limit|额度已?用尽|积分不足|请求过于频繁|触发限流/i.test(
    text
  );
}

/**
 * Terminates a child process and all of its descendants cleanly across Windows and POSIX.
 */
export function killChildProcessTree(child: ChildProcess): void {
  try {
    if (child.stdin && !child.stdin.destroyed && child.stdin.writable) {
      child.stdin.end();
    }
  } catch {
    // Ignore stdin shutdown errors
  }

  if (process.platform === 'win32') {
    if (child.pid) {
      try {
        const killer = spawn('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], {
          windowsHide: true,
          stdio: 'ignore'
        });
        killer.on('error', () => {});
        killer.unref();
      } catch {
        // Ignore taskkill spawn errors
      }
    }
    try {
      child.kill();
    } catch {
      // Ignore fallback kill error
    }
    return;
  }

  try {
    child.kill('SIGTERM');
  } catch {
    // Ignore SIGTERM error
  }
  const forceTimer = setTimeout(() => {
    if (child.exitCode === null) {
      try {
        child.kill('SIGKILL');
      } catch {
        // Ignore SIGKILL error
      }
    }
  }, 400);
  forceTimer.unref?.();
}

export function spawnLineStream(params: {
  command: string;
  args: string[];
  cwd: string;
  envOverrides: Record<string, string>;
  signal: AbortSignal;
  onStdoutLine: (line: string) => void;
  onStderrLine: (line: string) => void;
}): Promise<number> {
  return new Promise((resolve, reject) => {
    if (params.signal.aborted) {
      reject(new Error('Run cancelled by user'));
      return;
    }

    const target = resolveSpawnTarget(params.command, params.args);
    const child = spawn(target.command, target.args, {
      cwd: params.cwd,
      env: buildSubprocessEnv(params.envOverrides),
      shell: target.shell,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    });

    const outRl = readline.createInterface({ input: child.stdout });
    outRl.on('line', params.onStdoutLine);

    const errRl = readline.createInterface({ input: child.stderr });
    errRl.on('line', params.onStderrLine);

    let settled = false;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      params.signal.removeEventListener('abort', onAbort);
      fn();
    };

    const onAbort = () => {
      killChildProcessTree(child);
      fallbackTimer = setTimeout(() => {
        try {
          outRl.close();
          errRl.close();
          child.stdout?.destroy();
          child.stderr?.destroy();
        } catch {
          // Ignore stream cleanup errors
        }
        finish(() => resolve(130));
      }, 800);
      fallbackTimer.unref?.();
    };
    params.signal.addEventListener('abort', onAbort, { once: true });

    child.on('error', (err) => {
      finish(() => reject(err));
    });

    child.on('close', (code) => {
      finish(() => resolve(code ?? 0));
    });
  });
}
