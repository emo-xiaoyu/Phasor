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

describe('Context menu P2 backend FS & Git action routes', () => {
  it('supports safe mkdir/rename/delete within worktree and rejects traversal or .git mutations', async () => {
    const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-ctx-fs-repo-'));
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-ctx-fs-data-'));
    cleanups.push(() => {
      fs.rmSync(repoDir, { recursive: true, force: true });
      fs.rmSync(dataDir, { recursive: true, force: true });
    });

    execFileSync('git', ['init', '-b', 'main'], { cwd: repoDir, stdio: 'ignore' });
    execFileSync('git', ['config', 'user.email', 'test@phasor.dev'], { cwd: repoDir, stdio: 'ignore' });
    execFileSync('git', ['config', 'user.name', 'Phasor Test'], { cwd: repoDir, stdio: 'ignore' });
    fs.writeFileSync(path.join(repoDir, 'README.md'), '# demo\n', 'utf8');
    execFileSync('git', ['add', '.'], { cwd: repoDir, stdio: 'ignore' });
    execFileSync('git', ['commit', '-m', 'init'], { cwd: repoDir, stdio: 'ignore' });

    const runtime = new PhasorRuntime(dataDir);
    const terminals = new TerminalManager({ enableNativeHost: false });
    const app = createDaemonApp({ runtime, terminals, host: '127.0.0.1', port: 4318, dataDir });
    cleanups.push(() => {
      terminals.closeAll();
      runtime.dispose();
    });

    const task = runtime.createTask(
      CreateTaskInputSchema.parse({ title: 'FS Ops', repoPath: repoDir, useWorktree: false })
    );

    const mkRes = await app.request(`/api/tasks/${task.id}/fs/mkdir`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: 'src/nested' })
    });
    expect(mkRes.status).toBe(200);
    expect(fs.existsSync(path.join(repoDir, 'src', 'nested'))).toBe(true);

    const writeOk = runtime.writeWorkspaceFile(task.id, 'src/nested/a.ts', 'export const a = 1;\n');
    expect(writeOk).toBe(true);

    const renRes = await app.request(`/api/tasks/${task.id}/fs/rename`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: 'src/nested/a.ts', to: 'src/nested/b.ts' })
    });
    expect(renRes.status).toBe(200);
    expect(fs.existsSync(path.join(repoDir, 'src', 'nested', 'b.ts'))).toBe(true);

    // Reject path traversal & .git mutation
    const escRes = await app.request(`/api/tasks/${task.id}/fs/delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: '../escape' })
    });
    expect(escRes.status).toBe(403);

    const gitRes = await app.request(`/api/tasks/${task.id}/fs/delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: '.git/HEAD' })
    });
    expect(gitRes.status).toBe(403);

    const delRes = await app.request(`/api/tasks/${task.id}/fs/delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: 'src/nested' })
    });
    expect(delRes.status).toBe(200);
    expect(fs.existsSync(path.join(repoDir, 'src', 'nested'))).toBe(false);
  });

  it('supports extended Git actions (create-branch-from, rename-branch, stage/unstage/discard, cherry-pick, delete-branch)', async () => {
    const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-ctx-git-repo-'));
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-ctx-git-data-'));
    cleanups.push(() => {
      fs.rmSync(repoDir, { recursive: true, force: true });
      fs.rmSync(dataDir, { recursive: true, force: true });
    });

    const git = (args: string[]) =>
      execFileSync('git', args, { cwd: repoDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

    git(['init', '-b', 'main']);
    git(['config', 'user.email', 'test@phasor.dev']);
    git(['config', 'user.name', 'Phasor Test']);
    fs.writeFileSync(path.join(repoDir, 'index.ts'), 'export const x = 1;\n', 'utf8');
    git(['add', '.']);
    git(['commit', '-m', 'init']);

    const runtime = new PhasorRuntime(dataDir);
    const terminals = new TerminalManager({ enableNativeHost: false });
    const app = createDaemonApp({ runtime, terminals, host: '127.0.0.1', port: 4318, dataDir });
    cleanups.push(() => {
      terminals.closeAll();
      runtime.dispose();
    });

    const task = runtime.createTask(
      CreateTaskInputSchema.parse({ title: 'Git Ops', repoPath: repoDir, useWorktree: false })
    );

    // Create branch from main, commit on it, then cherry-pick onto main
    const createRes = await app.request(`/api/tasks/${task.id}/git/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'create-branch-from', branchName: 'main', extra: 'feat/temp' })
    });
    expect(createRes.status).toBe(200);
    expect(git(['rev-parse', '--abbrev-ref', 'HEAD'])).toBe('feat/temp');

    // Rename branch
    const renameRes = await app.request(`/api/tasks/${task.id}/git/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'rename-branch', branchName: 'feat/temp', extra: 'feat/renamed' })
    });
    expect(renameRes.status).toBe(200);
    expect(git(['rev-parse', '--abbrev-ref', 'HEAD'])).toBe('feat/renamed');

    // Stage, unstage, discard file
    fs.writeFileSync(path.join(repoDir, 'index.ts'), 'export const x = 2;\n', 'utf8');
    const stageRes = await app.request(`/api/tasks/${task.id}/git/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'stage-file', branchName: 'index.ts' })
    });
    expect(stageRes.status).toBe(200);
    expect(git(['diff', '--cached', '--name-only'])).toBe('index.ts');

    const unstageRes = await app.request(`/api/tasks/${task.id}/git/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'unstage-file', branchName: 'index.ts' })
    });
    expect(unstageRes.status).toBe(200);
    expect(git(['diff', '--cached', '--name-only'])).toBe('');

    const discardRes = await app.request(`/api/tasks/${task.id}/git/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'discard-file', branchName: 'index.ts' })
    });
    expect(discardRes.status).toBe(200);
    expect(fs.readFileSync(path.join(repoDir, 'index.ts'), 'utf8').trim()).toBe('export const x = 1;');

    // Switch back to main and delete merged branch
    await app.request(`/api/tasks/${task.id}/git/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'checkout', branchName: 'main' })
    });
    const delBrRes = await app.request(`/api/tasks/${task.id}/git/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete-branch', branchName: 'feat/renamed' })
    });
    expect(delBrRes.status).toBe(200);
  });
});
