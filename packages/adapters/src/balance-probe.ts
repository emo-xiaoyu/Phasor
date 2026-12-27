import crypto from 'node:crypto';
import {
  type AccountBalanceInfo,
  getTokenPlanTiersForPreset,
  type QuotaWindow,
  type QuotaWindowUnit
} from '@phasor/protocol';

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
  if (hint.includes('moonshot') || url.includes('api.moonshot.cn')) {
    return 'moonshot-cn';
  }
  if (hint === 'minimax-cn' || url.includes('minimaxi.com')) {
    return 'minimax-cn';
  }
  if (hint === 'minimax' || hint === 'minimax-global' || url.includes('minimax.io')) {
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
        source: 'live_api',
        tierLabel: '按量计费',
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
        quotaWindowMonthly: null,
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
    source: 'live_api',
    tierLabel: '按量计费',
    currency,
    totalBalance,
    grantedBalance,
    toppedUpBalance,
    usedAmount: null,
    isAvailable,
    planName: 'DeepSeek 按量计费',
    summaryText: totalBalance !== null ? `余 ${formatMoney(totalBalance, currency)}` : null,
    quotaWindowPrimary: null,
    quotaWindowSecondary: null,
    quotaWindowMonthly: null,
    checkedAt,
    error: null
  };
}

