import type { InstalledTaskPlugin, TaskSourcePluginKind } from '@phasor/protocol';
import {
  Check,
  Download,
  Package,
  RefreshCw,
  Search,
  Settings,
  Trash2,
  X
} from 'lucide-react';
import { useState } from 'react';
import { api } from '../../api';
import { useI18n } from '../../i18n';
import { usePhasorStore } from '../../store';

interface RecommendedPlugin {
  kind: TaskSourcePluginKind;
  name: string;
  descZh: string;
  descEn: string;
  version: string;
  fields: Array<{ key: string; labelZh: string; labelEn: string; placeholder: string; secret?: boolean }>;
}

const RECOMMENDED_PLUGINS: RecommendedPlugin[] = [
  {
    kind: 'github',
    name: 'GitHub',
    descZh: '同步 GitHub Issues，按仓库与筛选条件导入为看板任务。',
    descEn: 'Sync GitHub Issues directly into the Phasor task board.',
    version: '1.0.0',
    fields: [
      { key: 'repo', labelZh: '仓库（owner/repo）', labelEn: 'Repository (owner/repo)', placeholder: 'octocat/hello-world' },
      { key: 'token', labelZh: 'Personal Access Token（可选）', labelEn: 'Personal Access Token', placeholder: 'ghp_...', secret: true }
    ]
  },
  {
    kind: 'jira',
    name: 'Jira',
    descZh: '通过 JQL 同步 Jira 工作项，导入详情与验收说明。',
    descEn: 'Sync Jira issues using JQL filters.',
    version: '1.0.0',
    fields: [
      { key: 'endpoint', labelZh: 'Jira 地址', labelEn: 'Jira Base URL', placeholder: 'https://your-org.atlassian.net' },
      { key: 'jql', labelZh: 'JQL 条件', labelEn: 'JQL Query', placeholder: 'assignee = currentUser() AND status != Done' },
      { key: 'token', labelZh: 'API Token', labelEn: 'API Token', placeholder: 'ATATT...', secret: true }
    ]
  },
  {
    kind: 'linear',
    name: 'Linear',
    descZh: '同步 Linear 工作项，按团队、项目和负责人筛选。',
    descEn: 'Sync Linear issues filtered by team and assignee.',
    version: '1.0.0',
    fields: [
      { key: 'team', labelZh: 'Team Key', labelEn: 'Team Key', placeholder: 'ENG' },
      { key: 'token', labelZh: 'Linear API Key', labelEn: 'Linear API Key', placeholder: 'lin_api_...', secret: true }
    ]
  },
  {
    kind: 'zentao',
    name: '禅道',
    descZh: '同步禅道的任务、Bug 和需求（RESTful API v1）。',
    descEn: 'Sync ZenTao tasks, bugs, and stories.',
    version: '1.0.0',
    fields: [
      { key: 'endpoint', labelZh: '禅道地址', labelEn: 'ZenTao URL', placeholder: 'https://zentao.company.com' },
      { key: 'project', labelZh: '项目 ID', labelEn: 'Project ID', placeholder: '1' },
      { key: 'token', labelZh: '访问 Token', labelEn: 'Token', placeholder: 'token...', secret: true }
    ]
  },
  {
    kind: 'feishu-meego',
    name: '飞书项目 / Meego',
    descZh: '同步飞书项目或 Meego 空间的工作项，支持按视图条件筛选。',
    descEn: 'Sync Feishu Project / Meego work items.',
    version: '1.0.0',
    fields: [
      { key: 'space', labelZh: '空间标识', labelEn: 'Space Key', placeholder: 'project_space' },
      { key: 'token', labelZh: '开放平台 Token', labelEn: 'Access Token', placeholder: 't-...', secret: true }
    ]
  },
  {
    kind: 'tapd',
    name: 'TAPD',
    descZh: '用个人访问令牌同步 TAPD 项目需求、缺陷或任务。',
    descEn: 'Sync TAPD stories, bugs, and tasks.',
    version: '1.0.0',
    fields: [
      { key: 'workspaceId', labelZh: '项目 Workspace ID', labelEn: 'Workspace ID', placeholder: '123456' },
      { key: 'token', labelZh: '访问令牌', labelEn: 'Access Token', placeholder: 'token...', secret: true }
    ]
  },
  {
    kind: 'gitlab',
    name: 'GitLab',
    descZh: '同步 GitLab Issues，支持官方与企业自建实例。',
    descEn: 'Sync GitLab Issues from gitlab.com or self-hosted instances.',
    version: '1.0.0',
    fields: [
      { key: 'endpoint', labelZh: 'GitLab 地址', labelEn: 'GitLab URL', placeholder: 'https://gitlab.com' },
      { key: 'project', labelZh: '项目路径或 ID', labelEn: 'Project path or ID', placeholder: 'group/project' },
      { key: 'token', labelZh: 'Private Token', labelEn: 'Private Token', placeholder: 'glpat-...', secret: true }
    ]
  }
];

