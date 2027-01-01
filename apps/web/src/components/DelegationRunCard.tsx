import type { AgentId, EventNode, ReasoningEffort, Run } from '@phasor/protocol';
import {
  AlertTriangle,
  ArrowUpRight,
  Ban,
  Bot,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  FileOutput,
  GitFork,
  Loader2,
  Lock,
  MessageSquare,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  SkipForward,
  Square,
  Users,
  X
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { useI18n } from '../i18n';
import { extractSubagentWorkers } from '../lib/subagent-tracker';
import { type OpenFileOptions, usePhasorStore } from '../store';
import { AgentBrandIcon } from './AgentBrandIcon';
import { ContextMenu, type ContextMenuEntry, type ContextMenuState } from './ContextMenu';
import { DelegationHubIcon, type DelegationHubState } from './DelegationHubIcon';
import { type ActiveSubagentBrief, ExecutionTraceView } from './ExecutionTraceView';
import { LiveSubagentDeck } from './LiveSubagentDeck';
import { MarkdownView } from './MarkdownView';

type DelegatedSegment =
  | { kind: 'trace'; id: string; nodes: EventNode[] }
  | { kind: 'approval'; node: EventNode }
  | { kind: 'message'; node: EventNode }
  | { kind: 'artifact'; node: EventNode }
  | { kind: 'error'; node: EventNode }
  | { kind: 'status'; node: EventNode };

function looksLikeSubstantiveConclusion(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (/^#{1,4}\s+\S/m.test(trimmed)) return true;
  const listLines = trimmed.match(/^(?:\d+\.\s+|[-*]\s+)\S/gm);
  if (listLines && listLines.length >= 2) return true;
  if (trimmed.length >= 400) return true;
  return false;
}

function extractFinalConclusionPreview(nodes: EventNode[]): string {
  const indexedMsgs: Array<{ idx: number; text: string }> = [];
  let lastToolIdx = -1;
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (n.type === 'tool_call' || n.type === 'tool_result') {
      lastToolIdx = i;
    } else if (n.type === 'message' && n.content.trim()) {
      indexedMsgs.push({ idx: i, text: n.content.trim() });
    }
  }
  if (indexedMsgs.length === 0) return '';
  if (indexedMsgs.length === 1) return indexedMsgs[0].text;
  const postTool = indexedMsgs.filter((m) => m.idx > lastToolIdx).map((m) => m.text);
  const preTool = indexedMsgs.filter((m) => m.idx <= lastToolIdx).map((m) => m.text);
  if (postTool.length > 0) {
    const tail = postTool.join(' ').trim();
    if (tail.length < 280 && !looksLikeSubstantiveConclusion(tail) && preTool.length > 0) {
      const prevSub = [...preTool].reverse().find((m) => looksLikeSubstantiveConclusion(m));
      if (prevSub) return prevSub;
    }
    return tail;
  }
  return (
    [...preTool].reverse().find((m) => looksLikeSubstantiveConclusion(m)) ??
    preTool[preTool.length - 1]
  );
}

function buildDelegatedSegments(nodes: EventNode[]): DelegatedSegment[] {
  const segments: DelegatedSegment[] = [];
  for (const node of nodes) {
    if (node.type === 'thought' || node.type === 'tool_call' || node.type === 'tool_result') {
      const prev = segments[segments.length - 1];
      if (prev && prev.kind === 'trace') {
        prev.nodes.push(node);
      } else {
        segments.push({ kind: 'trace', id: `del-seg-${node.id}`, nodes: [node] });
      }
    } else if (node.type === 'approval') {
      segments.push({ kind: 'approval', node });
    } else if (node.type === 'message') {
      segments.push({ kind: 'message', node });
    } else if (node.type === 'artifact') {
      segments.push({ kind: 'artifact', node });
    } else if (node.type === 'error') {
      segments.push({ kind: 'error', node });
    } else if (node.type === 'status') {
      segments.push({ kind: 'status', node });
    }
  }
  return segments;
}

function extractActivePlanTitle(nodes: EventNode[]): string | null {
  for (let i = nodes.length - 1; i >= 0; i--) {
    const n = nodes[i];
    if (n.type !== 'tool_call') continue;
    const toolName = String(n.meta?.toolName ?? n.title ?? '').toLowerCase();
    if (!toolName.includes('update_steps') && !toolName.includes('update_focus')) continue;
    try {
      const parsed = JSON.parse(n.content) as {
        parameters?: { steps?: Array<{ title?: string; status?: string }>; focus?: string };
        input?: { steps?: Array<{ title?: string; status?: string }>; focus?: string };
      };
      const params = parsed.parameters ?? parsed.input;
      const active = params?.steps?.find((s) => s.status === 'in_progress')?.title;
      if (active) return active;
      if (typeof params?.focus === 'string' && params.focus.trim()) return params.focus.trim();
    } catch {
      // Ignore unparseable plan payload
    }
  }
  return null;
}

function formatShortTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

function formatDuration(ms: number, locale: 'zh' | 'en'): string {
  const sec = Math.max(1, Math.round(ms / 1000));
  if (sec < 60) {
    return locale === 'zh' ? `${sec} 秒` : `${sec}s`;
  }
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return locale === 'zh' ? `${mins} 分 ${rem} 秒` : `${mins}m ${rem}s`;
}

function formatCompactTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

function formatReadableError(raw: string): string {
  const trimmed = raw.trim();
  const jsonStart = trimmed.indexOf('{');
  if (jsonStart >= 0) {
    try {
      const parsed = JSON.parse(trimmed.slice(jsonStart)) as {
        message?: string;
        error?: { message?: string };
      };
      const msg = parsed.error?.message ?? parsed.message;
      if (typeof msg === 'string' && msg.trim()) {
        return msg.trim();
      }
    } catch {
      // Keep raw text when not valid JSON
    }
  }
  return trimmed;
}

function stripMarkdownPreview(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, ' [code] ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/[#>*_~[\]()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface DelegationFollowUpTurn {
  runId: string;
  run?: Run;
  promptNode: EventNode;
  executionNodes: EventNode[];
}

export interface DelegationRunEntry {
  runId: string;
  run?: Run;
  delegationNode: EventNode;
  executionNodes: EventNode[];
  followUpTurns?: DelegationFollowUpTurn[];
}

export interface DelegationRunCardProps {
  delegationNode: EventNode;
  executionNodes: EventNode[];
  run?: Run;
  mainAgentId: AgentId;
  mainModel?: string | null;
  isSelected?: boolean;
  onOpenDetail: (runId: string) => void;
  onTrace: (id: string) => void;
}

export type DelegationDisplayMode = 'parallel' | 'pipeline' | 'dag' | 'loop';

export interface DelegationGroupCardProps {
  entries: DelegationRunEntry[];
  delegationMode?: DelegationDisplayMode | null;
  mainAgentId: AgentId;
  mainModel?: string | null;
  selectedRunId?: string | null;
  onOpenDetail: (runId: string) => void;
  onTrace: (id: string) => void;
}

function extractLoopVerdict(executionNodes: EventNode[]): 'pass' | 'revise' | null {
  for (let i = executionNodes.length - 1; i >= 0; i--) {
    const n = executionNodes[i];
    if (n.type === 'status' && n.meta?.kind === 'loop_verdict') {
      if (n.meta.loopVerdict === 'pass') return 'pass';
      if (n.meta.loopVerdict === 'revise') return 'revise';
    }
  }
  return null;
}

function DelegatedAgentCard({
  delegationNode,
  executionNodes,
  run,
  followUpTurns = [],
  delegationMode = null,
  stepNumber = null,
  dependsOnStepNumbers = [],
  compact = false,
  isSelected = false,
  onOpenDetail,
  onTrace
}: {
  delegationNode: EventNode;
  executionNodes: EventNode[];
  run?: Run;
  followUpTurns?: DelegationFollowUpTurn[];
  delegationMode?: DelegationDisplayMode | null;
  stepNumber?: number | null;
  dependsOnStepNumbers?: number[];
  compact?: boolean;
  isSelected?: boolean;
  onOpenDetail: (runId: string) => void;
  onTrace: (id: string) => void;
}) {
  const { t, locale } = useI18n();
  const agents = usePhasorStore((s) => s.agents);
  const [actionBusy, setActionBusy] = useState<'stop' | 'retry' | 'skip' | null>(null);
  const selectTask = usePhasorStore((s) => s.selectTask);
  const isZh = locale === 'zh';
  const [cardCtx, setCardCtx] = useState<ContextMenuState<null> | null>(null);

  const activeFollowUpRun = followUpTurns.find((ft) => ft.run?.status === 'running')?.run;
  const isRunning = run?.status === 'running' || Boolean(activeFollowUpRun);
  const isQueued = !isRunning && run?.status === 'queued';
  const isCancelled = !isRunning && run?.status === 'cancelled';
  const isFailed = !isRunning && run?.status === 'failed';
  const isRateLimited = !isRunning && run?.status === 'rate_limited';
  const isReadOnly = delegationNode.meta?.capability === 'readOnly';
  const isIsolatedEphemeral = Boolean(delegationNode.meta?.isolatedEphemeralWorktree);
  const loopRound =
    typeof delegationNode.meta?.loopRound === 'number' &&
    Number.isFinite(delegationNode.meta.loopRound)
      ? delegationNode.meta.loopRound
      : null;
  const loopMaxRounds =
    typeof delegationNode.meta?.loopMaxRounds === 'number' &&
    Number.isFinite(delegationNode.meta.loopMaxRounds)
      ? delegationNode.meta.loopMaxRounds
      : null;
  const loopRole: 'worker' | 'critic' | null =
    delegationNode.meta?.loopRole === 'critic'
      ? 'critic'
      : delegationNode.meta?.loopRole === 'worker'
        ? 'worker'
        : null;
  const loopVerdict = useMemo(
    () => (loopRole === 'critic' ? extractLoopVerdict(executionNodes) : null),
    [loopRole, executionNodes]
  );

  const handleStopStep = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (actionBusy) return;
    setActionBusy('stop');
    try {
      await api.cancelRun(delegationNode.runId);
    } catch {
      // Ignore cancel errors
    } finally {
      setActionBusy(null);
    }
  };

  const handleRetryStep = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (actionBusy) return;
    setActionBusy('retry');
    try {
      await api.retryDelegationRun(delegationNode.runId);
    } catch {
      // Ignore retry errors
    } finally {
      setActionBusy(null);
    }
  };

  const handleSkipStep = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (actionBusy) return;
    setActionBusy('skip');
    try {
      await api.skipDelegationRun(delegationNode.runId);
    } catch {
      // Ignore skip errors
    } finally {
      setActionBusy(null);
    }
  };

  const specialist = delegationNode.meta?.specialist as
    | { id?: string; handle?: string; nameZh?: string; nameEn?: string }
    | null
    | undefined;

  const targetAgentObj = agents.find((a) => a.id === delegationNode.agentId);
  const roleLabel = specialist
    ? locale === 'zh'
      ? (specialist.nameZh ?? `@${delegationNode.agentId}`)
      : (specialist.nameEn ?? `@${delegationNode.agentId}`)
    : (targetAgentObj?.label ?? `@${delegationNode.agentId}`);

  const rawModel =
    run?.model ??
    (typeof delegationNode.meta?.model === 'string' && delegationNode.meta.model
      ? delegationNode.meta.model
      : null);
  const friendlyModel = rawModel
    ? (targetAgentObj?.models?.find((m) => m.id === rawModel)?.label ?? rawModel)
    : null;

  const effort = (run?.reasoningEffort ?? null) as ReasoningEffort | null;
  const effortLabel = effort ? t.composer.shortEfforts[effort] : null;

  const activePlanTitle = useMemo(() => extractActivePlanTitle(executionNodes), [executionNodes]);
  const messageNodes = useMemo(
    () => executionNodes.filter((n) => n.type === 'message'),
    [executionNodes]
  );

  const runStartMs = run?.startedAt
    ? Date.parse(run.startedAt)
    : Date.parse(delegationNode.createdAt);
  const runEndMs = run?.endedAt ? Date.parse(run.endedAt) : undefined;
  const [liveNowMs, setLiveNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!isRunning) return;
    setLiveNowMs(Date.now());
    const timer = setInterval(() => setLiveNowMs(Date.now()), 500);
    return () => clearInterval(timer);
  }, [isRunning]);

  const totalMs = runEndMs
    ? Math.max(0, runEndMs - runStartMs)
    : isRunning
      ? Math.max(0, liveNowMs - runStartMs)
      : executionNodes.length > 0
        ? Math.max(0, Date.parse(executionNodes[executionNodes.length - 1].createdAt) - runStartMs)
        : 0;

  const toolCallCount = executionNodes.filter((n) => n.type === 'tool_call').length;
  const thoughtCount = executionNodes.filter((n) => n.type === 'thought').length;
  const approvalCount = executionNodes.filter((n) => n.type === 'approval').length;
  const errorNodes = executionNodes.filter((n) => n.type === 'error');
  const stepCount = toolCallCount > 0 ? toolCallCount : thoughtCount;

  const summaryParts: string[] = [];
  if (stepCount > 0) {
    summaryParts.push(`${stepCount} ${t.trace.stepsUnit}`);
  }
  if (approvalCount > 0) {
    summaryParts.push(`${approvalCount} ${t.delegationCard.approvalsUnit}`);
  }

  const latestPreview = useMemo(() => {
    if (isQueued) {
      return t.delegationCard.waitingPriorStep;
    }
    if (isRunning) {
      if (activePlanTitle) return `${t.trace.executingPlanPrefix}${activePlanTitle}`;
      const last = executionNodes[executionNodes.length - 1];
      if (!last) return t.delegationCard.waitingOutput;
      if (last.type === 'tool_call') return last.title || t.trace.runningToolsLive;
      if (last.type === 'approval') return last.title;
      if (last.type === 'thought') return t.trace.thinkingLive;
      if (last.type === 'message') return stripMarkdownPreview(last.content);
      return t.trace.processingLive;
    }
    if (messageNodes.length > 0) {
      const finalConclusion = extractFinalConclusionPreview(executionNodes);
      return stripMarkdownPreview(finalConclusion || messageNodes[messageNodes.length - 1].content);
    }
    if (errorNodes.length > 0) {
      const lastErr = errorNodes[errorNodes.length - 1];
      return `${lastErr.title}: ${formatReadableError(lastErr.content)}`;
    }
    if (summaryParts.length > 0) {
      return summaryParts.join(' · ');
    }
    return t.delegationCard.noEventsYet;
  }, [
    isQueued,
    isRunning,
    activePlanTitle,
    executionNodes,
    messageNodes,
    errorNodes,
    summaryParts,
    t
  ]);

  const statusMeta = isRunning
    ? {
        label: t.delegationCard.running,
        textClass: 'text-sky-600',
        icon: <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-500" />
      }
    : isQueued
      ? {
          label: t.delegationCard.queued,
          textClass: 'text-slate-500',
          icon: <Clock className="h-3.5 w-3.5 text-slate-400" />
        }
      : isFailed
        ? {
            label: t.delegationCard.failed,
            textClass: 'text-rose-600',
            icon: <AlertTriangle className="h-3.5 w-3.5 text-rose-500" />
          }
        : isCancelled
          ? {
              label: t.delegationCard.cancelled,
              textClass: 'text-slate-500',
              icon: <Ban className="h-3.5 w-3.5 text-slate-400" />
            }
          : isRateLimited
            ? {
                label: t.delegationCard.rateLimited,
                textClass: 'text-amber-600',
                icon: <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
              }
            : {
                label: t.delegationCard.completed,
                textClass: 'text-emerald-600',
                icon: <Check className="h-3.5 w-3.5 text-emerald-600" />
              };

  const cardInner = (
    <div className="relative flex h-full flex-col overflow-hidden rounded-[15px] bg-white">
      {/* Sleek recessed top optical laser hairline while executing (no outer wrapper box) */}
      {isRunning && (
        <div
          aria-hidden="true"
          className="pointer-events-none relative h-[2px] w-full shrink-0 overflow-hidden bg-sky-100/80"
        >
          <span className="phasor-delegation-top-laser absolute inset-y-0 left-0 w-[44%] rounded-full" />
        </div>
      )}

      {/* Compact, Wide-Flat Clickable Card (Opens Side Drawer on Click) */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => onOpenDetail(delegationNode.runId)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpenDetail(delegationNode.runId);
          }
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setCardCtx({ x: e.clientX, y: e.clientY, data: null });
        }}
        className={`group relative z-10 flex flex-1 cursor-pointer select-none flex-col bg-white transition hover:bg-slate-50/40 ${
          compact ? 'px-3.5 py-2.5' : 'px-4 py-3'
        }`}
      >
        <div className="flex items-center justify-between gap-1.5 whitespace-nowrap text-[11px]">
          <span className="inline-flex min-w-0 items-center gap-1 overflow-hidden font-medium text-slate-400">
            <GitFork className="h-3 w-3 shrink-0 text-slate-400" />
            {!compact && (
              <span className="shrink-0 whitespace-nowrap">{t.delegationCard.badge}</span>
            )}
            {stepNumber != null && (
              <span
                className={`shrink-0 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                  isRunning
                    ? 'bg-sky-50 text-sky-600'
                    : isQueued
                      ? 'bg-slate-100 text-slate-500'
                      : 'bg-emerald-50 text-emerald-700'
                }`}
              >
                {t.delegationCard.stepPrefix}
                {stepNumber}
              </span>
            )}
            {delegationMode === 'dag' && dependsOnStepNumbers.length > 0 && (
              <span
                title={`${t.delegationCard.convergesFrom}${dependsOnStepNumbers.join(', ')}`}
                className="shrink-0 whitespace-nowrap rounded-full bg-violet-50/90 px-1.5 py-0.5 text-[10px] font-medium text-violet-600"
              >
                {compact
                  ? `← ${dependsOnStepNumbers.join(',')}`
                  : `${t.delegationCard.convergesFrom}${dependsOnStepNumbers.join(', ')}`}
              </span>
            )}
            {delegationMode === 'loop' && loopRound != null && (
              <span className="shrink-0 whitespace-nowrap rounded-full bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-600">
                {t.delegationCard.loopRoundPrefix}
                {loopRound}/{loopMaxRounds ?? 3}
                {t.delegationCard.loopRoundSuffix}
              </span>
            )}
            {delegationMode === 'loop' && loopRole && (
              <span
                className={`shrink-0 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                  loopRole === 'critic'
                    ? 'bg-violet-50 text-violet-700'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {loopRole === 'critic'
                  ? t.delegationCard.loopCriticRole
                  : t.delegationCard.loopWorkerRole}
              </span>
            )}
            {delegationMode === 'loop' && loopVerdict && (
              <span
                className={`shrink-0 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                  loopVerdict === 'pass'
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-amber-50 text-amber-700'
                }`}
              >
                {loopVerdict === 'pass'
                  ? `✓ ${t.delegationCard.loopVerdictPass}`
                  : `↻ ${t.delegationCard.loopVerdictRevise}`}
              </span>
            )}
          </span>
          <span
            className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap font-medium ${statusMeta.textClass}`}
          >
            {statusMeta.icon}
            <span>{statusMeta.label}</span>
          </span>
        </div>

        <div className="mt-2 flex min-w-0 items-center gap-1.5">
          <span
            className={`flex shrink-0 items-center justify-center rounded-lg border border-slate-200/80 bg-white shadow-2xs ${
              compact ? 'h-5 w-5' : 'h-6 w-6'
            }`}
          >
            <AgentBrandIcon agentId={delegationNode.agentId} size={compact ? 13 : 14} />
          </span>
          <span className="shrink-0 whitespace-nowrap text-[13px] font-semibold text-slate-900">
            {roleLabel}
          </span>
          {friendlyModel && (
            <span
              title={friendlyModel}
              className="min-w-0 truncate font-mono text-[11px] text-slate-400"
            >
              {friendlyModel}
            </span>
          )}
          {effortLabel && (
            <span className="shrink-0 whitespace-nowrap rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">
              {effortLabel}
            </span>
          )}
          {isReadOnly && (
            <span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-medium text-sky-700">
              <Lock className="h-2.5 w-2.5 shrink-0" />
              <span>{t.delegationCard.readOnlyBadge}</span>
            </span>
          )}
          {isIsolatedEphemeral && !isReadOnly && (
            <span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-medium text-teal-700">
              <GitFork className="h-2.5 w-2.5 shrink-0" />
              <span>{t.delegationCard.isolatedWorktreeBadge}</span>
            </span>
          )}
          {followUpTurns.length > 0 && (
            <span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full bg-violet-50 px-1.5 py-0.5 text-[10px] font-medium text-violet-700">
              <MessageSquare className="h-2.5 w-2.5 shrink-0" />
              <span>
                +{followUpTurns.length} {t.delegationCard.followUpTurnsUnit}
              </span>
            </span>
          )}
        </div>

        <p className="mt-2 line-clamp-2 whitespace-pre-wrap text-[12.5px] leading-[1.55] text-slate-800">
          {delegationNode.content}
        </p>

        <div className="mt-2.5 border-t border-slate-100 pt-2">
          <div className="flex items-start gap-1.5 text-[12px] leading-relaxed">
            <span className="mt-0.5 shrink-0">
              {isRunning ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-500" />
              ) : isQueued ? (
                <Clock className="h-3.5 w-3.5 text-slate-400" />
              ) : isFailed ? (
                <AlertTriangle className="h-3.5 w-3.5 text-rose-500" />
              ) : isCancelled ? (
                <Ban className="h-3.5 w-3.5 text-slate-400" />
              ) : (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              )}
            </span>
            <p
              className={`min-w-0 flex-1 line-clamp-2 ${
                isRunning
                  ? 'phasor-shimmer-text font-medium text-sky-700'
                  : isQueued
                    ? 'italic text-slate-400'
                    : isFailed || (errorNodes.length > 0 && messageNodes.length === 0)
                      ? 'text-rose-600'
                      : 'text-slate-600'
              }`}
            >
              {latestPreview}
            </p>
          </div>
        </div>

        <div className="mt-auto flex items-center justify-between gap-2 pt-2.5 text-[11px]">
          <div className="flex min-w-0 items-center gap-1.5 whitespace-nowrap text-slate-400">
            {!isQueued && totalMs > 0 && (
              <span className="shrink-0 font-mono">{formatDuration(totalMs, locale)}</span>
            )}
            {summaryParts.length > 0 && (
              <>
                {!isQueued && totalMs > 0 && <span className="text-slate-300">·</span>}
                <span className="truncate">{summaryParts.join(' · ')}</span>
              </>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
            {isRunning && (
              <button
                type="button"
                disabled={actionBusy !== null}
                onClick={(e) => void handleStopStep(e)}
                className="inline-flex items-center gap-1 rounded-md border border-rose-200/80 bg-white px-1.5 py-0.5 text-[10.5px] font-medium text-rose-600 transition hover:bg-rose-50 disabled:opacity-50"
              >
                <Square className="h-2.5 w-2.5 fill-current" />
                <span>{t.delegationCard.stopStep}</span>
              </button>
            )}

            {(isFailed || isCancelled || isRateLimited) && (
              <button
                type="button"
                disabled={actionBusy !== null}
                onClick={(e) => void handleRetryStep(e)}
                className="inline-flex items-center gap-1 rounded-md border border-sky-200/80 bg-white px-1.5 py-0.5 text-[10.5px] font-medium text-sky-700 transition hover:bg-sky-50 disabled:opacity-50"
              >
                <RotateCcw className="h-2.5 w-2.5" />
                <span>{t.delegationCard.retryStep}</span>
              </button>
            )}

            {(delegationMode === 'pipeline' ||
              delegationMode === 'dag' ||
              delegationMode === 'loop') &&
              (isRunning || isFailed || isCancelled || isRateLimited || isQueued) && (
                <button
                  type="button"
                  disabled={actionBusy !== null}
                  onClick={(e) => void handleSkipStep(e)}
                  className="inline-flex items-center gap-1 rounded-md border border-amber-200/80 bg-white px-1.5 py-0.5 text-[10.5px] font-medium text-amber-700 transition hover:bg-amber-50 disabled:opacity-50"
                >
                  <SkipForward className="h-2.5 w-2.5" />
                  <span>{t.delegationCard.skipStep}</span>
                </button>
              )}

            {!compact && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onTrace(delegationNode.id);
                }}
                title={t.chat.treeLink}
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] font-medium text-slate-400 opacity-0 transition hover:bg-slate-100 hover:text-sky-600 group-hover:opacity-100"
              >
                <GitFork className="h-3 w-3" />
                <span>{t.chat.treeLink}</span>
              </button>
            )}

            <span className="inline-flex items-center gap-0.5 font-medium text-amber-600 transition group-hover:text-amber-700">
              <span>{t.delegationCard.details}</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </span>
          </div>
        </div>
      </div>
    </div>
  );

  const cardContextMenu = (
    <ContextMenu
      open={Boolean(cardCtx)}
      x={cardCtx?.x ?? 0}
      y={cardCtx?.y ?? 0}
      onClose={() => setCardCtx(null)}
      items={(() => {
        const items: ContextMenuEntry[] = [
          { kind: 'label', label: `${roleLabel}${friendlyModel ? ` · ${friendlyModel}` : ''}` },
          {
            id: 'del-open-drawer',
            label: isZh ? '展开右侧详情抽屉' : 'Open Detail Drawer',
            icon: <ChevronRight className="h-3.5 w-3.5 text-amber-600" />,
            onSelect: () => onOpenDetail(delegationNode.runId)
          },
          {
            id: 'del-promote-subtopic',
            label: isZh ? '提升为独立协作子主题' : 'Promote to Sub-Topic',
            icon: <ArrowUpRight className="h-3.5 w-3.5 text-violet-600" />,
            accent: 'violet',
            onSelect: async () => {
              try {
                const created = await api.createSubTopic(delegationNode.taskId, {
                  title: `${roleLabel}: ${delegationNode.content.slice(0, 36)}`,
                  activeAgentId: delegationNode.agentId,
                  activeModel: rawModel || undefined,
                  worktreeMode: 'shared_parent',
                  initialPrompt: delegationNode.content
                });
                selectTask(created.id);
              } catch {
                // Ignore subtopic creation errors
              }
            }
          },
          { kind: 'separator' }
        ];
        if (isRunning) {
          items.push({
            id: 'del-stop',
            label: t.delegationCard.stopStep,
            icon: <Square className="h-3.5 w-3.5 text-rose-600" />,
            danger: true,
            onSelect: () => void api.cancelRun(delegationNode.runId)
          });
        }
        items.push({
          id: 'del-retry',
          label: t.delegationCard.retryStep,
          icon: <RotateCcw className="h-3.5 w-3.5 text-sky-600" />,
          onSelect: () => void api.retryDelegationRun(delegationNode.runId)
        });
        if (
          (delegationMode === 'pipeline' ||
            delegationMode === 'dag' ||
            delegationMode === 'loop') &&
          (isRunning || isFailed || isCancelled || isRateLimited || isQueued)
        ) {
          items.push({
            id: 'del-skip',
            label: t.delegationCard.skipStep,
            icon: <SkipForward className="h-3.5 w-3.5 text-amber-600" />,
            onSelect: () => void api.skipDelegationRun(delegationNode.runId)
          });
        }
        items.push(
          { kind: 'separator' },
          {
            id: 'del-copy-prompt',
            label: isZh ? '复制委派指令' : 'Copy Delegation Prompt',
            icon: <Copy className="h-3.5 w-3.5 text-slate-500" />,
            onSelect: () => void navigator.clipboard?.writeText(delegationNode.content)
          },
          {
            id: 'del-copy-conclusion',
            label: isZh ? '复制最新结论' : 'Copy Latest Output',
            icon: <Copy className="h-3.5 w-3.5 text-slate-500" />,
            onSelect: () => {
              const finalConclusion =
                messageNodes.length > 0
                  ? extractFinalConclusionPreview(executionNodes) ||
                    messageNodes[messageNodes.length - 1].content
                  : latestPreview;
              void navigator.clipboard?.writeText(finalConclusion);
            }
          },
          {
            id: 'del-trace',
            label: isZh ? '在过程树中定位' : 'Locate in Process Tree',
            icon: <GitFork className="h-3.5 w-3.5 text-slate-500" />,
            onSelect: () => onTrace(delegationNode.id)
          }
        );
        return items;
      })()}
    />
  );

  return (
    <>
      <div
        className={`flex h-full flex-col overflow-hidden rounded-2xl border bg-white transition-all ${
          isRunning
            ? isSelected
              ? 'border-sky-400/95 ring-2 ring-sky-400/25 phasor-delegation-card-active'
              : 'border-sky-300/90 phasor-delegation-card-active'
            : isSelected
              ? 'border-sky-400/90 ring-2 ring-sky-400/25 shadow-[0_4px_18px_-6px_rgba(14,165,233,0.22)]'
              : isQueued
                ? 'border-dashed border-slate-300/90 opacity-85 hover:opacity-100'
                : isFailed
                  ? 'border-rose-200/90 shadow-[0_2px_12px_-4px_rgba(244,63,94,0.1)]'
                  : isRateLimited
                    ? 'border-amber-200/90 shadow-[0_2px_12px_-4px_rgba(245,158,11,0.12)]'
                    : 'border-slate-200/90 shadow-[0_2px_14px_-4px_rgba(15,23,42,0.07)] hover:border-slate-300/90'
        }`}
      >
        {cardInner}
      </div>
      {cardContextMenu}
    </>
  );
}

