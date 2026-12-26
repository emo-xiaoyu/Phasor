import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { WorkflowTemplate } from '@phasor/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import { PhasorRuntime } from '../runtime.js';
import { validateDag, WorkflowEngine } from '../services/workflow-engine.js';

const cleanups: Array<() => void> = [];

afterEach(() => {
  while (cleanups.length > 0) {
    cleanups.pop()?.();
  }
});

describe('DAG validator', () => {
  it('computes topological order for valid DAGs and rejects cycles', () => {
    const valid = validateDag(
      [
        {
          id: 'a',
          kind: 'agent_step',
          label: 'A',
          agentId: 'simulator',
          prompt: '',
          conditionExpr: '',
          x: 0,
          y: 0
        },
        {
          id: 'b',
          kind: 'agent_step',
          label: 'B',
          agentId: 'simulator',
          prompt: '',
          conditionExpr: '',
          x: 0,
          y: 0
        },
        {
          id: 'c',
          kind: 'agent_step',
          label: 'C',
          agentId: 'simulator',
          prompt: '',
          conditionExpr: '',
          x: 0,
          y: 0
        }
      ],
      [
        { id: 'e1', source: 'a', target: 'b', condition: 'on_success' },
        { id: 'e2', source: 'b', target: 'c', condition: 'on_success' }
      ]
    );
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.topoOrder).toEqual(['a', 'b', 'c']);
    }

    const cyclic = validateDag(
      [
        {
          id: 'a',
          kind: 'agent_step',
          label: 'A',
          agentId: 'simulator',
          prompt: '',
          conditionExpr: '',
          x: 0,
          y: 0
        },
        {
          id: 'b',
          kind: 'agent_step',
          label: 'B',
          agentId: 'simulator',
          prompt: '',
          conditionExpr: '',
          x: 0,
          y: 0
        }
      ],
      [
        { id: 'e1', source: 'a', target: 'b', condition: 'always' },
        { id: 'e2', source: 'b', target: 'a', condition: 'always' }
      ]
    );
    expect(cyclic.ok).toBe(false);
  });
});

describe('WorkflowEngine budget circuit breaker', () => {
  it('halts workflow execution with budget_exceeded when maxRuns is reached', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-wf-test-'));
    const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-wf-repo-'));
    const runtime = new PhasorRuntime(dataDir);
    const engine = new WorkflowEngine(runtime);
    cleanups.push(() => {
      runtime.dispose();
      fs.rmSync(dataDir, { recursive: true, force: true });
      fs.rmSync(repoDir, { recursive: true, force: true });
    });

    const tpl: WorkflowTemplate = {
      id: 'test-budget-wf',
      name: 'Budget Test Flow',
      description: '2-node DAG with maxRuns=1',
      builtIn: false,
      budgetLimit: { maxRuns: 1, maxDurationSec: 300, maxEstimatedCostUsd: 5 },
      nodes: [
        {
          id: 'step1',
          kind: 'agent_step',
          label: 'Step 1',
          agentId: 'simulator',
          prompt: 'Hello {{topic}}',
          conditionExpr: '',
          x: 0,
          y: 0
        },
        {
          id: 'step2',
          kind: 'agent_step',
          label: 'Step 2',
          agentId: 'simulator',
          prompt: 'Next {{topic}}',
          conditionExpr: '',
          x: 200,
          y: 0
        }
      ],
      edges: [{ id: 'e1', source: 'step1', target: 'step2', condition: 'on_success' }],
      createdAt: '',
      updatedAt: ''
    };
    engine.upsertTemplate(tpl);

    const run = engine.startWorkflow(tpl.id, { repoPath: repoDir, topic: 'Demo' });

    // Wait for simulator step1 to finish and step2 to trip the budget circuit breaker
    const deadline = Date.now() + 8000;
    while (Date.now() < deadline && run.status === 'running') {
      await new Promise((r) => setTimeout(r, 100));
    }

    expect(run.runsUsed).toBe(1);
    expect(run.status).toBe('budget_exceeded');
    expect(run.nodeStates.step1.status).toBe('completed');
    expect(run.nodeStates.step2.status).toBe('budget_exceeded');
    expect(run.budgetReason).toContain('Run count limit reached');
  });
});
