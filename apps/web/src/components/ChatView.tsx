import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowRightLeft,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Columns2,
  Compass,
  CornerDownLeft,
  FileText,
  GitBranch,
  GitMerge,
  Headphones,
  Layers,
  LayoutGrid,
  Loader2,
  Merge,
  MessageSquarePlus,
  MoreHorizontal,
  Pause,
  Pencil,
  Pin,
  Play,
  Plus,
  RotateCcw,
  Square,
  Trash2,
  Users,
  Volume2,
  X
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { api } from '../api';
import { useI18n } from '../i18n';
import {
  SILK_EXIT_EASE,
  silkPanelSpring,
  silkSnappySpring,
  taskSwitchVariants
} from '../lib/motion';
import { usePhasorStore } from '../store';
import { GROUP_QUICK_ROLE_TAGS } from '../lib/group-scenes';
import { AgentBrandIcon, ModelBrandIcon } from './AgentBrandIcon';
import { AgentGroupAvatar } from './AgentGroupAvatar';
import { MergeWorktreeModal } from './MergeWorktreeModal';
import { PhasorLogo } from './PhasorLogo';
import { SessionConversationPane } from './SessionConversationPane';
import { SubTopicCreateModal } from './SubTopicCreateModal';

export function ChatView({ onMobileBack }: { onMobileBack?: () => void } = {}) {
  const {
    tasks,
    selectedTaskId,
    nodesByTask,
    runsByTask,
    diffByTask,
    artifactsByTask,
    approvals,
    agents,
    selectTask,
    createQuickSession,
    hydrateTasks,
    openProcessTreeInInspector,
    soloInspectorPanel,
    setShowCreateModal,
    requestDeleteTask,
    stopRun,
    promoteSessionToTask,
    mergeSubTopicToParent,
    openTopicTreeOnCanvas,
    insertTextIntoComposer,
    openAgentGroupLobby,
    agentGroupEligibility,
    agentGroupPresences,
    refreshAgentGroupEligibility,
    settings,
    quotas
  } = usePhasorStore(
    useShallow((s) => ({
      tasks: s.tasks,
      selectedTaskId: s.selectedTaskId,
      nodesByTask: s.nodesByTask,
      runsByTask: s.runsByTask,
      diffByTask: s.diffByTask,
      artifactsByTask: s.artifactsByTask,
      approvals: s.approvals,
      agents: s.agents,
      selectTask: s.selectTask,
      createQuickSession: s.createQuickSession,
      hydrateTasks: s.hydrateTasks,
      openProcessTreeInInspector: s.openProcessTreeInInspector,
      soloInspectorPanel: s.soloInspectorPanel,
      setShowCreateModal: s.setShowCreateModal,
      requestDeleteTask: s.requestDeleteTask,
      stopRun: s.stopRun,
      promoteSessionToTask: s.promoteSessionToTask,
      mergeSubTopicToParent: s.mergeSubTopicToParent,
      openTopicTreeOnCanvas: s.openTopicTreeOnCanvas,
      insertTextIntoComposer: s.insertTextIntoComposer,
      openAgentGroupLobby: s.openAgentGroupLobby,
      agentGroupEligibility: s.agentGroupEligibility,
      agentGroupPresences: s.agentGroupPresences,
      refreshAgentGroupEligibility: s.refreshAgentGroupEligibility,
      settings: s.settings,
      quotas: s.quotas
    }))
  );
  const { t, locale } = useI18n();
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [mergeWorktreeOpen, setMergeWorktreeOpen] = useState(false);
  const [splitMode, setSplitMode] = useState(false);
  const [stateBoardOpen, setStateBoardOpen] = useState(false);
  const [decisionDraft, setDecisionDraft] = useState('');
  const [pinningDecision, setPinningDecision] = useState(false);
  const [startingNewTopic, setStartingNewTopic] = useState(false);
  const [editingRoleMemberId, setEditingRoleMemberId] = useState<string | null>(null);
  const [roleDraft, setRoleDraft] = useState('');
  const [retryingMemberId, setRetryingMemberId] = useState<string | null>(null);
  const [supervisorBoardOpen, setSupervisorBoardOpen] = useState(false);
  const [updatingSupervisor, setUpdatingSupervisor] = useState(false);

  const task = tasks.find((item) => item.id === selectedTaskId);
  const parentTask = task?.parentTaskId
    ? tasks.find((item) => item.id === task.parentTaskId)
    : null;
  const rootTopic = parentTask ?? task ?? null;
  const childSubTopics = rootTopic
    ? tasks.filter((item) => item.parentTaskId === rootTopic.id && !item.archived)
    : [];

  useEffect(() => {
    setStateBoardOpen(false);
    setDecisionDraft('');
    setEditingRoleMemberId(null);
    setRoleDraft('');
    setSupervisorBoardOpen(false);
  }, [selectedTaskId]);

  useEffect(() => {
    if (childSubTopics.length === 0 && splitMode) {
      setSplitMode(false);
    }
  }, [childSubTopics.length, splitMode]);

  useEffect(() => {
    if (!splitMode || !rootTopic || childSubTopics.length === 0) return;
    void hydrateTasks([rootTopic.id, ...childSubTopics.slice(0, 2).map((c) => c.id)]);
  }, [splitMode, rootTopic?.id, childSubTopics.length, hydrateTasks]);
  const runs = selectedTaskId ? (runsByTask[selectedTaskId] ?? []) : [];
  const activeRun = runs.find((r) => r.status === 'running');

  const [bootingQuick, setBootingQuick] = useState(false);
  const [welcomePrompt, setWelcomePrompt] = useState('');
  const [showHandover, setShowHandover] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [subTopicModalOpen, setSubTopicModalOpen] = useState(false);
  const [forkFromNodeId, setForkFromNodeId] = useState<string | null>(null);
  const [mergingBack, setMergingBack] = useState(false);
  const [showAddGroupMemberMenu, setShowAddGroupMemberMenu] = useState(false);
  const [addMemberError, setAddMemberError] = useState<string | null>(null);

  const eligibilityByAgentId = new Map(agentGroupEligibility.map((e) => [e.agentId, e]));

  const handleWelcomeQuickStart = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = welcomePrompt.trim();
    if (!trimmed || bootingQuick) return;
    setBootingQuick(true);
    try {
      const created = await createQuickSession();
      if (created?.id) {
        setWelcomePrompt('');
        await api.startRun(created.id, { prompt: trimmed });
      }
    } finally {
      setBootingQuick(false);
    }
  };

  const launchQuickDemo = async (mode: 'tree' | 'quota') => {
    setBootingQuick(true);
    try {
      const created = await api.createTask({
        title: mode === 'tree' ? t.chat.demoTreeTaskTitle : t.chat.demoQuotaTaskTitle,
        description: mode === 'tree' ? t.chat.demoTreeTaskDesc : t.chat.demoQuotaTaskDesc,
        repoPath: 'D:\\Phasor',
        useWorktree: false,
        activeAgentId: 'simulator',
        activeProfileId: null,
        activeModel: null,
        executionMode: 'full-auto',
        reasoningEffort: 'medium',
        previewUrl: null
      });
      await selectTask(created.id);
      await api.startRun(created.id, {
        prompt: mode === 'tree' ? t.chat.demoTreePrompt : t.chat.demoQuotaPrompt
      });
      if (mode === 'tree') {
        openProcessTreeInInspector(null);
      }
    } finally {
      setBootingQuick(false);
    }
  };

  if (!task) {
    const readyAgents = agents.filter((a) => a.id !== 'simulator' && a.available);
    return (
      <div className="phasor-grid-bg flex flex-1 flex-col items-center justify-center overflow-y-auto px-4 py-6 sm:px-6 sm:py-12">
        <div className="phasor-animate-in w-full max-w-xl space-y-7">
          <div className="text-center">
            <div className="mx-auto mb-4 flex justify-center">
              <PhasorLogo size={42} />
            </div>
            <h1 className="text-[22px] font-semibold tracking-tight text-slate-900">
              {t.chat.welcomeTitle}
            </h1>
            <p className="mx-auto mt-1.5 max-w-md text-[13px] leading-relaxed text-slate-500">
              {t.chat.welcomeDesc}
            </p>
          </div>

          {/* Direct Quick-Session Floating Input */}
          <form
            onSubmit={(e) => void handleWelcomeQuickStart(e)}
            className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-[0_2px_8px_rgba(15,23,42,0.04),0_16px_36px_-12px_rgba(15,23,42,0.08)] transition focus-within:border-slate-300 focus-within:shadow-[0_4px_14px_rgba(15,23,42,0.06),0_20px_42px_-12px_rgba(15,23,42,0.12)]"
          >
            <textarea
              value={welcomePrompt}
              onChange={(e) => setWelcomePrompt(e.target.value)}
              onKeyDown={(e) => {
                if (
                  e.key === 'Enter' &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing &&
                  e.keyCode !== 229
                ) {
                  e.preventDefault();
                  void handleWelcomeQuickStart(e);
                }
              }}
              rows={2}
              placeholder={t.chat.inputPlaceholder}
              className="w-full resize-none bg-transparent text-[13.5px] leading-relaxed text-slate-800 outline-none placeholder:text-slate-400"
            />
            <div className="mt-2 flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5 overflow-hidden">
                {readyAgents.slice(0, 6).map((a) => (
                  <span
                    key={a.id}
                    title={`${a.label} · ${t.composer.authBadges[a.authStatus]}`}
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-50 ring-[0.5px] ring-slate-200/80"
                  >
                    <AgentBrandIcon agentId={a.id} size={13} />
                  </span>
                ))}
                {readyAgents.length > 6 && (
                  <span className="font-mono text-[11px] text-slate-400">
                    +{readyAgents.length - 6}
                  </span>
                )}
              </div>
              <button
                type="submit"
                disabled={bootingQuick || !welcomePrompt.trim()}
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-900 text-white shadow-2xs transition hover:bg-slate-800 active:scale-95 disabled:bg-slate-100 disabled:text-slate-300 disabled:shadow-none"
              >
                {bootingQuick ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CornerDownLeft className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </form>

          {/* Quiet Quick Actions */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <button
              type="button"
              onClick={() => openAgentGroupLobby()}
              className="group flex flex-col items-start rounded-xl border border-sky-200/90 bg-sky-50/55 p-3.5 text-left transition hover:border-sky-300 hover:bg-sky-50 hover:shadow-xs"
            >
              <span className="mb-2 flex h-7 w-7 items-center justify-center rounded-lg bg-sky-600 text-white shadow-2xs transition group-hover:bg-sky-700">
                <Users className="h-3.5 w-3.5" />
              </span>
              <div className="text-[12.5px] font-semibold text-sky-950">
                {t.botFleet.agentGroup.newGroupLongBtn}
              </div>
              <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-relaxed text-sky-800/75">
                {t.botFleet.agentGroup.lobbySubtitle}
              </p>
            </button>

            <button
              disabled={bootingQuick}
              onClick={() => void launchQuickDemo('tree')}
              className="group flex flex-col items-start rounded-xl border border-slate-200/75 bg-white/85 p-3.5 text-left transition hover:border-slate-300 hover:bg-white hover:shadow-xs disabled:opacity-50"
            >
              <span className="mb-2 flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 text-slate-600 transition group-hover:bg-slate-900 group-hover:text-white">
                <Play className="h-3.5 w-3.5" />
              </span>
              <div className="text-[12.5px] font-semibold text-slate-800">
                {t.chat.demoTreeTitle}
              </div>
              <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-relaxed text-slate-400">
                {t.chat.demoTreeDesc}
              </p>
            </button>

            <button
              disabled={bootingQuick}
              onClick={() => void launchQuickDemo('quota')}
              className="group flex flex-col items-start rounded-xl border border-slate-200/75 bg-white/85 p-3.5 text-left transition hover:border-slate-300 hover:bg-white hover:shadow-xs disabled:opacity-50"
            >
              <span className="mb-2 flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 text-slate-600 transition group-hover:bg-slate-900 group-hover:text-white">
                <ArrowRightLeft className="h-3.5 w-3.5" />
              </span>
              <div className="text-[12.5px] font-semibold text-slate-800">
                {t.chat.demoQuotaTitle}
              </div>
              <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-relaxed text-slate-400">
                {t.chat.demoQuotaDesc}
              </p>
            </button>

            <button
              onClick={() => setShowCreateModal(true)}
              className="group flex flex-col items-start rounded-xl border border-slate-200/75 bg-white/85 p-3.5 text-left transition hover:border-slate-300 hover:bg-white hover:shadow-xs"
            >
              <span className="mb-2 flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 text-slate-600 transition group-hover:bg-slate-900 group-hover:text-white">
                <Plus className="h-3.5 w-3.5" />
              </span>
              <div className="text-[12.5px] font-semibold text-slate-800">
                {t.chat.demoCustomTitle}
              </div>
              <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-relaxed text-slate-400">
                {t.chat.demoCustomDesc}
              </p>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isAgentGroup = Boolean(task.groupConfig?.enabled);
  const hasSecondaryMenuActions = isAgentGroup
    ? !task.archived
    : task.kind === 'session' ||
      (!parentTask && childSubTopics.length > 0) ||
      (!parentTask && task.useWorktree) ||
      !task.archived;

  const activeAgentObj = agents.find((a) => a.id === task.activeAgentId);
  const activeModelId = task.activeModel ?? activeAgentObj?.defaultModel ?? null;
  const activeModelLabel =
    (activeModelId && activeAgentObj?.models?.find((m) => m.id === activeModelId)?.label) ||
    activeModelId ||
    activeAgentObj?.label ||
    task.activeAgentId;
  const taskChangedCount = diffByTask[task.id]?.changedFiles?.length ?? 0;
  const taskApprovalCount = approvals.filter((a) => a.taskId === task.id).length;

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-white">
      {/* Mobile-First 1-Row App Header (Scheme A: Back · Centered Title + Real Brand Icons · Workbench/Merge) */}
      <div className="relative flex shrink-0 items-center justify-between gap-2 border-b border-slate-200/70 bg-white/95 px-2.5 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 backdrop-blur-md md:hidden">
        <button
          type="button"
          onClick={() => onMobileBack?.()}
          aria-label={locale === 'zh' ? '返回任务列表' : 'Back to tasks'}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-700 transition active:bg-slate-100"
        >
          <ArrowLeft strokeWidth={2} className="h-5 w-5" />
        </button>

        <div className="min-w-0 flex-1 text-center">
          <div className="flex items-center justify-center gap-1.5">
            {activeRun && (
              <span className="h-2 w-2 shrink-0 rounded-full bg-sky-500 phasor-orb-pulse" />
            )}
            <span className="truncate text-[14px] font-semibold tracking-tight text-slate-950">
              {task.title}
            </span>
          </div>
          <div className="mt-0.5 flex items-center justify-center gap-1.5 text-[10.5px] text-slate-500">
            <AgentBrandIcon agentId={task.activeAgentId} size={12} />
            <span className="truncate font-medium">
              {activeAgentObj?.label ?? task.activeAgentId}
            </span>
            <span className="text-slate-300">·</span>
            <ModelBrandIcon
              modelId={activeModelId}
              fallbackAgentId={task.activeAgentId}
              size={11}
            />
            <span className="max-w-[115px] truncate">{activeModelLabel}</span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {parentTask ? (
            <button
              type="button"
              disabled={mergingBack}
              onClick={async () => {
                setMergingBack(true);
                try {
                  await mergeSubTopicToParent(task.id, { mergeGitBranch: true });
                } finally {
                  setMergingBack(false);
                }
              }}
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-emerald-600 px-2.5 text-[11px] font-semibold text-white shadow-2xs active:scale-95 disabled:opacity-50"
            >
              <Merge className="h-3.5 w-3.5" />
              <span>{locale === 'zh' ? '合并' : 'Merge'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => soloInspectorPanel(taskChangedCount > 0 ? 'diff' : 'files')}
              aria-label={locale === 'zh' ? '打开任务工坊' : 'Open task workbench'}
              className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-700 transition active:bg-slate-100"
            >
              <Layers strokeWidth={1.8} className="h-[19px] w-[19px]" />
              {(taskChangedCount > 0 || taskApprovalCount > 0) && (
                <span
                  className={`absolute top-1.5 right-1.5 h-2 w-2 rounded-full ring-2 ring-white ${
                    taskApprovalCount > 0 ? 'bg-amber-500' : 'bg-sky-500'
                  }`}
                />
              )}
            </button>
          )}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowMoreMenu((v) => !v)}
              aria-label={locale === 'zh' ? '更多操作' : 'More actions'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full text-slate-600 active:bg-slate-100"
            >
              <MoreHorizontal className="h-5 w-5" />
            </button>
            {showMoreMenu && (
              <>
                <button
                  type="button"
                  aria-label="Close actions menu"
                  onClick={() => setShowMoreMenu(false)}
                  className="fixed inset-0 z-40 cursor-default"
                />
                <div className="phasor-animate-in absolute top-full right-0 z-50 mt-1 w-52 rounded-2xl border border-slate-200/90 bg-white p-1.5 shadow-xl">
                  {!parentTask && !isAgentGroup && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false);
                        setForkFromNodeId(null);
                        setSubTopicModalOpen(true);
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-slate-700 active:bg-slate-100"
                    >
                      <Plus className="h-3.5 w-3.5 text-sky-600" />
                      <span>{t.sidebar.newSubTopic}</span>
                    </button>
                  )}
                  {!isAgentGroup && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false);
                        setShowHandover((v) => !v);
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-slate-700 active:bg-slate-100"
                    >
                      <ArrowRightLeft className="h-3.5 w-3.5 text-violet-600" />
                      <span>{t.chat.handoverBtn}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setShowMoreMenu(false);
                      soloInspectorPanel('tree');
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-slate-700 active:bg-slate-100"
                  >
                    <LayoutGrid className="h-3.5 w-3.5 text-slate-500" />
                    <span>{t.app.tabs.tree}</span>
                  </button>
                  {!parentTask && task.useWorktree && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false);
                        setMergeWorktreeOpen(true);
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-slate-700 active:bg-slate-100"
                    >
                      <GitMerge className="h-3.5 w-3.5 text-emerald-600" />
                      <span>{locale === 'zh' ? '合并回主分支' : 'Merge to Main'}</span>
                    </button>
                  )}
                  {!task.archived && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false);
                        void api.updateTask(task.id, { archived: true });
                        onMobileBack?.();
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-rose-600 active:bg-rose-50"
                    >
                      <Archive className="h-3.5 w-3.5" />
                      <span>{locale === 'zh' ? '归档此会话' : 'Archive'}</span>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
        {activeRun && (
          <div className="pointer-events-none absolute right-0 bottom-0 left-0 h-[1.5px] phasor-header-laser" />
        )}
      </div>

      {/* Desktop Header (Unchanged for >= md) */}
      <div className="relative hidden items-center justify-between gap-1.5 border-b border-slate-100 bg-white/92 px-3 py-2 text-xs backdrop-blur-md sm:gap-2 sm:px-5 md:flex">
        {/* Left: Breadcrumb + Title + Quiet De-badged Metadata */}
        <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">
          {parentTask && (
            <button
              type="button"
              onClick={() => void selectTask(parentTask.id)}
              title={t.sidebar.backToParent}
              className="inline-flex max-w-[140px] shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[12px] font-medium text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            >
              <span className="truncate">{parentTask.title}</span>
              <ChevronRight className="h-3 w-3 shrink-0 text-slate-300" />
            </button>
          )}
          {editingTitle ? (
            <input
              autoFocus
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={async () => {
                setEditingTitle(false);
                const trimmed = titleDraft.trim();
                if (trimmed && trimmed !== task.title) {
                  await api.updateTask(task.id, { title: trimmed });
                }
              }}
              onKeyDown={async (e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                  e.preventDefault();
                  setEditingTitle(false);
                  const trimmed = titleDraft.trim();
                  if (trimmed && trimmed !== task.title) {
                    await api.updateTask(task.id, { title: trimmed });
                  }
                } else if (e.key === 'Escape') {
                  setEditingTitle(false);
                  setTitleDraft(task.title);
                }
              }}
              className="w-56 rounded-lg border border-slate-300 bg-white px-2 py-0.5 text-[13.5px] font-semibold text-slate-900 outline-none ring-2 ring-slate-900/5"
            />
          ) : (
            <button
              type="button"
              onClick={() => {
                setTitleDraft(task.title);
                setEditingTitle(true);
              }}
              title={locale === 'zh' ? '点击修改标题' : 'Click to rename'}
              className="group/title inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-md px-1.5 py-0.5 text-left transition hover:bg-slate-100/80 sm:max-w-[280px]"
            >
              {task.groupConfig?.enabled && task.groupConfig.members.length > 0 ? (
                <AgentGroupAvatar members={task.groupConfig.members} size="xs" />
              ) : (
                <span className="shrink-0 sm:hidden">
                  <AgentBrandIcon agentId={task.activeAgentId} size={14} />
                </span>
              )}
              <span className="truncate text-[13.5px] font-semibold tracking-tight text-slate-900">
                {task.title}
              </span>
              <Pencil className="hidden h-3 w-3 shrink-0 text-slate-400 opacity-0 transition group-hover/title:opacity-100 sm:block" />
            </button>
          )}

          {/* Subtle Editorial Metadata Trail (No Colorful Pill Boxes) */}
          <div className="hidden min-w-0 items-center gap-1.5 text-[11.5px] text-slate-400 sm:flex">
            {task.parentTaskId && (
              <>
                <span className="text-slate-300">·</span>
                <span className="shrink-0 text-slate-500">
                  {task.subTopicKind === 'fork'
                    ? t.sidebar.forkBadge
                    : task.subTopicKind === 'delegate'
                      ? t.sidebar.delegateBadge
                      : t.sidebar.subTopicBadge}
                </span>
              </>
            )}
            <span className="text-slate-300">·</span>
            {task.kind === 'session' ? (
              <span className="shrink-0">{t.sidebar.sessionBadge}</span>
            ) : (
              <span className="inline-flex max-w-[150px] items-center gap-1 truncate font-mono text-[11px] text-slate-400">
                <GitBranch className="h-3 w-3 shrink-0 text-slate-350" />
                <span className="truncate">{task.branchName}</span>
              </span>
            )}
            {!isAgentGroup && (
              <>
                <span className="text-slate-300">·</span>
                <span className="inline-flex shrink-0 items-center gap-1 text-slate-500">
                  <AgentBrandIcon agentId={task.activeAgentId} size={12} />
                  <span>
                    {agents.find((a) => a.id === task.activeAgentId)?.label ?? task.activeAgentId}
                  </span>
                </span>
              </>
            )}
          </div>

          {activeRun && (
            <span className="ml-1 inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-sky-500/8 px-2 py-0.5 text-[10.5px] font-medium text-sky-700">
              <span className="h-1.5 w-1.5 rounded-full bg-sky-500 phasor-orb-pulse" />
              <span className="phasor-shimmer-text">{t.trace.runningNow}</span>
            </span>
          )}
        </div>

        {/* Right: Quiet Ghost Actions + Overflow Menu */}
        <div className="flex shrink-0 items-center gap-1">
          {parentTask ? (
            (() => {
              const hasIsolatedSubBranch = Boolean(
                task.useWorktree &&
                  task.branchName &&
                  parentTask.branchName &&
                  task.branchName !== parentTask.branchName
              );
              return (
                <button
                  type="button"
                  disabled={mergingBack}
                  title={
                    hasIsolatedSubBranch
                      ? locale === 'zh'
                        ? `将 ${task.branchName} 合并回父分支 ${parentTask.branchName} 并汇总结果`
                        : `Merge ${task.branchName} into ${parentTask.branchName} and summarize back`
                      : t.sidebar.mergeToParent
                  }
                  onClick={async () => {
                    setMergingBack(true);
                    try {
                      await mergeSubTopicToParent(task.id, { mergeGitBranch: true });
                    } finally {
                      setMergingBack(false);
                    }
                  }}
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1 text-[11.5px] font-medium text-white shadow-2xs transition hover:bg-slate-800 disabled:opacity-50"
                >
                  <Merge className="h-3.5 w-3.5" />
                  {hasIsolatedSubBranch ? t.sidebar.mergeBranchToParent : t.sidebar.mergeToParent}
                </button>
              );
            })()
          ) : !isAgentGroup ? (
            <>
              <button
                type="button"
                disabled={updatingSupervisor}
                onClick={async () => {
                  setUpdatingSupervisor(true);
                  try {
                    const nextEnabled = !task.supervisorState?.enabled;
                    await api.configureSupervisor(task.id, { enabled: nextEnabled });
                    if (nextEnabled) setSupervisorBoardOpen(true);
                  } finally {
                    setUpdatingSupervisor(false);
                  }
                }}
                title={t.chat.supervisor.toggleTip}
                className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border px-2 py-1 text-[11.5px] font-medium transition disabled:opacity-50 ${
                  task.supervisorState?.enabled
                    ? 'border-sky-200/90 bg-sky-50/90 text-sky-800 shadow-2xs hover:bg-sky-100/80'
                    : 'border-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Compass
                  className={`h-3.5 w-3.5 ${
                    task.supervisorState?.enabled ? 'text-sky-600' : 'text-slate-400'
                  }`}
                />
                <span className="hidden sm:inline">{t.chat.supervisor.toggleBtn}</span>
                {task.supervisorState?.enabled && task.supervisorState.status === 'running' && (
                  <span className="h-1.5 w-1.5 rounded-full bg-sky-500 phasor-orb-pulse" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setForkFromNodeId(null);
                  setSubTopicModalOpen(true);
                }}
                title={t.sidebar.newSubTopic}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1 text-[11.5px] font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
              >
                <Plus className="h-3.5 w-3.5 text-slate-400" />
                <span className="hidden sm:inline">{t.sidebar.newSubTopic}</span>
              </button>
              {childSubTopics.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSplitMode((v) => !v)}
                  title={
                    locale === 'zh'
                      ? '同工作区分屏并排查看主控与协作 Agent'
                      : 'Split view coordinator & workers'
                  }
                  className={`hidden shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1 text-[11.5px] font-medium transition md:inline-flex ${
                    splitMode
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Columns2 className="h-3.5 w-3.5" />
                  <span>
                    {locale === 'zh'
                      ? `分屏 (${childSubTopics.length + 1})`
                      : `Split (${childSubTopics.length + 1})`}
                  </span>
                </button>
              )}
            </>
          ) : null}

          {!isAgentGroup && (
            <button
              type="button"
              onClick={() => setShowHandover((v) => !v)}
              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1 text-[11.5px] font-medium transition ${
                showHandover
                  ? 'bg-slate-100 text-slate-900'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <ArrowRightLeft className="h-3.5 w-3.5 text-slate-400" />
              <span className="hidden sm:inline">{t.chat.handoverBtn}</span>
            </button>
          )}

          {hasSecondaryMenuActions && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowMoreMenu((v) => !v)}
                title={locale === 'zh' ? '更多操作' : 'More actions'}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>
              {showMoreMenu && (
                <>
                  <button
                    type="button"
                    aria-label="Close actions menu"
                    onClick={() => setShowMoreMenu(false)}
                    className="fixed inset-0 z-40 cursor-default"
                  />
                  <div className="phasor-animate-in absolute top-full right-0 z-50 mt-1 w-48 rounded-xl border border-slate-200/90 bg-white p-1 shadow-xl">
                    {task.kind === 'session' && !isAgentGroup && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowMoreMenu(false);
                          void promoteSessionToTask(task.id);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] text-slate-700 transition hover:bg-slate-50"
                      >
                        <ArrowUpRight className="h-3.5 w-3.5 text-slate-400" />
                        <span>{t.sidebar.promoteToTask}</span>
                      </button>
                    )}
                    {!parentTask && childSubTopics.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowMoreMenu(false);
                          openTopicTreeOnCanvas(rootTopic!.id);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] text-slate-700 transition hover:bg-slate-50"
                      >
                        <LayoutGrid className="h-3.5 w-3.5 text-slate-400" />
                        <span>{t.sidebar.openTreeOnCanvas}</span>
                      </button>
                    )}
                    {!parentTask && task.useWorktree && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowMoreMenu(false);
                          setMergeWorktreeOpen(true);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] text-slate-700 transition hover:bg-slate-50"
                      >
                        <GitMerge className="h-3.5 w-3.5 text-emerald-600" />
                        <span>{locale === 'zh' ? '合并回主分支' : 'Merge to Main'}</span>
                      </button>
                    )}
                    {!task.archived && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowMoreMenu(false);
                          void api.updateTask(task.id, { archived: true });
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] text-slate-700 transition hover:bg-slate-50"
                      >
                        <Archive className="h-3.5 w-3.5 text-slate-400" />
                        <span>{locale === 'zh' ? '归档此会话' : 'Archive'}</span>
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {activeRun && (
            <button
              onClick={() => void stopRun(activeRun.id, task.id)}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-rose-200/80 bg-rose-50/80 px-2.5 py-1 text-[11.5px] font-medium text-rose-700 transition hover:bg-rose-100"
            >
              <Square className="h-3 w-3" />
              <span>{t.chat.stopBtn}</span>
            </button>
          )}
        </div>
        {activeRun && (
          <div className="pointer-events-none absolute right-0 bottom-0 left-0 h-[1.5px] phasor-header-laser" />
        )}
      </div>

      {/* Autonomous Supervisor Live Progress Strip & Expandable Task DAG */}
      {!isAgentGroup &&
        !parentTask &&
        task.supervisorState &&
        (task.supervisorState.enabled || task.supervisorState.items.length > 0) &&
        (() => {
          const sup = task.supervisorState;
          const items = sup.items ?? [];
          const doneCount = items.filter(
            (i) => i.status === 'merged' || i.status === 'completed' || i.status === 'skipped'
          ).length;
          const activeCount = items.filter(
            (i) => i.status === 'dispatched' || i.status === 'revising'
          ).length;
          const reviewingCount = items.filter((i) => i.status === 'reviewing').length;
          const revisingCount = items.filter((i) => i.status === 'revising').length;
          const statusLabel =
            sup.status === 'running'
              ? t.chat.supervisor.statusRunning
              : sup.status === 'paused'
                ? t.chat.supervisor.statusPaused
                : sup.status === 'completed'
                  ? t.chat.supervisor.statusCompleted
                  : sup.status === 'halted'
                    ? t.chat.supervisor.statusHalted
                    : t.chat.supervisor.statusIdle;
          const statusDotClass =
            sup.status === 'running'
              ? 'bg-sky-500 phasor-orb-pulse'
              : sup.status === 'completed'
                ? 'bg-emerald-500'
                : sup.status === 'paused'
                  ? 'bg-amber-500'
                  : sup.status === 'halted'
                    ? 'bg-rose-500'
                    : 'bg-slate-400';

          return (
            <div className="border-b border-slate-200/75 bg-gradient-to-r from-sky-50/55 via-white/90 to-slate-50/65 px-3.5 py-1.5 text-[11px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-200/80 bg-white px-2 py-0.5 text-[10.5px] font-semibold text-slate-800 shadow-2xs">
                    <span className={`h-1.5 w-1.5 rounded-full ${statusDotClass}`} />
                    <span>{statusLabel}</span>
                  </span>
                  {items.length > 0 && (
                    <span className="font-medium text-slate-600">
                      {t.chat.supervisor.progressDone}{' '}
                      <span className="font-mono font-semibold text-slate-900">
                        {doneCount}/{items.length}
                      </span>
                    </span>
                  )}
                  {activeCount > 0 && (
                    <span className="rounded-full bg-sky-100/80 px-1.5 py-0 text-[10px] font-semibold text-sky-800">
                      {t.chat.supervisor.progressActive} {activeCount}
                    </span>
                  )}
                  {reviewingCount > 0 && (
                    <span className="rounded-full bg-indigo-100/80 px-1.5 py-0 text-[10px] font-semibold text-indigo-800">
                      {t.chat.supervisor.progressReviewing} {reviewingCount}
                    </span>
                  )}
                  {revisingCount > 0 && (
                    <span className="rounded-full bg-amber-100/85 px-1.5 py-0 text-[10px] font-semibold text-amber-800">
                      {t.chat.supervisor.progressRevising} {revisingCount}
                    </span>
                  )}
                  <span className="font-mono text-[10px] text-slate-400">
                    {t.chat.supervisor.cycleBadge} {sup.cycleCount}/{sup.maxCycles}
                  </span>
                  {sup.haltReason && (
                    <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-rose-600">
                      <AlertCircle className="h-3 w-3 shrink-0" />
                      <span className="truncate">{sup.haltReason}</span>
                    </span>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={updatingSupervisor}
                    onClick={async () => {
                      setUpdatingSupervisor(true);
                      try {
                        await api.configureSupervisor(task.id, {
                          wakeMode: sup.wakeMode === 'batch' ? 'each_worker' : 'batch'
                        });
                      } finally {
                        setUpdatingSupervisor(false);
                      }
                    }}
                    title={t.chat.supervisor.wakeModeTip}
                    className="rounded-md border border-slate-200/85 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 transition hover:border-sky-300 hover:text-slate-900 disabled:opacity-50"
                  >
                    {sup.wakeMode === 'each_worker'
                      ? t.chat.supervisor.wakeEach
                      : t.chat.supervisor.wakeBatch}
                  </button>

                  {sup.enabled && (
                    <button
                      type="button"
                      disabled={updatingSupervisor}
                      onClick={async () => {
                        setUpdatingSupervisor(true);
                        try {
                          if (sup.status === 'halted') {
                            await api.configureSupervisor(task.id, {
                              status: 'running',
                              resetCycleCount: true
                            });
                          } else {
                            await api.configureSupervisor(task.id, {
                              status: sup.status === 'paused' ? 'running' : 'paused'
                            });
                          }
                        } finally {
                          setUpdatingSupervisor(false);
                        }
                      }}
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold transition disabled:opacity-50 ${
                        sup.status === 'paused' || sup.status === 'halted'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100/80'
                          : 'border-amber-200 bg-white text-amber-700 hover:bg-amber-50'
                      }`}
                    >
                      {sup.status === 'paused' || sup.status === 'halted' ? (
                        <>
                          <Play className="h-2.5 w-2.5 fill-current" />
                          <span>
                            {sup.status === 'halted'
                              ? t.chat.supervisor.resetResumeBtn
                              : t.chat.supervisor.resumeBtn}
                          </span>
                        </>
                      ) : (
                        <>
                          <Pause className="h-2.5 w-2.5" />
                          <span>{t.chat.supervisor.pauseBtn}</span>
                        </>
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setSupervisorBoardOpen((v) => !v)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200/85 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 transition hover:border-sky-300 hover:bg-sky-50/40"
                  >
                    <span>
                      {t.chat.supervisor.boardBtn}
                      {items.length > 0 ? ` (${items.length})` : ''}
                    </span>
                    <ChevronDown
                      className={`h-3 w-3 text-slate-400 transition-transform ${
                        supervisorBoardOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                </div>
              </div>

              {supervisorBoardOpen && (
                <div className="mt-2 rounded-xl border border-slate-200/85 bg-white/95 p-2.5 shadow-2xs">
                  {items.length === 0 ? (
                    <p className="text-[11px] leading-relaxed text-slate-500">
                      {t.chat.supervisor.emptyHint}
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {items.map((item) => {
                        const badgeClass =
                          item.status === 'merged' || item.status === 'completed'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                            : item.status === 'dispatched'
                              ? 'bg-sky-50 text-sky-700 border-sky-200/80'
                              : item.status === 'reviewing'
                                ? 'bg-indigo-50 text-indigo-700 border-indigo-200/80'
                                : item.status === 'revising'
                                  ? 'bg-amber-50 text-amber-800 border-amber-200/85'
                                  : item.status === 'failed'
                                    ? 'bg-rose-50 text-rose-700 border-rose-200/80'
                                    : 'bg-slate-50 text-slate-600 border-slate-200/80';
                        return (
                          <div
                            key={item.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/50 px-2.5 py-1.5"
                          >
                            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0 text-[9.5px] font-semibold ${badgeClass}`}
                              >
                                {(item.status === 'merged' || item.status === 'completed') && (
                                  <CheckCircle2 className="h-2.5 w-2.5" />
                                )}
                                <span>{t.chat.supervisor.itemStatus[item.status]}</span>
                              </span>
                              <span className="font-mono text-[10px] text-slate-400">
                                {item.id}
                              </span>
                              <span className="truncate font-semibold text-slate-800">
                                {item.title}
                              </span>
                              {item.dependsOn.length > 0 && (
                                <span className="rounded bg-slate-100 px-1 py-0 font-mono text-[9.5px] text-slate-500">
                                  {t.chat.supervisor.dependsOn}: {item.dependsOn.join(', ')}
                                </span>
                              )}
                              {item.revisionCount > 0 && (
                                <span className="rounded bg-amber-100/80 px-1 py-0 font-mono text-[9.5px] font-semibold text-amber-800">
                                  {t.chat.supervisor.revisionBadge} {item.revisionCount}/
                                  {item.maxRevisions}
                                </span>
                              )}
                            </div>

                            {item.workerTaskId && (
                              <button
                                type="button"
                                onClick={() => selectTask(item.workerTaskId!)}
                                className="inline-flex shrink-0 items-center gap-0.5 rounded-md border border-slate-200/80 bg-white px-2 py-0.5 text-[10px] font-medium text-sky-700 transition hover:border-sky-300 hover:bg-sky-50"
                              >
                                <span>{t.chat.supervisor.openWorker}</span>
                                <ArrowUpRight className="h-2.5 w-2.5" />
                              </button>
                            )}

                            {item.lastReviewNote && (
                              <div className="w-full truncate pl-1 text-[10px] text-slate-500">
                                {item.lastReviewNote}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })()}

      {/* Archived Banner with One-Click Restore */}
      {task.archived && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200/80 bg-amber-50/75 px-4 py-2 text-xs">
          <div className="flex min-w-0 items-center gap-2 text-amber-900">
            <Archive className="h-3.5 w-3.5 shrink-0 text-amber-600" />
            <span className="font-semibold">{t.sidebar.archivedBannerTitle}</span>
            <span className="hidden truncate text-[11px] text-amber-700/90 sm:inline">
              · {t.sidebar.archivedBannerDesc}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => void api.updateTask(task.id, { archived: false })}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-700 shadow-2xs transition hover:bg-emerald-50"
            >
              <ArchiveRestore className="h-3 w-3" />
              <span>{t.sidebar.taskDeleteModal.restoreNow}</span>
            </button>
            <button
              type="button"
              onClick={() => requestDeleteTask(task.id)}
              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-medium text-rose-600 transition hover:bg-rose-50"
            >
              <Trash2 className="h-3 w-3" />
              <span>{t.sidebar.deletePermanently}</span>
            </button>
          </div>
        </div>
      )}

      {/* Agent Group Chat Roster & Rhythm Bar */}
      {task.groupConfig?.enabled && task.groupConfig.members.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 bg-slate-50/75 px-3.5 py-1.5 text-[11px]">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-md bg-sky-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700">
              <Users className="h-3 w-3" />
              <span>{locale === 'zh' ? 'Agent 群聊' : 'Agent Group'}</span>
            </span>
            {(() => {
              const groupPresence = agentGroupPresences[task.id];
              const isGroupBusy =
                Boolean(activeRun) ||
                Boolean(groupPresence && groupPresence.phase !== 'idle');
              const speakingMemberIds = new Set(
                (groupPresence?.speakingMembers ?? []).map((s) => s.memberId)
              );
              const listeningMemberIds = new Set(
                (groupPresence?.listeningMembers ?? []).map((l) => l.memberId)
              );
              const taskNodes = nodesByTask[task.id] ?? [];
              let latestClearAt: string | null = null;
              for (let i = taskNodes.length - 1; i >= 0; i -= 1) {
                if ((taskNodes[i].meta as Record<string, unknown> | undefined)?.sessionCleared) {
                  latestClearAt = taskNodes[i].createdAt;
                  break;
                }
              }
              const latestRunByMemberId = new Map<string, (typeof runs)[number]>();
              for (const r of runs) {
                if (!r.groupMemberId) continue;
                if (latestClearAt && r.startedAt < latestClearAt) continue;
                latestRunByMemberId.set(r.groupMemberId, r);
              }
              const activeCount = task.groupConfig!.members.filter(
                (x) => x.enabled !== false
              ).length;

              return task.groupConfig!.members.map((m) => {
                const isMuted = m.enabled === false;
                const canMute = isMuted || activeCount > 1;
                const shortRole = m.roleSummary?.trim() ? m.roleSummary.split('·')[0].trim() : '';
                const isEditingRole = editingRoleMemberId === m.id;
                const isSpeaking = speakingMemberIds.has(m.id);
                const isListeningNext = !isSpeaking && listeningMemberIds.has(m.id);
                const latestMemberRun = latestRunByMemberId.get(m.id);
                const hasFailedLatestRun =
                  !isSpeaking &&
                  (latestMemberRun?.status === 'failed' ||
                    latestMemberRun?.status === 'rate_limited');
                const saveMemberRole = (nextRole: string) => {
                  const nextMembers = task.groupConfig!.members.map((x) =>
                    x.id === m.id ? { ...x, roleSummary: nextRole.trim() } : x
                  );
                  void api.updateTask(task.id, {
                    groupConfig: { ...task.groupConfig!, members: nextMembers }
                  });
                  setEditingRoleMemberId(null);
                };
                return (
                  <span
                    key={m.id}
                    className={`group/mbr relative inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium shadow-2xs transition ${
                      isSpeaking
                        ? 'border-sky-300 bg-sky-50/75 text-sky-900 ring-1 ring-sky-200/70'
                        : isListeningNext
                          ? 'border-dashed border-amber-300/90 bg-amber-50/60 text-amber-900'
                          : hasFailedLatestRun
                            ? 'border-rose-200/95 bg-rose-50/55 text-rose-900 hover:border-rose-300'
                            : isMuted
                              ? 'border-dashed border-slate-200/90 bg-slate-100/75 text-slate-400 hover:border-sky-300'
                              : 'border-slate-200/90 bg-white text-slate-700 hover:border-sky-300'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => insertTextIntoComposer(task.id, `@${m.handle} `)}
                      title={
                        isMuted
                          ? locale === 'zh'
                            ? `${m.name} 当前旁听静音中，点击可 @${m.handle} 唤醒定向回复`
                            : `${m.name} is listening (muted); click to @${m.handle} to wake`
                          : locale === 'zh'
                            ? `点击 @${m.handle}（${m.name}${m.roleSummary ? ` · ${m.roleSummary}` : ''}）定向提问，其余成员自由抢麦接话`
                            : `Click to @${m.handle} (${m.name}${m.roleSummary ? ` · ${m.roleSummary}` : ''}); others chime in freely`
                      }
                      className="inline-flex items-center gap-1.5"
                    >
                      <span className={`relative inline-flex ${isMuted ? 'opacity-55' : ''}`}>
                        <AgentBrandIcon agentId={m.agentId} size={15} />
                        {isSpeaking && (
                          <span className="absolute -top-0.5 -right-0.5 h-1.5 w-1.5 rounded-full bg-sky-500 ring-1 ring-white" />
                        )}
                        {hasFailedLatestRun && (
                          <span className="absolute -top-0.5 -right-0.5 h-1.5 w-1.5 rounded-full bg-rose-500 ring-1 ring-white" />
                        )}
                      </span>
                      <span
                        className={`max-w-[100px] truncate font-semibold ${
                          isMuted ? 'text-slate-400' : 'text-slate-800'
                        }`}
                      >
                        {m.name}
                      </span>
                      {isListeningNext && (
                        <span className="rounded bg-amber-100/90 px-1 py-0 text-[9px] font-semibold text-amber-800">
                          {t.botFleet.group.nextUpListening}
                        </span>
                      )}
                      {!isListeningNext && shortRole && !isMuted && (
                        <span className="max-w-[72px] truncate rounded bg-slate-100 px-1 py-0 text-[9.5px] font-medium text-slate-500">
                          {shortRole}
                        </span>
                      )}
                      {isMuted && !isListeningNext && (
                        <span className="rounded bg-slate-200/80 px-1 py-0 text-[9px] font-semibold text-slate-500">
                          {t.botFleet.group.memberListeningBadge}
                        </span>
                      )}
                    </button>
                    {hasFailedLatestRun && (
                      <button
                        type="button"
                        disabled={isGroupBusy || retryingMemberId === m.id}
                        onClick={async () => {
                          setRetryingMemberId(m.id);
                          try {
                            await api.retryAgentGroupMember(task.id, m.id, {
                              failedRunId: latestMemberRun?.id
                            });
                          } finally {
                            setRetryingMemberId(null);
                          }
                        }}
                        title={t.botFleet.group.retryMemberTip}
                        className="inline-flex items-center gap-0.5 rounded-full bg-rose-100/90 px-1.5 py-0 text-[9.5px] font-semibold text-rose-700 transition hover:bg-rose-200/80 disabled:opacity-50"
                      >
                        <RotateCcw
                          className={`h-2.5 w-2.5 ${retryingMemberId === m.id ? 'animate-spin' : ''}`}
                        />
                        <span>{t.botFleet.group.memberFailedBadge}</span>
                      </button>
                    )}
                  <button
                    type="button"
                    onClick={() => {
                      if (isEditingRole) {
                        setEditingRoleMemberId(null);
                      } else {
                        setEditingRoleMemberId(m.id);
                        setRoleDraft(m.roleSummary ?? '');
                      }
                    }}
                    title={t.botFleet.group.editRoleBtn}
                    className="hidden rounded-full p-0.5 text-slate-400 transition group-hover/mbr:inline-flex hover:bg-sky-50 hover:text-sky-700"
                  >
                    <Pencil className="h-2.5 w-2.5" />
                  </button>
                  {canMute && (
                    <button
                      type="button"
                      onClick={() => {
                        const nextMembers = task.groupConfig!.members.map((x) =>
                          x.id === m.id ? { ...x, enabled: isMuted } : x
                        );
                        void api.updateTask(task.id, {
                          groupConfig: { ...task.groupConfig!, members: nextMembers }
                        });
                      }}
                      title={
                        isMuted
                          ? t.botFleet.group.memberUnmute
                          : t.botFleet.group.memberMute
                      }
                      className={
                        isMuted
                          ? 'inline-flex rounded-full p-0.5 text-amber-600 transition hover:bg-amber-50'
                          : 'hidden rounded-full p-0.5 text-slate-400 transition group-hover/mbr:inline-flex hover:bg-slate-100 hover:text-slate-700'
                      }
                    >
                      {isMuted ? (
                        <Headphones className="h-2.5 w-2.5" />
                      ) : (
                        <Volume2 className="h-2.5 w-2.5" />
                      )}
                    </button>
                  )}
                  {task.groupConfig!.members.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        const nextMembers = task.groupConfig!.members.filter((x) => x.id !== m.id);
                        void api.updateTask(task.id, {
                          groupConfig: { ...task.groupConfig!, members: nextMembers }
                        });
                      }}
                      title={locale === 'zh' ? '移出此群聊' : 'Remove from group'}
                      className="hidden rounded-full p-0.5 text-slate-400 group-hover/mbr:inline-flex hover:bg-rose-50 hover:text-rose-600"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  )}

                  {isEditingRole && (
                    <>
                      <button
                        type="button"
                        aria-label="Close role editor"
                        onClick={() => setEditingRoleMemberId(null)}
                        className="fixed inset-0 z-30 cursor-default"
                      />
                      <div className="absolute left-0 top-full z-40 mt-1.5 w-[280px] rounded-2xl border border-slate-200/90 bg-white/98 p-3 text-left shadow-xl backdrop-blur-md">
                        <div className="mb-2 flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-700">
                          <span className="truncate">
                            {m.name} · {t.botFleet.group.rolePopoverTitle}
                          </span>
                          <button
                            type="button"
                            onClick={() => setEditingRoleMemberId(null)}
                            className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                        <div className="mb-2 flex flex-wrap gap-1">
                          {GROUP_QUICK_ROLE_TAGS.map((tag) => {
                            const val = locale === 'zh' ? tag.zh : tag.en;
                            const label = val.split('·')[0].trim();
                            const selected = roleDraft.trim() === val;
                            return (
                              <button
                                key={val}
                                type="button"
                                onClick={() => saveMemberRole(val)}
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-medium transition ${
                                  selected
                                    ? 'border-sky-300 bg-sky-50 text-sky-800'
                                    : 'border-slate-200 bg-slate-50/80 text-slate-600 hover:border-sky-300 hover:bg-white'
                                }`}
                              >
                                {label}
                              </button>
                            );
                          })}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={roleDraft}
                            onChange={(e) => setRoleDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                saveMemberRole(roleDraft);
                              }
                            }}
                            placeholder={t.botFleet.group.rolePopoverPlaceholder}
                            className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50/80 px-2 py-1 text-[11px] text-slate-700 outline-none focus:border-sky-400 focus:bg-white"
                          />
                          {roleDraft.trim() && (
                            <button
                              type="button"
                              onClick={() => saveMemberRole('')}
                              className="rounded-lg border border-slate-200 px-1.5 py-1 text-[10px] font-medium text-slate-500 hover:bg-slate-100"
                            >
                              {t.botFleet.group.rolePopoverClear}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => saveMemberRole(roleDraft)}
                            className="rounded-lg bg-slate-900 px-2 py-1 text-[10px] font-semibold text-white hover:bg-slate-800"
                          >
                            {t.botFleet.group.rolePopoverSave}
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </span>
              );
              });
            })()}

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  const next = !showAddGroupMemberMenu;
                  setShowAddGroupMemberMenu(next);
                  setAddMemberError(null);
                  if (next) void refreshAgentGroupEligibility(false);
                }}
                className="inline-flex items-center gap-0.5 rounded-full border border-dashed border-slate-300 bg-white/70 px-2 py-0.5 text-[10.5px] font-medium text-slate-500 transition hover:border-sky-300 hover:bg-white hover:text-sky-700"
              >
                <Plus className="h-3 w-3" />
                <span>{t.botFleet.group.addMember}</span>
              </button>
              {showAddGroupMemberMenu && (
                <>
                  <button
                    type="button"
                    aria-label="Close add member menu"
                    onClick={() => setShowAddGroupMemberMenu(false)}
                    className="fixed inset-0 z-40 cursor-default"
                  />
                  <div className="absolute top-full left-0 z-50 mt-1 max-h-64 w-64 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
                    {agents.map((ag) => {
                      const count = task.groupConfig!.members.filter(
                        (m) => m.agentId === ag.id
                      ).length;
                      const elig = eligibilityByAgentId.get(ag.id);
                      const isEligible = elig ? elig.eligible : ag.available && ag.authStatus === 'ready';
                      const statusLabel = elig
                        ? locale === 'zh'
                          ? elig.quotaLabelZh
                          : elig.quotaLabelEn
                        : ag.available
                          ? locale === 'zh'
                            ? '可用'
                            : 'Ready'
                          : locale === 'zh'
                            ? '未安装'
                            : 'Not installed';
                      return (
                        <button
                          key={ag.id}
                          type="button"
                          disabled={!isEligible}
                          title={elig ? (locale === 'zh' ? elig.reasonZh : elig.reasonEn) : ag.label}
                          onClick={async () => {
                            if (!isEligible) return;
                            setShowAddGroupMemberMenu(false);
                            setAddMemberError(null);
                            const existingHandles = new Set(
                              task.groupConfig!.members.map((m) => m.handle.toLowerCase())
                            );
                            let handle = ag.id.toLowerCase();
                            let idx = 2;
                            while (existingHandles.has(handle)) {
                              handle = `${ag.id.toLowerCase()}-${idx}`;
                              idx += 1;
                            }
                            const defaultProfile = elig?.viaProviderId
                              ? `provider:${elig.viaProviderId}`
                              : (quotas.find((q) => q.agentId === ag.id && q.isDefault)?.id ??
                                quotas.find((q) => q.agentId === ag.id)?.id ??
                                null);
                            const nextMember = {
                              id: `mbr-${ag.id}-${Date.now().toString(36)}`,
                              agentId: ag.id,
                              profileId: defaultProfile,
                              model: ag.defaultModel ?? null,
                              reasoningEffort:
                                settings.engines[ag.id]?.reasoningEffort ?? ('medium' as const),
                              name: count === 0 ? ag.label : `${ag.label} #${count + 1}`,
                              handle,
                              roleSummary: '',
                              enabled: true
                            };
                            try {
                              await api.updateTask(task.id, {
                                groupConfig: {
                                  ...task.groupConfig!,
                                  members: [...task.groupConfig!.members, nextMember]
                                }
                              });
                            } catch (err) {
                              setAddMemberError(err instanceof Error ? err.message : String(err));
                            }
                          }}
                          className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11.5px] transition ${
                            isEligible
                              ? 'text-slate-700 hover:bg-sky-50'
                              : 'cursor-not-allowed text-slate-400 opacity-60'
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <AgentBrandIcon agentId={ag.id} size={13} />
                            <span className="truncate font-medium">{ag.label}</span>
                          </span>
                          <span className="flex shrink-0 items-center gap-1">
                            {statusLabel && (
                              <span
                                className={`rounded-full px-1.5 py-0 text-[9.5px] font-medium ${
                                  isEligible
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : elig?.reasonCode === 'quota_exhausted'
                                      ? 'bg-rose-50 text-rose-700'
                                      : 'bg-slate-100 text-slate-500'
                                }`}
                              >
                                {statusLabel}
                              </span>
                            )}
                            {count > 0 && (
                              <span className="rounded bg-slate-100 px-1.5 text-[10px] text-slate-500">
                                +{count}
                              </span>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
            {addMemberError && (
              <span className="rounded-md bg-rose-50 px-2 py-0.5 text-[10.5px] font-medium text-rose-700">
                {addMemberError}
              </span>
            )}
          </div>

          {/* Quick Rhythm, Shared State Board & Banter Toggles */}
          <div className="flex shrink-0 items-center gap-1.5">
            {(() => {
              const pinnedDecisions = task.groupConfig!.pinnedDecisions ?? [];
              const claims = task.groupConfig!.claims ?? [];
              const activeClaimsCount = claims.filter(
                (c) => c.status === 'claimed' || c.status === 'running'
              ).length;
              const taskNodesList = nodesByTask[task.id] ?? [];
              let latestClearNodeTime = '';
              const preClearNodeIds = new Set<string>();
              let latestClearIdx = -1;
              for (let i = taskNodesList.length - 1; i >= 0; i -= 1) {
                if (taskNodesList[i].meta?.sessionCleared) {
                  latestClearIdx = i;
                  latestClearNodeTime = taskNodesList[i].createdAt;
                  break;
                }
              }
              if (latestClearIdx >= 0) {
                for (let i = 0; i <= latestClearIdx; i += 1) {
                  preClearNodeIds.add(taskNodesList[i].id);
                }
              }
              const rawArtifacts = (artifactsByTask[task.id] ?? []).filter((art) => {
                if (latestClearIdx < 0) return true;
                if (art.sourceNodeId && preClearNodeIds.has(art.sourceNodeId)) return false;
                return !latestClearNodeTime || art.createdAt > latestClearNodeTime;
              });
              const uniqueArtifacts: Array<{ filePath: string; changeType: string }> = [];
              const seenArtPaths = new Set<string>();
              for (const art of [...rawArtifacts].reverse()) {
                if (!art.filePath || seenArtPaths.has(art.filePath)) continue;
                seenArtPaths.add(art.filePath);
                uniqueArtifacts.push({ filePath: art.filePath, changeType: art.changeType });
                if (uniqueArtifacts.length >= 6) break;
              }
              const boardBadgeCount =
                pinnedDecisions.length + activeClaimsCount + uniqueArtifacts.length;

              const handleAddDecision = async () => {
                const text = decisionDraft.trim();
                if (text.length < 3 || pinningDecision) return;
                setPinningDecision(true);
                try {
                  await api.pinAgentGroupDecision(task.id, { content: text });
                  setDecisionDraft('');
                } finally {
                  setPinningDecision(false);
                }
              };

              return (
                <>
                  <button
                    type="button"
                    disabled={startingNewTopic}
                    onClick={async () => {
                      if (startingNewTopic) return;
                      setStartingNewTopic(true);
                      try {
                        await api.startNewAgentGroupTopic(task.id);
                      } finally {
                        setStartingNewTopic(false);
                      }
                    }}
                    title={t.botFleet.group.newTopicTip}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200/90 bg-white px-2 py-0.5 text-[10.5px] font-semibold text-slate-600 shadow-2xs transition hover:border-emerald-300 hover:bg-emerald-50/40 hover:text-emerald-700 disabled:opacity-50"
                  >
                    <MessageSquarePlus className="h-3 w-3 text-emerald-600" />
                    <span>{t.botFleet.group.newTopicBtn}</span>
                  </button>
                  <div className="relative">
                  <button
                    type="button"
                    onClick={() => setStateBoardOpen((v) => !v)}
                    title={t.botFleet.group.stateBoardTitle}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10.5px] font-semibold shadow-2xs transition ${
                      stateBoardOpen || boardBadgeCount > 0
                        ? 'border-amber-200/90 bg-amber-50/80 text-amber-800 hover:border-amber-300'
                        : 'border-slate-200/90 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-800'
                    }`}
                  >
                    <ClipboardList className="h-3 w-3 text-amber-600" />
                    <span>{t.botFleet.group.stateBoardButton}</span>
                    {boardBadgeCount > 0 && (
                      <span className="rounded-full bg-amber-200/75 px-1.5 text-[9.5px] font-bold text-amber-900">
                        {boardBadgeCount}
                      </span>
                    )}
                  </button>

                  {stateBoardOpen && (
                    <>
                      <button
                        type="button"
                        aria-label="Close shared state board"
                        onClick={() => setStateBoardOpen(false)}
                        className="fixed inset-0 z-30 cursor-default"
                      />
                      <div className="absolute right-0 top-full z-40 mt-1.5 w-[356px] max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200/90 bg-white/98 p-3.5 text-left shadow-xl backdrop-blur-md">
                        <div className="mb-2.5 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-[12px] font-semibold text-slate-800">
                            <ClipboardList className="h-3.5 w-3.5 text-amber-600" />
                            <span>{t.botFleet.group.stateBoardTitle}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setStateBoardOpen(false)}
                            className="rounded-md p-0.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        {/* Pinned Decisions */}
                        <div className="mb-3">
                          <div className="mb-1.5 flex items-center gap-1 text-[10.5px] font-semibold text-slate-500">
                            <Pin className="h-3 w-3 text-amber-500" />
                            <span>{t.botFleet.group.pinnedTitle}</span>
                          </div>
                          {pinnedDecisions.length > 0 && (
                            <div className="mb-2 max-h-32 space-y-1.5 overflow-y-auto pr-0.5">
                              {pinnedDecisions.map((dec, idx) => (
                                <div
                                  key={dec.id}
                                  className="group flex items-start justify-between gap-2 rounded-xl border border-amber-100/90 bg-amber-50/45 px-2.5 py-1.5 text-[11px] leading-relaxed text-slate-700"
                                >
                                  <div className="min-w-0 flex-1">
                                    <span className="mr-1 font-semibold text-amber-700">
                                      {idx + 1}.
                                    </span>
                                    <span>{dec.content}</span>
                                    {dec.authorName && (
                                      <span className="ml-1.5 text-[10px] text-slate-400">
                                        · {dec.authorName}
                                      </span>
                                    )}
                                  </div>
                                  <button
                                    type="button"
                                    title={t.botFleet.group.unpinDecision}
                                    onClick={() => void api.unpinAgentGroupDecision(task.id, dec.id)}
                                    className="shrink-0 rounded p-0.5 text-slate-400 opacity-0 transition hover:bg-rose-50 hover:text-rose-600 group-hover:opacity-100"
                                  >
                                    <X className="h-3 w-3" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={decisionDraft}
                              onChange={(e) => setDecisionDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  void handleAddDecision();
                                }
                              }}
                              placeholder={t.botFleet.group.stateBoardDecisionPlaceholder}
                              className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1 text-[11px] text-slate-700 outline-none transition placeholder:text-slate-400 focus:border-amber-300 focus:bg-white"
                            />
                            <button
                              type="button"
                              disabled={decisionDraft.trim().length < 3 || pinningDecision}
                              onClick={() => void handleAddDecision()}
                              title={t.botFleet.group.pinDecision}
                              className="inline-flex h-6.5 w-6.5 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white transition hover:bg-slate-800 disabled:opacity-40"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Task Claims */}
                        {claims.length > 0 && (
                          <div className="mb-3 border-t border-slate-100 pt-2.5">
                            <div className="mb-1.5 text-[10.5px] font-semibold text-slate-500">
                              {t.botFleet.group.stateBoardClaimsTitle}
                            </div>
                            <div className="max-h-28 space-y-1 overflow-y-auto pr-0.5">
                              {claims.slice(-6).map((claim) => {
                                const statusText =
                                  claim.status === 'running' || claim.status === 'claimed'
                                    ? t.botFleet.group.stateBoardClaimRunning
                                    : claim.status === 'completed'
                                      ? t.botFleet.group.stateBoardClaimDone
                                      : claim.status === 'failed'
                                        ? t.botFleet.group.stateBoardClaimFailed
                                        : t.botFleet.group.stateBoardClaimReleased;
                                const statusCls =
                                  claim.status === 'running' || claim.status === 'claimed'
                                    ? 'bg-sky-50 text-sky-700 border-sky-200/80'
                                    : claim.status === 'completed'
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                                      : 'bg-slate-100 text-slate-500 border-slate-200';
                                return (
                                  <div
                                    key={claim.id}
                                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/60 px-2 py-1 text-[10.5px]"
                                  >
                                    <div className="flex min-w-0 items-center gap-1.5">
                                      <AgentBrandIcon agentId={claim.claimedByAgentId} size={13} />
                                      <span className="truncate font-medium text-slate-700">
                                        {claim.title}
                                      </span>
                                    </div>
                                    <span
                                      className={`shrink-0 rounded-md border px-1.5 py-0.25 text-[9.5px] font-semibold ${statusCls}`}
                                    >
                                      {statusText}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {/* Recent Artifacts */}
                        {uniqueArtifacts.length > 0 && (
                          <div className="border-t border-slate-100 pt-2.5">
                            <div className="mb-1.5 flex items-center gap-1 text-[10.5px] font-semibold text-slate-500">
                              <FileText className="h-3 w-3 text-slate-400" />
                              <span>{t.botFleet.group.stateBoardArtifactsTitle}</span>
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {uniqueArtifacts.map((art) => (
                                <span
                                  key={art.filePath}
                                  title={art.filePath}
                                  className="inline-flex max-w-full items-center gap-1 truncate rounded-md border border-slate-200/80 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-600"
                                >
                                  <span className="truncate">{art.filePath}</span>
                                </span>
                              ))}
                            </div>
                          </div>
                        )}

                        {pinnedDecisions.length === 0 &&
                          claims.length === 0 &&
                          uniqueArtifacts.length === 0 && (
                            <p className="text-[10.5px] text-slate-400">
                              {t.botFleet.group.stateBoardEmpty}
                            </p>
                          )}
                      </div>
                    </>
                  )}
                </div>
                </>
              );
            })()}

            <button
              type="button"
              onClick={() => {
                const currentMode = task.groupConfig!.roundMode ?? 'parallel_burst';
                const nextMode =
                  currentMode === 'parallel_burst' ? 'rolling_roundtable' : 'parallel_burst';
                void api.updateTask(task.id, {
                  groupConfig: { ...task.groupConfig!, roundMode: nextMode }
                });
              }}
              title={t.botFleet.group.roundModeLabel}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200/90 bg-white px-2 py-0.5 text-[10.5px] font-semibold text-slate-700 shadow-2xs transition hover:border-sky-300 hover:text-sky-700"
            >
              <Users className="h-3 w-3 text-sky-500" />
              <span>
                {(task.groupConfig.roundMode ?? 'parallel_burst') === 'parallel_burst'
                  ? t.botFleet.group.roundModeParallel
                  : t.botFleet.group.roundModeRolling}
              </span>
            </button>

            <select
              value={task.groupConfig.banterMode ?? 'smart_pick'}
              onChange={(e) => {
                const val = e.target.value as 'all_chime_in' | 'smart_pick' | 'off';
                void api.updateTask(task.id, {
                  groupConfig: { ...task.groupConfig!, banterMode: val }
                });
              }}
              title={t.botFleet.group.banterModeLabel}
              className="rounded-lg border border-slate-200/90 bg-white px-2 py-0.5 text-[10.5px] font-semibold text-slate-700 shadow-2xs outline-none transition hover:border-violet-300"
            >
              <option value="smart_pick">💬 {t.botFleet.group.banterModeSmart}</option>
              <option value="all_chime_in">💬 {t.botFleet.group.banterModeAll}</option>
              <option value="off">{t.botFleet.group.banterModeOff}</option>
            </select>

            {(task.groupConfig.banterMode ?? 'smart_pick') !== 'off' && (
              <select
                value={task.groupConfig.depthMode ?? 'natural'}
                onChange={(e) => {
                  const val = e.target.value as 'concise' | 'natural' | 'deep';
                  void api.updateTask(task.id, {
                    groupConfig: { ...task.groupConfig!, depthMode: val }
                  });
                }}
                title={t.botFleet.group.depthModeLabel}
                className="rounded-lg border border-slate-200/90 bg-white px-2 py-0.5 text-[10.5px] font-semibold text-slate-700 shadow-2xs outline-none transition hover:border-sky-300"
              >
                <option value="concise">{t.botFleet.group.depthModeConcise}</option>
                <option value="natural">{t.botFleet.group.depthModeNatural}</option>
                <option value="deep">{t.botFleet.group.depthModeDeep}</option>
              </select>
            )}
          </div>
        </div>
      )}

      {/* Workspace Multi-Agent Tab Bar (when coordinator + workers share this topic) */}
      {rootTopic && childSubTopics.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-200/75 bg-slate-50/80 px-3.5 py-1.5 text-[11px]">
          {[rootTopic, ...childSubTopics].map((member, idx) => {
            const isCoordinator = idx === 0;
            const isActive = member.id === task.id;
            const isMemberRunning =
              member.status === 'running' ||
              (runsByTask[member.id] ?? []).some(
                (r) => r.status === 'running' || r.status === 'queued'
              );
            return (
              <button
                key={member.id}
                type="button"
                onClick={() => void selectTask(member.id)}
                className={`relative inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium transition ${
                  isActive
                    ? 'border-transparent text-slate-900'
                    : 'border-transparent bg-transparent text-slate-600 hover:border-slate-200 hover:bg-white/80 hover:text-slate-900'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="chat-workspace-member-pill"
                    transition={silkSnappySpring}
                    className="absolute inset-0 rounded-lg border border-sky-300/90 bg-white shadow-2xs"
                  />
                )}
                <span className="relative z-10 inline-flex items-center gap-1.5">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      isMemberRunning
                        ? 'bg-sky-500 animate-pulse'
                        : member.status === 'failed'
                          ? 'bg-rose-500'
                          : 'bg-emerald-500'
                    }`}
                  />
                  <AgentBrandIcon agentId={member.activeAgentId} size={12} />
                  <span className="max-w-[130px] truncate">{member.title}</span>
                  {isCoordinator && (
                    <span className="rounded bg-slate-100 px-1 py-0 text-[9.5px] font-semibold text-slate-500">
                      {locale === 'zh' ? '主控' : 'Lead'}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => {
              setForkFromNodeId(null);
              setSubTopicModalOpen(true);
            }}
            title={
              locale === 'zh' ? '在当前工作区添加协作 Agent' : 'Add collaborating worker agent'
            }
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-dashed border-slate-300 px-2 py-1 text-[10.5px] font-medium text-slate-500 transition hover:border-sky-300 hover:bg-white hover:text-sky-700"
          >
            <Plus className="h-3 w-3" />
            <span>{locale === 'zh' ? '协作 Agent' : 'Worker'}</span>
          </button>
        </div>
      )}

      {(() => {
        const isSplitActive = Boolean(splitMode && rootTopic && childSubTopics.length > 0);
        const primaryTask = isSplitActive && rootTopic ? rootTopic : task;
        return (
          <div className="flex min-h-0 flex-1 overflow-hidden">
            {/* Primary Conversation Column — kept mounted across split-mode toggles */}
            <motion.div
              key={primaryTask.id}
              variants={taskSwitchVariants}
              initial="initial"
              animate="animate"
              className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
            >
              <SessionConversationPane
                task={primaryTask}
                variant="full"
                showHandoverExternal={isAgentGroup ? false : showHandover}
                onCloseHandoverExternal={() => setShowHandover(false)}
                onForkToSubTopic={
                  isAgentGroup
                    ? undefined
                    : (nodeId) => {
                        setForkFromNodeId(nodeId);
                        setSubTopicModalOpen(true);
                      }
                }
              />
            </motion.div>

            {/* Right: Parallel Worker Split Panes (Desktop Only, Zero-Reflow Rail Glide) */}
            <AnimatePresence initial={false}>
              {isSplitActive && (
                <motion.div
                  key="chat-parallel-workers-rail"
                  initial={{ width: 0, opacity: 0 }}
                  animate={{ width: '46%', opacity: 1 }}
                  exit={{
                    width: 0,
                    opacity: 0,
                    transition: { duration: 0.17, ease: SILK_EXIT_EASE }
                  }}
                  transition={silkPanelSpring}
                  className="hidden max-w-[640px] shrink-0 overflow-hidden border-l border-slate-200/90 bg-white md:flex"
                >
                  <div className="flex h-full w-full min-w-[340px] flex-col divide-y divide-slate-200/80 overflow-hidden">
                    {childSubTopics.slice(0, 2).map((worker) => {
                      const workerRunning = (runsByTask[worker.id] ?? []).some(
                        (r) => r.status === 'running'
                      );
                      return (
                        <div
                          key={worker.id}
                          className="flex min-h-0 flex-1 flex-col overflow-hidden"
                        >
                          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200/75 bg-slate-50/90 px-3 py-1.5 text-[11px]">
                            <div className="flex min-w-0 items-center gap-1.5">
                              <AgentBrandIcon agentId={worker.activeAgentId} size={13} />
                              <span className="truncate font-semibold text-slate-800">
                                {worker.title}
                              </span>
                              <span className="rounded bg-white px-1.5 py-0 font-mono text-[9.5px] text-slate-500 ring-1 ring-slate-200/70">
                                {worker.activeAgentId}
                              </span>
                              {workerRunning && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-1.5 py-0 text-[9.5px] font-semibold text-sky-700">
                                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-sky-500" />
                                  {locale === 'zh' ? '工作中' : 'Working'}
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setSplitMode(false);
                                void selectTask(worker.id);
                              }}
                              title={locale === 'zh' ? '全屏查看此协作 Agent' : 'Focus this worker'}
                              className="rounded p-1 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700"
                            >
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--surface-inspector)]">
                            <SessionConversationPane key={worker.id} task={worker} variant="full" />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })()}

      <SubTopicCreateModal
        open={subTopicModalOpen}
        parentTask={parentTask ?? task}
        defaultKind={forkFromNodeId ? 'fork' : 'branch'}
        forkFromNodeId={forkFromNodeId}
        onClose={() => {
          setSubTopicModalOpen(false);
          setForkFromNodeId(null);
        }}
      />
      <MergeWorktreeModal
        open={mergeWorktreeOpen}
        task={task}
        onClose={() => setMergeWorktreeOpen(false)}
      />
    </div>
  );
}
