import {
  type AgentId,
  getTokenPlanTiersForPreset,
  type ProtocolBaseUrls,
  type ProviderModelSpec,
  type ProviderProtocol,
  resolveProviderEndpointForAgent,
  type TokenPlanTierSpec,
  type UnifiedProvider
} from '@phasor/protocol';
import {
  Activity,
  Check,
  Download,
  Layers,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Wallet,
  X
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../../api';
import { useI18n } from '../../i18n';
import { usePhasorStore } from '../../store';
import { AgentBrandIcon, ProviderBrandIcon } from '../AgentBrandIcon';
import { TokenPlanUsageStrip } from './TokenPlanUsageStrip';

interface ProviderPreset {
  presetId: string;
  name: string;
  baseUrl: string;
  protocol: ProviderProtocol;
  protocolBaseUrls?: ProtocolBaseUrls;
  badge: string;
  defaultModels: ProviderModelSpec[];
  defaultTargets: AgentId[];
}

const PROVIDER_PRESETS: ProviderPreset[] = [
  {
    presetId: 'volcengine-agent',
    name: '火山方舟 Agent Plan',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/plan',
    protocol: 'anthropic',
    protocolBaseUrls: {
      anthropic: 'https://ark.cn-beijing.volces.com/api/plan',
      openai: 'https://ark.cn-beijing.volces.com/api/v3',
      'openai-responses': 'https://ark.cn-beijing.volces.com/api/v3'
    },
    badge: '火山',
    defaultModels: [
      {
        id: 'doubao-seed-code',
        label: 'Doubao Seed Code',
        contextWindow: '256k',
        maxOutput: '16k',
        reasoningEfforts: ['low', 'high'],
        supportsVision: true
      }
    ],
    defaultTargets: ['claude', 'codex', 'opencode', 'pi', 'omp', 'dsh', 'codebuddy']
  },
  {
    presetId: 'volcengine-coding',
    name: '火山方舟 Coding Plan',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/coding',
    protocol: 'anthropic',
    protocolBaseUrls: {
      anthropic: 'https://ark.cn-beijing.volces.com/api/coding',
      openai: 'https://ark.cn-beijing.volces.com/api/coding/v3',
      'openai-responses': 'https://ark.cn-beijing.volces.com/api/coding/v3'
    },
    badge: '火山',
    defaultModels: [
      {
        id: 'ark-code-latest',
        label: 'Ark Code Latest',
        contextWindow: '256k',
        maxOutput: '16k',
        reasoningEfforts: ['low', 'high'],
        supportsVision: false
      }
    ],
    defaultTargets: ['claude', 'codex', 'opencode', 'pi', 'omp', 'dsh', 'codebuddy']
  },
  {
    presetId: 'zhipu-glm',
    name: '智谱 GLM Coding Plan',
    baseUrl: 'https://open.bigmodel.cn/api/anthropic',
    protocol: 'anthropic',
    protocolBaseUrls: {
      anthropic: 'https://open.bigmodel.cn/api/anthropic',
      openai: 'https://open.bigmodel.cn/api/coding/paas/v4',
      'openai-responses': 'https://open.bigmodel.cn/api/coding/paas/v4'
    },
    badge: 'GLM',
    defaultModels: [
      {
        id: 'glm-5',
        label: 'GLM-5',
        contextWindow: '200k',
        maxOutput: '16k',
        reasoningEfforts: ['low', 'high'],
        supportsVision: true
      },
      {
        id: 'glm-4.5-air',
        label: 'GLM-4.5 Air',
        contextWindow: '128k',
        maxOutput: '8k',
        reasoningEfforts: [],
        supportsVision: false
      }
    ],
    defaultTargets: ['claude', 'codex', 'opencode', 'pi', 'omp', 'dsh', 'codebuddy']
  },
  {
    presetId: 'zai-glm',
    name: 'Z.ai GLM Coding Plan',
    baseUrl: 'https://api.z.ai/api/anthropic',
    protocol: 'anthropic',
    protocolBaseUrls: {
      anthropic: 'https://api.z.ai/api/anthropic',
      openai: 'https://api.z.ai/api/coding/paas/v4',
      'openai-responses': 'https://api.z.ai/api/coding/paas/v4'
    },
    badge: 'Z',
    defaultModels: [
      {
        id: 'glm-5.4',
        label: 'GLM-5.4',
        contextWindow: '1M',
        maxOutput: '16k',
        reasoningEfforts: ['low', 'medium', 'high'],
        supportsVision: true
      },
      {
        id: 'glm-5.3',
        label: 'GLM-5.3',
        contextWindow: '1M',
        maxOutput: '16k',
        reasoningEfforts: ['low', 'medium', 'high'],
        supportsVision: true
      },
      {
        id: 'glm-5.3-flash',
        label: 'GLM-5.3 Flash',
        contextWindow: '1M',
        maxOutput: '16k',
        reasoningEfforts: ['low', 'medium', 'high'],
        supportsVision: false
      }
    ],
    defaultTargets: ['claude', 'codex', 'opencode', 'pi', 'omp', 'dsh', 'codebuddy']
  },
  {
    presetId: 'kimi-code',
    name: 'Kimi Code',
    baseUrl: 'https://api.kimi.com/coding',
    protocol: 'anthropic',
    protocolBaseUrls: {
      anthropic: 'https://api.kimi.com/coding',
      openai: 'https://api.kimi.com/coding/v1',
      'openai-responses': 'https://api.kimi.com/coding/v1'
    },
    badge: 'K',
    defaultModels: [
      {
        id: 'kimi-for-coding',
        label: 'Kimi For Coding',
        contextWindow: '256k',
        maxOutput: '16k',
        reasoningEfforts: ['medium', 'high'],
        supportsVision: true
      }
    ],
    defaultTargets: ['claude', 'codex', 'opencode', 'pi', 'omp', 'dsh', 'codebuddy']
  },
  {
    presetId: 'minimax-cn',
    name: 'MiniMax（国内）',
    baseUrl: 'https://api.minimaxi.com/anthropic',
    protocol: 'anthropic',
    protocolBaseUrls: {
      anthropic: 'https://api.minimaxi.com/anthropic',
      openai: 'https://api.minimaxi.com/v1'
    },
    badge: 'MM',
    defaultModels: [
      {
        id: 'MiniMax-M2.5',
        label: 'MiniMax M2.5',
        contextWindow: '200k',
        maxOutput: '16k',
        reasoningEfforts: ['low', 'high'],
        supportsVision: false
      }
    ],
    defaultTargets: ['claude', 'opencode', 'pi', 'omp', 'dsh', 'codebuddy']
  },
  {
    presetId: 'minimax-global',
    name: 'MiniMax（海外）',
    baseUrl: 'https://api.minimax.io/anthropic',
    protocol: 'anthropic',
    protocolBaseUrls: {
      anthropic: 'https://api.minimax.io/anthropic',
      openai: 'https://api.minimax.io/v1'
    },
    badge: 'MM',
    defaultModels: [
      {
        id: 'MiniMax-M2.5',
        label: 'MiniMax M2.5',
        contextWindow: '200k',
        maxOutput: '16k',
        reasoningEfforts: ['low', 'high'],
        supportsVision: false
      }
    ],
    defaultTargets: ['claude', 'opencode', 'pi', 'omp', 'dsh', 'codebuddy']
  },
  {
    presetId: 'bailian',
    name: '阿里云百炼 Token Plan',
    baseUrl: 'https://coding.dashscope.aliyuncs.com/apps/anthropic',
    protocol: 'anthropic',
    protocolBaseUrls: {
      anthropic: 'https://coding.dashscope.aliyuncs.com/apps/anthropic',
      openai: 'https://coding.dashscope.aliyuncs.com/v1',
      'openai-responses': 'https://coding.dashscope.aliyuncs.com/v1'
    },
    badge: '百炼',
    defaultModels: [
      {
        id: 'qwen3-coder-plus',
        label: 'Qwen3 Coder Plus',
        contextWindow: '256k',
        maxOutput: '16k',
        reasoningEfforts: ['medium', 'high'],
        supportsVision: false
      }
    ],
    defaultTargets: ['claude', 'codex', 'opencode', 'pi', 'omp', 'dsh', 'codebuddy']
  },
  {
    presetId: 'deepseek',
    name: 'DeepSeek（按量计费）',
    baseUrl: 'https://api.deepseek.com/anthropic',
    protocol: 'anthropic',
    protocolBaseUrls: {
      anthropic: 'https://api.deepseek.com/anthropic',
      openai: 'https://api.deepseek.com/v1'
    },
    badge: 'DS',
    defaultModels: [
      {
        id: 'deepseek-chat',
        label: 'DeepSeek V3',
        contextWindow: '128k',
        maxOutput: '8k',
        reasoningEfforts: [],
        supportsVision: false
      },
      {
        id: 'deepseek-reasoner',
        label: 'DeepSeek R1',
        contextWindow: '128k',
        maxOutput: '16k',
        reasoningEfforts: ['high'],
        supportsVision: false
      }
    ],
    defaultTargets: ['claude', 'opencode', 'pi', 'omp', 'dsh', 'codebuddy']
  },
  {
    presetId: 'cliproxy',
    name: 'CLIProxyAPI',
    baseUrl: 'http://127.0.0.1:8317/v1',
    protocol: 'openai-responses',
    protocolBaseUrls: {
      anthropic: 'http://127.0.0.1:8317',
      openai: 'http://127.0.0.1:8317/v1',
      'openai-responses': 'http://127.0.0.1:8317/v1'
    },
    badge: 'CLI',
    defaultModels: [],
    defaultTargets: ['claude', 'codex', 'opencode', 'pi', 'omp', 'dsh', 'codebuddy']
  },
  {
    presetId: 'custom',
    name: '自定义服务商',
    baseUrl: '',
    protocol: 'openai',
    protocolBaseUrls: {},
    badge: '+',
    defaultModels: [],
    defaultTargets: ['claude', 'codex']
  }
];

const DISTRIBUTABLE_AGENTS: Array<{ id: AgentId; label: string }> = [
  { id: 'claude', label: 'Claude Code' },
  { id: 'codex', label: 'Codex' },
  { id: 'opencode', label: 'OpenCode' },
  { id: 'codebuddy', label: 'CodeBuddy' },
  { id: 'workbuddy', label: 'WorkBuddy' },
  { id: 'pi', label: 'Pi' },
  { id: 'omp', label: 'OMP' },
  { id: 'grok', label: 'Grok' },
  { id: 'antigravity', label: 'Antigravity' },
  { id: 'gemini', label: 'Gemini CLI' },
  { id: 'dsh', label: 'DeepSeek Harness' }
];

export function ProvidersHubTab() {
  const { settings, providerBalances, saveSettings, refreshProviderBalances } = usePhasorStore();
  const { t, locale } = useI18n();
  const isZh = locale === 'zh';

  const providers = settings.providers ?? [];
  const [refreshingBalances, setRefreshingBalances] = useState(false);

  useEffect(() => {
    void refreshProviderBalances(false);
  }, [refreshProviderBalances]);
  const [selectedPresetId, setSelectedPresetId] = useState<string>(
    providers[0]?.presetId ?? 'zai-glm'
  );
  const [draft, setDraft] = useState<UnifiedProvider>(() => {
    const existing = providers.find((p) => p.presetId === (providers[0]?.presetId ?? 'zai-glm'));
    const preset = PROVIDER_PRESETS.find((p) => p.presetId === (existing?.presetId ?? 'zai-glm'))!;
    if (existing) {
      return {
        ...existing,
        protocolBaseUrls: {
          ...(preset?.protocolBaseUrls ?? {}),
          ...(existing.protocolBaseUrls ?? {}),
          [existing.protocol]: existing.baseUrl
        }
      };
    }
    return {
      id: `prov-${preset.presetId}`,
      presetId: preset.presetId,
      name: preset.name,
      baseUrl: preset.baseUrl,
      apiKey: '',
      protocol: preset.protocol,
      protocolBaseUrls: preset.protocolBaseUrls ?? {},
      enabled: true,
      targetAgents: preset.defaultTargets,
      models: preset.defaultModels,
      defaultModelId: preset.defaultModels[0]?.id ?? '',
      smallModelId: preset.defaultModels[1]?.id ?? preset.defaultModels[0]?.id ?? '',
      newApiQuotaCheck: false,
      verified: false
    };
  });
  const [fetchingModels, setFetchingModels] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const selectPreset = (preset: ProviderPreset) => {
    setSelectedPresetId(preset.presetId);
    setStatusMsg(null);
    const existing = providers.find((p) => p.presetId === preset.presetId);
    const defaultTier = getTokenPlanTiersForPreset(preset.presetId)[0];
    if (existing) {
      setDraft({
        ...existing,
        tokenPlanTier: existing.tokenPlanTier || defaultTier?.id || '',
        tokenPlanUnit: existing.tokenPlanUnit ?? defaultTier?.unit ?? 'requests',
        protocolBaseUrls: {
          ...(preset.protocolBaseUrls ?? {}),
          ...(existing.protocolBaseUrls ?? {}),
          [existing.protocol]: existing.baseUrl
        }
      });
    } else {
      setDraft({
        id: `prov-${preset.presetId}`,
        presetId: preset.presetId,
        name: preset.name,
        baseUrl: preset.baseUrl,
        apiKey: '',
        protocol: preset.protocol,
        protocolBaseUrls: preset.protocolBaseUrls ?? {},
        enabled: true,
        targetAgents: preset.defaultTargets,
        models: preset.defaultModels,
        defaultModelId: preset.defaultModels[0]?.id ?? '',
        smallModelId: preset.defaultModels[1]?.id ?? preset.defaultModels[0]?.id ?? '',
        tokenPlanTier: defaultTier?.id ?? '',
        tokenPlanUnit: defaultTier?.unit ?? 'requests',
        tokenPlanLimit5h: defaultTier?.limit5h ?? null,
        tokenPlanLimitWeekly: defaultTier?.limitWeekly ?? null,
        tokenPlanLimitMonthly: defaultTier?.limitMonthly ?? null,
        newApiQuotaCheck: false,
        verified: false
      });
    }
  };

  const applyTierPreset = (tier: TokenPlanTierSpec) => {
    setDraft((prev) => ({
      ...prev,
      tokenPlanTier: tier.id,
      tokenPlanUnit: tier.unit,
      ...(tier.id !== 'custom'
        ? {
            tokenPlanLimit5h: tier.limit5h ?? null,
            tokenPlanLimitWeekly: tier.limitWeekly ?? null,
            tokenPlanLimitMonthly: tier.limitMonthly ?? null
          }
        : {})
    }));
  };

  const handleFetchModels = async () => {
    setFetchingModels(true);
    setStatusMsg(null);
    try {
      const res = await api.fetchProviderModels({
        providerId: draft.id,
        baseUrl: draft.baseUrl,
        apiKey: draft.apiKey,
        protocol: draft.protocol
      });
      if (res.ok && res.models.length > 0) {
        const fetchedIds = new Set(res.models.map((m) => m.id));
        const nextDefault =
          draft.defaultModelId && fetchedIds.has(draft.defaultModelId)
            ? draft.defaultModelId
            : res.models[0]?.id || '';
        const nextSmall =
          draft.smallModelId && fetchedIds.has(draft.smallModelId)
            ? draft.smallModelId
            : res.models[1]?.id || nextDefault;
        const updatedDraft: UnifiedProvider = {
          ...draft,
          models: res.models,
          defaultModelId: nextDefault,
          smallModelId: nextSmall,
          verified: true
        };
        setDraft(updatedDraft);
        if (
          updatedDraft.apiKey ||
          updatedDraft.hasApiKey ||
          providers.some((p) => p.id === updatedDraft.id)
        ) {
          const exists = providers.some((p) => p.id === updatedDraft.id);
          const next = exists
            ? providers.map((p) => (p.id === updatedDraft.id ? updatedDraft : p))
            : [...providers, updatedDraft];
          await saveSettings({ providers: next });
        }
      }
      setStatusMsg({ ok: res.ok, text: res.detail });
    } catch (err) {
      setStatusMsg({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setFetchingModels(false);
    }
  };

  const handleTestConnection = async () => {
    setTestingConnection(true);
    setStatusMsg(null);
    try {
      const res = await api.testProvider({
        providerId: draft.id,
        baseUrl: draft.baseUrl,
        apiKey: draft.apiKey,
        protocol: draft.protocol,
        modelId: draft.defaultModelId || draft.models[0]?.id || undefined
      });
      if (res.ok) {
        setDraft((prev) => ({ ...prev, verified: true }));
      }
      setStatusMsg({ ok: res.ok, text: res.detail });
    } catch (err) {
      setStatusMsg({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setTestingConnection(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setStatusMsg(null);
    try {
      const exists = providers.some((p) => p.id === draft.id);
      const next = exists
        ? providers.map((p) => (p.id === draft.id ? draft : p))
        : [...providers, draft];
      await saveSettings({ providers: next });
      void refreshProviderBalances(true);
      setStatusMsg({
        ok: true,
        text: isZh
          ? '服务商配置已保存到本地，已分发给勾选的 Agent'
          : 'Provider saved locally and distributed'
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    const next = providers.filter((p) => p.id !== draft.id);
    await saveSettings({ providers: next });
    setStatusMsg({ ok: true, text: isZh ? '已移除该服务商配置' : 'Provider removed' });
  };

  const toggleTargetAgent = (agentId: AgentId) => {
    setDraft((prev) => {
      const has = prev.targetAgents.includes(agentId);
      return {
        ...prev,
        targetAgents: has
          ? prev.targetAgents.filter((a) => a !== agentId)
          : [...prev.targetAgents, agentId]
      };
    });
  };

  return (
    <div className="space-y-5 text-xs">
      <div>
        <h3 className="text-base font-bold text-slate-900">
          {isZh ? '服务商' : 'Model Providers'}
        </h3>
        <p className="mt-0.5 text-[11px] text-slate-500">
          {isZh
            ? '让各个 Agent 共用第三方编程套餐或自定义模型 Key（如火山方舟、智谱 GLM、Kimi Code、DeepSeek 等），配置一次即可按需分发给多个 Agent。'
            : 'Configure third-party coding plan API keys once in Phasor and distribute them to any supported agents without modifying native CLI config files.'}
        </p>
      </div>

      {/* Preset Cards Grid */}
      <div>
        <div className="mb-2 flex items-center justify-between text-[11px]">
          <span className="font-semibold text-slate-700">{isZh ? '套餐预设' : 'Presets'}</span>
          <div className="flex items-center gap-2">
            <span className="text-slate-400">
              {providers.filter((p) => p.enabled && (p.hasApiKey || p.apiKey)).length}{' '}
              {isZh ? '个已配置' : 'configured'}
            </span>
            <button
              type="button"
              disabled={refreshingBalances}
              onClick={async () => {
                setRefreshingBalances(true);
                try {
                  await refreshProviderBalances(true);
                } finally {
                  setRefreshingBalances(false);
                }
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${refreshingBalances ? 'animate-spin' : ''}`} />
              <span>{isZh ? '刷新余额 / 额度' : 'Refresh Balances'}</span>
            </button>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {PROVIDER_PRESETS.map((preset) => {
            const saved = providers.find((p) => p.presetId === preset.presetId);
            const configured = Boolean(saved && (saved.hasApiKey || saved.apiKey));
            const bal = saved ? providerBalances[saved.id] : undefined;
            const active = selectedPresetId === preset.presetId;
            return (
              <button
                key={preset.presetId}
                type="button"
                onClick={() => selectPreset(preset)}
                className={`flex flex-col items-start rounded-xl border p-3 text-left transition ${
                  active
                    ? 'border-sky-400 bg-sky-50/50 ring-2 ring-sky-500/15'
                    : 'border-slate-200/90 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-1.5">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-slate-200/80 bg-white shadow-2xs">
                      <ProviderBrandIcon
                        presetId={preset.presetId}
                        name={preset.name}
                        baseUrl={preset.baseUrl}
                        size={15}
                      />
                    </span>
                    <span className="truncate text-[11px] font-semibold text-slate-900">
                      {preset.name}
                    </span>
                  </div>
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-medium ${
                      configured ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-400'
                    }`}
                  >
                    {configured ? (isZh ? '已配置' : 'Ready') : isZh ? '未配置' : 'Unset'}
                  </span>
                </div>
                <span className="mt-1.5 w-full truncate font-mono text-[10px] text-slate-400">
                  {preset.baseUrl || (isZh ? '自己填地址、Key 和模型' : 'Custom endpoint & key')}
                </span>
                {(bal?.summaryText || bal?.tierLabel) && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-1">
                    {bal.tierLabel && (
                      <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[9.5px] font-semibold text-indigo-700">
                        {bal.tierLabel}
                      </span>
                    )}
                    {bal.summaryText && (
                      <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-emerald-700">
                        <Wallet className="h-2.5 w-2.5" />
                        {bal.summaryText}
                      </span>
                    )}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Provider Editor */}
      <div className="space-y-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-slate-200/80 bg-slate-50">
              <ProviderBrandIcon
                presetId={draft.presetId}
                name={draft.name}
                baseUrl={draft.baseUrl}
                size={16}
              />
            </span>
            <span className="text-sm font-bold text-slate-900">{draft.name}</span>
            {providerBalances[draft.id]?.summaryText && (
              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-700">
                <Wallet className="h-3 w-3" />
                {providerBalances[draft.id].summaryText}
              </span>
            )}
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 text-[11px] font-medium text-slate-700">
            <input
              type="checkbox"
              checked={draft.enabled}
              onChange={(e) => setDraft((prev) => ({ ...prev, enabled: e.target.checked }))}
              className="rounded border-slate-300 text-sky-600"
            />
            <span>{isZh ? '启用分发' : 'Enabled'}</span>
          </label>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-700">
              {isZh ? '名称' : 'Name'}
            </label>
            <input
              value={draft.name}
              onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 outline-none focus:border-sky-400 focus:bg-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-700">
              {isZh ? '主接口协议' : 'Primary Protocol'}
            </label>
            <select
              value={draft.protocol}
              onChange={(e) => {
                const nextProto = e.target.value as ProviderProtocol;
                setDraft((prev) => {
                  const nextUrls: ProtocolBaseUrls = {
                    ...(prev.protocolBaseUrls ?? {}),
                    [prev.protocol]: prev.baseUrl
                  };
                  const preset = PROVIDER_PRESETS.find((p) => p.presetId === prev.presetId);
                  const nextBaseUrl =
                    nextUrls[nextProto] ?? preset?.protocolBaseUrls?.[nextProto] ?? prev.baseUrl;
                  return {
                    ...prev,
                    protocol: nextProto,
                    baseUrl: nextBaseUrl,
                    protocolBaseUrls: nextUrls
                  };
                });
              }}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 outline-none focus:border-sky-400 focus:bg-white"
            >
              <option value="openai">
                {isZh ? 'OpenAI 协议（Chat Completions）' : 'OpenAI (Chat Completions)'}
              </option>
              <option value="openai-responses">
                {isZh ? 'OpenAI 协议（Responses）' : 'OpenAI (Responses)'}
              </option>
              <option value="anthropic">
                {isZh ? 'Anthropic 协议（Messages）' : 'Anthropic (Messages)'}
              </option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-[11px] font-medium text-slate-700">
              {isZh ? '主接口地址（Base URL）' : 'Primary Base URL'}
            </label>
            <input
              value={draft.baseUrl}
              onChange={(e) => {
                const val = e.target.value;
                setDraft((prev) => ({
                  ...prev,
                  baseUrl: val,
                  protocolBaseUrls: {
                    ...(prev.protocolBaseUrls ?? {}),
                    [prev.protocol]: val
                  }
                }));
              }}
              placeholder="https://api.example.com/anthropic"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-900 outline-none focus:border-sky-400 focus:bg-white"
            />
          </div>

          {/* Multi-Protocol Endpoint Mapping */}
          <div className="sm:col-span-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-700">
                {isZh
                  ? '多协议接口地址（按 Agent 协议自动路由）'
                  : 'Multi-Protocol Endpoints (Auto-Routed per Agent)'}
              </span>
              <span className="text-[10px] text-slate-400">
                {isZh
                  ? '可同时填写三种协议，自动匹配 Claude / Codex / DSH 等'
                  : 'Configure up to 3 protocols for simultaneous agent distribution'}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2">
              {(
                [
                  {
                    key: 'anthropic' as const,
                    label: isZh ? 'Anthropic Messages' : 'Anthropic Messages',
                    hint: 'Claude / OpenCode / Pi'
                  },
                  {
                    key: 'openai' as const,
                    label: isZh ? 'OpenAI Chat Completions' : 'OpenAI Chat Completions',
                    hint: 'DSH / Codex / OpenCode / Pi'
                  },
                  {
                    key: 'openai-responses' as const,
                    label: isZh ? 'OpenAI Responses' : 'OpenAI Responses',
                    hint: 'Codex'
                  }
                ] as const
              ).map((entry) => {
                const val =
                  draft.protocol === entry.key
                    ? draft.baseUrl
                    : (draft.protocolBaseUrls?.[entry.key] ?? '');
                return (
                  <div
                    key={entry.key}
                    className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-2"
                  >
                    <div className="w-44 shrink-0 text-[10.5px]">
                      <span className="font-medium text-slate-700">{entry.label}</span>
                      <span className="ml-1 text-[9.5px] text-slate-400">({entry.hint})</span>
                    </div>
                    <input
                      value={val}
                      onChange={(e) => {
                        const nextVal = e.target.value;
                        setDraft((prev) => ({
                          ...prev,
                          ...(prev.protocol === entry.key ? { baseUrl: nextVal } : {}),
                          protocolBaseUrls: {
                            ...(prev.protocolBaseUrls ?? {}),
                            [entry.key]: nextVal
                          }
                        }));
                      }}
                      placeholder={isZh ? '留空表示不启用该协议' : 'Leave blank if unsupported'}
                      className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[10.5px] text-slate-800 outline-none focus:border-sky-400"
                    />
                  </div>
                );
              })}
            </div>
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-[11px] font-medium text-slate-700">API Key</label>
            <input
              type="password"
              value={draft.apiKey}
              onChange={(e) => setDraft((prev) => ({ ...prev, apiKey: e.target.value }))}
              placeholder={isZh ? '输入套餐或服务商 API Key' : 'Enter API Key'}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-900 outline-none focus:border-sky-400 focus:bg-white"
            />
            <p className="mt-1 text-[10px] text-slate-400">
              {isZh
                ? '仅保存在本机 Phasor 配置里，不改写各 Agent 原始配置文件，启动子进程时按需注入内存。'
                : 'Stored locally in Phasor only; never overwrites native CLI configs and injected into child process memory on demand.'}
            </p>
          </div>
        </div>

        {/* Live Token Plan / Balance Usage Strip */}
        {providerBalances[draft.id] && (
          <TokenPlanUsageStrip balance={providerBalances[draft.id]} isZh={isZh} />
        )}

        {/* Token Plan Tier Selector & Editable Window Quotas */}
        {(() => {
          const tiers = getTokenPlanTiersForPreset(draft.presetId);
          const detectedTierId = providerBalances[draft.id]?.tierLabel
            ? tiers.find((t) =>
                providerBalances[draft.id]!.tierLabel!.toLowerCase().includes(t.id.toLowerCase())
              )?.id
            : undefined;
          const activeTierId = draft.tokenPlanTier || detectedTierId || tiers[0]?.id || '';
          const showLimits = activeTierId !== 'payg';
          return (
            <div className="space-y-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-800">
                  <Layers className="h-3.5 w-3.5 text-indigo-600" />
                  <span>
                    {isZh ? 'Token Plan 套餐档位与周期额度' : 'Token Plan Tier & Window Limits'}
                  </span>
                </div>
                <span className="text-[10px] text-slate-400">
                  {isZh
                    ? '支持官方实时接口自动覆盖；无公开查询接口时按所选档位 + 本机调用实时统计用量与余量'
                    : 'Live API takes precedence when supported; otherwise tracks rolling usage vs. selected tier'}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {tiers.map((tier) => {
                  const selected = activeTierId === tier.id;
                  return (
                    <button
                      key={tier.id}
                      type="button"
                      onClick={() => applyTierPreset(tier)}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                        selected
                          ? 'border-indigo-400 bg-indigo-50 font-semibold text-indigo-900 shadow-2xs'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      {isZh ? tier.labelZh : tier.labelEn}
                    </button>
                  );
                })}
              </div>

              {showLimits && (
                <div className="grid grid-cols-2 gap-2 pt-1 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-[10px] font-medium text-slate-500">
                      {isZh ? '计量单位' : 'Quota Unit'}
                    </label>
                    <select
                      value={draft.tokenPlanUnit ?? 'requests'}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          tokenPlanUnit: e.target.value as 'requests' | 'prompts' | 'tokens'
                        }))
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] text-slate-800 outline-none focus:border-sky-400"
                    >
                      <option value="prompts">{isZh ? 'Prompts / 轮次' : 'Prompts'}</option>
                      <option value="requests">{isZh ? '请求次数 (次)' : 'Requests'}</option>
                      <option value="tokens">{isZh ? 'Tokens 数量' : 'Tokens'}</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] font-medium text-slate-500">
                      {isZh ? '5h 窗口上限' : '5h Window Limit'}
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={draft.tokenPlanLimit5h ?? ''}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          tokenPlanLimit5h: e.target.value ? Number(e.target.value) : null
                        }))
                      }
                      placeholder={isZh ? '留空不限' : 'Optional'}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-800 outline-none focus:border-sky-400"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] font-medium text-slate-500">
                      {isZh ? '本周上限' : 'Weekly Limit'}
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={draft.tokenPlanLimitWeekly ?? ''}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          tokenPlanLimitWeekly: e.target.value ? Number(e.target.value) : null
                        }))
                      }
                      placeholder={isZh ? '留空不限' : 'Optional'}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-800 outline-none focus:border-sky-400"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] font-medium text-slate-500">
                      {isZh ? '本月上限' : 'Monthly Limit'}
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={draft.tokenPlanLimitMonthly ?? ''}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          tokenPlanLimitMonthly: e.target.value ? Number(e.target.value) : null
                        }))
                      }
                      placeholder={isZh ? '留空不限' : 'Optional'}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-800 outline-none focus:border-sky-400"
                    />
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {/* Agent Distribution Checkboxes */}
        <div className="space-y-2 border-t border-slate-100 pt-3">
          <div className="text-[11px] font-semibold text-slate-800">
            {isZh ? '分发给以下 Agent 使用' : 'Distribute to Agents'}
          </div>
          <div className="flex flex-wrap gap-2">
            {DISTRIBUTABLE_AGENTS.map((a) => {
              const checked = draft.targetAgents.includes(a.id);
              const resolvedEp = resolveProviderEndpointForAgent(draft, a.id);
              const isNativeOnly = a.id === 'gemini' || a.id === 'antigravity';
              const incompatible = !resolvedEp;
              const badgeText = isNativeOnly
                ? isZh
                  ? '仅原生 API'
                  : 'Native only'
                : a.id === 'codex'
                  ? '需 OpenAI'
                  : a.id === 'claude'
                    ? '需 Anthropic'
                    : null;
              return (
                <button
                  key={a.id}
                  type="button"
                  disabled={isNativeOnly}
                  title={
                    isNativeOnly
                      ? isZh
                        ? `${a.label} 仅支持其官方原生接口，无法通过第三方 OpenAI/Anthropic 服务商分发`
                        : `${a.label} only supports its native Google API and cannot use third-party OpenAI/Anthropic providers`
                      : incompatible
                        ? isZh
                          ? `请在上方「多协议接口地址」中为 ${a.label} 填写对应协议地址`
                          : `Add a compatible protocol URL above for ${a.label}`
                        : undefined
                  }
                  onClick={() => !isNativeOnly && toggleTargetAgent(a.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-medium transition ${
                    isNativeOnly
                      ? 'cursor-not-allowed border-slate-200/70 bg-slate-50/70 text-slate-400 opacity-70'
                      : checked
                        ? incompatible
                          ? 'border-amber-300 bg-amber-50 text-amber-900'
                          : 'border-sky-300 bg-sky-50 text-sky-900'
                        : 'border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100'
                  }`}
                >
                  <AgentBrandIcon agentId={a.id} size={13} />
                  <span>{a.label}</span>
                  {incompatible && badgeText && (
                    <span className="rounded bg-amber-100 px-1 py-0.2 text-[9px] text-amber-800">
                      {badgeText}
                    </span>
                  )}
                  {!isNativeOnly && checked && !incompatible && (
                    <Check className="h-3 w-3 text-sky-600" />
                  )}
                </button>
              );
            })}
          </div>
          {draft.targetAgents.some((id) => !resolveProviderEndpointForAgent(draft, id)) && (
            <p className="text-[10px] text-amber-700">
              {isZh
                ? '提示：带有黄色协议提示的 Agent 需要先在上方填写对应的协议接口地址才会生效；Gemini CLI / Antigravity 仅支持官方原生 API。'
                : 'Tip: Agents with an amber badge need a matching protocol endpoint above; Gemini CLI and Antigravity only support their native APIs.'}
            </p>
          )}
        </div>

        {/* Models Table */}
        <div className="space-y-2 border-t border-slate-100 pt-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-800">
              {isZh ? '模型列表' : 'Models'}
            </span>
            <button
              type="button"
              disabled={fetchingModels || !draft.baseUrl}
              onClick={() => void handleFetchModels()}
              className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-700 hover:bg-sky-100 disabled:opacity-40"
            >
              <Download className="h-3 w-3" />
              <span>
                {fetchingModels
                  ? isZh
                    ? '拉取中...'
                    : 'Fetching...'
                  : isZh
                    ? '从接口获取模型'
                    : 'Fetch Models'}
              </span>
            </button>
          </div>

          <div className="space-y-1.5">
            <div className="grid grid-cols-12 gap-1.5 px-1 text-[10px] font-medium text-slate-400">
              <span className="col-span-3">{isZh ? '模型 ID' : 'Model ID'}</span>
              <span className="col-span-2">{isZh ? '显示名称' : 'Label'}</span>
              <span className="col-span-2">{isZh ? '上下文' : 'Context'}</span>
              <span className="col-span-2">{isZh ? '最大输出' : 'Max Out'}</span>
              <span className="col-span-2">{isZh ? '思考档位' : 'Effort'}</span>
              <span className="col-span-1 text-center">{isZh ? '图' : 'Vis'}</span>
            </div>

            {draft.models.map((m, idx) => (
              <div key={`${m.id}-${idx}`} className="grid grid-cols-12 items-center gap-1.5">
                <input
                  value={m.id}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      models: prev.models.map((item, i) =>
                        i === idx ? { ...item, id: e.target.value } : item
                      )
                    }))
                  }
                  className="col-span-3 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] outline-none focus:border-sky-400 focus:bg-white"
                />
                <input
                  value={m.label}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      models: prev.models.map((item, i) =>
                        i === idx ? { ...item, label: e.target.value } : item
                      )
                    }))
                  }
                  placeholder={isZh ? '可选' : 'Optional'}
                  className="col-span-2 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] outline-none focus:border-sky-400 focus:bg-white"
                />
                <input
                  value={m.contextWindow}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      models: prev.models.map((item, i) =>
                        i === idx ? { ...item, contextWindow: e.target.value } : item
                      )
                    }))
                  }
                  className="col-span-2 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] outline-none focus:border-sky-400 focus:bg-white"
                />
                <input
                  value={m.maxOutput}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      models: prev.models.map((item, i) =>
                        i === idx ? { ...item, maxOutput: e.target.value } : item
                      )
                    }))
                  }
                  className="col-span-2 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] outline-none focus:border-sky-400 focus:bg-white"
                />
                <input
                  value={m.reasoningEfforts.join(', ')}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      models: prev.models.map((item, i) =>
                        i === idx
                          ? {
                              ...item,
                              reasoningEfforts: e.target.value
                                .split(',')
                                .map((s) => s.trim())
                                .filter(Boolean)
                            }
                          : item
                      )
                    }))
                  }
                  placeholder="low, high"
                  className="col-span-2 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] outline-none focus:border-sky-400 focus:bg-white"
                />
                <div className="col-span-1 flex items-center justify-center gap-1">
                  <input
                    type="checkbox"
                    checked={m.supportsVision}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        models: prev.models.map((item, i) =>
                          i === idx ? { ...item, supportsVision: e.target.checked } : item
                        )
                      }))
                    }
                    className="rounded border-slate-300 text-sky-600"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        models: prev.models.filter((_, i) => i !== idx)
                      }))
                    }
                    className="text-slate-400 hover:text-rose-500"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ))}

            <button
              type="button"
              onClick={() =>
                setDraft((prev) => ({
                  ...prev,
                  models: [
                    ...prev.models,
                    {
                      id: '',
                      label: '',
                      contextWindow: '128k',
                      maxOutput: '8k',
                      reasoningEfforts: [],
                      supportsVision: false
                    }
                  ]
                }))
              }
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
            >
              <Plus className="h-3 w-3" />
              {isZh ? '添加模型' : 'Add Model'}
            </button>
          </div>

          {/* Default & Small Model Selectors */}
          <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600">
                {isZh ? '默认模型' : 'Default Model'}
              </label>
              <select
                value={draft.defaultModelId}
                onChange={(e) => setDraft((prev) => ({ ...prev, defaultModelId: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] text-slate-800 outline-none focus:border-sky-400 focus:bg-white"
              >
                <option value="">{isZh ? '未指定' : 'None'}</option>
                {draft.models
                  .filter((m) => m.id)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.id}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600">
                {isZh ? '小模型（轻量任务）' : 'Small Model'}
              </label>
              <select
                value={draft.smallModelId}
                onChange={(e) => setDraft((prev) => ({ ...prev, smallModelId: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] text-slate-800 outline-none focus:border-sky-400 focus:bg-white"
              >
                <option value="">{isZh ? '未指定' : 'None'}</option>
                {draft.models
                  .filter((m) => m.id)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.id}
                    </option>
                  ))}
              </select>
            </div>
          </div>
        </div>

        {/* Footer Save Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <div
            className={`min-w-0 flex-1 truncate text-[11px] ${
              statusMsg?.ok === false ? 'text-rose-600' : 'text-emerald-700'
            }`}
            title={statusMsg?.text}
          >
            {statusMsg?.text}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              disabled={testingConnection || !draft.baseUrl}
              onClick={() => void handleTestConnection()}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
            >
              <Activity className="h-3.5 w-3.5 text-sky-600" />
              {testingConnection ? t.composer.testingProvider : t.composer.testProviderBtn}
            </button>
            {providers.some((p) => p.id === draft.id) && (
              <button
                type="button"
                onClick={() => void handleDelete()}
                className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 font-medium text-rose-700 hover:bg-rose-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {isZh ? '移除' : 'Remove'}
              </button>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-1.5 font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
            >
              <Save className="h-3.5 w-3.5" />
              {saving
                ? isZh
                  ? '保存中...'
                  : 'Saving...'
                : isZh
                  ? '保存并分发'
                  : 'Save & Distribute'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
