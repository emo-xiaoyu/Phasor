import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {
  type AccountBalanceInfo,
  type AgentDetection,
  type AgentId,
  type AgentModelOption,
  type DetectedAccount,
  PI_OFFICIAL_API_PROVIDERS,
  type QuotaResetCardInfo,
  type QuotaResetRedeemResult,
  type QuotaWindow,
  type ReasoningEffort
} from '@phasor/protocol';
import { probeApiBalance } from './balance-probe.js';
import { getAgentLifecycleMeta, getCachedVersionCheck, isNewerSemver } from './lifecycle.js';
import {
  buildSubprocessEnv,
  clearResolvedBinaryCache,
  killChildProcessTree,
  normalizeWindowsShellSpawn,
  resolveCommand,
  resolveSpawnTarget
} from './process-helper.js';
import type { AgentAdapter } from './types.js';
import {
  fetchWorkBuddyResourceSummary,
  findAnyCodeBuddySlotAuth,
  findAnyWorkBuddySlotAuth,
  readCodeBuddySlotAuth,
  readWorkBuddyLocalCatalog,
  resolveWorkBuddyCliPath,
  resolveWorkBuddyVersion
} from './workbuddy.js';

interface DiscoveryCacheEntry {
  agents: AgentDetection[];
  expiresAt: number;
}

const EFFORT_ORDER: ReasoningEffort[] = ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'];
const discoveryCache = new Map<string, DiscoveryCacheEntry>();
const discoveryInFlight = new Map<string, Promise<AgentDetection[]>>();
let latestDiscoveryAgents: AgentDetection[] | null = null;
let cacheFilePath: string | null = null;
const CACHE_TTL_MS = 60_000;
const MAX_DISCOVERY_CACHE_ENTRIES = 24;

function stableHashEnvOptions(
  activeEnvByAgent?: Partial<Record<AgentId, Record<string, string>>>,
  allProfileEnvsByAgent?: Partial<Record<AgentId, Array<Record<string, string>>>>
): string {
  const normalizeRecord = (rec?: Record<string, string>): Record<string, string> => {
    if (!rec) return {};
    const out: Record<string, string> = {};
    for (const key of Object.keys(rec).sort()) {
      const val = rec[key];
      if (val !== undefined) out[key] = val;
    }
    return out;
  };
  const active: Record<string, Record<string, string>> = {};
  if (activeEnvByAgent) {
    for (const agentId of Object.keys(activeEnvByAgent).sort()) {
      active[agentId] = normalizeRecord(activeEnvByAgent[agentId as AgentId]);
    }
  }
  const all: Record<string, Array<Record<string, string>>> = {};
  if (allProfileEnvsByAgent) {
    for (const agentId of Object.keys(allProfileEnvsByAgent).sort()) {
      const entries = allProfileEnvsByAgent[agentId as AgentId];
      if (Array.isArray(entries)) {
        all[agentId] = entries.map((e) => normalizeRecord(e));
      }
    }
  }
  return crypto
    .createHash('sha256')
    .update(JSON.stringify({ active, all }))
    .digest('hex')
    .slice(0, 16);
}

function buildDiscoveryCacheKey(
  adapters: AgentAdapter[],
  opts?: {
    allowAntigravityCliProbe?: boolean;
    activeEnvByAgent?: Partial<Record<AgentId, Record<string, string>>>;
    allProfileEnvsByAgent?: Partial<Record<AgentId, Array<Record<string, string>>>>;
    dismissedAccountIds?: string[];
  }
): string {
  const adapterIds = adapters.map((a) => a.id).join(',');
  const allowAgy = opts?.allowAntigravityCliProbe ? '1' : '0';
  const activeEnvHash = stableHashEnvOptions(opts?.activeEnvByAgent, opts?.allProfileEnvsByAgent);
  const dismissedIds = [...(opts?.dismissedAccountIds ?? [])].sort().join(',');
  return `${adapterIds}|${allowAgy}|${activeEnvHash}|${dismissedIds}`;
}

function isExpiredSlotAuthFile(filePath: string): boolean {
  const raw = readJsonSafe<{ expiresAt?: unknown }>(filePath);
  return typeof raw?.expiresAt === 'number' && raw.expiresAt <= Date.now();
}

export function clearDiscoveryCache(): void {
  discoveryCache.clear();
  discoveryInFlight.clear();
  latestDiscoveryAgents = null;
}

export function setDiscoveryCacheFile(filePath: string): void {
  const changed = cacheFilePath !== filePath;
  cacheFilePath = filePath;
  if ((changed || !latestDiscoveryAgents) && fs.existsSync(filePath)) {
    const cached = readJsonSafe<{ agents?: AgentDetection[] } | AgentDetection[]>(filePath);
    const list = Array.isArray(cached) ? cached : cached?.agents;
    if (Array.isArray(list) && list.length > 0) {
      latestDiscoveryAgents = list;
      const defaultKey = `${list.map((a) => a.id).join(',')}|0|${stableHashEnvOptions()}|`;
      discoveryCache.set(defaultKey, { agents: list, expiresAt: Date.now() + CACHE_TTL_MS });
    }
  }
}

export function getCachedAgents(): AgentDetection[] | null {
  return latestDiscoveryAgents;
}

export function getCachedDefaultModel(agentId: AgentId): string | null {
  return latestDiscoveryAgents?.find((a) => a.id === agentId)?.defaultModel ?? null;
}

function readJsonSafe<T>(filePath: string): T | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function decodeJwtPayload(jwt?: string): Record<string, unknown> | null {
  if (!jwt || typeof jwt !== 'string' || !jwt.includes('.')) return null;
  try {
    const part = jwt.split('.')[1];
    return JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function checkLocalTcp(urlStr: string, timeoutMs = 300): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const parsed = new URL(urlStr);
      const port = Number(parsed.port || (parsed.protocol === 'https:' ? 443 : 80));
      const host = parsed.hostname;
      const socket = new net.Socket();
      let settled = false;
      const done = (ok: boolean) => {
        if (settled) return;
        settled = true;
        socket.destroy();
        resolve(ok);
      };
      socket.setTimeout(timeoutMs);
      socket.once('connect', () => done(true));
      socket.once('timeout', () => done(false));
      socket.once('error', () => done(false));
      socket.connect(port, host);
    } catch {
      resolve(false);
    }
  });
}

function runQuickCommand(
  command: string,
  args: string[],
  timeoutMs = 5000,
  envOverrides: Record<string, string> = {},
  unsetKeys: string[] = []
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const rawTarget = resolveSpawnTarget(command, args);
    const target = normalizeWindowsShellSpawn(rawTarget.command, rawTarget.args, rawTarget.shell);
    const child = spawn(target.command, target.args, {
      env: buildSubprocessEnv(envOverrides, unsetKeys),
      shell: target.shell,
      ...(target.windowsVerbatimArguments ? { windowsVerbatimArguments: true } : {}),
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let stdout = '';
    let stderr = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        killChildProcessTree(child);
      } catch {
        // Ignore kill error
      }
      resolve({ code: null, stdout, stderr });
    }, timeoutMs);

    child.stdout.on('data', (d: Buffer) => {
      stdout += d.toString('utf8');
    });
    child.stderr.on('data', (d: Buffer) => {
      stderr += d.toString('utf8');
    });
    child.on('error', () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code: -1, stdout, stderr });
    });
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}

function getConfigFilePath(agentId: AgentId): string | null {
  const home = os.homedir();
  switch (agentId) {
    case 'claude':
      return path.join(home, '.claude', 'settings.json');
    case 'codex':
      return path.join(home, '.codex', 'config.toml');
    case 'pi':
      return path.join(home, '.pi', 'agent', 'settings.json');
    case 'gemini':
      return path.join(home, '.gemini', 'settings.json');
    case 'opencode':
      return path.join(home, '.config', 'opencode', 'opencode.json');
    case 'codebuddy':
      return path.join(home, '.codebuddy', 'settings.json');
    case 'workbuddy':
      return path.join(home, '.workbuddy', 'settings.json');
    case 'omp':
      return path.join(home, '.omp', 'agent', 'config.yml');
    case 'grok':
      return path.join(home, '.grok', 'config.toml');
    case 'antigravity':
      return process.platform === 'win32'
        ? path.join(home, 'AppData', 'Roaming', 'Antigravity', 'User', 'settings.json')
        : path.join(home, '.gemini', 'antigravity', 'antigravity_state.pbtxt');
    default:
      return null;
  }
}

async function probeCliVersion(command: string): Promise<string | null> {
  const res = await runQuickCommand(command, ['--version'], 2200);
  if (res.code !== 0) return null;
  const line = `${res.stdout}\n${res.stderr}`
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => /\d+\.\d+/.test(l));
  return line ? line.slice(0, 48) : null;
}

export const OFFICIAL_QUOTA_MANAGE_URLS: Partial<Record<AgentId, string>> = {
  codex: 'https://chatgpt.com/codex/settings/usage',
  claude: 'https://claude.ai/settings/usage',
  antigravity: 'https://one.google.com/ai',
  gemini: 'https://aistudio.google.com/app/plan_information',
  grok: 'https://console.x.ai'
};

export function parseCodexResetCredits(raw: unknown): QuotaResetCardInfo {
  const manageUrl = OFFICIAL_QUOTA_MANAGE_URLS.codex ?? null;
  if (!raw || typeof raw !== 'object') {
    return {
      supported: true,
      availableCount: 0,
      nextExpiresAt: null,
      canRedeemNow: false,
      reason: null,
      manageUrl,
      mode: 'direct_rpc'
    };
  }
  const obj = raw as {
    availableCount?: unknown;
    credits?: Array<Record<string, unknown>>;
  };
  const creditsList = Array.isArray(obj.credits) ? obj.credits : [];
  const rawCount =
    typeof obj.availableCount === 'number' && Number.isFinite(obj.availableCount)
      ? Math.max(0, Math.floor(obj.availableCount))
      : creditsList.length;

  let earliestExpSec: number | null = null;
  for (const entry of creditsList) {
    if (!entry || typeof entry !== 'object') continue;
    const rawExp =
      entry.expiresAt ?? entry.expires_at ?? entry.expirationTime ?? entry.expiry ?? null;
    let sec: number | null = null;
    if (typeof rawExp === 'number' && Number.isFinite(rawExp) && rawExp > 0) {
      sec = rawExp > 1e12 ? Math.floor(rawExp / 1000) : Math.floor(rawExp);
    } else if (typeof rawExp === 'string' && rawExp.trim()) {
      const parsed = Date.parse(rawExp);
      if (Number.isFinite(parsed) && parsed > 0) {
        sec = Math.floor(parsed / 1000);
      }
    }
    if (sec !== null && (earliestExpSec === null || sec < earliestExpSec)) {
      earliestExpSec = sec;
    }
  }

  return {
    supported: true,
    availableCount: rawCount,
    nextExpiresAt: earliestExpSec,
    canRedeemNow: rawCount > 0,
    reason: null,
    manageUrl,
    mode: 'direct_rpc'
  };
}

