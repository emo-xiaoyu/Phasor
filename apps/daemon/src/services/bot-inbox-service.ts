import crypto from 'node:crypto';
import { findDuplicatePendingInboxItem, type PhasorStore } from '@phasor/core';
import type {
  ApprovalRequest,
  BotInboxItem,
  BotInboxItemKind,
  BotInboxOption,
  ResolveApprovalInput,
  ResolveBotInboxItemInput,
  WsEvent
} from '@phasor/protocol';

export interface BotInboxApprovalBridge {
  listApprovals(): ApprovalRequest[];
  resolveApproval(
    approvalId: string,
    input: ResolveApprovalInput
  ): ApprovalRequest | null | undefined;
}

export interface CreateBotInboxItemInput {
  botId: string;
  kind: BotInboxItemKind;
  title: string;
  detail?: string;
  options?: BotInboxOption[];
  relatedJobId?: string | null;
  relatedRunId?: string | null;
  relatedTaskId?: string | null;
  linkedApprovalId?: string | null;
  metadata?: Record<string, unknown>;
  expiresAt?: string | null;
}

export type BotInboxDecisionHandler = (
  item: BotInboxItem,
  decision: string
) => Promise<{ relatedTaskId?: string | null; note?: string } | undefined>;

export function normalizeInboxApprovalDecision(raw: string): ResolveApprovalInput['decision'] {
  if (raw === 'allow_once' || raw === 'allow_always') {
    return raw;
  }
  if (raw === 'reject_always') {
    return 'reject_always';
  }
  if (
    raw === 'reject_once' ||
    raw === 'reject' ||
    raw === 'deny' ||
    raw === 'cancel' ||
    raw === 'dismiss'
  ) {
    return 'reject_once';
  }
  throw new Error(
    `Invalid approval decision "${raw}". Expected allow_once, allow_always, reject_once, or reject_always.`
  );
}

export class BotInboxService {
  private onRetryJobCallback: ((jobId: string) => Promise<void>) | null = null;
  private onCancelJobCallback: ((jobId: string) => boolean) | null = null;
  private onDecisionCallback: BotInboxDecisionHandler | null = null;

  constructor(
    private readonly store: PhasorStore,
    private readonly approvalBridge: BotInboxApprovalBridge,
    private readonly broadcast: (evt: WsEvent) => void
  ) {}

  bindJobHandlers(handlers: {
    retryJob: (jobId: string) => Promise<void>;
    cancelJob: (jobId: string) => boolean;
  }): void {
    this.onRetryJobCallback = handlers.retryJob;
    this.onCancelJobCallback = handlers.cancelJob;
  }

  bindDecisionHandler(handler: BotInboxDecisionHandler): void {
    this.onDecisionCallback = handler;
  }

  private inferApprovalOwnerBotId(
    approval: ApprovalRequest,
    allInboxItems: BotInboxItem[]
  ): string {
    for (const job of this.store.listBotJobs()) {
      if (job.linkedApprovalId === approval.id) return job.botId;
      if (approval.taskId && job.linkedTaskId === approval.taskId) return job.botId;
    }
    if (approval.taskId) {
      const relatedItem = allInboxItems.find((item) => item.relatedTaskId === approval.taskId);
      if (relatedItem) return relatedItem.botId;
      for (const msg of this.store.listBotMessages()) {
        if (msg.relatedTaskIds?.includes(approval.taskId)) {
          if (msg.senderBotId) return msg.senderBotId;
          if (msg.channelKind === 'direct' && msg.channelId) return msg.channelId;
        }
      }
    }
    const profiles = this.store.listBotProfiles();
    return profiles.find((p) => p.id === 'default-bot')?.id ?? profiles[0]?.id ?? 'default-bot';
  }

