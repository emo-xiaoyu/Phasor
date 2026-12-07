import type { EventNode, Run } from '@phasor/protocol';
import {
  BookOpen,
  Bot,
  Check,
  ChevronDown,
  ChevronRight,
  Cpu,
  FileCode2,
  FileEdit,
  GitFork,
  Layers,
  ListChecks,
  Loader2,
  Plug,
  Search,
  Sparkles,
  Terminal,
  Wrench
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import { applePanelSpring } from '../lib/motion';
import { MarkdownView } from './MarkdownView';

type ToolCategory =
  | 'plan'
  | 'subagent'
  | 'subagent_wakeup'
  | 'skill'
  | 'mcp'
  | 'file_read'
  | 'file_write'
  | 'command'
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
  filePathToOpen: string | null;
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
  onOpenFile: (filePath: string) => void;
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
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
}

function classifyToolCall(
  node: EventNode,
  worktreePath?: string,
  wakeupTargetLabel?: string
): {
  category: ToolCategory;
  isSearch: boolean;
  toolName: string;
  target: string;
  planSteps?: PlanStepItem[];
  filePathToOpen: string | null;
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
        .replace(/^Tool:\s*/i, '')
  ).trim();
  const lowerName = rawName.toLowerCase();
  const acpKind = String(node.meta?.acpKind ?? '').toLowerCase();
  const acpDisplayTitle = String(node.meta?.displayTitle ?? '').trim();
  const acpLocations = Array.isArray(node.meta?.locations)
    ? (node.meta?.locations as Array<{ path?: string }>)
    : [];
  const acpLocPath = acpLocations.find((l) => typeof l?.path === 'string' && l.path)?.path ?? '';
  const params =
    (parsed?.parameters as Record<string, unknown> | undefined) ??
    (parsed?.input as Record<string, unknown> | undefined) ??
    (parsed?.rawInput as Record<string, unknown> | undefined) ??
    parsed ??
    {};

  // 0. Plan / step checklist updates
  if (
    /^(update_steps|update_focus|todowrite|todo_write)$/i.test(lowerName) ||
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
        (planSteps.length > 0 ? `${planSteps[planSteps.length - 1].title} (${doneCount}/${planSteps.length})` : rawName);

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

  // 0b. Subagent wakeup notification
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

  // 0c. Subagent delegation / management
  if (
    /^(invoke_subagent|subagent|delegate_task|manage_subagents|browser_subagent|send_message)$/i.test(
      lowerName
    ) ||
    stepType === 'subagent'
  ) {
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

    const role = String(params.Role ?? params.TypeName ?? params.Recipient ?? params.Action ?? '').trim();
    return {
      category: 'subagent',
      isSearch: false,
      toolName: rawName,
      target: role || rawName,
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

  const startLine = params.StartLine ?? params.startLine;
  const endLine = params.EndLine ?? params.endLine;
  const lineSuffix =
    typeof startLine === 'number' && typeof endLine === 'number'
      ? ` L${startLine}-${endLine}`
      : '';

  // 1. Skill activation / SKILL.md read
  if (
    /skill/i.test(lowerName) ||
    relPath.toLowerCase().includes('/skills/') ||
    /\/skill\.md$/i.test(relPath)
  ) {
    const skillMatch = relPath.match(/skills\/([^/]+)\//i);
    const skillName = String(
      params.skill ?? params.skillName ?? params.name ?? skillMatch?.[1] ?? (relPath || rawName)
    );
    return {
      category: 'skill',
      isSearch: false,
      toolName: rawName || 'skill',
      target: skillName,
      filePathToOpen: relPath || null,
      inputPreview: JSON.stringify(params, null, 2)
    };
  }

  // 2. MCP server tool call
  if (
    lowerName.startsWith('mcp_') ||
    lowerName.startsWith('mcp__') ||
    lowerName === 'call_mcp_tool' ||
    lowerName === 'list_resources' ||
    lowerName === 'read_resource' ||
    lowerName.includes('mcp')
  ) {
    const server = String(params.ServerName ?? params.server ?? '').trim();
    const mcpTool = String(params.ToolName ?? params.tool ?? rawName).trim();
    const target = server ? `${server} · ${mcpTool}` : mcpTool;
    return {
      category: 'mcp',
      isSearch: false,
      toolName: rawName || 'mcp',
      target,
      filePathToOpen: null,
      inputPreview: JSON.stringify(params, null, 2)
    };
  }

  // 3. File read / workspace search
  const isSearchTool =
    acpKind === 'search' || /grep|find_by_name|glob|search|list_dir|workspace_scan/i.test(lowerName);
  if (
    acpKind === 'read' ||
    isSearchTool ||
    /^(read_file|view_file|read_text_file|cat|open_file)$/i.test(lowerName)
  ) {
    const queryStr = String(params.Query ?? params.query ?? params.Pattern ?? params.pattern ?? '').trim();
    const target = relPath ? `${relPath}${lineSuffix}` : queryStr || rawName;
    return {
      category: 'file_read',
      isSearch: isSearchTool,
      toolName: rawName || 'read_file',
      target,
      filePathToOpen: !isSearchTool && relPath ? relPath : null,
      inputPreview: JSON.stringify(params, null, 2)
    };
  }

  // 4. File edit / write
  if (
    acpKind === 'edit' ||
    /write|edit|replace_file_content|multi_replace_file_content|filechange|file_edit/i.test(
      lowerName
    ) ||
    node.title.toLowerCase().includes('file edit')
  ) {
    return {
      category: 'file_write',
      isSearch: false,
      toolName: rawName || 'edit_file',
      target: relPath || rawName,
      filePathToOpen: relPath || null,
      inputPreview: JSON.stringify(params, null, 2)
    };
  }

  // 5. Terminal command execution
  if (
    acpKind === 'execute' ||
    /run_command|command|bash|powershell|exec|shell/i.test(lowerName) ||
    node.title.toLowerCase().includes('command')
  ) {
    const cmdText = String(
      params.CommandLine ?? params.command ?? params.cmd ?? rawName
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
    relPath ||
    String(params.url ?? params.query ?? params.prompt ?? '').trim() ||
    rawName;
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
    Boolean(resultNode.meta?.hasError) ||
    Boolean(errObj) ||
    /error|failed/i.test(resultNode.title);

  if (errObj) {
    const msg = typeof errObj === 'string' ? errObj : String(errObj.message ?? JSON.stringify(errObj));
    return { text: msg, hasError: true };
  }
  if (parsed?.output !== undefined) {
    return {
      text: typeof parsed.output === 'string' ? parsed.output : JSON.stringify(parsed.output, null, 2),
      hasError
    };
  }
  return { text: resultNode.content, hasError };
}

export function ExecutionTraceView({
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
  const effectiveTurnRunning = isTurnRunning ?? isActive;
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [expanded, setExpanded] = useState(() => Boolean(effectiveTurnRunning || isActive));
  const prevRunningRef = useRef(effectiveTurnRunning);
  const [openBatchIds, setOpenBatchIds] = useState<Record<string, boolean>>({});
  const [openStepIds, setOpenStepIds] = useState<Record<string, boolean>>({});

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

  const { entries, totalStepCount, totalDurationMs, liveStatusText, categorySummaryText } = useMemo(() => {
    const runStartMs = run?.startedAt ? Date.parse(run.startedAt) : Date.now();
    const startMs = segmentStartMs ?? runStartMs;
    const isContinuationSegment = Boolean(segmentStartMs && segmentStartMs > runStartMs + 500);

    // 1. Pair tool_call + tool_result and collect raw timeline items
    const rawItems: Array<ThinkingStep | ParsedToolStep> = [];
    const pendingTools: ParsedToolStep[] = [];
    let sawSubagentInSegment = false;

    for (const node of traceNodes) {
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
        const info = classifyToolCall(node, worktreePath, t.trace.subagentWakeupTarget);
        if (info.category === 'subagent_wakeup' && !isContinuationSegment && !sawSubagentInSegment) {
          continue;
        }
        if (info.category === 'subagent') {
          sawSubagentInSegment = true;
        }
        const parsedErr = tryParseJson(node.content)?.error;
        const step: ParsedToolStep = {
          kind: 'tool',
          id: node.id,
          callNode: node,
          category: info.category,
          isSearch: info.isSearch,
          toolName: info.toolName,
          target: info.target,
          planSteps: info.planSteps,
          filePathToOpen: info.filePathToOpen,
          inputPreview: info.inputPreview,
          outputPreview: parsedErr ? JSON.stringify(parsedErr, null, 2) : '',
          status: parsedErr ? 'error' : isActive ? 'running' : 'done',
          startMs: nodeMs,
          endMs: nodeMs,
          durationMs: 0
        };
        pendingTools.push(step);
        rawItems.push(step);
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
            }
          }
        } else {
          const info = classifyToolCall(node, worktreePath, t.trace.subagentWakeupTarget);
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
            filePathToOpen: info.filePathToOpen,
            inputPreview: info.inputPreview,
            outputPreview: info.category === 'subagent_wakeup' ? '' : summary.text,
            status: summary.hasError ? 'error' : 'done',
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
          title: activePlanTitle ? `${t.trace.executingPlanPrefix}${activePlanTitle}...` : t.trace.thinkingNow,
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
    const counts = {
      plan: allTools.filter((s) => s.category === 'plan').length,
      subagent: allTools.filter((s) => s.category === 'subagent').length,
      read: allTools.filter((s) => s.category === 'file_read' && !s.isSearch).length,
      search: allTools.filter((s) => s.category === 'file_read' && s.isSearch).length,
      edit: allTools.filter((s) => s.category === 'file_write').length,
      cmd: allTools.filter((s) => s.category === 'command').length,
      skill: allTools.filter((s) => s.category === 'skill').length,
      mcp: allTools.filter((s) => s.category === 'mcp').length,
      tool: allTools.filter((s) => s.category === 'tool').length
    };
    const parts: string[] = [];
    if (counts.plan > 0) parts.push(t.trace.batchPlan.replace('{n}', String(counts.plan)));
    if (counts.subagent > 0) parts.push(t.trace.batchSubagent.replace('{n}', String(counts.subagent)));
    if (counts.cmd > 0) parts.push(t.trace.batchCmd.replace('{n}', String(counts.cmd)));
    if (counts.read > 0) parts.push(t.trace.batchRead.replace('{n}', String(counts.read)));
    if (counts.search > 0) parts.push(t.trace.batchSearch.replace('{n}', String(counts.search)));
    if (counts.edit > 0) parts.push(t.trace.batchEdit.replace('{n}', String(counts.edit)));
    if (counts.skill > 0) parts.push(t.trace.batchSkill.replace('{n}', String(counts.skill)));
    if (counts.mcp > 0) parts.push(t.trace.batchMcp.replace('{n}', String(counts.mcp)));
    if (counts.tool > 0) parts.push(t.trace.batchTool.replace('{n}', String(counts.tool)));

    const activeTool = [...allTools].reverse().find((s) => s.status === 'running');
    const liveStatus =
      traceNodes.length === 0
        ? emptyActiveTitle
        : activeTool
          ? `${activeTool.category === 'plan' ? t.trace.updatePlan : activeTool.category === 'subagent' ? t.trace.callSubagent : activeTool.category === 'subagent_wakeup' ? t.trace.subagentWakeupBadge : activeTool.isSearch ? t.trace.searchWorkspace : activeTool.category === 'file_read' ? t.trace.readFile : activeTool.category === 'file_write' ? t.trace.editFile : activeTool.category === 'command' ? t.trace.runCommand : activeTool.category === 'skill' ? t.trace.loadSkill : activeTool.category === 'mcp' ? t.trace.callMcp : t.trace.callTool} ${activeTool.target}...`
          : subagentHeadline
            ? subagentHeadline
            : activePlanTitle
              ? `${t.trace.executingPlanPrefix}${activePlanTitle}...`
              : t.trace.thinkingNow;

    const totalMs = Math.max(0, endMs - startMs);

    return {
      entries: spine,
      totalStepCount: spine.length,
      totalDurationMs: totalMs,
      liveStatusText: liveStatus,
      categorySummaryText: parts.join(locale === 'zh' ? '，' : ', ')
    };
  }, [run, traceNodes, isActive, segmentStartMs, segmentEndMs, activePlanTitle, activeSubagents, streamingNodeIds, worktreePath, nowMs, locale, t.trace]);

  const formatBatchSummary = (steps: ParsedToolStep[]) => {
    const counts = {
      plan: steps.filter((s) => s.category === 'plan').length,
      subagent: steps.filter((s) => s.category === 'subagent').length,
      cmd: steps.filter((s) => s.category === 'command').length,
      read: steps.filter((s) => s.category === 'file_read' && !s.isSearch).length,
      search: steps.filter((s) => s.category === 'file_read' && s.isSearch).length,
      edit: steps.filter((s) => s.category === 'file_write').length,
      skill: steps.filter((s) => s.category === 'skill').length,
      mcp: steps.filter((s) => s.category === 'mcp').length,
      tool: steps.filter((s) => s.category === 'tool').length
    };
    const segs: string[] = [];
    if (counts.plan > 0) segs.push(t.trace.batchPlan.replace('{n}', String(counts.plan)));
    if (counts.subagent > 0) segs.push(t.trace.batchSubagent.replace('{n}', String(counts.subagent)));
    if (counts.cmd > 0) segs.push(t.trace.batchCmd.replace('{n}', String(counts.cmd)));
    if (counts.read > 0) segs.push(t.trace.batchRead.replace('{n}', String(counts.read)));
    if (counts.search > 0) segs.push(t.trace.batchSearch.replace('{n}', String(counts.search)));
    if (counts.edit > 0) segs.push(t.trace.batchEdit.replace('{n}', String(counts.edit)));
    if (counts.skill > 0) segs.push(t.trace.batchSkill.replace('{n}', String(counts.skill)));
    if (counts.mcp > 0) segs.push(t.trace.batchMcp.replace('{n}', String(counts.mcp)));
    if (counts.tool > 0) segs.push(t.trace.batchTool.replace('{n}', String(counts.tool)));
    return segs.join(locale === 'zh' ? '，' : ', ');
  };

  const renderCategoryBadge = (step: ParsedToolStep) => {
    if (step.category === 'plan') {
      return (
        <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-teal-50/90 px-1.5 py-0.5 text-[10.5px] font-medium text-teal-700 ring-1 ring-teal-200/60">
          <ListChecks className="h-3 w-3" />
          {t.trace.updatePlan}
        </span>
      );
    }
    if (step.category === 'subagent') {
      return (
        <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-indigo-50/90 px-1.5 py-0.5 text-[10.5px] font-medium text-indigo-700 ring-1 ring-indigo-200/60">
          <Bot className="h-3 w-3" />
          {t.trace.callSubagent}
        </span>
      );
    }
    if (step.category === 'subagent_wakeup') {
      return (
        <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-emerald-50/90 px-1.5 py-0.5 text-[10.5px] font-medium text-emerald-700 ring-1 ring-emerald-200/60">
          <Bot className="h-3 w-3" />
          {t.trace.subagentWakeupBadge}
        </span>
      );
    }
    if (step.category === 'skill') {
      return (
        <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-violet-50/90 px-1.5 py-0.5 text-[10.5px] font-medium text-violet-700 ring-1 ring-violet-200/60">
          <BookOpen className="h-3 w-3" />
          {t.trace.loadSkill}
        </span>
      );
    }
    if (step.category === 'mcp') {
      return (
        <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-cyan-50/90 px-1.5 py-0.5 text-[10.5px] font-medium text-cyan-700 ring-1 ring-cyan-200/60">
          <Plug className="h-3 w-3" />
          {t.trace.callMcp}
        </span>
      );
    }
    if (step.category === 'file_read') {
      return (
        <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-sky-50/90 px-1.5 py-0.5 text-[10.5px] font-medium text-sky-700 ring-1 ring-sky-200/60">
          {step.isSearch ? <Search className="h-3 w-3" /> : <FileCode2 className="h-3 w-3" />}
          {step.isSearch ? t.trace.searchWorkspace : t.trace.readFile}
        </span>
      );
    }
    if (step.category === 'file_write') {
      return (
        <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-emerald-50/90 px-1.5 py-0.5 text-[10.5px] font-medium text-emerald-700 ring-1 ring-emerald-200/60">
          <FileEdit className="h-3 w-3" />
          {t.trace.editFile}
        </span>
      );
    }
    if (step.category === 'command') {
      return (
        <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-amber-50/90 px-1.5 py-0.5 text-[10.5px] font-medium text-amber-800 ring-1 ring-amber-200/60">
          <Terminal className="h-3 w-3" />
          {t.trace.runCommand}
        </span>
      );
    }
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-slate-100/90 px-1.5 py-0.5 text-[10.5px] font-medium text-slate-700 ring-1 ring-slate-200/70">
        <Wrench className="h-3 w-3" />
        {t.trace.callTool}
      </span>
    );
  };

  const renderToolStepRow = (step: ParsedToolStep) => {
    const isStepOpen = Boolean(openStepIds[step.id]);
    const isRunningStep = step.status === 'running';
    const slashIdx = step.filePathToOpen ? step.target.lastIndexOf('/') : -1;
    const dirPrefix = slashIdx > 0 ? step.target.slice(0, slashIdx + 1) : '';
    const fileLeaf = slashIdx > 0 ? step.target.slice(slashIdx + 1) : step.target;

    return (
      <div key={step.id} className="phasor-step-in space-y-1">
        <div
          onClick={() =>
            setOpenStepIds((prev) => ({ ...prev, [step.id]: !prev[step.id] }))
          }
          title={t.trace.inspectStepTip}
          className={`group/row flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1 text-left text-[11.5px] transition-all duration-150 ${
            isStepOpen
              ? 'bg-slate-100/90 text-slate-900 shadow-2xs ring-1 ring-slate-200/70'
              : 'text-slate-600 hover:bg-slate-100/70 hover:text-slate-900'
          }`}
        >
          <span className="flex min-w-0 items-center gap-1.5">
            <ChevronRight
              className={`h-3 w-3 shrink-0 text-slate-400 transition-transform duration-200 ease-out ${
                isStepOpen ? 'rotate-90 text-slate-600' : 'opacity-65 group-hover/row:opacity-100'
              }`}
            />
            {renderCategoryBadge(step)}
            {step.filePathToOpen ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenFile(step.filePathToOpen!);
                }}
                className="min-w-0 truncate text-left font-mono text-[11px] hover:underline"
              >
                {dirPrefix && <span className="text-slate-400">{dirPrefix}</span>}
                <span className="font-medium text-slate-800">{fileLeaf}</span>
              </button>
            ) : (
              <span className="truncate font-mono text-[11px] text-slate-700">{step.target}</span>
            )}
          </span>
          <span className="flex shrink-0 items-center gap-1.5 text-[10px] text-slate-400">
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
              layout="position"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={applePanelSpring}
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
                {step.filePathToOpen && (
                  <button
                    type="button"
                    onClick={() => onOpenFile(step.filePathToOpen!)}
                    className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-medium text-sky-700 hover:bg-sky-100"
                  >
                    <FileCode2 className="h-3 w-3" />
                    {t.trace.openInFiles}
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

            {step.outputPreview && !step.planSteps && (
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

  if (!expanded) {
    return (
      <motion.div layout="position" transition={applePanelSpring} className="pl-8">
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="inline-flex max-w-full items-center gap-1.5 rounded-lg px-1.5 py-0.5 text-left text-xs text-slate-500 transition hover:bg-slate-100/80 hover:text-slate-800"
        >
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          <span className="truncate font-medium text-slate-600">
            {totalStepCount} {t.trace.stepsUnit}
            {categorySummaryText ? ` · ${categorySummaryText}` : ''}
          </span>
          <span className="shrink-0 font-mono text-[11px] text-slate-400">
            · {formatDuration(totalDurationMs, locale)}
          </span>
        </button>
      </motion.div>
    );
  }

  return (
    <motion.div layout="position" transition={applePanelSpring} className="pl-8">
      {/* Collapse Trigger when inspecting a completed turn */}
      {!effectiveTurnRunning && (
        <button
          type="button"
          onClick={() => setExpanded(false)}
          className="mb-1 inline-flex max-w-full items-center gap-1.5 rounded-lg px-1.5 py-0.5 text-left text-xs text-slate-500 transition hover:bg-slate-100/80 hover:text-slate-800"
        >
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          <span className="truncate font-medium text-slate-700">
            {totalStepCount} {t.trace.stepsUnit}
          </span>
          <span className="shrink-0 font-mono text-[11px] text-slate-400">
            · {formatDuration(totalDurationMs, locale)}
          </span>
        </button>
      )}

      {/* Expandable Frameless Vertical Spine */}
      {entries.length > 0 && (
        <div className="relative mt-1 ml-1.5 space-y-2 pl-5">
          {/* Optical Spine Rail */}
          <div
            className={`absolute top-1.5 bottom-1.5 left-[3px] w-[1.5px] rounded-full ${
              isActive ? 'phasor-spine-laser' : 'bg-slate-200'
            }`}
          />

          {entries.map((entry, idx) => {
            const isLastEntry = idx === entries.length - 1;
            if (entry.kind === 'thinking') {
              const isActiveThinking = entry.isStreaming && isActive;
              const hasActiveSubagents = Boolean(
                entry.implicit && isActiveThinking && activeSubagents && activeSubagents.length > 0
              );
              const hasPlaintextThought = !entry.implicit && entry.content.trim().length > 0;
              const isOpen =
                openStepIds[entry.id] ?? (hasPlaintextThought || hasActiveSubagents);
              const previewSnippet = hasPlaintextThought
                ? entry.content.replace(/\s+/g, ' ').trim().slice(0, 72)
                : '';
              const timeRange =
                entry.startMs && entry.endMs && entry.endMs > entry.startMs
                  ? `${formatClock(entry.startMs)} → ${formatClock(entry.endMs)}`
                  : '';
              return (
                <div key={entry.id} className="phasor-step-in relative">
                  <span
                    className={`absolute top-1.5 -left-[22px] flex h-3.5 w-3.5 items-center justify-center rounded-full border bg-white transition-all duration-200 ${
                      isActiveThinking
                        ? 'border-sky-400 text-sky-600 phasor-orb-pulse'
                        : hasPlaintextThought
                          ? 'border-violet-300 text-violet-500'
                          : 'border-slate-300 text-slate-400'
                    }`}
                  >
                    <Sparkles className="h-2 w-2" />
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setOpenStepIds((prev) => ({ ...prev, [entry.id]: !isOpen }))
                    }
                    className={`group/think inline-flex max-w-full items-center gap-1.5 rounded-lg px-2 py-0.5 text-left text-[11.5px] transition-all duration-150 ${
                      isOpen
                        ? 'bg-slate-100/80 text-slate-800'
                        : 'text-slate-600 hover:bg-slate-100/75 hover:text-slate-900'
                    }`}
                  >
                    <ChevronRight
                      className={`h-3 w-3 shrink-0 text-slate-400 transition-transform duration-200 ease-out ${
                        isOpen ? 'rotate-90 text-slate-600' : 'opacity-70 group-hover/think:opacity-100'
                      }`}
                    />
                    <span className={isActiveThinking ? 'font-medium phasor-shimmer-text' : 'font-medium'}>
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
                    {!isOpen && previewSnippet && (
                      <span className="min-w-0 truncate text-[11px] font-normal text-slate-400">
                        · {previewSnippet}
                      </span>
                    )}
                    {entry.implicit && isActiveThinking && (
                      <span className="font-mono text-[10px] text-slate-400">
                        {formatDuration(entry.durationMs, locale)}
                      </span>
                    )}
                  </button>

                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        key={`${entry.id}-thought`}
                        layout="position"
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={applePanelSpring}
                        className="overflow-hidden"
                      >
                        {hasPlaintextThought ? (
                        <div className="mt-1 ml-2 border-l-2 border-violet-200/80 bg-slate-50/50 py-1.5 pr-2 pl-3 text-[12px] leading-relaxed text-slate-600 rounded-r-lg">
                          <MarkdownView
                            content={entry.content}
                            isStreaming={isActiveThinking}
                            onOpenFile={onOpenFile}
                          />
                        </div>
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
                                <span className="text-slate-400">{t.trace.reasoningIntervalNext}: </span>
                                <span className="font-mono text-slate-700">{entry.nextActionSummary}</span>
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

            // Tool Batch (single or multiple tools grouped cleanly)
            const singleStep = entry.steps.length === 1 ? entry.steps[0] : null;
            const batchExpanded =
              openBatchIds[entry.id] ?? (entry.hasRunning || (isLastEntry && isActive));

            if (singleStep) {
              return (
                <div key={entry.id} className="relative">
                  <span
                    className={`absolute top-2 -left-[22px] flex h-3.5 w-3.5 items-center justify-center rounded-full border bg-white transition-all duration-200 ${
                      singleStep.status === 'running'
                        ? 'border-sky-400 text-sky-600 phasor-orb-pulse'
                        : singleStep.status === 'error'
                          ? 'border-rose-300 text-rose-600'
                          : 'border-indigo-300 text-indigo-600'
                    }`}
                  >
                    <Layers className="h-2 w-2" />
                  </span>
                  {renderToolStepRow(singleStep)}
                </div>
              );
            }

            return (
              <div key={entry.id} className="phasor-step-in relative">
                <span
                  className={`absolute top-1.5 -left-[22px] flex h-3.5 w-3.5 items-center justify-center rounded-full border bg-white transition-all duration-200 ${
                    entry.hasRunning
                      ? 'border-sky-400 text-sky-600 phasor-orb-pulse'
                      : 'border-indigo-300 text-indigo-600'
                  }`}
                >
                  <Layers className="h-2 w-2" />
                </span>

                <button
                  type="button"
                  onClick={() =>
                    setOpenBatchIds((prev) => ({
                      ...prev,
                      [entry.id]: !(prev[entry.id] ?? batchExpanded)
                    }))
                  }
                  className={`group/batch inline-flex max-w-full items-center gap-1.5 rounded-lg px-2 py-0.5 text-left text-[11.5px] transition-all duration-150 ${
                    batchExpanded
                      ? 'bg-slate-100/80 text-slate-900'
                      : 'text-slate-700 hover:bg-slate-100/75 hover:text-slate-900'
                  }`}
                >
                  <ChevronRight
                    className={`h-3 w-3 shrink-0 text-slate-400 transition-transform duration-200 ease-out ${
                      batchExpanded ? 'rotate-90 text-slate-600' : 'opacity-70 group-hover/batch:opacity-100'
                    }`}
                  />
                  <span className={entry.hasRunning ? 'font-medium phasor-shimmer-text' : 'font-medium'}>
                    {formatBatchSummary(entry.steps)}
                  </span>
                </button>

                <AnimatePresence initial={false}>
                  {batchExpanded && (
                    <motion.div
                      key={`${entry.id}-batch`}
                      layout="position"
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={applePanelSpring}
                      className="overflow-hidden"
                    >
                      <div
                        className={`mt-1 ml-2 space-y-1 border-l border-slate-200/80 pl-2 ${
                          entry.steps.length > 8 ? 'max-h-72 overflow-y-auto pr-1' : ''
                        }`}
                      >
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
              <span className="absolute top-2.5 -left-[22px] flex h-3.5 w-3.5 items-center justify-center rounded-full border border-sky-400 bg-white text-sky-600 phasor-orb-pulse">
                <Loader2 className="h-2 w-2 animate-spin" />
              </span>
              <div
                key={liveStatusText}
                className="phasor-live-banner phasor-ticker-in inline-flex max-w-full items-center gap-2 rounded-full px-3 py-1 text-[11.5px]"
              >
                <span className="truncate font-medium phasor-shimmer-text">{liveStatusText}</span>
                <span className="shrink-0 font-mono text-[10px] text-sky-600/80">
                  {formatDuration(totalDurationMs, locale)}
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </motion.div>
  );
}
