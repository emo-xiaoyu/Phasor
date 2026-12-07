import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CreateTaskInputSchema } from '@phasor/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import { PhasorRuntime } from '../runtime.js';
import { createDaemonApp } from '../server.js';
import {
  HeartbeatScheduler,
  matchesCron,
  validateCronExpression
} from '../services/heartbeat.js';
import { TerminalManager } from '../terminal.js';

const cleanups: Array<() => void> = [];

afterEach(() => {
  while (cleanups.length > 0) {
    cleanups.pop()?.();
  }
});

describe('Cron expression parser', () => {
  it('validates and matches 5-field cron expressions', () => {
    expect(validateCronExpression('*/15 * * * *').ok).toBe(true);
    expect(validateCronExpression('0 9 * * 1-5').ok).toBe(true);
    expect(validateCronExpression('invalid cron').ok).toBe(false);
    expect(validateCronExpression('65 * * * *').ok).toBe(false);

    // 2026-12-07 is Monday (day 1), 09:30
    const monday930 = new Date(2026, 11, 7, 9, 30, 0);
    expect(matchesCron('*/15 * * * *', monday930)).toBe(true);
    expect(matchesCron('30 9 * * 1-5', monday930)).toBe(true);
    expect(matchesCron('0 9 * * 1-5', monday930)).toBe(false);
    expect(matchesCron('30 9 * * 0', monday930)).toBe(false);

    // Sunday matches both 0 and 7
    const sunday = new Date(2026, 11, 6, 8, 0, 0);
    expect(matchesCron('0 8 * * 0', sunday)).toBe(true);
    expect(matchesCron('0 8 * * 7', sunday)).toBe(true);
  });
});

describe('HeartbeatScheduler & daemon board automation', () => {
  it('supports heartbeat CRUD, minute deduplication, and daemon board auto-review', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-hb-test-'));
    const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-hb-repo-'));
    const runtime = new PhasorRuntime(dataDir);
    const terminals = new TerminalManager();
    const scheduler = new HeartbeatScheduler(runtime);
    const app = createDaemonApp({
      runtime,
      terminals,
      host: '127.0.0.1',
      port: 4318,
      dataDir,
      heartbeatScheduler: scheduler
    });
    cleanups.push(() => {
      scheduler.stop();
      terminals.closeAll();
      runtime.dispose();
      fs.rmSync(dataDir, { recursive: true, force: true });
      fs.rmSync(repoDir, { recursive: true, force: true });
    });

    // Create heartbeat job via REST
    const createRes = await app.request('/api/automation/heartbeats', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'CI Health Patrol',
        cron: '30 9 * * *',
        enabled: true,
        repoPath: repoDir,
        agentId: 'simulator',
        prompt: 'Check repo health'
      })
    });
    expect(createRes.status).toBe(201);
    const job = (await createRes.json()) as { id: string };

    // Tick at matching minute fires once, second tick in same minute deduplicates
    const matchDate = new Date(2026, 11, 7, 9, 30, 10);
    const firstTick = await scheduler.tick(matchDate);
    expect(firstTick).toEqual([job.id]);
    const secondTick = await scheduler.tick(new Date(2026, 11, 7, 9, 30, 45));
    expect(secondTick).toEqual([]);

    // Board auto-review trigger on daemon updateTask
    runtime.updateSettings({
      board: {
        ...runtime.getSanitizedSettings().board,
        autoReviewOnReview: true,
        reviewAgentId: 'simulator',
        reviewPrompt: 'Auto review this task'
      }
    });
    const task = runtime.createTask(
      CreateTaskInputSchema.parse({
        title: 'Feature X',
        description: 'Implement X',
        repoPath: repoDir,
        activeAgentId: 'simulator',
        useWorktree: false
      })
    );
    runtime.updateTask(task.id, { status: 'review' });
    const runs = runtime.listRuns(task.id);
    expect(runs.length).toBe(1);
    expect(runs[0].prompt).toBe('Auto review this task');

    // Delete heartbeat job
    const delRes = await app.request(`/api/automation/heartbeats/${job.id}`, { method: 'DELETE' });
    expect(delRes.status).toBe(200);
    expect(scheduler.listJobs()).toEqual([]);
  });
});
