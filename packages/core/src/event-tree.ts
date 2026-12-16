import fs from 'node:fs';
import path from 'node:path';
import type { EventNode } from '@phasor/protocol';

const SAFE_TASK_ID_RE = /^[a-zA-Z0-9_-]+$/;
const MAX_CACHED_TREES = 16;

export class EventTreeStore {
  private readonly treesDir: string;
  private readonly latestNodeCache = new Map<string, EventNode | null>();
  private readonly nodesCache = new Map<string, EventNode[]>();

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

  private putCachedNodes(taskId: string, nodes: EventNode[]): void {
    if (this.nodesCache.has(taskId)) {
      this.nodesCache.delete(taskId);
    } else if (this.nodesCache.size >= MAX_CACHED_TREES) {
      const oldestKey = this.nodesCache.keys().next().value;
      if (oldestKey !== undefined) {
        this.nodesCache.delete(oldestKey);
      }
    }
    this.nodesCache.set(taskId, nodes);
  }

  append(node: EventNode): EventNode {
    const line = `${JSON.stringify(node)}\n`;
    fs.appendFileSync(this.getFilePath(node.taskId), line, 'utf8');
    this.latestNodeCache.set(node.taskId, node);
    const cached = this.nodesCache.get(node.taskId);
    if (cached) {
      cached.push(node);
      this.putCachedNodes(node.taskId, cached);
    }
    return node;
  }

  list(taskId: string): EventNode[] {
    const file = this.getFilePath(taskId);
    const cached = this.nodesCache.get(taskId);
    if (cached) {
      this.putCachedNodes(taskId, cached);
      return cached.slice();
    }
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
    this.putCachedNodes(taskId, nodes);
    this.latestNodeCache.set(taskId, nodes.length > 0 ? nodes[nodes.length - 1] : null);
    return nodes.slice();
  }

  getLatestNode(taskId: string): EventNode | null {
    if (this.latestNodeCache.has(taskId)) {
      return this.latestNodeCache.get(taskId) ?? null;
    }
    const nodes = this.list(taskId);
    return nodes.length > 0 ? nodes[nodes.length - 1] : null;
  }

  replace(taskId: string, nodes: EventNode[]): void {
    const file = this.getFilePath(taskId);
    const tmp = `${file}.tmp`;
    const content = nodes.map((n) => JSON.stringify(n)).join('\n') + (nodes.length > 0 ? '\n' : '');
    fs.writeFileSync(tmp, content, 'utf8');
    fs.renameSync(tmp, file);
    const copy = nodes.slice();
    this.putCachedNodes(taskId, copy);
    this.latestNodeCache.set(taskId, copy.length > 0 ? copy[copy.length - 1] : null);
  }

  remove(taskId: string): void {
    this.latestNodeCache.delete(taskId);
    this.nodesCache.delete(taskId);
    const file = this.getFilePath(taskId);
    if (fs.existsSync(file)) {
      fs.unlinkSync(file);
    }
  }
}
