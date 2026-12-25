import type { MiniHudSettings } from '@phasor/protocol';
import { GripHorizontal, GripVertical, Layers } from 'lucide-react';
import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState
} from 'react';
import { useI18n } from '../../i18n';
import { LivingAgentBot, useCursorEyeOffset } from './LivingAgentBot';
import type { MiniHudAgentSnapshot, MiniHudCollabScene } from './living-bot-meta';

export interface MiniHudSurfaceProps {
  snapshots: MiniHudAgentSnapshot[];
  settings: MiniHudSettings;
  collabScene?: MiniHudCollabScene;
  dark: boolean;
  selectedAgentId: string | null;
  panelOpen?: boolean;
  onSelectAgent: (agentId: string) => void;
  onToggleOverview?: () => void;
  onOpenMainWindow?: () => void;
  onDragHandlePointerDown?: (e: ReactPointerEvent<HTMLElement>) => void;
  previewMode?: boolean;
}

function QuotaMiniRing({
  usedPercent,
  accent,
  size,
  dark
}: {
  usedPercent: number | null;
  accent: string;
  size: number;
  dark: boolean;
}) {
  if (usedPercent === null) return null;
  const remaining = Math.max(0, Math.min(100, 100 - usedPercent));
  const r = size / 2 - 2;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - remaining / 100);
  const stroke = usedPercent >= 85 ? '#EF4444' : usedPercent >= 65 ? '#F59E0B' : accent;
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      className="pointer-events-none absolute inset-0 -rotate-90"
      aria-hidden="true"
    >
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={dark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.08)'}
        strokeWidth={1.6}
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={stroke}
        strokeWidth={1.85}
        strokeDasharray={c}
        strokeDashoffset={offset}
        strokeLinecap="round"
      />
    </svg>
  );
}

