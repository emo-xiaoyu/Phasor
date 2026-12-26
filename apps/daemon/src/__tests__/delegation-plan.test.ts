import { describe, expect, it } from 'vitest';
import {
  clampLoopMaxRounds,
  detectExplicitDelegationMode,
  evaluateLoopCriticVerdict,
  normalizeDelegationPlan
} from '../services/delegation-plan.js';

describe('normalizeDelegationPlan (parallel, pipeline, fan-out/fan-in & diamond DAG)', () => {
  it('plans fan-out -> fan-in ([A || B] -> C) into 2 stages with mode "dag"', () => {
    const plan = normalizeDelegationPlan('dag', [
      { id: 'backend', rawMention: 'codex', body: 'Audit backend routes' },
      { id: 'frontend', rawMention: 'claude', body: 'Audit frontend state' },
      {
        id: 'plan',
        rawMention: 'antigravity',
        body: 'Synthesize unified fix plan',
        dependsOn: ['backend', 'frontend']
      }
    ]);

    expect(plan.mode).toBe('dag');
    expect(plan.stageCount).toBe(2);
    expect(plan.steps.map((s) => s.stageIndex)).toEqual([0, 0, 1]);
    expect(plan.steps[2].dependsOnStepIds).toEqual(['backend', 'frontend']);
    expect(plan.steps[2].dependsOnStepNumbers).toEqual([1, 2]);
  });

  it('plans diamond convergence (A -> [B || C] -> D) into 3 stages', () => {
    const plan = normalizeDelegationPlan(undefined, [
      { id: 'arch', rawMention: 'claude', body: 'Design API contract' },
      { id: 'api', rawMention: 'codex', body: 'Implement API', dependsOn: ['arch'] },
      { id: 'ui', rawMention: 'opencode', body: 'Implement UI', dependsOn: ['arch'] },
      { id: 'verify', rawMention: 'pi', body: 'Run integration checks', dependsOn: ['api', 'ui'] }
    ]);

    expect(plan.mode).toBe('dag');
    expect(plan.stageCount).toBe(3);
    expect(plan.steps.map((s) => s.stageIndex)).toEqual([0, 1, 1, 2]);
    expect(plan.steps[3].dependsOnStepIds).toEqual(['api', 'ui']);
    expect(plan.steps[3].dependsOnStepNumbers).toEqual([2, 3]);
  });

  it('canonicalizes strictly linear explicit dependsOn into "pipeline"', () => {
    const plan = normalizeDelegationPlan('dag', [
      { id: 's1', rawMention: 'claude', body: 'Find bug' },
      { id: 's2', rawMention: 'codex', body: 'Fix bug', dependsOn: ['s1'] },
      { id: 's3', rawMention: 'pi', body: 'Verify fix', dependsOn: ['s2'] }
    ]);

    expect(plan.mode).toBe('pipeline');
    expect(plan.stageCount).toBe(3);
    expect(plan.steps.map((s) => s.stageIndex)).toEqual([0, 1, 2]);
  });

  it('breaks circular dependencies deterministically without deadlocking', () => {
    const plan = normalizeDelegationPlan('dag', [
      { id: 'a', rawMention: 'claude', body: 'Task A', dependsOn: ['b'] },
      { id: 'b', rawMention: 'codex', body: 'Task B', dependsOn: ['a'] }
    ]);

    expect(plan.steps[0].dependsOnStepIds).toEqual([]);
    expect(plan.steps[1].dependsOnStepIds).toEqual(['a']);
    expect(plan.stageCount).toBe(2);
  });

  it('detects explicit user directives without false positives on CI pipeline text', () => {
    expect(detectExplicitDelegationMode('请全部并行让 @codex 和 @claude 检查一下')).toBe(
      'parallel'
    );
    expect(detectExplicitDelegationMode('请串行依次调用 @pi @claude 打招呼')).toBe('pipeline');
    expect(
      detectExplicitDelegationMode('先并后串：让 @codex 和 @claude 并行审，再汇总给 @pi')
    ).toBe('dag');
    expect(detectExplicitDelegationMode('用菱形汇聚方式拆解再并行实施最后验收')).toBe('dag');
    expect(detectExplicitDelegationMode('用迭代闭环让 @codex 实现再让 @claude 对抗审查')).toBe(
      'loop'
    );
    expect(detectExplicitDelegationMode('Run a bounded loop with critic review')).toBe('loop');
    expect(
      detectExplicitDelegationMode('Help fix our GitHub Actions CI pipeline error')
    ).toBeNull();
  });

  it('normalizes bounded loop mode, clamps maxRounds, and evaluates critic verdicts accurately', () => {
    const plan = normalizeDelegationPlan('loop', [
      { id: 'impl', rawMention: 'codex', body: 'Implement feature' },
      { id: 'review', rawMention: 'claude', body: 'Review implementation and run tests' }
    ]);
    expect(plan.mode).toBe('loop');
    expect(plan.stageCount).toBe(2);
    expect(plan.steps[1].dependsOnStepIds).toEqual(['impl']);

    expect(clampLoopMaxRounds(undefined)).toBe(3);
    expect(clampLoopMaxRounds(0)).toBe(1);
    expect(clampLoopMaxRounds(99)).toBe(5);
    expect(clampLoopMaxRounds(2)).toBe(2);

    expect(evaluateLoopCriticVerdict('Found 2 bugs.\nVERDICT: REVISE')).toBe('revise');
    expect(evaluateLoopCriticVerdict('All tests passed.\nVERDICT: PASS')).toBe('pass');
    expect(
      evaluateLoopCriticVerdict('Example VERDICT: REVISE\nFinal check ok.\nVERDICT: PASS')
    ).toBe('pass');
    expect(evaluateLoopCriticVerdict('单测失败，仍存在 2 个问题需要修复')).toBe('revise');
    expect(evaluateLoopCriticVerdict('审查通过，未发现问题')).toBe('pass');
  });
});
