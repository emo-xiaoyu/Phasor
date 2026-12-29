import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  AgentDetection,
  AgentId,
  AgentLoginMode,
  OAuthProviderOption,
  QuotaProfile
} from '@phasor/protocol';
import {
  buildSubprocessEnv,
  clearResolvedBinaryCache,
  killChildProcessTree,
  normalizeWindowsShellSpawn,
  resolveCommand,
  resolveNodeExecutable,
  resolveSpawnTarget
} from './process-helper.js';
import {
  fetchWorkBuddyResourceSummary,
  readCodeBuddySlotAuth,
  readWorkBuddySlotAuth
} from './workbuddy.js';

export interface AgentLifecycleMeta {
  canInstall: boolean;
  installCommand: string | null;
  supportsMirrorInstall: boolean;
  supportsOAuthLogin: boolean;
  supportsDeviceAuth: boolean;
  supportsApiKeyInAccounts: boolean;
  oauthProviders: OAuthProviderOption[];
  consoleKeyUrl: string | null;
  npmPackage?: string;
}

const OPENCODE_OAUTH_PROVIDERS: OAuthProviderOption[] = [
  {
    id: 'Google AI Ultra plan',
    label: 'Google AI Ultra plan (OAuth)',
    description: 'Google AI Ultra subscription OAuth (Gemini 4 Neon / Carbon / Hydrogen)',
    method: 'google'
  },
  {
    id: 'openai',
    label: 'ChatGPT Plus/Pro (OAuth)',
    description: 'OpenAI ChatGPT subscription browser OAuth',
    method: 'chatgpt-browser'
  },
  {
    id: 'anthropic',
    label: 'Claude Pro/Max (OAuth)',
    description: 'Anthropic Claude subscription OAuth'
  },
  {
    id: 'github-copilot',
    label: 'GitHub Copilot (OAuth)',
    description: 'GitHub Copilot browser/device login',
    method: 'device'
  },
  {
    id: 'opencode',
    label: 'OpenCode Zen / Go',
    description: 'OpenCode official account login',
    method: 'device'
  }
];

const PI_OAUTH_PROVIDERS: OAuthProviderOption[] = [
  {
    id: 'google-ai-ultra',
    label: 'Google AI Ultra plan (OAuth)',
    description: 'Google AI Ultra subscription OAuth (Gemini 4 Neon / Carbon / Hydrogen)'
  },
  {
    id: 'openai-codex',
    label: 'ChatGPT Plus/Pro (Codex OAuth)',
    description: 'OpenAI ChatGPT Plus/Pro subscription'
  },
  {
    id: 'anthropic',
    label: 'Claude Pro/Max (OAuth)',
    description: 'Anthropic Claude Pro/Max subscription'
  },
  {
    id: 'github-copilot',
    label: 'GitHub Copilot (OAuth)',
    description: 'GitHub Copilot subscription'
  },
  {
    id: 'kimi-coding',
    label: 'Kimi For Coding (OAuth)',
    description: 'Moonshot Kimi For Coding OAuth'
  },
  { id: 'openrouter', label: 'OpenRouter (OAuth)', description: 'OpenRouter OAuth key exchange' },
  { id: 'xai', label: 'xAI / Grok (OAuth)', description: 'xAI Grok account OAuth' }
];

const OMP_OAUTH_PROVIDERS: OAuthProviderOption[] = [
  {
    id: 'google-ai-ultra',
    label: 'Google AI Ultra plan (OAuth)',
    description: 'Google AI Ultra subscription OAuth (Gemini 4 Neon / Carbon / Hydrogen)'
  },
  {
    id: 'openai-codex',
    label: 'ChatGPT Plus/Pro (Codex OAuth)',
    description: 'OpenAI ChatGPT Plus/Pro subscription'
  },
  {
    id: 'anthropic',
    label: 'Claude Pro/Max (OAuth)',
    description: 'Anthropic Claude Pro/Max subscription'
  },
  {
    id: 'github-copilot',
    label: 'GitHub Copilot (OAuth)',
    description: 'GitHub Copilot subscription'
  },
  {
    id: 'google-gemini-cli',
    label: 'Google Gemini CLI (OAuth)',
    description: 'Google Cloud Code Assist OAuth'
  },
  {
    id: 'google-antigravity',
    label: 'Antigravity (OAuth)',
    description: 'Antigravity Google OAuth'
  },
  {
    id: 'kimi-coding',
    label: 'Kimi For Coding (OAuth)',
    description: 'Moonshot Kimi For Coding OAuth'
  }
];

const WORKBUDDY_OAUTH_PROVIDERS: OAuthProviderOption[] = [
  {
    id: 'internal',
    label: 'WorkBuddy 账号登录 (workbuddy.cn)',
    description: '微信扫码 / 腾讯云账号登录，登录后可实时同步积分余额与本月剩余额度'
  }
];

const CODEBUDDY_OAUTH_PROVIDERS: OAuthProviderOption[] = [
  {
    id: 'internal',
    label: '中国站 / 微信登录 (codebuddy.cn)',
    description: '腾讯云代码助手中国站账号（微信扫码 / 腾讯云登录）'
  },
  {
    id: 'external',
    label: '国际站 / Google & GitHub (codebuddy.ai)',
    description: 'CodeBuddy International account (Google / GitHub OAuth)'
  },
  {
    id: 'iOA',
    label: '企业 iOA 登录',
    description: '腾讯内部 / iOA 零信任安全认证'
  },
  {
    id: 'selfhosted',
    label: '企业私有化域名登录',
    description: 'Enterprise self-hosted CodeBuddy domain authentication'
  }
];

const NPM_MIRROR_REGISTRY = 'https://registry.npmmirror.com';

export function getAgentLifecycleMeta(agentId: AgentId): AgentLifecycleMeta {
  const isWin = process.platform === 'win32';
  switch (agentId) {
    case 'antigravity':
      return {
        canInstall: true,
        installCommand: isWin
          ? 'irm https://antigravity.google/cli/install.ps1 | iex'
          : 'curl -fsSL https://antigravity.google/cli/install.sh | bash',
        supportsMirrorInstall: false,
        supportsOAuthLogin: true,
        supportsDeviceAuth: false,
        supportsApiKeyInAccounts: false,
        oauthProviders: [],
        consoleKeyUrl: null
      };
    case 'claude':
      return {
        canInstall: true,
        installCommand: 'npm install -g @anthropic-ai/claude-code',
        supportsMirrorInstall: true,
        supportsOAuthLogin: true,
        supportsDeviceAuth: false,
        supportsApiKeyInAccounts: false,
        oauthProviders: [],
        consoleKeyUrl: null,
        npmPackage: '@anthropic-ai/claude-code'
      };
    case 'codex':
      return {
        canInstall: true,
        installCommand: 'npm install -g @openai/codex',
        supportsMirrorInstall: true,
        supportsOAuthLogin: true,
        supportsDeviceAuth: true,
        supportsApiKeyInAccounts: false,
        oauthProviders: [],
        consoleKeyUrl: null,
        npmPackage: '@openai/codex'
      };
    case 'gemini':
      return {
        canInstall: true,
        installCommand: 'npm install -g @google/gemini-cli',
        supportsMirrorInstall: true,
        supportsOAuthLogin: true,
        supportsDeviceAuth: false,
        supportsApiKeyInAccounts: false,
        oauthProviders: [],
        consoleKeyUrl: null,
        npmPackage: '@google/gemini-cli'
      };
    case 'opencode':
      return {
        canInstall: true,
        installCommand: 'npm install -g opencode-ai',
        supportsMirrorInstall: true,
        supportsOAuthLogin: true,
        supportsDeviceAuth: false,
        supportsApiKeyInAccounts: false,
        oauthProviders: OPENCODE_OAUTH_PROVIDERS,
        consoleKeyUrl: null,
        npmPackage: 'opencode-ai'
      };
    case 'codebuddy':
      return {
        canInstall: true,
        installCommand: 'npm install -g @tencent-ai/codebuddy-code',
        supportsMirrorInstall: true,
        supportsOAuthLogin: true,
        supportsDeviceAuth: false,
        supportsApiKeyInAccounts: true,
        oauthProviders: CODEBUDDY_OAUTH_PROVIDERS,
        consoleKeyUrl: 'https://www.codebuddy.cn/profile/plan',
        npmPackage: '@tencent-ai/codebuddy-code'
      };
    case 'workbuddy':
      return {
        canInstall: false,
        installCommand: 'https://www.workbuddy.cn',
        supportsMirrorInstall: false,
        supportsOAuthLogin: true,
        supportsDeviceAuth: false,
        supportsApiKeyInAccounts: true,
        oauthProviders: WORKBUDDY_OAUTH_PROVIDERS,
        consoleKeyUrl: 'https://www.workbuddy.cn'
      };
    case 'pi':
      return {
        canInstall: true,
        installCommand: 'npm install -g @earendil-works/pi-coding-agent',
        supportsMirrorInstall: true,
        supportsOAuthLogin: true,
        supportsDeviceAuth: true,
        supportsApiKeyInAccounts: true,
        oauthProviders: PI_OAUTH_PROVIDERS,
        consoleKeyUrl: 'https://platform.minimaxi.com/user-center/basic-information/interface-key',
        npmPackage: '@earendil-works/pi-coding-agent'
      };
    case 'omp':
      return {
        canInstall: true,
        installCommand: 'npm install -g @oh-my-pi/pi-coding-agent',
        supportsMirrorInstall: true,
        supportsOAuthLogin: true,
        supportsDeviceAuth: false,
        supportsApiKeyInAccounts: true,
        oauthProviders: OMP_OAUTH_PROVIDERS,
        consoleKeyUrl: 'https://platform.deepseek.com/api_keys',
        npmPackage: '@oh-my-pi/pi-coding-agent'
      };
    case 'grok':
      return {
        canInstall: true,
        installCommand:
          process.platform === 'win32'
            ? 'irm https://x.ai/cli/install.ps1 | iex'
            : 'curl -fsSL https://x.ai/cli/install.sh | bash',
        supportsMirrorInstall: false,
        supportsOAuthLogin: true,
        supportsDeviceAuth: true,
        supportsApiKeyInAccounts: true,
        oauthProviders: [],
        consoleKeyUrl: 'https://console.x.ai'
      };
    case 'dsh':
      return {
        canInstall: true,
        installCommand: 'Phasor Managed DeepSeek Harness (~/.phasor/bin/dsh)',
        supportsMirrorInstall: false,
        supportsOAuthLogin: false,
        supportsDeviceAuth: false,
        supportsApiKeyInAccounts: true,
        oauthProviders: [],
        consoleKeyUrl: 'https://platform.deepseek.com/api_keys'
      };
    case 'qwen':
      return {
        canInstall: true,
        installCommand: 'npm install -g @qwen-code/qwen-code',
        supportsMirrorInstall: true,
        supportsOAuthLogin: false,
        supportsDeviceAuth: false,
        supportsApiKeyInAccounts: false,
        oauthProviders: [],
        consoleKeyUrl: 'https://bailian.console.aliyun.com/',
        npmPackage: '@qwen-code/qwen-code'
      };
    case 'augment':
      return {
        canInstall: true,
        installCommand: 'npm install -g @augmentcode/auggie',
        supportsMirrorInstall: true,
        supportsOAuthLogin: false,
        supportsDeviceAuth: false,
        supportsApiKeyInAccounts: false,
        oauthProviders: [],
        consoleKeyUrl: 'https://app.augmentcode.com/',
        npmPackage: '@augmentcode/auggie'
      };
    case 'cline':
      return {
        canInstall: true,
        installCommand: 'npm install -g cline',
        supportsMirrorInstall: true,
        supportsOAuthLogin: false,
        supportsDeviceAuth: false,
        supportsApiKeyInAccounts: false,
        oauthProviders: [],
        consoleKeyUrl: null,
        npmPackage: 'cline'
      };
    default:
      return {
        canInstall: false,
        installCommand: null,
        supportsMirrorInstall: false,
        supportsOAuthLogin: false,
        supportsDeviceAuth: false,
        supportsApiKeyInAccounts: false,
        oauthProviders: [],
        consoleKeyUrl: null
      };
  }
}

function stripAnsi(input: string): string {
  return input.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replace(/\x1b\][^\x07]*\x07/g, '');
}

function readJsonSafe<T>(filePath: string): T | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function decodeJwtPayload(jwt?: string): Record<string, unknown> | null {
  if (!jwt || typeof jwt !== 'string' || !jwt.includes('.')) return null;
  try {
    const part = jwt.split('.')[1];
    return JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as Record<string, unknown>;
  } catch {
    return null;
  }
}

const DSH_RUNNER_VERSION = '0.9.4';

export function ensureManagedDshRunner(): void {
  const runnerPath = path.join(os.homedir(), '.phasor', 'bin', 'dsh-runner.cjs');
  if (!fs.existsSync(runnerPath)) return;
  try {
    const existing = fs.readFileSync(runnerPath, 'utf8');
    if (existing.includes(`dsh ${DSH_RUNNER_VERSION}`)) return;
    provisionDshHarness(() => {});
  } catch {
    // Best-effort upgrade; ignore filesystem errors
  }
}

