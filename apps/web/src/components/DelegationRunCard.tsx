import type { AgentId, EventNode, ReasoningEffort, Run } from '@phasor/protocol';
import {
  AlertTriangle,
  Ban,
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FileOutput,
  GitFork,
  Loader2,
  ShieldAlert,
  ShieldCheck
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import { extractSubagentWorkers } from '../lib/subagent-tracker';
import { usePhasorStore } from '../store';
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
      {/* Delicate segmented orbital halo around the 3D jade sphere */}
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

      {/* Soft ambient jade glow */}
      <span
        className={`pointer-events-none absolute h-11 w-11 rounded-full blur-md transition-opacity ${
          isRunning ? 'bg-emerald-400/35 opacity-100' : 'bg-emerald-400/20 opacity-85'
        }`}
      />

      {/* Luminous 3D radial-shaded jade pearl sphere */}
      <span className="phasor-main-orb relative z-10 block h-10 w-10 rounded-full" />
    </div>
  );
}

export interface DelegationRunCardProps {
  delegationNode: EventNode;
  executionNodes: EventNode[];
  run?: Run;
  mainAgentId: AgentId;
  mainModel?: string | null;
  worktreePath?: string;
  streamingNodeIds: Record<string, boolean>;
  focusedNodeId?: string | null;
  onTrace: (id: string) => void;
  onOpenFile: (filePath: string) => void;
}

