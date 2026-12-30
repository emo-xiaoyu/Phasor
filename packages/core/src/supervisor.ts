import type {
  AgentId,
  SupervisorItemStatus,
  SupervisorPlanItem,
  SupervisorState,
  SupervisorWakeMode,
  WorktreeMode
} from '@phasor/protocol';

export interface SupervisorProgressSummary {
  total: number;
  completed: number;
  merged: number;
  active: number;
  reviewing: number;
  revising: number;
  pending: number;
  ready: number;
  failed: number;
  allDone: boolean;
}

export interface UpsertSupervisorPlanItemInput {
  id: string;
  title: string;
  description?: string;
  agentId?: AgentId | null;
  worktreeMode?: WorktreeMode;
  dependsOn?: string[];
  status?: SupervisorItemStatus;
  maxRevisions?: number;
  lastReviewNote?: string | null;
}

export function isTerminalSupervisorItemStatus(status: SupervisorItemStatus): boolean {
  return status === 'merged' || status === 'completed' || status === 'skipped';
}

export function createDefaultSupervisorState(opts?: {
  enabled?: boolean;
  goal?: string;
  maxCycles?: number;
  maxRevisionsPerItem?: number;
  wakeMode?: SupervisorWakeMode;
  now?: string;
}): SupervisorState {
  const now = opts?.now ?? new Date().toISOString();
  const enabled = opts?.enabled ?? true;
  return {
    enabled,
    status: enabled ? 'running' : 'idle',
    goal: opts?.goal?.trim() ?? '',
    cycleCount: 0,
    maxCycles: Math.max(1, Math.min(50, opts?.maxCycles ?? 12)),
    maxRevisionsPerItem: Math.max(0, Math.min(10, opts?.maxRevisionsPerItem ?? 3)),
    wakeMode: opts?.wakeMode ?? 'batch',
    trackedWorkerIds: [],
    pendingReportWorkerIds: [],
    haltReason: null,
    items: [],
    updatedAt: now
  };
}

export function normalizeSupervisorItemId(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned || `step-${Date.now().toString(36)}`;
}

export function getReadySupervisorItems(state: SupervisorState): SupervisorPlanItem[] {
  const statusById = new Map<string, SupervisorItemStatus>();
  for (const item of state.items) {
    statusById.set(item.id, item.status);
  }
  return state.items.filter((item) => {
    if (item.status !== 'pending') return false;
    return item.dependsOn.every((depId) => {
      const depStatus = statusById.get(depId);
      return depStatus !== undefined && isTerminalSupervisorItemStatus(depStatus);
    });
  });
}

export function getSupervisorProgress(state: SupervisorState): SupervisorProgressSummary {
  let completed = 0;
  let merged = 0;
  let active = 0;
  let reviewing = 0;
  let revising = 0;
  let pending = 0;
  let failed = 0;

  for (const item of state.items) {
    if (item.status === 'merged') {
      merged += 1;
      completed += 1;
    } else if (item.status === 'completed' || item.status === 'skipped') {
      completed += 1;
    } else if (item.status === 'dispatched') {
      active += 1;
    } else if (item.status === 'reviewing') {
      reviewing += 1;
    } else if (item.status === 'revising') {
      revising += 1;
      active += 1;
    } else if (item.status === 'pending') {
      pending += 1;
    } else if (item.status === 'failed') {
      failed += 1;
    }
  }

  const ready = getReadySupervisorItems(state).length;
  const total = state.items.length;
  const allDone = total > 0 && completed === total;

  return {
    total,
    completed,
    merged,
    active,
    reviewing,
    revising,
    pending,
    ready,
    failed,
    allDone
  };
}