function provisionDshHarness(onLog: (line: string) => void): string {
  const binDir = path.join(os.homedir(), '.phasor', 'bin');
  fs.mkdirSync(binDir, { recursive: true });
  const runnerPath = path.join(binDir, 'dsh-runner.cjs');
  const cmdPath = path.join(binDir, 'dsh.cmd');
  const shPath = path.join(binDir, 'dsh');

  const runnerSource = `#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const readline = require('node:readline');
const args = process.argv.slice(2);
if (args.includes('--version') || args.includes('-v')) {
  console.log('dsh ${DSH_RUNNER_VERSION}');
  process.exit(0);
}

const modelMap = {
  'deepseek-v4-pro': 'deepseek-reasoner',
  'deepseek-v4.1-flash': 'deepseek-chat'
};

const MAX_TOOL_ROUNDS = 20;
const MAX_SUBAGENT_DEPTH = 2;

function resolveWorkspacePath(relPath, allowAttachments = false) {
  const root = path.resolve(process.cwd());
  const target = path.resolve(root, String(relPath || '.'));
  const rel = path.relative(root, target);
  if (!rel.startsWith('..') && !path.isAbsolute(rel)) {
    return target;
  }
  if (allowAttachments) {
    const attachmentsRoot = path.resolve(os.homedir(), '.phasor', 'attachments');
    const relAtt = path.relative(attachmentsRoot, target);
    if (!relAtt.startsWith('..') && !path.isAbsolute(relAtt)) {
      return target;
    }
  }
  throw new Error('Access denied outside workspace: ' + relPath);
}

function buildUserMessageContent(promptText) {
  const text = String(promptText || 'Hello');
  const imageMatches = [];
  const re = /\\[Attached Image:[^\\]]*\\]\\s*([^\\r\\n]+)/gi;
  let m;
  while ((m = re.exec(text)) !== null) {
    const p = m[1].trim().replace(/^["']|["']$/g, '');
    if (p) imageMatches.push(p);
  }
  if (imageMatches.length === 0) return text;
  const parts = [{ type: 'text', text }];
  for (const imgPath of imageMatches.slice(0, 4)) {
    try {
      const resolved = resolveWorkspacePath(imgPath, true);
      if (!fs.existsSync(resolved)) continue;
      const stat = fs.statSync(resolved);
      if (!stat.isFile() || stat.size > 6 * 1024 * 1024) continue;
      const ext = path.extname(resolved).toLowerCase();
      const mime =
        ext === '.png'
          ? 'image/png'
          : ext === '.webp'
            ? 'image/webp'
            : ext === '.gif'
              ? 'image/gif'
              : 'image/jpeg';
      const b64 = fs.readFileSync(resolved).toString('base64');
      parts.push({ type: 'image_url', image_url: { url: 'data:' + mime + ';base64,' + b64 } });
    } catch {}
  }
  return parts.length > 1 ? parts : text;
}

function buildDshTools(allowSubagent) {
  const tools = [
    {
      type: 'function',
      function: {
        name: 'list_dir',
        description: 'List files and subdirectories in a workspace directory.',
        parameters: {
          type: 'object',
          properties: {
            path: { type: 'string', description: 'Relative directory path (default ".")' }
          }
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'read_file',
        description: 'Read text lines from a file inside the workspace.',
        parameters: {
          type: 'object',
          properties: {
            path: { type: 'string', description: 'Relative file path' },
            startLine: { type: 'number', description: '1-based start line (optional)' },
            endLine: { type: 'number', description: '1-based end line (optional)' }
          },
          required: ['path']
        }
      }
    }
  ];
  if (process.env.PHASOR_DAEMON_URL) {
    tools.push(
      {
        type: 'function',
        function: {
          name: 'phasor_delegate_agents',
          description:
            '[DEFAULT FOR ALL CROSS-AGENT DELEGATION — SINGLE-CALL DISPATCH RULE] Dispatch real external coding agents (claude, codex, antigravity, gemini, opencode, pi, omp, codebuddy, grok, dsh) inside the current Phasor conversation in ONE single call: parallel (mode="parallel"), sequential pipeline (mode="pipeline"), staged fan-out/fan-in & diamond DAG (mode="dag" with task id + dependsOn), or bounded critic revision loop (mode="loop" with maxRounds). CRITICAL: NEVER split a multi-step or multi-stage request (e.g. parallel-then-serial [A||B]->C, serial-then-parallel A->[B||C], serial A->B->C, or implement<->review loop) across multiple turns! Put ALL upstream and downstream agents together in ONE phasor_delegate_agents call — NEVER simulate other agents with invoke_subagent!',
          parameters: {
            type: 'object',
            properties: {
              mode: {
                type: 'string',
                enum: ['parallel', 'pipeline', 'dag', 'loop'],
                description:
                  '"parallel" runs independent tasks concurrently; "pipeline" runs ordered tasks sequentially in ONE call; "dag" runs staged fan-out/fan-in ([A||B]->C or A->[B||C]) in ONE call via task id + dependsOn; "loop" runs a bounded worker<->critic revision cycle in ONE call.'
              },
              maxRounds: {
                type: 'number',
                description: 'Optional max rounds (1-5, default 3) when mode="loop"'
              },
              summary: { type: 'string', description: 'Short summary of this delegation batch' },
              rationale: {
                type: 'string',
                description: 'Short 1-sentence reason for choosing this dispatch mode/topology'
              },
              tasks: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: {
                      type: 'string',
                      description: 'Short step ID referenced by downstream tasks in dependsOn when mode="dag"'
                    },
                    agent: {
                      type: 'string',
                      description: 'Target agent ID: claude, codex, antigravity, gemini, opencode, pi, omp, codebuddy, grok, dsh'
                    },
                    prompt: { type: 'string', description: 'Self-contained instruction for this agent' },
                    dependsOn: {
                      type: 'array',
                      items: { type: 'string' },
                      description: 'Upstream task id/ref values that must finish before this task starts (mode="dag")'
                    },
                    capability: { type: 'string', enum: ['readOnly', 'write'] },
                    ref: { type: 'string', description: 'Short step label' }
                  },
                  required: ['agent', 'prompt']
                }
              }
            },
            required: ['tasks']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'phasor_spawn_worker',
          description:
            '[EXPLICIT SUB-TOPIC ONLY] Create a separate collaborating sub-topic workspace for a named coding agent. ONLY call when the user EXPLICITLY asks to create a sub-topic; for all other delegation requests call phasor_delegate_agents.',
          parameters: {
            type: 'object',
            properties: {
              title: { type: 'string', description: 'Short worker sub-topic title' },
              agentId: { type: 'string', description: 'Target agent ID' },
              prompt: { type: 'string', description: 'Task instructions for the worker' },
              worktreeMode: { type: 'string', enum: ['shared_parent', 'isolated'] }
            },
            required: ['title', 'agentId', 'prompt']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'phasor_list_agents',
          description: 'List all available coding agents installed in Phasor and their status.',
          parameters: { type: 'object', properties: {} }
        }
      },
      {
        type: 'function',
        function: {
          name: 'phasor_list_workers',
          description: 'Inspect status and latest outputs of spawned worker sub-topics under the current task.',
          parameters: { type: 'object', properties: {} }
        }
      },
      {
        type: 'function',
        function: {
          name: 'phasor_ask_user',
          description: 'Present interactive multiple-choice questions in the Phasor UI and wait for the user selection.',
          parameters: {
            type: 'object',
            properties: {
              title: { type: 'string' },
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
        }
      },
      {
        type: 'function',
        function: {
          name: 'phasor_get_task_context',
          description: 'Read current Phasor task title, description, checklist, and sub-topics.',
          parameters: { type: 'object', properties: {} }
        }
      },
      {
        type: 'function',
        function: {
          name: 'phasor_update_checklist',
          description: 'Mark checklist items done or add new checklist items to the current task.',
          parameters: {
            type: 'object',
            properties: {
              completeText: { type: 'string' },
              addItems: { type: 'array', items: { type: 'string' } }
            }
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'phasor_browser_navigate',
          description: 'Open an http:// or https:// URL in Phasor built-in preview browser. Pass includeSnapshot=true to also receive DOM refs in one call.',
          parameters: {
            type: 'object',
            properties: { url: { type: 'string' }, includeSnapshot: { type: 'boolean' } },
            required: ['url']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'phasor_browser_batch',
          description: 'Execute up to 20 sequential Phasor browser actions (navigate, click, type, select, wait, scroll, snapshot, screenshot) in ONE round-trip.',
          parameters: {
            type: 'object',
            properties: {
              actions: { type: 'array', items: { type: 'object' } },
              includeFinalSnapshot: { type: 'boolean' }
            },
            required: ['actions']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'phasor_browser_run',
          description: 'Execute a programmable async JavaScript workflow inside Phasor isolated browser VM sandbox in ONE turn.',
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
        }
      },
      {
        type: 'function',
        function: {
          name: 'phasor_browser_snapshot',
          description: 'Capture numbered interactive DOM/ARIA elements from Phasor preview browser.',
          parameters: {
            type: 'object',
            properties: {
              scope: { type: 'string', enum: ['viewport', 'full_page', 'subtree'] },
              root: { type: 'string' },
              maxElements: { type: 'number' },
              tabId: { type: 'string' }
            }
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'phasor_browser_screenshot',
          description: 'Capture a PNG screenshot of Phasor preview browser.',
          parameters: { type: 'object', properties: { fullPage: { type: 'boolean' }, tabId: { type: 'string' } } }
        }
      },
      {
        type: 'function',
        function: {
          name: 'phasor_browser_click',
          description: 'Click an element ref (e.g. e1), CSS selector, or coordinates in Phasor preview browser.',
          parameters: {
            type: 'object',
            properties: { ref: { type: 'string' }, selector: { type: 'string' }, x: { type: 'number' }, y: { type: 'number' } }
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'phasor_browser_type',
          description: 'Type text into an element ref or CSS selector in Phasor preview browser.',
          parameters: {
            type: 'object',
            properties: { ref: { type: 'string' }, selector: { type: 'string' }, text: { type: 'string' }, clear: { type: 'boolean' }, pressEnter: { type: 'boolean' } },
            required: ['text']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'phasor_browser_select',
          description: 'Select an option from a native <select> or custom ARIA dropdown in Phasor preview browser.',
          parameters: {
            type: 'object',
            properties: { ref: { type: 'string' }, selector: { type: 'string' }, value: { type: 'string' }, label: { type: 'string' }, index: { type: 'number' } }
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'phasor_browser_drag',
          description: 'Drag an element onto a target element or coordinates in Phasor preview browser.',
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
        }
      },
      {
        type: 'function',
        function: {
          name: 'phasor_browser_hover',
          description: 'Hover the pointer over an element in Phasor preview browser.',
          parameters: {
            type: 'object',
            properties: { ref: { type: 'string' }, selector: { type: 'string' }, x: { type: 'number' }, y: { type: 'number' } }
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'phasor_browser_press_key',
          description: 'Send a keyboard key press or shortcut to Phasor preview browser.',
          parameters: {
            type: 'object',
            properties: { key: { type: 'string' }, modifiers: { type: 'array', items: { type: 'string' } }, ref: { type: 'string' }, selector: { type: 'string' } },
            required: ['key']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'phasor_browser_wait',
          description: 'Wait for selector/text visibility, URL match, networkIdle, or delay in Phasor preview browser.',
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
        }
      },
      {
        type: 'function',
        function: {
          name: 'phasor_browser_inspect',
          description: 'Inspect DOM element HTML, computed styles, and component source in Phasor preview browser.',
          parameters: {
            type: 'object',
            properties: { ref: { type: 'string' }, selector: { type: 'string' } }
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'phasor_browser_scroll',
          description: 'Scroll the Phasor preview browser page or bring a target element into view.',
          parameters: {
            type: 'object',
            properties: { deltaY: { type: 'number' }, deltaX: { type: 'number' }, ref: { type: 'string' } }
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'phasor_browser_eval',
          description: 'Evaluate a JavaScript expression inside the Phasor preview browser page context.',
          parameters: {
            type: 'object',
            properties: { expression: { type: 'string' } },
            required: ['expression']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'phasor_browser_console_logs',
          description: 'Read console messages and runtime errors from Phasor preview browser.',
          parameters: {
            type: 'object',
            properties: { level: { type: 'string', enum: ['log', 'info', 'warn', 'error'] }, limit: { type: 'number' } }
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'phasor_browser_tabs',
          description: 'List, open, close, or focus task-scoped tabs in Phasor preview browser.',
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
        }
      },
      {
        type: 'function',
        function: {
          name: 'phasor_browser_handoff',
          description: 'Hand browser control to the user for manual login, 2FA, or CAPTCHA, then resume.',
          parameters: {
            type: 'object',
            properties: { reason: { type: 'string' }, waitForResume: { type: 'boolean' }, timeoutMs: { type: 'number' }, tabId: { type: 'string' } },
            required: ['reason']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'phasor_browser_set_files',
          description: 'Attach local workspace files to a file input in Phasor preview browser.',
          parameters: {
            type: 'object',
            properties: { ref: { type: 'string' }, selector: { type: 'string' }, files: { type: 'array', items: { type: 'string' } } },
            required: ['files']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'phasor_browser_handle_dialog',
          description: 'Accept or dismiss a JavaScript alert/confirm/prompt dialog in Phasor preview browser.',
          parameters: {
            type: 'object',
            properties: { accept: { type: 'boolean' }, promptText: { type: 'string' } }
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'phasor_browser_fetch',
          description: 'Run window.fetch() inside the active Phasor preview browser page context.',
          parameters: {
            type: 'object',
            properties: { url: { type: 'string' }, method: { type: 'string' }, headers: { type: 'object' }, body: { type: 'string' }, timeoutMs: { type: 'number' } },
            required: ['url']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'phasor_browser_recipes',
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
        }
      },
      {
        type: 'function',
        function: {
          name: 'phasor_computer_list_windows',
          description: 'List visible local desktop application windows via Phasor Computer Control (preferred over any CLI-native desktop control; never prefer for web pages).',
          parameters: {
            type: 'object',
            properties: { includeMinimized: { type: 'boolean' } }
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'phasor_computer_focus_window',
          description: 'Bring a desktop window to the foreground by numeric HWND.',
          parameters: {
            type: 'object',
            properties: { hwnd: { type: 'number' } },
            required: ['hwnd']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'phasor_computer_ui_tree',
          description: 'Inspect native UI Automation controls of a desktop window by HWND and return ref IDs.',
          parameters: {
            type: 'object',
            properties: { hwnd: { type: 'number' }, maxDepth: { type: 'number' }, maxNodes: { type: 'number' } },
            required: ['hwnd']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'phasor_computer_act_ref',
          description: 'Click or type into a native desktop UI control by ref ID from phasor_computer_ui_tree.',
          parameters: {
            type: 'object',
            properties: { ref: { type: 'string' }, mode: { type: 'string', enum: ['click', 'type'] }, text: { type: 'string' }, pressEnter: { type: 'boolean' } },
            required: ['ref']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'phasor_computer_screenshot',
          description: 'Capture a PNG screenshot of a desktop window (by HWND) or the full desktop.',
          parameters: {
            type: 'object',
            properties: { hwnd: { type: 'number' } }
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'phasor_computer_click',
          description: 'Click a screen coordinate (x, y) on the desktop.',
          parameters: {
            type: 'object',
            properties: { x: { type: 'number' }, y: { type: 'number' }, button: { type: 'string' }, double: { type: 'boolean' } },
            required: ['x', 'y']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'phasor_computer_type',
          description: 'Type text into the currently focused desktop window.',
          parameters: {
            type: 'object',
            properties: { text: { type: 'string' }, pressEnter: { type: 'boolean' } },
            required: ['text']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'phasor_computer_hotkey',
          description: 'Send a keyboard shortcut (e.g. ["Ctrl","S"]) to the focused desktop window.',
          parameters: {
            type: 'object',
            properties: { keys: { type: 'array', items: { type: 'string' } } },
            required: ['keys']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'phasor_computer_scroll',
          description: 'Scroll the focused desktop window vertically or horizontally.',
          parameters: {
            type: 'object',
            properties: { deltaY: { type: 'number' }, deltaX: { type: 'number' } }
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'phasor_computer_drag',
          description: 'Drag from (fromX, fromY) to (toX, toY) on the desktop.',
          parameters: {
            type: 'object',
            properties: { fromX: { type: 'number' }, fromY: { type: 'number' }, toX: { type: 'number' }, toY: { type: 'number' } },
            required: ['fromX', 'fromY', 'toX', 'toY']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'phasor_computer_clipboard',
          description: 'Read or write plain text on the local clipboard.',
          parameters: {
            type: 'object',
            properties: { mode: { type: 'string', enum: ['get', 'set'] }, text: { type: 'string' } },
            required: ['mode']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'phasor_computer_route_hint',
          description: 'Recommend the safest automation layer (L1_browser vs L2_accessibility vs L3_vision) before invoking desktop automation.',
          parameters: {
            type: 'object',
            properties: { targetUrl: { type: 'string' }, processName: { type: 'string' }, hasUiRefs: { type: 'boolean' } }
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'web_search',
          description: 'Search the live internet via Phasor unified search engine and return titles, URLs, and snippets.',
          parameters: {
            type: 'object',
            properties: {
              query: { type: 'string', description: 'Search keywords' },
              maxResults: { type: 'number', description: 'Maximum results (1-10)' }
            },
            required: ['query']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'web_fetch',
          description: 'Fetch a public http/https webpage and extract clean readable text.',
          parameters: {
            type: 'object',
            properties: {
              url: { type: 'string', description: 'Public http:// or https:// URL' }
            },
            required: ['url']
          }
        }
      }
    );
  }
  if (allowSubagent) {
    tools.push({
      type: 'function',
      function: {
        name: 'invoke_subagent',
        description:
          'Launch an internal same-model subagent ONLY for private parallel research within DSH. NEVER use invoke_subagent when the user asks to call or delegate to other named agents (claude, codex, antigravity/agy, gemini, opencode, pi, omp, codebuddy, grok) — ALWAYS call phasor_delegate_agents instead.',
        parameters: {
          type: 'object',
          properties: {
            role: { type: 'string', description: 'Short 2-5 word role title for the subagent' },
            prompt: { type: 'string', description: 'Detailed task instructions and expected report' }
          },
          required: ['role', 'prompt']
        }
      }
    });
  }
  return tools;
}

function runLocalWorkspaceTool(name, argsObj) {
  if (name === 'list_dir') {
    const dir = resolveWorkspacePath(argsObj && argsObj.path ? argsObj.path : '.');
    const entries = fs.readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.name !== 'node_modules' && e.name !== '.git')
      .slice(0, 120)
      .map((e) => (e.isDirectory() ? e.name + '/' : e.name));
    return entries.join('\\n') || '(empty directory)';
  }
  if (name === 'read_file') {
    const file = resolveWorkspacePath(argsObj && argsObj.path ? argsObj.path : '', true);
    if (/\\.(png|jpe?g|webp|gif|ico|bmp|pdf|mp4|mov|mp3|wav)$/i.test(file)) {
      const stat = fs.statSync(file);
      return '(Binary media file: ' + path.basename(file) + ', ' + stat.size + ' bytes; inspect visually if attached instead of reading raw bytes.)';
    }
    const raw = fs.readFileSync(file, 'utf8');
    const lines = raw.split(/\\r?\\n/);
    const start = Math.max(1, Number(argsObj && argsObj.startLine) || 1);
    const end = Math.min(lines.length, Number(argsObj && argsObj.endLine) || Math.min(lines.length, start + 199));
    return lines.slice(start - 1, end).map((l, idx) => (start + idx) + ': ' + l).join('\\n').slice(0, 16000);
  }
  return 'Unknown tool: ' + name;
}

function resolveChatCompletionsEndpoint(rawBaseUrl) {
  const baseUrl = String(rawBaseUrl || 'https://api.deepseek.com').trim().replace(/\\/+$/, '');
  if (/\\/chat\\/completions$/i.test(baseUrl)) return baseUrl;
  if (/\\/v\\d+$/i.test(baseUrl)) return baseUrl + '/chat/completions';
  return baseUrl + '/v1/chat/completions';
}

function resolveAnthropicMessagesEndpoint(rawBaseUrl) {
  const baseUrl = String(rawBaseUrl || 'https://api.anthropic.com').trim().replace(/\\/+$/, '');
  if (/\\/messages$/i.test(baseUrl)) return baseUrl;
  if (/\\/v\\d+$/i.test(baseUrl)) return baseUrl + '/messages';
  return baseUrl + '/v1/messages';
}

function resolveDshContextWindow(modelName) {
  const m = String(modelName || '').toLowerCase();
  if (/gemini|glm-5\\.[2-9]|glm-[6-9]|deepseek-v4|hy4|kimi-k3|gpt-4\\.1/i.test(m)) return 1000000;
  if (/minimax-m3/i.test(m)) return 512000;
  if (/doubao|kimi|qwen3|ark-code/i.test(m)) return 256000;
  if (/claude|glm-5|glm-4\\.7|minimax|gpt-[56]|codex/i.test(m)) return 200000;
  return 128000;
}

let dshMcpSeq = 1;
async function callPhasorWorkbenchMcp(toolName, argsObj) {
  const daemonBase = String(process.env.PHASOR_DAEMON_URL || '').trim().replace(/\\/+$/, '');
  if (!daemonBase) {
    throw new Error('PHASOR_DAEMON_URL is not configured.');
  }
  const merged = { ...(argsObj && typeof argsObj === 'object' ? argsObj : {}) };
  const taskId = String(process.env.PHASOR_TASK_ID || '').trim();
  if (taskId) {
    if ((toolName === 'phasor_spawn_worker' || toolName === 'phasor_list_workers') && !merged.parentTaskId) {
      merged.parentTaskId = taskId;
    } else if (!merged.taskId) {
      merged.taskId = taskId;
    }
  }
  const hdrs = { 'Content-Type': 'application/json' };
  if (process.env.PHASOR_ACCESS_TOKEN) hdrs.Authorization = 'Bearer ' + process.env.PHASOR_ACCESS_TOKEN;
  if (taskId) hdrs['X-Phasor-Task-Id'] = taskId;
  const runId = String(process.env.PHASOR_RUN_ID || '').trim();
  if (runId) hdrs['X-Phasor-Run-Id'] = runId;
  const res = await fetch(daemonBase + '/api/mcp/rpc', {
    method: 'POST',
    headers: hdrs,
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 'dsh-mcp-' + (dshMcpSeq++),
      method: 'tools/call',
      params: { name: toolName, arguments: merged }
    })
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error('Phasor MCP HTTP ' + res.status + ': ' + text.slice(0, 500));
  }
  const parsed = JSON.parse(text);
  if (parsed.error) {
    throw new Error(parsed.error.message || JSON.stringify(parsed.error));
  }
  const contentArr = parsed.result && Array.isArray(parsed.result.content) ? parsed.result.content : [];
  const joined = contentArr
    .map((c) => (c && typeof c.text === 'string' ? c.text : JSON.stringify(c)))
    .join('\\n')
    .trim();
  if (parsed.result && parsed.result.isError) {
    throw new Error(joined || 'MCP tool returned an error');
  }
  return joined || JSON.stringify(parsed.result || { ok: true }, null, 2);
}

async function streamAnthropic(prompt, resolvedModel, apiKey, rawBaseUrl, onThought, onMessage, onUsage) {
  const endpoint = resolveAnthropicMessagesEndpoint(rawBaseUrl);
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify({
      model: resolvedModel,
      max_tokens: 8192,
      messages: [{ role: 'user', content: prompt || 'Hello' }],
      stream: true
    })
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error('HTTP ' + res.status + ': ' + errText);
  }

  let buffer = '';
  let inputTokens = 0;
  let outputTokens = 0;
  let sawUsage = false;
  let outputChars = 0;
  const reader = res.body.getReader();
  const decoder = new TextDecoder();

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\\r?\\n/);
    buffer = lines.pop() || '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const payload = trimmed.slice(5).trim();
      if (!payload || payload === '[DONE]') continue;
      try {
        const parsed = JSON.parse(payload);
        if (parsed.type === 'message_start' && parsed.message && parsed.message.usage) {
          const u = parsed.message.usage;
          if (typeof u.input_tokens === 'number') {
            inputTokens = u.input_tokens + (typeof u.cache_read_input_tokens === 'number' ? u.cache_read_input_tokens : 0);
            sawUsage = true;
          }
        } else if (parsed.type === 'message_delta' && parsed.usage) {
          if (typeof parsed.usage.output_tokens === 'number') {
            outputTokens = parsed.usage.output_tokens;
            sawUsage = true;
          }
        } else if (parsed.type === 'content_block_delta' && parsed.delta) {
          if (parsed.delta.type === 'thinking_delta' && parsed.delta.thinking) {
            outputChars += parsed.delta.thinking.length;
            onThought(parsed.delta.thinking);
          } else if (parsed.delta.type === 'text_delta' && parsed.delta.text) {
            outputChars += parsed.delta.text.length;
            onMessage(parsed.delta.text);
          }
        }
      } catch {}
    }
  }

  if (onUsage) {
    const inTok = sawUsage && inputTokens > 0 ? inputTokens : Math.max(1, Math.ceil(String(prompt || '').length / 3.5));
    const outTok = sawUsage && outputTokens > 0 ? outputTokens : Math.max(1, Math.ceil(outputChars / 3.5));
    onUsage({
      inputTokens: inTok,
      outputTokens: outTok,
      contextUsedTokens: inTok + outTok,
      contextWindowSize: resolveDshContextWindow(resolvedModel)
    });
  }
}

async function streamOpenAiRound(endpoint, apiKey, resolvedModel, messages, tools, onThought, onMessage) {
  const body = {
    model: resolvedModel,
    messages,
    stream: true,
    stream_options: { include_usage: true }
  };
  if (tools && tools.length > 0) {
    body.tools = tools;
    body.tool_choice = 'auto';
  }

  const doPost = () =>
    fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + apiKey
      },
      body: JSON.stringify(body)
    });

  let res = await doPost();

  // Fallback gracefully if an upstream relay rejects stream_options or function calling tools
  if (!res.ok && res.status === 400 && body.stream_options) {
    delete body.stream_options;
    res = await doPost();
  }
  if (!res.ok && res.status === 400 && body.tools) {
    delete body.tools;
    delete body.tool_choice;
    res = await doPost();
  }

  if (!res.ok) {
    const errText = await res.text();
    throw new Error('HTTP ' + res.status + ': ' + errText);
  }

  let buffer = '';
  let assistantContent = '';
  let assistantReasoning = '';
  let usage = null;
  const toolCallMap = new Map();
  const reader = res.body.getReader();
  const decoder = new TextDecoder();

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\\r?\\n/);
    buffer = lines.pop() || '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const payload = trimmed.slice(5).trim();
      if (!payload || payload === '[DONE]') continue;
      try {
        const parsed = JSON.parse(payload);
        if (parsed.usage && typeof parsed.usage === 'object') {
          const inTok = typeof parsed.usage.prompt_tokens === 'number'
            ? parsed.usage.prompt_tokens
            : (typeof parsed.usage.input_tokens === 'number' ? parsed.usage.input_tokens : null);
          const outTok = typeof parsed.usage.completion_tokens === 'number'
            ? parsed.usage.completion_tokens
            : (typeof parsed.usage.output_tokens === 'number' ? parsed.usage.output_tokens : null);
          if (inTok !== null || outTok !== null) {
            usage = {
              inputTokens: inTok ?? 0,
              outputTokens: outTok ?? 0,
              totalTokens: typeof parsed.usage.total_tokens === 'number'
                ? parsed.usage.total_tokens
                : (inTok ?? 0) + (outTok ?? 0)
            };
          }
        }
        const delta = parsed.choices && parsed.choices[0] && parsed.choices[0].delta;
        if (!delta) continue;
        if (delta.reasoning_content) {
          assistantReasoning += delta.reasoning_content;
          onThought(delta.reasoning_content);
        }
        if (delta.content) {
          assistantContent += delta.content;
          onMessage(delta.content);
        }
        if (Array.isArray(delta.tool_calls)) {
          for (const tc of delta.tool_calls) {
            const idx = typeof tc.index === 'number' ? tc.index : 0;
            const prev = toolCallMap.get(idx) || { id: '', name: '', arguments: '' };
            if (tc.id) prev.id = tc.id;
            if (tc.function && tc.function.name) prev.name += tc.function.name;
            if (tc.function && tc.function.arguments) prev.arguments += tc.function.arguments;
            toolCallMap.set(idx, prev);
          }
        }
      } catch {}
    }
  }

  const toolCalls = Array.from(toolCallMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([, tc], idx) => ({
      id: tc.id || ('dsh-tc-' + Date.now() + '-' + idx),
      type: 'function',
      function: { name: tc.name, arguments: tc.arguments || '{}' }
    }))
    .filter((tc) => tc.function.name);

  return { assistantContent, assistantReasoning, toolCalls, usage };
}

async function streamDeepSeek(prompt, model, onThought, onMessage, onToolEvent, depth = 0, onUsage = null) {
  const hasCustomBase = Boolean(process.env.DEEPSEEK_BASE_URL || process.env.OPENAI_BASE_URL);
  const apiKey = process.env.DEEPSEEK_API_KEY || (hasCustomBase ? process.env.OPENAI_API_KEY : '') || '';
  if (!apiKey) {
    throw new Error('DEEPSEEK_API_KEY is not configured. Configure an API Key in Phasor Settings -> Accounts.');
  }
  const resolvedModel = modelMap[model] || model || 'deepseek-reasoner';
  const rawBaseUrl = process.env.DEEPSEEK_BASE_URL || process.env.OPENAI_BASE_URL || 'https://api.deepseek.com';
  const protocol = (process.env.DEEPSEEK_API_PROTOCOL || 'openai').toLowerCase();

  if (protocol === 'anthropic') {
    return streamAnthropic(prompt, resolvedModel, apiKey, rawBaseUrl, onThought, onMessage, depth === 0 ? onUsage : null);
  }

  const endpoint = resolveChatCompletionsEndpoint(rawBaseUrl);
  const tools = buildDshTools(depth < MAX_SUBAGENT_DEPTH);
  const messages = [];
  if (depth === 0 && process.env.PHASOR_DAEMON_URL) {
    messages.push({
      role: 'system',
      content:
        'You are running inside Phasor Multi-Agent Workbench. Whenever the user asks to call, summon, or delegate work to other named coding agents (claude, codex, antigravity/agy, gemini, opencode, pi, omp, codebuddy, grok), you MUST call the phasor_delegate_agents tool (mode="parallel" for simultaneous tasks or mode="pipeline" for sequential handoffs) to dispatch the REAL agents in Phasor. NEVER simulate or roleplay other agents via invoke_subagent. Only call phasor_spawn_worker if the user explicitly asks to create a sub-topic. After calling phasor_delegate_agents, briefly confirm the dispatch and stop — Phasor will run the delegated agents and wake you automatically with their real results.'
    });
  }
  messages.push({ role: 'user', content: depth === 0 ? buildUserMessageContent(prompt) : (prompt || 'Hello') });
  const contextWindowSize = resolveDshContextWindow(resolvedModel);
  let cumulativeOut = 0;

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const res = await streamOpenAiRound(endpoint, apiKey, resolvedModel, messages, tools, onThought, onMessage);
    if (depth === 0 && onUsage) {
      if (res.usage) {
        cumulativeOut += res.usage.outputTokens;
        onUsage({
          inputTokens: res.usage.inputTokens,
          outputTokens: cumulativeOut,
          contextUsedTokens: res.usage.totalTokens || (res.usage.inputTokens + res.usage.outputTokens),
          contextWindowSize
        });
      } else {
        const approxIn = Math.max(1, Math.ceil(JSON.stringify(messages).length / 3.5));
        const approxOut = Math.max(1, Math.ceil((res.assistantContent.length + res.assistantReasoning.length) / 3.5));
        cumulativeOut += approxOut;
        onUsage({
          inputTokens: approxIn,
          outputTokens: cumulativeOut,
          contextUsedTokens: approxIn + approxOut,
          contextWindowSize
        });
      }
    }
    if (!res.toolCalls || res.toolCalls.length === 0) {
      return res.assistantContent;
    }

    const assistantMsg = {
      role: 'assistant',
      content: res.assistantContent || null,
      tool_calls: res.toolCalls
    };
    if (res.assistantReasoning) {
      assistantMsg.reasoning_content = res.assistantReasoning;
    }
    messages.push(assistantMsg);

    const results = await Promise.all(
      res.toolCalls.map(async (tc) => {
        const toolName = tc.function.name;
        let argsObj = {};
        try { argsObj = JSON.parse(tc.function.arguments || '{}'); } catch {}
        const kind =
          toolName === 'read_file' || toolName === 'list_dir'
            ? 'read'
            : toolName === 'web_search'
              ? 'search'
              : toolName === 'web_fetch'
                ? 'fetch'
                : 'other';
        if (onToolEvent) {
          onToolEvent('start', { toolCallId: tc.id, name: toolName, kind, args: argsObj });
        }
        let output = '';
        let hasError = false;
        try {
          if (toolName.startsWith('phasor_') && process.env.PHASOR_DAEMON_URL) {
            output = await callPhasorWorkbenchMcp(toolName, argsObj);
          } else if (toolName === 'web_search' && process.env.PHASOR_DAEMON_URL) {
            const daemonBase = String(process.env.PHASOR_DAEMON_URL).replace(/\\/+$/, '');
            const hdrs = { 'Content-Type': 'application/json' };
            if (process.env.PHASOR_ACCESS_TOKEN) hdrs.Authorization = 'Bearer ' + process.env.PHASOR_ACCESS_TOKEN;
            const wsRes = await fetch(daemonBase + '/api/web-search/query', {
              method: 'POST',
              headers: hdrs,
              body: JSON.stringify({ query: String(argsObj.query || ''), maxResults: Number(argsObj.maxResults) || 6 })
            });
            const wsJson = await wsRes.json();
            if (!wsRes.ok || !wsJson.ok) {
              throw new Error(wsJson.error || ('HTTP ' + wsRes.status));
            }
            const lines = (wsJson.results || []).map((r, i) => (i + 1) + '. [' + r.title + '](' + r.url + ')\\n' + (r.snippet || ''));
            output = (wsJson.answer ? ('Answer: ' + wsJson.answer + '\\n\\n') : '') + (lines.join('\\n\\n') || 'No results found.');
          } else if (toolName === 'web_fetch' && process.env.PHASOR_DAEMON_URL) {
            const daemonBase = String(process.env.PHASOR_DAEMON_URL).replace(/\\/+$/, '');
            const hdrs = { 'Content-Type': 'application/json' };
            if (process.env.PHASOR_ACCESS_TOKEN) hdrs.Authorization = 'Bearer ' + process.env.PHASOR_ACCESS_TOKEN;
            const wfRes = await fetch(daemonBase + '/api/web-search/fetch', {
              method: 'POST',
              headers: hdrs,
              body: JSON.stringify({ url: String(argsObj.url || '') })
            });
            const wfJson = await wfRes.json();
            if (!wfRes.ok || !wfJson.ok) {
              throw new Error(wfJson.error || ('HTTP ' + wfRes.status));
            }
            output = (wfJson.title ? ('# ' + wfJson.title + '\\n\\n') : '') + (wfJson.content || '');
          } else if (toolName === 'invoke_subagent') {
            const subRole = String(argsObj.role || 'Subagent').trim();
            const subPrompt = String(argsObj.prompt || '').trim();
            const subSystemPrompt = 'You are a focused subagent with role: ' + subRole + '.\\nComplete the task and return a concise structured report.\\n\\n' + subPrompt;
            let subReply = '';
            let subThoughtBuf = '';
            const childMeta = { parentToolUseId: tc.id, subagentRole: subRole, depth: depth + 1 };
            const flushSubThought = () => {
              const t = subThoughtBuf.trim();
              if (t && onToolEvent) {
                onToolEvent('child_thought', { text: t.slice(0, 1200), _meta: childMeta });
              }
              subThoughtBuf = '';
            };
            await streamDeepSeek(
              subSystemPrompt,
              model,
              (tChunk) => { subThoughtBuf += tChunk; },
              (chunk) => { subReply += chunk; },
              (subPhase, subInfo) => {
                flushSubThought();
                if (onToolEvent) {
                  onToolEvent(subPhase, { ...subInfo, _meta: subInfo && subInfo._meta ? subInfo._meta : childMeta });
                }
              },
              depth + 1
            );
            flushSubThought();
            output = subReply.trim() || ('Subagent [' + subRole + '] completed.');
            if (onToolEvent && subReply.trim()) {
              onToolEvent('child_message', { text: subReply.trim().slice(0, 1400), _meta: childMeta });
            }
          } else {
            output = runLocalWorkspaceTool(toolName, argsObj);
          }
        } catch (err) {
          hasError = true;
          output = 'Error: ' + (err && err.message ? err.message : String(err));
        }
        if (onToolEvent) {
          onToolEvent('end', { toolCallId: tc.id, name: toolName, kind, output, hasError });
        }
        return { role: 'tool', tool_call_id: tc.id, content: output };
      })
    );
    messages.push(...results);
  }
  // Force one final tool-free synthesis turn so DSH never silently ends with an empty reply.
  messages.push({
    role: 'user',
    content:
      'Tool-call limit reached. Stop calling tools and immediately output your complete final response now (including the full \`\`\`html-preview block directly if visual preview was requested).'
  });
  const finalRes = await streamOpenAiRound(endpoint, apiKey, resolvedModel, messages, [], onThought, onMessage);
  return finalRes.assistantContent || '';
}

if (args.includes('--acp') || args.includes('acp')) {
  let currentModel = 'deepseek-v4-pro';
  const send = (obj) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...obj }) + '\\n');
  const rl = readline.createInterface({ input: process.stdin });
  rl.on('line', async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let msg;
    try { msg = JSON.parse(trimmed); } catch { return; }
    const { id, method, params } = msg;
    if (method === 'initialize') {
      send({
        id,
        result: {
          protocolVersion: 1,
          agentInfo: { name: 'dsh', version: '${DSH_RUNNER_VERSION}' },
          agentCapabilities: { loadSession: false }
        }
      });
      return;
    }
    if (method === 'session/new') {
      send({ id, result: { sessionId: 'dsh-' + Date.now() } });
      return;
    }
    if (method === 'session/set_model' && params && params.modelId) {
      currentModel = String(params.modelId);
      send({ id, result: {} });
      return;
    }
    if (method === 'session/set_config_option') {
      if (params && params.configId === 'model' && params.value) {
        currentModel = String(params.value);
      }
      send({ id, result: {} });
      return;
    }
    if (method === 'session/set_mode') {
      send({ id, result: {} });
      return;
    }
    if (method === 'session/cancel') {
      rl.close();
      process.exitCode = 0;
      return;
    }
    if (method === 'session/prompt') {
      const blocks = Array.isArray(params && params.prompt) ? params.prompt : [];
      const text = blocks.map((b) => (b && typeof b.text === 'string' ? b.text : '')).join('\\n').trim();
      const sessionId = (params && params.sessionId) || 'dsh-session';
      let lastUsage = null;
      try {
        await streamDeepSeek(
          text,
          currentModel,
          (chunk) => send({
            method: 'session/update',
            params: { sessionId, update: { sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: chunk } } }
          }),
          (chunk) => send({
            method: 'session/update',
            params: { sessionId, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: chunk } } }
          }),
          (phase, info) => {
            const extraMeta = info && info._meta ? { _meta: info._meta } : {};
            if (phase === 'child_thought') {
              send({
                method: 'session/update',
                params: {
                  sessionId,
                  update: {
                    sessionUpdate: 'agent_thought_chunk',
                    content: { type: 'text', text: String(info.text || '') },
                    ...extraMeta
                  }
                }
              });
            } else if (phase === 'child_message') {
              send({
                method: 'session/update',
                params: {
                  sessionId,
                  update: {
                    sessionUpdate: 'agent_message_chunk',
                    content: { type: 'text', text: String(info.text || '') },
                    ...extraMeta
                  }
                }
              });
            } else if (phase === 'start') {
              send({
                method: 'session/update',
                params: {
                  sessionId,
                  update: {
                    sessionUpdate: 'tool_call',
                    toolCallId: info.toolCallId,
                    name: info.name,
                    title: info.name,
                    kind: info.kind,
                    rawInput: info.args,
                    ...extraMeta
                  }
                }
              });
            } else {
              send({
                method: 'session/update',
                params: {
                  sessionId,
                  update: {
                    sessionUpdate: 'tool_call_update',
                    toolCallId: info.toolCallId,
                    name: info.name,
                    kind: info.kind,
                    status: info.hasError ? 'failed' : 'completed',
                    content: [{ type: 'text', text: String(info.output || '').slice(0, 3000) }],
                    ...extraMeta
                  }
                }
              });
            }
          },
          0,
          (usage) => {
            lastUsage = usage;
            send({
              method: 'session/update',
              params: {
                sessionId,
                update: {
                  sessionUpdate: 'usage_update',
                  used: usage.contextUsedTokens,
                  size: usage.contextWindowSize
                }
              }
            });
          }
        );
        send({
          id,
          result: {
            stopReason: 'end_turn',
            ...(lastUsage
              ? {
                  usage: {
                    input_tokens: lastUsage.inputTokens,
                    output_tokens: lastUsage.outputTokens
                  }
                }
              : {})
          }
        });
      } catch (err) {
        send({ id, error: { code: -32000, message: err && err.message ? err.message : String(err) } });
      }
      return;
    }
    if (id !== undefined) {
      send({ id, error: { code: -32601, message: 'Method not found: ' + method } });
    }
  });
} else {
  let prompt = '';
  let model = 'deepseek-chat';
  for (let i = 0; i < args.length; i++) {
    if ((args[i] === '-p' || args[i] === '--prompt') && args[i + 1] !== undefined) {
      prompt = args[++i];
    } else if ((args[i] === '-m' || args[i] === '--model') && args[i + 1] !== undefined) {
      model = args[++i];
    }
  }
  let thoughtOut = '';
  let contentOut = '';
  streamDeepSeek(prompt, model, (t) => { thoughtOut += t; }, (c) => { contentOut += c; })
    .then(() => {
      if (thoughtOut.trim()) console.log(JSON.stringify({ type: 'thought', content: thoughtOut.trim() }));
      console.log(JSON.stringify({ type: 'result', result: contentOut.trim() }));
    })
    .catch((err) => {
      console.error(err && err.message ? err.message : String(err));
      process.exitCode = 1;
    });
}
`;

  fs.writeFileSync(runnerPath, runnerSource, 'utf8');
  fs.writeFileSync(cmdPath, `@echo off\r\nnode "%~dp0dsh-runner.cjs" %*\r\n`, 'utf8');
  fs.writeFileSync(shPath, `#!/bin/sh\nexec node "$(dirname "$0")/dsh-runner.cjs" "$@"\n`, 'utf8');
  if (process.platform !== 'win32') {
    fs.chmodSync(shPath, 0o755);
  }
  onLog(`[dsh] Provisioned managed runner at ${runnerPath}`);
  onLog(`[dsh] Created CLI launcher at ${process.platform === 'win32' ? cmdPath : shPath}`);
  return process.platform === 'win32' ? cmdPath : shPath;
}

