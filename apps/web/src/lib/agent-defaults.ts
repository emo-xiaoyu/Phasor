import {
  type AgentDetection,
  type AgentId,
  type PhasorSettings,
  type QuotaProfile,
  type ReasoningEffort,
  resolveProviderEndpointForAgent,
  type UnifiedProvider
} from '@phasor/protocol';

export interface ResolvedAgentSelection {
  profileId: string | null;
  provider: UnifiedProvider | undefined;
  model: string | null;
  reasoningEffort: ReasoningEffort;
}

/**
 * Resolves the persisted default provider/profile, model, and reasoning effort
 * for an agent, honoring the user's last explicit selection stored in
 * `settings.engines[agentId]`.
 */
export function resolveAgentSelectionDefaults(
  agentId: AgentId,
  settings: PhasorSettings,
  agents: AgentDetection[],
  quotas: QuotaProfile[]
): ResolvedAgentSelection {
  const targetAgent = agents.find((a) => a.id === agentId);
  const engineCfg = settings.engines[agentId];
  const enabledProviders = (settings.providers ?? []).filter(
    (p) =>
      p.enabled &&
      (p.hasApiKey || Boolean(p.apiKey)) &&
      p.targetAgents.includes(agentId) &&
      Boolean(resolveProviderEndpointForAgent(p, agentId))
  );
  const agentProfiles = quotas.filter((q) => q.agentId === agentId);

  let profileId: string | null = null;
  let provider: UnifiedProvider | undefined;

  const savedProfileId = engineCfg?.defaultProfileId;
  if (savedProfileId?.startsWith('provider:')) {
    const provId = savedProfileId.slice('provider:'.length);
    provider = enabledProviders.find((p) => p.id === provId);
    if (provider) {
      profileId = `provider:${provider.id}`;
    }
  } else if (savedProfileId) {
    const matched = agentProfiles.find((q) => q.id === savedProfileId);
    if (matched) {
      profileId = matched.id;
    }
  }

  if (!profileId && !provider) {
    if (
      targetAgent &&
      (targetAgent.authStatus === 'unauthenticated' || targetAgent.authStatus === 'proxy_offline') &&
      enabledProviders.length > 0
    ) {
      provider = enabledProviders[0];
      profileId = `provider:${provider.id}`;
    } else {
      const defaultNative =
        agentProfiles.find((q) => q.isDefault) ?? agentProfiles[0];
      profileId = defaultNative?.id ?? null;
    }
  }

  const savedModel = engineCfg?.defaultModel?.trim() || null;
  let model: string | null = savedModel;
  if (provider) {
    const provModelIds = new Set(provider.models.map((m) => m.id));
    if (!model || (provModelIds.size > 0 && !provModelIds.has(model))) {
      model = provider.defaultModelId || provider.models[0]?.id || model;
    }
  } else if (!model) {
    model = targetAgent?.defaultModel ?? null;
  }

  return {
    profileId,
    provider,
    model,
    reasoningEffort: engineCfg?.reasoningEffort ?? 'medium'
  };
}
