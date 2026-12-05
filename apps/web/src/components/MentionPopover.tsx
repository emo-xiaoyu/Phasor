import type { AgentDetection, PromptSnippet, QuotaProfile, SpecialistPreset } from '@phasor/protocol';
import { FileCode2, ShieldCheck, Sparkles } from 'lucide-react';
import { useI18n } from '../i18n';
import { AgentBrandIcon } from './AgentBrandIcon';

export type MentionTab = 'agents' | 'files' | 'snippets';

export type MentionItem =
  | { kind: 'specialist'; preset: SpecialistPreset }
  | { kind: 'agent'; agent: AgentDetection; quotaPercent: number | null }
  | { kind: 'file'; path: string; isChanged: boolean }
  | { kind: 'snippet'; snippet: PromptSnippet };

interface MentionPopoverProps {
  open: boolean;
  tab: MentionTab;
  setTab: (tab: MentionTab) => void;
  agentItems: MentionItem[];
  fileItems: MentionItem[];
  snippetItems: MentionItem[];
  activeIndex: number;
  setActiveIndex: (idx: number) => void;
  onSelect: (item: MentionItem) => void;
}

export function getAgentBadgeColor(id: string): string {
  switch (id) {
    case 'claude':
      return 'bg-orange-50 text-orange-600 border-orange-200';
    case 'codex':
      return 'bg-emerald-50 text-emerald-600 border-emerald-200';
    case 'antigravity':
      return 'bg-sky-50 text-sky-600 border-sky-200';
    case 'gemini':
      return 'bg-indigo-50 text-indigo-600 border-indigo-200';
    case 'pi':
      return 'bg-violet-50 text-violet-600 border-violet-200';
    case 'opencode':
      return 'bg-teal-50 text-teal-600 border-teal-200';
    default:
      return 'bg-slate-100 text-slate-600 border-slate-200';
  }
}

export function buildMentionItems(params: {
  query: string;
  specialists: SpecialistPreset[];
  agents: AgentDetection[];
  quotas: QuotaProfile[];
  files: string[];
  changedFiles: string[];
  snippets: PromptSnippet[];
}): { agentItems: MentionItem[]; fileItems: MentionItem[]; snippetItems: MentionItem[] } {
  const q = params.query.trim().toLowerCase();
  const changedSet = new Set(params.changedFiles);

  const specialistMatches: MentionItem[] = params.specialists
    .filter((s) => {
      if (!q) return true;
      return (
        s.handle.toLowerCase().includes(q) ||
        s.nameZh.toLowerCase().includes(q) ||
        s.nameEn.toLowerCase().includes(q) ||
        s.descZh.toLowerCase().includes(q)
      );
    })
    .map((preset) => ({ kind: 'specialist', preset }));

  const cliMatches: MentionItem[] = params.agents
    .filter((a) => {
      if (!q) return true;
      return a.id.toLowerCase().includes(q) || a.label.toLowerCase().includes(q);
    })
    .map((agent) => {
      const prof =
        params.quotas.find((p) => p.agentId === agent.id && p.isDefault) ??
        params.quotas.find((p) => p.agentId === agent.id);
      return {
        kind: 'agent',
        agent,
        quotaPercent: agent.hasQuotaData && prof ? prof.quotaUsedPercent : null
      };
    });

  const fileMatches: MentionItem[] = params.files
    .filter((f) => (!q ? true : f.toLowerCase().includes(q)))
    .slice(0, 30)
    .map((path) => ({
      kind: 'file',
      path,
      isChanged: changedSet.has(path)
    }));

  const snippetMatches: MentionItem[] = params.snippets
    .filter((sn) => {
      if (!q) return true;
      return (
        sn.trigger.toLowerCase().includes(q) ||
        sn.title.toLowerCase().includes(q) ||
        sn.content.toLowerCase().includes(q)
      );
    })
    .map((snippet) => ({ kind: 'snippet', snippet }));

  return {
    agentItems: [...specialistMatches, ...cliMatches],
    fileItems: fileMatches,
    snippetItems: snippetMatches
  };
}

