import {
  Copy,
  FileCode2,
  GitBranch,
  GitCommitHorizontal,
  History,
  Loader2,
  RefreshCw,
  Sparkles,
  X
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { useI18n } from '../i18n';
import { usePhasorStore } from '../store';
import { ContextMenu, type ContextMenuEntry, type ContextMenuState } from './ContextMenu';

interface CommitEntry {
  sha: string;
  shortSha: string;
  author: string;
  date: string;
  message: string;
}

interface GitFileHistoryModalProps {
  taskId: string;
  filePath: string;
  onClose: () => void;
}

export function GitFileHistoryModal({ taskId, filePath, onClose }: GitFileHistoryModalProps) {
  const { locale } = useI18n();
  const isZh = locale === 'zh';
  const openFileInInspector = usePhasorStore((s) => s.openFileInInspector);
  const insertTextIntoComposer = usePhasorStore((s) => s.insertTextIntoComposer);

  const [commits, setCommits] = useState<CommitEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedSha, setSelectedSha] = useState<string | null>(null);
  const [diffText, setDiffText] = useState('');
  const [diffLoading, setDiffLoading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [ctxMenu, setCtxMenu] = useState<ContextMenuState<CommitEntry> | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2200);
  }, []);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getGitFileHistory(taskId, filePath, 50);
      setCommits(res.commits);
      if (res.commits.length > 0) {
        setSelectedSha((prev) =>
          prev && res.commits.some((c) => c.sha === prev) ? prev : res.commits[0].sha
        );
      } else {
        setSelectedSha(null);
        setDiffText('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [taskId, filePath]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    if (!selectedSha) return;
    let cancelled = false;
    setDiffLoading(true);
    api
      .getGitCommitFileDiff(taskId, selectedSha, filePath)
      .then((res) => {
        if (!cancelled) setDiffText(res.diff || '');
      })
      .catch(() => {
        if (!cancelled) setDiffText('');
      })
      .finally(() => {
        if (!cancelled) setDiffLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [taskId, selectedSha, filePath]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const copyText = useCallback(
    (val: string, label: string) => {
      navigator.clipboard?.writeText(val).catch(() => {});
      showToast(isZh ? `已复制${label}` : `Copied ${label}`);
    },
    [isZh, showToast]
  );

  const buildCommitMenuItems = (): ContextMenuEntry[] => {
    if (!ctxMenu) return [];
    const c = ctxMenu.data;
    return [
      { kind: 'label', label: `${c.shortSha} · ${c.author}` },
      {
        id: 'hist-ask-ai',
        label: isZh ? '让 Agent 分析此次改动' : 'Ask Agent to Analyze Commit',
        icon: <Sparkles className="h-3.5 w-3.5 text-violet-600" />,
        onSelect: () => {
          insertTextIntoComposer(
            taskId,
            isZh
              ? `请分析提交 ${c.shortSha} (${c.message}) 对 @${filePath} 的改动意图与潜在影响。`
              : `Please analyze commit ${c.shortSha} (${c.message}) changes to @${filePath}.`
          );
          onClose();
        }
      },
      {
        id: 'hist-branch-from',
        label: isZh ? '从此提交新建分支...' : 'Create Branch from Commit...',
        icon: <GitBranch className="h-3.5 w-3.5 text-sky-600" />,
        onSelect: async () => {
          const name = window.prompt(
            isZh ? `基于 ${c.shortSha} 创建分支：` : `Create branch from ${c.shortSha}:`,
            `fix/${c.shortSha}`
          );
          if (!name?.trim()) return;
          try {
            await api.runGitAction(taskId, 'create-branch-from', name.trim(), c.sha);
            showToast(isZh ? `已创建分支 ${name.trim()}` : `Created branch ${name.trim()}`);
          } catch (err) {
            showToast(err instanceof Error ? err.message : String(err));
          }
        }
      },
      {
        id: 'hist-cherry-pick',
        label: isZh ? 'Cherry-pick 到当前分支' : 'Cherry-pick onto Current',
        icon: <GitCommitHorizontal className="h-3.5 w-3.5 text-emerald-600" />,
        onSelect: async () => {
          try {
            await api.runGitAction(taskId, 'cherry-pick', c.sha);
            showToast(isZh ? `已 Cherry-pick ${c.shortSha}` : `Cherry-picked ${c.shortSha}`);
          } catch (err) {
            showToast(err instanceof Error ? err.message : String(err));
          }
        }
      },
      { kind: 'separator' },
      {
        id: 'hist-copy-short',
        label: isZh ? '复制短 SHA' : 'Copy Short SHA',
        icon: <Copy className="h-3.5 w-3.5 text-slate-500" />,
        onSelect: () => copyText(c.shortSha, 'SHA')
      },
      {
        id: 'hist-copy-full',
        label: isZh ? '复制完整 SHA' : 'Copy Full SHA',
        icon: <Copy className="h-3.5 w-3.5 text-slate-500" />,
        onSelect: () => copyText(c.sha, 'SHA')
      },
      {
        id: 'hist-copy-msg',
        label: isZh ? '复制提交信息' : 'Copy Commit Message',
        icon: <Copy className="h-3.5 w-3.5 text-slate-500" />,
        onSelect: () => copyText(c.message, isZh ? '提交信息' : 'commit message')
      }
    ];
  };

  const selectedCommit = commits.find((c) => c.sha === selectedSha) ?? null;

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-900/25 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-[78vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-[var(--surface-bg)] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <History className="h-4 w-4 shrink-0 text-sky-600" />
            <span className="text-sm font-semibold text-slate-900">
              {isZh ? '文件 Git 历史' : 'File Git History'}
            </span>
            <span className="truncate rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-600">
              {filePath}
            </span>
            <span className="shrink-0 text-xs text-slate-400">({commits.length})</span>
          </div>
          <div className="flex items-center gap-1.5">
            {toast && (
              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
                {toast}
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                void openFileInInspector(taskId, filePath);
                onClose();
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-50"
            >
              <FileCode2 className="h-3.5 w-3.5 text-sky-600" />
              {isZh ? '打开当前文件' : 'Open Current File'}
            </button>
            <button
              type="button"
              onClick={() => void loadHistory()}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-50"
              title={isZh ? '刷新历史' : 'Refresh history'}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex min-h-0 flex-1">
          {/* Left Commit List */}
          <div className="w-80 shrink-0 overflow-y-auto border-r border-slate-200 bg-white p-2">
            {loading ? (
              <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin" />
                {isZh ? '加载历史记录...' : 'Loading commits...'}
              </div>
            ) : error ? (
              <div className="rounded-lg bg-rose-50 p-3 text-xs text-rose-600">{error}</div>
            ) : commits.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                {isZh
                  ? '该文件暂无 Git 提交历史（可能是未跟踪文件）'
                  : 'No Git history found for this file'}
              </div>
            ) : (
              <div className="space-y-1">
                {commits.map((c) => {
                  const active = c.sha === selectedSha;
                  return (
                    <button
                      key={c.sha}
                      type="button"
                      onClick={() => setSelectedSha(c.sha)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setCtxMenu({ x: e.clientX, y: e.clientY, data: c });
                      }}
                      className={`w-full rounded-xl border px-2.5 py-2 text-left transition ${
                        active
                          ? 'border-sky-300 bg-sky-50/70 shadow-xs'
                          : 'border-transparent hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="font-mono text-[11px] font-semibold text-sky-700">
                          {c.shortSha}
                        </span>
                        <span className="truncate text-[10px] text-slate-400">
                          {c.date ? new Date(c.date).toLocaleString() : ''}
                        </span>
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-xs font-medium text-slate-800">
                        {c.message}
                      </p>
                      <div className="mt-1 truncate text-[10px] text-slate-400">{c.author}</div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Diff Viewer */}
          <div className="flex min-w-0 flex-1 flex-col bg-[var(--surface-bg)]">
            {selectedCommit && (
              <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 bg-white/80 px-4 py-2 text-xs">
                <div className="min-w-0 truncate font-medium text-slate-700">
                  <span className="mr-2 font-mono text-sky-700">{selectedCommit.shortSha}</span>
                  {selectedCommit.message}
                </div>
                <button
                  type="button"
                  onClick={() => copyText(selectedCommit.sha, 'SHA')}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-600 hover:bg-slate-50"
                >
                  <Copy className="h-3 w-3" />
                  SHA
                </button>
              </div>
            )}
            <div className="min-h-0 flex-1 overflow-auto p-3 font-mono text-[11.5px] leading-relaxed">
              {diffLoading ? (
                <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-400">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {isZh ? '加载提交 Diff...' : 'Loading commit diff...'}
                </div>
              ) : !diffText ? (
                <div className="py-12 text-center text-xs text-slate-400">
                  {isZh
                    ? '选择左侧提交以查看该文件的变更内容'
                    : 'Select a commit to inspect file diff'}
                </div>
              ) : (
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                  {diffText.split(/\r?\n/).map((line, idx) => {
                    let cls = 'text-slate-700';
                    if (
                      line.startsWith('+++') ||
                      line.startsWith('---') ||
                      line.startsWith('diff ')
                    ) {
                      cls = 'bg-slate-100 font-semibold text-slate-600';
                    } else if (line.startsWith('@@')) {
                      cls = 'bg-sky-50 text-sky-700 font-medium';
                    } else if (line.startsWith('+')) {
                      cls = 'bg-emerald-50/90 text-emerald-800';
                    } else if (line.startsWith('-')) {
                      cls = 'bg-rose-50/90 text-rose-800';
                    }
                    return (
                      <div key={idx} className={`whitespace-pre px-3 py-0.5 ${cls}`}>
                        {line || ' '}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <ContextMenu
        open={Boolean(ctxMenu)}
        x={ctxMenu?.x ?? 0}
        y={ctxMenu?.y ?? 0}
        onClose={() => setCtxMenu(null)}
        items={buildCommitMenuItems()}
      />
    </div>
  );
}
