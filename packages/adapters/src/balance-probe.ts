import crypto from 'node:crypto';
import type { AccountBalanceInfo, QuotaWindow } from '@phasor/protocol';

export interface BalanceProbeInput {
  apiKey: string;
  baseUrl?: string | null;
  providerHint?: string | null;
  newApiQuotaCheck?: boolean;
  forceRefresh?: boolean;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

type DetectedBalanceKind =
  | 'deepseek'
  | 'zai'
  | 'zhipu'
  | 'moonshot-cn'
  | 'moonshot-ai'
  | 'minimax-cn'
  | 'minimax-io'
  | 'openrouter'
  | 'siliconflow'
  | 'newapi'
  | null;

const BALANCE_CACHE_TTL_MS = 60_000;
const balanceCache = new Map<string, { value: AccountBalanceInfo | null; expiresAt: number }>();

export function clearBalanceProbeCache(): void {
  balanceCache.clear();
}

export function detectBalanceProviderKind(
  baseUrl?: string | null,
  providerHint?: string | null,
  newApiQuotaCheck?: boolean
): DetectedBalanceKind {
  const hint = (providerHint ?? '').trim().toLowerCase();
  const url = (baseUrl ?? '').trim().toLowerCase();

  if (hint === 'dsh' || hint.includes('deepseek') || url.includes('api.deepseek.com')) {
    return 'deepseek';
  }
  if (
    hint.includes('zhipu') ||
    hint.includes('zai-coding-cn') ||
    hint.includes('bigmodel') ||
    url.includes('open.bigmodel.cn')
  ) {
    return 'zhipu';
  }
  if (hint === 'zai' || hint.includes('zai-glm') || url.includes('api.z.ai')) {
    return 'zai';
  }
  if (url.includes('api.moonshot.ai') || hint === 'moonshotai') {
    return 'moonshot-ai';
  }
  if (
    hint.includes('moonshot') ||
    url.includes('api.moonshot.cn')
  ) {
    return 'moonshot-cn';
  }
  if (
    hint === 'minimax-cn' ||
    url.includes('minimaxi.com')
  ) {
    return 'minimax-cn';
  }
  if (
    hint === 'minimax' ||
    hint === 'minimax-global' ||
    url.includes('minimax.io')
  ) {
    return 'minimax-io';
  }
  if (hint.includes('openrouter') || url.includes('openrouter.ai')) {
    return 'openrouter';
  }
  if (hint.includes('siliconflow') || url.includes('siliconflow.cn')) {
    return 'siliconflow';
  }
  if (newApiQuotaCheck && url) {
    return 'newapi';
  }
  return null;
}

function currencySymbol(currency: string | null | undefined): string {
  const c = (currency ?? '').trim().toUpperCase();
  if (c === 'CNY' || c === 'RMB') return '¥';
  if (c === 'USD') return '$';
  if (c === 'EUR') return '€';
  return c ? `${c} ` : '';
}

function formatMoney(amount: number, currency: string | null | undefined): string {
  const sym = currencySymbol(currency);
  const fixed = Number.isFinite(amount) ? amount.toFixed(2) : '0.00';
  return `${sym}${fixed}`;
}

function clampPercent(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(100, Math.round(val)));
}

function toNumber(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim()) {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

async function fetchJson(
  fetchImpl: typeof fetch,
  url: string,
  headers: Record<string, string>,
  timeoutMs: number
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> | null }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        ...headers
      },
      signal: controller.signal
    });
    let data: Record<string, unknown> | null = null;
    try {
      data = (await res.json()) as Record<string, unknown>;
    } catch {
      data = null;
    }
    return { ok: res.ok, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: null };
  } finally {
    clearTimeout(timer);
  }
}

