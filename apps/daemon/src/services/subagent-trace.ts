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
 * Parses a Codex CLI rollout JSONL file (`~/.codex/sessions/YYYY/MM/DD/rollout-*-<threadId>.jsonl`)
 * into structured subagent execution steps.
 */
export function parseCodexRolloutJsonl(
  rawJsonl: string,
  meta: {
    threadId: string;
    role: string;
    typeName?: string;
  }
): SubagentTraceEntry {
  const steps: SubagentTraceStep[] = [];
  let model: string | null = null;
  let totalInput = 0;
  let totalOutput = 0;
  let hasTokens = false;
  let completed = false;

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
    const rowType = String(row.type ?? '');
    const payload = (row.payload as Record<string, unknown> | undefined) ?? {};
    const pType = String(payload.type ?? '');
    const createdAt = typeof row.timestamp === 'string' ? row.timestamp : null;

    if (rowType === 'turn_context' && typeof payload.model === 'string' && payload.model.trim()) {
      model = payload.model.trim();
    } else if (rowType === 'token_usage_record') {
      const usage =
        (payload.thread_token_usage as Record<string, unknown> | undefined) ??
        (payload.usage as Record<string, unknown> | undefined);
      if (usage) {
        const inTok = Number(usage.input_tokens ?? usage.inputTokens ?? NaN);
        const outTok = Number(usage.output_tokens ?? usage.outputTokens ?? NaN);
        if (Number.isFinite(inTok)) {
          totalInput = Math.max(totalInput, inTok);
          hasTokens = true;
        }
        if (Number.isFinite(outTok)) {
          totalOutput = Math.max(totalOutput, outTok);
          hasTokens = true;
        }
      }
    } else if (rowType === 'event_msg' && pType === 'task_complete') {
      completed = true;
    } else if (rowType === 'response_item') {
      if (pType === 'reasoning') {
        const collectParts = (val: unknown): string[] => {
          if (!Array.isArray(val)) return typeof val === 'string' && val.trim() ? [val.trim()] : [];
          return val
            .map((p) =>
              typeof p === 'string'
                ? p
                : p && typeof p === 'object' && typeof (p as { text?: unknown }).text === 'string'
                  ? String((p as { text: string }).text)
                  : ''
            )
            .filter((s) => s.trim().length > 0);
        };
        const text = [...collectParts(payload.summary), ...collectParts(payload.content)]
          .join('\n')
          .trim();
        if (text) {
          steps.push({
            id: `${meta.threadId}-r${i}`,
            kind: 'thought',
            title: text.split(/\r?\n/)[0].slice(0, 140),
            detail: text.slice(0, 600),
            filePath: null,
            toolName: null,
            status: 'done',
            createdAt
          });
        }
      } else if (
        pType === 'function_call' ||
        pType === 'custom_tool_call' ||
        pType === 'local_shell_call'
      ) {
        const toolName = String(payload.name ?? (pType === 'local_shell_call' ? 'shell' : 'tool'));
        let args: Record<string, unknown> = {};
        if (typeof payload.arguments === 'string') {
          try {
            const parsed = JSON.parse(payload.arguments);
            if (parsed && typeof parsed === 'object') args = parsed as Record<string, unknown>;
          } catch {
            args = { command: payload.arguments };
          }
        } else if (payload.arguments && typeof payload.arguments === 'object') {
          args = payload.arguments as Record<string, unknown>;
        } else if (payload.action && typeof payload.action === 'object') {
          args = payload.action as Record<string, unknown>;
        }
        const summary = summarizeToolCall(toolName, args);
        steps.push({
          id: `${meta.threadId}-tc${i}`,
          kind: summary.kind,
          title: summary.title,
          detail: summary.detail,
          filePath: summary.filePath,
          toolName,
          status: 'done',
          createdAt
        });
      } else if (pType === 'message' && payload.role === 'assistant') {
        const contentArr = Array.isArray(payload.content)
          ? (payload.content as Array<{ text?: string; type?: string }>)
          : [];
        const text =
          typeof payload.content === 'string'
            ? payload.content.trim()
            : contentArr
                .map((b) => (typeof b?.text === 'string' ? b.text : ''))
                .filter(Boolean)
                .join('\n')
                .trim();
        if (text) {
          steps.push({
            id: `${meta.threadId}-m${i}`,
            kind: 'message',
            title: text.split(/\r?\n/)[0].slice(0, 140),
            detail: text.slice(0, 600),
            filePath: null,
            toolName: null,
            status: 'done',
            createdAt
          });
        }
      }
    }
  }

  return {
    conversationId: meta.threadId,
    role: meta.role,
    typeName: meta.typeName ?? 'codex-subagent',
    state: completed ? 'completed' : 'running',
    model,
    inputTokens: hasTokens ? totalInput : null,
    outputTokens: hasTokens ? totalOutput : null,
    steps: steps.slice(-120)
  };
}

