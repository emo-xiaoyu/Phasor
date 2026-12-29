import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { normalizeAcpToolKind } from './acp-registry.js';
import { ensureCodeBuddyProviderConfigDir } from './codebuddy.js';
import {
  extractImagesFromContentBlocks,
  isImageGenerationToolName
} from './media-helper.js';
import {
  buildSubprocessEnv,
  getCustomCommandPath,
  killChildProcessTree,
  resolveNodeExecutable
} from './process-helper.js';
import { serializeToolPayloadSafely } from './provider-helper.js';
import type { AdapterRunContext, AgentAdapter } from './types.js';

const WORKBUDDY_MODE_MAP = {
  plan: 'plan',
  'accept-edits': 'acceptEdits',
  'full-auto': 'bypassPermissions',
  ask: 'default'
} as const;

const WORKBUDDY_EFFORT_MAP = {
  low: 'low',
  medium: 'medium',
  high: 'high',
  xhigh: 'xhigh',
  max: 'max',
  ultra: 'max'
} as const;

const CONFLICTING_THIRD_PARTY_ENV_KEYS = [
  'OPENAI_BASE_URL',
  'OPENAI_API_KEY',
  'ANTHROPIC_BASE_URL',
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_AUTH_TOKEN'
];

export const WORKBUDDY_DEFAULT_MODELS = [
  'auto',
  'glm-5v-turbo',
  'glm-5.1',
  'glm-5.0-turbo',
  'glm-5.0',
  'glm-4.7',
  'kimi-k2.5',
  'minimax-m2.7',
  'deepseek-v3-2-volc'
];

export function resolveWorkBuddyInstallDir(): string | null {
  const candidates: string[] = [];
  if (process.platform === 'win32') {
    const progFiles = process.env.ProgramFiles || 'C:\\Program Files';
    const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    candidates.push(
      path.join(progFiles, 'WorkBuddy'),
      path.join(localAppData, 'Programs', 'WorkBuddy'),
      path.join(localAppData, 'WorkBuddy')
    );
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/WorkBuddy.app/Contents',
      path.join(os.homedir(), 'Applications', 'WorkBuddy.app', 'Contents')
    );
  } else {
    candidates.push('/opt/WorkBuddy', path.join(os.homedir(), '.local', 'share', 'WorkBuddy'));
  }

  for (const dir of candidates) {
    const winEntry = path.join(
      dir,
      'resources',
      'app.asar.unpacked',
      'cli',
      'dist',
      'codebuddy-lite-wb.mjs'
    );
    if (fs.existsSync(winEntry)) return dir;
    const macEntry = path.join(
      dir,
      'Resources',
      'app.asar.unpacked',
      'cli',
      'dist',
      'codebuddy-lite-wb.mjs'
    );
    if (fs.existsSync(macEntry)) return dir;
  }
  return null;
}

export function resolveWorkBuddyCliPath(customPath?: string | null): string | null {
  const candidateCustom = customPath?.trim() || getCustomCommandPath('workbuddy');
  if (candidateCustom && fs.existsSync(candidateCustom)) {
    try {
      if (fs.statSync(candidateCustom).isDirectory()) {
        for (const resFolder of ['resources', 'Resources']) {
          const entry = path.join(
            candidateCustom,
            resFolder,
            'app.asar.unpacked',
            'cli',
            'dist',
            'codebuddy-lite-wb.mjs'
          );
          if (fs.existsSync(entry)) return entry;
        }
      } else {
        return candidateCustom;
      }
    } catch {
      return candidateCustom;
    }
  }
  const installDir = resolveWorkBuddyInstallDir();
  if (!installDir) return null;
  const winPath = path.join(
    installDir,
    'resources',
    'app.asar.unpacked',
    'cli',
    'dist',
    'codebuddy-lite-wb.mjs'
  );
  if (fs.existsSync(winPath)) return winPath;
  const macPath = path.join(
    installDir,
    'Resources',
    'app.asar.unpacked',
    'cli',
    'dist',
    'codebuddy-lite-wb.mjs'
  );
  if (fs.existsSync(macPath)) return macPath;
  return null;
}

export function resolveWorkBuddyNodePath(): string {
  const versionsDir = path.join(os.homedir(), '.workbuddy', 'binaries', 'node', 'versions');
  const binRel = process.platform === 'win32' ? 'node.exe' : path.join('bin', 'node');
  const currentBin = path.join(versionsDir, 'current', binRel);
  if (fs.existsSync(currentBin)) return currentBin;
  try {
    if (fs.existsSync(versionsDir)) {
      const entries = fs
        .readdirSync(versionsDir, { withFileTypes: true })
        .filter((e) => e.isDirectory() && e.name !== 'current')
        .map((e) => e.name)
        .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
      for (const ver of entries) {
        const candidate = path.join(versionsDir, ver, binRel);
        if (fs.existsSync(candidate)) return candidate;
      }
    }
  } catch {
    // Ignore scan failure
  }
  return resolveNodeExecutable();
}

function getPhasorDataDir(): string {
  return process.env.PHASOR_DATA_DIR || path.join(os.homedir(), '.phasor');
}

export interface WorkBuddyAuthRecord {
  accessToken: string;
  refreshToken?: string;
  uid?: string;
  nickname?: string;
  email?: string;
  domain?: string;
  savedAt?: number;
  expiresAt?: number;
}