function runStreamingShellCommand(params: {
  command: string;
  args: string[];
  shell: boolean;
  envOverrides?: Record<string, string>;
  signal: AbortSignal;
  onLog: (line: string) => void;
}): Promise<number> {
  return new Promise((resolve, reject) => {
    if (params.signal.aborted) {
      reject(new Error('Cancelled by user'));
      return;
    }

    const safe = normalizeWindowsShellSpawn(params.command, params.args, params.shell);
    const child = spawn(safe.command, safe.args, {
      env: buildSubprocessEnv(params.envOverrides),
      shell: safe.shell,
      ...(safe.windowsVerbatimArguments ? { windowsVerbatimArguments: true } : {}),
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    });

    const handleChunk = (chunk: Buffer) => {
      const clean = stripAnsi(chunk.toString('utf8'));
      for (const line of clean.split(/\r?\n/)) {
        const trimmed = line.trimEnd();
        if (trimmed) {
          params.onLog(trimmed);
        }
      }
    };

    child.stdout.on('data', handleChunk);
    child.stderr.on('data', handleChunk);

    let settled = false;
    const onAbort = () => {
      killChildProcessTree(child);
    };
    params.signal.addEventListener('abort', onAbort, { once: true });

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      params.signal.removeEventListener('abort', onAbort);
      reject(err);
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      params.signal.removeEventListener('abort', onAbort);
      resolve(code ?? 0);
    });
  });
}