export function PluginsHubTab() {
  const { settings, saveSettings, bootstrap } = usePhasorStore();
  const { locale } = useI18n();
  const isZh = locale === 'zh';

  const installed = settings.taskPlugins ?? [];
  const [tab, setTab] = useState<'installed' | 'recommended'>(
    installed.length > 0 ? 'installed' : 'recommended'
  );
  const [search, setSearch] = useState('');
  const [showManual, setShowManual] = useState(false);
  const [manualName, setManualName] = useState('');
  const [manualRepo, setManualRepo] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [configDraft, setConfigDraft] = useState<Record<string, string>>({});
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const installRecommended = async (rec: RecommendedPlugin) => {
    const existing = installed.find((p) => p.kind === rec.kind);
    if (existing) {
      setTab('installed');
      setEditingId(existing.id);
      setConfigDraft(existing.config ?? {});
      return;
    }
    const nextPlugin: InstalledTaskPlugin = {
      id: `plugin-${rec.kind}-${Date.now()}`,
      kind: rec.kind,
      name: rec.name,
      description: isZh ? rec.descZh : rec.descEn,
      repoUrl: '',
      version: rec.version,
      enabled: true,
      config: {},
      lastSyncedAt: null,
      syncedCount: 0
    };
    await saveSettings({ taskPlugins: [...installed, nextPlugin] });
    setTab('installed');
    setEditingId(nextPlugin.id);
    setConfigDraft({});
    setNotice(isZh ? `已安装 ${rec.name} 任务来源插件` : `Installed ${rec.name} plugin`);
  };

  const installManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualName.trim()) return;
    const nextPlugin: InstalledTaskPlugin = {
      id: `plugin-custom-${Date.now()}`,
      kind: 'custom',
      name: manualName.trim(),
      description: isZh ? '自定义外部任务来源插件' : 'Custom task source plugin',
      repoUrl: manualRepo.trim(),
      version: '1.0.0',
      enabled: true,
      config: {},
      lastSyncedAt: null,
      syncedCount: 0
    };
    await saveSettings({ taskPlugins: [...installed, nextPlugin] });
    setManualName('');
    setManualRepo('');
    setShowManual(false);
    setTab('installed');
  };

  const savePluginConfig = async (id: string) => {
    const next = installed.map((p) => (p.id === id ? { ...p, config: configDraft } : p));
    await saveSettings({ taskPlugins: next });
    setEditingId(null);
    setNotice(isZh ? '插件配置已保存' : 'Plugin settings saved');
  };

  const handleSync = async (id: string) => {
    setSyncingId(id);
    setNotice(null);
    try {
      const res = await api.syncTaskPlugin(id);
      setNotice(res.detail);
      await bootstrap();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : String(err));
    } finally {
      setSyncingId(null);
    }
  };

  const uninstall = async (id: string) => {
    await saveSettings({ taskPlugins: installed.filter((p) => p.id !== id) });
    if (editingId === id) setEditingId(null);
  };

  const q = search.trim().toLowerCase();
  const filteredRecommended = RECOMMENDED_PLUGINS.filter(
    (p) =>
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.descZh.toLowerCase().includes(q) ||
      p.descEn.toLowerCase().includes(q)
  );
  const filteredInstalled = installed.filter(
    (p) =>
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.description.toLowerCase().includes(q)
  );

  return (
    <div className="space-y-4 text-xs">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">
            {isZh ? '插件' : 'Task Source Plugins'}
          </h3>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {isZh
              ? '任务来源插件：用于从 GitHub、GitLab、Jira、Linear、飞书项目、禅道、TAPD 导入工作项到 Phasor 看板（Agent 自身扩展请在 Skills / MCP 中管理）。'
              : 'Sync external work items from GitHub, GitLab, Jira, Linear, Feishu, ZenTao, and TAPD into the Phasor board.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowManual(!showManual)}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
        >
          <Download className="h-3.5 w-3.5" />
          <span>{isZh ? '手动安装' : 'Manual Install'}</span>
        </button>
      </div>

      {showManual && (
        <form
          onSubmit={installManual}
          className="space-y-2.5 rounded-2xl border border-sky-200 bg-sky-50/40 p-4"
        >
          <div className="flex items-center justify-between">
            <span className="font-semibold text-slate-900">
              {isZh ? '手动添加自定义来源插件' : 'Install Custom Plugin'}
            </span>
            <button type="button" onClick={() => setShowManual(false)} className="text-slate-400 hover:text-slate-700">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              value={manualName}
              onChange={(e) => setManualName(e.target.value)}
              placeholder={isZh ? '插件名称' : 'Plugin name'}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 outline-none focus:border-sky-400"
              required
            />
            <input
              value={manualRepo}
              onChange={(e) => setManualRepo(e.target.value)}
              placeholder={isZh ? '本地目录或仓库 URL（可选）' : 'Local path or URL'}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-[11px] outline-none focus:border-sky-400"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              className="rounded-lg bg-slate-900 px-3.5 py-1.5 font-semibold text-white hover:bg-slate-800"
            >
              {isZh ? '安装' : 'Install'}
            </button>
          </div>
        </form>
      )}

      {/* Tabs + Search */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs">
          <button
            type="button"
            onClick={() => setTab('installed')}
            className={`rounded-lg px-3 py-1 font-medium transition ${
              tab === 'installed' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
            }`}
          >
            {isZh ? `已安装 · ${installed.length}` : `Installed · ${installed.length}`}
          </button>
          <button
            type="button"
            onClick={() => setTab('recommended')}
            className={`rounded-lg px-3 py-1 font-medium transition ${
              tab === 'recommended' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
            }`}
          >
            {isZh ? '推荐插件' : 'Recommended'}
          </button>
        </div>

        <div className="relative w-64">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={isZh ? '搜索插件名称或描述...' : 'Search plugins...'}
            className="w-full rounded-xl border border-slate-200 bg-white py-1.5 pr-3 pl-8 text-xs outline-none focus:border-sky-400"
          />
        </div>
      </div>

      {notice && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] text-emerald-800">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {tab === 'recommended' ? (
        <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
          {filteredRecommended.map((rec) => {
            const isInstalled = installed.some((p) => p.kind === rec.kind);
            return (
              <div key={rec.kind} className="flex items-center justify-between gap-4 p-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-900">{rec.name}</span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500">
                      v{rec.version}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {isZh ? rec.descZh : rec.descEn}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void installRecommended(rec)}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-xl border px-3 py-1.5 text-[11px] font-semibold transition ${
                    isInstalled
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-sky-300 hover:text-sky-700'
                  }`}
                >
                  {isInstalled ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      {isZh ? '去配置' : 'Configure'}
                    </>
                  ) : (
                    <span>{isZh ? '安装插件' : 'Install'}</span>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      ) : filteredInstalled.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white/70 p-8 text-center text-slate-400">
          <Package className="mx-auto mb-2 h-6 w-6 text-slate-300" />
          <div>{isZh ? '还没有安装任务来源插件，切换到「推荐插件」一键安装。' : 'No plugins installed yet.'}</div>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredInstalled.map((pl) => {
            const spec = RECOMMENDED_PLUGINS.find((r) => r.kind === pl.kind);
            const isEditing = editingId === pl.id;
            return (
              <div
                key={pl.id}
                className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-900">{pl.name}</span>
                      <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700">
                        {isZh ? `已同步 ${pl.syncedCount} 项` : `${pl.syncedCount} synced`}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500">{pl.description}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      disabled={syncingId === pl.id}
                      onClick={() => void handleSync(pl.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
                    >
                      <RefreshCw className={`h-3 w-3 ${syncingId === pl.id ? 'animate-spin' : ''}`} />
                      <span>{isZh ? '立即同步' : 'Sync Now'}</span>
                    </button>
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
                    <button
                      type="button"
                      onClick={() => void uninstall(pl.id)}
                      className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {isEditing && (
                  <div className="mt-3 space-y-2.5 border-t border-slate-100 pt-3">
                    {(spec?.fields ?? [
                      { key: 'endpoint', labelZh: '接口地址', labelEn: 'Endpoint', placeholder: 'https://...' },
                      { key: 'token', labelZh: 'Token', labelEn: 'Token', placeholder: 'token...', secret: true }
                    ]).map((field) => (
                      <div key={field.key}>
                        <label className="mb-1 block text-[11px] font-medium text-slate-700">
                          {isZh ? field.labelZh : field.labelEn}
                        </label>
                        <input
                          type={field.secret ? 'password' : 'text'}
                          value={configDraft[field.key] ?? ''}
                          onChange={(e) =>
                            setConfigDraft((prev) => ({ ...prev, [field.key]: e.target.value }))
                          }
                          placeholder={field.placeholder}
                          className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] outline-none focus:border-sky-400 focus:bg-white"
                        />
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
                        onClick={() => void savePluginConfig(pl.id)}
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
      )}
    </div>
  );
}
