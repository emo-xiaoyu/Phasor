import crypto from 'node:crypto';
import { BotEventJournal } from '@phasor/core';
import type {
  BotInboundEvent,
  BotInboundEventSource,
  BotJob,
  WsEvent
} from '@phasor/protocol';
import type { BotInboxService } from './bot-inbox-service.js';
import type { BotJobQueue } from './bot-job-queue.js';

export function verifyHmacSha256Signature(
  rawBody: string,
  signatureHeader: string | undefined,
  secret: string
): boolean {
  const cleanSecret = secret.trim();
  const cleanSig = (signatureHeader ?? '').trim();
  if (!cleanSecret || !cleanSig) return false;

  const providedHex = cleanSig.startsWith('sha256=') ? cleanSig.slice('sha256='.length) : cleanSig;
  if (!/^[a-fA-F0-9]{64}$/.test(providedHex)) return false;

  const expectedHex = crypto
    .createHmac('sha256', cleanSecret)
    .update(rawBody, 'utf8')
    .digest('hex');

  const a = Buffer.from(providedHex.toLowerCase(), 'hex');
  const b = Buffer.from(expectedHex.toLowerCase(), 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function buildBotJobDeepLink(botId: string, jobId: string): string {
  return `phasor://bot/${encodeURIComponent(botId)}/job/${encodeURIComponent(jobId)}`;
}

export interface GitHubWebhookInput {
  eventType: string;
  deliveryId?: string | null;
  botId: string;
  payload: Record<string, unknown>;
}

export interface GenericWebhookInput {
  eventType: string;
  deliveryId?: string | null;
  botId: string;
  actor?: string;
  title?: string;
  summary?: string;
  repoPath?: string;
  requestWorkerApproval?: boolean;
  payload?: Record<string, unknown>;
}

export interface NormalizedEventDispatchResult {
  event: BotInboundEvent;
  job: BotJob | null;
  deduplicated: boolean;
  ignored: boolean;
}

export type BotEventNotifyCallback = (event: BotInboundEvent, job: BotJob | null) => Promise<void> | void;

export class BotEventBus {
  readonly journal: BotEventJournal;
  private onNotify: BotEventNotifyCallback | null = null;

  constructor(
    dataDir: string,
    private readonly jobQueue: BotJobQueue,
    private readonly inbox: BotInboxService,
    private readonly broadcast: (evt: WsEvent) => void
  ) {
    this.journal = new BotEventJournal(dataDir);
  }

  setNotifyCallback(cb: BotEventNotifyCallback): void {
    this.onNotify = cb;
  }

  listEvents(options?: {
    botId?: string;
    source?: BotInboundEventSource;
    limit?: number;
  }): BotInboundEvent[] {
    return this.journal.list(options);
  }

  getEvent(id: string): BotInboundEvent | undefined {
    return this.journal.get(id);
  }

  async ingestGitHubWebhook(input: GitHubWebhookInput): Promise<NormalizedEventDispatchResult> {
    const deliveryId = input.deliveryId?.trim() || null;
    if (deliveryId) {
      const existing = this.journal.findByDelivery('github', deliveryId);
      if (existing) {
        return {
          event: { ...existing, status: 'deduplicated' },
          job: existing.jobId ? this.jobQueue.getJob(existing.jobId) ?? null : null,
          deduplicated: true,
          ignored: false
        };
      }
    }

    const p = input.payload;
    const repoObj = (p.repository ?? {}) as Record<string, unknown>;
    const repoName = String(repoObj.full_name ?? repoObj.name ?? 'repository');
    const senderObj = (p.sender ?? {}) as Record<string, unknown>;
    const actor = String(senderObj.login ?? 'github');
    const action = String(p.action ?? '');

    let actionable = false;
    let isCiFailure = false;
    let title = `GitHub ${input.eventType}: ${repoName}`;
    let summary = '';

    if (input.eventType === 'workflow_run') {
      const wf = (p.workflow_run ?? {}) as Record<string, unknown>;
      const conclusion = String(wf.conclusion ?? '');
      const wfName = String(wf.name ?? 'CI Workflow');
      const headBranch = String(wf.head_branch ?? 'main');
      const htmlUrl = String(wf.html_url ?? '');
      if (action === 'completed' && (conclusion === 'failure' || conclusion === 'timed_out')) {
        actionable = true;
        isCiFailure = true;
        title = `GitHub CI 失败：${repoName} · ${wfName}`;
        summary = `分支 ${headBranch} 的工作流「${wfName}」执行 ${conclusion}（触发人：${actor}）${htmlUrl ? `\n链接：${htmlUrl}` : ''}`;
      }
    } else if (input.eventType === 'check_run') {
      const cr = (p.check_run ?? {}) as Record<string, unknown>;
      const conclusion = String(cr.conclusion ?? '');
      const crName = String(cr.name ?? 'Check Run');
      const htmlUrl = String(cr.html_url ?? '');
      if (action === 'completed' && conclusion === 'failure') {
        actionable = true;
        isCiFailure = true;
        title = `GitHub Check 失败：${repoName} · ${crName}`;
        summary = `检查项「${crName}」失败（触发人：${actor}）${htmlUrl ? `\n链接：${htmlUrl}` : ''}`;
      }
    } else if (input.eventType === 'pull_request') {
      const pr = (p.pull_request ?? {}) as Record<string, unknown>;
      const prNum = pr.number ?? '';
      const prTitle = String(pr.title ?? 'Pull Request');
      if (action === 'opened' || action === 'synchronize' || action === 'reopened') {
        actionable = true;
        title = `GitHub PR #${prNum}：${prTitle}`;
        summary = `${actor} ${action} 了 PR #${prNum}（${repoName}），等待只读审查。`;
      }
    } else if (input.eventType === 'issues') {
      const issue = (p.issue ?? {}) as Record<string, unknown>;
      const issueNum = issue.number ?? '';
      const issueTitle = String(issue.title ?? 'Issue');
      if (action === 'opened' || action === 'labeled') {
        actionable = true;
        title = `GitHub Issue #${issueNum}：${issueTitle}`;
        summary = `${actor} ${action} 了 Issue #${issueNum}（${repoName}）。`;
      }
    }

    if (!actionable) {
      const ignoredEvent: BotInboundEvent = {
        id: `evt-${crypto.randomUUID().slice(0, 10)}`,
        source: 'github',
        eventType: input.eventType,
        deliveryId,
        botId: input.botId,
        actor,
        title,
        summary: `已忽略非触发动作 (${input.eventType}/${action || 'none'})`,
        untrustedExternal: true,
        status: 'ignored',
        jobId: null,
        deepLink: null,
        payload: p,
        receivedAt: new Date().toISOString()
      };
      this.journal.record(ignoredEvent);
      this.broadcast({ event: 'bot.event.received', payload: ignoredEvent });
      return { event: ignoredEvent, job: null, deduplicated: false, ignored: true };
    }

    return this.dispatchNormalizedEvent({
      source: 'github',
      eventType: input.eventType,
      deliveryId,
      botId: input.botId,
      actor,
      title,
      summary,
      untrustedExternal: true,
      requestWorkerApproval: isCiFailure,
      payload: p
    });
  }

  async ingestGenericWebhook(input: GenericWebhookInput): Promise<NormalizedEventDispatchResult> {
    const deliveryId = input.deliveryId?.trim() || null;
    if (deliveryId) {
      const existing = this.journal.findByDelivery('webhook', deliveryId);
      if (existing) {
        return {
          event: { ...existing, status: 'deduplicated' },
          job: existing.jobId ? this.jobQueue.getJob(existing.jobId) ?? null : null,
          deduplicated: true,
          ignored: false
        };
      }
    }

    return this.dispatchNormalizedEvent({
      source: 'webhook',
      eventType: input.eventType || 'webhook.event',
      deliveryId,
      botId: input.botId,
      actor: input.actor || 'webhook',
      title: input.title || `Webhook：${input.eventType || 'event'}`,
      summary: input.summary || '',
      untrustedExternal: true,
      requestWorkerApproval: Boolean(input.requestWorkerApproval),
      repoPath: input.repoPath,
      payload: input.payload ?? {}
    });
  }

  async ingestExternalChannelEvent(input: {
    source: 'feishu' | 'telegram' | 'task_event';
    eventType: string;
    deliveryId?: string | null;
    botId: string;
    actor: string;
    title: string;
    summary: string;
    createJob?: boolean;
    payload?: Record<string, unknown>;
  }): Promise<NormalizedEventDispatchResult> {
    const deliveryId = input.deliveryId?.trim() || null;
    if (deliveryId) {
      const existing = this.journal.findByDelivery(input.source, deliveryId);
      if (existing) {
        return {
          event: { ...existing, status: 'deduplicated' },
          job: existing.jobId ? this.jobQueue.getJob(existing.jobId) ?? null : null,
          deduplicated: true,
          ignored: false
        };
      }
    }

    if (input.createJob === false) {
      const event: BotInboundEvent = {
        id: `evt-${crypto.randomUUID().slice(0, 10)}`,
        source: input.source,
        eventType: input.eventType,
        deliveryId,
        botId: input.botId,
        actor: input.actor,
        title: input.title,
        summary: input.summary,
        untrustedExternal: input.source !== 'task_event',
        status: 'accepted',
        jobId: null,
        deepLink: null,
        payload: input.payload ?? {},
        receivedAt: new Date().toISOString()
      };
      this.journal.record(event);
      this.broadcast({ event: 'bot.event.received', payload: event });
      return { event, job: null, deduplicated: false, ignored: false };
    }

    return this.dispatchNormalizedEvent({
      source: input.source,
      eventType: input.eventType,
      deliveryId,
      botId: input.botId,
      actor: input.actor,
      title: input.title,
      summary: input.summary,
      untrustedExternal: input.source !== 'task_event',
      requestWorkerApproval: false,
      payload: input.payload ?? {}
    });
  }

  async replayEvent(eventId: string): Promise<NormalizedEventDispatchResult | undefined> {
    const original = this.journal.get(eventId);
    if (!original) return undefined;

    const replayDeliveryId = `replay:${original.id}:${Date.now()}`;
    const result = await this.dispatchNormalizedEvent({
      source: original.source,
      eventType: original.eventType,
      deliveryId: replayDeliveryId,
      botId: original.botId,
      actor: original.actor,
      title: `[重放] ${original.title}`,
      summary: original.summary,
      untrustedExternal: original.untrustedExternal,
      requestWorkerApproval:
        original.source === 'github' &&
        (original.eventType === 'workflow_run' || original.eventType === 'check_run'),
      payload: original.payload,
      overrideStatus: 'replayed'
    });
    return result;
  }

  private async dispatchNormalizedEvent(params: {
    source: BotInboundEventSource;
    eventType: string;
    deliveryId: string | null;
    botId: string;
    actor: string;
    title: string;
    summary: string;
    untrustedExternal: boolean;
    requestWorkerApproval: boolean;
    repoPath?: string;
    payload: Record<string, unknown>;
    overrideStatus?: 'accepted' | 'replayed';
  }): Promise<NormalizedEventDispatchResult> {
    const jobSource =
      params.source === 'github'
        ? 'webhook'
        : params.source;
    const idempotencyKey = params.deliveryId
      ? `${params.source}:${params.deliveryId}`
      : null;

    const runRes = await this.jobQueue.runImmediate(
      {
        botId: params.botId,
        title: params.title,
        description: params.summary,
        source: jobSource,
        sourceRef: params.deliveryId,
        idempotencyKey,
        policy: {
          // External events always execute in read-only Look Around mode first;
          // any write / Worker spawn requires explicit human approval in Inbox.
          workMode: 'look_around',
          requireApprovalForWrites: true
        },
        payload: {
          untrustedExternal: params.untrustedExternal,
          eventType: params.eventType,
          actor: params.actor,
          raw: params.payload
        }
      },
      async (ctx) => {
        ctx.saveCheckpoint(
          {
            source: params.source,
            eventType: params.eventType,
            untrustedExternal: params.untrustedExternal
          },
          { cursor: 'analyzed', summary: params.summary || params.title }
        );

        if (params.requestWorkerApproval) {
          this.inbox.create({
            botId: params.botId,
            kind: 'decision',
            title: params.title,
            detail: params.summary || '外部事件触发只读分析，是否创建隔离 Worktree Worker 进行修复？',
            relatedJobId: ctx.job.id,
            relatedRunId: ctx.run.id,
            metadata: {
              proposalKind: 'event_worker_approval',
              source: params.source,
              eventType: params.eventType,
              repoPath: params.repoPath ?? null,
              diagnosis: params.summary || params.title
            },
            options: [
              {
                id: 'spawn_worker',
                label: '批准创建隔离 Worker 修复',
                description: '在独立 Worktree 中排查修复并运行测试',
                recommended: true,
                action: 'spawn_worker'
              },
              {
                id: 'ack',
                label: '仅知晓',
                description: '确认结论但不修改代码',
                recommended: false,
                action: 'ack'
              }
            ]
          });
          return {
            summary: params.summary || params.title,
            status: 'waiting_user' as const
          };
        }

        return {
          summary: params.summary || params.title,
          status: 'succeeded' as const
        };
      }
    );

    const deepLink = buildBotJobDeepLink(params.botId, runRes.job.id);
    const event: BotInboundEvent = {
      id: `evt-${crypto.randomUUID().slice(0, 10)}`,
      source: params.source,
      eventType: params.eventType,
      deliveryId: params.deliveryId,
      botId: params.botId,
      actor: params.actor,
      title: params.title,
      summary: params.summary,
      untrustedExternal: params.untrustedExternal,
      status: runRes.deduplicated ? 'deduplicated' : (params.overrideStatus ?? 'accepted'),
      jobId: runRes.job.id,
      deepLink,
      payload: params.payload,
      receivedAt: new Date().toISOString()
    };

    if (!runRes.deduplicated) {
      this.journal.record(event);
      this.broadcast({ event: 'bot.event.received', payload: event });
      if (this.onNotify) {
        await this.onNotify(event, runRes.job);
      }
    }

    return {
      event,
      job: runRes.job,
      deduplicated: runRes.deduplicated,
      ignored: false
    };
  }
}
