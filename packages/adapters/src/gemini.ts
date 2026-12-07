import { runAcpSession } from './transports/acp.js';
import type { AgentAdapter } from './types.js';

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
    supportsMode: false,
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
    const effectiveModel =
      ctx.model ||
      ctx.providerConfig?.defaultModelId ||
      ctx.providerConfig?.models[0]?.id ||
      null;
    const args = ['--acp'];
    if (effectiveModel) {
      args.push('-m', effectiveModel);
    }
    const effectiveCtx = ctx.providerConfig
      ? {
          ...ctx,
          model: effectiveModel,
          envOverrides: {
            ...ctx.envOverrides,
            GEMINI_API_KEY: ctx.providerConfig.apiKey,
            ...(ctx.providerConfig.baseUrl
              ? { GOOGLE_GEMINI_BASE_URL: ctx.providerConfig.baseUrl }
              : {})
          }
        }
      : ctx;
    await runAcpSession({
      command: 'gemini',
      args,
      agentLabel: 'Gemini CLI',
      ctx: effectiveCtx
    });
  }
};
