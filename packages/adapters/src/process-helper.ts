import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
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

const COMMAND_PATH_ALIASES: Readonly<Record<string, readonly string[]>> = {
  antigravity: ['agy'],
  agy: ['antigravity'],
  augment: ['auggie'],
  auggie: ['augment'],
  workbuddy: ['workbuddy']
};

export function setCustomCommandPaths(paths: Partial<Record<string, string | null>>): void {
  customCommandPaths = { ...paths };
  clearResolvedBinaryCache();
}

export function getCustomCommandPath(key: string): string | null {
  const direct = customCommandPaths[key]?.trim();
  if (direct) return direct;
  for (const alias of COMMAND_PATH_ALIASES[key] ?? []) {
    const viaAlias = customCommandPaths[alias]?.trim();
    if (viaAlias) return viaAlias;
  }
  return null;
}

let cachedPosixShellPathDirs: string[] | null = null;

export function clearResolvedBinaryCache(): void {
  resolvedBinaryCache.clear();
  cachedPosixShellPathDirs = null;
}

function getPosixLoginShellPathDirs(): string[] {
  if (process.platform === 'win32') return [];
  if (cachedPosixShellPathDirs !== null) return cachedPosixShellPathDirs;

  const shell = process.env.SHELL || (process.platform === 'darwin' ? '/bin/zsh' : '/bin/bash');
  const markerStart = '__PHASOR_PATH_START__';
  const markerEnd = '__PHASOR_PATH_END__';
  const cmd = `printf "${markerStart}%s${markerEnd}" "$PATH"`;

  for (const flags of [
    ['-ilc', cmd],
    ['-lc', cmd]
  ]) {
    try {
      const out = execFileSync(shell, flags, {
        encoding: 'utf8',
        timeout: 2500,
        stdio: ['ignore', 'pipe', 'ignore']
      });
      const startIdx = out.indexOf(markerStart);
      const endIdx = out.indexOf(markerEnd, startIdx + markerStart.length);
      if (startIdx >= 0 && endIdx > startIdx) {
        const rawPath = out.slice(startIdx + markerStart.length, endIdx);
        cachedPosixShellPathDirs = rawPath
          .split(path.delimiter)
          .map((p) => p.trim())
          .filter(Boolean);
        return cachedPosixShellPathDirs;
      }
    } catch {
      // Try next shell flag variant or fall back to static scan
    }
  }

  cachedPosixShellPathDirs = [];
  return cachedPosixShellPathDirs;
}

function discoverNvmNodeBinDirs(home: string): string[] {
  const nvmVersionsDir = path.join(home, '.nvm', 'versions', 'node');
  try {
    if (!fs.existsSync(nvmVersionsDir)) return [];
    return fs
      .readdirSync(nvmVersionsDir)
      .filter((name) => /^v?\d+\.\d+\.\d+/.test(name))
      .sort((a, b) => compareSemver(parseSemverTuple(b), parseSemverTuple(a)))
      .map((ver) => path.join(nvmVersionsDir, ver, 'bin'));
  } catch {
    return [];
  }
}

