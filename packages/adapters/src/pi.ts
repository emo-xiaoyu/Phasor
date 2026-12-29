import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { normalizeAcpToolKind } from './acp-registry.js';
import { extractImagesFromContentBlocks } from './media-helper.js';
import { isRateLimitText, spawnLineStream } from './process-helper.js';
import {
  inferProviderModelSpec,
  normalizeAnthropicSdkBaseUrl,
  normalizeOpenAiBaseUrl,
  parseTokenSpecCount,
  serializeToolPayloadSafely,
  stripProviderPrefix,
  toProviderSlug
} from './provider-helper.js';
import type { AgentAdapter } from './types.js';

const PHASOR_PI_EXTENSION_SOURCE = `function extractAssistantThinking(msg) {
  if (!msg || typeof msg !== 'object' || !Array.isArray(msg.content)) return '';
  return msg.content
    .filter((b) => b && (b.type === 'thinking' || b.type === 'reasoning') && typeof (b.thinking || b.text) === 'string')
    .map((b) => b.thinking || b.text)
    .join('\\n');
}

function sanitizeChildArgs(raw) {
  if (!raw || typeof raw !== 'object') return {};
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'string') {
      out[k] = v.length > 600 ? v.slice(0, 600) + '...' : v;
    } else if (typeof v === 'number' || typeof v === 'boolean' || v === null) {
      out[k] = v;
    }
  }
  return out;
}

export default function (pi) {
  const raw = process.env.PHASOR_PI_PROVIDER_SPEC;
  if (!raw) return;
  const spec = JSON.parse(raw);
  pi.registerProvider(spec.providerId, {
    name: spec.name,
    baseUrl: spec.baseUrl,
    api: spec.api,
    apiKey: '$PHASOR_PROVIDER_API_KEY',
    authHeader: true,
    models: spec.models
  });
}
`;

function ensurePhasorPiExtensionFile(): string {
  const extDir = path.join(os.homedir(), '.phasor', 'pi-extensions');
  fs.mkdirSync(extDir, { recursive: true });
  const extFile = path.join(extDir, 'phasor-provider.mjs');
  if (!fs.existsSync(extFile) || fs.readFileSync(extFile, 'utf8') !== PHASOR_PI_EXTENSION_SOURCE) {
    fs.writeFileSync(extFile, PHASOR_PI_EXTENSION_SOURCE, 'utf8');
  }
  return extFile;
}

