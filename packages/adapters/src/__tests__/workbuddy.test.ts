import { getSlashCommandsForAgent, resolveProviderEndpointForAgent } from '@phasor/protocol';
import { describe, expect, it, vi } from 'vitest';
import {
  type AdapterDeltaEvent,
  type AdapterRunContext,
  type AdapterStreamEvent,
  buildWorkBuddyMcpConfigJson,
  createWorkBuddyStreamState,
  detectAgents,
  fetchWorkBuddyResourceSummary,
  getAdapter,
  processWorkBuddyStreamLine,
  readWorkBuddyLocalCatalog,
  resolveWorkBuddyCliPath,
  workbuddyAdapter
} from '../index.js';

function makeMockCtx() {
  const events: AdapterStreamEvent[] = [];
  const deltas: AdapterDeltaEvent[] = [];
  const onSessionId = vi.fn();
  const onUsage = vi.fn();
  const onCommandsUpdate = vi.fn();
  const ctx: AdapterRunContext = {
    cwd: process.cwd(),
    prompt: 'hello',
    envOverrides: {},
    signal: new AbortController().signal,
    mcpServers: [
      {
        name: 'phasor-workbench',
        command: 'node',
        args: ['phasor-mcp.cjs'],
        env: [
          { name: 'PHASOR_TASK_ID', value: 'task-42' },
          { name: 'PHASOR_DAEMON_URL', value: 'http://127.0.0.1:43120' }
        ]
      }
    ],
    onSessionId,
    onUsage,
    onCommandsUpdate,
    emit: (ev) => events.push(ev),
    emitDelta: (d) => deltas.push(d)
  };
  return { ctx, events, deltas, onSessionId, onUsage, onCommandsUpdate };
}