export function DelegationRunCard({
  delegationNode,
  executionNodes,
  run,
  mainAgentId,
  mainModel,
  worktreePath,
  streamingNodeIds,
  focusedNodeId,
  onTrace,
  onOpenFile
}: DelegationRunCardProps) {
  const { t, locale } = useI18n();
  const agents = usePhasorStore((s) => s.agents);
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);

  const innerScrollRef = useRef<HTMLDivElement>(null);
  const innerNearBottomRef = useRef(true);

  const isRunning = run?.status === 'running';
  const isQueued = run?.status === 'queued';
  const isCancelled = run?.status === 'cancelled';
  const isFailed = run?.status === 'failed';
  const isRateLimited = run?.status === 'rate_limited';
  const isCompleted = !isRunning && !isQueued && !isCancelled && !isFailed && !isRateLimited;

  const specialist = delegationNode.meta?.specialist as
    | { id?: string; handle?: string; nameZh?: string; nameEn?: string }
    | null
    | undefined;

  const fromAgentId =
    (typeof delegationNode.meta?.fromAgentId === 'string' && delegationNode.meta.fromAgentId
      ? (delegationNode.meta.fromAgentId as AgentId)
      : null) ?? mainAgentId;
  const fromAgentObj = agents.find((a) => a.id === fromAgentId);
  const fromAgentDisplayName = fromAgentObj?.label ?? fromAgentId;
  const rawFromModel =
    typeof delegationNode.meta?.fromModel === 'string' && delegationNode.meta.fromModel
      ? delegationNode.meta.fromModel
      : fromAgentId === mainAgentId
        ? (mainModel ?? null)
        : null;
  const fromModelLabel = rawFromModel
    ? fromAgentObj?.models?.find((m) => m.id === rawFromModel)?.label ?? rawFromModel
    : null;

  const targetAgentObj = agents.find((a) => a.id === delegationNode.agentId);
  const roleLabel = specialist
    ? locale === 'zh'
      ? specialist.nameZh ?? `@${delegationNode.agentId}`
      : specialist.nameEn ?? `@${delegationNode.agentId}`
    : targetAgentObj?.label ?? `@${delegationNode.agentId}`;

  const handleLabel = specialist?.handle ?? delegationNode.agentId;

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
  const dispatchTime = formatShortTime(delegationNode.createdAt ?? run?.startedAt);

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

  // Auto-expand when Process Tree focuses a node inside this delegated run
  useEffect(() => {
    if (!focusedNodeId) return;
    if (executionNodes.some((n) => n.id === focusedNodeId)) {
      setExpanded(true);
    }
  }, [focusedNodeId, executionNodes]);

  // Live timer while delegated run is active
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

  // Keep inner scroll pinned to bottom while streaming if user hasn't scrolled up
  const lastExecLen =
    executionNodes.length > 0 ? executionNodes[executionNodes.length - 1].content.length : 0;
  useEffect(() => {
    if (!expanded || !isRunning) return;
    const el = innerScrollRef.current;
    if (!el || !innerNearBottomRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [expanded, isRunning, executionNodes.length, lastExecLen]);

  const handleInnerScroll = () => {
    const el = innerScrollRef.current;
    if (!el) return;
    innerNearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
  };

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
  }, [isRunning, activePlanTitle, executionNodes, messageNodes, errorNodes, summaryParts, t]);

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
          icon: <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" />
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

  const hasTokenTelemetry = Boolean(
    run && (run.inputTokens || run.outputTokens || run.contextUsedTokens)
  );
  const contextPct =
    run?.contextUsedTokens && run?.contextWindowSize
      ? Math.max(1, Math.round((run.contextUsedTokens / run.contextWindowSize) * 100))
      : null;

  const handleCopyOutput = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!combinedCopyText) return;
    try {
      await navigator.clipboard.writeText(combinedCopyText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Ignore clipboard errors
    }
  };

  const cardInner = (
    <div className="relative overflow-hidden rounded-[15px] bg-white">
      {/* Subtle diagonal flowing light sweep while executing */}
      {isRunning && <div className="phasor-delegation-sheen" aria-hidden="true" />}

      {/* Clickable Card Body */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => setExpanded((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setExpanded((v) => !v);
          }
        }}
        className="group relative z-10 cursor-pointer select-none px-4 py-3 transition hover:bg-slate-50/40"
      >
        {/* Top Row: Delegation Label + Status */}
        <div className="flex items-center justify-between gap-2 text-[11.5px]">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-400">
            <GitFork className="h-3.5 w-3.5 text-slate-400" />
            <span>{t.delegationCard.badge}</span>
          </span>
          <span className={`inline-flex items-center gap-1 font-medium ${statusMeta.textClass}`}>
            {statusMeta.icon}
            <span>{statusMeta.label}</span>
          </span>
        </div>

        {/* Agent Identity Row */}
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200/80 bg-slate-50/80 shadow-2xs">
            <AgentBrandIcon agentId={delegationNode.agentId} size={16} />
          </span>
          <span className="text-[14px] font-semibold text-slate-900">{roleLabel}</span>
          {friendlyModel && (
            <span className="font-mono text-[11.5px] text-slate-400">{friendlyModel}</span>
          )}
          {effortLabel && (
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">
              {effortLabel}
            </span>
          )}
        </div>

        {/* Delegated Prompt */}
        <p
          className={`mt-2.5 whitespace-pre-wrap text-[13.5px] leading-[1.6] text-slate-800 ${
            expanded ? '' : 'line-clamp-2'
          }`}
        >
          {delegationNode.content}
        </p>

        {/* Divider + Live Progress / Result Preview */}
        <div className="mt-3 border-t border-slate-100 pt-2.5">
          <div className="flex items-start gap-1.5 text-[12px] leading-relaxed">
            <span className="mt-0.5 shrink-0">
              {isRunning ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-500" />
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
                  : isFailed || (errorNodes.length > 0 && messageNodes.length === 0)
                    ? 'text-rose-600'
                    : 'text-slate-600'
              }`}
            >
              {latestPreview}
            </p>
          </div>
        </div>

        {/* Footer Row: Duration & Steps | Process Tree + Details Toggle */}
        <div className="mt-3 flex items-center justify-between gap-2 text-[11.5px]">
          <div className="flex min-w-0 items-center gap-2 text-slate-400">
            {totalMs > 0 && <span className="font-mono">{formatDuration(totalMs, locale)}</span>}
            {summaryParts.length > 0 && (
              <>
                {totalMs > 0 && <span className="text-slate-300">·</span>}
                <span className="truncate">{summaryParts.join(' · ')}</span>
              </>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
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
              <span>{expanded ? t.delegationCard.collapse : t.delegationCard.details}</span>
              {expanded ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </span>
          </div>
        </div>
      </div>

      {/* Expandable Scrollable Execution Process Viewport */}
      {expanded && (
        <div className="relative z-10 border-t border-slate-200/80 bg-[#FAFBFD]">
          <div
            ref={innerScrollRef}
            onScroll={handleInnerScroll}
            className="nowheel nodrag max-h-[420px] space-y-2.5 overflow-y-auto overscroll-contain px-3.5 py-3"
          >
            {segments.length === 0 ? (
              <div className="flex items-center gap-2 py-2 text-xs text-slate-400">
                {isRunning && <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-500" />}
                <span>
                  {isRunning ? t.delegationCard.waitingOutput : t.delegationCard.noEventsYet}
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
                        box: 'border-emerald-200/85 bg-emerald-50/60 text-emerald-900',
                        icon: <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      }
                    : isRejected
                      ? {
                          box: 'border-rose-200/85 bg-rose-50/60 text-rose-900',
                          icon: <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-rose-600" />
                        }
                      : {
                          box: 'border-amber-200/85 bg-amber-50/70 text-amber-950',
                          icon: <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                        };

                  return (
                    <div
                      key={seg.node.id}
                      data-node-id={seg.node.id}
                      className={`group/item rounded-xl border px-3 py-2 text-[11.5px] ${tone.box}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5 font-semibold">
                          {tone.icon}
                          <span className="truncate">{seg.node.title}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onTrace(seg.node.id)}
                          className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium opacity-0 transition hover:bg-black/5 group-hover/item:opacity-100"
                        >
                          <GitFork className="h-3 w-3" />
                          {t.chat.traceLink}
                        </button>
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
                      className="rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5 shadow-2xs"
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
                      className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <FileOutput className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                        <span className="truncate font-medium text-emerald-900">
                          {seg.node.title}
                        </span>
                        {filePath && (
                          <button
                            type="button"
                            onClick={() => onOpenFile(filePath)}
                            className="truncate font-mono text-[11px] text-emerald-700 underline decoration-emerald-300 hover:text-emerald-900"
                          >
                            {filePath}
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onTrace(seg.node.id)}
                        className="inline-flex shrink-0 items-center gap-1 rounded px-2 py-0.5 text-[10px] font-medium text-emerald-700 hover:bg-emerald-100"
                      >
                        <GitFork className="h-3 w-3" />
                        {t.chat.traceLink}
                      </button>
                    </div>
                  );
                }

                if (seg.kind === 'error') {
                  return (
                    <div
                      key={seg.node.id}
                      data-node-id={seg.node.id}
                      className="rounded-xl border border-rose-200 bg-rose-50/80 px-3 py-2 text-xs text-rose-900"
                    >
                      <div className="mb-1 flex items-center justify-between gap-2 font-semibold">
                        <span className="inline-flex items-center gap-1.5">
                          <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />
                          {seg.node.title}
                        </span>
                        <button
                          type="button"
                          onClick={() => onTrace(seg.node.id)}
                          className="inline-flex items-center gap-1 text-[10px] font-medium text-rose-700 hover:underline"
                        >
                          <GitFork className="h-3 w-3" />
                          {t.chat.traceLink}
                        </button>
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
                    className="rounded-lg border border-slate-200/70 bg-white/80 px-2.5 py-1.5 text-[11px] text-slate-600"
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

          {/* Expanded Footer Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 bg-white/85 px-3.5 py-1.5 text-[10.5px] text-slate-400">
            <div className="flex flex-wrap items-center gap-1.5 font-mono">
              {isRunning ? (
                <span className="inline-flex items-center gap-1.5 font-sans text-sky-600">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  <span>{formatDuration(totalMs, locale)}</span>
                </span>
              ) : (
                <>
                  {run?.endedAt && (
                    <>
                      <span>{formatShortTime(run.endedAt)}</span>
                      <span className="text-slate-300">·</span>
                    </>
                  )}
                  <span className="font-sans text-slate-500">{statusMeta.label}</span>
                  {totalMs > 0 && (
                    <>
                      <span className="text-slate-300">·</span>
                      <span>{formatDuration(totalMs, locale)}</span>
                    </>
                  )}
                  {isCompleted && hasTokenTelemetry && run && (
                    <>
                      {typeof run.inputTokens === 'number' && run.inputTokens > 0 && (
                        <>
                          <span className="text-slate-300">·</span>
                          <span>↑ {formatCompactTokens(run.inputTokens)}</span>
                        </>
                      )}
                      {typeof run.outputTokens === 'number' && run.outputTokens > 0 && (
                        <>
                          <span className="text-slate-300">·</span>
                          <span>↓ {formatCompactTokens(run.outputTokens)}</span>
                        </>
                      )}
                      {contextPct !== null && (
                        <>
                          <span className="text-slate-300">·</span>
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

            <div className="flex items-center gap-1.5">
              {combinedCopyText && (
                <button
                  type="button"
                  onClick={(e) => void handleCopyOutput(e)}
                  title={t.chat.copyTip}
                  className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                >
                  {copied ? (
                    <Check className="h-3 w-3 text-emerald-600" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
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
              <button
                type="button"
                onClick={() => setExpanded(false)}
                className="rounded-md px-1.5 py-0.5 text-[10px] font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
              >
                {t.delegationCard.collapse}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="phasor-animate-in space-y-2 py-1">
      {/* Primary Agent Attribution Row (shows which main agent dispatched this delegation) */}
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
      <div className="flex items-center gap-2 text-xs text-slate-500">
        <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-slate-100 text-slate-600">
          <Bot className="h-3.5 w-3.5" />
        </span>
        <span className="font-semibold text-slate-800">{t.delegationCard.badge}</span>
        <span className="font-mono text-[11px] text-slate-400">{handleLabel}</span>
      </div>

      {/* Main Session 3D Jade Orb + Flowing Connector + Delegated Agent Card */}
      <div className="flex items-start">
        {/* Left Orb Node */}
        <div className="hidden w-[78px] shrink-0 flex-col items-center pt-2.5 sm:flex">
          <MainSessionOrb isRunning={isRunning} />
          <span className="mt-1.5 text-[12px] font-medium text-slate-700">
            {t.delegationCard.mainSession}
          </span>
          {dispatchTime && (
            <span className="mt-0.5 font-mono text-[10.5px] text-slate-400">
              {dispatchTime} {t.delegationCard.dispatchedAt}
            </span>
          )}
        </div>

        {/* Horizontal Connector Line (aligned with Orb center) */}
        <div className="relative mt-[42px] hidden h-[1.5px] w-10 shrink-0 overflow-hidden bg-slate-200/90 sm:block md:w-14">
          {isRunning && (
            <span className="phasor-delegation-wire-pulse absolute inset-y-0 left-0 w-1/2 rounded-full" />
          )}
        </div>

        {/* Right Delegated Card (with optical flowing-light border when running) */}
        <div className="min-w-0 flex-1">
          {isRunning ? (
            <div className="phasor-delegation-running">{cardInner}</div>
          ) : (
            <div
              className={`rounded-2xl border transition-all ${
                isFailed
                  ? 'border-rose-200/90 shadow-[0_2px_12px_-4px_rgba(244,63,94,0.1)]'
                  : isRateLimited
                    ? 'border-amber-200/90 shadow-[0_2px_12px_-4px_rgba(245,158,11,0.12)]'
                    : 'border-slate-200/90 shadow-[0_2px_14px_-4px_rgba(15,23,42,0.07)] hover:border-slate-300/90'
              }`}
            >
              {cardInner}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
