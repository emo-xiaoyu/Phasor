import type { EventNode, Run, SubagentTraceEntry, SubagentTraceStep } from '@phasor/protocol';
import {
  ArrowUpRight,
  Bot,
  Brain,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  FileCode2,
  FileDiff,
  FilePenLine,
  FileText,
  GitFork,
  Layers,
  Loader2,
  MessageSquare,
  MessageSquarePlus,
  Pin,
  Search,
  Sparkles,
  SquareTerminal,
  Terminal,
  Wrench
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { useI18n } from '../i18n';
import {
  extractEditStepDiff,
  type FileDiffSummary,
  lookupFileGitDiff,
  parseUnifiedGitDiffByFile
} from '../lib/diff-utils';
import { applePanelSpring } from '../lib/motion';
import {
  extractPhasorBrowserActionKey,
  extractPhasorComputerActionKey,
  formatPhasorBrowserTarget,
  formatPhasorComputerTarget
} from '../lib/phasor-device-trace';
import { getTraceThinkingSpineClasses, renderTraceCategoryIcon } from '../lib/trace-icons';
import { ContextMenu, type ContextMenuEntry, type ContextMenuState } from './ContextMenu';

const TRACE_ACCORDION_TRANSITION = {
  height: { duration: 0.24, ease: [0.22, 1, 0.36, 1] as const },
  opacity: { duration: 0.18, ease: 'easeOut' as const }
};

function ScrollableThoughtBox({
  content,
  isStreaming,
  taskId,
  onOpenFile
}: {
  content: string;
  isStreaming: boolean;
  taskId?: string | null;
  onOpenFile?: (filePath: string, options?: OpenFileOptions) => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const pinnedRef = useRef(true);

  useEffect(() => {
    if (!isStreaming) return;
    const el = scrollRef.current;
    if (el && pinnedRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [content, isStreaming]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    pinnedRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 28;
  };

  return (
    <div
      ref={scrollRef}
      onScroll={handleScroll}
      className="mt-1 ml-2 max-h-56 overflow-y-auto rounded-r-lg border-l-2 border-violet-200/80 bg-slate-50/50 py-1.5 pr-2 pl-3 text-[12px] leading-relaxed text-slate-600"
    >
      <MarkdownView
        content={content}
        isStreaming={isStreaming}
        onOpenFile={onOpenFile}
        taskId={taskId}
      />
    </div>
  );
}

import { type OpenFileOptions, usePhasorStore } from '../store';
import { AgentBrandIcon } from './AgentBrandIcon';
import { MarkdownView } from './MarkdownView';
import { MultiCursorOverlay } from './MultiCursorOverlay';

type ToolCategory =
  | 'plan'
  | 'subagent'
  | 'subagent_wakeup'
  | 'skill_read'
  | 'skill_call'
  | 'mcp_read'
  | 'mcp_call'
  | 'file_read'
  | 'file_write'
  | 'file_delete'
  | 'file_move'
  | 'command'
  | 'web_search'
  | 'web_fetch'
  | 'browser'
  | 'computer'
  | 'media'
  | 'approval'
  | 'ask_user'
  | 'compact'
  | 'retry'
  | 'tool';

export interface ActiveSubagentBrief {
  id: string;
  role: string;
  typeName: string;
  prompt: string;
}

interface PlanStepItem {
  title: string;
  status: string;
}

interface DelegatedTaskPreview {
  agentId: string;
  ref?: string;
  capability?: 'readOnly' | 'write';
  prompt: string;
}

interface ParsedToolStep {
  kind: 'tool';
  id: string;
  callNode: EventNode;
  resultNode?: EventNode;
  category: ToolCategory;
  isSearch: boolean;
  toolName: string;
  target: string;
  planSteps?: PlanStepItem[];
  delegatedTasks?: DelegatedTaskPreview[];
  delegationMode?: 'parallel' | 'pipeline' | 'dag' | 'loop';
  diffSummary?: FileDiffSummary | null;
  filePathToOpen: string | null;
  lineStart?: number | null;
  lineEnd?: number | null;
  inputPreview: string;
  outputPreview: string;
  status: 'running' | 'done' | 'error';
  startMs: number;
  endMs: number;
  durationMs: number;
}

interface ThinkingStep {
  kind: 'thinking';
  id: string;
  node?: EventNode;
  title: string;
  content: string;
  implicit: boolean;
  nextActionSummary?: string;
  startMs: number;
  endMs: number;
  durationMs: number;
  isStreaming: boolean;
}

type SpineEntry =
  | ThinkingStep
  | {
      kind: 'tool_batch';
      id: string;
      steps: ParsedToolStep[];
      hasRunning: boolean;
    };

interface ExecutionTraceViewProps {
  taskId?: string | null;
  run?: Run;
  traceNodes: EventNode[];
  isActive: boolean;
  isTurnRunning?: boolean;
  segmentStartMs?: number;
  segmentEndMs?: number;
  activePlanTitle?: string | null;
  activeSubagents?: ActiveSubagentBrief[];
  streamingNodeIds: Record<string, boolean>;
  worktreePath?: string;
  onTraceNode: (nodeId: string) => void;
  onOpenFile: (filePath: string, options?: OpenFileOptions) => void;
}

function tryParseJson(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return null;
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function stripWorkspacePrefix(rawPath: string, worktreePath?: string): string {
  let clean = rawPath.trim().replace(/^file:\/\//i, '');
  if (/^\/[a-zA-Z]:\//.test(clean)) {
    clean = clean.slice(1);
  }
  const normClean = clean.replace(/\\/g, '/');
  if (worktreePath) {
    const normWt = worktreePath.replace(/\\/g, '/').replace(/\/+$/, '');
    if (normClean.toLowerCase().startsWith(`${normWt.toLowerCase()}/`)) {
      return normClean.slice(normWt.length + 1);
    }
  }
  return normClean;
}

function formatDuration(ms: number, locale: 'zh' | 'en'): string {
  const sec = Math.max(0.1, ms / 1000);
  if (sec < 60) {
    return locale === 'zh' ? `${sec.toFixed(1)} 秒` : `${sec.toFixed(1)}s`;
  }
  const mins = Math.floor(sec / 60);
  const rem = Math.round(sec % 60);
  return locale === 'zh' ? `${mins} 分 ${rem} 秒` : `${mins}m ${rem}s`;
}

function formatClock(ms: number): string {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  });
}

function normalizeDelegatedAgentId(raw: string): string {
  const cleaned = raw.replace(/^@/, '').trim().toLowerCase();
  if (!cleaned) return '';
  if (cleaned === 'agy' || cleaned === 'antigravity-cli') return 'antigravity';
  if (cleaned === 'cbc' || cleaned === 'codebuddy-code') return 'codebuddy';
  if (cleaned === 'wb' || cleaned === 'workbuddy-desktop') return 'workbuddy';
  if (cleaned === 'deepseek' || cleaned === 'deepseek-harness') return 'dsh';
  if (cleaned === 'oh-my-pi') return 'omp';
  if (cleaned === 'grok-cli' || cleaned === 'xai') return 'grok';
  if (cleaned === 'claude-code') return 'claude';
  if (cleaned === 'gemini-cli') return 'gemini';
  return cleaned;
}

function extractBalancedJsonObject(src: string, startBraceIdx: number): string | null {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = startBraceIdx; i < src.length; i++) {
    const ch = src[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        return src.slice(startBraceIdx, i + 1);
      }
    }
  }
  return null;
}

export type WrappedPhasorDelegationCall = {
  toolName: 'phasor_delegate_agents' | 'phasor_spawn_worker';
  params: Record<string, unknown>;
};

function sliceShellCommandSegment(text: string, startIdx: number): string {
  let inSingle = false;
  let inDouble = false;
  let escapeNext = false;
  for (let i = startIdx; i < text.length; i++) {
    const ch = text[i];
    if (escapeNext) {
      escapeNext = false;
      continue;
    }
    if (ch === '\\' && !inSingle) {
      escapeNext = true;
      continue;
    }
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      continue;
    }
    if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      continue;
    }
    if (!inSingle && !inDouble) {
      if (ch === '\n' || ch === '\r') {
        const lineSegment = text.slice(startIdx, i);
        // Support heredoc payloads such as `mcp__phasor_workbench_phasor_delegate_agents - <<'EOF'\n{...}\nEOF`
        const heredocMatch = lineSegment.match(
          /<<-?\s*(?:'([^']+)'|"([^"]+)"|([A-Za-z0-9_]+))\s*$/
        );
        if (heredocMatch) {
          const delim = heredocMatch[1] || heredocMatch[2] || heredocMatch[3];
          const bodyStart = ch === '\r' && text[i + 1] === '\n' ? i + 2 : i + 1;
          const escapedDelim = delim.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const endRe = new RegExp(`(?:^|\\r?\\n)[ \\t]*${escapedDelim}(?:\\r?\\n|$)`);
          const endMatch = endRe.exec(text.slice(bodyStart));
          if (endMatch) {
            return text.slice(startIdx, bodyStart + endMatch.index);
          }
          return text.slice(startIdx);
        }
        return lineSegment;
      }
      if (ch === ';' || ch === '|') {
        return text.slice(startIdx, i);
      }
      if (ch === '&' && text[i + 1] === '&') {
        return text.slice(startIdx, i);
      }
    }
  }
  return text.slice(startIdx);
}

function parseShellCliFlags(segment: string): Record<string, unknown> {
  const params: Record<string, unknown> = {};
  const len = segment.length;
  let i = 0;

  const readToken = (): string => {
    while (i < len && /\s/.test(segment[i])) i++;
    if (i >= len) return '';
    const quote = segment[i];
    if (quote === '"' || quote === "'") {
      i++;
      let out = '';
      while (i < len) {
        const ch = segment[i];
        if (quote === "'") {
          if (ch === "'" && segment.slice(i, i + 4) === "'\\''") {
            out += "'";
            i += 4;
            continue;
          }
          if (ch === "'") {
            i++;
            break;
          }
          out += ch;
          i++;
        } else {
          if (ch === '\\' && i + 1 < len) {
            const next = segment[i + 1];
            out += next === 'n' ? '\n' : next === 't' ? '\t' : next;
            i += 2;
            continue;
          }
          if (ch === '"') {
            i++;
            break;
          }
          out += ch;
          i++;
        }
      }
      return out;
    }
    const start = i;
    while (i < len && !/\s/.test(segment[i])) i++;
    return segment.slice(start, i);
  };

  while (i < len) {
    while (i < len && /\s/.test(segment[i])) i++;
    if (i >= len) break;
    if (segment[i] === '-' && segment[i + 1] === '-') {
      const flagStart = i + 2;
      let flagEnd = flagStart;
      while (flagEnd < len && /[a-zA-Z0-9_-]/.test(segment[flagEnd])) flagEnd++;
      const rawKey = segment.slice(flagStart, flagEnd);
      i = flagEnd;
      if (!rawKey) {
        i++;
        continue;
      }
      let rawVal = '';
      if (segment[i] === '=') {
        i++;
        rawVal = readToken();
      } else {
        const saved = i;
        while (i < len && /\s/.test(segment[i])) i++;
        if (i < len && !(segment[i] === '-' && segment[i + 1] === '-')) {
          rawVal = readToken();
        } else {
          i = saved;
          rawVal = 'true';
        }
      }
      const key =
        rawKey === 'agent_id'
          ? 'agentId'
          : rawKey === 'worktree_mode'
            ? 'worktreeMode'
            : rawKey === 'parent_task_id'
              ? 'parentTaskId'
              : rawKey;
      let parsedVal: unknown = rawVal;
      if (rawVal === 'true') parsedVal = true;
      else if (rawVal === 'false') parsedVal = false;
      else if (rawVal.startsWith('{') || rawVal.startsWith('[')) {
        try {
          parsedVal = JSON.parse(rawVal);
        } catch {
          parsedVal = rawVal;
        }
      }
      params[key] = parsedVal;
    } else {
      readToken();
    }
  }
  return params;
}

export function extractAllShellWrappedPhasorDelegations(
  commandText: string
): WrappedPhasorDelegationCall[] {
  if (!commandText) return [];
  const normalized = commandText.replace(/\\\r?\n/g, ' ');
  const cmdRe =
    /(?:^|[\s;|&])(?:mcp__phasor[_-]workbench[_-]+)?(phasor_delegate_agents|phasor_spawn_worker|phasor_spawn_subtopic)\b/gi;
  const results: WrappedPhasorDelegationCall[] = [];
  for (const match of normalized.matchAll(cmdRe)) {
    const rawMatched = match[1].toLowerCase();
    const matchedTool: 'phasor_delegate_agents' | 'phasor_spawn_worker' =
      rawMatched === 'phasor_delegate_agents' ? 'phasor_delegate_agents' : 'phasor_spawn_worker';
    const tailStart = (match.index ?? 0) + match[0].length;
    const segment = sliceShellCommandSegment(normalized, tailStart);
    // Ignore --help / -h inspection probes
    if (/^\s*(?:--help|-h)(?:\s|$)/i.test(segment)) continue;

    // 1. Try JSON argument form (e.g. `-j '{...}'` or bare `'{...}'`)
    const unescaped = segment.replace(/'\\''/g, "'");
    const braceIdx = unescaped.indexOf('{');
    let parsedParams: Record<string, unknown> | null = null;
    if (braceIdx >= 0) {
      const jsonSlice = extractBalancedJsonObject(unescaped, braceIdx);
      if (jsonSlice) {
        try {
          const obj = JSON.parse(jsonSlice);
          if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
            parsedParams = obj as Record<string, unknown>;
          }
        } catch {
          // Fall through to CLI flag parsing
        }
      }
    }

    // 2. Fallback: CLI flag form (e.g. OMP `--title "agy-greeting" --agentId "antigravity" --prompt "..."`)
    if (!parsedParams) {
      const flagParams = parseShellCliFlags(segment);
      const hasUseful =
        matchedTool === 'phasor_spawn_worker'
          ? Boolean(flagParams.title || flagParams.agentId || flagParams.agent || flagParams.prompt)
          : Array.isArray(flagParams.tasks);
      if (hasUseful) {
        parsedParams = flagParams;
      }
    }

    if (parsedParams) {
      results.push({ toolName: matchedTool, params: parsedParams });
    }
  }
  return results;
}

export function extractShellWrappedPhasorDelegation(
  commandText: string
): WrappedPhasorDelegationCall | null {
  return extractAllShellWrappedPhasorDelegations(commandText)[0] ?? null;
}

