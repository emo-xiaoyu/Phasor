import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { ArrowUpRight, Check, Flame, Sparkles, X, Zap } from 'lucide-react';
import { useRef, useState } from 'react';
import { api } from '../api';
import { useI18n } from '../i18n';
import { type DanmakuItem, type OpticalSkin, usePhasorStore } from '../store';
import { AgentBrandIcon } from './AgentBrandIcon';

gsap.registerPlugin(useGSAP);

const SPARK_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315];

function getOpticalSkinTheme(skin: OpticalSkin): {
  shell: string;
  badge: string;
  bar: string;
  text: string;
} {
  switch (skin) {
    case 'cyber':
      return {
        shell:
          'border-cyan-400/55 bg-slate-950/92 text-cyan-50 shadow-[0_10px_30px_-8px_rgba(34,211,238,0.45)] backdrop-blur-xl',
        badge: 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/40',
        bar: 'bg-gradient-to-r from-cyan-400 via-sky-400 to-violet-400',
        text: 'text-cyan-50'
      };
    case 'aurora':
      return {
        shell:
          'border-violet-300/75 bg-gradient-to-r from-sky-50/95 via-white/95 to-violet-50/95 text-slate-900 shadow-[0_12px_32px_-8px_rgba(124,58,237,0.28)] backdrop-blur-xl',
        badge: 'bg-gradient-to-r from-sky-500 to-violet-600 text-white',
        bar: 'bg-gradient-to-r from-sky-500 via-violet-500 to-emerald-400',
        text: 'text-slate-900'
      };
    case 'solar':
      return {
        shell:
          'border-amber-300/90 bg-gradient-to-r from-amber-50/96 via-orange-50/96 to-rose-50/96 text-amber-950 shadow-[0_14px_34px_-8px_rgba(245,158,11,0.34)] backdrop-blur-xl',
        badge: 'bg-gradient-to-r from-amber-500 to-orange-500 text-white',
        bar: 'bg-gradient-to-r from-amber-400 via-orange-500 to-rose-500',
        text: 'text-amber-950'
      };
    case 'prism':
    default:
      return {
        shell:
          'border-sky-200/90 bg-white/94 text-slate-900 shadow-[0_12px_30px_-8px_rgba(14,165,233,0.24)] backdrop-blur-xl ring-1 ring-slate-900/5',
        badge: 'bg-sky-50 text-sky-700 border border-sky-200/80',
        bar: 'bg-gradient-to-r from-sky-500 to-indigo-500',
        text: 'text-slate-800'
      };
  }
}

