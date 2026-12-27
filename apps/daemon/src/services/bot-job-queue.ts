import crypto from 'node:crypto';
import {
  BotCheckpointStore,
  BotRunJournal,
  isBotJobTerminal,
  type PhasorStore
} from '@phasor/core';
import type {
  BotCheckpoint,
  BotJob,
  BotJobPolicy,
  BotRun,
  BotTrigger,
  BotWorkMode,
  CreateBotJobInput,
  WsEvent
} from '@phasor/protocol';
import { classifyBotError } from './bot-error-classifier.js';
import type { BotInboxService } from './bot-inbox-service.js';

export interface BotJobExecutionContext {
  job: BotJob;
  run: BotRun;
  signal: AbortSignal;
  saveCheckpoint: (
    state: Record<string, unknown>,
    options?: { cursor?: string | null; summary?: string }
  ) => BotCheckpoint;
}

export interface BotJobExecutionResult {
  summary: string;
  status?: 'succeeded' | 'waiting_user' | 'waiting_external';
  linkedTaskId?: string | null;
  linkedApprovalId?: string | null;
  data?: unknown;
}

export type BotJobExecutor = (ctx: BotJobExecutionContext) => Promise<BotJobExecutionResult>;

export interface TriggerGuardResult {
  allowed: boolean;
  reason?: string;
  trigger?: BotTrigger;
}

export interface BotRecoverySummary {
  recoveredRuns: number;
  recoverableJobs: number;
  requeuedJobs: number;
}

interface QueuedEntry {
  jobId: string;
  executor: BotJobExecutor;
  resolve: (value: { job: BotJob; run: BotRun; data?: unknown }) => void;
  reject: (err: unknown) => void;
}

const DEFAULT_POLICY: BotJobPolicy = {
  workMode: 'execute',
  maxRetries: 2,
  maxTokenBudget: null,
  requireApprovalForWrites: true
};

/**
 * Per-bot persistent job queue with idempotency deduplication, append-only BotRun journaling,
 * checkpointing, startup crash recovery, and trigger cooldown/circuit-breaker enforcement.
 */
export class BotJobQueue {
  readonly runs: BotRunJournal;
  readonly checkpoints: BotCheckpointStore;

  private readonly botQueues = new Map<string, QueuedEntry[]>();
  private readonly runningBots = new Set<string>();
  private readonly activeControllers = new Map<string, AbortController>();
  private readonly executorsByJobId = new Map<string, BotJobExecutor>();
  private defaultExecutor: BotJobExecutor | null = null;
  private disposing = false;

  constructor(
    private readonly store: PhasorStore,
    dataDir: string,
    private readonly inbox: BotInboxService,
    private readonly broadcast: (evt: WsEvent) => void
  ) {
    this.runs = new BotRunJournal(dataDir);
    this.checkpoints = new BotCheckpointStore(dataDir);
    this.inbox.bindJobHandlers({
      retryJob: async (jobId) => {
        await this.retryJob(jobId);
      },
      cancelJob: (jobId) => this.cancelJob(jobId)
    });
  }

  setDefaultExecutor(executor: BotJobExecutor): void {
    this.defaultExecutor = executor;
  }

