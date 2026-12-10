import { describe, expect, it } from 'vitest';
import {
  buildMergedInlineFileDiff,
  lookupParsedFileDiff,
  parseUnifiedDiffFiles
} from '../diff-utils';
import { isLikelyCodeFileRef, parseFileReference, splitDirAndLeaf } from '../file-ref';

describe('file reference parsing & workspace normalization', () => {
  it('normalizes file:// URIs, worktree paths, and #L line ranges cleanly', () => {
    const parsed = parseFileReference(
      'file:///C:/Users/laofeng/.phasor/worktrees/nh-8ae1d987/apps/web/src/components/MentionPopover.tsx#L315-L319',
      {
        worktreePath: 'C:\\Users\\laofeng\\.phasor\\worktrees\\nh-8ae1d987',
        repoPath: 'd:\\Phasor'
      }
    );
    expect(parsed).toEqual({
      path: 'apps/web/src/components/MentionPopover.tsx',
      lineStart: 315,
      lineEnd: 319
    });
  });

  it('resolves bare filename with #L against workspaceFiles and parses :line ranges', () => {
    const parsedBare = parseFileReference('MentionPopover.tsx#L218', {
      workspaceFiles: [
        'apps/web/src/components/ComposerBox.tsx',
        'apps/web/src/components/MentionPopover.tsx'
      ]
    });
    expect(parsedBare).toEqual({
      path: 'apps/web/src/components/MentionPopover.tsx',
      lineStart: 218,
      lineEnd: 218
    });

    const parsedColon = parseFileReference('apps/daemon/src/runtime.ts:5700-5715');
    expect(parsedColon).toEqual({
      path: 'apps/daemon/src/runtime.ts',
      lineStart: 5700,
      lineEnd: 5715
    });

    expect(isLikelyCodeFileRef('apps/web/src/App.tsx:42')).toBe(true);
    expect(isLikelyCodeFileRef('MentionPopover.tsx#L218')).toBe(true);
    expect(isLikelyCodeFileRef('npm run build')).toBe(false);
    expect(splitDirAndLeaf('apps/web/src/App.tsx')).toEqual({
      dirPrefix: 'apps/web/src/',
      leaf: 'App.tsx'
    });
  });
});

describe('merged inline file diff inside WorkspaceFilesPane', () => {
  it('merges deleted and added lines inline with current file lines and dual line numbers', () => {
    const rawDiff = [
      'diff --git a/src/demo.ts b/src/demo.ts',
      '--- a/src/demo.ts',
      '+++ b/src/demo.ts',
      '@@ -1,4 +1,5 @@',
      ' const a = 1;',
      '-const b = 2;',
      '+const b = 20;',
      '+const c = 30;',
      ' const d = 4;',
      ' export { a, b, c, d };'
    ].join('\n');

    const files = parseUnifiedDiffFiles(rawDiff);
    const demoDiff = lookupParsedFileDiff(files, 'src/demo.ts');
    expect(demoDiff).not.toBeNull();
    expect(demoDiff?.added).toBe(2);
    expect(demoDiff?.removed).toBe(1);

    const currentLines = [
      'const a = 1;',
      'const b = 20;',
      'const c = 30;',
      'const d = 4;',
      'export { a, b, c, d };',
      '// trailing unchanged line'
    ];
    const rows = buildMergedInlineFileDiff(currentLines, demoDiff!);
    expect(rows.map((r) => `${r.kind}:${r.oldLine ?? ''}->${r.newLine ?? ''}:${r.text}`)).toEqual([
      'ctx:1->1:const a = 1;',
      'del:2->:const b = 2;',
      'add:->2:const b = 20;',
      'add:->3:const c = 30;',
      'ctx:3->4:const d = 4;',
      'ctx:4->5:export { a, b, c, d };',
      'ctx:5->6:// trailing unchanged line'
    ]);
  });
});
