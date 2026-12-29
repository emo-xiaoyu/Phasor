export type PreviewFileKind =
  | 'image'
  | 'svg'
  | 'video'
  | 'audio'
  | 'pdf'
  | 'markdown'
  | 'csv'
  | 'html'
  | 'structured'
  | 'jsx'
  | 'excel'
  | 'word'
  | 'pptx'
  | 'database'
  | 'model3d'
  | 'font'
  | 'archive'
  | 'code';

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.ico', '.bmp', '.avif']);
const VIDEO_EXTS = new Set(['.mp4', '.webm', '.mov', '.m4v']);
const AUDIO_EXTS = new Set(['.mp3', '.wav', '.ogg', '.m4a', '.flac', '.aac']);
const STRUCTURED_EXTS = new Set(['.json', '.jsonc', '.yaml', '.yml', '.toml']);
const JSX_EXTS = new Set(['.jsx', '.tsx']);
const EXCEL_EXTS = new Set(['.xlsx', '.xls']);
const WORD_EXTS = new Set(['.docx']);
const PPTX_EXTS = new Set(['.pptx']);
const DATABASE_EXTS = new Set(['.db', '.sqlite', '.sqlite3', '.duckdb']);
const MODEL3D_EXTS = new Set(['.glb', '.gltf', '.stl', '.obj']);
const FONT_EXTS = new Set(['.ttf', '.otf', '.woff', '.woff2']);
const ARCHIVE_EXTS = new Set(['.zip', '.tar', '.tgz', '.gz']);

