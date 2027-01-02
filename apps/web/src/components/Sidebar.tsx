import type { Task, TaskStatus } from '@phasor/protocol';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowUpRight,
  Brain,
  CheckSquare,
  ChevronRight,
  ClipboardList,
  Copy,
  CornerDownRight,
  Download,
  ExternalLink,
  Folder,
  FolderOpen,
  FolderTree,
  GitBranch,
  Layers,
  LayoutGrid,
  List,
  Merge,
  MessageCircle,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Radar,
  Search,
  Settings2,
  ShieldAlert,
  Sparkles,
  Square,
  Terminal,
  Trash2,
  Users,
  Workflow,
  X
} from 'lucide-react';
import { motion } from 'motion/react';
import { lazy, type ReactNode, Suspense, useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { type AppUpdateCheckInfo, api } from '../api';
import { useI18n } from '../i18n';
import type { MilestoneSummary } from '../lib/milestones';
import { applePanelSpring, silkSnappySpring } from '../lib/motion';
import { type BotSectionTab, type SidebarTab, usePhasorStore } from '../store';
import { AgentBrandIcon } from './AgentBrandIcon';
import { AgentGroupAvatar } from './AgentGroupAvatar';
import { BotAvatarBadge, BotGroupAvatar } from './BotAvatarBadge';
import type { BotTemplateSpec } from './bot-catalog';
import { ContextMenu, type ContextMenuEntry, type ContextMenuState } from './ContextMenu';
import { ContextUsageRing, computeTaskContextUsage } from './ContextUsageRing';
import { FluidPillBar } from './FluidPillBar';
import { PhasorMenuPopover } from './PhasorMenuPopover';
import { SmoothCollapse } from './ui/SmoothCollapse';

const BotTemplateGalleryModal = lazy(() =>
  import('./BotModals').then((m) => ({ default: m.BotTemplateGalleryModal }))
);
const CreateBotModal = lazy(() =>
  import('./BotModals').then((m) => ({ default: m.CreateBotModal }))
);
const CreateBotGroupModal = lazy(() =>
  import('./BotModals').then((m) => ({ default: m.CreateBotGroupModal }))
);
const FolderPickerModal = lazy(() =>
  import('./FolderPickerModal').then((m) => ({ default: m.FolderPickerModal }))
);
const SubTopicCreateModal = lazy(() =>
  import('./SubTopicCreateModal').then((m) => ({ default: m.SubTopicCreateModal }))
);

function SidebarLazyEverMounted({ active, children }: { active: boolean; children: ReactNode }) {
  const everRef = useRef(active);
  if (active) everRef.current = true;
  if (!everRef.current) return null;
  return <>{children}</>;
}

const STATUS_DOT: Record<string, string> = {
  todo: 'bg-slate-400',
  planning: 'bg-amber-400',
  running: 'bg-sky-500 animate-pulse shadow-[0_0_8px_rgba(14,165,233,0.7)]',
  review: 'bg-violet-500',
  done: 'bg-emerald-500',
  failed: 'bg-rose-500'
};

type TaskFilterStatus = 'all' | 'running' | 'review' | 'todo' | 'failed';
const TASK_FILTERS: TaskFilterStatus[] = ['all', 'running', 'review', 'todo', 'failed'];

function formatShortTime(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  const diffMin = Math.floor((Date.now() - ts) / 60_000);
  if (diffMin < 1) return 'now';
  if (diffMin < 60) return `${diffMin}m`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `${diffH}h`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'numeric', day: 'numeric' });
}

export interface SidebarProps {
  mobileDrawer?: boolean;
  onCloseDrawer?: () => void;
  milestoneSummary?: MilestoneSummary;
  updateAvailable?: boolean;
  onOpenMilestones?: () => void;
  onOpenFeedback?: () => void;
  onOpenOnboarding?: () => void;
  onOpenMobileDownload?: () => void;
  onUpdateChecked?: (info: AppUpdateCheckInfo, openModalIfAvailable: boolean) => void;
}

