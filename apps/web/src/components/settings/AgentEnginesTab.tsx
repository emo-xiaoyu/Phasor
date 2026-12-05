import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import type {
  AgentAuthMode,
  AgentEngineConfig,
  AgentId,
  ExecutionMode,
  ReasoningEffort
} from '@phasor/protocol';
import {
  Activity,
  Check,
  CheckCircle2,
  FolderOpen,
  Key,
  Plus,
  RefreshCw,
  Server,
  ShieldAlert,
  Terminal,
  Trash2,
  UserCheck
} from 'lucide-react';
import { useRef, useState } from 'react';
import { api } from '../../api';
import { useI18n } from '../../i18n';
import { usePhasorStore } from '../../store';
import { AgentBrandIcon, ModelBrandIcon } from '../AgentBrandIcon';
import { FluidPillBar } from '../FluidPillBar';

const EFFORTS: ReasoningEffort[] = ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'];
const MODES: ExecutionMode[] = ['accept-edits', 'full-auto', 'plan', 'ask'];

function defaultEngineConfig(agentId: AgentId, defaultModel: string | null): AgentEngineConfig {
  return {
    agentId,
    enabled: true,
    showInStatusBar: true,
    customCommandPath: null,
    authMode: 'oauth',
    apiKey: '',
    providers: [],
    activeProviderId: null,
    defaultModel,
    reasoningEffort: 'medium',
    defaultExecutionMode: 'accept-edits'
  };
}