export function upsertSupervisorPlanItems(
  state: SupervisorState,
  incoming: ReadonlyArray<UpsertSupervisorPlanItemInput>,
  opts?: { replaceAll?: boolean; now?: string }
): SupervisorState {
  const now = opts?.now ?? new Date().toISOString();
  const existingById = new Map<string, SupervisorPlanItem>();
  for (const item of state.items) {
    existingById.set(item.id, item);
  }

  const nextItems: SupervisorPlanItem[] = opts?.replaceAll ? [] : [...state.items];
  const indexById = new Map<string, number>();
  for (let idx = 0; idx < nextItems.length; idx += 1) {
    indexById.set(nextItems[idx].id, idx);
  }

  for (const raw of incoming) {
    const id = normalizeSupervisorItemId(raw.id);
    const prev = existingById.get(id);
    const mergedItem: SupervisorPlanItem = {
      id,
      title: raw.title.trim() || prev?.title || id,
      description: raw.description !== undefined ? raw.description.trim() : (prev?.description ?? ''),
      agentId: raw.agentId !== undefined ? raw.agentId : (prev?.agentId ?? null),
      worktreeMode: raw.worktreeMode ?? prev?.worktreeMode ?? 'isolated',
      dependsOn:
        raw.dependsOn !== undefined
          ? Array.from(new Set(raw.dependsOn.map((d) => normalizeSupervisorItemId(d)).filter((d) => d !== id)))
          : (prev?.dependsOn ?? []),
      status: raw.status ?? prev?.status ?? 'pending',
      workerTaskId: prev?.workerTaskId ?? null,
      revisionCount: prev?.revisionCount ?? 0,
      maxRevisions: raw.maxRevisions ?? prev?.maxRevisions ?? state.maxRevisionsPerItem,
      lastReviewNote: raw.lastReviewNote !== undefined ? raw.lastReviewNote : (prev?.lastReviewNote ?? null),
      updatedAt: now
    };

    const existingIdx = indexById.get(id);
    if (existingIdx !== undefined) {
      nextItems[existingIdx] = mergedItem;
    } else {
      indexById.set(id, nextItems.length);
      nextItems.push(mergedItem);
    }
  }

  const nextState: SupervisorState = {
    ...state,
    items: nextItems,
    updatedAt: now
  };
  const progress = getSupervisorProgress(nextState);
  if (progress.allDone && nextState.status === 'running') {
    nextState.status = 'completed';
  } else if (!progress.allDone && nextState.status === 'completed') {
    nextState.status = nextState.enabled ? 'running' : 'idle';
  }
  return nextState;
}

export function formatSupervisorBoardSummary(state: SupervisorState): string {
  const progress = getSupervisorProgress(state);
  const readyIds = new Set(getReadySupervisorItems(state).map((item) => item.id));
  const lines: string[] = [
    `[Supervisor Task Board — ${progress.completed}/${progress.total} done | Cycle ${state.cycleCount}/${state.maxCycles} | Status: ${state.status}]`
  ];
  if (state.goal.trim()) {
    lines.push(`Goal: ${state.goal.trim()}`);
  }
  if (state.items.length === 0) {
    lines.push('- (No plan items registered yet — call `phasor_supervisor_plan` to register your subtask DAG first.)');
  } else {
    for (const item of state.items) {
      const readyTag = readyIds.has(item.id) ? ' · READY' : '';
      const depTag =
        item.dependsOn.length > 0 ? ` (dependsOn: ${item.dependsOn.join(', ')})` : '';
      const revTag = item.revisionCount > 0 ? ` [rev ${item.revisionCount}/${item.maxRevisions}]` : '';
      const workerTag = item.workerTaskId ? ` [worker: ${item.workerTaskId}]` : '';
      lines.push(
        `- [${item.status}${readyTag}] \`${item.id}\`: ${item.title}${depTag}${revTag}${workerTag}`
      );
    }
  }
  return lines.join('\n');
}

export function buildSupervisorCoordinatorHint(state: SupervisorState): string {
  const board = formatSupervisorBoardSummary(state);
  return `[Phasor Autonomous Supervisor Mode]
Autonomous Supervisor Mode is ACTIVE on this task. You are the autonomous engineering coordinator responsible for breaking down the goal, dispatching sub-topic workers, inspecting their real code diffs, requesting revisions if anything fails inspection, merging verified branches, and continuing wave-by-wave until ALL planned tasks are complete.

Autonomous Supervisor Loop Rules:
1. **Plan First (\`phasor_supervisor_plan\`)**: Break multi-part work into concrete, verifiable DAG items with short \`id\`s, \`title\`, \`dependsOn\`, and \`worktreeMode: "isolated"\` (preferred for parallel code edits).
2. **Dispatch Ready Waves (\`phasor_spawn_worker\`)**: You have FULL authority to call \`phasor_spawn_worker\` with \`planItemId: "<item-id>"\` and \`worktreeMode: "isolated"\` (or \`"shared_parent"\` for read-only/sequential tasks) WITHOUT waiting for the user to manually ask for sub-topics. After dispatching the current ready batch, briefly inform the user and **END YOUR TURN immediately** — never poll or sleep; Phasor will wake you automatically when the batch finishes.
3. **Inspect Real Diffs (\`phasor_get_worker_diff\`)**: When woken up after worker(s) complete, ALWAYS inspect the real code diff & changed files using \`phasor_get_worker_diff({ workerTaskId })\` (and run verification commands if needed) before accepting a worker's claim.
4. **Revise or Merge**:
   - **If bugs, missing requirements, or test failures remain**: Call \`phasor_revise_worker({ workerTaskId, feedback: "..." })\` to send concrete fix instructions back to that exact worker sub-topic (respecting \`maxRevisions\`). Phasor automatically re-hooks auto-reporting and will wake you again when the rework finishes.
   - **If verified clean**: Call \`phasor_merge_worker({ workerTaskId, archiveWorker: true })\` to merge its isolated Git branch into the parent branch and mark the plan item \`merged\`.
5. **Continue Until Done**: After reviewing/merging finished workers, check the Supervisor Task Board for newly \`READY\` items. Dispatch the next wave immediately and end your turn. Only write the final delivery report once ALL items are terminal (or if the cycle/revision circuit-breaker halts execution, in which case summarize blockers or ask the user via \`phasor_ask_user\`).

${board}`;
}

