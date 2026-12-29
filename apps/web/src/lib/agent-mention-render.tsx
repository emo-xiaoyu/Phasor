import type { AgentGroupMember, AgentId } from '@phasor/protocol';
import type { ReactNode } from 'react';
import { AgentBrandIcon } from '../components/AgentBrandIcon';

export interface MentionableAgentSpec {
  id?: string;
  agentId: AgentId;
  name: string;
  handle: string;
}

interface ResolvedMentionEntry {
  handle: string;
  agentId: AgentId;
  name: string;
  cloneTag: string | null;
}

const BUILTIN_FALLBACK_HANDLES: Record<string, { agentId: AgentId; name: string }> = {
  antigravity: { agentId: 'antigravity', name: 'Antigravity' },
  agy: { agentId: 'antigravity', name: 'Antigravity' },
  claude: { agentId: 'claude', name: 'Claude Code' },
  codex: { agentId: 'codex', name: 'Codex CLI' },
  pi: { agentId: 'pi', name: 'Pi CLI' },
  dsh: { agentId: 'dsh', name: 'DeepSeek Harness' },
  gemini: { agentId: 'gemini', name: 'Gemini CLI' },
  opencode: { agentId: 'opencode', name: 'OpenCode' },
  codebuddy: { agentId: 'codebuddy', name: 'CodeBuddy' },
  cbc: { agentId: 'codebuddy', name: 'CodeBuddy' },
  workbuddy: { agentId: 'workbuddy', name: 'WorkBuddy' },
  wb: { agentId: 'workbuddy', name: 'WorkBuddy' },
  omp: { agentId: 'omp', name: 'OMP' },
  grok: { agentId: 'grok', name: 'Grok' },
  simulator: { agentId: 'simulator', name: 'Phasor Simulator' }
};

const ENGINE_ALIASES: Record<string, string[]> = {
  antigravity: ['agy'],
  codebuddy: ['cbc'],
  workbuddy: ['wb']
};

export interface CompiledMentionMatcher {
  regex: RegExp;
  byToken: Map<string, ResolvedMentionEntry>;
}

export function compileAgentMentionMatcher(
  members?: ReadonlyArray<MentionableAgentSpec | AgentGroupMember> | null
): CompiledMentionMatcher | null {
  if (!members || members.length === 0) return null;

  const byToken = new Map<string, ResolvedMentionEntry>();
  const engineCount = new Map<string, number>();
  for (const m of members) {
    const key = m.agentId.toLowerCase();
    engineCount.set(key, (engineCount.get(key) ?? 0) + 1);
  }

  const engineOrdinal = new Map<string, number>();
  for (const m of members) {
    const engineKey = m.agentId.toLowerCase();
    const total = engineCount.get(engineKey) ?? 1;
    const ord = (engineOrdinal.get(engineKey) ?? 0) + 1;
    engineOrdinal.set(engineKey, ord);

    let cloneTag: string | null = null;
    if (total > 1) {
      const nameHashMatch = m.name.match(/#(\d+)/);
      const handleSuffixMatch = m.handle.match(/-(\d+)$/);
      const num = nameHashMatch?.[1] ?? handleSuffixMatch?.[1] ?? (ord > 1 ? String(ord) : null);
      cloneTag = num && num !== '1' ? `#${num}` : null;
    }

    const entry: ResolvedMentionEntry = {
      handle: m.handle,
      agentId: m.agentId,
      name: m.name,
      cloneTag
    };

    const handleLower = m.handle.trim().toLowerCase();
    if (handleLower) {
      byToken.set(handleLower, entry);
    }
    if (total === 1) {
      if (!byToken.has(engineKey)) {
        byToken.set(engineKey, entry);
      }
      for (const alias of ENGINE_ALIASES[engineKey] ?? []) {
        if (!byToken.has(alias)) {
          byToken.set(alias, entry);
        }
      }
    }
  }

  // Also map other known built-in engine handles if referenced in group discussion
  for (const [tok, spec] of Object.entries(BUILTIN_FALLBACK_HANDLES)) {
    if (!byToken.has(tok)) {
      byToken.set(tok, {
        handle: tok,
        agentId: spec.agentId,
        name: spec.name,
        cloneTag: null
      });
    }
  }

  const tokens = [...byToken.keys()].sort((a, b) => b.length - a.length);
  if (tokens.length === 0) return null;
  const escaped = tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const regex = new RegExp(`(^|[^a-zA-Z0-9._-])@(${escaped})(?=$|[^a-zA-Z0-9_-])`, 'gi');
  return { regex, byToken };
}

export function renderAgentMentionChip(
  entry: ResolvedMentionEntry,
  key: string,
  onClickMention?: (handle: string) => void
): ReactNode {
  return (
    <button
      key={key}
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClickMention?.(entry.handle);
      }}
      title={`${entry.name} (@${entry.handle})`}
      className="mx-0.5 inline-flex items-center justify-center gap-0.5 bg-transparent p-0 align-[-4.5px] transition-transform hover:scale-110 active:scale-95"
    >
      <AgentBrandIcon agentId={entry.agentId} size={20} className="rounded-[4px]" />
      {entry.cloneTag && (
        <span className="font-mono text-[10px] font-bold leading-none text-slate-500">
          {entry.cloneTag}
        </span>
      )}
    </button>
  );
}

export function matchExactInlineAgentMention(
  innerCode: string,
  matcher: CompiledMentionMatcher | null | undefined
): ResolvedMentionEntry | null {
  if (!matcher) return null;
  const trimmed = innerCode.trim();
  if (!trimmed.startsWith('@')) return null;
  const key = trimmed.slice(1).toLowerCase();
  return matcher.byToken.get(key) ?? null;
}

export function renderTextWithAgentMentionIcons(
  text: string,
  matcher: CompiledMentionMatcher | null | undefined,
  keyPrefix: string,
  onClickMention?: (handle: string) => void
): ReactNode[] {
  if (!matcher || !text.includes('@')) {
    return [text];
  }
  const out: ReactNode[] = [];
  matcher.regex.lastIndex = 0;
  let lastIndex = 0;
  let seq = 0;
  let m: RegExpExecArray | null = matcher.regex.exec(text);
  while (m !== null) {
    const leading = m[1] ?? '';
    const token = m[2] ?? '';
    const atStart = m.index + leading.length;
    if (atStart > lastIndex) {
      out.push(text.slice(lastIndex, atStart));
    }
    const entry = matcher.byToken.get(token.toLowerCase());
    if (entry) {
      out.push(renderAgentMentionChip(entry, `${keyPrefix}-am-${seq++}`, onClickMention));
    } else {
      out.push(`@${token}`);
    }
    lastIndex = m.index + m[0].length;
    m = matcher.regex.exec(text);
  }
  if (lastIndex < text.length) {
    out.push(text.slice(lastIndex));
  }
  return out.length > 0 ? out : [text];
}
