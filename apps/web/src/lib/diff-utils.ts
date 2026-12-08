export interface DiffLineItem {
  kind: 'hunk' | 'add' | 'del' | 'ctx';
  text: string;
}

export interface FileDiffSummary {
  added: number;
  removed: number;
  lines: DiffLineItem[];
}

function splitLines(text: string): string[] {
  if (!text) return [];
  const normalized = text.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  if (lines.length > 1 && lines[lines.length - 1] === '') {
    lines.pop();
  }
  return lines;
}

/**
 * Computes a compact line-level diff between oldText and newText, trimming
 * common leading/trailing unchanged lines while keeping up to 2 context lines.
 */
export function buildPairDiff(oldText: string, newText: string): FileDiffSummary {
  const oldLines = splitLines(oldText);
  const newLines = splitLines(newText);

  let prefix = 0;
  while (prefix < oldLines.length && prefix < newLines.length && oldLines[prefix] === newLines[prefix]) {
    prefix += 1;
  }

  let suffix = 0;
  while (
    suffix < oldLines.length - prefix &&
    suffix < newLines.length - prefix &&
    oldLines[oldLines.length - 1 - suffix] === newLines[newLines.length - 1 - suffix]
  ) {
    suffix += 1;
  }

  const removedSlice = oldLines.slice(prefix, oldLines.length - suffix);
  const addedSlice = newLines.slice(prefix, newLines.length - suffix);

  const lines: DiffLineItem[] = [];
  const ctxBefore = oldLines.slice(Math.max(0, prefix - 2), prefix);
  for (const l of ctxBefore) {
    lines.push({ kind: 'ctx', text: l });
  }
  for (const l of removedSlice) {
    lines.push({ kind: 'del', text: l });
  }
  for (const l of addedSlice) {
    lines.push({ kind: 'add', text: l });
  }
  const ctxAfter = oldLines.slice(oldLines.length - suffix, Math.min(oldLines.length, oldLines.length - suffix + 2));
  for (const l of ctxAfter) {
    lines.push({ kind: 'ctx', text: l });
  }

  return {
    added: addedSlice.length,
    removed: removedSlice.length,
    lines
  };
}

/**
 * Parses a unified `git diff` string into a map keyed by normalized repo-relative path.
 */
