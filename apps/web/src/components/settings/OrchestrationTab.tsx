import type { OrchestrationStatusResponse } from '@phasor/protocol';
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
import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api';
import { useI18n } from '../../i18n';
import { usePhasorStore } from '../../store';
import { AgentBrandIcon } from '../AgentBrandIcon';

export function OrchestrationTab() {
  const { locale } = useI18n();
  const isZh = locale === 'zh';
  const { settings, saveSettings } = usePhasorStore();

  const [status, setStatus] = useState<OrchestrationStatusResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [installingId, setInstallingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const orch = settings.orchestration ?? {
    maxWorkerDepth: 3,
    autoReportToParent: true,
    autoWakeCoordinator: true,
    autoArchiveCompletedMinutes: 0,
    allowCoordinatorApproveWorker: false
  };

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getOrchestrationStatus();
      setStatus(res);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleInstall = async (targetIds?: string[]) => {
    const key = targetIds?.length === 1 ? targetIds[0] : '__all__';
    setInstallingId(key);
    try {
      const res = await api.installOrchestrationSkill(targetIds);
      setStatus(res);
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

  const allUpToDate =
    status !== null && status.detectedCount > 0 && status.upToDateCount === status.detectedCount;

  const scenarios = [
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
    },
    {
      id: 'parallel',
      icon: GitFork,
      title: isZh ? '同工作区并行协作' : 'Parallel workers in same workspace',
      desc: isZh
        ? '主控拆分不重叠文件，拉起多个不同 Agent 在同分支并行干活并自动回报'
        : 'Split non-overlapping files across multiple engines sharing one branch with auto-reporting',
      prompt: isZh
        ? '请作为主控：拉起 Codex 负责修改核心逻辑并跑单测，拉起 Claude 负责补充边界测试，你自己同步更新文档，全部完成后汇总给我。'
        : 'Act as coordinator: spawn Codex for core implementation, spawn Claude for edge-case tests, update docs yourself, and summarize once all workers finish.'
    },
    {
      id: 'staged',
      icon: Layers,
      title: isZh ? '分阶段流水线' : 'Staged multi-agent pipeline',
      desc: isZh
        ? '按「实现 → 代码审查 → 测试验收」依次调度不同专长 Agent'
        : 'Run implementation, code review, and verification sequentially across specialized agents',
      prompt: isZh
        ? '先由你完成实现，完成后自动派发 Codex 进行安全与边界审查并把结论回报给你修复。'
        : 'Implement first, then dispatch Codex for a security and edge-case review and apply its findings.'
    },
    {
      id: 'worktree',
      icon: GitBranch,
      title: isZh ? '拆分独立 Worktree 方案' : 'Split into isolated worktrees',
      desc: isZh
        ? '为每个子 Agent 分配独立 Worktree 分支并行改造，验收后一键合回'
        : 'Assign isolated worktrees to parallel workers for safe reviewable merges',
      prompt: isZh
        ? '请为后端改造和前端重构分别创建独立 Worktree 的协作 Agent 并行推进。'
        : 'Spawn isolated worktree workers for backend and frontend changes in parallel.'
    }
  ];

  return (
    <div className="space-y-5">
      <div>
        <h3 className="text-base font-bold text-slate-900">
          {isZh ? '多 Agent 编排' : 'Multi-Agent Orchestration'}
        </h3>
        <p className="mt-0.5 text-xs text-slate-500">
          {isZh
            ? '向本地所有已检测到的 Coding Agent 分发编排技能，让主控 Agent 自主调度其他引擎并行协作并自动回报结果。'
            : 'Distribute the orchestration skill across local coding agents so a coordinator can spawn and aggregate multi-engine workers.'}
        </p>
      </div>

      {/* Skill Distribution & Coverage Card */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600 ring-1 ring-sky-200/70">
              <Workflow className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-slate-900">
                  {isZh ? '编排技能（phasor-orchestration）' : 'Orchestration Skill (phasor-orchestration)'}
                </span>
                {status && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      allUpToDate
                        ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80'
                        : 'bg-amber-50 text-amber-800 ring-1 ring-amber-200/80'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        allUpToDate ? 'bg-emerald-500' : 'bg-amber-500'
                      }`}
                    />
                    {allUpToDate
                      ? isZh
                        ? '已最新'
                        : 'Up to date'
                      : isZh
                        ? `待同步 (${status.upToDateCount}/${status.detectedCount})`
                        : `Sync needed (${status.upToDateCount}/${status.detectedCount})`}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-[11.5px] text-slate-500">
                {isZh
                  ? '各 Agent 目录仅安装轻量发现桩，运行时从当前 Daemon 动态拉取版本匹配的完整编排指南。'
                  : 'Installs a lightweight discovery stub per agent; live version-matched instructions are served dynamically by the running daemon.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadStatus()}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
              <span>{isZh ? '重新检查' : 'Recheck'}</span>
            </button>
            <button
              type="button"
              disabled={installingId !== null}
              onClick={() => void handleInstall()}
              className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white shadow-2xs transition hover:bg-slate-800 disabled:opacity-50"
            >
              {installingId === '__all__' ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Download className="h-3 w-3" />
              )}
              <span>{isZh ? '一键安装 / 同步全部' : 'Install / Sync All'}</span>
            </button>
          </div>
        </div>

        {/* Agent Coverage List */}
        {status && (
          <div className="mt-3.5 border-t border-slate-100 pt-3">
            <div className="mb-2 flex items-center justify-between text-[11px]">
              <span className="font-semibold text-slate-700">
                {isZh ? '代理覆盖范围' : 'Agent Coverage'}
              </span>
              <span className="text-slate-500">
                {isZh
                  ? `检测到的 ${status.detectedCount} 个目标中，${status.upToDateCount} 个已就绪`
                  : `${status.upToDateCount} of ${status.detectedCount} detected targets ready`}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {status.targets.map((target) => (
                <div
                  key={target.id}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-[11px] ${
                    target.upToDate
                      ? 'border-slate-200/80 bg-slate-50/60'
                      : target.detected
                        ? 'border-amber-200/80 bg-amber-50/40'
                        : 'border-slate-100 bg-slate-50/30 opacity-65'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <AgentBrandIcon agentId={target.agentId} size={14} />
                    <div className="min-w-0">
                      <div className="truncate font-medium text-slate-800">{target.label}</div>
                      <div className="truncate font-mono text-[9.5px] text-slate-400">
                        {target.skillFilePath}
                      </div>
                    </div>
                  </div>
                  <div className="shrink-0">
                    {target.upToDate ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                        <CheckCircle2 className="h-3 w-3" />
                        {isZh ? '已最新' : 'Ready'}
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={installingId !== null}
                        onClick={() => void handleInstall([target.id])}
                        className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-sky-700 transition hover:bg-sky-50 disabled:opacity-50"
                      >
                        {installingId === target.id ? (
                          <Loader2 className="h-2.5 w-2.5 animate-spin" />
                        ) : (
                          <Download className="h-2.5 w-2.5" />
                        )}
                        <span>{target.installed ? (isZh ? '更新' : 'Update') : isZh ? '安装' : 'Install'}</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Policy Controls Card */}
      <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/90 bg-white px-4 shadow-2xs">
        <div className="flex items-center justify-between gap-4 py-3.5">
          <div>
            <div className="text-xs font-semibold text-slate-900">
              {isZh ? '嵌套工作进程深度' : 'Max Worker Nesting Depth'}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              {isZh
                ? '限制协作 Worker 的最大派生代数；设为 1 时仅允许主控单层派发，Worker 不可继续套娃。'
                : 'Maximum generations of spawned workers. Set to 1 for flat coordinator-only delegation.'}
            </div>
          </div>
          <input
            type="number"
            min={1}
            max={6}
            value={orch.maxWorkerDepth}
            onChange={(e) => {
              const parsed = Math.min(6, Math.max(1, Number(e.target.value) || 1));
              updateOrch({ maxWorkerDepth: parsed });
            }}
            className="w-16 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-center font-mono text-xs font-semibold text-slate-900 outline-none focus:border-sky-400 focus:bg-white"
          />
        </div>

        <label className="flex cursor-pointer items-center justify-between gap-4 py-3.5">
          <div>
            <div className="text-xs font-semibold text-slate-900">
              {isZh ? 'Worker 完成后自动回报主控' : 'Auto-report Worker Results to Coordinator'}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              {isZh
                ? '协作 Agent 完成或异常退出时，自动在主控对话流插入「协作回报」卡片。'
                : 'Posts a structured worker update card back to the coordinator stream when a worker finishes.'}
            </div>
          </div>
          <input
            type="checkbox"
            checked={orch.autoReportToParent}
            onChange={(e) => updateOrch({ autoReportToParent: e.target.checked })}
            className="h-4 w-4 accent-sky-600"
          />
        </label>

        <label className="flex cursor-pointer items-center justify-between gap-4 py-3.5">
          <div>
            <div className="text-xs font-semibold text-slate-900">
              {isZh ? '全部并行 Worker 结束后自动唤醒主控汇总' : 'Auto-wake Coordinator Once All Workers Finish'}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              {isZh
                ? '同一工作区下所有并行 Worker 全部结束时，单次唤醒主控 Agent 汇总结果与下一步建议。'
                : 'Wakes the coordinator once when all active sibling workers finish so it can review and summarize.'}
            </div>
          </div>
          <input
            type="checkbox"
            checked={orch.autoWakeCoordinator}
            onChange={(e) => updateOrch({ autoWakeCoordinator: e.target.checked })}
            className="h-4 w-4 accent-sky-600"
          />
        </label>

        <div className="flex items-center justify-between gap-4 py-3.5">
          <div>
            <div className="text-xs font-semibold text-slate-900">
              {isZh ? '自动归档已完成 Worker（分钟）' : 'Auto-archive Completed Workers (minutes)'}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              {isZh
                ? '设为 0 表示永久保留不自动归档；设为大于 0 则在 Worker 完成后静置对应分钟数自动归档。'
                : 'Set to 0 to keep completed workers open indefinitely, or specify idle minutes before auto-archiving.'}
            </div>
          </div>
          <input
            type="number"
            min={0}
            max={120}
            value={orch.autoArchiveCompletedMinutes}
            onChange={(e) => {
              const parsed = Math.min(120, Math.max(0, Number(e.target.value) || 0));
              updateOrch({ autoArchiveCompletedMinutes: parsed });
            }}
            className="w-16 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-center font-mono text-xs font-semibold text-slate-900 outline-none focus:border-sky-400 focus:bg-white"
          />
        </div>
      </div>

      {/* Usage Scenarios Quick Cards */}
      <div>
        <div className="mb-2 text-xs font-semibold text-slate-800">
          {isZh ? '如何使用（点击复制示例指令）' : 'How to Use (Click to Copy Prompt)'}
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {scenarios.map((sc) => {
            const Icon = sc.icon;
            const copied = copiedId === sc.id;
            return (
              <button
                key={sc.id}
                type="button"
                onClick={() => void copyPrompt(sc.id, sc.prompt)}
                className="group flex items-start justify-between gap-2 rounded-2xl border border-slate-200/85 bg-white p-3 text-left transition hover:border-sky-300 hover:bg-sky-50/30"
              >
                <div className="flex min-w-0 items-start gap-2.5">
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 transition group-hover:bg-sky-100 group-hover:text-sky-700">
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900">{sc.title}</div>
                    <div className="mt-0.5 text-[11px] leading-relaxed text-slate-500">{sc.desc}</div>
                  </div>
                </div>
                <span className="shrink-0 rounded-md p-1 text-slate-400 group-hover:text-sky-600">
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
