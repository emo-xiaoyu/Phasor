import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { classifyAgentError } from '@phasor/protocol';
import { describe, expect, it } from 'vitest';
import { buildCodexMcpConfigArgs } from '../codex.js';
import { ensureManagedDshRunner } from '../lifecycle.js';
import {
  ensurePhasorPiSubagentExtensionFile,
  ensurePhasorPiWorkbenchExtensionFile
} from '../pi.js';
import {
  startOpenAiResponsesBridge,
  translateResponsesRequestToChat,
  translateResponsesRequestToChatWithMap
} from '../transports/openai-responses-bridge.js';

function startMockServer(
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

describe('OpenAI Responses-to-Chat bridge (Codex provider compat)', () => {
  it('translates Responses API payload into Chat Completions format and filters unsupported tool types', () => {
    const chat = translateResponsesRequestToChat({
      model: 'glm-5.4',
      instructions: 'Be concise.',
      input: [
        {
          type: 'message',
          role: 'developer',
          content: [{ type: 'input_text', text: 'System rule' }]
        },
        { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'Hello' }] },
        {
          type: 'function_call',
          call_id: 'call_1',
          name: 'exec_command',
          arguments: '{"cmd":"ls"}'
        },
        { type: 'function_call_output', call_id: 'call_1', output: 'README.md' }
      ],
      tools: [
        {
          type: 'function',
          name: 'exec_command',
          description: 'Run shell command',
          parameters: { type: 'object', properties: { cmd: { type: 'string' } } }
        },
        { type: 'namespace', name: 'multi_agent_v1' },
        { type: 'web_search' }
      ],
      tool_choice: 'auto',
      parallel_tool_calls: true
    });

    expect(chat.model).toBe('glm-5.4');
    expect(chat.stream).toBe(true);
    expect(chat.messages).toEqual([
      { role: 'system', content: 'Be concise.' },
      { role: 'system', content: 'System rule' },
      { role: 'user', content: 'Hello' },
      {
        role: 'assistant',
        content: null,
        tool_calls: [
          {
            id: 'call_1',
            type: 'function',
            function: { name: 'exec_command', arguments: '{"cmd":"ls"}' }
          }
        ]
      },
      { role: 'tool', tool_call_id: 'call_1', content: 'README.md' }
    ]);
    expect(chat.tools).toEqual([
      {
        type: 'function',
        function: {
          name: 'exec_command',
          description: 'Run shell command',
          parameters: { type: 'object', properties: { cmd: { type: 'string' } } }
        }
      }
    ]);
  });

  it('flattens Codex Responses API namespace MCP tools (phasor_delegate_agents) and round-trips namespace in SSE function_call', async () => {
    const { chatBody, namespaceMap } = translateResponsesRequestToChatWithMap({
      model: 'glm-5.4',
      input: [
        {
          type: 'message',
          role: 'user',
          content: [{ type: 'input_text', text: 'delegate hello' }]
        },
        {
          type: 'function_call',
          call_id: 'call_prev',
          namespace: 'mcp__phasor_workbench',
          name: 'phasor_list_agents',
          arguments: '{}'
        },
        { type: 'function_call_output', call_id: 'call_prev', output: '{"agents":[]}' }
      ],
      tools: [
        {
          type: 'function',
          name: 'exec_command',
          description: 'Run cmd',
          parameters: { type: 'object' }
        },
        {
          type: 'namespace',
          name: 'mcp__phasor_workbench',
          tools: [
            {
              type: 'function',
              name: 'phasor_list_agents',
              description: 'List agents',
              parameters: { type: 'object', properties: {} }
            },
            {
              type: 'function',
              name: 'phasor_delegate_agents',
              description: 'Delegate agents',
              parameters: {
                type: 'object',
                properties: { mode: { type: 'string' }, tasks: { type: 'array' } }
              }
            }
          ]
        },
        {
          type: 'namespace',
          name: 'mcp__phasor_workbench_dup123',
          tools: [
            {
              type: 'function',
              name: 'phasor_delegate_agents',
              description: 'Duplicate copy',
              parameters: { type: 'object' }
            }
          ]
        },
        {
          type: 'namespace',
          name: 'mcp__codex_apps__canva',
          tools: [
            {
              type: 'function',
              name: '_copy_design',
              description: 'Cloud app',
              parameters: { type: 'object' }
            }
          ]
        }
      ]
    });

    const flatNames = (chatBody.tools as Array<{ function: { name: string } }>).map(
      (t) => t.function.name
    );
    expect(flatNames).toEqual(['exec_command', 'phasor_list_agents', 'phasor_delegate_agents']);
    expect(namespaceMap.get('phasor_delegate_agents')).toEqual({
      namespace: 'mcp__phasor_workbench',
      name: 'phasor_delegate_agents'
    });

    // End-to-end SSE round-trip restores namespace + name for Codex mcpToolCall dispatch
    let capturedChatTools: string[] = [];
    const upstream = await startMockServer((req, res, body) => {
      if (req.url?.endsWith('/chat/completions')) {
        const parsed = JSON.parse(body) as { tools?: Array<{ function?: { name?: string } }> };
        capturedChatTools = (parsed.tools ?? []).map((t) => t.function?.name ?? '');
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.write(
          `data: ${JSON.stringify({
            choices: [
              {
                delta: {
                  tool_calls: [
                    {
                      index: 0,
                      id: 'call_del_1',
                      type: 'function',
                      function: { name: 'phasor_delegate_agents', arguments: '{"mode":"pipeline",' }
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
                      function: { arguments: '"tasks":[{"agent":"omp","prompt":"hi"}]}' }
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
          input: [{ type: 'message', role: 'user', content: [{ type: 'input_text', text: 'hi' }] }],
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
      const sseText = await resp.text();
      expect(capturedChatTools).toContain('phasor_delegate_agents');
      expect(sseText).toContain('"namespace":"mcp__phasor_workbench"');
      expect(sseText).toContain('"name":"phasor_delegate_agents"');
    } finally {
      await bridge.close();
      await upstream.close();
    }
  });

  it('falls back to /chat/completions when upstream returns 404 on /responses and translates SSE events', async () => {
    const seenUrls: string[] = [];
    const upstream = await startMockServer((req, res) => {
      seenUrls.push(req.url ?? '');
      if (req.url === '/api/coding/paas/v4/responses') {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 404, error: 'Not Found' }));
        return;
      }
      if (req.url === '/api/coding/paas/v4/chat/completions') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.write(
          `data: ${JSON.stringify({ choices: [{ delta: { reasoning_content: 'Think...' } }] })}\n\n`
        );
        res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Hello ' } }] })}\n\n`);
        res.write(
          `data: ${JSON.stringify({ choices: [{ delta: { content: 'world!' } }], usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } })}\n\n`
        );
        res.write('data: [DONE]\n\n');
        res.end();
        return;
      }
      res.writeHead(500);
      res.end();
    });

    const bridge = await startOpenAiResponsesBridge({
      upstreamBaseUrl: `${upstream.url}/api/coding/paas/v4`,
      apiKey: 'test-key',
      preferResponses: true
    });

    try {
      const res1 = await fetch(`${bridge.baseUrl}/responses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'glm-5.4',
          stream: true,
          input: [{ type: 'message', role: 'user', content: [{ type: 'input_text', text: 'hi' }] }]
        })
      });
      expect(res1.status).toBe(200);
      const sseText = await res1.text();
      expect(sseText).toContain('event: response.created');
      expect(sseText).toContain('event: response.reasoning_summary_text.delta');
      expect(sseText).toContain('Think...');
      expect(sseText).toContain('event: response.output_text.delta');
      expect(sseText).toContain('Hello ');
      expect(sseText).toContain('world!');
      expect(sseText).toContain('event: response.completed');
      expect(seenUrls).toEqual([
        '/api/coding/paas/v4/responses',
        '/api/coding/paas/v4/chat/completions'
      ]);

      // Second request should skip /responses since fallback is cached
      const res2 = await fetch(`${bridge.baseUrl}/responses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'glm-5.4',
          stream: true,
          input: [
            { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'again' }] }
          ]
        })
      });
      expect(res2.status).toBe(200);
      await res2.text();
      expect(seenUrls).toEqual([
        '/api/coding/paas/v4/responses',
        '/api/coding/paas/v4/chat/completions',
        '/api/coding/paas/v4/chat/completions'
      ]);
    } finally {
      await bridge.close();
      await upstream.close();
    }
  });
});

