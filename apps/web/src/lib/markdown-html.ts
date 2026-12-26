const ALLOWED_GFM_TAGS = new Set([
  'p',
  'a',
  'img',
  'picture',
  'source',
  'figure',
  'figcaption',
  'span',
  'strong',
  'b',
  'em',
  'i',
  'del',
  's',
  'code',
  'pre',
  'br',
  'hr',
  'sub',
  'sup',
  'kbd',
  'details',
  'summary',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
  'ul',
  'ol',
  'li',
  'blockquote',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'center',
  'div'
]);

const ALLOWED_GFM_ATTRS = new Set([
  'href',
  'src',
  'srcset',
  'media',
  'type',
  'alt',
  'title',
  'width',
  'height',
  'align',
  'colspan',
  'rowspan',
  'open',
  'class',
  'target',
  'rel'
]);

const VOID_TAGS = new Set(['img', 'source', 'br', 'hr']);

function decodeEntitiesForSchemeCheck(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex) => {
      const n = Number.parseInt(hex, 16);
      return Number.isFinite(n) && n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
    })
    .replace(/&#(\d+);?/g, (_, dec) => {
      const n = Number.parseInt(dec, 10);
      return Number.isFinite(n) && n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
    })
    .replace(/[\u0000-\u0020]+/g, '')
    .toLowerCase();
}

function isSafeDataImageUrl(url: string): boolean {
  return /^data:image\/(?:png|jpeg|jpg|gif|webp);base64,[a-z0-9+/=\s]+$/i.test(url.trim());
}

function isSafeUrl(url: string, allowDataImage: boolean): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  const normalized = decodeEntitiesForSchemeCheck(trimmed);
  if (
    normalized.startsWith('javascript:') ||
    normalized.startsWith('vbscript:') ||
    normalized.startsWith('file:')
  ) {
    return false;
  }
  if (normalized.startsWith('data:')) {
    return allowDataImage && isSafeDataImageUrl(trimmed);
  }
  return true;
}

