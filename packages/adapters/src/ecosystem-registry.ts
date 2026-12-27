import type { DiscoveredMcpServer, SkillSource } from '@phasor/protocol';

export interface AgentSkillTargetDirSpec {
  id: string;
  agentId: string;
  skillSource: SkillSource;
  label: string;
  relRoot: readonly string[];
  alwaysDetected?: boolean;
}

/**
 * Single declarative registry of home-relative Skill directories across all
 * built-in and curated ACP agent CLIs. Consumed by:
 * - startup `phasor-workbench` auto-sync
 * - one-click built-in skill installation (`phasor-orchestration`, `phasor-browser`, `phasor-computer`)
 * - local Skills discovery & safe Markdown reader allowlist
 */
export const AGENT_SKILL_TARGET_SPECS: readonly AgentSkillTargetDirSpec[] = [
  {
    id: 'agents-shared',
    agentId: 'antigravity',
    skillSource: 'agents',
    label: 'Shared Agents (~/.agents/skills)',
    relRoot: ['.agents', 'skills'],
    alwaysDetected: true
  },
  {
    id: 'phasor-builtin',
    agentId: 'simulator',
    skillSource: 'phasor',
    label: 'Phasor Built-in (~/.phasor/skills)',
    relRoot: ['.phasor', 'skills'],
    alwaysDetected: true
  },
  {
    id: 'claude',
    agentId: 'claude',
    skillSource: 'claude',
    label: 'Claude Code (~/.claude/skills)',
    relRoot: ['.claude', 'skills']
  },
  {
    id: 'codex',
    agentId: 'codex',
    skillSource: 'codex',
    label: 'Codex CLI (~/.codex/skills)',
    relRoot: ['.codex', 'skills']
  },
  {
    id: 'antigravity',
    agentId: 'antigravity',
    skillSource: 'antigravity',
    label: 'Antigravity (~/.gemini/antigravity/skills)',
    relRoot: ['.gemini', 'antigravity', 'skills']
  },
  {
    id: 'gemini',
    agentId: 'gemini',
    skillSource: 'gemini',
    label: 'Gemini CLI (~/.gemini/skills)',
    relRoot: ['.gemini', 'skills']
  },
  {
    id: 'gemini-config',
    agentId: 'gemini',
    skillSource: 'gemini',
    label: 'Gemini Config (~/.gemini/config/skills)',
    relRoot: ['.gemini', 'config', 'skills']
  },
  {
    id: 'opencode',
    agentId: 'opencode',
    skillSource: 'opencode',
    label: 'OpenCode (~/.config/opencode/skills)',
    relRoot: ['.config', 'opencode', 'skills']
  },
  {
    id: 'pi',
    agentId: 'pi',
    skillSource: 'pi',
    label: 'Pi CLI (~/.pi/agent/skills)',
    relRoot: ['.pi', 'agent', 'skills']
  },
  {
    id: 'codebuddy',
    agentId: 'codebuddy',
    skillSource: 'codebuddy',
    label: 'CodeBuddy (~/.codebuddy/skills)',
    relRoot: ['.codebuddy', 'skills']
  },
  {
    id: 'workbuddy',
    agentId: 'workbuddy',
    skillSource: 'workbuddy',
    label: 'WorkBuddy (~/.workbuddy/skills)',
    relRoot: ['.workbuddy', 'skills']
  },
  {
    id: 'omp',
    agentId: 'omp',
    skillSource: 'omp',
    label: 'OMP (~/.omp/agent/skills)',
    relRoot: ['.omp', 'agent', 'skills']
  },
  {
    id: 'grok',
    agentId: 'grok',
    skillSource: 'grok',
    label: 'Grok (~/.grok/skills)',
    relRoot: ['.grok', 'skills']
  },
  {
    id: 'kimi',
    agentId: 'kimi',
    skillSource: 'kimi',
    label: 'Kimi CLI (~/.kimi/skills)',
    relRoot: ['.kimi', 'skills']
  }
];

export type AgentMcpConfigFormat = 'json-mcpServers' | 'json-opencode' | 'toml-codex';

export interface AgentMcpConfigSpec {
  id: string;
  agentId: string;
  source: DiscoveredMcpServer['source'];
  label: string;
  relPath: readonly string[];
  format: AgentMcpConfigFormat;
  /** Whether one-click `phasor-workbench` MCP sync writes to this target file. */
  syncTarget: boolean;
}

/**
 * Single declarative registry of home-relative MCP config files across all
 * supported agent CLIs. Consumed by both MCP server discovery and one-click
 * `phasor-workbench` MCP config sync.
 */
