import {
  type AgentId,
  type AgentModelOption,
  type AgentSlashCommand,
  type ExecutionMode,
  getSlashCommandsForAgent,
  type ReasoningEffort,
  type Run,
  resolveProviderEndpointForAgent,
  resolveSlashCommandFromList,
  type Task,
  type UnifiedProvider
} from '@phasor/protocol';
import {
  ArrowLeft,
  ArrowRightLeft,
  AtSign,
  Bot,
  Brain,
  Check,
  ChevronDown,
  ChevronRight,
  Cloud,
  CornerDownLeft,
  Crosshair,
  FileCode2,
  GitBranch,
  GitFork,
  Loader2,
  Mic,
  MicOff,
  Paperclip,
  Plus,
  RefreshCw,
  Shield,
  Slash,
  SlidersHorizontal,
  Square,
  Terminal,
  UserCheck,
  X
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { api } from '../api';
import { useI18n } from '../i18n';
import { resolveAgentSelectionDefaults } from '../lib/agent-defaults';
import {
  formatPickedElementSummary,
  formatPickedElementsBatchForPrompt,
  formatSourceLocation
} from '../lib/browserElementPicker';
import { isImeComposing } from '../lib/ime';
import { modalBackdropVariants, popoverUpVariants, sheetBottomVariants } from '../lib/motion';
import { matchesHotkeyCombo, useVoiceInput } from '../lib/voice';
import { usePhasorStore } from '../store';
import { AgentBrandIcon, ModelBrandIcon, ProviderBrandIcon } from './AgentBrandIcon';
import {
  AttachmentStrip,
  formatAttachmentsForPrompt,
  type UploadedAttachment,
  uploadFilesToDaemon
} from './AttachmentStrip';
import { ContextUsageRing, computeTaskContextUsage } from './ContextUsageRing';
import {
  buildMentionItems,
  type MentionItem,
  MentionPopover,
  type MentionTab
} from './MentionPopover';
import { SmoothCollapse } from './ui/SmoothCollapse';

type OpenMenu = 'agent' | 'mode' | 'profile' | 'branch' | 'model' | 'effort' | null;

const EXECUTION_MODES: ExecutionMode[] = ['full-auto', 'accept-edits', 'plan', 'ask'];
const VALID_EFFORTS: ReasoningEffort[] = ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'];
const KNOWN_REASONING_MODEL_REGEX =
  /^(glm-(4\.[6-9]|5)|deepseek-(reasoner|r1)|kimi|qwen3|doubao-seed|ark-code|minimax-m2)/i;

function toProviderModelOptions(provider: UnifiedProvider): AgentModelOption[] {
  return provider.models
    .filter((m) => m.id.trim().length > 0)
    .map((m) => {
      const explicitEfforts = m.reasoningEfforts
        .map((e) => e.toLowerCase() as ReasoningEffort)
        .filter((e) => VALID_EFFORTS.includes(e));
      const supportedEfforts =
        explicitEfforts.length > 0
          ? explicitEfforts
          : KNOWN_REASONING_MODEL_REGEX.test(m.id.trim())
            ? (['low', 'medium', 'high'] as ReasoningEffort[])
            : [];
      return {
        id: m.id,
        label: m.label?.trim() || m.id,
        description: `${provider.name} · ${m.contextWindow}`,
        isDefault: m.id === provider.defaultModelId,
        supportedEfforts
      };
    });
}

export function ComposerBox({
  task,
  activeRun,
  variant = 'full',
  restoredDraft
}: {
  task: Task;
  activeRun?: Run;
  variant?: 'full' | 'canvas';
  restoredDraft?: { text: string; attachments: UploadedAttachment[]; nonce: number } | null;
}) {
  const {
    agents,
    specialists,
    quotas,
    settings,
    saveSettings,
    taskNodesCount,
    lastTaskNodeHasContent,
    rawTaskRuns,
    rawTaskFiles,
    rawTaskDiff,
    rawPickedElements,
    pendingComposerInsert,
    composerFocusNonce,
    pendingVoiceHotkey,
    openSettings,
    openFileInInspector,
    removePickedBrowserElement,
    clearPickedBrowserElements,
    consumeComposerInsert,
    consumePendingVoiceHotkey,
    setInspectorTab,
    soloInspectorPanel,
    setShowTerminal,
    refreshAgents,
    refreshTaskFiles,
    stopRun,
    stopAgentGroupRound,
    pendingReplyQuote,
    setPendingReplyQuote,
    groupPresence
  } = usePhasorStore(
    useShallow((s) => {
      const tNodes = s.nodesByTask[task.id];
      const lastNode = tNodes && tNodes.length > 0 ? tNodes[tNodes.length - 1] : undefined;
      return {
        agents: s.agents,
        specialists: s.specialists,
        quotas: s.quotas,
        settings: s.settings,
        saveSettings: s.saveSettings,
        taskNodesCount: tNodes?.length ?? 0,
        lastTaskNodeHasContent: Boolean(lastNode?.content?.trim()),
        rawTaskRuns: s.runsByTask[task.id],
        rawTaskFiles: s.filesByTask[task.id],
        rawTaskDiff: s.diffByTask[task.id],
        rawPickedElements: s.pickedBrowserElementsByTask[task.id],
        pendingComposerInsert: s.pendingComposerInsert,
        composerFocusNonce: s.composerFocusNonce,
        pendingVoiceHotkey: s.pendingVoiceHotkey,
        openSettings: s.openSettings,
        openFileInInspector: s.openFileInInspector,
        removePickedBrowserElement: s.removePickedBrowserElement,
        clearPickedBrowserElements: s.clearPickedBrowserElements,
        consumeComposerInsert: s.consumeComposerInsert,
        consumePendingVoiceHotkey: s.consumePendingVoiceHotkey,
        setInspectorTab: s.setInspectorTab,
        soloInspectorPanel: s.soloInspectorPanel,
        setShowTerminal: s.setShowTerminal,
        refreshAgents: s.refreshAgents,
        refreshTaskFiles: s.refreshTaskFiles,
        stopRun: s.stopRun,
        stopAgentGroupRound: s.stopAgentGroupRound,
        pendingReplyQuote: s.pendingReplyQuoteByTask[task.id] ?? null,
        setPendingReplyQuote: s.setPendingReplyQuote,
        groupPresence: s.agentGroupPresences[task.id]
      };
    })
  );
  const { t, locale } = useI18n();
  const pickedElements = rawPickedElements ?? [];
  const isGroupChat = Boolean(task.groupConfig?.enabled && task.groupConfig.members.length > 0);
  const isGroupRoundBusy = Boolean(
    isGroupChat && ((groupPresence && groupPresence.phase !== 'idle') || activeRun)
  );

  const [prompt, setPrompt] = useState('');
  const [attachments, setAttachments] = useState<UploadedAttachment[]>([]);
  const lastRestoredNonceRef = useRef<number>(0);

  useEffect(() => {
    if (!restoredDraft || restoredDraft.nonce === lastRestoredNonceRef.current) return;
    lastRestoredNonceRef.current = restoredDraft.nonce;
    setPrompt(restoredDraft.text);
    setAttachments(restoredDraft.attachments);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        const pos = restoredDraft.text.length;
        el.setSelectionRange(pos, pos);
      }
    });
  }, [restoredDraft]);
  const [uploadingAtt, setUploadingAtt] = useState(false);
  const [sending, setSending] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [mobileSheetSection, setMobileSheetSection] = useState<
    'root' | 'agent' | 'model' | 'profile' | 'mode' | 'effort'
  >('root');
  const [isMobileComposer, setIsMobileComposer] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)').matches : false
  );
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = (e: MediaQueryListEvent) => setIsMobileComposer(e.matches);
    setIsMobileComposer(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  const [customModel, setCustomModel] = useState('');
  const [localBranches, setLocalBranches] = useState<string[]>([]);
  const [currentGitBranch, setCurrentGitBranch] = useState<string | null>(null);
  const [switchingBranch, setSwitchingBranch] = useState(false);
  const [voiceToast, setVoiceToast] = useState<string | null>(null);
  const [pendingVoiceAutoSubmit, setPendingVoiceAutoSubmit] = useState(false);
  const [agentSlashCommands, setAgentSlashCommands] = useState<AgentSlashCommand[]>(() =>
    getSlashCommandsForAgent(task.activeAgentId)
  );
  const compositionEndAtRef = useRef(0);

  const voice = useVoiceInput({
    settings: settings.voice,
    taskId: task.id,
    onTranscript: (text, meta) => {
      setPrompt((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text));
      if (meta?.appliedHotwords && meta.appliedHotwords.length > 0) {
        setVoiceToast(
          locale === 'zh'
            ? `已自动纠偏术语：${meta.appliedHotwords.join('、')}`
            : `Corrected terms: ${meta.appliedHotwords.join(', ')}`
        );
        setTimeout(() => setVoiceToast(null), 3200);
      }
      if (settings.voice?.autoSubmitAfterVoice && text.trim()) {
        setPendingVoiceAutoSubmit(true);
      }
    }
  });

  useEffect(() => {
    if (!pendingVoiceAutoSubmit) return;
    setPendingVoiceAutoSubmit(false);
    if (prompt.trim() && !sending) {
      void handleSend();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingVoiceAutoSubmit]);

  const handleToggleAutoSubmitAfterVoice = async () => {
    const nextValue = !settings.voice?.autoSubmitAfterVoice;
    try {
      await saveSettings({
        voice: {
          ...settings.voice,
          autoSubmitAfterVoice: nextValue
        }
      });
    } catch {
      // Ignore update errors
    }
  };

  useEffect(() => {
    if (!pendingVoiceHotkey || variant !== 'full') return;
    consumePendingVoiceHotkey();
    if (settings.voice?.enabled) {
      voice.toggle();
    }
  }, [pendingVoiceHotkey, variant, settings.voice?.enabled, consumePendingVoiceHotkey, voice]);

  useEffect(() => {
    if (!settings.voice?.enabled || variant !== 'full') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const keySpec = settings.voice?.pushToTalkKey || 'Alt+Space';
      if (matchesHotkeyCombo(e, keySpec)) {
        e.preventDefault();
        voice.toggle();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    const unsubGlobal = window.phasorDesktop?.onVoiceHotkey?.(() => {
      voice.toggle();
    });
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      unsubGlobal?.();
    };
  }, [settings.voice?.enabled, settings.voice?.pushToTalkKey, variant, voice]);

  const taskRuns = rawTaskRuns ?? [];
  const contextUsage = computeTaskContextUsage(task, taskRuns, settings.providers);

  // Extract all inline @agent / @specialist mentions & detect pipeline vs parallel mode
  const delegationPreview = useMemo(() => {
    const targets: Array<{ rawToken: string; agentId: AgentId; label: string; body: string }> = [];
    const trimmed = prompt.trimStart();
    if (!trimmed.startsWith('@')) return { targets, isPipeline: false };
    const specialistMap = new Map(specialists.map((s) => [s.handle.toLowerCase(), s]));
    const agentMap = new Map(agents.map((a) => [a.id.toLowerCase(), a]));
    const matches: Array<{
      rawToken: string;
      agentId: AgentId;
      label: string;
      index: number;
      end: number;
    }> = [];
    const tokenRegex = /(?:^|\s|->|→|=>)@([a-zA-Z0-9_-]+)(?=\s|$)/g;
    for (const m of trimmed.matchAll(tokenRegex)) {
      const mIdx = m.index ?? 0;
      const rawToken = m[1];
      const key = rawToken.toLowerCase();
      const spec = specialistMap.get(key);
      if (spec) {
        matches.push({
          rawToken,
          agentId: spec.preferredAgentId,
          label: locale === 'zh' ? spec.nameZh : spec.nameEn,
          index: mIdx + m[0].indexOf('@'),
          end: mIdx + m[0].length
        });
        continue;
      }
      const normId = key === 'agy' ? 'antigravity' : key;
      const ag = agentMap.get(normId);
      if (ag) {
        matches.push({
          rawToken,
          agentId: ag.id,
          label: ag.label,
          index: mIdx + m[0].indexOf('@'),
          end: mIdx + m[0].length
        });
      }
    }

    const connectorTailRe =
      /(?:\s*(?:->|→|=>|然后让|然后再|然后|再交给|再让|再|接着让|接着|之后让|之后|并交给|交给)\s*)+$/;
    let hasExplicitConnector = false;
    const seen = new Set<string>();
    matches.forEach((entry, idx) => {
      const nextStart = idx + 1 < matches.length ? matches[idx + 1].index : trimmed.length;
      const rawBody = trimmed.slice(entry.end, nextStart).trim();
      if (idx + 1 < matches.length && connectorTailRe.test(rawBody)) {
        hasExplicitConnector = true;
      }
      const cleanBody =
        idx + 1 < matches.length ? rawBody.replace(connectorTailRe, '').trim() : rawBody;
      const dedupKey = `${entry.agentId}::${cleanBody}`;
      if (!seen.has(dedupKey)) {
        seen.add(dedupKey);
        targets.push({
          rawToken: entry.rawToken,
          agentId: entry.agentId,
          label: entry.label,
          body: cleanBody
        });
      }
    });

    const reviewPlanRe =
      /(审查|检查|review|audit|分析|排查|定位|找出|找\s*bug|查找|扫描|规划|设计|诊断)/i;
    const fixImplRe = /(修改|修复|方案|解决|fix|改代码|改动|实现|重构|编写|落地)/i;
    const verifyTestRe = /(测试|验证|回归|跑一下|test|verify)/i;
    let hasSeqDep = false;
    for (let i = 0; i < targets.length - 1; i++) {
      const cur = targets[i].body;
      const nxt = targets[i + 1].body;
      if (!cur || !nxt || cur === nxt) continue;
      if (
        (reviewPlanRe.test(cur) && fixImplRe.test(nxt)) ||
        (fixImplRe.test(cur) && verifyTestRe.test(nxt)) ||
        (reviewPlanRe.test(cur) && verifyTestRe.test(nxt))
      ) {
        hasSeqDep = true;
        break;
      }
    }

    return {
      targets,
      isPipeline: targets.length >= 2 && (hasExplicitConnector || hasSeqDep)
    };
  }, [prompt, agents, specialists, locale]);

  const mentionedTargets = delegationPreview.targets;

  const removeMentionToken = (rawToken: string) => {
    const escaped = rawToken.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    setPrompt((prev) => prev.replace(new RegExp(`@${escaped}\\s*`, 'i'), '').trimStart());
  };
  const canSwitchBranch = taskRuns.length === 0 && !activeRun;

  useEffect(() => {
    if (!canSwitchBranch) return;
    let cancelled = false;
    void api
      .getGitOverview(task.id)
      .then((overview) => {
        if (cancelled) return;
        if (overview.isGitRepo) {
          const locals = overview.branches.filter((b) => !b.isRemote).map((b) => b.name);
          setLocalBranches(locals);
          setCurrentGitBranch(overview.currentBranch || task.branchName);
        } else {
          setLocalBranches([]);
          setCurrentGitBranch(null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLocalBranches([]);
          setCurrentGitBranch(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [task.id, task.branchName, canSwitchBranch]);

  const handleCheckoutBranch = async (branchName: string) => {
    setOpenMenu(null);
    if (!branchName || branchName === (currentGitBranch ?? task.branchName) || switchingBranch) {
      return;
    }
    setSwitchingBranch(true);
    try {
      const res = await api.runGitAction(task.id, 'checkout', branchName);
      if (res.ok) {
        setCurrentGitBranch(branchName);
      }
    } finally {
      setSwitchingBranch(false);
    }
  };

  // @ Mention Popover State
  const [mentionOpen, setMentionOpen] = useState(false);
  const [mentionTab, setMentionTab] = useState<MentionTab>('agents');
  const [mentionIndex, setMentionIndex] = useState(0);
  const [mentionRange, setMentionRange] = useState<{
    start: number;
    end: number;
    query: string;
  } | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const prevFocusNonceRef = useRef(composerFocusNonce);

  useEffect(() => {
    if (!isGroupChat) return;
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(140, Math.max(24, el.scrollHeight))}px`;
  }, [prompt, isGroupChat, isMobileComposer]);

  useEffect(() => {
    if (composerFocusNonce !== prevFocusNonceRef.current) {
      prevFocusNonceRef.current = composerFocusNonce;
      if (pickedElements.length > 0 && variant === 'full') {
        requestAnimationFrame(() => {
          textareaRef.current?.focus();
        });
      }
    }
  }, [composerFocusNonce, pickedElements.length, variant]);

  useEffect(() => {
    if (!pendingComposerInsert || pendingComposerInsert.taskId !== task.id || variant !== 'full')
      return;
    const { text, nonce } = pendingComposerInsert;
    setPrompt((prev) => {
      const trimmed = prev.trimEnd();
      return trimmed ? `${trimmed} ${text}` : text;
    });
    consumeComposerInsert(nonce);
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
    });
  }, [pendingComposerInsert, task.id, variant, consumeComposerInsert]);

  const activeAgent = agents.find((a) => a.id === task.activeAgentId);
  const agentProfiles = quotas.filter((q) => q.agentId === task.activeAgentId);
  const distributedProviders = (settings.providers ?? []).filter(
    (p) =>
      p.enabled &&
      (p.hasApiKey || Boolean(p.apiKey)) &&
      p.targetAgents.includes(task.activeAgentId) &&
      Boolean(resolveProviderEndpointForAgent(p, task.activeAgentId))
  );
  const isProviderProfile = Boolean(task.activeProfileId?.startsWith('provider:'));
  const selectedProvider = isProviderProfile
    ? distributedProviders.find((p) => `provider:${p.id}` === task.activeProfileId)
    : !task.activeProfileId &&
        (activeAgent?.authStatus === 'unauthenticated' ||
          activeAgent?.authStatus === 'proxy_offline')
      ? distributedProviders[0]
      : undefined;

  const activeProfile = !selectedProvider
    ? (agentProfiles.find((q) => q.id === task.activeProfileId) ??
      agentProfiles.find((q) => q.isDefault) ??
      agentProfiles[0])
    : undefined;

  const activeModels = activeAgent?.models ?? [];
  const contextSyncMode = useMemo<'none' | 'switch' | 'compacted'>(() => {
    const taskNodes = usePhasorStore.getState().nodesByTask[task.id] ?? [];
    let latestBoundaryIdx = -1;
    let latestBoundaryKind: 'cleared' | 'compacted' | null = null;
    for (let i = taskNodes.length - 1; i >= 0; i--) {
      const m = taskNodes[i].meta as Record<string, unknown> | undefined;
      if (m?.sessionCleared) {
        latestBoundaryIdx = i;
        latestBoundaryKind = 'cleared';
        break;
      }
      if (m?.compacted) {
        if (m?.nativeCompacted) {
          // Native CLI compaction preserves the active session; no checkpoint-reset pill needed.
          latestBoundaryIdx = i;
          latestBoundaryKind = null;
          break;
        }
        latestBoundaryIdx = i;
        latestBoundaryKind = 'compacted';
        break;
      }
    }

    const afterBoundary =
      latestBoundaryIdx >= 0 ? taskNodes.slice(latestBoundaryIdx + 1) : taskNodes;
    const hasNewerAgentTurn = afterBoundary.some(
      (n) => n.type === 'message' && n.agentId === task.activeAgentId
    );
    const sessionSlotKey = selectedProvider
      ? `${task.activeAgentId}@provider:${selectedProvider.id}`
      : task.activeAgentId;
    const hasResumeSession = Boolean(task.sessionIds?.[sessionSlotKey]);

    if (latestBoundaryKind === 'compacted' && !hasResumeSession && !hasNewerAgentTurn) {
      return 'compacted';
    }

    const relevant = afterBoundary.filter(
      (n) =>
        (n.type === 'prompt' ||
          n.type === 'message' ||
          n.type === 'delegation' ||
          n.type === 'artifact' ||
          n.type === 'handover') &&
        n.content.trim().length > 0
    );
    if (relevant.length === 0) return 'none';

    let lastDialogueAgent: string | null = null;
    for (let i = relevant.length - 1; i >= 0; i--) {
      const n = relevant[i];
      if ((n.type === 'message' || n.type === 'prompt') && n.agentId !== 'system') {
        lastDialogueAgent = n.agentId;
        break;
      }
    }
    const switchedFromOtherAgent =
      lastDialogueAgent !== null && lastDialogueAgent !== task.activeAgentId;
    return switchedFromOtherAgent || !hasResumeSession ? 'switch' : 'none';
  }, [
    taskNodesCount,
    lastTaskNodeHasContent,
    task.id,
    task.activeAgentId,
    task.sessionIds,
    selectedProvider
  ]);

  const orderedProviders = selectedProvider
    ? [selectedProvider, ...distributedProviders.filter((p) => p.id !== selectedProvider.id)]
    : distributedProviders;
  const providerModelOptions = orderedProviders.flatMap((p) => toProviderModelOptions(p));
  const allCandidateModels = selectedProvider
    ? [...toProviderModelOptions(selectedProvider), ...activeModels]
    : [...activeModels, ...providerModelOptions];

  const currentModelId =
    task.activeModel ??
    (selectedProvider
      ? selectedProvider.defaultModelId || selectedProvider.models[0]?.id || null
      : null);
  const selectedModelObj =
    (currentModelId
      ? allCandidateModels.find((m) => m.id === currentModelId)
      : allCandidateModels.find((m) => m.isDefault)) ?? allCandidateModels[0];
  const currentModelLabel = currentModelId
    ? (allCandidateModels.find((m) => m.id === currentModelId)?.label ?? currentModelId)
    : (allCandidateModels.find((m) => m.isDefault)?.label ?? t.composer.cliDefaultModel);

  const supportedEfforts: ReasoningEffort[] =
    selectedModelObj?.supportedEfforts && selectedModelObj.supportedEfforts.length > 0
      ? selectedModelObj.supportedEfforts
      : activeAgent?.capabilities?.supportsEffort
        ? ['low', 'medium', 'high']
        : [];
  const currentEffort: ReasoningEffort = supportedEfforts.includes(task.reasoningEffort)
    ? task.reasoningEffort
    : supportedEfforts.includes('medium')
      ? 'medium'
      : (supportedEfforts[0] ?? 'medium');

  const files = rawTaskFiles ?? [];
  const changedFiles = rawTaskDiff?.changedFiles ?? [];

  useEffect(() => {
    if (!mentionOpen || rawTaskFiles) return;
    void refreshTaskFiles(task.id);
  }, [mentionOpen, task.id, rawTaskFiles, refreshTaskFiles]);

  useEffect(() => {
    let cancelled = false;
    setAgentSlashCommands(getSlashCommandsForAgent(task.activeAgentId));
    void api
      .listAgentSlashCommands(task.activeAgentId, task.id)
      .then((res) => {
        if (!cancelled && Array.isArray(res.commands) && res.commands.length > 0) {
          setAgentSlashCommands(res.commands);
        }
      })
      .catch(() => {
        // Keep built-in fallback commands
      });
    return () => {
      cancelled = true;
    };
  }, [task.activeAgentId, task.id]);

  const { commandItems, agentItems, fileItems, snippetItems } = useMemo(() => {
    const base = buildMentionItems({
      query: mentionRange?.query ?? '',
      activeAgentId: task.activeAgentId,
      commands: agentSlashCommands,
      specialists,
      agents,
      quotas,
      files,
      changedFiles,
      snippets: settings.snippets ?? []
    });
    if (!task.groupConfig?.enabled || task.groupConfig.members.length === 0) {
      return base;
    }
    const q = (mentionRange?.query ?? '').trim().toLowerCase();
    const allGroupCandidates: MentionItem[] = [
      {
        kind: 'group_member',
        id: 'grp-everyone',
        handle: 'everyone',
        label: locale === 'zh' ? '全员 (@everyone)' : 'Everyone (@everyone)',
        subtitle:
          locale === 'zh'
            ? '让群内所有成员共同圆桌回复'
            : 'Ask every group member to reply',
        agentId: task.activeAgentId
      },
      ...task.groupConfig.members.map(
        (m): MentionItem => ({
          kind: 'group_member',
          id: `grp-mbr-${m.id}`,
          handle: m.handle,
          label: `${m.name} (@${m.handle})`,
          subtitle:
            m.roleSummary ||
            (locale === 'zh'
              ? `${m.agentId} · 被 @ 主答，其余成员围观接话`
              : `${m.agentId} · Primary reply, others chime in`),
          agentId: m.agentId
        })
      )
    ];
    const groupMentionItems = allGroupCandidates.filter(
      (item) =>
        item.kind === 'group_member' &&
        (!q ||
          item.label.toLowerCase().includes(q) ||
          item.handle.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q))
    );

    const existingHandles = new Set(
      groupMentionItems.map((item) =>
        item.kind === 'group_member' ? item.handle.toLowerCase() : ''
      )
    );
    const dedupedOthers = base.agentItems.filter((item) => {
      if (item.kind === 'agent') return !existingHandles.has(item.agent.id.toLowerCase());
      if (item.kind === 'specialist') return !existingHandles.has(item.preset.handle.toLowerCase());
      return true;
    });
    return {
      ...base,
      agentItems: [...groupMentionItems, ...dedupedOthers]
    };
  }, [
    mentionRange?.query,
    task.activeAgentId,
    task.groupConfig,
    locale,
    agentSlashCommands,
    specialists,
    agents,
    quotas,
    files,
    changedFiles,
    settings.snippets
  ]);

  // Close dropdown menus when clicking outside
  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
        setMentionOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, []);

  const detectMentionTrigger = (text: string, cursorPos: number) => {
    const before = text.slice(0, cursorPos);
    const atMatch = before.match(/(^|\s)@([^\s@]*)$/);
    if (atMatch) {
      const start = cursorPos - atMatch[2].length - 1;
      setMentionRange({ start, end: cursorPos, query: atMatch[2] });
      setMentionOpen(true);
      setMentionIndex(0);
      if (mentionTab === 'snippets' || mentionTab === 'commands') {
        setMentionTab('agents');
      }
      return;
    }
    const slashMatch = before.match(/(^|\s)\/([^\s/]*)$/);
    if (slashMatch) {
      const start = cursorPos - slashMatch[2].length - 1;
      setMentionRange({ start, end: cursorPos, query: slashMatch[2] });
      setMentionTab('commands');
      setMentionOpen(true);
      setMentionIndex(0);
      return;
    }
    setMentionOpen(false);
    setMentionRange(null);
  };

  const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setPrompt(val);
    detectMentionTrigger(val, e.target.selectionStart ?? val.length);
  };

  const runSlashCommandInput = async (rawCmd: string) => {
    if (sending) return;
    setSending(true);
    setOpenMenu(null);
    setMentionOpen(false);
    setMentionRange(null);
    try {
      const res = await api.executeSlashCommand(task.id, {
        input: rawCmd,
        profileId: selectedProvider
          ? `provider:${selectedProvider.id}`
          : (task.activeProfileId ?? null),
        model: currentModelId ?? null
      });
      if (res.handled) {
        setPrompt('');
        if (res.openInspectorTab) {
          setInspectorTab(res.openInspectorTab);
        }
      }
    } finally {
      setSending(false);
    }
  };

  const insertMentionItem = (item: MentionItem) => {
    if (item.kind === 'command') {
      const cmd = item.command;
      const hasArgsHint = Boolean(cmd.argsHintZh || cmd.argsHintEn);
      if (cmd.immediate && !hasArgsHint) {
        void runSlashCommandInput(`/${cmd.name}`);
        return;
      }
      const token = `/${cmd.name} `;
      let nextPrompt: string;
      let nextCursor: number;
      if (mentionRange) {
        nextPrompt = prompt.slice(0, mentionRange.start) + token + prompt.slice(mentionRange.end);
        nextCursor = mentionRange.start + token.length;
      } else {
        nextPrompt = token;
        nextCursor = token.length;
      }
      setPrompt(nextPrompt);
      setMentionOpen(false);
      setMentionRange(null);
      requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.focus();
          textareaRef.current.setSelectionRange(nextCursor, nextCursor);
        }
      });
      return;
    }

    const token =
      item.kind === 'group_member'
        ? `@${item.handle} `
        : item.kind === 'specialist'
          ? `@${item.preset.handle} `
          : item.kind === 'agent'
            ? `@${item.agent.id} `
            : item.kind === 'snippet'
              ? item.snippet.content
              : `@${item.path} `;

    let nextPrompt: string;
    let nextCursor: number;

    if (mentionRange) {
      nextPrompt = prompt.slice(0, mentionRange.start) + token + prompt.slice(mentionRange.end);
      nextCursor = mentionRange.start + token.length;
    } else {
      const prefix = prompt && !prompt.endsWith(' ') ? `${prompt} ` : prompt;
      nextPrompt = prefix + token;
      nextCursor = nextPrompt.length;
    }

    setPrompt(nextPrompt);
    setMentionOpen(false);
    setMentionRange(null);

    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(nextCursor, nextCursor);
      }
    });
  };

  const triggerSlashButton = () => {
    const el = textareaRef.current;
    const pos = el?.selectionStart ?? prompt.length;
    const needsSpace = pos > 0 && !/\s/.test(prompt[pos - 1]);
    const insert = needsSpace ? ' /' : '/';
    const next = prompt.slice(0, pos) + insert + prompt.slice(pos);
    const newPos = pos + insert.length;
    setPrompt(next);
    setMentionTab('commands');
    setMentionRange({ start: newPos - 1, end: newPos, query: '' });
    setMentionOpen(true);
    setMentionIndex(0);
    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(newPos, newPos);
      }
    });
  };

  const triggerAtButton = () => {
    const el = textareaRef.current;
    const pos = el?.selectionStart ?? prompt.length;
    const needsSpace = pos > 0 && !/\s/.test(prompt[pos - 1]);
    const insert = needsSpace ? ' @' : '@';
    const next = prompt.slice(0, pos) + insert + prompt.slice(pos);
    const newPos = pos + insert.length;
    setPrompt(next);
    setMentionTab('agents');
    setMentionRange({ start: newPos - 1, end: newPos, query: '' });
    setMentionOpen(true);
    setMentionIndex(0);
    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(newPos, newPos);
      }
    });
  };

  const handleAttachFiles = async (fileList: FileList | File[]) => {
    if (!fileList || fileList.length === 0) return;
    setUploadingAtt(true);
    try {
      const added = await uploadFilesToDaemon(fileList);
      setAttachments((prev) => [...prev, ...added]);
    } finally {
      setUploadingAtt(false);
    }
  };

  const handleSend = async (e?: React.FormEvent, behaviorOverride?: 'steer' | 'queue') => {
    e?.preventDefault();
    const trimmed = prompt.trim();
    if ((!trimmed && attachments.length === 0 && pickedElements.length === 0) || sending) return;

    // Intercept native / Phasor / skill slash commands for the active agent
    if (
      attachments.length === 0 &&
      pickedElements.length === 0 &&
      trimmed.startsWith('/') &&
      resolveSlashCommandFromList(agentSlashCommands, trimmed)
    ) {
      await runSlashCommandInput(trimmed);
      return;
    }

    setSending(true);
    setOpenMenu(null);
    setMentionOpen(false);
    const pickedContextPrefix =
      pickedElements.length > 0
        ? `${formatPickedElementsBatchForPrompt(pickedElements, locale)}\n\n`
        : '';
    const fallbackPrompt =
      pickedElements.length > 0
        ? locale === 'zh'
          ? '请根据上述拾取元素的精确源码位置、样式与 DOM 信息进行分析或自动化操作。'
          : 'Please analyze or automate the picked browser element(s) using the exact source location, styles, and DOM context above.'
        : locale === 'zh'
          ? '请查看上述附件内容。'
          : 'Please inspect the attached files.';
    const fullPrompt = `${formatAttachmentsForPrompt(attachments)}${pickedContextPrefix}${trimmed || fallbackPrompt}`;
    const isDelegationPrompt = !isGroupChat && /^@[a-z0-9_-]+\s+/i.test(trimmed);
    const quoteSnapshot = pendingReplyQuote;
    try {
      await api.startRun(task.id, {
        prompt: fullPrompt,
        ...(isDelegationPrompt
          ? {}
          : {
              profileId: selectedProvider
                ? `provider:${selectedProvider.id}`
                : (task.activeProfileId ?? null),
              model: currentModelId ?? null,
              executionMode: task.executionMode ?? 'full-auto',
              reasoningEffort: currentEffort
            }),
        ...(quoteSnapshot ? { replyQuote: quoteSnapshot } : {}),
        ...(activeRun || isGroupRoundBusy
          ? { activeTurnBehavior: behaviorOverride ?? 'steer' }
          : {})
      });
      setPrompt('');
      setAttachments([]);
      if (quoteSnapshot) {
        setPendingReplyQuote(task.id, null);
      }
      if (pickedElements.length > 0) {
        clearPickedBrowserElements(task.id);
      }
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (isImeComposing(e, compositionEndAtRef.current)) {
      return;
    }
    if (mentionOpen) {
      const currentList =
        mentionTab === 'commands'
          ? commandItems
          : mentionTab === 'agents'
            ? agentItems
            : mentionTab === 'files'
              ? fileItems
              : snippetItems;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (currentList.length > 0) {
          setMentionIndex((i) => (i + 1) % currentList.length);
        }
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (currentList.length > 0) {
          setMentionIndex((i) => (i - 1 + currentList.length) % currentList.length);
        }
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        const tabs: MentionTab[] = ['commands', 'agents', 'files', 'snippets'];
        setMentionTab((prev) => tabs[(tabs.indexOf(prev) + 1) % tabs.length]);
        setMentionIndex(0);
        return;
      }
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        const chosen = currentList[mentionIndex];
        if (chosen) {
          insertMentionItem(chosen);
        }
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setMentionOpen(false);
        return;
      }
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  const handleSelectAgent = async (nextAgentId: AgentId) => {
    setOpenMenu(null);
    const resolved = resolveAgentSelectionDefaults(nextAgentId, settings, agents, quotas);
    await api.updateTask(task.id, {
      activeAgentId: nextAgentId,
      activeProfileId: resolved.profileId,
      activeModel: resolved.model,
      reasoningEffort: resolved.reasoningEffort
    });
  };

  const handleSelectMode = async (mode: ExecutionMode) => {
    setOpenMenu(null);
    await api.updateTask(task.id, { executionMode: mode });
  };

  const handleSelectProfile = async (profileId: string | null) => {
    setOpenMenu(null);
    const modelIsNative = !task.activeModel || activeModels.some((m) => m.id === task.activeModel);
    await api.updateTask(task.id, {
      activeProfileId: profileId,
      ...(modelIsNative ? {} : { activeModel: activeAgent?.defaultModel ?? null })
    });
  };

  const handleSelectUnifiedProvider = async (provider: UnifiedProvider) => {
    setOpenMenu(null);
    const provModels = provider.models.map((m) => m.id);
    const keepModel = task.activeModel && provModels.includes(task.activeModel);
    const nextModel = keepModel
      ? task.activeModel
      : provider.defaultModelId || provider.models[0]?.id || null;
    await api.updateTask(task.id, {
      activeProfileId: `provider:${provider.id}`,
      activeModel: nextModel
    });
  };

  const handleSelectProviderModel = async (provider: UnifiedProvider, modelId: string) => {
    setOpenMenu(null);
    setCustomModel('');
    await api.updateTask(task.id, {
      activeProfileId: `provider:${provider.id}`,
      activeModel: modelId
    });
  };

  const handleSelectModel = async (modelId: string | null) => {
    setOpenMenu(null);
    setCustomModel('');
    const nextModel = modelId
      ? allCandidateModels.find((m) => m.id === modelId)
      : allCandidateModels.find((m) => m.isDefault);
    const nextSupported = nextModel?.supportedEfforts ?? [];
    let nextEffort = task.reasoningEffort;
    if (nextSupported.length > 0 && !nextSupported.includes(nextEffort)) {
      nextEffort = nextSupported.includes('medium') ? 'medium' : nextSupported[0];
    }
    const defaultNativeProfile =
      agentProfiles.find((q) => q.isDefault)?.id ?? agentProfiles[0]?.id ?? null;
    const isCustomOrNative =
      !selectedProvider ||
      (modelId !== null &&
        activeModels.some((m) => m.id === modelId) &&
        !selectedProvider.models.some((m) => m.id === modelId));
    await api.updateTask(task.id, {
      activeModel: modelId,
      ...(isCustomOrNative && isProviderProfile ? { activeProfileId: defaultNativeProfile } : {}),
      ...(nextEffort !== task.reasoningEffort ? { reasoningEffort: nextEffort } : {})
    });
  };

  const handleSelectEffort = async (effort: ReasoningEffort) => {
    setOpenMenu(null);
    await api.updateTask(task.id, { reasoningEffort: effort });
  };

  const repoBasename =
    task.repoPath
      .replace(/[\\/]+$/, '')
      .split(/[\\/]/)
      .pop() || task.repoPath;

  const renderAgentMenu = (align: 'left' | 'right' = 'left') => (
    <AnimatePresence>
      {openMenu === 'agent' && (
        <motion.div
          key="composer-agent-menu"
          variants={popoverUpVariants}
          initial="hidden"
          animate="visible"
          exit="exit"
          style={{ transformOrigin: align === 'right' ? 'bottom right' : 'bottom left' }}
          className={`nodrag nowheel absolute right-0 bottom-full left-0 z-50 mb-1.5 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl sm:w-76 sm:max-w-[calc(100vw-2rem)] ${
            align === 'right' ? 'sm:right-0 sm:left-auto' : 'sm:right-auto sm:left-0'
          }`}
        >
          <div className="mb-1 flex items-center gap-1.5 rounded-lg bg-sky-50/70 px-2.5 py-1.5 text-[10.5px] text-sky-700">
            <ArrowRightLeft className="h-3 w-3 shrink-0 text-sky-500" />
            <span className="leading-snug">{t.composer.agentSwitchAutoContextHint}</span>
          </div>
          <div className="max-h-72 overflow-y-auto">
            {agents
              .filter(
                (a) => a.id === task.activeAgentId || settings.engines[a.id]?.enabled !== false
              )
              .map((a) => {
                const prof =
                  quotas.find((q) => q.agentId === a.id && q.isDefault) ??
                  quotas.find((q) => q.agentId === a.id);
                const selected = a.id === task.activeAgentId;
                const statusColor =
                  a.authStatus === 'ready'
                    ? 'bg-emerald-500'
                    : a.authStatus === 'not_installed'
                      ? 'bg-slate-300'
                      : 'bg-amber-400';
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => void handleSelectAgent(a.id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition ${
                      selected ? 'bg-sky-50 text-sky-900' : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <AgentBrandIcon agentId={a.id} size={16} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 font-medium">
                          <span className="truncate">{a.label}</span>
                          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${statusColor}`} />
                        </div>
                        {a.statusDetail && (
                          <div className="truncate text-[10px] text-slate-400">
                            {a.statusDetail}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5 text-[10px] text-slate-400">
                      {a.hasQuotaData && prof && prof.quotaUsedPercent > 0 && (
                        <span>{prof.quotaUsedPercent}%</span>
                      )}
                      {selected && <Check className="h-3.5 w-3.5 text-sky-600" />}
                    </div>
                  </button>
                );
              })}
          </div>
          <div className="mt-1 border-t border-slate-100 pt-1">
            <button
              type="button"
              disabled={refreshing}
              onClick={async () => {
                setRefreshing(true);
                try {
                  await refreshAgents();
                } finally {
                  setRefreshing(false);
                }
              }}
              className="flex w-full items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-left text-[11px] font-medium text-sky-600 hover:bg-sky-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{refreshing ? t.composer.refreshingAgents : t.composer.refreshAgents}</span>
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  const renderModeMenu = (align: 'left' | 'right' = 'left') => (
    <AnimatePresence>
      {openMenu === 'mode' && (
        <motion.div
          key="composer-mode-menu"
          variants={popoverUpVariants}
          initial="hidden"
          animate="visible"
          exit="exit"
          style={{ transformOrigin: align === 'right' ? 'bottom right' : 'bottom left' }}
          className={`nodrag nowheel absolute right-0 bottom-full left-0 z-50 mb-1.5 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl sm:w-48 sm:max-w-[calc(100vw-2rem)] ${
            align === 'right' ? 'sm:right-0 sm:left-auto' : 'sm:right-auto sm:left-0'
          }`}
        >
          {EXECUTION_MODES.map((m) => {
            const selected = (task.executionMode ?? 'full-auto') === m;
            return (
              <button
                key={m}
                type="button"
                onClick={() => void handleSelectMode(m)}
                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left transition ${
                  selected
                    ? 'bg-sky-50 font-medium text-sky-900'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span>{t.composer.modes[m]}</span>
                {selected && <Check className="h-3.5 w-3.5 text-sky-600" />}
              </button>
            );
          })}
        </motion.div>
      )}
    </AnimatePresence>
  );

  const renderProfileMenu = (align: 'left' | 'right' | 'auto' = 'left') => (
    <AnimatePresence>
      {openMenu === 'profile' && (
        <motion.div
          key="composer-profile-menu"
          variants={popoverUpVariants}
          initial="hidden"
          animate="visible"
          exit="exit"
          style={{ transformOrigin: align === 'right' ? 'bottom right' : 'bottom left' }}
          className={`nodrag nowheel absolute right-0 bottom-full left-0 z-50 mb-1.5 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl sm:w-68 sm:max-w-[calc(100vw-2rem)] ${
            align === 'right'
              ? 'sm:right-0 sm:left-auto'
              : align === 'auto'
                ? 'sm:right-0 sm:left-auto @[620px]:right-auto @[620px]:left-0'
                : 'sm:right-auto sm:left-0'
          }`}
        >
          {agentProfiles.length > 0 && (
            <div className={distributedProviders.length > 0 ? 'mb-1.5' : ''}>
              {distributedProviders.length > 0 && (
                <div className="px-2 py-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                  {t.composer.nativeAccountsGroup}
                </div>
              )}
              {agentProfiles.map((p) => {
                const selected = !selectedProvider && p.id === activeProfile?.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => void handleSelectProfile(p.id)}
                    className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left transition ${
                      selected
                        ? 'bg-sky-50 font-medium text-sky-900'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="truncate">{p.name}</span>
                    <span className="ml-2 shrink-0 font-mono text-[10px] text-slate-400">
                      {p.quotaUsedPercent}%
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {distributedProviders.length > 0 && (
            <div className={agentProfiles.length > 0 ? 'border-t border-slate-100 pt-1' : ''}>
              <div className="px-2 py-1 text-[10px] font-semibold tracking-wider text-sky-700 uppercase">
                {t.composer.distributedProvidersGroup}
              </div>
              {distributedProviders.map((prov) => {
                const selected = selectedProvider?.id === prov.id;
                return (
                  <button
                    key={prov.id}
                    type="button"
                    onClick={() => void handleSelectUnifiedProvider(prov)}
                    className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left transition ${
                      selected
                        ? 'bg-sky-50 font-medium text-sky-900'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <ProviderBrandIcon
                        presetId={prov.presetId}
                        name={prov.name}
                        baseUrl={prov.baseUrl}
                        size={14}
                      />
                      <span className="truncate">{prov.name}</span>
                    </span>
                    <span className="ml-2 flex shrink-0 items-center gap-1 font-mono text-[10px] text-slate-400">
                      <span>
                        {prov.models.length} {t.composer.modelsCountSuffix}
                      </span>
                      {selected && <Check className="h-3.5 w-3.5 text-sky-600" />}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="mt-1 space-y-0.5 border-t border-slate-100 pt-1">
            <button
              type="button"
              onClick={() => {
                setOpenMenu(null);
                openSettings('providers');
              }}
              className="flex w-full items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-left text-[11px] font-medium text-sky-600 hover:bg-sky-50"
            >
              <Cloud className="h-3 w-3" />
              {t.composer.manageProviders}
            </button>
            <button
              type="button"
              onClick={() => {
                setOpenMenu(null);
                openSettings('accounts');
              }}
              className="flex w-full items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-left text-[11px] font-medium text-slate-600 hover:bg-slate-50"
            >
              <SlidersHorizontal className="h-3 w-3" />
              {t.composer.manageProfiles}
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  const renderModelMenu = () => (
    <AnimatePresence>
      {openMenu === 'model' && (
        <motion.div
          key="composer-model-menu"
          variants={popoverUpVariants}
          initial="hidden"
          animate="visible"
          exit="exit"
          style={{ transformOrigin: 'bottom right' }}
          className="nodrag nowheel absolute right-0 bottom-full left-0 z-50 mb-1.5 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl sm:right-0 sm:left-auto sm:w-72 sm:max-w-[calc(100vw-2rem)]"
        >
          <div className="max-h-80 overflow-y-auto pr-0.5">
            <button
              type="button"
              onClick={() => void handleSelectModel(null)}
              className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left transition ${
                !currentModelId
                  ? 'bg-sky-50 font-medium text-sky-900'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              <span>{t.composer.cliDefaultModel}</span>
              {!currentModelId && <Check className="h-3.5 w-3.5 text-sky-600" />}
            </button>

            {activeModels.length > 0 && (
              <div className="mt-1.5 border-t border-slate-100 pt-1">
                {orderedProviders.length > 0 && (
                  <div className="px-2.5 py-1 text-[10px] font-semibold text-slate-400">
                    {t.composer.nativeModelsGroup}
                  </div>
                )}
                {activeModels.map((m) => {
                  const selected = !selectedProvider && currentModelId === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => void handleSelectModel(m.id)}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left transition ${
                        selected
                          ? 'bg-sky-50 font-medium text-sky-900'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <ModelBrandIcon
                          modelId={m.id}
                          fallbackAgentId={task.activeAgentId}
                          size={14}
                        />
                        <div className="min-w-0">
                          <div className="truncate">{m.label}</div>
                          <div className="truncate font-mono text-[10px] text-slate-400">
                            {m.id}
                          </div>
                        </div>
                      </div>
                      {selected && <Check className="h-3.5 w-3.5 shrink-0 text-sky-600" />}
                    </button>
                  );
                })}
              </div>
            )}

            {orderedProviders.map((prov) => {
              const opts = toProviderModelOptions(prov);
              if (opts.length === 0) return null;
              return (
                <div key={prov.id} className="mt-1.5 border-t border-slate-100 pt-1">
                  <div className="flex items-center gap-1.5 px-2.5 py-1 text-[10px] font-semibold text-sky-700">
                    <ProviderBrandIcon
                      presetId={prov.presetId}
                      name={prov.name}
                      baseUrl={prov.baseUrl}
                      size={12}
                    />
                    <span className="truncate">{prov.name}</span>
                  </div>
                  {opts.map((m) => {
                    const selected =
                      currentModelId === m.id &&
                      (!selectedProvider || selectedProvider.id === prov.id);
                    return (
                      <button
                        key={`${prov.id}:${m.id}`}
                        type="button"
                        onClick={() => void handleSelectProviderModel(prov, m.id)}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left transition ${
                          selected
                            ? 'bg-sky-50 font-medium text-sky-900'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <ModelBrandIcon
                            modelId={m.id}
                            fallbackAgentId={task.activeAgentId}
                            size={14}
                          />
                          <div className="min-w-0">
                            <div className="truncate">{m.label}</div>
                            <div className="truncate font-mono text-[10px] text-slate-400">
                              {m.id}
                            </div>
                          </div>
                        </div>
                        {selected && <Check className="h-3.5 w-3.5 shrink-0 text-sky-600" />}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>

          <div className="mt-1.5 flex items-center gap-1 border-t border-slate-100 pt-1.5">
            <input
              value={customModel}
              onChange={(e) => setCustomModel(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && customModel.trim()) {
                  e.preventDefault();
                  void handleSelectModel(customModel.trim());
                }
              }}
              placeholder={t.composer.customModelPlaceholder}
              className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] text-slate-800 outline-none focus:border-sky-400 focus:bg-white"
            />
            <button
              type="button"
              disabled={!customModel.trim()}
              onClick={() => void handleSelectModel(customModel.trim())}
              className="rounded-lg bg-slate-900 px-2 py-1 text-[10px] font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
            >
              {t.composer.applyCustomModel}
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  const renderEffortMenu = () => (
    <AnimatePresence>
      {openMenu === 'effort' && (
        <motion.div
          key="composer-effort-menu"
          variants={popoverUpVariants}
          initial="hidden"
          animate="visible"
          exit="exit"
          style={{ transformOrigin: 'bottom right' }}
          className="nodrag nowheel absolute right-0 bottom-full left-0 z-50 mb-1.5 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl sm:right-0 sm:left-auto sm:w-36 sm:max-w-[calc(100vw-2rem)]"
        >
          {supportedEfforts.map((ef) => {
            const selected = currentEffort === ef;
            return (
              <button
                key={ef}
                type="button"
                onClick={() => void handleSelectEffort(ef)}
                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left transition ${
                  selected
                    ? 'bg-violet-50 font-semibold text-violet-900'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span>{t.composer.efforts[ef]}</span>
                {selected && <Check className="h-3.5 w-3.5 text-violet-600" />}
              </button>
            );
          })}
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (variant === 'canvas') {
    return (
      <div
        ref={containerRef}
        className="nodrag nowheel @container rounded-b-2xl border-t border-slate-100 bg-white/95 px-3 pt-2 pb-2"
      >
        <div className="relative">
          <div className="nodrag nowheel">
            <MentionPopover
              open={mentionOpen}
              tab={mentionTab}
              setTab={setMentionTab}
              activeAgentId={task.activeAgentId}
              activeAgentLabel={activeAgent?.label ?? task.activeAgentId}
              commandItems={commandItems}
              agentItems={agentItems}
              fileItems={fileItems}
              snippetItems={snippetItems}
              activeIndex={mentionIndex}
              setActiveIndex={setMentionIndex}
              onSelect={insertMentionItem}
              onExecuteCommandNow={(cmd: AgentSlashCommand) =>
                void runSlashCommandInput(`/${cmd.name}`)
              }
            />
          </div>

          <form
            onSubmit={handleSend}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (e.dataTransfer.files?.length) void handleAttachFiles(e.dataTransfer.files);
            }}
            className={`rounded-xl border border-slate-200/90 bg-white px-3 pt-2 pb-1.5 shadow-2xs transition focus-within:border-sky-400 focus-within:ring-2 focus-within:ring-sky-500/10 ${
              activeRun ? 'phasor-composer-running' : ''
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*,.txt,.md,.json,.ts,.tsx,.js,.jsx,.py,.go,.rs,.java,.csv,.log,.pdf,.yaml,.yml,.html,.css"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) {
                  void handleAttachFiles(e.target.files);
                  e.target.value = '';
                }
              }}
            />
            <AttachmentStrip
              attachments={attachments}
              onRemove={(id) => setAttachments((prev) => prev.filter((a) => a.id !== id))}
            />
            {pickedElements.length > 0 && (
              <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                {pickedElements.map((el) => {
                  const sourceLoc = formatSourceLocation(el.frameworkSource);
                  return (
                    <span
                      key={el.id}
                      title={`${el.selector} (${el.rect.width}×${el.rect.height})`}
                      className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-indigo-200/90 bg-indigo-50/75 py-0.5 pr-1 pl-2 text-[11px] font-medium text-indigo-900 shadow-2xs"
                    >
                      <Crosshair className="h-3 w-3 shrink-0 text-indigo-600" />
                      <span className="truncate font-mono text-[10.5px]">
                        {formatPickedElementSummary(el)}
                      </span>
                      {sourceLoc && (
                        <button
                          type="button"
                          onClick={() => void openFileInInspector(task.id, sourceLoc)}
                          title={t.inspector.pickedOpenSourceTip}
                          className="max-w-[160px] truncate rounded bg-white/80 px-1 py-0.2 font-mono text-[10px] text-indigo-700 underline decoration-indigo-300 transition hover:bg-white"
                        >
                          {sourceLoc.split(/[/\\]/).pop()}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => removePickedBrowserElement(task.id, el.id)}
                        className="rounded p-0.5 text-indigo-400 transition hover:bg-indigo-200/60 hover:text-indigo-700"
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    </span>
                  );
                })}
              </div>
            )}
            {mentionedTargets.length > 0 && (
              <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                <span className="text-[10.5px] font-medium text-slate-400">
                  {mentionedTargets.length > 1
                    ? delegationPreview.isPipeline
                      ? locale === 'zh'
                        ? '串行流水线：'
                        : 'Pipeline:'
                      : locale === 'zh'
                        ? '并行委派：'
                        : 'Parallel delegate:'
                    : locale === 'zh'
                      ? '委派给：'
                      : 'Delegate to:'}
                </span>
                {mentionedTargets.map((item, idx) => (
                  <span
                    key={`${item.rawToken}-${idx}`}
                    className="inline-flex items-center gap-1.5"
                  >
                    {idx > 0 && delegationPreview.isPipeline && (
                      <span className="text-[11px] font-semibold text-sky-500">→</span>
                    )}
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-200/80 bg-violet-50/70 py-0.5 pr-1.5 pl-2 text-[11px] font-medium text-violet-900 shadow-2xs">
                      <AgentBrandIcon agentId={item.agentId} size={13} />
                      <span>{item.label}</span>
                      <button
                        type="button"
                        onClick={() => removeMentionToken(item.rawToken)}
                        className="rounded-full p-0.5 text-violet-400 transition hover:bg-violet-200/60 hover:text-violet-700"
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    </span>
                  </span>
                ))}
              </div>
            )}
            <textarea
              ref={textareaRef}
              value={prompt}
              onChange={handleTextChange}
              onPaste={(e) => {
                const pasted = Array.from(e.clipboardData?.items ?? [])
                  .filter((it) => it.kind === 'file')
                  .map((it) => it.getAsFile())
                  .filter((f): f is File => Boolean(f));
                if (pasted.length > 0) {
                  e.preventDefault();
                  void handleAttachFiles(pasted);
                }
              }}
              onCompositionEnd={() => {
                compositionEndAtRef.current = Date.now();
              }}
              onKeyDown={handleKeyDown}
              rows={isGroupChat ? 1 : 2}
              placeholder={
                isGroupChat
                  ? t.botFleet.agentGroup.groupInputPlaceholder
                  : t.chat.inputPlaceholder
              }
              className="nodrag nowheel w-full resize-none bg-transparent text-[13px] leading-relaxed text-slate-800 outline-none placeholder:text-slate-400"
            />

            <div className="mt-1 flex items-center justify-between gap-2 text-xs">
              <div className="flex min-w-0 items-center gap-1">
                <button
                  type="button"
                  disabled={uploadingAtt}
                  onClick={() => fileInputRef.current?.click()}
                  title={locale === 'zh' ? '添加文件或图片' : 'Attach files or images'}
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-sky-600"
                >
                  <Paperclip className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={triggerAtButton}
                  title={isGroupChat ? t.botFleet.agentGroup.atMemberTip : t.composer.atTriggerTip}
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-sky-600"
                >
                  <AtSign className="h-3.5 w-3.5" />
                </button>
                {!isGroupChat && (
                  <button
                    type="button"
                    onClick={triggerSlashButton}
                    title={
                      locale === 'zh'
                        ? `打开 ${activeAgent?.label ?? task.activeAgentId} 斜杠命令（/compact、/clear 等）`
                        : `Open ${activeAgent?.label ?? task.activeAgentId} slash commands`
                    }
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-sky-600"
                  >
                    <Slash className="h-3.5 w-3.5" />
                  </button>
                )}
                {!isGroupChat &&
                  !selectedProvider &&
                  activeAgent &&
                  (activeAgent.authStatus === 'unauthenticated' ||
                    activeAgent.authStatus === 'proxy_offline') && (
                    <button
                      type="button"
                      onClick={() => setShowTerminal(true)}
                      className="inline-flex items-center gap-1 truncate rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 hover:bg-amber-100"
                    >
                      <Terminal className="h-3 w-3 shrink-0" />
                      <span className="truncate">{t.composer.loginInTerminal}</span>
                    </button>
                  )}
              </div>

              <div className="flex min-w-0 shrink-0 items-center gap-1">
                {!isGroupChat && (
                  <>
                    <ContextUsageRing usage={contextUsage} variant="composer" compact />
                    <div className="relative min-w-0">
                      <button
                        type="button"
                        onClick={() => setOpenMenu((m) => (m === 'model' ? null : 'model'))}
                        className="inline-flex max-w-full items-center gap-1 overflow-hidden whitespace-nowrap rounded-lg px-1.5 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-950"
                      >
                        <ModelBrandIcon
                          modelId={currentModelId ?? activeAgent?.defaultModel}
                          fallbackAgentId={task.activeAgentId}
                          size={12}
                        />
                        <span className="max-w-[115px] truncate">{currentModelLabel}</span>
                        <ChevronDown className="h-3 w-3 shrink-0 text-slate-400" />
                      </button>
                      {renderModelMenu()}
                    </div>

                    {supportedEfforts.length > 0 && (
                      <div className="relative">
                        <button
                          type="button"
                          title={t.composer.effortTip}
                          onClick={() => setOpenMenu((m) => (m === 'effort' ? null : 'effort'))}
                          className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg px-1.5 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-950"
                        >
                          <Brain className="h-3 w-3 shrink-0 text-violet-500" />
                          <span>{t.composer.shortEfforts[currentEffort]}</span>
                        </button>
                        {renderEffortMenu()}
                      </div>
                    )}
                  </>
                )}

                {activeRun || isGroupRoundBusy ? (
                  <button
                    type="button"
                    onClick={() =>
                      isGroupChat
                        ? void stopAgentGroupRound(task.id)
                        : activeRun && void stopRun(activeRun.id, task.id)
                    }
                    title={isGroupChat ? t.botFleet.group.stopAll : t.chat.stopBtn}
                    className="inline-flex h-6 shrink-0 items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 text-[11px] font-semibold text-rose-700 transition hover:bg-rose-100"
                  >
                    <Square className="h-2.5 w-2.5" />
                    <span>{t.chat.stopBtn}</span>
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={
                      sending ||
                      (!prompt.trim() && attachments.length === 0 && pickedElements.length === 0)
                    }
                    title={t.chat.runBtn}
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-sky-200/95 bg-sky-50 text-sky-700 shadow-2xs transition hover:bg-sky-100 active:scale-[0.97] disabled:border-transparent disabled:bg-slate-100 disabled:text-slate-300 disabled:shadow-none"
                  >
                    {sending ? (
                      <Bot className="h-3 w-3 animate-spin" />
                    ) : (
                      <CornerDownLeft className="h-3 w-3" />
                    )}
                  </button>
                )}
              </div>
            </div>
          </form>

          {!isGroupChat && (
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 px-1 text-[11px] text-slate-500">
              <div className="flex min-w-0 max-w-full items-center gap-1.5 truncate font-mono">
                <span className="truncate font-sans font-medium text-slate-600">{repoBasename}</span>
                <span className="shrink-0 text-slate-300">·</span>
                <span className="truncate">{task.branchName}</span>
              </div>

              <div className="ml-auto flex min-w-0 max-w-full flex-wrap items-center gap-1">
                <div className="relative min-w-0 max-w-full">
                  <button
                    type="button"
                    onClick={() => setOpenMenu((m) => (m === 'agent' ? null : 'agent'))}
                    className="inline-flex max-w-full items-center gap-1 overflow-hidden whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                  >
                    <AgentBrandIcon agentId={task.activeAgentId} size={12} />
                    <span className="max-w-[88px] truncate">
                      {activeAgent?.label ?? task.activeAgentId}
                    </span>
                  </button>
                  {renderAgentMenu('right')}
                </div>

                <div className="relative min-w-0 max-w-full">
                  <button
                    type="button"
                    onClick={() => setOpenMenu((m) => (m === 'profile' ? null : 'profile'))}
                    className={`inline-flex max-w-full items-center gap-1 overflow-hidden whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] transition hover:bg-slate-100 hover:text-slate-900 ${
                      selectedProvider ? 'font-medium text-sky-700' : 'text-slate-500'
                    }`}
                  >
                    {selectedProvider ? (
                      <ProviderBrandIcon
                        presetId={selectedProvider.presetId}
                        name={selectedProvider.name}
                        baseUrl={selectedProvider.baseUrl}
                        size={12}
                      />
                    ) : (
                      <UserCheck className="h-3 w-3 shrink-0 text-slate-400" />
                    )}
                    <span className="max-w-[76px] truncate">
                      {selectedProvider?.name ??
                        activeProfile?.name ??
                        activeAgent?.activeAccountLabel ??
                        t.composer.defaultAccount}
                    </span>
                  </button>
                  {renderProfileMenu('right')}
                </div>

                <div className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => setOpenMenu((m) => (m === 'mode' ? null : 'mode'))}
                    className="inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                  >
                    <Shield className="h-3 w-3 shrink-0 text-slate-400" />
                    <span>{t.composer.modes[task.executionMode ?? 'full-auto']}</span>
                  </button>
                  {renderModeMenu('right')}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="@container bg-gradient-to-t from-white via-white/96 to-white/0 px-2.5 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-3 md:pb-3 @[560px]:px-6 @[560px]:pb-4"
    >
      <div className={`relative mx-auto ${isGroupChat ? 'max-w-3xl' : 'max-w-4xl'}`}>
        <MentionPopover
          open={mentionOpen}
          tab={mentionTab}
          setTab={setMentionTab}
          activeAgentId={task.activeAgentId}
          activeAgentLabel={activeAgent?.label ?? task.activeAgentId}
          commandItems={commandItems}
          agentItems={agentItems}
          fileItems={fileItems}
          snippetItems={snippetItems}
          activeIndex={mentionIndex}
          setActiveIndex={setMentionIndex}
          onSelect={insertMentionItem}
          onExecuteCommandNow={(cmd: AgentSlashCommand) =>
            void runSlashCommandInput(`/${cmd.name}`)
          }
        />

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/*,.txt,.md,.json,.ts,.tsx,.js,.jsx,.py,.go,.rs,.java,.csv,.log,.pdf,.yaml,.yml,.html,.css"
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) {
              void handleAttachFiles(e.target.files);
              e.target.value = '';
            }
          }}
        />

        {/* MOBILE SCHEME A: Ultra-Clean 1-Row Floating Capsule Composer (< md) */}
        {isMobileComposer && (
          <form onSubmit={handleSend} className="space-y-1.5">
            <AttachmentStrip
              attachments={attachments}
              onRemove={(id) => setAttachments((prev) => prev.filter((a) => a.id !== id))}
            />
            {mentionedTargets.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 px-1">
                {mentionedTargets.map((item, idx) => (
                  <span
                    key={`${item.rawToken}-${idx}`}
                    className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-violet-50 py-0.5 pr-1.5 pl-2 text-[11px] font-medium text-violet-900"
                  >
                    <AgentBrandIcon agentId={item.agentId} size={12} />
                    <span>{item.label}</span>
                    <button
                      type="button"
                      onClick={() => removeMentionToken(item.rawToken)}
                      className="rounded-full p-0.5 text-violet-400"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}
            {activeRun && (prompt.trim() || pickedElements.length > 0) && (
              <div className="flex items-center justify-end gap-1.5 px-1">
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => void handleSend(undefined, 'queue')}
                  className="inline-flex h-7 items-center rounded-full border border-slate-200 bg-white px-3 text-[11px] font-medium text-slate-700 shadow-2xs disabled:opacity-50"
                >
                  {t.chat.queueBtn}
                </button>
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => void handleSend(undefined, 'steer')}
                  className="inline-flex h-7 items-center rounded-full bg-slate-900 px-3 text-[11px] font-semibold text-white shadow-2xs disabled:opacity-50"
                >
                  {t.chat.steerBtn}
                </button>
              </div>
            )}

            {/* Mobile Voice Live Waveform / Interim Transcript / Status Strip */}
            {(voice.listening || voice.transcribing || voiceToast || voice.error) && (
              <div
                className={`mb-2 flex items-center gap-2 rounded-2xl border px-3 py-1.5 text-[11.5px] ${
                  voice.error
                    ? 'border-rose-200 bg-rose-50 text-rose-700'
                    : voice.listening
                      ? 'border-rose-200/90 bg-rose-50/90 text-rose-700'
                      : voice.transcribing
                        ? 'border-sky-200 bg-sky-50 text-sky-700'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                }`}
              >
                {voice.listening && (
                  <span className="flex h-3.5 items-end gap-0.5">
                    <span
                      className="w-0.5 rounded-full bg-rose-500 transition-all"
                      style={{ height: `${Math.max(25, Math.round(voice.audioLevel * 100))}%` }}
                    />
                    <span
                      className="w-0.5 rounded-full bg-rose-500 transition-all"
                      style={{ height: `${Math.max(40, Math.round(voice.audioLevel * 95))}%` }}
                    />
                    <span
                      className="w-0.5 rounded-full bg-rose-500 transition-all"
                      style={{ height: `${Math.max(25, Math.round(voice.audioLevel * 80))}%` }}
                    />
                  </span>
                )}
                {voice.transcribing && <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />}
                <span className="min-w-0 flex-1 truncate font-medium">
                  {voice.error
                    ? voice.error
                    : voice.transcribing
                      ? locale === 'zh'
                        ? '正在转写并纠偏项目术语...'
                        : 'Transcribing & correcting terms...'
                      : voice.listening
                        ? voice.interimText ||
                          (locale === 'zh'
                            ? '正在聆听，说完点右侧麦克风填入输入框...'
                            : 'Listening… tap mic to finish')
                        : voiceToast}
                </span>
                {voice.listening && (
                  <button
                    type="button"
                    onClick={() => voice.stop()}
                    className="shrink-0 rounded-full bg-rose-600 px-2 py-0.5 text-[10.5px] font-semibold text-white"
                  >
                    {locale === 'zh' ? '完成' : 'Done'}
                  </button>
                )}
              </div>
            )}

            <div
              className={`flex items-end gap-1.5 rounded-[26px] border border-slate-200/90 bg-slate-100/85 p-1.5 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.08)] transition focus-within:border-slate-300 focus-within:bg-white ${
                activeRun ? 'phasor-composer-running' : ''
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  setMobileSheetSection('root');
                  setMobileSheetOpen(true);
                }}
                aria-label={
                  locale === 'zh' ? '打开快捷工具与模型设置' : 'Open tools & model controls'
                }
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200/80 bg-white text-slate-700 shadow-2xs transition active:scale-95"
              >
                <Plus strokeWidth={2.1} className="h-4 w-4" />
              </button>

              <textarea
                ref={textareaRef}
                value={prompt}
                onChange={handleTextChange}
                onCompositionEnd={() => {
                  compositionEndAtRef.current = Date.now();
                }}
                onKeyDown={handleKeyDown}
                rows={1}
                placeholder={
                  isGroupChat
                    ? t.botFleet.agentGroup.groupInputPlaceholder
                    : locale === 'zh'
                      ? '发送指令给桌面 Agent...'
                      : 'Send prompt to desktop agent...'
                }
                className="max-h-28 min-h-[36px] flex-1 resize-none bg-transparent px-1 py-1.5 text-base leading-snug text-slate-900 outline-none placeholder:text-slate-400"
              />

              {settings.voice?.enabled !== false && (
                <button
                  type="button"
                  disabled={voice.transcribing}
                  onClick={() => voice.toggle()}
                  aria-label={locale === 'zh' ? '语音输入' : 'Voice input'}
                  className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition ${
                    voice.listening
                      ? 'bg-rose-50 text-rose-600'
                      : 'text-slate-500 active:bg-slate-200/70'
                  }`}
                >
                  {voice.transcribing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : voice.listening ? (
                    <MicOff className="h-4 w-4" />
                  ) : (
                    <Mic className="h-4 w-4" />
                  )}
                </button>
              )}

              {activeRun || isGroupRoundBusy ? (
                <button
                  type="button"
                  onClick={() =>
                    isGroupChat
                      ? void stopAgentGroupRound(task.id)
                      : activeRun && void stopRun(activeRun.id, task.id)
                  }
                  aria-label={t.chat.stopBtn}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-rose-600 text-white shadow-xs transition active:scale-95"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={
                    sending ||
                    (!prompt.trim() && attachments.length === 0 && pickedElements.length === 0)
                  }
                  aria-label={t.chat.runBtn}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-900 text-white shadow-xs transition active:scale-95 disabled:bg-slate-200 disabled:text-slate-400"
                >
                  {sending ? (
                    <Bot className="h-4 w-4 animate-spin" />
                  ) : (
                    <CornerDownLeft className="h-4 w-4" />
                  )}
                </button>
              )}
            </div>
          </form>
        )}

        {/* MOBILE CONTROL BOTTOM SHEET (Workbench Shortcuts + Real Brand Agent/Model/Mode Pickers) */}
        <AnimatePresence>
          {mobileSheetOpen && (
            <motion.div
              key="composer-mobile-sheet-backdrop"
              variants={modalBackdropVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/35 backdrop-blur-[2px] md:hidden"
              onClick={() => setMobileSheetOpen(false)}
            >
              <motion.div
                key="composer-mobile-sheet-panel"
                variants={sheetBottomVariants}
                initial="hidden"
                animate="visible"
                exit="exit"
                onClick={(e) => e.stopPropagation()}
                className="flex max-h-[82dvh] w-full flex-col overflow-hidden rounded-t-[28px] bg-white pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl"
              >
                <div className="shrink-0 space-y-2.5 border-b border-slate-100 px-4 pt-2.5 pb-3">
                  <div className="mx-auto h-1 w-9 rounded-full bg-slate-200" />
                  <div className="flex items-center justify-between">
                    {mobileSheetSection !== 'root' ? (
                      <button
                        type="button"
                        onClick={() => setMobileSheetSection('root')}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700"
                      >
                        <ArrowLeft className="h-4 w-4" />
                        <span>{locale === 'zh' ? '返回' : 'Back'}</span>
                      </button>
                    ) : (
                      <span className="text-[13.5px] font-bold text-slate-900">
                        {locale === 'zh' ? '快捷控制与工坊' : 'Controls & Workbench'}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setMobileSheetOpen(false)}
                      className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600"
                    >
                      {locale === 'zh' ? '完成' : 'Done'}
                    </button>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto overscroll-contain p-4">
                  {mobileSheetSection === 'root' && (
                    <div className="space-y-4">
                      {/* 4 Workbench Tiles */}
                      <div className="grid grid-cols-4 gap-2 text-center text-[11px]">
                        {[
                          {
                            id: 'files' as const,
                            label: locale === 'zh' ? '文件' : 'Files',
                            icon: FileCode2,
                            cls: 'bg-sky-50 text-sky-600'
                          },
                          {
                            id: 'diff' as const,
                            label: 'Git',
                            icon: GitBranch,
                            cls: 'bg-emerald-50 text-emerald-600'
                          },
                          {
                            id: 'tree' as const,
                            label: locale === 'zh' ? '过程树' : 'Tree',
                            icon: GitFork,
                            cls: 'bg-violet-50 text-violet-600'
                          },
                          {
                            id: 'terminal' as const,
                            label: locale === 'zh' ? '终端' : 'Term',
                            icon: Terminal,
                            cls: 'bg-amber-50 text-amber-600'
                          }
                        ].map((tile) => {
                          const Icon = tile.icon;
                          return (
                            <button
                              key={tile.id}
                              type="button"
                              onClick={() => {
                                setMobileSheetOpen(false);
                                soloInspectorPanel(tile.id);
                              }}
                              className="flex flex-col items-center gap-1.5 rounded-2xl border border-slate-200/75 bg-slate-50/70 py-3 transition active:scale-95"
                            >
                              <span
                                className={`flex h-9 w-9 items-center justify-center rounded-xl ${tile.cls}`}
                              >
                                <Icon className="h-4 w-4" />
                              </span>
                              <span className="font-medium text-slate-700">{tile.label}</span>
                            </button>
                          );
                        })}
                      </div>

                      {/* 3 Quick Input Triggers */}
                      <div className="grid grid-cols-3 gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            setMobileSheetOpen(false);
                            fileInputRef.current?.click();
                          }}
                          className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200/80 bg-white py-2.5 font-medium text-slate-700 active:bg-slate-50"
                        >
                          <Paperclip className="h-3.5 w-3.5 text-slate-500" />
                          <span>{locale === 'zh' ? '上传附件' : 'Attach'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMobileSheetOpen(false);
                            triggerAtButton();
                          }}
                          className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200/80 bg-white py-2.5 font-medium text-slate-700 active:bg-slate-50"
                        >
                          <AtSign className="h-3.5 w-3.5 text-violet-600" />
                          <span>{locale === 'zh' ? '委派专家' : 'Delegate'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMobileSheetOpen(false);
                            triggerSlashButton();
                          }}
                          className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200/80 bg-white py-2.5 font-medium text-slate-700 active:bg-slate-50"
                        >
                          <Slash className="h-3.5 w-3.5 text-sky-600" />
                          <span>{locale === 'zh' ? '斜杠命令' : 'Commands'}</span>
                        </button>
                      </div>

                      {/* Native-style Grouped Settings Rows with Real Brand Icons */}
                      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-slate-50/70 divide-y divide-slate-200/70 text-xs">
                        <button
                          type="button"
                          onClick={() => setMobileSheetSection('agent')}
                          className="flex w-full items-center justify-between px-3.5 py-3 text-left active:bg-slate-100"
                        >
                          <span className="text-slate-500">
                            {locale === 'zh' ? '主力 Agent' : 'Agent'}
                          </span>
                          <span className="flex items-center gap-1.5 font-semibold text-slate-900">
                            <AgentBrandIcon agentId={task.activeAgentId} size={15} />
                            <span>{activeAgent?.label ?? task.activeAgentId}</span>
                            <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setMobileSheetSection('model')}
                          className="flex w-full items-center justify-between px-3.5 py-3 text-left active:bg-slate-100"
                        >
                          <span className="text-slate-500">
                            {locale === 'zh' ? '大模型' : 'Model'}
                          </span>
                          <span className="flex max-w-[65%] items-center gap-1.5 font-semibold text-slate-900">
                            <ModelBrandIcon
                              modelId={currentModelId ?? activeAgent?.defaultModel}
                              fallbackAgentId={task.activeAgentId}
                              size={15}
                            />
                            <span className="truncate">{currentModelLabel}</span>
                            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setMobileSheetSection('profile')}
                          className="flex w-full items-center justify-between px-3.5 py-3 text-left active:bg-slate-100"
                        >
                          <span className="text-slate-500">
                            {locale === 'zh' ? '账号 / 服务商' : 'Account / Provider'}
                          </span>
                          <span className="flex max-w-[60%] items-center gap-1.5 font-medium text-slate-800">
                            {selectedProvider ? (
                              <ProviderBrandIcon
                                presetId={selectedProvider.presetId}
                                name={selectedProvider.name}
                                baseUrl={selectedProvider.baseUrl}
                                size={14}
                              />
                            ) : (
                              <UserCheck className="h-3.5 w-3.5 text-slate-400" />
                            )}
                            <span className="truncate">
                              {selectedProvider?.name ??
                                activeProfile?.name ??
                                activeAgent?.activeAccountLabel ??
                                t.composer.defaultAccount}
                            </span>
                            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setMobileSheetSection('mode')}
                          className="flex w-full items-center justify-between px-3.5 py-3 text-left active:bg-slate-100"
                        >
                          <span className="text-slate-500">
                            {locale === 'zh' ? '执行权限' : 'Execution Mode'}
                          </span>
                          <span className="flex items-center gap-1.5 font-medium text-emerald-700">
                            <Shield className="h-3.5 w-3.5" />
                            <span>{t.composer.modes[task.executionMode ?? 'full-auto']}</span>
                            <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                          </span>
                        </button>

                        {supportedEfforts.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setMobileSheetSection('effort')}
                            className="flex w-full items-center justify-between px-3.5 py-3 text-left active:bg-slate-100"
                          >
                            <span className="text-slate-500">
                              {locale === 'zh' ? '思考强度' : 'Reasoning Effort'}
                            </span>
                            <span className="flex items-center gap-1.5 font-medium text-violet-700">
                              <Brain className="h-3.5 w-3.5" />
                              <span>{t.composer.efforts[currentEffort]}</span>
                              <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                            </span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => void handleToggleAutoSubmitAfterVoice()}
                          className="flex w-full items-center justify-between px-3.5 py-3 text-left active:bg-slate-100"
                        >
                          <span className="flex items-center gap-1.5 text-slate-600">
                            <Mic className="h-3.5 w-3.5 text-sky-600" />
                            <span>
                              {locale === 'zh' ? '语音说完自动发送' : 'Auto-send after voice'}
                            </span>
                          </span>
                          <span
                            className={`inline-flex h-5 w-9 items-center rounded-full p-0.5 transition ${
                              settings.voice?.autoSubmitAfterVoice ? 'bg-sky-600' : 'bg-slate-300'
                            }`}
                          >
                            <span
                              className={`h-4 w-4 rounded-full bg-white shadow-2xs transition ${
                                settings.voice?.autoSubmitAfterVoice
                                  ? 'translate-x-4'
                                  : 'translate-x-0'
                              }`}
                            />
                          </span>
                        </button>

                        <div className="flex items-center justify-between px-3.5 py-2.5">
                          <ContextUsageRing usage={contextUsage} variant="composer" />
                          <button
                            type="button"
                            disabled={sending || Boolean(activeRun)}
                            onClick={() => {
                              setMobileSheetOpen(false);
                              void runSlashCommandInput(
                                task.activeAgentId === 'gemini' ? '/compress' : '/compact'
                              );
                            }}
                            className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 disabled:opacity-40"
                          >
                            {locale === 'zh' ? '压缩上下文' : 'Compact'}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {mobileSheetSection === 'agent' && (
                    <div className="space-y-1.5 text-xs">
                      {agents
                        .filter(
                          (a) =>
                            a.id === task.activeAgentId || settings.engines[a.id]?.enabled !== false
                        )
                        .map((a) => {
                          const selected = a.id === task.activeAgentId;
                          return (
                            <button
                              key={a.id}
                              type="button"
                              onClick={() => {
                                void handleSelectAgent(a.id);
                                setMobileSheetOpen(false);
                              }}
                              className={`flex w-full items-center justify-between rounded-2xl border px-3.5 py-3 text-left ${
                                selected
                                  ? 'border-sky-300 bg-sky-50/70 font-semibold text-sky-950'
                                  : 'border-slate-200/80 bg-white text-slate-800'
                              }`}
                            >
                              <span className="flex items-center gap-2.5">
                                <AgentBrandIcon agentId={a.id} size={18} />
                                <span>{a.label}</span>
                              </span>
                              {selected && <Check className="h-4 w-4 text-sky-600" />}
                            </button>
                          );
                        })}
                    </div>
                  )}

                  {mobileSheetSection === 'model' && (
                    <div className="space-y-1.5 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          void handleSelectModel(null);
                          setMobileSheetOpen(false);
                        }}
                        className={`flex w-full items-center justify-between rounded-2xl border px-3.5 py-3 text-left ${
                          !currentModelId
                            ? 'border-sky-300 bg-sky-50/70 font-semibold text-sky-950'
                            : 'border-slate-200/80 bg-white text-slate-800'
                        }`}
                      >
                        <span>{t.composer.cliDefaultModel}</span>
                        {!currentModelId && <Check className="h-4 w-4 text-sky-600" />}
                      </button>
                      {activeModels.map((m) => {
                        const selected = !selectedProvider && currentModelId === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              void handleSelectModel(m.id);
                              setMobileSheetOpen(false);
                            }}
                            className={`flex w-full items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-left ${
                              selected
                                ? 'border-sky-300 bg-sky-50/70 font-semibold text-sky-950'
                                : 'border-slate-200/80 bg-white text-slate-800'
                            }`}
                          >
                            <span className="flex min-w-0 items-center gap-2.5">
                              <ModelBrandIcon
                                modelId={m.id}
                                fallbackAgentId={task.activeAgentId}
                                size={16}
                              />
                              <span className="truncate">{m.label}</span>
                            </span>
                            {selected && <Check className="h-4 w-4 shrink-0 text-sky-600" />}
                          </button>
                        );
                      })}
                      {orderedProviders.map((prov) =>
                        toProviderModelOptions(prov).map((m) => {
                          const selected =
                            currentModelId === m.id &&
                            (!selectedProvider || selectedProvider.id === prov.id);
                          return (
                            <button
                              key={`${prov.id}:${m.id}`}
                              type="button"
                              onClick={() => {
                                void handleSelectProviderModel(prov, m.id);
                                setMobileSheetOpen(false);
                              }}
                              className={`flex w-full items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-left ${
                                selected
                                  ? 'border-sky-300 bg-sky-50/70 font-semibold text-sky-950'
                                  : 'border-slate-200/80 bg-white text-slate-800'
                              }`}
                            >
                              <span className="flex min-w-0 items-center gap-2.5">
                                <ModelBrandIcon
                                  modelId={m.id}
                                  fallbackAgentId={task.activeAgentId}
                                  size={16}
                                />
                                <span className="min-w-0">
                                  <span className="block truncate">{m.label}</span>
                                  <span className="block truncate text-[10px] text-slate-400">
                                    {prov.name}
                                  </span>
                                </span>
                              </span>
                              {selected && <Check className="h-4 w-4 shrink-0 text-sky-600" />}
                            </button>
                          );
                        })
                      )}
                    </div>
                  )}

                  {mobileSheetSection === 'profile' && (
                    <div className="space-y-1.5 text-xs">
                      {agentProfiles.map((p) => {
                        const selected = !selectedProvider && p.id === activeProfile?.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              void handleSelectProfile(p.id);
                              setMobileSheetOpen(false);
                            }}
                            className={`flex w-full items-center justify-between rounded-2xl border px-3.5 py-3 text-left ${
                              selected
                                ? 'border-sky-300 bg-sky-50/70 font-semibold text-sky-950'
                                : 'border-slate-200/80 bg-white text-slate-800'
                            }`}
                          >
                            <span className="truncate">{p.name}</span>
                            <span className="font-mono text-[11px] text-slate-400">
                              {p.quotaUsedPercent}%
                            </span>
                          </button>
                        );
                      })}
                      {distributedProviders.map((prov) => {
                        const selected = selectedProvider?.id === prov.id;
                        return (
                          <button
                            key={prov.id}
                            type="button"
                            onClick={() => {
                              void handleSelectUnifiedProvider(prov);
                              setMobileSheetOpen(false);
                            }}
                            className={`flex w-full items-center justify-between rounded-2xl border px-3.5 py-3 text-left ${
                              selected
                                ? 'border-sky-300 bg-sky-50/70 font-semibold text-sky-950'
                                : 'border-slate-200/80 bg-white text-slate-800'
                            }`}
                          >
                            <span className="flex items-center gap-2">
                              <ProviderBrandIcon
                                presetId={prov.presetId}
                                name={prov.name}
                                baseUrl={prov.baseUrl}
                                size={16}
                              />
                              <span>{prov.name}</span>
                            </span>
                            {selected && <Check className="h-4 w-4 text-sky-600" />}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {mobileSheetSection === 'mode' && (
                    <div className="space-y-1.5 text-xs">
                      {EXECUTION_MODES.map((m) => {
                        const selected = (task.executionMode ?? 'full-auto') === m;
                        return (
                          <button
                            key={m}
                            type="button"
                            onClick={() => {
                              void handleSelectMode(m);
                              setMobileSheetOpen(false);
                            }}
                            className={`flex w-full items-center justify-between rounded-2xl border px-3.5 py-3 text-left ${
                              selected
                                ? 'border-sky-300 bg-sky-50/70 font-semibold text-sky-950'
                                : 'border-slate-200/80 bg-white text-slate-800'
                            }`}
                          >
                            <span>{t.composer.modes[m]}</span>
                            {selected && <Check className="h-4 w-4 text-sky-600" />}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {mobileSheetSection === 'effort' && (
                    <div className="space-y-1.5 text-xs">
                      {supportedEfforts.map((ef) => {
                        const selected = currentEffort === ef;
                        return (
                          <button
                            key={ef}
                            type="button"
                            onClick={() => {
                              void handleSelectEffort(ef);
                              setMobileSheetOpen(false);
                            }}
                            className={`flex w-full items-center justify-between rounded-2xl border px-3.5 py-3 text-left ${
                              selected
                                ? 'border-sky-300 bg-sky-50/80 font-semibold text-sky-900'
                                : 'border-slate-200/80 bg-[var(--surface-card)] text-slate-800'
                            }`}
                          >
                            <span>{t.composer.efforts[ef]}</span>
                            {selected && <Check className="h-4 w-4 text-sky-600" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* DEDICATED MINIMAL DESKTOP COMPOSER FOR AGENT GROUP CHAT */}
        {!isMobileComposer && isGroupChat && (
          <form
            onSubmit={handleSend}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (e.dataTransfer.files?.length) void handleAttachFiles(e.dataTransfer.files);
            }}
            className={`rounded-[22px] border border-[var(--border-subtle)] bg-[var(--surface-card)] shadow-[0_2px_6px_rgba(31,29,26,0.035),0_12px_28px_-10px_rgba(31,29,26,0.08)] transition duration-200 focus-within:border-[var(--border-strong)] focus-within:shadow-[0_4px_12px_rgba(31,29,26,0.05),0_16px_34px_-10px_rgba(31,29,26,0.1)] ${
              isGroupRoundBusy ? 'phasor-composer-running' : ''
            }`}
          >
            {(pendingReplyQuote || attachments.length > 0 || pickedElements.length > 0) && (
              <div className="px-3 pt-2.5 pb-0.5">
                {pendingReplyQuote && (
                  <div className="mb-1.5 flex items-start justify-between gap-2 rounded-xl border border-sky-200/80 bg-sky-50/60 px-3 py-1.5 text-[11.5px] text-slate-700">
                    <div className="min-w-0 flex-1 border-l-2 border-sky-500 pl-2">
                      <div className="font-semibold text-sky-800">
                        {t.botFleet.agentGroup.replyingTo} {pendingReplyQuote.senderName}
                        {pendingReplyQuote.senderHandle
                          ? ` (@${pendingReplyQuote.senderHandle})`
                          : ''}
                      </div>
                      <div className="truncate text-[11px] text-slate-500">
                        {pendingReplyQuote.excerpt}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPendingReplyQuote(task.id, null)}
                      className="rounded-md p-0.5 text-slate-400 transition hover:bg-slate-200/60 hover:text-slate-700"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
                <AttachmentStrip
                  attachments={attachments}
                  onRemove={(id) => setAttachments((prev) => prev.filter((a) => a.id !== id))}
                />
                <SmoothCollapse open={pickedElements.length > 0}>
                  <div className="mb-1 flex flex-wrap items-center gap-1.5">
                    {pickedElements.map((el) => {
                      const sourceLoc = formatSourceLocation(el.frameworkSource);
                      return (
                        <span
                          key={el.id}
                          title={`${el.selector} (${el.rect.width}×${el.rect.height})`}
                          className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 py-0.5 pr-1 pl-2 text-[11px] font-medium text-slate-800"
                        >
                          <Crosshair className="h-3 w-3 shrink-0 text-slate-500" />
                          <span className="truncate font-mono text-[10.5px]">
                            {formatPickedElementSummary(el)}
                          </span>
                          {sourceLoc && (
                            <button
                              type="button"
                              onClick={() => void openFileInInspector(task.id, sourceLoc)}
                              title={t.inspector.pickedOpenSourceTip}
                              className="max-w-[160px] truncate rounded bg-white px-1 py-0.2 font-mono text-[10px] text-slate-700 underline decoration-slate-300 transition hover:text-slate-950"
                            >
                              {sourceLoc.split(/[/\\]/).pop()}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => removePickedBrowserElement(task.id, el.id)}
                            className="rounded p-0.5 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700"
                          >
                            <X className="h-2.5 w-2.5" />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                </SmoothCollapse>
              </div>
            )}

            <div className="flex items-end gap-1.5 px-2.5 py-2">
              <div className="flex shrink-0 items-center gap-0.5 pb-0.5">
                <button
                  type="button"
                  disabled={uploadingAtt}
                  onClick={() => fileInputRef.current?.click()}
                  title={
                    locale === 'zh'
                      ? '添加文件或图片（支持粘贴截图/拖拽）'
                      : 'Attach files or images (paste/drop supported)'
                  }
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                >
                  <Paperclip className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={triggerAtButton}
                  title={t.botFleet.agentGroup.atMemberTip}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-sky-600"
                >
                  <AtSign className="h-4 w-4" />
                </button>
              </div>

              <textarea
                ref={textareaRef}
                value={prompt}
                onChange={handleTextChange}
                onPaste={(e) => {
                  const pasted = Array.from(e.clipboardData?.items ?? [])
                    .filter((it) => it.kind === 'file')
                    .map((it) => it.getAsFile())
                    .filter((f): f is File => Boolean(f));
                  if (pasted.length > 0) {
                    e.preventDefault();
                    void handleAttachFiles(pasted);
                  }
                }}
                onCompositionEnd={() => {
                  compositionEndAtRef.current = Date.now();
                }}
                onKeyDown={handleKeyDown}
                rows={1}
                placeholder={t.botFleet.agentGroup.groupInputPlaceholder}
                className="phasor-smooth-textarea max-h-[140px] min-h-[24px] flex-1 resize-none bg-transparent py-1.5 text-[13.5px] leading-relaxed text-slate-800 outline-none placeholder:text-slate-400"
              />

              <div className="flex shrink-0 items-center gap-1 pb-0.5">
                {(voice.listening || voice.transcribing || voiceToast || voice.error) && (
                  <span
                    className={`hidden max-w-[160px] items-center gap-1.5 truncate rounded-full border px-2 py-0.5 text-[10.5px] sm:inline-flex ${
                      voice.error
                        ? 'border-rose-200 bg-rose-50 text-rose-700'
                        : voice.listening
                          ? 'border-sky-200 bg-sky-50 text-sky-700'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    <span className="truncate">
                      {voice.error
                        ? voice.error
                        : voice.transcribing
                          ? locale === 'zh'
                            ? '转写中...'
                            : 'Transcribing...'
                          : voice.listening
                            ? voice.interimText || (locale === 'zh' ? '聆听中...' : 'Listening...')
                            : voiceToast}
                    </span>
                  </span>
                )}
                {settings.voice?.enabled !== false && (
                  <button
                    type="button"
                    disabled={voice.transcribing}
                    onClick={() => voice.toggle()}
                    title={
                      voice.listening
                        ? locale === 'zh'
                          ? '停止语音听写'
                          : 'Stop voice dictation'
                        : locale === 'zh'
                          ? `语音输入 (${settings.voice?.pushToTalkKey || 'Alt+Space'})`
                          : `Voice input (${settings.voice?.pushToTalkKey || 'Alt+Space'})`
                    }
                    className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition ${
                      voice.listening
                        ? 'bg-rose-50 text-rose-600 ring-1 ring-rose-200'
                        : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
                    }`}
                  >
                    {voice.transcribing ? (
                      <Loader2 className="h-4 w-4 animate-spin text-slate-600" />
                    ) : voice.listening ? (
                      <MicOff className="h-4 w-4" />
                    ) : (
                      <Mic className="h-4 w-4" />
                    )}
                  </button>
                )}

                {isGroupRoundBusy ? (
                  <>
                    {(prompt.trim() || attachments.length > 0 || pickedElements.length > 0) && (
                      <button
                        type="submit"
                        disabled={sending}
                        className="inline-flex h-8 shrink-0 items-center whitespace-nowrap rounded-full bg-[var(--control-primary)] px-3 text-[11.5px] font-semibold text-[var(--control-primary-fg)] shadow-2xs transition hover:opacity-92 disabled:opacity-50"
                      >
                        {t.botFleet.agentGroup.interruptSend}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void stopAgentGroupRound(task.id)}
                      title={t.botFleet.group.stopAll}
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-rose-200/90 bg-rose-50 text-rose-600 transition hover:bg-rose-100"
                    >
                      <Square className="h-3 w-3 fill-current" />
                    </button>
                  </>
                ) : (
                  <button
                    type="submit"
                    disabled={
                      sending ||
                      (!prompt.trim() && attachments.length === 0 && pickedElements.length === 0)
                    }
                    title={t.chat.runBtn}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--control-primary)] text-[var(--control-primary-fg)] shadow-2xs transition hover:opacity-92 active:scale-[0.96] disabled:bg-[var(--surface-subtle)] disabled:text-slate-300 disabled:shadow-none"
                  >
                    {sending ? (
                      <Bot className="h-4 w-4 animate-spin" />
                    ) : (
                      <CornerDownLeft className="h-4 w-4" />
                    )}
                  </button>
                )}
              </div>
            </div>
          </form>
        )}

        {/* DESKTOP COMPOSER (Standard single-agent sessions & tasks) */}
        {!isMobileComposer && !isGroupChat && (
          <form
            onSubmit={handleSend}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (e.dataTransfer.files?.length) void handleAttachFiles(e.dataTransfer.files);
            }}
            className={`rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] shadow-[0_2px_6px_rgba(31,29,26,0.035),0_12px_30px_-10px_rgba(31,29,26,0.08)] transition duration-200 focus-within:border-[var(--border-strong)] focus-within:shadow-[0_4px_12px_rgba(31,29,26,0.045),0_18px_38px_-10px_rgba(31,29,26,0.1)] ${
              activeRun ? 'phasor-composer-running' : ''
            }`}
          >
            {/* Pure Input Zone */}
            <div className="px-3 pt-2.5 pb-1 sm:px-4 sm:pt-3">
              {pendingReplyQuote && (
                <div className="mb-2 flex items-start justify-between gap-2 rounded-xl border border-sky-200/80 bg-sky-50/60 px-3 py-1.5 text-[11.5px] text-slate-700">
                  <div className="min-w-0 flex-1 border-l-2 border-sky-500 pl-2">
                    <div className="font-semibold text-sky-800">
                      {t.botFleet.agentGroup.replyingTo} {pendingReplyQuote.senderName}
                      {pendingReplyQuote.senderHandle ? ` (@${pendingReplyQuote.senderHandle})` : ''}
                    </div>
                    <div className="truncate text-[11px] text-slate-500">
                      {pendingReplyQuote.excerpt}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPendingReplyQuote(task.id, null)}
                    className="rounded-md p-0.5 text-slate-400 transition hover:bg-slate-200/60 hover:text-slate-700"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
              <AttachmentStrip
                attachments={attachments}
                onRemove={(id) => setAttachments((prev) => prev.filter((a) => a.id !== id))}
              />
              <SmoothCollapse open={pickedElements.length > 0}>
                <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                  {pickedElements.map((el) => {
                    const sourceLoc = formatSourceLocation(el.frameworkSource);
                    return (
                      <span
                        key={el.id}
                        title={`${el.selector} (${el.rect.width}×${el.rect.height})`}
                        className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 py-0.5 pr-1 pl-2 text-[11px] font-medium text-slate-800"
                      >
                        <Crosshair className="h-3 w-3 shrink-0 text-slate-500" />
                        <span className="truncate font-mono text-[10.5px]">
                          {formatPickedElementSummary(el)}
                        </span>
                        {sourceLoc && (
                          <button
                            type="button"
                            onClick={() => void openFileInInspector(task.id, sourceLoc)}
                            title={t.inspector.pickedOpenSourceTip}
                            className="max-w-[160px] truncate rounded bg-white px-1 py-0.2 font-mono text-[10px] text-slate-700 underline decoration-slate-300 transition hover:text-slate-950"
                          >
                            {sourceLoc.split(/[/\\]/).pop()}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => removePickedBrowserElement(task.id, el.id)}
                          className="rounded p-0.5 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700"
                        >
                          <X className="h-2.5 w-2.5" />
                        </button>
                      </span>
                    );
                  })}
                </div>
              </SmoothCollapse>
              <SmoothCollapse open={mentionedTargets.length > 0}>
                <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                  <span className="text-[10.5px] font-medium text-slate-400">
                    {mentionedTargets.length > 1
                      ? delegationPreview.isPipeline
                        ? locale === 'zh'
                          ? '串行流水线：'
                          : 'Pipeline:'
                        : locale === 'zh'
                          ? '并行委派：'
                          : 'Parallel delegate:'
                      : locale === 'zh'
                        ? '委派给：'
                        : 'Delegate to:'}
                  </span>
                  {mentionedTargets.map((item, idx) => (
                    <span
                      key={`${item.rawToken}-${idx}`}
                      className="inline-flex items-center gap-1.5"
                    >
                      {idx > 0 && delegationPreview.isPipeline && (
                        <span className="text-[11px] font-semibold text-slate-400">→</span>
                      )}
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 py-0.5 pr-1.5 pl-2 text-[11px] font-medium text-slate-800">
                        <AgentBrandIcon agentId={item.agentId} size={13} />
                        <span>{item.label}</span>
                        <button
                          type="button"
                          onClick={() => removeMentionToken(item.rawToken)}
                          className="rounded-full p-0.5 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700"
                        >
                          <X className="h-2.5 w-2.5" />
                        </button>
                      </span>
                    </span>
                  ))}
                </div>
              </SmoothCollapse>
              {mentionedTargets.length === 0 && contextSyncMode !== 'none' && !activeRun && (
                <div className="mb-1.5 inline-flex max-w-full items-center gap-1.5 rounded-full border border-slate-200/80 bg-slate-50 px-2.5 py-0.5 text-[10.5px] font-medium text-slate-600">
                  <ArrowRightLeft className="h-2.5 w-2.5 shrink-0 text-slate-400" />
                  <span className="truncate">
                    {contextSyncMode === 'compacted'
                      ? locale === 'zh'
                        ? '上下文已压缩 · 下次发送将携带精简检查点开启新会话'
                        : 'Context compacted · next message starts fresh with the compact checkpoint'
                      : t.composer.agentSwitchContextBadge}
                  </span>
                </div>
              )}
              {!selectedProvider &&
                activeAgent &&
                (activeAgent.authStatus === 'unauthenticated' ||
                  activeAgent.authStatus === 'proxy_offline') && (
                  <div className="mb-1.5">
                    <button
                      type="button"
                      onClick={() => setShowTerminal(true)}
                      className="inline-flex max-w-full items-center gap-1 overflow-hidden whitespace-nowrap rounded-md border border-amber-200/90 bg-amber-50/80 px-2 py-0.5 text-[10.5px] font-medium text-amber-800 hover:bg-amber-100/80"
                    >
                      <Terminal className="h-3 w-3 shrink-0" />
                      <span className="truncate">
                        {activeAgent.statusDetail || t.composer.authBadges[activeAgent.authStatus]}{' '}
                        · {t.composer.loginInTerminal}
                      </span>
                    </button>
                  </div>
                )}

              <textarea
                ref={textareaRef}
                value={prompt}
                onChange={handleTextChange}
                onPaste={(e) => {
                  const pasted = Array.from(e.clipboardData?.items ?? [])
                    .filter((it) => it.kind === 'file')
                    .map((it) => it.getAsFile())
                    .filter((f): f is File => Boolean(f));
                  if (pasted.length > 0) {
                    e.preventDefault();
                    void handleAttachFiles(pasted);
                  }
                }}
                onCompositionEnd={() => {
                  compositionEndAtRef.current = Date.now();
                }}
                onKeyDown={handleKeyDown}
                rows={2}
                placeholder={t.chat.inputPlaceholder}
                className="phasor-smooth-textarea w-full resize-none bg-transparent py-0.5 text-base leading-relaxed text-slate-800 outline-none placeholder:text-slate-400 sm:text-[13.5px]"
              />
            </div>

            {/* Seamless Bottom Control Strip (No Gray Fill, No Internal Divider) */}
            <div className="flex flex-wrap items-center justify-between gap-x-1.5 gap-y-1 px-2.5 pt-0.5 pb-2 text-[11.5px] sm:gap-x-2 sm:gap-y-1.5 sm:px-3 sm:pb-2.5 @[680px]:flex-nowrap">
              {/* Left: Quick Triggers + Agent · Mode · Profile · Branch */}
              <div className="flex min-w-0 max-w-full flex-wrap items-center gap-x-0.5 gap-y-1 @[680px]:flex-1 @[680px]:flex-nowrap">
                <button
                  type="button"
                  disabled={uploadingAtt}
                  onClick={() => fileInputRef.current?.click()}
                  title={
                    locale === 'zh'
                      ? '添加文件或图片（支持粘贴截图/拖拽）'
                      : 'Attach files or images (paste/drop supported)'
                  }
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 sm:h-6 sm:w-6"
                >
                  <Paperclip className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={triggerAtButton}
                  title={t.composer.atTriggerTip}
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 sm:h-6 sm:w-6"
                >
                  <AtSign className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={triggerSlashButton}
                  title={
                    locale === 'zh'
                      ? `打开 ${activeAgent?.label ?? task.activeAgentId} 斜杠命令（/compact、/clear 等）`
                      : `Open ${activeAgent?.label ?? task.activeAgentId} slash commands`
                  }
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 sm:h-6 sm:w-6"
                >
                  <Slash className="h-3.5 w-3.5" />
                </button>

                <span className="mx-1 hidden h-3.5 w-px shrink-0 bg-slate-200/80 sm:block" />

                {/* 1. Agent Selector */}
                <div className="min-w-0 max-w-full sm:relative">
                  <button
                    type="button"
                    onClick={() => setOpenMenu((m) => (m === 'agent' ? null : 'agent'))}
                    className="inline-flex max-w-full items-center gap-1.5 overflow-hidden whitespace-nowrap rounded-lg px-1.5 py-1 font-medium text-slate-700 transition hover:bg-slate-100 hover:text-slate-950"
                  >
                    <AgentBrandIcon agentId={task.activeAgentId} size={14} />
                    <span className="max-w-[92px] truncate sm:max-w-[110px] @[760px]:max-w-[135px]">
                      {activeAgent?.label ?? task.activeAgentId}
                    </span>
                    <ChevronDown className="h-3 w-3 shrink-0 text-slate-400" />
                  </button>
                  {renderAgentMenu('left')}
                </div>

                {/* 2. Execution Mode Selector */}
                <div className="shrink-0 sm:relative">
                  <button
                    type="button"
                    onClick={() => setOpenMenu((m) => (m === 'mode' ? null : 'mode'))}
                    className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg px-1.5 py-1 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
                  >
                    <Shield className="h-3 w-3 shrink-0 text-slate-400" />
                    <span className="whitespace-nowrap">
                      {t.composer.modes[task.executionMode ?? 'full-auto']}
                    </span>
                  </button>
                  {renderModeMenu('left')}
                </div>

                {/* 3. Account / Quota Profile / Distributed Provider Selector */}
                <div className="min-w-0 max-w-full sm:relative">
                  <button
                    type="button"
                    onClick={() => setOpenMenu((m) => (m === 'profile' ? null : 'profile'))}
                    className="inline-flex max-w-full items-center gap-1 overflow-hidden whitespace-nowrap rounded-lg px-1.5 py-1 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
                  >
                    {selectedProvider ? (
                      <ProviderBrandIcon
                        presetId={selectedProvider.presetId}
                        name={selectedProvider.name}
                        baseUrl={selectedProvider.baseUrl}
                        size={12}
                      />
                    ) : (
                      <UserCheck className="h-3 w-3 shrink-0 text-slate-400" />
                    )}
                    <span className="max-w-[78px] truncate sm:max-w-[100px] @[760px]:max-w-[130px]">
                      {selectedProvider?.name ??
                        activeProfile?.name ??
                        activeAgent?.activeAccountLabel ??
                        t.composer.defaultAccount}
                    </span>
                  </button>
                  {renderProfileMenu('auto')}
                </div>

                {/* 4. Git Branch Switcher (available before first message is sent) */}
                {canSwitchBranch && localBranches.length > 0 && (
                  <div className="min-w-0 max-w-full sm:relative">
                    <button
                      type="button"
                      disabled={switchingBranch}
                      onClick={() => setOpenMenu((m) => (m === 'branch' ? null : 'branch'))}
                      title={locale === 'zh' ? '切换 Git 分支' : 'Switch Git branch'}
                      className="inline-flex max-w-full items-center gap-1 overflow-hidden whitespace-nowrap rounded-lg px-1.5 py-1 font-mono text-[11px] text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50"
                    >
                      <GitBranch className="h-3 w-3 shrink-0 text-slate-400" />
                      <span className="max-w-[80px] truncate sm:max-w-[100px]">
                        {currentGitBranch ?? task.branchName}
                      </span>
                    </button>
                    <AnimatePresence>
                      {openMenu === 'branch' && (
                        <motion.div
                          key="composer-branch-menu"
                          variants={popoverUpVariants}
                          initial="hidden"
                          animate="visible"
                          exit="exit"
                          style={{ transformOrigin: 'bottom left' }}
                          className="nodrag nowheel absolute right-0 bottom-full left-0 z-50 mb-1.5 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl sm:right-auto sm:left-0 sm:w-56 sm:max-w-[calc(100vw-2rem)]"
                        >
                          <div className="px-2 py-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                            {locale === 'zh' ? '切换 Git 分支' : 'Switch Git Branch'}
                          </div>
                          <div className="max-h-56 overflow-y-auto">
                            {localBranches.map((br) => {
                              const selected = br === (currentGitBranch ?? task.branchName);
                              return (
                                <button
                                  key={br}
                                  type="button"
                                  onClick={() => void handleCheckoutBranch(br)}
                                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left font-mono text-[11px] transition ${
                                    selected
                                      ? 'bg-slate-100 font-semibold text-slate-900'
                                      : 'text-slate-700 hover:bg-slate-50'
                                  }`}
                                >
                                  <span className="flex min-w-0 items-center gap-1.5">
                                    <GitBranch className="h-3 w-3 shrink-0 text-slate-400" />
                                    <span className="truncate">{br}</span>
                                  </span>
                                  {selected && (
                                    <Check className="h-3.5 w-3.5 shrink-0 text-slate-900" />
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                )}
              </div>

              {/* Right Selectors: Voice + Context Usage + Model + Effort + Send/Stop */}
              <div className="flex w-full min-w-0 shrink-0 items-center justify-between gap-1 @[680px]:ml-auto @[680px]:w-auto @[680px]:justify-end">
                <div className="flex min-w-0 items-center gap-1">
                  {(voice.listening || voice.transcribing || voiceToast || voice.error) && (
                    <span
                      className={`hidden max-w-[200px] items-center gap-1.5 truncate rounded-full border px-2 py-0.5 text-[10.5px] sm:inline-flex ${
                        voice.error
                          ? 'border-rose-200 bg-rose-50 text-rose-700'
                          : voice.listening
                            ? 'border-sky-200 bg-sky-50 text-sky-700'
                            : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {voice.listening && (
                        <span className="inline-flex h-2.5 items-end gap-0.5">
                          <span
                            className="w-0.5 rounded-full bg-sky-500 transition-all"
                            style={{
                              height: `${Math.max(25, Math.round(voice.audioLevel * 100))}%`
                            }}
                          />
                          <span
                            className="w-0.5 rounded-full bg-sky-600 transition-all"
                            style={{
                              height: `${Math.max(40, Math.round(voice.audioLevel * 90 + 15))}%`
                            }}
                          />
                          <span
                            className="w-0.5 rounded-full bg-sky-400 transition-all"
                            style={{
                              height: `${Math.max(25, Math.round(voice.audioLevel * 80))}%`
                            }}
                          />
                        </span>
                      )}
                      <span className="truncate">
                        {voice.error
                          ? voice.error
                          : voice.transcribing
                            ? locale === 'zh'
                              ? '转写与纠偏中...'
                              : 'Transcribing...'
                            : voice.listening
                              ? voice.interimText ||
                                (locale === 'zh' ? '正在聆听...' : 'Listening...')
                              : voiceToast}
                      </span>
                    </span>
                  )}
                  {settings.voice?.enabled !== false && (
                    <button
                      type="button"
                      disabled={voice.transcribing}
                      onClick={() => voice.toggle()}
                      title={
                        voice.listening
                          ? locale === 'zh'
                            ? '停止语音听写'
                            : 'Stop voice dictation'
                          : locale === 'zh'
                            ? `语音输入 (${settings.voice?.pushToTalkKey || 'Alt+Space'})`
                            : `Voice input (${settings.voice?.pushToTalkKey || 'Alt+Space'})`
                      }
                      className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition ${
                        voice.listening
                          ? 'bg-rose-50 text-rose-600 ring-1 ring-rose-200'
                          : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
                      }`}
                    >
                      {voice.transcribing ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-600" />
                      ) : voice.listening ? (
                        <MicOff className="h-3.5 w-3.5" />
                      ) : (
                        <Mic className="h-3.5 w-3.5" />
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={sending || Boolean(activeRun)}
                    onClick={() =>
                      void runSlashCommandInput(
                        task.activeAgentId === 'gemini' ? '/compress' : '/compact'
                      )
                    }
                    title={
                      locale === 'zh'
                        ? `点击压缩上下文 (${task.activeAgentId === 'gemini' ? '/compress' : '/compact'})`
                        : `Click to compact context (${task.activeAgentId === 'gemini' ? '/compress' : '/compact'})`
                    }
                    className="rounded-full transition hover:brightness-95 disabled:cursor-default"
                  >
                    <ContextUsageRing usage={contextUsage} variant="composer" />
                  </button>
                  <div className="min-w-0 sm:relative">
                    <button
                      type="button"
                      onClick={() => setOpenMenu((m) => (m === 'model' ? null : 'model'))}
                      className="inline-flex max-w-full items-center gap-1.5 overflow-hidden whitespace-nowrap rounded-lg px-1.5 py-1 font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-950"
                    >
                      <ModelBrandIcon
                        modelId={currentModelId ?? activeAgent?.defaultModel}
                        fallbackAgentId={task.activeAgentId}
                        size={13}
                      />
                      <span className="max-w-[110px] truncate sm:max-w-[115px] @[760px]:max-w-[145px]">
                        {currentModelLabel}
                      </span>
                      <ChevronDown className="h-3 w-3 shrink-0 text-slate-400" />
                    </button>
                    {renderModelMenu()}
                  </div>

                  {supportedEfforts.length > 0 && (
                    <div className="shrink-0 sm:relative">
                      <button
                        type="button"
                        title={t.composer.effortTip}
                        onClick={() => setOpenMenu((m) => (m === 'effort' ? null : 'effort'))}
                        className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg px-1.5 py-1 text-[11px] font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
                      >
                        <Brain className="h-3 w-3 shrink-0 text-slate-400" />
                        <span className="@[560px]:hidden">
                          {t.composer.shortEfforts[currentEffort]}
                        </span>
                        <span className="hidden @[560px]:inline">
                          {t.composer.efforts[currentEffort]}
                        </span>
                      </button>
                      {renderEffortMenu()}
                    </div>
                  )}
                </div>

                {activeRun ? (
                  <div className="ml-0.5 flex shrink-0 items-center gap-1">
                    {(prompt.trim() || pickedElements.length > 0) && (
                      <>
                        <button
                          type="button"
                          disabled={sending}
                          onClick={() => void handleSend(undefined, 'queue')}
                          className="inline-flex h-8 shrink-0 items-center whitespace-nowrap rounded-full border border-slate-200 bg-slate-50 px-2.5 text-[11px] font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 sm:h-7"
                        >
                          {t.chat.queueBtn}
                        </button>
                        <button
                          type="button"
                          disabled={sending}
                          onClick={() => void handleSend(undefined, 'steer')}
                          className="inline-flex h-8 shrink-0 items-center whitespace-nowrap rounded-full bg-[var(--control-primary)] px-2.5 text-[11px] font-semibold text-[var(--control-primary-fg)] shadow-2xs transition hover:opacity-92 disabled:opacity-50 sm:h-7"
                        >
                          {t.chat.steerBtn}
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => void stopRun(activeRun.id, task.id)}
                      className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-rose-200/90 bg-rose-50 px-2.5 text-[11px] font-semibold text-rose-700 transition hover:bg-rose-100 sm:h-7"
                    >
                      <Square className="h-2.5 w-2.5" />
                      <span>{t.chat.stopBtn}</span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="submit"
                    disabled={
                      sending ||
                      (!prompt.trim() && attachments.length === 0 && pickedElements.length === 0)
                    }
                    title={t.chat.runBtn}
                    className="ml-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--control-primary)] text-[var(--control-primary-fg)] shadow-2xs transition hover:opacity-92 active:scale-[0.96] disabled:bg-[var(--surface-subtle)] disabled:text-slate-300 disabled:shadow-none sm:h-7 sm:w-7"
                  >
                    {sending ? (
                      <Bot className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CornerDownLeft className="h-3.5 w-3.5" />
                    )}
                  </button>
                )}
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
