export interface ParsedFileReference {
  path: string;
  lineStart: number | null;
  lineEnd: number | null;
}

/**
 * Parses a file link or inline code path (e.g. `file:///d:/Phasor/apps/web/src/App.tsx#L10-L25`,
 * `apps/web/src/App.tsx:42`, or `MentionPopover.tsx#L218`) into a clean workspace-relative path
 * and optional 1-based line range.
 */
export function parseFileReference(
  raw: string,
  opts?: {
    worktreePath?: string | null;
    repoPath?: string | null;
    workspaceFiles?: string[];
  }
): ParsedFileReference {
  let clean = raw.trim();
  if (!clean) {
    return { path: '', lineStart: null, lineEnd: null };
  }

  let lineStart: number | null = null;
  let lineEnd: number | null = null;

  // 1. Strip URI scheme and decode percent-encoding
  clean = clean.replace(/^file:\/\/\/?/i, '');
  try {
    clean = decodeURIComponent(clean);
  } catch {
    // Keep raw string if malformed URI sequence
  }
  if (/^\/[a-zA-Z]:/.test(clean)) {
    clean = clean.slice(1);
  }

  // 2. Extract `#L10-L20`, `#L10-20`, or `#L10` fragment
  const hashLineMatch = clean.match(/#L(\d+)(?:-L?(\d+))?$/i);
  if (hashLineMatch) {
    lineStart = Number(hashLineMatch[1]);
    lineEnd = hashLineMatch[2] ? Number(hashLineMatch[2]) : lineStart;
    clean = clean.slice(0, hashLineMatch.index);
  } else {
    // Strip any non-line hash fragment
    const hashIdx = clean.indexOf('#');
    if (hashIdx >= 0) {
      clean = clean.slice(0, hashIdx);
    }
  }

  // 3. Extract `:10-20` or `:10` or `:10:4` suffix (preserving Windows drive prefix like `D:`)
  if (lineStart === null) {
    const colonMatch = clean.match(/:(\d+)(?:-(\d+)|:(\d+))?$/);
    if (colonMatch && colonMatch.index !== undefined && colonMatch.index > 1) {
      lineStart = Number(colonMatch[1]);
      lineEnd = colonMatch[2] ? Number(colonMatch[2]) : lineStart;
      clean = clean.slice(0, colonMatch.index);
    }
  }

  // 4. Normalize slashes and strip worktree/repo prefix so breadcrumbs and tabs stay repo-relative
  let norm = clean.replace(/\\/g, '/').replace(/^\.\//, '');
  const roots = [opts?.worktreePath, opts?.repoPath]
    .filter((r): r is string => Boolean(r?.trim()))
    .map((r) => r.replace(/\\/g, '/').replace(/\/+$/, ''));

  for (const root of roots) {
    if (norm.toLowerCase().startsWith(`${root.toLowerCase()}/`)) {
      norm = norm.slice(root.length + 1);
      break;
    }
  }

  // Fallback for worktree paths from another worktree of the same repo (e.g. `.../worktrees/<slug>/<rel>`)
  if (/^[a-zA-Z]:\//.test(norm) || norm.startsWith('/')) {
    const wtMarker = norm.match(/\/\.phasor\/worktrees\/[^/]+\/(.+)$/i);
    if (wtMarker?.[1]) {
      norm = wtMarker[1];
    }
  }

  // 5. Resolve bare filename or suffix against known workspaceFiles when available
  if (opts?.workspaceFiles && opts.workspaceFiles.length > 0) {
    const normLower = norm.toLowerCase();
    const exact = opts.workspaceFiles.find(
      (f) => f.replace(/\\/g, '/').toLowerCase() === normLower
    );
    if (exact) {
      norm = exact.replace(/\\/g, '/');
    } else if (!norm.includes('/')) {
      const byBase = opts.workspaceFiles.filter((f) => {
        const nf = f.replace(/\\/g, '/').toLowerCase();
        return nf === normLower || nf.endsWith(`/${normLower}`);
      });
      if (byBase.length === 1) {
        norm = byBase[0].replace(/\\/g, '/');
      }
    } else {
      const bySuffix = opts.workspaceFiles.filter((f) =>
        f.replace(/\\/g, '/').toLowerCase().endsWith(`/${normLower}`)
      );
      if (bySuffix.length === 1) {
        norm = bySuffix[0].replace(/\\/g, '/');
      }
    }
  }

  if (lineStart !== null && lineEnd !== null && lineEnd < lineStart) {
    const tmp = lineStart;
    lineStart = lineEnd;
    lineEnd = tmp;
  }

  return {
    path: norm,
    lineStart: lineStart !== null && Number.isFinite(lineStart) && lineStart > 0 ? lineStart : null,
    lineEnd: lineEnd !== null && Number.isFinite(lineEnd) && lineEnd > 0 ? lineEnd : null
  };
}

const SOURCE_FILE_EXT_RE =
  /\.(ts|tsx|js|jsx|mjs|cjs|py|java|kt|go|rs|swift|cpp|cc|c|h|hpp|cs|rb|php|vue|svelte|css|scss|less|html|htm|json|jsonc|yaml|yml|toml|md|mdx|sql|sh|ps1|bat|gradle|xml|xlsx|xls|csv|tsv|docx|pptx|pdf|db|sqlite|sqlite3|duckdb|glb|gltf|stl|obj|ttf|otf|woff|woff2|zip|tar|tgz|gz|png|jpg|jpeg|webp|gif|svg|mp4|webm|mov|mp3|wav|ogg)$/i;

const BARE_PREVIEWABLE_FILE_EXT_RE =
  /\.(xlsx|xls|csv|tsv|docx|pptx|pdf|db|sqlite|sqlite3|duckdb|glb|gltf|stl|obj)$/i;

/**
 * Returns true if an inline code span looks like a clickable workspace file reference
 * (e.g. `apps/web/src/App.tsx`, `apps/web/src/App.tsx:42-50`, `ComposerBox.tsx#L120`,
 * or previewable document artifacts such as `employees_mock.xlsx` / `report.pdf`).
 */
export function isLikelyCodeFileRef(token: string): boolean {
  const trimmed = token.trim();
  if (!trimmed || trimmed.length > 260 || /\s/.test(trimmed)) return false;
  if (/^https?:\/\//i.test(trimmed)) return false;
  const parsed = parseFileReference(trimmed);
  if (!parsed.path) return false;
  if (!SOURCE_FILE_EXT_RE.test(parsed.path)) return false;
  return (
    parsed.path.includes('/') ||
    parsed.lineStart !== null ||
    BARE_PREVIEWABLE_FILE_EXT_RE.test(parsed.path)
  );
}

/**
 * Splits a workspace-relative path into directory prefix (with trailing slash) and leaf filename.
 */
export function splitDirAndLeaf(filePath: string): { dirPrefix: string; leaf: string } {
  const norm = filePath.replace(/\\/g, '/');
  const idx = norm.lastIndexOf('/');
  if (idx < 0) return { dirPrefix: '', leaf: norm };
  return { dirPrefix: norm.slice(0, idx + 1), leaf: norm.slice(idx + 1) };
}
