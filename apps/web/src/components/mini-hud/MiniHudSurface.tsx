import type { MiniHudSettings } from '@phasor/protocol';
import { GripHorizontal, GripVertical, Layers } from 'lucide-react';
import {
  type DragEvent as ReactDragEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState
} from 'react';
import { useI18n } from '../../i18n';
import { LivingAgentBot, useCursorEyeOffset } from './LivingAgentBot';
import {
  type MiniHudAgentSnapshot,
  type MiniHudCollabScene,
  resolveMiniHudSkinTokens
} from './living-bot-meta';
import { type DroppedHudPayload, extractDroppedHudPayload } from './mini-hud-drop';

export interface MiniHudSurfaceProps {
  snapshots: MiniHudAgentSnapshot[];
  settings: MiniHudSettings;
  collabScene?: MiniHudCollabScene;
  dark: boolean;
  paused?: boolean;
  suppressFloatingTelemetry?: boolean;
  selectedAgentId: string | null;
  multiSelectedAgentIds?: string[];
  panelOpen?: boolean;
  onSelectAgent: (agentId: string) => void;
  onToggleMultiSelectAgent?: (agentId: string) => void;
  onDropPayload?: (agentId: string, payload: DroppedHudPayload, delegateMode: boolean) => void;
  onOpenTask?: (taskId: string) => void;
  onToggleOverview?: () => void;
  onOpenMainWindow?: () => void;
  onDragHandlePointerDown?: (e: ReactPointerEvent<HTMLElement>) => void;
  previewMode?: boolean;
}

function QuotaMiniRing({
  usedPercent,
  accent,
  size,
  dark,
  alabaster
}: {
  usedPercent: number | null;
  accent: string;
  size: number;
  dark: boolean;
  alabaster: boolean;
}) {
  if (usedPercent === null) return null;
  const remaining = Math.max(0, Math.min(100, 100 - usedPercent));
  const r = size / 2 - 2;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - remaining / 100);
  const stroke = usedPercent >= 85 ? '#B42318' : usedPercent >= 65 ? '#D97706' : accent;
  const trackStroke = dark
    ? 'rgba(255,255,255,0.12)'
    : alabaster
      ? 'rgba(44,34,24,0.09)'
      : 'rgba(15,23,42,0.08)';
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
        stroke={trackStroke}
        strokeWidth={1.55}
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

