import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ApprovalOption } from '@phasor/protocol';
import { normalizeAcpToolKind } from './acp-registry.js';
import { saveBase64GeneratedImage } from './media-helper.js';
import { getCachedDefaultModel } from './discovery.js';
import { isRateLimitText, resolveCommand, spawnLineStream } from './process-helper.js';
import { normalizeOpenAiBaseUrl, serializeToolPayloadSafely } from './provider-helper.js';
import { runAcpSession } from './transports/acp.js';
import { startOpenAiResponsesBridge } from './transports/openai-responses-bridge.js';
import { JsonRpcStdioClient } from './transports/transport-jsonrpc.js';
import type {
  AdapterMcpServerSpec,
  AdapterRunContext,
  AdapterUsageReport,
  AgentAdapter
} from './types.js';

const CODEX_CONFLICTING_HOST_ENV_KEYS = [
  'OPENAI_BASE_URL',
  'OPENAI_API_KEY',
  'CODEX_API_KEY',
  'ANTHROPIC_BASE_URL',
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_AUTH_TOKEN',
  'GEMINI_API_KEY'
];

export function stripInternalCitationMarkers(text: string): string {
  return text
    .replace(/\uE200[\s\S]*?\uE201/g, '')
    .replace(/\uE200cite[^\r\n]*/gi, '')
    .replace(/[\uE200-\uE20F]/g, '')
    .replace(/(?:^|\n)\s*::(?:browser|computer|cua)-[a-z0-9_-]+\{[^\r\n]*\}\s*(?=\n|$)/gi, '\n')
    .replace(/::(?:browser|computer|cua)-[a-z0-9_-]+\{[^\r\n]*\}/gi, '');
}

function createCitationStreamFilter(): { push: (chunk: string) => string; flush: () => string } {
  let inCitation = false;
  let pending = '';
  return {
    push(chunk: string): string {
      let out = '';
      for (let i = 0; i < chunk.length; i += 1) {
        const ch = chunk[i];
        const code = ch.charCodeAt(0);
        if (code === 0xe200) {
          inCitation = true;
          pending = '';
          continue;
        }
        if (inCitation) {
          if (code === 0xe201) {
            inCitation = false;
            pending = '';
          } else {
            pending += ch;
            // Safety cap: if an unterminated citation marker runs past 160 chars or a newline, bail out
            if (ch === '\n' || pending.length > 160) {
              inCitation = false;
              pending = '';
            }
          }
          continue;
        }
        if (code >= 0xe200 && code <= 0xe20f) {
          continue;
        }
        out += ch;
      }
      return out;
    },
    flush(): string {
      inCitation = false;
      pending = '';
      return '';
    }
  };
}

function isCodexImageGenItem(item: Record<string, unknown> | undefined): boolean {
  if (!item) return false;
  const itemType = String(item.type ?? '').toLowerCase();
  const itemKind = String(item.kind ?? '').toLowerCase();
  return (
    itemType === 'imagegeneration' ||
    itemType === 'image_generation' ||
    itemType === 'image_generation_call' ||
    itemKind === 'image_gen.generation' ||
    itemKind.includes('image_gen')
  );
}

export function saveCodexGeneratedImageFromItem(
  item: Record<string, unknown>,
  dataDir?: string
): { filePath: string; caption: string } | null {
  const revisedPrompt =
    typeof item.revisedPrompt === 'string'
      ? item.revisedPrompt
      : typeof item.revised_prompt === 'string'
        ? item.revised_prompt
        : typeof item.prompt === 'string'
          ? item.prompt
          : '';
  const caption =
    revisedPrompt
      .replace(/[\r\n]+/g, ' ')
      .replace(/[[\]()]/g, '')
      .trim()
      .slice(0, 48) || 'Codex Generated Image';

  const candidates = [
    item.result,
    item.imageBase64,
    item.image_base64,
    item.b64_json,
    item.data,
    item.imageUrl,
    item.image_url
  ];
  for (const cand of candidates) {
    if (typeof cand === 'string' && cand.trim().length >= 64) {
      const saved = saveBase64GeneratedImage({
        base64: cand,
        prefix: 'codex',
        idHint: item.id ? String(item.id) : undefined,
        caption,
        dataDir
      });
      if (saved) return saved;
    }
  }

  // Fallback: newer Codex app-server ImageGenerationItem may supply `savedPath` directly on disk
  const savedPath =
    typeof item.savedPath === 'string'
      ? item.savedPath.trim()
      : typeof item.saved_path === 'string'
        ? item.saved_path.trim()
        : '';
  if (savedPath && fs.existsSync(savedPath)) {
    return { filePath: savedPath.replace(/\\/g, '/'), caption };
  }
  return null;
}

