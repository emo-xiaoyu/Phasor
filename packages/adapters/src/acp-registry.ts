import {
  type AcpToolKind,
  BuiltinAgentIdSchema,
  type CustomAcpAgentConfig
} from '@phasor/protocol';
import { runAcpSession } from './transports/acp.js';
import type { AgentAdapter } from './types.js';

const CANONICAL_ACP_KINDS = new Set<AcpToolKind>([
  'read',
  'edit',
  'delete',
  'move',
  'search',
  'execute',
  'think',
  'fetch',
  'other'
]);

/**
 * Normalize raw ACP tool kinds or vendor-specific tool names into the canonical Phasor ACP taxonomy.
 */
export function normalizeAcpToolKind(
  rawKind?: string | null,
  toolName?: string | null
): AcpToolKind {
  const k = (rawKind ?? '').trim().toLowerCase();
  if (CANONICAL_ACP_KINDS.has(k as AcpToolKind)) {
    return k as AcpToolKind;
  }

  const combined = `${k} ${(toolName ?? '').trim().toLowerCase()}`;
  const B = '(?=$|[\\s._/-])';
  if (new RegExp(`(^|[\\s._/-])(think|plan|reason|todo|todo_write|todowrite)${B}`).test(combined)) {
    return 'think';
  }
  if (
    new RegExp(`(^|[\\s._/-])(read|view|cat|list_dir|ls|open_file|get_file)${B}`).test(combined)
  ) {
    return 'read';
  }
  if (
    new RegExp(
      `(^|[\\s._/-])(edit|write|replace|patch|create_file|multi_replace|apply_patch|ast_edit|notebook)${B}`
    ).test(combined)
  ) {
    return 'edit';
  }
  if (new RegExp(`(^|[\\s._/-])(delete|remove|rm|unlink)${B}`).test(combined)) {
    return 'delete';
  }
  if (new RegExp(`(^|[\\s._/-])(move|rename|mv)${B}`).test(combined)) {
    return 'move';
  }
  if (new RegExp(`(^|[\\s._/-])(fetch|web|web_search|http|url|browse|curl)${B}`).test(combined)) {
    return 'fetch';
  }
  if (
    new RegExp(`(^|[\\s._/-])(search|grep|glob|find|ripgrep|locate|query|lsp|ast_grep)${B}`).test(
      combined
    )
  ) {
    return 'search';
  }
  if (
    new RegExp(
      `(^|[\\s._/-])(exec|execute|run_command|command|bash|shell|terminal|powershell|cmd|sh|eval)${B}`
    ).test(combined)
  ) {
    return 'execute';
  }
  return 'other';
}

export interface CustomAcpAgentPreset {
  presetId: string;
  id: string;
  label: string;
  command: string;
  args: string[];
  descriptionZh: string;
  descriptionEn: string;
  installCommand: string;
}

export const CUSTOM_ACP_AGENT_PRESETS: CustomAcpAgentPreset[] = [
  {
    presetId: 'kimi-acp',
    id: 'kimi',
    label: 'Kimi CLI (ACP)',
    command: 'kimi',
    args: ['acp'],
    descriptionZh: '通过标准 ACP 协议直连 Moonshot Kimi CLI',
    descriptionEn: 'Connect to Moonshot Kimi CLI over standard ACP',
    installCommand: 'uv tool install kimi-cli'
  },
  {
    presetId: 'qwen-acp',
    id: 'qwen',
    label: 'Qwen Code (ACP)',
    command: 'qwen',
    args: ['--acp'],
    descriptionZh: '通过标准 ACP 协议直连 Qwen Code CLI',
    descriptionEn: 'Connect to Qwen Code CLI over standard ACP',
    installCommand: 'npm install -g @qwen-code/qwen-code'
  },
  {
    presetId: 'goose-acp',
    id: 'goose',
    label: 'Goose (ACP)',
    command: 'goose',
    args: ['acp'],
    descriptionZh: '通过标准 ACP 协议直连 Goose 本地智能体',
    descriptionEn: 'Connect to Goose local agent over standard ACP',
    installCommand: 'brew install block-goose-cli'
  },
  {
    presetId: 'augment-acp',
    id: 'augment',
    label: 'Augment CLI (ACP)',
    command: 'auggie',
    args: ['--acp'],
    descriptionZh: '通过标准 ACP 协议直连 Augment Code CLI',
    descriptionEn: 'Connect to Augment Code CLI over standard ACP',
    installCommand: 'npm install -g @augmentcode/auggie'
  },
  {
    presetId: 'cline-acp',
    id: 'cline',
    label: 'Cline (ACP)',
    command: 'cline',
    args: ['--acp'],
    descriptionZh: '通过标准 ACP 协议直连 Cline CLI',
    descriptionEn: 'Connect to Cline CLI over standard ACP',
    installCommand: 'npm install -g cline'
  }
];

export function createCustomAcpAdapter(config: CustomAcpAgentConfig): AgentAdapter {
  const args = Array.isArray(config.args) ? config.args : ['acp'];
  return {
    id: config.id,
    label: config.label,
    mode: 'cli',
    transport: 'acp',
    tier: 'extended',
    acpProtocolMode: 'custom_acp',
    isCustomAcp: true,
    acpCommandArgs: args,
    description: config.description || null,
    installCommandHint: config.installCommand ?? null,
    capabilities: {
      supportsEffort: true,
      supportsMode: true,
      supportsResume: true,
      supportsFork: false,
      supportsApproval: true,
      supportsAcpFallback: false,
      supportedTransports: ['acp']
    },
    commandName: config.command,
    defaultModel: config.defaultModel ?? config.models?.[0]?.id ?? null,
    models: config.models ?? [],
    async run(ctx) {
      await runAcpSession({
        command: config.command,
        args,
        agentLabel: config.label,
        resolvedModel: ctx.model ?? config.defaultModel ?? null,
        ctx: {
          ...ctx,
          envOverrides: {
            ...(config.env ?? {}),
            ...(ctx.envOverrides ?? {})
          }
        }
      });
    }
  };
}

const customAcpAdapters = new Map<string, AgentAdapter>();

export function syncCustomAcpAgents(configs: CustomAcpAgentConfig[]): void {
  customAcpAdapters.clear();
  for (const cfg of configs) {
    if (!cfg?.id || !cfg?.command) continue;
    if (cfg.enabled === false) continue;
    if (BuiltinAgentIdSchema.safeParse(cfg.id).success) continue;
    customAcpAdapters.set(cfg.id, createCustomAcpAdapter(cfg));
  }
}

export function getCustomAcpAdapter(id: string): AgentAdapter | undefined {
  return customAcpAdapters.get(id);
}

export function listCustomAcpAdapters(): AgentAdapter[] {
  return [...customAcpAdapters.values()];
}