export function getExtraCliBinDirs(): string[] {
  const home = os.homedir();
  const raw =
    process.platform === 'win32'
      ? [
          process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'agy', 'bin') : '',
          path.join(process.env.ProgramFiles || 'C:\\Program Files', 'nodejs'),
          process.env.NVM_SYMLINK || '',
          process.env.APPDATA ? path.join(process.env.APPDATA, 'npm') : '',
          process.env.NPM_CONFIG_PREFIX || '',
          process.env.PNPM_HOME || '',
          process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'pnpm') : '',
          process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Yarn', 'bin') : '',
          path.join(home, '.bun', 'bin'),
          path.join(home, '.volta', 'bin'),
          path.join(home, 'scoop', 'shims'),
          path.join(home, '.cargo', 'bin'),
          path.join(home, '.codebuddy', 'bin'),
          path.join(home, '.grok', 'bin'),
          path.join(home, '.local', 'bin'),
          path.join(home, '.phasor', 'bin')
        ]
      : [
          ...getPosixLoginShellPathDirs(),
          path.join(home, 'Library', 'pnpm'),
          path.join(home, 'Library', 'Application Support', 'fnm', 'aliases', 'default', 'bin'),
          path.join(home, '.local', 'share', 'fnm', 'aliases', 'default', 'bin'),
          path.join(home, '.nvm', 'current', 'bin'),
          ...discoverNvmNodeBinDirs(home),
          path.join(home, '.local', 'share', 'mise', 'shims'),
          path.join(home, '.asdf', 'shims'),
          path.join(home, '.local', 'bin'),
          path.join(home, '.bun', 'bin'),
          path.join(home, '.volta', 'bin'),
          path.join(home, '.cargo', 'bin'),
          path.join(home, '.npm-global', 'bin'),
          path.join(home, '.yarn', 'bin'),
          process.env.PNPM_HOME || '',
          process.env.NPM_CONFIG_PREFIX ? path.join(process.env.NPM_CONFIG_PREFIX, 'bin') : '',
          path.join(home, '.antigravity', 'bin'),
          path.join(home, '.opencode', 'bin'),
          path.join(home, '.codebuddy', 'bin'),
          path.join(home, '.grok', 'bin'),
          path.join(home, '.phasor', 'bin'),
          '/opt/homebrew/bin',
          '/opt/homebrew/sbin',
          '/usr/local/bin',
          '/usr/local/sbin'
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

export function unwrapPosixCandidate(candidatePath: string): ResolvedBinaryTarget {
  if (/\.(mjs|cjs|js)$/i.test(candidatePath) && fs.existsSync(candidatePath)) {
    return {
      command: resolveNodeExecutable(),
      prefixArgs: [candidatePath],
      shell: false,
      displayPath: candidatePath
    };
  }
  return { command: candidatePath, prefixArgs: [], shell: false, displayPath: candidatePath };
}

export function unwrapWindowsCandidate(candidatePath: string): ResolvedBinaryTarget {
  if (/\.(exe|com)$/i.test(candidatePath)) {
    return { command: candidatePath, prefixArgs: [], shell: false, displayPath: candidatePath };
  }
  if (/\.(mjs|cjs|js)$/i.test(candidatePath) && fs.existsSync(candidatePath)) {
    return {
      command: resolveNodeExecutable(),
      prefixArgs: [candidatePath],
      shell: false,
      displayPath: candidatePath
    };
  }
  if (/\.ps1$/i.test(candidatePath) && fs.existsSync(candidatePath)) {
    return {
      command: 'powershell.exe',
      prefixArgs: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', candidatePath],
      shell: false,
      displayPath: candidatePath
    };
  }
  if (/\.(cmd|bat)$/i.test(candidatePath) && fs.existsSync(candidatePath)) {
    const dir = path.dirname(candidatePath);
    const baseLower = path.basename(candidatePath).toLowerCase();
    if (baseLower === 'npm.cmd' || baseLower === 'npx.cmd') {
      const cliName = baseLower === 'npx.cmd' ? 'npx-cli.js' : 'npm-cli.js';
      const bundledCli = path.resolve(dir, 'node_modules', 'npm', 'bin', cliName);
      if (fs.existsSync(bundledCli)) {
        return {
          command: resolveNodeExecutable(),
          prefixArgs: [bundledCli],
          shell: false,
          displayPath: candidatePath
        };
      }
    }

    const shim = fs.readFileSync(candidatePath, 'utf8');
    const shimRuntime = detectShimRuntimeFromCmd(shim);

    if (shimRuntime !== 'bun') {
      const exeMatch =
        shim.match(/"(?:%dp0%|%~dp0)\\?([^"\r\n]+?\.exe)"/i) ??
        shim.match(/(?:^|\s)@?"?(?:%dp0%|%~dp0)\\?([^"\s\r\n]+?\.exe)"?(?=\s|$)/im);
      if (exeMatch?.[1]) {
        const resolvedExe = path.resolve(dir, exeMatch[1]);
        if (fs.existsSync(resolvedExe)) {
          return { command: resolvedExe, prefixArgs: [], shell: false, displayPath: candidatePath };
        }
      }
    }

    const jsMatch =
      shim.match(/"(?:%dp0%|%~dp0)\\?([^"\r\n]+?\.(?:mjs|cjs|js))"/i) ??
      shim.match(
        /(?:\bnode(?:\.exe)?|\bbun(?:\.exe)?|"%_prog%"|"%NODE_EXE%")\s+"(?:%dp0%|%~dp0)\\?([^"\r\n]+)"/i
      );
    if (jsMatch?.[1]) {
      const resolvedTarget = path.resolve(dir, jsMatch[1]);
      if (fs.existsSync(resolvedTarget)) {
        if (/\.(exe|com)$/i.test(resolvedTarget)) {
          return {
            command: resolvedTarget,
            prefixArgs: [],
            shell: false,
            displayPath: candidatePath
          };
        }
        let isFile = false;
        try {
          isFile = fs.statSync(resolvedTarget).isFile();
        } catch {
          isFile = false;
        }
        if (isFile) {
          if (shimRuntime === 'bun') {
            const localBun = path.resolve(dir, 'bun.exe');
            const bunExe = fs.existsSync(localBun) ? localBun : resolveBunExecutable();
            if (bunExe) {
              return {
                command: bunExe,
                prefixArgs: [resolvedTarget],
                shell: false,
                displayPath: candidatePath
              };
            }
            return {
              command: candidatePath,
              prefixArgs: [],
              shell: true,
              displayPath: candidatePath
            };
          }
          return {
            command: resolveNodeExecutable(),
            prefixArgs: [resolvedTarget],
            shell: false,
            displayPath: candidatePath
          };
        }
      }
    }
  }
  return { command: candidatePath, prefixArgs: [], shell: true, displayPath: candidatePath };
}

