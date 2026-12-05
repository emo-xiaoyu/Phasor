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
    const args = ['--acp'];
    if (ctx.model) {
      args.push('-m', ctx.model);
    }
    await runAcpSession({
      command: 'gemini',
      args,
      agentLabel: 'Gemini CLI',
      ctx
    });
  }
};
