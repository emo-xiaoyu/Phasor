import type { BotMessage, BotProfile, Task } from '@phasor/protocol';
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  GitBranch,
  GitMerge,
  Globe,
  Loader2,
  MessageCircle,
  Monitor,
  Pin,
  RefreshCw,
  Reply,
  Settings2,
  Sparkles,
  Square,
  Users,
  Wrench
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useI18n } from '../i18n';
import { classifyBotTraceStepDisplay } from '../lib/phasor-device-trace';
import { AgentBrandIcon } from './AgentBrandIcon';
import { UserMessageWithAttachments } from './AttachmentStrip';
import { BotAvatarBadge, type BotAvatarMood } from './BotAvatarBadge';
import { GroupReactionPills, GroupReactionQuickPicker } from './GroupReactionEmoji';
import { MarkdownView } from './MarkdownView';

export function formatBotDuration(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return '';
  const totalSec = Math.max(1, Math.round(ms / 1000));
  if (totalSec < 60) return `${totalSec}s`;
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return sec > 0 ? `${min}m ${sec}s` : `${min}m`;
}

export function formatMessageTimestamp(iso: string, isZh: boolean): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  if (sameDay) return `${hh}:${mm}`;
  if (isZh) {
    return `${d.getMonth() + 1}月${d.getDate()}日 ${hh}:${mm}`;
  }
  return `${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} ${hh}:${mm}`;
}

interface BotMessageItemProps {
  msg: BotMessage;
  senderBot: BotProfile | null;
  isGroup: boolean;
  isLatestAssistant: boolean;
  activeBotMood: BotAvatarMood;
  tasks?: Task[];
  onRetry: (messageId: string) => Promise<void>;
  onOpenSettings: () => void;
  onOpenTask: (taskId: string) => void;
  onQuoteReply?: (msg: BotMessage, senderBot: BotProfile | null) => void;
  onPinDecision?: (msg: BotMessage, senderBot: BotProfile | null) => void;
  onToggleReaction?: (messageId: string, emoji: string) => void;
  onSpawnWorktree?: (msg: BotMessage, senderBot: BotProfile | null) => void;
  onMergeWorktreeTask?: (taskId: string) => Promise<void>;
  onExecuteAction: (input: {
    messageId: string;
    actionId: string;
    kind: BotMessage['actions'][number]['kind'];
    payload: Record<string, unknown>;
  }) => Promise<void>;
}