type PipelineRelayState = 'active' | 'charging' | 'done' | 'blocked' | 'pending';

function PipelineRelayConnector({ state, label }: { state: PipelineRelayState; label: string }) {
  return (
    <div className="relative flex items-stretch" title={label} aria-label={label}>
      <div className="hidden w-12 shrink-0 sm:block md:w-16" aria-hidden="true" />
      <div className="flex flex-1 items-center justify-center">
        <div className="relative flex h-7 w-8 items-center justify-center">
          {state === 'active' && (
            <svg
              viewBox="0 0 20 26"
              width={20}
              height={26}
              aria-hidden="true"
              className="pointer-events-none overflow-visible"
            >
              <line x1="10" y1="0" x2="10" y2="23" stroke="#bae6fd" strokeWidth="1.6" />
              <line
                x1="10"
                y1="0"
                x2="10"
                y2="23"
                stroke="#0ea5e9"
                strokeWidth="2.2"
                strokeLinecap="round"
                pathLength={100}
                className="phasor-fiber-relay-beam"
              />
              <line
                x1="10"
                y1="0"
                x2="10"
                y2="23"
                stroke="#ffffff"
                strokeWidth="0.9"
                strokeLinecap="round"
                pathLength={100}
                opacity={0.92}
                className="phasor-fiber-relay-beam"
              />
              <path
                d="M6.4 18.5 L10 22.2 L13.6 18.5"
                fill="none"
                stroke="#0284c7"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          )}

          {state === 'charging' && (
            <svg
              viewBox="0 0 20 26"
              width={20}
              height={26}
              aria-hidden="true"
              className="pointer-events-none overflow-visible"
            >
              <line x1="10" y1="0" x2="10" y2="23" stroke="#e0f2fe" strokeWidth="1.5" />
              <line
                x1="10"
                y1="0"
                x2="10"
                y2="23"
                stroke="#38bdf8"
                strokeWidth="1.9"
                strokeLinecap="round"
                pathLength={100}
                className="phasor-fiber-relay-beam-soft"
              />
              <path
                d="M6.6 18.5 L10 22 L13.4 18.5"
                fill="none"
                stroke="#38bdf8"
                strokeWidth="1.45"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          )}

          {state === 'done' && (
            <svg
              viewBox="0 0 20 26"
              width={20}
              height={26}
              aria-hidden="true"
              className="pointer-events-none overflow-visible"
            >
              <line x1="10" y1="0" x2="10" y2="23" stroke="#34d399" strokeWidth="1.55" />
              <path
                d="M6.6 18.5 L10 22 L13.4 18.5"
                fill="none"
                stroke="#10b981"
                strokeWidth="1.55"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          )}

          {state === 'blocked' && (
            <svg
              viewBox="0 0 20 26"
              width={20}
              height={26}
              aria-hidden="true"
              className="pointer-events-none overflow-visible"
            >
              <line
                x1="10"
                y1="0"
                x2="10"
                y2="24"
                stroke="#fda4af"
                strokeWidth="1.4"
                strokeDasharray="3 3"
              />
              <circle cx="10" cy="13" r="2.8" fill="#f43f5e" stroke="#ffffff" strokeWidth="1.2" />
            </svg>
          )}

          {state === 'pending' && (
            <svg
              viewBox="0 0 20 26"
              width={20}
              height={26}
              aria-hidden="true"
              className="pointer-events-none overflow-visible"
            >
              <line
                x1="10"
                y1="0"
                x2="10"
                y2="23"
                stroke="#cbd5e1"
                strokeWidth="1.3"
                strokeDasharray="2.5 3.5"
              />
              <path
                d="M6.8 18.5 L10 21.8 L13.2 18.5"
                fill="none"
                stroke="#cbd5e1"
                strokeWidth="1.35"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          )}
        </div>
      </div>
    </div>
  );
}

