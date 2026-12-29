import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { listGitChangedFiles } from '@phasor/core';
import type { DiscoveredMcpServer, DiscoveredSkill, Task } from '@phasor/protocol';

const MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.bmp': 'image/bmp',
  '.avif': 'image/avif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.m4v': 'video/mp4',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.flac': 'audio/flac',
  '.aac': 'audio/aac',
  '.pdf': 'application/pdf',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.xls': 'application/vnd.ms-excel',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.csv': 'text/csv; charset=utf-8',
  '.tsv': 'text/tab-separated-values; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.stl': 'model/stl',
  '.obj': 'text/plain; charset=utf-8',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.zip': 'application/zip',
  '.tar': 'application/x-tar',
  '.gz': 'application/gzip',
  '.tgz': 'application/gzip'
};

const WORKSPACE_IGNORED_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  '__pycache__',
  '.venv',
  'venv',
  '.next',
  '.nuxt',
  'target'
]);

export interface WorkspaceFilesCacheEntry {
  rootDir: string;
  files: string[];
  expiresAt: number;
}

export class WorkspaceFilesCache {
  private readonly entries = new Map<string, WorkspaceFilesCacheEntry>();

  get(taskId: string, rootDir: string, now = Date.now()): string[] | null {
    const cached = this.entries.get(taskId);
    if (cached && cached.rootDir === rootDir && cached.expiresAt > now) {
      return cached.files;
    }
    return null;
  }

  set(taskId: string, rootDir: string, files: string[], ttlMs = 8000): string[] {
    if (this.entries.size >= 16 && !this.entries.has(taskId)) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey !== undefined) {
        this.entries.delete(oldestKey);
      }
    }
    this.entries.set(taskId, {
      rootDir,
      files,
      expiresAt: Date.now() + ttlMs
    });
    return files;
  }

  clear(): void {
    this.entries.clear();
  }

  invalidate(taskId?: string, task?: Task): void {
    if (!taskId) {
      this.entries.clear();
      return;
    }
    this.entries.delete(taskId);
    if (!task) return;
    const targetDirs = new Set(
      [task.worktreePath, task.repoPath].filter(Boolean).map((dir) => path.resolve(dir))
    );
    for (const [cachedId, entry] of this.entries.entries()) {
      if (targetDirs.has(entry.rootDir)) {
        this.entries.delete(cachedId);
      }
    }
  }
}

function isOutsideRelativePath(rel: string): boolean {
  return rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel);
}

function resolveRealPathWithNonExistentTail(targetPath: string): string | null {
  let cur = path.resolve(targetPath);
  const tailSegments: string[] = [];
  for (;;) {
    let lstat: fs.Stats | null = null;
    try {
      lstat = fs.lstatSync(cur);
    } catch {
      lstat = null;
    }
    if (lstat) {
      break;
    }
    const parent = path.dirname(cur);
    if (parent === cur) return null;
    tailSegments.unshift(path.basename(cur));
    cur = parent;
  }
  try {
    const realExisting = fs.realpathSync(cur);
    return tailSegments.length > 0 ? path.join(realExisting, ...tailSegments) : realExisting;
  } catch {
    return null;
  }
}

const BLOCKED_DEFAULT_OPEN_EXTENSIONS = new Set([
  '.exe',
  '.bat',
  '.cmd',
  '.ps1',
  '.vbs',
  '.vbe',
  '.js',
  '.jse',
  '.wsf',
  '.wsh',
  '.hta',
  '.msi',
  '.scr',
  '.com',
  '.lnk',
  '.command',
  '.app'
]);

