import type { AgentDetection, Run, Task } from '@phasor/protocol';
import { describe, expect, it } from 'vitest';
import { computeMilestones, PHASOR_LINKS } from '../milestones';

function makeAgent(partial: Partial<AgentDetection>): AgentDetection {
  return {
    id: 'claude',
    label: 'Claude Code',
    available: false,
    authStatus: 'not_installed',
    ...partial
  } as AgentDetection;
}

function makeTask(partial: Partial<Task>): Task {
  return {
    id: 'task-1',
    title: 'Sample',
    description: '',
    status: 'todo',
    repoPath: '',
    worktreePath: '',
    branchName: '',
    activeAgentId: 'claude',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...partial
  } as Task;
}

function makeRun(partial: Partial<Run>): Run {
  return {
    id: 'run-1',
    taskId: 'task-1',
    agentId: 'claude',
    status: 'completed',
    startedAt: new Date().toISOString(),
    ...partial
  } as Run;
}

describe('computeMilestones', () => {
  it('returns 0/8 when workspace is brand new', () => {
    const res = computeMilestones({
      agents: [makeAgent({ id: 'simulator', available: true, authStatus: 'ready' })],
      tasks: [],
      runsByTask: {},
      canvasItemsCount: 0,
      botState: {
        status: {
          enabled: false,
          busy: false,
          busyBotIds: [],
          lastPatrolAt: null,
          activeAlertsCount: 0,
          telegramConnected: false,
          feishuReady: false,
          feishuWsConnected: false,
          memoriesCount: 0,
          playbooksCount: 0,
          botsCount: 0,
          groupsCount: 0
        },
        messages: []
      },
      settings: { projects: [], providers: [] }
    });

    expect(res.totalCount).toBe(8);
    expect(res.completedCount).toBe(0);
    expect(res.percent).toBe(0);
  });

  it('tracks all 8 milestones accurately as user progresses', () => {
    const res = computeMilestones({
      agents: [makeAgent({ id: 'claude', available: true, authStatus: 'ready' })],
      tasks: [
        makeTask({ id: 't1', repoPath: '/repo/phasor', activeAgentId: 'claude' }),
        makeTask({ id: 't2', parentTaskId: 't1', activeAgentId: 'codex' })
      ],
      runsByTask: {
        t1: [makeRun({ id: 'r1', agentId: 'claude' })],
        t2: [makeRun({ id: 'r2', agentId: 'codex' })]
      },
      canvasItemsCount: 1,
      botState: {
        status: {
          enabled: true,
          busy: false,
          busyBotIds: [],
          lastPatrolAt: null,
          activeAlertsCount: 0,
          telegramConnected: false,
          feishuReady: false,
          feishuWsConnected: false,
          memoriesCount: 0,
          playbooksCount: 0,
          botsCount: 1,
          groupsCount: 0
        },
        messages: []
      },
      settings: { projects: [], providers: [] },
      onboardingCompleted: true
    });

    expect(res.completedCount).toBe(8);
    expect(res.percent).toBe(100);
    expect(res.items.every((item) => item.completed)).toBe(true);
  });

  it('exposes official Phasor links', () => {
    expect(PHASOR_LINKS.github).toBe('https://github.com/emo-xiaoyu/Phasor');
    expect(PHASOR_LINKS.changelog).toContain('/releases');
    expect(PHASOR_LINKS.issues).toContain('/issues/new');
  });
});
