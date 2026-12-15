import {
  Check,
  ChevronDown,
  ChevronRight,
  Columns2,
  FileCode2,
  Plus,
  RotateCcw,
  Rows3
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useI18n } from '../i18n';
import { usePhasorStore } from '../store';
import {
  type InlineDiffSegment,
  type ParsedDiffHunk,
  type ParsedFileDiff,
  buildSplitDiffRows,
  computeInlineDiff,
  parseUnifiedDiffFiles
} from '../lib/diff-utils';
import { type HighlightToken, useHighlightedCode } from '../lib/syntaxHighlight';

interface CodeDiffViewerProps {
  patch: string;
  onHunkAction?: (patch: string, action: 'stage' | 'discard') => Promise<void>;
  defaultMode?: 'unified' | 'split';
}

function renderTokensWithInlineSegments(
  rawText: string,
  tokens: HighlightToken[] | undefined,
  segments: InlineDiffSegment[] | undefined,
  highlightClass: string
) {
  if (!segments || segments.every((s) => !s.changed)) {
    if (!tokens || tokens.length === 0) {
      return rawText || ' ';
    }
    return tokens.map((tok, i) => (
      <span
        key={i}
        style={{
          color: tok.color,
          fontStyle: tok.fontStyle && tok.fontStyle & 1 ? 'italic' : undefined,
          fontWeight: tok.fontStyle && tok.fontStyle & 2 ? 600 : undefined
        }}
      >
        {tok.content}
      </span>
    ));
  }

  // Build character-level changed mask from inline diff segments
  const changedMask = new Uint8Array(rawText.length);
  let pos = 0;
  for (const seg of segments) {
    if (seg.changed) {
      changedMask.fill(1, pos, Math.min(rawText.length, pos + seg.text.length));
    }
    pos += seg.text.length;
  }

  if (!tokens || tokens.length === 0) {
    return segments.map((seg, idx) =>
      seg.changed ? (
        <mark key={idx} className={`${highlightClass} rounded-[2px] px-[1px] text-inherit`}>
          {seg.text}
        </mark>
      ) : (
        <span key={idx}>{seg.text}</span>
      )
    );
  }

  // Intersect Shiki syntax tokens with word-level changed spans
  const pieces: React.ReactNode[] = [];
  let charIdx = 0;
  let keyCounter = 0;

  for (const tok of tokens) {
    const text = tok.content;
    if (!text) continue;
    let runStart = 0;
    let runChanged = changedMask[charIdx] === 1;

    for (let i = 1; i <= text.length; i++) {
      const nextChanged = i < text.length ? changedMask[charIdx + i] === 1 : !runChanged;
      if (i === text.length || nextChanged !== runChanged) {
        const slice = text.slice(runStart, i);
        const style = {
          color: tok.color,
          fontStyle: tok.fontStyle && tok.fontStyle & 1 ? ('italic' as const) : undefined,
          fontWeight: tok.fontStyle && tok.fontStyle & 2 ? 600 : undefined
        };
        if (runChanged) {
          pieces.push(
            <mark
              key={keyCounter++}
              style={style}
              className={`${highlightClass} rounded-[2px]`}
            >
              {slice}
            </mark>
          );
        } else {
          pieces.push(
            <span key={keyCounter++} style={style}>
              {slice}
            </span>
          );
        }
        runStart = i;
        runChanged = nextChanged;
      }
    }
    charIdx += text.length;
  }

  return pieces.length > 0 ? pieces : ' ';
}

function buildUnifiedInlineMap(hunk: ParsedDiffHunk): Map<number, InlineDiffSegment[]> {
  const map = new Map<number, InlineDiffSegment[]>();
  const lines = hunk.lines;
  let i = 0;
  while (i < lines.length) {
    if (lines[i].kind !== 'del') {
      i += 1;
      continue;
    }
    const delStart = i;
    while (i < lines.length && lines[i].kind === 'del') i += 1;
    const addStart = i;
    while (i < lines.length && lines[i].kind === 'add') i += 1;
    const pairCount = Math.min(addStart - delStart, i - addStart);
    for (let k = 0; k < pairCount; k++) {
      const delIdx = delStart + k;
      const addIdx = addStart + k;
      const inline = computeInlineDiff(lines[delIdx].text, lines[addIdx].text);
      map.set(delIdx, inline.oldSegments);
      map.set(addIdx, inline.newSegments);
    }
  }
  return map;
}