export function resolveSafeWorktreeTarget(
  task: Task | undefined,
  relPath: string
): { root: string; resolved: string; rel: string } | null {
  if (!task) return null;
  const root = path.resolve(task.worktreePath);
  const cleaned = relPath.trim().replace(/^[/\\]+/, '');
  if (!cleaned) return null;
  const resolved = path.resolve(root, cleaned);
  const rel = path.relative(root, resolved);
  if (!rel || isOutsideRelativePath(rel)) {
    return null;
  }
  const segments = rel.split(/[\\/]/).filter(Boolean);
  // Block both `.git` and Windows 8.3 short-name aliases (`GIT~1`, etc.)
  if (segments.some((seg) => /^\.git$/i.test(seg) || /^git~\d+$/i.test(seg))) {
    return null;
  }
  if (fs.existsSync(root)) {
    try {
      const realRoot = fs.realpathSync(root);
      const realTarget = resolveRealPathWithNonExistentTail(resolved);
      if (!realTarget) return null;
      const normRoot = process.platform === 'win32' ? realRoot.toLowerCase() : realRoot;
      const normTarget = process.platform === 'win32' ? realTarget.toLowerCase() : realTarget;
      const realRel = path.relative(normRoot, normTarget);
      if (isOutsideRelativePath(realRel)) {
        return null;
      }
    } catch {
      return null;
    }
  }
  return { root, resolved, rel };
}

export function readTaskArtifactFile(task: Task | undefined, relFilePath: string): string | null {
  if (!task) return null;

  let cleaned = relFilePath.trim();
  if (/^file:\/\//i.test(cleaned)) {
    cleaned = cleaned.replace(/^file:\/\/\/?/i, '');
    try {
      cleaned = decodeURIComponent(cleaned);
    } catch {
      // Keep raw string if URI decoding fails
    }
    if (/^\/[a-zA-Z]:/.test(cleaned)) {
      cleaned = cleaned.slice(1);
    }
  }
  cleaned = cleaned.replace(/#.*$/, '');

  const allowedRoots = [path.resolve(task.worktreePath), path.resolve(task.repoPath)];
  for (const root of allowedRoots) {
    const resolved = path.isAbsolute(cleaned) ? path.resolve(cleaned) : path.resolve(root, cleaned);
    const rel = path.relative(root, resolved);
    if (rel && !isOutsideRelativePath(rel)) {
      if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
        try {
          const realRoot = fs.realpathSync(root);
          const realTarget = fs.realpathSync(resolved);
          const normRoot = process.platform === 'win32' ? realRoot.toLowerCase() : realRoot;
          const normTarget = process.platform === 'win32' ? realTarget.toLowerCase() : realTarget;
          const realRel = path.relative(normRoot, normTarget);
          if (!realRel || isOutsideRelativePath(realRel)) {
            continue;
          }
          return fs.readFileSync(realTarget, 'utf8').slice(0, 262_144);
        } catch {}
      }
    }
  }
  return null;
}

