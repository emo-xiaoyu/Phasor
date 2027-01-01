import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { PhasorRuntime } from '../runtime.js';
import { PHASOR_MCP_TOOLS, handleMcpJsonRpc } from '../services/mcp-server.js';

const tempDirs: string[] = [];

function createTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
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
  throw new Error('Timed out waiting for P0 orchestration condition');
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // Ignore Windows temp handle timing
      }
    }
  }
});

async function listToolsFor(
  runtime: PhasorRuntime,
  ctx?: { taskId?: string; runId?: string }
): Promise<string[]> {
  const res = await handleMcpJsonRpc(
    runtime,
    { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} },
    ctx
  );
  const tools = ((res?.result as { tools?: Array<{ name: string }> } | undefined)?.tools ?? []).map(
    (t) => t.name
  );
  return tools;
}

describe('P0 Orchestration Core Optimizations: MCP Tool Pruning & Shared Workspace Brief', () => {
  it('dynamically prunes MCP tools/list by feature gates, group-chat role, delegation child role, and readOnly capability while keeping unscoped catalog intact', async () => {
    const dataDir = createTempDir('phasor-p0-data-');
    const repoDir = createTempDir('phasor-p0-repo-');
    fs.writeFileSync(
      path.join(repoDir, 'package.json'),
      JSON.stringify({ name: 'p0-repo', scripts: { test: 'vitest', build: 'tsc' } }),
      'utf8'
    );
    fs.mkdirSync(path.join(repoDir, 'packages', 'api'), { recursive: true });

    const runtime = new PhasorRuntime(dataDir);

    try {
      // 1. Unscoped catalog call returns 100% of registered tools
      const unscoped = await listToolsFor(runtime);
      expect(unscoped.length).toBe(PHASOR_MCP_TOOLS.length);

      // 2. Normal root task (computerUse disabled by default): hides phasor_computer_* and group-only tools
      const rootTask = runtime.createTask({
        title: '主控编排任务',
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
      const rootTools = await listToolsFor(runtime, { taskId: rootTask.id });
      expect(rootTools).toContain('phasor_delegate_agents');
      expect(rootTools).toContain('phasor_supervisor_plan');
      expect(rootTools).toContain('phasor_spawn_worker');
      expect(rootTools.some((n) => n.startsWith('phasor_computer_'))).toBe(false);
      expect(rootTools).not.toContain('phasor_claim_group_task');
      expect(rootTools).not.toContain('phasor_group_search_history');

      // 3. Inline delegated readOnly child worker: physically hides nested orchestration & mutating tools
      //    AND automatically injects [Phasor Shared Workspace Brief]!
      const dispatched = runtime.delegateAgentsFromMcp({
        taskId: rootTask.id,
        mode: 'parallel',
        rationale: 'Audit backend API and docs read-only',
        tasks: [
          {
            agent: 'simulator',
            capability: 'readOnly',
            prompt: '审查 packages/api 模块'
          },
          {
            agent: 'simulator',
            capability: 'readOnly',
            prompt: '核对 package.json 脚本配置'
          }
        ]
      });
      const childRunId = dispatched.dispatched[0].runId;
      const secondChildRunId = dispatched.dispatched[1].runId;
      const childTools = await listToolsFor(runtime, {
        taskId: rootTask.id,
        runId: childRunId
      });
      expect(childTools).not.toContain('phasor_delegate_agents');
      expect(childTools).not.toContain('phasor_spawn_worker');
      expect(childTools).not.toContain('phasor_supervisor_plan');
      expect(childTools).not.toContain('phasor_create_task');
      expect(childTools).not.toContain('phasor_update_checklist');
      expect(childTools).not.toContain('phasor_browser_click');
      expect(childTools).toContain('phasor_get_task_context');
      expect(childTools).toContain('phasor_browser_snapshot');
      expect(childTools).toContain('phasor_web_search');

      await waitForCondition(() => {
        const runs = runtime.listRuns(rootTask.id);
        return runs.length >= 3 && runs.every((r) => r.status === 'completed');
      });

      const childRun = runtime.getRun(childRunId)!;
      const secondChildRun = runtime.getRun(secondChildRunId)!;
      expect(childRun.prompt).toContain('[Phasor Shared Workspace Brief]');
      expect(childRun.prompt).toContain('p0-repo');
      expect(childRun.prompt).toContain('packages/api');
      expect(secondChildRun.prompt).toContain('[Phasor Shared Workspace Brief]');

      // 4. Agent Group Chat: hides nested delegation/sub-topic tools; banter turn prunes down by >85%!
      const groupTask = runtime.createTask({
        title: '群聊工具裁剪测试',
        description: '',
        repoPath: repoDir,
        useWorktree: false,
        kind: 'session',
        activeAgentId: 'simulator',
        activeProfileId: null,
        activeModel: 'sim-standard',
        executionMode: 'full-auto',
        reasoningEffort: 'medium',
        previewUrl: null,
        groupConfig: {
          enabled: true,
          roundMode: 'parallel_burst',
          banterMode: 'all_chime_in',
          depthMode: 'concise',
          systemPrompt: '',
          rotationCursor: 0,
          readCursors: {},
          members: [
            {
              id: 'm-1',
              agentId: 'simulator',
              profileId: null,
              model: 'sim-standard',
              reasoningEffort: 'medium',
              name: 'Alpha',
              handle: 'alpha',
              roleSummary: '架构',
              enabled: true
            },
            {
              id: 'm-2',
              agentId: 'simulator',
              profileId: null,
              model: 'sim-standard',
              reasoningEffort: 'medium',
              name: 'Beta',
              handle: 'beta',
              roleSummary: '测试',
              enabled: true
            }
          ]
        }
      });

      runtime.startRun(groupTask.id, { prompt: '@alpha 评估一下接口缓存' });
      await waitForCondition(() => {
        const runs = runtime.listRuns(groupTask.id);
        return (
          runs.length >= 2 &&
          runs.every((r) => r.status === 'completed') &&
          runtime.getAgentGroupPresence(groupTask.id).phase === 'idle'
        );
      });

      const groupRuns = runtime.listRuns(groupTask.id);
      const primaryRun = groupRuns.find((r) => r.groupTurnRole === 'primary')!;
      const banterRun = groupRuns.find((r) => r.groupTurnRole === 'banter')!;
      expect(primaryRun).toBeDefined();
      expect(banterRun).toBeDefined();

      const primaryTools = await listToolsFor(runtime, {
        taskId: groupTask.id,
        runId: primaryRun.id
      });
      expect(primaryTools).toContain('phasor_claim_group_task');
      expect(primaryTools).toContain('phasor_group_search_history');
      expect(primaryTools).not.toContain('phasor_delegate_agents');
      expect(primaryTools).not.toContain('phasor_spawn_worker');
      expect(primaryTools).not.toContain('phasor_supervisor_plan');

      const banterTools = await listToolsFor(runtime, {
        taskId: groupTask.id,
        runId: banterRun.id
      });
      expect(banterTools.length).toBeLessThanOrEqual(10);
      expect(banterTools).toContain('phasor_group_search_history');
      expect(banterTools).not.toContain('phasor_claim_group_task');
      expect(banterTools.some((n) => n.startsWith('phasor_browser_'))).toBe(false);
    } finally {
      runtime.dispose();
    }
  }, 30_000);
});