describe('WorkBuddy Adapter & Protocol Registration', () => {
  it('registers workbuddy as a first-class adapter with accurate capabilities and native slash commands', () => {
    expect(getAdapter('workbuddy')).toBe(workbuddyAdapter);
    expect(workbuddyAdapter.transport).toBe('stream-json');
    expect(workbuddyAdapter.capabilities?.supportsResume).toBe(true);
    expect(workbuddyAdapter.capabilities?.supportsMode).toBe(true);

    const cmds = getSlashCommandsForAgent('workbuddy');
    expect(cmds.some((c) => c.name === 'compact' && c.source === 'native')).toBe(true);
    expect(cmds.some((c) => c.name === 'review' && c.execution === 'native')).toBe(true);

    const resolved = resolveProviderEndpointForAgent(
      {
        protocol: 'anthropic',
        baseUrl: 'https://api.z.ai/api/anthropic',
        protocolBaseUrls: { openai: 'https://api.z.ai/api/coding/paas/v4' }
      },
      'workbuddy'
    );
    expect(resolved?.protocol).toBe('openai');
    expect(resolved?.baseUrl).toBe('https://api.z.ai/api/coding/paas/v4');
  });

  it('preserves exact hyphenated phasor-workbench key and env in --mcp-config JSON', () => {
    const { ctx } = makeMockCtx();
    const raw = buildWorkBuddyMcpConfigJson(ctx);
    expect(raw).toBeTruthy();
    const parsed = JSON.parse(raw!) as {
      mcpServers: Record<string, { env?: Record<string, string> }>;
    };
    expect(parsed.mcpServers['phasor-workbench']).toBeDefined();
    expect(parsed.mcpServers.phasor_workbench).toBeUndefined();
    expect(parsed.mcpServers['phasor-workbench'].env?.PHASOR_TASK_ID).toBe('task-42');
  });

  it('parses stream-json init, thinking/text deltas, normalized tool_use + subagent parentToolUseId, and usage', () => {
    const { ctx, events, deltas, onSessionId, onUsage, onCommandsUpdate } = makeMockCtx();
    const state = createWorkBuddyStreamState();

    processWorkBuddyStreamLine(
      JSON.stringify({
        type: 'system',
        subtype: 'init',
        session_id: 'wb-sess-1',
        slash_commands: ['compact', 'review', 'plan']
      }),
      state,
      ctx
    );
    expect(onSessionId).toHaveBeenCalledWith('wb-sess-1');
    expect(onCommandsUpdate).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ name: 'compact' })])
    );

    processWorkBuddyStreamLine(
      JSON.stringify({
        type: 'stream_event',
        event: {
          type: 'content_block_delta',
          delta: { type: 'thinking_delta', thinking: 'Checking files...' }
        }
      }),
      state,
      ctx
    );
    processWorkBuddyStreamLine(
      JSON.stringify({
        type: 'stream_event',
        event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Done!' } }
      }),
      state,
      ctx
    );
    expect(deltas).toHaveLength(3);
    expect(deltas[0].channel).toBe('thought');
    expect(deltas[1]).toMatchObject({ channel: 'thought', delta: '', done: true });
    expect(deltas[2].channel).toBe('message');

    processWorkBuddyStreamLine(
      JSON.stringify({
        type: 'assistant',
        parent_tool_use_id: 'parent-agent-1',
        message: {
          content: [
            {
              type: 'tool_use',
              id: 'call-1',
              name: 'Read',
              input: { file_path: 'src/app.ts', line: 12 }
            }
          ]
        }
      }),
      state,
      ctx
    );
    const toolEv = events.find((e) => e.type === 'tool_call');
    expect(toolEv?.meta?.acpKind).toBe('read');
    expect(toolEv?.meta?.parentToolUseId).toBe('parent-agent-1');
    expect(toolEv?.filePath).toBe('src/app.ts');

    processWorkBuddyStreamLine(
      JSON.stringify({
        type: 'result',
        is_error: false,
        usage: { input_tokens: 1200, output_tokens: 300 },
        modelUsage: { auto: { contextWindow: 168000 } }
      }),
      state,
      ctx
    );
    expect(onUsage).toHaveBeenCalledWith({
      inputTokens: 1200,
      outputTokens: 300,
      contextUsedTokens: 1500,
      contextWindowSize: 168000
    });
  });

  it('classifies auth_expired and rate_limited result errors cleanly', () => {
    const { ctx, events } = makeMockCtx();
    const state = createWorkBuddyStreamState();

    processWorkBuddyStreamLine(
      JSON.stringify({
        type: 'result',
        is_error: true,
        errors: ['Authentication required. Please use /login command to sign in to your account']
      }),
      state,
      ctx
    );
    expect(state.hadError).toBe(true);
    expect(events[0].type).toBe('error');
    expect(events[0].meta?.errorCategory).toBe('auth_expired');

    const { ctx: ctx2, events: events2 } = makeMockCtx();
    const state2 = createWorkBuddyStreamState();
    processWorkBuddyStreamLine(
      JSON.stringify({
        type: 'result',
        is_error: true,
        errors: ['HTTP 429 rate limit exceeded']
      }),
      state2,
      ctx2
    );
    expect(events2[0].type).toBe('rate_limited');
  });

  it('resolves bundled desktop CLI path in detectAgents without requiring workbuddy on PATH', () => {
    const cliPath = resolveWorkBuddyCliPath();
    const detected = detectAgents().find((a) => a.id === 'workbuddy');
    expect(detected).toBeDefined();
    expect(detected?.available).toBe(Boolean(cliPath));
    expect(detected?.commandPath).toBe(cliPath);
  });

  it('parses WorkBuddy resource summary response into credit balance and monthly quota percent', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: {
            Packages: [
              {
                PackageCode: 'trial',
                SubscriptionPackageName: '体验版',
                IsPaidUser: false,
                CycleTotalCapacity: '6855',
                CycleRemainCapacity: '1439.68',
                CycleUsedCapacity: '5415.32',
                CapacityUnit: 'credits'
              }
            ]
          }
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    try {
      const summary = await fetchWorkBuddyResourceSummary({
        accessToken: 'test-token',
        uid: '5484c4ad-0000'
      });
      expect(summary).not.toBeNull();
      expect(summary?.tierLabel).toBe('体验版');
      expect(summary?.remainCredits).toBe(1439.68);
      expect(summary?.remainingPercent).toBe(21);
      expect(summary?.usedPercent).toBe(79);
      expect(summary?.summaryText).toContain('1439.68');
      expect(summary?.summaryText).toContain('21%');
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('discovers local WorkBuddy models when ~/.workbuddy exists', () => {
    const catalog = readWorkBuddyLocalCatalog();
    expect(catalog.models.length).toBeGreaterThan(0);
    expect(catalog.defaultModel).toBeTruthy();
  });

  it('unwraps DeferExecuteTool wrapping phasor_delegate_agents with valid JSON content', () => {
    const { ctx, events } = makeMockCtx();
    const state = createWorkBuddyStreamState();
    processWorkBuddyStreamLine(
      JSON.stringify({
        type: 'assistant',
        message: {
          content: [
            {
              type: 'tool_use',
              id: 'call-defer-1',
              name: 'DeferExecuteTool',
              input: {
                toolName: 'mcp__phasor-workbench__phasor_delegate_agents',
                params: {
                  mode: 'dag',
                  summary: 'Create and review',
                  tasks: [{ id: 't1', agent: 'claude' }]
                }
              }
            }
          ]
        }
      }),
      state,
      ctx
    );
    expect(events).toHaveLength(1);
    expect(events[0].type).toBe('tool_call');
    expect(events[0].meta?.toolName).toBe('mcp__phasor-workbench__phasor_delegate_agents');
    expect(events[0].meta?.stepType).toBe('subagent');
    expect(() => JSON.parse(events[0].content)).not.toThrow();
  });

  it('sets meta.hasError on tool_result, ignores subagent stream_event deltas, and avoids duplicate message emit', () => {
    const { ctx, events, deltas } = makeMockCtx();
    const state = createWorkBuddyStreamState();

    // Subagent stream_event deltas must not leak into top-level stream
    processWorkBuddyStreamLine(
      JSON.stringify({
        type: 'stream_event',
        parent_tool_use_id: 'sub-parent-1',
        event: {
          type: 'content_block_delta',
          delta: { type: 'text_delta', text: 'SUBAGENT_SECRET_DELTA' }
        }
      }),
      state,
      ctx
    );
    expect(deltas).toHaveLength(0);

    // Top-level stream delta followed by assistant + result must not duplicate message emission
    processWorkBuddyStreamLine(
      JSON.stringify({
        type: 'stream_event',
        event: {
          type: 'content_block_delta',
          delta: { type: 'text_delta', text: 'Final answer' }
        }
      }),
      state,
      ctx
    );
    processWorkBuddyStreamLine(
      JSON.stringify({
        type: 'assistant',
        message: { content: [{ type: 'text', text: 'Final answer' }] }
      }),
      state,
      ctx
    );
    processWorkBuddyStreamLine(
      JSON.stringify({
        type: 'result',
        is_error: false,
        result: 'Final answer'
      }),
      state,
      ctx
    );
    expect(events.filter((e) => e.type === 'message')).toHaveLength(0);
    expect(deltas.filter((d) => d.channel === 'message' && d.delta)).toHaveLength(1);
    expect(deltas.some((d) => d.channel === 'message' && d.done === true)).toBe(true);

    // tool_result must preserve is_error into meta.hasError
    processWorkBuddyStreamLine(
      JSON.stringify({
        type: 'assistant',
        message: {
          content: [{ type: 'tool_use', id: 'tc-err-1', name: 'Bash', input: { command: 'false' } }]
        }
      }),
      state,
      ctx
    );
    processWorkBuddyStreamLine(
      JSON.stringify({
        type: 'user',
        message: {
          content: [
            { type: 'tool_result', tool_use_id: 'tc-err-1', is_error: true, content: 'exit 1' }
          ]
        }
      }),
      state,
      ctx
    );
    const errResult = events.find((e) => e.type === 'tool_result');
    expect(errResult?.meta?.hasError).toBe(true);
    expect(errResult?.meta?.toolCallId).toBe('tc-err-1');
  });
});
