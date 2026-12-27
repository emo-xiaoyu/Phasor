import crypto from 'node:crypto';
import {
  CreateTaskInputSchema,
  type WorkflowEdge,
  type WorkflowNode,
  type WorkflowNodeExecution,
  type WorkflowRun,
  type WorkflowTemplate
} from '@phasor/protocol';
import type { PhasorRuntime } from '../runtime.js';

const ESTIMATED_COST_PER_RUN_USD = 0.25;

export const BUILTIN_WORKFLOW_TEMPLATES: WorkflowTemplate[] = [
  {
    id: 'builtin-feature-delivery',
    name: '全栈功能交付流水线 (Plan → Code → Review)',
    description: '按需求拆解、主实现、自动 Code Review 三阶段串行推进，内置预算硬熔断保护。',
    builtIn: true,
    budgetLimit: { maxRuns: 5, maxDurationSec: 1800, maxEstimatedCostUsd: 3.5 },
    nodes: [
      {
        id: 'plan',
        kind: 'agent_step',
        label: '1. 架构与任务拆解',
        agentId: 'antigravity',
        prompt: '围绕主题「{{topic}}」梳理改动范围、关键接口与验收清单。',
        conditionExpr: '',
        x: 40,
        y: 120
      },
      {
        id: 'implement',
        kind: 'agent_step',
        label: '2. 编码与测试实现',
        agentId: 'claude',
        prompt: '基于方案实现「{{topic}}」并补充单元测试确保通过。',
        conditionExpr: '',
        x: 300,
        y: 120
      },
      {
        id: 'review',
        kind: 'agent_step',
        label: '3. 自动 Code Review',
        agentId: 'codex',
        prompt: '审查「{{topic}}」的代码变更、安全边界与潜在回归，给出验收结论。',
        conditionExpr: '',
        x: 560,
        y: 120
      }
    ],
    edges: [
      { id: 'e-plan-impl', source: 'plan', target: 'implement', condition: 'on_success' },
      { id: 'e-impl-review', source: 'implement', target: 'review', condition: 'on_success' }
    ],
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z'
  },
  {
    id: 'builtin-parallel-explore',
    name: '并行探索与汇总审查 (Fan-out / Fan-in)',
    description: '双 Agent 并行探索不同模块，最后汇总验收，适合前后端或双方案并行推进。',
    builtIn: true,
    budgetLimit: { maxRuns: 6, maxDurationSec: 2400, maxEstimatedCostUsd: 4.5 },
    nodes: [
      {
        id: 'spec',
        kind: 'agent_step',
        label: '契约与边界定义',
        agentId: 'antigravity',
        prompt: '为「{{topic}}」定义协议契约与模块边界。',
        conditionExpr: '',
        x: 40,
        y: 130
      },
      {
        id: 'track-a',
        kind: 'agent_step',
        label: '分支 A：后端实现',
        agentId: 'claude',
        prompt: '实现「{{topic}}」的服务端逻辑与单测。',
        conditionExpr: '',
        x: 300,
        y: 40
      },
      {
        id: 'track-b',
        kind: 'agent_step',
        label: '分支 B：前端与交互',
        agentId: 'codex',
        prompt: '实现「{{topic}}」的前端界面与交互适配。',
        conditionExpr: '',
        x: 300,
        y: 220
      },
      {
        id: 'verify',
        kind: 'agent_step',
        label: '联合验收与总结',
        agentId: 'antigravity',
        prompt: '核对「{{topic}}」的前后端联动与构建检查，输出交付报告。',
        conditionExpr: '',
        x: 580,
        y: 130
      }
    ],
    edges: [
      { id: 'e-spec-a', source: 'spec', target: 'track-a', condition: 'on_success' },
      { id: 'e-spec-b', source: 'spec', target: 'track-b', condition: 'on_success' },
      { id: 'e-a-verify', source: 'track-a', target: 'verify', condition: 'on_success' },
      { id: 'e-b-verify', source: 'track-b', target: 'verify', condition: 'on_success' }
    ],
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z'
  }
];

