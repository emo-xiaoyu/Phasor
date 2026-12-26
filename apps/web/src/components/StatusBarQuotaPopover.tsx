import {
  type AgentDetection,
  type QuotaProfile,
  type QuotaWindow,
  resolveProviderEndpointForAgent,
  type UnifiedProvider
} from '@phasor/protocol';
import { Check, Clock, Cloud, ExternalLink, Loader2, RefreshCw, RotateCcw, SlidersHorizontal, UserCheck, Wallet, X } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { api, openExternalBrowserUrl } from '../api';
import { useI18n } from '../i18n';
import { popoverUpVariants } from '../lib/motion';
import { useShallow } from 'zustand/react/shallow';
import { usePhasorStore } from '../store';
import { AgentBrandIcon } from './AgentBrandIcon';

function formatWindowTitle(windowMins: number, fallback: string, isZh: boolean): string {
  if (!Number.isFinite(windowMins) || windowMins <= 0) return fallback;
  if (windowMins >= 1440 && windowMins % 1440 === 0) {
    const days = windowMins / 1440;
    return isZh ? `${days} 天周期窗口` : `${days}d Window`;
  }
  if (windowMins >= 60 && windowMins % 60 === 0) {
    const hours = windowMins / 60;
    return isZh ? `${hours} 小时周期窗口` : `${hours}h Window`;
  }
  return isZh ? `${windowMins} 分钟窗口` : `${windowMins}m Window`;
}

