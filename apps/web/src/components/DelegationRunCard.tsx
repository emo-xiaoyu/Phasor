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
import { DelegationHubIcon, type DelegationHubState } from './DelegationHubIcon';
import { type ActiveSubagentBrief, ExecutionTraceView } from './ExecutionTraceView';
import { LiveSubagentDeck } from './LiveSubagentDeck';
import { MarkdownView } from './MarkdownView';
import { ContextMenu, type ContextMenuEntry, type ContextMenuState } from './ContextMenu';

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
  return [...preTool].reverse().find((m) => looksLikeSubstantiveConclusion(m)) ?? preTool[preTool.length - 1];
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

export type DelegationDisplayMode = 'parallel' | 'pipeline' | 'dag';

export interface DelegationGroupCardProps {
  entries: DelegationRunEntry[];
  delegationMode?: DelegationDisplayMode | null;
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
  followUpTurns = [],
  delegationMode = null,
  stepNumber = null,
  dependsOnStepNumbers = [],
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
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setCardCtx({ x: e.clientX, y: e.clientY, data: null });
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
            {delegationMode === 'dag' && dependsOnStepNumbers.length > 0 && (
              <span className="rounded-full bg-violet-50/90 px-1.5 py-0.5 text-[10px] font-medium text-violet-600">
                {t.delegationCard.convergesFrom}
                {dependsOnStepNumbers.join(', ')}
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
          {isReadOnly && (
            <span className="inline-flex items-center gap-0.5 rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-medium text-sky-700">
              <Lock className="h-2.5 w-2.5" />
              <span>{t.delegationCard.readOnlyBadge}</span>
            </span>
          )}
          {followUpTurns.length > 0 && (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-violet-50 px-1.5 py-0.5 text-[10px] font-medium text-violet-700">
              <MessageSquare className="h-2.5 w-2.5" />
              <span>
                +{followUpTurns.length} {t.delegationCard.followUpTurnsUnit}
              </span>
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

            {(delegationMode === 'pipeline' || delegationMode === 'dag') &&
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
          (delegationMode === 'pipeline' || delegationMode === 'dag') &&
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

  if (isRunning) {
    return (
      <>
        <div className="phasor-delegation-running">{cardInner}</div>
        {cardContextMenu}
      </>
    );
  }

  return (
    <>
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
      {cardContextMenu}
    </>
  );
}

type PipelineRelayState = 'active' | 'charging' | 'done' | 'blocked' | 'pending';

function PipelineRelayConnector({
  state,
  label
}: {
  state: PipelineRelayState;
  label: string;
}) {
  return (
    <div className="relative flex items-stretch" title={label} aria-label={label}>
      <div className="hidden w-12 shrink-0 sm:block md:w-16" aria-hidden="true" />
      <div className="flex flex-1 items-center justify-center">
        <div className="relative flex h-8 w-10 items-center justify-center">
          {state === 'active' && (
            <>
              <span
                aria-hidden="true"
                className="phasor-relay-aura pointer-events-none absolute inset-y-0.5 w-4 rounded-full bg-gradient-to-b from-emerald-400/20 via-sky-400/32 to-violet-400/22 blur-[3px]"
              />
              <div className="phasor-relay-stream-flow relative h-full w-[2.5px] overflow-hidden rounded-full">
                <span className="phasor-relay-drop absolute inset-x-0 top-0 h-[52%] rounded-full" />
                <span className="phasor-relay-drop phasor-relay-drop-delayed absolute inset-x-0 top-0 h-[44%] rounded-full opacity-85" />
              </div>
              <svg
                viewBox="0 0 22 28"
                width={22}
                height={28}
                aria-hidden="true"
                className="pointer-events-none absolute overflow-visible"
              >
                <path
                  d="M5.5 7.5 L11 13 L16.5 7.5"
                  fill="none"
                  stroke="#0ea5e9"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="phasor-relay-chevron-1"
                />
                <path
                  d="M5.5 15 L11 20.5 L16.5 15"
                  fill="none"
                  stroke="#8b5cf6"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="phasor-relay-chevron-2"
                />
              </svg>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -top-[2px] h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_7px_rgba(16,185,129,0.95)]"
              />
              <span
                aria-hidden="true"
                className="phasor-orb-pulse pointer-events-none absolute -bottom-[2.5px] h-2 w-2 rounded-full bg-sky-400 shadow-[0_0_9px_rgba(14,165,233,0.95)]"
              />
            </>
          )}

          {state === 'charging' && (
            <>
              <div className="relative h-full w-[2px] overflow-hidden rounded-full bg-gradient-to-b from-sky-300/85 via-sky-200/55 to-slate-200/50">
                <span className="phasor-relay-drop-soft absolute inset-x-0 top-0 h-[46%] rounded-full" />
              </div>
              <svg
                viewBox="0 0 22 28"
                width={22}
                height={28}
                aria-hidden="true"
                className="pointer-events-none absolute overflow-visible"
              >
                <path
                  d="M6 11 L11 16 L16 11"
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="phasor-relay-chevron-soft"
                />
              </svg>
              <span
                aria-hidden="true"
                className="phasor-orb-pulse pointer-events-none absolute -top-[2px] h-1.5 w-1.5 rounded-full bg-sky-400 shadow-[0_0_6px_rgba(56,189,248,0.85)]"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-[2px] h-1.5 w-1.5 rounded-full bg-slate-300/85"
              />
            </>
          )}

          {state === 'done' && (
            <>
              <div className="h-full w-[2px] rounded-full bg-gradient-to-b from-emerald-300/85 via-teal-300/80 to-sky-300/80" />
              <svg
                viewBox="0 0 22 28"
                width={22}
                height={28}
                aria-hidden="true"
                className="pointer-events-none absolute overflow-visible"
              >
                <path
                  d="M6.5 11.5 L11 16 L15.5 11.5"
                  fill="none"
                  stroke="#10b981"
                  strokeOpacity="0.85"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -top-[2px] h-1.5 w-1.5 rounded-full bg-emerald-400/85"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-[2px] h-1.5 w-1.5 rounded-full bg-sky-400/75"
              />
            </>
          )}

          {state === 'blocked' && (
            <>
              <div className="h-full border-l-[1.5px] border-dashed border-rose-300/85" />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute h-2 w-2 rounded-full bg-rose-400/85 ring-2 ring-white"
              />
            </>
          )}

          {state === 'pending' && (
            <>
              <div className="h-full border-l-[1.5px] border-dashed border-slate-300/75" />
              <svg
                viewBox="0 0 22 28"
                width={22}
                height={28}
                aria-hidden="true"
                className="pointer-events-none absolute overflow-visible"
              >
                <path
                  d="M6.5 11.5 L11 16 L15.5 11.5"
                  fill="none"
                  stroke="#cbd5e1"
                  strokeWidth="1.45"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -top-[1.5px] h-1 w-1 rounded-full bg-slate-300/80"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-[1.5px] h-1 w-1 rounded-full bg-slate-300/80"
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function getOpticalAnchors(count: number): number[] {
  if (count <= 1) return [160];
  if (count === 2) return [76, 244];
  if (count === 3) return [48, 160, 272];
  const span = 240;
  const start = 40;
  const step = span / (count - 1);
  return Array.from({ length: count }, (_, i) => Math.round(start + i * step));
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

  const fromAnchors = getOpticalAnchors(fromEntries.length);
  const toAnchors = getOpticalAnchors(toEntries.length);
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
        d: `M ${fx} 3 C ${fx} 22, ${tx} 18, ${tx} 39`,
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
        d: `M ${fx} 3 C ${fx} 23, ${tx} 19, ${tx} 39`,
        branchState
      });
    });
  } else {
    // N -> M: converge through central optical prism (160, 21) then fan out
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
        d: `M ${fx} 3 C ${fx} 14, 160 12, 160 21`,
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
        d: `M 160 21 C 160 30, ${tx} 28, ${tx} 39`,
        branchState
      });
    });
  }

  return (
    <div className="relative flex items-stretch" title={label} aria-label={label}>
      <div className="hidden w-12 shrink-0 sm:block md:w-16" aria-hidden="true" />
      <div className="flex flex-1 items-center justify-center px-2">
        <svg
          viewBox="0 0 320 42"
          preserveAspectRatio="xMidYMid meet"
          className="h-[42px] w-full max-w-[460px] overflow-visible"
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
                    strokeOpacity="0.22"
                    strokeWidth="6"
                    strokeLinecap="round"
                  />
                  <path
                    d={d}
                    fill="none"
                    stroke={`url(#${uid}-active)`}
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                  <path
                    d={d}
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeDasharray="24 136"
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
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  />
                  <path
                    d={d}
                    fill="none"
                    stroke="#ffffff"
                    strokeOpacity="0.92"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeDasharray="18 142"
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
                  strokeWidth="1.9"
                  strokeLinecap="round"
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
              />
            );
          })}

          {/* Central prism node for N -> M transitions */}
          {!isFanOut && !isFanIn && (
            <circle
              cx="160"
              cy="21"
              r={state === 'active' ? 4 : 3}
              fill={
                state === 'active'
                  ? '#0ea5e9'
                  : state === 'done'
                    ? '#10b981'
                    : state === 'blocked'
                      ? '#fb7185'
                      : '#cbd5e1'
              }
              stroke="#ffffff"
              strokeWidth="1.5"
            />
          )}

          {/* Top emitter dots */}
          {fromAnchors.map((fx, idx) => {
            const st = fromEntries[idx]?.run?.status;
            const fill =
              st === 'completed'
                ? '#10b981'
                : st === 'running'
                  ? '#38bdf8'
                  : st === 'failed' || st === 'cancelled' || st === 'rate_limited'
                    ? '#fb7185'
                    : '#cbd5e1';
            return <circle key={`top-${idx}`} cx={fx} cy={3} r={2.6} fill={fill} />;
          })}

          {/* Bottom receiver dots + directional chevron on single convergence point */}
          {toAnchors.map((tx, idx) => {
            const st = toEntries[idx]?.run?.status;
            const isActiveTarget = st === 'running';
            const fill = isActiveTarget
              ? '#0ea5e9'
              : st && st !== 'queued'
                ? '#10b981'
                : state === 'blocked'
                  ? '#fb7185'
                  : '#cbd5e1';
            return (
              <g key={`bot-${idx}`}>
                {isActiveTarget && (
                  <circle cx={tx} cy={39} r={6.5} fill="#38bdf8" fillOpacity="0.22" />
                )}
                <circle cx={tx} cy={39} r={isActiveTarget ? 3.2 : 2.6} fill={fill} />
              </g>
            );
          })}

          {/* Directional downward chevron cues */}
          {isFanIn && (
            <path
              d="M 155 29 L 160 34.5 L 165 29"
              fill="none"
              stroke={
                state === 'active'
                  ? '#8b5cf6'
                  : state === 'done'
                    ? '#10b981'
                    : state === 'charging'
                      ? '#38bdf8'
                      : '#cbd5e1'
              }
              strokeWidth="1.65"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={state === 'active' ? 'phasor-relay-chevron-2' : undefined}
            />
          )}
          {isFanOut && (
            <path
              d="M 155 11 L 160 16.5 L 165 11"
              fill="none"
              stroke={
                state === 'active'
                  ? '#0ea5e9'
                  : state === 'done'
                    ? '#10b981'
                    : state === 'charging'
                      ? '#38bdf8'
                      : '#cbd5e1'
              }
              strokeWidth="1.65"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={state === 'active' ? 'phasor-relay-chevron-1' : undefined}
            />
          )}
        </svg>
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
  const isMulti = entries.length > 1;
  const isPipelineGroup = isMulti && delegationMode === 'pipeline';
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
  const isOrderedFlowGroup = isPipelineGroup || isDagGroup;
  const firstEntryId = entries[0]?.runId ?? null;
  const lastEntryId = entries[entries.length - 1]?.runId ?? null;
  const stackRef = useRef<HTMLDivElement | null>(null);
  const firstRowRef = useRef<HTMLDivElement | null>(null);
  const lastRowRef = useRef<HTMLDivElement | null>(null);
  const [spineBounds, setSpineBounds] = useState<{ top: number; height: number } | null>(null);

  useLayoutEffect(() => {
    if (!isMulti) {
      setSpineBounds(null);
      return;
    }

    const updateBounds = () => {
      const stack = stackRef.current;
      const firstRow = firstRowRef.current;
      const lastRow = lastRowRef.current;
      if (!stack || !firstRow || !lastRow) return;
      const stackRect = stack.getBoundingClientRect();
      const firstRect = firstRow.getBoundingClientRect();
      const lastRect = lastRow.getBoundingClientRect();
      const scale = stack.offsetHeight > 0 ? stackRect.height / stack.offsetHeight : 1;
      const safeScale = scale > 0.01 ? scale : 1;
      const top = Math.max(0, (firstRect.top - stackRect.top + firstRect.height / 2) / safeScale);
      const bottom = Math.max(
        top,
        (lastRect.top - stackRect.top + lastRect.height / 2) / safeScale
      );
      const height = Math.max(0, bottom - top);
      setSpineBounds((prev) =>
        prev && Math.abs(prev.top - top) < 0.5 && Math.abs(prev.height - height) < 0.5
          ? prev
          : { top, height }
      );
    };

    updateBounds();

    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => updateBounds());
    if (stackRef.current) ro.observe(stackRef.current);
    if (firstRowRef.current) ro.observe(firstRowRef.current);
    if (lastRowRef.current) ro.observe(lastRowRef.current);
    return () => ro.disconnect();
  }, [isMulti, entries.length, delegationMode, dagStages.length, firstEntryId, lastEntryId]);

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
      ? 'bg-gradient-to-r from-emerald-200/90 via-sky-200/90 to-violet-200/90'
      : hubState === 'failed'
        ? 'bg-gradient-to-r from-rose-300/90 via-rose-200/90 to-slate-200/90'
        : hubState === 'warning'
          ? 'bg-gradient-to-r from-amber-300/90 via-amber-200/80 to-slate-200/90'
          : 'bg-gradient-to-r from-indigo-200/75 via-sky-200/70 to-slate-200/90';
  const leftDotClass =
    hubState === 'running'
      ? 'bg-sky-400 shadow-[0_0_8px_rgba(14,165,233,0.9)] phasor-orb-pulse'
      : hubState === 'failed'
        ? 'bg-rose-400 shadow-[0_0_6px_rgba(244,63,94,0.75)]'
        : hubState === 'warning'
          ? 'bg-amber-400'
          : 'bg-sky-300/85';
  const rightDotClass =
    hubState === 'running'
      ? 'bg-violet-400 shadow-[0_0_9px_rgba(139,92,246,0.9)] phasor-orb-pulse'
      : hubState === 'failed'
        ? 'bg-rose-300'
        : hubState === 'warning'
          ? 'bg-amber-300'
          : 'bg-slate-300/90';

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

  const modeLabel = isDagGroup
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

          {/* Wide Optical Pulse Laser Bridge (aligned with Hub center) */}
          <div className="relative mt-[32px] hidden h-5 w-20 shrink-0 items-center sm:flex md:w-28">
            <div
              className={`relative w-full overflow-hidden rounded-full ${
                anyRunning
                  ? 'h-[2.5px] shadow-[0_0_8px_rgba(14,165,233,0.42)]'
                  : 'h-[2px]'
              } ${wireClass}`}
            >
              {anyRunning && (
                <>
                  <span className="phasor-delegation-wire-pulse absolute inset-y-0 left-0 w-[46%] rounded-full" />
                  <span className="phasor-delegation-wire-pulse phasor-delegation-wire-pulse-delayed absolute inset-y-0 left-0 w-[34%] rounded-full opacity-80" />
                </>
              )}
            </div>

            <span
              className={`pointer-events-none absolute left-0 h-2 w-2 -translate-x-1/2 rounded-full transition-all ${leftDotClass}`}
            />

            <span
              className={`pointer-events-none absolute right-0 h-2 w-2 translate-x-1/2 rounded-full transition-all ${rightDotClass}`}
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

            {/* Horizontal trunk rail from Hub equator to vertical fan-out spine */}
            <div className="relative mb-[38px] flex h-5 w-8 shrink-0 items-center md:w-12">
              <div
                className={`relative w-full overflow-hidden rounded-full ${
                  anyRunning
                    ? 'h-[2.5px] shadow-[0_0_8px_rgba(14,165,233,0.42)]'
                    : 'h-[2px]'
                } ${wireClass}`}
              >
                {anyRunning && (
                  <>
                    <span className="phasor-delegation-wire-pulse absolute inset-y-0 left-0 w-[55%] rounded-full" />
                    <span className="phasor-delegation-wire-pulse phasor-delegation-wire-pulse-delayed absolute inset-y-0 left-0 w-[38%] rounded-full opacity-80" />
                  </>
                )}
              </div>

              <span
                className={`pointer-events-none absolute left-0 h-2 w-2 -translate-x-1/2 rounded-full transition-all ${leftDotClass}`}
              />

              <span
                className={`pointer-events-none absolute right-0 z-10 h-2 w-2 translate-x-1/2 rounded-full transition-all ${rightDotClass}`}
              />
            </div>
          </div>

          {/* Fan-out, sequential pipeline, or staged DAG stack of delegated sub-agent cards */}
          <div
            ref={stackRef}
            className={`relative flex min-w-0 flex-1 flex-col ${isOrderedFlowGroup ? 'py-1.5' : ''}`}
          >
            {/* Continuous vertical optical spine connecting Main Session trunk to all delegated cards */}
            {spineBounds && spineBounds.height > 0 && (
              <div
                aria-hidden="true"
                style={{ top: spineBounds.top, height: spineBounds.height }}
                className={`pointer-events-none absolute left-0 hidden -translate-x-1/2 overflow-hidden rounded-full sm:block ${
                  anyRunning
                    ? 'w-[2.5px] phasor-delegation-spine-flow'
                    : hubState === 'failed'
                      ? 'w-[2px] bg-gradient-to-b from-rose-200/85 via-rose-300/80 to-slate-200/85'
                      : hubState === 'warning'
                        ? 'w-[2px] bg-gradient-to-b from-amber-200/85 via-amber-200/75 to-slate-200/85'
                        : 'w-[2px] bg-gradient-to-b from-indigo-200/70 via-sky-200/70 to-emerald-200/75'
                }`}
              >
                {anyRunning &&
                  (isOrderedFlowGroup ? (
                    <>
                      <span className="phasor-delegation-spine-pulse-down absolute inset-x-0 top-0 h-[28%] rounded-full" />
                      <span
                        style={{ animationDelay: '0.7s' }}
                        className="phasor-delegation-spine-pulse-down absolute inset-x-0 top-0 h-[26%] rounded-full opacity-90"
                      />
                      <span
                        style={{ animationDelay: '1.4s' }}
                        className="phasor-delegation-spine-pulse-down absolute inset-x-0 top-0 h-[24%] rounded-full opacity-80"
                      />
                    </>
                  ) : (
                    <>
                      <div className="absolute inset-x-0 top-0 h-1/2 overflow-hidden">
                        <span className="phasor-delegation-spine-pulse-half-up absolute inset-x-0 bottom-0 h-[44%] rounded-full" />
                        <span
                          style={{ animationDelay: '0.78s' }}
                          className="phasor-delegation-spine-pulse-half-up absolute inset-x-0 bottom-0 h-[36%] rounded-full opacity-80"
                        />
                      </div>
                      <div className="absolute inset-x-0 bottom-0 h-1/2 overflow-hidden">
                        <span className="phasor-delegation-spine-pulse-half-down absolute inset-x-0 top-0 h-[44%] rounded-full" />
                        <span
                          style={{ animationDelay: '0.78s' }}
                          className="phasor-delegation-spine-pulse-half-down absolute inset-x-0 top-0 h-[36%] rounded-full opacity-80"
                        />
                      </div>
                    </>
                  ))}
              </div>
            )}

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

                  return (
                    <div key={`dag-stage-${stage.stageIndex}`} className="flex flex-col">
                      <div
                        ref={isFirstStage ? firstRowRef : isLastStage ? lastRowRef : undefined}
                        className="relative flex items-stretch"
                      >
                        {/* Horizontal branch rail from vertical spine to this stage */}
                        <div className="relative hidden w-12 shrink-0 items-center sm:flex md:w-16">
                          {stageRunning && (
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute left-0 z-10 h-2 w-2 -translate-x-1/2 rounded-full bg-sky-400 shadow-[0_0_8px_rgba(14,165,233,0.95)]"
                            />
                          )}
                          <div
                            className={`relative w-full overflow-hidden rounded-r-full ${
                              stageRunning
                                ? 'h-[2.5px] bg-gradient-to-r from-emerald-200/90 via-sky-300/95 to-violet-300/90 shadow-[0_0_8px_rgba(14,165,233,0.4)]'
                                : stageCompleted
                                  ? 'h-[2px] bg-gradient-to-r from-sky-200/75 to-emerald-200/80'
                                  : stageFailed
                                    ? 'h-[2px] bg-rose-200/85'
                                    : stageWarning
                                      ? 'h-[2px] bg-amber-200/85'
                                      : 'h-[2px] bg-slate-200/85'
                            }`}
                          >
                            {stageRunning && (
                              <>
                                <span className="phasor-delegation-wire-pulse absolute inset-y-0 left-0 w-[46%] rounded-full" />
                                <span className="phasor-delegation-wire-pulse phasor-delegation-wire-pulse-delayed absolute inset-y-0 left-0 w-[34%] rounded-full opacity-80" />
                              </>
                            )}
                          </div>
                          <span
                            className={`pointer-events-none absolute right-0 h-2 w-2 translate-x-1/2 rounded-full transition-all ${
                              stageRunning
                                ? 'bg-sky-400 shadow-[0_0_9px_rgba(14,165,233,0.95)] phasor-orb-pulse'
                                : stageCompleted
                                  ? 'bg-emerald-400/80'
                                  : stageFailed
                                    ? 'bg-rose-400/90'
                                    : stageWarning
                                      ? 'bg-amber-400/85'
                                      : 'bg-slate-300/90'
                            }`}
                          />
                        </div>

                        <div className="min-w-0 flex-1">
                          {stage.items.length === 1 ? (
                            (() => {
                              const { entry, originalIndex } = stage.items[0];
                              const depNums = Array.isArray(entry.delegationNode.meta?.dependsOnStepNumbers)
                                ? (entry.delegationNode.meta?.dependsOnStepNumbers as number[])
                                : [];
                              return (
                                <div
                                  data-node-id={entry.delegationNode.id}
                                  data-run-id={entry.runId}
                                >
                                  <DelegatedAgentCard
                                    delegationNode={entry.delegationNode}
                                    executionNodes={entry.executionNodes}
                                    run={entry.run}
                                    followUpTurns={entry.followUpTurns}
                                    delegationMode={delegationMode}
                                    stepNumber={originalIndex + 1}
                                    dependsOnStepNumbers={depNums}
                                    isSelected={selectedRunId === entry.runId}
                                    onOpenDetail={onOpenDetail}
                                    onTrace={onTrace}
                                  />
                                </div>
                              );
                            })()
                          ) : (
                            <div
                              className={`rounded-2xl border p-2 transition-colors ${
                                stageRunning
                                  ? 'border-sky-200/85 bg-sky-50/30 shadow-[0_2px_14px_-6px_rgba(14,165,233,0.16)]'
                                  : stageCompleted
                                    ? 'border-emerald-200/70 bg-emerald-50/20'
                                    : 'border-slate-200/75 bg-slate-50/50'
                              }`}
                            >
                              <div className="mb-1.5 flex items-center justify-between px-1 text-[10.5px] font-medium text-slate-400">
                                <span className="inline-flex items-center gap-1.5">
                                  <span
                                    className={`h-1.5 w-1.5 rounded-full ${
                                      stageRunning
                                        ? 'bg-sky-400 phasor-orb-pulse'
                                        : stageCompleted
                                          ? 'bg-emerald-400'
                                          : 'bg-slate-300'
                                    }`}
                                  />
                                  <span className="text-slate-600">
                                    {t.delegationCard.stagePrefix}
                                    {stagePos + 1}
                                  </span>
                                  <span className="text-slate-300">·</span>
                                  <span className="text-sky-600">
                                    {stage.items.length} {t.delegationCard.parallelStageBadge}
                                  </span>
                                </span>
                              </div>
                              <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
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
                                      className="min-w-0"
                                    >
                                      <DelegatedAgentCard
                                        delegationNode={entry.delegationNode}
                                        executionNodes={entry.executionNodes}
                                        run={entry.run}
                                        followUpTurns={entry.followUpTurns}
                                        delegationMode={delegationMode}
                                        stepNumber={originalIndex + 1}
                                        dependsOnStepNumbers={depNums}
                                        isSelected={selectedRunId === entry.runId}
                                        onOpenDetail={onOpenDetail}
                                        onTrace={onTrace}
                                      />
                                    </div>
                                  );
                                })}
                              </div>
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
                  const entryWarning = entryStatus === 'rate_limited' || entryStatus === 'cancelled';
                  const isPipeline = delegationMode === 'pipeline';
                  const nextEntry = !isLast ? entries[idx + 1] : null;
                  const nextStatus = nextEntry?.run?.status;
                  const relayState: PipelineRelayState =
                    nextStatus === 'running'
                      ? 'active'
                      : entryRunning && (!nextStatus || nextStatus === 'queued')
                        ? 'charging'
                        : entryCompleted && nextStatus && nextStatus !== 'queued'
                          ? 'done'
                          : (entryFailed || entryWarning) && (!nextStatus || nextStatus === 'queued')
                            ? 'blocked'
                            : 'pending';

                  return (
                    <div key={entry.runId} className="flex flex-col">
                      <div
                        ref={isFirst ? firstRowRef : isLast ? lastRowRef : undefined}
                        data-node-id={entry.delegationNode.id}
                        data-run-id={entry.runId}
                        className={`relative flex items-stretch ${isPipeline ? '' : 'py-1.5'}`}
                      >
                        {/* Horizontal branch rail from vertical spine to delegated card */}
                        <div className="relative hidden w-12 shrink-0 items-center sm:flex md:w-16">
                          {entryRunning && (
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute left-0 z-10 h-2 w-2 -translate-x-1/2 rounded-full bg-sky-400 shadow-[0_0_8px_rgba(14,165,233,0.95)]"
                            />
                          )}
                          <div
                            className={`relative w-full overflow-hidden rounded-r-full ${
                              entryRunning
                                ? 'h-[2.5px] bg-gradient-to-r from-emerald-200/90 via-sky-300/95 to-violet-300/90 shadow-[0_0_8px_rgba(14,165,233,0.4)]'
                                : entryCompleted
                                  ? 'h-[2px] bg-gradient-to-r from-sky-200/75 to-emerald-200/80'
                                  : entryFailed
                                    ? 'h-[2px] bg-rose-200/85'
                                    : entryWarning
                                      ? 'h-[2px] bg-amber-200/85'
                                      : 'h-[2px] bg-slate-200/85'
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
                                : entryCompleted
                                  ? 'bg-emerald-400/80'
                                  : entryFailed
                                    ? 'bg-rose-400/90'
                                    : entryWarning
                                      ? 'bg-amber-400/85'
                                      : 'bg-slate-300/90'
                            }`}
                          />
                        </div>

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

                      {/* Pipeline Vertical Optical Relay Effect between Step i and Step i+1 */}
                      {isPipeline && !isLast && (
                        <PipelineRelayConnector
                          state={relayState}
                          label={t.delegationCard.relayHandoff}
                        />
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
 * Collapsible inline "Delegation Result Received" card rendered in the main chat stream
 * when delegated worker(s) complete, right before the coordinator synthesis turn.
 */
export function DelegationResultGroupCard({
  resultNodes,
  onOpenDetail,
  onOpenFile
}: {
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
    const specialist = meta.specialist as
      | { nameZh?: string; nameEn?: string }
      | null
      | undefined;
    const targetAgentObj = agents.find((a) => a.id === targetAgentId);
    const label = specialist
      ? locale === 'zh'
        ? specialist.nameZh ?? `@${targetAgentId}`
        : specialist.nameEn ?? `@${targetAgentId}`
      : targetAgentObj?.label ?? `@${targetAgentId}`;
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
              <span
                key={node.id}
                className="inline-flex items-center gap-1 text-[12px]"
              >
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
          const isApproved = titleLower.startsWith('approved') || seg.node.meta?.status === 'approved';
          const isRejected = titleLower.startsWith('rejected') || seg.node.meta?.status === 'rejected';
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
            <div
              key={seg.node.id}
              data-node-id={seg.node.id}
              className="px-0.5 py-0.5"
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
      })}

      {subagentWorkers.length > 0 && (
        <LiveSubagentDeck
          taskId={taskId}
          workers={subagentWorkers}
          isTurnActive={isRunning}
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
  const isCompleted =
    !isThreadRunning && !isQueued && !isFailed && !isCancelled && !isRateLimited;
  const isReadOnly = delegationNode.meta?.capability === 'readOnly';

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
        ? Math.max(
            0,
            Date.parse(executionNodes[executionNodes.length - 1].createdAt) - runStartMs
          )
        : 0;

  const totalNodeCount =
    executionNodes.length +
    followUpTurns.reduce((sum, ft) => sum + ft.executionNodes.length, 0);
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
    <aside className="phasor-animate-in flex h-full w-[460px] shrink-0 flex-col border-l border-slate-200/90 bg-white xl:w-[540px]">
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
              isQueued
                ? t.delegationCard.waitingPriorStep
                : t.delegationCard.followUpPlaceholder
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
                  void api.retryDelegationRun(delegationNode.runId).finally(() => setActionBusy(null));
                }}
                className="inline-flex items-center gap-1 rounded-md border border-sky-200/80 bg-white px-2 py-0.5 text-[10.5px] font-medium text-sky-700 transition hover:bg-sky-50 disabled:opacity-50"
              >
                <RotateCcw className="h-3 w-3" />
                <span>{t.delegationCard.retryStep}</span>
              </button>
            )}
            {(delegationMode === 'pipeline' || delegationMode === 'dag') &&
              (isRootRunning || isFailed || isCancelled || isRateLimited || isQueued) && (
                <button
                  type="button"
                  disabled={actionBusy !== null}
                  onClick={() => {
                    setActionBusy('skip');
                    void api.skipDelegationRun(delegationNode.runId).finally(() => setActionBusy(null));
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
                <span>
                  {copied ? t.delegationCard.copiedResult : t.delegationCard.copyResult}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
