import type {
  MarketplacePluginEntry,
  PluginPackageResult,
  PluginRegistrySource,
  RuntimePluginInfo
} from '@phasor/protocol';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  GitPullRequest,
  Globe,
  Plus,
  Rss,
  ShieldCheck,
  Trash2,
  X,
  XCircle
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, openExternalBrowserUrl } from '../../api';
import { PluginBrandIcon } from '../PluginBrandIcon';

function pickText(
  val: string | { zh: string; en: string } | undefined | null,
  isZh: boolean
): string {
  if (!val) return '';
  if (typeof val === 'string') return val;
  return isZh ? val.zh || val.en : val.en || val.zh;
}

export function describePluginPermission(perm: string, isZh: boolean): string {
  if (perm === 'tasks:read') {
    return isZh ? '读取当前任务标题、分支与关联目录' : 'Read active task metadata & repo info';
  }
  if (perm === 'tasks:write') {
    return isZh ? '向 Phasor 看板导入/同步新任务卡' : 'Import or sync tasks into the Phasor board';
  }
  if (perm === 'secrets:plugin') {
    return isZh
      ? '使用本机加密存储保存插件专属 Token/密钥'
      : 'Store plugin-scoped secrets encrypted locally';
  }
  if (perm === 'filesystem:worktree-read') {
    return isZh
      ? '仅只读访问当前工作区源码与 Git 状态（不可写文件）'
      : 'Read-only access to active worktree files and Git status';
  }
  if (perm === 'ui:panel') {
    return isZh
      ? '在右下角 Inspector 挂载 CSP 隔离的沙盒视图面板'
      : 'Mount a strict CSP-sandboxed panel in Inspector';
  }
  if (perm === 'theme:tokens') {
    return isZh
      ? '注入界面配色 CSS 令牌（零可执行脚本）'
      : 'Contribute CSS theme tokens (zero executable scripts)';
  }
  if (perm === 'process:acp') {
    return isZh ? '注册并启动外部 ACP Agent 进程' : 'Register and spawn an ACP Agent process';
  }
  if (perm === 'network:*') {
    return isZh
      ? '访问自定义或私有化 HTTP/HTTPS 接口地址'
      : 'Connect to user-configured or self-hosted HTTP endpoints';
  }
  if (perm.startsWith('network:')) {
    const host = perm.slice('network:'.length);
    return isZh ? `仅允许访问指定域名：${host}` : `Network access restricted to ${host}`;
  }
  return perm;
}

export function AuthorAvatarChip({ name, github }: { name: string; github?: string }) {
  const [imgErr, setImgErr] = useState(false);
  const initial = (name || github || 'P').trim().charAt(0).toUpperCase();
  return (
    <span className="inline-flex items-center gap-1.5 text-[10.5px] text-slate-500">
      {github && !imgErr ? (
        <img
          src={`https://github.com/${encodeURIComponent(github)}.png?size=40`}
          alt={name}
          onError={() => setImgErr(true)}
          className="h-4 w-4 shrink-0 rounded-full border border-slate-200/80 object-cover"
        />
      ) : (
        <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-sky-100 text-[9px] font-bold text-sky-700">
          {initial}
        </span>
      )}
      <span className="truncate">{name}</span>
    </span>
  );
}

