import { describe, expect, it } from 'vitest';
import {
  buildSandboxedWidgetSrcDoc,
  classifyMediaUrlKind,
  classifyPreviewFileKind,
  isBinaryPreviewKind,
  parseCsvTable,
  resolveMediaSrcUrl,
  sanitizeSvgMarkup,
  shouldAutoPreviewHtmlBlock,
  supportsRichPreviewTab
} from '../previewUtils';

describe('previewUtils', () => {
  it('classifies preview file kinds and binary/rich capabilities accurately', () => {
    expect(classifyPreviewFileKind('docs/guide.md')).toBe('markdown');
    expect(classifyPreviewFileKind('assets/hero.PNG')).toBe('image');
    expect(classifyPreviewFileKind('assets/icon.svg')).toBe('svg');
    expect(classifyPreviewFileKind('demo/clip.mp4')).toBe('video');
    expect(classifyPreviewFileKind('audio/voice.mp3')).toBe('audio');
    expect(classifyPreviewFileKind('report.pdf')).toBe('pdf');
    expect(classifyPreviewFileKind('data/metrics.csv')).toBe('csv');
    expect(classifyPreviewFileKind('public/mock.html')).toBe('html');
    expect(classifyPreviewFileKind('src/index.ts')).toBe('code');

    expect(isBinaryPreviewKind('image')).toBe(true);
    expect(isBinaryPreviewKind('video')).toBe(true);
    expect(isBinaryPreviewKind('pdf')).toBe(true);
    expect(isBinaryPreviewKind('svg')).toBe(false);
    expect(supportsRichPreviewTab('markdown')).toBe(true);
    expect(supportsRichPreviewTab('csv')).toBe(true);
    expect(supportsRichPreviewTab('code')).toBe(false);
  });

  it('resolves local and external media URLs cleanly', () => {
    expect(classifyMediaUrlKind('https://cdn.example.com/a.mp4?v=1')).toBe('video');
    expect(classifyMediaUrlKind('out/tts.wav')).toBe('audio');
    expect(classifyMediaUrlKind('shots/home.png')).toBe('image');

    expect(resolveMediaSrcUrl('https://example.com/pic.png', { taskId: 't1' })).toBe(
      'https://example.com/pic.png'
    );
    expect(
      resolveMediaSrcUrl('assets/out.png', {
        apiBase: 'http://127.0.0.1:4318',
        taskId: 'task-1',
        accessToken: 'tok'
      })
    ).toBe('http://127.0.0.1:4318/api/tasks/task-1/raw-file?path=assets%2Fout.png&token=tok');
  });

  it('parses RFC-4180 CSV and TSV tables including quoted commas and escaped quotes', () => {
    const csv = [
      'Name,Role,Score',
      '"Alice, Jr.",Engineer,98',
      '"Bob ""B""",Designer,92'
    ].join('\n');
    expect(parseCsvTable(csv)).toEqual({
      headers: ['Name', 'Role', 'Score'],
      rows: [
        ['Alice, Jr.', 'Engineer', '98'],
        ['Bob "B"', 'Designer', '92']
      ]
    });

    const tsv = 'ColA\tColB\n10\t20';
    expect(parseCsvTable(tsv, '\t')).toEqual({
      headers: ['ColA', 'ColB'],
      rows: [['10', '20']]
    });
  });

  it('wraps interactive HTML widgets with height reporter and sanitizes unsafe SVG tags', () => {
    const doc = buildSandboxedWidgetSrcDoc('<button>Click</button>', 'w-1');
    expect(doc).toContain('<!doctype html>');
    expect(doc).toContain('<button>Click</button>');
    expect(doc).toContain('phasor-widget-height');
    expect(doc).toContain('"w-1"');

    const cleaned = sanitizeSvgMarkup(
      '<svg onload="alert(1)"><script>evil()</script><circle r="10" onclick="x()"/></svg>'
    );
    expect(cleaned).not.toContain('<script');
    expect(cleaned).not.toContain('onload=');
    expect(cleaned).not.toContain('onclick=');
    expect(cleaned).toContain('<circle r="10"');
  });

  it('auto-previews self-contained HTML widgets while keeping short snippets in code mode', () => {
    expect(shouldAutoPreviewHtmlBlock('<div class="card">Hello</div>')).toBe(false);
    expect(
      shouldAutoPreviewHtmlBlock(
        '<!doctype html><html><head><style>body{font-family:sans-serif}</style></head><body><div class="box">Interactive Preview Card Demo</div></body></html>'
      )
    ).toBe(true);
    expect(
      shouldAutoPreviewHtmlBlock(
        '<style>.pill{padding:8px 16px;border-radius:12px;background:#ecfdf5;color:#065f46}</style><div class="pill">Interactive status card preview with live controls</div>'
      )
    ).toBe(true);
    expect(
      shouldAutoPreviewHtmlBlock(
        '<div id="app"><button id="btn">Toggle</button></div><script>document.getElementById("btn").onclick=()=>alert("ok");/* interactive demo block */</script>'
      )
    ).toBe(true);
  });
});
