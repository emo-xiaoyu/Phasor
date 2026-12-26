import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { type AgentDetection, DEFAULT_SETTINGS } from '@phasor/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import { PhasorRuntime } from '../runtime.js';
import { createDaemonApp } from '../server.js';
import {
  buildOrchestrationGuide,
  inspectOrchestrationStatus,
  installOrchestrationSkills,
  ORCHESTRATION_SKILL_VERSION
} from '../services/orchestration.js';
import { TerminalManager } from '../terminal.js';

const cleanups: Array<() => void> = [];

afterEach(() => {
  while (cleanups.length > 0) {
    try {
      cleanups.pop()?.();
    } catch {
      // Ignore Windows file lock cleanup race in tests
    }
  }
});

function createTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  cleanups.push(() => {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    } catch {
      // Ignore cleanup race
    }
  });
  return dir;
}

function makeMockAgent(
  id: string,
  label: string,
  available: boolean,
  authStatus: AgentDetection['authStatus']
): AgentDetection {
  return {
    id,
    label,
    available,
    authStatus
  } as AgentDetection;
}

const mockAgents: AgentDetection[] = [
  makeMockAgent('claude', 'Claude Code', true, 'ready'),
  makeMockAgent('codex', 'Codex CLI', true, 'ready'),
  makeMockAgent('gemini', 'Gemini CLI', false, 'not_installed')
];

describe('Phasor Multi-Agent Orchestration Service', () => {
  it('inspects and installs orchestration skill stubs across isolated home targets', () => {
    const fakeHome = createTempDir('phasor-orch-home-');

    const before = inspectOrchestrationStatus({
      homeDir: fakeHome,
      detectedAgents: mockAgents,
      settings: DEFAULT_SETTINGS.orchestration
    });

    // Always-detected (agents-shared, phasor-builtin) + available (claude, codex)
    expect(before.detectedCount).toBe(4);
    expect(before.installedCount).toBe(0);
    expect(before.upToDateCount).toBe(0);

    // Install only a single selected target first
    const partial = installOrchestrationSkills({
      homeDir: fakeHome,
      detectedAgents: mockAgents,
      settings: DEFAULT_SETTINGS.orchestration,
      targetIds: ['claude']
    });
    expect(partial.installedCount).toBe(1);
    expect(partial.upToDateCount).toBe(1);

    const claudeTarget = partial.targets.find((t) => t.id === 'claude');
    expect(claudeTarget?.installed).toBe(true);
    expect(claudeTarget?.upToDate).toBe(true);
    expect(fs.readFileSync(claudeTarget!.skillFilePath, 'utf8')).toContain(
      ORCHESTRATION_SKILL_VERSION
    );

    // Overwrite claude skill with outdated content and verify upToDate detects drift
    fs.writeFileSync(claudeTarget!.skillFilePath, '# outdated skill\n', 'utf8');
    const drifted = inspectOrchestrationStatus({
      homeDir: fakeHome,
      detectedAgents: mockAgents,
      settings: DEFAULT_SETTINGS.orchestration
    });
    expect(drifted.installedCount).toBe(1);
    expect(drifted.upToDateCount).toBe(0);

    // Install all detected targets
    const afterAll = installOrchestrationSkills({
      homeDir: fakeHome,
      detectedAgents: mockAgents,
      settings: DEFAULT_SETTINGS.orchestration
    });
    expect(afterAll.detectedCount).toBe(4);
    expect(afterAll.installedCount).toBe(4);
    expect(afterAll.upToDateCount).toBe(4);
  });

  it('builds a live orchestration guide reflecting maxWorkerDepth and available agents', () => {
    const guide = buildOrchestrationGuide({
      daemonUrl: 'http://127.0.0.1:4318',
      settings: {
        ...DEFAULT_SETTINGS.orchestration,
        maxWorkerDepth: 2,
        autoReportToParent: true,
        autoWakeCoordinator: false
      },
      availableAgents: mockAgents
    });

    expect(guide).toContain(ORCHESTRATION_SKILL_VERSION);
    expect(guide).toContain('Max worker nesting depth: `2`');
    expect(guide).toContain('`claude` (Claude Code)');
    expect(guide).toContain('`codex` (Codex CLI)');
    expect(guide).not.toContain('`gemini` (Gemini CLI)');
    expect(guide).toContain('Auto-wake coordinator when all parallel workers finish: `false`');
  });

  it('enforces maxWorkerDepth and serves orchestration HTTP & MCP endpoints', async () => {
    const dataDir = createTempDir('phasor-orch-data-');
    const repoDir = createTempDir('phasor-orch-repo-');
    fs.writeFileSync(path.join(repoDir, 'README.md'), '# Orchestration Test\n', 'utf8');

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
    });

    // Restrict nesting depth to 1 so root (depth 0) can spawn worker (depth 1),
    // but depth 1 cannot spawn depth 2.
    runtime.updateSettings({
      orchestration: {
        ...DEFAULT_SETTINGS.orchestration,
        maxWorkerDepth: 1,
        autoWakeCoordinator: false
      }
    });

    // 1. Live guide HTTP endpoint
    const guideRes = await app.request('/api/orchestration/guide');
    expect(guideRes.status).toBe(200);
    const guideText = await guideRes.text();
    expect(guideText).toContain('Max worker nesting depth: `1`');

    // 2. MCP phasor_get_orchestration_guide tool
    const mcpRes = await app.request('/api/mcp/rpc', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 42,
        method: 'tools/call',
        params: {
          name: 'phasor_get_orchestration_guide',
          arguments: {}
        }
      })
    });
    expect(mcpRes.status).toBe(200);
    const mcpJson = (await mcpRes.json()) as {
      result?: { content?: Array<{ text?: string }> };
    };
    expect(mcpJson.result?.content?.[0]?.text).toContain('Max worker nesting depth: `1`');

    // 3. Root task (depth 0) spawns worker (depth 1) via POST /api/tasks/:id/workers
    const rootTask = await runtime.createTask({
      title: 'Coordinator Root',
      description: 'Coordinate work',
      repoPath: repoDir,
      activeAgentId: 'simulator',
      activeProfileId: null,
      activeModel: null,
      executionMode: 'accept-edits',
      reasoningEffort: 'medium',
      previewUrl: null,
      useWorktree: false
    });
    expect(runtime.getTaskNestingDepth(rootTask.id)).toBe(0);

    const spawnRes = await app.request(`/api/tasks/${rootTask.id}/workers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Worker Level 1',
        agentId: 'simulator',
        prompt: 'Perform level-1 subtask',
        worktreeMode: 'shared_parent'
      })
    });
    expect(spawnRes.status).toBe(201);
    const spawned = (await spawnRes.json()) as { worker: { id: string; parentTaskId?: string } };
    expect(spawned.worker.parentTaskId).toBe(rootTask.id);
    expect(runtime.getTaskNestingDepth(spawned.worker.id)).toBe(1);

    // 4. GET /api/tasks/:id/workers lists the spawned worker
    const listRes = await app.request(`/api/tasks/${rootTask.id}/workers`);
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as { workers: Array<{ workerTaskId: string }> };
    expect(listJson.workers.some((w) => w.workerTaskId === spawned.worker.id)).toBe(true);

    // 5. Attempting to spawn depth 2 from depth 1 must fail with maxWorkerDepth error
    expect(() =>
      runtime.spawnWorkerSubTopic(spawned.worker.id, {
        title: 'Worker Level 2 (Blocked)',
        agentId: 'simulator',
        prompt: 'Should be blocked by depth limit'
      })
    ).toThrow(/nesting depth limit/i);
  });
});
