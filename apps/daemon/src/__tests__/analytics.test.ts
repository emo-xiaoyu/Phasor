import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Artifact, EventNode, Run, Task, UnifiedProvider } from '@phasor/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import { computeUsageAnalytics, estimateRunCostUsd } from '../services/analytics.js';

const tempDirs: string[] = [];

function makeTempTreesDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-analytics-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors
    }
  }
});

describe('Usage Analytics Service', () => {
  it('estimates reference token costs accurately and returns 0 for simulator', () => {
    expect(estimateRunCostUsd('simulator', 'sim-1', 100_000, 50_000)).toBe(0);
    // Claude Sonnet: $3/M input + $15/M output
    const claudeCost = estimateRunCostUsd('claude', 'claude-sonnet-4-5', 1_000_000, 1_000_000);
    expect(claudeCost).toBeCloseTo(18, 4);
    // GLM: $0.7/M input + $2.8/M output
    const glmCost = estimateRunCostUsd('dsh', 'glm-5.4', 1_000_000, 500_000);
    expect(glmCost).toBeCloseTo(2.1, 4);
  });

  it('aggregates runs, cost, daily trend, 12-week heatmap, repo breakdown, and JSONL tool/delegation stats', () => {
    const treesDir = makeTempTreesDir();
    const now = new Date('2026-12-09T12:00:00Z');

    const tasks: Task[] = [
      {
        id: 'task-1',
        title: 'Main Task',
        description: '',
        repoPath: 'D:\\Phasor',
        branchName: 'main',
        worktreePath: 'D:\\Phasor',
        useWorktree: false,
        status: 'review',
        activeAgentId: 'claude',
        activeProfileId: null,
        activeModel: 'claude-sonnet-4-5',
        executionMode: 'full-auto',
        reasoningEffort: 'medium',
        previewUrl: null,
        sessionIds: {},
        kind: 'task',
        parentTaskId: null,
        subTopicKind: null,
        forkFromNodeId: null,
        worktreeMode: 'isolated',
        priority: 'normal',
        tags: [],
        checklist: [],
        archived: false,
        pinned: false,
        createdAt: '2026-12-08T10:00:00Z',
        updatedAt: '2026-12-09T10:00:00Z'
      },
      {
        id: 'task-sub-1',
        title: 'Worker Subtopic',
        description: '',
        repoPath: 'D:\\Phasor',
        branchName: 'phasor/sub-worker',
        worktreePath: 'D:\\Phasor\\.wt',
        useWorktree: true,
        status: 'done',
        activeAgentId: 'codex',
        activeProfileId: 'provider:zai',
        activeModel: 'glm-5.4',
        executionMode: 'full-auto',
        reasoningEffort: 'medium',
        previewUrl: null,
        sessionIds: {},
        kind: 'task',
        parentTaskId: 'task-1',
        subTopicKind: 'delegate',
        forkFromNodeId: null,
        worktreeMode: 'isolated',
        priority: 'normal',
        tags: [],
        checklist: [],
        archived: false,
        pinned: false,
        createdAt: '2026-12-09T09:00:00Z',
        updatedAt: '2026-12-09T09:30:00Z'
      }
    ];

    const runs: Run[] = [
      {
        id: 'run-1',
        taskId: 'task-1',
        agentId: 'claude',
        profileId: null,
        model: 'claude-sonnet-4-5',
        executionMode: 'full-auto',
        reasoningEffort: 'medium',
        transportUsed: 'acp',
        prompt: 'Review code',
        parentNodeId: null,
        sessionId: null,
        status: 'completed',
        errorMessage: null,
        inputTokens: 100_000,
        outputTokens: 20_000,
        contextUsedTokens: 40_000,
        contextWindowSize: 200_000,
        startedAt: '2026-12-09T08:00:00Z',
        endedAt: '2026-12-09T08:01:00Z'
      },
      {
        id: 'run-2',
        taskId: 'task-sub-1',
        agentId: 'codex',
        profileId: 'provider:zai',
        model: 'glm-5.4',
        executionMode: 'full-auto',
        reasoningEffort: 'medium',
        transportUsed: 'jsonrpc',
        prompt: 'Fix issue',
        parentNodeId: null,
        sessionId: null,
        status: 'completed',
        errorMessage: null,
        inputTokens: 50_000,
        outputTokens: 10_000,
        contextUsedTokens: 60_000,
        contextWindowSize: 200_000,
        startedAt: '2026-12-09T09:00:00Z',
        endedAt: '2026-12-09T09:00:30Z'
      }
    ];

    const artifacts: Artifact[] = [
      {
        id: 'art-1',
        taskId: 'task-1',
        runId: 'run-1',
        sourceNodeId: 'n-1',
        filePath: 'src/index.ts',
        changeType: 'modified',
        summary: 'Updated index',
        createdAt: '2026-12-09T08:00:50Z'
      }
    ];

    const providers: UnifiedProvider[] = [
      {
        id: 'zai',
        name: 'Z.ai GLM Coding Plan',
        presetId: 'zai-glm',
        protocol: 'anthropic',
        baseUrl: 'https://open.bigmodel.cn/api/anthropic',
        protocolBaseUrls: {},
        apiKey: 'test',
        targetAgents: ['claude', 'codex'],
        models: [],
        defaultModelId: 'glm-5.4',
        smallModelId: '',
        newApiQuotaCheck: false,
        verified: true,
        enabled: true
      }
    ];

    const treeNodes: EventNode[] = [
      {
        id: 'n-del',
        taskId: 'task-1',
        runId: 'run-1',
        parentId: null,
        type: 'delegation',
        agentId: 'claude',
        title: 'Delegated',
        content: 'Review',
        meta: { delegationMode: 'pipeline' },
        createdAt: '2026-12-09T08:00:01Z'
      },
      {
        id: 'n-tool-1',
        taskId: 'task-1',
        runId: 'run-1',
        parentId: 'n-del',
        type: 'tool_call',
        agentId: 'claude',
        title: 'Read file',
        content: '{}',
        meta: { acpKind: 'read' },
        createdAt: '2026-12-09T08:00:10Z'
      },
      {
        id: 'n-tool-2',
        taskId: 'task-1',
        runId: 'run-1',
        parentId: 'n-tool-1',
        type: 'tool_call',
        agentId: 'claude',
        title: 'Edit file',
        content: '{}',
        meta: { acpKind: 'edit' },
        createdAt: '2026-12-09T08:00:20Z'
      }
    ];
    fs.writeFileSync(
      path.join(treesDir, 'task-1.jsonl'),
      `${treeNodes.map((n) => JSON.stringify(n)).join('\n')}\n`,
      'utf8'
    );

    const result = computeUsageAnalytics({
      runs,
      tasks,
      artifacts,
      providers,
      treesDir,
      range: '7d',
      now
    });

    expect(result.summary.totalRuns).toBe(2);
    expect(result.summary.completedRuns).toBe(2);
    expect(result.summary.successRate).toBe(100);
    expect(result.summary.totalInputTokens).toBe(150_000);
    expect(result.summary.totalOutputTokens).toBe(30_000);
    expect(result.summary.totalTokens).toBe(180_000);
    expect(result.summary.estimatedCostUsd).toBeGreaterThan(0);
    expect(result.summary.estimatedCostCny).toBeGreaterThan(result.summary.estimatedCostUsd);
    expect(result.summary.avgContextUsagePercent).toBe(25);
    expect(result.summary.artifactsCount).toBe(1);
    expect(result.summary.delegatedRunsCount).toBe(1);
    expect(result.summary.pipelineDelegationsCount).toBe(1);
    expect(result.summary.workerSubTopicsCount).toBe(1);
    expect(result.summary.isolatedWorktreeWorkersCount).toBe(1);
    expect(result.daily).toHaveLength(7);
    expect(result.heatmap).toHaveLength(84);
    expect(result.byAgent).toHaveLength(2);
    expect(
      result.byModel.some((m) => m.sourceLabel === 'Z.ai GLM Coding Plan' && m.isProvider)
    ).toBe(true);
    expect(result.byRepo[0]?.repoName).toBe('Phasor');
    expect(result.byToolKind.find((t) => t.kind === 'read')?.count).toBe(1);
    expect(result.byToolKind.find((t) => t.kind === 'edit')?.count).toBe(1);
  });
});