describe('Managed DSH runner provider compatibility', () => {
  it('calls /v4/chat/completions without duplicating /v1 and exits cleanly on HTTP errors', async () => {
    const runnerPath = path.join(os.homedir(), '.phasor', 'bin', 'dsh-runner.cjs');
    if (fs.existsSync(runnerPath)) {
      ensureManagedDshRunner();
    } else {
      return;
    }

    const seenPaths: string[] = [];
    const upstream = await startMockServer((req, res) => {
      seenPaths.push(req.url ?? '');
      if (req.url === '/api/coding/paas/v4/chat/completions') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'GLM_OK' } }] })}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
        return;
      }
      if (req.url === '/api/anthropic/v1/messages') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.write(
          `data: ${JSON.stringify({ type: 'content_block_delta', delta: { type: 'text_delta', text: 'ANTHROPIC_OK' } })}\n\n`
        );
        res.end();
        return;
      }
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Not Found' }));
    });

    const runRunner = (envExtra: Record<string, string>) =>
      new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve) => {
        const child = spawn(process.execPath, [runnerPath, '-p', 'hi', '--model', 'glm-5.4'], {
          env: { ...process.env, ...envExtra }
        });
        let stdout = '';
        let stderr = '';
        child.stdout.on('data', (d) => {
          stdout += d.toString();
        });
        child.stderr.on('data', (d) => {
          stderr += d.toString();
        });
        child.on('close', (code) => resolve({ code, stdout, stderr }));
      });

    try {
      const okOpenAi = await runRunner({
        DEEPSEEK_API_KEY: 'dummy',
        DEEPSEEK_BASE_URL: `${upstream.url}/api/coding/paas/v4`,
        DEEPSEEK_API_PROTOCOL: 'openai'
      });
      expect(okOpenAi.code).toBe(0);
      expect(okOpenAi.stdout).toContain('GLM_OK');
      expect(seenPaths).toContain('/api/coding/paas/v4/chat/completions');

      const okAnthropic = await runRunner({
        DEEPSEEK_API_KEY: 'dummy',
        DEEPSEEK_BASE_URL: `${upstream.url}/api/anthropic`,
        DEEPSEEK_API_PROTOCOL: 'anthropic'
      });
      expect(okAnthropic.code).toBe(0);
      expect(okAnthropic.stdout).toContain('ANTHROPIC_OK');
      expect(seenPaths).toContain('/api/anthropic/v1/messages');

      const failRes = await runRunner({
        DEEPSEEK_API_KEY: 'dummy',
        DEEPSEEK_BASE_URL: `${upstream.url}/bad/v4`,
        DEEPSEEK_API_PROTOCOL: 'openai'
      });
      expect(failRes.code).toBe(1);
      expect(failRes.stderr).toContain('HTTP 404');
    } finally {
      await upstream.close();
    }
  });

  it('provisions Pi built-in subagent extension and runs invoke_subagent in DSH ACP mode', async () => {
    const extPath = ensurePhasorPiSubagentExtensionFile();
    expect(fs.existsSync(extPath)).toBe(true);
    const extCode = fs.readFileSync(extPath, 'utf8');
    expect(extCode).toContain("name: 'invoke_subagent'");
    expect(extCode).toContain("executionMode: 'parallel'");

    const runnerPath = path.join(os.homedir(), '.phasor', 'bin', 'dsh-runner.cjs');
    if (!fs.existsSync(runnerPath)) return;
    ensureManagedDshRunner();

    let callCount = 0;
    const upstream = await startMockServer((_req, res, body) => {
      callCount += 1;
      const parsed = JSON.parse(body || '{}') as {
        messages?: Array<{ role: string; content?: string }>;
      };
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      const hasToolResult = (parsed.messages ?? []).some((m) => m.role === 'tool');
      const isSubagentCall = (parsed.messages ?? []).some(
        (m) => m.role === 'user' && String(m.content ?? '').includes('focused subagent with role')
      );
      if (isSubagentCall) {
        res.write(
          `data: ${JSON.stringify({ choices: [{ delta: { content: 'SUBAGENT_REPORT_OK' } }] })}\n\n`
        );
      } else if (!hasToolResult) {
        res.write(
          `data: ${JSON.stringify({
            choices: [
              {
                delta: {
                  tool_calls: [
                    {
                      index: 0,
                      id: 'tc-sub-1',
                      type: 'function',
                      function: {
                        name: 'invoke_subagent',
                        arguments: JSON.stringify({ role: 'Code Auditor', prompt: 'Inspect repo' })
                      }
                    }
                  ]
                }
              }
            ]
          })}\n\n`
        );
      } else {
        res.write(
          `data: ${JSON.stringify({ choices: [{ delta: { content: 'FINAL_SYNTHESIS_OK' } }] })}\n\n`
        );
      }
      res.write('data: [DONE]\n\n');
      res.end();
    });

    try {
      const output = await new Promise<string>((resolve, reject) => {
        const child = spawn(process.execPath, [runnerPath, '--acp'], {
          env: {
            ...process.env,
            DEEPSEEK_API_KEY: 'dummy',
            DEEPSEEK_BASE_URL: `${upstream.url}/v1`,
            DEEPSEEK_API_PROTOCOL: 'openai'
          }
        });
        let stdout = '';
        let stderr = '';
        child.stdout.on('data', (d) => {
          stdout += d.toString();
          if (stdout.includes('"stopReason":"end_turn"') || stdout.includes('"error":{')) {
            child.kill();
            resolve(stdout + (stderr ? `\nSTDERR:\n${stderr}` : ''));
          }
        });
        child.stderr.on('data', (d) => {
          stderr += d.toString();
        });
        child.on('close', () => {
          resolve(stdout + (stderr ? `\nSTDERR:\n${stderr}` : ''));
        });
        child.on('error', reject);
        child.stdin.write(
          `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} })}\n`
        );
        child.stdin.write(
          `${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'session/new', params: {} })}\n`
        );
        child.stdin.write(
          `${JSON.stringify({
            jsonrpc: '2.0',
            id: 3,
            method: 'session/prompt',
            params: { sessionId: 's1', prompt: [{ type: 'text', text: 'spawn a subagent' }] }
          })}\n`
        );
      });

      expect(callCount).toBe(3);
      expect(output).toContain('"sessionUpdate":"tool_call"');
      expect(output).toContain('"name":"invoke_subagent"');
      expect(output).toContain('SUBAGENT_REPORT_OK');
      expect(output).toContain('FINAL_SYNTHESIS_OK');
      expect(output).toContain('"sessionUpdate":"usage_update"');
      expect(output).toContain('"size":128000');
    } finally {
      await upstream.close();
    }
  });
});

