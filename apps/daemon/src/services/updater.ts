import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string | null;
  updateAvailable: boolean;
  releaseUrl: string;
  downloadUrl: string | null;
  assetName: string | null;
  assetSize: number | null;
  assetSha256?: string | null;
  releaseNotes: string | null;
  checkedAt: string;
  error: string | null;
}

export interface AppUpdateDownloadState {
  status: 'idle' | 'downloading' | 'downloaded' | 'installing' | 'error' | 'cancelled';
  version: string | null;
  fileName: string | null;
  filePath: string | null;
  downloadedBytes: number;
  totalBytes: number | null;
  percent: number;
  speedBytesPerSec: number;
  error: string | null;
  updatedAt: string;
}

const FALLBACK_APP_VERSION = '5.2.0';
const OFFICIAL_REPO_DOWNLOAD_PREFIX = '/emo-xiaoyu/Phasor/releases/download/';
const knownAssetSha256ByUrl = new Map<string, string>();

function collectDefaultVersionManifestPaths(): string[] {
  const paths: string[] = [];
  const resourcesPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  if (resourcesPath) {
    paths.push(
      path.join(resourcesPath, 'app.asar', 'package.json'),
      path.join(resourcesPath, 'app', 'package.json')
    );
  }
  if (process.argv[1]) {
    try {
      const entryDir = path.dirname(path.resolve(process.argv[1]));
      paths.push(
        path.join(entryDir, 'package.json'),
        path.resolve(entryDir, '..', 'package.json'),
        path.resolve(entryDir, '..', 'app.asar', 'package.json'),
        path.resolve(entryDir, '..', 'app', 'package.json'),
        path.resolve(entryDir, '..', '..', 'package.json'),
        path.resolve(entryDir, '..', '..', '..', 'package.json')
      );
    } catch {
      // Ignore argv resolution errors
    }
  }
  if (process.execPath) {
    try {
      const execDir = path.dirname(path.resolve(process.execPath));
      paths.push(
        path.join(execDir, 'resources', 'app.asar', 'package.json'),
        path.join(execDir, 'resources', 'app', 'package.json'),
        path.resolve(execDir, '..', 'Resources', 'app.asar', 'package.json'),
        path.resolve(execDir, '..', 'Resources', 'app', 'package.json')
      );
    } catch {
      // Ignore execPath resolution errors
    }
  }
  paths.push(
    path.resolve(process.cwd(), 'package.json'),
    path.resolve(process.cwd(), 'apps', 'desktop', 'package.json')
  );
  return [...new Set(paths)];
}

export function resolveCurrentVersion(opts?: {
  envVersion?: string | null;
  bundledVersion?: string | null;
  candidatePaths?: string[];
  fallbackVersion?: string;
}): string {
  const fromEnv = (opts?.envVersion ?? process.env.PHASOR_APP_VERSION)?.trim();
  if (fromEnv) return fromEnv.replace(/^v/i, '');

  const fromBundled = (opts?.bundledVersion ?? process.env.PHASOR_BUNDLED_VERSION)?.trim();
  if (fromBundled) return fromBundled.replace(/^v/i, '');

  const candidates = opts?.candidatePaths ?? collectDefaultVersionManifestPaths();
  for (const pkgPath of candidates) {
    try {
      if (fs.existsSync(pkgPath)) {
        const parsed = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
          name?: string;
          version?: string;
        };
        if (parsed.version && (parsed.name === 'phasor' || parsed.name?.startsWith('@phasor/'))) {
          return parsed.version.trim().replace(/^v/i, '');
        }
      }
    } catch {
      // Ignore unreadable or non-JSON package manifests
    }
  }
  return (opts?.fallbackVersion ?? FALLBACK_APP_VERSION).replace(/^v/i, '');
}

export const PHASOR_CURRENT_VERSION = resolveCurrentVersion();
const RELEASES_API_URL = 'https://api.github.com/repos/emo-xiaoyu/Phasor/releases/latest';
const RELEASES_PAGE_URL = 'https://github.com/emo-xiaoyu/Phasor/releases';

