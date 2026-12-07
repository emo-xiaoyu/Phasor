import type { EventNode, Run, Task } from '@phasor/protocol';
import {
  ArrowUpRight,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  GitFork,
  Loader2,
  Users
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useI18n } from '../i18n';
import {
  type SubagentWorkerState,
  summarizeLatestAgentActivity
} from '../lib/subagent-tracker';
import { AgentBrandIcon } from './AgentBrandIcon';

function formatElapsed(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function LiveSubagentDeck({
  workers,
  isTurnActive
}: {
  workers: SubagentWorkerState[];
  isTurnActive: boolean;
}) {
  const { locale } = useI18n();
  const isZh = locale === 'zh';
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [nowMs, setNowMs] = useState(() => Date.now());

  const runningCount = workers.filter((w) => w.status === 'running').length;

  useEffect(() => {
    if (!isTurnActive || runningCount === 0) return;
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [isTurnActive, runningCount]);

  if (workers.length === 0) return null;

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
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
            {isZh ? '实时并行' : 'Live'}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {workers.map((w) => {
          const isRunning = w.status === 'running' && isTurnActive;
          const elapsed = isRunning
            ? Math.max(0, nowMs - w.startedAtMs)
            : w.finishedAtMs
              ? Math.max(0, w.finishedAtMs - w.startedAtMs)
              : 0;
          const isOpen = Boolean(expandedIds[w.id]);

          return (
            <div
              key={w.id}
              className={`rounded-xl border px-2.5 py-2 transition ${
                isRunning
                  ? 'border-sky-300/80 bg-white shadow-2xs'
                  : 'border-slate-200/80 bg-white/80'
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
                    </div>
                    {!isOpen && w.prompt && (
                      <div className="mt-0.5 line-clamp-1 text-[10.5px] text-slate-500">
                        {w.prompt}
                      </div>
                    )}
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
                <div className="mt-2 space-y-1.5 border-t border-slate-100 pt-2 text-[10.5px] text-slate-600">
                  {w.prompt && (
                    <div>
                      <div className="font-semibold text-slate-500">
                        {isZh ? '分配任务：' : 'Assigned Prompt:'}
                      </div>
                      <div className="mt-0.5 whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-2 font-mono text-[10px] text-slate-700">
                        {w.prompt.slice(0, 600)}
                      </div>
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
  childTasks,
  runsByTask,
  nodesByTask,
  onSelectTask
}: {
  childTasks: Task[];
  runsByTask: Record<string, Run[]>;
  nodesByTask: Record<string, EventNode[]>;
  onSelectTask: (taskId: string) => void;
}) {
  const { locale } = useI18n();
  const isZh = locale === 'zh';

  if (childTasks.length === 0) return null;

  const runningChildren = childTasks.filter((ct) =>
    (runsByTask[ct.id] ?? []).some((r) => r.status === 'running')
  );

  return (
    <div className="border-b border-slate-200/80 bg-gradient-to-r from-violet-50/60 via-white to-sky-50/50 px-4 py-2.5">
      <div className="mb-1.5 flex items-center justify-between text-[11px]">
        <div className="flex items-center gap-1.5 font-semibold text-slate-800">
          <GitFork className="h-3.5 w-3.5 text-violet-600" />
          <span>
            {isZh
              ? `已派发协作 Agent / 子话题（${runningChildren.length} 运行中 / 共 ${childTasks.length} 个）`
              : `Dispatched Agents & Sub-Topics (${runningChildren.length} active / ${childTasks.length} total)`}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {childTasks.map((ct) => {
          const runs = runsByTask[ct.id] ?? [];
          const activeRun = runs.find((r) => r.status === 'running');
          const latestRun = runs[runs.length - 1];
          const nodes = nodesByTask[ct.id] ?? [];
          const activity = summarizeLatestAgentActivity(nodes, isZh);
          const isRunning = Boolean(activeRun);
          const isFailed = !isRunning && latestRun?.status === 'failed';

          return (
            <button
              key={ct.id}
              type="button"
              onClick={() => onSelectTask(ct.id)}
              className={`group flex flex-col justify-between rounded-xl border px-3 py-2 text-left transition ${
                isRunning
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
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9.5px] font-semibold ${
                      isRunning
                        ? 'bg-sky-50 text-sky-700'
                        : isFailed
                          ? 'bg-rose-50 text-rose-700'
                          : 'bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    {isRunning && <Loader2 className="h-2.5 w-2.5 animate-spin" />}
                    {!isRunning && !isFailed && <Bot className="h-2.5 w-2.5" />}
                    {isRunning
                      ? isZh
                        ? '工作中'
                        : 'Working'
                      : isFailed
                        ? isZh
                          ? '异常'
                          : 'Failed'
                        : isZh
                          ? '已完成'
                          : 'Done'}
                  </span>
                  <ArrowUpRight className="h-3 w-3 text-slate-400 transition group-hover:text-sky-600" />
                </div>
              </div>

              <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-slate-500">
                <span className="truncate">{activity}</span>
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
