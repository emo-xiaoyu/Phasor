import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ExecutionMode, ReasoningEffort } from '@phasor/protocol';
import {
  inferProviderModelSpec,
  normalizeAnthropicSdkBaseUrl,
  normalizeOpenAiBaseUrl,
  parseTokenSpecCount,
  stripProviderPrefix,
  toProviderSlug
} from './provider-helper.js';
import { runAcpSession } from './transports/acp.js';
import type { AdapterProviderConfig, AdapterRunContext, AgentAdapter } from './types.js';

const OMP_MODE_MAP: Record<ExecutionMode, string> = {
  plan: 'plan',
  'accept-edits': 'default',
  'full-auto': 'default',
  ask: 'default'
};

const OMP_APPROVAL_MAP: Record<ExecutionMode, string> = {
  plan: 'always-ask-cached',
  'accept-edits': 'write',
  'full-auto': 'yolo',
  ask: 'always-ask-cached'
};

const OMP_EFFORT_MAP: Record<ReasoningEffort, string> = {
  low: 'low',
  medium: 'medium',
  high: 'high',
  xhigh: 'xhigh',
  max: 'max',
  ultra: 'max'
};

const CONFLICTING_HOST_ENV_KEYS = [
  'OPENAI_BASE_URL',
  'ANTHROPIC_BASE_URL',
  'OPENAI_API_KEY',
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_AUTH_TOKEN',
  'GEMINI_API_KEY',
  'PI_CODING_AGENT_DIR'
];

const PHASOR_OMP_PROVIDER_EXTENSION_SOURCE = `export default function (pi) {
  const raw = process.env.PHASOR_OMP_PROVIDER_SPEC;
  if (!raw) return;
  const spec = JSON.parse(raw);
  pi.registerProvider(spec.providerId, {
    name: spec.name,
    baseUrl: spec.baseUrl,
    api: spec.api,
    apiKey: '$PHASOR_PROVIDER_API_KEY',
    authHeader: true,
    models: spec.models
  });
}
`;

export function ensurePhasorOmpProviderExtensionFile(): string {
  const extDir = path.join(os.homedir(), '.phasor', 'runtime-configs', 'omp');
  fs.mkdirSync(extDir, { recursive: true });
  const extFile = path.join(extDir, 'phasor-provider.mjs');
  if (
    !fs.existsSync(extFile) ||
    fs.readFileSync(extFile, 'utf8') !== PHASOR_OMP_PROVIDER_EXTENSION_SOURCE
  ) {
    fs.writeFileSync(extFile, PHASOR_OMP_PROVIDER_EXTENSION_SOURCE, 'utf8');
  }
  return extFile;
}

export interface OmpProviderExtensionSpec {
  providerId: string;
  name: string;
  baseUrl: string;
  api: 'anthropic-messages' | 'openai-completions' | 'openai-responses';
  models: Array<{
    id: string;
    name: string;
    reasoning: boolean;
    input: Array<'text' | 'image'>;
    cost: { input: number; output: number; cacheRead: number; cacheWrite: number };
    contextWindow: number;
    maxTokens: number;
  }>;
  resolvedModel: string | null;
}

export function buildOmpProviderSpec(
  providerConfig: AdapterProviderConfig,
  requestedModel?: string | null
): OmpProviderExtensionSpec {
  const providerSlug = toProviderSlug(providerConfig.id);
  const rawModelId = stripProviderPrefix(
    requestedModel || providerConfig.defaultModelId || providerConfig.models[0]?.id || '',
    providerSlug
  );
  const qualifiedModel = rawModelId ? `${providerSlug}/${rawModelId}` : null;

  const isAnthropic = providerConfig.protocol === 'anthropic';
  const api: OmpProviderExtensionSpec['api'] = isAnthropic
    ? 'anthropic-messages'
    : providerConfig.protocol === 'openai-responses'
      ? 'openai-responses'
      : 'openai-completions';
  const baseUrl = isAnthropic
    ? normalizeAnthropicSdkBaseUrl(providerConfig.baseUrl)
    : normalizeOpenAiBaseUrl(providerConfig.baseUrl);

  const models: OmpProviderExtensionSpec['models'] = [];
  const seen = new Set<string>();
  const addModel = (rawSpec: {
    id: string;
    label?: string;
    contextWindow?: string;
    maxOutput?: string;
    supportsVision?: boolean;
    reasoningEfforts?: string[];
  }) => {
    const cleanId = stripProviderPrefix(rawSpec.id, providerSlug).trim();
    if (!cleanId || seen.has(cleanId)) return;
    seen.add(cleanId);
    const inferred = inferProviderModelSpec({
      id: cleanId,
      label: rawSpec.label || cleanId,
      contextWindow: rawSpec.contextWindow ?? '',
      maxOutput: rawSpec.maxOutput ?? '',
      supportsVision: Boolean(rawSpec.supportsVision),
      reasoningEfforts: rawSpec.reasoningEfforts ?? []
    });
    models.push({
      id: cleanId,
      name: inferred.label || cleanId,
      reasoning: (inferred.reasoningEfforts?.length ?? 0) > 0,
      input: inferred.supportsVision ? ['text', 'image'] : ['text'],
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      contextWindow: parseTokenSpecCount(inferred.contextWindow, 200_000),
      maxTokens: parseTokenSpecCount(inferred.maxOutput, 16_384)
    });
  };

  for (const m of providerConfig.models) {
    addModel(m);
  }
  if (rawModelId) {
    addModel({ id: rawModelId });
  }
  if (providerConfig.smallModelId) {
    addModel({ id: providerConfig.smallModelId });
  }

  return {
    providerId: providerSlug,
    name: providerConfig.name,
    baseUrl,
    api,
    models,
    resolvedModel: qualifiedModel
  };
}