async function probeDeepSeekBalance(
  fetchImpl: typeof fetch,
  apiKey: string,
  baseUrl: string | null | undefined,
  timeoutMs: number
): Promise<AccountBalanceInfo | null> {
  let origin = 'https://api.deepseek.com';
  if (baseUrl?.trim()) {
    try {
      origin = new URL(baseUrl).origin;
    } catch {
      // Keep default DeepSeek origin
    }
  }
  const checkedAt = new Date().toISOString();
  const res = await fetchJson(
    fetchImpl,
    `${origin}/user/balance`,
    { Authorization: `Bearer ${apiKey}` },
    timeoutMs
  );
  if (!res.ok || !res.data) {
    if (res.status === 401 || res.status === 403) {
      return {
        kind: 'credit',
        currency: null,
        totalBalance: null,
        grantedBalance: null,
        toppedUpBalance: null,
        usedAmount: null,
        isAvailable: false,
        planName: 'DeepSeek API',
        summaryText: null,
        quotaWindowPrimary: null,
        quotaWindowSecondary: null,
        checkedAt,
        error: `HTTP ${res.status}`
      };
    }
    return null;
  }

  const infos = Array.isArray(res.data.balance_infos)
    ? (res.data.balance_infos as Array<Record<string, unknown>>)
    : [];
  const preferred =
    infos.find((b) => String(b.currency ?? '').toUpperCase() === 'CNY') ??
    infos.find((b) => (toNumber(b.total_balance) ?? 0) > 0) ??
    infos[0];

  const currency = typeof preferred?.currency === 'string' ? preferred.currency : 'CNY';
  const totalBalance = toNumber(preferred?.total_balance);
  const grantedBalance = toNumber(preferred?.granted_balance);
  const toppedUpBalance = toNumber(preferred?.topped_up_balance);
  const isAvailable =
    typeof res.data.is_available === 'boolean' ? res.data.is_available : (totalBalance ?? 0) > 0;

  return {
    kind: 'credit',
    currency,
    totalBalance,
    grantedBalance,
    toppedUpBalance,
    usedAmount: null,
    isAvailable,
    planName: 'DeepSeek 按量计费',
    summaryText: totalBalance !== null ? formatMoney(totalBalance, currency) : null,
    quotaWindowPrimary: null,
    quotaWindowSecondary: null,
    checkedAt,
    error: null
  };
}

function parseZaiQuotaPayload(
  payload: Record<string, unknown>,
  defaultPlanName: string,
  checkedAt: string
): AccountBalanceInfo | null {
  const root = (payload.data && typeof payload.data === 'object'
    ? (payload.data as Record<string, unknown>)
    : payload) as Record<string, unknown>;
  const limitsRaw = Array.isArray(root.limits)
    ? (root.limits as Array<Record<string, unknown>>)
    : Array.isArray(payload.limits)
      ? (payload.limits as Array<Record<string, unknown>>)
      : [];

  if (limitsRaw.length === 0) return null;

  let primary: QuotaWindow | null = null;
  let secondary: QuotaWindow | null = null;

  for (const item of limitsRaw) {
    const type = String(item.type ?? '').toUpperCase();
    const unit = toNumber(item.unit);
    const num = toNumber(item.number) ?? 1;
    const rawPct = toNumber(item.percentage);
    const usage = toNumber(item.usage);
    const currentValue = toNumber(item.currentValue ?? item.current_value ?? item.used);
    const remaining = toNumber(item.remaining);

    let usedPercent: number | null = null;
    if (rawPct !== null) {
      usedPercent = rawPct > 0 && rawPct <= 1 ? clampPercent(rawPct * 100) : clampPercent(rawPct);
    } else if (usage !== null && usage > 0) {
      if (currentValue !== null) {
        usedPercent = clampPercent((currentValue / usage) * 100);
      } else if (remaining !== null) {
        usedPercent = clampPercent(((usage - remaining) / usage) * 100);
      }
    }
    if (usedPercent === null) continue;

    const resetMs = toNumber(item.nextResetTime ?? item.next_reset_time ?? item.resetTime ?? item.resetsAt);
    const resetsAt = resetMs !== null && resetMs > 0 ? Math.floor(resetMs > 1e12 ? resetMs / 1000 : resetMs) : null;

    // Z.ai / BigModel unit convention: unit 3 = hours (usually number=5 -> 5h window), unit 5 = days/monthly/weekly
    let windowMins = 300;
    if (unit === 3) {
      windowMins = Math.max(60, num * 60);
    } else if (unit === 5) {
      windowMins = Math.max(1440, num * 1440);
    } else if (unit === 6 || type === 'TIME_LIMIT') {
      windowMins = 10080;
    }

    const win: QuotaWindow = { usedPercent, windowMins, resetsAt };
    if (type === 'TOKENS_LIMIT' && !primary) {
      primary = win;
    } else if (!secondary) {
      secondary = win;
    } else if (!primary) {
      primary = win;
    }
  }

  if (!primary && secondary) {
    primary = secondary;
    secondary = null;
  }
  if (!primary) return null;

  const planRaw =
    typeof root.level === 'string' && root.level.trim()
      ? `${defaultPlanName} (${root.level.trim()})`
      : typeof root.planName === 'string' && root.planName.trim()
        ? root.planName.trim()
        : defaultPlanName;

  const pRemain = Math.max(0, 100 - primary.usedPercent);
  const sRemain = secondary ? Math.max(0, 100 - secondary.usedPercent) : null;
  const summaryText =
    sRemain !== null ? `5h 剩 ${pRemain}% · 周期剩 ${sRemain}%` : `5h 剩 ${pRemain}%`;

  return {
    kind: 'token_plan',
    currency: null,
    totalBalance: null,
    grantedBalance: null,
    toppedUpBalance: null,
    usedAmount: null,
    isAvailable: pRemain > 0,
    planName: planRaw,
    summaryText,
    quotaWindowPrimary: primary,
    quotaWindowSecondary: secondary,
    checkedAt,
    error: null
  };
}

