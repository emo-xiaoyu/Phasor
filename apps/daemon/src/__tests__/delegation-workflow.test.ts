import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CreateTaskInputSchema, type EventNode } from '@phasor/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import { collectDelegationRunReport, PhasorRuntime } from '../runtime.js';
import { createDaemonApp } from '../server.js';
import { TerminalManager } from '../terminal.js';

const cleanups: Array<() => void> = [];

afterEach(() => {
  while (cleanups.length > 0) {
    try {
      cleanups.pop()?.();
    } catch {
      // Ignore Windows temp directory cleanup races
    }
  }
});

async function waitForCondition(
  predicate: () => boolean,
  timeoutMs = 15_000,
  intervalMs = 60
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error(`Condition not met within ${timeoutMs}ms`);
}

function makeNode(partial: Partial<EventNode> & Pick<EventNode, 'type' | 'content'>): EventNode {
  return {
    id: partial.id ?? `n-${Math.random().toString(36).slice(2)}`,
    taskId: partial.taskId ?? 't1',
    runId: partial.runId ?? 'r1',
    parentId: partial.parentId ?? null,
    type: partial.type,
    agentId: partial.agentId ?? 'simulator',
    title: partial.title ?? '',
    content: partial.content,
    meta: partial.meta ?? {},
    createdAt: partial.createdAt ?? new Date().toISOString()
  };
}

