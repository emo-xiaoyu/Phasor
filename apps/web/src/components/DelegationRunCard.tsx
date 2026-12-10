import type { AgentId, EventNode, ReasoningEffort, Run } from '@phasor/protocol';
import {
  AlertTriangle,
  ArrowDown,
  Ban,
  Bot,
  Check,
  ChevronRight,
  Clock,
  Copy,
  FileOutput,
  GitFork,
  Loader2,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  SkipForward,
  Square,
  X
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { useI18n } from '../i18n';
import { extractSubagentWorkers } from '../lib/subagent-tracker';
import { type OpenFileOptions, usePhasorStore } from '../store';
import { AgentBrandIcon } from './AgentBrandIcon';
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

function MainSessionOrb({ isRunning }: { isRunning: boolean }) {
  return (
    <div className="relative flex h-16 w-16 items-center justify-center">
      <svg
        viewBox="0 0 64 64"
        className={`pointer-events-none absolute inset-0 h-full w-full ${
          isRunning ? 'phasor-orb-orbit-fast' : 'phasor-orb-orbit'
        }`}
        aria-hidden="true"
      >
        <circle
          cx="32"
          cy="32"
          r="27.5"
          fill="none"
          stroke={isRunning ? 'rgba(14, 165, 233, 0.34)' : 'rgba(52, 168, 108, 0.28)'}
          strokeWidth="1"
          strokeDasharray="16 7 3 6 24 8 2 6"
          strokeLinecap="round"
        />
        <circle
          cx="32"
          cy="32"
          r="23.5"
          fill="none"
          stroke={isRunning ? 'rgba(16, 185, 129, 0.32)' : 'rgba(52, 168, 108, 0.2)'}
          strokeWidth="0.9"
          strokeDasharray="2 5"
          strokeLinecap="round"
        />
        <circle
          cx="32"
          cy="4.5"
          r="1.7"
          fill={isRunning ? '#0ea5e9' : '#4fa874'}
          opacity="0.85"
        />
        <circle
          cx="55.5"
          cy="44"
          r="1.3"
          fill={isRunning ? '#10b981' : '#68b989'}
          opacity="0.7"
        />
        <circle
          cx="11"
          cy="46"
          r="1.1"
          fill={isRunning ? '#8b5cf6' : '#85c9a0'}
          opacity="0.65"
        />
      </svg>

      <span
        className={`pointer-events-none absolute h-11 w-11 rounded-full blur-md transition-opacity ${
          isRunning ? 'bg-emerald-400/35 opacity-100' : 'bg-emerald-400/20 opacity-85'
        }`}
      />

      <span className="phasor-main-orb relative z-10 block h-10 w-10 rounded-full" />
    </div>
  );
}

export interface DelegationRunEntry {
  runId: string;
  run?: Run;
  delegationNode: EventNode;
  executionNodes: EventNode[];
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

export interface DelegationGroupCardProps {
  entries: DelegationRunEntry[];
  delegationMode?: 'parallel' | 'pipeline' | null;
  mainAgentId: AgentId;
  mainModel?: string | null;
  selectedRunId?: string | null;
  onOpenDetail: (runId: string) => void;
  onTrace: (id: string) => void;
}

function DelegatedAgentCard({
  delegationNode,
  executionNodes,
  run,
  delegationMode = null,
  stepNumber = null,
  isSelected = false,
  onOpenDetail,
  onTrace
}: {
  delegationNode: EventNode;
  executionNodes: EventNode[];
  run?: Run;
  delegationMode?: 'parallel' | 'pipeline' | null;
  stepNumber?: number | null;
  isSelected?: boolean;
  onOpenDetail: (runId: string) => void;
  onTrace: (id: string) => void;
}) {
  const { t, locale } = useI18n();
  const agents = usePhasorStore((s) => s.agents);
  const [actionBusy, setActionBusy] = useState<'stop' | 'retry' | 'skip' | null>(null);

  const isRunning = run?.status === 'running';
  const isQueued = run?.status === 'queued';
  const isCancelled = run?.status === 'cancelled';
  const isFailed = run?.status === 'failed';
  const isRateLimited = run?.status === 'rate_limited';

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
      ? specialist.nameZh ?? `@${delegationNode.agentId}`
      : specialist.nameEn ?? `@${delegationNode.agentId}`
    : targetAgentObj?.label ?? `@${delegationNode.agentId}`;

  const rawModel =
    run?.model ??
    (typeof delegationNode.meta?.model === 'string' && delegationNode.meta.model
      ? delegationNode.meta.model
      : null);
  const friendlyModel = rawModel
    ? targetAgentObj?.models?.find((m) => m.id === rawModel)?.label ?? rawModel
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
        ? Math.max(
            0,
            Date.parse(executionNodes[executionNodes.length - 1].createdAt) - runStartMs
          )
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
      return stripMarkdownPreview(messageNodes[messageNodes.length - 1].content);
    }
    if (errorNodes.length > 0) {
      const lastErr = errorNodes[errorNodes.length - 1];
      return `${lastErr.title}: ${formatReadableError(lastErr.content)}`;
    }
    if (summaryParts.length > 0) {
      return summaryParts.join(' · ');
    }
    return t.delegationCard.noEventsYet;
  }, [isQueued, isRunning, activePlanTitle, executionNodes, messageNodes, errorNodes, summaryParts, t]);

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
    <div className="relative overflow-hidden rounded-[15px] bg-white">
      {isRunning && <div className="phasor-delegation-sheen" aria-hidden="true" />}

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
        className="group relative z-10 cursor-pointer select-none bg-white px-4 py-3 transition hover:bg-slate-50/40"
      >
        <div className="flex items-center justify-between gap-2 text-[11.5px]">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-400">
            <GitFork className="h-3.5 w-3.5 text-slate-400" />
            <span>{t.delegationCard.badge}</span>
            {stepNumber != null && (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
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
          </span>
          <span className={`inline-flex items-center gap-1 font-medium ${statusMeta.textClass}`}>
            {statusMeta.icon}
            <span>{statusMeta.label}</span>
          </span>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-slate-200/80 bg-white shadow-2xs">
            <AgentBrandIcon agentId={delegationNode.agentId} size={14} />
          </span>
          <span className="text-[13.5px] font-semibold text-slate-900">{roleLabel}</span>
          {friendlyModel && (
            <span className="font-mono text-[11px] text-slate-400">{friendlyModel}</span>
          )}
          {effortLabel && (
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">
              {effortLabel}
            </span>
          )}
        </div>

        <p className="mt-2 line-clamp-2 whitespace-pre-wrap text-[13px] leading-[1.55] text-slate-800">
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

        <div className="mt-2.5 flex items-center justify-between gap-2 text-[11.5px]">
          <div className="flex min-w-0 items-center gap-2 text-slate-400">
            {!isQueued && totalMs > 0 && (
              <span className="font-mono">{formatDuration(totalMs, locale)}</span>
            )}
            {summaryParts.length > 0 && (
              <>
                {!isQueued && totalMs > 0 && <span className="text-slate-300">·</span>}
                <span className="truncate">{summaryParts.join(' · ')}</span>
              </>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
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

            {delegationMode === 'pipeline' &&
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

            <span className="inline-flex items-center gap-0.5 font-medium text-amber-600 transition group-hover:text-amber-700">
              <span>{t.delegationCard.details}</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </span>
          </div>
        </div>
      </div>
    </div>
  );

  if (isRunning) {
    return <div className="phasor-delegation-running">{cardInner}</div>;
  }

  return (
    <div
      className={`rounded-2xl border bg-white transition-all ${
        isSelected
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

  if (entries.length === 0) return null;

  const firstEntry = entries[0];
  const firstNode = firstEntry.delegationNode;
  const anyRunning = entries.some((e) => e.run?.status === 'running');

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
    ? fromAgentObj?.models?.find((m) => m.id === rawFromModel)?.label ?? rawFromModel
    : null;

  const dispatchTime = formatShortTime(firstNode.createdAt ?? firstEntry.run?.startedAt);
  const handleLabels = entries.map((e) => {
    const spec = e.delegationNode.meta?.specialist as { handle?: string } | null | undefined;
    return spec?.handle ?? e.delegationNode.agentId;
  });

  const isMulti = entries.length > 1;
  const modeLabel =
    isMulti && delegationMode === 'pipeline'
      ? t.delegationCard.pipelineMode
      : isMulti
        ? t.delegationCard.parallelMode
        : null;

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
          </span>
        )}
      </div>

      {/* Single Main Session Jade Orb + Direct or Branching Optical Connector + Delegated Card(s) */}
      {!isMulti ? (
        <div
          className="flex items-start"
          data-node-id={firstNode.id}
          data-run-id={firstEntry.runId}
        >
          <div className="hidden w-[78px] shrink-0 flex-col items-center pt-2.5 sm:flex">
            <MainSessionOrb isRunning={anyRunning} />
            <span className="mt-1.5 text-[12px] font-medium text-slate-700">
              {t.delegationCard.mainSession}
            </span>
            {dispatchTime && (
              <span className="mt-0.5 font-mono text-[10.5px] text-slate-400">
                {dispatchTime} {t.delegationCard.dispatchedAt}
              </span>
            )}
          </div>

          {/* Wide Optical Pulse Laser Bridge (aligned with Orb center) */}
          <div className="relative mt-[32px] hidden h-5 w-20 shrink-0 items-center sm:flex md:w-28">
            <div
              className={`relative h-[2px] w-full overflow-hidden rounded-full ${
                anyRunning
                  ? 'bg-gradient-to-r from-emerald-200/90 via-sky-200/90 to-violet-200/90'
                  : 'bg-gradient-to-r from-emerald-200/70 via-slate-200/90 to-slate-200/90'
              }`}
            >
              {anyRunning && (
                <>
                  <span className="phasor-delegation-wire-pulse absolute inset-y-0 left-0 w-[46%] rounded-full" />
                  <span className="phasor-delegation-wire-pulse phasor-delegation-wire-pulse-delayed absolute inset-y-0 left-0 w-[34%] rounded-full opacity-80" />
                </>
              )}
            </div>

            <span
              className={`pointer-events-none absolute left-0 h-2 w-2 -translate-x-1/2 rounded-full transition-all ${
                anyRunning
                  ? 'bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.9)] phasor-orb-pulse'
                  : 'bg-emerald-300/80'
              }`}
            />

            <span
              className={`pointer-events-none absolute right-0 h-2 w-2 translate-x-1/2 rounded-full transition-all ${
                anyRunning
                  ? 'bg-sky-400 shadow-[0_0_9px_rgba(14,165,233,0.95)] phasor-orb-pulse'
                  : 'bg-slate-300/90'
              }`}
            />
          </div>

          <div className="min-w-0 flex-1">
            <DelegatedAgentCard
              delegationNode={firstNode}
              executionNodes={firstEntry.executionNodes}
              run={firstEntry.run}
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
              <MainSessionOrb isRunning={anyRunning} />
              <span className="mt-1.5 text-[12px] font-medium text-slate-700">
                {t.delegationCard.mainSession}
              </span>
              {dispatchTime && (
                <span className="mt-0.5 whitespace-nowrap font-mono text-[10.5px] text-slate-400">
                  {dispatchTime} {t.delegationCard.dispatchedAt}
                </span>
              )}
            </div>

            {/* Horizontal trunk rail from Orb equator to vertical fan-out spine */}
            <div className="relative mb-[38px] flex h-5 w-8 shrink-0 items-center md:w-12">
              <div
                className={`relative h-[2px] w-full overflow-hidden rounded-full ${
                  anyRunning
                    ? 'bg-gradient-to-r from-emerald-200/90 via-sky-200/90 to-sky-300/90'
                    : 'bg-gradient-to-r from-emerald-200/70 to-slate-200/90'
                }`}
              >
                {anyRunning && (
                  <span className="phasor-delegation-wire-pulse absolute inset-y-0 left-0 w-[55%] rounded-full" />
                )}
              </div>

              <span
                className={`pointer-events-none absolute left-0 h-2 w-2 -translate-x-1/2 rounded-full transition-all ${
                  anyRunning
                    ? 'bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.9)] phasor-orb-pulse'
                    : 'bg-emerald-300/80'
                }`}
              />

              <span
                className={`pointer-events-none absolute right-0 z-10 h-2 w-2 translate-x-1/2 rounded-full transition-all ${
                  anyRunning
                    ? 'bg-sky-400 shadow-[0_0_8px_rgba(14,165,233,0.9)]'
                    : 'bg-slate-300/90'
                }`}
              />
            </div>
          </div>

          {/* Fan-out or sequential pipeline stack of delegated sub-agent cards */}
          <div className="flex min-w-0 flex-1 flex-col">
            {entries.map((entry, idx) => {
              const isFirst = idx === 0;
              const isLast = idx === entries.length - 1;
              const entryRunning = entry.run?.status === 'running';
              const isPipeline = delegationMode === 'pipeline';
              const nextEntry = !isLast ? entries[idx + 1] : null;
              const relayActive =
                isPipeline &&
                entry.run?.status === 'completed' &&
                nextEntry?.run?.status === 'running';
              const relayDone =
                isPipeline &&
                entry.run?.status === 'completed' &&
                nextEntry?.run?.status === 'completed';

              return (
                <div key={entry.runId} className="flex flex-col">
                  <div
                    data-node-id={entry.delegationNode.id}
                    data-run-id={entry.runId}
                    className="relative flex items-stretch py-1.5"
                  >
                    {/* Vertical spine segment + horizontal branch rail */}
                    <div className="relative hidden w-12 shrink-0 items-center sm:flex md:w-16">
                      <span
                        aria-hidden="true"
                        className={`pointer-events-none absolute left-0 w-[2px] -translate-x-1/2 ${
                          anyRunning ? 'bg-sky-200/90' : 'bg-slate-200/90'
                        } ${
                          isFirst
                            ? 'top-1/2 bottom-0'
                            : isLast
                              ? 'top-0 bottom-1/2'
                              : 'top-0 bottom-0'
                        }`}
                      />
                      <div
                        className={`relative h-[2px] w-full overflow-hidden rounded-r-full ${
                          entryRunning
                            ? 'bg-gradient-to-r from-sky-200/90 via-sky-300/90 to-violet-200/90'
                            : 'bg-slate-200/90'
                        }`}
                      >
                        {entryRunning && (
                          <>
                            <span className="phasor-delegation-wire-pulse absolute inset-y-0 left-0 w-[46%] rounded-full" />
                            <span className="phasor-delegation-wire-pulse phasor-delegation-wire-pulse-delayed absolute inset-y-0 left-0 w-[34%] rounded-full opacity-80" />
                          </>
                        )}
                      </div>
                      <span
                        className={`pointer-events-none absolute right-0 h-2 w-2 translate-x-1/2 rounded-full transition-all ${
                          entryRunning
                            ? 'bg-sky-400 shadow-[0_0_9px_rgba(14,165,233,0.95)] phasor-orb-pulse'
                            : 'bg-slate-300/90'
                        }`}
                      />
                    </div>

                    <div className="min-w-0 flex-1">
                      <DelegatedAgentCard
                        delegationNode={entry.delegationNode}
                        executionNodes={entry.executionNodes}
                        run={entry.run}
                        delegationMode={delegationMode}
                        stepNumber={isPipeline ? idx + 1 : null}
                        isSelected={selectedRunId === entry.runId}
                        onOpenDetail={onOpenDetail}
                        onTrace={onTrace}
                      />
                    </div>
                  </div>

                  {/* Pipeline Vertical Relay Connector between Step i and Step i+1 */}
                  {isPipeline && !isLast && (
                    <div className="relative flex items-center">
                      <div className="relative hidden w-12 shrink-0 sm:block md:w-16">
                        <span
                          aria-hidden="true"
                          className={`pointer-events-none absolute left-0 top-[-6px] bottom-[-6px] w-[2px] -translate-x-1/2 ${
                            anyRunning ? 'bg-sky-200/90' : 'bg-slate-200/90'
                          }`}
                        />
                      </div>
                      <div className="flex flex-1 items-center justify-center py-0.5">
                        <div
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium transition ${
                            relayActive
                              ? 'border-sky-200 bg-sky-50 text-sky-700 shadow-2xs'
                              : relayDone
                                ? 'border-emerald-200 bg-emerald-50/70 text-emerald-700'
                                : 'border-slate-200/80 bg-slate-50/80 text-slate-400'
                          }`}
                        >
                          <ArrowDown
                            className={`h-2.5 w-2.5 ${relayActive ? 'animate-bounce text-sky-500' : ''}`}
                          />
                          <span>{t.delegationCard.relayHandoff}</span>
                        </div>
                      </div>
                    </div>
                  )}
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
 * Pure-white right-side drawer that displays the complete live/historical execution
 * (thinking steps, tool calls, approvals, markdown responses, artifacts, errors)
 * for a clicked delegation card without stretching the main chat stream.
 */
export function DelegationDetailDrawer({
  delegationNode,
  executionNodes,
  run,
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
  delegationMode?: 'parallel' | 'pipeline' | null;
  worktreePath?: string;
  streamingNodeIds: Record<string, boolean>;
  onClose: () => void;
  onTrace: (id: string) => void;
  onOpenFile: (filePath: string, options?: OpenFileOptions) => void;
}) {
  const { t, locale } = useI18n();
  const agents = usePhasorStore((s) => s.agents);
  const [copied, setCopied] = useState(false);
  const [actionBusy, setActionBusy] = useState<'stop' | 'retry' | 'skip' | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const nearBottomRef = useRef(true);

  const isRunning = run?.status === 'running';
  const isQueued = run?.status === 'queued';
  const isFailed = run?.status === 'failed';
  const isCancelled = run?.status === 'cancelled';
  const isRateLimited = run?.status === 'rate_limited';
  const isCompleted = !isRunning && !isQueued && !isFailed && !isCancelled && !isRateLimited;

  const targetAgentObj = agents.find((a) => a.id === delegationNode.agentId);
  const specialist = delegationNode.meta?.specialist as
    | { id?: string; handle?: string; nameZh?: string; nameEn?: string }
    | null
    | undefined;
  const roleLabel = specialist
    ? locale === 'zh'
      ? specialist.nameZh ?? `@${delegationNode.agentId}`
      : specialist.nameEn ?? `@${delegationNode.agentId}`
    : targetAgentObj?.label ?? `@${delegationNode.agentId}`;

  const rawModel =
    run?.model ??
    (typeof delegationNode.meta?.model === 'string' && delegationNode.meta.model
      ? delegationNode.meta.model
      : null);
  const friendlyModel = rawModel
    ? targetAgentObj?.models?.find((m) => m.id === rawModel)?.label ?? rawModel
    : null;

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

  const messageNodes = useMemo(
    () => executionNodes.filter((n) => n.type === 'message'),
    [executionNodes]
  );
  const combinedCopyText = useMemo(
    () => messageNodes.map((m) => m.content).join('\n\n').trim(),
    [messageNodes]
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
        ? Math.max(
            0,
            Date.parse(executionNodes[executionNodes.length - 1].createdAt) - runStartMs
          )
        : 0;

  const lastExecLen =
    executionNodes.length > 0 ? executionNodes[executionNodes.length - 1].content.length : 0;
  useEffect(() => {
    if (!isRunning) return;
    const el = scrollRef.current;
    if (!el || !nearBottomRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [isRunning, executionNodes.length, lastExecLen]);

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

  const hasTokenTelemetry = Boolean(
    run && (run.inputTokens || run.outputTokens || run.contextUsedTokens)
  );
  const contextPct =
    run?.contextUsedTokens && run?.contextWindowSize
      ? Math.max(1, Math.round((run.contextUsedTokens / run.contextWindowSize) * 100))
      : null;

  return (
    <aside className="phasor-animate-in flex h-full w-[420px] shrink-0 flex-col border-l border-slate-200/90 bg-white xl:w-[460px]">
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
            </div>
            <div className="flex items-center gap-1.5 text-[10.5px] text-slate-400">
              <span>{t.delegationCard.badge}</span>
              {totalMs > 0 && (
                <>
                  <span>·</span>
                  <span className="font-mono">{formatDuration(totalMs, locale)}</span>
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

      {/* Delegated Prompt Strip */}
      <div className="border-b border-slate-100 bg-white px-4 py-2.5">
        <div className="text-[10.5px] font-medium text-slate-400">
          {locale === 'zh' ? '委派指令' : 'Delegated Instruction'}
        </div>
        <p className="mt-1 whitespace-pre-wrap text-[12.5px] leading-relaxed text-slate-800">
          {delegationNode.content}
        </p>
      </div>

      {/* Full-Height Pure White Scrollable Execution Process */}
      <div
        ref={scrollRef}
        onScroll={() => {
          const el = scrollRef.current;
          if (!el) return;
          nearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
        }}
        className="flex-1 space-y-3 overflow-y-auto bg-white px-4 py-3"
      >
        {segments.length === 0 ? (
          <div className="flex items-center gap-2 py-4 text-xs text-slate-400">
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
        ) : (
          segments.map((seg, segIdx) => {
            if (seg.kind === 'trace') {
              const prevSeg = segIdx > 0 ? segments[segIdx - 1] : null;
              const nextSeg = segIdx < segments.length - 1 ? segments[segIdx + 1] : null;
              const segStartMs =
                prevSeg && prevSeg.kind !== 'trace'
                  ? Date.parse(prevSeg.node.createdAt)
                  : runStartMs;
              const segEndMs = nextSeg
                ? Date.parse(
                    nextSeg.kind === 'trace'
                      ? nextSeg.nodes[0].createdAt
                      : nextSeg.node.createdAt
                  )
                : runEndMs;
              const isSegActive = isRunning && segIdx === segments.length - 1;

              return (
                <div key={seg.id} className="-ml-6">
                  <ExecutionTraceView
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
              const isApproved = titleLower.startsWith('approved');
              const isRejected = titleLower.startsWith('rejected');
              const tone = isApproved
                ? {
                    box: 'border-emerald-200/85 bg-emerald-50/50 text-emerald-900',
                    icon: <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  }
                : isRejected
                  ? {
                      box: 'border-rose-200/85 bg-rose-50/50 text-rose-900',
                      icon: <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-rose-600" />
                    }
                  : {
                      box: 'border-amber-200/85 bg-amber-50/60 text-amber-950',
                      icon: <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                    };
              return (
                <div
                  key={seg.node.id}
                  data-node-id={seg.node.id}
                  className={`rounded-xl border px-3 py-2 text-[11.5px] ${tone.box}`}
                >
                  <div className="flex items-center gap-1.5 font-semibold">
                    {tone.icon}
                    <span className="truncate">{seg.node.title}</span>
                  </div>
                  {seg.node.content && (
                    <p className="mt-1 whitespace-pre-wrap break-words text-[11px] opacity-85">
                      {seg.node.content}
                    </p>
                  )}
                </div>
              );
            }

            if (seg.kind === 'message') {
              return (
                <div
                  key={seg.node.id}
                  data-node-id={seg.node.id}
                  className="rounded-xl border border-slate-100 bg-white px-3 py-2"
                >
                  <MarkdownView
                    content={seg.node.content}
                    isStreaming={Boolean(streamingNodeIds[seg.node.id])}
                    onOpenFile={onOpenFile}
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
          })
        )}

        {subagentWorkers.length > 0 && (
          <LiveSubagentDeck
            taskId={delegationNode.taskId}
            workers={subagentWorkers}
            isTurnActive={isRunning}
          />
        )}
      </div>

      {/* Pure White Footer */}
      <div className="flex items-center justify-between gap-2 border-t border-slate-100 bg-white px-4 py-2 text-[11px] text-slate-400">
        <div className="flex flex-wrap items-center gap-1.5 font-mono">
          {isRunning ? (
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
              {isCompleted && hasTokenTelemetry && run && (
                <>
                  {typeof run.inputTokens === 'number' && run.inputTokens > 0 && (
                    <>
                      <span>·</span>
                      <span>↑ {formatCompactTokens(run.inputTokens)}</span>
                    </>
                  )}
                  {typeof run.outputTokens === 'number' && run.outputTokens > 0 && (
                    <>
                      <span>·</span>
                      <span>↓ {formatCompactTokens(run.outputTokens)}</span>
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
          {isRunning && (
            <button
              type="button"
              disabled={actionBusy !== null}
              onClick={() => {
                setActionBusy('stop');
                void api.cancelRun(delegationNode.runId).finally(() => setActionBusy(null));
              }}
              className="inline-flex items-center gap-1 rounded-md border border-rose-200/80 bg-white px-2 py-1 text-[10.5px] font-medium text-rose-600 transition hover:bg-rose-50 disabled:opacity-50"
            >
              <Square className="h-2.5 w-2.5 fill-current" />
              <span>{t.delegationCard.stopStep}</span>
            </button>
          )}
          {(isFailed || isCancelled || isRateLimited) && (
            <button
              type="button"
              disabled={actionBusy !== null}
              onClick={() => {
                setActionBusy('retry');
                void api.retryDelegationRun(delegationNode.runId).finally(() => setActionBusy(null));
              }}
              className="inline-flex items-center gap-1 rounded-md border border-sky-200/80 bg-white px-2 py-1 text-[10.5px] font-medium text-sky-700 transition hover:bg-sky-50 disabled:opacity-50"
            >
              <RotateCcw className="h-3 w-3" />
              <span>{t.delegationCard.retryStep}</span>
            </button>
          )}
          {delegationMode === 'pipeline' &&
            (isRunning || isFailed || isCancelled || isRateLimited || isQueued) && (
              <button
                type="button"
                disabled={actionBusy !== null}
                onClick={() => {
                  setActionBusy('skip');
                  void api.skipDelegationRun(delegationNode.runId).finally(() => setActionBusy(null));
                }}
                className="inline-flex items-center gap-1 rounded-md border border-amber-200/80 bg-white px-2 py-1 text-[10.5px] font-medium text-amber-700 transition hover:bg-amber-50 disabled:opacity-50"
              >
                <SkipForward className="h-3 w-3" />
                <span>{t.delegationCard.skipStep}</span>
              </button>
            )}
          {combinedCopyText && (
            <button
              type="button"
              onClick={() => void handleCopyOutput()}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10.5px] font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
            >
              {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
              <span>
                {copied
                  ? locale === 'zh'
                    ? '已复制'
                    : 'Copied'
                  : locale === 'zh'
                    ? '复制结果'
                    : 'Copy'}
              </span>
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