export function Sidebar({
  mobileDrawer = false,
  onCloseDrawer,
  milestoneSummary,
  updateAvailable,
  onOpenMilestones,
  onOpenFeedback,
  onOpenOnboarding,
  onOpenMobileDownload,
  onUpdateChecked
}: SidebarProps = {}) {
  const {
    tasks,
    selectedTaskId,
    viewMode,
    sidebarTab,
    botState,
    botDockTab,
    activeBotTarget,
    settings,
    nodesByTask,
    runsByTask,
    approvals,
    canvasItems,
    setSidebarTab,
    setBotDockTab,
    selectBotTarget,
    setViewMode,
    selectTask,
    createQuickSession,
    promoteSessionToTask,
    promoteSubTopic,
    mergeSubTopicToParent,
    openTopicTreeOnCanvas,
    addTaskToCanvas,
    stopRun,
    setShowTerminal,
    setShowCreateModal,
    requestDeleteTask,
    toggleBot,
    generateBotBriefing,
    runBotPatrol,
    openSettings,
    openAgentGroupLobby,
    continueAgentGroupRound,
    stopAgentGroupRound
  } = usePhasorStore(
    useShallow((s) => ({
      tasks: s.tasks,
      selectedTaskId: s.selectedTaskId,
      viewMode: s.viewMode,
      sidebarTab: s.sidebarTab,
      botState: s.botState,
      botDockTab: s.botDockTab,
      activeBotTarget: s.activeBotTarget,
      settings: s.settings,
      nodesByTask: s.nodesByTask,
      runsByTask: s.runsByTask,
      approvals: s.approvals,
      canvasItems: s.canvasItems,
      setSidebarTab: s.setSidebarTab,
      setBotDockTab: s.setBotDockTab,
      selectBotTarget: s.selectBotTarget,
      setViewMode: s.setViewMode,
      selectTask: s.selectTask,
      createQuickSession: s.createQuickSession,
      promoteSessionToTask: s.promoteSessionToTask,
      promoteSubTopic: s.promoteSubTopic,
      mergeSubTopicToParent: s.mergeSubTopicToParent,
      openTopicTreeOnCanvas: s.openTopicTreeOnCanvas,
      addTaskToCanvas: s.addTaskToCanvas,
      stopRun: s.stopRun,
      setShowTerminal: s.setShowTerminal,
      setShowCreateModal: s.setShowCreateModal,
      requestDeleteTask: s.requestDeleteTask,
      toggleBot: s.toggleBot,
      generateBotBriefing: s.generateBotBriefing,
      runBotPatrol: s.runBotPatrol,
      openSettings: s.openSettings,
      openAgentGroupLobby: s.openAgentGroupLobby,
      continueAgentGroupRound: s.continueAgentGroupRound,
      stopAgentGroupRound: s.stopAgentGroupRound
    }))
  );
  const { t, locale } = useI18n();
  const isZh = locale === 'zh';

  const [query, setQuery] = useState('');
  const [taskStatusFilter, setTaskStatusFilter] = useState<TaskFilterStatus>('all');
  const [showArchived, setShowArchived] = useState(false);
  const [showArchivedSessions, setShowArchivedSessions] = useState(false);
  const [sessionScope, setSessionScope] = useState<'sessions' | 'all'>('sessions');
  const [sessionRepo, setSessionRepo] = useState('');
  const [creatingSession, setCreatingSession] = useState(false);
  const [groupByProject, setGroupByProject] = useState(true);
  const [collapsedProjects, setCollapsedProjects] = useState<Record<string, boolean>>({});
  const [collapsedTopics, setCollapsedTopics] = useState<Record<string, boolean>>({});
  const [subTopicParent, setSubTopicParent] = useState<Task | null>(null);
  const [showSessionFolderPicker, setShowSessionFolderPicker] = useState(false);
  const [showCreateBotModal, setShowCreateBotModal] = useState(false);
  const [showTemplateGallery, setShowTemplateGallery] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState<BotTemplateSpec | null>(null);
  const [showCreateGroupModal, setShowCreateGroupModal] = useState(false);
  const [contextMenu, setContextMenu] = useState<ContextMenuState<
    | { kind: 'task'; task: Task }
    | { kind: 'project'; key: string; label: string; repoPath: string; items: Task[] }
  > | null>(null);
  const [renamingTaskId, setRenamingTaskId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const commitInlineRename = async (task: Task) => {
    setRenamingTaskId(null);
    const trimmed = renameDraft.trim();
    if (!trimmed || trimmed === task.title) return;
    await api.updateTask(task.id, { title: trimmed });
  };

  const onCanvasIds = new Set(canvasItems.map((item) => item.taskId));
  const standaloneSessions = tasks.filter((item) => !item.archived && item.kind === 'session');
  const archivedSessionItemsAll = tasks.filter((item) => item.archived && item.kind === 'session');
  const taskItems = tasks.filter((item) => (item.kind ?? 'task') === 'task');
  const archivedTaskItems = taskItems.filter((item) => item.archived);
  const archivedTaskCount = archivedTaskItems.length;
  const activeTaskCount = taskItems.length - archivedTaskCount;
  const alertCount = botState.status.activeAlertsCount;

  const effectiveSessionScope =
    standaloneSessions.length === 0 && sessionScope === 'sessions' ? 'all' : sessionScope;

  const sessionSourceList =
    effectiveSessionScope === 'sessions'
      ? standaloneSessions
      : tasks.filter((item) => !item.archived);

  const archivedSessionSourceList =
    effectiveSessionScope === 'sessions'
      ? archivedSessionItemsAll
      : tasks.filter((item) => item.archived);

  useEffect(() => {
    if (showArchived && archivedTaskCount === 0) {
      setShowArchived(false);
    }
  }, [showArchived, archivedTaskCount]);

  useEffect(() => {
    if (showArchivedSessions && archivedSessionSourceList.length === 0) {
      setShowArchivedSessions(false);
    }
  }, [showArchivedSessions, archivedSessionSourceList.length]);

  const filteredSessions = sessionSourceList
    .filter((item) => {
      const q = query.trim().toLowerCase();
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.activeAgentId.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));

  const filteredArchivedSessions = archivedSessionSourceList.filter((item) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      item.title.toLowerCase().includes(q) ||
      item.activeAgentId.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q)
    );
  });

  const filteredArchivedTasks = archivedTaskItems.filter((task) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      task.title.toLowerCase().includes(q) ||
      task.branchName.toLowerCase().includes(q) ||
      task.activeAgentId.toLowerCase().includes(q)
    );
  });

  const filteredTasks = taskItems
    .filter((task) => {
      if (task.archived) return false;
      if (taskStatusFilter !== 'all') {
        if (taskStatusFilter === 'todo') {
          if (task.status !== 'todo' && task.status !== 'planning') return false;
        } else if (task.status !== (taskStatusFilter as TaskStatus)) {
          return false;
        }
      }
      const q = query.trim().toLowerCase();
      if (!q) return true;
      return (
        task.title.toLowerCase().includes(q) ||
        task.branchName.toLowerCase().includes(q) ||
        task.activeAgentId.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));

  const handleDelete = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    requestDeleteTask(id);
  };

  const handleRestoreAll = async (items: Task[]) => {
    if (items.length === 0) return;
    await Promise.all(items.map((item) => api.updateTask(item.id, { archived: false })));
  };

  const handleNewSession = async () => {
    if (creatingSession) return;
    setCreatingSession(true);
    try {
      await createQuickSession(sessionRepo || undefined);
      setSessionScope('sessions');
    } finally {
      setCreatingSession(false);
    }
  };

  const handlePickSessionFolder = async () => {
    try {
      const picked = await api.pickNativeFolder(sessionRepo || undefined);
      if (picked.supported) {
        if (!picked.canceled && picked.path) {
          setSessionRepo(picked.path);
        }
        return;
      }
    } catch {
      // Fallback to web folder picker modal
    }
    setShowSessionFolderPicker(true);
  };

  const alertChannelCount = botState.messages.filter((m) => m.role === 'alert').length;
  const botChannels: Array<{
    id: BotSectionTab;
    icon: typeof Sparkles;
    color: string;
    badge?: number;
  }> = [
    { id: 'chat', icon: Sparkles, color: 'text-slate-500' },
    {
      id: 'alerts',
      icon: AlertTriangle,
      color: alertChannelCount > 0 ? 'text-amber-600' : 'text-slate-500',
      badge: alertChannelCount
    },
    {
      id: 'briefings',
      icon: ClipboardList,
      color: 'text-slate-500',
      badge: botState.messages.filter((m) => m.role === 'briefing').length
    },
    {
      id: 'playbooks',
      icon: Workflow,
      color: 'text-slate-500',
      badge: botState.playbooks.length
    },
    {
      id: 'memories',
      icon: Brain,
      color: 'text-slate-500',
      badge: botState.memories.length
    }
  ];

  const isMacElectron =
    typeof window !== 'undefined' &&
    Boolean(window.phasorDesktop?.isElectron && window.phasorDesktop?.platform === 'darwin');

  return (
    <aside
      className={`flex shrink-0 flex-col ${
        mobileDrawer
          ? 'h-full w-[84vw] max-w-[300px] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]'
          : 'w-60 xl:w-64'
      } ${isMacElectron ? 'bg-transparent' : 'bg-transparent'}`}
    >
      {mobileDrawer && (
        <div className="flex shrink-0 items-center justify-between border-b border-black/[0.06] px-3 py-2.5">
          <span className="text-[13.5px] font-semibold tracking-tight text-slate-900">Phasor</span>
          <button
            type="button"
            onClick={onCloseDrawer}
            aria-label="Close navigation"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-black/[0.06] hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {/* 3-Mode Top Switcher: Crisp Single-Line Segmented Navigation */}
      <div className="px-2.5 pt-1 pb-2">
        <FluidPillBar<SidebarTab>
          groupId="sidebar-tabs"
          value={sidebarTab}
          onChange={(tab) => setSidebarTab(tab)}
          className="flex w-full items-center gap-0.5 bg-black/[0.045] p-0.5"
          buttonClassName="min-w-0 flex-1 justify-center whitespace-nowrap gap-1 rounded-[8px] px-1.5 py-1.5 text-[11.5px] font-medium"
          options={[
            {
              id: 'bot',
              label: (
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <span className="relative flex shrink-0 items-center">
                    <Sparkles
                      strokeWidth={1.75}
                      className={`h-3 w-3 ${botState.status.enabled ? 'text-emerald-600' : 'text-slate-500'}`}
                    />
                    {botState.status.enabled && (
                      <span className="absolute -top-0.5 -right-0.5 h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    )}
                  </span>
                  <span>{t.sidebar.tabs.bot}</span>
                </span>
              ),
              badge:
                alertCount > 0 ? (
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                ) : undefined
            },
            {
              id: 'sessions',
              label: (
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <MessageCircle strokeWidth={1.75} className="h-3 w-3 shrink-0" />
                  <span>{t.sidebar.tabs.sessions}</span>
                </span>
              ),
              badge:
                standaloneSessions.length > 0 ? (
                  <span className="shrink-0 font-mono text-[10px] font-normal tabular-nums text-slate-400">
                    {standaloneSessions.length > 99 ? '99+' : standaloneSessions.length}
                  </span>
                ) : undefined
            },
            {
              id: 'tasks',
              label: (
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <Layers strokeWidth={1.75} className="h-3 w-3 shrink-0" />
                  <span>{t.sidebar.tabs.tasks}</span>
                </span>
              ),
              badge:
                activeTaskCount > 0 ? (
                  <span className="shrink-0 font-mono text-[10px] font-normal tabular-nums text-slate-400">
                    {activeTaskCount > 99 ? '99+' : activeTaskCount}
                  </span>
                ) : undefined
            }
          ]}
        />
      </div>

      {/* MODE 1: BOT — Clean Porcelain Navigation */}
      {sidebarTab === 'bot' && (
        <div className="flex flex-1 flex-col overflow-hidden">
          {/* Compact Service Status & Create Actions Bar */}
          <div className="flex items-center justify-between gap-1.5 px-2.5 pb-2">
            <button
              type="button"
              onClick={() => void toggleBot(!botState.status.enabled)}
              title={botState.status.enabled ? t.botDock.disableBtn : t.botDock.enableBtn}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-medium transition ${
                botState.status.enabled
                  ? 'bg-emerald-500/10 text-emerald-800 hover:bg-emerald-500/15'
                  : 'bg-black/[0.04] text-slate-500 hover:bg-black/[0.07] hover:text-slate-800'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  botState.status.enabled ? 'animate-pulse bg-emerald-500' : 'bg-slate-400'
                }`}
              />
              <span>
                {botState.status.enabled ? t.botFleet.serviceOnline : t.botFleet.serviceDormant}
              </span>
            </button>

            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => setShowTemplateGallery(true)}
                title={t.botFleet.templates}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 transition hover:bg-black/[0.05] hover:text-slate-900"
              >
                <Sparkles strokeWidth={1.7} className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setShowCreateGroupModal(true)}
                title={t.botFleet.newGroup}
                className="inline-flex h-7 items-center gap-1 rounded-lg border border-sky-200/80 bg-sky-50/75 px-2 text-[11px] font-semibold text-sky-800 transition hover:bg-sky-100/80"
              >
                <Users strokeWidth={1.8} className="h-3 w-3 text-sky-600" />
                <span>{t.botFleet.agentGroup.newGroupBtn}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedTemplate(null);
                  setShowCreateBotModal(true);
                }}
                title={t.botFleet.newBot}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--surface-card)] text-slate-800 shadow-2xs transition hover:border-[var(--phasor-accent-border)] hover:text-[var(--phasor-accent)] active:scale-95"
              >
                <Plus strokeWidth={2} className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto px-2 py-1">
            {/* Bot Groups Section */}
            {botState.groups.filter((g) => !g.archived).length > 0 && (
              <div className="space-y-0.5">
                <div className="flex items-center justify-between px-2 pb-1">
                  <span className="text-[10.5px] font-semibold tracking-wide text-slate-400">
                    {t.botFleet.groupsSection}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowCreateGroupModal(true)}
                    title={t.botFleet.newGroup}
                    className="rounded p-0.5 text-slate-400 transition hover:bg-black/[0.05] hover:text-slate-700"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>

                {botState.groups
                  .filter((g) => !g.archived)
                  .map((group) => {
                    const members = group.memberBotIds
                      .map((id) => botState.profiles.find((p) => p.id === id))
                      .filter((p): p is NonNullable<typeof p> => Boolean(p));
                    const working = members.filter((m) =>
                      (botState.status.busyBotIds ?? []).includes(m.id)
                    ).length;
                    const active =
                      botDockTab === 'chat' &&
                      viewMode === 'chat' &&
                      activeBotTarget.kind === 'group' &&
                      activeBotTarget.id === group.id;
                    const policyTag =
                      group.turnPolicy === 'roundtable'
                        ? isZh
                          ? '圆桌'
                          : 'Round'
                        : group.turnPolicy === 'coordinator'
                          ? isZh
                            ? '协调'
                            : 'Lead'
                          : group.turnPolicy === 'parallel_broadcast'
                            ? isZh
                              ? '并行'
                              : 'All'
                            : group.turnPolicy === 'ordered_pipeline'
                              ? isZh
                                ? '接力'
                                : 'Pipe'
                              : '@';
                    return (
                      <button
                        key={group.id}
                        type="button"
                        onClick={() => {
                          setBotDockTab('chat');
                          selectBotTarget({ kind: 'group', id: group.id });
                        }}
                        className={`flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition ${
                          active
                            ? 'bg-white text-slate-950 shadow-[0_1px_4px_rgba(15,23,42,0.06)] ring-[0.5px] ring-slate-900/[0.07]'
                            : 'text-slate-700 hover:bg-black/[0.04]'
                        }`}
                      >
                        <BotGroupAvatar members={members} size="sm" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="truncate text-[12.5px] font-medium text-slate-900">
                              {group.name}
                            </span>
                            {working > 0 ? (
                              <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-sky-500" />
                            ) : (
                              <span className="shrink-0 rounded bg-black/[0.045] px-1 py-0 text-[9.5px] font-medium text-slate-500">
                                {policyTag}
                              </span>
                            )}
                          </div>
                          <div className="truncate text-[10.5px] text-slate-400">
                            {members.map((m) => m.name).join(' · ')}
                          </div>
                        </div>
                      </button>
                    );
                  })}
              </div>
            )}

            {/* Individual Bots Section */}
            <div className="space-y-0.5">
              <div className="flex items-center justify-between px-2 pb-1">
                <span className="text-[10.5px] font-semibold tracking-wide text-slate-400">
                  {t.botFleet.botsSection}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedTemplate(null);
                    setShowCreateBotModal(true);
                  }}
                  title={t.botFleet.newBot}
                  className="rounded p-0.5 text-slate-400 transition hover:bg-black/[0.05] hover:text-slate-700"
                >
                  <Plus className="h-3 w-3" />
                </button>
              </div>

              {botState.profiles
                .filter((b) => !b.archived)
                .map((bot) => {
                  const isBusy = (botState.status.busyBotIds ?? []).includes(bot.id);
                  const pendingForBot = (botState.inbox ?? []).filter(
                    (i) => i.status === 'pending' && i.botId === bot.id
                  ).length;
                  const active =
                    botDockTab === 'chat' &&
                    viewMode === 'chat' &&
                    activeBotTarget.kind === 'bot' &&
                    activeBotTarget.id === bot.id;
                  return (
                    <button
                      key={bot.id}
                      type="button"
                      onClick={() => {
                        setBotDockTab('chat');
                        selectBotTarget({ kind: 'bot', id: bot.id });
                      }}
                      className={`flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition ${
                        active
                          ? 'bg-white text-slate-950 shadow-[0_1px_4px_rgba(15,23,42,0.06)] ring-[0.5px] ring-slate-900/[0.07]'
                          : 'text-slate-700 hover:bg-black/[0.04]'
                      }`}
                    >
                      <BotAvatarBadge bot={bot} size="xs" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate text-[12.5px] font-medium text-slate-900">
                            {bot.name}
                          </span>
                          {isBusy ? (
                            <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-sky-500" />
                          ) : bot.bootstrapState === 'failed' ? (
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500" />
                          ) : pendingForBot > 0 ? (
                            <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0 font-mono text-[9.5px] font-semibold text-amber-700">
                              {pendingForBot}
                            </span>
                          ) : null}
                        </div>
                        <div className="truncate text-[10.5px] text-slate-400">
                          {isBusy ? t.botFleet.replying : bot.agentId}
                        </div>
                      </div>
                    </button>
                  );
                })}
            </div>

            {/* Compact Workspace Tools Section */}
            <div className="space-y-0.5 border-t border-black/[0.06] pt-2.5">
              <div className="flex items-center justify-between px-2 pb-1">
                <span className="text-[10.5px] font-semibold tracking-wide text-slate-400">
                  {t.botFleet.workspaceTools}
                </span>
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setBotDockTab('briefings');
                      setViewMode('chat');
                      void generateBotBriefing();
                    }}
                    title={t.botDock.briefingBtn}
                    className="rounded p-1 text-slate-400 transition hover:bg-black/[0.05] hover:text-emerald-600"
                  >
                    <ClipboardList className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBotDockTab('alerts');
                      setViewMode('chat');
                      void runBotPatrol();
                    }}
                    title={t.botDock.patrolBtn}
                    className="rounded p-1 text-slate-400 transition hover:bg-black/[0.05] hover:text-sky-600"
                  >
                    <Radar className="h-3 w-3" />
                  </button>
                </div>
              </div>

              {botChannels
                .filter((ch) => ch.id !== 'chat')
                .map((ch) => {
                  const Icon = ch.icon;
                  const active = botDockTab === ch.id && viewMode === 'chat';
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => {
                        setBotDockTab(ch.id);
                        setViewMode('chat');
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left transition ${
                        active
                          ? 'bg-white text-slate-950 shadow-[0_1px_3px_rgba(15,23,42,0.06)] ring-[0.5px] ring-slate-900/[0.07]'
                          : 'text-slate-600 hover:bg-black/[0.04] hover:text-slate-900'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <Icon strokeWidth={1.75} className={`h-3.5 w-3.5 shrink-0 ${ch.color}`} />
                        <span className="truncate text-[12px] font-medium">
                          {t.sidebar.botChannels[ch.id]}
                        </span>
                      </span>
                      {typeof ch.badge === 'number' && ch.badge > 0 && (
                        <span className="shrink-0 font-mono text-[10px] tabular-nums text-slate-400">
                          {ch.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
            </div>
          </div>

          <div className="border-t border-black/[0.06] px-2.5 py-2">
            <button
              type="button"
              onClick={() => openSettings('bot')}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11.5px] font-medium text-slate-600 transition hover:bg-black/[0.05] hover:text-slate-900"
            >
              <Settings2 strokeWidth={1.7} className="h-3.5 w-3.5 text-slate-400" />
              <span>{t.sidebar.botConfigBtn}</span>
            </button>
          </div>
        </div>
      )}

      {/* MODE 2: SESSIONS */}
      {sidebarTab === 'sessions' && (
        <div className="flex flex-1 flex-col overflow-hidden">
          <div className="space-y-2 px-2.5 pb-2">
            <div className="flex items-center gap-1.5">
              <div className="flex min-w-0 flex-1 items-center gap-1 rounded-lg bg-black/[0.04] px-2 py-1 focus-within:bg-white focus-within:ring-1 focus-within:ring-slate-900/15">
                <FolderOpen strokeWidth={1.65} className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <select
                  value={sessionRepo}
                  onChange={(e) => setSessionRepo(e.target.value)}
                  className="min-w-0 flex-1 truncate bg-transparent py-0.5 text-[11.5px] font-medium text-slate-700 outline-none"
                >
                  <option value="">{settings.projects[0]?.name || t.sidebar.generalProject}</option>
                  {settings.projects.map((p) => (
                    <option key={p.id} value={p.repoPath}>
                      {p.name}
                    </option>
                  ))}
                  {sessionRepo && !settings.projects.some((p) => p.repoPath === sessionRepo) && (
                    <option value={sessionRepo}>
                      {sessionRepo.replace(/\\/g, '/').split('/').filter(Boolean).pop() ||
                        sessionRepo}
                    </option>
                  )}
                </select>
              </div>
              <button
                type="button"
                onClick={() => void handlePickSessionFolder()}
                title={t.sidebar.chooseWorkspaceFolder}
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:bg-black/[0.05] hover:text-slate-900"
              >
                <FolderOpen strokeWidth={1.65} className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={creatingSession}
                onClick={() => void handleNewSession()}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-card)] px-2.5 py-1.5 text-[11.5px] font-semibold text-slate-800 shadow-2xs transition hover:border-slate-300 hover:bg-white active:scale-[0.98] disabled:opacity-50"
              >
                <Plus strokeWidth={2} className="h-3.5 w-3.5 text-slate-600" />
                <span className="truncate">{t.sidebar.newSession}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  openAgentGroupLobby(sessionRepo || undefined);
                  onCloseDrawer?.();
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-sky-200/90 bg-sky-50/85 px-2.5 py-1.5 text-[11.5px] font-semibold text-sky-800 shadow-2xs transition hover:border-sky-300 hover:bg-sky-100/80 hover:text-sky-950 active:scale-[0.98]"
              >
                <Users strokeWidth={1.9} className="h-3.5 w-3.5 shrink-0 text-sky-600" />
                <span className="truncate">{t.botFleet.agentGroup.newGroupBtn}</span>
              </button>
            </div>
            {sessionRepo && (
              <div className="truncate font-mono text-[10px] text-slate-400" title={sessionRepo}>
                {sessionRepo}
              </div>
            )}

            <div className="relative">
              <Search
                strokeWidth={1.65}
                className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t.sidebar.searchSessions}
                className="w-full rounded-lg bg-black/[0.04] py-1.5 pr-2.5 pl-8 text-[12px] text-slate-800 outline-none transition placeholder:text-slate-400 focus:bg-white focus:ring-1 focus:ring-slate-900/15"
              />
            </div>

            <div className="flex items-center gap-1 text-[11px]">
              {[
                {
                  id: 'sessions' as const,
                  label: `${t.sidebar.sessionScopeOnly} (${standaloneSessions.length})`
                },
                {
                  id: 'all' as const,
                  label: `${t.sidebar.sessionScopeAll} (${tasks.filter((x) => !x.archived).length})`
                }
              ].map((scope) => {
                const isScopeActive = effectiveSessionScope === scope.id;
                return (
                  <button
                    key={scope.id}
                    type="button"
                    onClick={() => setSessionScope(scope.id)}
                    className={`relative rounded-md px-2 py-0.5 transition ${
                      isScopeActive
                        ? 'font-semibold text-slate-900'
                        : 'font-normal text-slate-400 hover:text-slate-700'
                    }`}
                  >
                    {isScopeActive && (
                      <motion.span
                        layoutId={`${mobileDrawer ? 'mob-' : 'desk-'}sidebar-scope-pill`}
                        transition={silkSnappySpring}
                        className="absolute inset-0 rounded-md bg-slate-900/[0.065]"
                      />
                    )}
                    <span className="relative z-10">{scope.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex-1 space-y-0.5 overflow-y-auto px-2 py-2">
            {showArchivedSessions ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-1.5 rounded-lg bg-slate-200/55 px-2.5 py-1.5 text-[11px]">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                    <Archive className="h-3.5 w-3.5 text-amber-600" />
                    <span>
                      {t.sidebar.archivedViewTitle} ({filteredArchivedSessions.length})
                    </span>
                  </span>
                  {filteredArchivedSessions.length > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleRestoreAll(filteredArchivedSessions)}
                      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] font-medium text-emerald-700 transition hover:bg-emerald-50"
                    >
                      <ArchiveRestore className="h-3 w-3" />
                      <span>{t.sidebar.restoreAllArchived}</span>
                    </button>
                  )}
                </div>

                {filteredArchivedSessions.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200/80 bg-slate-50/40 p-5 text-center text-xs text-slate-500">
                    {t.sidebar.emptyArchived}
                  </div>
                ) : (
                  filteredArchivedSessions.map((item) => {
                    const selected = item.id === selectedTaskId && viewMode === 'chat';
                    return (
                      <div
                        key={item.id}
                        onClick={() => {
                          void selectTask(item.id);
                          setViewMode('chat');
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setContextMenu({
                            x: e.clientX,
                            y: e.clientY,
                            data: { kind: 'task', task: item }
                          });
                        }}
                        className={`group flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-2.5 py-2 transition ${
                          selected
                            ? 'border-sky-300/90 bg-white shadow-2xs'
                            : 'border-transparent bg-white/60 hover:border-slate-200/80 hover:bg-white'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-100/90 opacity-75">
                            <AgentBrandIcon agentId={item.activeAgentId} size={14} />
                          </span>
                          <div className="min-w-0">
                            <div className="truncate text-[13px] font-medium text-slate-700">
                              {item.title}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              {formatShortTime(item.updatedAt)}
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void api.updateTask(item.id, { archived: false });
                            }}
                            title={t.sidebar.restoreTask}
                            className="inline-flex items-center gap-1 rounded-md border border-emerald-200/90 bg-emerald-50/90 px-2 py-0.5 text-[10.5px] font-medium text-emerald-700 transition hover:bg-emerald-100"
                          >
                            <ArchiveRestore className="h-3 w-3" />
                            <span>{t.sidebar.restoreTask}</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => handleDelete(e, item.id)}
                            title={t.sidebar.deletePermanently}
                            className="rounded p-1 text-slate-400 transition hover:bg-rose-50 hover:text-rose-500"
                          >
                            <Trash2 strokeWidth={1.75} className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            ) : filteredSessions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200/80 bg-slate-50/40 p-5 text-center text-xs text-slate-500">
                <p className="font-medium text-slate-700">{t.sidebar.emptySessions}</p>
                <p className="mt-1 text-[11px] text-slate-400">{t.sidebar.emptySessionsHint}</p>
              </div>
            ) : (
              filteredSessions.map((item) => {
                const selected = item.id === selectedTaskId && viewMode === 'chat';
                const nodes = nodesByTask[item.id] ?? [];
                const cleanPreview = (raw?: string | null) =>
                  (raw ?? '')
                    .replace(/\uE200[\s\S]*?\uE201/g, '')
                    .replace(/\uE200cite[^\r\n]*/gi, '')
                    .replace(/[\uE200-\uE20F]/g, '')
                    .replace(
                      /<phasor-react(?:\s+emoji=["'][^"']*["'])?\s*(?:\/>|>[\s\S]*?<\/phasor-react>)/gi,
                      ''
                    )
                    .replace(/<phasor-silent\s*\/>/gi, '')
                    .replace(/\s+/g, ' ')
                    .trim();
                let previewText = '';
                for (let idx = nodes.length - 1; idx >= 0; idx -= 1) {
                  const n = nodes[idx];
                  if (n.type !== 'message' && n.type !== 'prompt') continue;
                  const cleaned = cleanPreview(n.content);
                  if (cleaned) {
                    previewText = cleaned;
                    break;
                  }
                }
                if (!previewText) {
                  previewText = item.description?.trim() || item.repoPath;
                }
                const isRunning =
                  item.status === 'running' ||
                  (runsByTask[item.id] ?? []).some((r) => r.status === 'running');
                const contextUsage = computeTaskContextUsage(
                  item,
                  runsByTask[item.id] ?? [],
                  settings.providers
                );

                return (
                  <motion.div
                    layout="position"
                    transition={applePanelSpring}
                    key={item.id}
                    onClick={() => {
                      void selectTask(item.id);
                      if (viewMode === 'canvas') {
                        addTaskToCanvas(item.id, undefined, true);
                      } else {
                        setViewMode('chat');
                      }
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setContextMenu({
                        x: e.clientX,
                        y: e.clientY,
                        data: { kind: 'task', task: item }
                      });
                    }}
                    className={`phasor-press group relative cursor-pointer rounded-xl px-2.5 py-2 transition-colors ${
                      isRunning
                        ? 'phasor-sidebar-running text-slate-950'
                        : selected
                          ? 'text-slate-950'
                          : 'text-slate-700 hover:bg-black/[0.035]'
                    }`}
                  >
                    {!isRunning && selected && (
                      <motion.span
                        layoutId={`${mobileDrawer ? 'mob-' : 'desk-'}sidebar-active-session`}
                        transition={silkSnappySpring}
                        className="pointer-events-none absolute inset-0 rounded-xl bg-white shadow-[0_1px_3px_rgba(15,23,42,0.06),0_6px_16px_-8px_rgba(15,23,42,0.08)] ring-[0.5px] ring-slate-900/[0.08]"
                      />
                    )}
                    <div className="relative z-10 flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        {item.groupConfig?.enabled && item.groupConfig.members.length > 0 ? (
                          <span className="relative inline-flex shrink-0">
                            <AgentGroupAvatar
                              members={item.groupConfig.members}
                              size="sm"
                              className={isRunning ? 'ring-1 ring-sky-400/60' : ''}
                            />
                            <span
                              className={`absolute -right-0.5 -bottom-0.5 h-2 w-2 rounded-full ring-1 ring-white ${
                                STATUS_DOT[item.status] ?? STATUS_DOT.todo
                              }`}
                            />
                          </span>
                        ) : (
                          <span
                            className={`relative flex h-5 w-5 shrink-0 items-center justify-center rounded-md ${
                              selected ? 'bg-slate-100' : 'bg-black/[0.04]'
                            } ${isRunning ? 'ring-1 ring-sky-400/50' : ''}`}
                          >
                            <AgentBrandIcon agentId={item.activeAgentId} size={14} />
                            <span
                              className={`absolute -right-0.5 -bottom-0.5 h-1.5 w-1.5 rounded-full ring-1 ring-white ${
                                STATUS_DOT[item.status] ?? STATUS_DOT.todo
                              }`}
                            />
                          </span>
                        )}
                        {renamingTaskId === item.id ? (
                          <input
                            autoFocus
                            value={renameDraft}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onBlur={() => void commitInlineRename(item)}
                            onKeyDown={(e) => {
                              if (
                                e.key === 'Enter' &&
                                !e.nativeEvent.isComposing &&
                                e.keyCode !== 229
                              ) {
                                e.preventDefault();
                                void commitInlineRename(item);
                              } else if (e.key === 'Escape') {
                                setRenamingTaskId(null);
                              }
                            }}
                            className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-1.5 py-0 text-[12px] font-medium text-slate-900 outline-none"
                          />
                        ) : (
                          <>
                            {item.pinned && <Pin className="h-2.5 w-2.5 shrink-0 text-slate-400" />}
                            <span
                              className={`truncate text-[13px] ${
                                selected
                                  ? 'font-semibold text-slate-950'
                                  : 'font-medium text-slate-700'
                              }`}
                            >
                              {item.title}
                            </span>
                            {item.groupConfig?.enabled && item.groupConfig.members.length > 0 && (
                              <span className="shrink-0 rounded bg-sky-50 px-1 py-0 text-[9.5px] font-semibold text-sky-700">
                                {item.groupConfig.members.length}
                              </span>
                            )}
                          </>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <div className="flex items-center gap-1 group-hover:hidden">
                          <ContextUsageRing usage={contextUsage} variant="sidebar" />
                          <span className="font-mono text-[10px] text-slate-400">
                            {formatShortTime(item.updatedAt)}
                          </span>
                        </div>
                        <div className="hidden items-center gap-0.5 group-hover:flex">
                          {item.kind === 'session' && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void promoteSessionToTask(item.id);
                              }}
                              title={t.sidebar.promoteToTask}
                              className="rounded p-0.5 text-slate-400 transition hover:bg-black/[0.06] hover:text-slate-800"
                            >
                              <ArrowUpRight strokeWidth={1.75} className="h-3 w-3" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={(e) => handleDelete(e, item.id)}
                            title={t.sidebar.deleteTask}
                            className="rounded p-0.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-500"
                          >
                            <Trash2 strokeWidth={1.75} className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                    <p className="relative z-10 mt-0.5 truncate pl-7 text-[11.5px] text-slate-400">
                      {previewText}
                    </p>
                  </motion.div>
                );
              })
            )}
          </div>

          {(archivedSessionSourceList.length > 0 || showArchivedSessions) && (
            <div className="border-t border-slate-200/70 px-3 py-2">
              <button
                type="button"
                onClick={() => setShowArchivedSessions((v) => !v)}
                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-[11.5px] font-medium transition ${
                  showArchivedSessions
                    ? 'bg-sky-50 text-sky-700 ring-1 ring-sky-200/80'
                    : 'text-slate-600 hover:bg-slate-200/60 hover:text-slate-900'
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  {showArchivedSessions ? (
                    <ArchiveRestore className="h-3.5 w-3.5 text-sky-600" />
                  ) : (
                    <Archive className="h-3.5 w-3.5 text-slate-500" />
                  )}
                  <span>
                    {showArchivedSessions ? t.sidebar.hideArchived : t.sidebar.showArchived}
                  </span>
                </span>
                <span
                  className={`rounded-full px-1.5 py-0 text-[10px] font-semibold ${
                    showArchivedSessions
                      ? 'bg-sky-100 text-sky-700'
                      : 'bg-slate-200/80 text-slate-600'
                  }`}
                >
                  {archivedSessionSourceList.length}
                </span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* MODE 3: TASKS (Minimal Porcelain 3-Level Tree) */}
      {sidebarTab === 'tasks' && (
        <div className="flex flex-1 flex-col overflow-hidden">
          <div className="space-y-2 px-2.5 pb-2">
            {/* Row 1: Unified Search + Tree/Flat Toggle + Quick Create */}
            <div className="flex items-center gap-1.5">
              <div className="relative min-w-0 flex-1">
                <Search
                  strokeWidth={1.75}
                  className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t.sidebar.searchPlaceholder}
                  className="w-full rounded-lg bg-black/[0.04] py-1.5 pr-2.5 pl-8 text-[12px] text-slate-800 outline-none transition placeholder:text-slate-400 focus:bg-white focus:ring-1 focus:ring-slate-900/15"
                />
              </div>
              <button
                type="button"
                onClick={() => setGroupByProject((v) => !v)}
                title={groupByProject ? t.sidebar.flatList : t.sidebar.groupByProject}
                className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition ${
                  groupByProject
                    ? 'bg-black/[0.06] text-slate-800'
                    : 'text-slate-400 hover:bg-black/[0.04] hover:text-slate-700'
                }`}
              >
                {groupByProject ? (
                  <FolderTree strokeWidth={1.75} className="h-3.5 w-3.5" />
                ) : (
                  <List strokeWidth={1.75} className="h-3.5 w-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                title={t.sidebar.newTask}
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--surface-card)] text-slate-800 shadow-2xs transition hover:border-[var(--phasor-accent-border)] hover:text-[var(--phasor-accent)] active:scale-95"
              >
                <Plus strokeWidth={2} className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Row 2: Borderless Minimal Status Filter Tabs */}
            <div className="flex items-center gap-0.5 overflow-x-auto text-[11.5px]">
              {TASK_FILTERS.map((st) => {
                const active = taskStatusFilter === st;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setTaskStatusFilter(st)}
                    className={`relative shrink-0 rounded-md px-2 py-0.5 transition ${
                      active
                        ? 'font-semibold text-slate-900'
                        : 'font-normal text-slate-400 hover:text-slate-700'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId={`${mobileDrawer ? 'mob-' : 'desk-'}sidebar-task-filter-pill`}
                        transition={silkSnappySpring}
                        className="absolute inset-0 rounded-md bg-slate-900/[0.065]"
                      />
                    )}
                    <span className="relative z-10">{t.sidebar.statusFilters[st]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex-1 space-y-2 overflow-y-auto px-2 py-2.5">
            {showArchived ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-1.5 rounded-lg bg-slate-200/55 px-2.5 py-1.5 text-[11px]">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                    <Archive className="h-3.5 w-3.5 text-amber-600" />
                    <span>
                      {t.sidebar.archivedViewTitle} ({filteredArchivedTasks.length})
                    </span>
                  </span>
                  {filteredArchivedTasks.length > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleRestoreAll(filteredArchivedTasks)}
                      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] font-medium text-emerald-700 transition hover:bg-emerald-50"
                    >
                      <ArchiveRestore className="h-3 w-3" />
                      <span>{t.sidebar.restoreAllArchived}</span>
                    </button>
                  )}
                </div>

                {filteredArchivedTasks.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200/80 bg-slate-50/40 p-5 text-center text-xs text-slate-500">
                    {t.sidebar.emptyArchived}
                  </div>
                ) : (
                  filteredArchivedTasks.map((task) => {
                    const selected = task.id === selectedTaskId;
                    return (
                      <div
                        key={task.id}
                        onClick={() => {
                          void selectTask(task.id);
                          if (viewMode === 'canvas') {
                            addTaskToCanvas(task.id, undefined, true);
                          }
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setContextMenu({
                            x: e.clientX,
                            y: e.clientY,
                            data: { kind: 'task', task }
                          });
                        }}
                        title={`${task.title}${task.branchName ? ` · ${task.branchName}` : ''}`}
                        className={`group flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-2.5 py-2 transition ${
                          selected
                            ? 'border-sky-300/90 bg-white shadow-2xs'
                            : 'border-transparent bg-white/60 hover:border-slate-200/80 hover:bg-white'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-100/90 opacity-75">
                            <AgentBrandIcon agentId={task.activeAgentId} size={14} />
                          </span>
                          <div className="min-w-0">
                            <div className="truncate text-[13px] font-medium text-slate-700">
                              {task.title}
                            </div>
                            <div className="flex items-center gap-1.5 truncate text-[10px] text-slate-400">
                              {task.branchName && (
                                <span className="truncate font-mono">{task.branchName}</span>
                              )}
                              <span className="shrink-0">{formatShortTime(task.updatedAt)}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void api.updateTask(task.id, { archived: false });
                            }}
                            title={t.sidebar.restoreTask}
                            className="inline-flex items-center gap-1 rounded-md border border-emerald-200/90 bg-emerald-50/90 px-2 py-0.5 text-[10.5px] font-medium text-emerald-700 transition hover:bg-emerald-100"
                          >
                            <ArchiveRestore className="h-3 w-3" />
                            <span>{t.sidebar.restoreTask}</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => handleDelete(e, task.id)}
                            title={t.sidebar.deletePermanently}
                            className="rounded p-1 text-slate-400 transition hover:bg-rose-50 hover:text-rose-500"
                          >
                            <Trash2 strokeWidth={1.75} className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            ) : filteredTasks.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200/80 bg-slate-50/40 p-5 text-center text-xs text-slate-500">
                {taskItems.length === 0 ? (
                  <>
                    <p className="font-medium text-slate-700">{t.sidebar.emptyTitle}</p>
                    <p className="mt-1 text-[11px] text-slate-400">
                      {t.sidebar.emptyHintPrefix}{' '}
                      <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                        Ctrl+K
                      </kbd>{' '}
                      {t.sidebar.emptyHintSuffix}
                    </p>
                  </>
                ) : (
                  <p>{t.sidebar.noMatch}</p>
                )}
              </div>
            ) : (
              (() => {
                const childrenByParent = new Map<string, Task[]>();
                const rootTasks: Task[] = [];
                const filteredIdSet = new Set(filteredTasks.map((item) => item.id));
                for (const task of filteredTasks) {
                  if (task.parentTaskId && filteredIdSet.has(task.parentTaskId)) {
                    const arr = childrenByParent.get(task.parentTaskId) ?? [];
                    arr.push(task);
                    childrenByParent.set(task.parentTaskId, arr);
                  } else {
                    rootTasks.push(task);
                  }
                }

                const renderSubTopicTag = (kind?: Task['subTopicKind']) => {
                  const label =
                    kind === 'fork'
                      ? t.sidebar.forkBadge
                      : kind === 'delegate'
                        ? t.sidebar.delegateBadge
                        : t.sidebar.subTopicBadge;
                  return (
                    <span className="shrink-0 text-[10px] font-normal text-slate-400">{label}</span>
                  );
                };

                const renderTaskRow = (task: Task, isChild = false) => {
                  const selected = task.id === selectedTaskId;
                  const onCanvas = viewMode === 'canvas' && onCanvasIds.has(task.id);
                  const hasApproval = approvals.some(
                    (a) => a.status === 'pending' && a.taskId === task.id
                  );
                  const checks = task.checklist ?? [];
                  const doneChecks = checks.filter((c) => c.done).length;
                  const children = !isChild ? (childrenByParent.get(task.id) ?? []) : [];
                  const topicCollapsed = Boolean(collapsedTopics[task.id]);
                  const isTaskRunning =
                    task.status === 'running' ||
                    (runsByTask[task.id] ?? []).some((r) => r.status === 'running');
                  const contextUsage = computeTaskContextUsage(
                    task,
                    runsByTask[task.id] ?? [],
                    settings.providers
                  );

                  return (
                    <div key={task.id} className="space-y-0.5">
                      <div
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData('application/phasor-task-id', task.id);
                          e.dataTransfer.effectAllowed = 'copyMove';
                        }}
                        onClick={() => {
                          void selectTask(task.id);
                          if (viewMode === 'canvas') {
                            addTaskToCanvas(task.id, undefined, true);
                          }
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setContextMenu({
                            x: e.clientX,
                            y: e.clientY,
                            data: { kind: 'task', task }
                          });
                        }}
                        title={`${task.title}${task.branchName ? ` · ${task.branchName}` : ''}`}
                        className={`group relative cursor-pointer rounded-xl transition-all ${
                          isChild ? 'px-2 py-1.5' : 'px-2.5 py-1.5'
                        } ${
                          isTaskRunning
                            ? 'phasor-sidebar-running text-slate-950'
                            : selected
                              ? 'bg-white text-slate-950 shadow-[0_1px_3px_rgba(15,23,42,0.06),0_6px_16px_-8px_rgba(15,23,42,0.08)] ring-[0.5px] ring-slate-900/[0.08]'
                              : 'text-slate-700 hover:bg-black/[0.035]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex min-w-0 items-center gap-1.5">
                            {isChild && (
                              <CornerDownRight
                                strokeWidth={1.75}
                                className="h-3 w-3 shrink-0 text-slate-400"
                              />
                            )}

                            {/* Agent Icon with Corner Status Micro-Dot */}
                            <span
                              className={`relative flex shrink-0 items-center justify-center rounded-md ${
                                isChild ? 'h-4.5 w-4.5 bg-black/[0.035]' : 'h-5 w-5 bg-black/[0.04]'
                              }`}
                            >
                              <AgentBrandIcon
                                agentId={task.activeAgentId}
                                size={isChild ? 12 : 14}
                              />
                              <span
                                className={`absolute -right-0.5 -bottom-0.5 h-1.5 w-1.5 rounded-full ring-1 ring-white ${
                                  STATUS_DOT[task.status] ?? STATUS_DOT.todo
                                }`}
                              />
                            </span>

                            {renamingTaskId === task.id ? (
                              <input
                                autoFocus
                                value={renameDraft}
                                onClick={(e) => e.stopPropagation()}
                                onChange={(e) => setRenameDraft(e.target.value)}
                                onBlur={() => void commitInlineRename(task)}
                                onKeyDown={(e) => {
                                  if (
                                    e.key === 'Enter' &&
                                    !e.nativeEvent.isComposing &&
                                    e.keyCode !== 229
                                  ) {
                                    e.preventDefault();
                                    void commitInlineRename(task);
                                  } else if (e.key === 'Escape') {
                                    setRenamingTaskId(null);
                                  }
                                }}
                                className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-1.5 py-0 text-[12px] font-medium text-slate-900 outline-none"
                              />
                            ) : (
                              <>
                                {task.pinned && (
                                  <Pin className="h-2.5 w-2.5 shrink-0 text-slate-400" />
                                )}
                                <span
                                  className={`truncate ${
                                    isChild ? 'text-[12.5px]' : 'text-[13px]'
                                  } ${
                                    selected
                                      ? 'font-semibold text-slate-950'
                                      : isChild
                                        ? 'font-normal text-slate-600'
                                        : 'font-medium text-slate-800'
                                  }`}
                                >
                                  {task.title}
                                </span>
                              </>
                            )}

                            {isChild && renderSubTopicTag(task.subTopicKind)}
                            {!isChild && children.length > 0 && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setCollapsedTopics((prev) => ({
                                    ...prev,
                                    [task.id]: !topicCollapsed
                                  }));
                                }}
                                title={
                                  topicCollapsed
                                    ? t.sidebar.expandSubTopics
                                    : t.sidebar.collapseSubTopics
                                }
                                className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-black/[0.045] px-1.5 py-0.5 font-mono text-[9.5px] font-medium text-slate-600 transition hover:bg-black/[0.08]"
                              >
                                <span>{children.length}</span>
                                <ChevronRight
                                  strokeWidth={2}
                                  className={`h-2.5 w-2.5 transition-transform duration-200 ${
                                    topicCollapsed ? '' : 'rotate-90'
                                  }`}
                                />
                              </button>
                            )}
                            {!isChild && checks.length > 0 && (
                              <span className="inline-flex shrink-0 items-center gap-0.5 text-[9.5px] text-slate-400">
                                <CheckSquare strokeWidth={1.6} className="h-2.5 w-2.5" />
                                {doneChecks}/{checks.length}
                              </span>
                            )}
                            {!isChild &&
                              (task.priority === 'urgent' || task.priority === 'high') && (
                                <span
                                  className={`shrink-0 text-[9px] font-semibold ${
                                    task.priority === 'urgent' ? 'text-rose-600' : 'text-amber-600'
                                  }`}
                                >
                                  {t.board.priorities[task.priority]}
                                </span>
                              )}
                            {onCanvas && (
                              <span
                                title={t.canvas.onCanvasBadge}
                                className="h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-400"
                              />
                            )}
                          </div>

                          <div className="flex shrink-0 items-center gap-1">
                            {hasApproval && (
                              <ShieldAlert
                                strokeWidth={1.75}
                                className="h-3.5 w-3.5 animate-pulse text-amber-500"
                              />
                            )}
                            <div className="flex items-center gap-0.5 group-hover:hidden">
                              <ContextUsageRing usage={contextUsage} variant="sidebar" />
                              <span className="text-[10px] text-slate-400">
                                {formatShortTime(task.updatedAt)}
                              </span>
                            </div>
                            <div className="hidden items-center gap-0.5 group-hover:flex">
                              {!isChild && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSubTopicParent(task);
                                  }}
                                  title={t.sidebar.newSubTopic}
                                  className="rounded p-0.5 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-800"
                                >
                                  <Plus strokeWidth={1.75} className="h-3.5 w-3.5" />
                                </button>
                              )}
                              {!isChild && children.length > 0 && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openTopicTreeOnCanvas(task.id);
                                  }}
                                  title={t.sidebar.openTreeOnCanvas}
                                  className="rounded p-0.5 text-slate-400 transition hover:bg-slate-200/70 hover:text-indigo-600"
                                >
                                  <LayoutGrid strokeWidth={1.75} className="h-3 w-3" />
                                </button>
                              )}
                              {isChild && (
                                <>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void mergeSubTopicToParent(task.id);
                                    }}
                                    title={t.sidebar.mergeToParent}
                                    className="rounded p-0.5 text-slate-400 transition hover:bg-emerald-50 hover:text-emerald-600"
                                  >
                                    <Merge strokeWidth={1.75} className="h-3 w-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void promoteSubTopic(task.id);
                                    }}
                                    title={t.sidebar.promoteSubTopic}
                                    className="rounded p-0.5 text-slate-400 transition hover:bg-violet-50 hover:text-violet-600"
                                  >
                                    <ArrowUpRight strokeWidth={1.75} className="h-3 w-3" />
                                  </button>
                                </>
                              )}
                              {task.archived && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void api.updateTask(task.id, { archived: false });
                                  }}
                                  title={t.sidebar.restoreTask}
                                  className="rounded p-0.5 text-slate-400 transition hover:bg-emerald-50 hover:text-emerald-600"
                                >
                                  <ArchiveRestore strokeWidth={1.75} className="h-3 w-3" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={(e) => handleDelete(e, task.id)}
                                title={t.sidebar.deleteTask}
                                className="rounded p-0.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-500"
                              >
                                <Trash2 strokeWidth={1.75} className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>

                      {!isChild && children.length > 0 && (
                        <SmoothCollapse open={!topicCollapsed} duration={0.17}>
                          <div className="ml-4 space-y-0.5 border-l border-black/[0.08] pt-0.5 pl-2">
                            {children.map((child) => renderTaskRow(child, true))}
                          </div>
                        </SmoothCollapse>
                      )}
                    </div>
                  );
                };

                if (!groupByProject) {
                  return rootTasks.map((task) => renderTaskRow(task, false));
                }

                const projectNameByPath = new Map<string, string>();
                for (const proj of settings.projects ?? []) {
                  projectNameByPath.set(proj.repoPath.replace(/\\/g, '/').toLowerCase(), proj.name);
                }
                const groups = new Map<
                  string,
                  { label: string; repoPath: string; items: Task[] }
                >();
                for (const task of rootTasks) {
                  const normPath = (task.repoPath || '').replace(/\\/g, '/').replace(/\/+$/, '');
                  const key = normPath.toLowerCase() || '__general__';
                  const existing = groups.get(key);
                  if (existing) {
                    existing.items.push(task);
                  } else {
                    const baseName =
                      normPath.split('/').filter(Boolean).pop() || t.sidebar.generalProject;
                    const label = projectNameByPath.get(key) ?? baseName;
                    groups.set(key, { label, repoPath: task.repoPath, items: [task] });
                  }
                }

                return [...groups.entries()].map(([key, group]) => {
                  const isProjCollapsed = Boolean(collapsedProjects[key]);
                  const hasRunningInGroup = group.items.some(
                    (item) =>
                      item.status === 'running' ||
                      (childrenByParent.get(item.id) ?? []).some((c) => c.status === 'running')
                  );
                  return (
                    <div key={key} className="mb-1.5 space-y-0.5">
                      <div
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setContextMenu({
                            x: e.clientX,
                            y: e.clientY,
                            data: {
                              kind: 'project',
                              key,
                              label: group.label,
                              repoPath: group.repoPath,
                              items: group.items
                            }
                          });
                        }}
                        className="group/proj flex items-center justify-between gap-1 rounded-lg px-2 py-1 text-[12.5px] font-medium text-slate-500 transition hover:bg-black/[0.035] hover:text-slate-900"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setCollapsedProjects((prev) => ({ ...prev, [key]: !isProjCollapsed }))
                          }
                          className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                        >
                          <ChevronRight
                            strokeWidth={1.75}
                            className={`h-3 w-3 shrink-0 text-slate-400 transition-transform duration-200 ${
                              isProjCollapsed ? '' : 'rotate-90'
                            }`}
                          />
                          {isProjCollapsed ? (
                            <Folder
                              strokeWidth={1.75}
                              className="h-3.5 w-3.5 shrink-0 text-slate-400"
                            />
                          ) : (
                            <FolderOpen
                              strokeWidth={1.75}
                              className="h-3.5 w-3.5 shrink-0 text-slate-500"
                            />
                          )}
                          <span className="truncate font-semibold tracking-tight text-slate-700">
                            {group.label}
                          </span>
                          <span className="shrink-0 font-mono text-[10.5px] font-normal text-slate-400">
                            {group.items.length}
                          </span>
                          {hasRunningInGroup && (
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-sky-500 animate-pulse" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowCreateModal(true, group.repoPath)}
                          title={t.sidebar.newTask}
                          className="rounded p-0.5 text-slate-400 opacity-0 transition hover:bg-black/[0.06] hover:text-slate-800 group-hover/proj:opacity-100"
                        >
                          <Plus strokeWidth={1.75} className="h-3 w-3" />
                        </button>
                      </div>
                      <SmoothCollapse open={!isProjCollapsed} duration={0.18}>
                        <div className="ml-2.5 space-y-0.5 border-l border-black/[0.07] pt-0.5 pl-2">
                          {group.items.map((task) => renderTaskRow(task, false))}
                        </div>
                      </SmoothCollapse>
                    </div>
                  );
                });
              })()
            )}
          </div>

          {(archivedTaskCount > 0 || showArchived) && (
            <div className="border-t border-slate-200/70 px-3 py-2">
              <button
                type="button"
                onClick={() => setShowArchived((v) => !v)}
                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-[11.5px] font-medium transition ${
                  showArchived
                    ? 'bg-sky-50 text-sky-700 ring-1 ring-sky-200/80'
                    : 'text-slate-600 hover:bg-slate-200/60 hover:text-slate-900'
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  {showArchived ? (
                    <ArchiveRestore className="h-3.5 w-3.5 text-sky-600" />
                  ) : (
                    <Archive className="h-3.5 w-3.5 text-slate-500" />
                  )}
                  <span>{showArchived ? t.sidebar.hideArchived : t.sidebar.showArchived}</span>
                </span>
                <span
                  className={`rounded-full px-1.5 py-0 text-[10px] font-semibold ${
                    showArchived ? 'bg-sky-100 text-sky-700' : 'bg-slate-200/80 text-slate-600'
                  }`}
                >
                  {archivedTaskCount}
                </span>
              </button>
            </div>
          )}
        </div>
      )}

      {milestoneSummary &&
        onOpenMilestones &&
        onOpenFeedback &&
        onOpenOnboarding &&
        onUpdateChecked && (
          <div className="flex shrink-0 items-center justify-between border-t border-black/[0.05] px-2.5 py-1.5">
            <PhasorMenuPopover
              milestoneSummary={milestoneSummary}
              updateAvailable={updateAvailable}
              onOpenMilestones={onOpenMilestones}
              onOpenSettings={() => openSettings()}
              onOpenFeedback={onOpenFeedback}
              onOpenOnboarding={onOpenOnboarding}
              onOpenMobileDownload={onOpenMobileDownload ?? (() => openSettings('channels'))}
              onUpdateChecked={onUpdateChecked}
            />
            <button
              type="button"
              onClick={onOpenMilestones}
              title={t.quickMenu.milestones}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-500 transition hover:bg-black/[0.045] hover:text-slate-800"
            >
              <span>{t.quickMenu.milestones}</span>
              <span className="rounded-full bg-black/[0.05] px-1.5 py-0 font-mono text-[10px] font-medium text-slate-600">
                {milestoneSummary.completedCount}/{milestoneSummary.totalCount}
              </span>
            </button>
          </div>
        )}

      <Suspense fallback={null}>
        <SidebarLazyEverMounted active={subTopicParent !== null}>
          <SubTopicCreateModal
            open={Boolean(subTopicParent)}
            parentTask={subTopicParent}
            onClose={() => setSubTopicParent(null)}
          />
        </SidebarLazyEverMounted>
        <SidebarLazyEverMounted active={showSessionFolderPicker}>
          <FolderPickerModal
            open={showSessionFolderPicker}
            initialPath={sessionRepo || undefined}
            onClose={() => setShowSessionFolderPicker(false)}
            onSelect={(pickedPath) => {
              setSessionRepo(pickedPath);
              setShowSessionFolderPicker(false);
            }}
          />
        </SidebarLazyEverMounted>
        {showTemplateGallery && (
          <BotTemplateGalleryModal
            onClose={() => setShowTemplateGallery(false)}
            onSelectTemplate={(tpl) => {
              setSelectedTemplate(tpl);
              setShowTemplateGallery(false);
              setShowCreateBotModal(true);
            }}
            onBlankBot={() => {
              setSelectedTemplate(null);
              setShowTemplateGallery(false);
              setShowCreateBotModal(true);
            }}
          />
        )}
        {showCreateBotModal && (
          <CreateBotModal
            initialTemplate={selectedTemplate}
            onClose={() => {
              setShowCreateBotModal(false);
              setSelectedTemplate(null);
            }}
          />
        )}
        {showCreateGroupModal && (
          <CreateBotGroupModal onClose={() => setShowCreateGroupModal(false)} />
        )}
      </Suspense>

      <ContextMenu
        open={Boolean(contextMenu)}
        x={contextMenu?.x ?? 0}
        y={contextMenu?.y ?? 0}
        onClose={() => setContextMenu(null)}
        minWidth={210}
        items={(() => {
          if (!contextMenu) return [] as ContextMenuEntry[];
          if (contextMenu.data.kind === 'project') {
            const proj = contextMenu.data;
            const isCollapsed = Boolean(collapsedProjects[proj.key]);
            return [
              { kind: 'label', label: proj.label },
              {
                id: 'proj-new-task',
                label: isZh ? '在此项目新建任务/会话' : 'New Task in Project',
                icon: <Plus className="h-3.5 w-3.5 text-sky-600" />,
                accent: 'sky',
                onSelect: () => setShowCreateModal(true, proj.repoPath)
              },
              {
                id: 'proj-tile-canvas',
                label: isZh
                  ? `平铺 ${proj.items.length} 个会话到空间画布`
                  : `Open ${proj.items.length} Sessions on Canvas`,
                icon: <LayoutGrid className="h-3.5 w-3.5 text-violet-600" />,
                disabled: proj.items.length === 0,
                onSelect: () => {
                  setViewMode('canvas');
                  proj.items.slice(0, 8).forEach((item, idx) => {
                    addTaskToCanvas(
                      item.id,
                      { x: 60 + (idx % 3) * 560, y: 60 + Math.floor(idx / 3) * 520 },
                      idx === 0
                    );
                  });
                }
              },
              { kind: 'separator' },
              {
                id: 'proj-open-ext',
                label: isZh ? '外部打开仓库' : 'Open Repo With',
                icon: <ExternalLink className="h-3.5 w-3.5 text-slate-500" />,
                disabled: !proj.repoPath,
                children: [
                  {
                    id: 'proj-exp',
                    label: isZh ? '资源管理器' : 'Explorer',
                    icon: <FolderOpen className="h-3.5 w-3.5 text-amber-600" />,
                    onSelect: () => void api.openLocalPath(proj.repoPath, 'explorer')
                  },
                  {
                    id: 'proj-vscode',
                    label: 'VS Code',
                    onSelect: () => void api.openLocalPath(proj.repoPath, 'vscode')
                  },
                  {
                    id: 'proj-cursor',
                    label: 'Cursor',
                    onSelect: () => void api.openLocalPath(proj.repoPath, 'cursor')
                  }
                ]
              },
              {
                id: 'proj-copy-path',
                label: isZh ? '复制仓库路径' : 'Copy Repo Path',
                icon: <Copy className="h-3.5 w-3.5 text-slate-500" />,
                disabled: !proj.repoPath,
                onSelect: () => void navigator.clipboard?.writeText(proj.repoPath)
              },
              {
                id: 'proj-toggle-collapse',
                label: isCollapsed
                  ? isZh
                    ? '展开项目分组'
                    : 'Expand Group'
                  : isZh
                    ? '折叠项目分组'
                    : 'Collapse Group',
                icon: <ChevronRight className="h-3.5 w-3.5 text-slate-500" />,
                onSelect: () =>
                  setCollapsedProjects((prev) => ({ ...prev, [proj.key]: !isCollapsed }))
              }
            ];
          }

          const target = contextMenu.data.task;
          const activeRun = (runsByTask[target.id] ?? []).find((r) => r.status === 'running');
          const workDir = target.worktreePath || target.repoPath;

          // Dedicated context menu for Multi-Agent Group Chats
          if (target.groupConfig?.enabled) {
            const grpCfg = target.groupConfig;
            const curRoundMode = grpCfg.roundMode ?? 'parallel_burst';
            const curBanterMode = grpCfg.banterMode ?? 'smart_pick';
            const exportGroupMarkdown = () => {
              const nodes = nodesByTask[target.id] ?? [];
              const md = [
                `# ${target.title}`,
                `- ${isZh ? '群成员' : 'Members'}: ${grpCfg.members.map((m) => `${m.name} (@${m.handle})`).join('、')}`,
                `- ${isZh ? '工作区' : 'Repo'}: ${target.repoPath}`,
                '',
                ...nodes
                  .filter((n) => n.type === 'prompt' || n.type === 'message')
                  .map((n) => {
                    const speaker =
                      n.type === 'prompt'
                        ? isZh
                          ? '用户'
                          : 'User'
                        : typeof n.meta?.groupMemberName === 'string' && n.meta.groupMemberName
                          ? n.meta.groupMemberName
                          : n.agentId;
                    return `## ${speaker}\n\n${n.content}\n`;
                  })
              ].join('\n');
              const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `${target.title.replace(/[^a-zA-Z0-9\u4e00-\u9fa5_-]+/g, '_') || 'group-chat'}.md`;
              a.click();
              URL.revokeObjectURL(url);
            };

            return [
              {
                kind: 'label',
                label: isZh
                  ? `Agent 群聊 · ${grpCfg.members.length} 位成员`
                  : `Agent Group · ${grpCfg.members.length} members`
              },
              {
                id: 'grp-continue',
                label: t.botFleet.group.continueRound,
                icon: <MessageCircle className="h-3.5 w-3.5 text-sky-600" />,
                accent: 'sky',
                onSelect: () => {
                  void selectTask(target.id);
                  setViewMode('chat');
                  void continueAgentGroupRound(target.id);
                }
              },
              ...(activeRun
                ? [
                    {
                      id: 'grp-stop',
                      label: t.botFleet.group.stopAll,
                      icon: <Square className="h-3 w-3 fill-rose-500 text-rose-500" />,
                      danger: true,
                      onSelect: () => void stopAgentGroupRound(target.id)
                    }
                  ]
                : []),
              {
                id: 'grp-rhythm-sub',
                label: isZh ? '切换发言节奏' : 'Speaking Rhythm',
                icon: <Users className="h-3.5 w-3.5 text-slate-500" />,
                children: [
                  {
                    id: 'grp-mode-parallel',
                    label: t.botFleet.group.roundModeParallel,
                    active: curRoundMode === 'parallel_burst',
                    onSelect: () =>
                      void api.updateTask(target.id, {
                        groupConfig: { ...grpCfg, roundMode: 'parallel_burst' }
                      })
                  },
                  {
                    id: 'grp-mode-rolling',
                    label: t.botFleet.group.roundModeRolling,
                    active: curRoundMode === 'rolling_roundtable',
                    onSelect: () =>
                      void api.updateTask(target.id, {
                        groupConfig: { ...grpCfg, roundMode: 'rolling_roundtable' }
                      })
                  }
                ]
              },
              {
                id: 'grp-banter-sub',
                label: isZh ? '切换 @ 后闲聊' : 'Ambient Banter',
                icon: <Sparkles className="h-3.5 w-3.5 text-violet-500" />,
                children: [
                  {
                    id: 'grp-banter-smart',
                    label: t.botFleet.group.banterModeSmart,
                    active: curBanterMode === 'smart_pick',
                    onSelect: () =>
                      void api.updateTask(target.id, {
                        groupConfig: { ...grpCfg, banterMode: 'smart_pick' }
                      })
                  },
                  {
                    id: 'grp-banter-all',
                    label: t.botFleet.group.banterModeAll,
                    active: curBanterMode === 'all_chime_in',
                    onSelect: () =>
                      void api.updateTask(target.id, {
                        groupConfig: { ...grpCfg, banterMode: 'all_chime_in' }
                      })
                  },
                  {
                    id: 'grp-banter-off',
                    label: t.botFleet.group.banterModeOff,
                    active: curBanterMode === 'off',
                    onSelect: () =>
                      void api.updateTask(target.id, {
                        groupConfig: { ...grpCfg, banterMode: 'off' }
                      })
                  }
                ]
              },
              { kind: 'separator' },
              {
                id: 'grp-open-canvas',
                label: onCanvasIds.has(target.id)
                  ? isZh
                    ? '在空间画布中定位'
                    : 'Focus on Spatial Canvas'
                  : isZh
                    ? '在空间画布中打开'
                    : 'Open on Spatial Canvas',
                icon: <LayoutGrid className="h-3.5 w-3.5 text-sky-600" />,
                onSelect: () => {
                  setViewMode('canvas');
                  addTaskToCanvas(target.id, undefined, true);
                }
              },
              {
                id: 'grp-export-md',
                label: isZh ? '导出群聊纪要 (.md)' : 'Export Group Transcript (.md)',
                icon: <Download className="h-3.5 w-3.5 text-emerald-600" />,
                onSelect: exportGroupMarkdown
              },
              {
                id: 'grp-copy-path',
                label: isZh ? '复制工作区路径' : 'Copy Workspace Path',
                icon: <Copy className="h-3.5 w-3.5 text-slate-500" />,
                disabled: !workDir,
                onSelect: () => void navigator.clipboard?.writeText(workDir)
              },
              { kind: 'separator' },
              {
                id: 'grp-pin',
                label: target.pinned
                  ? isZh
                    ? '取消置顶群聊'
                    : 'Unpin Group'
                  : isZh
                    ? '置顶群聊'
                    : 'Pin Group',
                icon: target.pinned ? (
                  <PinOff className="h-3.5 w-3.5 text-sky-500" />
                ) : (
                  <Pin className="h-3.5 w-3.5 text-sky-500" />
                ),
                onSelect: () => void api.updateTask(target.id, { pinned: !target.pinned })
              },
              {
                id: 'grp-rename',
                label: isZh ? '修改群名称' : 'Rename Group',
                icon: <Pencil className="h-3.5 w-3.5 text-slate-500" />,
                onSelect: () => {
                  setRenamingTaskId(target.id);
                  setRenameDraft(target.title);
                }
              },
              {
                id: 'grp-archive',
                label: target.archived
                  ? isZh
                    ? '取消归档群聊'
                    : 'Restore Group'
                  : isZh
                    ? '归档群聊'
                    : 'Archive Group',
                icon: target.archived ? (
                  <ArchiveRestore className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Archive className="h-3.5 w-3.5 text-slate-500" />
                ),
                onSelect: () => void api.updateTask(target.id, { archived: !target.archived })
              },
              { kind: 'separator' },
              {
                id: 'grp-delete',
                label: isZh ? '解散并删除群聊' : 'Delete Group Chat',
                icon: <Trash2 className="h-3.5 w-3.5" />,
                danger: true,
                onSelect: () => requestDeleteTask(target.id)
              }
            ];
          }
          const statusOptions: Array<{ id: TaskStatus; label: string }> = [
            { id: 'todo', label: isZh ? '待开始 (Todo)' : 'Todo' },
            { id: 'planning', label: isZh ? '规划中 (Planning)' : 'Planning' },
            { id: 'running', label: isZh ? '执行中 (Running)' : 'Running' },
            { id: 'review', label: isZh ? '待验收 (Review)' : 'Review' },
            { id: 'done', label: isZh ? '已完成 (Done)' : 'Done' }
          ];
          const items: ContextMenuEntry[] = [
            ...(!target.parentTaskId
              ? [
                  {
                    id: 'task-new-subtopic',
                    label: isZh ? '新建子主题' : 'New Sub-Topic',
                    icon: <CornerDownRight className="h-3.5 w-3.5 text-violet-600" />,
                    accent: 'violet' as const,
                    onSelect: () => setSubTopicParent(target)
                  }
                ]
              : [
                  {
                    id: 'task-merge-parent',
                    label: isZh ? '合并回父主题' : 'Merge to Parent',
                    icon: <Merge className="h-3.5 w-3.5 text-emerald-600" />,
                    accent: 'emerald' as const,
                    onSelect: () => void mergeSubTopicToParent(target.id)
                  },
                  {
                    id: 'task-promote-subtopic',
                    label: isZh ? '提升为独立主任务' : 'Promote to Top-Level Task',
                    icon: <ArrowUpRight className="h-3.5 w-3.5 text-sky-600" />,
                    onSelect: () => void promoteSubTopic(target.id)
                  }
                ]),
            {
              id: 'task-open-canvas',
              label: onCanvasIds.has(target.id)
                ? isZh
                  ? '在空间画布中定位'
                  : 'Focus on Spatial Canvas'
                : isZh
                  ? '在空间画布中打开'
                  : 'Open on Spatial Canvas',
              icon: <LayoutGrid className="h-3.5 w-3.5 text-sky-600" />,
              onSelect: () => {
                setViewMode('canvas');
                addTaskToCanvas(target.id, undefined, true);
              }
            },
            ...(activeRun
              ? [
                  {
                    id: 'task-stop-run',
                    label: isZh ? '停止当前运行' : 'Stop Active Run',
                    icon: <Square className="h-3 w-3 fill-rose-500 text-rose-500" />,
                    danger: true,
                    onSelect: () => void stopRun(activeRun.id)
                  }
                ]
              : []),
            { kind: 'separator' },
            {
              id: 'task-status-sub',
              label: isZh ? '切换任务状态' : 'Move Status',
              icon: <ClipboardList className="h-3.5 w-3.5 text-slate-500" />,
              children: statusOptions.map((st) => ({
                id: `st-${st.id}`,
                label: st.label,
                active: target.status === st.id,
                onSelect: () => void api.updateTask(target.id, { status: st.id })
              }))
            },
            {
              id: 'task-open-ext',
              label: isZh ? '外部工具 / 终端' : 'Open Worktree / Terminal',
              icon: <ExternalLink className="h-3.5 w-3.5 text-slate-500" />,
              children: [
                {
                  id: 't-term',
                  label: isZh ? '在内置终端打开' : 'Open Built-in Terminal',
                  icon: <Terminal className="h-3.5 w-3.5 text-sky-600" />,
                  onSelect: () => {
                    void selectTask(target.id);
                    setShowTerminal(true);
                  }
                },
                {
                  id: 't-exp',
                  label: isZh ? '在资源管理器中打开' : 'Reveal in Explorer',
                  icon: <FolderOpen className="h-3.5 w-3.5 text-amber-600" />,
                  disabled: !workDir,
                  onSelect: () => void api.openLocalPath(workDir, 'explorer')
                },
                {
                  id: 't-vs',
                  label: 'VS Code',
                  disabled: !workDir,
                  onSelect: () => void api.openLocalPath(workDir, 'vscode')
                },
                {
                  id: 't-cur',
                  label: 'Cursor',
                  disabled: !workDir,
                  onSelect: () => void api.openLocalPath(workDir, 'cursor')
                }
              ]
            },
            {
              id: 'task-copy-sub',
              label: isZh ? '复制与导出' : 'Copy & Export',
              icon: <Copy className="h-3.5 w-3.5 text-slate-500" />,
              children: [
                {
                  id: 'c-worktree',
                  label: isZh ? '复制工作区路径' : 'Copy Worktree Path',
                  disabled: !workDir,
                  onSelect: () => void navigator.clipboard?.writeText(workDir)
                },
                ...(target.branchName
                  ? [
                      {
                        id: 'c-branch',
                        label: isZh ? '复制分支名' : 'Copy Branch Name',
                        hint: target.branchName,
                        icon: <GitBranch className="h-3.5 w-3.5 text-slate-500" />,
                        onSelect: () => void navigator.clipboard?.writeText(target.branchName ?? '')
                      }
                    ]
                  : []),
                {
                  id: 'c-export-md',
                  label: isZh ? '导出对话为 Markdown' : 'Export Conversation (.md)',
                  icon: <Download className="h-3.5 w-3.5 text-emerald-600" />,
                  onSelect: () => {
                    const nodes = nodesByTask[target.id] ?? [];
                    const md = [
                      `# ${target.title}`,
                      `- Repo: ${target.repoPath}`,
                      target.branchName ? `- Branch: ${target.branchName}` : '',
                      '',
                      ...nodes
                        .filter((n) => n.type === 'prompt' || n.type === 'message')
                        .map(
                          (n) => `## ${n.type === 'prompt' ? 'User' : n.agentId}\n\n${n.content}\n`
                        )
                    ]
                      .filter(Boolean)
                      .join('\n');
                    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `${target.title.replace(/[^a-zA-Z0-9\u4e00-\u9fa5_-]+/g, '_') || 'session'}.md`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }
                }
              ]
            },
            { kind: 'separator' },
            {
              id: 'task-pin',
              label: target.pinned ? (isZh ? '取消置顶' : 'Unpin') : isZh ? '置顶' : 'Pin',
              icon: target.pinned ? (
                <PinOff className="h-3.5 w-3.5 text-sky-500" />
              ) : (
                <Pin className="h-3.5 w-3.5 text-sky-500" />
              ),
              onSelect: () => void api.updateTask(target.id, { pinned: !target.pinned })
            },
            {
              id: 'task-rename',
              label: isZh ? '重命名' : 'Rename',
              icon: <Pencil className="h-3.5 w-3.5 text-slate-500" />,
              onSelect: () => {
                setRenameDraft(target.title);
                setRenamingTaskId(target.id);
              }
            },
            {
              id: 'task-archive',
              label: target.archived
                ? isZh
                  ? '取消归档'
                  : 'Unarchive'
                : isZh
                  ? '归档'
                  : 'Archive',
              icon: target.archived ? (
                <ArchiveRestore className="h-3.5 w-3.5 text-sky-600" />
              ) : (
                <Archive className="h-3.5 w-3.5 text-slate-500" />
              ),
              onSelect: () => void api.updateTask(target.id, { archived: !target.archived })
            },
            { kind: 'separator' },
            {
              id: 'task-delete',
              label: isZh ? '删除' : 'Delete',
              icon: <Trash2 className="h-3.5 w-3.5" />,
              danger: true,
              onSelect: () => requestDeleteTask(target.id)
            }
          ];
          return items;
        })()}
      />
    </aside>
  );
}