function MoodStatusDot({ mood }: { mood: MiniHudAgentSnapshot['mood'] }) {
  const color =
    mood === 'approval'
      ? 'bg-amber-500 animate-pulse'
      : mood === 'error'
        ? 'bg-rose-500'
        : mood === 'working'
          ? 'bg-sky-500 animate-pulse'
          : mood === 'thinking'
            ? 'bg-violet-500 animate-pulse'
            : mood === 'done'
              ? 'bg-emerald-500'
              : 'bg-slate-400/50';
  return <span className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${color}`} />;
}

export function isFlushEdgeForm(formFactor: MiniHudSettings['formFactor']): boolean {
  return formFactor === 'magnetic-dial';
}

const CHATROOM_REACTIONS = ['👀', '👍', '💡', '✨'] as const;

export function MiniHudSurface({
  snapshots,
  settings,
  collabScene,
  dark,
  selectedAgentId,
  panelOpen = false,
  onSelectAgent,
  onToggleOverview,
  onOpenMainWindow,
  onDragHandlePointerDown,
  previewMode = false
}: MiniHudSurfaceProps) {
  const { locale, t } = useI18n();
  const isZh = locale === 'zh';
  const containerRef = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState(false);
  const [tappedAgent, setTappedAgent] = useState<{ id: string; key: number } | null>(null);
  const [arcPoints, setArcPoints] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    cx: number;
    cy: number;
  } | null>(null);
  const rawId = useId();
  const gooId = useMemo(() => `phm-goo-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`, [rawId]);
  const arcPathId = useMemo(() => `phm-arc-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`, [rawId]);

  const cursorEyeOffset = useCursorEyeOffset(containerRef, settings.eyeTracking);
  const isVerticalEdge = settings.edge === 'left' || settings.edge === 'right';
  const activeCount = snapshots.filter(
    (s) => s.mood === 'working' || s.mood === 'thinking' || s.mood === 'approval'
  ).length;
  const approvalCount = snapshots.filter((s) => s.mood === 'approval').length;
  const totalSessions = snapshots.reduce((sum, s) => sum + s.sessions.length, 0);
  const primarySnap =
    snapshots.find((s) => s.mood === 'approval') ??
    snapshots.find((s) => s.mood === 'working' || s.mood === 'thinking') ??
    snapshots[0] ??
    null;

  const isFolded =
    settings.autoFoldIdle &&
    activeCount === 0 &&
    (!collabScene || collabScene.mode === 'none') &&
    !hovered &&
    !selectedAgentId &&
    !panelOpen;

  const shellCls = dark
    ? 'bg-[#121622]/94 border-white/14 text-slate-100 shadow-[0_14px_38px_rgba(0,0,0,0.48),inset_0_1px_0_rgba(255,255,255,0.08)]'
    : 'bg-white/95 border-slate-200/95 text-slate-900 shadow-[0_12px_34px_rgba(15,23,42,0.12),inset_0_1px_0_rgba(255,255,255,0.9)]';
  const itemHoverCls = dark ? 'hover:bg-white/10' : 'hover:bg-slate-100/95';
  const itemActiveCls = dark
    ? 'bg-sky-500/20 ring-1.5 ring-sky-400/50 shadow-xs'
    : 'bg-sky-50/95 ring-1.5 ring-sky-400/45 shadow-xs';
  const scaleFactor = Math.max(0.8, Math.min(1.25, settings.scale / 100));
  const opacityFactor = Math.max(0.4, Math.min(1, settings.opacity / 100));

  // Measure real DOM slot positions for live inline-delegation paper-plane / handover baton arcs
  useEffect(() => {
    const root = containerRef.current;
    const fromId = collabScene?.fromAgentId;
    const toId = collabScene?.toAgentId;
    if (
      !root ||
      !collabScene ||
      (collabScene.mode !== 'relay' && collabScene.mode !== 'handoff') ||
      !fromId ||
      !toId ||
      fromId === toId
    ) {
      setArcPoints(null);
      return;
    }

    const measure = () => {
      const elA = root.querySelector<HTMLElement>(`[data-hud-slot="${CSS.escape(fromId)}"]`);
      const elB = root.querySelector<HTMLElement>(`[data-hud-slot="${CSS.escape(toId)}"]`);
      if (!elA || !elB) {
        setArcPoints(null);
        return;
      }
      const rootRect = root.getBoundingClientRect();
      const rA = elA.getBoundingClientRect();
      const rB = elB.getBoundingClientRect();
      const scale = scaleFactor || 1;
      const x1 = (rA.left + rA.width / 2 - rootRect.left) / scale;
      const y1 = (rA.top + rA.height / 2 - rootRect.top) / scale;
      const x2 = (rB.left + rB.width / 2 - rootRect.left) / scale;
      const y2 = (rB.top + rB.height / 2 - rootRect.top) / scale;
      const horizontalPair = Math.abs(y1 - y2) < 18;
      const bend = 34;
      const cx = horizontalPair
        ? (x1 + x2) / 2
        : settings.edge === 'left'
          ? Math.max(x1, x2) + bend
          : Math.min(x1, x2) - bend;
      const cy = horizontalPair
        ? settings.edge === 'top'
          ? Math.max(y1, y2) + bend
          : Math.min(y1, y2) - bend
        : (y1 + y2) / 2;
      setArcPoints({ x1, y1, x2, y2, cx, cy });
    };

    const raf = window.requestAnimationFrame(measure);
    return () => window.cancelAnimationFrame(raf);
  }, [
    collabScene,
    snapshots,
    settings.formFactor,
    settings.edge,
    hovered,
    panelOpen,
    selectedAgentId,
    scaleFactor
  ]);

  const resolveBotEyeAndAnim = (snap: MiniHudAgentSnapshot, idx: number) => {
    // 1. Agent Chatroom / Group mode: active speaker bounces, peers turn eyes toward speaker!
    if (collabScene?.mode === 'group' && collabScene.speakerAgentId) {
      const spIdx = snapshots.findIndex((s) => s.agentId === collabScene.speakerAgentId);
      if (snap.agentId === collabScene.speakerAgentId) {
        return {
          eye: cursorEyeOffset,
          animOverride: 'phb-collab-speak' as string | undefined,
          reaction: null as string | null
        };
      }
      if (spIdx >= 0) {
        const dir = idx < spIdx ? 1.35 : -1.35;
        const eye = isVerticalEdge ? { x: 0, y: dir } : { x: dir, y: 0 };
        const reaction = collabScene.agentIds.includes(snap.agentId)
          ? CHATROOM_REACTIONS[idx % CHATROOM_REACTIONS.length]
          : null;
        return { eye, animOverride: 'phb-collab-nod', reaction };
      }
    }

    // 2. Inline delegation / Handover: sender & receiver look toward each other!
    if (
      (collabScene?.mode === 'relay' || collabScene?.mode === 'handoff') &&
      collabScene.fromAgentId &&
      collabScene.toAgentId
    ) {
      const fromIdx = snapshots.findIndex((s) => s.agentId === collabScene.fromAgentId);
      const toIdx = snapshots.findIndex((s) => s.agentId === collabScene.toAgentId);
      if (fromIdx >= 0 && toIdx >= 0) {
        if (snap.agentId === collabScene.fromAgentId) {
          const dir = fromIdx < toIdx ? 1.35 : -1.35;
          return {
            eye: isVerticalEdge ? { x: 0, y: dir } : { x: dir, y: 0 },
            animOverride: undefined,
            reaction: null
          };
        }
        if (snap.agentId === collabScene.toAgentId) {
          const dir = toIdx < fromIdx ? 1.35 : -1.35;
          return {
            eye: isVerticalEdge ? { x: 0, y: dir } : { x: dir, y: 0 },
            animOverride: undefined,
            reaction: null
          };
        }
      }
    }

    return { eye: cursorEyeOffset, animOverride: undefined, reaction: null };
  };

  const handleBotClick = (agentId: string) => {
    setTappedAgent({ id: agentId, key: Date.now() });
    onSelectAgent(agentId);
  };

  const renderSlotButton = (
    snap: MiniHudAgentSnapshot,
    idx: number,
    botSize = 26,
    extraCls = ''
  ) => {
    const selected = selectedAgentId === snap.agentId;
    const showRing = settings.quotaStyle === 'ring' && snap.quotaPercentUsed !== null;
    const showPill = settings.quotaStyle === 'pill' && snap.quotaPercentUsed !== null;
    const ringSize = botSize + 10;
    const actionLabel = isZh ? snap.spec.actionsZh[snap.mood] : snap.spec.actionsEn[snap.mood];
    const hasLiveBadge = snap.runningCount > 0 || snap.mood === 'approval';
    const isTapped = tappedAgent?.id === snap.agentId;
    const { eye, animOverride, reaction } = resolveBotEyeAndAnim(snap, idx);
    const effectiveMood =
      collabScene?.mode === 'group' && collabScene.speakerAgentId === snap.agentId && snap.mood === 'idle'
        ? 'working'
        : snap.mood;

    return (
      <button
        key={snap.agentId}
        type="button"
        data-hud-slot={snap.agentId}
        onClick={() => handleBotClick(snap.agentId)}
        title={`${snap.spec.name} · ${actionLabel}${snap.sessions.length > 0 ? ` (${snap.sessions.length})` : ''}`}
        className={`group relative inline-flex shrink-0 items-center justify-center rounded-full transition-all duration-200 hover:scale-108 active:scale-95 ${
          isTapped ? 'phb-tap-pop' : ''
        } ${selected ? itemActiveCls : itemHoverCls} ${extraCls}`}
        style={{ width: ringSize, height: ringSize }}
      >
        {isTapped && (
          <span
            key={tappedAgent.key}
            className="phb-tap-ripple"
            style={{ border: `1.8px solid ${snap.spec.accent}` }}
          />
        )}
        {showRing && (
          <QuotaMiniRing
            usedPercent={snap.quotaPercentUsed}
            accent={snap.spec.accent}
            size={ringSize}
            dark={dark}
          />
        )}
        <LivingAgentBot
          agentId={snap.agentId}
          mood={effectiveMood}
          artStyle={settings.artStyle}
          dark={dark}
          size={botSize}
          eyeOffset={eye}
          animOverride={animOverride}
          deepseekPersona={settings.deepseekPersona}
          customSvg={snap.customSvg}
          accentColor={snap.spec.accent}
        />
        {snap.activeSubTopicCount > 0 ? (
          <span
            className={`pointer-events-none absolute -top-1 -right-1 rounded-full px-1 font-mono text-[8.5px] font-bold leading-tight ${
              dark
                ? 'bg-sky-500/30 text-sky-200 ring-1 ring-sky-400/45'
                : 'bg-sky-50 text-sky-700 ring-1 ring-sky-200/95'
            }`}
          >
            ⑂{snap.activeSubTopicCount}
          </span>
        ) : (
          hasLiveBadge && (
            <span
              className={`pointer-events-none absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ${
                dark ? 'ring-[#121622]' : 'ring-white'
              } ${snap.mood === 'approval' ? 'bg-amber-500 animate-pulse' : 'bg-sky-500 animate-pulse'}`}
            />
          )
        )}
        {reaction && (
          <span
            key={`${snap.agentId}-${collabScene?.speakerAgentId}`}
            className={`phb-reaction-float pointer-events-none absolute -top-2 left-1/2 rounded-full px-1 py-0.2 text-[9.5px] shadow-2xs ${
              dark ? 'bg-[#181D2C] ring-1 ring-white/15' : 'bg-white ring-1 ring-slate-200/90'
            }`}
          >
            {reaction}
          </span>
        )}
        {showPill && (
          <span
            className={`pointer-events-none absolute -bottom-1.5 rounded-full px-1 font-mono text-[9px] font-semibold leading-tight ${
              dark ? 'bg-slate-900 text-slate-200 ring-1 ring-white/15' : 'bg-white text-slate-700 ring-1 ring-slate-200'
            }`}
          >
            {100 - (snap.quotaPercentUsed ?? 0)}%
          </span>
        )}
      </button>
    );
  };

  const hubTriggerButton = (compact = false) => (
    <button
      type="button"
      onClick={() => (onToggleOverview ? onToggleOverview() : onOpenMainWindow?.())}
      onDoubleClick={onOpenMainWindow}
      title={t.miniHud.overviewHubHint}
      className={`relative inline-flex shrink-0 items-center justify-center rounded-full border transition-all duration-200 hover:scale-105 active:scale-95 ${
        panelOpen && !selectedAgentId
          ? dark
            ? 'border-sky-400/50 bg-sky-500/25 text-sky-300'
            : 'border-sky-300 bg-sky-50 text-sky-600'
          : dark
            ? 'border-white/14 bg-white/8 text-sky-400 hover:bg-white/14'
            : 'border-slate-200/90 bg-slate-50 text-sky-600 hover:bg-sky-50/70'
      }`}
      style={{ width: compact ? 30 : 34, height: compact ? 30 : 34 }}
    >
      {approvalCount > 0 ? (
        <span className="font-mono text-[11px] font-bold text-amber-500">!{approvalCount}</span>
      ) : (
        <Layers className="h-3.5 w-3.5" />
      )}
      {totalSessions > 0 && approvalCount === 0 && (
        <span
          className={`absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 font-mono text-[9px] font-bold ${
            activeCount > 0
              ? dark
                ? 'bg-sky-500/30 text-sky-200 ring-1 ring-sky-400/45'
                : 'bg-sky-100 text-sky-700 ring-1 ring-sky-300/90'
              : dark
                ? 'bg-white/14 text-slate-200 ring-1 ring-white/20'
                : 'bg-sky-50 text-sky-700 ring-1 ring-sky-200/90'
          }`}
        >
          {activeCount > 0 ? activeCount : totalSessions > 9 ? '9+' : totalSessions}
        </span>
      )}
    </button>
  );

  const dragHandle = !previewMode && onDragHandlePointerDown && (
    <div
      data-hud-drag-grip="true"
      onPointerDown={onDragHandlePointerDown}
      title={t.miniHud.dragHint}
      className={`flex shrink-0 cursor-grab items-center justify-center p-0.5 active:cursor-grabbing ${
        dark ? 'text-slate-500 hover:text-slate-300' : 'text-slate-300 hover:text-slate-500'
      }`}
    >
      {isVerticalEdge ? <GripHorizontal className="h-3.5 w-3.5" /> : <GripVertical className="h-3.5 w-3.5" />}
    </div>
  );

  const renderFormBody = () => {
    const form = settings.formFactor;

    // #1 Edge Capsule — vertical pill on left/right, horizontal pill on top/bottom
    if (form === 'edge-capsule') {
      return (
        <div
          className={`flex items-center gap-1.5 rounded-full border p-2 backdrop-blur-2xl transition-all duration-200 ${shellCls} ${
            isVerticalEdge ? 'flex-col' : 'flex-row'
          }`}
        >
          {dragHandle}
          {snapshots.map((s, idx) => renderSlotButton(s, idx, 26))}
          <span className={`${isVerticalEdge ? 'h-px w-6' : 'h-6 w-px'} bg-current opacity-10`} />
          {hubTriggerButton(true)}
        </div>
      );
    }

    // #4 Dynamic Island — top/bottom wide island pill with live status & chatroom ticker (adapts vertically on left/right)
    if (form === 'dynamic-island') {
      const chatTurn =
        collabScene?.mode === 'group' && collabScene.liveDialogue?.length
          ? collabScene.liveDialogue[collabScene.liveDialogue.length - 1]
          : null;
      return (
        <div
          className={`flex items-center gap-2 rounded-full border backdrop-blur-2xl transition-all ${shellCls} ${
            isVerticalEdge ? 'flex-col px-2 py-2.5' : 'flex-row px-3.5 py-2'
          }`}
        >
          {dragHandle}
          <div className={`flex items-center gap-1.5 ${isVerticalEdge ? 'flex-col' : 'flex-row'}`}>
            {snapshots.map((s, idx) => renderSlotButton(s, idx, 25))}
          </div>
          {!isVerticalEdge && (chatTurn || primarySnap) && (
            <button
              type="button"
              onClick={() =>
                onToggleOverview
                  ? onToggleOverview()
                  : primarySnap && handleBotClick(primarySnap.agentId)
              }
              className="hidden max-w-[178px] border-l border-current/12 pl-3 text-left transition hover:opacity-85 sm:block"
            >
              <div className="flex items-center gap-1.5 text-[11px] font-semibold leading-tight">
                <MoodStatusDot mood={chatTurn ? 'working' : (primarySnap?.mood ?? 'idle')} />
                <span className="truncate">
                  {chatTurn ? `💬 ${chatTurn.senderName}` : primarySnap?.spec.name}
                </span>
              </div>
              <div className="mt-0.5 truncate text-[10px] opacity-70">
                {chatTurn
                  ? chatTurn.text
                  : primarySnap?.activityText ||
                    (primarySnap
                      ? isZh
                        ? primarySnap.spec.actionsZh[primarySnap.mood]
                        : primarySnap.spec.actionsEn[primarySnap.mood]
                      : '')}
              </div>
            </button>
          )}
          {hubTriggerButton(true)}
        </div>
      );
    }

    // #7 Desk Pet Strip — borderless living mascots perched cleanly with absolute tooltips
    if (form === 'desk-pet-strip') {
      return (
        <div
          className={`flex items-center gap-3 px-2 py-1 ${
            isVerticalEdge ? 'flex-col' : 'flex-row items-end'
          }`}
        >
          {snapshots.map((s, idx) => {
            const { eye, animOverride, reaction } = resolveBotEyeAndAnim(s, idx);
            const isTapped = tappedAgent?.id === s.agentId;
            return (
              <button
                key={s.agentId}
                type="button"
                data-hud-slot={s.agentId}
                onClick={() => handleBotClick(s.agentId)}
                title={`${s.spec.name} · ${isZh ? s.spec.actionsZh[s.mood] : s.spec.actionsEn[s.mood]}`}
                className={`group relative flex shrink-0 flex-col items-center transition-transform hover:-translate-y-1 ${
                  isTapped ? 'phb-tap-pop' : ''
                }`}
              >
                <span
                  className={`pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-medium opacity-0 shadow-xs transition-opacity group-hover:opacity-100 ${
                    dark ? 'bg-[#141722]/92 text-slate-100 ring-1 ring-white/15' : 'bg-white/96 text-slate-800 ring-1 ring-slate-200'
                  }`}
                >
                  {s.spec.name}
                </span>
                {reaction && (
                  <span className="phb-reaction-float pointer-events-none absolute -top-3 left-1/2 rounded-full bg-white px-1 text-[10px] shadow-2xs ring-1 ring-slate-200">
                    {reaction}
                  </span>
                )}
                <LivingAgentBot
                  agentId={s.agentId}
                  mood={s.mood}
                  artStyle={settings.artStyle}
                  dark={dark}
                  size={34}
                  eyeOffset={eye}
                  animOverride={animOverride}
                  deepseekPersona={settings.deepseekPersona}
                  customSvg={s.customSvg}
                  accentColor={s.spec.accent}
                />
                {s.activeSubTopicCount > 0 && (
                  <span className="pointer-events-none absolute -top-1 -right-1 rounded-full bg-sky-50 px-1 font-mono text-[8.5px] font-bold text-sky-700 ring-1 ring-sky-200">
                    ⑂{s.activeSubTopicCount}
                  </span>
                )}
                <span className="mt-0.5 h-1 w-5 rounded-full bg-slate-900/16 blur-[1.5px]" />
              </button>
            );
          })}
          <div className={isVerticalEdge ? 'mt-0.5' : 'mb-1'}>{hubTriggerButton(true)}</div>
        </div>
      );
    }

    // #8 Magnetic Dial — precision anti-overlap half-moon arc dial (supports all 4 edges + dual-track for 9-12 bots)
    if (form === 'magnetic-dial') {
      const count = Math.max(1, snapshots.length);
      const dualTrack = count > 8;
      const outerItems = dualTrack ? snapshots.slice(0, Math.ceil(count * 0.6)) : snapshots;
      const innerItems = dualTrack ? snapshots.slice(Math.ceil(count * 0.6)) : [];
      const botSize = dualTrack ? 22 : 25;
      const slotSize = botSize + 10;
      const minChord = slotSize + 8;
      const outerCount = Math.max(1, outerItems.length);
      const spanDeg = outerCount <= 1 ? 0 : Math.min(142, Math.max(82, (outerCount - 1) * 26));
      const stepRad = outerCount <= 1 ? 1 : ((spanDeg * Math.PI) / 180) / (outerCount - 1);
      const arcRadius = dualTrack
        ? 112
        : outerCount <= 1
          ? 72
          : Math.max(76, Math.min(112, Math.ceil(minChord / (2 * Math.sin(stepRad / 2)))));
      const innerArcRadius = dualTrack ? 72 : Math.max(30, arcRadius - 32);
      const outerR = arcRadius + 26;
      const isHorizontalDial = settings.edge === 'top' || settings.edge === 'bottom';
      const dialW = isHorizontalDial ? outerR * 2 : outerR + 10;
      const dialH = isHorizontalDial ? outerR + 10 : outerR * 2;
      const edgeRadiusCls =
        settings.edge === 'right'
          ? 'rounded-l-full rounded-r-none border-r-0'
          : settings.edge === 'left'
            ? 'rounded-r-full rounded-l-none border-l-0'
            : settings.edge === 'top'
              ? 'rounded-b-full rounded-t-none border-t-0'
              : 'rounded-t-full rounded-b-none border-b-0';

      const cx = settings.edge === 'right' ? dialW : settings.edge === 'left' ? 0 : dialW / 2;
      const cy = settings.edge === 'bottom' ? dialH : settings.edge === 'top' ? 0 : dialH / 2;
      const baseDeg =
        settings.edge === 'right'
          ? 180
          : settings.edge === 'left'
            ? 0
            : settings.edge === 'top'
              ? 90
              : -90;

      const placeArcSlots = (items: MiniHudAgentSnapshot[], radius: number, arcSpan: number, baseIndex = 0) =>
        items.map((s, idx) => {
          const offsetDeg =
            items.length <= 1 ? 0 : -arcSpan / 2 + (idx / (items.length - 1)) * arcSpan;
          const rad = ((baseDeg + offsetDeg) * Math.PI) / 180;
          const px = cx + Math.cos(rad) * radius - slotSize / 2;
          const py = cy + Math.sin(rad) * radius - slotSize / 2;
          return (
            <div key={s.agentId} className="absolute" style={{ left: Math.round(px), top: Math.round(py) }}>
              {renderSlotButton(s, baseIndex + idx, botSize)}
            </div>
          );
        });

      return (
        <div
          className={`relative border backdrop-blur-2xl ${edgeRadiusCls} ${shellCls}`}
          style={{ width: dialW, height: dialH }}
        >
          <svg
            viewBox={`0 0 ${dialW} ${dialH}`}
            className="pointer-events-none absolute inset-0 h-full w-full"
            aria-hidden="true"
          >
            <circle
              cx={cx}
              cy={cy}
              r={arcRadius}
              fill="none"
              stroke={dark ? 'rgba(255,255,255,0.1)' : 'rgba(15,23,42,0.08)'}
              strokeDasharray="3 5"
              strokeWidth={1}
            />
            <circle
              cx={cx}
              cy={cy}
              r={innerArcRadius}
              fill="none"
              stroke={dark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.06)'}
              strokeDasharray={dualTrack ? '2 4' : undefined}
              strokeWidth={1}
            />
          </svg>

          {placeArcSlots(outerItems, arcRadius, spanDeg, 0)}
          {innerItems.length > 0 &&
            placeArcSlots(innerItems, innerArcRadius, Math.min(112, innerItems.length * 24), outerItems.length)}

          <div
            className="absolute"
            style={{
              left:
                settings.edge === 'right'
                  ? dialW - 44
                  : settings.edge === 'left'
                    ? 10
                    : Math.round(dialW / 2 - 17),
              top:
                settings.edge === 'bottom'
                  ? dialH - 44
                  : settings.edge === 'top'
                    ? 10
                    : Math.round(dialH / 2 - 17)
            }}
          >
            {hubTriggerButton(false)}
          </div>
        </div>
      );
    }

    // #9 Orbit Cluster — coordinator core + live optical fiber spokes for delegation/sub-topics/chatroom
    if (form === 'orbit-cluster') {
      const center =
        (collabScene?.fromAgentId
          ? snapshots.find((s) => s.agentId === collabScene.fromAgentId)
          : null) ??
        primarySnap ??
        snapshots[0];
      const satellites = snapshots.filter((s) => s.agentId !== center?.agentId).slice(0, 8);
      const satBot = 22;
      const satSlot = satBot + 10;
      const minSatChord = satSlot + 8;
      const orbitR =
        satellites.length <= 1
          ? 52
          : Math.min(68, Math.max(54, Math.ceil(minSatChord / (2 * Math.sin(Math.PI / satellites.length)))));
      const diam = (orbitR + 24) * 2;
      const cPos = diam / 2;

      return (
        <div
          className={`relative flex items-center justify-center rounded-full border backdrop-blur-2xl ${shellCls}`}
          style={{ width: diam, height: diam }}
        >
          <svg
            viewBox={`0 0 ${diam} ${diam}`}
            className="pointer-events-none absolute inset-0 h-full w-full"
            aria-hidden="true"
          >
            <circle
              cx={cPos}
              cy={cPos}
              r={orbitR}
              fill="none"
              stroke={dark ? 'rgba(255,255,255,0.12)' : 'rgba(14,165,233,0.22)'}
              strokeDasharray="3 5"
            />
            {satellites.map((s, idx) => {
              const rad = ((idx / Math.max(1, satellites.length)) * 360 - 90) * (Math.PI / 180);
              const x2 = cPos + Math.cos(rad) * orbitR;
              const y2 = cPos + Math.sin(rad) * orbitR;
              const isCollabPartner = Boolean(collabScene?.agentIds.includes(s.agentId));
              const active =
                isCollabPartner ||
                s.mood === 'working' ||
                s.mood === 'thinking' ||
                s.mood === 'approval';
              return (
                <line
                  key={s.agentId}
                  x1={cPos}
                  y1={cPos}
                  x2={x2}
                  y2={y2}
                  stroke={active ? s.spec.accent : dark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.07)'}
                  strokeWidth={active ? 1.75 : 1}
                  strokeDasharray={active ? '4 3' : undefined}
                  className={active ? 'phb-flow-f' : undefined}
                />
              );
            })}
          </svg>
          {center && renderSlotButton(center, 0, 30, 'z-10')}
          {satellites.map((s, idx) => {
            const rad = ((idx / Math.max(1, satellites.length)) * 360 - 90) * (Math.PI / 180);
            const left = Math.round(cPos + Math.cos(rad) * orbitR - satSlot / 2);
            const top = Math.round(cPos + Math.sin(rad) * orbitR - satSlot / 2);
            return (
              <div key={s.agentId} className="absolute" style={{ left, top }}>
                {renderSlotButton(s, idx + 1, satBot)}
              </div>
            );
          })}
        </div>
      );
    }

    // #11 Liquid Mercury Drop — SVG gooey metaball cluster splitting fluidly on hover/activity/collab
    if (form === 'mercury-drop') {
      const split =
        hovered ||
        Boolean(selectedAgentId) ||
        panelOpen ||
        activeCount > 0 ||
        (collabScene && collabScene.mode !== 'none') ||
        previewMode;
      return (
        <div className="relative flex items-center justify-center">
          <svg width="0" height="0" className="absolute" aria-hidden="true">
            <defs>
              <filter id={gooId}>
                <feGaussianBlur in="SourceGraphic" stdDeviation="5" result="blur" />
                <feColorMatrix
                  in="blur"
                  mode="matrix"
                  values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 20 -9"
                  result="goo"
                />
                <feComposite in="SourceGraphic" in2="goo" operator="atop" />
              </filter>
            </defs>
          </svg>
          <div
            className={`flex items-center p-1.5 ${isVerticalEdge ? 'flex-col' : 'flex-row'}`}
            style={{ filter: split ? undefined : `url(#${gooId})` }}
          >
            {snapshots.map((s, idx) => (
              <div
                key={s.agentId}
                className="transition-all duration-300"
                style={{
                  marginLeft: isVerticalEdge ? 0 : idx === 0 ? 0 : split ? 6 : -18,
                  marginTop: !isVerticalEdge ? 0 : idx === 0 ? 0 : split ? 6 : -18,
                  transform: split ? 'scale(1)' : `scale(${idx === 0 ? 1.05 : 0.86})`
                }}
              >
                <div className={`rounded-full border p-0.5 ${shellCls}`}>
                  {renderSlotButton(s, idx, 26)}
                </div>
              </div>
            ))}
            {split && <div className={isVerticalEdge ? 'mt-1.5' : 'ml-1.5'}>{hubTriggerButton(true)}</div>}
          </div>
        </div>
      );
    }

    // #13 Fanned Card Deck — vertical fan on left/right, horizontal fan on top/bottom
    if (form === 'fanned-deck') {
      const fanned =
        hovered ||
        Boolean(selectedAgentId) ||
        panelOpen ||
        (collabScene && collabScene.mode !== 'none') ||
        previewMode;
      const mid = (snapshots.length - 1) / 2;
      if (isVerticalEdge) {
        return (
          <div className="flex flex-col items-center justify-center py-2">
            {snapshots.map((s, idx) => {
              const offset = idx - mid;
              const rot = fanned ? offset * 5 : offset * 1.5;
              const ty = fanned ? offset * 4 : offset * -14;
              const { eye, animOverride } = resolveBotEyeAndAnim(s, idx);
              return (
                <button
                  key={s.agentId}
                  type="button"
                  data-hud-slot={s.agentId}
                  onClick={() => handleBotClick(s.agentId)}
                  className={`relative flex h-[48px] w-[54px] flex-col items-center justify-center rounded-xl border backdrop-blur-2xl transition-all duration-300 hover:z-30 hover:scale-105 ${shellCls}`}
                  style={{
                    transform: `translateY(${ty}px) rotate(${rot}deg)`,
                    zIndex: selectedAgentId === s.agentId ? 30 : idx + 1,
                    borderLeftWidth: 2.5,
                    borderLeftColor: s.spec.accent
                  }}
                >
                  <LivingAgentBot
                    agentId={s.agentId}
                    mood={s.mood}
                    artStyle={settings.artStyle}
                    dark={dark}
                    size={26}
                    eyeOffset={eye}
                    animOverride={animOverride}
                    deepseekPersona={settings.deepseekPersona}
                    customSvg={s.customSvg}
                  />
                </button>
              );
            })}
          </div>
        );
      }
      return (
        <div className="flex items-end justify-center px-4 py-2">
          {snapshots.map((s, idx) => {
            const offset = idx - mid;
            const rot = fanned ? offset * 6.5 : offset * 2;
            const tx = fanned ? offset * 7 : offset * -12;
            const ty = fanned ? Math.abs(offset) * 2.5 : 0;
            const { eye, animOverride } = resolveBotEyeAndAnim(s, idx);
            return (
              <button
                key={s.agentId}
                type="button"
                data-hud-slot={s.agentId}
                onClick={() => handleBotClick(s.agentId)}
                className={`relative flex h-[60px] w-[52px] flex-col items-center justify-center rounded-xl border pt-1 backdrop-blur-2xl transition-all duration-300 hover:z-30 hover:-translate-y-2 ${shellCls}`}
                style={{
                  transform: `translate(${tx}px, ${ty}px) rotate(${rot}deg)`,
                  zIndex: selectedAgentId === s.agentId ? 30 : idx + 1,
                  borderTopWidth: 2.5,
                  borderTopColor: s.spec.accent
                }}
              >
                <LivingAgentBot
                  agentId={s.agentId}
                  mood={s.mood}
                  artStyle={settings.artStyle}
                  dark={dark}
                  size={28}
                  eyeOffset={eye}
                  animOverride={animOverride}
                  deepseekPersona={settings.deepseekPersona}
                  customSvg={s.customSvg}
                />
                <span className="mt-0.5 max-w-[44px] truncate text-[9px] font-medium opacity-75">
                  {s.spec.name}
                </span>
              </button>
            );
          })}
        </div>
      );
    }

    // #15 Split-Flap Placard — compact vertical board on left/right, crisp horizontal board on top/bottom
    const featured =
      (collabScene?.speakerAgentId
        ? snapshots.find((s) => s.agentId === collabScene.speakerAgentId)
        : null) ??
      (selectedAgentId ? snapshots.find((s) => s.agentId === selectedAgentId) : null) ??
      primarySnap ??
      snapshots[0];
    const chatTurn =
      collabScene?.mode === 'group' && collabScene.liveDialogue?.length
        ? collabScene.liveDialogue[collabScene.liveDialogue.length - 1]
        : null;

    if (isVerticalEdge) {
      return (
        <div className={`flex w-[98px] flex-col items-center gap-2 rounded-2xl border p-2.5 backdrop-blur-2xl ${shellCls}`}>
          {featured && renderSlotButton(featured, 0, 28)}
          <div className="grid w-full grid-cols-2 gap-1">
            {snapshots.map((s) => (
              <button
                key={s.agentId}
                type="button"
                data-hud-slot={featured?.agentId === s.agentId ? undefined : s.agentId}
                onClick={() => handleBotClick(s.agentId)}
                className={`relative overflow-hidden rounded-md px-1 py-0.5 text-center font-mono text-[9.5px] font-semibold uppercase tracking-tight transition ${
                  selectedAgentId === s.agentId || featured?.agentId === s.agentId
                    ? dark
                      ? 'bg-sky-500/20 text-sky-100 ring-1 ring-sky-400/40'
                      : 'bg-sky-50 text-sky-700 ring-1 ring-sky-200'
                    : dark
                      ? 'bg-white/6 text-slate-300 hover:bg-white/12'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                <span className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-black/10" />
                {s.spec.name.slice(0, 4)}
              </button>
            ))}
          </div>
          {hubTriggerButton(true)}
        </div>
      );
    }

    return (
      <div className={`flex items-center gap-2.5 rounded-2xl border px-3 py-2 backdrop-blur-2xl ${shellCls}`}>
        {featured && renderSlotButton(featured, 0, 28)}
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-1">
            {snapshots.map((s) => (
              <button
                key={s.agentId}
                type="button"
                data-hud-slot={featured?.agentId === s.agentId ? undefined : s.agentId}
                onClick={() => handleBotClick(s.agentId)}
                className={`relative overflow-hidden rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-tight transition ${
                  selectedAgentId === s.agentId || featured?.agentId === s.agentId
                    ? dark
                      ? 'bg-sky-500/20 text-sky-100 ring-1 ring-sky-400/40'
                      : 'bg-sky-50 text-sky-700 ring-1 ring-sky-200'
                    : dark
                      ? 'bg-white/6 text-slate-300 hover:bg-white/12'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                <span className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-black/10" />
                {s.spec.name.slice(0, 4)}
              </button>
            ))}
          </div>
          {featured && (
            <div className="flex items-center justify-between gap-3 font-mono text-[10px] opacity-70">
              <span className="max-w-[175px] truncate">
                {chatTurn
                  ? `💬 ${chatTurn.text}`
                  : isZh
                    ? featured.spec.actionsZh[featured.mood]
                    : featured.spec.actionsEn[featured.mood]}
              </span>
              {featured.quotaPercentUsed !== null && <span>{100 - featured.quotaPercentUsed}%</span>}
            </div>
          )}
        </div>
        {hubTriggerButton(true)}
      </div>
    );
  };

  if (isFolded) {
    const glow = approvalCount > 0 ? '#F59E0B' : '#0EA5E9';
    return (
      <div
        ref={containerRef}
        data-hud-interactive="true"
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        className="inline-flex shrink-0 cursor-pointer items-center justify-center p-1"
      >
        <span
          className="rounded-full transition-all"
          style={{
            width: isVerticalEdge ? 7 : 48,
            height: isVerticalEdge ? 48 : 7,
            backgroundColor: glow,
            opacity: 0.78
          }}
        />
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      data-hud-interactive="true"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onPointerDown={(e) => {
        if (previewMode || !onDragHandlePointerDown || e.button !== 0) return;
        const target = e.target as HTMLElement | null;
        if (target?.closest('button, input, a, [data-hud-drag-grip="true"]')) return;
        onDragHandlePointerDown(e);
      }}
      className="relative inline-flex shrink-0 select-none items-center justify-center transition-opacity duration-200"
      style={{
        opacity: opacityFactor,
        transform: `scale(${scaleFactor})`,
        transformOrigin:
          settings.edge === 'right'
            ? 'right center'
            : settings.edge === 'left'
              ? 'left center'
              : settings.edge === 'top'
                ? 'center top'
                : 'center bottom'
      }}
    >
      {renderFormBody()}

      {/* Live SVG Bezier Paper-Plane / Handover Baton Arc across HUD bots */}
      {arcPoints && collabScene && (
        <svg
          className="pointer-events-none absolute inset-0 z-30 h-full w-full overflow-visible"
          aria-hidden="true"
        >
          <path
            id={arcPathId}
            d={`M ${arcPoints.x1} ${arcPoints.y1} Q ${arcPoints.cx} ${arcPoints.cy} ${arcPoints.x2} ${arcPoints.y2}`}
            fill="none"
            stroke={collabScene.mode === 'handoff' ? '#0EA5E9' : '#DA7758'}
            strokeWidth={1.85}
            strokeDasharray="4 4"
            opacity={0.82}
            className="phb-flow-f"
          />
          {collabScene.mode === 'handoff' ? (
            <g>
              <rect
                x={-6}
                y={-2.4}
                width={12}
                height={4.8}
                rx={2.4}
                fill="#0EA5E9"
                stroke="#FFFFFF"
                strokeWidth={0.9}
              />
              <animateMotion dur="1.7s" repeatCount="indefinite" rotate="auto">
                <mpath href={`#${arcPathId}`} />
              </animateMotion>
            </g>
          ) : (
            <g>
              <path
                d="M-6.5 -3.8 L8.5 0 L-6.5 4.2 L-2.8 0 Z"
                fill="#0EA5E9"
                stroke="#FFFFFF"
                strokeWidth={0.85}
              />
              <animateMotion dur="1.55s" repeatCount="indefinite" rotate="auto">
                <mpath href={`#${arcPathId}`} />
              </animateMotion>
            </g>
          )}
        </svg>
      )}
    </div>
  );
}
