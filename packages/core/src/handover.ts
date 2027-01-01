import type {
  EventNode,
  StructuredHandoverEnvelope,
  StructuredHandoverVerdict,
  Task
} from '@phasor/protocol';

export function buildHandoverPrompt(params: {
  task: Task;
  nodes: EventNode[];
  changedFiles: string[];
  note: string;
}): string {
  const recentHighlights = params.nodes
    .filter(
      (n) =>
        n.type === 'prompt' ||
        n.type === 'message' ||
        n.type === 'delegation' ||
        n.type === 'artifact'
    )
    .slice(-8)
    .map((n) => `- [${n.agentId}/${n.type}] ${n.title}: ${n.content.slice(0, 220)}`)
    .join('\n');

  const filesSection =
    params.changedFiles.length > 0
      ? params.changedFiles.map((f) => `- ${f}`).join('\n')
      : '- (No uncommitted file changes detected yet)';

  return [
    `You are taking over an active Phasor task via continuous handover.`,
    ``,
    `## Task`,
    `- Title: ${params.task.title}`,
    `- Description: ${params.task.description || '(none)'}`,
    `- Branch: ${params.task.branchName}`,
    `- Worktree: ${params.task.worktreePath}`,
    ``,
    `## Current Changed Files`,
    filesSection,
    ``,
    `## Recent Execution Trace`,
    recentHighlights || '- (No prior trace)',
    ``,
    `## Handover Instruction`,
    params.note
  ].join('\n');
}

export function buildForkPrompt(params: {
  task: Task;
  ancestorNodes: EventNode[];
  prompt: string;
}): string {
  const trace = params.ancestorNodes
    .filter(
      (n) =>
        n.type === 'prompt' ||
        n.type === 'message' ||
        n.type === 'delegation' ||
        n.type === 'artifact' ||
        n.type === 'approval'
    )
    .slice(-10)
    .map((n) => `- [${n.agentId}/${n.type}] ${n.title}: ${n.content.slice(0, 260)}`)
    .join('\n');

  return [
    `You are branching from an earlier checkpoint of Phasor task "${params.task.title}".`,
    `Worktree: ${params.task.worktreePath} (branch: ${params.task.branchName})`,
    ``,
    `## Branch History (up to fork point)`,
    trace || '- (Root branch)',
    ``,
    `## New Branch Instruction`,
    params.prompt
  ].join('\n');
}

const CONTEXT_NODE_TYPES = new Set<EventNode['type']>([
  'prompt',
  'message',
  'delegation',
  'artifact',
  'handover'
]);

export interface AgentSwitchContextCheck {
  shouldInject: boolean;
  previousAgentId: string | null;
  contextNodes: EventNode[];
  isIncremental: boolean;
}

/**
 * Determine whether a normal user prompt should automatically include prior task
 * context because the user switched agents (or switched to a fresh provider session
 * slot) in the composer without explicitly triggering a Handover run.
 */
export function collectAgentSwitchContextNodes(params: {
  nodes: EventNode[];
  targetAgentId: string;
  hasResumeSession: boolean;
  maxNodes?: number;
}): AgentSwitchContextCheck {
  const maxNodes = params.maxNodes ?? 10;
  const relevant = params.nodes.filter(
    (n) => CONTEXT_NODE_TYPES.has(n.type) && n.content.trim().length > 0
  );
  if (relevant.length === 0) {
    return { shouldInject: false, previousAgentId: null, contextNodes: [], isIncremental: false };
  }

  let lastDialogueNode: EventNode | null = null;
  for (let i = relevant.length - 1; i >= 0; i--) {
    const n = relevant[i];
    if ((n.type === 'message' || n.type === 'prompt') && n.agentId !== 'system') {
      lastDialogueNode = n;
      break;
    }
  }

  const switchedFromOtherAgent =
    lastDialogueNode !== null && lastDialogueNode.agentId !== params.targetAgentId;
  const freshSessionWithHistory = !params.hasResumeSession && relevant.length > 0;

  if (!switchedFromOtherAgent && !freshSessionWithHistory) {
    return { shouldInject: false, previousAgentId: null, contextNodes: [], isIncremental: false };
  }

  let sliceStart = 0;
  let isIncremental = false;
  if (params.hasResumeSession) {
    for (let i = relevant.length - 1; i >= 0; i--) {
      const n = relevant[i];
      if ((n.type === 'message' || n.type === 'prompt') && n.agentId === params.targetAgentId) {
        sliceStart = i + 1;
        isIncremental = true;
        break;
      }
    }
  }

  const contextNodes = relevant.slice(sliceStart).slice(-maxNodes);
  if (contextNodes.length === 0) {
    return { shouldInject: false, previousAgentId: null, contextNodes: [], isIncremental };
  }

  return {
    shouldInject: true,
    previousAgentId: lastDialogueNode?.agentId ?? null,
    contextNodes,
    isIncremental
  };
}

