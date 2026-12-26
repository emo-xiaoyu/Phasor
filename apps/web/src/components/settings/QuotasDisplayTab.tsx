import type { AgentEngineConfig, AgentId } from '@phasor/protocol';
import { RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { useI18n } from '../../i18n';
import { usePhasorStore } from '../../store';
import { AgentBrandIcon } from '../AgentBrandIcon';

function formatResetCountdown(
  resetsAt: number | null | undefined,
  locale: 'zh' | 'en',
  todayLabel: string,
  weekdays: readonly string[]
): string {
  if (!resetsAt) return '';
  const nowMs = Date.now();
  const target = new Date(resetsAt * 1000);
  const nowDate = new Date(nowMs);
  const diffSec = Math.max(0, resetsAt - Math.floor(nowMs / 1000));
  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);

  const hh = String(target.getHours()).padStart(2, '0');
  const mm = String(target.getMinutes()).padStart(2, '0');
  const isToday =
    target.getFullYear() === nowDate.getFullYear() &&
    target.getMonth() === nowDate.getMonth() &&
    target.getDate() === nowDate.getDate();
  const dayLabel = isToday ? todayLabel : (weekdays[target.getDay()] ?? '');
  const clockPart = `${dayLabel} ${hh}:${mm}`.trim();

  if (locale === 'zh') {
    const rel =
      days > 0
        ? `${days} 天 ${hours} 小时后重置`
        : hours > 0
          ? `${hours} 小时 ${mins} 分后重置`
          : `${mins} 分钟后重置`;
    return `${rel}（${clockPart}）`;
  }
  const rel =
    days > 0
      ? `Resets in ${days}d ${hours}h`
      : hours > 0
        ? `Resets in ${hours}h ${mins}m`
        : `Resets in ${mins}m`;
  return `${rel} (${clockPart})`;
}

