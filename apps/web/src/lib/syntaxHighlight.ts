import { useEffect, useState } from 'react';
import type { BundledLanguage, Highlighter } from 'shiki';

export interface HighlightToken {
  content: string;
  color?: string;
  fontStyle?: number;
}

const SHIKI_THEME = 'github-light';
const MAX_CACHE_ENTRIES = 64;
const MAX_CACHE_CHARS = 400_000;
const highlightCache = new Map<string, { tokens: HighlightToken[][]; chars: number }>();
let highlightCacheChars = 0;

const EXT_TO_LANG: Record<string, BundledLanguage> = {
  ts: 'typescript',
  mts: 'typescript',
  cts: 'typescript',
  tsx: 'tsx',
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsx: 'jsx',
  json: 'json',
  jsonc: 'jsonc',
  css: 'css',
  scss: 'scss',
  less: 'less',
  html: 'html',
  htm: 'html',
  xml: 'xml',
  svg: 'xml',
  md: 'markdown',
  mdx: 'mdx',
  rs: 'rust',
  py: 'python',
  go: 'go',
  java: 'java',
  kt: 'kotlin',
  kts: 'kotlin',
  swift: 'swift',
  c: 'c',
  h: 'c',
  cpp: 'cpp',
  cc: 'cpp',
  hpp: 'cpp',
  cs: 'csharp',
  rb: 'ruby',
  php: 'php',
  sql: 'sql',
  sh: 'bash',
  bash: 'bash',
  zsh: 'bash',
  ps1: 'powershell',
  psm1: 'powershell',
  yml: 'yaml',
  yaml: 'yaml',
  toml: 'toml',
  ini: 'ini',
  dockerfile: 'dockerfile',
  graphql: 'graphql',
  gql: 'graphql',
  vue: 'vue',
  svelte: 'svelte',
  diff: 'diff',
  patch: 'diff'
};

const ALIAS_TO_LANG: Record<string, BundledLanguage> = {
  typescript: 'typescript',
  ts: 'typescript',
  tsx: 'tsx',
  javascript: 'javascript',
  js: 'javascript',
  jsx: 'jsx',
  json: 'json',
  jsonc: 'jsonc',
  css: 'css',
  scss: 'scss',
  html: 'html',
  xml: 'xml',
  markdown: 'markdown',
  md: 'markdown',
  rust: 'rust',
  rs: 'rust',
  python: 'python',
  py: 'python',
  go: 'go',
  golang: 'go',
  java: 'java',
  kotlin: 'kotlin',
  kt: 'kotlin',
  swift: 'swift',
  c: 'c',
  cpp: 'cpp',
  'c++': 'cpp',
  csharp: 'csharp',
  'c#': 'csharp',
  sql: 'sql',
  bash: 'bash',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  powershell: 'powershell',
  ps1: 'powershell',
  pwsh: 'powershell',
  yaml: 'yaml',
  yml: 'yaml',
  toml: 'toml',
  dockerfile: 'dockerfile',
  docker: 'dockerfile',
  vue: 'vue',
  svelte: 'svelte',
  diff: 'diff'
};

export function resolveShikiLanguage(langOrPath?: string | null): BundledLanguage | null {
  if (!langOrPath) return null;
  const cleaned = langOrPath.trim().toLowerCase();
  if (!cleaned) return null;
  if (ALIAS_TO_LANG[cleaned]) return ALIAS_TO_LANG[cleaned];

  const baseName = cleaned.split('/').pop() ?? cleaned;
  if (baseName === 'dockerfile') return 'dockerfile';
  const dotIdx = baseName.lastIndexOf('.');
  if (dotIdx !== -1 && dotIdx < baseName.length - 1) {
    const ext = baseName.slice(dotIdx + 1);
    if (EXT_TO_LANG[ext]) return EXT_TO_LANG[ext];
  }
  return null;
}

let highlighterPromise: Promise<Highlighter> | null = null;
const loadedLangs = new Set<string>();

async function getHighlighterInstance(): Promise<Highlighter> {
  if (!highlighterPromise) {
    highlighterPromise = import('shiki').then((mod) =>
      mod.createHighlighter({
        themes: [SHIKI_THEME],
        langs: []
      })
    );
  }
  return highlighterPromise;
}

function setCache(key: string, value: HighlightToken[][], chars: number): void {
  const prev = highlightCache.get(key);
  if (prev) {
    highlightCacheChars -= prev.chars;
    highlightCache.delete(key);
  }
  while (
    highlightCache.size > 0 &&
    (highlightCache.size >= MAX_CACHE_ENTRIES || highlightCacheChars + chars > MAX_CACHE_CHARS)
  ) {
    const firstKey = highlightCache.keys().next().value;
    if (firstKey === undefined) break;
    const evicted = highlightCache.get(firstKey);
    if (evicted) highlightCacheChars -= evicted.chars;
    highlightCache.delete(firstKey);
  }
  highlightCache.set(key, { tokens: value, chars });
  highlightCacheChars += chars;
}

function getCached(key: string): HighlightToken[][] | undefined {
  const hit = highlightCache.get(key);
  if (!hit) return undefined;
  // Refresh LRU order
  highlightCache.delete(key);
  highlightCache.set(key, hit);
  return hit.tokens;
}

export async function highlightCodeLines(
  code: string,
  langOrPath?: string | null
): Promise<HighlightToken[][] | null> {
  const lang = resolveShikiLanguage(langOrPath);
  if (!lang || !code) return null;
  // Guard against gigantic files freezing browser tokenization
  if (code.length > 200_000) return null;

  const cacheKey = `${lang}:${code.length}:${code.slice(0, 64)}:${code.slice(-64)}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  try {
    const highlighter = await getHighlighterInstance();
    if (!loadedLangs.has(lang)) {
      await highlighter.loadLanguage(lang);
      loadedLangs.add(lang);
    }
    const res = highlighter.codeToTokens(code, {
      lang,
      theme: SHIKI_THEME
    });
    const tokenLines: HighlightToken[][] = res.tokens.map((line) =>
      line.map((tok) => ({
        content: tok.content,
        color: tok.color,
        fontStyle: tok.fontStyle
      }))
    );
    setCache(cacheKey, tokenLines, code.length);
    return tokenLines;
  } catch {
    return null;
  }
}

export function useHighlightedCode(
  code: string,
  langOrPath?: string | null
): HighlightToken[][] | null {
  const [tokenLines, setTokenLines] = useState<HighlightToken[][] | null>(null);

  useEffect(() => {
    let cancelled = false;
    const lang = resolveShikiLanguage(langOrPath);
    if (!lang || !code) {
      setTokenLines(null);
      return;
    }

    const cacheKey = `${lang}:${code.length}:${code.slice(0, 64)}:${code.slice(-64)}`;
    const cached = getCached(cacheKey);
    if (cached) {
      setTokenLines(cached);
      return;
    }

    void highlightCodeLines(code, lang).then((result) => {
      if (!cancelled) {
        setTokenLines(result);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [code, langOrPath]);

  return tokenLines;
}