export interface SupervisorWorkerWakeDigest {
  workerTaskId: string;
  planItemId: string | null;
  title: string;
  agentId: string;
  status: string;
  worktreeMode: WorktreeMode;
  branchName: string;
  parentBranch: string;
  changedFiles: string[];
  revisionCount: number;
  maxRevisions: number;
  report: string;
}

export function buildSupervisorIncrementalWakePrompt(opts: {
  parentTitle: string;
  state: SupervisorState;
  justFinishedWorkers: ReadonlyArray<SupervisorWorkerWakeDigest>;
  haltedByBudget?: boolean;
}): string {
  const sections: string[] = [];
  const header = opts.haltedByBudget
    ? `[Autonomous Supervisor — Cycle Budget Reached (${opts.state.cycleCount}/${opts.state.maxCycles})]`
    : `[Autonomous Supervisor Wake — Cycle ${opts.state.cycleCount}/${opts.state.maxCycles}]`;
  sections.push(header);

  if (opts.justFinishedWorkers.length > 0) {
    const workerBlocks = opts.justFinishedWorkers.map((w) => {
      const filesLine =
        w.changedFiles.length > 0
          ? `Changed files (${w.changedFiles.length}): ${w.changedFiles.slice(0, 12).join(', ')}`
          : 'Changed files: (none detected in working tree — use phasor_get_worker_diff to inspect committed branch diff)';
      const branchLine =
        w.worktreeMode === 'isolated' && w.branchName
          ? `Isolated branch: ${w.branchName} -> parent: ${w.parentBranch}`
          : 'Shared parent workspace';
      const planLine = w.planItemId ? ` | planItemId: ${w.planItemId}` : '';
      const revLine = w.revisionCount > 0 ? ` | revision: ${w.revisionCount}/${w.maxRevisions}` : '';
      return [
        `### Worker Completed: ${w.title} (workerTaskId: ${w.workerTaskId}, agent: ${w.agentId}, status: ${w.status}${planLine}${revLine})`,
        `${branchLine} | ${filesLine}`,
        w.report
      ].join('\n');
    });
    sections.push(`## Newly Settled Workers (Incremental Batch)\n\n${workerBlocks.join('\n\n')}`);
  }

  sections.push(formatSupervisorBoardSummary(opts.state));

  const progress = getSupervisorProgress(opts.state);
  if (opts.haltedByBudget) {
    sections.push(
      `## Required Action (Budget Halt)\nThe autonomous supervisor reached its configured safety cap (${opts.state.maxCycles} cycles). Do NOT spawn new workers. Inspect any remaining reviewing workers if quick, summarize what is merged vs still pending/blocked, and ask the user whether to continue or raise the cycle budget.`
    );
  } else if (progress.allDone && progress.reviewing === 0 && progress.active === 0) {
    sections.push(
      `## Required Action (All Planned Tasks Complete)\nAll ${progress.total} planned tasks are complete. Run any final verification if needed and present a clear, concise final delivery report to the user.`
    );
  } else {
    sections.push(
      `## Required Action (Inspect -> Revise or Merge -> Dispatch Next Wave)\n1. For each newly settled worker above, call \`phasor_get_worker_diff({ workerTaskId })\` to verify the real code changes.\n2. If a worker has bugs, failed checks, or incomplete work, call \`phasor_revise_worker({ workerTaskId, feedback })\` to send it back for rework.\n3. If a worker passes inspection, call \`phasor_merge_worker({ workerTaskId, archiveWorker: true })\` to merge its branch back and mark the plan item complete.\n4. After processing this batch, if any plan items are \`READY\` (or waiting on revisions you just sent), dispatch all \`READY\` items via \`phasor_spawn_worker({ parentTaskId, planItemId, title, agentId, prompt, worktreeMode: "isolated" })\` and **END YOUR TURN** immediately so Phasor wakes you on the next batch.\n5. Only stop and deliver the final report once ALL plan items are merged/completed (or you need human input via \`phasor_ask_user\`).`
    );
  }

  return sections.join('\n\n');
}