export function BotMessageItem({
  msg,
  senderBot,
  isGroup,
  isLatestAssistant,
  activeBotMood,
  tasks,
  onRetry,
  onOpenSettings,
  onOpenTask,
  onQuoteReply,
  onPinDecision,
  onToggleReaction,
  onSpawnWorktree,
  onMergeWorktreeTask,
  onExecuteAction
}: BotMessageItemProps) {
  const { t, locale } = useI18n();
  const isZh = locale === 'zh';
  const tr = t.botFleet.trace;

  const [traceOpen, setTraceOpen] = useState(false);
  const [errorDetailOpen, setErrorDetailOpen] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [mergingTask, setMergingTask] = useState(false);
  const [mergedTaskDone, setMergedTaskDone] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const isStreaming = Boolean(msg.streaming || msg.status === 'streaming');

  useEffect(() => {
    if (!isStreaming) return;
    setNowMs(Date.now());
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [isStreaming]);

  if (msg.role === 'user') {
    const userReactions = msg.reactions ?? [];
    return (
      <div className="group flex flex-col items-end gap-1">
        {msg.replyQuote && msg.replyQuote.excerpt && (
          <div className="max-w-[78%] rounded-xl border border-slate-200/80 bg-slate-50/90 px-3 py-1.5 text-[11px] text-slate-600">
            <span className="font-semibold text-sky-700">
              {isZh ? '回复' : 'Reply'} {msg.replyQuote.senderName}
              {msg.replyQuote.senderHandle ? ` (@${msg.replyQuote.senderHandle})` : ''}：
            </span>
            <span className="line-clamp-2 text-slate-500">{msg.replyQuote.excerpt}</span>
          </div>
        )}
        <div className="max-w-[82%] rounded-2xl bg-[var(--user-bubble-bg)] px-4 py-2.5 text-[13.5px] leading-relaxed text-[var(--user-bubble-fg)] ring-[0.5px] ring-[var(--user-bubble-border)]">
          <UserMessageWithAttachments content={msg.content} />
        </div>
        {userReactions.length > 0 && (
          <GroupReactionPills
            reactions={userReactions}
            onToggle={(emoji) => onToggleReaction?.(msg.id, emoji)}
            align="right"
            className="pr-1"
          />
        )}
      </div>
    );
  }

  if (msg.senderKind === 'system' && isGroup) {
    return (
      <div className="flex items-center gap-3 py-1.5">
        <div className="h-px flex-1 bg-slate-200/80" />
        <div className="inline-flex max-w-[85%] items-center gap-1.5 rounded-full border border-slate-200/90 bg-slate-50/90 px-3 py-1 text-[11px] font-medium text-slate-600 shadow-2xs">
          <Users className="h-3 w-3 shrink-0 text-sky-600" />
          <span className="truncate">{msg.content}</span>
          <span className="shrink-0 font-mono text-[10px] text-slate-400">
            {formatMessageTimestamp(msg.createdAt, isZh)}
          </span>
        </div>
        <div className="h-px flex-1 bg-slate-200/80" />
      </div>
    );
  }

  // Detect both structured failed messages and legacy failure text messages
  const legacyFailMatch =
    msg.status !== 'failed' && !msg.errorSummary
      ? msg.content.match(/^⚠️\s*\*\*(.+?)\*\*\s*调用\s*`([^`]+)`\s*失败[：:]\s*([\s\S]+)$/)
      : null;

  const isFailed = msg.status === 'failed' || Boolean(legacyFailMatch);
  const isAborted = msg.status === 'aborted';
  const engineId =
    msg.engineId ?? (legacyFailMatch?.[2] as BotMessage['engineId']) ?? senderBot?.agentId ?? null;
  const modelId = msg.modelId ?? senderBot?.model ?? null;
  const traceSteps = msg.trace ?? [];
  const hasThinking = Boolean(msg.thinking && msg.thinking.trim().length > 0);
  const hasTraceInfo = traceSteps.length > 0 || hasThinking || Boolean(engineId);

  const createdMs = Date.parse(msg.createdAt);
  const liveElapsedMs =
    isStreaming && Number.isFinite(createdMs) ? Math.max(0, nowMs - createdMs) : null;
  const durationLabel = formatBotDuration(isStreaming ? liveElapsedMs : msg.durationMs);

  const activeRunningStep = [...traceSteps].reverse().find((s) => s.status === 'running');
  const activeStepDisplay = activeRunningStep
    ? classifyBotTraceStepDisplay(activeRunningStep, isZh)
    : null;
  const activeStepSummary = activeStepDisplay
    ? activeStepDisplay.prefix
      ? `${activeStepDisplay.prefix} ${activeStepDisplay.label}`
      : activeStepDisplay.label
    : '';
  const toolStepsCount = traceSteps.filter(
    (s) => s.kind === 'tool_call' || s.kind === 'tool_result'
  ).length;

  const errorHeadline =
    msg.errorSummary ||
    (legacyFailMatch?.[3]?.trim() ?? '') ||
    (isZh ? '引擎调用失败' : 'Engine execution failed');
  const errorRawDetail = msg.errorDetail || legacyFailMatch?.[3]?.trim() || '';
  const showBodyProse =
    !legacyFailMatch && (msg.content.trim().length > 0 || (isStreaming && !isFailed));

  const senderLabel = msg.senderName || senderBot?.name || 'Bot';

  const statusText = (() => {
    if (isStreaming) {
      if (isGroup) return '';
      const parts: string[] = [tr.thinking];
      if (durationLabel) parts.push(durationLabel);
      if (activeStepSummary) parts.push(activeStepSummary);
      return parts.join(' · ');
    }
    if (isFailed) {
      if (durationLabel) {
        return isZh ? `${durationLabel} ${tr.failedAfter}` : `${tr.failedAfter} (${durationLabel})`;
      }
      return isZh ? '执行失败' : 'Failed';
    }
    if (isAborted) {
      return durationLabel ? `${tr.abortedAfter} · ${durationLabel}` : tr.abortedAfter;
    }
    if (isGroup) return '';
    if (durationLabel) {
      const stepSuffix = toolStepsCount > 0 ? ` · ${toolStepsCount} ${tr.stepsUnit}` : '';
      return `${tr.completedIn} ${durationLabel}${stepSuffix}`;
    }
    return '';
  })();

  const handleRetryClick = async () => {
    if (retrying) return;
    setRetrying(true);
    try {
      await onRetry(msg.id);
    } finally {
      setRetrying(false);
    }
  };

  const isBanter = isGroup && msg.turnRole === 'banter';
  const msgReactions = msg.reactions ?? [];
  const linkedSpawnedTask =
    msg.spawnedTaskId && tasks ? tasks.find((tk) => tk.id === msg.spawnedTaskId) : undefined;

  return (
    <div className="group flex flex-col gap-1.5">
      {/* Compact Collapsible Turn Header (Avatar + Name/Status + Chevron) */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={() => hasTraceInfo && setTraceOpen((v) => !v)}
            className={`inline-flex max-w-full items-center gap-2 rounded-lg py-0.5 pr-1.5 text-left transition ${
              hasTraceInfo ? 'cursor-pointer hover:bg-slate-100/80' : 'cursor-default'
            }`}
          >
            <span className="shrink-0">
              <BotAvatarBadge
                bot={senderBot}
                size={isGroup ? 'sm' : 'xs'}
                interactive={isLatestAssistant && !isFailed}
                mood={
                  isStreaming
                    ? 'working'
                    : isFailed
                      ? 'failed'
                      : isLatestAssistant
                        ? activeBotMood
                        : 'idle'
                }
              />
            </span>

            <span className="flex min-w-0 items-center gap-1.5 text-[12px]">
              {(isGroup || !statusText) && (
                <span className="truncate font-semibold text-slate-700">{senderLabel}</span>
              )}
              {statusText ? (
                <span
                  className={`truncate ${
                    isFailed
                      ? 'text-slate-500'
                      : isStreaming
                        ? 'font-medium text-sky-600'
                        : 'text-slate-400'
                  }`}
                >
                  {isGroup ? `· ${statusText}` : statusText}
                </span>
              ) : !isGroup && engineId ? (
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                  <AgentBrandIcon agentId={engineId} size={12} />
                  <span>{engineId}</span>
                </span>
              ) : null}

              {isStreaming && !isGroup && (
                <Loader2 className="h-3 w-3 shrink-0 animate-spin text-sky-500" />
              )}

              {hasTraceInfo &&
                !isGroup &&
                (traceOpen ? (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                ))}
            </span>
          </button>

          {msg.hopDepth > 0 && !isBanter && (
            <span className="rounded-md bg-sky-50 px-1.5 py-0.5 text-[10px] font-medium text-sky-700">
              {isZh ? `协同接力 #${msg.hopDepth}` : `handoff #${msg.hopDepth}`}
            </span>
          )}
        </div>

        {/* Hover Group Quick Actions */}
        {isGroup && !isStreaming && msg.content.trim().length > 0 && (
          <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
            {onQuoteReply && (
              <button
                type="button"
                onClick={() => onQuoteReply(msg, senderBot)}
                title={t.botFleet.group.quoteReply}
                className="inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-medium text-slate-500 hover:bg-slate-200/60 hover:text-slate-900"
              >
                <Reply className="h-3 w-3" />
                <span className="hidden sm:inline">{t.botFleet.group.quoteReply}</span>
              </button>
            )}
            {onPinDecision && (
              <button
                type="button"
                onClick={() => onPinDecision(msg, senderBot)}
                title={t.botFleet.group.pinDecision}
                className="rounded-md p-1 text-slate-400 hover:bg-amber-50 hover:text-amber-600"
              >
                <Pin className="h-3 w-3" />
              </button>
            )}
            {onSpawnWorktree && !isBanter && !msg.spawnedTaskId && (
              <button
                type="button"
                onClick={() => onSpawnWorktree(msg, senderBot)}
                title={t.botFleet.group.spawnWorktreeBtn}
                className="inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 hover:bg-emerald-50"
              >
                <GitBranch className="h-3 w-3" />
                <span className="hidden sm:inline">Worktree</span>
              </button>
            )}
            {onToggleReaction && (
              <GroupReactionQuickPicker
                popoverPlacement="bottom"
                onSelect={(emoji) => onToggleReaction(msg.id, emoji)}
              />
            )}
          </div>
        )}
      </div>

      {/* Expandable Execution Trace / Thinking Drawer */}
      {traceOpen && hasTraceInfo && (
        <div className="ml-1 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 text-[11.5px] text-slate-600">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200/60 pb-2 text-[11px] text-slate-500">
            <span className="font-semibold text-slate-700">{senderLabel}</span>
            {engineId && (
              <span className="inline-flex items-center gap-1 rounded-md bg-white px-1.5 py-0.5 text-[10.5px] font-medium text-slate-600 ring-1 ring-slate-200/80">
                <AgentBrandIcon agentId={engineId} size={11} />
                <span>{engineId}</span>
                {modelId && <span className="text-slate-400">· {modelId}</span>}
              </span>
            )}
            {durationLabel && (
              <span className="font-mono text-[10.5px] text-slate-400">{durationLabel}</span>
            )}
          </div>

          {hasThinking && (
            <div className="mt-2">
              <div className="mb-1 flex items-center gap-1 text-[10.5px] font-semibold text-slate-500">
                <Sparkles className="h-3 w-3 text-violet-500" />
                <span>{tr.thinkingProcess}</span>
              </div>
              <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-lg bg-white/90 p-2.5 font-sans text-[11px] leading-relaxed text-slate-600 ring-1 ring-slate-200/60">
                {msg.thinking}
              </pre>
            </div>
          )}

          {traceSteps.length > 0 && (
            <div className="mt-2 space-y-1.5">
              <div className="flex items-center gap-1 text-[10.5px] font-semibold text-slate-500">
                <Wrench className="h-3 w-3 text-slate-400" />
                <span>{tr.executionSteps}</span>
              </div>
              <div className="space-y-1">
                {traceSteps.map((step) => {
                  const display = classifyBotTraceStepDisplay(step, isZh);
                  return (
                    <div
                      key={step.id}
                      className="flex items-start gap-2 rounded-lg bg-white/80 px-2.5 py-1.5 ring-1 ring-slate-200/50"
                    >
                      <span className="mt-0.5 shrink-0">
                        {step.status === 'running' ? (
                          <Loader2 className="h-3 w-3 animate-spin text-sky-500" />
                        ) : step.status === 'failed' ? (
                          <AlertCircle className="h-3 w-3 text-rose-500" />
                        ) : display.category === 'browser' ? (
                          <Globe className="h-3 w-3 text-sky-600" />
                        ) : display.category === 'computer' ? (
                          <Monitor className="h-3 w-3 text-violet-600" />
                        ) : (
                          <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 truncate">
                          {display.prefix && (
                            <span className="shrink-0 font-semibold text-slate-800">
                              {display.prefix}
                            </span>
                          )}
                          <span
                            className={`truncate ${
                              display.prefix ? 'text-slate-600' : 'font-medium text-slate-700'
                            }`}
                          >
                            {display.label}
                          </span>
                        </div>
                        {step.detail && (
                          <div className="mt-0.5 line-clamp-2 font-mono text-[10px] text-slate-400">
                            {step.detail}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Structured Error Card (clean hairline card + expandable details + quick actions) */}
      {isFailed && (
        <div className="rounded-xl border border-slate-200/90 bg-white px-3.5 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
            <div className="min-w-0 flex-1 text-[12.5px] leading-relaxed text-rose-600">
              {errorHeadline}
            </div>
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 pl-6">
            <button
              type="button"
              onClick={() => setErrorDetailOpen((v) => !v)}
              className="inline-flex items-center gap-1 text-[11.5px] font-medium text-slate-600 transition hover:text-slate-900"
            >
              <span className="font-semibold text-slate-800">{engineId || 'engine'}</span>
              <span className="text-slate-500">{tr.details}</span>
              {errorDetailOpen ? (
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
              )}
            </button>

            <div className="flex items-center gap-1.5">
              {(msg.errorCategory === 'auth_expired' ||
                msg.errorCategory === 'model_unavailable') && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 transition hover:bg-slate-100"
                >
                  <Settings2 className="h-3 w-3" />
                  <span>{tr.engineSettings}</span>
                </button>
              )}
              <button
                type="button"
                disabled={retrying}
                onClick={() => void handleRetryClick()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 disabled:opacity-50"
              >
                <RefreshCw className={`h-3 w-3 ${retrying ? 'animate-spin' : ''}`} />
                <span>{tr.retryMsg}</span>
              </button>
            </div>
          </div>

          {errorDetailOpen && errorRawDetail && (
            <pre className="mt-2 ml-6 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-2.5 font-mono text-[10.5px] leading-relaxed text-slate-600 ring-1 ring-slate-200/70">
              {errorRawDetail}
            </pre>
          )}
        </div>
      )}

      {/* Clean Assistant Prose directly on canvas (no noisy outer bubble card) */}
      {showBodyProse && (
        <div
          className={`text-[13.5px] leading-[1.75] text-slate-800 ${
            msg.role === 'alert'
              ? 'border-l-2 border-amber-400 bg-amber-50/40 py-1.5 pl-3.5 pr-2 rounded-r-lg'
              : msg.role === 'briefing'
                ? 'border-l-2 border-emerald-400 bg-emerald-50/30 py-1.5 pl-3.5 pr-2 rounded-r-lg'
                : 'pl-0.5'
          }`}
        >
          {msg.content ? (
            <MarkdownView content={msg.content} />
          ) : isStreaming ? (
            isGroup ? (
              <span className="inline-flex items-center gap-1.5 rounded-2xl border border-slate-200/75 bg-slate-50/80 px-3 py-2">
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:-0.2s]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:-0.1s]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400" />
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
                <span>{activeStepSummary || tr.thinking}</span>
                <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-sky-500" />
              </span>
            )
          ) : null}
        </div>
      )}

      {isAborted && !msg.content.trim() && (
        <div className="flex items-center gap-2 pl-0.5 text-xs text-slate-400">
          <Square className="h-3 w-3" />
          <span>{isZh ? '已手动停止本轮回复' : 'Response stopped by user'}</span>
          <button
            type="button"
            disabled={retrying}
            onClick={() => void handleRetryClick()}
            className="text-sky-600 hover:underline"
          >
            {tr.retryMsg}
          </button>
        </div>
      )}

      {/* Inline Isolated Git Worktree Task Card */}
      {msg.spawnedTaskId && (
        <div className="mt-1 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-emerald-200/90 bg-emerald-50/45 px-3.5 py-2.5 text-xs">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white text-emerald-600 ring-1 ring-emerald-200">
              <GitBranch className="h-3.5 w-3.5" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="truncate font-semibold text-slate-900">
                  {linkedSpawnedTask?.title || (isZh ? '独立 Worktree 任务' : 'Isolated Worktree Task')}
                </span>
                {linkedSpawnedTask && (
                  <span
                    className={`shrink-0 rounded-full px-1.5 py-0 text-[9.5px] font-semibold ${
                      linkedSpawnedTask.status === 'running'
                        ? 'bg-sky-100 text-sky-700'
                        : linkedSpawnedTask.status === 'failed'
                          ? 'bg-rose-100 text-rose-700'
                          : 'bg-emerald-100 text-emerald-700'
                    }`}
                  >
                    {linkedSpawnedTask.status}
                  </span>
                )}
              </div>
              {linkedSpawnedTask?.branchName && (
                <div className="truncate font-mono text-[10.5px] text-slate-500">
                  {linkedSpawnedTask.branchName}
                </div>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => onOpenTask(msg.spawnedTaskId!)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <span>{isZh ? '查看任务 / Diff' : 'Open & Diff'}</span>
              <ArrowUpRight className="h-3 w-3" />
            </button>
            {onMergeWorktreeTask &&
              linkedSpawnedTask &&
              linkedSpawnedTask.useWorktree &&
              (linkedSpawnedTask.status === 'review' || linkedSpawnedTask.status === 'done') && (
                <button
                  type="button"
                  disabled={mergingTask || mergedTaskDone}
                  onClick={async () => {
                    setMergingTask(true);
                    try {
                      await onMergeWorktreeTask(linkedSpawnedTask.id);
                      setMergedTaskDone(true);
                    } finally {
                      setMergingTask(false);
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                >
                  {mergingTask ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <GitMerge className="h-3 w-3" />
                  )}
                  <span>
                    {mergedTaskDone
                      ? isZh
                        ? '已合并'
                        : 'Merged'
                      : isZh
                        ? '合并回主分支'
                        : 'Merge to Main'}
                  </span>
                </button>
              )}
          </div>
        </div>
      )}

      {/* Porcelain 3D Animated Emoji Reactions Bar */}
      {msgReactions.length > 0 && (
        <GroupReactionPills
          reactions={msgReactions}
          onToggle={(emoji) => onToggleReaction?.(msg.id, emoji)}
          className="mt-0.5"
        />
      )}

      {/* Action Cards */}
      {msg.actions.length > 0 && (
        <div className="mt-1 space-y-1.5">
          {msg.actions.map((act) => (
            <div
              key={act.id}
              className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2"
            >
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-slate-800">{act.label}</div>
                {(act.resultText || act.description) && (
                  <div
                    className={`truncate text-[11px] ${
                      act.resultText ? 'text-emerald-700' : 'text-slate-500'
                    }`}
                  >
                    {act.resultText || act.description}
                  </div>
                )}
              </div>
              {act.status === 'executed' ? (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100/90 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-700">
                  <CheckCircle2 className="h-3 w-3" />
                  {t.botDock.executedBadge}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (act.kind === 'open_task' && typeof act.payload.taskId === 'string') {
                      onOpenTask(act.payload.taskId);
                      return;
                    }
                    void onExecuteAction({
                      messageId: msg.id,
                      actionId: act.id,
                      kind: act.kind,
                      payload: act.payload
                    });
                  }}
                  className="shrink-0 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-slate-800"
                >
                  {isZh ? '执行' : 'Run'}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
