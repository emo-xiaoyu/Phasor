import type { MultiCursorMode } from '@phasor/protocol';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import {
  type ActiveSubagentInput,
  type BrowserCursorRect,
  type BrowserCursorSignal,
  type BrowserSummonTarget,
  type CursorActor,
  deriveActiveCursors,
  extractRealRunActivity,
  extractStreamingPreviewActivity,
  getCursorChatPairs,
  getDemoRoleBadges,
  getStickyNoteSuggestions,
  type MultiCursorSurface,
  subscribeBrowserCursorSignals,
  subscribeBrowserSummonTarget
} from '../lib/multiCursorBus';
import { usePhasorStore } from '../store';
import { AgentBrandIcon } from './AgentBrandIcon';

interface CursorPose {
  x: number;
  y: number;
  durationMs: number;
  clicking: boolean;
  badge: string;
  highlightRect?: BrowserCursorRect | null;
}

interface ClickRipple {
  id: string;
  x: number;
  y: number;
  color: string;
}

interface StickyNoteItem {
  id: string;
  x: number;
  y: number;
  text: string;
  color: string;
  author: string;
}

interface ActiveChatBubble {
  id: string;
  actorId: string;
  text: string;
}

export interface MultiCursorOverlayProps {
  surface: MultiCursorSurface;
  /** Whether the underlying task / preview is currently active */
  active: boolean;
  /** Optional explicit overrides (used by Settings live demo) */
  forceEnabled?: boolean;
  modeOverride?: MultiCursorMode;
  opticalLinksOverride?: boolean;
  cursorChatOverride?: boolean;
  previewRedlinesOverride?: boolean;
  primaryAgentId?: string;
  primaryAgentLabel?: string;
  recentActionLabel?: string;
  activeSubagents?: ActiveSubagentInput[];
  /** Optional taskId & runId to pull 100% real live telemetry from EventNodes */
  taskId?: string | null;
  runId?: string | null;
  /** Optional streaming preview source code for live inline-preview telemetry */
  streamingCode?: string;
  /** Optional CSS selector to discover real DOM targets inside the host container */
  targetSelector?: string;
  className?: string;
}

function clamp(n: number, min: number, max: number): number {
  if (max <= min) return min;
  return Math.max(min, Math.min(max, n));
}

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]!;
}

/**
 * Generates realistic focal regions inside a preview viewport (header, hero, cards, controls, footer)
 * so swarm cursors move like real designers/engineers inspecting & editing the page.
 */
function pickFocalZonePoint(
  width: number,
  height: number,
  cursorIndex: number,
  surface: MultiCursorSurface
): { x: number; y: number; rect: BrowserCursorRect } {
  const padX = Math.min(36, width * 0.08);
  const padY = Math.min(32, height * 0.1);
  const usableW = Math.max(60, width - padX * 2);
  const usableH = Math.max(60, height - padY * 2);

  const zones =
    surface === 'inline-preview'
      ? [
          { rx: 0.08, ry: 0.1, rw: 0.42, rh: 0.22 },
          { rx: 0.54, ry: 0.12, rw: 0.38, rh: 0.24 },
          { rx: 0.1, ry: 0.42, rw: 0.45, rh: 0.36 },
          { rx: 0.58, ry: 0.46, rw: 0.34, rh: 0.34 },
          { rx: 0.24, ry: 0.72, rw: 0.52, rh: 0.18 }
        ]
      : [
          { rx: 0.05, ry: 0.06, rw: 0.55, rh: 0.14 },
          { rx: 0.64, ry: 0.06, rw: 0.3, rh: 0.14 },
          { rx: 0.06, ry: 0.26, rw: 0.44, rh: 0.32 },
          { rx: 0.54, ry: 0.26, rw: 0.4, rh: 0.3 },
          { rx: 0.08, ry: 0.64, rw: 0.38, rh: 0.24 },
          { rx: 0.52, ry: 0.64, rw: 0.4, rh: 0.24 }
        ];

  const zone = zones[(cursorIndex + Math.floor(Math.random() * zones.length)) % zones.length]!;
  const left = Math.round(padX + zone.rx * usableW + (Math.random() - 0.5) * 14);
  const top = Math.round(padY + zone.ry * usableH + (Math.random() - 0.5) * 12);
  const rw = Math.round(
    clamp(zone.rw * usableW * (0.75 + Math.random() * 0.28), 54, usableW * 0.6)
  );
  const rh = Math.round(clamp(zone.rh * usableH * (0.7 + Math.random() * 0.3), 26, usableH * 0.45));

  const x = clamp(
    Math.round(left + rw * (0.25 + Math.random() * 0.5)),
    18,
    Math.max(24, width - 24)
  );
  const y = clamp(
    Math.round(top + rh * (0.25 + Math.random() * 0.5)),
    18,
    Math.max(24, height - 24)
  );

  return {
    x,
    y,
    rect: {
      left: clamp(left, 6, Math.max(6, width - rw - 6)),
      top: clamp(top, 6, Math.max(6, height - rh - 6)),
      width: rw,
      height: rh
    }
  };
}

