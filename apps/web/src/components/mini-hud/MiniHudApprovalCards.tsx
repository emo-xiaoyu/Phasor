import type {
  ApprovalRequest,
  ResolveApprovalInput,
  ResolveUserQuestionInput,
  UserQuestionRequest
} from '@phasor/protocol';
import { ArrowUpRight, Check, CheckCheck, Send, ShieldAlert } from 'lucide-react';
import { type MouseEvent as ReactMouseEvent, useMemo, useState } from 'react';
import { useI18n } from '../../i18n';
import { extractApprovalPeekLines, type MiniHudSkinTokens } from './living-bot-meta';

export interface MiniHudInputFocusHandlers {
  onMouseDown: (e: ReactMouseEvent<HTMLInputElement>) => void;
  onFocus: () => void;
  onBlur: () => void;
}

export interface MiniHudApprovalCardProps {
  approval: ApprovalRequest;
  dark: boolean;
  skinTokens: MiniHudSkinTokens;
  busy: boolean;
  onOpenTask: (taskId: string) => void;
  onResolve: (approvalId: string, decision: ResolveApprovalInput['decision']) => Promise<void>;
}

export function MiniHudApprovalCard({
  approval,
  dark,
  skinTokens,
  busy,
  onOpenTask,
  onResolve
}: MiniHudApprovalCardProps) {
  const { t } = useI18n();
  const peek = useMemo(() => extractApprovalPeekLines(approval, 4), [approval]);
  const muted = skinTokens.mutedCls;
  const alabaster = skinTokens.alabaster;

  return (
    <div className="phb-approval-nudge rounded-xl border border-amber-500/35 bg-amber-500/[0.09] p-2">
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex min-w-0 items-center gap-1.5 text-[11.5px] font-semibold text-amber-700 dark:text-amber-300">
          <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{approval.title || approval.toolName}</span>
        </div>
        <button
          type="button"
          onClick={() => onOpenTask(approval.taskId)}
          title={t.miniHud.jumpToTask}
          className="shrink-0 rounded-md p-0.5 text-amber-700/80 transition hover:bg-amber-500/15 dark:text-amber-300"
        >
          <ArrowUpRight className="h-3 w-3" />
        </button>
      </div>

      {peek && peek.lines.length > 0 && (
        <div
          className={`mt-1.5 overflow-hidden rounded-lg border px-2 py-1.5 font-mono text-[10px] leading-relaxed ${
            dark
              ? 'border-white/10 bg-black/35 text-slate-200'
              : alabaster
                ? 'border-[#E5DEC9] bg-[#FFFDF9] text-[#2C2824]'
                : 'border-slate-200/90 bg-white text-slate-700'
          }`}
        >
          <div className={`mb-0.5 flex items-center justify-between text-[9.5px] ${muted}`}>
            <span>
              {peek.kind === 'diff' ? t.miniHud.approvalDiffPreview : t.miniHud.approvalCmdPreview}
            </span>
            {peek.filePath && <span className="truncate font-semibold">{peek.filePath}</span>}
          </div>
          {peek.lines.map((row, rIdx) => (
            <div
              key={`${approval.id}-l-${rIdx}`}
              className={`truncate ${
                row.tone === 'add'
                  ? 'text-emerald-700 dark:text-emerald-300'
                  : row.tone === 'del'
                    ? 'text-rose-700 dark:text-rose-300'
                    : row.tone === 'cmd'
                      ? 'font-medium'
                      : muted
              }`}
            >
              {row.text}
            </div>
          ))}
        </div>
      )}

      <div className="mt-1.5 flex items-center gap-1">
        <button
          type="button"
          disabled={busy}
          onClick={() => void onResolve(approval.id, 'allow_once')}
          className={`inline-flex flex-1 items-center justify-center gap-1 rounded-lg border px-2 py-1 text-[10.5px] font-medium transition disabled:opacity-50 ${
            dark
              ? 'border-emerald-400/35 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
              : 'border-emerald-300/80 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
          }`}
        >
          <Check className="h-3 w-3" />
          {t.miniHud.allowOnce}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void onResolve(approval.id, 'allow_always')}
          className="inline-flex items-center justify-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[10.5px] font-medium text-emerald-700 transition hover:bg-emerald-500/20 disabled:opacity-50 dark:text-emerald-300"
        >
          <CheckCheck className="h-3 w-3" />
          {t.miniHud.allowAlways}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void onResolve(approval.id, 'reject_once')}
          className="inline-flex items-center justify-center rounded-lg border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-[10.5px] font-medium text-rose-600 transition hover:bg-rose-500/20 disabled:opacity-50 dark:text-rose-300"
        >
          {t.miniHud.deny}
        </button>
      </div>
    </div>
  );
}

