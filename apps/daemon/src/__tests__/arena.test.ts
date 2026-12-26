import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AdoptArenaWinnerResponse, ArenaSession } from '@phasor/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import { PhasorRuntime } from '../runtime.js';
import { createDaemonApp } from '../server.js';
import { ArenaManager } from '../services/arena.js';
import { TerminalManager } from '../terminal.js';

const cleanups: Array<() => void> = [];

afterEach(() => {
  while (cleanups.length > 0) {
    cleanups.pop()?.();
  }
});

function initTempGitRepo(): string {
  const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-arena-repo-'));
  execFileSync('git', ['init', '-b', 'main'], { cwd: repoDir, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.email', 'arena@phasor.test'], {
    cwd: repoDir,
    stdio: 'ignore'
  });
  execFileSync('git', ['config', 'user.name', 'Phasor Test'], { cwd: repoDir, stdio: 'ignore' });
  fs.writeFileSync(path.join(repoDir, 'README.md'), '# Arena Base\n', 'utf8');
  execFileSync('git', ['add', '-A'], { cwd: repoDir, stdio: 'ignore' });
  execFileSync('git', ['commit', '-m', 'chore: initial commit'], { cwd: repoDir, stdio: 'ignore' });
  cleanups.push(() => fs.rmSync(repoDir, { recursive: true, force: true }));
  return repoDir;
}

async function waitForArenaReady(
  app: ReturnType<typeof createDaemonApp>,
  arenaId: string,
  timeoutMs = 15_000
): Promise<ArenaSession> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await app.request(`/api/arenas/${encodeURIComponent(arenaId)}`);
    const body = (await res.json()) as ArenaSession;
    const allDone = body.contestants.every(
      (c) =>
        (c.status === 'completed' || c.status === 'failed') &&
        c.testStatus !== 'pending' &&
        c.testStatus !== 'running'
    );
    if (allDone) return body;
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Timed out waiting for arena contestants to finish');
}

describe('Agent Arena (Parallel Isolated Worktree Comparison & Winner Adoption)', () => {
  it('launches contestants in isolated worktrees, runs verification tests, captures diffs, and adopts winner while cleaning losers', async () => {
    const repoDir = initTempGitRepo();
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-arena-data-'));
    const runtime = new PhasorRuntime(dataDir);
    const terminals = new TerminalManager();
    const arenaManager = new ArenaManager(dataDir, runtime);
    const app = createDaemonApp({
      runtime,
      terminals,
      arenaManager,
      host: '127.0.0.1',
      port: 4318,
      dataDir
    });
    cleanups.push(() => {
      arenaManager.dispose();
      terminals.closeAll();
      runtime.dispose();
      fs.rmSync(dataDir, { recursive: true, force: true });
    });

    const createRes = await app.request('/api/arenas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Cache Eviction Shootout',
        prompt: 'Implement an LRU cache module',
        repoPath: repoDir,
        testCommand: 'node -e "console.log(\'arena-tests-ok\')"',
        agents: [{ agentId: 'simulator' }, { agentId: 'simulator' }]
      })
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as ArenaSession;
    expect(created.contestants).toHaveLength(2);
    expect(created.contestants[0].isolated).toBe(true);
    expect(created.contestants[1].isolated).toBe(true);
    expect(created.contestants[0].worktreePath).not.toBe(created.contestants[1].worktreePath);

    const ready = await waitForArenaReady(app, created.id);
    expect(ready.status).toBe('ready');
    for (const contestant of ready.contestants) {
      expect(contestant.status).toBe('completed');
      expect(contestant.testStatus).toBe('passed');
      expect(contestant.testExitCode).toBe(0);
      expect(contestant.testSummary).toContain('arena-tests-ok');
    }

    // Simulate distinct implementations inside each isolated worktree
    const [winner, loser] = ready.contestants;
    fs.writeFileSync(
      path.join(winner.worktreePath, 'winner-solution.ts'),
      'export const winner = 42;\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(loser.worktreePath, 'loser-solution.ts'),
      'export const loser = 0;\n',
      'utf8'
    );

    const detailRes = await app.request(`/api/arenas/${encodeURIComponent(created.id)}`);
    expect(detailRes.status).toBe(200);
    const detail = (await detailRes.json()) as ArenaSession;
    expect(detail.contestants[0].changedFiles).toContain('winner-solution.ts');
    expect(detail.contestants[0].additions).toBeGreaterThanOrEqual(1);
    expect(detail.contestants[0].diff).toContain('winner = 42');
    expect(detail.contestants[1].changedFiles).toContain('loser-solution.ts');

    // Adopt contestant #1 and clean up contestant #2
    const adoptRes = await app.request(`/api/arenas/${encodeURIComponent(created.id)}/adopt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        winnerTaskId: winner.taskId,
        cleanupLosers: true
      })
    });
    expect(adoptRes.status).toBe(200);
    const adopted = (await adoptRes.json()) as AdoptArenaWinnerResponse;
    expect(adopted.arena.status).toBe('adopted');
    expect(adopted.arena.winnerTaskId).toBe(winner.taskId);
    expect(adopted.mergeResult.ok).toBe(true);
    expect(adopted.mergeResult.targetBranch).toBe('main');
    expect(adopted.cleanedLoserTaskIds).toEqual([loser.taskId]);

    // Winning solution is merged into main repo; losing worktree is gone and task archived
    expect(fs.existsSync(path.join(repoDir, 'winner-solution.ts'))).toBe(true);
    expect(fs.existsSync(path.join(repoDir, 'loser-solution.ts'))).toBe(false);
    expect(fs.existsSync(loser.worktreePath)).toBe(false);
    expect(runtime.getTask(loser.taskId)?.archived).toBe(true);
    expect(runtime.getTask(winner.taskId)?.status).toBe('done');
  }, 30_000);
});
