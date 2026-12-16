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
  const [hovered, setHovered] = useState<{ item: ChatTurnNavItem; top: number } | null>(null);

  if (style === 'off' || items.length < 2) return null;

  const activeKey = activeFocusKey ?? items[items.length - 1]?.focusKey ?? null;

  const handleEnter = (item: ChatTurnNavItem, e: React.MouseEvent<HTMLElement>) => {
    const parent = e.currentTarget.closest('[data-turn-nav-root]');
    if (parent) {
      const pRect = parent.getBoundingClientRect();
      const bRect = e.currentTarget.getBoundingClientRect();
      setHovered({ item, top: bRect.top - pRect.top + bRect.height / 2 });
    } else {
      setHovered({ item, top: 0 });
    }
  };

  return (
    <div
      data-turn-nav-root
      className="pointer-events-none absolute top-0 bottom-0 left-2.5 z-20 hidden items-center sm:flex"
      onMouseLeave={() => setHovered(null)}
    >
      <div className="pointer-events-auto relative flex items-center">
        {style === 'dot-rail' && (
          <div className="flex max-h-[62vh] flex-col items-center gap-1.5 overflow-y-auto px-1 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {items.map((item) => {
              const isAct = item.focusKey === activeKey;
              const isHov = hovered?.item.focusKey === item.focusKey;
              return (
                <button
                  key={item.focusKey}
                  type="button"
                  onMouseEnter={(e) => handleEnter(item, e)}
                  onClick={() => onJump(item.focusKey)}
                  aria-label={isZh ? `跳转到第 ${item.index} 轮` : `Jump to turn ${item.index}`}
                  className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full"
                >
                  <span
                    className={`block rounded-full transition-all duration-150 ${
                      isAct
                        ? 'h-3.5 w-1.5 bg-sky-500 shadow-[0_0_0_2px_rgba(14,165,233,0.18)]'
                        : isHov
                          ? 'h-2 w-2 bg-slate-700'
                          : 'h-1.5 w-1.5 bg-slate-300 hover:bg-slate-500'
                    }`}
                  />
                </button>
              );
            })}
          </div>
        )}

        {style === 'tick-minimap' && (
          <div className="flex flex-col items-center gap-1 rounded-xl border border-slate-200/75 bg-white/85 px-1.5 py-2 shadow-2xs backdrop-blur-sm">
            <button
              type="button"
              onClick={() => onJump(items[0].focusKey)}
              title={isZh ? '回到最早一轮' : 'Jump to first turn'}
              className="rounded p-0.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            >
              <ChevronUp className="h-3 w-3" />
            </button>
            <div className="flex max-h-[54vh] flex-col items-start gap-1 overflow-y-auto py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {items.map((item) => {
                const isAct = item.focusKey === activeKey;
                const isHov = hovered?.item.focusKey === item.focusKey;
                const widthCls =
                  item.prompt.length > 42 ? 'w-5' : item.prompt.length > 20 ? 'w-3.5' : 'w-2.5';
                return (
                  <button
                    key={item.focusKey}
                    type="button"
                    onMouseEnter={(e) => handleEnter(item, e)}
                    onClick={() => onJump(item.focusKey)}
                    aria-label={isZh ? `跳转到第 ${item.index} 轮` : `Jump to turn ${item.index}`}
                    className="shrink-0 py-1"
                  >
                    <span
                      className={`block h-[3px] rounded-full transition-all duration-150 ${
                        isAct ? 'w-6 bg-sky-500' : isHov ? 'w-6 bg-slate-700' : `${widthCls} bg-slate-300`
                      }`}
                    />
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => onJump(items[items.length - 1].focusKey)}
              title={isZh ? '跳到最新一轮' : 'Jump to latest turn'}
              className="rounded p-0.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            >
              <ChevronDown className="h-3 w-3" />
            </button>
          </div>
        )}

        {style === 'numbered-badges' && (
          <div className="flex max-h-[62vh] flex-col items-center gap-1 overflow-y-auto rounded-full border border-slate-200/75 bg-white/85 px-1 py-1.5 shadow-2xs backdrop-blur-sm [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {items.map((item) => {
              const isAct = item.focusKey === activeKey;
              const isHov = hovered?.item.focusKey === item.focusKey;
              return (
                <button
                  key={item.focusKey}
                  type="button"
                  onMouseEnter={(e) => handleEnter(item, e)}
                  onClick={() => onJump(item.focusKey)}
                  aria-label={isZh ? `跳转到第 ${item.index} 轮` : `Jump to turn ${item.index}`}
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-semibold transition ${
                    isAct
                      ? 'scale-105 bg-sky-500 text-white shadow-2xs'
                      : isHov
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
                  }`}
                >
                  {item.index}
                </button>
              );
            })}
          </div>
        )}

        {style === 'mini-bubbles' && (
          <div className="flex max-h-[62vh] flex-col items-start gap-1.5 overflow-y-auto py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {items.map((item) => {
              const isAct = item.focusKey === activeKey;
              const isHov = hovered?.item.focusKey === item.focusKey;
              const widthCls =
                item.prompt.length > 42 ? 'w-6' : item.prompt.length > 20 ? 'w-4' : 'w-2.5';
              return (
                <button
                  key={item.focusKey}
                  type="button"
                  onMouseEnter={(e) => handleEnter(item, e)}
                  onClick={() => onJump(item.focusKey)}
                  aria-label={isZh ? `跳转到第 ${item.index} 轮` : `Jump to turn ${item.index}`}
                  className={`flex shrink-0 items-center gap-1 rounded-full px-1.5 py-1 transition ${
                    isAct
                      ? 'bg-sky-100 ring-1 ring-sky-300'
                      : isHov
                        ? 'bg-white shadow-2xs ring-1 ring-slate-200'
                        : 'bg-white/75 hover:bg-white'
                  }`}
                >
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: getAgentDotColor(item.agentId) }}
                  />
                  <span
                    className={`block h-1.5 rounded-full transition-all ${widthCls} ${
                      isAct ? 'bg-sky-500' : 'bg-slate-300'
                    }`}
                  />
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
          className="pointer-events-none absolute left-full z-40 ml-3 w-64 -translate-y-1/2 rounded-xl border border-slate-200/90 bg-white/95 p-3 text-left shadow-[0_12px_32px_-8px_rgba(15,23,42,0.18)] backdrop-blur-md"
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