async function probeCodex(
  base: AgentDetection,
  envOverrides: Record<string, string> = {}
): Promise<AgentDetection> {
  const codexHome = envOverrides.CODEX_HOME || path.join(os.homedir(), '.codex');
  const liveModels: AgentModelOption[] = [];
  let defaultModel: string | null = null;
  let liveQuotaPercent: number | null = null;
  let quotaWindowPrimary: QuotaWindow | null = null;
  let quotaWindowSecondary: QuotaWindow | null = null;
  let quotaResetCards: QuotaResetCardInfo | null = null;
  let planType: string | null = null;
  let rpcLimitsOk = false;

  await new Promise<void>((resolve) => {
    const rawTarget = resolveSpawnTarget('codex', ['-c', 'mcp_servers={}', 'app-server']);
    const target = normalizeWindowsShellSpawn(rawTarget.command, rawTarget.args, rawTarget.shell);
    const child = spawn(target.command, target.args, {
      env: buildSubprocessEnv(envOverrides),
      shell: target.shell,
      ...(target.windowsVerbatimArguments ? { windowsVerbatimArguments: true } : {}),
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe']
    });
    child.stdin.on('error', () => {});
    let buf = '';
    let settled = false;
    let gotModels = false;
    let gotLimits = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        killChildProcessTree(child);
      } catch {
        // Ignore kill error
      }
      resolve();
    };
    const timer = setTimeout(finish, 7000);

    child.on('error', finish);
    child.on('close', finish);
    child.stdout.on('data', (chunk: Buffer) => {
      buf += chunk.toString('utf8');
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const msg = JSON.parse(line) as {
            id?: number;
            result?: Record<string, unknown>;
            error?: { message?: string };
          };
          if (msg.id === 1) {
            child.stdin.write(
              `${JSON.stringify({ jsonrpc: '2.0', method: 'initialized', params: {} })}\n`
            );
            child.stdin.write(
              `${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'model/list', params: { limit: 100 } })}\n`
            );
            child.stdin.write(
              `${JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'account/rateLimits/read', params: {} })}\n`
            );
          } else if (msg.id === 2) {
            const items =
              (msg.result?.data as Array<{
                id?: string;
                displayName?: string;
                description?: string;
                isDefault?: boolean;
                supportedReasoningEfforts?: Array<string | { reasoningEffort?: string }>;
              }>) ?? [];
            const utilityIds = new Set(['codex-auto-review', 'gpt-reserve']);
            for (const item of items) {
              if (!item.id || utilityIds.has(item.id)) continue;
              if (item.isDefault) defaultModel = item.id;
              const rawEfforts = (item.supportedReasoningEfforts ?? [])
                .map((e) => (typeof e === 'string' ? e : (e.reasoningEffort ?? '')))
                .filter((e): e is ReasoningEffort => EFFORT_ORDER.includes(e as ReasoningEffort));
              const supportedEfforts: ReasoningEffort[] =
                rawEfforts.length > 0 ? rawEfforts : ['low', 'medium', 'high', 'xhigh'];
              liveModels.push({
                id: item.id,
                label: item.displayName ?? item.id,
                description: item.description,
                isDefault: Boolean(item.isDefault),
                supportedEfforts
              });
            }
            if (!defaultModel && liveModels[0]) {
              defaultModel = liveModels[0].id;
              liveModels[0].isDefault = true;
            }
            gotModels = true;
            if (gotLimits) finish();
          } else if (msg.id === 3) {
            if (!msg.error) {
              const rateLimits = msg.result?.rateLimits as
                | {
                    primary?: {
                      usedPercent?: number;
                      windowDurationMins?: number;
                      resetsAt?: number;
                    };
                    secondary?: {
                      usedPercent?: number;
                      windowDurationMins?: number;
                      resetsAt?: number;
                    };
                    planType?: string;
                  }
                | undefined;
              if (rateLimits) {
                rpcLimitsOk = true;
              }
              if (typeof rateLimits?.primary?.usedPercent === 'number') {
                liveQuotaPercent = rateLimits.primary.usedPercent;
                quotaWindowPrimary = {
                  usedPercent: rateLimits.primary.usedPercent,
                  windowMins: rateLimits.primary.windowDurationMins ?? 300,
                  resetsAt: rateLimits.primary.resetsAt ?? null
                };
              }
              if (typeof rateLimits?.secondary?.usedPercent === 'number') {
                quotaWindowSecondary = {
                  usedPercent: rateLimits.secondary.usedPercent,
                  windowMins: rateLimits.secondary.windowDurationMins ?? 10080,
                  resetsAt: rateLimits.secondary.resetsAt ?? null
                };
              }
              if (typeof rateLimits?.planType === 'string') {
                planType = rateLimits.planType;
              }
              if ('rateLimitResetCredits' in (msg.result ?? {})) {
                quotaResetCards = parseCodexResetCredits(msg.result?.rateLimitResetCredits);
              } else {
                quotaResetCards = parseCodexResetCredits(null);
              }
            }
            gotLimits = true;
            if (gotModels) finish();
          }
        } catch {
          // Ignore malformed JSON line
        }
      }
    });

    child.stdin.write(
      `${JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { clientInfo: { name: 'phasor', version: '0.1.0' } }
      })}\n`
    );
  });

  // Fallback to ~/.codex/models_cache.json only when live model/list returns empty
  if (liveModels.length === 0) {
    const seen = new Set<string>();
    const cache = readJsonSafe<{
      models?: Array<{ slug?: string; display_name?: string; visibility?: string }>;
    }>(path.join(codexHome, 'models_cache.json'));
    for (const m of cache?.models ?? []) {
      if (
        !m.slug ||
        seen.has(m.slug) ||
        m.visibility === 'hide' ||
        m.slug === 'codex-auto-review' ||
        m.slug === 'gpt-reserve'
      ) {
        continue;
      }
      seen.add(m.slug);
      liveModels.push({
        id: m.slug,
        label: m.display_name || m.slug,
        isDefault: false,
        supportedEfforts: ['low', 'medium', 'high', 'xhigh', 'max']
      });
    }
  }

  // Discover local Codex account from active auth.json JWT
  const accounts: DetectedAccount[] = [];
  const auth = readJsonSafe<{
    auth_mode?: string;
    OPENAI_API_KEY?: string;
    tokens?: { id_token?: string; access_token?: string };
  }>(path.join(codexHome, 'auth.json'));
  const hasAuthJsonCreds = Boolean(
    auth?.tokens?.id_token || auth?.tokens?.access_token || auth?.OPENAI_API_KEY?.trim()
  );
  const explicitCodexHome = Boolean(envOverrides.CODEX_HOME?.trim());
  const hasApiKey = Boolean(
    envOverrides.OPENAI_API_KEY?.trim() ||
      (!explicitCodexHome && process.env.OPENAI_API_KEY?.trim())
  );
  const jwt = decodeJwtPayload(auth?.tokens?.id_token);
  const activeEmail = typeof jwt?.email === 'string' ? jwt.email : null;
  const activePlanRaw =
    (jwt?.['https://api.openai.com/auth'] as { chatgpt_plan_type?: string } | undefined)
      ?.chatgpt_plan_type ?? planType;
  const activePlan = activePlanRaw
    ? activePlanRaw.charAt(0).toUpperCase() + activePlanRaw.slice(1)
    : 'ChatGPT';

  if (activeEmail) {
    accounts.push({
      id: `acct-codex-${activeEmail}`,
      agentId: 'codex',
      label: `${activeEmail} (${activePlan})`,
      email: activeEmail,
      plan: activePlan,
      source: 'codex-auth',
      isActive: true,
      envOverrides: {}
    });
  }

  const rpcAuthConfirmed =
    rpcLimitsOk && (liveQuotaPercent !== null || Boolean(planType) || quotaWindowPrimary !== null);
  const authenticated = Boolean(
    accounts.length > 0 || hasAuthJsonCreds || hasApiKey || rpcAuthConfirmed
  );

  const finalModels = liveModels.length > 0 ? liveModels : base.models;
  const finalDefault = defaultModel ?? finalModels[0]?.id ?? base.defaultModel;
  const activeLabel = accounts.find((a) => a.isActive)?.label ?? accounts[0]?.label ?? null;
  const detailParts = [];
  if (activeLabel) detailParts.push(activeLabel);
  else if (planType) detailParts.push(`ChatGPT ${planType}`);
  if (liveQuotaPercent !== null) detailParts.push(`5h ${liveQuotaPercent}%`);

  return {
    ...base,
    authStatus: authenticated ? 'ready' : 'unauthenticated',
    accounts,
    activeAccountLabel: activeLabel,
    hasQuotaData:
      liveQuotaPercent !== null || quotaWindowPrimary !== null || quotaWindowSecondary !== null,
    liveQuotaPercent,
    quotaWindowPrimary,
    quotaWindowSecondary,
    quotaResetCards: quotaResetCards ?? parseCodexResetCredits(null),
    statusDetail: authenticated
      ? detailParts.join(' · ') || 'Codex CLI Ready'
      : '需通过 codex login 登录 ChatGPT 账号或配置 OPENAI_API_KEY',
    models: finalModels,
    defaultModel: finalDefault
  };
}

