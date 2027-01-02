import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

export const GITHUB_REPO = 'https://github.com/emo-xiaoyu/Phasor';
export const GITHUB_RELEASES = `${GITHUB_REPO}/releases/latest`;
export const GITHUB_API_RELEASES = 'https://api.github.com/repos/emo-xiaoyu/Phasor/releases';

// ── Minimal ISO/IEC 18004 QR SVG builder (Version 1-10, EC Level L) ──
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) GF_EXP[i] = GF_EXP[i - 255];
}
function gfMul(a, b) {
  return a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
}
function rsGen(deg) {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < deg; i += 1) {
    const next = new Uint8Array(poly.length + 1);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}
function rsEcc(data, ecLen) {
  const gen = rsGen(ecLen);
  const rem = new Uint8Array(ecLen);
  for (let i = 0; i < data.length; i += 1) {
    const f = data[i] ^ rem[0];
    for (let j = 0; j < ecLen - 1; j += 1) rem[j] = rem[j + 1];
    rem[ecLen - 1] = 0;
    if (f !== 0) for (let j = 0; j < ecLen; j += 1) rem[j] ^= gfMul(gen[j + 1], f);
  }
  return rem;
}
const QR_SPECS = [
  { v: 1, dc: 19, ec: 7, blocks: [[1, 19]], align: [] },
  { v: 2, dc: 34, ec: 10, blocks: [[1, 34]], align: [6, 18] },
  { v: 3, dc: 55, ec: 15, blocks: [[1, 55]], align: [6, 22] },
  { v: 4, dc: 80, ec: 20, blocks: [[1, 80]], align: [6, 26] },
  { v: 5, dc: 108, ec: 26, blocks: [[1, 108]], align: [6, 30] },
  { v: 6, dc: 136, ec: 18, blocks: [[2, 68]], align: [6, 34] },
  { v: 7, dc: 156, ec: 20, blocks: [[2, 78]], align: [6, 22, 38] },
  { v: 8, dc: 194, ec: 24, blocks: [[2, 97]], align: [6, 24, 42] },
  { v: 9, dc: 232, ec: 30, blocks: [[2, 116]], align: [6, 26, 46] },
  {
    v: 10,
    dc: 274,
    ec: 18,
    blocks: [
      [2, 68],
      [2, 69]
    ],
    align: [6, 28, 50]
  }
];