  /**
   * Scans persisted state on daemon startup:
   * - Any previously running BotRun has no live process after restart -> mark recoverable_failed.
   * - Its owning BotJob -> mark recoverable_failed and emit a BotInboxItem (Retry / Cancel).
   * - Any queued BotJob -> re-enqueue if a default executor is registered.
   */
  recoverOnStartup(): BotRecoverySummary {
    const now = new Date().toISOString();
    let recoveredRuns = 0;
    let recoverableJobs = 0;
    let requeuedJobs = 0;

    const incompleteRuns = this.runs.findIncompleteRuns();
    const affectedJobIds = new Set<string>();

    for (const run of incompleteRuns) {
      if (run.status === 'running') {
        const updatedRun: BotRun = {
          ...run,
          status: 'recoverable_failed',
          finishedAt: now,
          errorCategory: 'process_lost',
          error: 'Daemon restarted while run was active',
          summary: run.summary || 'Daemon 重启导致执行中断，可重试或取消'
        };
        this.runs.record(updatedRun);
        this.broadcast({ event: 'bot.run.updated', payload: updatedRun });
        recoveredRuns += 1;
        affectedJobIds.add(run.jobId);
      }
    }

    for (const job of this.store.listBotJobs()) {
      if (job.status === 'running' || affectedJobIds.has(job.id)) {
        if (isBotJobTerminal(job.status)) continue;
        const updatedJob: BotJob = {
          ...job,
          status: 'recoverable_failed',
          lastErrorCategory: 'process_lost',
          lastError: 'Daemon restarted while job was running',
          updatedAt: now
        };
        this.store.upsertBotJob(updatedJob);
        this.broadcast({ event: 'bot.job.updated', payload: updatedJob });
        recoverableJobs += 1;

        this.inbox.create({
          botId: updatedJob.botId,
          kind: 'retry',
          title: `任务中断待恢复：${updatedJob.title}`,
          detail: 'Daemon 重启时该任务正在执行，请选择重试继续或取消。',
          relatedJobId: updatedJob.id,
          relatedRunId: updatedJob.lastRunId,
          relatedTaskId: updatedJob.linkedTaskId,
          options: [
            {
              id: 'retry',
              label: '重试执行',
              description: '基于最新检查点重新运行该任务',
              recommended: true,
              action: 'retry'
            },
            {
              id: 'cancel',
              label: '取消任务',
              description: '标记为已取消不再执行',
              recommended: false,
              action: 'cancel'
            }
          ]
        });
      } else if (job.status === 'queued' && this.defaultExecutor) {
        requeuedJobs += 1;
        void this.dispatchExistingJob(job, this.defaultExecutor).catch(() => {});
      }
    }

    return { recoveredRuns, recoverableJobs, requeuedJobs };
  }

  listJobs(botId?: string): BotJob[] {
    return this.store.listBotJobs(botId);
  }

  getJob(jobId: string): BotJob | undefined {
    return this.store.getBotJob(jobId);
  }

  listRuns(options?: { botId?: string; jobId?: string; limit?: number }): BotRun[] {
    return this.runs.list(options);
  }

  getLatestCheckpoint(botId: string, jobId: string): BotCheckpoint | null {
    return this.checkpoints.getLatest(botId, jobId);
  }

  listTriggers(botId?: string): BotTrigger[] {
    return this.store.listBotTriggers(botId);
  }

  upsertTrigger(trigger: BotTrigger): BotTrigger {
    const saved = this.store.upsertBotTrigger(trigger);
    this.broadcast({ event: 'bot.trigger.updated', payload: saved });
    return saved;
  }

  evaluateTriggerGuard(triggerId: string, nowMs = Date.now()): TriggerGuardResult {
    const trigger = this.store.getBotTrigger(triggerId);
    if (!trigger) return { allowed: true };
    if (!trigger.enabled) {
      return {
        allowed: false,
        reason: trigger.pausedReason || '触发器已暂停',
        trigger
      };
    }

    const today = new Date(nowMs).toISOString().slice(0, 10);
    const runsToday = trigger.runsTodayDate === today ? trigger.runsToday : 0;
    if (runsToday >= trigger.maxRunsPerDay) {
      return {
        allowed: false,
        reason: `已达今日运行上限 (${trigger.maxRunsPerDay})`,
        trigger
      };
    }

    if (trigger.lastTriggeredAt && trigger.cooldownSec > 0) {
      const elapsedSec = (nowMs - Date.parse(trigger.lastTriggeredAt)) / 1000;
      if (Number.isFinite(elapsedSec) && elapsedSec < trigger.cooldownSec) {
        return {
          allowed: false,
          reason: `触发器冷却中 (${Math.ceil(trigger.cooldownSec - elapsedSec)}s)`,
          trigger
        };
      }
    }

    return { allowed: true, trigger };
  }

  recordTriggerOutcome(
    triggerId: string,
    ok: boolean,
    errorMessage?: string,
    nowMs = Date.now()
  ): BotTrigger | undefined {
    const trigger = this.store.getBotTrigger(triggerId);
    if (!trigger) return undefined;

    const nowIso = new Date(nowMs).toISOString();
    const today = nowIso.slice(0, 10);
    const runsToday = (trigger.runsTodayDate === today ? trigger.runsToday : 0) + 1;
    const consecutiveFailures = ok ? 0 : trigger.consecutiveFailures + 1;
    const tripped = !ok && consecutiveFailures >= trigger.maxConsecutiveFailures;

    const updated: BotTrigger = {
      ...trigger,
      runsToday,
      runsTodayDate: today,
      consecutiveFailures,
      enabled: tripped ? false : trigger.enabled,
      pausedReason: tripped
        ? `连续失败 ${consecutiveFailures} 次已自动熔断：${errorMessage || '未知错误'}`
        : ok
          ? null
          : trigger.pausedReason,
      lastTriggeredAt: nowIso,
      updatedAt: nowIso
    };
    this.store.upsertBotTrigger(updated);
    this.broadcast({ event: 'bot.trigger.updated', payload: updated });

    if (tripped) {
      this.inbox.create({
        botId: updated.botId,
        kind: 'decision',
        title: `自动化已自动熔断：${updated.name}`,
        detail: updated.pausedReason ?? '连续失败次数达到上限，已自动暂停。',
        options: [
          {
            id: 'keep_paused',
            label: '保持暂停',
            description: '待排查后再手动开启',
            recommended: true,
            action: 'keep_paused'
          }
        ]
      });
    }

    return updated;
  }

