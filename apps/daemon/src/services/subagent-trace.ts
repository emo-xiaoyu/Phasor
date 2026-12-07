import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  EventNode,
  SubagentTraceEntry,
  SubagentTraceStep,
  SubagentTraceStepKind,
  Task
} from '@phasor/protocol';

const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{8,128}$/;

function stripSurroundingQuotes(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function classifyToolKind(toolName: string): SubagentTraceStepKind {
  const lower = toolName.toLowerCase();
  if (
    /^(read_file|view_file|view_file_outline|view_code_item|list_dir|read|cat|ls)$/i.test(lower) ||
    lower.includes('read_file') ||
    lower.includes('view_file') ||
    lower.includes('list_dir')
  ) {
    return 'read';
  }
  if (
    /^(edit_file|write_file|replace_file_content|multi_replace_file_content|write_to_file|edit|write|patch|notebookedit)$/i.test(
      lower
    ) ||
    lower.includes('edit') ||
    lower.includes('write') ||
    lower.includes('replace_file')
  ) {
    return 'edit';
  }
  if (
    /^(run_command|bash|shell|exec|terminal|command)$/i.test(lower) ||
    lower.includes('command') ||
    lower.includes('shell')
  ) {
    return 'command';
  }
  if (
    /^(grep_search|find_by_name|glob|grep|search_web|web_search|read_url_content)$/i.test(lower) ||
    lower.includes('grep') ||
    lower.includes('search') ||
    lower.includes('find_by_name')
  ) {
    return 'search';
  }
  if (lower === 'send_message') {
    return 'message';
  }
  return 'tool';
}

function extractFilePathFromArgs(args: Record<string, unknown>): string | null {
  const candidates = [
    args.Path,
    args.path,
    args.AbsolutePath,
    args.TargetFile,
    args.file_path,
    args.filePath,
    args.DirectoryPath,
    args.SearchPath,
    args.SearchDirectory
  ];
  for (const val of candidates) {
    if (typeof val === 'string' && val.trim()) {
      return stripSurroundingQuotes(val);
    }
  }
  return null;
}

function summarizeToolCall(
  toolName: string,
  args: Record<string, unknown>
): { kind: SubagentTraceStepKind; title: string; detail: string; filePath: string | null } {
  const kind = classifyToolKind(toolName);
  const filePath = extractFilePathFromArgs(args);
  const shortPath = filePath ? filePath.replace(/\\/g, '/') : null;

  if (kind === 'read') {
    const startLine = args.StartLine ?? args.start_line ?? args.offset;
    const endLine = args.EndLine ?? args.end_line;
    const range =
      startLine !== undefined && endLine !== undefined ? ` (L${startLine}-L${endLine})` : '';
    return {
      kind,
      title: shortPath ? `${shortPath}${range}` : toolName,
      detail: shortPath ? `${toolName} ${shortPath}${range}` : toolName,
      filePath: shortPath
    };
  }

  if (kind === 'edit') {
    return {
      kind,
      title: shortPath || toolName,
      detail: shortPath ? `${toolName} ${shortPath}` : toolName,
      filePath: shortPath
    };
  }

  if (kind === 'command') {
    const cmd = stripSurroundingQuotes(
      String(args.CommandLine ?? args.command ?? args.cmd ?? '')
    ).trim();
    const summary = stripSurroundingQuotes(String(args.toolSummary ?? '')).trim();
    return {
      kind,
      title: cmd ? cmd.slice(0, 140) : summary || toolName,
      detail: cmd.slice(0, 320),
      filePath: null
    };
  }

  if (kind === 'search') {
    const query = stripSurroundingQuotes(
      String(args.Query ?? args.query ?? args.Pattern ?? args.pattern ?? '')
    ).trim();
    return {
      kind,
      title: query ? `${query}${shortPath ? ` @ ${shortPath}` : ''}` : shortPath || toolName,
      detail: query ? `${toolName}: ${query}` : shortPath || toolName,
      filePath: shortPath
    };
  }

  if (kind === 'message') {
    const msg = stripSurroundingQuotes(String(args.Message ?? args.message ?? '')).trim();
    return {
      kind,
      title: msg ? msg.slice(0, 160) : toolName,
      detail: msg.slice(0, 500),
      filePath: null
    };
  }

  const preview = JSON.stringify(args).slice(0, 180);
  return {
    kind,
    title: toolName,
    detail: preview === '{}' ? '' : preview,
    filePath: shortPath
  };
}

/**
 * Parses an Antigravity subagent `transcript.jsonl` string into structured execution steps.
 */
export function parseAntigravityTranscriptJsonl(
  rawJsonl: string,
  meta: {
    conversationId: string;
    role: string;
    typeName?: string;
    state?: string;
  }
): SubagentTraceEntry {
  const steps: SubagentTraceStep[] = [];
  let model: string | null = null;
  let totalInput = 0;
  let totalOutput = 0;
  let hasTokens = false;
  let sawCompletionMessage = false;

  const lines = rawJsonl.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line) continue;
    let row: Record<string, unknown>;
    try {
      row = JSON.parse(line) as Record<string, unknown>;
    } catch {
      continue;
    }

    const rowType = String(row.type ?? '').toUpperCase();
    const rowStatus = String(row.status ?? 'DONE').toUpperCase();
    const stepIndex = typeof row.step_index === 'number' ? row.step_index : i;
    const createdAt = typeof row.created_at === 'string' ? row.created_at : null;

    if (typeof row.model === 'string' && row.model.trim()) {
      model = row.model.trim();
    }
    if (typeof row.input_tokens === 'number') {
      totalInput += row.input_tokens;
      hasTokens = true;
    }
    if (typeof row.output_tokens === 'number') {
      totalOutput += row.output_tokens;
      hasTokens = true;
    }

    if (rowType === 'PLANNER_RESPONSE') {
      const thinking = typeof row.thinking === 'string' ? row.thinking.trim() : '';
      if (thinking) {
        steps.push({
          id: `${meta.conversationId}-s${stepIndex}-thought`,
          kind: 'thought',
          title: thinking.split(/\r?\n/)[0].slice(0, 140),
          detail: thinking.slice(0, 600),
          filePath: null,
          toolName: null,
          status: rowStatus === 'RUNNING' ? 'running' : 'done',
          createdAt
        });
      }

      const toolCalls = Array.isArray(row.tool_calls)
        ? (row.tool_calls as Array<Record<string, unknown>>)
        : [];
      for (let t = 0; t < toolCalls.length; t += 1) {
        const tc = toolCalls[t];
        const toolName = String(tc.name ?? tc.tool_name ?? 'tool').trim() || 'tool';
        // Skip internal UI status helper calls that add noise
        if (toolName === 'update_focus' || toolName === 'update_steps') continue;
        const args =
          tc.args && typeof tc.args === 'object'
            ? (tc.args as Record<string, unknown>)
            : tc.arguments && typeof tc.arguments === 'object'
              ? (tc.arguments as Record<string, unknown>)
              : {};
        const summary = summarizeToolCall(toolName, args);
        if (toolName === 'send_message') {
          sawCompletionMessage = true;
        }
        steps.push({
          id: `${meta.conversationId}-s${stepIndex}-tc${t}`,
          kind: summary.kind,
          title: summary.title,
          detail: summary.detail,
          filePath: summary.filePath,
          toolName,
          status: rowStatus === 'RUNNING' ? 'running' : 'done',
          createdAt
        });
      }

      const responseText =
        typeof row.response === 'string'
          ? row.response.trim()
          : typeof row.text === 'string'
            ? row.text.trim()
            : typeof row.content === 'string'
              ? row.content.trim()
              : '';
      if (responseText) {
        sawCompletionMessage = true;
        steps.push({
          id: `${meta.conversationId}-s${stepIndex}-msg`,
          kind: 'message',
          title: responseText.split(/\r?\n/)[0].slice(0, 140),
          detail: responseText.slice(0, 600),
          filePath: null,
          toolName: null,
          status: 'done',
          createdAt
        });
      }
    }
  }

  const rawState = String(meta.state ?? '').toUpperCase();
  const isDone =
    sawCompletionMessage ||
    rawState.includes('DONE') ||
    rawState.includes('COMPLETE') ||
    rawState.includes('TERMINATED') ||
    rawState.includes('DEAD');

  return {
    conversationId: meta.conversationId,
    role: meta.role,
    typeName: meta.typeName ?? '',
    state: isDone ? 'completed' : 'running',
    model,
    inputTokens: hasTokens ? totalInput : null,
    outputTokens: hasTokens ? totalOutput : null,
    steps: steps.slice(-120)
  };
}

