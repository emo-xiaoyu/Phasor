import type {
  AgentDetection,
  AgentGroupEligibility,
  AgentGroupMember,
  AgentId,
  GroupBanterMode,
  GroupRoundMode
} from '@phasor/protocol';
import {
  AlertTriangle,
  Check,
  CornerDownLeft,
  FolderOpen,
  Gauge,
  KeyRound,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Users,
  X
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { useI18n } from '../i18n';
import { resolveAgentSelectionDefaults } from '../lib/agent-defaults';
import { usePhasorStore } from '../store';
import {
  applyGroupSceneRoles,
  GROUP_SCENE_PRESETS,
  type GroupScenePresetId
} from '../lib/group-scenes';
import { AgentBrandIcon } from './AgentBrandIcon';
import { FolderPickerModal } from './FolderPickerModal';

interface DraftMember {
  id: string;
  agentId: AgentId;
  name: string;
  handle: string;
  roleSummary: string;
  profileId: string | null;
  model: string | null;
}

function makeUniqueHandle(base: string, existing: ReadonlyArray<DraftMember>): string {
  const clean =
    base
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '') || 'agent';
  const used = new Set(existing.map((m) => m.handle.toLowerCase()));
  if (!used.has(clean)) return clean;
  let i = 2;
  while (used.has(`${clean}-${i}`)) i += 1;
  return `${clean}-${i}`;
}