function parseSemver(version: string): [number, number, number] {
  const clean = version.trim().replace(/^v/i, '').split('-')[0];
  const parts = clean.split('.').map((p) => Number.parseInt(p, 10));
  return [
    Number.isFinite(parts[0]) ? parts[0] : 0,
    Number.isFinite(parts[1]) ? parts[1] : 0,
    Number.isFinite(parts[2]) ? parts[2] : 0
  ];
}

/**
 * Returns 1 if a > b, -1 if a < b, 0 if equal.
 */
export function compareSemver(a: string, b: string): -1 | 0 | 1 {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] > pb[i]) return 1;
    if (pa[i] < pb[i]) return -1;
  }
  return 0;
}

export function assertValidAppUpdateDownloadUrl(rawUrl: string): string {
  const trimmed = String(rawUrl ?? '').trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid update download URL');
  }
  if (
    parsed.protocol !== 'https:' ||
    parsed.hostname.toLowerCase() !== 'github.com' ||
    parsed.username ||
    parsed.password ||
    parsed.port
  ) {
    throw new Error(
      'Untrusted update download URL: only official https://github.com/emo-xiaoyu/Phasor/releases/download/... assets are allowed'
    );
  }
  const normalizedPath = parsed.pathname;
  const lowerPath = normalizedPath.toLowerCase();
  if (!lowerPath.startsWith(OFFICIAL_REPO_DOWNLOAD_PREFIX.toLowerCase())) {
    throw new Error(
      'Untrusted update download URL: path must be under /emo-xiaoyu/Phasor/releases/download/'
    );
  }
  const rest = normalizedPath.slice(OFFICIAL_REPO_DOWNLOAD_PREFIX.length);
  const segments = rest.split('/').filter(Boolean);
  if (
    segments.length !== 2 ||
    segments.some((seg) => seg === '.' || seg === '..' || seg.includes('\\'))
  ) {
    throw new Error('Invalid release asset download path');
  }
  return parsed.toString();
}

export function isAllowedOfficialUpdateRedirectHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase();
  return host === 'github.com' || host.endsWith('.githubusercontent.com');
}

function isDisallowedRedirectIpOrLocalHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host === '::1') return true;
  if (/^127\./.test(host) || /^0\./.test(host) || /^169\.254\./.test(host)) return true;
  if (/^10\./.test(host) || /^192\.168\./.test(host)) return true;
  const m172 = host.match(/^172\.(\d{1,3})\./);
  if (m172) {
    const second = Number(m172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

async function fetchUpdateStreamWithValidatedRedirects(
  initialUrl: string,
  useMirror: boolean,
  signal: AbortSignal
): Promise<Response> {
  let currentUrl = initialUrl;
  const maxRedirects = 6;
  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const parsed = new URL(currentUrl);
    if (parsed.protocol !== 'https:') {
      throw new Error(`Blocked non-HTTPS update URL protocol: ${parsed.protocol}`);
    }
    if (!useMirror && !isAllowedOfficialUpdateRedirectHost(parsed.hostname)) {
      throw new Error(`Blocked untrusted update redirect host: ${parsed.hostname}`);
    }
    if (isDisallowedRedirectIpOrLocalHost(parsed.hostname)) {
      throw new Error(`Blocked private or loopback update redirect host: ${parsed.hostname}`);
    }

    const res = await fetch(currentUrl, {
      headers: { 'User-Agent': `Phasor/${PHASOR_CURRENT_VERSION}` },
      redirect: 'manual',
      signal
    });

    if ([301, 302, 303, 307, 308].includes(res.status)) {
      if (hop === maxRedirects) {
        throw new Error('Too many HTTP redirects while downloading update');
      }
      const location = res.headers.get('location');
      if (!location) {
        throw new Error(`Redirect HTTP ${res.status} missing Location header`);
      }
      const nextParsed = new URL(location, currentUrl);
      if (nextParsed.protocol !== 'https:') {
        throw new Error(`Blocked non-HTTPS update redirect: ${nextParsed.protocol}`);
      }
      if (!useMirror && !isAllowedOfficialUpdateRedirectHost(nextParsed.hostname)) {
        throw new Error(`Blocked untrusted update redirect host: ${nextParsed.hostname}`);
      }
      if (isDisallowedRedirectIpOrLocalHost(nextParsed.hostname)) {
        throw new Error(`Blocked private or loopback update redirect host: ${nextParsed.hostname}`);
      }
      currentUrl = nextParsed.toString();
      continue;
    }

    return res;
  }
  throw new Error('Too many HTTP redirects while downloading update');
}

function extractExpectedSha256(
  asset: { name: string; digest?: string },
  releaseBody?: string
): string | null {
  if (typeof asset.digest === 'string') {
    const m = asset.digest.trim().match(/^sha256:([a-f0-9]{64})$/i);
    if (m?.[1]) return m[1].toLowerCase();
  }
  if (typeof releaseBody === 'string' && releaseBody.trim()) {
    const escapedName = asset.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const hashBeforeName = new RegExp(`\\b([a-f0-9]{64})\\s+\\*?${escapedName}\\b`, 'i').exec(
      releaseBody
    );
    if (hashBeforeName?.[1]) return hashBeforeName[1].toLowerCase();
    const hashAfterName = new RegExp(`${escapedName}[^\\r\\n]*?\\b([a-f0-9]{64})\\b`, 'i').exec(
      releaseBody
    );
    if (hashAfterName?.[1]) return hashAfterName[1].toLowerCase();
  }
  return null;
}

function pickPlatformAsset(
  assets: Array<{ name?: string; browser_download_url?: string; size?: number; digest?: string }>
): { name: string; browser_download_url: string; size: number | null; digest?: string } | null {
  const valid = assets.filter(
    (a): a is { name: string; browser_download_url: string; size?: number; digest?: string } =>
      typeof a.name === 'string' && typeof a.browser_download_url === 'string'
  );
  if (valid.length === 0) return null;

  const arch = process.arch; // 'x64' | 'arm64'
  if (process.platform === 'win32') {
    const exe =
      valid.find(
        (a) => a.name.toLowerCase().endsWith('.exe') && a.name.toLowerCase().includes('setup')
      ) ?? valid.find((a) => a.name.toLowerCase().endsWith('.exe'));
    return exe
      ? {
          name: exe.name,
          browser_download_url: exe.browser_download_url,
          size: exe.size ?? null,
          digest: exe.digest
        }
      : null;
  }
  if (process.platform === 'darwin') {
    const dmgs = valid.filter((a) => a.name.toLowerCase().endsWith('.dmg'));
    const archMatch = dmgs.find((a) => a.name.toLowerCase().includes(arch));
    const chosen = archMatch ?? dmgs[0];
    return chosen
      ? {
          name: chosen.name,
          browser_download_url: chosen.browser_download_url,
          size: chosen.size ?? null,
          digest: chosen.digest
        }
      : null;
  }
  const appImages = valid.filter((a) => a.name.toLowerCase().endsWith('.appimage'));
  const deb = valid.find((a) => a.name.toLowerCase().endsWith('.deb'));
  const chosen = appImages[0] ?? deb;
  return chosen
    ? {
        name: chosen.name,
        browser_download_url: chosen.browser_download_url,
        size: chosen.size ?? null,
        digest: chosen.digest
      }
    : null;
}

export async function checkForUpdates(currentVersionOverride?: string): Promise<UpdateCheckResult> {
  const currentVersion = (currentVersionOverride?.trim() || resolveCurrentVersion()).replace(
    /^v/i,
    ''
  );
  const checkedAt = new Date().toISOString();
  try {
    const res = await fetch(RELEASES_API_URL, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': `Phasor/${currentVersion}`
      },
      signal: AbortSignal.timeout(8000)
    });
    if (!res.ok) {
      return {
        currentVersion,
        latestVersion: null,
        updateAvailable: false,
        releaseUrl: RELEASES_PAGE_URL,
        downloadUrl: null,
        assetName: null,
        assetSize: null,
        assetSha256: null,
        releaseNotes: null,
        checkedAt,
        error: `GitHub Releases API returned HTTP ${res.status}`
      };
    }
    const data = (await res.json()) as {
      tag_name?: string;
      html_url?: string;
      body?: string;
      assets?: Array<{
        name?: string;
        browser_download_url?: string;
        size?: number;
        digest?: string;
      }>;
    };
    const latest = (data.tag_name ?? '').replace(/^v/i, '').trim() || null;
    const updateAvailable = Boolean(latest && compareSemver(latest, currentVersion) > 0);
    const matchedAsset = pickPlatformAsset(Array.isArray(data.assets) ? data.assets : []);
    const assetSha256 = matchedAsset ? extractExpectedSha256(matchedAsset, data.body) : null;
    if (matchedAsset?.browser_download_url && assetSha256) {
      knownAssetSha256ByUrl.set(matchedAsset.browser_download_url, assetSha256);
    }
    return {
      currentVersion,
      latestVersion: latest,
      updateAvailable,
      releaseUrl: data.html_url || RELEASES_PAGE_URL,
      downloadUrl: matchedAsset?.browser_download_url ?? null,
      assetName: matchedAsset?.name ?? null,
      assetSize: matchedAsset?.size ?? null,
      assetSha256,
      releaseNotes: typeof data.body === 'string' ? data.body.slice(0, 4000) : null,
      checkedAt,
      error: null
    };
  } catch (err) {
    return {
      currentVersion,
      latestVersion: null,
      updateAvailable: false,
      releaseUrl: RELEASES_PAGE_URL,
      downloadUrl: null,
      assetName: null,
      assetSize: null,
      assetSha256: null,
      releaseNotes: null,
      checkedAt,
      error: err instanceof Error ? err.message : String(err)
    };
  }
}

