export interface WordMatchSpan {
  text: string;
  isMatch: boolean;
  startOffset: number;
}

export interface WordOccurrenceAnchor {
  word: string;
  lineIndex: number;
  startOffset: number;
}

const ASCII_WORD_CHAR = /[A-Za-z0-9_$]/;
const CJK_WORD_CHAR = /[\u4e00-\u9fa5]/;

export function isWordChar(ch: string | undefined): boolean {
  if (!ch) return false;
  return ASCII_WORD_CHAR.test(ch) || CJK_WORD_CHAR.test(ch);
}

export function isValidHighlightWord(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 80) return false;
  if (/[\s\r\n]/.test(trimmed)) return false;
  if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(trimmed)) return true;
  if (/^\d{2,}$/.test(trimmed)) return true;
  if (/^[\u4e00-\u9fa5]{2,}$/.test(trimmed)) return true;
  return false;
}

/**
 * Extract the whole identifier/word under a character offset in a line.
 */
export function extractWordAtOffset(
  lineText: string,
  offset: number
): { word: string; startOffset: number; endOffset: number } | null {
  if (!lineText) return null;
  let pos = Math.max(0, Math.min(lineText.length, offset));
  if (!isWordChar(lineText[pos])) {
    if (pos > 0 && isWordChar(lineText[pos - 1])) {
      pos -= 1;
    } else {
      return null;
    }
  }
  const isCjk = CJK_WORD_CHAR.test(lineText[pos]);
  const charTest = isCjk ? CJK_WORD_CHAR : ASCII_WORD_CHAR;
  let start = pos;
  while (start > 0 && charTest.test(lineText[start - 1])) {
    start -= 1;
  }
  let end = pos + 1;
  while (end < lineText.length && charTest.test(lineText[end])) {
    end += 1;
  }
  const word = lineText.slice(start, end);
  if (!isValidHighlightWord(word)) return null;
  return { word, startOffset: start, endOffset: end };
}

/**
 * Compute character offset of a DOM selection point relative to a line cell container.
 */
export function getTextOffsetWithinContainer(
  container: HTMLElement,
  targetNode: Node,
  targetOffset: number
): number | null {
  if (!container.contains(targetNode)) return null;
  let total = 0;
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  let cur = walker.nextNode();
  while (cur) {
    if (cur === targetNode) {
      return total + targetOffset;
    }
    total += cur.textContent?.length ?? 0;
    cur = walker.nextNode();
  }
  // If targetNode is an element node inside container, sum text up to targetOffset child index
  if (targetNode.nodeType === Node.ELEMENT_NODE) {
    const children = targetNode.childNodes;
    const limit = Math.min(targetOffset, children.length);
    for (let i = 0; i < limit; i += 1) {
      total += children[i]?.textContent?.length ?? 0;
    }
    return total;
  }
  return null;
}

/**
 * Extract the clicked or selected word inside a code line cell (`<td>`).
 */
export function extractWordFromCellSelection(
  cell: HTMLElement,
  lineText: string,
  lineIndex: number
): WordOccurrenceAnchor | null {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return null;

  const selectedRaw = sel.toString();
  if (selectedRaw && !sel.isCollapsed) {
    const trimmed = selectedRaw.trim();
    if (!isValidHighlightWord(trimmed)) return null;
    const anchorOffset =
      sel.anchorNode && cell.contains(sel.anchorNode)
        ? getTextOffsetWithinContainer(cell, sel.anchorNode, sel.anchorOffset)
        : null;
    const focusOffset =
      sel.focusNode && cell.contains(sel.focusNode)
        ? getTextOffsetWithinContainer(cell, sel.focusNode, sel.focusOffset)
        : null;
    const startOffset =
      anchorOffset !== null && focusOffset !== null
        ? Math.min(anchorOffset, focusOffset)
        : Math.max(0, lineText.indexOf(trimmed));
    return { word: trimmed, lineIndex, startOffset };
  }

  if (!sel.anchorNode || !cell.contains(sel.anchorNode)) return null;
  const offset = getTextOffsetWithinContainer(cell, sel.anchorNode, sel.anchorOffset);
  if (offset === null) return null;
  const found = extractWordAtOffset(lineText, offset);
  if (!found) return null;
  return { word: found.word, lineIndex, startOffset: found.startOffset };
}

/**
 * Split a token string into matched / non-matched spans using whole-word boundary checks
 * against the full line text. Preserves syntax highlighting when applied per token.
 */
export function splitSegmentByWordMatches(
  segmentText: string,
  word: string,
  fullLineText: string,
  segmentStartOffset: number
): WordMatchSpan[] {
  if (!word || !segmentText || !segmentText.includes(word)) {
    return [{ text: segmentText, isMatch: false, startOffset: segmentStartOffset }];
  }

  const spans: WordMatchSpan[] = [];
  let cursor = 0;
  let searchFrom = 0;
  const wordLen = word.length;
  const isCjkWord = CJK_WORD_CHAR.test(word[0]);

  while (searchFrom <= segmentText.length - wordLen) {
    const idx = segmentText.indexOf(word, searchFrom);
    if (idx === -1) break;
    const absStart = segmentStartOffset + idx;
    const absEnd = absStart + wordLen;
    const prevChar = absStart > 0 ? fullLineText[absStart - 1] : undefined;
    const nextChar = absEnd < fullLineText.length ? fullLineText[absEnd] : undefined;
    const boundaryOk = isCjkWord ? true : !ASCII_WORD_CHAR.test(prevChar ?? '') && !ASCII_WORD_CHAR.test(nextChar ?? '');

    if (boundaryOk) {
      if (idx > cursor) {
        spans.push({
          text: segmentText.slice(cursor, idx),
          isMatch: false,
          startOffset: segmentStartOffset + cursor
        });
      }
      spans.push({
        text: segmentText.slice(idx, idx + wordLen),
        isMatch: true,
        startOffset: absStart
      });
      cursor = idx + wordLen;
      searchFrom = cursor;
    } else {
      searchFrom = idx + 1;
    }
  }

  if (cursor < segmentText.length) {
    spans.push({
      text: segmentText.slice(cursor),
      isMatch: false,
      startOffset: segmentStartOffset + cursor
    });
  }

  return spans.length > 0
    ? spans
    : [{ text: segmentText, isMatch: false, startOffset: segmentStartOffset }];
}

/**
 * Find all 1-based line numbers containing at least one whole-word occurrence,
 * plus the total count of occurrences across the file.
 */
export function findWordOccurrencesInLines(
  lines: string[],
  word: string
): { total: number; lineNumbers: number[] } {
  if (!word) return { total: 0, lineNumbers: [] };
  let total = 0;
  const lineNumbers: number[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line || !line.includes(word)) continue;
    const parts = splitSegmentByWordMatches(line, word, line, 0);
    let lineHits = 0;
    for (const p of parts) {
      if (p.isMatch) lineHits += 1;
    }
    if (lineHits > 0) {
      total += lineHits;
      lineNumbers.push(i + 1);
    }
  }
  return { total, lineNumbers };
}
