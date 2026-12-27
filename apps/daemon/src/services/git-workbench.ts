import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  applyGitHunk,
  captureGitDiff,
  captureGitDiffAsync,
  type GitHunkAction,
  listGitChangedFiles,
  parsePorcelainStatusEntries
} from '@phasor/core';
import type {
  DiffResponse,
  GitBranchInfo,
  GitCommitInfo,
  GitOverview,
  Task,
  WorktreeInfo
} from '@phasor/protocol';
import { resolveSafeWorktreeTarget } from './workspace-fs.js';

export type TaskGitAction =
  | 'checkout'
  | 'create-branch'
  | 'create-branch-from'
  | 'delete-branch'
  | 'rename-branch'
  | 'rebase'
  | 'cherry-pick'
  | 'revert'
  | 'reset-soft'
  | 'reset-mixed'
  | 'reset-hard'
  | 'stage-file'
  | 'unstage-file'
  | 'discard-file'
  | 'stash-push'
  | 'stash-pop'
  | 'fetch'
  | 'pull'
  | 'push'
  | 'merge';

function resolveTaskGitCwd(task: Task): string {
  return fs.existsSync(task.worktreePath) ? task.worktreePath : task.repoPath;
}

export function getTaskGitOverview(task: Task | undefined, branch?: string): GitOverview | null {
  if (!task) return null;
  const cwd = resolveTaskGitCwd(task);
  const runGitRaw = (args: string[]): string | null => {
    try {
      return execFileSync('git', args, {
        cwd,
        encoding: 'utf8',
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: 8000
      }).replace(/[\r\n]+$/, '');
    } catch {
      return null;
    }
  };
  const runGit = (args: string[]): string | null => {
    const out = runGitRaw(args);
    return out !== null ? out.trim() : null;
  };

  const isRepo = runGit(['rev-parse', '--is-inside-work-tree']) === 'true';
  if (!isRepo) {
    return {
      isGitRepo: false,
      currentBranch: task.branchName || 'none',
      upstream: null,
      ahead: 0,
      behind: 0,
      changedCount: 0,
      branches: [],
      commits: [],
      changedFiles: [],
      changedEntries: []
    };
  }

  const currentBranch = runGit(['rev-parse', '--abbrev-ref', 'HEAD']) || task.branchName || 'HEAD';
  const upstream = runGit(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}']);
  let ahead = 0;
  let behind = 0;
  if (upstream) {
    const counts = runGit(['rev-list', '--left-right', '--count', `${upstream}...HEAD`]);
    if (counts) {
      const parts = counts.split(/\s+/).map((n) => Number.parseInt(n, 10));
      behind = Number.isFinite(parts[0]) ? parts[0]! : 0;
      ahead = Number.isFinite(parts[1]) ? parts[1]! : 0;
    }
  }

  const porcelain = runGitRaw(['-c', 'core.quotepath=false', 'status', '--porcelain']) ?? '';
  const changedEntries = parsePorcelainStatusEntries(porcelain);
  const changedFiles = changedEntries.map((e) => e.path);

  const branchRaw =
    runGit(['branch', '-a', '--format=%(HEAD)|%(refname:short)|%(refname)|%(upstream:short)']) ??
    '';
  const branches: GitBranchInfo[] = branchRaw
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const [head, shortName, fullRef, up] = line.split('|');
      return {
        name: shortName ?? '',
        isCurrent: head === '*',
        isRemote: Boolean(fullRef?.startsWith('refs/remotes/')),
        upstream: up || null
      };
    })
    .filter((b) => b.name && !b.name.includes('HEAD ->'));

  const safeBranch = branch?.trim();
  const isValidBranchRef = Boolean(
    safeBranch &&
      !safeBranch.startsWith('-') &&
      !/[\s~^:?*\\[\]@{]/.test(safeBranch) &&
      !safeBranch.includes('..')
  );

  const logArgs = isValidBranchRef
    ? [
        'log',
        safeBranch!,
        '--topo-order',
        '-n',
        '60',
        '--pretty=format:%H%x1f%h%x1f%P%x1f%s%x1f%an%x1f%ad%x1f%D',
        '--date=short'
      ]
    : [
        'log',
        '--all',
        '--topo-order',
        '-n',
        '60',
        '--pretty=format:%H%x1f%h%x1f%P%x1f%s%x1f%an%x1f%ad%x1f%D',
        '--date=short'
      ];

  const logRaw = runGit(logArgs) ?? '';
  const commits: GitCommitInfo[] = logRaw
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const [sha, shortSha, parentsRaw, message, author, date, refsRaw] = line.split('\x1f');
      const parents = (parentsRaw ?? '')
        .split(/\s+/)
        .map((p) => p.trim())
        .filter(Boolean);
      const refs = (refsRaw ?? '')
        .split(',')
        .map((r) => r.trim())
        .filter(Boolean);
      return {
        sha: sha ?? '',
        shortSha: shortSha ?? '',
        parents,
        message: message ?? '',
        author: author ?? '',
        date: date ?? '',
        refs
      };
    })
    .filter((c) => Boolean(c.sha));

  return {
    isGitRepo: true,
    currentBranch,
    upstream: upstream || null,
    ahead,
    behind,
    changedCount: changedFiles.length,
    branches,
    commits,
    changedFiles,
    changedEntries
  };
}

