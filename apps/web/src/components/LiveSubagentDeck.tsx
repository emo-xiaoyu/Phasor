import type {
  EventNode,
  Run,
  SubagentTraceEntry,
  SubagentTraceStep,
  Task
} from '@phasor/protocol';
import {
  ArrowUpRight,
  Bot,
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FilePenLine,
  FileText,
  GitFork,
  Loader2,
  MessageSquare,
  Search,
  Terminal,
  Users,
  Wrench
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { useI18n } from '../i18n';
import {
  type SubagentWorkerState,
  summarizeLatestAgentActivity
} from '../lib/subagent-tracker';
import { usePhasorStore } from '../store';
import { AgentBrandIcon } from './AgentBrandIcon';

function formatElapsed(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function shortFileLabel(filePath: string): string {
  const normalized = filePath.replace(/\\/g, '/');
  const parts = normalized.split('/').filter(Boolean);
  if (parts.length <= 2) return normalized;
  return parts.slice(-2).join('/');
}

function StepIcon({ kind }: { kind: SubagentTraceStep['kind'] }) {
  switch (kind) {
    case 'thought':
      return <Brain className="mt-0.5 h-3 w-3 shrink-0 text-violet-500" />;
    case 'read':
      return <FileText className="mt-0.5 h-3 w-3 shrink-0 text-sky-600" />;
    case 'edit':
      return <FilePenLine className="mt-0.5 h-3 w-3 shrink-0 text-amber-600" />;
    case 'search':
      return <Search className="mt-0.5 h-3 w-3 shrink-0 text-indigo-500" />;
    case 'command':
      return <Terminal className="mt-0.5 h-3 w-3 shrink-0 text-slate-600" />;
    case 'message':
      return <MessageSquare className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600" />;
    default:
      return <Wrench className="mt-0.5 h-3 w-3 shrink-0 text-slate-500" />;
  }
}

function stepKindLabel(kind: SubagentTraceStep['kind'], isZh: boolean): string {
  switch (kind) {
    case 'thought':
      return isZh ? '思考' : 'Thought';
    case 'read':
      return isZh ? '读取' : 'Read';
    case 'edit':
      return isZh ? '修改' : 'Edit';
    case 'search':
      return isZh ? '搜索' : 'Search';
    case 'command':
      return isZh ? '命令' : 'Run';
    case 'message':
      return isZh ? '汇报' : 'Report';
    default:
      return isZh ? '工具' : 'Tool';
  }
}

function matchTraceForWorker(
  worker: SubagentWorkerState,
  workerIndex: number,
  traces: SubagentTraceEntry[],
  usedConvIds: Set<string>
): SubagentTraceEntry | undefined {
  if (worker.callId) {
    const exactCall = traces.find(
      (t) => !usedConvIds.has(t.conversationId) && t.conversationId === worker.callId
    );
    if (exactCall) {
      usedConvIds.add(exactCall.conversationId);
      return exactCall;
    }
  }
  if (worker.threadIds && worker.threadIds.length > 0) {
    const byThread = traces.find(
      (t) => !usedConvIds.has(t.conversationId) && worker.threadIds!.includes(t.conversationId)
    );
    if (byThread) {
      usedConvIds.add(byThread.conversationId);
      return byThread;
    }
  }
  const byCallId = traces.find(
    (t) => !usedConvIds.has(t.conversationId) && worker.id.includes(t.conversationId)
  );
  if (byCallId) {
    usedConvIds.add(byCallId.conversationId);
    return byCallId;
  }
  const normRole = worker.role.trim().toLowerCase();
  const exactRole = traces.find(
    (t) => !usedConvIds.has(t.conversationId) && t.role.trim().toLowerCase() === normRole
  );
  if (exactRole) {
    usedConvIds.add(exactRole.conversationId);
    return exactRole;
  }
  const fallback = traces[workerIndex];
  if (fallback && !usedConvIds.has(fallback.conversationId)) {
    usedConvIds.add(fallback.conversationId);
    return fallback;
  }
  return undefined;
}

export function LiveSubagentDeck({
  taskId,
  workers,
  isTurnActive
}: {
  taskId: string;
  workers: SubagentWorkerState[];
  isTurnActive: boolean;
}) {
  const { locale } = useI18n();
  const isZh = locale === 'zh';
  const openFileInInspector = usePhasorStore((s) => s.openFileInInspector);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [showPromptIds, setShowPromptIds] = useState<Record<string, boolean>>({});
  const [traces, setTraces] = useState<SubagentTraceEntry[]>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const runningCount = workers.filter((w) => w.status === 'running').length;

  useEffect(() => {
    if (!isTurnActive || runningCount === 0) return;
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [isTurnActive, runningCount]);

  // Fetch live and historical subagent execution steps from daemon
  useEffect(() => {
    if (!taskId || workers.length === 0) return;
    let cancelled = false;

    const loadTraces = async () => {
      try {
        const res = await api.getSubagentTraces(taskId);
        if (!cancelled && Array.isArray(res.traces)) {
          setTraces(res.traces);
        }
      } catch {
        // Ignore transient network errors while daemon is busy
      }
    };

    void loadTraces();
    if (!isTurnActive) return;

    const interval = setInterval(() => {
      void loadTraces();
    }, 2000);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [taskId, workers.length, isTurnActive]);

  const workerTraces = useMemo(() => {
    const used = new Set<string>();
    return workers.map((w, idx) => matchTraceForWorker(w, idx, traces, used));
  }, [workers, traces]);

  if (workers.length === 0) return null;

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const togglePrompt = (id: string) => {
    setShowPromptIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="my-2 rounded-2xl border border-sky-200/80 bg-gradient-to-br from-sky-50/60 via-white to-indigo-50/40 p-3 shadow-2xs">
      <div className="mb-2 flex items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-1.5 font-semibold text-slate-800">
          <Users className="h-3.5 w-3.5 text-sky-600" />
          <span>
            {isZh
              ? runningCount > 0
                ? `并行子智能体工作中（${runningCount} 运行中 / 共 ${workers.length} 个）`
                : `子智能体协作已完成（共 ${workers.length} 个）`
              : runningCount > 0
                ? `Parallel Subagents Working (${runningCount} running / ${workers.length} total)`
                : `Subagents Completed (${workers.length})`}
          </span>
        </div>
        {runningCount > 0 && (
          <span className="inline-flex items-center gap-1 rounded-full bg-sky-100/90 px-2 py-0.5 text-[10px] font-semibold text-sky-700">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-sky-500" />
            {isZh ? '实时追踪' : 'Live Trace'}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {workers.map((w, idx) => {
          const trace = workerTraces[idx];
          const steps = trace?.steps ?? [];
          const isRunning = w.status === 'running' && isTurnActive;
          const elapsed = isRunning
            ? Math.max(0, nowMs - w.startedAtMs)
            : w.finishedAtMs
              ? Math.max(0, w.finishedAtMs - w.startedAtMs)
              : 0;
          const isOpen = Boolean(expandedIds[w.id]);
          const isPromptOpen = Boolean(showPromptIds[w.id]);

          const readCount = steps.filter((s) => s.kind === 'read').length;
          const editCount = steps.filter((s) => s.kind === 'edit').length;
          const thoughtCount = steps.filter((s) => s.kind === 'thought').length;
          const cmdToolCount = steps.filter(
            (s) => s.kind === 'command' || s.kind === 'search' || s.kind === 'tool'
          ).length;
          const latestStep = steps.length > 0 ? steps[steps.length - 1] : null;

          return (
            <div
              key={w.id}
              className={`rounded-xl border px-2.5 py-2 transition ${
                isRunning
                  ? 'border-sky-300/80 bg-white shadow-2xs'
                  : 'border-slate-200/80 bg-white/85'
              }`}
            >
              <button
                type="button"
                onClick={() => toggleExpand(w.id)}
                className="flex w-full items-start justify-between gap-2 text-left"
              >
                <div className="flex min-w-0 items-start gap-2">
                  {isRunning ? (
                    <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-sky-600" />
                  ) : (
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                  )}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-[11.5px] font-semibold text-slate-900">
                        {w.role}
                      </span>
                      {w.typeName && w.typeName.toLowerCase() !== w.role.toLowerCase() && (
                        <span className="rounded bg-slate-100 px-1.5 py-0 font-mono text-[9.5px] text-slate-500">
                          {w.typeName}
                        </span>
                      )}
                      {steps.length > 0 && (
                        <span className="rounded-full bg-sky-50 px-1.5 py-0 font-mono text-[9.5px] text-sky-700">
                          {isZh ? `${steps.length} 步` : `${steps.length} steps`}
                        </span>
                      )}
                    </div>
                    {!isOpen && latestStep ? (
                      <div className="mt-0.5 flex items-center gap-1 text-[10.5px] text-slate-600">
                        <StepIcon kind={latestStep.kind} />
                        <span className="truncate">
                          {stepKindLabel(latestStep.kind, isZh)}：
                          {latestStep.filePath
                            ? shortFileLabel(latestStep.filePath)
                            : latestStep.title}
                        </span>
                      </div>
                    ) : !isOpen && w.prompt ? (
                      <div className="mt-0.5 line-clamp-1 text-[10.5px] text-slate-500">
                        {w.prompt}
                      </div>
                    ) : null}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {elapsed > 0 && (
                    <span className="font-mono text-[10px] text-slate-400">
                      {formatElapsed(elapsed)}
                    </span>
                  )}
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[9.5px] font-medium ${
                      isRunning
                        ? 'bg-sky-50 text-sky-700'
                        : 'bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    {isRunning
                      ? isZh
                        ? '工作中'
                        : 'Working'
                      : isZh
                        ? '已完成'
                        : 'Done'}
                  </span>
                  {isOpen ? (
                    <ChevronDown className="h-3 w-3 text-slate-400" />
                  ) : (
                    <ChevronRight className="h-3 w-3 text-slate-400" />
                  )}
                </div>
              </button>

              {isOpen && (
                <div className="mt-2 space-y-2 border-t border-slate-100 pt-2 text-[10.5px] text-slate-600">
                  {/* Execution summary chips */}
                  {steps.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[9.5px]">
                      {thoughtCount > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-violet-50 px-1.5 py-0.5 font-medium text-violet-700">
                          <Brain className="h-2.5 w-2.5" />
                          {isZh ? `思考 ${thoughtCount}` : `Thoughts ${thoughtCount}`}
                        </span>
                      )}
                      {readCount > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-sky-50 px-1.5 py-0.5 font-medium text-sky-700">
                          <FileText className="h-2.5 w-2.5" />
                          {isZh ? `读文件 ${readCount}` : `Read ${readCount}`}
                        </span>
                      )}
                      {editCount > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-1.5 py-0.5 font-medium text-amber-700">
                          <FilePenLine className="h-2.5 w-2.5" />
                          {isZh ? `改文件 ${editCount}` : `Edited ${editCount}`}
                        </span>
                      )}
                      {cmdToolCount > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 font-medium text-slate-700">
                          <Terminal className="h-2.5 w-2.5" />
                          {isZh ? `工具/命令 ${cmdToolCount}` : `Tools ${cmdToolCount}`}
                        </span>
                      )}
                      {trace?.outputTokens != null && (
                        <span className="ml-auto font-mono text-[9.5px] text-slate-400">
                          {trace.outputTokens.toLocaleString()} tok
                        </span>
                      )}
                    </div>
                  )}

                  {/* Live & historical execution trace timeline */}
                  {steps.length > 0 ? (
                    <div className="max-h-64 space-y-1 overflow-y-auto rounded-lg border border-slate-100 bg-slate-50/70 p-2">
                      {steps.map((step) => (
                        <div
                          key={step.id}
                          className="flex items-start gap-1.5 rounded-md px-1.5 py-1 hover:bg-white/90"
                        >
                          <StepIcon kind={step.kind} />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="shrink-0 text-[9.5px] font-semibold text-slate-500">
                                {stepKindLabel(step.kind, isZh)}
                              </span>
                              {step.filePath ? (
                                <button
                                  type="button"
                                  onClick={() => void openFileInInspector(taskId, step.filePath!)}
                                  title={step.filePath}
                                  className="truncate font-mono text-[10px] font-medium text-sky-700 underline-offset-2 hover:underline"
                                >
                                  {shortFileLabel(step.filePath)}
                                </button>
                              ) : (
                                <span className="truncate text-[10px] text-slate-700">
                                  {step.title}
                                </span>
                              )}
                            </div>
                            {step.kind === 'thought' && step.detail && (
                              <div className="mt-0.5 line-clamp-3 whitespace-pre-wrap text-[10px] leading-relaxed text-slate-500">
                                {step.detail}
                              </div>
                            )}
                            {step.kind === 'command' && step.detail && (
                              <div className="mt-0.5 truncate rounded bg-slate-100/90 px-1.5 py-0.5 font-mono text-[9.5px] text-slate-700">
                                {step.detail}
                              </div>
                            )}
                            {step.kind === 'message' && step.detail && (
                              <div className="mt-0.5 line-clamp-4 whitespace-pre-wrap rounded bg-emerald-50/70 px-1.5 py-1 text-[10px] text-emerald-900">
                                {step.detail}
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-lg bg-slate-50 px-2.5 py-2 text-[10px] text-slate-400">
                      {isRunning
                        ? isZh
                          ? '正在等待子智能体输出执行步骤...'
                          : 'Waiting for subagent execution steps...'
                        : isZh
                          ? '该子智能体未记录可读取的本地轨迹步骤。'
                          : 'No local trace steps recorded for this subagent.'}
                    </div>
                  )}

                  {/* Collapsible assigned prompt */}
                  {w.prompt && (
                    <div>
                      <button
                        type="button"
                        onClick={() => togglePrompt(w.id)}
                        className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-500 hover:text-slate-700"
                      >
                        {isPromptOpen ? (
                          <ChevronDown className="h-3 w-3" />
                        ) : (
                          <ChevronRight className="h-3 w-3" />
                        )}
                        <span>{isZh ? '查看分配任务' : 'Show Assigned Prompt'}</span>
                      </button>
                      {isPromptOpen && (
                        <div className="mt-1 max-h-40 overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-2 font-mono text-[10px] text-slate-700">
                          {w.prompt.slice(0, 800)}
                        </div>
                      )}
                    </div>
                  )}

                  {w.resultPreview && (
                    <div>
                      <div className="font-semibold text-emerald-700">
                        {isZh ? '回报摘要：' : 'Report Summary:'}
                      </div>
                      <div className="mt-0.5 whitespace-pre-wrap break-words rounded-lg bg-emerald-50/60 p-2 text-[10px] text-emerald-900">
                        {w.resultPreview}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function DispatchedAgentsBanner({
  coordinatorTask = null,
  currentTaskId = null,
  childTasks,
  runsByTask,
  nodesByTask,
  hydratedTaskIds,
  onSelectTask
}: {
  coordinatorTask?: Task | null;
  currentTaskId?: string | null;
  childTasks: Task[];
  runsByTask: Record<string, Run[]>;
  nodesByTask: Record<string, EventNode[]>;
  hydratedTaskIds?: Record<string, boolean>;
  onSelectTask: (taskId: string) => void;
}) {
  const { locale } = useI18n();
  const isZh = locale === 'zh';

  if (!coordinatorTask && childTasks.length === 0) return null;

  const displayTasks: Array<{ task: Task; isCoordinator: boolean }> = coordinatorTask
    ? [
        { task: coordinatorTask, isCoordinator: true },
        ...childTasks.map((ct) => ({ task: ct, isCoordinator: false }))
      ]
    : childTasks.map((ct) => ({ task: ct, isCoordinator: false }));

  const runningCount = displayTasks.filter(({ task: item }) => {
    const itemRuns = runsByTask[item.id] ?? [];
    return (
      itemRuns.some((r) => r.status === 'running' || r.status === 'queued') ||
      (itemRuns.length === 0 && item.status === 'running')
    );
  }).length;

  return (
    <div className="border-b border-slate-200/80 bg-gradient-to-r from-violet-50/60 via-white to-sky-50/50 px-4 py-2.5">
      <div className="mb-1.5 flex items-center justify-between text-[11px]">
        <div className="flex items-center gap-1.5 font-semibold text-slate-800">
          <GitFork className="h-3.5 w-3.5 text-violet-600" />
          <span>
            {coordinatorTask
              ? isZh
                ? `协作主控与子主题（${runningCount} 运行中 / 主控 + ${childTasks.length} 个子主题）`
                : `Coordinator & Sub-Topics (${runningCount} active / Coordinator + ${childTasks.length} sub-topics)`
              : isZh
                ? `已派发协作 Agent / 子主题（${runningCount} 运行中 / 共 ${childTasks.length} 个）`
                : `Dispatched Agents & Sub-Topics (${runningCount} active / ${childTasks.length} total)`}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {displayTasks.map(({ task: ct, isCoordinator }) => {
          const runs = runsByTask[ct.id] ?? [];
          const activeRun = runs.find((r) => r.status === 'running' || r.status === 'queued');
          const latestRun = runs[runs.length - 1];
          const nodes = nodesByTask[ct.id] ?? [];
          const isHydrated = hydratedTaskIds ? Boolean(hydratedTaskIds[ct.id]) : undefined;
          const activity = summarizeLatestAgentActivity(nodes, isZh, {
            latestRun,
            taskStatus: ct.status,
            hydrated: isHydrated
          });
          const isRunning = Boolean(activeRun) || (!latestRun && ct.status === 'running');
          const isRateLimited = !isRunning && latestRun?.status === 'rate_limited';
          const isFailed =
            !isRunning &&
            !isRateLimited &&
            (latestRun?.status === 'failed' || (!latestRun && ct.status === 'failed'));
          const isCancelled = !isRunning && !isRateLimited && !isFailed && latestRun?.status === 'cancelled';
          const isPending =
            !isRunning &&
            !isRateLimited &&
            !isFailed &&
            !isCancelled &&
            !latestRun &&
            (ct.status === 'todo' || ct.status === 'planning');
          const isCurrent = Boolean(currentTaskId && ct.id === currentTaskId);

          return (
            <button
              key={ct.id}
              type="button"
              onClick={() => onSelectTask(ct.id)}
              className={`group flex flex-col justify-between rounded-xl border px-3 py-2 text-left transition ${
                isCurrent
                  ? 'border-sky-400 bg-sky-50/60 shadow-2xs ring-1 ring-sky-200/80'
                  : isCoordinator
                    ? 'border-indigo-200/90 bg-indigo-50/40 shadow-2xs hover:border-indigo-400 hover:bg-white'
                    : isRunning
                      ? 'border-violet-300/90 bg-white shadow-2xs hover:border-violet-400'
                      : 'border-slate-200/80 bg-white/85 hover:border-sky-300 hover:bg-white'
              }`}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <AgentBrandIcon agentId={ct.activeAgentId} size={14} />
                  <span className="truncate text-[11.5px] font-semibold text-slate-900">
                    {ct.title}
                  </span>
                  {isCoordinator && (
                    <span className="shrink-0 rounded-full bg-indigo-100/90 px-1.5 py-0.2 text-[9px] font-semibold text-indigo-700">
                      {isZh ? '主控' : 'Lead'}
                    </span>
                  )}
                  {isCurrent && (
                    <span className="shrink-0 rounded-full bg-sky-100 px-1.5 py-0.2 text-[9px] font-semibold text-sky-700">
                      {isZh ? '当前' : 'Current'}
                    </span>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9.5px] font-semibold ${
                      isRunning
                        ? 'bg-sky-50 text-sky-700'
                        : isRateLimited
                          ? 'bg-amber-50 text-amber-700'
                          : isFailed
                            ? 'bg-rose-50 text-rose-700'
                            : isCancelled || isPending
                              ? 'bg-slate-100 text-slate-600'
                              : 'bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    {isRunning && <Loader2 className="h-2.5 w-2.5 animate-spin" />}
                    {!isRunning && !isRateLimited && !isFailed && !isCancelled && !isPending && (
                      <Bot className="h-2.5 w-2.5" />
                    )}
                    {isRunning
                      ? isZh
                        ? '工作中'
                        : 'Working'
                      : isRateLimited
                        ? isZh
                          ? '限流'
                          : 'Rate Limited'
                        : isFailed
                          ? isZh
                            ? '异常'
                            : 'Failed'
                          : isCancelled
                            ? isZh
                              ? '已取消'
                              : 'Cancelled'
                            : isPending
                              ? isZh
                                ? '待开始'
                                : 'Pending'
                              : isZh
                                ? '已完成'
                                : 'Done'}
                  </span>
                  {!isCurrent && (
                    <ArrowUpRight className="h-3 w-3 text-slate-400 transition group-hover:text-sky-600" />
                  )}
                </div>
              </div>

              <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-slate-500">
                <span
                  className={`truncate ${
                    isFailed || isRateLimited ? 'text-rose-600/90' : ''
                  }`}
                >
                  {activity}
                </span>
                <span className="shrink-0 font-mono text-[9.5px] text-slate-400">
                  {ct.activeAgentId}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
