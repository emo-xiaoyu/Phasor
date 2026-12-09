import type { GitOverview } from '@phasor/protocol';
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ArrowUpFromLine,
  Check,
  ChevronDown,
  ChevronRight,
  DownloadCloud,
  ExternalLink,
  FileCode2,
  GitBranch,
  GitCommit,
  GitFork,
  Globe,
  Maximize2,
  Minimize2,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Terminal as TerminalIcon,
  Trash2,
  X
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, getTerminalWsUrl } from '../api';
import {
  type ElectronWebviewElement,
  clearPendingBrowserUrl,
  emitBrowserConsoleEntry,
  getPendingBrowserUrl,
  markWebviewDomReady,
  registerBrowserBridgeHandlers
} from '../lib/browserBridge';
import { useI18n } from '../i18n';
import { type InspectorTab, usePhasorStore } from '../store';
import { GitWorkbenchPane } from './GitWorkbenchPane';
import { ProcessTreeView } from './ProcessTreeView';
import { WorkspaceFilesPane } from './WorkspaceFilesPane';

interface TermTab {
  id: string;
  label: string;
  output: string;
}

function cleanTerminalOutput(raw: string): string {
  return raw
    .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, '')
    .replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '');
}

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
    toggleInspectorDockTab,
    closeInspectorPanel,
    soloInspectorPanel,
    setShowInspector,
    setInspectorWidth,
    setInspectorMaximized,
    openProcessTreeInInspector,
    refreshDiff
  } = usePhasorStore();
  const { locale, t } = useI18n();
  const isZh = locale === 'zh';

  const task = tasks.find((item) => item.id === selectedTaskId);
  const artifacts = selectedTaskId ? (artifactsByTask[selectedTaskId] ?? []) : [];
  const diff = selectedTaskId ? diffByTask[selectedTaskId] : undefined;
  const workspaceFiles = selectedTaskId ? (filesByTask[selectedTaskId] ?? []) : [];
  const isStacked = inspectorPanels.length > 1;

  // Vertical flex weights for stacked panels
  const [panelWeights, setPanelWeights] = useState<Record<InspectorTab, number>>({
    files: 1.25,
    diff: 1,
    tree: 1.15,
    preview: 1,
    terminal: 0.85
  });

  // Left horizontal resize drag state
  const draggingWidthRef = useRef(false);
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
    const onMouseMove = (e: MouseEvent) => {
      if (draggingWidthRef.current) {
        setInspectorWidth(window.innerWidth - e.clientX);
        return;
      }
      const vDrag = verticalDragRef.current;
      if (vDrag) {
        const deltaY = e.clientY - vDrag.startY;
        const totalWeight = vDrag.upperStart + vDrag.lowerStart;
        const deltaWeight = (deltaY / Math.max(200, vDrag.containerHeight)) * totalWeight * 1.4;
        const nextUpper = Math.max(0.35, Math.min(totalWeight - 0.35, vDrag.upperStart + deltaWeight));
        const nextLower = Math.max(0.35, totalWeight - nextUpper);
        setPanelWeights((prev) => ({
          ...prev,
          [vDrag.upper]: nextUpper,
          [vDrag.lower]: nextLower
        }));
      }
    };
    const onMouseUp = () => {
      draggingWidthRef.current = false;
      verticalDragRef.current = null;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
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

  // Browser tab state
  const [urlDraft, setUrlDraft] = useState(() => getPendingBrowserUrl() ?? '');
  const [activeUrl, setActiveUrl] = useState(() => getPendingBrowserUrl() ?? '');
  const [reloadNonce, setReloadNonce] = useState(0);
  const webviewRef = useRef<HTMLElement | null>(null);
  const isElectron = Boolean(window.phasorDesktop?.isElectron);
  const effectivePreviewUrl = activeUrl || task?.previewUrl || '';

  useEffect(() => {
    const pending = getPendingBrowserUrl();
    if (pending) {
      setActiveUrl(pending);
      setUrlDraft(pending);
      clearPendingBrowserUrl();
    }
    registerBrowserBridgeHandlers({
      getWebview: () => webviewRef.current as unknown as ElectronWebviewElement | null,
      getTaskId: () => selectedTaskId,
      onNavigate: (url, autoOpenInspector) => {
        setActiveUrl(url);
        setUrlDraft(url);
        clearPendingBrowserUrl();
        if (autoOpenInspector) {
          const state = usePhasorStore.getState();
          if (!state.showInspector) {
            state.soloInspectorPanel('preview');
          } else if (!state.inspectorPanels.includes('preview')) {
            state.setInspectorTab('preview');
          }
        }
      }
    });
    return () => {
      registerBrowserBridgeHandlers(null);
    };
  }, [selectedTaskId]);

  useEffect(() => {
    const wv = webviewRef.current;
    if (!wv || !isElectron) return;
    const onDomReady = () => {
      markWebviewDomReady(wv as unknown as ElectronWebviewElement);
    };
    const onDidNavigate = (evt: Event) => {
      const e = evt as unknown as { url?: string };
      if (e.url) {
        setUrlDraft(e.url);
      }
    };
    const onConsoleMessage = (evt: Event) => {
      const e = evt as unknown as {
        level?: number;
        message?: string;
        sourceId?: string;
        line?: number;
      };
      const levelMap: Record<number, 'log' | 'info' | 'warn' | 'error'> = {
        0: 'info',
        1: 'warn',
        2: 'error'
      };
      emitBrowserConsoleEntry({
        taskId: selectedTaskId || 'global',
        level: levelMap[e.level ?? 0] ?? 'log',
        message: e.message || '',
        source: e.sourceId,
        line: e.line
      });
    };
    wv.addEventListener('dom-ready', onDomReady);
    wv.addEventListener('did-navigate', onDidNavigate);
    wv.addEventListener('did-navigate-in-page', onDidNavigate);
    wv.addEventListener('console-message', onConsoleMessage);
    return () => {
      wv.removeEventListener('dom-ready', onDomReady);
      wv.removeEventListener('did-navigate', onDidNavigate);
      wv.removeEventListener('did-navigate-in-page', onDidNavigate);
      wv.removeEventListener('console-message', onConsoleMessage);
    };
  }, [effectivePreviewUrl, isElectron, selectedTaskId]);

  // Terminal tab state
  const [termTabs, setTermTabs] = useState<TermTab[]>([
    { id: 'term-1', label: 'Shell 1', output: '' }
  ]);
  const [activeTermId, setActiveTermId] = useState('term-1');
  const [termCmd, setTermCmd] = useState('');
  const termWsRef = useRef<WebSocket | null>(null);
  const termPreRef = useRef<HTMLPreElement>(null);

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

  useEffect(() => {
    if (!inspectorPanels.includes('terminal') || !selectedTaskId) return;
    const ws = new WebSocket(getTerminalWsUrl(selectedTaskId));
    termWsRef.current = ws;

    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(String(evt.data)) as { type?: string; data?: string };
        if (msg.type === 'output' && typeof msg.data === 'string') {
          setTermTabs((prev) =>
            prev.map((tab) =>
              tab.id === activeTermId
                ? { ...tab, output: (tab.output + msg.data).slice(-40000) }
                : tab
            )
          );
        }
      } catch {
        // Ignore malformed terminal message
      }
    };

    return () => {
      ws.close();
      if (termWsRef.current === ws) {
        termWsRef.current = null;
      }
    };
  }, [inspectorPanels, selectedTaskId, activeTermId]);

  useEffect(() => {
    if (termPreRef.current) {
      termPreRef.current.scrollTop = termPreRef.current.scrollHeight;
    }
  }, [termTabs, activeTermId]);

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

  const handleLoadUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = urlDraft.trim();
    if (!cleaned) return;
    const normalized = /^https?:\/\//i.test(cleaned) ? cleaned : `http://${cleaned}`;
    setActiveUrl(normalized);
    if (task) {
      await api.updateTask(task.id, { previewUrl: normalized });
    }
  };

  const sendTermCommand = (line: string) => {
    if (!termWsRef.current || termWsRef.current.readyState !== WebSocket.OPEN) return;
    termWsRef.current.send(JSON.stringify({ type: 'input', data: `${line}\r\n` }));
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

  const activeTerm = termTabs.find((item) => item.id === activeTermId) ?? termTabs[0];

  const tabs: Array<{ id: InspectorTab; label: string; icon: typeof FileCode2; activeCls: string }> = [
    {
      id: 'files',
      label: isZh ? '文件' : 'Files',
      icon: FileCode2,
      activeCls: 'bg-white text-emerald-700 ring-1 ring-emerald-200/80 shadow-2xs'
    },
    {
      id: 'diff',
      label: 'Git',
      icon: GitBranch,
      activeCls: 'bg-white text-sky-700 ring-1 ring-sky-200/80 shadow-2xs'
    },
    {
      id: 'tree',
      label: t.app.tabs.tree,
      icon: GitFork,
      activeCls: 'bg-white text-cyan-700 ring-1 ring-cyan-200/80 shadow-2xs'
    },
    {
      id: 'preview',
      label: isZh ? '浏览器' : 'Browser',
      icon: Globe,
      activeCls: 'bg-white text-violet-700 ring-1 ring-violet-200/80 shadow-2xs'
    },
    {
      id: 'terminal',
      label: isZh ? '终端' : 'Terminal',
      icon: TerminalIcon,
      activeCls: 'bg-white text-indigo-700 ring-1 ring-indigo-200/80 shadow-2xs'
    }
  ];

  const diffLines = selectedCommitDiff ? selectedCommitDiff.diff : (diff?.diff ?? '');

  const renderSectionHeader = (
    panelId: InspectorTab,
    icon: React.ReactNode,
    title: string,
    extraRight?: React.ReactNode
  ) => (
    <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50/90 px-3 py-1.5 text-[11px]">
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

  const renderGitPanel = () => (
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

        {showCommitBox && selectedTaskId && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!commitMsg.trim() || committing) return;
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
        )}

        {gitNotice && (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-sky-200 bg-sky-50/80 px-2.5 py-1 text-[10px] text-sky-800">
            <span className="truncate">{gitNotice}</span>
            <button type="button" onClick={() => setGitNotice(null)}>
              <X className="h-3 w-3" />
            </button>
          </div>
        )}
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
              {showBranches ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
              {isZh ? `分支 (${gitOverview?.branches.length ?? 0})` : `Branches (${gitOverview?.branches.length ?? 0})`}
            </span>
          </button>
          {showBranches && (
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
          )}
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
                {isZh ? '当前工作区无未提交变更，或在上方选择一个提交来查看改动。' : t.inspector.noDiff}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  const renderBrowserPanel = () => (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-white text-xs">
      {renderSectionHeader(
        'preview',
        <Globe className="h-3.5 w-3.5 text-violet-600" />,
        isZh ? '浏览器' : 'Browser'
      )}
      <div className="flex min-h-0 flex-1 flex-col p-3">
        <form onSubmit={handleLoadUrl} className="mb-2 flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              const wv = webviewRef.current as unknown as { goBack?: () => void } | null;
              wv?.goBack?.();
            }}
            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-800"
            title={isZh ? '后退' : 'Back'}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              const wv = webviewRef.current as unknown as { goForward?: () => void } | null;
              wv?.goForward?.();
            }}
            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-800"
            title={isZh ? '前进' : 'Forward'}
          >
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              const wv = webviewRef.current as unknown as { reload?: () => void } | null;
              if (wv?.reload) wv.reload();
              else setReloadNonce((n) => n + 1);
            }}
            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-800"
            title={isZh ? '刷新' : 'Reload'}
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
          <input
            value={urlDraft}
            onChange={(e) => setUrlDraft(e.target.value)}
            placeholder={effectivePreviewUrl || 'http://localhost:3000'}
            className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] text-slate-800 outline-none focus:border-violet-400 focus:bg-white"
          />
          <button
            type="submit"
            className="rounded-lg bg-slate-900 px-2.5 py-1.5 font-medium text-white hover:bg-slate-800"
          >
            {t.inspector.openBtn}
          </button>
          {effectivePreviewUrl && (
            <button
              type="button"
              onClick={() => {
                if (window.phasorDesktop?.openExternal) {
                  void window.phasorDesktop.openExternal(effectivePreviewUrl);
                } else {
                  window.open(effectivePreviewUrl, '_blank', 'noopener,noreferrer');
                }
              }}
              title={isZh ? '在外部浏览器打开' : 'Open externally'}
              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-800"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </button>
          )}
        </form>

        <div className="mb-2 flex flex-wrap items-center gap-1 text-[10px]">
          <span className="text-slate-400">{isZh ? '快捷端口：' : 'Quick:'}</span>
          {['http://localhost:3000', 'http://localhost:5173', 'http://localhost:8080'].map((u) => (
            <button
              key={u}
              type="button"
              onClick={() => {
                setUrlDraft(u);
                setActiveUrl(u);
              }}
              className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-slate-600 hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700"
            >
              {u.replace('http://localhost', '')}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-inner">
          {effectivePreviewUrl ? (
            isElectron ? (
              <webview
                ref={webviewRef as unknown as React.RefObject<HTMLElement>}
                src={effectivePreviewUrl}
                className="h-full w-full"
              />
            ) : (
              <iframe
                key={`${effectivePreviewUrl}-${reloadNonce}`}
                src={effectivePreviewUrl}
                title="Phasor Live Preview"
                className="h-full w-full border-0"
              />
            )
          ) : (
            <div className="flex h-full items-center justify-center bg-slate-50/70 p-6 text-center text-slate-400">
              {t.inspector.previewEmpty}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  const renderTerminalPanel = () => (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-white text-slate-800">
      {renderSectionHeader(
        'terminal',
        <TerminalIcon className="h-3.5 w-3.5 text-indigo-600" />,
        isZh ? '终端' : 'Terminal',
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => sendTermCommand('git status')}
            className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-600 hover:border-sky-300 hover:text-sky-700"
          >
            git status
          </button>
          <button
            type="button"
            onClick={() =>
              setTermTabs((prev) =>
                prev.map((tab) => (tab.id === activeTermId ? { ...tab, output: '' } : tab))
              )
            }
            className="rounded border border-slate-200 bg-white p-1 text-slate-500 hover:border-sky-300 hover:text-sky-700"
            title={t.terminal.clear}
          >
            <Trash2 className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (termWsRef.current?.readyState === WebSocket.OPEN) {
                termWsRef.current.send(JSON.stringify({ type: 'restart' }));
              }
            }}
            className="rounded border border-slate-200 bg-white p-1 text-slate-500 hover:border-sky-300 hover:text-sky-700"
            title={t.terminal.restart}
          >
            <RotateCcw className="h-3 w-3" />
          </button>
        </div>
      )}

      {/* Light Shell Tabs Bar */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50/70 px-2.5 py-1 text-[11px]">
        <div className="flex items-center gap-1 overflow-x-auto">
          {termTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTermId(tab.id)}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition ${
                tab.id === activeTermId
                  ? 'border border-slate-200 bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <TerminalIcon className="h-3 w-3 text-indigo-500" />
              <span>{tab.label}</span>
              {termTabs.length > 1 && (
                <span
                  onClick={(e) => {
                    e.stopPropagation();
                    setTermTabs((prev) => {
                      const next = prev.filter((item) => item.id !== tab.id);
                      if (activeTermId === tab.id && next[0]) {
                        setActiveTermId(next[0].id);
                      }
                      return next;
                    });
                  }}
                  className="ml-0.5 rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                >
                  <X className="h-2.5 w-2.5" />
                </span>
              )}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              const id = `term-${Date.now()}`;
              setTermTabs((prev) => [
                ...prev,
                { id, label: `Shell ${prev.length + 1}`, output: '' }
              ]);
              setActiveTermId(id);
            }}
            title={isZh ? '新建终端标签' : 'New terminal tab'}
            className="rounded p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
          >
            <Plus className="h-3 w-3" />
          </button>
        </div>
        {task && (
          <span className="max-w-[180px] truncate font-mono text-[10px] text-slate-400">
            {task.worktreePath}
          </span>
        )}
      </div>

      {!task ? (
        <div className="flex flex-1 items-center justify-center bg-[#FAFBFD] text-xs text-slate-400">
          {t.terminal.emptyTask}
        </div>
      ) : (
        <>
          <pre
            ref={termPreRef}
            className="flex-1 overflow-y-auto bg-[#FAFBFD] px-3 py-2.5 font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-words text-slate-800"
          >
            {cleanTerminalOutput(activeTerm?.output ?? '') || '> Ready...'}
          </pre>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!termCmd.trim()) return;
              sendTermCommand(termCmd);
              setTermCmd('');
            }}
            className="flex shrink-0 items-center gap-2 border-t border-slate-200/80 bg-white px-3 py-1.5"
          >
            <span className="font-mono text-xs font-semibold text-sky-600">PS&gt;</span>
            <input
              value={termCmd}
              onChange={(e) => setTermCmd(e.target.value)}
              placeholder={t.terminal.placeholder}
              className="flex-1 bg-transparent font-mono text-xs text-slate-800 outline-none placeholder:text-slate-400"
            />
            <button
              type="submit"
              disabled={!termCmd.trim()}
              className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-500 disabled:opacity-40"
            >
              <Send className="h-3 w-3" />
            </button>
          </form>
        </>
      )}
    </div>
  );

  return (
    <aside
      style={
        inspectorMaximized
          ? { width: '70vw' }
          : { width: `${inspectorWidth}px`, maxWidth: 'calc(100vw - 640px)', minWidth: '320px' }
      }
      className="relative flex shrink-0 flex-col border-l border-slate-200/80 bg-white/95 backdrop-blur-xl transition-[width] duration-75"
    >
      {/* Left Horizontal Resize Handle */}
      {!inspectorMaximized && (
        <div
          onMouseDown={() => {
            draggingWidthRef.current = true;
            document.body.style.cursor = 'col-resize';
            document.body.style.userSelect = 'none';
          }}
          title={isZh ? '拖拽调整宽度' : 'Drag to resize'}
          className="absolute top-0 bottom-0 -left-1 z-20 w-2 cursor-col-resize hover:bg-sky-400/30"
        />
      )}

      {/* Top Panel Header + Multi-Panel Toggle Switcher */}
      <div className="flex shrink-0 items-center gap-1.5 border-b border-slate-200/80 px-2.5 py-2">
        <div className="grid flex-1 grid-cols-5 gap-1 rounded-xl bg-slate-100/90 p-1 text-[11px]">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = inspectorPanels.includes(tab.id);
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => toggleInspectorDockTab(tab.id)}
                className={`inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-lg py-1.5 font-medium transition ${
                  active ? tab.activeCls : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => setInspectorMaximized(!inspectorMaximized)}
          title={inspectorMaximized ? (isZh ? '还原宽度' : 'Restore') : isZh ? '展开宽屏' : 'Expand'}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        >
          {inspectorMaximized ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
        </button>
        <button
          type="button"
          onClick={() => {
            setInspectorMaximized(false);
            setShowInspector(false);
          }}
          title={isZh ? '关闭右侧面板' : 'Close panel'}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Vertically Stacked Active Panels */}
      <div ref={stackContainerRef} className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {inspectorPanels.map((panelId, idx) => {
          const prevPanel = idx > 0 ? inspectorPanels[idx - 1] : null;
          return (
            <div
              key={panelId}
              style={{ flex: `${panelWeights[panelId] ?? 1} 1 0%` }}
              className="flex min-h-[120px] flex-col overflow-hidden"
            >
              {prevPanel && (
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
                  className="h-1.5 shrink-0 cursor-row-resize border-y border-slate-200/90 bg-slate-100/90 transition hover:bg-sky-400/40"
                />
              )}

              <div className="min-h-0 flex-1 overflow-hidden">
                {panelId === 'files' && (
                  <WorkspaceFilesPane
                    task={task}
                    workspaceFiles={workspaceFiles}
                    changedFiles={diff?.changedFiles ?? []}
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
                        <GitBranch className="h-3.5 w-3.5 text-sky-600" />,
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
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