function formatCompactCount(val: number): string {
  if (!Number.isFinite(val)) return '0';
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (val >= 10_000) return `${(val / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(Math.round(val));
}

function parseZaiQuotaPayload(
  payload: Record<string, unknown>,
  defaultPlanName: string,
  checkedAt: string,
  detectedTierHint?: string | null
): AccountBalanceInfo | null {
  const root = (
    payload.data && typeof payload.data === 'object'
      ? (payload.data as Record<string, unknown>)
      : payload
  ) as Record<string, unknown>;
  const limitsRaw = Array.isArray(root.limits)
    ? (root.limits as Array<Record<string, unknown>>)
    : Array.isArray(payload.limits)
      ? (payload.limits as Array<Record<string, unknown>>)
      : [];

  if (limitsRaw.length === 0) return null;

  let primary: { win: QuotaWindow; isTokens: boolean } | null = null;
  let secondary: { win: QuotaWindow; isTokens: boolean } | null = null;
  let monthly: { win: QuotaWindow; isTokens: boolean } | null = null;
  const unslotted: Array<{ win: QuotaWindow; isTokens: boolean }> = [];

  for (const item of limitsRaw) {
    const type = String(item.type ?? '').toUpperCase();
    const isTokens = type === 'TOKENS_LIMIT';
    const unit = toNumber(item.unit);
    const num = toNumber(item.number) ?? 1;
    const rawPct = toNumber(item.percentage);
    const usage = toNumber(item.usage);
    const currentValue = toNumber(item.currentValue ?? item.current_value ?? item.used);
    const remaining = toNumber(item.remaining);

    let usedPercent: number | null = null;
    if (rawPct !== null) {
      // Z.ai / BigModel returns percentage on a 0..100 integer scale (e.g. 1 = 1%, 8 = 8%, 100 = 100%).
      // Only treat strictly (0 < rawPct < 1) as a 0..1 fraction so 1% is never multiplied into 100%.
      usedPercent = rawPct > 0 && rawPct < 1 ? clampPercent(rawPct * 100) : clampPercent(rawPct);
    } else if (usage !== null && usage > 0) {
      if (currentValue !== null) {
        usedPercent = clampPercent((currentValue / usage) * 100);
      } else if (remaining !== null) {
        usedPercent = clampPercent(((usage - remaining) / usage) * 100);
      }
    }
    if (usedPercent === null) continue;

    const resetMs = toNumber(
      item.nextResetTime ?? item.next_reset_time ?? item.resetTime ?? item.resetsAt
    );
    const resetsAt =
      resetMs !== null && resetMs > 0
        ? Math.floor(resetMs > 1e12 ? resetMs / 1000 : resetMs)
        : null;

    let windowMins = 300;
    let label = '5h 窗口';
    if (unit === 3) {
      windowMins = Math.max(60, num * 60);
      label = `${num}h 窗口`;
    } else if (unit === 5) {
      windowMins = Math.max(1440, num * 1440);
      label = num >= 28 ? '月度额度' : num === 7 ? '本周额度' : `${num}天额度`;
    } else if (unit === 6 || type === 'TIME_LIMIT') {
      windowMins = 43200;
      label = '周期额度';
    }

    const computedUsed =
      currentValue !== null
        ? currentValue
        : usage !== null && remaining !== null
          ? Math.max(0, usage - remaining)
          : null;
    const computedRemaining =
      remaining !== null
        ? remaining
        : usage !== null && computedUsed !== null
          ? Math.max(0, usage - computedUsed)
          : null;
    const winUnit: QuotaWindowUnit = usage !== null ? 'credits' : 'percent';

    const win: QuotaWindow = {
      usedPercent,
      windowMins,
      resetsAt,
      label,
      usedValue: computedUsed,
      remainingValue: computedRemaining,
      limitValue: usage,
      unit: winUnit
    };
    const candidate = { win, isTokens };

    if (windowMins <= 1440) {
      if (!primary) {
        primary = candidate;
      } else if (isTokens && !primary.isTokens) {
        unslotted.push(primary);
        primary = candidate;
      } else {
        unslotted.push(candidate);
      }
    } else if (windowMins < 28 * 1440) {
      if (!secondary) {
        secondary = candidate;
      } else if (isTokens && !secondary.isTokens) {
        unslotted.push(secondary);
        secondary = candidate;
      } else {
        unslotted.push(candidate);
      }
    } else {
      if (!monthly) {
        monthly = candidate;
      } else if (isTokens && !monthly.isTokens) {
        unslotted.push(monthly);
        monthly = candidate;
      } else {
        unslotted.push(candidate);
      }
    }
  }

  for (const extra of unslotted) {
    if (!secondary) secondary = extra;
    else if (!monthly) monthly = extra;
    else if (!primary) primary = extra;
  }

  let primaryWin = primary?.win ?? null;
  let secondaryWin = secondary?.win ?? null;
  let monthlyWin = monthly?.win ?? null;

  if (!primaryWin && secondaryWin) {
    primaryWin = secondaryWin;
    secondaryWin = null;
  } else if (!primaryWin && monthlyWin) {
    primaryWin = monthlyWin;
    monthlyWin = null;
  }
  if (!primaryWin) return null;

  const rawTierRaw =
    (typeof root.level === 'string' && root.level.trim() ? root.level.trim() : null) ??
    (typeof detectedTierHint === 'string' && detectedTierHint.trim()
      ? detectedTierHint.trim()
      : null);
  const rawTier = rawTierRaw ? rawTierRaw.charAt(0).toUpperCase() + rawTierRaw.slice(1) : null;
  const tierLabel = rawTier
    ? /(档|tier|plan)/i.test(rawTier)
      ? rawTier
      : `${rawTier} 档位`
    : null;
  const planRaw = rawTier
    ? `${defaultPlanName} (${rawTier})`
    : typeof root.planName === 'string' && root.planName.trim()
      ? root.planName.trim()
      : defaultPlanName;

  const pRemain = Math.max(0, 100 - primaryWin.usedPercent);
  const pUsed = primaryWin.usedPercent;
  const sRemain = secondaryWin ? Math.max(0, 100 - secondaryWin.usedPercent) : null;
  const pShortLabel = primaryWin.windowMins <= 1440 ? '5h' : (primaryWin.label ?? '周期');
  const summaryText =
    primaryWin.limitValue &&
    primaryWin.usedValue !== null &&
    primaryWin.usedValue !== undefined &&
    primaryWin.remainingValue !== null &&
    primaryWin.remainingValue !== undefined
      ? `${pShortLabel} 已用 ${formatCompactCount(primaryWin.usedValue)}/${formatCompactCount(primaryWin.limitValue)} 积分 · 剩 ${formatCompactCount(primaryWin.remainingValue)}`
      : sRemain !== null
        ? `${pShortLabel} 已用 ${pUsed}% · 剩 ${pRemain}% · 周期剩 ${sRemain}%`
        : `${pShortLabel} 已用 ${pUsed}% · 剩 ${pRemain}%`;

  return {
    kind: 'token_plan',
    source: 'live_api',
    tierLabel,
    currency: null,
    totalBalance: null,
    grantedBalance: null,
    toppedUpBalance: null,
    usedAmount: null,
    isAvailable: pRemain > 0,
    planName: planRaw,
    summaryText,
    quotaWindowPrimary: primaryWin,
    quotaWindowSecondary: secondaryWin,
    quotaWindowMonthly: monthlyWin,
    checkedAt,
    error: null
  };
}

async function fetchZaiTierName(
  fetchImpl: typeof fetch,
  origin: string,
  apiKey: string,
  timeoutMs: number
): Promise<string | null> {
  const res = await fetchJson(
    fetchImpl,
    `${origin}/api/biz/subscription/list`,
    { Authorization: `Bearer ${apiKey}` },
    Math.min(timeoutMs, 2500)
  );
  if (!res.ok || !res.data) return null;
  const list = Array.isArray(res.data.data)
    ? (res.data.data as Array<Record<string, unknown>>)
    : Array.isArray(res.data.rows)
      ? (res.data.rows as Array<Record<string, unknown>>)
      : [];
  const active = list.find((s) => /active|valid|normal/i.test(String(s.status ?? ''))) ?? list[0];
  if (!active) return null;
  const raw = String(
    active.productName ?? active.planName ?? active.level ?? active.name ?? ''
  ).trim();
  if (!raw) return null;
  const match = raw.match(/\b(Lite|Pro|Max|Ultra|Enterprise|Team)\b/i);
  return match ? match[1].charAt(0).toUpperCase() + match[1].slice(1).toLowerCase() : raw;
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
      const root = (
        res.data.data && typeof res.data.data === 'object'
          ? (res.data.data as Record<string, unknown>)
          : res.data
      ) as Record<string, unknown>;
      const tierHint =
        typeof root.level === 'string' && root.level.trim()
          ? root.level.trim()
          : await fetchZaiTierName(fetchImpl, host.origin, apiKey, timeoutMs);
      const parsed = parseZaiQuotaPayload(res.data, host.label, checkedAt, tierHint);
      if (parsed) return parsed;
    }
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
      source: 'live_api',
      tierLabel: null,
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
      quotaWindowMonthly: null,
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
    const res = await fetchJson(fetchImpl, url, { Authorization: `Bearer ${apiKey}` }, timeoutMs);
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
    const usedCount = Math.max(0, total - remainingCount);
    const remainPercent = clampPercent((remainingCount / total) * 100);
    const usedPercent = clampPercent(100 - remainPercent);
    const resetsAt =
      remainsTimeMs !== null && remainsTimeMs > 0
        ? Math.floor((Date.now() + remainsTimeMs) / 1000)
        : null;
    const inferredTier =
      total <= 50
        ? 'Starter 档位'
        : total <= 150
          ? 'Plus 档位'
          : total <= 500
            ? 'Max 档位'
            : 'Ultra 档位';
    return {
      kind: 'token_plan',
      source: 'live_api',
      tierLabel: inferredTier,
      currency: null,
      totalBalance: null,
      grantedBalance: null,
      toppedUpBalance: null,
      usedAmount: null,
      isAvailable: remainingCount > 0,
      planName: preferChina ? 'MiniMax Coding Plan (国内)' : 'MiniMax Coding Plan',
      summaryText: `5h 已用 ${usedCount}/${total} · 剩 ${remainingCount} (${remainPercent}%)`,
      quotaWindowPrimary: {
        usedPercent,
        windowMins: 300,
        resetsAt,
        label: '5h 窗口',
        usedValue: usedCount,
        remainingValue: remainingCount,
        limitValue: total,
        unit: 'prompts'
      },
      quotaWindowSecondary: null,
      quotaWindowMonthly: null,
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
  const data = (
    res.data.data && typeof res.data.data === 'object'
      ? (res.data.data as Record<string, unknown>)
      : res.data
  ) as Record<string, unknown>;
  const available = toNumber(data.available_balance);
  const cash = toNumber(data.cash_balance);
  const voucher = toNumber(data.voucher_balance);
  if (available === null) return null;
  const currency = preferGlobal ? 'USD' : 'CNY';
  return {
    kind: 'credit',
    source: 'live_api',
    tierLabel: '按量计费',
    currency,
    totalBalance: available,
    grantedBalance: voucher,
    toppedUpBalance: cash,
    usedAmount: null,
    isAvailable: available > 0,
    planName: 'Moonshot AI',
    summaryText: `余 ${formatMoney(available, currency)}`,
    quotaWindowPrimary: null,
    quotaWindowSecondary: null,
    quotaWindowMonthly: null,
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
  const data = (
    res.data.data && typeof res.data.data === 'object'
      ? (res.data.data as Record<string, unknown>)
      : res.data
  ) as Record<string, unknown>;
  const totalCredits = toNumber(data.total_credits);
  const totalUsage = toNumber(data.total_usage) ?? 0;
  if (totalCredits === null) return null;
  const remaining = Math.max(0, totalCredits - totalUsage);
  return {
    kind: 'credit',
    source: 'live_api',
    tierLabel: 'Credits',
    currency: 'USD',
    totalBalance: remaining,
    grantedBalance: null,
    toppedUpBalance: totalCredits,
    usedAmount: totalUsage,
    isAvailable: remaining > 0,
    planName: 'OpenRouter Credits',
    summaryText: `已用 ${formatMoney(totalUsage, 'USD')} · 余 ${formatMoney(remaining, 'USD')}`,
    quotaWindowPrimary: null,
    quotaWindowSecondary: null,
    quotaWindowMonthly: null,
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
  const data = (
    res.data.data && typeof res.data.data === 'object'
      ? (res.data.data as Record<string, unknown>)
      : res.data
  ) as Record<string, unknown>;
  const totalBalance = toNumber(data.totalBalance ?? data.balance);
  const chargeBalance = toNumber(data.chargeBalance);
  const giftBalance = toNumber(data.balance);
  if (totalBalance === null) return null;
  return {
    kind: 'credit',
    source: 'live_api',
    tierLabel: '按量计费',
    currency: 'CNY',
    totalBalance,
    grantedBalance: giftBalance,
    toppedUpBalance: chargeBalance,
    usedAmount: null,
    isAvailable: totalBalance > 0,
    planName: 'SiliconFlow',
    summaryText: `余 ${formatMoney(totalBalance, 'CNY')}`,
    quotaWindowPrimary: null,
    quotaWindowSecondary: null,
    quotaWindowMonthly: null,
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
  const nowMs = Date.now();
  const formatYmd = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const startDate = formatYmd(nowMs - 90 * 24 * 60 * 60 * 1000);
  const endDate = formatYmd(nowMs + 24 * 60 * 60 * 1000);
  const checkedAt = new Date(nowMs).toISOString();
  const [sub, usage] = await Promise.all([
    fetchJson(
      fetchImpl,
      `${origin}/v1/dashboard/billing/subscription`,
      { Authorization: `Bearer ${apiKey}` },
      timeoutMs
    ),
    fetchJson(
      fetchImpl,
      `${origin}/v1/dashboard/billing/usage?start_date=${startDate}&end_date=${endDate}`,
      { Authorization: `Bearer ${apiKey}` },
      timeoutMs
    )
  ]);
  if (!sub.ok || !sub.data || !usage.ok || !usage.data) return null;
  const hardLimit = toNumber(sub.data.hard_limit_usd ?? sub.data.system_hard_limit_usd);
  if (hardLimit === null) return null;
  const totalUsageCents = toNumber(usage.data.total_usage);
  if (totalUsageCents === null) return null;
  const usedUsd = totalUsageCents / 100;
  const remaining = Math.max(0, hardLimit - usedUsd);
  return {
    kind: 'credit',
    source: 'live_api',
    tierLabel: 'API 额度',
    currency: 'USD',
    totalBalance: remaining,
    grantedBalance: null,
    toppedUpBalance: hardLimit,
    usedAmount: usedUsd,
    isAvailable: remaining > 0,
    planName: 'API 额度',
    summaryText: `已用 ${formatMoney(usedUsd, 'USD')} · 余 ${formatMoney(remaining, 'USD')}`,
    quotaWindowPrimary: null,
    quotaWindowSecondary: null,
    quotaWindowMonthly: null,
    checkedAt,
    error: null
  };
}

export interface LocalTokenPlanUsageInput {
  presetId: string;
  planName: string;
  tierId?: string | null;
  unit?: 'requests' | 'prompts' | 'tokens';
  limit5h?: number | null;
  limitWeekly?: number | null;
  limitMonthly?: number | null;
  used5h: number;
  usedWeekly: number;
  usedMonthly: number;
}

export function buildLocalTokenPlanBalance(
  input: LocalTokenPlanUsageInput
): AccountBalanceInfo | null {
  const tiers = getTokenPlanTiersForPreset(input.presetId);
  const selectedTier = input.tierId
    ? tiers.find((t) => t.id === input.tierId)
    : tiers.find((t) => t.id !== 'custom' && t.id !== 'payg');

  const unit = input.unit ?? selectedTier?.unit ?? 'requests';
  const limit5h = input.limit5h ?? selectedTier?.limit5h ?? null;
  const limitWeekly = input.limitWeekly ?? selectedTier?.limitWeekly ?? null;
  const limitMonthly = input.limitMonthly ?? selectedTier?.limitMonthly ?? null;

  if (!limit5h && !limitWeekly && !limitMonthly) return null;

  const makeWindow = (
    used: number,
    limit: number | null,
    windowMins: number,
    label: string
  ): QuotaWindow | null => {
    if (!limit || limit <= 0) return null;
    const clampedUsed = Math.max(0, Math.round(used));
    const remaining = Math.max(0, limit - clampedUsed);
    const usedPercent = clampPercent((clampedUsed / limit) * 100);
    return {
      usedPercent,
      windowMins,
      resetsAt: null,
      label,
      usedValue: clampedUsed,
      remainingValue: remaining,
      limitValue: limit,
      unit
    };
  };

  const primary = makeWindow(input.used5h, limit5h, 300, '5h 窗口');
  const secondary = makeWindow(input.usedWeekly, limitWeekly, 10080, '本周额度');
  const monthly = makeWindow(input.usedMonthly, limitMonthly, 43200, '本月额度');
  const head = primary ?? secondary ?? monthly;
  if (!head) return null;

  const tierLabel = selectedTier?.labelZh ?? (input.tierId ? `${input.tierId} 档位` : null);
  const unitSuffix = unit === 'tokens' ? 'tok' : '次';
  const summaryText = `${head.label ?? '5h'} 已用 ${formatCompactCount(head.usedValue ?? 0)}/${formatCompactCount(head.limitValue ?? 0)} ${unitSuffix} · 剩 ${formatCompactCount(head.remainingValue ?? 0)}`;

  return {
    kind: 'token_plan',
    source: 'local_estimate',
    tierLabel,
    currency: null,
    totalBalance: null,
    grantedBalance: null,
    toppedUpBalance: null,
    usedAmount: null,
    isAvailable: (head.remainingValue ?? 1) > 0,
    planName: input.planName,
    summaryText,
    quotaWindowPrimary: primary,
    quotaWindowSecondary: secondary,
    quotaWindowMonthly: monthly,
    checkedAt: new Date().toISOString(),
    error: null
  };
}

export function enrichBalanceWithConfiguredTier(
  live: AccountBalanceInfo,
  opts: {
    presetId: string;
    tierId?: string | null;
    unit?: 'requests' | 'prompts' | 'tokens';
    limit5h?: number | null;
    limitWeekly?: number | null;
    limitMonthly?: number | null;
  }
): AccountBalanceInfo {
  const tiers = getTokenPlanTiersForPreset(opts.presetId);
  const selectedTier = opts.tierId ? tiers.find((t) => t.id === opts.tierId) : undefined;
  const tierLabel = live.tierLabel ?? selectedTier?.labelZh ?? null;
  const unit = opts.unit ?? selectedTier?.unit ?? 'prompts';

  const applyLimitToWindow = (
    win: QuotaWindow | null | undefined,
    limit: number | null | undefined
  ): QuotaWindow | null => {
    if (!win) return null;
    if (win.limitValue && win.limitValue > 0) return win;
    if (!limit || limit <= 0) return win;
    const usedValue = Math.round((limit * win.usedPercent) / 100);
    const remainingValue = Math.max(0, limit - usedValue);
    return {
      ...win,
      usedValue,
      remainingValue,
      limitValue: limit,
      unit
    };
  };

  const limit5h = opts.limit5h ?? selectedTier?.limit5h ?? null;
  const limitWeekly = opts.limitWeekly ?? selectedTier?.limitWeekly ?? null;
  const limitMonthly = opts.limitMonthly ?? selectedTier?.limitMonthly ?? null;

  const primary = applyLimitToWindow(live.quotaWindowPrimary, limit5h);
  const secondary = applyLimitToWindow(live.quotaWindowSecondary, limitWeekly);
  const monthly = applyLimitToWindow(live.quotaWindowMonthly, limitMonthly);

  let summaryText = live.summaryText;
  if (
    live.kind === 'token_plan' &&
    primary &&
    primary.limitValue &&
    primary.usedValue !== null &&
    primary.usedValue !== undefined &&
    primary.remainingValue !== null &&
    primary.remainingValue !== undefined
  ) {
    const unitSuffix =
      primary.unit === 'tokens' ? 'tok' : primary.unit === 'credits' ? '积分' : '次';
    summaryText = `5h 已用 ${formatCompactCount(primary.usedValue)}/${formatCompactCount(primary.limitValue)} ${unitSuffix} · 剩 ${formatCompactCount(primary.remainingValue)}`;
  }

  return {
    ...live,
    tierLabel,
    quotaWindowPrimary: primary,
    quotaWindowSecondary: secondary,
    quotaWindowMonthly: monthly,
    summaryText
  };
}

export async function probeApiBalance(
  input: BalanceProbeInput
): Promise<AccountBalanceInfo | null> {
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
