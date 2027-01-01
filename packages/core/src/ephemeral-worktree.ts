import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { AgentId, EphemeralWorktreeConvergence } from '@phasor/protocol';
import { isGitRepository, parsePorcelainStatusEntries, removeWorktree, slugify } from './worktree.js';

export interface EphemeralWorktreeHandle {
  runId: string;
  stepId?: string;
  agentId: AgentId;
  repoPath: string;
  parentWorktreePath: string;
  ephemeralPath: string;
  baselineSha: string;
}

const MAX_PATCH_BUFFER_BYTES = 32 * 1024 * 1024;
const MAX_DIFF_PREVIEW_CHARS = 3200;

function runGitText(args: string[], cwd: string): string {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: MAX_PATCH_BUFFER_BYTES,
    stdio: ['ignore', 'pipe', 'pipe']
  }).trim();
}

function runGitRawText(args: string[], cwd: string): string {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: MAX_PATCH_BUFFER_BYTES,
    stdio: ['ignore', 'pipe', 'pipe']
  }).replace(/[\r\n]+$/, '');
}

/**
 * Checks whether a workspace supports detached Git ephemeral worktrees
 * (valid Git working tree with at least one commit on HEAD).
 */
export function canProvisionEphemeralWorktree(worktreePath: string): boolean {
  if (!worktreePath || !isGitRepository(worktreePath)) {
    return false;
  }
  try {
    return Boolean(runGitText(['rev-parse', '--verify', 'HEAD'], worktreePath));
  } catch {
    return false;
  }
}

/**
 * Overlay uncommitted dirty/untracked files (and tracked deletions) from `parentWorktreePath`
 * onto a newly provisioned detached ephemeral worktree, committing a local detached baseline
 * commit if needed so `baselineSha` represents the exact pre-wave workspace state.
 */
function overlayDirtyParentBaseline(parentWorktreePath: string, ephemeralPath: string): string {
  const headSha = runGitText(['rev-parse', 'HEAD'], ephemeralPath);
  const statusOut = runGitRawText(
    ['-c', 'core.quotepath=false', 'status', '--porcelain', '--untracked-files=all'],
    parentWorktreePath
  );
  if (!statusOut.trim()) {
    return headSha;
  }

  const entries = parsePorcelainStatusEntries(statusOut);
  let mutated = false;

  for (const entry of entries) {
    const rel = entry.path.replace(/^"+|"+$/g, '');
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) continue;
    const srcAbs = path.resolve(parentWorktreePath, rel);
    const dstAbs = path.resolve(ephemeralPath, rel);
    if (!dstAbs.startsWith(path.resolve(ephemeralPath))) continue;

    if (fs.existsSync(srcAbs)) {
      const st = fs.lstatSync(srcAbs);
      if (st.isFile()) {
        fs.mkdirSync(path.dirname(dstAbs), { recursive: true });
        fs.copyFileSync(srcAbs, dstAbs);
        mutated = true;
      }
    } else if (fs.existsSync(dstAbs)) {
      fs.rmSync(dstAbs, { recursive: true, force: true });
      mutated = true;
    }
  }

  if (!mutated) {
    return headSha;
  }

  runGitText(['add', '-A'], ephemeralPath);
  const ephemDirty = runGitText(['status', '--porcelain'], ephemeralPath);
  if (!ephemDirty) {
    return headSha;
  }

  runGitText(
    [
      '-c',
      'user.name=Phasor Ephemeral Baseline',
      '-c',
      'user.email=ephemeral@phasor.local',
      '-c',
      'commit.gpgsign=false',
      'commit',
      '--no-verify',
      '-m',
      'chore: capture pre-wave dirty workspace baseline'
    ],
    ephemeralPath
  );
  return runGitText(['rev-parse', 'HEAD'], ephemeralPath);
}

/**
 * Provisions a temporary detached Git worktree (`--detach` at `parentWorktreePath`'s HEAD +
 * exact dirty working-tree overlay) for a concurrent `write` delegation step so parallel writers
 * never clobber each other's in-progress files.
 */
