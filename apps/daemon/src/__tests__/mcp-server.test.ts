import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { PhasorRuntime } from '../runtime.js';
import { createDaemonApp } from '../server.js';
import { PHASOR_MCP_PROTOCOL_VERSION, PHASOR_MCP_TOOLS } from '../services/mcp-server.js';
import { TerminalManager } from '../terminal.js';

const cleanups: Array<() => void> = [];

afterEach(() => {
  while (cleanups.length > 0) {
    cleanups.pop()?.();
  }
});

function createTestEnv() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-mcp-test-'));
  const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-mcp-repo-'));
  fs.writeFileSync(path.join(repoDir, 'README.md'), '# Phasor MCP Test\n', 'utf8');
  const runtime = new PhasorRuntime(dataDir);
  const terminals = new TerminalManager();
  const app = createDaemonApp({
    runtime,
    terminals,
    host: '127.0.0.1',
    port: 4318,
    dataDir
  });
  cleanups.push(() => {
    terminals.closeAll();
    runtime.dispose();
    fs.rmSync(dataDir, { recursive: true, force: true });
    fs.rmSync(repoDir, { recursive: true, force: true });
  });
  return { app, runtime, repoDir };
}

async function rpc(app: ReturnType<typeof createDaemonApp>, body: Record<string, unknown>) {
  const res = await app.request('/api/mcp/rpc', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  expect(res.status).toBe(200);
  return (await res.json()) as {
    jsonrpc: string;
    id: string | number | null;
    result?: Record<string, unknown>;
    error?: { code: number; message: string };
  };
}

function getToolText(res: { result?: Record<string, unknown> }): string {
  const content = res.result?.content as Array<{ text?: string }> | undefined;
  return content?.[0]?.text ?? '';
}

describe('Phasor built-in MCP Server', () => {
  it('handles initialize, ping, tools/list, and /api/mcp/server-info', async () => {
    const { app } = createTestEnv();

    const init = await rpc(app, { jsonrpc: '2.0', id: 1, method: 'initialize' });
    expect(init.result?.protocolVersion).toBe(PHASOR_MCP_PROTOCOL_VERSION);

    const ping = await rpc(app, { jsonrpc: '2.0', id: 2, method: 'ping' });
    expect(ping.result).toEqual({});

    const list = await rpc(app, { jsonrpc: '2.0', id: 3, method: 'tools/list' });
    const tools = (list.result?.tools as Array<{ name: string }>) ?? [];
    expect(tools.length).toBe(PHASOR_MCP_TOOLS.length);
    expect(tools.some((t) => t.name === 'phasor_create_task')).toBe(true);

    const infoRes = await app.request('/api/mcp/server-info');
    expect(infoRes.status).toBe(200);
    const info = (await infoRes.json()) as {
      httpUrl: string;
      targets: Array<{ id: string; runtimeAutoMount: boolean }>;
      tools: unknown[];
    };
    expect(info.httpUrl).toBe('http://127.0.0.1:4318/api/mcp/rpc');
    expect(info.tools.length).toBe(PHASOR_MCP_TOOLS.length);
    expect(Array.isArray(info.targets)).toBe(true);
    expect(info.targets.length).toBeGreaterThanOrEqual(5);
    expect(info.targets.every((t) => t.runtimeAutoMount)).toBe(true);
  });

  it('normalizes medium priority, forwards handover notes, and returns phasor_get_task_context', async () => {
    const { app, repoDir } = createTestEnv();

    const created = await rpc(app, {
      jsonrpc: '2.0',
      id: 30,
      method: 'tools/call',
      params: {
        name: 'phasor_create_task',
        arguments: {
          title: 'Medium Priority Task',
          prompt: 'Verify priority normalization and task context',
          repoPath: repoDir,
          agentId: 'simulator',
          priority: 'medium',
          useWorktree: false
        }
      }
    });
    expect(created.result?.isError).toBeUndefined();
    const createdObj = JSON.parse(getToolText(created)) as {
      task: { id: string; priority: string };
    };
    expect(createdObj.task.priority).toBe('normal');

    const updated = await rpc(app, {
      jsonrpc: '2.0',
      id: 31,
      method: 'tools/call',
      params: {
        name: 'phasor_update_task_status',
        arguments: { taskId: createdObj.task.id, priority: 'medium', status: 'planning' }
      }
    });
    expect(updated.result?.isError).toBeUndefined();
    const updatedObj = JSON.parse(getToolText(updated)) as { priority: string; status: string };
    expect(updatedObj.priority).toBe('normal');
    expect(updatedObj.status).toBe('planning');

    const ctxRes = await rpc(app, {
      jsonrpc: '2.0',
      id: 32,
      method: 'tools/call',
      params: {
        name: 'phasor_get_task_context',
        arguments: { taskId: createdObj.task.id }
      }
    });
    expect(ctxRes.result?.isError).toBeUndefined();
    const ctxObj = JSON.parse(getToolText(ctxRes)) as {
      id: string;
      title: string;
      priority: string;
      subTopics: unknown[];
    };
    expect(ctxObj.id).toBe(createdObj.task.id);
    expect(ctxObj.title).toBe('Medium Priority Task');
    expect(ctxObj.priority).toBe('normal');
    expect(Array.isArray(ctxObj.subTopics)).toBe(true);

    const handover = await rpc(app, {
      jsonrpc: '2.0',
      id: 33,
      method: 'tools/call',
      params: {
        name: 'phasor_handover_task',
        arguments: {
          taskId: createdObj.task.id,
          targetAgentId: 'simulator',
          note: 'Focus on edge-case validation'
        }
      }
    });
    expect(handover.result?.isError).toBeUndefined();
    const handoverObj = JSON.parse(getToolText(handover)) as {
      id: string;
      prompt: string;
    };
    expect(handoverObj.id).toBeTruthy();
    expect(handoverObj.prompt).toContain('Focus on edge-case validation');
  });

  it('executes board task CRUD and enforces artifact worktree sandbox', async () => {
    const { app, repoDir } = createTestEnv();

    const created = await rpc(app, {
      jsonrpc: '2.0',
      id: 10,
      method: 'tools/call',
      params: {
        name: 'phasor_create_task',
        arguments: {
          title: 'MCP Created Task',
          prompt: 'Verify MCP task workflow',
          repoPath: repoDir,
          agentId: 'simulator',
          useWorktree: false
        }
      }
    });
    const createdText = getToolText(created);
    const createdObj = JSON.parse(createdText) as { task: { id: string; status: string } };
    expect(createdObj.task.id).toBeTruthy();

    // Update status to review
    const moved = await rpc(app, {
      jsonrpc: '2.0',
      id: 11,
      method: 'tools/call',
      params: {
        name: 'phasor_update_task_status',
        arguments: { taskId: createdObj.task.id, status: 'review', priority: 'high' }
      }
    });
    const movedObj = JSON.parse(getToolText(moved)) as {
      status: string;
      priority: string;
    };
    expect(movedObj.status).toBe('review');
    expect(movedObj.priority).toBe('high');

    // Read valid file inside worktree
    const readOk = await rpc(app, {
      jsonrpc: '2.0',
      id: 12,
      method: 'tools/call',
      params: {
        name: 'phasor_read_artifact',
        arguments: { taskId: createdObj.task.id, filePath: 'README.md' }
      }
    });
    expect(readOk.result?.isError).toBeUndefined();
    expect(getToolText(readOk)).toContain('Phasor MCP Test');

    // Spawn a same-workspace collaborating worker via MCP
    const spawned = await rpc(app, {
      jsonrpc: '2.0',
      id: 14,
      method: 'tools/call',
      params: {
        name: 'phasor_spawn_worker',
        arguments: {
          parentTaskId: createdObj.task.id,
          title: 'tax-rules',
          agentId: 'simulator',
          prompt: 'Check tax calculations',
          autoWakeParent: false
        }
      }
    });
    expect(spawned.result?.isError).toBeUndefined();
    const spawnedObj = JSON.parse(getToolText(spawned)) as {
      workerTaskId: string;
      worktreeMode: string;
    };
    expect(spawnedObj.workerTaskId).toBeTruthy();
    expect(spawnedObj.worktreeMode).toBe('shared_parent');

    const listed = await rpc(app, {
      jsonrpc: '2.0',
      id: 15,
      method: 'tools/call',
      params: {
        name: 'phasor_list_workers',
        arguments: { parentTaskId: createdObj.task.id }
      }
    });
    const listedObj = JSON.parse(getToolText(listed)) as {
      count: number;
      workers: Array<{ workerTaskId: string; title: string }>;
    };
    expect(listedObj.count).toBe(1);
    expect(listedObj.workers[0].title).toBe('tax-rules');

    // Reject path traversal outside worktree
    const readTraversal = await rpc(app, {
      jsonrpc: '2.0',
      id: 13,
      method: 'tools/call',
      params: {
        name: 'phasor_read_artifact',
        arguments: { taskId: createdObj.task.id, filePath: '../../etc/passwd' }
      }
    });
    expect(readTraversal.result?.isError).toBe(true);
  });
});