export function buildQrSvg(text, sizePx = 148) {
  const bytes = new TextEncoder().encode(text);
  const spec = QR_SPECS.find((s) => 4 + (s.v <= 9 ? 8 : 16) + bytes.length * 8 <= s.dc * 8);
  if (!spec) return '';
  const bits = [];
  const push = (val, len) => {
    for (let i = len - 1; i >= 0; i -= 1) bits.push((val >>> i) & 1);
  };
  push(0b0100, 4);
  push(bytes.length, spec.v <= 9 ? 8 : 16);
  for (const b of bytes) push(b, 8);
  const maxBits = spec.dc * 8;
  for (let i = 0; i < Math.min(4, maxBits - bits.length); i += 1) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);
  const data = new Uint8Array(spec.dc);
  let idx = 0;
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let k = 0; k < 8; k += 1) b = (b << 1) | bits[i + k];
    data[idx++] = b;
  }
  const pads = [0xec, 0x11];
  let p = 0;
  while (idx < data.length) data[idx++] = pads[p++ % 2];
  const dBlocks = [];
  const eBlocks = [];
  let off = 0;
  for (const [cnt, len] of spec.blocks) {
    for (let i = 0; i < cnt; i += 1) {
      const sl = data.subarray(off, off + len);
      off += len;
      dBlocks.push(sl);
      eBlocks.push(rsEcc(sl, spec.ec));
    }
  }
  const maxD = Math.max(...dBlocks.map((b) => b.length));
  const cw = new Uint8Array(data.length + eBlocks.length * spec.ec);
  let pos = 0;
  for (let i = 0; i < maxD; i += 1) for (const b of dBlocks) if (i < b.length) cw[pos++] = b[i];
  for (let i = 0; i < spec.ec; i += 1) for (const b of eBlocks) cw[pos++] = b[i];
  const n = spec.v * 4 + 17;
  const isFn = Array.from({ length: n }, () => Array(n).fill(false));
  const mod = Array.from({ length: n }, () => Array(n).fill(false));
  const setFn = (r, c, d) => {
    if (r >= 0 && r < n && c >= 0 && c < n) {
      mod[r][c] = d;
      isFn[r][c] = true;
    }
  };
  const finder = (t, l) => {
    for (let dr = -1; dr <= 7; dr += 1)
      for (let dc = -1; dc <= 7; dc += 1) {
        const dist = Math.max(Math.abs(dr - 3), Math.abs(dc - 3));
        setFn(t + dr, l + dc, dist !== 2 && dist !== 4);
      }
  };
  finder(0, 0);
  finder(0, n - 7);
  finder(n - 7, 0);
  for (let i = 0; i < n; i += 1) {
    if (!isFn[6][i]) setFn(6, i, i % 2 === 0);
    if (!isFn[i][6]) setFn(i, 6, i % 2 === 0);
  }
  for (const r of spec.align)
    for (const c of spec.align) {
      if (isFn[r][c]) continue;
      for (let dr = -2; dr <= 2; dr += 1)
        for (let dc = -2; dc <= 2; dc += 1)
          setFn(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
    }
  for (let i = 0; i <= 8; i += 1) {
    if (!isFn[8][i]) setFn(8, i, false);
    if (!isFn[i][8]) setFn(i, 8, false);
  }
  for (let i = 0; i < 8; i += 1) {
    if (!isFn[8][n - 1 - i]) setFn(8, n - 1 - i, false);
    if (!isFn[n - 1 - i][8]) setFn(n - 1 - i, 8, false);
  }
  setFn(n - 8, 8, true);
  if (spec.v >= 7) {
    let rem = spec.v << 12;
    for (let i = 5; i >= 0; i -= 1) if ((rem >>> (i + 12)) & 1) rem ^= 0x1f25 << i;
    const vb = (spec.v << 12) | rem;
    for (let i = 0; i < 18; i += 1) {
      const bit = ((vb >>> i) & 1) === 1;
      setFn(n - 11 + (i % 3), Math.floor(i / 3), bit);
      setFn(Math.floor(i / 3), n - 11 + (i % 3), bit);
    }
  }
  let bi = 0;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let v = 0; v < n; v += 1) {
      const r = ((right + 1) & 2) === 0 ? n - 1 - v : v;
      for (let j = 0; j < 2; j += 1) {
        const c = right - j;
        if (!isFn[r][c]) {
          mod[r][c] = bi < cw.length * 8 ? ((cw[bi >>> 3] >>> (7 - (bi & 7))) & 1) === 1 : false;
          bi += 1;
        }
      }
    }
  }
  const mask = 0;
  const final = mod.map((row, r) =>
    row.map((val, c) => (isFn[r][c] ? val : val !== ((r + c) % 2 === 0)))
  );
  const fData = (0b01 << 3) | mask;
  let fRem = fData << 10;
  for (let i = 4; i >= 0; i -= 1) if ((fRem >>> (i + 10)) & 1) fRem ^= 0x537 << i;
  const fb = ((fData << 10) | fRem) ^ 0x5412;
  for (let i = 0; i <= 5; i += 1) final[8][i] = ((fb >>> i) & 1) === 1;
  final[8][7] = ((fb >>> 6) & 1) === 1;
  final[8][8] = ((fb >>> 7) & 1) === 1;
  final[7][8] = ((fb >>> 8) & 1) === 1;
  for (let i = 9; i < 15; i += 1) final[14 - i][8] = ((fb >>> i) & 1) === 1;
  for (let i = 0; i < 8; i += 1) final[n - 1 - i][8] = ((fb >>> i) & 1) === 1;
  for (let i = 8; i < 15; i += 1) final[8][n - 15 + i] = ((fb >>> i) & 1) === 1;
  final[n - 8][8] = true;

  const q = 3;
  const vb = n + q * 2;
  const parts = [];
  for (let r = 0; r < n; r += 1)
    for (let c = 0; c < n; c += 1) if (final[r][c]) parts.push(`M${c + q},${r + q}h1v1h-1z`);
  return `<svg viewBox="0 0 ${vb} ${vb}" width="${sizePx}" height="${sizePx}" role="img" aria-label="QR Code"><rect width="${vb}" height="${vb}" fill="#FFFFFF"/><path d="${parts.join('')}" fill="#1F1D1A"/></svg>`;
}

export function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function slugify(text) {
  return (
    String(text)
      .toLowerCase()
      .replace(/<[^>]+>/g, '')
      .replace(/[^\p{L}\p{N}\s-]/gu, '')
      .trim()
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 64) || 'section'
  );
}

