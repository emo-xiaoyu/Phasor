import type { BotInboxItem } from '@phasor/protocol';

export function isBotInboxItemExpired(item: BotInboxItem, nowMs = Date.now()): boolean {
  if (item.status !== 'pending' || !item.expiresAt) return false;
  const expiresAtMs = Date.parse(item.expiresAt);
  return Number.isFinite(expiresAtMs) && expiresAtMs <= nowMs;
}

export function expireStaleBotInboxItems(
  items: BotInboxItem[],
  nowMs = Date.now()
): {
  items: BotInboxItem[];
  changed: boolean;
} {
  let changed = false;
  const nowIso = new Date(nowMs).toISOString();
  const next = items.map((item) => {
    if (isBotInboxItemExpired(item, nowMs)) {
      changed = true;
      return {
        ...item,
        status: 'expired' as const,
        updatedAt: nowIso
      };
    }
    return item;
  });
  return { items: next, changed };
}

export function findDuplicatePendingInboxItem(
  items: BotInboxItem[],
  candidate: Pick<BotInboxItem, 'botId' | 'kind' | 'linkedApprovalId' | 'relatedJobId'> & {
    relatedTaskId?: string | null;
    title?: string;
  }
): BotInboxItem | undefined {
  return items.find((item) => {
    if (item.status !== 'pending') return false;
    if (candidate.linkedApprovalId && item.linkedApprovalId === candidate.linkedApprovalId) {
      return true;
    }
    if (
      candidate.relatedJobId &&
      item.relatedJobId === candidate.relatedJobId &&
      item.botId === candidate.botId &&
      item.kind === candidate.kind
    ) {
      return true;
    }
    if (
      candidate.relatedTaskId &&
      item.relatedTaskId === candidate.relatedTaskId &&
      item.botId === candidate.botId &&
      item.kind === candidate.kind
    ) {
      return true;
    }
    if (
      candidate.title &&
      !candidate.linkedApprovalId &&
      !candidate.relatedJobId &&
      !candidate.relatedTaskId &&
      item.botId === candidate.botId &&
      item.kind === candidate.kind &&
      item.title === candidate.title
    ) {
      return true;
    }
    return false;
  });
}
