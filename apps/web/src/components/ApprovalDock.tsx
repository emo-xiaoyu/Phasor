import { Check, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { api } from '../api';
import { useI18n } from '../i18n';
import { applePanelSpring, appleTap } from '../lib/motion';
import { usePhasorStore } from '../store';

export function ApprovalDock() {
  const { approvals, viewMode, canvasItems } = usePhasorStore(
    useShallow((s) => ({
      approvals: s.approvals,
      viewMode: s.viewMode,
      canvasItems: s.canvasItems
    }))
  );
  const { t } = useI18n();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const visibleCanvasTaskIds =
    viewMode === 'canvas'
      ? new Set(canvasItems.filter((item) => !item.minimized).map((item) => item.taskId))
      : null;

  const dockApprovals = visibleCanvasTaskIds
    ? approvals.filter((a) => !visibleCanvasTaskIds.has(a.taskId))
    : approvals;

  const current = dockApprovals[0];
  const isExpanded = current ? expandedId === current.id : false;

  const handleResolve = async (decision: 'allow_once' | 'allow_always' | 'reject') => {
    if (!current) return;
    setBusyId(current.id);
    try {
      await api.resolveApproval(current.id, { decision });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AnimatePresence>
      {current && (
        <motion.div
          key={current.id}
          layout
          initial={{ opacity: 0, y: 20, scale: 0.96, filter: 'blur(4px)' }}
          animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
          exit={{ opacity: 0, y: 14, scale: 0.96, filter: 'blur(2px)' }}
          transition={applePanelSpring}
          className="fixed inset-x-3 bottom-11 z-50 mx-auto max-w-md sm:inset-x-auto sm:right-6 sm:bottom-11 sm:w-full"
        >
          <div className="apple-glass-panel overflow-hidden rounded-2xl ring-1 ring-amber-400/45">
            <div className="flex items-center justify-between border-b border-amber-100 bg-amber-50/90 px-4 py-2.5 text-xs">
              <div className="flex items-center gap-2 font-semibold text-amber-900">
                <ShieldAlert className="h-4 w-4 text-amber-600" />
                <span>{t.approval.badge}</span>
                {dockApprovals.length > 1 && (
                  <span className="rounded-full bg-amber-200/80 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                    +{dockApprovals.length - 1}
                  </span>
                )}
              </div>
              <span className="rounded-md border border-amber-200 bg-white px-2 py-0.5 font-mono text-[10px] font-medium text-amber-800">
                {current.agentId}
              </span>
            </div>

            <div className="space-y-3 p-4 text-xs">
              <div>
                <div className="text-sm font-semibold text-slate-900">{current.title}</div>
                <p className="mt-1 leading-relaxed text-slate-600">{current.description}</p>
                {current.toolName && (
                  <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-700">
                    <span>{t.approval.toolLabel}:</span>
                    <span className="font-semibold">{current.toolName}</span>
                  </div>
                )}
              </div>

              {current.rawInput !== undefined && (
                <div>
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : current.id)}
                    className="text-[11px] font-medium text-sky-600 hover:text-sky-800"
                  >
                    {t.approval.viewInput}
                  </button>
                  {isExpanded && (
                    <pre className="mt-1.5 max-h-36 overflow-auto rounded-xl border border-slate-200 bg-slate-50 p-2.5 font-mono text-[10px] text-slate-700">
                      {JSON.stringify(current.rawInput, null, 2)}
                    </pre>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={busyId === current.id}
                  onClick={() => void handleResolve('reject')}
                  className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
                >
                  <X className="h-3.5 w-3.5" />
                  {t.approval.reject}
                </button>
                <button
                  type="button"
                  disabled={busyId === current.id}
                  onClick={() => void handleResolve('allow_always')}
                  className="inline-flex items-center gap-1 rounded-xl border border-sky-200 bg-sky-50 px-3 py-1.5 font-semibold text-sky-700 transition hover:bg-sky-100 disabled:opacity-50"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {t.approval.allowAlways}
                </button>
                <motion.button
                  whileTap={appleTap}
                  type="button"
                  disabled={busyId === current.id}
                  onClick={() => void handleResolve('allow_once')}
                  className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3.5 py-1.5 font-semibold text-white shadow-xs transition hover:bg-slate-800 disabled:opacity-50"
                >
                  <Check className="h-3.5 w-3.5" />
                  {t.approval.allowOnce}
                </motion.button>
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