async function probeOpenCode(
  base: AgentDetection,
  envOverrides: Record<string, string> = {},
  dismissedAccountIds: ReadonlySet<string> = new Set()
): Promise<AgentDetection> {
  const models: AgentModelOption[] = [];
  let defaultModel: string | null = null;
  const accounts: DetectedAccount[] = [];

  const [authJsonOut, authTextOut] = await Promise.all([
    runQuickCommand('opencode', ['auth', 'list', '--format', 'json'], 3500, envOverrides),
    runQuickCommand('opencode', ['auth', 'list'], 3500, envOverrides),
    new Promise<void>((resolve) => {
      const target = resolveSpawnTarget('opencode', ['acp']);
      const child = spawn(target.command, target.args, {
        env: buildSubprocessEnv(envOverrides),
        shell: target.shell,
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe']
      });
      child.stdin.on('error', () => {});
      let buf = '';
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          killChildProcessTree(child);
        } catch {
          // Ignore kill error
        }
        resolve();
      };
      const timer = setTimeout(finish, 4500);

      child.on('error', finish);
      child.stdout.on('data', (chunk: Buffer) => {
        buf += chunk.toString('utf8');
        const lines = buf.split(/\r?\n/);
        buf = lines.pop() ?? '';
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const msg = JSON.parse(line) as { id?: number; result?: Record<string, unknown> };
            if (msg.id === 1) {
              child.stdin.write(
                `${JSON.stringify({
                  jsonrpc: '2.0',
                  id: 2,
                  method: 'session/new',
                  params: { cwd: process.cwd(), mcpServers: [] }
                })}\n`
              );
            } else if (msg.id === 2) {
              const configOpts =
                (msg.result?.configOptions as Array<{
                  id?: string;
                  currentValue?: string;
                  options?: Array<{ value?: string; name?: string }>;
                }>) ?? [];
              const modelOpt = configOpts.find((o) => o.id === 'model');
              if (modelOpt?.currentValue) {
                defaultModel = modelOpt.currentValue;
              }
              for (const opt of (modelOpt?.options ?? []).slice(0, 60)) {
                if (!opt.value) continue;
                models.push({
                  id: opt.value,
                  label: opt.name || opt.value,
                  isDefault: opt.value === defaultModel,
                  supportedEfforts: []
                });
              }
              finish();
            }
          } catch {
            // Ignore malformed JSON line
          }
        }
      });

      child.stdin.write(
        `${JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {
            protocolVersion: 1,
            clientCapabilities: {
              fs: { readTextFile: false, writeTextFile: false },
              terminal: false
            },
            clientInfo: { name: 'phasor', version: '0.1.0' }
          }
        })}\n`
      );
    })
  ]);

  // Parse OpenCode v2.x structured JSON credentials first (e.g. Google AI Ultra plan, OpenCode Go, ChatGPT, Copilot)
  let parsedJsonAuth = false;
  if (authJsonOut.code === 0 && authJsonOut.stdout.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(authJsonOut.stdout.trim()) as Array<{
        id?: string;
        name?: string;
        connections?: Array<{ type?: string; label?: string; method?: string }>;
      }>;
      if (Array.isArray(parsed)) {
        parsedJsonAuth = true;
        for (const item of parsed) {
          const credConn = (item.connections ?? []).find((c) => c.type === 'credential');
          if (!credConn) continue;
          const displayName = (item.name || item.id || '').trim();
          if (!displayName) continue;
          const slug = (item.id || displayName).toLowerCase().replace(/[^a-z0-9]+/g, '-');
          accounts.push({
            id: `acct-opencode-${slug}`,
            agentId: 'opencode',
            label: displayName,
            email: null,
            plan: credConn.label || credConn.method || 'OpenCode Credential',
            source: 'opencode-auth',
            isActive: accounts.length === 0,
            envOverrides: {}
          });
        }
      }
    } catch {
      // Fall back to legacy text parsing below
    }
  }

  if (!parsedJsonAuth) {
    const cleanAuth = authTextOut.stdout.replace(/\x1b\[[0-9;]*m/g, '');
    for (const line of cleanAuth.split(/\r?\n/)) {
      const m = line.match(/^•\s+(.+?)\s+(?:api|oauth|[A-Z0-9_]+)$/);
      if (m?.[1]) {
        const name = m[1].trim();
        accounts.push({
          id: `acct-opencode-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
          agentId: 'opencode',
          label: name,
          email: null,
          plan: 'OpenCode Credential',
          source: 'opencode-auth',
          isActive: accounts.length === 0,
          envOverrides: {}
        });
      }
    }
  }

  if (models.length === 0) {
    const res = await runQuickCommand('opencode', ['models'], 3500, envOverrides);
    if (res.code === 0) {
      for (const line of res.stdout.split(/\r?\n/).slice(0, 50)) {
        const id = line.trim();
        if (!id || id.includes(' ')) continue;
        models.push({ id, label: id, isDefault: models.length === 0, supportedEfforts: [] });
      }
    }
  }

  const dismissedOpenCodeSlugs = [...dismissedAccountIds]
    .filter((id) => id.startsWith('acct-opencode-'))
    .map((id) => id.slice('acct-opencode-'.length).replace(/-+$/g, ''))
    .filter(Boolean);

  const isOpenCodeModelDismissed = (modelId: string): boolean => {
    if (dismissedOpenCodeSlugs.length === 0) return false;
    const provider = modelId.includes('/') ? modelId.split('/')[0].toLowerCase() : '';
    if (!provider) return false;
    const provSlug = provider.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return dismissedOpenCodeSlugs.some(
      (slug) =>
        slug === provSlug || slug.startsWith(`${provSlug}-`) || provSlug.startsWith(`${slug}-`)
    );
  };

  const filteredAccounts = accounts.filter((a) => !dismissedAccountIds.has(a.id));
  if (filteredAccounts.length > 0 && !filteredAccounts.some((a) => a.isActive)) {
    filteredAccounts[0].isActive = true;
  }

  const filteredModels = models.filter((m) => !isOpenCodeModelDismissed(m.id));
  const finalModels = filteredModels.length > 0 ? filteredModels : base.models;
  const finalDefault =
    (defaultModel && finalModels.some((m) => m.id === defaultModel) ? defaultModel : null) ??
    finalModels[0]?.id ??
    base.defaultModel;
  const activeLabel = filteredAccounts[0]?.label ?? null;

  return {
    ...base,
    authStatus:
      filteredAccounts.length > 0 || dismissedOpenCodeSlugs.length === 0
        ? 'ready'
        : 'unauthenticated',
    accounts: filteredAccounts,
    activeAccountLabel: activeLabel,
    statusDetail: activeLabel
      ? `${activeLabel} · ${finalModels.length} 个可用模型`
      : filteredAccounts.length === 0 && dismissedOpenCodeSlugs.length > 0
        ? '未登录账号'
        : `${finalModels.length} 个可用模型`,
    models: finalModels,
    defaultModel: finalDefault
  };
}

export function parsePiListModelsOutput(
  stdout: string
): Array<{ provider: string; model: string }> {
  const rows: Array<{ provider: string; model: string }> = [];
  const seen = new Set<string>();
  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/^(provider\s+model|warning:|---)/i.test(line)) continue;
    const parts = line.split(/\s+/);
    if (parts.length < 2) continue;
    const provider = parts[0].trim();
    const model = parts[1].trim();
    if (!provider || !model || !/^[a-z0-9][a-z0-9._-]*$/i.test(provider)) continue;
    const key = `${provider}/${model}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({ provider, model });
  }
  return rows;
}

export function extractPiEnvProviders(env: Record<string, string | undefined>): Array<{
  providerId: string;
  label: string;
  envKey: string;
  apiKey: string;
  baseUrlHint?: string;
}> {
  const found: Array<{
    providerId: string;
    label: string;
    envKey: string;
    apiKey: string;
    baseUrlHint?: string;
  }> = [];
  const seen = new Set<string>();
  const explicitProv = env.PHASOR_PI_PROVIDER?.trim();

  if (explicitProv) {
    const spec = PI_OFFICIAL_API_PROVIDERS.find((p) => p.id === explicitProv);
    const keyVal = spec ? env[spec.envKey]?.trim() : undefined;
    if (spec && keyVal) {
      seen.add(spec.id);
      found.push({
        providerId: spec.id,
        label: spec.label,
        envKey: spec.envKey,
        apiKey: keyVal,
        baseUrlHint: spec.baseUrlHint
      });
    }
  }

  for (const spec of PI_OFFICIAL_API_PROVIDERS) {
    if (seen.has(spec.id)) continue;
    const keyVal = env[spec.envKey]?.trim();
    if (!keyVal) continue;
    // When MINIMAX_API_KEY is set without an explicit PHASOR_PI_PROVIDER, include both minimax-cn and minimax
    // When PHASOR_PI_PROVIDER explicitly chose one of the pair, skip the sibling with the same envKey
    if (
      explicitProv &&
      spec.id !== explicitProv &&
      PI_OFFICIAL_API_PROVIDERS.some((p) => p.id === explicitProv && p.envKey === spec.envKey)
    ) {
      continue;
    }
    seen.add(spec.id);
    found.push({
      providerId: spec.id,
      label: spec.label,
      envKey: spec.envKey,
      apiKey: keyVal,
      baseUrlHint: spec.baseUrlHint
    });
  }
  return found;
}

async function probePi(
  base: AgentDetection,
  envOverrides: Record<string, string> = {},
  allProfileEnvs: Array<Record<string, string>> = [],
  forceRefresh = false,
  dismissedAccountIds: ReadonlySet<string> = new Set()
): Promise<AgentDetection> {
  const piDir = envOverrides.PI_CODING_AGENT_DIR || path.join(os.homedir(), '.pi', 'agent');
  const settings = readJsonSafe<{ defaultProvider?: string; defaultModel?: string }>(
    path.join(piDir, 'settings.json')
  );
  const auth = readJsonSafe<Record<string, unknown>>(path.join(piDir, 'auth.json')) ?? {};
  const customModels = readJsonSafe<{
    providers?: Record<string, { models?: Array<{ id?: string; name?: string }> }>;
  }>(path.join(piDir, 'models.json'));
  const storeModels = readJsonSafe<
    Record<string, { models?: Array<{ id?: string; name?: string }> }>
  >(path.join(piDir, 'models-store.json'));

  const mergedProbeEnv: Record<string, string> = {};
  for (const profEnv of allProfileEnvs) {
    for (const [k, v] of Object.entries(profEnv)) {
      if (k !== 'PHASOR_PI_PROVIDER' && k !== 'PI_CODING_AGENT_DIR' && v?.trim()) {
        mergedProbeEnv[k] = v;
      }
    }
  }
  for (const [k, v] of Object.entries(envOverrides)) {
    if (v?.trim()) mergedProbeEnv[k] = v;
  }

  const isDismissedPiProvider = (prov: string): boolean =>
    dismissedAccountIds.has(`acct-pi-${prov}`);
  const activeEnvProviders = extractPiEnvProviders(envOverrides).filter(
    (p) => !isDismissedPiProvider(p.providerId)
  );
  const allEnvProviders = extractPiEnvProviders({
    ...(process.env as Record<string, string | undefined>),
    ...mergedProbeEnv
  }).filter((p) => !isDismissedPiProvider(p.providerId));
  const rawPreferredPiProvider =
    envOverrides.PHASOR_PI_PROVIDER?.trim() || activeEnvProviders[0]?.providerId || undefined;
  const preferredPiProvider =
    rawPreferredPiProvider && !isDismissedPiProvider(rawPreferredPiProvider)
      ? rawPreferredPiProvider
      : undefined;

  const authProviders = Object.keys(auth).filter((prov) => !isDismissedPiProvider(prov));
  const activeKeyProviderSet = new Set(allEnvProviders.map((p) => p.providerId));
  const preferredSpec = preferredPiProvider
    ? PI_OFFICIAL_API_PROVIDERS.find((p) => p.id === preferredPiProvider)
    : undefined;

  const models: AgentModelOption[] = [];
  const seen = new Set<string>();
  const addModel = (provider: string, id?: string, name?: string, isDefault = false) => {
    if (!id) return;
    const full = id.includes('/') ? id : `${provider}/${id}`;
    if (seen.has(full)) return;
    seen.add(full);
    models.push({
      id: full,
      label: name && name !== full ? `${name} (${provider})` : full,
      isDefault,
      supportedEfforts: ['low', 'medium', 'high', 'xhigh']
    });
  };

  // Query live Pi model registry with merged provider API keys so configured vendors unlock their real models
  let liveRows: Array<{ provider: string; model: string }> = [];
  if (allEnvProviders.length > 0 || authProviders.length > 0) {
    const res = await runQuickCommand('pi', ['--list-models'], 4500, mergedProbeEnv);
    if (res.stdout) {
      liveRows = parsePiListModelsOutput(res.stdout);
    }
  }

  // 1. Prioritize models from the active Pi provider (e.g. minimax-cn / deepseek / zai / openai-codex)
  if (preferredPiProvider) {
    for (const row of liveRows) {
      if (row.provider === preferredPiProvider) {
        addModel(row.provider, row.model, row.model, models.length === 0);
      }
    }
    if (preferredSpec && !models.some((m) => m.id.startsWith(`${preferredPiProvider}/`))) {
      for (const fullId of preferredSpec.defaultModels) {
        const slash = fullId.indexOf('/');
        const prov = slash > 0 ? fullId.slice(0, slash) : preferredPiProvider;
        const shortId = slash > 0 ? fullId.slice(slash + 1) : fullId;
        addModel(prov, shortId, shortId, models.length === 0);
      }
    }
  }

  // 2. Include default configured Pi model from settings.json
  const defaultFull =
    settings?.defaultProvider &&
    settings?.defaultModel &&
    !isDismissedPiProvider(settings.defaultProvider)
      ? `${settings.defaultProvider}/${settings.defaultModel}`
      : null;
  if (defaultFull && !preferredPiProvider) {
    addModel(settings!.defaultProvider!, settings!.defaultModel!, settings!.defaultModel!, true);
  }

  // 3. Include models for every other configured API key provider
  for (const row of liveRows) {
    if (activeKeyProviderSet.has(row.provider) || authProviders.includes(row.provider)) {
      addModel(row.provider, row.model, row.model, false);
      if (models.length >= 80) break;
    }
  }
  for (const envProv of allEnvProviders) {
    const spec = PI_OFFICIAL_API_PROVIDERS.find((p) => p.id === envProv.providerId);
    if (!spec) continue;
    if (!models.some((m) => m.id.startsWith(`${spec.id}/`))) {
      for (const fullId of spec.defaultModels) {
        const slash = fullId.indexOf('/');
        const prov = slash > 0 ? fullId.slice(0, slash) : spec.id;
        const shortId = slash > 0 ? fullId.slice(slash + 1) : fullId;
        addModel(prov, shortId, shortId, false);
      }
    }
  }

  // 4. Include models from custom models.json and cached models-store.json
  for (const [prov, data] of Object.entries(customModels?.providers ?? {})) {
    if (isDismissedPiProvider(prov)) continue;
    for (const m of data.models ?? []) {
      addModel(prov, m.id, m.name, false);
      if (models.length >= 90) break;
    }
  }
  for (const prov of authProviders) {
    for (const m of storeModels?.[prov]?.models ?? []) {
      addModel(prov, m.id, m.name, false);
      if (models.length >= 100) break;
    }
  }

  // Probe live balance/quota for the active Pi API key provider if applicable
  let balanceInfo: AccountBalanceInfo | null = null;
  const activeKeyProv = activeEnvProviders[0];
  if (activeKeyProv?.apiKey) {
    balanceInfo = await probeApiBalance({
      apiKey: activeKeyProv.apiKey,
      baseUrl: activeKeyProv.baseUrlHint,
      providerHint: activeKeyProv.providerId,
      forceRefresh
    });
  }

  const accounts: DetectedAccount[] = [];
  for (const prov of authProviders) {
    const isGoogleUltra = prov === 'google-ai-ultra';
    accounts.push({
      id: `acct-pi-${prov}`,
      agentId: 'pi',
      label: isGoogleUltra ? 'Google AI Ultra plan' : prov,
      email: null,
      plan: isGoogleUltra ? 'Google AI Ultra OAuth' : 'Pi OAuth',
      source: 'pi-auth',
      isActive: preferredPiProvider
        ? prov === preferredPiProvider
        : prov === settings?.defaultProvider,
      envOverrides: { PHASOR_PI_PROVIDER: prov }
    });
  }
  for (const prov of Object.keys(customModels?.providers ?? {})) {
    if (isDismissedPiProvider(prov)) continue;
    if (!authProviders.includes(prov)) {
      accounts.push({
        id: `acct-pi-${prov}`,
        agentId: 'pi',
        label: `${prov} (本地路由)`,
        email: null,
        plan: 'Custom Provider',
        source: 'pi-models',
        isActive: preferredPiProvider ? prov === preferredPiProvider : false,
        envOverrides: { PHASOR_PI_PROVIDER: prov }
      });
    }
  }

  const finalModels = models.length > 0 ? models : base.models;
  const finalDefault =
    (preferredPiProvider
      ? finalModels.find((m) => m.id.startsWith(`${preferredPiProvider}/`))?.id
      : null) ??
    defaultFull ??
    finalModels[0]?.id ??
    base.defaultModel;
  const activeLabel =
    activeKeyProv?.label ?? accounts.find((a) => a.isActive)?.label ?? accounts[0]?.label ?? null;

  const effectiveProviderCount = Math.max(accounts.length, activeEnvProviders.length);
  const hasAuth = effectiveProviderCount > 0;

  const primaryWin = balanceInfo?.quotaWindowPrimary ?? null;
  const secondaryWin = balanceInfo?.quotaWindowSecondary ?? null;

  return {
    ...base,
    authStatus: hasAuth ? 'ready' : 'unauthenticated',
    accounts,
    activeAccountLabel: activeLabel,
    hasQuotaData: Boolean(primaryWin),
    liveQuotaPercent: primaryWin ? primaryWin.usedPercent : null,
    quotaWindowPrimary: primaryWin,
    quotaWindowSecondary: secondaryWin,
    balanceInfo,
    statusDetail: balanceInfo?.summaryText
      ? `${activeLabel ? `${activeLabel} · ` : ''}${balanceInfo.summaryText}`
      : !hasAuth
        ? '未登录账号'
        : effectiveProviderCount === 1 && activeLabel
          ? `${activeLabel} · ${finalModels.length} 个模型`
          : `${finalModels.length} 个模型 · ${effectiveProviderCount} 个已认证 Provider`,
    models: finalModels,
    defaultModel: finalDefault
  };
}

async function probeDsh(
  base: AgentDetection,
  envOverrides: Record<string, string> = {},
  forceRefresh = false
): Promise<AgentDetection> {
  const apiKey =
    envOverrides.DEEPSEEK_API_KEY?.trim() ||
    envOverrides.OPENAI_API_KEY?.trim() ||
    process.env.DEEPSEEK_API_KEY?.trim() ||
    '';
  const baseUrl =
    envOverrides.DEEPSEEK_BASE_URL?.trim() ||
    process.env.DEEPSEEK_BASE_URL?.trim() ||
    'https://api.deepseek.com';

  if (!apiKey) {
    return {
      ...base,
      authStatus: 'unauthenticated',
      statusDetail: '需配置 DeepSeek 官方 API Key',
      balanceInfo: null
    };
  }

  const balanceInfo = await probeApiBalance({
    apiKey,
    baseUrl,
    providerHint: 'deepseek',
    forceRefresh
  });

  const detail = balanceInfo?.summaryText
    ? `DeepSeek 官方 Key · 余额 ${balanceInfo.summaryText}`
    : balanceInfo?.error
      ? `DeepSeek API Key 校验失败 (${balanceInfo.error})`
      : 'DeepSeek API Key 已就绪';

  return {
    ...base,
    authStatus: balanceInfo?.error ? 'unauthenticated' : 'ready',
    activeAccountLabel: 'DeepSeek Official API',
    balanceInfo,
    statusDetail: detail
  };
}

async function probeClaude(
  base: AgentDetection,
  envOverrides: Record<string, string> = {}
): Promise<AgentDetection> {
  const home = os.homedir();
  const claudeDir = envOverrides.CLAUDE_CONFIG_DIR || path.join(home, '.claude');
  const claudeSettings = readJsonSafe<{
    model?: string;
    env?: Record<string, string>;
  }>(path.join(claudeDir, 'settings.json'));
  const claudeRoot = readJsonSafe<{
    oauthAccount?: { emailAddress?: string; organizationName?: string; billingType?: string };
  }>(
    envOverrides.CLAUDE_CONFIG_DIR
      ? path.join(claudeDir, '.claude.json')
      : path.join(home, '.claude.json')
  );

  const authRes = await runQuickCommand('claude', ['auth', 'status'], 3000, envOverrides);
  let loggedIn = false;
  let authPlan: string | null = null;
  let authEmail: string | null = null;
  try {
    const parsed = JSON.parse(authRes.stdout) as {
      loggedIn?: boolean;
      email?: string;
      subscriptionType?: string;
      plan?: string;
      authMethod?: string;
    };
    loggedIn = Boolean(parsed.loggedIn);
    if (typeof parsed.email === 'string' && parsed.email.trim()) {
      authEmail = parsed.email.trim();
    }
    const rawSub = parsed.subscriptionType || parsed.plan || null;
    if (typeof rawSub === 'string' && rawSub.trim()) {
      authPlan = rawSub.trim().charAt(0).toUpperCase() + rawSub.trim().slice(1);
    }
  } catch {
    loggedIn = false;
  }

  const baseUrl = claudeSettings?.env?.ANTHROPIC_BASE_URL;
  let proxyOffline = false;
  if (baseUrl && /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/i.test(baseUrl)) {
    const alive = await checkLocalTcp(baseUrl, 300);
    if (!alive) proxyOffline = true;
  }

  const accounts: DetectedAccount[] = [];
  const oauthEmail = claudeRoot?.oauthAccount?.emailAddress ?? authEmail ?? null;
  const rawBilling = claudeRoot?.oauthAccount?.billingType;
  const formattedPlan =
    authPlan ??
    (rawBilling
      ? /max/i.test(rawBilling)
        ? 'Max'
        : /pro/i.test(rawBilling)
          ? 'Pro'
          : /team/i.test(rawBilling)
            ? 'Team'
            : /enterprise/i.test(rawBilling)
              ? 'Enterprise'
              : 'OAuth'
      : 'OAuth');
  if (loggedIn || oauthEmail) {
    accounts.push({
      id: 'acct-claude-oauth',
      agentId: 'claude',
      label: oauthEmail ? `${oauthEmail} (${formattedPlan})` : `Claude 官方订阅 (${formattedPlan})`,
      email: oauthEmail,
      plan: formattedPlan,
      source: 'claude-oauth',
      isActive: !baseUrl || proxyOffline,
      envOverrides: { ANTHROPIC_BASE_URL: '' }
    });
  }
  if (baseUrl) {
    accounts.push({
      id: 'acct-claude-router',
      agentId: 'claude',
      label: `本地路由 (${baseUrl})`,
      email: null,
      plan: proxyOffline ? '未启动' : 'Router',
      source: 'claude-settings',
      isActive: !proxyOffline,
      envOverrides: { ANTHROPIC_BASE_URL: baseUrl }
    });
  }

  const models: AgentModelOption[] = [];
  const seen = new Set<string>();
  const add = (id?: string, label?: string, isDefault = false) => {
    if (!id || seen.has(id)) return;
    seen.add(id);
    models.push({
      id,
      label: label ?? id,
      isDefault,
      supportedEfforts: ['low', 'medium', 'high', 'max']
    });
  };

  if (claudeSettings?.model) {
    add(claudeSettings.model, `${claudeSettings.model} (本机配置)`, true);
  }
  for (const m of base.models) {
    add(m.id, m.label, models.length === 0);
  }
  add(claudeSettings?.env?.ANTHROPIC_DEFAULT_SONNET_MODEL);
  add(claudeSettings?.env?.ANTHROPIC_DEFAULT_OPUS_MODEL);
  add(claudeSettings?.env?.ANTHROPIC_DEFAULT_HAIKU_MODEL);
  add('sonnet', 'Claude Sonnet (CLI 别名)');
  add('opus', 'Claude Opus (CLI 别名)');
  add('haiku', 'Claude Haiku (CLI 别名)');

  const activeLabel = accounts.find((a) => a.isActive)?.label ?? accounts[0]?.label ?? null;
  const authStatus = loggedIn ? 'ready' : proxyOffline ? 'proxy_offline' : 'unauthenticated';
  const statusDetail =
    loggedIn && proxyOffline
      ? `OAuth 已登录 (本地路由 ${baseUrl} 未启动)`
      : loggedIn
        ? (activeLabel ?? 'Claude OAuth 已连接')
        : proxyOffline
          ? `本地路由 ${baseUrl} 未启动`
          : '需执行 claude 登录';

  return {
    ...base,
    authStatus,
    accounts,
    activeAccountLabel: activeLabel,
    quotaResetCards: loggedIn
      ? {
          supported: true,
          availableCount: 0,
          nextExpiresAt: null,
          canRedeemNow: true,
          reason: null,
          manageUrl: OFFICIAL_QUOTA_MANAGE_URLS.claude ?? null,
          mode: 'cli_command'
        }
      : null,
    statusDetail,
    models,
    defaultModel: models[0]?.id ?? base.defaultModel
  };
}

function groupAntigravityModels(
  rawModels: Array<{ id: string; label: string }>
): AgentModelOption[] {
  const familyBuckets = new Map<
    string,
    {
      baseId: string;
      cleanLabel: string;
      variants: Array<{ effort: ReasoningEffort; id: string; label: string }>;
    }
  >();
  const standalone: Array<{ id: string; label: string }> = [];

  for (const m of rawModels) {
    const match = m.id.match(/^(.+)-(low|medium|high|xhigh|max)$/i);
    if (!match) {
      standalone.push(m);
      continue;
    }
    const baseId = match[1];
    const effort = match[2].toLowerCase() as ReasoningEffort;
    const cleanLabel =
      m.label.replace(/\s*\((Low|Medium|High|XHigh|Max)\)\s*$/i, '').trim() || baseId;
    const bucket = familyBuckets.get(baseId) ?? { baseId, cleanLabel, variants: [] };
    if (!bucket.variants.some((v) => v.effort === effort)) {
      bucket.variants.push({ effort, id: m.id, label: m.label });
    }
    familyBuckets.set(baseId, bucket);
  }

  const grouped: AgentModelOption[] = [];
  for (const bucket of familyBuckets.values()) {
    if (bucket.variants.length >= 2) {
      const supportedEfforts = EFFORT_ORDER.filter((ef) =>
        bucket.variants.some((v) => v.effort === ef)
      );
      const effortVariantMap: Record<string, string> = {};
      for (const v of bucket.variants) {
        effortVariantMap[v.effort] = v.id;
      }
      grouped.push({
        id: bucket.baseId,
        label: bucket.cleanLabel,
        isDefault: bucket.baseId === 'gemini-4-neon',
        supportedEfforts,
        effortVariantMap
      });
    } else {
      const single = bucket.variants[0];
      grouped.push({
        id: single.id,
        label: single.label,
        isDefault: false,
        supportedEfforts: []
      });
    }
  }

  for (const s of standalone) {
    grouped.push({
      id: s.id,
      label: s.label,
      isDefault: false,
      supportedEfforts: []
    });
  }

  if (grouped.length > 0 && !grouped.some((m) => m.isDefault)) {
    grouped[0].isDefault = true;
  }
  return grouped;
}

let agyProbeCache: { slotKey: string; result: AgentDetection; expiresAt: number } | null = null;
let agyProbeInFlight: { slotKey: string; promise: Promise<AgentDetection> } | null = null;
const AGY_PROBE_TTL_MS = 2 * 60_000;

function readAntigravityMeta(envOverrides: Record<string, string> = {}): {
  verified?: { email?: string };
  emailHint?: string;
} | null {
  const slotDir = envOverrides.PHASOR_AGY_SLOT_DIR?.trim();
  if (slotDir) {
    const slotMeta = readJsonSafe<{
      verified?: { email?: string };
      emailHint?: string;
    }>(path.join(slotDir, 'antigravity-acp-meta.json'));
    if (slotMeta) return slotMeta;
  }
  return readJsonSafe<{
    verified?: { email?: string };
    emailHint?: string;
  }>(path.join(os.homedir(), '.gemini', 'antigravity-acp-meta.json'));
}

function buildPassiveAntigravityDetection(
  base: AgentDetection,
  envOverrides: Record<string, string> = {}
): AgentDetection {
  const slotKey = envOverrides.PHASOR_AGY_SLOT_DIR?.trim() ?? '';
  const cached =
    (agyProbeCache && agyProbeCache.slotKey === slotKey ? agyProbeCache.result : null) ??
    (!slotKey ? (latestDiscoveryAgents?.find((a) => a.id === 'antigravity') ?? null) : null);
  if (cached) {
    return {
      ...cached,
      ...pickLifecycleFields(base),
      version: base.version ?? cached.version
    };
  }
  const meta = readAntigravityMeta(envOverrides);
  const email = meta?.verified?.email || meta?.emailHint || null;
  const accounts: DetectedAccount[] = email
    ? [
        {
          id: 'acct-agy-local',
          agentId: 'antigravity',
          label: email,
          email,
          plan: 'Google Account',
          source: 'agy-cli',
          isActive: true,
          envOverrides: {}
        }
      ]
    : [];
  return {
    ...base,
    authStatus: 'ready',
    accounts,
    activeAccountLabel: email,
    statusDetail: email ?? 'Antigravity CLI Ready'
  };
}

async function probeAntigravity(
  base: AgentDetection,
  envOverrides: Record<string, string> = {},
  allowCliProbe = false,
  bypassCache = false
): Promise<AgentDetection> {
  if (!allowCliProbe) {
    return buildPassiveAntigravityDetection(base, envOverrides);
  }
  const slotKey = envOverrides.PHASOR_AGY_SLOT_DIR?.trim() ?? '';
  if (
    !bypassCache &&
    agyProbeCache &&
    agyProbeCache.slotKey === slotKey &&
    Date.now() < agyProbeCache.expiresAt
  ) {
    return { ...agyProbeCache.result, ...pickLifecycleFields(base) };
  }
  if (agyProbeInFlight && agyProbeInFlight.slotKey === slotKey) {
    const shared = await agyProbeInFlight.promise;
    return { ...shared, ...pickLifecycleFields(base) };
  }
  const promise = probeAntigravityUncached(base, envOverrides)
    .then((probed) => {
      agyProbeCache = { slotKey, result: probed, expiresAt: Date.now() + AGY_PROBE_TTL_MS };
      return probed;
    })
    .finally(() => {
      if (agyProbeInFlight?.promise === promise) {
        agyProbeInFlight = null;
      }
    });
  agyProbeInFlight = { slotKey, promise };
  return promise;
}

function pickLifecycleFields(base: AgentDetection): Partial<AgentDetection> {
  return {
    available: base.available,
    commandPath: base.commandPath,
    version: base.version,
    canInstall: base.canInstall,
    installCommand: base.installCommand,
    latestVersion: base.latestVersion,
    updateAvailable: base.updateAvailable,
    updateCheckedAt: base.updateCheckedAt
  };
}

export function invalidateAntigravityProbeCache(): void {
  agyProbeCache = null;
}

async function probeAntigravityUncached(
  base: AgentDetection,
  envOverrides: Record<string, string> = {}
): Promise<AgentDetection> {
  // Run sequentially rather than concurrently so two agy language servers never contend
  // over ~/.gemini/antigravity-cli state files or shared OS keyring tokens.
  const modelsRes = await runQuickCommand('agy', ['models'], 9000, envOverrides);
  const modelsCombined = `${modelsRes.stdout}\n${modelsRes.stderr}`;
  const modelsNeedsLogin =
    /please sign in|not logged into antigravity|interactive oauth/i.test(modelsCombined) &&
    !/^[a-z0-9][a-z0-9._-]+\t/im.test(modelsRes.stdout);
  const usageRes = modelsNeedsLogin
    ? { code: modelsRes.code, stdout: '', stderr: '' }
    : await runQuickCommand('agy', ['usage'], 9000, envOverrides);

  const combined = `${modelsRes.stdout}\n${modelsRes.stderr}\n${usageRes.stdout}\n${usageRes.stderr}`;
  const needsLogin =
    modelsNeedsLogin ||
    (/please sign in|not logged into antigravity|interactive oauth/i.test(combined) &&
      !/^[a-z0-9][a-z0-9._-]+\t/im.test(modelsRes.stdout));

  const rawModels: Array<{ id: string; label: string }> = [];
  if (!needsLogin && modelsRes.stdout.trim()) {
    for (const line of modelsRes.stdout.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || /^fetching/i.test(trimmed)) continue;
      const parts = trimmed.split('\t');
      const id = parts[0]?.trim();
      const label = parts[1]?.trim() || id;
      if (id && /^[a-z0-9][a-z0-9._-]+$/i.test(id)) {
        rawModels.push({ id, label });
      }
    }
  }
  const models: AgentModelOption[] = rawModels.length > 0 ? groupAntigravityModels(rawModels) : [];

  let liveQuotaPercent: number | null = null;
  let quotaWindowPrimary: QuotaWindow | null = null;
  let quotaWindowSecondary: QuotaWindow | null = null;

  for (const line of usageRes.stdout.split(/\r?\n/)) {
    const parts = line.split('\t').map((s) => s.trim());
    if (parts.length < 3) continue;
    const [group, metric, pctStr, resetIso] = parts;
    const pctMatch = pctStr.match(/(\d+)/);
    if (!pctMatch) continue;
    const remaining = Number(pctMatch[1]);
    const used = Math.max(0, Math.min(100, 100 - remaining));
    const resetsAt = resetIso ? Math.floor(Date.parse(resetIso) / 1000) || null : null;

    if (/gemini/i.test(group)) {
      if (/five hour/i.test(metric)) {
        liveQuotaPercent = used;
        quotaWindowPrimary = { usedPercent: used, windowMins: 300, resetsAt };
      } else if (/weekly/i.test(metric)) {
        quotaWindowSecondary = { usedPercent: used, windowMins: 10080, resetsAt };
      }
    }
  }

  const meta = readAntigravityMeta(envOverrides);
  const email = meta?.verified?.email || meta?.emailHint || null;
  const accounts: DetectedAccount[] = [];
  if (!needsLogin) {
    accounts.push({
      id: 'acct-agy-local',
      agentId: 'antigravity',
      label: email ?? 'Antigravity Google Account',
      email,
      plan: 'Google Account',
      source: 'agy-cli',
      isActive: true,
      envOverrides: {}
    });
  }

  const finalModels = models.length > 0 ? models : base.models;
  const defaultModel =
    finalModels.find((m) => m.isDefault)?.id ?? finalModels[0]?.id ?? base.defaultModel;
  const activeLabel = accounts[0]?.label ?? null;
  const detailParts = [];
  if (activeLabel) detailParts.push(activeLabel);
  if (liveQuotaPercent !== null) detailParts.push(`5h 已用 ${liveQuotaPercent}%`);

  return {
    ...base,
    authStatus: needsLogin ? 'unauthenticated' : 'ready',
    accounts,
    activeAccountLabel: activeLabel,
    hasQuotaData:
      liveQuotaPercent !== null || quotaWindowPrimary !== null || quotaWindowSecondary !== null,
    liveQuotaPercent,
    quotaWindowPrimary,
    quotaWindowSecondary,
    statusDetail: needsLogin
      ? '需在终端执行 agy 登录'
      : detailParts.join(' · ') || 'Antigravity CLI Ready',
    models: finalModels,
    defaultModel
  };
}

async function probeGemini(
  base: AgentDetection,
  envOverrides: Record<string, string> = {}
): Promise<AgentDetection> {
  const gemRoot = envOverrides.GEMINI_CLI_HOME || os.homedir();
  const settings = readJsonSafe<{ model?: { name?: string } }>(
    path.join(gemRoot, '.gemini', 'settings.json')
  );
  const googleAccounts = readJsonSafe<{ active?: string; old?: string[] }>(
    path.join(gemRoot, '.gemini', 'google_accounts.json')
  );
  const configuredModel = settings?.model?.name;

  const accounts: DetectedAccount[] = [];
  if (googleAccounts?.active) {
    accounts.push({
      id: `acct-gemini-${googleAccounts.active}`,
      agentId: 'gemini',
      label: googleAccounts.active,
      email: googleAccounts.active,
      plan: 'Google Account',
      source: 'gemini-oauth',
      isActive: true,
      envOverrides: {}
    });
  }
  for (const oldEmail of googleAccounts?.old ?? []) {
    if (!oldEmail || oldEmail === googleAccounts?.active) continue;
    accounts.push({
      id: `acct-gemini-${oldEmail}`,
      agentId: 'gemini',
      label: oldEmail,
      email: oldEmail,
      plan: 'Google Account',
      source: 'gemini-oauth',
      isActive: false,
      envOverrides: {}
    });
  }

  const explicitGemHome = Boolean(envOverrides.GEMINI_CLI_HOME?.trim());
  const oauthCreds = readJsonSafe<Record<string, unknown>>(
    path.join(gemRoot, '.gemini', 'oauth_creds.json')
  );
  const hasLocalOauthCreds = Boolean(oauthCreds && Object.keys(oauthCreds).length > 0);
  const hasApiKey = Boolean(
    envOverrides.GEMINI_API_KEY?.trim() ||
      envOverrides.GOOGLE_API_KEY?.trim() ||
      (!explicitGemHome &&
        (process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim()))
  );
  const hasVertexOrAdc = Boolean(
    envOverrides.GOOGLE_APPLICATION_CREDENTIALS?.trim() ||
      envOverrides.GOOGLE_GENAI_USE_VERTEXAI?.trim() ||
      (!explicitGemHome &&
        (process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim() ||
          process.env.GOOGLE_GENAI_USE_VERTEXAI?.trim()))
  );

  let authError: string | null = null;
  let sessionOk = false;
  let stderrText = '';
  // Skip spawning `gemini --acp` when no local credentials exist; otherwise Gemini CLI
  // launches the system browser for interactive OAuth on every background discovery cycle.
  if (hasLocalOauthCreds || hasApiKey || hasVertexOrAdc) {
    await new Promise<void>((resolve) => {
      const rawTarget = resolveSpawnTarget('gemini', ['--acp']);
      const target = normalizeWindowsShellSpawn(rawTarget.command, rawTarget.args, rawTarget.shell);
      const child = spawn(target.command, target.args, {
        env: {
          ...buildSubprocessEnv(envOverrides),
          NO_BROWSER: 'true'
        },
        shell: target.shell,
        ...(target.windowsVerbatimArguments ? { windowsVerbatimArguments: true } : {}),
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe']
      });
      child.stdin.on('error', () => {});
      let buf = '';
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          killChildProcessTree(child);
        } catch {
          // Ignore kill error
        }
        resolve();
      };
      const timer = setTimeout(finish, 4000);
      child.on('error', finish);
      child.on('close', finish);
      child.stderr.on('data', (chunk: Buffer) => {
        stderrText += chunk.toString('utf8');
      });
      child.stdout.on('data', (chunk: Buffer) => {
        buf += chunk.toString('utf8');
        const lines = buf.split(/\r?\n/);
        buf = lines.pop() ?? '';
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const msg = JSON.parse(line) as { id?: number; error?: { message?: string } };
            if (msg.id === 1) {
              child.stdin.write(
                `${JSON.stringify({
                  jsonrpc: '2.0',
                  id: 2,
                  method: 'session/new',
                  params: { cwd: process.cwd(), mcpServers: [] }
                })}\n`
              );
            } else if (msg.id === 2) {
              if (msg.error?.message) {
                authError = msg.error.message;
              } else {
                sessionOk = true;
              }
              finish();
            }
          } catch {
            // Ignore malformed JSON line
          }
        }
      });
      child.stdin.write(
        `${JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {
            protocolVersion: 1,
            clientCapabilities: {
              fs: { readTextFile: false, writeTextFile: false },
              terminal: false
            },
            clientInfo: { name: 'phasor', version: '0.1.0' }
          }
        })}\n`
      );
    });
  }

  const models: AgentModelOption[] = [];
  if (configuredModel) {
    models.push({
      id: configuredModel,
      label: `${configuredModel} (本机默认)`,
      isDefault: true,
      supportedEfforts: []
    });
  }
  for (const m of base.models) {
    if (!models.some((x) => x.id === m.id)) {
      models.push({ ...m, isDefault: models.length === 0 });
    }
  }

  const combinedErr = `${authError ?? ''}\n${stderrText}`;
  const hasAuthError = Boolean(
    combinedErr.trim() &&
      /api[\s_-]?key|auth|sign[\s_-]?in|login|credential|unauthenticated|unauthorized/i.test(
        combinedErr
      )
  );
  const unauth = hasAuthError || (!sessionOk && !hasLocalOauthCreds && !hasApiKey);
  const activeLabel = accounts[0]?.label ?? null;

  return {
    ...base,
    authStatus: unauth ? 'unauthenticated' : 'ready',
    accounts,
    activeAccountLabel: activeLabel,
    statusDetail: unauth
      ? `${activeLabel ? `${activeLabel} · ` : ''}需配置 GEMINI_API_KEY 或切换 OAuth`
      : (activeLabel ?? 'Gemini ACP Ready'),
    models,
    defaultModel: models[0]?.id ?? base.defaultModel
  };
}

