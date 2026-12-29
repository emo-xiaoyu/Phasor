import {
  classifyAgentError,
  type EventNode,
  type Run,
  type SubagentTraceStep,
  type Task
} from '@phasor/protocol';

export interface SubagentWorkerState {
  id: string;
  callId?: string;
  threadIds?: string[];
  role: string;
  typeName: string;
  prompt: string;
  status: 'running' | 'completed';
  startedAtMs: number;
  finishedAtMs?: number;
  resultPreview?: string;
}

function tryParseJson(content: string): Record<string, unknown> | null {
  try {
    const trimmed = content.trim();
    if (trimmed.startsWith('{')) {
      return JSON.parse(trimmed) as Record<string, unknown>;
    }
  } catch {
    // Ignore non-JSON payloads
  }
  return null;
}

/**
 * Extracts all subagent workers launched within a run's EventNode list,
 * tracking each worker's running/completed lifecycle and deduplicating
 * matching tool_call / tool_result pairs.
 */
export function extractSubagentWorkers(
  nodes: EventNode[],
  runIsFinished = false
): SubagentWorkerState[] {
  const workers: SubagentWorkerState[] = [];
  const seenKeys = new Set<string>();
  const workersByCallId = new Map<string, SubagentWorkerState[]>();
  const registerWorkerCallId = (id: string, worker: SubagentWorkerState) => {
    if (!id) return;
    const list = workersByCallId.get(id);
    if (list) list.push(worker);
    else workersByCallId.set(id, [worker]);
  };

  for (const node of nodes) {
    if (node.type !== 'tool_call' && node.type !== 'tool_result') continue;
    // Skip nested child events emitted inside a subagent
    if (node.meta?.parentToolUseId) continue;

    const parsed = tryParseJson(node.content);
    const toolName = String(
      node.meta?.toolName ?? parsed?.tool_name ?? parsed?.name ?? node.title
    ).toLowerCase();
    const stepType = String(node.meta?.stepType ?? parsed?.step_type ?? '').toLowerCase();
    const tsMs = new Date(node.createdAt).getTime() || Date.now();
    const callId = String(node.meta?.toolCallId ?? parsed?.tool_call_id ?? '').trim();

    // Update completion state when a matching tool_result arrives (Pi, DSH, Claude, Codex, OpenCode).
    // Skip async launch acknowledgements that only return `{ conversationId }` (Antigravity background subagents).
    if (node.type === 'tool_result' && callId && workersByCallId.has(callId)) {
      const targets = workersByCallId.get(callId)!;
      const isAsyncLaunchAck = Boolean(
        parsed &&
          typeof (parsed.conversationId ?? parsed.conversation_id) === 'string' &&
          !parsed.output &&
          !parsed.summary &&
          !parsed.status
      );
      if (!isAsyncLaunchAck) {
        const metaIds = Array.isArray(node.meta?.receiverThreadIds)
          ? (node.meta.receiverThreadIds as unknown[]).filter(
              (x): x is string => typeof x === 'string'
            )
          : [];
        const rawOut = node.content.trim();
        const preview = rawOut
          ? parsed
            ? String(parsed.output ?? parsed.summary ?? parsed.status ?? '')
                .trim()
                .slice(0, 240)
            : rawOut.slice(0, 240)
          : '';
        for (const target of targets) {
          target.status = 'completed';
          target.finishedAtMs = tsMs;
          if (metaIds.length > 0) {
            target.threadIds = [...new Set([...(target.threadIds ?? []), ...metaIds])];
          }
          if (preview && !target.resultPreview) {
            target.resultPreview = preview;
          }
        }
      }
      continue;
    }

    const unwrappedToolName = String(
      parsed?.tool_name ?? parsed?.toolName ?? parsed?.ToolName ?? ''
    ).toLowerCase();
    const isPhasorOrchestrationTool =
      /phasor_spawn_worker|phasor_spawn_subtopic|phasor_delegate_agents|subagent_supervisor|manage_subagents/i.test(
        `${toolName} ${unwrappedToolName}`
      );
    if (isPhasorOrchestrationTool) continue;

    const isSubagentLaunch =
      /^(invoke_subagent|delegate_task|browser_subagent|subagent|agent|task|spawn_agent|dispatch_agent)$/i.test(
        toolName.trim()
      ) ||
      /invoke_subagent|delegate_task|spawn_agent|dispatch_agent/.test(toolName) ||
      stepType === 'subagent';

    if (isSubagentLaunch) {
      const subInfo =
        (node.meta?.subagentInfo as { subagents?: Array<Record<string, unknown>> } | undefined) ??
        (parsed?.subagent_info as { subagents?: Array<Record<string, unknown>> } | undefined);

      // Avoid double-counting tool_result acknowledgements that don't carry new subagentInfo
      if (node.type === 'tool_result' && (!subInfo?.subagents || subInfo.subagents.length === 0)) {
        continue;
      }

      const stepIdx = node.meta?.stepIndex ?? parsed?.step_index;
      const baseKey = callId
        ? `call:${callId}`
        : stepIdx !== undefined
          ? `step:${stepIdx}`
          : `node:${node.id}`;

      if (seenKeys.has(baseKey)) continue;
      seenKeys.add(baseKey);

      if (Array.isArray(subInfo?.subagents) && subInfo.subagents.length > 0) {
        subInfo.subagents.forEach((sa, idx) => {
          const role = String(sa.role ?? sa.type_name ?? 'Subagent').trim() || 'Subagent';
          const typeName = String(sa.type_name ?? '').trim();
          const prompt = String(sa.initial_prompt ?? '').trim();
          const worker: SubagentWorkerState = {
            id: `${baseKey}-${idx}`,
            callId: callId || undefined,
            role,
            typeName,
            prompt,
            status: runIsFinished ? 'completed' : 'running',
            startedAtMs: tsMs
          };
          workers.push(worker);
          registerWorkerCallId(callId, worker);
        });
      } else {
        const params =
          (parsed?.parameters as Record<string, unknown> | undefined) ??
          (parsed?.input as Record<string, unknown> | undefined) ??
          parsed ??
          {};
        const batchTasks = Array.isArray(params.tasks)
          ? (params.tasks as Array<Record<string, unknown>>).filter(
              (item): item is Record<string, unknown> => Boolean(item && typeof item === 'object')
            )
          : [];
        if (batchTasks.length > 1) {
          const parentAgent = String(params.agent ?? params.subagent_type ?? '').trim();
          batchTasks.forEach((item, idx) => {
            const itemRole = String(
              item.name ??
                item.id ??
                item.role ??
                item.description ??
                item.title ??
                `Subagent ${idx + 1}`
            ).trim();
            const itemType = String(item.agent ?? item.type_name ?? parentAgent).trim();
            const itemPrompt = String(
              item.task ??
                item.assignment ??
                item.prompt ??
                item.initial_prompt ??
                item.description ??
                ''
            ).trim();
            const worker: SubagentWorkerState = {
              id: `${baseKey}-task-${idx}`,
              callId: callId || undefined,
              role: itemRole || itemType || `Subagent ${idx + 1}`,
              typeName: itemType,
              prompt: itemPrompt,
              status: runIsFinished ? 'completed' : 'running',
              startedAtMs: tsMs
            };
            workers.push(worker);
            registerWorkerCallId(callId, worker);
          });
          continue;
        }
        const metaRole =
          typeof node.meta?.subagentRole === 'string' ? node.meta.subagentRole.trim() : '';
        const metaType =
          typeof node.meta?.subagentType === 'string' ? node.meta.subagentType.trim() : '';
        const role =
          metaRole ||
          String(
            params.Role ??
              params.role ??
              params.description ??
              params.title ??
              params.name ??
              params.TypeName ??
              params.type_name ??
              params.subagent_type ??
              ''
          ).trim();
        const typeName =
          metaType ||
          String(
            params.TypeName ?? params.type_name ?? params.subagent_type ?? params.agentId ?? ''
          ).trim();
        const prompt = String(
          params.Prompt ?? params.prompt ?? params.initial_prompt ?? params.brief ?? ''
        ).trim();
        const threadIds = [
          ...(Array.isArray(node.meta?.receiverThreadIds)
            ? (node.meta.receiverThreadIds as unknown[]).filter(
                (x): x is string => typeof x === 'string'
              )
            : []),
          ...(typeof node.meta?.childSessionId === 'string' ? [node.meta.childSessionId] : [])
        ];
        // Skip empty acknowledgement tool_calls that have no role, prompt, or child ID
        if (!role && !prompt && threadIds.length === 0) continue;
        const worker: SubagentWorkerState = {
          id: baseKey,
          callId: callId || undefined,
          threadIds: threadIds.length > 0 ? threadIds : undefined,
          role: role || typeName || 'Subagent',
          typeName,
          prompt,
          status: runIsFinished ? 'completed' : 'running',
          startedAtMs: tsMs
        };
        workers.push(worker);
        registerWorkerCallId(callId, worker);
      }
      continue;
    }

    // Wakeup / completion report from a background subagent
    if (toolName.includes('system_message') || stepType === 'system_message') {
      const runningWorker = workers.find((w) => w.status === 'running');
      if (runningWorker) {
        runningWorker.status = 'completed';
        runningWorker.finishedAtMs = tsMs;
        const rawSummary = node.content.trim();
        if (rawSummary && !rawSummary.startsWith('{')) {
          runningWorker.resultPreview = rawSummary.slice(0, 240);
        }
      }
    }
  }

  return workers;
}

