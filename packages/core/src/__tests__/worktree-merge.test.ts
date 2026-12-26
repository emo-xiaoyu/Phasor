import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { listRepoGitBranches, mergeWorktreeIntoBranch, provisionWorktree } from '../worktree.js';

const tempDirs: string[] = [];

function git(args: string[], cwd: string): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    } catch {
      // Ignore Windows handle release lag
    }
  }
});

function createTempGitRepo(): { repoDir: string; worktreesRoot: string } {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-wt-merge-'));
  tempDirs.push(base);
  const repoDir = path.join(base, 'repo');
  const worktreesRoot = path.join(base, 'worktrees');
  fs.mkdirSync(repoDir, { recursive: true });
  git(['init', '-b', 'main'], repoDir);
  git(['config', 'user.name', 'Phasor Test'], repoDir);
  git(['config', 'user.email', 'test@phasor.local'], repoDir);
  fs.writeFileSync(path.join(repoDir, 'README.md'), '# Test Repo\n');
  git(['add', '-A'], repoDir);
  git(['commit', '-m', 'chore: initial commit'], repoDir);
  return { repoDir, worktreesRoot };
}

describe('mergeWorktreeIntoBranch', () => {
  it('auto-commits worktree edits, merges into main with --no-ff, cleans worktree, and preserves branch', () => {
    const { repoDir, worktreesRoot } = createTempGitRepo();
    const wt = provisionWorktree({
      repoPath: repoDir,
      taskId: '12345678-abcd',
      title: 'add feature',
      worktreesRoot,
      useWorktree: true,
      branchPrefix: 'task/'
    });

    expect(wt.isolated).toBe(true);
    expect(wt.branchName).toBe('task/add-feature-12345678');

    fs.writeFileSync(path.join(wt.worktreePath, 'feature.txt'), 'hello from worktree\n');

    const res = mergeWorktreeIntoBranch({
      repoPath: repoDir,
      worktreePath: wt.worktreePath,
      sourceBranch: wt.branchName,
      targetRepoPath: repoDir,
      targetBranch: 'main',
      autoCommitDirty: true,
      commitMessage: 'feat: add feature.txt',
      cleanupWorktree: true
    });

    expect(res.ok).toBe(true);
    expect(res.sourceBranch).toBe('task/add-feature-12345678');
    expect(res.targetBranch).toBe('main');
    expect(res.mergedCommit).toBeTruthy();
    expect(res.cleanedWorktree).toBe(true);
    expect(fs.readFileSync(path.join(repoDir, 'feature.txt'), 'utf8').trim()).toBe(
      'hello from worktree'
    );
    expect(fs.existsSync(wt.worktreePath)).toBe(false);

    // Branch must still be preserved after merge
    const branchInfo = listRepoGitBranches(repoDir);
    expect(branchInfo.branches).toContain('task/add-feature-12345678');
  });

  it('refuses cleanly when target repository has uncommitted changes', () => {
    const { repoDir, worktreesRoot } = createTempGitRepo();
    const wt = provisionWorktree({
      repoPath: repoDir,
      taskId: 'abcdef12-3456',
      title: 'dirty target test',
      worktreesRoot,
      useWorktree: true,
      branchPrefix: 'task/'
    });

    fs.writeFileSync(path.join(wt.worktreePath, 'work.txt'), 'from wt\n');
    fs.writeFileSync(path.join(repoDir, 'README.md'), 'dirty main\n');

    expect(() =>
      mergeWorktreeIntoBranch({
        repoPath: repoDir,
        worktreePath: wt.worktreePath,
        sourceBranch: wt.branchName,
        targetRepoPath: repoDir,
        targetBranch: 'main',
        autoCommitDirty: true
      })
    ).toThrow(/uncommitted changes/i);
  });
});
