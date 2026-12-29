import type { AgentId } from '@phasor/protocol';
import { GitBranch, Loader2, X } from 'lucide-react';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from '../i18n';
import { AgentBrandIcon } from './AgentBrandIcon';

export interface GroupWorktreeAssigneeOption {
  id: string;
  name: string;
  handle: string;
  agentId: AgentId;
  model?: string | null;
}

export function GroupWorktreeSpawnModal({
  assignees,
  defaultAssigneeId,
  initialTitle,
  initialPrompt,
  onSubmit,
  onClose
}: {
  assignees: GroupWorktreeAssigneeOption[];
  defaultAssigneeId?: string;
  initialTitle: string;
  initialPrompt: string;
  onSubmit: (payload: {
    assigneeId: string;
    agentId: AgentId;
    model?: string | null;
    title: string;
    prompt: string;
  }) => Promise<void>;
  onClose: () => void;
}) {
  const { t, locale } = useI18n();
  const isZh = locale === 'zh';
  const agText = t.botFleet.agentGroup;

  const [assigneeId, setAssigneeId] = useState<string>(
    defaultAssigneeId && assignees.some((a) => a.id === defaultAssigneeId)
      ? defaultAssigneeId
      : (assignees[0]?.id ?? '')
  );
  const [title, setTitle] = useState(initialTitle);
  const [prompt, setPrompt] = useState(initialPrompt);
  const [submitting, setSubmitting] = useState(false);

  const selected = assignees.find((a) => a.id === assigneeId) ?? assignees[0];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !title.trim() || !prompt.trim() || submitting) return;
    setSubmitting(true);
    try {
      await onSubmit({
        assigneeId: selected.id,
        agentId: selected.agentId,
        model: selected.model,
        title: title.trim(),
        prompt: prompt.trim()
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
        className="flex w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-gradient-to-b from-emerald-50/70 to-white px-5 py-4">
          <div className="flex items-start gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 ring-1 ring-emerald-500/20">
              <GitBranch className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-slate-900">{agText.worktreeModalTitle}</h3>
              <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                {agText.worktreeModalDesc}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3.5 px-5 py-4 text-xs">
          <div>
            <label className="mb-1.5 block font-semibold text-slate-700">
              {agText.worktreeAssignee}
            </label>
            <div className="flex flex-wrap gap-1.5">
              {assignees.map((item) => {
                const active = item.id === selected?.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setAssigneeId(item.id)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11.5px] font-medium transition ${
                      active
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-950 shadow-2xs'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <AgentBrandIcon agentId={item.agentId} size={13} />
                    <span>{item.name}</span>
                    <span className="font-mono text-[10px] text-slate-400">@{item.handle}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              {agText.worktreeTaskTitle}
            </label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-slate-900 outline-none focus:border-emerald-400 focus:bg-white"
            />
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              {agText.worktreePrompt}
            </label>
            <textarea
              required
              rows={5}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 leading-relaxed text-slate-900 outline-none focus:border-emerald-400 focus:bg-white"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100"
          >
            {isZh ? '取消' : 'Cancel'}
          </button>
          <button
            type="submit"
            disabled={!selected || !title.trim() || !prompt.trim() || submitting}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-40"
          >
            {submitting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <GitBranch className="h-3.5 w-3.5" />
            )}
            <span>{agText.worktreeSubmit}</span>
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}