/**
 * Extracts nested subagent steps emitted inline via `meta.parentToolUseId`
 * (e.g. Claude Code `Agent` / `Task` subagent tool streams).
 */
export function extractInlineSubagentTraces(nodes: EventNode[]): SubagentTraceEntry[] {
  const byParent = new Map<string, { role: string; typeName: string; steps: SubagentTraceStep[] }>();

  for (const node of nodes) {
    const toolCallId = typeof node.meta?.toolCallId === 'string' ? node.meta.toolCallId : '';
    const toolName = String(node.meta?.toolName ?? '').toLowerCase();
    if (
      node.type === 'tool_call' &&
      toolCallId &&
      (/^(agent|task|invoke_subagent|delegate_task|subagent)$/i.test(toolName) ||
        toolName.includes('subagent'))
    ) {
      let role = node.title;
      let typeName = toolName;
      try {
        const parsed = JSON.parse(node.content) as Record<string, unknown>;
        role = String(
          parsed.Role ?? parsed.role ?? parsed.description ?? parsed.subagent_type ?? role
        ).trim();
        typeName = String(parsed.TypeName ?? parsed.subagent_type ?? typeName).trim();
      } catch {
        // Ignore non-JSON payload
      }
      if (!byParent.has(toolCallId)) {
        byParent.set(toolCallId, { role, typeName, steps: [] });
      }
    }

    const parentId =
      typeof node.meta?.parentToolUseId === 'string' ? node.meta.parentToolUseId : '';
    if (!parentId) continue;

    let entry = byParent.get(parentId);
    if (!entry) {
      entry = { role: 'Subagent', typeName: '', steps: [] };
      byParent.set(parentId, entry);
    }

    if (node.type === 'thought' && node.content.trim()) {
      entry.steps.push({
        id: node.id,
        kind: 'thought',
        title: node.content.trim().split(/\r?\n/)[0].slice(0, 140),
        detail: node.content.trim().slice(0, 600),
        filePath: null,
        toolName: null,
        status: 'done',
        createdAt: node.createdAt
      });
    } else if (node.type === 'tool_call') {
      const childTool = String(node.meta?.toolName ?? node.title ?? 'tool').trim();
      let args: Record<string, unknown> = {};
      try {
        const parsed = JSON.parse(node.content);
        if (parsed && typeof parsed === 'object') {
          args = parsed as Record<string, unknown>;
        }
      } catch {
        // Ignore
      }
      const summary = summarizeToolCall(childTool, args);
      entry.steps.push({
        id: node.id,
        kind: summary.kind,
        title: summary.title,
        detail: summary.detail,
        filePath: summary.filePath,
        toolName: childTool,
        status: 'done',
        createdAt: node.createdAt
      });
    } else if (node.type === 'message' && node.content.trim()) {
      entry.steps.push({
        id: node.id,
        kind: 'message',
        title: node.content.trim().split(/\r?\n/)[0].slice(0, 140),
        detail: node.content.trim().slice(0, 600),
        filePath: null,
        toolName: null,
        status: 'done',
        createdAt: node.createdAt
      });
    }
  }

  const results: SubagentTraceEntry[] = [];
  for (const [parentId, entry] of byParent.entries()) {
    if (entry.steps.length === 0) continue;
    results.push({
      conversationId: parentId,
      role: entry.role,
      typeName: entry.typeName,
      state: 'completed',
      model: null,
      inputTokens: null,
      outputTokens: null,
      steps: entry.steps.slice(-120)
    });
  }
  return results;
}

