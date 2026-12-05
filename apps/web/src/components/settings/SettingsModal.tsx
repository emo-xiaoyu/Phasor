import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import {
  Bell,
  Bot,
  Cloud,
  FolderGit2,
  Gauge,
  GitBranch,
  Globe,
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
  X
} from 'lucide-react';
import { useRef, useState } from 'react';
import { useI18n } from '../../i18n';
import { type SettingsTab, usePhasorStore } from '../../store';
import { AccountsPoolTab } from './AccountsPoolTab';
import { AgentAuthModal } from './AgentAuthModal';
import { AgentEnginesTab } from './AgentEnginesTab';
import { ChannelsMobileTab } from './ChannelsMobileTab';
import { GeneralSystemTab } from './GeneralSystemTab';
import { GitWorktreeTab } from './GitWorktreeTab';
import { McpServersTab } from './McpServersTab';
import { NetworkProxyTab } from './NetworkProxyTab';
import { NotificationsDanmakuTab } from './NotificationsDanmakuTab';
import { PermissionsTab } from './PermissionsTab';
import { PersonalBotTab } from './PersonalBotTab';
import { PluginsHubTab } from './PluginsHubTab';
import { ProjectsSnippetsTab } from './ProjectsSnippetsTab';
import { ProvidersHubTab } from './ProvidersHubTab';
import { QuotasDisplayTab } from './QuotasDisplayTab';
import { RemoteHostsTab } from './RemoteHostsTab';
import { SkillsRegistryTab } from './SkillsRegistryTab';
import { SpecialistsTab } from './SpecialistsTab';

interface NavItem {
  id: SettingsTab;
  icon: typeof Bot;
  ready: boolean;
}

export function SettingsModal() {
  const { showSettingsModal, closeSettings, settingsTab, openSettings, settings } = usePhasorStore();
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const dialogRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const reduceMotion =
    settings.general.laserIntensity === 'off' ||
    (typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  useGSAP(
    () => {
      if (!showSettingsModal || !dialogRef.current || reduceMotion) return;
      gsap.fromTo(
        dialogRef.current,
        { scale: 0.96, y: 14, autoAlpha: 0 },
        { scale: 1, y: 0, autoAlpha: 1, duration: 0.3, ease: 'expo.out', clearProps: 'transform' }
      );
    },
    { dependencies: [showSettingsModal, reduceMotion], scope: dialogRef }
  );

  useGSAP(
    () => {
      if (!showSettingsModal || !contentRef.current || reduceMotion) return;
      gsap.fromTo(
        contentRef.current,
        { y: 8, autoAlpha: 0 },
        { y: 0, autoAlpha: 1, duration: 0.22, ease: 'power2.out', clearProps: 'transform' }
      );
    },
    { dependencies: [settingsTab, showSettingsModal, reduceMotion], scope: contentRef }
  );

  if (!showSettingsModal) return null;

  const groups: Array<{ title: string; items: NavItem[] }> = [
    {
      title: t.settings.groups.hub,
      items: [
        { id: 'bot', icon: Sparkles, ready: true },
        { id: 'agents', icon: Bot, ready: true },
        { id: 'accounts', icon: UserCheck, ready: true },
        { id: 'providers', icon: Cloud, ready: true },
        { id: 'quotas', icon: Gauge, ready: true },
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
        { id: 'general', icon: Settings2, ready: true }
      ]
    }
  ];

  const q = query.trim().toLowerCase();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/30 p-3 backdrop-blur-sm sm:p-6"
      onClick={closeSettings}
    >
      <div
        ref={dialogRef}
        onClick={(e) => e.stopPropagation()}
        className="flex h-[88vh] w-full max-w-6xl overflow-hidden rounded-2xl border border-slate-200/90 bg-[#F7F8FA] shadow-[0_28px_70px_-15px_rgba(15,23,42,0.28)]"
      >
        {/* Left Navigation Sidebar */}
        <aside className="flex w-64 shrink-0 flex-col border-r border-slate-200/80 bg-white/95 p-3.5">
          <div className="mb-3 flex items-center justify-between px-1">
            <span className="text-sm font-bold text-slate-900">{t.settings.title}</span>
            <button
              type="button"
              onClick={closeSettings}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="relative mb-3">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.settings.searchPlaceholder}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pr-2.5 pl-8 text-xs text-slate-800 outline-none focus:border-sky-400 focus:bg-white"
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
                          className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left font-medium transition ${
                            active
                              ? 'bg-sky-50 text-sky-900'
                              : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <Icon className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-sky-600' : 'text-slate-400'}`} />
                            <span className="truncate">{t.settings.tabs[item.id]}</span>
                          </span>
                          {!item.ready && (
                            <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[9px] text-slate-400">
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
        </aside>

        {/* Right Content Area */}
        <div className="flex-1 overflow-y-auto p-6">
          <div ref={contentRef} className="mx-auto max-w-4xl">
            {settingsTab === 'bot' && <PersonalBotTab />}
            {settingsTab === 'agents' && <AgentEnginesTab />}
            {settingsTab === 'accounts' && <AccountsPoolTab />}
            {settingsTab === 'providers' && <ProvidersHubTab />}
            {settingsTab === 'quotas' && <QuotasDisplayTab />}
            {settingsTab === 'notifications' && <NotificationsDanmakuTab />}
            {settingsTab === 'plugins' && <PluginsHubTab />}
            {settingsTab === 'specialists' && <SpecialistsTab />}
            {settingsTab === 'proxy' && <NetworkProxyTab />}
            {settingsTab === 'permissions' && <PermissionsTab />}
            {settingsTab === 'git' && <GitWorktreeTab />}
            {settingsTab === 'projects' && <ProjectsSnippetsTab />}
            {settingsTab === 'skills' && <SkillsRegistryTab />}
            {settingsTab === 'mcp' && <McpServersTab />}
            {settingsTab === 'channels' && <ChannelsMobileTab />}
            {settingsTab === 'remote' && <RemoteHostsTab />}
            {settingsTab === 'general' && <GeneralSystemTab />}
          </div>
        </div>
      </div>
      <AgentAuthModal />
    </div>
  );
}
