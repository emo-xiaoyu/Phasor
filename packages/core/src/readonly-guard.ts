import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const IGNORED_GUARD_DIRS = new Set([
  '.git',
  '.hg',
  '.svn',
  'node_modules',
  'dist',
  'build',
  'release',
  'out',
  '.next',
  '.nuxt',
  '.turbo',
  '.cache',
  'target',
  'coverage',
  '__pycache__',
  '.venv',
  'venv',
  '.pytest_cache',
  '.mypy_cache',
  '.phasor-output'
]);

export interface ReadOnlyFileSnapshotEntry {
  relPath: string;
  size: number;
  mtimeMs: number;
  sha256: string;
  inlineContent: Buffer | null;
}

export interface ReadOnlyWorkspaceSnapshot {
  rootPath: string;
  files: Map<string, ReadOnlyFileSnapshotEntry>;
  dirs: Set<string>;
  complete: boolean;
}

export interface ReadOnlyRollbackReport {
  violated: boolean;
  restoredModified: string[];
  restoredDeleted: string[];
  removedCreated: string[];
}

function sha256Buffer(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function walkWorkspaceFiles(
  rootPath: string,
  maxFiles: number,
  onFile: (relPath: string, absPath: string, stat: fs.Stats) => void,
  onDir: (relDir: string) => void
): boolean {
  let count = 0;
  const stack: string[] = [''];

  while (stack.length > 0) {
    const relDir = stack.pop()!;
    const absDir = relDir ? path.join(rootPath, relDir) : rootPath;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(absDir, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const ent of entries) {
      if (ent.isSymbolicLink()) continue;
      const childRel = relDir ? `${relDir}/${ent.name}` : ent.name;
      const childAbs = path.join(absDir, ent.name);
      if (ent.isDirectory()) {
        if (IGNORED_GUARD_DIRS.has(ent.name) || ent.name.startsWith('.phasor')) continue;
        onDir(childRel);
        stack.push(childRel);
      } else if (ent.isFile()) {
        count += 1;
        if (count > maxFiles) {
          return false;
        }
        try {
          const st = fs.statSync(childAbs);
          onFile(childRel, childAbs, st);
        } catch {
          // Ignore transient vanished file
        }
      }
    }
  }
  return true;
}

/**
 * Captures a fast pre-run integrity snapshot of a workspace directory before launching
 * a `capability: "readOnly"` delegated agent so any unauthorized file writes, edits, or
 * deletions can be detected and rolled back byte-for-byte immediately when the run ends.
 */
export function captureReadOnlyWorkspaceSnapshot(
  worktreePath: string,
  opts?: { maxFiles?: number; maxInlineFileBytes?: number }
): ReadOnlyWorkspaceSnapshot | null {
  if (!worktreePath || !fs.existsSync(worktreePath)) return null;
  const rootPath = path.resolve(worktreePath);
  const maxFiles = opts?.maxFiles ?? 2500;
  const maxInlineBytes = opts?.maxInlineFileBytes ?? 512 * 1024;
  const files = new Map<string, ReadOnlyFileSnapshotEntry>();
  const dirs = new Set<string>();

  const complete = walkWorkspaceFiles(
    rootPath,
    maxFiles,
    (relPath, absPath, stat) => {
      try {
        const buf = fs.readFileSync(absPath);
        files.set(relPath, {
          relPath,
          size: stat.size,
          mtimeMs: stat.mtimeMs,
          sha256: sha256Buffer(buf),
          inlineContent: stat.size <= maxInlineBytes ? buf : null
        });
      } catch {
        // Ignore unreadable file
      }
    },
    (relDir) => {
      dirs.add(relDir);
    }
  );

  return { rootPath, files, dirs, complete };
}

function tryGitCheckoutFile(rootPath: string, relPath: string): boolean {
  try {
    execFileSync('git', ['checkout', 'HEAD', '--', relPath], {
      cwd: rootPath,
      stdio: 'pipe',
      timeout: 3000,
      windowsHide: true
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Compares the live workspace against a pre-run `ReadOnlyWorkspaceSnapshot`, automatically
 * deleting unauthorized new files and restoring modified/deleted files byte-for-byte.
 */
export function restoreReadOnlyWorkspaceViolations(
  snapshot: ReadOnlyWorkspaceSnapshot | null
): ReadOnlyRollbackReport {
  const empty: ReadOnlyRollbackReport = {
    violated: false,
    restoredModified: [],
    restoredDeleted: [],
    removedCreated: []
  };
  if (!snapshot || !fs.existsSync(snapshot.rootPath)) return empty;

  const currentFiles = new Map<string, { absPath: string; stat: fs.Stats }>();
  const currentDirs: string[] = [];

  walkWorkspaceFiles(
    snapshot.rootPath,
    snapshot.complete ? 5000 : 3000,
    (relPath, absPath, stat) => {
      currentFiles.set(relPath, { absPath, stat });
    },
    (relDir) => {
      currentDirs.push(relDir);
    }
  );

  const restoredModified: string[] = [];
  const restoredDeleted: string[] = [];
  const removedCreated: string[] = [];

  // 1. Remove newly created unauthorized files (only when pre-run scan was complete)
  if (snapshot.complete) {
    for (const [relPath, cur] of currentFiles.entries()) {
      if (!snapshot.files.has(relPath)) {
        try {
          fs.rmSync(cur.absPath, { force: true });
          removedCreated.push(relPath);
        } catch {
          // Ignore locked handle
        }
      }
    }
    // Prune any newly created empty directories deepest-first
    currentDirs.sort((a, b) => b.length - a.length);
    for (const relDir of currentDirs) {
      if (snapshot.dirs.has(relDir)) continue;
      const absDir = path.join(snapshot.rootPath, relDir);
      try {
        if (fs.existsSync(absDir) && fs.readdirSync(absDir).length === 0) {
          fs.rmdirSync(absDir);
        }
      } catch {
        // Ignore non-empty dir
      }
    }
  }

  // 2. Restore modified or deleted pre-existing files byte-for-byte
  for (const [relPath, orig] of snapshot.files.entries()) {
    const absPath = path.join(snapshot.rootPath, relPath);
    const cur = currentFiles.get(relPath);
    if (!cur) {
      // File was deleted during read-only run -> restore!
      let restored = false;
      if (orig.inlineContent) {
        try {
          fs.mkdirSync(path.dirname(absPath), { recursive: true });
          fs.writeFileSync(absPath, orig.inlineContent);
          restored = true;
        } catch {
          restored = false;
        }
      }
      if (!restored) {
        restored = tryGitCheckoutFile(snapshot.rootPath, relPath);
      }
      if (restored) restoredDeleted.push(relPath);
      continue;
    }

    if (cur.stat.size === orig.size && Math.abs(cur.stat.mtimeMs - orig.mtimeMs) < 1) {
      continue;
    }

    let currentHash = '';
    try {
      currentHash = sha256Buffer(fs.readFileSync(absPath));
    } catch {
      continue;
    }
    if (currentHash === orig.sha256) continue;

    // File content was mutated during read-only run -> restore!
    let restored = false;
    if (orig.inlineContent) {
      try {
        fs.writeFileSync(absPath, orig.inlineContent);
        restored = true;
      } catch {
        restored = false;
      }
    }
    if (!restored) {
      restored = tryGitCheckoutFile(snapshot.rootPath, relPath);
    }
    if (restored) restoredModified.push(relPath);
  }

  const violated =
    restoredModified.length > 0 || restoredDeleted.length > 0 || removedCreated.length > 0;
  return {
    violated,
    restoredModified,
    restoredDeleted,
    removedCreated
  };
}

const MUTATING_TOOL_NAME_RE =
  /(?:^|__)(?:write_file|edit_file|replace_file_content|multi_replace_file_content|apply_patch|write|edit|multiedit|notebookedit|delete_file|remove_file|move_file|rename_file|create_file|mkdir)$/i;

const MUTATING_SHELL_PAYLOAD_RE =
  /(?:\b(?:rm|rmdir|mv|cp|touch|mkdir|chmod|chown|truncate|tee)\s+|\b(?:Remove-Item|Set-Content|Add-Content|Clear-Content|New-Item|Copy-Item|Move-Item|Rename-Item|Out-File)\b|\bsed\s+-i\b|\bgit\s+(?:add|commit|push|reset|checkout|clean|rebase|merge|cherry-pick|stash|tag)\b|\b(?:npm|pnpm|yarn|bun)\s+(?:install|add|remove|uninstall|update)\b|(?:^|[^0-9=-])>{1,2}\s*[^\s>&])/i;

/**
 * Classifies whether an adapter permission/approval request attempts to mutate files or
 * repository state so `capability: "readOnly"` runs auto-deny writes immediately without
 * interrupting the user or modifying disk.
 */
export function isMutatingReadOnlyApprovalRequest(req: {
  toolName?: string | null;
  title?: string;
  description?: string;
  rawInput?: unknown;
}): boolean {
  const tn = (req.toolName ?? '').trim();
  if (tn && MUTATING_TOOL_NAME_RE.test(tn)) {
    return true;
  }
  const titleAndDesc = `${req.title ?? ''} ${req.description ?? ''}`;
  if (/\b(?:edit|write|overwrite|delete|remove|create|modify|patch)\s+(?:file|directory)\b/i.test(titleAndDesc)) {
    return true;
  }
  const rawStr =
    typeof req.rawInput === 'string'
      ? req.rawInput
      : req.rawInput !== undefined
        ? JSON.stringify(req.rawInput)
        : '';
  const combined = `${titleAndDesc}\n${rawStr}`;
  return MUTATING_SHELL_PAYLOAD_RE.test(combined);
}
