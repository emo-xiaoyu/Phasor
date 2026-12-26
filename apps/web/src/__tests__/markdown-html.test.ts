import { describe, expect, it } from 'vitest';
import { isGfmHtmlBlockStart, sanitizeGfmHtmlSnippet } from '../lib/markdown-html';

describe('MarkdownView GFM HTML sanitizer & relative media resolver', () => {
  it('rewrites relative local image paths via daemon raw-file URL and preserves external badges', () => {
    const logoHtml =
      '<img src="./apps/desktop/assets/icon.png" alt="Phasor Logo" width="92" height="92" />';
    const out = sanitizeGfmHtmlSnippet(logoHtml, 'task-123');
    expect(out).toContain('/api/tasks/task-123/raw-file?path=apps%2Fdesktop%2Fassets%2Ficon.png');
    expect(out).toContain('width="92"');

    const badgeHtml =
      '<p><a href="https://github.com/emo-xiaoyu/Phasor/releases"><img src="https://img.shields.io/badge/React-19-0EA5E9" alt="React" /></a></p>';
    const badgeOut = sanitizeGfmHtmlSnippet(badgeHtml, 'task-123');
    expect(badgeOut).toContain('https://img.shields.io/badge/React-19-0EA5E9');
    expect(badgeOut).toContain('target="_blank"');
    expect(badgeOut).toContain('rel="noreferrer noopener"');
  });

  it('strips scripts, inline event handlers, and javascript: URIs', () => {
    const evil =
      '<p><img src="x" onerror="alert(1)" /><a href="javascript:alert(2)">click</a><script>evil()</script></p>';
    const clean = sanitizeGfmHtmlSnippet(evil, 'task-123');
    expect(clean).not.toContain('<script');
    expect(clean).not.toContain('onerror');
    expect(clean).not.toContain('javascript:');
  });

  it('blocks whitespace-less event handlers, nested tag reconstruction, svg/SMIL, and entity-obfuscated URIs', () => {
    const payloads = [
      '<p><img src="x"onerror="alert(1)"></p>',
      '<p><img/src="x"/onerror="alert(1)"></p>',
      '<p><ifr<iframe>ame srcdoc="<script>alert(1)</script>"></ifr<iframe>ame></p>',
      '<p><svg><set attributeName="onload" to="alert(1)"/></svg></p>',
      '<p><a href="&#106;avascript:alert(1)">ent</a></p>',
      '<p><a href="data:text/html,<script>alert(1)</script>">data</a></p>'
    ];
    for (const raw of payloads) {
      const clean = sanitizeGfmHtmlSnippet(raw, 'task-123');
      expect(clean).not.toMatch(/onerror|onload|<iframe|<script|<svg|javascript:|data:text\/html/i);
    }
  });

  it('detects common GFM HTML block starts', () => {
    expect(isGfmHtmlBlockStart('<img src="./a.png" />')).toBe(true);
    expect(isGfmHtmlBlockStart('<p>')).toBe(true);
    expect(isGfmHtmlBlockStart('<details>')).toBe(true);
    expect(isGfmHtmlBlockStart('Plain markdown text')).toBe(false);
  });
});
