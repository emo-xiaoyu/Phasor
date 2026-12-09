import type { DiffResponse, GitCommitInfo, GitOverview } from '@phasor/protocol';
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowUpFromLine,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  FileCode2,
  Folder,
  FolderOpen,
  GitBranch,
  GitCommitHorizontal,
  GitMerge,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Send,
  Star,
  X
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { useI18n } from '../i18n';
import { parseUnifiedGitDiffByFile } from '../lib/diff-utils';
import { usePhasorStore } from '../store';
import { CodeDiffViewer } from './CodeDiffViewer';
import { MergeWorktreeModal } from './MergeWorktreeModal';

const GRAPH_COLORS = ['#0284c7', '#10b981', '#8b5cf6', '#f59e0b', '#ec4899', '#06b6d4'];
const ROW_HEIGHT = 30;
const LANE_WIDTH = 14;
const GRAPH_PAD_X = 10;

interface GraphRowLayout {
  commit: GitCommitInfo;
  lane: number;
  color: string;
  activeLanes: Array<{ lane: number; color: string }>;
  edges: Array<{
    fromLane: number;
    toLane: number;
    color: string;
    isMerge: boolean;
  }>;
}

function computeCommitGraphLayout(commits: GitCommitInfo[]): {
  rows: GraphRowLayout[];
  maxLanes: number;
} {
  const lanes: Array<string | null> = [];
  const laneColors = new Map<number, string>();
  let nextColorIdx = 0;
  let maxLanes = 1;

  const getColor = (lane: number): string => {
    const existing = laneColors.get(lane);
    if (existing) return existing;
    const c = GRAPH_COLORS[nextColorIdx++ % GRAPH_COLORS.length];
    laneColors.set(lane, c);
    return c;
  };

  const rows: GraphRowLayout[] = [];

  for (const commit of commits) {
    let myLane = lanes.indexOf(commit.sha);
    if (myLane === -1) {
      myLane = lanes.indexOf(null);
      if (myLane === -1) {
        myLane = lanes.length;
        lanes.push(commit.sha);
      } else {
        lanes[myLane] = commit.sha;
      }
    }

    const myColor = getColor(myLane);
    const activeLanes: Array<{ lane: number; color: string }> = [];
    for (let i = 0; i < lanes.length; i += 1) {
      if (lanes[i] !== null) {
        activeLanes.push({ lane: i, color: getColor(i) });
      }
    }

    // Clear duplicate lane pointers to this commit (convergence)
    const edges: GraphRowLayout['edges'] = [];
    for (let i = 0; i < lanes.length; i += 1) {
      if (i !== myLane && lanes[i] === commit.sha) {
        edges.push({ fromLane: i, toLane: myLane, color: getColor(i), isMerge: true });
        lanes[i] = null;
      }
    }

    const parents = commit.parents ?? [];
    if (parents.length === 0) {
      lanes[myLane] = null;
    } else {
      // First parent stays on myLane
      lanes[myLane] = parents[0];
      edges.push({ fromLane: myLane, toLane: myLane, color: myColor, isMerge: false });

      // Additional merge parents branch into existing or new lanes
      for (let p = 1; p < parents.length; p += 1) {
        const parentSha = parents[p];
        let pLane = lanes.indexOf(parentSha);
        if (pLane === -1) {
          pLane = lanes.indexOf(null);
          if (pLane === -1) {
            pLane = lanes.length;
            lanes.push(parentSha);
          } else {
            lanes[pLane] = parentSha;
          }
        }
        edges.push({
          fromLane: myLane,
          toLane: pLane,
          color: getColor(pLane),
          isMerge: true
        });
      }
    }

    // Trim trailing empty lanes
    while (lanes.length > 1 && lanes[lanes.length - 1] === null) {
      lanes.pop();
    }
    maxLanes = Math.max(maxLanes, lanes.length);

    rows.push({
      commit,
      lane: myLane,
      color: myColor,
      activeLanes,
      edges
    });
  }

  return { rows, maxLanes: Math.min(maxLanes, 7) };
}

