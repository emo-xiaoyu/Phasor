import type { ExecutionMode, ReasoningEffort } from '@phasor/protocol';
import { normalizeOpenAiBaseUrl, stripProviderPrefix, toProviderSlug } from './provider-helper.js';
import { runAcpSession } from './transports/acp.js';
import type { AdapterRunContext, AgentAdapter } from './types.js';

const GROK_MODE_MAP: Record<ExecutionMode, string> = {
  plan: 'plan',
  'accept-edits': 'acceptEdits',
  'full-auto': 'bypassPermissions',
  ask: 'default'
};

const GROK_EFFORT_MAP: Record<ReasoningEffort, string> = {
  low: 'low',
  medium: 'medium',
  high: 'high',
  xhigh: 'xhigh',
  max: 'xhigh',
  ultra: 'xhigh'
};

const CONFLICTING_HOST_ENV_KEYS = [
  'XAI_API_KEY',
  'GROK_MODELS_BASE_URL',
  'GROK_MODELS_LIST_URL',
  'GROK_CLI_CHAT_PROXY_BASE_URL',
  'OPENAI_BASE_URL',
  'OPENAI_API_KEY',
  'ANTHROPIC_BASE_URL',
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_AUTH_TOKEN',
  'GEMINI_API_KEY'
];

export function buildGrokLaunchArgs(params: {
  executionMode?: ExecutionMode;
  reasoningEffort?: ReasoningEffort;
  resolvedModel?: string | null;
}): string[] {
  const args = ['agent', '--no-leader'];
  const mode = params.executionMode ?? 'full-auto';
  if (mode === 'full-auto') {
    args.push('--always-approve');
  }
  if (params.resolvedModel) {
    args.push('--model', params.resolvedModel);
  }
  if (params.reasoningEffort) {
    const mappedEffort = GROK_EFFORT_MAP[params.reasoningEffort] ?? 'high';
    args.push('--reasoning-effort', mappedEffort);
  }
  args.push('stdio');
  return args;
}

export const grokAdapter: AgentAdapter = {
  id: 'grok',
  label: 'Grok',
  mode: 'cli',
  transport: 'acp',
  tier: 'primary',
  acpProtocolMode: 'native_acp',
  acpCommandArgs: ['agent', '--no-leader', 'stdio'],
  capabilities: {
    supportsEffort: true,
    supportsMode: true,
    supportsResume: true,
    supportsFork: true,
    supportsApproval: true,
    supportsAcpFallback: false,
    supportedTransports: ['acp']
  },
  commandName: 'grok',
  installCommandHint: 'curl -fsSL https://x.ai/cli/install.sh | bash',
  description: 'xAI Grok CLI coding agent (native ACP v1)',
  defaultModel: 'grok-4.6',
  models: [
    {
      id: 'grok-4.6',
      label: 'Grok 4.6',
      isDefault: true,
      supportedEfforts: ['low', 'medium', 'high', 'xhigh']
    },
    {
      id: 'grok-4.5',
      label: 'Grok 4.5',
      isDefault: false,
      supportedEfforts: ['low', 'medium', 'high']
    }
  ],
  async run(ctx) {
    let effectiveCtx: AdapterRunContext = ctx;
    let resolvedModel: string | null | undefined = ctx.model;
    const unsetEnvKeys: string[] = [];

    if (ctx.providerConfig) {
      if (ctx.providerConfig.protocol === 'anthropic') {
        throw new Error(
          `Grok CLI 仅支持 OpenAI 兼容协议接口，不支持 Anthropic Messages 协议服务商（${ctx.providerConfig.name}）。请为该服务商配置 OpenAI 兼容接口地址，或切换为支持 Anthropic 协议的智能体。`
        );
      }
      const providerSlug = toProviderSlug(ctx.providerConfig.id);
      const rawModel = stripProviderPrefix(
        ctx.model || ctx.providerConfig.defaultModelId || ctx.providerConfig.models[0]?.id || '',
        providerSlug
      );
      resolvedModel = rawModel || null;
      effectiveCtx = {
        ...ctx,
        model: resolvedModel,
        envOverrides: {
          ...ctx.envOverrides,
          GROK_MODELS_BASE_URL: normalizeOpenAiBaseUrl(ctx.providerConfig.baseUrl),
          XAI_API_KEY: ctx.providerConfig.apiKey
        }
      };
    } else {
      for (const key of CONFLICTING_HOST_ENV_KEYS) {
        if (!ctx.envOverrides[key]) {
          unsetEnvKeys.push(key);
        }
      }
    }

    const args = buildGrokLaunchArgs({
      executionMode: effectiveCtx.executionMode,
      reasoningEffort: effectiveCtx.reasoningEffort,
      resolvedModel
    });

    await runAcpSession({
      command: 'grok',
      args,
      agentLabel: 'Grok',
      resolvedModel,
      baseModel: resolvedModel,
      modeIdMap: GROK_MODE_MAP,
      effortValueMap: GROK_EFFORT_MAP,
      effortConfigId: 'reasoning_effort',
      unsetEnvKeys,
      ctx: effectiveCtx
    });
  }
};
