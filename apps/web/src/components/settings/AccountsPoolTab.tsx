import type { AccountBalanceInfo } from '@phasor/protocol';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Globe,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  Wallet
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../../api';
import { useI18n } from '../../i18n';
import { usePhasorStore } from '../../store';
import { AgentBrandIcon, ProviderBrandIcon } from '../AgentBrandIcon';
import { TokenPlanUsageStrip } from './TokenPlanUsageStrip';

function formatMoneyText(amount: number, currency: string | null | undefined): string {
  const c = (currency ?? '').trim().toUpperCase();
  const sym =
    c === 'CNY' || c === 'RMB' ? '¥' : c === 'USD' ? '$' : c === 'EUR' ? '€' : c ? `${c} ` : '';
  return `${sym}${amount.toFixed(2)}`;
}

function BalanceBadge({ balance, isZh }: { balance: AccountBalanceInfo; isZh: boolean }) {
  if (balance.error) {
    return (
      <span className="inline-flex items-center gap-1 rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-medium text-rose-700">
        {isZh ? `查询失败 (${balance.error})` : `Error (${balance.error})`}
      </span>
    );
  }
  if (balance.totalBalance !== null && balance.totalBalance !== undefined) {
    const low = balance.totalBalance <= 1;
    return (
      <span
        className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
          low ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-700'
        }`}
      >
        <Wallet className="h-2.5 w-2.5" />
        <span>
          {isZh ? '余额 ' : 'Bal '}
          {formatMoneyText(balance.totalBalance, balance.currency)}
        </span>
      </span>
    );
  }
  if (balance.summaryText) {
    return (
      <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700">
        {balance.summaryText}
      </span>
    );
  }
  return null;
}

function formatResetCountdown(resetsAt: number | null | undefined, isZh: boolean): string {
  if (!resetsAt) return isZh ? '按周期自动重置' : 'Auto resets by window';
  const ms = resetsAt < 1e12 ? resetsAt * 1000 : resetsAt;
  const diffMs = ms - Date.now();
  if (diffMs <= 0) return isZh ? '即将重置' : 'Resetting soon';
  const totalMins = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMins / (60 * 24));
  const hours = Math.floor((totalMins % (60 * 24)) / 60);
  const mins = totalMins % 60;
  if (days > 0) {
    return isZh ? `${days} 天 ${hours} 小时后重置` : `Resets in ${days}d ${hours}h`;
  }
  return isZh ? `${hours} 小时 ${mins} 分钟后重置` : `Resets in ${hours}h ${mins}m`;
}

export function AccountsPoolTab() {
  const {
    quotas,
    agents,
    settings,
    installJobs,
    providerBalances,
    saveSettings,
    refreshAgents,
    refreshProviderBalances,
    openSettings,
    openAuthModal,
    startAgentInstall,
    cancelAgentInstall,
    switchAgentAccount,
    deleteQuota
  } = usePhasorStore();
  const { t, locale } = useI18n();
  const isZh = locale === 'zh';

  const [refreshing, setRefreshing] = useState(false);
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const [resettingId, setResettingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    void refreshProviderBalances(false);
  }, [refreshProviderBalances]);

  const visibleAgents = agents.filter((a) => a.id !== 'simulator');

  return (
    <div className="space-y-5 text-xs">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">{isZh ? '账号' : 'Accounts'}</h3>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {isZh
              ? '按官方登录方式管理各 Agent 账号：支持浏览器 OAuth 登录、DeepSeek 按量密钥与 Pi 多厂商官方密钥，并实时查看余额与 Token Plan 额度。'
              : 'Manage official OAuth accounts, DeepSeek pay-as-you-go keys, and Pi vendor keys with live balance and Token Plan quota tracking.'}
          </p>
        </div>
        <button
          type="button"
          disabled={refreshing}
          onClick={async () => {
            setRefreshing(true);
            try {
              await refreshAgents();
            } finally {
              setRefreshing(false);
            }
          }}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          <span>{isZh ? '刷新账号与额度' : 'Refresh'}</span>
        </button>
      </div>

      {/* Global Auto-Switch Toggle Card */}
      <div className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
            <span>
              {isZh
                ? '额度用完时自动切换账号 / Agent 接力'
                : 'Auto-switch account / agent on quota exhaustion'}
            </span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                settings.accounts.autoSwitchOnExhausted
                  ? 'bg-sky-50 text-sky-700'
                  : 'bg-slate-100 text-slate-500'
              }`}
            >
              {settings.accounts.autoSwitchOnExhausted
                ? isZh
                  ? '已开启'
                  : 'Enabled'
                : isZh
                  ? '默认关闭 · 人工切换'
                  : 'Off by default · Manual'}
            </span>
          </div>
          <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
            {isZh
              ? '默认关闭：当某个 Agent 触发限流或额度耗尽时仅提示并暂停，由你手动切换账号或 Agent 接力，不会擅自切走当前账号。开启后才会在限流时自动切到备用账号或 Agent。'
              : 'Off by default: rate-limited runs pause with a notice so you can manually switch accounts or hand over. Enable only if you want automatic failover.'}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={settings.accounts.autoSwitchOnExhausted}
          onClick={() =>
            void saveSettings({
              accounts: {
                ...settings.accounts,
                autoSwitchPolicyVersion: 2,
                autoSwitchOnExhausted: !settings.accounts.autoSwitchOnExhausted
              }
            })
          }
          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition ${
            settings.accounts.autoSwitchOnExhausted ? 'bg-sky-600' : 'bg-slate-200'
          }`}
        >
          <span
            className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow transition ${
              settings.accounts.autoSwitchOnExhausted ? 'translate-x-5.5' : 'translate-x-1'
            }`}
          />
        </button>
      </div>

      {/* Per-Agent Account Groups */}
      <div className="space-y-4">
        {visibleAgents.map((agent) => {
          const agentProfiles = quotas.filter((q) => q.agentId === agent.id);
          const distributed = (settings.providers ?? []).filter(
            (p) =>
              p.enabled && (p.hasApiKey || Boolean(p.apiKey)) && p.targetAgents.includes(agent.id)
          );
          const primaryRemaining =
            agent.quotaWindowPrimary !== null && agent.quotaWindowPrimary !== undefined
              ? Math.max(0, Math.round(100 - agent.quotaWindowPrimary.usedPercent))
              : agent.liveQuotaPercent !== null
                ? Math.max(0, Math.round(100 - agent.liveQuotaPercent))
                : null;
          const weeklyRemaining =
            agent.quotaWindowSecondary !== null && agent.quotaWindowSecondary !== undefined
              ? Math.max(0, Math.round(100 - agent.quotaWindowSecondary.usedPercent))
              : null;

          const installJob = installJobs[agent.id];
          const isInstalling = installJob?.status === 'running';
          const hasSignedInAccount = agentProfiles.some((p) => p.authenticated);

          return (
            <div key={agent.id} className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
                <div className="flex items-center gap-2">
                  <AgentBrandIcon agentId={agent.id} size={16} />
                  <span className="text-xs font-bold text-slate-900">{agent.label}</span>
                  <span className="text-[11px] text-slate-400">
                    {agentProfiles.length} {isZh ? '个账号' : 'accounts'}
                  </span>
                  {agent.id === 'antigravity' && (
                    <span
                      title={
                        isZh
                          ? 'Antigravity CLI 与本机 Antigravity 应用共用单个系统 OAuth 凭据，切换 Google 账号会替换当前系统会话；其余 CLI（Claude / Codex / Gemini / OpenCode / Pi / CodeBuddy）均支持多账号隔离无缝切换。'
                          : 'Antigravity CLI shares a single OS-level OAuth credential with the Antigravity app; other CLIs support isolated multi-account switching.'
                      }
                      className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700"
                    >
                      {isZh ? '单系统凭据（切换覆盖）' : 'Single OS Session'}
                    </span>
                  )}
                  {!agent.available && (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500">
                      {isZh ? '未安装 CLI' : 'Not installed'}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {!agent.available &&
                    agent.canInstall &&
                    (isInstalling && installJob ? (
                      <button
                        type="button"
                        onClick={() => void cancelAgentInstall(installJob.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-medium text-sky-800"
                      >
                        <Loader2 className="h-3 w-3 animate-spin" />
                        <span>{t.settings.engines.cancelInstall}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void startAgentInstall(agent.id, true)}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800"
                      >
                        <Download className="h-3 w-3" />
                        <span>{t.settings.engines.oneClickInstall}</span>
                      </button>
                    ))}
                  {agent.available && agent.supportsOAuthLogin && (
                    <button
                      type="button"
                      onClick={() =>
                        openAuthModal({
                          agentId: agent.id,
                          createNewSlot: agent.id === 'antigravity' ? false : hasSignedInAccount,
                          initialMode: 'oauth'
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-700 hover:bg-sky-100"
                    >
                      <Globe className="h-3 w-3" />
                      <span>
                        {agent.id === 'antigravity' && hasSignedInAccount
                          ? isZh
                            ? '切换 / 登录其他 Google 账号'
                            : 'Switch Google Account'
                          : isZh
                            ? '浏览器登录新账号'
                            : 'Browser Sign-In'}
                      </span>
                    </button>
                  )}
                  {agent.supportsApiKeyInAccounts && (
                    <button
                      type="button"
                      onClick={() =>
                        openAuthModal({
                          agentId: agent.id,
                          createNewSlot: true,
                          initialMode: 'apikey'
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-sky-300 hover:text-sky-700"
                    >
                      <Plus className="h-3 w-3" />
                      <span>
                        {agent.id === 'pi' || agent.id === 'omp'
                          ? isZh
                            ? '添加官方厂商密钥'
                            : 'Add Vendor Key'
                          : isZh
                            ? `添加 ${agent.label} 密钥`
                            : `Add ${agent.label} Key`}
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {/* Inline Install Progress Card */}
              {installJob &&
                (installJob.status === 'running' || installJob.status === 'failed') && (
                  <div className="space-y-1.5 rounded-2xl border border-sky-200 bg-sky-50/50 px-3.5 py-2.5">
                    {installJob.status === 'running' ? (
                      <>
                        <div className="flex items-center gap-2 text-[11px] font-medium text-sky-900">
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-600" />
                          <span>
                            {isZh
                              ? `正在下载并安装 ${agent.label}，安装完成后将自动就绪...`
                              : `Downloading and installing ${agent.label}...`}
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-sky-100">
                          <div className="h-full w-2/3 animate-pulse rounded-full bg-gradient-to-r from-sky-400 via-sky-500 to-indigo-500" />
                        </div>
                      </>
                    ) : (
                      <div className="text-[11px] text-rose-800">
                        {t.settings.engines.installFailed}: {installJob.errorMessage ?? ''}
                      </div>
                    )}
                  </div>
                )}

              {/* Account Cards */}
              <div className="space-y-2">
                {distributed.map((prov) => {
                  const provBal = providerBalances[prov.id];
                  return (
                    <div
                      key={prov.id}
                      className="space-y-2.5 rounded-2xl border border-sky-200/90 bg-sky-50/40 px-4 py-3 shadow-2xs"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <ProviderBrandIcon
                              presetId={prov.presetId}
                              name={prov.name}
                              baseUrl={prov.baseUrl}
                              size={15}
                            />
                            <span className="truncate font-semibold text-slate-900">
                              {prov.name}
                            </span>
                            <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-800">
                              {isZh ? '服务商分发套餐' : 'Distributed Provider'}
                            </span>
                            {provBal?.tierLabel && (
                              <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-800">
                                {provBal.tierLabel}
                              </span>
                            )}
                            <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-500">
                              {prov.models.length} {isZh ? '个模型' : 'models'}
                            </span>
                          </div>
                          <div className="mt-0.5 truncate font-mono text-[10px] text-slate-400">
                            {prov.baseUrl}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => openSettings('providers')}
                          className="shrink-0 rounded-lg border border-sky-200 bg-white px-2.5 py-1 text-[10px] font-semibold text-sky-700 hover:bg-sky-50"
                        >
                          {isZh ? '管理套餐 / 档位' : 'Configure Tier'}
                        </button>
                      </div>

                      {provBal && <TokenPlanUsageStrip balance={provBal} isZh={isZh} compact />}
                    </div>
                  );
                })}
                {agentProfiles.length === 0 && distributed.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 bg-white/70 px-4 py-3 text-[11px] text-slate-400">
                    {isZh
                      ? '尚未配置账号，点击右上角添加或登录本机 CLI。'
                      : 'No accounts configured yet.'}
                  </div>
                ) : (
                  agentProfiles.map((q) => {
                    const isLoggedIn = Boolean(q.authenticated);
                    const cardBalance = q.balanceInfo ?? (q.isDefault ? agent.balanceInfo : null);
                    const card5hRemain =
                      q.window5hRemainingPercent ??
                      (cardBalance?.quotaWindowPrimary
                        ? Math.max(0, Math.round(100 - cardBalance.quotaWindowPrimary.usedPercent))
                        : q.isDefault
                          ? primaryRemaining
                          : null);
                    const card5hReset =
                      q.window5hResetsAt ??
                      cardBalance?.quotaWindowPrimary?.resetsAt ??
                      (q.isDefault ? agent.quotaWindowPrimary?.resetsAt : null);
                    const cardWeeklyRemain =
                      q.windowWeeklyRemainingPercent ??
                      (cardBalance?.quotaWindowSecondary
                        ? Math.max(
                            0,
                            Math.round(100 - cardBalance.quotaWindowSecondary.usedPercent)
                          )
                        : q.isDefault
                          ? weeklyRemaining
                          : null);
                    const cardWeeklyReset =
                      q.windowWeeklyResetsAt ??
                      cardBalance?.quotaWindowSecondary?.resetsAt ??
                      (q.isDefault ? agent.quotaWindowSecondary?.resetsAt : null);
                    const show5h = card5hRemain !== null && card5hRemain !== undefined;
                    const showWeekly = cardWeeklyRemain !== null && cardWeeklyRemain !== undefined;
                    const fallbackRemain = Math.max(0, 100 - q.quotaUsedPercent);

                    return (
                      <div
                        key={q.id}
                        className={`rounded-2xl border bg-white p-4 shadow-2xs transition ${
                          q.isDefault ? 'border-slate-300/90' : 'border-slate-200/80'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="truncate font-semibold text-slate-900">
                                {q.accountEmail || q.name}
                              </span>
                              {q.isDefault && (
                                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                                  {isZh ? '当前' : 'Active'}
                                </span>
                              )}
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                  isLoggedIn
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-amber-50 text-amber-700'
                                }`}
                              >
                                {isLoggedIn
                                  ? isZh
                                    ? '已登录'
                                    : 'Signed in'
                                  : isZh
                                    ? '未登录'
                                    : 'Signed out'}
                              </span>
                              {q.isolatedSlot && (
                                <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-medium text-sky-700">
                                  {t.settings.engines.isolatedSlotBadge}
                                </span>
                              )}
                              {q.authKind === 'api_key' && (
                                <span className="rounded bg-violet-50 px-1.5 py-0.5 text-[10px] font-medium text-violet-700">
                                  {t.settings.engines.apiKeyBadge}
                                </span>
                              )}
                              {q.planLabel && (
                                <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-medium text-sky-700">
                                  {q.planLabel}
                                </span>
                              )}
                              {cardBalance && <BalanceBadge balance={cardBalance} isZh={isZh} />}
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            {!isLoggedIn &&
                              (agent.supportsOAuthLogin || agent.supportsApiKeyInAccounts) && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    openAuthModal({
                                      agentId: agent.id,
                                      profileId: q.id,
                                      createNewSlot: false,
                                      initialMode:
                                        agent.available && agent.supportsOAuthLogin
                                          ? 'oauth'
                                          : 'apikey'
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-0.5 text-[10px] font-semibold text-white hover:bg-sky-700"
                                >
                                  {agent.available && agent.supportsOAuthLogin ? (
                                    <ExternalLink className="h-3 w-3" />
                                  ) : (
                                    <KeyRound className="h-3 w-3" />
                                  )}
                                  {agent.available && agent.supportsOAuthLogin
                                    ? isZh
                                      ? '去浏览器登录'
                                      : 'Sign in'
                                    : isZh
                                      ? '配置密钥'
                                      : 'Add Key'}
                                </button>
                              )}
                            {isLoggedIn &&
                              agent.available &&
                              agent.supportsOAuthLogin &&
                              q.authKind !== 'api_key' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    openAuthModal({
                                      agentId: agent.id,
                                      profileId: q.id,
                                      createNewSlot: false,
                                      initialMode: 'oauth'
                                    })
                                  }
                                  className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-50"
                                >
                                  {t.settings.engines.reloginAccountBtn}
                                </button>
                              )}
                            {!q.isDefault && (
                              <button
                                type="button"
                                disabled={switchingId === q.id}
                                onClick={async () => {
                                  setSwitchingId(q.id);
                                  try {
                                    await switchAgentAccount(q.id);
                                  } finally {
                                    setSwitchingId(null);
                                  }
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700 hover:bg-sky-100 disabled:opacity-50"
                              >
                                <CheckCircle2 className="h-3 w-3" />
                                {isZh ? '设为当前' : 'Activate'}
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={resettingId === q.id}
                              onClick={async () => {
                                setResettingId(q.id);
                                try {
                                  await api.updateQuota(q.id, {
                                    quotaUsedPercent: 0,
                                    status: 'healthy'
                                  });
                                  await refreshAgents();
                                } finally {
                                  setResettingId(null);
                                }
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                            >
                              {resettingId === q.id && (
                                <Loader2 className="h-2.5 w-2.5 animate-spin" />
                              )}
                              {isZh ? '重置' : 'Reset'}
                            </button>
                            {confirmDeleteId === q.id ? (
                              <div className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-1.5 py-0.5">
                                <button
                                  type="button"
                                  disabled={deletingId === q.id}
                                  onClick={async () => {
                                    setDeletingId(q.id);
                                    try {
                                      await deleteQuota(q.id);
                                    } finally {
                                      setDeletingId(null);
                                      setConfirmDeleteId(null);
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                                >
                                  {deletingId === q.id && (
                                    <Loader2 className="h-2.5 w-2.5 animate-spin" />
                                  )}
                                  <span>{isZh ? '确认删除' : 'Confirm'}</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={deletingId === q.id}
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="rounded px-1 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-white"
                                >
                                  {isZh ? '取消' : 'Cancel'}
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                title={
                                  isZh
                                    ? `删除账号「${q.accountEmail || q.name}」`
                                    : `Delete account ${q.accountEmail || q.name}`
                                }
                                onClick={() => setConfirmDeleteId(q.id)}
                                className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-500"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Dual-Window Quota Bars / Token Plan Strip */}
                        {cardBalance &&
                        (cardBalance.quotaWindowPrimary || cardBalance.quotaWindowSecondary) ? (
                          <div className="mt-3">
                            <TokenPlanUsageStrip balance={cardBalance} isZh={isZh} compact />
                          </div>
                        ) : show5h || showWeekly ? (
                          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                            {show5h && (
                              <div>
                                <div className="flex items-center gap-2 text-[11px]">
                                  <span className="w-8 font-mono text-slate-500">5h</span>
                                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                                    <div
                                      className={`h-full rounded-full ${
                                        card5hRemain <= 15
                                          ? 'bg-rose-500'
                                          : card5hRemain <= 40
                                            ? 'bg-amber-500'
                                            : 'bg-slate-800'
                                      }`}
                                      style={{ width: `${card5hRemain}%` }}
                                    />
                                  </div>
                                  <span className="shrink-0 font-mono text-[11px] font-semibold text-slate-700">
                                    {isZh
                                      ? `用 ${100 - card5hRemain}% · 剩 ${card5hRemain}%`
                                      : `${100 - card5hRemain}% used · ${card5hRemain}% left`}
                                  </span>
                                </div>
                                <div className="mt-1 text-[10px] text-slate-400">
                                  {formatResetCountdown(card5hReset, isZh)}
                                </div>
                              </div>
                            )}
                            {showWeekly && (
                              <div>
                                <div className="flex items-center gap-2 text-[11px]">
                                  <span className="w-8 text-slate-500">{isZh ? '本周' : 'Wk'}</span>
                                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                                    <div
                                      className={`h-full rounded-full ${
                                        cardWeeklyRemain <= 15
                                          ? 'bg-rose-500'
                                          : cardWeeklyRemain <= 40
                                            ? 'bg-amber-500'
                                            : 'bg-slate-800'
                                      }`}
                                      style={{ width: `${cardWeeklyRemain}%` }}
                                    />
                                  </div>
                                  <span className="shrink-0 font-mono text-[11px] font-semibold text-slate-700">
                                    {isZh
                                      ? `用 ${100 - cardWeeklyRemain}% · 剩 ${cardWeeklyRemain}%`
                                      : `${100 - cardWeeklyRemain}% used · ${cardWeeklyRemain}% left`}
                                  </span>
                                </div>
                                <div className="mt-1 text-[10px] text-slate-400">
                                  {formatResetCountdown(cardWeeklyReset, isZh)}
                                </div>
                              </div>
                            )}
                          </div>
                        ) : cardBalance &&
                          cardBalance.totalBalance !== null &&
                          cardBalance.totalBalance !== undefined ? (
                          <div className="mt-2.5 flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
                            <span className="font-semibold text-emerald-700">
                              {isZh ? '账户余额：' : 'Balance: '}
                              <span className="font-mono">
                                {formatMoneyText(cardBalance.totalBalance, cardBalance.currency)}
                              </span>
                            </span>
                            {cardBalance.toppedUpBalance !== null &&
                              cardBalance.toppedUpBalance !== undefined && (
                                <span className="text-[10px] text-slate-400">
                                  {isZh ? '充值 ' : 'Topped up '}
                                  {formatMoneyText(
                                    cardBalance.toppedUpBalance,
                                    cardBalance.currency
                                  )}
                                </span>
                              )}
                            {cardBalance.grantedBalance !== null &&
                              cardBalance.grantedBalance !== undefined && (
                                <span className="text-[10px] text-slate-400">
                                  {isZh ? '赠送 ' : 'Granted '}
                                  {formatMoneyText(
                                    cardBalance.grantedBalance,
                                    cardBalance.currency
                                  )}
                                </span>
                              )}
                          </div>
                        ) : (
                          <div className="mt-2.5 flex items-center gap-2 text-[11px] text-slate-400">
                            {q.quotaUsedPercent > 0 || q.status === 'exhausted' ? (
                              <>
                                <div className="h-1.5 w-32 overflow-hidden rounded-full bg-slate-100">
                                  <div
                                    className={`h-full rounded-full ${
                                      q.status === 'exhausted' ? 'bg-rose-500' : 'bg-sky-500'
                                    }`}
                                    style={{ width: `${fallbackRemain}%` }}
                                  />
                                </div>
                                <span className="font-mono text-[10px]">
                                  {isZh ? `剩 ${fallbackRemain}%` : `${fallbackRemain}% left`}
                                </span>
                              </>
                            ) : (
                              <span>{isZh ? '还没有额度数据' : 'No live quota telemetry yet'}</span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
