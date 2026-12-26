import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  Flame,
  GitCompareArrows,
  ShieldAlert,
  Sparkles,
  X,
  Zap
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { useI18n } from '../i18n';
import { applePanelSpring, appleSpring, appleTap } from '../lib/motion';
import { extractSubagentWorkers, type SubagentWorkerState } from '../lib/subagent-tracker';
import { type DanmakuItem, type OpticalSkin, usePhasorStore } from '../store';
import { AgentBrandIcon } from './AgentBrandIcon';

gsap.registerPlugin(useGSAP);

function getOpticalSkinTheme(skin: OpticalSkin): {
  shell: string;
  badge: string;
  bar: string;
  text: string;
} {
  switch (skin) {
    case 'cyber':
      return {
        shell: 'apple-dynamic-island text-cyan-50',
        badge: 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/35',
        bar: 'bg-gradient-to-r from-cyan-400 via-sky-400 to-violet-400',
        text: 'text-cyan-50'
      };
    case 'aurora':
      return {
        shell: 'apple-glass-pill text-slate-900 ring-[0.5px] ring-violet-300/60',
        badge: 'bg-gradient-to-r from-sky-500 to-violet-600 text-white',
        bar: 'bg-gradient-to-r from-sky-500 via-violet-500 to-emerald-400',
        text: 'text-slate-900'
      };
    case 'solar':
      return {
        shell: 'apple-glass-pill !bg-amber-50/88 text-amber-950 ring-[0.5px] ring-amber-300/80',
        badge: 'bg-amber-500 text-white',
        bar: 'bg-gradient-to-r from-amber-400 via-orange-500 to-rose-500',
        text: 'text-amber-950'
      };
    default:
      return {
        shell: 'apple-glass-pill text-slate-900',
        badge: 'bg-slate-900/[0.06] text-slate-700 ring-[0.5px] ring-slate-900/10',
        bar: 'bg-gradient-to-r from-sky-500 to-indigo-500',
        text: 'text-slate-800'
      };
  }
}

