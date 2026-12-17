import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { WebSocket } from 'ws';

export type BrowserCommandAction =
  | 'navigate'
  | 'snapshot'
  | 'screenshot'
  | 'click'
  | 'type'
  | 'select'
  | 'drag'
  | 'hover'
  | 'press_key'
  | 'wait'
  | 'inspect'
  | 'scroll'
  | 'eval'
  | 'reload'
  | 'back'
  | 'forward';

export interface BrowserConsoleEntry {
  taskId: string;
  level: 'log' | 'warn' | 'error' | 'info';
  message: string;
  source?: string;
  line?: number;
  timestamp: string;
}

interface PendingCommand {
  resolve: (value: Record<string, unknown>) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

export function validateBrowserUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error('URL is required');
  }
  const hasExplicitScheme =
    /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed) ||
    /^(javascript|data|vbscript|file|chrome|about|edge|electron):/i.test(trimmed);
  const normalized = hasExplicitScheme ? trimmed : `http://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    throw new Error(`Invalid URL: ${rawUrl}`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Blocked browser protocol "${parsed.protocol}". Only http:// and https:// are allowed.`);
  }
  return parsed.toString();
}

export class BrowserBridgeManager {
  private clients = new Set<WebSocket>();
  private pending = new Map<string, PendingCommand>();
  private consoleLogs: BrowserConsoleEntry[] = [];
  private readonly capturesDir: string;
  private lastPruneAt = 0;

  constructor(dataDir: string) {
    this.capturesDir = path.join(dataDir, 'browser-captures');
  }

  isConnected(): boolean {
    for (const ws of this.clients) {
      if (ws.readyState === 1) return true;
    }
    return false;
  }

  attachClient(ws: WebSocket): void {
    this.clients.add(ws);

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as {
          type?: string;
          requestId?: string;
          ok?: boolean;
          result?: Record<string, unknown>;
          error?: string;
          entry?: BrowserConsoleEntry;
        };

        if (msg.type === 'browser.response' && msg.requestId) {
          const item = this.pending.get(msg.requestId);
          if (!item) return;
          clearTimeout(item.timer);
          this.pending.delete(msg.requestId);
          if (msg.ok) {
            item.resolve(msg.result ?? {});
          } else {
            item.reject(new Error(msg.error || 'Browser command failed'));
          }
          return;
        }

        if (msg.type === 'browser.console' && msg.entry) {
          this.consoleLogs.push({
            taskId: msg.entry.taskId || 'global',
            level: msg.entry.level || 'log',
            message: String(msg.entry.message ?? '').slice(0, 2000),
            ...(msg.entry.source ? { source: msg.entry.source } : {}),
            ...(typeof msg.entry.line === 'number' ? { line: msg.entry.line } : {}),
            timestamp: msg.entry.timestamp || new Date().toISOString()
          });
          if (this.consoleLogs.length > 200) {
            this.consoleLogs.splice(0, this.consoleLogs.length - 200);
          }
        }
      } catch {
        // Ignore malformed bridge frames
      }
    });

    ws.on('close', () => {
      this.clients.delete(ws);
    });
    ws.on('error', () => {
      this.clients.delete(ws);
    });
  }

  getConsoleLogs(filter?: { taskId?: string; level?: string; limit?: number }): BrowserConsoleEntry[] {
    let items = this.consoleLogs;
    if (filter?.taskId) {
      items = items.filter((e) => e.taskId === filter.taskId);
    }
    if (filter?.level) {
      items = items.filter((e) => e.level === filter.level);
    }
    const limit = Math.max(1, Math.min(200, filter?.limit ?? 50));
    return items.slice(-limit);
  }

  clearConsoleLogs(taskId?: string): void {
    if (!taskId) {
      this.consoleLogs = [];
      return;
    }
    this.consoleLogs = this.consoleLogs.filter((e) => e.taskId !== taskId);
  }

  async sendCommand(
    action: BrowserCommandAction,
    params: Record<string, unknown> = {},
    timeoutMs = 15000
  ): Promise<Record<string, unknown>> {
    const activeClient = [...this.clients].reverse().find((ws) => ws.readyState === 1);
    if (!activeClient) {
      const err = new Error(
        'BROWSER_BRIDGE_OFFLINE: No Phasor desktop browser bridge is connected. Open the Phasor desktop app to use built-in browser control.'
      );
      err.name = 'BrowserBridgeOfflineError';
      throw err;
    }

    const requestId = `br_${crypto.randomUUID().slice(0, 12)}`;
    return await new Promise<Record<string, unknown>>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(requestId);
        reject(new Error(`Browser command "${action}" timed out after ${timeoutMs}ms`));
      }, timeoutMs);

      this.pending.set(requestId, { resolve, reject, timer });
      try {
        activeClient.send(
          JSON.stringify({
            type: 'browser.command',
            requestId,
            action,
            params
          })
        );
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(requestId);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  saveScreenshot(params: {
    taskId?: string;
    base64: string;
    retentionHours?: number;
  }): { filePath: string; bytes: number } {
    const safeTask = (params.taskId || 'global').replace(/[^a-zA-Z0-9_-]/g, '_');
    const dir = path.join(this.capturesDir, safeTask);
    fs.mkdirSync(dir, { recursive: true });
    const fileName = `shot_${Date.now()}_${crypto.randomUUID().slice(0, 6)}.png`;
    const filePath = path.join(dir, fileName);
    const buffer = Buffer.from(params.base64, 'base64');
    fs.writeFileSync(filePath, buffer);
    const now = Date.now();
    if (now - this.lastPruneAt > 10 * 60 * 1000) {
      this.lastPruneAt = now;
      const retentionHours = params.retentionHours ?? 24;
      setTimeout(() => {
        this.pruneOldScreenshots(retentionHours);
      }, 0).unref?.();
    }
    return { filePath, bytes: buffer.length };
  }

  pruneOldScreenshots(retentionHours: number): void {
    const cutoff = Date.now() - Math.max(1, retentionHours) * 3600 * 1000;
    try {
      if (!fs.existsSync(this.capturesDir)) return;
      for (const sub of fs.readdirSync(this.capturesDir)) {
        const subDir = path.join(this.capturesDir, sub);
        if (!fs.statSync(subDir).isDirectory()) continue;
        for (const file of fs.readdirSync(subDir)) {
          const full = path.join(subDir, file);
          try {
            if (fs.statSync(full).mtimeMs < cutoff) {
              fs.unlinkSync(full);
            }
          } catch {
            // Ignore per-file cleanup errors
          }
        }
      }
    } catch {
      // Ignore cleanup errors
    }
  }

  dispose(): void {
    for (const [id, item] of this.pending.entries()) {
      clearTimeout(item.timer);
      item.reject(new Error('BrowserBridgeManager disposed'));
      this.pending.delete(id);
    }
    for (const ws of this.clients) {
      try {
        ws.close();
      } catch {
        // Ignore
      }
    }
    this.clients.clear();
  }
}
