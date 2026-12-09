export interface MobileDiffLine {
  kind: 'context' | 'add' | 'del' | 'hunk';
  oldLine: number | null;
  newLine: number | null;
  text: string;
}

export interface MobileDiffFileChunk {
  filePath: string;
  additions: number;
  deletions: number;
  hunks: number;
  lines: MobileDiffLine[];
  truncated: boolean;
}

export interface MobileWidgetSnapshotPayload {
  runningTasks: number;
  pendingApprovals: number;
  summary: string;
  activeTaskId?: string | null;
  pendingApprovalId?: string | null;
}

export function buildMobileDiffChunks(
  unifiedDiff: string,
  maxLinesPerFile = 250
): MobileDiffFileChunk[] {
  const files: MobileDiffFileChunk[] = [];
  let current: MobileDiffFileChunk | null = null;
  let oldLine = 0;
  let newLine = 0;

  for (const rawLine of unifiedDiff.split(/\r?\n/)) {
    if (rawLine.startsWith('diff --git ')) {
      const m = /^diff --git a\/(.+?) b\/(.+)$/.exec(rawLine);
      current = {
        filePath: m?.[2] ?? rawLine.slice(11),
        additions: 0,
        deletions: 0,
        hunks: 0,
        lines: [],
        truncated: false
      };
      files.push(current);
      continue;
    }

    if (!current) continue;
    if (
      rawLine.startsWith('index ') ||
      rawLine.startsWith('--- ') ||
      rawLine.startsWith('+++ ')
    ) {
      continue;
    }

    if (rawLine.startsWith('@@ ')) {
      const hunkMatch = /@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(rawLine);
      oldLine = hunkMatch ? Number(hunkMatch[1]) : 0;
      newLine = hunkMatch ? Number(hunkMatch[2]) : 0;
      current.hunks += 1;
      if (current.lines.length < maxLinesPerFile) {
        current.lines.push({ kind: 'hunk', oldLine: null, newLine: null, text: rawLine });
      } else {
        current.truncated = true;
      }
      continue;
    }

    if (rawLine.startsWith('+')) {
      current.additions += 1;
      if (current.lines.length < maxLinesPerFile) {
        current.lines.push({ kind: 'add', oldLine: null, newLine, text: rawLine.slice(1) });
      } else {
        current.truncated = true;
      }
      newLine += 1;
    } else if (rawLine.startsWith('-')) {
      current.deletions += 1;
      if (current.lines.length < maxLinesPerFile) {
        current.lines.push({ kind: 'del', oldLine, newLine: null, text: rawLine.slice(1) });
      } else {
        current.truncated = true;
      }
      oldLine += 1;
    } else if (rawLine.startsWith(' ')) {
      if (current.lines.length < maxLinesPerFile) {
        current.lines.push({ kind: 'context', oldLine, newLine, text: rawLine.slice(1) });
      } else {
        current.truncated = true;
      }
      oldLine += 1;
      newLine += 1;
    }
  }

  return files;
}
