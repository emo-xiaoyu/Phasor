import {
  BarChart3,
  Bell,
  Bot,
  Cloud,
  FlaskConical,
  FolderGit2,
  Gauge,
  GitBranch,
  Globe,
  Mic,
  Monitor,
  Package,
  Plug,
  Radio,
  Search,
  Server,
  Settings2,
  Shield,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Workflow,
  X
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useI18n } from '../../i18n';
import { appleSpring, modalBackdropVariants, modalPanelVariants } from '../../lib/motion';
import { type SettingsTab, usePhasorStore } from '../../store';

const AccountsPoolTab = lazy(() =>
  import('./AccountsPoolTab').then((m) => ({ default: m.AccountsPoolTab }))
);
const AgentEnginesTab = lazy(() =>
  import('./AgentEnginesTab').then((m) => ({ default: m.AgentEnginesTab }))
);
const ChannelsMobileTab = lazy(() =>
  import('./ChannelsMobileTab').then((m) => ({ default: m.ChannelsMobileTab }))
);
const DeviceControlTab = lazy(() =>
  import('./DeviceControlTab').then((m) => ({ default: m.DeviceControlTab }))
);
const ExperimentalLabTab = lazy(() =>
  import('./ExperimentalLabTab').then((m) => ({ default: m.ExperimentalLabTab }))
);
const GeneralSystemTab = lazy(() =>
  import('./GeneralSystemTab').then((m) => ({ default: m.GeneralSystemTab }))
);
const GitWorktreeTab = lazy(() =>
  import('./GitWorktreeTab').then((m) => ({ default: m.GitWorktreeTab }))
);
const McpServersTab = lazy(() =>
  import('./McpServersTab').then((m) => ({ default: m.McpServersTab }))
);
const MiniHudTab = lazy(() => import('./MiniHudTab').then((m) => ({ default: m.MiniHudTab })));
const NetworkProxyTab = lazy(() =>
  import('./NetworkProxyTab').then((m) => ({ default: m.NetworkProxyTab }))
);
const NotificationsDanmakuTab = lazy(() =>
  import('./NotificationsDanmakuTab').then((m) => ({ default: m.NotificationsDanmakuTab }))
);
const OrchestrationTab = lazy(() =>
  import('./OrchestrationTab').then((m) => ({ default: m.OrchestrationTab }))
);
const PermissionsTab = lazy(() =>
  import('./PermissionsTab').then((m) => ({ default: m.PermissionsTab }))
);
const PersonalBotTab = lazy(() =>
  import('./PersonalBotTab').then((m) => ({ default: m.PersonalBotTab }))
);
const PluginsHubTab = lazy(() =>
  import('./PluginsHubTab').then((m) => ({ default: m.PluginsHubTab }))
);
const ProjectsSnippetsTab = lazy(() =>
  import('./ProjectsSnippetsTab').then((m) => ({ default: m.ProjectsSnippetsTab }))
);
const ProvidersHubTab = lazy(() =>
  import('./ProvidersHubTab').then((m) => ({ default: m.ProvidersHubTab }))
);
const QuotasDisplayTab = lazy(() =>
  import('./QuotasDisplayTab').then((m) => ({ default: m.QuotasDisplayTab }))
);
const RemoteHostsTab = lazy(() =>
  import('./RemoteHostsTab').then((m) => ({ default: m.RemoteHostsTab }))
);
const SkillsRegistryTab = lazy(() =>
  import('./SkillsRegistryTab').then((m) => ({ default: m.SkillsRegistryTab }))
);
const SpecialistsTab = lazy(() =>
  import('./SpecialistsTab').then((m) => ({ default: m.SpecialistsTab }))
);
const UsageAnalyticsTab = lazy(() =>
  import('./UsageAnalyticsTab').then((m) => ({ default: m.UsageAnalyticsTab }))
);
const WebSearchTab = lazy(() =>
  import('./WebSearchTab').then((m) => ({ default: m.WebSearchTab }))
);
const VoiceTab = lazy(() => import('./VoiceTab').then((m) => ({ default: m.VoiceTab })));

interface NavItem {
  id: SettingsTab;
  icon: typeof Bot;
  ready: boolean;
}

