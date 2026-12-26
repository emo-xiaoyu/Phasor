import { ArrowRight, CheckCircle2, Circle, Sparkles, Trophy, X } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect } from 'react';
import { useI18n } from '../i18n';
import type { MilestoneId, MilestoneSummary } from '../lib/milestones';
import { applePanelSpring } from '../lib/motion';
import { usePhasorStore } from '../store';

interface MilestonesModalProps {
  summary: MilestoneSummary;
  onClose: () => void;
  onOpenOnboarding: () => void;
}

export function MilestonesModal({
  summary,
  onClose,
  onOpenOnboarding
}: MilestonesModalProps) {
  const { t } = useI18n();
  const openSettings = usePhasorStore((s) => s.openSettings);
  const createQuickSession = usePhasorStore((s) => s.createQuickSession);
  const setShowCreateModal = usePhasorStore((s) => s.setShowCreateModal);
  const setViewMode = usePhasorStore((s) => s.setViewMode);
  const setShowInspector = usePhasorStore((s) => s.setShowInspector);
  const setSidebarTab = usePhasorStore((s) => s.setSidebarTab);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleMilestoneAction = (id: MilestoneId) => {
    onClose();
    switch (id) {
      case 'onboarding':
        onOpenOnboarding();
        break;
      case 'connect_engine':
        openSettings('agents');
        break;
      case 'first_session':
        void createQuickSession();
        break;
      case 'first_run':
      case 'multi_agent':
        setViewMode('chat');
        break;
      case 'project_setup':
        setShowCreateModal(true);
        break;
      case 'spatial_view':
        setViewMode('canvas');
        setShowInspector(true);
        break;
      case 'personal_bot':
        setSidebarTab('bot');
        break;
    }
  };

  const progressText = t.milestones.progressLabel
    .replace('{done}', String(summary.completedCount))
    .replace('{total}', String(summary.totalCount));

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { duration: 0.15 } }}
      exit={{ opacity: 0, transition: { duration: 0.12 } }}
      className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-[3px]"
      onMouseDown={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.98, y: 4, transition: { duration: 0.12 } }}
        transition={applePanelSpring}
        onMouseDown={(e) => e.stopPropagation()}
        className="flex max-h-[85vh] w-full max-w-[540px] flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_24px_70px_-20px_rgba(15,23,42,0.28)]"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-amber-50/70 via-white to-sky-50/60 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/12 text-amber-600 ring-1 ring-amber-200/80">
              <Trophy className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-[15px] font-semibold text-slate-900">{t.milestones.title}</h2>
              <p className="mt-0.5 text-[11.5px] text-slate-500">{t.milestones.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Progress Bar */}
        <div className="border-b border-slate-100 bg-slate-50/60 px-5 py-3">
          <div className="flex items-center justify-between text-[11.5px] font-medium">
            <span className="text-slate-700">{progressText}</span>
            <span className="font-mono text-sky-700">{summary.percent}%</span>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200/80">
            <div
              className="h-full rounded-full bg-gradient-to-r from-sky-500 to-emerald-500 transition-all duration-300"
              style={{ width: `${Math.max(4, summary.percent)}%` }}
            />
          </div>
          {summary.completedCount === summary.totalCount && (
            <div className="mt-2.5 flex items-center gap-1.5 rounded-lg border border-emerald-200/80 bg-emerald-50/70 px-2.5 py-1.5 text-[11.5px] font-medium text-emerald-700">
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
              <span>{t.milestones.allCompletedBanner}</span>
            </div>
          )}
        </div>

        {/* List */}
        <div className="flex-1 space-y-2 overflow-y-auto px-5 py-4">
          {summary.items.map((item) => {
            const copy = t.milestones.items[item.id];
            return (
              <div
                key={item.id}
                className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 transition ${
                  item.completed
                    ? 'border-emerald-200/70 bg-emerald-50/35'
                    : 'border-slate-200/80 bg-white hover:border-slate-300/90'
                }`}
              >
                <div className="flex min-w-0 items-start gap-2.5">
                  {item.completed ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  ) : (
                    <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-300" />
                  )}
                  <div className="min-w-0">
                    <div
                      className={`text-[13px] font-semibold ${
                        item.completed ? 'text-slate-700' : 'text-slate-900'
                      }`}
                    >
                      {copy.title}
                    </div>
                    <p className="mt-0.5 text-[11.5px] leading-relaxed text-slate-500">
                      {copy.desc}
                    </p>
                  </div>
                </div>

                {item.completed ? (
                  <span className="shrink-0 rounded-full bg-emerald-100/80 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-700">
                    {t.milestones.doneBadge}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleMilestoneAction(item.id)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700"
                  >
                    <span>{t.milestones.goAction}</span>
                    <ArrowRight className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end border-t border-slate-100 bg-slate-50/70 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-white px-4 py-1.5 text-[12px] font-medium text-slate-700 transition hover:bg-slate-50"
          >
            {t.milestones.close}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