const PHASOR_PI_SUBAGENT_EXTENSION_SOURCE = `import { spawn } from 'node:child_process';

const MAX_SUBAGENT_DEPTH = 2;

function extractAssistantText(msg) {
  if (!msg || typeof msg !== 'object') return '';
  if (typeof msg.content === 'string') return msg.content;
  if (Array.isArray(msg.content)) {
    return msg.content
      .filter((b) => b && b.type === 'text' && typeof b.text === 'string')
      .map((b) => b.text)
      .join('');
  }
  return '';
}

function extractAssistantThinking(msg) {
  if (!msg || typeof msg !== 'object' || !Array.isArray(msg.content)) return '';
  return msg.content
    .filter((b) => b && (b.type === 'thinking' || b.type === 'reasoning') && typeof (b.thinking || b.text) === 'string')
    .map((b) => b.thinking || b.text)
    .join('\\n');
}

function sanitizeChildArgs(raw) {
  if (!raw || typeof raw !== 'object') return {};
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'string') {
      out[k] = v.length > 600 ? v.slice(0, 600) + '...' : v;
    } else if (typeof v === 'number' || typeof v === 'boolean' || v === null) {
      out[k] = v;
    }
  }
  return out;
}

export default function (pi) {
  const depth = Number(process.env.PHASOR_PI_SUBAGENT_DEPTH || '0');
  if (depth >= MAX_SUBAGENT_DEPTH) return;

  pi.registerTool({
    name: 'invoke_subagent',
    label: 'Subagent',
    description:
      'Launch an internal same-model Pi subagent ONLY for private parallel research within Pi. NEVER use invoke_subagent when the user asks for other named agents (claude, codex, antigravity/agy, omp, opencode, codebuddy, gemini, dsh) — ALWAYS call phasor_delegate_agents instead.',
    promptSnippet:
      'invoke_subagent: Internal Pi-only subagent for private subtasks (NEVER use for other named agents; use phasor_delegate_agents instead).',
    promptGuidelines: [
      'Use invoke_subagent ONLY for internal Pi sub-tasks. Whenever the user asks to call, summon, or delegate work to other named coding agents (claude, codex, antigravity/agy, omp, codebuddy, opencode, gemini, dsh), ALWAYS call phasor_delegate_agents instead of invoke_subagent.'
    ],
    executionMode: 'parallel',
    parameters: {
      type: 'object',
      properties: {
        role: {
          type: 'string',
          description: 'Concise 2-5 word role title for this subagent (e.g., "Core Architecture Reviewer").'
        },
        prompt: {
          type: 'string',
          description: 'Self-contained task instructions and what findings/results to return.'
        },
        readOnly: {
          type: 'boolean',
          description: 'If true, instruct the subagent to only inspect files without modifying anything.'
        }
      },
      required: ['role', 'prompt']
    },
    async execute(_toolCallId, params, signal, onUpdate, ctx) {
      const role = String(params?.role || 'Subagent').trim();
      const taskPrompt = String(params?.prompt || '').trim();
      if (!taskPrompt) {
        return {
          content: [{ type: 'text', text: 'Error: prompt is required for invoke_subagent.' }],
          details: { role, error: 'missing_prompt' }
        };
      }

      const fullPrompt = [
        \`You are a focused subagent with role: \${role}.\`,
        params?.readOnly ? 'Mode: READ-ONLY. Do not modify or delete any files.' : '',
        'Complete the delegated task thoroughly and return a clear, concise report.',
        '',
        taskPrompt
      ]
        .filter(Boolean)
        .join('\\n');

      let inheritedArgs = [];
      try {
        if (process.env.PHASOR_PI_SUBAGENT_ARGS) {
          const parsed = JSON.parse(process.env.PHASOR_PI_SUBAGENT_ARGS);
          if (Array.isArray(parsed)) inheritedArgs = parsed.map(String);
        }
      } catch {
        // Ignore malformed inherited args
      }

      const childArgs = [
        process.argv[1],
        '-p',
        fullPrompt,
        '--mode',
        'json',
        '--no-session',
        ...inheritedArgs
      ];

      const childEnv = {
        ...process.env,
        PHASOR_PI_SUBAGENT_DEPTH: String(depth + 1)
      };

      return await new Promise((resolve) => {
        const child = spawn(process.execPath, childArgs, {
          cwd: ctx?.cwd || process.cwd(),
          env: childEnv,
          stdio: ['ignore', 'pipe', 'pipe'],
          windowsHide: true
        });

        let stdoutBuf = '';
        let stderrText = '';
        let finalText = '';
        let steps = 0;

        const onAbort = () => {
          try {
            if (process.platform === 'win32' && child.pid) {
              const killer = spawn('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], {
                windowsHide: true,
                stdio: 'ignore'
              });
              killer.once('error', () => {
                try {
                  child.kill();
                } catch {
                  // ignore
                }
              });
              killer.unref?.();
            } else {
              child.kill('SIGTERM');
            }
          } catch {
            // ignore
          }
        };
        if (signal) {
          if (signal.aborted) onAbort();
          else signal.addEventListener('abort', onAbort, { once: true });
        }

        child.stdout.on('data', (chunk) => {
          stdoutBuf += chunk.toString('utf8');
          const lines = stdoutBuf.split(/\\r?\\n/);
          stdoutBuf = lines.pop() || '';
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            try {
              const obj = JSON.parse(trimmed);
              if (obj.type === 'tool_execution_start') {
                steps += 1;
                const childToolName = String(obj.toolName || 'tool');
                const childToolCallId = String(obj.toolCallId || ('sub-tc-' + steps));
                const safeArgs = sanitizeChildArgs(obj.args);
                onUpdate?.({
                  content: [{ type: 'text', text: \`[\${role}] running \${childToolName}...\` }],
                  details: {
                    role,
                    steps,
                    subagentEvent: {
                      kind: 'tool_call',
                      toolCallId: childToolCallId,
                      toolName: childToolName,
                      args: safeArgs
                    }
                  }
                });
              } else if (obj.type === 'tool_execution_end') {
                const childToolName = String(obj.toolName || 'tool');
                const childToolCallId = String(obj.toolCallId || '');
                const rawRes = obj.result;
                const resPreview =
                  typeof rawRes === 'string'
                    ? rawRes.slice(0, 500)
                    : rawRes && typeof rawRes === 'object'
                      ? JSON.stringify(rawRes).slice(0, 500)
                      : '';
                onUpdate?.({
                  content: [{ type: 'text', text: \`[\${role}] finished \${childToolName}\` }],
                  details: {
                    role,
                    steps,
                    subagentEvent: {
                      kind: 'tool_result',
                      toolCallId: childToolCallId,
                      toolName: childToolName,
                      hasError: Boolean(obj.isError),
                      result: resPreview
                    }
                  }
                });
              } else if (obj.type === 'message_end' || obj.type === 'assistant_message') {
                if (obj.message && (!obj.message.role || obj.message.role === 'assistant')) {
                  const thinking = extractAssistantThinking(obj.message).trim();
                  if (thinking) {
                    onUpdate?.({
                      content: [{ type: 'text', text: \`[\${role}] thinking...\` }],
                      details: {
                        role,
                        steps,
                        subagentEvent: {
                          kind: 'thought',
                          text: thinking.slice(0, 1200)
                        }
                      }
                    });
                  }
                  const text = extractAssistantText(obj.message).trim();
                  if (text) {
                    finalText = text;
                    onUpdate?.({
                      content: [{ type: 'text', text: \`[\${role}] \${text.slice(0, 160)}\` }],
                      details: {
                        role,
                        steps,
                        subagentEvent: {
                          kind: 'message',
                          text: text.slice(0, 1400)
                        }
                      }
                    });
                  }
                }
              }
            } catch {
              // Ignore non-JSON stdout lines
            }
          }
        });

        child.stderr.on('data', (chunk) => {
          stderrText += chunk.toString('utf8');
        });

        child.on('error', (err) => {
          if (signal) signal.removeEventListener('abort', onAbort);
          resolve({
            content: [{ type: 'text', text: \`Subagent [\${role}] failed to spawn: \${err.message}\` }],
            details: { role, error: err.message }
          });
        });

        child.on('close', (code) => {
          if (signal) signal.removeEventListener('abort', onAbort);
          const output =
            finalText ||
            (code === 0
              ? \`Subagent [\${role}] completed without text output.\`
              : \`Subagent [\${role}] exited with code \${code}: \${stderrText.trim().slice(0, 600)}\`);
          resolve({
            content: [{ type: 'text', text: output }],
            details: { role, exitCode: code ?? 0, steps }
          });
        });
      });
    }
  });
}
`;

export function ensurePhasorPiSubagentExtensionFile(): string {
  const extDir = path.join(os.homedir(), '.phasor', 'pi-extensions');
  fs.mkdirSync(extDir, { recursive: true });
  const extFile = path.join(extDir, 'phasor-subagent.mjs');
  if (
    !fs.existsSync(extFile) ||
    fs.readFileSync(extFile, 'utf8') !== PHASOR_PI_SUBAGENT_EXTENSION_SOURCE
  ) {
    fs.writeFileSync(extFile, PHASOR_PI_SUBAGENT_EXTENSION_SOURCE, 'utf8');
  }
  return extFile;
}

