import type {
  ActivePluginTheme,
  MarketplacePluginEntry,
  PluginCategory,
  PluginPackageResult,
  PluginRegistrySource,
  RuntimePluginInfo,
  ScaffoldPluginTemplate
} from '@phasor/protocol';
import {
  Check,
  Code2,
  Download,
  ExternalLink,
  FolderOpen,
  GitPullRequest,
  HeartHandshake,
  Info,
  Package,
  PackageCheck,
  Palette,
  Plus,
  RefreshCw,
  Rss,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Store,
  Trash2,
  Wand2,
  X
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, openExternalBrowserUrl } from '../../api';
import { useI18n } from '../../i18n';
import { usePhasorStore } from '../../store';
import { PluginBrandIcon } from '../PluginBrandIcon';
import {
  AuthorAvatarChip,
  PluginDetailDrawer,
  PluginPublishModal,
  PluginRegistriesPanel
} from './PluginCommunityPanels';

function pickText(
  val: string | { zh: string; en: string } | undefined | null,
  isZh: boolean
): string {
  if (!val) return '';
  if (typeof val === 'string') return val;
  return isZh ? val.zh || val.en : val.en || val.zh;
}

const CATEGORY_LABELS: Record<PluginCategory | 'all', { zh: string; en: string }> = {
  all: { zh: '全部', en: 'All' },
  'task-source': { zh: '任务源同步', en: 'Task Sources' },
  'mcp-tools': { zh: 'MCP 工具', en: 'MCP Tools' },
  'agent-pack': { zh: 'Agent 引擎包', en: 'Agent Packs' },
  skills: { zh: 'Skills / 专家', en: 'Skills & Specialists' },
  automation: { zh: '工作流自动化', en: 'Automation' },
  'ui-panel': { zh: 'UI 面板', en: 'UI Panels' },
  theme: { zh: '主题外观', en: 'Themes' }
};

const CATEGORY_BADGE_CLASSES: Record<PluginCategory, string> = {
  'task-source': 'border-sky-200/70 bg-sky-50/85 text-sky-700',
  'mcp-tools': 'border-indigo-200/70 bg-indigo-50/85 text-indigo-700',
  'agent-pack': 'border-emerald-200/70 bg-emerald-50/85 text-emerald-700',
  skills: 'border-amber-200/70 bg-amber-50/85 text-amber-700',
  automation: 'border-rose-200/70 bg-rose-50/85 text-rose-700',
  'ui-panel': 'border-cyan-200/70 bg-cyan-50/85 text-cyan-700',
  theme: 'border-violet-200/70 bg-violet-50/85 text-violet-700'
};