export const AGENT_MCP_CONFIG_SPECS: readonly AgentMcpConfigSpec[] = [
  {
    id: 'claude',
    agentId: 'claude',
    source: 'claude',
    label: 'Claude Code (~/.claude.json)',
    relPath: ['.claude.json'],
    format: 'json-mcpServers',
    syncTarget: true
  },
  {
    id: 'antigravity',
    agentId: 'antigravity',
    source: 'antigravity',
    label: 'Antigravity (~/.gemini/antigravity/mcp_config.json)',
    relPath: ['.gemini', 'antigravity', 'mcp_config.json'],
    format: 'json-mcpServers',
    syncTarget: true
  },
  {
    id: 'gemini',
    agentId: 'gemini',
    source: 'gemini',
    label: 'Gemini CLI (~/.gemini/settings.json)',
    relPath: ['.gemini', 'settings.json'],
    format: 'json-mcpServers',
    syncTarget: true
  },
  {
    id: 'codex',
    agentId: 'codex',
    source: 'codex',
    label: 'Codex CLI (~/.codex/config.toml)',
    relPath: ['.codex', 'config.toml'],
    format: 'toml-codex',
    syncTarget: true
  },
  {
    id: 'opencode',
    agentId: 'opencode',
    source: 'opencode',
    label: 'OpenCode (~/.config/opencode/opencode.json)',
    relPath: ['.config', 'opencode', 'opencode.json'],
    format: 'json-opencode',
    syncTarget: true
  },
  {
    id: 'codebuddy',
    agentId: 'codebuddy',
    source: 'codebuddy',
    label: 'CodeBuddy (~/.codebuddy/mcp.json)',
    relPath: ['.codebuddy', 'mcp.json'],
    format: 'json-mcpServers',
    syncTarget: true
  },
  {
    id: 'codebuddy-root',
    agentId: 'codebuddy',
    source: 'codebuddy',
    label: 'CodeBuddy Root (~/.codebuddy.json)',
    relPath: ['.codebuddy.json'],
    format: 'json-mcpServers',
    syncTarget: false
  },
  {
    id: 'workbuddy',
    agentId: 'workbuddy',
    source: 'workbuddy',
    label: 'WorkBuddy (~/.workbuddy/mcp.json)',
    relPath: ['.workbuddy', 'mcp.json'],
    format: 'json-mcpServers',
    syncTarget: true
  },
  {
    id: 'workbuddy-root',
    agentId: 'workbuddy',
    source: 'workbuddy',
    label: 'WorkBuddy Root (~/.workbuddy.json)',
    relPath: ['.workbuddy.json'],
    format: 'json-mcpServers',
    syncTarget: false
  },
  {
    id: 'omp',
    agentId: 'omp',
    source: 'omp',
    label: 'OMP (~/.omp/agent/mcp.json)',
    relPath: ['.omp', 'agent', 'mcp.json'],
    format: 'json-mcpServers',
    syncTarget: true
  },
  {
    id: 'grok',
    agentId: 'grok',
    source: 'grok',
    label: 'Grok (~/.grok/config.toml)',
    relPath: ['.grok', 'config.toml'],
    format: 'toml-codex',
    syncTarget: true
  },
  {
    id: 'kimi',
    agentId: 'kimi',
    source: 'kimi',
    label: 'Kimi CLI (~/.kimi/mcp.json)',
    relPath: ['.kimi', 'mcp.json'],
    format: 'json-mcpServers',
    syncTarget: true
  }
];

/**
 * Canonical API-key environment variable names per agent ID.
 * Centralizes env wiring so task runs and Bot Fleet turns never drift apart.
 */
export const AGENT_API_KEY_ENV_MAP: Readonly<Record<string, readonly string[]>> = {
  claude: ['ANTHROPIC_API_KEY'],
  codex: ['OPENAI_API_KEY'],
  gemini: ['GEMINI_API_KEY'],
  codebuddy: ['CODEBUDDY_API_KEY'],
  workbuddy: ['CODEBUDDY_API_KEY', 'WORKBUDDY_API_KEY'],
  grok: ['XAI_API_KEY'],
  kimi: ['KIMI_API_KEY'],
  opencode: ['OPENAI_API_KEY'],
  pi: ['ANTHROPIC_API_KEY'],
  omp: ['OPENAI_API_KEY']
};

export function buildAgentApiKeyEnv(
  agentId: string,
  apiKey?: string | null
): Record<string, string> {
  const trimmed = apiKey?.trim();
  if (!trimmed) return {};
  const keys = AGENT_API_KEY_ENV_MAP[agentId] ?? [];
  const env: Record<string, string> = {};
  for (const key of keys) {
    env[key] = trimmed;
  }
  return env;
}

const OPENAI_DEFAULT_PROTOCOL_AGENTS = new Set([
  'codex',
  'grok',
  'codebuddy',
  'workbuddy',
  'dsh',
  'opencode',
  'omp'
]);

export function getAgentDefaultProviderProtocol(agentId: string): 'openai' | 'anthropic' {
  return OPENAI_DEFAULT_PROTOCOL_AGENTS.has(agentId) ? 'openai' : 'anthropic';
}
