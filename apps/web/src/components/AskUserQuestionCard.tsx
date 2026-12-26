import type { UserQuestionItem } from '@phasor/protocol';
import { Check, CheckCircle2, HelpCircle, Loader2, Send, Sparkles } from 'lucide-react';
import { useRef, useState } from 'react';
import { isImeComposing } from '../lib/ime';

export function AskUserQuestionCard({
  title,
  questions,
  isLiveBlocking = false,
  isZh,
  onSubmit,
  onCancel
}: {
  title?: string;
  questions: UserQuestionItem[];
  isLiveBlocking?: boolean;
  isZh: boolean;
  onSubmit: (answers: Record<string, string[]>) => Promise<void>;
  onCancel?: () => Promise<void>;
}) {
  const [selected, setSelected] = useState<Record<string, string[]>>(() => {
    // Pre-select recommended option if a single-select question has one? Keep clean & let user click or use 1-click "采纳推荐"
    return {};
  });
  const [customActive, setCustomActive] = useState<Record<string, boolean>>({});
  const [customText, setCustomText] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const compositionEndAtRef = useRef(0);

  const hasAnyRecommended = questions.some((q) => q.options.some((o) => o.recommended));

  const toggleOption = (qKey: string, label: string, multiSelect: boolean) => {
    if (submitting || submitted) return;
    setSelected((prev) => {
      const cur = prev[qKey] ?? [];
      if (multiSelect) {
        const exists = cur.includes(label);
        return {
          ...prev,
          [qKey]: exists ? cur.filter((x) => x !== label) : [...cur, label]
        };
      }
      setCustomActive((c) => ({ ...c, [qKey]: false }));
      return { ...prev, [qKey]: [label] };
    });
  };

  const toggleCustom = (qKey: string, multiSelect: boolean) => {
    if (submitting || submitted) return;
    const next = !customActive[qKey];
    setCustomActive((prev) => ({ ...prev, [qKey]: next }));
    if (next && !multiSelect) {
      setSelected((prev) => ({ ...prev, [qKey]: [] }));
    }
  };

  const buildFinalAnswers = (): Record<string, string[]> => {
    const out: Record<string, string[]> = {};
    questions.forEach((q, idx) => {
      const key = q.id || `q${idx + 1}`;
      const picks = [...(selected[key] ?? [])];
      const custom = customActive[key] ? (customText[key] ?? '').trim() : '';
      if (custom) picks.push(custom);
      if (picks.length > 0) {
        out[key] = picks;
      }
    });
    return out;
  };

  const finalAnswers = buildFinalAnswers();
  const answeredCount = Object.keys(finalAnswers).length;
  const canSubmit = answeredCount > 0 && !submitting && !submitted;

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    try {
      await onSubmit(finalAnswers);
      setSubmitted(true);
    } finally {
      setSubmitting(false);
    }
  };

  const handleAcceptRecommended = async () => {
    if (submitting || submitted) return;
    const recAnswers: Record<string, string[]> = {};
    questions.forEach((q, idx) => {
      const key = q.id || `q${idx + 1}`;
      const rec = q.options.find((o) => o.recommended) ?? q.options[0];
      if (rec) recAnswers[key] = [rec.label];
    });
    setSelected(recAnswers);
    setCustomActive({});
    setSubmitting(true);
    try {
      await onSubmit(recAnswers);
      setSubmitted(true);
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div className="phasor-animate-in flex items-center gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-3.5 py-2 text-xs text-emerald-800">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
        <span className="font-medium">
          {isZh ? '已提交你的选择，Agent 正在继续执行…' : 'Selections submitted, continuing…'}
        </span>
      </div>
    );
  }

  return (
    <div className="phasor-animate-in rounded-2xl border border-sky-200/90 bg-gradient-to-br from-sky-50/55 via-white to-indigo-50/30 p-4 text-xs shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-sky-200 bg-sky-100/80 text-sky-700">
            <HelpCircle className="h-3.5 w-3.5" />
          </span>
          <div>
            <div className="text-[12.5px] font-bold text-slate-900">
              {title || (isZh ? '人机协同 · 请确认方案与方向' : 'Human-in-the-Loop Decision')}
            </div>
            <div className="text-[10.5px] text-slate-500">
              {isLiveBlocking
                ? isZh
                  ? 'Agent 正在等待你的交互选择以继续执行'
                  : 'Agent is paused waiting for your selection'
                : isZh
                  ? `共 ${questions.length} 个问题，点击下方选项或输入自定义想法即可一键回复`
                  : `${questions.length} question(s) — pick options below or type a custom response`}
            </div>
          </div>
        </div>
        {hasAnyRecommended && (
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleAcceptRecommended()}
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-50"
          >
            <Sparkles className="h-3 w-3" />
            <span>{isZh ? '一键采纳推荐项' : 'Accept Recommended'}</span>
          </button>
        )}
      </div>

      <div className="space-y-4">
        {questions.map((q, qIdx) => {
          const qKey = q.id || `q${qIdx + 1}`;
          const picks = selected[qKey] ?? [];
          const isCustomOn = Boolean(customActive[qKey]);
          return (
            <div key={qKey} className="space-y-2">
              <div className="flex flex-wrap items-center gap-1.5 text-[12px] font-semibold text-slate-900">
                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-900 font-mono text-[10px] font-bold text-white">
                  {qIdx + 1}
                </span>
                <span>{q.question}</span>
                {q.multiSelect && (
                  <span className="rounded bg-violet-50 px-1.5 py-0.5 text-[10px] font-medium text-violet-700">
                    {isZh ? '可多选' : 'Multi-select'}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 gap-1.5 pl-6">
                {q.options.map((opt, oIdx) => {
                  const isPicked = picks.includes(opt.label);
                  return (
                    <button
                      key={`${qKey}-${oIdx}`}
                      type="button"
                      disabled={submitting}
                      onClick={() => toggleOption(qKey, opt.label, q.multiSelect)}
                      className={`flex w-full items-start gap-2.5 rounded-xl border px-3 py-2 text-left transition ${
                        isPicked
                          ? 'border-sky-400 bg-sky-50/90 text-sky-950 shadow-2xs ring-1 ring-sky-400/30'
                          : 'border-slate-200/90 bg-white text-slate-700 hover:border-sky-300 hover:bg-slate-50/70'
                      }`}
                    >
                      <span
                        className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center border transition ${
                          q.multiSelect ? 'rounded' : 'rounded-full'
                        } ${
                          isPicked
                            ? 'border-sky-600 bg-sky-600 text-white'
                            : 'border-slate-300 bg-white'
                        }`}
                      >
                        {isPicked && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[10.5px] font-semibold text-slate-400">
                            [{oIdx + 1}]
                          </span>
                          <span className="font-medium text-slate-900">{opt.label}</span>
                          {opt.recommended && (
                            <span className="rounded-full bg-emerald-100 px-1.5 py-0.2 text-[9.5px] font-semibold text-emerald-700">
                              {isZh ? '推荐' : 'Recommended'}
                            </span>
                          )}
                        </div>
                        {opt.description && (
                          <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                            {opt.description}
                          </p>
                        )}
                      </div>
                    </button>
                  );
                })}

                {/* Built-in "Other / Custom" option */}
                <div
                  className={`rounded-xl border transition ${
                    isCustomOn
                      ? 'border-sky-400 bg-sky-50/60 ring-1 ring-sky-400/25'
                      : 'border-dashed border-slate-200 bg-white/80 hover:border-slate-300'
                  }`}
                >
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => toggleCustom(qKey, q.multiSelect)}
                    className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-[11.5px] text-slate-600"
                  >
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center border ${
                        q.multiSelect ? 'rounded' : 'rounded-full'
                      } ${
                        isCustomOn
                          ? 'border-sky-600 bg-sky-600 text-white'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {isCustomOn && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                    </span>
                    <span className="font-medium">
                      {isZh ? '其他（输入你的自定义想法）' : 'Other (type custom response)'}
                    </span>
                  </button>
                  {isCustomOn && (
                    <div className="px-3 pb-2.5 pl-9">
                      <input
                        value={customText[qKey] ?? ''}
                        onChange={(e) =>
                          setCustomText((prev) => ({ ...prev, [qKey]: e.target.value }))
                        }
                        onCompositionEnd={() => {
                          compositionEndAtRef.current = Date.now();
                        }}
                        onKeyDown={(e) => {
                          if (isImeComposing(e, compositionEndAtRef.current)) return;
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            void handleSubmit();
                          }
                        }}
                        placeholder={
                          isZh ? '输入你的具体方向或补充说明…' : 'Describe your preference…'
                        }
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11.5px] text-slate-800 outline-none focus:border-sky-400"
                        autoFocus
                      />
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
        <span className="text-[10.5px] text-slate-400">
          {isZh
            ? `已选择 ${answeredCount} / ${questions.length} 题`
            : `${answeredCount} / ${questions.length} answered`}
        </span>
        <div className="flex items-center gap-2">
          {isLiveBlocking && onCancel && (
            <button
              type="button"
              disabled={submitting}
              onClick={() => void onCancel()}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
            >
              {isZh ? '取消' : 'Cancel'}
            </button>
          )}
          <button
            type="button"
            disabled={!canSubmit}
            onClick={() => void handleSubmit()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-1.5 text-[11.5px] font-semibold text-white shadow-2xs transition hover:bg-slate-800 disabled:opacity-40"
          >
            {submitting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3 w-3" />
            )}
            <span>{isZh ? '提交选择并继续' : 'Submit & Continue'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
