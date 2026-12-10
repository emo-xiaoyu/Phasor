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

export interface ParsedDiffLine {
  kind: 'add' | 'del' | 'ctx';
  text: string;
  oldLine: number | null;
  newLine: number | null;
}

export interface ParsedDiffHunk {
  id: string;
  header: string;
  oldStart: number;
  oldCount: number;
  newStart: number;
  newCount: number;
  lines: ParsedDiffLine[];
  /** Self-contained unified patch for this hunk (compatible with `git apply`) */
  rawPatch: string;
}

export interface ParsedFileDiff {
  filePath: string;
  oldPath: string;
  newPath: string;
  added: number;
  removed: number;
  isNew: boolean;
  isDeleted: boolean;
  hunks: ParsedDiffHunk[];
}

export interface InlineDiffSegment {
  text: string;
  changed: boolean;
}

export interface SplitDiffRow {
  left: ParsedDiffLine | null;
  right: ParsedDiffLine | null;
  leftSegments?: InlineDiffSegment[];
  rightSegments?: InlineDiffSegment[];
}

/**
 * Parses a unified `git diff` string into structured file diffs with true old/new line numbers
 * and per-hunk runnable patches for hunk-level staging or reverting.
 */
export function parseUnifiedDiffFiles(rawDiff: string): ParsedFileDiff[] {
  if (!rawDiff || !rawDiff.trim()) return [];

  const chunks = rawDiff
    .replace(/\r\n/g, '\n')
    .split(/^diff --git /m)
    .filter((c) => c.trim().length > 0);

  const files: ParsedFileDiff[] = [];

  chunks.forEach((chunk, chunkIdx) => {
    const rawLines = chunk.split('\n');
    const firstLine = rawLines[0] ?? '';
    let oldPath = '';
    let newPath = '';
    let oldHeaderLine = '';
    let newHeaderLine = '';
    let isNew = false;
    let isDeleted = false;

    const abMatch = firstLine.match(/^a\/(.+?)\s+b\/(.+)$/);
    if (abMatch) {
      oldPath = abMatch[1].replace(/^"|"$/g, '');
      newPath = abMatch[2].replace(/^"|"$/g, '');
    }

    const hunks: ParsedDiffHunk[] = [];
    let currentHunk: {
      header: string;
      oldStart: number;
      oldCount: number;
      newStart: number;
      newCount: number;
      oldCur: number;
      newCur: number;
      lines: ParsedDiffLine[];
      rawBody: string[];
    } | null = null;

    let totalAdded = 0;
    let totalRemoved = 0;

    const flushHunk = () => {
      if (!currentHunk) return;
      const fromLine = oldHeaderLine || `--- ${isNew ? '/dev/null' : `a/${oldPath || newPath}`}`;
      const toLine = newHeaderLine || `+++ ${isDeleted ? '/dev/null' : `b/${newPath || oldPath}`}`;
      const rawPatch = [fromLine, toLine, currentHunk.header, ...currentHunk.rawBody].join('\n') + '\n';
      hunks.push({
        id: `f${chunkIdx}-h${hunks.length}`,
        header: currentHunk.header,
        oldStart: currentHunk.oldStart,
        oldCount: currentHunk.oldCount,
        newStart: currentHunk.newStart,
        newCount: currentHunk.newCount,
        lines: currentHunk.lines,
        rawPatch
      });
      currentHunk = null;
    };

    for (let i = 1; i < rawLines.length; i++) {
      const line = rawLines[i];
      if (!currentHunk) {
        if (line.startsWith('new file mode')) {
          isNew = true;
          continue;
        }
        if (line.startsWith('deleted file mode')) {
          isDeleted = true;
          continue;
        }
        if (line.startsWith('--- ')) {
          oldHeaderLine = line;
          const p = line.slice(4).trim();
          if (p === '/dev/null') isNew = true;
          else oldPath = p.replace(/^a\//, '').replace(/^"|"$/g, '');
          continue;
        }
        if (line.startsWith('+++ ')) {
          newHeaderLine = line;
          const p = line.slice(4).trim();
          if (p === '/dev/null') isDeleted = true;
          else newPath = p.replace(/^b\//, '').replace(/^"|"$/g, '');
          continue;
        }
      }

      if (line.startsWith('@@')) {
        flushHunk();
        const m = line.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
        const oldStart = m ? Number(m[1]) : 1;
        const oldCount = m && m[2] !== undefined ? Number(m[2]) : 1;
        const newStart = m ? Number(m[3]) : 1;
        const newCount = m && m[4] !== undefined ? Number(m[4]) : 1;
        currentHunk = {
          header: line,
          oldStart,
          oldCount,
          newStart,
          newCount,
          oldCur: oldStart,
          newCur: newStart,
          lines: [],
          rawBody: []
        };
        continue;
      }

      if (!currentHunk) continue;

      if (line.startsWith('+')) {
        totalAdded += 1;
        currentHunk.lines.push({
          kind: 'add',
          text: line.slice(1),
          oldLine: null,
          newLine: currentHunk.newCur++
        });
        currentHunk.rawBody.push(line);
      } else if (line.startsWith('-')) {
        totalRemoved += 1;
        currentHunk.lines.push({
          kind: 'del',
          text: line.slice(1),
          oldLine: currentHunk.oldCur++,
          newLine: null
        });
        currentHunk.rawBody.push(line);
      } else if (line.startsWith(' ')) {
        currentHunk.lines.push({
          kind: 'ctx',
          text: line.slice(1),
          oldLine: currentHunk.oldCur++,
          newLine: currentHunk.newCur++
        });
        currentHunk.rawBody.push(line);
      } else if (line.startsWith('\\ No newline at end of file')) {
        currentHunk.rawBody.push(line);
      }
    }

    flushHunk();

    const filePath = (newPath || oldPath).replace(/\\/g, '/').replace(/^\.\//, '');
    if (filePath && (hunks.length > 0 || isNew || isDeleted)) {
      files.push({
        filePath,
        oldPath: oldPath || filePath,
        newPath: newPath || filePath,
        added: totalAdded,
        removed: totalRemoved,
        isNew,
        isDeleted,
        hunks
      });
    }
  });

  return files;
}

function tokenizeForInlineDiff(text: string): string[] {
  return text.match(/[\w\u4e00-\u9fff]+|\s+|[^\w\s\u4e00-\u9fff]/g) ?? [];
}

function mergeSegments(segments: InlineDiffSegment[]): InlineDiffSegment[] {
  const out: InlineDiffSegment[] = [];
  for (const seg of segments) {
    if (!seg.text) continue;
    const prev = out[out.length - 1];
    if (prev && prev.changed === seg.changed) {
      prev.text += seg.text;
    } else {
      out.push({ ...seg });
    }
  }
  return out;
}

/**
 * Computes word/token-level inline diff segments between a removed line and an added line.
 */
export function computeInlineDiff(
  oldText: string,
  newText: string
): { oldSegments: InlineDiffSegment[]; newSegments: InlineDiffSegment[] } {
  if (oldText === newText) {
    return {
      oldSegments: [{ text: oldText, changed: false }],
      newSegments: [{ text: newText, changed: false }]
    };
  }
  const a = tokenizeForInlineDiff(oldText);
  const b = tokenizeForInlineDiff(newText);

  // Guard against pathological very long minified lines
  if (a.length * b.length > 40_000) {
    return {
      oldSegments: [{ text: oldText, changed: true }],
      newSegments: [{ text: newText, changed: true }]
    };
  }

  const m = a.length;
  const n = b.length;
  const dp: Uint16Array[] = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const oldSegs: InlineDiffSegment[] = [];
  const newSegs: InlineDiffSegment[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      oldSegs.push({ text: a[i], changed: false });
      newSegs.push({ text: b[j], changed: false });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      oldSegs.push({ text: a[i], changed: true });
      i += 1;
    } else {
      newSegs.push({ text: b[j], changed: true });
      j += 1;
    }
  }
  while (i < m) {
    oldSegs.push({ text: a[i++], changed: true });
  }
  while (j < n) {
    newSegs.push({ text: b[j++], changed: true });
  }

  return {
    oldSegments: mergeSegments(oldSegs),
    newSegments: mergeSegments(newSegs)
  };
}

/**
 * Aligns hunk lines into side-by-side Split Diff rows with paired word-level inline segments.
 */
export function buildSplitDiffRows(hunk: ParsedDiffHunk): SplitDiffRow[] {
  const rows: SplitDiffRow[] = [];
  let i = 0;
  const lines = hunk.lines;

  while (i < lines.length) {
    const cur = lines[i];
    if (cur.kind === 'ctx') {
      rows.push({ left: cur, right: cur });
      i += 1;
      continue;
    }

    const dels: ParsedDiffLine[] = [];
    const adds: ParsedDiffLine[] = [];
    while (i < lines.length && lines[i].kind === 'del') {
      dels.push(lines[i++]);
    }
    while (i < lines.length && lines[i].kind === 'add') {
      adds.push(lines[i++]);
    }

    const count = Math.max(dels.length, adds.length);
    for (let k = 0; k < count; k++) {
      const left = dels[k] ?? null;
      const right = adds[k] ?? null;
      if (left && right) {
        const inline = computeInlineDiff(left.text, right.text);
        rows.push({
          left,
          right,
          leftSegments: inline.oldSegments,
          rightSegments: inline.newSegments
        });
      } else {
        rows.push({ left, right });
      }
    }
  }

  return rows;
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

export function lookupParsedFileDiff(
  files: ParsedFileDiff[],
  filePath: string | null | undefined
): ParsedFileDiff | null {
  if (!filePath || files.length === 0) return null;
  const norm = filePath.replace(/\\/g, '/').replace(/^\.\//, '');
  const lower = norm.toLowerCase();
  const exact = files.find((f) => f.filePath.replace(/\\/g, '/').toLowerCase() === lower);
  if (exact) return exact;
  return (
    files.find((f) => {
      const fl = f.filePath.replace(/\\/g, '/').toLowerCase();
      return fl.endsWith(`/${lower}`) || lower.endsWith(`/${fl}`);
    }) ?? null
  );
}

export interface MergedFileDiffRow {
  kind: 'ctx' | 'add' | 'del';
  text: string;
  oldLine: number | null;
  newLine: number | null;
  /** 0-based index into current file's lines array for syntax highlighting; null for deleted lines */
  fileLineIndex: number | null;
  hunkIndex: number | null;
}

/**
 * Merges a file's current lines with its parsed unified Git diff hunks into a continuous
 * inline red/green editor view with exact old/new line numbers.
 */
export function buildMergedInlineFileDiff(
  fileLines: string[],
  parsedDiff: ParsedFileDiff
): MergedFileDiffRow[] {
  const rows: MergedFileDiffRow[] = [];
  const sortedHunks = [...parsedDiff.hunks].sort((a, b) => a.newStart - b.newStart);
  let cursorNew = 1;
  let oldDelta = 0;

  sortedHunks.forEach((hunk, hunkIdx) => {
    const targetStart = Math.max(1, hunk.newStart);
    while (cursorNew < targetStart && cursorNew <= fileLines.length) {
      rows.push({
        kind: 'ctx',
        text: fileLines[cursorNew - 1] ?? '',
        oldLine: Math.max(1, cursorNew - oldDelta),
        newLine: cursorNew,
        fileLineIndex: cursorNew - 1,
        hunkIndex: null
      });
      cursorNew += 1;
    }

    for (const line of hunk.lines) {
      if (line.kind === 'del') {
        rows.push({
          kind: 'del',
          text: line.text,
          oldLine: line.oldLine,
          newLine: null,
          fileLineIndex: null,
          hunkIndex: hunkIdx
        });
      } else {
        const nLine = line.newLine ?? cursorNew;
        const idx = nLine >= 1 && nLine <= fileLines.length ? nLine - 1 : null;
        rows.push({
          kind: line.kind,
          text: idx !== null ? fileLines[idx] : line.text,
          oldLine: line.oldLine,
          newLine: nLine,
          fileLineIndex: idx,
          hunkIndex: line.kind === 'add' ? hunkIdx : null
        });
        if (nLine >= cursorNew) {
          cursorNew = nLine + 1;
        }
      }
    }

    oldDelta += hunk.newCount - hunk.oldCount;
  });

  while (cursorNew <= fileLines.length) {
    rows.push({
      kind: 'ctx',
      text: fileLines[cursorNew - 1] ?? '',
      oldLine: Math.max(1, cursorNew - oldDelta),
      newLine: cursorNew,
      fileLineIndex: cursorNew - 1,
      hunkIndex: null
    });
    cursorNew += 1;
  }

  return rows;
}