function readCodeBuddyPackagedModels(
  commandPath: string | null,
  envOverrides: Record<string, string>
): AgentModelOption[] {
  const candidates: string[] = [];
  if (commandPath) {
    const dir = path.dirname(commandPath);
    candidates.push(path.join(dir, 'node_modules', '@tencent-ai', 'codebuddy-code'));
    candidates.push(path.resolve(dir, '..'));
  }
  if (process.env.APPDATA) {
    candidates.push(
      path.join(process.env.APPDATA, 'npm', 'node_modules', '@tencent-ai', 'codebuddy-code')
    );
  }
  const preferExternal = envOverrides.CODEBUDDY_INTERNET_ENVIRONMENT?.toLowerCase() === 'external';
  const fileNames = preferExternal
    ? ['product.json', 'product.internal.json']
    : ['product.internal.json', 'product.json'];

  for (const pkgRoot of candidates) {
    for (const fileName of fileNames) {
      const productFile = path.join(pkgRoot, fileName);
      const parsed = readJsonSafe<{
        models?: Array<{
          id?: string;
          name?: string;
          isDefault?: boolean;
          tags?: string[];
          supportsReasoning?: boolean;
          descriptionZh?: string;
          descriptionEn?: string;
          reasoning?: { supportedEfforts?: string[] };
        }>;
      }>(productFile);
      if (!parsed?.models || !Array.isArray(parsed.models)) continue;
      const out: AgentModelOption[] = [];
      const seen = new Set<string>();
      for (const m of parsed.models) {
        const id = m.id?.trim();
        if (!id || id === 'default' || id === 'default-model' || seen.has(id)) continue;
        if (m.tags?.some((t) => t === 'text-to-image' || t === 'image-to-image')) continue;
        seen.add(id);
        const rawEfforts = (m.reasoning?.supportedEfforts ?? []).filter((e): e is ReasoningEffort =>
          EFFORT_ORDER.includes(e as ReasoningEffort)
        );
        const supportedEfforts: ReasoningEffort[] =
          rawEfforts.length > 0 ? rawEfforts : m.supportsReasoning ? ['high'] : [];
        out.push({
          id,
          label: m.name?.trim() || id,
          description: m.descriptionZh || m.descriptionEn,
          isDefault: Boolean(m.isDefault),
          supportedEfforts
        });
      }
      if (out.length > 0) {
        if (!out.some((x) => x.isDefault)) {
          const hy4 = out.find((x) => x.id === 'hy4-preview');
          if (hy4) hy4.isDefault = true;
          else out[0].isDefault = true;
        }
        return out;
      }
    }
  }
  return [];
}