export function AgentEnginesTab() {
  const { agents, settings, saveSettings, refreshAgents, setShowTerminal, closeSettings } = usePhasorStore();
  const { t } = useI18n();
  const [selectedId, setSelectedId] = useState<AgentId>('claude');
  const [rechecking, setRechecking] = useState(false);
  const [apiKeyDraft, setApiKeyDraft] = useState('');
  const [showAddProv, setShowAddProv] = useState(false);
  const [provName, setProvName] = useState('');
  const [provUrl, setProvUrl] = useState('');
  const [provKey, setProvKey] = useState('');
  const [pingMap, setPingMap] = useState<Record<string, string>>({});
  const cardsRef = useRef<HTMLDivElement>(null);

  const selectedAgent = agents.find((a) => a.id === selectedId) ?? agents[0];

  useGSAP(
    () => {
      if (!cardsRef.current || settings.general.laserIntensity === 'off') return;
      const cards = cardsRef.current.querySelectorAll('.phasor-engine-card');
      if (cards.length === 0) return;
      gsap.fromTo(
        cards,
        { y: 8, autoAlpha: 0 },
        {
          y: 0,
          autoAlpha: 1,
          duration: 0.25,
          stagger: 0.04,
          ease: 'power3.out',
          clearProps: 'transform'
        }
      );
    },
    { dependencies: [selectedId, settings.general.laserIntensity], scope: cardsRef }
  );

  if (!selectedAgent) return null;

  const cfg: AgentEngineConfig =
    settings.engines[selectedAgent.id] ??
    defaultEngineConfig(selectedAgent.id, selectedAgent.defaultModel ?? null);

  const patchEngine = async (patch: Partial<AgentEngineConfig>) => {
    const updated: AgentEngineConfig = { ...cfg, ...patch };
    await saveSettings({
      engines: {
        ...settings.engines,
        [selectedAgent.id]: updated
      }
    });
  };

  const handleRecheck = async () => {
    setRechecking(true);
    try {
      await refreshAgents();
    } finally {
      setRechecking(false);
    }
  };

  const handleAddProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!provName.trim() || !provUrl.trim()) return;
    const id = `prov-${Date.now()}`;
    const nextProviders = [
      ...cfg.providers,
      {
        id,
        name: provName.trim(),
        baseUrl: provUrl.trim(),
        apiKey: provKey.trim(),
        enabled: true
      }
    ];
    await patchEngine({
      authMode: 'provider',
      providers: nextProviders,
      activeProviderId: id
    });
    setProvName('');
    setProvUrl('');
    setProvKey('');
    setShowAddProv(false);
  };

  const handlePingProvider = async (id: string, url: string) => {
    setPingMap((m) => ({ ...m, [id]: '...' }));
    const res = await api.testEndpoint(url);
    setPingMap((m) => ({ ...m, [id]: res.ok ? `${res.latencyMs}ms` : res.detail }));
  };

  return (
    <div className="space-y-5 text-xs">
      {/* Top Wrapping Agent Switcher with 2D GSAP Sliding Pill */}
      <FluidPillBar
        wrap
        variant="cards"
        value={selectedAgent.id}
        onChange={(nextId) => {
          setSelectedId(nextId);
          setApiKeyDraft('');
          setShowAddProv(false);
        }}
        buttonClassName="px-3 py-1.5 rounded-xl"
        options={agents.map((a) => {
          const dotColor =
            a.authStatus === 'ready'
              ? 'bg-emerald-500'
              : a.authStatus === 'not_installed'
                ? 'bg-slate-300'
                : 'bg-amber-400';
          return {
            id: a.id,
            label: (
              <>
                <AgentBrandIcon agentId={a.id} size={16} />
                <span className="whitespace-nowrap">{a.label}</span>
              </>
            ),
            badge: <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotColor}`} />
          };
        })}
      />

      <div ref={cardsRef} className="space-y-5">
      {/* Selected Agent Header */}
      <div className="phasor-engine-card flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-slate-200/80 bg-slate-50">
            <AgentBrandIcon agentId={selectedAgent.id} size={24} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-slate-900">{selectedAgent.label}</h3>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  selectedAgent.authStatus === 'ready'
                    ? 'bg-emerald-50 text-emerald-700'
                    : selectedAgent.authStatus === 'not_installed'
                      ? 'bg-slate-100 text-slate-500'
                      : 'bg-amber-50 text-amber-800'
                }`}
              >
                {t.composer.authBadges[selectedAgent.authStatus]}
              </span>
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              {selectedAgent.statusDetail ?? selectedAgent.transport}
              {selectedAgent.version ? ` · ${selectedAgent.version}` : ''}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-slate-700">
            <input
              type="checkbox"
              checked={cfg.showInStatusBar}
              onChange={(e) => void patchEngine({ showInStatusBar: e.target.checked })}
              className="h-4 w-4 accent-sky-600"
            />
            <span>{t.settings.engines.showInBar}</span>
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-slate-700">
            <input
              type="checkbox"
              checked={cfg.enabled}
              onChange={(e) => void patchEngine({ enabled: e.target.checked })}
              className="h-4 w-4 accent-sky-600"
            />
            <span>{t.settings.engines.enabled}</span>
          </label>
        </div>
      </div>

      {/* Authentication & Provider Router Card */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-slate-900">{t.settings.engines.authTitle}</div>
            <div className="mt-0.5 text-[11px] text-slate-500">{t.settings.engines.authDesc}</div>
          </div>
          <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-100/80 p-1">
            {(['oauth', 'api_key', 'provider'] as AgentAuthMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => void patchEngine({ authMode: mode })}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                  cfg.authMode === mode
                    ? 'bg-white text-slate-950 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {mode === 'oauth' ? (
                  <UserCheck className="h-3 w-3" />
                ) : mode === 'api_key' ? (
                  <Key className="h-3 w-3" />
                ) : (
                  <Server className="h-3 w-3" />
                )}
                <span>{t.settings.engines.authModes[mode]}</span>
              </button>
            ))}
          </div>
        </div>

        {cfg.authMode === 'api_key' && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <div className="flex-1">
              <label className="mb-1 block text-[11px] font-medium text-slate-600">
                {t.settings.engines.apiKeyLabel}
              </label>
              <input
                type="password"
                value={apiKeyDraft}
                onChange={(e) => setApiKeyDraft(e.target.value)}
                placeholder={cfg.hasApiKey ? '•••••••• (已保存，输入新值可覆盖)' : t.settings.engines.apiKeyPlaceholder}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs text-slate-800 outline-none focus:border-sky-400"
              />
            </div>
            <button
              type="button"
              disabled={!apiKeyDraft.trim()}
              onClick={async () => {
                await patchEngine({ apiKey: apiKeyDraft.trim() });
                setApiKeyDraft('');
              }}
              className="mt-5 rounded-xl bg-slate-900 px-3.5 py-1.5 font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
            >
              {t.settings.engines.saveKey}
            </button>
          </div>
        )}

        {cfg.authMode === 'provider' && (
          <div className="mt-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-700">{t.settings.engines.providerTitle}</span>
              <button
                type="button"
                onClick={() => setShowAddProv((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800"
              >
                <Plus className="h-3 w-3" />
                {t.settings.engines.addProvider}
              </button>
            </div>

            {showAddProv && (
              <form
                onSubmit={handleAddProvider}
                className="grid grid-cols-1 gap-2 rounded-xl border border-sky-200 bg-sky-50/50 p-3 sm:grid-cols-3"
              >
                <input
                  value={provName}
                  onChange={(e) => setProvName(e.target.value)}
                  placeholder={t.settings.engines.providerName}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 outline-none focus:border-sky-400"
                  required
                />
                <input
                  value={provUrl}
                  onChange={(e) => setProvUrl(e.target.value)}
                  placeholder={t.settings.engines.providerUrl}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] outline-none focus:border-sky-400"
                  required
                />
                <div className="flex gap-1.5">
                  <input
                    type="password"
                    value={provKey}
                    onChange={(e) => setProvKey(e.target.value)}
                    placeholder={t.settings.engines.providerKey}
                    className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] outline-none focus:border-sky-400"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white hover:bg-slate-800"
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-2">
              {cfg.providers.map((p) => {
                const isCurrent = cfg.activeProviderId === p.id;
                return (
                  <div
                    key={p.id}
                    className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 ${
                      isCurrent ? 'border-sky-300 bg-sky-50/50' : 'border-slate-200 bg-slate-50/50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900">{p.name}</div>
                      <div className="truncate font-mono text-[11px] text-slate-500">{p.baseUrl}</div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {pingMap[p.id] && (
                        <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-600">
                          {pingMap[p.id]}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => void handlePingProvider(p.id, p.baseUrl)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100"
                      >
                        <Activity className="h-3 w-3" />
                        {t.settings.engines.testSpeed}
                      </button>
                      <button
                        type="button"
                        onClick={() => void patchEngine({ activeProviderId: p.id })}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                          isCurrent
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {isCurrent ? t.settings.engines.active : t.settings.engines.activate}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void patchEngine({
                            providers: cfg.providers.filter((item) => item.id !== p.id),
                            activeProviderId: isCurrent ? null : cfg.activeProviderId
                          })
                        }
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Preflight Diagnostics Card */}
      <div className="phasor-engine-card rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-sm font-semibold text-slate-900">{t.settings.engines.preflightTitle}</div>
            <div className="mt-0.5 text-[11px] text-slate-500">{t.settings.engines.preflightDesc}</div>
          </div>
          <div className="flex items-center gap-2">
            {(selectedAgent.authStatus === 'unauthenticated' || selectedAgent.authStatus === 'proxy_offline') && (
              <button
                type="button"
                onClick={() => {
                  closeSettings();
                  setShowTerminal(true);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-800 hover:bg-amber-100"
              >
                <Terminal className="h-3.5 w-3.5" />
                {t.composer.loginInTerminal}
              </button>
            )}
            <button
              type="button"
              disabled={rechecking}
              onClick={() => void handleRecheck()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${rechecking ? 'animate-spin' : ''}`} />
              {t.settings.engines.recheck}
            </button>
          </div>
        </div>

        <div className="mt-3 space-y-2">
          <div className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/60 px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              {selectedAgent.available ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
              ) : (
                <ShieldAlert className="h-4 w-4 shrink-0 text-slate-400" />
              )}
              <span className="font-medium text-slate-800">{t.settings.engines.entryPath}</span>
              <span className="truncate font-mono text-[11px] text-slate-500">
                {selectedAgent.commandPath ?? t.chat.agentMissing}
              </span>
            </div>
            {selectedAgent.version && (
              <span className="shrink-0 rounded-md bg-white px-2 py-0.5 font-mono text-[10px] text-slate-600 shadow-2xs">
                {selectedAgent.version}
              </span>
            )}
          </div>

          <div className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/60 px-3.5 py-2.5">
            <div className="flex items-center gap-2.5">
              {selectedAgent.authStatus === 'ready' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
              ) : (
                <ShieldAlert className="h-4 w-4 shrink-0 text-amber-500" />
              )}
              <span className="font-medium text-slate-800">{t.settings.engines.authLabel}</span>
              <span className="text-[11px] text-slate-500">{selectedAgent.statusDetail ?? '-'}</span>
            </div>
            <span className="rounded-md bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 shadow-2xs">
              {t.composer.authBadges[selectedAgent.authStatus]}
            </span>
          </div>
        </div>

        <div className="mt-3 border-t border-slate-100 pt-3">
          <div className="mb-2 text-[11px] font-semibold text-slate-700">
            {t.settings.engines.detectedAccountsTitle} ({selectedAgent.accounts.length})
          </div>
          {selectedAgent.accounts.length === 0 ? (
            <div className="text-[11px] text-slate-400">{t.settings.engines.noDetectedAccounts}</div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {selectedAgent.accounts.map((acct) => (
                <div
                  key={acct.id}
                  className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-[11px] ${
                    acct.isActive
                      ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                      : 'border-slate-200 bg-slate-50 text-slate-700'
                  }`}
                >
                  <UserCheck className={`h-3.5 w-3.5 ${acct.isActive ? 'text-emerald-600' : 'text-slate-400'}`} />
                  <span className="font-medium">{acct.label}</span>
                  <span className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[9px] text-slate-500">
                    {acct.source}
                  </span>
                  {acct.isActive && (
                    <span className="rounded-full bg-emerald-600 px-1.5 py-0.5 text-[9px] font-semibold text-white">
                      {t.settings.engines.activeAccountBadge}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Engine Defaults Card */}
      <div className="phasor-engine-card rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-sm font-semibold text-slate-900">{t.settings.engines.configTitle}</div>
            <div className="mt-0.5 text-[11px] text-slate-500">{t.settings.engines.configDesc}</div>
          </div>
          {selectedAgent.configFilePath && (
            <button
              type="button"
              onClick={() => void api.openLocalPath(selectedAgent.configFilePath!)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-100"
            >
              <FolderOpen className="h-3.5 w-3.5 text-sky-600" />
              <span>{t.settings.engines.openConfigFile}</span>
            </button>
          )}
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block font-medium text-slate-600">{t.settings.engines.defaultModel}</label>
            <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5">
              <ModelBrandIcon
                modelId={cfg.defaultModel ?? selectedAgent.defaultModel}
                fallbackAgentId={selectedAgent.id}
                size={14}
              />
              <select
                value={cfg.defaultModel ?? ''}
                onChange={(e) => void patchEngine({ defaultModel: e.target.value || null })}
                className="w-full bg-transparent text-slate-800 outline-none"
              >
                <option value="">{t.composer.cliDefaultModel}</option>
                {selectedAgent.models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block font-medium text-slate-600">
              {t.settings.engines.reasoningEffort}
            </label>
            <select
              value={cfg.reasoningEffort}
              onChange={(e) => void patchEngine({ reasoningEffort: e.target.value as ReasoningEffort })}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-800 outline-none focus:border-sky-400"
            >
              {EFFORTS.map((ef) => (
                <option key={ef} value={ef}>
                  {t.settings.engines.efforts[ef]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block font-medium text-slate-600">{t.settings.engines.defaultMode}</label>
            <select
              value={cfg.defaultExecutionMode}
              onChange={(e) =>
                void patchEngine({ defaultExecutionMode: e.target.value as ExecutionMode })
              }
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-800 outline-none focus:border-sky-400"
            >
              {MODES.map((m) => (
                <option key={m} value={m}>
                  {t.composer.modes[m]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {(selectedAgent.capabilities?.supportedTransports?.length ?? 0) > 1 && (
          <div className="mt-3 border-t border-slate-100 pt-3">
            <label className="mb-1 block font-medium text-slate-600">
              {t.settings.engines.transportLabel}
            </label>
            <select
              value={
                cfg.preferredTransport ??
                (selectedAgent.id === 'antigravity' ? 'acp' : 'native')
              }
              onChange={(e) =>
                void patchEngine({
                  preferredTransport: e.target.value as 'native' | 'acp'
                })
              }
              className="w-full max-w-md rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-800 outline-none focus:border-sky-400"
            >
              <option value="acp">{t.settings.engines.transportAcp}</option>
              <option value="native">{t.settings.engines.transportNative}</option>
            </select>
          </div>
        )}
      </div>
      </div>
    </div>
  );
}