export interface MiniHudQuestionCardProps {
  question: UserQuestionRequest;
  dark: boolean;
  skinTokens: MiniHudSkinTokens;
  busy: boolean;
  inputHandlers: MiniHudInputFocusHandlers;
  onOpenTask: (taskId: string) => void;
  onResolve: (questionId: string, payload: ResolveUserQuestionInput) => Promise<void>;
}

export function MiniHudQuestionCard({
  question,
  dark,
  skinTokens,
  busy,
  inputHandlers,
  onOpenTask,
  onResolve
}: MiniHudQuestionCardProps) {
  const { locale, t } = useI18n();
  const isZh = locale === 'zh';
  const alabaster = skinTokens.alabaster;
  const muted = skinTokens.mutedCls;

  const items = question.questions;
  const isBatch = items.length > 1;
  const [stepIdx, setStepIdx] = useState(0);
  const [selectedByKey, setSelectedByKey] = useState<Record<string, string[]>>({});
  const [customByKey, setCustomByKey] = useState<Record<string, string>>({});

  const safeIdx = Math.min(stepIdx, Math.max(0, items.length - 1));
  const currentQ = items[safeIdx];
  if (!currentQ) return null;

  const qKey = currentQ.id || currentQ.question;
  const isMulti = Boolean(currentQ.multiSelect);
  const currentPicks = selectedByKey[qKey] ?? [];
  const currentCustom = customByKey[qKey] ?? '';

  const buildFinalAnswers = (
    overrideKey?: string,
    overrideValues?: string[]
  ): Record<string, string[]> => {
    const out: Record<string, string[]> = {};
    for (const item of items) {
      const k = item.id || item.question;
      if (overrideKey && k === overrideKey && overrideValues) {
        if (overrideValues.length > 0) out[k] = overrideValues;
        continue;
      }
      const picked = selectedByKey[k] ?? [];
      const typed = (customByKey[k] ?? '').trim();
      const merged = typed ? Array.from(new Set([...picked, typed])) : picked;
      if (merged.length > 0) {
        out[k] = merged;
      }
    }
    return out;
  };

  const answeredCount = items.reduce((acc, item) => {
    const k = item.id || item.question;
    const hasPick = (selectedByKey[k]?.length ?? 0) > 0;
    const hasTyped = Boolean((customByKey[k] ?? '').trim());
    return acc + (hasPick || hasTyped ? 1 : 0);
  }, 0);

  const handleOptionClick = (label: string) => {
    if (!isBatch && !isMulti) {
      void onResolve(question.id, {
        answers: { [qKey]: [label] },
        cancelled: false
      });
      return;
    }

    if (isMulti) {
      setSelectedByKey((prev) => {
        const cur = prev[qKey] ?? [];
        const next = cur.includes(label) ? cur.filter((x) => x !== label) : [...cur, label];
        return { ...prev, [qKey]: next };
      });
      return;
    }

    // Batch single-select: save pick and advance cleanly to next unanswered question
    setSelectedByKey((prev) => ({ ...prev, [qKey]: [label] }));
    if (safeIdx < items.length - 1) {
      setStepIdx(safeIdx + 1);
    }
  };

  const handleSubmitCurrentOrAll = () => {
    if (isBatch) {
      const answers = buildFinalAnswers();
      if (Object.keys(answers).length === 0) return;
      void onResolve(question.id, { answers, cancelled: false });
      return;
    }
    const typed = currentCustom.trim();
    const values = typed ? Array.from(new Set([...currentPicks, typed])) : currentPicks;
    if (values.length === 0) return;
    void onResolve(question.id, {
      answers: { [qKey]: values },
      cancelled: false
    });
  };

  return (
    <div
      className={`phb-approval-nudge rounded-xl border p-2 ${
        dark
          ? 'border-sky-400/35 bg-sky-500/10'
          : alabaster
            ? 'border-[#D9C3AC] bg-[#F8EFE5]/70'
            : 'border-sky-300/60 bg-sky-50/70'
      }`}
    >
      <div className="flex items-start justify-between gap-1.5">
        <div className="min-w-0 flex-1">
          {isBatch && (
            <div className="mb-1 flex items-center gap-1">
              {items.map((item, idx) => {
                const k = item.id || item.question;
                const done =
                  (selectedByKey[k]?.length ?? 0) > 0 || Boolean((customByKey[k] ?? '').trim());
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setStepIdx(idx)}
                    className={`rounded-md px-1.5 py-0.2 font-mono text-[9.5px] font-semibold transition ${
                      idx === safeIdx
                        ? skinTokens.accentBtnCls
                        : done
                          ? 'bg-emerald-500/18 text-emerald-700 dark:text-emerald-300'
                          : dark
                            ? 'bg-white/10 text-slate-400'
                            : 'bg-black/[0.06] text-slate-500'
                    }`}
                  >
                    {idx + 1}
                    {done ? '✓' : ''}
                  </button>
                );
              })}
              <span className={`ml-auto font-mono text-[9.5px] ${muted}`}>
                {isZh
                  ? `${safeIdx + 1}/${items.length} ${t.miniHud.questionStepOf}`
                  : `${safeIdx + 1} ${t.miniHud.questionStepOf} ${items.length}`}
              </span>
            </div>
          )}
          <div className="line-clamp-2 text-[11.5px] font-semibold">{currentQ.question}</div>
        </div>
        <button
          type="button"
          onClick={() => onOpenTask(question.taskId)}
          title={t.miniHud.jumpToTask}
          className="shrink-0 rounded-md p-0.5 opacity-70 transition hover:opacity-100"
        >
          <ArrowUpRight className="h-3 w-3" />
        </button>
      </div>

      {currentQ.options.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {currentQ.options.slice(0, 6).map((opt) => {
            const picked = currentPicks.includes(opt.label);
            return (
              <button
                key={opt.label}
                type="button"
                disabled={busy}
                onClick={() => handleOptionClick(opt.label)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10.5px] font-medium transition ${
                  picked
                    ? skinTokens.accentBtnCls
                    : dark
                      ? 'border-white/15 bg-white/10 text-white hover:bg-sky-500/25'
                      : alabaster
                        ? 'border-[#E5DEC9] bg-[#FFFDF9] text-[#1F1D1A] hover:border-[#9A5B25]/50'
                        : 'border-sky-200 bg-white text-slate-800 hover:bg-sky-50'
                }`}
              >
                {isMulti && (
                  <span
                    className={`inline-flex h-3 w-3 items-center justify-center rounded-xs border text-[8px] ${
                      picked ? 'border-current bg-current/15' : 'border-current/35'
                    }`}
                  >
                    {picked ? '✓' : ''}
                  </span>
                )}
                <span>{opt.label}</span>
                {opt.recommended && (
                  <span
                    className="rounded px-1 text-[9px] font-semibold"
                    style={{
                      backgroundColor: `${skinTokens.accentHex}1F`,
                      color: skinTokens.accentHex
                    }}
                  >
                    ★ {t.miniHud.recommendedBadge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      <form
        className="mt-1.5 flex items-center gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          if (isBatch && safeIdx < items.length - 1 && currentCustom.trim()) {
            setStepIdx(safeIdx + 1);
            return;
          }
          handleSubmitCurrentOrAll();
        }}
      >
        <input
          value={currentCustom}
          onMouseDown={inputHandlers.onMouseDown}
          onFocus={inputHandlers.onFocus}
          onBlur={inputHandlers.onBlur}
          onChange={(e) =>
            setCustomByKey((prev) => ({
              ...prev,
              [qKey]: e.target.value
            }))
          }
          placeholder={t.miniHud.quickReplyPlaceholder}
          className={`min-w-0 flex-1 rounded-lg border px-2 py-1 text-[11px] outline-none ${
            dark
              ? 'border-white/15 bg-black/30 text-white placeholder:text-slate-500'
              : alabaster
                ? 'border-[#E5DEC9] bg-[#FFFDF9] text-[#1F1D1A] placeholder:text-[#9A9184]'
                : 'border-slate-200 bg-white text-slate-900 placeholder:text-slate-400'
          }`}
        />
        {!isBatch && !isMulti && (
          <button
            type="submit"
            disabled={busy || !currentCustom.trim()}
            className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border transition disabled:opacity-40 ${skinTokens.accentBtnCls}`}
          >
            <Send className="h-3 w-3" />
          </button>
        )}
      </form>

      {(isBatch || isMulti) && (
        <div className="mt-1.5 flex items-center justify-between gap-1.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => void onResolve(question.id, { answers: {}, cancelled: true })}
            className={`rounded-lg px-2 py-0.5 text-[10px] font-medium transition hover:underline ${muted}`}
          >
            {t.miniHud.cancelQuestion}
          </button>
          <button
            type="button"
            disabled={busy || answeredCount === 0}
            onClick={handleSubmitCurrentOrAll}
            className={`rounded-lg border px-2.5 py-0.5 text-[10.5px] font-semibold transition disabled:opacity-40 ${skinTokens.accentBtnCls}`}
          >
            {isBatch
              ? `${t.miniHud.submitAllAnswers} (${answeredCount}/${items.length})`
              : `${t.miniHud.confirmMultiAnswer} (${currentPicks.length + (currentCustom.trim() ? 1 : 0)})`}
          </button>
        </div>
      )}
    </div>
  );
}