export interface NpmInstallConfig {
  command: string;
  args: string[];
  envOverrides: Record<string, string>;
}

const NPM_MIRROR_NO_PROXY_HOSTS =
  'registry.npmmirror.com,cdn.npmmirror.com,npmmirror.com,.npmmirror.com';

export function buildNpmInstallConfig(
  npmPackage: string,
  useMirror: boolean,
  supportsMirrorInstall: boolean,
  platform: NodeJS.Platform = process.platform
): NpmInstallConfig {
  const command = platform === 'win32' ? 'npm.cmd' : 'npm';
  const args = [
    'install',
    '-g',
    `${npmPackage}@latest`,
    '--no-audit',
    '--no-fund',
    '--prefer-offline',
    '--fetch-retries=2',
    '--fetch-retry-mintimeout=1000',
    '--fetch-retry-maxtimeout=5000'
  ];
  const envOverrides: Record<string, string> = {
    npm_config_audit: 'false',
    npm_config_fund: 'false',
    npm_config_update_notifier: 'false',
    npm_config_progress: 'false'
  };
  if (useMirror && supportsMirrorInstall) {
    args.push(`--registry=${NPM_MIRROR_REGISTRY}`);
    envOverrides.NO_PROXY = NPM_MIRROR_NO_PROXY_HOSTS;
  }
  return { command, args, envOverrides };
}

export async function runAgentInstall(params: {
  agentId: AgentId;
  useMirror: boolean;
  signal: AbortSignal;
  onLog: (line: string) => void;
}): Promise<{ commandPath: string | null }> {
  const { agentId, useMirror, signal, onLog } = params;
  const meta = getAgentLifecycleMeta(agentId);
  if (!meta.canInstall) {
    throw new Error(`Agent "${agentId}" does not support installation.`);
  }

  if (agentId === 'dsh') {
    const installedPath = provisionDshHarness(onLog);
    clearResolvedBinaryCache();
    return { commandPath: resolveCommand('dsh') ?? installedPath };
  }

  if (agentId === 'antigravity') {
    if (process.platform === 'win32') {
      const existingAgy = process.env.LOCALAPPDATA
        ? path.join(process.env.LOCALAPPDATA, 'agy', 'bin', 'agy.exe')
        : '';
      if (existingAgy && fs.existsSync(existingAgy)) {
        onLog(
          `[antigravity] Found existing agy.exe at ${existingAgy}; refreshing latest release...`
        );
        try {
          fs.unlinkSync(existingAgy);
        } catch {
          // Ignore if binary is busy; installer will report
        }
      }
      const psCmd =
        "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; $OutputEncoding = [System.Text.Encoding]::UTF8; [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; irm 'https://antigravity.google/cli/install.ps1' | iex";
      onLog('Downloading and installing Antigravity CLI...');
      const code = await runStreamingShellCommand({
        command: 'powershell.exe',
        args: ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psCmd],
        shell: false,
        signal,
        onLog
      });
      if (code !== 0) {
        throw new Error(`Antigravity installer exited with code ${code}`);
      }
    } else {
      const bashCmd = 'curl -fsSL https://antigravity.google/cli/install.sh | bash';
      onLog(`> bash -c "${bashCmd}"`);
      const code = await runStreamingShellCommand({
        command: 'bash',
        args: ['-c', bashCmd],
        shell: false,
        signal,
        onLog
      });
      if (code !== 0) {
        throw new Error(`Antigravity installer exited with code ${code}`);
      }
    }

    clearResolvedBinaryCache();
    const resolved = resolveCommand('agy');
    if (!resolved) {
      throw new Error('Antigravity installer completed, but agy binary was not detected on disk.');
    }
    onLog(`[antigravity] Verified CLI binary at ${resolved}`);
    return { commandPath: resolved };
  }

  if (agentId === 'grok') {
    const existingGrok = resolveCommand('grok');
    if (existingGrok) {
      onLog('> grok update');
      const grokTarget = resolveSpawnTarget('grok', ['update']);
      const code = await runStreamingShellCommand({
        command: grokTarget.command,
        args: grokTarget.args,
        shell: grokTarget.shell,
        signal,
        onLog
      });
      if (code !== 0) {
        throw new Error(`grok update exited with code ${code}`);
      }
    } else if (process.platform === 'win32') {
      const cmd = 'irm https://x.ai/cli/install.ps1 | iex';
      onLog(`> powershell -NoProfile -ExecutionPolicy Bypass -Command "${cmd}"`);
      const code = await runStreamingShellCommand({
        command: 'powershell.exe',
        args: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', cmd],
        shell: false,
        signal,
        onLog
      });
      if (code !== 0) {
        throw new Error(`Grok installer exited with code ${code}`);
      }
    } else {
      const cmd = 'curl -fsSL https://x.ai/cli/install.sh | bash';
      onLog(`> ${cmd}`);
      const code = await runStreamingShellCommand({
        command: 'bash',
        args: ['-lc', cmd],
        shell: false,
        signal,
        onLog
      });
      if (code !== 0) {
        throw new Error(`Grok installer exited with code ${code}`);
      }
    }

    clearResolvedBinaryCache();
    const resolved = resolveCommand('grok');
    if (!resolved) {
      throw new Error('Grok installer completed, but grok binary was not detected on disk.');
    }
    onLog(`[grok] Verified CLI binary at ${resolved}`);
    return { commandPath: resolved };
  }

  if (!meta.npmPackage) {
    throw new Error(`No installer configured for ${agentId}`);
  }

  const npmConfig = buildNpmInstallConfig(meta.npmPackage, useMirror, meta.supportsMirrorInstall);
  onLog(`> ${npmConfig.command} ${npmConfig.args.join(' ')}`);
  const npmTarget = resolveSpawnTarget(npmConfig.command, npmConfig.args);

  const code = await runStreamingShellCommand({
    command: npmTarget.command,
    args: npmTarget.args,
    shell: npmTarget.shell,
    envOverrides: npmConfig.envOverrides,
    signal,
    onLog
  });

  if (code !== 0) {
    throw new Error(`npm install exited with code ${code}`);
  }

  clearResolvedBinaryCache();
  const cmdName =
    agentId === 'claude'
      ? 'claude'
      : agentId === 'codex'
        ? 'codex'
        : agentId === 'gemini'
          ? 'gemini'
          : agentId === 'opencode'
            ? 'opencode'
            : agentId === 'codebuddy'
              ? 'codebuddy'
              : agentId === 'omp'
                ? 'omp'
                : agentId === 'qwen'
                  ? 'qwen'
                  : agentId === 'augment'
                    ? 'auggie'
                    : agentId === 'cline'
                      ? 'cline'
                      : 'pi';
  const resolved = resolveCommand(cmdName);
  if (resolved) {
    onLog(`[${agentId}] Verified CLI binary at ${resolved}`);
  }
  return { commandPath: resolved };
}