export function extractAllResultWrappedPhasorDelegations(
  resultContent: string
): WrappedPhasorDelegationCall[] {
  if (
    !resultContent ||
    !/phasor_delegate_agents|phasor_spawn_worker|phasor_spawn_subtopic/i.test(resultContent)
  ) {
    return [];
  }
  const parsed = tryParseJson(resultContent);
  if (!parsed) return [];
  const outputObj =
    parsed.output && typeof parsed.output === 'object'
      ? (parsed.output as Record<string, unknown>)
      : parsed;
  const metaObj =
    outputObj.metadata && typeof outputObj.metadata === 'object'
      ? (outputObj.metadata as Record<string, unknown>)
      : outputObj;
  const toolCalls = Array.isArray(metaObj.toolCalls)
    ? (metaObj.toolCalls as Array<Record<string, unknown>>)
    : [];
  const results: WrappedPhasorDelegationCall[] = [];
  for (const call of toolCalls) {
    if (!call || typeof call !== 'object') continue;
    const rawTool = String(call.tool ?? call.toolName ?? call.name ?? '').toLowerCase();
    const matchedTool: 'phasor_delegate_agents' | 'phasor_spawn_worker' | null = rawTool.includes(
      'phasor_delegate_agents'
    )
      ? 'phasor_delegate_agents'
      : rawTool.includes('phasor_spawn_worker') || rawTool.includes('phasor_spawn_subtopic')
        ? 'phasor_spawn_worker'
        : null;
    if (!matchedTool) continue;
    const rawInput =
      call.input && typeof call.input === 'object'
        ? (call.input as Record<string, unknown>)
        : call.params && typeof call.params === 'object'
          ? (call.params as Record<string, unknown>)
          : call.arguments && typeof call.arguments === 'object'
            ? (call.arguments as Record<string, unknown>)
            : null;
    if (rawInput) {
      results.push({ toolName: matchedTool, params: rawInput });
    }
  }
  return results;
}

export function extractResultWrappedPhasorDelegation(
  resultContent: string
): WrappedPhasorDelegationCall | null {
  return extractAllResultWrappedPhasorDelegations(resultContent)[0] ?? null;
}