export function resolveTaskRawMediaFile(
  dataDir: string,
  task: Task | undefined,
  rawFilePath: string
): { resolvedPath: string; mimeType: string; size: number } | null {
  let cleaned = rawFilePath.trim();
  if (!cleaned) return null;
  if (/^file:\/\//i.test(cleaned)) {
    cleaned = cleaned.replace(/^file:\/\/\/?/i, '');
    try {
      cleaned = decodeURIComponent(cleaned);
    } catch {
      // Keep raw string if URI decoding fails
    }
    if (/^\/[a-zA-Z]:/.test(cleaned)) {
      cleaned = cleaned.slice(1);
    }
  }
  cleaned = cleaned.replace(/[#?].*$/, '').trim();
  if (!cleaned) return null;

  const isInside = (candidate: string, root: string): boolean => {
    const normCand = process.platform === 'win32' ? candidate.toLowerCase() : candidate;
    const normRoot = process.platform === 'win32' ? root.toLowerCase() : root;
    const rel = path.relative(normRoot, normCand);
    if (!rel || isOutsideRelativePath(rel)) return false;
    try {
      if (!fs.existsSync(normRoot) || !fs.existsSync(normCand)) return false;
      const realRoot = fs.realpathSync(normRoot);
      const realCand = fs.realpathSync(normCand);
      const normRealRoot = process.platform === 'win32' ? realRoot.toLowerCase() : realRoot;
      const normRealCand = process.platform === 'win32' ? realCand.toLowerCase() : realCand;
      const realRel = path.relative(normRealRoot, normRealCand);
      return Boolean(realRel) && !isOutsideRelativePath(realRel);
    } catch {
      return false;
    }
  };

  const workspaceRoots: string[] = task
    ? [path.resolve(task.worktreePath), path.resolve(task.repoPath)]
    : [];
  const home = os.homedir();
  const mediaArtifactRoots = [
    path.resolve(dataDir, 'browser-captures'),
    path.resolve(dataDir, 'attachments'),
    path.resolve(home, '.phasor'),
    path.resolve(home, '.gemini'),
    path.resolve(home, '.codex'),
    path.resolve(home, '.claude'),
    path.resolve(home, '.codebuddy'),
    path.resolve(home, '.workbuddy'),
    path.resolve(home, '.omp'),
    path.resolve(home, '.grok'),
    path.resolve(home, '.pi'),
    path.resolve(home, '.dsh'),
    path.resolve(home, '.kimi'),
    path.resolve(home, '.config', 'opencode'),
    path.resolve(home, '.local', 'share', 'opencode')
  ];

  const tryCandidate = (
    resolved: string,
    allowAnyExt: boolean
  ): { resolvedPath: string; mimeType: string; size: number } | null => {
    const ext = path.extname(resolved).toLowerCase();
    const mimeType = MIME_BY_EXT[ext] ?? (allowAnyExt ? 'application/octet-stream' : null);
    if (!mimeType) return null;
    try {
      if (!fs.existsSync(resolved)) return null;
      const stat = fs.statSync(resolved);
      if (!stat.isFile()) return null;
      return { resolvedPath: resolved, mimeType, size: stat.size };
    } catch {
      return null;
    }
  };

  for (const root of workspaceRoots) {
    const resolved = path.isAbsolute(cleaned) ? path.resolve(cleaned) : path.resolve(root, cleaned);
    if (isInside(resolved, root)) {
      const hit = tryCandidate(resolved, true);
      if (hit) return hit;
    }
  }

  if (path.isAbsolute(cleaned)) {
    const resolved = path.resolve(cleaned);
    if (mediaArtifactRoots.some((root) => isInside(resolved, root))) {
      const hit = tryCandidate(resolved, false);
      if (hit) return hit;
    }
  }

  return null;
}

export function listTaskWorkspaceFiles(
  task: Task | undefined,
  cache: WorkspaceFilesCache
): string[] {
  const rootDir =
    task && fs.existsSync(task.worktreePath)
      ? path.resolve(task.worktreePath)
      : task?.repoPath && fs.existsSync(task.repoPath)
        ? path.resolve(task.repoPath)
        : '';
  if (!task || !rootDir) return [];

  const cached = cache.get(task.id, rootDir);
  if (cached) return cached;

  const maxFiles = 4000;
  const isGitRoot = fs.existsSync(path.join(rootDir, '.git'));
  const changed = isGitRoot ? listGitChangedFiles(rootDir) : [];
  const files: string[] = [];
  const seen = new Set<string>();
  const isIgnoredPath = (rel: string) => {
    const segments = rel.replace(/\\/g, '/').split('/');
    return segments.some((seg) => WORKSPACE_IGNORED_DIRS.has(seg));
  };

  for (const f of changed) {
    const normalized = f.replace(/\\/g, '/');
    if (!normalized || isIgnoredPath(normalized) || seen.has(normalized)) continue;
    seen.add(normalized);
    files.push(normalized);
  }

  if (isGitRoot) {
    try {
      const out = execFileSync(
        'git',
        ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
        {
          cwd: rootDir,
          encoding: 'utf8',
          windowsHide: true,
          maxBuffer: 12 * 1024 * 1024,
          stdio: ['ignore', 'pipe', 'ignore']
        }
      );
      for (const entry of out.split('\0')) {
        const trimmed = entry.trim().replace(/\\/g, '/');
        if (!trimmed || isIgnoredPath(trimmed) || seen.has(trimmed)) continue;
        seen.add(trimmed);
        files.push(trimmed);
        if (files.length >= maxFiles) break;
      }
      if (files.length > 0) {
        return cache.set(task.id, rootDir, files);
      }
    } catch {
      // Fall back to directory walk when git ls-files is unavailable
    }
  }

  const walk = (dir: string, relBase: string, depth: number) => {
    if (depth > 10 || files.length >= maxFiles) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (files.length >= maxFiles) break;
      if (WORKSPACE_IGNORED_DIRS.has(entry.name)) continue;
      const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath, rel, depth + 1);
      } else if (entry.isFile()) {
        if (!seen.has(rel)) {
          seen.add(rel);
          files.push(rel);
        }
      } else if (entry.isSymbolicLink()) {
        try {
          const st = fs.statSync(fullPath);
          if (st.isDirectory()) {
            walk(fullPath, rel, depth + 1);
          } else if (st.isFile() && !seen.has(rel)) {
            seen.add(rel);
            files.push(rel);
          }
        } catch {
          // Skip broken symlinks
        }
      }
    }
  };
  walk(rootDir, '', 0);
  return cache.set(task.id, rootDir, files);
}

