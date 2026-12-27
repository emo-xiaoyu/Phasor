import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  inferProviderModelSpec,
  normalizeOpenAiBaseUrl,
  parseTokenSpecCount,
  stripProviderPrefix,
  toProviderSlug
} from './provider-helper.js';
import { runAcpSession } from './transports/acp.js';
import type { AdapterProviderConfig, AdapterRunContext, AgentAdapter } from './types.js';
import { findAnyCodeBuddySlotAuth } from './workbuddy.js';

const CODEBUDDY_MODE_MAP = {
  plan: 'plan',
  'accept-edits': 'acceptEdits',
  'full-auto': 'bypassPermissions',
  ask: 'default'
} as const;

const CODEBUDDY_EFFORT_MAP = {
  low: 'low',
  medium: 'medium',
  high: 'high',
  xhigh: 'xhigh',
  max: 'max',
  ultra: 'max'
} as const;

const CONFLICTING_THIRD_PARTY_ENV_KEYS = [
  'OPENAI_BASE_URL',
  'OPENAI_API_KEY',
  'ANTHROPIC_BASE_URL',
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_AUTH_TOKEN'
];

export function ensureCodeBuddyProviderConfigDir(
  providerConfig: AdapterProviderConfig,
  requestedModel?: string | null
): { configDir: string; resolvedModel: string | null } {
  const providerSlug = toProviderSlug(providerConfig.id);
  const dataDir = process.env.PHASOR_DATA_DIR || path.join(os.homedir(), '.phasor');
  const configDir = path.join(dataDir, 'runtime-configs', 'codebuddy', providerSlug);
  fs.mkdirSync(configDir, { recursive: true });

  const baseUrl = normalizeOpenAiBaseUrl(providerConfig.baseUrl);
  const cleanId = (raw: string) =>
    stripProviderPrefix(raw.replace(/^custom-local:/i, ''), providerSlug).trim();

  const rawSelected = cleanId(
    requestedModel || providerConfig.defaultModelId || providerConfig.models[0]?.id || ''
  );

  const modelEntries: Array<Record<string, unknown>> = [];
  const seen = new Set<string>();

  const pushModel = (
    rawId: string,
    label?: string,
    contextWindow?: string,
    maxOutput?: string,
    supportsVision?: boolean,
    reasoningEfforts?: string[]
  ) => {
    const id = cleanId(rawId);
    if (!id || seen.has(id)) return;
    seen.add(id);
    const inferred = inferProviderModelSpec({
      id,
      label: label || id,
      contextWindow: contextWindow || '128k',
      maxOutput: maxOutput || '16k',
      supportsVision: Boolean(supportsVision),
      reasoningEfforts: (reasoningEfforts ?? []) as (
        | 'low'
        | 'medium'
        | 'high'
        | 'xhigh'
        | 'max'
        | 'ultra'
      )[]
    });
    const efforts = inferred.reasoningEfforts ?? [];
    modelEntries.push({
      id,
      name: inferred.label || id,
      vendor: providerConfig.name || 'openai',
      url: baseUrl,
      apiKey: providerConfig.apiKey,
      maxInputTokens: parseTokenSpecCount(inferred.contextWindow, 128_000),
      maxOutputTokens: parseTokenSpecCount(inferred.maxOutput, 16_000),
      supportsToolCall: true,
      supportsImages: Boolean(inferred.supportsVision),
      supportsReasoning: efforts.length > 0,
      ...(efforts.length > 0
        ? {
            reasoning: {
              defaultEffort: efforts.includes('high') ? 'high' : efforts[0],
              supportedEfforts: efforts
            }
          }
        : {})
    });
  };

  for (const m of providerConfig.models) {
    pushModel(m.id, m.label, m.contextWindow, m.maxOutput, m.supportsVision, m.reasoningEfforts);
  }
  if (rawSelected) {
    pushModel(rawSelected);
  }
  if (providerConfig.smallModelId) {
    pushModel(providerConfig.smallModelId);
  }

  const modelsFile = path.join(configDir, 'models.json');
  const payload = {
    models: modelEntries,
    availableModels: modelEntries.map((m) => String(m.id))
  };
  fs.writeFileSync(modelsFile, JSON.stringify(payload, null, 2), 'utf8');
  if (process.platform !== 'win32') {
    try {
      fs.chmodSync(modelsFile, 0o600);
    } catch {
      // Ignore permission change errors
    }
  }

  return {
    configDir,
    resolvedModel: rawSelected ? `custom-local:${rawSelected}` : null
  };
}

