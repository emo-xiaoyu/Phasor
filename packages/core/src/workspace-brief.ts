import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { listGitChangedFiles } from './worktree.js';

const IGNORED_TOP_DIRS = new Set([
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
  '.phasor-output',
  '.idea',
  '.vscode'
]);

const MONOREPO_CONTAINER_DIRS = ['packages', 'apps', 'services', 'crates', 'libs', 'modules'];

const NOTABLE_ROOT_FILES = [
  'AGENTS.md',
  'CLAUDE.md',
  'GEMINI.md',
  'README.md',
  'package.json',
  'pnpm-workspace.yaml',
  'tsconfig.json',
  'vitest.config.ts',
  'Cargo.toml',
  'pyproject.toml',
  'go.mod',
  'Makefile',
  'Dockerfile'
];

function safeGitLines(worktreePath: string, args: string[]): string[] {
  try {
    const out = execFileSync('git', args, {
      cwd: worktreePath,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 1500,
      windowsHide: true
    });
    return out
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

/**
 * Builds a fast (<15ms), compact (~1.2-1.6 KB) pre-scanned repository topology & git status
 * brief shared across multi-agent delegation batches and worker sub-topics so collaborating
 * agents skip redundant root `ls`/`find`/`package.json` exploration steps.
 */
export function buildSharedWorkspaceBrief(
  worktreePath: string,
  opts?: { maxChars?: number }
): string | null {
  if (!worktreePath || !fs.existsSync(worktreePath)) return null;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(worktreePath, { withFileTypes: true });
  } catch {
    return null;
  }

  const maxChars = Math.max(600, Math.min(4000, opts?.maxChars ?? 1600));
  const topDirs: string[] = [];
  const rootFileSet = new Set<string>();

  for (const ent of entries) {
    if (ent.isDirectory()) {
      if (!IGNORED_TOP_DIRS.has(ent.name) && !ent.name.startsWith('.phasor')) {
        topDirs.push(ent.name);
      }
    } else if (ent.isFile()) {
      rootFileSet.add(ent.name);
    }
  }
  topDirs.sort();

  const lines: string[] = ['[Phasor Shared Workspace Brief]'];

  // 1. Project manifest & scripts summary
  const stackHints: string[] = [];
  const pkgPath = path.join(worktreePath, 'package.json');
  if (rootFileSet.has('package.json')) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
        name?: unknown;
        packageManager?: unknown;
        workspaces?: unknown;
        scripts?: Record<string, unknown>;
      };
      const pkgName = typeof pkg.name === 'string' && pkg.name.trim() ? pkg.name.trim() : null;
      const pm =
        typeof pkg.packageManager === 'string' && pkg.packageManager.trim()
          ? pkg.packageManager.split('@')[0]
          : rootFileSet.has('pnpm-workspace.yaml')
            ? 'pnpm'
            : 'node';
      stackHints.push(pkgName ? `${pkgName} (${pm})` : pm);
      if (pkg.scripts && typeof pkg.scripts === 'object') {
        const scriptKeys = Object.keys(pkg.scripts).slice(0, 8);
        if (scriptKeys.length > 0) {
          lines.push(`- Scripts: ${scriptKeys.join(', ')}`);
        }
      }
    } catch {
      stackHints.push('Node.js');
    }
  }
  if (rootFileSet.has('tsconfig.json')) stackHints.push('TypeScript');
  if (rootFileSet.has('Cargo.toml')) stackHints.push('Rust/Cargo');
  if (rootFileSet.has('pyproject.toml')) stackHints.push('Python');
  if (rootFileSet.has('go.mod')) stackHints.push('Go');
  if (stackHints.length > 0) {
    lines.splice(1, 0, `- Stack: ${stackHints.join(' · ')}`);
  }

  // 2. Top-level directories & monorepo sub-packages
  if (topDirs.length > 0) {
    const shownDirs = topDirs.slice(0, 14).map((d) => `${d}/`);
    const extra = topDirs.length > 14 ? ` (+${topDirs.length - 14} more)` : '';
    lines.push(`- Top dirs: ${shownDirs.join(', ')}${extra}`);
  }

  const subPackages: string[] = [];
  for (const container of MONOREPO_CONTAINER_DIRS) {
    if (!topDirs.includes(container)) continue;
    try {
      const children = fs
        .readdirSync(path.join(worktreePath, container), { withFileTypes: true })
        .filter((c) => c.isDirectory() && !IGNORED_TOP_DIRS.has(c.name) && !c.name.startsWith('.'))
        .map((c) => `${container}/${c.name}`)
        .sort();
      subPackages.push(...children);
    } catch {
      // Ignore unreadable subdir
    }
  }
  if (subPackages.length > 0) {
    const shownPkgs = subPackages.slice(0, 16);
    const extra = subPackages.length > 16 ? ` (+${subPackages.length - 16} more)` : '';
    lines.push(`- Workspace modules: ${shownPkgs.join(', ')}${extra}`);
  }

  // 3. Key root files
  const notableFiles = NOTABLE_ROOT_FILES.filter((f) => rootFileSet.has(f));
  if (notableFiles.length > 0) {
    lines.push(`- Key root files: ${notableFiles.join(', ')}`);
  }

  // 4. Git branch, active modified files, and recent commits
  if (fs.existsSync(path.join(worktreePath, '.git'))) {
    const branch = safeGitLines(worktreePath, ['rev-parse', '--abbrev-ref', 'HEAD'])[0];
    const changed = listGitChangedFiles(worktreePath);
    if (branch) {
      const dirtySuffix =
        changed.length > 0
          ? ` | Modified (${changed.length}): ${changed.slice(0, 8).join(', ')}${changed.length > 8 ? '…' : ''}`
          : ' | Working tree clean';
      lines.push(`- Git: branch \`${branch}\`${dirtySuffix}`);
    }
    const recentCommits = safeGitLines(worktreePath, ['log', '-n', '3', '--oneline']);
    if (recentCommits.length > 0) {
      lines.push(`- Recent commits: ${recentCommits.join(' | ')}`);
    }
  }

  if (lines.length <= 1) return null;
  lines.push(
    'Tip: Use this shared workspace map to jump straight to target files instead of repeating root directory scans.'
  );

  const joined = lines.join('\n');
  return joined.length <= maxChars ? joined : `${joined.slice(0, maxChars - 1).trimEnd()}…`;
}
