import { describe, expect, it } from 'vitest';
import { buildDelegationRoutingHint } from '../runtime.js';

describe('buildDelegationRoutingHint', () => {
  it('routes cross-engine prompts (even without @) to phasor_delegate_agents with Zero-RTT topology contract', () => {
    const hint = buildDelegationRoutingHint(
      '用审查回询模式（最多2轮）：先让workbuddy写一段50字以内的Phasor产品Slogan介绍，再交给dsh严格审查；如果不满足就打回让Claude修改再审。',
      'workbuddy',
      { availableAgents: ['claude', 'codex', 'dsh'] }
    );
    expect(hint).not.toBeNull();
    expect(hint).toContain('Cross-Engine Inline Delegation');
    expect(hint).toContain('claude');
    expect(hint).toContain('dsh');
    expect(hint).not.toContain('(workbuddy');
    expect(hint).toContain('phasor_delegate_agents');
    expect(hint).toContain('Zero-RTT Topology Contract');
    expect(hint).toContain('do NOT call `phasor_get_orchestration_guide` first');
    expect(hint).toContain('Ready local agents on this machine: claude, codex, dsh');
  });

  it('routes unnamed multi-engine orchestration prompts to Zero-RTT inline delegation', () => {
    const hint = buildDelegationRoutingHint(
      '派两个不同的 agent 并行审查前后端接口一致性',
      'claude',
      { availableAgents: ['claude', 'codex', 'gemini'] }
    );
    expect(hint).not.toBeNull();
    expect(hint).toContain('Multi-Engine Inline Delegation');
    expect(hint).toContain('Zero-RTT Topology Contract');
  });

  it('routes generic subagent requests without named external engines to native subagents', () => {
    const hint = buildDelegationRoutingHint('开启四个子代理打个招呼', 'workbuddy');
    expect(hint).not.toBeNull();
    expect(hint).toContain('Native Internal Subagents');
    expect(hint).toContain('do NOT call `phasor_delegate_agents`');
  });

  it('returns null for normal prompts, slash commands, and explicit sub-topic requests', () => {
    expect(buildDelegationRoutingHint('帮我解释一下这个函数', 'workbuddy')).toBeNull();
    expect(buildDelegationRoutingHint('/clear', 'workbuddy')).toBeNull();
    expect(buildDelegationRoutingHint('创建一个子主题让 codex 修复 bug', 'workbuddy')).toBeNull();
    expect(buildDelegationRoutingHint('计算圆周率 pi = 3.14159', 'workbuddy')).toBeNull();
  });
});
