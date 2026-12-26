import type { EventNode, Run } from '@phasor/protocol';
import { describe, expect, it } from 'vitest';
import { computeTaskContextUsage } from '../../components/ContextUsageRing';
import { buildGitFileTree } from '../../components/GitFileTree';
import {
  extractMarkdownQuestions,
  extractTurnQuestions,
  formatUserQuestionReply
} from '../hitl-questions';

function makeNode(partial: Partial<EventNode>): EventNode {
  return {
    id: 'n1',
    taskId: 't1',
    runId: 'r1',
    parentId: null,
    type: 'message',
    agentId: 'antigravity',
    title: '',
    content: '',
    meta: {},
    createdAt: new Date().toISOString(),
    ...partial
  };
}

describe('HITL interactive question extraction across agents', () => {
  it('extracts structured questions from Antigravity ask_question & Claude AskUserQuestion tool calls', () => {
    const agyNodes: EventNode[] = [
      makeNode({
        type: 'tool_call',
        title: 'ask_question',
        meta: { toolName: 'ask_question' },
        content: JSON.stringify({
          parameters: {
            questions: [
              {
                question: '你希望聚焦在哪个方向？',
                is_multi_select: false,
                options: ['(Recommended) 多 Agent 协作编队', '成本与效能大盘']
              }
            ]
          }
        })
      })
    ];
    const extracted = extractTurnQuestions(agyNodes);
    expect(extracted).toHaveLength(1);
    expect(extracted[0].question).toBe('你希望聚焦在哪个方向？');
    expect(extracted[0].options[0].recommended).toBe(true);
    expect(extracted[0].options[0].label).toBe('多 Agent 协作编队');
    expect(extracted[0].options[1].recommended).toBe(false);

    const claudeNodes: EventNode[] = [
      makeNode({
        agentId: 'claude',
        type: 'tool_call',
        title: 'AskUserQuestion',
        meta: { toolName: 'AskUserQuestion' },
        content: JSON.stringify({
          input: {
            questions: [
              {
                question: 'Which modules should we refactor?',
                multiSelect: true,
                options: [
                  { label: 'Auth', description: 'OAuth & session slots', recommended: true },
                  { label: 'Git', description: 'Hierarchical diff tree' }
                ]
              }
            ]
          }
        })
      })
    ];
    const cExtracted = extractTurnQuestions(claudeNodes);
    expect(cExtracted).toHaveLength(1);
    expect(cExtracted[0].multiSelect).toBe(true);
    expect(cExtracted[0].options[0].description).toBe('OAuth & session slots');
  });

  it('extracts markdown multiple-choice questions and formats structured replies', () => {
    const md = `
你希望本次新功能方案聚焦在哪个方向？（也可以在“其他”中直接描述你的具体想法）
- [1] (Recommended) 多 Agent 协作编队与自动评审
- [2] 成本、Token 消耗与多账号效能大盘
- [3] 项目知识库与长期记忆中心

你期望这份开发方案的覆盖粒度是？
- [1] (Recommended) 核心闭环 MVP
- [2] 完整架构与分阶段路线图
`;
    const qs = extractMarkdownQuestions(md);
    expect(qs).toHaveLength(2);
    expect(qs[0].options).toHaveLength(3);
    expect(qs[0].options[0].recommended).toBe(true);
    expect(qs[1].options).toHaveLength(2);

    const reply = formatUserQuestionReply(
      qs,
      { mq1: ['多 Agent 协作编队与自动评审'], mq2: ['核心闭环 MVP'] },
      true
    );
    expect(reply).toContain('多 Agent 协作编队与自动评审');
    expect(reply).toContain('核心闭环 MVP');
  });
});

describe('IDEA-style hierarchical GitFileTree & /clear context reset', () => {
  it('builds compact nested folder hierarchy matching IDEA Git tree', () => {
    const tree = buildGitFileTree([
      {
        path: 'apps/daemon/src/__tests__/slash-commands.test.ts',
        status: 'A',
        added: 116,
        removed: 0
      },
      { path: 'apps/daemon/src/routes/tasks.ts', status: 'M', added: 15, removed: 0 },
      { path: 'apps/daemon/src/runtime.ts', status: 'M', added: 436, removed: 21 },
      { path: 'apps/web/src/api.ts', status: 'M', added: 7, removed: 0 },
      { path: 'apps/web/src/components/ComposerBox.tsx', status: 'M', added: 147, removed: 10 },
      { path: 'packages/protocol/src/index.ts', status: 'M', added: 491, removed: 0 }
    ]);

    expect(tree.map((n) => (n.kind === 'dir' ? n.label : n.name))).toEqual([
      'apps',
      'packages/protocol/src'
    ]);
    const appsNode = tree[0];
    expect(appsNode.kind).toBe('dir');
    if (appsNode.kind === 'dir') {
      expect(appsNode.fileCount).toBe(5);
      expect(appsNode.children.map((c) => (c.kind === 'dir' ? c.label : c.name))).toEqual([
        'daemon/src',
        'web/src'
      ]);
    }
  });

  it('clears context usage ring immediately after a /clear marker run', () => {
    const baseRun: Run = {
      id: 'run-1',
      taskId: 't1',
      agentId: 'antigravity',
      profileId: null,
      model: 'gemini-4-neon',
      executionMode: 'accept-edits',
      reasoningEffort: 'medium',
      transportUsed: 'acp',
      prompt: 'hi',
      parentNodeId: null,
      sessionId: 's1',
      status: 'completed',
      errorMessage: null,
      inputTokens: 21800,
      outputTokens: 120,
      contextUsedTokens: 21800,
      contextWindowSize: 1_000_000,
      startedAt: new Date().toISOString(),
      endedAt: new Date().toISOString()
    };
    expect(computeTaskContextUsage({ activeModel: 'gemini-4-neon' }, [baseRun])?.usedTokens).toBe(
      21800
    );

    const clearMarker: Run = {
      ...baseRun,
      id: 'slash-abc12345',
      prompt: '/clear',
      inputTokens: 0,
      outputTokens: 0,
      contextUsedTokens: 0
    };
    expect(
      computeTaskContextUsage({ activeModel: 'gemini-4-neon' }, [baseRun, clearMarker])
    ).toBeNull();
  });
});