/**
 * Collects live and historical subagent execution traces for a Phasor task by
 * inspecting local Antigravity CLI brain transcripts (if applicable) and inline
 * nested `parentToolUseId` nodes.
 */
export function collectTaskSubagentTraces(
  task: Task,
  nodes: EventNode[],
  options?: { brainRoots?: string[] }
): SubagentTraceEntry[] {
  const traces: SubagentTraceEntry[] = [];
  const seenConvIds = new Set<string>();

  const defaultBrainRoots = [
    path.join(os.homedir(), '.gemini', 'antigravity-cli', 'brain'),
    path.join(os.homedir(), '.gemini', 'antigravity', 'brain')
  ];
  const brainRoots = options?.brainRoots ?? defaultBrainRoots;

  const sessionIds = Object.entries(task.sessionIds ?? {})
    .filter(([key, val]) => Boolean(val) && (key === 'antigravity' || key.startsWith('antigravity@')))
    .map(([, val]) => val.trim())
    .filter((sid) => SAFE_ID_REGEX.test(sid));

  for (const sessionId of sessionIds) {
    for (const root of brainRoots) {
      const subagentsDir = path.join(root, sessionId, '.system_generated', 'subagents');
      if (!fs.existsSync(subagentsDir)) continue;

      let files: string[];
      try {
        files = fs.readdirSync(subagentsDir).filter((f) => f.endsWith('.json'));
      } catch {
        continue;
      }

      for (const file of files) {
        try {
          const metaRaw = fs.readFileSync(path.join(subagentsDir, file), 'utf8');
          const parsed = JSON.parse(metaRaw) as {
            conversationId?: string;
            subagentDescriptor?: { typeName?: string; role?: string };
            state?: string;
          };
          const convId = String(parsed.conversationId ?? '').trim();
          if (!SAFE_ID_REGEX.test(convId) || seenConvIds.has(convId)) continue;
          seenConvIds.add(convId);

          const transcriptPath = path.join(
            root,
            convId,
            '.system_generated',
            'logs',
            'transcript.jsonl'
          );
          const role = String(
            parsed.subagentDescriptor?.role ?? parsed.subagentDescriptor?.typeName ?? 'Subagent'
          ).trim();
          const typeName = String(parsed.subagentDescriptor?.typeName ?? '').trim();

          if (!fs.existsSync(transcriptPath)) {
            traces.push({
              conversationId: convId,
              role,
              typeName,
              state: 'running',
              model: null,
              inputTokens: null,
              outputTokens: null,
              steps: []
            });
            continue;
          }

          const rawJsonl = fs.readFileSync(transcriptPath, 'utf8');
          traces.push(
            parseAntigravityTranscriptJsonl(rawJsonl, {
              conversationId: convId,
              role,
              typeName,
              state: parsed.state
            })
          );
        } catch {
          // Ignore unreadable or partially written metadata files
        }
      }
    }
  }

  // Merge inline nested subagent traces (e.g. Claude Code parent_tool_use_id)
  for (const inline of extractInlineSubagentTraces(nodes)) {
    if (!seenConvIds.has(inline.conversationId)) {
      seenConvIds.add(inline.conversationId);
      traces.push(inline);
    }
  }

  return traces;
}
