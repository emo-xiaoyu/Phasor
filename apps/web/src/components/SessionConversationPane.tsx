import type { AgentId, EventNode, ReasoningEffort, Run, Task } from '@phasor/protocol';
import {
  AlertTriangle,
  ArrowRightLeft,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  FileOutput,
  GitFork,
  Loader2,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  User,
  X
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { useI18n } from '../i18n';
import { usePhasorStore } from '../store';
import { AgentBrandIcon } from './AgentBrandIcon';
import { UserMessageWithAttachments } from './AttachmentStrip';
import { ComposerBox } from './ComposerBox';
import { type ActiveSubagentBrief, ExecutionTraceView } from './ExecutionTraceView';
import { MarkdownView } from './MarkdownView';

type ChatDisplayItem =
  | { kind: 'single'; node: EventNode }
  | {
      kind: 'assistant_turn';
      id: string;
      runId: string;
      run?: Run;
      agentId: AgentId;
      nodes: EventNode[];
    };

type TurnSegment =
  | { kind: 'trace'; id: string; nodes: EventNode[] }
  | { kind: 'message'; node: EventNode }
  | { kind: 'artifact'; node: EventNode }
  | { kind: 'error'; node: EventNode };

const STANDALONE_TYPES = new Set<EventNode['type']>(['prompt', 'delegation', 'handover', 'approval']);
const EMPTY_NODES: EventNode[] = [];
const EMPTY_RUNS: Run[] = [];

function buildChatDisplayItems(
  nodes: EventNode[],
  runsById: Map<string, Run>,
  activeRun?: Run
): ChatDisplayItem[] {
  const items: ChatDisplayItem[] = [];
  let activeRunSeenInAssistant = false;

  for (const node of nodes) {
    if (STANDALONE_TYPES.has(node.type)) {
      items.push({ kind: 'single', node });
      continue;
    }

    if (activeRun && node.runId === activeRun.id) {
      activeRunSeenInAssistant = true;
    }

    const prev = items[items.length - 1];
    if (prev && prev.kind === 'assistant_turn' && prev.runId === node.runId) {
      prev.nodes.push(node);
    } else {
      items.push({
        kind: 'assistant_turn',
        id: `turn-${node.runId}-${node.id}`,
        runId: node.runId,
        run: runsById.get(node.runId),
        agentId: node.agentId,
        nodes: [node]
      });
    }
  }

  // Zero-delay live assistant turn placeholder while activeRun is booting before first CLI event
  if (activeRun && !activeRunSeenInAssistant) {
    items.push({
      kind: 'assistant_turn',
      id: `turn-live-${activeRun.id}`,
      runId: activeRun.id,
      run: activeRun,
      agentId: activeRun.agentId,
      nodes: []
    });
  }

  return items;
}

function buildTurnSegments(nodes: EventNode[]): TurnSegment[] {
  const segments: TurnSegment[] = [];
  for (const node of nodes) {
    if (node.type === 'thought' || node.type === 'tool_call' || node.type === 'tool_result') {
      const prev = segments[segments.length - 1];
      if (prev && prev.kind === 'trace') {
        prev.nodes.push(node);
      } else {
        segments.push({ kind: 'trace', id: `seg-${node.id}`, nodes: [node] });
      }
    } else if (node.type === 'message') {
      segments.push({ kind: 'message', node });
    } else if (node.type === 'artifact') {
      segments.push({ kind: 'artifact', node });
    } else if (node.type === 'error') {
      segments.push({ kind: 'error', node });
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

function extractActiveSubagents(nodes: EventNode[]): ActiveSubagentBrief[] {
  const pending: ActiveSubagentBrief[] = [];
  const seenCallKeys = new Set<string>();

  for (const node of nodes) {
    if (node.type !== 'tool_call' && node.type !== 'tool_result') continue;
    let parsed: Record<string, unknown> | null = null;
    try {
      const trimmed = node.content.trim();
      if (trimmed.startsWith('{')) {
        parsed = JSON.parse(trimmed) as Record<string, unknown>;
      }
    } catch {
      parsed = null;
    }

    const toolName = String(
      node.meta?.toolName ??
        parsed?.tool_name ??
        parsed?.name ??
        node.title
    ).toLowerCase();

    const stepType = String(node.meta?.stepType ?? parsed?.step_type ?? '').toLowerCase();

    if (
      /invoke_subagent|delegate_task|\bsubagent\b/.test(toolName) ||
      stepType === 'subagent'
    ) {
      const stepIdx = node.meta?.stepIndex ?? parsed?.step_index;
      const dedupeKey = stepIdx !== undefined ? `step:${stepIdx}` : `node:${node.id}`;
      if (seenCallKeys.has(dedupeKey)) continue;
      seenCallKeys.add(dedupeKey);

      const subInfo =
        (node.meta?.subagentInfo as { subagents?: Array<Record<string, unknown>> } | undefined) ??
        (parsed?.subagent_info as { subagents?: Array<Record<string, unknown>> } | undefined);

      if (Array.isArray(subInfo?.subagents) && subInfo.subagents.length > 0) {
        subInfo.subagents.forEach((sa, idx) => {
          pending.push({
            id: `${dedupeKey}-${idx}`,
            role: String(sa.role ?? sa.type_name ?? 'Subagent').trim(),
            typeName: String(sa.type_name ?? '').trim(),
            prompt: String(sa.initial_prompt ?? '').trim()
          });
        });
      } else {
        const params =
          (parsed?.parameters as Record<string, unknown> | undefined) ??
          (parsed?.input as Record<string, unknown> | undefined) ??
          parsed ??
          {};
        pending.push({
          id: dedupeKey,
          role: String(params.Role ?? params.TypeName ?? 'Subagent').trim(),
          typeName: String(params.TypeName ?? '').trim(),
          prompt: String(params.Prompt ?? params.initial_prompt ?? '').trim()
        });
      }
      continue;
    }

    if (
      (toolName.includes('system_message') || stepType === 'system_message') &&
      pending.length > 0
    ) {
      pending.shift();
    }
  }

  return pending;
}

function formatShortTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

function formatTurnDuration(ms: number, locale: 'zh' | 'en'): string {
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

function AssistantTurnCard({
  turn,
  worktreePath,
  streamingNodeIds,
  onTrace,
  onOpenFile,
  onForkToSubTopic
}: {
  turn: Extract<ChatDisplayItem, { kind: 'assistant_turn' }>;
  worktreePath?: string;
  streamingNodeIds: Record<string, boolean>;
  onTrace: (id: string) => void;
  onOpenFile: (filePath: string) => void;
  onForkToSubTopic?: (nodeId: string) => void;
}) {
  const { t, locale } = useI18n();
  const agents = usePhasorStore((s) => s.agents);
  const [copied, setCopied] = useState(false);

  const segments = buildTurnSegments(turn.nodes);
  const messageNodes = turn.nodes.filter((n) => n.type === 'message');
  const activePlanTitle = extractActivePlanTitle(turn.nodes);
  const isTurnRunning = turn.run?.status === 'running';
  const activeSubagents = isTurnRunning ? extractActiveSubagents(turn.nodes) : [];

  const agentObj = agents.find((a) => a.id === turn.agentId);
  const agentDisplayName = agentObj?.label ?? turn.agentId;
  const rawModel =
    turn.run?.model ??
    (typeof turn.nodes[0]?.meta?.model === 'string' ? turn.nodes[0].meta.model : null);
  const friendlyModel =
    rawModel ? agentObj?.models?.find((m) => m.id === rawModel)?.label ?? rawModel : null;
  const effort = (turn.run?.reasoningEffort ?? null) as ReasoningEffort | null;
  const effortLabel = effort ? t.composer.shortEfforts[effort] : null;
  const timestamp = formatShortTime(turn.nodes[0]?.createdAt ?? turn.run?.startedAt);
  const lastTraceOrMsgId = turn.nodes[turn.nodes.length - 1]?.id ?? null;
  const combinedCopyText = messageNodes.map((m) => m.content).join('\n\n').trim();

  const runStartMs = turn.run?.startedAt ? Date.parse(turn.run.startedAt) : Date.now();
  const runEndMs = turn.run?.endedAt ? Date.parse(turn.run.endedAt) : undefined;
  const lastNodeMs =
    turn.nodes.length > 0 ? Date.parse(turn.nodes[turn.nodes.length - 1].createdAt) : runStartMs;
  const lastSeg = segments[segments.length - 1];
  const isStreamingLastMsg =
    lastSeg?.kind === 'message' && Boolean(streamingNodeIds[lastSeg.node.id]);
  const showSubagentTail =
    isTurnRunning &&
    activeSubagents.length > 0 &&
    (!lastSeg || (lastSeg.kind !== 'trace' && !isStreamingLastMsg));

  const [liveNowMs, setLiveNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (!isTurnRunning) return;
    setLiveNowMs(Date.now());
    const timer = setInterval(() => setLiveNowMs(Date.now()), 250);
    return () => clearInterval(timer);
  }, [isTurnRunning]);

  const liveActivityLabel = (() => {
    if (activeSubagents.length > 0) {
      return activeSubagents.length === 1
        ? t.trace.subagentRunningSingle.replace('{role}', activeSubagents[0].role)
        : t.trace.subagentRunningMulti
            .replace('{n}', String(activeSubagents.length))
            .replace('{roles}', activeSubagents.map((s) => s.role).join('、'));
    }
    if (activePlanTitle) {
      return `${t.trace.executingPlanPrefix}${activePlanTitle}...`;
    }
    const lastNode = turn.nodes[turn.nodes.length - 1];
    if (lastNode?.type === 'tool_call') {
      return t.trace.runningToolsLive;
    }
    if (lastNode?.type === 'thought' || isStreamingLastMsg) {
      return t.trace.thinkingLive;
    }
    return t.trace.processingLive;
  })();

  const totalTurnMs = runEndMs ? Math.max(0, runEndMs - runStartMs) : Math.max(0, liveNowMs - runStartMs);
  const completedTime = formatShortTime(turn.run?.endedAt);
  const hasTokenTelemetry = Boolean(
    turn.run &&
      (turn.run.inputTokens || turn.run.outputTokens || turn.run.contextUsedTokens)
  );
  const contextPct =
    turn.run?.contextUsedTokens && turn.run?.contextWindowSize
      ? Math.max(1, Math.round((turn.run.contextUsedTokens / turn.run.contextWindowSize) * 100))
      : null;

  const handleCopy = async () => {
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
    <div className="phasor-animate-in group space-y-2.5 py-1">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2 text-xs">
          <span
            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border bg-white shadow-2xs ${
              isTurnRunning ? 'border-sky-300 phasor-orb-pulse' : 'border-slate-200/80'
            }`}
          >
            <AgentBrandIcon agentId={turn.agentId} size={14} />
          </span>
          <span className="font-semibold text-slate-900">{agentDisplayName}</span>
          {friendlyModel && (
            <>
              <span className="text-slate-300">·</span>
              <span className="truncate font-medium text-slate-600">{friendlyModel}</span>
            </>
          )}
          {effortLabel && (
            <>
              <span className="text-slate-300">·</span>
              <span className="text-slate-500">{effortLabel}</span>
            </>
          )}
          {timestamp && (
            <>
              <span className="text-slate-300">·</span>
              <span className="font-mono text-[11px] text-slate-400">{timestamp}</span>
            </>
          )}
          {isTurnRunning && (
            <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700">
              <span className="h-1.5 w-1.5 rounded-full bg-sky-500 phasor-orb-pulse" />
              <span className="phasor-shimmer-text">{t.trace.runningNow}</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 opacity-0 transition group-hover:opacity-100">
          {combinedCopyText && (
            <button
              type="button"
              onClick={() => void handleCopy()}
              title={t.chat.copyTip}
              className="rounded-md p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
            </button>
          )}
          {lastTraceOrMsgId && onForkToSubTopic && (
            <button
              type="button"
              onClick={() => onForkToSubTopic(lastTraceOrMsgId)}
              title={t.sidebar.forkToSubTopic}
              className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-medium text-violet-600 hover:bg-violet-50"
            >
              <GitFork className="h-3 w-3" />
              {t.sidebar.forkBadge}
            </button>
          )}
          {lastTraceOrMsgId && (
            <button
              type="button"
              onClick={() => onTrace(lastTraceOrMsgId)}
              className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-medium text-sky-600 hover:bg-sky-50"
            >
              <GitFork className="h-3 w-3" />
              {t.chat.traceLink}
            </button>
          )}
        </div>
      </div>

      {segments.map((seg, segIdx) => {
        if (seg.kind === 'trace') {
          const prevSeg = segIdx > 0 ? segments[segIdx - 1] : null;
          const nextSeg = segIdx < segments.length - 1 ? segments[segIdx + 1] : null;
          const segStartMs =
            prevSeg && prevSeg.kind !== 'trace'
              ? Date.parse(prevSeg.node.createdAt)
              : runStartMs;
          const segEndMs = nextSeg
            ? Date.parse(
                nextSeg.kind === 'trace' ? nextSeg.nodes[0].createdAt : nextSeg.node.createdAt
              )
            : runEndMs;
          const isSegActive = isTurnRunning && segIdx === segments.length - 1;

          return (
            <ExecutionTraceView
              key={seg.id}
              run={turn.run}
              traceNodes={seg.nodes}
              isActive={isSegActive}
              isTurnRunning={isTurnRunning}
              segmentStartMs={segStartMs}
              segmentEndMs={segEndMs}
              activePlanTitle={isSegActive ? activePlanTitle : null}
              activeSubagents={isSegActive ? activeSubagents : undefined}
              streamingNodeIds={streamingNodeIds}
              worktreePath={worktreePath}
              onTraceNode={onTrace}
              onOpenFile={onOpenFile}
            />
          );
        }

        if (seg.kind === 'message') {
          return (
            <div key={seg.node.id} className="pl-8">
              <MarkdownView
                content={seg.node.content}
                isStreaming={Boolean(streamingNodeIds[seg.node.id])}
                onOpenFile={onOpenFile}
              />
            </div>
          );
        }

        if (seg.kind === 'artifact') {
          const filePath = typeof seg.node.meta?.filePath === 'string' ? seg.node.meta.filePath : null;
          return (
            <div
              key={seg.node.id}
              className="ml-8 flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs"
            >
              <div className="flex min-w-0 items-center gap-2">
                <FileOutput className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                <span className="truncate font-medium text-emerald-900">{seg.node.title}</span>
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

        return (
          <div
            key={seg.node.id}
            className="ml-8 rounded-xl border border-rose-200 bg-rose-50/80 p-3 text-xs text-rose-900"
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
                {locale === 'zh' ? '溯源' : 'Trace'}
              </button>
            </div>
            <pre className="whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-rose-800">
              {seg.node.content}
            </pre>
          </div>
        );
      })}

      {showSubagentTail && (
        <ExecutionTraceView
          key={`live-tail-${turn.runId}-${turn.nodes.length}`}
          run={turn.run}
          traceNodes={[]}
          isActive={true}
          isTurnRunning={true}
          segmentStartMs={lastNodeMs}
          activePlanTitle={activePlanTitle}
          activeSubagents={activeSubagents}
          streamingNodeIds={streamingNodeIds}
          worktreePath={worktreePath}
          onTraceNode={onTrace}
          onOpenFile={onOpenFile}
        />
      )}

      {/* Live Bottom Activity Footer while running */}
      {isTurnRunning && (
        <div className="flex items-center gap-2 pl-8 pt-0.5 text-[11.5px] text-slate-500">
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-sky-500" />
          <span className="font-mono text-[11px] text-slate-600">
            {formatTurnDuration(totalTurnMs, locale)}
          </span>
          <span className="text-slate-300">·</span>
          <span className="truncate phasor-shimmer-text font-medium">{liveActivityLabel}</span>
        </div>
      )}

      {/* Completion Telemetry Footer */}
      {!isTurnRunning && turn.run?.status === 'completed' && (
        <div className="flex flex-wrap items-center justify-between gap-2 pl-8 pt-0.5 text-[11px] text-slate-400">
          <div className="flex flex-wrap items-center gap-1.5 font-mono">
            {completedTime && (
              <>
                <span>{completedTime}</span>
                <span className="text-slate-300">·</span>
              </>
            )}
            <span className="font-sans text-slate-500">{t.trace.turnCompleted}</span>
            <span className="text-slate-300">·</span>
            <span>{formatTurnDuration(totalTurnMs, locale)}</span>
            {hasTokenTelemetry && turn.run && (
              <>
                {typeof turn.run.inputTokens === 'number' && turn.run.inputTokens > 0 && (
                  <>
                    <span className="text-slate-300">·</span>
                    <span>↑ {formatCompactTokens(turn.run.inputTokens)}</span>
                  </>
                )}
                {typeof turn.run.outputTokens === 'number' && turn.run.outputTokens > 0 && (
                  <>
                    <span className="text-slate-300">·</span>
                    <span>↓ {formatCompactTokens(turn.run.outputTokens)}</span>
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
          </div>

          <div className="flex items-center gap-1 opacity-0 transition group-hover:opacity-100">
            {combinedCopyText && (
              <button
                type="button"
                onClick={() => void handleCopy()}
                title={t.chat.copyTip}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
              >
                {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
              </button>
            )}
            {lastTraceOrMsgId && onForkToSubTopic && (
              <button
                type="button"
                onClick={() => onForkToSubTopic(lastTraceOrMsgId)}
                title={t.sidebar.forkToSubTopic}
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-sans text-[10px] font-medium text-violet-600 hover:bg-violet-50"
              >
                <GitFork className="h-3 w-3" />
                {t.sidebar.forkBadge}
              </button>
            )}
            {lastTraceOrMsgId && (
              <button
                type="button"
                onClick={() => onTrace(lastTraceOrMsgId)}
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-sans text-[10px] font-medium text-sky-600 hover:bg-sky-50"
              >
                <GitFork className="h-3 w-3" />
                {t.chat.traceLink}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function EventCard({
  node,
  run,
  isStreaming,
  onTrace,
  onOpenFile
}: {
  node: EventNode;
  run?: Run;
  isStreaming: boolean;
  onTrace: (id: string) => void;
  onOpenFile: (filePath: string) => void;
}) {
  const { t, locale } = useI18n();
  const agents = usePhasorStore((s) => s.agents);
  const isCollapsible = node.type === 'thought' || node.type === 'tool_call' || node.type === 'tool_result';
  const [expanded, setExpanded] = useState(!isCollapsible);
  const [copied, setCopied] = useState(false);
  const modelLabel = typeof node.meta?.model === 'string' && node.meta.model ? node.meta.model : null;
  const agentDisplayName =
    agents.find((a) => a.id === node.agentId)?.label ??
    node.title.replace(/\s+(Response|Output)$/i, '');
  const specialist = node.meta?.specialist as
    | { id?: string; handle?: string; nameZh?: string; nameEn?: string }
    | null
    | undefined;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(node.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Ignore clipboard errors
    }
  };

  if (node.type === 'delegation') {
    const roleLabel = specialist
      ? locale === 'zh'
        ? specialist.nameZh ?? node.agentId
        : specialist.nameEn ?? node.agentId
      : `@${node.agentId}`;
    const statusText =
      run?.status === 'running'
        ? t.delegationCard.running
        : run?.status === 'failed'
          ? t.delegationCard.failed
          : t.delegationCard.completed;

    return (
      <div className="phasor-animate-in space-y-2 py-1">
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-violet-50 text-violet-600">
            <ShieldCheck className="h-3.5 w-3.5" />
          </span>
          <span className="font-semibold text-slate-700">{t.delegationCard.badge}</span>
          <span className="font-mono text-[11px] text-slate-400">
            {specialist?.handle ?? node.agentId}
          </span>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="hidden shrink-0 flex-col items-center sm:flex">
            <div className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-emerald-400/70 bg-gradient-to-br from-emerald-50 to-teal-100 shadow-[0_0_16px_rgba(16,185,129,0.25)]">
              <span className="h-4 w-4 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)]" />
            </div>
            <span className="mt-1 text-[10px] font-medium text-slate-500">
              {t.delegationCard.mainSession}
            </span>
          </div>

          <div className="hidden h-px w-6 shrink-0 bg-gradient-to-r from-emerald-300 to-sky-300 sm:block" />

          <div className="flex-1 rounded-2xl border border-slate-200/90 bg-white p-3.5 text-xs shadow-[0_4px_16px_-6px_rgba(15,23,42,0.08)]">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                <GitFork className="h-3 w-3 text-violet-500" />
                {t.delegationCard.badge}
              </span>
              <span
                className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                  run?.status === 'running'
                    ? 'text-sky-600'
                    : run?.status === 'failed'
                      ? 'text-rose-600'
                      : 'text-emerald-600'
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {statusText}
              </span>
            </div>

            <div className="mt-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-lg border border-slate-200/80 bg-slate-50">
                  <AgentBrandIcon agentId={node.agentId} size={15} />
                </span>
                <span className="text-sm font-semibold text-slate-900">{roleLabel}</span>
                <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500">
                  {node.agentId}
                </span>
                {modelLabel && (
                  <span className="rounded bg-sky-50 px-1.5 py-0.5 font-mono text-[10px] text-sky-700">
                    {modelLabel}
                  </span>
                )}
              </div>
              <button
                onClick={() => onTrace(node.id)}
                className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-medium text-sky-600 hover:bg-sky-50"
              >
                <GitFork className="h-3 w-3" />
                {t.chat.treeLink}
              </button>
            </div>

            <p className="mt-2 whitespace-pre-wrap text-[13px] leading-relaxed text-slate-700">
              {node.content}
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (node.type === 'prompt') {
    return (
      <div className="phasor-animate-in flex justify-end">
        <div className="max-w-2xl rounded-2xl rounded-tr-sm border border-sky-200/80 bg-gradient-to-br from-sky-50 to-indigo-50/70 px-4 py-3 text-xs shadow-xs">
          <div className="mb-1 flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-1.5 font-semibold text-sky-900">
              <User className="h-3.5 w-3.5 text-sky-600" />
              {t.chat.youPrefix} {node.agentId}
              {modelLabel && (
                <span className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[10px] font-normal text-sky-700">
                  {modelLabel}
                </span>
              )}
            </span>
            <button
              onClick={() => onTrace(node.id)}
              className="inline-flex items-center gap-1 text-[10px] font-medium text-sky-600 hover:text-sky-800"
            >
              <GitFork className="h-3 w-3" />
              {t.chat.treeLink}
            </button>
          </div>
          <div className="text-[13px] leading-relaxed text-slate-800">
            <UserMessageWithAttachments content={node.content} />
          </div>
        </div>
      </div>
    );
  }

  if (node.type === 'message') {
    return (
      <div className="phasor-animate-in group py-1">
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2 text-xs">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-slate-200/80 bg-white shadow-2xs">
              <AgentBrandIcon agentId={node.agentId} size={14} />
            </span>
            <span className="font-semibold text-slate-900">{agentDisplayName}</span>
            {modelLabel && (
              <span className="rounded-md border border-sky-200/70 bg-sky-50 px-1.5 py-0.5 font-mono text-[10px] text-sky-700">
                {modelLabel}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1 opacity-0 transition group-hover:opacity-100">
            <button
              onClick={() => void handleCopy()}
              title={t.chat.copyTip}
              className="rounded-md p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
            </button>
            <button
              onClick={() => onTrace(node.id)}
              className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-medium text-sky-600 hover:bg-sky-50"
            >
              <GitFork className="h-3 w-3" />
              {t.chat.traceLink}
            </button>
          </div>
        </div>
        <div className="pl-8">
          <MarkdownView content={node.content} isStreaming={isStreaming} onOpenFile={onOpenFile} />
        </div>
      </div>
    );
  }

  const cardTheme =
    node.type === 'handover' || node.type === 'approval'
      ? 'border-amber-200 bg-amber-50/70'
      : node.type === 'artifact'
        ? 'border-emerald-200 bg-emerald-50/60'
        : node.type === 'error'
          ? 'border-rose-200 bg-rose-50/70'
          : isCollapsible
            ? 'border-slate-200/80 bg-slate-50/80'
            : 'border-slate-200/90 bg-white shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)]';

  return (
    <div className={`phasor-animate-in group rounded-2xl border p-3.5 text-xs transition ${cardTheme}`}>
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => isCollapsible && setExpanded((v) => !v)}
          className={`flex min-w-0 items-center gap-2 text-left font-medium text-slate-800 ${
            isCollapsible ? 'cursor-pointer' : 'cursor-default'
          }`}
        >
          {isCollapsible &&
            (expanded ? (
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            ))}
          {node.type === 'tool_call' || node.type === 'tool_result' ? (
            <Terminal className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
          ) : node.type === 'artifact' ? (
            <FileOutput className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
          ) : node.type === 'handover' ? (
            <ArrowRightLeft className="h-3.5 w-3.5 shrink-0 text-amber-600" />
          ) : node.type === 'approval' ? (
            <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-600" />
          ) : (
            <AgentBrandIcon agentId={node.agentId} size={15} />
          )}
          <span className="truncate font-semibold">{node.title}</span>
          <span className="rounded-md border border-slate-200/80 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
            {node.agentId}
          </span>
          {modelLabel && (
            <span className="rounded-md border border-sky-200/70 bg-sky-50 px-1.5 py-0.5 font-mono text-[10px] text-sky-700">
              {modelLabel}
            </span>
          )}
        </button>

        <div className="flex items-center gap-1 opacity-70 transition group-hover:opacity-100">
          <button
            onClick={() => void handleCopy()}
            title={t.chat.copyTip}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
          </button>
          <button
            onClick={() => onTrace(node.id)}
            className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-medium text-sky-600 hover:bg-sky-50"
          >
            <GitFork className="h-3 w-3" />
            {t.chat.traceLink}
          </button>
        </div>
      </div>

      {expanded && (
        <pre className="mt-2.5 whitespace-pre-wrap break-words font-sans text-[13px] leading-relaxed text-slate-700">
          {node.content}
          {isStreaming && (
            <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse rounded-xs bg-sky-500 align-middle" />
          )}
        </pre>
      )}
    </div>
  );
}

export function SessionConversationPane({
  task,
  variant = 'full',
  showHandoverExternal,
  onCloseHandoverExternal,
  onForkToSubTopic
}: {
  task: Task;
  variant?: 'full' | 'canvas';
  showHandoverExternal?: boolean;
  onCloseHandoverExternal?: () => void;
  onForkToSubTopic?: (nodeId: string) => void;
}) {
  const {
    nodesByTask,
    runsByTask,
    streamingNodeIds,
    approvals,
    agents,
    quotas,
    settings,
    chatFocusTarget,
    selectTask,
    openProcessTreeInInspector,
    openFileInInspector
  } = usePhasorStore();
  const { t } = useI18n();

  const nodes = nodesByTask[task.id] ?? EMPTY_NODES;
  const runs = runsByTask[task.id] ?? EMPTY_RUNS;
  const activeRun = runs.find((r) => r.status === 'running');
  const lastRun = runs.length > 0 ? runs[runs.length - 1] : null;
  const pendingApproval = approvals.find((a) => a.taskId === task.id);

  const [showHandoverLocal, setShowHandoverLocal] = useState(false);
  const showHandover = showHandoverExternal ?? showHandoverLocal;
  const setShowHandover = (open: boolean) => {
    if (onCloseHandoverExternal && !open) {
      onCloseHandoverExternal();
    }
    setShowHandoverLocal(open);
  };

  const [sending, setSending] = useState(false);
  const [handoverAgent, setHandoverAgent] = useState<AgentId>(task.activeAgentId);
  const [handoverProfileId, setHandoverProfileId] = useState<string>('');
  const [handoverNote, setHandoverNote] = useState('');
  const [dismissedRunId, setDismissedRunId] = useState<string | null>(null);
  const [showErrorDetail, setShowErrorDetail] = useState(false);
  const [approvalBusy, setApprovalBusy] = useState(false);
  const [retrying, setRetrying] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const isNearBottomRef = useRef(true);
  const [showScrollDown, setShowScrollDown] = useState(false);
  const [focusedKey, setFocusedKey] = useState<string | null>(null);

  const lastContentLen = nodes.length > 0 ? nodes[nodes.length - 1].content.length : 0;

  useEffect(() => {
    setShowErrorDetail(false);
  }, [lastRun?.id]);

  // Use container scrollTop instead of scrollIntoView so outer React Flow transforms never shift
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !isNearBottomRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [nodes.length, lastContentLen, activeRun?.id, task.id]);

  // Smoothly locate target node/run when triggered from Process Tree
  useEffect(() => {
    if (!chatFocusTarget || chatFocusTarget.taskId !== task.id) return;
    const container = scrollRef.current;
    if (!container) return;

    const timer = window.setTimeout(() => {
      const targetEl =
        (chatFocusTarget.nodeId
          ? container.querySelector<HTMLElement>(`[data-node-id="${chatFocusTarget.nodeId}"]`)
          : null) ??
        (chatFocusTarget.runId
          ? container.querySelector<HTMLElement>(`[data-run-id="${chatFocusTarget.runId}"]`)
          : null);
      if (!targetEl) return;
      const containerRect = container.getBoundingClientRect();
      const targetRect = targetEl.getBoundingClientRect();
      const targetTop = targetRect.top - containerRect.top + container.scrollTop - 24;
      isNearBottomRef.current = false;
      container.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
      const key = targetEl.dataset.focusKey ?? chatFocusTarget.nodeId ?? chatFocusTarget.runId ?? null;
      if (key) {
        setFocusedKey(key);
        window.setTimeout(() => setFocusedKey((cur) => (cur === key ? null : cur)), 2400);
      }
    }, 60);

    return () => window.clearTimeout(timer);
  }, [chatFocusTarget, task.id]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    isNearBottomRef.current = near;
    setShowScrollDown(!near && nodes.length > 0);
  };

  const scrollToBottom = () => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    isNearBottomRef.current = true;
    setShowScrollDown(false);
  };

  const handleHandover = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    try {
      await api.handoverTask(task.id, {
        targetAgentId: handoverAgent,
        targetProfileId: handoverProfileId || null,
        note: handoverNote.trim() || t.chat.handoverDefaultNote
      });
      setShowHandover(false);
    } finally {
      setSending(false);
    }
  };

  const handleRetryFailed = async () => {
    if (!lastRun || retrying) return;
    setRetrying(true);
    try {
      await api.startRun(task.id, {
        prompt: lastRun.prompt,
        profileId: task.activeProfileId ?? lastRun.profileId ?? null,
        model: task.activeModel ?? lastRun.model ?? null,
        executionMode: task.executionMode ?? 'accept-edits',
        reasoningEffort: task.reasoningEffort ?? 'medium'
      });
    } finally {
      setRetrying(false);
    }
  };

  const handleResolveApproval = async (decision: 'allow_once' | 'allow_always' | 'reject') => {
    if (!pendingApproval || approvalBusy) return;
    setApprovalBusy(true);
    try {
      await api.resolveApproval(pendingApproval.id, { decision });
    } finally {
      setApprovalBusy(false);
    }
  };

  const handleTrace = (id: string) => {
    void selectTask(task.id).then(() => {
      openProcessTreeInInspector(id);
    });
  };

  const targetProfiles = quotas.filter((q) => q.agentId === handoverAgent);
  const targetProviders = (settings.providers ?? []).filter(
    (p) =>
      p.enabled &&
      (p.hasApiKey || Boolean(p.apiKey)) &&
      p.targetAgents.includes(handoverAgent) &&
      (handoverAgent !== 'codex' || p.protocol === 'openai')
  );
  const runsById = new Map(runs.map((r) => [r.id, r]));
  const isCanvas = variant === 'canvas';

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Collapsible Handover Panel */}
      {showHandover && (
        <form
          onSubmit={handleHandover}
          className={`nodrag nowheel phasor-animate-in grid grid-cols-1 gap-2.5 border-b border-amber-200/80 bg-amber-50/60 text-xs ${
            isCanvas ? 'px-3.5 py-2.5' : 'px-5 py-3.5 md:grid-cols-3'
          }`}
        >
          <div>
            <label className="mb-1 block font-medium text-slate-600">{t.chat.targetAgent}</label>
            <select
              value={handoverAgent}
              onChange={(e) => {
                setHandoverAgent(e.target.value as AgentId);
                setHandoverProfileId('');
              }}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-800 outline-none focus:border-sky-400"
            >
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label} {a.available ? '' : t.chat.cliMissing}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block font-medium text-slate-600">{t.chat.targetProfile}</label>
            <select
              value={handoverProfileId}
              onChange={(e) => setHandoverProfileId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-800 outline-none focus:border-sky-400"
            >
              <option value="">{t.chat.defaultProfile}</option>
              {targetProviders.map((prov) => (
                <option key={`prov-${prov.id}`} value={`provider:${prov.id}`}>
                  ☁ {prov.name} ({prov.defaultModelId || prov.models[0]?.id || prov.protocol})
                </option>
              ))}
              {targetProfiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.quotaUsedPercent}{t.chat.usedSuffix})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block font-medium text-slate-600">{t.chat.handoverNote}</label>
            <div className="flex gap-1.5">
              <input
                value={handoverNote}
                onChange={(e) => setHandoverNote(e.target.value)}
                placeholder={t.chat.handoverDefaultNote}
                className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-800 outline-none focus:border-sky-400"
              />
              <button
                type="submit"
                disabled={sending}
                className="rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white hover:bg-slate-800"
              >
                {t.chat.goBtn}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Scrollable Conversation Viewport */}
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          className={`nowheel nodrag flex-1 overflow-y-auto ${
            isCanvas ? 'space-y-3 px-4 py-3.5' : 'space-y-3 px-6 py-5'
          }`}
        >
          {nodes.length === 0 && !activeRun ? (
            isCanvas ? (
              <div className="flex h-full min-h-[140px] flex-col items-center justify-center px-4 text-center text-xs text-slate-400">
                <span className="mb-2 flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
                  <Bot className="h-4 w-4" />
                </span>
                <p className="font-medium text-slate-700">{t.chat.workspaceReady}</p>
                <p className="mt-1 max-w-full truncate font-mono text-[10px] text-slate-400">
                  {task.worktreePath}
                </p>
              </div>
            ) : (
              <div className="phasor-card mx-auto mt-10 max-w-lg rounded-2xl p-6 text-center text-xs text-slate-500">
                <span className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-50 text-sky-600">
                  <Bot className="h-5 w-5" />
                </span>
                <p className="text-sm font-semibold text-slate-900">{t.chat.workspaceReady}</p>
                <p className="mt-1 font-mono text-[11px] text-slate-400">{task.worktreePath}</p>
                <p className="mt-3 leading-relaxed text-slate-600">
                  {t.chat.composerHintPrefix}{' '}
                  <code className="rounded bg-slate-100 px-1.5 py-0.5 text-violet-700">@claude</code>、
                  <code className="rounded bg-slate-100 px-1.5 py-0.5 text-violet-700">@codex</code>、
                  <code className="rounded bg-slate-100 px-1.5 py-0.5 text-violet-700">@pi</code>、
                  <code className="rounded bg-slate-100 px-1.5 py-0.5 text-violet-700">@simulator</code>{' '}
                  {t.chat.composerHintSuffix}
                </p>
              </div>
            )
          ) : (
            <div className={isCanvas ? 'space-y-3.5' : 'mx-auto max-w-3xl space-y-4'}>
              {buildChatDisplayItems(nodes, runsById, activeRun).map((item) =>
                item.kind === 'assistant_turn' ? (
                  <div
                    key={item.id}
                    data-run-id={item.runId}
                    data-focus-key={item.id}
                    className={`transition-all duration-300 ${
                      focusedKey === item.id ? 'rounded-2xl ring-2 ring-sky-400/80 ring-offset-2' : ''
                    }`}
                  >
                    <AssistantTurnCard
                      turn={item}
                      worktreePath={task.worktreePath}
                      streamingNodeIds={streamingNodeIds}
                      onTrace={handleTrace}
                      onOpenFile={(filePath) => void openFileInInspector(task.id, filePath)}
                      onForkToSubTopic={onForkToSubTopic}
                    />
                  </div>
                ) : (
                  <div
                    key={item.node.id}
                    data-node-id={item.node.id}
                    data-run-id={item.node.runId}
                    data-focus-key={item.node.id}
                    className={`transition-all duration-300 ${
                      focusedKey === item.node.id ? 'rounded-2xl ring-2 ring-sky-400/80 ring-offset-2' : ''
                    }`}
                  >
                    <EventCard
                      node={item.node}
                      run={runsById.get(item.node.runId)}
                      isStreaming={Boolean(streamingNodeIds[item.node.id])}
                      onTrace={handleTrace}
                      onOpenFile={(filePath) => void openFileInInspector(task.id, filePath)}
                    />
                  </div>
                )
              )}
            </div>
          )}
        </div>

        {showScrollDown && (
          <button
            type="button"
            onClick={scrollToBottom}
            title={t.canvas.scrollBottomTip}
            className="nodrag absolute bottom-2.5 left-1/2 z-10 flex h-7 w-7 -translate-x-1/2 items-center justify-center rounded-full border border-slate-200 bg-white/95 text-slate-600 shadow-md backdrop-blur-sm transition hover:border-sky-300 hover:text-sky-600"
          >
            <ChevronDown className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Inline Window Banners above Composer */}
      {isCanvas && pendingApproval && (
        <div className="nodrag nowheel mx-3 mb-2 rounded-xl border border-amber-300/90 bg-amber-50/90 px-3 py-2 text-[11px] text-amber-950 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5 font-semibold">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-600" />
              <span className="truncate">{pendingApproval.title}</span>
              {pendingApproval.toolName && (
                <span className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[10px] text-amber-800">
                  {pendingApproval.toolName}
                </span>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                disabled={approvalBusy}
                onClick={() => void handleResolveApproval('reject')}
                className="rounded-md border border-rose-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
              >
                {t.approval.reject}
              </button>
              <button
                type="button"
                disabled={approvalBusy}
                onClick={() => void handleResolveApproval('allow_always')}
                className="rounded-md border border-sky-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-sky-700 hover:bg-sky-50 disabled:opacity-50"
              >
                {t.approval.allowAlways}
              </button>
              <button
                type="button"
                disabled={approvalBusy}
                onClick={() => void handleResolveApproval('allow_once')}
                className="rounded-md bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {t.approval.allowOnce}
              </button>
            </div>
          </div>
        </div>
      )}

      {!activeRun && lastRun?.status === 'failed' && dismissedRunId !== lastRun.id && (
        <div
          className={`nodrag nowheel ${
            isCanvas ? 'mx-3 mb-2 rounded-xl border border-rose-200/90 bg-rose-50/90 px-3 py-2' : 'border-t border-rose-200 bg-rose-50 px-5 py-2.5'
          } text-[11px] text-rose-950`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <AgentBrandIcon agentId={lastRun.agentId} size={13} />
              <span className="font-semibold text-rose-900">{t.canvas.errorBannerTitle}</span>
              <span className="shrink-0 whitespace-nowrap rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                {t.canvas.failedBadge}
              </span>
            </div>
            <div className="ml-auto flex shrink-0 items-center gap-1.5">
              {lastRun.errorMessage && (
                <button
                  type="button"
                  onClick={() => setShowErrorDetail((v) => !v)}
                  className="whitespace-nowrap text-[10px] font-medium text-rose-700 hover:underline"
                >
                  {showErrorDetail ? t.canvas.hideErrorDetail : t.canvas.viewErrorDetail}
                </button>
              )}
              <button
                type="button"
                disabled={retrying}
                onClick={() => void handleRetryFailed()}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-rose-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-rose-700 hover:bg-rose-100/60 disabled:opacity-50"
              >
                <RotateCcw className="h-2.5 w-2.5" />
                {t.canvas.retryBtn}
              </button>
              <button
                type="button"
                onClick={() => {
                  setHandoverAgent(task.activeAgentId);
                  setShowHandover(!showHandover);
                }}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-amber-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-amber-800 hover:bg-amber-50"
              >
                <ArrowRightLeft className="h-2.5 w-2.5" />
                {t.chat.handoverBtn}
              </button>
              <button
                type="button"
                onClick={() => setDismissedRunId(lastRun.id)}
                title={t.canvas.dismissBtn}
                className="rounded p-0.5 text-rose-400 hover:bg-rose-100 hover:text-rose-700"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          </div>
          {lastRun.errorMessage && (
            <p
              className={`mt-1 font-mono text-[10px] text-rose-800/90 ${
                showErrorDetail ? 'whitespace-pre-wrap break-words' : 'truncate'
              }`}
            >
              {lastRun.errorMessage}
            </p>
          )}
        </div>
      )}

      {lastRun?.status === 'rate_limited' && (
        <div
          className={`nodrag nowheel flex items-center justify-between gap-2 text-xs text-amber-900 ${
            isCanvas
              ? 'mx-3 mb-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px]'
              : 'border-t border-amber-200 bg-amber-50 px-5 py-2.5'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
            <span className="truncate">{t.chat.rateLimitBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setShowHandover(true)}
            className="shrink-0 rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-white shadow-xs hover:bg-amber-600"
          >
            {t.chat.handoverNow}
          </button>
        </div>
      )}

      <ComposerBox task={task} activeRun={activeRun} variant={variant} />
    </div>
  );
}
