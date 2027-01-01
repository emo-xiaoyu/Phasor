import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  canProvisionEphemeralWorktree,
  convergeEphemeralWriteWorktree,
  normalizeEphemeralPathReference,
  provisionEphemeralWriteWorktree
} from '../ephemeral-worktree.js';

const tempDirs: string[] = [];

function createTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function initGitRepo(repoDir: string): void {
  execFileSync('git', ['init', '-q'], { cwd: repoDir, windowsHide: true });
  execFileSync('git', ['config', 'user.name', 'Phasor Test'], { cwd: repoDir, windowsHide: true });
  execFileSync('git', ['config', 'user.email', 'test@phasor.local'], {
    cwd: repoDir,
    windowsHide: true
  });
  execFileSync('git', ['config', 'commit.gpgsign', 'false'], { cwd: repoDir, windowsHide: true });
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      try {
        fs.rmSync(dir, { recursive: true, force: true, maxRetries: 4, retryDelay: 50 });
      } catch {
        // Ignore Windows temp handle timing
      }
    }
  }
});

describe('Ephemeral Write Worktree Provisioning & 3-Way Attributed Convergence', () => {
  it('overlays dirty parent baseline, merges disjoint and same-file non-overlapping edits cleanly via 3-way apply, and cleans up worktrees', () => {
    const repoDir = createTempDir('phasor-ephem-repo-');
    const worktreesRoot = createTempDir('phasor-ephem-wt-');
    const patchesDir = createTempDir('phasor-ephem-patches-');

    expect(canProvisionEphemeralWorktree(repoDir)).toBe(false);
    initGitRepo(repoDir);
    fs.writeFileSync(
      path.join(repoDir, 'shared.ts'),
      ['const header = 1;', 'const middleA = 2;', 'const middleB = 3;', 'const footer = 4;', ''].join(
        '\n'
      ),
      'utf8'
    );
    execFileSync('git', ['add', '-A'], { cwd: repoDir, windowsHide: true });
    execFileSync('git', ['commit', '-qm', 'init'], { cwd: repoDir, windowsHide: true });
    expect(canProvisionEphemeralWorktree(repoDir)).toBe(true);

    // Pre-existing uncommitted dirty file in parent workspace before parallel wave launches
    fs.writeFileSync(path.join(repoDir, 'dirty-draft.md'), 'pre-wave user draft\n', 'utf8');

    const h1 = provisionEphemeralWriteWorktree({
      repoPath: repoDir,
      parentWorktreePath: repoDir,
      worktreesRoot,
      batchId: 'batch-alpha',
      runId: 'run-writer-1',
      agentId: 'codex',
      stepId: 'backend'
    })!;
    const h2 = provisionEphemeralWriteWorktree({
      repoPath: repoDir,
      parentWorktreePath: repoDir,
      worktreesRoot,
      batchId: 'batch-alpha',
      runId: 'run-writer-2',
      agentId: 'claude',
      stepId: 'frontend'
    })!;

    expect(h1).toBeTruthy();
    expect(h2).toBeTruthy();
    // Both ephemeral worktrees inherited the uncommitted dirty baseline file
    expect(fs.readFileSync(path.join(h1.ephemeralPath, 'dirty-draft.md'), 'utf8')).toBe(
      'pre-wave user draft\n'
    );
    expect(fs.readFileSync(path.join(h2.ephemeralPath, 'dirty-draft.md'), 'utf8')).toBe(
      'pre-wave user draft\n'
    );

    // Writer 1: creates backend.ts AND inserts new lines at the top of shared.ts (shifting line numbers!)
    fs.writeFileSync(path.join(h1.ephemeralPath, 'backend.ts'), 'export const api = true;\n', 'utf8');
    fs.writeFileSync(
      path.join(h1.ephemeralPath, 'shared.ts'),
      [
        '// Added by Writer 1',
        'const header = 100;',
        'const middleA = 2;',
        'const middleB = 3;',
        'const footer = 4;',
        ''
      ].join('\n'),
      'utf8'
    );

    // Writer 2: creates frontend.tsx AND modifies the bottom of shared.ts
    fs.writeFileSync(
      path.join(h2.ephemeralPath, 'frontend.tsx'),
      'export const View = () => null;\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(h2.ephemeralPath, 'shared.ts'),
      ['const header = 1;', 'const middleA = 2;', 'const middleB = 3;', 'const footer = 999;', ''].join(
        '\n'
      ),
      'utf8'
    );

    const c1 = convergeEphemeralWriteWorktree({ handle: h1, patchesDir });
    const c2 = convergeEphemeralWriteWorktree({ handle: h2, patchesDir });

    expect(c1.mergeStatus).toBe('clean');
    expect(c1.changedFiles).toEqual(['backend.ts', 'shared.ts']);
    expect(c2.mergeStatus).toBe('clean');
    expect(c2.changedFiles).toEqual(['frontend.tsx', 'shared.ts']);

    // Both disjoint files AND 3-way merged shared.ts exist cleanly in parent workspace
    expect(fs.readFileSync(path.join(repoDir, 'backend.ts'), 'utf8').replace(/\r\n/g, '\n')).toBe(
      'export const api = true;\n'
    );
    expect(fs.readFileSync(path.join(repoDir, 'frontend.tsx'), 'utf8').replace(/\r\n/g, '\n')).toBe(
      'export const View = () => null;\n'
    );
    const convergedShared = fs.readFileSync(path.join(repoDir, 'shared.ts'), 'utf8');
    expect(convergedShared).toContain('// Added by Writer 1');
    expect(convergedShared).toContain('const header = 100;');
    expect(convergedShared).toContain('const footer = 999;');
    expect(convergedShared).not.toContain('<<<<<<<');

    // Ephemeral worktree directories were cleaned up completely
    expect(fs.existsSync(h1.ephemeralPath)).toBe(false);
    expect(fs.existsSync(h2.ephemeralPath)).toBe(false);
  });

  it('isolates true line-level conflicts cleanly without leaving conflict markers or unmerged index entries, saving a patch file', () => {
    const repoDir = createTempDir('phasor-ephem-conflict-repo-');
    const worktreesRoot = createTempDir('phasor-ephem-conflict-wt-');
    const patchesDir = createTempDir('phasor-ephem-conflict-patches-');

    initGitRepo(repoDir);
    fs.writeFileSync(path.join(repoDir, 'config.ts'), 'export const PORT = 4318;\n', 'utf8');
    execFileSync('git', ['add', '-A'], { cwd: repoDir, windowsHide: true });
    execFileSync('git', ['commit', '-qm', 'init'], { cwd: repoDir, windowsHide: true });

    const h1 = provisionEphemeralWriteWorktree({
      repoPath: repoDir,
      parentWorktreePath: repoDir,
      worktreesRoot,
      batchId: 'batch-conflict',
      runId: 'run-c1',
      agentId: 'codex',
      stepId: 'step-1'
    })!;
    const h2 = provisionEphemeralWriteWorktree({
      repoPath: repoDir,
      parentWorktreePath: repoDir,
      worktreesRoot,
      batchId: 'batch-conflict',
      runId: 'run-c2',
      agentId: 'claude',
      stepId: 'step-2'
    })!;

    // Both rewrite line 1 of config.ts differently
    fs.writeFileSync(path.join(h1.ephemeralPath, 'config.ts'), 'export const PORT = 5000;\n', 'utf8');
    fs.writeFileSync(path.join(h2.ephemeralPath, 'config.ts'), 'export const PORT = 9000;\n', 'utf8');

    const c1 = convergeEphemeralWriteWorktree({ handle: h1, patchesDir });
    const c2 = convergeEphemeralWriteWorktree({ handle: h2, patchesDir });

    expect(c1.mergeStatus).toBe('clean');
    expect(c2.mergeStatus).toBe('conflict');
    expect(c2.conflictFiles).toContain('config.ts');
    expect(c2.savedPatchPath).toBeTruthy();
    expect(fs.existsSync(c2.savedPatchPath!)).toBe(true);

    // Parent workspace retains Writer 1's clean file with ZERO conflict markers and ZERO unmerged index entries
    expect(fs.readFileSync(path.join(repoDir, 'config.ts'), 'utf8').replace(/\r\n/g, '\n')).toBe(
      'export const PORT = 5000;\n'
    );
    const unmergedOut = execFileSync('git', ['diff', '--name-only', '--diff-filter=U'], {
      cwd: repoDir,
      encoding: 'utf8',
      windowsHide: true
    }).trim();
    expect(unmergedOut).toBe('');

    const mapped = normalizeEphemeralPathReference(
      path.join(h1.ephemeralPath, 'src', 'index.ts'),
      h1.ephemeralPath,
      repoDir
    );
    expect(mapped).toBe(path.join(repoDir, 'src', 'index.ts'));
  });
});
