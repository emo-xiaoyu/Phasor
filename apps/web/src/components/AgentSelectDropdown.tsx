import type { AgentDetection, AgentId } from '@phasor/protocol';
import { Check, ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { AgentBrandIcon } from './AgentBrandIcon';

export function AgentSelectDropdown({
  agents,
  value,
  onChange,
  compact = false,
  isZh = true
}: {
  agents: AgentDetection[];
  value: AgentId;
  onChange: (agentId: AgentId) => void;
  compact?: boolean;
  isZh?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [open]);

  const current = agents.find((a) => a.id === value);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white text-left font-semibold text-slate-800 transition hover:border-sky-300 ${
          compact ? 'px-2.5 py-1 text-[11px]' : 'w-full px-3 py-2 text-xs'
        }`}
      >
        <span className="flex min-w-0 items-center gap-1.5">
          <AgentBrandIcon agentId={value} size={compact ? 14 : 16} />
          <span className="truncate">{current?.label ?? value}</span>
        </span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
      </button>

      {open && (
        <div className="absolute right-0 top-full z-50 mt-1.5 min-w-[200px] overflow-hidden rounded-xl border border-slate-200/90 bg-white p-1 shadow-xl">
          {agents.map((agent) => {
            const selected = agent.id === value;
            return (
              <button
                key={agent.id}
                type="button"
                onClick={() => {
                  onChange(agent.id);
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition ${
                  selected
                    ? 'bg-sky-50 font-semibold text-sky-900'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <AgentBrandIcon agentId={agent.id} size={16} />
                  <span className="truncate">{agent.label}</span>
                </span>
                <span className="flex shrink-0 items-center gap-1.5">
                  {!agent.available && (
                    <span className="text-[10px] text-slate-400">
                      {isZh ? '未检测' : 'N/A'}
                    </span>
                  )}
                  {selected && <Check className="h-3.5 w-3.5 text-sky-600" />}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
