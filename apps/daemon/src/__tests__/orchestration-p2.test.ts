import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CreateTaskInputSchema } from '@phasor/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import { PhasorRuntime } from '../runtime.js';
import { createDaemonApp } from '../server.js';
import { TerminalManager } from '../terminal.js';

const cleanups: Array<() => void> = [];

afterEach(() => {
  while (cleanups.length > 0) {
    try {
      cleanups.pop()?.();
    } catch {
      // Ignore Windows temp directory cleanup timing
    }
  }
});

async function waitForCondition(
  predicate: () => boolean,
  timeoutMs = 20_000,
  intervalMs = 50
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error('Timed out waiting for P2 orchestration condition');
}

describe('P2 Orchestration Core: Persistent DAG Stage Resume & Parallel Write Ephemeral Worktrees', () => {
  it('persists multi-stage DAG delegation batches to disk, survives daemon restart mid-DAG, and resumes from the interrupted stage without re-running completed Stage 0 runs', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-p2-dag-data-'));
    const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-p2-dag-repo-'));

    let runtime1: PhasorRuntime | null = new PhasorRuntime(dataDir);
    cleanups.push(() => {
      runtime1?.dispose();
      fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
      fs.rmSync(repoDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    });

    const task = runtime1.createTask(
      CreateTaskInputSchema.parse({
        title: 'P2 Persistent DAG Stage Resume',
        repoPath: repoDir,
        activeAgentId: 'simulator',
        useWorktree: false
      })
    );

    const dispatched = runtime1.delegateAgentsFromMcp({
      taskId: task.id,
      mode: 'dag',
      summary: 'Stage 0 parallel research -> Stage 1 converged implementation',
      tasks: [
        {
          id: 'audit-a',
          agent: 'simulator',
          capability: 'readOnly',
          prompt: '审计模块 A 接口'
        },
        {
          id: 'audit-b',
          agent: 'simulator',
          capability: 'readOnly',
          prompt: '审计模块 B 接口'
        },
        {
          id: 'impl-c',
          agent: 'simulator',
          dependsOn: ['audit-a', 'audit-b'],
          capability: 'write',
          prompt: '汇聚 A 和 B 结论完成改造'
        }
      ]
    });

    const batchId = dispatched.batchId!;
    expect(batchId).toBeTruthy();
    const stage0RunA = dispatched.dispatched[0].runId;
    const stage0RunB = dispatched.dispatched[1].runId;
    const stage1RunC = dispatched.dispatched[2].runId;

    // Wait until Stage 0 (audit-a & audit-b) completes AND Stage 1 (impl-c) enters running state
    await waitForCondition(() => {
      const rA = runtime1!.getRun(stage0RunA);
      const rB = runtime1!.getRun(stage0RunB);
      const rC = runtime1!.getRun(stage1RunC);
      return rA?.status === 'completed' && rB?.status === 'completed' && rC?.status === 'running';
    });

    // Simulate daemon shutdown / crash while Stage 1 (impl-c) is running!
    runtime1.dispose();
    runtime1 = null;

    // Boot a brand-new daemon instance over the same dataDir
    const runtime2 = new PhasorRuntime(dataDir);
    const terminals2 = new TerminalManager();
    const app2 = createDaemonApp({
      runtime: runtime2,
      terminals: terminals2,
      host: '127.0.0.1',
      port: 4318,
      dataDir
    });
    cleanups.push(() => {
      terminals2.closeAll();
      runtime2.dispose();
    });

    // Verify orphaned Stage 1 run was marked cancelled while persisted DAG state was rehydrated as 'interrupted'
    expect(runtime2.getRun(stage0RunA)?.status).toBe('completed');
    expect(runtime2.getRun(stage0RunB)?.status).toBe('completed');
    expect(runtime2.getRun(stage1RunC)?.status).toBe('cancelled');

    const listRes = await app2.request(`/api/tasks/${task.id}/delegation-batches`);
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      batches: Array<{
        batchId: string;
        status: string;
        completedOrSkippedStepIds: string[];
        interruptedRunIds: string[];
      }>;
    };
    expect(listBody.batches).toHaveLength(1);
    expect(listBody.batches[0].batchId).toBe(batchId);
    expect(listBody.batches[0].status).toBe('interrupted');
    expect(listBody.batches[0].completedOrSkippedStepIds).toEqual(
      expect.arrayContaining(['audit-a', 'audit-b'])
    );
    expect(listBody.batches[0].interruptedRunIds).toContain(stage1RunC);

    const stage0NodeCountBeforeResume = runtime2
      .listTreeNodes(task.id)
      .filter((n) => n.runId === stage0RunA || n.runId === stage0RunB).length;

    // Resume from interrupted Stage 1 via REST endpoint
    const resumeRes = await app2.request(`/api/delegation-batches/${batchId}/resume`, {
      method: 'POST'
    });
    expect(resumeRes.status).toBe(200);
    const resumeBody = (await resumeRes.json()) as {
      ok: boolean;
      resumedRunIds: string[];
    };
    expect(resumeBody.ok).toBe(true);
    expect(resumeBody.resumedRunIds).toEqual([stage1RunC]);

    // Wait for Stage 1 (impl-c) AND automatic coordinator synthesis to complete
    await waitForCondition(() => {
      const allRuns = runtime2.listRuns(task.id);
      const cDone = runtime2.getRun(stage1RunC)?.status === 'completed';
      const synthesisDone = allRuns.some(
        (r) =>
          r.id !== stage0RunA &&
          r.id !== stage0RunB &&
          r.id !== stage1RunC &&
          r.status === 'completed' &&
          r.prompt.includes('你是当前主会话的总控 Agent')
      );
      return Boolean(cDone && synthesisDone);
    });

    // Stage 0 runs were NOT re-run, Stage 1 received persisted upstream context from Stage 0, and completed batch was cleaned
    const stage0NodeCountAfterResume = runtime2
      .listTreeNodes(task.id)
      .filter((n) => n.runId === stage0RunA || n.runId === stage0RunB).length;
    expect(stage0NodeCountAfterResume).toBe(stage0NodeCountBeforeResume);

    const resumedStage1Run = runtime2.getRun(stage1RunC)!;
    expect(resumedStage1Run.prompt).toContain('前序依赖智能体产出（共 2 项汇聚）');
    expect(resumedStage1Run.prompt).toContain('审计模块 A 接口');
    expect(resumedStage1Run.prompt).toContain('审计模块 B 接口');
    expect(runtime2.listTaskDelegationBatches(task.id)).toHaveLength(0);
  }, 30_000);

  it('automatically provisions isolated ephemeral worktrees when >= 2 concurrent write steps run in a Git repo and converges attributed deliverables cleanly', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-p2-ephem-data-'));
    const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-p2-ephem-repo-'));

    execFileSync('git', ['init', '-q'], { cwd: repoDir, windowsHide: true });
    execFileSync('git', ['config', 'user.name', 'Phasor Test'], {
      cwd: repoDir,
      windowsHide: true
    });
    execFileSync('git', ['config', 'user.email', 'test@phasor.local'], {
      cwd: repoDir,
      windowsHide: true
    });
    execFileSync('git', ['config', 'commit.gpgsign', 'false'], { cwd: repoDir, windowsHide: true });
    fs.writeFileSync(path.join(repoDir, 'README.md'), '# Phasor Repo\n', 'utf8');
    execFileSync('git', ['add', '-A'], { cwd: repoDir, windowsHide: true });
    execFileSync('git', ['commit', '-qm', 'initial commit'], { cwd: repoDir, windowsHide: true });

    const runtime = new PhasorRuntime(dataDir);
    cleanups.push(() => {
      runtime.dispose();
      fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
      fs.rmSync(repoDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    });

    const task = runtime.createTask(
      CreateTaskInputSchema.parse({
        title: 'P2 Parallel Ephemeral Write Convergence',
        repoPath: repoDir,
        activeAgentId: 'simulator',
        useWorktree: false
      })
    );

    const dispatched = runtime.delegateAgentsFromMcp({
      taskId: task.id,
      mode: 'parallel',
      summary: 'Two concurrent write workers in isolated ephemeral worktrees',
      tasks: [
        {
          id: 'writer-1',
          agent: 'simulator',
          capability: 'write',
          prompt: '生成模块一交付物'
        },
        {
          id: 'writer-2',
          agent: 'simulator',
          capability: 'write',
          prompt: '生成模块二交付物'
        }
      ]
    });

    const w1RunId = dispatched.dispatched[0].runId;
    const w2RunId = dispatched.dispatched[1].runId;

    await waitForCondition(() => {
      const runs = runtime.listRuns(task.id);
      return (
        runs.length >= 3 &&
        runs.every((r) => r.status === 'completed')
      );
    });

    const nodes = runtime.listTreeNodes(task.id);
    const delNodes = nodes.filter(
      (n) => n.type === 'delegation' && (n.runId === w1RunId || n.runId === w2RunId)
    );
    expect(delNodes).toHaveLength(2);
    expect(delNodes.every((n) => n.meta?.isolatedEphemeralWorktree === true)).toBe(true);

    const convNodes = nodes.filter(
      (n) => n.type === 'status' && n.meta?.kind === 'ephemeral_worktree_converged'
    );
    expect(convNodes).toHaveLength(2);
    expect(convNodes.every((n) => n.meta?.mergeStatus === 'clean')).toBe(true);

    // Both parallel deliverables (plus coordinator synthesis deliverable) converged cleanly into repoDir/.phasor-deliverables
    const deliverablesDir = path.join(repoDir, '.phasor-deliverables');
    expect(fs.existsSync(deliverablesDir)).toBe(true);
    const deliverableFiles = fs.readdirSync(deliverablesDir).filter((f) => f.endsWith('.md'));
    expect(deliverableFiles).toHaveLength(3);
    const combinedDeliverableContents = deliverableFiles
      .map((f) => fs.readFileSync(path.join(deliverablesDir, f), 'utf8'))
      .join('\n---\n');
    expect(combinedDeliverableContents).toContain('生成模块一交付物');
    expect(combinedDeliverableContents).toContain('生成模块二交付物');

    // Coordinator synthesis received attributed file summaries for both isolated writers
    const synthesisRun = runtime
      .listRuns(task.id)
      .find((r) => r.prompt.includes('你是当前主会话的总控 Agent'))!;
    expect(synthesisRun.prompt).toContain('隔离工作树三路归并');

    // Ephemeral worktree folder has zero leftover directories
    const ephemeralRoot = path.join(dataDir, 'worktrees', 'ephemeral');
    const leftoverDirs = fs.existsSync(ephemeralRoot) ? fs.readdirSync(ephemeralRoot) : [];
    expect(leftoverDirs).toHaveLength(0);
  }, 30_000);
});
