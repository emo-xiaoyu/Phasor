import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { EventNode, Task } from '@phasor/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import {
  collectTaskSubagentTraces,
  extractInlineSubagentTraces,
  parseAntigravityTranscriptJsonl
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
          { name: 'read_file', args: { Path: 'D:/Phasor/packages/core/src/storage.ts', StartLine: 1, EndLine: 80 } },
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
        tool_calls: [
          { name: 'send_message', args: { Message: 'Audit complete: 2 findings.' } }
        ]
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
});
