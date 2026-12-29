import { Check, Copy, ExternalLink, Loader2 } from 'lucide-react';
import { Fragment, lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { buildRawMediaUrl } from '../api';
import { useI18n } from '../i18n';
import {
  type CompiledMentionMatcher,
  compileAgentMentionMatcher,
  matchExactInlineAgentMention,
  renderAgentMentionChip,
  renderTextWithAgentMentionIcons
} from '../lib/agent-mention-render';
import { isLikelyCodeFileRef, parseFileReference } from '../lib/file-ref';
import { isGfmHtmlBlockStart, sanitizeGfmHtmlSnippet } from '../lib/markdown-html';
import {
  classifyMediaUrlKind,
  extractInlineDocumentRefs,
  isInlineDocumentKind,
  shouldAutoPreviewHtmlBlock
} from '../lib/previewUtils';
import { useHighlightedCode } from '../lib/syntaxHighlight';
import { usePhasorStore } from '../store';
import { LatentMatrixLoader, LatentRevealShock } from './LatentMatrixLoader';

const LazyCsvTablePreview = lazy(() =>
  import('./RichMediaBlocks').then((m) => ({ default: m.CsvTablePreview }))
);
const LazyHtmlWidgetPreviewBlock = lazy(() =>
  import('./RichMediaBlocks').then((m) => ({ default: m.HtmlWidgetPreviewBlock }))
);
const LazyInlineAudioCard = lazy(() =>
  import('./RichMediaBlocks').then((m) => ({ default: m.InlineAudioCard }))
);
const LazyInlineDocumentPreviewCard = lazy(() =>
  import('./RichMediaBlocks').then((m) => ({ default: m.InlineDocumentPreviewCard }))
);
const LazyInlineImageCard = lazy(() =>
  import('./RichMediaBlocks').then((m) => ({ default: m.InlineImageCard }))
);
const LazyInlineVideoCard = lazy(() =>
  import('./RichMediaBlocks').then((m) => ({ default: m.InlineVideoCard }))
);
const LazyMathFormula = lazy(() =>
  import('./RichMediaBlocks').then((m) => ({ default: m.MathFormula }))
);
const LazyMermaidDiagramBlock = lazy(() =>
  import('./RichMediaBlocks').then((m) => ({ default: m.MermaidDiagramBlock }))
);
const LazySvgPreviewBlock = lazy(() =>
  import('./RichMediaBlocks').then((m) => ({ default: m.SvgPreviewBlock }))
);

const LazyJsxWidgetPreview = lazy(() =>
  import('./previews/JsxWidgetPreview').then((m) => ({ default: m.JsxWidgetPreview }))
);
const LazyStructuredDataPreview = lazy(() =>
  import('./previews/StructuredDataPreview').then((m) => ({ default: m.StructuredDataPreview }))
);

function CodeBlock({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false);
  const highlightedLines = useHighlightedCode(code, lang);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Ignore clipboard errors
    }
  };

  return (
    <div className="my-2.5 overflow-hidden rounded-xl border border-slate-200/90 bg-slate-50/90">
      <div className="flex items-center justify-between border-b border-slate-200/70 bg-slate-100/70 px-3 py-1.5 text-[11px] text-slate-500">
        <span className="font-mono font-medium uppercase">{lang || 'code'}</span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-500 transition hover:bg-white hover:text-slate-800"
        >
          {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-[12px] leading-relaxed text-slate-800">
        <code>
          {highlightedLines
            ? highlightedLines.map((lineTokens, li) => (
                <span key={li} className="block">
                  {lineTokens.length > 0
                    ? lineTokens.map((tok, ti) => (
                        <span
                          key={ti}
                          style={{
                            color: tok.color,
                            fontStyle: tok.fontStyle && tok.fontStyle & 1 ? 'italic' : undefined,
                            fontWeight: tok.fontStyle && tok.fontStyle & 2 ? 600 : undefined
                          }}
                        >
                          {tok.content}
                        </span>
                      ))
                    : ' '}
                </span>
              ))
            : code}
        </code>
      </pre>
    </div>
  );
}

function cleanFileTooltip(href: string): string {
  let out = href.replace(/^file:\/\/\/?/i, '');
  try {
    out = decodeURIComponent(out);
  } catch {
    // Keep raw string if URI decoding fails
  }
  if (/^\/[a-zA-Z]:/.test(out)) {
    out = out.slice(1);
  }
  return out;
}

interface InlineRenderCtx {
  onOpenFile?: (filePath: string) => void;
  taskId?: string | null;
  workspaceFiles?: string[];
  mediaCacheVersion?: string;
  isZh?: boolean;
  mentionMatcher?: CompiledMentionMatcher | null;
  onClickMention?: (handle: string) => void;
}

