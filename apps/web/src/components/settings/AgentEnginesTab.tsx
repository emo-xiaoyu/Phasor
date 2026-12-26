import { useGSAP } from '@gsap/react';
import type {
  AgentAuthMode,
  AgentEngineConfig,
  AgentId,
  ExecutionMode,
  ReasoningEffort
} from '@phasor/protocol';
import gsap from 'gsap';
import {
  Activity,
  ArrowUpCircle,
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  FolderOpen,
  Globe,
  Key,
  Loader2,
  Plus,
  RefreshCw,
  Server,
  ShieldAlert,
  Trash2,
  UserCheck
} from 'lucide-react';
import { useRef, useState } from 'react';
import { api } from '../../api';
import { useI18n } from '../../i18n';
import { usePhasorStore } from '../../store';
import { AgentBrandIcon, ModelBrandIcon } from '../AgentBrandIcon';
import { FluidPillBar } from '../FluidPillBar';
import { CustomAcpAgentModal } from './CustomAcpAgentModal';

const EFFORTS: ReasoningEffort[] = ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'];
const MODES: ExecutionMode[] = ['full-auto', 'accept-edits', 'plan', 'ask'];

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
    defaultExecutionMode: 'full-auto'
  };
}

export function AgentEnginesTab() {
  const {
    agents,
    quotas,
    settings,
    installJobs,
    saveSettings,
    refreshAgents,
    startAgentInstall,
    cancelAgentInstall,
    checkAgentUpdates,
    updateAllAgents,
    openAuthModal,
    switchAgentAccount
  } = usePhasorStore();
  const { t, locale } = useI18n();
  const isZh = locale === 'zh';
  const [selectedId, setSelectedId] = useState<AgentId>('claude');
  const [rechecking, setRechecking] = useState(false);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [useMirror, setUseMirror] = useState(true);
  const [switchingProfileId, setSwitchingProfileId] = useState<string | null>(null);
  const [apiKeyDraft, setApiKeyDraft] = useState('');
  const [showAddProv, setShowAddProv] = useState(false);
  const [provName, setProvName] = useState('');
  const [provUrl, setProvUrl] = useState('');
  const [provKey, setProvKey] = useState('');
  const [pingMap, setPingMap] = useState<Record<string, string>>({});
  const [showCustomAcpModal, setShowCustomAcpModal] = useState(false);
  const [acpProbeMsg, setAcpProbeMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [probingAcp, setProbingAcp] = useState(false);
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
  const installJob = installJobs[selectedAgent.id];
  const isInstalling = installJob?.status === 'running';
  const agentProfiles = quotas.filter((q) => q.agentId === selectedAgent.id);
  const updatableAgents = agents.filter((a) => a.available && a.canInstall && a.updateAvailable);
  const autoCheckUpdates = settings.general.autoCheckAgentUpdates !== false;

  const handleCheckAllUpdates = async () => {
    setCheckingUpdates(true);
    try {
      await checkAgentUpdates();
    } finally {
      setCheckingUpdates(false);
    }
  };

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
      {/* Top Auto-Update & Batch Update Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white/90 px-4 py-2.5 shadow-2xs">
        <label className="inline-flex cursor-pointer items-center gap-2 text-[11px] font-medium text-slate-700">
          <input
            type="checkbox"
            checked={autoCheckUpdates}
            onChange={(e) =>
              void saveSettings({
                general: {
                  ...settings.general,
                  autoCheckAgentUpdates: e.target.checked
                }
              })
            }
            className="h-3.5 w-3.5 rounded accent-sky-600"
          />
          <span>{t.settings.engines.autoCheckUpdates}</span>
          {updatableAgents.length > 0 && (
            <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-semibold text-sky-700">
              {updatableAgents.length} {t.settings.engines.newVersionBadge}
            </span>
          )}
        </label>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCustomAcpModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50/80 px-2.5 py-1 text-[11px] font-semibold text-sky-700 transition hover:bg-sky-100"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{t.settings.engines.addCustomAcpBtn}</span>
          </button>
          {updatableAgents.length > 0 && (
            <button
              type="button"
              onClick={() => void updateAllAgents(useMirror)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white shadow-2xs transition hover:bg-sky-700"
            >
              <ArrowUpCircle className="h-3.5 w-3.5" />
              <span>
                {t.settings.engines.updateAllBtn} ({updatableAgents.length})
              </span>
            </button>
          )}
          <button
            type="button"
            disabled={checkingUpdates}
            onClick={() => void handleCheckAllUpdates()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${checkingUpdates ? 'animate-spin' : ''}`} />
            <span>
              {checkingUpdates
                ? t.settings.engines.checkingUpdates
                : t.settings.engines.checkUpdatesBtn}
            </span>
          </button>
        </div>
      </div>

      {/* Top Wrapping Agent Switcher with 2D GSAP Sliding Pill */}
      <FluidPillBar
        wrap
        variant="cards"
        value={selectedAgent.id}
        onChange={(nextId) => {
          setSelectedId(nextId);
          setApiKeyDraft('');
          setShowAddProv(false);
          setAcpProbeMsg(null);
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
            badge: a.updateAvailable ? (
              <span
                title={`${t.settings.engines.newVersionBadge}: ${a.latestVersion ?? ''}`}
                className="inline-flex h-2 w-2 shrink-0 rounded-full bg-sky-500 ring-2 ring-sky-200"
              />
            ) : (
              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotColor}`} />
            )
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
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-bold text-slate-900">{selectedAgent.label}</h3>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    selectedAgent.acpProtocolMode === 'native_acp'
                      ? 'bg-sky-50 text-sky-700 ring-1 ring-sky-200/70'
                      : selectedAgent.acpProtocolMode === 'custom_acp'
                        ? 'bg-violet-50 text-violet-700 ring-1 ring-violet-200/70'
                        : selectedAgent.acpProtocolMode === 'hybrid_bridge'
                          ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200/70'
                          : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {selectedAgent.acpProtocolMode === 'native_acp'
                    ? t.settings.engines.acpBadgeNative
                    : selectedAgent.acpProtocolMode === 'custom_acp'
                      ? t.settings.engines.acpBadgeCustom
                      : selectedAgent.acpProtocolMode === 'hybrid_bridge'
                        ? t.settings.engines.acpBadgeHybrid
                        : t.settings.engines.acpBadgeBuiltin}
                </span>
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
                {selectedAgent.isCustomAcp && (
                  <>
                    <button
                      type="button"
                      disabled={probingAcp || !selectedAgent.commandPath}
                      onClick={async () => {
                        if (!selectedAgent.commandPath) return;
                        setProbingAcp(true);
                        setAcpProbeMsg(null);
                        try {
                          const res = await api.probeCustomAcpAgent({
                            command: selectedAgent.commandPath,
                            args: selectedAgent.acpCommandArgs ?? ['acp']
                          });
                          setAcpProbeMsg({
                            ok: res.ok,
                            text: `${res.detail} (${res.latencyMs}ms)`
                          });
                        } catch (err) {
                          setAcpProbeMsg({
                            ok: false,
                            text: err instanceof Error ? err.message : String(err)
                          });
                        } finally {
                          setProbingAcp(false);
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-50"
                    >
                      <Activity className="h-3 w-3 text-sky-600" />
                      <span>
                        {probingAcp
                          ? t.settings.engines.probingAcp
                          : t.settings.engines.probeAcpBtn}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.deleteCustomAcpAgent(selectedAgent.id);
                        await refreshAgents();
                        setSelectedId('antigravity');
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-medium text-rose-700 hover:bg-rose-100"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>{t.settings.engines.removeCustomAcpBtn}</span>
                    </button>
                  </>
                )}
                {selectedAgent.available &&
                  selectedAgent.updateAvailable &&
                  selectedAgent.latestVersion && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700 ring-1 ring-sky-200/80">
                      <ArrowUpCircle className="h-3 w-3" />
                      <span>
                        {t.settings.engines.newVersionBadge} v{selectedAgent.latestVersion}
                      </span>
                    </span>
                  )}
                {selectedAgent.available &&
                  !selectedAgent.updateAvailable &&
                  selectedAgent.latestVersion && (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500">
                      {t.settings.engines.upToDateBadge}
                    </span>
                  )}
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

        {/* One-Click CLI Installer / Updater Card */}
        {selectedAgent.mode === 'cli' &&
          selectedAgent.canInstall &&
          (!selectedAgent.available || selectedAgent.updateAvailable || installJob) && (
            <div className="phasor-engine-card rounded-2xl border border-sky-200/90 bg-gradient-to-br from-sky-50/70 via-white to-white p-4 shadow-2xs">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-sky-100 text-sky-700">
                      {selectedAgent.updateAvailable ? (
                        <ArrowUpCircle className="h-3.5 w-3.5" />
                      ) : (
                        <Download className="h-3.5 w-3.5" />
                      )}
                    </span>
                    <span className="text-sm font-semibold text-slate-900">
                      {selectedAgent.updateAvailable
                        ? `${t.settings.engines.updateCardTitle}${selectedAgent.latestVersion ? ` (v${selectedAgent.latestVersion})` : ''}`
                        : selectedAgent.available
                          ? t.settings.engines.installSucceeded
                          : t.settings.engines.installCardTitle}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {selectedAgent.updateAvailable
                      ? `${t.settings.engines.updateCardDesc}${selectedAgent.version ? ` (${selectedAgent.version} -> v${selectedAgent.latestVersion})` : ''}`
                      : t.settings.engines.installCardDesc}
                  </p>
                  {selectedAgent.installCommand && !selectedAgent.available && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <span className="text-[10px] font-medium text-slate-400">
                        {t.settings.engines.installCommandLabel}:
                      </span>
                      <code className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[10px] text-slate-700">
                        {selectedAgent.installCommand}
                      </code>
                    </div>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {isInstalling && installJob ? (
                    <button
                      type="button"
                      onClick={() => void cancelAgentInstall(installJob.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-600" />
                      <span>{t.settings.engines.cancelInstall}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void startAgentInstall(selectedAgent.id, useMirror)}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 font-semibold text-white shadow-xs transition ${
                        selectedAgent.updateAvailable
                          ? 'bg-sky-600 hover:bg-sky-700'
                          : 'bg-slate-900 hover:bg-slate-800'
                      }`}
                    >
                      {selectedAgent.updateAvailable ? (
                        <ArrowUpCircle className="h-3.5 w-3.5" />
                      ) : (
                        <Download className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {selectedAgent.updateAvailable
                          ? t.settings.engines.updateNowBtn
                          : selectedAgent.available
                            ? t.settings.engines.reinstallCli
                            : `${t.settings.engines.oneClickInstall} ${selectedAgent.label}`}
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {selectedAgent.supportsMirrorInstall && (
                <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-[11px] text-slate-600">
                  <input
                    type="checkbox"
                    checked={useMirror}
                    disabled={isInstalling}
                    onChange={(e) => setUseMirror(e.target.checked)}
                    className="rounded border-slate-300 text-sky-600"
                  />
                  <span>{t.settings.engines.useChinaMirror}</span>
                </label>
              )}

              {installJob && (
                <div className="mt-3 space-y-2">
                  {installJob.status === 'running' && (
                    <div className="space-y-1.5 rounded-xl border border-sky-200/80 bg-white/90 px-3.5 py-2.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="inline-flex items-center gap-1.5 font-medium text-sky-800">
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-600" />
                          <span>
                            {isZh
                              ? `正在下载并安装 ${selectedAgent.label}，请稍候...`
                              : `Downloading and installing ${selectedAgent.label}...`}
                          </span>
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-sky-100">
                        <div className="h-full w-2/3 animate-pulse rounded-full bg-gradient-to-r from-sky-400 via-sky-500 to-indigo-500" />
                      </div>
                    </div>
                  )}
                  {installJob.status === 'completed' && (
                    <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-[11px] font-medium text-emerald-800">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      <span>{t.settings.engines.installSucceeded}</span>
                    </div>
                  )}
                  {installJob.status === 'failed' && installJob.errorMessage && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] text-rose-800">
                      {t.settings.engines.installFailed}: {installJob.errorMessage}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

        {/* Authentication & Provider Router Card */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-semibold text-slate-900">
                {t.settings.engines.authTitle}
              </div>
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
                  placeholder={
                    cfg.hasApiKey
                      ? '•••••••• (已保存，输入新值可覆盖)'
                      : t.settings.engines.apiKeyPlaceholder
                  }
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
                <span className="font-semibold text-slate-700">
                  {t.settings.engines.providerTitle}
                </span>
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
                        isCurrent
                          ? 'border-sky-300 bg-sky-50/50'
                          : 'border-slate-200 bg-slate-50/50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900">{p.name}</div>
                        <div className="truncate font-mono text-[11px] text-slate-500">
                          {p.baseUrl}
                        </div>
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
              <div className="text-sm font-semibold text-slate-900">
                {t.settings.engines.preflightTitle}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                {t.settings.engines.preflightDesc}
              </div>
            </div>
            <div className="flex items-center gap-2">
              {selectedAgent.available &&
                (selectedAgent.supportsOAuthLogin || selectedAgent.supportsApiKeyInAccounts) && (
                  <button
                    type="button"
                    onClick={() =>
                      openAuthModal({
                        agentId: selectedAgent.id,
                        createNewSlot: false,
                        initialMode:
                          selectedAgent.available && selectedAgent.supportsOAuthLogin
                            ? 'oauth'
                            : 'apikey'
                      })
                    }
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition ${
                      selectedAgent.authStatus === 'unauthenticated' ||
                      selectedAgent.authStatus === 'proxy_offline'
                        ? 'border-sky-300 bg-sky-50 text-sky-800 hover:bg-sky-100'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <ExternalLink className="h-3.5 w-3.5 text-sky-600" />
                    {t.settings.engines.loginInBrowser}
                  </button>
                )}
              {selectedAgent.mode === 'cli' &&
                selectedAgent.canInstall &&
                selectedAgent.available && (
                  <button
                    type="button"
                    disabled={isInstalling}
                    onClick={() => void startAgentInstall(selectedAgent.id, useMirror)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{t.settings.engines.reinstallCli}</span>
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
              <div className="flex items-center gap-2">
                {!selectedAgent.available && selectedAgent.canInstall && (
                  <button
                    type="button"
                    disabled={isInstalling}
                    onClick={() => void startAgentInstall(selectedAgent.id, useMirror)}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    <Download className="h-3 w-3" />
                    {isInstalling
                      ? t.settings.engines.installingCli
                      : t.settings.engines.oneClickInstall}
                  </button>
                )}
                {selectedAgent.version && (
                  <span className="shrink-0 rounded-md bg-white px-2 py-0.5 font-mono text-[10px] text-slate-600 shadow-2xs">
                    {selectedAgent.version}
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/60 px-3.5 py-2.5">
              <div className="flex items-center gap-2.5">
                {selectedAgent.authStatus === 'ready' ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                ) : (
                  <ShieldAlert className="h-4 w-4 shrink-0 text-amber-500" />
                )}
                <span className="font-medium text-slate-800">{t.settings.engines.authLabel}</span>
                <span className="text-[11px] text-slate-500">
                  {selectedAgent.statusDetail ?? '-'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {selectedAgent.available &&
                  selectedAgent.authStatus !== 'ready' &&
                  (selectedAgent.supportsOAuthLogin || selectedAgent.supportsApiKeyInAccounts) && (
                    <button
                      type="button"
                      onClick={() =>
                        openAuthModal({
                          agentId: selectedAgent.id,
                          createNewSlot: false,
                          initialMode:
                            selectedAgent.available && selectedAgent.supportsOAuthLogin
                              ? 'oauth'
                              : 'apikey'
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-md bg-sky-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-sky-700"
                    >
                      <Globe className="h-3 w-3" />
                      {t.settings.engines.signInAccountBtn}
                    </button>
                  )}
                <span className="rounded-md bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 shadow-2xs">
                  {t.composer.authBadges[selectedAgent.authStatus]}
                </span>
              </div>
            </div>
          </div>

          <div className="mt-3 border-t border-slate-100 pt-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="text-[11px] font-semibold text-slate-700">
                {t.settings.engines.detectedAccountsTitle} ({agentProfiles.length})
              </div>
              {selectedAgent.id !== 'simulator' &&
                (selectedAgent.supportsOAuthLogin || selectedAgent.supportsApiKeyInAccounts) && (
                  <button
                    type="button"
                    onClick={() =>
                      openAuthModal({
                        agentId: selectedAgent.id,
                        createNewSlot:
                          selectedAgent.id === 'antigravity'
                            ? false
                            : agentProfiles.some((p) => p.authenticated),
                        initialMode:
                          selectedAgent.available && selectedAgent.supportsOAuthLogin
                            ? 'oauth'
                            : 'apikey'
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-sky-300 hover:text-sky-700"
                  >
                    <Plus className="h-3 w-3" />
                    <span>{t.settings.engines.loginNewAccount}</span>
                  </button>
                )}
            </div>
            {agentProfiles.length === 0 ? (
              <div className="text-[11px] text-slate-400">
                {t.settings.engines.noDetectedAccounts}
              </div>
            ) : (
              <div className="space-y-2">
                {agentProfiles.map((acct) => {
                  const isAuthed = Boolean(acct.authenticated);
                  const remainPct =
                    acct.window5hRemainingPercent ??
                    (acct.isDefault && selectedAgent.quotaWindowPrimary
                      ? Math.max(0, Math.round(100 - selectedAgent.quotaWindowPrimary.usedPercent))
                      : null);
                  return (
                    <div
                      key={acct.id}
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-[11px] ${
                        acct.isDefault
                          ? 'border-emerald-200 bg-emerald-50/50 text-slate-900'
                          : 'border-slate-200 bg-slate-50/70 text-slate-700'
                      }`}
                    >
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <UserCheck
                          className={`h-3.5 w-3.5 shrink-0 ${acct.isDefault ? 'text-emerald-600' : 'text-slate-400'}`}
                        />
                        <span className="truncate font-semibold">
                          {acct.accountEmail || acct.name}
                        </span>
                        {acct.isDefault && (
                          <span className="rounded-full bg-emerald-600 px-1.5 py-0.5 text-[9px] font-semibold text-white">
                            {t.settings.engines.activeAccountBadge}
                          </span>
                        )}
                        <span
                          className={`rounded px-1.5 py-0.5 text-[9px] font-semibold ${
                            isAuthed
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {isAuthed
                            ? t.settings.engines.signedInBadge
                            : t.settings.engines.signedOutBadge}
                        </span>
                        {acct.isolatedSlot && (
                          <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[9px] font-medium text-sky-800">
                            {t.settings.engines.isolatedSlotBadge}
                          </span>
                        )}
                        {acct.authKind === 'api_key' && (
                          <span className="rounded bg-violet-100 px-1.5 py-0.5 text-[9px] font-medium text-violet-800">
                            {t.settings.engines.apiKeyBadge}
                          </span>
                        )}
                        {remainPct !== null && (
                          <span className="font-mono text-[10px] text-slate-500">
                            5h {isZh ? `剩 ${remainPct}%` : `${remainPct}% left`}
                          </span>
                        )}
                        {acct.balanceInfo?.summaryText && (
                          <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700">
                            {acct.balanceInfo.summaryText}
                          </span>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {!isAuthed &&
                          selectedAgent.available &&
                          (selectedAgent.supportsOAuthLogin ||
                            selectedAgent.supportsApiKeyInAccounts) && (
                            <button
                              type="button"
                              onClick={() =>
                                openAuthModal({
                                  agentId: selectedAgent.id,
                                  profileId: acct.id,
                                  createNewSlot: false,
                                  initialMode:
                                    selectedAgent.available && selectedAgent.supportsOAuthLogin
                                      ? 'oauth'
                                      : 'apikey'
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-sky-700"
                            >
                              <ExternalLink className="h-3 w-3" />
                              {t.settings.engines.signInAccountBtn}
                            </button>
                          )}
                        {!acct.isDefault && (
                          <button
                            type="button"
                            disabled={switchingProfileId === acct.id}
                            onClick={async () => {
                              setSwitchingProfileId(acct.id);
                              try {
                                await switchAgentAccount(acct.id);
                              } finally {
                                setSwitchingProfileId(null);
                              }
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-sky-700 hover:bg-sky-50 disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            {t.settings.engines.switchAccountBtn}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Engine Defaults Card */}
        <div className="phasor-engine-card rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-sm font-semibold text-slate-900">
                {t.settings.engines.configTitle}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                {t.settings.engines.configDesc}
              </div>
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
              <label className="mb-1 block font-medium text-slate-600">
                {t.settings.engines.defaultModel}
              </label>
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
                onChange={(e) =>
                  void patchEngine({ reasoningEffort: e.target.value as ReasoningEffort })
                }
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
              <label className="mb-1 block font-medium text-slate-600">
                {t.settings.engines.defaultMode}
              </label>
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
                  cfg.preferredTransport ?? (selectedAgent.transport === 'acp' ? 'acp' : 'native')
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
              <p className="mt-1 text-[10.5px] text-slate-400">
                {selectedAgent.transport === 'acp'
                  ? t.settings.engines.transportHintAcpDefault
                  : t.settings.engines.transportHintNativeDefault}
              </p>
            </div>
          )}
        </div>

        {acpProbeMsg && (
          <div
            className={`rounded-xl border px-3.5 py-2 text-[11px] font-medium ${
              acpProbeMsg.ok
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-amber-200 bg-amber-50 text-amber-800'
            }`}
          >
            {acpProbeMsg.text}
          </div>
        )}
      </div>

      <CustomAcpAgentModal
        open={showCustomAcpModal}
        onClose={() => setShowCustomAcpModal(false)}
        onSaved={(newId) => {
          void refreshAgents().then(() => setSelectedId(newId));
        }}
      />
    </div>
  );
}