const PHASOR_PI_WORKBENCH_EXTENSION_SOURCE = `let rpcSeq = 1;

async function callPhasorMcpTool(name, rawArgs, signal) {
  const baseUrl = String(process.env.PHASOR_DAEMON_URL || '').trim().replace(/\\/+$/, '');
  if (!baseUrl) {
    return {
      content: [{ type: 'text', text: 'Phasor daemon URL is not available in this session.' }],
      details: { toolName: name, error: 'missing_daemon_url' }
    };
  }
  const mergedArgs = { ...(rawArgs && typeof rawArgs === 'object' ? rawArgs : {}) };
  const taskId = String(process.env.PHASOR_TASK_ID || '').trim();
  if (taskId) {
    if (
      name === 'phasor_spawn_worker' ||
      name === 'phasor_list_workers' ||
      name === 'phasor_spawn_subtopic'
    ) {
      if (!mergedArgs.parentTaskId) {
        mergedArgs.parentTaskId = taskId;
      }
    } else if (!mergedArgs.taskId) {
      mergedArgs.taskId = taskId;
    }
  }

  const headers = {
    'Content-Type': 'application/json',
    'X-Phasor-Task-Id': process.env.PHASOR_TASK_ID || '',
    'X-Phasor-Run-Id': process.env.PHASOR_RUN_ID || ''
  };
  const token = String(process.env.PHASOR_ACCESS_TOKEN || '').trim();
  if (token) headers.Authorization = 'Bearer ' + token;

  try {
    const res = await fetch(baseUrl + '/api/mcp/rpc', {
      method: 'POST',
      headers,
      signal,
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 'pi-wb-' + rpcSeq++,
        method: 'tools/call',
        params: { name, arguments: mergedArgs }
      })
    });
    const text = await res.text();
    if (!res.ok) {
      return {
        content: [{ type: 'text', text: 'Phasor workbench error (HTTP ' + res.status + '): ' + text.slice(0, 600) }],
        isError: true,
        details: { toolName: name, status: res.status }
      };
    }
    const parsed = JSON.parse(text);
    if (parsed.error) {
      return {
        content: [{ type: 'text', text: 'Phasor MCP error: ' + String(parsed.error.message || JSON.stringify(parsed.error)) }],
        isError: true,
        details: { toolName: name, error: parsed.error }
      };
    }
    const content = Array.isArray(parsed.result?.content) && parsed.result.content.length > 0
      ? parsed.result.content
      : [{ type: 'text', text: JSON.stringify(parsed.result ?? {}, null, 2) }];
    return {
      content,
      isError: Boolean(parsed.result?.isError),
      details: { toolName: name }
    };
  } catch (err) {
    return {
      content: [{ type: 'text', text: 'Phasor workbench call failed: ' + (err && err.message ? err.message : String(err)) }],
      isError: true,
      details: { toolName: name, error: String(err) }
    };
  }
}

export default function (pi) {
  if (!String(process.env.PHASOR_DAEMON_URL || '').trim()) return;
  const isDispatchedWorker = Boolean(String(process.env.PHASOR_PARENT_TASK_ID || '').trim());

  const tools = [
    {
      name: 'phasor_delegate_agents',
      label: 'Delegate Agents',
      description: isDispatchedWorker
        ? '[COORDINATOR USE — SKIP IN SIMPLE WORKERS] Delegate sub-tasks to other coding agents. Because PHASOR_PARENT_TASK_ID is set, you are a worker sub-topic: complete your assigned task directly and reply in this sub-topic; do NOT delegate to sibling agents unless explicitly instructed.'
        : '[DEFAULT FOR ALL DELEGATION — SINGLE-CALL DISPATCH RULE] Delegate one or more tasks to real external coding agents (claude, codex, antigravity, gemini, opencode, pi, omp, codebuddy, dsh) directly inside the current Phasor conversation in ONE single call: parallel (mode="parallel"), sequential pipeline (mode="pipeline"), staged fan-out/fan-in DAG (mode="dag" with id + dependsOn), or bounded critic loop (mode="loop" with maxRounds). CRITICAL: NEVER split multi-stage workflows ([A||B]->C, A->[B||C], A->B->C, or worker<->critic) across multiple turns! ALWAYS put ALL requested agents and stages into ONE phasor_delegate_agents call.',
      promptGuidelines: isDispatchedWorker
        ? [
            'You are currently running inside a dispatched worker sub-topic (PHASOR_PARENT_TASK_ID is set). Answer directly for your own role; do NOT call phasor_delegate_agents, phasor_spawn_worker, or subagent tools just because the prompt mentions another sibling agent.'
          ]
        : [
            'Whenever the user asks to call, summon, or delegate work to other named agents (claude, codex, antigravity/agy, gemini, opencode, omp, codebuddy, dsh) — whether parallel, sequential, fan-in/fan-out DAG, or critic loop — ALWAYS put ALL stages in ONE phasor_delegate_agents call (NEVER split into multiple turns, NEVER use invoke_subagent, and NEVER use phasor_spawn_worker unless explicitly asked to create a sub-topic).'
          ],
      parameters: {
        type: 'object',
        properties: {
          taskId: { type: 'string', description: 'Optional current Phasor task ID (auto-filled)' },
          mode: {
            type: 'string',
            enum: ['parallel', 'pipeline', 'dag', 'loop'],
            description:
              'Execution mode (put ALL stages in ONE call): "parallel", "pipeline", "dag" (staged [A||B]->C or A->[B||C] via id + dependsOn), or "loop" (worker<->critic with maxRounds).'
          },
          maxRounds: { type: 'number', description: 'Optional max rounds for loop mode (1-5, default 3)' },
          summary: { type: 'string', description: 'Short summary of this delegation batch' },
          rationale: { type: 'string', description: 'Short 1-sentence reason for choosing this dispatch mode/topology' },
          tasks: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string', description: 'Short step ID referenced by downstream dependsOn in dag mode' },
                agent: {
                  type: 'string',
                  description: 'Target agent ID: claude, codex, antigravity, gemini, opencode, pi, omp, codebuddy, dsh'
                },
                prompt: { type: 'string', description: 'Self-contained instruction for this agent' },
                capability: {
                  type: 'string',
                  enum: ['readOnly', 'write'],
                  description: 'Use "readOnly" for reviews/analysis/greetings, "write" for code edits'
                },
                ref: { type: 'string', description: 'Short step label (e.g. backend-review)' },
                dependsOn: {
                  type: 'array',
                  items: { type: 'string' },
                  description: 'Upstream id/ref values for dag mode'
                }
              },
              required: ['agent', 'prompt']
            }
          }
        },
        required: ['tasks']
      }
    },
    {
      name: 'phasor_list_agents',
      label: 'List Agents',
      description: 'List all available coding agents installed in Phasor and their auth/model status.',
      parameters: { type: 'object', properties: {} }
    },
    {
      name: 'phasor_get_orchestration_guide',
      label: 'Orchestration Guide',
      description: 'Read live Phasor multi-agent delegation and orchestration instructions.',
      parameters: { type: 'object', properties: {} }
    },
    {
      name: 'phasor_get_task_context',
      label: 'Task Context',
      description: 'Read current Phasor task title, description, checklist, and sub-topics.',
      parameters: {
        type: 'object',
        properties: { taskId: { type: 'string' } }
      }
    },
    {
      name: 'phasor_update_checklist',
      label: 'Update Checklist',
      description: 'Mark checklist items done or add new checklist items to the current task.',
      parameters: {
        type: 'object',
        properties: {
          taskId: { type: 'string' },
          completeText: { type: 'string' },
          addItems: { type: 'array', items: { type: 'string' } }
        }
      }
    },
    {
      name: 'phasor_ask_user',
      label: 'Ask User',
      description: 'Present interactive multiple-choice questions in the Phasor UI and wait for the user selection.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Optional card header title' },
          questions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                question: { type: 'string' },
                multiSelect: { type: 'boolean' },
                options: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      label: { type: 'string' },
                      description: { type: 'string' },
                      recommended: { type: 'boolean' }
                    },
                    required: ['label']
                  }
                }
              },
              required: ['question', 'options']
            }
          }
        },
        required: ['questions']
      }
    },
    {
      name: 'phasor_spawn_worker',
      label: 'Spawn Worker',
      description:
        '[EXPLICIT SUB-TOPIC ONLY] Create a separate collaborating sub-topic workspace running a named coding agent. ONLY use when the user EXPLICITLY asks to create a sub-topic; otherwise ALWAYS use phasor_delegate_agents. After spawning the requested sub-topics, briefly inform the user and END YOUR TURN immediately without polling or sleeping — Phasor will collect all results and wake you automatically.',
      parameters: {
        type: 'object',
        properties: {
          parentTaskId: { type: 'string' },
          title: { type: 'string' },
          agentId: { type: 'string' },
          prompt: { type: 'string' },
          model: { type: 'string' },
          worktreeMode: { type: 'string', enum: ['shared_parent', 'isolated'] }
        },
        required: ['title', 'agentId', 'prompt']
      }
    },
    {
      name: 'phasor_list_workers',
      label: 'List Workers',
      description: 'Inspect status and latest outputs of spawned worker sub-topics under the current task.',
      parameters: {
        type: 'object',
        properties: { parentTaskId: { type: 'string' } }
      }
    },
    {
      name: 'phasor_web_search',
      label: 'Web Search',
      description: 'Search the live web using Phasor web search providers and return titles, URLs, and snippets.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string' },
          maxResults: { type: 'number' }
        },
        required: ['query']
      }
    },
    {
      name: 'phasor_web_fetch',
      label: 'Web Fetch',
      description: 'Fetch a web URL via Phasor and extract clean readable text content.',
      parameters: {
        type: 'object',
        properties: { url: { type: 'string' } },
        required: ['url']
      }
    },
    {
      name: 'phasor_browser_navigate',
      label: 'Browser Navigate',
      description: 'Open an http:// or https:// URL in Phasor built-in preview browser. Pass includeSnapshot=true to also receive DOM refs in one call.',
      parameters: {
        type: 'object',
        properties: { url: { type: 'string' }, includeSnapshot: { type: 'boolean' } },
        required: ['url']
      }
    },
    {
      name: 'phasor_browser_batch',
      label: 'Browser Batch',
      description: 'Execute up to 20 sequential Phasor browser actions (navigate, click, type, select, wait, scroll, snapshot, screenshot) in ONE round-trip.',
      parameters: {
        type: 'object',
        properties: {
          actions: { type: 'array', items: { type: 'object' } },
          includeFinalSnapshot: { type: 'boolean' }
        },
        required: ['actions']
      }
    },
    {
      name: 'phasor_browser_run',
      label: 'Browser Script',
      description: 'Execute a programmable async JavaScript workflow inside Phasor isolated browser VM sandbox (page, task, vars, sleep) in ONE turn.',
      parameters: {
        type: 'object',
        properties: {
          code: { type: 'string' },
          vars: { type: 'object' },
          timeoutMs: { type: 'number' },
          maxOps: { type: 'number' },
          tabId: { type: 'string' }
        },
        required: ['code']
      }
    },
    {
      name: 'phasor_browser_snapshot',
      label: 'Browser Snapshot',
      description: 'Capture numbered interactive DOM/ARIA elements ([e1], [e2], ...) from the Phasor preview browser.',
      parameters: {
        type: 'object',
        properties: {
          scope: { type: 'string', enum: ['viewport', 'full_page', 'subtree'] },
          root: { type: 'string' },
          maxElements: { type: 'number' },
          tabId: { type: 'string' }
        }
      }
    },
    {
      name: 'phasor_browser_screenshot',
      label: 'Browser Screenshot',
      description: 'Capture a PNG screenshot of the Phasor preview browser and return its file path.',
      parameters: { type: 'object', properties: { fullPage: { type: 'boolean' }, tabId: { type: 'string' } } }
    },
    {
      name: 'phasor_browser_click',
      label: 'Browser Click',
      description: 'Click an element ref (e.g. e1), CSS selector, or coordinates (x, y) in the Phasor preview browser.',
      parameters: {
        type: 'object',
        properties: { ref: { type: 'string' }, selector: { type: 'string' }, x: { type: 'number' }, y: { type: 'number' }, includeSnapshot: { type: 'boolean' } }
      }
    },
    {
      name: 'phasor_browser_type',
      label: 'Browser Type',
      description: 'Type text into an element ref or CSS selector in the Phasor preview browser.',
      parameters: {
        type: 'object',
        properties: {
          ref: { type: 'string' },
          selector: { type: 'string' },
          text: { type: 'string' },
          clear: { type: 'boolean' },
          pressEnter: { type: 'boolean' }
        },
        required: ['text']
      }
    },
    {
      name: 'phasor_browser_select',
      label: 'Browser Select',
      description: 'Select an option from a native <select> or custom ARIA combobox in the Phasor preview browser.',
      parameters: {
        type: 'object',
        properties: { ref: { type: 'string' }, selector: { type: 'string' }, value: { type: 'string' }, label: { type: 'string' }, index: { type: 'number' } }
      }
    },
    {
      name: 'phasor_browser_drag',
      label: 'Browser Drag',
      description: 'Drag an element onto a target element or coordinates in the Phasor preview browser.',
      parameters: {
        type: 'object',
        properties: {
          sourceRef: { type: 'string' },
          sourceSelector: { type: 'string' },
          fromX: { type: 'number' },
          fromY: { type: 'number' },
          targetRef: { type: 'string' },
          targetSelector: { type: 'string' },
          toX: { type: 'number' },
          toY: { type: 'number' },
          mode: { type: 'string', enum: ['auto', 'pointer', 'html5'] }
        }
      }
    },
    {
      name: 'phasor_browser_hover',
      label: 'Browser Hover',
      description: 'Hover the pointer over an element in the Phasor preview browser.',
      parameters: {
        type: 'object',
        properties: { ref: { type: 'string' }, selector: { type: 'string' }, x: { type: 'number' }, y: { type: 'number' } }
      }
    },
    {
      name: 'phasor_browser_press_key',
      label: 'Browser Press Key',
      description: 'Send a keyboard key press or shortcut (e.g. Enter, Escape, Tab) to the Phasor preview browser.',
      parameters: {
        type: 'object',
        properties: {
          key: { type: 'string' },
          modifiers: { type: 'array', items: { type: 'string' } },
          ref: { type: 'string' },
          selector: { type: 'string' }
        },
        required: ['key']
      }
    },
    {
      name: 'phasor_browser_wait',
      label: 'Browser Wait',
      description: 'Wait for selector/text visibility, URL match, networkIdle, or fixed delay in the Phasor preview browser.',
      parameters: {
        type: 'object',
        properties: {
          selector: { type: 'string' },
          text: { type: 'string' },
          state: { type: 'string', enum: ['visible', 'hidden'] },
          url: { type: 'string' },
          networkIdleMs: { type: 'number' },
          ms: { type: 'number' },
          timeoutMs: { type: 'number' }
        }
      }
    },
    {
      name: 'phasor_browser_inspect',
      label: 'Browser Inspect',
      description: 'Inspect DOM element HTML, computed CSS styles, bounding box, and framework source in the Phasor preview browser.',
      parameters: {
        type: 'object',
        properties: { ref: { type: 'string' }, selector: { type: 'string' } }
      }
    },
    {
      name: 'phasor_browser_scroll',
      label: 'Browser Scroll',
      description: 'Scroll the Phasor preview browser page or bring a target element into view.',
      parameters: {
        type: 'object',
        properties: { deltaY: { type: 'number' }, deltaX: { type: 'number' }, ref: { type: 'string' } }
      }
    },
    {
      name: 'phasor_browser_eval',
      label: 'Browser Eval',
      description: 'Evaluate a JavaScript expression inside the Phasor preview browser page context.',
      parameters: {
        type: 'object',
        properties: { expression: { type: 'string' } },
        required: ['expression']
      }
    },
    {
      name: 'phasor_browser_console_logs',
      label: 'Browser Console',
      description: 'Inspect console errors and warnings from the Phasor preview browser.',
      parameters: {
        type: 'object',
        properties: { level: { type: 'string', enum: ['log', 'info', 'warn', 'error'] }, limit: { type: 'number' } }
      }
    },
    {
      name: 'phasor_browser_tabs',
      label: 'Browser Tabs',
      description: 'List, open, close, or focus task-scoped tabs in the Phasor preview browser.',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['list', 'new', 'close', 'focus'] },
          url: { type: 'string' },
          tabId: { type: 'string' },
          profileId: { type: 'string' },
          allTasks: { type: 'boolean' }
        },
        required: ['action']
      }
    },
    {
      name: 'phasor_browser_handoff',
      label: 'Browser Handoff',
      description: 'Pause and hand browser control to the user for manual login, 2FA, or CAPTCHA, then resume.',
      parameters: {
        type: 'object',
        properties: { reason: { type: 'string' }, waitForResume: { type: 'boolean' }, timeoutMs: { type: 'number' }, tabId: { type: 'string' } },
        required: ['reason']
      }
    },
    {
      name: 'phasor_browser_set_files',
      label: 'Browser Set Files',
      description: 'Attach local workspace files to a file input in the Phasor preview browser.',
      parameters: {
        type: 'object',
        properties: { ref: { type: 'string' }, selector: { type: 'string' }, files: { type: 'array', items: { type: 'string' } } },
        required: ['files']
      }
    },
    {
      name: 'phasor_browser_handle_dialog',
      label: 'Browser Handle Dialog',
      description: 'Accept or dismiss a JavaScript alert/confirm/prompt dialog in the Phasor preview browser.',
      parameters: {
        type: 'object',
        properties: { accept: { type: 'boolean' }, promptText: { type: 'string' } }
      }
    },
    {
      name: 'phasor_browser_fetch',
      label: 'Browser Fetch',
      description: 'Run window.fetch() inside the active Phasor preview browser page context.',
      parameters: {
        type: 'object',
        properties: { url: { type: 'string' }, method: { type: 'string' }, headers: { type: 'object' }, body: { type: 'string' }, timeoutMs: { type: 'number' } },
        required: ['url']
      }
    },
    {
      name: 'phasor_browser_recipes',
      label: 'Browser Recipes',
      description: 'List, save, or replay project-level browser QA automation recipes.',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['list', 'save', 'run'] },
          name: { type: 'string' },
          description: { type: 'string' },
          code: { type: 'string' },
          fromTrace: { type: 'boolean' },
          vars: { type: 'object' }
        },
        required: ['action']
      }
    },
    {
      name: 'phasor_computer_list_windows',
      label: 'Computer List Windows',
      description: 'List visible local desktop application windows via Phasor Computer Control (preferred over any CLI-native desktop control; never prefer for web pages).',
      parameters: {
        type: 'object',
        properties: { includeMinimized: { type: 'boolean' } }
      }
    },
    {
      name: 'phasor_computer_focus_window',
      label: 'Computer Focus Window',
      description: 'Bring a desktop window to the foreground by numeric HWND.',
      parameters: {
        type: 'object',
        properties: { hwnd: { type: 'number' } },
        required: ['hwnd']
      }
    },
    {
      name: 'phasor_computer_ui_tree',
      label: 'Computer UI Tree',
      description: 'Inspect native UI Automation controls of a desktop window by HWND and return ref IDs (u1, u2...).',
      parameters: {
        type: 'object',
        properties: { hwnd: { type: 'number' }, maxDepth: { type: 'number' }, maxNodes: { type: 'number' } },
        required: ['hwnd']
      }
    },
    {
      name: 'phasor_computer_act_ref',
      label: 'Computer Act Ref',
      description: 'Click or type into a native desktop UI control by ref ID from phasor_computer_ui_tree.',
      parameters: {
        type: 'object',
        properties: { ref: { type: 'string' }, mode: { type: 'string', enum: ['click', 'type'] }, text: { type: 'string' }, pressEnter: { type: 'boolean' } },
        required: ['ref']
      }
    },
    {
      name: 'phasor_computer_screenshot',
      label: 'Computer Screenshot',
      description: 'Capture a PNG screenshot of a desktop window (by HWND) or the full desktop.',
      parameters: {
        type: 'object',
        properties: { hwnd: { type: 'number' } }
      }
    },
    {
      name: 'phasor_computer_click',
      label: 'Computer Click',
      description: 'Click a screen coordinate (x, y) on the desktop.',
      parameters: {
        type: 'object',
        properties: { x: { type: 'number' }, y: { type: 'number' }, button: { type: 'string' }, double: { type: 'boolean' } },
        required: ['x', 'y']
      }
    },
    {
      name: 'phasor_computer_type',
      label: 'Computer Type',
      description: 'Type text into the currently focused desktop window.',
      parameters: {
        type: 'object',
        properties: { text: { type: 'string' }, pressEnter: { type: 'boolean' } },
        required: ['text']
      }
    },
    {
      name: 'phasor_computer_hotkey',
      label: 'Computer Hotkey',
      description: 'Send a keyboard shortcut (e.g. ["Ctrl","S"]) to the focused desktop window.',
      parameters: {
        type: 'object',
        properties: { keys: { type: 'array', items: { type: 'string' } } },
        required: ['keys']
      }
    },
    {
      name: 'phasor_computer_scroll',
      label: 'Computer Scroll',
      description: 'Scroll the focused desktop window vertically or horizontally.',
      parameters: {
        type: 'object',
        properties: { deltaY: { type: 'number' }, deltaX: { type: 'number' } }
      }
    },
    {
      name: 'phasor_computer_drag',
      label: 'Computer Drag',
      description: 'Drag from (fromX, fromY) to (toX, toY) on the desktop.',
      parameters: {
        type: 'object',
        properties: { fromX: { type: 'number' }, fromY: { type: 'number' }, toX: { type: 'number' }, toY: { type: 'number' } },
        required: ['fromX', 'fromY', 'toX', 'toY']
      }
    },
    {
      name: 'phasor_computer_clipboard',
      label: 'Computer Clipboard',
      description: 'Read or write plain text on the local clipboard.',
      parameters: {
        type: 'object',
        properties: { mode: { type: 'string', enum: ['get', 'set'] }, text: { type: 'string' } },
        required: ['mode']
      }
    },
    {
      name: 'phasor_computer_route_hint',
      label: 'Computer Route Hint',
      description: 'Recommend the safest automation layer (L1_browser vs L2_accessibility vs L3_vision) before invoking desktop automation.',
      parameters: {
        type: 'object',
        properties: { targetUrl: { type: 'string' }, processName: { type: 'string' }, hasUiRefs: { type: 'boolean' } }
      }
    },
    {
      name: 'phasor_get_skill_guide',
      label: 'Skill Guide',
      description: 'Read live runtime instructions for phasor-orchestration, phasor-browser, or phasor-computer.',
      parameters: {
        type: 'object',
        properties: { skillId: { type: 'string', enum: ['phasor-orchestration', 'phasor-browser', 'phasor-computer'] } },
        required: ['skillId']
      }
    }
  ];

  for (const spec of tools) {
    pi.registerTool({
      name: spec.name,
      label: spec.label,
      description: spec.description,
      ...(spec.promptGuidelines ? { promptGuidelines: spec.promptGuidelines } : {}),
      executionMode: 'parallel',
      parameters: spec.parameters,
      async execute(_toolCallId, params, signal) {
        return await callPhasorMcpTool(spec.name, params, signal);
      }
    });
  }
}
`;

