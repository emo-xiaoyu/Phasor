import { CreateTaskInputSchema, type HeartbeatJob } from '@phasor/protocol';
import type { PhasorRuntime } from '../runtime.js';

interface FieldRange {
  min: number;
  max: number;
  isDow?: boolean;
}

const CRON_RANGES: FieldRange[] = [
  { min: 0, max: 59 }, // minute
  { min: 0, max: 23 }, // hour
  { min: 1, max: 31 }, // day of month
  { min: 1, max: 12 }, // month
  { min: 0, max: 7, isDow: true } // day of week (0 or 7 = Sunday)
];

function parseCronField(field: string, range: FieldRange): Set<number> | null {
  const values = new Set<number>();
  const parts = field.trim().split(',');
  for (const rawPart of parts) {
    const part = rawPart.trim();
    if (!part) return null;

    const [base, stepStr, extra] = part.split('/');
    if (extra !== undefined) return null;
    const step = stepStr !== undefined ? Number(stepStr) : 1;
    if (!Number.isInteger(step) || step <= 0) return null;

    let start = range.min;
    let end = range.max;

    if (base === '*') {
      start = range.min;
      end = range.isDow ? 6 : range.max;
    } else if (base.includes('-')) {
      const [aStr, bStr, extraDash] = base.split('-');
      if (extraDash !== undefined) return null;
      const a = Number(aStr);
      const b = Number(bStr);
      if (!Number.isInteger(a) || !Number.isInteger(b)) return null;
      if (a < range.min || b > range.max || a > b) return null;
      start = a;
      end = b;
    } else {
      const n = Number(base);
      if (!Number.isInteger(n) || n < range.min || n > range.max) return null;
      start = n;
      end = stepStr !== undefined ? (range.isDow ? 6 : range.max) : n;
    }

    for (let v = start; v <= end; v += step) {
      values.add(range.isDow && v === 7 ? 0 : v);
    }
  }
  return values.size > 0 ? values : null;
}

export function validateCronExpression(expr: string): { ok: boolean; error?: string } {
  const fields = expr.trim().split(/\s+/);
  if (fields.length !== 5) {
    return {
      ok: false,
      error: 'Cron expression must have exactly 5 fields (min hour dom mon dow)'
    };
  }
  for (let i = 0; i < 5; i += 1) {
    if (!parseCronField(fields[i], CRON_RANGES[i])) {
      return { ok: false, error: `Invalid cron field #${i + 1}: "${fields[i]}"` };
    }
  }
  return { ok: true };
}

export function matchesCron(expr: string, date: Date): boolean {
  const fields = expr.trim().split(/\s+/);
  if (fields.length !== 5) return false;
  const minuteSet = parseCronField(fields[0], CRON_RANGES[0]);
  const hourSet = parseCronField(fields[1], CRON_RANGES[1]);
  const domSet = parseCronField(fields[2], CRON_RANGES[2]);
  const monSet = parseCronField(fields[3], CRON_RANGES[3]);
  const dowSet = parseCronField(fields[4], CRON_RANGES[4]);
  if (!minuteSet || !hourSet || !domSet || !monSet || !dowSet) return false;

  return (
    minuteSet.has(date.getMinutes()) &&
    hourSet.has(date.getHours()) &&
    domSet.has(date.getDate()) &&
    monSet.has(date.getMonth() + 1) &&
    dowSet.has(date.getDay())
  );
}

function minuteKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}T${date.getHours()}:${date.getMinutes()}`;
}

export class HeartbeatScheduler {
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly firedMinuteByJob = new Map<string, string>();

  constructor(private readonly runtime: PhasorRuntime) {}

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.tick(new Date());
    }, 30_000);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  listJobs(): HeartbeatJob[] {
    return this.runtime.getSanitizedSettings().board.heartbeatJobs ?? [];
  }

  upsertJob(input: Omit<HeartbeatJob, 'id'> & { id?: string }): HeartbeatJob {
    const check = validateCronExpression(input.cron);
    if (!check.ok) {
      throw new Error(check.error ?? 'Invalid cron expression');
    }
    const settings = this.runtime.getSanitizedSettings();
    const existing = settings.board.heartbeatJobs ?? [];
    const job: HeartbeatJob = {
      ...input,
      id: input.id?.trim() || `hb-${Date.now()}`
    };
    const idx = existing.findIndex((j) => j.id === job.id);
    const nextJobs = idx >= 0 ? existing.map((j, i) => (i === idx ? job : j)) : [...existing, job];
    this.runtime.updateSettings({
      board: { ...settings.board, heartbeatJobs: nextJobs }
    });
    return job;
  }

  deleteJob(id: string): boolean {
    const settings = this.runtime.getSanitizedSettings();
    const existing = settings.board.heartbeatJobs ?? [];
    const nextJobs = existing.filter((j) => j.id !== id);
    if (nextJobs.length === existing.length) return false;
    this.runtime.updateSettings({
      board: { ...settings.board, heartbeatJobs: nextJobs }
    });
    this.firedMinuteByJob.delete(id);
    return true;
  }

  async tick(now: Date): Promise<string[]> {
    const key = minuteKey(now);
    const triggered: string[] = [];
    for (const job of this.listJobs()) {
      if (!job.enabled) continue;
      if (this.firedMinuteByJob.get(job.id) === key) continue;
      if (matchesCron(job.cron, now)) {
        this.firedMinuteByJob.set(job.id, key);
        try {
          await this.triggerJob(job.id);
          triggered.push(job.id);
        } catch (err) {
          this.runtime.log(
            'warn',
            'heartbeat',
            `Heartbeat job "${job.name}" failed: ${err instanceof Error ? err.message : String(err)}`
          );
        }
      }
    }
    return triggered;
  }

  async triggerJob(jobId: string): Promise<{ job: HeartbeatJob; taskId: string; runId: string }> {
    const job = this.listJobs().find((j) => j.id === jobId);
    if (!job) {
      throw new Error(`Heartbeat job not found: ${jobId}`);
    }

    let task = job.taskId ? this.runtime.getTask(job.taskId) : undefined;
    if (!task) {
      task = this.runtime.createTask(
        CreateTaskInputSchema.parse({
          title: `[Heartbeat] ${job.name}`,
          description: job.prompt,
          repoPath: job.repoPath,
          activeAgentId: job.agentId,
          useWorktree: false
        })
      );
    }

    const run = this.runtime.startRun(task.id, {
      agentId: job.agentId,
      prompt: job.prompt
    });

    const updatedJob = this.upsertJob({
      ...job,
      taskId: task.id,
      lastRunAt: new Date().toISOString(),
      lastStatus: 'running',
      lastSummary: `Started run ${run.id} on ${job.agentId}`
    });

    this.runtime.log(
      'info',
      'heartbeat',
      `Triggered heartbeat "${job.name}" -> task=${task.id}, run=${run.id}`
    );

    return { job: updatedJob, taskId: task.id, runId: run.id };
  }
}
