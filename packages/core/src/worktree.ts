import { execFile, execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface WorktreeProvisionResult {
  branchName: string;
  worktreePath: string;
  isGitRepo: boolean;
  isolated: boolean;
  fallbackWarning?: string;
}

export interface GitDiffSnapshot {
  stat: string;
  diff: string;
  changedFiles: string[];
}

function runGit(args: string[], cwd: string): string {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 10 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe']
  }).trim();
}

function runGitRaw(args: string[], cwd: string): string {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 10 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe']
  }).replace(/[\r\n]+$/, '');
}

async function runGitAsync(args: string[], cwd: string): Promise<string> {
  const { stdout } = await execFileAsync('git', args, {
    cwd,
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 10 * 1024 * 1024
  });
  return stdout.trim();
}

async function runGitRawAsync(args: string[], cwd: string): Promise<string> {
  const { stdout } = await execFileAsync('git', args, {
    cwd,
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 10 * 1024 * 1024
  });
  return stdout.replace(/[\r\n]+$/, '');
}

export function parsePorcelainStatusEntries(
  statusOut: string
): Array<{ status: string; path: string }> {
  const entries: Array<{ status: string; path: string }> = [];
  for (const line of statusOut.split(/\r?\n/)) {
    if (line.length < 4) continue;
    const statusCode = line.slice(0, 2);
    let filePart = line.slice(3).trim();
    if (!filePart) continue;
    // For renames/copies ("R  old -> new"), record the destination path
    if ((statusCode.includes('R') || statusCode.includes('C')) && filePart.includes(' -> ')) {
      filePart = filePart.split(' -> ').pop()?.trim() ?? filePart;
    }
    if (filePart) {
      entries.push({
        status: statusCode.trim() || 'M',
        path: filePart
      });
    }
  }
  return entries;
}

function parsePorcelainStatusFiles(statusOut: string): string[] {
  const changedFiles = new Set<string>();
  for (const entry of parsePorcelainStatusEntries(statusOut)) {
    changedFiles.add(entry.path);
  }
  return Array.from(changedFiles);
}

export async function isGitRepositoryAsync(dirPath: string): Promise<boolean> {
  if (!fs.existsSync(dirPath)) return false;
  try {
    const out = await runGitAsync(['rev-parse', '--is-inside-work-tree'], dirPath);
    return out === 'true';
  } catch {
    return false;
  }
}

export function isGitRepository(dirPath: string): boolean {
  if (!fs.existsSync(dirPath)) return false;
  try {
    const out = runGit(['rev-parse', '--is-inside-work-tree'], dirPath);
    return out === 'true';
  } catch {
    return false;
  }
}

export function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 28) || 'task'
  );
}

export function listRepoGitBranches(repoPath: string): {
  isGitRepo: boolean;
  currentBranch: string;
  branches: string[];
} {
  const resolvedRepo = path.resolve(repoPath);
  if (!isGitRepository(resolvedRepo)) {
    return { isGitRepo: false, currentBranch: '', branches: [] };
  }
  let currentBranch = '';
  try {
    currentBranch = runGit(['rev-parse', '--abbrev-ref', 'HEAD'], resolvedRepo);
  } catch {
    currentBranch = 'HEAD';
  }
  const branches: string[] = [];
  try {
    const raw = runGit(['for-each-ref', '--format=%(refname:short)', 'refs/heads/'], resolvedRepo);
    for (const line of raw.split(/\r?\n/)) {
      const name = line.trim();
      if (name) branches.push(name);
    }
  } catch {
    if (currentBranch && currentBranch !== 'HEAD') {
      branches.push(currentBranch);
    }
  }
  return { isGitRepo: true, currentBranch, branches };
}

