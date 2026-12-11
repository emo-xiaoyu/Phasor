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

/**
 * Sanitizes a small GFM inline/block HTML snippet (such as README badge rows, <img/>,
 * <p>, <a>, <strong>, <em>, <code>, <sub>, <sup>, <br>, <summary>) for safe rendering
 * inside MarkdownView. Strips scripts, styles, iframes, event handlers, and javascript: URIs,
 * and resolves relative local image paths via the daemon raw-file route.
 */
export function sanitizeGfmHtmlSnippet(
  rawHtml: string,
  taskId?: string | null,
  resolveMediaUrl?: (raw: string, taskId?: string | null) => string
): string {
  let html = rawHtml
    // Strip dangerous executable/embed tags completely (including inner text)
    .replace(/<(script|style|iframe|object|embed|form|input|button|textarea|select|meta|link|base)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|style|iframe|object|embed|form|input|button|textarea|select|meta|link|base)\b[^>]*\/?>/gi, '')
    // Strip HTML comments
    .replace(/<!--[\s\S]*?-->/g, '')
    // Strip inline event handlers (onclick=..., onerror=..., etc.)
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    // Neutralize javascript: / vbscript: URIs in href/src
    .replace(/\b(href|src)\s*=\s*(["'])\s*(?:javascript|vbscript):[^"']*\2/gi, '$1="#"');

  // Rewrite <img ... src="..."> relative local paths & ensure clean inline styling
  html = html.replace(/<img\b([^>]*)>/gi, (_full, attrs: string) => {
    const rewrittenAttrs = attrs.replace(
      /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)')/i,
      (_m, dq: string | undefined, sq: string | undefined) => {
        const val = dq ?? sq ?? '';
        const resolved = resolveMarkdownHtmlUrl(val, taskId, resolveMediaUrl);
        return `src="${resolved.replace(/"/g, '&quot;')}"`;
      }
    );
    const hasStyle = /\bclass\s*=/i.test(rewrittenAttrs);
    const cls = hasStyle ? '' : ' class="inline-block max-w-full rounded-md align-middle"';
    return `<img${rewrittenAttrs}${cls} />`;
  });

  // Ensure external <a href="http..."> opens safely in a new tab with clean styling
  html = html.replace(/<a\b([^>]*)>/gi, (_full, attrs: string) => {
    let nextAttrs = attrs;
    const hrefMatch = nextAttrs.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    const href = (hrefMatch?.[1] ?? hrefMatch?.[2] ?? '').trim();
    if (/^https?:\/\//i.test(href)) {
      if (!/\btarget\s*=/i.test(nextAttrs)) nextAttrs += ' target="_blank"';
      if (!/\brel\s*=/i.test(nextAttrs)) nextAttrs += ' rel="noreferrer noopener"';
    } else if (href && !href.startsWith('#') && !/^mailto:/i.test(href)) {
      const resolved = resolveMarkdownHtmlUrl(href, taskId, resolveMediaUrl);
      nextAttrs = nextAttrs.replace(
        /\bhref\s*=\s*(?:"[^"]*"|'[^']*')/i,
        `href="${resolved.replace(/"/g, '&quot;')}" target="_blank" rel="noreferrer noopener"`
      );
    }
    if (!/\bclass\s*=/i.test(nextAttrs)) {
      nextAttrs += ' class="text-sky-600 underline decoration-sky-300 underline-offset-2 hover:text-sky-700"';
    }
    return `<a${nextAttrs}>`;
  });

  return html.trim();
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
