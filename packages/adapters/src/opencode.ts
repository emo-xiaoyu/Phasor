import {
  normalizeAiSdkAnthropicBaseUrl,
  normalizeOpenAiBaseUrl,
  stripProviderPrefix,
  toProviderSlug
} from './provider-helper.js';
import { runAcpSession } from './transports/acp.js';
import type { AdapterRunContext, AgentAdapter } from './types.js';

export const opencodeAdapter: AgentAdapter = {
  id: 'opencode',
  label: 'OpenCode',
  mode: 'cli',
  transport: 'acp',
  tier: 'extended',
  acpProtocolMode: 'native_acp',
  acpCommandArgs: ['acp'],
  capabilities: {
    supportsEffort: false,
    supportsMode: false,
    supportsResume: true,
    supportsFork: false,
    supportsApproval: true,
    supportsAcpFallback: false,
    supportedTransports: ['acp']
  },
  commandName: 'opencode',
  defaultModel: 'anthropic/claude-sonnet-4-6',
  models: [
    { id: 'anthropic/claude-sonnet-4-6', label: 'Claude Sonnet 4.6', isDefault: true, supportedEfforts: [] },
    { id: 'openai/gpt-5.4', label: 'GPT-5.4', isDefault: false, supportedEfforts: [] },
    { id: 'google/gemini-2.5-pro', label: 'Gemini 2.5 Pro', isDefault: false, supportedEfforts: [] },
    { id: 'deepseek/deepseek-chat', label: 'DeepSeek Chat', isDefault: false, supportedEfforts: [] }
  ],
  async run(ctx) {
    let effectiveCtx: AdapterRunContext = ctx;
    let resolvedModel: string | null | undefined = ctx.model;

    if (ctx.providerConfig) {
      const providerSlug = toProviderSlug(ctx.providerConfig.id);
      const rawModelId = stripProviderPrefix(
        ctx.model || ctx.providerConfig.defaultModelId || ctx.providerConfig.models[0]?.id || '',
        providerSlug
      );
      const qualifiedModel = rawModelId ? `${providerSlug}/${rawModelId}` : null;
      const rawSmall = stripProviderPrefix(
        ctx.providerConfig.smallModelId || rawModelId,
        providerSlug
      );
      const qualifiedSmall = rawSmall ? `${providerSlug}/${rawSmall}` : qualifiedModel;
      const baseURL =
        ctx.providerConfig.protocol === 'anthropic'
          ? normalizeAiSdkAnthropicBaseUrl(ctx.providerConfig.baseUrl)
          : normalizeOpenAiBaseUrl(ctx.providerConfig.baseUrl);

      const modelsMap: Record<string, { name: string }> = {};
      for (const m of ctx.providerConfig.models) {
        if (!m.id.trim()) continue;
        modelsMap[m.id] = { name: m.label?.trim() || m.id };
      }
      if (rawModelId && !modelsMap[rawModelId]) {
        modelsMap[rawModelId] = { name: rawModelId };
      }
      if (rawSmall && !modelsMap[rawSmall]) {
        modelsMap[rawSmall] = { name: rawSmall };
      }

      const openCodeConfig = {
        ...(qualifiedModel ? { model: qualifiedModel } : {}),
        ...(qualifiedSmall ? { small_model: qualifiedSmall } : {}),
        provider: {
          [providerSlug]: {
            npm:
              ctx.providerConfig.protocol === 'anthropic'
                ? '@ai-sdk/anthropic'
                : '@ai-sdk/openai-compatible',
            name: ctx.providerConfig.name,
            options: {
              baseURL,
              apiKey: ctx.providerConfig.apiKey
            },
            models: modelsMap
          }
        }
      };

      resolvedModel = qualifiedModel;
      effectiveCtx = {
        ...ctx,
        model: qualifiedModel,
        envOverrides: {
          ...ctx.envOverrides,
          OPENCODE_CONFIG_CONTENT: JSON.stringify(openCodeConfig)
        }
      };
    }

    await runAcpSession({
      command: 'opencode',
      args: ['acp'],
      agentLabel: 'OpenCode',
      resolvedModel,
      baseModel: resolvedModel,
      ctx: effectiveCtx
    });
  }
};