export function provisionWorktree(params: {
  repoPath: string;
  taskId: string;
  title: string;
  worktreesRoot: string;
  useWorktree: boolean;
  branchPrefix?: string;
  baseBranch?: string | null;
}): WorktreeProvisionResult {
  const resolvedRepo = path.resolve(params.repoPath);
  fs.mkdirSync(resolvedRepo, { recursive: true });

  const gitRepo = isGitRepository(resolvedRepo);
  let hasCommits = false;
  if (gitRepo) {
    try {
      hasCommits = Boolean(runGit(['rev-parse', '--verify', 'HEAD'], resolvedRepo));
    } catch {
      hasCommits = false;
    }
  }

  const cleanBaseBranch =
    typeof params.baseBranch === 'string' &&
    params.baseBranch.trim() &&
    !/[\r\n]/.test(params.baseBranch) &&
    !params.baseBranch.trim().startsWith('-')
      ? params.baseBranch.trim()
      : null;

  if (!gitRepo || !params.useWorktree || !hasCommits) {
    let branchName = 'workspace';
    if (gitRepo) {
      if (cleanBaseBranch) {
        try {
          const cur = runGit(['rev-parse', '--abbrev-ref', 'HEAD'], resolvedRepo);
          if (cur !== cleanBaseBranch) {
            runGit(['checkout', cleanBaseBranch], resolvedRepo);
          }
        } catch {
          // Keep current branch if checkout fails (e.g., dirty working tree)
        }
      }
      try {
        branchName = runGit(['rev-parse', '--abbrev-ref', 'HEAD'], resolvedRepo);
      } catch {
        branchName = 'HEAD';
      }
    }
    return {
      branchName,
      worktreePath: resolvedRepo,
      isGitRepo: gitRepo,
      isolated: false
    };
  }

  fs.mkdirSync(params.worktreesRoot, { recursive: true });
  const shortId = params.taskId.slice(0, 8);
  const slug = slugify(params.title);
  const rawPrefix = (params.branchPrefix ?? 'task/').trim() || 'task/';
  const normalizedPrefix =
    rawPrefix.endsWith('/') || rawPrefix.endsWith('-') ? rawPrefix : `${rawPrefix}/`;
  const leafName =
    slug === 'task' && normalizedPrefix.toLowerCase() === 'task/' ? shortId : `${slug}-${shortId}`;
  const branchName = `${normalizedPrefix}${leafName}`;
  const worktreePath = path.join(params.worktreesRoot, `${slug}-${shortId}`);

  const attemptWorktreeAdd = (
    targetBranchName: string,
    targetPath: string
  ): WorktreeProvisionResult => {
    const addArgs = ['worktree', 'add', '-b', targetBranchName, targetPath];
    if (cleanBaseBranch) {
      addArgs.push(cleanBaseBranch);
    }
    runGit(addArgs, resolvedRepo);
    return {
      branchName: targetBranchName,
      worktreePath: targetPath,
      isGitRepo: true,
      isolated: true
    };
  };

  try {
    return attemptWorktreeAdd(branchName, worktreePath);
  } catch (firstErr) {
    // Retry once with a unique suffix in case the branch or directory name collided
    const retrySuffix = crypto.randomBytes(2).toString('hex');
    const retryBranch = `${branchName}-${retrySuffix}`;
    const retryPath = `${worktreePath}-${retrySuffix}`;
    try {
      return attemptWorktreeAdd(retryBranch, retryPath);
    } catch (retryErr) {
      let actualBranch = 'HEAD';
      try {
        const detected = runGit(['rev-parse', '--abbrev-ref', 'HEAD'], resolvedRepo);
        if (detected) actualBranch = detected;
      } catch {
        actualBranch = 'HEAD';
      }
      const errDetail =
        (retryErr instanceof Error ? retryErr.message : String(retryErr)) ||
        (firstErr instanceof Error ? firstErr.message : String(firstErr));
      const compactErr = errDetail.replace(/\s+/g, ' ').trim().slice(0, 220);
      return {
        branchName: actualBranch,
        worktreePath: resolvedRepo,
        isGitRepo: true,
        isolated: false,
        fallbackWarning: `Isolated Git worktree creation failed; running directly on repository checkout (${actualBranch}). Reason: ${compactErr}`
      };
    }
  }
}