export function provisionEphemeralWriteWorktree(params: {
  repoPath: string;
  parentWorktreePath: string;
  worktreesRoot: string;
  batchId: string;
  runId: string;
  agentId: AgentId;
  stepId?: string;
}): EphemeralWorktreeHandle | null {
  const resolvedParent = path.resolve(params.parentWorktreePath);
  const resolvedRepo = path.resolve(params.repoPath || params.parentWorktreePath);
  if (!canProvisionEphemeralWorktree(resolvedParent)) {
    return null;
  }

  const parentHeadSha = runGitText(['rev-parse', 'HEAD'], resolvedParent);
  const ephemeralRoot = path.join(params.worktreesRoot, 'ephemeral');
  fs.mkdirSync(ephemeralRoot, { recursive: true });

  const batchShort = params.batchId.slice(0, 6);
  const runShort = params.runId.slice(0, 6);
  const stepSlug = slugify(params.stepId || params.agentId).slice(0, 18);
  const suffix = crypto.randomBytes(2).toString('hex');
  const ephemeralPath = path.join(ephemeralRoot, `${batchShort}-${stepSlug}-${runShort}-${suffix}`);

  try {
    runGitText(['worktree', 'add', '--detach', ephemeralPath, parentHeadSha], resolvedParent);
    const baselineSha = overlayDirtyParentBaseline(resolvedParent, ephemeralPath);
    return {
      runId: params.runId,
      stepId: params.stepId,
      agentId: params.agentId,
      repoPath: resolvedRepo,
      parentWorktreePath: resolvedParent,
      ephemeralPath,
      baselineSha
    };
  } catch {
    try {
      removeWorktree(resolvedRepo, ephemeralPath);
    } catch {
      // Ignore best-effort cleanup
    }
    return null;
  }
}

function resetParentIndexPaths(parentWorktreePath: string, relPaths: string[]): void {
  if (relPaths.length === 0) return;
  try {
    execFileSync('git', ['reset', '-q', 'HEAD', '--', ...relPaths], {
      cwd: parentWorktreePath,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    });
  } catch {
    for (const rel of relPaths) {
      try {
        execFileSync('git', ['rm', '-q', '--cached', '--', rel], {
          cwd: parentWorktreePath,
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe']
        });
      } catch {
        // Ignore untracked path reset errors
      }
    }
  }
}

/**
 * Captures an agent's net changes inside its ephemeral worktree relative to `baselineSha`,
 * converges them atomically into `parentWorktreePath` via 3-way Git apply (`--3way`), rolls
 * back cleanly without leaving conflict markers if a line-level conflict occurs (saving the
 * full `.patch` file for coordinator reconciliation), and removes the ephemeral worktree.
 */