function findCodexRolloutFile(threadId: string, sessionRoots: string[]): string | null {
  if (!SAFE_ID_REGEX.test(threadId)) return null;
  const suffix = `-${threadId}.jsonl`;
  for (const root of sessionRoots) {
    if (!fs.existsSync(root)) continue;
    // Codex stores sessions under YYYY/MM/DD/rollout-<ts>-<threadId>.jsonl
    try {
      const years = fs.readdirSync(root).sort().reverse().slice(0, 3);
      for (const y of years) {
        const yDir = path.join(root, y);
        if (!fs.statSync(yDir).isDirectory()) continue;
        const months = fs.readdirSync(yDir).sort().reverse().slice(0, 4);
        for (const m of months) {
          const mDir = path.join(yDir, m);
          if (!fs.statSync(mDir).isDirectory()) continue;
          const days = fs.readdirSync(mDir).sort().reverse().slice(0, 10);
          for (const d of days) {
            const dDir = path.join(mDir, d);
            if (!fs.statSync(dDir).isDirectory()) continue;
            const match = fs.readdirSync(dDir).find((f) => f.endsWith(suffix));
            if (match) return path.join(dDir, match);
          }
        }
      }
      // Also support flat test directory layout
      const direct = fs
        .readdirSync(root)
        .find((f) => f.endsWith(suffix) || f === `${threadId}.jsonl`);
      if (direct) return path.join(root, direct);
    } catch {
      // Ignore unreadable directories
    }
  }
  return null;
}

/**
 * Extracts nested subagent steps emitted inline via `meta.parentToolUseId`
 * (e.g. Claude Code `Agent`/`Task`, Pi `invoke_subagent`, DSH `invoke_subagent`, OpenCode ACP child sessions).
 */