function formatResetTimestamp(resetsAt: number | null, locale: string): string | null {
  if (resetsAt === null || !Number.isFinite(resetsAt) || resetsAt <= 0) return null;
  const ms = resetsAt < 1e12 ? resetsAt * 1000 : resetsAt;
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return null;
  const diffMs = ms - Date.now();
  const timeStr = date.toLocaleString(locale === 'zh' ? 'zh-CN' : 'en-US', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
  if (diffMs <= 0) return timeStr;
  const totalMins = Math.ceil(diffMs / 60_000);
  const days = Math.floor(totalMins / 1440);
  const hours = Math.floor((totalMins % 1440) / 60);
  const mins = totalMins % 60;
  const rel =
    days > 0
      ? locale === 'zh'
        ? `${days}天${hours}小时后`
        : `in ${days}d ${hours}h`
      : hours > 0
        ? locale === 'zh'
          ? `${hours}小时${mins}分后`
          : `in ${hours}h ${mins}m`
        : locale === 'zh'
          ? `${mins}分钟后`
          : `in ${mins}m`;
  return `${timeStr} (${rel})`;
}

export function StatusBarQuotaPopover({
  agent,
  profiles,
  onClose
}: {
  agent: AgentDetection;
  profiles: QuotaProfile[];
  onClose: () => void;
}) {
  const { settings, tasks, selectedTaskId, providerBalances, refreshAgents, bootstrap, openSettings } =
    usePhasorStore(
      useShallow((s) => ({
        settings: s.settings,
        tasks: s.tasks,
        selectedTaskId: s.selectedTaskId,
        providerBalances: s.providerBalances,
        refreshAgents: s.refreshAgents,
        bootstrap: s.bootstrap,
        openSettings: s.openSettings
      }))
    );
  const { t, locale } = useI18n();
  const isZh = locale === 'zh';
  const qText = t.app.quotaPopover;
  const popoverRef = useRef<HTMLDivElement>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [redeemingReset, setRedeemingReset] = useState(false);
  const [resetFeedback, setResetFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  useEffect(() => {
    setConfirmingReset(false);
    setResetFeedback(null);
  }, [agent.id]);

  useEffect(() => {
    let active = true;
    setRefreshing(true);
    void refreshAgents().finally(() => {
      if (active) setRefreshing(false);
    });
    return () => {
      active = false;
    };
  }, [agent.id, refreshAgents]);

  const currentTask = tasks.find((item) => item.id === selectedTaskId);
  const currentTaskMatchesAgent = currentTask?.activeAgentId === agent.id;
  const distributedProviders = (settings.providers ?? []).filter(
    (p) =>
      p.enabled &&
      (p.hasApiKey || Boolean(p.apiKey)) &&
      p.targetAgents.includes(agent.id) &&
      Boolean(resolveProviderEndpointForAgent(p, agent.id))
  );

  const handleSwitchProfile = async (profile: QuotaProfile) => {
    if (switchingId) return;
    setSwitchingId(profile.id);
    try {
      await api.setDefaultQuota(profile.id);
      if (currentTask && currentTaskMatchesAgent) {
        const modelIsNative =
          !currentTask.activeModel ||
          agent.models.some((m) => m.id === currentTask.activeModel);
        await api.updateTask(currentTask.id, {
          activeProfileId: profile.id,
          ...(modelIsNative ? {} : { activeModel: agent.defaultModel ?? null })
        });
      }
      await bootstrap();
    } finally {
      setSwitchingId(null);
    }
  };

  const handleSwitchProvider = async (provider: UnifiedProvider) => {
    if (switchingId || !currentTask) return;
    const key = `provider:${provider.id}`;
    setSwitchingId(key);
    try {
      const provModels = provider.models.map((m) => m.id);
      const keepModel = currentTask.activeModel && provModels.includes(currentTask.activeModel);
      await api.updateTask(currentTask.id, {
        activeAgentId: agent.id,
        activeProfileId: key,
        activeModel: keepModel
          ? currentTask.activeModel
          : provider.defaultModelId || provider.models[0]?.id || null
      });
    } finally {
      setSwitchingId(null);
    }
  };

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-quota-chip-trigger="true"]')) return;
      if (popoverRef.current && !popoverRef.current.contains(target)) {
        onClose();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  const warnThreshold = settings.quotaDisplay.warnThresholdPercent;
  const primaryProfile = profiles.find((p) => p.isDefault) ?? profiles[0];
  const overallUsed = Math.min(
    100,
    Math.max(0, Math.round(agent.liveQuotaPercent ?? primaryProfile?.quotaUsedPercent ?? 0))
  );
  const isExhausted = primaryProfile?.status === 'exhausted' || overallUsed >= 100;
  const isWarning = !isExhausted && overallUsed >= warnThreshold;

  const statusBadge = isExhausted
    ? { label: qText.statusExhausted, cls: 'bg-rose-50 text-rose-700 border-rose-200' }
    : isWarning
      ? { label: qText.statusWarning, cls: 'bg-amber-50 text-amber-800 border-amber-200' }
      : { label: qText.statusHealthy, cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };

  const windows: Array<{ key: string; title: string; data: QuotaWindow }> = [];
  if (agent.quotaWindowPrimary) {
    windows.push({
      key: 'primary',
      title:
        agent.quotaWindowPrimary.label?.trim() ||
        formatWindowTitle(agent.quotaWindowPrimary.windowMins, qText.primaryWindow, isZh),
      data: agent.quotaWindowPrimary
    });
  }
  if (agent.quotaWindowSecondary) {
    windows.push({
      key: 'secondary',
      title: formatWindowTitle(agent.quotaWindowSecondary.windowMins, qText.secondaryWindow, isZh),
      data: agent.quotaWindowSecondary
    });
  }

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await refreshAgents();
    } finally {
      setRefreshing(false);
    }
  };

  const handleRedeemResetCard = async () => {
    if (redeemingReset) return;
    setRedeemingReset(true);
    setConfirmingReset(false);
    setResetFeedback(null);
    try {
      const res = await api.redeemQuotaResetCard(agent.id);
      if (res.ok) {
        setResetFeedback({ ok: true, message: qText.resetCardSuccess });
        await refreshAgents();
      } else {
        setResetFeedback({ ok: false, message: res.message });
      }
    } catch (err) {
      setResetFeedback({
        ok: false,
        message: err instanceof Error ? err.message : String(err)
      });
    } finally {
      setRedeemingReset(false);
    }
  };

  return (
    <motion.div
      ref={popoverRef}
      variants={popoverUpVariants}
      initial="hidden"
      animate="visible"
      exit="exit"
      style={{ transformOrigin: 'bottom left' }}
      className="fixed bottom-10 left-3 z-50 w-[340px] max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-2xl border border-slate-200/95 bg-white/98 text-xs shadow-[0_18px_48px_-12px_rgba(15,23,42,0.22)] backdrop-blur-xl"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2 border-b border-slate-100 bg-slate-50/75 px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200/80 bg-white shadow-2xs">
            <AgentBrandIcon agentId={agent.id} size={18} />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[13px] font-bold text-slate-900">{agent.label}</span>
              <span
                className={`shrink-0 rounded-full border px-1.5 py-0.2 text-[9px] font-semibold ${statusBadge.cls}`}
              >
                {statusBadge.label}
              </span>
            </div>
            <div className="truncate text-[10px] text-slate-500">
              {agent.activeAccountLabel || primaryProfile?.name || agent.statusDetail || agent.id}
            </div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void handleRefresh()}
            title={qText.refreshTip}
            className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-200/70 hover:text-sky-600 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Quota Windows */}
      <div className="space-y-3 p-3.5">
        {windows.length > 0 &&
          agent.balanceInfo?.totalBalance !== null &&
          agent.balanceInfo?.totalBalance !== undefined && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/60 px-2.5 py-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-900">
                <Wallet className="h-3.5 w-3.5 text-emerald-600" />
                {agent.balanceInfo.planName || (isZh ? '积分余额' : 'Credit Balance')}
              </span>
              <span className="font-mono text-[12px] font-bold text-emerald-700">
                {agent.balanceInfo.totalBalance}
              </span>
            </div>
          )}
        {windows.length > 0 ? (
          windows.map(({ key, title, data }) => {
            const used = Math.min(100, Math.max(0, Math.round(data.usedPercent)));
            const remaining = Math.max(0, 100 - used);
            const resetText = formatResetTimestamp(data.resetsAt, locale);
            const barCls =
              used >= 100
                ? 'bg-rose-500'
                : used >= warnThreshold
                  ? 'bg-amber-500'
                  : 'bg-sky-500';
            return (
              <div
                key={key}
                className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-2.5"
              >
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-800">{title}</span>
                  <span className="font-mono text-[11px] font-semibold text-slate-700">
                    {qText.usedLabel} {used}% · {qText.remainingLabel} {remaining}%
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200/90">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${barCls}`}
                    style={{ width: `${used}%` }}
                  />
                </div>
                {resetText && (
                  <div className="mt-1.5 flex items-center gap-1 text-[10px] text-slate-500">
                    <Clock className="h-3 w-3 shrink-0 text-slate-400" />
                    <span className="truncate">
                      {qText.resetsAtPrefix}
                      {resetText}
                    </span>
                  </div>
                )}
              </div>
            );
          })
        ) : agent.balanceInfo?.summaryText ? (
          <div className="space-y-1.5 rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-900">
                <Wallet className="h-3.5 w-3.5 text-emerald-600" />
                {agent.balanceInfo.planName || (isZh ? '账户实时余额' : 'Live Balance')}
              </span>
              <span className="font-mono text-[11px] font-bold text-emerald-700">
                {agent.balanceInfo.summaryText}
              </span>
            </div>
            {agent.balanceInfo.source === 'local_estimate' && (
              <div className="flex items-center justify-between gap-2 text-[10px] text-emerald-800/80">
                <span className="min-w-0 flex-1">
                  {isZh
                    ? 'CLI 未公开剩余总额接口，已自动汇总本地实耗记录'
                    : 'CLI does not expose total remaining balance; showing local recorded usage'}
                </span>
                {agent.consoleKeyUrl && (
                  <button
                    type="button"
                    onClick={() => void api.openExternalUrl(agent.consoleKeyUrl!)}
                    className="inline-flex shrink-0 items-center gap-0.5 font-medium text-emerald-700 underline decoration-emerald-400 underline-offset-2 hover:text-emerald-900"
                  >
                    <span>{isZh ? '官网余额' : 'Console'}</span>
                    <ExternalLink className="h-2.5 w-2.5" />
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-2.5">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-800">{qText.overallQuota}</span>
              <span className="font-mono text-[11px] font-semibold text-slate-700">
                {qText.usedLabel} {overallUsed}% · {qText.remainingLabel} {Math.max(0, 100 - overallUsed)}%
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200/90">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  isExhausted ? 'bg-rose-500' : isWarning ? 'bg-amber-500' : 'bg-sky-500'
                }`}
                style={{ width: `${overallUsed}%` }}
              />
            </div>
            <div className="mt-1.5 text-[10px] text-slate-400">{qText.noWindowDetail}</div>
          </div>
        )}

        {/* Official Subscription Quota Reset Card */}
        {agent.quotaResetCards?.supported && (
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/75 px-3 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <RotateCcw className="h-3.5 w-3.5 shrink-0 text-sky-600" />
                <span className="truncate text-[11px] font-semibold text-slate-800">
                  {qText.resetCardTitle}
                </span>
                {agent.quotaResetCards.mode === 'direct_rpc' ? (
                  <span
                    className={`shrink-0 rounded-full px-1.5 py-0.2 text-[9.5px] font-semibold ${
                      agent.quotaResetCards.availableCount > 0
                        ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80'
                        : 'bg-slate-200/70 text-slate-500'
                    }`}
                  >
                    {agent.quotaResetCards.availableCount > 0
                      ? qText.resetCardAvailable.replace(
                          '{count}',
                          String(agent.quotaResetCards.availableCount)
                        )
                      : qText.resetCardNone}
                  </span>
                ) : (
                  <span className="shrink-0 rounded-full bg-sky-50 px-1.5 py-0.2 text-[9.5px] font-medium text-sky-700 ring-1 ring-sky-200/80">
                    {qText.resetCardCliReady}
                  </span>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1">
                {agent.quotaResetCards.manageUrl && (
                  <button
                    type="button"
                    onClick={() => void openExternalBrowserUrl(agent.quotaResetCards!.manageUrl!)}
                    title={qText.resetCardOpenConsole}
                    className="rounded-md p-1 text-slate-400 transition hover:bg-slate-200/70 hover:text-sky-600"
                  >
                    <ExternalLink className="h-3 w-3" />
                  </button>
                )}

                {confirmingReset ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={redeemingReset}
                      onClick={() => void handleRedeemResetCard()}
                      className="rounded-md bg-sky-600 px-2 py-0.5 text-[10px] font-semibold text-white transition hover:bg-sky-700 disabled:opacity-60"
                    >
                      {qText.resetCardConfirm}
                    </button>
                    <button
                      type="button"
                      disabled={redeemingReset}
                      onClick={() => setConfirmingReset(false)}
                      className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600 transition hover:bg-slate-100"
                    >
                      {qText.resetCardCancel}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={redeemingReset || !agent.quotaResetCards.canRedeemNow}
                    onClick={() => setConfirmingReset(true)}
                    className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-white px-2 py-0.5 text-[10.5px] font-semibold text-sky-700 transition hover:bg-sky-50 disabled:cursor-not-allowed disabled:border-slate-200 disabled:text-slate-400 disabled:hover:bg-white"
                  >
                    {redeemingReset && <Loader2 className="h-2.5 w-2.5 animate-spin" />}
                    <span>
                      {redeemingReset ? qText.resetCardRedeeming : qText.resetCardAction}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {agent.quotaResetCards.nextExpiresAt && (
              <div className="mt-1 flex items-center gap-1 text-[10px] text-slate-400">
                <Clock className="h-2.5 w-2.5 shrink-0" />
                <span>
                  {qText.resetCardExpiresPrefix}
                  {formatResetTimestamp(agent.quotaResetCards.nextExpiresAt, locale)}
                </span>
              </div>
            )}

            {resetFeedback && (
              <div
                className={`mt-1.5 rounded-lg border px-2 py-1 text-[10.5px] leading-snug ${
                  resetFeedback.ok
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border-rose-200 bg-rose-50 text-rose-700'
                }`}
              >
                {resetFeedback.message}
              </div>
            )}
          </div>
        )}

        {/* Local Account Profiles for this Agent (Click to Switch) */}
        {profiles.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
              <span>
                {qText.accountsSection} ({profiles.length})
              </span>
              {profiles.length > 1 && (
                <span className="font-normal tracking-normal normal-case text-slate-400">
                  {qText.switchHint}
                </span>
              )}
            </div>
            <div className="max-h-40 space-y-1 overflow-y-auto pr-0.5">
              {profiles.map((p) => {
                const pct = Math.min(100, Math.max(0, Math.round(p.quotaUsedPercent)));
                const isProviderActiveOnTask = Boolean(
                  currentTaskMatchesAgent && currentTask?.activeProfileId?.startsWith('provider:')
                );
                const isActive = currentTaskMatchesAgent
                  ? !isProviderActiveOnTask &&
                    (currentTask?.activeProfileId ? currentTask.activeProfileId === p.id : p.isDefault)
                  : p.isDefault;
                const isSwitching = switchingId === p.id;
                const dotCls =
                  p.status === 'exhausted'
                    ? 'bg-rose-500'
                    : p.status === 'warning' || pct >= warnThreshold
                      ? 'bg-amber-500'
                      : 'bg-emerald-500';
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={Boolean(switchingId)}
                    onClick={() => void handleSwitchProfile(p)}
                    className={`group flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left transition disabled:opacity-60 ${
                      isActive
                        ? 'border-sky-200 bg-sky-50/70 text-sky-950'
                        : 'border-slate-100 bg-white text-slate-700 hover:border-sky-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotCls}`} />
                      <UserCheck
                        className={`h-3 w-3 shrink-0 ${isActive ? 'text-sky-600' : 'text-slate-400'}`}
                      />
                      <span className="truncate font-medium">{p.accountEmail || p.name}</span>
                      {p.planLabel && (
                        <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.2 text-[9px] font-medium text-slate-600">
                          {p.planLabel}
                        </span>
                      )}
                      {isActive && (
                        <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-sky-100 px-1.5 py-0.2 text-[9px] font-semibold text-sky-700">
                          <Check className="h-2.5 w-2.5" />
                          {qText.defaultBadge}
                        </span>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {isSwitching ? (
                        <Loader2 className="h-3 w-3 animate-spin text-sky-600" />
                      ) : (
                        !isActive && (
                          <span className="rounded border border-sky-200 bg-sky-50 px-1.5 py-0.2 text-[9px] font-semibold text-sky-700 opacity-85 transition group-hover:opacity-100">
                            {qText.switchAction}
                          </span>
                        )
                      )}
                      <span className="max-w-[116px] truncate font-mono text-[10px] text-slate-500">
                        {p.balanceInfo?.currency === 'credits' && p.balanceInfo.totalBalance != null
                          ? `${p.balanceInfo.totalBalance} ${isZh ? '积分' : 'pts'}`
                          : p.balanceInfo?.currency === 'credits' && p.balanceInfo.usedAmount != null
                            ? `${p.balanceInfo.usedAmount} ${isZh ? '积分' : 'pts'}`
                            : (p.balanceInfo?.summaryText ?? `${pct}%`)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Distributed Providers for this Agent */}
        {distributedProviders.length > 0 && currentTask && (
          <div className="space-y-1.5">
            <div className="text-[10px] font-semibold tracking-wider text-sky-600/80 uppercase">
              {qText.providersSection} ({distributedProviders.length})
            </div>
            <div className="space-y-1">
              {distributedProviders.map((prov) => {
                const provProfileId = `provider:${prov.id}`;
                const isActive =
                  currentTaskMatchesAgent && currentTask.activeProfileId === provProfileId;
                const isSwitching = switchingId === provProfileId;
                return (
                  <button
                    key={prov.id}
                    type="button"
                    disabled={Boolean(switchingId)}
                    onClick={() => void handleSwitchProvider(prov)}
                    className={`group flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left transition disabled:opacity-60 ${
                      isActive
                        ? 'border-sky-300 bg-sky-50 text-sky-950'
                        : 'border-slate-100 bg-white text-slate-700 hover:border-sky-200 hover:bg-sky-50/40'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-1.5">
                      <Cloud className="h-3 w-3 shrink-0 text-sky-600" />
                      <span className="truncate font-medium">{prov.name}</span>
                      {isActive && (
                        <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-sky-100 px-1.5 py-0.2 text-[9px] font-semibold text-sky-700">
                          <Check className="h-2.5 w-2.5" />
                          {qText.defaultBadge}
                        </span>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {providerBalances[prov.id]?.tierLabel && (
                        <span className="rounded bg-indigo-50 px-1.5 py-0.2 text-[9px] font-semibold text-indigo-700">
                          {providerBalances[prov.id].tierLabel}
                        </span>
                      )}
                      {providerBalances[prov.id]?.summaryText && (
                        <span className="rounded bg-emerald-50 px-1.5 py-0.2 font-mono text-[9px] font-semibold text-emerald-700">
                          {providerBalances[prov.id].summaryText}
                        </span>
                      )}
                      {isSwitching ? (
                        <Loader2 className="h-3 w-3 animate-spin text-sky-600" />
                      ) : (
                        !isActive && (
                          <span className="rounded border border-sky-200 bg-sky-50 px-1.5 py-0.2 text-[9px] font-semibold text-sky-700 opacity-85 transition group-hover:opacity-100">
                            {qText.switchAction}
                          </span>
                        )
                      )}
                      <span className="font-mono text-[10px] text-slate-400">
                        {prov.models.length}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/60 px-3.5 py-2 text-[10px] text-slate-500">
        <span className="truncate">{agent.statusDetail ?? agent.version ?? agent.id}</span>
        <button
          type="button"
          onClick={() => {
            onClose();
            openSettings('accounts');
          }}
          className="inline-flex shrink-0 items-center gap-1 font-semibold text-sky-600 hover:text-sky-700 hover:underline"
        >
          <SlidersHorizontal className="h-3 w-3" />
          <span>{qText.manageAccounts}</span>
        </button>
      </div>
    </motion.div>
  );
}