export interface LatestAgentActivityOptions {
  latestRun?: Pick<Run, 'status' | 'errorMessage'> | null;
  taskStatus?: Task['status'];
  hydrated?: boolean;
}

function summarizeErrorActivity(title: string, content: string, isZh: boolean): string {
  const combined = `${title} ${content}`.trim();
  const category = classifyAgentError(combined);
  if (category === 'rate_limited') {
    return isZh ? '触发速率限制（Rate limited）' : 'Rate limited (quota / 429)';
  }
  if (category === 'auth_expired') {
    return isZh ? '认证已失效，请重新登录' : 'Authentication expired';
  }
  if (category === 'context_overflow') {
    return isZh ? '上下文超长，建议执行 /compact' : 'Context window exceeded';
  }
  if (category === 'model_unavailable') {
    return isZh ? '当前模型不可用' : 'Model unavailable';
  }
  const firstLine = (content.trim().split(/\r?\n/)[0] || title.trim()).slice(0, 72);
  if (!firstLine) {
    return isZh ? '执行异常' : 'Execution failed';
  }
  return isZh ? `异常：${firstLine}` : `Error: ${firstLine}`;
}

/**
 * Returns a concise human-readable preview of what a task/agent is currently doing
 * based on its latest EventNode and run/task state.
 */