export function PluginsHubTab() {
  const {
    pluginsRevision,
    selectedTaskId,
    tasks,
    settings,
    bootstrap,
    saveSettings,
    closeSettings,
    insertTextIntoComposer
  } = usePhasorStore();
  const { locale } = useI18n();
  const isZh = locale === 'zh';

  const [tab, setTab] = useState<'marketplace' | 'installed' | 'dev'>('marketplace');
  const [category, setCategory] = useState<PluginCategory | 'all'>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'official' | 'third-party'>('all');
  const [search, setSearch] = useState('');
  const [showRegistries, setShowRegistries] = useState(false);

  const [pluginsDir, setPluginsDir] = useState('');
  const [installed, setInstalled] = useState<RuntimePluginInfo[]>([]);
  const [marketplace, setMarketplace] = useState<MarketplacePluginEntry[]>([]);
  const [registries, setRegistries] = useState<PluginRegistrySource[]>([]);
  const [activeThemes, setActiveThemes] = useState<ActivePluginTheme[]>([]);
  const [loading, setLoading] = useState(false);
  const [installingId, setInstallingId] = useState<string | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [packagingId, setPackagingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [detailEntry, setDetailEntry] = useState<MarketplacePluginEntry | null>(null);
  const [publishResult, setPublishResult] = useState<PluginPackageResult | null>(null);
  const [configDraft, setConfigDraft] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // AI Plugin Builder quick idea state
  const [aiIdea, setAiIdea] = useState('');

  // Local 1-click scaffolder form state (supports Zero-Code & Full-Stack modes)
  const [scafMode, setScafMode] = useState<'zero-code' | 'full-code'>('zero-code');
  const [scafId, setScafId] = useState('com.community.my-pack');
  const [scafName, setScafName] = useState('');
  const [scafDesc, setScafDesc] = useState('');
  const [scafTemplate, setScafTemplate] = useState<ScaffoldPluginTemplate>('skill-pack');
  const [scafScope, setScafScope] = useState<'global' | 'workspace'>('global');
  const [scafHandle, setScafHandle] = useState('');
  const [scafSlashCmd, setScafSlashCmd] = useState('');
  const [scafPrompt, setScafPrompt] = useState('');
  const [themeBg, setThemeBg] = useState('#edf4fa');
  const [themeCard, setThemeCard] = useState('#ffffff');
  const [themeAccent, setThemeAccent] = useState('#0284c7');
  const [scaffolding, setScaffolding] = useState(false);

  // Manual local folder / zip URL import state
  const [importPathOrUrl, setImportPathOrUrl] = useState('');
  const [importSha256, setImportSha256] = useState('');
  const [importing, setImporting] = useState(false);

  const activeTask = tasks.find((t) => t.id === selectedTaskId);
  const defaultWorkspacePath = activeTask?.repoPath || settings.projects[0]?.repoPath || '';
  const activePluginThemeId = settings.general.activePluginThemeId ?? null;

  const loadData = useCallback(async (refreshRemote = false) => {
    setLoading(true);
    try {
      const [instRes, marketRes, regRes, themeRes] = await Promise.all([
        api.listInstalledPlugins(),
        api.getPluginMarketplace(refreshRemote),
        api.listPluginRegistries(),
        api.listPluginThemes()
      ]);
      setPluginsDir(instRes.pluginsDir);
      setInstalled(instRes.plugins);
      setMarketplace(marketRes.plugins);
      setRegistries(regRes);
      setActiveThemes(themeRes);
    } catch (err) {
      setNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : String(err)
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData(false);
  }, [loadData, pluginsRevision]);

  const installedById = useMemo(
    () => new Map(installed.map((item) => [item.id, item])),
    [installed]
  );

  const hasThirdPartyEntries = useMemo(
    () => marketplace.some((e) => e.registrySource?.official === false),
    [marketplace]
  );

  const q = search.trim().toLowerCase();

  const filteredMarketplace = useMemo(() => {
    return marketplace.filter((entry) => {
      if (category !== 'all' && !entry.categories.includes(category)) return false;
      const isOff = entry.registrySource?.official !== false;
      if (sourceFilter === 'official' && !isOff) return false;
      if (sourceFilter === 'third-party' && isOff) return false;
      if (!q) return true;
      const name = `${pickText(entry.name, true)} ${pickText(entry.name, false)}`.toLowerCase();
      const desc =
        `${pickText(entry.description, true)} ${pickText(entry.description, false)}`.toLowerCase();
      const tags = (entry.tags ?? []).join(' ').toLowerCase();
      return (
        entry.id.toLowerCase().includes(q) ||
        name.includes(q) ||
        desc.includes(q) ||
        tags.includes(q) ||
        entry.author.name.toLowerCase().includes(q)
      );
    });
  }, [marketplace, category, sourceFilter, q]);

  const filteredInstalled = useMemo(() => {
    return installed.filter((pl) => {
      if (category !== 'all' && !pl.manifest.categories.includes(category)) {
        return false;
      }
      if (!q) return true;
      const name =
        `${pickText(pl.manifest.name, true)} ${pickText(pl.manifest.name, false)}`.toLowerCase();
      const desc =
        `${pickText(pl.manifest.description, true)} ${pickText(pl.manifest.description, false)}`.toLowerCase();
      return pl.id.toLowerCase().includes(q) || name.includes(q) || desc.includes(q);
    });
  }, [installed, category, q]);

  const handleInstallFromStore = async (entry: MarketplacePluginEntry) => {
    setInstallingId(entry.id);
    setNotice(null);
    try {
      const created = await api.installPlugin({
        marketplaceId: entry.id,
        trustPermissions: true
      });
      await loadData(false);
      setTab('installed');
      if (created.manifest.configSchema.length > 0) {
        setEditingId(created.id);
        setConfigDraft(created.config ?? {});
      }
      setNotice({
        kind: 'ok',
        text: isZh
          ? `已安装「${pickText(entry.name, true)}」v${entry.version}`
          : `Installed ${pickText(entry.name, false)} v${entry.version}`
      });
    } catch (err) {
      setNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : String(err)
      });
    } finally {
      setInstallingId(null);
    }
  };

  const handleApplyPluginTheme = async (themeKey: string | null) => {
    try {
      await saveSettings({
        general: {
          ...settings.general,
          activePluginThemeId: themeKey
        }
      });
      setNotice({
        kind: 'ok',
        text: themeKey
          ? isZh
            ? '已切换插件主题配色'
            : 'Applied plugin theme palette'
          : isZh
            ? '已恢复默认白瓷主题'
            : 'Restored default porcelain theme'
      });
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    }
  };

  const handlePackageForPr = async (pl: RuntimePluginInfo) => {
    setPackagingId(pl.id);
    setNotice(null);
    try {
      const res = await api.packageLocalPlugin(pl.id);
      setPublishResult(res);
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setPackagingId(null);
    }
  };

  const handleLaunchAiPluginBuilder = () => {
    const idea = aiIdea.trim();
    if (!idea) return;
    if (!activeTask) {
      setNotice({
        kind: 'err',
        text: isZh
          ? '请先在左侧打开或新建一个任务会话，再让 AI 帮你生成插件。'
          : 'Select or create an active chat task first to build a plugin with AI.'
      });
      return;
    }
    const targetRoot = pluginsDir || '~/.phasor/plugins';
    const prompt = [
      `请帮我在本地热加载插件目录（${targetRoot}）直接开发并启用一个完整的 Phasor 插件，需求如下：`,
      `【插件想法】${idea}`,
      '',
      '【开发规范要求】',
      '1. 生成标准 phasor-plugin.json（包含中英双语 name/description、最小化 permissions、icon: "./icon.svg" 及对应的 contributes 槽位）。',
      '2. 生成美观的矢量 icon.svg（白瓷浅色风格，无 script/事件属性）。',
      '3. 若是纯主题/专家/Skill 类需求，优先做成「零代码声明式插件」（不写 index.mjs）；若需要实时逻辑或 UI 面板，请使用 index.mjs（ctx.workspace / ctx.http）+ 浅瓷光学蓝风格的 ui/index.html（通过 window.parent.postMessage({ type: "phasor-plugin:rpc", requestId, toolName, args }) 调工具）。',
      '4. 写完后自动校验 JSON 与语法，提醒我可以直接在设置 → 插件市场 → 已安装里热加载试用，并用「打包 & 发 PR」按钮一键上架社区。'
    ].join('\n');
    insertTextIntoComposer(activeTask.id, prompt);
    closeSettings();
  };

  const handleToggleEnabled = async (pl: RuntimePluginInfo) => {
    try {
      await api.updatePluginState(pl.id, { enabled: !pl.enabled });
      await loadData(false);
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    }
  };

  const handleTrustWorkspacePlugin = async (pl: RuntimePluginInfo) => {
    try {
      await api.updatePluginState(pl.id, { trusted: true, enabled: true });
      await loadData(false);
      setNotice({
        kind: 'ok',
        text: isZh ? `已信任并启用工作区插件 ${pl.id}` : `Trusted and enabled ${pl.id}`
      });
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    }
  };

  const handleSaveConfig = async (pl: RuntimePluginInfo) => {
    try {
      await api.updatePluginState(pl.id, { config: configDraft });
      setEditingId(null);
      await loadData(false);
      setNotice({
        kind: 'ok',
        text: isZh ? '插件配置已加密保存' : 'Plugin settings saved securely'
      });
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    }
  };

  const handleSyncTasks = async (pl: RuntimePluginInfo) => {
    setSyncingId(pl.id);
    setNotice(null);
    try {
      const res = await api.syncTaskPlugin(pl.id);
      await Promise.all([loadData(false), bootstrap()]);
      setNotice({ kind: 'ok', text: res.detail });
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setSyncingId(null);
    }
  };

  const handleUninstall = async (pl: RuntimePluginInfo) => {
    try {
      await api.uninstallPlugin(pl.id);
      if (editingId === pl.id) setEditingId(null);
      if (activePluginThemeId?.startsWith(`${pl.id}:`)) {
        await saveSettings({
          general: { ...settings.general, activePluginThemeId: null }
        });
      }
      await loadData(false);
      setNotice({
        kind: 'ok',
        text: isZh ? `已移除插件 ${pl.id}` : `Removed plugin ${pl.id}`
      });
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    }
  };

  const handleScaffold = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scafId.trim() || !scafName.trim()) return;
    setScaffolding(true);
    setNotice(null);
    try {
      const created = await api.scaffoldLocalPlugin({
        id: scafId.trim().toLowerCase(),
        name: scafName.trim(),
        description: scafDesc.trim(),
        authorName: 'Local Developer',
        template: scafTemplate,
        scope: scafScope,
        ...(scafScope === 'workspace' && defaultWorkspacePath
          ? { workspacePath: defaultWorkspacePath }
          : {}),
        ...(scafTemplate === 'skill-pack'
          ? {
              ...(scafHandle.trim() ? { specialistHandle: scafHandle.trim() } : {}),
              ...(scafSlashCmd.trim() ? { slashCommand: scafSlashCmd.trim() } : {}),
              ...(scafPrompt.trim() ? { specialistPrompt: scafPrompt.trim() } : {})
            }
          : {}),
        ...(scafTemplate === 'theme-pack'
          ? {
              themeTokens: {
                '--surface-bg': themeBg,
                '--surface-card': themeCard,
                '--surface-panel': 'rgba(255, 255, 255, 0.92)',
                '--phasor-accent': themeAccent
              }
            }
          : {})
      });
      await loadData(false);
      setTab('installed');
      setNotice({
        kind: 'ok',
        text: isZh
          ? `已在 ${created.installDir} 生成插件并热加载启用！可立即试用或点击「打包 & 发 PR」分享给社区。`
          : `Scaffolded and hot-loaded plugin at ${created.installDir}`
      });
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setScaffolding(false);
    }
  };

  const handleManualImport = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = importPathOrUrl.trim();
    if (!raw) return;
    setImporting(true);
    setNotice(null);
    try {
      const isUrl = /^https?:\/\//i.test(raw);
      await api.installPlugin(
        isUrl
          ? {
              archiveUrl: raw,
              ...(importSha256.trim() ? { expectedSha256: importSha256.trim() } : {}),
              trustPermissions: true
            }
          : { localPath: raw, trustPermissions: true }
      );
      setImportPathOrUrl('');
      setImportSha256('');
      await loadData(false);
      setTab('installed');
      setNotice({
        kind: 'ok',
        text: isZh ? '外部插件导入并启用成功' : 'Plugin imported and enabled'
      });
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">
            {isZh ? '插件社区与开发者中心' : 'Plugin Community & Developer Studio'}
          </h3>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {isZh
              ? '探索官方精选与第三方订阅源扩展：支持零代码主题/专家包、用 AI 5 分钟写插件、一键打包校验发 PR 上架。'
              : 'Discover official & subscribed community plugins: zero-code themes/specialists, AI plugin builder, and 1-click PR packager.'}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              openExternalBrowserUrl(
                'https://github.com/emo-xiaoyu/Phasor/blob/main/marketplace/WISHLIST.md'
              )
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200/80 bg-amber-50/70 px-2.5 py-1.5 text-[11px] font-medium text-amber-800 transition hover:bg-amber-100/80"
          >
            <HeartHandshake className="h-3.5 w-3.5 text-amber-600" />
            <span>{isZh ? '插件许愿池' : 'Wishlist'}</span>
            <ExternalLink className="h-3 w-3 text-amber-500" />
          </button>
          <button
            type="button"
            onClick={() => setShowRegistries((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-medium transition ${
              showRegistries
                ? 'border-sky-300 bg-sky-50 text-sky-700'
                : 'border-slate-200/90 bg-white text-slate-600 hover:border-sky-200 hover:bg-sky-50/50 hover:text-sky-700'
            }`}
          >
            <Rss className="h-3.5 w-3.5 text-sky-600" />
            <span>
              {isZh ? `订阅源 (${registries.length + 1})` : `Sources (${registries.length + 1})`}
            </span>
          </button>
          <button
            type="button"
            onClick={() =>
              openExternalBrowserUrl(
                'https://github.com/emo-xiaoyu/Phasor/blob/main/marketplace/CONTRIBUTING.md'
              )
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-600 transition hover:border-sky-200 hover:bg-sky-50/50 hover:text-sky-700"
          >
            <GitPullRequest className="h-3.5 w-3.5 text-sky-600" />
            <span>{isZh ? '上架指南' : 'Submit PR'}</span>
            <ExternalLink className="h-3 w-3 text-slate-400" />
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadData(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-600 transition hover:border-sky-200 hover:bg-sky-50/50 hover:text-sky-700 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-sky-600 ${loading ? 'animate-spin' : ''}`} />
            <span>{isZh ? '刷新' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {/* Collapsible Third-Party Registry Subscriptions */}
      {showRegistries && (
        <PluginRegistriesPanel
          registries={registries}
          isZh={isZh}
          onChanged={() => loadData(false)}
        />
      )}

      {/* Mode Switcher + Search */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-xl border border-slate-200/75 bg-slate-100/75 p-1 text-xs">
          <button
            type="button"
            onClick={() => setTab('marketplace')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
              tab === 'marketplace'
                ? 'bg-white text-sky-700 shadow-2xs ring-1 ring-slate-200/70'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Store
              className={`h-3.5 w-3.5 ${tab === 'marketplace' ? 'text-sky-600' : 'text-slate-400'}`}
            />
            <span>
              {isZh ? `社区商店 · ${marketplace.length}` : `Store · ${marketplace.length}`}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setTab('installed')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
              tab === 'installed'
                ? 'bg-white text-sky-700 shadow-2xs ring-1 ring-slate-200/70'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Package
              className={`h-3.5 w-3.5 ${tab === 'installed' ? 'text-sky-600' : 'text-slate-400'}`}
            />
            <span>{isZh ? `已安装 · ${installed.length}` : `Installed · ${installed.length}`}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('dev')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
              tab === 'dev'
                ? 'bg-white text-sky-700 shadow-2xs ring-1 ring-slate-200/70'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Code2 className={`h-3.5 w-3.5 ${tab === 'dev' ? 'text-sky-600' : 'text-slate-400'}`} />
            <span>{isZh ? '创造插件（AI / 零代码）' : 'Create (AI / Zero-Code)'}</span>
          </button>
        </div>

        {tab !== 'dev' && (
          <div className="relative w-64">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isZh ? '搜索插件、标签、作者...' : 'Search plugins, tags, authors...'}
              className="w-full rounded-xl border border-slate-200/90 bg-white py-1.5 pr-3 pl-8 text-xs outline-none transition focus:border-sky-400 focus:ring-2 focus:ring-sky-500/10"
            />
          </div>
        )}
      </div>

      {/* Category & Source Pills */}
      {tab !== 'dev' && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(Object.keys(CATEGORY_LABELS) as Array<PluginCategory | 'all'>).map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`rounded-full border px-3 py-1 text-[11px] font-medium transition ${
                    active
                      ? 'border-sky-200 bg-sky-50 font-semibold text-sky-700 shadow-[0_1px_2px_rgba(14,165,233,0.12)]'
                      : 'border-slate-200/80 bg-white text-slate-600 hover:border-sky-200/80 hover:bg-sky-50/40 hover:text-sky-700'
                  }`}
                >
                  {isZh ? CATEGORY_LABELS[cat].zh : CATEGORY_LABELS[cat].en}
                </button>
              );
            })}
          </div>

          {tab === 'marketplace' && hasThirdPartyEntries && (
            <div className="inline-flex items-center rounded-lg border border-slate-200/80 bg-white p-0.5 text-[10.5px]">
              {(
                [
                  ['all', isZh ? '全部源' : 'All'],
                  ['official', isZh ? '官方' : 'Official'],
                  ['third-party', isZh ? '第三方源' : '3rd-Party']
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSourceFilter(id)}
                  className={`rounded-md px-2 py-0.5 font-medium transition ${
                    sourceFilter === id
                      ? 'bg-sky-50 text-sky-700'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Notice Banner */}
      {notice && (
        <div
          className={`flex items-center justify-between rounded-xl border px-3 py-2 text-[11px] ${
            notice.kind === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* TAB 1: COMMUNITY MARKETPLACE */}
      {tab === 'marketplace' && (
        <div className="space-y-3">
          {/* Community Spotlight Banner */}
          {category === 'all' && !q && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-200/75 bg-gradient-to-r from-sky-50/90 via-white to-indigo-50/60 px-4 py-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-100/90 text-sky-600">
                  <Sparkles className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-[12.5px] font-bold text-slate-900">
                    {isZh
                      ? '用 AI 5 分钟造一个你的专属插件，一键打包上架 Phasor 社区'
                      : 'Build a custom plugin with AI in 5 minutes and publish to Phasor Community'}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {isZh
                      ? '支持零代码主题/专家包与沙盒面板，也可订阅第三方团队插件源'
                      : 'Supports zero-code themes & specialists, sandboxed UI panels, and custom team registries'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTab('dev')}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-sky-600 px-3 py-1.5 text-[11px] font-semibold text-white shadow-[0_2px_8px_-2px_rgba(2,132,199,0.4)] transition hover:bg-sky-500"
              >
                <Wand2 className="h-3.5 w-3.5" />
                <span>{isZh ? '去创造插件' : 'Build a Plugin'}</span>
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {filteredMarketplace.map((entry) => {
              const inst = installedById.get(entry.id);
              const busy = installingId === entry.id;
              const hasUpdate = Boolean(inst?.updateAvailableVersion);
              const isOfficial = entry.registrySource?.official !== false;
              return (
                <div
                  key={entry.id}
                  onClick={() => setDetailEntry(entry)}
                  className="group flex cursor-pointer flex-col justify-between rounded-2xl border border-slate-200/85 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition hover:border-sky-200/90 hover:shadow-[0_8px_22px_-12px_rgba(14,165,233,0.22)]"
                >
                  <div>
                    <div className="flex items-start gap-3">
                      <PluginBrandIcon
                        pluginId={entry.id}
                        categories={entry.categories}
                        iconSvg={entry.iconSvg}
                        size={40}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-[13px] font-semibold text-slate-900">
                            {pickText(entry.name, isZh)}
                          </span>
                          <span className="rounded-md bg-slate-100/90 px-1.5 py-0.5 font-mono text-[10px] text-slate-500">
                            v{entry.version}
                          </span>
                          {entry.verified ? (
                            <span className="inline-flex items-center gap-0.5 rounded-full border border-sky-200/70 bg-sky-50/90 px-2 py-0.5 text-[10px] font-medium text-sky-700">
                              <ShieldCheck className="h-3 w-3" />
                              <span>{isZh ? '已审核' : 'Verified'}</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-0.5 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700">
                              <Rss className="h-3 w-3" />
                              <span>
                                {entry.registrySource?.name || (isZh ? '第三方源' : '3rd-Party')}
                              </span>
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                          <AuthorAvatarChip name={entry.author.name} github={entry.author.github} />
                          {!isOfficial && (
                            <span className="font-mono text-[9.5px] text-amber-600">
                              {entry.id}
                            </span>
                          )}
                          {entry.themeSwatches && entry.themeSwatches.length > 0 && (
                            <span className="inline-flex items-center gap-1">
                              {entry.themeSwatches.slice(0, 4).map((hex) => (
                                <span
                                  key={hex}
                                  className="h-2.5 w-2.5 rounded-full border border-black/10"
                                  style={{ backgroundColor: hex }}
                                />
                              ))}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <p className="mt-2.5 line-clamp-2 text-[11.5px] leading-relaxed text-slate-600">
                      {pickText(entry.description, isZh)}
                    </p>

                    {/* Capabilities & Community Tags */}
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {entry.categories.map((cat) => (
                        <span
                          key={cat}
                          className={`rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${CATEGORY_BADGE_CLASSES[cat]}`}
                        >
                          {isZh ? CATEGORY_LABELS[cat].zh : CATEGORY_LABELS[cat].en}
                        </span>
                      ))}
                      {(entry.tags ?? []).slice(0, 3).map((tg) => (
                        <span
                          key={tg}
                          className="rounded-md border border-slate-200/70 bg-slate-50/80 px-1.5 py-0.5 text-[10px] text-slate-500"
                        >
                          #{tg}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div
                    className="mt-3.5 flex items-center justify-between border-t border-slate-100 pt-3"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setDetailEntry(entry)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 transition hover:text-sky-600"
                      >
                        <Info className="h-3 w-3" />
                        <span>{isZh ? '详情与权限' : 'Details'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openExternalBrowserUrl(entry.repo)}
                        className="inline-flex items-center gap-1 text-[11px] text-slate-400 transition hover:text-sky-600"
                      >
                        <span>{isZh ? '源码' : 'Repo'}</span>
                        <ExternalLink className="h-3 w-3" />
                      </button>
                    </div>

                    {inst && !hasUpdate ? (
                      <button
                        type="button"
                        onClick={() => {
                          setTab('installed');
                          setEditingId(inst.id);
                          setConfigDraft(inst.config ?? {});
                        }}
                        className="inline-flex items-center gap-1 rounded-xl border border-emerald-200/90 bg-emerald-50/90 px-3 py-1.5 text-[11px] font-semibold text-emerald-700 transition hover:bg-emerald-100"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>{isZh ? '已安装 · 管理' : 'Installed'}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleInstallFromStore(entry)}
                        className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-semibold transition disabled:opacity-50 ${
                          hasUpdate
                            ? 'bg-sky-600 text-white shadow-[0_2px_8px_-2px_rgba(2,132,199,0.42)] hover:bg-sky-500'
                            : 'border border-sky-200/90 bg-sky-50/90 text-sky-700 shadow-[0_1px_2px_rgba(14,165,233,0.08)] hover:border-sky-500 hover:bg-sky-600 hover:text-white hover:shadow-[0_4px_12px_-3px_rgba(2,132,199,0.4)]'
                        }`}
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>
                          {busy
                            ? isZh
                              ? '安装中...'
                              : 'Installing...'
                            : hasUpdate
                              ? isZh
                                ? `更新至 v${entry.version}`
                                : `Update v${entry.version}`
                              : isZh
                                ? '一键安装'
                                : 'Install'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: INSTALLED & WORKSPACE PLUGINS */}
      {tab === 'installed' &&
        (filteredInstalled.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-white/70 p-8 text-center text-slate-400">
            <Package className="mx-auto mb-2 h-6 w-6 text-slate-300" />
            <div>
              {isZh
                ? '暂未安装任何插件。可在「社区商店」一键安装，或在「创造插件」用 AI / 零代码 5 分钟生成自用插件。'
                : 'No plugins installed yet. Browse Store or create a local plugin.'}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredInstalled.map((pl) => {
              const isEditing = editingId === pl.id;
              const hasTaskSource = pl.manifest.contributes.taskSources.length > 0;
              const hasFields = pl.manifest.configSchema.length > 0;
              const pluginThemes = activeThemes.filter((t) => t.pluginId === pl.id);
              return (
                <div
                  key={pl.id}
                  className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <PluginBrandIcon
                        pluginId={pl.id}
                        categories={pl.manifest.categories}
                        iconSvg={pl.iconSvg}
                        size={40}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[13px] font-semibold text-slate-900">
                            {pickText(pl.manifest.name, isZh)}
                          </span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500">
                            v{pl.manifest.version}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                              pl.source === 'marketplace'
                                ? 'bg-sky-50 text-sky-700'
                                : pl.source === 'local-workspace'
                                  ? 'bg-amber-50 text-amber-700'
                                  : 'bg-violet-50 text-violet-700'
                            }`}
                          >
                            {pl.source === 'marketplace'
                              ? isZh
                                ? '社区商店'
                                : 'Marketplace'
                              : pl.source === 'local-workspace'
                                ? isZh
                                  ? '项目内插件 (.phasor/plugins)'
                                  : 'Workspace Plugin'
                                : isZh
                                  ? '本地插件 (~/.phasor/plugins)'
                                  : 'Local Plugin'}
                          </span>
                          {!pl.manifest.main && (
                            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                              {isZh ? '零代码' : 'Zero-Code'}
                            </span>
                          )}
                          {pl.syncedCount > 0 && (
                            <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700">
                              {isZh ? `已同步 ${pl.syncedCount} 项` : `${pl.syncedCount} synced`}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-[11.5px] text-slate-500">
                          {pickText(pl.manifest.description, isZh)}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-slate-400">
                          <span>{pl.id}</span>
                          {pl.manifest.contributes.mcpTools.length > 0 && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">
                              MCP: {pl.manifest.contributes.mcpTools.map((t) => t.name).join(', ')}
                            </span>
                          )}
                          {pl.manifest.contributes.specialists.length > 0 && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">
                              @
                              {pl.manifest.contributes.specialists.map((s) => s.handle).join(', @')}
                            </span>
                          )}
                          {pl.manifest.contributes.slashCommands.length > 0 && (
                            <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-700">
                              /
                              {pl.manifest.contributes.slashCommands.map((c) => c.name).join(', /')}
                            </span>
                          )}
                          {pl.manifest.contributes.uiPanels.length > 0 && (
                            <span className="rounded bg-sky-50 px-1.5 py-0.5 text-sky-700">
                              Inspector UI
                            </span>
                          )}
                          {pl.manifest.contributes.themes.length > 0 && (
                            <span className="rounded bg-violet-50 px-1.5 py-0.5 text-violet-700">
                              {pl.manifest.contributes.themes.length} {isZh ? '套主题' : 'themes'}
                            </span>
                          )}
                        </div>
                        {pl.lastError && (
                          <div className="mt-2 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-700">
                            {pl.lastError}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      {!pl.trusted ? (
                        <button
                          type="button"
                          onClick={() => void handleTrustWorkspacePlugin(pl)}
                          className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-amber-600"
                        >
                          <ShieldAlert className="h-3.5 w-3.5" />
                          <span>{isZh ? '信任并启用' : 'Trust & Enable'}</span>
                        </button>
                      ) : (
                        <>
                          {hasTaskSource && pl.enabled && (
                            <button
                              type="button"
                              disabled={syncingId === pl.id}
                              onClick={() => void handleSyncTasks(pl)}
                              className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white shadow-[0_2px_6px_-2px_rgba(2,132,199,0.4)] transition hover:bg-sky-500 disabled:opacity-40"
                            >
                              <RefreshCw
                                className={`h-3 w-3 ${syncingId === pl.id ? 'animate-spin' : ''}`}
                              />
                              <span>{isZh ? '同步任务' : 'Sync Tasks'}</span>
                            </button>
                          )}

                          {hasFields && (
                            <button
                              type="button"
                              onClick={() => {
                                if (isEditing) {
                                  setEditingId(null);
                                } else {
                                  setEditingId(pl.id);
                                  setConfigDraft(pl.config ?? {});
                                }
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <Settings className="h-3 w-3" />
                              <span>{isZh ? '配置' : 'Config'}</span>
                            </button>
                          )}

                          {pl.source !== 'marketplace' && (
                            <button
                              type="button"
                              disabled={packagingId === pl.id}
                              onClick={() => void handlePackageForPr(pl)}
                              className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-700 transition hover:bg-sky-600 hover:text-white disabled:opacity-50"
                            >
                              <PackageCheck className="h-3 w-3" />
                              <span>
                                {packagingId === pl.id
                                  ? isZh
                                    ? '打包中...'
                                    : 'Packaging...'
                                  : isZh
                                    ? '打包 & 发 PR'
                                    : 'Package & PR'}
                              </span>
                            </button>
                          )}

                          {pl.source !== 'marketplace' && activeTask && (
                            <button
                              type="button"
                              onClick={() => {
                                insertTextIntoComposer(
                                  activeTask.id,
                                  `请阅读并协助我继续完善本地 Phasor 插件（目录：${pl.installDir}，清单：phasor-plugin.json）。`
                                );
                                closeSettings();
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-violet-200 bg-violet-50 px-2.5 py-1 text-[11px] font-medium text-violet-700 hover:bg-violet-100"
                            >
                              <Sparkles className="h-3 w-3" />
                              <span>{isZh ? 'AI 完善' : 'Edit with AI'}</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => void api.openLocalPath(pl.installDir, 'explorer')}
                            title={pl.installDir}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-50"
                          >
                            <FolderOpen className="h-3.5 w-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => void handleToggleEnabled(pl)}
                            className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                              pl.enabled
                                ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                            }`}
                          >
                            {pl.enabled
                              ? isZh
                                ? '已启用'
                                : 'Enabled'
                              : isZh
                                ? '已停用'
                                : 'Disabled'}
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() => void handleUninstall(pl)}
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Live Theme Switcher Bar for Theme Plugins */}
                  {pl.enabled && pluginThemes.length > 0 && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-100 bg-violet-50/35 px-3 py-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700">
                          <Palette className="h-3.5 w-3.5 text-violet-600" />
                          <span>{isZh ? '切换主题：' : 'Themes:'}</span>
                        </span>
                        {pluginThemes.map((th) => {
                          const isSelected = activePluginThemeId === th.key;
                          const bgHex = th.tokens['--surface-bg'] || '#f5f6f8';
                          const accentHex = th.tokens['--phasor-accent'] || '#0284c7';
                          return (
                            <button
                              key={th.key}
                              type="button"
                              onClick={() =>
                                void handleApplyPluginTheme(isSelected ? null : th.key)
                              }
                              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                                isSelected
                                  ? 'border-sky-500 bg-white font-semibold text-sky-700 shadow-2xs ring-1 ring-sky-500/20'
                                  : 'border-slate-200/80 bg-white/80 text-slate-600 hover:border-sky-300'
                              }`}
                            >
                              <span
                                className="flex h-3.5 w-3.5 items-center justify-center rounded-full border border-black/10"
                                style={{ backgroundColor: bgHex }}
                              >
                                <span
                                  className="h-1.5 w-1.5 rounded-full"
                                  style={{ backgroundColor: accentHex }}
                                />
                              </span>
                              <span>{isZh ? th.name.zh : th.name.en}</span>
                              {isSelected && <Check className="h-3 w-3 text-sky-600" />}
                            </button>
                          );
                        })}
                      </div>
                      {activePluginThemeId?.startsWith(`${pl.id}:`) && (
                        <button
                          type="button"
                          onClick={() => void handleApplyPluginTheme(null)}
                          className="text-[10.5px] font-medium text-slate-500 hover:text-sky-600"
                        >
                          {isZh ? '恢复默认白瓷' : 'Reset Default'}
                        </button>
                      )}
                    </div>
                  )}

                  {/* Schema-Driven Plugin Configuration Form */}
                  {isEditing && (
                    <div className="mt-3 space-y-2.5 border-t border-slate-100 pt-3">
                      {pl.manifest.configSchema.map((field) => (
                        <div key={field.key}>
                          <label className="mb-1 block text-[11px] font-medium text-slate-700">
                            {pickText(field.label, isZh)}
                            {field.required && <span className="ml-0.5 text-rose-500">*</span>}
                          </label>
                          {field.type === 'select' && field.options.length > 0 ? (
                            <select
                              value={configDraft[field.key] ?? field.defaultValue ?? ''}
                              onChange={(e) =>
                                setConfigDraft((prev) => ({ ...prev, [field.key]: e.target.value }))
                              }
                              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs outline-none focus:border-sky-400 focus:bg-white"
                            >
                              {field.options.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {pickText(opt.label, isZh)}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              type={
                                field.type === 'secret'
                                  ? 'password'
                                  : field.type === 'number'
                                    ? 'number'
                                    : 'text'
                              }
                              value={configDraft[field.key] ?? ''}
                              onChange={(e) =>
                                setConfigDraft((prev) => ({ ...prev, [field.key]: e.target.value }))
                              }
                              placeholder={field.placeholder}
                              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] outline-none focus:border-sky-400 focus:bg-white"
                            />
                          )}
                        </div>
                      ))}
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="rounded-lg border border-slate-200 px-3 py-1 text-[11px] text-slate-600 hover:bg-slate-50"
                        >
                          {isZh ? '取消' : 'Cancel'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSaveConfig(pl)}
                          className="rounded-lg bg-sky-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-sky-500"
                        >
                          {isZh ? '保存配置' : 'Save'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ))}

      {/* TAB 3: AI PLUGIN BUILDER + ZERO-CODE STUDIO + LOCAL IMPORT */}
      {tab === 'dev' && (
        <div className="space-y-4">
          {/* Killer Feature: Build Plugin with AI in 1 Sentence */}
          <div className="space-y-3 rounded-2xl border border-sky-200/85 bg-gradient-to-br from-sky-50/75 via-white to-indigo-50/50 p-4 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-sky-600 text-white shadow-2xs">
                  <Wand2 className="h-3.5 w-3.5" />
                </span>
                <div>
                  <div className="text-[13px] font-bold text-slate-900">
                    {isZh
                      ? '一句话让 AI 写插件（自动热加载 + 一键打包发 PR）'
                      : 'Build a Plugin with AI in 1 Sentence (Auto Hot-Reload + 1-Click PR)'}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {isZh
                      ? '描述想要的面板、工具、主题或专员，直接派发给当前会话 Agent 按官方 SDK 规范落地到插件目录'
                      : 'Describe what you want and send a ready-to-build Phasor Plugin SDK brief to your active agent'}
                  </div>
                </div>
              </div>
              {pluginsDir && (
                <button
                  type="button"
                  onClick={() => void api.openLocalPath(pluginsDir, 'explorer')}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:border-sky-200 hover:text-sky-700"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  <span>{isZh ? '插件目录' : 'Plugins Dir'}</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(isZh
                ? [
                    '做一个在 Inspector 展示本地 SQLite 表结构的只读浏览器面板',
                    '做一个自动检测 .env 与 .env.example 缺失变量的体检插件',
                    '做一个零代码「小红书/独立开发者上线文案」@专家与 /指令包'
                  ]
                : [
                    'Build a read-only SQLite schema inspector panel for the active workspace',
                    'Build a .env vs .env.example drift checker MCP tool & panel',
                    'Build a zero-code Indie Launch @specialist & /slash-command pack'
                  ]
              ).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAiIdea(preset)}
                  className="rounded-full border border-sky-200/75 bg-white/90 px-2.5 py-1 text-[10.5px] text-slate-600 transition hover:border-sky-400 hover:text-sky-700"
                >
                  + {preset}
                </button>
              ))}
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                value={aiIdea}
                onChange={(e) => setAiIdea(e.target.value)}
                placeholder={
                  isZh
                    ? '例如：帮我做一个查看本机端口占用并在 Inspector 展示的面板插件...'
                    : 'e.g. Build an Inspector panel showing local listening dev ports...'
                }
                className="flex-1 rounded-xl border border-slate-200/90 bg-white px-3 py-2 text-xs outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-500/10"
              />
              <button
                type="button"
                disabled={!aiIdea.trim()}
                onClick={handleLaunchAiPluginBuilder}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white shadow-[0_2px_8px_-2px_rgba(2,132,199,0.4)] transition hover:bg-sky-500 disabled:opacity-40"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>{isZh ? '让 AI 立即开发' : 'Build with AI'}</span>
              </button>
            </div>
          </div>

          {/* 1-Click Local Plugin Scaffolder (Zero-Code vs Full-Stack) */}
          <form
            onSubmit={handleScaffold}
            className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[13px] font-semibold text-slate-900">
                <Plus className="h-4 w-4 text-sky-600" />
                <span>
                  {isZh
                    ? '零代码 / 全栈插件一键脚手架（即建即热加载）'
                    : 'Zero-Code & Full-Stack Plugin Scaffolder'}
                </span>
              </div>
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100/75 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    setScafMode('zero-code');
                    if (scafTemplate !== 'skill-pack' && scafTemplate !== 'theme-pack') {
                      setScafTemplate('skill-pack');
                    }
                  }}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    scafMode === 'zero-code'
                      ? 'bg-white text-sky-700 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {isZh ? '零代码插件（推荐）' : 'Zero-Code'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setScafMode('full-code');
                    if (scafTemplate === 'skill-pack' || scafTemplate === 'theme-pack') {
                      setScafTemplate('mcp-tools');
                    }
                  }}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    scafMode === 'full-code'
                      ? 'bg-white text-sky-700 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {isZh ? '代码 / Worker 插件' : 'Worker Code'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-700">
                  {isZh ? '插件唯一 ID (反向域名或小写标识)' : 'Plugin ID'}
                </label>
                <input
                  value={scafId}
                  onChange={(e) => setScafId(e.target.value)}
                  placeholder="com.community.my-pack"
                  required
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] outline-none focus:border-sky-400 focus:bg-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-700">
                  {isZh ? '插件显示名称' : 'Display Name'}
                </label>
                <input
                  value={scafName}
                  onChange={(e) => setScafName(e.target.value)}
                  placeholder={
                    scafTemplate === 'theme-pack'
                      ? isZh
                        ? '青瓷护眼主题'
                        : 'Celadon Theme'
                      : isZh
                        ? 'Rust 异步排错专家包'
                        : 'Rust Async Specialist Pack'
                  }
                  required
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs outline-none focus:border-sky-400 focus:bg-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-700">
                  {isZh ? '插件扩展模板' : 'Extension Template'}
                </label>
                <select
                  value={scafTemplate}
                  onChange={(e) => setScafTemplate(e.target.value as ScaffoldPluginTemplate)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs outline-none focus:border-sky-400 focus:bg-white"
                >
                  {scafMode === 'zero-code' ? (
                    <>
                      <option value="skill-pack">
                        {isZh
                          ? '零代码 @专家角色 + Skill + /快捷指令包'
                          : 'Zero-Code @Specialist + Skill + /Command Pack'}
                      </option>
                      <option value="theme-pack">
                        {isZh
                          ? '零代码白瓷主题配色包 (CSS Tokens)'
                          : 'Zero-Code Theme Palette Pack (CSS Tokens)'}
                      </option>
                    </>
                  ) : (
                    <>
                      <option value="mcp-tools">
                        {isZh ? 'MCP 工具扩展（向所有 Agent 暴露新工具）' : 'MCP Tools Extension'}
                      </option>
                      <option value="task-source">
                        {isZh
                          ? '外部任务源同步（拉取内部工单到看板）'
                          : 'External Task Source Sync'}
                      </option>
                      <option value="ui-inspector">
                        {isZh ? 'Inspector 右下角可视化沙盒面板' : 'Inspector Sandboxed UI Panel'}
                      </option>
                      <option value="full-featured">
                        {isZh
                          ? '全功能模板（任务源 + MCP + Skill + UI 面板）'
                          : 'Full-Featured Starter'}
                      </option>
                    </>
                  )}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-700">
                  {isZh ? '存放位置' : 'Location Scope'}
                </label>
                <select
                  value={scafScope}
                  onChange={(e) => setScafScope(e.target.value as 'global' | 'workspace')}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs outline-none focus:border-sky-400 focus:bg-white"
                >
                  <option value="global">
                    {isZh ? '本机全局 (~/.phasor/plugins)' : 'Global (~/.phasor/plugins)'}
                  </option>
                  {defaultWorkspacePath && (
                    <option value="workspace">
                      {isZh
                        ? '当前项目随仓共享 (.phasor/plugins)'
                        : 'Current Repo (.phasor/plugins)'}
                    </option>
                  )}
                </select>
              </div>
            </div>

            {/* Zero-Code Skill/Specialist inline customizer */}
            {scafTemplate === 'skill-pack' && (
              <div className="space-y-2.5 rounded-xl border border-amber-200/70 bg-amber-50/35 p-3">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[10.5px] font-medium text-slate-700">
                      {isZh
                        ? '@专家 Handle（可选，默认取插件后缀）'
                        : '@Specialist Handle (optional)'}
                    </label>
                    <input
                      value={scafHandle}
                      onChange={(e) => setScafHandle(e.target.value)}
                      placeholder="rust-guru"
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] outline-none focus:border-sky-400"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10.5px] font-medium text-slate-700">
                      {isZh ? '/快捷斜杠指令（可选）' : '/Slash Command (optional)'}
                    </label>
                    <input
                      value={scafSlashCmd}
                      onChange={(e) => setScafSlashCmd(e.target.value)}
                      placeholder="rust-audit"
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] outline-none focus:border-sky-400"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-[10.5px] font-medium text-slate-700">
                    {isZh ? '专员系统提示词（System Prompt）' : 'Specialist System Prompt'}
                  </label>
                  <textarea
                    rows={2}
                    value={scafPrompt}
                    onChange={(e) => setScafPrompt(e.target.value)}
                    placeholder={
                      isZh
                        ? '定义这位专家的审查标准、输出格式与领域经验...'
                        : 'Describe this specialist persona, standards, and workflow...'
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] outline-none focus:border-sky-400"
                  />
                </div>
              </div>
            )}

            {/* Zero-Code Visual Theme Color Picker */}
            {scafTemplate === 'theme-pack' && (
              <div className="space-y-2.5 rounded-xl border border-violet-200/70 bg-violet-50/35 p-3">
                <div className="flex flex-wrap items-center gap-4">
                  <label className="flex items-center gap-2 text-[11px] font-medium text-slate-700">
                    <input
                      type="color"
                      value={themeBg}
                      onChange={(e) => setThemeBg(e.target.value)}
                      className="h-6 w-6 cursor-pointer rounded border border-slate-200 bg-transparent"
                    />
                    <span>{isZh ? '画布底色' : 'Surface BG'}</span>
                    <span className="font-mono text-[10px] text-slate-400">{themeBg}</span>
                  </label>
                  <label className="flex items-center gap-2 text-[11px] font-medium text-slate-700">
                    <input
                      type="color"
                      value={themeCard}
                      onChange={(e) => setThemeCard(e.target.value)}
                      className="h-6 w-6 cursor-pointer rounded border border-slate-200 bg-transparent"
                    />
                    <span>{isZh ? '卡片底色' : 'Card BG'}</span>
                    <span className="font-mono text-[10px] text-slate-400">{themeCard}</span>
                  </label>
                  <label className="flex items-center gap-2 text-[11px] font-medium text-slate-700">
                    <input
                      type="color"
                      value={themeAccent}
                      onChange={(e) => setThemeAccent(e.target.value)}
                      className="h-6 w-6 cursor-pointer rounded border border-slate-200 bg-transparent"
                    />
                    <span>{isZh ? '光学强调色' : 'Accent'}</span>
                    <span className="font-mono text-[10px] text-slate-400">{themeAccent}</span>
                  </label>
                </div>
                <div
                  className="flex items-center justify-between rounded-xl border border-slate-200/80 p-2.5"
                  style={{ backgroundColor: themeBg }}
                >
                  <div
                    className="rounded-lg border border-black/5 px-3 py-1.5 text-[11px] font-medium text-slate-700 shadow-2xs"
                    style={{ backgroundColor: themeCard }}
                  >
                    {isZh ? '实时配色预览卡片' : 'Live Theme Swatch Preview'}
                  </div>
                  <span
                    className="rounded-lg px-2.5 py-1 text-[10.5px] font-semibold text-white"
                    style={{ backgroundColor: themeAccent }}
                  >
                    {isZh ? '主强调按钮' : 'Accent CTA'}
                  </span>
                </div>
              </div>
            )}

            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-700">
                {isZh ? '简短描述（可选）' : 'Short Description (optional)'}
              </label>
              <input
                value={scafDesc}
                onChange={(e) => setScafDesc(e.target.value)}
                placeholder={
                  isZh
                    ? '描述该插件提供的业务能力、配色气质或自动化目标...'
                    : 'Describe what this plugin does...'
                }
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs outline-none focus:border-sky-400 focus:bg-white"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() =>
                  openExternalBrowserUrl(
                    'https://github.com/emo-xiaoyu/Phasor/tree/main/marketplace/templates/plugin-starter'
                  )
                }
                className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-sky-600"
              >
                <span>{isZh ? '查看官方 GitHub Starter 模板仓' : 'View Starter Template'}</span>
                <ExternalLink className="h-3 w-3" />
              </button>
              <button
                type="submit"
                disabled={scaffolding || !scafId.trim() || !scafName.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-1.5 text-xs font-semibold text-white shadow-[0_2px_8px_-2px_rgba(2,132,199,0.42)] transition hover:bg-sky-500 disabled:opacity-40"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>
                  {scaffolding
                    ? isZh
                      ? '正在生成...'
                      : 'Scaffolding...'
                    : isZh
                      ? '一键创建并立即启用'
                      : 'Create & Hot-Load Plugin'}
                </span>
              </button>
            </div>
          </form>

          {/* Import Existing Local Directory or Private .zip URL */}
          <form
            onSubmit={handleManualImport}
            className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs"
          >
            <div className="font-semibold text-slate-900">
              {isZh
                ? '从本地文件夹或私有 Release .zip 链接导入插件'
                : 'Import Plugin from Local Directory or Private .zip URL'}
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <input
                value={importPathOrUrl}
                onChange={(e) => setImportPathOrUrl(e.target.value)}
                placeholder={
                  isZh
                    ? 'D:\\my-phasor-plugin 或 https://.../plugin.zip'
                    : '/path/to/plugin or https://.../plugin.zip'
                }
                required
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] outline-none focus:border-sky-400 focus:bg-white sm:col-span-2"
              />
              <input
                value={importSha256}
                onChange={(e) => setImportSha256(e.target.value)}
                placeholder={isZh ? '可选 SHA-256 校验值' : 'Optional SHA-256'}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] outline-none focus:border-sky-400 focus:bg-white"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={importing || !importPathOrUrl.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-sky-200/90 bg-sky-50/85 px-3.5 py-1.5 text-xs font-semibold text-sky-700 transition hover:border-sky-500 hover:bg-sky-600 hover:text-white disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" />
                <span>
                  {importing ? (isZh ? '导入中...' : 'Importing...') : isZh ? '导入插件' : 'Import'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Detail Modal Drawer */}
      {detailEntry && (
        <PluginDetailDrawer
          entry={detailEntry}
          installed={installedById.get(detailEntry.id)}
          busy={installingId === detailEntry.id}
          isZh={isZh}
          onClose={() => setDetailEntry(null)}
          onInstall={(entry) => void handleInstallFromStore(entry)}
          onConfigure={(pl) => {
            setTab('installed');
            setEditingId(pl.id);
            setConfigDraft(pl.config ?? {});
          }}
        />
      )}

      {/* 1-Click Package & PR Modal */}
      {publishResult && (
        <PluginPublishModal
          result={publishResult}
          isZh={isZh}
          onClose={() => setPublishResult(null)}
        />
      )}
    </div>
  );
}