export function OpticalPulseCapsule({
  item,
  interactiveActions = false,
  showProgressBar = false,
  progressDurationSec,
  paused = false,
  onJumpTask,
  onQuickApprove,
  onDismiss
}: {
  item: DanmakuItem;
  interactiveActions?: boolean;
  showProgressBar?: boolean;
  progressDurationSec?: number;
  paused?: boolean;
  onJumpTask?: (taskId: string) => void;
  onQuickApprove?: (approvalId: string) => void;
  onDismiss?: (id: string) => void;
}) {
  const { locale } = useI18n();
  const isZh = locale === 'zh';
  const theme = getOpticalSkinTheme(item.skin);
  const [approving, setApproving] = useState(false);

  return (
    <div
      className={`group relative overflow-hidden rounded-full px-3.5 py-2 text-xs transition-shadow ${theme.shell}`}
    >
      <div className="flex items-center gap-2.5">
        <div className="relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-black/[0.05]">
          {item.agentId ? (
            <AgentBrandIcon agentId={item.agentId} size={14} />
          ) : item.kind === 'crit' ? (
            <Flame className="h-3.5 w-3.5 text-rose-500" />
          ) : item.kind === 'milestone' ? (
            <Sparkles className="h-3.5 w-3.5 text-sky-500" />
          ) : (
            <Zap className="h-3.5 w-3.5 text-violet-500" />
          )}
        </div>

        <span
          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${theme.badge}`}
        >
          {item.badge}
        </span>

        <span className={`max-w-[320px] truncate font-medium ${theme.text}`}>{item.text}</span>

        {item.metrics && (
          <span className="shrink-0 rounded-full bg-black/[0.05] px-1.5 py-0.5 font-mono text-[10px] opacity-75">
            {item.metrics}
          </span>
        )}

        {interactiveActions && (
          <div className="flex shrink-0 items-center gap-1 pl-0.5">
            {item.approvalId && onQuickApprove && (
              <motion.button
                whileTap={appleTap}
                type="button"
                disabled={approving}
                onClick={(e) => {
                  e.stopPropagation();
                  setApproving(true);
                  onQuickApprove(item.approvalId!);
                }}
                className="inline-flex items-center gap-0.5 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[10px] font-semibold text-white shadow-2xs transition hover:bg-emerald-500 disabled:opacity-50"
              >
                <Check className="h-2.5 w-2.5" />
                <span>{isZh ? '批准' : 'Allow'}</span>
              </motion.button>
            )}
            {item.taskId && onJumpTask && (
              <motion.button
                whileTap={appleTap}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onJumpTask(item.taskId!);
                }}
                className="inline-flex items-center gap-0.5 rounded-full border border-current/12 bg-white/75 px-2.5 py-0.5 text-[10px] font-semibold text-slate-700 transition hover:bg-white"
              >
                <span>{isZh ? '查看' : 'Open'}</span>
                <ArrowUpRight className="h-2.5 w-2.5" />
              </motion.button>
            )}
            {onDismiss && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDismiss(item.id);
                }}
                className="rounded-full p-1 opacity-55 transition hover:bg-black/10 hover:opacity-100"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        )}
      </div>

      {showProgressBar && progressDurationSec && (
        <div className="pointer-events-none absolute right-4 bottom-0 left-4 h-[2px] overflow-hidden rounded-full bg-black/[0.06]">
          <motion.div
            initial={{ scaleX: 1 }}
            animate={{ scaleX: paused ? undefined : 0 }}
            transition={{ duration: progressDurationSec, ease: 'linear' }}
            className={`h-full w-full origin-left ${theme.bar}`}
          />
        </div>
      )}
    </div>
  );
}

function IslandItemNode({
  item,
  interactiveActions,
  onJumpTask,
  onQuickApprove,
  onDismiss
}: {
  item: DanmakuItem;
  interactiveActions: boolean;
  onJumpTask?: (taskId: string) => void;
  onQuickApprove?: (approvalId: string) => void;
  onDismiss: (id: string) => void;
}) {
  const [hovered, setHovered] = useState(false);

  useEffect(() => {
    if (hovered) return;
    const timer = window.setTimeout(() => onDismiss(item.id), 4800);
    return () => window.clearTimeout(timer);
  }, [hovered, item.id, onDismiss]);

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: -16, scale: 0.88, filter: 'blur(4px)' }}
      animate={{ opacity: 1, y: 0, scale: hovered ? 1.015 : 1, filter: 'blur(0px)' }}
      exit={{ opacity: 0, y: -12, scale: 0.92, filter: 'blur(3px)' }}
      transition={applePanelSpring}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="pointer-events-auto"
    >
      <OpticalPulseCapsule
        item={item}
        interactiveActions={interactiveActions}
        showProgressBar
        progressDurationSec={4.8}
        paused={hovered}
        onJumpTask={onJumpTask}
        onQuickApprove={onQuickApprove}
        onDismiss={onDismiss}
      />
    </motion.div>
  );
}

function StreamItemNode({
  item,
  stageWidth,
  isPreview,
  interactiveActions,
  onJumpTask,
  onQuickApprove,
  onDismiss
}: {
  item: DanmakuItem;
  stageWidth: number;
  isPreview?: boolean;
  interactiveActions: boolean;
  onJumpTask?: (taskId: string) => void;
  onQuickApprove?: (approvalId: string) => void;
  onDismiss: (id: string) => void;
}) {
  const elRef = useRef<HTMLDivElement>(null);
  const tlRef = useRef<gsap.core.Timeline | null>(null);

  const { contextSafe } = useGSAP(
    () => {
      const el = elRef.current;
      if (!el) return;
      const w = el.offsetWidth || 320;
      const startX = Math.max(stageWidth, 420) + 24;
      const endX = -w - 48;
      const dur = isPreview ? 5.6 : 8.5;

      const tl = gsap.timeline({
        onComplete: () => onDismiss(item.id)
      });
      tl.set(el, { x: startX, autoAlpha: 0 });
      tl.to(el, { autoAlpha: 1, duration: 0.28, ease: 'power2.out' }, 0);
      tl.to(el, { x: endX, duration: dur, ease: 'none' }, 0);
      tlRef.current = tl;
    },
    { dependencies: [item.id], scope: elRef }
  );

  const handleEnter = contextSafe(() => {
    tlRef.current?.pause();
    if (elRef.current) {
      gsap.to(elRef.current, { scale: 1.02, duration: 0.2, ease: 'power2.out' });
    }
  });

  const handleLeave = contextSafe(() => {
    if (elRef.current) {
      gsap.to(elRef.current, { scale: 1, duration: 0.2, ease: 'power2.out' });
    }
    tlRef.current?.resume();
  });

  const topPct = 6 + (item.lane % 4) * 21;

  return (
    <div
      ref={elRef}
      style={{ top: `${topPct}%` }}
      onMouseEnter={handleEnter}
      onMouseLeave={handleLeave}
      className="pointer-events-auto absolute left-0 whitespace-nowrap"
    >
      <OpticalPulseCapsule
        item={item}
        interactiveActions={interactiveActions}
        onJumpTask={onJumpTask}
        onQuickApprove={onQuickApprove}
        onDismiss={onDismiss}
      />
    </div>
  );
}

function StackItemNode({
  item,
  interactiveActions,
  onJumpTask,
  onQuickApprove,
  onDismiss
}: {
  item: DanmakuItem;
  interactiveActions: boolean;
  onJumpTask?: (taskId: string) => void;
  onQuickApprove?: (approvalId: string) => void;
  onDismiss: (id: string) => void;
}) {
  const [hovered, setHovered] = useState(false);

  useEffect(() => {
    if (hovered) return;
    const timer = window.setTimeout(() => onDismiss(item.id), 5200);
    return () => window.clearTimeout(timer);
  }, [hovered, item.id, onDismiss]);

  return (
    <motion.div
      layout
      initial={{ opacity: 0, x: 28, scale: 0.94, filter: 'blur(4px)' }}
      animate={{ opacity: 1, x: 0, scale: 1, filter: 'blur(0px)' }}
      exit={{ opacity: 0, x: 24, scale: 0.94, filter: 'blur(2px)' }}
      transition={applePanelSpring}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="pointer-events-auto"
    >
      <OpticalPulseCapsule
        item={item}
        interactiveActions={interactiveActions}
        showProgressBar
        progressDurationSec={5.2}
        paused={hovered}
        onJumpTask={onJumpTask}
        onQuickApprove={onQuickApprove}
        onDismiss={onDismiss}
      />
    </motion.div>
  );
}

export function OpticalPulseStage({
  items,
  heightPercent = 50,
  interactiveActions = true,
  isPreview = false,
  onJumpTask,
  onQuickApprove,
  onDismiss
}: {
  items: DanmakuItem[];
  heightPercent?: number;
  interactiveActions?: boolean;
  isPreview?: boolean;
  onJumpTask?: (taskId: string) => void;
  onQuickApprove?: (approvalId: string) => void;
  onDismiss: (id: string) => void;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const stageWidth = stageRef.current?.clientWidth ?? (isPreview ? 620 : 1200);

  const islandItems = items.filter((i) => i.mode === 'island');
  const streamItems = items.filter((i) => i.mode === 'stream');
  const stackItems = items.filter((i) => i.mode === 'stack');

  return (
    <div
      ref={stageRef}
      style={{ height: isPreview ? '100%' : `${heightPercent}vh` }}
      className={
        isPreview
          ? 'pointer-events-none relative h-full w-full overflow-hidden'
          : 'pointer-events-none fixed top-14 right-0 left-0 z-40 overflow-hidden'
      }
    >
      {/* 1. Dynamic Optical Island (Top-Center) */}
      <div
        className={`pointer-events-none absolute left-1/2 z-30 flex -translate-x-1/2 flex-col items-center gap-2 ${
          isPreview ? 'top-2.5' : 'top-3'
        }`}
      >
        <AnimatePresence mode="popLayout">
          {islandItems.slice(-2).map((item) => (
            <IslandItemNode
              key={item.id}
              item={item}
              interactiveActions={interactiveActions}
              onJumpTask={onJumpTask}
              onQuickApprove={onQuickApprove}
              onDismiss={onDismiss}
            />
          ))}
        </AnimatePresence>
      </div>

      {/* 2. Optional Parallax Optical Stream (Horizontal Lanes) */}
      {streamItems.map((item) => (
        <StreamItemNode
          key={item.id}
          item={item}
          stageWidth={stageWidth}
          isPreview={isPreview}
          interactiveActions={interactiveActions}
          onJumpTask={onJumpTask}
          onQuickApprove={onQuickApprove}
          onDismiss={onDismiss}
        />
      ))}

      {/* 3. Tactile Prism Stack (Top-Right) */}
      <div
        className={`pointer-events-none absolute z-20 flex flex-col items-end gap-2 ${
          isPreview ? 'top-2.5 right-3' : 'top-3 right-5'
        }`}
      >
        <AnimatePresence mode="popLayout">
          {stackItems.slice(-4).map((item) => (
            <StackItemNode
              key={item.id}
              item={item}
              interactiveActions={interactiveActions}
              onJumpTask={onJumpTask}
              onQuickApprove={onQuickApprove}
              onDismiss={onDismiss}
            />
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}

/**
 * Top-center Apple Dynamic Island live telemetry hub.
 * Rests as a compact breathing capsule when agents are running, and morphs open
 * via spring physics when approvals are pending or the user clicks to inspect.
 */
function DynamicIslandHub({
  onJumpTask,
  onInspectDiff,
  onQuickApprove,
  onQuickReject
}: {
  onJumpTask: (taskId: string) => void;
  onInspectDiff: (taskId: string) => void;
  onQuickApprove: (approvalId: string) => Promise<void>;
  onQuickReject: (approvalId: string) => Promise<void>;
}) {
  const { tasks, runsByTask, nodesByTask, approvals } = usePhasorStore();
  const { locale } = useI18n();
  const isZh = locale === 'zh';
  const [expanded, setExpanded] = useState(false);
  const [approvingId, setApprovingId] = useState<string | null>(null);

  const runningSessions = useMemo(() => {
    const out: Array<{
      taskId: string;
      title: string;
      agentId: string;
      isSubTopic: boolean;
      activeSubagents: SubagentWorkerState[];
    }> = [];
    for (const [taskId, runs] of Object.entries(runsByTask)) {
      const activeRun = runs.find((r) => r.status === 'running');
      if (!activeRun) continue;
      const task = tasks.find((t) => t.id === taskId);
      const taskNodes = (nodesByTask[taskId] ?? []).filter((n) => n.runId === activeRun.id);
      const activeSubagents = extractSubagentWorkers(taskNodes, false).filter(
        (w) => w.status === 'running'
      );
      out.push({
        taskId,
        title: task?.title ?? taskId,
        agentId: activeRun.agentId,
        isSubTopic: Boolean(task?.parentTaskId),
        activeSubagents
      });
    }
    return out;
  }, [runsByTask, nodesByTask, tasks]);

  const totalActiveSubagents = useMemo(
    () => runningSessions.reduce((acc, s) => acc + s.activeSubagents.length, 0),
    [runningSessions]
  );

  const urgentApproval = approvals[0] ?? null;
  const visible = runningSessions.length > 0 || Boolean(urgentApproval);

  useEffect(() => {
    if (!visible) setExpanded(false);
  }, [visible]);

  const showExpandedCard = expanded || Boolean(urgentApproval);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="phasor-dynamic-island"
          layout
          initial={{ opacity: 0, y: -14, scale: 0.86 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -12, scale: 0.88 }}
          transition={applePanelSpring}
          className="pointer-events-auto fixed top-[58px] left-1/2 z-40 hidden -translate-x-1/2 md:block"
        >
          <motion.div
            layout
            transition={applePanelSpring}
            className={`apple-dynamic-island overflow-hidden text-white ${
              showExpandedCard ? 'w-[360px] max-w-[92vw] rounded-[22px]' : 'rounded-full'
            }`}
          >
            {/* Compact Header Row */}
            <motion.button
              layout="position"
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="flex w-full items-center justify-between gap-2.5 px-3.5 py-1.5 text-left text-[11.5px]"
            >
              <div className="flex min-w-0 items-center gap-2">
                {urgentApproval ? (
                  <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-amber-400/20 text-amber-300">
                    <ShieldAlert className="h-3 w-3 animate-pulse" />
                  </span>
                ) : (
                  <span className="relative flex h-2 w-2 shrink-0">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-sky-400 opacity-70" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-sky-400" />
                  </span>
                )}

                {urgentApproval ? (
                  <span className="truncate font-medium text-amber-100">
                    {isZh
                      ? `${urgentApproval.agentId} 等待审批`
                      : `${urgentApproval.agentId} awaiting approval`}
                  </span>
                ) : (
                  <span className="truncate font-medium text-slate-100">
                    {totalActiveSubagents > 0
                      ? isZh
                        ? `${runningSessions.length} 个 Agent · ${totalActiveSubagents} 个子智能体运行中`
                        : `${runningSessions.length} Agent · ${totalActiveSubagents} Subagent${totalActiveSubagents > 1 ? 's' : ''} running`
                      : isZh
                        ? `${runningSessions.length} 个 Agent 运行中`
                        : `${runningSessions.length} Agent${runningSessions.length > 1 ? 's' : ''} running`}
                  </span>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {!urgentApproval &&
                  runningSessions.slice(0, 3).map((s) => (
                    <span
                      key={s.taskId}
                      className="flex h-4 w-4 items-center justify-center rounded-full bg-white/12"
                    >
                      <AgentBrandIcon agentId={s.agentId} size={10} />
                    </span>
                  ))}
                {approvals.length > 1 && (
                  <span className="rounded-full bg-amber-400/25 px-1.5 py-0 text-[10px] font-semibold text-amber-200">
                    +{approvals.length - 1}
                  </span>
                )}
                <ChevronDown
                  className={`h-3 w-3 text-slate-400 transition-transform duration-200 ${
                    showExpandedCard ? 'rotate-180' : ''
                  }`}
                />
              </div>
            </motion.button>

            {/* Expanded Action Body */}
            <AnimatePresence initial={false}>
              {showExpandedCard && (
                <motion.div
                  key="island-body"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={appleSpring}
                  className="overflow-hidden border-t border-white/10"
                >
                  {urgentApproval ? (
                    <div className="space-y-2.5 px-3.5 py-3 text-xs">
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-white">
                          {urgentApproval.title}
                        </div>
                        {urgentApproval.description && (
                          <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-slate-300">
                            {urgentApproval.description}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center justify-end gap-1.5">
                        <motion.button
                          whileTap={appleTap}
                          type="button"
                          onClick={() => onInspectDiff(urgentApproval.taskId)}
                          className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium text-slate-200 transition hover:bg-white/18"
                        >
                          <GitCompareArrows className="h-3 w-3" />
                          <span>{isZh ? '查看 Diff' : 'Diff'}</span>
                        </motion.button>
                        <motion.button
                          whileTap={appleTap}
                          type="button"
                          disabled={approvingId === urgentApproval.id}
                          onClick={() => {
                            setApprovingId(urgentApproval.id);
                            void onQuickReject(urgentApproval.id).finally(() =>
                              setApprovingId((cur) => (cur === urgentApproval.id ? null : cur))
                            );
                          }}
                          className="inline-flex items-center gap-1 rounded-full bg-rose-500/85 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-rose-500 disabled:opacity-50"
                        >
                          <X className="h-3 w-3" />
                          <span>{isZh ? '拒绝' : 'Reject'}</span>
                        </motion.button>
                        <motion.button
                          whileTap={appleTap}
                          type="button"
                          disabled={approvingId === urgentApproval.id}
                          onClick={() => {
                            setApprovingId(urgentApproval.id);
                            void onQuickApprove(urgentApproval.id).finally(() =>
                              setApprovingId((cur) => (cur === urgentApproval.id ? null : cur))
                            );
                          }}
                          className="inline-flex items-center gap-1 rounded-full bg-emerald-500 px-3 py-1 text-[11px] font-semibold text-white transition hover:bg-emerald-400 disabled:opacity-50"
                        >
                          <Check className="h-3 w-3" />
                          <span>{isZh ? '批准放行' : 'Approve'}</span>
                        </motion.button>
                      </div>
                    </div>
                  ) : (
                    <div className="max-h-56 space-y-1.5 overflow-y-auto px-2.5 py-2">
                      {runningSessions.map((item) => (
                        <div key={item.taskId} className="space-y-1">
                          <button
                            type="button"
                            onClick={() => {
                              onJumpTask(item.taskId);
                              setExpanded(false);
                            }}
                            className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-[11.5px] text-slate-200 transition hover:bg-white/10"
                          >
                            <span className="flex min-w-0 items-center gap-2">
                              <AgentBrandIcon agentId={item.agentId} size={13} />
                              <span className="truncate font-medium">{item.title}</span>
                              {item.isSubTopic && (
                                <span className="shrink-0 rounded bg-violet-500/25 px-1.5 py-0 text-[9.5px] font-semibold text-violet-200">
                                  {isZh ? '派发' : 'Dispatched'}
                                </span>
                              )}
                            </span>
                            <ArrowUpRight className="h-3 w-3 shrink-0 text-slate-400" />
                          </button>
                          {item.activeSubagents.length > 0 && (
                            <div className="flex flex-wrap gap-1 pl-7 pr-2 pb-0.5">
                              {item.activeSubagents.map((sa) => (
                                <span
                                  key={sa.id}
                                  className="inline-flex items-center gap-1 rounded-full bg-sky-500/20 px-2 py-0.5 text-[10px] text-sky-200 ring-1 ring-sky-400/30"
                                >
                                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-sky-400" />
                                  <span className="max-w-36 truncate">{sa.role}</span>
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function DanmakuOverlay() {
  const {
    danmakuItems,
    settings,
    dismissDanmaku,
    selectTask,
    setViewMode,
    viewMode,
    addTaskToCanvas,
    openTaskReviewInInspector,
    closeSettings,
    closeAuthModal
  } = usePhasorStore();

  const heightPct = settings.notifications.danmakuHeightPercent ?? 50;
  const interactive = settings.notifications.interactiveActions !== false;

  const handleJumpTask = (taskId: string) => {
    closeSettings();
    closeAuthModal();
    void selectTask(taskId);
    if (viewMode === 'canvas') {
      addTaskToCanvas(taskId, undefined, true);
    } else {
      setViewMode('chat');
    }
  };

  const handleInspectDiff = (taskId: string) => {
    closeSettings();
    closeAuthModal();
    void openTaskReviewInInspector(taskId);
  };

  const handleQuickApprove = async (approvalId: string) => {
    try {
      await api.resolveApproval(approvalId, { decision: 'allow_once' });
    } catch {
      // Ignore already-resolved approval errors
    }
  };

  const handleQuickReject = async (approvalId: string) => {
    try {
      await api.resolveApproval(approvalId, { decision: 'reject' });
    } catch {
      // Ignore already-resolved approval errors
    }
  };

  // Deduplicate approval banners: DynamicIslandHub already renders pending approvals at top-center
  const nonApprovalDanmaku = danmakuItems.filter((item) => !item.approvalId);

  return (
    <>
      <DynamicIslandHub
        onJumpTask={handleJumpTask}
        onInspectDiff={handleInspectDiff}
        onQuickApprove={handleQuickApprove}
        onQuickReject={handleQuickReject}
      />
      {nonApprovalDanmaku.length > 0 && (
        <OpticalPulseStage
          items={nonApprovalDanmaku}
          heightPercent={heightPct}
          interactiveActions={interactive}
          onJumpTask={handleJumpTask}
          onQuickApprove={(id) => void handleQuickApprove(id)}
          onDismiss={dismissDanmaku}
        />
      )}
    </>
  );
}