function isExternalOrDataUrl(url: string): boolean {
  return /^(?:https?:|data:|mailto:|tel:|#)/i.test(url.trim());
}

export function resolveMarkdownHtmlUrl(
  rawUrl: string,
  taskId?: string | null,
  resolveMediaUrl?: (raw: string, taskId?: string | null) => string
): string {
  const trimmed = rawUrl.trim();
  if (!trimmed || isExternalOrDataUrl(trimmed)) return trimmed;
  if (resolveMediaUrl) return resolveMediaUrl(trimmed, taskId);
  const clean = trimmed.replace(/^\.\//, '');
  return taskId
    ? `/api/tasks/${encodeURIComponent(taskId)}/raw-file?path=${encodeURIComponent(clean)}`
    : `/api/media/file?path=${encodeURIComponent(clean)}`;
}

function escapeAttr(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeText(val: string): string {
  return val.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function sanitizeDomNode(
  node: Node,
  taskId?: string | null,
  resolveMediaUrl?: (raw: string, taskId?: string | null) => string
): string {
  if (node.nodeType === 3) {
    return escapeText(node.textContent ?? '');
  }
  if (node.nodeType !== 1) return '';

  const el = node as Element;
  const tag = el.tagName.toLowerCase();
  if (!ALLOWED_GFM_TAGS.has(tag)) {
    // Strip executable/embedded elements along with their inner content
    if (
      tag === 'script' ||
      tag === 'style' ||
      tag === 'iframe' ||
      tag === 'object' ||
      tag === 'embed' ||
      tag === 'svg' ||
      tag === 'math' ||
      tag === 'noscript' ||
      tag === 'template'
    ) {
      return '';
    }
    let inner = '';
    el.childNodes.forEach((child) => {
      inner += sanitizeDomNode(child, taskId, resolveMediaUrl);
    });
    return inner;
  }

  const attrs: string[] = [];
  let hasClass = false;
  let hasTarget = false;
  let hasRel = false;

  for (const attr of Array.from(el.attributes)) {
    const name = attr.name.toLowerCase();
    if (name.startsWith('on') || !ALLOWED_GFM_ATTRS.has(name)) continue;
    let val = attr.value;

    if (name === 'src' && (tag === 'img' || tag === 'source')) {
      if (!isSafeUrl(val, tag === 'img')) continue;
      val = resolveMarkdownHtmlUrl(val, taskId, resolveMediaUrl);
    } else if (name === 'href' && tag === 'a') {
      if (!isSafeUrl(val, false)) {
        val = '#';
      } else if (/^https?:\/\//i.test(val.trim())) {
        hasTarget = true;
        hasRel = true;
      } else if (val.trim() && !val.trim().startsWith('#') && !/^mailto:/i.test(val.trim())) {
        val = resolveMarkdownHtmlUrl(val, taskId, resolveMediaUrl);
        hasTarget = true;
        hasRel = true;
      }
    } else if (name === 'srcset' && (tag === 'img' || tag === 'source')) {
      if (!isSafeUrl(val, false)) continue;
    } else if (name === 'class') {
      hasClass = true;
    } else if (name === 'target' || name === 'rel') {
      continue;
    }

    attrs.push(`${name}="${escapeAttr(val)}"`);
  }

  if (tag === 'img' && !hasClass) {
    attrs.push('class="inline-block max-w-full rounded-md align-middle"');
  }
  if (tag === 'a') {
    if (hasTarget) attrs.push('target="_blank"');
    if (hasRel) attrs.push('rel="noreferrer noopener"');
    if (!hasClass) {
      attrs.push(
        'class="text-sky-600 underline decoration-sky-300 underline-offset-2 hover:text-sky-700"'
      );
    }
  }

  const attrStr = attrs.length > 0 ? ` ${attrs.join(' ')}` : '';
  if (VOID_TAGS.has(tag)) {
    return `<${tag}${attrStr} />`;
  }

  let childrenHtml = '';
  el.childNodes.forEach((child) => {
    childrenHtml += sanitizeDomNode(child, taskId, resolveMediaUrl);
  });
  return `<${tag}${attrStr}>${childrenHtml}</${tag}>`;
}

function sanitizeGfmHtmlFallback(
  rawHtml: string,
  taskId?: string | null,
  resolveMediaUrl?: (raw: string, taskId?: string | null) => string
): string {
  let html = rawHtml.replace(/<!--[\s\S]*?-->/g, '');
  // Loop to fixpoint so nested reconstructed tags like <ifr<iframe>ame> cannot survive
  let prev = '';
  for (let i = 0; i < 6 && html !== prev; i += 1) {
    prev = html;
    html = html
      .replace(
        /<(script|style|iframe|object|embed|svg|math|video|audio|form|input|button|textarea|select|meta|link|base|animate|set)\b[^>]*>[\s\S]*?<\/\1>/gi,
        ''
      )
      .replace(
        /<\/?(?:script|style|iframe|object|embed|svg|math|video|audio|form|input|button|textarea|select|meta|link|base|animate|set)\b[^>]*\/?>/gi,
        ''
      );
  }

  // Strip every tag not in ALLOWED_GFM_TAGS and rebuild safe attributes strictly
  html = html.replace(
    /<(\/?)([a-zA-Z0-9-]+)([^>]*)>/g,
    (_full, closing: string, rawTag: string, rawAttrs: string) => {
      const tag = rawTag.toLowerCase();
      if (!ALLOWED_GFM_TAGS.has(tag)) return '';
      if (closing) return VOID_TAGS.has(tag) ? '' : `</${tag}>`;

      const attrs: string[] = [];
      let hasClass = false;
      let openInNewTab = false;
      const attrRe = /([a-zA-Z0-9:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`/]+)))?/g;
      for (const m of rawAttrs.matchAll(attrRe)) {
        const name = m[1].toLowerCase();
        if (name.startsWith('on') || !ALLOWED_GFM_ATTRS.has(name)) continue;
        let val = m[2] ?? m[3] ?? m[4] ?? '';
        if (name === 'src' && (tag === 'img' || tag === 'source')) {
          if (!isSafeUrl(val, tag === 'img')) continue;
          val = resolveMarkdownHtmlUrl(val, taskId, resolveMediaUrl);
        } else if (name === 'href' && tag === 'a') {
          if (!isSafeUrl(val, false)) {
            val = '#';
          } else if (/^https?:\/\//i.test(val.trim())) {
            openInNewTab = true;
          } else if (val.trim() && !val.trim().startsWith('#') && !/^mailto:/i.test(val.trim())) {
            val = resolveMarkdownHtmlUrl(val, taskId, resolveMediaUrl);
            openInNewTab = true;
          }
        } else if (name === 'srcset' && (tag === 'img' || tag === 'source')) {
          if (!isSafeUrl(val, false)) continue;
        } else if (name === 'class') {
          hasClass = true;
        } else if (name === 'target' || name === 'rel') {
          continue;
        }
        attrs.push(`${name}="${escapeAttr(val)}"`);
      }

      if (tag === 'img' && !hasClass) {
        attrs.push('class="inline-block max-w-full rounded-md align-middle"');
      }
      if (tag === 'a') {
        if (openInNewTab) {
          attrs.push('target="_blank"', 'rel="noreferrer noopener"');
        }
        if (!hasClass) {
          attrs.push(
            'class="text-sky-600 underline decoration-sky-300 underline-offset-2 hover:text-sky-700"'
          );
        }
      }
      const attrStr = attrs.length > 0 ? ` ${attrs.join(' ')}` : '';
      return VOID_TAGS.has(tag) ? `<${tag}${attrStr} />` : `<${tag}${attrStr}>`;
    }
  );

  return html.trim();
}

/**
 * Sanitizes a small GFM inline/block HTML snippet (such as README badge rows, <img/>,
 * <p>, <a>, <strong>, <em>, <code>, <sub>, <sup>, <br>, <summary>) for safe rendering
 * inside MarkdownView using a strict allowlist.
 */
export function sanitizeGfmHtmlSnippet(
  rawHtml: string,
  taskId?: string | null,
  resolveMediaUrl?: (raw: string, taskId?: string | null) => string
): string {
  if (typeof DOMParser !== 'undefined') {
    try {
      const doc = new DOMParser().parseFromString(rawHtml, 'text/html');
      let out = '';
      doc.body.childNodes.forEach((child) => {
        out += sanitizeDomNode(child, taskId, resolveMediaUrl);
      });
      return out.trim();
    } catch {
      // Fall through to allowlist fallback
    }
  }
  return sanitizeGfmHtmlFallback(rawHtml, taskId, resolveMediaUrl);
}

/**
 * Returns true if a trimmed line looks like an HTML tag opening/self-closing block
 * commonly used in GitHub READMEs (e.g. <img .../>, <p>, <a ...>, <table>, <details>, <h1-6>).
 */
export function isGfmHtmlBlockStart(trimmedLine: string): boolean {
  return /^<(?:img|p|a|picture|source|figure|figcaption|table|thead|tbody|tr|td|th|details|summary|h[1-6]|center|blockquote|ul|ol|li|pre|hr|br|strong|em|b|i|code|span|kbd|sup|sub)\b/i.test(
    trimmedLine
  );
}