function renderInlineSegment(
  text: string,
  ctx: InlineRenderCtx,
  keyPrefix = 'seg'
): React.ReactNode[] {
  const { onOpenFile, taskId, isZh = true, mentionMatcher, onClickMention } = ctx;
  const tokens: React.ReactNode[] = [];
  const pattern =
    /(`[^`]+`|\*\*[^*]+\*\*|(?<!\*)\*(?!\s)[^*\n]+?(?<!\s)\*(?!\*)|!\[([^\]]*)\]\(([^)\s]+)\)|\[([^\]]+)\]\(([^)\s]+)\)|(?<![\\$\w])\$(?!\s)([^$\n]+?)(?<!\s)\$(?!\d))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  let lastFileBasePath: string | null = null;

  const pushPlainText = (plain: string) => {
    if (!plain) return;
    if (!mentionMatcher) {
      tokens.push(plain);
      return;
    }
    const parts = renderTextWithAgentMentionIcons(
      plain,
      mentionMatcher,
      `${keyPrefix}-p-${key++}`,
      onClickMention
    );
    tokens.push(...parts);
  };

  const pushPlainTextWithLineRefs = (plain: string) => {
    if (!plain) return;
    if (!onOpenFile || !lastFileBasePath) {
      pushPlainText(plain);
      return;
    }
    const lineRefRe = /#L(\d+)(?:-L?(\d+))?/g;
    let cursor = 0;
    for (const lm of plain.matchAll(lineRefRe)) {
      const lmIdx = lm.index ?? 0;
      if (lmIdx > cursor) {
        pushPlainText(plain.slice(cursor, lmIdx));
      }
      const lineTok = lm[0];
      const targetHref = `${lastFileBasePath}${lineTok}`;
      tokens.push(
        <button
          key={`${keyPrefix}-lref-${key++}`}
          type="button"
          title={cleanFileTooltip(targetHref)}
          onClick={() => onOpenFile(targetHref)}
          className="cursor-pointer align-baseline font-mono text-[12px] text-sky-600 underline decoration-sky-400/70 underline-offset-[3px] transition-colors hover:text-sky-700 hover:decoration-sky-600"
        >
          {lineTok}
        </button>
      );
      cursor = lmIdx + lineTok.length;
    }
    if (cursor < plain.length) {
      pushPlainText(plain.slice(cursor));
    }
  };

  match = pattern.exec(text);
  while (match !== null) {
    if (match.index > lastIndex) {
      pushPlainTextWithLineRefs(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('`') && token.endsWith('`')) {
      const inner = token.slice(1, -1);
      const exactMention = matchExactInlineAgentMention(inner, mentionMatcher);
      if (exactMention) {
        tokens.push(
          renderAgentMentionChip(exactMention, `${keyPrefix}-cm-${key++}`, onClickMention)
        );
      } else if (onOpenFile && /^#L\d+(?:-L?\d+)?$/i.test(inner) && lastFileBasePath) {
        const targetHref = `${lastFileBasePath}${inner}`;
        tokens.push(
          <button
            key={`${keyPrefix}-${key++}`}
            type="button"
            title={cleanFileTooltip(targetHref)}
            onClick={() => onOpenFile(targetHref)}
            className="cursor-pointer align-baseline font-mono text-[12px] text-sky-600 underline decoration-sky-400/70 underline-offset-[3px] transition-colors hover:text-sky-700 hover:decoration-sky-600"
          >
            {inner}
          </button>
        );
      } else if (onOpenFile && isLikelyCodeFileRef(inner)) {
        const parsed = parseFileReference(inner);
        if (parsed.path) lastFileBasePath = parsed.path;
        tokens.push(
          <button
            key={`${keyPrefix}-${key++}`}
            type="button"
            title={cleanFileTooltip(inner)}
            onClick={() => onOpenFile(inner)}
            className="cursor-pointer align-baseline text-left font-normal text-sky-600 underline decoration-sky-400/70 underline-offset-[3px] transition-colors hover:text-sky-700 hover:decoration-sky-600"
          >
            {inner}
          </button>
        );
      } else {
        tokens.push(
          <code
            key={`${keyPrefix}-${key++}`}
            className="rounded-md border border-slate-200/80 bg-slate-100/90 px-1.5 py-0.5 font-mono text-[12px] text-slate-800"
          >
            {inner}
          </code>
        );
      }
    } else if (token.startsWith('**') && token.endsWith('**')) {
      const innerBold = token.slice(2, -2);
      tokens.push(
        <strong key={`${keyPrefix}-${key++}`} className="font-semibold text-slate-900">
          {mentionMatcher
            ? renderTextWithAgentMentionIcons(
                innerBold,
                mentionMatcher,
                `${keyPrefix}-b-${key++}`,
                onClickMention
              )
            : innerBold}
        </strong>
      );
    } else if (token.startsWith('*') && token.endsWith('*') && token.length >= 3) {
      tokens.push(
        <em key={`${keyPrefix}-${key++}`} className="italic text-slate-700">
          {token.slice(1, -1)}
        </em>
      );
    } else if (token.startsWith('![') && match[2] !== undefined && match[3] !== undefined) {
      const alt = match[2];
      const rawHref = match[3].trim();
      const isRemoteOrData = /^(https?:\/\/|data:|blob:)/i.test(rawHref);
      const normalizedHref = isRemoteOrData ? rawHref : rawHref.replace(/\\/g, '/');
      const resolvedHref = isRemoteOrData
        ? normalizedHref
        : parseFileReference(normalizedHref, { workspaceFiles: ctx.workspaceFiles }).path ||
          normalizedHref;
      const mediaSrc = buildRawMediaUrl(resolvedHref, taskId, ctx.mediaCacheVersion);
      const mediaKind = classifyMediaUrlKind(resolvedHref);
      if (mediaKind === 'video') {
        tokens.push(
          <Suspense key={`${keyPrefix}-vid-${key++}`} fallback={null}>
            <LazyInlineVideoCard
              src={mediaSrc}
              label={alt || resolvedHref.split(/[/\\]/).pop()}
              isZh={isZh}
            />
          </Suspense>
        );
      } else if (mediaKind === 'audio') {
        tokens.push(
          <Suspense key={`${keyPrefix}-aud-${key++}`} fallback={null}>
            <LazyInlineAudioCard
              src={mediaSrc}
              label={alt || resolvedHref.split(/[/\\]/).pop()}
              isZh={isZh}
            />
          </Suspense>
        );
      } else if (isInlineDocumentKind(mediaKind)) {
        tokens.push(
          <Suspense
            key={`${keyPrefix}-doc-${key++}`}
            fallback={
              mediaKind === 'excel' || mediaKind === 'csv' ? (
                <LatentMatrixLoader kind="excel" framed isZh={isZh} heightClass="h-[190px]" />
              ) : mediaKind === 'html' ? (
                <LatentMatrixLoader kind="html" framed isZh={isZh} heightClass="h-[200px]" />
              ) : null
            }
          >
            <LazyInlineDocumentPreviewCard
              src={mediaSrc}
              kind={mediaKind}
              label={alt}
              rawPath={resolvedHref}
              onOpenFile={onOpenFile}
              isZh={isZh}
            />
          </Suspense>
        );
      } else {
        tokens.push(
          <Suspense
            key={`${keyPrefix}-img-${key++}`}
            fallback={<LatentMatrixLoader kind="image" framed isZh={isZh} heightClass="h-[200px]" />}
          >
            <LazyInlineImageCard
              src={mediaSrc}
              alt={alt}
              rawPath={resolvedHref}
              onOpenFile={onOpenFile}
              isZh={isZh}
            />
          </Suspense>
        );
      }
    } else if (match[4] !== undefined && match[5] !== undefined) {
      const label = match[4];
      const href = match[5];
      if (/^https?:\/\//i.test(href)) {
        tokens.push(
          <a
            key={`${keyPrefix}-${key++}`}
            href={href}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-0.5 text-sky-600 underline decoration-sky-300 underline-offset-2 hover:text-sky-800"
          >
            <span>{label}</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        );
      } else {
        const tip = cleanFileTooltip(href);
        const parsedHref = parseFileReference(href);
        if (parsedHref.path) {
          lastFileBasePath = href.replace(/#L\d+(?:-L?\d+)?$/i, '');
        }
        const lineTag =
          parsedHref.lineStart !== null && !/#L\d+|:\d+/.test(label)
            ? parsedHref.lineEnd && parsedHref.lineEnd !== parsedHref.lineStart
              ? `:${parsedHref.lineStart}-${parsedHref.lineEnd}`
              : `:${parsedHref.lineStart}`
            : null;
        tokens.push(
          <button
            key={`${keyPrefix}-${key++}`}
            type="button"
            title={tip}
            onClick={() => onOpenFile?.(href)}
            className="cursor-pointer align-baseline text-left font-normal text-sky-600 underline decoration-sky-400/70 underline-offset-[3px] transition-colors hover:text-sky-700 hover:decoration-sky-600"
          >
            <span>{label}</span>
            {lineTag && <span className="text-sky-500/85">{lineTag}</span>}
          </button>
        );
      }
    } else if (match[6] !== undefined) {
      const mathExpr = match[6].trim();
      // Skip plain numbers like "$100" so currency prose is never misread as LaTeX
      if (/^\d+(?:[.,]\d+)?$/.test(mathExpr)) {
        tokens.push(token);
      } else {
        tokens.push(
          <Suspense
            key={`${keyPrefix}-math-${key++}`}
            fallback={<code className="font-mono text-[12px] text-slate-600">{mathExpr}</code>}
          >
            <LazyMathFormula expr={mathExpr} />
          </Suspense>
        );
      }
    }
    lastIndex = pattern.lastIndex;
    match = pattern.exec(text);
  }

  if (lastIndex < text.length) {
    pushPlainTextWithLineRefs(text.slice(lastIndex));
  }
  return tokens;
}

function renderInline(text: string, ctx: InlineRenderCtx): React.ReactNode[] {
  const parts = text.split(/<br\s*\/?>/gi);
  if (parts.length === 1) {
    return renderInlineSegment(text, ctx, 's0');
  }
  const out: React.ReactNode[] = [];
  parts.forEach((part, idx) => {
    if (idx > 0) {
      out.push(<br key={`br-${idx}`} />);
    }
    out.push(...renderInlineSegment(part, ctx, `s${idx}`));
  });
  return out;
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  const t = line.trim();
  if (!t.includes('|') && !t.includes('-')) return false;
  return (
    /^\|?(\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?$/.test(t) || /^\|(\s*:?-{2,}:?\s*\|)+$/.test(t)
  );
}

function renderProseBlock(block: string, blockKey: number, ctx: InlineRenderCtx) {
  const lines = block.split('\n');
  const elements: React.ReactNode[] = [];
  const containerStack: Array<{
    align: 'center' | 'right' | 'left' | null;
    children: React.ReactNode[];
  }> = [];
  let ulBuffer: string[] = [];
  let olBuffer: string[] = [];
  const pushElement = (el: React.ReactNode) => {
    if (containerStack.length > 0) {
      containerStack[containerStack.length - 1].children.push(el);
    } else {
      elements.push(el);
    }
  };
  let quoteBuffer: string[] = [];

  const flushUl = () => {
    if (ulBuffer.length === 0) return;
    pushElement(
      <ul
        key={`ul-${elements.length}-${containerStack.length}`}
        className="my-1.5 list-disc space-y-1 pl-5 text-[13.5px] leading-relaxed text-slate-700"
      >
        {ulBuffer.map((item, idx) => (
          <li key={idx}>{renderInline(item, ctx)}</li>
        ))}
      </ul>
    );
    ulBuffer = [];
  };

  const flushOl = () => {
    if (olBuffer.length === 0) return;
    pushElement(
      <ol
        key={`ol-${elements.length}-${containerStack.length}`}
        className="my-1.5 list-decimal space-y-1 pl-5 text-[13.5px] leading-relaxed text-slate-700"
      >
        {olBuffer.map((item, idx) => (
          <li key={idx}>{renderInline(item, ctx)}</li>
        ))}
      </ol>
    );
    olBuffer = [];
  };

  const flushQuote = () => {
    if (quoteBuffer.length === 0) return;
    pushElement(
      <blockquote
        key={`bq-${elements.length}-${containerStack.length}`}
        className="my-2 rounded-r-xl border-l-3 border-slate-300 bg-slate-100/60 py-1.5 pr-3 pl-3 text-[13px] leading-relaxed text-slate-600"
      >
        {quoteBuffer.map((q, idx) => (
          <Fragment key={idx}>
            {idx > 0 && <br />}
            {renderInline(q, ctx)}
          </Fragment>
        ))}
      </blockquote>
    );
    quoteBuffer = [];
  };

  const flushAll = () => {
    flushUl();
    flushOl();
    flushQuote();
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const trimmed = line.trim();

    // Display math blocks: $$ ... $$ (single-line or multi-line)
    if (trimmed.startsWith('$$')) {
      flushAll();
      if (trimmed.length > 4 && trimmed.endsWith('$$')) {
        const expr = trimmed.slice(2, -2);
        pushElement(
          <Suspense
            key={`dmath-${i}`}
            fallback={<pre className="my-2 font-mono text-xs text-slate-500">{expr}</pre>}
          >
            <LazyMathFormula expr={expr} displayMode />
          </Suspense>
        );
        continue;
      }
      const mathLines: string[] = [];
      const firstRest = trimmed.slice(2).trim();
      if (firstRest) mathLines.push(firstRest);
      let j = i + 1;
      let closed = false;
      while (j < lines.length) {
        const lt = lines[j].trim();
        if (lt.endsWith('$$')) {
          const tail = lt.slice(0, -2).trim();
          if (tail) mathLines.push(tail);
          closed = true;
          break;
        }
        mathLines.push(lines[j]);
        j += 1;
      }
      if (closed) {
        const expr = mathLines.join('\n');
        pushElement(
          <Suspense
            key={`dmath-${i}`}
            fallback={<pre className="my-2 font-mono text-xs text-slate-500">{expr}</pre>}
          >
            <LazyMathFormula expr={expr} displayMode />
          </Suspense>
        );
        i = j;
        continue;
      }
    }

    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      flushAll();
      const headers = splitTableRow(trimmed);
      const rows: string[][] = [];
      let j = i + 2;
      while (j < lines.length && lines[j].trim().includes('|') && lines[j].trim() !== '') {
        rows.push(splitTableRow(lines[j]));
        j += 1;
      }
      pushElement(
        <div
          key={`tbl-${i}`}
          className="my-2.5 overflow-x-auto rounded-xl border border-slate-200/90 bg-white shadow-2xs"
        >
          <table className="w-full border-collapse text-left text-[12.5px]">
            <thead className="border-b border-slate-200 bg-slate-50/90 text-slate-700">
              <tr>
                {headers.map((h, hIdx) => (
                  <th key={hIdx} className="px-3 py-2 font-semibold whitespace-nowrap">
                    {renderInline(h, ctx)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {rows.map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-slate-50/60">
                  {headers.map((_, cIdx) => (
                    <td key={cIdx} className="px-3 py-2 align-top leading-relaxed">
                      {renderInline(row[cIdx] ?? '', ctx)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      i = j - 1;
      continue;
    }

    if (/^[-*]\s+/.test(trimmed)) {
      flushOl();
      flushQuote();
      ulBuffer.push(trimmed.replace(/^[-*]\s+/, ''));
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      flushUl();
      flushQuote();
      olBuffer.push(trimmed.replace(/^\d+\.\s+/, ''));
      continue;
    }

    if (/^>\s?/.test(trimmed)) {
      flushUl();
      flushOl();
      quoteBuffer.push(trimmed.replace(/^>\s?/, ''));
      continue;
    }

    flushAll();

    if (!trimmed) {
      continue;
    }

    // GFM layout wrapper: <div align="center"> ... </div>
    const divOpenMatch = trimmed.match(/^<div(?:\s+[^>]*)?>$/i);
    if (divOpenMatch && !trimmed.includes('</div>')) {
      const alignMatch = trimmed.match(
        /\balign\s*=\s*(?:"(center|right|left)"|'(center|right|left)'|(center|right|left))/i
      );
      const align = (
        alignMatch?.[1] ??
        alignMatch?.[2] ??
        alignMatch?.[3] ??
        null
      )?.toLowerCase() as 'center' | 'right' | 'left' | null;
      containerStack.push({ align, children: [] });
      continue;
    }
    if (/^<\/div>$/i.test(trimmed) && containerStack.length > 0) {
      const popped = containerStack.pop()!;
      const wrapperCls =
        popped.align === 'center'
          ? 'my-3 flex flex-col items-center text-center'
          : popped.align === 'right'
            ? 'my-2 text-right'
            : 'my-2';
      pushElement(
        <div key={`gfm-div-${i}`} className={wrapperCls}>
          {popped.children}
        </div>
      );
      continue;
    }

    // GFM HTML block (e.g. <img .../>, <p>...<a ...><img .../></a></p>, <details>, <table>)
    if (isGfmHtmlBlockStart(trimmed)) {
      const tagMatch = trimmed.match(/^<([a-z][a-z0-9]*)\b/i);
      const tagName = tagMatch?.[1]?.toLowerCase() ?? '';
      const isVoid =
        tagName === 'img' || tagName === 'hr' || tagName === 'br' || tagName === 'source';
      const isSelfClosed = /\/>$/.test(trimmed);
      const closeRe = new RegExp(`</${tagName}\\s*>`, 'i');
      const htmlLines = [line];
      if (!isVoid && !isSelfClosed && !closeRe.test(trimmed)) {
        let j = i + 1;
        while (j < lines.length) {
          htmlLines.push(lines[j]);
          if (closeRe.test(lines[j])) {
            break;
          }
          j += 1;
        }
        i = Math.min(j, lines.length - 1);
      }
      const rawSnippet = htmlLines.join('\n');
      const sanitized = sanitizeGfmHtmlSnippet(rawSnippet, ctx.taskId, buildRawMediaUrl);
      if (sanitized) {
        const hasImages = /<img\b/i.test(sanitized);
        pushElement(
          <div
            key={`gfm-html-${i}`}
            className={`my-2 text-[13.5px] leading-relaxed text-slate-700 [&_a]:inline-flex [&_a]:items-center [&_img]:max-w-full ${
              hasImages
                ? '[&_p]:flex [&_p]:flex-wrap [&_p]:items-center [&_p]:justify-center [&_p]:gap-1.5'
                : ''
            }`}
            dangerouslySetInnerHTML={{ __html: sanitized }}
          />
        );
      }
      continue;
    }

    if (/^([-*_])\1{2,}$/.test(trimmed)) {
      pushElement(<hr key={`hr-${i}`} className="my-3 border-slate-200/80" />);
    } else if (trimmed.startsWith('#### ')) {
      pushElement(
        <h5 key={`h5-${i}`} className="mt-2.5 mb-1 text-[13px] font-semibold text-slate-900">
          {renderInline(trimmed.slice(5), ctx)}
        </h5>
      );
    } else if (trimmed.startsWith('### ')) {
      pushElement(
        <h4 key={`h4-${i}`} className="mt-3 mb-1 text-[13.5px] font-semibold text-slate-900">
          {renderInline(trimmed.slice(4), ctx)}
        </h4>
      );
    } else if (trimmed.startsWith('## ')) {
      pushElement(
        <h3 key={`h3-${i}`} className="mt-3.5 mb-1.5 text-sm font-bold text-slate-950">
          {renderInline(trimmed.slice(3), ctx)}
        </h3>
      );
    } else if (trimmed.startsWith('# ')) {
      pushElement(
        <h2 key={`h2-${i}`} className="mt-4 mb-1.5 text-[15px] font-bold text-slate-950">
          {renderInline(trimmed.slice(2), ctx)}
        </h2>
      );
    } else if (/^!\[[^\]]*\]\([^)\s]+\)$/.test(trimmed)) {
      pushElement(
        <div key={`media-${i}`} className="my-1">
          {renderInline(trimmed, ctx)}
        </div>
      );
    } else {
      pushElement(
        <p key={`p-${i}`} className="my-1.5 text-[13.5px] leading-relaxed text-slate-700">
          {renderInline(line, ctx)}
        </p>
      );
    }
  }

  flushAll();
  while (containerStack.length > 0) {
    const popped = containerStack.pop()!;
    elements.push(
      <div
        key={`gfm-div-tail-${containerStack.length}`}
        className={
          popped.align === 'center' ? 'my-3 flex flex-col items-center text-center' : 'my-2'
        }
      >
        {popped.children}
      </div>
    );
  }
  return <div key={blockKey}>{elements}</div>;
}

export function MarkdownView({
  content,
  isStreaming,
  onOpenFile,
  taskId
}: {
  content: string;
  isStreaming?: boolean;
  onOpenFile?: (filePath: string) => void;
  taskId?: string | null;
}) {
  const { locale } = useI18n();
  const isZh = locale === 'zh';
  const selectedTaskId = usePhasorStore((s) => s.selectedTaskId);
  const resolvedTaskId = taskId !== undefined ? taskId : selectedTaskId;
  const workspaceFiles = usePhasorStore((s) =>
    resolvedTaskId ? s.filesByTask[resolvedTaskId] : undefined
  );
  const groupMembers = usePhasorStore((s) => {
    if (!resolvedTaskId) return null;
    const tk = s.tasks.find((item) => item.id === resolvedTaskId);
    return tk?.groupConfig?.enabled ? tk.groupConfig.members : null;
  });
  const insertTextIntoComposer = usePhasorStore((s) => s.insertTextIntoComposer);
  const mentionMatcher = useMemo(() => compileAgentMentionMatcher(groupMembers), [groupMembers]);
  const handleMentionClick = useMemo(
    () =>
      resolvedTaskId
        ? (handle: string) => insertTextIntoComposer(resolvedTaskId, `@${handle} `)
        : undefined,
    [resolvedTaskId, insertTextIntoComposer]
  );
  const mediaCacheVersion = usePhasorStore((s) => {
    if (!resolvedTaskId) return '';
    const runs = s.runsByTask[resolvedTaskId];
    const lastEnded = runs
      ? ([...runs].reverse().find((r) => Boolean(r.endedAt))?.endedAt ?? '')
      : '';
    const fileCount = s.filesByTask[resolvedTaskId]?.length ?? 0;
    const diffEntry = s.diffByTask[resolvedTaskId];
    const diffSig = `${diffEntry?.changedFiles?.length ?? 0}:${diffEntry?.diff?.length ?? 0}`;
    return `${fileCount}:${diffSig}:${lastEnded}`;
  });
  const inlineCtx = useMemo<InlineRenderCtx>(
    () => ({
      onOpenFile,
      taskId: resolvedTaskId,
      workspaceFiles,
      mediaCacheVersion,
      isZh,
      mentionMatcher,
      onClickMention: handleMentionClick
    }),
    [
      onOpenFile,
      resolvedTaskId,
      workspaceFiles,
      mediaCacheVersion,
      isZh,
      mentionMatcher,
      handleMentionClick
    ]
  );

  const sanitizedContent = useMemo(
    () =>
      content
        .replace(/<phasor_delegation_plan>[\s\S]*?(?:<\/phasor_delegation_plan>|$)/gi, '')
        .replace(/<phasor-floor\b[^>]*(?:\/>|>[\s\S]*?<\/phasor-floor>)/gi, '')
        .replace(/<phasor-(?:react|silent|floor)[^>]*$/i, '')
        .replace(/\uE200[\s\S]*?\uE201/g, '')
        .replace(/\uE200cite[^\r\n]*/gi, '')
        .replace(/[\uE200-\uE20F]/g, '')
        .replace(/(?:^|\n)\s*::(?:browser|computer|cua)-[a-z0-9_-]+\{[^\r\n]*\}\s*(?=\n|$)/gi, '\n')
        .replace(/::(?:browser|computer|cua)-[a-z0-9_-]+\{[^\r\n]*\}/gi, '')
        .trimEnd(),
    [content]
  );

  // Smooth 60fps adaptive typewriter reveal while streaming so chunked CLI bursts glide naturally
  const [visibleLen, setVisibleLen] = useState<number>(() =>
    isStreaming ? Math.min(sanitizedContent.length, 24) : sanitizedContent.length
  );
  const targetLenRef = useRef<number>(sanitizedContent.length);
  targetLenRef.current = sanitizedContent.length;

  useEffect(() => {
    if (!isStreaming) {
      setVisibleLen(sanitizedContent.length);
      return;
    }
    if (sanitizedContent.length < visibleLen) {
      setVisibleLen(sanitizedContent.length);
      return;
    }
    if (visibleLen >= sanitizedContent.length) return;

    let rafId = 0;
    const step = () => {
      setVisibleLen((prev) => {
        const target = targetLenRef.current;
        if (prev >= target) return target;
        const backlog = target - prev;
        const chunk =
          backlog > 240
            ? Math.ceil(backlog / 4)
            : backlog > 60
              ? Math.ceil(backlog / 6)
              : Math.max(2, Math.ceil(backlog / 8));
        const next = Math.min(target, prev + chunk);
        if (next < target) {
          rafId = requestAnimationFrame(step);
        }
        return next;
      });
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [sanitizedContent.length, isStreaming, visibleLen]);

  const renderedContent = isStreaming ? sanitizedContent.slice(0, visibleLen) : sanitizedContent;

  const autoDocRefs = useMemo(
    () => (!isStreaming && resolvedTaskId ? extractInlineDocumentRefs(sanitizedContent) : []),
    [isStreaming, resolvedTaskId, sanitizedContent]
  );

  const segments = useMemo(() => {
    const out: Array<{ kind: 'prose' | 'code'; lang?: string; body: string; unclosed?: boolean }> =
      [];
    const fencePattern = /```([^\n`]*)\n([\s\S]*?)```/g;
    let lastIndex = 0;

    for (const match of renderedContent.matchAll(fencePattern)) {
      const matchIdx = match.index ?? 0;
      if (matchIdx > lastIndex) {
        out.push({ kind: 'prose', body: renderedContent.slice(lastIndex, matchIdx) });
      }
      out.push({ kind: 'code', lang: match[1].trim(), body: match[2].replace(/\n$/, '') });
      lastIndex = matchIdx + match[0].length;
    }

    if (lastIndex < renderedContent.length) {
      const tail = renderedContent.slice(lastIndex);
      const unclosedMatch = tail.match(/^([\s\S]*?)```([^\n`]*)\n([\s\S]*)$/);
      if (unclosedMatch) {
        if (unclosedMatch[1]) {
          out.push({ kind: 'prose', body: unclosedMatch[1] });
        }
        out.push({
          kind: 'code',
          lang: unclosedMatch[2].trim(),
          body: unclosedMatch[3],
          unclosed: true
        });
      } else {
        out.push({ kind: 'prose', body: tail });
      }
    }
    return out;
  }, [renderedContent]);

  return (
    <div className="min-w-0 break-words">
      {segments.map((seg, idx) => {
        if (seg.kind === 'prose') {
          return renderProseBlock(seg.body, idx, inlineCtx);
        }
        const rawLang = (seg.lang ?? '').trim();
        const lowerLang = rawLang.toLowerCase();
        if (lowerLang === 'mermaid') {
          return (
            <Suspense
              key={idx}
              fallback={
                <div className="my-2 flex items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-3 text-xs text-slate-400">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>{isZh ? '正在渲染图表…' : 'Rendering diagram…'}</span>
                </div>
              }
            >
              <LazyMermaidDiagramBlock
                code={seg.body}
                isStreaming={Boolean(seg.unclosed)}
                isZh={isZh}
              />
            </Suspense>
          );
        }
        if (
          lowerLang === 'svg' ||
          (lowerLang === 'xml' && /^\s*(?:<\?xml[\s\S]*?\?>\s*)?<svg[\s>]/i.test(seg.body))
        ) {
          return (
            <Suspense
              key={idx}
              fallback={<LatentMatrixLoader kind="svg" framed isZh={isZh} heightClass="h-[190px]" />}
            >
              <LazySvgPreviewBlock
                code={seg.body}
                isStreaming={Boolean(seg.unclosed)}
                isZh={isZh}
              />
            </Suspense>
          );
        }
        if (
          lowerLang === 'html-preview' ||
          lowerLang === 'widget' ||
          lowerLang === 'preview' ||
          lowerLang === 'ui-preview' ||
          lowerLang === 'html-widget'
        ) {
          return (
            <Suspense
              key={idx}
              fallback={<LatentMatrixLoader kind="html" framed isZh={isZh} heightClass="h-[200px]" />}
            >
              <LazyHtmlWidgetPreviewBlock
                code={seg.body}
                lang={rawLang}
                defaultPreview
                isStreaming={Boolean(seg.unclosed)}
                isZh={isZh}
              />
            </Suspense>
          );
        }
        if (
          lowerLang === 'jsx-preview' ||
          lowerLang === 'tsx-preview' ||
          lowerLang === 'react-preview'
        ) {
          return (
            <Suspense
              key={idx}
              fallback={<LatentMatrixLoader kind="html" framed isZh={isZh} heightClass="h-[200px]" />}
            >
              <LazyJsxWidgetPreview
                code={seg.body}
                lang={lowerLang.startsWith('jsx') ? 'jsx' : 'tsx'}
                isStreaming={Boolean(seg.unclosed)}
                isZh={isZh}
              />
            </Suspense>
          );
        }
        if (lowerLang === 'openapi' || lowerLang === 'swagger') {
          const guessedFormat = seg.body.trim().startsWith('{') ? 'json' : 'yaml';
          return (
            <div
              key={idx}
              className="my-2 max-h-[520px] overflow-hidden rounded-2xl border border-slate-200/90 shadow-2xs"
            >
              <Suspense
                fallback={
                  <div className="flex items-center gap-2 bg-slate-50/70 px-3.5 py-4 text-xs text-slate-400">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>{isZh ? '正在加载接口文档…' : 'Loading API spec…'}</span>
                  </div>
                }
              >
                <LazyStructuredDataPreview content={seg.body} format={guessedFormat} isZh={isZh} />
              </Suspense>
            </div>
          );
        }
        if (lowerLang === 'csv' || lowerLang === 'tsv') {
          if (seg.unclosed) {
            return (
              <LatentMatrixLoader
                key={idx}
                kind="excel"
                framed
                isZh={isZh}
                heightClass="h-[190px]"
              />
            );
          }
          return (
            <Suspense
              key={idx}
              fallback={<LatentMatrixLoader kind="excel" framed isZh={isZh} heightClass="h-[190px]" />}
            >
              <div className="phasor-latent-reveal relative my-2 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
                <LazyCsvTablePreview
                  content={seg.body}
                  filePath={lowerLang === 'tsv' ? 'table.tsv' : 'table.csv'}
                  isZh={isZh}
                />
                <LatentRevealShock kind="excel" />
              </div>
            </Suspense>
          );
        }
        if (lowerLang === 'html') {
          const autoPreview = shouldAutoPreviewHtmlBlock(seg.body);
          return (
            <Suspense
              key={idx}
              fallback={
                autoPreview ? (
                  <LatentMatrixLoader kind="html" framed isZh={isZh} heightClass="h-[200px]" />
                ) : (
                  <CodeBlock lang="html" code={seg.body} />
                )
              }
            >
              <LazyHtmlWidgetPreviewBlock
                code={seg.body}
                lang="html"
                defaultPreview={autoPreview}
                isStreaming={Boolean(seg.unclosed)}
                isZh={isZh}
              />
            </Suspense>
          );
        }
        return <CodeBlock key={idx} lang={rawLang} code={seg.body} />;
      })}
      {autoDocRefs.length > 0 &&
        resolvedTaskId &&
        autoDocRefs.map((ref) => {
          const resolvedPath =
            parseFileReference(ref.rawPath, { workspaceFiles }).path || ref.rawPath;
          return (
            <Suspense key={`auto-doc-${ref.kind}-${resolvedPath}`} fallback={null}>
              <LazyInlineDocumentPreviewCard
                src={buildRawMediaUrl(resolvedPath, resolvedTaskId, mediaCacheVersion)}
                kind={ref.kind}
                rawPath={resolvedPath}
                onOpenFile={onOpenFile}
                silentOnNotFound
                isZh={isZh}
              />
            </Suspense>
          );
        })}
      {isStreaming && (
        <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse rounded-xs bg-sky-500 align-middle" />
      )}
    </div>
  );
}
