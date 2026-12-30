import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { PhasorRuntime } from '../runtime.js';
import { handleMcpJsonRpc } from '../services/mcp-server.js';

const tempDirs: string[] = [];

function createTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function createTempGitRepo(): string {
  const dir = createTempDir('phasor-sup-repo-');
  execFileSync('git', ['init', '-b', 'main'], { cwd: dir, stdio: 'pipe' });
  execFileSync('git', ['config', 'user.email', 'test@phasor.local'], { cwd: dir, stdio: 'pipe' });
  execFileSync('git', ['config', 'user.name', 'Phasor Test'], { cwd: dir, stdio: 'pipe' });
  fs.writeFileSync(path.join(dir, 'README.md'), '# Supervisor Test Repo\n', 'utf8');
  execFileSync('git', ['add', '-A'], { cwd: dir, stdio: 'pipe' });
  execFileSync('git', ['commit', '-m', 'chore: initial commit'], { cwd: dir, stdio: 'pipe' });
  return dir;
}

async function waitForCondition(
  predicate: () => boolean,
  timeoutMs = 15_000,
  intervalMs = 50
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error(`Timed out after ${timeoutMs}ms waiting for supervisor condition`);
}

function parseMcpResult(res: Awaited<ReturnType<typeof handleMcpJsonRpc>>) {
  const result = (res?.result ?? {}) as { content?: Array<{ text?: string }>; isError?: boolean };
  expect(result.isError).not.toBe(true);
  return JSON.parse(result.content?.[0]?.text ?? '{}');
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // Ignore transient Windows file handle release timing
      }
    }
  }
});

