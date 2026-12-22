import type { EventNode } from '@phasor/protocol';
import { describe, expect, it } from 'vitest';
import { extractSubagentWorkers, summarizeLatestAgentActivity } from '../subagent-tracker.js';

function mkNode(partial: Partial<EventNode> & { id: string; type: EventNode['type'] }): EventNode {
  return {
    taskId: 't1',
    runId: 'r1',
    parentId: null,
    agentId: 'antigravity',
    title: '',
    content: '',
    meta: {},
    createdAt: '2026-12-07T12:00:00.000Z',
    ...partial
  };
}

describe('subagent-tracker', () => {
  it('tracks parallel subagents, avoids tool_result duplicates, and marks completed on wakeup', () => {
    const nodes: EventNode[] = [
      mkNode({
        id: 'n1',
        type: 'tool_call',
        title: 'invoke_subagent',
        meta: { toolName: 'invoke_subagent', toolCallId: 'c1' },
        content: JSON.stringify({
          parameters: {
            Role: 'Core & Protocol Reviewer',
            TypeName: 'research',
            Prompt: 'Review packages/core and packages/protocol'
          }
        })
      }),
      // Duplicate tool_result acknowledgement without new subagentInfo should NOT add a second "Subagent"
      mkNode({
        id: 'n2',
        type: 'tool_result',
        title: 'invoke_subagent',
        meta: { toolName: 'invoke_subagent', toolCallId: 'c1' },
        content: JSON.stringify({ conversationId: 'conv-1' })
      }),
      mkNode({
        id: 'n3',
        type: 'tool_call',
        title: 'invoke_subagent',
        meta: { toolName: 'invoke_subagent', toolCallId: 'c2' },
        content: JSON.stringify({
          parameters: {
            Role: 'Daemon & Security Reviewer',
            TypeName: 'research',
            Prompt: 'Audit apps/daemon routes'
          }
        })
      }),
      mkNode({
        id: 'n4',
        type: 'tool_result',
        title: 'system_message',
        meta: { toolName: 'system_message' },
        content: 'Core & Protocol review completed with 0 critical issues.',
        createdAt: '2026-12-07T12:01:30.000Z'
      })
    ];

    const workers = extractSubagentWorkers(nodes, false);
    expect(workers.length).toBe(2);
    expect(workers[0].role).toBe('Core & Protocol Reviewer');
    expect(workers[0].status).toBe('completed');
    expect(workers[0].resultPreview).toContain('0 critical issues');
    expect(workers[1].role).toBe('Daemon & Security Reviewer');
    expect(workers[1].status).toBe('running');
  });

  it('summarizes the latest activity of a dispatched agent', () => {
    const nodes: EventNode[] = [
      mkNode({
        id: 'n1',
        type: 'tool_call',
        title: 'run_command',
        meta: { toolName: 'run_command' }
      })
    ];
    expect(summarizeLatestAgentActivity(nodes, true)).toBe('正在调用 run_command');
    expect(summarizeLatestAgentActivity(nodes, false)).toBe('Running run_command');

    const rateLimitNodes: EventNode[] = [
      mkNode({
        id: 'n2',
        type: 'error',
        title: 'Grok Rate Limit',
        content: 'API error status=429 Too Many Requests: free usage exhausted'
      })
    ];
    expect(summarizeLatestAgentActivity(rateLimitNodes, true)).toBe('触发速率限制（Rate limited）');
    expect(summarizeLatestAgentActivity(rateLimitNodes, false)).toBe('Rate limited (quota / 429)');

    const cancelledNodes: EventNode[] = [
      mkNode({
        id: 'n3',
        type: 'error',
        title: 'Run Cancelled',
        content: 'Stopped by user.',
        meta: { aborted: true }
      })
    ];
    expect(summarizeLatestAgentActivity(cancelledNodes, true)).toBe('已取消执行');
    expect(summarizeLatestAgentActivity(cancelledNodes, false)).toBe('Run cancelled');

    expect(
      summarizeLatestAgentActivity([], true, {
        latestRun: { status: 'failed', errorMessage: 'Worker rate_limited (429)' }
      })
    ).toBe('触发速率限制（Rate limited）');

    expect(summarizeLatestAgentActivity([], true, { hydrated: false })).toBe('加载中...');
    expect(summarizeLatestAgentActivity([], false, { hydrated: false })).toBe('Loading...');
    expect(summarizeLatestAgentActivity([], true, { taskStatus: 'failed', hydrated: true })).toBe(
      '执行异常'
    );
  });

  it('tracks Claude Code Task/Agent subagents and ignores Phasor sub-topic spawn_worker & subagent_supervisor calls', () => {
    const nodes: EventNode[] = [
      mkNode({
        id: 't1',
        type: 'tool_call',
        title: 'Task',
        meta: { toolName: 'Task', toolCallId: 'tc-1' },
        content: JSON.stringify({
          input: {
            description: 'Explore auth module',
            subagent_type: 'Explore',
            prompt: 'Inspect authentication flows'
          }
        })
      }),
      mkNode({
        id: 't2',
        type: 'tool_call',
        title: 'phasor_spawn_worker',
        meta: { toolName: 'phasor_spawn_worker', toolCallId: 'tc-2' },
        content: JSON.stringify({
          input: {
            title: 'Backend API Reviewer',
            agentId: 'codex',
            prompt: 'Review daemon REST routes'
          }
        })
      }),
      mkNode({
        id: 't3',
        type: 'tool_call',
        title: 'Pi Tool: subagent_supervisor',
        meta: { toolName: 'subagent_supervisor', stepType: 'subagent', toolCallId: 'tc-3' },
        content: JSON.stringify({ role: 'Subagent', prompt: '' })
      })
    ];

    const workers = extractSubagentWorkers(nodes, false);
    expect(workers.length).toBe(1);
    expect(workers[0].role).toBe('Explore auth module');
    expect(workers[0].typeName).toBe('Explore');
  });

  it('ignores nested parentToolUseId child events and marks Pi/DSH/OpenCode workers done on tool_result', () => {
    const nodes: EventNode[] = [
      mkNode({
        id: 'p1',
        agentId: 'pi',
        type: 'tool_call',
        title: 'Pi Subagent: Security Audit',
        meta: {
          toolCallId: 'pi-tc-1',
          toolName: 'invoke_subagent',
          stepType: 'subagent',
          subagentRole: 'Security Audit',
          subagentType: 'pi-subagent'
        },
        content: JSON.stringify({ role: 'Security Audit', prompt: 'Check routes' })
      }),
      // Nested child tool_call inside the subagent must NOT be treated as a new top-level worker
      mkNode({
        id: 'p2',
        agentId: 'pi',
        type: 'tool_call',
        title: 'Pi Subagent Tool: read_file',
        meta: {
          parentToolUseId: 'pi-tc-1',
          toolName: 'read_file'
        },
        content: JSON.stringify({ path: 'apps/daemon/src/runtime.ts' })
      }),
      mkNode({
        id: 'p3',
        agentId: 'pi',
        type: 'tool_result',
        title: 'Pi Subagent Result: Security Audit',
        meta: { toolCallId: 'pi-tc-1', toolName: 'invoke_subagent' },
        content: 'Security audit found 0 issues.',
        createdAt: '2026-12-07T12:00:45.000Z'
      })
    ];

    const workers = extractSubagentWorkers(nodes, false);
    expect(workers).toHaveLength(1);
    expect(workers[0].role).toBe('Security Audit');
    expect(workers[0].callId).toBe('pi-tc-1');
    expect(workers[0].status).toBe('completed');
    expect(workers[0].resultPreview).toContain('0 issues');
  });

  it('expands OMP batch task({ tasks: [...] }) into individual subagent worker cards', () => {
    const nodes: EventNode[] = [
      mkNode({
        id: 'omp-1',
        agentId: 'omp',
        type: 'tool_call',
        title: 'OMP Subagent: Greeter1, Greeter2, Greeter3, Greeter4',
        meta: { toolCallId: 'omp-call-1', toolName: 'task', stepType: 'subagent' },
        content: JSON.stringify({
          agent: 'task',
          tasks: [
            { name: 'Greeter1', task: 'Say hi as Greeter1' },
            { name: 'Greeter2', task: 'Say hi as Greeter2' },
            { name: 'Greeter3', task: 'Say hi as Greeter3' },
            { name: 'Greeter4', task: 'Say hi as Greeter4' }
          ]
        })
      }),
      mkNode({
        id: 'omp-2',
        agentId: 'omp',
        type: 'tool_result',
        title: 'OMP Tool Result: task',
        meta: { toolCallId: 'omp-call-1', toolName: 'task' },
        content: 'All 4 greeters replied.',
        createdAt: '2026-12-07T12:00:17.000Z'
      })
    ];

    const workers = extractSubagentWorkers(nodes, false);
    expect(workers).toHaveLength(4);
    expect(workers.map((w) => w.role)).toEqual(['Greeter1', 'Greeter2', 'Greeter3', 'Greeter4']);
    expect(workers.every((w) => w.status === 'completed')).toBe(true);
  });
});
