import type { BotGroup, BotMessage, BotProfile, BotWorkspaceFile } from '@phasor/protocol';
import {
  AlertCircle,
  Bell,
  Brain,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cpu,
  Eye,
  FileText,
  FolderGit2,
  FolderOpen,
  Home,
  Loader2,
  MessageSquare,
  Paperclip,
  Play,
  Plug,
  Plus,
  RefreshCw,
  Save,
  Send,
  Settings2,
  Shield,
  Sparkles,
  Square,
  Trash2,
  Users,
  Wand2
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { useI18n } from '../i18n';
import { usePhasorStore } from '../store';
import { AgentBrandIcon } from './AgentBrandIcon';
import { AgentSelectDropdown } from './AgentSelectDropdown';
import {
  AttachmentStrip,
  formatAttachmentsForPrompt,
  uploadFilesToDaemon,
  UserMessageWithAttachments,
  type UploadedAttachment
} from './AttachmentStrip';
import { BotAvatarBadge, BotGroupAvatar } from './BotAvatarBadge';
import { BotConnectorGalleryModal } from './BotModals';
import { BotModelDropdown } from './BotModelDropdown';
import { BotSkillsModal } from './BotSkillsModal';
import { ConnectorBrandIcon } from './ConnectorBrandIcon';
import { MarkdownView } from './MarkdownView';

type RightTab = 'home' | 'connectors' | 'chat' | 'files';

export function BotFleetWorkspace() {
  const {
    botState,
    activeBotTarget,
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
    clearBotMessages,
    executeBotAction,
    updateBotProfile,
    deleteBotProfile,
    retryBotBootstrap,
    runBotAutomation,
    updateBotGroup,
    deleteBotGroup,
    generateBotBriefing,
    runBotPatrol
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
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showMentionMenu, setShowMentionMenu] = useState(false);
  const [files, setFiles] = useState<BotWorkspaceFile[]>([]);
  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null);
  const [fileContent, setFileContent] = useState('');
  const [savingFile, setSavingFile] = useState(false);
  const [fileSavedTick, setFileSavedTick] = useState(false);
  const [runningAutoId, setRunningAutoId] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);

  const activeBot: BotProfile | null = useMemo(() => {
    if (activeBotTarget.kind !== 'bot') return null;
    const openBotFileInInspector = async (relPath: string) => {
    if (!activeBot) return;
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

  return (
      botState.profiles.find((p) => p.id === activeBotTarget.id) ??
      botState.profiles[0] ??
      null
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
    return botState.workItems.filter(
      (w) => w.scopeKind === scopeKind && w.scopeId === channelId
    );
  }, [botState.workItems, activeGroup, channelId]);

  const busyBotIds = new Set(botState.status.busyBotIds ?? []);
  const activeWorkingCount = activeGroup
    ? groupMembers.filter((m) => busyBotIds.has(m.id)).length
    : activeBot && busyBotIds.has(activeBot.id)
      ? 1
      : 0;

  const selectedTask = tasks.find((tk) => tk.id === selectedTaskId);
  const effectiveRepo =
    activeBot?.boundProjectPath || selectedTask?.repoPath || settings.projects[0]?.repoPath || undefined;

  // Merge saved projects + all unique repoPaths from sessions & tasks
  const availableProjects = useMemo(() => {
    const map = new Map<string, { name: string; repoPath: string }>();
    for (const p of settings.projects) {
      if (p.repoPath) map.set(p.repoPath.toLowerCase(), { name: p.name, repoPath: p.repoPath });
    }
    for (const tk of tasks) {
      if (!tk.repoPath) continue;
      const key = tk.repoPath.toLowerCase();
      if (!map.has(key)) {
        const base = tk.repoPath.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || tk.repoPath;
        map.set(key, { name: base, repoPath: tk.repoPath });
      }
    }
    if (activeBot?.boundProjectPath) {
      const key = activeBot.boundProjectPath.toLowerCase();
      if (!map.has(key)) {
        const base =
          activeBot.boundProjectPath.replace(/[\\/]+$/, '').split(/[\\/]/).pop() ||
          activeBot.boundProjectPath;
        map.set(key, { name: base, repoPath: activeBot.boundProjectPath });
      }
    }
    return Array.from(map.values());
  }, [settings.projects, tasks, activeBot?.boundProjectPath]);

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
    if (!activeBot) return;
    const res = await api.pickNativeFolder(activeBot.boundProjectPath || undefined);
    if (res.path) {
      await updateBotProfile(activeBot.id, { boundProjectPath: res.path });
    }
  };

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [channelMessages.length, channelId]);

  useEffect(() => {
    setHomeSubView('overview');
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
    if (!activeBot || rightTab !== 'files') return;
    let cancelled = false;
    void api.listBotFiles(activeBot.id).then((list) => {
      if (cancelled) return;
      setFiles(list);
      if (list.length > 0 && (!selectedFilePath || !list.some((f) => f.path === selectedFilePath))) {
        const first = list[0].path;
        setSelectedFilePath(first);
        void api.readBotFile(activeBot.id, first).then((f) => {
          if (!cancelled) setFileContent(f.content ?? '');
        });
      }
    });
    const openBotFileInInspector = async (relPath: string) => {
    if (!activeBot) return;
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

  return () => {
      cancelled = true;
    };
  }, [activeBot?.id, rightTab]);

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
      setTimeout(() => setFileSavedTick(false), 1800);
    } finally {
      setSavingFile(false);
    }
  };

  const handleSend = async () => {
    const text = input.trim();
    if ((!text && attachments.length === 0) || sending) return;
    const fullMessage = `${formatAttachmentsForPrompt(attachments)}${text || (isZh ? '请查看上述附件内容。' : 'Please inspect the attached files.')}`;
    setInput('');
    setAttachments([]);
    setShowMentionMenu(false);
    setSending(true);
    try {
      if (activeGroup) {
        await sendBotChannelMessage({
          message: fullMessage,
          channelKind: 'group',
          groupId: activeGroup.id,
          defaultReplyBotId: activeGroup.defaultReplyBotId,
          repoPath: effectiveRepo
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

  const insertMention = (handle: string) => {
    setInput((prev) => {
      const cleaned = prev.replace(/@[^\s@]*$/, '');
      return `${cleaned}@${handle} `;
    });
    setShowMentionMenu(false);
  };

  const handleInputChange = (val: string) => {
    setInput(val);
    if (activeGroup) {
      setShowMentionMenu(/(?:^|\s)@[^\s@]*$/.test(val));
    } else {
      setShowMentionMenu(false);
    }
  };

  const handleRunAutomation = async (botId: string, autoId: string) => {
    setRunningAutoId(autoId);
    try {
      await runBotAutomation(botId, autoId);
    } finally {
      setRunningAutoId(null);
    }
  };

  const renderMessage = (msg: BotMessage) => {
    const isUser = msg.role === 'user';
    const senderBot = msg.senderBotId
      ? botState.profiles.find((p) => p.id === msg.senderBotId)
      : activeBot;

    const openBotFileInInspector = async (relPath: string) => {
    if (!activeBot) return;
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

  return (
      <div key={msg.id} className={`flex gap-2.5 ${isUser ? 'justify-end' : 'justify-start'}`}>
        {!isUser && <BotAvatarBadge bot={senderBot} size="sm" />}
        <div className={`flex max-w-[78%] flex-col ${isUser ? 'items-end' : 'items-start'}`}>
          {!isUser && (
            <div className="mb-1 flex items-center gap-1.5 px-0.5 text-[11px] font-semibold text-slate-600">
              <span>{msg.senderName || senderBot?.name || 'Bot'}</span>
              {senderBot && (
                <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0 text-[9px] font-medium text-slate-500">
                  <AgentBrandIcon agentId={senderBot.agentId} size={11} />
                  <span>{senderBot.agentId}</span>
                </span>
              )}
              {msg.hopDepth > 0 && (
                <span className="rounded bg-sky-50 px-1.5 py-0 text-[9px] font-medium text-sky-600">
                  hop {msg.hopDepth}
                </span>
              )}
            </div>
          )}

          <div
            className={`rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-xs ${
              isUser
                ? 'bg-slate-900 text-white'
                : msg.role === 'alert'
                  ? 'border border-amber-200 bg-amber-50/90 text-slate-800'
                  : 'border border-slate-200/80 bg-white text-slate-800'
            }`}
          >
            {isUser ? (
              <UserMessageWithAttachments content={msg.content} />
            ) : (
              <MarkdownView content={msg.content || (msg.streaming ? '...' : '')} />
            )}

            {msg.streaming && (
              <span className="mt-1 inline-flex items-center gap-1 text-[10px] text-sky-600">
                <Loader2 className="h-3 w-3 animate-spin" />
                <span>{t.botFleet.replying}</span>
              </span>
            )}

            {msg.actions.length > 0 && (
              <div className="mt-2.5 space-y-1.5 border-t border-slate-200/70 pt-2">
                {msg.actions.map((act) => (
                  <div
                    key={act.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/80 px-2.5 py-1.5"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-[11px] font-semibold text-slate-800">{act.label}</div>
                      {act.resultText && (
                        <div className="truncate text-[10px] text-emerald-700">{act.resultText}</div>
                      )}
                    </div>
                    {act.status === 'executed' ? (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                        <CheckCircle2 className="h-3 w-3" />
                        {t.botDock.executedBadge}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={async () => {
                          if (act.kind === 'open_task' && typeof act.payload.taskId === 'string') {
                            selectTask(act.payload.taskId);
                            setSidebarTab('tasks');
                            setViewMode('chat');
                            return;
                          }
                          await executeBotAction({
                            messageId: msg.id,
                            actionId: act.id,
                            kind: act.kind,
                            payload: act.payload
                          });
                        }}
                        className="shrink-0 rounded-lg bg-slate-900 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-slate-800"
                      >
                        {isZh ? '执行' : 'Run'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderBootstrapCard = (bot: BotProfile) => {
    const engineLabel = agents.find((a) => a.id === bot.agentId)?.label ?? bot.agentId;
    const stepCreateDone = bot.bootstrapState !== 'creating';
    const stepStartDone =
      bot.bootstrapState === 'bootstrapping' ||
      bot.bootstrapState === 'ready' ||
      bot.bootstrapState === 'failed';
    const isFailed = bot.bootstrapState === 'failed';

    const openBotFileInInspector = async (relPath: string) => {
    if (!activeBot) return;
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

  return (
      <div className="mx-auto my-auto flex w-full max-w-sm flex-col items-center py-10">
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

  const openBotFileInInspector = async (relPath: string) => {
    if (!activeBot) return;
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

  return (
    <div className="flex h-full min-h-0 flex-1 bg-[#F5F6F8]">
      {/* Center Chat Area */}
      <div className="flex min-w-0 flex-1 flex-col bg-white">
        {/* Channel Header */}
        <div className="flex h-12 shrink-0 items-center justify-between border-b border-slate-200/80 px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            {activeGroup ? (
              <>
                <BotGroupAvatar members={groupMembers} size="sm" />
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold text-slate-900">{activeGroup.name}</div>
                  <div className="truncate text-[11px] text-slate-400">
                    {groupMembers.map((m) => m.name).join(', ')}
                  </div>
                </div>
              </>
            ) : activeBot ? (
              <>
                <BotAvatarBadge bot={activeBot} size="sm" />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-bold text-slate-900">{activeBot.name}</span>
                    <span className="rounded bg-slate-100 px-1.5 py-0 text-[10px] font-medium text-slate-500">
                      @{activeBot.handle}
                    </span>
                  </div>
                  <div className="truncate text-[11px] text-slate-400">
                    {activeBot.roleSummary || `${activeBot.agentId}${activeBot.model ? ` · ${activeBot.model}` : ''}`}
                  </div>
                </div>
              </>
            ) : null}
          </div>

          <div className="flex items-center gap-1.5">
            {activeWorkingCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold text-sky-700 ring-1 ring-sky-200/80">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-sky-500" />
                {activeWorkingCount} {t.botFleet.workingCount}
              </span>
            )}
            <button
              type="button"
              onClick={() => void clearBotMessages(channelKind, channelId)}
              title={isZh ? '清空当前对话' : 'Clear chat'}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Messages / Empty / Bootstrap */}
        <div ref={scrollRef} className="flex flex-1 flex-col gap-3 overflow-y-auto px-6 py-5">
          {!activeGroup && activeBot && activeBot.bootstrapState !== 'ready' && channelMessages.length === 0 ? (
            renderBootstrapCard(activeBot)
          ) : channelMessages.length === 0 ? (
            <div className="mx-auto my-auto max-w-md text-center">
              {activeGroup ? (
                <>
                  <div className="mx-auto mb-3 flex justify-center">
                    <BotGroupAvatar members={groupMembers} size="md" />
                  </div>
                  <div className="text-sm font-bold text-slate-900">{activeGroup.name}</div>
                  <p className="mt-1 text-xs text-slate-400">{t.botFleet.group.emptyHint}</p>
                </>
              ) : activeBot ? (
                <>
                  <div className="mx-auto mb-3 flex justify-center">
                    <BotAvatarBadge bot={activeBot} size="lg" />
                  </div>
                  <div className="text-sm font-bold text-slate-900">{activeBot.name}</div>
                  <p className="mt-1 text-xs text-slate-400">{activeBot.roleSummary || t.botFleet.direct.inputPlaceholder}</p>
                </>
              ) : null}
            </div>
          ) : (
            channelMessages.map(renderMessage)
          )}
        </div>

        {/* Bottom Composer */}
        <div className="relative shrink-0 border-t border-slate-200/80 bg-white px-6 py-3">
          {activeGroup && showMentionMenu && (
            <div className="absolute bottom-full left-6 mb-2 w-60 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-xl">
              <button
                type="button"
                onClick={() => insertMention('everyone')}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs font-semibold text-sky-700 hover:bg-sky-50"
              >
                <Users className="h-3.5 w-3.5" />
                <span>@everyone</span>
                <span className="ml-auto text-[10px] text-slate-400">{isZh ? '所有成员' : 'All'}</span>
              </button>
              {groupMembers.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => insertMention(m.handle)}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-50"
                >
                  <BotAvatarBadge bot={m} size="xs" />
                  <span className="font-semibold">{m.name}</span>
                  <span className="text-[10px] text-slate-400">@{m.handle}</span>
                </button>
              ))}
            </div>
          )}

          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (e.dataTransfer.files?.length) {
                void handleAttachFiles(e.dataTransfer.files);
              }
            }}
            className="mx-auto max-w-3xl rounded-2xl border border-slate-200/90 bg-slate-50/60 p-2.5 focus-within:border-sky-400 focus-within:bg-white focus-within:ring-2 focus-within:ring-sky-100"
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
            <textarea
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
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              placeholder={
                activeGroup
                  ? t.botFleet.group.inputPlaceholder
                  : t.botFleet.direct.inputPlaceholder
              }
              className="w-full resize-none bg-transparent px-1 text-xs text-slate-900 outline-none placeholder:text-slate-400"
            />

            <div className="mt-1.5 flex items-center justify-between gap-2">
              {/* Left: Attach File/Image + Permission + (Group Default Replier) */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={uploadingAtt}
                  onClick={() => fileInputRef.current?.click()}
                  title={isZh ? '添加文件或图片（支持粘贴截图/拖拽）' : 'Attach files or images (paste / drop supported)'}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200/80 bg-white text-slate-500 transition hover:border-sky-300 hover:text-sky-700 disabled:opacity-50"
                >
                  {uploadingAtt ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Paperclip className="h-3.5 w-3.5" />
                  )}
                </button>

                {!activeGroup && activeBot && (
                  <label className="inline-flex items-center gap-1 rounded-lg border border-slate-200/80 bg-white px-2 py-1 text-[11px] text-slate-600">
                    <Shield className="h-3 w-3 shrink-0 text-slate-400" />
                    <select
                      value={activeBot.autonomyLevel}
                      onChange={(e) =>
                        void updateBotProfile(activeBot.id, {
                          autonomyLevel: e.target.value as BotProfile['autonomyLevel']
                        })
                      }
                      className="bg-transparent font-medium text-slate-700 outline-none"
                    >
                      <option value="suggest">{isZh ? '仅建议' : 'Suggest'}</option>
                      <option value="assist">{isZh ? '与聊天相同' : 'Assist'}</option>
                      <option value="autopilot">{isZh ? '全自动' : 'Autopilot'}</option>
                    </select>
                  </label>
                )}

                {activeGroup && groupMembers.length > 0 && (
                  <label className="inline-flex items-center gap-1 rounded-lg border border-slate-200/80 bg-white px-2 py-1 text-[11px] text-slate-600">
                    <span className="text-slate-400">{t.botFleet.group.replyTarget}:</span>
                    <select
                      value={activeGroup.defaultReplyBotId ?? groupMembers[0]?.id ?? ''}
                      onChange={(e) =>
                        void updateBotGroup(activeGroup.id, { defaultReplyBotId: e.target.value })
                      }
                      className="bg-transparent font-semibold text-slate-800 outline-none"
                    >
                      {groupMembers.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>

              {/* Right: Model Picker + Stop/Send */}
              <div className="flex items-center gap-1.5">
                {!activeGroup && activeBot && (
                  <BotModelDropdown
                    agentId={activeBot.agentId}
                    agent={agents.find((a) => a.id === activeBot.agentId)}
                    providers={settings.providers ?? []}
                    model={activeBot.model}
                    profileId={activeBot.profileId}
                    placement="top"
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
                {activeWorkingCount > 0 && activeBot && (
                  <button
                    type="button"
                    onClick={() => void cancelBotChat(activeBot.id)}
                    className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                  >
                    <Square className="h-3 w-3" />
                    <span>{t.botDock.stopBtn}</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={(!input.trim() && attachments.length === 0) || sending}
                  onClick={() => void handleSend()}
                  className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-slate-800 disabled:opacity-40"
                >
                  <Send className="h-3 w-3" />
                  <span>{t.botDock.sendBtn}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Right Context Inspector Panel */}
      <aside className="flex w-80 shrink-0 flex-col border-l border-slate-200/80 bg-[#F9FAFB]">
        {/* Right Tabs */}
        <div className="flex h-12 shrink-0 items-center gap-1 border-b border-slate-200/80 px-2.5">
          {(activeGroup
            ? ([{ id: 'home', icon: Home, label: t.botFleet.tabs.home }] as const)
            : ([
                { id: 'home', icon: Home, label: t.botFleet.tabs.home },
                { id: 'connectors', icon: Plug, label: t.botFleet.tabs.connectors },
                { id: 'chat', icon: MessageSquare, label: t.botFleet.tabs.chat },
                { id: 'files', icon: FolderOpen, label: t.botFleet.tabs.files }
              ] as const)
          ).map((tab) => {
            const Icon = tab.icon;
            const active = (activeGroup ? 'home' : rightTab) === tab.id;
            const openBotFileInInspector = async (relPath: string) => {
    if (!activeBot) return;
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

  return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRightTab(tab.id)}
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-200/80'
                    : 'text-slate-500 hover:bg-slate-200/50 hover:text-slate-800'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Right Panel Body */}
        <div className="flex-1 overflow-y-auto p-3.5 text-xs">
          {activeGroup ? (
            <div className="space-y-4">
              {/* Group Header Card */}
              <div className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-white p-3">
                <div className="flex items-center gap-2.5">
                  <BotGroupAvatar members={groupMembers} size="sm" />
                  <div>
                    <div className="font-bold text-slate-900">{activeGroup.name}</div>
                    <div className="text-[11px] text-slate-400">
                      {activeWorkingCount} {t.botFleet.workingCount}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void deleteBotGroup(activeGroup.id)}
                  title={t.botFleet.group.deleteGroup}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Group Routing Settings */}
              <div className="space-y-2.5 rounded-xl border border-slate-200/80 bg-white p-3">
                <div className="text-[11px] font-bold text-slate-700">{t.botFleet.group.members}</div>
                <div className="space-y-1.5">
                  {groupMembers.map((m) => (
                    <div key={m.id} className="flex items-center justify-between text-[11px]">
                      <span className="flex items-center gap-1.5">
                        <BotAvatarBadge bot={m} size="xs" />
                        <span className="font-semibold text-slate-800">{m.name}</span>
                        <span className="text-slate-400">@{m.handle}</span>
                      </span>
                      <span className="text-[10px] text-slate-400">{m.agentId}</span>
                    </div>
                  ))}
                </div>

                <div className="border-t border-slate-100 pt-2.5">
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    {t.botFleet.group.turnPolicy}
                  </label>
                  <select
                    value={activeGroup.turnPolicy}
                    onChange={(e) =>
                      void updateBotGroup(activeGroup.id, {
                        turnPolicy: e.target.value as BotGroup['turnPolicy']
                      })
                    }
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] text-slate-800 outline-none"
                  >
                    <option value="mention_or_default">{t.botFleet.group.policyMention}</option>
                    <option value="ordered_pipeline">{t.botFleet.group.policyPipeline}</option>
                  </select>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-slate-600">
                    <span>{t.botFleet.group.maxHops}</span>
                    <span className="font-mono text-sky-700">{activeGroup.maxBotHops}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={5}
                    value={activeGroup.maxBotHops}
                    onChange={(e) =>
                      void updateBotGroup(activeGroup.id, { maxBotHops: Number(e.target.value) })
                    }
                    className="w-full accent-sky-600"
                  />
                </div>
              </div>

              {/* Group Shared Work Items */}
              <div>
                <div className="mb-2 text-[11px] font-bold text-slate-600">
                  {isZh ? '群组事项' : 'Group Items'}
                </div>
                {scopedWorkItems.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 bg-white/70 px-3 py-6 text-center text-[11px] text-slate-400">
                    {t.botFleet.noGroupItems}
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {scopedWorkItems.slice(0, 12).map((wi) => (
                      <div key={wi.id} className="rounded-xl border border-slate-200/80 bg-white p-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-semibold text-slate-800">{wi.title}</span>
                          <span
                            className={`rounded-full px-1.5 py-0 text-[9px] font-semibold ${
                              wi.status === 'working'
                                ? 'bg-sky-50 text-sky-700'
                                : wi.status === 'needs_user'
                                  ? 'bg-amber-50 text-amber-700'
                                  : wi.status === 'failed'
                                    ? 'bg-rose-50 text-rose-700'
                                    : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {wi.status}
                          </span>
                        </div>
                        {wi.detail && <div className="mt-0.5 text-[10px] text-slate-400">{wi.detail}</div>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : activeBot && rightTab === 'home' && homeSubView === 'settings' ? (
            <div className="space-y-4">
              {/* Back breadcrumb */}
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

              {/* Header card */}
              <div className="flex items-center gap-2.5 rounded-xl border border-slate-200/80 bg-white p-3">
                <BotAvatarBadge bot={activeBot} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-bold text-slate-900">{activeBot.name}</div>
                  <div className="truncate text-[10px] text-slate-400">@{activeBot.handle}</div>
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
                      {isZh ? '智能体' : 'Engine'}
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
                      {isZh ? '权限' : 'Autonomy'}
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
                      <option value="suggest">{isZh ? '仅建议' : 'Suggest'}</option>
                      <option value="assist">{isZh ? '与聊天相同' : 'Assist'}</option>
                      <option value="autopilot">{isZh ? '全自动' : 'Autopilot'}</option>
                    </select>
                  </div>

                  <div className="flex items-center justify-between px-3 py-2">
                    <span className="text-slate-700">{isZh ? '已启用' : 'Enabled'}</span>
                    {renderToggle(activeBot.enabled ?? true, () =>
                      void updateBotProfile(activeBot.id, { enabled: !(activeBot.enabled ?? true) })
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
                    <option value="">{isZh ? '无（独立文件夹 Bot）' : 'None (standalone)'}</option>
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
                    <div key={rule.id} className="flex items-center justify-between gap-2 px-3 py-2">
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
                      <span>{isZh ? '连接器' : 'Connectors'}</span>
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
                      <span>{botSkillsCount > 0 ? `${botSkillsCount}` : isZh ? '无' : 'None'}</span>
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
                          ? '屏蔽本机全局技能，不影响其他会话与登录态'
                          : 'Mute host global skills without affecting other sessions'}
                      </div>
                    </div>
                    {renderToggle(activeBot.skillScope === 'exclusive', () =>
                      void updateBotProfile(activeBot.id, {
                        skillScope: activeBot.skillScope === 'exclusive' ? 'inherit' : 'exclusive'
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
                      {renderToggle(Boolean(activeBot.notifications?.[key]), () =>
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
                  className="inline-flex w-full items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{isZh ? '删除 bot...' : 'Delete bot...'}</span>
                </button>
              )}
            </div>
          ) : activeBot && rightTab === 'home' ? (
            <div className="space-y-4">
              {/* Bot Profile Card */}
              <div className="rounded-xl border border-slate-200/80 bg-white p-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <BotAvatarBadge bot={activeBot} size="md" />
                    <div>
                      <div className="font-bold text-slate-900">{activeBot.name}</div>
                      <div className="text-[11px] text-slate-400">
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

                {/* Quick pills: Soul / Memory / Skills / Connectors */}
                <div className="mt-3 grid grid-cols-2 gap-1.5 border-t border-slate-100 pt-2.5">
                  <button
                    type="button"
                    onClick={() => void openBotFileInInspector('SOUL.md')}
                    className="flex items-center justify-center gap-1 rounded-lg bg-slate-50 py-1.5 text-[10px] font-semibold text-slate-700 hover:bg-sky-50 hover:text-sky-700"
                  >
                    <Sparkles className="h-3 w-3 text-amber-500" />
                    <span>{isZh ? '灵魂' : 'Soul'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void openBotFileInInspector('MEMORY.md')}
                    className="flex items-center justify-center gap-1 rounded-lg bg-slate-50 py-1.5 text-[10px] font-semibold text-slate-700 hover:bg-violet-50 hover:text-violet-700"
                  >
                    <Brain className="h-3 w-3 text-violet-500" />
                    <span>{isZh ? '记忆' : 'Memory'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSkillsModal(true)}
                    className="flex items-center justify-center gap-1 rounded-lg bg-slate-50 py-1.5 text-[10px] font-semibold text-slate-700 hover:bg-violet-50 hover:text-violet-700"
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
                    className="flex items-center justify-center gap-1 rounded-lg bg-slate-50 py-1.5 text-[10px] font-semibold text-slate-700 hover:bg-emerald-50 hover:text-emerald-700"
                  >
                    <Plug className="h-3 w-3 text-emerald-600" />
                    <span>
                      {isZh ? '应用' : 'Apps'}
                      {activeBot.connectors.length > 0 ? ` (${activeBot.connectors.length})` : ''}
                    </span>
                  </button>
                </div>
              </div>

              {/* Work Items */}
              <div>
                <div className="mb-2 text-[11px] font-bold text-slate-600">
                  {isZh ? '事项' : 'Items'}
                </div>
                {scopedWorkItems.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 bg-white/70 px-3 py-5 text-center">
                    <div className="text-[11px] font-semibold text-slate-600">{t.botFleet.noItems}</div>
                    <p className="mt-1 text-[10px] leading-relaxed text-slate-400">
                      {t.botFleet.noItemsHint}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {scopedWorkItems.slice(0, 10).map((wi) => (
                      <div key={wi.id} className="rounded-xl border border-slate-200/80 bg-white p-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-semibold text-slate-800">{wi.title}</span>
                          <span className="text-[9px] font-semibold text-slate-400">{wi.status}</span>
                        </div>
                        {wi.detail && <div className="mt-0.5 text-[10px] text-slate-400">{wi.detail}</div>}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Built-in Automations: 巡视 & 整理记忆 */}
              <div>
                <div className="mb-2 text-[11px] font-bold text-slate-600">
                  {t.botFleet.automationsTitle}
                </div>
                <div className="space-y-1.5">
                  {activeBot.automations.map((rule) => (
                    <div
                      key={rule.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white px-3 py-2"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        {rule.kind === 'patrol' ? (
                          <Eye className="h-3.5 w-3.5 shrink-0 text-sky-600" />
                        ) : rule.kind === 'memory_tidy' ? (
                          <Brain className="h-3.5 w-3.5 shrink-0 text-violet-600" />
                        ) : (
                          <Clock className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                        )}
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-slate-800">{rule.name}</div>
                          <div className="text-[10px] text-slate-400">
                            {rule.intervalSec
                              ? rule.intervalSec >= 3600
                                ? `${Math.round(rule.intervalSec / 3600)}${isZh ? '小时' : 'h'}`
                                : `${Math.round(rule.intervalSec / 60)}${isZh ? '分钟' : 'm'}`
                              : 'Manual'}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={runningAutoId === rule.id}
                        onClick={() => void handleRunAutomation(activeBot.id, rule.id)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                      >
                        {runningAutoId === rule.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Play className="h-3 w-3" />
                        )}
                        <span>{t.botFleet.runNow}</span>
                      </button>
                    </div>
                  ))}
                </div>
                <p className="mt-2 text-[10px] leading-relaxed text-slate-400">
                  {t.botFleet.automationsHint}
                </p>
              </div>
            </div>
          ) : activeBot && rightTab === 'connectors' ? (
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => setShowConnectorModal(true)}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{isZh ? `向 ${activeBot.name} 添加应用` : `Add Apps to ${activeBot.name}`}</span>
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
                              <div className="truncate font-semibold text-slate-800">{conn.name}</div>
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
                                const next = activeBot.connectors.filter((c) => c.id !== conn.id);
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
                      {botState.status.telegramConnected ? (isZh ? '已连接' : 'Connected') : isZh ? '未配置' : 'Off'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-white px-3 py-2">
                    <span className="font-semibold text-slate-800">{isZh ? '飞书 / Lark' : 'Feishu / Lark'}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        botState.status.feishuReady
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {botState.status.feishuReady ? (isZh ? '就绪' : 'Ready') : isZh ? '未配置' : 'Off'}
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
          ) : activeBot && rightTab === 'chat' ? (
            <div className="space-y-2.5">
              <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3">
                <div className="flex items-center gap-2 font-semibold text-sky-900">
                  <Sparkles className="h-3.5 w-3.5 text-sky-600" />
                  <span>{t.botFleet.mainChat}</span>
                </div>
                <div className="mt-1 text-[10px] text-sky-700/80">
                  {channelMessages.length} {isZh ? '条消息' : 'messages'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void generateBotBriefing()}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <span>{isZh ? '生成工作区简报' : 'Generate Briefing'}</span>
              </button>
              <button
                type="button"
                onClick={() => void runBotPatrol()}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <span>{isZh ? '立即执行全局巡检' : 'Run Global Patrol'}</span>
              </button>
            </div>
          ) : activeBot && rightTab === 'files' ? (
            <div className="flex h-full flex-col gap-2.5">
              {files.length === 0 ? (
                <div className="py-8 text-center text-slate-400">{t.botFleet.files.empty}</div>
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
                          {fileSavedTick ? <Check className="h-3 w-3" /> : <Save className="h-3 w-3" />}
                          <span>{fileSavedTick ? t.botFleet.files.saved : t.botFleet.files.save}</span>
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
      </aside>

      {showConnectorModal && activeBot && (
        <BotConnectorGalleryModal
          bot={activeBot}
          onClose={() => setShowConnectorModal(false)}
        />
      )}
      {showSkillsModal && activeBot && (
        <BotSkillsModal
          bot={activeBot}
          onClose={() => setShowSkillsModal(false)}
          onOpenFile={(relPath) => void openBotFileInInspector(relPath)}
          onSkillsChanged={(count) => setBotSkillsCount(count)}
        />
      )}
    </div>
  );
}
