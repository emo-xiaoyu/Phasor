import { spawn } from 'node:child_process';
import readline from 'node:readline';
import type { ApprovalOption } from '@phasor/protocol';
import { normalizeAcpToolKind } from './acp-registry.js';
import { buildSubprocessEnv, isRateLimitText, killChildProcessTree, resolveCommand, resolveSpawnTarget } from './process-helper.js';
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
    { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', isDefault: true, supportedEfforts: ['low', 'medium', 'high', 'max'] },
    { id: 'claude-opus-5-5', label: 'Claude Opus 5.5', isDefault: false, supportedEfforts: ['low', 'medium', 'high', 'max'] },
    { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', isDefault: false, supportedEfforts: ['low', 'medium', 'high', 'max'] },
    { id: 'claude-opus-5', label: 'Claude Opus 5', isDefault: false, supportedEfforts: ['low', 'medium', 'high', 'max'] },
    { id: 'claude-sonnet-5', label: 'Claude Sonnet 5', isDefault: false, supportedEfforts: ['low', 'medium', 'high', 'max'] },
    { id: 'claude-opus-4-8', label: 'Claude Opus 4.8', isDefault: false, supportedEfforts: ['low', 'medium', 'high', 'max'] },
    { id: 'claude-sonnet-4-6', label: 'Claude Sonnet 4.6', isDefault: false, supportedEfforts: ['low', 'medium', 'high', 'max'] }
  ],
  async run(ctx) {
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
            resolvedModel: ctx.model ?? null,
            ctx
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
      ctx.executionMode === 'full-auto'
        ? 'bypassPermissions'
        : ctx.executionMode === 'plan'
          ? 'plan'
          : ctx.executionMode === 'ask'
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
    if (ctx.model) {
      args.push('--model', ctx.model);
    }
    if (ctx.resumeSessionId) {
      args.push('--resume', ctx.resumeSessionId);
    }

    const target = resolveSpawnTarget('claude', args);
    const child = spawn(target.command, target.args, {
      cwd: ctx.cwd,
      env: buildSubprocessEnv({
        ...ctx.envOverrides,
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
      }),
      shell: target.shell,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe']
    });

    let sawOutput = false;
    let streamedMessage = false;
    let streamedThought = false;
    let turnFinished = false;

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

      // Bidirectional permission control request
      if (eventType === 'control_request') {
        flushStreams();
        const requestId = String(obj.request_id ?? '');
        const req = (obj.request as Record<string, unknown> | undefined) ?? {};
        const toolName = String(req.tool_name ?? req.subtype ?? 'tool');
        const input = req.input ?? req;

        if (ctx.requestApproval && ctx.executionMode !== 'full-auto') {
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
        const ev = obj.event as {
          type?: string;
          delta?: { type?: string; text?: string; thinking?: string };
        } | undefined;
        if (ev?.delta?.type === 'text_delta' && ev.delta.text && ctx.emitDelta) {
          streamedMessage = true;
          ctx.emitDelta({ channel: 'message', title: 'Claude Response', delta: ev.delta.text });
        } else if (ev?.delta?.type === 'thinking_delta' && ev.delta.thinking && ctx.emitDelta) {
          streamedThought = true;
          ctx.emitDelta({ channel: 'thought', title: 'Claude Thinking', delta: ev.delta.thinking });
        }
        return;
      }

      if (eventType === 'assistant') {
        const msg = obj.message as {
          content?: Array<{ id?: string; type?: string; text?: string; thinking?: string; name?: string; input?: unknown }>;
        } | undefined;
        for (const block of msg?.content ?? []) {
          if (block.type === 'thinking' && block.thinking) {
            if (streamedThought) {
              ctx.emitDelta?.({ channel: 'thought', title: 'Claude Thinking', delta: '', done: true });
              streamedThought = false;
            } else {
              ctx.emit({ type: 'thought', title: 'Claude Thinking', content: block.thinking });
            }
          } else if (block.type === 'text' && block.text) {
            if (streamedMessage) {
              ctx.emitDelta?.({ channel: 'message', title: 'Claude Response', delta: '', done: true });
              streamedMessage = false;
            } else {
              ctx.emit({ type: 'message', title: 'Claude Response', content: block.text });
            }
          } else if (block.type === 'tool_use') {
            flushStreams();
            const toolName = block.name ?? 'unknown';
            ctx.emit({
              type: 'tool_call',
              title: `Claude Tool: ${toolName}`,
              content: JSON.stringify(block.input ?? {}, null, 2).slice(0, 900),
              meta: {
                ...(block.id ? { toolCallId: block.id } : {}),
                toolName,
                acpKind: normalizeAcpToolKind(null, toolName)
              }
            });
          }
        }
        return;
      }

      if (eventType === 'user') {
        const msg = obj.message as { content?: Array<{ tool_use_id?: string; type?: string; content?: unknown; is_error?: boolean }> } | undefined;
        for (const block of msg?.content ?? []) {
          if (block.type === 'tool_result') {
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
                hasError: Boolean(block.is_error)
              }
            });
          }
        }
        return;
      }

      if (eventType === 'result') {
        flushStreams();
        turnFinished = true;
        const usage = obj.usage as { input_tokens?: number; output_tokens?: number } | undefined;
        if (usage) {
          const inTok = typeof usage.input_tokens === 'number' ? usage.input_tokens : null;
          const outTok = typeof usage.output_tokens === 'number' ? usage.output_tokens : null;
          if (inTok !== null || outTok !== null) {
            ctx.onUsage?.({ inputTokens: inTok, outputTokens: outTok });
          }
        }
        if (obj.is_error && typeof obj.result === 'string') {
          ctx.emit({
            type: isRateLimitText(obj.result) ? 'rate_limited' : 'error',
            title: 'Claude Error',
            content: obj.result
          });
        } else if (typeof obj.result === 'string' && obj.result.trim() && !sawOutput) {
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

    const exitCode = await new Promise<number>((resolve, reject) => {
      child.on('error', reject);
      child.on('close', (code) => resolve(code ?? 0));
    });

    ctx.signal.removeEventListener('abort', onAbort);
    flushStreams();

    if (exitCode !== 0 && !turnFinished && !ctx.signal.aborted) {
      throw new Error(`Claude CLI exited with code ${exitCode}${sawOutput ? '' : ' (no output)'}`);
    }
  }
};