export function MentionPopover({
  open,
  tab,
  setTab,
  agentItems,
  fileItems,
  snippetItems,
  activeIndex,
  setActiveIndex,
  onSelect
}: MentionPopoverProps) {
  const { t, locale } = useI18n();

  if (!open) return null;

  const items = tab === 'agents' ? agentItems : tab === 'files' ? fileItems : snippetItems;

  return (
    <div className="phasor-animate-in absolute bottom-full left-0 z-40 mb-2 w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200/95 bg-white/95 shadow-[0_18px_45px_-12px_rgba(15,23,42,0.18)] backdrop-blur-xl">
      {/* Category Tabs */}
      <div className="flex items-center gap-1 border-b border-slate-100 bg-slate-50/80 px-3 py-2 text-xs">
        <button
          type="button"
          onClick={() => {
            setTab('agents');
            setActiveIndex(0);
          }}
          className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-medium transition ${
            tab === 'agents'
              ? 'bg-white text-slate-900 shadow-2xs'
              : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          <span>{t.mention.agentsTab}</span>
          <span className="rounded bg-slate-100 px-1.5 py-0.2 font-mono text-[10px] text-slate-500">
            {agentItems.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setTab('files');
            setActiveIndex(0);
          }}
          className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-medium transition ${
            tab === 'files'
              ? 'bg-white text-slate-900 shadow-2xs'
              : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          <span>{t.mention.filesTab}</span>
          <span className="rounded bg-slate-100 px-1.5 py-0.2 font-mono text-[10px] text-slate-500">
            {fileItems.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setTab('snippets');
            setActiveIndex(0);
          }}
          className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-medium transition ${
            tab === 'snippets'
              ? 'bg-white text-slate-900 shadow-2xs'
              : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          <span>{t.mention.snippetsTab}</span>
          <span className="rounded bg-slate-100 px-1.5 py-0.2 font-mono text-[10px] text-slate-500">
            {snippetItems.length}
          </span>
        </button>
      </div>

      {/* Item List */}
      <div className="max-h-64 overflow-y-auto p-1.5 text-xs">
        {items.length === 0 ? (
          <div className="px-3 py-6 text-center text-slate-400">{t.mention.noMatch}</div>
        ) : (
          items.map((item, idx) => {
            const active = idx === activeIndex;
            if (item.kind === 'specialist') {
              const { preset } = item;
              const name = locale === 'zh' ? preset.nameZh : preset.nameEn;
              const desc = locale === 'zh' ? preset.descZh : preset.descEn;
              return (
                <button
                  key={`spec-${preset.id}`}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => onSelect(item)}
                  className={`flex w-full items-center justify-between gap-3 rounded-xl px-2.5 py-2 text-left transition ${
                    active ? 'bg-sky-50 text-slate-900' : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-sky-200 bg-sky-50 text-sky-600">
                      <ShieldCheck className="h-3.5 w-3.5" />
                    </span>
                    <span className="truncate font-semibold text-slate-900">{name}</span>
                  </div>
                  <span className="truncate text-[11px] text-slate-400">{desc}</span>
                </button>
              );
            }

            if (item.kind === 'agent') {
              const { agent, quotaPercent } = item;
              return (
                <button
                  key={`agent-${agent.id}`}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => onSelect(item)}
                  className={`flex w-full items-center justify-between gap-3 rounded-xl px-2.5 py-2 text-left transition ${
                    active ? 'bg-sky-50 text-slate-900' : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-slate-200/80 bg-white">
                      <AgentBrandIcon agentId={agent.id} size={15} />
                    </span>
                    <span className="truncate font-semibold text-slate-900">{agent.label}</span>
                    {agent.authStatus !== 'ready' && (
                      <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-700">
                        {t.composer.authBadges[agent.authStatus]}
                      </span>
                    )}
                  </div>
                  <span className="shrink-0 text-[11px] text-slate-400">
                    {agent.statusDetail || t.mention.externalAgent}
                    {quotaPercent !== null && quotaPercent > 0 ? ` · ${t.mention.usedLabel} ${quotaPercent}%` : ''}
                  </span>
                </button>
              );
            }

            if (item.kind === 'snippet') {
              const { snippet } = item;
              return (
                <button
                  key={`snip-${snippet.id}`}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => onSelect(item)}
                  className={`flex w-full items-center justify-between gap-3 rounded-xl px-2.5 py-2 text-left transition ${
                    active ? 'bg-sky-50 text-slate-900' : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-violet-200 bg-violet-50 text-violet-600">
                      <Sparkles className="h-3.5 w-3.5" />
                    </span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                      /{snippet.trigger}
                    </span>
                    <span className="truncate font-semibold text-slate-900">{snippet.title}</span>
                  </div>
                  <span className="max-w-[200px] truncate text-[11px] text-slate-400">
                    {snippet.content}
                  </span>
                </button>
              );
            }

            return (
              <button
                key={`file-${item.path}`}
                type="button"
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => onSelect(item)}
                className={`flex w-full items-center justify-between gap-3 rounded-xl px-2.5 py-1.5 text-left transition ${
                  active ? 'bg-sky-50 text-slate-900' : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <FileCode2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <span className="truncate font-mono text-[11px]">{item.path}</span>
                </div>
                {item.isChanged && (
                  <span className="shrink-0 rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">
                    {t.mention.changedTag}
                  </span>
                )}
              </button>
            );
          })
        )}
      </div>

      {/* Keyboard Legend */}
      <div className="border-t border-slate-100 bg-slate-50/70 px-3 py-1.5 text-[10px] text-slate-400">
        {t.mention.navHint}
      </div>
    </div>
  );
}