export function extractCodexUsageReport(rawUsage: unknown): AdapterUsageReport | null {
  if (!rawUsage || typeof rawUsage !== 'object') return null;
  const usage = rawUsage as Record<string, unknown>;
  const total =
    (usage.total as Record<string, unknown> | undefined) ??
    (usage.total_token_usage as Record<string, unknown> | undefined);
  const last =
    (usage.last as Record<string, unknown> | undefined) ??
    (usage.last_token_usage as Record<string, unknown> | undefined);

  const numOrNull = (v: unknown): number | null =>
    typeof v === 'number' && Number.isFinite(v) ? v : null;

  const inputTokens =
    numOrNull(total?.inputTokens) ??
    numOrNull(total?.input_tokens) ??
    numOrNull(usage.inputTokens) ??
    numOrNull(usage.input_tokens);
  const outputTokens =
    numOrNull(total?.outputTokens) ??
    numOrNull(total?.output_tokens) ??
    numOrNull(usage.outputTokens) ??
    numOrNull(usage.output_tokens);
  const contextUsedTokens =
    numOrNull(last?.totalTokens) ??
    numOrNull(last?.total_tokens) ??
    numOrNull(usage.contextUsedTokens) ??
    numOrNull(usage.totalTokens) ??
    numOrNull(usage.total_tokens);
  const contextWindowSize =
    numOrNull(usage.modelContextWindow) ??
    numOrNull(usage.model_context_window) ??
    numOrNull(usage.contextWindowSize);

  if (
    inputTokens === null &&
    outputTokens === null &&
    contextUsedTokens === null &&
    contextWindowSize === null
  ) {
    return null;
  }

  return {
    ...(inputTokens !== null ? { inputTokens } : {}),
    ...(outputTokens !== null ? { outputTokens } : {}),
    ...(contextUsedTokens !== null ? { contextUsedTokens } : {}),
    ...(contextWindowSize !== null ? { contextWindowSize } : {})
  };
}

export function extractCodexFileChangeLocations(
  item: Record<string, unknown> | undefined
): Array<{ path: string; line?: number }> {
  const rawChanges = Array.isArray(item?.changes) ? item.changes : [];
  const locations: Array<{ path: string; line?: number }> = [];
  const seen = new Set<string>();
  for (const entry of rawChanges) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    const filePath =
      (typeof rec.path === 'string' && rec.path.trim()) ||
      (typeof rec.filePath === 'string' && rec.filePath.trim()) ||
      (typeof rec.file_path === 'string' && rec.file_path.trim()) ||
      (typeof rec.file === 'string' && rec.file.trim()) ||
      '';
    if (!filePath || seen.has(filePath)) continue;
    seen.add(filePath);
    const line =
      typeof rec.line === 'number'
        ? rec.line
        : typeof rec.startLine === 'number'
          ? rec.startLine
          : undefined;
    locations.push({ path: filePath, ...(line !== undefined ? { line } : {}) });
  }
  return locations;
}

export function buildCodexMcpConfigArgs(mcpServers?: AdapterMcpServerSpec[]): string[] {
  const args: string[] = ['-c', 'mcp_servers={}'];
  if (!mcpServers || mcpServers.length === 0) return args;

  for (const server of mcpServers) {
    const rawKey = (server.name || '').trim().replace(/[^a-zA-Z0-9_-]/g, '_');
    const key = rawKey && /^[a-zA-Z_]/.test(rawKey) ? rawKey : `srv_${rawKey || 'mcp'}`;
    if (!server.command) continue;
    args.push('-c', `mcp_servers.${key}.command=${JSON.stringify(server.command)}`);
    args.push('-c', `mcp_servers.${key}.args=${JSON.stringify(server.args ?? [])}`);
    for (const envEntry of server.env ?? []) {
      const envName = (envEntry.name || '').trim();
      if (!envName || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(envName)) continue;
      args.push('-c', `mcp_servers.${key}.env.${envName}=${JSON.stringify(envEntry.value ?? '')}`);
    }
  }
  return args;
}

function appendLocalNoProxy(existing?: string): string {
  const parts = (existing ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const host of ['127.0.0.1', 'localhost']) {
    if (!parts.includes(host)) parts.push(host);
  }
  return parts.join(',');
}

async function prepareCodexProvider(ctx: AdapterRunContext): Promise<{
  configArgs: string[];
  envOverrides: Record<string, string>;
  close: () => Promise<void>;
}> {
  if (!ctx.providerConfig) {
    return {
      configArgs: [],
      envOverrides: ctx.envOverrides,
      close: async () => {}
    };
  }
  if (ctx.providerConfig.protocol === 'anthropic') {
    throw new Error(
      `Codex CLI 仅支持 OpenAI (Responses / Chat Completions) 协议接口，不支持 Anthropic Messages 协议服务商（${ctx.providerConfig.name}）。请为该服务商补充 OpenAI 协议接口地址，或切换为 Claude Code / OpenCode / Pi CLI。`
    );
  }
  const bridge = await startOpenAiResponsesBridge({
    upstreamBaseUrl: ctx.providerConfig.baseUrl,
    apiKey: ctx.providerConfig.apiKey,
    preferResponses: ctx.providerConfig.protocol === 'openai-responses',
    signal: ctx.signal
  });
  const noProxy = appendLocalNoProxy(
    ctx.envOverrides.NO_PROXY ??
      ctx.envOverrides.no_proxy ??
      process.env.NO_PROXY ??
      process.env.no_proxy
  );
  return {
    configArgs: [
      '-c',
      'model_provider="phasor"',
      '-c',
      `model_providers.phasor.name=${JSON.stringify(ctx.providerConfig.name)}`,
      '-c',
      `model_providers.phasor.base_url=${JSON.stringify(bridge.baseUrl)}`,
      '-c',
      'model_providers.phasor.env_key="PHASOR_PROVIDER_API_KEY"',
      '-c',
      'model_providers.phasor.wire_api="responses"'
    ],
    envOverrides: {
      ...ctx.envOverrides,
      PHASOR_PROVIDER_API_KEY: ctx.providerConfig.apiKey,
      NO_PROXY: noProxy,
      no_proxy: noProxy
    },
    close: bridge.close
  };
}

function mapApprovalPolicy(mode: AdapterRunContext['executionMode']): string {
  const effectiveMode = mode ?? 'full-auto';
  if (effectiveMode === 'full-auto') return 'never';
  if (effectiveMode === 'ask') return 'untrusted';
  return 'on-request';
}