function buildPhasorDelegationStepFields(
  toolName: 'phasor_delegate_agents' | 'phasor_spawn_worker',
  effectiveParams: Record<string, unknown>
): {
  category: 'subagent';
  isSearch: false;
  toolName: 'phasor_delegate_agents' | 'phasor_spawn_worker';
  target: string;
  delegatedTasks?: DelegatedTaskPreview[];
  delegationMode?: 'parallel' | 'pipeline' | 'dag' | 'loop';
  filePathToOpen: null;
  inputPreview: string;
} | null {
  if (toolName === 'phasor_spawn_worker') {
    const workerTitle = String(effectiveParams.title ?? '').trim();
    const workerAgent = normalizeDelegatedAgentId(
      String(effectiveParams.agentId ?? effectiveParams.agent ?? '')
    );
    const workerPrompt = String(
      effectiveParams.prompt ?? effectiveParams.initialPrompt ?? ''
    ).trim();
    const target = workerTitle
      ? `${workerTitle}${workerAgent ? ` (@${workerAgent})` : ''}`
      : workerAgent
        ? `@${workerAgent}`
        : 'worker';
    return {
      category: 'subagent',
      isSearch: false,
      toolName: 'phasor_spawn_worker',
      target,
      delegatedTasks: workerAgent
        ? [{ agentId: workerAgent, ref: workerTitle || undefined, prompt: workerPrompt }]
        : undefined,
      filePathToOpen: null,
      inputPreview: workerPrompt || JSON.stringify(effectiveParams, null, 2)
    };
  }

  if (!Array.isArray(effectiveParams.tasks)) return null;
  const taskItems = effectiveParams.tasks as Array<Record<string, unknown>>;
  const delegatedTasks: DelegatedTaskPreview[] = taskItems
    .map((tk) => {
      const normAgent = normalizeDelegatedAgentId(String(tk.agent ?? tk.agentId ?? ''));
      const prompt = String(tk.prompt ?? tk.instruction ?? '').trim();
      const ref = typeof tk.ref === 'string' && tk.ref.trim() ? tk.ref.trim() : undefined;
      const capability: 'readOnly' | 'write' | undefined =
        tk.capability === 'readOnly' || tk.readOnly === true
          ? 'readOnly'
          : tk.capability === 'write'
            ? 'write'
            : undefined;
      if (!normAgent) return null;
      return { agentId: normAgent, ref, capability, prompt };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);
  const labels = delegatedTasks.map((tk) => tk.ref || `@${tk.agentId}`).filter(Boolean);
  const hasExplicitDeps = taskItems.some((tk) => {
    const deps = Array.isArray(tk.dependsOn)
      ? tk.dependsOn
      : Array.isArray(tk.depends_on)
        ? tk.depends_on
        : [];
    return deps.some((d) => typeof d === 'string' && d.trim().length > 0);
  });
  const delegationMode: 'parallel' | 'pipeline' | 'dag' | 'loop' =
    effectiveParams.mode === 'loop'
      ? 'loop'
      : effectiveParams.mode === 'dag' || hasExplicitDeps
        ? 'dag'
        : effectiveParams.mode === 'pipeline'
          ? 'pipeline'
          : 'parallel';
  const modeTag =
    delegationMode === 'loop'
      ? 'loop'
      : delegationMode === 'dag'
        ? 'dag'
        : delegationMode === 'pipeline'
          ? 'pipeline'
          : delegatedTasks.length > 1
            ? 'parallel'
            : '';
  const target =
    labels.length > 0
      ? `${labels.join(', ')}${modeTag ? ` (${modeTag})` : ''}`
      : String(effectiveParams.summary ?? 'delegate');
  return {
    category: 'subagent',
    isSearch: false,
    toolName: 'phasor_delegate_agents',
    target,
    delegatedTasks: delegatedTasks.length > 0 ? delegatedTasks : undefined,
    delegationMode,
    filePathToOpen: null,
    inputPreview: JSON.stringify(effectiveParams, null, 2)
  };
}

export function classifyToolCall(
  node: EventNode,
  worktreePath?: string,
  wakeupTargetLabel?: string,
  isZh = true
): {
  category: ToolCategory;
  isSearch: boolean;
  toolName: string;
  target: string;
  planSteps?: PlanStepItem[];
  delegatedTasks?: DelegatedTaskPreview[];
  delegationMode?: 'parallel' | 'pipeline' | 'dag' | 'loop';
  diffSummary?: FileDiffSummary | null;
  filePathToOpen: string | null;
  lineStart?: number | null;
  lineEnd?: number | null;
  inputPreview: string;
} {
  const parsed = tryParseJson(node.content);
  const rawName = String(
    node.meta?.toolName ??
      parsed?.name ??
      parsed?.tool_name ??
      parsed?.tool ??
      node.title
        .replace(/^Antigravity(?: \(ACP(?: Fallback)?\))? Tool(?: Done| Error)?:\s*/i, '')
        .replace(/^Claude Tool:\s*/i, '')
        .replace(/^Codex (?:Command|Tool|File Edit):\s*/i, '')
        .replace(/^(?:Grok|WorkBuddy) Tool:\s*/i, '')
        .replace(/^Tool:\s*/i, '')
  ).trim();
  const lowerName = rawName.toLowerCase();
  const acpKind = String(node.meta?.acpKind ?? '').toLowerCase();
  const acpDisplayTitle = String(node.meta?.displayTitle ?? '').trim();
  const acpLocations = Array.isArray(node.meta?.locations)
    ? (node.meta?.locations as Array<{ path?: string; line?: number }>)
    : [];
  const acpLoc = acpLocations.find((l) => typeof l?.path === 'string' && l.path);
  const acpLocPath = acpLoc?.path ?? '';
  const acpLocLine = typeof acpLoc?.line === 'number' && acpLoc.line > 0 ? acpLoc.line : null;
  const metaRawInput =
    node.meta?.rawInput && typeof node.meta.rawInput === 'object'
      ? (node.meta.rawInput as Record<string, unknown>)
      : undefined;
  const params =
    (parsed?.parameters as Record<string, unknown> | undefined) ??
    (parsed?.input as Record<string, unknown> | undefined) ??
    (parsed?.rawInput as Record<string, unknown> | undefined) ??
    parsed ??
    metaRawInput ??
    {};

  // 0. Subagent wakeup notification
  const stepType = String(node.meta?.stepType ?? parsed?.step_type ?? '').toLowerCase();
  if (lowerName.includes('system_message') || stepType === 'system_message') {
    return {
      category: 'subagent_wakeup',
      isSearch: false,
      toolName: 'system_message',
      target: wakeupTargetLabel || 'Subagent report received',
      filePathToOpen: null,
      inputPreview: JSON.stringify(parsed ?? params, null, 2)
    };
  }

  // 0b. Subagent delegation / management (Antigravity, Claude Code Task/Agent, CodeBuddy DeferExecuteTool, Grok use_tool, OpenCode execute, OMP shell-wrapped MCP, Phasor MCP)
  const unwrappedMcpToolName =
    lowerName === 'call_mcp_tool' ||
    lowerName === 'deferexecutetool' ||
    lowerName === 'use_tool' ||
    lowerName.startsWith('mcp_') ||
    lowerName.startsWith('mcp__')
      ? String(
          params.toolName ?? params.ToolName ?? params.tool_name ?? params.tool ?? params.name ?? ''
        ).toLowerCase()
      : '';
  const shellCommandCandidate =
    typeof params.command === 'string'
      ? params.command
      : typeof params.CommandLine === 'string'
        ? params.CommandLine
        : typeof params.cmd === 'string'
          ? params.cmd
          : acpDisplayTitle.replace(/^\$\s*/, '');
  const isShellLikeTool =
    /^(bash|execute|exec|exec_command|local_shell|run_command|shell|terminal|powershell|cmd)$/i.test(
      lowerName
    ) || acpKind === 'execute';
  const shellWrappedDelegation =
    !unwrappedMcpToolName &&
    !lowerName.includes('phasor_delegate_agents') &&
    !lowerName.includes('phasor_spawn_worker') &&
    !lowerName.includes('phasor_spawn_subtopic') &&
    isShellLikeTool
      ? extractShellWrappedPhasorDelegation(shellCommandCandidate)
      : null;

  const effectiveToolLower = shellWrappedDelegation?.toolName || unwrappedMcpToolName || lowerName;
  const effectiveParams: Record<string, unknown> = shellWrappedDelegation
    ? shellWrappedDelegation.params
    : params.tool_input &&
        typeof params.tool_input === 'object' &&
        !Array.isArray(params.tool_input)
      ? (params.tool_input as Record<string, unknown>)
      : params.params && typeof params.params === 'object' && !Array.isArray(params.params)
        ? (params.params as Record<string, unknown>)
        : params.Arguments && typeof params.Arguments === 'object'
          ? (params.Arguments as Record<string, unknown>)
          : params.arguments && typeof params.arguments === 'object'
            ? (params.arguments as Record<string, unknown>)
            : params;

  if (
    /^(invoke_subagent|subagent|delegate_task|manage_subagents|browser_subagent|send_message|agent|task|spawn_agent|dispatch_agent|phasor_spawn_worker|phasor_spawn_subtopic|phasor_delegate_agents|swarm)$/i.test(
      effectiveToolLower
    ) ||
    /invoke_subagent|delegate_task|spawn_agent|dispatch_agent|phasor_spawn_worker|phasor_spawn_subtopic|phasor_delegate_agents/.test(
      effectiveToolLower
    ) ||
    stepType === 'subagent'
  ) {
    if (
      effectiveToolLower.includes('phasor_spawn_worker') ||
      effectiveToolLower.includes('phasor_spawn_subtopic')
    ) {
      const built = buildPhasorDelegationStepFields('phasor_spawn_worker', effectiveParams);
      if (built) return built;
    }

    if (effectiveToolLower.includes('phasor_delegate_agents')) {
      const built = buildPhasorDelegationStepFields('phasor_delegate_agents', effectiveParams);
      if (built) return built;
    }
    const subInfo =
      (node.meta?.subagentInfo as { subagents?: Array<Record<string, unknown>> } | undefined) ??
      (parsed?.subagent_info as { subagents?: Array<Record<string, unknown>> } | undefined);
    const subagentsArr = Array.isArray(subInfo?.subagents) ? subInfo.subagents : [];
    if (subagentsArr.length > 0) {
      const target = subagentsArr
        .map((sa) => {
          const r = String(sa.role ?? '').trim();
          const tp = String(sa.type_name ?? '').trim();
          if (r && tp) return `${r} (${tp})`;
          return r || tp || 'subagent';
        })
        .join(', ');
      const preview = subagentsArr
        .map((sa) => {
          const r = String(sa.role ?? '').trim();
          const tp = String(sa.type_name ?? '').trim();
          const p = String(sa.initial_prompt ?? '').trim();
          return `[${tp || 'subagent'}] ${r}\n\n${p}`.trim();
        })
        .join('\n\n---\n\n');
      return {
        category: 'subagent',
        isSearch: false,
        toolName: rawName || 'invoke_subagent',
        target,
        filePathToOpen: null,
        inputPreview: preview || JSON.stringify(params, null, 2)
      };
    }

    const metaRole =
      typeof node.meta?.subagentRole === 'string' ? node.meta.subagentRole.trim() : '';
    const role =
      metaRole ||
      String(
        params.Role ??
          params.role ??
          params.description ??
          params.title ??
          params.name ??
          params.TypeName ??
          params.subagent_type ??
          params.agentId ??
          params.Recipient ??
          params.Action ??
          ''
      ).trim();
    const typeHint = String(
      node.meta?.subagentType ??
        params.TypeName ??
        params.type_name ??
        params.subagent_type ??
        params.agentId ??
        ''
    ).trim();
    const targetLabel =
      role && typeHint && role.toLowerCase() !== typeHint.toLowerCase()
        ? `${role} (${typeHint})`
        : role || rawName;
    return {
      category: 'subagent',
      isSearch: false,
      toolName: rawName,
      target: targetLabel,
      filePathToOpen: null,
      inputPreview: JSON.stringify(params, null, 2)
    };
  }

  // 0c. Plan / step checklist updates
  if (
    /^(update_steps|update_focus|todowrite|todo_write|enterplanmode|exitplanmode)$/i.test(
      lowerName
    ) ||
    acpKind === 'think'
  ) {
    const rawSteps = Array.isArray(params.steps) ? params.steps : [];
    const planSteps: PlanStepItem[] = rawSteps
      .map((s) => {
        const obj = s as { title?: unknown; status?: unknown };
        return {
          title: String(obj.title ?? '').trim(),
          status: String(obj.status ?? 'pending')
        };
      })
      .filter((s) => s.title);

    const activeStep = planSteps.find((s) => s.status === 'in_progress');
    const doneCount = planSteps.filter((s) => s.status === 'done').length;
    const focusStr = typeof params.focus === 'string' ? params.focus.trim() : '';
    const target = activeStep
      ? `${activeStep.title}${planSteps.length > 0 ? ` (${doneCount}/${planSteps.length})` : ''}`
      : focusStr ||
        (planSteps.length > 0
          ? `${planSteps[planSteps.length - 1].title} (${doneCount}/${planSteps.length})`
          : rawName);

    return {
      category: 'plan',
      isSearch: false,
      toolName: rawName,
      target,
      planSteps: planSteps.length > 0 ? planSteps : undefined,
      filePathToOpen: null,
      inputPreview: JSON.stringify(params, null, 2)
    };
  }

  // 0d. Approval gate / ask user question
  if (
    /^(ask_question|ask_user|askuserquestion|ask_user_question|request_user_input|confirm_with_user)$/i.test(
      lowerName
    )
  ) {
    const questions = Array.isArray(params.questions)
      ? (params.questions as Array<{ question?: string }>)
      : [];
    const qText = String(
      questions[0]?.question ?? params.question ?? params.prompt ?? params.message ?? rawName
    ).trim();
    return {
      category: 'ask_user',
      isSearch: false,
      toolName: rawName,
      target: qText.length > 80 ? `${qText.slice(0, 77)}...` : qText,
      filePathToOpen: null,
      inputPreview: JSON.stringify(params, null, 2)
    };
  }
  if (
    /^(request_approval|approval|permission|request_permission|approve_action)$/i.test(lowerName) ||
    stepType === 'approval'
  ) {
    const target = String(
      params.title ?? params.command ?? params.reason ?? params.description ?? rawName
    ).trim();
    return {
      category: 'approval',
      isSearch: false,
      toolName: rawName,
      target: target.length > 80 ? `${target.slice(0, 77)}...` : target,
      filePathToOpen: null,
      inputPreview: JSON.stringify(params, null, 2)
    };
  }

  // 0e. Context compaction / automatic retry
  if (
    /compact|summarize_context|compress_context|prune_context/i.test(lowerName) ||
    stepType === 'compact'
  ) {
    const target = String(params.reason ?? params.summary ?? rawName).trim();
    return {
      category: 'compact',
      isSearch: false,
      toolName: rawName,
      target,
      filePathToOpen: null,
      inputPreview: JSON.stringify(params, null, 2)
    };
  }
  if (/^(retry|auto_retry|backoff_retry)$/i.test(lowerName) || stepType === 'retry') {
    const target = String(params.reason ?? params.error ?? rawName).trim();
    return {
      category: 'retry',
      isSearch: false,
      toolName: rawName,
      target,
      filePathToOpen: null,
      inputPreview: JSON.stringify(params, null, 2)
    };
  }

  const strippedDisplayPath = acpDisplayTitle.replace(/^File\s+/i, '').trim();
  const rawPath = String(
    acpLocPath ||
      params.Path ||
      params.path ||
      params.filePath ||
      params.file_path ||
      params.TargetFile ||
      params.AbsolutePath ||
      params.SearchPath ||
      params.DirectoryPath ||
      (acpKind === 'read' || acpKind === 'edit' ? strippedDisplayPath : '') ||
      ''
  ).trim();
  const relPath = rawPath ? stripWorkspacePrefix(rawPath, worktreePath) : '';

  const rawStartLine =
    params.StartLine ?? params.startLine ?? params.start_line ?? params.offset ?? acpLocLine;
  const rawEndLine = params.EndLine ?? params.endLine ?? params.end_line;
  const rawLimit = params.limit;
  const lineStartNum = typeof rawStartLine === 'number' && rawStartLine > 0 ? rawStartLine : null;
  const lineEndNum =
    typeof rawEndLine === 'number' && rawEndLine > 0
      ? rawEndLine
      : lineStartNum !== null && typeof rawLimit === 'number' && rawLimit > 0
        ? lineStartNum + rawLimit - 1
        : lineStartNum;
  const lineSuffix =
    lineStartNum !== null
      ? lineEndNum !== null && lineEndNum > lineStartNum
        ? ` L${lineStartNum}-${lineEndNum}`
        : ` L${lineStartNum}`
      : '';

  // 0d. Phasor Computer Control & Built-in Browser (MCP, wrapped MCP, skill/guide loads, or direct HTTP)
  const guideSkillId =
    effectiveToolLower.includes('phasor_get_skill_guide') ||
    lowerName.includes('phasor_get_skill_guide')
      ? String(effectiveParams.skillId ?? params.skillId ?? '')
          .trim()
          .toLowerCase()
      : '';
  const acpDisplayLower = acpDisplayTitle.toLowerCase();
  const isPhasorComputerAction =
    effectiveToolLower.includes('phasor_computer_') ||
    lowerName.includes('phasor_computer_') ||
    acpDisplayLower.includes('phasor_computer_') ||
    guideSkillId === 'phasor-computer' ||
    relPath.toLowerCase().includes('phasor-computer') ||
    (isShellLikeTool && /\/api\/computer\/|phasor_computer_/i.test(shellCommandCandidate));

  if (isPhasorComputerAction) {
    const computerActionKey = extractPhasorComputerActionKey(
      effectiveToolLower,
      lowerName,
      shellCommandCandidate,
      acpDisplayTitle
    );
    const target = formatPhasorComputerTarget({
      actionKey: computerActionKey,
      params: effectiveParams,
      isSkillGuide:
        guideSkillId === 'phasor-computer' || relPath.toLowerCase().includes('phasor-computer'),
      fallbackName: rawName,
      isZh
    });
    return {
      category: 'computer',
      isSearch: false,
      toolName: effectiveToolLower || rawName || 'phasor_computer',
      target,
      filePathToOpen: relPath || null,
      inputPreview: JSON.stringify(effectiveParams, null, 2)
    };
  }

  const isPhasorBrowserAction =
    effectiveToolLower.includes('phasor_browser_') ||
    lowerName.includes('phasor_browser_') ||
    acpDisplayLower.includes('phasor_browser_') ||
    guideSkillId === 'phasor-browser' ||
    relPath.toLowerCase().includes('phasor-browser') ||
    (isShellLikeTool && /\/api\/browser\/|phasor_browser_/i.test(shellCommandCandidate));

  if (isPhasorBrowserAction) {
    const browserActionKey = extractPhasorBrowserActionKey(
      effectiveToolLower,
      lowerName,
      shellCommandCandidate,
      acpDisplayTitle
    );
    const target = formatPhasorBrowserTarget({
      actionKey: browserActionKey,
      params: effectiveParams,
      isSkillGuide:
        guideSkillId === 'phasor-browser' || relPath.toLowerCase().includes('phasor-browser'),
      fallbackName: rawName,
      isZh
    });
    return {
      category: 'browser',
      isSearch: false,
      toolName: effectiveToolLower || rawName || 'phasor_browser',
      target,
      filePathToOpen: relPath || null,
      inputPreview: JSON.stringify(effectiveParams, null, 2)
    };
  }

  // 1. Skill read vs skill execution
  if (
    /skill/i.test(lowerName) ||
    relPath.toLowerCase().includes('/skills/') ||
    /\/skill\.md$/i.test(relPath)
  ) {
    const skillMatch = relPath.match(/skills\/([^/]+)\//i);
    const skillName = String(
      params.skill ?? params.skillName ?? params.name ?? skillMatch?.[1] ?? (relPath || rawName)
    );
    const isSkillRead =
      relPath.toLowerCase().includes('/skills/') ||
      /\/skill\.md$/i.test(relPath) ||
      /read|view|list|get|load|inspect/i.test(lowerName);
    return {
      category: isSkillRead ? 'skill_read' : 'skill_call',
      isSearch: false,
      toolName: rawName || 'skill',
      target: skillName,
      filePathToOpen: relPath || null,
      inputPreview: JSON.stringify(params, null, 2)
    };
  }

  // 2. MCP resource read vs MCP tool call
  if (
    lowerName.startsWith('mcp_') ||
    lowerName.startsWith('mcp__') ||
    lowerName === 'call_mcp_tool' ||
    lowerName === 'list_resources' ||
    lowerName === 'read_resource' ||
    lowerName === 'list_mcp_resources' ||
    lowerName === 'read_mcp_resource' ||
    lowerName.includes('mcp')
  ) {
    const server = String(params.ServerName ?? params.server ?? '').trim();
    const mcpTool = String(params.ToolName ?? params.tool ?? params.uri ?? rawName).trim();
    const target = server ? `${server} · ${mcpTool}` : mcpTool;
    const isMcpRead =
      /^(list_resources|read_resource|list_mcp_resources|read_mcp_resource|list_resource_templates)$/i.test(
        lowerName
      ) || /resource|list_|read_|get_/i.test(lowerName);
    return {
      category: isMcpRead ? 'mcp_read' : 'mcp_call',
      isSearch: false,
      toolName: rawName || 'mcp',
      target,
      filePathToOpen: null,
      inputPreview: JSON.stringify(params, null, 2)
    };
  }

  // 2b. Browser automation
  if (
    /^browser$/i.test(lowerName) ||
    /browser_|playwright|puppeteer|devtools|click_element|fill_form|navigate_page|take_screenshot|page_snapshot|open_url_in_browser/i.test(
      lowerName
    )
  ) {
    const target = String(
      params.url ?? params.Url ?? params.selector ?? params.action ?? rawName
    ).trim();
    return {
      category: 'browser',
      isSearch: false,
      toolName: rawName || 'browser',
      target: target.length > 80 ? `${target.slice(0, 77)}...` : target,
      filePathToOpen: null,
      inputPreview: JSON.stringify(params, null, 2)
    };
  }

  // 2c. Media / image / diagram generation
  if (
    /generate_image|image_gen|text_to_image|edit_image|generate_video|generate_audio|create_chart|render_diagram/i.test(
      lowerName
    )
  ) {
    const target = String(params.ImageName ?? params.prompt ?? params.Prompt ?? rawName).trim();
    return {
      category: 'media',
      isSearch: false,
      toolName: rawName || 'media',
      target: target.length > 80 ? `${target.slice(0, 77)}...` : target,
      filePathToOpen: relPath || null,
      inputPreview: JSON.stringify(params, null, 2)
    };
  }

  // 2d. Web search & URL fetch
  if (
    /^(search_web|web_search|websearch|google_search|bing_search|tavily_search|perplexity_search)$/i.test(
      lowerName
    ) ||
    /web_search|search_web/i.test(lowerName)
  ) {
    const queryStr = String(params.query ?? params.Query ?? params.q ?? rawName).trim();
    return {
      category: 'web_search',
      isSearch: false,
      toolName: rawName || 'search_web',
      target: queryStr.length > 80 ? `${queryStr.slice(0, 77)}...` : queryStr,
      filePathToOpen: null,
      inputPreview: JSON.stringify(params, null, 2)
    };
  }
  if (
    acpKind === 'fetch' ||
    /^(web_fetch|webfetch|fetch_url|read_url|read_url_content|http_get|http_request|get_webpage)$/i.test(
      lowerName
    ) ||
    /web_fetch|fetch_url|read_url/i.test(lowerName)
  ) {
    const urlStr = String(params.url ?? params.Url ?? params.uri ?? rawName).trim();
    return {
      category: 'web_fetch',
      isSearch: false,
      toolName: rawName || 'web_fetch',
      target: urlStr.length > 80 ? `${urlStr.slice(0, 77)}...` : urlStr,
      filePathToOpen: null,
      inputPreview: JSON.stringify(params, null, 2)
    };
  }

  // 2e. File delete & move/rename
  if (
    acpKind === 'delete' ||
    /^(delete_file|remove_file|rm_file|unlink|delete_path)$/i.test(lowerName)
  ) {
    return {
      category: 'file_delete',
      isSearch: false,
      toolName: rawName || 'delete_file',
      target: relPath || rawName,
      filePathToOpen: null,
      inputPreview: JSON.stringify(params, null, 2)
    };
  }
  if (acpKind === 'move' || /^(move_file|rename_file|mv_file|move_path)$/i.test(lowerName)) {
    const dest = String(
      params.destination ?? params.to ?? params.newPath ?? params.targetPath ?? ''
    ).trim();
    const destRel = dest ? stripWorkspacePrefix(dest, worktreePath) : '';
    const moveTarget =
      relPath && destRel ? `${relPath} → ${destRel}` : relPath || destRel || rawName;
    return {
      category: 'file_move',
      isSearch: false,
      toolName: rawName || 'move_file',
      target: moveTarget,
      filePathToOpen: destRel || relPath || null,
      inputPreview: JSON.stringify(params, null, 2)
    };
  }

  // 3. File read / workspace search
  const isSearchTool =
    acpKind === 'search' ||
    /grep|find_by_name|glob|search|list_dir|workspace_scan/i.test(lowerName);
  if (
    acpKind === 'read' ||
    isSearchTool ||
    /^(read_file|view_file|read_text_file|cat|open_file)$/i.test(lowerName)
  ) {
    const queryStr = String(
      params.Query ?? params.query ?? params.Pattern ?? params.pattern ?? ''
    ).trim();
    const target = relPath ? `${relPath}${lineSuffix}` : queryStr || rawName;
    return {
      category: 'file_read',
      isSearch: isSearchTool,
      toolName: rawName || 'read_file',
      target,
      filePathToOpen: !isSearchTool && relPath ? relPath : null,
      lineStart: lineStartNum,
      lineEnd: lineEndNum,
      inputPreview: JSON.stringify(params, null, 2)
    };
  }

  // 4. File edit / write
  if (
    acpKind === 'edit' ||
    /write|edit|replace_file_content|multi_replace_file_content|filechange|file_edit|apply_patch/i.test(
      lowerName
    ) ||
    node.title.toLowerCase().includes('file edit')
  ) {
    const diffSummary = extractEditStepDiff(params, node.content, rawName || 'edit_file');
    return {
      category: 'file_write',
      isSearch: false,
      toolName: rawName || 'edit_file',
      target: relPath || rawName,
      diffSummary,
      filePathToOpen: relPath || null,
      lineStart: lineStartNum,
      lineEnd: lineEndNum,
      inputPreview: JSON.stringify(params, null, 2)
    };
  }

  // 5. Terminal command execution (including background task management)
  if (
    acpKind === 'execute' ||
    /run_command|command|bash|powershell|exec|shell|manage_task|schedule/i.test(lowerName) ||
    node.title.toLowerCase().includes('command')
  ) {
    const cmdText = String(
      params.CommandLine ??
        params.command ??
        params.cmd ??
        (params.Action ? `${rawName} · ${String(params.Action)}` : rawName)
    ).trim();
    return {
      category: 'command',
      isSearch: false,
      toolName: rawName || 'run_command',
      target: cmdText.length > 90 ? `${cmdText.slice(0, 87)}...` : cmdText,
      filePathToOpen: null,
      inputPreview: JSON.stringify(params, null, 2)
    };
  }

  // 6. Generic tool
  const fallbackTarget =
    relPath || String(params.url ?? params.query ?? params.prompt ?? '').trim() || rawName;
  return {
    category: 'tool',
    isSearch: false,
    toolName: rawName || 'tool',
    target: fallbackTarget.length > 80 ? `${fallbackTarget.slice(0, 77)}...` : fallbackTarget,
    filePathToOpen: relPath || null,
    inputPreview: parsed ? JSON.stringify(params, null, 2) : node.content
  };
}

function extractResultSummary(resultNode: EventNode): { text: string; hasError: boolean } {
  const parsed = tryParseJson(resultNode.content);
  const errObj = parsed?.error as { message?: string } | string | undefined;
  const hasError =
    Boolean(resultNode.meta?.hasError) || Boolean(errObj) || /error|failed/i.test(resultNode.title);

  if (errObj) {
    const msg =
      typeof errObj === 'string' ? errObj : String(errObj.message ?? JSON.stringify(errObj));
    return { text: msg, hasError: true };
  }
  if (parsed?.output !== undefined) {
    return {
      text:
        typeof parsed.output === 'string' ? parsed.output : JSON.stringify(parsed.output, null, 2),
      hasError
    };
  }
  return { text: resultNode.content, hasError };
}

function SubagentStepIcon({ kind }: { kind: SubagentTraceStep['kind'] }) {
  const traceIconPreset = usePhasorStore(
    (s) => s.settings.general?.traceIconPreset ?? 'porcelain-mono'
  );
  switch (kind) {
    case 'thought':
      return <Brain className="mt-0.5 h-3 w-3 shrink-0 text-violet-500" />;
    case 'read':
      return <FileText className="mt-0.5 h-3 w-3 shrink-0 text-sky-600" />;
    case 'edit':
      return <FilePenLine className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600" />;
    case 'search':
      return <Search className="mt-0.5 h-3 w-3 shrink-0 text-indigo-500" />;
    case 'command':
      return traceIconPreset === 'classic-minimal' ? (
        <Terminal className="mt-0.5 h-3 w-3 shrink-0 text-amber-600" />
      ) : (
        <SquareTerminal className="mt-0.5 h-3 w-3 shrink-0 text-amber-600" />
      );
    case 'message':
      return <MessageSquare className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600" />;
    default:
      return <Wrench className="mt-0.5 h-3 w-3 shrink-0 text-slate-500" />;
  }
}

function subagentStepKindLabel(kind: SubagentTraceStep['kind'], isZh: boolean): string {
  switch (kind) {
    case 'thought':
      return isZh ? '思考' : 'Thought';
    case 'read':
      return isZh ? '读取' : 'Read';
    case 'edit':
      return isZh ? '编辑' : 'Edit';
    case 'search':
      return isZh ? '搜索' : 'Search';
    case 'command':
      return isZh ? '命令' : 'Run';
    case 'message':
      return isZh ? '汇报' : 'Report';
    default:
      return isZh ? '工具' : 'Tool';
  }
}

function extractSubagentConvId(step: ParsedToolStep): string | null {
  const fromMeta = String(
    step.callNode.meta?.childSessionId ??
      (Array.isArray(step.callNode.meta?.receiverThreadIds)
        ? (step.callNode.meta.receiverThreadIds[0] ?? '')
        : '') ??
      ''
  ).trim();
  const fromResultMeta = String(
    Array.isArray(step.resultNode?.meta?.receiverThreadIds)
      ? (step.resultNode?.meta?.receiverThreadIds[0] ?? '')
      : ''
  ).trim();
  const fromToolCallId = String(step.callNode.meta?.toolCallId ?? '').trim();
  const parsedOut = tryParseJson(step.outputPreview);
  const parsedIn = tryParseJson(step.callNode.content);
  const outReceivers = Array.isArray(parsedOut?.receiverThreadIds)
    ? String(parsedOut?.receiverThreadIds[0] ?? '')
    : '';
  const inReceivers = Array.isArray(parsedIn?.receiverThreadIds)
    ? String(parsedIn?.receiverThreadIds[0] ?? '')
    : '';
  const convId = String(
    fromMeta ||
      fromResultMeta ||
      parsedOut?.conversationId ||
      parsedOut?.conversation_id ||
      parsedOut?.sessionId ||
      outReceivers ||
      parsedIn?.conversationId ||
      parsedIn?.childSessionId ||
      inReceivers ||
      parsedIn?.Recipient ||
      ''
  ).trim();
  return convId || fromToolCallId || null;
}

function extractSubagentTaskId(step: ParsedToolStep): string | null {
  const parsedOut = tryParseJson(step.outputPreview);
  const parsedIn = tryParseJson(step.callNode.content);
  const workerObj = (parsedOut?.worker ?? parsedOut?.task) as Record<string, unknown> | undefined;
  const tid = String(
    workerObj?.id ??
      parsedOut?.workerTaskId ??
      parsedOut?.taskId ??
      parsedIn?.workerTaskId ??
      parsedIn?.taskId ??
      ''
  ).trim();
  return tid || null;
}

export function ExecutionTraceView({
  taskId,
  run,
  traceNodes,
  isActive,
  isTurnRunning,
  segmentStartMs,
  segmentEndMs,
  activePlanTitle,
  activeSubagents,
  streamingNodeIds,
  worktreePath,
  onTraceNode,
  onOpenFile
}: ExecutionTraceViewProps) {
  const { locale, t } = useI18n();
  const isZh = locale === 'zh';
  const resolvedTaskId = taskId ?? run?.taskId ?? traceNodes[0]?.taskId ?? null;
  const effectiveTurnRunning = isTurnRunning ?? isActive;
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [expanded, setExpanded] = useState(() => Boolean(effectiveTurnRunning || isActive));
  const prevRunningRef = useRef(effectiveTurnRunning);
  const [openBatchIds, setOpenBatchIds] = useState<Record<string, boolean>>({});
  const [openStepIds, setOpenStepIds] = useState<Record<string, boolean>>({});
  const [subagentTraces, setSubagentTraces] = useState<SubagentTraceEntry[]>([]);
  const [subagentTracesLoading, setSubagentTracesLoading] = useState(false);

  const allTasks = usePhasorStore((s) => s.tasks);
  const agents = usePhasorStore((s) => s.agents);
  const nodesByTask = usePhasorStore((s) => s.nodesByTask);
  const diffByTask = usePhasorStore((s) => s.diffByTask);
  const selectTask = usePhasorStore((s) => s.selectTask);
  const insertTextIntoComposer = usePhasorStore((s) => s.insertTextIntoComposer);
  const pinFileToCanvas = usePhasorStore((s) => s.pinFileToCanvas);
  const [traceCtx, setTraceCtx] = useState<ContextMenuState<ParsedToolStep> | null>(null);
  const traceIconPreset = usePhasorStore(
    (s) => s.settings.general?.traceIconPreset ?? 'porcelain-mono'
  );
  const childTasks = useMemo(
    () => (run?.taskId ? allTasks.filter((tk) => tk.parentTaskId === run.taskId) : []),
    [allTasks, run?.taskId]
  );
  const gitDiffByFile = useMemo(
    () => parseUnifiedGitDiffByFile(run?.taskId ? (diffByTask[run.taskId]?.diff ?? '') : ''),
    [diffByTask, run?.taskId]
  );

  // Live 200ms stopwatch only while THIS segment is active
  useEffect(() => {
    if (!isActive) return;
    setNowMs(Date.now());
    const timer = setInterval(() => setNowMs(Date.now()), 200);
    return () => clearInterval(timer);
  }, [isActive]);

  // Expand while running, auto-collapse cleanly when the turn completes
  useEffect(() => {
    if (effectiveTurnRunning) {
      setExpanded(true);
    } else if (prevRunningRef.current && !effectiveTurnRunning) {
      setExpanded(false);
    }
    prevRunningRef.current = effectiveTurnRunning;
  }, [effectiveTurnRunning]);

  const {
    entries,
    subagentStepIds,
    totalStepCount,
    totalDurationMs,
    totalDiffAdded,
    totalDiffRemoved,
    liveStatusText,
    categorySummaryText
  } = useMemo(() => {
    const runStartMs = run?.startedAt ? Date.parse(run.startedAt) : Date.now();
    const startMs = segmentStartMs ?? runStartMs;
    const isContinuationSegment = Boolean(segmentStartMs && segmentStartMs > runStartMs + 500);

    // 1. Pair tool_call + tool_result and collect raw timeline items
    const rawItems: Array<ThinkingStep | ParsedToolStep> = [];
    const pendingTools: ParsedToolStep[] = [];
    const companionStepsByPrimaryId = new Map<string, ParsedToolStep[]>();
    let sawSubagentInSegment = false;

    for (const node of traceNodes) {
      // Nested child events emitted inside a subagent are shown inside the subagent drilldown & LiveSubagentDeck
      if (node.meta?.parentToolUseId) continue;
      const nodeMs = Date.parse(node.createdAt) || startMs;
      if (node.type === 'thought') {
        const prevEnd = rawItems.length > 0 ? rawItems[rawItems.length - 1].endMs : startMs;
        const computedDuration = Math.max(0, nodeMs - prevEnd);
        rawItems.push({
          kind: 'thinking',
          id: node.id,
          node,
          title: node.title,
          content: node.content,
          implicit: false,
          startMs: prevEnd,
          endMs: nodeMs,
          durationMs: computedDuration,
          isStreaming: Boolean(streamingNodeIds[node.id])
        });
      } else if (node.type === 'tool_call') {
        const info = classifyToolCall(node, worktreePath, t.trace.subagentWakeupTarget, isZh);
        if (
          info.category === 'subagent_wakeup' &&
          !isContinuationSegment &&
          !sawSubagentInSegment
        ) {
          continue;
        }
        if (info.category === 'subagent') {
          sawSubagentInSegment = true;
        }
        const parsedNodeContent = tryParseJson(node.content);
        const parsedErr = parsedNodeContent?.error;
        const callId = String(node.meta?.toolCallId ?? '').trim();

        // Deduplicate streaming tool_call updates that share the same toolCallId (e.g. CodeBuddy DeferExecuteTool `{}` followed by full params)
        if (callId) {
          const existingPending = pendingTools.find(
            (p) => !p.resultNode && String(p.callNode.meta?.toolCallId ?? '').trim() === callId
          );
          if (existingPending) {
            const incomingEmpty =
              !info.inputPreview ||
              info.inputPreview.trim() === '{}' ||
              info.inputPreview.trim() === '""';
            const existingHasInput =
              Boolean(existingPending.inputPreview) &&
              existingPending.inputPreview.trim() !== '{}' &&
              existingPending.inputPreview.trim() !== '""';
            if (!(incomingEmpty && existingHasInput)) {
              existingPending.callNode = node;
              existingPending.category = info.category;
              existingPending.isSearch = info.isSearch;
              existingPending.toolName = info.toolName;
              existingPending.target = info.target || existingPending.target;
              existingPending.planSteps = info.planSteps ?? existingPending.planSteps;
              existingPending.delegatedTasks =
                info.delegatedTasks ?? existingPending.delegatedTasks;
              existingPending.delegationMode =
                info.delegationMode ?? existingPending.delegationMode;
              existingPending.filePathToOpen =
                info.filePathToOpen ?? existingPending.filePathToOpen;
              existingPending.lineStart = info.lineStart ?? existingPending.lineStart;
              existingPending.lineEnd = info.lineEnd ?? existingPending.lineEnd;
              existingPending.inputPreview = info.inputPreview;
            }
            existingPending.diffSummary =
              info.diffSummary ??
              (info.category === 'file_write' || info.category === 'file_delete'
                ? lookupFileGitDiff(gitDiffByFile, info.filePathToOpen || info.target)
                : (existingPending.diffSummary ?? null));
            if (parsedErr) {
              existingPending.outputPreview = JSON.stringify(parsedErr, null, 2);
              existingPending.status = 'error';
            }
            continue;
          }
        }

        const step: ParsedToolStep = {
          kind: 'tool',
          id: node.id,
          callNode: node,
          category: info.category,
          isSearch: info.isSearch,
          toolName: info.toolName,
          target: info.target,
          planSteps: info.planSteps,
          delegatedTasks: info.delegatedTasks,
          delegationMode: info.delegationMode,
          diffSummary:
            info.diffSummary ??
            (info.category === 'file_write' || info.category === 'file_delete'
              ? lookupFileGitDiff(gitDiffByFile, info.filePathToOpen || info.target)
              : null),
          filePathToOpen: info.filePathToOpen,
          lineStart: info.lineStart ?? null,
          lineEnd: info.lineEnd ?? null,
          inputPreview: info.inputPreview,
          outputPreview: parsedErr ? JSON.stringify(parsedErr, null, 2) : '',
          status: parsedErr ? 'error' : isActive ? 'running' : 'done',
          startMs: nodeMs,
          endMs: nodeMs,
          durationMs: 0
        };
        pendingTools.push(step);
        rawItems.push(step);

        // Expand multi-call shell-wrapped Phasor delegations (e.g. OMP spawning multiple workers in one bash call)
        const rawShellCmd =
          typeof parsedNodeContent?.command === 'string'
            ? parsedNodeContent.command
            : typeof parsedNodeContent?.cmd === 'string'
              ? parsedNodeContent.cmd
              : '';
        if (rawShellCmd) {
          const allShellCalls = extractAllShellWrappedPhasorDelegations(rawShellCmd);
          if (allShellCalls.length > 1) {
            const companions: ParsedToolStep[] = [];
            for (let extraIdx = 1; extraIdx < allShellCalls.length; extraIdx++) {
              const extraCall = allShellCalls[extraIdx];
              const extraBuilt = buildPhasorDelegationStepFields(
                extraCall.toolName,
                extraCall.params
              );
              if (!extraBuilt) continue;
              const extraStep: ParsedToolStep = {
                kind: 'tool',
                id: `${node.id}:shell:${extraIdx}`,
                callNode: node,
                category: extraBuilt.category,
                isSearch: false,
                toolName: extraBuilt.toolName,
                target: extraBuilt.target,
                delegatedTasks: extraBuilt.delegatedTasks,
                delegationMode: extraBuilt.delegationMode,
                filePathToOpen: null,
                lineStart: null,
                lineEnd: null,
                inputPreview: extraBuilt.inputPreview,
                outputPreview: '',
                status: parsedErr ? 'error' : isActive ? 'running' : 'done',
                startMs: nodeMs,
                endMs: nodeMs,
                durationMs: 0
              };
              companions.push(extraStep);
              rawItems.push(extraStep);
              sawSubagentInSegment = true;
            }
            if (companions.length > 0) {
              companionStepsByPrimaryId.set(step.id, companions);
            }
          }
        }
      } else if (node.type === 'tool_result') {
        const resultCallId = String(node.meta?.toolCallId ?? '');
        const resultToolName = String(node.meta?.toolName ?? '').toLowerCase();
        const isSysMsg = resultToolName.includes('system_message');
        if (isSysMsg && !isContinuationSegment && !sawSubagentInSegment) {
          continue;
        }
        let matchedIdx = -1;
        if (resultCallId) {
          for (let i = pendingTools.length - 1; i >= 0; i--) {
            if (
              !pendingTools[i].resultNode &&
              String(pendingTools[i].callNode.meta?.toolCallId ?? '') === resultCallId
            ) {
              matchedIdx = i;
              break;
            }
          }
        }
        if (matchedIdx === -1) {
          for (let i = pendingTools.length - 1; i >= 0; i--) {
            if (
              !pendingTools[i].resultNode &&
              (!resultToolName || pendingTools[i].toolName.toLowerCase() === resultToolName)
            ) {
              matchedIdx = i;
              break;
            }
          }
        }
        if (matchedIdx === -1 && pendingTools.length > 0 && !isSysMsg) {
          matchedIdx = pendingTools.length - 1;
        }
        const summary = extractResultSummary(node);
        if (matchedIdx >= 0) {
          const targetStep = pendingTools[matchedIdx];
          targetStep.resultNode = node;
          targetStep.outputPreview = summary.text;
          targetStep.endMs = nodeMs;
          targetStep.durationMs = Math.max(0, nodeMs - targetStep.startMs);
          targetStep.status = summary.hasError ? 'error' : 'done';
          const companions = companionStepsByPrimaryId.get(targetStep.id);
          if (companions) {
            for (const cStep of companions) {
              cStep.resultNode = node;
              cStep.outputPreview = summary.text;
              cStep.endMs = nodeMs;
              cStep.durationMs = targetStep.durationMs;
              cStep.status = targetStep.status;
            }
          }
          if (targetStep.category !== 'subagent' || !targetStep.delegatedTasks?.length) {
            const resultDelegations = extractAllResultWrappedPhasorDelegations(node.content);
            if (resultDelegations.length > 0) {
              const firstUpgraded = buildPhasorDelegationStepFields(
                resultDelegations[0].toolName,
                resultDelegations[0].params
              );
              if (firstUpgraded) {
                targetStep.category = firstUpgraded.category;
                targetStep.isSearch = false;
                targetStep.toolName = firstUpgraded.toolName;
                targetStep.target = firstUpgraded.target;
                targetStep.delegatedTasks = firstUpgraded.delegatedTasks;
                targetStep.delegationMode = firstUpgraded.delegationMode;
                targetStep.inputPreview = firstUpgraded.inputPreview;
                sawSubagentInSegment = true;
              }
              if (resultDelegations.length > 1) {
                const insertPos = rawItems.indexOf(targetStep);
                const extraSteps: ParsedToolStep[] = [];
                for (let extraIdx = 1; extraIdx < resultDelegations.length; extraIdx++) {
                  const extra = buildPhasorDelegationStepFields(
                    resultDelegations[extraIdx].toolName,
                    resultDelegations[extraIdx].params
                  );
                  if (!extra) continue;
                  extraSteps.push({
                    kind: 'tool',
                    id: `${targetStep.id}:wrapped:${extraIdx}`,
                    callNode: targetStep.callNode,
                    resultNode: node,
                    category: extra.category,
                    isSearch: false,
                    toolName: extra.toolName,
                    target: extra.target,
                    delegatedTasks: extra.delegatedTasks,
                    delegationMode: extra.delegationMode,
                    filePathToOpen: null,
                    lineStart: null,
                    lineEnd: null,
                    inputPreview: extra.inputPreview,
                    outputPreview: summary.text,
                    status: targetStep.status,
                    startMs: targetStep.startMs,
                    endMs: targetStep.endMs,
                    durationMs: targetStep.durationMs
                  });
                }
                if (extraSteps.length > 0) {
                  if (insertPos >= 0) {
                    rawItems.splice(insertPos + 1, 0, ...extraSteps);
                  } else {
                    rawItems.push(...extraSteps);
                  }
                }
              }
            }
          }
          const resultLocs = Array.isArray(node.meta?.locations)
            ? (node.meta?.locations as Array<{ path?: string }>)
            : [];
          const fullLoc = resultLocs.find((l) => typeof l?.path === 'string' && l.path)?.path;
          if (fullLoc) {
            const rel = stripWorkspacePrefix(fullLoc, worktreePath);
            if (rel) {
              targetStep.target = rel;
              if (targetStep.category === 'file_read' || targetStep.category === 'file_write') {
                if (!targetStep.isSearch) {
                  targetStep.filePathToOpen = rel;
                }
              }
              if (
                (targetStep.category === 'file_write' || targetStep.category === 'file_delete') &&
                !targetStep.diffSummary
              ) {
                targetStep.diffSummary = lookupFileGitDiff(gitDiffByFile, rel);
              }
            }
          }
        } else {
          const info = classifyToolCall(node, worktreePath, t.trace.subagentWakeupTarget, isZh);
          if (info.category === 'subagent') {
            sawSubagentInSegment = true;
          }
          rawItems.push({
            kind: 'tool',
            id: node.id,
            callNode: node,
            resultNode: node,
            category: info.category,
            isSearch: info.isSearch,
            toolName: info.toolName,
            target: info.target,
            planSteps: info.planSteps,
            delegatedTasks: info.delegatedTasks,
            delegationMode: info.delegationMode,
            filePathToOpen: info.filePathToOpen,
            inputPreview: info.inputPreview,
            outputPreview: info.category === 'subagent_wakeup' ? '' : summary.text,
            status: summary.hasError ? 'error' : 'done',
            startMs: nodeMs,
            endMs: nodeMs,
            durationMs: 0
          });
        }
      } else if (node.type === 'approval') {
        rawItems.push({
          kind: 'tool',
          id: node.id,
          callNode: node,
          category: 'approval',
          isSearch: false,
          toolName: 'approval',
          target: node.title || t.trace.approvalGate,
          filePathToOpen: null,
          inputPreview: node.content || node.title,
          outputPreview: '',
          status: isActive ? 'running' : 'done',
          startMs: nodeMs,
          endMs: nodeMs,
          durationMs: 0
        });
      } else if (node.type === 'status') {
        if (node.meta?.slashCommand || node.meta?.sessionCleared) continue;
        const statusText = `${node.title} ${node.content}`.toLowerCase();
        const isCompact = /compact|压缩上下文|compress_context|summarize_context/.test(statusText);
        const isRetry = /retry|重试|rate.?limit|429|backoff/.test(statusText);
        if (isCompact || isRetry) {
          rawItems.push({
            kind: 'tool',
            id: node.id,
            callNode: node,
            category: isCompact ? 'compact' : 'retry',
            isSearch: false,
            toolName: isCompact ? 'compact' : 'retry',
            target: (
              node.title ||
              node.content ||
              (isCompact ? t.trace.contextCompact : t.trace.retryStep)
            ).slice(0, 80),
            filePathToOpen: null,
            inputPreview: node.content || node.title,
            outputPreview: '',
            status: 'done',
            startMs: nodeMs,
            endMs: nodeMs,
            durationMs: 0
          });
        }
      }
    }

    const lastNodeEndMs = rawItems.length > 0 ? rawItems[rawItems.length - 1].endMs : startMs;
    const endMs = isActive ? nowMs : (segmentEndMs ?? lastNodeEndMs);

    // Close out any running tool duration with current timestamp if segment is active
    for (const item of rawItems) {
      if (item.kind === 'tool' && item.status === 'running') {
        item.endMs = endMs;
        item.durationMs = Math.max(0, endMs - item.startMs);
      }
    }

    // 2. Keep real plaintext thinking nodes only (do not fabricate empty historical thinking gaps)
    const withThinkingGaps: Array<ThinkingStep | ParsedToolStep> = [];
    const subagentHeadline =
      activeSubagents && activeSubagents.length > 0
        ? activeSubagents.length === 1
          ? t.trace.subagentRunningSingle.replace(
              '{role}',
              `${activeSubagents[0].role}${activeSubagents[0].typeName ? ` (${activeSubagents[0].typeName})` : ''}`
            )
          : t.trace.subagentRunningMulti
              .replace('{n}', String(activeSubagents.length))
              .replace('{roles}', activeSubagents.map((s) => s.role).join('、'))
        : null;

    const emptyActiveTitle = subagentHeadline
      ? subagentHeadline
      : activePlanTitle
        ? `${t.trace.executingPlanPrefix}${activePlanTitle}...`
        : isContinuationSegment
          ? t.trace.waitingNextStep
          : t.trace.bootingNow;

    if (rawItems.length === 0) {
      if (isActive) {
        withThinkingGaps.push({
          kind: 'thinking',
          id: `${run?.id ?? 'live'}-${startMs}-boot`,
          title: emptyActiveTitle,
          content: '',
          implicit: true,
          startMs,
          endMs: nowMs,
          durationMs: Math.max(0, nowMs - startMs),
          isStreaming: true
        });
      }
    } else {
      for (const item of rawItems) {
        withThinkingGaps.push(item);
      }

      const lastItem = rawItems[rawItems.length - 1];
      if (
        isActive &&
        lastItem.kind === 'tool' &&
        lastItem.status !== 'running' &&
        nowMs - lastItem.endMs >= 1000
      ) {
        withThinkingGaps.push({
          kind: 'thinking',
          id: `${lastItem.id}-tail-think`,
          title: activePlanTitle
            ? `${t.trace.executingPlanPrefix}${activePlanTitle}...`
            : t.trace.thinkingNow,
          content: '',
          implicit: true,
          startMs: lastItem.endMs,
          endMs: nowMs,
          durationMs: Math.max(0, nowMs - lastItem.endMs),
          isStreaming: true
        });
      }
    }

    // 3. Group consecutive tool steps into batches while keeping thinking nodes separate
    const spine: SpineEntry[] = [];
    for (const item of withThinkingGaps) {
      if (item.kind === 'thinking') {
        spine.push(item);
      } else {
        const prev = spine[spine.length - 1];
        if (prev && prev.kind === 'tool_batch') {
          prev.steps.push(item);
          if (item.status === 'running') prev.hasRunning = true;
        } else {
          spine.push({
            kind: 'tool_batch',
            id: `batch-${item.id}`,
            steps: [item],
            hasRunning: item.status === 'running'
          });
        }
      }
    }

    // 4. Compute summary stats & live status phrase
    const allTools = rawItems.filter((i): i is ParsedToolStep => i.kind === 'tool');
    const getCategoryLabel = (s: ParsedToolStep): string => {
      switch (s.category) {
        case 'plan':
          return t.trace.updatePlan;
        case 'subagent':
          return s.toolName.toLowerCase().includes('phasor_spawn_worker')
            ? t.trace.spawnSubtopic
            : s.toolName.toLowerCase().includes('phasor_delegate_agents')
              ? t.trace.delegateInline
              : t.trace.callSubagent;
        case 'subagent_wakeup':
          return t.trace.subagentWakeupBadge;
        case 'skill_read':
          return t.trace.readSkill;
        case 'skill_call':
          return t.trace.callSkill;
        case 'mcp_read':
          return t.trace.readMcp;
        case 'mcp_call':
          return t.trace.callMcp;
        case 'file_read':
          return s.isSearch ? t.trace.searchWorkspace : t.trace.readFile;
        case 'file_write':
          return t.trace.editFile;
        case 'file_delete':
          return t.trace.deleteFile;
        case 'file_move':
          return t.trace.moveFile;
        case 'command':
          return t.trace.runCommand;
        case 'web_search':
          return t.trace.webSearch;
        case 'web_fetch':
          return t.trace.webFetch;
        case 'browser':
          return t.trace.browserAction;
        case 'computer':
          return t.trace.computerAction;
        case 'media':
          return t.trace.generateMedia;
        case 'approval':
          return t.trace.approvalGate;
        case 'ask_user':
          return t.trace.askUser;
        case 'compact':
          return t.trace.contextCompact;
        case 'retry':
          return t.trace.retryStep;
        default:
          return t.trace.callTool;
      }
    };

    const summarizeSteps = (steps: ParsedToolStep[]) => {
      const subagentSteps = steps.filter((s) => s.category === 'subagent');
      const spawnSubtopicCount = subagentSteps.filter((s) =>
        s.toolName.toLowerCase().includes('phasor_spawn_worker')
      ).length;
      const delegateInlineCount = subagentSteps.filter((s) =>
        s.toolName.toLowerCase().includes('phasor_delegate_agents')
      ).length;
      const otherSubagentCount = subagentSteps.length - spawnSubtopicCount - delegateInlineCount;
      const c = {
        plan: steps.filter((s) => s.category === 'plan').length,
        spawnSubtopic: spawnSubtopicCount,
        delegateInline: delegateInlineCount,
        subagent: otherSubagentCount,
        cmd: steps.filter((s) => s.category === 'command').length,
        read: steps.filter((s) => s.category === 'file_read' && !s.isSearch).length,
        search: steps.filter((s) => s.category === 'file_read' && s.isSearch).length,
        edit: steps.filter((s) => s.category === 'file_write').length,
        del: steps.filter((s) => s.category === 'file_delete').length,
        move: steps.filter((s) => s.category === 'file_move').length,
        skill: steps.filter((s) => s.category === 'skill_read' || s.category === 'skill_call')
          .length,
        mcp: steps.filter((s) => s.category === 'mcp_read' || s.category === 'mcp_call').length,
        web: steps.filter((s) => s.category === 'web_search' || s.category === 'web_fetch').length,
        browser: steps.filter((s) => s.category === 'browser').length,
        computer: steps.filter((s) => s.category === 'computer').length,
        media: steps.filter((s) => s.category === 'media').length,
        approval: steps.filter((s) => s.category === 'approval' || s.category === 'ask_user')
          .length,
        compact: steps.filter((s) => s.category === 'compact').length,
        retry: steps.filter((s) => s.category === 'retry').length,
        tool: steps.filter((s) => s.category === 'tool').length
      };
      const segs: string[] = [];
      if (c.plan > 0) segs.push(t.trace.batchPlan.replace('{n}', String(c.plan)));
      if (c.delegateInline > 0) {
        segs.push(t.trace.batchDelegateInline.replace('{n}', String(c.delegateInline)));
      }
      if (c.spawnSubtopic > 0) {
        segs.push(t.trace.batchSpawnSubtopic.replace('{n}', String(c.spawnSubtopic)));
      }
      if (c.subagent > 0) segs.push(t.trace.batchSubagent.replace('{n}', String(c.subagent)));
      if (c.cmd > 0) segs.push(t.trace.batchCmd.replace('{n}', String(c.cmd)));
      if (c.read > 0) segs.push(t.trace.batchRead.replace('{n}', String(c.read)));
      if (c.search > 0) segs.push(t.trace.batchSearch.replace('{n}', String(c.search)));
      if (c.edit > 0) segs.push(t.trace.batchEdit.replace('{n}', String(c.edit)));
      if (c.del > 0) segs.push(t.trace.batchDelete.replace('{n}', String(c.del)));
      if (c.move > 0) segs.push(t.trace.batchMove.replace('{n}', String(c.move)));
      if (c.web > 0) segs.push(t.trace.batchWeb.replace('{n}', String(c.web)));
      if (c.computer > 0) {
        segs.push(
          c.computer === 1
            ? t.trace.batchComputerSingle
            : t.trace.batchComputer.replace('{n}', String(c.computer))
        );
      }
      if (c.browser > 0) {
        segs.push(
          c.browser === 1
            ? t.trace.batchBrowserSingle
            : t.trace.batchBrowser.replace('{n}', String(c.browser))
        );
      }
      if (c.media > 0) segs.push(t.trace.batchMedia.replace('{n}', String(c.media)));
      if (c.skill > 0) segs.push(t.trace.batchSkill.replace('{n}', String(c.skill)));
      if (c.mcp > 0) segs.push(t.trace.batchMcp.replace('{n}', String(c.mcp)));
      if (c.approval > 0) segs.push(t.trace.batchApproval.replace('{n}', String(c.approval)));
      if (c.compact > 0) segs.push(t.trace.batchCompact.replace('{n}', String(c.compact)));
      if (c.retry > 0) segs.push(t.trace.batchRetry.replace('{n}', String(c.retry)));
      if (c.tool > 0) segs.push(t.trace.batchTool.replace('{n}', String(c.tool)));
      return segs.join(locale === 'zh' ? '，' : ', ');
    };

    const activeTool = [...allTools].reverse().find((s) => s.status === 'running');
    const liveStatus =
      traceNodes.length === 0
        ? emptyActiveTitle
        : activeTool
          ? `${getCategoryLabel(activeTool)} ${activeTool.target}...`
          : subagentHeadline
            ? subagentHeadline
            : activePlanTitle
              ? `${t.trace.executingPlanPrefix}${activePlanTitle}...`
              : t.trace.thinkingNow;

    const totalMs = Math.max(0, endMs - startMs);
    const subagentSteps = allTools.filter((s) => s.category === 'subagent');
    const totalAdded = allTools.reduce((acc, s) => acc + (s.diffSummary?.added ?? 0), 0);
    const totalRemoved = allTools.reduce((acc, s) => acc + (s.diffSummary?.removed ?? 0), 0);

    return {
      entries: spine,
      subagentStepIds: subagentSteps.map((s) => s.id),
      totalStepCount: spine.length,
      totalDurationMs: totalMs,
      totalDiffAdded: totalAdded,
      totalDiffRemoved: totalRemoved,
      liveStatusText: liveStatus,
      categorySummaryText: summarizeSteps(allTools)
    };
  }, [
    run,
    traceNodes,
    isActive,
    segmentStartMs,
    segmentEndMs,
    activePlanTitle,
    activeSubagents,
    streamingNodeIds,
    worktreePath,
    gitDiffByFile,
    nowMs,
    locale,
    t.trace
  ]);

  const hasOpenSubagentStep = useMemo(
    () => subagentStepIds.some((id) => Boolean(openStepIds[id])),
    [subagentStepIds, openStepIds]
  );

  // Lazily fetch (and poll while active) internal subagent traces when the user opens a subagent step
  useEffect(() => {
    const taskId = run?.taskId;
    if (!taskId || !hasOpenSubagentStep) return;
    let cancelled = false;
    setSubagentTracesLoading(true);

    const load = async () => {
      try {
        const res = await api.getSubagentTraces(taskId);
        if (!cancelled && Array.isArray(res.traces)) {
          setSubagentTraces(res.traces);
        }
      } catch {
        // Ignore transient daemon fetch errors
      } finally {
        if (!cancelled) setSubagentTracesLoading(false);
      }
    };

    void load();
    if (!isActive) {
      return () => {
        cancelled = true;
      };
    }

    const timer = setInterval(() => {
      void load();
    }, 2500);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [run?.taskId, hasOpenSubagentStep, isActive]);

  const formatBatchSummary = (steps: ParsedToolStep[]) => {
    const subagentSteps = steps.filter((s) => s.category === 'subagent');
    const spawnSubtopicCount = subagentSteps.filter((s) =>
      s.toolName.toLowerCase().includes('phasor_spawn_worker')
    ).length;
    const delegateInlineCount = subagentSteps.filter((s) =>
      s.toolName.toLowerCase().includes('phasor_delegate_agents')
    ).length;
    const otherSubagentCount = subagentSteps.length - spawnSubtopicCount - delegateInlineCount;
    const c = {
      plan: steps.filter((s) => s.category === 'plan').length,
      spawnSubtopic: spawnSubtopicCount,
      delegateInline: delegateInlineCount,
      subagent: otherSubagentCount,
      cmd: steps.filter((s) => s.category === 'command').length,
      read: steps.filter((s) => s.category === 'file_read' && !s.isSearch).length,
      search: steps.filter((s) => s.category === 'file_read' && s.isSearch).length,
      edit: steps.filter((s) => s.category === 'file_write').length,
      del: steps.filter((s) => s.category === 'file_delete').length,
      move: steps.filter((s) => s.category === 'file_move').length,
      skill: steps.filter((s) => s.category === 'skill_read' || s.category === 'skill_call').length,
      mcp: steps.filter((s) => s.category === 'mcp_read' || s.category === 'mcp_call').length,
      web: steps.filter((s) => s.category === 'web_search' || s.category === 'web_fetch').length,
      browser: steps.filter((s) => s.category === 'browser').length,
      computer: steps.filter((s) => s.category === 'computer').length,
      media: steps.filter((s) => s.category === 'media').length,
      approval: steps.filter((s) => s.category === 'approval' || s.category === 'ask_user').length,
      compact: steps.filter((s) => s.category === 'compact').length,
      retry: steps.filter((s) => s.category === 'retry').length,
      tool: steps.filter((s) => s.category === 'tool').length
    };
    const segs: string[] = [];
    if (c.plan > 0) segs.push(t.trace.batchPlan.replace('{n}', String(c.plan)));
    if (c.delegateInline > 0) {
      segs.push(t.trace.batchDelegateInline.replace('{n}', String(c.delegateInline)));
    }
    if (c.spawnSubtopic > 0) {
      segs.push(t.trace.batchSpawnSubtopic.replace('{n}', String(c.spawnSubtopic)));
    }
    if (c.subagent > 0) segs.push(t.trace.batchSubagent.replace('{n}', String(c.subagent)));
    if (c.cmd > 0) segs.push(t.trace.batchCmd.replace('{n}', String(c.cmd)));
    if (c.read > 0) segs.push(t.trace.batchRead.replace('{n}', String(c.read)));
    if (c.search > 0) segs.push(t.trace.batchSearch.replace('{n}', String(c.search)));
    if (c.edit > 0) segs.push(t.trace.batchEdit.replace('{n}', String(c.edit)));
    if (c.del > 0) segs.push(t.trace.batchDelete.replace('{n}', String(c.del)));
    if (c.move > 0) segs.push(t.trace.batchMove.replace('{n}', String(c.move)));
    if (c.web > 0) segs.push(t.trace.batchWeb.replace('{n}', String(c.web)));
    if (c.computer > 0) {
      segs.push(
        c.computer === 1
          ? t.trace.batchComputerSingle
          : t.trace.batchComputer.replace('{n}', String(c.computer))
      );
    }
    if (c.browser > 0) {
      segs.push(
        c.browser === 1
          ? t.trace.batchBrowserSingle
          : t.trace.batchBrowser.replace('{n}', String(c.browser))
      );
    }
    if (c.media > 0) segs.push(t.trace.batchMedia.replace('{n}', String(c.media)));
    if (c.skill > 0) segs.push(t.trace.batchSkill.replace('{n}', String(c.skill)));
    if (c.mcp > 0) segs.push(t.trace.batchMcp.replace('{n}', String(c.mcp)));
    if (c.approval > 0) segs.push(t.trace.batchApproval.replace('{n}', String(c.approval)));
    if (c.compact > 0) segs.push(t.trace.batchCompact.replace('{n}', String(c.compact)));
    if (c.retry > 0) segs.push(t.trace.batchRetry.replace('{n}', String(c.retry)));
    if (c.tool > 0) segs.push(t.trace.batchTool.replace('{n}', String(c.tool)));
    return segs.join(locale === 'zh' ? '，' : ', ');
  };

  const getStepCategoryIcon = (
    step: ParsedToolStep,
    className = 'h-3.5 w-3.5 shrink-0',
    inlineBadge = true
  ) => {
    return renderTraceCategoryIcon(step.category, {
      preset: traceIconPreset,
      isSearch: step.isSearch,
      className,
      inlineBadge
    });
  };

  const getStepCategoryText = (step: ParsedToolStep): string => {
    switch (step.category) {
      case 'plan':
        return t.trace.updatePlan;
      case 'subagent':
        return step.toolName.toLowerCase().includes('phasor_spawn_worker')
          ? t.trace.spawnSubtopic
          : step.toolName.toLowerCase().includes('phasor_delegate_agents')
            ? t.trace.delegateInline
            : t.trace.callSubagent;
      case 'subagent_wakeup':
        return t.trace.subagentWakeupBadge;
      case 'skill_read':
        return t.trace.readSkill;
      case 'skill_call':
        return t.trace.callSkill;
      case 'mcp_read':
        return t.trace.readMcp;
      case 'mcp_call':
        return t.trace.callMcp;
      case 'file_read':
        return step.isSearch ? t.trace.searchWorkspace : t.trace.readFile;
      case 'file_write':
        return t.trace.editFile;
      case 'file_delete':
        return t.trace.deleteFile;
      case 'file_move':
        return t.trace.moveFile;
      case 'command':
        return t.trace.runCommand;
      case 'web_search':
        return t.trace.webSearch;
      case 'web_fetch':
        return t.trace.webFetch;
      case 'browser':
        return t.trace.browserAction;
      case 'computer':
        return t.trace.computerAction;
      case 'media':
        return t.trace.generateMedia;
      case 'approval':
        return t.trace.approvalGate;
      case 'ask_user':
        return t.trace.askUser;
      case 'compact':
        return t.trace.contextCompact;
      case 'retry':
        return t.trace.retryStep;
      default:
        return t.trace.callTool;
    }
  };

  const renderCategoryBadge = (step: ParsedToolStep, hideIcon = false) => {
    const labelColor =
      step.category === 'file_delete'
        ? 'text-rose-600'
        : step.category === 'approval' || step.category === 'ask_user' || step.category === 'retry'
          ? 'text-amber-700'
          : step.category === 'subagent_wakeup'
            ? 'text-emerald-700'
            : 'text-slate-700';
    return (
      <span
        className={`inline-flex shrink-0 items-center gap-1.5 text-[12px] font-medium ${labelColor}`}
      >
        {!hideIcon && getStepCategoryIcon(step, 'h-3.5 w-3.5 shrink-0')}
        <span>{getStepCategoryText(step)}</span>
      </span>
    );
  };

  const renderDiffCounters = (added: number, removed: number) => {
    if (added <= 0 && removed <= 0) return null;
    return (
      <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[10.5px] font-medium">
        {added > 0 && <span className="text-emerald-600">+{added}</span>}
        {removed > 0 && <span className="text-rose-600">-{removed}</span>}
      </span>
    );
  };

  const renderToolStepRow = (step: ParsedToolStep, options?: { isSpineRoot?: boolean }) => {
    const isSpineRoot = Boolean(options?.isSpineRoot);
    const isStepOpen = Boolean(openStepIds[step.id]);
    const isRunningStep = step.status === 'running';
    const slashIdx = step.filePathToOpen ? step.target.lastIndexOf('/') : -1;
    const dirPrefix = slashIdx > 0 ? step.target.slice(0, slashIdx + 1) : '';
    const fileLeaf = slashIdx > 0 ? step.target.slice(slashIdx + 1) : step.target;

    const isSubagentStep = step.category === 'subagent';
    const subagentOrdIdx = isSubagentStep ? subagentStepIds.indexOf(step.id) : -1;
    const matchedChildTask = isSubagentStep
      ? (() => {
          const explicitTaskId = extractSubagentTaskId(step);
          if (explicitTaskId) {
            const byId = childTasks.find((tk) => tk.id === explicitTaskId);
            if (byId) return byId;
          }
          const normTarget = step.target.toLowerCase();
          return (
            childTasks.find(
              (tk) =>
                tk.title.toLowerCase() === normTarget ||
                normTarget.includes(tk.title.toLowerCase()) ||
                tk.title.toLowerCase().includes(normTarget)
            ) ?? null
          );
        })()
      : null;

    const matchedSubagentTrace: SubagentTraceEntry | null = isSubagentStep
      ? (() => {
          if (subagentTraces.length === 0) return null;
          const convId = extractSubagentConvId(step);
          if (convId) {
            const byId = subagentTraces.find(
              (tr) => tr.conversationId === convId || convId.includes(tr.conversationId)
            );
            if (byId) return byId;
          }
          const normTarget = step.target.toLowerCase();
          const byRole = subagentTraces.find((tr) => {
            const r = tr.role.trim().toLowerCase();
            return (
              r && (normTarget === r || normTarget.startsWith(`${r} (`) || normTarget.includes(r))
            );
          });
          if (byRole) return byRole;
          if (subagentOrdIdx >= 0 && subagentTraces[subagentOrdIdx]) {
            return subagentTraces[subagentOrdIdx];
          }
          return null;
        })()
      : null;

    const childTaskSteps: SubagentTraceStep[] = matchedChildTask
      ? (nodesByTask[matchedChildTask.id] ?? [])
          .filter((n) => n.type === 'thought' || n.type === 'tool_call' || n.type === 'message')
          .slice(-40)
          .map((n) => {
            if (n.type === 'thought') {
              return {
                id: n.id,
                kind: 'thought' as const,
                title: n.title || (isZh ? '思考' : 'Thought'),
                detail: n.content.slice(0, 220),
                filePath: null,
                toolName: null,
                status: 'done' as const,
                createdAt: n.createdAt
              };
            }
            if (n.type === 'message') {
              return {
                id: n.id,
                kind: 'message' as const,
                title: n.content.trim().split(/\r?\n/)[0]?.slice(0, 80) || n.title,
                detail: n.content.slice(0, 260),
                filePath: null,
                toolName: null,
                status: 'done' as const,
                createdAt: n.createdAt
              };
            }
            const info = classifyToolCall(n, worktreePath, undefined, isZh);
            const kind: SubagentTraceStep['kind'] =
              info.category === 'file_read'
                ? info.isSearch
                  ? 'search'
                  : 'read'
                : info.category === 'file_write'
                  ? 'edit'
                  : info.category === 'command'
                    ? 'command'
                    : 'tool';
            return {
              id: n.id,
              kind,
              title: info.target || info.toolName,
              detail: info.category === 'command' ? info.target : '',
              filePath: info.filePathToOpen,
              toolName: info.toolName,
              status: 'done' as const,
              createdAt: n.createdAt
            };
          })
      : [];

    const drilldownSteps =
      matchedSubagentTrace && matchedSubagentTrace.steps.length > 0
        ? matchedSubagentTrace.steps
        : childTaskSteps;

    return (
      <div key={step.id} className="phasor-step-in space-y-1">
        <div
          onClick={() => setOpenStepIds((prev) => ({ ...prev, [step.id]: !prev[step.id] }))}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setTraceCtx({ x: e.clientX, y: e.clientY, data: step });
          }}
          title={t.trace.inspectStepTip}
          className={`group/row flex min-h-[26px] w-full cursor-pointer items-center justify-between gap-2 rounded-md px-1.5 py-0.5 text-left text-[12px] transition-colors duration-150 ${
            isStepOpen
              ? 'bg-slate-100/80 text-slate-900'
              : 'text-slate-600 hover:bg-slate-100/60 hover:text-slate-900'
          }`}
        >
          <span className="flex min-w-0 items-center gap-1.5">
            {renderCategoryBadge(step, isSpineRoot)}
            {step.filePathToOpen ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  const isEdited =
                    step.category === 'file_write' || step.category === 'file_delete';
                  onOpenFile(step.filePathToOpen!, {
                    lineStart: step.lineStart ?? null,
                    lineEnd: step.lineEnd ?? null,
                    preferDiff: isEdited,
                    stepDiff: isEdited ? (step.diffSummary ?? null) : null
                  });
                }}
                className="min-w-0 truncate text-left font-mono text-[11.5px] hover:text-sky-700 hover:underline"
              >
                {dirPrefix && <span className="text-slate-400">{dirPrefix}</span>}
                <span className="font-medium text-slate-800">{fileLeaf}</span>
              </button>
            ) : step.delegatedTasks && step.delegatedTasks.length > 0 ? (
              <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                {step.delegatedTasks.map((dt, dtIdx) => {
                  const agLabel =
                    agents.find((a) => a.id === dt.agentId)?.label ?? `@${dt.agentId}`;
                  return (
                    <span
                      key={`${dt.agentId}-${dt.ref ?? dtIdx}`}
                      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200/80 bg-white px-1.5 py-0 text-[11px] font-medium text-slate-700"
                    >
                      <AgentBrandIcon agentId={dt.agentId as never} size={12} />
                      <span>{agLabel}</span>
                      {dt.ref && (
                        <span className="max-w-[140px] truncate font-mono text-[10px] font-normal text-slate-400">
                          {dt.ref}
                        </span>
                      )}
                    </span>
                  );
                })}
                {step.delegatedTasks.length > 1 && step.delegationMode && (
                  <span className="shrink-0 rounded-full bg-sky-50 px-1.5 py-0 text-[10px] font-medium text-sky-700">
                    {step.delegationMode === 'loop'
                      ? t.delegationCard.loopMode
                      : step.delegationMode === 'dag'
                        ? t.delegationCard.dagMode
                        : step.delegationMode === 'pipeline'
                          ? t.delegationCard.pipelineMode
                          : t.delegationCard.parallelMode}
                  </span>
                )}
              </span>
            ) : (
              <span className="truncate font-mono text-[11.5px] text-slate-500">{step.target}</span>
            )}
            {step.diffSummary &&
              renderDiffCounters(step.diffSummary.added, step.diffSummary.removed)}
            <ChevronRight
              className={`h-3 w-3 shrink-0 text-slate-400 transition-transform duration-200 ease-out ${
                isStepOpen ? 'rotate-90 text-slate-600' : 'opacity-45 group-hover/row:opacity-100'
              }`}
            />
          </span>
          <span className="flex shrink-0 items-center gap-1.5 text-[10px] text-slate-400">
            {isSubagentStep && matchedChildTask && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void selectTask(matchedChildTask.id);
                }}
                className="inline-flex items-center gap-0.5 rounded-md border border-indigo-200 bg-indigo-50/90 px-1.5 py-0.5 text-[9.5px] font-medium text-indigo-700 hover:bg-indigo-100"
              >
                {t.trace.subagentOpenSession}
                <ArrowUpRight className="h-2.5 w-2.5" />
              </button>
            )}
            {isRunningStep ? (
              <Loader2 className="h-3 w-3 animate-spin text-sky-500" />
            ) : step.status === 'error' ? (
              <span className="rounded bg-rose-100 px-1 py-0 text-[9px] font-medium text-rose-700">
                {t.trace.statusError}
              </span>
            ) : null}
            {(isRunningStep || step.durationMs >= 100) && (
              <span className="font-mono">{formatDuration(step.durationMs, locale)}</span>
            )}
          </span>
        </div>

        <AnimatePresence initial={false}>
          {isStepOpen && (
            <motion.div
              key={`${step.id}-body`}
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={TRACE_ACCORDION_TRANSITION}
              className="overflow-hidden"
            >
              <div className="ml-5 space-y-2 border-l-2 border-slate-200/80 py-1.5 pl-3 text-[11px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-mono text-[10px] text-slate-500">
                    <span>{step.toolName}</span>
                    <span>·</span>
                    <span
                      className={
                        step.status === 'error'
                          ? 'font-semibold text-rose-600'
                          : step.status === 'running'
                            ? 'font-semibold text-sky-600'
                            : 'text-emerald-600'
                      }
                    >
                      {step.status === 'error'
                        ? t.trace.statusError
                        : step.status === 'running'
                          ? t.trace.statusRunning
                          : t.trace.statusDone}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {isSubagentStep && matchedChildTask && (
                      <button
                        type="button"
                        onClick={() => void selectTask(matchedChildTask.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-700 hover:bg-indigo-100"
                      >
                        <Bot className="h-3 w-3" />
                        {t.trace.subagentOpenSession}
                        <ArrowUpRight className="h-3 w-3" />
                      </button>
                    )}
                    {step.filePathToOpen && (
                      <button
                        type="button"
                        onClick={() => {
                          const isEdited =
                            step.category === 'file_write' || step.category === 'file_delete';
                          onOpenFile(step.filePathToOpen!, {
                            lineStart: step.lineStart ?? null,
                            lineEnd: step.lineEnd ?? null,
                            preferDiff: isEdited,
                            stepDiff: isEdited ? (step.diffSummary ?? null) : null
                          });
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-medium text-sky-700 hover:bg-sky-100"
                      >
                        <FileCode2 className="h-3 w-3" />
                        {step.category === 'file_write'
                          ? isZh
                            ? '在文件中查看变动'
                            : 'View Diff in Files'
                          : t.trace.openInFiles}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onTraceNode(step.callNode.id)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-50"
                    >
                      <GitFork className="h-3 w-3" />
                      {locale === 'zh' ? '溯源' : 'Trace'}
                    </button>
                  </div>
                </div>

                {isSubagentStep && step.delegatedTasks && step.delegatedTasks.length > 0 ? (
                  <div className="space-y-2">
                    {step.delegatedTasks.map((dt, dtIdx) => {
                      const agLabel =
                        agents.find((a) => a.id === dt.agentId)?.label ?? `@${dt.agentId}`;
                      return (
                        <div
                          key={`${dt.agentId}-${dt.ref ?? dtIdx}`}
                          className="rounded-xl border border-slate-200/80 bg-slate-50/60 px-3 py-2 text-[11.5px]"
                        >
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-slate-200/80 bg-white">
                              <AgentBrandIcon agentId={dt.agentId as never} size={13} />
                            </span>
                            <span className="font-semibold text-slate-800">{agLabel}</span>
                            {dt.ref && (
                              <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-500 ring-1 ring-slate-200/70">
                                {dt.ref}
                              </span>
                            )}
                            {dt.capability === 'readOnly' && (
                              <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-medium text-sky-700">
                                {t.delegationCard.readOnlyBadge}
                              </span>
                            )}
                          </div>
                          {dt.prompt && (
                            <p className="mt-1.5 max-h-40 overflow-y-auto whitespace-pre-wrap break-words text-[11.5px] leading-relaxed text-slate-600">
                              {dt.prompt}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : isSubagentStep ? (
                  <div className="rounded-xl border border-indigo-200/75 bg-indigo-50/35 p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[10.5px]">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-indigo-900">
                        <Bot className="h-3.5 w-3.5 text-indigo-600" />
                        {t.trace.subagentStepsTitle}
                        {drilldownSteps.length > 0 && (
                          <span className="rounded-full bg-white px-1.5 py-0 font-mono text-[9.5px] font-medium text-indigo-700 ring-1 ring-indigo-200/70">
                            {drilldownSteps.length} {t.trace.stepsUnit}
                          </span>
                        )}
                      </span>
                      {matchedSubagentTrace?.outputTokens != null && (
                        <span className="font-mono text-[9.5px] text-slate-400">
                          {matchedSubagentTrace.outputTokens.toLocaleString()} tok
                        </span>
                      )}
                    </div>

                    {subagentTracesLoading && drilldownSteps.length === 0 ? (
                      <div className="flex items-center gap-1.5 py-1 text-[10.5px] text-slate-500">
                        <Loader2 className="h-3 w-3 animate-spin text-indigo-500" />
                        <span>{t.trace.subagentLoadingTrace}</span>
                      </div>
                    ) : drilldownSteps.length > 0 ? (
                      <div className="max-h-64 space-y-1 overflow-y-auto rounded-lg border border-indigo-100/90 bg-white/95 p-2">
                        {drilldownSteps.map((s) => (
                          <div
                            key={s.id}
                            className="flex items-start gap-1.5 rounded-md px-1.5 py-1 hover:bg-slate-50/90"
                          >
                            <SubagentStepIcon kind={s.kind} />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="shrink-0 text-[9.5px] font-semibold text-slate-500">
                                  {subagentStepKindLabel(s.kind, isZh)}
                                </span>
                                {s.filePath ? (
                                  <button
                                    type="button"
                                    onClick={() => onOpenFile(s.filePath!)}
                                    title={s.filePath}
                                    className="truncate font-mono text-[10px] font-medium text-sky-700 underline-offset-2 hover:underline"
                                  >
                                    {stripWorkspacePrefix(s.filePath, worktreePath)}
                                  </button>
                                ) : (
                                  <span className="truncate text-[10px] text-slate-700">
                                    {s.title}
                                  </span>
                                )}
                              </div>
                              {s.kind === 'thought' && s.detail && (
                                <div className="mt-0.5 line-clamp-3 whitespace-pre-wrap text-[10px] leading-relaxed text-slate-500">
                                  {s.detail}
                                </div>
                              )}
                              {s.kind === 'command' && s.detail && (
                                <div className="mt-0.5 truncate rounded bg-slate-100/90 px-1.5 py-0.5 font-mono text-[9.5px] text-slate-700">
                                  {s.detail}
                                </div>
                              )}
                              {s.kind === 'message' && s.detail && (
                                <div className="mt-0.5 line-clamp-4 whitespace-pre-wrap rounded bg-emerald-50/70 px-1.5 py-1 text-[10px] text-emerald-900">
                                  {s.detail}
                                </div>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="rounded-lg bg-white/80 px-2.5 py-2 text-[10px] text-slate-500">
                        {t.trace.subagentNoTraceYet}
                      </div>
                    )}
                  </div>
                ) : null}

                {step.diffSummary && step.diffSummary.lines.length > 0 && (
                  <div className="overflow-hidden rounded-lg border border-slate-200/80 bg-white">
                    <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/80 px-2.5 py-1 text-[10.5px]">
                      <span className="truncate font-mono font-medium text-slate-700">
                        {step.filePathToOpen || step.target}
                      </span>
                      {renderDiffCounters(step.diffSummary.added, step.diffSummary.removed)}
                    </div>
                    <div className="max-h-64 overflow-auto font-mono text-[10.5px] leading-[1.55]">
                      {step.diffSummary.lines.slice(0, 160).map((line, i) => (
                        <div
                          key={i}
                          className={`whitespace-pre-wrap break-all px-2.5 py-0 ${
                            line.kind === 'add'
                              ? 'bg-emerald-50/80 text-emerald-900'
                              : line.kind === 'del'
                                ? 'bg-rose-50/80 text-rose-900'
                                : line.kind === 'hunk'
                                  ? 'bg-slate-100/80 text-slate-500'
                                  : 'text-slate-600'
                          }`}
                        >
                          <span className="mr-2 inline-block w-2.5 select-none opacity-65">
                            {line.kind === 'add'
                              ? '+'
                              : line.kind === 'del'
                                ? '-'
                                : line.kind === 'hunk'
                                  ? ''
                                  : ' '}
                          </span>
                          {line.text}
                        </div>
                      ))}
                      {step.diffSummary.lines.length > 160 && (
                        <div className="border-t border-slate-100 bg-slate-50 px-2.5 py-1 text-[10px] text-slate-400">
                          {isZh
                            ? `... 还有 ${step.diffSummary.lines.length - 160} 行变更，点击右上角「在文件树打开」查看完整内容`
                            : `... ${step.diffSummary.lines.length - 160} more lines`}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {step.planSteps && step.planSteps.length > 0 ? (
                  <div className="space-y-1.5">
                    {step.planSteps.map((ps, idx) => (
                      <div key={idx} className="flex items-center gap-2 text-[11px]">
                        {ps.status === 'done' ? (
                          <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                            <Check className="h-2.5 w-2.5" />
                          </span>
                        ) : ps.status === 'in_progress' ? (
                          <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-sky-100">
                            <span className="h-2 w-2 rounded-full bg-sky-500 phasor-orb-pulse" />
                          </span>
                        ) : (
                          <span className="h-4 w-4 shrink-0 rounded-full border border-slate-300 bg-slate-50" />
                        )}
                        <span
                          className={
                            ps.status === 'done'
                              ? 'text-slate-500 line-through'
                              : ps.status === 'in_progress'
                                ? 'font-medium text-slate-900'
                                : 'text-slate-600'
                          }
                        >
                          {ps.title}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : isSubagentStep || (step.diffSummary && step.diffSummary.lines.length > 0) ? (
                  <details className="group/raw">
                    <summary className="cursor-pointer select-none text-[10px] font-medium text-slate-400 hover:text-slate-600">
                      {t.trace.subagentRawPayload}
                    </summary>
                    <div className="mt-1.5 space-y-2">
                      <div>
                        <div className="mb-1 text-[10px] font-semibold text-slate-400 uppercase">
                          {t.trace.inputParams}
                        </div>
                        <pre className="max-h-36 overflow-auto rounded-lg border border-slate-200/70 bg-slate-50/80 p-2 font-mono text-[10.5px] leading-relaxed whitespace-pre-wrap break-words text-slate-700">
                          {step.inputPreview}
                        </pre>
                      </div>
                      {step.outputPreview && (
                        <div>
                          <div className="mb-1 text-[10px] font-semibold text-slate-400 uppercase">
                            {t.trace.outputResult}
                          </div>
                          <pre
                            className={`max-h-48 overflow-auto rounded-lg border p-2 font-mono text-[10.5px] leading-relaxed whitespace-pre-wrap break-words ${
                              step.status === 'error'
                                ? 'border-rose-200/70 bg-rose-50 text-rose-800'
                                : 'border-slate-200/70 bg-slate-50/80 text-slate-700'
                            }`}
                          >
                            {step.outputPreview}
                          </pre>
                        </div>
                      )}
                    </div>
                  </details>
                ) : (
                  <div>
                    <div className="mb-1 text-[10px] font-semibold text-slate-400 uppercase">
                      {t.trace.inputParams}
                    </div>
                    <pre className="max-h-40 overflow-auto rounded-lg border border-slate-200/70 bg-slate-50/80 p-2 font-mono text-[10.5px] leading-relaxed whitespace-pre-wrap break-words text-slate-700">
                      {step.inputPreview}
                    </pre>
                  </div>
                )}

                {step.outputPreview &&
                  !step.planSteps &&
                  !isSubagentStep &&
                  !(step.diffSummary && step.diffSummary.lines.length > 0) && (
                    <div>
                      <div className="mb-1 text-[10px] font-semibold text-slate-400 uppercase">
                        {t.trace.outputResult}
                      </div>
                      <pre
                        className={`max-h-56 overflow-auto rounded-lg border p-2 font-mono text-[10.5px] leading-relaxed whitespace-pre-wrap break-words ${
                          step.status === 'error'
                            ? 'border-rose-200/70 bg-rose-50 text-rose-800'
                            : 'border-slate-200/70 bg-slate-50/80 text-slate-700'
                        }`}
                      >
                        {step.outputPreview}
                      </pre>
                    </div>
                  )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  };

  return (
    <motion.div layout="position" transition={applePanelSpring} className="pl-8">
      {/* Unified Step Summary Toggle (Wrench icon + silky accordion chevron) */}
      {!effectiveTurnRunning && (
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className={`group/trace inline-flex max-w-full items-center gap-1.5 rounded-lg px-1.5 py-0.5 text-left text-xs transition-colors duration-150 ${
            expanded
              ? 'mb-1 text-slate-700 hover:bg-slate-100/80 hover:text-slate-900'
              : 'text-slate-500 hover:bg-slate-100/80 hover:text-slate-800'
          }`}
        >
          <Wrench className="h-3.5 w-3.5 shrink-0 text-slate-400 transition-colors group-hover/trace:text-slate-600" />
          <span
            className={`truncate font-medium ${expanded ? 'text-slate-700' : 'text-slate-600'}`}
          >
            {totalStepCount} {t.trace.stepsUnit}
            {!expanded && categorySummaryText ? ` · ${categorySummaryText}` : ''}
          </span>
          {renderDiffCounters(totalDiffAdded, totalDiffRemoved)}
          <span className="shrink-0 font-mono text-[11px] text-slate-400">
            · {formatDuration(totalDurationMs, locale)}
          </span>
          <ChevronDown
            className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-200 ease-out group-hover/trace:text-slate-600 ${
              expanded ? 'rotate-180' : ''
            }`}
          />
        </button>
      )}

      {/* Expandable Frameless Vertical Spine with Smooth Dropdown Animation */}
      <AnimatePresence initial={false}>
        {expanded && entries.length > 0 && (
          <motion.div
            key="trace-spine-accordion"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={TRACE_ACCORDION_TRANSITION}
            className="relative overflow-hidden"
          >
            <div
              className={`relative mt-1.5 ml-1.5 space-y-1 pl-7 ${
                entries.length > 6 ? 'max-h-[420px] overflow-y-auto pr-1' : ''
              }`}
            >
              {/* Optical Spine Rail (center X = 10px, matching 20px icons at left=0px) */}
              <div
                className={`absolute top-2.5 bottom-2.5 left-[9.5px] w-px ${
                  isActive ? 'phasor-spine-laser' : 'bg-slate-200/90'
                }`}
              />

              {entries.map((entry) => {
                if (entry.kind === 'thinking') {
                  const isActiveThinking = entry.isStreaming && isActive;
                  const hasActiveSubagents = Boolean(
                    entry.implicit &&
                      isActiveThinking &&
                      activeSubagents &&
                      activeSubagents.length > 0
                  );
                  const hasPlaintextThought = !entry.implicit && entry.content.trim().length > 0;
                  // Auto-collapse finished thinking steps; only auto-expand while actively streaming or waiting on subagents
                  const isOpen =
                    openStepIds[entry.id] ??
                    (isActiveThinking && (hasPlaintextThought || hasActiveSubagents));
                  const timeRange =
                    entry.startMs && entry.endMs && entry.endMs > entry.startMs
                      ? `${formatClock(entry.startMs)} → ${formatClock(entry.endMs)}`
                      : '';
                  return (
                    <div key={entry.id} className="phasor-step-in relative">
                      <span
                        className={`absolute top-[3px] -left-[28px] flex h-5 w-5 items-center justify-center rounded-full border transition-all duration-200 ${getTraceThinkingSpineClasses(
                          traceIconPreset,
                          isActiveThinking
                        )}`}
                      >
                        {traceIconPreset === 'classic-minimal' ? (
                          <Sparkles className="h-3 w-3" />
                        ) : (
                          <Brain className="h-3 w-3" />
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={() => setOpenStepIds((prev) => ({ ...prev, [entry.id]: !isOpen }))}
                        className={`group/think inline-flex min-h-[26px] max-w-full items-center gap-1.5 rounded-md px-1.5 py-0.5 text-left text-[12px] transition-colors duration-150 ${
                          isOpen
                            ? 'bg-slate-100/70 text-slate-800'
                            : 'text-slate-500 hover:bg-slate-100/60 hover:text-slate-800'
                        }`}
                      >
                        <span
                          className={
                            isActiveThinking ? 'font-medium phasor-shimmer-text' : 'font-normal'
                          }
                        >
                          {entry.implicit
                            ? isActiveThinking
                              ? entry.title
                              : `${t.trace.thoughtFor} ${formatDuration(entry.durationMs, locale)}`
                            : isActiveThinking
                              ? t.trace.thinkingLive
                              : entry.durationMs >= 200
                                ? `${t.trace.thoughtFor} ${formatDuration(entry.durationMs, locale)}`
                                : entry.title}
                        </span>
                        {entry.implicit && isActiveThinking && (
                          <span className="font-mono text-[10.5px] text-slate-400">
                            {formatDuration(entry.durationMs, locale)}
                          </span>
                        )}
                        <ChevronRight
                          className={`h-3 w-3 shrink-0 text-slate-400 transition-transform duration-200 ease-out ${
                            isOpen
                              ? 'rotate-90 text-slate-600'
                              : 'opacity-50 group-hover/think:opacity-100'
                          }`}
                        />
                      </button>

                      <AnimatePresence initial={false}>
                        {isOpen && (
                          <motion.div
                            key={`${entry.id}-thought`}
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={TRACE_ACCORDION_TRANSITION}
                            className="overflow-hidden"
                          >
                            {hasPlaintextThought ? (
                              <ScrollableThoughtBox
                                content={entry.content}
                                isStreaming={isActiveThinking}
                                taskId={entry.node?.taskId ?? resolvedTaskId}
                                onOpenFile={onOpenFile}
                              />
                            ) : hasActiveSubagents && activeSubagents ? (
                              <div className="mt-1 ml-2 rounded-xl border border-slate-200/80 bg-white/95 p-2.5 text-xs shadow-2xs">
                                <div className="space-y-2 text-[11px]">
                                  <p className="text-slate-600">{t.trace.subagentWaitingNote}</p>
                                  {activeSubagents.map((sa) => (
                                    <div
                                      key={sa.id}
                                      className="rounded-lg border border-indigo-100 bg-indigo-50/40 p-2"
                                    >
                                      <div className="mb-1 flex items-center gap-1.5 font-medium text-indigo-900">
                                        <Bot className="h-3 w-3 text-indigo-600" />
                                        <span>{sa.role}</span>
                                        {sa.typeName && (
                                          <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-indigo-700">
                                            {sa.typeName}
                                          </span>
                                        )}
                                      </div>
                                      {sa.prompt && (
                                        <>
                                          <div className="mb-0.5 text-[10px] font-semibold text-slate-400">
                                            {t.trace.subagentTaskBrief}
                                          </div>
                                          <div className="max-h-36 overflow-y-auto whitespace-pre-wrap break-words rounded bg-white/90 p-2 text-[11px] leading-relaxed text-slate-700">
                                            {sa.prompt}
                                          </div>
                                        </>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ) : (
                              <div className="mt-1 ml-2 space-y-1 rounded-xl border border-slate-200/75 bg-slate-50/75 px-3 py-2 text-[11px] text-slate-500">
                                <div className="flex flex-wrap items-center gap-2 text-[10.5px] text-slate-600">
                                  {timeRange && (
                                    <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-500 ring-1 ring-slate-200/70">
                                      {timeRange}
                                    </span>
                                  )}
                                  {entry.nextActionSummary && (
                                    <span className="truncate">
                                      <span className="text-slate-400">
                                        {t.trace.reasoningIntervalNext}:{' '}
                                      </span>
                                      <span className="font-mono text-slate-700">
                                        {entry.nextActionSummary}
                                      </span>
                                    </span>
                                  )}
                                </div>
                                <p className="text-[10.5px] text-slate-400">
                                  {entry.content || t.trace.reasoningSilentDetail}
                                </p>
                              </div>
                            )}
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                }

                // Tool Batch (single or multiple tools grouped cleanly; auto-collapsed once finished)
                const singleStep = entry.steps.length === 1 ? entry.steps[0] : null;
                const batchExpanded = openBatchIds[entry.id] ?? false;

                if (singleStep) {
                  return (
                    <div key={entry.id} className="relative">
                      <span
                        className={`absolute top-[3px] -left-[28px] flex h-5 w-5 items-center justify-center rounded-full border bg-white transition-all duration-200 ${
                          singleStep.status === 'running'
                            ? 'border-sky-400 text-sky-600 phasor-orb-pulse'
                            : singleStep.status === 'error'
                              ? 'border-rose-300 text-rose-600'
                              : 'border-slate-200/90 text-slate-500'
                        }`}
                      >
                        {getStepCategoryIcon(singleStep, 'h-3 w-3', false)}
                      </span>
                      {renderToolStepRow(singleStep, { isSpineRoot: true })}
                    </div>
                  );
                }

                const batchPrimaryStep =
                  [...entry.steps].reverse().find((s) => s.status === 'running') ??
                  entry.steps.find((s) => s.category === 'computer' || s.category === 'browser') ??
                  entry.steps[0];
                const batchRunningStep = [...entry.steps]
                  .reverse()
                  .find((s) => s.status === 'running');
                const batchDiffAdded = entry.steps.reduce(
                  (acc, s) => acc + (s.diffSummary?.added ?? 0),
                  0
                );
                const batchDiffRemoved = entry.steps.reduce(
                  (acc, s) => acc + (s.diffSummary?.removed ?? 0),
                  0
                );

                return (
                  <div key={entry.id} className="phasor-step-in relative">
                    <span
                      className={`absolute top-[3px] -left-[28px] flex h-5 w-5 items-center justify-center rounded-full border bg-white transition-all duration-200 ${
                        entry.hasRunning
                          ? 'border-sky-400 text-sky-600 phasor-orb-pulse'
                          : 'border-slate-200/90 text-slate-500'
                      }`}
                    >
                      {batchPrimaryStep ? (
                        getStepCategoryIcon(batchPrimaryStep, 'h-3 w-3', false)
                      ) : (
                        <Layers className="h-3 w-3" />
                      )}
                    </span>

                    <button
                      type="button"
                      onClick={() =>
                        setOpenBatchIds((prev) => ({
                          ...prev,
                          [entry.id]: !(prev[entry.id] ?? batchExpanded)
                        }))
                      }
                      className={`group/batch flex min-h-[26px] w-full items-center justify-between gap-2 rounded-md px-1.5 py-0.5 text-left text-[12px] transition-colors duration-150 ${
                        batchExpanded
                          ? 'bg-slate-100/70 text-slate-800'
                          : 'text-slate-600 hover:bg-slate-100/60 hover:text-slate-900'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span
                          className={
                            entry.hasRunning
                              ? 'font-medium text-slate-800'
                              : 'font-normal text-slate-600'
                          }
                        >
                          {formatBatchSummary(entry.steps)}
                        </span>
                        {renderDiffCounters(batchDiffAdded, batchDiffRemoved)}
                        {!batchExpanded && batchRunningStep && (
                          <span className="min-w-0 truncate font-mono text-[11px] text-slate-400">
                            {batchRunningStep.target}
                          </span>
                        )}
                        <ChevronRight
                          className={`h-3 w-3 shrink-0 text-slate-400 transition-transform duration-200 ease-out ${
                            batchExpanded
                              ? 'rotate-90 text-slate-600'
                              : 'opacity-50 group-hover/batch:opacity-100'
                          }`}
                        />
                      </span>
                      {batchRunningStep && (
                        <span className="flex shrink-0 items-center gap-1.5 font-mono text-[10.5px] text-slate-400">
                          <Loader2 className="h-3 w-3 animate-spin text-sky-500" />
                          {formatDuration(batchRunningStep.durationMs, locale)}
                        </span>
                      )}
                    </button>

                    <AnimatePresence initial={false}>
                      {batchExpanded && (
                        <motion.div
                          key={`${entry.id}-batch`}
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={TRACE_ACCORDION_TRANSITION}
                          className="overflow-hidden"
                        >
                          <div className="mt-1 ml-1.5 max-h-72 space-y-0.5 overflow-y-auto border-l border-slate-200/80 pr-1 pl-2.5">
                            {entry.steps.map((step) => renderToolStepRow(step))}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
              {isActive && liveStatusText && (
                <div className="relative pt-0.5">
                  <span className="absolute top-[5px] -left-[28px] flex h-5 w-5 items-center justify-center rounded-full border border-sky-400 bg-white text-sky-600 phasor-orb-pulse">
                    <Loader2 className="h-3 w-3 animate-spin" />
                  </span>
                  <div
                    key={liveStatusText}
                    className="inline-flex min-h-[26px] max-w-full items-center gap-2 px-1.5 py-0.5 text-[12px] text-slate-500"
                  >
                    <span className="shrink-0 font-mono text-[11px] text-slate-400">
                      {formatDuration(totalDurationMs, locale)}
                    </span>
                    <span className="text-slate-300">·</span>
                    <span className="truncate font-medium phasor-shimmer-text">
                      {liveStatusText}
                    </span>
                  </div>
                </div>
              )}
            </div>
            <MultiCursorOverlay
              surface="process"
              active={Boolean(
                isActive &&
                  entries.some(
                    (e) =>
                      (e.kind === 'thinking' && e.isStreaming) ||
                      (e.kind === 'tool_batch' && e.hasRunning)
                  )
              )}
              primaryAgentId={run?.agentId}
              taskId={run?.taskId}
              runId={run?.id}
              recentActionLabel={activePlanTitle || undefined}
              activeSubagents={activeSubagents?.map((sub) => ({
                id: sub.id,
                role: sub.role || sub.typeName || 'Subagent'
              }))}
              targetSelector=".phasor-step-in, button"
            />
          </motion.div>
        )}
      </AnimatePresence>
      <ContextMenu
        open={Boolean(traceCtx)}
        x={traceCtx?.x ?? 0}
        y={traceCtx?.y ?? 0}
        onClose={() => setTraceCtx(null)}
        items={(() => {
          if (!traceCtx) return [] as ContextMenuEntry[];
          const step = traceCtx.data;
          const items: ContextMenuEntry[] = [
            { kind: 'label', label: step.filePathToOpen || step.target || step.toolName }
          ];
          if (step.filePathToOpen) {
            const fp = step.filePathToOpen;
            const isEdited = step.category === 'file_write' || step.category === 'file_delete';
            items.push(
              {
                id: 'trace-open-file',
                label: isZh ? '打开文件' : 'Open File',
                icon: <FileCode2 className="h-3.5 w-3.5 text-sky-600" />,
                onSelect: () =>
                  onOpenFile(fp, {
                    lineStart: step.lineStart ?? null,
                    lineEnd: step.lineEnd ?? null,
                    preferDiff: false
                  })
              },
              {
                id: 'trace-open-diff',
                label: isZh ? '查看文件 Diff' : 'Open File Diff',
                icon: <FileDiff className="h-3.5 w-3.5 text-emerald-600" />,
                onSelect: () =>
                  onOpenFile(fp, {
                    lineStart: step.lineStart ?? null,
                    lineEnd: step.lineEnd ?? null,
                    preferDiff: true,
                    stepDiff: isEdited ? (step.diffSummary ?? null) : null
                  })
              }
            );
            if (run?.taskId) {
              items.push(
                {
                  id: 'trace-pin-canvas',
                  label: isZh ? '钉到空间画布' : 'Pin File to Canvas',
                  icon: <Pin className="h-3.5 w-3.5 text-violet-600" />,
                  onSelect: () =>
                    pinFileToCanvas({ taskId: run.taskId, filePath: fp, diffMode: isEdited })
                },
                {
                  id: 'trace-ref-chat',
                  label: isZh ? '引用到聊天输入框 (@file)' : 'Reference in Chat (@file)',
                  icon: <MessageSquarePlus className="h-3.5 w-3.5 text-violet-600" />,
                  onSelect: () =>
                    insertTextIntoComposer(
                      run.taskId,
                      step.lineStart ? `@${fp}#L${step.lineStart}` : `@${fp}`
                    )
                }
              );
            }
            items.push({
              id: 'trace-copy-path',
              label: isZh ? '复制文件路径' : 'Copy File Path',
              icon: <Copy className="h-3.5 w-3.5 text-slate-500" />,
              onSelect: () => void navigator.clipboard?.writeText(fp)
            });
            items.push({ kind: 'separator' });
          }
          items.push(
            {
              id: 'trace-copy-target',
              label: isZh ? '复制工具目标 / 命令' : 'Copy Tool Target / Command',
              icon: <Copy className="h-3.5 w-3.5 text-slate-500" />,
              onSelect: () => void navigator.clipboard?.writeText(step.target || step.toolName)
            },
            ...(step.outputPreview
              ? [
                  {
                    id: 'trace-copy-output',
                    label: isZh ? '复制工具输出' : 'Copy Tool Output',
                    icon: <Copy className="h-3.5 w-3.5 text-slate-500" />,
                    onSelect: () => void navigator.clipboard?.writeText(step.outputPreview || '')
                  } as ContextMenuEntry
                ]
              : []),
            {
              id: 'trace-locate-tree',
              label: isZh ? '在过程树中定位' : 'Locate in Process Tree',
              icon: <GitFork className="h-3.5 w-3.5 text-slate-500" />,
              onSelect: () => onTraceNode(step.callNode.id)
            }
          );
          return items;
        })()}
      />
    </motion.div>
  );
}