export function convergeEphemeralWriteWorktree(params: {
  handle: EphemeralWorktreeHandle;
  patchesDir: string;
  skipApply?: boolean;
}): EphemeralWorktreeConvergence {
  const { handle, patchesDir, skipApply } = params;
  const baseResult: EphemeralWorktreeConvergence = {
    runId: handle.runId,
    stepId: handle.stepId,
    agentId: handle.agentId,
    ephemeralPath: handle.ephemeralPath,
    baselineSha: handle.baselineSha,
    mergeStatus: 'skipped',
    changedFiles: [],
    conflictFiles: [],
    stat: '',
    diffPreview: '',
    savedPatchPath: null
  };

  if (!fs.existsSync(handle.ephemeralPath)) {
    return baseResult;
  }

  try {
    if (skipApply) {
      return { ...baseResult, mergeStatus: 'skipped' };
    }

    // Stage all work inside the ephemeral worktree so both committed and uncommitted edits
    // (including newly created files, binary files, and deletions) are captured vs baselineSha.
    runGitText(['add', '-A'], handle.ephemeralPath);

    const changedFilesOut = runGitRawText(
      ['-c', 'core.quotepath=false', 'diff', '--cached', '--name-only', handle.baselineSha],
      handle.ephemeralPath
    );
    const changedFiles = changedFilesOut
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (changedFiles.length === 0) {
      return { ...baseResult, mergeStatus: 'no_changes' };
    }

    const stat = runGitText(
      ['diff', '--cached', '--stat', handle.baselineSha],
      handle.ephemeralPath
    );
    const patchBuffer = execFileSync(
      'git',
      ['diff', '--cached', '--binary', '--full-index', handle.baselineSha],
      {
        cwd: handle.ephemeralPath,
        windowsHide: true,
        maxBuffer: MAX_PATCH_BUFFER_BYTES,
        stdio: ['ignore', 'pipe', 'pipe']
      }
    );

    const patchText = patchBuffer.toString('utf8');
    const diffPreview =
      patchText.length <= MAX_DIFF_PREVIEW_CHARS
        ? patchText.trim()
        : `${patchText.slice(0, MAX_DIFF_PREVIEW_CHARS).trimEnd()}\n…(patch truncated)…`;

    if (patchBuffer.length === 0) {
      return { ...baseResult, mergeStatus: 'no_changes' };
    }

    // Snapshot target files in parentWorktreePath before attempting 3-way convergence
    // so any true line-level conflict can be rolled back atomically with zero `<<<<<<<` residue.
    const preApplySnapshot = new Map<string, Buffer | null>();
    const existingChangedPaths: string[] = [];
    for (const rel of changedFiles) {
      const absTarget = path.resolve(handle.parentWorktreePath, rel);
      if (!absTarget.startsWith(handle.parentWorktreePath)) continue;
      if (fs.existsSync(absTarget) && fs.lstatSync(absTarget).isFile()) {
        preApplySnapshot.set(rel, fs.readFileSync(absTarget));
        existingChangedPaths.push(rel);
      } else {
        preApplySnapshot.set(rel, null);
      }
    }

    // Align parent index with current working tree for target files so `git apply --3way`
    // can 3-way merge smoothly even when an earlier sibling writer already modified lines in the same file.
    if (existingChangedPaths.length > 0) {
      try {
        execFileSync('git', ['add', '--', ...existingChangedPaths], {
          cwd: handle.parentWorktreePath,
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe']
        });
      } catch {
        // Proceed even if staging a path fails
      }
    }

    try {
      execFileSync('git', ['apply', '--3way', '--whitespace=nowarn', '-'], {
        cwd: handle.parentWorktreePath,
        input: patchBuffer,
        windowsHide: true,
        maxBuffer: MAX_PATCH_BUFFER_BYTES,
        stdio: ['pipe', 'pipe', 'pipe']
      });

      // Unstage converged files back to unstaged working-tree edits so `git diff HEAD` and
      // the workbench Git panel display them cleanly without forcing staged index state.
      resetParentIndexPaths(handle.parentWorktreePath, changedFiles);

      return {
        ...baseResult,
        mergeStatus: 'clean',
        changedFiles,
        stat,
        diffPreview
      };
    } catch {
      // Detect which files conflicted before restoring clean pre-apply bytes & index
      let conflictFiles: string[] = [];
      try {
        const unmergedOut = runGitRawText(
          ['-c', 'core.quotepath=false', 'diff', '--name-only', '--diff-filter=U'],
          handle.parentWorktreePath
        );
        conflictFiles = unmergedOut
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean);
      } catch {
        conflictFiles = [];
      }
      if (conflictFiles.length === 0) {
        conflictFiles = [...changedFiles];
      }

      // Restore exact pre-apply bytes and clear any unmerged index entries
      resetParentIndexPaths(handle.parentWorktreePath, changedFiles);
      for (const [rel, prevBuf] of preApplySnapshot.entries()) {
        const absTarget = path.resolve(handle.parentWorktreePath, rel);
        if (prevBuf === null) {
          if (fs.existsSync(absTarget)) {
            fs.rmSync(absTarget, { recursive: true, force: true });
          }
        } else {
          fs.mkdirSync(path.dirname(absTarget), { recursive: true });
          fs.writeFileSync(absTarget, prevBuf);
        }
      }

      fs.mkdirSync(patchesDir, { recursive: true });
      const patchFileName = `${handle.agentId}-${(handle.stepId || 'step').replace(/[^a-zA-Z0-9_-]+/g, '-')}-${handle.runId.slice(0, 8)}.patch`;
      const savedPatchPath = path.join(patchesDir, patchFileName);
      fs.writeFileSync(savedPatchPath, patchBuffer);

      return {
        ...baseResult,
        mergeStatus: 'conflict',
        changedFiles,
        conflictFiles,
        stat,
        diffPreview,
        savedPatchPath
      };
    }
  } finally {
    removeWorktree(handle.repoPath, handle.ephemeralPath);
  }
}

/**
 * Rewrites file paths pointing inside a temporary ephemeral worktree back to the parent
 * workspace path so UI `#L` line-jumps and Artifact records always resolve after cleanup.
 */
export function normalizeEphemeralPathReference(
  rawPath: string,
  ephemeralPath: string,
  parentWorktreePath: string
): string {
  if (!rawPath || !ephemeralPath || !parentWorktreePath) return rawPath;
  if (!path.isAbsolute(rawPath)) return rawPath;
  const resolvedRaw = path.resolve(rawPath);
  const resolvedEphem = path.resolve(ephemeralPath);
  const isWin = process.platform === 'win32';
  const normRaw = isWin ? resolvedRaw.toLowerCase() : resolvedRaw;
  const normEphem = isWin ? resolvedEphem.toLowerCase() : resolvedEphem;
  if (normRaw === normEphem) {
    return path.resolve(parentWorktreePath);
  }
  const prefix = normEphem.endsWith(path.sep) ? normEphem : `${normEphem}${path.sep}`;
  if (normRaw.startsWith(prefix)) {
    const rel = resolvedRaw.slice(prefix.length);
    return path.join(path.resolve(parentWorktreePath), rel);
  }
  return rawPath;
}