let downloadState: AppUpdateDownloadState = {
  status: 'idle',
  version: null,
  fileName: null,
  filePath: null,
  downloadedBytes: 0,
  totalBytes: null,
  percent: 0,
  speedBytesPerSec: 0,
  error: null,
  updatedAt: new Date().toISOString()
};

let activeDownloadAbort: AbortController | null = null;

export function getAppUpdateDownloadState(): AppUpdateDownloadState {
  return { ...downloadState };
}

function updateDownloadState(patch: Partial<AppUpdateDownloadState>): AppUpdateDownloadState {
  downloadState = {
    ...downloadState,
    ...patch,
    updatedAt: new Date().toISOString()
  };
  return { ...downloadState };
}

export function sanitizeUpdateFileName(raw: string): string {
  const cleaned = path
    .basename(raw)
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/^\.+/, '');
  return cleaned || 'Phasor-update.bin';
}

function computeFileSha256Sync(filePath: string): string {
  const hash = crypto.createHash('sha256');
  const buf = fs.readFileSync(filePath);
  hash.update(buf);
  return hash.digest('hex').toLowerCase();
}

export function startAppUpdateDownload(opts: {
  downloadUrl: string;
  version: string;
  fileName?: string | null;
  dataDir?: string;
  useMirror?: boolean;
  expectedSha256?: string | null;
}): AppUpdateDownloadState {
  const validatedUrl = assertValidAppUpdateDownloadUrl(opts.downloadUrl);
  const rawExpectedSha = (
    opts.expectedSha256?.trim() ||
    knownAssetSha256ByUrl.get(validatedUrl) ||
    ''
  )
    .replace(/^sha256:/i, '')
    .trim()
    .toLowerCase();
  if (rawExpectedSha && !/^[a-f0-9]{64}$/.test(rawExpectedSha)) {
    throw new Error('Invalid expectedSha256 digest format');
  }
  const expectedSha256 = rawExpectedSha || null;

  const safeVersion =
    opts.version
      .trim()
      .replace(/^v/i, '')
      .replace(/[^a-zA-Z0-9._-]/g, '') || 'latest';
  const rawName =
    opts.fileName?.trim() ||
    (() => {
      try {
        return path.basename(new URL(validatedUrl).pathname);
      } catch {
        return `Phasor-${safeVersion}-setup.exe`;
      }
    })();
  const fileName = sanitizeUpdateFileName(rawName);
  const baseDir = opts.dataDir || path.join(os.homedir(), '.phasor');
  const updatesDir = path.join(baseDir, 'updates', safeVersion);
  fs.mkdirSync(updatesDir, { recursive: true });
  const targetPath = path.join(updatesDir, fileName);
  const partPath = `${targetPath}.part`;

  if (downloadState.status === 'downloading' && activeDownloadAbort) {
    return getAppUpdateDownloadState();
  }

  const useMirror = Boolean(opts.useMirror);
  activeDownloadAbort = new AbortController();
  const signal = activeDownloadAbort.signal;

  updateDownloadState({
    status: 'downloading',
    version: safeVersion,
    fileName,
    filePath: targetPath,
    downloadedBytes: 0,
    totalBytes: null,
    percent: 0,
    speedBytesPerSec: 0,
    error: null
  });

  // Never fall back to third-party gh-proxy.com unless the user explicitly requested mirror acceleration
  const candidateUrls = useMirror
    ? [`https://gh-proxy.com/${validatedUrl}`, validatedUrl]
    : [validatedUrl];

  void (async () => {
    let lastError = 'Download failed';
    for (const url of candidateUrls) {
      if (signal.aborted) return;
      try {
        const isMirrorCandidate = url.startsWith('https://gh-proxy.com/');
        const res = await fetchUpdateStreamWithValidatedRedirects(url, isMirrorCandidate, signal);
        if (!res.ok || !res.body) {
          lastError = `HTTP ${res.status} (${url})`;
          continue;
        }
        const totalHeader = Number(res.headers.get('content-length') ?? 0);
        const totalBytes = Number.isFinite(totalHeader) && totalHeader > 0 ? totalHeader : null;

        // Reuse already downloaded complete file if size and optional SHA-256 match
        if (totalBytes && fs.existsSync(targetPath)) {
          try {
            if (fs.statSync(targetPath).size === totalBytes) {
              const shaMatches =
                !expectedSha256 || computeFileSha256Sync(targetPath) === expectedSha256;
              if (shaMatches) {
                updateDownloadState({
                  status: 'downloaded',
                  downloadedBytes: totalBytes,
                  totalBytes,
                  percent: 100,
                  speedBytesPerSec: 0,
                  error: null
                });
                activeDownloadAbort = null;
                return;
              }
              fs.rmSync(targetPath, { force: true });
            }
          } catch {
            // Ignore stat error and re-download
          }
        }

        const ws = fs.createWriteStream(partPath);
        const hasher = crypto.createHash('sha256');
        const reader = res.body.getReader();
        let downloaded = 0;
        let lastTickTime = Date.now();
        let lastTickBytes = 0;

        try {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            if (signal.aborted) {
              ws.destroy();
              try {
                fs.rmSync(partPath, { force: true });
              } catch {
                // Ignore
              }
              return;
            }
            const buf = Buffer.from(value);
            hasher.update(buf);
            if (!ws.write(buf)) {
              await new Promise<void>((resolve) => ws.once('drain', resolve));
            }
            downloaded += buf.length;
            const now = Date.now();
            if (now - lastTickTime >= 250) {
              const dtSec = Math.max(0.05, (now - lastTickTime) / 1000);
              const speed = Math.round((downloaded - lastTickBytes) / dtSec);
              const percent = totalBytes
                ? Math.min(99, Math.round((downloaded / totalBytes) * 100))
                : 0;
              updateDownloadState({
                downloadedBytes: downloaded,
                totalBytes,
                percent,
                speedBytesPerSec: speed
              });
              lastTickTime = now;
              lastTickBytes = downloaded;
            }
          }
          await new Promise<void>((resolve, reject) => {
            ws.end(() => resolve());
            ws.on('error', reject);
          });
        } catch (streamErr) {
          ws.destroy();
          try {
            fs.rmSync(partPath, { force: true });
          } catch {
            // Ignore
          }
          throw streamErr;
        }

        if (expectedSha256) {
          const actualSha = hasher.digest('hex').toLowerCase();
          if (actualSha !== expectedSha256) {
            try {
              fs.rmSync(partPath, { force: true });
            } catch {
              // Ignore
            }
            throw new Error(
              `Update package SHA-256 verification failed (expected ${expectedSha256}, got ${actualSha})`
            );
          }
        }

        if (fs.existsSync(targetPath)) {
          fs.rmSync(targetPath, { force: true });
        }
        fs.renameSync(partPath, targetPath);

        updateDownloadState({
          status: 'downloaded',
          downloadedBytes: downloaded,
          totalBytes: totalBytes ?? downloaded,
          percent: 100,
          speedBytesPerSec: 0,
          error: null
        });
        activeDownloadAbort = null;
        return;
      } catch (err) {
        if (signal.aborted) return;
        lastError = err instanceof Error ? err.message : String(err);
      }
    }

    if (!signal.aborted) {
      updateDownloadState({
        status: 'error',
        speedBytesPerSec: 0,
        error: lastError
      });
    }
    activeDownloadAbort = null;
  })();

  return getAppUpdateDownloadState();
}

