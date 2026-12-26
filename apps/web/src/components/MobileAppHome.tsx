import type { Task } from '@phasor/protocol';
import {
  Bot,
  ChevronRight,
  GitBranch,
  GitFork,
  Kanban,
  Languages,
  MessageSquareText,
  Network,
  Plus,
  Radio,
  Search,
  Settings,
  ShieldAlert,
  SlidersHorizontal
} from 'lucide-react';
import { lazy, Suspense, useMemo, useState } from 'react';
import { useI18n } from '../i18n';
import { usePhasorStore } from '../store';
import { AgentBrandIcon, ModelBrandIcon } from './AgentBrandIcon';
import { PhasorLogo } from './PhasorLogo';

const BotFleetWorkspace = lazy(() =>
  import('./BotFleetWorkspace').then((m) => ({ default: m.BotFleetWorkspace }))
);

export type MobileHomeTab = 'tasks' | 'bot' | 'more';

interface MobileAppHomeProps {
  activeTab: MobileHomeTab;
  onSelectTab: (tab: MobileHomeTab) => void;
  onOpenTask: (taskId: string) => void;
  onOpenDesktopView: (mode: 'board' | 'canvas') => void;
}

function repoBasename(repoPath: string): string {
  const clean = repoPath.replace(/[\\/]+$/, '');
  const parts = clean.split(/[\\/]/);
  return parts[parts.length - 1] || repoPath;
}

function formatRelativeTime(iso: string, isZh: boolean): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  const diffMin = Math.floor((Date.now() - ts) / 60_000);
  if (diffMin < 1) return isZh ? '刚刚' : 'now';
  if (diffMin < 60) return isZh ? `${diffMin}分钟前` : `${diffMin}m`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return isZh ? `${diffH}小时前` : `${diffH}h`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'numeric', day: 'numeric' });
}