  /**
   * Creates or deduplicates a BotJob by idempotencyKey and persists it immediately.
   * When an executor is provided (or a defaultExecutor is registered), enqueues execution on the bot's serial queue.
   */
  enqueue(
    input: CreateBotJobInput & { botId: string },
    executor?: BotJobExecutor
  ): {
    job: BotJob;
    deduplicated: boolean;
    completion?: Promise<{ job: BotJob; run: BotRun; data?: unknown }>;
  } {
    const existing = this.store.findIdempotentBotJob(input.botId, input.idempotencyKey);
    if (existing) {
      return { job: existing, deduplicated: true };
    }

    const now = new Date().toISOString();
    const job: BotJob = {
      id: `job-${crypto.randomUUID().slice(0, 10)}`,
      botId: input.botId,
      title: input.title,
      description: input.description ?? '',
      source: input.source ?? 'manual',
      sourceRef: input.sourceRef ?? null,
      idempotencyKey: input.idempotencyKey ?? null,
      status: 'queued',
      priority: input.priority ?? 'normal',
      policy: {
        ...DEFAULT_POLICY,
        ...(input.policy ?? {})
      },
      triggerId: input.triggerId ?? null,
      linkedTaskId: input.linkedTaskId ?? null,
      linkedApprovalId: input.linkedApprovalId ?? null,
      lastRunId: null,
      lastErrorCategory: null,
      lastError: null,
      retryCount: 0,
      payload: input.payload ?? {},
      createdAt: now,
      updatedAt: now
    };
    this.store.upsertBotJob(job);
    this.broadcast({ event: 'bot.job.updated', payload: job });

    const fn = executor ?? this.defaultExecutor;
    if (!fn) {
      return { job, deduplicated: false };
    }

    const completion = this.dispatchExistingJob(job, fn);
    return { job, deduplicated: false, completion };
  }

  async runImmediate(
    input: CreateBotJobInput & { botId: string },
    executor: BotJobExecutor
  ): Promise<{ job: BotJob; run: BotRun | null; deduplicated: boolean; data?: unknown }> {
    const { job, deduplicated, completion } = this.enqueue(input, executor);
    if (deduplicated || !completion) {
      const lastRun = job.lastRunId ? (this.runs.get(job.lastRunId, job.botId) ?? null) : null;
      return { job, run: lastRun, deduplicated };
    }
    const result = await completion;
    return { ...result, deduplicated: false };
  }

  async retryJob(jobId: string, executor?: BotJobExecutor): Promise<BotJob | undefined> {
    const job = this.store.getBotJob(jobId);
    if (!job) return undefined;
    const now = new Date().toISOString();
    const updated: BotJob = {
      ...job,
      status: 'queued',
      retryCount: job.retryCount + 1,
      lastError: null,
      lastErrorCategory: null,
      updatedAt: now
    };
    this.store.upsertBotJob(updated);
    this.broadcast({ event: 'bot.job.updated', payload: updated });

    const fn = executor ?? this.executorsByJobId.get(jobId) ?? this.defaultExecutor;
    if (fn) {
      void this.dispatchExistingJob(updated, fn).catch(() => {});
    }
    return updated;
  }