function DiffFileSection({
  file,
  mode,
  isZh,
  onHunkAction
}: {
  file: ParsedFileDiff;
  mode: 'unified' | 'split';
  isZh: boolean;
  onHunkAction?: (patch: string, action: 'stage' | 'discard') => Promise<void>;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [busyHunkId, setBusyHunkId] = useState<string | null>(null);
  const [doneHunkId, setDoneHunkId] = useState<string | null>(null);

  // Concatenate all line texts for a single Shiki highlight pass per file
  const { combinedText, lineOffsetByHunk } = useMemo(() => {
    const allLines: string[] = [];
    const offsets = new Map<string, number>();
    for (const hunk of file.hunks) {
      offsets.set(hunk.id, allLines.length);
      for (const line of hunk.lines) {
        allLines.push(line.text);
      }
    }
    return { combinedText: allLines.join('\n'), lineOffsetByHunk: offsets };
  }, [file]);

  const tokenLines = useHighlightedCode(combinedText, file.filePath);

  const triggerHunkAction = async (hunk: ParsedDiffHunk, action: 'stage' | 'discard') => {
    if (!onHunkAction) return;
    setBusyHunkId(`${hunk.id}:${action}`);
    try {
      await onHunkAction(hunk.rawPatch, action);
      setDoneHunkId(`${hunk.id}:${action}`);
      setTimeout(() => setDoneHunkId(null), 1200);
    } finally {
      setBusyHunkId(null);
    }
  };

  return (
    <div className="mb-2.5 overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-2xs">
      {/* File Header */}
      <button
        type="button"
        onClick={() => setCollapsed((c) => !c)}
        className="flex w-full items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50/90 px-2.5 py-1.5 text-left transition hover:bg-slate-100/80"
      >
        <div className="flex min-w-0 items-center gap-1.5">
          {collapsed ? (
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          )}
          <FileCode2 className="h-3.5 w-3.5 shrink-0 text-sky-600" />
          <span className="truncate font-mono text-[11px] font-semibold text-slate-800">
            {file.filePath}
          </span>
          {file.isNew && (
            <span className="rounded bg-emerald-100 px-1 py-0 text-[9.5px] font-semibold text-emerald-700">
              NEW
            </span>
          )}
          {file.isDeleted && (
            <span className="rounded bg-rose-100 px-1 py-0 text-[9.5px] font-semibold text-rose-700">
              DEL
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1.5 font-mono text-[10.5px]">
          {file.added > 0 && <span className="font-semibold text-emerald-600">+{file.added}</span>}
          {file.removed > 0 && <span className="font-semibold text-rose-600">-{file.removed}</span>}
        </div>
      </button>

      {!collapsed &&
        file.hunks.map((hunk) => {
          const baseOffset = lineOffsetByHunk.get(hunk.id) ?? 0;
          const unifiedInline = mode === 'unified' ? buildUnifiedInlineMap(hunk) : null;
          const splitRows = mode === 'split' ? buildSplitDiffRows(hunk) : null;

          // Map each ParsedDiffLine object back to its Shiki token line index
          const lineTokenIndex = new Map<object, number>();
          hunk.lines.forEach((l, idx) => {
            lineTokenIndex.set(l, baseOffset + idx);
          });

          return (
            <div key={hunk.id} className="border-b border-slate-100 last:border-b-0">
              {/* Hunk Header + Per-Hunk Stage/Discard Actions */}
              <div className="flex items-center justify-between gap-2 bg-sky-50/75 px-2.5 py-1 font-mono text-[10px] text-sky-800">
                <span className="truncate">{hunk.header}</span>
                {onHunkAction && !file.isNew && !file.isDeleted && (
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      disabled={busyHunkId !== null}
                      onClick={() => void triggerHunkAction(hunk, 'stage')}
                      className="inline-flex items-center gap-0.5 rounded border border-emerald-200 bg-white px-1.5 py-0.5 font-sans text-[10px] font-medium text-emerald-700 transition hover:bg-emerald-50 disabled:opacity-50"
                      title={isZh ? '仅暂存此改动块' : 'Stage this hunk'}
                    >
                      {doneHunkId === `${hunk.id}:stage` ? (
                        <Check className="h-2.5 w-2.5" />
                      ) : (
                        <Plus className="h-2.5 w-2.5" />
                      )}
                      <span>{isZh ? '暂存块' : 'Stage'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyHunkId !== null}
                      onClick={() => void triggerHunkAction(hunk, 'discard')}
                      className="inline-flex items-center gap-0.5 rounded border border-rose-200 bg-white px-1.5 py-0.5 font-sans text-[10px] font-medium text-rose-700 transition hover:bg-rose-50 disabled:opacity-50"
                      title={isZh ? '撤回此改动块' : 'Discard this hunk'}
                    >
                      <RotateCcw className="h-2.5 w-2.5" />
                      <span>{isZh ? '撤回块' : 'Discard'}</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Unified Diff View */}
              {mode === 'unified' && (
                <div className="overflow-x-auto font-mono text-[11px] leading-[1.55]">
                  <table className="w-full border-collapse">
                    <tbody>
                      {hunk.lines.map((line, idx) => {
                        const rowCls =
                          line.kind === 'add'
                            ? 'bg-emerald-50/75'
                            : line.kind === 'del'
                              ? 'bg-rose-50/75'
                              : 'bg-white';
                        const gutterCls =
                          line.kind === 'add'
                            ? 'bg-emerald-100/60 text-emerald-700'
                            : line.kind === 'del'
                              ? 'bg-rose-100/60 text-rose-700'
                              : 'text-slate-400';
                        const sign = line.kind === 'add' ? '+' : line.kind === 'del' ? '-' : ' ';
                        const segs = unifiedInline?.get(idx);
                        const tokLine = tokenLines?.[baseOffset + idx];
                        return (
                          <tr key={idx} className={rowCls}>
                            <td
                              className={`w-9 select-none border-r border-slate-100 px-1.5 text-right text-[10px] ${gutterCls}`}
                            >
                              {line.oldLine ?? ''}
                            </td>
                            <td
                              className={`w-9 select-none border-r border-slate-100 px-1.5 text-right text-[10px] ${gutterCls}`}
                            >
                              {line.newLine ?? ''}
                            </td>
                            <td
                              className={`w-4 select-none text-center font-semibold ${
                                line.kind === 'add'
                                  ? 'text-emerald-600'
                                  : line.kind === 'del'
                                    ? 'text-rose-600'
                                    : 'text-slate-300'
                              }`}
                            >
                              {sign}
                            </td>
                            <td className="pr-3 whitespace-pre text-slate-800">
                              {renderTokensWithInlineSegments(
                                line.text,
                                tokLine,
                                segs,
                                line.kind === 'add' ? 'bg-emerald-200/85' : 'bg-rose-200/85'
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Split Diff View */}
              {mode === 'split' && splitRows && (
                <div className="overflow-x-auto font-mono text-[11px] leading-[1.55]">
                  <table className="w-full table-fixed border-collapse">
                    <tbody>
                      {splitRows.map((row, idx) => {
                        const leftTok = row.left
                          ? tokenLines?.[lineTokenIndex.get(row.left) ?? -1]
                          : undefined;
                        const rightTok = row.right
                          ? tokenLines?.[lineTokenIndex.get(row.right) ?? -1]
                          : undefined;
                        const leftBg =
                          row.left?.kind === 'del'
                            ? 'bg-rose-50/75'
                            : row.left
                              ? 'bg-white'
                              : 'bg-slate-50/70';
                        const rightBg =
                          row.right?.kind === 'add'
                            ? 'bg-emerald-50/75'
                            : row.right
                              ? 'bg-white'
                              : 'bg-slate-50/70';
                        return (
                          <tr key={idx} className="border-b border-slate-100/60 last:border-b-0">
                            <td
                              className={`w-9 select-none border-r border-slate-100 px-1.5 text-right text-[10px] ${
                                row.left?.kind === 'del'
                                  ? 'bg-rose-100/60 text-rose-700'
                                  : 'bg-slate-50/60 text-slate-400'
                              }`}
                            >
                              {row.left?.oldLine ?? ''}
                            </td>
                            <td
                              className={`w-[calc(50%-36px)] overflow-x-auto border-r border-slate-200/80 px-2 whitespace-pre text-slate-800 ${leftBg}`}
                            >
                              {row.left
                                ? renderTokensWithInlineSegments(
                                    row.left.text,
                                    leftTok,
                                    row.leftSegments,
                                    'bg-rose-200/85'
                                  )
                                : ' '}
                            </td>
                            <td
                              className={`w-9 select-none border-r border-slate-100 px-1.5 text-right text-[10px] ${
                                row.right?.kind === 'add'
                                  ? 'bg-emerald-100/60 text-emerald-700'
                                  : 'bg-slate-50/60 text-slate-400'
                              }`}
                            >
                              {row.right?.newLine ?? ''}
                            </td>
                            <td
                              className={`w-[calc(50%-36px)] overflow-x-auto px-2 whitespace-pre text-slate-800 ${rightBg}`}
                            >
                              {row.right
                                ? renderTokensWithInlineSegments(
                                    row.right.text,
                                    rightTok,
                                    row.rightSegments,
                                    'bg-emerald-200/85'
                                  )
                                : ' '}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })}
    </div>
  );
}

export function CodeDiffViewer({
  patch,
  onHunkAction,
  defaultMode = 'unified'
}: CodeDiffViewerProps) {
  const { locale } = useI18n();
  const isZh = locale === 'zh';
  const [mode, setMode] = useState<'unified' | 'split'>(defaultMode);
  const codeLaserScanDiff = usePhasorStore((s) =>
    Boolean(s.settings.general?.experimentalLab?.codeLaserScanDiff)
  );

  const files = useMemo(() => parseUnifiedDiffFiles(patch), [patch]);
  const totalStats = useMemo(
    () =>
      files.reduce(
        (acc, f) => ({ added: acc.added + f.added, removed: acc.removed + f.removed }),
        { added: 0, removed: 0 }
      ),
    [files]
  );

  if (!patch.trim()) return null;

  if (files.length === 0) {
    return (
      <pre className="overflow-x-auto px-2.5 py-2 font-mono text-[10.5px] leading-[1.55] text-slate-600">
        {patch}
      </pre>
    );
  }

  return (
    <div className="relative overflow-hidden px-2 py-1.5">
      {codeLaserScanDiff && <div aria-hidden="true" className="phasor-code-laser-scan z-10" />}
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-[10.5px] font-medium text-slate-500">
            {isZh ? `${files.length} 个变更文件` : `${files.length} changed file(s)`}
          </span>
          {codeLaserScanDiff && (totalStats.added > 0 || totalStats.removed > 0) && (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50/90 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 shadow-2xs">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
              <span>+{totalStats.added}</span>
              <span className="text-rose-600">-{totalStats.removed}</span>
            </span>
          )}
        </div>
        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100/80 p-0.5 text-[10.5px]">
          <button
            type="button"
            onClick={() => setMode('unified')}
            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition ${
              mode === 'unified'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Rows3 className="h-3 w-3" />
            <span>{isZh ? '统一' : 'Unified'}</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('split')}
            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition ${
              mode === 'split'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Columns2 className="h-3 w-3" />
            <span>{isZh ? '分栏' : 'Split'}</span>
          </button>
        </div>
      </div>

      {files.map((file) => (
        <DiffFileSection
          key={file.filePath}
          file={file}
          mode={mode}
          isZh={isZh}
          onHunkAction={onHunkAction}
        />
      ))}
    </div>
  );
}
