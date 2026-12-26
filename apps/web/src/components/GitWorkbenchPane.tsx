import type { DiffResponse, GitCommitInfo, GitOverview } from '@phasor/protocol';
import {
  Archive,
  ArrowDownToLine,
  ArrowLeft,
  ArrowUpFromLine,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  EyeOff,
  FileCode2,
  FileDiff,
  Folder,
  FolderOpen,
  GitBranch,
  GitBranchPlus,
  GitCommitHorizontal,
  GitMerge,
  History,
  Loader2,
  MessageSquarePlus,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Star,
  Trash2,
  Undo2,
  X
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { useI18n } from '../i18n';
import { parseUnifiedGitDiffByFile } from '../lib/diff-utils';
import { usePhasorStore } from '../store';
import { CodeDiffViewer } from './CodeDiffViewer';
import { ContextMenu, type ContextMenuEntry, type ContextMenuState } from './ContextMenu';
import { GitFileHistoryModal } from './GitFileHistoryModal';
import { GitFileTree, type GitTreeFileEntry } from './GitFileTree';
import { MergeWorktreeModal } from './MergeWorktreeModal';
import { PrCiStatusStrip } from './PrCiStatusStrip';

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

function _statusBadgeStyle(status: string): { label: string; cls: string } {
  const s = status.trim().toUpperCase();
  if (s === '??' || s.includes('A')) {
    return {
      label: s === '??' ? 'U' : 'A',
      cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200'
    };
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
    void Promise.all([api.getGitOverview(taskId), onRefreshDiffRef.current().catch(() => {})])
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
    action: Parameters<typeof api.runGitAction>[1],
    branchName?: string,
    extra?: string
  ) => {
    setBusyAction(action);
    setNotice(null);
    try {
      const res = await api.runGitAction(taskId, action, branchName, extra);
      setNotice({ ok: true, text: res.output || (isZh ? '操作已完成' : 'Action completed') });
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
  const insertTextIntoComposer = usePhasorStore((s) => s.insertTextIntoComposer);
  const [selectedCommitFile, setSelectedCommitFile] = useState<string | null>(null);
  const pinFileToCanvas = usePhasorStore((s) => s.pinFileToCanvas);
  const [historyFilePath, setHistoryFilePath] = useState<string | null>(null);
  const [copiedSha, setCopiedSha] = useState(false);
  const [ctxMenu, setCtxMenu] = useState<ContextMenuState<
    | { kind: 'branch'; name: string; isRemote: boolean; isCurrent: boolean }
    | { kind: 'commit'; commit: GitCommitInfo }
    | { kind: 'file'; entry: GitTreeFileEntry }
  > | null>(null);

  const copyToClipboard = useCallback(
    (text: string, label: string) => {
      void navigator.clipboard?.writeText(text);
      setNotice({ ok: true, text: isZh ? `已复制${label}` : `Copied ${label}` });
    },
    [isZh]
  );

  const resolveAbsFilePath = useCallback(
    (relPath: string) => {
      const base = (task?.worktreePath || task?.repoPath || '').replace(/[\\/]+$/, '');
      if (!base) return relPath;
      const sep = base.includes('\\') ? '\\' : '/';
      return `${base}${sep}${relPath.replace(/[\\/]+/g, sep)}`;
    },
    [task]
  );

  const buildContextMenuItems = useCallback((): ContextMenuEntry[] => {
    if (!ctxMenu) return [];
    const { data } = ctxMenu;
    if (data.kind === 'branch') {
      const { name, isRemote, isCurrent } = data;
      const trackName = isRemote ? name.replace(/^[^/]+\//, '') : name;
      const items: ContextMenuEntry[] = [
        { kind: 'label', label: name },
        {
          id: 'branch-checkout',
          label: isRemote
            ? isZh
              ? `检出为本地分支 (${trackName})`
              : `Checkout as ${trackName}`
            : isZh
              ? '检出此分支 (Checkout)'
              : 'Checkout Branch',
          icon: <GitBranch className="h-3.5 w-3.5 text-sky-600" />,
          disabled: isCurrent,
          onSelect: () => {
            if (isRemote) {
              void runAction('create-branch-from', name, trackName);
            } else {
              void runAction('checkout', name);
            }
          }
        },
        {
          id: 'branch-diff',
          label: isZh ? '查看与主分支 Diff' : 'Compare Diff with Base',
          icon: <FileDiff className="h-3.5 w-3.5 text-violet-600" />,
          onSelect: () => {
            void handleSelectBranch(name).then(() => setShowBranchDiffView(true));
          }
        },
        {
          id: 'branch-new-from',
          label: isZh ? '基于此分支新建分支...' : 'New Branch from Here...',
          icon: <GitBranchPlus className="h-3.5 w-3.5 text-emerald-600" />,
          onSelect: () => {
            const next = window.prompt(
              isZh ? `基于 ${name} 创建新分支名：` : `New branch name from ${name}:`,
              `feat/${trackName.replace(/[^a-zA-Z0-9_-]+/g, '-')}`
            );
            if (next?.trim()) void runAction('create-branch-from', name, next.trim());
          }
        },
        {
          id: 'branch-new-session',
          label: isZh ? '在新会话 / Worktree 中打开' : 'Open in New Worktree Session',
          icon: <Sparkles className="h-3.5 w-3.5 text-sky-600" />,
          disabled: !task,
          onSelect: () => {
            if (!task) return;
            void api
              .createTask({
                title: `${trackName}`,
                description: '',
                repoPath: task.repoPath,
                useWorktree: true,
                activeAgentId: task.activeAgentId,
                activeProfileId: task.activeProfileId ?? null,
                activeModel: task.activeModel ?? null,
                executionMode: task.executionMode ?? 'full-auto',
                reasoningEffort: task.reasoningEffort ?? 'medium',
                previewUrl: null
              })
              .then((created) => selectTask(created.id));
          }
        },
        { kind: 'separator' },
        {
          id: 'branch-merge',
          label: isZh
            ? `合并到当前分支 (${overview?.currentBranch ?? ''})`
            : `Merge into ${overview?.currentBranch ?? 'Current'}`,
          icon: <GitMerge className="h-3.5 w-3.5 text-violet-600" />,
          disabled: isCurrent,
          onSelect: () => void runAction('merge', name)
        },
        {
          id: 'branch-rebase',
          label: isZh ? `将当前分支变基到此分支 (Rebase)` : `Rebase Current onto ${name}`,
          icon: <History className="h-3.5 w-3.5 text-amber-600" />,
          disabled: isCurrent,
          onSelect: () => {
            if (
              window.confirm(
                isZh
                  ? `确定将当前分支 ${overview?.currentBranch ?? ''} Rebase 到 ${name} 吗？`
                  : `Rebase ${overview?.currentBranch ?? 'current branch'} onto ${name}?`
              )
            ) {
              void runAction('rebase', name);
            }
          }
        },
        {
          id: 'branch-sync',
          label: isZh ? '同步与暂存' : 'Sync & Stash',
          icon: <RefreshCw className="h-3.5 w-3.5 text-slate-500" />,
          children: [
            {
              id: 'git-fetch',
              label: 'Fetch (--all --prune)',
              icon: <RefreshCw className="h-3.5 w-3.5 text-slate-500" />,
              onSelect: () => void runAction('fetch')
            },
            {
              id: 'git-pull',
              label: isZh ? '拉取 (Pull)' : 'Pull',
              icon: <ArrowDownToLine className="h-3.5 w-3.5 text-emerald-600" />,
              onSelect: () => void runAction('pull')
            },
            {
              id: 'git-push',
              label: isZh ? '推送 (Push)' : 'Push',
              icon: <ArrowUpFromLine className="h-3.5 w-3.5 text-sky-600" />,
              onSelect: () => void runAction('push')
            },
            { kind: 'separator' },
            {
              id: 'git-stash-push',
              label: isZh ? '储藏当前更改 (Stash Push)' : 'Stash Changes',
              icon: <Archive className="h-3.5 w-3.5 text-amber-600" />,
              onSelect: () =>
                void runAction('stash-push', `WIP on ${overview?.currentBranch ?? 'HEAD'}`)
            },
            {
              id: 'git-stash-pop',
              label: isZh ? '弹出储藏 (Stash Pop)' : 'Pop Stash',
              icon: <Undo2 className="h-3.5 w-3.5 text-slate-500" />,
              onSelect: () => void runAction('stash-pop')
            }
          ]
        },
        { kind: 'separator' },
        {
          id: 'branch-copy',
          label: isZh ? '复制分支名' : 'Copy Branch Name',
          icon: <Copy className="h-3.5 w-3.5 text-slate-500" />,
          onSelect: () => copyToClipboard(name, isZh ? '分支名' : 'branch name')
        }
      ];
      if (!isRemote) {
        items.push(
          {
            id: 'branch-rename',
            label: isZh ? '重命名分支...' : 'Rename Branch...',
            icon: <Pencil className="h-3.5 w-3.5 text-slate-500" />,
            onSelect: () => {
              const next = window.prompt(
                isZh ? `重命名分支 ${name} 为：` : `Rename ${name} to:`,
                name
              );
              if (next?.trim() && next.trim() !== name) {
                void runAction('rename-branch', name, next.trim());
              }
            }
          },
          {
            id: 'branch-delete',
            label: isZh ? '删除本地分支' : 'Delete Local Branch',
            icon: <Trash2 className="h-3.5 w-3.5 text-rose-500" />,
            danger: true,
            disabled: isCurrent,
            onSelect: () => {
              if (
                window.confirm(
                  isZh
                    ? `确定删除本地分支 "${name}"？（仅允许安全删除已合并分支）`
                    : `Delete local branch "${name}"? (Safe delete -d)`
                )
              ) {
                void runAction('delete-branch', name);
              }
            }
          }
        );
      }
      return items;
    }

    if (data.kind === 'commit') {
      const { commit } = data;
      return [
        { kind: 'label', label: `${commit.shortSha} · ${commit.author}` },
        {
          id: 'commit-diff',
          label: isZh ? '查看提交 Diff 详情' : 'View Commit Diff',
          icon: <FileDiff className="h-3.5 w-3.5 text-sky-600" />,
          onSelect: () => void handleSelectCommit(commit.sha)
        },
        {
          id: 'commit-review-ai',
          label: isZh ? '让当前 Agent 审查此提交' : 'Ask Agent to Review Commit',
          icon: <Sparkles className="h-3.5 w-3.5 text-violet-600" />,
          onSelect: () =>
            insertTextIntoComposer(
              taskId,
              isZh
                ? `请审查提交 ${commit.shortSha}（${commit.message}）的改动，检查潜在 bug、边界条件和架构风险。`
                : `Please review commit ${commit.shortSha} (${commit.message}) for potential bugs, edge cases, and architecture risks.`
            )
        },
        { kind: 'separator' },
        {
          id: 'commit-branch',
          label: isZh ? '从此提交新建分支...' : 'New Branch from Commit...',
          icon: <GitBranchPlus className="h-3.5 w-3.5 text-emerald-600" />,
          onSelect: () => {
            const next = window.prompt(
              isZh
                ? `基于提交 ${commit.shortSha} 创建分支：`
                : `New branch from ${commit.shortSha}:`,
              `fix/from-${commit.shortSha}`
            );
            if (next?.trim()) void runAction('create-branch-from', commit.sha, next.trim());
          }
        },
        {
          id: 'commit-cherry-pick',
          label: isZh ? 'Cherry-pick 到当前分支' : 'Cherry-pick onto Current',
          icon: <GitCommitHorizontal className="h-3.5 w-3.5 text-sky-600" />,
          onSelect: () => void runAction('cherry-pick', commit.sha)
        },
        {
          id: 'commit-revert',
          label: isZh ? 'Revert 撤销此提交' : 'Revert Commit',
          icon: <Undo2 className="h-3.5 w-3.5 text-amber-600" />,
          onSelect: () => {
            if (
              window.confirm(
                isZh
                  ? `确定创建新的 revert 提交来撤销 ${commit.shortSha} 吗？`
                  : `Create a revert commit for ${commit.shortSha}?`
              )
            ) {
              void runAction('revert', commit.sha);
            }
          }
        },
        {
          id: 'commit-reset-sub',
          label: isZh ? '重置当前分支到此提交 (Reset)' : 'Reset Current Branch to Here',
          icon: <RotateCcw className="h-3.5 w-3.5 text-rose-500" />,
          children: [
            {
              id: 'reset-soft',
              label: isZh ? 'Soft（保留工作区与暂存区）' : 'Soft (Keep Staged & Worktree)',
              onSelect: () => void runAction('reset-soft', commit.sha)
            },
            {
              id: 'reset-mixed',
              label: isZh ? 'Mixed（保留工作区，清空暂存）' : 'Mixed (Keep Worktree)',
              onSelect: () => void runAction('reset-mixed', commit.sha)
            },
            { kind: 'separator' },
            {
              id: 'reset-hard',
              label: isZh ? 'Hard（丢弃所有未提交更改）' : 'Hard (Discard All Changes)',
              danger: true,
              onSelect: () => {
                if (
                  window.confirm(
                    isZh
                      ? `警告：Hard Reset 到 ${commit.shortSha} 会永久丢弃当前工作区所有未提交改动，确认继续？`
                      : `WARNING: Hard reset to ${commit.shortSha} permanently discards all uncommitted changes. Continue?`
                  )
                ) {
                  void runAction('reset-hard', commit.sha);
                }
              }
            }
          ]
        },
        { kind: 'separator' },
        {
          id: 'commit-copy-short',
          label: isZh ? '复制短 SHA' : 'Copy Short SHA',
          hint: commit.shortSha,
          icon: <Copy className="h-3.5 w-3.5 text-slate-500" />,
          onSelect: () => copyToClipboard(commit.shortSha, 'SHA')
        },
        {
          id: 'commit-copy-full',
          label: isZh ? '复制完整 SHA' : 'Copy Full SHA',
          icon: <Copy className="h-3.5 w-3.5 text-slate-500" />,
          onSelect: () => copyToClipboard(commit.sha, isZh ? '完整 SHA' : 'full SHA')
        },
        {
          id: 'commit-copy-msg',
          label: isZh ? '复制提交信息' : 'Copy Commit Message',
          icon: <Copy className="h-3.5 w-3.5 text-slate-500" />,
          onSelect: () => copyToClipboard(commit.message, isZh ? '提交信息' : 'message')
        }
      ];
    }

    const { entry } = data;
    const absPath = resolveAbsFilePath(entry.path);
    return [
      { kind: 'label', label: entry.path },
      {
        id: 'file-open',
        label: isZh ? '在文件面板打开' : 'Open in Files Pane',
        icon: <FileCode2 className="h-3.5 w-3.5 text-sky-600" />,
        onSelect: () => void openFileInInspector(taskId, entry.path)
      },
      {
        id: 'file-pin-canvas',
        label: isZh ? '钉到空间画布（实时 Diff 卡）' : 'Pin to Spatial Canvas (Live Diff)',
        icon: <Pin className="h-3.5 w-3.5 text-emerald-600" />,
        onSelect: () => pinFileToCanvas({ taskId, filePath: entry.path, diffMode: true })
      },
      {
        id: 'file-history',
        label: isZh ? '查看文件 Git 历史' : 'View File Git History',
        icon: <History className="h-3.5 w-3.5 text-sky-600" />,
        onSelect: () => setHistoryFilePath(entry.path)
      },
      {
        id: 'file-quote',
        label: isZh ? '引用到聊天输入框 (@file)' : 'Reference in Chat (@file)',
        icon: <MessageSquarePlus className="h-3.5 w-3.5 text-violet-600" />,
        onSelect: () => insertTextIntoComposer(taskId, `@${entry.path}`)
      },
      {
        id: 'file-review-ai',
        label: isZh ? '让 Agent 审查此文件改动' : 'Ask Agent to Review Changes',
        icon: <Sparkles className="h-3.5 w-3.5 text-violet-600" />,
        onSelect: () =>
          insertTextIntoComposer(
            taskId,
            isZh
              ? `请审查 @${entry.path} 的最新 Git 改动，指出潜在问题或优化建议。`
              : `Please review the Git changes in @${entry.path} and point out potential issues.`
          )
      },
      { kind: 'separator' },
      {
        id: 'file-stage',
        label: isZh ? '暂存文件 (Stage)' : 'Stage File',
        icon: <Plus className="h-3.5 w-3.5 text-emerald-600" />,
        onSelect: () => void runAction('stage-file', entry.path)
      },
      {
        id: 'file-unstage',
        label: isZh ? '取消暂存 (Unstage)' : 'Unstage File',
        icon: <Undo2 className="h-3.5 w-3.5 text-slate-500" />,
        onSelect: () => void runAction('unstage-file', entry.path)
      },
      {
        id: 'file-discard',
        label: isZh ? '放弃更改 (Discard)' : 'Discard Changes',
        icon: <Trash2 className="h-3.5 w-3.5 text-rose-500" />,
        danger: true,
        onSelect: () => {
          if (
            window.confirm(
              isZh
                ? `确定放弃文件 "${entry.path}" 的所有未提交修改？（未跟踪文件将被删除）`
                : `Discard all uncommitted changes in "${entry.path}"? (Untracked files will be removed)`
            )
          ) {
            void runAction('discard-file', entry.path);
          }
        }
      },
      {
        id: 'file-gitignore',
        label: isZh ? '加入 .gitignore' : 'Add to .gitignore',
        icon: <EyeOff className="h-3.5 w-3.5 text-slate-500" />,
        onSelect: async () => {
          try {
            const res = await api.addToGitignore(taskId, entry.path);
            setNotice({
              ok: true,
              text: res.added
                ? isZh
                  ? `已将 ${res.pattern} 加入 .gitignore`
                  : `Added ${res.pattern} to .gitignore`
                : isZh
                  ? `${res.pattern} 已在 .gitignore 中`
                  : `${res.pattern} is already in .gitignore`
            });
            void loadOverview();
          } catch (err) {
            setNotice({ ok: false, text: err instanceof Error ? err.message : String(err) });
          }
        }
      },
      { kind: 'separator' },
      {
        id: 'file-open-ext',
        label: isZh ? '外部工具打开' : 'Open With',
        icon: <ExternalLink className="h-3.5 w-3.5 text-slate-500" />,
        children: [
          {
            id: 'ext-explorer',
            label: isZh ? '在资源管理器中显示' : 'Reveal in Explorer',
            icon: <FolderOpen className="h-3.5 w-3.5 text-amber-600" />,
            onSelect: () => void api.openLocalPath(absPath, 'explorer')
          },
          {
            id: 'ext-vscode',
            label: 'VS Code',
            onSelect: () => void api.openLocalPath(absPath, 'vscode')
          },
          {
            id: 'ext-cursor',
            label: 'Cursor',
            onSelect: () => void api.openLocalPath(absPath, 'cursor')
          },
          {
            id: 'ext-default',
            label: isZh ? '系统默认程序' : 'System Default',
            onSelect: () => void api.openLocalPath(absPath, 'default')
          }
        ]
      },
      {
        id: 'file-copy-rel',
        label: isZh ? '复制相对路径' : 'Copy Relative Path',
        icon: <Copy className="h-3.5 w-3.5 text-slate-500" />,
        onSelect: () => copyToClipboard(entry.path, isZh ? '相对路径' : 'relative path')
      },
      {
        id: 'file-copy-abs',
        label: isZh ? '复制绝对路径' : 'Copy Absolute Path',
        icon: <Copy className="h-3.5 w-3.5 text-slate-500" />,
        onSelect: () => copyToClipboard(absPath, isZh ? '绝对路径' : 'absolute path')
      }
    ];
  }, [
    ctxMenu,
    isZh,
    overview?.currentBranch,
    task,
    taskId,
    copyToClipboard,
    resolveAbsFilePath,
    openFileInInspector,
    insertTextIntoComposer,
    selectTask,
    pinFileToCanvas
  ]);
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
    const norm = (task?.repoPath || task?.worktreePath || '')
      .replace(/\\/g, '/')
      .replace(/\/+$/, '')
      .toLowerCase();
    return (
      projectOptions.find((p) => p.repoPath.toLowerCase() === norm) ?? projectOptions[0] ?? null
    );
  }, [projectOptions, task]);

  const selectedCommitObj = useMemo(
    () =>
      selectedCommitSha
        ? ((overview?.commits ?? []).find((c) => c.sha === selectedCommitSha) ?? null)
        : null,
    [overview, selectedCommitSha]
  );

  const commitTreeEntries = useMemo<GitTreeFileEntry[]>(() => {
    if (!commitDetail?.diff) return [];
    const parsed = parseUnifiedGitDiffByFile(commitDetail.diff);
    return Object.entries(parsed).map(([filePath, info]) => ({
      path: filePath,
      status:
        info.added > 0 && info.removed === 0
          ? 'A'
          : info.removed > 0 && info.added === 0
            ? 'D'
            : 'M',
      added: info.added,
      removed: info.removed,
      lines: info.lines
    }));
  }, [commitDetail]);

  const branchTreeEntries = useMemo<GitTreeFileEntry[]>(() => {
    if (!branchDiff?.diff) return [];
    const parsed = parseUnifiedGitDiffByFile(branchDiff.diff);
    return Object.entries(parsed).map(([filePath, info]) => ({
      path: filePath,
      status:
        info.added > 0 && info.removed === 0
          ? 'A'
          : info.removed > 0 && info.added === 0
            ? 'D'
            : 'M',
      added: info.added,
      removed: info.removed,
      lines: info.lines
    }));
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
        text:
          err instanceof Error
            ? err.message
            : isZh
              ? '加载提交变动失败'
              : 'Failed to load commit diff'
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
        text:
          err instanceof Error
            ? err.message
            : isZh
              ? '加载分支改动失败'
              : 'Failed to load branch diff'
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

  const graphLayout = useMemo(() => computeCommitGraphLayout(filteredCommits), [filteredCommits]);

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
    <div className="flex min-h-0 flex-1 flex-col bg-[var(--surface-inspector)] text-xs">
      {/* Top Project & Branch Selector Bar */}
      <div className="shrink-0 space-y-2 border-b border-slate-200/80 bg-slate-50/70 px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            {projectOptions.length > 0 && (
              <label className="inline-flex min-w-0 items-center gap-1 rounded-lg border border-slate-200/90 bg-[var(--surface-card)] px-2 py-1 text-[12px] font-medium text-slate-800 shadow-2xs">
                <Folder className="h-3.5 w-3.5 shrink-0 text-slate-500" />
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
          <span className="font-mono font-semibold text-slate-800">
            {overview?.currentBranch ?? '...'}
          </span>
          <span
            className={
              changedEntries.length === 0 ? 'text-emerald-600' : 'text-amber-600 font-medium'
            }
          >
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
            <RefreshCw
              className={`h-3 w-3 text-slate-500 ${busyAction === 'fetch' ? 'animate-spin' : ''}`}
            />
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

        <PrCiStatusStrip
          taskId={taskId}
          currentBranch={overview?.currentBranch ?? task?.branchName ?? ''}
          onRefreshOverview={() => void loadOverview()}
        />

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
              placeholder={
                isZh ? '输入新分支名，如 feat/login' : 'New branch name (e.g. feat/login)'
              }
              className="min-w-0 flex-1 rounded-lg border border-sky-300 bg-white px-2.5 py-1 font-mono text-[11px] outline-none"
              autoFocus
            />
            <button
              type="submit"
              disabled={!newBranchName.trim() || Boolean(busyAction)}
              className="rounded-lg border border-sky-200/95 bg-sky-50 px-2.5 py-1 text-[11px] font-medium text-sky-700 transition hover:bg-sky-100 disabled:opacity-50"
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
                    <span className="text-[9.5px] text-violet-600">{isZh ? '合并' : 'Merge'}</span>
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
                                onContextMenu={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  setCtxMenu({
                                    x: e.clientX,
                                    y: e.clientY,
                                    data: {
                                      kind: 'branch',
                                      name: b.name,
                                      isRemote: false,
                                      isCurrent: b.isCurrent
                                    }
                                  });
                                }}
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
                                  onContextMenu={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    setCtxMenu({
                                      x: e.clientX,
                                      y: e.clientY,
                                      data: {
                                        kind: 'branch',
                                        name: b.name,
                                        isRemote: true,
                                        isCurrent: false
                                      }
                                    });
                                  }}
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
                    placeholder={
                      isZh
                        ? '搜索提交信息、作者、分支或 SHA...'
                        : 'Text, author, branch, or hash...'
                    }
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
                          onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setCtxMenu({
                              x: e.clientX,
                              y: e.clientY,
                              data: { kind: 'commit', commit }
                            });
                          }}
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
                            <span className="hidden max-w-16 truncate sm:inline">
                              {commit.author}
                            </span>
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
                    {selectedBranch !== overview?.currentBranch &&
                      !selectedBranch.startsWith('origin/') && (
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
                ) : branchTreeEntries.length > 0 ? (
                  <GitFileTree
                    entries={branchTreeEntries}
                    selectedFile={selectedBranchFile}
                    onSelectFile={(p) => setSelectedBranchFile(selectedBranchFile === p ? null : p)}
                    onOpenFile={(p) => void openFileInInspector(taskId, p)}
                    isZh={isZh}
                  />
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
                      {copiedSha ? (
                        <Check className="h-3 w-3 text-emerald-600" />
                      ) : (
                        <Copy className="h-3 w-3 text-slate-400" />
                      )}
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
                ) : commitTreeEntries.length > 0 ? (
                  <GitFileTree
                    entries={commitTreeEntries}
                    selectedFile={selectedCommitFile}
                    onSelectFile={(p) => setSelectedCommitFile(selectedCommitFile === p ? null : p)}
                    onOpenFile={(p) => void openFileInInspector(taskId, p)}
                    isZh={isZh}
                  />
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
                <div className="max-h-52 overflow-y-auto">
                  <GitFileTree
                    entries={changedEntries.map((e) => ({ path: e.path, status: e.status }))}
                    onOpenFile={(p) => void openFileInInspector(taskId, p)}
                    onFileContextMenu={(e, entry) =>
                      setCtxMenu({ x: e.clientX, y: e.clientY, data: { kind: 'file', entry } })
                    }
                    isZh={isZh}
                    showToolbar={false}
                  />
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
                  {isZh
                    ? '当前工作区暂无未提交的代码变更'
                    : 'No uncommitted changes in working tree'}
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
                disabled={
                  !commitMessage.trim() || changedEntries.length === 0 || Boolean(busyAction)
                }
                onClick={() => void handleCommit(false)}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-sky-200/95 bg-sky-50 px-3 py-1.5 text-[11.5px] font-semibold text-sky-700 transition hover:bg-sky-100 disabled:opacity-45"
              >
                {busyAction === 'commit' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{isZh ? '提交 (Commit)' : 'Commit'}</span>
              </button>
              <button
                type="button"
                disabled={
                  !commitMessage.trim() || changedEntries.length === 0 || Boolean(busyAction)
                }
                onClick={() => void handleCommit(true)}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-indigo-200/95 bg-indigo-50 px-3 py-1.5 text-[11.5px] font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-45"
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
      <ContextMenu
        open={Boolean(ctxMenu)}
        x={ctxMenu?.x ?? 0}
        y={ctxMenu?.y ?? 0}
        items={buildContextMenuItems()}
        onClose={() => setCtxMenu(null)}
        minWidth={216}
      />
      {historyFilePath && (
        <GitFileHistoryModal
          taskId={taskId}
          filePath={historyFilePath}
          onClose={() => setHistoryFilePath(null)}
        />
      )}
    </div>
  );
}
