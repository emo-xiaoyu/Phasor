import { type EventNode, type Run, RunSchema } from '@phasor/protocol';
import { describe, expect, it } from 'vitest';
import { mergeFetchedNodesWithLive, mergeFetchedRunsWithLive } from '../store';

function makeNode(id: string, content: string): EventNode {
  return {
    id,
    taskId: 't1',
    runId: 'r1',
    parentId: null,
    type: 'message',
    agentId: 'claude',
    title: 'Reply',
    content,
    meta: {},
    createdAt: '2026-12-23T00:00:00.000Z'
  };
}

function makeRun(id: string, status: Run['status'], extra?: Partial<Run>): Run {
  return RunSchema.parse({
    id,
    taskId: 't1',
    agentId: 'claude',
    profileId: null,
    model: 'claude-sonnet-4-5',
    executionMode: 'full-auto',
    reasoningEffort: 'medium',
    prompt: 'hello',
    status,
    parentNodeId: null,
    sessionId: null,
    errorMessage: null,
    startedAt: '2026-12-23T00:00:00.000Z',
    endedAt: status === 'running' || status === 'queued' ? null : '2026-12-23T00:00:10.000Z',
    ...extra
  });
}

describe('store live WebSocket snapshot merge', () => {
  it('preserves longer streaming node content and newly appended WS nodes over stale HTTP snapshots', () => {
    const fetched = [makeNode('n1', 'hello'), makeNode('n2', 'partial...')];
    const live = [
      makeNode('n1', 'hello'),
      makeNode('n2', 'partial... and full live streaming tokens!'),
      makeNode('n3', 'brand new node arrived via WS')
    ];

    const merged = mergeFetchedNodesWithLive(fetched, live);
    expect(merged.map((n) => n.id)).toEqual(['n1', 'n2', 'n3']);
    expect(merged[1]?.content).toBe('partial... and full live streaming tokens!');
    expect(merged[2]?.content).toBe('brand new node arrived via WS');
  });

  it('preserves terminal WS run status and newly started runs over stale HTTP snapshots', () => {
    const fetched = [makeRun('r1', 'running')];
    const live = [
      makeRun('r1', 'completed', { outputTokens: 512 }),
      makeRun('r2', 'running')
    ];

    const merged = mergeFetchedRunsWithLive(fetched, live);
    expect(merged.map((r) => r.id)).toEqual(['r1', 'r2']);
    expect(merged[0]?.status).toBe('completed');
    expect(merged[0]?.outputTokens).toBe(512);
    expect(merged[1]?.status).toBe('running');
  });
});