/**
 * Quotes a single argument for `cmd.exe /d /s /c "..."` with `windowsVerbatimArguments: true`,
 * preserving C-runtime `CommandLineToArgvW` quoting while escaping `cmd.exe` metacharacters
 * so shell injection and Node `[DEP0190]` warnings never occur.
 */
export function quoteWindowsCmdArg(arg: string): string {
  const clean = arg.replace(/\r?\n/g, ' ');
  if (clean.length === 0) return '""';
  let escaped = '';
  let backslashes = 0;
  let cmdInQuotes = true;
  for (const ch of clean) {
    if (ch === '\\') {
      backslashes += 1;
      continue;
    }
    if (ch === '"') {
      escaped += `${'\\'.repeat(backslashes * 2 + 1)}"`;
      backslashes = 0;
      cmdInQuotes = !cmdInQuotes;
      continue;
    }
    if (backslashes > 0) {
      escaped += '\\'.repeat(backslashes);
      backslashes = 0;
    }
    if (ch === '%') {
      escaped += '%%';
    } else if (!cmdInQuotes && /[&|<>()^!]/.test(ch)) {
      escaped += `^${ch}`;
    } else {
      escaped += ch;
    }
  }
  if (backslashes > 0) {
    escaped += '\\'.repeat(backslashes * 2);
  }
  return `"${escaped}"`;
}

export function normalizeWindowsShellSpawn(
  command: string,
  args: string[],
  useShell: boolean
): {
  command: string;
  args: string[];
  shell: boolean;
  windowsVerbatimArguments?: boolean;
} {
  if (!useShell || process.platform !== 'win32') {
    return { command, args, shell: useShell };
  }
  const cmdExe = process.env.ComSpec || 'cmd.exe';
  const fullLine = [quoteWindowsCmdArg(command), ...args.map(quoteWindowsCmdArg)].join(' ');
  return {
    command: cmdExe,
    args: ['/d', '/s', '/c', `"${fullLine}"`],
    shell: false,
    windowsVerbatimArguments: true
  };
}