  /**
   * Returns all persisted BotInboxItems merged with any live pending Task Approvals
   * that are not yet tracked in persisted inbox state, providing one unified Needs You list.
   */
  list(options?: { botId?: string; status?: BotInboxItem['status'] }): BotInboxItem[] {
    const allPersisted = this.store.listBotInboxItems();
    const persisted = options?.botId
      ? allPersisted.filter((item) => item.botId === options.botId)
      : allPersisted;
    const trackedApprovalIds = new Set(
      allPersisted.map((item) => item.linkedApprovalId).filter((id): id is string => Boolean(id))
    );

    const liveApprovals = this.approvalBridge.listApprovals();
    const merged: BotInboxItem[] = [...persisted];

    for (const approval of liveApprovals) {
      if (approval.status !== 'pending') continue;
      if (trackedApprovalIds.has(approval.id)) continue;
      const ownerBotId = this.inferApprovalOwnerBotId(approval, allPersisted);
      if (options?.botId && ownerBotId !== options.botId) {
        continue;
      }
      merged.unshift({
        id: `inbox-approval-${approval.id}`,
        botId: ownerBotId,
        kind: 'approval',
        title: `审批请求：${approval.toolName}`,
        detail: approval.description || '等待用户批准工具调用',
        options: [
          {
            id: 'allow_once',
            label: '仅此次允许',
            description: '放行当前操作',
            recommended: true,
            action: 'allow_once'
          },
          {
            id: 'allow_always',
            label: '始终允许',
            description: '将此类操作加入白名单',
            recommended: false,
            action: 'allow_always'
          },
          {
            id: 'reject_once',
            label: '拒绝',
            description: '拦截当前操作',
            recommended: false,
            action: 'reject_once'
          }
        ],
        status: 'pending',
        resolution: null,
        relatedJobId: null,
        relatedRunId: null,
        relatedTaskId: approval.taskId,
        linkedApprovalId: approval.id,
        metadata: {},
        expiresAt: null,
        createdAt: approval.createdAt,
        updatedAt: approval.createdAt
      });
    }

    const filtered = options?.status
      ? merged.filter((item) => item.status === options.status)
      : merged;

    return filtered.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  create(input: CreateBotInboxItemInput): BotInboxItem {
    const existing = findDuplicatePendingInboxItem(this.store.listBotInboxItems(input.botId), {
      botId: input.botId,
      kind: input.kind,
      linkedApprovalId: input.linkedApprovalId ?? null,
      relatedJobId: input.relatedJobId ?? null,
      relatedTaskId: input.relatedTaskId ?? null,
      title: input.title
    });
    if (existing) {
      return existing;
    }

    const now = new Date().toISOString();
    const item: BotInboxItem = {
      id: `inbox-${crypto.randomUUID().slice(0, 10)}`,
      botId: input.botId,
      kind: input.kind,
      title: input.title,
      detail: input.detail ?? '',
      options: input.options ?? [],
      status: 'pending',
      resolution: null,
      relatedJobId: input.relatedJobId ?? null,
      relatedRunId: input.relatedRunId ?? null,
      relatedTaskId: input.relatedTaskId ?? null,
      linkedApprovalId: input.linkedApprovalId ?? null,
      metadata: input.metadata ?? {},
      expiresAt: input.expiresAt ?? null,
      createdAt: now,
      updatedAt: now
    };
    this.store.upsertBotInboxItem(item);
    this.broadcast({ event: 'bot.inbox.updated', payload: item });
    return item;
  }

  async resolve(id: string, input: ResolveBotInboxItemInput): Promise<BotInboxItem | undefined> {
    const existing = this.store.getBotInboxItem(id);
    if (existing && existing.status !== 'pending') {
      return existing;
    }

    const now = new Date().toISOString();
    const decision = input.decision ?? input.optionId ?? '';

    // Handle live aggregated approval item that has not been persisted yet
    if (!existing && id.startsWith('inbox-approval-')) {
      const approvalId = id.slice('inbox-approval-'.length);
      const approvalDecision = normalizeInboxApprovalDecision(decision);
      const resolvedApproval = this.approvalBridge.resolveApproval(approvalId, {
        decision: approvalDecision
      });
      if (!resolvedApproval) return undefined;
      const ownerBotId = this.inferApprovalOwnerBotId(
        resolvedApproval,
        this.store.listBotInboxItems()
      );
      const item: BotInboxItem = {
        id,
        botId: ownerBotId,
        kind: 'approval',
        title: `审批请求：${resolvedApproval.toolName}`,
        detail: resolvedApproval.description || '',
        options: [],
        status: 'resolved',
        resolution: approvalDecision,
        relatedJobId: null,
        relatedRunId: null,
        relatedTaskId: resolvedApproval.taskId,
        linkedApprovalId: resolvedApproval.id,
        metadata: {},
        expiresAt: null,
        createdAt: resolvedApproval.createdAt,
        updatedAt: now
      };
      this.store.upsertBotInboxItem(item);
      this.broadcast({ event: 'bot.inbox.updated', payload: item });
      return item;
    }

    if (!existing) return undefined;

    let resolvedTaskId = existing.relatedTaskId;
    let actionNote: string | undefined;
    const effectiveDecision = decision || 'resolved';

    if (existing.kind === 'approval' && existing.linkedApprovalId) {
      const approvalDecision = normalizeInboxApprovalDecision(decision);
      this.approvalBridge.resolveApproval(existing.linkedApprovalId, {
        decision: approvalDecision
      });
    } else if ((existing.kind === 'retry' || existing.kind === 'auth') && existing.relatedJobId) {
      if (effectiveDecision === 'retry' && this.onRetryJobCallback) {
        await this.onRetryJobCallback(existing.relatedJobId);
      } else if (effectiveDecision === 'cancel' && this.onCancelJobCallback) {
        this.onCancelJobCallback(existing.relatedJobId);
      }
    } else if (this.onDecisionCallback) {
      const outcome = await this.onDecisionCallback(existing, effectiveDecision);
      if (outcome?.relatedTaskId) {
        resolvedTaskId = outcome.relatedTaskId;
      }
      if (outcome?.note) {
        actionNote = outcome.note;
      }
    }

    const finalNote = [input.note, actionNote].filter(Boolean).join(' · ');
    const updated: BotInboxItem = {
      ...existing,
      relatedTaskId: resolvedTaskId,
      status: 'resolved',
      resolution: finalNote ? `${effectiveDecision}: ${finalNote}` : effectiveDecision,
      updatedAt: now
    };
    this.store.upsertBotInboxItem(updated);
    this.broadcast({ event: 'bot.inbox.updated', payload: updated });
    return updated;
  }

  dismiss(id: string): BotInboxItem | undefined {
    const existing = this.store.getBotInboxItem(id);
    if (!existing) return undefined;
    const updated: BotInboxItem = {
      ...existing,
      status: 'dismissed',
      updatedAt: new Date().toISOString()
    };
    this.store.upsertBotInboxItem(updated);
    this.broadcast({ event: 'bot.inbox.updated', payload: updated });
    return updated;
  }
}
