import type { Run, UnifiedProvider } from '@phasor/protocol';
import { describe, expect, it } from 'vitest';
import { computeTaskContextUsage } from '../components/ContextUsageRing';

function makeRun(overrides: Partial<Run>): Run {
  return {
    id: 'run-1',
    taskId: 'task-1',
    agentId: 'claude',
    profileId: 'provider:prov-zai-glm',
    status: 'completed',
    prompt: 'test',
    model: 'glm-5.4',
    executionMode: 'full-auto',
    reasoningEffort: 'medium',
    transportUsed: 'stream-json',
    parentNodeId: null,
    sessionId: null,
    errorMessage: null,
    inputTokens: 131_472,
    outputTokens: 273,
    contextUsedTokens: null,
    contextWindowSize: null,
    startedAt: '2026-12-11T00:00:00.000Z',
    endedAt: '2026-12-11T00:01:00.000Z',
    ...overrides
  };
}

function makeProvider(contextWindow: string): UnifiedProvider {
  return {
    id: 'prov-zai-glm',
    name: 'Z.ai GLM Coding Plan',
    presetId: 'zai-glm',
    enabled: true,
    protocol: 'anthropic',
    baseUrl: 'https://api.z.ai/api/anthropic',
    apiKey: '',
    hasApiKey: true,
    targetAgents: ['claude', 'pi'],
    defaultModelId: 'glm-5.4',
    models: [
      {
        id: 'glm-5.4',
        label: 'GLM-5.4',
        contextWindow,
        maxOutput: '64k',
        reasoningEfforts: ['low', 'medium', 'high'],
        supportsVision: true
      }
    ]
  } as UnifiedProvider;
}

describe('computeTaskContextUsage & 1M model context window resolution', () => {
  it('upgrades stale 128k provider placeholder on glm-5.4 to 1M', () => {
    const usage = computeTaskContextUsage(
      { activeModel: 'glm-5.4' },
      [makeRun({})],
      [makeProvider('128k')]
    );
    expect(usage).not.toBeNull();
    expect(usage?.windowTokens).toBe(1_000_000);
    expect(usage?.percent).toBe(13);
    expect(usage?.tier).toBe('green');
  });

  it('prevents Claude Code 200k fallback from downgrading third-party 1M model glm-5.4', () => {
    const usage = computeTaskContextUsage(
      { activeModel: 'glm-5.4' },
      [makeRun({ contextUsedTokens: 132_000, contextWindowSize: 200_000 })],
      [makeProvider('1M')]
    );
    expect(usage?.windowTokens).toBe(1_000_000);
    expect(usage?.percent).toBe(13);
  });

  it('respects explicit custom non-128k provider contextWindow overrides', () => {
    const usage = computeTaskContextUsage(
      { activeModel: 'glm-5.4' },
      [makeRun({ contextUsedTokens: 200_000 })],
      [makeProvider('2M')]
    );
    expect(usage?.windowTokens).toBe(2_000_000);
    expect(usage?.percent).toBe(10);
  });

  it('falls back to lightweight task.contextSummary when runs are not hydrated yet', () => {
    const usage = computeTaskContextUsage(
      {
        activeModel: 'glm-5.4',
        contextSummary: {
          usedTokens: 490_000,
          windowTokens: 200_000,
          model: 'glm-5.4'
        }
      },
      [],
      [makeProvider('1M')]
    );
    expect(usage).not.toBeNull();
    expect(usage?.usedTokens).toBe(490_000);
    expect(usage?.windowTokens).toBe(1_000_000);
    expect(usage?.percent).toBe(49);
    expect(usage?.tier).toBe('green');
  });

  it('clears usage on /clear reset boundary even if stale task.contextSummary is present', () => {
    const usage = computeTaskContextUsage(
      {
        activeModel: 'claude-sonnet-4-6',
        contextSummary: {
          usedTokens: 80_000,
          windowTokens: 200_000,
          model: 'claude-sonnet-4-6'
        }
      },
      [
        makeRun({
          id: 'slash-clear-123',
          contextUsedTokens: 0,
          inputTokens: 0,
          outputTokens: 0
        })
      ]
    );
    expect(usage).toBeNull();
  });
});
