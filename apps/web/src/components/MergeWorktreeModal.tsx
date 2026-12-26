import type { MergeWorktreeResult, Task } from '@phasor/protocol';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  GitBranch,
  GitMerge,
  Loader2,
  Trash2,
  X
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../api';
import { useI18n } from '../i18n';
import { modalBackdropVariants, modalPanelVariants } from '../lib/motion';

export function MergeWorktreeModal({
  open,
  task,
  onClose,
  onMerged
}: {
  open: boolean;
  task: Task;
  onClose: () => void;
  onMerged?: (result: MergeWorktreeResult) => void;
}) {
  const { locale } = useI18n();
  const isZh = locale === 'zh';

  const [branches, setBranches] = useState<string[]>([]);
  const [targetBranch, setTargetBranch] = useState('main');
  const [autoCommitDirty, setAutoCommitDirty] = useState(true);
  const [commitMessage, setCommitMessage] = useState('');
  const [cleanupWorktree, setCleanupWorktree] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<MergeWorktreeResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setResult(null);
    setError(null);
    setCommitMessage(`chore: complete ${task.title}`);
    let cancelled = false;
    void api
      .listRepoBranches(task.repoPath)
      .then((res) => {
        if (cancelled) return;
        const candidates = res.branches.filter((b) => b !== task.branchName);
        setBranches(candidates);
        const preferred = candidates.includes('main')
          ? 'main'
          : candidates.includes('master')
            ? 'master'
            : res.currentBranch && res.currentBranch !== task.branchName
              ? res.currentBranch
              : (candidates[0] ?? 'main');
        setTargetBranch(preferred);
      })
      .catch(() => {
        if (!cancelled) {
          setBranches(['main']);
          setTargetBranch('main');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, task.repoPath, task.branchName, task.title]);

  if (typeof document === 'undefined') return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetBranch.trim() || submitting) return;
    setSubmitting(true);
    setError(null);
    setResult(null);
    try {
      const res = await api.mergeWorktreeToTarget(task.id, {
        targetBranch: targetBranch.trim(),
        autoCommitDirty,
        commitMessage: commitMessage.trim() || undefined,
        cleanupWorktree
      });
      setResult(res);
      onMerged?.(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="merge-worktree-backdrop"
          variants={modalBackdropVariants}
          initial="hidden"
          animate="visible"
          exit="exit"
          onClick={onClose}
          className="fixed inset-0 z-[110] flex items-end justify-center bg-slate-900/35 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
        >
          <motion.div
            key="merge-worktree-panel"
            variants={modalPanelVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90dvh] w-full max-w-[440px] overflow-y-auto overscroll-contain rounded-t-3xl border border-slate-200/90 bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-[0_24px_60px_-16px_rgba(15,23,42,0.28)] sm:rounded-2xl sm:pb-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200/70">
                  <GitMerge className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-[14px] font-semibold text-slate-900">
                    {isZh ? '合并 Worktree 分支回目标分支' : 'Merge Worktree Branch'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {isZh
                      ? '在主仓库安全执行 --no-ff 合并，冲突自动中止并保留分支'
                      : 'Safely merges with --no-ff in main repo; aborts cleanly on conflicts'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-3.5 text-xs">
              {/* Source -> Target visual bar */}
              <div className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50/80 p-2.5">
                <span className="inline-flex min-w-0 flex-1 items-center gap-1 truncate rounded-lg bg-violet-50 px-2 py-1 font-mono text-[11px] font-semibold text-violet-700 ring-1 ring-violet-200/70">
                  <GitBranch className="h-3 w-3 shrink-0" />
                  <span className="truncate">{task.branchName}</span>
                </span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <select
                  value={targetBranch}
                  onChange={(e) => setTargetBranch(e.target.value)}
                  className="min-w-[120px] rounded-lg border border-emerald-200 bg-white px-2 py-1 font-mono text-[11px] font-semibold text-emerald-800 outline-none focus:border-emerald-400"
                >
                  {branches.length === 0 ? (
                    <option value="main">main</option>
                  ) : (
                    branches.map((br) => (
                      <option key={br} value={br}>
                        {br}
                      </option>
                    ))
                  )}
                </select>
              </div>

              {/* Auto-commit option */}
              <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-slate-200/80 bg-slate-50/50 px-3 py-2">
                <input
                  type="checkbox"
                  checked={autoCommitDirty}
                  onChange={(e) => setAutoCommitDirty(e.target.checked)}
                  className="mt-0.5 h-3.5 w-3.5 accent-emerald-600"
                />
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-slate-800">
                    {isZh
                      ? '若有未提交改动，先自动提交'
                      : 'Auto-commit dirty worktree changes first'}
                  </div>
                  {autoCommitDirty && (
                    <input
                      value={commitMessage}
                      onChange={(e) => setCommitMessage(e.target.value)}
                      placeholder={isZh ? '提交说明...' : 'Commit message...'}
                      className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-[11px] text-slate-700 outline-none focus:border-sky-400"
                    />
                  )}
                </div>
              </label>

              {/* Cleanup worktree option */}
              <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/50 px-3 py-2">
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                  <Trash2 className="h-3.5 w-3.5 text-slate-400" />
                  <span>
                    {isZh
                      ? '合并成功后清理临时 Worktree 目录（保留 Git 分支）'
                      : 'Clean up temporary worktree directory after merge (keeps branch)'}
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={cleanupWorktree}
                  onChange={(e) => setCleanupWorktree(e.target.checked)}
                  className="h-3.5 w-3.5 accent-sky-600"
                />
              </label>

              {error && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] text-rose-800">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
                  <span className="whitespace-pre-wrap break-words">{error}</span>
                </div>
              )}

              {result && (
                <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] text-emerald-800">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  <div className="min-w-0">
                    <div className="font-semibold">
                      {isZh ? '合并成功' : 'Merged Successfully'}
                      {result.mergedCommit ? ` (${result.mergedCommit})` : ''}
                    </div>
                    <div className="mt-0.5 text-[10.5px] text-emerald-700">{result.message}</div>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50"
                >
                  {result ? (isZh ? '完成' : 'Done') : isZh ? '取消' : 'Cancel'}
                </button>
                {!result && (
                  <button
                    type="submit"
                    disabled={submitting || !targetBranch.trim()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {submitting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <GitMerge className="h-3.5 w-3.5" />
                    )}
                    <span>{isZh ? `合并到 ${targetBranch}` : `Merge into ${targetBranch}`}</span>
                  </button>
                )}
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
