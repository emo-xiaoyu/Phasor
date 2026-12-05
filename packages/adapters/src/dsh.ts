import { isRateLimitText, spawnLineStream } from './process-helper.js';
import type { AgentAdapter } from './types.js';

export const dshAdapter: AgentAdapter = {
  id: 'dsh',
  label: 'DeepSeek Harness',
  mode: 'cli',
  transport: 'stream-json',
  tier: 'primary',
  capabilities: {
    supportsEffort: false,
    supportsMode: false,
    supportsResume: false,
    supportsFork: false,
    supportsApproval: false,
    supportsAcpFallback: false,
    supportedTransports: ['native']
  },
  commandName: 'dsh',
  defaultModel: 'deepseek-v4-pro',
  models: [
    { id: 'deepseek-v4-pro', label: 'DeepSeek V4 Pro', isDefault: true, supportedEfforts: [] },
    { id: 'deepseek-v4.1-flash', label: 'DeepSeek V4.1 Flash', isDefault: false, supportedEfforts: [] }
  ],
  async run(ctx) {
    const cmd = process.env.PHASOR_DSH_CMD || 'dsh';
    const effectiveModel =
      ctx.model ||
      ctx.providerConfig?.defaultModelId ||
      ctx.providerConfig?.models[0]?.id ||
      null;
    const args = ['-p', ctx.prompt, '--output-format', 'stream-json'];
    if (effectiveModel) {
      args.push('--model', effectiveModel);
    }
    const envOverrides = ctx.providerConfig
      ? {
          ...ctx.envOverrides,
          DEEPSEEK_API_KEY: ctx.providerConfig.apiKey,
          ...(ctx.providerConfig.baseUrl ? { DEEPSEEK_BASE_URL: ctx.providerConfig.baseUrl } : {})
        }
      : ctx.envOverrides;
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
            ctx.emit({
              type: 'tool_call',
              title: `DSH Tool: ${String(obj.name ?? 'tool')}`,
              content: JSON.stringify(obj.input ?? obj.args ?? {}, null, 2)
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
