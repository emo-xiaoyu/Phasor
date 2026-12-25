import {
  ArrowLeft,
  ArrowRight,
  Bot,
  CheckCircle2,
  Cpu,
  FolderGit2,
  GitBranch,
  KeyRound,
  Layers,
  MessageSquarePlus,
  Network,
  Rocket,
  Settings2,
  Sparkles,
  Users,
  X
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { useI18n } from '../i18n';
import { markOnboardingCompleted, patchMilestoneFlags } from '../lib/milestones';
import { applePanelSpring } from '../lib/motion';
import { usePhasorStore } from '../store';
import { AgentBrandIcon } from './AgentBrandIcon';
import { PhasorLogo } from './PhasorLogo';

interface OnboardingModalProps {
  onClose: () => void;
}

const TOTAL_STEPS = 4;

export function OnboardingModal({ onClose }: OnboardingModalProps) {
  const { locale, setLocale, t } = useI18n();
  const agents = usePhasorStore((s) => s.agents);
  const openSettings = usePhasorStore((s) => s.openSettings);
  const createQuickSession = usePhasorStore((s) => s.createQuickSession);
  const setShowCreateModal = usePhasorStore((s) => s.setShowCreateModal);

  const [step, setStep] = useState(0);
  const [startingSession, setStartingSession] = useState(false);

  const completeAndClose = () => {
    markOnboardingCompleted();
    patchMilestoneFlags({ onboardingCompleted: true });
    onClose();
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        completeAndClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const displayAgents = useMemo(
    () =>
      agents
        .filter((a) => a.id !== 'simulator')
        .sort((a, b) => {
          const score = (item: typeof a) =>
            item.available && item.authStatus === 'ready' ? 2 : item.available ? 1 : 0;
          return score(b) - score(a);
        }),
    [agents]
  );

  const readyCount = useMemo(
    () => displayAgents.filter((a) => a.available && a.authStatus === 'ready').length,
    [displayAgents]
  );

  const handleQuickSession = async () => {
    if (startingSession) return;
    setStartingSession(true);
    try {
      completeAndClose();
      await createQuickSession();
    } finally {
      setStartingSession(false);
    }
  };

  const handleOpenCreateTask = () => {
    completeAndClose();
    setShowCreateModal(true);
  };

  const handleOpenEngines = () => {
    completeAndClose();
    openSettings('agents');
  };

  const handleOpenProviders = () => {
    completeAndClose();
    openSettings('providers');
  };

  const stepIndicatorText = t.onboarding.stepIndicator
    .replace('{current}', String(step + 1))
    .replace('{total}', String(TOTAL_STEPS));

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-[3px]"
      onMouseDown={completeAndClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 6 }}
        transition={applePanelSpring}
        onMouseDown={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-[680px] flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_24px_70px_-20px_rgba(15,23,42,0.28)]"
      >
        {/* Top bar */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-sky-50/75 via-white to-emerald-50/60 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white shadow-xs ring-1 ring-slate-200/80">
              <PhasorLogo size={22} />
            </div>
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-sky-700">
                <Sparkles className="h-3 w-3" />
                <span>{t.onboarding.welcomeBadge}</span>
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">{stepIndicatorText}</div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Step dots */}
            <div className="mr-1 flex items-center gap-1.5">
              {Array.from({ length: TOTAL_STEPS }).map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setStep(idx)}
                  aria-label={`Step ${idx + 1}`}
                  className={`h-1.5 rounded-full transition-all ${
                    idx === step
                      ? 'w-5 bg-sky-600'
                      : idx < step
                        ? 'w-2 bg-sky-300 hover:bg-sky-400'
                        : 'w-2 bg-slate-200 hover:bg-slate-300'
                  }`}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={completeAndClose}
              aria-label={t.onboarding.skip}
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          <AnimatePresence mode="wait" initial={false}>
            {step === 0 && (
              <motion.div
                key="step-0"
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -16 }}
                transition={{ duration: 0.18 }}
                className="space-y-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="max-w-lg">
                    <h2 className="text-[20px] font-bold tracking-tight text-slate-900">
                      {t.onboarding.welcomeTitle}
                    </h2>
                    <p className="mt-1.5 text-[13px] leading-relaxed text-slate-600">
                      {t.onboarding.welcomeSubtitle}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 rounded-xl border border-slate-200/90 bg-slate-50/80 p-1">
                    <button
                      type="button"
                      onClick={() => setLocale('zh')}
                      className={`rounded-lg px-2.5 py-1 text-[11.5px] font-medium transition ${
                        locale === 'zh'
                          ? 'bg-white text-slate-900 shadow-2xs ring-1 ring-slate-200/80'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      中文
                    </button>
                    <button
                      type="button"
                      onClick={() => setLocale('en')}
                      className={`rounded-lg px-2.5 py-1 text-[11.5px] font-medium transition ${
                        locale === 'en'
                          ? 'bg-white text-slate-900 shadow-2xs ring-1 ring-slate-200/80'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      English
                    </button>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-slate-200/80 bg-[var(--surface-subtle)] p-4">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-100/80 text-sky-700">
                      <Cpu className="h-4 w-4" />
                    </div>
                    <h3 className="mt-3 text-[13px] font-semibold text-slate-900">
                      {t.onboarding.feature1Title}
                    </h3>
                    <p className="mt-1 text-[11.5px] leading-relaxed text-slate-600">
                      {t.onboarding.feature1Desc}
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200/80 bg-[var(--surface-subtle)] p-4">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-100/80 text-violet-700">
                      <Users className="h-4 w-4" />
                    </div>
                    <h3 className="mt-3 text-[13px] font-semibold text-slate-900">
                      {t.onboarding.feature2Title}
                    </h3>
                    <p className="mt-1 text-[11.5px] leading-relaxed text-slate-600">
                      {t.onboarding.feature2Desc}
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200/80 bg-[var(--surface-subtle)] p-4">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100/80 text-emerald-700">
                      <Layers className="h-4 w-4" />
                    </div>
                    <h3 className="mt-3 text-[13px] font-semibold text-slate-900">
                      {t.onboarding.feature3Title}
                    </h3>
                    <p className="mt-1 text-[11.5px] leading-relaxed text-slate-600">
                      {t.onboarding.feature3Desc}
                    </p>
                  </div>
                </div>
              </motion.div>
            )}

            {step === 1 && (
              <motion.div
                key="step-1"
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -16 }}
                transition={{ duration: 0.18 }}
                className="space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[18px] font-bold tracking-tight text-slate-900">
                      {t.onboarding.enginesTitle}
                    </h2>
                    <p className="mt-1 text-[12.5px] text-slate-600">
                      {t.onboarding.enginesSubtitle}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                      readyCount > 0
                        ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80'
                        : 'bg-amber-50 text-amber-700 ring-1 ring-amber-200/80'
                    }`}
                  >
                    {readyCount > 0
                      ? t.onboarding.enginesReadyCount.replace('{count}', String(readyCount))
                      : t.onboarding.engineStatusNeedAuth}
                  </span>
                </div>

                {readyCount === 0 && (
                  <div className="rounded-xl border border-amber-200/80 bg-amber-50/60 px-3.5 py-2.5 text-[12px] text-amber-800">
                    {t.onboarding.enginesNoneReady}
                  </div>
                )}

                <div className="grid max-h-[240px] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                  {displayAgents.slice(0, 8).map((agent) => {
                    const ready = agent.available && agent.authStatus === 'ready';
                    const needAuth = agent.available && !ready;
                    return (
                      <div
                        key={agent.id}
                        className="flex items-center justify-between gap-2.5 rounded-xl border border-slate-200/80 bg-[var(--surface-subtle)] px-3 py-2.5"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white ring-1 ring-slate-200/80">
                            <AgentBrandIcon agentId={agent.id} size={16} />
                          </div>
                          <div className="min-w-0">
                            <div className="truncate text-[12.5px] font-semibold text-slate-800">
                              {agent.label}
                            </div>
                            <div className="truncate font-mono text-[10px] text-slate-400">
                              {agent.version ? `v${agent.version}` : agent.id}
                            </div>
                          </div>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-medium ${
                            ready
                              ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80'
                              : needAuth
                                ? 'bg-amber-50 text-amber-700 ring-1 ring-amber-200/80'
                                : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {ready
                            ? t.onboarding.engineStatusReady
                            : needAuth
                              ? t.onboarding.engineStatusNeedAuth
                              : t.onboarding.engineStatusNotInstalled}
                        </span>
                      </div>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleOpenEngines}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[12px] font-medium text-slate-700 transition hover:border-sky-300 hover:bg-sky-50/50 hover:text-sky-700"
                  >
                    <Settings2 className="h-3.5 w-3.5" />
                    <span>{t.onboarding.openEnginesSettings}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenProviders}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[12px] font-medium text-slate-700 transition hover:border-sky-300 hover:bg-sky-50/50 hover:text-sky-700"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    <span>{t.onboarding.openProvidersSettings}</span>
                  </button>
                </div>
              </motion.div>
            )}

            {step === 2 && (
              <motion.div
                key="step-2"
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -16 }}
                transition={{ duration: 0.18 }}
                className="space-y-4"
              >
                <div>
                  <h2 className="text-[18px] font-bold tracking-tight text-slate-900">
                    {t.onboarding.workflowsTitle}
                  </h2>
                  <p className="mt-1 text-[12.5px] text-slate-600">
                    {t.onboarding.workflowsSubtitle}
                  </p>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-slate-200/80 bg-[var(--surface-subtle)] p-3.5">
                    <div className="flex items-center gap-2 text-[13px] font-semibold text-slate-900">
                      <GitBranch className="h-4 w-4 text-sky-600" />
                      <span>{t.onboarding.wf1Title}</span>
                    </div>
                    <p className="mt-1.5 text-[11.5px] leading-relaxed text-slate-600">
                      {t.onboarding.wf1Desc}
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200/80 bg-[var(--surface-subtle)] p-3.5">
                    <div className="flex items-center gap-2 text-[13px] font-semibold text-slate-900">
                      <Users className="h-4 w-4 text-violet-600" />
                      <span>{t.onboarding.wf2Title}</span>
                    </div>
                    <p className="mt-1.5 text-[11.5px] leading-relaxed text-slate-600">
                      {t.onboarding.wf2Desc}
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200/80 bg-[var(--surface-subtle)] p-3.5">
                    <div className="flex items-center gap-2 text-[13px] font-semibold text-slate-900">
                      <Network className="h-4 w-4 text-emerald-600" />
                      <span>{t.onboarding.wf3Title}</span>
                    </div>
                    <p className="mt-1.5 text-[11.5px] leading-relaxed text-slate-600">
                      {t.onboarding.wf3Desc}
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200/80 bg-[var(--surface-subtle)] p-3.5">
                    <div className="flex items-center gap-2 text-[13px] font-semibold text-slate-900">
                      <Bot className="h-4 w-4 text-indigo-600" />
                      <span>{t.onboarding.wf4Title}</span>
                    </div>
                    <p className="mt-1.5 text-[11.5px] leading-relaxed text-slate-600">
                      {t.onboarding.wf4Desc}
                    </p>
                  </div>
                </div>
              </motion.div>
            )}

            {step === 3 && (
              <motion.div
                key="step-3"
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -16 }}
                transition={{ duration: 0.18 }}
                className="space-y-4"
              >
                <div>
                  <h2 className="text-[18px] font-bold tracking-tight text-slate-900">
                    {t.onboarding.readyTitle}
                  </h2>
                  <p className="mt-1 text-[12.5px] text-slate-600">
                    {t.onboarding.readySubtitle}
                  </p>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <button
                    type="button"
                    disabled={startingSession}
                    onClick={() => void handleQuickSession()}
                    className="group flex flex-col items-start rounded-xl border border-slate-200/90 bg-white p-4 text-left transition hover:border-sky-300 hover:bg-sky-50/40 hover:shadow-xs"
                  >
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-100/80 text-sky-700 transition group-hover:scale-105">
                      <MessageSquarePlus className="h-4.5 w-4.5" />
                    </div>
                    <div className="mt-3 text-[13px] font-semibold text-slate-900">
                      {t.onboarding.actionNewSessionTitle}
                    </div>
                    <p className="mt-1 text-[11.5px] leading-relaxed text-slate-500">
                      {t.onboarding.actionNewSessionDesc}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={handleOpenCreateTask}
                    className="group flex flex-col items-start rounded-xl border border-slate-200/90 bg-white p-4 text-left transition hover:border-emerald-300 hover:bg-emerald-50/40 hover:shadow-xs"
                  >
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-100/80 text-emerald-700 transition group-hover:scale-105">
                      <FolderGit2 className="h-4.5 w-4.5" />
                    </div>
                    <div className="mt-3 text-[13px] font-semibold text-slate-900">
                      {t.onboarding.actionNewTaskTitle}
                    </div>
                    <p className="mt-1 text-[11.5px] leading-relaxed text-slate-500">
                      {t.onboarding.actionNewTaskDesc}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={handleOpenEngines}
                    className="group flex flex-col items-start rounded-xl border border-slate-200/90 bg-white p-4 text-left transition hover:border-violet-300 hover:bg-violet-50/40 hover:shadow-xs"
                  >
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-100/80 text-violet-700 transition group-hover:scale-105">
                      <Settings2 className="h-4.5 w-4.5" />
                    </div>
                    <div className="mt-3 text-[13px] font-semibold text-slate-900">
                      {t.onboarding.actionConfigureAgentsTitle}
                    </div>
                    <p className="mt-1 text-[11.5px] leading-relaxed text-slate-500">
                      {t.onboarding.actionConfigureAgentsDesc}
                    </p>
                  </button>
                </div>

                <div className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-2.5 text-[11.5px] text-slate-600">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span>{t.onboarding.footerTip}</span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-6 py-3.5">
          <button
            type="button"
            onClick={completeAndClose}
            className="text-[12px] font-medium text-slate-500 transition hover:text-slate-800"
          >
            {t.onboarding.skip}
          </button>

          <div className="flex items-center gap-2">
            {step > 0 && (
              <button
                type="button"
                onClick={() => setStep((s) => Math.max(0, s - 1))}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-[12px] font-medium text-slate-700 transition hover:bg-slate-50"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>{t.onboarding.prev}</span>
              </button>
            )}
            {step < TOTAL_STEPS - 1 ? (
              <button
                type="button"
                onClick={() => setStep((s) => Math.min(TOTAL_STEPS - 1, s + 1))}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-1.5 text-[12px] font-semibold text-white shadow-xs transition hover:bg-sky-700"
              >
                <span>{t.onboarding.next}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={completeAndClose}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-1.5 text-[12px] font-semibold text-white shadow-xs transition hover:bg-sky-700"
              >
                <Rocket className="h-3.5 w-3.5" />
                <span>{t.onboarding.finish}</span>
              </button>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
}
