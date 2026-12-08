import type { AgentId, EventNode, ReasoningEffort, Run } from '@phasor/protocol';
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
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

export interface DelegationRunCardProps {
  delegationNode: EventNode;
  executionNodes: EventNode[];
  run?: Run;
  mainAgentId: AgentId;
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
    (typeof delegationNode.meta?.fromAgentId === 'string'
      ? (delegationNode.meta.fromAgentId as AgentId)
      : null) ?? mainAgentId;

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
  const timestamp = formatShortTime(delegationNode.createdAt ?? run?.startedAt);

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

  // Summary metrics for the collapsed/header footer strip
  const toolCallCount = executionNodes.filter((n) => n.type === 'tool_call').length;
  const thoughtCount = executionNodes.filter((n) => n.type === 'thought').length;
  const approvalCount = executionNodes.filter((n) => n.type === 'approval').length;
  const errorNodes = executionNodes.filter((n) => n.type === 'error');
  const stepCount = toolCallCount > 0 ? toolCallCount : thoughtCount;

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
    return null;
  }, [isRunning, activePlanTitle, executionNodes, messageNodes, errorNodes, t]);

  const summaryParts: string[] = [];
  if (stepCount > 0) {
    summaryParts.push(
      locale === 'zh' ? `${stepCount} ${t.trace.stepsUnit}` : `${stepCount} ${t.trace.stepsUnit}`
    );
  }
  if (approvalCount > 0) {
    summaryParts.push(`${approvalCount} ${t.delegationCard.approvalsUnit}`);
  }
  if (messageNodes.length > 0) {
    summaryParts.push(`${messageNodes.length} ${t.delegationCard.messagesUnit}`);
  }
  if (errorNodes.length > 0) {
    summaryParts.push(`${errorNodes.length} ${t.delegationCard.errorsUnit}`);
  }

  const statusConfig = isRunning
    ? {
        label: t.delegationCard.running,
        pillClass: 'border-sky-200 bg-sky-50 text-sky-700',
        cardBorder: 'border-sky-200/90 shadow-[0_4px_20px_-6px_rgba(14,165,233,0.18)]',
        icon: <Loader2 className="h-3 w-3 animate-spin text-sky-600" />
      }
    : isQueued
      ? {
          label: t.delegationCard.queued,
          pillClass: 'border-slate-200 bg-slate-50 text-slate-600',
          cardBorder: 'border-slate-200/90 shadow-[0_2px_12px_-4px_rgba(15,23,42,0.07)]',
          icon: <Loader2 className="h-3 w-3 animate-spin text-slate-500" />
        }
      : isFailed
        ? {
            label: t.delegationCard.failed,
            pillClass: 'border-rose-200 bg-rose-50 text-rose-700',
            cardBorder: 'border-rose-200/80 shadow-[0_2px_12px_-4px_rgba(244,63,94,0.1)]',
            icon: <AlertTriangle className="h-3 w-3 text-rose-600" />
          }
        : isCancelled
          ? {
              label: t.delegationCard.cancelled,
              pillClass: 'border-slate-200 bg-slate-100/90 text-slate-600',
              cardBorder: 'border-slate-200/90 shadow-[0_2px_12px_-4px_rgba(15,23,42,0.06)]',
              icon: <Ban className="h-3 w-3 text-slate-500" />
            }
          : isRateLimited
            ? {
                label: t.delegationCard.rateLimited,
                pillClass: 'border-amber-200 bg-amber-50 text-amber-700',
                cardBorder: 'border-amber-200/90 shadow-[0_2px_12px_-4px_rgba(245,158,11,0.12)]',
                icon: <AlertTriangle className="h-3 w-3 text-amber-600" />
              }
            : {
                label: t.delegationCard.completed,
                pillClass: 'border-emerald-200 bg-emerald-50 text-emerald-700',
                cardBorder: 'border-slate-200/90 shadow-[0_2px_14px_-4px_rgba(15,23,42,0.08)]',
                icon: <CheckCircle2 className="h-3 w-3 text-emerald-600" />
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

  return (
    <div
      className={`phasor-animate-in overflow-hidden rounded-2xl border bg-white transition-all ${statusConfig.cardBorder}`}
    >
      {/* Clickable Header + Delegation Flow */}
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
        className="group cursor-pointer select-none transition hover:bg-slate-50/50"
      >
        {/* Top Routing Bar: Main Session -> Delegated Agent */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100/90 bg-gradient-to-r from-slate-50/85 via-white to-violet-50/35 px-3.5 py-2.5">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs">
            {/* Refined Main Session Pill */}
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200/85 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 shadow-2xs">
              <AgentBrandIcon agentId={fromAgentId} size={12} />
              <span>{t.delegationCard.mainSession}</span>
            </span>

            {/* Directional Delegation Connector */}
            <span className="inline-flex items-center gap-0.5 px-0.5 text-violet-400">
              <span className="h-px w-2.5 bg-gradient-to-r from-slate-300 to-violet-400" />
              <ArrowRight className={`h-3 w-3 ${isRunning ? 'animate-pulse text-sky-500' : ''}`} />
            </span>

            {/* Target Delegated Agent Pill */}
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-violet-200/80 bg-violet-50/55 px-2 py-0.5 text-[11.5px] font-semibold text-slate-900">
              <AgentBrandIcon agentId={delegationNode.agentId} size={13} />
              <span className="truncate">{roleLabel}</span>
            </span>

            {friendlyModel && (
              <span className="rounded-md border border-sky-200/70 bg-sky-50/80 px-1.5 py-0.5 font-mono text-[10px] text-sky-700">
                {friendlyModel}
              </span>
            )}
            {effortLabel && (
              <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">
                {effortLabel}
              </span>
            )}
            {timestamp && (
              <span className="font-mono text-[10.5px] text-slate-400">{timestamp}</span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold ${statusConfig.pillClass}`}
            >
              {statusConfig.icon}
              <span>{statusConfig.label}</span>
              {totalMs > 0 && (
                <span className="font-mono text-[10px] opacity-80">
                  · {formatDuration(totalMs, locale)}
                </span>
              )}
            </span>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onTrace(delegationNode.id);
              }}
              title={t.chat.treeLink}
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium text-slate-400 transition hover:bg-sky-50 hover:text-sky-600"
            >
              <GitFork className="h-3 w-3" />
              <span className="hidden sm:inline">{t.chat.treeLink}</span>
            </button>

            <span className="flex h-5 w-5 items-center justify-center rounded-md text-slate-400 transition group-hover:bg-slate-200/60 group-hover:text-slate-700">
              {expanded ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
            </span>
          </div>
        </div>

        {/* Delegated Task Prompt + Compact Summary Row */}
        <div className="px-3.5 py-2.5">
          <p
            className={`whitespace-pre-wrap text-[13px] leading-relaxed text-slate-800 ${
              expanded ? '' : 'line-clamp-2'
            }`}
          >
            {delegationNode.content}
          </p>

          <div className="mt-2 flex items-center justify-between gap-3 border-t border-slate-100/80 pt-2 text-[11px]">
            <div className="flex min-w-0 items-center gap-2 text-slate-500">
              {isRunning && (
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-sky-500 phasor-orb-pulse" />
              )}
              {summaryParts.length > 0 && (
                <span className="shrink-0 font-medium text-slate-600">
                  {summaryParts.join(' · ')}
                </span>
              )}
              {latestPreview && !expanded && (
                <>
                  {summaryParts.length > 0 && <span className="text-slate-300">·</span>}
                  <span
                    className={`truncate ${
                      isRunning
                        ? 'phasor-shimmer-text font-medium text-sky-700'
                        : errorNodes.length > 0 && messageNodes.length === 0
                          ? 'text-rose-600'
                          : 'text-slate-500'
                    }`}
                  >
                    {latestPreview}
                  </span>
                </>
              )}
              {!latestPreview && summaryParts.length === 0 && (
                <span className="text-slate-400">
                  {isRunning ? t.delegationCard.waitingOutput : t.delegationCard.noEventsYet}
                </span>
              )}
            </div>

            <span className="inline-flex shrink-0 items-center gap-1 font-medium text-sky-600 transition group-hover:text-sky-700">
              <span>
                {expanded ? t.delegationCard.collapseProcess : t.delegationCard.expandProcess}
              </span>
              {expanded ? (
                <ChevronDown className="h-3 w-3" />
              ) : (
                <ChevronRight className="h-3 w-3" />
              )}
            </span>
          </div>
        </div>
      </div>

      {/* Expandable Scrollable Execution Process Viewport */}
      {expanded && (
        <div className="border-t border-slate-200/80 bg-[#FAFBFD]">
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
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 bg-white/80 px-3.5 py-1.5 text-[10.5px] text-slate-400">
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
                  <span className="font-sans text-slate-500">{statusConfig.label}</span>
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
                  <span>{copied ? (locale === 'zh' ? '已复制' : 'Copied') : locale === 'zh' ? '复制结果' : 'Copy'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setExpanded(false)}
                className="rounded-md px-1.5 py-0.5 text-[10px] font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
              >
                {t.delegationCard.collapseProcess}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
