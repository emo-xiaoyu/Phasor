import {
  type AgentDetection,
  DEFAULT_SETTINGS,
  type PhasorSettings,
  type QuotaProfile
} from '@phasor/protocol';
import { describe, expect, it } from 'vitest';
import { resolveAgentSelectionDefaults } from '../lib/agent-defaults';

describe('resolveAgentSelectionDefaults', () => {
  const agents: AgentDetection[] = [
    {
      id: 'claude',
      label: 'Claude Code',
      available: true,
      mode: 'cli',
      authStatus: 'ready',
      defaultModel: 'claude-sonnet-4-6',
      models: [
        {
          id: 'claude-sonnet-4-6',
          label: 'Claude Sonnet 4.6',
          isDefault: true,
          supportedEfforts: []
        }
      ],
      hasQuotaData: false
    } as unknown as AgentDetection
  ];

  const quotas: QuotaProfile[] = [
    {
      id: 'quota-claude-default',
      name: 'Claude Local Auth',
      agentId: 'claude',
      isDefault: true,
      quotaUsedPercent: 0,
      status: 'healthy',
      envOverrides: {}
    } as unknown as QuotaProfile
  ];

  it('restores saved third-party provider and model when switching back to agent', () => {
    const settings: PhasorSettings = {
      ...DEFAULT_SETTINGS,
      providers: [
        {
          id: 'prov-zai-glm',
          presetId: 'zai-glm',
          name: 'Z.ai GLM Coding Plan',
          protocol: 'anthropic',
          baseUrl: 'https://open.bigmodel.cn/api/anthropic',
          apiKey: '',
          hasApiKey: true,
          enabled: true,
          targetAgents: ['claude'],
          defaultModelId: 'glm-5.4',
          smallModelId: '',
          newApiQuotaCheck: false,
          verified: true,
          models: [
            {
              id: 'glm-5.4',
              label: 'GLM-5.4',
              contextWindow: '200K',
              maxOutput: '64K',
              reasoningEfforts: ['low', 'medium', 'high'],
              supportsVision: false
            }
          ]
        }
      ],
      engines: {
        ...DEFAULT_SETTINGS.engines,
        claude: {
          ...DEFAULT_SETTINGS.engines.claude,
          defaultProfileId: 'provider:prov-zai-glm',
          defaultModel: 'glm-5.4',
          reasoningEffort: 'high'
        }
      }
    };

    const resolved = resolveAgentSelectionDefaults('claude', settings, agents, quotas);
    expect(resolved.profileId).toBe('provider:prov-zai-glm');
    expect(resolved.provider?.id).toBe('prov-zai-glm');
    expect(resolved.model).toBe('glm-5.4');
    expect(resolved.reasoningEffort).toBe('high');
  });

  it('falls back to native default profile when saved provider is disabled', () => {
    const settings: PhasorSettings = {
      ...DEFAULT_SETTINGS,
      providers: [
        {
          id: 'prov-zai-glm',
          presetId: 'zai-glm',
          name: 'Z.ai GLM Coding Plan',
          protocol: 'anthropic',
          baseUrl: 'https://open.bigmodel.cn/api/anthropic',
          apiKey: '',
          hasApiKey: true,
          enabled: false,
          targetAgents: ['claude'],
          defaultModelId: 'glm-5.4',
          smallModelId: '',
          newApiQuotaCheck: false,
          verified: true,
          models: [
            {
              id: 'glm-5.4',
              label: 'GLM-5.4',
              contextWindow: '200K',
              maxOutput: '64K',
              reasoningEfforts: [],
              supportsVision: false
            }
          ]
        }
      ],
      engines: {
        ...DEFAULT_SETTINGS.engines,
        claude: {
          ...DEFAULT_SETTINGS.engines.claude,
          defaultProfileId: 'provider:prov-zai-glm',
          defaultModel: null
        }
      }
    };

    const resolved = resolveAgentSelectionDefaults('claude', settings, agents, quotas);
    expect(resolved.profileId).toBe('quota-claude-default');
    expect(resolved.provider).toBeUndefined();
    expect(resolved.model).toBe('claude-sonnet-4-6');
  });
});
