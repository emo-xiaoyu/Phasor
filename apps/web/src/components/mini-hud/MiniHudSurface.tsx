import type { MiniHudSettings } from '@phasor/protocol';
import { GripHorizontal, GripVertical, Layers, Sparkles } from 'lucide-react';
import { type PointerEvent as ReactPointerEvent, useId, useMemo, useRef, useState } from 'react';
import { useI18n } from '../../i18n';
import { LivingAgentBot, useCursorEyeOffset } from './LivingAgentBot';
import type { MiniHudAgentSnapshot } from './living-bot-meta';

export interface MiniHudSurfaceProps {
  snapshots: MiniHudAgentSnapshot[];
  settings: MiniHudSettings;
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
  return (
    formFactor === 'magnetic-dial' ||
    formFactor === 'folded-spine' ||
    formFactor === 'folded-bookmark' ||
    formFactor === 'piano-keys' ||
    formFactor === 'prism-curtain'
  );
}

export function MiniHudSurface({
  snapshots,
  settings,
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
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const rawId = useId();
  const gooId = useMemo(() => `phm-goo-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`, [rawId]);

  const eyeOffset = useCursorEyeOffset(containerRef, settings.eyeTracking);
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

  const isFolded = settings.autoFoldIdle && activeCount === 0 && !hovered && !selectedAgentId && !panelOpen;
  const shellCls = dark
    ? 'bg-[#121622]/94 border-white/14 text-slate-100 shadow-[0_14px_38px_rgba(0,0,0,0.48),inset_0_1px_0_rgba(255,255,255,0.08)]'
    : 'bg-white/95 border-slate-200/95 text-slate-900 shadow-[0_12px_34px_rgba(15,23,42,0.12),inset_0_1px_0_rgba(255,255,255,0.9)]';
  const itemHoverCls = dark ? 'hover:bg-white/10' : 'hover:bg-slate-100/95';
  const itemActiveCls = dark
    ? 'bg-white/16 ring-1.5 ring-sky-400/50 shadow-xs'
    : 'bg-sky-50/90 ring-1.5 ring-sky-500/35 shadow-xs';
  const scaleFactor = Math.max(0.8, Math.min(1.25, settings.scale / 100));
  const opacityFactor = Math.max(0.4, Math.min(1, settings.opacity / 100));

  const flushRadiusCls =
    settings.edge === 'right'
      ? 'rounded-l-2xl rounded-r-none border-r-0'
      : settings.edge === 'left'
        ? 'rounded-r-2xl rounded-l-none border-l-0'
        : settings.edge === 'top'
          ? 'rounded-b-2xl rounded-t-none border-t-0'
          : 'rounded-t-2xl rounded-b-none border-b-0';

  const renderSlotButton = (snap: MiniHudAgentSnapshot, botSize = 26, extraCls = '') => {
    const selected = selectedAgentId === snap.agentId;
    const showRing = settings.quotaStyle === 'ring' && snap.quotaPercentUsed !== null;
    const showPill = settings.quotaStyle === 'pill' && snap.quotaPercentUsed !== null;
    const ringSize = botSize + 10;
    const actionLabel = isZh ? snap.spec.actionsZh[snap.mood] : snap.spec.actionsEn[snap.mood];
    const hasLiveBadge = snap.runningCount > 0 || snap.mood === 'approval';
    return (
      <button
        key={snap.agentId}
        type="button"
        onClick={() => onSelectAgent(snap.agentId)}
        title={`${snap.spec.name} · ${actionLabel}${snap.sessions.length > 0 ? ` (${snap.sessions.length})` : ''}`}
        className={`group relative inline-flex shrink-0 items-center justify-center rounded-full transition-all duration-200 hover:scale-108 active:scale-95 ${
          selected ? itemActiveCls : itemHoverCls
        } ${extraCls}`}
        style={{ width: ringSize, height: ringSize }}
      >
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
          mood={snap.mood}
          artStyle={settings.artStyle}
          dark={dark}
          size={botSize}
          eyeOffset={eyeOffset}
          deepseekPersona={settings.deepseekPersona}
          customSvg={snap.customSvg}
          accentColor={snap.spec.accent}
        />
        {hasLiveBadge && (
          <span
            className={`pointer-events-none absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ${
              dark ? 'ring-[#121622]' : 'ring-white'
            } ${snap.mood === 'approval' ? 'bg-amber-500 animate-pulse' : 'bg-sky-500 animate-pulse'}`}
          />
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

    // 1. Edge Capsule — vertical pill on left/right, horizontal pill on top/bottom
    if (form === 'edge-capsule') {
      return (
        <div
          className={`flex items-center gap-1.5 rounded-full border p-2 backdrop-blur-2xl transition-all duration-200 ${shellCls} ${
            isVerticalEdge ? 'flex-col' : 'flex-row'
          }`}
        >
          {dragHandle}
          {snapshots.map((s) => renderSlotButton(s, 26))}
          <span className={`${isVerticalEdge ? 'h-px w-6' : 'h-6 w-px'} bg-current opacity-10`} />
          {hubTriggerButton(true)}
        </div>
      );
    }

    // 2. Folded Optical Spine — flush glowing edge bar unfolding along the docked axis
    if (form === 'folded-spine') {
      const expanded = hovered || approvalCount > 0 || Boolean(selectedAgentId) || panelOpen || previewMode;
      const spineColor =
        approvalCount > 0 ? '#F59E0B' : activeCount > 0 ? '#0EA5E9' : dark ? '#64748B' : '#94A3B8';
      return (
        <div
          className={`flex items-center gap-2 border backdrop-blur-2xl transition-all duration-300 ${flushRadiusCls} ${shellCls} ${
            expanded ? (isVerticalEdge ? 'flex-col px-2 py-2.5' : 'flex-row px-3 py-2') : 'p-1.5'
          }`}
        >
          <span
            className="shrink-0 rounded-full transition-all duration-300"
            style={{
              width: isVerticalEdge ? (expanded ? 3 : 6) : expanded ? 18 : 52,
              height: isVerticalEdge ? (expanded ? 24 : 58) : expanded ? 3 : 6,
              backgroundColor: spineColor,
              boxShadow: activeCount > 0 || approvalCount > 0 ? `0 0 12px ${spineColor}88` : 'none'
            }}
          />
          {expanded && (
            <div className={`flex items-center gap-1.5 ${isVerticalEdge ? 'flex-col' : 'flex-row'}`}>
              {snapshots.map((s) => renderSlotButton(s, 26))}
              {hubTriggerButton(true)}
            </div>
          )}
        </div>
      );
    }

    // 3. Phasor Orb — luminous floating crystal sphere; tray expands vertically on left/right, horizontally on top/bottom
    if (form === 'phasor-orb') {
      const expanded = hovered || Boolean(selectedAgentId) || panelOpen || approvalCount > 0 || previewMode;
      return (
        <div
          className={`flex items-center gap-2 ${
            isVerticalEdge ? 'flex-col' : settings.edge === 'top' ? 'flex-row' : 'flex-row-reverse'
          }`}
        >
          <button
            type="button"
            onClick={() => (onToggleOverview ? onToggleOverview() : primarySnap && onSelectAgent(primarySnap.agentId))}
            onDoubleClick={onOpenMainWindow}
            className={`relative flex h-[50px] w-[50px] shrink-0 items-center justify-center rounded-full border backdrop-blur-2xl transition-transform hover:scale-105 ${shellCls}`}
          >
            <span
              className="pointer-events-none absolute inset-1.5 rounded-full opacity-25 blur-[2px]"
              style={{
                background: primarySnap
                  ? `radial-gradient(circle, ${primarySnap.spec.accent}, transparent 72%)`
                  : 'radial-gradient(circle, #0EA5E9, transparent 72%)'
              }}
            />
            {primarySnap ? (
              <LivingAgentBot
                agentId={primarySnap.agentId}
                mood={primarySnap.mood}
                artStyle={settings.artStyle}
                dark={dark}
                size={30}
                eyeOffset={eyeOffset}
                deepseekPersona={settings.deepseekPersona}
                customSvg={primarySnap.customSvg}
              />
            ) : (
              <Sparkles className="h-5 w-5 text-sky-500" />
            )}
            {(approvalCount > 0 || activeCount > 0) && (
              <span
                className={`absolute -top-0.5 -right-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] font-bold text-white ${
                  approvalCount > 0 ? 'bg-amber-500' : 'bg-sky-500'
                }`}
              >
                {approvalCount > 0 ? approvalCount : activeCount}
              </span>
            )}
          </button>

          {expanded && (
            <div
              className={`flex items-center gap-1.5 rounded-full border p-1.5 backdrop-blur-2xl ${shellCls} ${
                isVerticalEdge ? 'flex-col' : 'flex-row px-2.5'
              }`}
            >
              {snapshots.map((s) => renderSlotButton(s, 24))}
              <span className={`${isVerticalEdge ? 'h-px w-5' : 'h-5 w-px'} bg-current opacity-10`} />
              {hubTriggerButton(true)}
            </div>
          )}
        </div>
      );
    }

    // 4. Dynamic Island — adapts vertically on left/right, wide island pill on top/bottom
    if (form === 'dynamic-island') {
      return (
        <div
          className={`flex items-center gap-2 rounded-full border backdrop-blur-2xl transition-all ${shellCls} ${
            isVerticalEdge ? 'flex-col px-2 py-2.5' : 'flex-row px-3.5 py-2'
          }`}
        >
          {dragHandle}
          <div className={`flex items-center gap-1.5 ${isVerticalEdge ? 'flex-col' : 'flex-row'}`}>
            {snapshots.map((s) => renderSlotButton(s, 25))}
          </div>
          {!isVerticalEdge && primarySnap && (
            <button
              type="button"
              onClick={() => (onToggleOverview ? onToggleOverview() : onSelectAgent(primarySnap.agentId))}
              className="hidden max-w-[160px] border-l border-current/12 pl-3 text-left transition hover:opacity-80 sm:block"
            >
              <div className="flex items-center gap-1.5 text-[11px] font-semibold leading-tight">
                <MoodStatusDot mood={primarySnap.mood} />
                <span className="truncate">{primarySnap.spec.name}</span>
              </div>
              <div className="mt-0.5 truncate text-[10px] opacity-65">
                {primarySnap.activityText ||
                  (isZh ? primarySnap.spec.actionsZh[primarySnap.mood] : primarySnap.spec.actionsEn[primarySnap.mood])}
              </div>
            </button>
          )}
          {hubTriggerButton(true)}
        </div>
      );
    }

    // 5. Folded Bookmark — flush vertical ribbon on left/right, horizontal ribbon on top/bottom (never crushes panel!)
    if (form === 'folded-bookmark') {
      const expanded = hovered || Boolean(selectedAgentId) || panelOpen || previewMode;
      const accent = primarySnap?.spec.accent ?? '#0EA5E9';
      const accentBorderStyle =
        settings.edge === 'right'
          ? { borderLeftWidth: 3, borderLeftColor: accent }
          : settings.edge === 'left'
            ? { borderRightWidth: 3, borderRightColor: accent }
            : settings.edge === 'top'
              ? { borderBottomWidth: 3, borderBottomColor: accent }
              : { borderTopWidth: 3, borderTopColor: accent };
      return (
        <div
          className={`flex items-center gap-1.5 border backdrop-blur-2xl transition-all ${flushRadiusCls} ${shellCls} ${
            isVerticalEdge ? 'flex-col px-2 py-2.5' : 'flex-row px-3 py-2'
          }`}
          style={accentBorderStyle}
        >
          {primarySnap && renderSlotButton(primarySnap, 28)}
          {expanded && (
            <div
              className={`flex items-center gap-1.5 ${
                isVerticalEdge
                  ? 'flex-col border-t border-current/10 pt-1.5'
                  : 'flex-row border-l border-current/10 pl-2'
              }`}
            >
              {snapshots
                .filter((s) => s.agentId !== primarySnap?.agentId)
                .map((s) => renderSlotButton(s, 24))}
              {hubTriggerButton(true)}
            </div>
          )}
        </div>
      );
    }

    // 6. Wave Ribbon — optical equalizer ribbon adapting cleanly to vertical & horizontal edges
    if (form === 'wave-ribbon') {
      return (
        <div
          className={`flex items-center gap-2 rounded-2xl border backdrop-blur-2xl ${shellCls} ${
            isVerticalEdge ? 'flex-col px-2 py-2.5' : 'flex-row px-3.5 py-2'
          }`}
        >
          {dragHandle}
          <div className={`flex items-end gap-[3px] ${isVerticalEdge ? 'h-5 px-0.5' : 'h-6 pr-1'}`}>
            {[0, 1, 2, 3, 4, 5].map((bar) => (
              <span
                key={bar}
                className={activeCount > 0 ? 'phb-wave-bar w-[2.5px] rounded-full' : 'w-[2.5px] rounded-full opacity-35'}
                style={{
                  height: activeCount > 0 ? 10 + ((bar * 5) % 9) : 5,
                  backgroundColor: snapshots[bar % Math.max(1, snapshots.length)]?.spec.accent ?? '#0EA5E9',
                  animationDelay: `${bar * 95}ms`
                }}
              />
            ))}
          </div>
          <div className={`flex items-center gap-1.5 ${isVerticalEdge ? 'flex-col' : 'flex-row'}`}>
            {snapshots.map((s) => renderSlotButton(s, 25))}
          </div>
          {hubTriggerButton(true)}
        </div>
      );
    }

    // 7. Desk Pet Strip — borderless living mascots; tooltip is absolute so ZERO layout overflow/clipping!
    if (form === 'desk-pet-strip') {
      return (
        <div
          className={`flex items-center gap-3 px-2 py-1 ${
            isVerticalEdge ? 'flex-col' : 'flex-row items-end'
          }`}
        >
          {snapshots.map((s) => (
            <button
              key={s.agentId}
              type="button"
              onClick={() => onSelectAgent(s.agentId)}
              title={`${s.spec.name} · ${isZh ? s.spec.actionsZh[s.mood] : s.spec.actionsEn[s.mood]}`}
              className="group relative flex shrink-0 flex-col items-center transition-transform hover:-translate-y-1"
            >
              <span
                className={`pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-medium opacity-0 shadow-xs transition-opacity group-hover:opacity-100 ${
                  dark ? 'bg-[#141722]/92 text-slate-100 ring-1 ring-white/15' : 'bg-white/96 text-slate-800 ring-1 ring-slate-200'
                }`}
              >
                {s.spec.name}
              </span>
              <LivingAgentBot
                agentId={s.agentId}
                mood={s.mood}
                artStyle={settings.artStyle}
                dark={dark}
                size={34}
                eyeOffset={eyeOffset}
                deepseekPersona={settings.deepseekPersona}
                customSvg={s.customSvg}
                accentColor={s.spec.accent}
              />
              <span className="mt-0.5 h-1 w-5 rounded-full bg-slate-900/16 blur-[1.5px]" />
            </button>
          ))}
          <div className={isVerticalEdge ? 'mt-0.5' : 'mb-1'}>{hubTriggerButton(true)}</div>
        </div>
      );
    }

    // 8. Magnetic Dial — precision anti-overlap half-moon arc dial (supports all 4 edges + dual-track for 9-12 bots)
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

      const placeArcSlots = (items: MiniHudAgentSnapshot[], radius: number, arcSpan: number) =>
        items.map((s, idx) => {
          const offsetDeg =
            items.length <= 1 ? 0 : -arcSpan / 2 + (idx / (items.length - 1)) * arcSpan;
          const rad = ((baseDeg + offsetDeg) * Math.PI) / 180;
          const px = cx + Math.cos(rad) * radius - slotSize / 2;
          const py = cy + Math.sin(rad) * radius - slotSize / 2;
          return (
            <div key={s.agentId} className="absolute" style={{ left: Math.round(px), top: Math.round(py) }}>
              {renderSlotButton(s, botSize)}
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

          {placeArcSlots(outerItems, arcRadius, spanDeg)}
          {innerItems.length > 0 && placeArcSlots(innerItems, innerArcRadius, Math.min(112, innerItems.length * 24))}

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

    // 9. Orbit Cluster — dynamic anti-overlap coordinator core + orbital partner ring
    if (form === 'orbit-cluster') {
      const center = primarySnap ?? snapshots[0];
      const satellites = snapshots.filter((s) => s.agentId !== center?.agentId).slice(0, 8);
      const satBot = 22;
      const satSlot = satBot + 10; // 32px
      const minSatChord = satSlot + 8; // 40px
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
              const active = s.mood === 'working' || s.mood === 'thinking' || s.mood === 'approval';
              return (
                <line
                  key={s.agentId}
                  x1={cPos}
                  y1={cPos}
                  x2={x2}
                  y2={y2}
                  stroke={active ? s.spec.accent : dark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.07)'}
                  strokeWidth={active ? 1.5 : 1}
                  strokeDasharray={active ? '4 3' : undefined}
                />
              );
            })}
          </svg>
          {center && renderSlotButton(center, 30, 'z-10')}
          {satellites.map((s, idx) => {
            const rad = ((idx / Math.max(1, satellites.length)) * 360 - 90) * (Math.PI / 180);
            const left = Math.round(cPos + Math.cos(rad) * orbitR - satSlot / 2);
            const top = Math.round(cPos + Math.sin(rad) * orbitR - satSlot / 2);
            return (
              <div key={s.agentId} className="absolute" style={{ left, top }}>
                {renderSlotButton(s, satBot)}
              </div>
            );
          })}
        </div>
      );
    }

    // 10. Industrial Caliper — vertical vernier ruler on left/right, horizontal ruler on top/bottom
    if (form === 'industrial-caliper') {
      if (isVerticalEdge) {
        return (
          <div className={`flex flex-col items-center gap-1.5 rounded-2xl border px-2 py-2.5 backdrop-blur-2xl ${shellCls}`}>
            <span className="font-mono text-[8.5px] tracking-wider opacity-60">
              {activeCount}/{snapshots.length}
            </span>
            <div className="flex flex-col items-center gap-1.5">
              {snapshots.map((s) => (
                <div key={s.agentId} className="flex items-center gap-1.5">
                  <span className="h-px w-2 bg-current opacity-25" />
                  {renderSlotButton(s, 24)}
                  <span className="w-6 font-mono text-[9px] tabular-nums opacity-65">
                    {s.quotaPercentUsed !== null ? `${100 - s.quotaPercentUsed}%` : '--'}
                  </span>
                </div>
              ))}
            </div>
            {hubTriggerButton(true)}
          </div>
        );
      }
      return (
        <div className={`rounded-2xl border px-3.5 py-2 backdrop-blur-2xl ${shellCls}`}>
          <div className="mb-1 flex items-center justify-between gap-4 font-mono text-[9.5px] opacity-65">
            <span>{'PHASOR // VERNIER'}</span>
            <span className="tabular-nums">
              {activeCount}/{snapshots.length} ACT · {totalSessions} SES
            </span>
          </div>
          <div className="mb-1.5 flex h-1.5 w-full items-end justify-between opacity-30">
            {Array.from({ length: 21 }).map((_, i) => (
              <span key={i} className={`w-px bg-current ${i % 5 === 0 ? 'h-full' : 'h-1/2'}`} />
            ))}
          </div>
          <div className="flex items-center gap-2">
            {snapshots.map((s) => (
              <div key={s.agentId} className="flex min-w-[38px] flex-col items-center gap-0.5">
                {renderSlotButton(s, 24)}
                <span className="font-mono text-[9px] tabular-nums opacity-65">
                  {s.quotaPercentUsed !== null ? `${100 - s.quotaPercentUsed}%` : '--'}
                </span>
              </div>
            ))}
            {hubTriggerButton(true)}
          </div>
        </div>
      );
    }

    // 11. Liquid Mercury Drop — vertical metaball drop on left/right, horizontal on top/bottom
    if (form === 'mercury-drop') {
      const split = hovered || Boolean(selectedAgentId) || panelOpen || activeCount > 0 || previewMode;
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
                  {renderSlotButton(s, 26)}
                </div>
              </div>
            ))}
            {split && <div className={isVerticalEdge ? 'mt-1.5' : 'ml-1.5'}>{hubTriggerButton(true)}</div>}
          </div>
        </div>
      );
    }

    // 12. Edge Piano Keys — vertical keys on left/right, horizontal keys on top/bottom
    if (form === 'piano-keys') {
      if (!isVerticalEdge) {
        const isTop = settings.edge === 'top';
        return (
          <div className={`flex flex-row gap-1.5 ${isTop ? 'items-start' : 'items-end'}`}>
            {snapshots.map((s, idx) => {
              const active =
                s.mood === 'working' ||
                s.mood === 'thinking' ||
                s.mood === 'approval' ||
                selectedAgentId === s.agentId ||
                hoveredIdx === idx;
              return (
                <button
                  key={s.agentId}
                  type="button"
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  onClick={() => onSelectAgent(s.agentId)}
                  className={`flex w-[58px] flex-col items-center gap-1 border px-1.5 py-2 backdrop-blur-2xl transition-all duration-200 ${
                    isTop
                      ? 'rounded-b-xl rounded-t-none border-t-0'
                      : 'rounded-t-xl rounded-b-none border-b-0'
                  } ${shellCls}`}
                  style={{
                    transform: active ? 'translateY(0px)' : `translateY(${isTop ? -6 : 6}px)`,
                    borderBottomWidth: isTop ? 3 : 0,
                    borderTopWidth: isTop ? 0 : 3,
                    borderBottomColor: isTop && active ? s.spec.accent : undefined,
                    borderTopColor: !isTop && active ? s.spec.accent : undefined
                  }}
                >
                  <LivingAgentBot
                    agentId={s.agentId}
                    mood={s.mood}
                    artStyle={settings.artStyle}
                    dark={dark}
                    size={24}
                    eyeOffset={eyeOffset}
                    deepseekPersona={settings.deepseekPersona}
                    customSvg={s.customSvg}
                  />
                  <span className="max-w-[50px] truncate text-[10px] font-medium">{s.spec.name}</span>
                </button>
              );
            })}
            <div className="self-center px-1">{hubTriggerButton(true)}</div>
          </div>
        );
      }

      const isLeft = settings.edge === 'left';
      return (
        <div className={`flex flex-col gap-1.5 ${isLeft ? 'items-start' : 'items-end'}`}>
          {snapshots.map((s, idx) => {
            const active =
              s.mood === 'working' ||
              s.mood === 'thinking' ||
              s.mood === 'approval' ||
              selectedAgentId === s.agentId ||
              hoveredIdx === idx;
            return (
              <button
                key={s.agentId}
                type="button"
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                onClick={() => onSelectAgent(s.agentId)}
                className={`flex w-[132px] items-center justify-between gap-2 border py-1.5 backdrop-blur-2xl transition-all duration-200 ${
                  isLeft
                    ? 'rounded-r-xl rounded-l-none border-l-0 pr-2.5 pl-2'
                    : 'rounded-l-xl rounded-r-none border-r-0 pr-2 pl-2.5'
                } ${shellCls}`}
                style={{
                  transform: active ? 'translateX(0px)' : `translateX(${isLeft ? -10 : 10}px)`,
                  borderLeftWidth: isLeft ? 0 : 3,
                  borderRightWidth: isLeft ? 3 : 0,
                  borderLeftColor: !isLeft && active ? s.spec.accent : undefined,
                  borderRightColor: isLeft && active ? s.spec.accent : undefined
                }}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <LivingAgentBot
                    agentId={s.agentId}
                    mood={s.mood}
                    artStyle={settings.artStyle}
                    dark={dark}
                    size={24}
                    eyeOffset={eyeOffset}
                    deepseekPersona={settings.deepseekPersona}
                    customSvg={s.customSvg}
                  />
                  <span className="truncate text-xs font-medium">{s.spec.name}</span>
                </span>
                <MoodStatusDot mood={s.mood} />
              </button>
            );
          })}
        </div>
      );
    }

    // 13. Fanned Card Deck — vertical fan on left/right, horizontal fan on top/bottom
    if (form === 'fanned-deck') {
      const fanned = hovered || Boolean(selectedAgentId) || panelOpen || previewMode;
      const mid = (snapshots.length - 1) / 2;
      if (isVerticalEdge) {
        return (
          <div className="flex flex-col items-center justify-center py-2">
            {snapshots.map((s, idx) => {
              const offset = idx - mid;
              const rot = fanned ? offset * 5 : offset * 1.5;
              const ty = fanned ? offset * 4 : offset * -14;
              return (
                <button
                  key={s.agentId}
                  type="button"
                  onClick={() => onSelectAgent(s.agentId)}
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
                    eyeOffset={eyeOffset}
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
            return (
              <button
                key={s.agentId}
                type="button"
                onClick={() => onSelectAgent(s.agentId)}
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
                  eyeOffset={eyeOffset}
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

    // 14. Prism Spectrum Curtain — flush suspended threads on ALL 4 edges!
    if (form === 'prism-curtain') {
      if (isVerticalEdge) {
        const isRight = settings.edge === 'right';
        return (
          <div className={`flex flex-col gap-2.5 border py-3 backdrop-blur-2xl ${flushRadiusCls} ${shellCls} ${isRight ? 'items-end pl-3 pr-1' : 'items-start pr-3 pl-1'}`}>
            {snapshots.map((s, idx) => {
              const reach =
                s.mood === 'approval' ? 16 : s.mood === 'working' || s.mood === 'thinking' ? 11 : 4 + (idx % 2) * 5;
              return (
                <div key={s.agentId} className={`flex items-center ${isRight ? 'flex-row-reverse' : 'flex-row'}`}>
                  <span
                    className="h-[2px] rounded-full transition-all duration-300"
                    style={{ width: reach, backgroundColor: s.spec.accent, opacity: 0.72 }}
                  />
                  {renderSlotButton(s, 26)}
                </div>
              );
            })}
            <div className="px-1 pt-0.5">{hubTriggerButton(true)}</div>
          </div>
        );
      }
      const isBottom = settings.edge === 'bottom';
      return (
        <div
          className={`flex gap-3 border px-3.5 backdrop-blur-2xl ${flushRadiusCls} ${shellCls} ${
            isBottom ? 'items-end pt-2.5 pb-1' : 'items-start pt-1 pb-2.5'
          }`}
        >
          {snapshots.map((s, idx) => {
            const drop =
              s.mood === 'approval' ? 16 : s.mood === 'working' || s.mood === 'thinking' ? 11 : 4 + (idx % 2) * 5;
            return (
              <div key={s.agentId} className={`flex flex-col items-center ${isBottom ? 'flex-col-reverse' : ''}`}>
                <span
                  className="w-[2px] rounded-full transition-all duration-300"
                  style={{ height: drop, backgroundColor: s.spec.accent, opacity: 0.72 }}
                />
                {renderSlotButton(s, 26)}
              </div>
            );
          })}
          <div className="self-center">{hubTriggerButton(true)}</div>
        </div>
      );
    }

    // 15. Split-Flap Placard — compact vertical board on left/right, crisp horizontal board on top/bottom
    if (form === 'flip-placard') {
      const featured = (selectedAgentId ? snapshots.find((s) => s.agentId === selectedAgentId) : null) ?? primarySnap ?? snapshots[0];
      if (isVerticalEdge) {
        return (
          <div className={`flex w-[98px] flex-col items-center gap-2 rounded-2xl border p-2.5 backdrop-blur-2xl ${shellCls}`}>
            {featured && renderSlotButton(featured, 28)}
            <div className="grid w-full grid-cols-2 gap-1">
              {snapshots.map((s) => (
                <button
                  key={s.agentId}
                  type="button"
                  onClick={() => onSelectAgent(s.agentId)}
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
          {featured && renderSlotButton(featured, 28)}
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-1">
              {snapshots.map((s) => (
                <button
                  key={s.agentId}
                  type="button"
                  onClick={() => onSelectAgent(s.agentId)}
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
                <span className="max-w-[165px] truncate">
                  {isZh ? featured.spec.actionsZh[featured.mood] : featured.spec.actionsEn[featured.mood]}
                </span>
                {featured.quotaPercentUsed !== null && <span>{100 - featured.quotaPercentUsed}%</span>}
              </div>
            )}
          </div>
          {hubTriggerButton(true)}
        </div>
      );
    }

    // 16. Glass Terrarium — tall frosted studio on left/right, wide frosted studio on top/bottom
    return (
      <div
        className={`relative overflow-hidden rounded-2xl border backdrop-blur-2xl ${shellCls} ${
          isVerticalEdge ? 'px-2.5 py-3' : 'px-3.5 pt-2.5 pb-2'
        }`}
      >
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-3 opacity-60"
          style={{
            background: dark
              ? 'linear-gradient(180deg, rgba(255,255,255,0.08), transparent)'
              : 'linear-gradient(180deg, rgba(255,255,255,0.9), transparent)'
          }}
        />
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-4"
          style={{
            background: dark
              ? 'linear-gradient(180deg, transparent, rgba(56,189,248,0.14))'
              : 'linear-gradient(180deg, transparent, rgba(14,165,233,0.1))'
          }}
        />
        <div className={`relative flex items-center gap-2.5 ${isVerticalEdge ? 'flex-col' : 'flex-row items-end'}`}>
          {snapshots.map((s) => (
            <button
              key={s.agentId}
              type="button"
              onClick={() => onSelectAgent(s.agentId)}
              className="flex shrink-0 flex-col items-center gap-0.5 transition-transform hover:-translate-y-0.5"
            >
              <LivingAgentBot
                agentId={s.agentId}
                mood={s.mood}
                artStyle={settings.artStyle}
                dark={dark}
                size={isVerticalEdge ? 28 : 30}
                eyeOffset={eyeOffset}
                deepseekPersona={settings.deepseekPersona}
                customSvg={s.customSvg}
              />
              <span className="max-w-[48px] truncate text-[9.5px] font-medium opacity-75">{s.spec.name}</span>
            </button>
          ))}
          <div className={isVerticalEdge ? 'pt-0.5' : 'mb-1'}>{hubTriggerButton(true)}</div>
        </div>
      </div>
    );
  };

  if (isFolded && settings.formFactor !== 'folded-spine') {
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
      className="inline-flex shrink-0 select-none items-center justify-center transition-opacity duration-200"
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
    </div>
  );
}
