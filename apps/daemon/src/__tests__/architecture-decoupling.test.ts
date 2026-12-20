import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  AGENT_MCP_CONFIG_SPECS,
  AGENT_SKILL_TARGET_SPECS,
  buildAgentApiKeyEnv,
  getAgentDefaultProviderProtocol
} from '@phasor/adapters';
import {
  BuiltinAgentIdSchema,
  CanvasPipelineEdgeSchema,
  createDefaultSettings,
  getSlashCommandsForAgent,
  StoredPluginStateSchema,
  type Run,
  type StartRunInput,
  type Task
} from '@phasor/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import { inspectBuiltinMcpTargets } from '../extensions.js';
import { PhasorRuntime } from '../runtime.js';
import { inspectAllBuiltinSkills } from '../services/builtin-skills.js';
import { CanvasPipelineRunner } from '../services/canvas-pipeline-runner.js';
import { inspectOrchestrationStatus } from '../services/orchestration.js';
import { mergePhasorSettingsPatch, sanitizePhasorSettings } from '../services/settings-service.js';
import { resolveSafeWorktreeTarget } from '../services/workspace-fs.js';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('Architecture Decoupling & Domain Modularization', () => {
  it('exposes modularized @phasor/protocol domain schemas without circular regressions', () => {
    expect(BuiltinAgentIdSchema.options).toContain('antigravity');
    expect(BuiltinAgentIdSchema.options).toContain('simulator');

    const defaults = createDefaultSettings();
    expect(defaults.canvasPipelines).toEqual([]);

    const parsedEdge = CanvasPipelineEdgeSchema.parse({
      id: 'pipe-1',
      sourceTaskId: 'task-a',
      targetTaskId: 'task-b',
      promptPrefix: 'Verify:'
    });
    expect(parsedEdge.mode).toBe('auto-pipe');
    expect(parsedEdge.enabled).toBe(true);
    expect(getSlashCommandsForAgent('claude').length).toBeGreaterThan(0);
  });

  it('keeps skills, MCP targets, and API-key env mappings unified in AgentEcosystemRegistry', () => {
    const fakeHome = makeTempDir('phasor-eco-home-');
    const orchStatus = inspectOrchestrationStatus({
      homeDir: fakeHome,
      detectedAgents: [],
      settings: createDefaultSettings().orchestration
    });
    const builtinStatus = inspectAllBuiltinSkills({
      homeDir: fakeHome,
      detectedAgents: [],
      orchestration: createDefaultSettings().orchestration,
      browserSkill: createDefaultSettings().browserSkill,
      computerUse: createDefaultSettings().computerUse,
      browserBridgeConnected: false,
      computerEmergencyStopped: false
    });

    const expectedIds = AGENT_SKILL_TARGET_SPECS.map((s) => s.id);
    expect(orchStatus.targets.map((t) => t.id)).toEqual(expectedIds);
    expect(builtinStatus.skills[0]?.targets.map((t) => t.id)).toEqual(expectedIds);
    expect(expectedIds).toContain('gemini');
    expect(expectedIds).toContain('gemini-config');

    const mcpTargets = inspectBuiltinMcpTargets(new Set(['claude', 'codex']), fakeHome);
    const expectedSyncMcpIds = AGENT_MCP_CONFIG_SPECS.filter((s) => s.syncTarget).map((s) => s.id);
    expect(mcpTargets.map((t) => t.id)).toEqual(expectedSyncMcpIds);

    expect(buildAgentApiKeyEnv('claude', 'sk-ant-test')).toEqual({
      ANTHROPIC_API_KEY: 'sk-ant-test'
    });
    expect(buildAgentApiKeyEnv('workbuddy', 'wb-secret')).toEqual({
      CODEBUDDY_API_KEY: 'wb-secret',
      WORKBUDDY_API_KEY: 'wb-secret'
    });
    expect(buildAgentApiKeyEnv('grok', 'xai-secret')).toEqual({
      XAI_API_KEY: 'xai-secret'
    });
    expect(getAgentDefaultProviderProtocol('codex')).toBe('openai');
    expect(getAgentDefaultProviderProtocol('claude')).toBe('anthropic');
  });

  it('masks secrets and preserves masked values across settings patches while blocking .git/8.3 paths', () => {
    const raw = createDefaultSettings();
    raw.channels.accessToken = 'super-secret-token';
    raw.pluginStates = {
      'com.phasor.demo': StoredPluginStateSchema.parse({
        id: 'com.phasor.demo',
        enabled: true,
        config: { apiSecret: 'plug-secret-123', label: 'visible' }
      })
    };

    const sanitized = sanitizePhasorSettings(raw);
    expect(sanitized.channels.accessToken).toBe('••••••••');
    expect(sanitized.pluginStates['com.phasor.demo']?.config.apiSecret).toBe('••••••••');
    expect(sanitized.pluginStates['com.phasor.demo']?.config.label).toBe('visible');

    const merged = mergePhasorSettingsPatch(raw, {
      channels: sanitized.channels,
      pluginStates: sanitized.pluginStates,
      canvasPipelines: [
        {
          id: 'pipe-demo',
          sourceTaskId: 't1',
          targetTaskId: 't2',
          mode: 'auto-pipe',
          enabled: true
        }
      ]
    });
    expect(merged.channels.accessToken).toBe('super-secret-token');
    expect(merged.pluginStates['com.phasor.demo']?.config.apiSecret).toBe('plug-secret-123');
    expect(merged.canvasPipelines).toHaveLength(1);

    const workspaceDir = makeTempDir('phasor-ws-guard-');
    const mockTask = {
      id: 'task-1',
      worktreePath: workspaceDir,
      repoPath: workspaceDir
    } as Task;
    expect(resolveSafeWorktreeTarget(mockTask, 'src/index.ts')?.rel).toBe(
      path.join('src', 'index.ts')
    );
    expect(resolveSafeWorktreeTarget(mockTask, '../outside.txt')).toBeNull();
    expect(resolveSafeWorktreeTarget(mockTask, '.git/config')).toBeNull();
    expect(resolveSafeWorktreeTarget(mockTask, 'GIT~1/hooks/post-checkout')).toBeNull();
  });

  it('bounds cyclic Canvas pipelines in CanvasPipelineRunner and prevents duplicate run triggers', () => {
    const dispatchedPrompts: Array<{ targetTaskId: string; prompt: string }> = [];
    let runCounter = 0;
    let pipelines = [
      {
        id: 'edge-a-b',
        sourceTaskId: 'task-a',
        targetTaskId: 'task-b',
        mode: 'auto-pipe' as const,
        enabled: true,
        lastTriggeredRunId: null as string | null
      },
      {
        id: 'edge-b-a',
        sourceTaskId: 'task-b',
        targetTaskId: 'task-a',
        mode: 'auto-pipe' as const,
        enabled: true,
        lastTriggeredRunId: null as string | null
      }
    ];

    const queuedCompletions: Run[] = [];
    const runner = new CanvasPipelineRunner({
      getSettings: () => ({ ...createDefaultSettings(), canvasPipelines: pipelines }),
      saveCanvasPipelines: (next) => {
        pipelines = next.map((e) => ({
          ...e,
          lastTriggeredRunId: e.lastTriggeredRunId ?? null
        }));
      },
      getTask: (id) =>
        ({
          id,
          title: id === 'task-a' ? 'Upstream A' : 'Downstream B',
          activeAgentId: 'simulator',
          activeProfileId: null,
          activeModel: null,
          executionMode: 'full-auto',
          reasoningEffort: 'medium'
        }) as Task,
      listTaskNodes: (taskId) => [
        {
          id: `node-${taskId}`,
          taskId,
          runId: `latest-${taskId}`,
          parentId: null,
          type: 'message',
          agentId: 'simulator',
          title: 'Assistant',
          content: `Conclusion from ${taskId}`,
          meta: {},
          createdAt: new Date().toISOString()
        }
      ],
      startDownstreamRun: (targetTaskId: string, input: StartRunInput) => {
        runCounter += 1;
        dispatchedPrompts.push({ targetTaskId, prompt: input.prompt });
        const nextRun = {
          id: `run-${runCounter}`,
          taskId: targetTaskId,
          status: 'completed'
        } as Run;
        queuedCompletions.push(nextRun);
        return nextRun;
      },
      log: () => {}
    });

    const initialRun = { id: 'run-0', taskId: 'task-a', status: 'completed' } as Run;
    expect(runner.onTaskRunCompleted(initialRun)).toBe(1);
    // Duplicate notification for the same completed run must be ignored
    expect(runner.onTaskRunCompleted(initialRun)).toBe(0);

    // Drain cyclic hops and verify loop breaker stops at MAX_CANVAS_PIPELINE_HOPS (6)
    while (queuedCompletions.length > 0) {
      const next = queuedCompletions.shift()!;
      runner.onTaskRunCompleted(next);
    }
    expect(runCounter).toBe(6);
    expect(dispatchedPrompts[0]?.prompt).toContain('Conclusion from task-a');
  });

  it(
    'executes Daemon-owned canvasPipelines end-to-end across PhasorRuntime without any web client',
    async () => {
    const dataDir = makeTempDir('phasor-rt-pipe-');
    const repoDir = makeTempDir('phasor-repo-pipe-');
    const runtime = new PhasorRuntime(dataDir);
    try {
      const upstream = runtime.createTask({
        title: 'Stage 1 Architecture Draft',
        description: 'Draft spec',
        repoPath: repoDir,
        useWorktree: false,
        activeAgentId: 'simulator',
        activeProfileId: null,
        activeModel: null,
        executionMode: 'full-auto',
        reasoningEffort: 'medium',
        previewUrl: null
      });
      const downstream = runtime.createTask({
        title: 'Stage 2 Security Review',
        description: 'Review spec',
        repoPath: repoDir,
        useWorktree: false,
        activeAgentId: 'simulator',
        activeProfileId: null,
        activeModel: null,
        executionMode: 'full-auto',
        reasoningEffort: 'medium',
        previewUrl: null
      });

      runtime.updateSettings({
        canvasPipelines: [
          {
            id: 'pipe-stage1-stage2',
            sourceTaskId: upstream.id,
            targetTaskId: downstream.id,
            mode: 'auto-pipe',
            promptPrefix: 'Perform security review on Stage 1 conclusion:',
            enabled: true,
            lastTriggeredRunId: null
          }
        ]
      });

      const upstreamRun = runtime.startRun(upstream.id, {
        prompt: 'Generate modular architecture summary for Stage 2.'
      });

      const deadline = Date.now() + 20_000;
      while (Date.now() < deadline) {
        const downRuns = runtime.listRuns(downstream.id);
        if (downRuns.length > 0 && downRuns[0]?.status === 'completed') {
          break;
        }
        await new Promise((r) => setTimeout(r, 80));
      }

      const downstreamRuns = runtime.listRuns(downstream.id);
      expect(downstreamRuns).toHaveLength(1);
      expect(downstreamRuns[0]?.status).toBe('completed');
      expect(downstreamRuns[0]?.prompt).toContain('Perform security review on Stage 1 conclusion:');
      expect(downstreamRuns[0]?.prompt).toContain('[Upstream: Stage 1 Architecture Draft]');

      const persistedPipe = runtime.getSanitizedSettings().canvasPipelines[0];
      expect(persistedPipe?.lastTriggeredRunId).toBe(upstreamRun.id);
      expect(typeof persistedPipe?.lastTriggeredAt).toBe('number');
    } finally {
      runtime.dispose();
    }
    },
    25_000
  );
});