async function probeZaiCodingPlan(
  fetchImpl: typeof fetch,
  apiKey: string,
  preferChina: boolean,
  timeoutMs: number
): Promise<AccountBalanceInfo | null> {
  const checkedAt = new Date().toISOString();
  const hosts = preferChina
    ? [
        { origin: 'https://open.bigmodel.cn', label: '智谱 GLM Coding Plan' },
        { origin: 'https://api.z.ai', label: 'Z.ai GLM Coding Plan' }
      ]
    : [
        { origin: 'https://api.z.ai', label: 'Z.ai GLM Coding Plan' },
        { origin: 'https://open.bigmodel.cn', label: '智谱 GLM Coding Plan' }
      ];

  let lastStatus = 0;
  for (const host of hosts) {
    const res = await fetchJson(
      fetchImpl,
      `${host.origin}/api/monitor/usage/quota/limit`,
      { Authorization: `Bearer ${apiKey}` },
      timeoutMs
    );
    lastStatus = res.status;
    if (res.ok && res.data) {
      const parsed = parseZaiQuotaPayload(res.data, host.label, checkedAt);
      if (parsed) return parsed;
    }
    // Retry without Bearer prefix in case the gateway expects raw key token
    if (res.status === 401 || res.status === 403) {
      const alt = await fetchJson(
        fetchImpl,
        `${host.origin}/api/monitor/usage/quota/limit`,
        { Authorization: apiKey },
        timeoutMs
      );
      if (alt.ok && alt.data) {
        const parsed = parseZaiQuotaPayload(alt.data, host.label, checkedAt);
        if (parsed) return parsed;
      }
    }
  }

  if (lastStatus === 401 || lastStatus === 403) {
    return {
      kind: 'token_plan',
      currency: null,
      totalBalance: null,
      grantedBalance: null,
      toppedUpBalance: null,
      usedAmount: null,
      isAvailable: false,
      planName: preferChina ? '智谱 GLM Coding Plan' : 'Z.ai GLM Coding Plan',
      summaryText: null,
      quotaWindowPrimary: null,
      quotaWindowSecondary: null,
      checkedAt,
      error: `HTTP ${lastStatus}`
    };
  }
  return null;
}

async function probeMiniMaxCodingPlan(
  fetchImpl: typeof fetch,
  apiKey: string,
  preferChina: boolean,
  timeoutMs: number
): Promise<AccountBalanceInfo | null> {
  const checkedAt = new Date().toISOString();
  const endpoints = preferChina
    ? [
        'https://www.minimaxi.com/v1/api/openplatform/coding_plan/remains',
        'https://api.minimax.io/v1/api/openplatform/coding_plan/remains'
      ]
    : [
        'https://api.minimax.io/v1/api/openplatform/coding_plan/remains',
        'https://www.minimaxi.com/v1/api/openplatform/coding_plan/remains'
      ];

  for (const url of endpoints) {
    const res = await fetchJson(
      fetchImpl,
      url,
      { Authorization: `Bearer ${apiKey}` },
      timeoutMs
    );
    if (!res.ok || !res.data) continue;
    const models = Array.isArray(res.data.model_remains)
      ? (res.data.model_remains as Array<Record<string, unknown>>)
      : [];
    const first = models[0];
    if (!first) continue;
    const total = toNumber(first.current_interval_total_count);
    const remainingCount = toNumber(first.current_interval_usage_count);
    const remainsTimeMs = toNumber(first.remains_time);
    if (total === null || total <= 0 || remainingCount === null) continue;
    // MiniMax API field `current_interval_usage_count` represents remaining prompts in the 5h window
    const remainPercent = clampPercent((remainingCount / total) * 100);
    const usedPercent = clampPercent(100 - remainPercent);
    const resetsAt =
      remainsTimeMs !== null && remainsTimeMs > 0
        ? Math.floor((Date.now() + remainsTimeMs) / 1000)
        : null;
    return {
      kind: 'token_plan',
      currency: null,
      totalBalance: null,
      grantedBalance: null,
      toppedUpBalance: null,
      usedAmount: null,
      isAvailable: remainingCount > 0,
      planName: preferChina ? 'MiniMax Coding Plan (国内)' : 'MiniMax Coding Plan',
      summaryText: `5h 剩 ${remainPercent}% (${remainingCount}/${total})`,
      quotaWindowPrimary: { usedPercent, windowMins: 300, resetsAt },
      quotaWindowSecondary: null,
      checkedAt,
      error: null
    };
  }
  return null;
}