function readCodeBuddyCustomModels(configDir: string): AgentModelOption[] {
  const raw = readJsonSafe<
    | {
        models?: Array<{
          id?: string;
          name?: string;
          reasoning?: { supportedEfforts?: string[] };
          supportsReasoning?: boolean;
        }>;
      }
    | Array<{
        id?: string;
        name?: string;
        reasoning?: { supportedEfforts?: string[] };
        supportsReasoning?: boolean;
      }>
  >(path.join(configDir, 'models.json'));
  const items = Array.isArray(raw) ? raw : (raw?.models ?? []);
  const out: AgentModelOption[] = [];
  for (const item of items) {
    const rawId = item?.id?.trim();
    if (!rawId) continue;
    const id = rawId.startsWith('custom-local:') ? rawId : `custom-local:${rawId}`;
    const rawEfforts = (item.reasoning?.supportedEfforts ?? []).filter((e): e is ReasoningEffort =>
      EFFORT_ORDER.includes(e as ReasoningEffort)
    );
    out.push({
      id,
      label: `${item.name?.trim() || rawId} (Local)`,
      isDefault: false,
      supportedEfforts: rawEfforts.length > 0 ? rawEfforts : item.supportsReasoning ? ['high'] : []
    });
  }
  return out;
}

export function readCodeBuddyLocalCreditUsage(
  configDir: string,
  nowMs = Date.now()
): { todayCredits: number; monthCredits: number; requestCount: number } {
  const projectsDir = path.join(configDir, 'projects');
  if (!fs.existsSync(projectsDir)) {
    return { todayCredits: 0, monthCredits: 0, requestCount: 0 };
  }

  const startOfToday = new Date(nowMs);
  startOfToday.setHours(0, 0, 0, 0);
  const todayStartMs = startOfToday.getTime();
  const monthCutoffMs = nowMs - 30 * 24 * 60 * 60 * 1000;

  const candidateFiles: Array<{ filePath: string; mtimeMs: number }> = [];
  const walk = (dir: string, depth: number) => {
    if (depth > 3) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full, depth + 1);
      } else if (entry.isFile() && /\.jsonl?$/i.test(entry.name)) {
        try {
          const stat = fs.statSync(full);
          if (stat.mtimeMs >= monthCutoffMs && stat.size <= 16 * 1024 * 1024) {
            candidateFiles.push({ filePath: full, mtimeMs: stat.mtimeMs });
          }
        } catch {
          // Ignore transient file stat errors
        }
      }
    }
  };
  walk(projectsDir, 0);
  candidateFiles.sort((a, b) => b.mtimeMs - a.mtimeMs);

  const byRequestId = new Map<string, { credit: number; ts: number }>();
  let anonymousIdx = 0;

  for (const item of candidateFiles.slice(0, 80)) {
    let raw: string;
    try {
      raw = fs.readFileSync(item.filePath, 'utf8');
    } catch {
      continue;
    }
    if (!raw.includes('credit')) continue;
    for (const line of raw.split(/\r?\n/)) {
      if (!line?.includes('credit')) continue;
      try {
        const row = JSON.parse(line) as {
          type?: string;
          timestamp?: number | string;
          providerData?: {
            credit?: unknown;
            conversationRequestId?: unknown;
            requestId?: unknown;
            rawUsage?: { credit?: unknown };
          };
        };
        const pd = row.providerData;
        const creditVal =
          row.type === 'credit-usage' ? pd?.credit : (pd?.rawUsage?.credit ?? pd?.credit);
        if (typeof creditVal !== 'number' || !Number.isFinite(creditVal) || creditVal < 0) {
          continue;
        }
        const rawTs =
          typeof row.timestamp === 'number'
            ? row.timestamp
            : typeof row.timestamp === 'string'
              ? Date.parse(row.timestamp)
              : item.mtimeMs;
        const ts = Number.isFinite(rawTs) ? rawTs : item.mtimeMs;
        if (ts < monthCutoffMs) continue;

        const reqIdRaw =
          typeof pd?.conversationRequestId === 'string' && pd.conversationRequestId.trim()
            ? pd.conversationRequestId.trim()
            : typeof pd?.requestId === 'string' && pd.requestId.trim()
              ? pd.requestId.trim()
              : `anon:${item.filePath}:${anonymousIdx++}`;
        const prev = byRequestId.get(reqIdRaw);
        if (!prev || creditVal > prev.credit) {
          byRequestId.set(reqIdRaw, { credit: creditVal, ts });
        }
      } catch {
        // Ignore malformed JSONL rows
      }
    }
  }

  let todayCredits = 0;
  let monthCredits = 0;
  for (const rec of byRequestId.values()) {
    monthCredits += rec.credit;
    if (rec.ts >= todayStartMs) {
      todayCredits += rec.credit;
    }
  }

  const round2 = (n: number) => Math.round(n * 100) / 100;
  return {
    todayCredits: round2(todayCredits),
    monthCredits: round2(monthCredits),
    requestCount: byRequestId.size
  };
}

async function probeWorkBuddy(
  base: AgentDetection,
  activeEnv?: Record<string, string>
): Promise<AgentDetection> {
  const cliPath = resolveWorkBuddyCliPath();
  if (!cliPath) {
    return {
      ...base,
      available: false,
      authStatus: 'unauthenticated',
      version: null,
      commandPath: null,
      statusDetail: '未检测到 WorkBuddy 桌面端（请先安装 WorkBuddy）'
    };
  }

  const wbDir = path.join(os.homedir(), '.workbuddy');
  const version = resolveWorkBuddyVersion();
  const catalog = readWorkBuddyLocalCatalog(wbDir);
  const explicitSlotDir = activeEnv?.PHASOR_WORKBUDDY_AUTH_DIR?.trim() || null;
  const slotFound = findAnyWorkBuddySlotAuth(explicitSlotDir);
  const slotAuth =
    slotFound?.auth ??
    (activeEnv?.CODEBUDDY_AUTH_TOKEN?.trim()
      ? { accessToken: activeEnv.CODEBUDDY_AUTH_TOKEN.trim(), domain: 'https://www.workbuddy.cn' }
      : null);
  const slotAuthDir = slotFound?.slotDir ?? explicitSlotDir ?? undefined;
  const hasApiKey = Boolean(
    activeEnv?.CODEBUDDY_API_KEY?.trim() ||
      (!explicitSlotDir && process.env.CODEBUDDY_API_KEY?.trim())
  );
  const hasKeyblob = !explicitSlotDir && fs.existsSync(path.join(wbDir, 'keyblob'));
  const hasExpiredSlotToken = Boolean(
    explicitSlotDir &&
      !slotAuth?.accessToken &&
      isExpiredSlotAuthFile(path.join(explicitSlotDir, 'workbuddy-auth.json'))
  );
  const authenticated = Boolean(slotAuth?.accessToken || hasApiKey || hasKeyblob);

  let resourceSummary = null as Awaited<ReturnType<typeof fetchWorkBuddyResourceSummary>>;
  if (slotAuth?.accessToken) {
    resourceSummary = await fetchWorkBuddyResourceSummary(slotAuth).catch(() => null);
  }

  const accounts: DetectedAccount[] = [];
  if (slotAuth?.accessToken) {
    const shortUid = slotAuth.uid
      ? slotAuth.uid.replace(/-/g, '').slice(0, 8)
      : catalog.shortUserId;
    const label =
      slotAuth.nickname || slotAuth.email || (shortUid ? `账号 ${shortUid}` : 'WorkBuddy');
    accounts.push({
      id: shortUid ? `acct-workbuddy-${shortUid}` : 'acct-workbuddy-oauth',
      agentId: 'workbuddy',
      label,
      email: slotAuth.email ?? null,
      plan: resourceSummary?.tierLabel ?? 'WorkBuddy',
      source: 'workbuddy-oauth',
      isActive: true,
      envOverrides: slotAuthDir ? { PHASOR_WORKBUDDY_AUTH_DIR: slotAuthDir } : {}
    });
  } else if (hasApiKey) {
    accounts.push({
      id: 'acct-workbuddy-apikey',
      agentId: 'workbuddy',
      label: 'WorkBuddy API Key',
      email: null,
      plan: 'API Key',
      source: 'workbuddy-env',
      isActive: true,
      envOverrides: {}
    });
  } else if (hasKeyblob) {
    accounts.push({
      id: catalog.shortUserId
        ? `acct-workbuddy-local-${catalog.shortUserId}`
        : 'acct-workbuddy-desktop',
      agentId: 'workbuddy',
      label: catalog.shortUserId ? `本机账号 ${catalog.shortUserId}` : 'WorkBuddy Desktop',
      email: null,
      plan: '本机桌面端',
      source: 'workbuddy-desktop',
      isActive: true,
      envOverrides: {}
    });
  }

  const localCreditUsage =
    !resourceSummary && authenticated ? readCodeBuddyLocalCreditUsage(wbDir) : null;
  let hasQuotaData = false;
  let liveQuotaPercent: number | null = null;
  let quotaWindowPrimary: QuotaWindow | null = null;
  let balanceInfo: AccountBalanceInfo | null = null;

  if (resourceSummary) {
    hasQuotaData = true;
    liveQuotaPercent = resourceSummary.usedPercent;
    const resetsAtSec = resourceSummary.resetAt
      ? Math.floor(Date.parse(resourceSummary.resetAt) / 1000)
      : null;
    quotaWindowPrimary = {
      usedPercent: resourceSummary.usedPercent,
      windowMins: 43200,
      resetsAt: Number.isFinite(resetsAtSec) ? resetsAtSec : null,
      label: '本月',
      usedValue: resourceSummary.usedCredits,
      remainingValue: resourceSummary.remainCredits,
      limitValue: resourceSummary.totalCredits,
      unit: 'credits'
    };
    balanceInfo = {
      kind: 'credit',
      source: 'live_api',
      tierLabel: resourceSummary.tierLabel,
      currency: 'credits',
      totalBalance: resourceSummary.remainCredits,
      grantedBalance: resourceSummary.totalCredits,
      toppedUpBalance: null,
      usedAmount: resourceSummary.usedCredits,
      isAvailable: true,
      planName: resourceSummary.planName,
      summaryText: resourceSummary.summaryText,
      quotaWindowPrimary,
      quotaWindowSecondary: null,
      quotaWindowMonthly: quotaWindowPrimary,
      checkedAt: new Date().toISOString(),
      error: null
    };
  } else if (
    localCreditUsage &&
    (localCreditUsage.monthCredits > 0 || localCreditUsage.todayCredits > 0)
  ) {
    balanceInfo = {
      kind: 'credit',
      source: 'local_estimate',
      tierLabel: 'WorkBuddy 本机',
      currency: 'credits',
      totalBalance: null,
      grantedBalance: null,
      toppedUpBalance: null,
      usedAmount: localCreditUsage.monthCredits,
      isAvailable: true,
      planName: 'WorkBuddy · 积分',
      summaryText: `本月已用 ${localCreditUsage.monthCredits} 积分 · 今日 ${localCreditUsage.todayCredits} 积分`,
      quotaWindowPrimary: null,
      quotaWindowSecondary: null,
      quotaWindowMonthly: null,
      checkedAt: new Date().toISOString(),
      error: null
    };
  }

  const models: AgentModelOption[] = catalog.models.map((m) => ({
    id: m.id,
    label: m.label,
    description: m.description,
    isDefault: Boolean(m.isDefault),
    supportedEfforts: m.supportedEfforts
  }));

  const statusDetail = resourceSummary
    ? `${accounts[0]?.label ?? 'WorkBuddy'} · ${resourceSummary.tierLabel} · ${resourceSummary.summaryText}`
    : hasApiKey
      ? 'Authenticated via CODEBUDDY_API_KEY'
      : hasKeyblob
        ? `本机账号${catalog.shortUserId ? ` (${catalog.shortUserId})` : ''} · 在「账号」中浏览器登录可实时查看积分余额`
        : hasExpiredSlotToken
          ? 'WorkBuddy 登录凭证已过期，请重新登录'
          : '需在 WorkBuddy 桌面端登录或通过浏览器 OAuth 登录';

  return {
    ...base,
    available: true,
    version,
    commandPath: cliPath,
    authStatus: authenticated ? 'ready' : 'unauthenticated',
    activeAccountLabel: accounts[0]?.label ?? null,
    statusDetail,
    hasQuotaData,
    liveQuotaPercent,
    quotaWindowPrimary,
    balanceInfo,
    accounts,
    models,
    defaultModel: catalog.defaultModel ?? 'auto'
  };
}