function computeClientFallbackEligibility(
  agent: AgentDetection,
  quotas: ReturnType<typeof usePhasorStore.getState>['quotas'],
  providers: ReturnType<typeof usePhasorStore.getState>['settings']['providers']
): AgentGroupEligibility {
  if (agent.mode === 'builtin') {
    return {
      agentId: agent.id,
      label: agent.label,
      eligible: true,
      reasonCode: 'ok',
      reasonZh: '内置引擎已就绪',
      reasonEn: 'Built-in engine ready',
      usedPercent: 0,
      remainingPercent: 100,
      viaProviderId: null,
      viaProviderName: null,
      quotaLabelZh: '内置引擎',
      quotaLabelEn: 'Built-in'
    };
  }
  if (!agent.available) {
    return {
      agentId: agent.id,
      label: agent.label,
      eligible: false,
      reasonCode: 'not_installed',
      reasonZh: 'CLI 尚未安装，无法加入群聊',
      reasonEn: 'CLI is not installed yet',
      usedPercent: null,
      remainingPercent: null,
      viaProviderId: null,
      viaProviderName: null,
      quotaLabelZh: '未安装',
      quotaLabelEn: 'Not installed'
    };
  }
  const matchingProvider = (providers ?? []).find(
    (p) => p.enabled && Boolean(p.apiKey?.trim()) && p.targetAgents.includes(agent.id)
  );
  const agentProfiles = quotas.filter((q) => q.agentId === agent.id);
  const defaultProfile = agentProfiles.find((q) => q.isDefault) ?? agentProfiles[0];
  const authenticated =
    agent.authStatus === 'ready' || agentProfiles.some((p) => Boolean(p.authenticated));

  if (agent.authStatus === 'proxy_offline' && !matchingProvider) {
    return {
      agentId: agent.id,
      label: agent.label,
      eligible: false,
      reasonCode: 'proxy_offline',
      reasonZh: '本地代理或服务离线，暂时无法对话',
      reasonEn: 'Proxy or local service is offline',
      usedPercent: null,
      remainingPercent: null,
      viaProviderId: null,
      viaProviderName: null,
      quotaLabelZh: '服务离线',
      quotaLabelEn: 'Offline'
    };
  }

  if (!authenticated) {
    if (matchingProvider) {
      return {
        agentId: agent.id,
        label: agent.label,
        eligible: true,
        reasonCode: 'ok',
        reasonZh: `通过第三方服务商 ${matchingProvider.name} 就绪`,
        reasonEn: `Ready via provider ${matchingProvider.name}`,
        usedPercent: null,
        remainingPercent: null,
        viaProviderId: matchingProvider.id,
        viaProviderName: matchingProvider.name,
        quotaLabelZh: `通道 · ${matchingProvider.name}`,
        quotaLabelEn: `Via ${matchingProvider.name}`
      };
    }
    return {
      agentId: agent.id,
      label: agent.label,
      eligible: false,
      reasonCode: 'unauthenticated',
      reasonZh: '尚未登录或配置可用凭证，无法加入群聊',
      reasonEn: 'Not signed in and no provider configured',
      usedPercent: null,
      remainingPercent: null,
      viaProviderId: null,
      viaProviderName: null,
      quotaLabelZh: '未登录',
      quotaLabelEn: 'Sign in required'
    };
  }

  const usedPct =
    agent.liveQuotaPercent ??
    agent.quotaWindowPrimary?.usedPercent ??
    defaultProfile?.quotaUsedPercent ??
    null;
  const primaryRem =
    agent.quotaWindowPrimary != null
      ? Math.max(0, 100 - agent.quotaWindowPrimary.usedPercent)
      : (defaultProfile?.window5hRemainingPercent ?? null);
  const secondaryRem =
    agent.quotaWindowSecondary != null
      ? Math.max(0, 100 - agent.quotaWindowSecondary.usedPercent)
      : (defaultProfile?.windowWeeklyRemainingPercent ?? null);
  const balanceUnavailable =
    agent.balanceInfo?.isAvailable === false ||
    (agent.balanceInfo?.totalBalance != null && agent.balanceInfo.totalBalance <= 0) ||
    (agent.balanceInfo?.quotaWindowPrimary != null &&
      agent.balanceInfo.quotaWindowPrimary.usedPercent >= 100);
  const exhausted = Boolean(
    defaultProfile?.status === 'exhausted' ||
      balanceUnavailable ||
      (usedPct !== null && usedPct >= 100) ||
      (primaryRem !== null && primaryRem <= 0) ||
      (secondaryRem !== null && secondaryRem <= 0)
  );
  if (exhausted) {
    if (matchingProvider) {
      return {
        agentId: agent.id,
        label: agent.label,
        eligible: true,
        reasonCode: 'ok',
        reasonZh: `官方额度已尽，可通过 ${matchingProvider.name} 对话`,
        reasonEn: `Ready via ${matchingProvider.name}`,
        usedPercent: usedPct ?? 100,
        remainingPercent: null,
        viaProviderId: matchingProvider.id,
        viaProviderName: matchingProvider.name,
        quotaLabelZh: `通道 · ${matchingProvider.name}`,
        quotaLabelEn: `Via ${matchingProvider.name}`
      };
    }
    return {
      agentId: agent.id,
      label: agent.label,
      eligible: false,
      reasonCode: 'quota_exhausted',
      reasonZh: '当前额度已耗尽（100%），无法加入群聊',
      reasonEn: 'Quota exhausted (100%). Switch account or recharge first.',
      usedPercent: usedPct ?? 100,
      remainingPercent: 0,
      viaProviderId: null,
      viaProviderName: null,
      quotaLabelZh: '额度已尽 100%',
      quotaLabelEn: 'Quota 100% used'
    };
  }
  const rem =
    primaryRem !== null
      ? Math.max(0, Math.min(100, Math.round(primaryRem)))
      : usedPct !== null
        ? Math.max(0, Math.min(100, Math.round(100 - usedPct)))
        : null;
  return {
    agentId: agent.id,
    label: agent.label,
    eligible: true,
    reasonCode: 'ok',
    reasonZh: '状态正常，可正常对话',
    reasonEn: 'Ready to converse',
    usedPercent: usedPct,
    remainingPercent: rem,
    viaProviderId: null,
    viaProviderName: null,
    quotaLabelZh: rem !== null && (agent.hasQuotaData || (usedPct ?? 0) > 0) ? `余 ${rem}%` : '可用',
    quotaLabelEn:
      rem !== null && (agent.hasQuotaData || (usedPct ?? 0) > 0) ? `${rem}% left` : 'Ready'
  };
}

