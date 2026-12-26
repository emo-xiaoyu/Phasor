import type { AgentId, ArenaContestant, ArenaSession } from '@phasor/protocol';
import {
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Columns2,
  ExternalLink,
  FileDiff,
  FlaskConical,
  FolderGit2,
  GitBranch,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  Trophy,
  X,
  XCircle
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { api, pickLocalFolder } from '../api';
import { useI18n } from '../i18n';
import { modalBackdropVariants, modalPanelVariants } from '../lib/motion';
import { usePhasorStore } from '../store';
import { AgentBrandIcon } from './AgentBrandIcon';
import { CodeDiffViewer } from './CodeDiffViewer';

function formatDuration(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return '—';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  const sec = ms / 1000;
  if (sec < 60) return `${sec.toFixed(1)}s`;
  const min = Math.floor(sec / 60);
  const rem = Math.round(sec % 60);
  return `${min}m ${rem}s`;
}

function formatTokens(input: number, output: number): string {
  const total = input + output;
  if (total === 0) return '0';
  if (total >= 1_000_000) return `${(total / 1_000_000).toFixed(2)}M`;
  if (total >= 1_000) return `${(total / 1_000).toFixed(1)}K`;
  return String(total);
}

function formatCost(usd: number): string {
  if (!usd || usd <= 0) return '$0.00';
  if (usd < 0.01) return `$${usd.toFixed(4)}`;
  return `$${usd.toFixed(2)}`;
}

export function ArenaModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { locale } = useI18n();
  const isZh = locale === 'zh';

  const { agents, tasks, selectedTaskId, selectTask, setViewMode, hydrateTasks } = usePhasorStore(
    useShallow((s) => ({
      agents: s.agents,
      tasks: s.tasks,
      selectedTaskId: s.selectedTaskId,
      selectTask: s.selectTask,
      setViewMode: s.setViewMode,
      hydrateTasks: s.hydrateTasks
    }))
  );

  const activeTask = useMemo(
    () => tasks.find((t) => t.id === selectedTaskId) ?? tasks[0] ?? null,
    [tasks, selectedTaskId]
  );

  const [arenas, setArenas] = useState<ArenaSession[]>([]);
  const [selectedArenaId, setSelectedArenaId] = useState<string | null>(null);
  const [activeArena, setActiveArena] = useState<ArenaSession | null>(null);
  const [creatingNew, setCreatingNew] = useState(false);
  const [loadingList, setLoadingList] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [adoptingTaskId, setAdoptingTaskId] = useState<string | null>(null);
  const [runningTests, setRunningTests] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  // Create form state
  const [title, setTitle] = useState('');
  const [prompt, setPrompt] = useState('');
  const [repoPath, setRepoPath] = useState('');
  const [baseBranch, setBaseBranch] = useState('');
  const [testCommand, setTestCommand] = useState('');
  const [selectedAgents, setSelectedAgents] = useState<AgentId[]>([]);
  const [cleanupLosers, setCleanupLosers] = useState(true);

  // Diff comparison state
  const [diffPrimaryTaskId, setDiffPrimaryTaskId] = useState<string | null>(null);
  const [diffCompareTaskId, setDiffCompareTaskId] = useState<string | null>(null);
  const [sideBySideDiff, setSideBySideDiff] = useState(false);
  const [expandedTestTaskId, setExpandedTestTaskId] = useState<string | null>(null);

  const availableAgents = useMemo(() => {
    const installed = agents.filter((a) => a.available || a.id === 'simulator');
    return installed.length >= 2 ? installed : agents;
  }, [agents]);

  // Seed default repo path and 2 default contestants when opening
  useEffect(() => {
    if (!open) return;
    if (!repoPath && activeTask?.repoPath) {
      setRepoPath(activeTask.repoPath);
    }
    if (selectedAgents.length < 2 && availableAgents.length >= 2) {
      const defaults = availableAgents
        .filter((a) => a.id !== 'simulator')
        .slice(0, 2)
        .map((a) => a.id);
      if (defaults.length < 2) {
        for (const a of availableAgents) {
          if (!defaults.includes(a.id) && defaults.length < 2) defaults.push(a.id);
        }
      }
      setSelectedAgents(defaults);
    }
  }, [open, activeTask?.repoPath, repoPath, availableAgents, selectedAgents.length]);

  const loadArenaList = useCallback(async () => {
    setLoadingList(true);
    try {
      const res = await api.listArenas();
      setArenas(res.arenas);
      setSelectedArenaId((prev) => {
        if (prev && res.arenas.some((a) => a.id === prev)) return prev;
        if (res.arenas.length > 0) return res.arenas[0].id;
        return null;
      });
      if (res.arenas.length === 0) {
        setCreatingNew(true);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingList(false);
    }
  }, []);

  const loadArenaDetail = useCallback(async (id: string) => {
    try {
      const detail = await api.getArena(id, true);
      setActiveArena(detail);
      setArenas((prev) => prev.map((a) => (a.id === detail.id ? { ...a, ...detail } : a)));
      setDiffPrimaryTaskId((prev) => {
        if (prev && detail.contestants.some((c) => c.taskId === prev)) return prev;
        return detail.contestants[0]?.taskId ?? null;
      });
      setDiffCompareTaskId((prev) => {
        if (prev && detail.contestants.some((c) => c.taskId === prev)) return prev;
        return detail.contestants[1]?.taskId ?? null;
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setNoticeMsg(null);
    void loadArenaList();
  }, [open, loadArenaList]);

  useEffect(() => {
    if (!open || !selectedArenaId || creatingNew) return;
    void loadArenaDetail(selectedArenaId);
  }, [open, selectedArenaId, creatingNew, loadArenaDetail]);

  // Live poll while arena is running
  useEffect(() => {
    if (!open || !activeArena || creatingNew) return;
    const isLive =
      activeArena.status === 'running' ||
      activeArena.contestants.some(
        (c) => c.status === 'queued' || c.status === 'running' || c.testStatus === 'running'
      );
    if (!isLive) return;
    const timer = setInterval(() => {
      void loadArenaDetail(activeArena.id);
    }, 2500);
    return () => clearInterval(timer);
  }, [open, activeArena, creatingNew, loadArenaDetail]);

  // Esc to close
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const toggleContestantAgent = (agentId: AgentId) => {
    setSelectedAgents((prev) => {
      if (prev.includes(agentId)) {
        return prev.filter((id) => id !== agentId);
      }
      if (prev.length >= 4) return prev;
      return [...prev, agentId];
    });
  };

  const handleBrowseRepo = async () => {
    const picked = await pickLocalFolder(repoPath || undefined);
    if (picked.path) setRepoPath(picked.path);
  };

  const handleLaunchArena = async () => {
    if (!title.trim() || !prompt.trim() || !repoPath.trim() || selectedAgents.length < 2) {
      setErrorMsg(
        isZh
          ? '请填写标题、需求说明、仓库目录，并至少选择 2 个参赛引擎。'
          : 'Please provide a title, prompt, repository path, and select at least 2 agents.'
      );
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const created = await api.createArena({
        title: title.trim(),
        prompt: prompt.trim(),
        repoPath: repoPath.trim(),
        baseBranch: baseBranch.trim() || null,
        testCommand: testCommand.trim() || null,
        agents: selectedAgents.map((agentId) => ({ agentId }))
      });
      setArenas((prev) => [created, ...prev]);
      setSelectedArenaId(created.id);
      setActiveArena(created);
      setCreatingNew(false);
      setTitle('');
      setPrompt('');
      void hydrateTasks(created.contestants.map((c) => c.taskId));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdoptWinner = async (contestant: ArenaContestant) => {
    if (!activeArena) return;
    setAdoptingTaskId(contestant.taskId);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await api.adoptArenaWinner(activeArena.id, {
        winnerTaskId: contestant.taskId,
        targetBranch: activeArena.baseBranch || null,
        cleanupLosers
      });
      setActiveArena(res.arena);
      setArenas((prev) => prev.map((a) => (a.id === res.arena.id ? res.arena : a)));
      setNoticeMsg(
        isZh
          ? `已将 ${contestant.agentId} 的方案合并至 ${res.mergeResult.targetBranch}${
              res.mergeResult.mergedCommit ? ` (${res.mergeResult.mergedCommit})` : ''
            }，并清理了 ${res.cleanedLoserTaskIds.length} 个未胜出 Worktree。`
          : `Merged ${contestant.agentId} into ${res.mergeResult.targetBranch}${
              res.mergeResult.mergedCommit ? ` (${res.mergeResult.mergedCommit})` : ''
            } and cleaned ${res.cleanedLoserTaskIds.length} loser worktree(s).`
      );
      void hydrateTasks(res.arena.contestants.map((c) => c.taskId));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setAdoptingTaskId(null);
    }
  };

  const handleRerunTests = async (taskId?: string) => {
    if (!activeArena) return;
    setRunningTests(true);
    setErrorMsg(null);
    try {
      const updated = await api.runArenaTests(activeArena.id, taskId);
      setActiveArena(updated);
      setArenas((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setRunningTests(false);
    }
  };

  const handleDeleteArena = async (id: string) => {
    try {
      await api.deleteArena(id);
      const remaining = arenas.filter((a) => a.id !== id);
      setArenas(remaining);
      if (selectedArenaId === id) {
        const nextId = remaining[0]?.id ?? null;
        setSelectedArenaId(nextId);
        if (!nextId) {
          setActiveArena(null);
          setCreatingNew(true);
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const primaryContestant =
    activeArena?.contestants.find((c) => c.taskId === diffPrimaryTaskId) ??
    activeArena?.contestants[0] ??
    null;
  const compareContestant =
    activeArena?.contestants.find((c) => c.taskId === diffCompareTaskId) ??
    activeArena?.contestants[1] ??
    null;

  const renderStatusPill = (status: ArenaContestant['status']) => {
    const map: Record<
      ArenaContestant['status'],
      { labelZh: string; labelEn: string; cls: string }
    > = {
      queued: { labelZh: '排队中', labelEn: 'Queued', cls: 'bg-slate-100 text-slate-600' },
      running: {
        labelZh: '实现中',
        labelEn: 'Running',
        cls: 'bg-sky-50 text-sky-700 ring-1 ring-sky-200'
      },
      completed: {
        labelZh: '已完成',
        labelEn: 'Ready',
        cls: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
      },
      failed: {
        labelZh: '失败',
        labelEn: 'Failed',
        cls: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200'
      },
      cancelled: {
        labelZh: '已取消',
        labelEn: 'Cancelled',
        cls: 'bg-slate-100 text-slate-500'
      },
      adopted: {
        labelZh: '胜出已采纳',
        labelEn: 'Adopted Winner',
        cls: 'bg-amber-50 text-amber-800 ring-1 ring-amber-300'
      },
      discarded: {
        labelZh: '已清理',
        labelEn: 'Cleaned',
        cls: 'bg-slate-100 text-slate-400'
      }
    };
    const item = map[status];
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium ${item.cls}`}
      >
        {status === 'running' && <Loader2 className="h-3 w-3 animate-spin" />}
        {status === 'adopted' && <Trophy className="h-3 w-3 text-amber-600" />}
        {isZh ? item.labelZh : item.labelEn}
      </span>
    );
  };

  const renderTestBadge = (c: ArenaContestant) => {
    if (c.testStatus === 'skipped') return null;
    const style =
      c.testStatus === 'passed'
        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
        : c.testStatus === 'failed'
          ? 'bg-rose-50 text-rose-700 border-rose-200'
          : c.testStatus === 'running'
            ? 'bg-sky-50 text-sky-700 border-sky-200'
            : 'bg-slate-50 text-slate-500 border-slate-200';
    return (
      <button
        type="button"
        onClick={() => setExpandedTestTaskId((prev) => (prev === c.taskId ? null : c.taskId))}
        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition hover:opacity-85 ${style}`}
      >
        {c.testStatus === 'passed' ? (
          <CheckCircle2 className="h-3 w-3" />
        ) : c.testStatus === 'failed' ? (
          <XCircle className="h-3 w-3" />
        ) : c.testStatus === 'running' ? (
          <Loader2 className="h-3 w-3 animate-spin" />
        ) : (
          <FlaskConical className="h-3 w-3" />
        )}
        <span>
          {c.testStatus === 'passed'
            ? isZh
              ? '测试通过'
              : 'Tests Passed'
            : c.testStatus === 'failed'
              ? isZh
                ? `测试失败 (${c.testExitCode ?? 1})`
                : `Tests Failed (${c.testExitCode ?? 1})`
              : c.testStatus === 'running'
                ? isZh
                  ? '测试中...'
                  : 'Testing...'
                : isZh
                  ? '待跑测试'
                  : 'Test Pending'}
        </span>
      </button>
    );
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="arena-modal-backdrop"
          variants={modalBackdropVariants}
          initial="hidden"
          animate="visible"
          exit="exit"
          className="fixed inset-0 z-[92] flex items-center justify-center bg-slate-900/30 p-3 backdrop-blur-[3px] sm:p-5"
          onMouseDown={onClose}
        >
          <motion.div
            key="arena-modal-panel"
            variants={modalPanelVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onMouseDown={(e) => e.stopPropagation()}
            className="flex h-[88vh] w-full max-w-[1360px] flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-[var(--surface-bg)] shadow-[0_24px_80px_-20px_rgba(15,23,42,0.28)]"
          >
            {/* Top Bar */}
            <header className="flex shrink-0 items-center justify-between border-b border-slate-200/80 bg-white px-5 py-3.5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 text-amber-600 ring-1 ring-amber-200/80">
                  <Trophy className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-[15px] font-semibold tracking-tight text-slate-900">
                    {isZh ? 'AI 方案擂台 · Agent Arena' : 'Agent Arena'}
                  </h2>
                  <p className="text-[11.5px] text-slate-500">
                    {isZh
                      ? '同一需求并行派发至 2–4 个引擎在隔离 Git Worktree 中实现并跑测，对比 Diff 与成本后一键采纳合入'
                      : 'Run 2–4 engines in parallel across isolated Git worktrees, compare diffs, tests & cost, and adopt the winner in one click'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCreatingNew(true);
                    setErrorMsg(null);
                    setNoticeMsg(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-[12px] font-medium text-white shadow-2xs transition hover:bg-slate-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{isZh ? '发起新擂台' : 'New Arena'}</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </header>

            {/* Body */}
            <div className="flex min-h-0 flex-1 overflow-hidden">
              {/* Left Arena History Rail */}
              <aside className="hidden w-[250px] shrink-0 flex-col border-r border-slate-200/80 bg-white/80 md:flex">
                <div className="flex items-center justify-between px-3.5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  <span>{isZh ? '擂台记录' : 'Arena Sessions'}</span>
                  <button
                    type="button"
                    onClick={() => void loadArenaList()}
                    className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    title={isZh ? '刷新列表' : 'Refresh'}
                  >
                    <RefreshCw className={`h-3 w-3 ${loadingList ? 'animate-spin' : ''}`} />
                  </button>
                </div>
                <div className="flex-1 space-y-1 overflow-y-auto px-2 pb-3">
                  {arenas.length === 0 && (
                    <div className="rounded-xl border border-dashed border-slate-200 px-3 py-6 text-center text-[12px] text-slate-400">
                      {isZh ? '暂无擂台记录，发起第一场多引擎比拼吧' : 'No arena sessions yet.'}
                    </div>
                  )}
                  {arenas.map((arena) => {
                    const selected = !creatingNew && selectedArenaId === arena.id;
                    return (
                      <div
                        key={arena.id}
                        onClick={() => {
                          setCreatingNew(false);
                          setSelectedArenaId(arena.id);
                          setErrorMsg(null);
                          setNoticeMsg(null);
                        }}
                        className={`group flex cursor-pointer items-start justify-between gap-2 rounded-xl px-3 py-2.5 transition ${
                          selected
                            ? 'bg-slate-900 text-white shadow-xs'
                            : 'text-slate-700 hover:bg-slate-100/90'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[12.5px] font-medium">{arena.title}</div>
                          <div
                            className={`mt-1 flex items-center gap-1.5 text-[10.5px] ${
                              selected ? 'text-slate-300' : 'text-slate-400'
                            }`}
                          >
                            <span>
                              {arena.contestants.length} {isZh ? '引擎' : 'agents'}
                            </span>
                            <span>·</span>
                            <span>
                              {arena.status === 'adopted'
                                ? isZh
                                  ? '已采纳'
                                  : 'Adopted'
                                : arena.status === 'running'
                                  ? isZh
                                    ? '进行中'
                                    : 'Running'
                                  : isZh
                                    ? '待评审'
                                    : 'Ready'}
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDeleteArena(arena.id);
                          }}
                          title={
                            isZh ? '删除擂台并清理 Worktree' : 'Delete arena & clean worktrees'
                          }
                          className={`rounded p-1 opacity-0 transition group-hover:opacity-100 ${
                            selected
                              ? 'text-slate-300 hover:bg-white/15 hover:text-white'
                              : 'text-slate-400 hover:bg-rose-50 hover:text-rose-600'
                          }`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </aside>

              {/* Main Workspace */}
              <main className="flex min-w-0 flex-1 flex-col overflow-y-auto p-5">
                {errorMsg && (
                  <div className="mb-4 flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[12.5px] text-rose-700">
                    <span>{errorMsg}</span>
                    <button
                      type="button"
                      onClick={() => setErrorMsg(null)}
                      className="text-rose-400 hover:text-rose-700"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                {noticeMsg && (
                  <div className="mb-4 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-[12.5px] text-emerald-800">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                      <span>{noticeMsg}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setNoticeMsg(null)}
                      className="text-emerald-500 hover:text-emerald-800"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                {creatingNew || !activeArena ? (
                  <div className="mx-auto w-full max-w-[780px] rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
                    <h3 className="text-[15px] font-semibold text-slate-900">
                      {isZh ? '发起多引擎方案擂台' : 'Launch a New Agent Arena'}
                    </h3>
                    <p className="mt-1 text-[12px] text-slate-500">
                      {isZh
                        ? '每个参赛引擎将自动在独立的 Git Worktree 分支上全自动实现并可选执行验证命令，互不干扰。'
                        : 'Each selected engine runs autonomously in its own isolated Git worktree branch with optional automated test verification.'}
                    </p>

                    <div className="mt-5 space-y-4">
                      <div>
                        <label className="block text-[12px] font-medium text-slate-700">
                          {isZh ? '擂台标题' : 'Arena Title'}
                        </label>
                        <input
                          type="text"
                          value={title}
                          onChange={(e) => setTitle(e.target.value)}
                          placeholder={
                            isZh
                              ? '例如：重构缓存淘汰策略并补齐边界单测'
                              : 'e.g. Refactor cache eviction policy with edge-case tests'
                          }
                          className="mt-1.5 w-full rounded-xl border border-slate-200 bg-[var(--surface-subtle)] px-3.5 py-2 text-[13px] text-slate-900 outline-none transition focus:border-slate-400 focus:bg-white"
                        />
                      </div>

                      <div>
                        <label className="block text-[12px] font-medium text-slate-700">
                          {isZh
                            ? '统一需求 Prompt（原样派发给所有参赛引擎）'
                            : 'Shared Task Prompt'}
                        </label>
                        <textarea
                          rows={4}
                          value={prompt}
                          onChange={(e) => setPrompt(e.target.value)}
                          placeholder={
                            isZh
                              ? '详细描述需求目标、约束条件与验收标准...'
                              : 'Describe requirements, constraints, and acceptance criteria...'
                          }
                          className="mt-1.5 w-full resize-y rounded-xl border border-slate-200 bg-[var(--surface-subtle)] px-3.5 py-2.5 text-[13px] text-slate-900 outline-none transition focus:border-slate-400 focus:bg-white"
                        />
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className="block text-[12px] font-medium text-slate-700">
                            {isZh ? '目标 Git 仓库目录' : 'Target Git Repository'}
                          </label>
                          <div className="mt-1.5 flex gap-1.5">
                            <input
                              type="text"
                              value={repoPath}
                              onChange={(e) => setRepoPath(e.target.value)}
                              placeholder="/path/to/repo"
                              className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-[var(--surface-subtle)] px-3 py-2 font-mono text-[12px] text-slate-800 outline-none focus:border-slate-400 focus:bg-white"
                            />
                            <button
                              type="button"
                              onClick={() => void handleBrowseRepo()}
                              className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[12px] font-medium text-slate-600 hover:bg-slate-50"
                            >
                              <FolderGit2 className="h-3.5 w-3.5" />
                              <span>{isZh ? '选择' : 'Browse'}</span>
                            </button>
                          </div>
                        </div>

                        <div>
                          <label className="block text-[12px] font-medium text-slate-700">
                            {isZh ? '基准分支（可选，默认当前 HEAD）' : 'Base Branch (Optional)'}
                          </label>
                          <input
                            type="text"
                            value={baseBranch}
                            onChange={(e) => setBaseBranch(e.target.value)}
                            placeholder={
                              isZh ? '留空自动使用当前分支' : 'Leave blank for current HEAD'
                            }
                            className="mt-1.5 w-full rounded-xl border border-slate-200 bg-[var(--surface-subtle)] px-3 py-2 font-mono text-[12px] text-slate-800 outline-none focus:border-slate-400 focus:bg-white"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[12px] font-medium text-slate-700">
                          {isZh
                            ? '自动验收测试命令（可选，每个引擎完成后自动在各自 Worktree 执行）'
                            : 'Verification Test Command (Optional — runs per worktree on completion)'}
                        </label>
                        <input
                          type="text"
                          value={testCommand}
                          onChange={(e) => setTestCommand(e.target.value)}
                          placeholder="pnpm test"
                          className="mt-1.5 w-full rounded-xl border border-slate-200 bg-[var(--surface-subtle)] px-3.5 py-2 font-mono text-[12px] text-slate-800 outline-none focus:border-slate-400 focus:bg-white"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between">
                          <label className="text-[12px] font-medium text-slate-700">
                            {isZh
                              ? `选择参赛引擎（已选 ${selectedAgents.length}/4，最少 2 个）`
                              : `Select Contestant Engines (${selectedAgents.length}/4, min 2)`}
                          </label>
                        </div>
                        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                          {availableAgents.map((agent) => {
                            const checked = selectedAgents.includes(agent.id);
                            return (
                              <button
                                key={agent.id}
                                type="button"
                                onClick={() => toggleContestantAgent(agent.id)}
                                className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-left transition ${
                                  checked
                                    ? 'border-slate-900 bg-slate-900 text-white shadow-2xs'
                                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                                }`}
                              >
                                <div className="flex min-w-0 items-center gap-2">
                                  <AgentBrandIcon agentId={agent.id} size={16} />
                                  <span className="truncate text-[12.5px] font-medium">
                                    {agent.label || agent.id}
                                  </span>
                                </div>
                                {checked && (
                                  <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-2">
                        {arenas.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setCreatingNew(false)}
                            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-[12.5px] font-medium text-slate-600 hover:bg-slate-50"
                          >
                            {isZh ? '取消' : 'Cancel'}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={submitting || selectedAgents.length < 2}
                          onClick={() => void handleLaunchArena()}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-5 py-2 text-[12.5px] font-semibold text-white shadow-xs transition hover:bg-slate-800 disabled:opacity-50"
                        >
                          {submitting ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Play className="h-3.5 w-3.5" />
                          )}
                          <span>
                            {isZh
                              ? `并行启动 ${selectedAgents.length} 路方案`
                              : `Launch ${selectedAgents.length} Contestants`}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-5">
                    {/* Arena Header Summary */}
                    <section className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-[15px] font-semibold text-slate-900">
                              {activeArena.title}
                            </h3>
                            {activeArena.baseBranch && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600">
                                <GitBranch className="h-3 w-3 text-slate-400" />
                                {activeArena.baseBranch}
                              </span>
                            )}
                            {activeArena.mergedCommit && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 font-mono text-[11px] font-medium text-amber-800 ring-1 ring-amber-200">
                                <Trophy className="h-3 w-3 text-amber-600" />
                                merged {activeArena.mergedCommit}
                              </span>
                            )}
                          </div>
                          <p className="mt-1.5 line-clamp-2 text-[12.5px] leading-relaxed text-slate-600">
                            {activeArena.prompt}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {activeArena.testCommand && (
                            <button
                              type="button"
                              disabled={runningTests}
                              onClick={() => void handleRerunTests()}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[12px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                            >
                              {runningTests ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <FlaskConical className="h-3.5 w-3.5 text-slate-500" />
                              )}
                              <span>{isZh ? '重跑全部测试' : 'Re-run All Tests'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void loadArenaDetail(activeArena.id)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[12px] font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <RefreshCw className="h-3.5 w-3.5 text-slate-500" />
                            <span>{isZh ? '刷新指标' : 'Refresh'}</span>
                          </button>
                        </div>
                      </div>

                      {activeArena.status !== 'adopted' && (
                        <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-[11.5px] text-slate-500 select-none">
                          <input
                            type="checkbox"
                            checked={cleanupLosers}
                            onChange={(e) => setCleanupLosers(e.target.checked)}
                            className="rounded border-slate-300"
                          />
                          <span>
                            {isZh
                              ? '采纳胜出方案后自动清理其余参赛 Worktree 与临时分支并归档任务'
                              : 'Automatically clean up losing worktrees/branches and archive losing tasks on adoption'}
                          </span>
                        </label>
                      )}
                    </section>

                    {/* Contestant Cards Grid */}
                    <section
                      className={`grid gap-3.5 ${
                        activeArena.contestants.length === 2
                          ? 'grid-cols-1 lg:grid-cols-2'
                          : activeArena.contestants.length === 3
                            ? 'grid-cols-1 lg:grid-cols-3'
                            : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-4'
                      }`}
                    >
                      {activeArena.contestants.map((c) => {
                        const isWinner = activeArena.winnerTaskId === c.taskId;
                        const isPrimaryDiff = diffPrimaryTaskId === c.taskId;
                        const canAdopt =
                          activeArena.status !== 'adopted' &&
                          c.status !== 'discarded' &&
                          c.isolated;
                        return (
                          <div
                            key={c.taskId}
                            className={`flex flex-col rounded-2xl border bg-white p-4 transition ${
                              isWinner
                                ? 'border-amber-300 ring-2 ring-amber-200/70'
                                : isPrimaryDiff
                                  ? 'border-slate-400 shadow-xs'
                                  : 'border-slate-200/90 hover:border-slate-300'
                            }`}
                          >
                            {/* Header */}
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-2">
                                <AgentBrandIcon agentId={c.agentId} size={20} />
                                <div className="min-w-0">
                                  <div className="truncate text-[13.5px] font-semibold text-slate-900">
                                    {c.agentId}
                                  </div>
                                  <div className="truncate font-mono text-[10.5px] text-slate-400">
                                    {c.model || c.branchName}
                                  </div>
                                </div>
                              </div>
                              {renderStatusPill(c.status)}
                            </div>

                            {/* Telemetry Strip */}
                            <div className="mt-3 grid grid-cols-3 gap-1.5 rounded-xl bg-[var(--surface-subtle)] p-2.5 text-center">
                              <div>
                                <div className="flex items-center justify-center gap-1 text-[10px] text-slate-400">
                                  <Clock className="h-3 w-3" />
                                  <span>{isZh ? '耗时' : 'Time'}</span>
                                </div>
                                <div className="mt-0.5 font-mono text-[12px] font-semibold text-slate-800">
                                  {formatDuration(c.durationMs)}
                                </div>
                              </div>
                              <div>
                                <div className="flex items-center justify-center gap-1 text-[10px] text-slate-400">
                                  <Coins className="h-3 w-3" />
                                  <span>{isZh ? '成本' : 'Cost'}</span>
                                </div>
                                <div className="mt-0.5 font-mono text-[12px] font-semibold text-slate-800">
                                  {formatCost(c.estimatedCostUsd)}
                                </div>
                                <div className="font-mono text-[9.5px] text-slate-400">
                                  {formatTokens(c.inputTokens, c.outputTokens)} tok
                                </div>
                              </div>
                              <div>
                                <div className="flex items-center justify-center gap-1 text-[10px] text-slate-400">
                                  <FileDiff className="h-3 w-3" />
                                  <span>Diff</span>
                                </div>
                                <div className="mt-0.5 font-mono text-[11.5px] font-semibold">
                                  <span className="text-emerald-600">+{c.additions}</span>{' '}
                                  <span className="text-rose-600">-{c.deletions}</span>
                                </div>
                                <div className="font-mono text-[9.5px] text-slate-400">
                                  {c.changedFilesCount} {isZh ? '文件' : 'files'}
                                </div>
                              </div>
                            </div>

                            {/* Test Status & Optional Summary */}
                            <div className="mt-3 flex flex-wrap items-center gap-1.5">
                              {renderTestBadge(c)}
                              <span className="truncate rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[10.5px] text-slate-500">
                                {c.branchName}
                              </span>
                            </div>

                            {expandedTestTaskId === c.taskId && c.testSummary && (
                              <pre className="mt-2 max-h-32 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-2 font-mono text-[10.5px] leading-relaxed text-slate-700 whitespace-pre-wrap">
                                {c.testSummary}
                              </pre>
                            )}

                            {c.errorMessage && (
                              <div className="mt-2 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11.5px] text-rose-700">
                                {c.errorMessage}
                              </div>
                            )}

                            {c.summary && (
                              <p className="mt-2.5 line-clamp-3 flex-1 text-[12px] leading-relaxed text-slate-600">
                                {c.summary}
                              </p>
                            )}

                            {/* Actions */}
                            <div className="mt-3.5 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3">
                              <button
                                type="button"
                                onClick={() => setDiffPrimaryTaskId(c.taskId)}
                                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11.5px] font-medium transition ${
                                  isPrimaryDiff
                                    ? 'border-slate-900 bg-slate-900 text-white'
                                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                                }`}
                              >
                                <FileDiff className="h-3 w-3" />
                                <span>{isZh ? '查看 Diff' : 'Inspect Diff'}</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  selectTask(c.taskId);
                                  setViewMode('chat');
                                  onClose();
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11.5px] font-medium text-slate-600 hover:bg-slate-50"
                              >
                                <ExternalLink className="h-3 w-3" />
                                <span>{isZh ? '会话详情' : 'Open Chat'}</span>
                              </button>

                              {canAdopt && (
                                <button
                                  type="button"
                                  disabled={adoptingTaskId !== null}
                                  onClick={() => void handleAdoptWinner(c)}
                                  className="ml-auto inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-[11.5px] font-semibold text-white shadow-2xs transition hover:bg-amber-600 disabled:opacity-50"
                                >
                                  {adoptingTaskId === c.taskId ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <Trophy className="h-3.5 w-3.5" />
                                  )}
                                  <span>{isZh ? '采纳此方案' : 'Adopt Winner'}</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </section>

                    {/* Diff Comparison Stage */}
                    <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-[var(--surface-subtle)] px-4 py-2.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[12.5px] font-semibold text-slate-800">
                            {isZh ? '方案代码 Diff 对比' : 'Solution Diff Comparison'}
                          </span>
                          <div className="flex items-center gap-1">
                            {activeArena.contestants.map((c) => (
                              <button
                                key={c.taskId}
                                type="button"
                                onClick={() => setDiffPrimaryTaskId(c.taskId)}
                                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11.5px] font-medium transition ${
                                  primaryContestant?.taskId === c.taskId
                                    ? 'bg-white text-slate-900 shadow-2xs ring-1 ring-slate-200'
                                    : 'text-slate-500 hover:text-slate-800'
                                }`}
                              >
                                <AgentBrandIcon agentId={c.agentId} size={13} />
                                <span>{c.agentId}</span>
                                <span className="font-mono text-[10px] text-emerald-600">
                                  +{c.additions}
                                </span>
                                <span className="font-mono text-[10px] text-rose-600">
                                  -{c.deletions}
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>

                        {activeArena.contestants.length >= 2 && (
                          <div className="flex items-center gap-2">
                            {sideBySideDiff && (
                              <select
                                value={compareContestant?.taskId ?? ''}
                                onChange={(e) => setDiffCompareTaskId(e.target.value)}
                                className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11.5px] text-slate-700"
                              >
                                {activeArena.contestants.map((c) => (
                                  <option key={c.taskId} value={c.taskId}>
                                    {isZh ? `右侧对比：${c.agentId}` : `Compare: ${c.agentId}`}
                                  </option>
                                ))}
                              </select>
                            )}
                            <button
                              type="button"
                              onClick={() => setSideBySideDiff((v) => !v)}
                              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11.5px] font-medium transition ${
                                sideBySideDiff
                                  ? 'border-slate-900 bg-slate-900 text-white'
                                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                              }`}
                            >
                              <Columns2 className="h-3.5 w-3.5" />
                              <span>{isZh ? '并排双栏对比' : 'Side-by-Side'}</span>
                            </button>
                          </div>
                        )}
                      </div>

                      <div
                        className={`grid divide-y divide-slate-200 lg:divide-x lg:divide-y-0 ${
                          sideBySideDiff && compareContestant
                            ? 'grid-cols-1 lg:grid-cols-2'
                            : 'grid-cols-1'
                        }`}
                      >
                        <div className="min-w-0 p-3">
                          {primaryContestant?.diff?.trim() ? (
                            <CodeDiffViewer
                              patch={primaryContestant.diff}
                              defaultMode={sideBySideDiff ? 'unified' : 'split'}
                            />
                          ) : (
                            <div className="py-10 text-center text-[12.5px] text-slate-400">
                              {isZh
                                ? `${primaryContestant?.agentId ?? ''} 暂未产生代码变更。`
                                : `No code changes captured yet for ${primaryContestant?.agentId ?? ''}.`}
                            </div>
                          )}
                        </div>

                        {sideBySideDiff && compareContestant && (
                          <div className="min-w-0 p-3">
                            <div className="mb-2 flex items-center gap-1.5 text-[11.5px] font-semibold text-slate-600">
                              <AgentBrandIcon agentId={compareContestant.agentId} size={14} />
                              <span>{compareContestant.agentId}</span>
                              <span className="font-mono text-[10.5px] text-slate-400">
                                ({compareContestant.changedFilesCount} {isZh ? '文件' : 'files'})
                              </span>
                            </div>
                            {compareContestant.diff?.trim() ? (
                              <CodeDiffViewer
                                patch={compareContestant.diff}
                                defaultMode="unified"
                              />
                            ) : (
                              <div className="py-10 text-center text-[12.5px] text-slate-400">
                                {isZh
                                  ? `${compareContestant.agentId} 暂未产生代码变更。`
                                  : `No code changes captured yet for ${compareContestant.agentId}.`}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </section>
                  </div>
                )}
              </main>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
