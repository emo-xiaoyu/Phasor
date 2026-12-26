import type {
  ChatBubbleStyle,
  ChatTurnNavStyle,
  DelegationHubPreset,
  GeneralSettings,
  SystemDiagnostics,
  TraceIconPreset
} from '@phasor/protocol';
import {
  Bell,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  FolderOpen,
  Keyboard,
  Link2,
  ListTree,
  MessageSquare,
  Palette,
  Power,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Volume2
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../../api';
import { useI18n } from '../../i18n';
import {
  ALL_TRACE_ICON_ITEMS,
  renderTraceCategoryIcon,
  TRACE_ICON_PRESETS,
  type TraceIconCategory
} from '../../lib/trace-icons';
import { playPhasorChime, usePhasorStore } from '../../store';
import {
  DELEGATION_HUB_PRESETS,
  DelegationHubIcon,
  type DelegationHubState
} from '../DelegationHubIcon';

export function GeneralSystemTab() {
  const { settings, saveSettings, refreshAgents } = usePhasorStore();
  const { t, locale, setLocale } = useI18n();
  const gen = settings.general;

  const [diag, setDiag] = useState<SystemDiagnostics | null>(null);
  const [loadingDiag, setLoadingDiag] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<{
    currentVersion: string;
    latestVersion: string | null;
    updateAvailable: boolean;
    releaseUrl: string;
    downloadUrl?: string | null;
    error: string | null;
  } | null>(null);
  const [downloadingUpdate, setDownloadingUpdate] = useState(false);
  const [downloadUpdateMsg, setDownloadUpdateMsg] = useState<string | null>(null);
  const [sysIntegration, setSysIntegration] = useState<{
    osKeychainActive: boolean;
    protocolRegistered: boolean;
    launchAtLogin: boolean;
    platform: string;
  } | null>(null);
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const [showAllTraceIcons, setShowAllTraceIcons] = useState(false);
  const [hubPreviewState, setHubPreviewState] = useState<DelegationHubState>('running');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadDiag = async () => {
    setLoadingDiag(true);
    try {
      setDiag(await api.getSystemDiagnostics());
    } finally {
      setLoadingDiag(false);
    }
  };

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    try {
      const info = await api.checkForUpdates();
      setUpdateInfo(info);
    } finally {
      setCheckingUpdate(false);
    }
  };

  useEffect(() => {
    void loadDiag();
    if (window.phasorDesktop?.getSystemIntegrationStatus) {
      void window.phasorDesktop
        .getSystemIntegrationStatus()
        .then((st) => setSysIntegration(st))
        .catch(() => {});
    }
  }, []);

  const patchGen = (patch: Partial<GeneralSettings>) =>
    saveSettings({ general: { ...gen, ...patch } });

  const handleToggleDesktopNotify = async (checked: boolean) => {
    if (checked && typeof Notification !== 'undefined' && Notification.permission === 'default') {
      await Notification.requestPermission().catch(() => {});
    }
    await patchGen({ desktopNotifications: checked });
  };

  const handleExport = async () => {
    const data = await api.exportSettings();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `phasor-settings-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as Record<string, unknown>;
      await api.importSettings(parsed);
      await saveSettings(parsed);
      setImportMsg(t.settings.generalTab.importSuccess);
      setTimeout(() => setImportMsg(null), 3000);
    } catch {
      // Ignore malformed import file
    } finally {
      e.target.value = '';
    }
  };

  const handleClearCache = async () => {
    await api.clearSystemCache();
    await loadDiag();
    void refreshAgents();
  };

  return (
    <div className="space-y-5 text-xs">
      <div>
        <h3 className="text-base font-bold text-slate-900">{t.settings.generalTab.title}</h3>
        <p className="mt-0.5 text-[11px] text-slate-500">{t.settings.generalTab.subtitle}</p>
      </div>

      {/* Appearance & Motion */}
      <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <Palette className="h-4 w-4 text-sky-600" />
            <span>{t.settings.generalTab.themeLabel}</span>
          </div>
          <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-100/80 p-1">
            {(['porcelain', 'frost', 'slate'] as const).map((theme) => {
              const isSelected = !gen.activePluginThemeId && gen.surfaceTheme === theme;
              const swatchCls =
                theme === 'porcelain'
                  ? 'bg-[#F6F4EF] ring-[#9A5B25]/55'
                  : theme === 'frost'
                    ? 'bg-[#EEF2F7] ring-[#2563EB]/55'
                    : 'bg-[#F3F3F1] ring-[#27272A]/55';
              return (
                <button
                  key={theme}
                  type="button"
                  onClick={() => void patchGen({ surfaceTheme: theme, activePluginThemeId: null })}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-medium transition ${
                    isSelected
                      ? 'bg-[var(--surface-card)] text-slate-950 shadow-2xs ring-[0.5px] ring-[var(--border-subtle)]'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ring-1 ${swatchCls}`} />
                  <span>{t.settings.generalTab.themes[theme]}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 p-4">
          <span className="font-semibold text-slate-900">{t.settings.generalTab.densityLabel}</span>
          <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-100/80 p-1">
            {(['comfortable', 'compact'] as const).map((density) => (
              <button
                key={density}
                type="button"
                onClick={() => void patchGen({ uiDensity: density })}
                className={`rounded-lg px-2.5 py-1 font-medium transition ${
                  gen.uiDensity === density
                    ? 'bg-white text-slate-950 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {t.settings.generalTab.densities[density]}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 p-4">
          <span className="font-semibold text-slate-900">{t.settings.generalTab.laserLabel}</span>
          <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-100/80 p-1">
            {(['standard', 'subtle', 'off'] as const).map((laser) => (
              <button
                key={laser}
                type="button"
                onClick={() => void patchGen({ laserIntensity: laser })}
                className={`rounded-lg px-2.5 py-1 font-medium transition ${
                  gen.laserIntensity === laser
                    ? 'bg-white text-slate-950 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {t.settings.generalTab.lasers[laser]}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 p-4">
          <span className="font-semibold text-slate-900">{t.settings.generalTab.langLabel}</span>
          <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-100/80 p-1">
            {(['zh', 'en'] as const).map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => setLocale(lang)}
                className={`rounded-lg px-2.5 py-1 font-medium transition ${
                  locale === lang
                    ? 'bg-white text-slate-950 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {lang === 'zh' ? '简体中文' : 'English'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Execution Trace Icon Presets */}
      <div className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-2">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-violet-600" />
            <div>
              <div className="font-semibold text-slate-900">
                {t.settings.generalTab.traceIconLabel}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                {t.settings.generalTab.traceIconDesc}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowAllTraceIcons((v) => !v)}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 transition hover:border-slate-300 hover:bg-white hover:text-slate-900"
          >
            <span>
              {showAllTraceIcons
                ? locale === 'zh'
                  ? '收起全部图标'
                  : 'Hide all icons'
                : locale === 'zh'
                  ? `查看全部 ${ALL_TRACE_ICON_ITEMS.length} 项图标`
                  : `View all ${ALL_TRACE_ICON_ITEMS.length} icons`}
            </span>
            {showAllTraceIcons ? (
              <ChevronUp className="h-3.5 w-3.5 text-slate-400" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
            )}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {TRACE_ICON_PRESETS.map((preset) => {
            const currentPreset: TraceIconPreset = gen.traceIconPreset ?? 'porcelain-mono';
            const active = currentPreset === preset.id;
            const previewCategories: Array<{ cat: TraceIconCategory; label: string }> = [
              { cat: 'thought', label: locale === 'zh' ? '思考' : 'Think' },
              { cat: 'file_read', label: locale === 'zh' ? '读取' : 'Read' },
              { cat: 'file_write', label: locale === 'zh' ? '编辑' : 'Edit' },
              { cat: 'command', label: locale === 'zh' ? '命令' : 'Run' },
              { cat: 'skill_read', label: 'Skill' },
              { cat: 'mcp_call', label: 'MCP' },
              { cat: 'subagent', label: locale === 'zh' ? '子代理' : 'Sub' },
              { cat: 'web_search', label: locale === 'zh' ? '搜索' : 'Web' }
            ];

            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => void patchGen({ traceIconPreset: preset.id })}
                className={`flex flex-col gap-2.5 rounded-xl border p-3 text-left transition ${
                  active
                    ? 'border-sky-500 bg-sky-50/35 ring-1 ring-sky-500/20'
                    : 'border-slate-200/85 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-slate-900">
                      {locale === 'zh' ? preset.nameZh : preset.nameEn}
                    </span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                        active ? 'bg-sky-100 text-sky-700' : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {locale === 'zh' ? preset.tagZh : preset.tagEn}
                    </span>
                  </div>
                  <span
                    className={`flex h-4 w-4 items-center justify-center rounded-full border ${
                      active ? 'border-sky-600 bg-sky-600 text-white' : 'border-slate-300 bg-white'
                    }`}
                  >
                    {active && <Check className="h-2.5 w-2.5" />}
                  </span>
                </div>

                {/* Live Mini Preview Strip */}
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-100 bg-slate-50/75 px-2.5 py-2">
                  {previewCategories.map((item) => (
                    <span
                      key={item.cat}
                      title={item.label}
                      className="inline-flex items-center gap-1 text-[10.5px] text-slate-600"
                    >
                      {renderTraceCategoryIcon(item.cat, {
                        preset: preset.id,
                        className: 'h-3.5 w-3.5 shrink-0'
                      })}
                      <span>{item.label}</span>
                    </span>
                  ))}
                </div>

                <p className="text-[11px] leading-relaxed text-slate-500">
                  {locale === 'zh' ? preset.descZh : preset.descEn}
                </p>
              </button>
            );
          })}
        </div>

        {showAllTraceIcons && (
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
            <div className="mb-2 flex items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-slate-700">
                {locale === 'zh'
                  ? `当前预设「${
                      TRACE_ICON_PRESETS.find(
                        (p) => p.id === (gen.traceIconPreset ?? 'porcelain-mono')
                      )?.nameZh ?? '瓷白极简'
                    }」全部过程图标`
                  : `All trace icons for "${
                      TRACE_ICON_PRESETS.find(
                        (p) => p.id === (gen.traceIconPreset ?? 'porcelain-mono')
                      )?.nameEn ?? 'Porcelain Mono'
                    }"`}
              </span>
              <span className="text-[10.5px] text-slate-400">
                {locale === 'zh'
                  ? `共 ${ALL_TRACE_ICON_ITEMS.length} 种执行状态`
                  : `${ALL_TRACE_ICON_ITEMS.length} step types`}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 md:grid-cols-4">
              {ALL_TRACE_ICON_ITEMS.map((item) => (
                <div
                  key={item.key}
                  className="flex items-center gap-2 rounded-lg border border-slate-200/70 bg-white px-2.5 py-1.5 text-[11px] text-slate-700"
                >
                  {renderTraceCategoryIcon(item.cat, {
                    preset: gen.traceIconPreset ?? 'porcelain-mono',
                    isSearch: item.isSearch,
                    className: 'h-3.5 w-3.5 shrink-0'
                  })}
                  <span className="truncate">{locale === 'zh' ? item.labelZh : item.labelEn}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Main Session Delegation Hub Icon Presets */}
      <div className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-2">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
            <div>
              <div className="font-semibold text-slate-900">
                {t.settings.generalTab.delegationHubLabel}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                {t.settings.generalTab.delegationHubDesc}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-slate-100/80 p-0.5 text-[10.5px]">
            {(
              [
                { id: 'running', zh: '执行中', en: 'Running' },
                { id: 'completed', zh: '已完成', en: 'Done' },
                { id: 'failed', zh: '执行失败', en: 'Failed' },
                { id: 'warning', zh: '中断/限流', en: 'Warn' }
              ] as const
            ).map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setHubPreviewState(st.id)}
                className={`rounded-lg px-2 py-0.5 font-medium transition ${
                  hubPreviewState === st.id
                    ? 'bg-white text-slate-950 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {locale === 'zh' ? st.zh : st.en}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {DELEGATION_HUB_PRESETS.map((preset) => {
            const currentHub: DelegationHubPreset = gen.delegationHubPreset ?? 'mobius-ribbon';
            const active = currentHub === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => void patchGen({ delegationHubPreset: preset.id })}
                className={`flex items-center gap-3 rounded-xl border p-3 text-left transition ${
                  active
                    ? 'border-sky-500 bg-sky-50/35 ring-1 ring-sky-500/20'
                    : 'border-slate-200/85 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                }`}
              >
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-slate-200/75 bg-[var(--surface-bg)]">
                  <DelegationHubIcon preset={preset.id} state={hubPreviewState} size={56} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate font-semibold text-slate-900">
                        {locale === 'zh' ? preset.nameZh : preset.nameEn}
                      </span>
                      <span
                        className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                          active ? 'bg-sky-100 text-sky-700' : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {locale === 'zh' ? preset.badgeZh : preset.badgeEn}
                      </span>
                    </div>
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                        active
                          ? 'border-sky-600 bg-sky-600 text-white'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {active && <Check className="h-2.5 w-2.5" />}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-slate-500">
                    {locale === 'zh' ? preset.descZh : preset.descEn}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* User Message Bubble Style */}
      <div className="space-y-2.5 rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-4 w-4 shrink-0 text-sky-600" />
            <span className="font-semibold text-slate-900">
              {t.settings.generalTab.chatBubbleStyleLabel}
            </span>
          </div>
          <span className="text-[11px] text-slate-400">
            {t.settings.generalTab.chatBubbleStyleDesc}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {(
            [
              'porcelain-card',
              'porcelain-pill',
              'editorial-strip',
              'editorial-quote'
            ] as ChatBubbleStyle[]
          ).map((styleId) => {
            const current: ChatBubbleStyle = gen.chatBubbleStyle ?? 'porcelain-card';
            const active = current === styleId;
            const meta = t.settings.generalTab.chatBubbleStyles[styleId];
            return (
              <button
                key={styleId}
                type="button"
                title={meta.desc}
                onClick={() => void patchGen({ chatBubbleStyle: styleId })}
                className={`flex w-full flex-col items-stretch gap-1.5 rounded-xl border p-2 text-left transition ${
                  active
                    ? 'border-sky-500 bg-sky-50/40 ring-1 ring-sky-500/20'
                    : 'border-slate-200/85 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                }`}
              >
                <div className="flex h-9 w-full items-center rounded-lg border border-slate-200/70 bg-[var(--surface-bg)] px-2">
                  {styleId === 'porcelain-card' && (
                    <div className="ml-auto truncate rounded-[9px] rounded-br-[3px] border border-slate-200/90 bg-[var(--surface-card)] px-2 py-0.5 text-[9.5px] leading-tight text-slate-700 shadow-[0_1px_3px_rgba(31,29,26,0.05)]">
                      {locale === 'zh' ? '检查这段逻辑' : 'Check logic'}
                    </div>
                  )}
                  {styleId === 'porcelain-pill' && (
                    <div className="ml-auto truncate rounded-[9px] rounded-br-[3px] bg-[var(--user-bubble-bg)] px-2 py-0.5 text-[9.5px] leading-tight text-[var(--user-bubble-fg)] ring-[0.5px] ring-[var(--user-bubble-border)]">
                      {locale === 'zh' ? '检查这段逻辑' : 'Check logic'}
                    </div>
                  )}
                  {styleId === 'editorial-strip' && (
                    <div className="w-full truncate rounded-[5px] rounded-l-[2px] border border-slate-200/80 border-l-[2.5px] border-l-sky-500 bg-white px-2 py-0.5 text-[9.5px] leading-tight text-slate-700">
                      {locale === 'zh' ? '检查这段逻辑' : 'Check logic'}
                    </div>
                  )}
                  {styleId === 'editorial-quote' && (
                    <div className="w-full border-b border-slate-300/80 pb-0.5 text-left">
                      <div className="font-mono text-[7.5px] leading-none font-semibold text-sky-600 uppercase">
                        Prompt #1
                      </div>
                      <div className="mt-0.5 truncate text-[9.5px] leading-tight font-medium text-slate-800">
                        {locale === 'zh' ? '检查这段逻辑' : 'Check logic'}
                      </div>
                    </div>
                  )}
                </div>
                <div className="w-full space-y-0.5 px-0.5">
                  <div className="flex w-full items-center justify-between gap-1">
                    <span className="truncate text-[11.5px] font-semibold text-slate-900">
                      {meta.name}
                    </span>
                    <span
                      className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border ${
                        active
                          ? 'border-sky-600 bg-sky-600 text-white'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {active && <Check className="h-2 w-2" />}
                    </span>
                  </div>
                  <p className="w-full truncate text-[10px] leading-tight text-slate-400">
                    {meta.desc}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Side Turn Navigator Style */}
      <div className="space-y-2.5 rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
          <div className="flex items-center gap-2">
            <ListTree className="h-4 w-4 shrink-0 text-sky-600" />
            <span className="font-semibold text-slate-900">
              {t.settings.generalTab.chatTurnNavLabel}
            </span>
          </div>
          <span className="text-[11px] text-slate-400">
            {t.settings.generalTab.chatTurnNavDesc}
          </span>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {(['tick-minimap', 'numbered-badges', 'off'] as ChatTurnNavStyle[]).map((navId) => {
            const rawCurrent = gen.chatTurnNavStyle ?? 'tick-minimap';
            const current: ChatTurnNavStyle =
              rawCurrent === 'numbered-badges' || rawCurrent === 'off'
                ? rawCurrent
                : 'tick-minimap';
            const active = current === navId;
            const meta = t.settings.generalTab.chatTurnNavStyles[navId];
            return (
              <button
                key={navId}
                type="button"
                title={meta.desc}
                onClick={() => void patchGen({ chatTurnNavStyle: navId })}
                className={`flex w-full items-center gap-2.5 rounded-xl border p-2.5 text-left transition ${
                  active
                    ? 'border-sky-500 bg-sky-50/40 ring-1 ring-sky-500/20'
                    : 'border-slate-200/85 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                }`}
              >
                <div className="flex h-11 w-9 shrink-0 flex-col items-center justify-center rounded-lg border border-slate-200/70 bg-[var(--surface-bg)]">
                  {navId === 'tick-minimap' && (
                    <div className="flex flex-col items-start gap-[3px]">
                      <span className="h-[2px] w-2.5 rounded-full bg-slate-300" />
                      <span className="h-[2px] w-3.5 rounded-full bg-slate-400" />
                      <span className="h-[2.5px] w-5 rounded-full bg-sky-500 shadow-[0_0_5px_rgba(14,165,233,0.45)]" />
                      <span className="h-[2px] w-3.5 rounded-full bg-slate-400" />
                      <span className="h-[2px] w-2 rounded-full bg-slate-300" />
                    </div>
                  )}
                  {navId === 'numbered-badges' && (
                    <div className="flex flex-col items-center gap-[1.5px] rounded-full border border-slate-200/80 bg-white px-0.5 py-0.5 font-mono text-[7.5px] shadow-2xs">
                      <span className="leading-none text-slate-400">1</span>
                      <span className="flex h-3 w-3 items-center justify-center rounded-full bg-sky-500 leading-none font-bold text-white shadow-[0_1px_4px_rgba(14,165,233,0.4)]">
                        2
                      </span>
                      <span className="leading-none text-slate-400">3</span>
                    </div>
                  )}
                  {navId === 'off' && (
                    <span className="font-mono text-[9px] font-medium text-slate-400">OFF</span>
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex w-full items-center justify-between gap-1.5">
                    <span className="truncate text-[12px] font-semibold text-slate-900">
                      {meta.name}
                    </span>
                    <span
                      className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border ${
                        active
                          ? 'border-sky-600 bg-sky-600 text-white'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {active && <Check className="h-2 w-2" />}
                    </span>
                  </div>
                  <p className="w-full truncate text-[10.5px] leading-tight text-slate-400">
                    {meta.desc}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Notifications & Sound */}
      <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
        <div className="flex items-center justify-between gap-4 p-4">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <Bell className="h-4 w-4 text-sky-600" />
            <span>{t.settings.generalTab.desktopNotifyLabel}</span>
          </div>
          <input
            type="checkbox"
            checked={gen.desktopNotifications}
            onChange={(e) => void handleToggleDesktopNotify(e.target.checked)}
            className="h-4 w-4 cursor-pointer accent-sky-600"
          />
        </div>

        <div className="flex items-center justify-between gap-4 p-4">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <Volume2 className="h-4 w-4 text-violet-600" />
            <span>{t.settings.generalTab.soundLabel}</span>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() =>
                playPhasorChime(settings.notifications.chimePreset ?? 'crystal', 'milestone')
              }
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
            >
              {t.settings.generalTab.testSound}
            </button>
            <input
              type="checkbox"
              checked={gen.soundEffects}
              onChange={(e) => void patchGen({ soundEffects: e.target.checked })}
              className="h-4 w-4 cursor-pointer accent-sky-600"
            />
          </div>
        </div>
      </div>

      {/* Shortcuts Cheat Sheet */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
        <div className="mb-3 flex items-center gap-2 font-semibold text-slate-900">
          <Keyboard className="h-4 w-4 text-slate-600" />
          <span>{t.settings.generalTab.shortcutsTitle}</span>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {t.settings.generalTab.shortcuts.map((sc) => (
            <div
              key={sc.keys}
              className="flex items-center justify-between rounded-xl border border-slate-200/70 bg-slate-50/70 px-3 py-2"
            >
              <span className="text-slate-600">{sc.desc}</span>
              <kbd className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                {sc.keys}
              </kbd>
            </div>
          ))}
        </div>
      </div>

      {/* Diagnostics, Backup & Live Logs */}
      <div className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-slate-900">{t.settings.generalTab.diagTitle}</span>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleExport()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
            >
              <Download className="h-3 w-3" />
              {t.settings.generalTab.exportBtn}
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
            >
              <Upload className="h-3 w-3" />
              {t.settings.generalTab.importBtn}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              onChange={(e) => void handleImportFile(e)}
              className="hidden"
            />
            {diag && (
              <button
                type="button"
                onClick={() => void api.openLocalPath(diag.dataDir)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
              >
                <FolderOpen className="h-3 w-3 text-sky-600" />
                {t.settings.generalTab.openDataDir}
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleClearCache()}
              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-100"
            >
              <Trash2 className="h-3 w-3" />
              {t.settings.generalTab.clearCache}
            </button>
            <button
              type="button"
              onClick={() => void loadDiag()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3 w-3 ${loadingDiag ? 'animate-spin' : ''}`} />
              {t.settings.generalTab.refreshDiag}
            </button>
          </div>
        </div>

        {importMsg && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-medium text-emerald-800">
            {importMsg}
          </div>
        )}

        {diag && (
          <>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-xl bg-slate-50 px-3 py-2">
                <div className="text-[10px] text-slate-400">PID / Node</div>
                <div className="font-mono font-semibold text-slate-800">
                  {diag.pid} · {diag.nodeVersion}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 px-3 py-2">
                <div className="text-[10px] text-slate-400">Uptime</div>
                <div className="font-mono font-semibold text-slate-800">{diag.uptimeSec}s</div>
              </div>
              <div className="rounded-xl bg-slate-50 px-3 py-2">
                <div className="text-[10px] text-slate-400">Tasks / Runs</div>
                <div className="font-mono font-semibold text-slate-800">
                  {diag.tasksCount} / {diag.runsCount}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 px-3 py-2">
                <div className="text-[10px] text-slate-400">state.json</div>
                <div className="font-mono font-semibold text-slate-800">
                  {(diag.stateSizeBytes / 1024).toFixed(1)} KB
                </div>
              </div>
            </div>

            <div>
              <div className="mb-1.5 text-[11px] font-semibold text-slate-700">
                {t.settings.generalTab.logsTitle} ({diag.logs.length})
              </div>
              <div className="max-h-48 overflow-y-auto rounded-xl border border-slate-200/85 bg-slate-50/90 p-3 font-mono text-[10.5px] leading-relaxed text-slate-700">
                {diag.logs.map((entry) => (
                  <div key={entry.id} className="flex gap-2">
                    <span className="shrink-0 text-slate-400">{entry.timestamp.slice(11, 19)}</span>
                    <span
                      className={`shrink-0 uppercase ${
                        entry.level === 'error'
                          ? 'font-semibold text-rose-600'
                          : entry.level === 'warn'
                            ? 'font-semibold text-amber-600'
                            : 'text-sky-600'
                      }`}
                    >
                      [{entry.scope}]
                    </span>
                    <span className="break-all text-slate-700">{entry.message}</span>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Desktop System Integration & Security */}
      <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            <div>
              <div className="font-semibold text-slate-900">
                {locale === 'zh'
                  ? '系统钥匙串加密保护 (OS Keychain)'
                  : 'OS Keychain Vault Protection'}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                {locale === 'zh'
                  ? '通过 Windows DPAPI / macOS Keychain (safeStorage) 加密保护本地密钥库与 API 凭证'
                  : 'Encrypts local secret vault key via Windows DPAPI / macOS Keychain (safeStorage)'}
              </div>
            </div>
          </div>
          <span
            className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
              sysIntegration?.osKeychainActive
                ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                : 'bg-slate-100 text-slate-500'
            }`}
          >
            {sysIntegration?.osKeychainActive
              ? locale === 'zh'
                ? 'OS 硬件级加密已启用'
                : 'OS Keychain Active'
              : locale === 'zh'
                ? '本地 AES-256 密钥文件'
                : 'Local AES-256 Keyfile'}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex items-center gap-2">
            <Link2 className="h-4 w-4 text-sky-600" />
            <div>
              <div className="font-semibold text-slate-900">
                {locale === 'zh'
                  ? '自定义协议深度链接 (phasor://)'
                  : 'Deep Link Protocol (phasor://)'}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                {locale === 'zh'
                  ? '支持从浏览器或外部工具点击 phasor:// 链接直接唤起工作台'
                  : 'Launch or focus Phasor directly from phasor:// URLs'}
              </div>
            </div>
          </div>
          <span
            className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
              sysIntegration?.protocolRegistered
                ? 'bg-sky-50 text-sky-700 ring-1 ring-sky-200'
                : 'bg-slate-100 text-slate-500'
            }`}
          >
            {sysIntegration?.protocolRegistered
              ? locale === 'zh'
                ? '已注册'
                : 'Registered'
              : locale === 'zh'
                ? '仅桌面端可用'
                : 'Desktop Only'}
          </span>
        </div>

        <div className="flex items-center justify-between gap-4 p-4">
          <div className="flex items-center gap-2">
            <Power className="h-4 w-4 text-indigo-600" />
            <div>
              <div className="font-semibold text-slate-900">
                {locale === 'zh' ? '开机自动启动 Phasor' : 'Launch Phasor at Login'}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                {locale === 'zh'
                  ? '系统登录后自动启动桌面端与后台守护进程'
                  : 'Automatically start desktop workbench and background daemon at OS login'}
              </div>
            </div>
          </div>
          <input
            type="checkbox"
            checked={sysIntegration ? sysIntegration.launchAtLogin : Boolean(gen.launchAtLogin)}
            onChange={async (e) => {
              const checked = e.target.checked;
              await patchGen({ launchAtLogin: checked });
              if (window.phasorDesktop?.setLaunchAtLogin) {
                const res = await window.phasorDesktop.setLaunchAtLogin(checked);
                setSysIntegration((prev) =>
                  prev ? { ...prev, launchAtLogin: res.launchAtLogin } : prev
                );
              }
            }}
            className="h-4 w-4 cursor-pointer accent-sky-600"
          />
        </div>
      </div>

      {/* Version & Auto-Update Check */}
      <div className="space-y-2.5 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-semibold text-slate-900">
              {locale === 'zh' ? '版本检测与三端安装包更新' : 'Version & Release Updates'}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              {locale === 'zh'
                ? '检查 GitHub Releases 最新稳定版（Windows .exe / macOS .dmg / Linux .AppImage）。'
                : 'Check GitHub Releases for the latest Windows, macOS, and Linux installers.'}
            </div>
          </div>
          <button
            type="button"
            disabled={checkingUpdate}
            onClick={() => void handleCheckUpdate()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${checkingUpdate ? 'animate-spin' : ''}`} />
            <span>{locale === 'zh' ? '检查更新' : 'Check for Updates'}</span>
          </button>
        </div>

        {updateInfo && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2 text-[11px]">
            <div className="text-slate-700">
              {updateInfo.error
                ? `${locale === 'zh' ? '当前版本' : 'Current'} v${updateInfo.currentVersion} · ${updateInfo.error}`
                : updateInfo.updateAvailable
                  ? locale === 'zh'
                    ? `发现新版本 v${updateInfo.latestVersion}（当前 v${updateInfo.currentVersion}）`
                    : `New version v${updateInfo.latestVersion} available (current v${updateInfo.currentVersion})`
                  : locale === 'zh'
                    ? `当前已是最新版本 v${updateInfo.currentVersion}`
                    : `Up to date (v${updateInfo.currentVersion})`}
            </div>
            <div className="flex items-center gap-2">
              {updateInfo.updateAvailable &&
                updateInfo.downloadUrl &&
                window.phasorDesktop?.downloadAndLaunchUpdate && (
                  <button
                    type="button"
                    disabled={downloadingUpdate}
                    onClick={async () => {
                      setDownloadingUpdate(true);
                      setDownloadUpdateMsg(null);
                      try {
                        const res = await window.phasorDesktop!.downloadAndLaunchUpdate!(
                          updateInfo.downloadUrl!
                        );
                        setDownloadUpdateMsg(
                          res.ok
                            ? locale === 'zh'
                              ? `安装包已下载并启动：${res.filePath ?? ''}`
                              : `Installer downloaded & launched: ${res.filePath ?? ''}`
                            : res.error || 'Download failed'
                        );
                      } finally {
                        setDownloadingUpdate(false);
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
                  >
                    <Download className="h-3 w-3" />
                    <span>
                      {downloadingUpdate
                        ? locale === 'zh'
                          ? '正在下载安装包...'
                          : 'Downloading...'
                        : locale === 'zh'
                          ? '一键下载并安装'
                          : 'Download & Install'}
                    </span>
                  </button>
                )}
              <a
                href={updateInfo.releaseUrl}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-sky-700 hover:underline"
              >
                {locale === 'zh' ? '查看发布页 →' : 'Open Releases →'}
              </a>
            </div>
          </div>
        )}
        {downloadUpdateMsg && (
          <div className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-1.5 text-[11px] text-sky-800">
            {downloadUpdateMsg}
          </div>
        )}
      </div>
    </div>
  );
}
