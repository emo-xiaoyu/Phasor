import {
  inferProviderModelSpec,
  normalizeAiSdkAnthropicBaseUrl,
  normalizeOpenAiBaseUrl,
  parseTokenSpecCount,
  stripProviderPrefix,
  toProviderSlug
} from './provider-helper.js';
import { runAcpSession } from './transports/acp.js';
import type { AdapterRunContext, AgentAdapter } from './types.js';

const OPENCODE_CONFLICTING_HOST_ENV_KEYS = [
  'OPENCODE_CONFIG_CONTENT',
  'OPENAI_BASE_URL',
  'OPENAI_API_KEY',
  'ANTHROPIC_BASE_URL',
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_AUTH_TOKEN',
  'GEMINI_API_KEY',
  'GOOGLE_GENERATIVE_AI_API_KEY'
];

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
    supportsMode: true,
    supportsResume: true,
    supportsFork: false,
    supportsApproval: true,
    supportsAcpFallback: false,
    supportedTransports: ['acp']
  },
  commandName: 'opencode',
  defaultModel: 'anthropic/claude-sonnet-4-6',
  models: [
    {
      id: 'anthropic/claude-sonnet-4-6',
      label: 'Claude Sonnet 4.6',
      isDefault: true,
      supportedEfforts: []
    },
    { id: 'openai/gpt-5.4', label: 'GPT-5.4', isDefault: false, supportedEfforts: [] },
    {
      id: 'google/gemini-2.5-pro',
      label: 'Gemini 2.5 Pro',
      isDefault: false,
      supportedEfforts: []
    },
    { id: 'deepseek/deepseek-chat', label: 'DeepSeek Chat', isDefault: false, supportedEfforts: [] }
  ],
  async run(ctx) {
    let effectiveCtx: AdapterRunContext = ctx;
    let resolvedModel: string | null | undefined = ctx.model;
    const unsetEnvKeys: string[] = [];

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

      const modelsMap: Record<
        string,
        {
          name: string;
          limit?: { context: number; output: number };
          reasoning?: boolean;
          modalities?: { input: string[]; output: string[] };
        }
      > = {};
      const buildOpenCodeModelEntry = (
        modelId: string,
        label?: string,
        rawSpec?: (typeof ctx.providerConfig.models)[number]
      ) => {
        const spec = inferProviderModelSpec(
          rawSpec ?? {
            id: modelId,
            label: label || modelId,
            contextWindow: '128k',
            maxOutput: '16k',
            reasoningEfforts: [],
            supportsVision: false
          }
        );
        return {
          name: spec.label?.trim() || modelId,
          limit: {
            context: parseTokenSpecCount(spec.contextWindow, 128000),
            output: parseTokenSpecCount(spec.maxOutput, 32768)
          },
          ...(spec.reasoningEfforts && spec.reasoningEfforts.length > 0 ? { reasoning: true } : {}),
          ...(spec.supportsVision
            ? { modalities: { input: ['text', 'image'], output: ['text'] } }
            : {})
        };
      };
      for (const m of ctx.providerConfig.models) {
        if (!m.id.trim()) continue;
        modelsMap[m.id] = buildOpenCodeModelEntry(m.id, m.label, m);
      }
      if (rawModelId && !modelsMap[rawModelId]) {
        modelsMap[rawModelId] = buildOpenCodeModelEntry(rawModelId);
      }
      if (rawSmall && !modelsMap[rawSmall]) {
        modelsMap[rawSmall] = buildOpenCodeModelEntry(rawSmall);
      }

      const openCodeConfig = {
        ...(qualifiedModel ? { model: qualifiedModel } : {}),
        ...(qualifiedSmall ? { small_model: qualifiedSmall } : {}),
        provider: {
          [providerSlug]: {
            npm:
              ctx.providerConfig.protocol === 'anthropic'
                ? '@ai-sdk/anthropic'
                : ctx.providerConfig.protocol === 'openai-responses'
                  ? '@ai-sdk/openai'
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
    } else {
      for (const key of OPENCODE_CONFLICTING_HOST_ENV_KEYS) {
        if (ctx.envOverrides[key] === undefined) {
          unsetEnvKeys.push(key);
        }
      }
    }

    const effectiveMode = effectiveCtx.executionMode ?? 'full-auto';
    await runAcpSession({
      command: 'opencode',
      args: ['acp'],
      agentLabel: 'OpenCode',
      resolvedModel,
      baseModel: resolvedModel,
      modeIdMap: {
        plan: 'plan',
        'accept-edits': 'build',
        'full-auto': 'build',
        ask: 'build'
      },
      unsetEnvKeys,
      ctx: { ...effectiveCtx, executionMode: effectiveMode }
    });
  }
};