async function probeCodeBuddy(
  base: AgentDetection,
  envOverrides: Record<string, string> = {}
): Promise<AgentDetection> {
  const configDir = envOverrides.CODEBUDDY_CONFIG_DIR || path.join(os.homedir(), '.codebuddy');
  const internetEnv = (envOverrides.CODEBUDDY_INTERNET_ENVIRONMENT || 'internal')
    .trim()
    .toLowerCase();
  const isInternational = internetEnv === 'external';
  const effectiveProbeEnv: Record<string, string> = {
    ...envOverrides,
    CODEBUDDY_INTERNET_ENVIRONMENT: internetEnv,
    CODEBUDDY_BASE_URL:
      envOverrides.CODEBUDDY_BASE_URL?.trim() ||
      (isInternational ? 'https://www.codebuddy.ai/v2' : 'https://www.codebuddy.cn/v2'),
    ...(!isInternational
      ? {
          NO_PROXY:
            'localhost,127.0.0.1,::1,.codebuddy.cn,www.codebuddy.cn,.tencent.com,copilot.tencent.com,.workbuddy.cn',
          no_proxy:
            'localhost,127.0.0.1,::1,.codebuddy.cn,www.codebuddy.cn,.tencent.com,copilot.tencent.com,.workbuddy.cn',
          PHASOR_DISABLE_SYSTEM_PROXY: '1'
        }
      : {})
  };
  let authError: string | null = null;
  let sessionOk = false;
  const liveModels: AgentModelOption[] = [];
  let liveDefaultModel: string | null = null;
  let userDisplayName: string | null = null;

  await new Promise<void>((resolve) => {
    const rawTarget = resolveSpawnTarget('codebuddy', ['--acp']);
    const target = normalizeWindowsShellSpawn(rawTarget.command, rawTarget.args, rawTarget.shell);
    const child = spawn(target.command, target.args, {
      env: buildSubprocessEnv(effectiveProbeEnv),
      shell: target.shell,
      ...(target.windowsVerbatimArguments ? { windowsVerbatimArguments: true } : {}),
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe']
    });
    child.stdin.on('error', () => {});
    let buf = '';
    let settled = false;
    let sessionDone = false;
    let userInfoDone = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        killChildProcessTree(child);
      } catch {
        // Ignore kill error
      }
      resolve();
    };
    const maybeFinish = () => {
      if (sessionDone && userInfoDone) finish();
    };
    const timer = setTimeout(finish, 5500);
    child.on('error', finish);
    child.on('close', finish);
    child.stdout.on('data', (chunk: Buffer) => {
      buf += chunk.toString('utf8');
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const msg = JSON.parse(line) as {
            id?: number;
            result?: {
              userInfo?: {
                userName?: string;
                userNickname?: string;
                enterpriseId?: string;
              };
              models?: {
                currentModelId?: string;
                availableModels?: Array<{
                  modelId?: string;
                  name?: string;
                  description?: string | null;
                  _meta?: {
                    credits?: string | null;
                    effortOptions?: Array<{ value?: string }>;
                    supportsReasoning?: boolean;
                  };
                }>;
              };
            };
            error?: { message?: string };
          };
          if (msg.id === 1) {
            child.stdin.write(
              `${JSON.stringify({
                jsonrpc: '2.0',
                id: 2,
                method: 'session/new',
                params: { cwd: process.cwd(), mcpServers: [] }
              })}\n`
            );
            child.stdin.write(
              `${JSON.stringify({
                jsonrpc: '2.0',
                id: 3,
                method: '_codebuddy.ai/getUserInfo',
                params: {}
              })}\n`
            );
          } else if (msg.id === 2) {
            if (msg.error?.message) {
              authError = msg.error.message;
            } else {
              sessionOk = true;
              if (msg.result?.models?.availableModels) {
                liveDefaultModel = msg.result.models.currentModelId ?? null;
                for (const item of msg.result.models.availableModels) {
                  const id = item.modelId?.trim();
                  if (!id) continue;
                  const efforts = (item._meta?.effortOptions ?? [])
                    .map((o) => o.value ?? '')
                    .filter((e): e is ReasoningEffort =>
                      EFFORT_ORDER.includes(e as ReasoningEffort)
                    );
                  const rawCredit = item._meta?.credits?.trim() ?? '';
                  const localizedCredit = rawCredit
                    ? rawCredit
                        .replace(/\bcredits?\b/gi, '积分')
                        .replace(/\s+/g, ' ')
                        .trim()
                    : '';
                  const creditHint = localizedCredit ? ` · ${localizedCredit}` : '';
                  liveModels.push({
                    id,
                    label: `${item.name?.trim() || id}${creditHint}`,
                    description: item.description ?? undefined,
                    isDefault: id === liveDefaultModel,
                    supportedEfforts:
                      efforts.length > 0 ? efforts : item._meta?.supportsReasoning ? ['high'] : []
                  });
                }
              }
            }
            sessionDone = true;
            maybeFinish();
          } else if (msg.id === 3) {
            const ui = msg.result?.userInfo;
            const nick = ui?.userNickname?.trim() || ui?.userName?.trim() || '';
            if (nick) {
              userDisplayName = nick;
            }
            userInfoDone = true;
            maybeFinish();
          }
        } catch {
          // Ignore non-JSON preamble
        }
      }
    });
    child.stdin.write(
      `${JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: 1,
          clientCapabilities: {
            fs: { readTextFile: false, writeTextFile: false },
            terminal: false
          },
          clientInfo: { name: 'phasor', version: '0.1.0' }
        }
      })}\n`
    );
  });

  const explicitConfigDir = envOverrides.CODEBUDDY_CONFIG_DIR?.trim() || null;
  const unauth = Boolean(authError && /auth|login|sign in|credential/i.test(authError));
  const accounts: DetectedAccount[] = [];
  const hasApiKey = Boolean(
    envOverrides.CODEBUDDY_API_KEY?.trim() ||
      (!explicitConfigDir && process.env.CODEBUDDY_API_KEY?.trim())
  );
  const regionTag =
    envOverrides.CODEBUDDY_INTERNET_ENVIRONMENT?.toLowerCase() === 'external'
      ? 'Global'
      : envOverrides.CODEBUDDY_INTERNET_ENVIRONMENT?.toLowerCase() === 'ioa'
        ? 'iOA'
        : 'CN';

  const cbSlotFound = explicitConfigDir
    ? findAnyCodeBuddySlotAuth(explicitConfigDir)
    : (() => {
        const direct = readCodeBuddySlotAuth(configDir);
        return direct ? { auth: direct, slotDir: configDir } : findAnyCodeBuddySlotAuth();
      })();
  const cbSlotAuth =
    cbSlotFound?.auth ??
    (envOverrides.CODEBUDDY_AUTH_TOKEN?.trim()
      ? {
          accessToken: envOverrides.CODEBUDDY_AUTH_TOKEN.trim(),
          domain: isInternational ? 'https://www.codebuddy.ai' : 'https://www.codebuddy.cn'
        }
      : null);
  const defaultCbSlotFile = path.join(
    process.env.PHASOR_DATA_DIR || path.join(os.homedir(), '.phasor'),
    'accounts',
    'codebuddy',
    'default',
    'codebuddy-auth.json'
  );
  const hasExpiredSlotToken = Boolean(
    !cbSlotAuth?.accessToken &&
      (isExpiredSlotAuthFile(path.join(explicitConfigDir ?? configDir, 'codebuddy-auth.json')) ||
        (!explicitConfigDir && isExpiredSlotAuthFile(defaultCbSlotFile)))
  );
  const authenticated = Boolean(
    cbSlotAuth?.accessToken || hasApiKey || (!unauth && !hasExpiredSlotToken && sessionOk)
  );

  let cbResourceSummary = null as Awaited<ReturnType<typeof fetchWorkBuddyResourceSummary>>;
  if (cbSlotAuth?.accessToken) {
    cbResourceSummary = await fetchWorkBuddyResourceSummary({
      ...cbSlotAuth,
      domain:
        cbSlotAuth.domain ||
        (isInternational ? 'https://www.codebuddy.ai' : 'https://www.codebuddy.cn')
    }).catch(() => null);
  }

  const creditUsage = unauth || cbResourceSummary ? null : readCodeBuddyLocalCreditUsage(configDir);
  let hasQuotaData = false;
  let liveQuotaPercent: number | null = null;
  let quotaWindowPrimary: QuotaWindow | null = null;
  let balanceInfo: AccountBalanceInfo | null = null;

  if (cbResourceSummary) {
    hasQuotaData = true;
    liveQuotaPercent = cbResourceSummary.usedPercent;
    const resetsAtSec = cbResourceSummary.resetAt
      ? Math.floor(Date.parse(cbResourceSummary.resetAt) / 1000)
      : null;
    quotaWindowPrimary = {
      usedPercent: cbResourceSummary.usedPercent,
      windowMins: 43200,
      resetsAt: Number.isFinite(resetsAtSec) ? resetsAtSec : null,
      label: '本月',
      usedValue: cbResourceSummary.usedCredits,
      remainingValue: cbResourceSummary.remainCredits,
      limitValue: cbResourceSummary.totalCredits,
      unit: 'credits'
    };
    balanceInfo = {
      kind: 'credit',
      source: 'live_api',
      tierLabel: cbResourceSummary.tierLabel,
      currency: 'credits',
      totalBalance: cbResourceSummary.remainCredits,
      grantedBalance: cbResourceSummary.totalCredits,
      toppedUpBalance: null,
      usedAmount: cbResourceSummary.usedCredits,
      isAvailable: true,
      planName: `CodeBuddy ${regionTag} · ${cbResourceSummary.tierLabel}`,
      summaryText: cbResourceSummary.summaryText,
      quotaWindowPrimary,
      quotaWindowSecondary: null,
      quotaWindowMonthly: quotaWindowPrimary,
      checkedAt: new Date().toISOString(),
      error: null
    };
  } else if (!unauth && creditUsage) {
    balanceInfo = {
      kind: 'credit',
      source: 'local_estimate',
      tierLabel: `CodeBuddy ${regionTag}`,
      currency: 'credits',
      totalBalance: null,
      grantedBalance: null,
      toppedUpBalance: null,
      usedAmount: creditUsage.monthCredits,
      isAvailable: true,
      planName: `CodeBuddy ${regionTag} · 积分`,
      summaryText:
        creditUsage.monthCredits > 0
          ? `今日 ${creditUsage.todayCredits} · 近30天 ${creditUsage.monthCredits} 积分`
          : `近30天已耗 0 积分`,
      quotaWindowPrimary: null,
      quotaWindowSecondary: null,
      quotaWindowMonthly: null,
      checkedAt: new Date().toISOString(),
      error: null
    };
  }

  if (hasApiKey) {
    accounts.push({
      id: 'acct-codebuddy-apikey',
      agentId: 'codebuddy',
      label: userDisplayName ? `${userDisplayName} (API Key)` : 'CodeBuddy API Key',
      email: null,
      plan: 'API Key',
      source: 'codebuddy-env',
      isActive: true,
      envOverrides: {}
    });
  } else if (authenticated) {
    accounts.push({
      id: 'acct-codebuddy-local',
      agentId: 'codebuddy',
      label: userDisplayName ? `${userDisplayName} (${regionTag})` : `CodeBuddy (${regionTag})`,
      email: null,
      plan: `CodeBuddy ${regionTag}`,
      source: 'codebuddy-acp',
      isActive: true,
      envOverrides: {}
    });
  }

  const models: AgentModelOption[] = [];
  const seen = new Set<string>();
  const appendModels = (list: AgentModelOption[]) => {
    for (const m of list) {
      if (!m.id || seen.has(m.id)) continue;
      seen.add(m.id);
      models.push(m);
    }
  };
  appendModels(liveModels);
  if (models.length === 0) {
    appendModels(readCodeBuddyPackagedModels(base.commandPath, envOverrides));
  }
  appendModels(readCodeBuddyCustomModels(configDir));
  if (models.length === 0) {
    appendModels(base.models);
  }
  if (models.length > 0 && !models.some((m) => m.isDefault)) {
    models[0].isDefault = true;
  }

  const defaultModel =
    liveDefaultModel ?? models.find((m) => m.isDefault)?.id ?? models[0]?.id ?? base.defaultModel;
  const activeLabel = accounts[0]?.label ?? null;

  return {
    ...base,
    authStatus: authenticated ? 'ready' : 'unauthenticated',
    accounts,
    activeAccountLabel: activeLabel,
    statusDetail: !authenticated
      ? hasExpiredSlotToken
        ? 'CodeBuddy 登录凭证已过期，请重新登录'
        : '需通过 CodeBuddy 官方浏览器登录或配置 CODEBUDDY_API_KEY'
      : cbResourceSummary
        ? `${activeLabel ?? 'CodeBuddy'} · ${cbResourceSummary.tierLabel} · ${cbResourceSummary.summaryText}`
        : `${activeLabel ?? 'CodeBuddy'} · 在「账号」中浏览器登录可实时查看剩余积分`,
    hasQuotaData,
    liveQuotaPercent,
    quotaWindowPrimary,
    balanceInfo,
    consoleKeyUrl: isInternational
      ? 'https://www.codebuddy.ai/profile/plan'
      : 'https://www.codebuddy.cn/profile/plan',
    models,
    defaultModel
  };
}

const OMP_VALID_EFFORTS: Record<ReasoningEffort, true> = {
  low: true,
  medium: true,
  high: true,
  xhigh: true,
  max: true,
  ultra: true
};

export interface ParsedOmpModelsResult {
  models: AgentModelOption[];
  providers: string[];
}

