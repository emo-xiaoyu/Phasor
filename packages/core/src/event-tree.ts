import fs from 'node:fs';
import path from 'node:path';
import type { EventNode } from '@phasor/protocol';

const SAFE_TASK_ID_RE = /^[a-zA-Z0-9_-]+$/;

export class EventTreeStore {
  private readonly treesDir: string;
  private readonly latestNodeCache = new Map<string, EventNode | null>();

  constructor(dataDir: string) {
    this.treesDir = path.join(dataDir, 'trees');
    fs.mkdirSync(this.treesDir, { recursive: true });
  }

  private getFilePath(taskId: string): string {
    if (!SAFE_TASK_ID_RE.test(taskId)) {
      throw new Error(`Invalid taskId for event tree: ${taskId}`);
    }
    return path.join(this.treesDir, `${taskId}.jsonl`);
  }

  append(node: EventNode): EventNode {
    const line = `${JSON.stringify(node)}\n`;
    fs.appendFileSync(this.getFilePath(node.taskId), line, 'utf8');
    this.latestNodeCache.set(node.taskId, node);
    return node;
  }

  list(taskId: string): EventNode[] {
    const file = this.getFilePath(taskId);
    if (!fs.existsSync(file)) {
      this.latestNodeCache.set(taskId, null);
      return [];
    }
    const raw = fs.readFileSync(file, 'utf8');
    const nodes: EventNode[] = [];
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        nodes.push(JSON.parse(trimmed) as EventNode);
      } catch {
        // Ignore malformed trailing lines
      }
    }
    this.latestNodeCache.set(taskId, nodes.length > 0 ? nodes[nodes.length - 1] : null);
    return nodes;
  }

  getLatestNode(taskId: string): EventNode | null {
    if (this.latestNodeCache.has(taskId)) {
      return this.latestNodeCache.get(taskId) ?? null;
    }
    const nodes = this.list(taskId);
    return nodes.length > 0 ? nodes[nodes.length - 1] : null;
  }

  remove(taskId: string): void {
    this.latestNodeCache.delete(taskId);
    const file = this.getFilePath(taskId);
    if (fs.existsSync(file)) {
      fs.unlinkSync(file);
    }
  }
}