export function MobileAppHome({
  activeTab,
  onSelectTab,
  onOpenTask,
  onOpenDesktopView
}: MobileAppHomeProps) {
  const {
    tasks,
    agents,
    runsByTask,
    nodesByTask,
    diffByTask,
    approvals,
    connected,
    botState,
    openSettings,
    setShowCreateModal
  } = usePhasorStore();
  const { locale, t, toggleLocale } = useI18n();
  const isZh = locale === 'zh';

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'running' | 'approval'>('all');

  const agentById = useMemo(() => new Map(agents.map((a) => [a.id, a])), [agents]);

  const approvalCountByTask = useMemo(() => {
    const map = new Map<string, number>();
    for (const ap of approvals) {
      map.set(ap.taskId, (map.get(ap.taskId) ?? 0) + 1);
    }
    return map;
  }, [approvals]);

  const childMap = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const item of tasks) {
      if (!item.parentTaskId || item.archived) continue;
      const list = map.get(item.parentTaskId) ?? [];
      list.push(item);
      map.set(item.parentTaskId, list);
    }
    return map;
  }, [tasks]);

  const rootTasks = useMemo(() => {
    const active = tasks.filter((item) => !item.archived && !item.parentTaskId);
    const q = query.trim().toLowerCase();
    const isTaskRunning = (item: Task) => {
      if ((runsByTask[item.id] ?? []).some((r) => r.status === 'running')) return true;
      const children = childMap.get(item.id) ?? [];
      return children.some((c) => (runsByTask[c.id] ?? []).some((r) => r.status === 'running'));
    };

    const filtered = active.filter((item) => {
      if (filter === 'running' && !isTaskRunning(item)) return false;
      if (filter === 'approval' && (approvalCountByTask.get(item.id) ?? 0) === 0) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.repoPath.toLowerCase().includes(q) ||
        item.branchName.toLowerCase().includes(q) ||
        item.activeAgentId.toLowerCase().includes(q)
      );
    });

    return filtered.sort((a, b) => {
      const aRun = isTaskRunning(a) ? 1 : 0;
      const bRun = isTaskRunning(b) ? 1 : 0;
      if (aRun !== bRun) return bRun - aRun;
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return Date.parse(b.updatedAt || b.createdAt) - Date.parse(a.updatedAt || a.createdAt);
    });
  }, [tasks, query, filter, runsByTask, childMap, approvalCountByTask]);

  const runningRootCount = useMemo(
    () =>
      tasks.filter(
        (item) =>
          !item.archived &&
          !item.parentTaskId &&
          ((runsByTask[item.id] ?? []).some((r) => r.status === 'running') ||
            (childMap.get(item.id) ?? []).some((c) =>
              (runsByTask[c.id] ?? []).some((r) => r.status === 'running')
            ))
      ).length,
    [tasks, runsByTask, childMap]
  );

  const botActiveAlertsCount = useMemo(
    () =>
      (botState.inbox ?? []).filter((item) => item.status === 'pending').length +
      (botState.status.activeAlertsCount ?? 0),
    [botState.inbox, botState.status.activeAlertsCount]
  );

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[var(--surface-bg)] text-slate-900">
      {/* TAB 1: TASKS HOME */}
      {activeTab === 'tasks' && (
        <>
          <header className="shrink-0 border-b border-slate-200/70 bg-white/95 px-4 pt-[max(0.65rem,env(safe-area-inset-top))] pb-3 backdrop-blur-md">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <PhasorLogo size={26} />
                <span className="text-[17px] font-bold tracking-tight text-slate-950">Phasor</span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                    connected
                      ? 'bg-emerald-500/10 text-emerald-700'
                      : 'bg-rose-500/10 text-rose-700'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      connected ? 'bg-emerald-500' : 'bg-rose-500'
                    }`}
                  />
                  <span>{connected ? (isZh ? '桌面在线' : 'Online') : t.app.offline}</span>
                </span>
              </div>

              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition active:scale-95"
              >
                <Plus strokeWidth={2.2} className="h-3.5 w-3.5" />
                <span>{isZh ? '新任务' : 'New'}</span>
              </button>
            </div>

            {/* Search + Compact Filter Chips */}
            <div className="mt-3 space-y-2.5">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={
                    isZh ? '搜索任务、仓库或分支...' : 'Search tasks, repos, branches...'
                  }
                  className="w-full rounded-2xl border border-slate-200/80 bg-slate-100/75 py-2 pr-3 pl-9 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-sky-400 focus:bg-white"
                />
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {[
                  {
                    id: 'all' as const,
                    label: isZh ? '全部' : 'All',
                    count: tasks.filter((item) => !item.archived && !item.parentTaskId).length
                  },
                  {
                    id: 'running' as const,
                    label: isZh ? '运行中' : 'Running',
                    count: runningRootCount
                  },
                  {
                    id: 'approval' as const,
                    label: isZh ? '待审批' : 'Approvals',
                    count: approvals.length
                  }
                ].map((chip) => {
                  const active = filter === chip.id;
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => setFilter(chip.id)}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition ${
                        active
                          ? 'bg-slate-900 text-white shadow-2xs'
                          : 'border border-slate-200/80 bg-white text-slate-600'
                      }`}
                    >
                      <span>{chip.label}</span>
                      {chip.count > 0 && (
                        <span
                          className={`font-mono text-[10.5px] ${
                            active ? 'text-white/80' : 'text-slate-400'
                          }`}
                        >
                          {chip.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </header>

          {/* Task Card Stream */}
          <div className="flex-1 space-y-2.5 overflow-y-auto overscroll-contain px-3.5 py-3">
            {approvals.length > 0 && (
              <button
                type="button"
                onClick={() => onOpenTask(approvals[0].taskId)}
                className="flex w-full items-center justify-between gap-3 rounded-2xl border border-amber-200/90 bg-gradient-to-r from-amber-50 to-orange-50/60 px-3.5 py-3 text-left shadow-2xs transition active:scale-[0.99]"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                    <ShieldAlert className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-amber-950">
                      {isZh
                        ? `${approvals.length} 项桌面操作等待审批`
                        : `${approvals.length} desktop action(s) awaiting approval`}
                    </div>
                    <div className="truncate text-[11px] text-amber-800/80">
                      {approvals[0].title}
                    </div>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-amber-600" />
              </button>
            )}

            {rootTasks.length === 0 ? (
              <div className="mt-10 flex flex-col items-center justify-center rounded-3xl border border-slate-200/80 bg-white px-6 py-10 text-center">
                <PhasorLogo size={40} />
                <div className="mt-3 text-sm font-semibold text-slate-900">
                  {query.trim()
                    ? isZh
                      ? '没有匹配的任务'
                      : 'No matching tasks'
                    : isZh
                      ? '还没有运行中的桌面任务'
                      : 'No desktop tasks yet'}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  {isZh
                    ? '点击右上角「新任务」，指令将直接在你的桌面端 Agent 上执行。'
                    : 'Tap New to dispatch a coding task directly on your desktop workstation.'}
                </p>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(true)}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{isZh ? '创建第一个任务' : 'Create First Task'}</span>
                </button>
              </div>
            ) : (
              rootTasks.map((item) => {
                const children = childMap.get(item.id) ?? [];
                const isRunning =
                  (runsByTask[item.id] ?? []).some((r) => r.status === 'running') ||
                  children.some((c) =>
                    (runsByTask[c.id] ?? []).some((r) => r.status === 'running')
                  );
                const pendingCount = approvalCountByTask.get(item.id) ?? 0;
                const changedFiles = diffByTask[item.id]?.changedFiles?.length ?? 0;
                const agentObj = agentById.get(item.activeAgentId);
                const modelId = item.activeModel ?? agentObj?.defaultModel ?? null;
                const modelLabel =
                  (modelId && agentObj?.models?.find((m) => m.id === modelId)?.label) ||
                  modelId ||
                  agentObj?.label ||
                  item.activeAgentId;
                const taskNodes = nodesByTask[item.id] ?? [];
                const lastSummaryNode = [...taskNodes]
                  .reverse()
                  .find(
                    (n) => n.type === 'message' || n.type === 'tool_call' || n.type === 'prompt'
                  );
                const previewText =
                  lastSummaryNode?.type === 'tool_call'
                    ? lastSummaryNode.title
                    : lastSummaryNode?.content?.replace(/\s+/g, ' ').trim().slice(0, 72) ||
                      item.description ||
                      (isZh ? '点击进入实时对话流' : 'Tap to open live conversation');

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onOpenTask(item.id)}
                    className="phasor-card flex w-full flex-col gap-2 rounded-2xl p-3.5 text-left transition active:scale-[0.99]"
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200/75 bg-slate-50/80">
                          <AgentBrandIcon agentId={item.activeAgentId} size={20} />
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-[14px] font-semibold tracking-tight text-slate-950">
                              {item.title}
                            </span>
                            {isRunning && (
                              <span className="h-2 w-2 shrink-0 rounded-full bg-sky-500 phasor-orb-pulse" />
                            )}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                            <span className="truncate font-medium text-slate-600">
                              {repoBasename(item.repoPath)}
                            </span>
                            <span className="text-slate-300">·</span>
                            <ModelBrandIcon
                              modelId={modelId}
                              fallbackAgentId={item.activeAgentId}
                              size={12}
                            />
                            <span className="truncate">{modelLabel}</span>
                          </div>
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-[10.5px] text-slate-400">
                        {formatRelativeTime(item.updatedAt || item.createdAt, isZh)}
                      </span>
                    </div>

                    <p className="line-clamp-1 text-[12px] text-slate-500">{previewText}</p>

                    <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5 text-[11px]">
                      <div className="flex min-w-0 items-center gap-1.5">
                        {item.branchName && (
                          <span className="inline-flex max-w-[140px] items-center gap-1 truncate rounded-full bg-slate-100/90 px-2 py-0.5 font-mono text-[10px] text-slate-600">
                            <GitBranch className="h-2.5 w-2.5 shrink-0 text-slate-400" />
                            <span className="truncate">{item.branchName}</span>
                          </span>
                        )}
                        {children.length > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-700">
                            <GitFork className="h-2.5 w-2.5 shrink-0" />
                            <span>
                              {isZh
                                ? `${children.length} 个协作子主题`
                                : `${children.length} workers`}
                            </span>
                          </span>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        {pendingCount > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                            <ShieldAlert className="h-2.5 w-2.5" />
                            <span>{isZh ? '待审批' : 'Approval'}</span>
                          </span>
                        )}
                        {changedFiles > 0 && (
                          <span className="rounded-full bg-sky-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-sky-700">
                            +{changedFiles} {isZh ? '文件' : 'files'}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </>
      )}

      {/* TAB 2: PERSONAL BOT */}
      {activeTab === 'bot' && (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-white pt-[env(safe-area-inset-top)]">
          <Suspense
            fallback={
              <div className="flex flex-1 items-center justify-center text-xs text-slate-400">
                {t.app.loadingView}
              </div>
            }
          >
            <BotFleetWorkspace />
          </Suspense>
        </div>
      )}

      {/* TAB 3: MORE & SETTINGS (including low-frequency Desktop Board/Canvas entries) */}
      {activeTab === 'more' && (
        <div className="flex-1 overflow-y-auto px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-6">
          <h1 className="text-lg font-bold tracking-tight text-slate-950">
            {isZh ? '工作台与更多' : 'Workbench & More'}
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            {isZh
              ? '所有 Agent 执行均在你的桌面端完成，手机端专注轻量化实时查看与遥控。'
              : 'All agents run locally on your desktop; mobile stays fast and focused.'}
          </p>

          <div className="mt-4 space-y-3">
            <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white divide-y divide-slate-100">
              <button
                type="button"
                onClick={() => openSettings('channels')}
                className="flex w-full items-center justify-between px-4 py-3.5 text-left transition active:bg-slate-50"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
                    <Radio className="h-4 w-4" />
                  </span>
                  <div>
                    <div className="text-[13px] font-semibold text-slate-900">
                      {isZh ? '手机配对与远程隧道' : 'Mobile Pairing & Tunnels'}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {connected
                        ? isZh
                          ? '已连接桌面 Daemon'
                          : 'Connected to desktop daemon'
                        : t.app.offline}
                    </div>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 text-slate-400" />
              </button>

              <button
                type="button"
                onClick={() => openSettings()}
                className="flex w-full items-center justify-between px-4 py-3.5 text-left transition active:bg-slate-50"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                    <Settings className="h-4 w-4" />
                  </span>
                  <div>
                    <div className="text-[13px] font-semibold text-slate-900">
                      {isZh ? '桌面设置中心' : 'Desktop Settings'}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {isZh
                        ? '引擎、模型服务商、权限与配额'
                        : 'Engines, providers, permissions & quotas'}
                    </div>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 text-slate-400" />
              </button>

              <button
                type="button"
                onClick={toggleLocale}
                className="flex w-full items-center justify-between px-4 py-3.5 text-left transition active:bg-slate-50"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
                    <Languages className="h-4 w-4" />
                  </span>
                  <div>
                    <div className="text-[13px] font-semibold text-slate-900">
                      {isZh ? '界面语言' : 'Language'}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {isZh
                        ? '当前：简体中文（点击切换 English）'
                        : 'Current: English (tap for 中文)'}
                    </div>
                  </div>
                </div>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
                  {t.app.langSwitch}
                </span>
              </button>
            </div>

            {/* Low-frequency Desktop Views tucked cleanly away from primary mobile navigation */}
            <div className="space-y-1.5">
              <div className="px-1 text-[11px] font-semibold tracking-wide text-slate-400 uppercase">
                {isZh ? '桌面视图（可选）' : 'Desktop Views (Optional)'}
              </div>
              <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white divide-y divide-slate-100">
                <button
                  type="button"
                  onClick={() => onOpenDesktopView('board')}
                  className="flex w-full items-center justify-between px-4 py-3 text-left transition active:bg-slate-50"
                >
                  <div className="flex items-center gap-3">
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                      <Kanban className="h-4 w-4" />
                    </span>
                    <div>
                      <div className="text-[13px] font-semibold text-slate-900">
                        {t.app.tabs.board}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {isZh
                          ? '按状态列查看全部任务卡片'
                          : 'Inspect all tasks grouped by status column'}
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 text-slate-400" />
                </button>

                <button
                  type="button"
                  onClick={() => onOpenDesktopView('canvas')}
                  className="flex w-full items-center justify-between px-4 py-3 text-left transition active:bg-slate-50"
                >
                  <div className="flex items-center gap-3">
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                      <Network className="h-4 w-4" />
                    </span>
                    <div>
                      <div className="text-[13px] font-semibold text-slate-900">
                        {t.app.tabs.canvas}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {isZh
                          ? '多任务空间画布（推荐桌面宽屏使用）'
                          : 'Spatial multi-task canvas (best on desktop)'}
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 text-slate-400" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Clean 3-Tab Native-Style Bottom Bar (ONLY on Home, hidden inside Chat!) */}
      <nav
        aria-label="Mobile Navigation"
        className="grid shrink-0 grid-cols-3 border-t border-slate-200/80 bg-white/95 px-2 pt-1.5 pb-[max(0.45rem,env(safe-area-inset-bottom))] backdrop-blur-md"
      >
        {[
          {
            id: 'tasks' as const,
            icon: MessageSquareText,
            label: isZh ? '任务' : 'Tasks',
            badge: Math.max(approvals.length , 0)
          },
          {
            id: 'bot' as const,
            icon: Bot,
            label: isZh ? '助手' : 'Bot',
            badge: botActiveAlertsCount
          },
          {
            id: 'more' as const,
            icon: SlidersHorizontal,
            label: isZh ? '更多' : 'More',
            badge: 0
          }
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              className={`relative flex flex-col items-center justify-center gap-0.5 rounded-xl py-1 transition ${
                active ? 'text-slate-950' : 'text-slate-400'
              }`}
            >
              <span className="relative flex items-center justify-center">
                <Icon strokeWidth={active ? 2.1 : 1.7} className="h-5 w-5" />
                {tab.badge > 0 && (
                  <span className="absolute -top-1 -right-2.5 rounded-full bg-amber-500 px-1 py-0 font-mono text-[9px] font-bold text-white">
                    {tab.badge > 99 ? '99+' : tab.badge}
                  </span>
                )}
              </span>
              <span className={`text-[10.5px] ${active ? 'font-semibold' : 'font-medium'}`}>
                {tab.label}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