  cancelJob(jobId: string): boolean {
    const job = this.store.getBotJob(jobId);
    if (!job) return false;
    if (isBotJobTerminal(job.status)) return false;

    // Remove if still pending in queue
    const queue = this.botQueues.get(job.botId);
    if (queue) {
      const idx = queue.findIndex((entry) => entry.jobId === jobId);
      if (idx >= 0) {
        const [removed] = queue.splice(idx, 1);
        this.executorsByJobId.delete(jobId);
        removed.reject(new Error('Job cancelled'));
      }
    }

    // Abort if currently executing
    const controller = this.activeControllers.get(jobId);
    if (controller) {
      controller.abort();
      this.activeControllers.delete(jobId);
    }

    const now = new Date().toISOString();
    const updatedJob: BotJob = {
      ...job,
      status: 'cancelled',
      updatedAt: now
    };
    this.store.upsertBotJob(updatedJob);
    this.broadcast({ event: 'bot.job.updated', payload: updatedJob });

    if (job.lastRunId) {
      const activeRun = this.runs.get(job.lastRunId, job.botId);
      if (activeRun && (activeRun.status === 'running' || activeRun.status === 'queued')) {
        const cancelledRun: BotRun = {
          ...activeRun,
          status: 'cancelled',
          finishedAt: now,
          summary: activeRun.summary || '任务已取消'
        };
        this.runs.record(cancelledRun);
        this.broadcast({ event: 'bot.run.updated', payload: cancelledRun });
      }
    }

    return true;
  }

  dispose(): void {
    this.disposing = true;
    for (const controller of this.activeControllers.values()) {
      controller.abort();
    }
    this.activeControllers.clear();
    const shutdownErr = new Error('BotJobQueue disposed during daemon shutdown');
    for (const queue of this.botQueues.values()) {
      for (const entry of queue) {
        entry.reject(shutdownErr);
      }
    }
    this.botQueues.clear();
    this.runningBots.clear();
    this.executorsByJobId.clear();
  }

  private dispatchExistingJob(
    job: BotJob,
    executor: BotJobExecutor
  ): Promise<{ job: BotJob; run: BotRun; data?: unknown }> {
    this.executorsByJobId.set(job.id, executor);
    return new Promise((resolve, reject) => {
      const queue = this.botQueues.get(job.botId) ?? [];
      queue.push({ jobId: job.id, executor, resolve, reject });
      this.botQueues.set(job.botId, queue);
      void this.pumpBotQueue(job.botId);
    });
  }

  private async pumpBotQueue(botId: string): Promise<void> {
    if (this.runningBots.has(botId)) return;
    const queue = this.botQueues.get(botId);
    if (!queue || queue.length === 0) return;

    this.runningBots.add(botId);
    try {
      while (queue.length > 0 && !this.disposing) {
        const entry = queue.shift()!;
        const freshJob = this.store.getBotJob(entry.jobId);
        if (!freshJob || freshJob.status === 'cancelled' || freshJob.status === 'paused') {
          entry.reject(new Error(`Job ${entry.jobId} is no longer runnable`));
          continue;
        }
        try {
          const result = await this.executeSingleJob(freshJob, entry.executor);
          entry.resolve(result);
        } catch (err) {
          entry.reject(err);
        }
      }
    } finally {
      this.runningBots.delete(botId);
    }
  }

