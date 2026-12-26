import type { ChatTurnNavStyle } from '@phasor/protocol';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useState } from 'react';

export interface ChatTurnNavItem {
  index: number;
  focusKey: string;
  prompt: string;
  replyPreview: string;
  agentId?: string;
  timeLabel?: string;
}

const AGENT_DOT_COLORS: Record<string, string> = {
  claude: '#EA580C',
  codex: '#0F172A',
  pi: '#7C3AED',
  omp: '#4F46E5',
  grok: '#111827',
  antigravity: '#0284C7',
  gemini: '#2563EB',
  opencode: '#334155',
  codebuddy: '#10B981',
  workbuddy: '#059669',
  dsh: '#0EA5E9',
  simulator: '#64748B'
};

function getAgentDotColor(agentId?: string): string {
  if (!agentId) return '#0EA5E9';
  return AGENT_DOT_COLORS[agentId.toLowerCase()] ?? '#0EA5E9';
}

export function ChatTurnNavigator({
  items,
  activeFocusKey,
  style,
  onJump,
  isZh = true
}: {
  items: ChatTurnNavItem[];
  activeFocusKey: string | null;
  style: ChatTurnNavStyle;
  onJump: (focusKey: string) => void;
  isZh?: boolean;
}) {
  const [hovered, setHovered] = useState<{
    item: ChatTurnNavItem;
    idx: number;
    top: number;
  } | null>(null);

  if (style === 'off' || items.length < 2) return null;

  const effectiveStyle: 'tick-minimap' | 'numbered-badges' =
    style === 'numbered-badges' ? 'numbered-badges' : 'tick-minimap';
  const activeKey = activeFocusKey ?? items[items.length - 1]?.focusKey ?? null;

  const handleEnter = (item: ChatTurnNavItem, idx: number, e: React.MouseEvent<HTMLElement>) => {
    const parent = e.currentTarget.closest('[data-turn-nav-root]');
    if (parent) {
      const pRect = parent.getBoundingClientRect();
      const bRect = e.currentTarget.getBoundingClientRect();
      const rawTop = bRect.top - pRect.top + bRect.height / 2;
      const clampedTop =
        pRect.height > 160 ? Math.max(72, Math.min(pRect.height - 72, rawTop)) : rawTop;
      setHovered({ item, idx, top: clampedTop });
    } else {
      setHovered({ item, idx, top: 0 });
    }
  };

  return (
    <div
      data-turn-nav-root
      className="pointer-events-none absolute top-0 bottom-0 left-2.5 z-20 hidden items-center sm:flex"
      onMouseLeave={() => setHovered(null)}
    >
      <div className="pointer-events-auto relative flex items-center">
        {/* A · Optical Ruler (Frameless Magnetic Vernier) */}
        {effectiveStyle === 'tick-minimap' && (
          <div className="group flex flex-col items-start gap-1 py-2 pr-2">
            <button
              type="button"
              onClick={() => onJump(items[0].focusKey)}
              title={isZh ? '回到最早一轮' : 'Jump to first turn'}
              className="mb-0.5 flex h-5 w-5 items-center justify-center rounded-md text-slate-400 opacity-0 transition group-hover:opacity-100 hover:bg-white hover:text-sky-600 hover:shadow-2xs"
            >
              <ChevronUp className="h-3.5 w-3.5" />
            </button>
            <div className="flex max-h-[54vh] flex-col items-start gap-0.5 overflow-y-auto py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {items.map((item, idx) => {
                const isAct = item.focusKey === activeKey;
                const baseW = item.prompt.length > 42 ? 14 : item.prompt.length > 20 ? 11 : 8;
                const dist = hovered ? Math.abs(idx - hovered.idx) : Infinity;

                let barWidth = isAct ? 22 : baseW;
                let barColor = isAct ? '#0EA5E9' : '#CBD5E1';
                if (dist === 0) {
                  barWidth = 26;
                  barColor = isAct ? '#0284C7' : '#334155';
                } else if (dist === 1) {
                  barWidth = Math.max(baseW + 6, 18);
                  barColor = isAct ? '#0EA5E9' : '#94A3B8';
                } else if (dist === 2) {
                  barWidth = Math.max(baseW + 3, 14);
                  barColor = isAct ? '#0EA5E9' : '#CBD5E1';
                }

                return (
                  <button
                    key={item.focusKey}
                    type="button"
                    onMouseEnter={(e) => handleEnter(item, idx, e)}
                    onClick={() => onJump(item.focusKey)}
                    aria-label={isZh ? `跳转到第 ${item.index} 轮` : `Jump to turn ${item.index}`}
                    className="flex h-3.5 shrink-0 items-center pr-2 focus:outline-none"
                  >
                    <span
                      className="block h-[3px] rounded-full transition-all duration-150"
                      style={{
                        width: `${barWidth}px`,
                        backgroundColor: barColor,
                        boxShadow: isAct ? '0 0 8px rgba(14, 165, 233, 0.45)' : undefined
                      }}
                    />
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => onJump(items[items.length - 1].focusKey)}
              title={isZh ? '跳到最新一轮' : 'Jump to latest turn'}
              className="mt-0.5 flex h-5 w-5 items-center justify-center rounded-md text-slate-400 opacity-0 transition group-hover:opacity-100 hover:bg-white hover:text-sky-600 hover:shadow-2xs"
            >
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* G · Numbered Porcelain Badges */}
        {effectiveStyle === 'numbered-badges' && (
          <div className="flex max-h-[62vh] flex-col items-center gap-1 overflow-y-auto rounded-full border border-slate-200/80 bg-white/90 px-1 py-1.5 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.12)] backdrop-blur-sm [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {items.map((item, idx) => {
              const isAct = item.focusKey === activeKey;
              const isHov = hovered?.item.focusKey === item.focusKey;
              return (
                <button
                  key={item.focusKey}
                  type="button"
                  onMouseEnter={(e) => handleEnter(item, idx, e)}
                  onClick={() => onJump(item.focusKey)}
                  aria-label={isZh ? `跳转到第 ${item.index} 轮` : `Jump to turn ${item.index}`}
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-semibold transition ${
                    isAct
                      ? 'scale-105 bg-sky-500 text-white shadow-[0_2px_6px_rgba(14,165,233,0.38)]'
                      : isHov
                        ? 'bg-sky-50 text-sky-700 ring-1 ring-sky-200/80'
                        : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
                  }`}
                >
                  {item.index}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Floating Preview Card (rendered outside scrollable strip so it never clips) */}
      {hovered && (
        <div
          style={{ top: `${hovered.top}px` }}
          className="pointer-events-none absolute left-full z-40 ml-3 w-64 -translate-y-1/2 rounded-xl border border-slate-200/90 bg-white/96 p-3 text-left shadow-[0_12px_32px_-8px_rgba(15,23,42,0.18)] backdrop-blur-md"
        >
          <div className="line-clamp-2 text-[12px] leading-snug font-semibold text-slate-800">
            {hovered.item.prompt}
          </div>
          {hovered.item.replyPreview && (
            <div className="mt-1.5 line-clamp-2 text-[11.5px] leading-relaxed text-slate-500">
              {hovered.item.replyPreview}
            </div>
          )}
          <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-1.5 text-[10.5px] text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: getAgentDotColor(hovered.item.agentId) }}
              />
              <span className="font-mono">
                {hovered.item.index} / {items.length}
              </span>
            </span>
            {hovered.item.timeLabel && <span className="font-mono">{hovered.item.timeLabel}</span>}
          </div>
        </div>
      )}
    </div>
  );
}