describe('Delegation Workflow, Full Report Aggregation & Interactive Follow-Up', () => {
  it('collectDelegationRunReport preserves all assistant messages instead of only the closing line', () => {
    const nodes: EventNode[] = [
      makeNode({ type: 'delegation', content: 'Review the codebase for bugs' }),
      makeNode({ type: 'tool_call', content: '{"cmd":"git status"}' }),
      makeNode({
        type: 'message',
        content:
          '## Bug Review Report\n1. Null deref in auth.ts:42\n2. Race condition in queue.ts:88'
      }),
      makeNode({ type: 'tool_call', content: '{"cmd":"git diff"}' }),
      makeNode({
        type: 'message',
        content: '审查报告已完整输出，工作区保持干净。'
      })
    ];

    const report = collectDelegationRunReport(nodes);
    expect(report).toContain('## Bug Review Report');
    expect(report).toContain('Null deref in auth.ts:42');
    expect(report).toContain('审查报告已完整输出，工作区保持干净。');
  });

  it('collectDelegationRunReport excludes intermediate step narrations and keeps only the final conclusion', () => {
    const nodes: EventNode[] = [
      makeNode({ type: 'delegation', content: 'Review frontend and backend' }),
      makeNode({
        type: 'message',
        content: "I'll start by exploring the backend directory structure."
      }),
      makeNode({ type: 'tool_call', content: '{"cmd":"ls"}' }),
      makeNode({ type: 'message', content: 'Let me read all the models and API layer files.' }),
      makeNode({ type: 'tool_call', content: '{"cmd":"rg router"}' }),
      makeNode({
        type: 'message',
        content:
          '## 后端 Bug 审查报告（只读）\n1. `auth.py:42` Token 未校验过期\n2. `db.py:88` 连接池泄漏'
      })
    ];

    const report = collectDelegationRunReport(nodes);
    expect(report).toContain('## 后端 Bug 审查报告（只读）');
    expect(report).toContain('Token 未校验过期');
    expect(report).not.toContain("I'll start by exploring");
    expect(report).not.toContain('Let me read all the models');
  });

  it('collectDelegationRunReport deduplicates consecutive identical messages and preserves head+tail when capped', () => {
    const nodes: EventNode[] = [
      makeNode({ type: 'message', content: 'Repeated paragraph' }),
      makeNode({ type: 'message', content: 'Repeated paragraph' }),
      makeNode({ type: 'message', content: 'Final conclusion' })
    ];
    expect(collectDelegationRunReport(nodes)).toBe('Repeated paragraph\n\nFinal conclusion');

    const longBody = `${'HEADER_FINDING '.repeat(400)}\n${'MIDDLE_DETAIL '.repeat(1200)}\nFINAL_VERDICT_OK`;
    const capped = collectDelegationRunReport(
      [makeNode({ type: 'message', content: longBody })],
      3000
    );
    expect(capped.length).toBeLessThanOrEqual(3200);
    expect(capped).toContain('HEADER_FINDING');
    expect(capped).toContain('FINAL_VERDICT_OK');
    expect(capped).toContain('中间省略');
  });

  it('dispatches parallel batch via MCP phasor_delegate_agents, emits delegation_result cards, wakes synthesis, and supports drawer follow-up', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-del-data-'));
    const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-del-repo-'));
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
      fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
      fs.rmSync(repoDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    });

    const task = runtime.createTask(
      CreateTaskInputSchema.parse({
        title: 'Delegation Test Task',
        repoPath: repoDir,
        activeAgentId: 'simulator',
        useWorktree: false
      })
    );

    // 1. Dispatch 2 parallel workers via MCP RPC (forwarding X-Phasor-Task-Id header)
    const rpcRes = await app.request('/api/mcp/rpc', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Phasor-Task-Id': task.id
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: {
          name: 'phasor_delegate_agents',
          arguments: {
            mode: 'parallel',
            summary: 'Parallel read-only review and verification',
            tasks: [
              {
                agent: 'simulator',
                capability: 'readOnly',
                ref: 'sim-review-1',
                prompt: 'Inspect backend routes for edge cases'
              },
              {
                agent: 'simulator',
                capability: 'readOnly',
                ref: 'sim-review-2',
                prompt: 'Inspect frontend components for state issues'
              }
            ]
          }
        }
      })
    });

    expect(rpcRes.status).toBe(200);
    const rpcJson = (await rpcRes.json()) as {
      result?: { isError?: boolean; content?: Array<{ text: string }> };
    };
    expect(rpcJson.result?.isError).not.toBe(true);
    const payload = JSON.parse(rpcJson.result?.content?.[0]?.text ?? '{}') as {
      ok: boolean;
      batchId: string | null;
      mode: string;
      dispatched: Array<{ runId: string; agentId: string; capability: string; ref: string | null }>;
    };
    expect(payload.ok).toBe(true);
    expect(payload.mode).toBe('parallel');
    expect(payload.batchId).toBeTruthy();
    expect(payload.dispatched).toHaveLength(2);
    expect(payload.dispatched[0].capability).toBe('readOnly');
    expect(payload.dispatched[0].ref).toBe('sim-review-1');

    const [workerRun1, workerRun2] = payload.dispatched;

    // 2. Wait for both workers to finish, delegation_result cards to be emitted, and synthesis to start & finish
    await waitForCondition(() => {
      const nodes = runtime.listTreeNodes(task.id);
      const resultNodes = nodes.filter(
        (n) => n.type === 'status' && n.meta?.kind === 'delegation_result'
      );
      const synthNode = nodes.find(
        (n) => n.type === 'status' && n.meta?.isDelegationSynthesis === true
      );
      const synthRun = synthNode
        ? runtime.listRuns(task.id).find((r) => r.id === synthNode.runId)
        : null;
      return resultNodes.length === 2 && synthRun?.status === 'completed';
    });

    const allNodes = runtime.listTreeNodes(task.id);
    const resultNodes = allNodes.filter(
      (n) => n.type === 'status' && n.meta?.kind === 'delegation_result'
    );
    expect(resultNodes).toHaveLength(2);
    expect(resultNodes.map((n) => n.meta?.delegationRunId).sort()).toEqual(
      [workerRun1.runId, workerRun2.runId].sort()
    );
    for (const rn of resultNodes) {
      expect(rn.content.trim().length).toBeGreaterThan(0);
    }

    // 3. Continue chatting with workerRun1 via POST /api/runs/:runId/follow-up (drawer multi-turn chat)
    const followUpRes = await app.request(
      `/api/runs/${encodeURIComponent(workerRun1.runId)}/follow-up`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: 'Please elaborate on finding #1' })
      }
    );
    expect(followUpRes.status).toBe(201);
    const followUpRun = (await followUpRes.json()) as { id: string; agentId: string };
    expect(followUpRun.agentId).toBe('simulator');

    await waitForCondition(() => {
      const r = runtime.listRuns(task.id).find((item) => item.id === followUpRun.id);
      return r?.status === 'completed';
    });

    const nodesAfterFollowUp = runtime.listTreeNodes(task.id);
    const followUpPromptNode = nodesAfterFollowUp.find(
      (n) => n.runId === followUpRun.id && n.type === 'prompt'
    );
    expect(followUpPromptNode?.meta?.isDelegationFollowUp).toBe(true);
    expect(followUpPromptNode?.meta?.delegationThreadRootRunId).toBe(workerRun1.runId);
    const followUpReply = nodesAfterFollowUp.find(
      (n) => n.runId === followUpRun.id && n.type === 'message'
    );
    expect(followUpReply?.content.trim().length).toBeGreaterThan(0);
  }, 20_000);

  it('dispatches sequential pipeline via MCP phasor_delegate_agents and chains Step 1 -> Step 2', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-pipe-data-'));
    const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-pipe-repo-'));
    const runtime = new PhasorRuntime(dataDir);
    cleanups.push(() => {
      runtime.dispose();
      fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
      fs.rmSync(repoDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    });

    const task = runtime.createTask(
      CreateTaskInputSchema.parse({
        title: 'Pipeline Delegation Task',
        repoPath: repoDir,
        activeAgentId: 'simulator',
        useWorktree: false
      })
    );

    const res = runtime.delegateAgentsFromMcp({
      taskId: task.id,
      mode: 'pipeline',
      summary: 'Review then fix',
      tasks: [
        {
          agent: 'simulator',
          capability: 'readOnly',
          ref: 'step-1-review',
          prompt: 'Step 1 audit'
        },
        { agent: 'simulator', capability: 'write', ref: 'step-2-fix', prompt: 'Step 2 apply fix' }
      ]
    });

    expect(res.ok).toBe(true);
    expect(res.mode).toBe('pipeline');
    expect(res.dispatched).toHaveLength(2);
    expect(res.dispatched[0].status).toBe('running');
    expect(res.dispatched[1].status).toBe('queued');

    await waitForCondition(() => {
      const runs = runtime.listRuns(task.id);
      const r1 = runs.find((r) => r.id === res.dispatched[0].runId);
      const r2 = runs.find((r) => r.id === res.dispatched[1].runId);
      return r1?.status === 'completed' && r2?.status === 'completed';
    });

    const step2Run = runtime.listRuns(task.id).find((r) => r.id === res.dispatched[1].runId);
    expect(step2Run?.prompt).toContain('流水线前序智能体产出');
  }, 20_000);

  it('spawns multiple sub-topic workers, emits full worker reports, and wakes parent synthesis only after all finish', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-subtopic-data-'));
    const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-subtopic-repo-'));
    const runtime = new PhasorRuntime(dataDir);
    cleanups.push(() => {
      runtime.dispose();
      fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
      fs.rmSync(repoDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    });

    const parent = runtime.createTask(
      CreateTaskInputSchema.parse({
        title: 'Multi-Subtopic Coordinator',
        repoPath: repoDir,
        activeAgentId: 'simulator',
        useWorktree: false
      })
    );

    const w1 = runtime.spawnWorkerSubTopic(parent.id, {
      title: 'backend-bug-review',
      agentId: 'simulator',
      prompt: 'Inspect backend/ routes and services for bugs',
      autoReportToParent: true,
      autoWakeParent: true
    });
    const w2 = runtime.spawnWorkerSubTopic(parent.id, {
      title: 'frontend-bug-review',
      agentId: 'simulator',
      prompt: 'Inspect frontend/ components for state leaks',
      autoReportToParent: true,
      autoWakeParent: true
    });

    const spawnNodes = runtime
      .listTreeNodes(parent.id)
      .filter((n) => n.type === 'status' && n.meta?.workerStarted === true);
    expect(spawnNodes).toHaveLength(2);
    expect(spawnNodes[0].runId).toBe(`worker-spawn:${w1.worker.id}`);
    expect(spawnNodes[1].runId).toBe(`worker-spawn:${w2.worker.id}`);
    expect(spawnNodes[0].content).toContain('Inspect backend/');
    expect(spawnNodes[1].content).toContain('Inspect frontend/');

    await waitForCondition(() => {
      const parentNodes = runtime.listTreeNodes(parent.id);
      const reports = parentNodes.filter(
        (n) => n.type === 'handover' && n.meta?.workerUpdate === true
      );
      const synthNode = parentNodes.find(
        (n) => n.type === 'status' && n.meta?.isDelegationSynthesis === true
      );
      const synthRun = synthNode
        ? runtime.listRuns(parent.id).find((r) => r.id === synthNode.runId)
        : null;
      return reports.length === 2 && synthRun?.status === 'completed';
    });

    const parentNodes = runtime.listTreeNodes(parent.id);
    const reports = parentNodes.filter(
      (n) => n.type === 'handover' && n.meta?.workerUpdate === true
    );
    expect(reports).toHaveLength(2);
    for (const r of reports) {
      expect(r.content.trim().length).toBeGreaterThan(20);
      expect(typeof r.meta?.workerTaskId).toBe('string');
      expect(typeof r.meta?.durationMs).toBe('number');
    }

    const synthRun = runtime
      .listRuns(parent.id)
      .find((r) => r.prompt.includes('[All Delegated Workers Completed]'));
    expect(synthRun).toBeDefined();
    expect(synthRun?.prompt).toContain('backend-bug-review');
    expect(synthRun?.prompt).toContain('frontend-bug-review');
  }, 20_000);

  it('dispatches staged fan-out/fan-in DAG ([A || B] -> C) via MCP phasor_delegate_agents and converges upstream reports', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-dag-data-'));
    const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-dag-repo-'));
    fs.writeFileSync(path.join(repoDir, 'README.md'), '# DAG Test\n', 'utf8');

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
      fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
      fs.rmSync(repoDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    });

    const task = runtime.createTask(
      CreateTaskInputSchema.parse({
        title: 'DAG Convergence Task',
        repoPath: repoDir,
        activeAgentId: 'simulator',
        useWorktree: false
      })
    );

    const rpcRes = await app.request('/api/mcp/rpc', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Phasor-Task-Id': task.id
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 21,
        method: 'tools/call',
        params: {
          name: 'phasor_delegate_agents',
          arguments: {
            mode: 'dag',
            summary: 'Parallel audit converging into unified remediation plan',
            rationale: '前后端只读审计独立并行，完成后汇聚产出统一修复方案',
            tasks: [
              {
                id: 'backend',
                agent: 'simulator',
                capability: 'readOnly',
                prompt: 'Inspect backend API handlers'
              },
              {
                id: 'frontend',
                agent: 'simulator',
                capability: 'readOnly',
                prompt: 'Inspect frontend React state'
              },
              {
                id: 'converge',
                agent: 'simulator',
                dependsOn: ['backend', 'frontend'],
                prompt: 'Combine backend and frontend findings into one fix plan'
              }
            ]
          }
        }
      })
    });

    expect(rpcRes.status).toBe(200);
    const rpcJson = (await rpcRes.json()) as {
      result?: { isError?: boolean; content?: Array<{ text: string }> };
    };
    expect(rpcJson.result?.isError).not.toBe(true);
    const payload = JSON.parse(rpcJson.result?.content?.[0]?.text ?? '{}') as {
      ok: boolean;
      mode: string;
      dispatched: Array<{
        runId: string;
        stepId: string;
        stageIndex: number;
        dependsOn: string[];
        status: string;
      }>;
    };

    expect(payload.ok).toBe(true);
    expect(payload.mode).toBe('dag');
    expect(payload.dispatched).toHaveLength(3);
    expect(payload.dispatched.map((d) => d.stageIndex)).toEqual([0, 0, 1]);
    expect(payload.dispatched[2].dependsOn).toEqual(['backend', 'frontend']);
    expect(payload.dispatched[2].status).toBe('queued');

    const [backendStep, frontendStep, convergeStep] = payload.dispatched;

    await waitForCondition(() => {
      const runs = runtime.listRuns(task.id);
      const r1 = runs.find((r) => r.id === backendStep.runId);
      const r2 = runs.find((r) => r.id === frontendStep.runId);
      const r3 = runs.find((r) => r.id === convergeStep.runId);
      const synthNode = runtime
        .listTreeNodes(task.id)
        .find((n) => n.type === 'status' && n.meta?.isDelegationSynthesis === true);
      const synthRun = synthNode ? runs.find((r) => r.id === synthNode.runId) : null;
      return (
        r1?.status === 'completed' &&
        r2?.status === 'completed' &&
        r3?.status === 'completed' &&
        synthRun?.status === 'completed'
      );
    }, 20_000);

    const nodes = runtime.listTreeNodes(task.id);
    const delNodes = nodes.filter((n) => n.type === 'delegation');
    expect(delNodes).toHaveLength(3);
    const convergeNode = delNodes.find((n) => n.runId === convergeStep.runId);
    expect(convergeNode?.meta?.delegationMode).toBe('dag');
    expect(convergeNode?.meta?.delegationStage).toBe(1);
    expect(convergeNode?.meta?.dependsOnStepNumbers).toEqual([1, 2]);
    expect(convergeNode?.meta?.delegationRationale).toBe(
      '前后端只读审计独立并行，完成后汇聚产出统一修复方案'
    );

    const resultNodes = nodes.filter(
      (n) => n.type === 'status' && n.meta?.kind === 'delegation_result'
    );
    expect(resultNodes).toHaveLength(3);
  }, 25_000);

  it('dispatches bounded loop via MCP phasor_delegate_agents, injects critic verdict prompt, and emits loop_verdict status', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-loop-data-'));
    const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-loop-repo-'));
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
      fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
      fs.rmSync(repoDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    });

    const task = runtime.createTask(
      CreateTaskInputSchema.parse({
        title: 'Bounded Loop Delegation Task',
        repoPath: repoDir,
        activeAgentId: 'simulator',
        useWorktree: false
      })
    );

    const rpcRes = await app.request('/api/mcp/rpc', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Phasor-Task-Id': task.id
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: {
          name: 'phasor_delegate_agents',
          arguments: {
            mode: 'loop',
            maxRounds: 2,
            summary: 'Implement and critic-review in a bounded loop',
            rationale: '代码实现后需要对抗审查验证，未通过则回炉修复',
            tasks: [
              { id: 'worker', agent: 'simulator', capability: 'write', prompt: 'Implement parser' },
              {
                id: 'critic',
                agent: 'simulator',
                capability: 'readOnly',
                prompt: 'Review parser and run tests'
              }
            ]
          }
        }
      })
    });

    expect(rpcRes.status).toBe(200);
    const rpcJson = (await rpcRes.json()) as {
      result?: { isError?: boolean; content?: Array<{ text: string }> };
    };
    expect(rpcJson.result?.isError).not.toBe(true);
    const payload = JSON.parse(rpcJson.result?.content?.[0]?.text ?? '{}') as {
      ok: boolean;
      mode: string;
      maxRounds?: number;
      dispatched: Array<{ runId: string; status: string }>;
    };

    expect(payload.ok).toBe(true);
    expect(payload.mode).toBe('loop');
    expect(payload.maxRounds).toBe(2);
    expect(payload.dispatched).toHaveLength(2);
    expect(payload.dispatched[0].status).toBe('running');
    expect(payload.dispatched[1].status).toBe('queued');

    const [workerStep, criticStep] = payload.dispatched;

    await waitForCondition(() => {
      const runs = runtime.listRuns(task.id);
      const r1 = runs.find((r) => r.id === workerStep.runId);
      const r2 = runs.find((r) => r.id === criticStep.runId);
      const verdictNode = runtime
        .listTreeNodes(task.id)
        .find((n) => n.type === 'status' && n.meta?.kind === 'loop_verdict');
      const synthNode = runtime
        .listTreeNodes(task.id)
        .find((n) => n.type === 'status' && n.meta?.isDelegationSynthesis === true);
      const synthRun = synthNode ? runs.find((r) => r.id === synthNode.runId) : null;
      return (
        r1?.status === 'completed' &&
        r2?.status === 'completed' &&
        Boolean(verdictNode) &&
        synthRun?.status === 'completed'
      );
    }, 20_000);

    const nodes = runtime.listTreeNodes(task.id);
    const workerDel = nodes.find((n) => n.type === 'delegation' && n.runId === workerStep.runId);
    const criticDel = nodes.find((n) => n.type === 'delegation' && n.runId === criticStep.runId);
    expect(workerDel?.meta?.delegationMode).toBe('loop');
    expect(workerDel?.meta?.loopRound).toBe(1);
    expect(workerDel?.meta?.loopMaxRounds).toBe(2);
    expect(workerDel?.meta?.loopRole).toBe('worker');
    expect(criticDel?.meta?.loopRole).toBe('critic');

    const criticRun = runtime.listRuns(task.id).find((r) => r.id === criticStep.runId);
    expect(criticRun?.prompt).toContain('VERDICT: PASS');

    const verdictNode = nodes.find((n) => n.type === 'status' && n.meta?.kind === 'loop_verdict');
    expect(verdictNode?.meta?.loopVerdict).toBe('pass');
  }, 25_000);

  it('still wakes parent coordinator for synthesis when a worker sub-topic runs a nested inline delegation', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-nested-worker-data-'));
    const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-nested-worker-repo-'));
    fs.writeFileSync(path.join(repoDir, 'README.md'), '# Nested Worker Wake Test\n', 'utf8');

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
      fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
      fs.rmSync(repoDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    });

    const parent = runtime.createTask(
      CreateTaskInputSchema.parse({
        title: 'Coordinator With Nested Worker Delegation',
        repoPath: repoDir,
        activeAgentId: 'simulator',
        useWorktree: false
      })
    );

    const w1 = runtime.spawnWorkerSubTopic(parent.id, {
      title: 'worker-with-nested-delegation',
      agentId: 'simulator',
      prompt: 'Greet the coordinator',
      autoReportToParent: true,
      autoWakeParent: true
    });
    const w2 = runtime.spawnWorkerSubTopic(parent.id, {
      title: 'worker-plain',
      agentId: 'simulator',
      prompt: 'Greet the coordinator directly',
      autoReportToParent: true,
      autoWakeParent: true
    });

    // Simulate Pi/CodeBuddy edge case: Worker 1 invokes phasor_delegate_agents while its own run is active
    const nestedRpc = await app.request('/api/mcp/rpc', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Phasor-Task-Id': w1.worker.id
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 77,
        method: 'tools/call',
        params: {
          name: 'phasor_delegate_agents',
          arguments: {
            mode: 'parallel',
            summary: 'Nested helper inside worker 1',
            tasks: [
              {
                agent: 'simulator',
                capability: 'readOnly',
                ref: 'nested-helper',
                prompt: 'Quick nested confirmation'
              }
            ]
          }
        }
      })
    });
    expect(nestedRpc.status).toBe(200);

    await waitForCondition(() => {
      const parentNodes = runtime.listTreeNodes(parent.id);
      const reports = parentNodes.filter(
        (n) => n.type === 'handover' && n.meta?.workerUpdate === true
      );
      const synthNode = parentNodes.find(
        (n) => n.type === 'status' && n.meta?.isDelegationSynthesis === true
      );
      const synthRun = synthNode
        ? runtime.listRuns(parent.id).find((r) => r.id === synthNode.runId)
        : null;
      return reports.length === 2 && synthRun?.status === 'completed';
    }, 25_000);

    const parentNodes = runtime.listTreeNodes(parent.id);
    const reports = parentNodes.filter(
      (n) => n.type === 'handover' && n.meta?.workerUpdate === true
    );
    expect(reports).toHaveLength(2);
    const worker1Runs = runtime.listRuns(w1.worker.id);
    expect(worker1Runs.every((r) => r.status === 'completed')).toBe(true);
    const synthRun = runtime
      .listRuns(parent.id)
      .find((r) => r.prompt.includes('[All Delegated Workers Completed]'));
    expect(synthRun?.status).toBe('completed');
    expect(synthRun?.prompt).toContain('worker-with-nested-delegation');
    expect(synthRun?.prompt).toContain('worker-plain');
    expect(w2.worker.id).toBeTruthy();
  }, 30_000);
});
