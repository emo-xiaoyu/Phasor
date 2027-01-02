import {
  BookOpen,
  Compass,
  ExternalLink,
  Flag,
  Loader2,
  MessageSquareText,
  RefreshCw,
  RotateCw,
  ScrollText,
  Settings,
  Smartphone
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { type AppUpdateCheckInfo, api, openExternalBrowserUrl } from '../api';
import { useI18n } from '../i18n';
import { type MilestoneSummary, PHASOR_LINKS } from '../lib/milestones';

interface PhasorMenuPopoverProps {
  milestoneSummary: MilestoneSummary;
  updateAvailable?: boolean;
  onOpenMilestones: () => void;
  onOpenSettings: () => void;
  onOpenFeedback: () => void;
  onOpenOnboarding: () => void;
  onOpenMobileDownload: () => void;
  onUpdateChecked: (info: AppUpdateCheckInfo, openModalIfAvailable: boolean) => void;
}

function GithubMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
    </svg>
  );
}

export function PhasorMenuPopover({
  milestoneSummary,
  updateAvailable,
  onOpenMilestones,
  onOpenSettings,
  onOpenFeedback,
  onOpenOnboarding,
  onOpenMobileDownload,
  onUpdateChecked
}: PhasorMenuPopoverProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateStatusText, setUpdateStatusText] = useState<string | null>(null);
  const [restarting, setRestarting] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleCheckUpdates = async () => {
    if (checkingUpdate) return;
    setCheckingUpdate(true);
    setUpdateStatusText(null);
    try {
      const info = await api.checkForUpdates();
      onUpdateChecked(info, info.updateAvailable);
      if (info.updateAvailable) {
        setOpen(false);
      } else if (info.error) {
        setUpdateStatusText(t.quickMenu.updateCheckFailed);
      } else {
        setUpdateStatusText(`${t.quickMenu.upToDate} v${info.currentVersion}`);
      }
    } catch {
      setUpdateStatusText(t.quickMenu.updateCheckFailed);
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleRestart = async () => {
    if (restarting) return;
    setRestarting(true);
    try {
      if (window.phasorDesktop?.restartApp) {
        await window.phasorDesktop.restartApp();
        return;
      }
    } catch {
      // Fallback to reload below
    }
    window.location.reload();
  };

  const itemBtnClass =
    'flex w-full items-center justify-between gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12.5px] font-medium text-slate-700 transition hover:bg-slate-100/90 hover:text-slate-900 disabled:opacity-60';

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          setUpdateStatusText(null);
          setOpen((v) => !v);
        }}
        title={t.quickMenu.triggerTitle}
        aria-label={t.quickMenu.triggerTitle}
        aria-expanded={open}
        className={`relative inline-flex h-8 w-8 items-center justify-center rounded-lg border transition ${
          open
            ? 'border-sky-300 bg-sky-50 text-sky-700'
            : 'border-transparent text-slate-500 hover:border-slate-200/80 hover:bg-white hover:text-slate-800'
        }`}
      >
        <Settings className="h-4 w-4" />
        {updateAvailable && (
          <span className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-emerald-500 ring-2 ring-white" />
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.98 }}
            transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
            className="absolute bottom-full left-0 z-[80] mb-2 w-[232px] overflow-hidden rounded-2xl border border-slate-200/90 bg-white/98 p-1.5 shadow-[0_18px_48px_-14px_rgba(15,23,42,0.22)] backdrop-blur"
          >
            {/* Group 1: Milestones & Settings */}
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenMilestones();
                }}
                className={itemBtnClass}
              >
                <span className="flex items-center gap-2.5">
                  <Flag className="h-4 w-4 shrink-0 text-slate-500" />
                  <span>{t.quickMenu.milestones}</span>
                </span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-600">
                  {milestoneSummary.completedCount}/{milestoneSummary.totalCount}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenSettings();
                }}
                className={itemBtnClass}
              >
                <span className="flex items-center gap-2.5">
                  <Settings className="h-4 w-4 shrink-0 text-slate-500" />
                  <span>{t.quickMenu.settings}</span>
                </span>
              </button>
            </div>

            <div className="my-1.5 h-px bg-slate-100" />

            {/* Group 2: Feedback, Onboarding, Docs, Changelog, GitHub */}
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenFeedback();
                }}
                className={itemBtnClass}
              >
                <span className="flex items-center gap-2.5">
                  <MessageSquareText className="h-4 w-4 shrink-0 text-slate-500" />
                  <span>{t.quickMenu.sendFeedback}</span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenOnboarding();
                }}
                className={itemBtnClass}
              >
                <span className="flex items-center gap-2.5">
                  <Compass className="h-4 w-4 shrink-0 text-slate-500" />
                  <span>{t.quickMenu.onboarding}</span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenMobileDownload();
                }}
                className={itemBtnClass}
              >
                <span className="flex items-center gap-2.5">
                  <Smartphone className="h-4 w-4 shrink-0 text-slate-500" />
                  <span>{t.quickMenu.downloadMobile}</span>
                </span>
                <span className="rounded-full bg-[#F8EFE5] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#8B4F1E]">
                  App
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  void openExternalBrowserUrl(PHASOR_LINKS.docs);
                }}
                className={itemBtnClass}
              >
                <span className="flex items-center gap-2.5">
                  <BookOpen className="h-4 w-4 shrink-0 text-slate-500" />
                  <span>{t.quickMenu.docs}</span>
                </span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  void openExternalBrowserUrl(PHASOR_LINKS.changelog);
                }}
                className={itemBtnClass}
              >
                <span className="flex items-center gap-2.5">
                  <ScrollText className="h-4 w-4 shrink-0 text-slate-500" />
                  <span>{t.quickMenu.changelog}</span>
                </span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  void openExternalBrowserUrl(PHASOR_LINKS.github);
                }}
                className={itemBtnClass}
              >
                <span className="flex items-center gap-2.5">
                  <GithubMark className="h-4 w-4 shrink-0 text-slate-500" />
                  <span>{t.quickMenu.github}</span>
                </span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              </button>
            </div>

            <div className="my-1.5 h-px bg-slate-100" />

            {/* Group 3: Check for Updates & Restart Phasor */}
            <div className="space-y-0.5">
              <button
                type="button"
                disabled={checkingUpdate}
                onClick={() => void handleCheckUpdates()}
                className={itemBtnClass}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  {checkingUpdate ? (
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin text-sky-600" />
                  ) : (
                    <RefreshCw className="h-4 w-4 shrink-0 text-slate-500" />
                  )}
                  <span className="truncate">
                    {checkingUpdate ? t.quickMenu.checkingUpdates : t.quickMenu.checkUpdates}
                  </span>
                </span>
                {updateAvailable && !checkingUpdate && (
                  <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                )}
              </button>

              {updateStatusText && (
                <div className="px-2.5 py-1 text-[11px] font-medium text-emerald-700">
                  {updateStatusText}
                </div>
              )}

              <button
                type="button"
                disabled={restarting}
                onClick={() => void handleRestart()}
                className={itemBtnClass}
              >
                <span className="flex items-center gap-2.5">
                  <RotateCw
                    className={`h-4 w-4 shrink-0 text-slate-500 ${restarting ? 'animate-spin' : ''}`}
                  />
                  <span>{restarting ? t.quickMenu.restarting : t.quickMenu.restartPhasor}</span>
                </span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