function statusBadgeStyle(status: string): { label: string; cls: string } {
  const s = status.trim().toUpperCase();
  if (s === '??' || s.includes('A')) {
    return { label: s === '??' ? 'U' : 'A', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' };
  }
  if (s.includes('D')) {
    return { label: 'D', cls: 'bg-rose-50 text-rose-700 ring-rose-200' };
  }
  if (s.includes('R')) {
    return { label: 'R', cls: 'bg-violet-50 text-violet-700 ring-violet-200' };
  }
  return { label: 'M', cls: 'bg-sky-50 text-sky-700 ring-sky-200' };
}

export function GitWorkbenchPane({
  taskId,
  diff,
  onRefreshDiff
}: {
  taskId: string;
  diff?: DiffResponse;
  onRefreshDiff: () => Promise<void>;
}) {
  const { locale } = useI18n();
  const isZh = locale === 'zh';
  const task = usePhasorStore((s) => s.tasks.find((item) => item.id === taskId) ?? null);
  const [mergeWorktreeOpen, setMergeWorktreeOpen] = useState(false);

  const [subTab, setSubTab] = useState<'log' | 'commit'>('log');
  const [overview, setOverview] = useState<GitOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const [branchesExpanded, setBranchesExpanded] = useState(true);
  const [localExpanded, setLocalExpanded] = useState(true);
  const [remoteExpanded, setRemoteExpanded] = useState(false);
  const [branchFilter, setBranchFilter] = useState('');
  const [commitFilter, setCommitFilter] = useState('');

  const [showNewBranch, setShowNewBranch] = useState(false);
  const [newBranchName, setNewBranchName] = useState('');
  const [showMergePicker, setShowMergePicker] = useState(false);

  const [commitMessage, setCommitMessage] = useState('');
  const [selectedBranch, setSelectedBranch] = useState<string | null>(null);
  const [branchDiff, setBranchDiff] = useState<{
    branch: string;
    baseBranch: string | null;
    tipSha: string;
    tipMessage: string;
    aheadCount: number;
    stat: string;
    diff: string;
  } | null>(null);
  const [loadingBranchDiff, setLoadingBranchDiff] = useState(false);
  const [showBranchDiffView, setShowBranchDiffView] = useState(false);
  const [selectedBranchFile, setSelectedBranchFile] = useState<string | null>(null);

  const [selectedCommitSha, setSelectedCommitSha] = useState<string | null>(null);
  const [commitDetail, setCommitDetail] = useState<{
    sha: string;
    stat: string;
    diff: string;
  } | null>(null);
  const [loadingCommitDetail, setLoadingCommitDetail] = useState(false);

  const loadSeqRef = useRef(0);
  const branchDiffSeqRef = useRef(0);
  const commitSeqRef = useRef(0);
  const onRefreshDiffRef = useRef(onRefreshDiff);
  onRefreshDiffRef.current = onRefreshDiff;

  const loadOverview = useCallback(
    async (branchOverride?: string | null) => {
      const seq = ++loadSeqRef.current;
      const targetBranch = branchOverride === undefined ? selectedBranch : branchOverride;
      setLoading(true);
      try {
        const [ov] = await Promise.all([
          api.getGitOverview(taskId, targetBranch ?? undefined),
          onRefreshDiffRef.current().catch(() => {})
        ]);
        if (seq !== loadSeqRef.current) return;
        setOverview(ov);
      } catch (err) {
        if (seq !== loadSeqRef.current) return;
        setNotice({ ok: false, text: err instanceof Error ? err.message : String(err) });
      } finally {
        if (seq === loadSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [taskId, selectedBranch]
  );

  useEffect(() => {
    // Invalidate all in-flight requests and clear previous project state immediately on task/project change.
    loadSeqRef.current += 1;
    branchDiffSeqRef.current += 1;
    commitSeqRef.current += 1;
    setOverview(null);
    setSelectedBranch(null);
    setBranchDiff(null);
    setShowBranchDiffView(false);
    setSelectedBranchFile(null);
    setSelectedCommitSha(null);
    setCommitDetail(null);
    setBranchFilter('');
    setCommitFilter('');
    setNotice(null);

    const seq = ++loadSeqRef.current;
    setLoading(true);
    void Promise.all([
      api.getGitOverview(taskId),
      onRefreshDiffRef.current().catch(() => {})
    ])
      .then(([ov]) => {
        if (seq !== loadSeqRef.current) return;
        setOverview(ov);
      })
      .catch((err) => {
        if (seq !== loadSeqRef.current) return;
        setNotice({ ok: false, text: err instanceof Error ? err.message : String(err) });
      })
      .finally(() => {
        if (seq === loadSeqRef.current) {
          setLoading(false);
        }
      });
  }, [taskId]);

  const runAction = async (
    action: 'checkout' | 'create-branch' | 'fetch' | 'pull' | 'push' | 'merge',
    branchName?: string
  ) => {
    setBusyAction(action);
    setNotice(null);
    try {
      const res = await api.runGitAction(taskId, action, branchName);
      setNotice({ ok: true, text: res.output });
      setShowNewBranch(false);
      setNewBranchName('');
      setShowMergePicker(false);
      await loadOverview();
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusyAction(null);
    }
  };

  const handleCommit = async (andPush: boolean) => {
    const msg = commitMessage.trim();
    if (!msg) return;
    setBusyAction(andPush ? 'commit-push' : 'commit');
    setNotice(null);
    try {
      const res = await api.commitTaskGit(taskId, msg);
      if (andPush) {
        const pushRes = await api.runGitAction(taskId, 'push');
        setNotice({
          ok: true,
          text: `${isZh ? '已提交并推送' : 'Committed & pushed'} (${res.commitSha.slice(0, 7)}) · ${pushRes.output}`
        });
      } else {
        setNotice({
          ok: true,
          text: `${isZh ? '提交成功' : 'Committed'} (${res.commitSha.slice(0, 7)})`
        });
      }
      setCommitMessage('');
      await loadOverview();
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusyAction(null);
    }
  };

  const tasks = usePhasorStore((s) => s.tasks);
  const selectTask = usePhasorStore((s) => s.selectTask);
  const openFileInInspector = usePhasorStore((s) => s.openFileInInspector);
  const [selectedCommitFile, setSelectedCommitFile] = useState<string | null>(null);
  const [copiedSha, setCopiedSha] = useState(false);

  const projectOptions = useMemo(() => {
    const map = new Map<string, { repoPath: string; label: string; taskId: string }>();
    for (const tk of tasks) {
      if (tk.archived) continue;
      const norm = (tk.repoPath || tk.worktreePath || '').replace(/\\/g, '/').replace(/\/+$/, '');
      if (!norm) continue;
      const key = norm.toLowerCase();
      if (!map.has(key) || tk.id === taskId) {
        const label = norm.split('/').filter(Boolean).pop() || norm;
        map.set(key, { repoPath: norm, label, taskId: tk.id });
      }
    }
    return [...map.values()];
  }, [tasks, taskId]);

  const activeProject = useMemo(() => {
    const norm = (task?.repoPath || task?.worktreePath || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
    return projectOptions.find((p) => p.repoPath.toLowerCase() === norm) ?? projectOptions[0] ?? null;
  }, [projectOptions, task]);

  const selectedCommitObj = useMemo(
    () => (selectedCommitSha ? (overview?.commits ?? []).find((c) => c.sha === selectedCommitSha) ?? null : null),
    [overview, selectedCommitSha]
  );

  const commitFilesGrouped = useMemo(() => {
    if (!commitDetail?.diff) return [];
    const parsed = parseUnifiedGitDiffByFile(commitDetail.diff);
    const byDir = new Map<string, Array<{ path: string; name: string; added: number; removed: number; lines: typeof parsed[string]['lines'] }>>();
    for (const [filePath, info] of Object.entries(parsed)) {
      const idx = filePath.lastIndexOf('/');
      const dir = idx >= 0 ? filePath.slice(0, idx) : '.';
      const name = idx >= 0 ? filePath.slice(idx + 1) : filePath;
      const arr = byDir.get(dir) ?? [];
      arr.push({ path: filePath, name, added: info.added, removed: info.removed, lines: info.lines });
      byDir.set(dir, arr);
    }
    return [...byDir.entries()].map(([dir, files]) => ({ dir, files }));
  }, [commitDetail]);

  const branchFilesGrouped = useMemo(() => {
    if (!branchDiff?.diff) return [];
    const parsed = parseUnifiedGitDiffByFile(branchDiff.diff);
    const byDir = new Map<string, Array<{ path: string; name: string; added: number; removed: number; lines: typeof parsed[string]['lines'] }>>();
    for (const [filePath, info] of Object.entries(parsed)) {
      const idx = filePath.lastIndexOf('/');
      const dir = idx >= 0 ? filePath.slice(0, idx) : '.';
      const name = idx >= 0 ? filePath.slice(idx + 1) : filePath;
      const arr = byDir.get(dir) ?? [];
      arr.push({ path: filePath, name, added: info.added, removed: info.removed, lines: info.lines });
      byDir.set(dir, arr);
    }
    return [...byDir.entries()].map(([dir, files]) => ({ dir, files }));
  }, [branchDiff]);

  const handleSelectCommit = async (sha: string) => {
    if (selectedCommitSha === sha) {
      setSelectedCommitSha(null);
      setCommitDetail(null);
      setSelectedCommitFile(null);
      return;
    }
    const seq = ++commitSeqRef.current;
    setShowBranchDiffView(false);
    setSelectedCommitSha(sha);
    setSelectedCommitFile(null);
    setCommitDetail(null);
    setLoadingCommitDetail(true);
    try {
      const detail = await api.getGitCommitDiff(taskId, sha);
      if (seq !== commitSeqRef.current) return;
      setCommitDetail(detail);
    } catch (err) {
      if (seq !== commitSeqRef.current) return;
      setNotice({
        ok: false,
        text: err instanceof Error ? err.message : isZh ? '加载提交变动失败' : 'Failed to load commit diff'
      });
    } finally {
      if (seq === commitSeqRef.current) {
        setLoadingCommitDetail(false);
      }
    }
  };

  const handleSelectBranch = async (branchName: string) => {
    if (selectedBranch === branchName && showBranchDiffView) {
      setSelectedBranch(null);
      setBranchDiff(null);
      setShowBranchDiffView(false);
      setSelectedBranchFile(null);
      setCommitFilter('');
      void loadOverview(null);
      return;
    }

    const diffSeq = ++branchDiffSeqRef.current;
    setSelectedBranch(branchName);
    setSelectedCommitSha(null);
    setCommitDetail(null);
    setSelectedBranchFile(null);
    setCommitFilter('');
    setShowBranchDiffView(true);
    setLoadingBranchDiff(true);
    setBranchDiff(null);
    setNotice(null);

    void loadOverview(branchName);
    try {
      const detail = await api.getGitBranchDiff(taskId, branchName);
      if (diffSeq !== branchDiffSeqRef.current) return;
      setBranchDiff(detail);
    } catch (err) {
      if (diffSeq !== branchDiffSeqRef.current) return;
      setNotice({
        ok: false,
        text: err instanceof Error ? err.message : isZh ? '加载分支改动失败' : 'Failed to load branch diff'
      });
    } finally {
      if (diffSeq === branchDiffSeqRef.current) {
        setLoadingBranchDiff(false);
      }
    }
  };

  const allLocalBranches = useMemo(
    () => (overview?.branches ?? []).filter((b) => !b.isRemote),
    [overview]
  );

  const localBranches = useMemo(() => {
    const q = branchFilter.trim().toLowerCase();
    return allLocalBranches.filter((b) => !q || b.name.toLowerCase().includes(q));
  }, [allLocalBranches, branchFilter]);

  const remoteBranches = useMemo(() => {
    const q = branchFilter.trim().toLowerCase();
    return (overview?.branches ?? []).filter(
      (b) => b.isRemote && (!q || b.name.toLowerCase().includes(q))
    );
  }, [overview, branchFilter]);

  const filteredCommits = useMemo(() => {
    const q = commitFilter.trim().toLowerCase();
    const list = overview?.commits ?? [];
    if (!q) return list;
    return list.filter(
      (c) =>
        c.message.toLowerCase().includes(q) ||
        c.author.toLowerCase().includes(q) ||
        c.shortSha.toLowerCase().includes(q) ||
        c.refs.some((r) => r.toLowerCase().includes(q))
    );
  }, [overview, commitFilter]);

  const graphLayout = useMemo(
    () => computeCommitGraphLayout(filteredCommits),
    [filteredCommits]
  );

  const changedEntries = useMemo(() => {
    if (overview?.changedEntries && overview.changedEntries.length > 0) {
      return overview.changedEntries;
    }
    return (overview?.changedFiles ?? []).map((p) => ({ path: p, status: 'M' }));
  }, [overview]);

  if (overview && !overview.isGitRepo) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center p-6 text-center text-xs text-slate-400">
        <GitBranch className="mb-2 h-6 w-6 text-slate-300" />
        <div className="font-medium text-slate-600">
          {isZh ? '当前目录未初始化 Git 仓库' : 'Not a Git repository'}
        </div>
      </div>
    );
  }

  const graphSvgWidth = GRAPH_PAD_X * 2 + Math.max(1, graphLayout.maxLanes) * LANE_WIDTH;

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-white text-xs">
      {/* Top Project & Branch Selector Bar */}
      <div className="shrink-0 space-y-2 border-b border-slate-200/80 bg-slate-50/70 px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            {projectOptions.length > 0 && (
              <label className="inline-flex min-w-0 items-center gap-1 rounded-lg border border-slate-200/90 bg-white px-2 py-1 text-[12px] font-medium text-slate-800 shadow-2xs">
                <Folder className="h-3.5 w-3.5 shrink-0 text-fuchsia-500" />
                <select
                  value={activeProject?.taskId ?? taskId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    if (nextId && nextId !== taskId) {
                      setSelectedCommitSha(null);
                      setCommitDetail(null);
                      void selectTask(nextId);
                    }
                  }}
                  className="max-w-28 cursor-pointer truncate bg-transparent text-[12px] font-medium text-slate-800 outline-none"
                >
                  {projectOptions.map((p) => (
                    <option key={p.repoPath} value={p.taskId}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <span className="text-slate-300">/</span>
            <label className="inline-flex min-w-0 items-center gap-1 rounded-lg border border-slate-200/90 bg-white px-2 py-1 font-mono text-[11.5px] font-medium text-slate-700 shadow-2xs">
              <GitBranch className="h-3 w-3 shrink-0 text-sky-600" />
              <select
                key={`branch-select-${taskId}`}
                value={overview?.currentBranch ?? ''}
                disabled={Boolean(busyAction) || !overview || allLocalBranches.length === 0}
                onChange={(e) => {
                  const nextBranch = e.target.value;
                  if (nextBranch && nextBranch !== overview?.currentBranch) {
                    void runAction('checkout', nextBranch);
                  }
                }}
                className="max-w-32 cursor-pointer truncate bg-transparent font-mono text-[11.5px] font-semibold text-slate-800 outline-none disabled:text-slate-400"
              >
                {!overview ? (
                  <option value="">{isZh ? '加载分支...' : 'Loading...'}</option>
                ) : (
                  allLocalBranches.map((b) => (
                    <option key={b.name} value={b.name}>
                      {b.name}
                    </option>
                  ))
                )}
              </select>
            </label>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {task && (
              <button
                type="button"
                onClick={() => void api.openLocalPath(task.worktreePath || task.repoPath)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 transition hover:bg-slate-50"
              >
                <FolderOpen className="h-3 w-3 text-slate-500" />
                <span>{isZh ? '打开项目' : 'Open'}</span>
              </button>
            )}
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadOverview()}
              title={isZh ? '刷新 Git 状态' : 'Refresh Git'}
              className="rounded-lg p-1 text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-900 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Status Summary Line */}
        <div className="flex items-center gap-2 text-[11.5px] text-slate-500">
          <span className="font-mono font-semibold text-slate-800">{overview?.currentBranch ?? '...'}</span>
          <span className={changedEntries.length === 0 ? 'text-emerald-600' : 'text-amber-600 font-medium'}>
            {changedEntries.length === 0
              ? isZh
                ? '干净'
                : 'Clean'
              : isZh
                ? `${changedEntries.length} 个未提交改动`
                : `${changedEntries.length} changes`}
          </span>
          <span className="font-mono text-[10.5px] text-slate-400">
            · ↑{overview?.ahead ?? 0} ↓{overview?.behind ?? 0}
          </span>
        </div>

        {/* Action Toolbar: New Branch / Fetch / Pull / Push / Merge */}
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => {
              setShowNewBranch((v) => !v);
              setShowMergePicker(false);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Plus className="h-3 w-3 text-sky-600" />
            <span>{isZh ? '新建' : 'New'}</span>
          </button>
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => void runAction('fetch')}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 text-slate-500 ${busyAction === 'fetch' ? 'animate-spin' : ''}`} />
            <span>Fetch</span>
          </button>
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => void runAction('pull')}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <ArrowDownToLine className="h-3 w-3 text-emerald-600" />
            <span>{isZh ? '拉取' : 'Pull'}</span>
          </button>
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => void runAction('push')}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <ArrowUpFromLine className="h-3 w-3 text-sky-600" />
            <span>{isZh ? '推送' : 'Push'}</span>
          </button>
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => {
              setShowMergePicker((v) => !v);
              setShowNewBranch(false);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-violet-50 hover:text-violet-700 disabled:opacity-50"
          >
            <GitMerge className="h-3 w-3 text-violet-600" />
            <span>{isZh ? '合并' : 'Merge'}</span>
          </button>
          {task?.useWorktree && (
            <button
              type="button"
              onClick={() => setMergeWorktreeOpen(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
            >
              <GitMerge className="h-3 w-3 text-emerald-600" />
              <span>{isZh ? '合回主分支' : 'Merge to Main'}</span>
            </button>
          )}
        </div>

        {/* Inline New Branch Form */}
        {showNewBranch && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (newBranchName.trim()) void runAction('create-branch', newBranchName.trim());
            }}
            className="flex items-center gap-1.5 pt-0.5"
          >
            <input
              value={newBranchName}
              onChange={(e) => setNewBranchName(e.target.value)}
              placeholder={isZh ? '输入新分支名，如 feat/login' : 'New branch name (e.g. feat/login)'}
              className="min-w-0 flex-1 rounded-lg border border-sky-300 bg-white px-2.5 py-1 font-mono text-[11px] outline-none"
              autoFocus
            />
            <button
              type="submit"
              disabled={!newBranchName.trim() || Boolean(busyAction)}
              className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {isZh ? '创建' : 'Create'}
            </button>
            <button
              type="button"
              onClick={() => setShowNewBranch(false)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/70"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </form>
        )}

        {/* Inline Merge Picker */}
        {showMergePicker && (
          <div className="space-y-1 rounded-xl border border-violet-200 bg-white p-2">
            <div className="flex items-center justify-between text-[10.5px] font-semibold text-violet-800">
              <span>
                {isZh
                  ? `选择要合并到 ${overview?.currentBranch ?? ''} 的分支：`
                  : `Merge branch into ${overview?.currentBranch ?? ''}:`}
              </span>
              <button
                type="button"
                onClick={() => setShowMergePicker(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
            <div className="max-h-32 space-y-0.5 overflow-y-auto">
              {(overview?.branches ?? [])
                .filter((b) => !b.isCurrent)
                .map((b) => (
                  <button
                    key={b.name}
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => void runAction('merge', b.name)}
                    className="flex w-full items-center justify-between rounded-lg px-2 py-1 text-left font-mono text-[10.5px] text-slate-700 hover:bg-violet-50 hover:text-violet-800"
                  >
                    <span className="truncate">{b.name}</span>
                    <span className="text-[9.5px] text-violet-600">
                      {isZh ? '合并' : 'Merge'}
                    </span>
                  </button>
                ))}
            </div>
          </div>
        )}

        {/* Segmented Mode Switcher: Log vs Commit */}
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-200/65 p-0.5 text-[11px] font-medium">
          <button
            type="button"
            onClick={() => setSubTab('log')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1 transition ${
              subTab === 'log'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <GitCommitHorizontal className="h-3.5 w-3.5 text-sky-600" />
            <span>{isZh ? '分支与图谱 (Log)' : 'Git Log'}</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('commit')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1 transition ${
              subTab === 'commit'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Send className="h-3 w-3 text-emerald-600" />
            <span>{isZh ? '变更提交 (Commit)' : 'Commit'}</span>
            {changedEntries.length > 0 && (
              <span className="rounded-full bg-sky-100 px-1.5 py-0 font-mono text-[9.5px] font-bold text-sky-700">
                {changedEntries.length}
              </span>
            )}
          </button>
        </div>

        {notice && (
          <div
            className={`flex items-start justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-[10.5px] ${
              notice.ok
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-rose-200 bg-rose-50 text-rose-800'
            }`}
          >
            <span className="break-all">{notice.text}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="shrink-0 opacity-60 hover:opacity-100"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}
      </div>

      {/* TAB 1: IDEA GIT LOG (Branch Tree + Multi-Lane Subway Graph + Branch/Commit Diff) */}
      {subTab === 'log' ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {!selectedCommitSha && !showBranchDiffView && (
            <>
          {/* Collapsible Branch Tree */}
          <div className="shrink-0 border-b border-slate-200/80">
            <button
              type="button"
              onClick={() => setBranchesExpanded((v) => !v)}
              className="flex w-full items-center justify-between px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
            >
              <span className="inline-flex items-center gap-1">
                {branchesExpanded ? (
                  <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                )}
                <span>
                  {isZh ? '分支树' : 'Branches'} ({overview?.branches.length ?? 0})
                </span>
              </span>
            </button>

            {branchesExpanded && (
              <div className="space-y-1.5 px-3 pb-2.5">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3 w-3 -translate-y-1/2 text-slate-400" />
                  <input
                    value={branchFilter}
                    onChange={(e) => setBranchFilter(e.target.value)}
                    placeholder={isZh ? '筛选本地或远程分支...' : 'Filter branches...'}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1 pr-2.5 pl-7 text-[11px] outline-none focus:border-sky-400 focus:bg-white"
                  />
                </div>

                <div className="max-h-36 space-y-1 overflow-y-auto pr-0.5">
                  {/* Local Group */}
                  <div>
                    <button
                      type="button"
                      onClick={() => setLocalExpanded((v) => !v)}
                      className="flex w-full items-center gap-1 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400 hover:text-slate-700"
                    >
                      {localExpanded ? (
                        <ChevronDown className="h-3 w-3" />
                      ) : (
                        <ChevronRight className="h-3 w-3" />
                      )}
                      <span>Local ({localBranches.length})</span>
                    </button>
                    {localExpanded && (
                      <div className="space-y-0.5 pl-2">
                        {localBranches.map((b) => (
                          <div
                            key={b.name}
                            onClick={() => void handleSelectBranch(b.name)}
                            className={`group flex cursor-pointer items-center justify-between gap-1 rounded-lg px-2 py-1 font-mono text-[11.5px] ${
                              selectedBranch === b.name
                                ? 'bg-violet-50 font-semibold text-violet-900 ring-1 ring-violet-200/80'
                                : b.isCurrent
                                  ? 'bg-sky-50 font-semibold text-sky-900'
                                  : 'text-slate-700 hover:bg-slate-100/80'
                            }`}
                          >
                            <span className="flex min-w-0 items-center gap-1.5">
                              {b.isCurrent ? (
                                <Star className="h-3 w-3 shrink-0 fill-amber-400 text-amber-500" />
                              ) : (
                                <GitBranch className="h-3 w-3 shrink-0 text-slate-400" />
                              )}
                              <span className="truncate">{b.name}</span>
                            </span>
                            {!b.isCurrent && (
                              <span className="hidden shrink-0 items-center gap-1 group-hover:inline-flex">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void runAction('checkout', b.name);
                                  }}
                                  className="rounded bg-white px-1.5 py-0.5 font-sans text-[10px] font-medium text-sky-700 ring-1 ring-slate-200 hover:bg-sky-50"
                                >
                                  {isZh ? '检出' : 'Checkout'}
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void runAction('merge', b.name);
                                  }}
                                  className="rounded bg-white px-1.5 py-0.5 font-sans text-[10px] font-medium text-violet-700 ring-1 ring-slate-200 hover:bg-violet-50"
                                >
                                  {isZh ? '合并' : 'Merge'}
                                </button>
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Remote Group */}
                  {remoteBranches.length > 0 && (
                    <div>
                      <button
                        type="button"
                        onClick={() => setRemoteExpanded((v) => !v)}
                        className="flex w-full items-center gap-1 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400 hover:text-slate-700"
                      >
                        {remoteExpanded ? (
                          <ChevronDown className="h-3 w-3" />
                        ) : (
                          <ChevronRight className="h-3 w-3" />
                        )}
                        <span>Remote ({remoteBranches.length})</span>
                      </button>
                      {remoteExpanded && (
                        <div className="space-y-0.5 pl-2">
                          {remoteBranches.map((b) => (
                            <div
                              key={b.name}
                              onClick={() => void handleSelectBranch(b.name)}
                              className={`group flex cursor-pointer items-center justify-between gap-1 rounded-lg px-2 py-1 font-mono text-[10.5px] ${
                                selectedBranch === b.name
                                  ? 'bg-violet-50 font-semibold text-violet-900 ring-1 ring-violet-200/80'
                                  : 'text-slate-600 hover:bg-slate-100/80'
                              }`}
                            >
                              <span className="truncate">{b.name}</span>
                              <span className="hidden shrink-0 items-center gap-1 group-hover:inline-flex">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void runAction('merge', b.name);
                                  }}
                                  className="rounded bg-white px-1.5 py-0.5 font-sans text-[10px] font-medium text-violet-700 ring-1 ring-slate-200 hover:bg-violet-50"
                                >
                                  {isZh ? '合并' : 'Merge'}
                                </button>
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Commit Search Bar + Active Branch Filter Chip */}
          <div className="shrink-0 space-y-1.5 border-b border-slate-100 bg-slate-50/50 px-3 py-1.5">
            {selectedBranch && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-violet-200/80 bg-violet-50/70 px-2 py-1 text-[10.5px] text-violet-900">
                <span className="inline-flex min-w-0 items-center gap-1 font-mono font-semibold">
                  <GitBranch className="h-3 w-3 shrink-0 text-violet-600" />
                  <span className="truncate">{selectedBranch}</span>
                </span>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setShowBranchDiffView(true)}
                    className="rounded bg-white px-1.5 py-0.5 font-sans text-[10px] font-medium text-violet-700 ring-1 ring-violet-200 hover:bg-violet-100"
                  >
                    {isZh ? '查看改动' : 'View Diff'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedBranch(null);
                      setBranchDiff(null);
                      void loadOverview(null);
                    }}
                    className="rounded p-0.5 text-violet-500 hover:bg-violet-100"
                    title={isZh ? '清除分支筛选' : 'Clear branch filter'}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              </div>
            )}
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3 w-3 -translate-y-1/2 text-slate-400" />
              <input
                value={commitFilter}
                onChange={(e) => setCommitFilter(e.target.value)}
                placeholder={isZh ? '搜索提交信息、作者、分支或 SHA...' : 'Text, author, branch, or hash...'}
                className="w-full rounded-lg border border-slate-200 bg-white py-1 pr-2.5 pl-7 text-[11px] outline-none focus:border-sky-400"
              />
            </div>
          </div>

          {/* Multi-Lane Colored Subway Commit Graph */}
          <div className="min-h-0 flex-1 overflow-y-auto">
            {graphLayout.rows.length === 0 ? (
              <div className="p-6 text-center text-slate-400">
                {isZh ? '暂无匹配的提交记录' : 'No matching commits'}
              </div>
            ) : (
              <div className="divide-y divide-slate-100/80">
                {graphLayout.rows.map((row) => {
                  const { commit, lane, color, activeLanes, edges } = row;
                  const isSelected = selectedCommitSha === commit.sha;
                  const cx = GRAPH_PAD_X + lane * LANE_WIDTH;
                  const cy = ROW_HEIGHT / 2;
                  const isMergeCommit = (commit.parents?.length ?? 0) > 1;

                  return (
                    <button
                      key={commit.sha}
                      type="button"
                      onClick={() => void handleSelectCommit(commit.sha)}
                      className={`flex w-full items-center gap-1.5 pr-2.5 text-left transition ${
                        isSelected ? 'bg-sky-50/90' : 'hover:bg-slate-50'
                      }`}
                      style={{ height: ROW_HEIGHT }}
                    >
                      {/* Subway Rail SVG Cell */}
                      <svg
                        width={graphSvgWidth}
                        height={ROW_HEIGHT}
                        className="shrink-0 overflow-visible"
                      >
                        {/* Vertical pass-through rails */}
                        {activeLanes.map((al) => {
                          const x = GRAPH_PAD_X + al.lane * LANE_WIDTH;
                          return (
                            <line
                              key={`rail-${al.lane}`}
                              x1={x}
                              y1={0}
                              x2={x}
                              y2={ROW_HEIGHT}
                              stroke={al.color}
                              strokeWidth={1.75}
                              strokeOpacity={0.65}
                            />
                          );
                        })}

                        {/* Branch / merge curves to parents */}
                        {edges.map((edge, idx) => {
                          const x1 = GRAPH_PAD_X + edge.fromLane * LANE_WIDTH;
                          const x2 = GRAPH_PAD_X + edge.toLane * LANE_WIDTH;
                          if (x1 === x2) {
                            return (
                              <line
                                key={`e-${idx}`}
                                x1={x1}
                                y1={cy}
                                x2={x2}
                                y2={ROW_HEIGHT}
                                stroke={edge.color}
                                strokeWidth={1.75}
                              />
                            );
                          }
                          return (
                            <path
                              key={`e-${idx}`}
                              d={`M ${x1} ${cy} C ${x1} ${ROW_HEIGHT - 3}, ${x2} ${cy + 3}, ${x2} ${ROW_HEIGHT}`}
                              fill="none"
                              stroke={edge.color}
                              strokeWidth={1.75}
                            />
                          );
                        })}

                        {/* Commit Node Dot */}
                        <circle
                          cx={cx}
                          cy={cy}
                          r={isMergeCommit ? 4.2 : 3.5}
                          fill={isMergeCommit ? '#ffffff' : color}
                          stroke={color}
                          strokeWidth={isMergeCommit ? 2 : 1.5}
                        />
                      </svg>

                      {/* Ref Badges + Commit Message */}
                      <div className="flex min-w-0 flex-1 items-center gap-1">
                        {commit.refs.slice(0, 2).map((ref) => {
                          const isHead = ref.includes('HEAD');
                          const isRemote = ref.startsWith('origin/');
                          return (
                            <span
                              key={ref}
                              className={`shrink-0 rounded px-1.5 py-0 font-mono text-[9.5px] font-semibold ${
                                isHead
                                  ? 'bg-emerald-100 text-emerald-800 ring-1 ring-emerald-300/80'
                                  : isRemote
                                    ? 'bg-violet-50 text-violet-700 ring-1 ring-violet-200/80'
                                    : 'bg-sky-50 text-sky-700 ring-1 ring-sky-200/80'
                              }`}
                            >
                              {ref.replace(/^HEAD -> /, '')}
                            </span>
                          );
                        })}
                        <span className="truncate text-[11px] font-medium text-slate-800">
                          {commit.message}
                        </span>
                      </div>

                      {/* Author & Date */}
                      <div className="flex shrink-0 items-center gap-1.5 text-[10px] text-slate-400">
                        <span className="hidden max-w-16 truncate sm:inline">{commit.author}</span>
                        <span className="font-mono">{commit.date.slice(5)}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
            </>
          )}

          {/* Selected Branch Full Diff View */}
          {showBranchDiffView && selectedBranch && !selectedCommitSha && (
            <div className="flex min-h-0 flex-1 flex-col border-t border-slate-200 bg-white">
              <div className="shrink-0 space-y-2 border-b border-slate-200/80 bg-slate-50/50 px-3 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setShowBranchDiffView(false)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11.5px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>{isZh ? '查看该分支提交' : 'Branch Commits'}</span>
                  </button>
                  <div className="flex items-center gap-1.5">
                    {selectedBranch !== overview?.currentBranch && !selectedBranch.startsWith('origin/') && (
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => void runAction('checkout', selectedBranch)}
                        className="rounded-lg border border-sky-200 bg-sky-50 px-2 py-1 text-[11px] font-medium text-sky-700 hover:bg-sky-100 disabled:opacity-50"
                      >
                        {isZh ? '检出此分支' : 'Checkout'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setShowBranchDiffView(false);
                        setSelectedBranch(null);
                        setBranchDiff(null);
                        void loadOverview(null);
                      }}
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-500 hover:bg-slate-50"
                    >
                      {isZh ? '全部历史' : 'All'}
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="inline-flex items-center gap-1 rounded-md bg-violet-50 px-2 py-0.5 font-mono font-semibold text-violet-800 ring-1 ring-violet-200/80">
                    <GitBranch className="h-3 w-3" />
                    {selectedBranch}
                  </span>
                  {branchDiff?.baseBranch && branchDiff.aheadCount > 0 ? (
                    <span className="text-slate-500">
                      {isZh
                        ? `相对 ${branchDiff.baseBranch} 领先 ${branchDiff.aheadCount} 个提交的累计改动`
                        : `${branchDiff.aheadCount} commit(s) ahead of ${branchDiff.baseBranch}`}
                    </span>
                  ) : branchDiff?.tipSha ? (
                    <span className="text-slate-500">
                      {isZh
                        ? `最新提交 ${branchDiff.tipSha.slice(0, 7)}：${branchDiff.tipMessage}`
                        : `Latest ${branchDiff.tipSha.slice(0, 7)}: ${branchDiff.tipMessage}`}
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto">
                {loadingBranchDiff ? (
                  <div className="flex items-center justify-center py-8 text-slate-400">
                    <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                    {isZh ? '加载分支代码改动...' : 'Loading branch diff...'}
                  </div>
                ) : branchFilesGrouped.length > 0 ? (
                  <div className="divide-y divide-slate-100">
                    {branchFilesGrouped.map((group) => (
                      <div key={group.dir} className="px-3 py-2">
                        <div className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                          <ChevronDown className="h-3 w-3 text-slate-400" />
                          <span className="font-mono">{group.dir}</span>
                          <span className="text-slate-400">· {group.files.length}</span>
                        </div>
                        <div className="space-y-1 pl-2">
                          {group.files.map((f) => {
                            const isFileOpen = selectedBranchFile === f.path;
                            return (
                              <div key={f.path} className="rounded-lg border border-transparent">
                                <div
                                  onClick={() => setSelectedBranchFile(isFileOpen ? null : f.path)}
                                  className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-[12px] transition ${
                                    isFileOpen ? 'bg-sky-50/90 text-sky-950' : 'hover:bg-slate-50'
                                  }`}
                                >
                                  <div className="flex min-w-0 items-center gap-2">
                                    <span className="font-mono text-[10.5px] font-bold text-sky-600">M</span>
                                    <span className="truncate font-medium text-sky-700 hover:underline">
                                      {f.name}
                                    </span>
                                  </div>
                                  <div className="flex shrink-0 items-center gap-2 font-mono text-[11px]">
                                    <span className="text-emerald-600">+{f.added}</span>
                                    <span className="text-rose-600">-{f.removed}</span>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        void openFileInInspector(taskId, f.path);
                                      }}
                                      title={isZh ? '在文件树打开' : 'Open file'}
                                      className="rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                                    >
                                      <FileCode2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </div>
                                {isFileOpen && f.lines.length > 0 && (
                                  <div className="mt-1 mb-1.5 max-h-72 overflow-auto rounded-lg border border-slate-200/80 bg-white font-mono text-[10.5px] leading-[1.55]">
                                    {f.lines.slice(0, 200).map((line, i) => (
                                      <div
                                        key={i}
                                        className={`whitespace-pre-wrap break-all px-2.5 py-0 ${
                                          line.kind === 'add'
                                            ? 'bg-emerald-50/85 text-emerald-900'
                                            : line.kind === 'del'
                                              ? 'bg-rose-50/85 text-rose-900'
                                              : line.kind === 'hunk'
                                                ? 'bg-slate-100/80 text-slate-500'
                                                : 'text-slate-600'
                                        }`}
                                      >
                                        <span className="mr-2 inline-block w-2.5 select-none opacity-65">
                                          {line.kind === 'add' ? '+' : line.kind === 'del' ? '-' : line.kind === 'hunk' ? '' : ' '}
                                        </span>
                                        {line.text}
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : branchDiff?.diff ? (
                  <>
                    <pre className="border-b border-slate-100 bg-slate-50 px-3 py-2 font-mono text-[10.5px] text-slate-600">
                      {branchDiff.stat}
                    </pre>
                    <CodeDiffViewer patch={branchDiff.diff} />
                  </>
                ) : (
                  <div className="p-6 text-center text-[11px] text-slate-400">
                    {isZh ? '该分支暂无可展示的代码改动' : 'No diff available for this branch'}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Selected Commit Full Detail View (Grouped Changed Files + Line Stats + File Diff) */}
          {selectedCommitSha && (
            <div className="flex min-h-0 flex-1 flex-col border-t border-slate-200 bg-white">
              <div className="shrink-0 space-y-2 border-b border-slate-200/80 bg-slate-50/50 px-3 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCommitSha(null);
                      setCommitDetail(null);
                      setSelectedCommitFile(null);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11.5px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>{isZh ? '返回历史' : 'Back to History'}</span>
                  </button>
                  <div className="flex items-center gap-2 text-[11px] text-slate-500">
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(selectedCommitSha);
                        setCopiedSha(true);
                        setTimeout(() => setCopiedSha(false), 1200);
                      }}
                      className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700 hover:bg-slate-200"
                    >
                      <span>{selectedCommitSha.slice(0, 8)}</span>
                      {copiedSha ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3 text-slate-400" />}
                    </button>
                    {selectedCommitObj && (
                      <>
                        <span>{selectedCommitObj.author}</span>
                        <span className="font-mono text-slate-400">{selectedCommitObj.date}</span>
                      </>
                    )}
                  </div>
                </div>

                {selectedCommitObj && (
                  <>
                    <div className="text-[13px] font-semibold text-slate-900">
                      {selectedCommitObj.message}
                    </div>
                    {selectedCommitObj.refs.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                        <span className="text-slate-400">
                          {isZh ? `在 ${selectedCommitObj.refs.length} 个分支上：` : 'On branches:'}
                        </span>
                        {selectedCommitObj.refs.map((ref) => (
                          <span
                            key={ref}
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-emerald-700 ring-1 ring-emerald-200/70"
                          >
                            <GitBranch className="h-2.5 w-2.5" />
                            {ref.replace(/^HEAD -> /, '')}
                          </span>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto">
                {loadingCommitDetail ? (
                  <div className="flex items-center justify-center py-8 text-slate-400">
                    <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                    {isZh ? '加载提交变动...' : 'Loading commit diff...'}
                  </div>
                ) : commitFilesGrouped.length > 0 ? (
                  <div className="divide-y divide-slate-100">
                    {commitFilesGrouped.map((group) => (
                      <div key={group.dir} className="px-3 py-2">
                        <div className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                          <ChevronDown className="h-3 w-3 text-slate-400" />
                          <span className="font-mono">{group.dir}</span>
                          <span className="text-slate-400">· {group.files.length}</span>
                        </div>
                        <div className="space-y-1 pl-2">
                          {group.files.map((f) => {
                            const isFileOpen = selectedCommitFile === f.path;
                            return (
                              <div key={f.path} className="rounded-lg border border-transparent">
                                <div
                                  onClick={() => setSelectedCommitFile(isFileOpen ? null : f.path)}
                                  className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-[12px] transition ${
                                    isFileOpen ? 'bg-sky-50/90 text-sky-950' : 'hover:bg-slate-50'
                                  }`}
                                >
                                  <div className="flex min-w-0 items-center gap-2">
                                    <span className="font-mono text-[10.5px] font-bold text-sky-600">M</span>
                                    <span className="truncate font-medium text-sky-700 hover:underline">
                                      {f.name}
                                    </span>
                                    <span className="hidden truncate font-mono text-[10.5px] text-slate-400 sm:inline">
                                      {group.dir}
                                    </span>
                                  </div>
                                  <div className="flex shrink-0 items-center gap-2 font-mono text-[11px]">
                                    <span className="text-emerald-600">+{f.added}</span>
                                    <span className="text-rose-600">-{f.removed}</span>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        void openFileInInspector(taskId, f.path);
                                      }}
                                      title={isZh ? '在文件树打开' : 'Open file'}
                                      className="rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                                    >
                                      <FileCode2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </div>

                                {isFileOpen && f.lines.length > 0 && (
                                  <div className="mt-1 mb-1.5 max-h-72 overflow-auto rounded-lg border border-slate-200/80 bg-white font-mono text-[10.5px] leading-[1.55]">
                                    {f.lines.slice(0, 200).map((line, i) => (
                                      <div
                                        key={i}
                                        className={`whitespace-pre-wrap break-all px-2.5 py-0 ${
                                          line.kind === 'add'
                                            ? 'bg-emerald-50/85 text-emerald-900'
                                            : line.kind === 'del'
                                              ? 'bg-rose-50/85 text-rose-900'
                                              : line.kind === 'hunk'
                                                ? 'bg-slate-100/80 text-slate-500'
                                                : 'text-slate-600'
                                        }`}
                                      >
                                        <span className="mr-2 inline-block w-2.5 select-none opacity-65">
                                          {line.kind === 'add' ? '+' : line.kind === 'del' ? '-' : line.kind === 'hunk' ? '' : ' '}
                                        </span>
                                        {line.text}
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : commitDetail ? (
                  <>
                    <pre className="border-b border-slate-100 bg-slate-50 px-3 py-2 font-mono text-[10.5px] text-slate-600">
                      {commitDetail.stat}
                    </pre>
                    <CodeDiffViewer patch={commitDetail.diff} />
                  </>
                ) : null}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* TAB 2: IDEA COMMIT TOOL WINDOW (Changes Tree + Diff + Commit / Commit & Push) */
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="min-h-0 flex-1 overflow-y-auto">
            {/* Changed Files List */}
            <div className="border-b border-slate-200/80 px-3 py-2">
              <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-slate-700">
                <span>
                  {isZh ? '待提交变更 (Changes)' : 'Changes'} ({changedEntries.length})
                </span>
                {changedEntries.length === 0 && (
                  <span className="inline-flex items-center gap-1 font-normal text-emerald-600">
                    <Check className="h-3 w-3" />
                    {isZh ? '工作区干净' : 'Clean'}
                  </span>
                )}
              </div>

              {changedEntries.length > 0 && (
                <div className="max-h-40 space-y-0.5 overflow-y-auto">
                  {changedEntries.map((entry) => {
                    const badge = statusBadgeStyle(entry.status);
                    const slashIdx = entry.path.lastIndexOf('/');
                    const fileName = slashIdx >= 0 ? entry.path.slice(slashIdx + 1) : entry.path;
                    const dirName = slashIdx >= 0 ? entry.path.slice(0, slashIdx) : '';
                    return (
                      <div
                        key={entry.path}
                        className="flex items-center justify-between gap-2 rounded-lg px-2 py-1 hover:bg-slate-50"
                      >
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span
                            className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded font-mono text-[9.5px] font-bold ring-1 ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                          <FileCode2 className="h-3 w-3 shrink-0 text-slate-400" />
                          <span className="truncate font-medium text-slate-800">{fileName}</span>
                          {dirName && (
                            <span className="truncate font-mono text-[10px] text-slate-400">
                              {dirName}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Live Working Tree Diff */}
            <div className="py-1">
              {diff?.diff ? (
                <CodeDiffViewer
                  patch={diff.diff}
                  onHunkAction={async (hunkPatch, action) => {
                    try {
                      await api.applyGitHunk(taskId, { patch: hunkPatch, action });
                      await onRefreshDiffRef.current();
                      const fresh = await api.getGitOverview(taskId, selectedBranch ?? undefined);
                      setOverview(fresh);
                      setNotice({
                        ok: true,
                        text:
                          action === 'stage'
                            ? isZh
                              ? '已暂存改动块'
                              : 'Hunk staged'
                            : isZh
                              ? '已撤回改动块'
                              : 'Hunk discarded'
                      });
                    } catch (err) {
                      setNotice({
                        ok: false,
                        text: err instanceof Error ? err.message : String(err)
                      });
                    }
                  }}
                />
              ) : (
                <div className="p-6 text-center text-[11px] text-slate-400">
                  {isZh ? '当前工作区暂无未提交的代码变更' : 'No uncommitted changes in working tree'}
                </div>
              )}
            </div>
          </div>

          {/* IDEA-Style Docked Commit Message Box + Commit / Commit & Push */}
          <div className="shrink-0 space-y-2 border-t border-slate-200 bg-slate-50/80 p-3">
            <textarea
              value={commitMessage}
              onChange={(e) => setCommitMessage(e.target.value)}
              rows={3}
              placeholder={
                isZh
                  ? '输入提交信息（如 feat(web): 优化侧边 Git 面板）...'
                  : 'Commit message (e.g. feat(web): polish Git workbench)...'
              }
              className="w-full resize-none rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11.5px] text-slate-800 outline-none focus:border-sky-400"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!commitMessage.trim() || changedEntries.length === 0 || Boolean(busyAction)}
                onClick={() => void handleCommit(false)}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-3 py-1.5 text-[11.5px] font-semibold text-white transition hover:bg-sky-700 disabled:opacity-45"
              >
                {busyAction === 'commit' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{isZh ? '提交 (Commit)' : 'Commit'}</span>
              </button>
              <button
                type="button"
                disabled={!commitMessage.trim() || changedEntries.length === 0 || Boolean(busyAction)}
                onClick={() => void handleCommit(true)}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-[11.5px] font-semibold text-white transition hover:bg-slate-800 disabled:opacity-45"
              >
                {busyAction === 'commit-push' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{isZh ? '提交并推送' : 'Commit & Push'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {task && (
        <MergeWorktreeModal
          open={mergeWorktreeOpen}
          task={task}
          onClose={() => setMergeWorktreeOpen(false)}
          onMerged={(res) => {
            setNotice({ ok: true, text: res.message });
            void loadOverview();
          }}
        />
      )}
    </div>
  );
}