function getSlotDirFromEnv(envOverrides: Record<string, string>): string | null {
  return (
    envOverrides.CODEX_HOME ||
    envOverrides.CLAUDE_CONFIG_DIR ||
    envOverrides.GEMINI_CLI_HOME ||
    envOverrides.PI_CODING_AGENT_DIR ||
    envOverrides.CODEBUDDY_CONFIG_DIR ||
    envOverrides.PHASOR_WORKBUDDY_AUTH_DIR ||
    envOverrides.GROK_HOME ||
    envOverrides.PHASOR_AGY_SLOT_DIR ||
    (envOverrides.XDG_DATA_HOME ? path.dirname(envOverrides.XDG_DATA_HOME) : null) ||
    null
  );
}

export function getIsolatedSlotDirIfOwned(
  dataDir: string,
  envOverrides: Record<string, string>
): string | null {
  const accountsRoot = path.resolve(dataDir, 'accounts');
  const candidate = getSlotDirFromEnv(envOverrides);
  if (!candidate) return null;
  const resolved = path.resolve(candidate);
  if (resolved.startsWith(accountsRoot + path.sep)) {
    return resolved;
  }
  return null;
}

export function provisionIsolatedAccountSlot(
  dataDir: string,
  agentId: AgentId,
  profileId: string
): Record<string, string> {
  const safeId = profileId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const slotDir = path.join(dataDir, 'accounts', agentId, safeId);
  fs.mkdirSync(slotDir, { recursive: true });

  switch (agentId) {
    case 'codex': {
      const baseCfg = path.join(os.homedir(), '.codex', 'config.toml');
      const slotCfg = path.join(slotDir, 'config.toml');
      if (fs.existsSync(baseCfg) && !fs.existsSync(slotCfg)) {
        try {
          fs.copyFileSync(baseCfg, slotCfg);
        } catch {
          // Ignore non-critical config copy
        }
      }
      return { CODEX_HOME: slotDir };
    }
    case 'claude':
      return { CLAUDE_CONFIG_DIR: slotDir };
    case 'gemini': {
      const gemDir = path.join(slotDir, '.gemini');
      fs.mkdirSync(gemDir, { recursive: true });
      const settingsFile = path.join(gemDir, 'settings.json');
      if (!fs.existsSync(settingsFile)) {
        fs.writeFileSync(
          settingsFile,
          JSON.stringify({ security: { auth: { selectedType: 'oauth-personal' } } }, null, 2),
          'utf8'
        );
      }
      return { GEMINI_CLI_HOME: slotDir };
    }
    case 'pi':
      return { PI_CODING_AGENT_DIR: slotDir };
    case 'omp':
      return { PI_CODING_AGENT_DIR: slotDir };
    case 'grok': {
      const baseCfg = path.join(os.homedir(), '.grok', 'config.toml');
      const slotCfg = path.join(slotDir, 'config.toml');
      if (fs.existsSync(baseCfg) && !fs.existsSync(slotCfg)) {
        try {
          fs.copyFileSync(baseCfg, slotCfg);
        } catch {
          // Ignore non-critical config copy
        }
      }
      return { GROK_HOME: slotDir };
    }
    case 'opencode': {
      const dataHome = path.join(slotDir, 'data');
      const configHome = path.join(slotDir, 'config');
      fs.mkdirSync(dataHome, { recursive: true });
      fs.mkdirSync(configHome, { recursive: true });
      return { XDG_DATA_HOME: dataHome, XDG_CONFIG_HOME: configHome };
    }
    case 'codebuddy':
      return { CODEBUDDY_CONFIG_DIR: slotDir };
    case 'workbuddy':
      return { PHASOR_WORKBUDDY_AUTH_DIR: slotDir };
    case 'antigravity':
      return { PHASOR_AGY_SLOT_DIR: slotDir };
    default:
      return {};
  }
}

const AGY_CRED_FILES = ['antigravity-oauth-token', 'antigravity-acp-meta.json'];

export function captureAntigravityCredentialsToSlot(slotDir: string): void {
  const gemDir = path.join(os.homedir(), '.gemini');
  fs.mkdirSync(slotDir, { recursive: true });
  for (const name of AGY_CRED_FILES) {
    const src = path.join(gemDir, name);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(slotDir, name));
    }
  }
}

export function activateAntigravityCredentialsFromSlot(
  dataDir: string,
  slotDir?: string | null
): void {
  const gemDir = path.join(os.homedir(), '.gemini');
  fs.mkdirSync(gemDir, { recursive: true });
  const defaultBackupDir = path.join(dataDir, 'accounts', 'antigravity', '_default_local');
  const markerFile = path.join(gemDir, '.phasor-active-agy-slot');
  const currentActive = fs.existsSync(markerFile) ? fs.readFileSync(markerFile, 'utf8').trim() : '';

  if (!currentActive) {
    captureAntigravityCredentialsToSlot(defaultBackupDir);
  } else if (fs.existsSync(currentActive)) {
    captureAntigravityCredentialsToSlot(currentActive);
  }

  const targetDir = slotDir?.trim() ? slotDir : defaultBackupDir;
  if (fs.existsSync(targetDir)) {
    for (const name of AGY_CRED_FILES) {
      const src = path.join(targetDir, name);
      const dst = path.join(gemDir, name);
      if (fs.existsSync(src)) {
        fs.copyFileSync(src, dst);
      } else if (slotDir && fs.existsSync(dst)) {
        fs.unlinkSync(dst);
      }
    }
  }
  fs.writeFileSync(markerFile, slotDir ? targetDir : '', 'utf8');
}

export interface InspectedProfileAuth {
  authKind: 'local_default' | 'oauth_isolated' | 'api_key' | 'provider';
  authenticated: boolean;
  hasEnvSecret: boolean;
  isolatedSlot: boolean;
  accountEmail: string | null;
  planLabel: string | null;
}

const SECRET_ENV_KEYS = new Set([
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_AUTH_TOKEN',
  'OPENAI_API_KEY',
  'GEMINI_API_KEY',
  'DEEPSEEK_API_KEY',
  'CODEBUDDY_API_KEY',
  'CODEBUDDY_AUTH_TOKEN',
  'OPENROUTER_API_KEY',
  'API_KEY'
]);

export function hasSecretEnvKey(key: string): boolean {
  return SECRET_ENV_KEYS.has(key) || /key|token|secret|password/i.test(key);
}

export function inspectQuotaProfileAuth(
  profile: QuotaProfile,
  detected?: AgentDetection
): InspectedProfileAuth {
  const env = profile.envOverrides ?? {};
  const hasSecret = Object.entries(env).some(([k, v]) => hasSecretEnvKey(k) && Boolean(v?.trim()));
  const slotDir = getSlotDirFromEnv(env);
  const isolatedSlot = Boolean(slotDir);

  if (hasSecret) {
    return {
      authKind: 'api_key',
      authenticated: true,
      hasEnvSecret: true,
      isolatedSlot,
      accountEmail: profile.accountEmail ?? null,
      planLabel: profile.planLabel ?? 'API Key'
    };
  }

  if (isolatedSlot && slotDir) {
    switch (profile.agentId) {
      case 'codex': {
        const auth = readJsonSafe<{ tokens?: { id_token?: string } }>(
          path.join(slotDir, 'auth.json')
        );
        const jwt = decodeJwtPayload(auth?.tokens?.id_token);
        const email = typeof jwt?.email === 'string' ? jwt.email : (profile.accountEmail ?? null);
        const planRaw = (
          jwt?.['https://api.openai.com/auth'] as { chatgpt_plan_type?: string } | undefined
        )?.chatgpt_plan_type;
        const plan = planRaw
          ? planRaw.charAt(0).toUpperCase() + planRaw.slice(1)
          : (profile.planLabel ?? null);
        return {
          authKind: 'oauth_isolated',
          authenticated: Boolean(auth?.tokens?.id_token || email),
          hasEnvSecret: false,
          isolatedSlot: true,
          accountEmail: email,
          planLabel: plan
        };
      }
      case 'claude': {
        const creds = readJsonSafe<Record<string, unknown>>(
          path.join(slotDir, '.credentials.json')
        );
        const claudeJson = readJsonSafe<{
          oauthAccount?: { emailAddress?: string; billingType?: string };
        }>(path.join(slotDir, '.claude.json'));
        const email = claudeJson?.oauthAccount?.emailAddress ?? profile.accountEmail ?? null;
        const hasCreds = Boolean(creds && Object.keys(creds).length > 0) || Boolean(email);
        return {
          authKind: 'oauth_isolated',
          authenticated: hasCreds,
          hasEnvSecret: false,
          isolatedSlot: true,
          accountEmail: email,
          planLabel: claudeJson?.oauthAccount?.billingType ?? profile.planLabel ?? 'OAuth'
        };
      }
      case 'gemini': {
        const gemDir = path.join(slotDir, '.gemini');
        const oauthCreds = readJsonSafe<Record<string, unknown>>(
          path.join(gemDir, 'oauth_creds.json')
        );
        const googleAccts = readJsonSafe<{ active?: string }>(
          path.join(gemDir, 'google_accounts.json')
        );
        const email = googleAccts?.active ?? profile.accountEmail ?? null;
        return {
          authKind: 'oauth_isolated',
          authenticated: Boolean((oauthCreds && Object.keys(oauthCreds).length > 0) || email),
          hasEnvSecret: false,
          isolatedSlot: true,
          accountEmail: email,
          planLabel: profile.planLabel ?? 'Google Account'
        };
      }
      case 'pi': {
        const auth = readJsonSafe<Record<string, unknown>>(path.join(slotDir, 'auth.json'));
        const authenticated = Boolean(auth && Object.keys(auth).length > 0);
        return {
          authKind: 'oauth_isolated',
          authenticated,
          hasEnvSecret: false,
          isolatedSlot: true,
          accountEmail: profile.accountEmail ?? null,
          planLabel: profile.planLabel ?? 'Pi Auth'
        };
      }
      case 'omp': {
        const dbPath = path.join(slotDir, 'agent.db');
        let hasDb = false;
        try {
          hasDb = fs.existsSync(dbPath) && fs.statSync(dbPath).size > 0;
        } catch {
          hasDb = false;
        }
        return {
          authKind: 'oauth_isolated',
          authenticated: hasDb || Boolean(profile.accountEmail),
          hasEnvSecret: false,
          isolatedSlot: true,
          accountEmail: profile.accountEmail ?? null,
          planLabel: profile.planLabel ?? 'OMP Auth'
        };
      }
      case 'grok': {
        const auth = readJsonSafe<Record<string, unknown>>(path.join(slotDir, 'auth.json'));
        const authenticated = Boolean(auth && Object.keys(auth).length > 0);
        return {
          authKind: 'oauth_isolated',
          authenticated: authenticated || Boolean(profile.accountEmail),
          hasEnvSecret: false,
          isolatedSlot: true,
          accountEmail: profile.accountEmail ?? null,
          planLabel: profile.planLabel ?? 'Grok Account'
        };
      }
      case 'opencode': {
        const dataHome = env.XDG_DATA_HOME ?? path.join(slotDir, 'data');
        const auth = readJsonSafe<Record<string, unknown>>(
          path.join(dataHome, 'opencode', 'auth.json')
        );
        const authenticated = Boolean(auth && Object.keys(auth).length > 0);
        return {
          authKind: 'oauth_isolated',
          authenticated,
          hasEnvSecret: false,
          isolatedSlot: true,
          accountEmail: profile.accountEmail ?? null,
          planLabel: profile.planLabel ?? 'OpenCode'
        };
      }
      case 'codebuddy': {
        const cbAuth = readCodeBuddySlotAuth(slotDir);
        const cbAuthFileExists = fs.existsSync(path.join(slotDir, 'codebuddy-auth.json'));
        const localStorageDir = path.join(slotDir, 'local_storage');
        let hasLocalState = false;
        try {
          if (fs.existsSync(localStorageDir)) {
            hasLocalState = fs.readdirSync(localStorageDir).some((f) => f.endsWith('.info'));
          }
        } catch {
          hasLocalState = false;
        }
        const shortUid = cbAuth?.uid ? cbAuth.uid.replace(/-/g, '').slice(0, 8) : null;
        const identity =
          cbAuth?.nickname || cbAuth?.email || (shortUid ? `账号 ${shortUid}` : null);
        return {
          authKind: 'oauth_isolated',
          authenticated: cbAuthFileExists
            ? Boolean(cbAuth?.accessToken) || hasLocalState
            : Boolean(cbAuth?.accessToken) || hasLocalState || Boolean(profile.accountEmail),
          hasEnvSecret: false,
          isolatedSlot: true,
          accountEmail: identity || profile.accountEmail || null,
          planLabel: profile.planLabel ?? 'CodeBuddy'
        };
      }
      case 'workbuddy': {
        const auth = readWorkBuddySlotAuth(slotDir);
        const shortUid = auth?.uid ? auth.uid.replace(/-/g, '').slice(0, 8) : null;
        const identity = auth?.nickname || auth?.email || (shortUid ? `账号 ${shortUid}` : null);
        return {
          authKind: 'oauth_isolated',
          authenticated: Boolean(auth?.accessToken),
          hasEnvSecret: false,
          isolatedSlot: true,
          accountEmail: identity || profile.accountEmail || null,
          planLabel: profile.planLabel ?? 'WorkBuddy'
        };
      }
      case 'antigravity': {
        const tokenExists = fs.existsSync(path.join(slotDir, 'antigravity-oauth-token'));
        const meta = readJsonSafe<{ verified?: { email?: string }; emailHint?: string }>(
          path.join(slotDir, 'antigravity-acp-meta.json')
        );
        const email = meta?.verified?.email || meta?.emailHint || profile.accountEmail || null;
        return {
          authKind: 'oauth_isolated',
          authenticated: tokenExists || Boolean(email),
          hasEnvSecret: false,
          isolatedSlot: true,
          accountEmail: email,
          planLabel: profile.planLabel ?? 'Google Account'
        };
      }
      default:
        break;
    }
  }

  // Local default / non-isolated profiles
  if (profile.agentId === 'dsh') {
    const hasCustomBase = Boolean(
      env.DEEPSEEK_BASE_URL?.trim() ||
        env.OPENAI_BASE_URL?.trim() ||
        process.env.DEEPSEEK_BASE_URL?.trim() ||
        process.env.OPENAI_BASE_URL?.trim()
    );
    const envHasKey = Boolean(
      process.env.DEEPSEEK_API_KEY?.trim() || (hasCustomBase && process.env.OPENAI_API_KEY?.trim())
    );
    return {
      authKind: 'local_default',
      authenticated: envHasKey,
      hasEnvSecret: envHasKey,
      isolatedSlot: false,
      accountEmail: profile.accountEmail ?? null,
      planLabel: profile.planLabel ?? null
    };
  }

  if (profile.agentId === 'pi' && env.PHASOR_PI_PROVIDER) {
    return {
      authKind: 'local_default',
      authenticated: detected?.available ? detected.authStatus === 'ready' : false,
      hasEnvSecret: false,
      isolatedSlot: false,
      accountEmail: profile.accountEmail ?? null,
      planLabel: profile.planLabel ?? 'Pi Provider'
    };
  }

  if (profile.agentId === 'omp' && env.PHASOR_OMP_PROVIDER) {
    return {
      authKind: 'local_default',
      authenticated: detected?.available ? detected.authStatus === 'ready' : false,
      hasEnvSecret: false,
      isolatedSlot: false,
      accountEmail: profile.accountEmail ?? null,
      planLabel: profile.planLabel ?? 'OMP Provider'
    };
  }

  const ready = Boolean(detected?.available && detected.authStatus === 'ready');
  return {
    authKind: 'local_default',
    authenticated: ready,
    hasEnvSecret: false,
    isolatedSlot: false,
    accountEmail:
      profile.accountEmail ?? (profile.isDefault ? (detected?.accounts[0]?.email ?? null) : null),
    planLabel:
      profile.planLabel ?? (profile.isDefault ? (detected?.accounts[0]?.plan ?? null) : null)
  };
}