describe('Autonomous Supervisor End-to-End Loop', () => {
  it('supports multi-wave dispatch -> real diff inspection -> revision rework with auto re-wake -> git branch merge -> next wave until all tasks complete', async () => {
    const dataDir = createTempDir('phasor-sup-data-');
    const repoDir = createTempGitRepo();
    const runtime = new PhasorRuntime(dataDir);

    try {
      const parent = runtime.createTask({
        title: '自主监督全链路重构',
        description: '先改后端 API，验收合并后再改前端 UI',
        repoPath: repoDir,
        useWorktree: false,
        kind: 'task',
        activeAgentId: 'simulator',
        activeProfileId: null,
        activeModel: 'sim-standard',
        executionMode: 'full-auto',
        reasoningEffort: 'medium',
        previewUrl: null
      });

      // 1. Register a 2-wave DAG via MCP phasor_supervisor_plan
      const planRes = parseMcpResult(
        await handleMcpJsonRpc(
          runtime,
          {
            jsonrpc: '2.0',
            id: 1,
            method: 'tools/call',
            params: {
              name: 'phasor_supervisor_plan',
              arguments: {
                goal: '完成 API 与 UI 两阶段改造并逐一验收合并',
                maxCycles: 8,
                maxRevisionsPerItem: 1,
                items: [
                  { id: 'api', title: '实现后端鉴权 API', worktreeMode: 'isolated' },
                  {
                    id: 'ui',
                    title: '对接前端登录页',
                    dependsOn: ['api'],
                    worktreeMode: 'isolated'
                  }
                ]
              }
            }
          },
          { taskId: parent.id }
        )
      );
      expect(planRes.state.enabled).toBe(true);
      expect(planRes.readyItemIds).toEqual(['api']);

      // 2. Dispatch Wave 1 (`api`) into an isolated Git Worktree
      const spawnApi = parseMcpResult(
        await handleMcpJsonRpc(
          runtime,
          {
            jsonrpc: '2.0',
            id: 2,
            method: 'tools/call',
            params: {
              name: 'phasor_spawn_worker',
              arguments: {
                parentTaskId: parent.id,
                planItemId: 'api',
                title: '实现后端鉴权 API',
                agentId: 'simulator',
                worktreeMode: 'isolated',
                prompt: '实现 src/api-auth.ts 并返回改动摘要'
              }
            }
          },
          { taskId: parent.id }
        )
      );
      const apiWorkerId = spawnApi.workerTaskId as string;
      expect(apiWorkerId).toBeTruthy();
      expect(spawnApi.worktreeMode).toBe('isolated');

      // Wait for worker completion AND automatic Cycle 1 supervisor wake on parent!
      await waitForCondition(() => {
        const parentRuns = runtime.listRuns(parent.id);
        const curParent = runtime.getTask(parent.id);
        return (
          curParent?.supervisorState?.cycleCount === 1 &&
          parentRuns.length >= 1 &&
          parentRuns.every((r) => r.status === 'completed')
        );
      });

      const cycle1Prompt = runtime.listRuns(parent.id)[0].prompt;
      expect(cycle1Prompt).toContain('[Autonomous Supervisor Wake — Cycle 1/8]');
      expect(cycle1Prompt).toContain('Inspect -> Revise or Merge -> Dispatch Next Wave');
      expect(cycle1Prompt).toContain(apiWorkerId);
      expect(
        runtime.getTask(parent.id)?.supervisorState?.items.find((i) => i.id === 'api')?.status
      ).toBe('reviewing');

      // 3. Simulate worker writing a real file inside its isolated worktree & inspect via MCP phasor_get_worker_diff
      const apiWorkerTask = runtime.getTask(apiWorkerId)!;
      fs.mkdirSync(path.join(apiWorkerTask.worktreePath, 'src'), { recursive: true });
      fs.writeFileSync(
        path.join(apiWorkerTask.worktreePath, 'src', 'api-auth.ts'),
        'export const authV1 = true;\n',
        'utf8'
      );
      execFileSync('git', ['add', '-A'], { cwd: apiWorkerTask.worktreePath, stdio: 'pipe' });
      execFileSync('git', ['commit', '-m', 'feat: add api auth'], {
        cwd: apiWorkerTask.worktreePath,
        stdio: 'pipe'
      });

      const diffRes = parseMcpResult(
        await handleMcpJsonRpc(
          runtime,
          {
            jsonrpc: '2.0',
            id: 3,
            method: 'tools/call',
            params: {
              name: 'phasor_get_worker_diff',
              arguments: { workerTaskId: apiWorkerId }
            }
          },
          { taskId: parent.id }
        )
      );
      expect(diffRes.changedFiles).toContain('src/api-auth.ts');
      expect(diffRes.diffPatch).toContain('authV1 = true');
      expect(diffRes.planItemId).toBe('api');

      // 4. Send revision feedback back to the SAME worker via MCP phasor_revise_worker -> verifies auto re-wake (Cycle 2)!
      const revise1 = parseMcpResult(
        await handleMcpJsonRpc(
          runtime,
          {
            jsonrpc: '2.0',
            id: 4,
            method: 'tools/call',
            params: {
              name: 'phasor_revise_worker',
              arguments: {
                workerTaskId: apiWorkerId,
                feedback: '请补充 token 过期校验并导出 authV2'
              }
            }
          },
          { taskId: parent.id }
        )
      );
      expect(revise1.revised).toBe(true);
      expect(revise1.revisionCount).toBe(1);

      await waitForCondition(() => {
        const parentRuns = runtime.listRuns(parent.id);
        const curParent = runtime.getTask(parent.id);
        return (
          curParent?.supervisorState?.cycleCount === 2 &&
          parentRuns.length >= 2 &&
          parentRuns.every((r) => r.status === 'completed')
        );
      });

      const cycle2Prompt = runtime.listRuns(parent.id)[1].prompt;
      expect(cycle2Prompt).toContain('[Autonomous Supervisor Wake — Cycle 2/8]');
      expect(cycle2Prompt).toContain('revision: 1/1');

      // Verify maxRevisions circuit-breaker triggers cleanly on 2nd revision attempt (maxRevisionsPerItem=1)
      const reviseBlocked = parseMcpResult(
        await handleMcpJsonRpc(
          runtime,
          {
            jsonrpc: '2.0',
            id: 5,
            method: 'tools/call',
            params: {
              name: 'phasor_revise_worker',
              arguments: {
                workerTaskId: apiWorkerId,
                feedback: '再来一次返工'
              }
            }
          },
          { taskId: parent.id }
        )
      );
      expect(reviseBlocked.revised).toBe(false);
      expect(reviseBlocked.limitReached).toBe(true);

      // 5. Accept & merge `api` isolated branch into parent branch via MCP phasor_merge_worker
      const mergeApi = parseMcpResult(
        await handleMcpJsonRpc(
          runtime,
          {
            jsonrpc: '2.0',
            id: 6,
            method: 'tools/call',
            params: {
              name: 'phasor_merge_worker',
              arguments: {
                workerTaskId: apiWorkerId,
                note: 'Diff 与校验通过，合入主干',
                archiveWorker: true
              }
            }
          },
          { taskId: parent.id }
        )
      );
      expect(mergeApi.merged).toBe(true);
      expect(mergeApi.planItemId).toBe('api');
      expect(fs.existsSync(path.join(repoDir, 'src', 'api-auth.ts'))).toBe(true);
      expect(runtime.getTask(apiWorkerId)?.archived).toBe(true);

      // `ui` is now READY!
      const snapAfterApi = runtime.getSupervisorSnapshot(parent.id);
      expect(snapAfterApi?.readyItemIds).toEqual(['ui']);

      // 6. Dispatch Wave 2 (`ui`) -> verifies incremental wake (Cycle 3) includes ONLY `ui`, NOT already-merged `api`!
      const spawnUi = parseMcpResult(
        await handleMcpJsonRpc(
          runtime,
          {
            jsonrpc: '2.0',
            id: 7,
            method: 'tools/call',
            params: {
              name: 'phasor_spawn_worker',
              arguments: {
                parentTaskId: parent.id,
                planItemId: 'ui',
                title: '对接前端登录页',
                agentId: 'simulator',
                worktreeMode: 'isolated',
                prompt: '基于 api-auth.ts 完成登录页接入'
              }
            }
          },
          { taskId: parent.id }
        )
      );
      const uiWorkerId = spawnUi.workerTaskId as string;

      await waitForCondition(() => {
        const parentRuns = runtime.listRuns(parent.id);
        const curParent = runtime.getTask(parent.id);
        return (
          curParent?.supervisorState?.cycleCount === 3 &&
          parentRuns.length >= 3 &&
          parentRuns.every((r) => r.status === 'completed')
        );
      });

      const cycle3Prompt = runtime.listRuns(parent.id)[2].prompt;
      expect(cycle3Prompt).toContain('[Autonomous Supervisor Wake — Cycle 3/8]');
      expect(cycle3Prompt).toContain(`workerTaskId: ${uiWorkerId}`);
      expect(cycle3Prompt).not.toContain(`### Worker Completed: 实现后端鉴权 API`);

      // Merge Wave 2 -> entire Autonomous Supervisor goal finishes cleanly!
      const mergeUi = parseMcpResult(
        await handleMcpJsonRpc(
          runtime,
          {
            jsonrpc: '2.0',
            id: 8,
            method: 'tools/call',
            params: {
              name: 'phasor_merge_worker',
              arguments: { workerTaskId: uiWorkerId, archiveWorker: true }
            }
          },
          { taskId: parent.id }
        )
      );
      expect(mergeUi.merged).toBe(true);
      expect(mergeUi.progress?.allDone).toBe(true);
      expect(runtime.getTask(parent.id)?.supervisorState?.status).toBe('completed');
    } finally {
      runtime.dispose();
    }
  }, 60_000);

  it('pauses automatic wakes while status is paused and immediately resumes queued inspection on resume', async () => {
    const dataDir = createTempDir('phasor-sup-pause-data-');
    const repoDir = createTempGitRepo();
    const runtime = new PhasorRuntime(dataDir);

    try {
      const parent = runtime.createTask({
        title: '暂停与恢复监督测试',
        description: '',
        repoPath: repoDir,
        useWorktree: false,
        kind: 'task',
        activeAgentId: 'simulator',
        activeProfileId: null,
        activeModel: 'sim-standard',
        executionMode: 'full-auto',
        reasoningEffort: 'medium',
        previewUrl: null
      });

      runtime.updateSupervisorPlan(parent.id, {
        goal: '测试暂停恢复',
        items: [{ id: 'step1', title: '子任务一', worktreeMode: 'shared_parent' }]
      });
      runtime.configureSupervisor(parent.id, { status: 'paused' });

      const { worker } = runtime.spawnWorkerSubTopic(parent.id, {
        title: '子任务一',
        agentId: 'simulator',
        prompt: '完成子任务一',
        planItemId: 'step1',
        worktreeMode: 'shared_parent'
      });

      await waitForCondition(() =>
        runtime.listRuns(worker.id).every((r) => r.status === 'completed')
      );
      await new Promise((r) => setTimeout(r, 200));

      // While paused, worker report is persisted in pendingReportWorkerIds and parent is NOT woken
      expect(runtime.listRuns(parent.id)).toHaveLength(0);
      expect(runtime.getTask(parent.id)?.supervisorState?.pendingReportWorkerIds).toContain(
        worker.id
      );

      // Resuming immediately wakes parent to inspect the queued completed worker!
      runtime.configureSupervisor(parent.id, { status: 'running' });
      await waitForCondition(() => {
        const runs = runtime.listRuns(parent.id);
        return runs.length === 1 && runs[0].status === 'completed';
      });
      expect(runtime.getTask(parent.id)?.supervisorState?.cycleCount).toBe(1);
    } finally {
      runtime.dispose();
    }
  }, 30_000);
});
