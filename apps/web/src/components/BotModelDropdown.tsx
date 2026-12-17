import {
  type AgentDetection,
  type AgentId,
  resolveProviderEndpointForAgent,
  type UnifiedProvider
} from '@phasor/protocol';
import { Check, ChevronDown, Cloud, Cpu } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { AgentBrandIcon } from './AgentBrandIcon';

export function BotModelDropdown({
  agentId,
  agent,
  providers,
  model,
  profileId,
  onSelect,
  placement = 'top',
  showAgentBadge = true,
  ghost = false,
  align = 'left',
  isZh = true
}: {
  agentId: AgentId;
  agent?: AgentDetection;
  providers: UnifiedProvider[];
  model: string | null;
  profileId: string | null;
  onSelect: (nextModel: string | null, nextProfileId: string | null) => void;
  placement?: 'top' | 'bottom';
  showAgentBadge?: boolean;
  ghost?: boolean;
  align?: 'left' | 'right';
  isZh?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [open]);

  const matchingProviders = providers.filter(
    (p) =>
      p.enabled &&
      (p.hasApiKey || Boolean(p.apiKey)) &&
      p.targetAgents.includes(agentId) &&
      Boolean(resolveProviderEndpointForAgent(p, agentId))
  );

  const selectedProvider = profileId?.startsWith('provider:')
    ? matchingProviders.find((p) => `provider:${p.id}` === profileId)
    : undefined;

  const nativeModels = agent?.models ?? [];

  const currentLabel = (() => {
    if (selectedProvider) {
      const m = selectedProvider.models.find((x) => x.id === model);
      return `${selectedProvider.name} · ${m?.label || model || selectedProvider.defaultModelId || 'Default'}`;
    }
    if (model) {
      const m = nativeModels.find((x) => x.id === model);
      return m?.label || model;
    }
    const def = nativeModels.find((x) => x.isDefault);
    return def?.label || (isZh ? '默认模型' : 'Default model');
  })();

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={
          ghost
            ? 'inline-flex max-w-[240px] items-center gap-1.5 rounded-lg px-2 py-1 text-[11.5px] font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900'
            : 'inline-flex max-w-[260px] items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:border-sky-300 hover:text-slate-900'
        }
      >
        {showAgentBadge && <AgentBrandIcon agentId={agentId} size={14} />}
        {selectedProvider && <Cloud className="h-3 w-3 shrink-0 text-sky-600" />}
        <span className="truncate">{currentLabel}</span>
        <ChevronDown className="h-3 w-3 shrink-0 text-slate-400" />
      </button>

      {open && (
        <div
          className={`absolute ${align === 'right' ? 'right-0' : 'left-0'} z-50 max-h-72 w-64 overflow-y-auto rounded-xl border border-slate-200/90 bg-white p-1.5 shadow-xl ${
            placement === 'top' ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
          }`}
        >
          {/* Agent Header (read-only hint) */}
          <div className="mb-1 flex items-center justify-between border-b border-slate-100 px-2 pb-1.5 text-[10px] text-slate-400">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-600">
              <AgentBrandIcon agentId={agentId} size={13} />
              <span>{agent?.label ?? agentId}</span>
            </span>
            <span>{isZh ? '仅切换模型' : 'Model only'}</span>
          </div>

          {/* Default option */}
          <button
            type="button"
            onClick={() => {
              onSelect(null, null);
              setOpen(false);
            }}
            className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs transition ${
              !model && !selectedProvider
                ? 'bg-sky-50 font-semibold text-sky-900'
                : 'text-slate-700 hover:bg-slate-50'
            }`}
          >
            <span className="inline-flex items-center gap-1.5">
              <Cpu className="h-3.5 w-3.5 text-slate-400" />
              <span>{isZh ? '引擎默认模型' : 'Engine Default'}</span>
            </span>
            {!model && !selectedProvider && <Check className="h-3.5 w-3.5 text-sky-600" />}
          </button>

          {/* Native Agent Models */}
          {nativeModels.length > 0 && (
            <div className="mt-1.5 border-t border-slate-100 pt-1">
              <div className="px-2 py-1 text-[10px] font-bold text-slate-400">
                {isZh ? '原生模型' : 'Native Models'}
              </div>
              {nativeModels.map((m) => {
                const isSel = !selectedProvider && model === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      onSelect(m.id, null);
                      setOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition ${
                      isSel
                        ? 'bg-sky-50 font-semibold text-sky-900'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="truncate">{m.label}</span>
                    {isSel && <Check className="h-3.5 w-3.5 shrink-0 text-sky-600" />}
                  </button>
                );
              })}
            </div>
          )}

          {/* Provider Models */}
          {matchingProviders.map((prov) => {
            const pModels = prov.models.filter((m) => m.id.trim().length > 0);
            if (pModels.length === 0) return null;
            return (
              <div key={prov.id} className="mt-1.5 border-t border-slate-100 pt-1">
                <div className="flex items-center gap-1 px-2 py-1 text-[10px] font-bold text-sky-700">
                  <Cloud className="h-3 w-3" />
                  <span>{prov.name}</span>
                </div>
                {pModels.map((m) => {
                  const isSel = selectedProvider?.id === prov.id && model === m.id;
                  return (
                    <button
                      key={`${prov.id}-${m.id}`}
                      type="button"
                      onClick={() => {
                        onSelect(m.id, `provider:${prov.id}`);
                        setOpen(false);
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition ${
                        isSel
                          ? 'bg-sky-50 font-semibold text-sky-900'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="truncate">{m.label || m.id}</span>
                      {isSel && <Check className="h-3.5 w-3.5 shrink-0 text-sky-600" />}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
