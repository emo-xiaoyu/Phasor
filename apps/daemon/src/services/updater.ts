export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string | null;
  updateAvailable: boolean;
  releaseUrl: string;
  downloadUrl: string | null;
  releaseNotes: string | null;
  checkedAt: string;
  error: string | null;
}

export const PHASOR_CURRENT_VERSION = '0.4.0';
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

export async function checkForUpdates(
  currentVersion = PHASOR_CURRENT_VERSION
): Promise<UpdateCheckResult> {
  const checkedAt = new Date().toISOString();
  try {
    const res = await fetch(RELEASES_API_URL, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': `Phasor/${currentVersion}`
      },
      signal: AbortSignal.timeout(5000)
    });
    if (!res.ok) {
      return {
        currentVersion,
        latestVersion: null,
        updateAvailable: false,
        releaseUrl: RELEASES_PAGE_URL,
        downloadUrl: null,
        releaseNotes: null,
        checkedAt,
        error: `GitHub Releases API returned HTTP ${res.status}`
      };
    }
    const data = (await res.json()) as {
      tag_name?: string;
      html_url?: string;
      body?: string;
      assets?: Array<{ name?: string; browser_download_url?: string }>;
    };
    const latest = (data.tag_name ?? '').replace(/^v/i, '').trim() || null;
    const updateAvailable = Boolean(latest && compareSemver(latest, currentVersion) > 0);
    const assets = Array.isArray(data.assets) ? data.assets : [];
    const ext =
      process.platform === 'win32'
        ? '.exe'
        : process.platform === 'darwin'
          ? '.dmg'
          : '.AppImage';
    const matchedAsset = assets.find(
      (a) =>
        typeof a.name === 'string' &&
        a.name.toLowerCase().endsWith(ext.toLowerCase()) &&
        typeof a.browser_download_url === 'string'
    );
    return {
      currentVersion,
      latestVersion: latest,
      updateAvailable,
      releaseUrl: data.html_url || RELEASES_PAGE_URL,
      downloadUrl: matchedAsset?.browser_download_url ?? null,
      releaseNotes: typeof data.body === 'string' ? data.body.slice(0, 1200) : null,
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
      releaseNotes: null,
      checkedAt,
      error: err instanceof Error ? err.message : String(err)
    };
  }
}