describe('Agent onboarding gap coverage (Codex/Pi workbench & error classification)', () => {
  it('builds safe Codex TOML MCP overrides for phasor-workbench without mutating config.toml', () => {
    expect(buildCodexMcpConfigArgs([])).toEqual(['-c', 'mcp_servers={}']);
    const args = buildCodexMcpConfigArgs([
      {
        name: 'phasor-workbench',
        command: 'C:\\Program Files\\node\\node.exe',
        args: ['D:\\Phasor\\apps\\daemon\\dist\\mcp-stdio.js'],
        env: [
          { name: 'PHASOR_TASK_ID', value: 'task-1' },
          { name: 'BAD-KEY!', value: 'ignored' }
        ]
      }
    ]);
    expect(args.slice(0, 2)).toEqual(['-c', 'mcp_servers={}']);
    expect(args).toContain(
      'mcp_servers.phasor-workbench.command="C:\\\\Program Files\\\\node\\\\node.exe"'
    );
    expect(args).toContain(
      'mcp_servers.phasor-workbench.args=["D:\\\\Phasor\\\\apps\\\\daemon\\\\dist\\\\mcp-stdio.js"]'
    );
    expect(args).toContain('mcp_servers.phasor-workbench.env.PHASOR_TASK_ID="task-1"');
    expect(args.some((a) => a.includes('BAD-KEY'))).toBe(false);
  });

  it('provisions Pi CLI phasor-workbench extension exposing HITL, orchestration, browser, and web tools', () => {
    const extPath = ensurePhasorPiWorkbenchExtensionFile();
    expect(fs.existsSync(extPath)).toBe(true);
    const source = fs.readFileSync(extPath, 'utf8');
    expect(source).toContain("name: 'phasor_ask_user'");
    expect(source).toContain("name: 'phasor_spawn_worker'");
    expect(source).toContain("name: 'phasor_web_search'");
    expect(source).toContain("name: 'phasor_browser_navigate'");
    expect(source).toContain('/api/mcp/rpc');
  });

  it('classifies auth, context overflow, model unavailable, rate limit, and generic errors accurately', () => {
    expect(classifyAgentError('HTTP 401: invalid_api_key provided')).toBe('auth_expired');
    expect(classifyAgentError('DEEPSEEK_API_KEY is not configured. Configure an API Key')).toBe(
      'auth_expired'
    );
    expect(
      classifyAgentError(
        'This model maximum context length is 128000 tokens (context_length_exceeded)'
      )
    ).toBe('context_overflow');
    expect(classifyAgentError('Error: prompt is too long for this model')).toBe('context_overflow');
    expect(classifyAgentError('HTTP 404: model_not_found: gpt-99-unknown')).toBe(
      'model_unavailable'
    );
    expect(classifyAgentError('403 unauthorized: You are not authorized to use model o3-pro')).toBe(
      'model_unavailable'
    );
    expect(classifyAgentError('HTTP 429: Too Many Requests / rate_limit_exceeded')).toBe(
      'rate_limited'
    );
    expect(classifyAgentError('ENOENT: no such file or directory')).toBe('generic');
  });
});