function MoodStatusDot({
  mood,
  accentHex
}: {
  mood: MiniHudAgentSnapshot['mood'];
  accentHex: string;
}) {
  if (mood === 'working') {
    return (
      <span
        className="inline-block h-1.5 w-1.5 shrink-0 rounded-full animate-pulse"
        style={{ backgroundColor: accentHex }}
      />
    );
  }
  const color =
    mood === 'approval'
      ? 'bg-amber-500 animate-pulse'
      : mood === 'error'
        ? 'bg-rose-600'
        : mood === 'thinking'
          ? 'bg-violet-500 animate-pulse'
          : mood === 'done'
            ? 'bg-emerald-600'
            : 'bg-slate-400/50';
  return <span className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${color}`} />;
}

function VectorEqualizerBadge({
  accent,
  dark,
  alabaster
}: {
  accent: string;
  dark: boolean;
  alabaster: boolean;
}) {
  return (
    <span
      className={`pointer-events-none absolute -top-2.5 left-1/2 z-20 inline-flex h-3.5 -translate-x-1/2 items-end gap-[1.5px] rounded-full px-1.5 py-0.5 shadow-2xs ${
        dark
          ? 'bg-[#181D2C] ring-1 ring-white/16'
          : alabaster
            ? 'bg-[#FFFDF9] ring-1 ring-[#E5DEC9]'
            : 'bg-white ring-1 ring-slate-200/90'
      }`}
    >
      <span
        className="phb-eq-1 inline-block h-2 w-[2px] rounded-full"
        style={{ backgroundColor: accent }}
      />
      <span
        className="phb-eq-2 inline-block h-2.5 w-[2px] rounded-full"
        style={{ backgroundColor: accent }}
      />
      <span
        className="phb-eq-3 inline-block h-1.5 w-[2px] rounded-full"
        style={{ backgroundColor: accent }}
      />
    </span>
  );
}

export function isFlushEdgeForm(formFactor: MiniHudSettings['formFactor']): boolean {
  return formFactor === 'magnetic-dial';
}

export function MiniHudSurface({
  snapshots,
  settings,
  collabScene,
  dark,
  paused = false,
  suppressFloatingTelemetry = false,
  selectedAgentId,
  multiSelectedAgentIds = [],
  panelOpen = false,
  onSelectAgent,
  onToggleMultiSelectAgent,
  onDropPayload,
  onOpenTask,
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
  const [dropTarget, setDropTarget] = useState<{ id: string; alt: boolean } | null>(null);
  const [arcPoints, setArcPoints] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    cx: number;
    cy: number;
  } | null>(null);
  const rawId = useId();
  const uid = useMemo(() => `phm-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`, [rawId]);
  const gooId = `${uid}-goo`;
  const arcPathId = `${uid}-arc`;

  const skinTokens = useMemo(
    () => resolveMiniHudSkinTokens(settings.skin, dark),
    [settings.skin, dark]
  );
  const alabaster = skinTokens.alabaster;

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

  // Live telemetry candidate for compact floating pulse pill when panel is closed
  const liveTelemetrySnap = useMemo(
    () =>
      snapshots.find(
        (s) => (s.mood === 'working' || s.mood === 'thinking') && Boolean(s.telemetry)
      ) ?? null,
    [snapshots]
  );

  const isFolded =
    settings.autoFoldIdle &&
    activeCount === 0 &&
    multiSelectedAgentIds.length === 0 &&
    !dropTarget &&
    (!collabScene || collabScene.mode === 'none') &&
    !hovered &&
    !selectedAgentId &&
    !panelOpen;

  const needsEyeTracking =
    settings.eyeTracking &&
    !paused &&
    !isFolded &&
    (settings.artStyle === 'vector' || settings.artStyle === 'pixel') &&
    snapshots.some((s) => s.mood !== 'sleeping');
  const cursorEyeOffset = useCursorEyeOffset(containerRef, needsEyeTracking);
  const isCrowded = snapshots.length > 7;

  const shellCls = skinTokens.shellCls;
  const itemHoverCls = skinTokens.itemHoverCls;
  const itemActiveCls = skinTokens.itemActiveCls;
  const scaleFactor = Math.max(0.8, Math.min(1.25, settings.scale / 100));
  const opacityFactor = Math.max(0.4, Math.min(1, settings.opacity / 100));

  // Measure real DOM slot positions for live Porcelain Silk Filament arcs
  useEffect(() => {
    const root = containerRef.current;
    const fromId = collabScene?.fromAgentId;
    const toId = collabScene?.toAgentId;
    if (
      paused ||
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
      const bend = 32;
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
    scaleFactor,
    paused
  ]);

  const resolveBotEyeAndAnim = (snap: MiniHudAgentSnapshot, idx: number) => {
    if (collabScene?.mode === 'group' && collabScene.speakerAgentId) {
      const spIdx = snapshots.findIndex((s) => s.agentId === collabScene.speakerAgentId);
      if (snap.agentId === collabScene.speakerAgentId) {
        return {
          eye: cursorEyeOffset,
          animOverride: 'phb-collab-speak' as string | undefined,
          isSpeaking: true
        };
      }
      if (spIdx >= 0) {
        const dir = idx < spIdx ? 1.3 : -1.3;
        const eye = isVerticalEdge ? { x: 0, y: dir } : { x: dir, y: 0 };
        return { eye, animOverride: 'phb-collab-nod', isSpeaking: false };
      }
    }

    if (
      (collabScene?.mode === 'relay' || collabScene?.mode === 'handoff') &&
      collabScene.fromAgentId &&
      collabScene.toAgentId
    ) {
      const fromIdx = snapshots.findIndex((s) => s.agentId === collabScene.fromAgentId);
      const toIdx = snapshots.findIndex((s) => s.agentId === collabScene.toAgentId);
      if (fromIdx >= 0 && toIdx >= 0) {
        if (snap.agentId === collabScene.fromAgentId) {
          const dir = fromIdx < toIdx ? 1.3 : -1.3;
          return {
            eye: isVerticalEdge ? { x: 0, y: dir } : { x: dir, y: 0 },
            animOverride: 'phb-silk-sender',
            isSpeaking: false
          };
        }
        if (snap.agentId === collabScene.toAgentId) {
          const dir = toIdx < fromIdx ? 1.3 : -1.3;
          return {
            eye: isVerticalEdge ? { x: 0, y: dir } : { x: dir, y: 0 },
            animOverride: 'phb-silk-receiver',
            isSpeaking: false
          };
        }
      }
    }

    return { eye: cursorEyeOffset, animOverride: undefined, isSpeaking: false };
  };

  const handleBotClick = (agentId: string, e: ReactMouseEvent<HTMLButtonElement>) => {
    setTappedAgent({ id: agentId, key: Date.now() });
    if (e.shiftKey && onToggleMultiSelectAgent) {
      e.preventDefault();
      onToggleMultiSelectAgent(agentId);
      return;
    }
    onSelectAgent(agentId);
  };

  const formatTelemetryLine = (snap: MiniHudAgentSnapshot): string => {
    if (!snap.telemetry) return '';
    const verb = isZh ? snap.telemetry.verbZh : snap.telemetry.verbEn;
    const diff =
      snap.telemetry.additions > 0 || snap.telemetry.deletions > 0
        ? ` +${snap.telemetry.additions} -${snap.telemetry.deletions}`
        : '';
    return `${verb}${snap.telemetry.target ? ` ${snap.telemetry.target}` : ''}${diff}`;
  };

  const handleSlotDragOver = (agentId: string, e: ReactDragEvent<HTMLElement>) => {
    if (!onDropPayload || previewMode) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'copy';
    setDropTarget((prev) =>
      prev?.id === agentId && prev.alt === e.altKey ? prev : { id: agentId, alt: e.altKey }
    );
  };

  const handleSlotDragLeave = (agentId: string, e: ReactDragEvent<HTMLElement>) => {
    if (!onDropPayload || previewMode) return;
    const related = e.relatedTarget as Node | null;
    if (related && e.currentTarget.contains(related)) return;
    setDropTarget((prev) => (prev?.id === agentId ? null : prev));
  };

  const handleSlotDrop = async (agentId: string, e: ReactDragEvent<HTMLElement>) => {
    if (!onDropPayload || previewMode) return;
    e.preventDefault();
    e.stopPropagation();
    const delegateMode = e.altKey;
    setDropTarget(null);
    setTappedAgent({ id: agentId, key: Date.now() });
    const payload = await extractDroppedHudPayload(e.dataTransfer);
    if (payload.text || payload.files.length > 0) {
      onDropPayload(agentId, payload, delegateMode);
    }
  };

  const renderSlotButton = (
    snap: MiniHudAgentSnapshot,
    idx: number,
    botSize = 26,
    extraCls = ''
  ) => {
    const selected = selectedAgentId === snap.agentId;
    const multiOrder = multiSelectedAgentIds.indexOf(snap.agentId);
    const isMultiSelected = multiOrder >= 0;
    const isDropOver = dropTarget?.id === snap.agentId;
    const showRing = settings.quotaStyle === 'ring' && snap.quotaPercentUsed !== null;
    const showPill = settings.quotaStyle === 'pill' && snap.quotaPercentUsed !== null;
    const ringSize = botSize + 10;
    const actionLabel = isZh ? snap.spec.actionsZh[snap.mood] : snap.spec.actionsEn[snap.mood];
    const telemetryStr = formatTelemetryLine(snap);
    const hasLiveBadge = snap.runningCount > 0 || snap.mood === 'approval';
    const isTapped = tappedAgent?.id === snap.agentId;
    const { eye, animOverride, isSpeaking } = resolveBotEyeAndAnim(snap, idx);
    const effectiveMood = isDropOver
      ? 'playful'
      : collabScene?.mode === 'group' &&
          collabScene.speakerAgentId === snap.agentId &&
          snap.mood === 'idle'
        ? 'working'
        : snap.mood;

    const dropHintPosCls =
      settings.edge === 'left'
        ? 'left-full ml-2 top-1/2 -translate-y-1/2'
        : settings.edge === 'top'
          ? 'top-full mt-2 left-1/2 -translate-x-1/2'
          : settings.edge === 'bottom'
            ? 'bottom-full mb-2 left-1/2 -translate-x-1/2'
            : 'right-full mr-2 top-1/2 -translate-y-1/2';

    return (
      <button
        key={snap.agentId}
        type="button"
        data-hud-slot={snap.agentId}
        onClick={(e) => handleBotClick(snap.agentId, e)}
        onDragEnter={(e) => handleSlotDragOver(snap.agentId, e)}
        onDragOver={(e) => handleSlotDragOver(snap.agentId, e)}
        onDragLeave={(e) => handleSlotDragLeave(snap.agentId, e)}
        onDrop={(e) => void handleSlotDrop(snap.agentId, e)}
        title={`${snap.spec.name} · ${telemetryStr || actionLabel}${snap.sessions.length > 0 ? ` (${snap.sessions.length})` : ''}`}
        className={`group relative inline-flex shrink-0 items-center justify-center rounded-full transition-all duration-200 hover:scale-108 active:scale-95 ${
          isTapped ? 'phb-tap-pop' : ''
        } ${isDropOver ? 'phb-drop-pulse ring-2 ring-amber-500/80' : ''} ${
          isMultiSelected
            ? dark
              ? 'bg-amber-500/22 ring-1.5 ring-amber-400/75'
              : 'bg-[#F8EFE5] ring-1.5 ring-[#9A5B25]/70'
            : selected
              ? itemActiveCls
              : itemHoverCls
        } ${extraCls}`}
        style={{ width: ringSize, height: ringSize }}
      >
        {isTapped && (
          <span
            key={tappedAgent.key}
            className="phb-tap-ripple"
            style={{ border: `1.8px solid ${snap.spec.accent}` }}
          />
        )}
        {isDropOver && (
          <span
            className={`pointer-events-none absolute z-40 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold shadow-md ${dropHintPosCls} ${
              dark
                ? 'border-amber-400/45 bg-[#151924] text-amber-200'
                : 'border-[#D9C3AC] bg-[#FFFDF9] text-[#8B4F1E]'
            }`}
          >
            {dropTarget?.alt
              ? `${t.miniHud.dropDelegateHint} @${snap.spec.name}`
              : `${t.miniHud.dropFeedHint} ${snap.spec.name}`}
          </span>
        )}
        {showRing && (
          <QuotaMiniRing
            usedPercent={snap.quotaPercentUsed}
            accent={snap.spec.accent}
            size={ringSize}
            dark={dark}
            alabaster={alabaster}
          />
        )}
        <LivingAgentBot
          agentId={snap.agentId}
          mood={effectiveMood}
          artStyle={settings.artStyle}
          dark={dark}
          alabaster={alabaster}
          size={botSize}
          eyeOffset={eye}
          animOverride={animOverride}
          deepseekPersona={settings.deepseekPersona}
          customSvg={snap.customSvg}
          accentColor={snap.spec.accent}
        />
        {isMultiSelected ? (
          <span
            className="pointer-events-none absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full font-mono text-[9px] font-bold text-white shadow-2xs"
            style={{ backgroundColor: skinTokens.accentHex }}
          >
            {multiOrder + 1}
          </span>
        ) : snap.activeSubTopicCount > 0 ? (
          <span
            className={`pointer-events-none absolute -top-1 -right-1 rounded-full px-1 font-mono text-[8.5px] font-bold leading-tight ${
              dark
                ? 'bg-sky-500/30 text-sky-200 ring-1 ring-sky-400/45'
                : alabaster
                  ? 'bg-[#F8EFE5] text-[#8B4F1E] ring-1 ring-[#D9C3AC]'
                  : 'bg-sky-50 text-sky-700 ring-1 ring-sky-200/95'
            }`}
          >
            ⑂{snap.activeSubTopicCount}
          </span>
        ) : (
          hasLiveBadge && (
            <span
              className={`pointer-events-none absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ${
                dark ? 'ring-[#131722]' : alabaster ? 'ring-[#FFFDF9]' : 'ring-white'
              } ${snap.mood === 'approval' ? 'bg-amber-500 animate-pulse' : 'animate-pulse'}`}
              style={
                snap.mood === 'approval' ? undefined : { backgroundColor: skinTokens.accentHex }
              }
            />
          )
        )}
        {isSpeaking && (
          <VectorEqualizerBadge accent={snap.spec.accent} dark={dark} alabaster={alabaster} />
        )}
        {showPill && (
          <span
            className={`pointer-events-none absolute -bottom-1.5 rounded-full px-1 font-mono text-[9px] font-semibold leading-tight ${
              dark
                ? 'bg-slate-900 text-slate-200 ring-1 ring-white/15'
                : alabaster
                  ? 'bg-[#FFFDF9] text-[#3F3A33] ring-1 ring-[#E5DEC9]'
                  : 'bg-white text-slate-700 ring-1 ring-slate-200'
            }`}
          >
            {100 - (snap.quotaPercentUsed ?? 0)}%
          </span>
        )}
      </button>
    );
  };

  const renderInlineTelemetryChip = (snap: MiniHudAgentSnapshot | null) => {
    if (!snap?.telemetry) return null;
    const tInfo = snap.telemetry;
    return (
      <span className="inline-flex items-center gap-1 truncate font-mono text-[10px]">
        <span className="font-sans font-medium">{isZh ? tInfo.verbZh : tInfo.verbEn}</span>
        {tInfo.target && <span className="truncate opacity-85">{tInfo.target}</span>}
        {(tInfo.additions > 0 || tInfo.deletions > 0) && (
          <span className="inline-flex shrink-0 items-center gap-0.5 font-semibold">
            {tInfo.additions > 0 && (
              <span className="text-emerald-600 dark:text-emerald-400">+{tInfo.additions}</span>
            )}
            {tInfo.deletions > 0 && (
              <span className="text-rose-600 dark:text-rose-400">-{tInfo.deletions}</span>
            )}
          </span>
        )}
      </span>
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
          ? skinTokens.accentBtnCls
          : dark
            ? 'border-white/14 bg-white/8 text-sky-400 hover:bg-white/14'
            : alabaster
              ? 'border-[#E5DEC9] bg-[#F6F4EF] text-[#9A5B25] hover:bg-[#EFEAE0]'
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
                : alabaster
                  ? 'bg-[#F8EFE5] text-[#8B4F1E] ring-1 ring-[#D9C3AC]'
                  : 'bg-sky-100 text-sky-700 ring-1 ring-sky-300/90'
              : dark
                ? 'bg-white/14 text-slate-200 ring-1 ring-white/20'
                : alabaster
                  ? 'bg-[#F6F4EF] text-[#5C554C] ring-1 ring-[#E5DEC9]'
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
        dark
          ? 'text-slate-500 hover:text-slate-300'
          : alabaster
            ? 'text-[#B8B0A2] hover:text-[#6B645B]'
            : 'text-slate-300 hover:text-slate-500'
      }`}
    >
      {isVerticalEdge ? (
        <GripHorizontal className="h-3.5 w-3.5" />
      ) : (
        <GripVertical className="h-3.5 w-3.5" />
      )}
    </div>
  );

  const renderFormBody = () => {
    const form = settings.formFactor;

    // #1 Edge Capsule
    if (form === 'edge-capsule') {
      const capsuleBotSize = isCrowded ? 22 : 26;
      return (
        <div
          className={`flex items-center rounded-full border backdrop-blur-2xl transition-all duration-200 ${shellCls} ${
            isCrowded ? 'gap-1 p-1.5' : 'gap-1.5 p-2'
          } ${isVerticalEdge ? 'max-h-[580px] flex-col' : 'max-w-[740px] flex-row'}`}
        >
          {dragHandle}
          {snapshots.map((s, idx) => renderSlotButton(s, idx, capsuleBotSize))}
          <span className={`${isVerticalEdge ? 'h-px w-6' : 'h-6 w-px'} bg-current opacity-10`} />
          {hubTriggerButton(true)}
        </div>
      );
    }

    // #2 Dynamic Island — includes live ACP tool & +N -M diff ticker
    if (form === 'dynamic-island') {
      const islandBotSize = isCrowded ? 22 : 25;
      const chatTurn =
        collabScene?.mode === 'group' && collabScene.liveDialogue?.length
          ? collabScene.liveDialogue[collabScene.liveDialogue.length - 1]
          : null;
      return (
        <div
          className={`flex items-center gap-2 rounded-full border backdrop-blur-2xl transition-all ${shellCls} ${
            isVerticalEdge
              ? 'max-h-[580px] flex-col px-2 py-2.5'
              : 'max-w-[780px] flex-row px-3 py-2'
          }`}
        >
          {dragHandle}
          <div
            className={`flex items-center ${isCrowded ? 'gap-1' : 'gap-1.5'} ${
              isVerticalEdge ? 'flex-col' : 'flex-row'
            }`}
          >
            {snapshots.map((s, idx) => renderSlotButton(s, idx, islandBotSize))}
          </div>
          {!isVerticalEdge && (chatTurn || primarySnap) && (
            <button
              type="button"
              onClick={() =>
                primarySnap?.activeTaskId && onOpenTask
                  ? onOpenTask(primarySnap.activeTaskId)
                  : onToggleOverview
                    ? onToggleOverview()
                    : primarySnap && onSelectAgent(primarySnap.agentId)
              }
              className="hidden max-w-[184px] border-l border-current/12 pl-3 text-left transition hover:opacity-85 sm:block"
            >
              <div className="flex items-center gap-1.5 text-[11px] font-semibold leading-tight">
                <MoodStatusDot
                  mood={chatTurn ? 'working' : (primarySnap?.mood ?? 'idle')}
                  accentHex={skinTokens.accentHex}
                />
                <span className="truncate">
                  {chatTurn ? `${chatTurn.senderName}` : primarySnap?.spec.name}
                </span>
              </div>
              <div className="mt-0.5 truncate text-[10px] opacity-80">
                {chatTurn
                  ? chatTurn.text
                  : primarySnap?.telemetry
                    ? renderInlineTelemetryChip(primarySnap)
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

    // #3 Desk Pet Strip
    if (form === 'desk-pet-strip') {
      const petSize = isCrowded ? 28 : 34;
      return (
        <div
          className={`flex items-center px-2 py-1 ${isCrowded ? 'gap-2' : 'gap-3'} ${
            isVerticalEdge ? 'flex-col' : 'flex-row items-end'
          }`}
        >
          {dragHandle && (
            <div className="opacity-45 transition-opacity hover:opacity-100">{dragHandle}</div>
          )}
          {snapshots.map((s, idx) => {
            const { eye, animOverride, isSpeaking } = resolveBotEyeAndAnim(s, idx);
            const isTapped = tappedAgent?.id === s.agentId;
            const isDropOver = dropTarget?.id === s.agentId;
            const multiOrder = multiSelectedAgentIds.indexOf(s.agentId);
            return (
              <button
                key={s.agentId}
                type="button"
                data-hud-slot={s.agentId}
                onClick={(e) => handleBotClick(s.agentId, e)}
                onDragEnter={(e) => handleSlotDragOver(s.agentId, e)}
                onDragOver={(e) => handleSlotDragOver(s.agentId, e)}
                onDragLeave={(e) => handleSlotDragLeave(s.agentId, e)}
                onDrop={(e) => void handleSlotDrop(s.agentId, e)}
                title={`${s.spec.name} · ${formatTelemetryLine(s) || (isZh ? s.spec.actionsZh[s.mood] : s.spec.actionsEn[s.mood])}`}
                className={`group relative flex shrink-0 flex-col items-center transition-transform hover:-translate-y-1 ${
                  isTapped ? 'phb-tap-pop' : ''
                } ${isDropOver ? 'phb-drop-pulse' : ''}`}
              >
                <span
                  className={`pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-medium opacity-0 shadow-xs transition-opacity group-hover:opacity-100 ${
                    dark
                      ? 'bg-[#141722]/94 text-slate-100 ring-1 ring-white/15'
                      : alabaster
                        ? 'bg-[#FFFDF9]/96 text-[#1F1D1A] ring-1 ring-[#E5DEC9]'
                        : 'bg-white/96 text-slate-800 ring-1 ring-slate-200'
                  }`}
                >
                  {s.spec.name}
                </span>
                {isSpeaking && (
                  <VectorEqualizerBadge accent={s.spec.accent} dark={dark} alabaster={alabaster} />
                )}
                <LivingAgentBot
                  agentId={s.agentId}
                  mood={isDropOver ? 'playful' : s.mood}
                  artStyle={settings.artStyle}
                  dark={dark}
                  alabaster={alabaster}
                  size={petSize}
                  eyeOffset={eye}
                  animOverride={animOverride}
                  deepseekPersona={settings.deepseekPersona}
                  customSvg={s.customSvg}
                  accentColor={s.spec.accent}
                />
                {multiOrder >= 0 ? (
                  <span
                    className="pointer-events-none absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full font-mono text-[9px] font-bold text-white"
                    style={{ backgroundColor: skinTokens.accentHex }}
                  >
                    {multiOrder + 1}
                  </span>
                ) : (
                  s.activeSubTopicCount > 0 && (
                    <span className="pointer-events-none absolute -top-1 -right-1 rounded-full bg-[#F8EFE5] px-1 font-mono text-[8.5px] font-bold text-[#8B4F1E] ring-1 ring-[#D9C3AC]">
                      ⑂{s.activeSubTopicCount}
                    </span>
                  )
                )}
                <span className="mt-0.5 h-1 w-5 rounded-full bg-slate-900/14 blur-[1.5px]" />
              </button>
            );
          })}
          <div className={isVerticalEdge ? 'mt-0.5' : 'mb-1'}>{hubTriggerButton(true)}</div>
        </div>
      );
    }

    // #4 Magnetic Dial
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
      const stepRad = outerCount <= 1 ? 1 : (spanDeg * Math.PI) / 180 / (outerCount - 1);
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

      const placeArcSlots = (
        items: MiniHudAgentSnapshot[],
        radius: number,
        arcSpan: number,
        baseIndex = 0
      ) =>
        items.map((s, idx) => {
          const offsetDeg =
            items.length <= 1 ? 0 : -arcSpan / 2 + (idx / (items.length - 1)) * arcSpan;
          const rad = ((baseDeg + offsetDeg) * Math.PI) / 180;
          const px = cx + Math.cos(rad) * radius - slotSize / 2;
          const py = cy + Math.sin(rad) * radius - slotSize / 2;
          return (
            <div
              key={s.agentId}
              className="absolute"
              style={{ left: Math.round(px), top: Math.round(py) }}
            >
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
              stroke={skinTokens.borderHex}
              strokeWidth={1}
            />
            <circle
              cx={cx}
              cy={cy}
              r={innerArcRadius}
              fill="none"
              stroke={skinTokens.borderHex}
              strokeOpacity={0.7}
              strokeWidth={1}
            />
          </svg>

          {placeArcSlots(outerItems, arcRadius, spanDeg, 0)}
          {innerItems.length > 0 &&
            placeArcSlots(
              innerItems,
              innerArcRadius,
              Math.min(112, innerItems.length * 24),
              outerItems.length
            )}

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

    // #5 Orbit Cluster — smooth Porcelain Silk spokes + luminous traveling pearls (no marching ants)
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
          : Math.min(
              68,
              Math.max(54, Math.ceil(minSatChord / (2 * Math.sin(Math.PI / satellites.length))))
            );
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
              stroke={skinTokens.borderHex}
              strokeWidth={1}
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
              const spokeId = `${uid}-spoke-${s.agentId}`;
              return (
                <g key={s.agentId}>
                  <path
                    id={spokeId}
                    d={`M ${cPos} ${cPos} L ${x2} ${y2}`}
                    fill="none"
                    stroke={active ? s.spec.accent : skinTokens.borderHex}
                    strokeOpacity={active ? 0.55 : 0.65}
                    strokeWidth={active ? 1.5 : 0.9}
                  />
                  {active && (
                    <circle r={2.3} fill={s.spec.accent}>
                      <animateMotion
                        dur="1.9s"
                        repeatCount="indefinite"
                        keyPoints="0;1"
                        keyTimes="0;1"
                        calcMode="spline"
                        keySplines="0.35 0 0.25 1"
                      >
                        <mpath href={`#${spokeId}`} />
                      </animateMotion>
                    </circle>
                  )}
                </g>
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

    // #6 Liquid Mercury Drop
    if (form === 'mercury-drop') {
      const split =
        hovered ||
        Boolean(selectedAgentId) ||
        multiSelectedAgentIds.length > 0 ||
        Boolean(dropTarget) ||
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
            {split && (
              <div className={isVerticalEdge ? 'mt-1.5' : 'ml-1.5'}>{hubTriggerButton(true)}</div>
            )}
          </div>
        </div>
      );
    }

    // #7 Fanned Card Deck
    if (form === 'fanned-deck') {
      const fanned =
        hovered ||
        Boolean(selectedAgentId) ||
        multiSelectedAgentIds.length > 0 ||
        Boolean(dropTarget) ||
        panelOpen ||
        (collabScene && collabScene.mode !== 'none') ||
        previewMode;
      const mid = (snapshots.length - 1) / 2;
      const spreadScale = snapshots.length > 7 ? Math.max(0.55, 7 / snapshots.length) : 1;
      if (isVerticalEdge) {
        return (
          <div className="flex flex-col items-center justify-center gap-1.5 py-2">
            {dragHandle && (
              <div className="opacity-50 transition-opacity hover:opacity-100">{dragHandle}</div>
            )}
            <div className="flex flex-col items-center justify-center">
              {snapshots.map((s, idx) => {
                const offset = idx - mid;
                const rot = fanned ? offset * 4.5 * spreadScale : offset * 1.4;
                const ty = fanned ? offset * 3 * spreadScale : offset * -16;
                const { eye, animOverride } = resolveBotEyeAndAnim(s, idx);
                return (
                  <button
                    key={s.agentId}
                    type="button"
                    data-hud-slot={s.agentId}
                    onClick={(e) => handleBotClick(s.agentId, e)}
                    onDragEnter={(e) => handleSlotDragOver(s.agentId, e)}
                    onDragOver={(e) => handleSlotDragOver(s.agentId, e)}
                    onDragLeave={(e) => handleSlotDragLeave(s.agentId, e)}
                    onDrop={(e) => void handleSlotDrop(s.agentId, e)}
                    className={`relative flex h-[46px] w-[52px] flex-col items-center justify-center rounded-xl border backdrop-blur-2xl transition-all duration-300 hover:z-30 hover:scale-105 ${shellCls}`}
                    style={{
                      transform: `translateY(${ty}px) rotate(${rot}deg)`,
                      zIndex: selectedAgentId === s.agentId ? 30 : idx + 1,
                      borderLeftWidth: 2.5,
                      borderLeftColor: s.spec.accent
                    }}
                  >
                    <LivingAgentBot
                      agentId={s.agentId}
                      mood={dropTarget?.id === s.agentId ? 'playful' : s.mood}
                      artStyle={settings.artStyle}
                      dark={dark}
                      alabaster={alabaster}
                      size={isCrowded ? 23 : 26}
                      eyeOffset={eye}
                      animOverride={animOverride}
                      deepseekPersona={settings.deepseekPersona}
                      customSvg={s.customSvg}
                      accentColor={s.spec.accent}
                    />
                  </button>
                );
              })}
            </div>
            {hubTriggerButton(true)}
          </div>
        );
      }
      return (
        <div className="flex items-end justify-center gap-2 px-3 py-2">
          {dragHandle && (
            <div className="mb-3 opacity-50 transition-opacity hover:opacity-100">{dragHandle}</div>
          )}
          <div className="flex items-end justify-center">
            {snapshots.map((s, idx) => {
              const offset = idx - mid;
              const rot = fanned ? offset * 6 * spreadScale : offset * 1.8;
              const tx = fanned ? offset * 6 * spreadScale : offset * -14;
              const ty = fanned ? Math.abs(offset) * 2.2 * spreadScale : 0;
              const { eye, animOverride } = resolveBotEyeAndAnim(s, idx);
              return (
                <button
                  key={s.agentId}
                  type="button"
                  data-hud-slot={s.agentId}
                  onClick={(e) => handleBotClick(s.agentId, e)}
                  onDragEnter={(e) => handleSlotDragOver(s.agentId, e)}
                  onDragOver={(e) => handleSlotDragOver(s.agentId, e)}
                  onDragLeave={(e) => handleSlotDragLeave(s.agentId, e)}
                  onDrop={(e) => void handleSlotDrop(s.agentId, e)}
                  className={`relative flex h-[58px] w-[50px] flex-col items-center justify-center rounded-xl border pt-1 backdrop-blur-2xl transition-all duration-300 hover:z-30 hover:-translate-y-2 ${shellCls}`}
                  style={{
                    transform: `translate(${tx}px, ${ty}px) rotate(${rot}deg)`,
                    zIndex: selectedAgentId === s.agentId ? 30 : idx + 1,
                    borderTopWidth: 2.5,
                    borderTopColor: s.spec.accent
                  }}
                >
                  <LivingAgentBot
                    agentId={s.agentId}
                    mood={dropTarget?.id === s.agentId ? 'playful' : s.mood}
                    artStyle={settings.artStyle}
                    dark={dark}
                    alabaster={alabaster}
                    size={isCrowded ? 24 : 28}
                    eyeOffset={eye}
                    animOverride={animOverride}
                    deepseekPersona={settings.deepseekPersona}
                    customSvg={s.customSvg}
                    accentColor={s.spec.accent}
                  />
                  <span className="mt-0.5 max-w-[42px] truncate text-[9px] font-medium opacity-75">
                    {s.spec.name}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="mb-2.5">{hubTriggerButton(true)}</div>
        </div>
      );
    }

    // #8 Split-Flap Placard — displays live ACP tool & +N -M diff ticker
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
        <div
          className={`flex w-[102px] flex-col items-center gap-2 rounded-2xl border p-2.5 backdrop-blur-2xl ${shellCls}`}
        >
          {featured && renderSlotButton(featured, 0, 28)}
          {featured?.telemetry && (
            <div className="w-full truncate text-center font-mono text-[9px] opacity-80">
              {renderInlineTelemetryChip(featured)}
            </div>
          )}
          <div className="grid w-full grid-cols-2 gap-1">
            {snapshots.map((s) => (
              <button
                key={s.agentId}
                type="button"
                data-hud-slot={featured?.agentId === s.agentId ? undefined : s.agentId}
                onClick={(e) => handleBotClick(s.agentId, e)}
                className={`relative overflow-hidden rounded-md px-1 py-0.5 text-center font-mono text-[9.5px] font-semibold uppercase tracking-tight transition ${
                  selectedAgentId === s.agentId || featured?.agentId === s.agentId
                    ? skinTokens.accentBtnCls
                    : dark
                      ? 'bg-white/6 text-slate-300 hover:bg-white/12'
                      : alabaster
                        ? 'bg-[#F6F4EF] text-[#5C554C] hover:bg-[#EFEAE0]'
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
      <div
        className={`flex max-w-[740px] items-center gap-2.5 rounded-2xl border px-3 py-2 backdrop-blur-2xl ${shellCls}`}
      >
        {dragHandle}
        {featured && renderSlotButton(featured, 0, 28)}
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-1">
            {snapshots.map((s) => (
              <button
                key={s.agentId}
                type="button"
                data-hud-slot={featured?.agentId === s.agentId ? undefined : s.agentId}
                onClick={(e) => handleBotClick(s.agentId, e)}
                className={`relative overflow-hidden rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-tight transition ${
                  selectedAgentId === s.agentId || featured?.agentId === s.agentId
                    ? skinTokens.accentBtnCls
                    : dark
                      ? 'bg-white/6 text-slate-300 hover:bg-white/12'
                      : alabaster
                        ? 'bg-[#F6F4EF] text-[#5C554C] hover:bg-[#EFEAE0]'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                <span className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-black/10" />
                {s.spec.name.slice(0, 4)}
              </button>
            ))}
          </div>
          {featured && (
            <div className="flex items-center justify-between gap-3 font-mono text-[10px] opacity-80">
              <span className="max-w-[188px] truncate">
                {chatTurn
                  ? `${chatTurn.senderName}: ${chatTurn.text}`
                  : featured.telemetry
                    ? renderInlineTelemetryChip(featured)
                    : isZh
                      ? featured.spec.actionsZh[featured.mood]
                      : featured.spec.actionsEn[featured.mood]}
              </span>
              {featured.quotaPercentUsed !== null && (
                <span>{100 - featured.quotaPercentUsed}%</span>
              )}
            </div>
          )}
        </div>
        {hubTriggerButton(true)}
      </div>
    );
  };

  // Focus-Aware 4px Magnetic Breathing Porcelain Edge Line
  if (isFolded) {
    const edgeGlow = approvalCount > 0 ? '#D97706' : skinTokens.accentHex;
    const alignCls =
      settings.edge === 'right'
        ? 'justify-end pr-0 pl-2.5 py-2'
        : settings.edge === 'left'
          ? 'justify-start pl-0 pr-2.5 py-2'
          : settings.edge === 'top'
            ? 'items-start pt-0 pb-2.5 px-2'
            : 'items-end pb-0 pt-2.5 px-2';
    return (
      <div
        ref={containerRef}
        data-hud-interactive="true"
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        title={t.miniHud.zenFoldToggle}
        className={`inline-flex shrink-0 cursor-pointer items-center ${alignCls}`}
      >
        <span
          className={`rounded-full transition-all duration-300 ${
            isVerticalEdge ? 'phb-zen-breathe-v' : 'phb-zen-breathe-h'
          }`}
          style={{
            width: isVerticalEdge ? 4 : 76,
            height: isVerticalEdge ? 76 : 4,
            background: dark
              ? `linear-gradient(${isVerticalEdge ? '180deg' : '90deg'}, rgba(56,189,248,0.25), ${edgeGlow}, rgba(56,189,248,0.25))`
              : alabaster
                ? `linear-gradient(${isVerticalEdge ? '180deg' : '90deg'}, #E5DEC9, ${edgeGlow}, #E5DEC9)`
                : `linear-gradient(${isVerticalEdge ? '180deg' : '90deg'}, #CBD5E1, ${edgeGlow}, #CBD5E1)`,
            boxShadow: `0 0 10px ${edgeGlow}44`
          }}
        />
      </div>
    );
  }

  // Floating Live Tool & Diff Micro-Telemetry Pill for dock forms that don't already have an inline ticker.
  // Suppressed whenever Activity Toasts are visible so the two never overlap!
  const showFloatingTelemetryPill =
    !panelOpen &&
    !previewMode &&
    !suppressFloatingTelemetry &&
    Boolean(liveTelemetrySnap?.telemetry) &&
    settings.formFactor !== 'dynamic-island' &&
    settings.formFactor !== 'flip-placard';

  const floatingPillPosCls =
    settings.edge === 'left'
      ? 'left-full ml-2 top-1/2 -translate-y-1/2'
      : settings.edge === 'top'
        ? 'top-full mt-2 left-1/2 -translate-x-1/2'
        : settings.edge === 'bottom'
          ? 'bottom-full mb-2 left-1/2 -translate-x-1/2'
          : 'right-full mr-2 top-1/2 -translate-y-1/2';

  const filamentColor = collabScene?.mode === 'handoff' ? '#2E6F5E' : skinTokens.accentHex;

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
      className={`relative inline-flex shrink-0 select-none items-center justify-center transition-opacity duration-200 ${
        !previewMode && onDragHandlePointerDown ? 'cursor-grab active:cursor-grabbing' : ''
      }`}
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

      {/* Floating Live ACP Tool & +N -M Diff Micro-Telemetry Pill */}
      {showFloatingTelemetryPill && liveTelemetrySnap && (
        <button
          type="button"
          onClick={() =>
            liveTelemetrySnap.activeTaskId && onOpenTask
              ? onOpenTask(liveTelemetrySnap.activeTaskId)
              : onSelectAgent(liveTelemetrySnap.agentId)
          }
          className={`phb-toast-spring absolute z-20 inline-flex max-w-[196px] items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[10.5px] backdrop-blur-xl transition hover:scale-102 ${floatingPillPosCls} ${shellCls}`}
        >
          <span
            className="h-1.5 w-1.5 shrink-0 rounded-full animate-pulse"
            style={{ backgroundColor: liveTelemetrySnap.spec.accent }}
          />
          <span className="font-semibold">{liveTelemetrySnap.spec.name}</span>
          <span className="opacity-40">·</span>
          {renderInlineTelemetryChip(liveTelemetrySnap)}
        </button>
      )}

      {/* Live Porcelain Silk Filament Collaboration Arc across HUD slots */}
      {arcPoints && collabScene && (
        <svg
          className="pointer-events-none absolute inset-0 z-30 h-full w-full overflow-visible"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={`${uid}-hud-silk`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={filamentColor} stopOpacity={0.18} />
              <stop offset="50%" stopColor={filamentColor} stopOpacity={0.86} />
              <stop offset="100%" stopColor={filamentColor} stopOpacity={0.22} />
            </linearGradient>
            <radialGradient id={`${uid}-hud-pearl`}>
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="48%" stopColor={filamentColor} />
              <stop offset="100%" stopColor={filamentColor} stopOpacity={0} />
            </radialGradient>
          </defs>

          {/* Hairline porcelain guide */}
          <path
            d={`M ${arcPoints.x1} ${arcPoints.y1} Q ${arcPoints.cx} ${arcPoints.cy} ${arcPoints.x2} ${arcPoints.y2}`}
            fill="none"
            stroke={skinTokens.borderHex}
            strokeWidth={1}
          />

          {/* Flowing tapered silk filament */}
          <path
            id={arcPathId}
            d={`M ${arcPoints.x1} ${arcPoints.y1} Q ${arcPoints.cx} ${arcPoints.cy} ${arcPoints.x2} ${arcPoints.y2}`}
            fill="none"
            stroke={`url(#${uid}-hud-silk)`}
            strokeWidth={2}
            strokeLinecap="round"
            strokeDasharray="60 120"
            className="phb-silk-dash"
          />

          {/* Arrival concentric ripple ring */}
          <circle
            cx={arcPoints.x2}
            cy={arcPoints.y2}
            r={12}
            fill="none"
            stroke={filamentColor}
            strokeWidth={1.3}
            className="phb-silk-arrival"
          />

          {/* Spline-eased luminous pearl */}
          <g>
            <circle r={6.5} fill={`url(#${uid}-hud-pearl)`} />
            <circle r={2.5} fill="#FFFDF9" stroke={filamentColor} strokeWidth={1.1} />
            <animateMotion
              dur="2.1s"
              repeatCount="indefinite"
              keyPoints="0;1"
              keyTimes="0;1"
              calcMode="spline"
              keySplines="0.32 0 0.22 1"
            >
              <mpath href={`#${arcPathId}`} />
            </animateMotion>
          </g>
        </svg>
      )}
    </div>
  );
}
