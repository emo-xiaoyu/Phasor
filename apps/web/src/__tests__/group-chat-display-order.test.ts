import type { EventNode, Run } from '@phasor/protocol';
import { describe, expect, it } from 'vitest';
import {
  buildChatDisplayItems,
  detectActiveMediaGeneration
} from '../components/SessionConversationPane';

function makeNode(partial: Partial<EventNode> & Pick<EventNode, 'id' | 'runId' | 'type' | 'agentId'>): EventNode {
  return {
    taskId: 'task-grp-1',
    parentId: null,
    title: partial.type,
    content: '',
    meta: {},
    createdAt: '2026-12-29T15:00:00.000Z',
    ...partial
  };
}

describe('Agent Group Chat display ordering', () => {
  it('orders parallel replies by first visible output rather than hidden thinking start and omits empty thinking placeholders', () => {
    const runs = new Map<string, Run>();
    const nodes: EventNode[] = [
      makeNode({ id: 'p1', runId: 'r-user', type: 'prompt', agentId: 'codebuddy', content: '下一步开发什么？' }),
      // All 3 start thinking in parallel: CodeBuddy -> OMP -> Codex
      makeNode({ id: 't1', runId: 'r-cb', type: 'thought', agentId: 'codebuddy', content: 'thinking...' }),
      makeNode({ id: 't2', runId: 'r-omp', type: 'thought', agentId: 'omp', content: 'long deep thinking...' }),
      makeNode({ id: 't3', runId: 'r-codex', type: 'thought', agentId: 'codex', content: 'checking repo...' }),
      // CodeBuddy speaks first
      makeNode({ id: 'm1', runId: 'r-cb', type: 'message', agentId: 'codebuddy', content: '我的判断：做可靠性里程碑' }),
      // Codex speaks second while OMP is STILL thinking!
      makeNode({ id: 'm3', runId: 'r-codex', type: 'message', agentId: 'codex', content: '同意，先做可靠执行闭环' })
    ];

    // Mid-wave: OMP has NOT spoken yet, so only [prompt, codebuddy, codex] appear — zero empty OMP placeholder in the middle!
    const midWave = buildChatDisplayItems(nodes, runs, undefined, true);
    expect(midWave.map((it) => (it.kind === 'assistant_turn' ? it.agentId : it.kind))).toEqual([
      'single',
      'codebuddy',
      'codex'
    ]);

    // Silent reaction-only member never reserves a blank message slot
    nodes.push(
      makeNode({
        id: 'm-silent',
        runId: 'r-ag',
        type: 'message',
        agentId: 'antigravity',
        content: '<phasor-react emoji="👍"/> <phasor-silent/>'
      })
    );

    // Finally OMP finishes thinking and speaks -> naturally appends at the bottom (after Codex)!
    nodes.push(
      makeNode({ id: 'm2', runId: 'r-omp', type: 'message', agentId: 'omp', content: '我补充一个可观测性建议' })
    );

    const settled = buildChatDisplayItems(nodes, runs, undefined, true);
    expect(settled.map((it) => (it.kind === 'assistant_turn' ? it.agentId : it.kind))).toEqual([
      'single',
      'codebuddy',
      'codex',
      'omp'
    ]);
  });

  it('detects active media-generation tools and promotes running group turns to show the latent decoder card', () => {
    const runningRun: Run = {
      id: 'r-img',
      taskId: 'task-grp-1',
      agentId: 'codex',
      profileId: null,
      model: null,
      executionMode: 'full-auto',
      reasoningEffort: 'medium',
      transportUsed: null,
      prompt: '画一只小猫',
      parentNodeId: null,
      sessionId: null,
      status: 'running',
      errorMessage: null,
      inputTokens: null,
      outputTokens: null,
      contextUsedTokens: null,
      contextWindowSize: null,
      startedAt: '2026-12-29T15:00:00.000Z',
      endedAt: null
    };
    const runs = new Map<string, Run>([['r-img', runningRun]]);

    const imgToolCall = makeNode({
      id: 'tc-1',
      runId: 'r-img',
      type: 'tool_call',
      agentId: 'codex',
      title: 'image_gen.generation',
      meta: { toolCallId: 'call-1', toolName: 'image_gen' }
    });
    expect(detectActiveMediaGeneration([imgToolCall])).toEqual({ kind: 'image' });

    const excelToolCall = makeNode({
      id: 'tc-2',
      runId: 'r-img',
      type: 'tool_call',
      agentId: 'codex',
      title: 'Write file',
      content: 'python openpyxl export reports/q4_revenue.xlsx',
      meta: { toolCallId: 'call-2', toolName: 'bash' }
    });
    expect(detectActiveMediaGeneration([excelToolCall])).toEqual({
      kind: 'excel',
      subtitle: 'q4_revenue.xlsx'
    });

    const svgToolCall = makeNode({
      id: 'tc-3',
      runId: 'r-img',
      type: 'tool_call',
      agentId: 'codex',
      title: 'write_file',
      content: 'create assets/arch_diagram.svg',
      meta: { toolCallId: 'call-3', toolName: 'write_file' }
    });
    expect(detectActiveMediaGeneration([svgToolCall])).toEqual({
      kind: 'svg',
      subtitle: 'arch_diagram.svg'
    });

    const htmlToolCall = makeNode({
      id: 'tc-4',
      runId: 'r-img',
      type: 'tool_call',
      agentId: 'codex',
      title: 'write_file',
      content: 'save preview/dashboard.html',
      meta: { toolCallId: 'call-4', toolName: 'write_file' }
    });
    expect(detectActiveMediaGeneration([htmlToolCall])).toEqual({
      kind: 'html',
      subtitle: 'dashboard.html'
    });

    // Running group turn with an active image_gen tool call is promoted so the LatentMatrixLoader renders immediately
    const promoted = buildChatDisplayItems(
      [
        makeNode({ id: 'p1', runId: 'r-user', type: 'prompt', agentId: 'codex', content: '画一只小猫' }),
        imgToolCall
      ],
      runs,
      undefined,
      true
    );
    expect(promoted.map((it) => (it.kind === 'assistant_turn' ? it.agentId : it.kind))).toEqual([
      'single',
      'codex'
    ]);

    // Once the matching tool_result arrives, activeMediaGeneration clears cleanly
    const resolved = detectActiveMediaGeneration([
      imgToolCall,
      makeNode({
        id: 'tr-1',
        runId: 'r-img',
        type: 'tool_result',
        agentId: 'codex',
        meta: { toolCallId: 'call-1' }
      })
    ]);
    expect(resolved).toBeNull();
  });

  it('suppresses user-cancelled Run Cancelled error nodes in Agent Group Chat stream', () => {
    const runs = new Map<string, Run>();
    const items = buildChatDisplayItems(
      [
        makeNode({ id: 'p1', runId: 'r-user', type: 'prompt', agentId: 'codex', content: '谁帮我打开浏览器' }),
        makeNode({ id: 'm1', runId: 'r-codex', type: 'message', agentId: 'codex', content: '我来打开浏览器。' }),
        makeNode({
          id: 'e1',
          runId: 'r-ag',
          type: 'error',
          agentId: 'antigravity',
          title: 'Run Cancelled',
          content: 'Run cancelled by user',
          meta: { aborted: true }
        })
      ],
      runs,
      undefined,
      true
    );
    expect(items.map((it) => (it.kind === 'assistant_turn' ? it.agentId : it.kind))).toEqual([
      'single',
      'codex'
    ]);
  });
});
