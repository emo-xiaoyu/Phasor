import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CreateTaskInputSchema } from '@phasor/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import { PhasorRuntime } from '../runtime.js';
import { createDaemonApp } from '../server.js';
import { TerminalManager } from '../terminal.js';

const cleanups: Array<() => void> = [];

afterEach(() => {
  while (cleanups.length > 0) {
    try {
      cleanups.pop()?.();
    } catch {
      // Ignore Windows cleanup race
    }
  }
});

describe('Git Workbench branch-scoped overview & branch diff API', () => {
  it('returns branch-specific commits and diff against main for non-checked-out branches', async () => {
    const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-git-wb-repo-'));
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-git-wb-data-'));
    cleanups.push(() => {
      fs.rmSync(repoDir, { recursive: true, force: true });
      fs.rmSync(dataDir, { recursive: true, force: true });
    });

    const git = (args: string[]) =>
      execFileSync('git', args, {
        cwd: repoDir,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe']
      });

    git(['init', '-b', 'main']);
    git(['config', 'user.email', 'test@phasor.dev']);
    git(['config', 'user.name', 'Phasor Test']);
    fs.writeFileSync(path.join(repoDir, 'app.ts'), 'export const v = 1;\n', 'utf8');
    git(['add', '.']);
    git(['commit', '-m', 'init main']);

    git(['checkout', '-b', 'feat/branch-preview']);
    fs.writeFileSync(
      path.join(repoDir, 'app.ts'),
      'export const v = 2;\nexport const extra = true;\n',
      'utf8'
    );
    git(['add', '.']);
    git(['commit', '-m', 'feat: update app on branch']);

    // Switch back to main so feat/branch-preview is NOT currently checked out
    git(['checkout', 'main']);

    const runtime = new PhasorRuntime(dataDir);
    const terminals = new TerminalManager({ enableNativeHost: false });
    const app = createDaemonApp({
      runtime,
      terminals,
      host: '127.0.0.1',
      port: 4318,
      dataDir
    });
    cleanups.push(() => {
      terminals.closeAll();
      runtime.dispose();
    });

    const task = runtime.createTask(
      CreateTaskInputSchema.parse({
        title: 'Git Workbench Test',
        description: '',
        repoPath: repoDir,
        useWorktree: false,
        activeAgentId: 'simulator',
        priority: 'normal'
      })
    );

    const ovRes = await app.request(
      `/api/tasks/${task.id}/git/overview?branch=${encodeURIComponent('feat/branch-preview')}`
    );
    expect(ovRes.status).toBe(200);
    const ov = (await ovRes.json()) as {
      currentBranch: string;
      commits: Array<{ message: string }>;
    };
    expect(ov.currentBranch).toBe('main');
    expect(ov.commits[0]?.message).toBe('feat: update app on branch');

    const diffRes = await app.request(
      `/api/tasks/${task.id}/git/branch-diff?branch=${encodeURIComponent('feat/branch-preview')}`
    );
    expect(diffRes.status).toBe(200);
    const branchDiff = (await diffRes.json()) as {
      branch: string;
      baseBranch: string | null;
      aheadCount: number;
      diff: string;
    };
    expect(branchDiff.branch).toBe('feat/branch-preview');
    expect(branchDiff.baseBranch).toBe('main');
    expect(branchDiff.aheadCount).toBe(1);
    expect(branchDiff.diff).toContain('+export const extra = true;');

    // Modify working tree and verify hunk-level stage and discard endpoint
    fs.writeFileSync(path.join(repoDir, 'app.ts'), 'export const v = 99;\n', 'utf8');
    const rawWorkingDiff = git(['diff', '--', 'app.ts']);
    expect(rawWorkingDiff).toContain('+export const v = 99;');

    const stageRes = await app.request(`/api/tasks/${task.id}/git/hunk`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ patch: rawWorkingDiff, action: 'stage' })
    });
    expect(stageRes.status).toBe(200);
    expect(git(['diff', '--cached', '--', 'app.ts'])).toContain('+export const v = 99;');

    const unstageRes = await app.request(`/api/tasks/${task.id}/git/hunk`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ patch: rawWorkingDiff, action: 'unstage' })
    });
    expect(unstageRes.status).toBe(200);
    expect(git(['diff', '--cached', '--', 'app.ts'])).toBe('');

    const discardRes = await app.request(`/api/tasks/${task.id}/git/hunk`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ patch: rawWorkingDiff, action: 'discard' })
    });
    expect(discardRes.status).toBe(200);
    expect(fs.readFileSync(path.join(repoDir, 'app.ts'), 'utf8').trim()).toBe(
      'export const v = 1;'
    );
  });
});
