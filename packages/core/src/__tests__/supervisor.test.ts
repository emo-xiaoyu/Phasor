import { describe, expect, it } from 'vitest';
import {
  buildSupervisorCoordinatorHint,
  buildSupervisorIncrementalWakePrompt,
  createDefaultSupervisorState,
  getReadySupervisorItems,
  getSupervisorProgress,
  upsertSupervisorPlanItems
} from '../index.js';

describe('Autonomous Supervisor pure DAG state machine', () => {
  it('tracks DAG dependencies, ready items, idempotent upserts, and completion progress', () => {
    const initial = createDefaultSupervisorState({
      enabled: true,
      goal: 'Ship checkout refactor',
      maxCycles: 8,
      maxRevisionsPerItem: 2
    });

    const planned = upsertSupervisorPlanItems(initial, [
      { id: 'api', title: 'Build API endpoints' },
      { id: 'schema', title: 'Add Zod schemas' },
      { id: 'ui', title: 'Wire UI forms', dependsOn: ['api', 'schema', 'ui'] }
    ]);

    expect(planned.items).toHaveLength(3);
    // Self-dependency stripped cleanly
    expect(planned.items[2].dependsOn).toEqual(['api', 'schema']);
    expect(getReadySupervisorItems(planned).map((i) => i.id)).toEqual(['api', 'schema']);
    expect(getSupervisorProgress(planned)).toMatchObject({
      total: 3,
      completed: 0,
      pending: 3,
      ready: 2,
      allDone: false
    });

    // Completing only one upstream item still keeps downstream blocked
    const afterApi = upsertSupervisorPlanItems(planned, [
      { id: 'api', title: 'Build API endpoints', status: 'merged' }
    ]);
    expect(getReadySupervisorItems(afterApi).map((i) => i.id)).toEqual(['schema']);

    // Completing both upstream items unlocks downstream `ui`
    const afterBoth = upsertSupervisorPlanItems(afterApi, [
      { id: 'schema', title: 'Add Zod schemas', status: 'completed' }
    ]);
    expect(getReadySupervisorItems(afterBoth).map((i) => i.id)).toEqual(['ui']);

    // Completing final item transitions overall supervisor status to completed
    const allDone = upsertSupervisorPlanItems(afterBoth, [
      { id: 'ui', title: 'Wire UI forms', status: 'merged' }
    ]);
    expect(allDone.status).toBe('completed');
    expect(getSupervisorProgress(allDone).allDone).toBe(true);
  });

  it('builds coordinator hint and incremental wake prompts for normal, halted, and all-done states', () => {
    const state = upsertSupervisorPlanItems(
      createDefaultSupervisorState({ enabled: true, goal: 'Fix auth bugs', maxCycles: 6 }),
      [
        { id: 'fix-token', title: 'Fix token refresh', status: 'reviewing' },
        { id: 'add-tests', title: 'Add regression tests', dependsOn: ['fix-token'] }
      ]
    );

    const hint = buildSupervisorCoordinatorHint(state);
    expect(hint).toContain('[Phasor Autonomous Supervisor Mode]');
    expect(hint).toContain('phasor_get_worker_diff');
    expect(hint).toContain('phasor_revise_worker');
    expect(hint).toContain('phasor_merge_worker');

    const wakeNormal = buildSupervisorIncrementalWakePrompt({
      parentTitle: 'Auth Hardening',
      state: { ...state, cycleCount: 1 },
      justFinishedWorkers: [
        {
          workerTaskId: 'wk-1',
          planItemId: 'fix-token',
          title: 'Fix token refresh',
          agentId: 'codex',
          status: 'completed',
          worktreeMode: 'isolated',
          branchName: 'phasor/sub-fix-token',
          parentBranch: 'main',
          changedFiles: ['src/auth.ts'],
          revisionCount: 0,
          maxRevisions: 3,
          report: 'Fixed refresh race condition.'
        }
      ]
    });
    expect(wakeNormal).toContain('Cycle 1/6');
    expect(wakeNormal).toContain('Inspect -> Revise or Merge -> Dispatch Next Wave');
    expect(wakeNormal).toContain('src/auth.ts');

    const wakeHalted = buildSupervisorIncrementalWakePrompt({
      parentTitle: 'Auth Hardening',
      state: { ...state, cycleCount: 6, status: 'halted' },
      justFinishedWorkers: [],
      haltedByBudget: true
    });
    expect(wakeHalted).toContain('Cycle Budget Reached (6/6)');
    expect(wakeHalted).toContain('Do NOT spawn new workers');
  });
});
