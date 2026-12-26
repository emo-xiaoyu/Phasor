import type { EventNode, Task } from '@phasor/protocol';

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