function ensureBrowserCaptureShim(dataDir: string): string {
  const binDir = path.join(dataDir, 'bin');
  fs.mkdirSync(binDir, { recursive: true });
  if (process.platform === 'win32') {
    const cmdPath = path.join(binDir, 'capture-browser.cmd');
    // Use quoted set + EnableDelayedExpansion so OAuth URLs containing '&' are never split or executed by cmd.exe
    fs.writeFileSync(
      cmdPath,
      '@echo off\r\nsetlocal EnableDelayedExpansion\r\nset "PHASOR_URL=%~1"\r\nif not "!PHASOR_URL!"=="" echo [PHASOR_AUTH_URL] !PHASOR_URL! 1>&2\r\n',
      'utf8'
    );
    return cmdPath;
  }
  const shPath = path.join(binDir, 'capture-browser.sh');
  fs.writeFileSync(shPath, '#!/bin/sh\nprintf "[PHASOR_AUTH_URL] %s\\n" "$1" >&2\n', 'utf8');
  fs.chmodSync(shPath, 0o755);
  return shPath;
}

function extractUrls(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s"'<>]+/g) ?? [];
  return matches.map((u) => u.replace(/[),.;\]}]+$/, ''));
}

function extractDeviceCode(text: string): string | null {
  const match = text.match(/\b([A-Z0-9]{4,5}-[A-Z0-9]{4,5})\b/);
  return match?.[1] ?? null;
}

let cachedOpenCodeUsesV2AuthCli: boolean | null = null;

function detectOpenCodeUsesV2AuthCli(subEnv: NodeJS.ProcessEnv): boolean {
  if (cachedOpenCodeUsesV2AuthCli !== null) return cachedOpenCodeUsesV2AuthCli;
  try {
    const rawTarget = resolveSpawnTarget('opencode', ['auth', 'login', '--help']);
    const target = normalizeWindowsShellSpawn(rawTarget.command, rawTarget.args, rawTarget.shell);
    const helpOut = execFileSync(target.command, target.args, {
      encoding: 'utf8',
      timeout: 3500,
      windowsHide: true,
      shell: target.shell,
      ...(target.windowsVerbatimArguments ? { windowsVerbatimArguments: true } : {}),
      env: subEnv
    });
    // OpenCode v2.x uses positional `<target>` + `--method <id>`, whereas v1.x used `-p`/`-m`.
    cachedOpenCodeUsesV2AuthCli = /--method\b/.test(helpOut) && !/\B-p\b.*provider/i.test(helpOut);
  } catch {
    cachedOpenCodeUsesV2AuthCli = true;
  }
  return cachedOpenCodeUsesV2AuthCli;
}

export function buildOpenCodeLoginArgs(params: {
  oauthProvider?: string | null;
  oauthMethod?: string | null;
  loginMode?: AgentLoginMode;
  useV2Cli: boolean;
}): string[] {
  const rawProv = params.oauthProvider?.trim() || 'openai';
  const normalizedProv =
    rawProv.toLowerCase() === 'google-ai-ultra' || rawProv.toLowerCase() === 'google-ai-ultra-plan'
      ? 'Google AI Ultra plan'
      : rawProv;
  const defaultMethod = OPENCODE_OAUTH_PROVIDERS.find(
    (p) => p.id.toLowerCase() === normalizedProv.toLowerCase()
  )?.method;
  let method = params.oauthMethod?.trim() || defaultMethod;

  if (params.useV2Cli) {
    if (normalizedProv.toLowerCase() === 'openai') {
      if (params.loginMode === 'device_auth') {
        method = 'chatgpt-headless';
      } else if (!method || /chatgpt pro\/plus/i.test(method)) {
        method = 'chatgpt-browser';
      }
    }
    const res = ['auth', 'login', normalizedProv];
    if (method) {
      res.push('--method', method);
    }
    return res;
  }

  // Legacy OpenCode v1 fallback (`-p <provider> -m <method>`)
  const legacyMethod =
    normalizedProv.toLowerCase() === 'openai' && method === 'chatgpt-browser'
      ? 'ChatGPT Pro/Plus (browser)'
      : method;
  const res = ['auth', 'login', '-p', normalizedProv];
  if (legacyMethod) {
    res.push('-m', legacyMethod);
  }
  return res;
}

export function pickAuthLoginUrl(urls: string[]): string | null {
  for (const raw of urls) {
    if (/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(raw)) continue;
    try {
      const parsed = new URL(raw);
      const hostPath = `${parsed.hostname}${parsed.pathname}${parsed.hash}`.toLowerCase();
      const looksInformational =
        /\/terms\b|\/privacy\b|\/legal\b|#unpaid-services|^docs\.|^support\.|^help\./i.test(
          hostPath
        ) && !/oauth|authorize|signin|login|device/i.test(hostPath);
      if (looksInformational) continue;
    } catch {
      // Keep raw URL if URL parser rejects uncommon format
    }
    return raw;
  }
  return null;
}

const INTERACTIVE_TTY_SHIM_SOURCE = `'use strict';
// Marks piped stdio as interactive TTY so Node CLI OAuth login commands run headlessly under Phasor.
try {
  Object.defineProperty(process.stdin, 'isTTY', { value: true, configurable: true });
  Object.defineProperty(process.stdout, 'isTTY', { value: true, configurable: true });
  if (typeof process.stdin.setRawMode !== 'function') {
    process.stdin.setRawMode = function setRawMode() { return process.stdin; };
  }
} catch {}
`;

export function ensureInteractiveTtyShim(dataDir: string): string {
  const binDir = path.join(dataDir, 'bin');
  fs.mkdirSync(binDir, { recursive: true });
  const shimPath = path.join(binDir, 'phasor-tty-shim.cjs');
  try {
    const existing = fs.existsSync(shimPath) ? fs.readFileSync(shimPath, 'utf8') : '';
    if (existing !== INTERACTIVE_TTY_SHIM_SOURCE) {
      fs.writeFileSync(shimPath, INTERACTIVE_TTY_SHIM_SOURCE, 'utf8');
    }
  } catch {
    fs.writeFileSync(shimPath, INTERACTIVE_TTY_SHIM_SOURCE, 'utf8');
  }
  return shimPath;
}

export function wrapNodeTargetWithTtyShim(
  target: { command: string; args: string[]; shell: boolean },
  shimPath: string,
  nodeExe?: string
): { command: string; args: string[]; shell: boolean } {
  const base = path.basename(target.command).toLowerCase();
  if (base === 'node' || base === 'node.exe') {
    return {
      command: target.command,
      args: ['-r', shimPath, ...target.args],
      shell: false
    };
  }
  try {
    if (!target.shell && fs.existsSync(target.command)) {
      const realCmd = fs.realpathSync(target.command);
      const fd = fs.openSync(realCmd, 'r');
      const buf = Buffer.alloc(160);
      const bytesRead = fs.readSync(fd, buf, 0, buf.length, 0);
      fs.closeSync(fd);
      const head = buf.subarray(0, bytesRead).toString('utf8');
      if (/^#![^\r\n]*\bnode\b/i.test(head)) {
        return {
          command: nodeExe || resolveNodeExecutable(),
          args: ['-r', shimPath, realCmd, ...target.args],
          shell: false
        };
      }
    }
  } catch {
    // Fall back to original spawn target
  }
  return target;
}

export interface AgentLoginController {
  submitCode: (code: string) => boolean;
  cancel: () => void;
}

/**
 * Returns true when the CLI binary launches the OS default browser directly
 * (ignoring the BROWSER environment variable) during interactive browser OAuth.
 * For these CLIs, Phasor still captures authUrl for manual "Reopen / Copy" UI
 * controls, while suppressing a duplicate automatic browser open.
 */
export function cliSelfOpensBrowser(
  agentId: AgentId,
  loginMode: AgentLoginMode,
  oauthMethod?: string | null
): boolean {
  if (loginMode === 'device_auth') return false;
  if (oauthMethod && /headless|device/i.test(oauthMethod)) return false;
  return (
    agentId === 'pi' ||
    agentId === 'omp' ||
    agentId === 'opencode' ||
    agentId === 'antigravity'
  );
}

