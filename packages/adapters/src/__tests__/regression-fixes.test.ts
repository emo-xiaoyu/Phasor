import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import type { CustomAcpAgentConfig, QuotaProfile } from '@phasor/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createCustomAcpAdapter,
  getCustomAcpAdapter,
  listCustomAcpAdapters,
  syncCustomAcpAgents
} from '../acp-registry.js';
import { antigravityAdapter } from '../antigravity.js';
import { claudeAdapter } from '../claude.js';
import { codebuddyAdapter } from '../codebuddy.js';
import {
  buildCodexExecFallbackArgs,
  codexAdapter,
  extractCodexUsageReport,
  saveCodexGeneratedImageFromItem,
  stripInternalCitationMarkers
} from '../codex.js';
import {
  clearDiscoveryCache,
  discoverAgentsAsync,
  invalidateAntigravityProbeCache,
  setDiscoveryCacheFile
} from '../discovery.js';
import { geminiAdapter } from '../gemini.js';
import {
  ensureManagedDshRunner,
  getIsolatedSlotDirIfOwned,
  inspectQuotaProfileAuth,
  startAgentLoginFlow
} from '../lifecycle.js';
import {
  clearResolvedBinaryCache,
  resolveSpawnTarget,
  setCustomCommandPaths,
  unwrapPosixCandidate
} from '../process-helper.js';
import {
  normalizeAiSdkAnthropicBaseUrl,
  normalizeAnthropicSdkBaseUrl,
  normalizeOpenAiBaseUrl
} from '../provider-helper.js';
import { disposeAcpSessionPool, runAcpSession } from '../transports/acp.js';
import {
  startOpenAiResponsesBridge,
  translateResponsesRequestToChat
} from '../transports/openai-responses-bridge.js';
import type {
  AdapterDeltaEvent,
  AdapterStreamEvent,
  AdapterUsageReport,
  AgentAdapter
} from '../types.js';
import { workbuddyAdapter } from '../workbuddy.js';

const tempDirs: string[] = [];

function makeCustomAcpConfig(
  overrides: Partial<CustomAcpAgentConfig> & Pick<CustomAcpAgentConfig, 'id' | 'label' | 'command'>
): CustomAcpAgentConfig {
  return {
    args: ['acp'],
    env: {},
    defaultModel: null,
    models: [],
    description: '',
    installCommand: null,
    presetId: null,
    enabled: true,
    showInStatusBar: false,
    ...overrides
  };
}

function makeQuotaProfile(
  overrides: Partial<QuotaProfile> & Pick<QuotaProfile, 'id' | 'name' | 'agentId'>
): QuotaProfile {
  return {
    envOverrides: {},
    quotaUsedPercent: 0,
    status: 'healthy',
    isDefault: false,
    autoFallback: true,
    fallbackAgentId: null,
    fallbackProfileId: null,
    updatedAt: new Date().toISOString(),
    ...overrides
  };
}

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function startMockHttpServer(
  handler: (req: http.IncomingMessage, res: http.ServerResponse, body: string) => void
): Promise<{ url: string; close: () => Promise<void> }> {
  return new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const c of req) {
        chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
      }
      handler(req, res, Buffer.concat(chunks).toString('utf8'));
    });
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo;
      resolve({
        url: `http://127.0.0.1:${addr.port}`,
        close: () =>
          new Promise<void>((resClose) => {
            server.close(() => resClose());
            server.closeAllConnections?.();
          })
      });
    });
  });
}

afterEach(() => {
  setCustomCommandPaths({});
  clearResolvedBinaryCache();
  clearDiscoveryCache();
  invalidateAntigravityProbeCache();
  syncCustomAcpAgents([]);
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      try {
        fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 40 });
      } catch {
        // Ignore transient Windows handle release delay
      }
    }
  }
});

describe('Claude subagent stream_event isolation', () => {
  it('suppresses subagent text/thinking stream deltas while preserving parentToolUseId on structured events', async () => {
    const tmpDir = makeTempDir('phasor-claude-subagent-');
    const mockClaude = path.join(tmpDir, 'mock-claude.cjs');
    fs.writeFileSync(
      mockClaude,
      `
const emit = (o) => process.stdout.write(JSON.stringify(o) + '\\n');
emit({ type: 'system', subtype: 'init', session_id: 'claude-sess-1' });
emit({
  type: 'stream_event',
  parent_tool_use_id: 'tool-sub-1',
  event: { type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: 'SUB_THOUGHT' } }
});
emit({
  type: 'stream_event',
  parent_tool_use_id: 'tool-sub-1',
  event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'SUB_TEXT' } }
});
emit({
  type: 'assistant',
  parent_tool_use_id: 'tool-sub-1',
  message: {
    content: [{ type: 'text', text: 'Subagent internal report' }],
    usage: { input_tokens: 99999, output_tokens: 8888 }
  }
});
emit({
  type: 'stream_event',
  event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'TOP_LEVEL_REPLY' } }
});
emit({
  type: 'assistant',
  message: {
    content: [{ type: 'text', text: 'TOP_LEVEL_REPLY' }],
    usage: { input_tokens: 120, output_tokens: 30 }
  }
});
emit({ type: 'result', subtype: 'success', is_error: false, result: 'TOP_LEVEL_REPLY' });
process.exit(0);
`,
      'utf8'
    );

    setCustomCommandPaths({ claude: mockClaude });
    const events: AdapterStreamEvent[] = [];
    const deltas: AdapterDeltaEvent[] = [];
    const usages: AdapterUsageReport[] = [];

    await claudeAdapter.run({
      cwd: tmpDir,
      prompt: 'test subagent isolation',
      envOverrides: {},
      signal: new AbortController().signal,
      emit: (e) => events.push(e),
      emitDelta: (d) => deltas.push(d),
      onUsage: (u) => usages.push(u)
    });

    const deltaText = deltas.map((d) => d.delta).join('');
    expect(deltaText).toContain('TOP_LEVEL_REPLY');
    expect(deltaText).not.toContain('SUB_THOUGHT');
    expect(deltaText).not.toContain('SUB_TEXT');

    const subMsg = events.find((e) => e.content === 'Subagent internal report');
    expect(subMsg?.meta?.parentToolUseId).toBe('tool-sub-1');
    // Subagent usage (99999+8888) must not overwrite top-level context usage (150)
    expect(usages.some((u) => u.contextUsedTokens === 108887)).toBe(false);
    expect(usages.some((u) => u.contextUsedTokens === 150)).toBe(true);
  });
});

