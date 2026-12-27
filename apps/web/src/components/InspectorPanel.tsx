import type { GitOverview } from '@phasor/protocol';
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowUpFromLine,
  Check,
  ChevronRight,
  DownloadCloud,
  FileCode2,
  GitBranch,
  GitCommit,
  GitFork,
  Globe,
  Maximize2,
  Package,
  Plus,
  RefreshCw,
  Terminal as TerminalIcon,
  X
} from 'lucide-react';
import { motion } from 'motion/react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { api, getPluginUiUrl, type PluginUiPanelInfo } from '../api';
import { useI18n } from '../i18n';
import { silkSnappySpring } from '../lib/motion';
import {
  INSPECTOR_MAX_WIDTH,
  INSPECTOR_MIN_WIDTH,
  INSPECTOR_PANEL_ORDER,
  type InspectorTab,
  usePhasorStore
} from '../store';
import { SmoothCollapse } from './ui/SmoothCollapse';

const BrowserWorkbenchPane = lazy(() =>
  import('./BrowserWorkbenchPane').then((m) => ({ default: m.BrowserWorkbenchPane }))
);
const GitWorkbenchPane = lazy(() =>
  import('./GitWorkbenchPane').then((m) => ({ default: m.GitWorkbenchPane }))
);
const ProcessTreeView = lazy(() =>
  import('./ProcessTreeView').then((m) => ({ default: m.ProcessTreeView }))
);
const TerminalWorkbenchPane = lazy(() =>
  import('./TerminalWorkbenchPane').then((m) => ({ default: m.TerminalWorkbenchPane }))
);
const WorkspaceFilesPane = lazy(() =>
  import('./WorkspaceFilesPane').then((m) => ({ default: m.WorkspaceFilesPane }))
);

