import fs from 'node:fs';
import path from 'node:path';
import type { BotInboundEvent, BotInboundEventSource } from '@phasor/protocol';

/**
 * Append-only JSONL journal for inbound Bot events (GitHub, Feishu, Telegram, Webhook, Task events).
 * Supports deduplication by (source, deliveryId), filtering, and historical replay.
 */
export class BotEventJournal {
  private readonly filePath: string;

  constructor(dataDir: string) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.filePath = path.join(dataDir, 'bot-events.jsonl');
  }

  record(event: BotInboundEvent): BotInboundEvent {
    const line = `${JSON.stringify(event)}\n`;
    fs.appendFileSync(this.filePath, line, 'utf8');
    return event;
  }

  private readAll(): BotInboundEvent[] {
    if (!fs.existsSync(this.filePath)) return [];
    const raw = fs.readFileSync(this.filePath, 'utf8');
    const byId = new Map<string, BotInboundEvent>();
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const parsed = JSON.parse(trimmed) as BotInboundEvent;
        if (parsed?.id) {
          byId.set(parsed.id, parsed);
        }
      } catch {
        // Ignore malformed trailing lines
      }
    }
    return Array.from(byId.values());
  }

  list(options?: {
    botId?: string;
    source?: BotInboundEventSource;
    limit?: number;
  }): BotInboundEvent[] {
    let items = this.readAll();
    if (options?.botId) {
      items = items.filter((e) => e.botId === options.botId);
    }
    if (options?.source) {
      items = items.filter((e) => e.source === options.source);
    }
    items.sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
    if (options?.limit && options.limit > 0) {
      return items.slice(0, options.limit);
    }
    return items;
  }

  get(id: string): BotInboundEvent | undefined {
    return this.readAll().find((e) => e.id === id);
  }

  findByDelivery(
    source: BotInboundEventSource,
    deliveryId: string | null | undefined
  ): BotInboundEvent | undefined {
    const key = deliveryId?.trim();
    if (!key) return undefined;
    return this.readAll().find(
      (e) => e.source === source && e.deliveryId === key && e.status !== 'ignored'
    );
  }
}