describe('ACP warm-pool fresh session & permission reject option mapping', () => {
  it('starts a fresh session when resumeSessionId is omitted on the same poolKey and reuses only on matching resumeSessionId', async () => {
    const tmpDir = makeTempDir('phasor-acp-warm-');
    const mockScript = path.join(tmpDir, 'mock-acp-warm.cjs');
    fs.writeFileSync(
      mockScript,
      `
const readline = require('node:readline');
const rl = readline.createInterface({ input: process.stdin });
let seq = 0;
let initCount = 0;
const send = (o) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\\n');
rl.on('line', (line) => {
  if (!line.trim()) return;
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') {
    initCount += 1;
    send({ id: msg.id, result: { protocolVersion: 1, agentCapabilities: { loadSession: true } } });
  } else if (msg.method === 'session/new') {
    seq += 1;
    send({ id: msg.id, result: { sessionId: 'sess-' + process.pid + '-' + seq } });
  } else if (msg.method === 'session/prompt') {
    send({
      method: 'session/update',
      params: { update: { sessionUpdate: 'agent_message_chunk', content: { text: 'pid=' + process.pid + ';init=' + initCount } } }
    });
    send({ id: msg.id, result: { stopReason: 'end_turn' } });
  }
});
`,
      'utf8'
    );

    const poolKey = `warm-fresh-test-${Date.now()}`;
    const seenSessionIds: string[] = [];
    const seenOutputs: string[] = [];
    const runTurn = async (resumeSessionId?: string) => {
      let buf = '';
      await runAcpSession({
        command: 'node',
        args: [mockScript],
        agentLabel: 'MockWarmACP',
        ctx: {
          cwd: tmpDir,
          prompt: 'ping',
          sessionPoolKey: poolKey,
          resumeSessionId,
          envOverrides: {},
          signal: new AbortController().signal,
          onSessionId: (id) => seenSessionIds.push(id),
          emit: () => {},
          emitDelta: (d) => {
            if (d.delta) buf += d.delta;
          }
        }
      });
      seenOutputs.push(buf);
    };

    try {
      await runTurn(undefined);
      const firstSess = seenSessionIds[0];
      expect(firstSess).toBeTruthy();

      // Reusing with matching resumeSessionId stays on the exact warm process (same pid, init=1)
      await runTurn(firstSess);
      expect(seenOutputs[1]).toBe(seenOutputs[0]);

      // Omitting resumeSessionId on the same poolKey MUST start a fresh session, not reuse firstSess
      await runTurn(undefined);
      expect(seenSessionIds.length).toBeGreaterThanOrEqual(2);
      expect(seenSessionIds[seenSessionIds.length - 1]).not.toBe(firstSess);
    } finally {
      disposeAcpSessionPool(poolKey);
    }
  });

  it('maps reject options accurately and cancels when full-auto receives only reject options or user denies', async () => {
    const tmpDir = makeTempDir('phasor-acp-perm-');
    const mockScript = path.join(tmpDir, 'mock-acp-perm.cjs');
    fs.writeFileSync(
      mockScript,
      `
const readline = require('node:readline');
const rl = readline.createInterface({ input: process.stdin });
const send = (o) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\\n');
let pendingPromptId = null;
rl.on('line', (line) => {
  if (!line.trim()) return;
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') {
    send({ id: msg.id, result: { protocolVersion: 1, agentCapabilities: {} } });
  } else if (msg.method === 'session/new') {
    send({ id: msg.id, result: { sessionId: 'sess-perm-1' } });
  } else if (msg.method === 'session/prompt') {
    pendingPromptId = msg.id;
    const promptText = msg.params?.prompt?.[0]?.text || '';
    const options = promptText === 'REJECT_ONLY'
      ? [{ optionId: 'deny-once', name: 'Reject once', kind: 'reject_once' }]
      : [
          { optionId: 'allow-1', name: 'Allow once', kind: 'allow_once' },
          { optionId: 'deny-1', name: 'Reject always', kind: 'reject_always' }
        ];
    send({
      id: 99,
      method: 'session/request_permission',
      params: { toolCall: { title: 'bash', kind: 'execute' }, options }
    });
  } else if (msg.id === 99 && pendingPromptId !== null) {
    send({
      method: 'session/update',
      params: { update: { sessionUpdate: 'agent_message_chunk', content: { text: JSON.stringify(msg.result) } } }
    });
    send({ id: pendingPromptId, result: { stopReason: 'end_turn' } });
    pendingPromptId = null;
  } else if (msg.method && msg.id !== undefined) {
    send({ id: msg.id, result: {} });
  }
});
`,
      'utf8'
    );

    const poolKey1 = `perm-reject-only-${Date.now()}`;
    const poolKey2 = `perm-user-deny-${Date.now()}`;
    try {
      // 1) In full-auto with only reject options, must cancel rather than selecting a reject option
      let out1 = '';
      await runAcpSession({
        command: 'node',
        args: [mockScript],
        agentLabel: 'MockPermACP',
        ctx: {
          cwd: tmpDir,
          prompt: 'REJECT_ONLY',
          executionMode: 'full-auto',
          sessionPoolKey: poolKey1,
          envOverrides: {},
          signal: new AbortController().signal,
          emit: () => {},
          emitDelta: (d) => {
            if (d.delta) out1 += d.delta;
          }
        }
      });
      expect(JSON.parse(out1)).toEqual({ outcome: { outcome: 'cancelled' } });

      // 2) In accept-edits with requestApproval denying, options map reject_always accurately and respond cancelled
      let out2 = '';
      let seenKinds: string[] = [];
      await runAcpSession({
        command: 'node',
        args: [mockScript],
        agentLabel: 'MockPermACP',
        ctx: {
          cwd: tmpDir,
          prompt: 'ASK_USER',
          executionMode: 'accept-edits',
          sessionPoolKey: poolKey2,
          envOverrides: {},
          signal: new AbortController().signal,
          requestApproval: async (req) => {
            seenKinds = (req.options ?? []).map((o) => o.kind);
            return { approved: false };
          },
          emit: () => {},
          emitDelta: (d) => {
            if (d.delta) out2 += d.delta;
          }
        }
      });
      expect(seenKinds).toEqual(['allow_once', 'reject_always']);
      expect(JSON.parse(out2)).toEqual({ outcome: { outcome: 'cancelled' } });
    } finally {
      disposeAcpSessionPool(poolKey1);
      disposeAcpSessionPool(poolKey2);
    }
  });
});

