import type { BotJob, BotJobStatus, BotWorkItem } from '@phasor/protocol';

const ACTIVE_JOB_STATUSES = new Set<BotJobStatus>([
  'queued',
  'running',
  'waiting_user',
  'waiting_external',
  'paused'
]);

const TERMINAL_JOB_STATUSES = new Set<BotJobStatus>([
  'succeeded',
  'failed',
  'cancelled'
]);

export function isBotJobActive(status: BotJobStatus): boolean {
  return ACTIVE_JOB_STATUSES.has(status);
}

export function isBotJobTerminal(status: BotJobStatus): boolean {
  return TERMINAL_JOB_STATUSES.has(status);
}

export function mapWorkItemStatusToJobStatus(status: BotWorkItem['status']): BotJobStatus {
  switch (status) {
    case 'working':
      return 'running';
    case 'needs_user':
      return 'waiting_user';
    case 'done':
      return 'succeeded';
    case 'failed':
      return 'failed';
  }
}

export function migrateWorkItemToBotJob(item: BotWorkItem): BotJob {
  const botId = item.botId ?? (item.scopeKind === 'bot' ? item.scopeId : 'default-bot');
  return {
    id: item.id,
    botId,
    title: item.title || 'Bot Job',
    description: item.detail || '',
    source: 'manual',
    sourceRef: item.scopeKind === 'group' ? `group:${item.scopeId}` : null,
    idempotencyKey: null,
    status: mapWorkItemStatusToJobStatus(item.status),
    priority: 'normal',
    policy: {
      workMode: 'execute',
      maxRetries: 2,
      maxTokenBudget: null,
      requireApprovalForWrites: true
    },
    triggerId: null,
    linkedTaskId: item.linkedTaskId ?? null,
    linkedApprovalId: item.linkedApprovalId ?? null,
    lastRunId: null,
    lastErrorCategory: null,
    lastError: null,
    retryCount: 0,
    payload: {
      migratedFromWorkItem: true,
      scopeKind: item.scopeKind,
      scopeId: item.scopeId
    },
    createdAt: item.createdAt,
    updatedAt: item.updatedAt
  };
}

/**
 * Finds an existing job matching the same botId and idempotencyKey when that job
 * is still active or has already succeeded (preventing duplicate execution for the same event).
 */
export function findIdempotentBotJob(
  jobs: BotJob[],
  botId: string,
  idempotencyKey: string | null | undefined
): BotJob | undefined {
  const key = idempotencyKey?.trim();
  if (!key) return undefined;
  return jobs.find(
    (job) =>
      job.botId === botId &&
      job.idempotencyKey === key &&
      (isBotJobActive(job.status) || job.status === 'succeeded')
  );
}
