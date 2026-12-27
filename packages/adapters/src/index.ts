import type { AgentDetection, AgentId, BuiltinAgentId } from '@phasor/protocol';
import { getCustomAcpAdapter, listCustomAcpAdapters } from './acp-registry.js';
import { antigravityAdapter } from './antigravity.js';
import { claudeAdapter } from './claude.js';
import { codebuddyAdapter } from './codebuddy.js';
import { codexAdapter } from './codex.js';
import {
  discoverAgentsAsync,
  getCachedAgents,
  getCachedDefaultModel,
  setDiscoveryCacheFile
} from './discovery.js';
import { dshAdapter } from './dsh.js';
import { geminiAdapter } from './gemini.js';
import { grokAdapter } from './grok.js';
import { getAgentLifecycleMeta } from './lifecycle.js';
import { ompAdapter } from './omp.js';
import { opencodeAdapter } from './opencode.js';
import { piAdapter } from './pi.js';
import {
  clearResolvedBinaryCache,
  getDetectedSystemProxy,
  resolveCommand,
  setCustomCommandPaths,
  setRuntimeProxySettings
} from './process-helper.js';
import { simulatorAdapter } from './simulator.js';
import type { AgentAdapter } from './types.js';
import { resolveWorkBuddyCliPath, workbuddyAdapter } from './workbuddy.js';

export * from './acp-registry.js';
export * from './antigravity.js';
export * from './balance-probe.js';
export * from './codebuddy.js';
export * from './codex.js';
export * from './discovery.js';
export * from './ecosystem-registry.js';
export * from './gemini.js';
export * from './grok.js';
export * from './lifecycle.js';
export * from './omp.js';
export * from './provider-helper.js';
export * from './transports/acp.js';
export * from './transports/transport-jsonrpc.js';
export * from './types.js';
export * from './workbuddy.js';

const BUILTIN_ADAPTERS: Record<BuiltinAgentId, AgentAdapter> = {
  antigravity: antigravityAdapter,
  claude: claudeAdapter,
  codex: codexAdapter,
  pi: piAdapter,
  dsh: dshAdapter,
  gemini: geminiAdapter,
  opencode: opencodeAdapter,
  codebuddy: codebuddyAdapter,
  workbuddy: workbuddyAdapter,
  omp: ompAdapter,
  grok: grokAdapter,
  simulator: simulatorAdapter
};

export function getAdapter(id: AgentId): AgentAdapter {
  const builtin = BUILTIN_ADAPTERS[id as BuiltinAgentId];
  if (builtin) return builtin;
  const custom = getCustomAcpAdapter(id);
  if (custom) return custom;
  throw new Error(`Unknown agent adapter: ${id}`);
}

export function hasAdapter(id: AgentId): boolean {
  return Boolean(BUILTIN_ADAPTERS[id as BuiltinAgentId] || getCustomAcpAdapter(id));
}

export function listAdapters(): AgentAdapter[] {
  return [...Object.values(BUILTIN_ADAPTERS), ...listCustomAcpAdapters()];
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
    const lifecycle = getAgentLifecycleMeta(adapter.id);
    const lifecycleFields = {
      canInstall: lifecycle.canInstall,
      installCommand: lifecycle.installCommand ?? adapter.installCommandHint ?? null,
      supportsMirrorInstall: lifecycle.supportsMirrorInstall,
      supportsOAuthLogin: lifecycle.supportsOAuthLogin,
      supportsDeviceAuth: lifecycle.supportsDeviceAuth,
      supportsApiKeyInAccounts: lifecycle.supportsApiKeyInAccounts,
      oauthProviders: lifecycle.oauthProviders,
      consoleKeyUrl: lifecycle.consoleKeyUrl,
      latestVersion: null,
      updateAvailable: false,
      updateCheckedAt: null,
      isCustomAcp: Boolean(adapter.isCustomAcp),
      acpProtocolMode:
        adapter.acpProtocolMode ??
        (adapter.mode === 'builtin'
          ? 'builtin'
          : adapter.isCustomAcp
            ? 'custom_acp'
            : adapter.transport === 'acp'
              ? 'native_acp'
              : 'hybrid_bridge'),
      acpCommandArgs: adapter.acpCommandArgs ?? [],
      description: adapter.description ?? null
    };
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
        quotaResetCards: null,
        balanceInfo: null,
        models: adapter.models ?? [],
        defaultModel: adapter.defaultModel ?? null,
        ...lifecycleFields
      };
    }
    const found =
      adapter.id === 'workbuddy'
        ? resolveWorkBuddyCliPath()
        : adapter.commandName
          ? resolveCommand(adapter.commandName)
          : null;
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
      quotaResetCards: null,
      balanceInfo: null,
      models: adapter.models ?? [],
      defaultModel: adapter.defaultModel ?? null,
      ...lifecycleFields
    };
  });
}

export async function detectAgentsLive(opts?: {
  forceRefresh?: boolean;
  allowAntigravityCliProbe?: boolean;
  activeEnvByAgent?: Partial<Record<AgentId, Record<string, string>>>;
  allProfileEnvsByAgent?: Partial<Record<AgentId, Array<Record<string, string>>>>;
  dismissedAccountIds?: string[];
}): Promise<AgentDetection[]> {
  return discoverAgentsAsync(listAdapters(), opts);
}

export {
  buildSubprocessEnv,
  getCustomCommandPath,
  killChildProcessTree,
  normalizeWindowsShellSpawn,
  quoteWindowsCmdArg,
  resolveSpawnTarget
} from './process-helper.js';
export {
  clearResolvedBinaryCache,
  getCachedAgents,
  getCachedDefaultModel,
  getDetectedSystemProxy,
  setCustomCommandPaths,
  setDiscoveryCacheFile,
  setRuntimeProxySettings
};