const TAB_SEARCH_KEYWORDS: Record<SettingsTab, string> = {
  bot: 'bot assistant patrol 助手 巡检 机器人',
  agents:
    'agent cli engine model claude codex gemini pi opencode omp grok dsh acp 引擎 模型 安装 更新',
  accounts: 'account login oauth auth quota key 账号 登录 授权 额度 密钥',
  providers:
    'provider api key base url relay token plan deepseek openrouter anthropic openai 服务商 中转 套餐 密钥',
  quotas: 'quota statusbar usage limit 额度 状态栏 用量',
  usage: 'usage cost analytics token 统计 消耗 费用',
  specialists: 'specialist role prompt 专员 角色 提示词',
  proxy: 'proxy network http https no_proxy 代理 网络',
  permissions: 'permission approval security full-auto plan 权限 审批 安全 模式',
  git: 'git worktree branch merge diff 分支 工作树 合并',
  projects: 'project repo workspace snippet command 项目 仓库 快捷指令',
  plugins: 'plugin marketplace theme registry 插件 市场 主题 社区 源',
  orchestration: 'orchestration delegation subtopic multi-agent 编排 委派 子主题 多智能体',
  deviceControl: 'browser computer desktop cdp control 浏览器 计算机 控制 桌面',
  webSearch: 'web search fetch 联网 搜索 网页',
  skills: 'skill skills SKILL.md 技能',
  mcp: 'mcp server tool 协议 工具',
  channels: 'mobile remote phone qr tunnel tailscale 手机 远程 二维码 移动端',
  remote: 'remote host wsl ssh 远程 主机',
  miniHud: 'hud widget floating ball desktop 浮窗 悬浮球 桌面',
  notifications: 'notification danmaku toast alert 通知 弹幕 提醒',
  voice: 'voice tts speech audio 语音 播报',
  general:
    'general theme language bubble navigator appearance logs 常规 外观 气泡 导航 语言 日志 主题',
  experimental: 'experimental lab beta feature 实验 实验室'
};

