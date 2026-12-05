import type { SpecialistPreset } from '@phasor/protocol';

export const SPECIALIST_PRESETS: SpecialistPreset[] = [
  {
    id: 'reviewer',
    handle: 'reviewer',
    nameZh: '代码审查员',
    nameEn: 'Code Reviewer',
    descZh: '检查改动的正确性、边界情况与潜在回归风险',
    descEn: 'Audit correctness, edge cases, and potential regressions',
    preferredAgentId: 'codex',
    preferredModel: null,
    systemInstruction:
      'You are acting as a rigorous Code Reviewer. Focus on correctness, edge cases, race conditions, error handling, and missing test coverage. Report concrete findings concisely.'
  },
  {
    id: 'tester',
    handle: 'tester',
    nameZh: '测试验证专员',
    nameEn: 'QA Verifier',
    descZh: '补全单元测试、跑构建校验并确认改动真正可用',
    descEn: 'Write tests, run checks, and verify changes end-to-end',
    preferredAgentId: 'claude',
    preferredModel: null,
    systemInstruction:
      'You are acting as a QA & Test Verification Specialist. Verify behavior with real commands/tests, identify untested paths, and summarize exact pass/fail evidence.'
  },
  {
    id: 'debugger',
    handle: 'debugger',
    nameZh: '故障根因分析员',
    nameEn: 'Root-Cause Analyst',
    descZh: '从异常现象一路追溯到代码中的根本原因',
    descEn: 'Trace symptoms back to root causes in code and state',
    preferredAgentId: 'claude',
    preferredModel: null,
    systemInstruction:
      'You are acting as a Root-Cause Debugging Specialist. Isolate the exact failure mechanism, inspect relevant logs/code paths, and propose a minimal, verified fix.'
  },
  {
    id: 'architect',
    handle: 'architect',
    nameZh: '架构设计师',
    nameEn: 'System Architect',
    descZh: '评估模块边界、协议契约与可扩展性设计方案',
    descEn: 'Evaluate module boundaries, contracts, and architecture',
    preferredAgentId: 'antigravity',
    preferredModel: null,
    systemInstruction:
      'You are acting as a System Architect. Evaluate module boundaries, schema contracts, state synchronization, and long-term maintainability.'
  }
];

export interface MatchedSpecialist {
  preset: SpecialistPreset;
  body: string;
}

export function matchSpecialistMention(
  prompt: string,
  presets: SpecialistPreset[] = SPECIALIST_PRESETS
): MatchedSpecialist | null {
  const trimmed = prompt.trim();
  if (!trimmed.startsWith('@')) return null;

  for (const preset of presets) {
    const candidates = [`@${preset.handle}`, `@${preset.nameZh}`, `@${preset.nameEn}`];
    for (const prefix of candidates) {
      if (trimmed.toLowerCase().startsWith(prefix.toLowerCase())) {
        const nextChar = trimmed.slice(prefix.length, prefix.length + 1);
        if (!nextChar || /\s/.test(nextChar)) {
          const body = trimmed.slice(prefix.length).trim() || trimmed;
          return { preset, body };
        }
      }
    }
  }

  return null;
}
