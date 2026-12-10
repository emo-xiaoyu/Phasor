import { Check, Copy, ExternalLink, FileCode2 } from 'lucide-react';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { isLikelyCodeFileRef, parseFileReference } from '../lib/file-ref';
import { useHighlightedCode } from '../lib/syntaxHighlight';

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

function renderInlineSegment(
  text: string,
  onOpenFile?: (filePath: string) => void,
  keyPrefix = 'seg'
): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  const pattern = /(`[^`]+`|\*\*[^*]+\*\*|\[([^\]]+)\]\(([^)\s]+)\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  let lastFileBasePath: string | null = null;

  const pushPlainTextWithLineRefs = (plain: string) => {
    if (!plain) return;
    if (!onOpenFile || !lastFileBasePath) {
      tokens.push(plain);
      return;
    }
    const lineRefRe = /#L(\d+)(?:-L?(\d+))?/g;
    let cursor = 0;
    let lm: RegExpExecArray | null;
    while ((lm = lineRefRe.exec(plain)) !== null) {
      if (lm.index > cursor) {
        tokens.push(plain.slice(cursor, lm.index));
      }
      const lineTok = lm[0];
      const targetHref = `${lastFileBasePath}${lineTok}`;
      tokens.push(
        <button
          key={`${keyPrefix}-lref-${key++}`}
          type="button"
          title={cleanFileTooltip(targetHref)}
          onClick={() => onOpenFile(targetHref)}
          className="mx-0.5 inline-flex items-center rounded border border-amber-200/80 bg-amber-50/70 px-1 py-0 align-baseline font-mono text-[11px] font-medium text-amber-800 transition hover:border-amber-300 hover:bg-amber-100/80"
        >
          {lineTok}
        </button>
      );
      cursor = lineRefRe.lastIndex;
    }
    if (cursor < plain.length) {
      tokens.push(plain.slice(cursor));
    }
  };

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      pushPlainTextWithLineRefs(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('`') && token.endsWith('`')) {
      const inner = token.slice(1, -1);
      if (onOpenFile && /^#L\d+(?:-L?\d+)?$/i.test(inner) && lastFileBasePath) {
        const targetHref = `${lastFileBasePath}${inner}`;
        tokens.push(
          <button
            key={`${keyPrefix}-${key++}`}
            type="button"
            title={cleanFileTooltip(targetHref)}
            onClick={() => onOpenFile(targetHref)}
            className="mx-0.5 inline-flex items-center rounded-md border border-amber-200/80 bg-amber-50/70 px-1.5 py-0.5 align-baseline font-mono text-[11.5px] font-medium text-amber-800 transition hover:border-amber-300 hover:bg-amber-100/80"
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
            className="mx-0.5 inline-flex items-center gap-1 rounded-md border border-sky-200/80 bg-sky-50/60 px-1.5 py-0.5 align-baseline font-mono text-[11.5px] font-medium text-sky-700 transition hover:border-sky-300 hover:bg-sky-100/80"
          >
            <FileCode2 className="h-3 w-3 shrink-0 text-sky-500" />
            <span>{inner}</span>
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
      tokens.push(
        <strong key={`${keyPrefix}-${key++}`} className="font-semibold text-slate-900">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (match[2] !== undefined && match[3] !== undefined) {
      const label = match[2];
      const href = match[3];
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
              ? `L${parsedHref.lineStart}-${parsedHref.lineEnd}`
              : `L${parsedHref.lineStart}`
            : null;
        tokens.push(
          <button
            key={`${keyPrefix}-${key++}`}
            type="button"
            title={tip}
            onClick={() => onOpenFile?.(href)}
            className="mx-0.5 inline-flex items-center gap-1 rounded-md border border-sky-200/80 bg-sky-50/70 px-1.5 py-0.5 align-baseline font-mono text-[11.5px] font-medium text-sky-700 transition hover:border-sky-300 hover:bg-sky-100/80"
          >
            <FileCode2 className="h-3 w-3 shrink-0 text-sky-500" />
            <span>{label}</span>
            {lineTag && (
              <span className="rounded bg-sky-100/90 px-1 py-0 text-[10px] font-semibold text-sky-600">
                {lineTag}
              </span>
            )}
          </button>
        );
      }
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    pushPlainTextWithLineRefs(text.slice(lastIndex));
  }
  return tokens;
}

function renderInline(text: string, onOpenFile?: (filePath: string) => void): React.ReactNode[] {
  const parts = text.split(/<br\s*\/?>/gi);
  if (parts.length === 1) {
    return renderInlineSegment(text, onOpenFile, 's0');
  }
  const out: React.ReactNode[] = [];
  parts.forEach((part, idx) => {
    if (idx > 0) {
      out.push(<br key={`br-${idx}`} />);
    }
    out.push(...renderInlineSegment(part, onOpenFile, `s${idx}`));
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
  return /^\|?(\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?$/.test(t) || /^\|(\s*:?-{2,}:?\s*\|)+$/.test(t);
}

function renderProseBlock(
  block: string,
  blockKey: number,
  onOpenFile?: (filePath: string) => void
) {
  const lines = block.split('\n');
  const elements: React.ReactNode[] = [];
  let ulBuffer: string[] = [];
  let olBuffer: string[] = [];
  let quoteBuffer: string[] = [];

  const flushUl = () => {
    if (ulBuffer.length === 0) return;
    elements.push(
      <ul
        key={`ul-${elements.length}`}
        className="my-1.5 list-disc space-y-1 pl-5 text-[13.5px] leading-relaxed text-slate-700"
      >
        {ulBuffer.map((item, idx) => (
          <li key={idx}>{renderInline(item, onOpenFile)}</li>
        ))}
      </ul>
    );
    ulBuffer = [];
  };

  const flushOl = () => {
    if (olBuffer.length === 0) return;
    elements.push(
      <ol
        key={`ol-${elements.length}`}
        className="my-1.5 list-decimal space-y-1 pl-5 text-[13.5px] leading-relaxed text-slate-700"
      >
        {olBuffer.map((item, idx) => (
          <li key={idx}>{renderInline(item, onOpenFile)}</li>
        ))}
      </ol>
    );
    olBuffer = [];
  };

  const flushQuote = () => {
    if (quoteBuffer.length === 0) return;
    elements.push(
      <blockquote
        key={`bq-${elements.length}`}
        className="my-2 rounded-r-xl border-l-3 border-sky-300 bg-sky-50/40 py-1.5 pr-3 pl-3 text-[13px] leading-relaxed text-slate-600"
      >
        {quoteBuffer.map((q, idx) => (
          <Fragment key={idx}>
            {idx > 0 && <br />}
            {renderInline(q, onOpenFile)}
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

    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1])
    ) {
      flushAll();
      const headers = splitTableRow(trimmed);
      const rows: string[][] = [];
      let j = i + 2;
      while (j < lines.length && lines[j].trim().includes('|') && lines[j].trim() !== '') {
        rows.push(splitTableRow(lines[j]));
        j += 1;
      }
      elements.push(
        <div
          key={`tbl-${i}`}
          className="my-2.5 overflow-x-auto rounded-xl border border-slate-200/90 bg-white shadow-2xs"
        >
          <table className="w-full border-collapse text-left text-[12.5px]">
            <thead className="border-b border-slate-200 bg-slate-50/90 text-slate-700">
              <tr>
                {headers.map((h, hIdx) => (
                  <th key={hIdx} className="px-3 py-2 font-semibold whitespace-nowrap">
                    {renderInline(h, onOpenFile)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {rows.map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-slate-50/60">
                  {headers.map((_, cIdx) => (
                    <td key={cIdx} className="px-3 py-2 align-top leading-relaxed">
                      {renderInline(row[cIdx] ?? '', onOpenFile)}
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

    if (/^([-*_])\1{2,}$/.test(trimmed)) {
      elements.push(<hr key={`hr-${i}`} className="my-3 border-slate-200/80" />);
    } else if (trimmed.startsWith('#### ')) {
      elements.push(
        <h5 key={`h5-${i}`} className="mt-2.5 mb-1 text-[13px] font-semibold text-slate-900">
          {renderInline(trimmed.slice(5), onOpenFile)}
        </h5>
      );
    } else if (trimmed.startsWith('### ')) {
      elements.push(
        <h4 key={`h4-${i}`} className="mt-3 mb-1 text-[13.5px] font-semibold text-slate-900">
          {renderInline(trimmed.slice(4), onOpenFile)}
        </h4>
      );
    } else if (trimmed.startsWith('## ')) {
      elements.push(
        <h3 key={`h3-${i}`} className="mt-3.5 mb-1.5 text-sm font-bold text-slate-950">
          {renderInline(trimmed.slice(3), onOpenFile)}
        </h3>
      );
    } else if (trimmed.startsWith('# ')) {
      elements.push(
        <h2 key={`h2-${i}`} className="mt-4 mb-1.5 text-[15px] font-bold text-slate-950">
          {renderInline(trimmed.slice(2), onOpenFile)}
        </h2>
      );
    } else {
      elements.push(
        <p key={`p-${i}`} className="my-1.5 text-[13.5px] leading-relaxed text-slate-700">
          {renderInline(line, onOpenFile)}
        </p>
      );
    }
  }

  flushAll();
  return <div key={blockKey}>{elements}</div>;
}

export function MarkdownView({
  content,
  isStreaming,
  onOpenFile
}: {
  content: string;
  isStreaming?: boolean;
  onOpenFile?: (filePath: string) => void;
}) {
  const sanitizedContent = useMemo(
    () =>
      content
        .replace(/<phasor_delegation_plan>[\s\S]*?(?:<\/phasor_delegation_plan>|$)/gi, '')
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
        const chunk = backlog > 240 ? Math.ceil(backlog / 4) : backlog > 60 ? Math.ceil(backlog / 6) : Math.max(2, Math.ceil(backlog / 8));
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

  const segments = useMemo(() => {
    const out: Array<{ kind: 'prose' | 'code'; lang?: string; body: string }> = [];
    const fencePattern = /```([^\n`]*)\n([\s\S]*?)```/g;
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = fencePattern.exec(renderedContent)) !== null) {
      if (match.index > lastIndex) {
        out.push({ kind: 'prose', body: renderedContent.slice(lastIndex, match.index) });
      }
      out.push({ kind: 'code', lang: match[1].trim(), body: match[2].replace(/\n$/, '') });
      lastIndex = fencePattern.lastIndex;
    }

    if (lastIndex < renderedContent.length) {
      out.push({ kind: 'prose', body: renderedContent.slice(lastIndex) });
    }
    return out;
  }, [renderedContent]);

  return (
    <div className="min-w-0 break-words">
      {segments.map((seg, idx) =>
        seg.kind === 'code' ? (
          <CodeBlock key={idx} lang={seg.lang ?? ''} code={seg.body} />
        ) : (
          renderProseBlock(seg.body, idx, onOpenFile)
        )
      )}
      {isStreaming && (
        <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse rounded-xs bg-sky-500 align-middle" />
      )}
    </div>
  );
}