describe('Codex nested tokenUsage extraction and -- prompt guard', () => {
  it('extracts nested camelCase and snake_case tokenUsage reports accurately', () => {
    expect(
      extractCodexUsageReport({
        total: { inputTokens: 12000, outputTokens: 3400 },
        last: { totalTokens: 6500 },
        modelContextWindow: 200000
      })
    ).toEqual({
      inputTokens: 12000,
      outputTokens: 3400,
      contextUsedTokens: 6500,
      contextWindowSize: 200000
    });

    expect(
      extractCodexUsageReport({
        total_token_usage: { input_tokens: 800, output_tokens: 200 },
        last_token_usage: { total_tokens: 950 },
        model_context_window: 128000
      })
    ).toEqual({
      inputTokens: 800,
      outputTokens: 200,
      contextUsedTokens: 950,
      contextWindowSize: 128000
    });

    expect(extractCodexUsageReport(null)).toBeNull();
  });

  it('strips Codex PUA web-search citation markers and persists image_gen.generation base64 images', () => {
    expect(
      stripInternalCitationMarkers(
        '惠州今天多云。\uE200cite\uE202turn0search0\uE202turn0search2\uE201'
      )
    ).toBe('惠州今天多云。');

    const tmpData = makeTempDir('phasor-codex-img-');
    // 1x1 PNG padded to >64 bytes for sanity check
    const samplePngB64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const saved = saveCodexGeneratedImageFromItem(
      {
        type: 'Extension',
        kind: 'image_gen.generation',
        id: 'exec-kitten-1',
        revisedPrompt: '一只橘白相间的可爱小猫',
        result: samplePngB64
      },
      tmpData
    );
    expect(saved).not.toBeNull();
    expect(saved!.filePath.endsWith('.png')).toBe(true);
    expect(saved!.caption).toContain('一只橘白相间的可爱小猫');
    expect(fs.existsSync(saved!.filePath)).toBe(true);
  });

  it('inserts -- sentinel before prompt for both fresh exec and resume fallback args', () => {
    const fresh = buildCodexExecFallbackArgs({
      prompt: '--fix-leading-dash',
      effectiveModel: 'gpt-6.2-sol',
      mcpConfigArgs: [],
      providerConfigArgs: []
    });
    expect(fresh.slice(-2)).toEqual(['--', '--fix-leading-dash']);

    const resumed = buildCodexExecFallbackArgs({
      prompt: '- bullet prompt',
      resumeSessionId: 'thr-123',
      mcpConfigArgs: [],
      providerConfigArgs: []
    });
    expect(resumed.slice(0, 3)).toEqual(['exec', 'resume', 'thr-123']);
    expect(resumed.slice(-2)).toEqual(['--', '- bullet prompt']);
  });
});

describe('provider-helper URL normalization', () => {
  it('normalizes Anthropic SDK, AI SDK Anthropic, and OpenAI URLs while preserving versions and query strings', () => {
    expect(normalizeAnthropicSdkBaseUrl('https://api.example.com/v1/messages/')).toBe(
      'https://api.example.com'
    );
    expect(normalizeAnthropicSdkBaseUrl('https://api.example.com/anthropic/v1?tier=pro')).toBe(
      'https://api.example.com/anthropic?tier=pro'
    );

    expect(normalizeOpenAiBaseUrl('https://api.example.com/chat/completions')).toBe(
      'https://api.example.com/v1'
    );
    expect(normalizeOpenAiBaseUrl('https://api.z.ai/api/coding/paas/v4/responses')).toBe(
      'https://api.z.ai/api/coding/paas/v4'
    );
    expect(normalizeAiSdkAnthropicBaseUrl('https://api.example.com/anthropic/messages')).toBe(
      'https://api.example.com/anthropic/v1'
    );
    expect(normalizeOpenAiBaseUrl('https://api.example.com/v2?api-version=2025')).toBe(
      'https://api.example.com/v2?api-version=2025'
    );
  });
});

