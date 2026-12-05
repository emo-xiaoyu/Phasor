import { runAcpSession } from './transports/acp.js';
import type { AgentAdapter } from './types.js';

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
    await runAcpSession({
      command: 'opencode',
      args: ['acp'],
      agentLabel: 'OpenCode',
      ctx
    });
  }
};
