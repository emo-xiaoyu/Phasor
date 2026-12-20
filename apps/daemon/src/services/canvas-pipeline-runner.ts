import type {
  CanvasPipelineEdge,
  EventNode,
  PhasorSettings,
  Run,
  StartRunInput,
  Task
} from '@phasor/protocol';

const MAX_CANVAS_PIPELINE_HOPS = 6;
const MAX_UPSTREAM_CONCLUSION_CHARS = 6000;

export interface CanvasPipelineHost {
  getSettings(): PhasorSettings;
  saveCanvasPipelines(next: CanvasPipelineEdge[]): void;
  getTask(taskId: string): Task | undefined;
  listTaskNodes(taskId: string): EventNode[];
  startDownstreamRun(targetTaskId: string, input: StartRunInput): Run;
  log(level: 'info' | 'warn' | 'error', message: string): void;
}

/**
 * Daemon-owned Canvas Pipeline orchestrator.
 *
 * Executes directed Canvas pipeline edges (`sourceTaskId -> targetTaskId`) inside
 * the background control plane so:
 * 1. Closing the desktop/browser window never interrupts multi-stage pipelines.
 * 2. Multiple open browser/mobile sessions never double-fire downstream runs.
 * 3. Upstream conclusions are read directly from persistent JSONL EventTreeStore
 *    nodes rather than client-side LRU-evicted memory.
 * 4. Cyclic graphs (`A -> B -> A`) are bounded by `MAX_CANVAS_PIPELINE_HOPS`.
 */
export class CanvasPipelineRunner {
  private readonly hopDepthByRunId = new Map<string, number>();

  constructor(private readonly host: CanvasPipelineHost) {}

  onTaskRunCompleted(completedRun: Run): number {
    if (completedRun.status !== 'completed') return 0;

    const currentHop = this.hopDepthByRunId.get(completedRun.id) ?? 0;
    this.hopDepthByRunId.delete(completedRun.id);
    if (currentHop >= MAX_CANVAS_PIPELINE_HOPS) {
      this.host.log(
        'warn',
        `Halted canvas pipeline propagation after ${currentHop} hops on run ${completedRun.id.slice(0, 8)} to prevent cycle runaway.`
      );
      return 0;
    }

    const pipelines = this.host.getSettings().canvasPipelines ?? [];
    if (pipelines.length === 0) return 0;

    const activeEdges = pipelines.filter(
      (edge) =>
        edge.enabled &&
        edge.sourceTaskId === completedRun.taskId &&
        edge.targetTaskId !== completedRun.taskId &&
        edge.lastTriggeredRunId !== completedRun.id
    );
    if (activeEdges.length === 0) return 0;

    // Persist trigger markers first so neither re-entrant callbacks nor clients double-trigger.
    const nowTs = Date.now();
    const activeIds = new Set(activeEdges.map((e) => e.id));
    const updatedPipelines = pipelines.map((edge) =>
      activeIds.has(edge.id)
        ? {
            ...edge,
            lastTriggeredRunId: completedRun.id,
            lastTriggeredAt: nowTs
          }
        : edge
    );
    this.host.saveCanvasPipelines(updatedPipelines);

    const srcTask = this.host.getTask(completedRun.taskId);
    const srcTitle = srcTask?.title ?? completedRun.taskId;
    const srcNodes = this.host.listTaskNodes(completedRun.taskId);
    const lastRunMsg = [...srcNodes]
      .reverse()
      .find((n) => n.type === 'message' && n.runId === completedRun.id && n.content.trim());
    const fallbackLatestMsg = !lastRunMsg
      ? [...srcNodes].reverse().find((n) => n.type === 'message' && n.content.trim())
      : undefined;
    const conclusion = ((lastRunMsg ?? fallbackLatestMsg)?.content ?? '')
      .trim()
      .slice(0, MAX_UPSTREAM_CONCLUSION_CHARS);

    let triggeredCount = 0;
    for (const edge of activeEdges) {
      const targetTask = this.host.getTask(edge.targetTaskId);
      if (!targetTask) continue;

      const header = edge.promptPrefix?.trim()
        ? `${edge.promptPrefix.trim()}\n\n[Upstream: ${srcTitle}]\n\n`
        : `[Canvas Pipeline ← ${srcTitle}]\n\n`;
      const prompt = conclusion
        ? `${header}${conclusion}`
        : `${header}Upstream task "${srcTitle}" completed. Please review and proceed.`;

      try {
        const downstreamRun = this.host.startDownstreamRun(targetTask.id, {
          prompt,
          profileId: targetTask.activeProfileId ?? null,
          model: targetTask.activeModel ?? null,
          executionMode: targetTask.executionMode ?? 'full-auto',
          reasoningEffort: targetTask.reasoningEffort ?? 'medium',
          activeTurnBehavior: 'queue'
        });
        this.hopDepthByRunId.set(downstreamRun.id, currentHop + 1);
        if (this.hopDepthByRunId.size > 512) {
          const oldest = this.hopDepthByRunId.keys().next().value;
          if (oldest !== undefined) this.hopDepthByRunId.delete(oldest);
        }
        triggeredCount += 1;
        this.host.log(
          'info',
          `Canvas pipeline triggered "${targetTask.title}" ← "${srcTitle}" (hop ${currentHop + 1}/${MAX_CANVAS_PIPELINE_HOPS})`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.host.log(
          'warn',
          `Canvas pipeline failed to start downstream task ${targetTask.id}: ${msg}`
        );
      }
    }

    return triggeredCount;
  }
}
