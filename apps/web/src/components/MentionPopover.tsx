import {
  type AgentDetection,
  type AgentId,
  type AgentSlashCommand,
  getSlashCommandsForAgent,
  type PromptSnippet,
  type QuotaProfile,
  type SpecialistPreset
} from '@phasor/protocol';
import { FileCode2, ShieldCheck, Sparkles, TerminalSquare, Zap } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useI18n } from '../i18n';
import { popoverUpVariants, silkSnappySpring } from '../lib/motion';
import { AgentBrandIcon } from './AgentBrandIcon';

export type MentionTab = 'commands' | 'agents' | 'files' | 'snippets';

export type MentionItem =
  | { kind: 'command'; command: AgentSlashCommand }
  | {
      kind: 'group_member';
      id: string;
      handle: string;
      label: string;
      subtitle: string;
      agentId: AgentId;
    }
  | { kind: 'specialist'; preset: SpecialistPreset }
  | { kind: 'agent'; agent: AgentDetection; quotaPercent: number | null }
  | { kind: 'file'; path: string; isChanged: boolean }
  | { kind: 'snippet'; snippet: PromptSnippet };

interface MentionPopoverProps {
  open: boolean;
  tab: MentionTab;
  setTab: (tab: MentionTab) => void;
  activeAgentId: AgentId;
  activeAgentLabel: string;
  commandItems: MentionItem[];
  agentItems: MentionItem[];
  fileItems: MentionItem[];
  snippetItems: MentionItem[];
  activeIndex: number;
  setActiveIndex: (idx: number) => void;
  onSelect: (item: MentionItem) => void;
  onExecuteCommandNow?: (cmd: AgentSlashCommand) => void;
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
    case 'codebuddy':
      return 'bg-cyan-50 text-cyan-700 border-cyan-200';
    case 'workbuddy':
      return 'bg-teal-50 text-teal-700 border-teal-200';
    case 'omp':
      return 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200';
    case 'grok':
      return 'bg-zinc-100 text-zinc-900 border-zinc-300';
    default:
      return 'bg-slate-100 text-slate-600 border-slate-200';
  }
}

function categoryMeta(
  cat: AgentSlashCommand['category'],
  isZh: boolean
): { label: string; cls: string } {
  switch (cat) {
    case 'context':
      return {
        label: isZh ? '上下文' : 'Context',
        cls: 'border-violet-200 bg-violet-50 text-violet-700'
      };
    case 'mode':
      return {
        label: isZh ? '模式' : 'Mode',
        cls: 'border-sky-200 bg-sky-50 text-sky-700'
      };
    case 'info':
      return {
        label: isZh ? '信息' : 'Info',
        cls: 'border-slate-200 bg-slate-100 text-slate-600'
      };
    default:
      return {
        label: isZh ? '工作流' : 'Workflow',
        cls: 'border-emerald-200 bg-emerald-50 text-emerald-700'
      };
  }
}

function sourceMeta(
  source: AgentSlashCommand['source'] | undefined,
  isZh: boolean
): { label: string; cls: string } {
  if (source === 'native') {
    return {
      label: isZh ? '原生' : 'Native',
      cls: 'border-emerald-200 bg-emerald-50 text-emerald-700'
    };
  }
  if (source === 'skill') {
    return {
      label: isZh ? '技能' : 'Skill',
      cls: 'border-amber-200 bg-amber-50 text-amber-700'
    };
  }
  return {
    label: isZh ? '工作台' : 'Workbench',
    cls: 'border-slate-200 bg-slate-100 text-slate-600'
  };
}

export function buildMentionItems(params: {
  query: string;
  activeAgentId: AgentId;
  commands?: AgentSlashCommand[];
  specialists: SpecialistPreset[];
  agents: AgentDetection[];
  quotas: QuotaProfile[];
  files: string[];
  changedFiles: string[];
  snippets: PromptSnippet[];
}): {
  commandItems: MentionItem[];
  agentItems: MentionItem[];
  fileItems: MentionItem[];
  snippetItems: MentionItem[];
} {
  const q = params.query.trim().toLowerCase();
  const changedSet = new Set(params.changedFiles);
  const catalog =
    params.commands && params.commands.length > 0
      ? params.commands
      : getSlashCommandsForAgent(params.activeAgentId);

  const commandMatches: MentionItem[] = catalog
    .filter((cmd) => {
      if (!q) return true;
      return (
        cmd.name.toLowerCase().includes(q) ||
        cmd.aliases.some((a) => a.toLowerCase().includes(q)) ||
        cmd.titleZh.toLowerCase().includes(q) ||
        cmd.titleEn.toLowerCase().includes(q) ||
        cmd.descZh.toLowerCase().includes(q) ||
        cmd.descEn.toLowerCase().includes(q)
      );
    })
    .map((command) => ({ kind: 'command', command }));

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
    commandItems: commandMatches,
    agentItems: [...specialistMatches, ...cliMatches],
    fileItems: fileMatches,
    snippetItems: snippetMatches
  };
}

