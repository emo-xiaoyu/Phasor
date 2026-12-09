import { describe, expect, it } from 'vitest';
import {
  buildPairDiff,
  buildSplitDiffRows,
  computeInlineDiff,
  extractEditStepDiff,
  lookupFileGitDiff,
  parseUnifiedDiffFiles,
  parseUnifiedGitDiffByFile
} from '../diff-utils.js';

describe('diff-utils', () => {
  it('computes +added / -removed counts for pair edits', () => {
    const res = buildPairDiff('a\nb\nc\n', 'a\nb2\nb3\nc\n');
    expect(res.added).toBe(2);
    expect(res.removed).toBe(1);
    expect(res.lines.some((l) => l.kind === 'del' && l.text === 'b')).toBe(true);
    expect(res.lines.some((l) => l.kind === 'add' && l.text === 'b2')).toBe(true);
  });

  it('parses unified git diff into per-file stats', () => {
    const raw = [
      'diff --git a/apps/web/src/App.tsx b/apps/web/src/App.tsx',
      'index 111..222 100644',
      '--- a/apps/web/src/App.tsx',
      '+++ b/apps/web/src/App.tsx',
      '@@ -1,3 +1,4 @@',
      ' const a = 1;',
      '-const b = 2;',
      '+const b = 3;',
      '+const c = 4;'
    ].join('\n');
    const map = parseUnifiedGitDiffByFile(raw);
    const found = lookupFileGitDiff(map, 'apps/web/src/App.tsx');
    expect(found).not.toBeNull();
    expect(found?.added).toBe(2);
    expect(found?.removed).toBe(1);
  });

  it('extracts multi-edit and write_file diffs from tool payloads', () => {
    const multi = extractEditStepDiff(
      {
        Edits: [
          { Target: 'old1', Replacement: 'new1\nnew2' },
          { Target: 'old3\nold4', Replacement: 'new3' }
        ]
      },
      '',
      'edit_file'
    );
    expect(multi?.added).toBe(3);
    expect(multi?.removed).toBe(3);

    const write = extractEditStepDiff({ Content: 'line1\nline2\nline3\n' }, '', 'write_file');
    expect(write?.added).toBe(3);
    expect(write?.removed).toBe(0);
  });

  it('parses dual line numbers, runnable hunk patches, inline word diffs, and split rows', () => {
    const raw = [
      'diff --git a/src/demo.ts b/src/demo.ts',
      'index 111..222 100644',
      '--- a/src/demo.ts',
      '+++ b/src/demo.ts',
      '@@ -10,3 +10,3 @@ export function demo() {',
      ' const keep = true;',
      '-const label = "oldName";',
      '+const label = "newName";',
      ' return label;'
    ].join('\n');

    const files = parseUnifiedDiffFiles(raw);
    expect(files).toHaveLength(1);
    expect(files[0].filePath).toBe('src/demo.ts');
    expect(files[0].hunks).toHaveLength(1);
    const hunk = files[0].hunks[0];
    expect(hunk.lines[0]).toMatchObject({ kind: 'ctx', oldLine: 10, newLine: 10 });
    expect(hunk.lines[1]).toMatchObject({ kind: 'del', oldLine: 11, newLine: null });
    expect(hunk.lines[2]).toMatchObject({ kind: 'add', oldLine: null, newLine: 11 });
    expect(hunk.rawPatch).toContain('--- a/src/demo.ts');
    expect(hunk.rawPatch).toContain('+++ b/src/demo.ts');

    const inline = computeInlineDiff('const label = "oldName";', 'const label = "newName";');
    expect(inline.oldSegments.some((s) => s.changed && s.text.includes('oldName'))).toBe(true);
    expect(inline.newSegments.some((s) => s.changed && s.text.includes('newName'))).toBe(true);
    expect(inline.oldSegments.some((s) => !s.changed && s.text.includes('const label'))).toBe(true);

    const rows = buildSplitDiffRows(hunk);
    expect(rows).toHaveLength(3);
    expect(rows[1].left?.kind).toBe('del');
    expect(rows[1].right?.kind).toBe('add');
    expect(rows[1].leftSegments?.some((s) => s.changed)).toBe(true);
  });
});