async function probeMoonshotBalance(
  fetchImpl: typeof fetch,
  apiKey: string,
  preferGlobal: boolean,
  timeoutMs: number
): Promise<AccountBalanceInfo | null> {
  const checkedAt = new Date().toISOString();
  const origin = preferGlobal ? 'https://api.moonshot.ai' : 'https://api.moonshot.cn';
  const res = await fetchJson(
    fetchImpl,
    `${origin}/v1/users/me/balance`,
    { Authorization: `Bearer ${apiKey}` },
    timeoutMs
  );
  if (!res.ok || !res.data) return null;
  const data = (res.data.data && typeof res.data.data === 'object'
    ? (res.data.data as Record<string, unknown>)
    : res.data) as Record<string, unknown>;
  const available = toNumber(data.available_balance);
  const cash = toNumber(data.cash_balance);
  const voucher = toNumber(data.voucher_balance);
  if (available === null) return null;
  const currency = preferGlobal ? 'USD' : 'CNY';
  return {
    kind: 'credit',
    currency,
    totalBalance: available,
    grantedBalance: voucher,
    toppedUpBalance: cash,
    usedAmount: null,
    isAvailable: available > 0,
    planName: 'Moonshot AI',
    summaryText: formatMoney(available, currency),
    quotaWindowPrimary: null,
    quotaWindowSecondary: null,
    checkedAt,
    error: null
  };
}

async function probeOpenRouterCredits(
  fetchImpl: typeof fetch,
  apiKey: string,
  timeoutMs: number
): Promise<AccountBalanceInfo | null> {
  const checkedAt = new Date().toISOString();
  const res = await fetchJson(
    fetchImpl,
    'https://openrouter.ai/api/v1/credits',
    { Authorization: `Bearer ${apiKey}` },
    timeoutMs
  );
  if (!res.ok || !res.data) return null;
  const data = (res.data.data && typeof res.data.data === 'object'
    ? (res.data.data as Record<string, unknown>)
    : res.data) as Record<string, unknown>;
  const totalCredits = toNumber(data.total_credits);
  const totalUsage = toNumber(data.total_usage) ?? 0;
  if (totalCredits === null) return null;
  const remaining = Math.max(0, totalCredits - totalUsage);
  return {
    kind: 'credit',
    currency: 'USD',
    totalBalance: remaining,
    grantedBalance: null,
    toppedUpBalance: totalCredits,
    usedAmount: totalUsage,
    isAvailable: remaining > 0,
    planName: 'OpenRouter Credits',
    summaryText: formatMoney(remaining, 'USD'),
    quotaWindowPrimary: null,
    quotaWindowSecondary: null,
    checkedAt,
    error: null
  };
}

async function probeSiliconFlowBalance(
  fetchImpl: typeof fetch,
  apiKey: string,
  timeoutMs: number
): Promise<AccountBalanceInfo | null> {
  const checkedAt = new Date().toISOString();
  const res = await fetchJson(
    fetchImpl,
    'https://api.siliconflow.cn/v1/user/info',
    { Authorization: `Bearer ${apiKey}` },
    timeoutMs
  );
  if (!res.ok || !res.data) return null;
  const data = (res.data.data && typeof res.data.data === 'object'
    ? (res.data.data as Record<string, unknown>)
    : res.data) as Record<string, unknown>;
  const totalBalance = toNumber(data.totalBalance ?? data.balance);
  const chargeBalance = toNumber(data.chargeBalance);
  const giftBalance = toNumber(data.balance);
  if (totalBalance === null) return null;
  return {
    kind: 'credit',
    currency: 'CNY',
    totalBalance,
    grantedBalance: giftBalance,
    toppedUpBalance: chargeBalance,
    usedAmount: null,
    isAvailable: totalBalance > 0,
    planName: 'SiliconFlow',
    summaryText: formatMoney(totalBalance, 'CNY'),
    quotaWindowPrimary: null,
    quotaWindowSecondary: null,
    checkedAt,
    error: null
  };
}