export function getTaskGitBranchDiff(
  task: Task | undefined,
  branchName: string
): {
  branch: string;
  baseBranch: string | null;
  tipSha: string;
  tipMessage: string;
  aheadCount: number;
  stat: string;
  diff: string;
} | null {
  if (!task) return null;
  const cleanBranch = branchName.trim();
  if (
    !cleanBranch ||
    cleanBranch.startsWith('-') ||
    /[\s~^:?*\\[\]@{]/.test(cleanBranch) ||
    cleanBranch.includes('..')
  ) {
    return null;
  }
  const cwd = resolveTaskGitCwd(task);
  const runGit = (args: string[]): string | null => {
    try {
      return execFileSync('git', args, {
        cwd,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: 8000
      });
    } catch {
      return null;
    }
  };

  const tipSha = runGit(['rev-parse', '--verify', cleanBranch])?.trim();
  if (!tipSha) return null;
  const tipMessage = runGit(['log', '-1', '--pretty=format:%s', tipSha])?.trim() ?? '';

  const baseCandidates = ['main', 'master', 'origin/main', 'origin/master'];
  let baseBranch: string | null = null;
  for (const candidate of baseCandidates) {
    if (candidate === cleanBranch) continue;
    if (runGit(['rev-parse', '--verify', candidate])?.trim()) {
      baseBranch = candidate;
      break;
    }
  }

  let aheadCount = 0;
  let stat = '';
  let diff = '';

  if (baseBranch) {
    const countRaw = runGit(['rev-list', '--count', `${baseBranch}..${cleanBranch}`])?.trim();
    aheadCount = Number.parseInt(countRaw ?? '0', 10) || 0;
    if (aheadCount > 0) {
      stat = (runGit(['diff', '--stat', `${baseBranch}...${cleanBranch}`]) ?? '').trim();
      diff = (runGit(['diff', '--no-color', `${baseBranch}...${cleanBranch}`]) ?? '').slice(
        0,
        120_000
      );
    }
  }

  if (!diff.trim()) {
    stat = (runGit(['show', '-m', '--first-parent', '--stat', '--oneline', tipSha]) ?? '').trim();
    diff = (runGit(['show', '-m', '--first-parent', '--patch', '--no-color', tipSha]) ?? '').slice(
      0,
      120_000
    );
  }

  return {
    branch: cleanBranch,
    baseBranch,
    tipSha,
    tipMessage,
    aheadCount,
    stat,
    diff
  };
}

export function getTaskGitCommitDiff(
  task: Task | undefined,
  sha: string
): { sha: string; stat: string; diff: string } | null {
  if (!task) return null;
  if (!/^[0-9a-f]{6,40}$/i.test(sha.trim())) return null;
  const cwd = resolveTaskGitCwd(task);
  try {
    const stat = execFileSync(
      'git',
      ['show', '-m', '--first-parent', '--stat', '--oneline', sha.trim()],
      {
        cwd,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: 8000
      }
    );
    const diff = execFileSync(
      'git',
      ['show', '-m', '--first-parent', '--patch', '--no-color', sha.trim()],
      {
        cwd,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: 8000
      }
    ).slice(0, 120_000);
    return { sha: sha.trim(), stat: stat.trim(), diff };
  } catch {
    return null;
  }
}

export function addPatternToTaskGitignore(
  task: Task | undefined,
  rawPattern: string
): { ok: true; added: boolean; pattern: string } {
  if (!task) throw new Error('Task not found');
  const cwd = resolveTaskGitCwd(task);
  const normalized = rawPattern.trim().replace(/\\/g, '/').replace(/^\.\//, '');
  if (
    !normalized ||
    /[\r\n]/.test(normalized) ||
    normalized.includes('..') ||
    normalized === '.git'
  ) {
    throw new Error('Invalid .gitignore pattern');
  }
  const gitignorePath = path.join(cwd, '.gitignore');
  const existing = fs.existsSync(gitignorePath) ? fs.readFileSync(gitignorePath, 'utf8') : '';
  const lines = existing.split(/\r?\n/).map((line) => line.trim());
  if (lines.includes(normalized)) {
    return { ok: true, added: false, pattern: normalized };
  }
  const prefix = existing.length > 0 && !existing.endsWith('\n') ? '\n' : '';
  fs.writeFileSync(gitignorePath, `${existing}${prefix}${normalized}\n`, 'utf8');
  return { ok: true, added: true, pattern: normalized };
}

export function getTaskGitFileHistory(
  task: Task | undefined,
  relPath: string,
  limit = 40
): {
  path: string;
  commits: Array<{ sha: string; shortSha: string; author: string; date: string; message: string }>;
} | null {
  if (!task) return null;
  const cwd = resolveTaskGitCwd(task);
  const normalized = relPath.trim().replace(/\\/g, '/').replace(/^\.\//, '');
  if (
    !normalized ||
    normalized.startsWith('-') ||
    normalized.includes('..') ||
    path.isAbsolute(normalized)
  ) {
    return null;
  }
  const bounded = Math.max(1, Math.min(200, Math.floor(limit) || 40));
  try {
    const raw = execFileSync(
      'git',
      [
        'log',
        '--follow',
        '-n',
        String(bounded),
        '--format=%H%x1f%h%x1f%an%x1f%aI%x1f%s',
        '--',
        normalized
      ],
      {
        cwd,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: 8000
      }
    );
    const commits = raw
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        const [sha = '', shortSha = '', author = '', date = '', message = ''] = line.split('\x1f');
        return { sha, shortSha, author, date, message };
      })
      .filter((item) => item.sha.length >= 6);
    return { path: normalized, commits };
  } catch {
    return { path: normalized, commits: [] };
  }
}

export function getTaskGitCommitFileDiff(
  task: Task | undefined,
  sha: string,
  relPath: string
): { sha: string; path: string; diff: string } | null {
  if (!task) return null;
  if (!/^[0-9a-f]{6,40}$/i.test(sha.trim())) return null;
  const normalized = relPath.trim().replace(/\\/g, '/').replace(/^\.\//, '');
  if (
    !normalized ||
    normalized.startsWith('-') ||
    normalized.includes('..') ||
    path.isAbsolute(normalized)
  ) {
    return null;
  }
  const cwd = resolveTaskGitCwd(task);
  try {
    const diff = execFileSync(
      'git',
      ['show', '-m', '--first-parent', '--patch', '--no-color', sha.trim(), '--', normalized],
      {
        cwd,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: 8000
      }
    ).slice(0, 120_000);
    return { sha: sha.trim(), path: normalized, diff };
  } catch {
    return null;
  }
}

export function applyTaskWorktreeGitHunk(
  task: Task | undefined,
  patch: string,
  action: GitHunkAction
): { ok: true; action: GitHunkAction } {
  if (!task) throw new Error('Task not found');
  return applyGitHunk(resolveTaskGitCwd(task), { patch, action });
}

export function runTaskGitAction(params: {
  task: Task | undefined;
  action: TaskGitAction;
  branchName?: string;
  extra?: string;
  onBranchOrMergeCompleted?: () => void;
}): { ok: boolean; output: string } {
  const { task, action, branchName, extra, onBranchOrMergeCompleted } = params;
  if (!task) throw new Error('Task not found');
  const cwd = resolveTaskGitCwd(task);
  const refArg = branchName?.trim() ?? '';
  const extraArg = extra?.trim() ?? '';
  const assertSafeRef = (val: string, label: string) => {
    if (!val || val.startsWith('-') || /[\s~^:?*\\[\]@{]/.test(val) || val.includes('..')) {
      throw new Error(`Invalid ${label}: ${val}`);
    }
    return val;
  };
  const args: string[] = [];
  if (action === 'fetch') {
    args.push('fetch', '--all', '--prune');
  } else if (action === 'pull') {
    args.push('pull');
  } else if (action === 'push') {
    const hasUpstream = (() => {
      try {
        execFileSync('git', ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}'], {
          cwd,
          stdio: ['ignore', 'pipe', 'pipe'],
          timeout: 4000
        });
        return true;
      } catch {
        return false;
      }
    })();
    if (hasUpstream) {
      args.push('push');
    } else {
      const curBranch = execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], {
        cwd,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: 4000
      }).trim();
      args.push('push', '-u', 'origin', curBranch || 'HEAD');
    }
  } else if (action === 'checkout') {
    args.push('checkout', assertSafeRef(refArg, 'branch name'));
  } else if (action === 'create-branch') {
    args.push('checkout', '-b', assertSafeRef(refArg, 'branch name'));
  } else if (action === 'create-branch-from') {
    args.push(
      'checkout',
      '-b',
      assertSafeRef(extraArg, 'new branch name'),
      assertSafeRef(refArg, 'base ref')
    );
  } else if (action === 'delete-branch') {
    args.push('branch', extraArg === 'force' ? '-D' : '-d', assertSafeRef(refArg, 'branch name'));
  } else if (action === 'rename-branch') {
    args.push(
      'branch',
      '-m',
      assertSafeRef(refArg, 'branch name'),
      assertSafeRef(extraArg, 'new branch name')
    );
  } else if (action === 'merge') {
    args.push('merge', '--no-edit', assertSafeRef(refArg, 'branch name'));
  } else if (action === 'rebase') {
    args.push('rebase', assertSafeRef(refArg, 'base branch'));
  } else if (action === 'cherry-pick') {
    args.push('cherry-pick', assertSafeRef(refArg, 'commit SHA'));
  } else if (action === 'revert') {
    args.push('revert', '--no-edit', assertSafeRef(refArg, 'commit SHA'));
  } else if (action === 'reset-soft') {
    args.push('reset', '--soft', assertSafeRef(refArg, 'commit SHA'));
  } else if (action === 'reset-mixed') {
    args.push('reset', '--mixed', assertSafeRef(refArg, 'commit SHA'));
  } else if (action === 'reset-hard') {
    args.push('reset', '--hard', assertSafeRef(refArg, 'commit SHA'));
  } else if (action === 'stage-file') {
    const safe = resolveSafeWorktreeTarget(task, refArg);
    if (!safe) throw new Error('Invalid file path');
    args.push('add', '--', safe.rel);
  } else if (action === 'unstage-file') {
    const safe = resolveSafeWorktreeTarget(task, refArg);
    if (!safe) throw new Error('Invalid file path');
    args.push('reset', 'HEAD', '--', safe.rel);
  } else if (action === 'discard-file') {
    const safe = resolveSafeWorktreeTarget(task, refArg);
    if (!safe) throw new Error('Invalid file path');
    const tracked = (() => {
      try {
        execFileSync('git', ['ls-files', '--error-unmatch', '--', safe.rel], {
          cwd,
          stdio: ['ignore', 'pipe', 'pipe'],
          timeout: 4000
        });
        return true;
      } catch {
        return false;
      }
    })();
    if (!tracked) {
      if (fs.existsSync(safe.resolved)) {
        fs.rmSync(safe.resolved, { recursive: true, force: false });
      }
      return { ok: true, output: `Removed untracked path ${safe.rel}` };
    }
    args.push('checkout', '--', safe.rel);
  } else if (action === 'stash-push') {
    args.push('stash', 'push', '-u', '-m', refArg || 'Phasor stash');
  } else if (action === 'stash-pop') {
    args.push('stash', 'pop');
  } else {
    throw new Error(`Unsupported git action: ${String(action)}`);
  }

  const out = execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 25_000
  });
  if (action === 'checkout' || action === 'create-branch' || action === 'merge') {
    onBranchOrMergeCompleted?.();
  }
  return { ok: true, output: out.trim() || `git ${args.join(' ')} succeeded` };
}