export function OpticalPulseCapsule({
  item,
  interactiveActions = false,
  showProgressBar = false,
  progressRef,
  onJumpTask,
  onQuickApprove,
  onDismiss
}: {
  item: DanmakuItem;
  interactiveActions?: boolean;
  showProgressBar?: boolean;
  progressRef?: React.RefObject<HTMLDivElement | null>;
  onJumpTask?: (taskId: string) => void;
  onQuickApprove?: (approvalId: string) => void;
  onDismiss?: (id: string) => void;
}) {
  const { locale } = useI18n();
  const isZh = locale === 'zh';
  const theme = getOpticalSkinTheme(item.skin);
  const sparkRef = useRef<SVGSVGElement>(null);
  const [approving, setApproving] = useState(false);

  useGSAP(
    () => {
      if (!sparkRef.current) return;
      if (item.skin !== 'solar' && item.kind !== 'milestone' && item.kind !== 'crit') return;
      const dots = sparkRef.current.querySelectorAll('.phasor-spark-dot');
      if (dots.length === 0) return;

      gsap.fromTo(
        dots,
        { x: 0, y: 0, scale: 0.4, autoAlpha: 1 },
        {
          x: (i: number) => Math.cos((SPARK_ANGLES[i % SPARK_ANGLES.length] * Math.PI) / 180) * 18,
          y: (i: number) => Math.sin((SPARK_ANGLES[i % SPARK_ANGLES.length] * Math.PI) / 180) * 18,
          scale: 0,
          autoAlpha: 0,
          duration: 0.72,
          ease: 'expo.out',
          stagger: 0.02
        }
      );
    },
    { scope: sparkRef }
  );

  const showSpark = item.skin === 'solar' || item.kind === 'milestone' || item.kind === 'crit';

  return (
    <div
      className={`group relative overflow-hidden rounded-2xl border px-3.5 py-2 text-xs transition-shadow ${theme.shell}`}
    >
      <div className="flex items-center gap-2.5">
        <div className="relative flex h-6 w-6 shrink-0 items-center justify-center rounded-xl bg-black/5">
          {showSpark && (
            <svg
              ref={sparkRef}
              viewBox="-24 -24 48 48"
              className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
            >
              {SPARK_ANGLES.map((deg) => (
                <circle
                  key={deg}
                  r="2.2"
                  className="phasor-spark-dot fill-amber-400"
                />
              ))}
            </svg>
          )}
          {item.agentId ? (
            <AgentBrandIcon agentId={item.agentId} size={14} />
          ) : item.kind === 'crit' ? (
            <Flame className="h-3.5 w-3.5 text-amber-500" />
          ) : item.kind === 'milestone' ? (
            <Sparkles className="h-3.5 w-3.5 text-sky-500" />
          ) : (
            <Zap className="h-3.5 w-3.5 text-violet-500" />
          )}
        </div>

        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${theme.badge}`}>
          {item.badge}
        </span>

        {item.skin === 'cyber' && (
          <svg
            viewBox="0 0 28 12"
            className="h-3 w-6 shrink-0 text-cyan-400/80"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
          >
            <path d="M1 6 Q 5 1, 9 6 T 17 6 T 25 6" strokeLinecap="round" />
          </svg>
        )}

        <span className={`max-w-[340px] truncate font-medium ${theme.text}`}>{item.text}</span>

        {item.metrics && (
          <span className="shrink-0 rounded-md bg-black/5 px-1.5 py-0.5 font-mono text-[10px] opacity-75">
            {item.metrics}
          </span>
        )}

        {interactiveActions && (
          <div className="flex shrink-0 items-center gap-1 pl-1">
            {item.approvalId && onQuickApprove && (
              <button
                type="button"
                disabled={approving}
                onClick={(e) => {
                  e.stopPropagation();
                  setApproving(true);
                  onQuickApprove(item.approvalId!);
                }}
                className="inline-flex items-center gap-0.5 rounded-lg bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white shadow-2xs transition hover:bg-emerald-500 disabled:opacity-50"
              >
                <Check className="h-2.5 w-2.5" />
                <span>{isZh ? '允许' : 'Allow'}</span>
              </button>
            )}
            {item.taskId && onJumpTask && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onJumpTask(item.taskId!);
                }}
                className="inline-flex items-center gap-0.5 rounded-lg border border-current/15 bg-white/60 px-2 py-0.5 text-[10px] font-semibold text-slate-700 transition hover:bg-white"
              >
                <span>{isZh ? '直达' : 'Open'}</span>
                <ArrowUpRight className="h-2.5 w-2.5" />
              </button>
            )}
            {onDismiss && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDismiss(item.id);
                }}
                className="rounded-md p-0.5 opacity-55 transition hover:bg-black/10 hover:opacity-100"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        )}
      </div>

      {showProgressBar && (
        <div className="pointer-events-none absolute right-0 bottom-0 left-0 h-[2px] bg-black/5">
          <div
            ref={progressRef}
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
  const elRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const tlRef = useRef<gsap.core.Timeline | null>(null);

  const { contextSafe } = useGSAP(
    () => {
      if (!elRef.current) return;
      const tl = gsap.timeline({
        onComplete: () => onDismiss(item.id)
      });
      tl.fromTo(
        elRef.current,
        { y: -22, scale: 0.88, autoAlpha: 0 },
        { y: 0, scale: 1, autoAlpha: 1, duration: 0.4, ease: 'back.out(1.45)' }
      );
      if (progressRef.current) {
        tl.fromTo(
          progressRef.current,
          { scaleX: 1 },
          { scaleX: 0, duration: 4.5, ease: 'none' },
          '-=0.1'
        );
      } else {
        tl.to({}, { duration: 4.5 });
      }
      tl.to(elRef.current, {
        y: -14,
        scale: 0.94,
        autoAlpha: 0,
        duration: 0.24,
        ease: 'power2.in'
      });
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

  return (
    <div
      ref={elRef}
      onMouseEnter={handleEnter}
      onMouseLeave={handleLeave}
      className="pointer-events-auto"
    >
      <OpticalPulseCapsule
        item={item}
        interactiveActions={interactiveActions}
        showProgressBar
        progressRef={progressRef}
        onJumpTask={onJumpTask}
        onQuickApprove={onQuickApprove}
        onDismiss={onDismiss}
      />
    </div>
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
      gsap.to(elRef.current, { scale: 1.03, duration: 0.2, ease: 'power2.out' });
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
  const elRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const tlRef = useRef<gsap.core.Timeline | null>(null);

  const { contextSafe } = useGSAP(
    () => {
      if (!elRef.current) return;
      const tl = gsap.timeline({
        onComplete: () => onDismiss(item.id)
      });
      tl.fromTo(
        elRef.current,
        { x: 36, scale: 0.94, autoAlpha: 0 },
        { x: 0, scale: 1, autoAlpha: 1, duration: 0.36, ease: 'expo.out' }
      );
      if (progressRef.current) {
        tl.fromTo(
          progressRef.current,
          { scaleX: 1 },
          { scaleX: 0, duration: 5.0, ease: 'none' },
          '-=0.1'
        );
      }
      tl.to(elRef.current, {
        x: 28,
        autoAlpha: 0,
        duration: 0.24,
        ease: 'power2.in'
      });
      tlRef.current = tl;
    },
    { dependencies: [item.id], scope: elRef }
  );

  const handleEnter = contextSafe(() => {
    tlRef.current?.pause();
  });

  const handleLeave = contextSafe(() => {
    tlRef.current?.resume();
  });

  return (
    <div
      ref={elRef}
      onMouseEnter={handleEnter}
      onMouseLeave={handleLeave}
      className="pointer-events-auto"
    >
      <OpticalPulseCapsule
        item={item}
        interactiveActions={interactiveActions}
        showProgressBar
        progressRef={progressRef}
        onJumpTask={onJumpTask}
        onQuickApprove={onQuickApprove}
        onDismiss={onDismiss}
      />
    </div>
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
      {islandItems.length > 0 && (
        <div
          className={`pointer-events-none absolute left-1/2 z-30 flex -translate-x-1/2 flex-col items-center gap-2 ${
            isPreview ? 'top-2.5' : 'top-3'
          }`}
        >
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
        </div>
      )}

      {/* 2. Parallax Optical Stream (Horizontal Lanes) */}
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
      {stackItems.length > 0 && (
        <div
          className={`pointer-events-none absolute z-20 flex flex-col items-end gap-2 ${
            isPreview ? 'top-2.5 right-3' : 'top-3 right-5'
          }`}
        >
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
        </div>
      )}
    </div>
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
    addTaskToCanvas
  } = usePhasorStore();

  if (danmakuItems.length === 0) return null;

  const heightPct = settings.notifications.danmakuHeightPercent ?? 50;
  const interactive = settings.notifications.interactiveActions !== false;

  const handleJumpTask = (taskId: string) => {
    void selectTask(taskId);
    if (viewMode === 'canvas') {
      addTaskToCanvas(taskId, undefined, true);
    } else {
      setViewMode('chat');
    }
  };

  const handleQuickApprove = (approvalId: string) => {
    void api.resolveApproval(approvalId, { decision: 'allow_once' });
  };

  return (
    <OpticalPulseStage
      items={danmakuItems}
      heightPercent={heightPct}
      interactiveActions={interactive}
      onJumpTask={handleJumpTask}
      onQuickApprove={handleQuickApprove}
      onDismiss={dismissDanmaku}
    />
  );
}
