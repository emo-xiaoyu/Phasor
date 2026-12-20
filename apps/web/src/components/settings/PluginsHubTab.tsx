import type {
  MarketplacePluginEntry,
  PluginCategory,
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
  Package,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Store,
  Trash2,
  X
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, openExternalBrowserUrl } from '../../api';
import { useI18n } from '../../i18n';
import { usePhasorStore } from '../../store';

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

export function PluginsHubTab() {
  const {
    pluginsRevision,
    selectedTaskId,
    tasks,
    settings,
    bootstrap,
    closeSettings,
    insertTextIntoComposer
  } = usePhasorStore();
  const { locale } = useI18n();
  const isZh = locale === 'zh';

  const [tab, setTab] = useState<'marketplace' | 'installed' | 'dev'>('marketplace');
  const [category, setCategory] = useState<PluginCategory | 'all'>('all');
  const [search, setSearch] = useState('');

  const [pluginsDir, setPluginsDir] = useState('');
  const [installed, setInstalled] = useState<RuntimePluginInfo[]>([]);
  const [marketplace, setMarketplace] = useState<MarketplacePluginEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [installingId, setInstallingId] = useState<string | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [configDraft, setConfigDraft] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Local 1-click scaffolder form state
  const [scafId, setScafId] = useState('com.local.my-helper');
  const [scafName, setScafName] = useState('');
  const [scafDesc, setScafDesc] = useState('');
  const [scafTemplate, setScafTemplate] = useState<ScaffoldPluginTemplate>('mcp-tools');
  const [scafScope, setScafScope] = useState<'global' | 'workspace'>('global');
  const [scaffolding, setScaffolding] = useState(false);

  // Manual local folder / zip URL import state
  const [importPathOrUrl, setImportPathOrUrl] = useState('');
  const [importSha256, setImportSha256] = useState('');
  const [importing, setImporting] = useState(false);

  const activeTask = tasks.find((t) => t.id === selectedTaskId);
  const defaultWorkspacePath =
    activeTask?.repoPath || settings.projects[0]?.repoPath || '';

  const loadData = useCallback(async (refreshRemote = false) => {
    setLoading(true);
    try {
      const [instRes, marketRes] = await Promise.all([
        api.listInstalledPlugins(),
        api.getPluginMarketplace(refreshRemote)
      ]);
      setPluginsDir(instRes.pluginsDir);
      setInstalled(instRes.plugins);
      setMarketplace(marketRes.plugins);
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

  const q = search.trim().toLowerCase();

  const filteredMarketplace = useMemo(() => {
    return marketplace.filter((entry) => {
      if (category !== 'all' && !entry.categories.includes(category)) return false;
      if (!q) return true;
      const name = `${pickText(entry.name, true)} ${pickText(entry.name, false)}`.toLowerCase();
      const desc = `${pickText(entry.description, true)} ${pickText(entry.description, false)}`.toLowerCase();
      return (
        entry.id.toLowerCase().includes(q) ||
        name.includes(q) ||
        desc.includes(q) ||
        entry.author.name.toLowerCase().includes(q)
      );
    });
  }, [marketplace, category, q]);

  const filteredInstalled = useMemo(() => {
    return installed.filter((pl) => {
      if (
        category !== 'all' &&
        !pl.manifest.categories.includes(category)
      ) {
        return false;
      }
      if (!q) return true;
      const name = `${pickText(pl.manifest.name, true)} ${pickText(pl.manifest.name, false)}`.toLowerCase();
      const desc = `${pickText(pl.manifest.description, true)} ${pickText(pl.manifest.description, false)}`.toLowerCase();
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
          : {})
      });
      await loadData(false);
      setTab('installed');
      setNotice({
        kind: 'ok',
        text: isZh
          ? `已在 ${created.installDir} 生成插件并热加载启用！保存文件即可实时生效。`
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
            {isZh ? '插件市场与开发者中心' : 'Plugin Marketplace & Developer Studio'}
          </h3>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {isZh
              ? '统一扩展任务源同步、MCP 工具、Skills / @专家包、自定义 ACP Agent 与 Inspector 可视化沙盒面板。支持官方 PR 审核商店与免合入本地 5 分钟极速开发。'
              : 'Extend task sources, MCP tools, Skills/@specialists, ACP agents, and sandboxed Inspector UI panels via PR-reviewed Marketplace or zero-PR local hot-reload.'}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() =>
              openExternalBrowserUrl(
                'https://github.com/emo-xiaoyu/Phasor/blob/main/marketplace/CONTRIBUTING.md'
              )
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
          >
            <GitPullRequest className="h-3.5 w-3.5 text-sky-600" />
            <span>{isZh ? '提交插件 PR 指南' : 'Submit PR to Store'}</span>
            <ExternalLink className="h-3 w-3 text-slate-400" />
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadData(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{isZh ? '刷新市场' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {/* Mode Switcher + Search */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs">
          <button
            type="button"
            onClick={() => setTab('marketplace')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
              tab === 'marketplace' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
            }`}
          >
            <Store className="h-3.5 w-3.5" />
            <span>{isZh ? `官方商店 · ${marketplace.length}` : `Store · ${marketplace.length}`}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('installed')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
              tab === 'installed' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
            }`}
          >
            <Package className="h-3.5 w-3.5" />
            <span>{isZh ? `已安装 · ${installed.length}` : `Installed · ${installed.length}`}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('dev')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
              tab === 'dev' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
            }`}
          >
            <Code2 className="h-3.5 w-3.5" />
            <span>{isZh ? '本地开发（免 PR）' : 'Local Dev (Zero-PR)'}</span>
          </button>
        </div>

        {tab !== 'dev' && (
          <div className="relative w-64">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isZh ? '搜索插件、作者或能力...' : 'Search plugins or authors...'}
              className="w-full rounded-xl border border-slate-200 bg-white py-1.5 pr-3 pl-8 text-xs outline-none focus:border-sky-400"
            />
          </div>
        )}
      </div>

      {/* Category Pills */}
      {tab !== 'dev' && (
        <div className="flex flex-wrap items-center gap-1.5">
          {(Object.keys(CATEGORY_LABELS) as Array<PluginCategory | 'all'>).map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`rounded-full px-3 py-1 text-[11px] font-medium transition ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'border border-slate-200/80 bg-white text-slate-600 hover:border-slate-300'
                }`}
              >
                {isZh ? CATEGORY_LABELS[cat].zh : CATEGORY_LABELS[cat].en}
              </button>
            );
          })}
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

      {/* TAB 1: OFFICIAL PR-REVIEWED MARKETPLACE */}
      {tab === 'marketplace' && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {filteredMarketplace.map((entry) => {
            const inst = installedById.get(entry.id);
            const busy = installingId === entry.id;
            const hasUpdate = Boolean(inst?.updateAvailableVersion);
            return (
              <div
                key={entry.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs transition hover:border-slate-300"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-[13px] font-semibold text-slate-900">
                          {pickText(entry.name, isZh)}
                        </span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500">
                          v{entry.version}
                        </span>
                        {entry.verified && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-medium text-sky-700">
                            <ShieldCheck className="h-3 w-3" />
                            <span>{isZh ? '已审核' : 'Verified'}</span>
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 font-mono text-[10px] text-slate-400">
                        {entry.id} · by {entry.author.name}
                      </div>
                    </div>
                  </div>

                  <p className="mt-2 line-clamp-2 text-[11.5px] leading-relaxed text-slate-600">
                    {pickText(entry.description, isZh)}
                  </p>

                  {/* Capabilities & Permissions */}
                  <div className="mt-3 flex flex-wrap gap-1">
                    {entry.categories.map((cat) => (
                      <span
                        key={cat}
                        className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600"
                      >
                        {isZh ? CATEGORY_LABELS[cat].zh : CATEGORY_LABELS[cat].en}
                      </span>
                    ))}
                    {entry.permissions.slice(0, 3).map((perm) => (
                      <span
                        key={perm}
                        className="rounded-md border border-slate-200/80 bg-slate-50 px-1.5 py-0.5 font-mono text-[9.5px] text-slate-500"
                      >
                        {perm}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={() => openExternalBrowserUrl(entry.repo)}
                    className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-700"
                  >
                    <span>{isZh ? '源码仓库' : 'Repository'}</span>
                    <ExternalLink className="h-3 w-3" />
                  </button>

                  {inst && !hasUpdate ? (
                    <button
                      type="button"
                      onClick={() => {
                        setTab('installed');
                        setEditingId(inst.id);
                        setConfigDraft(inst.config ?? {});
                      }}
                      className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>{isZh ? '已安装 · 配置' : 'Installed · Config'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleInstallFromStore(entry)}
                      className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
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
      )}

      {/* TAB 2: INSTALLED & WORKSPACE PLUGINS */}
      {tab === 'installed' &&
        (filteredInstalled.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-white/70 p-8 text-center text-slate-400">
            <Package className="mx-auto mb-2 h-6 w-6 text-slate-300" />
            <div>
              {isZh
                ? '暂未安装任何插件。可在「官方商店」一键安装，或在「本地开发」用脚手架 5 秒生成自用插件。'
                : 'No plugins installed yet. Browse Store or create a local plugin.'}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredInstalled.map((pl) => {
              const isEditing = editingId === pl.id;
              const hasTaskSource = pl.manifest.contributes.taskSources.length > 0;
              const hasFields = pl.manifest.configSchema.length > 0;
              return (
                <div
                  key={pl.id}
                  className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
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
                              ? '商店认证'
                              : 'Marketplace'
                            : pl.source === 'local-workspace'
                              ? isZh
                                ? '项目内插件 (.phasor/plugins)'
                                : 'Workspace Plugin'
                              : isZh
                                ? '本地插件 (~/.phasor/plugins)'
                                : 'Local Plugin'}
                        </span>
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
                            @{pl.manifest.contributes.specialists.map((s) => s.handle).join(', @')}
                          </span>
                        )}
                        {pl.manifest.contributes.uiPanels.length > 0 && (
                          <span className="rounded bg-sky-50 px-1.5 py-0.5 text-sky-700">
                            Inspector UI
                          </span>
                        )}
                      </div>
                      {pl.lastError && (
                        <div className="mt-2 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-700">
                          {pl.lastError}
                        </div>
                      )}
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      {!pl.trusted ? (
                        <button
                          type="button"
                          onClick={() => void handleTrustWorkspacePlugin(pl)}
                          className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-500"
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
                              className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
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
                              className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-medium text-sky-700 hover:bg-sky-100"
                            >
                              <Sparkles className="h-3 w-3" />
                              <span>{isZh ? '让 Agent 编写' : 'Edit with Agent'}</span>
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
                            {pl.enabled ? (isZh ? '已启用' : 'Enabled') : isZh ? '已停用' : 'Disabled'}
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

      {/* TAB 3: ZERO-PR LOCAL PLUGIN STUDIO & 1-CLICK SCAFFOLDER */}
      {tab === 'dev' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
            <div>
              <div className="font-semibold text-slate-900">
                {isZh ? '全局本地插件热加载目录' : 'Local Hot-Reload Plugins Directory'}
              </div>
              <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                {pluginsDir || '~/.phasor/plugins'}
              </div>
            </div>
            {pluginsDir && (
              <button
                type="button"
                onClick={() => void api.openLocalPath(pluginsDir, 'explorer')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                <span>{isZh ? '打开插件目录' : 'Open Directory'}</span>
              </button>
            )}
          </div>

          {/* 1-Click Local Plugin Scaffolder */}
          <form
            onSubmit={handleScaffold}
            className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs"
          >
            <div>
              <div className="flex items-center gap-1.5 text-[13px] font-semibold text-slate-900">
                <Plus className="h-4 w-4 text-sky-600" />
                <span>
                  {isZh
                    ? '一键生成本地插件工程（无需合入主分支，即改即生效）'
                    : 'One-Click Local Plugin Scaffolder (Zero-PR, Live Hot-Reload)'}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {isZh
                  ? '自动生成标准的 phasor-plugin.json、隔离 Worker 入口 index.mjs、SKILL.md 或沙盒 UI 面板。后期如愿开源共享，只需向 marketplace/registry.json 提一个 PR 即可上架官方商店。'
                  : 'Generates a ready-to-run phasor-plugin.json + isolated Worker module with live file-watch hot reload.'}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-700">
                  {isZh ? '插件唯一 ID (反向域名或小写标识)' : 'Plugin ID'}
                </label>
                <input
                  value={scafId}
                  onChange={(e) => setScafId(e.target.value)}
                  placeholder="com.myteam.internal-erp"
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
                  placeholder={isZh ? '内网工单与部署助手' : 'Internal ERP Helper'}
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
                  <option value="mcp-tools">
                    {isZh ? 'MCP 工具扩展（向所有 Agent 暴露新工具）' : 'MCP Tools Extension'}
                  </option>
                  <option value="task-source">
                    {isZh ? '外部任务源同步（拉取内部工单到看板）' : 'External Task Source Sync'}
                  </option>
                  <option value="skill-pack">
                    {isZh ? '零代码 Skills + @专家角色包' : 'Declarative Skills + @Specialist Pack'}
                  </option>
                  <option value="ui-inspector">
                    {isZh ? 'Inspector 右下角可视化沙盒面板' : 'Inspector Sandboxed UI Panel'}
                  </option>
                  <option value="full-featured">
                    {isZh ? '全功能模板（任务源 + MCP + Skill + UI 面板）' : 'Full-Featured Starter'}
                  </option>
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
                        ? `当前项目随仓共享 (.phasor/plugins)`
                        : 'Current Repo (.phasor/plugins)'}
                    </option>
                  )}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-700">
                {isZh ? '简短描述（可选）' : 'Short Description (optional)'}
              </label>
              <input
                value={scafDesc}
                onChange={(e) => setScafDesc(e.target.value)}
                placeholder={
                  isZh ? '描述该插件提供的业务能力或自动化对接目标...' : 'Describe what this plugin does...'
                }
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs outline-none focus:border-sky-400 focus:bg-white"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={scaffolding || !scafId.trim() || !scafName.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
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
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{importing ? (isZh ? '导入中...' : 'Importing...') : isZh ? '导入插件' : 'Import'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
