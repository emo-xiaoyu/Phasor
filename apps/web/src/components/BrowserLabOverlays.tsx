import { Check, Columns2, Play, RotateCcw, Send, Sparkles, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import {
  type BrowserCursorSignal,
  emitBrowserSummonTarget,
  subscribeBrowserCursorSignals
} from '../lib/multiCursorBus';

export interface HeatmapPoint {
  id: string;
  x: number;
  y: number;
  action: BrowserCursorSignal['action'];
  label: string;
  timestamp: number;
}

/**
 * Phase 2 (#2): Records real browser tool coordinates into a soft heat trail + numbered path
 * and supports one-click 2x speed action replay.
 */
export function BrowserHeatmapReplayLayer({
  enabled,
  taskId,
  replaying,
  onReplayEnd,
  points,
  onRecordPoint
}: {
  enabled: boolean;
  taskId: string | null;
  replaying: boolean;
  onReplayEnd: () => void;
  points: HeatmapPoint[];
  onRecordPoint: (pt: HeatmapPoint) => void;
}) {
  const [replayIndex, setReplayIndex] = useState<number>(-1);

  useEffect(() => {
    if (!enabled) return;
    return subscribeBrowserCursorSignals((sig) => {
      if (taskId && sig.taskId && sig.taskId !== taskId) return;
      if (typeof sig.x !== 'number' || typeof sig.y !== 'number') return;
      onRecordPoint({
        id: sig.id,
        x: sig.x,
        y: sig.y,
        action: sig.action,
        label: sig.label || sig.action,
        timestamp: sig.timestamp
      });
    });
  }, [enabled, taskId, onRecordPoint]);

  useEffect(() => {
    if (!replaying) {
      setReplayIndex(-1);
      return;
    }
    const seq = points.length > 0 ? points : [];
    if (seq.length === 0) {
      onReplayEnd();
      return;
    }
    let idx = 0;
    setReplayIndex(0);
    const iv = setInterval(() => {
      idx += 1;
      if (idx >= seq.length) {
        clearInterval(iv);
        setTimeout(() => {
          setReplayIndex(-1);
          onReplayEnd();
        }, 420);
      } else {
        setReplayIndex(idx);
      }
    }, 340);
    return () => clearInterval(iv);
  }, [replaying, points, onReplayEnd]);

  if (!enabled || points.length === 0) return null;

  const visiblePoints = replaying && replayIndex >= 0 ? points.slice(0, replayIndex + 1) : points;
  const activePoint = replaying && replayIndex >= 0 ? points[replayIndex] : null;
  const polyPath = visiblePoints.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-25 overflow-hidden select-none"
    >
      {/* Numbered trajectory path */}
      {visiblePoints.length > 1 && (
        <svg className="absolute inset-0 h-full w-full overflow-visible">
          <path
            d={polyPath}
            fill="none"
            stroke="#F59E0B"
            strokeOpacity={replaying ? '0.85' : '0.45'}
            strokeWidth={replaying ? '2' : '1.4'}
            strokeDasharray="5 4"
          />
        </svg>
      )}

      {/* Heat glow + numbered waypoints */}
      {visiblePoints.map((pt, idx) => (
        <div
          key={pt.id}
          style={{ left: pt.x, top: pt.y }}
          className="absolute -translate-x-1/2 -translate-y-1/2"
        >
          <span
            style={{
              background:
                'radial-gradient(circle, rgba(245,158,11,0.34) 0%, rgba(245,158,11,0.1) 52%, transparent 72%)'
            }}
            className="block h-14 w-14 rounded-full"
          />
          <span className="absolute top-1/2 left-1/2 flex h-4.5 w-4.5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-amber-500 font-mono text-[9px] font-bold text-white shadow-xs ring-1.5 ring-white">
            {idx + 1}
          </span>
        </div>
      ))}

      {/* 2x Replay live pointer & ripple */}
      <AnimatePresence>
        {activePoint && (
          <motion.div
            key={`replay-${activePoint.id}`}
            initial={{ scale: 0.7, opacity: 0.9 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            style={{ left: activePoint.x, top: activePoint.y }}
            className="absolute -translate-x-1/2 -translate-y-1/2"
          >
            <motion.span
              initial={{ scale: 0.3, opacity: 0.85 }}
              animate={{ scale: 2.3, opacity: 0 }}
              transition={{ duration: 0.34 }}
              className="block h-8 w-8 rounded-full border-2 border-amber-500 bg-amber-400/20"
            />
            <span className="absolute top-4 left-4 rounded-full bg-slate-900/90 px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap text-amber-200 shadow-sm">
              2x · {activePoint.label}
            </span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * Phase 2 (#9): Direct canvas circle/box markup layer on top of the preview.
 * Draws a glowing region, opens a crisp prompt popover, and summons agent cursors onto the circle.
 */
export function BrowserMarkupSummonLayer({
  drawingActive,
  isZh,
  taskId,
  currentUrl,
  onCloseDrawing,
  onSubmitMarkup
}: {
  drawingActive: boolean;
  isZh: boolean;
  taskId: string | null;
  currentUrl: string;
  onCloseDrawing: () => void;
  onSubmitMarkup: (promptText: string) => void;
}) {
  const layerRef = useRef<HTMLDivElement>(null);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [draftBox, setDraftBox] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  const [committedBox, setCommittedBox] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  const [note, setNote] = useState('');
  const [activeSummonBox, setActiveSummonBox] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
    note: string;
    resolved?: boolean;
  } | null>(null);

  const getLocalPos = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = layerRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: Math.round(Math.max(4, Math.min(rect.width - 4, e.clientX - rect.left))),
      y: Math.round(Math.max(4, Math.min(rect.height - 4, e.clientY - rect.top)))
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drawingActive || committedBox) return;
    e.preventDefault();
    const pos = getLocalPos(e);
    setDragStart(pos);
    setDraftBox({ left: pos.x, top: pos.y, width: 8, height: 8 });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStart) return;
    const pos = getLocalPos(e);
    const left = Math.min(dragStart.x, pos.x);
    const top = Math.min(dragStart.y, pos.y);
    const width = Math.max(24, Math.abs(pos.x - dragStart.x));
    const height = Math.max(24, Math.abs(pos.y - dragStart.y));
    setDraftBox({ left, top, width, height });
  };

  const handlePointerUp = () => {
    if (!dragStart || !draftBox) return;
    setDragStart(null);
    setCommittedBox(draftBox);
    setDraftBox(null);
  };

  const handleSend = () => {
    if (!committedBox || !note.trim()) return;
    const cleanNote = note.trim();
    const cx = Math.round(committedBox.left + committedBox.width / 2);
    const cy = Math.round(committedBox.top + committedBox.height / 2);

    emitBrowserSummonTarget({
      taskId,
      x: cx,
      y: cy,
      width: committedBox.width,
      height: committedBox.height,
      note: cleanNote
    });

    const promptText = isZh
      ? `[预览页圈画批注] 页面: ${currentUrl || '当前预览页'}，区域中心 (${cx}, ${cy}) 尺寸 ${committedBox.width}×${committedBox.height}px：\n${cleanNote}`
      : `[Preview Canvas Markup] Page: ${currentUrl || 'current preview'}, region center (${cx}, ${cy}) size ${committedBox.width}x${committedBox.height}px:\n${cleanNote}`;
    onSubmitMarkup(promptText);

    setActiveSummonBox({ ...committedBox, note: cleanNote, resolved: false });
    setCommittedBox(null);
    setNote('');
    onCloseDrawing();
  };

  const handleResolveSummon = () => {
    setActiveSummonBox((prev) => (prev ? { ...prev, resolved: true } : null));
    emitBrowserSummonTarget(null);
    setTimeout(() => setActiveSummonBox(null), 900);
  };

  return (
    <>
      {/* Persistent glowing summon ring while agents are working on the user's markup */}
      <AnimatePresence>
        {activeSummonBox && (
          <motion.div
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 1.06 }}
            style={{
              left: activeSummonBox.left,
              top: activeSummonBox.top,
              width: activeSummonBox.width,
              height: activeSummonBox.height
            }}
            className={`pointer-events-none absolute z-28 rounded-2xl border-2 transition-colors ${
              activeSummonBox.resolved
                ? 'border-emerald-500 bg-emerald-500/10'
                : 'border-rose-500 bg-rose-500/8 shadow-[0_0_24px_rgba(244,63,94,0.28)]'
            }`}
          >
            <div className="pointer-events-auto absolute -top-7 left-0 flex items-center gap-1.5 rounded-full bg-slate-900/90 px-2.5 py-0.5 text-[10px] font-medium whitespace-nowrap text-white shadow-sm">
              {activeSummonBox.resolved ? (
                <Check className="h-3 w-3 text-emerald-400" />
              ) : (
                <Sparkles className="h-3 w-3 animate-pulse text-rose-400" />
              )}
              <span className="max-w-[180px] truncate">{activeSummonBox.note}</span>
              {!activeSummonBox.resolved && (
                <button
                  type="button"
                  onClick={handleResolveSummon}
                  title={isZh ? '标记已修改完成' : 'Mark resolved'}
                  className="ml-0.5 rounded-full bg-white/15 px-1.5 py-px text-[9px] hover:bg-emerald-500"
                >
                  {isZh ? '完成' : 'Done'}
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Interactive drawing capture surface (only active when user enables Markup Pen) */}
      {drawingActive && (
        <div
          ref={layerRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          className="absolute inset-0 z-35 cursor-crosshair bg-slate-900/6 backdrop-blur-[0.5px]"
        >
          <div className="pointer-events-none absolute top-2.5 left-1/2 -translate-x-1/2 rounded-full border border-rose-200 bg-white/95 px-3 py-1 text-[11px] font-medium text-rose-700 shadow-sm">
            {isZh
              ? '按住拖动在预览页上圈出要修改的区域，松手输入批注召唤鼠标群'
              : 'Drag to circle an area on the preview page, then add a note to summon cursors'}
          </div>

          {(draftBox || committedBox) && (
            <div
              style={{
                left: (draftBox || committedBox)!.left,
                top: (draftBox || committedBox)!.top,
                width: (draftBox || committedBox)!.width,
                height: (draftBox || committedBox)!.height
              }}
              className="pointer-events-none absolute rounded-2xl border-2 border-rose-500 bg-rose-500/12 shadow-[0_0_20px_rgba(244,63,94,0.3)]"
            />
          )}

          {committedBox && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              style={{
                left: Math.max(10, Math.min(committedBox.left, 220)),
                top: Math.max(12, committedBox.top + committedBox.height + 8)
              }}
              className="absolute z-40 w-64 rounded-xl border border-slate-200 bg-white/98 p-2.5 shadow-lg backdrop-blur"
            >
              <div className="mb-1.5 flex items-center justify-between text-[10.5px] font-semibold text-slate-700">
                <span>{isZh ? '输入修改批注并召唤光标' : 'Annotate & Summon Cursors'}</span>
                <button
                  type="button"
                  onClick={() => {
                    setCommittedBox(null);
                    setNote('');
                  }}
                  className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  autoFocus
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSend();
                    }
                    if (e.key === 'Escape') {
                      setCommittedBox(null);
                      onCloseDrawing();
                    }
                  }}
                  placeholder={
                    isZh ? '如：按钮放大、换浅蓝渐变' : 'e.g. Bigger CTA, light blue gradient'
                  }
                  className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-800 outline-none focus:border-rose-400 focus:bg-white"
                />
                <button
                  type="button"
                  disabled={!note.trim()}
                  onClick={handleSend}
                  className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg bg-rose-500 px-2.5 text-[11px] font-semibold text-white shadow-2xs transition hover:bg-rose-600 disabled:opacity-45"
                >
                  <Send className="h-3 w-3" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}

/**
 * Phase 2 (#10): Parallel Universe Split-Curtain draggable divider handle.
 * Renders a glowing vertical optical curtain over the viewport to compare two tabs side by side.
 */
export function BrowserSplitCurtainHandle({
  splitPct,
  onChangeSplitPct,
  leftLabel,
  rightLabel,
  isZh,
  onClose
}: {
  splitPct: number;
  onChangeSplitPct: (pct: number) => void;
  leftLabel: string;
  rightLabel: string;
  isZh: boolean;
  onClose: () => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!draggingRef.current) return;
      const parent = containerRef.current?.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = Math.max(10, Math.min(90, ((e.clientX - rect.left) / rect.width) * 100));
      onChangeSplitPct(Math.round(pct));
    };
    const onUp = () => {
      draggingRef.current = false;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [onChangeSplitPct]);

  return (
    <div ref={containerRef} className="pointer-events-none absolute inset-0 z-32 select-none">
      {/* Left / Right Universe Badges */}
      <div className="absolute top-2.5 left-2.5 rounded-full border border-sky-200 bg-white/92 px-2.5 py-0.5 text-[10px] font-semibold text-sky-700 shadow-xs backdrop-blur-xs">
        A · {leftLabel}
      </div>
      <div className="pointer-events-auto absolute top-2.5 right-2.5 flex items-center gap-1.5 rounded-full border border-violet-200 bg-white/92 px-2.5 py-0.5 text-[10px] font-semibold text-violet-700 shadow-xs backdrop-blur-xs">
        <span>B · {rightLabel}</span>
        <button
          type="button"
          onClick={onClose}
          title={isZh ? '退出对比拉帘' : 'Exit split curtain'}
          className="rounded-full p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="h-2.5 w-2.5" />
        </button>
      </div>

      {/* Glowing vertical optical divider */}
      <div
        style={{ left: `${splitPct}%` }}
        className="pointer-events-auto absolute top-0 bottom-0 -ml-3 flex w-6 cursor-ew-resize items-center justify-center"
        onPointerDown={(e) => {
          e.preventDefault();
          draggingRef.current = true;
        }}
      >
        <div className="h-full w-0.5 bg-gradient-to-b from-sky-500 via-violet-500 to-rose-500 shadow-[0_0_12px_rgba(124,58,237,0.65)]" />
        <div className="absolute flex h-8 w-5 items-center justify-center rounded-full border border-violet-300 bg-white text-violet-600 shadow-md">
          <Columns2 className="h-3 w-3" />
        </div>
      </div>
    </div>
  );
}

/**
 * Compact toolbar controls rendered inside BrowserWorkbenchPane when Phase 2 lab features are enabled.
 */
export function BrowserLabToolbarPills({
  isZh,
  markupEnabled,
  markupDrawing,
  onToggleMarkupDrawing,
  heatmapEnabled,
  heatmapCount,
  replaying,
  onTriggerReplay,
  onClearHeatmap,
  curtainEnabled,
  curtainActive,
  onToggleCurtain
}: {
  isZh: boolean;
  markupEnabled: boolean;
  markupDrawing: boolean;
  onToggleMarkupDrawing: () => void;
  heatmapEnabled: boolean;
  heatmapCount: number;
  replaying: boolean;
  onTriggerReplay: () => void;
  onClearHeatmap: () => void;
  curtainEnabled: boolean;
  curtainActive: boolean;
  onToggleCurtain: () => void;
}) {
  if (!markupEnabled && !heatmapEnabled && !curtainEnabled) return null;

  return (
    <div className="ml-auto flex flex-wrap items-center gap-1">
      {markupEnabled && (
        <button
          type="button"
          onClick={onToggleMarkupDrawing}
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold transition ${
            markupDrawing
              ? 'border-rose-400 bg-rose-500 text-white shadow-2xs'
              : 'border-rose-200 bg-rose-50/80 text-rose-700 hover:bg-rose-100'
          }`}
        >
          <Sparkles className="h-2.5 w-2.5" />
          <span>
            {isZh ? (markupDrawing ? '退出圈画' : '圈画批注') : markupDrawing ? 'Cancel' : 'Markup'}
          </span>
        </button>
      )}
      {heatmapEnabled && (
        <div className="inline-flex items-center overflow-hidden rounded-md border border-amber-200 bg-amber-50/80">
          <button
            type="button"
            disabled={replaying}
            onClick={onTriggerReplay}
            className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold text-amber-800 transition hover:bg-amber-100 disabled:opacity-50"
          >
            <Play className="h-2.5 w-2.5" />
            <span>
              {isZh
                ? `2x 回放${heatmapCount > 0 ? ` (${heatmapCount})` : ''}`
                : `2x Replay${heatmapCount > 0 ? ` (${heatmapCount})` : ''}`}
            </span>
          </button>
          {heatmapCount > 0 && (
            <button
              type="button"
              onClick={onClearHeatmap}
              title={isZh ? '清空轨迹' : 'Clear trail'}
              className="border-l border-amber-200 px-1 py-0.5 text-amber-700 hover:bg-amber-100"
            >
              <RotateCcw className="h-2.5 w-2.5" />
            </button>
          )}
        </div>
      )}
      {curtainEnabled && (
        <button
          type="button"
          onClick={onToggleCurtain}
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold transition ${
            curtainActive
              ? 'border-violet-400 bg-violet-600 text-white shadow-2xs'
              : 'border-violet-200 bg-violet-50/80 text-violet-700 hover:bg-violet-100'
          }`}
        >
          <Columns2 className="h-2.5 w-2.5" />
          <span>{isZh ? '对比拉帘' : 'Curtain'}</span>
        </button>
      )}
    </div>
  );
}