describe('openai-responses-bridge reasoning_content & split function.name', () => {
  it('attaches preceding reasoning items as reasoning_content on assistant messages and tool calls', () => {
    const chat = translateResponsesRequestToChat({
      model: 'deepseek-reasoner',
      input: [
        { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'Inspect files' }] },
        {
          type: 'reasoning',
          summary: [{ type: 'summary_text', text: 'Need to list directory first' }]
        },
        {
          type: 'function_call',
          call_id: 'call_ls',
          name: 'list_dir',
          arguments: '{"path":"."}'
        },
        { type: 'function_call_output', call_id: 'call_ls', output: 'src/' },
        {
          type: 'reasoning',
          summary: [{ type: 'summary_text', text: 'Found src directory' }]
        },
        {
          type: 'message',
          role: 'assistant',
          content: [{ type: 'output_text', text: 'The repo has a src folder.' }]
        }
      ]
    });

    const msgs = chat.messages as Array<Record<string, unknown>>;
    expect(msgs[1]).toMatchObject({
      role: 'assistant',
      reasoning_content: 'Need to list directory first'
    });
    expect(msgs[3]).toMatchObject({
      role: 'assistant',
      content: 'The repo has a src folder.',
      reasoning_content: 'Found src directory'
    });
  });

  it('reassembles tool function.name split across multiple SSE chunks and restores MCP namespace', async () => {
    const upstream = await startMockHttpServer((req, res) => {
      if (req.url?.endsWith('/chat/completions')) {
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.write(
          `data: ${JSON.stringify({
            choices: [
              {
                delta: {
                  tool_calls: [
                    {
                      index: 0,
                      id: 'call_split_1',
                      type: 'function',
                      function: { name: 'phasor_delegate_' }
                    }
                  ]
                }
              }
            ]
          })}\n\n`
        );
        res.write(
          `data: ${JSON.stringify({
            choices: [
              {
                delta: {
                  tool_calls: [
                    {
                      index: 0,
                      function: { name: 'agents', arguments: '{"mode":"parallel","tasks":[]}' }
                    }
                  ]
                }
              }
            ]
          })}\n\n`
        );
        res.write('data: [DONE]\n\n');
        res.end();
        return;
      }
      res.writeHead(404);
      res.end();
    });

    const bridge = await startOpenAiResponsesBridge({
      upstreamBaseUrl: `${upstream.url}/v1`,
      apiKey: 'test-key',
      preferResponses: false
    });
    try {
      const resp = await fetch(`${bridge.baseUrl}/responses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'glm-5.4',
          input: [{ type: 'message', role: 'user', content: [{ type: 'input_text', text: 'go' }] }],
          tools: [
            {
              type: 'namespace',
              name: 'mcp__phasor_workbench',
              tools: [
                {
                  type: 'function',
                  name: 'phasor_delegate_agents',
                  description: 'Delegate',
                  parameters: { type: 'object' }
                }
              ]
            }
          ]
        })
      });
      expect(resp.status).toBe(200);
      const sse = await resp.text();
      expect(sse).toContain('"namespace":"mcp__phasor_workbench"');
      expect(sse).toContain('"name":"phasor_delegate_agents"');
      expect(sse).not.toContain('"name":"phasor_delegate_"');
    } finally {
      await bridge.close();
      await upstream.close();
    }
  });
});

describe('acp-registry enabled:false filtering and empty args preservation', () => {
  it('skips disabled custom ACP configs and preserves explicit args: []', () => {
    syncCustomAcpAgents([
      makeCustomAcpConfig({
        id: 'disabled-agent',
        label: 'Disabled',
        command: 'disabled-cli',
        args: ['acp'],
        enabled: false
      }),
      makeCustomAcpConfig({
        id: 'zero-arg-agent',
        label: 'Zero Arg ACP',
        command: 'zero-cli',
        args: [],
        enabled: true
      })
    ]);

    expect(getCustomAcpAdapter('disabled-agent')).toBeUndefined();
    const zeroArg = getCustomAcpAdapter('zero-arg-agent');
    expect(zeroArg).toBeDefined();
    expect(zeroArg?.acpCommandArgs).toEqual([]);
    expect(listCustomAcpAdapters().map((a) => a.id)).toEqual(['zero-arg-agent']);

    const direct = createCustomAcpAdapter(
      makeCustomAcpConfig({
        id: 'direct-zero',
        label: 'Direct Zero',
        command: 'my-acp',
        args: [],
        enabled: true
      })
    );
    expect(direct.acpCommandArgs).toEqual([]);
  });
});

describe('lifecycle fixes (Gemini ACP auth, DSH key isolation & MCP headers, WorkBuddy/CodeBuddy slots, Windows grok.cmd)', () => {
  it('sends initialize & authenticate JSON-RPC frames for Gemini OAuth without setting NO_BROWSER', async () => {
    const tmpDir = makeTempDir('phasor-gemini-oauth-');
    const mockGemini = path.join(tmpDir, 'mock-gemini.cjs');
    const envReportPath = path.join(tmpDir, 'gemini-env.json');
    fs.writeFileSync(
      mockGemini,
      `
const fs = require('node:fs');
const readline = require('node:readline');
fs.writeFileSync(${JSON.stringify(envReportPath)}, JSON.stringify({
  NO_BROWSER: process.env.NO_BROWSER ?? null,
  BROWSER: process.env.BROWSER ?? null
}), 'utf8');
const rl = readline.createInterface({ input: process.stdin });
const send = (o) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\\n');
rl.on('line', (line) => {
  if (!line.trim()) return;
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') {
    send({ id: msg.id, result: { protocolVersion: 1, authMethods: [{ id: 'oauth-personal' }] } });
  } else if (msg.method === 'authenticate') {
    send({ id: msg.id, result: { authenticated: true } });
    setTimeout(() => process.exit(0), 20);
  }
});
`,
      'utf8'
    );

    setCustomCommandPaths({ gemini: mockGemini });
    const prevNoBrowser = process.env.NO_BROWSER;
    process.env.NO_BROWSER = 'true';
    try {
      const done = await new Promise<{ status?: string; errorMessage?: string | null }>(
        (resolve) => {
          const timer = setTimeout(() => resolve({ status: 'timeout' }), 5000);
          startAgentLoginFlow({
            agentId: 'gemini',
            dataDir: tmpDir,
            envOverrides: { GEMINI_CLI_HOME: tmpDir },
            loginMode: 'browser_oauth',
            onUpdate: (patch) => {
              if (patch.status === 'completed' || patch.status === 'failed') {
                clearTimeout(timer);
                resolve(patch);
              }
            }
          });
        }
      );

      expect(done.status).toBe('completed');
      const captured = JSON.parse(fs.readFileSync(envReportPath, 'utf8')) as {
        NO_BROWSER: string | null;
        BROWSER: string | null;
      };
      expect(captured.NO_BROWSER).toBeNull();
      expect(captured.BROWSER).toBeTruthy();
    } finally {
      if (prevNoBrowser === undefined) delete process.env.NO_BROWSER;
      else process.env.NO_BROWSER = prevNoBrowser;
    }
  });

  it('does not treat bare host OPENAI_API_KEY as DeepSeek auth in inspectQuotaProfileAuth or dsh-runner.cjs', async () => {
    const prevDsKey = process.env.DEEPSEEK_API_KEY;
    const prevDsBase = process.env.DEEPSEEK_BASE_URL;
    const prevOpenAiKey = process.env.OPENAI_API_KEY;
    const prevOpenAiBase = process.env.OPENAI_BASE_URL;

    const dshProfile = makeQuotaProfile({
      id: 'prof-dsh-local',
      name: 'DSH Local',
      agentId: 'dsh'
    });

    try {
      delete process.env.DEEPSEEK_API_KEY;
      delete process.env.DEEPSEEK_BASE_URL;
      delete process.env.OPENAI_BASE_URL;
      process.env.OPENAI_API_KEY = 'sk-openai-only';

      expect(inspectQuotaProfileAuth(dshProfile).authenticated).toBe(false);

      // Explicit custom base URL + OPENAI_API_KEY is allowed
      process.env.OPENAI_BASE_URL = 'https://custom-relay.example/v1';
      expect(inspectQuotaProfileAuth(dshProfile).authenticated).toBe(true);

      delete process.env.OPENAI_BASE_URL;
      process.env.DEEPSEEK_API_KEY = 'sk-ds-real';
      expect(inspectQuotaProfileAuth(dshProfile).authenticated).toBe(true);
    } finally {
      if (prevDsKey === undefined) delete process.env.DEEPSEEK_API_KEY;
      else process.env.DEEPSEEK_API_KEY = prevDsKey;
      if (prevDsBase === undefined) delete process.env.DEEPSEEK_BASE_URL;
      else process.env.DEEPSEEK_BASE_URL = prevDsBase;
      if (prevOpenAiKey === undefined) delete process.env.OPENAI_API_KEY;
      else process.env.OPENAI_API_KEY = prevOpenAiKey;
      if (prevOpenAiBase === undefined) delete process.env.OPENAI_BASE_URL;
      else process.env.OPENAI_BASE_URL = prevOpenAiBase;
    }

    // Verify embedded dsh-runner.cjs refuses bare OPENAI_API_KEY without custom base URL
    // and forwards X-Phasor-Task-Id / X-Phasor-Run-Id on /api/mcp/rpc calls
    const runnerPath = path.join(os.homedir(), '.phasor', 'bin', 'dsh-runner.cjs');
    if (fs.existsSync(runnerPath)) {
      ensureManagedDshRunner();
      const source = fs.readFileSync(runnerPath, 'utf8');
      expect(source).toContain("hdrs['X-Phasor-Task-Id'] = taskId");
      expect(source).toContain("hdrs['X-Phasor-Run-Id'] = runId");

      const exitAndErr = await new Promise<{ code: number | null; stderr: string }>((resolve) => {
        const cleanEnv: NodeJS.ProcessEnv = {
          ...process.env,
          OPENAI_API_KEY: 'sk-should-not-leak'
        };
        delete cleanEnv.DEEPSEEK_API_KEY;
        delete cleanEnv.DEEPSEEK_BASE_URL;
        delete cleanEnv.OPENAI_BASE_URL;
        const child = spawn(process.execPath, [runnerPath, '-p', 'hi'], {
          env: cleanEnv,
          stdio: ['ignore', 'pipe', 'pipe'],
          windowsHide: true
        });
        let stderr = '';
        child.stderr.on('data', (d: Buffer) => {
          stderr += d.toString('utf8');
        });
        child.on('close', (code) => resolve({ code, stderr }));
      });
      expect(exitAndErr.code).toBe(1);
      expect(exitAndErr.stderr).toContain('DEEPSEEK_API_KEY is not configured');

      // Verify dsh-runner.cjs sends X-Phasor-Task-Id and X-Phasor-Run-Id on /api/mcp/rpc
      let seenMcpHeaders: http.IncomingHttpHeaders | null = null;
      let llmCalls = 0;
      const mockSrv = await startMockHttpServer((req, res) => {
        if (req.url === '/api/mcp/rpc') {
          seenMcpHeaders = req.headers;
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              jsonrpc: '2.0',
              id: '1',
              result: { content: [{ type: 'text', text: '{"agents":["claude"]}' }] }
            })
          );
          return;
        }
        if (req.url?.endsWith('/chat/completions')) {
          llmCalls += 1;
          res.writeHead(200, { 'Content-Type': 'text/event-stream' });
          if (llmCalls === 1) {
            res.write(
              `data: ${JSON.stringify({
                choices: [
                  {
                    delta: {
                      tool_calls: [
                        {
                          index: 0,
                          id: 'tc-mcp-1',
                          type: 'function',
                          function: { name: 'phasor_list_agents', arguments: '{}' }
                        }
                      ]
                    }
                  }
                ]
              })}\n\n`
            );
          } else {
            res.write(
              `data: ${JSON.stringify({ choices: [{ delta: { content: 'MCP_OK' } }] })}\n\n`
            );
          }
          res.write('data: [DONE]\n\n');
          res.end();
          return;
        }
        res.writeHead(404);
        res.end();
      });
      try {
        const mcpExit = await new Promise<number | null>((resolve) => {
          const mcpEnv: NodeJS.ProcessEnv = {
            ...process.env,
            DEEPSEEK_API_KEY: 'sk-ds-test',
            DEEPSEEK_BASE_URL: `${mockSrv.url}/v1`,
            PHASOR_DAEMON_URL: mockSrv.url,
            PHASOR_TASK_ID: 'task-dsh-99',
            PHASOR_RUN_ID: 'run-dsh-77',
            NO_PROXY: '127.0.0.1,localhost',
            no_proxy: '127.0.0.1,localhost'
          };
          const child = spawn(process.execPath, [runnerPath, '-p', 'list agents'], {
            env: mcpEnv,
            stdio: ['ignore', 'pipe', 'pipe'],
            windowsHide: true
          });
          child.on('close', (code) => resolve(code));
        });
        expect(mcpExit).toBe(0);
        expect(seenMcpHeaders?.['x-phasor-task-id']).toBe('task-dsh-99');
        expect(seenMcpHeaders?.['x-phasor-run-id']).toBe('run-dsh-77');
      } finally {
        await mockSrv.close();
      }
    }
  });

  it('recognizes PHASOR_WORKBUDDY_AUTH_DIR as an isolated slot and rejects expired WorkBuddy/CodeBuddy slot tokens', () => {
    const dataDir = makeTempDir('phasor-slot-auth-');
    const wbSlot = path.join(dataDir, 'accounts', 'workbuddy', 'slot-1');
    const cbSlot = path.join(dataDir, 'accounts', 'codebuddy', 'slot-1');
    fs.mkdirSync(wbSlot, { recursive: true });
    fs.mkdirSync(cbSlot, { recursive: true });

    const wbEnv = { PHASOR_WORKBUDDY_AUTH_DIR: wbSlot };
    expect(getIsolatedSlotDirIfOwned(dataDir, wbEnv)).toBe(path.resolve(wbSlot));

    const wbProfile = makeQuotaProfile({
      id: 'prof-wb-1',
      name: 'WB Slot 1',
      agentId: 'workbuddy',
      envOverrides: wbEnv
    });

    // Valid token -> authenticated
    fs.writeFileSync(
      path.join(wbSlot, 'workbuddy-auth.json'),
      JSON.stringify({
        accessToken: 'wb-valid',
        nickname: 'Alice',
        expiresAt: Date.now() + 600_000
      }),
      'utf8'
    );
    const validRes = inspectQuotaProfileAuth(wbProfile);
    expect(validRes.isolatedSlot).toBe(true);
    expect(validRes.authenticated).toBe(true);
    expect(validRes.accountEmail).toBe('Alice');

    // Expired token -> unauthenticated
    fs.writeFileSync(
      path.join(wbSlot, 'workbuddy-auth.json'),
      JSON.stringify({
        accessToken: 'wb-expired',
        nickname: 'Alice',
        expiresAt: Date.now() - 10_000
      }),
      'utf8'
    );
    const expiredRes = inspectQuotaProfileAuth(wbProfile);
    expect(expiredRes.isolatedSlot).toBe(true);
    expect(expiredRes.authenticated).toBe(false);

    // CodeBuddy expired slot must not fall back to profile.accountEmail
    fs.writeFileSync(
      path.join(cbSlot, 'codebuddy-auth.json'),
      JSON.stringify({
        accessToken: 'cb-expired',
        nickname: 'Bob',
        expiresAt: Date.now() - 10_000
      }),
      'utf8'
    );
    const cbProfile = makeQuotaProfile({
      id: 'prof-cb-1',
      name: 'CB Slot 1',
      agentId: 'codebuddy',
      accountEmail: 'Bob',
      envOverrides: { CODEBUDDY_CONFIG_DIR: cbSlot }
    });
    expect(inspectQuotaProfileAuth(cbProfile).authenticated).toBe(false);
  });

  it('unwraps Windows grok.cmd shim via resolveSpawnTarget without passing .cmd directly to shell:false', () => {
    if (process.platform !== 'win32') return;
    const tmpDir = makeTempDir('phasor-grok-cmd-');
    const targetJs = path.join(tmpDir, 'grok-cli.js');
    const grokCmd = path.join(tmpDir, 'grok.cmd');
    fs.writeFileSync(targetJs, 'console.log("grok");\n', 'utf8');
    fs.writeFileSync(grokCmd, '@echo off\r\nnode "%~dp0grok-cli.js" %*\r\n', 'utf8');

    setCustomCommandPaths({ grok: grokCmd });
    const target = resolveSpawnTarget('grok', ['update', '--check', '--json']);
    expect(target.shell).toBe(false);
    expect(target.command.toLowerCase()).toMatch(/node(\.exe)?$/);
    expect(target.args[0]).toBe(targetJs);
    expect(target.args.slice(1)).toEqual(['update', '--check', '--json']);
  });

  it('wraps .cjs/.mjs/.js scripts with Node via unwrapPosixCandidate so POSIX custom paths never fail with EACCES', () => {
    const tmpDir = makeTempDir('phasor-posix-script-');
    const cjsScript = path.join(tmpDir, 'mock-cli.cjs');
    const nativeBin = path.join(tmpDir, 'mock-bin');
    fs.writeFileSync(cjsScript, 'console.log("ok");\n', 'utf8');
    fs.writeFileSync(nativeBin, '#!/bin/sh\necho ok\n', 'utf8');

    const wrapped = unwrapPosixCandidate(cjsScript);
    expect(wrapped.shell).toBe(false);
    expect(wrapped.command.toLowerCase()).toMatch(/node(\.exe)?$/);
    expect(wrapped.prefixArgs).toEqual([cjsScript]);
    expect(wrapped.displayPath).toBe(cjsScript);

    const direct = unwrapPosixCandidate(nativeBin);
    expect(direct.shell).toBe(false);
    expect(direct.command).toBe(nativeBin);
    expect(direct.prefixArgs).toEqual([]);
  });
});

describe('discovery auth accuracy, slot isolation & cache behavior', () => {
  it('marks Codex unauthenticated when auth.json is absent, OPENAI_API_KEY is unset, and rateLimits RPC fails', async () => {
    const tmpDir = makeTempDir('phasor-codex-unauth-');
    const emptyCodexHome = path.join(tmpDir, 'codex-home');
    fs.mkdirSync(emptyCodexHome, { recursive: true });
    const mockCodex = path.join(tmpDir, 'mock-codex.cjs');
    fs.writeFileSync(
      mockCodex,
      `
if (process.argv.includes('--version')) { console.log('codex 0.50.0'); process.exit(0); }
const readline = require('node:readline');
const rl = readline.createInterface({ input: process.stdin });
const send = (o) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\\n');
rl.on('line', (line) => {
  if (!line.trim()) return;
  const msg = JSON.parse(line);
  if (msg.id === 1) send({ id: 1, result: {} });
  else if (msg.id === 2) send({ id: 2, result: { data: [] } });
  else if (msg.id === 3) send({ id: 3, error: { code: -32001, message: 'Unauthorized: please login' } });
});
`,
      'utf8'
    );

    setCustomCommandPaths({ codex: mockCodex });
    const [res] = await discoverAgentsAsync([codexAdapter], {
      forceRefresh: true,
      activeEnvByAgent: { codex: { CODEX_HOME: emptyCodexHome } }
    });
    expect(res.available).toBe(true);
    expect(res.authStatus).toBe('unauthenticated');
  });

  it('marks Gemini unauthenticated when oauth_creds.json & API keys are absent and ACP returns login/credential error', async () => {
    const tmpDir = makeTempDir('phasor-gemini-unauth-');
    const emptyGemHome = path.join(tmpDir, 'gem-home');
    fs.mkdirSync(emptyGemHome, { recursive: true });
    const mockGemini = path.join(tmpDir, 'mock-gemini.cjs');
    fs.writeFileSync(
      mockGemini,
      `
if (process.argv.includes('--version')) { console.log('0.9.0'); process.exit(0); }
const readline = require('node:readline');
const rl = readline.createInterface({ input: process.stdin });
const send = (o) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\\n');
rl.on('line', (line) => {
  if (!line.trim()) return;
  const msg = JSON.parse(line);
  if (msg.id === 1) send({ id: 1, result: { protocolVersion: 1 } });
  else if (msg.id === 2) send({ id: 2, error: { code: -32000, message: 'Missing valid credentials, please login' } });
});
`,
      'utf8'
    );

    setCustomCommandPaths({ gemini: mockGemini });
    const [res] = await discoverAgentsAsync([geminiAdapter], {
      forceRefresh: true,
      activeEnvByAgent: { gemini: { GEMINI_CLI_HOME: emptyGemHome } }
    });
    expect(res.available).toBe(true);
    expect(res.authStatus).toBe('unauthenticated');
  });

  it('reads antigravity-acp-meta.json from PHASOR_AGY_SLOT_DIR first during active Antigravity probe', async () => {
    const tmpDir = makeTempDir('phasor-agy-slot-probe-');
    const slotDir = path.join(tmpDir, 'agy-slot');
    fs.mkdirSync(slotDir, { recursive: true });
    fs.writeFileSync(
      path.join(slotDir, 'antigravity-acp-meta.json'),
      JSON.stringify({ verified: { email: 'slot-user@example.com' } }),
      'utf8'
    );
    const mockAgy = path.join(tmpDir, 'mock-agy.cjs');
    fs.writeFileSync(
      mockAgy,
      `
const sub = process.argv[2];
if (sub === '--version') { console.log('1.2.3'); process.exit(0); }
if (sub === 'models') { console.log('gemini-4-neon\\tGemini 4 Neon'); process.exit(0); }
if (sub === 'usage') { console.log('Gemini\\tFive Hour\\t80%'); process.exit(0); }
`,
      'utf8'
    );

    setCustomCommandPaths({ agy: mockAgy });
    const [res] = await discoverAgentsAsync([antigravityAdapter], {
      forceRefresh: true,
      allowAntigravityCliProbe: true,
      activeEnvByAgent: { antigravity: { PHASOR_AGY_SLOT_DIR: slotDir } }
    });
    expect(res.authStatus).toBe('ready');
    expect(res.activeAccountLabel).toBe('slot-user@example.com');
  });

  it('marks WorkBuddy and CodeBuddy unauthenticated for explicit isolated slots with expired tokens without leaking other slots', async () => {
    const tmpDir = makeTempDir('phasor-wb-cb-expired-');
    const wbSlot = path.join(tmpDir, 'wb-slot');
    const cbSlot = path.join(tmpDir, 'cb-slot');
    fs.mkdirSync(wbSlot, { recursive: true });
    fs.mkdirSync(cbSlot, { recursive: true });

    fs.writeFileSync(
      path.join(wbSlot, 'workbuddy-auth.json'),
      JSON.stringify({ accessToken: 'expired-wb', expiresAt: Date.now() - 5000 }),
      'utf8'
    );
    fs.writeFileSync(
      path.join(cbSlot, 'codebuddy-auth.json'),
      JSON.stringify({ accessToken: 'expired-cb', expiresAt: Date.now() - 5000 }),
      'utf8'
    );

    const mockWb = path.join(tmpDir, 'mock-wb.mjs');
    fs.writeFileSync(mockWb, 'process.exit(0);\n', 'utf8');
    const mockCb = path.join(tmpDir, 'mock-cb.cjs');
    fs.writeFileSync(
      mockCb,
      `
if (process.argv.includes('--version')) { console.log('1.0.0'); process.exit(0); }
process.exit(1);
`,
      'utf8'
    );

    setCustomCommandPaths({ workbuddy: mockWb, codebuddy: mockCb });
    const [wbRes, cbRes] = await discoverAgentsAsync([workbuddyAdapter, codebuddyAdapter], {
      forceRefresh: true,
      activeEnvByAgent: {
        workbuddy: { PHASOR_WORKBUDDY_AUTH_DIR: wbSlot },
        codebuddy: { CODEBUDDY_CONFIG_DIR: cbSlot }
      }
    });
    expect(wbRes.available).toBe(true);
    expect(wbRes.authStatus).toBe('unauthenticated');
    expect(cbRes.available).toBe(true);
    expect(cbRes.authStatus).toBe('unauthenticated');
  });

  it('keys discovery cache by adapter IDs/options, deduplicates concurrent calls, and writes disk cache atomically', async () => {
    const tmpDir = makeTempDir('phasor-disc-cache-');
    const cacheFile = path.join(tmpDir, 'agents-cache.json');
    const countFile = path.join(tmpDir, 'probe-count.txt');
    const mockCustomCli = path.join(tmpDir, 'mock-custom.cjs');
    fs.writeFileSync(
      mockCustomCli,
      `
const fs = require('node:fs');
const prev = fs.existsSync(${JSON.stringify(countFile)}) ? Number(fs.readFileSync(${JSON.stringify(countFile)}, 'utf8')) : 0;
fs.writeFileSync(${JSON.stringify(countFile)}, String(prev + 1), 'utf8');
setTimeout(() => { console.log('2.0.0'); process.exit(0); }, 120);
`,
      'utf8'
    );

    setCustomCommandPaths({ 'custom-test-cli': mockCustomCli });
    setDiscoveryCacheFile(cacheFile);

    const customAdapterA: AgentAdapter = {
      id: 'custom-a',
      label: 'Custom A',
      mode: 'cli',
      transport: 'acp',
      tier: 'extended',
      commandName: 'custom-test-cli',
      isCustomAcp: true,
      run: async () => {}
    };
    const customAdapterB: AgentAdapter = {
      id: 'custom-b',
      label: 'Custom B',
      mode: 'builtin',
      transport: 'builtin',
      tier: 'extended',
      run: async () => {}
    };

    // Two concurrent identical discovery calls must deduplicate into one probe invocation
    const [r1, r2] = await Promise.all([
      discoverAgentsAsync([customAdapterA]),
      discoverAgentsAsync([customAdapterA])
    ]);
    expect(r1).toHaveLength(1);
    expect(r2).toHaveLength(1);
    expect(Number(fs.readFileSync(countFile, 'utf8'))).toBe(1);

    // Changing the adapter list must NOT return the stale 1-element cached result
    const rWithB = await discoverAgentsAsync([customAdapterA, customAdapterB]);
    expect(rWithB.map((a) => a.id)).toEqual(['custom-a', 'custom-b']);

    // Disk cache must exist cleanly with no orphaned .tmp files
    expect(fs.existsSync(cacheFile)).toBe(true);
    const leftoverTmps = fs.readdirSync(tmpDir).filter((f) => f.endsWith('.tmp'));
    expect(leftoverTmps).toEqual([]);
  });
});
