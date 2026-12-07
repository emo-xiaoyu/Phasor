import type { Task, TaskStatus } from '@phasor/protocol';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowUpRight,
  Bot,
  Brain,
  CheckSquare,
  ClipboardList,
  GitBranch,
  Layers,
  MessageSquare,
  Plus,
  Power,
  Radar,
  Search,
  Settings2,
  ShieldAlert,
  Sparkles,
  Trash2,
  Users,
  Workflow
} from 'lucide-react';
import { useState } from 'react';
import { api } from '../api';
import { useI18n } from '../i18n';
import { type BotSectionTab, type SidebarTab, usePhasorStore } from '../store';
import { AgentBrandIcon } from './AgentBrandIcon';
import { BotAvatarBadge, BotGroupAvatar } from './BotAvatarBadge';
import { BotTemplateGalleryModal, CreateBotGroupModal, CreateBotModal } from './BotModals';
import type { BotTemplateSpec } from './bot-catalog';
import { FluidPillBar } from './FluidPillBar';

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

export function Sidebar() {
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
    approvals,
    canvasItems,
    setSidebarTab,
    setBotDockTab,
    selectBotTarget,
    setViewMode,
    selectTask,
    createQuickSession,
    promoteSessionToTask,
    addTaskToCanvas,
    setShowCreateModal,
    toggleBot,
    generateBotBriefing,
    runBotPatrol,
    openSettings
  } = usePhasorStore();
  const { t } = useI18n();

  const [query, setQuery] = useState('');
  const [taskStatusFilter, setTaskStatusFilter] = useState<TaskFilterStatus>('all');
  const [showArchived, setShowArchived] = useState(false);
  const [sessionScope, setSessionScope] = useState<'sessions' | 'all'>('sessions');
  const [sessionRepo, setSessionRepo] = useState('');
  const [creatingSession, setCreatingSession] = useState(false);
  const [showCreateBotModal, setShowCreateBotModal] = useState(false);
  const [showTemplateGallery, setShowTemplateGallery] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState<BotTemplateSpec | null>(null);
  const [showCreateGroupModal, setShowCreateGroupModal] = useState(false);

  const onCanvasIds = new Set(canvasItems.map((item) => item.taskId));
  const standaloneSessions = tasks.filter((item) => !item.archived && item.kind === 'session');
  const taskItems = tasks.filter((item) => (item.kind ?? 'task') === 'task');
  const archivedTaskCount = taskItems.filter((item) => item.archived).length;
  const activeTaskCount = taskItems.length - archivedTaskCount;
  const alertCount = botState.status.activeAlertsCount;

  const effectiveSessionScope =
    standaloneSessions.length === 0 && sessionScope === 'sessions' ? 'all' : sessionScope;

  const sessionSourceList =
    effectiveSessionScope === 'sessions'
      ? standaloneSessions
      : tasks.filter((item) => !item.archived);

  const filteredSessions = sessionSourceList.filter((item) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      item.title.toLowerCase().includes(q) ||
      item.activeAgentId.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q)
    );
  });

  const filteredTasks = taskItems.filter((task) => {
    if (!showArchived && task.archived) return false;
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
  });

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    await api.deleteTask(id);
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

  const botChannels: Array<{
    id: BotSectionTab;
    icon: typeof Sparkles;
    color: string;
    badge?: number;
  }> = [
    { id: 'chat', icon: Sparkles, color: 'text-sky-600' },
    {
      id: 'alerts',
      icon: AlertTriangle,
      color: 'text-amber-600',
      badge: botState.messages.filter((m) => m.role === 'alert').length
    },
    {
      id: 'briefings',
      icon: ClipboardList,
      color: 'text-emerald-600',
      badge: botState.messages.filter((m) => m.role === 'briefing').length
    },
    {
      id: 'playbooks',
      icon: Workflow,
      color: 'text-violet-600',
      badge: botState.playbooks.length
    },
    {
      id: 'memories',
      icon: Brain,
      color: 'text-indigo-600',
      badge: botState.memories.length
    }
  ];

  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-slate-200/80 bg-white/85 backdrop-blur-xl xl:w-72">
      {/* 3-Mode Top Switcher: Bot | 会话 | 任务 */}
      <div className="border-b border-slate-200/70 p-2.5">
        <FluidPillBar<SidebarTab>
          value={sidebarTab}
          onChange={(tab) => setSidebarTab(tab)}
          className="grid w-full grid-cols-3"
          buttonClassName="justify-center px-1.5 py-1.5 text-[11px]"
          options={[
            {
              id: 'bot',
              label: (
                <span className="inline-flex items-center gap-1">
                  <span className="relative flex items-center">
                    <Bot className={`h-3.5 w-3.5 ${botState.status.enabled ? 'text-emerald-600' : ''}`} />
                    {botState.status.enabled && (
                      <span className="absolute -top-0.5 -right-0.5 h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                    )}
                  </span>
                  <span>{t.sidebar.tabs.bot}</span>
                </span>
              ),
              badge:
                alertCount > 0 ? (
                  <span className="rounded-full bg-amber-500 px-1 text-[9px] font-bold text-white">
                    {alertCount}
                  </span>
                ) : undefined
            },
            {
              id: 'sessions',
              label: (
                <span className="inline-flex items-center gap-1">
                  <MessageSquare className="h-3.5 w-3.5" />
                  <span>{t.sidebar.tabs.sessions}</span>
                </span>
              ),
              badge:
                standaloneSessions.length > 0 ? (
                  <span className="rounded-full bg-slate-200/80 px-1 text-[9px] font-semibold text-slate-600">
                    {standaloneSessions.length}
                  </span>
                ) : undefined
            },
            {
              id: 'tasks',
              label: (
                <span className="inline-flex items-center gap-1">
                  <Layers className="h-3.5 w-3.5" />
                  <span>{t.sidebar.tabs.tasks}</span>
                </span>
              ),
              badge:
                activeTaskCount > 0 ? (
                  <span className="rounded-full bg-slate-200/80 px-1 text-[9px] font-semibold text-slate-600">
                    {activeTaskCount}
                  </span>
                ) : undefined
            }
          ]}
        />
      </div>

      {/* MODE 1: BOT */}
      {sidebarTab === 'bot' && (
        <div className="flex flex-1 flex-col overflow-hidden">
          <div className="space-y-2.5 border-b border-slate-200/70 p-3">
            <div className="rounded-2xl border border-slate-200/90 bg-slate-50/70 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <div
                    className={`relative flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${
                      botState.status.enabled
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-600'
                        : 'border-slate-200 bg-white text-slate-400'
                    }`}
                  >
                    <Bot className="h-4 w-4" />
                    {botState.status.enabled && (
                      <span className="absolute -top-0.5 -right-0.5 h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold text-slate-900">
                      {settings.bot.name || 'Phasor Bot'}
                    </div>
                    <div className="truncate text-[10px] text-slate-500">
                      {botState.status.enabled
                        ? t.settings.botTab.onlineBadge
                        : t.settings.botTab.offlineBadge}{' '}
                      · {settings.bot.agentId}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void toggleBot(!botState.status.enabled)}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-semibold transition ${
                    botState.status.enabled
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                      : 'border-sky-300 bg-sky-600 text-white hover:bg-sky-700'
                  }`}
                >
                  <Power className="h-3 w-3" />
                  {botState.status.enabled ? t.botDock.disableBtn : t.botDock.enableBtn}
                </button>
              </div>

              <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setBotDockTab('briefings');
                    setViewMode('chat');
                    void generateBotBriefing();
                  }}
                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white py-1 text-[10px] font-medium text-slate-700 hover:border-sky-300 hover:text-sky-700"
                >
                  <ClipboardList className="h-3 w-3 text-emerald-600" />
                  {t.botDock.briefingBtn}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBotDockTab('alerts');
                    setViewMode('chat');
                    void runBotPatrol();
                  }}
                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white py-1 text-[10px] font-medium text-slate-700 hover:border-sky-300 hover:text-sky-700"
                >
                  <Radar className="h-3 w-3 text-sky-600" />
                  {t.botDock.patrolBtn}
                </button>
              </div>
            </div>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto p-2.5">
            {/* Multi-Bot & Group Chat List */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between px-1">
                <span className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                  {t.botFleet.sectionTitle}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setShowTemplateGallery(true)}
                    title="Bot 模板"
                    className="inline-flex items-center gap-0.5 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 hover:border-sky-300 hover:text-sky-700"
                  >
                    <Sparkles className="h-3 w-3 text-amber-500" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCreateGroupModal(true)}
                    title={t.botFleet.newGroup}
                    className="inline-flex items-center gap-0.5 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 hover:border-sky-300 hover:text-sky-700"
                  >
                    <Users className="h-3 w-3" />
                    <span>+</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTemplate(null);
                      setShowCreateBotModal(true);
                    }}
                    title={t.botFleet.newBot}
                    className="inline-flex items-center gap-0.5 rounded-md bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-slate-800"
                  >
                    <Plus className="h-3 w-3" />
                    <span>Bot</span>
                  </button>
                </div>
              </div>

              {/* Group Rooms */}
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
                  return (
                    <button
                      key={group.id}
                      type="button"
                      onClick={() => {
                        setBotDockTab('chat');
                        selectBotTarget({ kind: 'group', id: group.id });
                      }}
                      className={`flex w-full items-center gap-2.5 rounded-xl border p-2 text-left transition ${
                        active
                          ? 'border-sky-300 bg-sky-50/80 shadow-xs'
                          : 'border-transparent bg-white hover:border-slate-200 hover:bg-slate-50/70'
                      }`}
                    >
                      <BotGroupAvatar members={members} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate text-xs font-bold text-slate-900">{group.name}</span>
                          {working > 0 && (
                            <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-amber-400" />
                          )}
                        </div>
                        <div className="truncate text-[10px] text-slate-400">
                          {members.map((m) => m.name).join(', ')}
                        </div>
                      </div>
                    </button>
                  );
                })}

              {/* Individual Bots */}
              {botState.profiles
                .filter((b) => !b.archived)
                .map((bot) => {
                  const isBusy = (botState.status.busyBotIds ?? []).includes(bot.id);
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
                      className={`flex w-full items-center gap-2.5 rounded-xl border p-2 text-left transition ${
                        active
                          ? 'border-sky-300 bg-sky-50/80 shadow-xs'
                          : 'border-transparent bg-white hover:border-slate-200 hover:bg-slate-50/70'
                      }`}
                    >
                      <BotAvatarBadge bot={bot} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate text-xs font-bold text-slate-900">{bot.name}</span>
                          {isBusy ? (
                            <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-sky-500" />
                          ) : bot.bootstrapState === 'failed' ? (
                            <span className="text-[9px] font-semibold text-rose-500">{t.botFleet.failed}</span>
                          ) : null}
                        </div>
                        <div className="truncate text-[10px] text-slate-400">
                          {isBusy
                            ? t.botFleet.replying
                            : `${t.botFleet.mainChat} · ${bot.agentId}`}
                        </div>
                      </div>
                    </button>
                  );
                })}
            </div>

            <div className="border-t border-slate-200/70 pt-2">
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
                      className={`mb-1 flex w-full items-start justify-between gap-2 rounded-xl border p-2.5 text-left transition ${
                    active
                      ? 'border-sky-300 bg-white shadow-[0_2px_12px_-3px_rgba(14,165,233,0.18)] ring-1 ring-sky-500/15'
                      : 'border-transparent hover:border-slate-200/80 hover:bg-white/90'
                  }`}
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100/80">
                      <Icon className={`h-3.5 w-3.5 ${ch.color}`} />
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-slate-900">
                        {t.sidebar.botChannels[ch.id]}
                      </div>
                      <div className="mt-0.5 truncate text-[10px] text-slate-500">
                        {t.sidebar.botDesc[ch.id]}
                      </div>
                    </div>
                  </div>
                  {typeof ch.badge === 'number' && ch.badge > 0 && (
                    <span className="shrink-0 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                      {ch.badge}
                    </span>
                  )}
                </button>
              );
            })}
            </div>
          </div>

          <div className="border-t border-slate-200/70 p-2.5">
            <button
              type="button"
              onClick={() => openSettings('bot')}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white py-2 text-[11px] font-medium text-slate-700 transition hover:border-sky-300 hover:text-sky-700"
            >
              <Settings2 className="h-3.5 w-3.5 text-slate-500" />
              {t.sidebar.botConfigBtn}
            </button>
          </div>
        </div>
      )}

      {/* MODE 2: SESSIONS */}
      {sidebarTab === 'sessions' && (
        <div className="flex flex-1 flex-col overflow-hidden">
          <div className="space-y-2 border-b border-slate-200/70 p-3">
            <div className="flex items-center gap-1.5">
              {settings.projects.length > 0 && (
                <select
                  value={sessionRepo}
                  onChange={(e) => setSessionRepo(e.target.value)}
                  className="min-w-0 flex-1 truncate rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] text-slate-700 outline-none focus:border-sky-400"
                >
                  <option value="">{settings.projects[0]?.name || 'Workspace'}</option>
                  {settings.projects.map((p) => (
                    <option key={p.id} value={p.repoPath}>
                      {p.name}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                disabled={creatingSession}
                onClick={() => void handleNewSession()}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white shadow-xs transition hover:bg-slate-800 active:scale-[0.97] disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                {t.sidebar.newSession}
              </button>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t.sidebar.searchSessions}
                className="w-full rounded-lg border border-slate-200/90 bg-slate-50/80 py-1.5 pr-2.5 pl-8 text-xs text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-sky-400 focus:bg-white focus:ring-2 focus:ring-sky-500/10"
              />
            </div>

            <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-0.5 text-[10px]">
              <button
                type="button"
                onClick={() => setSessionScope('sessions')}
                className={`rounded-md py-1 font-medium transition ${
                  effectiveSessionScope === 'sessions'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {t.sidebar.sessionScopeOnly} ({standaloneSessions.length})
              </button>
              <button
                type="button"
                onClick={() => setSessionScope('all')}
                className={`rounded-md py-1 font-medium transition ${
                  effectiveSessionScope === 'all'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {t.sidebar.sessionScopeAll} ({tasks.filter((x) => !x.archived).length})
              </button>
            </div>
          </div>

          <div className="flex-1 space-y-1.5 overflow-y-auto p-2.5">
            {filteredSessions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-5 text-center text-xs text-slate-500">
                <p className="font-medium text-slate-700">{t.sidebar.emptySessions}</p>
                <p className="mt-1 text-[11px] text-slate-400">{t.sidebar.emptySessionsHint}</p>
              </div>
            ) : (
              filteredSessions.map((item) => {
                const selected = item.id === selectedTaskId && viewMode === 'chat';
                const nodes = nodesByTask[item.id] ?? [];
                const lastNode = nodes[nodes.length - 1];
                const previewText =
                  lastNode?.content?.replace(/\s+/g, ' ').trim() ||
                  item.description?.trim() ||
                  item.repoPath;
                const isRunning = item.status === 'running';

                return (
                  <div
                    key={item.id}
                    onClick={() => {
                      void selectTask(item.id);
                      setViewMode('chat');
                    }}
                    className={`group cursor-pointer rounded-xl border p-2.5 transition-all ${
                      selected
                        ? 'border-sky-300 bg-white shadow-[0_2px_12px_-3px_rgba(14,165,233,0.18)] ring-1 ring-sky-500/15'
                        : 'border-transparent bg-transparent hover:border-slate-200/80 hover:bg-white/90'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className={`relative flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-slate-200/80 bg-slate-50 ${
                            isRunning ? 'ring-2 ring-sky-400/50' : ''
                          }`}
                        >
                          <AgentBrandIcon agentId={item.activeAgentId} size={13} />
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`truncate text-xs font-semibold ${
                                selected ? 'text-slate-950' : 'text-slate-800'
                              }`}
                            >
                              {item.title}
                            </span>
                            {item.kind === 'session' && (
                              <span className="shrink-0 rounded bg-sky-50 px-1 py-0 text-[9px] font-medium text-sky-700">
                                {t.sidebar.sessionBadge}
                              </span>
                            )}
                          </div>
                          <div className="truncate text-[10px] text-slate-400">
                            {item.activeAgentId} · {formatShortTime(item.updatedAt)}
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-0.5">
                        {item.kind === 'session' && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void promoteSessionToTask(item.id);
                            }}
                            title={t.sidebar.promoteToTask}
                            className="rounded p-1 text-slate-400 opacity-0 transition hover:bg-violet-50 hover:text-violet-600 group-hover:opacity-100"
                          >
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => void handleDelete(e, item.id)}
                          title={t.sidebar.deleteTask}
                          className="rounded p-1 text-slate-400 opacity-0 transition hover:bg-rose-50 hover:text-rose-500 group-hover:opacity-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <p className="mt-1.5 truncate text-[11px] text-slate-500">{previewText}</p>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* MODE 3: TASKS */}
      {sidebarTab === 'tasks' && (
        <div className="flex flex-1 flex-col overflow-hidden">
          <div className="space-y-2 border-b border-slate-200/70 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                {t.sidebar.workspaces} · {activeTaskCount}
              </span>
              <button
                onClick={() => setShowCreateModal(true)}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white shadow-xs transition hover:bg-slate-800 active:scale-[0.97]"
              >
                <Plus className="h-3.5 w-3.5" />
                {t.sidebar.newTask}
              </button>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t.sidebar.searchPlaceholder}
                className="w-full rounded-lg border border-slate-200/90 bg-slate-50/80 py-1.5 pr-2.5 pl-8 text-xs text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-sky-400 focus:bg-white focus:ring-2 focus:ring-sky-500/10"
              />
            </div>

            <div className="flex items-center gap-1 overflow-x-auto pb-0.5 text-[10px]">
              {TASK_FILTERS.map((st) => {
                const active = taskStatusFilter === st;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setTaskStatusFilter(st)}
                    className={`shrink-0 rounded-md border px-2 py-0.5 font-medium transition ${
                      active
                        ? 'border-sky-300 bg-sky-50 text-sky-800'
                        : 'border-slate-200 bg-white text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {t.sidebar.statusFilters[st]}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex-1 space-y-1.5 overflow-y-auto p-2.5">
            {filteredTasks.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-5 text-center text-xs text-slate-500">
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
              filteredTasks.map((task: Task) => {
                const selected = task.id === selectedTaskId;
                const onCanvas = viewMode === 'canvas' && onCanvasIds.has(task.id);
                const hasApproval = approvals.some((a) => a.status === 'pending' && a.taskId === task.id);
                const checks = task.checklist ?? [];
                const doneChecks = checks.filter((c) => c.done).length;

                return (
                  <div
                    key={task.id}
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
                    className={`group cursor-pointer rounded-xl border p-3 transition-all ${
                      selected
                        ? 'border-sky-300 bg-white shadow-[0_2px_12px_-3px_rgba(14,165,233,0.18)] ring-1 ring-sky-500/15'
                        : 'border-transparent bg-transparent hover:border-slate-200/80 hover:bg-white/90'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${STATUS_DOT[task.status] ?? STATUS_DOT.todo}`}
                        />
                        <span
                          className={`truncate text-[13px] font-medium ${
                            selected ? 'text-slate-950' : 'text-slate-700'
                          }`}
                        >
                          {task.title}
                        </span>
                        {onCanvas && (
                          <span
                            title={t.canvas.onCanvasBadge}
                            className="h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-400"
                          />
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-0.5">
                        {hasApproval && (
                          <ShieldAlert className="h-3.5 w-3.5 animate-pulse text-amber-500" />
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
                            <ArchiveRestore className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          onClick={(e) => void handleDelete(e, task.id)}
                          title={t.sidebar.deleteTask}
                          className="rounded p-0.5 text-slate-400 opacity-0 transition hover:bg-rose-50 hover:text-rose-500 group-hover:opacity-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="inline-flex min-w-0 items-center gap-1 truncate font-mono text-slate-500">
                          <GitBranch className="h-3 w-3 shrink-0 text-violet-500" />
                          <span className="truncate">{task.branchName}</span>
                        </span>
                        {checks.length > 0 && (
                          <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-slate-100 px-1 py-0 text-[9px] font-medium text-slate-600">
                            <CheckSquare className="h-2.5 w-2.5" />
                            {doneChecks}/{checks.length}
                          </span>
                        )}
                        {(task.priority === 'urgent' || task.priority === 'high') && (
                          <span
                            className={`shrink-0 rounded px-1 py-0 text-[9px] font-semibold ${
                              task.priority === 'urgent'
                                ? 'bg-rose-50 text-rose-700'
                                : 'bg-amber-50 text-amber-700'
                            }`}
                          >
                            {t.board.priorities[task.priority]}
                          </span>
                        )}
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200/80 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                        <AgentBrandIcon agentId={task.activeAgentId} size={11} />
                        {task.activeAgentId}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {archivedTaskCount > 0 && (
            <div className="border-t border-slate-200/70 px-3 py-2">
              <button
                type="button"
                onClick={() => setShowArchived((v) => !v)}
                className="flex w-full items-center justify-between rounded-lg px-2 py-1 text-[11px] font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Archive className="h-3 w-3" />
                  {showArchived ? t.sidebar.hideArchived : t.sidebar.showArchived}
                </span>
                <span className="rounded-full bg-slate-200/80 px-1.5 py-0 text-[10px] font-semibold text-slate-600">
                  {archivedTaskCount}
                </span>
              </button>
            </div>
          )}
        </div>
      )}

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
      {showCreateGroupModal && <CreateBotGroupModal onClose={() => setShowCreateGroupModal(false)} />}
    </aside>
  );
}
