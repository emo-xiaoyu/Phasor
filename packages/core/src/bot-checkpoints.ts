import fs from 'node:fs';
import path from 'node:path';
import type { BotCheckpoint } from '@phasor/protocol';

const SAFE_BOT_ID_RE = /^[a-zA-Z0-9._-]+$/;

function sanitizeBotFileId(botId: string): string {
  const trimmed = botId.trim();
  if (SAFE_BOT_ID_RE.test(trimmed)) return trimmed;
  return trimmed.replace(/[^a-zA-Z0-9._-]/g, '_') || 'default-bot';
}

/**
 * Append-only JSONL store for BotCheckpoint snapshots per bot.
 */
export class BotCheckpointStore {
  private readonly checkpointsDir: string;

  constructor(dataDir: string) {
    this.checkpointsDir = path.join(dataDir, 'bot-checkpoints');
    fs.mkdirSync(this.checkpointsDir, { recursive: true });
  }

  private getFilePath(botId: string): string {
    return path.join(this.checkpointsDir, `${sanitizeBotFileId(botId)}.jsonl`);
  }

  save(checkpoint: BotCheckpoint): BotCheckpoint {
    const line = `${JSON.stringify(checkpoint)}\n`;
    fs.appendFileSync(this.getFilePath(checkpoint.botId), line, 'utf8');
    return checkpoint;
  }

  list(botId: string, jobId?: string): BotCheckpoint[] {
    const file = this.getFilePath(botId);
    if (!fs.existsSync(file)) return [];
    const raw = fs.readFileSync(file, 'utf8');
    const items: BotCheckpoint[] = [];
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const parsed = JSON.parse(trimmed) as BotCheckpoint;
        if (parsed?.jobId && (!jobId || parsed.jobId === jobId)) {
          items.push(parsed);
        }
      } catch {
        // Ignore malformed trailing lines
      }
    }
    return items;
  }

  getLatest(botId: string, jobId: string): BotCheckpoint | null {
    const items = this.list(botId, jobId);
    return items.length > 0 ? items[items.length - 1] : null;
  }

  removeForBot(botId: string): void {
    const file = this.getFilePath(botId);
    if (fs.existsSync(file)) {
      fs.unlinkSync(file);
    }
  }
}
