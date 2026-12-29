import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import type { ApprovalOption } from '@phasor/protocol';
import { normalizeAcpToolKind } from './acp-registry.js';
import {
  extractImagesFromContentBlocks,
  isImageGenerationToolName
} from './media-helper.js';
import {
  buildSubprocessEnv,
  isRateLimitText,
  killChildProcessTree,
  normalizeWindowsShellSpawn,
  resolveCommand,
  resolveSpawnTarget
} from './process-helper.js';
import {
  inferModelContextWindowTokens,
  normalizeAnthropicSdkBaseUrl,
  serializeToolPayloadSafely
} from './provider-helper.js';
import { runAcpSession } from './transports/acp.js';
import type { AgentAdapter } from './types.js';

export const claudeAdapter: AgentAdapter = {
  id: 'claude',
  label: 'Claude Code',
  mode: 'cli',
  transport: 'stream-json',
  tier: 'primary',
  acpProtocolMode: 'hybrid_bridge',
  capabilities: {
    supportsEffort: true,
    supportsMode: true,
    supportsResume: true,
    supportsFork: true,
    supportsApproval: true,
    supportsAcpFallback: true,
    supportedTransports: ['acp', 'native']
  },
  commandName: 'claude',
  defaultModel: 'claude-sonnet-5-5',
  models: [
    {
      id: 'claude-sonnet-5-5',
      label: 'Claude Sonnet 5.5',
      isDefault: true,
      supportedEfforts: ['low', 'medium', 'high', 'max']
    },
    {
      id: 'claude-opus-5-5',
      label: 'Claude Opus 5.5',
      isDefault: false,
      supportedEfforts: ['low', 'medium', 'high', 'max']
    },
    {
      id: 'claude-haiku-5-5',
      label: 'Claude Haiku 5.5',
      isDefault: false,
      supportedEfforts: ['low', 'medium', 'high', 'max']
    },
    {
      id: 'claude-opus-5',
      label: 'Claude Opus 5',
      isDefault: false,
      supportedEfforts: ['low', 'medium', 'high', 'max']
    },
    {
      id: 'claude-sonnet-5',
      label: 'Claude Sonnet 5',
      isDefault: false,
      supportedEfforts: ['low', 'medium', 'high', 'max']
    },
    {
      id: 'claude-opus-4-8',
      label: 'Claude Opus 4.8',
      isDefault: false,
      supportedEfforts: ['low', 'medium', 'high', 'max']
    },
    {
      id: 'claude-sonnet-4-6',
      label: 'Claude Sonnet 4.6',
      isDefault: false,
      supportedEfforts: ['low', 'medium', 'high', 'max']
    }
  ],
  async run(ctx) {
    if (ctx.providerConfig && ctx.providerConfig.protocol !== 'anthropic') {
      throw new Error(
        `Claude Code 仅支持 Anthropic Messages 协议接口，不支持 ${ctx.providerConfig.protocol} 协议服务商（${ctx.providerConfig.name}）。请为该服务商配置 Anthropic 兼容接口地址，或切换为支持 OpenAI 协议的智能体。`
      );
    }

    const effectiveMode = ctx.executionMode ?? 'full-auto';
    let effectiveModel = ctx.model ?? null;
    const claudeEnvOverrides: Record<string, string> = { ...ctx.envOverrides };
    let settingsOverridePayload: Record<string, unknown> | null = null;
    const unsetEnvKeys: string[] = [];

    if (ctx.providerConfig) {
      effectiveModel =
        ctx.model || ctx.providerConfig.defaultModelId || ctx.providerConfig.models[0]?.id || null;
      const fastModel = ctx.providerConfig.smallModelId || effectiveModel || '';
      const anthropicBase = normalizeAnthropicSdkBaseUrl(ctx.providerConfig.baseUrl);
      const providerEnv: Record<string, string> = {
        ANTHROPIC_BASE_URL: anthropicBase,
        ANTHROPIC_AUTH_TOKEN: ctx.providerConfig.apiKey,
        ANTHROPIC_API_KEY: '',
        CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
        API_TIMEOUT_MS: '120000'
      };
      if (effectiveModel) {
        providerEnv.ANTHROPIC_MODEL = effectiveModel;
        providerEnv.ANTHROPIC_DEFAULT_SONNET_MODEL = effectiveModel;
        providerEnv.ANTHROPIC_DEFAULT_OPUS_MODEL = effectiveModel;
        providerEnv.CLAUDE_CODE_SUBAGENT_MODEL = effectiveModel;
      }
      if (fastModel) {
        providerEnv.ANTHROPIC_SMALL_FAST_MODEL = fastModel;
        providerEnv.ANTHROPIC_DEFAULT_HAIKU_MODEL = fastModel;
      }
      Object.assign(claudeEnvOverrides, providerEnv);
      settingsOverridePayload = {
        ...(effectiveModel ? { model: effectiveModel } : {}),
        env: providerEnv
      };
    } else {
      for (const key of ['ANTHROPIC_BASE_URL', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_API_KEY']) {
        if (ctx.envOverrides[key] === undefined) {
          unsetEnvKeys.push(key);
        }
      }
      if (
        ctx.envOverrides.ANTHROPIC_BASE_URL !== undefined ||
        ctx.envOverrides.ANTHROPIC_API_KEY !== undefined ||
        ctx.envOverrides.ANTHROPIC_AUTH_TOKEN !== undefined
      ) {
        const settingsEnv: Record<string, string> = {};
        for (const key of [
          'ANTHROPIC_BASE_URL',
          'ANTHROPIC_API_KEY',
          'ANTHROPIC_AUTH_TOKEN',
          'ANTHROPIC_MODEL',
          'ANTHROPIC_DEFAULT_SONNET_MODEL',
          'ANTHROPIC_DEFAULT_OPUS_MODEL',
          'ANTHROPIC_DEFAULT_HAIKU_MODEL',
          'ANTHROPIC_SMALL_FAST_MODEL',
          'CLAUDE_CODE_SUBAGENT_MODEL'
        ]) {
          if (ctx.envOverrides[key] !== undefined) {
            settingsEnv[key] = ctx.envOverrides[key];
          }
        }
        if (
          ctx.envOverrides.ANTHROPIC_BASE_URL === '' &&
          ctx.envOverrides.ANTHROPIC_AUTH_TOKEN === undefined &&
          ctx.envOverrides.ANTHROPIC_API_KEY === undefined
        ) {
          settingsEnv.ANTHROPIC_AUTH_TOKEN = '';
          settingsEnv.ANTHROPIC_API_KEY = '';
        }
        settingsOverridePayload = { env: settingsEnv };
      }
    }

    if (ctx.preferredTransport === 'acp') {
      const acpBridge =
        process.env.PHASOR_CLAUDE_ACP_CMD ||
        resolveCommand('claude-code-acp') ||
        resolveCommand('claude-agent-acp');
      if (acpBridge) {
        try {
          await runAcpSession({
            command: acpBridge,
            args: [],
            agentLabel: 'Claude Code',
            resolvedModel: effectiveModel,
            modeIdMap: {
              plan: 'plan',
              'accept-edits': 'acceptEdits',
              'full-auto': 'bypassPermissions',
              ask: 'default'
            },
            unsetEnvKeys,
            ctx: {
              ...ctx,
              model: effectiveModel,
              executionMode: effectiveMode,
              envOverrides: claudeEnvOverrides
            }
          });
          return;
        } catch (err) {
          if (ctx.signal.aborted || ctx.autoAcpFallback === false) {
            throw err;
          }
          ctx.emit({
            type: 'thought',
            title: 'Claude ACP Fallback',
            content: `External ACP bridge unavailable (${err instanceof Error ? err.message : String(err)}), switching to built-in ACP event translator.`
          });
        }
      }
    }

    ctx.onTransportUsed?.('stream-json');

    const permMode =
      effectiveMode === 'full-auto'
        ? 'bypassPermissions'
        : effectiveMode === 'plan'
          ? 'plan'
          : effectiveMode === 'ask'
            ? 'default'
            : 'acceptEdits';

    const args = [
      '-p',
      '--input-format',
      'stream-json',
      '--output-format',
      'stream-json',
      '--verbose',
      '--include-partial-messages',
      '--permission-mode',
      permMode
    ];
    if (effectiveModel) {
      args.push('--model', effectiveModel);
    }
    if (ctx.resumeSessionId) {
      args.push('--resume', ctx.resumeSessionId);
    }
    if (ctx.isolateSkills) {
      args.push('--setting-sources', 'project');
    }

    let tempSettingsPath: string | null = null;
    if (settingsOverridePayload) {
      tempSettingsPath = path.join(
        os.tmpdir(),
        `phasor-claude-settings-${crypto.randomUUID()}.json`
      );
      fs.writeFileSync(tempSettingsPath, JSON.stringify(settingsOverridePayload), {
        encoding: 'utf8',
        mode: 0o600
      });
      args.push('--settings', tempSettingsPath);
    }

    let tempMcpConfigPath: string | null = null;
    if (ctx.mcpServers && ctx.mcpServers.length > 0) {
      const mcpServersObj: Record<
        string,
        { type: 'stdio'; command: string; args: string[]; env?: Record<string, string> }
      > = {};
      for (const srv of ctx.mcpServers) {
        const envMap: Record<string, string> = {};
        for (const pair of srv.env ?? []) {
          envMap[pair.name] = pair.value;
        }
        mcpServersObj[srv.name] = {
          type: 'stdio',
          command: srv.command,
          args: srv.args ?? [],
          ...(Object.keys(envMap).length > 0 ? { env: envMap } : {})
        };
      }
      tempMcpConfigPath = path.join(os.tmpdir(), `phasor-claude-mcp-${crypto.randomUUID()}.json`);
      fs.writeFileSync(tempMcpConfigPath, JSON.stringify({ mcpServers: mcpServersObj }), {
        encoding: 'utf8',
        mode: 0o600
      });
      args.push('--mcp-config', tempMcpConfigPath);
      if (ctx.executionMode !== 'ask' && ctx.executionMode !== 'plan') {
        const hasPhasorWorkbench = ctx.mcpServers.some((s) => s.name === 'phasor-workbench');
        if (hasPhasorWorkbench) {
          args.push(
            '--allowedTools',
            [
              'mcp__phasor-workbench__phasor_browser_navigate',
              'mcp__phasor-workbench__phasor_browser_batch',
              'mcp__phasor-workbench__phasor_browser_run',
              'mcp__phasor-workbench__phasor_browser_snapshot',
              'mcp__phasor-workbench__phasor_browser_screenshot',
              'mcp__phasor-workbench__phasor_browser_click',
              'mcp__phasor-workbench__phasor_browser_type',
              'mcp__phasor-workbench__phasor_browser_select',
              'mcp__phasor-workbench__phasor_browser_drag',
              'mcp__phasor-workbench__phasor_browser_hover',
              'mcp__phasor-workbench__phasor_browser_press_key',
              'mcp__phasor-workbench__phasor_browser_wait',
              'mcp__phasor-workbench__phasor_browser_inspect',
              'mcp__phasor-workbench__phasor_browser_scroll',
              'mcp__phasor-workbench__phasor_browser_eval',
              'mcp__phasor-workbench__phasor_browser_console_logs',
              'mcp__phasor-workbench__phasor_browser_tabs',
              'mcp__phasor-workbench__phasor_browser_handoff',
              'mcp__phasor-workbench__phasor_browser_set_files',
              'mcp__phasor-workbench__phasor_browser_handle_dialog',
              'mcp__phasor-workbench__phasor_browser_fetch',
              'mcp__phasor-workbench__phasor_browser_recipes',
              'mcp__phasor-workbench__phasor_computer_list_windows',
              'mcp__phasor-workbench__phasor_computer_focus_window',
              'mcp__phasor-workbench__phasor_computer_ui_tree',
              'mcp__phasor-workbench__phasor_computer_act_ref',
              'mcp__phasor-workbench__phasor_computer_route_hint',
              'mcp__phasor-workbench__phasor_computer_screenshot',
              'mcp__phasor-workbench__phasor_computer_click',
              'mcp__phasor-workbench__phasor_computer_type',
              'mcp__phasor-workbench__phasor_computer_hotkey',
              'mcp__phasor-workbench__phasor_computer_scroll',
              'mcp__phasor-workbench__phasor_computer_drag',
              'mcp__phasor-workbench__phasor_computer_clipboard',
              'mcp__phasor-workbench__phasor_get_skill_guide',
              'mcp__phasor-workbench__phasor_get_orchestration_guide',
              'mcp__phasor-workbench__phasor_delegate_agents',
              'mcp__phasor-workbench__phasor_spawn_worker',
              'mcp__phasor-workbench__phasor_spawn_subtopic',
              'mcp__phasor-workbench__phasor_list_workers',
              'mcp__phasor-workbench__phasor_list_agents',
              'mcp__phasor-workbench__phasor_ask_user',
              'mcp__phasor-workbench__phasor_get_task_context',
              'mcp__phasor-workbench__phasor_update_checklist',
              'mcp__phasor-workbench__phasor_advance_status',
              'mcp__phasor-workbench__phasor_list_tasks',
              'mcp__phasor-workbench__phasor_get_task',
              'mcp__phasor-workbench__phasor_list_artifacts',
              'mcp__phasor-workbench__phasor_read_artifact',
              'mcp__phasor-workbench__phasor_web_search',
              'mcp__phasor-workbench__phasor_web_fetch'
            ].join(',')
          );
        }
      }
    }

    let sawOutput = false;
    let emittedAssistantMessage = false;
    let streamedMessage = false;
    let streamedThought = false;
    let turnFinished = false;
    let sawRateLimit = false;
    let resultErrorMessage: string | null = null;

    let exitCode = 0;
    try {
      const rawTarget = resolveSpawnTarget('claude', args);
      const target = normalizeWindowsShellSpawn(rawTarget.command, rawTarget.args, rawTarget.shell);
      const child = spawn(target.command, target.args, {
        cwd: ctx.cwd,
        env: buildSubprocessEnv(
          {
            ...claudeEnvOverrides,
            ...(target.command === process.execPath && process.versions.electron
              ? { ELECTRON_RUN_AS_NODE: '1' }
              : {}),
            ...(ctx.reasoningEffort
              ? {
                  CLAUDE_CODE_EFFORT_LEVEL:
                    ctx.reasoningEffort === 'ultra'
                      ? 'max'
                      : ctx.reasoningEffort === 'xhigh'
                        ? 'high'
                        : ctx.reasoningEffort
                }
              : {})
          },
          unsetEnvKeys
        ),
        shell: target.shell,
        ...(target.windowsVerbatimArguments ? { windowsVerbatimArguments: true } : {}),
        detached: process.platform !== 'win32',
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe']
      });
      child.stdin.on('error', () => {
        // Prevent unhandled EPIPE/EOF errors when child exits while stdin is writing
      });

      const writeStdin = (payload: Record<string, unknown>) => {
        if (child.stdin.destroyed) return;
        child.stdin.write(`${JSON.stringify(payload)}\n`);
      };

      const flushStreams = () => {
        if (streamedThought && ctx.emitDelta) {
          ctx.emitDelta({ channel: 'thought', title: 'Claude Thinking', delta: '', done: true });
          streamedThought = false;
        }
        if (streamedMessage && ctx.emitDelta) {
          ctx.emitDelta({ channel: 'message', title: 'Claude Response', delta: '', done: true });
          streamedMessage = false;
        }
      };

      let lastContextUsedTokens: number | null = null;
      const streamingToolBlocks = new Map<
        number,
        { id?: string; name: string; partialJson: string; parentToolUseId?: string }
      >();
      const resolvedToolInputsById = new Map<string, unknown>();
      const toolNamesById = new Map<string, string>();
      const emittedEmptyToolCalls = new Set<string>();

      const hasNonEmptyToolInput = (val: unknown): boolean => {
        if (val === null || val === undefined) return false;
        if (typeof val === 'string') return val.trim().length > 0 && val.trim() !== '{}';
        if (Array.isArray(val)) return val.length > 0;
        if (typeof val === 'object') return Object.keys(val as Record<string, unknown>).length > 0;
        return true;
      };

      const onAbort = () => {
        killChildProcessTree(child);
      };
      ctx.signal.addEventListener('abort', onAbort, { once: true });

      const outRl = readline.createInterface({ input: child.stdout });
      outRl.on('line', (line) => {
        const trimmed = line.trim();
        if (!trimmed) return;
        sawOutput = true;

        let obj: Record<string, unknown>;
        try {
          obj = JSON.parse(trimmed) as Record<string, unknown>;
        } catch {
          ctx.emit({ type: 'message', title: 'Claude Output', content: trimmed });
          return;
        }

        if (typeof obj.session_id === 'string' && obj.session_id) {
          ctx.onSessionId?.(obj.session_id);
        }

        const eventType = String(obj.type ?? '');

        if (eventType === 'system' && obj.subtype === 'init') {
          const rawSlash = Array.isArray(obj.slash_commands)
            ? (obj.slash_commands as unknown[]).filter((x): x is string => typeof x === 'string')
            : [];
          const normalized = rawSlash
            .map((name) => name.trim().replace(/^\//, ''))
            .filter(Boolean)
            .map((name) => ({ name }));
          if (normalized.length > 0) {
            ctx.onCommandsUpdate?.(normalized);
          }
          return;
        }

        // Bidirectional permission control request
        if (eventType === 'control_request') {
          flushStreams();
          const requestId = String(obj.request_id ?? '');
          const req = (obj.request as Record<string, unknown> | undefined) ?? {};
          const toolName = String(req.tool_name ?? req.subtype ?? 'tool');
          const input = req.input ?? req;
          const reqToolUseId =
            typeof req.tool_use_id === 'string' && req.tool_use_id ? req.tool_use_id : undefined;
          if (reqToolUseId) {
            toolNamesById.set(reqToolUseId, toolName);
          }
          if (reqToolUseId && hasNonEmptyToolInput(input)) {
            resolvedToolInputsById.set(reqToolUseId, input);
            if (emittedEmptyToolCalls.has(reqToolUseId)) {
              emittedEmptyToolCalls.delete(reqToolUseId);
              ctx.emit({
                type: 'tool_call',
                title: `Claude Tool: ${toolName}`,
                content: serializeToolPayloadSafely(toolName, input, 1200),
                meta: {
                  toolCallId: reqToolUseId,
                  toolName,
                  acpKind: normalizeAcpToolKind(null, toolName)
                }
              });
            }
          }

          if (ctx.requestApproval && effectiveMode !== 'full-auto') {
            const options: ApprovalOption[] = [
              { optionId: 'allow_once', label: 'Allow Once', kind: 'allow_once' },
              { optionId: 'allow_always', label: 'Always Allow', kind: 'allow_always' },
              { optionId: 'reject', label: 'Reject', kind: 'reject_once' }
            ];
            void ctx
              .requestApproval({
                title: `Claude Tool: ${toolName}`,
                description: `Claude Code requests permission to execute ${toolName}`,
                toolName,
                acpKind: normalizeAcpToolKind(null, toolName),
                rawInput: input,
                options
              })
              .then((res) => {
                writeStdin({
                  type: 'control_response',
                  response: {
                    subtype: 'success',
                    request_id: requestId,
                    response: res.approved
                      ? { behavior: 'allow', updatedInput: input }
                      : { behavior: 'deny', message: 'Denied by user in Phasor.' }
                  }
                });
              })
              .catch(() => {
                writeStdin({
                  type: 'control_response',
                  response: {
                    subtype: 'success',
                    request_id: requestId,
                    response: { behavior: 'deny', message: 'Approval cancelled.' }
                  }
                });
              });
          } else {
            writeStdin({
              type: 'control_response',
              response: {
                subtype: 'success',
                request_id: requestId,
                response: { behavior: 'allow', updatedInput: input }
              }
            });
          }
          return;
        }

        if (eventType === 'stream_event') {
          const parentToolUseId =
            typeof obj.parent_tool_use_id === 'string' && obj.parent_tool_use_id
              ? obj.parent_tool_use_id
              : undefined;
          const ev = obj.event as
            | {
                type?: string;
                index?: number;
                content_block?: { type?: string; id?: string; name?: string; input?: unknown };
                delta?: { type?: string; text?: string; thinking?: string; partial_json?: string };
              }
            | undefined;
          if (ev?.type === 'content_block_start' && ev.content_block?.type === 'tool_use') {
            const idx = typeof ev.index === 'number' ? ev.index : -1;
            const blockName = ev.content_block.name ?? 'unknown';
            if (ev.content_block.id) {
              toolNamesById.set(ev.content_block.id, blockName);
            }
            if (idx >= 0) {
              streamingToolBlocks.set(idx, {
                id: ev.content_block.id,
                name: blockName,
                partialJson: '',
                parentToolUseId
              });
            }
            if (ev.content_block.id && hasNonEmptyToolInput(ev.content_block.input)) {
              resolvedToolInputsById.set(ev.content_block.id, ev.content_block.input);
            }
          } else if (
            ev?.delta?.type === 'input_json_delta' &&
            typeof ev.delta.partial_json === 'string'
          ) {
            const idx = typeof ev.index === 'number' ? ev.index : -1;
            const tracked = streamingToolBlocks.get(idx);
            if (tracked) {
              tracked.partialJson += ev.delta.partial_json;
            }
          } else if (ev?.type === 'content_block_stop' && typeof ev.index === 'number') {
            const tracked = streamingToolBlocks.get(ev.index);
            if (tracked) {
              streamingToolBlocks.delete(ev.index);
              const rawJson = tracked.partialJson.trim();
              if (rawJson && tracked.id) {
                try {
                  const parsed = JSON.parse(rawJson) as unknown;
                  if (hasNonEmptyToolInput(parsed)) {
                    resolvedToolInputsById.set(tracked.id, parsed);
                    if (emittedEmptyToolCalls.has(tracked.id)) {
                      emittedEmptyToolCalls.delete(tracked.id);
                      ctx.emit({
                        type: 'tool_call',
                        title: `Claude Tool: ${tracked.name}`,
                        content: serializeToolPayloadSafely(tracked.name, parsed, 1200),
                        meta: {
                          toolCallId: tracked.id,
                          ...(tracked.parentToolUseId
                            ? { parentToolUseId: tracked.parentToolUseId }
                            : {}),
                          toolName: tracked.name,
                          acpKind: normalizeAcpToolKind(null, tracked.name)
                        }
                      });
                    }
                  }
                } catch {
                  // Ignore incomplete partial_json; assistant event may carry full input
                }
              }
            }
          } else if (ev?.delta?.type === 'text_delta' && ev.delta.text && ctx.emitDelta) {
            if (!parentToolUseId) {
              streamedMessage = true;
              ctx.emitDelta({ channel: 'message', title: 'Claude Response', delta: ev.delta.text });
            }
          } else if (ev?.delta?.type === 'thinking_delta' && ev.delta.thinking && ctx.emitDelta) {
            if (!parentToolUseId) {
              streamedThought = true;
              ctx.emitDelta({
                channel: 'thought',
                title: 'Claude Thinking',
                delta: ev.delta.thinking
              });
            }
          }
          return;
        }

        if (eventType === 'assistant') {
          const parentToolUseId =
            typeof obj.parent_tool_use_id === 'string' && obj.parent_tool_use_id
              ? obj.parent_tool_use_id
              : undefined;
          const msg = obj.message as
            | {
                content?: Array<{
                  id?: string;
                  type?: string;
                  text?: string;
                  thinking?: string;
                  name?: string;
                  input?: unknown;
                }>;
                usage?: {
                  input_tokens?: number;
                  cache_creation_input_tokens?: number;
                  cache_read_input_tokens?: number;
                  output_tokens?: number;
                };
              }
            | undefined;
          if (!parentToolUseId && msg?.usage) {
            const u = msg.usage;
            const stepContext =
              (typeof u.input_tokens === 'number' ? u.input_tokens : 0) +
              (typeof u.cache_creation_input_tokens === 'number'
                ? u.cache_creation_input_tokens
                : 0) +
              (typeof u.cache_read_input_tokens === 'number' ? u.cache_read_input_tokens : 0) +
              (typeof u.output_tokens === 'number' ? u.output_tokens : 0);
            if (stepContext > 0) {
              lastContextUsedTokens = stepContext;
              ctx.onUsage?.({ contextUsedTokens: stepContext });
            }
          }
          for (const block of msg?.content ?? []) {
            if (block.type === 'thinking' && block.thinking) {
              if (!parentToolUseId && streamedThought) {
                ctx.emitDelta?.({
                  channel: 'thought',
                  title: 'Claude Thinking',
                  delta: '',
                  done: true
                });
                streamedThought = false;
              } else {
                ctx.emit({
                  type: 'thought',
                  title: 'Claude Thinking',
                  content: block.thinking,
                  ...(parentToolUseId ? { meta: { parentToolUseId } } : {})
                });
              }
            } else if (block.type === 'text' && block.text) {
              if (!parentToolUseId) emittedAssistantMessage = true;
              if (!parentToolUseId && streamedMessage) {
                ctx.emitDelta?.({
                  channel: 'message',
                  title: 'Claude Response',
                  delta: '',
                  done: true
                });
                streamedMessage = false;
              } else if (!obj.error) {
                ctx.emit({
                  type: 'message',
                  title: 'Claude Response',
                  content: block.text,
                  ...(parentToolUseId ? { meta: { parentToolUseId } } : {})
                });
              }
            } else if (block.type === 'image') {
              const imgs = extractImagesFromContentBlocks(block, {
                prefix: 'claude',
                captionFallback: 'Claude Generated Image'
              });
              for (const img of imgs) {
                if (!parentToolUseId) emittedAssistantMessage = true;
                ctx.emit({
                  type: 'message',
                  title: 'Claude Response',
                  content: `![${img.caption}](${img.filePath})`,
                  ...(parentToolUseId ? { meta: { parentToolUseId } } : {})
                });
              }
            } else if (block.type === 'tool_use') {
              if (!parentToolUseId) flushStreams();
              const toolName = block.name ?? 'unknown';
              if (block.id) {
                toolNamesById.set(block.id, toolName);
              }
              const resolvedInput = hasNonEmptyToolInput(block.input)
                ? block.input
                : block.id && resolvedToolInputsById.has(block.id)
                  ? resolvedToolInputsById.get(block.id)
                  : (block.input ?? {});
              if (block.id) {
                if (hasNonEmptyToolInput(resolvedInput)) {
                  resolvedToolInputsById.set(block.id, resolvedInput);
                  emittedEmptyToolCalls.delete(block.id);
                } else {
                  emittedEmptyToolCalls.add(block.id);
                }
              }
              ctx.emit({
                type: 'tool_call',
                title: `Claude Tool: ${toolName}`,
                content: serializeToolPayloadSafely(toolName, resolvedInput ?? {}, 1200),
                meta: {
                  ...(block.id ? { toolCallId: block.id } : {}),
                  ...(parentToolUseId ? { parentToolUseId } : {}),
                  toolName,
                  acpKind: normalizeAcpToolKind(null, toolName)
                }
              });
            }
          }
          return;
        }

        if (eventType === 'user') {
          const parentToolUseId =
            typeof obj.parent_tool_use_id === 'string' && obj.parent_tool_use_id
              ? obj.parent_tool_use_id
              : undefined;
          const msg = obj.message as
            | {
                content?: Array<{
                  tool_use_id?: string;
                  type?: string;
                  content?: unknown;
                  is_error?: boolean;
                }>;
              }
            | undefined;
          for (const block of msg?.content ?? []) {
            if (block.type === 'tool_result') {
              const toolName = block.tool_use_id ? toolNamesById.get(block.tool_use_id) : undefined;
              const out =
                typeof block.content === 'string'
                  ? block.content
                  : JSON.stringify(block.content ?? '', null, 2);
              ctx.emit({
                type: 'tool_result',
                title: block.is_error ? 'Claude Tool Error' : 'Claude Tool Result',
                content: out.slice(0, 900),
                meta: {
                  ...(block.tool_use_id ? { toolCallId: block.tool_use_id } : {}),
                  ...(toolName ? { toolName } : {}),
                  acpKind: normalizeAcpToolKind(null, toolName),
                  ...(parentToolUseId ? { parentToolUseId } : {}),
                  hasError: Boolean(block.is_error)
                }
              });
              if (!block.is_error && isImageGenerationToolName(toolName)) {
                const imgs = extractImagesFromContentBlocks(block.content, {
                  prefix: 'claude',
                  captionFallback: 'Claude Generated Image'
                });
                for (const img of imgs) {
                  if (!parentToolUseId) emittedAssistantMessage = true;
                  ctx.emit({
                    type: 'message',
                    title: 'Claude Response',
                    content: `![${img.caption}](${img.filePath})`,
                    ...(parentToolUseId ? { meta: { parentToolUseId } } : {})
                  });
                }
              }
            }
          }
          return;
        }

        if (eventType === 'result') {
          flushStreams();
          turnFinished = true;
          const usage = obj.usage as
            | {
                input_tokens?: number;
                output_tokens?: number;
                cache_creation_input_tokens?: number;
                cache_read_input_tokens?: number;
              }
            | undefined;
          const modelUsage = obj.modelUsage as
            | Record<string, { contextWindow?: number }>
            | undefined;
          let reportedWindow: number | null = null;
          let reportedModelKey: string | null = null;
          if (modelUsage && typeof modelUsage === 'object') {
            for (const [mKey, entry] of Object.entries(modelUsage)) {
              if (typeof entry?.contextWindow === 'number' && entry.contextWindow > 0) {
                reportedWindow = entry.contextWindow;
                reportedModelKey = mKey;
                break;
              }
            }
          }
          const resolvedModel = ctx.model || reportedModelKey || null;
          const isNativeClaudeModel = Boolean(
            resolvedModel && /(claude|sonnet|opus|haiku)/i.test(resolvedModel)
          );
          const inferredWindow = resolvedModel
            ? inferModelContextWindowTokens(resolvedModel)
            : null;
          const contextWindowSize =
            reportedWindow !== null
              ? isNativeClaudeModel
                ? reportedWindow
                : Math.max(reportedWindow, inferredWindow ?? 0)
              : inferredWindow;

          if (usage || lastContextUsedTokens !== null || contextWindowSize !== null) {
            const rawIn = typeof usage?.input_tokens === 'number' ? usage.input_tokens : 0;
            const cacheCreate =
              typeof usage?.cache_creation_input_tokens === 'number'
                ? usage.cache_creation_input_tokens
                : 0;
            const cacheRead =
              typeof usage?.cache_read_input_tokens === 'number'
                ? usage.cache_read_input_tokens
                : 0;
            const hasInTok =
              typeof usage?.input_tokens === 'number' ||
              typeof usage?.cache_creation_input_tokens === 'number' ||
              typeof usage?.cache_read_input_tokens === 'number';
            const inTok = hasInTok ? rawIn + cacheCreate + cacheRead : null;
            const outTok = typeof usage?.output_tokens === 'number' ? usage.output_tokens : null;
            if (
              inTok !== null ||
              outTok !== null ||
              lastContextUsedTokens !== null ||
              contextWindowSize !== null
            ) {
              ctx.onUsage?.({
                inputTokens: inTok,
                outputTokens: outTok,
                ...(lastContextUsedTokens !== null
                  ? { contextUsedTokens: lastContextUsedTokens }
                  : {}),
                ...(contextWindowSize !== null ? { contextWindowSize } : {})
              });
            }
          }
          if (obj.is_error && typeof obj.result === 'string') {
            if (isRateLimitText(obj.result)) {
              sawRateLimit = true;
              ctx.emit({
                type: 'rate_limited',
                title: 'Claude Quota Limit',
                content: obj.result
              });
            } else {
              resultErrorMessage = obj.result;
            }
          } else if (
            typeof obj.result === 'string' &&
            obj.result.trim() &&
            !emittedAssistantMessage
          ) {
            emittedAssistantMessage = true;
            ctx.emit({ type: 'message', title: 'Claude Response', content: obj.result });
          }
          if (!child.stdin.destroyed) {
            child.stdin.end();
          }
        }
      });

      const errRl = readline.createInterface({ input: child.stderr });
      errRl.on('line', (line) => {
        const trimmed = line.trim();
        if (!trimmed) return;
        if (isRateLimitText(trimmed)) {
          sawRateLimit = true;
          ctx.emit({ type: 'rate_limited', title: 'Quota / Rate Limit', content: trimmed });
        } else {
          ctx.emit({ type: 'thought', title: 'Claude Stderr', content: trimmed });
        }
      });

      // Send user prompt over bidirectional stream-json stdin
      writeStdin({
        type: 'user',
        message: {
          role: 'user',
          content: ctx.prompt
        }
      });

      exitCode = await new Promise<number>((resolve, reject) => {
        child.on('error', reject);
        child.on('close', (code) => resolve(code ?? 0));
      });

      ctx.signal.removeEventListener('abort', onAbort);
      flushStreams();
    } finally {
      if (tempSettingsPath) {
        try {
          fs.unlinkSync(tempSettingsPath);
        } catch {
          // Ignore temp settings cleanup errors
        }
      }
      if (tempMcpConfigPath) {
        try {
          fs.unlinkSync(tempMcpConfigPath);
        } catch {
          // Ignore temp mcp-config cleanup errors
        }
      }
    }

    if (resultErrorMessage && !sawRateLimit && !ctx.signal.aborted) {
      throw new Error(resultErrorMessage);
    }

    if (exitCode !== 0 && !turnFinished && !ctx.signal.aborted) {
      throw new Error(`Claude CLI exited with code ${exitCode}${sawOutput ? '' : ' (no output)'}`);
    }
  }
};