export function validateDag(
  nodes: WorkflowNode[],
  edges: WorkflowEdge[]
): { ok: true; topoOrder: string[] } | { ok: false; error: string } {
  const nodeIds = new Set(nodes.map((n) => n.id));
  if (nodeIds.size !== nodes.length) {
    return { ok: false, error: 'Duplicate workflow node IDs detected' };
  }

  const inDegree = new Map<string, number>();
  const adjacency = new Map<string, string[]>();
  for (const id of nodeIds) {
    inDegree.set(id, 0);
    adjacency.set(id, []);
  }

  for (const edge of edges) {
    if (!nodeIds.has(edge.source) || !nodeIds.has(edge.target)) {
      return { ok: false, error: `Edge "${edge.id}" references unknown node` };
    }
    if (edge.source === edge.target) {
      return { ok: false, error: `Self-loop detected on node "${edge.source}"` };
    }
    adjacency.get(edge.source)?.push(edge.target);
    inDegree.set(edge.target, (inDegree.get(edge.target) ?? 0) + 1);
  }

  const queue: string[] = [];
  for (const [id, deg] of inDegree) {
    if (deg === 0) queue.push(id);
  }

  const topoOrder: string[] = [];
  while (queue.length > 0) {
    const cur = queue.shift() as string;
    topoOrder.push(cur);
    for (const next of adjacency.get(cur) ?? []) {
      const nextDeg = (inDegree.get(next) ?? 0) - 1;
      inDegree.set(next, nextDeg);
      if (nextDeg === 0) queue.push(next);
    }
  }

  if (topoOrder.length !== nodes.length) {
    return { ok: false, error: 'Workflow graph contains a cycle and is not a valid DAG' };
  }

  return { ok: true, topoOrder };
}

export function evaluateIncomingWorkflowEdges(
  incoming: WorkflowEdge[],
  nodeStates: Record<string, WorkflowNodeExecution>
): boolean {
  if (incoming.length === 0) return true;

  const isEdgeSatisfied = (edge: WorkflowEdge): boolean => {
    const srcState = nodeStates[edge.source];
    if (!srcState) return false;
    if (edge.condition === 'always') {
      return srcState.status === 'completed' || srcState.status === 'failed';
    }
    if (edge.condition === 'on_failure') {
      return srcState.status === 'failed';
    }
    return srcState.status === 'completed';
  };

  const satisfied = incoming.filter(isEdgeSatisfied);
  if (satisfied.length === 0) return false;

  const hasOnFailure = incoming.some((e) => e.condition === 'on_failure');
  const hasOnSuccessOrAlways = incoming.some(
    (e) => e.condition === 'on_success' || e.condition === 'always'
  );
  if (hasOnFailure && hasOnSuccessOrAlways) {
    return true;
  }

  // Homogeneous join (fan-in of on_success edges or diamond reconvergence where untaken branches
  // were skipped): every non-skipped incoming branch must satisfy its edge condition.
  const activeEdges = incoming.filter((e) => nodeStates[e.source]?.status !== 'skipped');
  return activeEdges.length > 0 && activeEdges.every(isEdgeSatisfied);
}

export class WorkflowEngine {
  private readonly runs = new Map<string, WorkflowRun>();
  private readonly canceledRuns = new Set<string>();

  constructor(private readonly runtime: PhasorRuntime) {}

  listTemplates(): WorkflowTemplate[] {
    const custom = this.runtime.getSanitizedSettings().board.workflowTemplates ?? [];
    const customIds = new Set(custom.map((t) => t.id));
    return [...BUILTIN_WORKFLOW_TEMPLATES.filter((t) => !customIds.has(t.id)), ...custom];
  }

  upsertTemplate(input: WorkflowTemplate): WorkflowTemplate {
    const check = validateDag(input.nodes, input.edges);
    if (!check.ok) {
      throw new Error(check.error);
    }
    const now = new Date().toISOString();
    const tpl: WorkflowTemplate = {
      ...input,
      builtIn: false,
      createdAt: input.createdAt || now,
      updatedAt: now
    };
    const settings = this.runtime.getSanitizedSettings();
    const existing = settings.board.workflowTemplates ?? [];
    const idx = existing.findIndex((t) => t.id === tpl.id);
    const next = idx >= 0 ? existing.map((t, i) => (i === idx ? tpl : t)) : [...existing, tpl];
    this.runtime.updateSettings({
      board: { ...settings.board, workflowTemplates: next }
    });
    return tpl;
  }

  deleteTemplate(id: string): boolean {
    const settings = this.runtime.getSanitizedSettings();
    const existing = settings.board.workflowTemplates ?? [];
    const next = existing.filter((t) => t.id !== id);
    if (next.length === existing.length) return false;
    this.runtime.updateSettings({
      board: { ...settings.board, workflowTemplates: next }
    });
    return true;
  }

  listRuns(): WorkflowRun[] {
    return [...this.runs.values()].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }

  getRun(id: string): WorkflowRun | undefined {
    return this.runs.get(id);
  }

  cancelRun(id: string): WorkflowRun | null {
    const run = this.runs.get(id);
    if (!run) return null;
    this.canceledRuns.add(id);
    if (run.status === 'running') {
      run.status = 'canceled';
      run.finishedAt = new Date().toISOString();
      for (const ns of Object.values(run.nodeStates)) {
        if (ns.runId && ns.status === 'running') {
          this.runtime.cancelRun(ns.runId);
          ns.status = 'skipped';
          ns.finishedAt = run.finishedAt;
        }
      }
    }
    return run;
  }

