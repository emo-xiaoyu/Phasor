import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { EventNode, Task } from '@phasor/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import {
  collectTaskSubagentTraces,
  extractInlineSubagentTraces,
  parseAntigravityTranscriptJsonl,
  parseCodexRolloutJsonl
} from '../services/subagent-trace.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    } catch {
      // Ignore Windows handle release lag
    }
  }
});

describe('subagent-trace', () => {
  it('parses Antigravity subagent transcript JSONL into structured steps', () => {
    const jsonl = [
      JSON.stringify({
        step_index: 1,
        type: 'PLANNER_RESPONSE',
        status: 'DONE',
        model: 'gemini-4-neon-medium',
        input_tokens: 1200,
        output_tokens: 340,
        thinking: 'Checking storage.ts for path traversal issues',
        tool_calls: [
          {
            name: 'read_file',
            args: { Path: 'D:/Phasor/packages/core/src/storage.ts', StartLine: 1, EndLine: 80 }
          },
          { name: 'edit_file', args: { Path: 'D:/Phasor/packages/core/src/storage.ts' } },
          { name: 'run_command', args: { CommandLine: 'pnpm test' } }
        ]
      }),
      JSON.stringify({
        step_index: 2,
        type: 'PLANNER_RESPONSE',
        status: 'DONE',
        input_tokens: 400,
        output_tokens: 120,
        tool_calls: [{ name: 'send_message', args: { Message: 'Audit complete: 2 findings.' } }]
      })
    ].join('\n');

    const trace = parseAntigravityTranscriptJsonl(jsonl, {
      conversationId: '2a35a59c-9b3a-4408-a88c-1b787673408e',
      role: 'Core & Protocol Reviewer',
      typeName: 'research',
      state: 'SUBAGENT_STATE_ALIVE'
    });

    expect(trace.role).toBe('Core & Protocol Reviewer');
    expect(trace.model).toBe('gemini-4-neon-medium');
    expect(trace.inputTokens).toBe(1600);
    expect(trace.outputTokens).toBe(460);
    expect(trace.state).toBe('completed');
    expect(trace.steps.map((s) => s.kind)).toEqual([
      'thought',
      'read',
      'edit',
      'command',
      'message'
    ]);
    expect(trace.steps[1].filePath).toBe('D:/Phasor/packages/core/src/storage.ts');
    expect(trace.steps[2].filePath).toBe('D:/Phasor/packages/core/src/storage.ts');
    expect(trace.steps[3].detail).toBe('pnpm test');
  });

  it('extracts inline nested subagent steps via parentToolUseId', () => {
    const nodes: EventNode[] = [
      {
        id: 'n1',
        taskId: 't1',
        runId: 'r1',
        parentId: null,
        type: 'tool_call',
        agentId: 'claude',
        title: 'Claude Tool: Agent',
        content: JSON.stringify({ description: 'Security Auditor', subagent_type: 'research' }),
        meta: { toolCallId: 'toolu_sub_01', toolName: 'Agent' },
        createdAt: '2026-12-07T14:00:00Z'
      },
      {
        id: 'n2',
        taskId: 't1',
        runId: 'r1',
        parentId: 'n1',
        type: 'thought',
        agentId: 'claude',
        title: 'Claude Thinking',
        content: 'Inspecting middleware auth rules',
        meta: { parentToolUseId: 'toolu_sub_01' },
        createdAt: '2026-12-07T14:00:01Z'
      },
      {
        id: 'n3',
        taskId: 't1',
        runId: 'r1',
        parentId: 'n2',
        type: 'tool_call',
        agentId: 'claude',
        title: 'Claude Tool: Read',
        content: JSON.stringify({ file_path: 'D:/Phasor/apps/daemon/src/routes/middleware.ts' }),
        meta: { parentToolUseId: 'toolu_sub_01', toolName: 'Read' },
        createdAt: '2026-12-07T14:00:02Z'
      }
    ];

    const traces = extractInlineSubagentTraces(nodes);
    expect(traces).toHaveLength(1);
    expect(traces[0].conversationId).toBe('toolu_sub_01');
    expect(traces[0].role).toBe('Security Auditor');
    expect(traces[0].steps.map((s) => s.kind)).toEqual(['thought', 'read']);
    expect(traces[0].steps[1].filePath).toBe('D:/Phasor/apps/daemon/src/routes/middleware.ts');
  });

  it('collects Antigravity brain subagent traces safely from disk', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-subtrace-'));
    tempDirs.push(tmpRoot);

    const parentSid = 'f95f5118-6e79-41d7-9d8f-a3994733ba52';
    const childSid = '2a35a59c-9b3a-4408-a88c-1b787673408e';

    const subDir = path.join(tmpRoot, parentSid, '.system_generated', 'subagents');
    const childLogDir = path.join(tmpRoot, childSid, '.system_generated', 'logs');
    fs.mkdirSync(subDir, { recursive: true });
    fs.mkdirSync(childLogDir, { recursive: true });

    fs.writeFileSync(
      path.join(subDir, `${childSid}.json`),
      JSON.stringify({
        conversationId: childSid,
        subagentDescriptor: { typeName: 'research', role: 'Core Reviewer' },
        state: 'SUBAGENT_STATE_ALIVE'
      })
    );
    // Malicious path traversal attempt must be ignored
    fs.writeFileSync(
      path.join(subDir, 'bad.json'),
      JSON.stringify({
        conversationId: '../../etc/passwd',
        subagentDescriptor: { typeName: 'research', role: 'Bad' }
      })
    );
    fs.writeFileSync(
      path.join(childLogDir, 'transcript.jsonl'),
      JSON.stringify({
        step_index: 1,
        type: 'PLANNER_RESPONSE',
        status: 'DONE',
        thinking: 'Reading package.json',
        tool_calls: [{ name: 'read_file', args: { Path: 'D:/Phasor/package.json' } }]
      })
    );

    const fakeTask = {
      id: 't1',
      sessionIds: { antigravity: parentSid }
    } as unknown as Task;

    const traces = collectTaskSubagentTraces(fakeTask, [], { brainRoots: [tmpRoot] });
    expect(traces).toHaveLength(1);
    expect(traces[0].conversationId).toBe(childSid);
    expect(traces[0].steps).toHaveLength(2);
    expect(traces[0].steps[1].kind).toBe('read');
  });

  it('parses Codex CLI child-thread rollout JSONL and resolves it from receiverThreadIds', () => {
    const tmpCodex = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-codex-rollout-'));
    tempDirs.push(tmpCodex);
    const childThreadId = '01a25980-5a9f-7b12-aba5-c2202a1a50fe';
    const dayDir = path.join(tmpCodex, '2026', '12', '10');
    fs.mkdirSync(dayDir, { recursive: true });

    const rolloutJsonl = [
      JSON.stringify({ type: 'turn_context', payload: { model: 'gpt-5.4' } }),
      JSON.stringify({
        type: 'response_item',
        timestamp: '2026-12-10T10:00:01Z',
        payload: { type: 'reasoning', summary: [{ text: 'Inspecting daemon routes' }] }
      }),
      JSON.stringify({
        type: 'response_item',
        timestamp: '2026-12-10T10:00:02Z',
        payload: {
          type: 'function_call',
          name: 'read_file',
          arguments: JSON.stringify({ path: 'apps/daemon/src/runtime.ts' })
        }
      }),
      JSON.stringify({
        type: 'response_item',
        timestamp: '2026-12-10T10:00:03Z',
        payload: {
          type: 'message',
          role: 'assistant',
          content: [{ type: 'output_text', text: 'Found 1 bug in runtime.ts' }]
        }
      }),
      JSON.stringify({
        type: 'token_usage_record',
        payload: { thread_token_usage: { input_tokens: 900, output_tokens: 180 } }
      }),
      JSON.stringify({ type: 'event_msg', payload: { type: 'task_complete' } })
    ].join('\n');

    fs.writeFileSync(
      path.join(dayDir, `rollout-2026-12-10T10-00-00-${childThreadId}.jsonl`),
      rolloutJsonl
    );

    const direct = parseCodexRolloutJsonl(rolloutJsonl, {
      threadId: childThreadId,
      role: 'Codex Reviewer'
    });
    expect(direct.state).toBe('completed');
    expect(direct.model).toBe('gpt-5.4');
    expect(direct.inputTokens).toBe(900);
    expect(direct.steps.map((s) => s.kind)).toEqual(['thought', 'read', 'message']);

    const nodes: EventNode[] = [
      {
        id: 'cx1',
        taskId: 't1',
        runId: 'r1',
        parentId: null,
        type: 'tool_call',
        agentId: 'codex',
        title: 'Codex Subagent: Backend Auditor',
        content: JSON.stringify({ role: 'Backend Auditor', receiverThreadIds: [childThreadId] }),
        meta: {
          toolCallId: 'call_cx_1',
          toolName: 'spawn_agent',
          stepType: 'subagent',
          subagentRole: 'Backend Auditor',
          receiverThreadIds: [childThreadId]
        },
        createdAt: '2026-12-10T10:00:00Z'
      }
    ];
    const fakeTask = { id: 't1', sessionIds: {} } as unknown as Task;
    const collected = collectTaskSubagentTraces(fakeTask, nodes, {
      brainRoots: [],
      codexSessionRoots: [tmpCodex]
    });
    expect(collected).toHaveLength(1);
    expect(collected[0].conversationId).toBe(childThreadId);
    expect(collected[0].role).toBe('Backend Auditor');
    expect(collected[0].steps).toHaveLength(3);
  });

  it('tracks live running vs completed state for Pi / DSH / OpenCode inline subagent streams', () => {
    const nodes: EventNode[] = [
      {
        id: 'p1',
        taskId: 't1',
        runId: 'r1',
        parentId: null,
        type: 'tool_call',
        agentId: 'pi',
        title: 'Pi Subagent: 安全审计',
        content: JSON.stringify({ role: '安全审计', prompt: 'Audit auth' }),
        meta: {
          toolCallId: 'pi_call_1',
          toolName: 'invoke_subagent',
          stepType: 'subagent',
          subagentRole: '安全审计',
          subagentType: 'pi-subagent'
        },
        createdAt: '2026-12-10T10:05:00Z'
      },
      {
        id: 'p2',
        taskId: 't1',
        runId: 'r1',
        parentId: 'p1',
        type: 'tool_call',
        agentId: 'pi',
        title: 'Pi Subagent Tool: read_file',
        content: JSON.stringify({ path: 'packages/core/src/storage.ts' }),
        meta: {
          parentToolUseId: 'pi_call_1',
          subagentRole: '安全审计',
          toolName: 'read_file'
        },
        createdAt: '2026-12-10T10:05:01Z'
      }
    ];

    const runningTraces = extractInlineSubagentTraces(nodes);
    expect(runningTraces).toHaveLength(1);
    expect(runningTraces[0].role).toBe('安全审计');
    expect(runningTraces[0].state).toBe('running');
    expect(runningTraces[0].steps[0].kind).toBe('read');

    // Once matching tool_result arrives, state transitions to completed
    nodes.push({
      id: 'p3',
      taskId: 't1',
      runId: 'r1',
      parentId: 'p2',
      type: 'tool_result',
      agentId: 'pi',
      title: 'Pi Subagent Result: 安全审计',
      content: 'Audit done.',
      meta: { toolCallId: 'pi_call_1', toolName: 'invoke_subagent' },
      createdAt: '2026-12-10T10:05:05Z'
    });
    const doneTraces = extractInlineSubagentTraces(nodes);
    expect(doneTraces[0].state).toBe('completed');
  });
});
