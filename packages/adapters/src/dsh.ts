import { normalizeAcpToolKind } from './acp-registry.js';
import { ensureManagedDshRunner } from './lifecycle.js';
import { isRateLimitText, spawnLineStream } from './process-helper.js';
import { runAcpSession } from './transports/acp.js';
import type { AgentAdapter } from './types.js';

export const dshAdapter: AgentAdapter = {
  id: 'dsh',
  label: 'DeepSeek Harness',
  mode: 'cli',
  transport: 'acp',
  tier: 'primary',
  acpProtocolMode: 'native_acp',
  acpCommandArgs: ['--acp'],
  capabilities: {
    supportsEffort: false,
    supportsMode: false,
    supportsResume: false,
    supportsFork: false,
    supportsApproval: false,
    supportsAcpFallback: true,
    supportedTransports: ['acp', 'native']
  },
  commandName: 'dsh',
  defaultModel: 'deepseek-v4-pro',
  models: [
    { id: 'deepseek-v4-pro', label: 'DeepSeek V4 Pro', isDefault: true, supportedEfforts: [] },
    {
      id: 'deepseek-v4.1-flash',
      label: 'DeepSeek V4.1 Flash',
      isDefault: false,
      supportedEfforts: []
    }
  ],
  async run(ctx) {
    if (!process.env.PHASOR_DSH_CMD) {
      ensureManagedDshRunner();
    }
    const cmd = process.env.PHASOR_DSH_CMD || 'dsh';
    const effectiveModel =
      ctx.model || ctx.providerConfig?.defaultModelId || ctx.providerConfig?.models[0]?.id || null;
    const envOverrides = ctx.providerConfig
      ? {
          ...ctx.envOverrides,
          DEEPSEEK_API_KEY: ctx.providerConfig.apiKey,
          OPENAI_API_KEY: ctx.providerConfig.apiKey,
          DEEPSEEK_API_PROTOCOL: ctx.providerConfig.protocol,
          ...(ctx.providerConfig.baseUrl
            ? {
                DEEPSEEK_BASE_URL: ctx.providerConfig.baseUrl,
                OPENAI_BASE_URL: ctx.providerConfig.baseUrl
              }
            : {})
        }
      : ctx.envOverrides;
    const wantNative = ctx.preferredTransport === 'native';

    if (!wantNative) {
      try {
        await runAcpSession({
          command: cmd,
          args: ['--acp'],
          agentLabel: 'DeepSeek Harness',
          resolvedModel: effectiveModel ?? 'deepseek-v4-pro',
          ctx: { ...ctx, envOverrides }
        });
        return;
      } catch (err) {
        if (ctx.signal.aborted || ctx.autoAcpFallback === false) {
          throw err;
        }
        ctx.emit({
          type: 'thought',
          title: 'DSH Transport Fallback',
          content: `ACP channel unavailable (${err instanceof Error ? err.message : String(err)}), falling back to stream-json.`
        });
      }
    }

    ctx.onTransportUsed?.('stream-json');
    const args = ['-p', ctx.prompt, '--output-format', 'stream-json'];
    if (effectiveModel) {
      args.push('--model', effectiveModel);
    }
    const exitCode = await spawnLineStream({
      command: cmd,
      args,
      cwd: ctx.cwd,
      envOverrides,
      signal: ctx.signal,
      onStdoutLine(line) {
        const trimmed = line.trim();
        if (!trimmed) return;
        try {
          const obj = JSON.parse(trimmed) as Record<string, unknown>;
          const type = String(obj.type ?? '');
          if (type === 'thought' || type === 'reasoning') {
            ctx.emit({
              type: 'thought',
              title: 'DSH Reasoning',
              content: String(obj.content ?? obj.text ?? trimmed)
            });
          } else if (type === 'tool_call') {
            const toolName = String(obj.name ?? 'tool');
            ctx.emit({
              type: 'tool_call',
              title: `DSH Tool: ${toolName}`,
              content: JSON.stringify(obj.input ?? obj.args ?? {}, null, 2),
              meta: {
                toolName,
                acpKind: normalizeAcpToolKind(null, toolName)
              }
            });
          } else if (type === 'message' || type === 'result') {
            ctx.emit({
              type: 'message',
              title: 'DSH Response',
              content: String(obj.content ?? obj.result ?? obj.text ?? trimmed)
            });
          } else {
            ctx.emit({ type: 'message', title: 'DSH Output', content: trimmed });
          }
        } catch {
          ctx.emit({ type: 'message', title: 'DSH Output', content: trimmed });
        }
      },
      onStderrLine(line) {
        const trimmed = line.trim();
        if (!trimmed) return;
        if (isRateLimitText(trimmed)) {
          ctx.emit({ type: 'rate_limited', title: 'DSH Quota Limit', content: trimmed });
        } else {
          ctx.emit({ type: 'thought', title: 'DSH Stderr', content: trimmed });
        }
      }
    });

    if (exitCode !== 0 && !ctx.signal.aborted) {
      throw new Error(`DSH exited with code ${exitCode}`);
    }
  }
};