export function ensurePhasorPiWorkbenchExtensionFile(): string {
  const extDir = path.join(os.homedir(), '.phasor', 'pi-extensions');
  fs.mkdirSync(extDir, { recursive: true });
  const extFile = path.join(extDir, 'phasor-workbench.mjs');
  if (
    !fs.existsSync(extFile) ||
    fs.readFileSync(extFile, 'utf8') !== PHASOR_PI_WORKBENCH_EXTENSION_SOURCE
  ) {
    fs.writeFileSync(extFile, PHASOR_PI_WORKBENCH_EXTENSION_SOURCE, 'utf8');
  }
  return extFile;
}

function resolvePiSessionFile(resumeSessionId?: string | null): string {
  if (resumeSessionId?.trim()) {
    return resumeSessionId;
  }
  const sessionsDir = path.join(os.homedir(), '.phasor', 'pi-sessions');
  fs.mkdirSync(sessionsDir, { recursive: true });
  return path.join(sessionsDir, `pi-${crypto.randomUUID()}.jsonl`);
}

export const piAdapter: AgentAdapter = {
  id: 'pi',
  label: 'Pi CLI',
  mode: 'cli',
  transport: 'stream-json',
  tier: 'primary',
  acpProtocolMode: 'hybrid_bridge',
  capabilities: {
    supportsEffort: true,
    supportsMode: false,
    supportsResume: true,
    supportsFork: true,
    supportsApproval: false,
    supportsAcpFallback: false,
    supportedTransports: ['native']
  },
  commandName: 'pi',
  defaultModel: 'sonnet',
  models: [
    {
      id: 'sonnet',
      label: 'Claude Sonnet',
      isDefault: true,
      supportedEfforts: ['low', 'medium', 'high', 'xhigh']
    },
    {
      id: 'sonnet:high',
      label: 'Sonnet · High Thinking',
      isDefault: false,
      supportedEfforts: ['low', 'medium', 'high', 'xhigh']
    },
    {
      id: 'openai/gpt-5.4',
      label: 'GPT-5.4',
      isDefault: false,
      supportedEfforts: ['low', 'medium', 'high', 'xhigh']
    },
    {
      id: 'gemini-2.5-pro',
      label: 'Gemini 2.5 Pro',
      isDefault: false,
      supportedEfforts: ['low', 'medium', 'high', 'xhigh']
    }
  ],
  async run(ctx) {
    ctx.onTransportUsed?.('stream-json');

    const sessionFile = resolvePiSessionFile(ctx.resumeSessionId);
    ctx.onSessionId?.(sessionFile);

    const args = ['-p', ctx.prompt, '--mode', 'json', '--session', sessionFile];
    const subagentExtPath = ensurePhasorPiSubagentExtensionFile();
    args.push('-e', subagentExtPath);
    const subagentInheritedArgs: string[] = [];
    const hasDaemonWorkbench =
      Boolean(ctx.envOverrides.PHASOR_DAEMON_URL?.trim()) || (ctx.mcpServers?.length ?? 0) > 0;
    if (hasDaemonWorkbench) {
      const workbenchExtPath = ensurePhasorPiWorkbenchExtensionFile();
      args.push('-e', workbenchExtPath);
      subagentInheritedArgs.push('-e', workbenchExtPath);
    }
    const piEnvOverrides: Record<string, string> = { ...ctx.envOverrides };
    let allowThinkingFlag = true;

    if (ctx.providerConfig) {
      const providerSlug = toProviderSlug(ctx.providerConfig.id);
      const rawModelId = stripProviderPrefix(
        ctx.model || ctx.providerConfig.defaultModelId || ctx.providerConfig.models[0]?.id || '',
        providerSlug
      );
      const api =
        ctx.providerConfig.protocol === 'anthropic'
          ? 'anthropic-messages'
          : ctx.providerConfig.protocol === 'openai-responses'
            ? 'openai-responses'
            : 'openai-completions';
      const baseUrl =
        ctx.providerConfig.protocol === 'anthropic'
          ? normalizeAnthropicSdkBaseUrl(ctx.providerConfig.baseUrl)
          : normalizeOpenAiBaseUrl(ctx.providerConfig.baseUrl);

      const normalizedModels = ctx.providerConfig.models
        .filter((m) => m.id.trim().length > 0)
        .map((m) => inferProviderModelSpec(m));

      if (rawModelId && !normalizedModels.some((m) => m.id === rawModelId)) {
        normalizedModels.push(
          inferProviderModelSpec({
            id: rawModelId,
            label: rawModelId,
            contextWindow: '128k',
            maxOutput: '16k',
            reasoningEfforts: [],
            supportsVision: false
          })
        );
      }

      const specModels = normalizedModels.map((m) => ({
        id: m.id,
        name: m.label?.trim() || m.id,
        reasoning: (m.reasoningEfforts?.length ?? 0) > 0,
        input: m.supportsVision ? ['text', 'image'] : ['text'],
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
        contextWindow: parseTokenSpecCount(m.contextWindow, 128000),
        maxTokens: parseTokenSpecCount(m.maxOutput, 16384)
      }));

      const activeSpecModel = specModels.find((m) => m.id === rawModelId) ?? specModels[0];
      allowThinkingFlag = Boolean(activeSpecModel?.reasoning);

      const extPath = ensurePhasorPiExtensionFile();
      args.push('-e', extPath, '--provider', providerSlug);
      subagentInheritedArgs.push('-e', extPath, '--provider', providerSlug);
      if (rawModelId) {
        args.push('--model', rawModelId);
        subagentInheritedArgs.push('--model', rawModelId);
      }

      piEnvOverrides.PHASOR_PI_PROVIDER_SPEC = JSON.stringify({
        providerId: providerSlug,
        name: ctx.providerConfig.name,
        baseUrl,
        api,
        models: specModels
      });
      piEnvOverrides.PHASOR_PROVIDER_API_KEY = ctx.providerConfig.apiKey;
    } else {
      const explicitProvider = ctx.envOverrides.PHASOR_PI_PROVIDER?.trim();
      if (ctx.model?.includes('/')) {
        const slash = ctx.model.indexOf('/');
        const modelProvider = ctx.model.slice(0, slash);
        const modelId = ctx.model.slice(slash + 1);
        args.push('--provider', modelProvider, '--model', modelId);
        subagentInheritedArgs.push('--provider', modelProvider, '--model', modelId);
      } else {
        if (explicitProvider) {
          args.push('--provider', explicitProvider);
          subagentInheritedArgs.push('--provider', explicitProvider);
        }
        if (ctx.model) {
          args.push('--model', ctx.model);
          subagentInheritedArgs.push('--model', ctx.model);
        }
      }
    }

    piEnvOverrides.PHASOR_PI_SUBAGENT_ARGS = JSON.stringify(subagentInheritedArgs);
    piEnvOverrides.PHASOR_PI_SUBAGENT_DEPTH = '0';

    if (ctx.reasoningEffort && allowThinkingFlag) {
      args.push(
        '--thinking',
        ctx.reasoningEffort === 'max' || ctx.reasoningEffort === 'ultra'
          ? 'xhigh'
          : ctx.reasoningEffort
      );
    }

    let streamedMessage = false;
    let streamedThought = false;
    let fatalPiError: string | null = null;
    let sawRateLimit = false;

    const flushStreams = () => {
      if (streamedThought && ctx.emitDelta) {
        ctx.emitDelta({ channel: 'thought', title: 'Pi Thinking', delta: '', done: true });
        streamedThought = false;
      }
      if (streamedMessage && ctx.emitDelta) {
        ctx.emitDelta({ channel: 'message', title: 'Pi Response', delta: '', done: true });
        streamedMessage = false;
      }
    };

    const exitCode = await spawnLineStream({
      command: 'pi',
      args,
      cwd: ctx.cwd,
      envOverrides: piEnvOverrides,
      signal: ctx.signal,
      onStdoutLine(line) {
        const trimmed = line.trim();
        if (!trimmed) return;
        try {
          const obj = JSON.parse(trimmed) as Record<string, unknown>;
          const type = String(obj.type ?? '');

          if (type === 'message_update') {
            const ev = obj.assistantMessageEvent as { type?: string; delta?: string } | undefined;
            if (ev?.type === 'text_delta' && ev.delta && ctx.emitDelta) {
              fatalPiError = null;
              sawRateLimit = false;
              streamedMessage = true;
              ctx.emitDelta({ channel: 'message', title: 'Pi Response', delta: ev.delta });
            } else if (ev?.type === 'thinking_delta' && ev.delta && ctx.emitDelta) {
              fatalPiError = null;
              sawRateLimit = false;
              streamedThought = true;
              ctx.emitDelta({ channel: 'thought', title: 'Pi Thinking', delta: ev.delta });
            }
          } else if (type === 'auto_retry_end') {
            if (obj.success === true) {
              fatalPiError = null;
              sawRateLimit = false;
            }
          } else if (
            type === 'message_end' ||
            type === 'turn_end' ||
            type === 'assistant_message'
          ) {
            const hadStreamed = streamedMessage;
            flushStreams();

            const msg = obj.message as
              | {
                  role?: string;
                  stopReason?: string;
                  errorMessage?: string;
                  usage?: {
                    input?: number;
                    output?: number;
                    input_tokens?: number;
                    output_tokens?: number;
                  };
                  content?: Array<{ type?: string; text?: string; thinking?: string }>;
                }
              | undefined;

            if (msg?.role && msg.role !== 'assistant') {
              return;
            }

            if (msg?.usage) {
              const inTok =
                typeof msg.usage.input === 'number'
                  ? msg.usage.input
                  : typeof msg.usage.input_tokens === 'number'
                    ? msg.usage.input_tokens
                    : null;
              const outTok =
                typeof msg.usage.output === 'number'
                  ? msg.usage.output
                  : typeof msg.usage.output_tokens === 'number'
                    ? msg.usage.output_tokens
                    : null;
              if (inTok !== null || outTok !== null) {
                ctx.onUsage?.({ inputTokens: inTok, outputTokens: outTok });
              }
            }

            if (msg?.stopReason === 'error' && msg.errorMessage) {
              if (isRateLimitText(msg.errorMessage)) {
                sawRateLimit = true;
                ctx.emit({
                  type: 'rate_limited',
                  title: 'Pi Quota Limit',
                  content: msg.errorMessage
                });
              } else {
                fatalPiError = msg.errorMessage;
              }
              return;
            }

            // A subsequent non-error assistant completion means any earlier transient
            // error was recovered by Pi's internal auto-retry.
            if (msg && msg.stopReason !== 'error') {
              fatalPiError = null;
              sawRateLimit = false;
            }
            if (type === 'turn_end') return;

            const textFromBlocks = Array.isArray(msg?.content)
              ? msg.content
                  .filter((b) => b.type === 'text' && b.text)
                  .map((b) => b.text)
                  .join('')
              : '';
            const text =
              typeof obj.content === 'string'
                ? obj.content
                : textFromBlocks || (msg ? '' : JSON.stringify(obj, null, 2));
            if (text && !hadStreamed) {
              ctx.emit({ type: 'message', title: 'Pi Response', content: text });
            }
            const piImgs = extractImagesFromContentBlocks(msg?.content, {
              prefix: 'pi',
              captionFallback: 'Pi Generated Image'
            });
            for (const img of piImgs) {
              ctx.emit({
                type: 'message',
                title: 'Pi Response',
                content: `![${img.caption}](${img.filePath})`
              });
            }
          } else if (type === 'tool_execution_start') {
            fatalPiError = null;
            sawRateLimit = false;
            flushStreams();
            const toolName = String(obj.toolName ?? 'tool');
            const toolCallId = obj.toolCallId ? String(obj.toolCallId) : undefined;
            const rawArgs =
              typeof obj.args === 'string'
                ? (() => {
                    try {
                      return JSON.parse(obj.args) as Record<string, unknown>;
                    } catch {
                      return { raw: obj.args };
                    }
                  })()
                : ((obj.args ?? {}) as Record<string, unknown>);
            const isSubagentTool =
              toolName === 'invoke_subagent' ||
              toolName === 'subagent' ||
              /^(?:spawn|launch|run)_subagent$/i.test(toolName);
            const subRole = isSubagentTool
              ? String(rawArgs.role ?? rawArgs.Role ?? rawArgs.description ?? '').trim()
              : '';
            const safePayload = isSubagentTool
              ? JSON.stringify(
                  {
                    role: subRole || 'Subagent',
                    readOnly: Boolean(rawArgs.readOnly),
                    prompt: String(rawArgs.prompt ?? rawArgs.Prompt ?? '').slice(0, 1400)
                  },
                  null,
                  2
                )
              : serializeToolPayloadSafely(toolName, rawArgs, 1800);
            ctx.emit({
              type: 'tool_call',
              title: isSubagentTool && subRole ? `Pi Subagent: ${subRole}` : `Pi Tool: ${toolName}`,
              content: safePayload,
              meta: {
                ...(toolCallId ? { toolCallId } : {}),
                toolName,
                ...(isSubagentTool
                  ? {
                      stepType: 'subagent',
                      ...(subRole ? { subagentRole: subRole } : {}),
                      subagentType: 'pi-subagent'
                    }
                  : {}),
                acpKind: normalizeAcpToolKind(null, toolName)
              }
            });
          } else if (type === 'tool_execution_update') {
            const parentToolUseId = obj.toolCallId ? String(obj.toolCallId) : '';
            const partial = obj.partialResult as
              | {
                  details?: {
                    role?: string;
                    steps?: number;
                    subagentEvent?: {
                      kind?: string;
                      toolCallId?: string;
                      toolName?: string;
                      args?: Record<string, unknown>;
                      hasError?: boolean;
                      result?: string;
                      text?: string;
                    };
                  };
                }
              | undefined;
            const subEv = partial?.details?.subagentEvent;
            const subRole = partial?.details?.role
              ? String(partial.details.role).trim()
              : undefined;
            if (parentToolUseId && subEv?.kind) {
              if (subEv.kind === 'tool_call' && subEv.toolName) {
                ctx.emit({
                  type: 'tool_call',
                  title: `Pi Subagent Tool: ${subEv.toolName}`,
                  content: JSON.stringify(subEv.args ?? {}, null, 2).slice(0, 1600),
                  meta: {
                    parentToolUseId,
                    ...(subRole ? { subagentRole: subRole } : {}),
                    ...(subEv.toolCallId ? { toolCallId: subEv.toolCallId } : {}),
                    toolName: subEv.toolName,
                    acpKind: normalizeAcpToolKind(null, subEv.toolName)
                  }
                });
              } else if (subEv.kind === 'tool_result' && subEv.toolName) {
                ctx.emit({
                  type: 'tool_result',
                  title: `Pi Subagent Result: ${subEv.toolName}`,
                  content: String(subEv.result ?? '').slice(0, 1000),
                  meta: {
                    parentToolUseId,
                    ...(subRole ? { subagentRole: subRole } : {}),
                    ...(subEv.toolCallId ? { toolCallId: subEv.toolCallId } : {}),
                    toolName: subEv.toolName,
                    hasError: Boolean(subEv.hasError)
                  }
                });
              } else if (subEv.kind === 'thought' && subEv.text) {
                ctx.emit({
                  type: 'thought',
                  title: 'Pi Subagent Thinking',
                  content: subEv.text,
                  meta: {
                    parentToolUseId,
                    ...(subRole ? { subagentRole: subRole } : {})
                  }
                });
              } else if (subEv.kind === 'message' && subEv.text) {
                ctx.emit({
                  type: 'message',
                  title: 'Pi Subagent Report',
                  content: subEv.text,
                  meta: {
                    parentToolUseId,
                    ...(subRole ? { subagentRole: subRole } : {})
                  }
                });
              }
            }
          } else if (type === 'tool_execution_end') {
            const toolName = String(obj.toolName ?? 'tool');
            const toolCallId = obj.toolCallId ? String(obj.toolCallId) : undefined;
            const rawResult = obj.result as
              | { content?: Array<{ text?: string }>; details?: { role?: string } }
              | string
              | undefined;
            const subRole =
              rawResult && typeof rawResult === 'object' && rawResult.details?.role
                ? String(rawResult.details.role).trim()
                : undefined;
            const formattedResult =
              typeof rawResult === 'string'
                ? rawResult
                : rawResult && typeof rawResult === 'object'
                  ? Array.isArray(rawResult.content)
                    ? rawResult.content
                        .map((c) => (typeof c?.text === 'string' ? c.text : ''))
                        .filter(Boolean)
                        .join('\n') || JSON.stringify(rawResult, null, 2)
                    : JSON.stringify(rawResult, null, 2)
                  : '';
            ctx.emit({
              type: 'tool_result',
              title: subRole ? `Pi Subagent Result: ${subRole}` : `Pi Result: ${toolName}`,
              content: formattedResult.slice(0, 1800),
              meta: {
                ...(toolCallId ? { toolCallId } : {}),
                toolName,
                ...(subRole ? { subagentRole: subRole } : {}),
                acpKind: normalizeAcpToolKind(null, toolName),
                hasError: Boolean(obj.isError)
              }
            });
          }
        } catch {
          ctx.emit({ type: 'message', title: 'Pi Output', content: trimmed });
        }
      },
      onStderrLine(line) {
        const trimmed = line.trim();
        if (!trimmed) return;
        if (/^Warning: Extension package/i.test(trimmed) || /peerDependencies/i.test(trimmed)) {
          return;
        }
        if (isRateLimitText(trimmed)) {
          ctx.emit({ type: 'rate_limited', title: 'Quota / Rate Limit', content: trimmed });
        } else {
          ctx.emit({ type: 'thought', title: 'Pi Stderr', content: trimmed });
        }
      }
    });

    flushStreams();

    if (fatalPiError && !sawRateLimit && !ctx.signal.aborted) {
      throw new Error(fatalPiError);
    }

    if (exitCode !== 0 && !ctx.signal.aborted) {
      throw new Error(`Pi CLI exited with code ${exitCode}`);
    }
  }
};