  private async executeSingleJob(
    job: BotJob,
    executor: BotJobExecutor
  ): Promise<{ job: BotJob; run: BotRun; data?: unknown }> {
    const startedAt = new Date().toISOString();
    const attempt = job.retryCount + 1;
    const workMode: BotWorkMode = job.policy?.workMode ?? 'execute';

    const run: BotRun = {
      id: `run-${crypto.randomUUID().slice(0, 10)}`,
      jobId: job.id,
      botId: job.botId,
      triggerId: job.triggerId ?? null,
      workMode,
      status: 'running',
      attempt,
      startedAt,
      finishedAt: null,
      errorCategory: null,
      error: null,
      summary: '',
      createdAt: startedAt
    };
    this.runs.record(run);
    this.broadcast({ event: 'bot.run.updated', payload: run });

    const runningJob: BotJob = {
      ...job,
      status: 'running',
      lastRunId: run.id,
      updatedAt: startedAt
    };
    this.store.upsertBotJob(runningJob);
    this.broadcast({ event: 'bot.job.updated', payload: runningJob });

    const controller = new AbortController();
    this.activeControllers.set(job.id, controller);

    const saveCheckpoint = (
      state: Record<string, unknown>,
      options?: { cursor?: string | null; summary?: string }
    ): BotCheckpoint => {
      return this.checkpoints.save({
        botId: job.botId,
        jobId: job.id,
        runId: run.id,
        state,
        cursor: options?.cursor ?? null,
        summary: options?.summary ?? '',
        updatedAt: new Date().toISOString()
      });
    };

    try {
      saveCheckpoint({ phase: 'started', attempt }, { cursor: 'start', summary: 'Run started' });
      const outcome = await executor({
        job: runningJob,
        run,
        signal: controller.signal,
        saveCheckpoint
      });

      const finishedAt = new Date().toISOString();
      if (controller.signal.aborted) {
        if (this.disposing) {
          // Leave running status intact on graceful daemon shutdown so recoverOnStartup() can recover it
          return { job: runningJob, run, data: outcome.data };
        }
        const cancelledRun: BotRun = {
          ...run,
          status: 'cancelled',
          finishedAt,
          summary: outcome.summary || '任务已取消'
        };
        this.runs.record(cancelledRun);
        this.broadcast({ event: 'bot.run.updated', payload: cancelledRun });

        const cancelledJob: BotJob = {
          ...runningJob,
          status: 'cancelled',
          updatedAt: finishedAt
        };
        this.store.upsertBotJob(cancelledJob);
        this.broadcast({ event: 'bot.job.updated', payload: cancelledJob });
        return { job: cancelledJob, run: cancelledRun, data: outcome.data };
      }

      const finalRun: BotRun = {
        ...run,
        status: 'succeeded',
        finishedAt,
        summary: outcome.summary
      };
      this.runs.record(finalRun);
      this.broadcast({ event: 'bot.run.updated', payload: finalRun });

      const finalJob: BotJob = {
        ...runningJob,
        status: outcome.status ?? 'succeeded',
        linkedTaskId: outcome.linkedTaskId ?? runningJob.linkedTaskId,
        linkedApprovalId: outcome.linkedApprovalId ?? runningJob.linkedApprovalId,
        lastError: null,
        lastErrorCategory: null,
        updatedAt: finishedAt
      };
      this.store.upsertBotJob(finalJob);
      this.broadcast({ event: 'bot.job.updated', payload: finalJob });
      saveCheckpoint(
        { phase: 'finished', status: finalJob.status },
        { cursor: 'done', summary: outcome.summary }
      );

      if (finalJob.triggerId) {
        this.recordTriggerOutcome(finalJob.triggerId, true);
      }

      return { job: finalJob, run: finalRun, data: outcome.data };
    } catch (err) {
      if (this.disposing) {
        // Leave BotRun / BotJob non-terminal so recoverOnStartup() can recover them cleanly on next boot
        throw err;
      }
      const finishedAt = new Date().toISOString();
      const wasAborted = controller.signal.aborted;
      const classified = classifyBotError(err);

      const failedRun: BotRun = {
        ...run,
        status: wasAborted ? 'cancelled' : 'failed',
        finishedAt,
        errorCategory: wasAborted ? null : classified.category,
        error: wasAborted ? null : classified.message,
        summary: wasAborted ? '任务已取消' : classified.userMessage
      };
      this.runs.record(failedRun);
      this.broadcast({ event: 'bot.run.updated', payload: failedRun });

      const failedJob: BotJob = {
        ...runningJob,
        status: wasAborted ? 'cancelled' : 'failed',
        lastErrorCategory: wasAborted ? null : classified.category,
        lastError: wasAborted ? null : classified.userMessage,
        updatedAt: finishedAt
      };
      this.store.upsertBotJob(failedJob);
      this.broadcast({ event: 'bot.job.updated', payload: failedJob });
      saveCheckpoint(
        { phase: 'failed', errorCategory: failedJob.lastErrorCategory },
        { cursor: 'error', summary: failedRun.summary }
      );

      if (!wasAborted && failedJob.triggerId) {
        this.recordTriggerOutcome(failedJob.triggerId, false, classified.userMessage);
      }

      if (!wasAborted && classified.needsUserAction) {
        this.inbox.create({
          botId: failedJob.botId,
          kind: classified.category === 'auth_expired' ? 'auth' : 'retry',
          title: `任务执行失败：${failedJob.title}`,
          detail: classified.userMessage,
          relatedJobId: failedJob.id,
          relatedRunId: failedRun.id,
          relatedTaskId: failedJob.linkedTaskId,
          options: [
            {
              id: 'retry',
              label: '重试',
              description: '重新运行该任务',
              recommended: classified.retryable,
              action: 'retry'
            },
            {
              id: 'cancel',
              label: '取消',
              description: '关闭该任务',
              recommended: !classified.retryable,
              action: 'cancel'
            }
          ]
        });
      }

      throw err;
    } finally {
      this.activeControllers.delete(job.id);
      this.executorsByJobId.delete(job.id);
    }
  }
}