export function summarizeLatestAgentActivity(
  nodes: EventNode[],
  isZh: boolean,
  options?: LatestAgentActivityOptions
): string {
  for (let i = nodes.length - 1; i >= 0; i -= 1) {
    const n = nodes[i];
    if (n.type === 'tool_call') {
      const toolName = String(n.meta?.toolName ?? n.title ?? 'tool').trim();
      return isZh ? `正在调用 ${toolName}` : `Running ${toolName}`;
    }
    if (n.type === 'thought' && n.content.trim()) {
      const firstLine = n.content.trim().split(/\r?\n/)[0].slice(0, 68);
      return isZh ? `思考：${firstLine}` : `Thinking: ${firstLine}`;
    }
    if (n.type === 'message' && n.content.trim()) {
      return n.content.trim().split(/\r?\n/)[0].slice(0, 72);
    }
    if (n.type === 'error') {
      if (n.meta?.aborted === true || /cancelled/i.test(n.title)) {
        return isZh ? '已取消执行' : 'Run cancelled';
      }
      return summarizeErrorActivity(n.title, n.content, isZh);
    }
    if (n.type === 'status' && n.title.trim()) {
      return n.title.trim().slice(0, 72);
    }
  }
  const latestRun = options?.latestRun;
  if (latestRun?.status === 'rate_limited') {
    return summarizeErrorActivity('Rate Limited', latestRun.errorMessage ?? 'rate_limited', isZh);
  }
  if (latestRun?.status === 'failed') {
    return summarizeErrorActivity('Run Error', latestRun.errorMessage ?? '', isZh);
  }
  if (latestRun?.status === 'cancelled') {
    return isZh ? '已取消执行' : 'Run cancelled';
  }
  if (options?.hydrated === false) {
    return isZh ? '加载中...' : 'Loading...';
  }
  if (options?.taskStatus === 'failed') {
    return isZh ? '执行异常' : 'Execution failed';
  }
  if (options?.taskStatus === 'todo' || options?.taskStatus === 'planning') {
    return isZh ? '待开始' : 'Pending';
  }
  return isZh ? '等待输出...' : 'Waiting for output...';
}

export interface SubagentStepSummary {
  thought: number;
  read: number;
  edit: number;
  command: number;
}

/**
 * Aggregates step counts across the four primary telemetry buckets for the
 * Segmented Mission Console footer.
 */
export function summarizeSubagentSteps(steps: SubagentTraceStep[]): SubagentStepSummary {
  let thought = 0;
  let read = 0;
  let edit = 0;
  let command = 0;
  for (const s of steps) {
    if (s.kind === 'thought') thought += 1;
    else if (s.kind === 'read' || s.kind === 'search') read += 1;
    else if (s.kind === 'edit') edit += 1;
    else if (s.kind === 'command' || s.kind === 'tool') command += 1;
  }
  return { thought, read, edit, command };
}

/**
 * Resolves which subagent pill should be focused in the mission console:
 * preserves the user's manually pinned worker when valid, otherwise follows
 * the active running worker during live turns and falls back cleanly.
 */
export function resolveSubagentConsoleSelection(
  workers: SubagentWorkerState[],
  currentSelectedId: string | null,
  isTurnActive: boolean,
  userPinned: boolean
): string | null {
  if (workers.length === 0) return null;
  const currentExists = Boolean(
    currentSelectedId && workers.some((w) => w.id === currentSelectedId)
  );
  if (userPinned && currentExists) {
    return currentSelectedId;
  }
  if (isTurnActive) {
    const runningWorkers = workers.filter((w) => w.status === 'running');
    if (runningWorkers.length > 0) {
      if (currentSelectedId && runningWorkers.some((w) => w.id === currentSelectedId)) {
        return currentSelectedId;
      }
      return runningWorkers[runningWorkers.length - 1].id;
    }
  }
  if (currentExists) return currentSelectedId;
  return workers[0].id;
}