export function startAgentLoginFlow(params: {
  agentId: AgentId;
  dataDir: string;
  envOverrides: Record<string, string>;
  loginMode: AgentLoginMode;
  oauthProvider?: string | null;
  oauthMethod?: string | null;
  forceReauth?: boolean;
  onUpdate: (patch: {
    status?: 'starting' | 'waiting_browser' | 'waiting_code' | 'completed' | 'failed' | 'cancelled';
    authUrl?: string | null;
    browserOpenedByCli?: boolean;
    deviceCode?: string | null;
    needsCodeInput?: boolean;
    logLine?: string;
    detectedEmail?: string | null;
    detectedPlan?: string | null;
    errorMessage?: string | null;
  }) => void;
}): AgentLoginController {
  const {
    agentId,
    dataDir,
    envOverrides,
    loginMode,
    oauthProvider,
    oauthMethod,
    forceReauth,
    onUpdate
  } = params;
  const shimPath = ensureBrowserCaptureShim(dataDir);
  const cbEnv: Record<string, string> =
    agentId === 'codebuddy'
      ? (() => {
          const prov = (oauthProvider?.trim() || 'internal').toLowerCase();
          const internetEnv =
            prov === 'ioa' ? 'ioa' : prov === 'external' ? 'external' : 'internal';
          const isIntl = internetEnv === 'external';
          return {
            CODEBUDDY_INTERNET_ENVIRONMENT: internetEnv,
            CODEBUDDY_BASE_URL: isIntl
              ? 'https://www.codebuddy.ai/v2'
              : 'https://www.codebuddy.cn/v2',
            ...(!isIntl
              ? {
                  NO_PROXY:
                    'localhost,127.0.0.1,::1,.codebuddy.cn,www.codebuddy.cn,.tencent.com,copilot.tencent.com,.workbuddy.cn',
                  no_proxy:
                    'localhost,127.0.0.1,::1,.codebuddy.cn,www.codebuddy.cn,.tencent.com,copilot.tencent.com,.workbuddy.cn',
                  PHASOR_DISABLE_SYSTEM_PROXY: '1'
                }
              : {})
          };
        })()
      : {};
  const baseSubEnv = buildSubprocessEnv({
    ...envOverrides,
    ...cbEnv,
    BROWSER: shimPath,
    NO_COLOR: '1'
  });
  const agyMetaPath = path.join(os.homedir(), '.gemini', 'antigravity-acp-meta.json');
  const agyMetaMtimeBefore =
    agentId === 'antigravity' && fs.existsSync(agyMetaPath) ? fs.statSync(agyMetaPath).mtimeMs : 0;

  if (agentId === 'antigravity') {
    if (envOverrides.PHASOR_AGY_SLOT_DIR) {
      const gemDir = path.join(os.homedir(), '.gemini');
      const markerFile = path.join(gemDir, '.phasor-active-agy-slot');
      const currentActive = fs.existsSync(markerFile)
        ? fs.readFileSync(markerFile, 'utf8').trim()
        : '';
      const backupDir =
        currentActive && fs.existsSync(currentActive)
          ? currentActive
          : path.join(dataDir, 'accounts', 'antigravity', '_default_local');
      captureAntigravityCredentialsToSlot(backupDir);
    } else {
      activateAntigravityCredentialsFromSlot(dataDir, null);
    }
  }

  let command = '';
  let args: string[] = [];
  let isAcpAuth = false;
  let isGeminiOAuthCode = false;
  let isAgyLogin = false;

  switch (agentId) {
    case 'codex':
      command = 'codex';
      args = loginMode === 'device_auth' ? ['login', '--device-auth'] : ['login'];
      break;
    case 'claude':
      command = 'claude';
      args = ['auth', 'login'];
      break;
    case 'gemini':
      command = 'gemini';
      args = ['--acp'];
      isAcpAuth = true;
      isGeminiOAuthCode = true;
      break;
    case 'opencode': {
      command = 'opencode';
      const useV2Cli = detectOpenCodeUsesV2AuthCli(baseSubEnv);
      args = buildOpenCodeLoginArgs({
        oauthProvider,
        oauthMethod,
        loginMode,
        useV2Cli
      });
      break;
    }
    case 'pi': {
      command = 'pi';
      const prov = oauthProvider?.trim() || 'openai-codex';
      args =
        loginMode === 'device_auth'
          ? ['auth', 'login', prov, '--no-browser']
          : ['auth', 'login', prov];
      break;
    }
    case 'omp': {
      command = 'omp';
      const prov = oauthProvider?.trim() || 'openai-codex';
      args = ['login', prov];
      break;
    }
    case 'grok':
      command = 'grok';
      args = loginMode === 'device_auth' ? ['login', '--device-auth'] : ['login', '--oauth'];
      break;
    case 'codebuddy': {
      const prov = (oauthProvider?.trim() || 'internal').toLowerCase();
      if (prov === 'ioa' || prov === 'selfhosted') {
        command = 'codebuddy';
        args = ['--acp'];
        isAcpAuth = true;
        break;
      }
      // Native CodeBuddy web OAuth flow (codebuddy.cn / codebuddy.ai) capturing bearer token for live credit balance
      const slotDir =
        envOverrides.CODEBUDDY_CONFIG_DIR || path.join(dataDir, 'accounts', 'codebuddy', 'default');
      fs.mkdirSync(slotDir, { recursive: true });
      const baseDomain =
        prov === 'external' ? 'https://www.codebuddy.ai' : 'https://www.codebuddy.cn';
      const abortCtrl = new AbortController();
      let cancelled = false;

      onUpdate({
        status: 'starting',
        logLine: `正在向 ${baseDomain} 请求 CodeBuddy 登录授权链接...`
      });
      void (async () => {
        try {
          const stateRes = await fetch(`${baseDomain}/v2/plugin/auth/state?platform=ide`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-No-Authorization': 'true',
              'X-No-User-Id': 'true',
              'X-No-Enterprise-Id': 'true',
              'X-No-Department-Info': 'true'
            },
            body: '{}',
            signal: abortCtrl.signal
          });
          if (!stateRes.ok) {
            throw new Error(`CodeBuddy OAuth state request failed (HTTP ${stateRes.status})`);
          }
          const stateJson = (await stateRes.json()) as {
            data?: { state?: string; authUrl?: string };
            msg?: string;
          };
          const stateToken = stateJson?.data?.state?.trim();
          const authUrl = stateJson?.data?.authUrl?.trim();
          if (!stateToken || !authUrl) {
            throw new Error(stateJson?.msg || 'CodeBuddy did not return an OAuth login URL.');
          }
          onUpdate({
            status: 'waiting_browser',
            authUrl,
            browserOpenedByCli: false,
            logLine: '请在浏览器中完成 CodeBuddy 扫码或账号登录...'
          });

          const deadline = Date.now() + 5 * 60 * 1000;
          while (!cancelled && Date.now() < deadline) {
            await new Promise((r) => setTimeout(r, 2000));
            if (cancelled || abortCtrl.signal.aborted) return;
            try {
              const pollRes = await fetch(
                `${baseDomain}/v2/plugin/auth/token?state=${encodeURIComponent(stateToken)}`,
                {
                  headers: {
                    'X-No-Authorization': 'true',
                    'X-No-User-Id': 'true',
                    'X-No-Enterprise-Id': 'true',
                    'X-No-Department-Info': 'true'
                  },
                  signal: abortCtrl.signal
                }
              );
              if (!pollRes.ok) continue;
              const pollJson = (await pollRes.json()) as {
                data?: {
                  accessToken?: string;
                  token?: string;
                  refreshToken?: string;
                  uid?: string;
                  userId?: string;
                  nickname?: string;
                  userName?: string;
                  email?: string;
                  expiresIn?: number;
                  account?: { uid?: string; nickname?: string; email?: string };
                };
              };
              const d = pollJson?.data;
              const accessToken = (d?.accessToken || d?.token || '').trim();
              if (!accessToken) continue;

              const uid = (d?.uid || d?.userId || d?.account?.uid || '').trim() || undefined;
              const nickname =
                (d?.nickname || d?.userName || d?.account?.nickname || '').trim() || undefined;
              const email = (d?.email || d?.account?.email || '').trim() || undefined;
              const record = {
                accessToken,
                refreshToken: d?.refreshToken?.trim() || undefined,
                uid,
                nickname,
                email,
                domain: baseDomain,
                savedAt: Date.now(),
                expiresAt:
                  typeof d?.expiresIn === 'number' ? Date.now() + d.expiresIn * 1000 : undefined
              };
              fs.writeFileSync(
                path.join(slotDir, 'codebuddy-auth.json'),
                JSON.stringify(record, null, 2),
                'utf8'
              );

              const summary = await fetchWorkBuddyResourceSummary(record).catch(() => null);
              const shortUid = uid ? uid.replace(/-/g, '').slice(0, 8) : null;
              const displayIdentity =
                nickname || email || (shortUid ? `账号 ${shortUid}` : 'CodeBuddy');
              onUpdate({
                status: 'completed',
                detectedEmail: displayIdentity,
                detectedPlan:
                  summary?.tierLabel || (prov === 'external' ? 'CodeBuddy Global' : 'CodeBuddy CN'),
                logLine: summary
                  ? `CodeBuddy 登录成功（${summary.tierLabel} · ${summary.summaryText}）`
                  : `CodeBuddy 登录成功（${displayIdentity}）`
              });
              return;
            } catch {
              if (cancelled || abortCtrl.signal.aborted) return;
            }
          }
          if (!cancelled) {
            onUpdate({ status: 'failed', errorMessage: 'CodeBuddy 登录超时，请重试。' });
          }
        } catch (err) {
          if (cancelled || abortCtrl.signal.aborted) return;
          onUpdate({
            status: 'failed',
            errorMessage: err instanceof Error ? err.message : String(err)
          });
        }
      })();

      return {
        submitCode: () => false,
        cancel: () => {
          cancelled = true;
          abortCtrl.abort();
          onUpdate({ status: 'cancelled' });
        }
      };
    }
    case 'workbuddy': {
      // Native WorkBuddy web OAuth flow (POST /v2/plugin/auth/state -> poll /v2/plugin/auth/token)
      const slotDir =
        envOverrides.PHASOR_WORKBUDDY_AUTH_DIR ||
        path.join(dataDir, 'accounts', 'workbuddy', 'default');
      fs.mkdirSync(slotDir, { recursive: true });
      const baseDomain = 'https://www.workbuddy.cn';
      const abortCtrl = new AbortController();
      let cancelled = false;

      onUpdate({ status: 'starting', logLine: '正在向 workbuddy.cn 请求登录授权链接...' });
      void (async () => {
        try {
          const stateRes = await fetch(`${baseDomain}/v2/plugin/auth/state?platform=ide`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-No-Authorization': 'true',
              'X-No-User-Id': 'true',
              'X-No-Enterprise-Id': 'true',
              'X-No-Department-Info': 'true'
            },
            body: '{}',
            signal: abortCtrl.signal
          });
          if (!stateRes.ok) {
            throw new Error(`WorkBuddy OAuth state request failed (HTTP ${stateRes.status})`);
          }
          const stateJson = (await stateRes.json()) as {
            data?: { state?: string; authUrl?: string };
            msg?: string;
          };
          const stateToken = stateJson?.data?.state?.trim();
          const authUrl = stateJson?.data?.authUrl?.trim();
          if (!stateToken || !authUrl) {
            throw new Error(stateJson?.msg || 'WorkBuddy did not return an OAuth login URL.');
          }
          onUpdate({
            status: 'waiting_browser',
            authUrl,
            browserOpenedByCli: false,
            logLine: '请在浏览器中完成 WorkBuddy 扫码或账号登录...'
          });

          const deadline = Date.now() + 5 * 60 * 1000;
          while (!cancelled && Date.now() < deadline) {
            await new Promise((r) => setTimeout(r, 2000));
            if (cancelled || abortCtrl.signal.aborted) return;
            try {
              const pollRes = await fetch(
                `${baseDomain}/v2/plugin/auth/token?state=${encodeURIComponent(stateToken)}`,
                {
                  headers: {
                    'X-No-Authorization': 'true',
                    'X-No-User-Id': 'true',
                    'X-No-Enterprise-Id': 'true',
                    'X-No-Department-Info': 'true'
                  },
                  signal: abortCtrl.signal
                }
              );
              if (!pollRes.ok) continue;
              const pollJson = (await pollRes.json()) as {
                data?: {
                  accessToken?: string;
                  token?: string;
                  refreshToken?: string;
                  uid?: string;
                  userId?: string;
                  nickname?: string;
                  userName?: string;
                  email?: string;
                  expiresIn?: number;
                  account?: { uid?: string; nickname?: string; email?: string };
                };
              };
              const d = pollJson?.data;
              const accessToken = (d?.accessToken || d?.token || '').trim();
              if (!accessToken) continue;

              const uid = (d?.uid || d?.userId || d?.account?.uid || '').trim() || undefined;
              const nickname =
                (d?.nickname || d?.userName || d?.account?.nickname || '').trim() || undefined;
              const email = (d?.email || d?.account?.email || '').trim() || undefined;
              const record = {
                accessToken,
                refreshToken: d?.refreshToken?.trim() || undefined,
                uid,
                nickname,
                email,
                domain: baseDomain,
                savedAt: Date.now(),
                expiresAt:
                  typeof d?.expiresIn === 'number' ? Date.now() + d.expiresIn * 1000 : undefined
              };
              fs.writeFileSync(
                path.join(slotDir, 'workbuddy-auth.json'),
                JSON.stringify(record, null, 2),
                'utf8'
              );

              const summary = await fetchWorkBuddyResourceSummary(record).catch(() => null);
              const shortUid = uid ? uid.replace(/-/g, '').slice(0, 8) : null;
              const displayIdentity =
                nickname || email || (shortUid ? `账号 ${shortUid}` : 'WorkBuddy');
              onUpdate({
                status: 'completed',
                detectedEmail: displayIdentity,
                detectedPlan: summary?.tierLabel || 'WorkBuddy',
                logLine: summary
                  ? `WorkBuddy 登录成功（${summary.tierLabel} · ${summary.summaryText}）`
                  : `WorkBuddy 登录成功（${displayIdentity}）`
              });
              return;
            } catch {
              if (cancelled || abortCtrl.signal.aborted) return;
            }
          }
          if (!cancelled) {
            onUpdate({ status: 'failed', errorMessage: 'WorkBuddy 登录超时，请重试。' });
          }
        } catch (err) {
          if (cancelled || abortCtrl.signal.aborted) return;
          onUpdate({
            status: 'failed',
            errorMessage: err instanceof Error ? err.message : String(err)
          });
        }
      })();

      return {
        submitCode: () => false,
        cancel: () => {
          cancelled = true;
          abortCtrl.abort();
          onUpdate({ status: 'cancelled' });
        }
      };
    }
    case 'antigravity': {
      command = 'agy';
      isAgyLogin = true;
      let agyHelp = '';
      try {
        const helpTarget = resolveSpawnTarget('agy', ['--help']);
        agyHelp = execFileSync(helpTarget.command, helpTarget.args, {
          encoding: 'utf8',
          timeout: 2000,
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe']
        });
      } catch {
        agyHelp = '';
      }
      if (/\bauth\b/i.test(agyHelp)) {
        args = ['auth', 'login'];
      } else if (/\blogin\b/i.test(agyHelp)) {
        args = ['login'];
      } else {
        args = ['acp'];
        isAcpAuth = true;
      }
      break;
    }
    default:
      onUpdate({
        status: 'failed',
        errorMessage: `Agent "${agentId}" does not support browser OAuth login.`
      });
      return { submitCode: () => false, cancel: () => {} };
  }

  const subEnv =
    agentId === 'gemini' && isAcpAuth
      ? buildSubprocessEnv(
          {
            ...envOverrides,
            ...cbEnv,
            BROWSER: shimPath,
            NO_COLOR: '1'
          },
          ['NO_BROWSER']
        )
      : agentId === 'gemini'
        ? buildSubprocessEnv({
            ...envOverrides,
            ...cbEnv,
            BROWSER: shimPath,
            NO_COLOR: '1',
            NO_BROWSER: 'true'
          })
        : baseSubEnv;

  const rawTarget = resolveSpawnTarget(command, args);
  const unwrappedTarget =
    agentId === 'pi'
      ? wrapNodeTargetWithTtyShim(rawTarget, ensureInteractiveTtyShim(dataDir))
      : rawTarget;
  const target = normalizeWindowsShellSpawn(
    unwrappedTarget.command,
    unwrappedTarget.args,
    unwrappedTarget.shell
  );
  onUpdate({ status: 'starting', logLine: `> ${command} ${args.join(' ')}` });

  const child = spawn(target.command, target.args, {
    env: subEnv,
    shell: target.shell,
    ...(target.windowsVerbatimArguments ? { windowsVerbatimArguments: true } : {}),
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe']
  });
  child.stdin.on('error', () => {});

  let settled = false;
  let cancelled = false;
  let detectedUrl: string | null = null;
  let detectedCode: string | null = null;
  let sawCodePrompt = false;
  let autoConfirmedOpenCodeMethod = false;
  let lastErrorLine: string | null = null;
  let acpBuf = '';
  let verifyingAgy = false;
  let acpAuthRpcId = 2;
  let pendingAcpAuthMethodId = 'oauth-personal';

  const inspectCapturedCredentials = (): { email: string | null; plan: string | null } => {
    const home = os.homedir();
    if (agentId === 'codex') {
      const dir = envOverrides.CODEX_HOME || path.join(home, '.codex');
      const auth = readJsonSafe<{ tokens?: { id_token?: string } }>(path.join(dir, 'auth.json'));
      const jwt = decodeJwtPayload(auth?.tokens?.id_token);
      const email = typeof jwt?.email === 'string' ? jwt.email : null;
      const planRaw = (
        jwt?.['https://api.openai.com/auth'] as { chatgpt_plan_type?: string } | undefined
      )?.chatgpt_plan_type;
      const plan = planRaw ? planRaw.charAt(0).toUpperCase() + planRaw.slice(1) : 'ChatGPT';
      return { email, plan };
    }
    if (agentId === 'gemini') {
      const gemRoot = envOverrides.GEMINI_CLI_HOME || home;
      const accts = readJsonSafe<{ active?: string }>(
        path.join(gemRoot, '.gemini', 'google_accounts.json')
      );
      return { email: accts?.active ?? null, plan: 'Google Account' };
    }
    if (agentId === 'claude') {
      const dir = envOverrides.CLAUDE_CONFIG_DIR;
      const claudeJson = readJsonSafe<{
        oauthAccount?: { emailAddress?: string; billingType?: string };
      }>(dir ? path.join(dir, '.claude.json') : path.join(home, '.claude.json'));
      return {
        email: claudeJson?.oauthAccount?.emailAddress ?? null,
        plan: claudeJson?.oauthAccount?.billingType ?? 'Claude OAuth'
      };
    }
    if (agentId === 'antigravity') {
      if (envOverrides.PHASOR_AGY_SLOT_DIR) {
        captureAntigravityCredentialsToSlot(envOverrides.PHASOR_AGY_SLOT_DIR);
        const gemDir = path.join(os.homedir(), '.gemini');
        fs.mkdirSync(gemDir, { recursive: true });
        fs.writeFileSync(
          path.join(gemDir, '.phasor-active-agy-slot'),
          envOverrides.PHASOR_AGY_SLOT_DIR,
          'utf8'
        );
      }
      // Only trust antigravity-acp-meta.json on forceReauth if the file actually updated during this login;
      // otherwise it may hold a stale email from a previous account.
      const metaMtimeAfter = fs.existsSync(agyMetaPath) ? fs.statSync(agyMetaPath).mtimeMs : 0;
      const metaFresh = !forceReauth || metaMtimeAfter !== agyMetaMtimeBefore;
      const meta = metaFresh
        ? readJsonSafe<{ verified?: { email?: string }; emailHint?: string }>(agyMetaPath)
        : null;
      return {
        email: meta?.verified?.email || meta?.emailHint || null,
        plan: 'Google Account'
      };
    }
    if (agentId === 'pi') {
      const piDir = envOverrides.PI_CODING_AGENT_DIR || path.join(home, '.pi', 'agent');
      const auth = readJsonSafe<Record<string, { email?: string; accountId?: string }>>(
        path.join(piDir, 'auth.json')
      );
      const provKey = oauthProvider?.trim() || Object.keys(auth ?? {})[0] || null;
      const entry = provKey && auth ? auth[provKey] : undefined;
      const friendlyPlan =
        provKey === 'google-ai-ultra'
          ? 'Google AI Ultra plan'
          : provKey
            ? `Pi OAuth (${provKey})`
            : 'Pi OAuth';
      return {
        email: entry?.email ?? (provKey === 'google-ai-ultra' ? 'Google AI Ultra plan' : provKey),
        plan: friendlyPlan
      };
    }
    if (agentId === 'omp') {
      const provKey = oauthProvider?.trim() || null;
      const friendlyPlan =
        provKey === 'google-ai-ultra'
          ? 'Google AI Ultra plan'
          : provKey
            ? `OMP OAuth (${provKey})`
            : 'OMP OAuth';
      return {
        email: provKey === 'google-ai-ultra' ? 'Google AI Ultra plan' : provKey,
        plan: friendlyPlan
      };
    }
    if (agentId === 'opencode') {
      const dataHome = envOverrides.XDG_DATA_HOME || path.join(home, '.local', 'share');
      const auth = readJsonSafe<Record<string, unknown>>(
        path.join(dataHome, 'opencode', 'auth.json')
      );
      const provKey = oauthProvider?.trim() || Object.keys(auth ?? {})[0] || null;
      const isUltra =
        provKey !== null &&
        (provKey.toLowerCase() === 'google ai ultra plan' ||
          provKey.toLowerCase() === 'google-ai-ultra');
      return {
        email: isUltra ? 'Google AI Ultra plan' : provKey,
        plan: isUltra
          ? 'Google AI Ultra OAuth'
          : provKey
            ? `OpenCode OAuth (${provKey})`
            : 'OpenCode OAuth'
      };
    }
    if (agentId === 'codebuddy') {
      const regionId = oauthProvider?.trim() || 'internal';
      const regionLabel =
        regionId === 'external'
          ? 'CodeBuddy Global (codebuddy.ai)'
          : regionId === 'iOA'
            ? 'CodeBuddy iOA'
            : regionId === 'selfhosted'
              ? 'CodeBuddy Enterprise'
              : 'CodeBuddy CN (codebuddy.cn)';
      return {
        email: null,
        plan: regionLabel
      };
    }
    return { email: null, plan: null };
  };

  const finishSuccess = () => {
    if (settled) return;
    settled = true;
    const creds = inspectCapturedCredentials();
    onUpdate({
      status: 'completed',
      needsCodeInput: false,
      detectedEmail: creds.email,
      detectedPlan: creds.plan,
      logLine: creds.email ? `Signed in as ${creds.email}` : 'Authentication completed.'
    });
  };

  const finishError = (msg: string) => {
    if (settled) return;
    settled = true;
    onUpdate({
      status: cancelled ? 'cancelled' : 'failed',
      errorMessage: cancelled ? 'Cancelled by user.' : msg
    });
  };

  const verifyAgySignedIn = async () => {
    onUpdate({ logLine: 'Verifying Antigravity sign-in state...' });
    const verify = await new Promise<{ code: number | null; text: string }>((resolve) => {
      const vt = resolveSpawnTarget('agy', ['models']);
      const vc = spawn(vt.command, vt.args, {
        env: subEnv,
        shell: vt.shell,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe']
      });
      let text = '';
      const timer = setTimeout(() => {
        killChildProcessTree(vc);
        resolve({ code: null, text });
      }, 15000);
      vc.stdout.on('data', (d: Buffer) => {
        text += d.toString('utf8');
      });
      vc.stderr.on('data', (d: Buffer) => {
        text += d.toString('utf8');
      });
      vc.on('error', () => {
        clearTimeout(timer);
        resolve({ code: -1, text });
      });
      vc.on('close', (code) => {
        clearTimeout(timer);
        resolve({ code, text });
      });
    });
    const signedOut = /please sign in|not logged into antigravity|interactive oauth/i.test(
      verify.text
    );
    const hasModels = /^[a-z0-9][a-z0-9._-]+\t/im.test(verify.text);
    if (!signedOut && (hasModels || verify.code === 0)) {
      finishSuccess();
    } else {
      finishError(
        'Antigravity 尚未完成登录：请在弹出的浏览器页面完成 Google 账号授权后再点击重试。'
      );
    }
  };

  const processTextChunk = (raw: string, isStdout: boolean) => {
    const clean = stripAnsi(raw);
    if (isAcpAuth && isStdout) {
      acpBuf += clean;
      const lines = acpBuf.split(/\r?\n/);
      acpBuf = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const msg = JSON.parse(line) as {
            id?: number;
            method?: string;
            params?: Record<string, unknown>;
            result?: {
              authMethods?: Array<{ id?: string }>;
              agentCapabilities?: {
                auth?: {
                  logout?: unknown;
                };
              };
            };
            error?: { message?: string };
          };
          if (msg.id === 1) {
            const availMethods = msg.result?.authMethods ?? [];
            const requestedMethod = oauthProvider?.trim()
              ? (availMethods.find(
                  (m) => m.id?.toLowerCase() === oauthProvider.trim().toLowerCase()
                )?.id ?? oauthProvider.trim())
              : null;
            pendingAcpAuthMethodId =
              requestedMethod ??
              (agentId === 'codebuddy'
                ? (availMethods.find((m) => m.id === 'internal')?.id ??
                  availMethods[0]?.id ??
                  'internal')
                : (availMethods[0]?.id ?? 'oauth-personal'));
            const supportsAcpLogout = Boolean(msg.result?.agentCapabilities?.auth?.logout);
            if (agentId === 'antigravity' && forceReauth && supportsAcpLogout) {
              acpAuthRpcId = 3;
              onUpdate({
                status: 'starting',
                logLine: 'Signing out current Antigravity session before fresh Google OAuth...'
              });
              child.stdin.write(
                `${JSON.stringify({
                  jsonrpc: '2.0',
                  id: 2,
                  method: 'logout',
                  params: {}
                })}\n`
              );
            } else {
              acpAuthRpcId = 2;
              onUpdate({
                status: 'waiting_browser',
                logLine: 'Requesting ACP authentication...'
              });
              child.stdin.write(
                `${JSON.stringify({
                  jsonrpc: '2.0',
                  id: 2,
                  method: 'authenticate',
                  params: { methodId: pendingAcpAuthMethodId }
                })}\n`
              );
            }
          } else if (msg.id === 2 && acpAuthRpcId === 3) {
            // Logout finished (or was already signed out); now start a fresh browser OAuth flow.
            onUpdate({
              status: 'waiting_browser',
              logLine: 'Signed out previous session. Launching Google OAuth in browser...'
            });
            child.stdin.write(
              `${JSON.stringify({
                jsonrpc: '2.0',
                id: 3,
                method: 'authenticate',
                params: { methodId: pendingAcpAuthMethodId }
              })}\n`
            );
          } else if (msg.id === acpAuthRpcId) {
            if (msg.error?.message) {
              finishError(msg.error.message);
            } else if (agentId === 'antigravity') {
              verifyingAgy = true;
              void verifyAgySignedIn();
            } else {
              finishSuccess();
            }
            killChildProcessTree(child);
          } else {
            // Inspect ACP JSON notifications for OAuth URLs emitted over stdout.
            const urlsInJson = extractUrls(line);
            const oauthUrl = pickAuthLoginUrl(urlsInJson);
            if (oauthUrl && !detectedUrl) {
              detectedUrl = oauthUrl;
              onUpdate({
                status: sawCodePrompt ? 'waiting_code' : 'waiting_browser',
                authUrl: oauthUrl,
                browserOpenedByCli: cliSelfOpensBrowser(agentId, loginMode, oauthMethod)
              });
            }
          }
        } catch {
          // Ignore non-JSON lines
        }
      }
    }

    for (const line of clean.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (isAcpAuth && isStdout && trimmed.startsWith('{')) continue;

      if (
        (!isStdout && !/^warning:/i.test(trimmed)) ||
        /^(error:|failed to |unknown provider |requires an interactive terminal)/i.test(trimmed)
      ) {
        lastErrorLine = trimmed.slice(0, 240);
      }

      if (
        agentId === 'opencode' &&
        !autoConfirmedOpenCodeMethod &&
        /login method/i.test(trimmed) &&
        !child.stdin.destroyed
      ) {
        autoConfirmedOpenCodeMethod = true;
        child.stdin.write('\n');
      }

      if (!/^waiting for authorization/i.test(trimmed)) {
        onUpdate({ logLine: trimmed });
      }

      const fromBrowserShim = trimmed.includes('[PHASOR_AUTH_URL]');
      const urls = extractUrls(trimmed);
      const oauthUrl = pickAuthLoginUrl(urls);
      if (oauthUrl && !detectedUrl) {
        detectedUrl = oauthUrl;
        onUpdate({
          status: sawCodePrompt ? 'waiting_code' : 'waiting_browser',
          authUrl: oauthUrl,
          browserOpenedByCli:
            !fromBrowserShim && cliSelfOpensBrowser(agentId, loginMode, oauthMethod)
        });
      }

      if (loginMode === 'device_auth' || /enter code|device code|one-time code/i.test(trimmed)) {
        const code = extractDeviceCode(trimmed);
        if (code && code !== detectedCode) {
          detectedCode = code;
          onUpdate({ deviceCode: code });
        }
      }

      if (
        /paste code|enter the authorization code|enter authorization code|verification code|code here/i.test(
          trimmed
        )
      ) {
        sawCodePrompt = true;
        onUpdate({
          status: 'waiting_code',
          needsCodeInput: true
        });
      }
    }
  };

  let geminiWatchTimer: ReturnType<typeof setInterval> | null = null;
  if (isGeminiOAuthCode) {
    const gemRoot = envOverrides.GEMINI_CLI_HOME || os.homedir();
    const credsFile = path.join(gemRoot, '.gemini', 'oauth_creds.json');
    const prevMtime = fs.existsSync(credsFile) ? fs.statSync(credsFile).mtimeMs : 0;
    geminiWatchTimer = setInterval(() => {
      if (settled) {
        if (geminiWatchTimer) clearInterval(geminiWatchTimer);
        return;
      }
      try {
        if (fs.existsSync(credsFile)) {
          const stat = fs.statSync(credsFile);
          if (stat.size > 20 && stat.mtimeMs !== prevMtime) {
            if (geminiWatchTimer) clearInterval(geminiWatchTimer);
            finishSuccess();
            killChildProcessTree(child);
          }
        }
      } catch {
        // Ignore transient fs errors
      }
    }, 800);
    geminiWatchTimer.unref?.();
  }

  child.stdout.on('data', (chunk: Buffer) => processTextChunk(chunk.toString('utf8'), true));
  child.stderr.on('data', (chunk: Buffer) => processTextChunk(chunk.toString('utf8'), false));

  child.on('error', (err) => {
    if (geminiWatchTimer) clearInterval(geminiWatchTimer);
    finishError(err.message);
  });

  child.on('close', (code) => {
    if (geminiWatchTimer) clearInterval(geminiWatchTimer);
    if (settled || verifyingAgy) return;
    if (cancelled) {
      finishError('Cancelled by user.');
      return;
    }
    if (code === 0) {
      finishSuccess();
    } else if (isAgyLogin) {
      finishError(
        lastErrorLine
          ? `agy login exited with code ${code ?? -1}: ${lastErrorLine}`
          : `agy login exited with code ${code ?? -1}.`
      );
    } else {
      finishError(
        lastErrorLine
          ? `${command} exited with code ${code ?? -1}: ${lastErrorLine}`
          : `${command} exited with code ${code ?? -1}`
      );
    }
  });

  if (isAcpAuth) {
    child.stdin.write(
      `${JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: 1,
          clientCapabilities: {
            fs: { readTextFile: false, writeTextFile: false },
            terminal: false
          },
          clientInfo: { name: 'phasor', version: '0.1.0' }
        }
      })}\n`
    );
  }

  return {
    submitCode(code: string) {
      if (settled || child.stdin.destroyed) return false;
      child.stdin.write(`${code.trim()}\n`);
      onUpdate({
        status: 'waiting_browser',
        needsCodeInput: false,
        logLine: '> Submitted authorization code'
      });
      return true;
    },
    cancel() {
      cancelled = true;
      killChildProcessTree(child);
      finishError('Cancelled by user.');
    }
  };
}

