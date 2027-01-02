import dns from 'node:dns/promises';
import net from 'node:net';
import type {
  WebFetchResponse,
  WebSearchProvider,
  WebSearchResponse,
  WebSearchResultItem,
  WebSearchSettings
} from '@phasor/protocol';

const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const NAMED_HTML_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ensp: ' ',
  emsp: ' ',
  thinsp: ' ',
  middot: '·',
  bull: '•',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  deg: '°',
  copy: '©',
  reg: '®',
  trade: '™',
  times: '×',
  divide: '÷'
};

export function decodeHtmlEntities(raw: string): string {
  return raw.replace(/&([a-z]+|#x[0-9a-f]+|#\d+);/gi, (match, token: string) => {
    const lower = token.toLowerCase();
    if (lower in NAMED_HTML_ENTITIES) {
      return NAMED_HTML_ENTITIES[lower];
    }
    if (lower.startsWith('#x')) {
      const code = Number.parseInt(lower.slice(2), 16);
      return Number.isFinite(code) &&
        code >= 0 &&
        code <= 0x10ffff &&
        !(code >= 0xd800 && code <= 0xdfff)
        ? String.fromCodePoint(code)
        : '';
    }
    if (lower.startsWith('#')) {
      const code = Number.parseInt(lower.slice(1), 10);
      return Number.isFinite(code) &&
        code >= 0 &&
        code <= 0x10ffff &&
        !(code >= 0xd800 && code <= 0xdfff)
        ? String.fromCodePoint(code)
        : '';
    }
    return match;
  });
}

export function stripHtmlTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

export function htmlToReadableText(html: string): { title: string; text: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? stripHtmlTags(titleMatch[1]) : '';

  let cleaned = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|noscript|svg|iframe|template|head)[^>]*>[\s\S]*?<\/\1>/gi, '\n')
    .replace(
      /<(h[1-6])[^>]*>([\s\S]*?)<\/\1>/gi,
      (_, _tag, inner) => `\n\n## ${stripHtmlTags(inner)}\n`
    )
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_, inner) => `\n- ${stripHtmlTags(inner)}`)
    .replace(/<(p|div|section|article|br|tr)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  cleaned = decodeHtmlEntities(cleaned)
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { title, text: cleaned };
}

function decodeBingRedirectUrl(href: string): string {
  const clean = decodeHtmlEntities(href).trim();
  try {
    const parsed = new URL(clean);
    if (parsed.hostname.endsWith('bing.com') && parsed.pathname.startsWith('/ck/a')) {
      const u = parsed.searchParams.get('u');
      if (u?.startsWith('a1')) {
        const b64 = u.slice(2).replace(/-/g, '+').replace(/_/g, '/');
        const decoded = Buffer.from(b64, 'base64').toString('utf8');
        if (/^https?:\/\//i.test(decoded)) {
          return decoded;
        }
      }
    }
  } catch {
    // Keep original URL
  }
  return clean;
}

function decodeDuckDuckGoUrl(href: string): string {
  const clean = decodeHtmlEntities(href).trim();
  const normalized = clean.startsWith('//') ? `https:${clean}` : clean;
  try {
    const parsed = new URL(normalized);
    const uddg = parsed.searchParams.get('uddg');
    if (uddg && /^https?:\/\//i.test(uddg)) {
      return uddg;
    }
  } catch {
    // Keep normalized URL
  }
  return normalized;
}