export function parseOmpModelsJson(rawJson: string): ParsedOmpModelsResult {
  if (!rawJson.trim()) return { models: [], providers: [] };
  try {
    const parsed = JSON.parse(rawJson) as {
      models?: Array<{
        provider?: string;
        kind?: string;
        id?: string;
        selector?: string;
        name?: string;
        reasoning?: boolean;
        thinking?: unknown;
      }>;
    };
    const rawList = Array.isArray(parsed?.models) ? parsed.models : [];
    const models: AgentModelOption[] = [];
    const seen = new Set<string>();
    const providers = new Set<string>();

    for (const item of rawList) {
      if (!item || typeof item !== 'object') continue;
      if (item.kind && item.kind !== 'chat') continue;
      const provider = typeof item.provider === 'string' ? item.provider.trim() : '';
      const shortId = typeof item.id === 'string' ? item.id.trim() : '';
      const selector =
        (typeof item.selector === 'string' && item.selector.trim()) ||
        (provider && shortId ? `${provider}/${shortId}` : shortId);
      if (!selector || seen.has(selector)) continue;
      seen.add(selector);
      if (provider) providers.add(provider);

      const rawThinking = Array.isArray(item.thinking) ? item.thinking : [];
      const efforts = rawThinking
        .filter((e): e is string => typeof e === 'string')
        .map((e) => e.trim().toLowerCase() as ReasoningEffort)
        .filter((e) => Boolean(OMP_VALID_EFFORTS[e]));
      const supportedEfforts =
        efforts.length > 0
          ? efforts
          : item.reasoning
            ? (['low', 'medium', 'high', 'xhigh'] as ReasoningEffort[])
            : [];
      const displayName =
        typeof item.name === 'string' && item.name.trim() && item.name.trim() !== selector
          ? provider
            ? `${item.name.trim()} (${provider})`
            : item.name.trim()
          : selector;
      models.push({
        id: selector,
        label: displayName,
        isDefault: false,
        supportedEfforts
      });
    }
    return { models, providers: [...providers] };
  } catch {
    return { models: [], providers: [] };
  }
}

export interface ParsedOmpUsageResult {
  accounts: DetectedAccount[];
  quotaWindowPrimary: QuotaWindow | null;
  quotaWindowSecondary: QuotaWindow | null;
  liveQuotaPercent: number | null;
}