export function cancelAppUpdateDownload(): AppUpdateDownloadState {
  if (activeDownloadAbort) {
    activeDownloadAbort.abort();
    activeDownloadAbort = null;
  }
  return updateDownloadState({
    status: 'cancelled',
    speedBytesPerSec: 0,
    error: null
  });
}

export function installDownloadedAppUpdate(onBeforeDaemonExit?: () => void): {
  ok: boolean;
  message: string;
  filePath?: string;
} {
  const filePath = downloadState.filePath;
  if (downloadState.status !== 'downloaded' || !filePath || !fs.existsSync(filePath)) {
    return { ok: false, message: '尚未下载完成安装包，请先下载最新版本。' };
  }

  updateDownloadState({ status: 'installing', error: null });

  try {
    if (process.platform === 'win32') {
      const child = spawn(filePath, [], {
        detached: true,
        stdio: 'ignore',
        windowsHide: false
      });
      child.unref();
      // Gracefully stop daemon shortly after launching NSIS installer so no binary files remain locked
      setTimeout(() => {
        try {
          onBeforeDaemonExit?.();
        } catch {
          // Ignore shutdown hook error
        }
        process.exit(0);
      }, 800);
      return {
        ok: true,
        filePath,
        message: '已启动新版安装向导，Phasor 后台服务将自动退出以完成覆盖安装。'
      };
    }

    if (process.platform === 'darwin') {
      const child = spawn('open', [filePath], { detached: true, stdio: 'ignore' });
      child.unref();
      return {
        ok: true,
        filePath,
        message: '已打开新版 DMG 安装镜像，请将 Phasor 拖入 Applications 替换旧版。'
      };
    }

    if (filePath.toLowerCase().endsWith('.appimage')) {
      try {
        fs.chmodSync(filePath, 0o755);
      } catch {
        // Ignore chmod error
      }
      const child = spawn(filePath, [], { detached: true, stdio: 'ignore' });
      child.unref();
    } else {
      const child = spawn('xdg-open', [path.dirname(filePath)], {
        detached: true,
        stdio: 'ignore'
      });
      child.unref();
    }
    return {
      ok: true,
      filePath,
      message: '已启动新版安装包。'
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    updateDownloadState({ status: 'error', error: msg });
    return { ok: false, message: `启动安装程序失败：${msg}` };
  }
}