export function writeTaskWorkspaceFile(
  task: Task | undefined,
  relFilePath: string,
  content: string,
  cache: WorkspaceFilesCache
): boolean {
  const target = resolveSafeWorktreeTarget(task, relFilePath);
  if (!target || !task) return false;
  fs.mkdirSync(path.dirname(target.resolved), { recursive: true });
  fs.writeFileSync(target.resolved, content, 'utf8');
  cache.invalidate(task.id, task);
  return true;
}

export function createTaskWorkspaceDirectory(task: Task | undefined, relDirPath: string): boolean {
  const target = resolveSafeWorktreeTarget(task, relDirPath);
  if (!target) return false;
  fs.mkdirSync(target.resolved, { recursive: true });
  return true;
}

export function renameTaskWorkspacePath(
  task: Task | undefined,
  fromRelPath: string,
  toRelPath: string,
  cache?: WorkspaceFilesCache
): boolean {
  const src = resolveSafeWorktreeTarget(task, fromRelPath);
  const dst = resolveSafeWorktreeTarget(task, toRelPath);
  if (!src || !dst || !task) return false;
  if (!fs.existsSync(src.resolved) || fs.existsSync(dst.resolved)) return false;
  fs.mkdirSync(path.dirname(dst.resolved), { recursive: true });
  fs.renameSync(src.resolved, dst.resolved);
  cache?.invalidate(task.id, task);
  return true;
}

export function deleteTaskWorkspacePath(
  task: Task | undefined,
  relPath: string,
  cache?: WorkspaceFilesCache
): boolean {
  const target = resolveSafeWorktreeTarget(task, relPath);
  if (!target || !task) return false;
  try {
    const lstat = fs.lstatSync(target.resolved);
    if (lstat.isSymbolicLink()) {
      fs.unlinkSync(target.resolved);
      cache?.invalidate(task.id, task);
      return true;
    }
  } catch {
    return false;
  }
  fs.rmSync(target.resolved, { recursive: true, force: false });
  cache?.invalidate(task.id, task);
  return true;
}