export function InspectorPanel() {
  const {
    tasks,
    selectedTaskId,
    artifactsByTask,
    diffByTask,
    filesByTask,
    inspectorPanels,
    inspectorWidth,
    inspectorMaximized,
    pluginsRevision,
    setShowInspector,
    closeInspectorPanel,
    soloInspectorPanel,
    setInspectorWidth,
    openProcessTreeInInspector,
    insertTextIntoComposer,
    refreshDiff,
    refreshTaskFiles
  } = usePhasorStore(
    useShallow((s) => ({
      tasks: s.tasks,
      selectedTaskId: s.selectedTaskId,
      artifactsByTask: s.artifactsByTask,
      diffByTask: s.diffByTask,
      filesByTask: s.filesByTask,
      inspectorPanels: s.inspectorPanels,
      inspectorWidth: s.inspectorWidth,
      inspectorMaximized: s.inspectorMaximized,
      pluginsRevision: s.pluginsRevision,
      setShowInspector: s.setShowInspector,
      closeInspectorPanel: s.closeInspectorPanel,
      soloInspectorPanel: s.soloInspectorPanel,
      setInspectorWidth: s.setInspectorWidth,
      openProcessTreeInInspector: s.openProcessTreeInInspector,
      insertTextIntoComposer: s.insertTextIntoComposer,
      refreshDiff: s.refreshDiff,
      refreshTaskFiles: s.refreshTaskFiles
    }))
  );
  const { locale, t } = useI18n();
  const isZh = locale === 'zh';

  const task = tasks.find((item) => item.id === selectedTaskId);
  const artifacts = selectedTaskId ? (artifactsByTask[selectedTaskId] ?? []) : [];
  const diff = selectedTaskId ? diffByTask[selectedTaskId] : undefined;
  const workspaceFiles = selectedTaskId ? (filesByTask[selectedTaskId] ?? []) : [];
  const isStacked = inspectorPanels.length > 1;
  const hasFilesPanel = inspectorPanels.includes('files');
  const [pluginPanels, setPluginPanels] = useState<PluginUiPanelInfo[]>([]);
  const [activePluginPanelKey, setActivePluginPanelKey] = useState<string | null>(null);
  const pluginIframeRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    let cancelled = false;
    void api
      .listPluginUiPanels('inspector.tab')
      .then((list) => {
        if (cancelled) return;
        setPluginPanels(list);
        setActivePluginPanelKey((cur) =>
          cur && list.some((p) => `${p.pluginId}:${p.panelId}` === cur) ? cur : null
        );
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [pluginsRevision]);

  const activePluginPanel = useMemo(
    () => pluginPanels.find((p) => `${p.pluginId}:${p.panelId}` === activePluginPanelKey) ?? null,
    [pluginPanels, activePluginPanelKey]
  );

  const postPluginContext = useCallback(() => {
    const win = pluginIframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(
      {
        type: 'phasor:context',
        locale,
        task: task
          ? {
              id: task.id,
              title: task.title,
              status: task.status,
              branchName: task.branchName,
              repoPath: task.repoPath
            }
          : null
      },
      '*'
    );
  }, [locale, task]);

  useEffect(() => {
    postPluginContext();
  }, [postPluginContext, activePluginPanel]);

  useEffect(() => {
    if (!activePluginPanel) return;
    const onMessage = (e: MessageEvent) => {
      if (e.source !== pluginIframeRef.current?.contentWindow) return;
      const data = e.data as
        | {
            type?: string;
            prompt?: string;
            text?: unknown;
            requestId?: string;
            toolName?: string;
            args?: Record<string, unknown>;
          }
        | undefined;
      if (data?.type === 'phasor-plugin:ready') {
        postPluginContext();
      } else if (data?.type === 'phasor-plugin:copy-text') {
        void navigator.clipboard?.writeText(String(data.text ?? '')).catch(() => {});
      } else if (
        data?.type === 'phasor-plugin:insert-prompt' &&
        typeof data.prompt === 'string' &&
        data.prompt.trim() &&
        selectedTaskId
      ) {
        insertTextIntoComposer(selectedTaskId, data.prompt.trim());
      } else if (
        data?.type === 'phasor-plugin:rpc' &&
        typeof data.requestId === 'string' &&
        typeof data.toolName === 'string'
      ) {
        const requestId = data.requestId;
        const targetWin = pluginIframeRef.current?.contentWindow;
        void api
          .invokePluginTool(
            activePluginPanel.pluginId,
            data.toolName,
            data.args && typeof data.args === 'object' ? data.args : {},
            selectedTaskId ?? undefined
          )
          .then((res) => {
            targetWin?.postMessage(
              {
                type: 'phasor:rpc-result',
                requestId,
                ok: Boolean(res.ok),
                data: res.data,
                error: res.error
              },
              '*'
            );
          })
          .catch((err) => {
            targetWin?.postMessage(
              {
                type: 'phasor:rpc-result',
                requestId,
                ok: false,
                error: err instanceof Error ? err.message : String(err)
              },
              '*'
            );
          });
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [activePluginPanel, postPluginContext, selectedTaskId, insertTextIntoComposer]);

  useEffect(() => {
    if (!selectedTaskId || !hasFilesPanel) return;
    if (!filesByTask[selectedTaskId]) {
      void refreshTaskFiles(selectedTaskId);
    }
  }, [selectedTaskId, hasFilesPanel, filesByTask, refreshTaskFiles]);

  // Vertical flex weights for stacked panels
  const [panelWeights, setPanelWeights] = useState<Record<InspectorTab, number>>({
    files: 1.25,
    diff: 1,
    tree: 1.15,
    preview: 1,
    terminal: 0.85
  });

  // Left horizontal resize drag state (120fps rAF DOM tracking; commits to store on mouseup)
  const asideRef = useRef<HTMLElement>(null);
  const draggingWidthRef = useRef(false);
  const pendingWidthRef = useRef<number | null>(null);
  const resizeRafRef = useRef<number | null>(null);
  // Vertical splitter drag state between stacked panels
  const verticalDragRef = useRef<{
    upper: InspectorTab;
    lower: InspectorTab;
    startY: number;
    upperStart: number;
    lowerStart: number;
    containerHeight: number;
  } | null>(null);
  const stackContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const setResizingAttr = (active: boolean) => {
      const asideEl = asideRef.current;
      const shellEl = asideEl?.closest<HTMLElement>('[data-inspector-shell="true"]');
      if (active) {
        asideEl?.setAttribute('data-resizing', 'true');
        shellEl?.setAttribute('data-resizing', 'true');
      } else {
        asideEl?.removeAttribute('data-resizing');
        shellEl?.removeAttribute('data-resizing');
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      if (draggingWidthRef.current) {
        const maxAllowed = Math.min(
          INSPECTOR_MAX_WIDTH,
          Math.max(INSPECTOR_MIN_WIDTH, window.innerWidth - 640)
        );
        const clamped = Math.round(
          Math.max(INSPECTOR_MIN_WIDTH, Math.min(maxAllowed, window.innerWidth - e.clientX))
        );
        pendingWidthRef.current = clamped;
        if (resizeRafRef.current === null) {
          resizeRafRef.current = window.requestAnimationFrame(() => {
            resizeRafRef.current = null;
            const targetW = pendingWidthRef.current;
            if (targetW === null) return;
            const asideEl = asideRef.current;
            if (asideEl) {
              asideEl.style.setProperty('--inspector-w', `${targetW}px`);
              const shellEl = asideEl.closest<HTMLElement>('[data-inspector-shell="true"]');
              if (shellEl) {
                shellEl.style.width = `${targetW}px`;
              }
            }
          });
        }
        return;
      }
      const vDrag = verticalDragRef.current;
      if (vDrag) {
        const clientY = e.clientY;
        if (resizeRafRef.current === null) {
          resizeRafRef.current = window.requestAnimationFrame(() => {
            resizeRafRef.current = null;
            const curDrag = verticalDragRef.current;
            if (!curDrag) return;
            const deltaY = clientY - curDrag.startY;
            const totalWeight = curDrag.upperStart + curDrag.lowerStart;
            const deltaWeight =
              (deltaY / Math.max(200, curDrag.containerHeight)) * totalWeight * 1.4;
            const nextUpper = Math.max(
              0.35,
              Math.min(totalWeight - 0.35, curDrag.upperStart + deltaWeight)
            );
            const nextLower = Math.max(0.35, totalWeight - nextUpper);
            setPanelWeights((prev) => ({
              ...prev,
              [curDrag.upper]: nextUpper,
              [curDrag.lower]: nextLower
            }));
          });
        }
      }
    };
    const onMouseUp = () => {
      if (resizeRafRef.current !== null) {
        window.cancelAnimationFrame(resizeRafRef.current);
        resizeRafRef.current = null;
      }
      if (draggingWidthRef.current) {
        draggingWidthRef.current = false;
        setResizingAttr(false);
        if (pendingWidthRef.current !== null) {
          setInspectorWidth(pendingWidthRef.current);
          pendingWidthRef.current = null;
        }
        const committedWidth = usePhasorStore.getState().inspectorWidth;
        const asideEl = asideRef.current;
        if (asideEl) {
          asideEl.style.setProperty('--inspector-w', `${committedWidth}px`);
          const shellEl = asideEl.closest<HTMLElement>('[data-inspector-shell="true"]');
          if (shellEl) {
            shellEl.style.width = `${committedWidth}px`;
          }
        }
      }
      verticalDragRef.current = null;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      if (resizeRafRef.current !== null) {
        window.cancelAnimationFrame(resizeRafRef.current);
      }
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [setInspectorWidth]);

  // Git tab state
  const [gitOverview, setGitOverview] = useState<GitOverview | null>(null);
  const [gitLoading, setGitLoading] = useState(false);
  const [gitNotice, setGitNotice] = useState<string | null>(null);
  const [branchSearch, setBranchSearch] = useState('');
  const [commitSearch, setCommitSearch] = useState('');
  const [showBranches, setShowBranches] = useState(true);
  const [showNewBranch, setShowNewBranch] = useState(false);
  const [newBranchName, setNewBranchName] = useState('');
  const [showCommitBox, setShowCommitBox] = useState(false);
  const [commitMsg, setCommitMsg] = useState('');
  const [committing, setCommitting] = useState(false);
  const [selectedCommitSha, setSelectedCommitSha] = useState<string | null>(null);
  const [selectedCommitDiff, setSelectedCommitDiff] = useState<{
    sha: string;
    stat: string;
    diff: string;
  } | null>(null);

  const loadGitOverview = useCallback(async () => {
    if (!selectedTaskId) return;
    setGitLoading(true);
    try {
      const [overview] = await Promise.all([
        api.getGitOverview(selectedTaskId),
        refreshDiff(selectedTaskId)
      ]);
      setGitOverview(overview);
    } catch (err) {
      setGitNotice(err instanceof Error ? err.message : String(err));
    } finally {
      setGitLoading(false);
    }
  }, [selectedTaskId, refreshDiff]);

  const handleRefreshGitDiff = useCallback(async () => {
    if (!selectedTaskId) return;
    await refreshDiff(selectedTaskId);
  }, [selectedTaskId, refreshDiff]);

  useEffect(() => {
    setSelectedCommitSha(null);
    setSelectedCommitDiff(null);
    setGitNotice(null);
  }, [selectedTaskId]);

  const handleGitAction = async (
    action: 'checkout' | 'create-branch' | 'fetch' | 'pull' | 'push',
    branchName?: string
  ) => {
    if (!selectedTaskId) return;
    setGitLoading(true);
    setGitNotice(null);
    try {
      const res = await api.runGitAction(selectedTaskId, action, branchName);
      setGitNotice(res.output);
      setShowNewBranch(false);
      setNewBranchName('');
      await loadGitOverview();
    } catch (err) {
      setGitNotice(err instanceof Error ? err.message : String(err));
    } finally {
      setGitLoading(false);
    }
  };

  const handleSelectCommit = async (sha: string) => {
    if (!selectedTaskId) return;
    if (selectedCommitSha === sha) {
      setSelectedCommitSha(null);
      setSelectedCommitDiff(null);
      return;
    }
    setSelectedCommitSha(sha);
    try {
      const detail = await api.getGitCommitDiff(selectedTaskId, sha);
      setSelectedCommitDiff(detail);
    } catch {
      setSelectedCommitDiff(null);
    }
  };

  const filteredBranches = useMemo(() => {
    const list = gitOverview?.branches ?? [];
    const q = branchSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((b) => b.name.toLowerCase().includes(q));
  }, [gitOverview, branchSearch]);

  const filteredCommits = useMemo(() => {
    const list = gitOverview?.commits ?? [];
    const q = commitSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (c) =>
        c.message.toLowerCase().includes(q) ||
        c.author.toLowerCase().includes(q) ||
        c.shortSha.toLowerCase().includes(q)
    );
  }, [gitOverview, commitSearch]);

  const diffLines = selectedCommitDiff ? selectedCommitDiff.diff : (diff?.diff ?? '');

  const renderSectionHeader = (
    panelId: InspectorTab,
    icon: React.ReactNode,
    title: string,
    extraRight?: React.ReactNode
  ) => (
    <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/55 px-3 py-1.5 text-[11px]">
      <div className="flex min-w-0 items-center gap-1.5 font-semibold text-slate-800">
        {icon}
        <span className="truncate">{title}</span>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {extraRight}
        {isStacked && (
          <button
            type="button"
            onClick={() => soloInspectorPanel(panelId)}
            title={t.inspector.soloSectionTip}
            className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
          >
            <Maximize2 className="h-3 w-3" />
          </button>
        )}
        <button
          type="button"
          onClick={() => closeInspectorPanel(panelId)}
          title={t.inspector.closeSectionTip}
          className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );

  const _renderGitPanel = () => (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-white text-xs">
      {renderSectionHeader(
        'diff',
        <GitBranch className="h-3.5 w-3.5 text-sky-600" />,
        'Git',
        <div className="flex items-center gap-1">
          {task && (
            <button
              type="button"
              onClick={() => void api.openLocalPath(task.worktreePath)}
              className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-100"
            >
              {isZh ? '打开项目' : 'Open'}
            </button>
          )}
          <button
            type="button"
            disabled={gitLoading}
            onClick={() => void loadGitOverview()}
            className="rounded-md border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100"
          >
            <RefreshCw className={`h-3 w-3 ${gitLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      )}

      {/* Top Branch & Repo Status Toolbar */}
      <div className="shrink-0 space-y-2 border-b border-slate-200/80 bg-slate-50/50 px-3 py-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate font-mono text-xs font-bold text-slate-900">
              {gitOverview?.currentBranch ?? task?.branchName ?? '—'}
            </span>
            <span className="shrink-0 rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
              {gitOverview?.changedCount ?? diff?.changedFiles.length ?? 0}{' '}
              {isZh ? '个改动' : 'changed'}
            </span>
            <span className="truncate text-[10px] text-slate-400">
              {gitOverview?.upstream
                ? `↑${gitOverview.ahead} ↓${gitOverview.behind}`
                : isZh
                  ? '无 upstream'
                  : 'no upstream'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowNewBranch(!showNewBranch)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-sky-300 hover:text-sky-700"
          >
            <Plus className="h-3 w-3" />
            {isZh ? '新建' : 'Branch'}
          </button>
          <button
            type="button"
            disabled={gitLoading || !task}
            onClick={() => void handleGitAction('fetch')}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-sky-300 hover:text-sky-700 disabled:opacity-40"
          >
            <DownloadCloud className="h-3 w-3" />
            Fetch
          </button>
          <button
            type="button"
            disabled={gitLoading || !task}
            onClick={() => void handleGitAction('pull')}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-sky-300 hover:text-sky-700 disabled:opacity-40"
          >
            <ArrowDownToLine className="h-3 w-3" />
            Update
          </button>
          <button
            type="button"
            disabled={gitLoading || !task}
            onClick={() => void handleGitAction('push')}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-sky-300 hover:text-sky-700 disabled:opacity-40"
          >
            <ArrowUpFromLine className="h-3 w-3" />
            Push
          </button>
          <button
            type="button"
            disabled={!task}
            onClick={() => setShowCommitBox(!showCommitBox)}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
          >
            <GitCommit className="h-3 w-3" />
            Commit
          </button>
        </div>

        {showNewBranch && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (newBranchName.trim()) {
                void handleGitAction('create-branch', newBranchName.trim());
              }
            }}
            className="flex items-center gap-1.5 pt-1"
          >
            <input
              value={newBranchName}
              onChange={(e) => setNewBranchName(e.target.value)}
              placeholder={isZh ? '输入新分支名，如 feat/sidebar' : 'New branch name...'}
              className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-[11px] outline-none focus:border-sky-400"
            />
            <button
              type="submit"
              className="rounded-lg bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-500"
            >
              {isZh ? '创建' : 'Create'}
            </button>
          </form>
        )}

        <SmoothCollapse open={Boolean(showCommitBox && selectedTaskId)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!selectedTaskId || !commitMsg.trim() || committing) return;
              setCommitting(true);
              setGitNotice(null);
              try {
                const res = await api.commitTaskGit(selectedTaskId, commitMsg.trim());
                setCommitMsg('');
                setShowCommitBox(false);
                setGitNotice(`${t.inspector.commitSuccess} (${res.commitSha})`);
                await loadGitOverview();
              } catch (err) {
                setGitNotice(err instanceof Error ? err.message : String(err));
              } finally {
                setCommitting(false);
              }
            }}
            className="flex items-center gap-1.5 pt-1"
          >
            <input
              value={commitMsg}
              onChange={(e) => setCommitMsg(e.target.value)}
              placeholder={t.inspector.commitPlaceholder}
              className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] outline-none focus:border-sky-400"
            />
            <button
              type="submit"
              disabled={!commitMsg.trim() || committing}
              className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
            >
              {committing ? t.inspector.committing : t.inspector.commitBtn}
            </button>
          </form>
        </SmoothCollapse>

        <SmoothCollapse open={Boolean(gitNotice)}>
          <div className="mt-1 flex items-center justify-between gap-2 rounded-lg border border-sky-200 bg-sky-50/80 px-2.5 py-1 text-[10px] text-sky-800">
            <span className="truncate">{gitNotice}</span>
            <button type="button" onClick={() => setGitNotice(null)}>
              <X className="h-3 w-3" />
            </button>
          </div>
        </SmoothCollapse>
      </div>

      {/* Scrollable Git Content */}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {/* Branches Section */}
        <div className="border-b border-slate-200/70 px-3 py-2">
          <button
            type="button"
            onClick={() => setShowBranches(!showBranches)}
            className="flex w-full items-center justify-between text-[11px] font-semibold text-slate-700"
          >
            <span className="inline-flex items-center gap-1">
              <ChevronRight
                className={`h-3.5 w-3.5 transition-transform duration-200 ${
                  showBranches ? 'rotate-90' : ''
                }`}
              />
              {isZh
                ? `分支 (${gitOverview?.branches.length ?? 0})`
                : `Branches (${gitOverview?.branches.length ?? 0})`}
            </span>
          </button>
          <SmoothCollapse open={showBranches}>
            <div className="mt-1.5 space-y-1.5">
              <input
                value={branchSearch}
                onChange={(e) => setBranchSearch(e.target.value)}
                placeholder={isZh ? '筛选分支或标签...' : 'Filter branches...'}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] outline-none focus:border-sky-400 focus:bg-white"
              />
              <div className="max-h-24 space-y-0.5 overflow-y-auto">
                {filteredBranches.map((b) => (
                  <button
                    key={b.name}
                    type="button"
                    disabled={b.isCurrent || b.isRemote}
                    onClick={() => void handleGitAction('checkout', b.name)}
                    className={`flex w-full items-center justify-between rounded-md px-2 py-1 text-left font-mono text-[11px] transition ${
                      b.isCurrent
                        ? 'bg-sky-50 font-semibold text-sky-800'
                        : 'text-slate-600 hover:bg-slate-100 disabled:opacity-60'
                    }`}
                  >
                    <span className="truncate">{b.name}</span>
                    {b.isCurrent ? (
                      <Check className="h-3 w-3 shrink-0 text-sky-600" />
                    ) : b.isRemote ? (
                      <span className="text-[9px] text-slate-400">remote</span>
                    ) : null}
                  </button>
                ))}
              </div>
            </div>
          </SmoothCollapse>
        </div>

        {/* Commits History List */}
        <div className="flex max-h-40 shrink-0 flex-col border-b border-slate-200/70 px-3 py-2">
          <div className="mb-1.5 flex items-center gap-2">
            <span className="shrink-0 text-[11px] font-semibold text-slate-700">
              {isZh ? '提交历史' : 'Commits'}
            </span>
            <input
              value={commitSearch}
              onChange={(e) => setCommitSearch(e.target.value)}
              placeholder={isZh ? '标题、作者或 SHA...' : 'Message, author, SHA...'}
              className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] outline-none focus:border-sky-400 focus:bg-white"
            />
          </div>
          <div className="flex-1 space-y-0.5 overflow-y-auto">
            {filteredCommits.length === 0 ? (
              <div className="py-2 text-center text-[11px] text-slate-400">
                {isZh ? '暂无提交记录' : 'No commits yet'}
              </div>
            ) : (
              filteredCommits.map((c) => {
                const selected = selectedCommitSha === c.sha;
                return (
                  <button
                    key={c.sha}
                    type="button"
                    onClick={() => void handleSelectCommit(c.sha)}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1 text-left transition ${
                      selected ? 'bg-sky-50 text-sky-900' : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="h-2 w-2 shrink-0 rounded-full border-2 border-sky-500 bg-white" />
                      {c.refs.slice(0, 1).map((r) => (
                        <span
                          key={r}
                          className="shrink-0 rounded bg-sky-100 px-1 py-0.5 font-mono text-[9px] font-semibold text-sky-700"
                        >
                          {r.replace('HEAD -> ', '')}
                        </span>
                      ))}
                      <span className="truncate text-[11px] font-medium">{c.message}</span>
                    </div>
                    <span className="shrink-0 font-mono text-[10px] text-slate-400">{c.date}</span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Bottom Diff / Commit Detail Viewer */}
        <div className="flex min-h-[120px] flex-1 flex-col p-3">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="truncate font-mono text-[10px] font-semibold text-slate-600">
              {selectedCommitDiff
                ? `${isZh ? '提交详情' : 'Commit'} ${selectedCommitDiff.sha.slice(0, 7)}`
                : diff?.stat || (isZh ? '当前工作区变更 Diff' : 'Working Tree Diff')}
            </span>
            {selectedCommitSha && (
              <button
                type="button"
                onClick={() => {
                  setSelectedCommitSha(null);
                  setSelectedCommitDiff(null);
                }}
                className="text-[10px] font-medium text-sky-600 hover:underline"
              >
                {isZh ? '返回工作区 Diff' : 'Back to Working Diff'}
              </button>
            )}
          </div>
          <div className="flex-1 overflow-auto rounded-xl border border-slate-200 bg-slate-50/80 p-2.5 font-mono text-[11px] leading-relaxed">
            {diffLines ? (
              diffLines.split('\n').map((line, i) => (
                <div
                  key={i}
                  className={
                    line.startsWith('+') && !line.startsWith('+++')
                      ? 'bg-emerald-100/70 text-emerald-900'
                      : line.startsWith('-') && !line.startsWith('---')
                        ? 'bg-rose-100/70 text-rose-900'
                        : line.startsWith('@@')
                          ? 'font-semibold text-sky-700'
                          : 'text-slate-600'
                  }
                >
                  {line || ' '}
                </div>
              ))
            ) : (
              <span className="text-slate-400">
                {isZh
                  ? '当前工作区无未提交变更，或在上方选择一个提交来查看改动。'
                  : t.inspector.noDiff}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  const [keepBrowserAlive, setKeepBrowserAlive] = useState(
    () => inspectorPanels.includes('preview') || Boolean(window.phasorDesktop?.isElectron)
  );
  useEffect(() => {
    if (inspectorPanels.includes('preview') && !keepBrowserAlive) {
      setKeepBrowserAlive(true);
    }
  }, [inspectorPanels, keepBrowserAlive]);

  const renderedPanels = useMemo(
    () =>
      INSPECTOR_PANEL_ORDER.filter(
        (id) => inspectorPanels.includes(id) || (id === 'preview' && keepBrowserAlive)
      ),
    [inspectorPanels, keepBrowserAlive]
  );

  const renderBrowserPanel = () => (
    <BrowserWorkbenchPane
      task={task}
      selectedTaskId={selectedTaskId}
      header={
        isStacked
          ? renderSectionHeader(
              'preview',
              <Globe className="h-3.5 w-3.5 text-slate-500" />,
              isZh ? '浏览器' : 'Browser'
            )
          : null
      }
    />
  );

  const renderTerminalPanel = () => (
    <TerminalWorkbenchPane
      task={task}
      selectedTaskId={selectedTaskId}
      header={
        isStacked
          ? renderSectionHeader(
              'terminal',
              <TerminalIcon className="h-3.5 w-3.5 text-slate-500" />,
              isZh ? '终端' : 'Terminal'
            )
          : null
      }
    />
  );

  const mobileInspectorTabs: Array<{
    id: InspectorTab;
    label: string;
    icon: typeof FileCode2;
  }> = [
    { id: 'files', label: isZh ? '文件' : 'Files', icon: FileCode2 },
    { id: 'diff', label: 'Git', icon: GitBranch },
    { id: 'tree', label: isZh ? '过程' : 'Tree', icon: GitFork },
    { id: 'preview', label: isZh ? '预览' : 'Web', icon: Globe },
    { id: 'terminal', label: isZh ? '终端' : 'Term', icon: TerminalIcon }
  ];

  return (
    <aside
      ref={asideRef}
      style={
        {
          '--inspector-w': inspectorMaximized ? '70vw' : `${inspectorWidth}px`
        } as React.CSSProperties
      }
      className={`relative flex h-full w-full min-w-0 flex-col bg-[var(--surface-inspector)] md:w-[var(--inspector-w)] md:min-w-[380px] md:shrink-0 md:border-l md:border-[var(--border-subtle)] ${
        inspectorMaximized ? 'md:max-w-none' : 'md:max-w-[calc(100vw-640px)]'
      }`}
    >
      {/* Mobile-Only Sticky Top Navigation Bar (1-tap back to chat + single-pane tab switcher) */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 bg-[var(--surface-card)]/95 px-2.5 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 md:hidden">
        <button
          type="button"
          onClick={() => setShowInspector(false)}
          className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-800 active:scale-95"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>{isZh ? '返回' : 'Back'}</span>
        </button>
        <div className="flex min-w-0 flex-1 items-center justify-end gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {mobileInspectorTabs.map((tab) => {
            const Icon = tab.icon;
            const active = inspectorPanels.includes(tab.id);
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => soloInspectorPanel(tab.id)}
                className={`relative inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-medium transition ${
                  active ? 'text-[var(--control-primary-fg)]' : 'bg-slate-100/80 text-slate-600'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="inspector-mobile-tab-pill"
                    transition={silkSnappySpring}
                    className="absolute inset-0 rounded-lg bg-[var(--control-primary)]"
                  />
                )}
                <Icon className="relative z-10 h-3.5 w-3.5" />
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Left Horizontal Resize Handle (Desktop Only) */}
      {!inspectorMaximized && (
        <div
          onMouseDown={() => {
            draggingWidthRef.current = true;
            pendingWidthRef.current = inspectorWidth;
            const asideEl = asideRef.current;
            const shellEl = asideEl?.closest<HTMLElement>('[data-inspector-shell="true"]');
            asideEl?.setAttribute('data-resizing', 'true');
            shellEl?.setAttribute('data-resizing', 'true');
            document.body.style.cursor = 'col-resize';
            document.body.style.userSelect = 'none';
          }}
          title={isZh ? '拖拽调整宽度' : 'Drag to resize'}
          className="absolute top-0 bottom-0 -left-1 z-20 hidden w-2 cursor-col-resize hover:bg-sky-400/30 md:block"
        />
      )}

      {/* Dynamic Sandboxed Plugin Inspector Tab Bar (shown when 1+ UI plugins contribute to inspector.tab) */}
      {pluginPanels.length > 0 && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/75 px-3 py-1.5 text-[11px]">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
            <span className="inline-flex shrink-0 items-center gap-1 font-medium text-slate-400">
              <Package className="h-3 w-3" />
              <span>{isZh ? '插件面板' : 'Plugins'}:</span>
            </span>
            {pluginPanels.map((pl) => {
              const key = `${pl.pluginId}:${pl.panelId}`;
              const active = activePluginPanelKey === key;
              const iconUri = pl.icon?.trim().startsWith('<svg')
                ? `data:image/svg+xml;utf8,${encodeURIComponent(pl.icon.trim())}`
                : null;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActivePluginPanelKey(active ? null : key)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2 py-0.5 font-medium transition ${
                    active
                      ? 'border-sky-200 bg-sky-50 font-semibold text-sky-700 shadow-2xs'
                      : 'border-slate-200/80 bg-[var(--surface-card)] text-slate-700 hover:border-sky-200 hover:bg-sky-50/40 hover:text-sky-700'
                  }`}
                >
                  {iconUri && (
                    <img
                      src={iconUri}
                      alt=""
                      width={13}
                      height={13}
                      className="shrink-0 object-contain"
                    />
                  )}
                  <span>{isZh ? pl.title.zh : pl.title.en}</span>
                </button>
              );
            })}
          </div>
          {activePluginPanel && (
            <button
              type="button"
              onClick={() => setActivePluginPanelKey(null)}
              className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-500 hover:bg-slate-200/60 hover:text-slate-800"
            >
              {isZh ? '切回工作台' : 'Back to Built-in'}
            </button>
          )}
        </div>
      )}

      {activePluginPanel ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--surface-bg)]">
          <iframe
            ref={pluginIframeRef}
            key={`${activePluginPanel.pluginId}:${activePluginPanel.panelId}`}
            title={isZh ? activePluginPanel.title.zh : activePluginPanel.title.en}
            src={getPluginUiUrl(activePluginPanel.url)}
            sandbox="allow-scripts"
            onLoad={postPluginContext}
            className="h-full w-full flex-1 border-0 bg-[var(--surface-bg)]"
          />
        </div>
      ) : (
        /* Vertically Stacked Active Panels (keeps BrowserWorkbenchPane mounted off-screen when switched away) */
        <div ref={stackContainerRef} className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {renderedPanels.map((panelId) => {
            const isVisible = inspectorPanels.includes(panelId);
            const visibleIdx = inspectorPanels.indexOf(panelId);
            const prevPanel = visibleIdx > 0 ? inspectorPanels[visibleIdx - 1] : null;
            return (
              <div
                key={panelId}
                style={isVisible ? { flex: `${panelWeights[panelId] ?? 1} 1 0%` } : undefined}
                className={
                  isVisible
                    ? 'flex min-h-[120px] flex-col overflow-hidden'
                    : 'pointer-events-none invisible fixed -left-[9999px] top-0 h-[800px] w-[1280px] overflow-hidden'
                }
              >
                {isVisible && prevPanel && (
                  <div
                    onMouseDown={(e) => {
                      verticalDragRef.current = {
                        upper: prevPanel,
                        lower: panelId,
                        startY: e.clientY,
                        upperStart: panelWeights[prevPanel] ?? 1,
                        lowerStart: panelWeights[panelId] ?? 1,
                        containerHeight: stackContainerRef.current?.clientHeight ?? 600
                      };
                      document.body.style.cursor = 'row-resize';
                      document.body.style.userSelect = 'none';
                    }}
                    title={isZh ? '上下拖拽调整面板比例' : 'Drag to resize stacked panels'}
                    className="h-1 shrink-0 cursor-row-resize border-y border-slate-100 bg-slate-50 transition hover:bg-slate-200"
                  />
                )}

                <div className="min-h-0 flex-1 overflow-hidden">
                  <Suspense
                    fallback={
                      <div className="flex h-full items-center justify-center text-xs text-slate-400">
                        {isZh ? '正在加载工作台面板...' : 'Loading workbench pane...'}
                      </div>
                    }
                  >
                    {panelId === 'files' && (
                      <WorkspaceFilesPane
                        task={task}
                        workspaceFiles={workspaceFiles}
                        changedFiles={diff?.changedFiles ?? []}
                        rawDiff={diff?.diff ?? ''}
                        artifacts={artifacts}
                        isStacked={isStacked}
                        onClose={() => closeInspectorPanel('files')}
                        onSolo={() => soloInspectorPanel('files')}
                        onTraceNode={(nodeId) => openProcessTreeInInspector(nodeId)}
                      />
                    )}
                    {panelId === 'diff' && (
                      <div className="flex h-full min-h-0 flex-col overflow-hidden bg-white text-xs">
                        {isStacked &&
                          renderSectionHeader(
                            'diff',
                            <GitBranch className="h-3.5 w-3.5 text-slate-500" />,
                            'Git'
                          )}
                        {selectedTaskId ? (
                          <GitWorkbenchPane
                            key={selectedTaskId}
                            taskId={selectedTaskId}
                            diff={diff}
                            onRefreshDiff={handleRefreshGitDiff}
                          />
                        ) : (
                          <div className="flex flex-1 items-center justify-center p-6 text-slate-400">
                            {isZh ? '请先选择一个任务会话' : 'Select a task first'}
                          </div>
                        )}
                      </div>
                    )}
                    {panelId === 'tree' && (
                      <ProcessTreeView
                        embedded
                        isStacked={isStacked}
                        onClose={() => closeInspectorPanel('tree')}
                        onSolo={() => soloInspectorPanel('tree')}
                      />
                    )}
                    {panelId === 'preview' && renderBrowserPanel()}
                    {panelId === 'terminal' && renderTerminalPanel()}
                  </Suspense>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </aside>
  );
}
