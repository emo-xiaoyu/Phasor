import type { EventNode, Run, SubagentTraceEntry, SubagentTraceStep, Task } from '@phasor/protocol';
import {
  ArrowUpRight,
  Bot,
  Brain,
  Check,
  ChevronDown,
  FilePenLine,
  FileText,
  GitFork,
  Loader2,
  MessageSquare,
  Search,
  SquareTerminal,
  Terminal,
  Wrench
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { useI18n } from '../i18n';
import {
  resolveSubagentConsoleSelection,
  type SubagentWorkerState,
  summarizeLatestAgentActivity,
  summarizeSubagentSteps
} from '../lib/subagent-tracker';
import { type OpenFileOptions, usePhasorStore } from '../store';
import { AgentBrandIcon } from './AgentBrandIcon';
import { SmoothCollapse } from './ui/SmoothCollapse';

function formatElapsed(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatStepFileLabel(filePath: string, worktreePath?: string): string {
  let clean = filePath.trim().replace(/^file:\/\//i, '');
  if (/^\/[a-zA-Z]:\//.test(clean)) {
    clean = clean.slice(1);
  }
  const normalized = clean.replace(/\\/g, '/');
  if (worktreePath) {
    const normWt = worktreePath.replace(/\\/g, '/').replace(/\/+$/, '');
    if (normalized.toLowerCase().startsWith(`${normWt.toLowerCase()}/`)) {
      return normalized.slice(normWt.length + 1);
    }
  }
  const parts = normalized.split('/').filter(Boolean);
  if (parts.length <= 2) return normalized;
  return parts.slice(-2).join('/');
}

function StepIcon({ kind }: { kind: SubagentTraceStep['kind'] }) {
  const traceIconPreset = usePhasorStore(
    (s) => s.settings.general?.traceIconPreset ?? 'porcelain-mono'
  );
  switch (kind) {
    case 'thought':
      return <Brain className="h-2.5 w-2.5 shrink-0 text-violet-500" />;
    case 'read':
      return <FileText className="h-2.5 w-2.5 shrink-0 text-sky-600" />;
    case 'edit':
      return <FilePenLine className="h-2.5 w-2.5 shrink-0 text-amber-600" />;
    case 'search':
      return <Search className="h-2.5 w-2.5 shrink-0 text-indigo-500" />;
    case 'command':
      return traceIconPreset === 'classic-minimal' ? (
        <Terminal className="h-2.5 w-2.5 shrink-0 text-slate-600" />
      ) : (
        <SquareTerminal className="h-2.5 w-2.5 shrink-0 text-slate-600" />
      );
    case 'message':
      return <MessageSquare className="h-2.5 w-2.5 shrink-0 text-emerald-600" />;
    default:
      return <Wrench className="h-2.5 w-2.5 shrink-0 text-slate-500" />;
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

type ConsoleSubTab = 'trace' | 'prompt' | 'report';

export function LiveSubagentDeck({
  taskId,
  workers,
  isTurnActive,
  worktreePath,
  onOpenFile
}: {
  taskId: string;
  workers: SubagentWorkerState[];
  isTurnActive: boolean;
  worktreePath?: string;
  onOpenFile?: (filePath: string, options?: OpenFileOptions) => void;
}) {
  const { t } = useI18n();
  const sc = t.subagentConsole;
  const openFileInInspector = usePhasorStore((s) => s.openFileInInspector);

  const runningCount = workers.filter((w) => w.status === 'running' && isTurnActive).length;
  const hasRunning = runningCount > 0;

  const [selectedId, setSelectedId] = useState<string | null>(() =>
    resolveSubagentConsoleSelection(workers, null, isTurnActive, false)
  );
  const [collapsed, setCollapsed] = useState<boolean>(() => !hasRunning);
  const [subTab, setSubTab] = useState<ConsoleSubTab>('trace');
  const [traces, setTraces] = useState<SubagentTraceEntry[]>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const userInteractedRef = useRef(false);
  const prevHasRunningRef = useRef(hasRunning);
  const timelineScrollRef = useRef<HTMLDivElement>(null);
  const pinnedBottomRef = useRef(true);

  // Sync selected worker & smooth lifecycle collapse when turn transitions
  useEffect(() => {
    setSelectedId((prev) =>
      resolveSubagentConsoleSelection(workers, prev, isTurnActive, userInteractedRef.current)
    );
  }, [workers, isTurnActive]);

  useEffect(() => {
    const wasRunning = prevHasRunningRef.current;
    prevHasRunningRef.current = hasRunning;
    if (!userInteractedRef.current) {
      if (!wasRunning && hasRunning) {
        setCollapsed(false);
      } else if (wasRunning && !hasRunning) {
        setCollapsed(true);
      }
    }
  }, [hasRunning]);

  useEffect(() => {
    if (!hasRunning) return;
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [hasRunning]);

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

  const activeIdx = useMemo(() => {
    if (workers.length === 0) return -1;
    const idx = selectedId ? workers.findIndex((w) => w.id === selectedId) : -1;
    return Math.max(idx, 0);
  }, [workers, selectedId]);

  const activeWorker = activeIdx >= 0 ? workers[activeIdx] : null;
  const activeTrace = activeIdx >= 0 ? workerTraces[activeIdx] : undefined;
  const activeSteps = activeTrace?.steps ?? [];

  // Auto-follow bottom of live timeline when active worker emits new steps
  useEffect(() => {
    if (collapsed || subTab !== 'trace' || !activeWorker || activeWorker.status !== 'running') {
      return;
    }
    const el = timelineScrollRef.current;
    if (el && pinnedBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [activeSteps.length, collapsed, subTab, activeWorker?.id, activeWorker?.status]);

  if (workers.length === 0 || !activeWorker) return null;

  const totalSteps = workerTraces.reduce((acc, tr) => acc + (tr?.steps?.length ?? 0), 0);

  const stepKindLabel = (kind: SubagentTraceStep['kind']): string => {
    switch (kind) {
      case 'thought':
        return sc.stepThought;
      case 'read':
        return sc.stepRead;
      case 'edit':
        return sc.stepEdit;
      case 'search':
        return sc.stepSearch;
      case 'command':
        return sc.stepCommand;
      case 'message':
        return sc.stepMessage;
      default:
        return sc.stepTool;
    }
  };

  const handleOpenStepFile = (filePath: string) => {
    if (onOpenFile) {
      onOpenFile(filePath);
    } else {
      void openFileInInspector(taskId, filePath);
    }
  };

  const handleSelectPill = (workerId: string) => {
    userInteractedRef.current = true;
    if (!collapsed && activeWorker.id === workerId) {
      setCollapsed(true);
    } else {
      setSelectedId(workerId);
      setCollapsed(false);
    }
  };

  const handleToggleCollapse = () => {
    userInteractedRef.current = true;
    setCollapsed((prev) => !prev);
  };

  const isActiveRunning = activeWorker.status === 'running' && isTurnActive;
  const activeElapsed = isActiveRunning
    ? Math.max(0, nowMs - activeWorker.startedAtMs)
    : activeWorker.finishedAtMs
      ? Math.max(0, activeWorker.finishedAtMs - activeWorker.startedAtMs)
      : 0;

  const hasPrompt = Boolean(activeWorker.prompt.trim());
  const hasReport = Boolean(activeWorker.resultPreview?.trim());
  const effectiveSubTab: ConsoleSubTab =
    subTab === 'prompt' && !hasPrompt
      ? 'trace'
      : subTab === 'report' && !hasReport
        ? 'trace'
        : subTab;

  const stepCounts = summarizeSubagentSteps(activeSteps);
  const statTokens: string[] = [];
  if (stepCounts.thought > 0) {
    statTokens.push(sc.statThought.replace('{n}', String(stepCounts.thought)));
  }
  if (stepCounts.read > 0) {
    statTokens.push(sc.statRead.replace('{n}', String(stepCounts.read)));
  }
  if (stepCounts.edit > 0) {
    statTokens.push(sc.statEdit.replace('{n}', String(stepCounts.edit)));
  }
  if (stepCounts.command > 0) {
    statTokens.push(sc.statCommand.replace('{n}', String(stepCounts.command)));
  }

  const hasMessageStep = activeSteps.some((s) => s.kind === 'message');

  return (
    <div
      className={`my-2 overflow-hidden rounded-2xl border bg-white shadow-2xs transition-colors ${
        hasRunning ? 'border-sky-200/90' : 'border-slate-200/85'
      }`}
    >
      {/* Signature recessed optical laser hairline while any subagent is running */}
      {hasRunning && (
        <div
          aria-hidden="true"
          className="pointer-events-none relative h-[2px] w-full shrink-0 overflow-hidden bg-sky-100/80"
        >
          <span className="phasor-delegation-top-laser absolute inset-y-0 left-0 w-[40%] rounded-full" />
        </div>
      )}

      {/* Top Horizontal Worker Pill Strip */}
      <div
        className={`flex items-center justify-between gap-2 bg-slate-50/75 px-3 py-2 ${
          collapsed ? '' : 'border-b border-slate-200/70'
        }`}
      >
        <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <span className="inline-flex shrink-0 items-center gap-1 pr-1 text-[11.5px] font-semibold text-slate-500">
            <GitFork
              className={`h-3.5 w-3.5 shrink-0 ${hasRunning ? 'text-sky-600' : 'text-slate-400'}`}
            />
            <span>{sc.pillPrefix}</span>
          </span>

          {workers.map((w, idx) => {
            const tr = workerTraces[idx];
            const count = tr?.steps?.length ?? 0;
            const isRun = w.status === 'running' && isTurnActive;
            const isSelected = !collapsed && w.id === activeWorker.id;
            return (
              <button
                key={w.id}
                type="button"
                onClick={() => handleSelectPill(w.id)}
                title={w.role}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition cursor-pointer ${
                  isSelected
                    ? 'border-sky-300/90 bg-white text-slate-900 shadow-2xs'
                    : 'border-slate-200/80 bg-transparent text-slate-600 hover:border-slate-300 hover:bg-white/75 hover:text-slate-900'
                }`}
              >
                {isRun ? (
                  <Loader2 className="h-3 w-3 shrink-0 animate-spin text-sky-600" />
                ) : (
                  <Check className="h-3 w-3 shrink-0 text-emerald-600" />
                )}
                <span className="max-w-[160px] truncate">{w.role}</span>
                {count > 0 && (
                  <span className="font-mono text-[10.5px] text-slate-400">{count}</span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {collapsed && (
            <span className="hidden items-center gap-1.5 font-mono text-[11px] text-slate-400 sm:inline-flex">
              <span>
                {hasRunning
                  ? sc.summaryRunning
                      .replace('{running}', String(runningCount))
                      .replace('{total}', String(workers.length))
                  : sc.summaryCompleted.replace('{total}', String(workers.length))}
              </span>
              {totalSteps > 0 && (
                <>
                  <span className="text-slate-300">·</span>
                  <span>{sc.stepsCount.replace('{n}', String(totalSteps))}</span>
                </>
              )}
            </span>
          )}
          <button
            type="button"
            onClick={handleToggleCollapse}
            aria-expanded={!collapsed}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-medium text-slate-500 transition hover:bg-slate-200/50 hover:text-slate-800 cursor-pointer"
          >
            <span>{collapsed ? sc.expand : sc.collapse}</span>
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform duration-200 ${
                collapsed ? '' : 'rotate-180'
              }`}
            />
          </button>
        </div>
      </div>

      {/* Shared Full-Width Focused Stage */}
      <SmoothCollapse open={!collapsed}>
        <div className="space-y-3 bg-white p-3.5">
          {/* Focused Worker Meta Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="truncate text-[13px] font-semibold text-slate-900">
                {activeWorker.role}
              </span>
              {activeWorker.typeName &&
                activeWorker.typeName.toLowerCase() !== activeWorker.role.toLowerCase() && (
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10.5px] text-slate-500">
                    {activeWorker.typeName}
                  </span>
                )}
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                  isActiveRunning
                    ? 'bg-sky-50 text-sky-700'
                    : 'bg-emerald-50 text-emerald-700'
                }`}
              >
                {isActiveRunning && (
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-sky-500" />
                )}
                <span>{isActiveRunning ? sc.runningLive : sc.completed}</span>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 text-[11px]">
              {(activeElapsed > 0 || activeTrace?.outputTokens != null) && (
                <span className="font-mono tabular-nums text-slate-400">
                  {activeElapsed > 0 ? formatElapsed(activeElapsed) : ''}
                  {activeElapsed > 0 && activeTrace?.outputTokens != null ? ' · ' : ''}
                  {activeTrace?.outputTokens != null
                    ? `${activeTrace.outputTokens.toLocaleString()} tok`
                    : ''}
                </span>
              )}

              {(hasPrompt || hasReport) && (
                <div className="inline-flex items-center rounded-lg border border-slate-200/80 bg-slate-50/80 p-0.5">
                  <button
                    type="button"
                    onClick={() => setSubTab('trace')}
                    className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition cursor-pointer ${
                      effectiveSubTab === 'trace'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {sc.tabSteps}
                    {activeSteps.length > 0 ? ` (${activeSteps.length})` : ''}
                  </button>
                  {hasPrompt && (
                    <button
                      type="button"
                      onClick={() => setSubTab('prompt')}
                      className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition cursor-pointer ${
                        effectiveSubTab === 'prompt'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      {sc.tabPrompt}
                    </button>
                  )}
                  {hasReport && (
                    <button
                      type="button"
                      onClick={() => setSubTab('report')}
                      className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition cursor-pointer ${
                        effectiveSubTab === 'report'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      {sc.tabReport}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Focused Worker Tab Body */}
          {effectiveSubTab === 'trace' && (
            <div className="space-y-3">
              {activeSteps.length > 0 ? (
                <div
                  ref={timelineScrollRef}
                  onScroll={() => {
                    const el = timelineScrollRef.current;
                    if (!el) return;
                    pinnedBottomRef.current =
                      el.scrollHeight - el.scrollTop - el.clientHeight < 28;
                  }}
                  className="max-h-64 overflow-y-auto pr-1"
                >
                  <div className="relative space-y-2 pl-5">
                    <div className="absolute top-2 bottom-2 left-[7px] w-px bg-slate-200/90" />
                    {activeSteps.map((step) => (
                      <div
                        key={step.id}
                        className="relative flex items-start gap-2 text-[11.5px] leading-relaxed"
                      >
                        <span className="absolute top-[3px] -left-[20px] flex h-4 w-4 items-center justify-center rounded-full border border-slate-200/90 bg-white">
                          <StepIcon kind={step.kind} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="shrink-0 font-medium text-slate-400">
                              {stepKindLabel(step.kind)}
                            </span>
                            {step.filePath ? (
                              <button
                                type="button"
                                onClick={() => handleOpenStepFile(step.filePath!)}
                                title={step.filePath}
                                className="truncate font-mono text-[11.5px] font-medium text-sky-700 underline-offset-2 hover:underline cursor-pointer text-left"
                              >
                                {formatStepFileLabel(step.filePath, worktreePath)}
                              </button>
                            ) : (
                              <span className="truncate text-slate-800">{step.title}</span>
                            )}
                          </div>
                          {step.kind === 'thought' && step.detail && (
                            <div className="mt-0.5 line-clamp-3 whitespace-pre-wrap text-[11px] leading-relaxed text-slate-500">
                              {step.detail}
                            </div>
                          )}
                          {step.kind === 'command' && step.detail && (
                            <div className="mt-1 truncate rounded-md bg-slate-100/85 px-2 py-1 font-mono text-[11px] text-slate-700">
                              $ {step.detail}
                            </div>
                          )}
                          {step.kind === 'message' && step.detail && (
                            <div className="mt-1 line-clamp-4 whitespace-pre-wrap rounded-lg border border-emerald-200/70 bg-emerald-50/55 px-2.5 py-1.5 text-[11px] leading-relaxed text-emerald-900">
                              {step.detail}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : isActiveRunning ? (
                <div className="space-y-2 rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-2.5 text-[11.5px]">
                  <div className="flex items-center gap-2">
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-sky-600" />
                    <span className="font-medium phasor-shimmer-text">{sc.waitingSteps}</span>
                  </div>
                  {hasPrompt && (
                    <p className="line-clamp-2 whitespace-pre-wrap pl-5.5 text-[11px] leading-relaxed text-slate-500">
                      {activeWorker.prompt}
                    </p>
                  )}
                </div>
              ) : hasReport ? (
                <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/50 px-3 py-2.5 text-[11.5px] leading-relaxed text-emerald-900 whitespace-pre-wrap break-words">
                  {activeWorker.resultPreview}
                </div>
              ) : (
                <div className="rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-2.5 text-[11.5px] text-slate-400">
                  {sc.noTraceRecorded}
                </div>
              )}

              {/* Compact inline report callout when finished with steps and no message step yet */}
              {!isActiveRunning && activeSteps.length > 0 && hasReport && !hasMessageStep && (
                <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/45 px-3 py-2 text-[11px] leading-relaxed text-emerald-900">
                  <span className="mr-1.5 font-semibold text-emerald-700">
                    {sc.reportSummaryLabel}:
                  </span>
                  <span className="whitespace-pre-wrap break-words">
                    {activeWorker.resultPreview}
                  </span>
                </div>
              )}

              {/* Bottom Micro-Telemetry Footer */}
              {statTokens.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-slate-100 pt-2 font-mono text-[11px] text-slate-400">
                  <span>{sc.statsPrefix}</span>
                  {statTokens.map((tok, i) => (
                    <span key={tok} className="inline-flex items-center gap-2">
                      {i > 0 && <span className="text-slate-300">·</span>}
                      <span>{tok}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {effectiveSubTab === 'prompt' && hasPrompt && (
            <div className="max-h-56 overflow-y-auto whitespace-pre-wrap break-words rounded-xl border border-slate-200/75 bg-slate-50/75 p-3 font-mono text-[11px] leading-relaxed text-slate-700">
              {activeWorker.prompt}
            </div>
          )}

          {effectiveSubTab === 'report' && hasReport && (
            <div className="max-h-56 overflow-y-auto whitespace-pre-wrap break-words rounded-xl border border-emerald-200/75 bg-emerald-50/50 p-3 text-[11.5px] leading-relaxed text-emerald-900">
              {activeWorker.resultPreview}
            </div>
          )}
        </div>
      </SmoothCollapse>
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
          const isCancelled =
            !isRunning && !isRateLimited && !isFailed && latestRun?.status === 'cancelled';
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
                <span className={`truncate ${isFailed || isRateLimited ? 'text-rose-600/90' : ''}`}>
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