function measureDomTargets(
  container: HTMLElement,
  selector: string
): Array<{ x: number; y: number; rect: BrowserCursorRect }> {
  const cRect = container.getBoundingClientRect();
  if (cRect.width < 20 || cRect.height < 20) return [];
  const nodes = Array.from(container.querySelectorAll<HTMLElement>(selector));
  const results: Array<{ x: number; y: number; rect: BrowserCursorRect }> = [];

  for (const el of nodes) {
    if (results.length >= 24) break;
    const r = el.getBoundingClientRect();
    if (r.width < 12 || r.height < 10) continue;
    const relLeft = r.left - cRect.left;
    const relTop = r.top - cRect.top;
    if (relTop + r.height < 4 || relTop > cRect.height - 4) continue;
    if (relLeft + r.width < 4 || relLeft > cRect.width - 4) continue;

    const clampedLeft = clamp(relLeft, 4, Math.max(4, cRect.width - 20));
    const clampedTop = clamp(relTop, 4, Math.max(4, cRect.height - 20));
    const clampedW = clamp(r.width, 16, cRect.width - clampedLeft - 4);
    const clampedH = clamp(r.height, 14, cRect.height - clampedTop - 4);

    results.push({
      x: Math.round(clampedLeft + clampedW * (0.2 + Math.random() * 0.55)),
      y: Math.round(clampedTop + clampedH * (0.3 + Math.random() * 0.4)),
      rect: {
        left: Math.round(clampedLeft),
        top: Math.round(clampedTop),
        width: Math.round(clampedW),
        height: Math.round(clampedH)
      }
    });
  }

  return results;
}

