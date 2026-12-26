import type { DirectoryListingResponse } from '@phasor/protocol';
import {
  ArrowUp,
  Check,
  Folder,
  FolderGit2,
  FolderOpen,
  HardDrive,
  Home,
  Search,
  Sparkles,
  X
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { useI18n } from '../i18n';
import { modalBackdropVariants, modalPanelVariants } from '../lib/motion';

interface FolderPickerModalProps {
  open: boolean;
  initialPath?: string;
  onClose: () => void;
  onSelect: (selectedPath: string) => void;
}

export function FolderPickerModal({
  open,
  initialPath,
  onClose,
  onSelect
}: FolderPickerModalProps) {
  const { t } = useI18n();
  const [listing, setListing] = useState<DirectoryListingResponse | null>(null);
  const [pathInput, setPathInput] = useState(initialPath ?? '');
  const [filterText, setFilterText] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pickingNative, setPickingNative] = useState(false);

  const loadDir = useCallback(async (target?: string) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await api.listDirectories(target);
      setListing(res);
      setPathInput(res.currentPath);
      setFilterText('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void loadDir(initialPath?.trim() || undefined);
  }, [open, initialPath, loadDir]);

  const filteredDirs = useMemo(() => {
    if (!listing) return [];
    const q = filterText.trim().toLowerCase();
    if (!q) return listing.directories;
    return listing.directories.filter((d) => d.name.toLowerCase().includes(q));
  }, [listing, filterText]);

  const handleOpenSystemDialog = async () => {
    setPickingNative(true);
    try {
      if (window.phasorDesktop?.selectFolder) {
        const chosen = await window.phasorDesktop.selectFolder(listing?.currentPath || initialPath);
        if (chosen) {
          onSelect(chosen);
          onClose();
        }
        return;
      }
      const res = await api.pickNativeFolder(listing?.currentPath || initialPath);
      if (res.supported && res.path) {
        onSelect(res.path);
        onClose();
      }
    } finally {
      setPickingNative(false);
    }
  };

  const isElectronDesktop =
    typeof window !== 'undefined' && Boolean(window.phasorDesktop?.isElectron);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="folder-picker-backdrop"
          variants={modalBackdropVariants}
          initial="initial"
          animate="animate"
          exit="exit"
          className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-900/35 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={onClose}
        >
          <motion.div
            variants={modalPanelVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[88dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-[0_24px_60px_-15px_rgba(15,23,42,0.28)] sm:max-h-[82vh] sm:rounded-2xl"
          >
            {/* Header */}
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/80 px-4 py-3.5 sm:px-5">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600 ring-1 ring-sky-200/70">
                  <FolderOpen className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <h3 className="truncate text-sm font-semibold text-slate-900">
                    {t.folderPicker.modalTitle}
                  </h3>
                  <p className="truncate text-[11px] text-slate-500">
                    {t.folderPicker.modalSubtitle}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {isElectronDesktop && (
                  <button
                    type="button"
                    disabled={pickingNative}
                    onClick={() => void handleOpenSystemDialog()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                  >
                    <FolderOpen className="h-3.5 w-3.5 text-sky-600" />
                    {pickingNative ? t.folderPicker.browsingFolder : t.folderPicker.systemDialogBtn}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Quick Roots */}
            {listing && listing.roots.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 bg-slate-50/40 px-5 py-2.5">
                {listing.roots.map((root) => {
                  const active = listing.currentPath.toLowerCase() === root.path.toLowerCase();
                  const Icon =
                    root.kind === 'drive'
                      ? HardDrive
                      : root.kind === 'project'
                        ? FolderGit2
                        : root.kind === 'home'
                          ? Home
                          : Folder;
                  const displayLabel =
                    root.kind === 'home'
                      ? t.folderPicker.rootLabels.home
                      : root.kind === 'desktop'
                        ? t.folderPicker.rootLabels.desktop
                        : root.kind === 'documents'
                          ? t.folderPicker.rootLabels.documents
                          : root.label;
                  return (
                    <button
                      key={root.path}
                      type="button"
                      onClick={() => void loadDir(root.path)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                        active
                          ? 'border-sky-300 bg-sky-50 text-sky-800'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <Icon className="h-3 w-3 shrink-0 text-slate-400" />
                      <span>{displayLabel}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Path Bar + Search */}
            <div className="grid grid-cols-1 gap-2 border-b border-slate-100 px-5 py-2.5 sm:grid-cols-[1fr_180px]">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void loadDir(pathInput);
                }}
                className="flex items-center gap-1.5"
              >
                <button
                  type="button"
                  disabled={!listing?.parentPath || loading}
                  onClick={() => listing?.parentPath && void loadDir(listing.parentPath)}
                  title={t.folderPicker.upLevel}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                  {t.folderPicker.upLevel}
                </button>
                <input
                  value={pathInput}
                  onChange={(e) => setPathInput(e.target.value)}
                  className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] text-slate-800 outline-none focus:border-sky-500 focus:bg-white"
                />
              </form>

              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  value={filterText}
                  onChange={(e) => setFilterText(e.target.value)}
                  placeholder={t.folderPicker.filterPlaceholder}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-2.5 pl-8 text-[11px] text-slate-800 outline-none focus:border-sky-500 focus:bg-white"
                />
              </div>
            </div>

            {/* Directory List */}
            <div className="min-h-[260px] flex-1 overflow-y-auto px-5 py-3">
              {errorMsg ? (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {errorMsg}
                </div>
              ) : loading ? (
                <div className="flex h-48 items-center justify-center text-xs text-slate-400">
                  <Sparkles className="mr-1.5 h-3.5 w-3.5 animate-spin text-sky-500" />
                  {t.folderPicker.loading}
                </div>
              ) : filteredDirs.length === 0 ? (
                <div className="flex h-48 items-center justify-center text-xs text-slate-400">
                  {t.folderPicker.emptyDirs}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                  {filteredDirs.map((dir) => (
                    <button
                      key={dir.path}
                      type="button"
                      onClick={() => void loadDir(dir.path)}
                      className="group flex items-center justify-between gap-2 rounded-xl border border-transparent px-3 py-2 text-left text-xs transition hover:border-slate-200 hover:bg-slate-50"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        {dir.isGitRepo ? (
                          <FolderGit2 className="h-4 w-4 shrink-0 text-emerald-600" />
                        ) : (
                          <Folder className="h-4 w-4 shrink-0 text-sky-500" />
                        )}
                        <span className="truncate font-medium text-slate-700 group-hover:text-slate-950">
                          {dir.name}
                        </span>
                      </span>
                      {dir.isGitRepo && (
                        <span className="shrink-0 rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                          {t.folderPicker.gitRepoBadge}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/70 px-5 py-3">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <span className="truncate font-mono text-[11px] text-slate-600">
                  {listing?.currentPath || pathInput}
                </span>
                {listing?.isGitRepo && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                    <FolderGit2 className="h-3 w-3" />
                    {t.folderPicker.gitRepoBadge}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl px-3.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-200/60"
                >
                  {t.createModal.cancel}
                </button>
                <button
                  type="button"
                  disabled={!listing?.currentPath && !pathInput.trim()}
                  onClick={() => {
                    const chosen = listing?.currentPath || pathInput.trim();
                    if (chosen) {
                      onSelect(chosen);
                      onClose();
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-slate-800 disabled:opacity-40"
                >
                  <Check className="h-3.5 w-3.5" />
                  {t.folderPicker.selectCurrent}
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
