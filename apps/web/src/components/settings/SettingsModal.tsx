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
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../../i18n';
import { appleSpring, modalBackdropVariants, modalPanelVariants } from '../../lib/motion';
import { type SettingsTab, usePhasorStore } from '../../store';
import { AccountsPoolTab } from './AccountsPoolTab';
import { AgentAuthModal } from './AgentAuthModal';
import { AgentEnginesTab } from './AgentEnginesTab';
import { ChannelsMobileTab } from './ChannelsMobileTab';
import { DeviceControlTab } from './DeviceControlTab';
import { ExperimentalLabTab } from './ExperimentalLabTab';
import { GeneralSystemTab } from './GeneralSystemTab';
import { GitWorktreeTab } from './GitWorktreeTab';
import { McpServersTab } from './McpServersTab';
import { NetworkProxyTab } from './NetworkProxyTab';
import { NotificationsDanmakuTab } from './NotificationsDanmakuTab';
import { OrchestrationTab } from './OrchestrationTab';
import { PermissionsTab } from './PermissionsTab';
import { PersonalBotTab } from './PersonalBotTab';
import { PluginsHubTab } from './PluginsHubTab';
import { ProjectsSnippetsTab } from './ProjectsSnippetsTab';
import { ProvidersHubTab } from './ProvidersHubTab';
import { QuotasDisplayTab } from './QuotasDisplayTab';
import { RemoteHostsTab } from './RemoteHostsTab';
import { SkillsRegistryTab } from './SkillsRegistryTab';
import { SpecialistsTab } from './SpecialistsTab';
import { UsageAnalyticsTab } from './UsageAnalyticsTab';
import { WebSearchTab } from './WebSearchTab';
import { VoiceTab } from './VoiceTab';

interface NavItem {
  id: SettingsTab;
  icon: typeof Bot;
  ready: boolean;
}

export function SettingsModal() {
  const { showSettingsModal, closeSettings, settingsTab, openSettings, authModalState } =
    usePhasorStore();
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const contentScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    contentScrollRef.current?.scrollTo({ top: 0 });
  }, [settingsTab]);

  useEffect(() => {
    if (!showSettingsModal || authModalState?.open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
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
        { id: 'notifications', icon: Bell, ready: true },
        { id: 'voice', icon: Mic, ready: true },
        { id: 'general', icon: Settings2, ready: true },
        { id: 'experimental', icon: FlaskConical, ready: true }
      ]
    }
  ];

  const q = query.trim().toLowerCase();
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
          onClick={closeSettings}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/24 p-3 backdrop-blur-md sm:p-6"
        >
          <motion.div
            key="settings-panel"
            variants={modalPanelVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onClick={(e) => e.stopPropagation()}
            className="apple-glass-panel flex h-[92dvh] w-full max-w-6xl overflow-hidden rounded-2xl border border-slate-200/90 !bg-[#F7F8FA] sm:h-[88vh]"
          >
        {/* Left Navigation Sidebar (Desktop) */}
        <aside className="hidden w-60 shrink-0 flex-col border-r border-slate-200/70 bg-[#F4F5F7] md:flex">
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
                className="w-full rounded-lg bg-black/[0.045] py-1.5 pr-2.5 pl-8 text-xs text-slate-800 outline-none transition focus:bg-white focus:ring-1 focus:ring-slate-900/15"
              />
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto pr-1 text-xs">
              {groups.map((group) => {
                const filtered = group.items.filter((item) => {
                  if (!q) return true;
                  return (
                    t.settings.tabs[item.id].toLowerCase().includes(q) ||
                    group.title.toLowerCase().includes(q)
                  );
                });
                if (filtered.length === 0) return null;

                return (
                  <div key={group.title}>
                    <div className="mb-1 px-2 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                      {group.title}
                    </div>
                    <div className="space-y-0.5">
                      {filtered.map((item) => {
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
                              <Icon className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-slate-900' : 'text-slate-400'}`} />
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
                );
              })}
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

          <div ref={contentScrollRef} className="flex-1 overflow-y-auto px-6 py-5">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={settingsTab}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                className="mx-auto max-w-4xl pb-4"
              >
                {settingsTab === 'bot' && <PersonalBotTab />}
                {settingsTab === 'agents' && <AgentEnginesTab />}
                {settingsTab === 'accounts' && <AccountsPoolTab />}
                {settingsTab === 'providers' && <ProvidersHubTab />}
                {settingsTab === 'quotas' && <QuotasDisplayTab />}
                {settingsTab === 'usage' && <UsageAnalyticsTab />}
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
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
          </motion.div>
          <AgentAuthModal />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