function mapSandboxPolicy(mode: AdapterRunContext['executionMode']): string {
  const effectiveMode = mode ?? 'full-auto';
  if (effectiveMode === 'plan') return 'read-only';
  if (effectiveMode === 'full-auto') return 'danger-full-access';
  // On Windows, Codex's workspace-write mode triggers repeated Windows sandbox
  // setup prompts and command approval loops; use danger-full-access while
  // relying on Phasor's approvalPolicy gate for interactive command approval.
  if (process.platform === 'win32') return 'danger-full-access';
  return 'workspace-write';
}

async function runCodexAppServer(
  ctx: AdapterRunContext,
  effectiveModel: string | null,
  unsetEnvKeys: string[]
): Promise<void> {
  if (ctx.signal.aborted) {
    throw new Error('Run cancelled by user');
  }

  let activeThreadId: string | null = null;
  let activeTurnId: string | null = null;
  let streamedMessage = false;
  let streamedThought = false;
  let sawRateLimit = false;
  let turnSettled = false;

  let resolveTurnRaw!: () => void;
  let rejectTurnRaw!: (err: Error) => void;
  const turnDone = new Promise<void>((resolve, reject) => {
    resolveTurnRaw = resolve;
    rejectTurnRaw = reject;
  });
  const resolveTurn = () => {
    if (turnSettled) return;
    turnSettled = true;
    resolveTurnRaw();
  };
  const rejectTurn = (err: Error) => {
    if (turnSettled) return;
    turnSettled = true;
    rejectTurnRaw(err);
  };

  const citationFilter = createCitationStreamFilter();

  const flushStreams = () => {
    citationFilter.flush();
    if (streamedThought && ctx.emitDelta) {
      ctx.emitDelta({ channel: 'thought', title: 'Codex Reasoning', delta: '', done: true });
      streamedThought = false;
    }
    if (streamedMessage && ctx.emitDelta) {
      ctx.emitDelta({ channel: 'message', title: 'Codex Response', delta: '', done: true });
      streamedMessage = false;
    }
  };

  const providerSetup = await prepareCodexProvider(ctx);

  let turnStarted = false;
  let client: JsonRpcStdioClient;
  try {
    const mcpConfigArgs = buildCodexMcpConfigArgs(ctx.mcpServers);
    client = new JsonRpcStdioClient({
      command: 'codex',
      args: [...mcpConfigArgs, ...providerSetup.configArgs, 'app-server'],
      cwd: ctx.cwd,
      envOverrides: providerSetup.envOverrides,
      unsetEnvKeys,
      label: 'Codex app-server',
      onNotification(method, params) {
        if (method === 'item/agentMessage/delta') {
          const rawDelta = typeof params.delta === 'string' ? params.delta : '';
          const delta = rawDelta ? citationFilter.push(rawDelta) : '';
          if (delta && ctx.emitDelta) {
            streamedMessage = true;
            ctx.emitDelta({ channel: 'message', title: 'Codex Response', delta });
          }
          return;
        }

        if (method === 'item/reasoning/summaryTextDelta' || method === 'item/reasoning/textDelta') {
          const delta = typeof params.delta === 'string' ? params.delta : '';
          if (delta && ctx.emitDelta) {
            streamedThought = true;
            ctx.emitDelta({ channel: 'thought', title: 'Codex Reasoning', delta });
          }
          return;
        }

        if (method === 'item/reasoning/summaryPartAdded') {
          if (streamedThought && ctx.emitDelta) {
            ctx.emitDelta({ channel: 'thought', title: 'Codex Reasoning', delta: '\n\n' });
          }
          return;
        }

        if (method === 'item/started') {
          const item = params.item as Record<string, unknown> | undefined;
          const itemType = String(item?.type ?? '');
          if (itemType === 'collabAgentToolCall' || itemType === 'collab_agent_tool_call') {
            flushStreams();
            const toolCallId = item?.id ? String(item.id) : undefined;
            const collabTool = String(item?.tool ?? 'spawn_agent');
            const isSpawnTool = collabTool === 'spawnAgent' || collabTool === 'spawn_agent';
            const toolName = isSpawnTool
              ? 'spawn_agent'
              : collabTool === 'sendInput' || collabTool === 'send_input'
                ? 'send_message'
                : collabTool === 'closeAgent' || collabTool === 'close_agent'
                  ? 'manage_subagents'
                  : collabTool === 'wait' ||
                      collabTool === 'waitAgent' ||
                      collabTool === 'wait_agent'
                    ? 'subagent_supervisor'
                    : 'subagent';
            const promptStr = typeof item?.prompt === 'string' ? item.prompt : '';
            const agentRole = String(
              item?.agentName ?? item?.agent_name ?? item?.nickname ?? item?.role ?? collabTool
            ).trim();
            const rawReceivers = item?.receiverThreadIds ?? item?.receiver_thread_ids;
            const receiverThreadIds = Array.isArray(rawReceivers)
              ? rawReceivers.filter(
                  (x): x is string => typeof x === 'string' && x.trim().length > 0
                )
              : [];
            ctx.emit({
              type: 'tool_call',
              title: isSpawnTool ? `Codex Subagent: ${agentRole}` : `Codex Tool: ${toolName}`,
              content: JSON.stringify(
                {
                  tool: collabTool,
                  role: agentRole,
                  prompt: promptStr.slice(0, 1200),
                  receiverThreadIds
                },
                null,
                2
              ),
              meta: {
                ...(toolCallId ? { toolCallId } : {}),
                toolName,
                ...(isSpawnTool
                  ? {
                      stepType: 'subagent',
                      subagentRole: agentRole,
                      subagentType: 'codex-subagent'
                    }
                  : {}),
                ...(receiverThreadIds.length > 0 ? { receiverThreadIds } : {}),
                acpKind: 'other'
              }
            });
            return;
          }
          if (itemType === 'webSearch' || itemType === 'web_search') {
            flushStreams();
            const toolCallId = item?.id ? String(item.id) : undefined;
            const query = String(item?.query ?? '').trim();
            ctx.emit({
              type: 'tool_call',
              title: `Codex Web Search: ${query || 'web'}`,
              content: JSON.stringify({ query }, null, 2),
              meta: {
                ...(toolCallId ? { toolCallId } : {}),
                toolName: 'web_search',
                acpKind: 'fetch'
              }
            });
            return;
          }
          if (isCodexImageGenItem(item)) {
            flushStreams();
            const toolCallId = item?.id ? String(item.id) : undefined;
            ctx.emit({
              type: 'tool_call',
              title: 'Codex Image Generation',
              content: JSON.stringify(
                { prompt: item?.prompt ?? item?.revisedPrompt ?? 'Generating image...' },
                null,
                2
              ),
              meta: {
                ...(toolCallId ? { toolCallId } : {}),
                toolName: 'image_generation',
                acpKind: 'other',
                mediaGenerating: 'image'
              }
            });
            return;
          }
          if (
            itemType === 'commandExecution' ||
            itemType === 'mcpToolCall' ||
            itemType === 'fileChange'
          ) {
            flushStreams();
            const toolCallId = item?.id ? String(item.id) : undefined;
            const toolName =
              itemType === 'commandExecution'
                ? 'run_command'
                : itemType === 'fileChange'
                  ? 'edit_file'
                  : String(item?.tool ?? item?.name ?? 'mcp');
            const locations =
              itemType === 'fileChange' ? extractCodexFileChangeLocations(item) : [];
            ctx.emit({
              type: 'tool_call',
              title:
                itemType === 'commandExecution'
                  ? `Codex Command: ${String(item?.command ?? 'exec')}`
                  : itemType === 'fileChange'
                    ? 'Codex File Edit'
                    : `Codex Tool: ${String(item?.tool ?? item?.name ?? 'mcp')}`,
              content: serializeToolPayloadSafely(toolName, item, 1200),
              ...(locations[0]?.path ? { filePath: locations[0].path } : {}),
              meta: {
                ...(toolCallId ? { toolCallId } : {}),
                toolName,
                ...(locations.length > 0 ? { locations } : {}),
                acpKind: normalizeAcpToolKind(
                  itemType === 'commandExecution'
                    ? 'execute'
                    : itemType === 'fileChange'
                      ? 'edit'
                      : null,
                  toolName
                )
              }
            });
          }
          return;
        }

        if (method === 'item/completed') {
          const item = params.item as Record<string, unknown> | undefined;
          const itemType = String(item?.type ?? '');
          if (itemType === 'agentMessage') {
            if (streamedMessage) {
              ctx.emitDelta?.({
                channel: 'message',
                title: 'Codex Response',
                delta: '',
                done: true
              });
              streamedMessage = false;
            } else if (typeof item?.text === 'string') {
              const cleaned = stripInternalCitationMarkers(item.text).trim();
              if (cleaned) {
                ctx.emit({ type: 'message', title: 'Codex Response', content: cleaned });
              }
            }
          } else if (isCodexImageGenItem(item) && item) {
            flushStreams();
            const toolCallId = item.id ? String(item.id) : undefined;
            const saved = saveCodexGeneratedImageFromItem(item);
            ctx.emit({
              type: 'tool_result',
              title: 'Codex Image Generation',
              content: JSON.stringify(
                {
                  status: item.status ?? 'completed',
                  ...(saved ? { filePath: saved.filePath, caption: saved.caption } : {})
                },
                null,
                2
              ),
              ...(saved ? { filePath: saved.filePath } : {}),
              meta: {
                ...(toolCallId ? { toolCallId } : {}),
                toolName: 'image_generation',
                acpKind: 'other'
              }
            });
            if (saved) {
              ctx.emit({
                type: 'message',
                title: 'Codex Response',
                content: `![${saved.caption}](${saved.filePath})`
              });
            }
          } else if (itemType === 'reasoning') {
            if (streamedThought) {
              ctx.emitDelta?.({
                channel: 'thought',
                title: 'Codex Reasoning',
                delta: '',
                done: true
              });
              streamedThought = false;
            } else {
              const collect = (val: unknown): string[] => {
                if (!Array.isArray(val)) return typeof val === 'string' && val.trim() ? [val] : [];
                return val
                  .map((part) =>
                    typeof part === 'string'
                      ? part
                      : part &&
                          typeof part === 'object' &&
                          typeof (part as { text?: unknown }).text === 'string'
                        ? String((part as { text: string }).text)
                        : ''
                  )
                  .filter((s) => s.trim().length > 0);
              };
              const parts = [...collect(item?.summary), ...collect(item?.content)];
              const text = parts.join('\n\n').trim();
              if (text) {
                ctx.emit({ type: 'thought', title: 'Codex Reasoning', content: text });
              }
            }
          } else if (itemType === 'collabAgentToolCall' || itemType === 'collab_agent_tool_call') {
            const toolCallId = item?.id ? String(item.id) : undefined;
            const collabTool = String(item?.tool ?? 'spawn_agent');
            const toolName =
              collabTool === 'spawnAgent' || collabTool === 'spawn_agent'
                ? 'spawn_agent'
                : collabTool === 'sendInput' || collabTool === 'send_input'
                  ? 'send_message'
                  : collabTool === 'closeAgent' || collabTool === 'close_agent'
                    ? 'manage_subagents'
                    : 'subagent';
            const agentsStates =
              item?.agentsStates ?? item?.agents_states ?? item?.receiverThreadIds ?? {};
            const rawReceivers = item?.receiverThreadIds ?? item?.receiver_thread_ids;
            const receiverThreadIds: string[] = Array.isArray(rawReceivers)
              ? rawReceivers.filter(
                  (x): x is string => typeof x === 'string' && x.trim().length > 0
                )
              : agentsStates && typeof agentsStates === 'object' && !Array.isArray(agentsStates)
                ? Object.keys(agentsStates as Record<string, unknown>)
                : [];
            ctx.emit({
              type: 'tool_result',
              title: `Codex Subagent Result (${String(item?.status ?? 'done')})`,
              content: JSON.stringify(
                {
                  status: item?.status ?? 'completed',
                  tool: collabTool,
                  receiverThreadIds,
                  agentsStates
                },
                null,
                2
              ).slice(0, 1800),
              meta: {
                ...(toolCallId ? { toolCallId } : {}),
                toolName,
                stepType: 'subagent',
                ...(receiverThreadIds.length > 0 ? { receiverThreadIds } : {}),
                acpKind: 'other'
              }
            });
          } else if (itemType === 'webSearch' || itemType === 'web_search') {
            const toolCallId = item?.id ? String(item.id) : undefined;
            ctx.emit({
              type: 'tool_result',
              title: 'Web Search Result',
              content: JSON.stringify(item?.action ?? item?.results ?? item, null, 2).slice(0, 900),
              meta: {
                ...(toolCallId ? { toolCallId } : {}),
                toolName: 'web_search',
                acpKind: 'fetch'
              }
            });
          } else if (itemType === 'commandExecution') {
            const toolCallId = item?.id ? String(item.id) : undefined;
            ctx.emit({
              type: 'tool_result',
              title: `Command Result (${String(item?.status ?? 'done')})`,
              content: String(item?.aggregatedOutput ?? item?.output ?? 'Completed').slice(0, 900),
              meta: {
                ...(toolCallId ? { toolCallId } : {}),
                toolName: 'run_command',
                acpKind: 'execute'
              }
            });
          } else if (itemType === 'fileChange') {
            const toolCallId = item?.id ? String(item.id) : undefined;
            const changes = Array.isArray(item?.changes) ? item.changes : [];
            const locations = extractCodexFileChangeLocations(item);
            ctx.emit({
              type: 'tool_result',
              title: `File Changes (${changes.length})`,
              content: JSON.stringify(changes, null, 2).slice(0, 900),
              ...(locations[0]?.path ? { filePath: locations[0].path } : {}),
              meta: {
                ...(toolCallId ? { toolCallId } : {}),
                toolName: 'edit_file',
                ...(locations.length > 0 ? { locations } : {}),
                acpKind: 'edit'
              }
            });
          } else if (itemType === 'mcpToolCall') {
            const toolCallId = item?.id ? String(item.id) : undefined;
            const toolName = String(item?.tool ?? item?.name ?? 'mcp');
            const status = String(item?.status ?? 'completed');
            const hasError = status === 'failed' || status === 'error' || Boolean(item?.error);
            const resultObj = item?.error ?? item?.result ?? { status };
            const resultText =
              typeof resultObj === 'string' ? resultObj : JSON.stringify(resultObj, null, 2);
            ctx.emit({
              type: 'tool_result',
              title: `Codex Tool Result: ${toolName}`,
              content: resultText.slice(0, 1400),
              meta: {
                ...(toolCallId ? { toolCallId } : {}),
                toolName,
                acpKind: normalizeAcpToolKind(null, toolName),
                hasError
              }
            });
          }
          return;
        }

        if (method === 'thread/tokenUsage/updated') {
          const usage = (params.tokenUsage as Record<string, unknown> | undefined) ?? params;
          const report = extractCodexUsageReport(usage);
          if (report) {
            ctx.onUsage?.(report);
          }
          return;
        }

        if (method === 'turn/completed') {
          flushStreams();
          const turn = params.turn as
            | { status?: string; error?: unknown; usage?: Record<string, unknown> }
            | undefined;
          const turnUsage = (turn?.usage ?? params.usage) as Record<string, unknown> | undefined;
          if (turnUsage) {
            const report = extractCodexUsageReport(turnUsage);
            if (report) {
              ctx.onUsage?.(report);
            }
          }
          if (turn?.status === 'failed') {
            const rawErr = turn.error;
            const msg =
              typeof rawErr === 'string' && rawErr.trim()
                ? rawErr.trim()
                : rawErr &&
                    typeof rawErr === 'object' &&
                    typeof (rawErr as { message?: unknown }).message === 'string' &&
                    (rawErr as { message: string }).message.trim()
                  ? (rawErr as { message: string }).message.trim()
                  : rawErr !== undefined && rawErr !== null
                    ? JSON.stringify(rawErr)
                    : 'Codex turn failed';
            if (isRateLimitText(msg)) {
              sawRateLimit = true;
              ctx.emit({ type: 'rate_limited', title: 'Codex Quota Limit', content: msg });
              resolveTurn();
              return;
            }
            rejectTurn(new Error(msg));
            return;
          }
          resolveTurn();
          return;
        }

        if (method === 'error') {
          const msg = String(
            (params.error as { message?: string } | undefined)?.message ??
              params.message ??
              JSON.stringify(params)
          );
          if (isRateLimitText(msg)) {
            sawRateLimit = true;
            ctx.emit({ type: 'rate_limited', title: 'Codex Quota Limit', content: msg });
          } else {
            ctx.emit({ type: 'thought', title: 'Codex Notice', content: msg });
          }
        }
      },
      async onServerRequest(_id, method, params) {
        const isCommandApproval =
          method === 'item/commandExecution/requestApproval' || method === 'execCommandApproval';
        const isFileApproval =
          method === 'item/fileChange/requestApproval' || method === 'applyPatchApproval';
        if (isCommandApproval || isFileApproval) {
          flushStreams();
          const isCmd = isCommandApproval;
          const toolName = isCmd ? 'codex:command' : 'codex:file_edit';
          const rawCmd = Array.isArray(params.command)
            ? params.command.join(' ')
            : String(params.command ?? params.callId ?? 'shell');
          const title = isCmd ? `Codex Command: ${rawCmd}` : 'Codex File Modification';
          const description = isCmd
            ? `Codex requests permission to execute command in ${String(params.cwd ?? ctx.cwd)}`
            : 'Codex requests permission to apply file changes in the workspace';

          const legacyFormat = method === 'execCommandApproval' || method === 'applyPatchApproval';
          if (ctx.requestApproval && (ctx.executionMode ?? 'full-auto') !== 'full-auto') {
            const options: ApprovalOption[] = [
              { optionId: 'accept', label: 'Allow Once', kind: 'allow_once' },
              { optionId: 'acceptForSession', label: 'Always Allow', kind: 'allow_always' },
              { optionId: 'decline', label: 'Reject', kind: 'reject_once' }
            ];
            const decision = await ctx.requestApproval({
              title,
              description,
              toolName,
              acpKind: isCmd ? 'execute' : 'edit',
              rawInput: params,
              options
            });
            if (!decision.approved) {
              return { decision: legacyFormat ? 'denied' : 'decline' };
            }
            if (legacyFormat) {
              return { decision: decision.rememberAlways ? 'approved_for_session' : 'approved' };
            }
            return { decision: decision.rememberAlways ? 'acceptForSession' : 'accept' };
          }
          return { decision: legacyFormat ? 'approved' : 'accept' };
        }

        return {};
      },
      onStderrLine(line) {
        if (isRateLimitText(line)) {
          sawRateLimit = true;
          ctx.emit({ type: 'rate_limited', title: 'Codex Quota Limit', content: line });
        }
      },
      onExit(code, err) {
        if (!turnSettled) {
          rejectTurn(
            err ??
              new Error(
                `Codex app-server exited unexpectedly before turn completion (code ${code ?? -1})`
              )
          );
        }
      }
    });
  } catch (err) {
    await providerSetup.close();
    throw err;
  }

  const onAbort = () => {
    if (activeThreadId && activeTurnId) {
      client.notify('turn/interrupt', { threadId: activeThreadId, turnId: activeTurnId });
      void client
        .request('turn/interrupt', { threadId: activeThreadId, turnId: activeTurnId })
        .catch(() => {});
    }
    rejectTurn(new Error('Run cancelled by user'));
    client.abort('Run cancelled by user');
    const closeTimer = setTimeout(() => {
      void client.close();
    }, 120);
    closeTimer.unref?.();
  };
  ctx.signal.addEventListener('abort', onAbort, { once: true });

  try {
    await client.request('initialize', {
      clientInfo: { name: 'phasor', title: 'Phasor Workbench', version: '0.1.0' }
    });
    client.notify('initialized', {});

    let threadRes: Record<string, unknown> | null = null;
    if (ctx.resumeSessionId) {
      threadRes = await client
        .request('thread/resume', {
          threadId: ctx.resumeSessionId,
          cwd: ctx.cwd,
          approvalPolicy: mapApprovalPolicy(ctx.executionMode),
          sandbox: mapSandboxPolicy(ctx.executionMode),
          ...(effectiveModel ? { model: effectiveModel } : {})
        })
        .catch(() => null);
    }

    if (!threadRes) {
      threadRes = await client.request('thread/start', {
        cwd: ctx.cwd,
        approvalPolicy: mapApprovalPolicy(ctx.executionMode),
        sandbox: mapSandboxPolicy(ctx.executionMode),
        ...(effectiveModel ? { model: effectiveModel } : {})
      });
    }

    const threadObj = (threadRes.thread as { id?: string } | undefined) ?? {};
    activeThreadId = String(threadObj.id ?? threadRes.threadId ?? '');
    if (!activeThreadId) {
      throw new Error('Codex app-server did not return a thread id');
    }
    ctx.onSessionId?.(activeThreadId);

    const codexEffort =
      ctx.reasoningEffort === 'max' || ctx.reasoningEffort === 'ultra'
        ? 'xhigh'
        : ctx.reasoningEffort;
    const turnRes = await client.request('turn/start', {
      threadId: activeThreadId,
      input: [{ type: 'text', text: ctx.prompt }],
      summary: 'detailed',
      ...(codexEffort ? { effort: codexEffort } : {})
    });
    turnStarted = true;
    const turnObj = (turnRes.turn as { id?: string } | undefined) ?? {};
    activeTurnId = typeof turnObj.id === 'string' ? turnObj.id : null;

    await turnDone;
    if (sawRateLimit) return;
  } catch (err) {
    if (turnStarted && err instanceof Error) {
      (err as Error & { codexTurnStarted?: boolean }).codexTurnStarted = true;
    }
    throw err;
  } finally {
    ctx.signal.removeEventListener('abort', onAbort);
    flushStreams();
    await client.close();
    await providerSetup.close();
  }
}