export function parseOmpUsageJson(rawJson: string): ParsedOmpUsageResult {
  const empty: ParsedOmpUsageResult = {
    accounts: [],
    quotaWindowPrimary: null,
    quotaWindowSecondary: null,
    liveQuotaPercent: null
  };
  if (!rawJson.trim()) return empty;
  try {
    const parsed = JSON.parse(rawJson) as {
      reports?: Array<{
        provider?: string;
        account?: string;
        email?: string;
        plan?: string;
        tier?: string;
        limits?: Array<{
          label?: string;
          name?: string;
          amount?: {
            usedPercent?: number;
            remainingPercent?: number;
            used?: number;
            limit?: number;
            unit?: string;
          };
          window?: { label?: string; resetAt?: string; resetsAt?: string };
        }>;
      }>;
      accountsWithoutUsage?: Array<{
        provider?: string;
        account?: string;
        email?: string;
        plan?: string;
      }>;
    };

    const accounts: DetectedAccount[] = [];
    const seenAcct = new Set<string>();
    let quotaWindowPrimary: QuotaWindow | null = null;
    let quotaWindowSecondary: QuotaWindow | null = null;

    const reports = Array.isArray(parsed?.reports) ? parsed.reports : [];
    for (const r of reports) {
      if (!r || typeof r !== 'object') continue;
      const provider = typeof r.provider === 'string' ? r.provider.trim() : '';
      const email = typeof r.email === 'string' && r.email.trim() ? r.email.trim() : null;
      const accountName =
        typeof r.account === 'string' && r.account.trim() ? r.account.trim() : null;
      const plan =
        (typeof r.plan === 'string' && r.plan.trim()) ||
        (typeof r.tier === 'string' && r.tier.trim()) ||
        (provider ? `OMP (${provider})` : 'OMP');
      const key = `${provider}:${email ?? accountName ?? 'default'}`;
      if (!seenAcct.has(key)) {
        seenAcct.add(key);
        accounts.push({
          id: `acct-omp-${key.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
          agentId: 'omp',
          label: email || accountName || (provider ? `OMP (${provider})` : 'OMP Local'),
          email,
          plan,
          source: 'omp-usage',
          isActive: accounts.length === 0,
          envOverrides: {}
        });
      }

      const limits = Array.isArray(r.limits) ? r.limits : [];
      for (const lim of limits) {
        if (!lim || typeof lim !== 'object') continue;
        let usedPct: number | null = null;
        if (typeof lim.amount?.usedPercent === 'number') {
          usedPct = Math.max(0, Math.min(100, Math.round(lim.amount.usedPercent)));
        } else if (typeof lim.amount?.remainingPercent === 'number') {
          usedPct = Math.max(0, Math.min(100, Math.round(100 - lim.amount.remainingPercent)));
        } else if (
          typeof lim.amount?.used === 'number' &&
          typeof lim.amount?.limit === 'number' &&
          lim.amount.limit > 0
        ) {
          usedPct = Math.max(
            0,
            Math.min(100, Math.round((lim.amount.used / lim.amount.limit) * 100))
          );
        }
        if (usedPct === null) continue;
        const rawReset =
          (typeof lim.window?.resetAt === 'string' && lim.window.resetAt) ||
          (typeof lim.window?.resetsAt === 'string' && lim.window.resetsAt) ||
          null;
        const parsedResetMs = rawReset ? Date.parse(rawReset) : Number.NaN;
        const labelText = String(lim.label ?? lim.window?.label ?? lim.name ?? 'Window');
        const windowMins = /week|7d/i.test(labelText) ? 10080 : 300;
        const win: QuotaWindow = {
          usedPercent: usedPct,
          windowMins,
          resetsAt: Number.isFinite(parsedResetMs) ? Math.floor(parsedResetMs / 1000) : null,
          label: labelText,
          unit: 'percent',
          usedValue: typeof lim.amount?.used === 'number' ? lim.amount.used : null,
          limitValue: typeof lim.amount?.limit === 'number' ? lim.amount.limit : null
        };
        if (!quotaWindowPrimary) {
          quotaWindowPrimary = win;
        } else if (!quotaWindowSecondary) {
          quotaWindowSecondary = win;
        }
      }
    }

    const extra = Array.isArray(parsed?.accountsWithoutUsage) ? parsed.accountsWithoutUsage : [];
    for (const a of extra) {
      if (!a || typeof a !== 'object') continue;
      const provider = typeof a.provider === 'string' ? a.provider.trim() : '';
      const email = typeof a.email === 'string' && a.email.trim() ? a.email.trim() : null;
      const accountName =
        typeof a.account === 'string' && a.account.trim() ? a.account.trim() : null;
      const key = `${provider}:${email ?? accountName ?? 'default'}`;
      if (seenAcct.has(key)) continue;
      seenAcct.add(key);
      accounts.push({
        id: `acct-omp-${key.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
        agentId: 'omp',
        label: email || accountName || (provider ? `OMP (${provider})` : 'OMP Local'),
        email,
        plan:
          (typeof a.plan === 'string' && a.plan.trim()) || (provider ? `OMP (${provider})` : 'OMP'),
        source: 'omp-usage',
        isActive: accounts.length === 0,
        envOverrides: {}
      });
    }

    const liveQuotaPercent = quotaWindowPrimary ? quotaWindowPrimary.usedPercent : null;
    return { accounts, quotaWindowPrimary, quotaWindowSecondary, liveQuotaPercent };
  } catch {
    return empty;
  }
}

async function probeOmp(
  base: AgentDetection,
  envOverrides: Record<string, string> = {},
  allProfileEnvs: Array<Record<string, string>> = [],
  forceRefresh = false
): Promise<AgentDetection> {
  const mergedProbeEnv: Record<string, string> = {};
  for (const profEnv of allProfileEnvs) {
    for (const [k, v] of Object.entries(profEnv)) {
      if (k !== 'PHASOR_OMP_PROVIDER' && k !== 'PI_CODING_AGENT_DIR' && v?.trim()) {
        mergedProbeEnv[k] = v;
      }
    }
  }
  for (const [k, v] of Object.entries(envOverrides)) {
    if (v?.trim()) mergedProbeEnv[k] = v;
  }

  const unsetKeys = envOverrides.PI_CODING_AGENT_DIR ? [] : ['PI_CODING_AGENT_DIR'];

  const [modelsRes, usageRes] = await Promise.all([
    runQuickCommand('omp', ['models', '--json'], 5000, mergedProbeEnv, unsetKeys),
    runQuickCommand('omp', ['usage', '--json'], 5000, mergedProbeEnv, unsetKeys)
  ]);

  const parsedModels = parseOmpModelsJson(modelsRes.stdout);
  const parsedUsage = parseOmpUsageJson(usageRes.stdout);

  const activeEnvProviders = extractPiEnvProviders(envOverrides);
  const preferredProvider =
    envOverrides.PHASOR_OMP_PROVIDER?.trim() || activeEnvProviders[0]?.providerId || undefined;

  const models: AgentModelOption[] = [...parsedModels.models];
  if (preferredProvider && models.length > 0) {
    models.sort((a, b) => {
      const aHit = a.id.startsWith(`${preferredProvider}/`) ? 0 : 1;
      const bHit = b.id.startsWith(`${preferredProvider}/`) ? 0 : 1;
      return aHit - bHit;
    });
  }
  if (models.length === 0) {
    models.push(...base.models);
  }
  if (models.length > 0 && !models.some((m) => m.isDefault)) {
    models[0].isDefault = true;
  }

  const accounts: DetectedAccount[] = [...parsedUsage.accounts];
  const seenProviders = new Set(accounts.map((a) => a.plan?.toLowerCase() ?? ''));
  for (const prov of parsedModels.providers) {
    const tag = `omp (${prov})`.toLowerCase();
    if (seenProviders.has(tag)) continue;
    if (accounts.some((a) => a.label.toLowerCase().includes(prov.toLowerCase()))) continue;
    accounts.push({
      id: `acct-omp-provider-${prov.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
      agentId: 'omp',
      label: prov === 'google-ai-ultra' ? 'Google AI Ultra plan' : `OMP (${prov})`,
      email: null,
      plan: prov === 'google-ai-ultra' ? 'Google AI Ultra plan' : `OMP (${prov})`,
      source: 'omp-models',
      isActive: accounts.length === 0,
      envOverrides: {}
    });
  }

  let balanceInfo: AccountBalanceInfo | null = null;
  const balanceVendor = activeEnvProviders[0];
  if (balanceVendor) {
    try {
      balanceInfo = await probeApiBalance({
        providerHint: balanceVendor.providerId,
        apiKey: balanceVendor.apiKey,
        baseUrl: balanceVendor.baseUrlHint,
        forceRefresh
      });
    } catch {
      balanceInfo = null;
    }
  }

  const hasLiveModels = parsedModels.models.length > 0;
  const hasCreds = hasLiveModels || accounts.length > 0 || activeEnvProviders.length > 0;
  const defaultModel = models.find((m) => m.isDefault)?.id ?? models[0]?.id ?? base.defaultModel;
  const activeLabel =
    accounts[0]?.label ??
    (parsedModels.providers.length > 0 ? `OMP (${parsedModels.providers.join(', ')})` : null);

  return {
    ...base,
    authStatus: hasCreds ? 'ready' : 'unauthenticated',
    accounts,
    activeAccountLabel: activeLabel,
    hasQuotaData: Boolean(parsedUsage.quotaWindowPrimary),
    liveQuotaPercent: parsedUsage.liveQuotaPercent,
    quotaWindowPrimary: parsedUsage.quotaWindowPrimary,
    quotaWindowSecondary: parsedUsage.quotaWindowSecondary,
    balanceInfo,
    statusDetail: hasCreds
      ? (activeLabel ?? `OMP ACP Ready (${parsedModels.models.length} models)`)
      : '需通过 omp login 登录官方 OAuth 或配置 API Key',
    models,
    defaultModel
  };
}

function formatGrokModelLabel(modelId: string): string {
  const clean = modelId.trim();
  if (/^grok-\d/i.test(clean)) {
    return `Grok ${clean.slice(5)}`;
  }
  return clean;
}

export function parseGrokModelsOutput(stdout: string): {
  unauthenticated: boolean;
  defaultModel: string | null;
  models: AgentModelOption[];
} {
  const text = stdout || '';
  const unauthenticated = /not authenticated/i.test(text);
  let defaultModel: string | null = null;
  const models: AgentModelOption[] = [];
  const seen = new Set<string>();

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const defMatch = line.match(/^Default model:\s*(\S+)/i);
    if (defMatch?.[1]) {
      defaultModel = defMatch[1].trim();
      continue;
    }
    const itemMatch = line.match(/^([*-])\s+([^\s(]+)(?:\s*\(([^)]+)\))?/);
    if (itemMatch?.[2]) {
      const id = itemMatch[2].trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const isDef =
        itemMatch[1] === '*' || /default/i.test(itemMatch[3] ?? '') || id === defaultModel;
      if (isDef && !defaultModel) defaultModel = id;
      const supportsXhigh = /4\.6|heavy|reasoning|build/i.test(id);
      models.push({
        id,
        label: formatGrokModelLabel(id),
        isDefault: isDef,
        supportedEfforts: supportsXhigh
          ? ['low', 'medium', 'high', 'xhigh']
          : ['low', 'medium', 'high']
      });
    }
  }

  if (models.length > 0 && !models.some((m) => m.isDefault)) {
    models[0].isDefault = true;
    defaultModel = defaultModel ?? models[0].id;
  }

  return { unauthenticated, defaultModel, models };
}

async function probeGrok(
  base: AgentDetection,
  envOverrides: Record<string, string>
): Promise<AgentDetection> {
  const grokHome = envOverrides.GROK_HOME || path.join(os.homedir(), '.grok');
  const authPath = path.join(grokHome, 'auth.json');
  const authData = readJsonSafe<Record<string, unknown>>(authPath);
  const hasAuthFile = Boolean(
    authData &&
      typeof authData === 'object' &&
      Object.values(authData).some((entry) => {
        if (typeof entry === 'string') return entry.trim().length > 0;
        if (entry && typeof entry === 'object') {
          const rec = entry as Record<string, unknown>;
          return Boolean(rec.key || rec.access_token || rec.token || rec.accessToken);
        }
        return false;
      })
  );
  const hasApiKey = Boolean(envOverrides.XAI_API_KEY?.trim());

  const probeEnv: Record<string, string> = {};
  for (const [k, v] of Object.entries(envOverrides)) {
    if (v?.trim()) probeEnv[k] = v;
  }
  const unsetKeys = hasApiKey ? [] : ['XAI_API_KEY'];

  const modelsRes = await runQuickCommand('grok', ['models'], 3500, probeEnv, unsetKeys);
  const parsed = parseGrokModelsOutput(`${modelsRes.stdout}\n${modelsRes.stderr}`);

  const models = parsed.models.length > 0 ? parsed.models : base.models;
  const defaultModel =
    parsed.defaultModel ??
    models.find((m) => m.isDefault)?.id ??
    models[0]?.id ??
    base.defaultModel;

  const accounts: DetectedAccount[] = [];
  if (hasApiKey) {
    accounts.push({
      id: 'acct-grok-apikey',
      agentId: 'grok',
      label: 'xAI API Key',
      email: null,
      plan: 'xAI API',
      source: 'grok-env',
      isActive: true,
      envOverrides: {}
    });
  }
  if (hasAuthFile) {
    accounts.push({
      id: 'acct-grok-local',
      agentId: 'grok',
      label: 'Grok (grok.com)',
      email: null,
      plan: 'Grok Account',
      source: 'grok-auth',
      isActive: accounts.length === 0,
      envOverrides: {}
    });
  }

  const authenticated =
    hasApiKey ||
    hasAuthFile ||
    (!parsed.unauthenticated && modelsRes.code === 0 && parsed.models.length > 0);
  const activeLabel = accounts[0]?.label ?? (authenticated ? 'Grok (grok.com)' : null);

  return {
    ...base,
    authStatus: authenticated ? 'ready' : 'unauthenticated',
    accounts,
    activeAccountLabel: activeLabel,
    statusDetail: authenticated
      ? (activeLabel ?? `Grok ACP Ready (${models.length} models)`)
      : '需通过 grok login 登录 grok.com 或配置 XAI_API_KEY',
    models,
    defaultModel
  };
}

export async function discoverAgentsAsync(
  adapters: AgentAdapter[],
  opts?: {
    forceRefresh?: boolean;
    allowAntigravityCliProbe?: boolean;
    activeEnvByAgent?: Partial<Record<AgentId, Record<string, string>>>;
    allProfileEnvsByAgent?: Partial<Record<AgentId, Array<Record<string, string>>>>;
    dismissedAccountIds?: string[];
  }
): Promise<AgentDetection[]> {
  const now = Date.now();
  const dismissedAccountSet = new Set(opts?.dismissedAccountIds ?? []);
  const cacheKey = buildDiscoveryCacheKey(adapters, opts);
  const cachedEntry = discoveryCache.get(cacheKey);
  if (!opts?.forceRefresh && cachedEntry && now < cachedEntry.expiresAt) {
    return cachedEntry.agents;
  }

  const forceInFlightKey = `${cacheKey}|force`;
  const inFlightKey = opts?.forceRefresh ? forceInFlightKey : cacheKey;
  const existingInFlight = opts?.forceRefresh
    ? discoveryInFlight.get(forceInFlightKey)
    : (discoveryInFlight.get(cacheKey) ?? discoveryInFlight.get(forceInFlightKey));
  if (existingInFlight) {
    return existingInFlight;
  }

  const runPromise = (async (): Promise<AgentDetection[]> => {
    if (opts?.forceRefresh) {
      clearResolvedBinaryCache();
    }

    const defaultCapabilities = {
      supportsEffort: false,
      supportsMode: false,
      supportsResume: false,
      supportsFork: false,
      supportsApproval: false,
      supportsAcpFallback: false,
      supportedTransports: ['native' as const]
    };

    const results = await Promise.all(
      adapters.map(async (adapter): Promise<AgentDetection> => {
        const capabilities = adapter.capabilities ?? defaultCapabilities;
        const lifecycle = getAgentLifecycleMeta(adapter.id);
        const cachedVer = getCachedVersionCheck(adapter.id);
        const lifecycleFields = {
          canInstall: lifecycle.canInstall,
          installCommand: lifecycle.installCommand ?? adapter.installCommandHint ?? null,
          supportsMirrorInstall: lifecycle.supportsMirrorInstall,
          supportsOAuthLogin: lifecycle.supportsOAuthLogin,
          supportsDeviceAuth: lifecycle.supportsDeviceAuth,
          supportsApiKeyInAccounts: lifecycle.supportsApiKeyInAccounts,
          oauthProviders: lifecycle.oauthProviders,
          consoleKeyUrl: lifecycle.consoleKeyUrl,
          latestVersion: cachedVer?.latestVersion ?? null,
          updateAvailable: false,
          updateCheckedAt: cachedVer?.checkedAt ?? null,
          isCustomAcp: Boolean(adapter.isCustomAcp),
          acpProtocolMode:
            adapter.acpProtocolMode ??
            (adapter.mode === 'builtin'
              ? ('builtin' as const)
              : adapter.isCustomAcp
                ? ('custom_acp' as const)
                : adapter.transport === 'acp'
                  ? ('native_acp' as const)
                  : ('hybrid_bridge' as const)),
          acpCommandArgs: adapter.acpCommandArgs ?? [],
          description: adapter.description ?? null
        };
        if (adapter.mode === 'builtin') {
          return {
            id: adapter.id,
            label: adapter.label,
            available: true,
            commandPath: 'builtin',
            mode: 'builtin',
            transport: adapter.transport,
            tier: adapter.tier,
            capabilities,
            version: 'builtin',
            authStatus: 'ready',
            statusDetail: '离线演练沙盒',
            configFilePath: null,
            accounts: [],
            activeAccountLabel: null,
            hasQuotaData: false,
            liveQuotaPercent: null,
            quotaWindowPrimary: null,
            quotaWindowSecondary: null,
            quotaResetCards: null,
            balanceInfo: null,
            models: adapter.models ?? [],
            defaultModel: adapter.defaultModel ?? null,
            ...lifecycleFields
          };
        }

        const found =
          adapter.id === 'workbuddy'
            ? resolveWorkBuddyCliPath()
            : adapter.commandName
              ? resolveCommand(adapter.commandName)
              : null;
        const allowAgyProbe = Boolean(opts?.allowAntigravityCliProbe);
        const activeEnv = opts?.activeEnvByAgent?.[adapter.id] ?? {};
        const agySlotKey = activeEnv.PHASOR_AGY_SLOT_DIR?.trim() ?? '';
        const cachedAgyVersion =
          adapter.id === 'antigravity'
            ? ((agyProbeCache && agyProbeCache.slotKey === agySlotKey
                ? agyProbeCache.result.version
                : null) ??
              (!agySlotKey
                ? (latestDiscoveryAgents?.find((a) => a.id === 'antigravity')?.version ?? null)
                : null))
            : null;
        const version =
          found && adapter.id === 'workbuddy'
            ? resolveWorkBuddyVersion()
            : found && adapter.commandName
              ? adapter.id === 'antigravity' && !allowAgyProbe && cachedAgyVersion
                ? cachedAgyVersion
                : await probeCliVersion(adapter.commandName)
              : null;
        const base: AgentDetection = {
          id: adapter.id,
          label: adapter.label,
          available: Boolean(found),
          commandPath: found,
          mode: 'cli',
          transport: adapter.transport,
          tier: adapter.tier,
          capabilities,
          version,
          authStatus: found ? 'ready' : 'not_installed',
          statusDetail: found ? null : '未检测到 CLI',
          configFilePath: getConfigFilePath(adapter.id),
          accounts: [],
          activeAccountLabel: null,
          hasQuotaData: false,
          liveQuotaPercent: null,
          quotaWindowPrimary: null,
          quotaWindowSecondary: null,
          quotaResetCards: null,
          balanceInfo: null,
          models: adapter.models ?? [],
          defaultModel: adapter.defaultModel ?? null,
          ...lifecycleFields,
          updateAvailable: Boolean(
            found && isNewerSemver(version, cachedVer?.latestVersion ?? null)
          )
        };

        if (!found) return base;

        switch (adapter.id) {
          case 'codex':
            return probeCodex(base, activeEnv);
          case 'opencode':
            return probeOpenCode(base, activeEnv, dismissedAccountSet);
          case 'pi':
            return probePi(
              base,
              activeEnv,
              opts?.allProfileEnvsByAgent?.pi ?? [],
              Boolean(opts?.forceRefresh),
              dismissedAccountSet
            );
          case 'dsh':
            return probeDsh(base, activeEnv, Boolean(opts?.forceRefresh));
          case 'claude':
            return probeClaude(base, activeEnv);
          case 'antigravity':
            return probeAntigravity(
              base,
              activeEnv,
              allowAgyProbe,
              Boolean(opts?.forceRefresh && allowAgyProbe)
            );
          case 'gemini':
            return probeGemini(base, activeEnv);
          case 'codebuddy':
            return probeCodeBuddy(base, activeEnv);
          case 'workbuddy':
            return probeWorkBuddy(base, activeEnv);
          case 'omp':
            return probeOmp(
              base,
              activeEnv,
              opts?.allProfileEnvsByAgent?.omp ?? [],
              Boolean(opts?.forceRefresh)
            );
          case 'grok':
            return probeGrok(base, activeEnv);
          default:
            return base;
        }
      })
    );

    if (discoveryCache.size >= MAX_DISCOVERY_CACHE_ENTRIES && !discoveryCache.has(cacheKey)) {
      const oldestKey = discoveryCache.keys().next().value;
      if (oldestKey !== undefined) {
        discoveryCache.delete(oldestKey);
      }
    }
    discoveryCache.set(cacheKey, { agents: results, expiresAt: Date.now() + CACHE_TTL_MS });
    latestDiscoveryAgents = results;

    if (cacheFilePath) {
      const tmp = `${cacheFilePath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}.tmp`;
      try {
        fs.mkdirSync(path.dirname(cacheFilePath), { recursive: true });
        fs.writeFileSync(
          tmp,
          JSON.stringify({ updatedAt: new Date().toISOString(), agents: results }, null, 2),
          'utf8'
        );
        try {
          fs.renameSync(tmp, cacheFilePath);
        } catch (err) {
          const code = (err as NodeJS.ErrnoException | null)?.code;
          if (code === 'EPERM' || code === 'ENOENT' || code === 'EACCES') {
            try {
              if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
            } catch {
              // Ignore temp file cleanup error
            }
          } else {
            throw err;
          }
        }
      } catch {
        try {
          if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
        } catch {
          // Ignore cache write errors
        }
      }
    }
    return results;
  })().finally(() => {
    if (discoveryInFlight.get(inFlightKey) === runPromise) {
      discoveryInFlight.delete(inFlightKey);
    }
  });

  discoveryInFlight.set(inFlightKey, runPromise);
  return runPromise;
}

export async function redeemOfficialQuotaResetCard(
  agentId: AgentId,
  envOverrides: Record<string, string> = {}
): Promise<QuotaResetRedeemResult> {
  const manageUrl = OFFICIAL_QUOTA_MANAGE_URLS[agentId] ?? null;

  if (agentId === 'codex') {
    const idempotencyKey = crypto.randomUUID();
    return new Promise<QuotaResetRedeemResult>((resolve) => {
      const target = resolveSpawnTarget('codex', ['-c', 'mcp_servers={}', 'app-server']);
      const child = spawn(target.command, target.args, {
        env: buildSubprocessEnv(envOverrides),
        shell: target.shell,
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe']
      });
      child.stdin.on('error', () => {});
      let buf = '';
      let stderrBuf = '';
      let settled = false;

      const finish = (result: QuotaResetRedeemResult) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          killChildProcessTree(child);
        } catch {
          // Ignore kill error
        }
        if (result.ok) {
          discoveryCache.clear();
          latestDiscoveryAgents = null;
        }
        resolve(result);
      };

      const timer = setTimeout(() => {
        finish({
          ok: false,
          agentId,
          message: 'Codex app-server timed out while redeeming reset card.',
          remainingCount: null,
          requiresWebConsole: false,
          manageUrl
        });
      }, 12_000);

      child.on('error', (err) => {
        finish({
          ok: false,
          agentId,
          message: err.message || 'Failed to launch Codex CLI.',
          remainingCount: null,
          requiresWebConsole: false,
          manageUrl
        });
      });

      child.stderr.on('data', (chunk: Buffer) => {
        stderrBuf += chunk.toString('utf8');
      });

      child.stdout.on('data', (chunk: Buffer) => {
        buf += chunk.toString('utf8');
        const lines = buf.split(/\r?\n/);
        buf = lines.pop() ?? '';
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const msg = JSON.parse(line) as {
              id?: number;
              result?: Record<string, unknown>;
              error?: { code?: number; message?: string; data?: unknown };
            };
            if (msg.id === 1) {
              child.stdin.write(
                `${JSON.stringify({ jsonrpc: '2.0', method: 'initialized', params: {} })}\n`
              );
              child.stdin.write(
                `${JSON.stringify({
                  jsonrpc: '2.0',
                  id: 2,
                  method: 'account/rateLimitResetCredit/consume',
                  params: { idempotencyKey }
                })}\n`
              );
            } else if (msg.id === 2) {
              if (msg.error) {
                finish({
                  ok: false,
                  agentId,
                  message: msg.error.message || 'Codex rejected the reset card request.',
                  remainingCount: null,
                  requiresWebConsole: false,
                  manageUrl
                });
                return;
              }
              const parsedCards =
                msg.result && 'rateLimitResetCredits' in msg.result
                  ? parseCodexResetCredits(msg.result.rateLimitResetCredits)
                  : null;
              const remaining =
                parsedCards !== null
                  ? parsedCards.availableCount
                  : typeof msg.result?.remainingCount === 'number'
                    ? msg.result.remainingCount
                    : null;
              finish({
                ok: true,
                agentId,
                message: 'Codex official quota reset card redeemed.',
                remainingCount: remaining,
                requiresWebConsole: false,
                manageUrl
              });
            }
          } catch {
            // Ignore malformed JSON line
          }
        }
      });

      child.on('close', () => {
        if (!settled) {
          finish({
            ok: false,
            agentId,
            message: stderrBuf.trim() || 'Codex app-server closed before responding.',
            remainingCount: null,
            requiresWebConsole: false,
            manageUrl
          });
        }
      });

      child.stdin.write(
        `${JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: { clientInfo: { name: 'phasor', version: '5.1.0' } }
        })}\n`
      );
    });
  }

  if (agentId === 'claude') {
    const res = await runQuickCommand('claude', ['-p', '/limit-reset'], 15_000, envOverrides);
    const out = `${res.stdout}\n${res.stderr}`.trim();
    const looksFailed =
      res.code !== 0 ||
      /no\s+(available|remaining)?\s*limit\s*reset|not\s+eligible|unknown\s+command|cannot\s+reset|error|failed|unable\s+to/i.test(
        out
      );
    if (!looksFailed) {
      discoveryCache.clear();
      latestDiscoveryAgents = null;
    }
    return {
      ok: !looksFailed,
      agentId,
      message:
        out.slice(0, 280) ||
        (looksFailed
          ? 'Claude CLI could not redeem a limit reset card.'
          : 'Claude limit reset command completed.'),
      remainingCount: null,
      requiresWebConsole: looksFailed && /unknown\s+command/i.test(out),
      manageUrl
    };
  }

  return {
    ok: false,
    agentId,
    message: 'This agent does not expose a direct quota reset card API.',
    remainingCount: null,
    requiresWebConsole: true,
    manageUrl
  };
}