export function MentionPopover({
  open,
  tab,
  setTab,
  activeAgentId,
  activeAgentLabel,
  commandItems,
  agentItems,
  fileItems,
  snippetItems,
  activeIndex,
  setActiveIndex,
  onSelect,
  onExecuteCommandNow
}: MentionPopoverProps) {
  const { t, locale } = useI18n();
  const isZh = locale === 'zh';

  const items =
    tab === 'commands'
      ? commandItems
      : tab === 'agents'
        ? agentItems
        : tab === 'files'
          ? fileItems
          : snippetItems;

  const tabSpecs: Array<{ id: MentionTab; label: string; count: number; showCmdIcon?: boolean }> = [
    {
      id: 'commands',
      label: isZh ? '斜杠命令' : 'Commands',
      count: commandItems.length,
      showCmdIcon: true
    },
    { id: 'agents', label: t.mention.agentsTab, count: agentItems.length },
    { id: 'files', label: t.mention.filesTab, count: fileItems.length },
    { id: 'snippets', label: t.mention.snippetsTab, count: snippetItems.length }
  ];

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="mention-popover-panel"
          variants={popoverUpVariants}
          initial="hidden"
          animate="visible"
          exit="exit"
          style={{ transformOrigin: 'bottom left' }}
          className="absolute bottom-full left-0 z-40 mb-2 w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200/95 bg-white/95 shadow-[0_18px_45px_-12px_rgba(15,23,42,0.18)] backdrop-blur-xl"
        >
          {/* Category Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-1 border-b border-slate-100 bg-slate-50/80 px-3 py-2 text-xs">
            <div className="flex items-center gap-1">
              {tabSpecs.map((spec) => {
                const isTabActive = tab === spec.id;
                return (
                  <button
                    key={spec.id}
                    type="button"
                    onClick={() => {
                      setTab(spec.id);
                      setActiveIndex(0);
                    }}
                    className={`relative inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-medium transition ${
                      isTabActive ? 'text-slate-900' : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {isTabActive && (
                      <motion.span
                        layoutId="mention-popover-tab-pill"
                        transition={silkSnappySpring}
                        className="absolute inset-0 rounded-lg bg-white shadow-2xs ring-[0.5px] ring-slate-900/[0.06]"
                      />
                    )}
                    <span className="relative z-10 inline-flex items-center gap-1.5">
                      {spec.showCmdIcon && <TerminalSquare className="h-3 w-3 text-sky-600" />}
                      <span>{spec.label}</span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.2 font-mono text-[10px] text-slate-500">
                        {spec.count}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>

            {tab === 'commands' && (
              <span className="inline-flex items-center gap-1 rounded-full border border-slate-200/80 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600">
                <AgentBrandIcon agentId={activeAgentId} size={12} />
                <span className="max-w-[120px] truncate">{activeAgentLabel}</span>
              </span>
            )}
          </div>

          {/* Item List */}
          <div className="max-h-72 overflow-y-auto p-1.5 text-xs">
            {items.length === 0 ? (
              <div className="px-3 py-6 text-center text-slate-400">{t.mention.noMatch}</div>
            ) : (
              items.map((item, idx) => {
                const active = idx === activeIndex;

                if (item.kind === 'command') {
                  const { command } = item;
                  const cat = categoryMeta(command.category, isZh);
                  const src = sourceMeta(command.source, isZh);
                  const argsHint = isZh ? command.argsHintZh : command.argsHintEn;
                  const title = isZh ? command.titleZh : command.titleEn;
                  const desc = isZh ? command.descZh : command.descEn;
                  return (
                    <div
                      key={`cmd-${command.source ?? 'wb'}-${command.name}`}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => onSelect(item)}
                      className={`group flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-xl px-2.5 py-2 text-left transition ${
                        active ? 'bg-sky-50 text-slate-900' : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-md border border-slate-200/90 bg-white px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-900 shadow-2xs">
                            /{command.name}
                          </span>
                          {argsHint && (
                            <span className="font-mono text-[10px] text-slate-400">{argsHint}</span>
                          )}
                          {title.toLowerCase() !== command.name.toLowerCase() && (
                            <span className="font-semibold text-slate-800">{title}</span>
                          )}
                          <span
                            className={`rounded border px-1.5 py-0.2 text-[9.5px] font-semibold ${src.cls}`}
                          >
                            {src.label}
                          </span>
                          {command.source !== 'skill' && (
                            <span
                              className={`rounded border px-1.5 py-0.2 text-[9.5px] font-medium ${cat.cls}`}
                            >
                              {cat.label}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 truncate text-[11px] text-slate-500">{desc}</div>
                      </div>
                      {command.immediate && onExecuteCommandNow && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onExecuteCommandNow(command);
                          }}
                          title={isZh ? '立即执行此命令' : 'Run command immediately'}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-sky-200 bg-white px-2 py-1 text-[10px] font-semibold text-sky-700 opacity-85 transition hover:bg-sky-600 hover:text-white group-hover:opacity-100"
                        >
                          <Zap className="h-2.5 w-2.5" />
                          <span>{isZh ? '执行' : 'Run'}</span>
                        </button>
                      )}
                    </div>
                  );
                }

                if (item.kind === 'group_member') {
                  return (
                    <button
                      key={`grpmbr-${item.id}`}
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => onSelect(item)}
                      className={`flex w-full items-center justify-between gap-3 rounded-xl px-2.5 py-2 text-left transition ${
                        active ? 'bg-sky-50 text-slate-900' : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-sky-200 bg-white">
                          <AgentBrandIcon agentId={item.agentId} size={15} />
                        </span>
                        <span className="truncate font-semibold text-slate-900">{item.label}</span>
                      </div>
                      <span className="truncate text-[11px] text-slate-400">{item.subtitle}</span>
                    </button>
                  );
                }

                if (item.kind === 'specialist') {
                  const { preset } = item;
                  const name = isZh ? preset.nameZh : preset.nameEn;
                  const desc = isZh ? preset.descZh : preset.descEn;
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
                        {quotaPercent !== null && quotaPercent > 0
                          ? ` · ${t.mention.usedLabel} ${quotaPercent}%`
                          : ''}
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
                        <span className="truncate font-semibold text-slate-900">
                          {snippet.title}
                        </span>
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
        </motion.div>
      )}
    </AnimatePresence>
  );
}
