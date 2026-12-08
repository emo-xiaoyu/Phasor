import type { EventNode } from '@phasor/protocol';

export interface SubagentWorkerState {
  id: string;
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

  for (const node of nodes) {
    if (node.type !== 'tool_call' && node.type !== 'tool_result') continue;
    const parsed = tryParseJson(node.content);
    const toolName = String(
      node.meta?.toolName ?? parsed?.tool_name ?? parsed?.name ?? node.title
    ).toLowerCase();
    const stepType = String(node.meta?.stepType ?? parsed?.step_type ?? '').toLowerCase();
    const tsMs = new Date(node.createdAt).getTime() || Date.now();

    const isSubagentLaunch =
      /^(invoke_subagent|delegate_task|browser_subagent|subagent|agent|task|spawn_agent|dispatch_agent|phasor_spawn_worker)$/i.test(
        toolName.trim()
      ) ||
      /invoke_subagent|delegate_task|spawn_agent|dispatch_agent|phasor_spawn_worker/.test(toolName) ||
      stepType === 'subagent';

    if (isSubagentLaunch) {
      const subInfo =
        (node.meta?.subagentInfo as { subagents?: Array<Record<string, unknown>> } | undefined) ??
        (parsed?.subagent_info as { subagents?: Array<Record<string, unknown>> } | undefined);

      // Avoid double-counting tool_result acknowledgements that don't carry new subagentInfo
      if (node.type === 'tool_result' && (!subInfo?.subagents || subInfo.subagents.length === 0)) {
        continue;
      }

      const callId = String(node.meta?.toolCallId ?? parsed?.tool_call_id ?? '').trim();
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
          workers.push({
            id: `${baseKey}-${idx}`,
            role,
            typeName,
            prompt,
            status: runIsFinished ? 'completed' : 'running',
            startedAtMs: tsMs
          });
        });
      } else {
        const params =
          (parsed?.parameters as Record<string, unknown> | undefined) ??
          (parsed?.input as Record<string, unknown> | undefined) ??
          parsed ??
          {};
        const role = String(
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
        const typeName = String(
          params.TypeName ?? params.type_name ?? params.subagent_type ?? params.agentId ?? ''
        ).trim();
        const prompt = String(
          params.Prompt ?? params.prompt ?? params.initial_prompt ?? params.brief ?? ''
        ).trim();
        // Skip empty acknowledgement tool_calls that have no role or prompt
        if (!role && !prompt) continue;
        workers.push({
          id: baseKey,
          role: role || typeName || 'Subagent',
          typeName,
          prompt,
          status: runIsFinished ? 'completed' : 'running',
          startedAtMs: tsMs
        });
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

/**
 * Returns a concise human-readable preview of what a task/agent is currently doing
 * based on its latest EventNode.
 */
export function summarizeLatestAgentActivity(nodes: EventNode[], isZh: boolean): string {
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
    if (n.type === 'status' && n.title.trim()) {
      return n.title.trim().slice(0, 72);
    }
  }
  return isZh ? '等待输出...' : 'Waiting for output...';
}