function CursorArrowSvg({ color }: { color: string }) {
  return (
    <svg
      width="18"
      height="20"
      viewBox="0 0 18 20"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{ filter: 'drop-shadow(0 2px 4px rgba(15, 23, 42, 0.26))' }}
    >
      <path
        d="M2.2 1.6L15.8 9.2L9.5 10.9L6.4 17.6L2.2 1.6Z"
        fill={color}
        stroke="#FFFFFF"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function MultiCursorOverlay({
  surface,
  active,
  forceEnabled = false,
  modeOverride,
  opticalLinksOverride,
  cursorChatOverride,
  previewRedlinesOverride,
  primaryAgentId,
  primaryAgentLabel,
  recentActionLabel,
  activeSubagents,
  taskId,
  runId,
  streamingCode,
  targetSelector,
  className = ''
}: MultiCursorOverlayProps) {
  const settings = usePhasorStore((s) => s.settings);
  const { locale } = useI18n();
  const cfg = settings.general.multiCursorStage ?? {
    enabled: false,
    mode: 'swarm' as const,
    showInProcess: true,
    showInBrowserPreview: true,
    showInInlinePreview: true,
    opticalLinksAndNotes: false,
    cursorChatBubbles: false,
    previewRedlines: false
  };

  const surfaceAllowed =
    forceEnabled ||
    (cfg.enabled &&
      ((surface === 'process' && cfg.showInProcess) ||
        (surface === 'browser' && cfg.showInBrowserPreview) ||
        (surface === 'inline-preview' && cfg.showInInlinePreview) ||
        surface === 'demo'));

  const mode: MultiCursorMode = modeOverride ?? cfg.mode ?? 'swarm';
  const showOpticalLinksAndNotes = opticalLinksOverride ?? cfg.opticalLinksAndNotes;
  const showCursorChat = cursorChatOverride ?? cfg.cursorChatBubbles;
  const showRedlines =
    (previewRedlinesOverride ?? cfg.previewRedlines) &&
    (surface === 'browser' || surface === 'inline-preview');

  const [recentBrowserSignal, setRecentBrowserSignal] = useState<BrowserCursorSignal | null>(null);
  const [summonTarget, setSummonTarget] = useState<BrowserSummonTarget | null>(null);

  useEffect(() => {
    if (!surfaceAllowed || surface !== 'browser') return;
    let clearTimer: ReturnType<typeof setTimeout> | null = null;
    const unsub = subscribeBrowserCursorSignals((sig) => {
      if (taskId && sig.taskId && sig.taskId !== taskId) return;
      setRecentBrowserSignal(sig);
      if (clearTimer) clearTimeout(clearTimer);
      clearTimer = setTimeout(() => setRecentBrowserSignal(null), 5000);
    });
    return () => {
      unsub();
      if (clearTimer) clearTimeout(clearTimer);
    };
  }, [surfaceAllowed, surface, taskId]);

  useEffect(() => {
    if (surface !== 'browser') return;
    const unsub = subscribeBrowserSummonTarget((target) => {
      if (target && taskId && target.taskId && target.taskId !== taskId) return;
      setSummonTarget(target);
    });
    return unsub;
  }, [surface, taskId]);

  const taskNodes = usePhasorStore((s) => (taskId ? s.nodesByTask[taskId] : undefined));

  const realTelemetry = useMemo(() => {
    if (surface === 'demo') {
      return {
        currentAction: null,
        recentActions: [] as string[],
        realNotes: [] as string[],
        realThoughts: [] as string[],
        hasBrowserActivity: false
      };
    }
    if (surface === 'inline-preview' && streamingCode !== undefined) {
      const streamStats = extractStreamingPreviewActivity(streamingCode, locale);
      return {
        currentAction: streamStats.currentAction,
        recentActions: streamStats.recentActions,
        realNotes: streamStats.realNotes,
        realThoughts: [] as string[],
        hasBrowserActivity: false
      };
    }
    return extractRealRunActivity(taskNodes, runId, locale);
  }, [surface, streamingCode, taskNodes, runId, locale]);

  const shouldRender =
    (surfaceAllowed || Boolean(summonTarget)) &&
    (active || Boolean(recentBrowserSignal) || Boolean(summonTarget));

  const actors: CursorActor[] = useMemo(() => {
    if (!shouldRender) return [];
    return deriveActiveCursors({
      surface,
      mode: summonTarget ? 'swarm' : mode,
      locale,
      primaryAgentId,
      primaryAgentLabel,
      recentActionLabel:
        summonTarget?.note ||
        recentBrowserSignal?.label ||
        realTelemetry.currentAction ||
        recentActionLabel,
      realActionLabels: realTelemetry.recentActions,
      activeSubagents
    });
  }, [
    shouldRender,
    surface,
    mode,
    summonTarget,
    locale,
    primaryAgentId,
    primaryAgentLabel,
    recentActionLabel,
    recentBrowserSignal?.label,
    realTelemetry.currentAction,
    realTelemetry.recentActions,
    activeSubagents
  ]);

  const containerRef = useRef<HTMLDivElement>(null);
  const [containerSize, setContainerSize] = useState({ width: 420, height: 260 });
  const [poses, setPoses] = useState<Record<string, CursorPose>>({});
  const [ripples, setRipples] = useState<ClickRipple[]>([]);
  const [stickyNote, setStickyNote] = useState<StickyNoteItem | null>(null);
  const [chatBubble, setChatBubble] = useState<ActiveChatBubble | null>(null);

  useEffect(() => {
    if (!shouldRender) return;
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setContainerSize({ width: rect.width, height: rect.height });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [shouldRender]);

  const pushRipple = (x: number, y: number, color: string) => {
    const id = `rpl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setRipples((prev) => [...prev.slice(-10), { id, x, y, color }]);
    setTimeout(() => {
      setRipples((prev) => prev.filter((item) => item.id !== id));
    }, 680);
  };

  // Snap primary/browser cursor immediately when a real BrowserCursorSignal arrives
  useEffect(() => {
    if (!shouldRender || surface !== 'browser' || !recentBrowserSignal) return;
    const primary = actors[0];
    if (!primary) return;
    const w = containerSize.width;
    const h = containerSize.height;
    const targetX =
      typeof recentBrowserSignal.x === 'number'
        ? clamp(recentBrowserSignal.x, 16, Math.max(20, w - 20))
        : Math.round(w * 0.5);
    const targetY =
      typeof recentBrowserSignal.y === 'number'
        ? clamp(recentBrowserSignal.y, 16, Math.max(20, h - 20))
        : Math.round(h * 0.45);

    setPoses((prev) => ({
      ...prev,
      [primary.id]: {
        x: targetX,
        y: targetY,
        durationMs: 420,
        clicking:
          recentBrowserSignal.action === 'click' ||
          recentBrowserSignal.action === 'type' ||
          recentBrowserSignal.action === 'select',
        badge: recentBrowserSignal.label || primary.badge,
        highlightRect: recentBrowserSignal.rect ?? null
      }
    }));

    if (
      recentBrowserSignal.action === 'click' ||
      recentBrowserSignal.action === 'type' ||
      recentBrowserSignal.action === 'inspect'
    ) {
      pushRipple(targetX, targetY, primary.color);
    }
  }, [
    recentBrowserSignal,
    shouldRender,
    surface,
    actors,
    containerSize.width,
    containerSize.height
  ]);

  // Phase 1 (#7): Live Cursor Micro-Chat / Real Thought bubble (budget: strictly 1 active bubble at a time)
  useEffect(() => {
    if (!shouldRender || !showCursorChat || actors.length === 0) {
      setChatBubble(null);
      return;
    }

    // On real surfaces, ONLY show real thought snippets from the live run (never synthetic chat!)
    if (surface !== 'demo') {
      if (realTelemetry.realThoughts.length === 0) {
        setChatBubble(null);
        return;
      }
      const primary = actors[0]!;
      const latestThought = realTelemetry.realThoughts[0]!;
      setChatBubble({
        id: `thought-${latestThought.slice(0, 12)}`,
        actorId: primary.id,
        text: latestThought
      });
      const timer = setTimeout(() => setChatBubble(null), 3200);
      return () => clearTimeout(timer);
    }

    if (actors.length < 2) return;
    const pairs = getCursorChatPairs(surface, locale);
    if (pairs.length === 0) return;
    let cancelled = false;
    let pairIdx = 0;
    const timers: Array<ReturnType<typeof setTimeout>> = [];

    const runExchange = () => {
      if (cancelled) return;
      const [lineA, lineB] = pairs[pairIdx % pairs.length]!;
      pairIdx += 1;
      const actorA = actors[pairIdx % actors.length]!;
      const actorB = actors[(pairIdx + 1) % actors.length]!;

      setChatBubble({ id: `chat-a-${Date.now()}`, actorId: actorA.id, text: lineA });

      const tReply = setTimeout(() => {
        if (cancelled) return;
        setChatBubble({ id: `chat-b-${Date.now()}`, actorId: actorB.id, text: lineB });
      }, 1700);
      timers.push(tReply);

      const tClear = setTimeout(() => {
        if (cancelled) return;
        setChatBubble(null);
      }, 3600);
      timers.push(tClear);
    };

    const startTimer = setTimeout(() => {
      runExchange();
      const iv = setInterval(runExchange, 5400);
      timers.push(iv as unknown as ReturnType<typeof setTimeout>);
    }, 900);
    timers.push(startTimer);

    return () => {
      cancelled = true;
      for (const t of timers) clearTimeout(t);
      setChatBubble(null);
    };
  }, [shouldRender, showCursorChat, actors, surface, locale, realTelemetry.realThoughts]);

  // Organic multi-cursor choreography loop (plus summonTarget convergence!)
  useEffect(() => {
    if (!shouldRender || actors.length === 0) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const timers: Array<ReturnType<typeof setTimeout>> = [];
    const intervals: Array<ReturnType<typeof setInterval>> = [];
    let cancelled = false;

    const moveActor = (actor: CursorActor, index: number, isInitial: boolean) => {
      if (cancelled) return;
      const el = containerRef.current;
      const hostEl = el?.parentElement ?? el;
      const w = el?.clientWidth || containerSize.width || 420;
      const h = el?.clientHeight || containerSize.height || 240;
      if (w < 30 || h < 24) return;

      let nextX = Math.round(w * (0.18 + ((index * 0.21) % 0.64)));
      let nextY = Math.round(h * (0.2 + ((index * 0.19) % 0.6)));
      let highlightRect: BrowserCursorRect | null = null;

      if (summonTarget && surface === 'browser') {
        // Converge all cursors around the user's circled markup!
        const angle = (index / Math.max(1, actors.length)) * Math.PI * 2 + Math.random() * 0.6;
        const rx = Math.max(24, summonTarget.width * 0.45);
        const ry = Math.max(20, summonTarget.height * 0.45);
        nextX = clamp(
          Math.round(summonTarget.x + Math.cos(angle) * rx * (0.55 + Math.random() * 0.45)),
          18,
          Math.max(24, w - 24)
        );
        nextY = clamp(
          Math.round(summonTarget.y + Math.sin(angle) * ry * (0.55 + Math.random() * 0.45)),
          18,
          Math.max(24, h - 24)
        );
        highlightRect =
          index === 0
            ? {
                left: Math.round(summonTarget.x - summonTarget.width / 2),
                top: Math.round(summonTarget.y - summonTarget.height / 2),
                width: Math.round(summonTarget.width),
                height: Math.round(summonTarget.height)
              }
            : null;
      } else if (hostEl && (surface === 'process' || surface === 'demo')) {
        const selector =
          targetSelector || '[data-cursor-target], button, [role="button"], .trace-step-card, li';
        const targets = measureDomTargets(hostEl, selector);
        if (targets.length > 0) {
          const picked =
            targets[(index + Math.floor(Math.random() * targets.length)) % targets.length]!;
          nextX = picked.x;
          nextY = picked.y;
          highlightRect = picked.rect;
        } else {
          const pt = pickFocalZonePoint(w, h, index, surface);
          nextX = pt.x;
          nextY = pt.y;
          highlightRect = pt.rect;
        }
      } else {
        const pt = pickFocalZonePoint(w, h, index, surface);
        nextX = pt.x;
        nextY = pt.y;
        highlightRect = pt.rect;
      }

      const nextBadge =
        actor.isReal || surface !== 'demo'
          ? actor.badge
          : pickRandom(getDemoRoleBadges(actor.role, surface, locale));
      const durationMs = prefersReduced
        ? 260
        : isInitial
          ? 380 + index * 90
          : 540 + Math.round(Math.random() * 420);

      setPoses((prev) => ({
        ...prev,
        [actor.id]: {
          x: nextX,
          y: nextY,
          durationMs,
          clicking: false,
          badge: nextBadge,
          highlightRect
        }
      }));

      if (!isInitial && !prefersReduced && Math.random() < 0.72) {
        const clickDelay = Math.max(260, durationMs - 60);
        const t1 = setTimeout(() => {
          if (cancelled) return;
          setPoses((prev) => {
            const cur = prev[actor.id];
            if (!cur) return prev;
            return { ...prev, [actor.id]: { ...cur, clicking: true } };
          });
          pushRipple(nextX, nextY, actor.color);

          // Phase 1 (#1): Ephemeral sticky note on click — real tool/stream results only on live surfaces
          const notePool =
            surface === 'demo'
              ? getStickyNoteSuggestions(surface, locale)
              : realTelemetry.realNotes;
          if (
            showOpticalLinksAndNotes &&
            notePool.length > 0 &&
            index <= 1 &&
            Math.random() < 0.55
          ) {
            const noteText = pickRandom(notePool);
            const noteId = `note-${Date.now()}`;
            setStickyNote({
              id: noteId,
              x: clamp(nextX + 12, 12, Math.max(16, w - 135)),
              y: clamp(nextY - 36, 10, Math.max(16, h - 38)),
              text: noteText,
              color: actor.color,
              author: actor.name
            });
            const tNote = setTimeout(() => {
              if (!cancelled) {
                setStickyNote((cur) => (cur?.id === noteId ? null : cur));
              }
            }, 2400);
            timers.push(tNote);
          }

          const t2 = setTimeout(() => {
            if (cancelled) return;
            setPoses((prev) => {
              const cur = prev[actor.id];
              if (!cur) return prev;
              return { ...prev, [actor.id]: { ...cur, clicking: false } };
            });
          }, 170);
          timers.push(t2);
        }, clickDelay);
        timers.push(t1);
      }
    };

    actors.forEach((actor, idx) => {
      const initTimer = setTimeout(() => {
        moveActor(actor, idx, true);
        const cadenceMs =
          (prefersReduced ? 2600 : summonTarget ? 950 : 1250) +
          idx * 310 +
          Math.round(Math.random() * 480);
        const iv = setInterval(() => moveActor(actor, idx, false), cadenceMs);
        intervals.push(iv);
      }, idx * 140);
      timers.push(initTimer);
    });

    return () => {
      cancelled = true;
      for (const t of timers) clearTimeout(t);
      for (const iv of intervals) clearInterval(iv);
    };
  }, [
    shouldRender,
    actors,
    surface,
    locale,
    targetSelector,
    summonTarget,
    showOpticalLinksAndNotes,
    realTelemetry.realNotes,
    containerSize.width,
    containerSize.height
  ]);

  if (!shouldRender || actors.length === 0) {
    return null;
  }

  // Pick 1 focused actor for #8 Optical Design Redlines (visual budget: 1 redline frame at a time)
  const redlineActor = showRedlines ? (actors[1] ?? actors[0]) : null;
  const redlineRect = redlineActor ? poses[redlineActor.id]?.highlightRect : null;

  // Build #1 Optical Collaboration Bezier links between primary cursor and up to 2 peers
  const primaryPose = actors[0] ? poses[actors[0].id] : null;
  const opticalLinks =
    showOpticalLinksAndNotes && primaryPose
      ? actors
          .slice(1, 3)
          .map((peer) => {
            const p = poses[peer.id];
            if (!p) return null;
            const mx = Math.round((primaryPose.x + p.x) / 2);
            const my = Math.round(Math.min(primaryPose.y, p.y) - 24);
            return {
              id: `link-${peer.id}`,
              d: `M ${primaryPose.x} ${primaryPose.y} Q ${mx} ${my} ${p.x} ${p.y}`,
              color: peer.color
            };
          })
          .filter((item): item is NonNullable<typeof item> => Boolean(item))
      : [];

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 z-30 overflow-hidden select-none ${className}`}
    >
      {/* Phase 1 (#1): Optical collaboration bezier links with animated light pulse */}
      {opticalLinks.length > 0 && (
        <svg className="absolute inset-0 h-full w-full overflow-visible">
          {opticalLinks.map((lnk) => (
            <g key={lnk.id}>
              <path
                d={lnk.d}
                fill="none"
                stroke={lnk.color}
                strokeOpacity="0.34"
                strokeWidth="1.35"
                strokeDasharray="4 4"
              />
              <circle r="3" fill={lnk.color} opacity="0.9">
                <animateMotion dur="1.6s" repeatCount="indefinite" path={lnk.d} />
              </circle>
            </g>
          ))}
        </svg>
      )}

      {/* Subtle Figma-style target highlight frames */}
      {actors.map((actor) => {
        const pose = poses[actor.id];
        if (!pose?.highlightRect) return null;
        const r = pose.highlightRect;
        return (
          <div
            key={`hl-${actor.id}`}
            style={{
              transform: `translate3d(${r.left}px, ${r.top}px, 0)`,
              width: `${r.width}px`,
              height: `${r.height}px`,
              borderColor: `${actor.color}70`,
              backgroundColor: `${actor.color}0D`,
              transition: `transform ${pose.durationMs}ms cubic-bezier(0.22, 1, 0.36, 1), width 320ms ease, height 320ms ease, opacity 260ms ease`
            }}
            className="absolute top-0 left-0 rounded-lg border border-dashed will-change-transform"
          >
            <span
              style={{ backgroundColor: actor.color }}
              className="absolute -top-1 -left-1 h-1.5 w-1.5 rounded-[2px] ring-1 ring-white"
            />
            <span
              style={{ backgroundColor: actor.color }}
              className="absolute -top-1 -right-1 h-1.5 w-1.5 rounded-[2px] ring-1 ring-white"
            />
            <span
              style={{ backgroundColor: actor.color }}
              className="absolute -bottom-1 -left-1 h-1.5 w-1.5 rounded-[2px] ring-1 ring-white"
            />
            <span
              style={{ backgroundColor: actor.color }}
              className="absolute -right-1 -bottom-1 h-1.5 w-1.5 rounded-[2px] ring-1 ring-white"
            />
          </div>
        );
      })}

      {/* Phase 1 (#8): Optical Design Redlines (precision rulers + WxH + color chip) */}
      {redlineRect && redlineActor && (
        <div className="absolute inset-0">
          {/* Top vertical ruler to container edge */}
          {redlineRect.top > 12 && (
            <div
              style={{
                left: Math.round(redlineRect.left + redlineRect.width / 2),
                top: 0,
                height: redlineRect.top
              }}
              className="absolute w-px bg-rose-500/75"
            >
              <span className="absolute top-1/2 left-1.5 -translate-y-1/2 rounded bg-rose-500 px-1 py-px font-mono text-[9px] font-semibold text-white shadow-2xs">
                {redlineRect.top}px
              </span>
            </div>
          )}
          {/* Left horizontal ruler to container edge */}
          {redlineRect.left > 14 && (
            <div
              style={{
                left: 0,
                top: Math.round(redlineRect.top + redlineRect.height / 2),
                width: redlineRect.left
              }}
              className="absolute h-px bg-rose-500/75"
            >
              <span className="absolute -top-3.5 left-1/2 -translate-x-1/2 rounded bg-rose-500 px-1 py-px font-mono text-[9px] font-semibold text-white shadow-2xs">
                {redlineRect.left}px
              </span>
            </div>
          )}
          {/* Bottom W x H dimension badge */}
          <div
            style={{
              left: clamp(
                Math.round(redlineRect.left + redlineRect.width / 2 - 28),
                6,
                Math.max(10, containerSize.width - 76)
              ),
              top: clamp(
                redlineRect.top + redlineRect.height + 4,
                6,
                Math.max(10, containerSize.height - 20)
              )
            }}
            className="absolute flex items-center gap-1 rounded bg-rose-500 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-white shadow-xs"
          >
            <span>
              {redlineRect.width} × {redlineRect.height}
            </span>
          </div>
          {/* Color swatch chip */}
          <div
            style={{
              left: clamp(
                redlineRect.left + redlineRect.width - 54,
                6,
                Math.max(10, containerSize.width - 68)
              ),
              top: clamp(redlineRect.top - 18, 4, Math.max(10, containerSize.height - 20))
            }}
            className="absolute flex items-center gap-1 rounded-full border border-slate-200/90 bg-white/95 px-1.5 py-0.5 font-mono text-[8.5px] font-semibold text-slate-700 shadow-2xs"
          >
            <span
              style={{ backgroundColor: redlineActor.color }}
              className="h-2 w-2 rounded-full ring-1 ring-black/10"
            />
            <span>{redlineActor.color}</span>
          </div>
        </div>
      )}

      {/* Phase 1 (#1): Ephemeral Figma-style sticky note */}
      <AnimatePresence>
        {stickyNote && (
          <motion.div
            key={stickyNote.id}
            initial={{ opacity: 0, y: 6, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.94 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            style={{ left: stickyNote.x, top: stickyNote.y }}
            className="absolute max-w-[140px] rounded-lg border border-amber-200/90 bg-amber-50/95 px-2 py-1 text-[9.5px] leading-snug text-amber-950 shadow-sm backdrop-blur-xs"
          >
            <div className="flex items-center gap-1 font-semibold">
              <span
                style={{ backgroundColor: stickyNote.color }}
                className="h-1.5 w-1.5 rounded-full"
              />
              <span>{stickyNote.author}</span>
            </div>
            <div className="mt-0.5 text-amber-900/90">{stickyNote.text}</div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Click ripples */}
      <AnimatePresence>
        {ripples.map((r) => (
          <motion.span
            key={r.id}
            initial={{ opacity: 0.72, scale: 0.25 }}
            animate={{ opacity: 0, scale: 2.15 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.62, ease: [0.22, 1, 0.36, 1] }}
            style={{
              left: r.x - 12,
              top: r.y - 12,
              borderColor: r.color,
              backgroundColor: `${r.color}22`
            }}
            className="absolute h-6 w-6 rounded-full border-2"
          />
        ))}
      </AnimatePresence>

      {/* Floating multiplayer cursors */}
      {actors.map((actor) => {
        const pose = poses[actor.id];
        if (!pose) return null;
        const flipLeft = pose.x > containerSize.width - 155;
        const activeChat = chatBubble?.actorId === actor.id ? chatBubble : null;
        return (
          <div
            key={actor.id}
            style={{
              transform: `translate3d(${pose.x}px, ${pose.y}px, 0)`,
              transition: `transform ${pose.durationMs}ms cubic-bezier(0.22, 1, 0.36, 1)`
            }}
            className="absolute top-0 left-0 will-change-transform"
          >
            <div
              style={{
                transform: pose.clicking ? 'scale(0.86) rotate(-5deg)' : 'scale(1) rotate(0deg)',
                transition: 'transform 130ms cubic-bezier(0.22, 1, 0.36, 1)'
              }}
              className="relative"
            >
              {/* Phase 1 (#7): Figma Cursor Micro-Chat bubble */}
              <AnimatePresence>
                {activeChat && (
                  <motion.div
                    key={activeChat.id}
                    initial={{ opacity: 0, y: 4, scale: 0.9 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -3, scale: 0.92 }}
                    transition={{ duration: 0.2 }}
                    style={{ borderColor: `${actor.color}55` }}
                    className={`absolute -top-7 max-w-[165px] truncate rounded-full border bg-white/95 px-2.5 py-0.5 text-[10px] font-medium text-slate-800 shadow-sm backdrop-blur-xs ${
                      flipLeft ? 'right-1' : 'left-2'
                    }`}
                  >
                    {activeChat.text}
                  </motion.div>
                )}
              </AnimatePresence>

              <CursorArrowSvg color={actor.color} />

              {/* Actor pill tag */}
              <div
                style={{
                  backgroundColor: actor.color,
                  boxShadow: `0 4px 14px -2px ${actor.color}55, 0 1px 2px rgba(15, 23, 42, 0.16)`
                }}
                className={`absolute top-4 flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] leading-tight font-semibold whitespace-nowrap text-white ring-1 ring-white/80 ${
                  flipLeft ? 'right-2' : 'left-3'
                }`}
              >
                {actor.agentId ? (
                  <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full bg-white/95 p-0.5">
                    <AgentBrandIcon agentId={actor.agentId} size={10} />
                  </span>
                ) : (
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-white/90" />
                )}
                <span>{actor.name}</span>
                {actor.badge && (
                  <span className="max-w-[110px] truncate font-normal text-white/88">
                    · {actor.badge}
                  </span>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Compact interactive live preview stage rendered inside Settings -> Experimental Lab
 * so users can immediately experience Phase 1 (cursors, links/notes, cursor chat, redlines).
 */
export function MultiCursorDemoStage({
  mode,
  enabled,
  opticalLinksAndNotes = false,
  cursorChatBubbles = false,
  previewRedlines = false
}: {
  mode: MultiCursorMode;
  enabled: boolean;
  opticalLinksAndNotes?: boolean;
  cursorChatBubbles?: boolean;
  previewRedlines?: boolean;
}) {
  const { locale } = useI18n();
  const isZh = locale === 'zh';

  return (
    <div className="relative overflow-hidden rounded-xl border border-slate-200/90 bg-gradient-to-br from-slate-50 via-white to-sky-50/40 p-3">
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {/* Left mini-pane: Intermediate Process */}
        <div className="relative rounded-xl border border-slate-200/80 bg-white/95 p-2.5 shadow-2xs">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
              {isZh ? '中间执行过程' : 'Execution Process'}
            </span>
            <span className="rounded-full bg-sky-50 px-1.5 py-0.5 text-[9px] font-semibold text-sky-600">
              {isZh ? '实时协同' : 'Live'}
            </span>
          </div>
          <div className="space-y-1.5">
            <div
              data-cursor-target="true"
              className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/80 px-2 py-1.5 text-[10.5px] text-slate-700"
            >
              <span>{isZh ? '思考并拆解页面结构' : 'Plan layout & components'}</span>
              <span className="font-mono text-[9px] text-violet-600">0.8s</span>
            </div>
            <div
              data-cursor-target="true"
              className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/80 px-2 py-1.5 text-[10.5px] text-slate-700"
            >
              <span>{isZh ? '编辑 HeroSection.tsx' : 'Edit HeroSection.tsx'}</span>
              <span className="font-mono text-[9px] text-emerald-600">+42 -8</span>
            </div>
            <div
              data-cursor-target="true"
              className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/80 px-2 py-1.5 text-[10.5px] text-slate-700"
            >
              <span>{isZh ? '检查预览页交互与样式' : 'Inspect preview UI & style'}</span>
              <span className="font-mono text-[9px] text-sky-600">browser</span>
            </div>
          </div>
          <MultiCursorOverlay
            surface="demo"
            active={enabled}
            forceEnabled={enabled}
            modeOverride={mode}
            opticalLinksOverride={opticalLinksAndNotes}
            cursorChatOverride={cursorChatBubbles}
            previewRedlinesOverride={false}
            primaryAgentId="antigravity"
            recentActionLabel={isZh ? '编排任务中' : 'Orchestrating'}
            targetSelector="[data-cursor-target]"
          />
        </div>

        {/* Right mini-pane: Live Preview Page */}
        <div className="relative rounded-xl border border-slate-200/80 bg-white/95 p-2.5 shadow-2xs">
          <div className="mb-2 flex items-center gap-1.5 border-b border-slate-100 pb-1.5">
            <span className="h-2 w-2 rounded-full bg-rose-300" />
            <span className="h-2 w-2 rounded-full bg-amber-300" />
            <span className="h-2 w-2 rounded-full bg-emerald-300" />
            <span className="ml-1 truncate rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[9px] text-slate-500">
              localhost:5173/preview
            </span>
          </div>
          <div className="space-y-2">
            <div className="h-7 rounded-lg bg-gradient-to-r from-sky-100/80 via-indigo-100/70 to-violet-100/70 p-1.5">
              <div className="h-2 w-20 rounded bg-white/80" />
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <div className="h-11 rounded-lg border border-slate-100 bg-slate-50/80 p-1.5">
                <div className="h-1.5 w-10 rounded bg-slate-200" />
                <div className="mt-1.5 h-3 w-full rounded bg-sky-100/70" />
              </div>
              <div className="h-11 rounded-lg border border-slate-100 bg-slate-50/80 p-1.5">
                <div className="h-1.5 w-12 rounded bg-slate-200" />
                <div className="mt-1.5 h-3 w-full rounded bg-emerald-100/70" />
              </div>
            </div>
          </div>
          <MultiCursorOverlay
            surface="inline-preview"
            active={enabled}
            forceEnabled={enabled}
            modeOverride={mode}
            opticalLinksOverride={opticalLinksAndNotes}
            cursorChatOverride={cursorChatBubbles}
            previewRedlinesOverride={previewRedlines}
            primaryAgentId="claude"
            recentActionLabel={isZh ? '校准预览页' : 'Polishing UI'}
          />
        </div>
      </div>

      {!enabled && (
        <div className="mt-2 text-center text-[10.5px] text-slate-400">
          {isZh
            ? '开启上方开关后，此处将实时演示多鼠标 2.0（含连线、便签、群聊与像素红线）'
            : 'Enable the toggle above to preview Multi-Cursor 2.0 (links, notes, chat & redlines) live'}
        </div>
      )}
    </div>
  );
}
