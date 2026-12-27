import type { ExecutionMode } from '@phasor/protocol';
import { runAcpSession } from './transports/acp.js';
import type { AgentAdapter } from './types.js';

const GEMINI_CONFLICTING_HOST_ENV_KEYS = [
  'GEMINI_API_KEY',
  'GOOGLE_API_KEY',
  'GOOGLE_GENAI_USE_VERTEXAI',
  'OPENAI_BASE_URL',
  'OPENAI_API_KEY',
  'ANTHROPIC_BASE_URL',
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_AUTH_TOKEN'
];

export const GEMINI_APPROVAL_MODE_MAP: Record<ExecutionMode, string> = {
  plan: 'plan',
  'accept-edits': 'auto_edit',
  'full-auto': 'yolo',
  ask: 'default'
};

export function buildGeminiAcpArgs(model?: string | null, executionMode?: ExecutionMode): string[] {
  const effectiveMode = executionMode ?? 'full-auto';
  const approvalMode = GEMINI_APPROVAL_MODE_MAP[effectiveMode] ?? 'yolo';
  const args = ['--acp', '--approval-mode', approvalMode];
  if (model) {
    args.push('-m', model);
  }
  return args;
}

export const geminiAdapter: AgentAdapter = {
  id: 'gemini',
  label: 'Gemini CLI',
  mode: 'cli',
  transport: 'acp',
  tier: 'extended',
  acpProtocolMode: 'native_acp',
  acpCommandArgs: ['--acp'],
  capabilities: {
    supportsEffort: false,
    supportsMode: true,
    supportsResume: true,
    supportsFork: false,
    supportsApproval: true,
    supportsAcpFallback: false,
    supportedTransports: ['acp']
  },
  commandName: 'gemini',
  defaultModel: 'gemini-4-neon',
  models: [
    { id: 'gemini-4-neon', label: 'Gemini 4 Neon', isDefault: true, supportedEfforts: [] },
    { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon', isDefault: false, supportedEfforts: [] },
    { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen', isDefault: false, supportedEfforts: [] },
    { id: 'gemini-4-argon', label: 'Gemini 4 Argon', isDefault: false, supportedEfforts: [] }
  ],
  async run(ctx) {
    if (ctx.providerConfig) {
      throw new Error(
        `Gemini CLI 仅支持 Google Gemini 原生接口，不支持第三方 ${ctx.providerConfig.protocol} 协议服务商（${ctx.providerConfig.name}）。请切换为 Gemini CLI 原生账号，或在设置 → 服务商中取消勾选 Gemini CLI。`
      );
    }
    const unsetEnvKeys = GEMINI_CONFLICTING_HOST_ENV_KEYS.filter(
      (key) => ctx.envOverrides[key] === undefined
    );
    const effectiveModel = ctx.model || null;
    const effectiveMode = ctx.executionMode ?? 'full-auto';
    const args = buildGeminiAcpArgs(effectiveModel, effectiveMode);
    await runAcpSession({
      command: 'gemini',
      args,
      agentLabel: 'Gemini CLI',
      modeIdMap: GEMINI_APPROVAL_MODE_MAP,
      unsetEnvKeys,
      ctx: { ...ctx, executionMode: effectiveMode }
    });
  }
};