export function buildCodexExecFallbackArgs(params: {
  prompt: string;
  resumeSessionId?: string | null;
  effectiveModel?: string | null;
  reasoningEffort?: AdapterRunContext['reasoningEffort'];
  executionMode?: AdapterRunContext['executionMode'];
  mcpConfigArgs: string[];
  providerConfigArgs: string[];
}): string[] {
  const modelArgs = params.effectiveModel ? ['-m', params.effectiveModel] : [];
  const codexEffort =
    params.reasoningEffort === 'max' || params.reasoningEffort === 'ultra'
      ? 'xhigh'
      : params.reasoningEffort;
  const effortArgs = codexEffort
    ? ['-c', `model_reasoning_effort="${codexEffort}"`, '-c', 'model_reasoning_summary="detailed"']
    : ['-c', 'model_reasoning_summary="detailed"'];
  const effectiveMode = params.executionMode ?? 'full-auto';
  const sandboxArgs =
    effectiveMode === 'full-auto'
      ? ['--dangerously-bypass-approvals-and-sandbox']
      : effectiveMode === 'plan'
        ? ['-s', 'read-only']
        : process.platform === 'win32'
          ? ['-s', 'danger-full-access']
          : ['-s', 'workspace-write'];
  const resumePermArgs =
    effectiveMode === 'full-auto' ? ['--dangerously-bypass-approvals-and-sandbox'] : [];

  const sharedFlags = [
    '--json',
    '--skip-git-repo-check',
    ...params.mcpConfigArgs,
    ...params.providerConfigArgs,
    ...modelArgs,
    ...effortArgs
  ];
  return params.resumeSessionId
    ? [
        'exec',
        'resume',
        params.resumeSessionId,
        ...resumePermArgs,
        ...sharedFlags,
        '--',
        params.prompt
      ]
    : ['exec', ...sandboxArgs, ...sharedFlags, '--', params.prompt];
}

