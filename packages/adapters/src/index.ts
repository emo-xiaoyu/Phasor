import type { AgentDetection, AgentId } from '@phasor/protocol';
import { antigravityAdapter } from './antigravity.js';
import { claudeAdapter } from './claude.js';
import { codexAdapter } from './codex.js';
import { discoverAgentsAsync, getCachedAgents, getCachedDefaultModel, setDiscoveryCacheFile } from './discovery.js';
import { dshAdapter } from './dsh.js';
import { geminiAdapter } from './gemini.js';
import { opencodeAdapter } from './opencode.js';
import { piAdapter } from './pi.js';
import { getDetectedSystemProxy, resolveCommand, setRuntimeProxySettings } from './process-helper.js';
import { simulatorAdapter } from './simulator.js';
import type { AgentAdapter } from './types.js';

export * from './types.js';
export * from './discovery.js';
export * from './provider-helper.js';
export * from './transports/acp.js';
export * from './transports/http-sse.js';
export * from './transports/transport-jsonrpc.js';

const ADAPTERS: Record<AgentId, AgentAdapter> = {
  antigravity: antigravityAdapter,
  claude: claudeAdapter,
  codex: codexAdapter,
  pi: piAdapter,
  dsh: dshAdapter,
  gemini: geminiAdapter,
  opencode: opencodeAdapter,
  simulator: simulatorAdapter
};

export function getAdapter(id: AgentId): AgentAdapter {
  return ADAPTERS[id];
}

export function listAdapters(): AgentAdapter[] {
  return Object.values(ADAPTERS);
}

const DEFAULT_CAPABILITIES = {
  supportsEffort: false,
  supportsMode: false,
  supportsResume: false,
  supportsFork: false,
  supportsApproval: false,
  supportsAcpFallback: false,
  supportedTransports: ['native' as const]
};

export function detectAgents(): AgentDetection[] {
  return listAdapters().map((adapter) => {
    const capabilities = adapter.capabilities ?? DEFAULT_CAPABILITIES;
    if (adapter.mode === 'builtin') {
      return {
        id: adapter.id,
        label: adapter.label,
        available: true,
        commandPath: 'builtin',
        mode: 'builtin',
        transport: adapter.transport,
        tier: adapter.tier,
        capabilities,
        version: 'builtin',
        authStatus: 'ready',
        statusDetail: null,
        configFilePath: null,
        accounts: [],
        activeAccountLabel: null,
        hasQuotaData: false,
        liveQuotaPercent: null,
        quotaWindowPrimary: null,
        quotaWindowSecondary: null,
        models: adapter.models ?? [],
        defaultModel: adapter.defaultModel ?? null
      };
    }
    const found = adapter.commandName ? resolveCommand(adapter.commandName) : null;
    return {
      id: adapter.id,
      label: adapter.label,
      available: Boolean(found),
      commandPath: found,
      mode: 'cli',
      transport: adapter.transport,
      tier: adapter.tier,
      capabilities,
      version: null,
      authStatus: found ? 'ready' : 'not_installed',
      statusDetail: null,
      configFilePath: null,
      accounts: [],
      activeAccountLabel: null,
      hasQuotaData: false,
      liveQuotaPercent: null,
      quotaWindowPrimary: null,
      quotaWindowSecondary: null,
      models: adapter.models ?? [],
      defaultModel: adapter.defaultModel ?? null
    };
  });
}

export async function detectAgentsLive(opts?: { forceRefresh?: boolean }): Promise<AgentDetection[]> {
  return discoverAgentsAsync(listAdapters(), opts);
}

export { getCachedAgents, getCachedDefaultModel, getDetectedSystemProxy, setDiscoveryCacheFile, setRuntimeProxySettings };
