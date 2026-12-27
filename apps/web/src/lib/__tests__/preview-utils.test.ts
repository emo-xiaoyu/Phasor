import { describe, expect, it } from 'vitest';
import {
  buildSandboxedWidgetSrcDoc,
  classifyMediaUrlKind,
  classifyPreviewFileKind,
  extractInlineDocumentRefs,
  isBinaryPreviewKind,
  isInlineDocumentKind,
  isOpenApiDocument,
  parseCsvTable,
  parsePptxSlideXml,
  parseTarBuffer,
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
    const csv = ['Name,Role,Score', '"Alice, Jr.",Engineer,98', '"Bob ""B""",Designer,92'].join(
      '\n'
    );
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

    // Regression: malformed XML (<parsererror>) MUST return '' rather than falling back to regex stripping
    const malformed = sanitizeSvgMarkup(
      '<svg/onload="alert(1)" viewBox="0 0 10 10"onmouseover="x()"><scr<script></script>ipt>evil()</script></svg>'
    );
    expect(malformed).toBe('');

    // Regression: well-formed SMIL <set>/<animate*>, <style>, <foreignObject>, and entity-obfuscated unsafe <a>/<image> URIs
    const smilAndAttrs = sanitizeSvgMarkup(
      '<svg viewBox="0 0 10 10"><style>circle { fill: url(javascript:alert(1)); }</style><foreignObject><div>html</div></foreignObject><set attributeName="onload" to="alert(1)"/><animate attributeName="href" to="javascript:alert(1)"/><a href="&#106;avascript:alert(1)"><rect width="5" height="5" src="javascript:alert(1)" formaction="javascript:alert(2)" action="https://evil.test"/></a></svg>'
    );
    expect(smilAndAttrs).not.toMatch(
      /onload|<style|<foreignobject|<set|<animate|<a\b|javascript:|formaction=|action=|\bsrc=/i
    );
    expect(smilAndAttrs).toContain('<rect width="5" height="5"/>');
  });

  it('eliminates SVG CDATA/comment mXSS, foreign-namespace HTML/MathML tags, and DOMParser <parsererror> fallbacks', () => {
    // 1. CDATA mXSS inside <desc>/<title> must be converted to escaped text, never raw <![CDATA[...]]>
    const cdataMxss = sanitizeSvgMarkup(
      '<svg xmlns="http://www.w3.org/2000/svg"><desc><![CDATA[</desc><img src=x onerror=alert(1)>]]></desc><title><!--</title><script>alert(1)</script>--></title><circle r="4"/></svg>'
    );
    expect(cdataMxss).not.toContain('<![CDATA[');
    expect(cdataMxss).not.toContain('<!--');
    expect(cdataMxss).not.toContain('<img');
    expect(cdataMxss).not.toContain('<script');
    expect(cdataMxss).toContain('&lt;/desc&gt;&lt;img src=x onerror=alert(1)&gt;');
    expect(cdataMxss).toContain('<circle r="4"/>');

    // 2. Foreign namespace elements (XHTML / MathML) inside valid XML must be stripped completely
    const foreignNs = sanitizeSvgMarkup(
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:h="http://www.w3.org/1999/xhtml"><p xmlns="http://www.w3.org/1999/xhtml"><img src="x" onerror="alert(1)"/></p><h:script>alert(2)</h:script><math xmlns="http://www.w3.org/1998/Math/MathML"><mtext>x</mtext></math><path d="M0 0L5 5"/></svg>'
    );
    expect(foreignNs).not.toMatch(/<p\b|<img\b|<h:script|<math\b|xhtml|MathML|onerror/i);
    expect(foreignNs).toContain('<path d="M0 0L5 5"/>');

    // 3. Non-<svg> root, non-SVG root xmlns, and unclosed HTML-in-SVG (<parsererror>) must return ''
    expect(sanitizeSvgMarkup('<div xmlns="http://www.w3.org/1999/xhtml">not svg</div>')).toBe('');
    expect(sanitizeSvgMarkup('<svg xmlns="http://www.w3.org/1999/xhtml"><script/></svg>')).toBe('');
    expect(
      sanitizeSvgMarkup('<svg><p><style><!--</style><img src=x onerror=alert(1)>--></p></svg>')
    ).toBe('');

    // 4. Verify browser DOMParser + XMLSerializer path also returns '' on <parsererror> and sanitizes CDATA + foreign namespaces
    const g = globalThis as unknown as {
      DOMParser?: unknown;
      XMLSerializer?: unknown;
    };
    const origDOMParser = g.DOMParser;
    const origXMLSerializer = g.XMLSerializer;
    try {
      // Simulate DOMParser returning a <parsererror> document on malformed XML
      g.DOMParser = class {
        parseFromString(input: string) {
          if (input.includes('TRIGGER_PARSERERROR')) {
            return {
              querySelector: (sel: string) => (sel === 'parsererror' ? {} : null),
              getElementsByTagName: (tag: string) => (tag === 'parsererror' ? [{}] : []),
              documentElement: {
                tagName: 'svg',
                localName: 'svg',
                namespaceURI: 'http://www.w3.org/2000/svg'
              }
            };
          }
          // Minimal DOM mock with foreign element + CDATA + comment + safe circle
          const foreignChild = {
            nodeType: 1,
            tagName: 'p',
            localName: 'p',
            namespaceURI: 'http://www.w3.org/1999/xhtml',
            attributes: [],
            childNodes: [],
            parentNode: null as unknown,
            remove() {
              const p = this.parentNode as { childNodes: unknown[] } | null;
              if (p) p.childNodes = p.childNodes.filter((n) => n !== this);
            }
          };
          const cdataChild = {
            nodeType: 4,
            nodeValue: '</desc><img src=x onerror=alert(1)>'
          };
          const commentChild = {
            nodeType: 8,
            nodeValue: '<img onerror=alert(1)>'
          };
          const descEl = {
            nodeType: 1,
            tagName: 'desc',
            localName: 'desc',
            namespaceURI: 'http://www.w3.org/2000/svg',
            attributes: [
              { name: 'onclick', localName: 'onclick', value: 'evil()', namespaceURI: null }
            ],
            childNodes: [cdataChild, commentChild] as unknown[],
            parentNode: null as unknown,
            removeAttribute(name: string) {
              this.attributes = this.attributes.filter((a) => a.name !== name);
            },
            replaceChild(newNode: unknown, oldNode: unknown) {
              const idx = this.childNodes.indexOf(oldNode);
              if (idx >= 0) this.childNodes[idx] = newNode;
            },
            removeChild(oldNode: unknown) {
              this.childNodes = this.childNodes.filter((n) => n !== oldNode);
            },
            remove() {}
          };
          const rootEl = {
            nodeType: 1,
            tagName: 'svg',
            localName: 'svg',
            namespaceURI: 'http://www.w3.org/2000/svg',
            attributes: [
              {
                name: 'xmlns',
                localName: 'xmlns',
                value: 'http://www.w3.org/2000/svg',
                namespaceURI: 'http://www.w3.org/2000/xmlns/'
              },
              { name: 'onload', localName: 'onload', value: 'alert(1)', namespaceURI: null }
            ],
            childNodes: [foreignChild, descEl] as unknown[],
            removeAttribute(name: string) {
              this.attributes = this.attributes.filter((a) => a.name !== name);
            },
            replaceChild() {},
            removeChild(oldNode: unknown) {
              this.childNodes = this.childNodes.filter((n) => n !== oldNode);
            },
            remove() {}
          };
          foreignChild.parentNode = rootEl;
          descEl.parentNode = rootEl;
          return {
            querySelector: () => null,
            getElementsByTagName: () => [],
            createTextNode: (val: string) => ({ nodeType: 3, nodeValue: val }),
            documentElement: rootEl
          };
        }
      };
      g.XMLSerializer = class {
        serializeToString(node: {
          nodeType: number;
          tagName?: string;
          nodeValue?: string;
          attributes?: Array<{ name: string; value: string }>;
          childNodes?: unknown[];
        }): string {
          if (node.nodeType === 3) {
            return (node.nodeValue ?? '')
              .replace(/&/g, '&amp;')
              .replace(/</g, '&lt;')
              .replace(/>/g, '&gt;');
          }
          const attrs = (node.attributes ?? []).map((a) => ` ${a.name}="${a.value}"`).join('');
          const inner = (node.childNodes ?? [])
            .map((c) => this.serializeToString(c as never))
            .join('');
          return `<${node.tagName}${attrs}>${inner}</${node.tagName}>`;
        }
      };

      expect(sanitizeSvgMarkup('<svg>TRIGGER_PARSERERROR<img src=x onerror=alert(1)></svg>')).toBe(
        ''
      );
      const domCleaned = sanitizeSvgMarkup('<svg><desc>test</desc></svg>');
      expect(domCleaned).toBe(
        '<svg xmlns="http://www.w3.org/2000/svg"><desc>&lt;/desc&gt;&lt;img src=x onerror=alert(1)&gt;</desc></svg>'
      );
    } finally {
      g.DOMParser = origDOMParser;
      g.XMLSerializer = origXMLSerializer;
    }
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

  it('classifies extended rich preview formats, detects OpenAPI specs, and parses POSIX tar buffers', () => {
    expect(classifyPreviewFileKind('config/app.json')).toBe('structured');
    expect(classifyPreviewFileKind('openapi.yaml')).toBe('structured');
    expect(classifyPreviewFileKind('Cargo.toml')).toBe('structured');
    expect(classifyPreviewFileKind('src/Card.tsx')).toBe('jsx');
    expect(classifyPreviewFileKind('src/Demo.jsx')).toBe('jsx');
    expect(classifyPreviewFileKind('reports/q4.xlsx')).toBe('excel');
    expect(classifyPreviewFileKind('docs/spec.docx')).toBe('word');
    expect(classifyPreviewFileKind('data/app.sqlite')).toBe('database');
    expect(classifyPreviewFileKind('data/analytics.duckdb')).toBe('database');
    expect(classifyPreviewFileKind('assets/robot.glb')).toBe('model3d');
    expect(classifyPreviewFileKind('assets/part.stl')).toBe('model3d');
    expect(classifyPreviewFileKind('fonts/inter.woff2')).toBe('font');
    expect(classifyPreviewFileKind('fonts/noto.ttf')).toBe('font');
    expect(classifyPreviewFileKind('dist/bundle.zip')).toBe('archive');
    expect(classifyPreviewFileKind('dist/release.tar.gz')).toBe('archive');

    expect(supportsRichPreviewTab('structured')).toBe(true);
    expect(supportsRichPreviewTab('jsx')).toBe(true);
    expect(isBinaryPreviewKind('excel')).toBe(true);
    expect(isBinaryPreviewKind('word')).toBe(true);
    expect(isBinaryPreviewKind('database')).toBe(true);
    expect(isBinaryPreviewKind('model3d')).toBe(true);
    expect(isBinaryPreviewKind('font')).toBe(true);
    expect(isBinaryPreviewKind('archive')).toBe(true);

    expect(isOpenApiDocument({ openapi: '3.1.0', paths: { '/health': { get: {} } } })).toBe(true);
    expect(isOpenApiDocument({ swagger: '2.0', paths: { '/ping': { get: {} } } })).toBe(true);
    expect(isOpenApiDocument({ name: 'phasor', version: '0.1.0' })).toBe(false);

    // Build a minimal valid 1024-byte POSIX tar archive with one file ("hello.txt" -> "hi!")
    const tar = new Uint8Array(1536);
    const enc = new TextEncoder();
    tar.set(enc.encode('hello.txt'), 0);
    tar.set(enc.encode('00000000003\0'), 124); // octal size = 3
    tar[156] = 48; // '0' regular file
    tar.set(enc.encode('hi!'), 512);
    const entries = parseTarBuffer(tar);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.path).toBe('hello.txt');
    expect(entries[0]?.size).toBe(3);
    expect(new TextDecoder().decode(entries[0]?.data)).toBe('hi!');
  });

  it('prevents auto-stretch loops in inline HTML widgets and omits height reporter in fullscreen mode', () => {
    const fullDoc =
      '<!doctype html><html><head><style>body{min-height:100vh}</style></head><body><div>Card</div></body></html>';
    const inlineHtml = buildSandboxedWidgetSrcDoc(fullDoc, 'w-inline', { mode: 'inline' });
    expect(inlineHtml).toContain('data-phasor-inline-reset');
    expect(inlineHtml).toContain('min-height: 0 !important');
    expect(inlineHtml).toContain('phasor-widget-height');
    expect(inlineHtml).not.toContain('doc.scrollHeight');

    const fullscreenHtml = buildSandboxedWidgetSrcDoc(fullDoc, 'w-full', { mode: 'fullscreen' });
    expect(fullscreenHtml).not.toContain('data-phasor-inline-reset');
    expect(fullscreenHtml).not.toContain('phasor-widget-height');
  });

  it('classifies inline document URLs and extracts non-embedded local document refs from markdown', () => {
    expect(classifyMediaUrlKind('employees_mock.xlsx')).toBe('excel');
    expect(classifyMediaUrlKind('reports/q1.xls')).toBe('excel');
    expect(classifyMediaUrlKind('docs/spec.docx')).toBe('word');
    expect(classifyMediaUrlKind('decks/review.pptx')).toBe('pptx');
    expect(classifyMediaUrlKind('whitepaper.pdf')).toBe('pdf');
    expect(classifyMediaUrlKind('exports/metrics.csv')).toBe('csv');
    expect(classifyMediaUrlKind('exports/data.tsv')).toBe('csv');
    expect(classifyPreviewFileKind('decks/review.pptx')).toBe('pptx');
    expect(isBinaryPreviewKind('pptx')).toBe(true);
    expect(isInlineDocumentKind('excel')).toBe(true);
    expect(isInlineDocumentKind('pptx')).toBe(true);
    expect(isInlineDocumentKind('image')).toBe(false);

    const md = [
      '已生成 `employees_mock.xlsx`、`roadmap.pptx` 和 [季度报告](docs/q1.pdf)。',
      '![已内嵌](already.xlsx)',
      '```bash',
      'python make.py ignored_in_code.xlsx',
      '```',
      '外链不自动内嵌：[云端表格](https://example.com/remote.xlsx)，以及重复的 `employees_mock.xlsx`。'
    ].join('\n');

    expect(extractInlineDocumentRefs(md)).toEqual([
      { rawPath: 'employees_mock.xlsx', kind: 'excel' },
      { rawPath: 'roadmap.pptx', kind: 'pptx' },
      { rawPath: 'docs/q1.pdf', kind: 'pdf' }
    ]);
  });

  it('parses OOXML PPTX slide XML into structured title, bullets, tables, notes, and image rIds', () => {
    const slideXml = `
      <p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"
             xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
             xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
        <p:cSld><p:spTree>
          <p:sp>
            <p:nvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>
            <p:txBody><a:p><a:r><a:t>Q4 &amp; Roadmap</a:t></a:r></a:p></p:txBody>
          </p:sp>
          <p:sp>
            <p:nvSpPr><p:nvPr/></p:nvSpPr>
            <p:txBody>
              <a:p><a:r><a:t>Launch Excel &amp; PPTX preview</a:t></a:r></a:p>
              <a:p><a:r><a:t>Split bundle chunks</a:t></a:r></a:p>
            </p:txBody>
          </p:sp>
          <p:graphicFrame>
            <a:tbl>
              <a:tr><a:tc><a:txBody><a:p><a:r><a:t>Feature</a:t></a:r></a:p></a:txBody></a:tc><a:tc><a:txBody><a:p><a:r><a:t>Status</a:t></a:r></a:p></a:txBody></a:tc></a:tr>
              <a:tr><a:tc><a:txBody><a:p><a:r><a:t>PPTX</a:t></a:r></a:p></a:txBody></a:tc><a:tc><a:txBody><a:p><a:r><a:t>Done</a:t></a:r></a:p></a:txBody></a:tc></a:tr>
            </a:tbl>
          </p:graphicFrame>
          <p:pic><p:blipFill><a:blip r:embed="rId2"/></p:blipFill></p:pic>
        </p:spTree></p:cSld>
      </p:sld>
    `;
    const notesXml = `<p:notes xmlns:p="urn:p" xmlns:a="urn:a"><a:p><a:r><a:t>Highlight bundle drop</a:t></a:r></a:p><a:p><a:r><a:t>1</a:t></a:r></a:p></p:notes>`;
    const slide = parsePptxSlideXml(slideXml, 1, notesXml);
    expect(slide).toEqual({
      index: 1,
      title: 'Q4 & Roadmap',
      paragraphs: ['Launch Excel & PPTX preview', 'Split bundle chunks'],
      tables: [
        [
          ['Feature', 'Status'],
          ['PPTX', 'Done']
        ]
      ],
      notes: 'Highlight bundle drop',
      imageRIds: ['rId2']
    });
  });
});