export function getFileExtension(filePath: string | null | undefined): string {
  if (!filePath) return '';
  const clean = filePath.trim().replace(/[#?].*$/, '');
  const lower = clean.toLowerCase();
  if (lower.endsWith('.tar.gz')) return '.tar.gz';
  const dot = clean.lastIndexOf('.');
  const slash = Math.max(clean.lastIndexOf('/'), clean.lastIndexOf('\\'));
  if (dot <= slash || dot === -1) return '';
  return clean.slice(dot).toLowerCase();
}

export function classifyPreviewFileKind(filePath: string | null | undefined): PreviewFileKind {
  const ext = getFileExtension(filePath);
  if (ext === '.svg') return 'svg';
  if (IMAGE_EXTS.has(ext)) return 'image';
  if (VIDEO_EXTS.has(ext)) return 'video';
  if (AUDIO_EXTS.has(ext)) return 'audio';
  if (ext === '.pdf') return 'pdf';
  if (ext === '.md' || ext === '.mdx') return 'markdown';
  if (ext === '.csv' || ext === '.tsv') return 'csv';
  if (ext === '.html' || ext === '.htm') return 'html';
  if (STRUCTURED_EXTS.has(ext)) return 'structured';
  if (JSX_EXTS.has(ext)) return 'jsx';
  if (EXCEL_EXTS.has(ext)) return 'excel';
  if (WORD_EXTS.has(ext)) return 'word';
  if (PPTX_EXTS.has(ext)) return 'pptx';
  if (DATABASE_EXTS.has(ext)) return 'database';
  if (MODEL3D_EXTS.has(ext)) return 'model3d';
  if (FONT_EXTS.has(ext)) return 'font';
  if (ext === '.tar.gz' || ARCHIVE_EXTS.has(ext)) return 'archive';
  return 'code';
}

export function isBinaryPreviewKind(kind: PreviewFileKind): boolean {
  return (
    kind === 'image' ||
    kind === 'video' ||
    kind === 'audio' ||
    kind === 'pdf' ||
    kind === 'excel' ||
    kind === 'word' ||
    kind === 'pptx' ||
    kind === 'database' ||
    kind === 'model3d' ||
    kind === 'font' ||
    kind === 'archive'
  );
}

export function supportsRichPreviewTab(kind: PreviewFileKind): boolean {
  return (
    kind === 'markdown' ||
    kind === 'svg' ||
    kind === 'csv' ||
    kind === 'html' ||
    kind === 'structured' ||
    kind === 'jsx'
  );
}

export function isOpenApiDocument(data: unknown): boolean {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
  const obj = data as Record<string, unknown>;
  const hasSpecVersion =
    (typeof obj.openapi === 'string' && /^3\./.test(obj.openapi.trim())) ||
    (typeof obj.swagger === 'string' && /^2\./.test(obj.swagger.trim()));
  const hasPaths = Boolean(obj.paths && typeof obj.paths === 'object' && !Array.isArray(obj.paths));
  return hasSpecVersion && hasPaths;
}

export interface ArchiveEntryItem {
  path: string;
  size: number;
  compressedSize?: number;
  isDir: boolean;
  data?: Uint8Array;
}

/**
 * Parses a POSIX ustar / GNU tar buffer into a list of archive entries.
 */
export function parseTarBuffer(bytes: Uint8Array): ArchiveEntryItem[] {
  const entries: ArchiveEntryItem[] = [];
  const decoder = new TextDecoder('utf-8', { fatal: false });
  let offset = 0;

  while (offset + 512 <= bytes.length) {
    const header = bytes.subarray(offset, offset + 512);
    let allZero = true;
    for (let i = 0; i < 512; i += 1) {
      if (header[i] !== 0) {
        allZero = false;
        break;
      }
    }
    if (allZero) break;

    const rawName = decoder.decode(header.subarray(0, 100)).replace(/\0.*$/, '').trim();
    const rawPrefix = decoder.decode(header.subarray(345, 500)).replace(/\0.*$/, '').trim();
    const fullName = rawPrefix ? `${rawPrefix}/${rawName}` : rawName;
    const rawSize = decoder.decode(header.subarray(124, 136)).replace(/\0.*$/, '').trim();
    const size = Number.parseInt(rawSize, 8) || 0;
    const typeFlag = header[156];
    const isDir = typeFlag === 53 || fullName.endsWith('/'); // '5' === directory

    offset += 512;
    const dataEnd = Math.min(bytes.length, offset + size);
    const data = !isDir && size > 0 ? bytes.subarray(offset, dataEnd) : undefined;
    if (fullName && typeFlag !== 76 && typeFlag !== 120 && typeFlag !== 103) {
      entries.push({
        path: fullName.replace(/^\.\//, ''),
        size,
        isDir,
        data
      });
    }
    offset += Math.ceil(size / 512) * 512;
  }

  return entries;
}

export type InlineMediaUrlKind =
  | 'image'
  | 'video'
  | 'audio'
  | 'excel'
  | 'word'
  | 'pptx'
  | 'pdf'
  | 'csv'
  | 'html';
export type InlineDocumentUrlKind = 'excel' | 'word' | 'pptx' | 'pdf' | 'csv' | 'html';

export function classifyMediaUrlKind(rawUrl: string): InlineMediaUrlKind {
  const clean = rawUrl.trim();
  if (/^data:video\//i.test(clean)) return 'video';
  if (/^data:audio\//i.test(clean)) return 'audio';
  if (/^data:image\//i.test(clean)) return 'image';
  const ext = getFileExtension(clean);
  if (VIDEO_EXTS.has(ext)) return 'video';
  if (AUDIO_EXTS.has(ext)) return 'audio';
  if (EXCEL_EXTS.has(ext)) return 'excel';
  if (WORD_EXTS.has(ext)) return 'word';
  if (PPTX_EXTS.has(ext)) return 'pptx';
  if (ext === '.pdf') return 'pdf';
  if (ext === '.csv' || ext === '.tsv') return 'csv';
  if (ext === '.html' || ext === '.htm') return 'html';
  return 'image';
}

export function isInlineDocumentKind(kind: InlineMediaUrlKind): kind is InlineDocumentUrlKind {
  return (
    kind === 'excel' ||
    kind === 'word' ||
    kind === 'pptx' ||
    kind === 'pdf' ||
    kind === 'csv' ||
    kind === 'html'
  );
}

export interface ParsedPptxSlide {
  index: number;
  title: string;
  paragraphs: string[];
  tables: string[][][];
  notes: string;
  imageRIds: string[];
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&amp;/g, '&');
}

function extractParagraphTexts(xmlFragment: string): string[] {
  const paragraphs: string[] = [];
  const pRe = /<a:p\b[^>]*>([\s\S]*?)<\/a:p>/gi;
  for (const pm of xmlFragment.matchAll(pRe)) {
    const pInner = pm[1] ?? '';
    const runs: string[] = [];
    const tRe = /<a:t\b[^>]*>([\s\S]*?)<\/a:t>/gi;
    for (const tm of pInner.matchAll(tRe)) {
      runs.push(decodeXmlEntities(tm[1] ?? ''));
    }
    const joined = runs.join('').replace(/\s+/g, ' ').trim();
    if (joined) paragraphs.push(joined);
  }
  return paragraphs;
}

/**
 * Pure parser for OOXML PowerPoint slide XML (`ppt/slides/slideN.xml`) and optional notes XML.
 * Extracts slide title, body paragraphs, tables, speaker notes, and embedded image relationship IDs.
 */
export function parsePptxSlideXml(
  slideXml: string,
  index: number,
  notesXml?: string
): ParsedPptxSlide {
  const tables: string[][][] = [];
  const withoutTables = slideXml.replace(/<a:tbl\b[^>]*>([\s\S]*?)<\/a:tbl>/gi, (tableBlock) => {
    const rows: string[][] = [];
    const trRe = /<a:tr\b[^>]*>([\s\S]*?)<\/a:tr>/gi;
    for (const trm of tableBlock.matchAll(trRe)) {
      const cells: string[] = [];
      const tcRe = /<a:tc\b[^>]*>([\s\S]*?)<\/a:tc>/gi;
      for (const tcm of (trm[1] ?? '').matchAll(tcRe)) {
        cells.push(extractParagraphTexts(tcm[1] ?? '').join(' '));
      }
      if (cells.length > 0) rows.push(cells);
    }
    if (rows.length > 0) tables.push(rows);
    return '';
  });

  let title = '';
  const bodyParagraphs: string[] = [];
  const spRe = /<p:sp\b[^>]*>([\s\S]*?)<\/p:sp>/gi;
  let matchedAnyShape = false;
  for (const spm of withoutTables.matchAll(spRe)) {
    matchedAnyShape = true;
    const shapeXml = spm[1] ?? '';
    const texts = extractParagraphTexts(shapeXml);
    if (texts.length === 0) continue;
    const isTitleShape = /<p:ph\b[^>]*type="(?:title|ctrTitle)"/i.test(shapeXml);
    if (isTitleShape && !title) {
      title = texts.join(' ');
    } else {
      bodyParagraphs.push(...texts);
    }
  }
  if (!matchedAnyShape) {
    const allTexts = extractParagraphTexts(withoutTables);
    if (allTexts.length > 0) {
      title = allTexts[0] ?? '';
      bodyParagraphs.push(...allTexts.slice(1));
    }
  } else if (!title && bodyParagraphs.length > 0) {
    title = bodyParagraphs.shift() ?? '';
  }

  const imageRIds: string[] = [];
  const blipRe = /<a:blip\b[^>]*r:embed="([^"]+)"/gi;
  for (const bm of slideXml.matchAll(blipRe)) {
    const rid = bm[1]?.trim();
    if (rid && !imageRIds.includes(rid)) imageRIds.push(rid);
  }

  const notes = notesXml
    ? extractParagraphTexts(notesXml)
        .filter((line) => !/^\d+$/.test(line))
        .join('\n')
    : '';

  return {
    index,
    title,
    paragraphs: bodyParagraphs,
    tables,
    notes,
    imageRIds
  };
}

/**
 * Extracts deduplicated local document references (.xlsx/.xls/.docx/.pdf/.csv/.tsv) mentioned in
 * Markdown prose (inline code spans or standard links) that were NOT already embedded via `![...]()`.
 * Used to automatically render native inline document previews right inside the chat window.
 */
export function extractInlineDocumentRefs(
  markdown: string,
  maxItems = 3
): Array<{ rawPath: string; kind: InlineDocumentUrlKind }> {
  if (!markdown) return [];
  // Strip fenced code blocks so sample snippets never trigger document previews
  const withoutFences = markdown.replace(/```[\s\S]*?```/g, '');

  const embedded = new Set<string>();
  const embedRe = /!\[[^\]]*\]\(([^)\s]+)\)/g;
  for (const m of withoutFences.matchAll(embedRe)) {
    const p = (m[1] ?? '')
      .trim()
      .replace(/^file:\/\/\/?/i, '')
      .replace(/[#?].*$/, '')
      .toLowerCase();
    if (p) embedded.add(p);
  }

  const results: Array<{ rawPath: string; kind: InlineDocumentUrlKind }> = [];
  const seen = new Set<string>();
  const pushIfDoc = (candidate: string) => {
    if (results.length >= maxItems) return;
    const raw = candidate.trim();
    if (!raw || raw.length > 260 || /\s/.test(raw) || /^https?:\/\//i.test(raw)) return;
    const kind = classifyMediaUrlKind(raw);
    // Keep bare prose mentions of `.html` (like `index.html` during code review) from auto-expanding;
    // explicit `![Title](page.html)` embeds still render inline HTML previews via MarkdownView.
    if (!isInlineDocumentKind(kind) || kind === 'html') return;
    const normKey = raw
      .replace(/^file:\/\/\/?/i, '')
      .replace(/[#?].*$/, '')
      .replace(/\\/g, '/')
      .toLowerCase();
    if (!normKey || embedded.has(normKey) || seen.has(normKey)) return;
    seen.add(normKey);
    results.push({ rawPath: raw, kind });
  };

  // Match Markdown links `[label](href)` (skipping `![...]` embeds) and inline code spans `` `path` ``
  const refRe = /(?<!!)\[[^\]]+\]\(([^)\s]+)\)|`([^`\n]+)`/g;
  for (const m of withoutFences.matchAll(refRe)) {
    const target = m[1] ?? m[2] ?? '';
    pushIfDoc(target);
    if (results.length >= maxItems) break;
  }

  return results;
}

export function resolveMediaSrcUrl(
  rawUrl: string,
  options: {
    apiBase?: string;
    taskId?: string | null;
    accessToken?: string;
  } = {}
): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (/^(https?:\/\/|data:image\/|data:video\/|data:audio\/|blob:)/i.test(trimmed)) {
    return trimmed;
  }
  const base = (options.apiBase ?? '').replace(/\/+$/, '');
  const endpoint = options.taskId
    ? `${base}/api/tasks/${encodeURIComponent(options.taskId)}/raw-file?path=${encodeURIComponent(trimmed)}`
    : `${base}/api/media/file?path=${encodeURIComponent(trimmed)}`;
  if (options.accessToken) {
    return `${endpoint}&token=${encodeURIComponent(options.accessToken)}`;
  }
  return endpoint;
}

export interface ParsedCsvTable {
  headers: string[];
  rows: string[][];
}

/**
 * RFC-4180 compliant CSV/TSV parser supporting quoted values, escaped quotes, and multiline cells.
 */
export function parseCsvTable(raw: string, delimiter?: ',' | '\t'): ParsedCsvTable {
  const text = raw.replace(/^\uFEFF/, '');
  if (!text.trim()) return { headers: [], rows: [] };

  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const sep =
    delimiter ??
    ((firstLine.match(/\t/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? '\t' : ',');

  const records: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"' && field === '') {
      inQuotes = true;
    } else if (ch === sep) {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1;
      row.push(field);
      field = '';
      if (row.some((cell) => cell.trim() !== '')) {
        records.push(row);
      }
      row = [];
    } else if (ch === '\n') {
      row.push(field);
      field = '';
      if (row.some((cell) => cell.trim() !== '')) {
        records.push(row);
      }
      row = [];
    } else {
      field += ch;
    }
  }

  if (field !== '' || row.length > 0) {
    row.push(field);
    if (row.some((cell) => cell.trim() !== '')) {
      records.push(row);
    }
  }

  if (records.length === 0) return { headers: [], rows: [] };
  const maxCols = records.reduce((max, r) => Math.max(max, r.length), 0);
  const normalizeRow = (r: string[]) =>
    Array.from({ length: maxCols }, (_, idx) => (r[idx] ?? '').trim());

  const headers = normalizeRow(records[0]).map((h, i) => h || `Column ${i + 1}`);
  const rows = records.slice(1).map(normalizeRow);
  return { headers, rows };
}

/**
 * Detects whether a standard ```html fenced block contains a self-contained visual
 * page, interactive demo, or styled component that should open directly in interactive
 * preview mode instead of staying collapsed as raw source code.
 */
export function shouldAutoPreviewHtmlBlock(code: string): boolean {
  const trimmed = code.trim();
  if (trimmed.length < 120) return false;
  if (/^<!doctype\s+html/i.test(trimmed) || /<html[\s>]/i.test(trimmed)) {
    return true;
  }
  const hasVisualTag =
    /<(div|section|main|article|header|nav|table|canvas|svg|button|form|ul|ol|figure)\b/i.test(
      trimmed
    );
  const hasStyleOrScript =
    /<style[\s>]/i.test(trimmed) ||
    /<script[\s>]/i.test(trimmed) ||
    /style\s*=\s*["'][^"']{20,}["']/i.test(trimmed);
  if (hasVisualTag && hasStyleOrScript) {
    return true;
  }
  if (/<svg[\s>]/i.test(trimmed) && /<\/svg>/i.test(trimmed) && trimmed.length >= 160) {
    return true;
  }
  return false;
}

/**
 * Wraps an HTML/CSS/JS snippet or full document for safe sandboxed <iframe srcDoc>
 * rendering with clean porcelain typography and non-oscillating automatic height reporting.
 */
export function buildSandboxedWidgetSrcDoc(
  code: string,
  widgetId: string,
  options: { mode?: 'inline' | 'fullscreen' } = {}
): string {
  const mode = options.mode ?? 'inline';
  const porcelainScrollbarStyle = `<style data-phasor-scrollbar>
  html, body {
    scrollbar-width: thin;
    scrollbar-color: rgba(148, 163, 184, 0.38) transparent;
  }
  ::-webkit-scrollbar {
    width: 6px;
    height: 6px;
  }
  ::-webkit-scrollbar-track {
    background: transparent;
  }
  ::-webkit-scrollbar-thumb {
    background: rgba(148, 163, 184, 0.36);
    border-radius: 999px;
  }
  ::-webkit-scrollbar-thumb:hover {
    background: rgba(100, 116, 139, 0.56);
  }
</style>`;

  const inlineResetStyle = `<style data-phasor-inline-reset>
  html, body {
    height: auto !important;
    min-height: 0 !important;
    max-height: none !important;
  }
  html {
    overflow-x: auto;
  }
  body > svg, body > img {
    max-width: 100%;
    height: auto;
  }
</style>`;

  const heightReporter =
    mode === 'fullscreen'
      ? ''
      : `<script>
(function(){
  var id = ${JSON.stringify(widgetId)};
  var lastH = 0;
  var reportCount = 0;
  var rafId = 0;
  function measureContentHeight(){
    var body = document.body;
    if (!body) return 0;
    var cs = window.getComputedStyle(body);
    var padBottom = parseFloat(cs.paddingBottom) || 0;
    var maxBottom = 0;
    var children = body.children;
    for (var i = 0; i < children.length; i++) {
      var el = children[i];
      if (!el || el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.tagName === 'LINK') continue;
      var rect = el.getBoundingClientRect();
      if (rect.height === 0 && rect.width === 0) continue;
      var elCs = window.getComputedStyle(el);
      var mb = parseFloat(elCs.marginBottom) || 0;
      var bottom = rect.bottom + mb;
      if (bottom > maxBottom) maxBottom = bottom;
    }
    if (maxBottom > 0) {
      return Math.ceil(maxBottom + padBottom + 10);
    }
    return Math.ceil((body.offsetHeight || 0) + 10);
  }
  function report(){
    rafId = 0;
    if (reportCount > 40) return;
    try {
      var h = measureContentHeight();
      if (h > 0 && Math.abs(h - lastH) > 2) {
        lastH = h;
        reportCount += 1;
        parent.postMessage({ type: 'phasor-widget-height', id: id, height: h }, '*');
      }
    } catch (e) {}
  }
  function scheduleReport(){
    if (rafId) return;
    rafId = requestAnimationFrame(report);
  }
  window.addEventListener('load', function(){ scheduleReport(); setTimeout(report, 120); setTimeout(report, 380); });
  if (typeof ResizeObserver !== 'undefined') {
    var ro = new ResizeObserver(function(){ scheduleReport(); });
    window.addEventListener('DOMContentLoaded', function(){
      if (document.body) ro.observe(document.body);
      scheduleReport();
    });
  }
  if (typeof MutationObserver !== 'undefined') {
    var mo = new MutationObserver(function(){
      reportCount = 0;
      scheduleReport();
    });
    window.addEventListener('DOMContentLoaded', function(){
      if (document.body) mo.observe(document.body, { childList: true, subtree: true, attributes: true });
    });
  }
  setTimeout(report, 40);
})();
</script>`;

  const trimmed = code.trim();
  const isFullDoc = /^<!doctype\s+html/i.test(trimmed) || /<html[\s>]/i.test(trimmed);
  if (isFullDoc) {
    let out = trimmed;
    const headInject =
      mode === 'inline' ? `${porcelainScrollbarStyle}${inlineResetStyle}` : porcelainScrollbarStyle;
    if (/<\/head>/i.test(out)) {
      out = out.replace(/<\/head>/i, `${headInject}</head>`);
    } else if (/<body[\s>]/i.test(out)) {
      out = out.replace(/<body([\s>])/i, `${headInject}<body$1`);
    } else {
      out = `${headInject}\n${out}`;
    }
    if (heightReporter) {
      if (/<\/body>/i.test(out)) {
        out = out.replace(/<\/body>/i, `${heightReporter}</body>`);
      } else {
        out = `${out}\n${heightReporter}`;
      }
    }
    return out;
  }

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  *, *::before, *::after { box-sizing: border-box; }
  html {
    margin: 0;
    padding: 0;
    background: #ffffff;
    overflow-x: auto;
  }
  body {
    margin: 0;
    padding: 16px;
    background: #ffffff;
    color: #0f172a;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif;
    font-size: 13px;
    line-height: 1.55;
    -webkit-font-smoothing: antialiased;
  }
  button, input, select, textarea { font: inherit; }
</style>
${porcelainScrollbarStyle}
${mode === 'inline' ? inlineResetStyle : ''}
</head>
<body>
${trimmed}
${heightReporter}
</body>
</html>`;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const XLINK_NS = 'http://www.w3.org/1999/xlink';
const XML_NS = 'http://www.w3.org/XML/1998/namespace';
const XMLNS_NS = 'http://www.w3.org/2000/xmlns/';

const BLOCKED_SVG_TAGS = new Set([
  'style',
  'script',
  'foreignobject',
  'iframe',
  'object',
  'embed',
  'set',
  'animate',
  'animatetransform',
  'animatemotion',
  'animatecolor',
  'handler',
  'listener',
  'audio',
  'video',
  'canvas'
]);

const BLOCKED_SVG_ACTION_ATTRS = new Set(['src', 'formaction', 'action', 'ping']);

function decodeNumericEntities(val: string): string {
  return val
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex) => {
      const n = Number.parseInt(hex, 16);
      return Number.isFinite(n) && n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
    })
    .replace(/&#(\d+);?/g, (_, dec) => {
      const n = Number.parseInt(dec, 10);
      return Number.isFinite(n) && n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
    });
}

function isUnsafeSvgUri(val: string): boolean {
  const decoded = decodeNumericEntities(val)
    .replace(/&(tab|newline);?/gi, '')
    .replace(/[\u0000-\u0020]+/g, '')
    .toLowerCase();
  return (
    decoded.startsWith('javascript:') ||
    decoded.startsWith('vbscript:') ||
    decoded.startsWith('data:') ||
    decoded.startsWith('file:') ||
    decoded.startsWith('blob:')
  );
}

function isUnsafeSvgStyleAttr(val: string): boolean {
  const normalized = decodeNumericEntities(val)
    .replace(/\\([0-9a-f]{1,6})\s?/gi, (_, hex) => {
      const n = Number.parseInt(hex, 16);
      return Number.isFinite(n) && n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
    })
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/[\u0000-\u0020]+/g, '')
    .toLowerCase();
  if (
    normalized.includes('@import') ||
    normalized.includes('expression(') ||
    normalized.includes('javascript:') ||
    normalized.includes('vbscript:') ||
    normalized.includes('data:') ||
    normalized.includes('-moz-binding') ||
    normalized.includes('behavior:')
  ) {
    return true;
  }
  for (const match of normalized.matchAll(/url\(([^)]*)\)/g)) {
    const target = (match[1] ?? '').replace(/^['"]|['"]$/g, '');
    if (!target.startsWith('#')) {
      return true;
    }
  }
  return false;
}

/**
 * Strips a benign XML declaration / external-only SVG DOCTYPE preamble (rejecting any
 * internal DTD / ENTITY declarations) and injects default SVG xmlns on a root `<svg>`
 * tag only when no default `xmlns` attribute is already specified.
 */
function prepareSvgXmlInput(rawSvg: string): string | null {
  const trimmed = rawSvg.trim();
  if (!trimmed) return null;
  if (/<!ENTITY\b|<!DOCTYPE[^>]*\[/i.test(trimmed)) {
    return null;
  }
  const body = trimmed
    .replace(/^\s*<\?xml\b[^?]*\?>\s*/i, '')
    .replace(/^\s*<!DOCTYPE\s+svg\b[^[>]*>\s*/i, '')
    .trim();
  if (!/^<svg(?=\s|>|\/>)/i.test(body)) {
    return null;
  }

  // Scan root opening tag respecting quotes to check whether default `xmlns` is present
  let i = 4;
  let quote: '"' | "'" | null = null;
  let tagEnd = -1;
  while (i < body.length) {
    const ch = body[i];
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '>') {
      tagEnd = i;
      break;
    }
    i += 1;
  }
  if (tagEnd === -1) return null;
  const openTagAttrs = body.slice(4, tagEnd);
  // Check for unprefixed `xmlns=` outside quotes
  let hasDefaultXmlns = false;
  let j = 0;
  while (j < openTagAttrs.length) {
    while (j < openTagAttrs.length && /\s/.test(openTagAttrs[j]!)) j += 1;
    if (j >= openTagAttrs.length || openTagAttrs[j] === '/') break;
    const nameStart = j;
    while (j < openTagAttrs.length && !/[\s=/>"']/.test(openTagAttrs[j]!)) j += 1;
    const attrName = openTagAttrs.slice(nameStart, j);
    while (j < openTagAttrs.length && /\s/.test(openTagAttrs[j]!)) j += 1;
    if (openTagAttrs[j] !== '=') break;
    j += 1;
    while (j < openTagAttrs.length && /\s/.test(openTagAttrs[j]!)) j += 1;
    const q = openTagAttrs[j];
    if (q !== '"' && q !== "'") break;
    j += 1;
    const closeIdx = openTagAttrs.indexOf(q, j);
    if (closeIdx === -1) break;
    j = closeIdx + 1;
    if (attrName === 'xmlns') {
      hasDefaultXmlns = true;
    }
  }

  if (hasDefaultXmlns) {
    return body;
  }
  return `${body.slice(0, 4)} xmlns="${SVG_NS}"${body.slice(4)}`;
}

interface StrictXmlElement {
  kind: 'element';
  rawName: string;
  prefix: string;
  localName: string;
  namespaceURI: string;
  attrs: Array<{ name: string; prefix: string; localName: string; value: string }>;
  children: Array<StrictXmlElement | StrictXmlText>;
}

interface StrictXmlText {
  kind: 'text';
  value: string;
}

const XML_NAME_RE = /^[A-Za-z_:][A-Za-z0-9._:-]*$/;
const VALID_XML_ENTITY_RE = /^&(lt|gt|amp|quot|apos|#\d+|#x[0-9a-fA-F]+);/;

function validateAndDecodeXmlText(raw: string, allowRawGt: boolean): string | null {
  if (raw.includes('<')) return null;
  if (!allowRawGt && raw.includes(']]>')) return null;
  let out = '';
  let i = 0;
  while (i < raw.length) {
    if (raw[i] === '&') {
      const m = raw.slice(i).match(VALID_XML_ENTITY_RE);
      if (!m) return null;
      const token = m[1]!;
      if (token === 'lt') out += '<';
      else if (token === 'gt') out += '>';
      else if (token === 'amp') out += '&';
      else if (token === 'quot') out += '"';
      else if (token === 'apos') out += "'";
      else if (token.startsWith('#x') || token.startsWith('#X')) {
        const cp = Number.parseInt(token.slice(2), 16);
        if (!Number.isFinite(cp) || cp < 0 || cp > 0x10ffff) return null;
        out += String.fromCodePoint(cp);
      } else {
        const cp = Number.parseInt(token.slice(1), 10);
        if (!Number.isFinite(cp) || cp < 0 || cp > 0x10ffff) return null;
        out += String.fromCodePoint(cp);
      }
      i += m[0].length;
    } else {
      out += raw[i];
      i += 1;
    }
  }
  return out;
}

function escapeXmlText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeXmlAttr(text: string): string {
  return escapeXmlText(text).replace(/"/g, '&quot;');
}

/**
 * Strict XML 1.0 well-formedness & SVG namespace parser used in non-DOM runtimes (e.g. Node tests).
 * Never performs regex tag-stripping fallback: returns `''` immediately on any malformed XML,
 * non-`<svg>` root, or non-SVG root namespace.
 */
function sanitizeSvgXmlStrictAst(xml: string): string {
  let pos = 0;
  const len = xml.length;

  const skipTopTrivia = (): boolean => {
    while (pos < len) {
      if (/\s/.test(xml[pos]!)) {
        pos += 1;
      } else if (xml.startsWith('<!--', pos)) {
        const end = xml.indexOf('-->', pos + 4);
        if (end === -1 || xml.slice(pos + 4, end).includes('--')) return false;
        pos = end + 3;
      } else if (xml.startsWith('<?', pos)) {
        const end = xml.indexOf('?>', pos + 2);
        if (end === -1) return false;
        pos = end + 2;
      } else {
        break;
      }
    }
    return true;
  };

  const parseElement = (inheritedNs: Record<string, string>): StrictXmlElement | null => {
    if (xml[pos] !== '<' || xml[pos + 1] === '/' || xml[pos + 1] === '!' || xml[pos + 1] === '?') {
      return null;
    }
    pos += 1;
    const nameStart = pos;
    while (pos < len && !/[\s/>=]/.test(xml[pos]!)) pos += 1;
    const rawName = xml.slice(nameStart, pos);
    if (!XML_NAME_RE.test(rawName)) return null;

    const rawAttrs: Array<{ name: string; value: string }> = [];
    const seenAttrNames = new Set<string>();

    while (pos < len) {
      const hadWsStart = pos;
      while (pos < len && /\s/.test(xml[pos]!)) pos += 1;
      const hadWs = pos > hadWsStart;
      if (pos >= len) return null;
      if (xml[pos] === '>' || (xml[pos] === '/' && xml[pos + 1] === '>')) {
        break;
      }
      if (!hadWs) return null;

      const attrStart = pos;
      while (pos < len && !/[\s=/>"']/.test(xml[pos]!)) pos += 1;
      const attrName = xml.slice(attrStart, pos);
      if (!XML_NAME_RE.test(attrName) || seenAttrNames.has(attrName)) return null;
      seenAttrNames.add(attrName);

      while (pos < len && /\s/.test(xml[pos]!)) pos += 1;
      if (xml[pos] !== '=') return null;
      pos += 1;
      while (pos < len && /\s/.test(xml[pos]!)) pos += 1;
      const quote = xml[pos];
      if (quote !== '"' && quote !== "'") return null;
      pos += 1;
      const valStart = pos;
      const valEnd = xml.indexOf(quote, valStart);
      if (valEnd === -1) return null;
      const decodedVal = validateAndDecodeXmlText(xml.slice(valStart, valEnd), true);
      if (decodedVal === null) return null;
      rawAttrs.push({ name: attrName, value: decodedVal });
      pos = valEnd + 1;
    }

    const nsScope: Record<string, string> = { ...inheritedNs };
    for (const attr of rawAttrs) {
      if (attr.name === 'xmlns') {
        nsScope[''] = attr.value;
      } else if (attr.name.startsWith('xmlns:')) {
        const prefix = attr.name.slice(6);
        if (!prefix || !attr.value) return null;
        nsScope[prefix] = attr.value;
      }
    }

    const colonIdx = rawName.indexOf(':');
    const prefix = colonIdx >= 0 ? rawName.slice(0, colonIdx) : '';
    const localName = colonIdx >= 0 ? rawName.slice(colonIdx + 1) : rawName;
    if (!localName) return null;
    const namespaceURI = nsScope[prefix] ?? '';
    if (prefix && !namespaceURI) return null;

    const parsedAttrs: StrictXmlElement['attrs'] = [];
    for (const attr of rawAttrs) {
      const aColon = attr.name.indexOf(':');
      const aPrefix = aColon >= 0 ? attr.name.slice(0, aColon) : '';
      const aLocal = aColon >= 0 ? attr.name.slice(aColon + 1) : attr.name;
      if (!aLocal) return null;
      if (aPrefix && aPrefix !== 'xmlns' && aPrefix !== 'xml' && !nsScope[aPrefix]) {
        return null;
      }
      parsedAttrs.push({
        name: attr.name,
        prefix: aPrefix,
        localName: aLocal,
        value: attr.value
      });
    }

    let selfClosing = false;
    if (xml[pos] === '/' && xml[pos + 1] === '>') {
      selfClosing = true;
      pos += 2;
    } else if (xml[pos] === '>') {
      pos += 1;
    } else {
      return null;
    }

    const children: Array<StrictXmlElement | StrictXmlText> = [];
    if (!selfClosing) {
      while (pos < len) {
        if (xml.startsWith('</', pos)) {
          pos += 2;
          const closeStart = pos;
          while (pos < len && !/[\s>]/.test(xml[pos]!)) pos += 1;
          const closeName = xml.slice(closeStart, pos);
          while (pos < len && /\s/.test(xml[pos]!)) pos += 1;
          if (closeName !== rawName || xml[pos] !== '>') return null;
          pos += 1;
          return {
            kind: 'element',
            rawName,
            prefix,
            localName,
            namespaceURI,
            attrs: parsedAttrs,
            children
          };
        }
        if (xml.startsWith('<!--', pos)) {
          const end = xml.indexOf('-->', pos + 4);
          if (end === -1 || xml.slice(pos + 4, end).includes('--')) return null;
          pos = end + 3;
        } else if (xml.startsWith('<![CDATA[', pos)) {
          const end = xml.indexOf(']]>', pos + 9);
          if (end === -1) return null;
          const cdataText = xml.slice(pos + 9, end);
          if (cdataText) {
            children.push({ kind: 'text', value: cdataText });
          }
          pos = end + 3;
        } else if (xml.startsWith('<?', pos)) {
          const end = xml.indexOf('?>', pos + 2);
          if (end === -1) return null;
          pos = end + 2;
        } else if (xml[pos] === '<') {
          const childEl = parseElement(nsScope);
          if (!childEl) return null;
          children.push(childEl);
        } else {
          const nextLt = xml.indexOf('<', pos);
          if (nextLt === -1) return null;
          const decoded = validateAndDecodeXmlText(xml.slice(pos, nextLt), false);
          if (decoded === null) return null;
          if (decoded) {
            children.push({ kind: 'text', value: decoded });
          }
          pos = nextLt;
        }
      }
      return null;
    }

    return {
      kind: 'element',
      rawName,
      prefix,
      localName,
      namespaceURI,
      attrs: parsedAttrs,
      children
    };
  };

  if (!skipTopTrivia()) return '';
  const root = parseElement({ xml: XML_NS, xmlns: XMLNS_NS });
  if (!root) return '';
  if (!skipTopTrivia() || pos !== len) return '';
  if (root.localName.toLowerCase() !== 'svg' || root.namespaceURI !== SVG_NS) {
    return '';
  }

  const sanitizeNode = (
    el: StrictXmlElement,
    inheritedNs: Record<string, string>
  ): Array<StrictXmlElement | StrictXmlText> => {
    if (el.namespaceURI !== SVG_NS) return [];
    const lowerTag = el.localName.toLowerCase();
    if (BLOCKED_SVG_TAGS.has(lowerTag)) return [];

    let hasUnsafeAnchorHref = false;
    const cleanAttrs: StrictXmlElement['attrs'] = [];
    const nextNs = { ...inheritedNs };

    for (const attr of el.attrs) {
      const lowerName = attr.name.toLowerCase();
      const lowerLocal = attr.localName.toLowerCase();

      if (lowerName === 'xmlns') {
        if (attr.value !== SVG_NS) return [];
        nextNs[''] = SVG_NS;
        cleanAttrs.push(attr);
        continue;
      }
      if (lowerName.startsWith('xmlns:')) {
        if (attr.value !== SVG_NS && attr.value !== XLINK_NS) continue;
        nextNs[attr.localName] = attr.value;
        cleanAttrs.push(attr);
        continue;
      }
      if (attr.prefix && attr.prefix !== 'xml') {
        const attrNs = nextNs[attr.prefix] ?? inheritedNs[attr.prefix];
        if (attrNs !== SVG_NS && attrNs !== XLINK_NS) continue;
      }
      if (lowerName.startsWith('on') || lowerLocal.startsWith('on')) continue;
      if (BLOCKED_SVG_ACTION_ATTRS.has(lowerName) || BLOCKED_SVG_ACTION_ATTRS.has(lowerLocal)) {
        continue;
      }
      if (lowerLocal === 'href' || lowerName === 'xlink:href') {
        if (isUnsafeSvgUri(attr.value)) {
          if (lowerTag === 'a') {
            hasUnsafeAnchorHref = true;
          }
          continue;
        }
      }
      if (lowerLocal === 'style' && isUnsafeSvgStyleAttr(attr.value)) {
        continue;
      }
      cleanAttrs.push(attr);
    }

    const cleanChildren: Array<StrictXmlElement | StrictXmlText> = [];
    for (const child of el.children) {
      if (child.kind === 'text') {
        cleanChildren.push(child);
      } else {
        cleanChildren.push(...sanitizeNode(child, nextNs));
      }
    }

    if (lowerTag === 'a' && hasUnsafeAnchorHref) {
      return cleanChildren;
    }

    return [
      {
        ...el,
        attrs: cleanAttrs,
        children: cleanChildren
      }
    ];
  };

  const cleanedRoots = sanitizeNode(root, { xml: XML_NS, xmlns: XMLNS_NS });
  const cleanRoot = cleanedRoots[0];
  if (cleanRoot?.kind !== 'element') return '';

  const serialize = (node: StrictXmlElement | StrictXmlText): string => {
    if (node.kind === 'text') {
      return escapeXmlText(node.value);
    }
    const attrStr = node.attrs.map((a) => ` ${a.name}="${escapeXmlAttr(a.value)}"`).join('');
    if (node.children.length === 0) {
      return `<${node.rawName}${attrStr}/>`;
    }
    return `<${node.rawName}${attrStr}>${node.children.map(serialize).join('')}</${node.rawName}>`;
  };

  return serialize(cleanRoot);
}

/**
 * Sanitizes SVG markup using strict XML parsing without any regex fallback:
 * - Returns `''` immediately on `parsererror`, malformed XML, or non-`<svg>` root.
 * - Enforces `http://www.w3.org/2000/svg` namespace on root and every descendant element.
 * - Blocks `<style>`, `<script>`, `<foreignObject>`, SMIL `<set>`/`<animate*>`, `<iframe>`, `<object>`, `<embed>`, `<handler>`, and unsafe `<a>`.
 * - Converts `CDATASection` nodes to escaped text and removes `Comment` / `ProcessingInstruction` nodes to eliminate XML-to-HTML mXSS.
 * - Strips all `on*` event handlers and unsafe `href` / `xlink:href` / `src` / `formaction` / `action` attributes.
 */
export function sanitizeSvgMarkup(rawSvg: string): string {
  const prepared = prepareSvgXmlInput(rawSvg);
  if (!prepared) return '';

  if (typeof DOMParser !== 'undefined' && typeof XMLSerializer !== 'undefined') {
    try {
      const doc = new DOMParser().parseFromString(prepared, 'image/svg+xml');
      const hasParserError =
        Boolean(doc.querySelector?.('parsererror')) ||
        (doc.getElementsByTagName?.('parsererror')?.length ?? 0) > 0;
      if (hasParserError) {
        return '';
      }
      const root = doc.documentElement;
      if (
        !root ||
        (root.localName || root.tagName).toLowerCase() !== 'svg' ||
        root.namespaceURI !== SVG_NS
      ) {
        return '';
      }

      const cleanElement = (el: Element): void => {
        if (el.namespaceURI !== SVG_NS) {
          el.remove();
          return;
        }
        const localTag = (el.localName || el.tagName).toLowerCase();
        if (BLOCKED_SVG_TAGS.has(localTag)) {
          el.remove();
          return;
        }

        let hasUnsafeAnchorHref = false;
        for (const attr of Array.from(el.attributes)) {
          const rawName = attr.name;
          const lowerName = rawName.toLowerCase();
          const lowerLocal = (attr.localName || rawName).toLowerCase();

          if (lowerName === 'xmlns') {
            if (attr.value !== SVG_NS) {
              el.remove();
              return;
            }
            continue;
          }
          if (lowerName.startsWith('xmlns:')) {
            if (attr.value !== SVG_NS && attr.value !== XLINK_NS) {
              el.removeAttribute(rawName);
            }
            continue;
          }
          if (
            attr.namespaceURI &&
            attr.namespaceURI !== SVG_NS &&
            attr.namespaceURI !== XLINK_NS &&
            attr.namespaceURI !== XML_NS &&
            attr.namespaceURI !== XMLNS_NS
          ) {
            el.removeAttribute(rawName);
            continue;
          }
          if (lowerName.startsWith('on') || lowerLocal.startsWith('on')) {
            el.removeAttribute(rawName);
            continue;
          }
          if (BLOCKED_SVG_ACTION_ATTRS.has(lowerName) || BLOCKED_SVG_ACTION_ATTRS.has(lowerLocal)) {
            el.removeAttribute(rawName);
            continue;
          }
          if (lowerLocal === 'href' || lowerName === 'xlink:href') {
            if (isUnsafeSvgUri(attr.value)) {
              el.removeAttribute(rawName);
              if (localTag === 'a') {
                hasUnsafeAnchorHref = true;
              }
            }
            continue;
          }
          if (lowerLocal === 'style' && isUnsafeSvgStyleAttr(attr.value)) {
            el.removeAttribute(rawName);
          }
        }

        for (const child of Array.from(el.childNodes)) {
          if (child.nodeType === 1) {
            cleanElement(child as Element);
          } else if (child.nodeType === 4) {
            // Convert CDATASection into plain Text node so XMLSerializer escapes `<`, `>`, `&`
            const textNode = doc.createTextNode(child.nodeValue ?? '');
            el.replaceChild(textNode, child);
          } else if (child.nodeType === 8 || child.nodeType === 7) {
            // Strip XML comments and processing instructions
            el.removeChild(child);
          } else if (child.nodeType !== 3) {
            el.removeChild(child);
          }
        }

        if (localTag === 'a' && hasUnsafeAnchorHref && el.parentNode) {
          const parent = el.parentNode;
          while (el.firstChild) {
            parent.insertBefore(el.firstChild, el);
          }
          parent.removeChild(el);
        }
      };

      cleanElement(root);
      if (!doc.documentElement || doc.documentElement !== root) {
        return '';
      }
      return new XMLSerializer().serializeToString(root);
    } catch {
      return '';
    }
  }

  return sanitizeSvgXmlStrictAst(prepared);
}