async function runCodexExecFallback(
  ctx: AdapterRunContext,
  effectiveModel: string | null,
  unsetEnvKeys: string[]
): Promise<void> {
  const providerSetup = await prepareCodexProvider(ctx);
  const mcpConfigArgs = buildCodexMcpConfigArgs(ctx.mcpServers);
  const args = buildCodexExecFallbackArgs({
    prompt: ctx.prompt,
    resumeSessionId: ctx.resumeSessionId,
    effectiveModel,
    reasoningEffort: ctx.reasoningEffort,
    executionMode: ctx.executionMode,
    mcpConfigArgs,
    providerConfigArgs: providerSetup.configArgs
  });

  let turnFailedMsg: string | null = null;

  let exitCode: number;
  try {
    exitCode = await spawnLineStream({
      command: 'codex',
      args,
      cwd: ctx.cwd,
      envOverrides: providerSetup.envOverrides,
      unsetEnvKeys,
      signal: ctx.signal,
      onStdoutLine(line) {
        const trimmed = line.trim();
        if (!trimmed) return;
        try {
          const obj = JSON.parse(trimmed) as Record<string, unknown>;
          if (typeof obj.thread_id === 'string' && obj.thread_id) {
            ctx.onSessionId?.(obj.thread_id);
          } else if (typeof obj.session_id === 'string' && obj.session_id) {
            ctx.onSessionId?.(obj.session_id);
          }
          const type = String(obj.type ?? '');
          const item = obj.item as Record<string, unknown> | undefined;
          if (type === 'item.completed' && item) {
            const itemType = String(item.type ?? '');
            if (itemType === 'agent_message' && typeof item.text === 'string') {
              const cleaned = stripInternalCitationMarkers(item.text).trim();
              if (cleaned) {
                ctx.emit({ type: 'message', title: 'Codex Response', content: cleaned });
              }
            } else if (isCodexImageGenItem(item)) {
              const saved = saveCodexGeneratedImageFromItem(item);
              if (saved) {
                ctx.emit({
                  type: 'message',
                  title: 'Codex Response',
                  content: `![${saved.caption}](${saved.filePath})`
                });
              }
            } else if (itemType === 'reasoning' && typeof item.text === 'string') {
              ctx.emit({ type: 'thought', title: 'Codex Reasoning', content: item.text });
            } else if (
              itemType === 'collab_agent_tool_call' ||
              itemType === 'collabAgentToolCall'
            ) {
              const collabTool = String(item.tool ?? 'spawn_agent');
              ctx.emit({
                type: 'tool_call',
                title: `Codex Subagent: ${collabTool}`,
                content: JSON.stringify(item, null, 2).slice(0, 1200),
                meta: {
                  toolName: 'spawn_agent',
                  stepType: 'subagent',
                  acpKind: 'other'
                }
              });
            } else if (itemType === 'command_execution') {
              ctx.emit({
                type: 'tool_call',
                title: `Command: ${String(item.command ?? 'exec')}`,
                content: String(item.aggregated_output ?? '')
              });
            } else if (itemType === 'error' && typeof item.message === 'string') {
              if (
                !/Code Mode is unavailable|Skill descriptions were shortened/i.test(item.message)
              ) {
                ctx.emit({ type: 'thought', title: 'Codex Notice', content: item.message });
              }
            }
          } else if (type === 'turn.failed') {
            const errObj = obj.error as { message?: string } | undefined;
            const msg = errObj?.message ?? String(obj.message ?? 'Codex turn failed');
            turnFailedMsg = msg;
            ctx.emit({
              type: isRateLimitText(msg) ? 'rate_limited' : 'error',
              title: 'Codex Turn Failed',
              content: msg
            });
          } else if (type === 'error') {
            const msg = String(obj.message ?? trimmed);
            ctx.emit({
              type: isRateLimitText(msg) ? 'rate_limited' : 'error',
              title: 'Codex Event',
              content: msg
            });
          }
        } catch {
          ctx.emit({ type: 'message', title: 'Codex Output', content: trimmed });
        }
      },
      onStderrLine(line) {
        const trimmed = line.trim();
        if (!trimmed) return;
        if (isRateLimitText(trimmed)) {
          ctx.emit({ type: 'rate_limited', title: 'Quota / Rate Limit', content: trimmed });
        } else {
          ctx.emit({ type: 'thought', title: 'Codex Stderr', content: trimmed });
        }
      }
    });
  } finally {
    await providerSetup.close();
  }

  if (exitCode !== 0 && !ctx.signal.aborted) {
    throw new Error(turnFailedMsg ?? `Codex CLI exited with code ${exitCode}`);
  }
}