export function buildAgentSwitchContextPrompt(params: {
  task: Task;
  contextNodes: EventNode[];
  changedFiles: string[];
  previousAgentId: string | null;
  isIncremental: boolean;
  userPrompt: string;
}): string {
  const trace = params.contextNodes
    .map((n) => {
      const snippet = n.content.replace(/\s+/g, ' ').trim().slice(0, 320);
      return `- [${n.agentId}/${n.type}] ${n.title}: ${snippet}`;
    })
    .join('\n');

  const filesSection =
    params.changedFiles.length > 0
      ? params.changedFiles
          .slice(0, 30)
          .map((f) => `- ${f}`)
          .join('\n')
      : '- (No uncommitted file changes detected)';

  const intro = params.isIncremental
    ? `You are resuming this Phasor task after another agent (${params.previousAgentId ?? 'another agent'}) worked on it in the meantime. Here is the delta since your last turn:`
    : `You are continuing an existing Phasor task after the user switched to you from ${params.previousAgentId ?? 'a previous session'}. Here is the prior context so you can continue seamlessly:`;

  return [
    `[Cross-Agent Context Sync]`,
    intro,
    ``,
    `## Task`,
    `- Title: ${params.task.title}`,
    `- Description: ${params.task.description || '(none)'}`,
    `- Branch: ${params.task.branchName}`,
    `- Worktree: ${params.task.worktreePath}`,
    ``,
    `## Current Changed Files`,
    filesSection,
    ``,
    `## Recent Task Trajectory`,
    trace,
    ``,
    `## User Request`,
    params.userPrompt
  ].join('\n');
}

const INLINE_HANDOVER_BLOCK_RE = /<phasor-handover>\s*([\s\S]*?)\s*<\/phasor-handover>/gi;

function sanitizeShortList(raw: unknown, maxItems = 10, maxItemChars = 280): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const cleaned = item.replace(/\s+/g, ' ').trim();
    if (!cleaned) continue;
    const clipped =
      cleaned.length > maxItemChars ? `${cleaned.slice(0, maxItemChars - 1).trimEnd()}…` : cleaned;
    const key = clipped.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clipped);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function normalizeStructuredHandoverEnvelope(
  raw: Record<string, unknown> | Partial<StructuredHandoverEnvelope> | null | undefined
): StructuredHandoverEnvelope | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const summary =
    typeof rec.summary === 'string' ? rec.summary.trim().slice(0, 4000) : '';
  const conclusions = sanitizeShortList(rec.conclusions, 10, 320);
  const touchedFiles = sanitizeShortList(rec.touchedFiles, 20, 200);
  const risks = sanitizeShortList(rec.risks, 8, 280);
  const verification =
    typeof rec.verification === 'string' && rec.verification.trim()
      ? rec.verification.trim().slice(0, 600)
      : null;
  const rawVerdict = typeof rec.verdict === 'string' ? rec.verdict.trim().toLowerCase() : '';
  const verdict: StructuredHandoverVerdict | null =
    rawVerdict === 'pass' || rawVerdict === 'revise' || rawVerdict === 'info'
      ? rawVerdict
      : null;

  if (
    !summary &&
    conclusions.length === 0 &&
    touchedFiles.length === 0 &&
    risks.length === 0 &&
    !verification &&
    !verdict
  ) {
    return null;
  }

  return {
    summary,
    conclusions,
    touchedFiles,
    risks,
    verification,
    verdict
  };
}