export function listTasksWorktrees(tasks: Task[]): WorktreeInfo[] {
  const changedCountByDir = new Map<string, number>();
  return tasks.map((task) => {
    const resolvedWorktree = path.resolve(task.worktreePath);
    const isolated = resolvedWorktree !== path.resolve(task.repoPath);
    const exists = fs.existsSync(resolvedWorktree);
    let changedFilesCount = 0;
    if (exists) {
      const cachedCount = changedCountByDir.get(resolvedWorktree);
      if (cachedCount !== undefined) {
        changedFilesCount = cachedCount;
      } else {
        changedFilesCount = listGitChangedFiles(resolvedWorktree).length;
        changedCountByDir.set(resolvedWorktree, changedFilesCount);
      }
    }
    return {
      taskId: task.id,
      taskTitle: task.title,
      taskStatus: task.status,
      repoPath: task.repoPath,
      branchName: task.branchName,
      worktreePath: task.worktreePath,
      isolated,
      exists,
      changedFilesCount
    };
  });
}

export function captureTaskDiff(task: Task | undefined): DiffResponse | null {
  if (!task) return null;
  const snap = captureGitDiff(task.worktreePath);
  return {
    taskId: task.id,
    branchName: task.branchName,
    worktreePath: task.worktreePath,
    stat: snap.stat,
    diff: snap.diff,
    changedFiles: snap.changedFiles
  };
}

export async function captureTaskDiffAsync(task: Task | undefined): Promise<DiffResponse | null> {
  if (!task) return null;
  const snap = await captureGitDiffAsync(task.worktreePath);
  return {
    taskId: task.id,
    branchName: task.branchName,
    worktreePath: task.worktreePath,
    stat: snap.stat,
    diff: snap.diff,
    changedFiles: snap.changedFiles
  };
}