  startWorkflow(templateId: string, opts: { repoPath: string; topic?: string }): WorkflowRun {
    const tpl = this.listTemplates().find((t) => t.id === templateId);
    if (!tpl) {
      throw new Error(`Workflow template not found: ${templateId}`);
    }
    const dagCheck = validateDag(tpl.nodes, tpl.edges);
    if (!dagCheck.ok) {
      throw new Error(dagCheck.error);
    }

    const now = new Date().toISOString();
    const nodeStates: Record<string, WorkflowNodeExecution> = {};
    for (const node of tpl.nodes) {
      nodeStates[node.id] = {
        nodeId: node.id,
        status: 'pending',
        taskId: null,
        runId: null,
        outputSummary: null,
        startedAt: null,
        finishedAt: null
      };
    }

    const wfRun: WorkflowRun = {
      id: `wf-${crypto.randomUUID().slice(0, 8)}`,
      templateId: tpl.id,
      templateName: tpl.name,
      repoPath: opts.repoPath,
      topic: opts.topic?.trim() || tpl.name,
      status: 'running',
      runsUsed: 0,
      estimatedCostUsd: 0,
      budgetReason: null,
      nodeStates,
      startedAt: now,
      finishedAt: null
    };
    this.runs.set(wfRun.id, wfRun);

    void this.executeWorkflowLoop(wfRun, tpl, dagCheck.topoOrder);
    return wfRun;
  }

  private checkBudgetExceeded(wfRun: WorkflowRun, tpl: WorkflowTemplate): string | null {
    const limit = tpl.budgetLimit;
    if (wfRun.runsUsed >= limit.maxRuns) {
      return `Run count limit reached (${wfRun.runsUsed}/${limit.maxRuns})`;
    }
    const elapsedSec = (Date.now() - new Date(wfRun.startedAt).getTime()) / 1000;
    if (elapsedSec >= limit.maxDurationSec) {
      return `Duration limit reached (${Math.floor(elapsedSec)}s/${limit.maxDurationSec}s)`;
    }
    if (wfRun.estimatedCostUsd >= limit.maxEstimatedCostUsd) {
      return `Estimated cost limit reached ($${wfRun.estimatedCostUsd.toFixed(2)}/$${limit.maxEstimatedCostUsd.toFixed(2)})`;
    }
    return null;
  }

  private async waitForRunCompletion(
    taskId: string,
    runId: string,
    wfRunId: string
  ): Promise<'completed' | 'failed' | 'canceled'> {
    while (true) {
      if (this.canceledRuns.has(wfRunId)) return 'canceled';
      const run = this.runtime.listRuns(taskId).find((r) => r.id === runId);
      if (!run) return 'failed';
      if (run.status === 'completed') return 'completed';
      if (run.status === 'failed' || run.status === 'rate_limited') return 'failed';
      if (run.status === 'cancelled') return 'canceled';
      await new Promise((r) => setTimeout(r, 150));
    }
  }

  private extractRunOutputSummary(
    taskId: string,
    runId: string,
    agentId: string,
    outcome: 'completed' | 'failed'
  ): string {
    try {
      const nodes = this.runtime.listTreeNodes?.(taskId) ?? [];
      const lastMsg = [...nodes]
        .reverse()
        .find((n) => n.type === 'message' && typeof n.content === 'string' && n.content.trim());
      if (lastMsg?.content.trim()) {
        return lastMsg.content.trim().slice(0, 600);
      }
    } catch {
      // Fall back to basic summary
    }
    return `Run ${runId} ${outcome} on ${agentId}`;
  }

  private markBudgetExceeded(wfRun: WorkflowRun, tpl: WorkflowTemplate, budgetErr: string): void {
    wfRun.status = 'budget_exceeded';
    wfRun.budgetReason = budgetErr;
    wfRun.finishedAt = new Date().toISOString();
    for (const rem of Object.values(wfRun.nodeStates)) {
      if (rem.status === 'pending') {
        rem.status = 'budget_exceeded';
        rem.finishedAt = wfRun.finishedAt;
      }
    }
    this.runtime.log('warn', 'workflow', `Workflow "${tpl.name}" halted: ${budgetErr}`);
  }

