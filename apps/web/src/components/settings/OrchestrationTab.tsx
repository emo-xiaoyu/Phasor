import type { BuiltinSkillsStatusResponse } from '@phasor/protocol';
import {
  ArrowRightLeft,
  Check,
  CheckCircle2,
  Copy,
  Download,
  GitBranch,
  GitFork,
  Layers,
  Loader2,
  RefreshCw,
  Workflow
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../api';
import { useI18n } from '../../i18n';
import { usePhasorStore } from '../../store';
import { AgentBrandIcon } from '../AgentBrandIcon';

export function OrchestrationTab() {
  const { locale } = useI18n();
  const isZh = locale === 'zh';
  const { settings, saveSettings } = usePhasorStore();

  const [hub, setHub] = useState<BuiltinSkillsStatusResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [installingId, setInstallingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const orch = settings.orchestration ?? {
    maxWorkerDepth: 3,
    autoReportToParent: true,
    autoWakeCoordinator: true,
    autoArchiveCompletedMinutes: 0,
    allowCoordinatorApproveWorker: false
  };

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await api.getBuiltinSkillsStatus();
      setHub(res);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isZh
            ? '无法获取多智能体编排技能状态，请确认后台 Daemon 正在运行。'
            : 'Failed to load orchestration skill status. Please ensure the Phasor daemon is running.'
      );
    } finally {
      setLoading(false);
    }
  }, [isZh]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleInstall = async (targetIds?: string[]) => {
    const key = targetIds?.length === 1 ? targetIds[0] : '__all__';
    setInstallingId(key);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await api.installBuiltinSkills({
        skillIds: ['phasor-orchestration'],
        ...(targetIds ? { targetIds } : {})
      });
      setHub(res);
      setNoticeMsg(
        isZh
          ? '已同步最新多智能体编排技能到目标 Agent 目录'
          : 'Synced latest multi-agent orchestration skill to target agent directories'
      );
      setTimeout(() => setNoticeMsg(null), 3000);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isZh
            ? '同步编排技能失败，请确认后台 Daemon 已更新。'
            : 'Failed to sync orchestration skill.'
      );
    } finally {
      setInstallingId(null);
    }
  };

  const updateOrch = (patch: Partial<typeof orch>) => {
    void saveSettings({
      orchestration: { ...orch, ...patch }
    });
  };

  const copyPrompt = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1500);
    } catch {
      // Ignore clipboard errors
    }
  };

  const orchSummary = useMemo(
    () => hub?.skills.find((s) => s.id === 'phasor-orchestration') ?? null,
    [hub]
  );
  const targets = orchSummary?.targets ?? [];
  const detectedTargets = targets.filter((t) => t.detected);
  const allUpToDate = detectedTargets.length > 0 && detectedTargets.every((t) => t.upToDate);

  const scenarios = [
    {
      id: 'parallel',
      icon: GitFork,
      title: isZh ? '会话内联并行委派（默认）' : 'Inline parallel delegation (default)',
      desc: isZh
        ? '默认在当前会话以光球连线卡片并行派发多个 Agent，右侧抽屉可看完整步骤并二次追问，全部完成后自动汇总'
        : 'Default mode: dispatch multiple agents concurrently as inline delegation cards with an interactive follow-up drawer and automatic synthesis',
      prompt: isZh
        ? '让 pi 只读审查前端 bug，让 codebuddy 只读审查后端 bug，全部完成后给我汇总结论。'
        : 'Have pi do a read-only frontend bug review and codebuddy do a read-only backend bug review in parallel, then summarize once both finish.'
    },
    {
      id: 'pipeline',
      icon: Layers,
      title: isZh ? '会话内联串行流水线' : 'Inline sequential pipeline',
      desc: isZh
        ? '按依赖顺序接力执行审查 → 修复 → 验证，前序完整产出与代码变更自动传递给下游，最后主控统一汇总'
        : 'Chain review -> fix -> verify sequentially with full output and diff handoff, followed by coordinator synthesis',
      prompt: isZh
        ? '@claude 审查当前改动找出潜在 bug，然后 @codex 按审查结果修复并运行测试'
        : '@claude review recent changes for bugs, then @codex fix the findings and run tests'
    },
    {
      id: 'isolated-pr',
      icon: GitBranch,
      title: isZh ? '显式创建协作子主题 / 独立工作树' : 'Explicit sub-topics & isolated worktrees',
      desc: isZh
        ? '仅当你明确要求「创建子主题」时才会开启顶部标签与分屏子主题，支持独立 Git 分支并行开发并一键合并回父分支'
        : 'Triggered only when you explicitly ask to create sub-topics; supports split-pane collaboration and isolated Git branches with merge-back',
      prompt: isZh
        ? '请创建 2 个独立工作树子主题，分别交给 Codex 和 Claude 并行实现并跑单测，完成后我再逐个合并回主分支。'
        : 'Create 2 isolated worktree sub-topics for Codex and Claude to implement in parallel and run tests so I can merge each back cleanly.'
    },
    {
      id: 'handover',
      icon: ArrowRightLeft,
      title: isZh ? '移交当前任务' : 'Hand off active task',
      desc: isZh
        ? '将当前任务完整上下文与变更移交给另一个引擎继续执行'
        : 'Transfer ownership with full context and worktree diff to another agent',
      prompt: isZh
        ? '请把当前任务交接给 Codex 继续完成剩余实现并验证单测。'
        : 'Hand off this task to Codex with full context to finish and verify tests.'
    }
  ];

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-base font-semibold text-slate-900">
          {isZh ? '多 Agent 编排' : 'Multi-Agent Orchestration'}
        </h3>
        <p className="mt-0.5 text-xs text-slate-500">
          {isZh
            ? '分发 Phasor 多智能体编排技能（默认统一走会话内联委派与追问抽屉，显式要求时创建协作子主题），并配置自动汇报与总控唤醒策略'
            : 'Sync the Phasor multi-agent orchestration skill (inline delegation cards + follow-up drawer by default; sub-topics on explicit request) and configure coordinator policies'}
        </p>
      </div>

      {/* Orchestration Skill Sync Card */}
      <div className="space-y-4 rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-indigo-200/80 bg-indigo-50/70 text-indigo-600">
              <Workflow className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-slate-900">
                  {isZh
                    ? '多智能体编排技能 (phasor-orchestration)'
                    : 'Orchestration Skill (phasor-orchestration)'}
                </span>
                {orchSummary && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                      allUpToDate ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                    }`}
                  >
                    {allUpToDate ? (
                      <>
                        <Check className="h-3 w-3" />
                        {isZh
                          ? `已全部同步 (${orchSummary.upToDateCount}/${orchSummary.detectedCount})`
                          : `All synced (${orchSummary.upToDateCount}/${orchSummary.detectedCount})`}
                      </>
                    ) : (
                      <span>
                        {orchSummary.upToDateCount}/{orchSummary.detectedCount}
                      </span>
                    )}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {isZh
                  ? '配合内置 phasor-workbench MCP：默认通过会话内联委派智能拆解并行/串行任务并自动汇总；明确说「创建子主题」时开启分屏/独立 Worktree 子主题协作'
                  : 'Pairs with built-in phasor-workbench MCP: defaults to inline parallel/sequential delegation with auto-synthesis, and spawns split-pane or isolated worktree sub-topics when explicitly requested'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadStatus()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              {isZh ? '重新检查' : 'Recheck'}
            </button>
            <button
              type="button"
              onClick={() => void handleInstall()}
              disabled={installingId !== null}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {installingId === '__all__' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              {allUpToDate
                ? isZh
                  ? '重新同步全部'
                  : 'Resync All'
                : isZh
                  ? '一键安装全部'
                  : 'Install All'}
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {errorMsg}
          </div>
        )}
        {noticeMsg && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
            {noticeMsg}
          </div>
        )}

        {/* Agent Coverage */}
        <div className="border-t border-slate-100 pt-4">
          <div className="text-xs font-semibold text-slate-800">
            {isZh ? '代理覆盖范围' : 'Agent Coverage'}
          </div>
          <div className="mt-0.5 text-xs text-slate-500">
            {detectedTargets.length > 0
              ? isZh
                ? `检测到的 ${detectedTargets.length} 个本地技能目录中，${detectedTargets.filter((t) => t.upToDate).length} 个已同步最新编排技能`
                : `${detectedTargets.filter((t) => t.upToDate).length} of ${detectedTargets.length} detected targets have the latest orchestration skill`
              : isZh
                ? '正在扫描本机已安装的编码 Agent...'
                : 'Scanning locally installed coding agents...'}
          </div>

          {targets.length > 0 && (
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {targets.map((target) => (
                <div
                  key={target.id}
                  className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs ${
                    target.detected
                      ? 'border-slate-200/80 bg-slate-50/50'
                      : 'border-slate-100 bg-slate-50/20 opacity-60'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <AgentBrandIcon agentId={target.agentId} size={16} />
                    <div className="min-w-0">
                      <div className="truncate font-medium text-slate-800">{target.label}</div>
                      <div className="truncate text-[10px] text-slate-400">
                        {target.upToDate
                          ? isZh
                            ? '已最新'
                            : 'Up to date'
                          : target.installed
                            ? isZh
                              ? '有新版本可同步'
                              : 'Update available'
                            : target.detected
                              ? isZh
                                ? '未安装'
                                : 'Not installed'
                              : isZh
                                ? '未检测到目录'
                                : 'Not detected'}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleInstall([target.id])}
                    disabled={installingId !== null}
                    className={`shrink-0 rounded-md px-2 py-1 text-[11px] font-medium transition ${
                      target.upToDate
                        ? 'text-emerald-700 hover:bg-emerald-50'
                        : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {installingId === target.id ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : target.upToDate ? (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    ) : isZh ? (
                      '同步'
                    ) : (
                      'Sync'
                    )}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Orchestration Policies */}
      <div className="space-y-4 rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs">
        <div className="flex items-center gap-2">
          <Workflow className="h-4 w-4 text-indigo-600" />
          <div className="text-sm font-semibold text-slate-900">
            {isZh ? '多智能体编排策略' : 'Multi-Agent Orchestration Policy'}
          </div>
        </div>

        <div className="space-y-4 border-t border-slate-100 pt-3">
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-slate-800">
                {isZh ? '嵌套工作进程深度' : 'Max Nested Worker Depth'}
              </div>
              <div className="mt-0.5 text-xs text-slate-500">
                {isZh
                  ? '工作进程的最大派生代数。设为 1 时代理树扁平，子 Worker 不再派生下级 Worker。'
                  : 'Maximum worker spawn generations. Set to 1 for a flat tree where workers cannot spawn sub-workers.'}
              </div>
            </div>
            <input
              type="number"
              min={1}
              max={6}
              value={orch.maxWorkerDepth}
              onChange={(e) => {
                const v = Math.max(1, Math.min(6, Number(e.target.value) || 1));
                updateOrch({ maxWorkerDepth: v });
              }}
              className="w-20 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-center text-xs font-medium text-slate-900 focus:border-slate-400 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-slate-800">
                {isZh ? '自动汇报结果给主控' : 'Auto-report worker results to coordinator'}
              </div>
              <div className="mt-0.5 text-xs text-slate-500">
                {isZh
                  ? '子 Worker 完成后自动在主控会话中生成结果汇报卡片（含分支、文件变更与一键合并）。'
                  : 'Automatically post a concise Update from worker card into the coordinator chat upon completion.'}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={orch.autoReportToParent}
              onClick={() => updateOrch({ autoReportToParent: !orch.autoReportToParent })}
              className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                orch.autoReportToParent ? 'bg-slate-900' : 'bg-slate-200'
              }`}
            >
              <span
                className={`block h-4 w-4 translate-y-0.5 rounded-full bg-white shadow transition-transform ${
                  orch.autoReportToParent ? 'translate-x-4.5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-slate-800">
                {isZh
                  ? '全部 Worker 完成后自动唤醒主控'
                  : 'Auto-wake coordinator when all workers finish'}
              </div>
              <div className="mt-0.5 text-xs text-slate-500">
                {isZh
                  ? '所有并行 Worker 完成后自动触发主控汇总结果，无需人工催促。'
                  : 'Automatically trigger a synthesis turn on the coordinator once all parallel workers finish.'}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={orch.autoWakeCoordinator}
              onClick={() => updateOrch({ autoWakeCoordinator: !orch.autoWakeCoordinator })}
              className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                orch.autoWakeCoordinator ? 'bg-slate-900' : 'bg-slate-200'
              }`}
            >
              <span
                className={`block h-4 w-4 translate-y-0.5 rounded-full bg-white shadow transition-transform ${
                  orch.autoWakeCoordinator ? 'translate-x-4.5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-slate-800">
                {isZh ? '自动归档已完成的 Worker' : 'Auto-archive completed workers'}
              </div>
              <div className="mt-0.5 text-xs text-slate-500">
                {isZh
                  ? '开启后，已完成且无新消息的协作 Worker 将在指定分钟后自动归档（0 表示关闭）。'
                  : 'Automatically archive completed worker sub-topics after N minutes of inactivity (0 disables).'}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={0}
                max={120}
                value={orch.autoArchiveCompletedMinutes}
                onChange={(e) => {
                  const v = Math.max(0, Math.min(120, Number(e.target.value) || 0));
                  updateOrch({ autoArchiveCompletedMinutes: v });
                }}
                className="w-20 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-center text-xs font-medium text-slate-900 focus:border-slate-400 focus:outline-none"
              />
              <span className="text-xs text-slate-500">{isZh ? '分钟' : 'min'}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Prompt Templates */}
      <div className="space-y-3">
        <div>
          <h4 className="text-sm font-semibold text-slate-900">
            {isZh ? '如何使用' : 'How to use'}
          </h4>
          <p className="mt-0.5 text-xs text-slate-500">
            {isZh
              ? '点击卡片复制提示词，直接发送给任意已安装编排技能的主控 Agent 即可触发'
              : 'Click any card to copy a ready-to-use prompt for your coordinator agent'}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {scenarios.map((item) => {
            const Icon = item.icon;
            const isCopied = copiedId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => void copyPrompt(item.id, item.prompt)}
                className="group flex items-start gap-3 rounded-xl border border-slate-200/80 bg-white p-3.5 text-left transition hover:border-slate-300 hover:bg-slate-50/70"
              >
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 group-hover:bg-white">
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900">{item.title}</span>
                    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-400 group-hover:text-slate-700">
                      {isCopied ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-600" />
                          <span className="text-emerald-600">{isZh ? '已复制' : 'Copied'}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          <span>{isZh ? '复制' : 'Copy'}</span>
                        </>
                      )}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-500">{item.desc}</p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