function probeCandidateVersion(target: ResolvedBinaryTarget): [number, number, number] {
  try {
    const safe = normalizeWindowsShellSpawn(
      target.command,
      [...target.prefixArgs, '--version'],
      target.shell
    );
    const out = execFileSync(safe.command, safe.args, {
      encoding: 'utf8',
      timeout: 2000,
      env: buildSubprocessEnv(),
      shell: safe.shell,
      ...(safe.windowsVerbatimArguments ? { windowsVerbatimArguments: true } : {}),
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

  const customPath = getCustomCommandPath(command);
  if (customPath) {
    if (fs.existsSync(customPath)) {
      const target =
        process.platform === 'win32'
          ? unwrapWindowsCandidate(customPath)
          : unwrapPosixCandidate(customPath);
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
      env: buildSubprocessEnv(),
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore']
    });
    candidates = out
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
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
        uniqueDirs.set(dir, unwrapPosixCandidate(c));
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

export function resolveNodeExecutable(): string {
  if (cachedNodeExe) return cachedNodeExe;
  if (process.platform === 'win32') {
    const extraDirs = [
      ...getExtraCliBinDirs(),
      path.join(process.env.ProgramFiles || 'C:\\Program Files', 'nodejs'),
      path.join(os.homedir(), '.volta', 'bin'),
      path.join(os.homedir(), 'scoop', 'shims')
    ];
    for (const dir of extraDirs) {
      const candidate = path.join(dir, 'node.exe');
      if (fs.existsSync(candidate)) {
        cachedNodeExe = candidate;
        return candidate;
      }
    }
    try {
      const mergedPath = [...extraDirs, process.env.PATH || process.env.Path || '']
        .filter(Boolean)
        .join(path.delimiter);
      const out = execFileSync('where.exe', ['node'], {
        encoding: 'utf8',
        env: { ...process.env, PATH: mergedPath, Path: mergedPath },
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
  } else if (process.versions.electron) {
    const extraDirs = getExtraCliBinDirs();
    for (const dir of extraDirs) {
      const candidate = path.join(dir, 'node');
      if (fs.existsSync(candidate)) {
        cachedNodeExe = candidate;
        return candidate;
      }
    }
    try {
      const mergedPath = [...extraDirs, process.env.PATH || ''].filter(Boolean).join(path.delimiter);
      const out = execFileSync('which', ['node'], {
        encoding: 'utf8',
        env: { ...process.env, PATH: mergedPath },
        stdio: ['ignore', 'pipe', 'ignore']
      });
      const found = out
        .split(/\r?\n/)
        .map((s) => s.trim())
        .find(Boolean);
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
      {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 1500,
        stdio: ['ignore', 'pipe', 'ignore']
      }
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
        {
          encoding: 'utf8',
          windowsHide: true,
          timeout: 1500,
          stdio: ['ignore', 'pipe', 'ignore']
        }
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
    if (key && (!(key in envOverrides) || envOverrides[key] === undefined)) {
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
      env.http_proxy = env.HTTP_PROXY;
      env.https_proxy = env.HTTPS_PROXY;
    } else if (process.platform === 'win32') {
      const sysProxy = getWindowsSystemProxy();
      if (sysProxy) {
        env.HTTP_PROXY = sysProxy;
        env.HTTPS_PROXY = sysProxy;
        env.http_proxy = env.HTTP_PROXY;
        env.https_proxy = env.HTTPS_PROXY;
      }
    }
  } else {
    if (env.HTTP_PROXY && !env.http_proxy) env.http_proxy = env.HTTP_PROXY;
    if (env.HTTPS_PROXY && !env.https_proxy) env.https_proxy = env.HTTPS_PROXY;
    if (env.http_proxy && !env.HTTP_PROXY) env.HTTP_PROXY = env.http_proxy;
    if (env.https_proxy && !env.HTTPS_PROXY) env.HTTPS_PROXY = env.https_proxy;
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
    [
      ...existingNoProxy.split(','),
      ...runtimeProxySettings.noProxy.split(','),
      '127.0.0.1',
      'localhost'
    ]
      .map((s) => s.trim())
      .filter(Boolean)
  );
  env.NO_PROXY = [...parts].join(',');
  env.no_proxy = env.NO_PROXY;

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
  return /rate[\s_-]?limit|quota[\s_-]?(?:exceeded|exhausted|balance[\s_-]?exhausted)|no available credits|credit(?:s)?[\s_-]?exhausted|insufficient[\s_-]?credits|too many requests|(?:http|status|code|error)\s*[:=]?\s*429\b|\b429\s+too many requests|usage limit|额度已?用尽|积分不足|请求过于频繁|触发限流/i.test(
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
    const fallbackKill = () => {
      if (child.exitCode === null && child.signalCode === null) {
        try {
          child.kill();
        } catch {
          // Ignore fallback kill error
        }
      }
    };
    if (child.pid) {
      let settled = false;
      const runFallback = () => {
        if (settled) return;
        settled = true;
        clearTimeout(safetyTimer);
        fallbackKill();
      };
      const safetyTimer = setTimeout(runFallback, 1500);
      safetyTimer.unref?.();
      child.once('exit', () => {
        settled = true;
        clearTimeout(safetyTimer);
      });
      try {
        const killer = spawn('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], {
          windowsHide: true,
          stdio: 'ignore'
        });
        killer.once('error', runFallback);
        killer.once('exit', (code) => {
          if (code !== 0) {
            runFallback();
          } else {
            settled = true;
            clearTimeout(safetyTimer);
          }
        });
        killer.unref();
      } catch {
        runFallback();
      }
    } else {
      fallbackKill();
    }
    return;
  }

  const sendPosixSignal = (sig: NodeJS.Signals) => {
    let signaledGroup = false;
    if (child.pid) {
      try {
        process.kill(-child.pid, sig);
        signaledGroup = true;
      } catch {
        // Child may not be a process-group leader or may have already exited
      }
    }
    if (!signaledGroup) {
      try {
        child.kill(sig);
      } catch {
        // Ignore signal error
      }
    }
  };

  sendPosixSignal('SIGTERM');
  const forceTimer = setTimeout(() => {
    if (child.exitCode === null && child.signalCode === null) {
      sendPosixSignal('SIGKILL');
    }
  }, 400);
  forceTimer.unref?.();
  child.once('exit', () => {
    clearTimeout(forceTimer);
  });
}

export function spawnLineStream(params: {
  command: string;
  args: string[];
  cwd: string;
  envOverrides: Record<string, string>;
  unsetEnvKeys?: string[];
  signal: AbortSignal;
  onStdoutLine: (line: string) => void;
  onStderrLine: (line: string) => void;
}): Promise<number> {
  return new Promise((resolve, reject) => {
    if (params.signal.aborted) {
      reject(new Error('Run cancelled by user'));
      return;
    }

    const rawTarget = resolveSpawnTarget(params.command, params.args);
    const target = normalizeWindowsShellSpawn(rawTarget.command, rawTarget.args, rawTarget.shell);
    const spawnEnvOverrides =
      target.command === process.execPath && process.versions.electron
        ? { ...params.envOverrides, ELECTRON_RUN_AS_NODE: '1' }
        : params.envOverrides;
    const child = spawn(target.command, target.args, {
      cwd: params.cwd,
      env: buildSubprocessEnv(spawnEnvOverrides, params.unsetEnvKeys),
      shell: target.shell,
      ...(target.windowsVerbatimArguments ? { windowsVerbatimArguments: true } : {}),
      detached: process.platform !== 'win32',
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
