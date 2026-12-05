import { spawn } from 'node:child_process';
import readline from 'node:readline';
import type { ApprovalOption } from '@phasor/protocol';
import { buildSubprocessEnv, isRateLimitText, killChildProcessTree, resolveSpawnTarget } from '../process-helper.js';
import type { AdapterRunContext } from '../types.js';

interface JsonRpcResponse {
  jsonrpc?: string;
  id?: number | string;
  result?: Record<string, unknown>;
  error?: { code?: number; message?: string; data?: unknown };
  method?: string;
  params?: Record<string, unknown>;
}

export interface AcpRunOptions {
  command: string;
  args: string[];
  agentLabel: string;
  resolvedModel?: string | null;
  baseModel?: string | null;
  ctx: AdapterRunContext;
}

/**
 * Lightweight Agent Client Protocol (ACP) JSON-RPC 2.0 client over stdio.
 * Handles initialize -> session/new -> session/prompt and streams session/update notifications.
 */
export async function runAcpSession(options: AcpRunOptions): Promise<void> {
  const { command, args, agentLabel, ctx } = options;
  const target = resolveSpawnTarget(command, args);

  const child = spawn(target.command, target.args, {
    cwd: ctx.cwd,
    env: buildSubprocessEnv(ctx.envOverrides),
    shell: target.shell,
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe']
  });

  let nextId = 1;
  const pending = new Map<
    number,
    { resolve: (value: Record<string, unknown>) => void; reject: (err: Error) => void }
  >();

  let messageBuffer = '';
  let thoughtBuffer = '';
  let streamedMessage = false;
  let streamedThought = false;
  let peakUsedTokens = 0;
  const toolCallsById = new Map<
    string,
    { name: string; kind: string; title: string; locations: unknown[] }
  >();

  const flushBuffers = () => {
    if (ctx.emitDelta) {
      if (streamedThought) {
        ctx.emitDelta({ channel: 'thought', title: `${agentLabel} Reasoning`, delta: '', done: true });
        streamedThought = false;
      }
      if (streamedMessage) {
        ctx.emitDelta({ channel: 'message', title: `${agentLabel} Response`, delta: '', done: true });
        streamedMessage = false;
      }
    }
    if (thoughtBuffer.trim()) {
      ctx.emit({
        type: 'thought',
        title: `${agentLabel} Reasoning`,
        content: thoughtBuffer.trim()
      });
      thoughtBuffer = '';
    }
    if (messageBuffer.trim()) {
      ctx.emit({
        type: 'message',
        title: `${agentLabel} Response`,
        content: messageBuffer.trim()
      });
      messageBuffer = '';
    }
  };

  const sendMessage = (payload: Record<string, unknown>) => {
    if (child.stdin.destroyed) return;
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...payload })}\n`);
  };

  const sendRequest = (method: string, params: Record<string, unknown>): Promise<Record<string, unknown>> => {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      sendMessage({ id, method, params });
    });
  };

  let activeSessionId: string | null = null;

  const onAbort = () => {
    try {
      if (activeSessionId) {
        sendMessage({ method: 'session/cancel', params: { sessionId: activeSessionId } });
      }
      setTimeout(() => {
        killChildProcessTree(child);
      }, 250).unref?.();
    } catch {
      // Ignore cancel errors
    }
  };
  ctx.signal.addEventListener('abort', onAbort, { once: true });

  const outRl = readline.createInterface({ input: child.stdout });
  outRl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;

    let msg: JsonRpcResponse;
    try {
      msg = JSON.parse(trimmed) as JsonRpcResponse;
    } catch {
      return;
    }

    // Response to our outgoing JSON-RPC request
    if (msg.id !== undefined && !msg.method) {
      const waiter = pending.get(Number(msg.id));
      if (!waiter) return;
      pending.delete(Number(msg.id));
      if (msg.error) {
        const errMsg = msg.error.message ?? JSON.stringify(msg.error);
        if (isRateLimitText(errMsg)) {
          ctx.emit({ type: 'rate_limited', title: `${agentLabel} Rate Limit`, content: errMsg });
        }
        waiter.reject(new Error(errMsg));
      } else {
        waiter.resolve(msg.result ?? {});
      }
      return;
    }

    // Incoming server request (e.g. permission approval)
    if (msg.id !== undefined && msg.method) {
      if (msg.method === 'session/request_permission') {
        const rawOpts = (msg.params?.options as Array<{ optionId?: string; name?: string; kind?: string }> | undefined) ?? [];
        const mappedOptions: ApprovalOption[] = rawOpts.map((o, idx) => {
          const kind =
            o.kind === 'allow_always' || o.kind === 'reject_once' || o.kind === 'reject_always'
              ? o.kind
              : 'allow_once';
          return {
            optionId: o.optionId ?? `opt-${idx}`,
            label: o.name ?? o.kind ?? 'Allow',
            kind
          };
        });

        const toolCall = msg.params?.toolCall as { title?: string; toolCallId?: string; rawInput?: unknown } | undefined;
        const toolName = String(toolCall?.title ?? toolCall?.toolCallId ?? 'tool');

        if (ctx.requestApproval && ctx.executionMode !== 'full-auto') {
          void ctx
            .requestApproval({
              title: `${agentLabel}: ${toolName}`,
              description: `Permission requested by ${agentLabel} to run ${toolName}`,
              toolName,
              rawInput: toolCall?.rawInput ?? msg.params,
              options: mappedOptions
            })
            .then((res) => {
              const fallbackAllow = mappedOptions.find((o) => o.kind === 'allow_once' || o.kind === 'allow_always');
              const selectedId = res.optionId ?? fallbackAllow?.optionId;
              sendMessage({
                id: msg.id,
                result: {
                  outcome:
                    res.approved && selectedId
                      ? { outcome: 'selected', optionId: selectedId }
                      : { outcome: 'cancelled' }
                }
              });
            })
            .catch(() => {
              sendMessage({
                id: msg.id,
                result: { outcome: { outcome: 'cancelled' } }
              });
            });
        } else {
          const allowOpt =
            mappedOptions.find((o) => o.kind === 'allow_once' || o.kind === 'allow_always') ?? mappedOptions[0];
          ctx.emit({
            type: 'thought',
            title: `${agentLabel} Permission`,
            content: `Auto-approved tool permission (${allowOpt?.optionId ?? 'default'})`
          });
          sendMessage({
            id: msg.id,
            result: {
              outcome: allowOpt?.optionId
                ? { outcome: 'selected', optionId: allowOpt.optionId }
                : { outcome: 'cancelled' }
            }
          });
        }
      } else {
        sendMessage({
          id: msg.id,
          error: { code: -32601, message: `Unsupported client method: ${msg.method}` }
        });
      }
      return;
    }

    // Incoming notification: session/update
    if (msg.method === 'session/update' && msg.params) {
      const update = (msg.params.update as Record<string, unknown> | undefined) ?? msg.params;
      const kind = String(update.sessionUpdate ?? update.type ?? '');
      const contentObj = update.content as { text?: string } | undefined;
      const text = typeof contentObj?.text === 'string' ? contentObj.text : '';

      if (kind === 'agent_message_chunk' && text) {
        if (ctx.emitDelta) {
          streamedMessage = true;
          ctx.emitDelta({ channel: 'message', title: `${agentLabel} Response`, delta: text });
        } else {
          messageBuffer += text;
        }
      } else if (kind === 'agent_thought_chunk' && text) {
        if (ctx.emitDelta) {
          streamedThought = true;
          ctx.emitDelta({ channel: 'thought', title: `${agentLabel} Reasoning`, delta: text });
        } else {
          thoughtBuffer += text;
        }
      } else if (kind === 'tool_call') {
        flushBuffers();
        const toolCallId = String(update.toolCallId ?? '');
        const toolName = String(update.name ?? update.title ?? toolCallId ?? 'tool');
        const acpKind = String(update.kind ?? '');
        const displayTitle = String(update.title ?? '');
        const locations = Array.isArray(update.locations) ? update.locations : [];
        const payload = update.args ?? update.rawInput ?? update;
        if (toolCallId) {
          toolCallsById.set(toolCallId, {
            name: toolName,
            kind: acpKind,
            title: displayTitle,
            locations
          });
        }
        ctx.emit({
          type: 'tool_call',
          title: `${agentLabel} Tool: ${toolName}`,
          content: JSON.stringify(payload, null, 2).slice(0, 3000),
          meta: {
            ...(toolCallId ? { toolCallId } : {}),
            toolName,
            ...(acpKind ? { acpKind } : {}),
            ...(displayTitle ? { displayTitle } : {}),
            locations
          }
        });
      } else if (kind === 'tool_call_update') {
        const toolCallId = String(update.toolCallId ?? '');
        const status = String(update.status ?? '');
        const prev = toolCallId ? toolCallsById.get(toolCallId) : undefined;
        if (status === 'completed' || status === 'failed' || status === 'error') {
          const toolName = String(update.name ?? prev?.name ?? update.title ?? prev?.title ?? 'tool');
          const acpKind = String(update.kind ?? prev?.kind ?? '');
          const displayTitle = String(update.title ?? prev?.title ?? '');
          const locations = Array.isArray(update.locations)
            ? update.locations
            : (prev?.locations ?? []);
          ctx.emit({
            type: 'tool_result',
            title: `${agentLabel} Result (${status})`,
            content: JSON.stringify(
              { output: update.rawOutput ?? update.content ?? status },
              null,
              2
            ).slice(0, 2400),
            meta: {
              ...(toolCallId ? { toolCallId } : {}),
              toolName,
              ...(acpKind ? { acpKind } : {}),
              ...(displayTitle ? { displayTitle } : {}),
              locations,
              hasError: status !== 'completed'
            }
          });
        }
      } else if (kind === 'usage_update') {
        const used = typeof update.used === 'number' ? update.used : null;
        const size = typeof update.size === 'number' ? update.size : null;
        if (used !== null && used > 0) {
          peakUsedTokens = Math.max(peakUsedTokens, used);
          ctx.onUsage?.({
            contextUsedTokens: used,
            contextWindowSize: size,
            inputTokens: peakUsedTokens
          });
        }
      } else if (kind === 'session_info_update') {
        if (typeof update.title === 'string' && update.title.trim()) {
          ctx.onSessionTitle?.(update.title.trim());
        }
      } else if (kind === 'plan' && Array.isArray(update.entries)) {
        const summary = (update.entries as Array<{ content?: string; status?: string }>)
          .map((e) => `- [${e.status ?? 'pending'}] ${e.content ?? ''}`)
          .join('\n');
        ctx.emit({ type: 'thought', title: `${agentLabel} Plan`, content: summary });
      }
    }
  });

  const errRl = readline.createInterface({ input: child.stderr });
  errRl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    if (isRateLimitText(trimmed)) {
      ctx.emit({ type: 'rate_limited', title: `${agentLabel} Rate Limit`, content: trimmed });
    }
  });

  const exitPromise = new Promise<number>((resolve, reject) => {
    child.on('error', reject);
    child.on('close', (code) => {
      for (const [, waiter] of pending) {
        waiter.reject(new Error(`${agentLabel} ACP process closed unexpectedly (code ${code ?? -1})`));
      }
      pending.clear();
      resolve(code ?? 0);
    });
  });

  try {
    ctx.onTransportUsed?.('acp');

    const initRes = await sendRequest('initialize', {
      protocolVersion: 1,
      clientCapabilities: {
        fs: { readTextFile: false, writeTextFile: false },
        terminal: false
      },
      clientInfo: { name: 'phasor', version: '0.1.0' }
    });

    const agentCaps = (initRes.agentCapabilities as { loadSession?: boolean } | undefined) ?? {};
    let sessionId = '';

    if (ctx.resumeSessionId && agentCaps.loadSession !== false) {
      const loaded = await sendRequest('session/load', {
        sessionId: ctx.resumeSessionId,
        cwd: ctx.cwd,
        mcpServers: []
      }).catch(() => null);
      if (loaded) {
        sessionId = String(loaded.sessionId ?? ctx.resumeSessionId);
      }
    }

    if (!sessionId) {
      const sessionRes = await sendRequest('session/new', {
        cwd: ctx.cwd,
        mcpServers: []
      });
      sessionId = String(sessionRes.sessionId ?? '');
    }

    if (!sessionId) {
      throw new Error(`${agentLabel} ACP did not return a sessionId`);
    }
    activeSessionId = sessionId;
    ctx.onSessionId?.(sessionId);

    const modelToSet = options.resolvedModel ?? ctx.model;
    if (modelToSet) {
      await sendRequest('session/set_model', {
        sessionId,
        modelId: modelToSet
      }).catch(() =>
        sendRequest('session/set_config_option', {
          sessionId,
          configId: 'model',
          value: options.baseModel ?? modelToSet
        }).catch(() => {
          // Ignore if the ACP server does not support dynamic model switching
        })
      );
    }

    if (ctx.reasoningEffort) {
      const mappedEffort =
        ctx.reasoningEffort === 'ultra' || ctx.reasoningEffort === 'max'
          ? 'xhigh'
          : ctx.reasoningEffort;
      await sendRequest('session/set_config_option', {
        sessionId,
        configId: 'thought_level',
        value: mappedEffort
      }).catch(() => {});
    }

    if (ctx.executionMode) {
      const mappedMode =
        ctx.executionMode === 'full-auto'
          ? 'auto'
          : ctx.executionMode === 'plan'
            ? 'plan'
            : ctx.executionMode === 'ask'
              ? 'default'
              : 'accept-edits';
      await sendRequest('session/set_config_option', {
        sessionId,
        configId: 'mode',
        value: mappedMode
      }).catch(() => {});
    }

    const promptRes = await sendRequest('session/prompt', {
      sessionId,
      prompt: [{ type: 'text', text: ctx.prompt }]
    });

    const usageObj = promptRes?.usage as Record<string, unknown> | undefined;
    if (usageObj) {
      const inTok =
        typeof usageObj.inputTokens === 'number'
          ? usageObj.inputTokens
          : typeof usageObj.input_tokens === 'number'
            ? usageObj.input_tokens
            : null;
      const outTok =
        typeof usageObj.outputTokens === 'number'
          ? usageObj.outputTokens
          : typeof usageObj.output_tokens === 'number'
            ? usageObj.output_tokens
            : null;
      if (inTok !== null || outTok !== null) {
        ctx.onUsage?.({ inputTokens: inTok, outputTokens: outTok });
      }
    }

    flushBuffers();
  } finally {
    ctx.signal.removeEventListener('abort', onAbort);
    try {
      child.stdin.end();
      child.kill('SIGTERM');
    } catch {
      // Ignore shutdown error
    }
    await exitPromise.catch(() => 0);
  }
}
