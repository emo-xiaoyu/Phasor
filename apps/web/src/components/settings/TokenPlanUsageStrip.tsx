import type { AccountBalanceInfo, QuotaWindow } from '@phasor/protocol';
import { Clock, Layers, Sparkles, Wallet } from 'lucide-react';

function formatMoney(amount: number, currency: string | null | undefined): string {
  const c = (currency ?? '').trim().toUpperCase();
  const sym =
    c === 'CNY' || c === 'RMB' ? '¥' : c === 'USD' ? '$' : c === 'EUR' ? '€' : c ? `${c} ` : '';
  return `${sym}${amount.toFixed(2)}`;
}

function formatCompact(val: number): string {
  if (!Number.isFinite(val)) return '0';
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (val >= 10_000) return `${(val / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(Math.round(val));
}

function formatUnitSuffix(unit: QuotaWindow['unit'], isZh: boolean): string {
  if (unit === 'tokens') return 'tok';
  if (unit === 'prompts' || unit === 'requests') return isZh ? '次' : 'req';
  if (unit === 'credits') return isZh ? '积分' : 'cr';
  return '';
}

function formatReset(
  resetsAt: number | null | undefined,
  windowMins: number,
  isZh: boolean
): string {
  if (!resetsAt) {
    if (windowMins >= 40000) return isZh ? '近 30 天滚动统计' : 'Rolling 30d window';
    if (windowMins >= 10000) return isZh ? '近 7 天滚动统计' : 'Rolling 7d window';
    if (windowMins >= 60) {
      const hrs = Math.round(windowMins / 60);
      return isZh ? `近 ${hrs} 小时滚动统计` : `Rolling ${hrs}h window`;
    }
    return isZh ? '按周期自动重置' : 'Auto resets by window';
  }
  const ms = resetsAt < 1e12 ? resetsAt * 1000 : resetsAt;
  const diffMs = ms - Date.now();
  if (diffMs <= 0) return isZh ? '即将重置' : 'Resetting soon';
  const totalMins = Math.floor(diffMs / 60_000);
  const days = Math.floor(totalMins / 1440);
  const hours = Math.floor((totalMins % 1440) / 60);
  const mins = totalMins % 60;
  if (days > 0) {
    return isZh ? `${days} 天 ${hours} 小时后重置` : `Resets in ${days}d ${hours}h`;
  }
  return isZh ? `${hours} 小时 ${mins} 分钟后重置` : `Resets in ${hours}h ${mins}m`;
}

export function TokenPlanUsageStrip({
  balance,
  isZh,
  compact = false
}: {
  balance: AccountBalanceInfo;
  isZh: boolean;
  compact?: boolean;
}) {
  if (balance.error) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50/70 px-3 py-2 text-[11px] text-rose-700">
        {isZh ? `实时额度查询失败（${balance.error}）` : `Quota check failed (${balance.error})`}
      </div>
    );
  }

  const windows: Array<{ key: string; title: string; win: QuotaWindow }> = [];
  if (balance.quotaWindowPrimary) {
    windows.push({
      key: 'primary',
      title: balance.quotaWindowPrimary.label || '5h 窗口',
      win: balance.quotaWindowPrimary
    });
  }
  if (balance.quotaWindowSecondary) {
    windows.push({
      key: 'secondary',
      title: balance.quotaWindowSecondary.label || (isZh ? '本周额度' : 'Weekly'),
      win: balance.quotaWindowSecondary
    });
  }
  if (balance.quotaWindowMonthly) {
    windows.push({
      key: 'monthly',
      title: balance.quotaWindowMonthly.label || (isZh ? '本月额度' : 'Monthly'),
      win: balance.quotaWindowMonthly
    });
  }

  const sourceBadge =
    balance.source === 'live_api'
      ? {
          label: isZh ? '官方实时' : 'Live API',
          cls: 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
        }
      : {
          label: isZh ? '本机统计' : 'Local Tracked',
          cls: 'bg-sky-50 text-sky-700 border-sky-200/80'
        };

  return (
    <div
      className={`space-y-2 rounded-xl border border-slate-200/80 bg-white/90 ${
        compact ? 'px-3 py-2.5' : 'px-3.5 py-3'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {balance.tierLabel && (
            <span className="inline-flex items-center gap-1 rounded-md border border-indigo-200/80 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
              <Layers className="h-2.5 w-2.5" />
              {balance.tierLabel}
            </span>
          )}
          <span
            className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${sourceBadge.cls}`}
          >
            <Sparkles className="h-2.5 w-2.5" />
            {sourceBadge.label}
          </span>
        </div>

        {/* Credit Balance Summary (Pay-as-you-go / Credits) */}
        {balance.totalBalance !== null && balance.totalBalance !== undefined && (
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1 font-mono font-bold text-emerald-700">
              <Wallet className="h-3 w-3" />
              {isZh ? '余量 ' : 'Rem '}
              {formatMoney(balance.totalBalance, balance.currency)}
            </span>
            {balance.usedAmount !== null && balance.usedAmount !== undefined && (
              <span className="font-mono text-[10px] text-slate-500">
                {isZh ? '已用 ' : 'Used '}
                {formatMoney(balance.usedAmount, balance.currency)}
              </span>
            )}
            {balance.toppedUpBalance !== null && balance.toppedUpBalance !== undefined && (
              <span className="font-mono text-[10px] text-slate-400">
                {isZh ? '充值 ' : 'Topped '}
                {formatMoney(balance.toppedUpBalance, balance.currency)}
              </span>
            )}
            {balance.grantedBalance !== null && balance.grantedBalance !== undefined && (
              <span className="font-mono text-[10px] text-slate-400">
                {isZh ? '赠送 ' : 'Grant '}
                {formatMoney(balance.grantedBalance, balance.currency)}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Multi-Window Used & Remaining Bars */}
      {windows.length > 0 && (
        <div
          className={`grid grid-cols-1 gap-2.5 ${
            windows.length >= 3 ? 'sm:grid-cols-3' : windows.length === 2 ? 'sm:grid-cols-2' : ''
          }`}
        >
          {windows.map(({ key, title, win }) => {
            const usedPct = Math.min(100, Math.max(0, Math.round(win.usedPercent)));
            const remainPct = Math.max(0, 100 - usedPct);
            const hasExact =
              win.limitValue !== null &&
              win.limitValue !== undefined &&
              win.limitValue > 0 &&
              win.usedValue !== null &&
              win.usedValue !== undefined;
            const remainVal =
              win.remainingValue !== null && win.remainingValue !== undefined
                ? win.remainingValue
                : hasExact
                  ? Math.max(0, win.limitValue! - win.usedValue!)
                  : null;
            const unitStr = formatUnitSuffix(win.unit, isZh);
            const barCls =
              usedPct >= 85 ? 'bg-rose-500' : usedPct >= 60 ? 'bg-amber-500' : 'bg-sky-600';

            return (
              <div
                key={key}
                className="rounded-lg border border-slate-100 bg-slate-50/70 px-2.5 py-2"
              >
                <div className="flex items-center justify-between gap-1.5 text-[10.5px]">
                  <span className="font-semibold text-slate-700">{title}</span>
                  <span className="font-mono font-semibold text-slate-700">
                    {isZh
                      ? `用 ${usedPct}% · 余 ${remainPct}%`
                      : `${usedPct}% used · ${remainPct}% left`}
                  </span>
                </div>

                {/* Progress Bar (shows used ratio visually) */}
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${barCls}`}
                    style={{ width: `${usedPct}%` }}
                  />
                </div>

                {/* Exact Used / Remaining / Total Counts */}
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 text-[10px]">
                  {hasExact ? (
                    <span className="font-mono text-slate-600">
                      {isZh ? '已用 ' : 'Used '}
                      <strong className="text-slate-900">{formatCompact(win.usedValue!)}</strong>
                      {' / '}
                      {formatCompact(win.limitValue!)}
                      {unitStr ? ` ${unitStr}` : ''}
                      {remainVal !== null && (
                        <span className="ml-1.5 font-semibold text-emerald-700">
                          {isZh
                            ? `余 ${formatCompact(remainVal)}`
                            : `${formatCompact(remainVal)} left`}
                        </span>
                      )}
                    </span>
                  ) : (
                    <span className="text-slate-400">
                      {isZh ? `剩余 ${remainPct}% 可用` : `${remainPct}% available`}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-0.5 text-[9.5px] text-slate-400">
                    <Clock className="h-2.5 w-2.5" />
                    {formatReset(win.resetsAt, win.windowMins, isZh)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