export function readWorkBuddySlotAuth(
  slotDir: string | null | undefined
): WorkBuddyAuthRecord | null {
  if (!slotDir) return null;
  const authPath = path.join(slotDir, 'workbuddy-auth.json');
  if (!fs.existsSync(authPath)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(authPath, 'utf8')) as Partial<WorkBuddyAuthRecord>;
    if (typeof raw?.expiresAt === 'number' && raw.expiresAt <= Date.now()) {
      return null;
    }
    if (typeof raw?.accessToken === 'string' && raw.accessToken.trim()) {
      return {
        accessToken: raw.accessToken.trim(),
        refreshToken: typeof raw.refreshToken === 'string' ? raw.refreshToken.trim() : undefined,
        uid: typeof raw.uid === 'string' ? raw.uid.trim() : undefined,
        nickname: typeof raw.nickname === 'string' ? raw.nickname.trim() : undefined,
        email: typeof raw.email === 'string' ? raw.email.trim() : undefined,
        domain: typeof raw.domain === 'string' ? raw.domain.trim() : undefined,
        savedAt: typeof raw.savedAt === 'number' ? raw.savedAt : undefined,
        expiresAt: typeof raw.expiresAt === 'number' ? raw.expiresAt : undefined
      };
    }
  } catch {
    // Ignore malformed auth file
  }
  return null;
}

export function findAnyWorkBuddySlotAuth(
  preferredSlotDir?: string | null
): { auth: WorkBuddyAuthRecord; slotDir: string } | null {
  if (preferredSlotDir?.trim()) {
    const trimmed = preferredSlotDir.trim();
    const direct = readWorkBuddySlotAuth(trimmed);
    return direct ? { auth: direct, slotDir: trimmed } : null;
  }
  const accountsRoot = path.join(getPhasorDataDir(), 'accounts', 'workbuddy');
  const defaultDir = path.join(accountsRoot, 'default');
  const defaultAuth = readWorkBuddySlotAuth(defaultDir);
  if (defaultAuth) return { auth: defaultAuth, slotDir: defaultDir };
  try {
    if (fs.existsSync(accountsRoot)) {
      const dirs = fs
        .readdirSync(accountsRoot, { withFileTypes: true })
        .filter((e) => e.isDirectory() && e.name !== 'default')
        .map((e) => path.join(accountsRoot, e.name));
      let best: { auth: WorkBuddyAuthRecord; slotDir: string; savedAt: number } | null = null;
      for (const dir of dirs) {
        const rec = readWorkBuddySlotAuth(dir);
        if (!rec) continue;
        const ts = rec.savedAt ?? 0;
        if (!best || ts >= best.savedAt) {
          best = { auth: rec, slotDir: dir, savedAt: ts };
        }
      }
      if (best) return { auth: best.auth, slotDir: best.slotDir };
    }
  } catch {
    // Ignore account root scan errors
  }
  return null;
}

export function readCodeBuddySlotAuth(
  slotDir: string | null | undefined
): WorkBuddyAuthRecord | null {
  if (!slotDir) return null;
  const authPath = path.join(slotDir, 'codebuddy-auth.json');
  if (!fs.existsSync(authPath)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(authPath, 'utf8')) as Partial<WorkBuddyAuthRecord>;
    if (typeof raw?.expiresAt === 'number' && raw.expiresAt <= Date.now()) {
      return null;
    }
    if (typeof raw?.accessToken === 'string' && raw.accessToken.trim()) {
      return {
        accessToken: raw.accessToken.trim(),
        refreshToken: typeof raw.refreshToken === 'string' ? raw.refreshToken.trim() : undefined,
        uid: typeof raw.uid === 'string' ? raw.uid.trim() : undefined,
        nickname: typeof raw.nickname === 'string' ? raw.nickname.trim() : undefined,
        email: typeof raw.email === 'string' ? raw.email.trim() : undefined,
        domain: typeof raw.domain === 'string' ? raw.domain.trim() : undefined,
        savedAt: typeof raw.savedAt === 'number' ? raw.savedAt : undefined,
        expiresAt: typeof raw.expiresAt === 'number' ? raw.expiresAt : undefined
      };
    }
  } catch {
    // Ignore malformed auth file
  }
  return null;
}

export function findAnyCodeBuddySlotAuth(
  preferredSlotDir?: string | null
): { auth: WorkBuddyAuthRecord; slotDir: string } | null {
  if (preferredSlotDir?.trim()) {
    const trimmed = preferredSlotDir.trim();
    const direct = readCodeBuddySlotAuth(trimmed);
    return direct ? { auth: direct, slotDir: trimmed } : null;
  }
  const accountsRoot = path.join(getPhasorDataDir(), 'accounts', 'codebuddy');
  const defaultDir = path.join(accountsRoot, 'default');
  const defaultAuth = readCodeBuddySlotAuth(defaultDir);
  if (defaultAuth) return { auth: defaultAuth, slotDir: defaultDir };
  try {
    if (fs.existsSync(accountsRoot)) {
      const dirs = fs
        .readdirSync(accountsRoot, { withFileTypes: true })
        .filter((e) => e.isDirectory() && e.name !== 'default')
        .map((e) => path.join(accountsRoot, e.name));
      let best: { auth: WorkBuddyAuthRecord; slotDir: string; savedAt: number } | null = null;
      for (const dir of dirs) {
        const rec = readCodeBuddySlotAuth(dir);
        if (!rec) continue;
        const ts = rec.savedAt ?? 0;
        if (!best || ts >= best.savedAt) {
          best = { auth: rec, slotDir: dir, savedAt: ts };
        }
      }
      if (best) return { auth: best.auth, slotDir: best.slotDir };
    }
  } catch {
    // Ignore account root scan errors
  }
  return null;
}

export interface WorkBuddyCatalogModel {
  id: string;
  label: string;
  description?: string;
  isDefault?: boolean;
  supportedEfforts: Array<'low' | 'medium' | 'high' | 'xhigh' | 'max'>;
}

