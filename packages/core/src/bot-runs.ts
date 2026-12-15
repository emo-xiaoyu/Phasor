import fs from 'node:fs';
import path from 'node:path';
import type { BotRun } from '@phasor/protocol';

const SAFE_BOT_ID_RE = /^[a-zA-Z0-9._-]+$/;

function sanitizeBotFileId(botId: string): string {
  const trimmed = botId.trim();
  if (SAFE_BOT_ID_RE.test(trimmed)) return trimmed;
  return trimmed.replace(/[^a-zA-Z0-9._-]/g, '_') || 'default-bot';
}

/**
 * Append-only JSONL journal for BotRun lifecycle records.
 * Each state transition appends a line; reads fold by run.id keeping the latest snapshot.
 */
export class BotRunJournal {
  private readonly runsDir: string;

  constructor(dataDir: string) {
    this.runsDir = path.join(dataDir, 'bot-runs');
    fs.mkdirSync(this.runsDir, { recursive: true });
  }

  private getFilePath(botId: string): string {
    return path.join(this.runsDir, `${sanitizeBotFileId(botId)}.jsonl`);
  }

  record(run: BotRun): BotRun {
    const line = `${JSON.stringify(run)}\n`;
    fs.appendFileSync(this.getFilePath(run.botId), line, 'utf8');
    return run;
  }

  private readBotFile(filePath: string): Map<string, BotRun> {
    const byId = new Map<string, BotRun>();
    if (!fs.existsSync(filePath)) return byId;
    const raw = fs.readFileSync(filePath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const parsed = JSON.parse(trimmed) as BotRun;
        if (parsed?.id) {
          byId.set(parsed.id, parsed);
        }
      } catch {
        // Ignore malformed trailing lines
      }
    }
    return byId;
  }

  list(options?: { botId?: string; jobId?: string; limit?: number }): BotRun[] {
    const all: BotRun[] = [];
    if (options?.botId) {
      const map = this.readBotFile(this.getFilePath(options.botId));
      all.push(...map.values());
    } else if (fs.existsSync(this.runsDir)) {
      for (const entry of fs.readdirSync(this.runsDir)) {
        if (!entry.endsWith('.jsonl')) continue;
        const map = this.readBotFile(path.join(this.runsDir, entry));
        all.push(...map.values());
      }
    }

    const filtered = options?.jobId
      ? all.filter((run) => run.jobId === options.jobId)
      : all;

    filtered.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    if (options?.limit && options.limit > 0) {
      return filtered.slice(0, options.limit);
    }
    return filtered;
  }

  get(runId: string, botId?: string): BotRun | undefined {
    const runs = this.list({ botId });
    return runs.find((run) => run.id === runId);
  }

  findIncompleteRuns(): BotRun[] {
    return this.list().filter((run) => run.status === 'running' || run.status === 'queued');
  }

  removeForBot(botId: string): void {
    const file = this.getFilePath(botId);
    if (fs.existsSync(file)) {
      fs.unlinkSync(file);
    }
  }
}
