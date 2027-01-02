import type { WebSearchSettings } from '@phasor/protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  decodeHtmlEntities,
  htmlToReadableText,
  isBlockedFetchHost,
  parseBingHtmlResults,
  parseDuckDuckGoHtmlResults,
  resolveAutoProviderOrder,
  runUnifiedWebFetch,
  runUnifiedWebSearch
} from '../services/web-search.js';

const BASE_SETTINGS: WebSearchSettings = {
  enabled: true,
  provider: 'auto',
  maxResults: 6,
  timeoutSec: 15,
  enableWebFetch: true,
  maxFetchChars: 16000,
  tavilyApiKey: '',
  bochaApiKey: '',
  braveApiKey: '',
  keenableApiKey: '',
  searxngBaseUrl: ''
};

describe('Unified Web Search Service', () => {
  it('routes auto provider order preferring configured keys then keyless Bing/DuckDuckGo', () => {
    expect(resolveAutoProviderOrder(BASE_SETTINGS)).toEqual(['bing', 'duckduckgo']);
    expect(
      resolveAutoProviderOrder({
        ...BASE_SETTINGS,
        bochaApiKey: 'sk-bocha',
        tavilyApiKey: 'tvly-key',
        searxngBaseUrl: 'https://searx.example.com'
      })
    ).toEqual(['tavily', 'bocha', 'searxng', 'bing', 'duckduckgo']);
  });

  it('parses Bing and DuckDuckGo HTML results cleanly', () => {
    const bingHtml = `
      <ol id="b_results">
        <li class="b_algo">
          <h2><a href="https://example.com/ts">TypeScript <b>5.8</b> Release</a></h2>
          <div class="b_caption"><p>New type narrowing &amp; performance improvements.</p></div>
        </li>
      </ol>
    `;
    const bingItems = parseBingHtmlResults(bingHtml, 5);
    expect(bingItems).toHaveLength(1);
    expect(bingItems[0]).toMatchObject({
      title: 'TypeScript 5.8 Release',
      url: 'https://example.com/ts',
      snippet: 'New type narrowing & performance improvements.'
    });

    const ddgHtml = `
      <div class="result results_links">
        <a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Freact.dev%2Fblog">React Blog</a>
        <a class="result__snippet">Official React release announcements.</a>
      </div>
    `;
    const ddgItems = parseDuckDuckGoHtmlResults(ddgHtml, 5);
    expect(ddgItems).toHaveLength(1);
    expect(ddgItems[0]).toMatchObject({
      title: 'React Blog',
      url: 'https://react.dev/blog',
      snippet: 'Official React release announcements.'
    });
  });

  it('converts HTML to readable text and enforces SSRF host blocking on web fetch', async () => {
    const extracted = htmlToReadableText(
      '<html><head><title>Doc &amp; Guide</title><style>.a{color:red}</style></head><body><script>alert(1)</script><h1>Heading</h1><p>Hello world</p></body></html>'
    );
    expect(extracted.title).toBe('Doc & Guide');
    expect(extracted.text).toContain('## Heading');
    expect(extracted.text).toContain('Hello world');
    expect(extracted.text).not.toContain('alert(1)');

    expect(isBlockedFetchHost('localhost')).toBe(true);
    expect(isBlockedFetchHost('127.0.0.1')).toBe(true);
    expect(isBlockedFetchHost('169.254.169.254')).toBe(true);
    expect(isBlockedFetchHost('192.168.1.10')).toBe(true);
    expect(isBlockedFetchHost('example.com')).toBe(false);

    const blocked = await runUnifiedWebFetch(BASE_SETTINGS, {
      url: 'http://127.0.0.1:4318/api/health'
    });
    expect(blocked.ok).toBe(false);
    expect(blocked.error).toContain('blocked');

    const disabled = await runUnifiedWebSearch(
      { ...BASE_SETTINGS, enabled: false },
      { query: 'test' }
    );
    expect(disabled.ok).toBe(false);
    expect(disabled.providerUsed).toBe('disabled');

    // Out-of-range numeric HTML entities must not throw RangeError
    expect(decodeHtmlEntities('Hello &#9999999; &#x110000; &amp; world')).toBe('Hello   & world');
    // Extended named HTML entities (Bing snippets, weather temperatures, punctuation)
    expect(decodeHtmlEntities('1 天前&ensp;&middot;&ensp;24&deg;C &mdash; 多云&hellip;')).toBe(
      '1 天前 · 24°C — 多云…'
    );
    // Single-pass decoding avoids double-unescaping
    expect(decodeHtmlEntities('&amp;ensp; &amp;lt;')).toBe('&ensp; &lt;');
  });
});

describe('Keenable web search', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const stubFetch = (response: () => Response) => {
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => response());
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  };

  it('joins auto routing only when a key is configured', () => {
    expect(resolveAutoProviderOrder(BASE_SETTINGS)).not.toContain('keenable');
    expect(
      resolveAutoProviderOrder({
        ...BASE_SETTINGS,
        keenableApiKey: 'keen_test',
        searxngBaseUrl: 'https://searx.example.com'
      })
    ).toEqual(['searxng', 'keenable', 'bing', 'duckduckgo']);
  });

  it('searches the keyless endpoint when selected without a key', async () => {
    const fetchMock = stubFetch(() =>
      Response.json({
        results: [
          {
            title: ' TypeScript 5.8 ',
            url: 'https://example.com/ts',
            description: '',
            snippet: 'x'.repeat(600),
            published_at: '2026-12-01T00:00:00Z'
          },
          { title: 'No URL', snippet: 'skipped' }
        ]
      })
    );
    const res = await runUnifiedWebSearch(BASE_SETTINGS, {
      query: 'typescript',
      provider: 'keenable',
      maxResults: 3
    });
    expect(res).toMatchObject({ ok: true, providerUsed: 'keenable' });
    expect(res.results).toEqual([
      {
        title: 'TypeScript 5.8',
        url: 'https://example.com/ts',
        snippet: 'x'.repeat(500),
        source: 'keenable',
        publishedAt: '2026-12-01T00:00:00Z'
      }
    ]);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.keenable.ai/v1/search/public');
    expect(JSON.parse(String(init.body))).toEqual({ query: 'typescript', max_results: 3 });
    expect(init.headers).not.toHaveProperty('X-API-Key');
  });

  it('sends a configured key to the keyed endpoint and reports HTTP errors', async () => {
    const fetchMock = stubFetch(() => new Response('Rate limit exceeded', { status: 429 }));
    const res = await runUnifiedWebSearch(
      { ...BASE_SETTINGS, keenableApiKey: ' keen_test ' },
      { query: 'typescript', provider: 'keenable' }
    );
    expect(res.ok).toBe(false);
    expect(res.error).toContain('Keenable HTTP 429: Rate limit exceeded');

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.keenable.ai/v1/search');
    expect(init.headers).toMatchObject({ 'X-API-Key': 'keen_test' });
  });
});