export interface WorkBuddyLocalCatalog {
  userId: string | null;
  shortUserId: string | null;
  models: WorkBuddyCatalogModel[];
  defaultModel: string | null;
}

const WORKBUDDY_INTERNAL_MODEL_RE =
  /^(completion-|codewise-|hunyuan-image-|kling-video-|minimax-video-|hunyuan-3b$|hunyuan-7b-dense$|wb-lite$|quick-answer$|hy4ctrl$|hy4dev|hy4-preview-ctrl$|hy4-preview-exp$|default-1\.[12]$|default$)|-taco-completion$/i;

interface RawWorkBuddyModelEntry {
  id?: string;
  name?: string;
  credits?: string;
  isDefault?: boolean;
  hidden?: boolean;
  supportsToolCall?: boolean;
  supportsReasoning?: boolean;
  descriptionZh?: string;
  descriptionEn?: string;
  reasoning?: {
    supportedEfforts?: string[];
  };
}

function normalizeWorkBuddyEfforts(
  entry: RawWorkBuddyModelEntry
): Array<'low' | 'medium' | 'high' | 'xhigh' | 'max'> {
  const allowed = new Set(['low', 'medium', 'high', 'xhigh', 'max']);
  const explicit = (entry.reasoning?.supportedEfforts ?? []).filter(
    (e): e is 'low' | 'medium' | 'high' | 'xhigh' | 'max' => allowed.has(e)
  );
  if (explicit.length > 0) return explicit;
  if (entry.supportsReasoning === false) return [];
  return ['low', 'medium', 'high'];
}

export function readWorkBuddyLocalCatalog(
  wbDir = path.join(os.homedir(), '.workbuddy')
): WorkBuddyLocalCatalog {
  let userId: string | null = null;
  let rawModels: RawWorkBuddyModelEntry[] = [];

  // 1. Prefer account-synced local_storage entry containing userId + live models
  const lsDir = path.join(wbDir, 'local_storage');
  try {
    if (fs.existsSync(lsDir)) {
      const files = fs
        .readdirSync(lsDir)
        .filter((f) => /^(wb_)?entry_[a-f0-9]+\.info$/i.test(f))
        .map((f) => {
          const full = path.join(lsDir, f);
          return {
            full,
            isWb: f.startsWith('wb_'),
            mtime: fs.statSync(full).mtimeMs,
            size: fs.statSync(full).size
          };
        })
        .filter((f) => f.size > 1000 && f.size < 2 * 1024 * 1024)
        .sort((a, b) => (a.isWb !== b.isWb ? (a.isWb ? -1 : 1) : b.mtime - a.mtime));

      for (const file of files) {
        try {
          const text = fs.readFileSync(file.full, 'utf8');
          if (!text.includes('"models"') || !text.includes('"userId"')) continue;
          const parsed = JSON.parse(text) as unknown;
          const first = Array.isArray(parsed) ? parsed[0] : parsed;
          if (first && typeof first === 'object') {
            const rec = first as { userId?: unknown; data?: { models?: unknown } };
            if (typeof rec.userId === 'string' && rec.userId.trim()) {
              userId = rec.userId.trim();
            }
            if (Array.isArray(rec.data?.models) && rec.data.models.length > 0) {
              rawModels = rec.data.models as RawWorkBuddyModelEntry[];
              break;
            }
          }
        } catch {
          // Skip non-JSON or unrelated local_storage entries
        }
      }
    }
  } catch {
    // Ignore local_storage scan error
  }

  // 2. Fallback to product config cache if local_storage had no models
  if (rawModels.length === 0) {
    const cacheDir = path.join(wbDir, 'cache');
    try {
      if (fs.existsSync(cacheDir)) {
        const cfgFiles = fs
          .readdirSync(cacheDir)
          .filter((f) => f.startsWith('acc-product-config') && f.endsWith('.json'))
          .map((f) => ({
            full: path.join(cacheDir, f),
            mtime: fs.statSync(path.join(cacheDir, f)).mtimeMs
          }))
          .sort((a, b) => b.mtime - a.mtime);
        for (const cfg of cfgFiles) {
          try {
            const parsed = JSON.parse(fs.readFileSync(cfg.full, 'utf8')) as { models?: unknown };
            if (Array.isArray(parsed.models) && parsed.models.length > 0) {
              rawModels = parsed.models as RawWorkBuddyModelEntry[];
              break;
            }
          } catch {
            // Skip malformed cache
          }
        }
      }
    } catch {
      // Ignore cache scan error
    }
  }

  // 3. Fallback userId scan from user-<uuid>-* directory names
  if (!userId) {
    try {
      if (fs.existsSync(wbDir)) {
        const match = fs
          .readdirSync(wbDir)
          .map((name) => name.match(/^user-([a-f0-9-]{8,})-/i)?.[1])
          .find(Boolean);
        if (match) userId = match;
      }
    } catch {
      // Ignore
    }
  }

  const seen = new Set<string>();
  const models: WorkBuddyCatalogModel[] = [];
  let defaultModel: string | null = null;

  for (const item of rawModels) {
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    if (!id || seen.has(id) || item.hidden) continue;
    if (WORKBUDDY_INTERNAL_MODEL_RE.test(id)) continue;
    // Skip models that explicitly do not support tool calls unless they are tier presets (fast/balanced/deep)
    if (item.supportsToolCall === false && !/^(fast|balanced|deep)-model$/i.test(id)) continue;
    seen.add(id);
    const name = (typeof item.name === 'string' && item.name.trim()) || id;
    const rawCredit = typeof item.credits === 'string' ? item.credits.trim() : '';
    const localizedCredit = rawCredit
      ? rawCredit
          .replace(/\bcredits?\b/gi, '积分')
          .replace(/\s+/g, ' ')
          .trim()
      : '';
    const creditHint = localizedCredit
      ? localizedCredit.includes('积分')
        ? ` · ${localizedCredit}`
        : ` · ${localizedCredit} 积分`
      : '';
    const isDef = item.isDefault === true;
    if (isDef && !defaultModel) defaultModel = id;
    models.push({
      id,
      label: `${name}${creditHint}`,
      description: item.descriptionZh?.trim() || item.descriptionEn?.trim() || undefined,
      isDefault: isDef,
      supportedEfforts: normalizeWorkBuddyEfforts(item)
    });
  }

  // 4. Merge user custom models from ~/.workbuddy/models.json
  const customModelsPath = path.join(wbDir, 'models.json');
  try {
    if (fs.existsSync(customModelsPath)) {
      const parsed = JSON.parse(fs.readFileSync(customModelsPath, 'utf8')) as unknown;
      const list = Array.isArray(parsed)
        ? parsed
        : parsed &&
            typeof parsed === 'object' &&
            Array.isArray((parsed as { models?: unknown }).models)
          ? (parsed as { models: unknown[] }).models
          : [];
      for (const entry of list) {
        if (!entry || typeof entry !== 'object') continue;
        const m = entry as RawWorkBuddyModelEntry & { vendor?: string };
        const id = typeof m.id === 'string' ? m.id.trim() : '';
        if (!id || seen.has(id)) continue;
        seen.add(id);
        const name = (typeof m.name === 'string' && m.name.trim()) || id;
        models.push({
          id,
          label: m.vendor ? `${name} (${m.vendor})` : name,
          description: m.vendor ? `Custom model via ${m.vendor}` : 'Custom WorkBuddy model',
          isDefault: false,
          supportedEfforts: normalizeWorkBuddyEfforts(m)
        });
      }
    }
  } catch {
    // Ignore malformed custom models.json
  }

  if (models.length === 0) {
    for (const id of WORKBUDDY_DEFAULT_MODELS) {
      models.push({
        id,
        label: id === 'auto' ? 'Auto (WorkBuddy)' : id,
        description: 'WorkBuddy Desktop bundled model',
        isDefault: id === 'auto',
        supportedEfforts: ['low', 'medium', 'high']
      });
    }
    defaultModel = 'auto';
  } else {
    // Ensure 'auto' option is available at the top if not already present
    if (!seen.has('auto')) {
      models.unshift({
        id: 'auto',
        label: 'Auto (WorkBuddy)',
        description: '自动路由最佳模型',
        isDefault: !defaultModel,
        supportedEfforts: ['low', 'medium', 'high']
      });
    }
    if (!defaultModel) {
      defaultModel = models[0]?.id ?? 'auto';
      if (models[0]) models[0].isDefault = true;
    }
  }

  const shortUserId = userId ? userId.replace(/-/g, '').slice(0, 8) : null;
  return { userId, shortUserId, models, defaultModel };
}