export function buildOmpLaunchArgs(params: {
  cwd: string;
  executionMode?: ExecutionMode;
  reasoningEffort?: ReasoningEffort;
  resolvedModel?: string | null;
  isolateSkills?: boolean;
  providerExtensionFile?: string | null;
}): string[] {
  const args = ['--mode', 'acp', '--no-pty', '--cwd', params.cwd];
  const mode = params.executionMode ?? 'full-auto';
  const approvalMode = OMP_APPROVAL_MAP[mode] ?? 'yolo';
  args.push(`--approval-mode=${approvalMode}`);
  if (mode === 'full-auto') {
    args.push('--auto-approve');
  }
  if (params.reasoningEffort) {
    const mappedEffort = OMP_EFFORT_MAP[params.reasoningEffort] ?? 'high';
    args.push(`--thinking=${mappedEffort}`);
  }
  if (params.resolvedModel) {
    args.push('--model', params.resolvedModel);
  }
  if (params.isolateSkills) {
    args.push('--no-skills');
  }
  if (params.providerExtensionFile) {
    args.push('-e', params.providerExtensionFile);
  }
  return args;
}

export const ompAdapter: AgentAdapter = {
  id: 'omp',
  label: 'OMP',
  mode: 'cli',
  transport: 'acp',
  tier: 'primary',
  acpProtocolMode: 'native_acp',
  acpCommandArgs: ['--mode', 'acp', '--no-pty'],
  capabilities: {
    supportsEffort: true,
    supportsMode: true,
    supportsResume: true,
    supportsFork: true,
    supportsApproval: true,
    supportsAcpFallback: false,
    supportedTransports: ['acp']
  },
  commandName: 'omp',
  installCommandHint: 'npm install -g @oh-my-pi/pi-coding-agent',
  description: 'Oh-My-Pi Coding Agent CLI (native ACP v1)',
  defaultModel: 'anthropic/claude-sonnet-4-6',
  models: [
    {
      id: 'anthropic/claude-sonnet-4-6',
      label: 'Claude Sonnet 4.6',
      isDefault: true,
      supportedEfforts: ['low', 'medium', 'high', 'xhigh', 'max']
    },
    {
      id: 'openai/gpt-5.4',
      label: 'GPT-5.4',
      isDefault: false,
      supportedEfforts: ['low', 'medium', 'high', 'xhigh']
    },
    {
      id: 'google-ai-ultra/gemini-4-neon',
      label: 'Gemini 4 Neon',
      isDefault: false,
      supportedEfforts: ['low', 'medium', 'high', 'xhigh']
    },
    {
      id: 'deepseek/deepseek-v4-pro',
      label: 'DeepSeek V4 Pro',
      isDefault: false,
      supportedEfforts: ['low', 'high', 'max']
    }
  ],
  async run(ctx) {
    let effectiveCtx: AdapterRunContext = ctx;
    let resolvedModel: string | null | undefined = ctx.model;
    let providerExtFile: string | null = null;
    const unsetEnvKeys: string[] = [];

    if (ctx.providerConfig) {
      const spec = buildOmpProviderSpec(ctx.providerConfig, ctx.model);
      providerExtFile = ensurePhasorOmpProviderExtensionFile();
      resolvedModel = spec.resolvedModel;
      effectiveCtx = {
        ...ctx,
        model: resolvedModel,
        envOverrides: {
          ...ctx.envOverrides,
          PHASOR_OMP_PROVIDER_SPEC: JSON.stringify({
            providerId: spec.providerId,
            name: spec.name,
            baseUrl: spec.baseUrl,
            api: spec.api,
            models: spec.models
          }),
          PHASOR_PROVIDER_API_KEY: ctx.providerConfig.apiKey
        }
      };
      if (!ctx.envOverrides.PI_CODING_AGENT_DIR) {
        unsetEnvKeys.push('PI_CODING_AGENT_DIR');
      }
    } else {
      for (const key of CONFLICTING_HOST_ENV_KEYS) {
        if (!ctx.envOverrides[key]) {
          unsetEnvKeys.push(key);
        }
      }
    }

    const args = buildOmpLaunchArgs({
      cwd: effectiveCtx.cwd,
      executionMode: effectiveCtx.executionMode,
      reasoningEffort: effectiveCtx.reasoningEffort,
      resolvedModel,
      isolateSkills: effectiveCtx.isolateSkills,
      providerExtensionFile: providerExtFile
    });

    await runAcpSession({
      command: 'omp',
      args,
      agentLabel: 'OMP',
      resolvedModel,
      baseModel: resolvedModel,
      modeIdMap: OMP_MODE_MAP,
      effortValueMap: OMP_EFFORT_MAP,
      effortConfigId: 'thinking',
      unsetEnvKeys,
      ctx: effectiveCtx
    });
  }
};