// Lightweight porcelain syntax tinting (safe on escaped HTML)
function highlightCode(raw, lang) {
  const l = (lang || '').toLowerCase();
  const escaped = escapeHtml(raw);
  if (l === 'text' || l === 'txt' || !l) return escaped;

  const tokens = [];
  const hold = (cls, text) => {
    const idx = tokens.length;
    tokens.push(`<span class="tok-${cls}">${text}</span>`);
    return `\u0001TK${idx}\u0001`;
  };

  let out = escaped;
  if (
    l === 'bash' ||
    l === 'sh' ||
    l === 'shell' ||
    l === 'powershell' ||
    l === 'ps1' ||
    l === 'yaml' ||
    l === 'yml'
  ) {
    out = out.replace(/(^|\n)([ \t]*#[^\n]*)/g, (_m, p, c) => `${p}${hold('cm', c)}`);
    out = out.replace(/(&quot;[^&\n]*?&quot;|'[^'\n]*?')/g, (m) => hold('str', m));
    out = out.replace(
      /\b(brew|winget|pnpm|npm|git|cd|chmod|xattr|curl|xcodegen|gradle|open|sudo|docker|nginx)\b/g,
      (m) => hold('kw', m)
    );
    out = out.replace(/(\s--?[a-zA-Z0-9-]+|\$[A-Za-z0-9_:]+)/g, (m) => hold('flag', m));
  } else if (l === 'json') {
    out = out.replace(/(&quot;[^&\n]*?&quot;)(\s*:)/g, (_m, k, c) => `${hold('key', k)}${c}`);
    out = out.replace(/(&quot;[^&\n]*?&quot;)/g, (m) => hold('str', m));
    out = out.replace(/\b(true|false|null)\b/g, (m) => hold('kw', m));
    out = out.replace(/\b(\d+(?:\.\d+)?)\b/g, (m) => hold('num', m));
  } else {
    out = out.replace(/(\/\/[^\n]*|\/\*[\s\S]*?\*\/)/g, (m) => hold('cm', m));
    out = out.replace(/(&quot;[^&\n]*?&quot;|'[^'\n]*?'|`[^`]*?`)/g, (m) => hold('str', m));
    out = out.replace(
      /\b(import|export|from|const|let|var|function|async|await|return|type|interface|class|extends|new|if|else|for|while|try|catch|true|false|null|undefined)\b/g,
      (m) => hold('kw', m)
    );
    out = out.replace(/\b(\d+(?:\.\d+)?)\b/g, (m) => hold('num', m));
  }

  return out.replace(/\u0001TK(\d+)\u0001/g, (_m, i) => tokens[Number(i)] || '');
}

export function renderMarkdownDoc(markdown, docId, rootDir, options = {}) {
  const { headingShift = 0, includeHeadings = true } = options;

  // Pre-collect heading slug map so intra-doc GitHub anchors (#-原生多-agent-自主群聊) resolve cleanly
  const rawLines = markdown.replace(/\r\n/g, '\n').split('\n');
  const slugAliasMap = new Map();
  {
    const previewUsed = new Set();
    let inFence = false;
    for (const ln of rawLines) {
      const tr = ln.trim();
      if (tr.startsWith('```')) {
        inFence = !inFence;
        continue;
      }
      if (inFence) continue;
      const hm = tr.match(/^(#{1,4})\s+(.+)$/);
      if (!hm) continue;
      const rawTitle = hm[2].trim();
      const baseSlug = slugify(rawTitle);
      let fullSlug = `${docId}-${baseSlug}`;
      let n = 2;
      while (previewUsed.has(fullSlug)) fullSlug = `${docId}-${baseSlug}-${n++}`;
      previewUsed.add(fullSlug);
      if (!slugAliasMap.has(baseSlug)) slugAliasMap.set(baseSlug, fullSlug);
    }
  }

  function rewriteUrl(rawUrl) {
    const u = rawUrl.trim();
    if (u.startsWith('#')) {
      const rawFrag = decodeURIComponent(u.slice(1));
      const norm = slugify(rawFrag);
      if (slugAliasMap.has(norm)) return `#${slugAliasMap.get(norm)}`;
      return u;
    }
    if (/^(https?:|mailto:)/i.test(u)) return u;
    const assetMatch = u.match(/(?:^|\.?\/)docs\/assets\/([^?#]+)/i);
    if (assetMatch) {
      let file = assetMatch[1];
      if (
        /\.gif$/i.test(file) &&
        fs.existsSync(path.join(rootDir, 'docs', 'assets', file.replace(/\.gif$/i, '.mp4')))
      ) {
        file = file.replace(/\.gif$/i, '.mp4');
      }
      return `../assets/${file}`;
    }
    if (/apps\/desktop\/assets\/icon\.png/i.test(u)) return '../assets/icon.png';
    if (/README\.zh-CN\.md/i.test(u)) return '#zh-guide';
    if (/README\.md/i.test(u) && !/apps\/mobile/i.test(u)) return '#en-guide';
    if (/apps\/mobile\/README\.md/i.test(u)) return '#mobile';
    if (/ACP_STANDARD\.md/i.test(u)) return '#acp';
    if (/PROJECT_PLAN\.md/i.test(u)) return '#roadmap';
    if (/RELEASE_NOTES\.md/i.test(u)) return '#release-notes';
    if (/BOT_DIGITAL_EMPLOYEE_PLAN\.md/i.test(u)) return '#bot-plan';
    if (/CODE_SIGNING_POLICY\.md/i.test(u)) return '#security';
    if (/LICENSE/i.test(u)) return `${GITHUB_REPO}/blob/main/LICENSE`;
    if (u.startsWith('./') || u.startsWith('../')) {
      return `${GITHUB_REPO}/tree/main/${u.replace(/^\.+\//, '')}`;
    }
    return u;
  }

  function renderHtmlImgTag(attrs) {
    const srcM = attrs.match(/src=["']([^"']+)["']/i);
    const altM = attrs.match(/alt=["']([^"']*)["']/i);
    const widthM = attrs.match(/width=["']([^"']+)["']/i);
    if (!srcM) return '';
    const rawSrc = srcM[1].trim();
    if (/shields\.io/i.test(rawSrc)) {
      return `<img class="doc-badge" src="${escapeHtml(rawSrc)}" alt="${escapeHtml(altM ? altM[1] : '')}" loading="lazy" />`;
    }
    const src = rewriteUrl(rawSrc);
    const alt = escapeHtml(altM ? altM[1] : '');
    const style = widthM && /^\d+$/.test(widthM[1]) ? ` style="max-width:${widthM[1]}px"` : '';
    return /\.mp4$/i.test(src)
      ? `<div class="doc-media-frame"><video class="doc-video" src="${escapeHtml(src)}" autoplay loop muted playsinline controls></video></div>`
      : `<img class="doc-img" data-zoomable="true" src="${escapeHtml(src)}" alt="${alt}" loading="lazy"${style} />`;
  }

  function renderInline(md) {
    // Strip stray block wrapper tags that can appear inside inline HTML fragments
    let s = md
      .replace(/<\/?(?:p|div)(?:\s[^>]*)?>/gi, ' ')
      .replace(/&amp;/g, '&')
      .trim();

    const codeHolders = [];
    s = s.replace(/`([^`]+)`/g, (_m, code) => {
      const idx = codeHolders.length;
      codeHolders.push(`<code>${escapeHtml(code)}</code>`);
      return `\u0000CODE${idx}\u0000`;
    });

    const tagHolders = [];
    const stashTag = (html) => {
      const idx = tagHolders.length;
      tagHolders.push(html);
      return `\u0000TAG${idx}\u0000`;
    };

    // 1. Handle HTML <a ...>...</a> FIRST so nested <img> / <strong> are rendered cleanly inside
    s = s.replace(/<a\s+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_m, href, inner) => {
      const url = rewriteUrl(href);
      const ext = /^https?:/i.test(url) ? ' target="_blank" rel="noopener noreferrer"' : '';
      let innerHtml = inner.trim();
      if (/<img\s/i.test(innerHtml)) {
        innerHtml = innerHtml.replace(/<img\s+([^>]+?)\/?>/gi, (_im, attrs) =>
          renderHtmlImgTag(attrs)
        );
      } else {
        const innerStrong = innerHtml.match(/^<(strong|b)>([\s\S]*)<\/\1>$/i);
        if (innerStrong) {
          innerHtml = `<strong>${escapeHtml(innerStrong[2].replace(/<[^>]+>/g, ''))}</strong>`;
        } else {
          innerHtml = escapeHtml(innerHtml.replace(/<[^>]+>/g, ''));
        }
      }
      return stashTag(`<a href="${escapeHtml(url)}"${ext}>${innerHtml}</a>`);
    });

    // 2. Standalone HTML <img .../>
    s = s.replace(/<img\s+([^>]+?)\/?>/gi, (_m, attrs) => stashTag(renderHtmlImgTag(attrs)));

    // 3. Safe inline HTML formatting tags
    s = s.replace(/<(strong|b)>([\s\S]*?)<\/\1>/gi, (_m, _t, inner) =>
      stashTag(`<strong>${escapeHtml(inner.replace(/<[^>]+>/g, ''))}</strong>`)
    );
    s = s.replace(/<(em|i)>([\s\S]*?)<\/\1>/gi, (_m, _t, inner) =>
      stashTag(`<em>${escapeHtml(inner.replace(/<[^>]+>/g, ''))}</em>`)
    );
    s = s.replace(/<kbd>([\s\S]*?)<\/kbd>/gi, (_m, inner) =>
      stashTag(`<kbd class="doc-kbd">${escapeHtml(inner.replace(/<[^>]+>/g, ''))}</kbd>`)
    );
    s = s.replace(/<(sub|sup)>([\s\S]*?)<\/\1>/gi, (_m, tag, inner) =>
      stashTag(
        `<${tag.toLowerCase()}>${escapeHtml(inner.replace(/<[^>]+>/g, ''))}</${tag.toLowerCase()}>`
      )
    );
    s = s.replace(/<br\s*\/?>/gi, () => stashTag('<br />'));

    // Escape remaining plain text
    s = escapeHtml(s);

    // Markdown images
    s = s.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_m, alt, rawUrl) => {
      if (/shields\.io/i.test(rawUrl)) {
        return `<img class="doc-badge" src="${escapeHtml(rawUrl.trim())}" alt="${alt}" loading="lazy" />`;
      }
      const src = rewriteUrl(rawUrl);
      if (/\.mp4$/i.test(src)) {
        return `<div class="doc-media-frame"><video class="doc-video" src="${escapeHtml(src)}" autoplay loop muted playsinline controls></video></div>`;
      }
      return `<img class="doc-img" data-zoomable="true" src="${escapeHtml(src)}" alt="${alt}" loading="lazy" />`;
    });

    // Markdown links
    s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_m, label, rawUrl) => {
      const url = rewriteUrl(rawUrl);
      const ext = /^https?:/i.test(url) ? ' target="_blank" rel="noopener noreferrer"' : '';
      return `<a href="${escapeHtml(url)}"${ext}>${label}</a>`;
    });

    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/\*([^*]+)\*/g, '<em>$1</em>');
    s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>');

    // Multi-pass placeholder restoration so nested placeholders never leak
    for (let pass = 0; pass < 4; pass += 1) {
      const prev = s;
      s = s.replace(/\u0000TAG(\d+)\u0000/g, (_m, idx) => tagHolders[Number(idx)] || '');
      s = s.replace(/\u0000CODE(\d+)\u0000/g, (_m, idx) => codeHolders[Number(idx)] || '');
      if (s === prev) break;
    }
    return s;
  }

  const lines = rawLines;
  const out = [];
  const headings = [];
  const usedSlugs = new Set();
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Skip pure wrapper lines (<div align="center">, </div>, <p>, </p>, <br />)
    if (/^<\/?(?:div|p)(?:\s[^>]*)?>$/i.test(trimmed) || /^<br\s*\/?>$/i.test(trimmed)) {
      i += 1;
      continue;
    }
    if (/^<details(?:\s[^>]*)?>$/i.test(trimmed)) {
      out.push('<details class="doc-details">');
      i += 1;
      continue;
    }
    if (/^<\/details>$/i.test(trimmed)) {
      out.push('</details>');
      i += 1;
      continue;
    }
    if (/^<summary>([\s\S]*)<\/summary>$/i.test(trimmed)) {
      const sum = trimmed.replace(/^<summary>|<\/summary>$/gi, '').replace(/<\/?strong>/gi, '');
      out.push(`<summary>${escapeHtml(sum)}</summary>`);
      i += 1;
      continue;
    }

    const fenceM = trimmed.match(/^```([\w-]*)/);
    if (fenceM) {
      const lang = fenceM[1] || 'text';
      const codeLines = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1;
      const codeRaw = codeLines.join('\n');
      out.push(
        `<div class="doc-code-wrap"><div class="doc-code-head"><span class="doc-code-lang">${escapeHtml(lang)}</span><button type="button" class="copy-code-btn" data-copy-code="true"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg><span>Copy</span></button></div><pre><code class="lang-${escapeHtml(lang)}">${highlightCode(codeRaw, lang)}</code></pre></div>`
      );
      continue;
    }

    if (/^([-*_]){3,}$/.test(trimmed)) {
      out.push('<hr />');
      i += 1;
      continue;
    }

    const hM = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (hM) {
      const rawLevel = hM[1].length;
      const level = Math.min(4, rawLevel + headingShift);
      const rawTitle = hM[2].trim();
      let slug = `${docId}-${slugify(rawTitle)}`;
      let n = 2;
      while (usedSlugs.has(slug)) slug = `${docId}-${slugify(rawTitle)}-${n++}`;
      usedSlugs.add(slug);
      const cleanTitle = rawTitle
        .replace(/[*`[\]]/g, '')
        .replace(/\([^)]*\)/g, '')
        .trim();
      if (includeHeadings && (level === 2 || level === 3)) {
        headings.push({ level, id: slug, text: cleanTitle });
      }
      const anchorBtn =
        level >= 2
          ? `<a class="h-anchor" href="#${escapeHtml(slug)}" data-copy-anchor="${escapeHtml(slug)}" aria-label="Copy link">#</a>`
          : '';
      out.push(
        `<h${level} id="${escapeHtml(slug)}">${renderInline(rawTitle)}${anchorBtn}</h${level}>`
      );
      i += 1;
      continue;
    }

    if (trimmed.startsWith('>')) {
      const qLines = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        qLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      const alertM = qLines[0]?.match(/^\[!(TIP|NOTE|IMPORTANT|WARNING|CAUTION)\]$/i);
      if (alertM) {
        const kind = alertM[1].toLowerCase();
        const body = qLines
          .slice(1)
          .map((l) => renderInline(l))
          .join('<br />');
        out.push(
          `<div class="doc-alert doc-alert-${kind}"><div class="doc-alert-tag">${alertM[1].toUpperCase()}</div><div class="doc-alert-body">${body}</div></div>`
        );
      } else {
        out.push(`<blockquote>${qLines.map((l) => renderInline(l)).join('<br />')}</blockquote>`);
      }
      continue;
    }

    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1].trim())
    ) {
      const parseRow = (r) =>
        r
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());
      const headers = parseRow(trimmed);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim() !== '') {
        rows.push(parseRow(lines[i]));
        i += 1;
      }
      const thead = `<thead><tr>${headers.map((h) => `<th>${renderInline(h)}</th>`).join('')}</tr></thead>`;
      const tbody = `<tbody>${rows
        .map((r) => `<tr>${r.map((c) => `<td>${renderInline(c)}</td>`).join('')}</tr>`)
        .join('')}</tbody>`;
      out.push(`<div class="doc-table-wrap"><table>${thead}${tbody}</table></div>`);
      continue;
    }

    if (/^[-*+]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        const indent = (lines[i].match(/^(\s*)/)?.[1] || '').length;
        const txt = lines[i].trim().replace(/^[-*+]\s+/, '');
        items.push({ nested: indent >= 2, html: renderInline(txt) });
        i += 1;
      }
      out.push(
        `<ul>${items
          .map((it) => `<li${it.nested ? ' class="li-sub"' : ''}>${it.html}</li>`)
          .join('')}</ul>`
      );
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      out.push(`<ol>${items.map((it) => `<li>${renderInline(it)}</li>`).join('')}</ol>`);
      continue;
    }

    if (/^<img\s+/i.test(trimmed)) {
      out.push(`<figure class="doc-figure">${renderInline(trimmed)}</figure>`);
      i += 1;
      continue;
    }

    const pLines = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,4}\s|```|>|[-*+]\s|\d+\.\s|<\/?(?:div|p|details)(?:\s[^>]*)?>|<summary|<br\s*\/?>|---|\*\*\*)/i.test(
        lines[i].trim()
      )
    ) {
      pLines.push(lines[i].trim());
      i += 1;
    }
    if (pLines.length > 0) {
      const joined = pLines.join(' ');
      const rendered = renderInline(joined);
      if (rendered) {
        const isBadgeLine = rendered.includes('class="doc-badge"');
        out.push(isBadgeLine ? `<p class="doc-badges-row">${rendered}</p>` : `<p>${rendered}</p>`);
      }
    } else {
      i += 1;
    }
  }

  const cjkCount = (markdown.match(/[\u4e00-\u9fff]/g) || []).length;
  const wordCount = (markdown.replace(/[\u4e00-\u9fff]/g, ' ').match(/[A-Za-z0-9_]+/g) || [])
    .length;
  const readMinutes = Math.max(1, Math.round(cjkCount / 380 + wordCount / 220));

  return { html: out.join('\n'), headings, readMinutes };
}

// ── Copy Official Brand SVG Icons from @lobehub/icons-static-svg + apps/web ──
export function copyBrandIcons(rootDir, assetsOut) {
  const brandsDir = path.join(assetsOut, 'brands');
  fs.mkdirSync(brandsDir, { recursive: true });

  const req = createRequire(import.meta.url);
  let lobeIconsDir = null;
  try {
    const pkgPath = req.resolve('@lobehub/icons-static-svg/package.json', {
      paths: [path.join(rootDir, 'apps', 'web'), rootDir]
    });
    lobeIconsDir = path.join(path.dirname(pkgPath), 'icons');
  } catch {
    lobeIconsDir = null;
  }

  const iconMap = {
    antigravity: 'antigravity-color.svg',
    claude: 'claude-color.svg',
    codex: 'openai.svg',
    qwen: 'qwen-color.svg',
    grok: 'grok.svg',
    gemini: 'gemini-color.svg',
    dsh: 'deepseek-color.svg',
    codebuddy: 'codebuddy-color.svg',
    workbuddy: 'workbuddy-color.svg',
    kimi: 'kimi-color.svg',
    opencode: 'opencode.svg',
    pi: 'pi.svg'
  };

  let count = 0;
  if (lobeIconsDir && fs.existsSync(lobeIconsDir)) {
    for (const [id, srcName] of Object.entries(iconMap)) {
      const src = path.join(lobeIconsDir, srcName);
      if (fs.existsSync(src)) {
        fs.copyFileSync(src, path.join(brandsDir, `${id}.svg`));
        count += 1;
      }
    }
  }

  const ompSrc = path.join(rootDir, 'apps', 'web', 'src', 'assets', 'omp-color.svg');
  if (fs.existsSync(ompSrc)) {
    fs.copyFileSync(ompSrc, path.join(brandsDir, 'omp.svg'));
    count += 1;
  }

  // Crisp vector badge for Custom ACP (Zero-Config)
  const customAcpSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
  <rect x="2" y="2" width="20" height="20" rx="6" fill="#F8EFE5" stroke="#9A5B25" stroke-width="1.6"/>
  <path d="M5.5 12h2.8l1.8-4.4 3.4 8.8 1.9-4.4h3.1" stroke="#9A5B25" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;
  fs.writeFileSync(path.join(brandsDir, 'custom-acp.svg'), customAcpSvg, 'utf8');
  count += 1;

  return count;
}

// ── Fetch Full Historical Release Notes (GitHub Releases + local fallback) ──
export async function fetchReleaseHistory(rootDir, appVersion) {
  const localNotesPath = path.join(rootDir, 'docs', 'RELEASE_NOTES.md');
  const localNotes = fs.existsSync(localNotesPath) ? fs.readFileSync(localNotesPath, 'utf8') : '';
  const releases = [];

  try {
    const headers = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'Phasor-Website-Builder/1.0'
    };
    const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
    if (token) headers.Authorization = `Bearer ${token}`;

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12000);
    const res = await fetch(`${GITHUB_API_RELEASES}?per_page=30`, {
      headers,
      signal: ctrl.signal
    });
    clearTimeout(timer);

    if (res.ok) {
      const items = await res.json();
      if (Array.isArray(items)) {
        for (const r of items) {
          if (r.draft) continue;
          const tag = String(r.tag_name || '').trim();
          if (!tag) continue;
          releases.push({
            tag,
            name: String(r.name || tag).trim(),
            date: String(r.published_at || r.created_at || '').slice(0, 10),
            url: String(r.html_url || `${GITHUB_REPO}/releases/tag/${tag}`),
            body: String(r.body || '').trim(),
            prerelease: Boolean(r.prerelease),
            assets: Array.isArray(r.assets)
              ? r.assets.map((a) => ({
                  name: String(a.name || ''),
                  size: Number(a.size || 0),
                  url: String(a.browser_download_url || '')
                }))
              : []
          });
        }
      }
    }
  } catch (err) {
    console.warn(
      `[build-website] GitHub Releases fetch skipped (${err?.message || err}); using local archive.`
    );
  }

  // Ensure local package.json version (e.g. pre-tag build) is represented if not yet published
  const currentTag = `v${appVersion}`;
  if (localNotes && !releases.some((r) => r.tag === currentTag)) {
    releases.unshift({
      tag: currentTag,
      name: `Phasor ${currentTag}`,
      date: new Date().toISOString().slice(0, 10),
      url: `${GITHUB_REPO}/releases/tag/${currentTag}`,
      body: localNotes.trim(),
      prerelease: false
    });
  }

  // Offline fallback: supplement from docs/altstore-source.json if GitHub API wasn't reachable
  if (releases.length <= 1) {
    const altPath = path.join(rootDir, 'docs', 'altstore-source.json');
    if (fs.existsSync(altPath)) {
      try {
        const alt = JSON.parse(fs.readFileSync(altPath, 'utf8'));
        const versions = alt?.apps?.[0]?.versions || [];
        for (const v of versions) {
          const tag = `v${v.version}`;
          if (releases.some((r) => r.tag === tag)) continue;
          releases.push({
            tag,
            name: `Phasor ${tag}`,
            date: String(v.date || ''),
            url: `${GITHUB_REPO}/releases/tag/${tag}`,
            body: String(v.localizedDescription || ''),
            prerelease: false
          });
        }
      } catch {
        // ignore parse fallback
      }
    }
  }

  return releases;
}

export function resolveDirectDownloads(releases, appVersion) {
  const latestWithAssets =
    releases.find((r) => Array.isArray(r.assets) && r.assets.length > 0) || null;
  const tag = latestWithAssets?.tag || `v${appVersion}`;
  const ver = tag.replace(/^v/i, '') || appVersion;
  const base = `${GITHUB_REPO}/releases/download/${tag}`;
  const assets = latestWithAssets?.assets || [];

  const pick = (matcher, fallbackName) => {
    const hit = assets.find((a) => a.url && matcher(a.name));
    if (hit) {
      return {
        name: hit.name,
        url: hit.url,
        sizeMb: hit.size > 0 ? `${(hit.size / (1024 * 1024)).toFixed(1)} MB` : ''
      };
    }
    return {
      name: fallbackName,
      url: `${base}/${fallbackName}`,
      sizeMb: ''
    };
  };

  return {
    tag,
    winExe: pick(
      (n) => /win.*setup\.exe$/i.test(n) || /\.exe$/i.test(n),
      `Phasor-${ver}-win-x64-setup.exe`
    ),
    macArm64: pick((n) => /mac.*arm64\.dmg$/i.test(n), `Phasor-${ver}-mac-arm64.dmg`),
    macX64: pick((n) => /mac.*x64\.dmg$/i.test(n), `Phasor-${ver}-mac-x64.dmg`),
    linuxAppImage: pick((n) => /\.AppImage$/i.test(n), `Phasor-${ver}-linux-x86_64.AppImage`),
    linuxDeb: pick((n) => /\.deb$/i.test(n), `Phasor-${ver}-linux-amd64.deb`),
    androidApk: pick((n) => /\.apk$/i.test(n), `Phasor-${ver}-android.apk`),
    iosIpa: pick((n) => /\.ipa$/i.test(n), `Phasor-${ver}-ios-unsigned.ipa`)
  };
}

export function copyCuratedAssets(rootDir, outDir, assetsOut) {
  const iconPng = path.join(rootDir, 'apps', 'desktop', 'assets', 'icon.png');
  const iconSvg = path.join(rootDir, 'apps', 'desktop', 'assets', 'icon.svg');
  if (fs.existsSync(iconPng)) fs.copyFileSync(iconPng, path.join(assetsOut, 'icon.png'));
  if (fs.existsSync(iconSvg)) fs.copyFileSync(iconSvg, path.join(assetsOut, 'icon.svg'));

  const altStoreSrc = path.join(rootDir, 'docs', 'altstore-source.json');
  if (fs.existsSync(altStoreSrc)) {
    fs.copyFileSync(altStoreSrc, path.join(outDir, 'altstore-source.json'));
  }

  const assetsSrcDir = path.join(rootDir, 'docs', 'assets');
  const wantedFiles = [
    'phasor-hero-desktop-mobile.png',
    'phasor-hero-banner.jpg',
    'screenshot-agent-group-chat-showcase-zh.png',
    'screenshot-agent-group-chat-showcase-en.png',
    'screenshot-agent-group-chat.png',
    'screenshot-agent-hub-showcase-zh.png',
    'screenshot-agent-hub-showcase-en.png',
    'screenshot-agent-hub.png',
    'screenshot-delegation-drawer.png',
    'screenshot-remote-mobile.png',
    'screenshot-workbench-preview.png',
    'screenshot-canvas-view.png',
    'screenshot-board-view.png',
    'screenshot-process-tree.png',
    'screenshot-settings-hub-icons.png',
    'screenshot-settings-engines.png',
    'screenshot-settings-usage.png',
    'qq-group-qr.jpg',
    'phasor-v5-promo-16x9.mp4',
    'phasor-group-chat-walkthrough.mp4',
    'phasor-walkthrough.mp4',
    'phasor-subtopic-walkthrough.mp4'
  ];

  let copied = 0;
  for (const name of wantedFiles) {
    const src = path.join(assetsSrcDir, name);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(assetsOut, name));
      copied += 1;
    }
  }
  const brandCount = copyBrandIcons(rootDir, assetsOut);
  return { mediaCount: copied, brandCount };
}
