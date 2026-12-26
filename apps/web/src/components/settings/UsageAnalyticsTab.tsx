import type { UsageAnalyticsResponse, UsageDailyPoint, UsageTimeRange } from '@phasor/protocol';
import {
  Activity,
  BarChart3,
  Clock,
  Coins,
  Download,
  FileCode2,
  FolderGit2,
  GitBranch,
  Layers,
  Loader2,
  RefreshCw,
  Sparkles,
  Wrench
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../api';
import { useI18n } from '../../i18n';
import { usePhasorStore } from '../../store';
import { AgentBrandIcon } from '../AgentBrandIcon';

type TrendMetric = 'runs' | 'tokens' | 'cost';
type CurrencyMode = 'cny' | 'usd';

function formatCompactNumber(n: number): string {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(Math.round(n));
}

function formatDurationMs(ms: number, isZh: boolean): string {
  if (ms <= 0) return isZh ? '0 秒' : '0s';
  const totalSec = Math.max(1, Math.round(ms / 1000));
  if (totalSec < 60) return isZh ? `${totalSec} 秒` : `${totalSec}s`;
  const mins = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  if (mins < 60) return isZh ? `${mins} 分 ${sec} 秒` : `${mins}m ${sec}s`;
  const hrs = Math.floor(mins / 60);
  const remMin = mins % 60;
  return isZh ? `${hrs} 小时 ${remMin} 分` : `${hrs}h ${remMin}m`;
}

function formatCost(usd: number, currency: CurrencyMode, rate: number): string {
  const val = currency === 'cny' ? usd * rate : usd;
  const symbol = currency === 'cny' ? '¥' : '$';
  if (val <= 0) return `${symbol}0.00`;
  if (val < 0.01) return `${symbol}${val.toFixed(4)}`;
  if (val < 10) return `${symbol}${val.toFixed(2)}`;
  return `${symbol}${val.toFixed(2)}`;
}

function downloadBlob(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function UsageAnalyticsTab() {
  const { locale } = useI18n();
  const isZh = locale === 'zh';
  const agents = usePhasorStore((s) => s.agents);

  const [range, setRange] = useState<UsageTimeRange>('7d');
  const [selectedAgent, setSelectedAgent] = useState<string>('');
  const [selectedRepo, setSelectedRepo] = useState<string>('');
  const [currency, setCurrency] = useState<CurrencyMode>(isZh ? 'cny' : 'usd');
  const [trendMetric, setTrendMetric] = useState<TrendMetric>('runs');
  const [data, setData] = useState<UsageAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [hoveredDay, setHoveredDay] = useState<UsageDailyPoint | null>(null);
  const [hoveredHeat, setHoveredHeat] = useState<{
    date: string;
    runs: number;
    totalTokens: number;
  } | null>(null);

  const agentLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of agents) {
      map.set(a.id, a.label);
    }
    return map;
  }, [agents]);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await api.getUsageAnalytics({
        range,
        agentId: selectedAgent || null,
        repoPath: selectedRepo || null
      });
      setData(res);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isZh
            ? '无法加载使用统计数据，请确认后台 Daemon 正在运行。'
            : 'Failed to load usage analytics.'
      );
    } finally {
      setLoading(false);
    }
  }, [range, selectedAgent, selectedRepo, isZh]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const rate = data?.exchangeRateUsdToCny ?? 7.25;

  const handleExportJson = () => {
    if (!data) return;
    downloadBlob(
      `phasor-usage-${range}-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(data, null, 2),
      'application/json;charset=utf-8'
    );
  };

  const handleExportCsv = () => {
    if (!data) return;
    const header = [
      'date',
      'runs',
      'completed_runs',
      'failed_runs',
      'input_tokens',
      'output_tokens',
      'total_tokens',
      'estimated_cost_usd',
      'estimated_cost_cny',
      'duration_ms'
    ];
    const rows = data.daily.map((d) => [
      d.date,
      d.runs,
      d.completedRuns,
      d.failedRuns,
      d.inputTokens,
      d.outputTokens,
      d.totalTokens,
      d.estimatedCostUsd.toFixed(4),
      (d.estimatedCostUsd * rate).toFixed(2),
      d.durationMs
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    downloadBlob(
      `phasor-usage-${range}-${new Date().toISOString().slice(0, 10)}.csv`,
      csv,
      'text/csv;charset=utf-8'
    );
  };

  const toolKindLabels: Record<string, string> = isZh
    ? {
        read: '文件读取',
        edit: '代码编辑',
        execute: '命令执行',
        search: '检索搜索',
        think: '思考规划',
        fetch: '网络请求',
        delete: '删除操作',
        move: '移动重命名',
        other: '其他工具'
      }
    : {
        read: 'Read',
        edit: 'Edit',
        execute: 'Execute',
        search: 'Search',
        think: 'Think / Plan',
        fetch: 'Fetch',
        delete: 'Delete',
        move: 'Move',
        other: 'Other'
      };

  const dailySeries = data?.daily ?? [];
  const maxTrendValue = useMemo(() => {
    let max = 0;
    for (const d of dailySeries) {
      const v =
        trendMetric === 'runs'
          ? d.runs
          : trendMetric === 'tokens'
            ? d.totalTokens
            : d.estimatedCostUsd * (currency === 'cny' ? rate : 1);
      if (v > max) max = v;
    }
    return max;
  }, [dailySeries, trendMetric, currency, rate]);

  // Organize 84 heatmap cells into 12 columns of 7 days
  const heatmapWeeks = useMemo(() => {
    const cells = data?.heatmap ?? [];
    const weeks: Array<typeof cells> = [];
    for (let i = 0; i < cells.length; i += 7) {
      weeks.push(cells.slice(i, i + 7));
    }
    return weeks;
  }, [data?.heatmap]);

  const heatmapLevelClasses = [
    'bg-slate-100 border-slate-200/70',
    'bg-sky-100 border-sky-200/80',
    'bg-sky-300 border-sky-400/60',
    'bg-sky-500 border-sky-600/50',
    'bg-emerald-500 border-emerald-600/50'
  ];

  const rangeOptions: Array<{ id: UsageTimeRange; label: string }> = [
    { id: 'today', label: isZh ? '今日' : 'Today' },
    { id: '7d', label: isZh ? '近 7 天' : '7 Days' },
    { id: '30d', label: isZh ? '近 30 天' : '30 Days' },
    { id: 'all', label: isZh ? '全部' : 'All Time' }
  ];

  const maxAgentRuns = Math.max(1, ...(data?.byAgent.map((a) => a.runs) ?? [1]));
  const maxRepoRuns = Math.max(1, ...(data?.byRepo.map((r) => r.runs) ?? [1]));
  const totalToolCalls = (data?.byToolKind ?? []).reduce((sum, item) => sum + item.count, 0);

  return (
    <div className="space-y-5 text-xs">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">
            {isZh ? '统计与使用情况' : 'Usage & Statistics'}
          </h3>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {isZh
              ? '本地统计各智能体调用次数、Token 消耗、估算花费、项目投入与多 Agent 协作效率'
              : 'Local analytics for agent runs, token usage, estimated spend, repository activity, and multi-agent collaboration'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Currency toggle */}
          <div className="flex items-center rounded-xl border border-slate-200 bg-slate-100/80 p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setCurrency('cny')}
              className={`rounded-lg px-2 py-1 font-medium transition ${
                currency === 'cny'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              ¥ CNY
            </button>
            <button
              type="button"
              onClick={() => setCurrency('usd')}
              className={`rounded-lg px-2 py-1 font-medium transition ${
                currency === 'usd'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              $ USD
            </button>
          </div>

          <button
            type="button"
            onClick={() => void loadAnalytics()}
            disabled={loading}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {isZh ? '刷新' : 'Refresh'}
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!data}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>

          <button
            type="button"
            onClick={handleExportJson}
            disabled={!data}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            JSON
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-200/90 bg-white px-3.5 py-2.5 shadow-2xs">
        <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-100/80 p-0.5">
          {rangeOptions.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setRange(opt.id)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                range === opt.id
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedAgent}
            onChange={(e) => setSelectedAgent(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 outline-none focus:border-sky-400 focus:bg-white"
          >
            <option value="">{isZh ? '全部智能体' : 'All Agents'}</option>
            {(data?.availableAgents ?? []).map((id) => (
              <option key={id} value={id}>
                {agentLabelMap.get(id) ?? id}
              </option>
            ))}
          </select>

          <select
            value={selectedRepo}
            onChange={(e) => setSelectedRepo(e.target.value)}
            className="max-w-[200px] rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 outline-none focus:border-sky-400 focus:bg-white"
          >
            <option value="">{isZh ? '全部项目仓库' : 'All Repositories'}</option>
            {(data?.availableRepos ?? []).map((repo) => (
              <option key={repo.repoPath} value={repo.repoPath}>
                {repo.repoName}
              </option>
            ))}
          </select>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
          {errorMsg}
        </div>
      )}

      {!data && loading ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200/80 bg-white py-16 text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin text-sky-500" />
          <span>{isZh ? '正在汇总本地使用数据...' : 'Aggregating local usage analytics...'}</span>
        </div>
      ) : data ? (
        <>
          {/* 4 KPI Summary Cards */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {/* Runs & Success Rate */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
              <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
                <span>{isZh ? '总运行次数' : 'Total Runs'}</span>
                <Activity className="h-3.5 w-3.5 text-sky-500" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="font-mono text-2xl font-bold text-slate-900">
                  {data.summary.totalRuns.toLocaleString()}
                </span>
                {data.summary.totalRuns > 0 && (
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                    {data.summary.successRate}% {isZh ? '成功' : 'ok'}
                  </span>
                )}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[10.5px] text-slate-400">
                <span>
                  {isZh ? '完成' : 'Done'} {data.summary.completedRuns}
                </span>
                <span>·</span>
                <span className={data.summary.failedRuns > 0 ? 'text-rose-500' : ''}>
                  {isZh ? '失败' : 'Fail'} {data.summary.failedRuns}
                </span>
                {data.summary.rateLimitedRuns > 0 && (
                  <>
                    <span>·</span>
                    <span className="text-amber-600">429 {data.summary.rateLimitedRuns}</span>
                  </>
                )}
              </div>
            </div>

            {/* Tokens & Estimated Cost */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
              <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
                <span>{isZh ? '估算费用与 Token' : 'Est. Spend & Tokens'}</span>
                <Coins className="h-3.5 w-3.5 text-amber-500" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="font-mono text-2xl font-bold text-slate-900">
                  {formatCost(data.summary.estimatedCostUsd, currency, rate)}
                </span>
                <span className="font-mono text-[11px] font-medium text-slate-500">
                  {formatCompactNumber(data.summary.totalTokens)} tok
                </span>
              </div>
              <div className="mt-2 flex items-center gap-2 font-mono text-[10.5px] text-slate-400">
                <span>↑ {formatCompactNumber(data.summary.totalInputTokens)}</span>
                <span>·</span>
                <span>↓ {formatCompactNumber(data.summary.totalOutputTokens)}</span>
              </div>
            </div>

            {/* Execution Duration & Context */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
              <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
                <span>{isZh ? '累计执行时长' : 'Total Execution Time'}</span>
                <Clock className="h-3.5 w-3.5 text-indigo-500" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="font-mono text-2xl font-bold text-slate-900">
                  {formatDurationMs(data.summary.totalDurationMs, isZh)}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[10.5px] text-slate-400">
                <span>
                  {isZh ? '平均' : 'Avg'} {formatDurationMs(data.summary.avgDurationMs, isZh)}
                </span>
                {data.summary.avgContextUsagePercent !== null && (
                  <>
                    <span>·</span>
                    <span>
                      {isZh ? '平均上下文' : 'Avg ctx'} {data.summary.avgContextUsagePercent}%
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Tasks, Orchestration & Artifacts */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
              <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
                <span>{isZh ? '任务与协作产出' : 'Tasks & Deliverables'}</span>
                <Layers className="h-3.5 w-3.5 text-emerald-500" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="font-mono text-2xl font-bold text-slate-900">
                  {data.summary.activeTasksCount + data.summary.activeSessionsCount}
                </span>
                <span className="text-[11px] text-slate-500">
                  {isZh ? '活跃会话/任务' : 'active items'}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[10.5px] text-slate-400">
                <span>
                  {isZh ? '协作' : 'Collab'}{' '}
                  {data.summary.delegatedRunsCount + data.summary.workerSubTopicsCount}
                </span>
                <span>·</span>
                <span>
                  {isZh ? '交付物' : 'Artifacts'} {data.summary.artifactsCount}
                </span>
              </div>
            </div>
          </div>

          {/* Daily Trend Chart & 12-Week Activity Heatmap */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {/* Daily Trend Bar Chart */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs lg:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BarChart3 className="h-4 w-4 text-sky-600" />
                  <span className="font-semibold text-slate-900">
                    {isZh ? '每日使用趋势' : 'Daily Usage Trend'}
                  </span>
                </div>
                <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[10.5px]">
                  {(
                    [
                      { id: 'runs', label: isZh ? '运行次数' : 'Runs' },
                      { id: 'tokens', label: 'Tokens' },
                      { id: 'cost', label: isZh ? '估算费用' : 'Est. Cost' }
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setTrendMetric(m.id)}
                      className={`rounded-md px-2 py-0.5 font-medium transition ${
                        trendMetric === m.id
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-2 flex h-5 items-center text-[11px] text-slate-500">
                {hoveredDay ? (
                  <div className="flex flex-wrap items-center gap-2 font-mono">
                    <span className="font-semibold text-slate-800">{hoveredDay.date}</span>
                    <span>·</span>
                    <span>
                      {hoveredDay.runs} {isZh ? '次运行' : 'runs'}
                    </span>
                    <span>·</span>
                    <span>{formatCompactNumber(hoveredDay.totalTokens)} tok</span>
                    <span>·</span>
                    <span className="text-amber-700">
                      {formatCost(hoveredDay.estimatedCostUsd, currency, rate)}
                    </span>
                  </div>
                ) : (
                  <span className="text-slate-400">
                    {isZh
                      ? '将鼠标悬停在柱状条上查看当日明细'
                      : 'Hover over bars to inspect daily details'}
                  </span>
                )}
              </div>

              {dailySeries.length === 0 ? (
                <div className="flex h-40 items-center justify-center text-slate-400">
                  {isZh ? '所选时间范围内暂无运行记录' : 'No runs recorded in selected range'}
                </div>
              ) : (
                <div className="mt-2">
                  <svg viewBox="0 0 560 155" className="h-40 w-full overflow-visible">
                    {/* Horizontal guide lines */}
                    {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                      const y = 128 - ratio * 112;
                      return (
                        <line
                          key={ratio}
                          x1={0}
                          y1={y}
                          x2={560}
                          y2={y}
                          stroke="#e2e8f0"
                          strokeWidth="1"
                          strokeDasharray={ratio === 0 ? undefined : '3 3'}
                        />
                      );
                    })}
                    {dailySeries.map((point, idx) => {
                      const count = dailySeries.length;
                      const slotW = 560 / Math.max(1, count);
                      const barW = Math.max(4, Math.min(28, slotW * 0.62));
                      const x = idx * slotW + (slotW - barW) / 2;
                      const val =
                        trendMetric === 'runs'
                          ? point.runs
                          : trendMetric === 'tokens'
                            ? point.totalTokens
                            : point.estimatedCostUsd * (currency === 'cny' ? rate : 1);
                      const barH =
                        maxTrendValue > 0
                          ? Math.max(val > 0 ? 4 : 0, (val / maxTrendValue) * 110)
                          : 0;
                      const y = 128 - barH;
                      const isHovered = hoveredDay?.date === point.date;
                      const showLabel =
                        count <= 10 ||
                        idx === 0 ||
                        idx === count - 1 ||
                        idx % Math.ceil(count / 6) === 0;
                      const fill =
                        trendMetric === 'cost'
                          ? isHovered
                            ? '#d97706'
                            : '#f59e0b'
                          : trendMetric === 'tokens'
                            ? isHovered
                              ? '#059669'
                              : '#10b981'
                            : isHovered
                              ? '#0284c7'
                              : '#38bdf8';

                      return (
                        <g
                          key={point.date}
                          onMouseEnter={() => setHoveredDay(point)}
                          onMouseLeave={() => setHoveredDay(null)}
                          className="cursor-pointer"
                        >
                          <rect
                            x={idx * slotW}
                            y={10}
                            width={slotW}
                            height={122}
                            fill="transparent"
                          />
                          {barH > 0 && (
                            <rect
                              x={x}
                              y={y}
                              width={barW}
                              height={barH}
                              rx={Math.min(4, barW / 2)}
                              fill={fill}
                              opacity={isHovered ? 1 : 0.88}
                            />
                          )}
                          {showLabel && (
                            <text
                              x={idx * slotW + slotW / 2}
                              y={146}
                              textAnchor="middle"
                              fill="#94a3b8"
                              fontSize="9.5"
                              fontFamily="ui-monospace, monospace"
                            >
                              {point.date.slice(5)}
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </svg>
                </div>
              )}
            </div>

            {/* 12-Week Activity Heatmap */}
            <div className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Sparkles className="h-4 w-4 text-emerald-600" />
                    <span className="font-semibold text-slate-900">
                      {isZh ? '近 12 周活跃热力图' : '12-Week Activity'}
                    </span>
                  </div>
                </div>
                <div className="mt-1.5 h-4 text-[10.5px] text-slate-500">
                  {hoveredHeat ? (
                    <span className="font-mono">
                      {hoveredHeat.date} · {hoveredHeat.runs} {isZh ? '次' : 'runs'}
                      {hoveredHeat.totalTokens > 0
                        ? ` · ${formatCompactNumber(hoveredHeat.totalTokens)} tok`
                        : ''}
                    </span>
                  ) : (
                    <span className="text-slate-400">
                      {isZh ? '最近 84 天开发活跃度' : 'Last 84 days coding intensity'}
                    </span>
                  )}
                </div>

                <div className="mt-3 flex justify-between gap-1">
                  {heatmapWeeks.map((week, wIdx) => (
                    <div key={wIdx} className="flex flex-col gap-1">
                      {week.map((cell) => (
                        <button
                          key={cell.date}
                          type="button"
                          onMouseEnter={() => setHoveredHeat(cell)}
                          onMouseLeave={() => setHoveredHeat(null)}
                          aria-label={`${cell.date}: ${cell.runs}`}
                          className={`h-3.5 w-3.5 rounded-[3px] border transition hover:scale-110 ${
                            heatmapLevelClasses[cell.level] ?? heatmapLevelClasses[0]
                          }`}
                        />
                      ))}
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-[10px] text-slate-400">
                <span>{isZh ? '12 周前' : '12w ago'}</span>
                <div className="flex items-center gap-1">
                  <span>{isZh ? '少' : 'Less'}</span>
                  {heatmapLevelClasses.map((cls, i) => (
                    <span key={i} className={`h-2.5 w-2.5 rounded-[2px] border ${cls}`} />
                  ))}
                  <span>{isZh ? '多' : 'More'}</span>
                </div>
                <span>{isZh ? '今日' : 'Today'}</span>
              </div>
            </div>
          </div>

          {/* Agent Breakdown + Model & Source Breakdown */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* By Agent */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
              <div className="mb-3 flex items-center justify-between">
                <span className="font-semibold text-slate-900">
                  {isZh ? '按智能体 (Agent) 分布' : 'Usage by Agent'}
                </span>
                <span className="text-[10.5px] text-slate-400">
                  {data.byAgent.length} {isZh ? '个引擎' : 'agents'}
                </span>
              </div>

              {data.byAgent.length === 0 ? (
                <div className="py-8 text-center text-slate-400">
                  {isZh ? '暂无智能体调用记录' : 'No agent runs yet'}
                </div>
              ) : (
                <div className="space-y-3">
                  {data.byAgent.map((item) => {
                    const widthPct = Math.max(4, Math.round((item.runs / maxAgentRuns) * 100));
                    return (
                      <div key={item.agentId} className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-slate-200/80 bg-slate-50">
                              <AgentBrandIcon agentId={item.agentId} size={14} />
                            </span>
                            <span className="truncate font-semibold text-slate-800">
                              {agentLabelMap.get(item.agentId) ?? item.agentId}
                            </span>
                            {item.rateLimitedRuns > 0 && (
                              <span className="rounded-full bg-amber-50 px-1.5 py-0.5 text-[9.5px] font-medium text-amber-700">
                                429 ×{item.rateLimitedRuns}
                              </span>
                            )}
                          </div>
                          <div className="flex shrink-0 items-center gap-2 font-mono text-[11px] text-slate-600">
                            <span className="font-semibold text-slate-900">
                              {item.runs} {isZh ? '次' : 'runs'}
                            </span>
                            <span className="text-slate-300">·</span>
                            <span>{formatCompactNumber(item.totalTokens)}</span>
                            <span className="text-slate-300">·</span>
                            <span className="text-amber-700">
                              {formatCost(item.estimatedCostUsd, currency, rate)}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-sky-400 to-indigo-500"
                              style={{ width: `${widthPct}%` }}
                            />
                          </div>
                          <span className="shrink-0 font-mono text-[10px] text-slate-400">
                            {item.successRate}% · {formatDurationMs(item.avgDurationMs, isZh)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* By Model & Provider */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
              <div className="mb-3 flex items-center justify-between">
                <span className="font-semibold text-slate-900">
                  {isZh ? '按模型与渠道分布' : 'Usage by Model & Source'}
                </span>
                <span className="text-[10.5px] text-slate-400">Top {data.byModel.length}</span>
              </div>

              {data.byModel.length === 0 ? (
                <div className="py-8 text-center text-slate-400">
                  {isZh ? '暂无模型使用记录' : 'No model usage yet'}
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {data.byModel.map((m) => (
                    <div
                      key={`${m.agentId}:${m.model}:${m.sourceLabel}`}
                      className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <AgentBrandIcon agentId={m.agentId} size={13} />
                          <span className="truncate font-mono text-[11.5px] font-semibold text-slate-800">
                            {m.model}
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[10px]">
                          <span
                            className={`rounded-full px-1.5 py-0.25 font-medium ${
                              m.isProvider
                                ? 'bg-violet-50 text-violet-700'
                                : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {m.isProvider ? m.sourceLabel : isZh ? '官方账号' : 'Native'}
                          </span>
                          <span className="text-slate-400">
                            {m.runs} {isZh ? '次' : 'runs'}
                          </span>
                        </div>
                      </div>
                      <div className="shrink-0 text-right font-mono">
                        <div className="text-[11px] font-semibold text-slate-800">
                          {formatCost(m.estimatedCostUsd, currency, rate)}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {formatCompactNumber(m.totalTokens)} tok
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Project Repo Breakdown + Orchestration & Tool Kind Insights */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* By Project Repo */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <FolderGit2 className="h-4 w-4 text-slate-600" />
                  <span className="font-semibold text-slate-900">
                    {isZh ? '按项目仓库投入' : 'Usage by Repository'}
                  </span>
                </div>
                <span className="text-[10.5px] text-slate-400">
                  {data.byRepo.length} {isZh ? '个项目' : 'repos'}
                </span>
              </div>

              {data.byRepo.length === 0 ? (
                <div className="py-8 text-center text-slate-400">
                  {isZh ? '暂无项目运行记录' : 'No repository runs yet'}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {data.byRepo.map((rp) => {
                    const pct = Math.max(4, Math.round((rp.runs / maxRepoRuns) * 100));
                    return (
                      <div key={rp.repoPath} className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div
                              className="truncate font-semibold text-slate-800"
                              title={rp.repoPath}
                            >
                              {rp.repoName}
                            </div>
                            <div className="flex items-center gap-2 text-[10px] text-slate-400">
                              <span>
                                {rp.tasksCount} {isZh ? '个任务' : 'tasks'}
                              </span>
                              <span>·</span>
                              <span className="inline-flex items-center gap-0.5">
                                <FileCode2 className="h-2.5 w-2.5" />
                                {rp.artifactsCount} {isZh ? '个交付物' : 'artifacts'}
                              </span>
                            </div>
                          </div>
                          <div className="shrink-0 text-right font-mono text-[11px]">
                            <div className="font-semibold text-slate-900">
                              {rp.runs} {isZh ? '次' : 'runs'}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              {formatCompactNumber(rp.totalTokens)} ·{' '}
                              {formatCost(rp.estimatedCostUsd, currency, rate)}
                            </div>
                          </div>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-teal-500"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Collaboration & Tool Kind Breakdown */}
            <div className="space-y-4 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
              <div>
                <div className="mb-2.5 flex items-center gap-1.5">
                  <GitBranch className="h-4 w-4 text-violet-600" />
                  <span className="font-semibold text-slate-900">
                    {isZh ? '多 Agent 协作与传输协议' : 'Orchestration & Transports'}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5">
                    <div className="text-[10px] text-slate-500">
                      {isZh ? '@ 委派调用' : '@ Delegations'}
                    </div>
                    <div className="mt-1 font-mono text-base font-bold text-slate-900">
                      {data.summary.delegatedRunsCount}
                    </div>
                    <div className="mt-0.5 text-[9.5px] text-slate-400">
                      {isZh
                        ? `流水线 ${data.summary.pipelineDelegationsCount} · 并行 ${data.summary.parallelDelegationsCount}`
                        : `Pipe ${data.summary.pipelineDelegationsCount} · Par ${data.summary.parallelDelegationsCount}`}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5">
                    <div className="text-[10px] text-slate-500">
                      {isZh ? '编排子主题' : 'Worker Topics'}
                    </div>
                    <div className="mt-1 font-mono text-base font-bold text-slate-900">
                      {data.summary.workerSubTopicsCount}
                    </div>
                    <div className="mt-0.5 text-[9.5px] text-slate-400">
                      {isZh
                        ? `独立 Worktree ${data.summary.isolatedWorktreeWorkersCount}`
                        : `Isolated ${data.summary.isolatedWorktreeWorkersCount}`}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5">
                    <div className="text-[10px] text-slate-500">
                      {isZh ? '协议分布' : 'Transports'}
                    </div>
                    <div className="mt-1 space-y-0.5 font-mono text-[10.5px] text-slate-700">
                      {data.byTransport.length === 0 ? (
                        <span className="text-slate-400">—</span>
                      ) : (
                        data.byTransport.slice(0, 3).map((tr) => (
                          <div key={tr.transport} className="flex justify-between">
                            <span className="uppercase">{tr.transport}</span>
                            <span className="font-semibold">{tr.runs}</span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="border-t border-slate-100 pt-3">
                <div className="mb-2 flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <Wrench className="h-3.5 w-3.5 text-slate-500" />
                    <span className="font-semibold text-slate-900">
                      {isZh ? '工具调用类型分布' : 'Tool Calls by Kind'}
                    </span>
                  </div>
                  <span className="font-mono text-[10.5px] text-slate-400">
                    {totalToolCalls} {isZh ? '次调用' : 'calls'}
                  </span>
                </div>

                {data.byToolKind.length === 0 ? (
                  <div className="py-3 text-center text-[11px] text-slate-400">
                    {isZh ? '暂无工具调用统计' : 'No tool calls recorded'}
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {data.byToolKind.slice(0, 8).map((tk) => {
                      const pct =
                        totalToolCalls > 0 ? Math.round((tk.count / totalToolCalls) * 100) : 0;
                      return (
                        <span
                          key={tk.kind}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200/80 bg-slate-50/70 px-2.5 py-1 text-[11px] text-slate-700"
                        >
                          <span className="font-medium">{toolKindLabels[tk.kind] ?? tk.kind}</span>
                          <span className="font-mono text-[10px] text-slate-500">
                            {tk.count} ({pct}%)
                          </span>
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Local Privacy & Pricing Disclaimer */}
          <div className="rounded-xl border border-slate-200/70 bg-slate-50/70 px-3.5 py-2.5 text-[11px] text-slate-500">
            {isZh
              ? `说明：所有统计均基于本地数据实时计算，不上传任何使用记录。估算费用按各模型公开 API 参考单价与汇率 1 USD = ${rate} CNY 估算，实际订阅套餐或第三方编码计划账单以服务商为准。`
              : `Note: All analytics are computed 100% locally and never leave your machine. Estimated spend uses public reference token pricing (1 USD = ${rate} CNY) and may differ from flat subscription plans.`}
          </div>
        </>
      ) : null}
    </div>
  );
}
