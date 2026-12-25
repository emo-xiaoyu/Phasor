import type { PrStatusResponse } from '@phasor/protocol';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  ExternalLink,
  GitPullRequest,
  Loader2,
  RefreshCw,
  Sparkles,
  Wrench,
  X,
  XCircle
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api, openExternalBrowserUrl } from '../api';
import { useI18n } from '../i18n';

export function PrCiStatusStrip({
  taskId,
  currentBranch,
  onRefreshOverview
}: {
  taskId: string;
  currentBranch: string;
  onRefreshOverview?: () => void;
}) {
  const { locale } = useI18n();
  const isZh = locale === 'zh';

  const [status, setStatus] = useState<PrStatusResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [showDraftForm, setShowDraftForm] = useState(false);
  const [loadingDraft, setLoadingDraft] = useState(false);
  const [creatingPr, setCreatingPr] = useState(false);
  const [fixingCi, setFixingCi] = useState(false);
  const [checksExpanded, setChecksExpanded] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const [draftTitle, setDraftTitle] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [draftBase, setDraftBase] = useState('main');
  const [isDraftPr, setIsDraftPr] = useState(false);

  const fetchStatus = useCallback(async () => {
    setLoading(true);
    try {
      const next = await api.getTaskPrStatus(taskId);
      setStatus(next);
    } catch {
      // Ignore transient errors when workspace is non-git
    } finally {
      setLoading(false);
    }
  }, [taskId]);

  useEffect(() => {
    setShowDraftForm(false);
    setFeedback(null);
    setChecksExpanded(false);
    void fetchStatus();
  }, [taskId, currentBranch, fetchStatus]);

  // Poll live CI checks while any check is still pending
  useEffect(() => {
    if (!status?.pr || status.summary.pending === 0) return;
    const timer = setInterval(() => {
      void fetchStatus();
    }, 12_000);
    return () => clearInterval(timer);
  }, [status?.pr, status?.summary.pending, fetchStatus]);

  const handleOpenDraft = async () => {
    if (showDraftForm) {
      setShowDraftForm(false);
      return;
    }
    setLoadingDraft(true);
    setFeedback(null);
    try {
      const draft = await api.draftTaskPr(taskId);
      setDraftTitle(draft.title);
      setDraftBody(draft.body);
      setDraftBase(draft.baseBranch || 'main');
      setShowDraftForm(true);
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setLoadingDraft(false);
    }
  };

  const handleCreatePr = async () => {
    if (!draftTitle.trim()) return;
    setCreatingPr(true);
    setFeedback(null);
    try {
      const res = await api.createTaskPr(taskId, {
        title: draftTitle.trim(),
        body: draftBody,
        baseBranch: draftBase.trim() || undefined,
        draft: isDraftPr
      });
      setShowDraftForm(false);
      setFeedback({
        ok: true,
        text: isZh
          ? `PR ${res.number ? `#${res.number} ` : ''}已创建并推送。`
          : `PR ${res.number ? `#${res.number} ` : ''}created and pushed.`
      });
      onRefreshOverview?.();
      await fetchStatus();
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setCreatingPr(false);
    }
  };

  const handleAutoFixCi = async (checkName?: string) => {
    setFixingCi(true);
    setFeedback(null);
    try {
      const res = await api.fixTaskPrCi(taskId, checkName ? { checkName } : {});
      setFeedback({
        ok: true,
        text: isZh
          ? `已拉取 ${res.failedChecksCount} 项失败 CI 日志并启动 Agent 自动修复并 Push。`
          : `Fetched failing CI logs for ${res.failedChecksCount} check(s) and started Agent auto-fix.`
      });
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setFixingCi(false);
    }
  };

  const pr = status?.pr ?? null;
  const checks = status?.checks ?? [];
  const summary = status?.summary ?? { total: 0, passed: 0, failed: 0, pending: 0 };

  return (
    <div className="space-y-1.5 rounded-xl border border-slate-200/85 bg-white px-2.5 py-2 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <GitPullRequest
            className={`h-3.5 w-3.5 shrink-0 ${
              pr
                ? pr.state === 'MERGED'
                  ? 'text-violet-600'
                  : summary.failed > 0
                    ? 'text-rose-600'
                    : 'text-emerald-600'
                : 'text-slate-400'
            }`}
          />
          {pr ? (
            <button
              type="button"
              onClick={() => void openExternalBrowserUrl(pr.url)}
              className="inline-flex min-w-0 items-center gap-1 text-[11.5px] font-semibold text-slate-800 hover:text-sky-700"
              title={pr.title}
            >
              <span className="font-mono">#{pr.number}</span>
              <span className="max-w-[160px] truncate">{pr.title}</span>
              <ExternalLink className="h-3 w-3 shrink-0 text-slate-400" />
            </button>
          ) : (
            <span className="text-[11.5px] font-medium text-slate-600">
              {isZh ? 'Pull Request 与 CI 闭环' : 'Pull Request & CI'}
            </span>
          )}

          {pr && (
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                pr.state === 'MERGED'
                  ? 'bg-violet-50 text-violet-700'
                  : pr.isDraft
                    ? 'bg-slate-100 text-slate-600'
                    : 'bg-emerald-50 text-emerald-700'
              }`}
            >
              {pr.isDraft ? 'DRAFT' : pr.state}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          {!pr && (
            <button
              type="button"
              disabled={loadingDraft}
              onClick={() => void handleOpenDraft()}
              className="inline-flex items-center gap-1 rounded-lg border border-sky-200/95 bg-sky-50 px-2.5 py-1 text-[11px] font-medium text-sky-700 shadow-2xs transition hover:bg-sky-100 disabled:opacity-50"
            >
              {loadingDraft ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Sparkles className="h-3 w-3 text-sky-500" />
              )}
              <span>{isZh ? '一键创建 PR' : 'Create PR'}</span>
            </button>
          )}

          {pr && summary.failed > 0 && (
            <button
              type="button"
              disabled={fixingCi}
              onClick={() => void handleAutoFixCi()}
              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 shadow-2xs transition hover:bg-rose-100 disabled:opacity-50"
            >
              {fixingCi ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Wrench className="h-3 w-3" />
              )}
              <span>{isZh ? 'CI 自动修复' : 'Auto-Fix CI'}</span>
            </button>
          )}

          <button
            type="button"
            disabled={loading}
            onClick={() => void fetchStatus()}
            title={isZh ? '刷新 PR / CI 状态' : 'Refresh PR / CI status'}
            className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Live CI Summary Strip */}
      {pr && summary.total > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setChecksExpanded((v) => !v)}
            className="flex w-full items-center justify-between rounded-lg bg-slate-50 px-2 py-1 text-[11px] text-slate-600 transition hover:bg-slate-100"
          >
            <div className="flex items-center gap-2">
              {checksExpanded ? (
                <ChevronDown className="h-3 w-3 text-slate-400" />
              ) : (
                <ChevronRight className="h-3 w-3 text-slate-400" />
              )}
              <span className="font-medium text-slate-700">
                CI Checks ({summary.total})
              </span>
              {summary.passed > 0 && (
                <span className="inline-flex items-center gap-0.5 text-emerald-700">
                  <CheckCircle2 className="h-3 w-3" />
                  {summary.passed}
                </span>
              )}
              {summary.pending > 0 && (
                <span className="inline-flex items-center gap-0.5 text-amber-600">
                  <Clock className="h-3 w-3" />
                  {summary.pending}
                </span>
              )}
              {summary.failed > 0 && (
                <span className="inline-flex items-center gap-0.5 font-semibold text-rose-600">
                  <XCircle className="h-3 w-3" />
                  {summary.failed}
                </span>
              )}
            </div>
            <span className="text-[10.5px] text-slate-400">
              {checksExpanded ? (isZh ? '收起' : 'Hide') : isZh ? '展开明细' : 'Details'}
            </span>
          </button>

          {checksExpanded && (
            <div className="mt-1.5 space-y-1 pl-1">
              {checks.map((c) => (
                <div
                  key={`${c.workflowName ?? ''}:${c.name}`}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/60 px-2 py-1 text-[11px]"
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    {c.status === 'passed' ? (
                      <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-600" />
                    ) : c.status === 'failed' ? (
                      <XCircle className="h-3 w-3 shrink-0 text-rose-600" />
                    ) : (
                      <Clock className="h-3 w-3 shrink-0 text-amber-500" />
                    )}
                    <span className="truncate font-medium text-slate-700">{c.name}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {c.status === 'failed' && (
                      <button
                        type="button"
                        disabled={fixingCi}
                        onClick={() => void handleAutoFixCi(c.name)}
                        className="rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-medium text-rose-700 hover:bg-rose-100"
                      >
                        {isZh ? '修复此项' : 'Fix'}
                      </button>
                    )}
                    {c.detailsUrl && (
                      <button
                        type="button"
                        onClick={() => void openExternalBrowserUrl(c.detailsUrl!)}
                        className="text-slate-400 hover:text-sky-600"
                        title={isZh ? '在浏览器打开日志' : 'Open check details'}
                      >
                        <ExternalLink className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {status && !status.cliAvailable && status.cliError && (
        <div className="rounded-lg bg-amber-50 px-2 py-1 text-[10.5px] text-amber-800">
          {isZh
            ? `未检测到 ${status.provider === 'gitlab' ? 'glab' : 'gh'} CLI，请安装并登录后使用一键 PR 与 CI 自动修复。`
            : `${status.provider === 'gitlab' ? 'glab' : 'gh'} CLI not detected. Install and sign in to enable PR & CI auto-fix.`}
        </div>
      )}

      {/* Inline Draft Composer */}
      {showDraftForm && (
        <div className="space-y-2 rounded-xl border border-slate-200 bg-[var(--surface-subtle)] p-2.5">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700">
            <span>
              {isZh
                ? `创建 Pull Request (${currentBranch} → ${draftBase})`
                : `Create Pull Request (${currentBranch} → ${draftBase})`}
            </span>
            <button
              type="button"
              onClick={() => setShowDraftForm(false)}
              className="text-slate-400 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <input
            type="text"
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            placeholder={isZh ? 'PR 标题' : 'PR Title'}
            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11.5px] text-slate-900 outline-none focus:border-slate-400"
          />
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={draftBase}
              onChange={(e) => setDraftBase(e.target.value)}
              placeholder="main"
              className="w-28 rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] text-slate-800 outline-none focus:border-slate-400"
            />
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-600 select-none">
              <input
                type="checkbox"
                checked={isDraftPr}
                onChange={(e) => setIsDraftPr(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>{isZh ? '创建为草稿 (Draft)' : 'Create as Draft'}</span>
            </label>
          </div>
          <textarea
            rows={4}
            value={draftBody}
            onChange={(e) => setDraftBody(e.target.value)}
            className="w-full resize-y rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] leading-relaxed text-slate-800 outline-none focus:border-slate-400"
          />
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setShowDraftForm(false)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
            >
              {isZh ? '取消' : 'Cancel'}
            </button>
            <button
              type="button"
              disabled={creatingPr || !draftTitle.trim()}
              onClick={() => void handleCreatePr()}
              className="inline-flex items-center gap-1 rounded-lg border border-sky-200/95 bg-sky-50 px-3 py-1 text-[11px] font-semibold text-sky-700 transition hover:bg-sky-100 disabled:opacity-50"
            >
              {creatingPr && <Loader2 className="h-3 w-3 animate-spin" />}
              <span>{isZh ? 'Push 并创建 PR' : 'Push & Create PR'}</span>
            </button>
          </div>
        </div>
      )}

      {feedback && (
        <div
          className={`flex items-center justify-between rounded-lg px-2 py-1 text-[11px] ${
            feedback.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-700'
          }`}
        >
          <span className="min-w-0 break-words">{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="ml-1 shrink-0 opacity-60 hover:opacity-100"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}
    </div>
  );
}
