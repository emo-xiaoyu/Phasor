import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DaemonLogEntry } from '@phasor/protocol';

export interface DaemonLoggerOptions {
  maxEntriesInMemory?: number;
  maxFileBytes?: number;
  maxRotatedFiles?: number;
}

/**
 * Structured JSONL logger with an in-memory ring buffer for live diagnostics
 * and asynchronous size-rotated log files under <dataDir>/logs/daemon.log.
 */
export class DaemonLogger {
  private readonly logsDir: string;
  private readonly logFile: string;
  private readonly maxEntriesInMemory: number;
  private readonly maxFileBytes: number;
  private readonly maxRotatedFiles: number;
  private readonly entries: DaemonLogEntry[] = [];
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(dataDir: string, options: DaemonLoggerOptions = {}) {
    this.logsDir = path.join(dataDir, 'logs');
    this.logFile = path.join(this.logsDir, 'daemon.log');
    this.maxEntriesInMemory = options.maxEntriesInMemory ?? 200;
    this.maxFileBytes = options.maxFileBytes ?? 5 * 1024 * 1024;
    this.maxRotatedFiles = options.maxRotatedFiles ?? 3;
    fs.mkdirSync(this.logsDir, { recursive: true });
  }

  getLogFilePath(): string {
    return this.logFile;
  }

  log(level: DaemonLogEntry['level'], scope: string, message: string): DaemonLogEntry {
    const entry: DaemonLogEntry = {
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      level,
      scope,
      message
    };

    this.entries.push(entry);
    if (this.entries.length > this.maxEntriesInMemory) {
      this.entries.splice(0, this.entries.length - this.maxEntriesInMemory);
    }

    const line = `${JSON.stringify(entry)}\n`;
    this.writeQueue = this.writeQueue
      .then(() => this.appendAndRotate(line))
      .catch(() => {
        // Never crash the daemon due to disk logging errors
      });

    return entry;
  }

  listRecent(): DaemonLogEntry[] {
    return [...this.entries].reverse();
  }

  clearMemory(): void {
    this.entries.length = 0;
  }

  async flush(): Promise<void> {
    await this.writeQueue;
  }

  private async appendAndRotate(line: string): Promise<void> {
    await fs.promises.mkdir(this.logsDir, { recursive: true });
    await fs.promises.appendFile(this.logFile, line, 'utf8');
    const stat = await fs.promises.stat(this.logFile);
    if (stat.size >= this.maxFileBytes) {
      await this.rotate();
    }
  }

  private async rotate(): Promise<void> {
    for (let i = this.maxRotatedFiles; i >= 1; i -= 1) {
      const src = i === 1 ? this.logFile : `${this.logFile}.${i - 1}`;
      const dst = `${this.logFile}.${i}`;
      try {
        if (fs.existsSync(src)) {
          if (i === this.maxRotatedFiles && fs.existsSync(dst)) {
            await fs.promises.unlink(dst);
          }
          await fs.promises.rename(src, dst);
        }
      } catch {
        // Best-effort rotation
      }
    }
  }
}
