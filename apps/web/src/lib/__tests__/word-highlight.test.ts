import { describe, expect, it } from 'vitest';
import {
  extractWordAtOffset,
  findWordOccurrencesInLines,
  isValidHighlightWord,
  splitSegmentByWordMatches
} from '../wordHighlight';

describe('wordHighlight', () => {
  it('validates identifiers, multi-digit numbers, and CJK words while rejecting punctuation/whitespace', () => {
    expect(isValidHighlightWord('const')).toBe(true);
    expect(isValidHighlightWord('type')).toBe(true);
    expect(isValidHighlightWord('nextModel_1')).toBe(true);
    expect(isValidHighlightWord('4318')).toBe(true);
    expect(isValidHighlightWord('状态')).toBe(true);
    expect(isValidHighlightWord('')).toBe(false);
    expect(isValidHighlightWord('  ')).toBe(false);
    expect(isValidHighlightWord('const a')).toBe(false);
    expect(isValidHighlightWord('===')).toBe(false);
  });

  it('extracts whole words at caret offset inside a code line', () => {
    const line = '  const nextModel = selection.model;';
    expect(extractWordAtOffset(line, 4)).toEqual({ word: 'const', startOffset: 2, endOffset: 7 });
    expect(extractWordAtOffset(line, 7)).toEqual({ word: 'const', startOffset: 2, endOffset: 7 });
    expect(extractWordAtOffset(line, 12)).toEqual({
      word: 'nextModel',
      startOffset: 8,
      endOffset: 17
    });
    expect(extractWordAtOffset(line, 0)).toBeNull();
    expect(extractWordAtOffset(line, 18)).toBeNull();
  });

  it('matches only whole-word occurrences across tokens without highlighting substrings', () => {
    const fullLine = 'const constant = constVal + const;';
    const spans = splitSegmentByWordMatches(fullLine, 'const', fullLine, 0);
    const matchedOffsets = spans.filter((s) => s.isMatch).map((s) => s.startOffset);
    expect(matchedOffsets).toEqual([0, 28]);

    // When split into individual Shiki tokens, boundary checks still use fullLine
    const subTokenSpans = splitSegmentByWordMatches('const', 'const', fullLine, 6);
    expect(subTokenSpans.every((s) => !s.isMatch)).toBe(true);
  });

  it('counts total occurrences and 1-based line numbers across a file', () => {
    const lines = [
      'import type { Task } from "@phasor/protocol";',
      'type Mode = "code" | "diff";',
      'const prototype = 1;',
      'export type { Mode };'
    ];
    expect(findWordOccurrencesInLines(lines, 'type')).toEqual({
      total: 3,
      lineNumbers: [1, 2, 4]
    });
  });
});
