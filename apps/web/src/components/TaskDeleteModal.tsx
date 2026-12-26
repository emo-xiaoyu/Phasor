import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  GitBranch,
  Loader2,
  Trash2,
  X
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { useI18n } from '../i18n';
import { modalBackdropVariants, modalPanelVariants } from '../lib/motion';
import { usePhasorStore } from '../store';
import { AgentBrandIcon } from './AgentBrandIcon';

type RemoveAction = 'archive' | 'delete';

export function TaskDeleteModal() {
  const {
    tasks,
    runsByTask,
    selectedTaskId,
    pendingDeleteTaskId,
    closeDeleteTaskDialog,
    selectTask
  } = usePhasorStore();
  const { t } = useI18n();
  const m = t.sidebar.taskDeleteModal;

  const liveTask = pendingDeleteTaskId
    ? (tasks.find((item) => item.id === pendingDeleteTaskId) ?? null)
    : null;
  const lastTaskRef = useRef(liveTask);
  if (liveTask) {
    lastTaskRef.current = liveTask;
  }
  const task = liveTask ?? lastTaskRef.current;
  const isOpen = Boolean(liveTask && task);

  const [selectedAction, setSelectedAction] = useState<RemoveAction>('archive');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (liveTask) {
      setSelectedAction(liveTask.archived ? 'delete' : 'archive');
      setBusy(false);
    }
  }, [liveTask?.id, liveTask?.archived]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        closeDeleteTaskDialog();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, busy, closeDeleteTaskDialog]);

  if (!task) {
    return null;
  }

  const isSession = task.kind === 'session';
  const isAlreadyArchived = Boolean(task.archived);
  const childCount = tasks.filter((item) => item.parentTaskId === task.id).length;
  const isRunning =
    task.status === 'running' || (runsByTask[task.id] ?? []).some((r) => r.status === 'running');

  const pickNextActiveAfterHide = () => {
    if (selectedTaskId !== task.id) return;
    const next = tasks.find((item) => item.id !== task.id && !item.archived);
    if (next) {
      void selectTask(next.id);
    }
  };

  const handleArchive = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await api.updateTask(task.id, { archived: true });
      pickNextActiveAfterHide();
      closeDeleteTaskDialog();
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await api.updateTask(task.id, { archived: false });
      closeDeleteTaskDialog();
    } finally {
      setBusy(false);
    }
  };

  const handlePermanentDelete = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await api.deleteTask(task.id);
      closeDeleteTaskDialog();
    } finally {
      setBusy(false);
    }
  };

  const handleConfirm = async () => {
    if (selectedAction === 'archive' && !isAlreadyArchived) {
      await handleArchive();
    } else {
      await handlePermanentDelete();
    }
  };

  const modalTitle = isAlreadyArchived
    ? isSession
      ? m.archivedTitleSession
      : m.archivedTitleTask
    : isSession
      ? m.titleSession
      : m.titleTask;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="task-delete-backdrop"
          variants={modalBackdropVariants}
          initial="hidden"
          animate="visible"
          exit="exit"
          onClick={() => {
            if (!busy) closeDeleteTaskDialog();
          }}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/28 p-4 backdrop-blur-sm"
        >
          <motion.div
            key="task-delete-panel"
            variants={modalPanelVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_20px_50px_-12px_rgba(15,23,42,0.22)]"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-xl ${
                    isAlreadyArchived ? 'bg-rose-50 text-rose-600' : 'bg-amber-50 text-amber-600'
                  }`}
                >
                  {isAlreadyArchived ? (
                    <Trash2 className="h-3.5 w-3.5" />
                  ) : (
                    <Archive className="h-3.5 w-3.5" />
                  )}
                </span>
                <h3 className="text-sm font-bold text-slate-900">{modalTitle}</h3>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={closeDeleteTaskDialog}
                className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Body */}
            <div className="space-y-3.5 px-5 py-4 text-xs">
              {/* Target Task Preview Card */}
              <div className="flex items-center gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-2.5">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200/80 bg-white shadow-2xs">
                  <AgentBrandIcon agentId={task.activeAgentId} size={15} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-semibold text-slate-900">
                    {task.title}
                  </div>
                  <div className="mt-0.5 flex items-center gap-2 truncate text-[11px] text-slate-400">
                    {task.branchName && (
                      <span className="inline-flex items-center gap-1 font-mono">
                        <GitBranch className="h-3 w-3 shrink-0" />
                        <span className="truncate">{task.branchName}</span>
                      </span>
                    )}
                    {!task.branchName && task.repoPath && (
                      <span className="truncate font-mono">{task.repoPath}</span>
                    )}
                  </div>
                </div>
                {isAlreadyArchived && (
                  <span className="shrink-0 rounded-full bg-slate-200/80 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                    {t.sidebar.archivedBadge}
                  </span>
                )}
              </div>

              {(isRunning || childCount > 0) && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3 py-2 text-[11.5px] text-amber-800">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                  <div className="space-y-0.5">
                    {isRunning && <p>{m.runningWarn}</p>}
                    {childCount > 0 && (
                      <p>
                        {m.subTopicsWarnPrefix}
                        {childCount}
                        {m.subTopicsWarnSuffix}
                      </p>
                    )}
                  </div>
                </div>
              )}

              <p className="text-[12px] text-slate-500">
                {isAlreadyArchived ? m.archivedSubtitle : m.subtitle}
              </p>

              {/* Choice Cards */}
              {!isAlreadyArchived && (
                <div className="space-y-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setSelectedAction('archive')}
                    className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition ${
                      selectedAction === 'archive'
                        ? 'border-sky-400 bg-sky-50/50 ring-2 ring-sky-400/15'
                        : 'border-slate-200/90 bg-white hover:border-slate-300 hover:bg-slate-50/50'
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                        selectedAction === 'archive'
                          ? 'border-sky-600 bg-sky-600'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {selectedAction === 'archive' && (
                        <span className="h-1.5 w-1.5 rounded-full bg-white" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                        <Archive className="h-3.5 w-3.5 shrink-0 text-sky-600" />
                        <span>{m.archiveOptionTitle}</span>
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                        {m.archiveOptionDesc}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setSelectedAction('delete')}
                    className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition ${
                      selectedAction === 'delete'
                        ? 'border-rose-400 bg-rose-50/45 ring-2 ring-rose-400/15'
                        : 'border-slate-200/90 bg-white hover:border-slate-300 hover:bg-slate-50/50'
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                        selectedAction === 'delete'
                          ? 'border-rose-600 bg-rose-600'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {selectedAction === 'delete' && (
                        <span className="h-1.5 w-1.5 rounded-full bg-white" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                        <Trash2 className="h-3.5 w-3.5 shrink-0 text-rose-500" />
                        <span>{m.permanentOptionTitle}</span>
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                        {m.permanentOptionDesc}
                      </p>
                    </div>
                  </button>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-3">
              {isAlreadyArchived ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleRestore()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-50"
                >
                  <ArchiveRestore className="h-3.5 w-3.5" />
                  <span>{m.restoreNow}</span>
                </button>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={closeDeleteTaskDialog}
                  className="rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50"
                >
                  {m.cancel}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleConfirm()}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-semibold text-white shadow-2xs transition disabled:opacity-50 ${
                    selectedAction === 'delete' || isAlreadyArchived
                      ? 'bg-rose-600 hover:bg-rose-700'
                      : 'bg-slate-900 hover:bg-slate-800'
                  }`}
                >
                  {busy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : selectedAction === 'delete' || isAlreadyArchived ? (
                    <Trash2 className="h-3.5 w-3.5" />
                  ) : (
                    <Archive className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {busy
                      ? m.processing
                      : selectedAction === 'delete' || isAlreadyArchived
                        ? m.confirmDelete
                        : m.confirmArchive}
                  </span>
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
