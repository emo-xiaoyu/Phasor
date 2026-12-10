export type PreviewFileKind =
  | 'image'
  | 'svg'
  | 'video'
  | 'audio'
  | 'pdf'
  | 'markdown'
  | 'csv'
  | 'html'
  | 'code';

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.ico', '.bmp', '.avif']);
const VIDEO_EXTS = new Set(['.mp4', '.webm', '.mov', '.m4v']);
const AUDIO_EXTS = new Set(['.mp3', '.wav', '.ogg', '.m4a', '.flac', '.aac']);

export function getFileExtension(filePath: string | null | undefined): string {
  if (!filePath) return '';
  const clean = filePath.trim().replace(/[#?].*$/, '');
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
  return 'code';
}

export function isBinaryPreviewKind(kind: PreviewFileKind): boolean {
  return kind === 'image' || kind === 'video' || kind === 'audio' || kind === 'pdf';
}

export function supportsRichPreviewTab(kind: PreviewFileKind): boolean {
  return kind === 'markdown' || kind === 'svg' || kind === 'csv' || kind === 'html';
}

export function classifyMediaUrlKind(rawUrl: string): 'image' | 'video' | 'audio' {
  const clean = rawUrl.trim();
  if (/^data:video\//i.test(clean)) return 'video';
  if (/^data:audio\//i.test(clean)) return 'audio';
  if (/^data:image\//i.test(clean)) return 'image';
  const ext = getFileExtension(clean);
  if (VIDEO_EXTS.has(ext)) return 'video';
  if (AUDIO_EXTS.has(ext)) return 'audio';
  return 'image';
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
 * rendering with clean porcelain typography and automatic height reporting.
 */
export function buildSandboxedWidgetSrcDoc(code: string, widgetId: string): string {
  const heightReporter = `<script>
(function(){
  var id = ${JSON.stringify(widgetId)};
  var lastH = 0;
  function report(){
    try {
      var body = document.body;
      var doc = document.documentElement;
      var h = Math.max(
        body ? body.scrollHeight : 0,
        body ? body.offsetHeight : 0,
        doc ? doc.scrollHeight : 0
      );
      if (h > 0 && Math.abs(h - lastH) > 2) {
        lastH = h;
        parent.postMessage({ type: 'phasor-widget-height', id: id, height: h }, '*');
      }
    } catch (e) {}
  }
  window.addEventListener('load', function(){ report(); setTimeout(report, 120); setTimeout(report, 400); });
  if (typeof ResizeObserver !== 'undefined') {
    var ro = new ResizeObserver(function(){ report(); });
    if (document.documentElement) ro.observe(document.documentElement);
    window.addEventListener('DOMContentLoaded', function(){ if (document.body) ro.observe(document.body); report(); });
  }
  if (typeof MutationObserver !== 'undefined') {
    var mo = new MutationObserver(function(){ requestAnimationFrame(report); });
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
    if (/<\/body>/i.test(trimmed)) {
      return trimmed.replace(/<\/body>/i, `${heightReporter}</body>`);
    }
    return `${trimmed}\n${heightReporter}`;
  }

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  *, *::before, *::after { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: #ffffff;
    color: #0f172a;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif;
    font-size: 13px;
    line-height: 1.55;
    -webkit-font-smoothing: antialiased;
  }
  body { padding: 14px; }
  button, input, select, textarea { font: inherit; }
</style>
</head>
<body>
${trimmed}
${heightReporter}
</body>
</html>`;
}

/**
 * Lightweight SVG sanitizer removing <script> tags and inline on* event handlers
 * before embedding an inline SVG preview in the host DOM.
 */
export function sanitizeSvgMarkup(rawSvg: string): string {
  return rawSvg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '');
}