export function removeWorktree(repoPath: string, worktreePath: string): void {
  if (path.resolve(repoPath) === path.resolve(worktreePath)) return;
  if (!fs.existsSync(worktreePath)) return;
  try {
    runGit(['worktree', 'remove', '--force', worktreePath], repoPath);
  } catch {
    try {
      fs.rmSync(worktreePath, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors
    }
  }
}

export function listGitChangedFiles(worktreePath: string): string[] {
  if (!worktreePath || !fs.existsSync(worktreePath)) return [];
  try {
    const statusOut = runGitRaw(
      ['-c', 'core.quotepath=false', 'status', '--porcelain'],
      worktreePath
    );
    return parsePorcelainStatusFiles(statusOut);
  } catch {
    return [];
  }
}

export function captureGitDiff(worktreePath: string): GitDiffSnapshot {
  if (!isGitRepository(worktreePath)) {
    return {
      stat: 'Not a Git repository',
      diff: '',
      changedFiles: []
    };
  }

  let hasHead = false;
  try {
    hasHead = Boolean(runGit(['rev-parse', '--verify', 'HEAD'], worktreePath));
  } catch {
    hasHead = false;
  }

  let stat = '';
  let diff = '';

  try {
    stat = hasHead
      ? runGit(['diff', '--stat', 'HEAD'], worktreePath)
      : [runGit(['diff', '--stat', '--cached'], worktreePath), runGit(['diff', '--stat'], worktreePath)]
          .filter(Boolean)
          .join('\n');
  } catch {
    stat = '';
  }

  try {
    diff = hasHead
      ? runGit(['diff', 'HEAD'], worktreePath)
      : [runGit(['diff', '--cached'], worktreePath), runGit(['diff'], worktreePath)]
          .filter(Boolean)
          .join('\n');
  } catch {
    diff = '';
  }

  let changedFiles: string[] = [];
  try {
    const statusOut = runGitRaw(
      ['-c', 'core.quotepath=false', 'status', '--porcelain'],
      worktreePath
    );
    changedFiles = parsePorcelainStatusFiles(statusOut);
  } catch {
    // Ignore status errors
  }

  return {
    stat:
      stat ||
      (changedFiles.length > 0 ? `${changedFiles.length} file(s) changed` : 'Working tree clean'),
    diff,
    changedFiles
  };
}

/**
 * Captures BOTH uncommitted working-tree edits AND committed branch changes relative to
 * `baseBranch` (e.g. a supervisor parent branch), so an inspecting coordinator sees every
 * change made by an isolated worker regardless of whether the worker already committed.
 */
export function captureWorktreeComparisonDiff(
  worktreePath: string,
  baseBranch?: string | null
): GitDiffSnapshot {
  const working = captureGitDiff(worktreePath);
  if (!isGitRepository(worktreePath) || !baseBranch?.trim()) {
    return working;
  }
  const cleanBase = baseBranch.trim();
  try {
    const mergeBase = runGit(['merge-base', cleanBase, 'HEAD'], worktreePath);
    if (!mergeBase) return working;
    const committedFilesOut = runGitRaw(
      ['-c', 'core.quotepath=false', 'diff', '--name-only', `${mergeBase}..HEAD`],
      worktreePath
    );
    const committedFiles = committedFilesOut
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (committedFiles.length === 0) return working;

    const committedStat = runGit(['diff', '--stat', `${mergeBase}..HEAD`], worktreePath);
    const committedDiff = runGit(['diff', `${mergeBase}..HEAD`], worktreePath);
    const mergedFiles = Array.from(new Set([...committedFiles, ...working.changedFiles]));
    const statParts: string[] = [];
    if (committedStat) statParts.push(`[Committed vs ${cleanBase}]\n${committedStat}`);
    if (working.changedFiles.length > 0 && working.stat) {
      statParts.push(`[Uncommitted Working Tree]\n${working.stat}`);
    }
    const diffParts: string[] = [];
    if (committedDiff) diffParts.push(committedDiff);
    if (working.diff) diffParts.push(working.diff);
    return {
      stat:
        statParts.join('\n\n') ||
        (mergedFiles.length > 0 ? `${mergedFiles.length} file(s) changed` : 'Working tree clean'),
      diff: diffParts.join('\n\n'),
      changedFiles: mergedFiles
    };
  } catch {
    return working;
  }
}

export function commitWorktreeChanges(params: {
  worktreePath: string;
  message: string;
  authorName?: string;
  authorEmail?: string;
}): { commitSha: string; summary: string } {
  if (!isGitRepository(params.worktreePath)) {
    throw new Error('Target directory is not a Git repository.');
  }
  const msg = params.message.trim();
  if (!msg) {
    throw new Error('Commit message cannot be empty.');
  }

  runGit(['add', '-A'], params.worktreePath);
  const statusOut = runGit(['status', '--porcelain'], params.worktreePath);
  if (!statusOut) {
    throw new Error('No changes to commit.');
  }

  const commitArgs: string[] = [];
  if (params.authorName?.trim()) {
    commitArgs.push('-c', `user.name=${params.authorName.trim()}`);
  }
  if (params.authorEmail?.trim()) {
    commitArgs.push('-c', `user.email=${params.authorEmail.trim()}`);
  }
  commitArgs.push('commit', '-m', msg);

  const summary = runGit(commitArgs, params.worktreePath);
  const commitSha = runGit(['rev-parse', '--short', 'HEAD'], params.worktreePath);
  return { commitSha, summary };
}

export async function captureGitDiffAsync(worktreePath: string): Promise<GitDiffSnapshot> {
  if (!(await isGitRepositoryAsync(worktreePath))) {
    return {
      stat: 'Not a Git repository',
      diff: '',
      changedFiles: []
    };
  }

  let hasHead = false;
  try {
    hasHead = Boolean(await runGitAsync(['rev-parse', '--verify', 'HEAD'], worktreePath));
  } catch {
    hasHead = false;
  }

  const [statRes, diffRes, cachedStatRes, cachedDiffRes, statusRes] = await Promise.allSettled([
    runGitAsync(hasHead ? ['diff', '--stat', 'HEAD'] : ['diff', '--stat'], worktreePath),
    runGitAsync(hasHead ? ['diff', 'HEAD'] : ['diff'], worktreePath),
    hasHead ? Promise.resolve('') : runGitAsync(['diff', '--stat', '--cached'], worktreePath),
    hasHead ? Promise.resolve('') : runGitAsync(['diff', '--cached'], worktreePath),
    runGitRawAsync(['-c', 'core.quotepath=false', 'status', '--porcelain'], worktreePath)
  ]);

  const stat = hasHead
    ? statRes.status === 'fulfilled'
      ? statRes.value
      : ''
    : [
        cachedStatRes.status === 'fulfilled' ? cachedStatRes.value : '',
        statRes.status === 'fulfilled' ? statRes.value : ''
      ]
        .filter(Boolean)
        .join('\n');
  const diff = hasHead
    ? diffRes.status === 'fulfilled'
      ? diffRes.value
      : ''
    : [
        cachedDiffRes.status === 'fulfilled' ? cachedDiffRes.value : '',
        diffRes.status === 'fulfilled' ? diffRes.value : ''
      ]
        .filter(Boolean)
        .join('\n');
  const changedFiles =
    statusRes.status === 'fulfilled' ? parsePorcelainStatusFiles(statusRes.value) : [];

  return {
    stat:
      stat ||
      (changedFiles.length > 0 ? `${changedFiles.length} file(s) changed` : 'Working tree clean'),
    diff,
    changedFiles
  };
}

export async function commitWorktreeChangesAsync(params: {
  worktreePath: string;
  message: string;
  authorName?: string;
  authorEmail?: string;
}): Promise<{ commitSha: string; summary: string }> {
  if (!(await isGitRepositoryAsync(params.worktreePath))) {
    throw new Error('Target directory is not a Git repository.');
  }
  const msg = params.message.trim();
  if (!msg) {
    throw new Error('Commit message cannot be empty.');
  }

  await runGitAsync(['add', '-A'], params.worktreePath);
  const statusOut = await runGitAsync(['status', '--porcelain'], params.worktreePath);
  if (!statusOut) {
    throw new Error('No changes to commit.');
  }

  const commitArgs: string[] = [];
  if (params.authorName?.trim()) {
    commitArgs.push('-c', `user.name=${params.authorName.trim()}`);
  }
  if (params.authorEmail?.trim()) {
    commitArgs.push('-c', `user.email=${params.authorEmail.trim()}`);
  }
  commitArgs.push('commit', '-m', msg);

  const summary = await runGitAsync(commitArgs, params.worktreePath);
  const commitSha = await runGitAsync(['rev-parse', '--short', 'HEAD'], params.worktreePath);
  return { commitSha, summary };
}

export interface MergeWorktreeIntoBranchParams {
  repoPath: string;
  worktreePath: string;
  sourceBranch: string;
  targetRepoPath: string;
  targetBranch?: string;
  autoCommitDirty?: boolean;
  commitMessage?: string;
  cleanupWorktree?: boolean;
}

export interface MergeWorktreeIntoBranchResult {
  ok: boolean;
  sourceBranch: string;
  targetBranch: string;
  mergedCommit: string | null;
  cleanedWorktree: boolean;
  message: string;
}

function isSafeBranchName(name: string): boolean {
  const trimmed = name.trim();
  return Boolean(trimmed) && !trimmed.startsWith('-') && !/[\r\n\0]/.test(trimmed);
}

/**
 * Safely merges a worktree's branch into a target branch inside `targetRepoPath`
 * (e.g. main repository or parent worktree), auto-committing dirty worktree edits
 * if requested, aborting cleanly on conflict, and preserving the merged branch.
 */
export function mergeWorktreeIntoBranch(
  params: MergeWorktreeIntoBranchParams
): MergeWorktreeIntoBranchResult {
  const resolvedWorktree = path.resolve(params.worktreePath);
  const resolvedTargetRepo = path.resolve(params.targetRepoPath);
  const resolvedMainRepo = path.resolve(params.repoPath);

  if (!isGitRepository(resolvedWorktree) || !isGitRepository(resolvedTargetRepo)) {
    throw new Error('Worktree or target repository is not a valid Git repository.');
  }

  let sourceBranch = params.sourceBranch.trim();
  try {
    const liveBranch = runGit(['rev-parse', '--abbrev-ref', 'HEAD'], resolvedWorktree);
    if (liveBranch && liveBranch !== 'HEAD') {
      sourceBranch = liveBranch;
    }
  } catch {
    // Keep provided sourceBranch
  }
  if (!isSafeBranchName(sourceBranch)) {
    throw new Error(`Invalid source branch: ${sourceBranch}`);
  }

  // Determine target branch (explicit, or current branch of target repo, preferring main/master)
  let targetBranch = params.targetBranch?.trim() || '';
  if (!targetBranch) {
    try {
      const targetHead = runGit(['rev-parse', '--abbrev-ref', 'HEAD'], resolvedTargetRepo);
      if (targetHead && targetHead !== 'HEAD') {
        targetBranch = targetHead;
      }
    } catch {
      // Fallback below
    }
  }
  if (!targetBranch) {
    const repoInfo = listRepoGitBranches(resolvedTargetRepo);
    targetBranch = repoInfo.branches.includes('main')
      ? 'main'
      : repoInfo.branches.includes('master')
        ? 'master'
        : repoInfo.currentBranch || 'main';
  }
  if (!isSafeBranchName(targetBranch)) {
    throw new Error(`Invalid target branch: ${targetBranch}`);
  }
  if (sourceBranch === targetBranch) {
    throw new Error(`Source and target branch are the same (${sourceBranch}).`);
  }

  // Step 1: Handle uncommitted changes in the source worktree
  const sourceStatus = runGit(['status', '--porcelain'], resolvedWorktree);
  if (sourceStatus) {
    if (params.autoCommitDirty !== false) {
      const msg =
        params.commitMessage?.trim() || `chore: commit worktree changes (${sourceBranch})`;
      runGit(['add', '-A'], resolvedWorktree);
      runGit(['commit', '-m', msg], resolvedWorktree);
    } else {
      throw new Error(
        `Worktree (${sourceBranch}) has uncommitted changes. Please commit them before merging.`
      );
    }
  }

  // Step 2: Ensure target repository has no tracked uncommitted changes so we never clobber user work
  // (unrelated untracked scratch files are allowed; git merge itself safely aborts if an untracked path collides).
  const targetStatus = runGit(
    ['status', '--porcelain', '--untracked-files=no'],
    resolvedTargetRepo
  );
  if (targetStatus) {
    throw new Error(
      `Target workspace (${resolvedTargetRepo}) has uncommitted changes. Please commit or stash them before merging.`
    );
  }

  // Step 3: Checkout targetBranch in targetRepoPath if needed
  const currentTargetBranch = runGit(['rev-parse', '--abbrev-ref', 'HEAD'], resolvedTargetRepo);
  if (currentTargetBranch !== targetBranch) {
    try {
      runGit(['checkout', targetBranch], resolvedTargetRepo);
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      throw new Error(`Failed to checkout target branch "${targetBranch}": ${detail}`);
    }
  }

  // Step 4: Merge sourceBranch into targetBranch with --no-ff (abort cleanly on conflict)
  let mergedCommit: string | null = null;
  try {
    runGit(
      ['merge', '--no-ff', sourceBranch, '-m', `merge: ${sourceBranch} into ${targetBranch}`],
      resolvedTargetRepo
    );
    mergedCommit = runGit(['rev-parse', '--short', 'HEAD'], resolvedTargetRepo);
  } catch (err) {
    let conflictFiles: string[] = [];
    try {
      const unmerged = runGit(['diff', '--name-only', '--diff-filter=U'], resolvedTargetRepo);
      conflictFiles = unmerged
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
    } catch {
      // Ignore
    }
    try {
      runGit(['merge', '--abort'], resolvedTargetRepo);
    } catch {
      // Ignore if not in merge state
    }
    if (
      currentTargetBranch &&
      currentTargetBranch !== 'HEAD' &&
      currentTargetBranch !== targetBranch
    ) {
      try {
        runGit(['checkout', currentTargetBranch], resolvedTargetRepo);
      } catch {
        // Ignore branch restore errors
      }
    }
    const conflictSummary =
      conflictFiles.length > 0
        ? `Merge conflicts in: ${conflictFiles.slice(0, 6).join(', ')}`
        : err instanceof Error
          ? err.message
          : String(err);
    throw new Error(`Merge aborted to keep target branch clean. ${conflictSummary}`);
  }

  // Step 5: Optionally clean up the temporary worktree directory (preserving the Git branch)
  let cleanedWorktree = false;
  if (params.cleanupWorktree && resolvedWorktree !== resolvedTargetRepo) {
    try {
      removeWorktree(resolvedMainRepo, resolvedWorktree);
      cleanedWorktree = true;
    } catch {
      cleanedWorktree = false;
    }
  }

  return {
    ok: true,
    sourceBranch,
    targetBranch,
    mergedCommit,
    cleanedWorktree,
    message: `Merged ${sourceBranch} into ${targetBranch}${mergedCommit ? ` (${mergedCommit})` : ''}${cleanedWorktree ? ' and cleaned up worktree' : ''}.`
  };
}

export type GitHunkAction = 'stage' | 'unstage' | 'discard';

export function applyGitHunk(
  cwd: string,
  params: { patch: string; action: GitHunkAction }
): { ok: true; action: GitHunkAction } {
  const rawPatch = params.patch.replace(/\r\n/g, '\n');
  if (!rawPatch.trim() || !rawPatch.includes('@@')) {
    throw new Error('Invalid hunk patch payload.');
  }
  if (rawPatch.length > 512_000) {
    throw new Error('Hunk patch payload too large.');
  }
  const normalizedPatch = rawPatch.endsWith('\n') ? rawPatch : `${rawPatch}\n`;

  const args =
    params.action === 'stage'
      ? ['apply', '--cached', '--unidiff-zero', '--whitespace=nowarn', '-']
      : params.action === 'unstage'
        ? ['apply', '--cached', '-R', '--unidiff-zero', '--whitespace=nowarn', '-']
        : ['apply', '-R', '--unidiff-zero', '--whitespace=nowarn', '-'];

  execFileSync('git', args, {
    cwd,
    input: normalizedPatch,
    encoding: 'utf8',
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe']
  });

  return { ok: true, action: params.action };
}
