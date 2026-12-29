import type {
  BotGroup,
  BotGroupTurnPolicy,
  BotMessage,
  BotProfile,
  BotWorkspaceFile,
  GroupReplyQuote
} from '@phasor/protocol';
import {
  AlertCircle,
  ArrowUp,
  Bell,
  Brain,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Eye,
  FileText,
  FolderGit2,
  FolderOpen,
  GitBranch,
  Home,
  ListPlus,
  Loader2,
  MessageCircle,
  PanelRightClose,
  PanelRightOpen,
  Plug,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Settings2,
  Shield,
  Sparkles,
  Square,
  Trash2,
  Users,
  Wand2,
  X
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { useI18n } from '../i18n';
import { applePanelSpring } from '../lib/motion';
import { usePhasorStore } from '../store';
import { AgentSelectDropdown } from './AgentSelectDropdown';
import {
  AttachmentStrip,
  formatAttachmentsForPrompt,
  type UploadedAttachment,
  uploadFilesToDaemon
} from './AttachmentStrip';
import { BotAvatarBadge, type BotAvatarMood, BotGroupAvatar } from './BotAvatarBadge';
import { BotGroupInspectorPanel } from './BotGroupInspectorPanel';
import { BotHomePanel } from './BotHomePanel';
import { BotMessageItem, formatMessageTimestamp } from './BotMessageItem';
import { BotConnectorGalleryModal } from './BotModals';
import { BotModelDropdown } from './BotModelDropdown';
import { BotSkillsModal } from './BotSkillsModal';
import { ConnectorBrandIcon } from './ConnectorBrandIcon';
import { GroupWorktreeSpawnModal } from './GroupWorktreeSpawnModal';

type RightTab = 'home' | 'connectors' | 'files';

interface SlashCommandItem {
  cmd: string;
  labelZh: string;
  labelEn: string;
  insertText: string;
}

const BOT_SLASH_COMMANDS: SlashCommandItem[] = [
  {
    cmd: '/brief',
    labelZh: '生成当前工作区进度简报',
    labelEn: 'Generate workspace briefing',
    insertText: '/brief'
  },
  {
    cmd: '/patrol',
    labelZh: '立即执行异常与审批巡检',
    labelEn: 'Run patrol scan now',
    insertText: '/patrol'
  },
  {
    cmd: '/remember',
    labelZh: '写入长期偏好记忆 (MEMORY.md)',
    labelEn: 'Save preference to MEMORY.md',
    insertText: '/remember '
  },
  {
    cmd: '/remember-group',
    labelZh: '写入本群共享记忆与置顶共识 (GROUP_MEMORY.md)',
    labelEn: 'Save consensus to GROUP_MEMORY.md',
    insertText: '/remember-group '
  },
  {
    cmd: '/reset',
    labelZh: '重置当前 CLI 上下文',
    labelEn: 'Reset active CLI session context',
    insertText: '/reset'
  },
  {
    cmd: '/approve',
    labelZh: '放行队首待审批请求',
    labelEn: 'Approve next pending request',
    insertText: '/approve'
  },
  {
    cmd: '/reject',
    labelZh: '拒绝队首待审批请求',
    labelEn: 'Reject next pending request',
    insertText: '/reject'
  }
];

function repoBaseName(repoPath: string | null | undefined): string {
  if (!repoPath) return '';
  return (
    repoPath
      .replace(/[\\/]+$/, '')
      .split(/[\\/]/)
      .pop() || repoPath
  );
}

export function BotFleetWorkspace() {
  const {
    botState,
    activeBotTarget,
    showBotInspector,
    setShowBotInspector,
    agents,
    settings,
    selectedTaskId,
    tasks,
    selectTask,
    setSidebarTab,
    setViewMode,
    openSettings,
    sendBotChannelMessage,
    cancelBotChat,
    retryBotMessage,
    clearBotMessages,
    executeBotAction,
    updateBotProfile,
    deleteBotProfile,
    retryBotBootstrap,
    runBotAutomation,
    retryBotJob,
    cancelBotJob,
    resolveBotInboxItem,
    dismissBotInboxItem,
    updateBotGroup,
    deleteBotGroup,
    continueBotGroupDiscussion,
    removeQueuedBotGroupMessage,
    pinBotGroupDecision,
    unpinBotGroupDecision,
    spawnBotGroupWorktree,
    toggleBotMessageReaction,
    generateBotBriefing
  } = usePhasorStore();
  const { t, locale } = useI18n();
  const isZh = locale === 'zh';

  const [rightTab, setRightTab] = useState<RightTab>('home');
  const [homeSubView, setHomeSubView] = useState<'overview' | 'settings'>('overview');
  const [showConnectorModal, setShowConnectorModal] = useState(false);
  const [showSkillsModal, setShowSkillsModal] = useState(false);
  const [botSkillsCount, setBotSkillsCount] = useState(0);
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<UploadedAttachment[]>([]);
  const [uploadingAtt, setUploadingAtt] = useState(false);
  const [sending, setSending] = useState(false);
  const [showMentionMenu, setShowMentionMenu] = useState(false);
  const [showSlashMenu, setShowSlashMenu] = useState(false);
  const [showAutonomyMenu, setShowAutonomyMenu] = useState(false);
  const [showProjectMenu, setShowProjectMenu] = useState(false);
  const [showPolicyMenu, setShowPolicyMenu] = useState(false);
  const [files, setFiles] = useState<BotWorkspaceFile[]>([]);
  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null);
  const [fileContent, setFileContent] = useState('');
  const [savingFile, setSavingFile] = useState(false);
  const [fileSavedTick, setFileSavedTick] = useState(false);
  const [runningAutoId, setRunningAutoId] = useState<string | null>(null);
  const [pendingQuote, setPendingQuote] = useState<GroupReplyQuote | null>(null);
  const [continuingGroup, setContinuingGroup] = useState(false);
  const [worktreeSpawnDraft, setWorktreeSpawnDraft] = useState<{
    botId: string;
    title: string;
    prompt: string;
    sourceMessageId?: string | null;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const activeBot: BotProfile | null = useMemo(() => {
    if (activeBotTarget.kind !== 'bot') return null;
    return (
      botState.profiles.find((p) => p.id === activeBotTarget.id) ?? botState.profiles[0] ?? null
    );
  }, [activeBotTarget, botState.profiles]);

  const activeGroup: BotGroup | null = useMemo(() => {
    if (activeBotTarget.kind !== 'group') return null;
    return botState.groups.find((g) => g.id === activeBotTarget.id) ?? null;
  }, [activeBotTarget, botState.groups]);

  const groupMembers: BotProfile[] = useMemo(() => {
    if (!activeGroup) return [];
    return activeGroup.memberBotIds
      .map((id) => botState.profiles.find((p) => p.id === id))
      .filter((p): p is BotProfile => Boolean(p));
  }, [activeGroup, botState.profiles]);

  const channelKind: 'direct' | 'group' = activeGroup ? 'group' : 'direct';
  const channelId = activeGroup ? activeGroup.id : (activeBot?.id ?? 'default-bot');

  const channelMessages = useMemo(() => {
    return botState.messages.filter(
      (m) => m.channelKind === channelKind && m.channelId === channelId
    );
  }, [botState.messages, channelKind, channelId]);

  const scopedWorkItems = useMemo(() => {
    const scopeKind = activeGroup ? 'group' : 'bot';
    return botState.workItems.filter((w) => w.scopeKind === scopeKind && w.scopeId === channelId);
  }, [botState.workItems, activeGroup, channelId]);

  const busyBotIds = useMemo(
    () => new Set(botState.status.busyBotIds ?? []),
    [botState.status.busyBotIds]
  );

  const activeWorkingCount = activeGroup
    ? groupMembers.filter((m) => busyBotIds.has(m.id)).length
    : activeBot && busyBotIds.has(activeBot.id)
      ? 1
      : 0;

  const groupPresence = activeGroup ? botState.groupPresences?.[activeGroup.id] : undefined;
  const hasActiveGroupPresence = Boolean(groupPresence && groupPresence.phase !== 'idle');
  const hasStreamingMessage = channelMessages.some((m) => m.streaming || m.status === 'streaming');
  const isBusyHere =
    activeWorkingCount > 0 || hasActiveGroupPresence || hasStreamingMessage || sending;

  const pendingInboxCount = useMemo(() => {
    if (!activeBot) return 0;
    return (botState.inbox ?? []).filter(
      (item) =>
        item.status === 'pending' && (item.botId === activeBot.id || item.kind === 'approval')
    ).length;
  }, [botState.inbox, activeBot]);

  const selectedTask = tasks.find((tk) => tk.id === selectedTaskId);
  const effectiveBoundProject = activeGroup
    ? activeGroup.boundProjectPath
    : (activeBot?.boundProjectPath ?? null);
  const effectiveRepo =
    effectiveBoundProject || selectedTask?.repoPath || settings.projects[0]?.repoPath || undefined;

  const availableProjects = useMemo(() => {
    const map = new Map<string, { name: string; repoPath: string }>();
    for (const p of settings.projects) {
      if (p.repoPath) map.set(p.repoPath.toLowerCase(), { name: p.name, repoPath: p.repoPath });
    }
    for (const tk of tasks) {
      if (!tk.repoPath) continue;
      const key = tk.repoPath.toLowerCase();
      if (!map.has(key)) {
        map.set(key, { name: repoBaseName(tk.repoPath), repoPath: tk.repoPath });
      }
    }
    if (effectiveBoundProject) {
      const key = effectiveBoundProject.toLowerCase();
      if (!map.has(key)) {
        map.set(key, {
          name: repoBaseName(effectiveBoundProject),
          repoPath: effectiveBoundProject
        });
      }
    }
    return Array.from(map.values());
  }, [settings.projects, tasks, effectiveBoundProject]);

  // Auto-scroll smoothly when new messages or streaming chunks arrive
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [channelMessages.length, channelId]);

  useEffect(() => {
    setHomeSubView('overview');
    setShowMentionMenu(false);
    setShowSlashMenu(false);
    setShowAutonomyMenu(false);
    setShowProjectMenu(false);
    setShowPolicyMenu(false);
    setPendingQuote(null);
  }, [channelId]);

  useEffect(() => {
    if (!activeBot) {
      setBotSkillsCount(0);
      return;
    }
    let cancelled = false;
    void api
      .listBotSkills(activeBot.id)
      .then((list) => {
        if (!cancelled) setBotSkillsCount(list.length);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeBot?.id]);

  useEffect(() => {
    if (!activeBot || !showBotInspector || rightTab !== 'files') return;
    let cancelled = false;
    void api.listBotFiles(activeBot.id).then((list) => {
      if (cancelled) return;
      setFiles(list);
      if (
        list.length > 0 &&
        (!selectedFilePath || !list.some((f) => f.path === selectedFilePath))
      ) {
        const first = list[0].path;
        setSelectedFilePath(first);
        void api.readBotFile(activeBot.id, first).then((f) => {
          if (!cancelled) setFileContent(f.content ?? '');
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeBot?.id, rightTab, showBotInspector, selectedFilePath]);

  const openBotFileInInspector = async (relPath: string) => {
    if (!activeBot) return;
    setShowBotInspector(true);
    setRightTab('files');
    setHomeSubView('overview');
    setSelectedFilePath(relPath);
    try {
      const res = await api.readBotFile(activeBot.id, relPath);
      setFileContent(res.content ?? '');
    } catch {
      // handled when list refreshes
    }
  };

  const handleOpenFile = async (relPath: string) => {
    if (!activeBot) return;
    setSelectedFilePath(relPath);
    const res = await api.readBotFile(activeBot.id, relPath);
    setFileContent(res.content ?? '');
  };

  const handleSaveFile = async () => {
    if (!activeBot || !selectedFilePath || savingFile) return;
    setSavingFile(true);
    try {
      await api.writeBotFile(activeBot.id, selectedFilePath, fileContent);
      setFileSavedTick(true);
      window.setTimeout(() => setFileSavedTick(false), 1800);
    } finally {
      setSavingFile(false);
    }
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

  const handlePickProjectFolder = async () => {
    const res = await api.pickNativeFolder(effectiveBoundProject || undefined);
    if (!res.path) return;
    if (activeGroup) {
      await updateBotGroup(activeGroup.id, { boundProjectPath: res.path });
    } else if (activeBot) {
      await updateBotProfile(activeBot.id, { boundProjectPath: res.path });
    }
    setShowProjectMenu(false);
  };

  const handleSetBoundProject = async (repoPath: string | null) => {
    if (activeGroup) {
      await updateBotGroup(activeGroup.id, { boundProjectPath: repoPath });
    } else if (activeBot) {
      await updateBotProfile(activeBot.id, { boundProjectPath: repoPath });
    }
    setShowProjectMenu(false);
  };

  const handleSend = async (overrideText?: string, busyBehavior: 'steer' | 'queue' = 'steer') => {
    const text = (overrideText ?? input).trim();
    if ((!text && attachments.length === 0) || sending) return;
    const fullMessage = `${formatAttachmentsForPrompt(attachments)}${
      text || (isZh ? '请查看上述附件内容。' : 'Please inspect the attached files.')
    }`;
    const quoteSnapshot = pendingQuote;
    if (!overrideText) setInput('');
    setAttachments([]);
    setPendingQuote(null);
    setShowMentionMenu(false);
    setShowSlashMenu(false);
    setSending(true);
    try {
      if (activeGroup) {
        await sendBotChannelMessage({
          message: fullMessage,
          channelKind: 'group',
          groupId: activeGroup.id,
          defaultReplyBotId: activeGroup.defaultReplyBotId,
          repoPath: effectiveRepo,
          ...(quoteSnapshot
            ? { replyToMessageId: quoteSnapshot.messageId, replyQuote: quoteSnapshot }
            : {}),
          busyBehavior
        });
      } else if (activeBot) {
        await sendBotChannelMessage({
          message: fullMessage,
          channelKind: 'direct',
          botId: activeBot.id,
          repoPath: effectiveRepo
        });
      }
    } finally {
      setSending(false);
    }
  };

  const handleCancel = async () => {
    if (activeGroup) {
      await cancelBotChat(undefined, activeGroup.id);
    } else if (activeBot) {
      await cancelBotChat(activeBot.id);
    }
  };

  const insertMention = (handle: string) => {
    setInput((prev) => {
      if (/@[^\s@]*$/.test(prev)) {
        return `${prev.replace(/@[^\s@]*$/, '')}@${handle} `;
      }
      const sep = prev && !/\s$/.test(prev) ? ' ' : '';
      return `${prev}${sep}@${handle} `;
    });
    setShowMentionMenu(false);
    textareaRef.current?.focus();
  };

  const handleInputChange = (val: string) => {
    setInput(val);
    if (activeGroup) {
      setShowMentionMenu(/@[^\s@]*$/.test(val));
    } else {
      setShowMentionMenu(false);
    }
    setShowSlashMenu(/^\/[a-zA-Z]*$/.test(val));
  };

  const handleRunAutomation = async (botId: string, autoId: string) => {
    setRunningAutoId(autoId);
    try {
      await runBotAutomation(botId, autoId);
    } finally {
      setRunningAutoId(null);
    }
  };

  const activeBotMood: BotAvatarMood = useMemo(() => {
    if (!activeBot) return 'idle';
    if (!activeBot.enabled) return 'sleeping';
    const runningJobs = (botState.jobs ?? []).filter(
      (j) => j.botId === activeBot.id && j.status === 'running'
    );
    if (runningJobs.some((j) => j.policy?.workMode === 'look_around')) return 'patrol';
    if (runningJobs.some((j) => j.policy?.workMode === 'memory_upkeep')) return 'memory';
    if (runningJobs.some((j) => Boolean(j.linkedTaskId))) return 'delegating';
    if (
      runningJobs.length > 0 ||
      busyBotIds.has(activeBot.id) ||
      sending ||
      runningAutoId !== null
    ) {
      return 'working';
    }
    if (pendingInboxCount > 0) return 'needs';
    const latestJob = (botState.jobs ?? []).find((j) => j.botId === activeBot.id);
    if (latestJob?.status === 'failed' || latestJob?.status === 'recoverable_failed')
      return 'failed';
    return 'idle';
  }, [activeBot, botState.jobs, busyBotIds, pendingInboxCount, sending, runningAutoId]);

  const latestAssistantMsgId = useMemo(() => {
    for (let i = channelMessages.length - 1; i >= 0; i -= 1) {
      if (channelMessages[i].role !== 'user') return channelMessages[i].id;
    }
    return null;
  }, [channelMessages]);

  const filteredSlashCommands = useMemo(() => {
    if (!showSlashMenu) return [];
    const q = input.trim().toLowerCase();
    return BOT_SLASH_COMMANDS.filter((c) => c.cmd.startsWith(q));
  }, [showSlashMenu, input]);

  const renderToggle = (checked: boolean, onToggle: () => void) => (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onToggle}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition ${
        checked ? 'bg-slate-900' : 'bg-slate-200'
      }`}
    >
      <span
        className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition ${
          checked ? 'translate-x-4.5' : 'translate-x-1'
        }`}
      />
    </button>
  );

  const policyShortLabel = (policy: BotGroupTurnPolicy) => {
    if (policy === 'roundtable') return isZh ? '圆桌闲聊' : 'Roundtable';
    if (policy === 'coordinator') return isZh ? '智能协调' : 'Coordinator';
    if (policy === 'parallel_broadcast') return isZh ? '全员并行' : 'Parallel';
    if (policy === 'ordered_pipeline') return isZh ? '顺序接力' : 'Pipeline';
    return isZh ? '按 @ 提及' : '@Mention';
  };

  const autonomyMeta = (level: BotProfile['autonomyLevel']) => {
    if (level === 'suggest') {
      return {
        label: isZh ? '计划只读' : 'Plan (Read-only)',
        desc: isZh ? '只分析与建议，不直接改文件' : 'Analyze and propose without editing',
        color: 'text-slate-600'
      };
    }
    if (level === 'autopilot') {
      return {
        label: isZh ? '全自动执行' : 'Autopilot',
        desc: isZh ? '直接读写代码与调用工具，全自动推进' : 'Full read/write and tool execution',
        color: 'text-emerald-700'
      };
    }
    return {
      label: isZh ? '协作编辑' : 'Accept Edits',
      desc: isZh ? '允许读写工作区文件与常规工具' : 'Allow file edits and standard tools',
      color: 'text-sky-700'
    };
  };

  const renderBootstrapCard = (bot: BotProfile) => {
    const engineLabel = agents.find((a) => a.id === bot.agentId)?.label ?? bot.agentId;
    const stepCreateDone = bot.bootstrapState !== 'creating';
    const stepStartDone =
      bot.bootstrapState === 'bootstrapping' ||
      bot.bootstrapState === 'ready' ||
      bot.bootstrapState === 'failed';
    const isFailed = bot.bootstrapState === 'failed';

    return (
      <div className="mx-auto my-auto flex w-full max-w-sm flex-col items-center py-12">
        <BotAvatarBadge bot={bot} size="lg" />
        <h2 className="mt-3 text-base font-bold text-slate-900">{bot.name}</h2>
        <p className="mt-0.5 text-xs text-slate-500">
          {t.botFleet.bootstrap.subtitle} {engineLabel} {t.botFleet.bootstrap.poweredSuffix}
        </p>

        <div className="mt-5 w-full rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs">
          <div className="space-y-2.5 text-xs">
            <div className="flex items-center gap-2 text-slate-700">
              {stepCreateDone ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              ) : (
                <Loader2 className="h-4 w-4 animate-spin text-sky-500" />
              )}
              <span>{t.botFleet.bootstrap.stepCreate}</span>
            </div>
            <div className="flex items-center gap-2 text-slate-700">
              {stepStartDone ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              ) : (
                <Loader2 className="h-4 w-4 animate-spin text-sky-500" />
              )}
              <span>
                {t.botFleet.bootstrap.stepStart} ({engineLabel})
              </span>
            </div>
            <div className="flex items-start gap-2">
              {isFailed ? (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
              ) : bot.bootstrapState === 'ready' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
              ) : (
                <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-sky-500" />
              )}
              <div className="min-w-0">
                <div className={isFailed ? 'font-semibold text-rose-600' : 'text-slate-700'}>
                  {t.botFleet.bootstrap.stepFirstMsg}
                </div>
                {bot.lastError && (
                  <p className="mt-1 break-words text-[11px] leading-relaxed text-slate-500">
                    {bot.lastError}
                  </p>
                )}
              </div>
            </div>
          </div>

          {isFailed && (
            <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
              <span className="text-[11px] text-slate-400">{t.botFleet.bootstrap.settingsTip}</span>
              <button
                type="button"
                onClick={() => void retryBotBootstrap(bot.id)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className="h-3 w-3" />
                <span>{t.botFleet.bootstrap.retry}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-1 overflow-hidden bg-white">
      {/* Center Minimalist Chat Canvas */}
      <div className="flex min-w-0 flex-1 flex-col bg-white">
        {/* Clean Hairline Channel Header */}
        <div className="flex h-12 shrink-0 items-center justify-between border-b border-slate-100 px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            {activeGroup ? (
              <>
                <BotGroupAvatar members={groupMembers} size="sm" />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-[13.5px] font-semibold text-slate-900">
                      {activeGroup.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowBotInspector(true)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 transition hover:bg-slate-200/70 hover:text-slate-900"
                    >
                      <span>{policyShortLabel(activeGroup.turnPolicy)}</span>
                      <span className="text-slate-400">· {groupMembers.length}</span>
                    </button>
                    {activeGroup.turnPolicy === 'roundtable' && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            void updateBotGroup(activeGroup.id, {
                              roundMode:
                                (activeGroup.roundMode ?? 'parallel_burst') === 'parallel_burst'
                                  ? 'rolling_roundtable'
                                  : 'parallel_burst'
                            })
                          }
                          title={t.botFleet.group.roundModeLabel}
                          className="hidden shrink-0 items-center gap-1 rounded-md border border-slate-200/80 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600 transition hover:border-sky-300 hover:text-sky-700 sm:inline-flex"
                        >
                          <span>
                            {(activeGroup.roundMode ?? 'parallel_burst') === 'parallel_burst'
                              ? t.botFleet.group.roundModeParallel
                              : t.botFleet.group.roundModeRolling}
                          </span>
                        </button>
                        <select
                          value={activeGroup.banterMode ?? 'smart_pick'}
                          onChange={(e) =>
                            void updateBotGroup(activeGroup.id, {
                              banterMode: e.target.value as 'all_chime_in' | 'smart_pick' | 'off'
                            })
                          }
                          title={t.botFleet.group.banterModeLabel}
                          className="hidden rounded-md border border-slate-200/80 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600 outline-none transition hover:border-violet-300 sm:inline-block"
                        >
                          <option value="smart_pick">💬 {t.botFleet.group.banterModeSmart}</option>
                          <option value="all_chime_in">💬 {t.botFleet.group.banterModeAll}</option>
                          <option value="off">{t.botFleet.group.banterModeOff}</option>
                        </select>
                      </>
                    )}
                  </div>
                  <div className="truncate text-[11px] text-slate-400">
                    {activeGroup.description || groupMembers.map((m) => m.name).join(' · ')}
                  </div>
                </div>
              </>
            ) : activeBot ? (
              <>
                <BotAvatarBadge
                  key={`hdr-${activeBot.id}-${activeBot.avatar?.preset ?? 'default'}`}
                  bot={activeBot}
                  size="sm"
                  interactive
                  mood={activeBotMood}
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-[13.5px] font-semibold text-slate-900">
                      {activeBot.name}
                    </span>
                    <span className="text-[11px] text-slate-400">@{activeBot.handle}</span>
                  </div>
                  <div className="truncate text-[11px] text-slate-400">
                    {activeBot.roleSummary ||
                      `${activeBot.agentId}${activeBot.model ? ` · ${activeBot.model}` : ''}`}
                  </div>
                </div>
              </>
            ) : null}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {activeWorkingCount > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-medium text-sky-700">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-sky-500" />
                <span>
                  {activeWorkingCount} {t.botFleet.workingCount}
                </span>
              </span>
            )}

            {channelMessages.length > 0 && (
              <button
                type="button"
                onClick={() => void clearBotMessages(channelKind, channelId)}
                title={isZh ? '清空对话并重置上下文' : 'Clear chat & reset context'}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            )}

            {/* Right Inspector Hide / Summon Trigger */}
            <button
              type="button"
              onClick={() => setShowBotInspector(!showBotInspector)}
              title={showBotInspector ? t.botFleet.hideInspector : t.botFleet.showInspector}
              className={`inline-flex h-7 items-center gap-1.5 rounded-lg px-2 text-[11.5px] font-medium transition ${
                showBotInspector
                  ? 'bg-slate-100 text-slate-900'
                  : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              {showBotInspector ? (
                <PanelRightClose strokeWidth={1.75} className="h-4 w-4" />
              ) : (
                <>
                  <PanelRightOpen strokeWidth={1.75} className="h-4 w-4" />
                  <span>{t.botFleet.inspectorBtn}</span>
                  {pendingInboxCount > 0 && (
                    <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 font-mono text-[9.5px] font-bold text-white">
                      {pendingInboxCount}
                    </span>
                  )}
                </>
              )}
            </button>
          </div>
        </div>

        {/* Centered Calm Reading Column */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto">
          <div className="mx-auto flex min-h-full w-full max-w-[760px] flex-col gap-6 px-6 py-7">
            {!activeGroup &&
            activeBot &&
            activeBot.bootstrapState !== 'ready' &&
            channelMessages.length === 0 ? (
              renderBootstrapCard(activeBot)
            ) : channelMessages.length === 0 ? (
              <div className="mx-auto my-auto flex max-w-md flex-col items-center text-center">
                {activeGroup ? (
                  <>
                    <BotGroupAvatar members={groupMembers} size="md" />
                    <h3 className="mt-3 text-base font-semibold text-slate-900">
                      {activeGroup.name}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                      {t.botFleet.group.emptyHint}
                    </p>
                    <div className="mt-4 flex flex-wrap justify-center gap-1.5">
                      {groupMembers.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => insertMention(m.handle)}
                          className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-slate-50/70 px-2.5 py-1 text-[11px] font-medium text-slate-600 transition hover:border-slate-300 hover:bg-white hover:text-slate-900"
                        >
                          <BotAvatarBadge bot={m} size="xs" />
                          <span>@{m.name}</span>
                        </button>
                      ))}
                    </div>
                  </>
                ) : activeBot ? (
                  <>
                    <BotAvatarBadge
                      key={`empty-${activeBot.id}-${activeBot.avatar?.preset ?? 'default'}`}
                      bot={activeBot}
                      size="xl"
                      interactive
                      playBoot
                      mood={activeBotMood}
                    />
                    <h3 className="mt-3 text-base font-semibold text-slate-900">
                      {activeBot.name}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                      {activeBot.roleSummary || t.botFleet.direct.inputPlaceholder}
                    </p>
                  </>
                ) : null}
              </div>
            ) : (
              channelMessages.map((msg, idx) => {
                const prev = idx > 0 ? channelMessages[idx - 1] : null;
                const prevTs = prev ? Date.parse(prev.createdAt) : 0;
                const curTs = Date.parse(msg.createdAt);
                const showTimeDivider =
                  idx === 0 ||
                  (Number.isFinite(curTs) &&
                    Number.isFinite(prevTs) &&
                    curTs - prevTs > 5 * 60_000);
                const senderBot = msg.senderBotId
                  ? (botState.profiles.find((p) => p.id === msg.senderBotId) ?? null)
                  : activeBot;
                return (
                  <Fragment key={msg.id}>
                    {showTimeDivider && (
                      <div className="flex justify-center">
                        <span className="text-[11px] font-normal text-slate-400">
                          {formatMessageTimestamp(msg.createdAt, isZh)}
                        </span>
                      </div>
                    )}
                    <BotMessageItem
                      msg={msg}
                      senderBot={senderBot}
                      isGroup={Boolean(activeGroup)}
                      isLatestAssistant={msg.id === latestAssistantMsgId}
                      activeBotMood={activeBotMood}
                      tasks={tasks}
                      onRetry={async (id) => {
                        await retryBotMessage(id);
                      }}
                      onOpenSettings={() => openSettings('agents')}
                      onOpenTask={(taskId) => {
                        void selectTask(taskId);
                        setSidebarTab('tasks');
                        setViewMode('chat');
                      }}
                      onQuoteReply={(targetMsg, targetBot) => {
                        setPendingQuote({
                          messageId: targetMsg.id,
                          senderName: targetMsg.senderName || targetBot?.name || 'Bot',
                          senderHandle: targetBot?.handle ?? null,
                          senderId: targetMsg.senderBotId ?? null,
                          excerpt: targetMsg.content.replace(/\s+/g, ' ').slice(0, 200)
                        });
                        textareaRef.current?.focus();
                      }}
                      onPinDecision={(targetMsg, targetBot) => {
                        if (!activeGroup) return;
                        void pinBotGroupDecision(activeGroup.id, {
                          content: targetMsg.content.replace(/\s+/g, ' ').slice(0, 280),
                          sourceMessageId: targetMsg.id,
                          authorName: targetMsg.senderName || targetBot?.name || null
                        });
                      }}
                      onToggleReaction={(messageId, emoji) => {
                        void toggleBotMessageReaction(messageId, emoji);
                      }}
                      onSpawnWorktree={(targetMsg, targetBot) => {
                        const chosenBotId =
                          targetBot?.id ||
                          targetMsg.senderBotId ||
                          activeGroup?.defaultReplyBotId ||
                          groupMembers[0]?.id ||
                          '';
                        if (!chosenBotId) return;
                        const headline = targetMsg.content
                          .split('\n')[0]
                          .replace(/^[#*>\-\s]+/, '')
                          .slice(0, 48);
                        setWorktreeSpawnDraft({
                          botId: chosenBotId,
                          title: `${targetBot?.name || 'Bot'}: ${headline || (isZh ? '群聊方案实现' : 'Group task')}`,
                          prompt: isZh
                            ? `请基于群聊中讨论的以下内容，在独立 Git Worktree 中完成代码落地并验证：\n\n${targetMsg.content.slice(0, 3000)}`
                            : `Implement and verify the following group discussion item in this isolated Git Worktree:\n\n${targetMsg.content.slice(0, 3000)}`,
                          sourceMessageId: targetMsg.id
                        });
                      }}
                      onMergeWorktreeTask={async (taskId) => {
                        await api.mergeWorktreeToTarget(taskId, { autoCommitDirty: true });
                      }}
                      onExecuteAction={async (payload) => {
                        await executeBotAction(payload);
                      }}
                    />
                  </Fragment>
                );
              })
            )}
          </div>
        </div>

        {/* Bottom Floating Minimalist Composer */}
        <div className="shrink-0 bg-white px-6 pt-2 pb-3.5">
          <div className="relative mx-auto w-full max-w-[760px]">
            {/* Live Group Presence / Queued Messages / +1 Continue Round Strip */}
            {activeGroup && (
              <div className="mb-2 space-y-1.5">
                {groupPresence && groupPresence.queuedMessages.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3 py-1.5 text-[11px] text-amber-900">
                    <span className="font-semibold">
                      {t.botFleet.group.queuedLabel} ({groupPresence.queuedMessages.length}):
                    </span>
                    {groupPresence.queuedMessages.map((q) => (
                      <span
                        key={q.id}
                        className="inline-flex max-w-[220px] items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[10.5px] text-slate-700 ring-1 ring-amber-200"
                      >
                        <span className="truncate">{q.content}</span>
                        <button
                          type="button"
                          onClick={() => void removeQueuedBotGroupMessage(activeGroup.id, q.id)}
                          className="rounded-full p-0.5 text-slate-400 hover:text-rose-600"
                        >
                          <X className="h-2.5 w-2.5" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                {isBusyHere ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-full border border-sky-200/80 bg-sky-50/75 px-3 py-1 text-[11px] text-sky-900">
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                      <Loader2 className="h-3 w-3 shrink-0 animate-spin text-sky-600" />
                      {groupPresence && groupPresence.speakingBots.length > 0 ? (
                        <span className="truncate font-medium">
                          {groupPresence.speakingBots
                            .map(
                              (s) =>
                                `${s.name} ${
                                  s.turnRole === 'banter'
                                    ? t.botFleet.group.speakingBanter
                                    : s.turnRole === 'roundtable'
                                      ? t.botFleet.group.speakingRoundtable
                                      : t.botFleet.group.speakingPrimary
                                }${s.activity ? ` (${s.activity})` : ''}`
                            )
                            .join(' · ')}
                        </span>
                      ) : (
                        <span className="font-medium">{t.botFleet.replying}</span>
                      )}
                      {groupPresence && groupPresence.listeningBots.length > 0 && (
                        <span className="truncate text-[10.5px] text-slate-500">
                          · {groupPresence.listeningBots.map((l) => l.name).join('、')}{' '}
                          {t.botFleet.group.listeningSuffix}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCancel()}
                      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-rose-600 ring-1 ring-rose-200 hover:bg-rose-50"
                    >
                      <Square className="h-2.5 w-2.5 fill-current" />
                      <span>{t.botFleet.group.stopAll}</span>
                    </button>
                  </div>
                ) : channelMessages.length > 0 ? (
                  <div className="flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const chosenBot =
                          groupMembers.find((m) => m.id === activeGroup.defaultReplyBotId) ??
                          groupMembers[0];
                        if (!chosenBot) return;
                        setWorktreeSpawnDraft({
                          botId: chosenBot.id,
                          title: `${activeGroup.name}: ${isZh ? '独立分支任务' : 'Isolated Worktree Task'}`,
                          prompt: ''
                        });
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-slate-200/90 bg-white px-2.5 py-1 text-[10.5px] font-medium text-slate-600 shadow-2xs transition hover:border-emerald-300 hover:text-emerald-700"
                    >
                      <GitBranch className="h-3 w-3 text-emerald-600" />
                      <span>{t.botFleet.group.spawnWorktreeBtn}</span>
                    </button>
                    <button
                      type="button"
                      disabled={continuingGroup}
                      onClick={async () => {
                        setContinuingGroup(true);
                        try {
                          await continueBotGroupDiscussion(activeGroup.id);
                        } finally {
                          setContinuingGroup(false);
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-slate-200/90 bg-white px-3 py-1 text-[10.5px] font-semibold text-slate-700 shadow-2xs transition hover:border-sky-300 hover:bg-sky-50/50 hover:text-sky-700 disabled:opacity-50"
                    >
                      <MessageCircle className="h-3 w-3 text-sky-500" />
                      <span>{t.botFleet.group.continueRound}</span>
                    </button>
                  </div>
                ) : null}
              </div>
            )}

            {/* @ Mention Popover (Group) */}
            {activeGroup && showMentionMenu && (
              <div className="absolute bottom-full left-0 z-30 mb-2 w-64 overflow-hidden rounded-xl border border-slate-200/90 bg-white py-1 shadow-xl">
                <button
                  type="button"
                  onClick={() => insertMention('everyone')}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs font-semibold text-sky-700 hover:bg-sky-50"
                >
                  <Users className="h-3.5 w-3.5" />
                  <span>@everyone</span>
                  <span className="ml-auto text-[10px] font-normal text-slate-400">
                    {isZh ? '所有成员' : 'All members'}
                  </span>
                </button>
                {groupMembers.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => insertMention(m.handle)}
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-50"
                  >
                    <BotAvatarBadge bot={m} size="xs" />
                    <span className="truncate font-semibold">{m.name}</span>
                    <span className="ml-auto text-[10px] text-slate-400">@{m.handle}</span>
                  </button>
                ))}
              </div>
            )}

            {/* / Slash Command Popover */}
            {showSlashMenu && filteredSlashCommands.length > 0 && (
              <div className="absolute bottom-full left-0 z-30 mb-2 w-72 overflow-hidden rounded-xl border border-slate-200/90 bg-white py-1 shadow-xl">
                {filteredSlashCommands.map((item) => (
                  <button
                    key={item.cmd}
                    type="button"
                    onClick={() => {
                      setInput(item.insertText);
                      setShowSlashMenu(false);
                      textareaRef.current?.focus();
                    }}
                    className="flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left text-xs transition hover:bg-slate-50"
                  >
                    <span className="font-mono font-semibold text-slate-900">{item.cmd}</span>
                    <span className="truncate text-[11px] text-slate-400">
                      {isZh ? item.labelZh : item.labelEn}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {/* Main Floating Composer Card */}
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (e.dataTransfer.files?.length) {
                  void handleAttachFiles(e.dataTransfer.files);
                }
              }}
              className="rounded-2xl border border-slate-200/90 bg-white px-3.5 pt-3 pb-2.5 shadow-[0_2px_14px_-6px_rgba(15,23,42,0.08)] transition focus-within:border-slate-300 focus-within:shadow-[0_4px_20px_-6px_rgba(15,23,42,0.12)]"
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
              {pendingQuote && (
                <div className="mb-2 flex items-start justify-between gap-2 rounded-xl border border-sky-200/80 bg-sky-50/60 px-3 py-1.5 text-[11.5px] text-slate-700">
                  <div className="min-w-0 flex-1 border-l-2 border-sky-500 pl-2">
                    <div className="font-semibold text-sky-800">
                      {t.botFleet.agentGroup.replyingTo} {pendingQuote.senderName}
                      {pendingQuote.senderHandle ? ` (@${pendingQuote.senderHandle})` : ''}
                    </div>
                    <div className="truncate text-[11px] text-slate-500">
                      {pendingQuote.excerpt}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPendingQuote(null)}
                    className="rounded-md p-0.5 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
              <AttachmentStrip
                attachments={attachments}
                onRemove={(id) => setAttachments((prev) => prev.filter((a) => a.id !== id))}
              />
              <textarea
                ref={textareaRef}
                rows={2}
                value={input}
                onChange={(e) => handleInputChange(e.target.value)}
                onPaste={(e) => {
                  const items = Array.from(e.clipboardData?.items ?? []);
                  const pastedFiles = items
                    .filter((it) => it.kind === 'file')
                    .map((it) => it.getAsFile())
                    .filter((f): f is File => Boolean(f));
                  if (pastedFiles.length > 0) {
                    e.preventDefault();
                    void handleAttachFiles(pastedFiles);
                  }
                }}
                onKeyDown={(e) => {
                  if (
                    e.key === 'Enter' &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing &&
                    e.keyCode !== 229
                  ) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder={
                  activeGroup
                    ? t.botFleet.group.inputPlaceholder
                    : t.botFleet.direct.inputPlaceholder
                }
                className="w-full resize-none bg-transparent text-[13px] leading-relaxed text-slate-900 outline-none placeholder:text-slate-400"
              />

              {/* Composer Controls Row */}
              <div className="mt-2 flex items-center justify-between gap-2">
                {/* Left Ghost Controls */}
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={uploadingAtt}
                    onClick={() => fileInputRef.current?.click()}
                    title={
                      isZh
                        ? '添加文件或图片（支持粘贴截图/拖拽）'
                        : 'Attach files or images (paste / drop supported)'
                    }
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50"
                  >
                    {uploadingAtt ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Plus strokeWidth={1.9} className="h-4 w-4" />
                    )}
                  </button>

                  {/* Autonomy Mode Shield Popover (Direct Bot) */}
                  {!activeGroup && activeBot && (
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setShowAutonomyMenu((v) => !v)}
                        title={autonomyMeta(activeBot.autonomyLevel).label}
                        className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11.5px] font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
                      >
                        <Shield
                          strokeWidth={1.75}
                          className={`h-3.5 w-3.5 ${autonomyMeta(activeBot.autonomyLevel).color}`}
                        />
                        <span className="hidden sm:inline">
                          {autonomyMeta(activeBot.autonomyLevel).label}
                        </span>
                      </button>

                      {showAutonomyMenu && (
                        <>
                          <button
                            type="button"
                            aria-label="Close autonomy menu"
                            onClick={() => setShowAutonomyMenu(false)}
                            className="fixed inset-0 z-20 cursor-default"
                          />
                          <div className="absolute bottom-full left-0 z-30 mb-1.5 w-60 rounded-xl border border-slate-200/90 bg-white p-1 shadow-xl">
                            {(['suggest', 'assist', 'autopilot'] as const).map((lvl) => {
                              const meta = autonomyMeta(lvl);
                              const active = activeBot.autonomyLevel === lvl;
                              return (
                                <button
                                  key={lvl}
                                  type="button"
                                  onClick={() => {
                                    void updateBotProfile(activeBot.id, { autonomyLevel: lvl });
                                    setShowAutonomyMenu(false);
                                  }}
                                  className={`flex w-full items-start justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition ${
                                    active ? 'bg-slate-100/90' : 'hover:bg-slate-50'
                                  }`}
                                >
                                  <div className="min-w-0">
                                    <div className="text-xs font-semibold text-slate-800">
                                      {meta.label}
                                    </div>
                                    <div className="text-[10.5px] text-slate-400">{meta.desc}</div>
                                  </div>
                                  {active && (
                                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-900" />
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {/* Group Collaboration Policy Quick Switcher */}
                  {activeGroup && (
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setShowPolicyMenu((v) => !v)}
                        className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11.5px] font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                      >
                        <Users strokeWidth={1.75} className="h-3.5 w-3.5 text-slate-400" />
                        <span>{policyShortLabel(activeGroup.turnPolicy)}</span>
                        <ChevronDown className="h-3 w-3 text-slate-400" />
                      </button>

                      {showPolicyMenu && (
                        <>
                          <button
                            type="button"
                            aria-label="Close policy menu"
                            onClick={() => setShowPolicyMenu(false)}
                            className="fixed inset-0 z-20 cursor-default"
                          />
                          <div className="absolute bottom-full left-0 z-30 mb-1.5 w-64 rounded-xl border border-slate-200/90 bg-white p-1 shadow-xl">
                            {(
                              [
                                [
                                  'roundtable',
                                  t.botFleet.group.policyRoundtable,
                                  t.botFleet.group.policyDescRoundtable
                                ],
                                [
                                  'coordinator',
                                  t.botFleet.group.policyCoordinator,
                                  t.botFleet.group.policyDescCoordinator
                                ],
                                [
                                  'parallel_broadcast',
                                  t.botFleet.group.policyParallel,
                                  t.botFleet.group.policyDescParallel
                                ],
                                [
                                  'ordered_pipeline',
                                  t.botFleet.group.policyPipeline,
                                  t.botFleet.group.policyDescPipeline
                                ],
                                [
                                  'mention_or_default',
                                  t.botFleet.group.policyMention,
                                  t.botFleet.group.policyDescMention
                                ]
                              ] as const
                            ).map(([id, label, desc]) => {
                              const active = activeGroup.turnPolicy === id;
                              return (
                                <button
                                  key={id}
                                  type="button"
                                  onClick={() => {
                                    void updateBotGroup(activeGroup.id, { turnPolicy: id });
                                    setShowPolicyMenu(false);
                                  }}
                                  className={`flex w-full items-start justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition ${
                                    active ? 'bg-slate-100/90' : 'hover:bg-slate-50'
                                  }`}
                                >
                                  <div className="min-w-0">
                                    <div className="text-xs font-semibold text-slate-800">
                                      {label}
                                    </div>
                                    <div className="text-[10px] leading-snug text-slate-400">
                                      {desc}
                                    </div>
                                  </div>
                                  {active && (
                                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-900" />
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>

                {/* Right Controls: Ghost Model Picker + Stop / Circular Send */}
                <div className="flex items-center gap-1.5">
                  {!activeGroup && activeBot && (
                    <BotModelDropdown
                      agentId={activeBot.agentId}
                      agent={agents.find((a) => a.id === activeBot.agentId)}
                      providers={settings.providers ?? []}
                      model={activeBot.model}
                      profileId={activeBot.profileId}
                      placement="top"
                      align="right"
                      ghost
                      showAgentBadge
                      isZh={isZh}
                      onSelect={(nextModel, nextProfileId) =>
                        void updateBotProfile(activeBot.id, {
                          model: nextModel,
                          profileId: nextProfileId
                        })
                      }
                    />
                  )}

                  {activeGroup && groupMembers.length > 0 && (
                    <label className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] text-slate-500 transition hover:bg-slate-100">
                      <span className="text-slate-400">{t.botFleet.group.replyTarget}:</span>
                      <select
                        value={activeGroup.defaultReplyBotId ?? groupMembers[0]?.id ?? ''}
                        onChange={(e) =>
                          void updateBotGroup(activeGroup.id, { defaultReplyBotId: e.target.value })
                        }
                        className="bg-transparent font-medium text-slate-700 outline-none"
                      >
                        {groupMembers.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  {isBusyHere ? (
                    <div className="flex items-center gap-1">
                      {activeGroup && (input.trim() || attachments.length > 0) && (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleSend(undefined, 'queue')}
                            title={t.botFleet.group.queueMessageBtn}
                            className="inline-flex h-8 items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100"
                          >
                            <ListPlus className="h-3.5 w-3.5 text-amber-600" />
                            <span>{t.botFleet.group.queueMessageBtn}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleSend(undefined, 'steer')}
                            title={t.botFleet.group.steerMessageBtn}
                            className="inline-flex h-8 items-center gap-1 rounded-full bg-slate-900 px-2.5 text-[11px] font-semibold text-white transition hover:bg-slate-800"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                            <span>{t.botFleet.group.steerMessageBtn}</span>
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleCancel()}
                        title={activeGroup ? t.botFleet.group.stopAll : t.botDock.stopBtn}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-rose-600 text-white shadow-xs transition hover:bg-rose-700 active:scale-95"
                      >
                        <Square className="h-3 w-3 fill-current" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={!input.trim() && attachments.length === 0}
                      onClick={() => void handleSend()}
                      title={t.botDock.sendBtn}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-slate-800 text-white transition hover:bg-slate-950 active:scale-95 disabled:bg-slate-200 disabled:text-slate-400"
                    >
                      <ArrowUp strokeWidth={2.2} className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Subtle Scope Footer Bar Below Composer (Project + Quick Chips) */}
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-slate-400">
              <div className="flex flex-wrap items-center gap-3">
                {/* Bound Project Switcher Chip */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowProjectMenu((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                  >
                    <FolderGit2 className="h-3.5 w-3.5 text-slate-400" />
                    <span className="max-w-[180px] truncate">
                      {effectiveBoundProject
                        ? repoBaseName(effectiveBoundProject)
                        : isZh
                          ? '独立工作区'
                          : 'Standalone'}
                    </span>
                  </button>

                  {showProjectMenu && (
                    <>
                      <button
                        type="button"
                        aria-label="Close project menu"
                        onClick={() => setShowProjectMenu(false)}
                        className="fixed inset-0 z-20 cursor-default"
                      />
                      <div className="absolute bottom-full left-0 z-30 mb-1.5 w-72 rounded-xl border border-slate-200/90 bg-white p-1.5 shadow-xl">
                        <div className="mb-1 flex items-center justify-between px-2 py-1 text-[10px] font-semibold text-slate-400">
                          <span>{isZh ? '绑定工作仓库' : 'Working Repository'}</span>
                          <button
                            type="button"
                            onClick={() => void handlePickProjectFolder()}
                            className="text-sky-600 hover:text-sky-700"
                          >
                            {isZh ? '浏览文件夹...' : 'Browse...'}
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleSetBoundProject(null)}
                          className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs transition ${
                            !effectiveBoundProject
                              ? 'bg-slate-100 font-semibold text-slate-900'
                              : 'text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          <span>{isZh ? '独立工作区（不绑定仓库）' : 'Standalone workspace'}</span>
                          {!effectiveBoundProject && (
                            <Check className="h-3.5 w-3.5 text-slate-900" />
                          )}
                        </button>
                        <div className="mt-1 max-h-48 space-y-0.5 overflow-y-auto">
                          {availableProjects.map((p) => {
                            const active =
                              effectiveBoundProject?.toLowerCase() === p.repoPath.toLowerCase();
                            return (
                              <button
                                key={p.repoPath}
                                type="button"
                                onClick={() => void handleSetBoundProject(p.repoPath)}
                                className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition ${
                                  active
                                    ? 'bg-slate-100 font-semibold text-slate-900'
                                    : 'text-slate-600 hover:bg-slate-50'
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="truncate">{p.name}</div>
                                  <div className="truncate font-mono text-[9.5px] text-slate-400">
                                    {p.repoPath}
                                  </div>
                                </div>
                                {active && (
                                  <Check className="h-3.5 w-3.5 shrink-0 text-slate-900" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {/* Direct Bot Quick Persona/Memory Shortcuts OR Group Quick @Mention Chips */}
                {activeGroup ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {groupMembers.map((m) => {
                      const busy = busyBotIds.has(m.id);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => insertMention(m.handle)}
                          className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              busy ? 'animate-pulse bg-sky-500' : 'bg-slate-300'
                            }`}
                          />
                          <span>@{m.name}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : activeBot ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void openBotFileInInspector('SOUL.md')}
                      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                    >
                      <Sparkles className="h-3 w-3" />
                      <span>SOUL</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void openBotFileInInspector('MEMORY.md')}
                      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                    >
                      <Brain className="h-3 w-3" />
                      <span>MEMORY</span>
                    </button>
                  </div>
                ) : null}
              </div>

              {!showBotInspector && (
                <button
                  type="button"
                  onClick={() => setShowBotInspector(true)}
                  className="text-[11px] text-slate-400 transition hover:text-slate-700"
                >
                  {activeGroup
                    ? isZh
                      ? '群组配置 ›'
                      : 'Group settings ›'
                    : isZh
                      ? 'Bot 详情与自动化 ›'
                      : 'Bot details ›'}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Collapsible Animated Right Inspector Drawer */}
      <AnimatePresence initial={false}>
        {showBotInspector && (
          <motion.aside
            key="bot-right-inspector"
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 336, opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            transition={applePanelSpring}
            className="flex shrink-0 flex-col overflow-hidden border-l border-slate-200/80 bg-[var(--surface-inspector)]"
          >
            <div className="flex h-full w-[336px] flex-col">
              {/* Drawer Header + Hide Button */}
              <div className="flex h-12 shrink-0 items-center justify-between gap-1 border-b border-slate-200/80 px-2.5">
                <div className="flex items-center gap-1">
                  {activeGroup ? (
                    <span className="inline-flex items-center gap-1.5 px-1.5 text-xs font-semibold text-slate-800">
                      <Users className="h-3.5 w-3.5 text-slate-500" />
                      <span>{isZh ? '群组协作' : 'Group'}</span>
                    </span>
                  ) : (
                    (
                      [
                        { id: 'home', icon: Home, label: t.botFleet.tabs.home },
                        { id: 'connectors', icon: Plug, label: t.botFleet.tabs.connectors },
                        { id: 'files', icon: FolderOpen, label: t.botFleet.tabs.files }
                      ] as const
                    ).map((tab) => {
                      const Icon = tab.icon;
                      const active = rightTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => {
                            setRightTab(tab.id);
                            setHomeSubView('overview');
                          }}
                          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
                            active
                              ? 'bg-white text-slate-900 shadow-2xs ring-1 ring-slate-200/80'
                              : 'text-slate-500 hover:bg-slate-200/50 hover:text-slate-800'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          <span>{tab.label}</span>
                        </button>
                      );
                    })
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setShowBotInspector(false)}
                  title={t.botFleet.hideInspector}
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-200/60 hover:text-slate-800"
                >
                  <PanelRightClose strokeWidth={1.75} className="h-4 w-4" />
                </button>
              </div>

              {/* Drawer Body */}
              <div className="flex-1 overflow-y-auto p-3.5 text-xs">
                {activeGroup ? (
                  <BotGroupInspectorPanel
                    group={activeGroup}
                    allBots={botState.profiles}
                    busyBotIds={busyBotIds}
                    workItems={scopedWorkItems}
                    availableProjects={availableProjects}
                    onUpdateGroup={async (id, patch) => {
                      await updateBotGroup(id, patch);
                    }}
                    onDeleteGroup={async (id) => {
                      await deleteBotGroup(id);
                    }}
                    onClearGroup={async () => {
                      await clearBotMessages('group', activeGroup.id);
                    }}
                    onPinDecision={async (content) => {
                      await pinBotGroupDecision(activeGroup.id, {
                        content,
                        authorName: 'You'
                      });
                    }}
                    onUnpinDecision={async (pinId) => {
                      await unpinBotGroupDecision(activeGroup.id, pinId);
                    }}
                    onQuickPrompt={(text) => {
                      setInput(text);
                      textareaRef.current?.focus();
                    }}
                  />
                ) : activeBot && rightTab === 'home' && homeSubView === 'settings' ? (
                  <div className="space-y-4">
                    <button
                      type="button"
                      onClick={() => setHomeSubView('overview')}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-900"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      <span>
                        {activeBot.name} / {isZh ? '设置' : 'Settings'}
                      </span>
                    </button>

                    <div className="flex items-center gap-2.5 rounded-xl border border-slate-200/80 bg-white p-3">
                      <BotAvatarBadge bot={activeBot} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-bold text-slate-900">{activeBot.name}</div>
                        <div className="truncate text-[10px] text-slate-400">
                          @{activeBot.handle}
                        </div>
                      </div>
                    </div>

                    {/* Agent section */}
                    <div className="space-y-1.5">
                      <div className="px-1 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                        {isZh ? '智能体' : 'Agent'}
                      </div>
                      <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 bg-white">
                        <div className="flex items-center justify-between gap-2 px-3 py-2">
                          <span className="inline-flex items-center gap-1.5 text-slate-700">
                            <Cpu className="h-3.5 w-3.5 text-slate-400" />
                            {isZh ? '引擎' : 'Engine'}
                          </span>
                          <AgentSelectDropdown
                            agents={agents}
                            value={activeBot.agentId}
                            compact
                            isZh={isZh}
                            onChange={(nextId) =>
                              void updateBotProfile(activeBot.id, {
                                agentId: nextId,
                                model: null,
                                profileId: null
                              })
                            }
                          />
                        </div>

                        <div className="flex items-center justify-between gap-2 px-3 py-2">
                          <span className="inline-flex items-center gap-1.5 text-slate-700">
                            <Sparkles className="h-3.5 w-3.5 text-slate-400" />
                            {isZh ? '模型' : 'Model'}
                          </span>
                          <BotModelDropdown
                            agentId={activeBot.agentId}
                            agent={agents.find((a) => a.id === activeBot.agentId)}
                            providers={settings.providers ?? []}
                            model={activeBot.model}
                            profileId={activeBot.profileId}
                            placement="bottom"
                            align="right"
                            showAgentBadge={false}
                            isZh={isZh}
                            onSelect={(nextModel, nextProfileId) =>
                              void updateBotProfile(activeBot.id, {
                                model: nextModel,
                                profileId: nextProfileId
                              })
                            }
                          />
                        </div>

                        <div className="flex items-center justify-between gap-2 px-3 py-2">
                          <span className="inline-flex items-center gap-1.5 text-slate-700">
                            <Shield className="h-3.5 w-3.5 text-slate-400" />
                            {isZh ? '执行权限' : 'Autonomy'}
                          </span>
                          <select
                            value={activeBot.autonomyLevel}
                            onChange={(e) =>
                              void updateBotProfile(activeBot.id, {
                                autonomyLevel: e.target.value as BotProfile['autonomyLevel']
                              })
                            }
                            className="bg-transparent text-right text-[11px] font-semibold text-slate-800 outline-none"
                          >
                            <option value="suggest">
                              {isZh ? '计划只读' : 'Plan (Read-only)'}
                            </option>
                            <option value="assist">{isZh ? '协作编辑' : 'Accept Edits'}</option>
                            <option value="autopilot">{isZh ? '全自动执行' : 'Autopilot'}</option>
                          </select>
                        </div>

                        <div className="flex items-center justify-between px-3 py-2">
                          <span className="text-slate-700">{isZh ? '已启用' : 'Enabled'}</span>
                          {renderToggle(
                            activeBot.enabled ?? true,
                            () =>
                              void updateBotProfile(activeBot.id, {
                                enabled: !(activeBot.enabled ?? true)
                              })
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Bound Project */}
                    <div className="space-y-1.5">
                      <div className="px-1 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                        {isZh ? '绑定项目' : 'Project'}
                      </div>
                      <div className="rounded-xl border border-slate-200/80 bg-white p-3">
                        <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-slate-700">
                          <span className="inline-flex items-center gap-1.5">
                            <FolderGit2 className="h-3.5 w-3.5 text-slate-400" />
                            <span>{isZh ? '关联仓库' : 'Bound project'}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => void handlePickProjectFolder()}
                            className="text-[10px] font-semibold text-sky-600 hover:text-sky-700"
                          >
                            {isZh ? '浏览文件夹...' : 'Browse...'}
                          </button>
                        </div>
                        <select
                          value={activeBot.boundProjectPath ?? ''}
                          onChange={(e) =>
                            void updateBotProfile(activeBot.id, {
                              boundProjectPath: e.target.value || null
                            })
                          }
                          className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-800 outline-none"
                        >
                          <option value="">
                            {isZh ? '无（独立文件夹 Bot）' : 'None (standalone)'}
                          </option>
                          {availableProjects.map((p) => (
                            <option key={p.repoPath} value={p.repoPath}>
                              {p.name} ({p.repoPath})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Schedules */}
                    <div className="space-y-1.5">
                      <div className="px-1 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                        {isZh ? '计划' : 'Schedules'}
                      </div>
                      <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 bg-white">
                        {activeBot.automations.map((rule) => (
                          <div
                            key={rule.id}
                            className="flex items-center justify-between gap-2 px-3 py-2"
                          >
                            <span className="inline-flex items-center gap-1.5 text-slate-700">
                              {rule.kind === 'patrol' ? (
                                <Eye className="h-3.5 w-3.5 text-sky-600" />
                              ) : (
                                <Brain className="h-3.5 w-3.5 text-violet-600" />
                              )}
                              <span>{rule.name}</span>
                            </span>
                            <div className="flex items-center gap-2">
                              {rule.kind === 'patrol' && (
                                <select
                                  value={rule.intervalSec ?? 3600}
                                  onChange={(e) => {
                                    const sec = Number(e.target.value);
                                    const next = activeBot.automations.map((a) =>
                                      a.id === rule.id ? { ...a, intervalSec: sec } : a
                                    );
                                    void updateBotProfile(activeBot.id, { automations: next });
                                  }}
                                  className="bg-transparent text-[10px] font-medium text-slate-500 outline-none"
                                >
                                  <option value={3600}>1{isZh ? '小时' : 'h'}</option>
                                  <option value={14400}>4{isZh ? '小时' : 'h'}</option>
                                  <option value={43200}>12{isZh ? '小时' : 'h'}</option>
                                </select>
                              )}
                              {renderToggle(rule.enabled, () => {
                                const next = activeBot.automations.map((a) =>
                                  a.id === rule.id ? { ...a, enabled: !a.enabled } : a
                                );
                                void updateBotProfile(activeBot.id, { automations: next });
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Soul & Memory */}
                    <div className="space-y-1.5">
                      <div className="px-1 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                        {isZh ? '灵魂与记忆' : 'Soul & Memory'}
                      </div>
                      <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 bg-white">
                        <button
                          type="button"
                          onClick={() => void openBotFileInInspector('SOUL.md')}
                          className="flex w-full items-center justify-between px-3 py-2 text-left text-slate-700 hover:bg-slate-50"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                            <span>{isZh ? '灵魂 (SOUL.md)' : 'Soul (SOUL.md)'}</span>
                          </span>
                          <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void openBotFileInInspector('MEMORY.md')}
                          className="flex w-full items-center justify-between px-3 py-2 text-left text-slate-700 hover:bg-slate-50"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <Brain className="h-3.5 w-3.5 text-violet-500" />
                            <span>{isZh ? '记忆 (MEMORY.md)' : 'Memory (MEMORY.md)'}</span>
                          </span>
                          <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                        </button>
                      </div>
                    </div>

                    {/* Access & Connectors & Exclusive Skills */}
                    <div className="space-y-1.5">
                      <div className="px-1 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                        {isZh ? '访问权限与技能' : 'Access & Skills'}
                      </div>
                      <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 bg-white">
                        <button
                          type="button"
                          onClick={() => setShowConnectorModal(true)}
                          className="flex w-full items-center justify-between px-3 py-2 text-left text-slate-700 hover:bg-slate-50"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <Plug className="h-3.5 w-3.5 text-sky-600" />
                            <span>{isZh ? '应用连接器' : 'Connectors'}</span>
                          </span>
                          <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                            <span>
                              {activeBot.connectors.length > 0
                                ? `${activeBot.connectors.length}`
                                : isZh
                                  ? '无'
                                  : 'None'}
                            </span>
                            <ChevronRight className="h-3.5 w-3.5" />
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowSkillsModal(true)}
                          className="flex w-full items-center justify-between px-3 py-2 text-left text-slate-700 hover:bg-slate-50"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <Wand2 className="h-3.5 w-3.5 text-violet-600" />
                            <span>{isZh ? '专属技能' : 'Exclusive Skills'}</span>
                          </span>
                          <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                            <span>
                              {botSkillsCount > 0 ? `${botSkillsCount}` : isZh ? '无' : 'None'}
                            </span>
                            <ChevronRight className="h-3.5 w-3.5" />
                          </span>
                        </button>
                        <div className="flex items-center justify-between gap-2 px-3 py-2">
                          <div className="min-w-0">
                            <div className="text-slate-700">
                              {isZh ? '仅使用专属技能' : 'Exclusive skills only'}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              {isZh
                                ? '屏蔽本机全局技能，不影响其他会话'
                                : 'Mute host global skills for this bot'}
                            </div>
                          </div>
                          {renderToggle(
                            activeBot.skillScope === 'exclusive',
                            () =>
                              void updateBotProfile(activeBot.id, {
                                skillScope:
                                  activeBot.skillScope === 'exclusive' ? 'inherit' : 'exclusive'
                              })
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Notifications */}
                    <div className="space-y-1.5">
                      <div className="px-1 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                        {isZh ? '通知' : 'Notifications'}
                      </div>
                      <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 bg-white">
                        {(
                          [
                            ['muted', isZh ? '静音通知' : 'Mute notifications'],
                            ['onApproval', isZh ? '需要批准' : 'Needs approval'],
                            ['onComplete', isZh ? '任务完成' : 'Task completed'],
                            ['onFailure', isZh ? '无法完成' : 'Task failed']
                          ] as const
                        ).map(([key, label]) => (
                          <div key={key} className="flex items-center justify-between px-3 py-2">
                            <span className="inline-flex items-center gap-1.5 text-slate-700">
                              <Bell className="h-3 w-3 text-slate-400" />
                              <span>{label}</span>
                            </span>
                            {renderToggle(
                              Boolean(activeBot.notifications?.[key]),
                              () =>
                                void updateBotProfile(activeBot.id, {
                                  notifications: { [key]: !activeBot.notifications?.[key] }
                                })
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    {activeBot.id !== 'default-bot' && (
                      <button
                        type="button"
                        onClick={() => void deleteBotProfile(activeBot.id)}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-200/70 bg-white px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>{isZh ? '删除 Bot' : 'Delete Bot'}</span>
                      </button>
                    )}
                  </div>
                ) : activeBot && rightTab === 'home' ? (
                  <div className="space-y-4">
                    {/* Compact Bot Profile Summary */}
                    <div className="rounded-xl border border-slate-200/80 bg-white p-3">
                      <div className="flex items-center justify-between">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <BotAvatarBadge
                            key={`home-${activeBot.id}-${activeBot.avatar?.preset ?? 'default'}`}
                            bot={activeBot}
                            size="md"
                            interactive
                            mood={activeBotMood}
                          />
                          <div className="min-w-0">
                            <div className="truncate font-bold text-slate-900">
                              {activeBot.name}
                            </div>
                            <div className="truncate text-[10.5px] text-slate-400">
                              {activeBot.bootstrapState === 'failed'
                                ? t.botFleet.failed
                                : activeWorkingCount > 0
                                  ? t.botFleet.working
                                  : t.botFleet.ready}{' '}
                              · {activeBot.agentId}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setHomeSubView('settings')}
                          title={isZh ? 'Bot 详细设置' : 'Bot Settings'}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        >
                          <Settings2 className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="mt-2.5 grid grid-cols-2 gap-1.5 border-t border-slate-100 pt-2.5">
                        <button
                          type="button"
                          onClick={() => void openBotFileInInspector('SOUL.md')}
                          className="flex items-center justify-center gap-1 rounded-lg bg-slate-50 py-1.5 text-[10.5px] font-medium text-slate-700 hover:bg-sky-50 hover:text-sky-700"
                        >
                          <Sparkles className="h-3 w-3 text-amber-500" />
                          <span>{isZh ? '灵魂' : 'Soul'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void openBotFileInInspector('MEMORY.md')}
                          className="flex items-center justify-center gap-1 rounded-lg bg-slate-50 py-1.5 text-[10.5px] font-medium text-slate-700 hover:bg-violet-50 hover:text-violet-700"
                        >
                          <Brain className="h-3 w-3 text-violet-500" />
                          <span>{isZh ? '记忆' : 'Memory'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowSkillsModal(true)}
                          className="flex items-center justify-center gap-1 rounded-lg bg-slate-50 py-1.5 text-[10.5px] font-medium text-slate-700 hover:bg-violet-50 hover:text-violet-700"
                        >
                          <Wand2 className="h-3 w-3 text-violet-600" />
                          <span>
                            {isZh ? '专属技能' : 'Skills'}
                            {botSkillsCount > 0 ? ` (${botSkillsCount})` : ''}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowConnectorModal(true)}
                          className="flex items-center justify-center gap-1 rounded-lg bg-slate-50 py-1.5 text-[10.5px] font-medium text-slate-700 hover:bg-emerald-50 hover:text-emerald-700"
                        >
                          <Plug className="h-3 w-3 text-emerald-600" />
                          <span>
                            {isZh ? '应用' : 'Apps'}
                            {activeBot.connectors.length > 0
                              ? ` (${activeBot.connectors.length})`
                              : ''}
                          </span>
                        </button>
                      </div>
                    </div>

                    <BotHomePanel
                      bot={activeBot}
                      jobs={botState.jobs ?? []}
                      runs={botState.runs ?? []}
                      inbox={botState.inbox ?? []}
                      triggers={botState.triggers ?? []}
                      runningAutoId={runningAutoId}
                      onRunAutomation={async (botId, autoId) => {
                        await handleRunAutomation(botId, autoId);
                      }}
                      onGenerateBriefing={async () => {
                        await generateBotBriefing();
                      }}
                      onResolveInbox={async (id, decision) => {
                        await resolveBotInboxItem(id, { decision });
                      }}
                      onDismissInbox={async (id) => {
                        await dismissBotInboxItem(id);
                      }}
                      onRetryJob={async (jobId) => {
                        await retryBotJob(jobId);
                      }}
                      onCancelJob={async (jobId) => {
                        await cancelBotJob(jobId);
                      }}
                      onOpenTask={(taskId) => {
                        selectTask(taskId);
                        setSidebarTab('tasks');
                        setViewMode('chat');
                      }}
                    />
                  </div>
                ) : activeBot && rightTab === 'connectors' ? (
                  <div className="space-y-3">
                    <button
                      type="button"
                      onClick={() => setShowConnectorModal(true)}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>
                        {isZh ? `向 ${activeBot.name} 添加应用` : `Add Apps to ${activeBot.name}`}
                      </span>
                    </button>

                    {activeBot.connectors.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-200 bg-white/70 px-3 py-6 text-center text-[11px] text-slate-400">
                        {isZh
                          ? '尚未添加 GitHub、Slack、Linear、Sentry 等应用连接器'
                          : 'No app connectors added yet (GitHub, Slack, Linear, Sentry...)'}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {activeBot.connectors.map((conn) => (
                          <div
                            key={conn.id}
                            className="rounded-xl border border-slate-200/80 bg-white p-2.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-2">
                                <ConnectorBrandIcon appId={conn.appId} size={26} />
                                <div className="min-w-0">
                                  <div className="truncate font-semibold text-slate-800">
                                    {conn.name}
                                  </div>
                                  {conn.endpointUrl && (
                                    <div className="truncate font-mono text-[9px] text-slate-400">
                                      {conn.endpointUrl}
                                    </div>
                                  )}
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5">
                                {renderToggle(conn.enabled, () => {
                                  const next = activeBot.connectors.map((c) =>
                                    c.id === conn.id ? { ...c, enabled: !c.enabled } : c
                                  );
                                  void updateBotProfile(activeBot.id, { connectors: next });
                                })}
                                <button
                                  type="button"
                                  onClick={() => {
                                    const next = activeBot.connectors.filter(
                                      (c) => c.id !== conn.id
                                    );
                                    void updateBotProfile(activeBot.id, { connectors: next });
                                  }}
                                  className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="border-t border-slate-200/70 pt-3">
                      <div className="mb-2 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                        {isZh ? '全局 IM 桥接' : 'Global IM Bridges'}
                      </div>
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-white px-3 py-2">
                          <span className="font-semibold text-slate-800">Telegram</span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              botState.status.telegramConnected
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {botState.status.telegramConnected
                              ? isZh
                                ? '已连接'
                                : 'Connected'
                              : isZh
                                ? '未配置'
                                : 'Off'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-white px-3 py-2">
                          <span className="font-semibold text-slate-800">
                            {isZh ? '飞书 / Lark' : 'Feishu / Lark'}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              botState.status.feishuReady
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {botState.status.feishuReady
                              ? isZh
                                ? '就绪'
                                : 'Ready'
                              : isZh
                                ? '未配置'
                                : 'Off'}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => openSettings('bot')}
                        className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Settings2 className="h-3.5 w-3.5" />
                        <span>{t.botFleet.connectors.openSettings}</span>
                      </button>
                    </div>
                  </div>
                ) : activeBot && rightTab === 'files' ? (
                  <div className="flex h-full flex-col gap-2.5">
                    {files.length === 0 ? (
                      <div className="py-8 text-center text-slate-400">
                        {t.botFleet.files.empty}
                      </div>
                    ) : (
                      <>
                        <div className="space-y-1">
                          {files.map((f) => (
                            <button
                              key={f.path}
                              type="button"
                              onClick={() => void handleOpenFile(f.path)}
                              className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11px] font-medium transition ${
                                selectedFilePath === f.path
                                  ? 'bg-sky-50 text-sky-900 ring-1 ring-sky-200'
                                  : 'bg-white text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              <FileText className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                              <span className="truncate font-mono">{f.path}</span>
                            </button>
                          ))}
                        </div>
                        {selectedFilePath && (
                          <div className="flex flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
                            <div className="flex items-center justify-between border-b border-slate-100 px-2.5 py-1.5">
                              <span className="truncate font-mono text-[10px] font-semibold text-slate-600">
                                {selectedFilePath}
                              </span>
                              <button
                                type="button"
                                disabled={savingFile}
                                onClick={() => void handleSaveFile()}
                                className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-slate-800"
                              >
                                {fileSavedTick ? (
                                  <Check className="h-3 w-3" />
                                ) : (
                                  <Save className="h-3 w-3" />
                                )}
                                <span>
                                  {fileSavedTick ? t.botFleet.files.saved : t.botFleet.files.save}
                                </span>
                              </button>
                            </div>
                            <textarea
                              value={fileContent}
                              onChange={(e) => setFileContent(e.target.value)}
                              className="min-h-[220px] flex-1 resize-none p-2.5 font-mono text-[11px] leading-relaxed text-slate-800 outline-none"
                            />
                          </div>
                        )}
                      </>
                    )}
                  </div>
                ) : null}
              </div>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {showConnectorModal && activeBot && (
        <BotConnectorGalleryModal bot={activeBot} onClose={() => setShowConnectorModal(false)} />
      )}
      {showSkillsModal && activeBot && (
        <BotSkillsModal
          bot={activeBot}
          onClose={() => setShowSkillsModal(false)}
          onOpenFile={(relPath) => void openBotFileInInspector(relPath)}
          onSkillsChanged={(count) => setBotSkillsCount(count)}
        />
      )}
      {worktreeSpawnDraft && activeGroup && (
        <GroupWorktreeSpawnModal
          assignees={groupMembers.map((m) => ({
            id: m.id,
            name: m.name,
            handle: m.handle,
            agentId: m.agentId,
            model: m.model
          }))}
          defaultAssigneeId={worktreeSpawnDraft.botId}
          initialTitle={worktreeSpawnDraft.title}
          initialPrompt={worktreeSpawnDraft.prompt}
          onClose={() => setWorktreeSpawnDraft(null)}
          onSubmit={async (payload) => {
            await spawnBotGroupWorktree(activeGroup.id, {
              botId: payload.assigneeId,
              title: payload.title,
              prompt: payload.prompt,
              sourceMessageId: worktreeSpawnDraft.sourceMessageId,
              repoPath: effectiveRepo
            });
          }}
        />
      )}
    </div>
  );
}
