import type {
  BotInboxItem,
  BotJob,
  BotProfile,
  BotRun,
  BotTrigger,
  BotWorkMode
} from '@phasor/protocol';
import {
  AlertTriangle,
  Brain,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  FileText,
  History,
  Inbox,
  Loader2,
  Play,
  RefreshCw,
  ShieldAlert,
  Square,
  X
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useI18n } from '../i18n';

interface BotHomePanelProps {
  bot: BotProfile;
  jobs: BotJob[];
  runs: BotRun[];
  inbox: BotInboxItem[];
  triggers: BotTrigger[];
  runningAutoId: string | null;
  onRunAutomation: (botId: string, automationId: string) => Promise<void>;
  onGenerateBriefing: () => Promise<void>;
  onResolveInbox: (id: string, decision: string) => Promise<void>;
  onDismissInbox: (id: string) => Promise<void>;
  onRetryJob: (jobId: string) => Promise<void>;
  onCancelJob: (jobId: string) => Promise<void>;
  onOpenTask: (taskId: string) => void;
}

export function BotHomePanel({
  bot,
  jobs,
  runs,
  inbox,
  triggers,
  runningAutoId,
  onRunAutomation,
  onGenerateBriefing,
  onResolveInbox,
  onDismissInbox,
  onRetryJob,
  onCancelJob,
  onOpenTask
}: BotHomePanelProps) {
  const { t, locale } = useI18n();
  const isZh = locale === 'zh';
  const h = t.botFleet.home;

  const [busyInboxId, setBusyInboxId] = useState<string | null>(null);
  const [busyJobId, setBusyJobId] = useState<string | null>(null);
  const [briefingBusy, setBriefingBusy] = useState(false);

  const pendingInbox = useMemo(
    () =>
      inbox.filter(
        (item) => item.status === 'pending' && (item.botId === bot.id || item.kind === 'approval')
      ),
    [inbox, bot.id]
  );

  const botJobs = useMemo(() => jobs.filter((job) => job.botId === bot.id), [jobs, bot.id]);

  const activeJobs = useMemo(
    () =>
      botJobs.filter(
        (j) =>
          j.status === 'running' ||
          j.status === 'queued' ||
          j.status === 'waiting_user' ||
          j.status === 'waiting_external' ||
          j.status === 'paused'
      ),
    [botJobs]
  );

  const historyJobs = useMemo(
    () =>
      botJobs
        .filter(
          (j) =>
            j.status === 'succeeded' ||
            j.status === 'failed' ||
            j.status === 'recoverable_failed' ||
            j.status === 'cancelled'
        )
        .slice(0, 12),
    [botJobs]
  );

  const latestRunByJobId = useMemo(() => {
    const map = new Map<string, BotRun>();
    for (const run of runs) {
      if (!map.has(run.jobId)) {
        map.set(run.jobId, run);
      }
    }
    return map;
  }, [runs]);

  const triggerById = useMemo(() => {
    const map = new Map<string, BotTrigger>();
    for (const trig of triggers) {
      if (trig.botId === bot.id) {
        map.set(trig.id, trig);
      }
    }
    return map;
  }, [triggers, bot.id]);

  const modeLabel = (mode: BotWorkMode) => {
    if (mode === 'look_around') return h.modeLookAround;
    if (mode === 'memory_upkeep') return h.modeMemoryUpkeep;
    return h.modeExecute;
  };

  const kindLabel = (kind: BotInboxItem['kind']) => {
    switch (kind) {
      case 'approval':
        return h.kindApproval;
      case 'hitl_question':
        return h.kindHitl;
      case 'auth':
        return h.kindAuth;
      case 'retry':
        return h.kindRetry;
      default:
        return h.kindDecision;
    }
  };

  const statusBadge = (status: BotJob['status']) => {
    switch (status) {
      case 'running':
        return { text: h.statusRunning, cls: 'bg-sky-50 text-sky-700 border-sky-200' };
      case 'queued':
        return { text: h.statusQueued, cls: 'bg-slate-100 text-slate-600 border-slate-200' };
      case 'waiting_user':
        return { text: h.statusWaitingUser, cls: 'bg-amber-50 text-amber-700 border-amber-200' };
      case 'waiting_external':
        return {
          text: h.statusWaitingExternal,
          cls: 'bg-violet-50 text-violet-700 border-violet-200'
        };
      case 'succeeded':
        return {
          text: h.statusSucceeded,
          cls: 'bg-emerald-50 text-emerald-700 border-emerald-200'
        };
      case 'recoverable_failed':
        return { text: h.statusRecoverable, cls: 'bg-amber-50 text-amber-800 border-amber-300' };
      case 'failed':
        return { text: h.statusFailed, cls: 'bg-rose-50 text-rose-700 border-rose-200' };
      case 'cancelled':
        return { text: h.statusCancelled, cls: 'bg-slate-100 text-slate-500 border-slate-200' };
      case 'paused':
        return { text: h.statusPaused, cls: 'bg-slate-100 text-slate-600 border-slate-200' };
    }
  };

  const handleResolve = async (id: string, decision: string) => {
    setBusyInboxId(id);
    try {
      await onResolveInbox(id, decision);
    } finally {
      setBusyInboxId(null);
    }
  };

  const handleDismiss = async (id: string) => {
    setBusyInboxId(id);
    try {
      await onDismissInbox(id);
    } finally {
      setBusyInboxId(null);
    }
  };

  const handleRetry = async (jobId: string) => {
    setBusyJobId(jobId);
    try {
      await onRetryJob(jobId);
    } finally {
      setBusyJobId(null);
    }
  };

  const handleCancel = async (jobId: string) => {
    setBusyJobId(jobId);
    try {
      await onCancelJob(jobId);
    } finally {
      setBusyJobId(null);
    }
  };

  const handleBrief = async () => {
    setBriefingBusy(true);
    try {
      await onGenerateBriefing();
    } finally {
      setBriefingBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* 1. Needs You */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700">
            <Inbox className="h-3.5 w-3.5 text-amber-600" />
            <span>{h.needsYou}</span>
            {pendingInbox.length > 0 && (
              <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800">
                {pendingInbox.length}
              </span>
            )}
          </div>
          <button
            type="button"
            disabled={briefingBusy}
            onClick={() => void handleBrief()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
          >
            {briefingBusy ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <FileText className="h-3 w-3 text-sky-600" />
            )}
            <span>{h.generateBrief}</span>
          </button>
        </div>

        {pendingInbox.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-white/70 px-3 py-4 text-center text-[10px] text-slate-400">
            {h.needsYouEmpty}
          </div>
        ) : (
          <div className="space-y-2">
            {pendingInbox.slice(0, 8).map((item) => {
              const isDiff =
                item.metadata?.proposalKind === 'memory_upkeep' || item.detail.startsWith('--- a/');
              const isBusy = busyInboxId === item.id;
              return (
                <div
                  key={item.id}
                  className="rounded-xl border border-amber-200/80 bg-white p-2.5 shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[9px] font-semibold text-amber-800">
                          {kindLabel(item.kind)}
                        </span>
                        <span className="truncate text-[11px] font-semibold text-slate-800">
                          {item.title}
                        </span>
                      </div>
                      {item.detail &&
                        (isDiff ? (
                          <pre className="mt-1.5 max-h-28 overflow-auto rounded-lg border border-slate-200/80 bg-slate-50 p-2 font-mono text-[10px] leading-relaxed text-slate-700 whitespace-pre-wrap">
                            {item.detail}
                          </pre>
                        ) : (
                          <p className="mt-1 text-[10px] leading-relaxed text-slate-500">
                            {item.detail}
                          </p>
                        ))}
                    </div>
                    <button
                      type="button"
                      disabled={isBusy}
                      title={h.dismiss}
                      onClick={() => void handleDismiss(item.id)}
                      className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 disabled:opacity-40"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {item.options.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleResolve(item.id, opt.action || opt.id)}
                        className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-semibold transition disabled:opacity-50 ${
                          opt.recommended
                            ? 'bg-slate-900 text-white hover:bg-slate-800'
                            : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {isBusy && <Loader2 className="h-2.5 w-2.5 animate-spin" />}
                        <span>{opt.label}</span>
                      </button>
                    ))}
                    {item.relatedTaskId && (
                      <button
                        type="button"
                        onClick={() => onOpenTask(item.relatedTaskId!)}
                        className="ml-auto inline-flex items-center gap-1 text-[10px] font-medium text-sky-600 hover:text-sky-700"
                      >
                        <ExternalLink className="h-3 w-3" />
                        <span>{h.openTask}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 2. Working */}
      <div>
        <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold text-slate-700">
          <Loader2
            className={`h-3.5 w-3.5 text-sky-600 ${activeJobs.some((j) => j.status === 'running') ? 'animate-spin' : ''}`}
          />
          <span>{h.working}</span>
          {activeJobs.length > 0 && (
            <span className="rounded-full bg-sky-100 px-1.5 py-0.5 text-[9px] font-bold text-sky-800">
              {activeJobs.length}
            </span>
          )}
        </div>

        {activeJobs.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-white/70 px-3 py-3 text-center text-[10px] text-slate-400">
            {h.workingEmpty}
          </div>
        ) : (
          <div className="space-y-1.5">
            {activeJobs.slice(0, 6).map((job) => {
              const badge = statusBadge(job.status);
              return (
                <div key={job.id} className="rounded-xl border border-slate-200/80 bg-white p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[11px] font-semibold text-slate-800">
                      {job.title}
                    </span>
                    <span
                      className={`shrink-0 rounded border px-1.5 py-0.5 text-[9px] font-semibold ${badge.cls}`}
                    >
                      {badge.text}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-slate-400">
                    <span>{modeLabel(job.policy?.workMode ?? 'execute')}</span>
                    <div className="flex items-center gap-2">
                      {job.linkedTaskId && (
                        <button
                          type="button"
                          onClick={() => onOpenTask(job.linkedTaskId!)}
                          className="inline-flex items-center gap-0.5 text-sky-600 hover:text-sky-700"
                        >
                          <ExternalLink className="h-3 w-3" />
                          <span>{h.openTask}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busyJobId === job.id}
                        onClick={() => void handleCancel(job.id)}
                        className="inline-flex items-center gap-0.5 text-rose-600 hover:text-rose-700 disabled:opacity-50"
                      >
                        <Square className="h-2.5 w-2.5" />
                        <span>{h.cancel}</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 3. Automations */}
      <div>
        <div className="mb-2 text-[11px] font-bold text-slate-700">{h.automations}</div>
        <div className="space-y-1.5">
          {bot.automations.map((rule) => {
            const trigger = triggerById.get(rule.id);
            const tripped = Boolean(trigger && !trigger.enabled && trigger.pausedReason);
            return (
              <div
                key={rule.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white px-3 py-2"
              >
                <div className="flex min-w-0 items-center gap-2">
                  {rule.kind === 'patrol' ? (
                    <Eye className="h-3.5 w-3.5 shrink-0 text-sky-600" />
                  ) : rule.kind === 'memory_tidy' ? (
                    <Brain className="h-3.5 w-3.5 shrink-0 text-violet-600" />
                  ) : (
                    <Clock className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-[11px] font-semibold text-slate-800">
                        {rule.name}
                      </span>
                      {tripped && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-rose-50 px-1 py-0.5 text-[9px] font-semibold text-rose-700">
                          <ShieldAlert className="h-2.5 w-2.5" />
                          {h.circuitBroken}
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {rule.intervalSec
                        ? rule.intervalSec >= 3600
                          ? `${Math.round(rule.intervalSec / 3600)}${isZh ? '小时' : 'h'}`
                          : `${Math.round(rule.intervalSec / 60)}${isZh ? '分钟' : 'm'}`
                        : 'Manual'}
                      {trigger
                        ? ` · ${h.runsToday} ${trigger.runsToday}/${trigger.maxRunsPerDay}`
                        : ''}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={runningAutoId === rule.id}
                  onClick={() => void onRunAutomation(bot.id, rule.id)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  {runningAutoId === rule.id ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Play className="h-3 w-3" />
                  )}
                  <span>{t.botFleet.runNow}</span>
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* 4. History */}
      <div>
        <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold text-slate-700">
          <History className="h-3.5 w-3.5 text-slate-500" />
          <span>{h.history}</span>
        </div>

        {historyJobs.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-white/70 px-3 py-3 text-center text-[10px] text-slate-400">
            {h.historyEmpty}
          </div>
        ) : (
          <div className="space-y-1.5">
            {historyJobs.map((job) => {
              const badge = statusBadge(job.status);
              const lastRun = latestRunByJobId.get(job.id);
              const canRetry = job.status === 'failed' || job.status === 'recoverable_failed';
              return (
                <div key={job.id} className="rounded-xl border border-slate-200/80 bg-white p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      {job.status === 'succeeded' ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      ) : canRetry ? (
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                      ) : (
                        <Clock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      )}
                      <span className="truncate text-[11px] font-semibold text-slate-800">
                        {job.title}
                      </span>
                    </div>
                    <span
                      className={`shrink-0 rounded border px-1.5 py-0.5 text-[9px] font-semibold ${badge.cls}`}
                    >
                      {badge.text}
                    </span>
                  </div>
                  {(job.lastError || lastRun?.summary) && (
                    <div className="mt-1 line-clamp-2 text-[10px] text-slate-500">
                      {job.lastError || lastRun?.summary}
                    </div>
                  )}
                  {(canRetry || job.linkedTaskId) && (
                    <div className="mt-1.5 flex items-center justify-end gap-2">
                      {job.linkedTaskId && (
                        <button
                          type="button"
                          onClick={() => onOpenTask(job.linkedTaskId!)}
                          className="inline-flex items-center gap-0.5 text-[10px] font-medium text-sky-600 hover:text-sky-700"
                        >
                          <ExternalLink className="h-3 w-3" />
                          <span>{h.openTask}</span>
                        </button>
                      )}
                      {canRetry && (
                        <button
                          type="button"
                          disabled={busyJobId === job.id}
                          onClick={() => void handleRetry(job.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                        >
                          <RefreshCw className="h-2.5 w-2.5" />
                          <span>{h.retry}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