export function parseUnifiedGitDiffByFile(rawDiff: string): Record<string, FileDiffSummary> {
  const map: Record<string, FileDiffSummary> = {};
  if (!rawDiff || !rawDiff.trim()) return map;

  const chunks = rawDiff.split(/^diff --git /m).filter((c) => c.trim().length > 0);
  for (const chunk of chunks) {
    const rawLines = chunk.replace(/\r\n/g, '\n').split('\n');
    const header = rawLines[0] ?? '';
    let filePath = '';
    const bMatch = header.match(/ b\/(.+)$/);
    if (bMatch?.[1]) {
      filePath = bMatch[1].trim().replace(/^"|"$/g, '');
    }
    for (const line of rawLines.slice(1, 8)) {
      if (line.startsWith('+++ b/')) {
        filePath = line.slice(6).trim().replace(/^"|"$/g, '');
        break;
      }
      if (line.startsWith('--- a/') && !filePath) {
        filePath = line.slice(6).trim().replace(/^"|"$/g, '');
      }
    }
    if (!filePath) continue;

    let added = 0;
    let removed = 0;
    const lines: DiffLineItem[] = [];
    let inHunk = false;

    for (const line of rawLines.slice(1)) {
      if (line.startsWith('@@')) {
        inHunk = true;
        lines.push({ kind: 'hunk', text: line });
        continue;
      }
      if (!inHunk) continue;
      if (line.startsWith('+') && !line.startsWith('+++')) {
        added += 1;
        lines.push({ kind: 'add', text: line.slice(1) });
      } else if (line.startsWith('-') && !line.startsWith('---')) {
        removed += 1;
        lines.push({ kind: 'del', text: line.slice(1) });
      } else if (line.startsWith(' ')) {
        lines.push({ kind: 'ctx', text: line.slice(1) });
      }
    }

    const normKey = filePath.replace(/\\/g, '/').replace(/^\.\//, '');
    map[normKey] = { added, removed, lines };
  }

  return map;
}

/**
 * Extracts inline diff lines and +added / -removed counts from common agent edit tool payloads.
 */
export function extractEditStepDiff(
  params: Record<string, unknown>,
  rawContent: string,
  toolName: string
): FileDiffSummary | null {
  // 1. Multi-edit arrays (Edits / ReplacementChunks / edits)
  const multiList =
    (Array.isArray(params.Edits) ? params.Edits : null) ??
    (Array.isArray(params.edits) ? params.edits : null) ??
    (Array.isArray(params.ReplacementChunks) ? params.ReplacementChunks : null);
  if (multiList && multiList.length > 0) {
    let added = 0;
    let removed = 0;
    const lines: DiffLineItem[] = [];
    multiList.forEach((entry, idx) => {
      const obj = entry as Record<string, unknown>;
      const oldStr = String(
        obj.Target ?? obj.TargetContent ?? obj.old_string ?? obj.oldText ?? ''
      );
      const newStr = String(
        obj.Replacement ?? obj.ReplacementContent ?? obj.new_string ?? obj.newText ?? ''
      );
      if (!oldStr && !newStr) return;
      if (idx > 0 && lines.length > 0) {
        lines.push({ kind: 'hunk', text: `@@ edit ${idx + 1} @@` });
      }
      const part = buildPairDiff(oldStr, newStr);
      added += part.added;
      removed += part.removed;
      lines.push(...part.lines);
    });
    if (lines.length > 0) {
      return { added, removed, lines };
    }
  }

  // 2. Single target/replacement pair (edit_file, Edit, replace_file_content)
  const oldStr = params.old_string ?? params.oldText ?? params.Target ?? params.TargetContent;
  const newStr = params.new_string ?? params.newText ?? params.Replacement ?? params.ReplacementContent;
  if (typeof oldStr === 'string' || typeof newStr === 'string') {
    const part = buildPairDiff(
      typeof oldStr === 'string' ? oldStr : '',
      typeof newStr === 'string' ? newStr : ''
    );
    if (part.added > 0 || part.removed > 0) {
      return part;
    }
  }

  // 3. Patch / unified diff payload (apply_patch, patch, diff)
  const patchText =
    typeof params.patch === 'string'
      ? params.patch
      : typeof params.diff === 'string'
        ? params.diff
        : rawContent.includes('@@') && (rawContent.includes('\n+') || rawContent.includes('\n-'))
          ? rawContent
          : '';
  if (patchText) {
    const rawLines = patchText.replace(/\r\n/g, '\n').split('\n');
    let added = 0;
    let removed = 0;
    const lines: DiffLineItem[] = [];
    for (const line of rawLines) {
      if (line.startsWith('@@')) {
        lines.push({ kind: 'hunk', text: line });
      } else if (line.startsWith('+') && !line.startsWith('+++')) {
        added += 1;
        lines.push({ kind: 'add', text: line.slice(1) });
      } else if (line.startsWith('-') && !line.startsWith('---')) {
        removed += 1;
        lines.push({ kind: 'del', text: line.slice(1) });
      } else if (line.startsWith(' ')) {
        lines.push({ kind: 'ctx', text: line.slice(1) });
      }
    }
    if (added > 0 || removed > 0) {
      return { added, removed, lines };
    }
  }

  // 4. Full file write (write_file, Write, write_to_file, create_file)
  const contentStr = params.Content ?? params.content ?? params.CodeContent;
  if (
    typeof contentStr === 'string' &&
    contentStr.length > 0 &&
    /write|create/i.test(toolName)
  ) {
    const addedLines = splitLines(contentStr);
    return {
      added: addedLines.length,
      removed: 0,
      lines: addedLines.map((l) => ({ kind: 'add' as const, text: l }))
    };
  }

  return null;
}

export function lookupFileGitDiff(
  diffMap: Record<string, FileDiffSummary>,
  filePath: string | null | undefined
): FileDiffSummary | null {
  if (!filePath) return null;
  const norm = filePath.replace(/\\/g, '/').replace(/^\.\//, '');
  if (diffMap[norm]) return diffMap[norm];
  const lower = norm.toLowerCase();
  for (const [k, v] of Object.entries(diffMap)) {
    const kl = k.toLowerCase();
    if (kl === lower || kl.endsWith(`/${lower}`) || lower.endsWith(`/${kl}`)) {
      return v;
    }
  }
  return null;
}