function getOpticalAnchorPercents(count: number): number[] {
  if (count <= 1) return [50];
  if (count === 2) return [25, 75];
  if (count === 3) return [17, 50, 83];
  const start = 12;
  const span = 76;
  const step = span / (count - 1);
  return Array.from({ length: count }, (_, i) => Math.round((start + i * step) * 10) / 10);
}

function StageOpticalRelayConnector({
  fromEntries,
  toEntries,
  state,
  label
}: {
  fromEntries: DelegationRunEntry[];
  toEntries: DelegationRunEntry[];
  state: PipelineRelayState;
  label: string;
}) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');

  // Single-to-single reuses the crisp vertical optical beam
  if (fromEntries.length <= 1 && toEntries.length <= 1) {
    return <PipelineRelayConnector state={state} label={label} />;
  }

  const fromPcts = getOpticalAnchorPercents(fromEntries.length);
  const toPcts = getOpticalAnchorPercents(toEntries.length);
  const fromAnchors = fromPcts.map((p) => p * 4);
  const toAnchors = toPcts.map((p) => p * 4);
  const isFanOut = fromEntries.length === 1 && toEntries.length > 1;
  const isFanIn = fromEntries.length > 1 && toEntries.length === 1;

  const paths: Array<{
    key: string;
    d: string;
    branchState: PipelineRelayState;
  }> = [];

  if (isFanOut) {
    const fx = fromAnchors[0];
    toAnchors.forEach((tx, idx) => {
      const targetStatus = toEntries[idx]?.run?.status;
      const branchState: PipelineRelayState =
        targetStatus === 'running'
          ? 'active'
          : state === 'charging'
            ? 'charging'
            : targetStatus && targetStatus !== 'queued'
              ? 'done'
              : state === 'blocked'
                ? 'blocked'
                : 'pending';
      paths.push({
        key: `fo-${idx}`,
        d: `M ${fx} 2 C ${fx} 23, ${tx} 19, ${tx} 42`,
        branchState
      });
    });
  } else if (isFanIn) {
    const tx = toAnchors[0];
    const targetStatus = toEntries[0]?.run?.status;
    fromAnchors.forEach((fx, idx) => {
      const srcStatus = fromEntries[idx]?.run?.status;
      const branchState: PipelineRelayState =
        targetStatus === 'running'
          ? 'active'
          : srcStatus === 'running'
            ? 'charging'
            : srcStatus === 'completed'
              ? 'done'
              : srcStatus === 'failed' || srcStatus === 'cancelled' || srcStatus === 'rate_limited'
                ? 'blocked'
                : 'pending';
      paths.push({
        key: `fi-${idx}`,
        d: `M ${fx} 2 C ${fx} 24, ${tx} 20, ${tx} 42`,
        branchState
      });
    });
  } else {
    // N -> M: converge through central optical prism (200, 22) then fan out
    fromAnchors.forEach((fx, idx) => {
      const srcStatus = fromEntries[idx]?.run?.status;
      const branchState: PipelineRelayState =
        state === 'active'
          ? 'active'
          : srcStatus === 'running'
            ? 'charging'
            : srcStatus === 'completed'
              ? 'done'
              : srcStatus === 'failed' || srcStatus === 'cancelled' || srcStatus === 'rate_limited'
                ? 'blocked'
                : 'pending';
      paths.push({
        key: `in-${idx}`,
        d: `M ${fx} 2 C ${fx} 14, 200 12, 200 22`,
        branchState
      });
    });
    toAnchors.forEach((tx, idx) => {
      const targetStatus = toEntries[idx]?.run?.status;
      const branchState: PipelineRelayState =
        targetStatus === 'running'
          ? 'active'
          : state === 'charging'
            ? 'charging'
            : targetStatus && targetStatus !== 'queued'
              ? 'done'
              : state === 'blocked'
                ? 'blocked'
                : 'pending';
      paths.push({
        key: `out-${idx}`,
        d: `M 200 22 C 200 32, ${tx} 30, ${tx} 42`,
        branchState
      });
    });
  }

  return (
    <div className="relative flex items-stretch" title={label} aria-label={label}>
      <div className="hidden w-12 shrink-0 sm:block md:w-16" aria-hidden="true" />
      <div className="relative flex h-[44px] flex-1 items-center">
        <svg
          viewBox="0 0 400 44"
          preserveAspectRatio="none"
          className="h-[44px] w-full overflow-visible"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={`${uid}-active`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#10b981" />
              <stop offset="52%" stopColor="#0ea5e9" />
              <stop offset="100%" stopColor="#8b5cf6" />
            </linearGradient>
            <linearGradient id={`${uid}-done`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#6ee7b7" />
              <stop offset="55%" stopColor="#5eead4" />
              <stop offset="100%" stopColor="#7dd3fc" />
            </linearGradient>
            <linearGradient id={`${uid}-charging`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#cbd5e1" stopOpacity="0.65" />
            </linearGradient>
          </defs>

          {paths.map(({ key, d, branchState }) => {
            if (branchState === 'active') {
              return (
                <g key={key}>
                  <path
                    d={d}
                    fill="none"
                    stroke="#38bdf8"
                    strokeOpacity="0.2"
                    strokeWidth="6"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                  <path
                    d={d}
                    fill="none"
                    stroke={`url(#${uid}-active)`}
                    strokeWidth="2.1"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                  <path
                    d={d}
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeDasharray="24 136"
                    vectorEffect="non-scaling-stroke"
                    className="phasor-dag-beam-flow"
                  />
                </g>
              );
            }
            if (branchState === 'charging') {
              return (
                <g key={key}>
                  <path
                    d={d}
                    fill="none"
                    stroke={`url(#${uid}-charging)`}
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                  <path
                    d={d}
                    fill="none"
                    stroke="#ffffff"
                    strokeOpacity="0.92"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeDasharray="18 142"
                    vectorEffect="non-scaling-stroke"
                    className="phasor-dag-beam-flow-soft"
                  />
                </g>
              );
            }
            if (branchState === 'done') {
              return (
                <path
                  key={key}
                  d={d}
                  fill="none"
                  stroke={`url(#${uid}-done)`}
                  strokeWidth="1.85"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
              );
            }
            if (branchState === 'blocked') {
              return (
                <path
                  key={key}
                  d={d}
                  fill="none"
                  stroke="#fda4af"
                  strokeWidth="1.5"
                  strokeDasharray="4 4"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
              );
            }
            return (
              <path
                key={key}
                d={d}
                fill="none"
                stroke="#cbd5e1"
                strokeOpacity="0.85"
                strokeWidth="1.45"
                strokeDasharray="3.5 4"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            );
          })}
        </svg>

        {/* Central prism node for N -> M transitions */}
        {!isFanOut && !isFanIn && (
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white ${
              state === 'active'
                ? 'h-2 w-2 bg-sky-500 shadow-[0_0_8px_rgba(14,165,233,0.9)]'
                : state === 'done'
                  ? 'h-1.5 w-1.5 bg-emerald-500'
                  : state === 'blocked'
                    ? 'h-1.5 w-1.5 bg-rose-400'
                    : 'h-1.5 w-1.5 bg-slate-300'
            }`}
          />
        )}

        {/* Top emitter dots (percentage-positioned so they stay round at any width) */}
        {fromPcts.map((pct, idx) => {
          const st = fromEntries[idx]?.run?.status;
          const colorClass =
            st === 'completed'
              ? 'bg-emerald-500'
              : st === 'running'
                ? 'bg-sky-400 shadow-[0_0_6px_rgba(56,189,248,0.85)]'
                : st === 'failed' || st === 'cancelled' || st === 'rate_limited'
                  ? 'bg-rose-400'
                  : 'bg-slate-300';
          return (
            <span
              key={`top-${idx}`}
              aria-hidden="true"
              style={{ left: `${pct}%` }}
              className={`pointer-events-none absolute top-[1px] h-1.5 w-1.5 -translate-x-1/2 rounded-full ${colorClass}`}
            />
          );
        })}

        {/* Bottom receiver dots */}
        {toPcts.map((pct, idx) => {
          const st = toEntries[idx]?.run?.status;
          const isActiveTarget = st === 'running';
          const colorClass = isActiveTarget
            ? 'h-2 w-2 bg-sky-500 shadow-[0_0_9px_rgba(14,165,233,0.95)] phasor-orb-pulse'
            : st && st !== 'queued'
              ? 'h-1.5 w-1.5 bg-emerald-500'
              : state === 'blocked'
                ? 'h-1.5 w-1.5 bg-rose-400'
                : 'h-1.5 w-1.5 bg-slate-300';
          return (
            <span
              key={`bot-${idx}`}
              aria-hidden="true"
              style={{ left: `${pct}%` }}
              className={`pointer-events-none absolute bottom-[1px] -translate-x-1/2 rounded-full ${colorClass}`}
            />
          );
        })}

        {/* Centered directional chevron cues */}
        {(isFanIn || isFanOut) && (
          <svg
            viewBox="0 0 18 12"
            width={16}
            height={11}
            aria-hidden="true"
            className={`pointer-events-none absolute left-1/2 -translate-x-1/2 overflow-visible ${
              isFanIn ? 'bottom-[7px]' : 'top-[7px]'
            }`}
          >
            <path
              d="M 3 3 L 9 9 L 15 3"
              fill="none"
              stroke={
                state === 'active'
                  ? isFanIn
                    ? '#8b5cf6'
                    : '#0ea5e9'
                  : state === 'done'
                    ? '#10b981'
                    : state === 'charging'
                      ? '#38bdf8'
                      : '#cbd5e1'
              }
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={
                state === 'active'
                  ? isFanIn
                    ? 'phasor-relay-chevron-2'
                    : 'phasor-relay-chevron-1'
                  : undefined
              }
            />
          </svg>
        )}
      </div>
    </div>
  );
}

function LoopFeedbackConnector({
  nextRound,
  maxRounds,
  state,
  label
}: {
  nextRound: number;
  maxRounds: number;
  state: PipelineRelayState;
  label: string;
}) {
  const { t } = useI18n();
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const isActive = state === 'active' || state === 'charging';

  return (
    <div className="relative flex items-stretch py-0.5" title={label} aria-label={label}>
      <div className="hidden w-12 shrink-0 sm:block md:w-16" aria-hidden="true" />
      <div className="relative flex h-11 flex-1 items-center justify-center">
        {/* Curved optical feedback return rail */}
        <svg
          viewBox="0 0 360 44"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={`${uid}-loop`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#f59e0b" />
              <stop offset="50%" stopColor="#8b5cf6" />
              <stop offset="100%" stopColor="#0ea5e9" />
            </linearGradient>
          </defs>
          <path
            d="M 180 2 C 255 6, 255 38, 180 42"
            fill="none"
            stroke={`url(#${uid}-loop)`}
            strokeOpacity={isActive ? '0.9' : '0.55'}
            strokeWidth={isActive ? '2' : '1.6'}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
          {isActive && (
            <path
              d="M 180 2 C 255 6, 255 38, 180 42"
              fill="none"
              stroke="#ffffff"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeDasharray="20 120"
              vectorEffect="non-scaling-stroke"
              className="phasor-dag-beam-flow"
            />
          )}
          <path
            d="M 180 2 C 105 6, 105 38, 180 42"
            fill="none"
            stroke={`url(#${uid}-loop)`}
            strokeOpacity={isActive ? '0.45' : '0.28'}
            strokeWidth="1.4"
            strokeDasharray="4 4"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>

        <span
          className={`relative z-10 inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[10.5px] font-medium shadow-2xs ${
            isActive
              ? 'border-sky-200/90 bg-white text-sky-700 shadow-[0_2px_10px_-3px_rgba(14,165,233,0.28)]'
              : 'border-amber-200/90 bg-amber-50/95 text-amber-700'
          }`}
        >
          <RotateCcw className={`h-3 w-3 shrink-0 ${isActive ? 'animate-spin' : ''}`} />
          <span>{t.delegationCard.loopFeedbackRelay}</span>
          <span className="opacity-40">·</span>
          <span className="font-semibold">
            {t.delegationCard.loopRoundPrefix}
            {nextRound}/{maxRounds}
            {t.delegationCard.loopRoundSuffix}
          </span>
        </span>
      </div>
    </div>
  );
}

export function DelegationGroupCard({
  entries,
  delegationMode = null,
  mainAgentId,
  mainModel,
  selectedRunId = null,
  onOpenDetail,
  onTrace
}: DelegationGroupCardProps) {
  const { t } = useI18n();
  const agents = usePhasorStore((s) => s.agents);
  const delegationHubPreset = usePhasorStore(
    (s) => s.settings.general?.delegationHubPreset ?? 'mobius-ribbon'
  );
  const [resumingBatch, setResumingBatch] = useState(false);
  const isMulti = entries.length > 1;
  const isPipelineGroup = isMulti && delegationMode === 'pipeline';
  const isLoopGroup = isMulti && delegationMode === 'loop';
  const dagStages = useMemo(() => {
    if (!isMulti || delegationMode !== 'dag') return [];
    const stageMap = new Map<number, Array<{ entry: DelegationRunEntry; originalIndex: number }>>();
    entries.forEach((entry, idx) => {
      const rawStage = entry.delegationNode.meta?.delegationStage;
      const stageIdx = typeof rawStage === 'number' && Number.isFinite(rawStage) ? rawStage : 0;
      const list = stageMap.get(stageIdx);
      if (list) list.push({ entry, originalIndex: idx });
      else stageMap.set(stageIdx, [{ entry, originalIndex: idx }]);
    });
    return Array.from(stageMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([stageIndex, items]) => ({ stageIndex, items }));
  }, [entries, isMulti, delegationMode]);
  const isDagGroup = isMulti && delegationMode === 'dag' && dagStages.length >= 2;
  const hasParallelDagStage = isDagGroup && dagStages.some((s) => s.items.length > 1);
  const isOrderedFlowGroup = isPipelineGroup || isDagGroup || isLoopGroup;
  const fiberSvgId = useId().replace(/:/g, '');
  const firstEntryId = entries[0]?.runId ?? null;
  const lastEntryId = entries[entries.length - 1]?.runId ?? null;
  const stackRef = useRef<HTMLDivElement | null>(null);
  const trunkRef = useRef<HTMLDivElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);
  const rowRefs = useRef<Array<HTMLDivElement | null>>([]);
  const [fiberGeom, setFiberGeom] = useState<{
    height: number;
    branchWidth: number;
    trunkY: number;
    rowYs: number[];
  } | null>(null);

  const rowCount = isDagGroup ? dagStages.length : entries.length;
  rowRefs.current.length = rowCount;

  useLayoutEffect(() => {
    if (!isMulti) {
      setFiberGeom(null);
      return;
    }

    const updateGeom = () => {
      const stack = stackRef.current;
      if (!stack) return;
      const stackRect = stack.getBoundingClientRect();
      const scale = stack.offsetHeight > 0 ? stackRect.height / stack.offsetHeight : 1;
      const safeScale = scale > 0.01 ? scale : 1;
      const height = Math.max(1, stack.offsetHeight);
      const branchWidth = Math.max(
        24,
        Math.round((gutterRef.current?.getBoundingClientRect().width ?? 64) / safeScale)
      );
      const rowYs: number[] = [];
      for (let i = 0; i < rowCount; i += 1) {
        const el = rowRefs.current[i];
        if (!el) continue;
        const r = el.getBoundingClientRect();
        rowYs.push(Math.max(0, (r.top - stackRect.top + r.height / 2) / safeScale));
      }
      if (rowYs.length === 0) return;
      const trunkEl = trunkRef.current;
      const trunkY = trunkEl
        ? Math.max(
            0,
            Math.min(
              height,
              (trunkEl.getBoundingClientRect().top -
                stackRect.top +
                trunkEl.getBoundingClientRect().height / 2) /
                safeScale
            )
          )
        : (rowYs[0] + rowYs[rowYs.length - 1]) / 2;

      setFiberGeom((prev) => {
        if (
          prev &&
          Math.abs(prev.height - height) < 0.5 &&
          Math.abs(prev.branchWidth - branchWidth) < 0.5 &&
          Math.abs(prev.trunkY - trunkY) < 0.5 &&
          prev.rowYs.length === rowYs.length &&
          prev.rowYs.every((v, idx) => Math.abs(v - rowYs[idx]) < 0.5)
        ) {
          return prev;
        }
        return { height, branchWidth, trunkY, rowYs };
      });
    };

    updateGeom();

    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => updateGeom());
    if (stackRef.current) ro.observe(stackRef.current);
    if (trunkRef.current) ro.observe(trunkRef.current);
    if (gutterRef.current) ro.observe(gutterRef.current);
    for (const el of rowRefs.current) {
      if (el) ro.observe(el);
    }
    return () => ro.disconnect();
  }, [isMulti, rowCount, delegationMode, firstEntryId, lastEntryId]);

  if (entries.length === 0) return null;

  const firstEntry = entries[0];
  const firstNode = firstEntry.delegationNode;
  const anyRunning = entries.some((e) => e.run?.status === 'running' || e.run?.status === 'queued');
  const anyFailed = !anyRunning && entries.some((e) => e.run?.status === 'failed');
  const anyWarning =
    !anyRunning &&
    !anyFailed &&
    entries.some((e) => e.run?.status === 'rate_limited' || e.run?.status === 'cancelled');
  const hubState: DelegationHubState = anyRunning
    ? 'running'
    : anyFailed
      ? 'failed'
      : anyWarning
        ? 'warning'
        : 'completed';
  const wireClass =
    hubState === 'running'
      ? 'bg-sky-200/90'
      : hubState === 'failed'
        ? 'bg-rose-300/90'
        : hubState === 'warning'
          ? 'bg-amber-300/90'
          : 'bg-emerald-400/85';
  const leftDotClass =
    hubState === 'running'
      ? 'bg-sky-500 ring-[1.5px] ring-white'
      : hubState === 'failed'
        ? 'bg-rose-500 ring-[1.5px] ring-white'
        : hubState === 'warning'
          ? 'bg-amber-500 ring-[1.5px] ring-white'
          : 'bg-emerald-500 ring-[1.5px] ring-white';
  const rightDotClass =
    hubState === 'running'
      ? 'bg-sky-500 ring-[1.5px] ring-white'
      : hubState === 'failed'
        ? 'bg-rose-400 ring-[1.5px] ring-white'
        : hubState === 'warning'
          ? 'bg-amber-400 ring-[1.5px] ring-white'
          : 'bg-emerald-500 ring-[1.5px] ring-white';

  const fromAgentId =
    (typeof firstNode.meta?.fromAgentId === 'string' && firstNode.meta.fromAgentId
      ? (firstNode.meta.fromAgentId as AgentId)
      : null) ?? mainAgentId;
  const fromAgentObj = agents.find((a) => a.id === fromAgentId);
  const fromAgentDisplayName = fromAgentObj?.label ?? fromAgentId;
  const rawFromModel =
    typeof firstNode.meta?.fromModel === 'string' && firstNode.meta.fromModel
      ? firstNode.meta.fromModel
      : fromAgentId === mainAgentId
        ? (mainModel ?? null)
        : null;
  const fromModelLabel = rawFromModel
    ? (fromAgentObj?.models?.find((m) => m.id === rawFromModel)?.label ?? rawFromModel)
    : null;

  const dispatchTime = formatShortTime(firstNode.createdAt ?? firstEntry.run?.startedAt);
  const handleLabels = entries.map((e) => {
    const spec = e.delegationNode.meta?.specialist as { handle?: string } | null | undefined;
    return spec?.handle ?? e.delegationNode.agentId;
  });

  const loopMaxSeenRound = isLoopGroup
    ? entries.reduce((max, e) => {
        const r = e.delegationNode.meta?.loopRound;
        return typeof r === 'number' && Number.isFinite(r) ? Math.max(max, r) : max;
      }, 1)
    : 1;
  const loopMaxConfiguredRounds = isLoopGroup
    ? entries.reduce((max, e) => {
        const m = e.delegationNode.meta?.loopMaxRounds;
        return typeof m === 'number' && Number.isFinite(m) ? Math.max(max, m) : max;
      }, 3)
    : 3;

  const modeLabel = isLoopGroup
    ? `${t.delegationCard.loopMode} · ${t.delegationCard.loopRoundPrefix}${loopMaxSeenRound}/${loopMaxConfiguredRounds}${t.delegationCard.loopRoundSuffix}`
    : isDagGroup
      ? t.delegationCard.dagMode
      : isPipelineGroup
        ? t.delegationCard.pipelineMode
        : isMulti
          ? t.delegationCard.parallelMode
          : null;
  const delegationRationale =
    entries
      .map((e) => e.delegationNode.meta?.delegationRationale)
      .find((v): v is string => typeof v === 'string' && v.trim().length > 0)
      ?.trim() ?? null;
  const selectionSource: 'explicit' | 'auto' | null =
    firstNode.meta?.delegationSelectionSource === 'explicit'
      ? 'explicit'
      : firstNode.meta?.delegationSelectionSource === 'auto'
        ? 'auto'
        : null;
  const groupBatchId =
    typeof firstNode.meta?.delegationBatchId === 'string' &&
    firstNode.meta.delegationBatchId.trim()
      ? firstNode.meta.delegationBatchId.trim()
      : null;
  const canResumeInterruptedBatch =
    Boolean(groupBatchId) && isMulti && !anyRunning && (anyFailed || anyWarning);

  return (
    <div className="phasor-animate-in space-y-2 py-1">
      {/* Primary Agent Attribution Row (rendered once for the whole delegation fan-out) */}
      <div className="flex items-center gap-2 text-xs">
        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-slate-200/80 bg-white shadow-2xs">
          <AgentBrandIcon agentId={fromAgentId} size={13} />
        </span>
        <span className="font-semibold text-slate-800">{fromAgentDisplayName}</span>
        {fromModelLabel && (
          <>
            <span className="text-slate-300">·</span>
            <span className="font-medium text-slate-500">{fromModelLabel}</span>
          </>
        )}
        {dispatchTime && (
          <span className="font-mono text-[11px] text-slate-400">{dispatchTime}</span>
        )}
      </div>

      {/* Top Section Label */}
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
        <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-slate-100 text-slate-600">
          <Bot className="h-3.5 w-3.5" />
        </span>
        <span className="font-semibold text-slate-800">{t.delegationCard.badge}</span>
        <span className="font-mono text-[11px] text-slate-400">{handleLabels.join(' · ')}</span>
        {isMulti && (
          <span className="inline-flex items-center gap-1 rounded-full border border-slate-200/80 bg-slate-50 px-2 py-0.5 text-[10.5px] font-medium text-slate-600">
            <span>
              {entries.length} {t.delegationCard.agentsCountSuffix}
            </span>
            {modeLabel && (
              <>
                <span className="text-slate-300">·</span>
                <span className="text-sky-600">{modeLabel}</span>
              </>
            )}
            {!delegationRationale && selectionSource === 'explicit' && (
              <>
                <span className="text-slate-300">·</span>
                <span className="text-emerald-600">{t.delegationCard.explicitDispatch}</span>
              </>
            )}
          </span>
        )}
        {canResumeInterruptedBatch && groupBatchId && (
          <button
            type="button"
            disabled={resumingBatch}
            onClick={() => {
              setResumingBatch(true);
              void api
                .resumeDelegationBatch(groupBatchId)
                .catch(() => {})
                .finally(() => setResumingBatch(false));
            }}
            className="inline-flex items-center gap-1 rounded-full border border-sky-200/90 bg-sky-50/90 px-2.5 py-0.5 text-[10.5px] font-semibold text-sky-700 shadow-2xs transition hover:bg-sky-100 disabled:opacity-50"
          >
            <RotateCcw className={`h-2.5 w-2.5 ${resumingBatch ? 'animate-spin' : ''}`} />
            <span>
              {resumingBatch ? t.delegationCard.resumingBatch : t.delegationCard.resumeBatch}
            </span>
          </button>
        )}
      </div>

      {delegationRationale && (
        <div
          title={delegationRationale}
          className="flex items-start gap-1.5 rounded-xl border border-slate-200/70 bg-slate-50/75 px-2.5 py-1.5 text-[11.5px] leading-relaxed text-slate-600"
        >
          <span
            className={`mt-0.5 shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
              selectionSource === 'explicit'
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-sky-50 text-sky-700'
            }`}
          >
            {selectionSource === 'explicit'
              ? t.delegationCard.explicitDispatch
              : t.delegationCard.autoDispatch}
          </span>
          <span className="min-w-0 flex-1 line-clamp-2">{delegationRationale}</span>
        </div>
      )}

      {/* Single Main Session Jade Orb + Direct or Branching Optical Connector + Delegated Card(s) */}
      {!isMulti ? (
        <div
          className="flex items-start"
          data-node-id={firstNode.id}
          data-run-id={firstEntry.runId}
        >
          <div className="hidden w-[78px] shrink-0 flex-col items-center pt-2.5 sm:flex">
            <DelegationHubIcon preset={delegationHubPreset} state={hubState} size={62} />
            <span className="mt-1.5 text-[12px] font-medium text-slate-700">
              {t.delegationCard.mainSession}
            </span>
            {dispatchTime && (
              <span className="mt-0.5 font-mono text-[10.5px] text-slate-400">
                {dispatchTime} {t.delegationCard.dispatchedAt}
              </span>
            )}
          </div>

          {/* Precision Fiber Bridge (aligned with Hub center) */}
          <div className="relative mt-[32px] hidden h-5 w-20 shrink-0 items-center sm:flex md:w-28">
            <div
              className={`relative w-full overflow-hidden rounded-full ${
                anyRunning ? 'h-[1.75px]' : 'h-[1.6px]'
              } ${wireClass}`}
            >
              {anyRunning && (
                <span className="phasor-delegation-wire-pulse absolute inset-y-0 left-0 w-[44%] rounded-full" />
              )}
            </div>

            <span
              className={`pointer-events-none absolute left-0 h-1.5 w-1.5 -translate-x-1/2 rounded-full transition-all ${leftDotClass}`}
            />

            <span
              className={`pointer-events-none absolute right-0 h-1.5 w-1.5 translate-x-1/2 rounded-full transition-all ${rightDotClass}`}
            />
          </div>

          <div className="min-w-0 flex-1">
            <DelegatedAgentCard
              delegationNode={firstNode}
              executionNodes={firstEntry.executionNodes}
              run={firstEntry.run}
              followUpTurns={firstEntry.followUpTurns}
              delegationMode={delegationMode}
              isSelected={selectedRunId === firstEntry.runId}
              onOpenDetail={onOpenDetail}
              onTrace={onTrace}
            />
          </div>
        </div>
      ) : (
        <div className="flex items-stretch">
          {/* Single Main Session Jade Orb vertically centered across all delegated cards */}
          <div className="hidden shrink-0 items-center sm:flex">
            <div className="flex w-[78px] shrink-0 flex-col items-center">
              <DelegationHubIcon preset={delegationHubPreset} state={hubState} size={62} />
              <span className="mt-1.5 text-[12px] font-medium text-slate-700">
                {t.delegationCard.mainSession}
              </span>
              {dispatchTime && (
                <span className="mt-0.5 whitespace-nowrap font-mono text-[10.5px] text-slate-400">
                  {dispatchTime} {t.delegationCard.dispatchedAt}
                </span>
              )}
            </div>

            {/* Horizontal Precision Fiber trunk from Hub equator to vertical rounded-corner SVG spine */}
            <div
              ref={trunkRef}
              className="relative mb-[38px] flex h-5 w-8 shrink-0 items-center md:w-12"
            >
              <div
                className={`relative w-full overflow-hidden rounded-full ${
                  anyRunning ? 'h-[1.75px]' : 'h-[1.6px]'
                } ${wireClass}`}
              >
                {anyRunning && (
                  <span className="phasor-delegation-wire-pulse absolute inset-y-0 left-0 w-[52%] rounded-full" />
                )}
              </div>

              <span
                className={`pointer-events-none absolute left-0 h-1.5 w-1.5 -translate-x-1/2 rounded-full transition-all ${leftDotClass}`}
              />
            </div>
          </div>

          {/* Fan-out, sequential pipeline, or staged DAG stack of delegated sub-agent cards */}
          <div
            ref={stackRef}
            className={`relative flex min-w-0 flex-1 flex-col ${isOrderedFlowGroup ? 'py-1.5' : ''}`}
          >
            {/* Unified Precision Fiber SVG connecting Main Session trunk to every row with smooth rounded corners */}
            {fiberGeom &&
              fiberGeom.rowYs.length > 0 &&
              (() => {
                const { height, branchWidth, trunkY, rowYs } = fiberGeom;
                type FiberRowState = 'running' | 'completed' | 'failed' | 'warning' | 'queued';
                const rowStates: Array<{ state: FiberRowState; hideEndDot: boolean }> = isDagGroup
                  ? dagStages.map((stage) => {
                      const se = stage.items.map((it) => it.entry);
                      const sRun = se.some((e) => e.run?.status === 'running');
                      const sFail = !sRun && se.some((e) => e.run?.status === 'failed');
                      const sWarn =
                        !sRun &&
                        !sFail &&
                        se.some(
                          (e) => e.run?.status === 'rate_limited' || e.run?.status === 'cancelled'
                        );
                      const sDone =
                        !sRun && !sFail && !sWarn && se.every((e) => e.run?.status === 'completed');
                      const state: FiberRowState = sRun
                        ? 'running'
                        : sFail
                          ? 'failed'
                          : sWarn
                            ? 'warning'
                            : sDone
                              ? 'completed'
                              : 'queued';
                      const isCentered = stage.items.length === 1 && hasParallelDagStage;
                      return { state, hideEndDot: isCentered };
                    })
                  : entries.map((entry) => {
                      const st = entry.run?.status;
                      const state: FiberRowState =
                        st === 'running'
                          ? 'running'
                          : st === 'completed'
                            ? 'completed'
                            : st === 'failed'
                              ? 'failed'
                              : st === 'rate_limited' || st === 'cancelled'
                                ? 'warning'
                                : 'queued';
                      return { state, hideEndDot: false };
                    });

                const orderRank: Record<FiberRowState, number> = {
                  queued: 0,
                  warning: 1,
                  failed: 2,
                  completed: 3,
                  running: 4
                };
                const branches = rowYs
                  .map((y, idx) => ({
                    idx,
                    y,
                    state: rowStates[idx]?.state ?? 'queued',
                    hideEndDot: rowStates[idx]?.hideEndDot ?? false
                  }))
                  .sort((a, b) => orderRank[a.state] - orderRank[b.state]);

                const strokeFor = (st: FiberRowState) => {
                  if (st === 'running') return '#bae6fd';
                  if (st === 'completed') return '#34d399';
                  if (st === 'failed') return '#fb7185';
                  if (st === 'warning') return '#fbbf24';
                  return '#e2e8f0';
                };
                const dotFillFor = (st: FiberRowState) => {
                  if (st === 'running') return '#0ea5e9';
                  if (st === 'completed') return '#10b981';
                  if (st === 'failed') return '#f43f5e';
                  if (st === 'warning') return '#f59e0b';
                  return '#cbd5e1';
                };
                const junctionFill =
                  hubState === 'running'
                    ? '#0ea5e9'
                    : hubState === 'failed'
                      ? '#f43f5e'
                      : hubState === 'warning'
                        ? '#f59e0b'
                        : '#10b981';

                return (
                  <svg
                    aria-hidden="true"
                    width={branchWidth}
                    height={height}
                    viewBox={`0 0 ${branchWidth} ${height}`}
                    className="pointer-events-none absolute top-0 left-0 z-10 hidden overflow-visible sm:block"
                  >
                    <defs>
                      <linearGradient id={`fiber-grad-${fiberSvgId}`} x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0%" stopColor="#38bdf8" />
                        <stop offset="55%" stopColor="#6366f1" />
                        <stop offset="100%" stopColor="#22d3ee" />
                      </linearGradient>
                    </defs>

                    {branches.map((b) => {
                      const dy = b.y - trunkY;
                      const absDy = Math.abs(dy);
                      const d =
                        absDy < 4
                          ? `M 0 ${trunkY} H ${branchWidth}`
                          : (() => {
                              const dir = dy > 0 ? 1 : -1;
                              const r = Math.min(12, absDy / 2, branchWidth * 0.36);
                              return `M 0 ${trunkY} V ${b.y - dir * r} Q 0 ${b.y} ${r} ${b.y} H ${branchWidth}`;
                            })();
                      const isRunning = b.state === 'running';
                      const isQueued = b.state === 'queued';
                      return (
                        <g key={`fiber-branch-${b.idx}`}>
                          <path
                            d={d}
                            fill="none"
                            stroke={strokeFor(b.state)}
                            strokeWidth={isRunning ? 1.75 : isQueued ? 1.3 : 1.6}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeDasharray={isQueued ? '3 4' : undefined}
                          />
                          {isRunning && (
                            <>
                              <path
                                d={d}
                                fill="none"
                                stroke={`url(#fiber-grad-${fiberSvgId})`}
                                strokeWidth={2.2}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                pathLength={100}
                                className="phasor-fiber-comet"
                              />
                              <path
                                d={d}
                                fill="none"
                                stroke="#ffffff"
                                strokeWidth={0.9}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                pathLength={100}
                                opacity={0.92}
                                className="phasor-fiber-comet"
                              />
                            </>
                          )}
                        </g>
                      );
                    })}

                    {/* Terminal micro-dots at card entry */}
                    {branches.map((b) => (
                      <circle
                        key={`fiber-dot-${b.idx}`}
                        cx={branchWidth - 1.5}
                        cy={b.y}
                        r={b.state === 'running' ? 2.9 : b.state === 'queued' ? 2.1 : 2.5}
                        fill={dotFillFor(b.state)}
                        stroke={b.state === 'queued' ? 'none' : '#ffffff'}
                        strokeWidth={1.25}
                        className={b.hideEndDot ? 'lg:hidden' : undefined}
                      />
                    ))}

                    {/* Trunk-to-spine junction micro-dot */}
                    <circle
                      cx={0}
                      cy={trunkY}
                      r={2.7}
                      fill={junctionFill}
                      stroke="#ffffff"
                      strokeWidth={1.25}
                    />
                  </svg>
                );
              })()}

            {isDagGroup
              ? dagStages.map((stage, stagePos) => {
                  const isFirstStage = stagePos === 0;
                  const isLastStage = stagePos === dagStages.length - 1;
                  const stageEntries = stage.items.map((it) => it.entry);
                  const stageRunning = stageEntries.some((e) => e.run?.status === 'running');
                  const stageFailed =
                    !stageRunning && stageEntries.some((e) => e.run?.status === 'failed');
                  const stageWarning =
                    !stageRunning &&
                    !stageFailed &&
                    stageEntries.some(
                      (e) => e.run?.status === 'rate_limited' || e.run?.status === 'cancelled'
                    );
                  const stageCompleted =
                    !stageRunning &&
                    !stageFailed &&
                    !stageWarning &&
                    stageEntries.every((e) => e.run?.status === 'completed');

                  const nextStage = !isLastStage ? dagStages[stagePos + 1] : null;
                  const nextStageEntries = nextStage ? nextStage.items.map((it) => it.entry) : [];
                  const nextAnyRunning = nextStageEntries.some((e) => e.run?.status === 'running');
                  const nextAllQueued =
                    nextStageEntries.length > 0 &&
                    nextStageEntries.every((e) => !e.run?.status || e.run?.status === 'queued');
                  const nextAnyStarted = nextStageEntries.some(
                    (e) => e.run?.status && e.run?.status !== 'queued'
                  );
                  const stageRelayState: PipelineRelayState = nextAnyRunning
                    ? 'active'
                    : stageRunning && nextAllQueued
                      ? 'charging'
                      : stageCompleted && nextAnyStarted
                        ? 'done'
                        : (stageFailed || stageWarning) && nextAllQueued
                          ? 'blocked'
                          : 'pending';
                  const stageRelayLabel =
                    stageEntries.length === 1 && nextStageEntries.length > 1
                      ? t.delegationCard.fanOutRelay
                      : stageEntries.length > 1 && nextStageEntries.length === 1
                        ? t.delegationCard.fanInRelay
                        : t.delegationCard.relayHandoff;

                  const isCenteredSingle = stage.items.length === 1 && hasParallelDagStage;
                  const stageRailLineClass = stageRunning
                    ? 'h-[1.75px] bg-sky-200/90'
                    : stageCompleted
                      ? 'h-[1.6px] bg-emerald-400/85'
                      : stageFailed
                        ? 'h-[1.6px] bg-rose-400/85'
                        : stageWarning
                          ? 'h-[1.6px] bg-amber-400/85'
                          : 'h-[1.3px] bg-slate-200/90';
                  const stageRailDotClass = stageRunning
                    ? 'bg-sky-500 ring-[1.5px] ring-white'
                    : stageCompleted
                      ? 'bg-emerald-500 ring-[1.5px] ring-white'
                      : stageFailed
                        ? 'bg-rose-500 ring-[1.5px] ring-white'
                        : stageWarning
                          ? 'bg-amber-500 ring-[1.5px] ring-white'
                          : 'bg-slate-300';

                  return (
                    <div key={`dag-stage-${stage.stageIndex}`} className="flex flex-col">
                      <div
                        ref={(el) => {
                          rowRefs.current[stagePos] = el;
                        }}
                        className="relative flex items-stretch"
                      >
                        {/* Gutter spacer for unified SVG Precision Fiber branch */}
                        <div
                          ref={isFirstStage ? gutterRef : undefined}
                          className="hidden w-12 shrink-0 sm:block md:w-16"
                          aria-hidden="true"
                        />

                        <div className="min-w-0 flex-1">
                          {stage.items.length === 1 ? (
                            (() => {
                              const { entry, originalIndex } = stage.items[0];
                              const depNums = Array.isArray(
                                entry.delegationNode.meta?.dependsOnStepNumbers
                              )
                                ? (entry.delegationNode.meta?.dependsOnStepNumbers as number[])
                                : [];
                              const singleCard = (
                                <div
                                  data-node-id={entry.delegationNode.id}
                                  data-run-id={entry.runId}
                                  className={
                                    isCenteredSingle
                                      ? 'w-full shrink-0 lg:w-[calc(50%-6px)]'
                                      : 'w-full'
                                  }
                                >
                                  <DelegatedAgentCard
                                    delegationNode={entry.delegationNode}
                                    executionNodes={entry.executionNodes}
                                    run={entry.run}
                                    followUpTurns={entry.followUpTurns}
                                    delegationMode={delegationMode}
                                    stepNumber={originalIndex + 1}
                                    dependsOnStepNumbers={depNums}
                                    compact={hasParallelDagStage}
                                    isSelected={selectedRunId === entry.runId}
                                    onOpenDetail={onOpenDetail}
                                    onTrace={onTrace}
                                  />
                                </div>
                              );
                              if (!isCenteredSingle) return singleCard;
                              return (
                                <div className="flex items-center">
                                  {/* Seamless optical rail extension to centered diamond vertex card */}
                                  <div
                                    aria-hidden="true"
                                    className="relative hidden flex-1 items-center lg:flex"
                                  >
                                    <div
                                      className={`relative w-full overflow-hidden rounded-r-full ${stageRailLineClass}`}
                                    >
                                      {stageRunning && (
                                        <span className="phasor-delegation-wire-pulse absolute inset-y-0 left-0 w-[48%] rounded-full" />
                                      )}
                                    </div>
                                    <span
                                      className={`pointer-events-none absolute right-0 h-1.5 w-1.5 translate-x-1/2 rounded-full transition-all ${stageRailDotClass}`}
                                    />
                                  </div>
                                  {singleCard}
                                  <div className="hidden flex-1 lg:block" aria-hidden="true" />
                                </div>
                              );
                            })()
                          ) : (
                            <div className="grid grid-cols-1 items-stretch gap-3 lg:grid-cols-2">
                              {stage.items.map(({ entry, originalIndex }) => {
                                const depNums = Array.isArray(
                                  entry.delegationNode.meta?.dependsOnStepNumbers
                                )
                                  ? (entry.delegationNode.meta?.dependsOnStepNumbers as number[])
                                  : [];
                                return (
                                  <div
                                    key={entry.runId}
                                    data-node-id={entry.delegationNode.id}
                                    data-run-id={entry.runId}
                                    className="h-full min-w-0"
                                  >
                                    <DelegatedAgentCard
                                      delegationNode={entry.delegationNode}
                                      executionNodes={entry.executionNodes}
                                      run={entry.run}
                                      followUpTurns={entry.followUpTurns}
                                      delegationMode={delegationMode}
                                      stepNumber={originalIndex + 1}
                                      dependsOnStepNumbers={depNums}
                                      compact
                                      isSelected={selectedRunId === entry.runId}
                                      onOpenDetail={onOpenDetail}
                                      onTrace={onTrace}
                                    />
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Staged Optical Fan-out / Fan-in / Diamond Relay Connector */}
                      {!isLastStage && (
                        <StageOpticalRelayConnector
                          fromEntries={stageEntries}
                          toEntries={nextStageEntries}
                          state={stageRelayState}
                          label={stageRelayLabel}
                        />
                      )}
                    </div>
                  );
                })
              : entries.map((entry, idx) => {
                  const isFirst = idx === 0;
                  const isLast = idx === entries.length - 1;
                  const entryStatus = entry.run?.status;
                  const entryRunning = entryStatus === 'running';
                  const entryCompleted = entryStatus === 'completed';
                  const entryFailed = entryStatus === 'failed';
                  const entryWarning =
                    entryStatus === 'rate_limited' || entryStatus === 'cancelled';
                  const isPipeline = delegationMode === 'pipeline';
                  const isLoop = delegationMode === 'loop';
                  const isSequential = isPipeline || isLoop;
                  const nextEntry = !isLast ? entries[idx + 1] : null;
                  const nextStatus = nextEntry?.run?.status;
                  const relayState: PipelineRelayState =
                    nextStatus === 'running'
                      ? 'active'
                      : entryRunning && (!nextStatus || nextStatus === 'queued')
                        ? 'charging'
                        : entryCompleted && nextStatus && nextStatus !== 'queued'
                          ? 'done'
                          : (entryFailed || entryWarning) &&
                              (!nextStatus || nextStatus === 'queued')
                            ? 'blocked'
                            : 'pending';
                  const entryLoopRound =
                    typeof entry.delegationNode.meta?.loopRound === 'number'
                      ? entry.delegationNode.meta.loopRound
                      : 1;
                  const nextLoopRound =
                    typeof nextEntry?.delegationNode.meta?.loopRound === 'number'
                      ? nextEntry.delegationNode.meta.loopRound
                      : entryLoopRound;
                  const isRoundLoopBack =
                    isLoop && nextEntry != null && nextLoopRound > entryLoopRound;

                  return (
                    <div key={entry.runId} className="flex flex-col">
                      <div
                        ref={(el) => {
                          rowRefs.current[idx] = el;
                        }}
                        data-node-id={entry.delegationNode.id}
                        data-run-id={entry.runId}
                        className={`relative flex items-stretch ${isSequential ? '' : 'py-1.5'}`}
                      >
                        {/* Gutter spacer for unified SVG Precision Fiber branch */}
                        <div
                          ref={isFirst ? gutterRef : undefined}
                          className="hidden w-12 shrink-0 sm:block md:w-16"
                          aria-hidden="true"
                        />

                        <div className="min-w-0 flex-1">
                          <DelegatedAgentCard
                            delegationNode={entry.delegationNode}
                            executionNodes={entry.executionNodes}
                            run={entry.run}
                            followUpTurns={entry.followUpTurns}
                            delegationMode={delegationMode}
                            stepNumber={isPipeline ? idx + 1 : null}
                            isSelected={selectedRunId === entry.runId}
                            onOpenDetail={onOpenDetail}
                            onTrace={onTrace}
                          />
                        </div>
                      </div>

                      {/* Pipeline Vertical Optical Relay or Bounded-Loop Feedback Return Rail */}
                      {isSequential &&
                        !isLast &&
                        (isRoundLoopBack ? (
                          <LoopFeedbackConnector
                            nextRound={nextLoopRound}
                            maxRounds={loopMaxConfiguredRounds}
                            state={relayState}
                            label={t.delegationCard.loopFeedbackRelay}
                          />
                        ) : (
                          <PipelineRelayConnector
                            state={relayState}
                            label={t.delegationCard.relayHandoff}
                          />
                        ))}
                    </div>
                  );
                })}
          </div>
        </div>
      )}
    </div>
  );
}

export function DelegationRunCard({
  delegationNode,
  executionNodes,
  run,
  mainAgentId,
  mainModel,
  isSelected = false,
  onOpenDetail,
  onTrace
}: DelegationRunCardProps) {
  return (
    <DelegationGroupCard
      entries={[{ runId: delegationNode.runId, run, delegationNode, executionNodes }]}
      mainAgentId={mainAgentId}
      mainModel={mainModel}
      selectedRunId={isSelected ? delegationNode.runId : null}
      onOpenDetail={onOpenDetail}
      onTrace={onTrace}
    />
  );
}

/**
 * Collapsible inline "Delegation Result Received" card rendered in the main chat stream
 * when delegated worker(s) complete, right before the coordinator synthesis turn.
 */
export function DelegationResultGroupCard({
  taskId,
  resultNodes,
  onOpenDetail,
  onOpenFile
}: {
  taskId?: string | null;
  resultNodes: EventNode[];
  onOpenDetail: (runId: string) => void;
  onOpenFile: (filePath: string, options?: OpenFileOptions) => void;
}) {
  const { t, locale } = useI18n();
  const agents = usePhasorStore((s) => s.agents);
  const [expanded, setExpanded] = useState(false);

  if (resultNodes.length === 0) return null;

  const resolveWorkerMeta = (node: EventNode) => {
    const meta = (node.meta ?? {}) as Record<string, unknown>;
    const targetAgentId = (
      typeof meta.targetAgentId === 'string' ? meta.targetAgentId : node.agentId
    ) as AgentId;
    const specialist = meta.specialist as { nameZh?: string; nameEn?: string } | null | undefined;
    const targetAgentObj = agents.find((a) => a.id === targetAgentId);
    const label = specialist
      ? locale === 'zh'
        ? (specialist.nameZh ?? `@${targetAgentId}`)
        : (specialist.nameEn ?? `@${targetAgentId}`)
      : (targetAgentObj?.label ?? `@${targetAgentId}`);
    const status = typeof meta.status === 'string' ? meta.status : 'completed';
    const delegationRunId =
      typeof meta.delegationRunId === 'string' ? meta.delegationRunId : node.runId;
    const durationMs = typeof meta.durationMs === 'number' ? meta.durationMs : 0;
    const stepCount = typeof meta.stepCount === 'number' ? meta.stepCount : 0;

    const statusInfo =
      status === 'failed'
        ? { label: t.delegationCard.failed, textClass: 'text-rose-600' }
        : status === 'rate_limited'
          ? { label: t.delegationCard.rateLimited, textClass: 'text-amber-600' }
          : status === 'skipped'
            ? { label: t.delegationCard.skipped, textClass: 'text-slate-500' }
            : status === 'cancelled'
              ? { label: t.delegationCard.cancelled, textClass: 'text-slate-500' }
              : { label: t.delegationCard.completed, textClass: 'text-emerald-600' };

    return {
      targetAgentId,
      label,
      statusInfo,
      delegationRunId,
      durationMs,
      stepCount
    };
  };

  return (
    <div className="my-1.5">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="group inline-flex max-w-full flex-wrap items-center gap-2 rounded-lg px-1.5 py-1 text-left text-[12.5px] transition hover:bg-slate-100/80"
      >
        <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
          <Users className="h-3.5 w-3.5 text-slate-500" />
          <span>{t.delegationCard.resultReceived}</span>
        </span>
        <span className="inline-flex flex-wrap items-center gap-2">
          {resultNodes.map((node) => {
            const info = resolveWorkerMeta(node);
            return (
              <span key={node.id} className="inline-flex items-center gap-1 text-[12px]">
                <AgentBrandIcon agentId={info.targetAgentId} size={14} />
                <span className="font-medium text-slate-700">{info.label}</span>
                <span className={`font-medium ${info.statusInfo.textClass}`}>
                  {info.statusInfo.label}
                </span>
              </span>
            );
          })}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 text-slate-400 transition-transform duration-200 ${
            expanded ? 'rotate-180 text-slate-600' : ''
          }`}
        />
      </button>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            key="delegation-result-body"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div className="mt-1.5 space-y-2.5 pl-1">
              {resultNodes.map((node) => {
                const info = resolveWorkerMeta(node);
                return (
                  <div
                    key={node.id}
                    data-node-id={node.id}
                    className="overflow-hidden rounded-xl border border-slate-200/85 bg-white shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)]"
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/50 px-3.5 py-2 text-[12px]">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <AgentBrandIcon agentId={info.targetAgentId} size={14} />
                        <span className="truncate font-semibold text-slate-800">{info.label}</span>
                        <span className={`font-medium ${info.statusInfo.textClass}`}>
                          {info.statusInfo.label}
                        </span>
                        {info.durationMs > 0 && (
                          <span className="font-mono text-[11px] text-slate-400">
                            · {formatDuration(info.durationMs, locale)}
                          </span>
                        )}
                        {info.stepCount > 0 && (
                          <span className="text-[11px] text-slate-400">
                            · {info.stepCount} {t.trace.stepsUnit}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenDetail(info.delegationRunId)}
                        className="inline-flex shrink-0 items-center gap-0.5 rounded-md px-2 py-0.5 text-[11.5px] font-medium text-amber-600 transition hover:bg-amber-50 hover:text-amber-700"
                      >
                        <span>{t.delegationCard.details}</span>
                      </button>
                    </div>
                    <div className="max-h-[360px] overflow-y-auto px-4 py-3 text-[13px]">
                      <MarkdownView
                        content={node.content || t.delegationCard.noEventsYet}
                        onOpenFile={onOpenFile}
                        taskId={node.taskId || taskId}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * Shared execution-turn body used inside DelegationDetailDrawer for both the initial
 * delegated run (Turn 1) and every subsequent follow-up conversation turn (Turn 2+).
 */
function DelegatedTurnSegments({
  taskId,
  executionNodes,
  run,
  startIso,
  worktreePath,
  streamingNodeIds,
  onTrace,
  onOpenFile
}: {
  taskId: string;
  executionNodes: EventNode[];
  run?: Run;
  startIso: string;
  worktreePath?: string;
  streamingNodeIds: Record<string, boolean>;
  onTrace: (id: string) => void;
  onOpenFile: (filePath: string, options?: OpenFileOptions) => void;
}) {
  const { t, locale } = useI18n();
  const isRunning = run?.status === 'running';
  const isQueued = run?.status === 'queued';

  const segments = useMemo(() => buildDelegatedSegments(executionNodes), [executionNodes]);
  const activePlanTitle = useMemo(() => extractActivePlanTitle(executionNodes), [executionNodes]);
  const subagentWorkers = useMemo(
    () => extractSubagentWorkers(executionNodes, !isRunning),
    [executionNodes, isRunning]
  );
  const activeSubagents: ActiveSubagentBrief[] = isRunning
    ? subagentWorkers
        .filter((w) => w.status === 'running')
        .map((w) => ({ id: w.id, role: w.role, typeName: w.typeName, prompt: w.prompt }))
    : [];

  const runStartMs = run?.startedAt ? Date.parse(run.startedAt) : Date.parse(startIso);
  const runEndMs = run?.endedAt ? Date.parse(run.endedAt) : undefined;

  if (segments.length === 0) {
    return (
      <div className="flex items-center gap-2 py-2 text-xs text-slate-400">
        {isRunning && <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-500" />}
        {isQueued && <Clock className="h-3.5 w-3.5 text-slate-400" />}
        <span>
          {isQueued
            ? t.delegationCard.waitingPriorStep
            : isRunning
              ? t.delegationCard.waitingOutput
              : t.delegationCard.noEventsYet}
        </span>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {segments.map((seg, segIdx) => {
        if (seg.kind === 'trace') {
          const prevSeg = segIdx > 0 ? segments[segIdx - 1] : null;
          const nextSeg = segIdx < segments.length - 1 ? segments[segIdx + 1] : null;
          const segStartMs =
            prevSeg && prevSeg.kind !== 'trace' ? Date.parse(prevSeg.node.createdAt) : runStartMs;
          const segEndMs = nextSeg
            ? Date.parse(
                nextSeg.kind === 'trace' ? nextSeg.nodes[0].createdAt : nextSeg.node.createdAt
              )
            : runEndMs;
          const isSegActive = isRunning && segIdx === segments.length - 1;

          return (
            <div key={seg.id} className="-ml-6">
              <ExecutionTraceView
                taskId={taskId}
                run={run}
                traceNodes={seg.nodes}
                isActive={isSegActive}
                isTurnRunning={isRunning}
                segmentStartMs={segStartMs}
                segmentEndMs={segEndMs}
                activePlanTitle={isSegActive ? activePlanTitle : null}
                activeSubagents={isSegActive ? activeSubagents : undefined}
                streamingNodeIds={streamingNodeIds}
                worktreePath={worktreePath}
                onTraceNode={onTrace}
                onOpenFile={onOpenFile}
              />
            </div>
          );
        }

        if (seg.kind === 'approval') {
          const titleLower = seg.node.title.toLowerCase();
          const isApproved =
            titleLower.startsWith('approved') || seg.node.meta?.status === 'approved';
          const isRejected =
            titleLower.startsWith('rejected') || seg.node.meta?.status === 'rejected';
          const cleanAction = seg.node.title
            .replace(/^(?:Approval Required|Approved(?:\s*\(Always\))?|Rejected)\s*:\s*/i, '')
            .trim();
          const tone = isApproved
            ? {
                box: 'border-emerald-200/75 bg-emerald-50/45 text-emerald-800',
                badge: locale === 'zh' ? '已允许' : 'Approved',
                icon: <ShieldCheck className="h-3 w-3 shrink-0 text-emerald-600" />
              }
            : isRejected
              ? {
                  box: 'border-rose-200/75 bg-rose-50/45 text-rose-800',
                  badge: locale === 'zh' ? '已拒绝' : 'Rejected',
                  icon: <ShieldAlert className="h-3 w-3 shrink-0 text-rose-500" />
                }
              : {
                  box: 'border-amber-200/80 bg-amber-50/50 text-amber-900',
                  badge: locale === 'zh' ? '待审批' : 'Approval',
                  icon: <ShieldAlert className="h-3 w-3 shrink-0 text-amber-600" />
                };
          return (
            <div
              key={seg.node.id}
              data-node-id={seg.node.id}
              title={seg.node.content ? `${seg.node.title}\n${seg.node.content}` : seg.node.title}
              className={`inline-flex max-w-full items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] ${tone.box}`}
            >
              {tone.icon}
              <span className="shrink-0 font-semibold">{tone.badge}</span>
              {cleanAction && (
                <>
                  <span className="opacity-35">·</span>
                  <span className="truncate font-mono text-[10.5px] opacity-85">{cleanAction}</span>
                </>
              )}
            </div>
          );
        }

        if (seg.kind === 'message') {
          return (
            <div key={seg.node.id} data-node-id={seg.node.id} className="px-0.5 py-0.5">
              <MarkdownView
                content={seg.node.content}
                isStreaming={Boolean(streamingNodeIds[seg.node.id])}
                onOpenFile={onOpenFile}
                taskId={seg.node.taskId || taskId}
              />
            </div>
          );
        }

        if (seg.kind === 'artifact') {
          const filePath =
            typeof seg.node.meta?.filePath === 'string' ? seg.node.meta.filePath : null;
          return (
            <div
              key={seg.node.id}
              data-node-id={seg.node.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-xs"
            >
              <div className="flex min-w-0 items-center gap-2">
                <FileOutput className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                <span className="truncate font-medium text-emerald-900">{seg.node.title}</span>
                {filePath && (
                  <button
                    type="button"
                    onClick={() => onOpenFile(filePath)}
                    className="truncate font-mono text-[11px] text-emerald-700 underline"
                  >
                    {filePath}
                  </button>
                )}
              </div>
            </div>
          );
        }

        if (seg.kind === 'error') {
          return (
            <div
              key={seg.node.id}
              data-node-id={seg.node.id}
              className="rounded-xl border border-rose-200 bg-rose-50/70 px-3 py-2 text-xs text-rose-900"
            >
              <div className="mb-1 flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />
                <span>{seg.node.title}</span>
              </div>
              <pre className="whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-rose-800">
                {formatReadableError(seg.node.content)}
              </pre>
            </div>
          );
        }

        return (
          <div
            key={seg.node.id}
            data-node-id={seg.node.id}
            className="rounded-lg border border-slate-100 bg-white px-2.5 py-1.5 text-[11px] text-slate-600"
          >
            <span className="font-medium text-slate-700">{seg.node.title}</span>
            {seg.node.content && <span className="ml-1.5">{seg.node.content}</span>}
          </div>
        );
      })}

      {subagentWorkers.length > 0 && (
        <LiveSubagentDeck
          taskId={taskId}
          workers={subagentWorkers}
          isTurnActive={isRunning}
          worktreePath={worktreePath}
          onOpenFile={onOpenFile}
        />
      )}
    </div>
  );
}

/**
 * Pure-white right-side drawer that behaves like a full interactive mini-conversation
 * for any delegated agent: collapsible initial instruction, full execution traces,
 * markdown replies, and multi-turn follow-up chat resuming the worker's own session.
 */
export function DelegationDetailDrawer({
  delegationNode,
  executionNodes,
  run,
  followUpTurns = [],
  delegationMode = null,
  worktreePath,
  streamingNodeIds,
  onClose,
  onTrace,
  onOpenFile
}: {
  delegationNode: EventNode;
  executionNodes: EventNode[];
  run?: Run;
  followUpTurns?: DelegationFollowUpTurn[];
  delegationMode?: DelegationDisplayMode | null;
  worktreePath?: string;
  streamingNodeIds: Record<string, boolean>;
  onClose: () => void;
  onTrace: (id: string) => void;
  onOpenFile: (filePath: string, options?: OpenFileOptions) => void;
}) {
  const { t, locale } = useI18n();
  const agents = usePhasorStore((s) => s.agents);
  const [copied, setCopied] = useState(false);
  const [instructionExpanded, setInstructionExpanded] = useState(false);
  const [actionBusy, setActionBusy] = useState<'stop' | 'retry' | 'skip' | null>(null);
  const [draft, setDraft] = useState('');
  const [sendingFollowUp, setSendingFollowUp] = useState(false);
  const [followUpError, setFollowUpError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const nearBottomRef = useRef(true);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Reset instruction expand state when switching to a different delegation card
  useEffect(() => {
    setInstructionExpanded(false);
    setFollowUpError(null);
  }, [delegationNode.runId]);

  const activeFollowUpRun = followUpTurns.find((ft) => ft.run?.status === 'running')?.run;
  const activeThreadRun = run?.status === 'running' ? run : activeFollowUpRun;
  const isThreadRunning = Boolean(activeThreadRun);
  const isRootRunning = run?.status === 'running';
  const isQueued = !isThreadRunning && run?.status === 'queued';
  const isFailed = !isThreadRunning && run?.status === 'failed';
  const isCancelled = !isThreadRunning && run?.status === 'cancelled';
  const isRateLimited = !isThreadRunning && run?.status === 'rate_limited';
  const isCompleted = !isThreadRunning && !isQueued && !isFailed && !isCancelled && !isRateLimited;
  const isReadOnly = delegationNode.meta?.capability === 'readOnly';
  const isIsolatedEphemeral = Boolean(delegationNode.meta?.isolatedEphemeralWorktree);

  const targetAgentObj = agents.find((a) => a.id === delegationNode.agentId);
  const specialist = delegationNode.meta?.specialist as
    | { id?: string; handle?: string; nameZh?: string; nameEn?: string }
    | null
    | undefined;
  const roleLabel = specialist
    ? locale === 'zh'
      ? (specialist.nameZh ?? `@${delegationNode.agentId}`)
      : (specialist.nameEn ?? `@${delegationNode.agentId}`)
    : (targetAgentObj?.label ?? `@${delegationNode.agentId}`);

  const rawModel =
    run?.model ??
    (typeof delegationNode.meta?.model === 'string' && delegationNode.meta.model
      ? delegationNode.meta.model
      : null);
  const friendlyModel = rawModel
    ? (targetAgentObj?.models?.find((m) => m.id === rawModel)?.label ?? rawModel)
    : null;

  const isLongInstruction =
    delegationNode.content.length > 180 || delegationNode.content.split('\n').length > 3;

  const combinedCopyText = useMemo(() => {
    const allMsgs: string[] = [];
    for (const n of executionNodes) {
      if (n.type === 'message' && n.content.trim()) allMsgs.push(n.content.trim());
    }
    for (const ft of followUpTurns) {
      for (const n of ft.executionNodes) {
        if (n.type === 'message' && n.content.trim()) allMsgs.push(n.content.trim());
      }
    }
    return allMsgs.join('\n\n').trim();
  }, [executionNodes, followUpTurns]);

  const latestRunForTelemetry =
    followUpTurns.length > 0 ? (followUpTurns[followUpTurns.length - 1].run ?? run) : run;

  const runStartMs = run?.startedAt
    ? Date.parse(run.startedAt)
    : Date.parse(delegationNode.createdAt);
  const runEndMs = run?.endedAt ? Date.parse(run.endedAt) : undefined;
  const [liveNowMs, setLiveNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!isThreadRunning) return;
    setLiveNowMs(Date.now());
    const timer = setInterval(() => setLiveNowMs(Date.now()), 500);
    return () => clearInterval(timer);
  }, [isThreadRunning]);

  const totalMs = runEndMs
    ? Math.max(0, runEndMs - runStartMs)
    : isRootRunning
      ? Math.max(0, liveNowMs - runStartMs)
      : executionNodes.length > 0
        ? Math.max(0, Date.parse(executionNodes[executionNodes.length - 1].createdAt) - runStartMs)
        : 0;

  const totalNodeCount =
    executionNodes.length + followUpTurns.reduce((sum, ft) => sum + ft.executionNodes.length, 0);
  const lastTurnNodes =
    followUpTurns.length > 0
      ? followUpTurns[followUpTurns.length - 1].executionNodes
      : executionNodes;
  const lastExecLen =
    lastTurnNodes.length > 0 ? lastTurnNodes[lastTurnNodes.length - 1].content.length : 0;

  useEffect(() => {
    if (!isThreadRunning) return;
    const el = scrollRef.current;
    if (!el || !nearBottomRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [isThreadRunning, totalNodeCount, lastExecLen, followUpTurns.length]);

  const handleCopyOutput = async () => {
    if (!combinedCopyText) return;
    try {
      await navigator.clipboard.writeText(combinedCopyText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Ignore clipboard errors
    }
  };

  const handleSendFollowUp = async () => {
    const trimmed = draft.trim();
    if (!trimmed || sendingFollowUp || isQueued) return;
    setSendingFollowUp(true);
    setFollowUpError(null);
    nearBottomRef.current = true;
    try {
      await api.followUpDelegationRun(delegationNode.runId, trimmed);
      setDraft('');
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto';
      }
      requestAnimationFrame(() => {
        const el = scrollRef.current;
        if (el) el.scrollTop = el.scrollHeight;
      });
    } catch (err) {
      setFollowUpError(err instanceof Error ? err.message : String(err));
    } finally {
      setSendingFollowUp(false);
    }
  };

  const hasTokenTelemetry = Boolean(
    latestRunForTelemetry &&
      (latestRunForTelemetry.inputTokens ||
        latestRunForTelemetry.outputTokens ||
        latestRunForTelemetry.contextUsedTokens)
  );
  const contextPct =
    latestRunForTelemetry?.contextUsedTokens && latestRunForTelemetry?.contextWindowSize
      ? Math.max(
          1,
          Math.round(
            (latestRunForTelemetry.contextUsedTokens / latestRunForTelemetry.contextWindowSize) *
              100
          )
        )
      : null;

  return (
    <aside className="fixed inset-0 z-40 flex h-full w-full flex-col bg-white pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] md:static md:inset-auto md:z-auto md:w-[460px] md:shrink-0 md:border-l md:border-slate-200/90 md:pt-0 md:pb-0 xl:w-[540px]">
      {/* Pure White Sticky Header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-white px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200/80 bg-white shadow-2xs">
            <AgentBrandIcon agentId={delegationNode.agentId} size={15} />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[13px] font-semibold text-slate-900">{roleLabel}</span>
              {friendlyModel && (
                <span className="truncate font-mono text-[10.5px] text-slate-400">
                  {friendlyModel}
                </span>
              )}
              {isReadOnly && (
                <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-medium text-sky-700">
                  <Lock className="h-2.5 w-2.5" />
                  <span>{t.delegationCard.readOnlyBadge}</span>
                </span>
              )}
              {isIsolatedEphemeral && !isReadOnly && (
                <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-medium text-teal-700">
                  <GitFork className="h-2.5 w-2.5" />
                  <span>{t.delegationCard.isolatedWorktreeBadge}</span>
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-[10.5px] text-slate-400">
              <span>{t.delegationCard.badge}</span>
              {totalMs > 0 && (
                <>
                  <span>·</span>
                  <span className="font-mono">{formatDuration(totalMs, locale)}</span>
                </>
              )}
              {followUpTurns.length > 0 && (
                <>
                  <span>·</span>
                  <span className="text-violet-600">
                    +{followUpTurns.length} {t.delegationCard.followUpTurnsUnit}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => onTrace(delegationNode.id)}
            title={t.chat.treeLink}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-500 transition hover:bg-slate-100 hover:text-sky-600"
          >
            <GitFork className="h-3.5 w-3.5" />
            <span>{t.chat.treeLink}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Full-Height Scrollable Conversation Thread (Initial Delegation + Multi-Turn Follow-Ups) */}
      <div
        ref={scrollRef}
        onScroll={() => {
          const el = scrollRef.current;
          if (!el) return;
          nearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
        }}
        className="flex-1 space-y-4 overflow-y-auto bg-white px-4 py-3.5"
      >
        {/* Turn 1: Collapsible Initial Delegated Instruction */}
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/75 px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-slate-500">
              {t.delegationCard.delegatedInstruction}
            </span>
            {isLongInstruction && (
              <button
                type="button"
                onClick={() => setInstructionExpanded((v) => !v)}
                className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[11px] font-medium text-sky-600 transition hover:bg-sky-50 hover:text-sky-700"
              >
                <span>
                  {instructionExpanded
                    ? t.delegationCard.collapseInstruction
                    : t.delegationCard.expandInstruction}
                </span>
                <ChevronDown
                  className={`h-3 w-3 transition-transform duration-200 ${
                    instructionExpanded ? 'rotate-180' : ''
                  }`}
                />
              </button>
            )}
          </div>
          <p
            className={`mt-1 whitespace-pre-wrap break-words text-[12.5px] leading-relaxed text-slate-800 ${
              isLongInstruction && !instructionExpanded ? 'line-clamp-3' : ''
            }`}
          >
            {delegationNode.content}
          </p>
        </div>

        {/* Turn 1: Execution Trace + Markdown Response + Subagent Deck */}
        <DelegatedTurnSegments
          taskId={delegationNode.taskId}
          executionNodes={executionNodes}
          run={run}
          startIso={delegationNode.createdAt}
          worktreePath={worktreePath}
          streamingNodeIds={streamingNodeIds}
          onTrace={onTrace}
          onOpenFile={onOpenFile}
        />

        {/* Turn 2+: Follow-Up Conversation Turns */}
        {followUpTurns.map((turn) => (
          <div key={turn.runId} className="space-y-3 border-t border-slate-100 pt-3.5">
            <div className="flex justify-end">
              <div className="max-w-[88%] rounded-2xl rounded-tr-sm border border-sky-200/75 bg-sky-50/80 px-3.5 py-2 text-[12.5px] leading-relaxed text-slate-800 shadow-2xs">
                <p className="whitespace-pre-wrap break-words">{turn.promptNode.content}</p>
                <div className="mt-1 text-right font-mono text-[10px] text-slate-400">
                  {formatShortTime(turn.promptNode.createdAt)}
                </div>
              </div>
            </div>

            <DelegatedTurnSegments
              taskId={delegationNode.taskId}
              executionNodes={turn.executionNodes}
              run={turn.run}
              startIso={turn.promptNode.createdAt}
              worktreePath={worktreePath}
              streamingNodeIds={streamingNodeIds}
              onTrace={onTrace}
              onOpenFile={onOpenFile}
            />
          </div>
        ))}
      </div>

      {/* Interactive Follow-Up Composer + Telemetry Footer */}
      <div className="border-t border-slate-200/80 bg-white px-4 pt-2.5 pb-3">
        {followUpError && (
          <div className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-700">
            <span className="truncate">{followUpError}</span>
            <button
              type="button"
              onClick={() => setFollowUpError(null)}
              className="shrink-0 text-rose-500 hover:text-rose-700"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}

        <div className="flex items-end gap-2 rounded-xl border border-slate-200/90 bg-slate-50/60 px-3 py-2 transition focus-within:border-sky-400 focus-within:bg-white focus-within:ring-2 focus-within:ring-sky-500/15">
          <textarea
            ref={textareaRef}
            rows={1}
            value={draft}
            disabled={isQueued || sendingFollowUp}
            placeholder={
              isQueued ? t.delegationCard.waitingPriorStep : t.delegationCard.followUpPlaceholder
            }
            onChange={(e) => {
              setDraft(e.target.value);
              const el = e.currentTarget;
              el.style.height = 'auto';
              el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void handleSendFollowUp();
              }
            }}
            className="max-h-[120px] min-h-[24px] flex-1 resize-none bg-transparent text-[12.5px] leading-relaxed text-slate-800 placeholder:text-slate-400 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
          />

          {isThreadRunning && activeThreadRun ? (
            <button
              type="button"
              disabled={actionBusy !== null}
              onClick={() => {
                setActionBusy('stop');
                void api.cancelRun(activeThreadRun.id).finally(() => setActionBusy(null));
              }}
              title={t.delegationCard.stopStep}
              className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg bg-rose-500 px-2.5 text-[11.5px] font-medium text-white shadow-2xs transition hover:bg-rose-600 disabled:opacity-50"
            >
              <Square className="h-2.5 w-2.5 fill-current" />
              <span>{t.delegationCard.stopStep}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={!draft.trim() || sendingFollowUp || isQueued}
              onClick={() => void handleSendFollowUp()}
              title={t.delegationCard.followUpSend}
              className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg bg-slate-900 px-2.5 text-[11.5px] font-medium text-white shadow-2xs transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
            >
              {sendingFollowUp ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Send className="h-3 w-3" />
              )}
              <span>{t.delegationCard.followUpSend}</span>
            </button>
          )}
        </div>

        {/* Subtle Status & Action Bar */}
        <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-slate-400">
          <div className="flex flex-wrap items-center gap-1.5 font-mono">
            {isThreadRunning ? (
              <span className="inline-flex items-center gap-1.5 font-sans text-sky-600">
                <Loader2 className="h-3 w-3 animate-spin" />
                <span>{t.delegationCard.running}</span>
              </span>
            ) : isQueued ? (
              <span className="inline-flex items-center gap-1.5 font-sans text-slate-500">
                <Clock className="h-3 w-3 text-slate-400" />
                <span>{t.delegationCard.queued}</span>
              </span>
            ) : (
              <>
                <span className="font-sans text-slate-500">
                  {isFailed
                    ? t.delegationCard.failed
                    : isCancelled
                      ? t.delegationCard.cancelled
                      : isRateLimited
                        ? t.delegationCard.rateLimited
                        : t.delegationCard.completed}
                </span>
                {totalMs > 0 && (
                  <>
                    <span>·</span>
                    <span>{formatDuration(totalMs, locale)}</span>
                  </>
                )}
                {isCompleted && hasTokenTelemetry && latestRunForTelemetry && (
                  <>
                    {typeof latestRunForTelemetry.inputTokens === 'number' &&
                      latestRunForTelemetry.inputTokens > 0 && (
                        <>
                          <span>·</span>
                          <span>↑ {formatCompactTokens(latestRunForTelemetry.inputTokens)}</span>
                        </>
                      )}
                    {typeof latestRunForTelemetry.outputTokens === 'number' &&
                      latestRunForTelemetry.outputTokens > 0 && (
                        <>
                          <span>·</span>
                          <span>↓ {formatCompactTokens(latestRunForTelemetry.outputTokens)}</span>
                        </>
                      )}
                    {contextPct !== null && (
                      <>
                        <span>·</span>
                        <span className="font-sans">
                          {t.trace.contextUsed} {contextPct}%
                        </span>
                      </>
                    )}
                  </>
                )}
              </>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {(isFailed || isCancelled || isRateLimited) && (
              <button
                type="button"
                disabled={actionBusy !== null}
                onClick={() => {
                  setActionBusy('retry');
                  void api
                    .retryDelegationRun(delegationNode.runId)
                    .finally(() => setActionBusy(null));
                }}
                className="inline-flex items-center gap-1 rounded-md border border-sky-200/80 bg-white px-2 py-0.5 text-[10.5px] font-medium text-sky-700 transition hover:bg-sky-50 disabled:opacity-50"
              >
                <RotateCcw className="h-3 w-3" />
                <span>{t.delegationCard.retryStep}</span>
              </button>
            )}
            {(delegationMode === 'pipeline' ||
              delegationMode === 'dag' ||
              delegationMode === 'loop') &&
              (isRootRunning || isFailed || isCancelled || isRateLimited || isQueued) && (
                <button
                  type="button"
                  disabled={actionBusy !== null}
                  onClick={() => {
                    setActionBusy('skip');
                    void api
                      .skipDelegationRun(delegationNode.runId)
                      .finally(() => setActionBusy(null));
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-amber-200/80 bg-white px-2 py-0.5 text-[10.5px] font-medium text-amber-700 transition hover:bg-amber-50 disabled:opacity-50"
                >
                  <SkipForward className="h-3 w-3" />
                  <span>{t.delegationCard.skipStep}</span>
                </button>
              )}
            {combinedCopyText && (
              <button
                type="button"
                onClick={() => void handleCopyOutput()}
                className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10.5px] font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
              >
                {copied ? (
                  <Check className="h-3 w-3 text-emerald-600" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                <span>{copied ? t.delegationCard.copiedResult : t.delegationCard.copyResult}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