export function parseBingHtmlResults(html: string, maxResults: number): WebSearchResultItem[] {
  const results: WebSearchResultItem[] = [];
  const seen = new Set<string>();
  const algoBlocks = html.match(/<li[^>]*class="[^"]*b_algo[^"]*"[^>]*>[\s\S]*?<\/li>/gi) ?? [];

  for (const block of algoBlocks) {
    if (results.length >= maxResults) break;
    const linkMatch =
      block.match(/<h2[^>]*>[\s\S]*?<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i) ??
      block.match(/<a[^>]*href="(https?:\/\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!linkMatch) continue;

    const url = decodeBingRedirectUrl(linkMatch[1]);
    const title = stripHtmlTags(linkMatch[2]);
    if (!title || !/^https?:\/\//i.test(url) || seen.has(url)) continue;
    seen.add(url);

    const snippetMatch =
      block.match(/<p[^>]*class="[^"]*b_lineclamp[^"]*"[^>]*>([\s\S]*?)<\/p>/i) ??
      block.match(/<div[^>]*class="[^"]*b_caption[^"]*"[^>]*>[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/i) ??
      block.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
    const snippet = snippetMatch ? stripHtmlTags(snippetMatch[1]).slice(0, 400) : '';

    results.push({ title, url, snippet, source: 'bing' });
  }
  return results;
}

export function parseDuckDuckGoHtmlResults(
  html: string,
  maxResults: number
): WebSearchResultItem[] {
  const results: WebSearchResultItem[] = [];
  const seen = new Set<string>();
  const blocks = html.split(/<div[^>]*class="[^"]*\bresult\b[^"]*"[^>]*>/i).slice(1);

  for (const block of blocks) {
    if (results.length >= maxResults) break;
    const linkMatch =
      block.match(/<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i) ??
      block.match(/<a[^>]*href="([^"]+)"[^>]*class="[^"]*result__a[^"]*"[^>]*>([\s\S]*?)<\/a>/i);
    if (!linkMatch) continue;

    const url = decodeDuckDuckGoUrl(linkMatch[1]);
    const title = stripHtmlTags(linkMatch[2]);
    if (!title || !/^https?:\/\//i.test(url) || seen.has(url)) continue;
    seen.add(url);

    const snippetMatch = block.match(
      /<(?:a|div|span)[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div|span)>/i
    );
    const snippet = snippetMatch ? stripHtmlTags(snippetMatch[1]).slice(0, 400) : '';

    results.push({ title, url, snippet, source: 'duckduckgo' });
  }
  return results;
}

async function searchTavily(
  query: string,
  maxResults: number,
  apiKey: string,
  timeoutMs: number
): Promise<{ results: WebSearchResultItem[]; answer?: string }> {
  if (!apiKey.trim()) {
    throw new Error('Tavily API key is not configured.');
  }
  const res = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      api_key: apiKey.trim(),
      query,
      max_results: maxResults,
      search_depth: 'basic',
      include_answer: true
    }),
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Tavily HTTP ${res.status}${text ? `: ${text.slice(0, 160)}` : ''}`);
  }
  const data = (await res.json()) as {
    answer?: string;
    results?: Array<{ title?: string; url?: string; content?: string; published_date?: string }>;
  };
  const results: WebSearchResultItem[] = (data.results ?? [])
    .filter((r) => r.url && r.title)
    .slice(0, maxResults)
    .map((r) => ({
      title: String(r.title ?? '').trim(),
      url: String(r.url ?? '').trim(),
      snippet: String(r.content ?? '')
        .trim()
        .slice(0, 500),
      source: 'tavily',
      ...(r.published_date ? { publishedAt: String(r.published_date) } : {})
    }));
  return {
    results,
    ...(typeof data.answer === 'string' && data.answer.trim() ? { answer: data.answer.trim() } : {})
  };
}

async function searchBocha(
  query: string,
  maxResults: number,
  apiKey: string,
  timeoutMs: number
): Promise<{ results: WebSearchResultItem[] }> {
  if (!apiKey.trim()) {
    throw new Error('Bocha API key is not configured.');
  }
  const res = await fetch('https://api.bochaai.com/v1/web-search', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey.trim()}`
    },
    body: JSON.stringify({
      query,
      count: maxResults,
      summary: true
    }),
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Bocha HTTP ${res.status}${text ? `: ${text.slice(0, 160)}` : ''}`);
  }
  const json = (await res.json()) as {
    data?: {
      webPages?: {
        value?: Array<{
          name?: string;
          url?: string;
          snippet?: string;
          summary?: string;
          siteName?: string;
          dateLastCrawled?: string;
        }>;
      };
    };
  };
  const items = json.data?.webPages?.value ?? [];
  const results: WebSearchResultItem[] = items
    .filter((r) => r.url && r.name)
    .slice(0, maxResults)
    .map((r) => ({
      title: String(r.name ?? '').trim(),
      url: String(r.url ?? '').trim(),
      snippet: String(r.summary || r.snippet || '')
        .trim()
        .slice(0, 500),
      source: r.siteName || 'bocha',
      ...(r.dateLastCrawled ? { publishedAt: String(r.dateLastCrawled) } : {})
    }));
  return { results };
}

async function searchBrave(
  query: string,
  maxResults: number,
  apiKey: string,
  timeoutMs: number
): Promise<{ results: WebSearchResultItem[] }> {
  if (!apiKey.trim()) {
    throw new Error('Brave Search API key is not configured.');
  }
  const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${maxResults}`;
  const res = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'X-Subscription-Token': apiKey.trim()
    },
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Brave HTTP ${res.status}${text ? `: ${text.slice(0, 160)}` : ''}`);
  }
  const json = (await res.json()) as {
    web?: {
      results?: Array<{
        title?: string;
        url?: string;
        description?: string;
        age?: string;
      }>;
    };
  };
  const results: WebSearchResultItem[] = (json.web?.results ?? [])
    .filter((r) => r.url && r.title)
    .slice(0, maxResults)
    .map((r) => ({
      title: String(r.title ?? '').trim(),
      url: String(r.url ?? '').trim(),
      snippet: stripHtmlTags(String(r.description ?? '')).slice(0, 500),
      source: 'brave',
      ...(r.age ? { publishedAt: String(r.age) } : {})
    }));
  return { results };
}

async function searchSearxng(
  query: string,
  maxResults: number,
  baseUrl: string,
  timeoutMs: number
): Promise<{ results: WebSearchResultItem[] }> {
  const cleanBase = baseUrl.trim().replace(/\/+$/, '');
  if (!cleanBase) {
    throw new Error('SearXNG Base URL is not configured.');
  }
  const endpoint = cleanBase.endsWith('/search')
    ? `${cleanBase}?format=json&q=${encodeURIComponent(query)}`
    : `${cleanBase}/search?format=json&q=${encodeURIComponent(query)}`;
  const res = await fetch(endpoint, {
    headers: {
      Accept: 'application/json',
      'User-Agent': DEFAULT_USER_AGENT
    },
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`SearXNG HTTP ${res.status}${text ? `: ${text.slice(0, 160)}` : ''}`);
  }
  const json = (await res.json()) as {
    results?: Array<{
      title?: string;
      url?: string;
      content?: string;
      engine?: string;
      publishedDate?: string;
    }>;
  };
  const results: WebSearchResultItem[] = (json.results ?? [])
    .filter((r) => r.url && r.title)
    .slice(0, maxResults)
    .map((r) => ({
      title: String(r.title ?? '').trim(),
      url: String(r.url ?? '').trim(),
      snippet: String(r.content ?? '')
        .trim()
        .slice(0, 500),
      source: r.engine || 'searxng',
      ...(r.publishedDate ? { publishedAt: String(r.publishedDate) } : {})
    }));
  return { results };
}

async function searchKeenable(
  query: string,
  maxResults: number,
  apiKey: string,
  timeoutMs: number
): Promise<{ results: WebSearchResultItem[] }> {
  const key = (apiKey ?? '').trim();
  const res = await fetch(`https://api.keenable.ai/v1/search${key ? '' : '/public'}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Keenable-Title': 'Phasor',
      ...(key ? { 'X-API-Key': key } : {})
    },
    body: JSON.stringify({ query, max_results: maxResults }),
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Keenable HTTP ${res.status}${text ? `: ${text.slice(0, 160)}` : ''}`);
  }
  const json = (await res.json()) as {
    results?: Array<{
      title?: string;
      url?: string;
      snippet?: string;
      published_at?: string | number;
    }>;
  };
  const results: WebSearchResultItem[] = (json.results ?? [])
    .filter((r) => r.url && r.title)
    .slice(0, maxResults)
    .map((r) => ({
      title: String(r.title ?? '').trim(),
      url: String(r.url ?? '').trim(),
      snippet: String(r.snippet ?? '')
        .trim()
        .slice(0, 500),
      source: 'keenable',
      ...(r.published_at ? { publishedAt: String(r.published_at) } : {})
    }));
  return { results };
}

async function searchBing(
  query: string,
  maxResults: number,
  timeoutMs: number
): Promise<{ results: WebSearchResultItem[] }> {
  const count = Math.min(20, maxResults + 4);
  const encodedQuery = encodeURIComponent(query);
  const hasCjk = /[\u3400-\u9fff]/.test(query);
  const endpoints = hasCjk
    ? [
        `https://cn.bing.com/search?q=${encodedQuery}&count=${count}&mkt=zh-CN&setlang=zh-CN`,
        `https://www.bing.com/search?q=${encodedQuery}&count=${count}`
      ]
    : [
        `https://www.bing.com/search?q=${encodedQuery}&count=${count}`,
        `https://cn.bing.com/search?q=${encodedQuery}&count=${count}`
      ];
  let lastError = 'Bing search returned no results';
  for (const url of endpoints) {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': DEFAULT_USER_AGENT,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8'
        },
        signal: AbortSignal.timeout(timeoutMs)
      });
      if (!res.ok) {
        lastError = `Bing HTTP ${res.status}`;
        continue;
      }
      const html = await res.text();
      const results = parseBingHtmlResults(html, maxResults);
      if (results.length > 0) {
        return { results };
      }
      lastError = 'Bing HTML contained 0 parsed results';
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }
  throw new Error(lastError);
}