function buildCodeBuddyMcpConfigJson(ctx: AdapterRunContext): string | null {
  const servers = ctx.mcpServers ?? [];
  if (servers.length === 0) return null;
  const mcpServers: Record<
    string,
    { command: string; args: string[]; env?: Record<string, string> }
  > = {};
  for (const s of servers) {
    if (!s.name || !s.command) continue;
    const envObj: Record<string, string> = {};
    for (const entry of s.env ?? []) {
      if (entry.name) envObj[entry.name] = entry.value;
    }
    mcpServers[s.name] = {
      command: s.command,
      args: s.args ?? [],
      ...(Object.keys(envObj).length > 0 ? { env: envObj } : {})
    };
  }
  if (Object.keys(mcpServers).length === 0) return null;
  return JSON.stringify({ mcpServers });
}

export const codebuddyAdapter: AgentAdapter = {
  id: 'codebuddy',
  label: 'CodeBuddy',
  mode: 'cli',
  transport: 'acp',
  tier: 'primary',
  acpProtocolMode: 'native_acp',
  acpCommandArgs: ['--acp'],
  capabilities: {
    supportsEffort: true,
    supportsMode: true,
    supportsResume: true,
    supportsFork: true,
    supportsApproval: true,
    supportsAcpFallback: false,
    supportedTransports: ['acp']
  },
  commandName: 'codebuddy',
  installCommandHint: 'npm install -g @tencent-ai/codebuddy-code',
  description: 'Tencent CodeBuddy Code CLI (native ACP v1)',
  defaultModel: 'hy4-preview',
  models: [
    { id: 'hy4-preview', label: 'Hy4 Preview', isDefault: true, supportedEfforts: ['high'] },
    { id: 'hy3', label: 'Hy3', isDefault: false, supportedEfforts: ['low', 'high'] },
    {
      id: 'deepseek-v4-pro',
      label: 'DeepSeek-V4-Pro',
      isDefault: false,
      supportedEfforts: ['high']
    },
    {
      id: 'deepseek-v4.1-flash',
      label: 'DeepSeek-V4.1-Flash',
      isDefault: false,
      supportedEfforts: ['high']
    },
    { id: 'glm-5.3', label: 'GLM-5.3', isDefault: false, supportedEfforts: ['low', 'high', 'max'] },
    {
      id: 'glm-5.3-flash',
      label: 'GLM-5.3-Flash',
      isDefault: false,
      supportedEfforts: ['low', 'high', 'max']
    },
    { id: 'kimi-k3-2', label: 'Kimi-K3', isDefault: false, supportedEfforts: ['high'] },
    {
      id: 'kimi-k2.8-preview',
      label: 'Kimi-K2.8-Preview',
      isDefault: false,
      supportedEfforts: ['low', 'high', 'max']
    },
    { id: 'minimax-m3-pay', label: 'MiniMax-M3', isDefault: false, supportedEfforts: ['high'] },
    {
      id: 'gpt-6-astra',
      label: 'GPT-6-Astra',
      isDefault: false,
      supportedEfforts: ['low', 'medium', 'high', 'xhigh', 'max']
    },
    {
      id: 'gemini-3.5-flash',
      label: 'Gemini-3.5-Flash',
      isDefault: false,
      supportedEfforts: ['high']
    }
  ],
  async run(ctx) {
    let effectiveCtx: AdapterRunContext = ctx;
    let resolvedModel: string | null | undefined = ctx.model;
    let unsetEnvKeys: string[] = [];

    if (ctx.providerConfig) {
      if (ctx.providerConfig.protocol === 'anthropic') {
        throw new Error(
          `CodeBuddy 自定义模型（models.json）仅支持 OpenAI 兼容协议接口，不支持纯 Anthropic 协议端点（${ctx.providerConfig.name}）。请在服务商配置中填写 OpenAI 兼容地址或切换为 CodeBuddy 原生账号。`
        );
      }
      const provisioned = ensureCodeBuddyProviderConfigDir(ctx.providerConfig, ctx.model);
      resolvedModel = provisioned.resolvedModel;
      effectiveCtx = {
        ...ctx,
        model: resolvedModel,
        envOverrides: {
          ...ctx.envOverrides,
          CODEBUDDY_CONFIG_DIR: provisioned.configDir,
          CODEBUDDY_API_KEY: ctx.providerConfig.apiKey
        }
      };
    } else {
      const slotAuth =
        findAnyCodeBuddySlotAuth(ctx.envOverrides.CODEBUDDY_CONFIG_DIR)?.auth ?? null;
      // Environment hygiene: prevent stale host third-party provider vars from hijacking CodeBuddy official OAuth
      unsetEnvKeys = [...CONFLICTING_THIRD_PARTY_ENV_KEYS];
      if (
        !ctx.envOverrides.CODEBUDDY_API_KEY &&
        !ctx.envOverrides.CODEBUDDY_AUTH_TOKEN &&
        !slotAuth?.accessToken
      ) {
        unsetEnvKeys.push('CODEBUDDY_API_KEY', 'CODEBUDDY_AUTH_TOKEN');
      }
      // Route CN (internal/ioa) accounts explicitly to https://www.codebuddy.cn/v2 and bypass
      // local system proxies that frequently reset TLS connections to Tencent Cloud CN endpoints.
      const internetEnv = (ctx.envOverrides.CODEBUDDY_INTERNET_ENVIRONMENT || 'internal')
        .trim()
        .toLowerCase();
      const isInternational = internetEnv === 'external';
      const baseUrl =
        ctx.envOverrides.CODEBUDDY_BASE_URL?.trim() ||
        (isInternational ? 'https://www.codebuddy.ai/v2' : 'https://www.codebuddy.cn/v2');
      const cnNoProxy =
        'localhost,127.0.0.1,::1,.codebuddy.cn,www.codebuddy.cn,.tencent.com,copilot.tencent.com,.workbuddy.cn';
      const mergedNoProxy = ctx.envOverrides.NO_PROXY
        ? `${ctx.envOverrides.NO_PROXY},${cnNoProxy}`
        : cnNoProxy;
      effectiveCtx = {
        ...ctx,
        envOverrides: {
          ...ctx.envOverrides,
          ...(slotAuth?.accessToken ? { CODEBUDDY_AUTH_TOKEN: slotAuth.accessToken } : {}),
          CODEBUDDY_INTERNET_ENVIRONMENT: internetEnv,
          CODEBUDDY_BASE_URL: baseUrl,
          ...(!isInternational
            ? {
                NO_PROXY: mergedNoProxy,
                no_proxy: mergedNoProxy,
                PHASOR_DISABLE_SYSTEM_PROXY: '1'
              }
            : {})
        }
      };
    }

    const args = ['--acp'];
    const effectiveMode = ctx.executionMode ?? 'full-auto';
    const permMode = CODEBUDDY_MODE_MAP[effectiveMode] ?? 'bypassPermissions';
    if (permMode) {
      args.push('--permission-mode', permMode);
    }
    if (ctx.reasoningEffort) {
      const mappedEffort = CODEBUDDY_EFFORT_MAP[ctx.reasoningEffort] ?? 'high';
      args.push('--effort', mappedEffort);
    }
    if (resolvedModel) {
      args.push('--model', resolvedModel);
    }
    const mcpJson = buildCodeBuddyMcpConfigJson(effectiveCtx);
    if (mcpJson) {
      args.push('--mcp-config', mcpJson);
    }

    await runAcpSession({
      command: 'codebuddy',
      args,
      agentLabel: 'CodeBuddy',
      resolvedModel,
      baseModel: resolvedModel,
      modeIdMap: CODEBUDDY_MODE_MAP,
      effortValueMap: CODEBUDDY_EFFORT_MAP,
      unsetEnvKeys,
      ctx: effectiveCtx
    });
  }
};
