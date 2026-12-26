import type { WorktreeInfo } from '@phasor/protocol';
import { FolderOpen, GitBranch, RefreshCw, Save, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, pickLocalFolder } from '../../api';
import { useI18n } from '../../i18n';
import { usePhasorStore } from '../../store';
import { FolderPickerModal } from '../FolderPickerModal';

export function GitWorktreeTab() {
  const { settings, saveSettings } = usePhasorStore();
  const { t } = useI18n();
  const git = settings.git;

  const [branchPrefix, setBranchPrefix] = useState(git.branchPrefix);
  const [worktreesRoot, setWorktreesRoot] = useState(git.worktreesRoot);
  const [authorName, setAuthorName] = useState(git.gitAuthorName);
  const [authorEmail, setAuthorEmail] = useState(git.gitAuthorEmail);
  const [saving, setSaving] = useState(false);
  const [worktrees, setWorktrees] = useState<WorktreeInfo[]>([]);
  const [loadingWt, setLoadingWt] = useState(false);
  const [pickingRoot, setPickingRoot] = useState(false);
  const [showRootBrowser, setShowRootBrowser] = useState(false);

  useEffect(() => {
    setBranchPrefix(git.branchPrefix);
    setWorktreesRoot(git.worktreesRoot);
    setAuthorName(git.gitAuthorName);
    setAuthorEmail(git.gitAuthorEmail);
  }, [git.branchPrefix, git.worktreesRoot, git.gitAuthorName, git.gitAuthorEmail]);

  const loadWorktrees = async () => {
    setLoadingWt(true);
    try {
      setWorktrees(await api.listWorktrees());
    } finally {
      setLoadingWt(false);
    }
  };

  useEffect(() => {
    void loadWorktrees();
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      await saveSettings({
        git: {
          ...git,
          branchPrefix: branchPrefix.trim() || 'phasor/',
          worktreesRoot: worktreesRoot.trim(),
          gitAuthorName: authorName.trim(),
          gitAuthorEmail: authorEmail.trim()
        }
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCleanup = async (taskId: string) => {
    await api.cleanupWorktree(taskId);
    await loadWorktrees();
  };

  return (
    <div className="space-y-5 text-xs">
      <div>
        <h3 className="text-base font-bold text-slate-900">{t.settings.gitTab.title}</h3>
        <p className="mt-0.5 text-[11px] text-slate-500">{t.settings.gitTab.subtitle}</p>
      </div>

      <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
        <div className="flex items-center justify-between gap-4 p-4">
          <div>
            <div className="font-semibold text-slate-900">
              {t.settings.gitTab.defaultWorktreeTitle}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              {t.settings.gitTab.defaultWorktreeDesc}
            </div>
          </div>
          <input
            type="checkbox"
            checked={git.defaultUseWorktree}
            onChange={(e) =>
              void saveSettings({ git: { ...git, defaultUseWorktree: e.target.checked } })
            }
            className="h-4 w-4 cursor-pointer accent-sky-600"
          />
        </div>

        <div className="flex items-center justify-between gap-4 p-4">
          <div>
            <div className="font-semibold text-slate-900">{t.settings.gitTab.autoCleanupTitle}</div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              {t.settings.gitTab.autoCleanupDesc}
            </div>
          </div>
          <input
            type="checkbox"
            checked={git.autoCleanupOnDone}
            onChange={(e) =>
              void saveSettings({ git: { ...git, autoCleanupOnDone: e.target.checked } })
            }
            className="h-4 w-4 cursor-pointer accent-sky-600"
          />
        </div>

        <div className="space-y-3 p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-slate-700">
                {t.settings.gitTab.branchPrefixLabel}
              </label>
              <input
                value={branchPrefix}
                onChange={(e) => setBranchPrefix(e.target.value)}
                placeholder="phasor/"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] text-slate-800 outline-none focus:border-sky-400 focus:bg-white"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">
                {t.settings.gitTab.worktreesRootLabel}
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  value={worktreesRoot}
                  onChange={(e) => setWorktreesRoot(e.target.value)}
                  placeholder="~/.phasor/worktrees"
                  className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] text-slate-800 outline-none focus:border-sky-400 focus:bg-white"
                />
                <button
                  type="button"
                  disabled={pickingRoot}
                  onClick={async () => {
                    setPickingRoot(true);
                    try {
                      const res = await pickLocalFolder(worktreesRoot);
                      if (res.path) {
                        setWorktreesRoot(res.path);
                      } else if (res.fallbackToBrowserModal) {
                        setShowRootBrowser(true);
                      }
                    } finally {
                      setPickingRoot(false);
                    }
                  }}
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <FolderOpen className="h-3.5 w-3.5 text-sky-600" />
                  {pickingRoot ? t.folderPicker.browsingFolder : t.folderPicker.browseFolder}
                </button>
              </div>
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">
                {t.settings.gitTab.authorNameLabel}
              </label>
              <input
                value={authorName}
                onChange={(e) => setAuthorName(e.target.value)}
                placeholder="Phasor User"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] text-slate-800 outline-none focus:border-sky-400 focus:bg-white"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">
                {t.settings.gitTab.authorEmailLabel}
              </label>
              <input
                value={authorEmail}
                onChange={(e) => setAuthorEmail(e.target.value)}
                placeholder="user@example.com"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] text-slate-800 outline-none focus:border-sky-400 focus:bg-white"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-1.5 font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {t.settings.gitTab.saveBtn}
            </button>
          </div>
        </div>
      </div>

      {/* Active Worktrees */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <GitBranch className="h-4 w-4 text-violet-600" />
            <span>
              {t.settings.gitTab.activeTitle} ({worktrees.length})
            </span>
          </div>
          <button
            type="button"
            onClick={() => void loadWorktrees()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
          >
            <RefreshCw className={`h-3 w-3 ${loadingWt ? 'animate-spin' : ''}`} />
            {t.settings.gitTab.refreshBtn}
          </button>
        </div>

        {worktrees.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center text-[11px] text-slate-400">
            {t.settings.gitTab.noWorktrees}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80">
            {worktrees.map((wt) => (
              <div
                key={wt.taskId}
                className="flex flex-wrap items-center justify-between gap-3 p-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-semibold text-slate-900">{wt.taskTitle}</span>
                    <span
                      className={`rounded-md px-1.5 py-0.5 text-[10px] font-medium ${
                        wt.isolated ? 'bg-violet-50 text-violet-700' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {wt.isolated
                        ? t.settings.gitTab.isolatedBadge
                        : t.settings.gitTab.directBadge}
                    </span>
                    <span className="rounded bg-sky-50 px-1.5 py-0.5 font-mono text-[10px] text-sky-700">
                      {wt.branchName}
                    </span>
                    {wt.changedFilesCount > 0 && (
                      <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-700">
                        {wt.changedFilesCount} {t.settings.gitTab.changedFiles}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 truncate font-mono text-[10px] text-slate-400">
                    {wt.worktreePath}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void api.openLocalPath(wt.worktreePath)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <FolderOpen className="h-3 w-3 text-sky-600" />
                    {t.settings.gitTab.openFolder}
                  </button>
                  {wt.isolated && (
                    <button
                      type="button"
                      onClick={() => void handleCleanup(wt.taskId)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-100"
                    >
                      <Trash2 className="h-3 w-3" />
                      {t.settings.gitTab.cleanupBtn}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      <FolderPickerModal
        open={showRootBrowser}
        initialPath={worktreesRoot}
        onClose={() => setShowRootBrowser(false)}
        onSelect={(chosen) => setWorktreesRoot(chosen)}
      />
    </div>
  );
}
