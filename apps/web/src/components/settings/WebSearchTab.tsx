import type { WebSearchProvider, WebSearchResponse } from '@phasor/protocol';
import {
  Check,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Loader2,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Zap
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, openExternalBrowserUrl } from '../../api';
import { useI18n } from '../../i18n';
import { usePhasorStore } from '../../store';

export function WebSearchTab() {
  const { locale } = useI18n();
  const isZh = locale === 'zh';
  const { settings, saveSettings } = usePhasorStore();

  const cfg = settings.webSearch ?? {
    enabled: true,
    provider: 'auto' as WebSearchProvider,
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

  const [tavilyKey, setTavilyKey] = useState(cfg.tavilyApiKey ?? '');
  const [bochaKey, setBochaKey] = useState(cfg.bochaApiKey ?? '');
  const [braveKey, setBraveKey] = useState(cfg.braveApiKey ?? '');
  const [keenableKey, setKeenableKey] = useState(cfg.keenableApiKey ?? '');
  const [searxngUrl, setSearxngUrl] = useState(cfg.searxngBaseUrl ?? '');
  const [showKeys, setShowKeys] = useState(false);
  const [savingKeys, setSavingKeys] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const [testQuery, setTestQuery] = useState(
    isZh ? 'TypeScript 最新版本特性' : 'TypeScript latest release'
  );
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<WebSearchResponse | null>(null);

  useEffect(() => {
    setTavilyKey(cfg.tavilyApiKey ?? '');
    setBochaKey(cfg.bochaApiKey ?? '');
    setBraveKey(cfg.braveApiKey ?? '');
    setKeenableKey(cfg.keenableApiKey ?? '');
    setSearxngUrl(cfg.searxngBaseUrl ?? '');
  }, [cfg.tavilyApiKey, cfg.bochaApiKey, cfg.braveApiKey, cfg.keenableApiKey, cfg.searxngBaseUrl]);

  const updateCfg = (patch: Partial<typeof cfg>) => {
    void saveSettings({
      webSearch: { ...cfg, ...patch }
    });
  };

  const handleSaveCredentials = async () => {
    setSavingKeys(true);
    try {
      await saveSettings({
        webSearch: {
          ...cfg,
          tavilyApiKey: tavilyKey.trim(),
          bochaApiKey: bochaKey.trim(),
          braveApiKey: braveKey.trim(),
          keenableApiKey: keenableKey.trim(),
          searxngBaseUrl: searxngUrl.trim()
        }
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2000);
    } finally {
      setSavingKeys(false);
    }
  };

  const handleRunTest = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = testQuery.trim();
    if (!q || testing) return;
    setTesting(true);
    setTestResult(null);
    try {
      const res = await api.queryWebSearch({
        query: q,
        maxResults: Math.min(5, cfg.maxResults || 6),
        provider: cfg.provider,
        bypassEnabledCheck: true
      });
      setTestResult(res);
    } catch (err) {
      setTestResult({
        ok: false,
        query: q,
        providerUsed: cfg.provider,
        latencyMs: 0,
        results: [],
        error: err instanceof Error ? err.message : String(err)
      });
    } finally {
      setTesting(false);
    }
  };

  const hasTavily = Boolean(cfg.hasTavilyApiKey || cfg.tavilyApiKey);
  const hasBocha = Boolean(cfg.hasBochaApiKey || cfg.bochaApiKey);
  const hasBrave = Boolean(cfg.hasBraveApiKey || cfg.braveApiKey);
  const hasKeenable = Boolean(cfg.hasKeenableApiKey || cfg.keenableApiKey);
  const hasSearxng = Boolean(cfg.searxngBaseUrl?.trim());

  const providerCards: Array<{
    id: WebSearchProvider;
    title: string;
    badge: string;
    badgeTone: 'emerald' | 'sky' | 'amber' | 'slate';
    desc: string;
  }> = [
    {
      id: 'auto',
      title: isZh ? '自动路由（推荐）' : 'Auto Route (Recommended)',
      badge: isZh ? '智能回退' : 'Smart',
      badgeTone: 'sky',
      desc: isZh
        ? '优先使用已配 Key 引擎（Tavily → 博查 → Brave → SearXNG → Keenable），否则自动使用免 Key Bing / DuckDuckGo'
        : 'Uses configured API engines first (Tavily -> Bocha -> Brave -> SearXNG -> Keenable), falling back to keyless Bing / DuckDuckGo'
    },
    {
      id: 'bing',
      title: 'Bing Web Search',
      badge: isZh ? '免 Key' : 'Keyless',
      badgeTone: 'emerald',
      desc: isZh
        ? '开箱即用，国内直连与海外网络均稳定，无需申请 API Key'
        : 'Works out of the box globally and in China with zero API key setup'
    },
    {
      id: 'duckduckgo',
      title: 'DuckDuckGo',
      badge: isZh ? '免 Key' : 'Keyless',
      badgeTone: 'emerald',
      desc: isZh
        ? '轻量隐私搜索接口，无需配置 Key（适合海外或已开代理环境）'
        : 'Lightweight privacy-focused search without an API key'
    },
    {
      id: 'tavily',
      title: 'Tavily AI Search',
      badge: hasTavily ? (isZh ? '已配置' : 'Ready') : isZh ? '需 Key' : 'API Key',
      badgeTone: hasTavily ? 'emerald' : 'slate',
      desc: isZh
        ? '专为 AI Agent 优化的搜索 API，支持高质量摘要与直出答案'
        : 'AI-native search API returning structured answers and clean snippets'
    },
    {
      id: 'bocha',
      title: isZh ? '博查 Bocha AI' : 'Bocha AI Search',
      badge: hasBocha ? (isZh ? '已配置' : 'Ready') : isZh ? '需 Key' : 'API Key',
      badgeTone: hasBocha ? 'emerald' : 'slate',
      desc: isZh
        ? '面向中文与全网的高质量实时 AI 搜索 API，响应快、摘要干净'
        : 'High-quality real-time Chinese & global AI web search API'
    },
    {
      id: 'brave',
      title: 'Brave Search API',
      badge: hasBrave ? (isZh ? '已配置' : 'Ready') : isZh ? '需 Key' : 'API Key',
      badgeTone: hasBrave ? 'emerald' : 'slate',
      desc: isZh
        ? '独立搜索引擎索引，适合技术文档与海外资料检索'
        : 'Independent web index API with fast structured results'
    },
    {
      id: 'keenable',
      title: 'Keenable',
      badge: hasKeenable ? (isZh ? '已配置' : 'Ready') : isZh ? '免 Key' : 'Keyless',
      badgeTone: 'emerald',
      desc: isZh
        ? '面向 AI Agent 的搜索 API，无需 Key 即可使用，填写 Key 可提高速率限制'
        : 'Search API built for AI agents. Works without a key; a key raises the rate limits'
    },
    {
      id: 'searxng',
      title: isZh ? 'SearXNG（自托管）' : 'SearXNG (Self-Hosted)',
      badge: hasSearxng ? (isZh ? '已配置' : 'Ready') : isZh ? '需地址' : 'URL',
      badgeTone: hasSearxng ? 'emerald' : 'slate',
      desc: isZh
        ? '对接你自建的 SearXNG JSON 接口，完全私有可控'
        : 'Connect to your self-hosted SearXNG JSON search instance'
    }
  ];

  const badgeClassMap = {
    emerald: 'bg-emerald-50 text-emerald-700',
    sky: 'bg-sky-50 text-sky-700',
    amber: 'bg-amber-50 text-amber-700',
    slate: 'bg-slate-100 text-slate-500'
  };

  return (
    <div className="space-y-6 text-xs">
      {/* Header */}
      <div>
        <h3 className="text-base font-bold text-slate-900">
          {isZh ? '统一实时联网搜索' : 'Unified Real-Time Web Search'}
        </h3>
        <p className="mt-0.5 text-[11px] text-slate-500">
          {isZh
            ? '通过 Phasor 内置 MCP (phasor-workbench) 与引擎工具，为 Claude、Codex、Antigravity、Gemini、DeepSeek Harness、OpenCode 等所有智能体统一提供实时联网搜索与网页正文抓取。'
            : 'Provides unified real-time web search (phasor_web_search) and webpage reading (phasor_web_fetch) to all connected agents via Phasor built-in MCP and native runners.'}
        </p>
      </div>

      {/* Master Switches */}
      <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
        <div className="flex items-center justify-between gap-4 p-4">
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-600">
              <Search className="h-3.5 w-3.5" />
            </div>
            <div>
              <div className="font-semibold text-slate-900">
                {isZh
                  ? '启用统一实时联网搜索 (phasor_web_search)'
                  : 'Enable Unified Web Search (phasor_web_search)'}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                {isZh
                  ? '开启后，所有接入 Phasor 的智能体均可实时检索互联网资料（即便是使用第三方中转模型或无内置搜索的引擎）'
                  : 'Allow all agents in Phasor to search the live web, including third-party provider models and keyless engines'}
              </div>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={cfg.enabled}
            onClick={() => updateCfg({ enabled: !cfg.enabled })}
            className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
              cfg.enabled ? 'bg-slate-900' : 'bg-slate-200'
            }`}
          >
            <span
              className={`block h-4 w-4 translate-y-0.5 rounded-full bg-white shadow transition-transform ${
                cfg.enabled ? 'translate-x-4.5' : 'translate-x-0.5'
              }`}
            />
          </button>
        </div>

        <div className="flex items-center justify-between gap-4 p-4">
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <Globe className="h-3.5 w-3.5" />
            </div>
            <div>
              <div className="font-semibold text-slate-900">
                {isZh
                  ? '启用网页正文抓取 (phasor_web_fetch)'
                  : 'Enable Webpage Content Fetch (phasor_web_fetch)'}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                {isZh
                  ? '允许智能体抓取公开网页并自动清洗为精简正文，内置私网/本机 SSRF 防护'
                  : 'Let agents fetch public http/https pages as clean readable text with built-in private-network SSRF protection'}
              </div>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={cfg.enableWebFetch}
            onClick={() => updateCfg({ enableWebFetch: !cfg.enableWebFetch })}
            className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
              cfg.enableWebFetch ? 'bg-slate-900' : 'bg-slate-200'
            }`}
          >
            <span
              className={`block h-4 w-4 translate-y-0.5 rounded-full bg-white shadow transition-transform ${
                cfg.enableWebFetch ? 'translate-x-4.5' : 'translate-x-0.5'
              }`}
            />
          </button>
        </div>
      </div>

      {/* Search Engine Selection */}
      <div className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-sky-600" />
          <span className="text-sm font-semibold text-slate-900">
            {isZh ? '搜索引擎与路由策略' : 'Search Engine & Routing'}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {providerCards.map((card) => {
            const active = cfg.provider === card.id;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => updateCfg({ provider: card.id })}
                className={`flex flex-col items-start gap-1.5 rounded-xl border p-3 text-left transition ${
                  active
                    ? 'border-sky-500 bg-sky-50/40 ring-1 ring-sky-500/20'
                    : 'border-slate-200/80 bg-white hover:border-slate-300 hover:bg-slate-50/50'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">{card.title}</span>
                  <span
                    className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${badgeClassMap[card.badgeTone]}`}
                  >
                    {card.badge}
                  </span>
                </div>
                <p className="text-[11px] leading-relaxed text-slate-500">{card.desc}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Optional API Keys & Tuning */}
      <div className="space-y-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-slate-600" />
            <span className="text-sm font-semibold text-slate-900">
              {isZh ? '搜索引擎凭据与参数（可选）' : 'Provider Credentials & Tuning (Optional)'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowKeys((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
            >
              {showKeys ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
              {showKeys ? (isZh ? '隐藏密钥' : 'Hide') : isZh ? '显示密钥' : 'Show'}
            </button>
            <button
              type="button"
              onClick={() => void handleSaveCredentials()}
              disabled={savingKeys}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {savingKeys ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : savedNotice ? (
                <Check className="h-3 w-3 text-emerald-400" />
              ) : (
                <Save className="h-3 w-3" />
              )}
              {savedNotice ? (isZh ? '已加密保存' : 'Saved') : isZh ? '保存凭据' : 'Save Keys'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-3 sm:grid-cols-2">
          <div>
            <label className="block font-medium text-slate-700">Tavily API Key</label>
            <input
              type={showKeys ? 'text' : 'password'}
              value={tavilyKey}
              onChange={(e) => setTavilyKey(e.target.value)}
              placeholder="tvly-..."
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-1.5 font-mono text-xs text-slate-800 outline-none focus:border-sky-400 focus:bg-white"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700">
              {isZh ? '博查 Bocha API Key' : 'Bocha API Key'}
            </label>
            <input
              type={showKeys ? 'text' : 'password'}
              value={bochaKey}
              onChange={(e) => setBochaKey(e.target.value)}
              placeholder="sk-..."
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-1.5 font-mono text-xs text-slate-800 outline-none focus:border-sky-400 focus:bg-white"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700">Brave Search API Key</label>
            <input
              type={showKeys ? 'text' : 'password'}
              value={braveKey}
              onChange={(e) => setBraveKey(e.target.value)}
              placeholder="BSA..."
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-1.5 font-mono text-xs text-slate-800 outline-none focus:border-sky-400 focus:bg-white"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700">
              {isZh ? 'Keenable API Key（可选）' : 'Keenable API Key (optional)'}
            </label>
            <input
              type={showKeys ? 'text' : 'password'}
              value={keenableKey}
              onChange={(e) => setKeenableKey(e.target.value)}
              placeholder="keen_..."
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-1.5 font-mono text-xs text-slate-800 outline-none focus:border-sky-400 focus:bg-white"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700">SearXNG Base URL</label>
            <input
              type="text"
              value={searxngUrl}
              onChange={(e) => setSearxngUrl(e.target.value)}
              placeholder="https://searx.example.com"
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-1.5 font-mono text-xs text-slate-800 outline-none focus:border-sky-400 focus:bg-white"
            />
          </div>
        </div>

        {/* Numeric Tuning */}
        <div className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-3 sm:grid-cols-3">
          <div>
            <label className="block font-medium text-slate-700">
              {isZh ? '单次最大结果数' : 'Max Results per Query'}
            </label>
            <input
              type="number"
              min={1}
              max={20}
              value={cfg.maxResults}
              onChange={(e) =>
                updateCfg({ maxResults: Math.max(1, Math.min(20, Number(e.target.value) || 6)) })
              }
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-sky-400"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700">
              {isZh ? '请求超时（秒）' : 'Timeout (seconds)'}
            </label>
            <input
              type="number"
              min={3}
              max={60}
              value={cfg.timeoutSec}
              onChange={(e) =>
                updateCfg({ timeoutSec: Math.max(3, Math.min(60, Number(e.target.value) || 15)) })
              }
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-sky-400"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700">
              {isZh ? '抓取正文上限（字符）' : 'Max Fetch Length (chars)'}
            </label>
            <input
              type="number"
              min={1000}
              max={50000}
              step={1000}
              value={cfg.maxFetchChars}
              onChange={(e) =>
                updateCfg({
                  maxFetchChars: Math.max(1000, Math.min(50000, Number(e.target.value) || 16000))
                })
              }
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-sky-400"
            />
          </div>
        </div>

        <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
          <span>
            {isZh
              ? '所有搜索 API Key 均使用本机密钥库加密存储，绝不上传或写入日志。'
              : 'All search API keys are encrypted locally at rest and never uploaded or logged.'}
          </span>
        </div>
      </div>

      {/* Live Search Test */}
      <div className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs">
        <div className="flex items-center gap-2">
          <Zap className="h-4 w-4 text-amber-500" />
          <span className="text-sm font-semibold text-slate-900">
            {isZh ? '实时连通性测试' : 'Live Search Test'}
          </span>
        </div>

        <form onSubmit={(e) => void handleRunTest(e)} className="flex gap-2">
          <input
            type="text"
            value={testQuery}
            onChange={(e) => setTestQuery(e.target.value)}
            placeholder={isZh ? '输入测试关键词，例如：React 19 新特性' : 'Enter a test query...'}
            className="flex-1 rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-xs text-slate-800 outline-none focus:border-sky-400 focus:bg-white"
          />
          <button
            type="submit"
            disabled={testing || !testQuery.trim()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-sky-700 disabled:opacity-50"
          >
            {testing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Search className="h-3.5 w-3.5" />
            )}
            {isZh ? '测试搜索' : 'Test Search'}
          </button>
        </form>

        {testResult && (
          <div className="space-y-2.5 rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-2">
                <span
                  className={`rounded-full px-2 py-0.5 font-semibold ${
                    testResult.ok ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
                  }`}
                >
                  {testResult.ok ? (isZh ? '搜索成功' : 'Success') : isZh ? '搜索失败' : 'Failed'}
                </span>
                <span className="font-mono text-slate-600">{testResult.providerUsed}</span>
                <span className="font-mono text-slate-400">{testResult.latencyMs}ms</span>
              </div>
              {testResult.ok && (
                <span className="text-slate-500">
                  {testResult.results.length} {isZh ? '条结果' : 'results'}
                </span>
              )}
            </div>

            {testResult.error && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] text-rose-700">
                {testResult.error}
              </div>
            )}

            {testResult.answer && (
              <div className="rounded-lg border border-sky-200/80 bg-sky-50/70 px-3 py-2 text-[11.5px] leading-relaxed text-sky-950">
                {testResult.answer}
              </div>
            )}

            {testResult.results.length > 0 && (
              <div className="divide-y divide-slate-200/70 rounded-lg border border-slate-200/80 bg-white">
                {testResult.results.map((item, idx) => (
                  <div key={`${item.url}-${idx}`} className="px-3 py-2">
                    <button
                      type="button"
                      onClick={() => void openExternalBrowserUrl(item.url)}
                      className="inline-flex items-center gap-1 text-left font-semibold text-sky-700 hover:underline"
                    >
                      <span>{item.title}</span>
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </button>
                    <div className="mt-0.5 truncate font-mono text-[10px] text-slate-400">
                      {item.url}
                    </div>
                    {item.snippet && (
                      <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-slate-600">
                        {item.snippet}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
