import {
  ArrowRightLeft,
  ArrowUpRight,
  ChevronRight,
  Columns2,
  GitMerge,
  LayoutGrid,
  Merge,
  Pencil,
  Play,
  Plus,
  Sparkles,
  Square
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../api';
import { useI18n } from '../i18n';
import { usePhasorStore } from '../store';
import { AgentBrandIcon } from './AgentBrandIcon';
import { MergeWorktreeModal } from './MergeWorktreeModal';
import { PhasorLogo } from './PhasorLogo';
import { SessionConversationPane } from './SessionConversationPane';
import { SubTopicCreateModal } from './SubTopicCreateModal';

export function ChatView() {
  const {
    tasks,
    selectedTaskId,
    runsByTask,
    agents,
    selectTask,
    hydrateTasks,
    openProcessTreeInInspector,
    setShowCreateModal,
    stopRun,
    promoteSessionToTask,
    mergeSubTopicToParent,
    openTopicTreeOnCanvas
  } = usePhasorStore();
  const { t, locale } = useI18n();
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [mergeWorktreeOpen, setMergeWorktreeOpen] = useState(false);
  const [splitMode, setSplitMode] = useState(false);

  const task = tasks.find((item) => item.id === selectedTaskId);
  const parentTask = task?.parentTaskId ? tasks.find((item) => item.id === task.parentTaskId) : null;
  const rootTopic = parentTask ?? task ?? null;
  const childSubTopics = rootTopic
    ? tasks.filter((item) => item.parentTaskId === rootTopic.id && !item.archived)
    : [];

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
  const [showHandover, setShowHandover] = useState(false);
  const [subTopicModalOpen, setSubTopicModalOpen] = useState(false);
  const [forkFromNodeId, setForkFromNodeId] = useState<string | null>(null);
  const [mergingBack, setMergingBack] = useState(false);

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
    return (
      <div className="phasor-grid-bg flex flex-1 flex-col items-center justify-center overflow-y-auto p-8">
        <div className="phasor-animate-in w-full max-w-2xl space-y-6">
          <div className="text-center">
            <div className="mx-auto mb-3 flex justify-center">
              <PhasorLogo size={52} />
            </div>
            <div className="mx-auto mb-3 inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-white/90 px-3 py-1 text-[11px] font-medium text-sky-700 shadow-xs">
              <Sparkles className="h-3.5 w-3.5 text-sky-500" />
              {t.chat.welcomeBadge}
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              {t.chat.welcomeTitle}
            </h1>
            <p className="mt-1.5 text-sm text-slate-500">
              {t.chat.welcomeDesc}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
            {agents.map((a) => (
              <div
                key={a.id}
                className="inline-flex items-center gap-2 rounded-full border border-slate-200/90 bg-white/90 px-3 py-1.5 text-xs shadow-2xs"
              >
                <AgentBrandIcon agentId={a.id} size={14} />
                <span className="font-medium text-slate-700">{a.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                    a.authStatus === 'ready'
                      ? 'bg-emerald-50 text-emerald-700'
                      : a.authStatus === 'not_installed'
                        ? 'bg-slate-100 text-slate-400'
                        : 'bg-amber-50 text-amber-700'
                  }`}
                >
                  {t.composer.authBadges[a.authStatus]}
                </span>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
            <button
              disabled={bootingQuick}
              onClick={() => void launchQuickDemo('tree')}
              className="phasor-card phasor-card-hover flex flex-col items-start rounded-2xl p-4 text-left disabled:opacity-50"
            >
              <span className="mb-3 flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
                <Play className="h-4 w-4" />
              </span>
              <div className="text-sm font-semibold text-slate-900">{t.chat.demoTreeTitle}</div>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                {t.chat.demoTreeDesc}
              </p>
            </button>

            <button
              disabled={bootingQuick}
              onClick={() => void launchQuickDemo('quota')}
              className="phasor-card phasor-card-hover flex flex-col items-start rounded-2xl p-4 text-left disabled:opacity-50"
            >
              <span className="mb-3 flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                <ArrowRightLeft className="h-4 w-4" />
              </span>
              <div className="text-sm font-semibold text-slate-900">{t.chat.demoQuotaTitle}</div>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                {t.chat.demoQuotaDesc}
              </p>
            </button>

            <button
              onClick={() => setShowCreateModal(true)}
              className="phasor-card phasor-card-hover flex flex-col items-start rounded-2xl p-4 text-left"
            >
              <span className="mb-3 flex h-9 w-9 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
                <Plus className="h-4 w-4" />
              </span>
              <div className="text-sm font-semibold text-slate-900">{t.chat.demoCustomTitle}</div>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                {t.chat.demoCustomDesc}
              </p>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-white">
      <div className="relative flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-white/90 px-3.5 py-2 text-xs backdrop-blur-md sm:px-5 sm:py-2.5">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          {parentTask && (
            <button
              type="button"
              onClick={() => void selectTask(parentTask.id)}
              title={t.sidebar.backToParent}
              className="inline-flex max-w-[160px] items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600 transition hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700"
            >
              <span className="truncate">{parentTask.title}</span>
              <ChevronRight className="h-3 w-3 shrink-0 text-slate-400" />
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
              className="w-56 rounded-lg border border-sky-400 bg-white px-2 py-0.5 text-sm font-semibold text-slate-900 outline-none ring-2 ring-sky-500/15"
            />
          ) : (
            <button
              type="button"
              onClick={() => {
                setTitleDraft(task.title);
                setEditingTitle(true);
              }}
              title={locale === 'zh' ? '点击修改标题' : 'Click to rename'}
              className="group/title inline-flex max-w-[260px] items-center gap-1 rounded-lg px-1.5 py-0.5 text-left transition hover:bg-slate-100"
            >
              <span className="truncate text-sm font-semibold text-slate-900">{task.title}</span>
              <Pencil className="h-3 w-3 shrink-0 text-slate-400 opacity-0 transition group-hover/title:opacity-100" />
            </button>
          )}
          {task.parentTaskId && (
            <span className="inline-flex shrink-0 items-center rounded-md border border-violet-200/80 bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700">
              {task.subTopicKind === 'fork'
                ? t.sidebar.forkBadge
                : task.subTopicKind === 'delegate'
                  ? t.sidebar.delegateBadge
                  : t.sidebar.subTopicBadge}
            </span>
          )}
          {task.kind === 'session' ? (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-sky-200/80 bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700">
              {t.sidebar.sessionBadge}
            </span>
          ) : (
            <span className="max-w-[160px] truncate rounded-md border border-violet-200/80 bg-violet-50 px-2 py-0.5 font-mono text-[11px] font-medium text-violet-700">
              {task.branchName}
            </span>
          )}
          <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-sky-200/80 bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700">
            <AgentBrandIcon agentId={task.activeAgentId} size={13} />
            {task.activeAgentId}
          </span>
          {activeRun && (
            <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-sky-200 bg-sky-50/90 px-2 py-0.5 text-[10px] font-semibold text-sky-700">
              <span className="h-1.5 w-1.5 rounded-full bg-sky-500 phasor-orb-pulse" />
              <span className="phasor-shimmer-text">{t.trace.runningNow}</span>
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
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
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 font-medium text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-50"
                >
                  <Merge className="h-3.5 w-3.5" />
                  {hasIsolatedSubBranch ? t.sidebar.mergeBranchToParent : t.sidebar.mergeToParent}
                </button>
              );
            })()
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setForkFromNodeId(null);
                  setSubTopicModalOpen(true);
                }}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 transition hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700"
              >
                <Plus className="h-3.5 w-3.5" />
                {t.sidebar.newSubTopic}
              </button>
              {childSubTopics.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => setSplitMode((v) => !v)}
                    title={locale === 'zh' ? '同工作区分屏并排查看主控与协作 Agent' : 'Split view coordinator & workers'}
                    className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 py-1.5 font-medium transition ${
                      splitMode
                        ? 'border-sky-400 bg-sky-600 text-white shadow-2xs'
                        : 'border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100'
                    }`}
                  >
                    <Columns2 className="h-3.5 w-3.5" />
                    <span>{locale === 'zh' ? `分屏协作 (${childSubTopics.length + 1})` : `Split (${childSubTopics.length + 1})`}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openTopicTreeOnCanvas(rootTopic!.id)}
                    title={t.sidebar.openTreeOnCanvas}
                    className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 font-medium text-indigo-700 transition hover:bg-indigo-100"
                  >
                    <LayoutGrid className="h-3.5 w-3.5" />
                    {t.sidebar.openTreeOnCanvas}
                  </button>
                </>
              )}
            </>
          )}
          {task.kind === 'session' && (
            <button
              type="button"
              onClick={() => void promoteSessionToTask(task.id)}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-violet-200 bg-violet-50 px-2.5 py-1.5 font-medium text-violet-700 transition hover:bg-violet-100"
            >
              <ArrowUpRight className="h-3.5 w-3.5" />
              {t.sidebar.promoteToTask}
            </button>
          )}
          {!parentTask && task.useWorktree && (
            <button
              type="button"
              onClick={() => setMergeWorktreeOpen(true)}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 font-medium text-emerald-700 transition hover:bg-emerald-100"
            >
              <GitMerge className="h-3.5 w-3.5" />
              <span>{locale === 'zh' ? '合并回主分支' : 'Merge to Main'}</span>
            </button>
          )}
          <button
            onClick={() => setShowHandover((v) => !v)}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200/90 bg-white px-3 py-1.5 font-medium text-slate-700 transition hover:border-sky-300 hover:bg-sky-50/50 hover:text-sky-800"
          >
            <ArrowRightLeft className="h-3.5 w-3.5 text-sky-600" />
            {t.chat.handoverBtn}
          </button>
          {activeRun && (
            <button
              onClick={() => void stopRun(activeRun.id, task.id)}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 font-medium text-rose-700 transition hover:bg-rose-100"
            >
              <Square className="h-3 w-3" />
              {t.chat.stopBtn}
            </button>
          )}
        </div>
        {activeRun && (
          <div className="pointer-events-none absolute right-0 bottom-0 left-0 h-[2px] phasor-header-laser" />
        )}
      </div>

      {/* Workspace Multi-Agent Tab Bar (when coordinator + workers share this topic) */}
      {rootTopic && childSubTopics.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-200/75 bg-slate-50/80 px-3.5 py-1.5 text-[11px]">
          {[rootTopic, ...childSubTopics].map((member, idx) => {
            const isCoordinator = idx === 0;
            const isActive = member.id === task.id;
            const isMemberRunning = (runsByTask[member.id] ?? []).some((r) => r.status === 'running');
            return (
              <button
                key={member.id}
                type="button"
                onClick={() => void selectTask(member.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium transition ${
                  isActive
                    ? 'border-sky-300 bg-white text-slate-900 shadow-2xs'
                    : 'border-transparent bg-transparent text-slate-600 hover:border-slate-200 hover:bg-white/80 hover:text-slate-900'
                }`}
              >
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
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => {
              setForkFromNodeId(null);
              setSubTopicModalOpen(true);
            }}
            title={locale === 'zh' ? '在当前工作区添加协作 Agent' : 'Add collaborating worker agent'}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-dashed border-slate-300 px-2 py-1 text-[10.5px] font-medium text-slate-500 transition hover:border-sky-300 hover:bg-white hover:text-sky-700"
          >
            <Plus className="h-3 w-3" />
            <span>{locale === 'zh' ? '协作 Agent' : 'Worker'}</span>
          </button>
        </div>
      )}

      {splitMode && rootTopic && childSubTopics.length > 0 ? (
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {/* Left: Coordinator */}
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
            <SessionConversationPane
              task={rootTopic}
              variant="full"
              showHandoverExternal={showHandover}
              onCloseHandoverExternal={() => setShowHandover(false)}
              onForkToSubTopic={(nodeId) => {
                setForkFromNodeId(nodeId);
                setSubTopicModalOpen(true);
              }}
            />
          </div>
          {/* Right: Parallel Worker Panes */}
          <div className="flex w-[46%] min-w-[340px] max-w-[640px] shrink-0 flex-col divide-y divide-slate-200/80 overflow-hidden border-l border-slate-200/90 bg-white">
            {childSubTopics.slice(0, 2).map((worker) => {
              const workerRunning = (runsByTask[worker.id] ?? []).some((r) => r.status === 'running');
              return (
                <div key={worker.id} className="flex min-h-0 flex-1 flex-col overflow-hidden">
                  <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200/75 bg-slate-50/90 px-3 py-1.5 text-[11px]">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <AgentBrandIcon agentId={worker.activeAgentId} size={13} />
                      <span className="truncate font-semibold text-slate-800">{worker.title}</span>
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
                  <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[#F7F8FA]">
                    <SessionConversationPane task={worker} variant="full" />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <SessionConversationPane
          task={task}
          variant="full"
          showHandoverExternal={showHandover}
          onCloseHandoverExternal={() => setShowHandover(false)}
          onForkToSubTopic={(nodeId) => {
            setForkFromNodeId(nodeId);
            setSubTopicModalOpen(true);
          }}
        />
      )}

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