export function SettingsModal() {
  const { showSettingsModal, closeSettings, settingsTab, openSettings, authModalState } =
    usePhasorStore();
  const { t, locale } = useI18n();
  const isZh = locale === 'zh';
  const [query, setQuery] = useState('');
  const contentScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    contentScrollRef.current?.scrollTo({ top: 0 });
  }, [settingsTab]);

  useEffect(() => {
    if (!showSettingsModal || authModalState?.open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (document.querySelector('[data-settings-submodal="true"]')) return;
        closeSettings();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showSettingsModal, authModalState?.open, closeSettings]);

  const groups: Array<{ title: string; items: NavItem[] }> = [
    {
      title: t.settings.groups.hub,
      items: [
        { id: 'bot', icon: Sparkles, ready: true },
        { id: 'agents', icon: Bot, ready: true },
        { id: 'accounts', icon: UserCheck, ready: true },
        { id: 'providers', icon: Cloud, ready: true },
        { id: 'quotas', icon: Gauge, ready: true },
        { id: 'usage', icon: BarChart3, ready: true },
        { id: 'specialists', icon: ShieldCheck, ready: true },
        { id: 'proxy', icon: Globe, ready: true }
      ]
    },
    {
      title: t.settings.groups.workspace,
      items: [
        { id: 'permissions', icon: Shield, ready: true },
        { id: 'git', icon: GitBranch, ready: true },
        { id: 'projects', icon: FolderGit2, ready: true }
      ]
    },
    {
      title: t.settings.groups.extensions,
      items: [
        { id: 'plugins', icon: Package, ready: true },
        { id: 'orchestration', icon: Workflow, ready: true },
        { id: 'deviceControl', icon: Monitor, ready: true },
        { id: 'webSearch', icon: Search, ready: true },
        { id: 'skills', icon: Sparkles, ready: true },
        { id: 'mcp', icon: Plug, ready: true },
        { id: 'channels', icon: Radio, ready: true },
        { id: 'remote', icon: Server, ready: true }
      ]
    },
    {
      title: t.settings.groups.system,
      items: [
        { id: 'miniHud', icon: Sparkles, ready: true },
        { id: 'notifications', icon: Bell, ready: true },
        { id: 'voice', icon: Mic, ready: true },
        { id: 'general', icon: Settings2, ready: true },
        { id: 'experimental', icon: FlaskConical, ready: true }
      ]
    }
  ];

  const q = query.trim().toLowerCase();
  const filteredGroups = groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        if (!q) return true;
        return (
          t.settings.tabs[item.id].toLowerCase().includes(q) ||
          group.title.toLowerCase().includes(q) ||
          item.id.toLowerCase().includes(q) ||
          TAB_SEARCH_KEYWORDS[item.id].toLowerCase().includes(q)
        );
      })
    }))
    .filter((group) => group.items.length > 0);
  const activeMeta = (() => {
    for (const group of groups) {
      const found = group.items.find((item) => item.id === settingsTab);
      if (found) {
        return { groupTitle: group.title, item: found };
      }
    }
    return { groupTitle: groups[0].title, item: groups[0].items[0] };
  })();
  const ActiveTabIcon = activeMeta.item.icon;

  return (
    <AnimatePresence>
      {showSettingsModal && (
        <motion.div
          key="settings-backdrop"
          variants={modalBackdropVariants}
          initial="hidden"
          animate="visible"
          exit="exit"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              closeSettings();
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/24 p-3 backdrop-blur-md sm:p-6"
        >
          <motion.div
            key="settings-panel"
            variants={modalPanelVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onMouseDown={(e) => e.stopPropagation()}
            className="apple-glass-panel flex h-[92dvh] w-full max-w-6xl overflow-hidden rounded-2xl border border-slate-200/90 !bg-[var(--surface-bg)] sm:h-[88vh]"
          >
            {/* Left Navigation Sidebar (Desktop) */}
            <aside className="hidden w-60 shrink-0 flex-col border-r border-slate-200/70 bg-[var(--surface-rail)] md:flex">
              <div className="flex h-[52px] shrink-0 items-center gap-2 border-b border-black/[0.05] px-4">
                <Settings2 className="h-4 w-4 shrink-0 text-slate-500" />
                <span className="text-[13.5px] font-semibold tracking-tight text-slate-900">
                  {t.settings.title}
                </span>
              </div>

              <div className="flex flex-1 flex-col overflow-hidden p-2.5">
                <div className="relative mb-3 shrink-0">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={t.settings.searchPlaceholder}
                    className="w-full rounded-lg bg-black/[0.045] py-1.5 pr-7 pl-8 text-xs text-slate-800 outline-none transition focus:bg-white focus:ring-1 focus:ring-slate-900/15"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery('')}
                      aria-label={isZh ? '清空搜索' : 'Clear search'}
                      className="absolute top-1/2 right-1.5 inline-flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 transition hover:bg-black/[0.06] hover:text-slate-700"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>

                <div className="flex-1 space-y-4 overflow-y-auto pr-1 text-xs">
                  {filteredGroups.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 bg-white/70 px-3 py-5 text-center">
                      <div className="text-[11px] font-medium text-slate-500">
                        {isZh ? '未找到匹配的设置项' : 'No matching settings'}
                      </div>
                      <button
                        type="button"
                        onClick={() => setQuery('')}
                        className="mt-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[10.5px] font-medium text-sky-700 transition hover:bg-sky-50"
                      >
                        {isZh ? '清空搜索' : 'Clear search'}
                      </button>
                    </div>
                  ) : (
                    filteredGroups.map((group) => (
                      <div key={group.title}>
                        <div className="mb-1 px-2 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                          {group.title}
                        </div>
                        <div className="space-y-0.5">
                          {group.items.map((item) => {
                            const Icon = item.icon;
                            const active = settingsTab === item.id;
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => openSettings(item.id)}
                                className={`relative flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left font-medium transition-colors ${
                                  active
                                    ? 'text-slate-950'
                                    : 'text-slate-600 hover:bg-black/[0.04] hover:text-slate-900'
                                }`}
                              >
                                {active && (
                                  <motion.span
                                    layoutId="settings-nav-active-pill"
                                    transition={appleSpring}
                                    className="pointer-events-none absolute inset-0 rounded-lg bg-white shadow-[0_1px_3px_rgba(15,23,42,0.06)] ring-[0.5px] ring-slate-900/[0.08]"
                                  />
                                )}
                                <span className="relative z-10 flex min-w-0 items-center gap-2">
                                  <Icon
                                    className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-slate-900' : 'text-slate-400'}`}
                                  />
                                  <span className="truncate">{t.settings.tabs[item.id]}</span>
                                </span>
                                {!item.ready && (
                                  <span className="relative z-10 shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[9px] text-slate-400">
                                    {t.settings.comingSoon}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </aside>

            {/* Right Content Column with Aligned Sticky Header */}
            <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-white">
              <header className="flex h-[52px] shrink-0 items-center justify-between gap-2 border-b border-slate-100 bg-white/92 px-3 backdrop-blur-md sm:px-6">
                <div className="flex min-w-0 flex-1 items-center gap-2 text-xs">
                  <select
                    aria-label={t.settings.title}
                    value={settingsTab}
                    onChange={(e) => openSettings(e.target.value as SettingsTab)}
                    className="max-w-[220px] truncate rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-900 outline-none focus:border-sky-400 md:hidden"
                  >
                    {groups.map((group) => (
                      <optgroup key={group.title} label={group.title}>
                        {group.items.map((item) => (
                          <option key={item.id} value={item.id}>
                            {t.settings.tabs[item.id]}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                  <span className="hidden shrink-0 font-medium text-slate-400 md:inline">
                    {activeMeta.groupTitle}
                  </span>
                  <span className="hidden text-slate-300 md:inline">/</span>
                  <span className="hidden min-w-0 items-center gap-1.5 font-semibold text-slate-900 md:inline-flex">
                    <ActiveTabIcon className="h-3.5 w-3.5 shrink-0 text-slate-700" />
                    <span className="truncate">{t.settings.tabs[settingsTab]}</span>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={closeSettings}
                  aria-label="Close"
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </header>

              <div ref={contentScrollRef} className="relative flex-1 overflow-y-auto px-6 py-5">
                <AnimatePresence mode="popLayout" initial={false}>
                  <motion.div
                    key={settingsTab}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{
                      opacity: 1,
                      y: 0,
                      transition: { duration: 0.15, ease: [0.22, 1, 0.36, 1] }
                    }}
                    exit={{
                      opacity: 0,
                      y: -2,
                      transition: { duration: 0.09, ease: [0.32, 0, 0.67, 0] }
                    }}
                    className="mx-auto w-full max-w-4xl pb-4"
                  >
                    <Suspense
                      fallback={
                        <div className="flex h-44 items-center justify-center text-xs text-slate-400">
                          {locale === 'zh' ? '正在加载配置页...' : 'Loading settings...'}
                        </div>
                      }
                    >
                      {settingsTab === 'bot' && <PersonalBotTab />}
                      {settingsTab === 'agents' && <AgentEnginesTab />}
                      {settingsTab === 'accounts' && <AccountsPoolTab />}
                      {settingsTab === 'providers' && <ProvidersHubTab />}
                      {settingsTab === 'quotas' && <QuotasDisplayTab />}
                      {settingsTab === 'usage' && <UsageAnalyticsTab />}
                      {settingsTab === 'miniHud' && <MiniHudTab />}
                      {settingsTab === 'notifications' && <NotificationsDanmakuTab />}
                      {settingsTab === 'voice' && <VoiceTab />}
                      {settingsTab === 'plugins' && <PluginsHubTab />}
                      {settingsTab === 'specialists' && <SpecialistsTab />}
                      {settingsTab === 'proxy' && <NetworkProxyTab />}
                      {settingsTab === 'permissions' && <PermissionsTab />}
                      {settingsTab === 'git' && <GitWorktreeTab />}
                      {settingsTab === 'projects' && <ProjectsSnippetsTab />}
                      {settingsTab === 'skills' && <SkillsRegistryTab />}
                      {settingsTab === 'orchestration' && <OrchestrationTab />}
                      {settingsTab === 'deviceControl' && <DeviceControlTab />}
                      {settingsTab === 'webSearch' && <WebSearchTab />}
                      {settingsTab === 'mcp' && <McpServersTab />}
                      {settingsTab === 'channels' && <ChannelsMobileTab />}
                      {settingsTab === 'remote' && <RemoteHostsTab />}
                      {settingsTab === 'general' && <GeneralSystemTab />}
                      {settingsTab === 'experimental' && <ExperimentalLabTab />}
                    </Suspense>
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