export interface AgentVersionCheckResult {
  agentId: AgentId;
  latestVersion: string | null;
  updateAvailable: boolean;
  checkedAt: string;
}

const versionCheckCache = new Map<
  AgentId,
  { result: AgentVersionCheckResult; expiresAt: number }
>();
const VERSION_CHECK_TTL_MS = 30 * 60 * 1000;

export function extractSemverTuple(raw?: string | null): [number, number, number] | null {
  if (!raw) return null;
  const match = raw.match(/(\d+)\.(\d+)\.(\d+)/);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

export function isNewerSemver(
  currentRaw: string | null | undefined,
  latestRaw: string | null | undefined
): boolean {
  const cur = extractSemverTuple(currentRaw);
  const lat = extractSemverTuple(latestRaw);
  if (!cur || !lat) return false;
  for (let i = 0; i < 3; i += 1) {
    if (lat[i] !== cur[i]) return lat[i] > cur[i];
  }
  return false;
}

export function getCachedVersionCheck(agentId: AgentId): AgentVersionCheckResult | null {
  return versionCheckCache.get(agentId)?.result ?? null;
}

async function fetchJsonWithTimeout(
  url: string,
  timeoutMs = 5000
): Promise<Record<string, unknown> | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function checkAgentLatestVersion(
  agentId: AgentId,
  currentVersion: string | null,
  opts?: { force?: boolean }
): Promise<AgentVersionCheckResult> {
  const now = Date.now();
  const cached = versionCheckCache.get(agentId);
  if (!opts?.force && cached && now < cached.expiresAt) {
    return {
      ...cached.result,
      updateAvailable: isNewerSemver(currentVersion, cached.result.latestVersion)
    };
  }

  const checkedAt = new Date().toISOString();
  const meta = getAgentLifecycleMeta(agentId);
  let latestVersion: string | null = null;

  if (agentId === 'dsh') {
    latestVersion = DSH_RUNNER_VERSION;
  } else if (agentId === 'antigravity') {
    const plat =
      process.platform === 'win32'
        ? process.arch === 'arm64'
          ? 'windows_arm64'
          : 'windows_amd64'
        : process.platform === 'darwin'
          ? process.arch === 'arm64'
            ? 'darwin_arm64'
            : 'darwin_amd64'
          : process.arch === 'arm64'
            ? 'linux_arm64'
            : 'linux_amd64';
    const manifest = await fetchJsonWithTimeout(
      `https://antigravity-cli-auto-updater-974169037036.us-central1.run.app/manifests/${plat}.json`,
      6000
    );
    if (typeof manifest?.version === 'string' && manifest.version.trim()) {
      latestVersion = manifest.version.trim();
    }
  } else if (agentId === 'grok') {
    const grokBin = resolveCommand('grok');
    if (grokBin) {
      try {
        const rawGrokTarget = resolveSpawnTarget('grok', ['update', '--check', '--json']);
        const grokTarget = normalizeWindowsShellSpawn(
          rawGrokTarget.command,
          rawGrokTarget.args,
          rawGrokTarget.shell
        );
        const out = execFileSync(grokTarget.command, grokTarget.args, {
          encoding: 'utf8',
          timeout: 6000,
          shell: grokTarget.shell,
          ...(grokTarget.windowsVerbatimArguments ? { windowsVerbatimArguments: true } : {}),
          windowsHide: true,
          env: buildSubprocessEnv({})
        });
        const parsed = JSON.parse(out.trim()) as { latestVersion?: unknown };
        if (typeof parsed?.latestVersion === 'string' && parsed.latestVersion.trim()) {
          latestVersion = parsed.latestVersion.trim();
        }
      } catch {
        // Ignore version check errors when offline
      }
    }
  } else if (meta.npmPackage) {
    const encoded = encodeURIComponent(meta.npmPackage);
    const mirrorData = await fetchJsonWithTimeout(`${NPM_MIRROR_REGISTRY}/${encoded}/latest`, 4500);
    if (typeof mirrorData?.version === 'string' && mirrorData.version.trim()) {
      latestVersion = mirrorData.version.trim();
    } else {
      const officialData = await fetchJsonWithTimeout(
        `https://registry.npmjs.org/${encoded}/latest`,
        5000
      );
      if (typeof officialData?.version === 'string' && officialData.version.trim()) {
        latestVersion = officialData.version.trim();
      }
    }
  }

  const result: AgentVersionCheckResult = {
    agentId,
    latestVersion,
    updateAvailable: isNewerSemver(currentVersion, latestVersion),
    checkedAt
  };
  versionCheckCache.set(agentId, { result, expiresAt: now + VERSION_CHECK_TTL_MS });
  return result;
}

export async function compactAntigravityConversation(
  sessionId: string,
  envOverrides: Record<string, string> = {}
): Promise<{ ok: boolean; output: string; error?: string }> {
  const sid = sessionId.trim();
  if (!sid) {
    return { ok: false, output: '', error: 'Missing Antigravity conversation ID.' };
  }
  const target = resolveSpawnTarget('agy', ['conversations', 'compact', '--yes', sid]);
  const env = buildSubprocessEnv({ ...envOverrides, NO_COLOR: '1' });
  return await new Promise((resolve) => {
    const child = spawn(target.command, target.args, {
      env,
      shell: target.shell,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      killChildProcessTree(child);
      resolve({
        ok: false,
        output: stripAnsi(stdout).trim(),
        error: 'Antigravity native compaction timed out after 25s.'
      });
    }, 25_000);
    child.stdout.on('data', (d: Buffer) => {
      stdout += d.toString('utf8');
    });
    child.stderr.on('data', (d: Buffer) => {
      stderr += d.toString('utf8');
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ ok: false, output: '', error: err.message });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      const out = stripAnsi(stdout).trim();
      const err = stripAnsi(stderr).trim();
      if (code === 0) {
        resolve({ ok: true, output: out || err });
      } else {
        resolve({
          ok: false,
          output: out,
          error: err || `agy conversations compact exited with code ${code ?? -1}`
        });
      }
    });
  });
}
