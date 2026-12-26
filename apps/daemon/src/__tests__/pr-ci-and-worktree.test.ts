import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { provisionWorktree } from '@phasor/core';
import type { PrDraftResponse } from '@phasor/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import { PhasorRuntime } from '../runtime.js';
import { createDaemonApp } from '../server.js';
import {
  buildPrDraftBody,
  detectRemoteProvider,
  extractGithubRunId,
  normalizeGithubChecks,
  summarizeChecks
} from '../services/pr-ci-service.js';
import { TerminalManager } from '../terminal.js';

const cleanups: Array<() => void> = [];

afterEach(() => {
  while (cleanups.length > 0) {
    cleanups.pop()?.();
  }
});

function createRepo(initialBranch = 'main'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-prci-repo-'));
  execFileSync('git', ['init', '-b', initialBranch], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.email', 'ci@phasor.test'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.name', 'Phasor CI Test'], { cwd: dir, stdio: 'ignore' });
  fs.writeFileSync(path.join(dir, 'index.ts'), 'export const version = 1;\n', 'utf8');
  execFileSync('git', ['add', '-A'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['commit', '-m', 'chore: init repo'], { cwd: dir, stdio: 'ignore' });
  cleanups.push(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

describe('Worktree Fallback Guard & PR/CI Auto-Fix Service', () => {
  it('retries worktree provisioning on branch collision and reports real HEAD branch + fallbackWarning on unrecoverable failure', () => {
    const repoDir = createRepo('develop');
    const worktreesRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-wt-root-'));
    cleanups.push(() => fs.rmSync(worktreesRoot, { recursive: true, force: true }));

    // 1. Pre-create a colliding branch name so first attempt fails and retry-with-suffix succeeds
    const taskId = '11223344-5566-7788-99aa-bbccddeeff00';
    execFileSync('git', ['branch', 'task/demo-11223344'], { cwd: repoDir, stdio: 'ignore' });
    const recovered = provisionWorktree({
      repoPath: repoDir,
      taskId,
      title: 'demo',
      worktreesRoot,
      useWorktree: true,
      branchPrefix: 'task/'
    });
    expect(recovered.isolated).toBe(true);
    expect(recovered.fallbackWarning).toBeUndefined();
    expect(recovered.branchName.startsWith('task/demo-11223344-')).toBe(true);

    // 2. Force unrecoverable worktree failure using an invalid baseBranch; verify real HEAD ('develop') + fallbackWarning
    const fallback = provisionWorktree({
      repoPath: repoDir,
      taskId: 'aabbccdd-1111-2222-3333-444455556666',
      title: 'broken-base',
      worktreesRoot,
      useWorktree: true,
      branchPrefix: 'task/',
      baseBranch: 'non-existent-ref-xyz'
    });
    expect(fallback.isolated).toBe(false);
    expect(fallback.branchName).toBe('develop');
    expect(fallback.worktreePath).toBe(path.resolve(repoDir));
    expect(fallback.fallbackWarning).toContain('develop');
  });

  it('detects remote providers, parses GitHub Actions run IDs, and summarizes CI checks accurately', () => {
    expect(detectRemoteProvider('https://github.com/emo-xiaoyu/Phasor.git')).toBe('github');
    expect(detectRemoteProvider('git@github.com:emo-xiaoyu/Phasor.git')).toBe('github');
    expect(detectRemoteProvider('https://gitlab.com/team/app.git')).toBe('gitlab');
    expect(detectRemoteProvider('')).toBe('unknown');

    expect(
      extractGithubRunId('https://github.com/emo-xiaoyu/Phasor/actions/runs/9876543210/job/12345')
    ).toBe('9876543210');
    expect(extractGithubRunId('https://example.com/status')).toBeNull();

    const checks = normalizeGithubChecks([
      {
        name: 'typecheck',
        status: 'COMPLETED',
        conclusion: 'SUCCESS',
        detailsUrl: 'https://github.com/emo-xiaoyu/Phasor/actions/runs/111/job/1',
        workflowName: 'CI'
      },
      {
        name: 'unit-tests',
        status: 'COMPLETED',
        conclusion: 'FAILURE',
        detailsUrl: 'https://github.com/emo-xiaoyu/Phasor/actions/runs/222/job/2',
        workflowName: 'CI'
      },
      {
        name: 'build-macos',
        status: 'IN_PROGRESS',
        conclusion: null,
        detailsUrl: 'https://github.com/emo-xiaoyu/Phasor/actions/runs/222/job/3',
        workflowName: 'CI'
      }
    ]);
    expect(checks).toHaveLength(3);
    expect(checks[0].status).toBe('passed');
    expect(checks[1].status).toBe('failed');
    expect(checks[1].runId).toBe('222');
    expect(checks[2].status).toBe('pending');
    expect(summarizeChecks(checks)).toEqual({ total: 3, passed: 1, failed: 1, pending: 1 });
  });

  it('builds structured PR drafts via POST /api/tasks/:id/pr/draft and emits worktree fallback warning node in runtime', async () => {
    const repoDir = createRepo('main');
    execFileSync('git', ['remote', 'add', 'origin', 'https://github.com/emo-xiaoyu/Phasor.git'], {
      cwd: repoDir,
      stdio: 'ignore'
    });
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-prci-data-'));
    const runtime = new PhasorRuntime(dataDir);
    const terminals = new TerminalManager();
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
      fs.rmSync(dataDir, { recursive: true, force: true });
    });

    // Create a task on a fresh feature worktree, commit a change, and generate a PR draft
    const task = runtime.createTask({
      title: 'Implement Rate Limiter Middleware',
      description: 'Add sliding-window rate limiting to API gateway',
      repoPath: repoDir,
      useWorktree: true,
      activeAgentId: 'simulator',
      activeProfileId: null,
      activeModel: null,
      executionMode: 'full-auto',
      reasoningEffort: 'medium',
      previewUrl: null
    });
    expect(task.useWorktree).toBe(true);

    fs.writeFileSync(
      path.join(task.worktreePath, 'rate-limit.ts'),
      'export const limit = 60;\n',
      'utf8'
    );
    execFileSync('git', ['add', '-A'], { cwd: task.worktreePath, stdio: 'ignore' });
    execFileSync('git', ['commit', '-m', 'feat: add sliding-window rate limiter'], {
      cwd: task.worktreePath,
      stdio: 'ignore'
    });

    const draftRes = await app.request(`/api/tasks/${encodeURIComponent(task.id)}/pr/draft`, {
      method: 'POST'
    });
    expect(draftRes.status).toBe(200);
    const draft = (await draftRes.json()) as PrDraftResponse;
    expect(draft.provider).toBe('github');
    expect(draft.baseBranch).toBe('main');
    expect(draft.headBranch).toBe(task.branchName);
    expect(draft.commitCount).toBe(1);
    expect(draft.changedFilesCount).toBeGreaterThanOrEqual(1);
    expect(draft.body).toContain('feat: add sliding-window rate limiter');
    expect(draft.body).toContain('rate-limit.ts');

    // Pure helper sanity check
    const pureDraft = buildPrDraftBody({
      taskTitle: '[Arena] Fix Login Timeout',
      taskDescription: '',
      assistantSummary: 'Adjusted timeout handling and added retry backoff.',
      commitSubjects: ['fix: increase login timeout'],
      changedFiles: ['src/auth.ts'],
      diffStat: '1 file changed, 10 insertions(+)'
    });
    expect(pureDraft.title).toBe('Fix Login Timeout');
    expect(pureDraft.body).toContain('Adjusted timeout handling');

    // Verify runtime appends a visible Worktree Fallback Warning status node when worktree creation fails
    const fallbackTask = runtime.createTask({
      title: 'Fallback Warning Verification',
      description: '',
      repoPath: repoDir,
      useWorktree: true,
      baseBranch: 'missing-branch-does-not-exist',
      activeAgentId: 'simulator',
      activeProfileId: null,
      activeModel: null,
      executionMode: 'full-auto',
      reasoningEffort: 'medium',
      previewUrl: null
    });
    expect(fallbackTask.useWorktree).toBe(false);
    const nodes = runtime.listTreeNodes(fallbackTask.id);
    expect(nodes.some((n) => n.type === 'status' && n.meta?.kind === 'worktree_fallback')).toBe(
      true
    );
  });
});