export interface WorkBuddyResourceSummary {
  tierLabel: string;
  planName: string;
  totalCredits: number;
  remainCredits: number;
  usedCredits: number;
  usedPercent: number;
  remainingPercent: number;
  resetAt: string | null;
  summaryText: string;
}

export async function fetchWorkBuddyResourceSummary(
  auth: WorkBuddyAuthRecord,
  timeoutMs = 5000
): Promise<WorkBuddyResourceSummary | null> {
  const baseDomain = (auth.domain?.trim() || 'https://www.workbuddy.cn').replace(/\/+$/, '');
  const endpoint = `${baseDomain}/billing/meter/get-user-resource-summary`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${auth.accessToken}`
    };
    if (auth.uid) {
      headers['X-User-Id'] = auth.uid;
    }
    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: '{}',
      signal: controller.signal
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      data?: {
        Packages?: Array<{
          PackageCode?: string;
          SubscriptionPackageName?: string;
          IsPaidUser?: boolean;
          CycleTotalCapacity?: string | number;
          CycleRemainCapacity?: string | number;
          CycleUsedCapacity?: string | number;
          CycleFrozenCapacity?: string | number;
          CycleEndTime?: string | number;
          EndTime?: string | number;
          CapacityUnit?: string;
        }>;
      };
    };
    const packages = json?.data?.Packages;
    if (!Array.isArray(packages) || packages.length === 0) return null;

    let total = 0;
    let remain = 0;
    let used = 0;
    let tierLabel = '体验版';
    let resetAt: string | null = null;

    for (const pkg of packages) {
      const t = Number(pkg.CycleTotalCapacity ?? 0);
      const r = Number(pkg.CycleRemainCapacity ?? 0);
      const u = Number(pkg.CycleUsedCapacity ?? 0);
      if (Number.isFinite(t) && t > 0) total += t;
      if (Number.isFinite(r) && r >= 0) remain += r;
      if (Number.isFinite(u) && u >= 0) used += u;
      if (pkg.SubscriptionPackageName?.trim()) {
        tierLabel = pkg.SubscriptionPackageName.trim();
      } else if (pkg.IsPaidUser) {
        tierLabel = '专业版';
      }
      const rawEnd = pkg.CycleEndTime ?? pkg.EndTime;
      if (!resetAt && rawEnd) {
        const ms =
          typeof rawEnd === 'number'
            ? rawEnd < 1e12
              ? rawEnd * 1000
              : rawEnd
            : Date.parse(String(rawEnd));
        if (Number.isFinite(ms) && ms > Date.now()) {
          resetAt = new Date(ms).toISOString();
        }
      }
    }

    if (total <= 0 && remain <= 0 && used <= 0) return null;
    const effectiveTotal = total > 0 ? total : remain + used;
    const remainingPercent =
      effectiveTotal > 0
        ? Math.max(0, Math.min(100, Math.round((remain / effectiveTotal) * 100)))
        : 0;
    const usedPercent = Math.max(0, Math.min(100, 100 - remainingPercent));
    const round2 = (n: number) => Math.round(n * 100) / 100;
    const remainR = round2(remain);
    const usedR = round2(used);
    const totalR = round2(effectiveTotal);

    return {
      tierLabel,
      planName: `WorkBuddy · ${tierLabel}`,
      totalCredits: totalR,
      remainCredits: remainR,
      usedCredits: usedR,
      usedPercent,
      remainingPercent,
      resetAt,
      summaryText: `积分余额 ${remainR} · 本月剩 ${remainingPercent}%`
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function resolveWorkBuddyVersion(): string | null {
  const installDir = resolveWorkBuddyInstallDir();
  if (!installDir) return null;
  const versionFile = path.join(installDir, 'version');
  if (fs.existsSync(versionFile)) {
    try {
      const raw = fs.readFileSync(versionFile, 'utf8').trim();
      if (raw) return raw.split(/\r?\n/)[0]?.trim() || null;
    } catch {
      // Ignore read error
    }
  }
  return null;
}

export function buildWorkBuddyMcpConfigJson(ctx: AdapterRunContext): string | null {
  const servers = ctx.mcpServers ?? [];
  if (servers.length === 0) return null;
  const mcpServers: Record<string, Record<string, unknown>> = {};
  for (const s of servers) {
    // Preserve exact MCP server key (e.g. phasor-workbench) without normalizing hyphens
    const envObj: Record<string, string> = {};
    for (const item of s.env ?? []) {
      if (item.name) envObj[item.name] = item.value;
    }
    mcpServers[s.name] = {
      command: s.command,
      args: s.args ?? [],
      ...(Object.keys(envObj).length > 0 ? { env: envObj } : {})
    };
  }
  if (Object.keys(mcpServers).length === 0) return null;
  return JSON.stringify({ mcpServers });
}

function extractToolLocations(
  input: Record<string, unknown>
): Array<{ path: string; line?: number }> {
  const filePath =
    (typeof input.file_path === 'string' && input.file_path) ||
    (typeof input.path === 'string' && input.path) ||
    (typeof input.target_file === 'string' && input.target_file) ||
    '';
  if (!filePath) return [];
  const line =
    typeof input.line === 'number'
      ? input.line
      : typeof input.start_line === 'number'
        ? input.start_line
        : undefined;
  return [{ path: filePath, ...(line ? { line } : {}) }];
}

function isRateLimitErrorText(text: string): boolean {
  return /429|rate[\s_-]?limit|too many requests|quota[\s_-]?exceeded|限流|额度不足/i.test(text);
}

function isAuthErrorText(text: string): boolean {
  return /authentication required|please use \/login|unauthenticated|401|unauthorized|not logged in|invalid api key/i.test(
    text
  );
}

export interface WorkBuddyStreamState {
  accumulatedText: string;
  sawStreamDelta: boolean;
  sawStreamThinking: boolean;
  stepStreamedText: boolean;
  stepStreamedThinking: boolean;
  emittedFinalMessage: boolean;
  sessionId: string | null;
  toolNamesById: Map<string, string>;
  hadError: boolean;
  lastErrorText: string | null;
}

export function createWorkBuddyStreamState(): WorkBuddyStreamState {
  return {
    accumulatedText: '',
    sawStreamDelta: false,
    sawStreamThinking: false,
    stepStreamedText: false,
    stepStreamedThinking: false,
    emittedFinalMessage: false,
    sessionId: null,
    toolNamesById: new Map(),
    hadError: false,
    lastErrorText: null
  };
}

export function flushWorkBuddyStepStreams(
  state: WorkBuddyStreamState,
  ctx: AdapterRunContext
): void {
  if (state.stepStreamedThinking) {
    ctx.emitDelta?.({ channel: 'thought', title: 'Thinking', delta: '', done: true });
    state.stepStreamedThinking = false;
  }
  if (state.stepStreamedText) {
    ctx.emitDelta?.({ channel: 'message', title: 'WorkBuddy', delta: '', done: true });
    state.stepStreamedText = false;
  }
}

export function processWorkBuddyStreamLine(
  line: string,
  state: WorkBuddyStreamState,
  ctx: AdapterRunContext
): void {
  const trimmed = line.trim();
  if (!trimmed?.startsWith('{')) return;
  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    return;
  }

  const type = String(obj.type ?? '');
  const sessionId = typeof obj.session_id === 'string' ? obj.session_id : null;
  if (sessionId && sessionId !== state.sessionId) {
    state.sessionId = sessionId;
    ctx.onSessionId?.(sessionId);
  }

  if (type === 'system' && obj.subtype === 'init') {
    const cmds = Array.isArray(obj.slash_commands)
      ? obj.slash_commands
          .filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
          .map((name) => ({
            name: name.replace(/^\//, ''),
            description: `WorkBuddy /${name.replace(/^\//, '')}`
          }))
      : [];
    if (cmds.length > 0) {
      ctx.onCommandsUpdate?.(cmds);
    }
    return;
  }

  if (type === 'stream_event') {
    const parentToolUseId =
      typeof obj.parent_tool_use_id === 'string' && obj.parent_tool_use_id
        ? obj.parent_tool_use_id
        : undefined;
    if (parentToolUseId) return;
    const ev = (obj.event ?? {}) as Record<string, unknown>;
    const evType = String(ev.type ?? '');
    if (evType === 'content_block_delta') {
      const delta = (ev.delta ?? {}) as Record<string, unknown>;
      const deltaType = String(delta.type ?? '');
      if (deltaType === 'thinking_delta' && typeof delta.thinking === 'string') {
        state.sawStreamThinking = true;
        state.stepStreamedThinking = true;
        ctx.emitDelta?.({ channel: 'thought', title: 'Thinking', delta: delta.thinking });
      } else if (deltaType === 'text_delta' && typeof delta.text === 'string') {
        if (state.stepStreamedThinking) {
          ctx.emitDelta?.({ channel: 'thought', title: 'Thinking', delta: '', done: true });
          state.stepStreamedThinking = false;
        }
        state.sawStreamDelta = true;
        state.stepStreamedText = true;
        state.accumulatedText += delta.text;
        ctx.emitDelta?.({ channel: 'message', title: 'WorkBuddy', delta: delta.text });
      }
    }
    return;
  }

  if (type === 'assistant') {
    const msg = (obj.message ?? {}) as Record<string, unknown>;
    const content = Array.isArray(msg.content)
      ? (msg.content as Array<Record<string, unknown>>)
      : [];
    const parentToolUseId =
      typeof obj.parent_tool_use_id === 'string' && obj.parent_tool_use_id
        ? obj.parent_tool_use_id
        : undefined;

    for (const block of content) {
      const bType = String(block.type ?? '');
      if (bType === 'thinking' && typeof block.thinking === 'string' && block.thinking.trim()) {
        if (parentToolUseId) {
          ctx.emit({
            type: 'thought',
            title: 'Thinking',
            content: block.thinking,
            meta: { parentToolUseId }
          });
        } else if (state.stepStreamedThinking) {
          ctx.emitDelta?.({ channel: 'thought', title: 'Thinking', delta: '', done: true });
          state.stepStreamedThinking = false;
        } else {
          ctx.emit({
            type: 'thought',
            title: 'Thinking',
            content: block.thinking
          });
        }
      } else if (bType === 'text' && typeof block.text === 'string' && block.text) {
        if (parentToolUseId) {
          ctx.emit({
            type: 'message',
            title: 'WorkBuddy',
            content: block.text,
            meta: { parentToolUseId }
          });
        } else if (state.stepStreamedText) {
          ctx.emitDelta?.({ channel: 'message', title: 'WorkBuddy', delta: '', done: true });
          state.stepStreamedText = false;
          state.emittedFinalMessage = true;
        } else {
          if (state.stepStreamedThinking) {
            ctx.emitDelta?.({ channel: 'thought', title: 'Thinking', delta: '', done: true });
            state.stepStreamedThinking = false;
          }
          state.accumulatedText += block.text;
          state.emittedFinalMessage = true;
          ctx.emit({
            type: 'message',
            title: 'WorkBuddy',
            content: block.text
          });
        }
      } else if (bType === 'image') {
        const imgs = extractImagesFromContentBlocks(block, {
          prefix: 'workbuddy',
          captionFallback: 'WorkBuddy Generated Image'
        });
        for (const img of imgs) {
          if (!parentToolUseId) state.emittedFinalMessage = true;
          ctx.emit({
            type: 'message',
            title: 'WorkBuddy',
            content: `![${img.caption}](${img.filePath})`,
            ...(parentToolUseId ? { meta: { parentToolUseId } } : {})
          });
        }
      } else if (bType === 'tool_use') {
        if (!parentToolUseId) {
          flushWorkBuddyStepStreams(state, ctx);
        }
        const rawToolName = String(block.name ?? 'tool');
        const toolCallId = String(block.id ?? `wb-tool-${Date.now()}`);
        const rawInput = (block.input ?? {}) as Record<string, unknown>;
        // Unwrap WorkBuddy's DeferExecuteTool({ toolName, params }) wrapper so MCP tools like phasor_delegate_agents render natively
        const isDeferredWrapper =
          rawToolName.toLowerCase() === 'deferexecutetool' &&
          typeof rawInput.toolName === 'string' &&
          rawInput.toolName.trim().length > 0;
        const toolName = isDeferredWrapper ? String(rawInput.toolName).trim() : rawToolName;
        const input =
          isDeferredWrapper && rawInput.params && typeof rawInput.params === 'object'
            ? (rawInput.params as Record<string, unknown>)
            : rawInput;
        state.toolNamesById.set(toolCallId, toolName);
        const acpKind = normalizeAcpToolKind(null, toolName);
        const locations = extractToolLocations(input);
        const isSubagent =
          toolName === 'Agent' ||
          toolName === 'Task' ||
          toolName.toLowerCase().includes('phasor_delegate_agents') ||
          toolName.toLowerCase().includes('phasor_spawn_worker');
        const serializedContent = serializeToolPayloadSafely(toolName, input, 1800);
        let safeRawInput: unknown = serializedContent;
        try {
          safeRawInput = JSON.parse(serializedContent);
        } catch {
          safeRawInput = serializedContent;
        }

        ctx.emit({
          type: 'tool_call',
          title: toolName,
          content: serializedContent,
          filePath: locations[0]?.path,
          meta: {
            toolName,
            toolCallId,
            acpKind,
            locations,
            rawInput: safeRawInput,
            ...(parentToolUseId ? { parentToolUseId } : {}),
            ...(isSubagent
              ? {
                  stepType: 'subagent',
                  subagentRole: String(
                    input.subagent_type ?? input.description ?? input.summary ?? 'Subagent'
                  )
                }
              : {})
          }
        });
      }
    }
    return;
  }

  if (type === 'user') {
    const msg = (obj.message ?? {}) as Record<string, unknown>;
    const content = Array.isArray(msg.content)
      ? (msg.content as Array<Record<string, unknown>>)
      : [];
    const parentToolUseId =
      typeof obj.parent_tool_use_id === 'string' && obj.parent_tool_use_id
        ? obj.parent_tool_use_id
        : undefined;

    for (const block of content) {
      if (block.type === 'tool_result') {
        const toolCallId = String(block.tool_use_id ?? '');
        const toolName = state.toolNamesById.get(toolCallId) ?? 'tool';
        const rawContent =
          typeof block.content === 'string'
            ? block.content
            : serializeToolPayloadSafely(toolName, block.content ?? '', 4000);
        ctx.emit({
          type: 'tool_result',
          title: toolName,
          content: rawContent.slice(0, 4000),
          meta: {
            toolName,
            toolCallId,
            acpKind: normalizeAcpToolKind(null, toolName),
            hasError: Boolean(block.is_error),
            ...(parentToolUseId ? { parentToolUseId } : {})
          }
        });
        if (!block.is_error && isImageGenerationToolName(toolName)) {
          const imgs = extractImagesFromContentBlocks(block.content, {
            prefix: 'workbuddy',
            captionFallback: 'WorkBuddy Generated Image'
          });
          for (const img of imgs) {
            if (!parentToolUseId) state.emittedFinalMessage = true;
            ctx.emit({
              type: 'message',
              title: 'WorkBuddy',
              content: `![${img.caption}](${img.filePath})`,
              ...(parentToolUseId ? { meta: { parentToolUseId } } : {})
            });
          }
        }
      }
    }
    return;
  }

  if (type === 'result') {
    flushWorkBuddyStepStreams(state, ctx);
    const usage = (obj.usage ?? {}) as Record<string, unknown>;
    const modelUsage = (obj.modelUsage ?? {}) as Record<string, Record<string, unknown>>;
    const firstModelStats = Object.values(modelUsage)[0];
    const inputTokens = Number(usage.input_tokens ?? firstModelStats?.inputTokens ?? 0);
    const outputTokens = Number(usage.output_tokens ?? firstModelStats?.outputTokens ?? 0);
    const contextWindowSize = Number(firstModelStats?.contextWindow ?? 168_000);
    if (inputTokens > 0 || outputTokens > 0 || contextWindowSize > 0) {
      ctx.onUsage?.({
        inputTokens,
        outputTokens,
        contextUsedTokens: inputTokens + outputTokens,
        contextWindowSize
      });
    }

    const errors = Array.isArray(obj.errors) ? obj.errors.map(String) : [];
    const resultText = typeof obj.result === 'string' ? obj.result : '';
    if (obj.is_error || errors.length > 0) {
      state.hadError = true;
      const errText = errors.join('; ') || resultText || 'WorkBuddy execution failed';
      state.lastErrorText = errText;
      if (isRateLimitErrorText(errText)) {
        ctx.emit({ type: 'rate_limited', title: 'WorkBuddy Rate Limited', content: errText });
      } else if (isAuthErrorText(errText)) {
        ctx.emit({
          type: 'error',
          title: 'WorkBuddy Authentication Required',
          content: `WorkBuddy 未登录或认证已失效：${errText}。请在「账号」中登录 WorkBuddy 或配置服务商分发。`,
          meta: { errorCategory: 'auth_expired' }
        });
      } else {
        ctx.emit({ type: 'error', title: 'WorkBuddy Error', content: errText });
      }
    } else if (resultText && !state.accumulatedText.trim() && !state.emittedFinalMessage) {
      state.accumulatedText = resultText;
      state.emittedFinalMessage = true;
      ctx.emit({ type: 'message', title: 'WorkBuddy', content: resultText });
    }
  }
}