export function PluginDetailDrawer({
  entry,
  installed,
  busy,
  isZh,
  onClose,
  onInstall,
  onConfigure
}: {
  entry: MarketplacePluginEntry;
  installed?: RuntimePluginInfo;
  busy: boolean;
  isZh: boolean;
  onClose: () => void;
  onInstall: (entry: MarketplacePluginEntry) => void;
  onConfigure: (pl: RuntimePluginInfo) => void;
}) {
  const hasUpdate = Boolean(installed?.updateAvailableVersion);
  const isOfficial = entry.registrySource?.official !== false;
  const summaryItems = [
    { label: isZh ? '任务源' : 'Task Sources', count: entry.contributesSummary.taskSources },
    { label: isZh ? 'MCP 工具' : 'MCP Tools', count: entry.contributesSummary.mcpTools },
    { label: isZh ? 'Skills / 专家' : 'Skills', count: entry.contributesSummary.skills },
    { label: isZh ? 'UI 面板' : 'UI Panels', count: entry.contributesSummary.uiPanels },
    { label: isZh ? '主题外观' : 'Themes', count: entry.contributesSummary.themes },
    { label: isZh ? 'ACP Agent' : 'ACP Agents', count: entry.contributesSummary.acpAgents }
  ].filter((x) => x.count > 0);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  return (
    <div
      data-settings-submodal="true"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/20 p-4 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="flex max-h-[84vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_24px_60px_-16px_rgba(15,23,42,0.22)]"
        onMouseDown={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-[var(--surface-subtle)] px-5 py-4">
          <div className="flex min-w-0 items-start gap-3.5">
            <PluginBrandIcon
              pluginId={entry.id}
              categories={entry.categories}
              iconSvg={entry.iconSvg}
              size={48}
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h4 className="text-sm font-bold text-slate-900">{pickText(entry.name, isZh)}</h4>
                <span className="rounded-md bg-slate-200/70 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                  v{entry.version}
                </span>
                {entry.verified ? (
                  <span className="inline-flex items-center gap-0.5 rounded-full border border-sky-200/80 bg-sky-50 px-2 py-0.5 text-[10px] font-medium text-sky-700">
                    <ShieldCheck className="h-3 w-3" />
                    <span>{isZh ? '官方已审核' : 'Verified'}</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-0.5 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700">
                    <Rss className="h-3 w-3" />
                    <span>{entry.registrySource?.name || (isZh ? '第三方源' : '3rd-Party')}</span>
                  </span>
                )}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2.5">
                <AuthorAvatarChip name={entry.author.name} github={entry.author.github} />
                <span className="font-mono text-[10px] text-slate-400">{entry.id}</span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-200/60 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-xs">
          <p className="leading-relaxed text-slate-600">{pickText(entry.description, isZh)}</p>

          {entry.themeSwatches && entry.themeSwatches.length > 0 && (
            <div className="rounded-xl border border-slate-200/80 bg-[var(--surface-subtle)] p-3">
              <div className="mb-2 text-[11px] font-semibold text-slate-700">
                {isZh ? '内置调色盘预览' : 'Included Palette Swatches'}
              </div>
              <div className="flex items-center gap-2">
                {entry.themeSwatches.map((hex) => (
                  <div
                    key={hex}
                    className="flex items-center gap-1.5 rounded-lg border border-slate-200/80 bg-white px-2.5 py-1.5"
                  >
                    <span
                      className="h-3.5 w-3.5 rounded-full border border-black/10"
                      style={{ backgroundColor: hex }}
                    />
                    <span className="font-mono text-[10px] text-slate-600">{hex}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {entry.highlights && entry.highlights.length > 0 && (
            <div className="space-y-1.5 rounded-xl border border-sky-100 bg-sky-50/45 p-3.5">
              <div className="text-[11px] font-semibold text-sky-900">
                {isZh ? '核心亮点' : 'Highlights'}
              </div>
              <ul className="space-y-1.5">
                {entry.highlights.map((hl, idx) => (
                  <li key={idx} className="flex items-start gap-2 text-[11.5px] text-slate-700">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-600" />
                    <span>{pickText(hl, isZh)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {summaryItems.length > 0 && (
            <div>
              <div className="mb-1.5 text-[11px] font-semibold text-slate-700">
                {isZh ? '贡献扩展槽位' : 'Contributed Capabilities'}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {summaryItems.map((it) => (
                  <span
                    key={it.label}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200/85 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700"
                  >
                    <span>{it.label}</span>
                    <span className="rounded bg-sky-100 px-1 font-mono text-[10px] text-sky-700">
                      {it.count}
                    </span>
                  </span>
                ))}
              </div>
            </div>
          )}

          <div>
            <div className="mb-1.5 text-[11px] font-semibold text-slate-700">
              {isZh ? '沙盒权限声明审计' : 'Sandboxed Permissions'}
            </div>
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 bg-white">
              {entry.permissions.length === 0 ? (
                <div className="px-3 py-2 text-[11px] text-emerald-700">
                  {isZh ? '零敏感权限（纯声明式插件）' : 'Zero elevated permissions'}
                </div>
              ) : (
                entry.permissions.map((perm) => (
                  <div key={perm} className="flex items-center justify-between gap-3 px-3 py-2">
                    <span className="text-[11px] text-slate-600">
                      {describePluginPermission(perm, isZh)}
                    </span>
                    <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500">
                      {perm}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-slate-400">
            <span>
              {isZh ? '来源：' : 'Source: '}
              {isOfficial
                ? isZh
                  ? 'Phasor 官方商店'
                  : 'Phasor Official'
                : entry.registrySource?.name}
            </span>
            <span className="font-mono">
              min Phasor v{entry.minPhasorVersion} · {entry.gitTag}
            </span>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-100 bg-[var(--surface-subtle)] px-5 py-3">
          <button
            type="button"
            onClick={() => openExternalBrowserUrl(entry.repo)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 transition hover:text-sky-600"
          >
            <Globe className="h-3.5 w-3.5" />
            <span>{isZh ? '查看源码仓库' : 'View Repository'}</span>
            <ExternalLink className="h-3 w-3" />
          </button>

          {installed && !hasUpdate ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onConfigure(installed);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
            >
              <Check className="h-3.5 w-3.5" />
              <span>{isZh ? '已安装 · 前往管理' : 'Installed · Manage'}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                onInstall(entry);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-1.5 text-xs font-semibold text-white shadow-[0_2px_8px_-2px_rgba(2,132,199,0.4)] transition hover:bg-sky-500 disabled:opacity-50"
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
                      : 'Install Now'}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function PluginPublishModal({
  result,
  isZh,
  onClose
}: {
  result: PluginPackageResult;
  isZh: boolean;
  onClose: () => void;
}) {
  const [copiedKey, setCopiedKey] = useState<'sha' | 'json' | null>(null);

  const copyText = async (text: string, key: 'sha' | 'json') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const zipDir = result.zipPath.replace(/[/\\][^/\\]+$/, '');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  return (
    <div
      data-settings-submodal="true"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/20 p-4 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="flex max-h-[86vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_24px_60px_-16px_rgba(15,23,42,0.22)]"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 bg-[var(--surface-subtle)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <GitPullRequest className="h-4 w-4 text-sky-600" />
            <span className="text-sm font-bold text-slate-900">
              {isZh
                ? `一键打包与 PR 发布助手 · ${result.pluginId}`
                : `Package & Publish PR · ${result.pluginId}`}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3.5 overflow-y-auto px-5 py-4 text-xs">
          {/* Audit Checklist */}
          <div className="rounded-xl border border-slate-200/80 bg-[var(--surface-subtle)] p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="font-semibold text-slate-800">
                {isZh ? '上架前自动体检结果' : 'Pre-Publish Audit'}
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                  result.auditPassed ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                }`}
              >
                {result.auditPassed
                  ? isZh
                    ? '全部核心检查已通过'
                    : 'Ready to Publish'
                  : isZh
                    ? '存在阻塞项需修复'
                    : 'Action Required'}
              </span>
            </div>
            <div className="space-y-1.5">
              {result.checks.map((ck) => (
                <div key={ck.id} className="flex items-start justify-between gap-2 text-[11px]">
                  <span className="flex items-center gap-1.5 font-medium text-slate-700">
                    {ck.status === 'pass' ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                    ) : ck.status === 'warn' ? (
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 shrink-0 text-rose-500" />
                    )}
                    <span>{isZh ? ck.label.zh : ck.label.en}</span>
                  </span>
                  <span className="text-right text-[10.5px] text-slate-500">{ck.detail}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Generated Archive + SHA256 */}
          <div className="space-y-2 rounded-xl border border-slate-200/80 bg-white p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-800">
                {isZh ? '1. 已生成标准发布压缩包 (.zip)' : '1. Generated Release Archive (.zip)'}
              </span>
              <button
                type="button"
                onClick={() => void api.openLocalPath(zipDir, 'explorer')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[10.5px] font-medium text-slate-600 hover:border-sky-200 hover:bg-sky-50 hover:text-sky-700"
              >
                <FolderOpen className="h-3 w-3" />
                <span>{isZh ? '打开所在目录' : 'Open Folder'}</span>
              </button>
            </div>
            <div className="rounded-lg bg-slate-50 px-2.5 py-1.5 font-mono text-[10.5px] break-all text-slate-600">
              {result.zipPath} ({(result.sizeBytes / 1024).toFixed(1)} KB)
            </div>
            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="truncate font-mono text-[10.5px] text-slate-500">
                SHA-256: {result.sha256}
              </span>
              <button
                type="button"
                onClick={() => void copyText(result.sha256, 'sha')}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10.5px] font-medium text-sky-700 hover:bg-sky-100"
              >
                {copiedKey === 'sha' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                <span>{copiedKey === 'sha' ? (isZh ? '已复制' : 'Copied') : 'SHA-256'}</span>
              </button>
            </div>
          </div>

          {/* Registry Entry Snippet */}
          <div className="space-y-2 rounded-xl border border-slate-200/80 bg-white p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-800">
                {isZh
                  ? '2. 复制以下片段追加到 marketplace/registry.json 并提 PR'
                  : '2. Append this entry to marketplace/registry.json & open a PR'}
              </span>
              <button
                type="button"
                onClick={() => void copyText(result.registryEntryJson, 'json')}
                className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-[10.5px] font-semibold text-sky-700 hover:bg-sky-100"
              >
                {copiedKey === 'json' ? (
                  <Check className="h-3 w-3" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                <span>
                  {copiedKey === 'json'
                    ? isZh
                      ? '已复制 JSON'
                      : 'Copied JSON'
                    : isZh
                      ? '复制片段'
                      : 'Copy Entry'}
                </span>
              </button>
            </div>
            <pre className="max-h-52 overflow-auto rounded-lg border border-slate-200/70 bg-slate-50 p-2.5 font-mono text-[10.5px] leading-relaxed text-slate-700">
              {result.registryEntryJson}
            </pre>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-slate-100 bg-[var(--surface-subtle)] px-5 py-3">
          <span className="text-[11px] text-slate-500">
            {isZh
              ? '先将 .zip 上传到你仓库的 GitHub Release，再点击右侧按钮在线发起 PR'
              : 'Upload the .zip to your GitHub Release, then submit your PR'}
          </span>
          <button
            type="button"
            onClick={() => openExternalBrowserUrl(result.prGuideUrl)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-[0_2px_8px_-2px_rgba(2,132,199,0.4)] transition hover:bg-sky-500"
          >
            <GitPullRequest className="h-3.5 w-3.5" />
            <span>{isZh ? '去 GitHub 发起 PR' : 'Open GitHub PR'}</span>
            <ExternalLink className="h-3 w-3" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function PluginRegistriesPanel({
  registries,
  isZh,
  onChanged
}: {
  registries: PluginRegistrySource[];
  isZh: boolean;
  onChanged: () => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [adding, setAdding] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    setAdding(true);
    setErrMsg(null);
    try {
      await api.addPluginRegistry({ name: name.trim(), url: url.trim() });
      setName('');
      setUrl('');
      await onChanged();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="space-y-3 rounded-2xl border border-sky-200/80 bg-sky-50/35 p-3.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-semibold text-slate-900">
          <Rss className="h-3.5 w-3.5 text-sky-600" />
          <span>
            {isZh
              ? '社区与团队第三方订阅源（类似 Homebrew Tap）'
              : 'Community & Team Registry Sources'}
          </span>
        </div>
        <span className="text-[10.5px] text-slate-500">
          {isZh
            ? '第三方源不可覆盖官方 com.phasor.* 插件 ID'
            : 'Third-party sources cannot shadow official com.phasor.* IDs'}
        </span>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-white px-3 py-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 font-semibold text-slate-800">
              <ShieldCheck className="h-3.5 w-3.5 text-sky-600" />
              <span>{isZh ? 'Phasor 官方商店主源' : 'Phasor Official Registry'}</span>
              <span className="rounded-full bg-sky-50 px-1.5 py-0.5 text-[9.5px] font-medium text-sky-700">
                {isZh ? '默认启用' : 'Built-in'}
              </span>
            </div>
            <div className="truncate font-mono text-[10px] text-slate-400">
              https://raw.githubusercontent.com/emo-xiaoyu/Phasor/main/marketplace/registry.json
            </div>
          </div>
        </div>

        {registries.map((src) => (
          <div
            key={src.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white px-3 py-2"
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-slate-800">{src.name}</span>
                <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500">
                  {src.lastPluginCount} {isZh ? '款插件' : 'plugins'}
                </span>
                {src.lastError && (
                  <span className="rounded bg-rose-50 px-1.5 py-0.5 text-[10px] text-rose-600">
                    {src.lastError}
                  </span>
                )}
              </div>
              <div className="truncate font-mono text-[10px] text-slate-400">{src.url}</div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={async () => {
                  await api.updatePluginRegistry(src.id, { enabled: !src.enabled });
                  await onChanged();
                }}
                className={`rounded-lg px-2 py-1 text-[10.5px] font-semibold transition ${
                  src.enabled
                    ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                    : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                }`}
              >
                {src.enabled ? (isZh ? '已启用' : 'On') : isZh ? '已暂停' : 'Off'}
              </button>
              <button
                type="button"
                onClick={async () => {
                  await api.removePluginRegistry(src.id);
                  await onChanged();
                }}
                className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-500"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>

      <form onSubmit={handleAdd} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={
            isZh ? '订阅源名称（如：团队内网插件源）' : 'Source name (e.g. Team Plugins)'
          }
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] outline-none focus:border-sky-400 sm:col-span-4"
        />
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          required
          placeholder="https://.../registry.json"
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] outline-none focus:border-sky-400 sm:col-span-6"
        />
        <button
          type="submit"
          disabled={adding || !url.trim()}
          className="inline-flex items-center justify-center gap-1 rounded-lg bg-sky-600 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-sky-500 disabled:opacity-40 sm:col-span-2"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{adding ? (isZh ? '校验中' : 'Checking') : isZh ? '订阅' : 'Add'}</span>
        </button>
      </form>
      {errMsg && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-700">
          {errMsg}
        </div>
      )}
    </div>
  );
}