/**
 * Extracts optional `<phasor-handover>{...}</phasor-handover>` JSON blocks from an agent reply,
 * returning both the normalized structured envelope and clean prose with raw XML tags removed.
 */
export function extractInlineHandoverEnvelope(text: string): {
  envelope: StructuredHandoverEnvelope | null;
  cleanText: string;
} {
  if (!text?.includes('<phasor-handover>')) {
    return { envelope: null, cleanText: text ?? '' };
  }

  let parsedEnvelope: StructuredHandoverEnvelope | null = null;
  const stripped = text.replace(INLINE_HANDOVER_BLOCK_RE, (_full, inner: string) => {
    const jsonCandidate = inner
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
    try {
      const obj = JSON.parse(jsonCandidate) as Record<string, unknown>;
      const normalized = normalizeStructuredHandoverEnvelope(obj);
      if (normalized) {
        parsedEnvelope = normalized;
      }
    } catch {
      // Leave invalid block stripped if malformed
    }
    return '';
  });

  return {
    envelope: parsedEnvelope,
    cleanText: stripped.replace(/\n{3,}/g, '\n\n').trim()
  };
}

/**
 * Formats a `StructuredHandoverEnvelope` into a deterministic, high-signal Markdown block for
 * downstream pipeline/DAG/loop steps and coordinator synthesis.
 */
export function formatStructuredHandoverEnvelope(
  envelope: StructuredHandoverEnvelope,
  opts?: { proseDetail?: string; maxChars?: number }
): string {
  const maxChars = Math.max(800, opts?.maxChars ?? 16_000);
  const lines: string[] = ['[结构化交接信封 (Structured Handover)]'];

  if (envelope.verdict) {
    lines.push(`- 判定 (Verdict): **${envelope.verdict.toUpperCase()}**`);
  }
  if (envelope.summary) {
    lines.push(`- 核心摘要: ${envelope.summary}`);
  }
  if (envelope.conclusions.length > 0) {
    lines.push(
      `- 关键结论:\n${envelope.conclusions.map((c, idx) => `  ${idx + 1}. ${c}`).join('\n')}`
    );
  }
  if (envelope.touchedFiles.length > 0) {
    lines.push(`- 涉及文件与位置: ${envelope.touchedFiles.map((f) => `\`${f}\``).join(', ')}`);
  }
  if (envelope.verification) {
    lines.push(`- 验证情况: ${envelope.verification}`);
  }
  if (envelope.risks.length > 0) {
    lines.push(`- 风险与待跟进:\n${envelope.risks.map((r) => `  - ${r}`).join('\n')}`);
  }

  const extraProse = opts?.proseDetail?.trim() ?? '';
  if (extraProse && extraProse !== envelope.summary) {
    const remainingBudget = Math.max(0, maxChars - lines.join('\n').length - 40);
    if (remainingBudget >= 160) {
      const clippedProse =
        extraProse.length > remainingBudget
          ? `${extraProse.slice(0, remainingBudget - 1).trimEnd()}…`
          : extraProse;
      lines.push(`\n${clippedProse}`);
    }
  }

  if (envelope.verdict === 'pass' || envelope.verdict === 'revise') {
    lines.push(`\nVERDICT: ${envelope.verdict.toUpperCase()}`);
  }

  const full = lines.join('\n');
  return full.length <= maxChars ? full : `${full.slice(0, maxChars - 1).trimEnd()}…`;
}
