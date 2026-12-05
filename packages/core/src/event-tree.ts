import fs from 'node:fs';
import path from 'node:path';
import type { EventNode } from '@phasor/protocol';

export class EventTreeStore {
  private readonly treesDir: string;

  constructor(dataDir: string) {
    this.treesDir = path.join(dataDir, 'trees');
    fs.mkdirSync(this.treesDir, { recursive: true });
  }

  private getFilePath(taskId: string): string {
    return path.join(this.treesDir, `${taskId}.jsonl`);
  }

  append(node: EventNode): EventNode {
    const line = `${JSON.stringify(node)}\n`;
    fs.appendFileSync(this.getFilePath(node.taskId), line, 'utf8');
    return node;
  }

  list(taskId: string): EventNode[] {
    const file = this.getFilePath(taskId);
    if (!fs.existsSync(file)) return [];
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
    return nodes;
  }

  getLatestNode(taskId: string): EventNode | null {
    const nodes = this.list(taskId);
    return nodes.length > 0 ? nodes[nodes.length - 1] : null;
  }

  remove(taskId: string): void {
    const file = this.getFilePath(taskId);
    if (fs.existsSync(file)) {
      fs.unlinkSync(file);
    }
  }
}