export function AgentGroupLobbyView() {
  const {
    agents,
    quotas,
    settings,
    agentGroupEligibility,
    loadingGroupEligibility,
    agentGroupLobbyDefaultRepo,
    closeAgentGroupLobby,
    refreshAgentGroupEligibility,
    createAgentGroupSession,
    openAuthModal,
    openSettings
  } = usePhasorStore();
  const { t, locale } = useI18n();
  const isZh = locale === 'zh';
  const agText = t.botFleet.agentGroup;
  const gText = t.botFleet.group;

  const fallbackRepo =
    agentGroupLobbyDefaultRepo || settings.projects[0]?.repoPath || 'D:\\Phasor';
  const [repoPath, setRepoPath] = useState(fallbackRepo);
  const [groupTitle, setGroupTitle] = useState('');
  const [roundMode, setRoundMode] = useState<GroupRoundMode>('parallel_burst');
  const [banterMode, setBanterMode] = useState<GroupBanterMode>('smart_pick');
  const [scenePreset, setScenePreset] = useState<GroupScenePresetId>('free_chat');
  const [systemPrompt, setSystemPrompt] = useState('');
  const [members, setMembers] = useState<DraftMember[]>([]);
  const [initialPrompt, setInitialPrompt] = useState('');
  const [showAdvancedRoster, setShowAdvancedRoster] = useState(false);
  const [showFolderPicker, setShowFolderPicker] = useState(false);
  const [blockedAlert, setBlockedAlert] = useState<AgentGroupEligibility | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setRepoPath(agentGroupLobbyDefaultRepo || settings.projects[0]?.repoPath || 'D:\\Phasor');
  }, [agentGroupLobbyDefaultRepo, settings.projects]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeAgentGroupLobby();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [closeAgentGroupLobby]);

  const eligibilityMap = useMemo(() => {
    const map = new Map<string, AgentGroupEligibility>();
    for (const item of agentGroupEligibility) {
      map.set(item.agentId, item);
    }
    for (const ag of agents) {
      if (!map.has(ag.id)) {
        map.set(ag.id, computeClientFallbackEligibility(ag, quotas, settings.providers));
      }
    }
    return map;
  }, [agentGroupEligibility, agents, quotas, settings.providers]);

  // Remove any previously selected member if a live quota refresh marks it ineligible
  useEffect(() => {
    setMembers((prev) => {
      const next = prev.filter((m) => eligibilityMap.get(m.agentId)?.eligible !== false);
      return next.length === prev.length ? prev : next;
    });
  }, [eligibilityMap]);

  const sortedAgents = useMemo(() => {
    return [...agents].sort((a, b) => {
      const aSim = a.id === 'simulator' ? 1 : 0;
      const bSim = b.id === 'simulator' ? 1 : 0;
      if (aSim !== bSim) return aSim - bSim;
      const aElig = eligibilityMap.get(a.id)?.eligible ? 0 : 1;
      const bElig = eligibilityMap.get(b.id)?.eligible ? 0 : 1;
      if (aElig !== bElig) return aElig - bElig;
      return 0;
    });
  }, [agents, eligibilityMap]);

  const eligibleCount = useMemo(
    () =>
      agents.filter((a) => a.id !== 'simulator' && eligibilityMap.get(a.id)?.eligible).length,
    [agents, eligibilityMap]
  );

  const addMemberSlot = (agentId: AgentId) => {
    const elig = eligibilityMap.get(agentId);
    if (elig && !elig.eligible) {
      setBlockedAlert(elig);
      return;
    }
    const ag = agents.find((a) => a.id === agentId);
    if (!ag) return;
    setBlockedAlert(null);
    setErrorText(null);
    setMembers((prev) => {
      const sameCount = prev.filter((m) => m.agentId === agentId).length;
      const defaults = resolveAgentSelectionDefaults(agentId, settings, agents, quotas);
      const effectiveProfileId = elig?.viaProviderId
        ? `provider:${elig.viaProviderId}`
        : defaults.profileId;
      const next = [
        ...prev,
        {
          id: `mbr-${agentId}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
          agentId,
          name: sameCount === 0 ? ag.label : `${ag.label} #${sameCount + 1}`,
          handle: makeUniqueHandle(agentId, prev),
          roleSummary: '',
          profileId: effectiveProfileId,
          model: defaults.model
        }
      ];
      return scenePreset === 'free_chat'
        ? next
        : applyGroupSceneRoles(scenePreset, next, isZh ? 'zh' : 'en', false);
    });
  };

  const toggleAgentCard = (agentId: AgentId) => {
    const elig = eligibilityMap.get(agentId);
    if (elig && !elig.eligible) {
      setBlockedAlert(elig);
      return;
    }
    setBlockedAlert(null);
    setErrorText(null);
    const exists = members.some((m) => m.agentId === agentId);
    if (exists) {
      setMembers((prev) => prev.filter((m) => m.agentId !== agentId));
    } else {
      addMemberSlot(agentId);
    }
  };

  const removeMember = (memberId: string) => {
    setMembers((prev) => prev.filter((m) => m.id !== memberId));
  };

  const updateMember = (memberId: string, patch: Partial<DraftMember>) => {
    setMembers((prev) => prev.map((m) => (m.id === memberId ? { ...m, ...patch } : m)));
  };

  const handlePickNativeFolder = async () => {
    try {
      const picked = await api.pickNativeFolder(repoPath || undefined);
      if (picked.supported) {
        if (!picked.canceled && picked.path) {
          setRepoPath(picked.path);
        }
        return;
      }
    } catch {
      // Fallback to web folder picker modal
    }
    setShowFolderPicker(true);
  };

  const handleSelectScenePreset = (presetId: GroupScenePresetId) => {
    setScenePreset(presetId);
    const preset = GROUP_SCENE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setRoundMode(preset.recommendedRoundMode);
    setSystemPrompt(isZh ? preset.systemPromptZh : preset.systemPromptEn);
    setMembers((prev) => applyGroupSceneRoles(presetId, prev, isZh ? 'zh' : 'en', false));
  };

  const handleStartGroup = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (members.length === 0 || submitting) return;
    setSubmitting(true);
    setErrorText(null);
    try {
      const usedHandles = new Set<string>();
      const normalizedMembers: AgentGroupMember[] = members.map((m) => {
        let handle = m.handle
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9_-]/g, '-');
        if (!handle) handle = m.agentId.toLowerCase();
        if (usedHandles.has(handle)) {
          let i = 2;
          while (usedHandles.has(`${handle}-${i}`)) i += 1;
          handle = `${handle}-${i}`;
        }
        usedHandles.add(handle);
        return {
          id: m.id,
          agentId: m.agentId,
          profileId: m.profileId,
          model: m.model,
          reasoningEffort: settings.engines[m.agentId]?.reasoningEffort ?? 'medium',
          name: m.name.trim() || m.agentId,
          handle,
          roleSummary: m.roleSummary.trim(),
          enabled: true
        };
      });

      const autoTitle =
        normalizedMembers.length <= 3
          ? normalizedMembers.map((m) => m.name).join(' · ')
          : `${normalizedMembers
              .slice(0, 2)
              .map((m) => m.name)
              .join(' · ')} +${normalizedMembers.length - 2}`;

      const created = await createAgentGroupSession({
        title: groupTitle.trim() || autoTitle,
        repoPath: repoPath.trim() || 'D:\\Phasor',
        groupConfig: {
          enabled: true,
          members: normalizedMembers,
          roundMode,
          banterMode,
          systemPrompt: systemPrompt.trim(),
          rotationCursor: 0,
          readCursors: {},
          autoTitlePending: !groupTitle.trim()
        }
      });

      const firstMsg = initialPrompt.trim();
      if (firstMsg && created?.id) {
        void api.startRun(created.id, { prompt: firstMsg });
      }
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const currentProjectLabel = useMemo(() => {
    const matched = settings.projects.find((p) => p.repoPath === repoPath);
    if (matched) return matched.name;
    if (!repoPath) return agText.lobbyAddProject;
    return repoPath.replace(/\\/g, '/').split('/').filter(Boolean).pop() || repoPath;
  }, [settings.projects, repoPath, agText.lobbyAddProject]);

  return (
    <div className="flex h-full w-full flex-1 flex-col overflow-hidden bg-gradient-to-b from-white via-[#FAFBFD] to-white">
      {/* Clean Top Bar */}
      <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-5 py-3">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-sky-50 text-sky-600 ring-1 ring-sky-200/70">
            <Users className="h-3.5 w-3.5" />
          </span>
          <span className="text-[13.5px] font-semibold tracking-tight text-slate-900">
            {agText.newGroupLongBtn}
          </span>
          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10.5px] font-medium text-emerald-700 ring-1 ring-emerald-200/70">
            {isZh ? `可用 ${eligibleCount} 个` : `${eligibleCount} ready`}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={loadingGroupEligibility}
            onClick={() => void refreshAgentGroupEligibility(true)}
            title={agText.lobbyRefreshEligibility}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200/90 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 shadow-2xs transition hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3 w-3 ${loadingGroupEligibility ? 'animate-spin text-sky-600' : 'text-slate-400'}`}
            />
            <span>{agText.lobbyRefreshEligibility}</span>
          </button>
          <button
            type="button"
            onClick={closeAgentGroupLobby}
            title={isZh ? '关闭' : 'Close'}
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Main Scrollable Icon Grid Canvas */}
      <div className="flex-1 overflow-y-auto px-5 py-6 sm:px-8">
        <div className="mx-auto flex w-full max-w-[840px] flex-col gap-5">
          <div className="text-center">
            <h1 className="text-[22px] font-bold tracking-tight text-slate-900">
              {agText.lobbyTitle}
            </h1>
            <p className="mt-1 text-[12.5px] text-slate-500">{agText.lobbySubtitle}</p>
          </div>

          {/* Contextual Alert When Clicking an Ineligible Agent */}
          {blockedAlert && !blockedAlert.eligible && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200/90 bg-amber-50/75 px-4 py-2.5 text-xs shadow-2xs">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white ring-1 ring-amber-200">
                  <AgentBrandIcon agentId={blockedAlert.agentId} size={16} />
                </span>
                <div className="min-w-0">
                  <div className="font-semibold text-amber-950">
                    {blockedAlert.label} · {agText.lobbyIneligibleTitle}
                  </div>
                  <div className="text-[11px] text-amber-800">
                    {isZh ? blockedAlert.reasonZh : blockedAlert.reasonEn}
                  </div>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {blockedAlert.reasonCode === 'unauthenticated' && (
                  <button
                    type="button"
                    onClick={() => openAuthModal({ agentId: blockedAlert.agentId })}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-slate-800"
                  >
                    <KeyRound className="h-3 w-3" />
                    <span>{agText.lobbyGoLogin}</span>
                  </button>
                )}
                {blockedAlert.reasonCode === 'quota_exhausted' && (
                  <button
                    type="button"
                    onClick={() => openSettings('quotas')}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-rose-700"
                  >
                    <Gauge className="h-3 w-3" />
                    <span>{agText.lobbyGoQuotas}</span>
                  </button>
                )}
                {blockedAlert.reasonCode === 'not_installed' && (
                  <button
                    type="button"
                    onClick={() => openSettings('agents')}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-slate-800"
                  >
                    <span>{agText.lobbyGoInstall}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setBlockedAlert(null)}
                  className="rounded-lg p-1 text-amber-700/70 hover:bg-amber-100 hover:text-amber-900"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {errorText && (
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-500" />
                <span>{errorText}</span>
              </div>
              <button
                type="button"
                onClick={() => setErrorText(null)}
                className="rounded p-0.5 text-rose-500 hover:bg-rose-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Big-Icon Porcelain Grid */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {sortedAgents.map((ag) => {
              const elig = eligibilityMap.get(ag.id);
              const isEligible = elig ? elig.eligible : ag.available;
              const selectedSlots = members.filter((m) => m.agentId === ag.id);
              const count = selectedSlots.length;
              const selected = count > 0;
              const badgeText = elig
                ? isZh
                  ? elig.quotaLabelZh || agText.lobbyEligibleReady
                  : elig.quotaLabelEn || agText.lobbyEligibleReady
                : agText.lobbyEligibleReady;

              const badgeTone = !isEligible
                ? elig?.reasonCode === 'quota_exhausted'
                  ? 'bg-rose-50 text-rose-700 ring-rose-200/80'
                  : elig?.reasonCode === 'unauthenticated' || elig?.reasonCode === 'proxy_offline'
                    ? 'bg-amber-50 text-amber-700 ring-amber-200/80'
                    : 'bg-slate-100 text-slate-500 ring-slate-200/80'
                : elig?.viaProviderId
                  ? 'bg-sky-50 text-sky-700 ring-sky-200/80'
                  : 'bg-emerald-50 text-emerald-700 ring-emerald-200/80';

              const dotTone = !isEligible
                ? elig?.reasonCode === 'quota_exhausted'
                  ? 'bg-rose-500'
                  : elig?.reasonCode === 'unauthenticated' || elig?.reasonCode === 'proxy_offline'
                    ? 'bg-amber-500'
                    : 'bg-slate-400'
                : elig?.viaProviderId
                  ? 'bg-sky-500'
                  : 'bg-emerald-500';

              return (
                <div key={ag.id} className="group/tile relative">
                  <button
                    type="button"
                    onClick={() => toggleAgentCard(ag.id)}
                    title={elig ? (isZh ? elig.reasonZh : elig.reasonEn) : ag.label}
                    className={`flex min-h-[122px] w-full flex-col items-center justify-center rounded-2xl border px-3 py-4 text-center transition ${
                      !isEligible
                        ? 'cursor-not-allowed border-slate-200/70 bg-slate-50/75 opacity-60 hover:opacity-85'
                        : selected
                          ? 'border-sky-400 bg-sky-50/55 shadow-[0_6px_20px_-8px_rgba(14,165,233,0.35)] ring-2 ring-sky-500/15'
                          : 'border-slate-200/85 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-[0_8px_20px_-10px_rgba(15,23,42,0.14)]'
                    }`}
                  >
                    {/* Top-right selection or lock badge */}
                    <div className="absolute top-2.5 right-2.5 flex items-center gap-1">
                      {!isEligible ? (
                        <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-slate-200/70 text-slate-500">
                          <Lock className="h-2.5 w-2.5" />
                        </span>
                      ) : selected ? (
                        <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-sky-600 px-1 text-[10px] font-bold text-white shadow-2xs">
                          {count > 1 ? `×${count}` : <Check className="h-3 w-3" strokeWidth={2.5} />}
                        </span>
                      ) : null}
                    </div>

                    {/* Large Brand Icon */}
                    <div
                      className={`flex h-11 w-11 items-center justify-center rounded-xl transition ${
                        selected
                          ? 'bg-white shadow-2xs ring-1 ring-sky-200/80'
                          : 'bg-slate-50/90 group-hover/tile:bg-slate-100/80'
                      }`}
                    >
                      <AgentBrandIcon agentId={ag.id} size={28} />
                    </div>

                    {/* Agent Name */}
                    <div className="mt-2.5 line-clamp-1 max-w-full text-[13px] font-semibold text-slate-800">
                      {ag.label}
                    </div>

                    {/* Live Quota / Admission Pill */}
                    <span
                      className={`mt-1.5 inline-flex max-w-full items-center gap-1 truncate rounded-full px-2 py-0.5 text-[10px] font-medium ring-1 ${badgeTone}`}
                    >
                      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotTone}`} />
                      <span className="truncate">{badgeText}</span>
                    </span>
                  </button>

                  {/* Optional clone button on selected cards so users can add multiple persona slots of one engine */}
                  {isEligible && selected && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        addMemberSlot(ag.id);
                      }}
                      title={agText.addCloneTip}
                      className="absolute top-2.5 left-2.5 inline-flex h-5 w-5 items-center justify-center rounded-full border border-sky-200 bg-white text-sky-700 opacity-0 shadow-2xs transition group-hover/tile:opacity-100 hover:bg-sky-600 hover:text-white"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Selected Roster Summary & Optional Role/Model Customizer */}
          {members.length > 0 && (
            <div className="space-y-2.5 rounded-2xl border border-slate-200/80 bg-white/90 px-4 py-3 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-500">
                    {agText.selectedRosterLabel} ({members.length})
                  </span>
                  {members.map((m) => (
                    <span
                      key={m.id}
                      className="inline-flex items-center gap-1 rounded-full border border-sky-200/80 bg-sky-50/70 px-2.5 py-0.5 text-[11px] font-medium text-sky-900"
                    >
                      <AgentBrandIcon agentId={m.agentId} size={12} />
                      <span>{m.name}</span>
                      {m.roleSummary.trim() && (
                        <span className="max-w-[84px] truncate rounded bg-white/80 px-1 text-[9.5px] font-medium text-sky-700">
                          {m.roleSummary.split('·')[0].trim()}
                        </span>
                      )}
                      <span className="font-mono text-[10px] text-sky-600/80">@{m.handle}</span>
                      <button
                        type="button"
                        onClick={() => removeMember(m.id)}
                        className="ml-0.5 rounded-full p-0.5 text-sky-600/70 hover:bg-sky-100 hover:text-rose-600"
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    </span>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setShowAdvancedRoster((v) => !v)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50/80 px-2.5 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                >
                  <SlidersHorizontal className="h-3 w-3" />
                  <span>
                    {showAdvancedRoster ? agText.lobbyHideRoster : agText.lobbyCustomizeRoster}
                  </span>
                </button>
              </div>

              {/* 1-Click Group Scene Presets (auto-assigns complementary persona tension) */}
              <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2">
                <span className="text-[10.5px] font-semibold text-slate-400">
                  {gText.scenePresetLabel}:
                </span>
                {GROUP_SCENE_PRESETS.map((preset) => {
                  const active = scenePreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectScenePreset(preset.id)}
                      title={isZh ? preset.descZh : preset.descEn}
                      className={`rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold transition ${
                        active
                          ? 'border-sky-300 bg-sky-50 text-sky-800 shadow-2xs'
                          : 'border-slate-200/80 bg-slate-50/70 text-slate-600 hover:border-slate-300 hover:bg-white'
                      }`}
                    >
                      {isZh ? preset.labelZh : preset.labelEn}
                    </button>
                  );
                })}
              </div>

              {showAdvancedRoster && (
                <div className="space-y-2 border-t border-slate-100 pt-2.5">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      value={groupTitle}
                      onChange={(e) => setGroupTitle(e.target.value)}
                      placeholder={agText.groupTitlePlaceholder}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-1.5 text-[11.5px] text-slate-800 outline-none focus:border-sky-400 focus:bg-white"
                    />
                    <input
                      value={systemPrompt}
                      onChange={(e) => setSystemPrompt(e.target.value)}
                      placeholder={agText.standingRulesPlaceholder}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-1.5 text-[11.5px] text-slate-800 outline-none focus:border-sky-400 focus:bg-white"
                    />
                  </div>
                  <div className="space-y-1.5">
                    {members.map((m) => {
                      const ag = agents.find((a) => a.id === m.agentId);
                      const models = ag?.models ?? [];
                      return (
                        <div
                          key={m.id}
                          className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-100 bg-slate-50/60 px-2.5 py-2"
                        >
                          <AgentBrandIcon agentId={m.agentId} size={14} />
                          <input
                            value={m.name}
                            onChange={(e) => updateMember(m.id, { name: e.target.value })}
                            className="w-32 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11.5px] font-medium text-slate-800 outline-none focus:border-sky-400"
                          />
                          <div className="flex items-center gap-0.5 text-[11px] text-slate-400">
                            <span>@</span>
                            <input
                              value={m.handle}
                              onChange={(e) => updateMember(m.id, { handle: e.target.value })}
                              className="w-24 rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] text-slate-700 outline-none focus:border-sky-400"
                            />
                          </div>
                          <input
                            value={m.roleSummary}
                            onChange={(e) => updateMember(m.id, { roleSummary: e.target.value })}
                            placeholder={agText.rolePlaceholder}
                            className="min-w-[140px] flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 outline-none focus:border-sky-400"
                          />
                          {models.length > 0 && (
                            <select
                              value={m.model ?? ''}
                              onChange={(e) =>
                                updateMember(m.id, { model: e.target.value || null })
                              }
                              className="max-w-[160px] rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 outline-none focus:border-sky-400"
                            >
                              <option value="">{isZh ? '默认模型' : 'Default model'}</option>
                              {models.map((opt) => (
                                <option key={opt.id} value={opt.id}>
                                  {opt.label || opt.id}
                                </option>
                              ))}
                            </select>
                          )}
                          <button
                            type="button"
                            onClick={() => removeMember(m.id)}
                            className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Project + Rhythm Chips + Composer Launch Bar */}
      <div className="shrink-0 border-t border-slate-100 bg-white/95 px-5 pt-3 pb-5 sm:px-8">
        <div className="mx-auto w-full max-w-[840px] space-y-2.5">
          {/* Control Chips Row */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {/* Project Selector */}
              <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200/90 bg-slate-50/75 px-2.5 py-1 text-[11.5px] font-medium text-slate-700">
                <FolderOpen className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <select
                  value={repoPath}
                  onChange={(e) => setRepoPath(e.target.value)}
                  title={repoPath}
                  className="max-w-[170px] truncate bg-transparent text-[11.5px] font-medium text-slate-700 outline-none"
                >
                  {settings.projects.map((p) => (
                    <option key={p.id} value={p.repoPath}>
                      {p.name}
                    </option>
                  ))}
                  {repoPath && !settings.projects.some((p) => p.repoPath === repoPath) && (
                    <option value={repoPath}>{currentProjectLabel}</option>
                  )}
                </select>
                <button
                  type="button"
                  onClick={() => void handlePickNativeFolder()}
                  title={t.sidebar.chooseWorkspaceFolder}
                  className="ml-0.5 rounded p-0.5 text-slate-400 hover:bg-white hover:text-slate-800"
                >
                  <Plus className="h-3 w-3" />
                </button>
              </div>

              {/* Round Mode Switcher (Default: Parallel Burst) */}
              <div className="inline-flex items-center rounded-xl border border-slate-200/90 bg-slate-50/75 p-0.5 text-[11px]">
                {(
                  [
                    ['parallel_burst', gText.roundModeParallel],
                    ['rolling_roundtable', gText.roundModeRolling]
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setRoundMode(id)}
                    className={`rounded-lg px-2.5 py-1 font-medium transition ${
                      roundMode === id
                        ? 'bg-white text-slate-900 shadow-2xs ring-1 ring-slate-200/80'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Banter Mode Switcher (Default: Free Chime-in) */}
              <div className="inline-flex items-center rounded-xl border border-slate-200/90 bg-slate-50/75 p-0.5 text-[11px]">
                {(
                  [
                    ['smart_pick', gText.banterModeSmart],
                    ['all_chime_in', gText.banterModeAll],
                    ['off', gText.banterModeOff]
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setBanterMode(id)}
                    className={`rounded-lg px-2.5 py-1 font-medium transition ${
                      banterMode === id
                        ? 'bg-white text-slate-900 shadow-2xs ring-1 ring-slate-200/80'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Wide Launch Composer Box */}
          <form
            onSubmit={(e) => void handleStartGroup(e)}
            className={`rounded-2xl border bg-white px-4 py-3 transition ${
              members.length > 0
                ? 'border-sky-300/90 shadow-[0_6px_24px_-12px_rgba(14,165,233,0.28)] focus-within:border-sky-400'
                : 'border-slate-200/90 bg-slate-50/40'
            }`}
          >
            <textarea
              value={initialPrompt}
              disabled={members.length === 0 || submitting}
              onChange={(e) => setInitialPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (
                  e.key === 'Enter' &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing &&
                  e.keyCode !== 229
                ) {
                  e.preventDefault();
                  void handleStartGroup();
                }
              }}
              rows={2}
              placeholder={
                members.length === 0
                  ? agText.lobbyEmptyComposerPlaceholder
                  : agText.lobbyReadyComposerPlaceholder
              }
              className="w-full resize-none bg-transparent text-[13.5px] leading-relaxed text-slate-800 outline-none placeholder:text-slate-400 disabled:cursor-not-allowed"
            />
            <div className="mt-2 flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5 text-[11px] text-slate-400">
                {members.length > 0 ? (
                  <>
                    <div className="flex -space-x-1">
                      {members.slice(0, 5).map((m) => (
                        <span
                          key={m.id}
                          className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-white bg-slate-50 ring-1 ring-slate-200/80"
                        >
                          <AgentBrandIcon agentId={m.agentId} size={12} />
                        </span>
                      ))}
                    </div>
                    <span className="truncate font-medium text-slate-600">
                      {isZh
                        ? `已选 ${members.length} 位成员 · ${roundMode === 'parallel_burst' ? gText.roundModeParallel : gText.roundModeRolling} · ${banterMode === 'smart_pick' ? gText.banterModeSmart : banterMode === 'all_chime_in' ? gText.banterModeAll : gText.banterModeOff}`
                        : `${members.length} selected · ${roundMode === 'parallel_burst' ? gText.roundModeParallel : gText.roundModeRolling} · ${banterMode === 'smart_pick' ? gText.banterModeSmart : banterMode === 'all_chime_in' ? gText.banterModeAll : gText.banterModeOff}`}
                    </span>
                  </>
                ) : (
                  <span>
                    {isZh
                      ? '点击上方大图标选择可用 Agent，支持一次选多位同时入群'
                      : 'Click available Agent cards above to add them to the room'}
                  </span>
                )}
              </div>

              <button
                type="submit"
                disabled={members.length === 0 || submitting}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-[12px] font-semibold text-white shadow-xs transition hover:bg-slate-800 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none"
              >
                {submitting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : initialPrompt.trim() ? (
                  <CornerDownLeft className="h-3.5 w-3.5" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                <span>{agText.lobbyStartBtn}</span>
              </button>
            </div>
          </form>
        </div>
      </div>

      {showFolderPicker && (
        <FolderPickerModal
          open={showFolderPicker}
          initialPath={repoPath || undefined}
          onClose={() => setShowFolderPicker(false)}
          onSelect={(picked) => {
            setRepoPath(picked);
            setShowFolderPicker(false);
          }}
        />
      )}
    </div>
  );
}