export function extractInlineSubagentTraces(nodes: EventNode[]): SubagentTraceEntry[] {
  const byParent = new Map<
    string,
    { role: string; typeName: string; completed: boolean; steps: SubagentTraceStep[] }
  >();

  for (const node of nodes) {
    const toolCallId = typeof node.meta?.toolCallId === 'string' ? node.meta.toolCallId : '';
    const toolName = String(node.meta?.toolName ?? '').toLowerCase();
    const metaSubRole =
      typeof node.meta?.subagentRole === 'string' ? node.meta.subagentRole.trim() : '';
    const metaSubType =
      typeof node.meta?.subagentType === 'string' ? node.meta.subagentType.trim() : '';
    const isSubagentCall =
      node.meta?.stepType === 'subagent' ||
      /^(agent|task|invoke_subagent|delegate_task|subagent|spawn_agent)$/i.test(toolName) ||
      toolName.includes('subagent');

    if (node.type === 'tool_call' && toolCallId && isSubagentCall) {
      let role = metaSubRole || node.title;
      let typeName = metaSubType || toolName;
      if (!metaSubRole) {
        try {
          const parsed = JSON.parse(node.content) as Record<string, unknown>;
          role = String(
            parsed.Role ?? parsed.role ?? parsed.description ?? parsed.subagent_type ?? role
          ).trim();
          typeName = String(parsed.TypeName ?? parsed.subagent_type ?? typeName).trim();
        } catch {
          // Ignore non-JSON payload
        }
      }
      if (!byParent.has(toolCallId)) {
        byParent.set(toolCallId, { role, typeName, completed: false, steps: [] });
      }
    }

    if (
      node.type === 'tool_result' &&
      toolCallId &&
      byParent.has(toolCallId) &&
      !node.meta?.parentToolUseId
    ) {
      byParent.get(toolCallId)!.completed = true;
    }

    const parentId =
      typeof node.meta?.parentToolUseId === 'string' ? node.meta.parentToolUseId : '';
    if (!parentId) continue;

    let entry = byParent.get(parentId);
    if (!entry) {
      entry = {
        role: metaSubRole || 'Subagent',
        typeName: metaSubType || '',
        completed: false,
        steps: []
      };
      byParent.set(parentId, entry);
    } else if (metaSubRole && (entry.role === 'Subagent' || entry.role.startsWith('Pi Tool:'))) {
      entry.role = metaSubRole;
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
      state: entry.completed ? 'completed' : 'running',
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
 * inspecting Antigravity brain transcripts, Codex child thread rollouts, and inline
 * nested `parentToolUseId` streams (Claude Code, Pi CLI, DSH, OpenCode ACP).
 */
export function collectTaskSubagentTraces(
  task: Task,
  nodes: EventNode[],
  options?: { brainRoots?: string[]; codexSessionRoots?: string[] }
): SubagentTraceEntry[] {
  const traces: SubagentTraceEntry[] = [];
  const seenConvIds = new Set<string>();

  const defaultBrainRoots = [
    path.join(os.homedir(), '.gemini', 'antigravity-cli', 'brain'),
    path.join(os.homedir(), '.gemini', 'antigravity', 'brain')
  ];
  const brainRoots = options?.brainRoots ?? defaultBrainRoots;

  const sessionIds = Object.entries(task.sessionIds ?? {})
    .filter(
      ([key, val]) => Boolean(val) && (key === 'antigravity' || key.startsWith('antigravity@'))
    )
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

  // Merge Codex CLI child-thread rollouts referenced by collabAgentToolCall receiverThreadIds
  const defaultCodexRoots = [path.join(os.homedir(), '.codex', 'sessions')];
  const codexRoots = options?.codexSessionRoots ?? defaultCodexRoots;
  const codexChildThreads = new Map<string, string>();
  for (const node of nodes) {
    if (node.agentId !== 'codex') continue;
    const roleHint =
      (typeof node.meta?.subagentRole === 'string' && node.meta.subagentRole.trim()) ||
      node.title.replace(/^Codex Subagent:\s*/i, '').trim() ||
      'Codex Subagent';
    const metaIds = Array.isArray(node.meta?.receiverThreadIds)
      ? (node.meta.receiverThreadIds as unknown[]).filter((x): x is string => typeof x === 'string')
      : [];
    for (const tid of metaIds) {
      if (SAFE_ID_REGEX.test(tid) && !codexChildThreads.has(tid)) {
        codexChildThreads.set(tid, roleHint);
      }
    }
    if (node.content.includes('receiverThreadIds') || node.content.includes('agentsStates')) {
      try {
        const parsed = JSON.parse(node.content) as {
          role?: string;
          receiverThreadIds?: unknown;
          agentsStates?: unknown;
        };
        const rName = (typeof parsed.role === 'string' && parsed.role.trim()) || roleHint;
        if (Array.isArray(parsed.receiverThreadIds)) {
          for (const tid of parsed.receiverThreadIds) {
            if (typeof tid === 'string' && SAFE_ID_REGEX.test(tid) && !codexChildThreads.has(tid)) {
              codexChildThreads.set(tid, rName);
            }
          }
        }
        if (
          parsed.agentsStates &&
          typeof parsed.agentsStates === 'object' &&
          !Array.isArray(parsed.agentsStates)
        ) {
          for (const tid of Object.keys(parsed.agentsStates as Record<string, unknown>)) {
            if (SAFE_ID_REGEX.test(tid) && !codexChildThreads.has(tid)) {
              codexChildThreads.set(tid, rName);
            }
          }
        }
      } catch {
        // Ignore non-JSON payload
      }
    }
  }
  for (const [threadId, role] of codexChildThreads.entries()) {
    if (seenConvIds.has(threadId)) continue;
    const rolloutPath = findCodexRolloutFile(threadId, codexRoots);
    if (!rolloutPath) continue;
    try {
      const rawJsonl = fs.readFileSync(rolloutPath, 'utf8');
      seenConvIds.add(threadId);
      traces.push(parseCodexRolloutJsonl(rawJsonl, { threadId, role }));
    } catch {
      // Ignore unreadable rollout file
    }
  }

  // Merge inline nested subagent traces (Claude Code, Pi CLI, DSH, OpenCode ACP)
  for (const inline of extractInlineSubagentTraces(nodes)) {
    if (!seenConvIds.has(inline.conversationId)) {
      seenConvIds.add(inline.conversationId);
      traces.push(inline);
    }
  }

  return traces;
}