export function mergeWorkBuddyNoProxy(
  envOverrides: Record<string, string>,
  hostEnv: NodeJS.ProcessEnv = process.env
): string {
  const defaultNoProxy =
    'localhost,127.0.0.1,::1,.workbuddy.cn,www.workbuddy.cn,.codebuddy.cn,www.codebuddy.cn,.tencent.com';
  const rawParts = [
    envOverrides.NO_PROXY,
    envOverrides.no_proxy,
    hostEnv.NO_PROXY,
    hostEnv.no_proxy,
    defaultNoProxy
  ]
    .filter(Boolean)
    .flatMap((v) => String(v).split(','))
    .map((s) => s.trim())
    .filter(Boolean);
  return [...new Set(rawParts)].join(',');
}

export const workbuddyAdapter: AgentAdapter = {
  id: 'workbuddy',
  label: 'WorkBuddy',
  mode: 'cli',
  transport: 'stream-json',
  tier: 'extended',
  acpProtocolMode: 'hybrid_bridge',
  capabilities: {
    supportsEffort: true,
    supportsMode: true,
    supportsResume: true,
    supportsFork: false,
    supportsApproval: true,
    supportsAcpFallback: false,
    supportedTransports: ['native']
  },
  commandName: 'workbuddy',
  installCommandHint: 'Install WorkBuddy Desktop (https://www.workbuddy.cn)',
  description: 'Tencent WorkBuddy Desktop bundled engine (stream-json headless + MCP + Skills)',
  async run(ctx: AdapterRunContext): Promise<void> {
    const cliPath = resolveWorkBuddyCliPath();
    if (!cliPath) {
      const msg =
        '未检测到 WorkBuddy 桌面端内置引擎（codebuddy-lite-wb.mjs）。请先安装 WorkBuddy 桌面端后再试。';
      ctx.emit({ type: 'error', title: 'WorkBuddy Not Found', content: msg });
      throw new Error(msg);
    }

    const nodeBin = resolveWorkBuddyNodePath();
    let effectiveCtx = ctx;
    let unsetEnvKeys: string[] = [];

    if (ctx.providerConfig) {
      if (ctx.providerConfig.protocol === 'anthropic') {
        const msg = `WorkBuddy 自定义模型仅支持 OpenAI 兼容协议接口，不支持纯 Anthropic 协议端点（${ctx.providerConfig.name}）。请在服务商配置中填写 OpenAI 兼容地址。`;
        ctx.emit({ type: 'error', title: 'Unsupported Provider Protocol', content: msg });
        throw new Error(msg);
      }
      const provisioned = ensureCodeBuddyProviderConfigDir(ctx.providerConfig, ctx.model);
      effectiveCtx = {
        ...ctx,
        model: provisioned.resolvedModel ?? ctx.model,
        envOverrides: {
          ...ctx.envOverrides,
          CODEBUDDY_CONFIG_DIR: provisioned.configDir,
          CODEBUDDY_API_KEY: ctx.providerConfig.apiKey
        }
      };
    } else {
      const slotFound = findAnyWorkBuddySlotAuth(ctx.envOverrides.PHASOR_WORKBUDDY_AUTH_DIR);
      const slotAuth = slotFound?.auth ?? null;
      unsetEnvKeys = [...CONFLICTING_THIRD_PARTY_ENV_KEYS];
      if (
        !ctx.envOverrides.CODEBUDDY_API_KEY &&
        !ctx.envOverrides.CODEBUDDY_AUTH_TOKEN &&
        !slotAuth?.accessToken
      ) {
        unsetEnvKeys.push('CODEBUDDY_API_KEY', 'CODEBUDDY_AUTH_TOKEN');
      }
      const mergedNoProxy = mergeWorkBuddyNoProxy(ctx.envOverrides);
      effectiveCtx = {
        ...ctx,
        envOverrides: {
          CODEBUDDY_CONFIG_DIR: path.join(os.homedir(), '.workbuddy'),
          ...ctx.envOverrides,
          ...(slotAuth?.accessToken && !ctx.envOverrides.CODEBUDDY_AUTH_TOKEN
            ? { CODEBUDDY_AUTH_TOKEN: slotAuth.accessToken }
            : {}),
          NO_PROXY: mergedNoProxy,
          no_proxy: mergedNoProxy
        }
      };
    }

    if (effectiveCtx.signal.aborted) {
      throw new Error('Run cancelled by user');
    }

    ctx.onTransportUsed?.('stream-json');

    const effectiveMode = effectiveCtx.executionMode ?? 'full-auto';
    const permMode = WORKBUDDY_MODE_MAP[effectiveMode] ?? 'bypassPermissions';
    const args: string[] = [
      cliPath,
      '-p',
      effectiveCtx.prompt,
      '--output-format',
      'stream-json',
      '--verbose',
      '--include-partial-messages',
      '--permission-mode',
      permMode
    ];

    if (effectiveMode === 'full-auto') {
      args.push('-y');
    }
    if (effectiveCtx.model && effectiveCtx.model !== 'auto') {
      args.push('--model', effectiveCtx.model);
    }
    if (effectiveCtx.reasoningEffort) {
      const mappedEffort = WORKBUDDY_EFFORT_MAP[effectiveCtx.reasoningEffort] ?? 'high';
      args.push('--effort', mappedEffort);
    }
    if (effectiveCtx.resumeSessionId) {
      args.push('--resume', effectiveCtx.resumeSessionId);
    }
    const mcpJson = buildWorkBuddyMcpConfigJson(effectiveCtx);
    if (mcpJson) {
      args.push('--mcp-config', mcpJson);
    }

    const env = buildSubprocessEnv(effectiveCtx.envOverrides, unsetEnvKeys);
    const child = spawn(nodeBin, args, {
      cwd: effectiveCtx.cwd,
      env,
      detached: process.platform !== 'win32',
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true
    });

    const state = createWorkBuddyStreamState();
    const stderrLines: string[] = [];

    const onAbort = () => {
      killChildProcessTree(child);
    };
    if (effectiveCtx.signal.aborted) {
      onAbort();
      throw new Error('Run cancelled by user');
    }
    effectiveCtx.signal.addEventListener('abort', onAbort, { once: true });

    const rlOut = readline.createInterface({ input: child.stdout });
    const rlErr = readline.createInterface({ input: child.stderr });

    rlOut.on('line', (line) => {
      processWorkBuddyStreamLine(line, state, effectiveCtx);
    });
    rlErr.on('line', (line) => {
      if (line.trim()) stderrLines.push(line.trim());
    });

    const exitCode = await new Promise<number | null>((resolve) => {
      child.on('error', (err) => {
        state.hadError = true;
        state.lastErrorText = err.message;
        resolve(1);
      });
      child.on('close', (code) => resolve(code));
    });

    effectiveCtx.signal.removeEventListener('abort', onAbort);
    rlOut.close();
    rlErr.close();
    flushWorkBuddyStepStreams(state, effectiveCtx);

    if (effectiveCtx.signal.aborted) {
      throw new Error('Run cancelled by user');
    }

    if (state.hadError || (exitCode !== null && exitCode !== 0)) {
      const errMsg =
        state.lastErrorText ||
        stderrLines.slice(-3).join('\n') ||
        `WorkBuddy exited with code ${exitCode}`;
      throw new Error(errMsg);
    }
  }
};