export function openAllowedLocalPath(params: {
  targetPath: string;
  app: 'explorer' | 'default' | 'vscode' | 'cursor' | 'notepad';
  dataDir: string;
  tasks: Task[];
  projects: Array<{ repoPath: string }>;
  agentConfigPaths: string[];
  skills: DiscoveredSkill[];
  mcpServers: DiscoveredMcpServer[];
}): { ok: boolean; error?: string } {
  const knownPaths = new Set<string>([params.dataDir, path.join(params.dataDir, 'skills')]);
  const allowedRoots: string[] = [path.resolve(params.dataDir)];
  for (const cfgPath of params.agentConfigPaths) {
    if (cfgPath) knownPaths.add(path.resolve(cfgPath));
  }
  for (const task of params.tasks) {
    const wt = path.resolve(task.worktreePath);
    const repo = path.resolve(task.repoPath);
    knownPaths.add(wt);
    knownPaths.add(repo);
    allowedRoots.push(wt, repo);
  }
  for (const proj of params.projects) {
    const repo = path.resolve(proj.repoPath);
    knownPaths.add(repo);
    allowedRoots.push(repo);
  }
  for (const sk of params.skills) {
    knownPaths.add(path.resolve(sk.dirPath));
    knownPaths.add(path.resolve(sk.skillFilePath));
  }
  for (const srv of params.mcpServers) {
    if (srv.configPath) knownPaths.add(path.resolve(srv.configPath));
  }

  let resolved = path.resolve(params.targetPath);
  const normalizeCmp = (p: string): string => (process.platform === 'win32' ? p.toLowerCase() : p);
  const isLexicalInsideRoot = (candidate: string, root: string): boolean => {
    const rel = path.relative(normalizeCmp(root), normalizeCmp(candidate));
    return rel === '' || !isOutsideRelativePath(rel);
  };
  const isRealInsideRoot = (candidate: string, root: string): boolean => {
    if (!isLexicalInsideRoot(candidate, root)) return false;
    if (!fs.existsSync(root)) return true;
    const realCand = resolveRealPathWithNonExistentTail(candidate);
    if (!realCand) return false;
    try {
      const realRoot = fs.realpathSync(root);
      const realRel = path.relative(normalizeCmp(realRoot), normalizeCmp(realCand));
      return realRel === '' || !isOutsideRelativePath(realRel);
    } catch {
      return false;
    }
  };

  const normalizedKnown = new Set<string>();
  for (const kp of knownPaths) {
    const resolvedKp = path.resolve(kp);
    normalizedKnown.add(normalizeCmp(resolvedKp));
    if (fs.existsSync(resolvedKp)) {
      try {
        normalizedKnown.add(normalizeCmp(fs.realpathSync(resolvedKp)));
      } catch {
        // Ignore broken symlink in known paths
      }
    }
  }

  const realCandidate = resolveRealPathWithNonExistentTail(resolved);
  const matchesKnown =
    normalizedKnown.has(normalizeCmp(resolved)) &&
    (realCandidate === null
      ? !fs.existsSync(resolved)
      : normalizedKnown.has(normalizeCmp(realCandidate)) ||
        allowedRoots.some((root) => isRealInsideRoot(resolved, root)));
  const allowed = matchesKnown || allowedRoots.some((root) => isRealInsideRoot(resolved, root));
  if (!allowed) return { ok: false, error: 'Path not allowed' };

  if (!fs.existsSync(resolved)) {
    for (const task of params.tasks) {
      const wt = path.resolve(task.worktreePath);
      const repo = path.resolve(task.repoPath);
      if (isLexicalInsideRoot(resolved, wt) && fs.existsSync(repo)) {
        const rel = path.relative(wt, resolved);
        const fallback = rel ? path.join(repo, rel) : repo;
        if (fs.existsSync(fallback) && isRealInsideRoot(fallback, repo)) {
          resolved = fallback;
          break;
        }
      }
    }
  }

  const exists = fs.existsSync(resolved);
  if (exists) {
    try {
      resolved = fs.realpathSync(resolved);
    } catch {
      return { ok: false, error: 'Path not allowed' };
    }
    const stillAllowed =
      normalizedKnown.has(normalizeCmp(resolved)) ||
      allowedRoots.some((root) => isRealInsideRoot(resolved, root));
    if (!stillAllowed) {
      return { ok: false, error: 'Path not allowed' };
    }
  }
  const isFile = exists && fs.statSync(resolved).isFile();
  const target = exists ? resolved : path.dirname(resolved);
  if (!fs.existsSync(target)) {
    return { ok: false, error: 'Target path does not exist' };
  }

  const spawnDetached = (
    cmd: string,
    args: string[],
    opts?: { shell?: boolean; windowsHide?: boolean; windowsVerbatimArguments?: boolean }
  ): boolean => {
    try {
      const child = spawn(cmd, args, {
        detached: true,
        stdio: 'ignore',
        shell: opts?.shell ?? false,
        windowsHide: opts?.windowsHide ?? false,
        ...(opts?.windowsVerbatimArguments ? { windowsVerbatimArguments: true } : {})
      });
      child.on('error', () => {});
      child.unref();
      return true;
    } catch {
      return false;
    }
  };

  const resolveWinBin = (name: string): string | null => {
    try {
      const out = execFileSync('where.exe', [name], {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 1500
      });
      const first = out
        .split(/\r?\n/)
        .map((l) => l.trim())
        .find((l) => l.length > 0 && fs.existsSync(l));
      return first ?? null;
    } catch {
      return null;
    }
  };

  const launchWinEditor = (
    exeCandidates: string[],
    cliName: string,
    displayName: string
  ): { ok: boolean; error?: string } => {
    const foundExe = exeCandidates.find((p) => fs.existsSync(p));
    if (foundExe) {
      return { ok: spawnDetached(foundExe, [target], { windowsHide: false }) };
    }
    const fromPath = resolveWinBin(cliName);
    if (fromPath) {
      if (/\.(cmd|bat)$/i.test(fromPath)) {
        return {
          ok: spawnDetached('cmd.exe', ['/d', '/c', `"${fromPath}"`, `"${target}"`], {
            windowsHide: true,
            windowsVerbatimArguments: true
          })
        };
      }
      return { ok: spawnDetached(fromPath, [target], { windowsHide: false }) };
    }
    return { ok: false, error: `${displayName} not found on this machine` };
  };

  if (params.app === 'vscode') {
    if (process.platform === 'win32') {
      const winCandidates = [
        process.env.LOCALAPPDATA
          ? path.join(process.env.LOCALAPPDATA, 'Programs', 'Microsoft VS Code', 'Code.exe')
          : '',
        'C:\\Program Files\\Microsoft VS Code\\Code.exe',
        'C:\\Program Files (x86)\\Microsoft VS Code\\Code.exe'
      ].filter(Boolean);
      return launchWinEditor(winCandidates, 'code', 'VS Code');
    }
    return { ok: spawnDetached('code', [target]) };
  }

  if (params.app === 'cursor') {
    if (process.platform === 'win32') {
      const winCandidates = [
        process.env.LOCALAPPDATA
          ? path.join(process.env.LOCALAPPDATA, 'Programs', 'cursor', 'Cursor.exe')
          : '',
        'C:\\Program Files\\cursor\\Cursor.exe'
      ].filter(Boolean);
      return launchWinEditor(winCandidates, 'cursor', 'Cursor');
    }
    return { ok: spawnDetached('cursor', [target]) };
  }

  if (params.app === 'notepad') {
    if (process.platform === 'win32') {
      const notepadExe = process.env.SystemRoot
        ? path.join(process.env.SystemRoot, 'System32', 'notepad.exe')
        : 'notepad.exe';
      return { ok: spawnDetached(notepadExe, [target], { windowsHide: false }) };
    }
    if (process.platform === 'darwin') {
      return { ok: spawnDetached('open', ['-a', 'TextEdit', target]) };
    }
    return { ok: spawnDetached('xdg-open', [target]) };
  }

  if (params.app === 'default') {
    const cleanTargetForExt = target.replace(/[.\s]+$/, '');
    const ext = path.extname(cleanTargetForExt).toLowerCase();
    if (BLOCKED_DEFAULT_OPEN_EXTENSIONS.has(ext)) {
      return {
        ok: false,
        error: `Refusing to launch executable or script extension "${ext}" via default OS handler`
      };
    }
    if (process.platform === 'win32') {
      return {
        ok: spawnDetached('cmd.exe', ['/d', '/c', 'start', '""', `"${target}"`], {
          windowsHide: true,
          windowsVerbatimArguments: true
        })
      };
    }
    const cmd = process.platform === 'darwin' ? 'open' : 'xdg-open';
    return { ok: spawnDetached(cmd, [target]) };
  }

  if (process.platform === 'win32') {
    if (isFile) {
      return {
        ok: spawnDetached('explorer.exe', [`/select,"${resolved}"`], {
          windowsHide: false,
          windowsVerbatimArguments: true
        })
      };
    }
    return { ok: spawnDetached('explorer.exe', [target], { windowsHide: false }) };
  }
  if (process.platform === 'darwin') {
    return { ok: spawnDetached('open', isFile ? ['-R', resolved] : [target]) };
  }
  return { ok: spawnDetached('xdg-open', [isFile ? path.dirname(resolved) : target]) };
}
