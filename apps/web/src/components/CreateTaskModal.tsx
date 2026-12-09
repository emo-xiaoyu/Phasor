import type { AgentId, TaskPriority } from '@phasor/protocol';
import { FolderGit2, FolderOpen, FolderTree, GitBranch, Globe, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { api, pickLocalFolder } from '../api';
import { useI18n } from '../i18n';
import { resolveAgentSelectionDefaults } from '../lib/agent-defaults';
import { modalBackdropVariants, modalPanelVariants } from '../lib/motion';
import { usePhasorStore } from '../store';
import { AgentBrandIcon } from './AgentBrandIcon';
import { FolderPickerModal } from './FolderPickerModal';
import { PhasorLogo } from './PhasorLogo';

export function CreateTaskModal() {
  const {
    showCreateModal,
    createModalDefaultRepo,
    setShowCreateModal,
    tasks,
    selectedTaskId,
    agents,
    quotas,
    settings,
    viewMode,
    selectTask,
    addTaskToCanvas,
    setViewMode
  } = usePhasorStore();
  const { t, locale } = useI18n();
  const isZh = locale === 'zh';
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('normal');
  const [checklistText, setChecklistText] = useState('');
  const [repoPath, setRepoPath] = useState('D:\\Phasor');
  const [repoBranches, setRepoBranches] = useState<string[]>([]);
  const [baseBranch, setBaseBranch] = useState('');
  const [useWorktree, setUseWorktree] = useState(true);
  const [agentId, setAgentId] = useState<AgentId>('codex');
  const [previewUrl, setPreviewUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [pickingFolder, setPickingFolder] = useState(false);
  const [showFolderBrowser, setShowFolderBrowser] = useState(false);

  useEffect(() => {
    if (!showCreateModal) return;
    setUseWorktree(settings.git.defaultUseWorktree);
    const activeTask = tasks.find((item) => item.id === selectedTaskId);
    const nextRepo =
      createModalDefaultRepo?.trim() ||
      activeTask?.repoPath?.trim() ||
      settings.projects[0]?.repoPath?.trim() ||
      'D:\\Phasor';
    setRepoPath(nextRepo);

    const matchedSaved = settings.projects.find(
      (p) => p.repoPath.replace(/\\/g, '/').toLowerCase() === nextRepo.replace(/\\/g, '/').toLowerCase()
    );
    if (matchedSaved?.defaultPreviewUrl) {
      setPreviewUrl(matchedSaved.defaultPreviewUrl);
    }
    if (matchedSaved?.defaultAgentId) {
      setAgentId(matchedSaved.defaultAgentId);
      return;
    }

    if (agents.length === 0) return;
    const preferred =
      agents.find((a) => a.mode === 'cli' && a.authStatus === 'ready') ??
      agents.find((a) => a.available) ??
      agents[0];
    if (preferred) {
      setAgentId(preferred.id);
    }
  }, [showCreateModal, createModalDefaultRepo, selectedTaskId, tasks, agents, settings.git.defaultUseWorktree, settings.projects]);

  useEffect(() => {
    if (!showCreateModal || !repoPath.trim()) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void api
        .listRepoBranches(repoPath.trim())
        .then((res) => {
          if (cancelled) return;
          if (res.isGitRepo && res.branches.length > 0) {
            setRepoBranches(res.branches);
            setBaseBranch((prev) =>
              prev && res.branches.includes(prev) ? prev : res.currentBranch || res.branches[0]
            );
          } else {
            setRepoBranches([]);
            setBaseBranch('');
          }
        })
        .catch(() => {
          if (!cancelled) {
            setRepoBranches([]);
            setBaseBranch('');
          }
        });
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [showCreateModal, repoPath]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !repoPath.trim()) return;
    setSubmitting(true);
    try {
      const resolved = resolveAgentSelectionDefaults(agentId, settings, agents, quotas);
      const checklist = checklistText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((text, idx) => ({
          id: `${Date.now()}-${idx}`,
          text,
          done: false
        }));
      const task = await api.createTask({
        title: title.trim(),
        description: description.trim(),
        repoPath: repoPath.trim(),
        useWorktree,
        ...(baseBranch ? { baseBranch } : {}),
        activeAgentId: agentId,
        activeProfileId: resolved.profileId,
        activeModel: resolved.model,
        executionMode: settings.permissions.defaultExecutionMode ?? 'accept-edits',
        reasoningEffort: resolved.reasoningEffort,
        previewUrl: previewUrl.trim() || null,
        priority,
        checklist
      });
      setTitle('');
      setDescription('');
      setPriority('normal');
      setChecklistText('');
      setPreviewUrl('');
      setShowCreateModal(false);
      await selectTask(task.id);
      if (viewMode === 'canvas') {
        addTaskToCanvas(task.id, undefined, true);
      } else {
        setViewMode('chat');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {showCreateModal && (
        <motion.div
          key="create-task-backdrop"
          variants={modalBackdropVariants}
          initial="hidden"
          animate="visible"
          exit="exit"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/22 p-4 backdrop-blur-md"
          onClick={() => setShowCreateModal(false)}
        >
          <motion.div
            key="create-task-panel"
            variants={modalPanelVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onClick={(e) => e.stopPropagation()}
            className="apple-glass-panel w-full max-w-lg overflow-hidden rounded-2xl"
          >
        <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <PhasorLogo size={34} />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">{t.createModal.title}</h2>
              <p className="text-[11px] text-slate-500">{t.createModal.subtitle}</p>
            </div>
          </div>
          <button
            onClick={() => setShowCreateModal(false)}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6 text-xs">
          <div>
            <label className="mb-1.5 block font-medium text-slate-700">{t.createModal.taskTitleLabel}</label>
            <input
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t.createModal.taskTitlePlaceholder}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-sky-500 focus:bg-white focus:ring-4 focus:ring-sky-500/10"
              required
            />
          </div>

          <div>
            <label className="mb-1.5 block font-medium text-slate-700">{t.createModal.descLabel}</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t.createModal.descPlaceholder}
              rows={2}
              className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2 text-xs text-slate-800 outline-none transition focus:border-sky-500 focus:bg-white focus:ring-4 focus:ring-sky-500/10"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block font-medium text-slate-700">{t.createModal.priorityLabel}</label>
              <div className="grid grid-cols-4 gap-1 rounded-xl border border-slate-200 bg-slate-50/70 p-1">
                {(['urgent', 'high', 'normal', 'low'] as TaskPriority[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPriority(p)}
                    className={`rounded-lg py-1 text-[11px] font-semibold transition ${
                      priority === p
                        ? 'bg-white text-slate-900 shadow-2xs ring-1 ring-slate-200'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {t.board.priorities[p]}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block font-medium text-slate-700">{t.createModal.checklistLabel}</label>
              <textarea
                value={checklistText}
                onChange={(e) => setChecklistText(e.target.value)}
                placeholder={t.createModal.checklistPlaceholder}
                rows={2}
                className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-1.5 text-[11px] text-slate-800 outline-none transition focus:border-sky-500 focus:bg-white focus:ring-4 focus:ring-sky-500/10"
              />
            </div>
          </div>

          {(() => {
            const seenPaths = new Set<string>();
            const quickProjects: Array<{
              id: string;
              name: string;
              repoPath: string;
              defaultPreviewUrl?: string | null;
              defaultAgentId?: AgentId | null;
            }> = [];
            for (const proj of settings.projects) {
              const norm = proj.repoPath.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
              if (!norm || seenPaths.has(norm)) continue;
              seenPaths.add(norm);
              quickProjects.push(proj);
            }
            for (const item of tasks) {
              if (!item.repoPath) continue;
              const clean = item.repoPath.replace(/\\/g, '/').replace(/\/+$/, '');
              const norm = clean.toLowerCase();
              if (!norm || seenPaths.has(norm)) continue;
              seenPaths.add(norm);
              const name = clean.split('/').filter(Boolean).pop() || item.repoPath;
              quickProjects.push({ id: `task-repo-${norm}`, name, repoPath: item.repoPath });
            }
            if (quickProjects.length === 0) return null;
            return (
              <div>
                <div className="mb-1.5 text-[11px] font-medium text-slate-500">
                  {t.createModal.savedProjects}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {quickProjects.map((proj) => (
                    <button
                      key={proj.id}
                      type="button"
                      onClick={() => {
                        setRepoPath(proj.repoPath);
                        if (proj.defaultPreviewUrl) setPreviewUrl(proj.defaultPreviewUrl);
                        if (proj.defaultAgentId) setAgentId(proj.defaultAgentId);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                        repoPath.replace(/\\/g, '/').toLowerCase() ===
                        proj.repoPath.replace(/\\/g, '/').toLowerCase()
                          ? 'border-sky-300 bg-sky-50 text-sky-800'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {proj.defaultAgentId && <AgentBrandIcon agentId={proj.defaultAgentId} size={12} />}
                      <span>{proj.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            );
          })()}

          <div className="space-y-3">
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 font-medium text-slate-700">
                <FolderGit2 className="h-3.5 w-3.5 text-slate-400" />
                {t.createModal.repoLabel}
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  value={repoPath}
                  onChange={(e) => setRepoPath(e.target.value)}
                  className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 font-mono text-[11px] text-slate-800 outline-none transition focus:border-sky-500 focus:bg-white focus:ring-4 focus:ring-sky-500/10"
                  required
                />
                <button
                  type="button"
                  disabled={pickingFolder}
                  onClick={async () => {
                    setPickingFolder(true);
                    try {
                      const res = await pickLocalFolder(repoPath);
                      if (res.path) {
                        setRepoPath(res.path);
                      } else if (res.fallbackToBrowserModal) {
                        setShowFolderBrowser(true);
                      }
                    } finally {
                      setPickingFolder(false);
                    }
                  }}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                >
                  <FolderOpen className="h-3.5 w-3.5 text-sky-600" />
                  {pickingFolder ? t.folderPicker.browsingFolder : t.folderPicker.browseFolder}
                </button>
                <button
                  type="button"
                  onClick={() => setShowFolderBrowser(true)}
                  title={t.folderPicker.browseTreeTip}
                  className="inline-flex shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white p-2 text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
                >
                  <FolderTree className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            {repoBranches.length > 0 && (
              <div>
                <label className="mb-1.5 flex items-center gap-1.5 font-medium text-slate-700">
                  <GitBranch className="h-3.5 w-3.5 text-violet-500" />
                  <span>
                    {isZh
                      ? useWorktree
                        ? '基于 Git 分支创建 Worktree'
                        : '目标 Git 分支'
                      : useWorktree
                        ? 'Base Git Branch'
                        : 'Target Git Branch'}
                  </span>
                </label>
                <select
                  value={baseBranch}
                  onChange={(e) => setBaseBranch(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 font-mono text-[11px] text-slate-800 outline-none transition focus:border-sky-500 focus:bg-white focus:ring-4 focus:ring-sky-500/10"
                >
                  {repoBranches.map((br) => (
                    <option key={br} value={br}>
                      {br}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 font-medium text-slate-700">
                <Globe className="h-3.5 w-3.5 text-slate-400" />
                {t.createModal.previewLabel}
              </label>
              <input
                value={previewUrl}
                onChange={(e) => setPreviewUrl(e.target.value)}
                placeholder={t.createModal.previewPlaceholder}
                className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 font-mono text-[11px] text-slate-800 outline-none transition focus:border-sky-500 focus:bg-white focus:ring-4 focus:ring-sky-500/10"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block font-medium text-slate-700">{t.createModal.agentLabel}</label>
            <div className="grid grid-cols-2 gap-2">
              {agents.map((a) => {
                const active = agentId === a.id;
                const dotClass =
                  a.authStatus === 'ready'
                    ? 'bg-emerald-500'
                    : a.authStatus === 'not_installed'
                      ? 'bg-slate-300'
                      : 'bg-amber-400';
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setAgentId(a.id)}
                    className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-left transition ${
                      active
                        ? 'border-sky-500 bg-sky-50/70 text-sky-900 shadow-xs'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2 font-medium">
                      <AgentBrandIcon agentId={a.id} size={16} />
                      <span className="truncate">{a.label}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      <span className="text-[10px] text-slate-400">
                        {t.composer.authBadges[a.authStatus]}
                      </span>
                      <span className={`h-2 w-2 rounded-full ${dotClass}`} />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              <GitBranch className="h-4 w-4 text-violet-500" />
              <div>
                <div className="font-medium text-slate-800">{t.createModal.worktreeTitle}</div>
                <div className="text-[11px] text-slate-500">{t.createModal.worktreeDesc}</div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={useWorktree}
              onChange={(e) => setUseWorktree(e.target.checked)}
              className="h-4 w-4 accent-sky-600"
            />
          </label>

          <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => setShowCreateModal(false)}
              className="rounded-xl px-4 py-2 font-medium text-slate-600 transition hover:bg-slate-100"
            >
              {t.createModal.cancel}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-slate-900 px-5 py-2 font-semibold text-white shadow-sm transition hover:bg-slate-800 active:scale-[0.98] disabled:opacity-50"
            >
              {submitting ? t.createModal.creating : t.createModal.create}
            </button>
          </div>
          </form>
        </motion.div>
        <FolderPickerModal
          open={showFolderBrowser}
          initialPath={repoPath}
          onClose={() => setShowFolderBrowser(false)}
          onSelect={(chosen) => setRepoPath(chosen)}
        />
      </motion.div>
      )}
    </AnimatePresence>
  );
}