export function QuotasDisplayTab() {
  const { agents, quotas, settings, saveSettings, refreshAgents } = usePhasorStore();
  const { t, locale } = useI18n();
  const [refreshing, setRefreshing] = useState(false);

  const qd = settings.quotaDisplay;
  const percentMode = qd.percentMode;

  const formatPct = (used: number) =>
    percentMode === 'remaining'
      ? `${Math.max(0, 100 - used)}% ${t.settings.quotasTab.remainingOpt}`
      : `${used}% ${t.settings.quotasTab.usedOpt}`;

  const toggleStatusBarForAgent = async (
    agentId: AgentId,
    checked: boolean,
    defaultModel: string | null
  ) => {
    const existing = settings.engines[agentId];
    const nextEngine: AgentEngineConfig = existing
      ? { ...existing, showInStatusBar: checked }
      : {
          agentId,
          enabled: true,
          showInStatusBar: checked,
          customCommandPath: null,
          authMode: 'oauth',
          apiKey: '',
          providers: [],
          activeProviderId: null,
          defaultModel,
          reasoningEffort: 'medium',
          defaultExecutionMode: 'full-auto'
        };
    await saveSettings({
      engines: {
        ...settings.engines,
        [agentId]: nextEngine
      }
    });
  };

  return (
    <div className="space-y-5 text-xs">
      <div>
        <h3 className="text-base font-bold text-slate-900">{t.settings.quotasTab.title}</h3>
        <p className="mt-0.5 text-[11px] text-slate-500">{t.settings.quotasTab.subtitle}</p>
      </div>

      {/* Display Mode Card */}
      <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
        <div className="flex items-center justify-between gap-4 p-4">
          <div>
            <div className="font-semibold text-slate-900">{t.settings.quotasTab.showBarTitle}</div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              {t.settings.quotasTab.showBarDesc}
            </div>
          </div>
          <input
            type="checkbox"
            checked={qd.showStatusBar}
            onChange={(e) =>
              void saveSettings({
                quotaDisplay: { ...qd, showStatusBar: e.target.checked }
              })
            }
            className="h-4 w-4 cursor-pointer accent-sky-600"
          />
        </div>

        <div className="flex items-center justify-between gap-4 p-4">
          <div>
            <div className="font-semibold text-slate-900">
              {t.settings.quotasTab.percentModeTitle}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              {t.settings.quotasTab.percentModeDesc}
            </div>
          </div>
          <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-100/80 p-1">
            {(['used', 'remaining'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() =>
                  void saveSettings({
                    quotaDisplay: { ...qd, percentMode: mode }
                  })
                }
                className={`rounded-lg px-3 py-1 font-medium transition ${
                  qd.percentMode === mode
                    ? 'bg-white text-slate-950 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {mode === 'used' ? t.settings.quotasTab.usedOpt : t.settings.quotasTab.remainingOpt}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 p-4">
          <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-slate-700">
            <input
              type="checkbox"
              checked={qd.smartRecommendation}
              onChange={(e) =>
                void saveSettings({
                  quotaDisplay: { ...qd, smartRecommendation: e.target.checked }
                })
              }
              className="h-4 w-4 accent-sky-600"
            />
            <span>{t.settings.quotasTab.smartAdvice}</span>
          </label>
          <div className="flex items-center gap-2">
            <span className="text-slate-500">{t.settings.quotasTab.warnThreshold}:</span>
            <input
              type="number"
              min={10}
              max={99}
              value={qd.warnThresholdPercent}
              onChange={(e) =>
                void saveSettings({
                  quotaDisplay: {
                    ...qd,
                    warnThresholdPercent: Math.min(99, Math.max(10, Number(e.target.value) || 85))
                  }
                })
              }
              className="w-16 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-center font-mono text-slate-800 outline-none focus:border-sky-400"
            />
          </div>
        </div>
      </div>

      {/* Per-Agent Quota & Status Bar Toggles */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-slate-700">{t.settings.quotasTab.agentsCard}</span>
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
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${refreshing ? 'animate-spin' : ''}`} />
            {t.settings.quotasTab.refreshNow}
          </button>
        </div>

        <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
          {agents
            .filter((a) => a.id !== 'simulator')
            .map((agent) => {
              const prof =
                quotas.find((q) => q.agentId === agent.id && q.isDefault) ??
                quotas.find((q) => q.agentId === agent.id);
              const primaryUsed =
                agent.quotaWindowPrimary?.usedPercent ??
                agent.liveQuotaPercent ??
                prof?.quotaUsedPercent ??
                0;
              const secondaryUsed = agent.quotaWindowSecondary?.usedPercent ?? null;
              const showInBar = settings.engines[agent.id]?.showInStatusBar ?? true;

              return (
                <div
                  key={agent.id}
                  className="flex flex-wrap items-center justify-between gap-4 p-4"
                >
                  <div className="flex min-w-[180px] items-center gap-2.5">
                    <AgentBrandIcon agentId={agent.id} size={18} />
                    <div>
                      <div className="font-semibold text-slate-900">{agent.label}</div>
                      <div className="text-[10px] text-slate-400">
                        {agent.statusDetail ?? t.composer.authBadges[agent.authStatus]}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-1 flex-wrap items-center gap-6">
                    {agent.authStatus === 'ready' ? (
                      !agent.hasQuotaData && prof?.status !== 'exhausted' ? (
                        <span className="text-[11px] text-slate-400">
                          {t.settings.quotasTab.noQuotaData}
                        </span>
                      ) : (
                        <>
                          <div className="min-w-[160px]">
                            <div className="mb-1 flex items-center justify-between text-[10px] text-slate-500">
                              <span>{t.settings.quotasTab.primaryWin}</span>
                              <span className="font-mono font-semibold text-slate-700">
                                {formatPct(primaryUsed)}
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                              <div
                                className={`h-full rounded-full ${
                                  primaryUsed >= qd.warnThresholdPercent
                                    ? 'bg-amber-500'
                                    : 'bg-sky-500'
                                }`}
                                style={{ width: `${primaryUsed}%` }}
                              />
                            </div>
                            {agent.quotaWindowPrimary?.resetsAt && (
                              <div className="mt-0.5 text-[10px] text-slate-400">
                                {formatResetCountdown(
                                  agent.quotaWindowPrimary.resetsAt,
                                  locale,
                                  t.settings.quotasTab.todayLabel,
                                  t.settings.quotasTab.weekdays
                                )}
                              </div>
                            )}
                          </div>

                          {secondaryUsed !== null && (
                            <div className="min-w-[160px]">
                              <div className="mb-1 flex items-center justify-between text-[10px] text-slate-500">
                                <span>{t.settings.quotasTab.secondaryWin}</span>
                                <span className="font-mono font-semibold text-slate-700">
                                  {formatPct(secondaryUsed)}
                                </span>
                              </div>
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                                <div
                                  className="h-full rounded-full bg-violet-500"
                                  style={{ width: `${secondaryUsed}%` }}
                                />
                              </div>
                              {agent.quotaWindowSecondary?.resetsAt && (
                                <div className="mt-0.5 text-[10px] text-slate-400">
                                  {formatResetCountdown(
                                    agent.quotaWindowSecondary.resetsAt,
                                    locale,
                                    t.settings.quotasTab.todayLabel,
                                    t.settings.quotasTab.weekdays
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </>
                      )
                    ) : (
                      <span className="text-[11px] text-slate-400">
                        {t.composer.authBadges[agent.authStatus]}
                      </span>
                    )}
                  </div>

                  <input
                    type="checkbox"
                    checked={showInBar}
                    onChange={(e) =>
                      void toggleStatusBarForAgent(agent.id, e.target.checked, agent.defaultModel)
                    }
                    className="h-4 w-4 cursor-pointer accent-sky-600"
                  />
                </div>
              );
            })}
        </div>
      </div>
    </div>
  );
}
