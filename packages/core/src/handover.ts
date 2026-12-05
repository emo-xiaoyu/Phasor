import type { EventNode, Task } from '@phasor/protocol';

export function buildHandoverPrompt(params: {
  task: Task;
  nodes: EventNode[];
  changedFiles: string[];
  note: string;
}): string {
  const recentHighlights = params.nodes
    .filter((n) => n.type === 'prompt' || n.type === 'message' || n.type === 'delegation' || n.type === 'artifact')
    .slice(-8)
    .map((n) => `- [${n.agentId}/${n.type}] ${n.title}: ${n.content.slice(0, 220)}`)
    .join('\n');

  const filesSection = params.changedFiles.length > 0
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
    .filter((n) => n.type === 'prompt' || n.type === 'message' || n.type === 'delegation' || n.type === 'artifact' || n.type === 'approval')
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