  private async executeWorkflowLoop(
    wfRun: WorkflowRun,
    tpl: WorkflowTemplate,
    topoOrder: string[]
  ): Promise<void> {
    const nodeMap = new Map(tpl.nodes.map((n) => [n.id, n]));
    const incomingByNode = new Map<string, WorkflowEdge[]>();
    for (const node of tpl.nodes) {
      incomingByNode.set(node.id, []);
    }
    for (const edge of tpl.edges) {
      incomingByNode.get(edge.target)?.push(edge);
    }

    const remaining = new Set<string>(topoOrder);
    let anyFailed = false;

    while (remaining.size > 0) {
      if (this.canceledRuns.has(wfRun.id)) {
        wfRun.status = 'canceled';
        wfRun.finishedAt = new Date().toISOString();
        return;
      }

      const readyIds = topoOrder.filter(
        (id) =>
          remaining.has(id) &&
          (incomingByNode.get(id) ?? []).every((edge) => !remaining.has(edge.source))
      );
      if (readyIds.length === 0) break;

      const runnableIds: string[] = [];
      for (const nodeId of readyIds) {
        const node = nodeMap.get(nodeId);
        const ns = wfRun.nodeStates[nodeId];
        if (!node || !ns) {
          remaining.delete(nodeId);
          continue;
        }
        const incoming = incomingByNode.get(nodeId) ?? [];
        if (!evaluateIncomingWorkflowEdges(incoming, wfRun.nodeStates)) {
          ns.status = 'skipped';
          ns.finishedAt = new Date().toISOString();
          remaining.delete(nodeId);
          continue;
        }
        runnableIds.push(nodeId);
      }

      if (runnableIds.length === 0) {
        continue;
      }

      let budgetTripped: string | null = null;
      const waveTasks: Array<Promise<void>> = [];

      for (const nodeId of runnableIds) {
        if (this.canceledRuns.has(wfRun.id)) {
          break;
        }
        const node = nodeMap.get(nodeId)!;
        const ns = wfRun.nodeStates[nodeId]!;

        // Hard Budget Circuit Breaker check BEFORE launching each node in the wave
        const budgetErr = this.checkBudgetExceeded(wfRun, tpl);
        if (budgetErr) {
          budgetTripped = budgetErr;
          break;
        }

        ns.status = 'running';
        ns.startedAt = new Date().toISOString();

        const incoming = incomingByNode.get(nodeId) ?? [];
        const upstreamLines = incoming
          .map((edge) => {
            const srcNode = nodeMap.get(edge.source);
            const srcState = wfRun.nodeStates[edge.source];
            if (!srcNode || !srcState?.outputSummary) return null;
            if (srcState.status !== 'completed' && srcState.status !== 'failed') return null;
            return `- [${srcNode.label} (${srcState.status})]: ${srcState.outputSummary}`;
          })
          .filter((line): line is string => Boolean(line));

        const basePrompt = (node.prompt || node.label).replace(/\{\{topic\}\}/g, wfRun.topic);
        const resolvedPrompt =
          upstreamLines.length > 0
            ? `${basePrompt}\n\n[Upstream Workflow Context]\n${upstreamLines.join('\n')}`
            : basePrompt;

        const task = this.runtime.createTask(
          CreateTaskInputSchema.parse({
            title: `[${tpl.name}] ${node.label}`,
            description: resolvedPrompt,
            repoPath: wfRun.repoPath,
            activeAgentId: node.agentId,
            useWorktree: false
          })
        );
        ns.taskId = task.id;

        const run = this.runtime.startRun(task.id, {
          agentId: node.agentId,
          prompt: resolvedPrompt
        });
        ns.runId = run.id;
        wfRun.runsUsed += 1;
        wfRun.estimatedCostUsd = Number((wfRun.runsUsed * ESTIMATED_COST_PER_RUN_USD).toFixed(2));

        waveTasks.push(
          this.waitForRunCompletion(task.id, run.id, wfRun.id).then((outcome) => {
            ns.finishedAt = new Date().toISOString();
            remaining.delete(nodeId);
            if (outcome === 'completed') {
              ns.status = 'completed';
              ns.outputSummary = this.extractRunOutputSummary(
                task.id,
                run.id,
                node.agentId,
                'completed'
              );
            } else if (outcome === 'canceled') {
              ns.status = 'skipped';
            } else {
              ns.status = 'failed';
              ns.outputSummary = this.extractRunOutputSummary(
                task.id,
                run.id,
                node.agentId,
                'failed'
              );
              anyFailed = true;
            }
          })
        );
      }

      if (waveTasks.length > 0) {
        await Promise.all(waveTasks);
      }

      if (this.canceledRuns.has(wfRun.id)) {
        wfRun.status = 'canceled';
        wfRun.finishedAt = new Date().toISOString();
        return;
      }

      if (budgetTripped) {
        this.markBudgetExceeded(wfRun, tpl, budgetTripped);
        return;
      }
    }

    wfRun.status = anyFailed ? 'failed' : 'completed';
    wfRun.finishedAt = new Date().toISOString();
  }
}