async function searchDuckDuckGo(
  query: string,
  maxResults: number,
  timeoutMs: number
): Promise<{ results: WebSearchResultItem[] }> {
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  const res = await fetch(url, {
    headers: {
      'User-Agent': DEFAULT_USER_AGENT,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9,zh-CN;q=0.8'
    },
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!res.ok) {
    throw new Error(`DuckDuckGo HTTP ${res.status}`);
  }
  const html = await res.text();
  const results = parseDuckDuckGoHtmlResults(html, maxResults);
  if (results.length === 0) {
    throw new Error('DuckDuckGo returned 0 results');
  }
  return { results };
}

export function resolveAutoProviderOrder(
  settings: WebSearchSettings
): Exclude<WebSearchProvider, 'auto'>[] {
  const order: Exclude<WebSearchProvider, 'auto'>[] = [];
  if (settings.tavilyApiKey?.trim()) order.push('tavily');
  if (settings.bochaApiKey?.trim()) order.push('bocha');
  if (settings.braveApiKey?.trim()) order.push('brave');
  if (settings.searxngBaseUrl?.trim()) order.push('searxng');
  if (settings.keenableApiKey?.trim()) order.push('keenable');
  order.push('bing', 'duckduckgo');
  return order;
}

export async function runUnifiedWebSearch(
  settings: WebSearchSettings,
  input: {
    query: string;
    maxResults?: number;
    provider?: WebSearchProvider;
    bypassEnabledCheck?: boolean;
  }
): Promise<WebSearchResponse> {
  const started = Date.now();
  const query = input.query.trim();
  if (!query) {
    return {
      ok: false,
      query: '',
      providerUsed: 'none',
      latencyMs: 0,
      results: [],
      error: 'Search query cannot be empty.'
    };
  }
  if (!input.bypassEnabledCheck && !settings.enabled) {
    return {
      ok: false,
      query,
      providerUsed: 'disabled',
      latencyMs: 0,
      results: [],
      error: 'Unified web search is disabled in Phasor Settings -> Web Search.'
    };
  }

  const maxResults = Math.max(1, Math.min(20, input.maxResults ?? settings.maxResults ?? 6));
  const timeoutMs = Math.max(3, Math.min(60, settings.timeoutSec ?? 15)) * 1000;
  const requestedProvider: WebSearchProvider = input.provider ?? settings.provider ?? 'auto';

  const candidates: Exclude<WebSearchProvider, 'auto'>[] =
    requestedProvider === 'auto' ? resolveAutoProviderOrder(settings) : [requestedProvider];

  const errors: string[] = [];
  for (const prov of candidates) {
    try {
      let out: { results: WebSearchResultItem[]; answer?: string };
      switch (prov) {
        case 'tavily':
          out = await searchTavily(query, maxResults, settings.tavilyApiKey, timeoutMs);
          break;
        case 'bocha':
          out = await searchBocha(query, maxResults, settings.bochaApiKey, timeoutMs);
          break;
        case 'brave':
          out = await searchBrave(query, maxResults, settings.braveApiKey, timeoutMs);
          break;
        case 'searxng':
          out = await searchSearxng(query, maxResults, settings.searxngBaseUrl, timeoutMs);
          break;
        case 'keenable':
          out = await searchKeenable(query, maxResults, settings.keenableApiKey, timeoutMs);
          break;
        case 'bing':
          out = await searchBing(query, maxResults, timeoutMs);
          break;
        case 'duckduckgo':
          out = await searchDuckDuckGo(query, maxResults, timeoutMs);
          break;
      }
      return {
        ok: true,
        query,
        providerUsed: prov,
        latencyMs: Date.now() - started,
        ...(out.answer ? { answer: out.answer } : {}),
        results: out.results
      };
    } catch (err) {
      errors.push(`${prov}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return {
    ok: false,
    query,
    providerUsed: candidates[0] ?? 'auto',
    latencyMs: Date.now() - started,
    results: [],
    error: errors.join(' | ') || 'All search providers failed.'
  };
}

function isBlockedIpv4(ip: string): boolean {
  const ipv4Match = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!ipv4Match) return false;
  const a = Number(ipv4Match[1]);
  const b = Number(ipv4Match[2]);
  if (a === 127 || a === 10 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  // CGNAT / Tailscale shared address space 100.64.0.0/10
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

export function isBlockedFetchHost(hostname: string): boolean {
  const h = hostname
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (
    h === 'localhost' ||
    h === '::1' ||
    h === '::' ||
    h === '0:0:0:0:0:0:0:0' ||
    h === '0:0:0:0:0:0:0:1' ||
    h.endsWith('.local') ||
    h.endsWith('.internal')
  ) {
    return true;
  }
  if (isBlockedIpv4(h)) return true;

  // IPv4-mapped IPv6 addresses: ::ffff:127.0.0.1 or WHATWG URL hex form ::ffff:7f00:1
  if (h.startsWith('::ffff:')) {
    const tail = h.slice(7);
    if (isBlockedIpv4(tail)) return true;
    const hexPair = tail.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hexPair) {
      const hi = Number.parseInt(hexPair[1], 16);
      const lo = Number.parseInt(hexPair[2], 16);
      const mappedIp = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
      if (isBlockedIpv4(mappedIp)) return true;
    }
  }

  // IPv6 Unique Local (fc00::/7 -> fc.. / fd..) and Link-Local (fe80::/10 -> fe80..febf)
  if (net.isIPv6(h)) {
    if (/^f[cd][0-9a-f]{2}:/i.test(h) || /^fe[89ab][0-9a-f]:/i.test(h)) {
      return true;
    }
  }
  return false;
}

async function assertSafeFetchUrl(parsed: URL): Promise<string | null> {
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return 'Only http:// and https:// URLs are supported.';
  }
  if (isBlockedFetchHost(parsed.hostname)) {
    return `Fetching local/private host "${parsed.hostname}" is blocked for security. Use built-in browser control for localhost previews.`;
  }
  const bareHost = parsed.hostname.replace(/^\[|\]$/g, '');
  if (!net.isIP(bareHost)) {
    try {
      const records = await dns.lookup(bareHost, { all: true });
      for (const rec of records) {
        if (isBlockedFetchHost(rec.address)) {
          return `Fetching host "${parsed.hostname}" resolving to private/local IP "${rec.address}" is blocked for security.`;
        }
      }
    } catch {
      // Allow fetch itself to report DNS/network errors
    }
  }
  return null;
}

export async function runUnifiedWebFetch(
  settings: WebSearchSettings,
  input: {
    url: string;
    maxChars?: number;
  }
): Promise<WebFetchResponse> {
  const started = Date.now();
  const rawUrl = input.url.trim();
  if (!settings.enabled || !settings.enableWebFetch) {
    return {
      ok: false,
      url: rawUrl,
      content: '',
      truncated: false,
      latencyMs: 0,
      error: 'Unified web fetch is disabled in Phasor Settings -> Web Search.'
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return {
      ok: false,
      url: rawUrl,
      content: '',
      truncated: false,
      latencyMs: Date.now() - started,
      error: 'Invalid URL format.'
    };
  }

  const initialBlockErr = await assertSafeFetchUrl(parsed);
  if (initialBlockErr) {
    return {
      ok: false,
      url: rawUrl,
      content: '',
      truncated: false,
      latencyMs: Date.now() - started,
      error: initialBlockErr
    };
  }

  const timeoutMs = Math.max(3, Math.min(60, settings.timeoutSec ?? 15)) * 1000;
  const maxChars = Math.max(
    1000,
    Math.min(50000, input.maxChars ?? settings.maxFetchChars ?? 16000)
  );

  try {
    const MAX_REDIRECTS = 5;
    let currentUrl = parsed;
    let res: Response | null = null;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      res = await fetch(currentUrl.toString(), {
        headers: {
          'User-Agent': DEFAULT_USER_AGENT,
          Accept: 'text/html,application/xhtml+xml,text/plain,application/json;q=0.9,*/*;q=0.5',
          'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8'
        },
        redirect: 'manual',
        signal: AbortSignal.timeout(timeoutMs)
      });
      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        if (!location) break;
        if (hop === MAX_REDIRECTS) {
          return {
            ok: false,
            url: rawUrl,
            finalUrl: currentUrl.toString(),
            content: '',
            truncated: false,
            latencyMs: Date.now() - started,
            error: 'Too many HTTP redirects'
          };
        }
        let nextUrl: URL;
        try {
          nextUrl = new URL(location, currentUrl);
        } catch {
          return {
            ok: false,
            url: rawUrl,
            content: '',
            truncated: false,
            latencyMs: Date.now() - started,
            error: 'Invalid redirect URL'
          };
        }
        const redirectErr = await assertSafeFetchUrl(nextUrl);
        if (redirectErr) {
          return {
            ok: false,
            url: rawUrl,
            finalUrl: nextUrl.toString(),
            content: '',
            truncated: false,
            latencyMs: Date.now() - started,
            error: redirectErr
          };
        }
        currentUrl = nextUrl;
        continue;
      }
      break;
    }

    if (!res?.ok) {
      return {
        ok: false,
        url: rawUrl,
        finalUrl: res?.url || currentUrl.toString(),
        content: '',
        truncated: false,
        latencyMs: Date.now() - started,
        error: `HTTP ${res?.status ?? 0}`
      };
    }

    const contentType = res.headers.get('content-type') || '';
    const MAX_FETCH_BYTES = 2 * 1024 * 1024;
    let rawBody = '';
    if (res.body && typeof res.body.getReader === 'function') {
      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8', { fatal: false });
      let bytesRead = 0;
      try {
        while (bytesRead < MAX_FETCH_BYTES) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value) continue;
          const remaining = MAX_FETCH_BYTES - bytesRead;
          const chunk = value.byteLength > remaining ? value.subarray(0, remaining) : value;
          rawBody += decoder.decode(chunk, { stream: true });
          bytesRead += chunk.byteLength;
          if (bytesRead >= MAX_FETCH_BYTES) {
            await reader.cancel().catch(() => {});
            break;
          }
        }
        rawBody += decoder.decode();
      } finally {
        reader.releaseLock();
      }
    } else {
      rawBody = (await res.text()).slice(0, 1_500_000);
    }
    let title = '';
    let text = rawBody;

    if (/html|xml/i.test(contentType) || /<html[\s>]/i.test(rawBody.slice(0, 500))) {
      const parsedHtml = htmlToReadableText(rawBody);
      title = parsedHtml.title;
      text = parsedHtml.text;
    } else {
      text = rawBody.trim();
    }

    const truncated = text.length > maxChars;
    const content = truncated ? `${text.slice(0, maxChars)}\n\n...[truncated]` : text;

    return {
      ok: true,
      url: rawUrl,
      finalUrl: res.url,
      ...(title ? { title } : {}),
      contentType,
      content,
      truncated,
      latencyMs: Date.now() - started
    };
  } catch (err) {
    return {
      ok: false,
      url: rawUrl,
      content: '',
      truncated: false,
      latencyMs: Date.now() - started,
      error: err instanceof Error ? err.message : String(err)
    };
  }
}