export const codexAdapter: AgentAdapter = {
  id: 'codex',
  label: 'Codex CLI',
  mode: 'cli',
  transport: 'jsonrpc',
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
  commandName: 'codex',
  defaultModel: 'gpt-6.2-sol',
  models: [
    {
      id: 'gpt-6.2-sol',
      label: 'GPT-6.2-Sol',
      isDefault: true,
      supportedEfforts: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra']
    },
    {
      id: 'gpt-6.2-astra',
      label: 'GPT-6.2-Astra',
      isDefault: false,
      supportedEfforts: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra']
    },
    {
      id: 'gpt-6.1-terra',
      label: 'GPT-6.1 Terra',
      isDefault: false,
      supportedEfforts: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra']
    },
    {
      id: 'gpt-6.1-sol',
      label: 'GPT-6.1-Sol',
      isDefault: false,
      supportedEfforts: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra']
    },
    {
      id: 'gpt-6-astra',
      label: 'GPT-6-Astra',
      isDefault: false,
      supportedEfforts: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra']
    },
    {
      id: 'gpt-6-sol',
      label: 'GPT-6-Sol',
      isDefault: false,
      supportedEfforts: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra']
    },
    {
      id: 'gpt-6-luna',
      label: 'GPT-6-Luna',
      isDefault: false,
      supportedEfforts: ['low', 'medium', 'high', 'xhigh', 'max']
    },
    {
      id: 'gpt-5.6-luna',
      label: 'GPT-5.6-Luna',
      isDefault: false,
      supportedEfforts: ['low', 'medium', 'high', 'xhigh', 'max']
    }
  ],
  async run(ctx) {
    const effectiveModel =
      ctx.model ||
      ctx.providerConfig?.defaultModelId ||
      ctx.providerConfig?.models[0]?.id ||
      getCachedDefaultModel('codex');
    if (ctx.providerConfig?.protocol === 'anthropic') {
      throw new Error(
        `Codex CLI 仅支持 OpenAI Responses 协议接口，不支持 Anthropic Messages 协议服务商（${ctx.providerConfig.name}）。请切换为 Claude Code / Pi CLI / OpenCode 使用该服务商，或将该服务商改为 OpenAI 兼容协议地址。`
      );
    }
    const unsetEnvKeys = ctx.providerConfig
      ? []
      : CODEX_CONFLICTING_HOST_ENV_KEYS.filter((key) => ctx.envOverrides[key] === undefined);
    if (ctx.preferredTransport === 'acp') {
      const acpBridge = process.env.PHASOR_CODEX_ACP_CMD || resolveCommand('codex-acp');
      if (acpBridge) {
        try {
          const acpEnvOverrides = ctx.providerConfig
            ? {
                ...ctx.envOverrides,
                OPENAI_BASE_URL: normalizeOpenAiBaseUrl(ctx.providerConfig.baseUrl),
                OPENAI_API_KEY: ctx.providerConfig.apiKey,
                CODEX_API_KEY: ctx.providerConfig.apiKey
              }
            : ctx.envOverrides;
          await runAcpSession({
            command: acpBridge,
            args: [],
            agentLabel: 'Codex CLI',
            resolvedModel: effectiveModel ?? null,
            unsetEnvKeys,
            ctx: { ...ctx, envOverrides: acpEnvOverrides }
          });
          return;
        } catch (err) {
          if (ctx.signal.aborted || ctx.autoAcpFallback === false) {
            throw err;
          }
          ctx.emit({
            type: 'thought',
            title: 'Codex ACP Fallback',
            content: `External codex-acp bridge unavailable (${err instanceof Error ? err.message : String(err)}), switching to built-in ACP event translator.`
          });
        }
      }
    }
    ctx.onTransportUsed?.('jsonrpc');
    try {
      await runCodexAppServer(ctx, effectiveModel, unsetEnvKeys);
    } catch (err) {
      if (ctx.signal.aborted) throw err;
      const errMsg = err instanceof Error ? err.message : String(err);
      if (isRateLimitText(errMsg)) {
        ctx.emit({ type: 'rate_limited', title: 'Codex Quota Limit', content: errMsg });
        return;
      }
      // Never re-run via exec fallback once a turn already started (non-idempotent edits/delegations)
      if (
        err instanceof Error &&
        (err as Error & { codexTurnStarted?: boolean }).codexTurnStarted
      ) {
        throw err;
      }
      ctx.emit({
        type: 'thought',
        title: 'Codex Fallback -> exec --json',
        content: `codex app-server unavailable (${errMsg}). Falling back to codex exec --json.`
      });
      ctx.onTransportUsed?.('stream-json');
      await runCodexExecFallback(ctx, effectiveModel, unsetEnvKeys);
    }
  }
};