async function probeNewApiQuota(
  fetchImpl: typeof fetch,
  apiKey: string,
  baseUrl: string,
  timeoutMs: number
): Promise<AccountBalanceInfo | null> {
  let origin = '';
  try {
    origin = new URL(baseUrl).origin;
  } catch {
    return null;
  }
  const checkedAt = new Date().toISOString();
  const [sub, usage] = await Promise.all([
    fetchJson(
      fetchImpl,
      `${origin}/v1/dashboard/billing/subscription`,
      { Authorization: `Bearer ${apiKey}` },
      timeoutMs
    ),
    fetchJson(
      fetchImpl,
      `${origin}/v1/dashboard/billing/usage`,
      { Authorization: `Bearer ${apiKey}` },
      timeoutMs
    )
  ]);
  if (!sub.ok || !sub.data) return null;
  const hardLimit = toNumber(sub.data.hard_limit_usd ?? sub.data.system_hard_limit_usd);
  if (hardLimit === null) return null;
  const totalUsageCents = toNumber(usage.data?.total_usage) ?? 0;
  const usedUsd = totalUsageCents / 100;
  const remaining = Math.max(0, hardLimit - usedUsd);
  return {
    kind: 'credit',
    currency: 'USD',
    totalBalance: remaining,
    grantedBalance: null,
    toppedUpBalance: hardLimit,
    usedAmount: usedUsd,
    isAvailable: remaining > 0,
    planName: 'API 额度',
    summaryText: formatMoney(remaining, 'USD'),
    quotaWindowPrimary: null,
    quotaWindowSecondary: null,
    checkedAt,
    error: null
  };
}

export async function probeApiBalance(input: BalanceProbeInput): Promise<AccountBalanceInfo | null> {
  const apiKey = input.apiKey?.trim();
  if (!apiKey) return null;

  const kind = detectBalanceProviderKind(input.baseUrl, input.providerHint, input.newApiQuotaCheck);
  if (!kind) return null;

  const keyHash = crypto
    .createHash('sha256')
    .update(`${kind}|${input.baseUrl ?? ''}|${apiKey}`)
    .digest('hex')
    .slice(0, 24);

  const now = Date.now();
  const cached = balanceCache.get(keyHash);
  if (!input.forceRefresh && cached && now < cached.expiresAt) {
    return cached.value;
  }

  const fetchImpl = input.fetchImpl ?? fetch;
  const timeoutMs = input.timeoutMs ?? 5000;

  let result: AccountBalanceInfo | null = null;
  switch (kind) {
    case 'deepseek':
      result = await probeDeepSeekBalance(fetchImpl, apiKey, input.baseUrl, timeoutMs);
      break;
    case 'zai':
      result = await probeZaiCodingPlan(fetchImpl, apiKey, false, timeoutMs);
      break;
    case 'zhipu':
      result = await probeZaiCodingPlan(fetchImpl, apiKey, true, timeoutMs);
      break;
    case 'minimax-cn':
      result = await probeMiniMaxCodingPlan(fetchImpl, apiKey, true, timeoutMs);
      break;
    case 'minimax-io':
      result = await probeMiniMaxCodingPlan(fetchImpl, apiKey, false, timeoutMs);
      break;
    case 'moonshot-cn':
      result = await probeMoonshotBalance(fetchImpl, apiKey, false, timeoutMs);
      break;
    case 'moonshot-ai':
      result = await probeMoonshotBalance(fetchImpl, apiKey, true, timeoutMs);
      break;
    case 'openrouter':
      result = await probeOpenRouterCredits(fetchImpl, apiKey, timeoutMs);
      break;
    case 'siliconflow':
      result = await probeSiliconFlowBalance(fetchImpl, apiKey, timeoutMs);
      break;
    case 'newapi':
      result = input.baseUrl
        ? await probeNewApiQuota(fetchImpl, apiKey, input.baseUrl, timeoutMs)
        : null;
      break;
  }

  balanceCache.set(keyHash, { value: result, expiresAt: now + BALANCE_CACHE_TTL_MS });
  return result;
}
