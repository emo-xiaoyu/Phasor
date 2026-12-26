import type {
  BuiltinSkillId,
  BuiltinSkillsStatusResponse,
  ComputerActionAuditRecord,
  ComputerUseDriverPreference,
  SandboxDesktopStatus
} from '@phasor/protocol';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  Globe,
  Loader2,
  Monitor,
  OctagonX,
  RefreshCw,
  ShieldAlert
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../api';
import { useI18n } from '../../i18n';
import { usePhasorStore } from '../../store';
import { AgentBrandIcon } from '../AgentBrandIcon';

const DEVICE_SKILL_IDS: BuiltinSkillId[] = ['phasor-browser', 'phasor-computer'];

export function DeviceControlTab() {
  const { locale } = useI18n();
  const isZh = locale === 'zh';
  const { settings, saveSettings } = usePhasorStore();

  const [hub, setHub] = useState<BuiltinSkillsStatusResponse | null>(null);
  const [selectedSkills, setSelectedSkills] = useState<BuiltinSkillId[]>(['phasor-browser']);
  const [loading, setLoading] = useState(false);
  const [installingId, setInstallingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [emergencyBusy, setEmergencyBusy] = useState(false);
  const [auditRecords, setAuditRecords] = useState<ComputerActionAuditRecord[]>([]);
  const [cuDriverInfo, setCuDriverInfo] = useState<{
    driver?: string;
    nativeBinaryAvailable?: boolean;
  } | null>(null);
  const [sandboxStatus, setSandboxStatus] = useState<SandboxDesktopStatus | null>(null);
  const [sandboxBusy, setSandboxBusy] = useState(false);
  const [showSandboxVnc, setShowSandboxVnc] = useState(false);

  const browserCfg = settings.browserSkill ?? {
    enabled: true,
    allowEval: true,
    allowScriptRunner: true,
    autoOpenInspector: true,
    backgroundTaskTabs: true,
    defaultProfileId: 'default',
    profiles: [
      { id: 'default', name: 'Default', partition: 'persist:phasor-default' },
      { id: 'clean', name: 'Clean Sandbox', partition: 'persist:phasor-clean' }
    ],
    screenshotRetentionHours: 24,
    captureTimelineFrames: false,
    subagentEnabled: true,
    subagentAgentId: null,
    subagentModel: null,
    subagentMaxSteps: 25,
    originPolicy: 'ask_external' as const,
    allowedOrigins: [] as string[],
    autoHandoffSensitivePages: true
  };
  const [clearingPartition, setClearingPartition] = useState<string | null>(null);
  const [partitionNotice, setPartitionNotice] = useState<string | null>(null);
  const [newAllowedOrigin, setNewAllowedOrigin] = useState('');

  const computerCfg = settings.computerUse ?? {
    enabled: false,
    accessMode: 'denylist' as const,
    allowedProcesses: [] as string[],
    deniedProcesses: ['1password', 'bitwarden', 'keepass', 'keepassxc', 'credentialuibroker'],
    requireApprovalForInput: false,
    maxUiTreeNodes: 250,
    preferredDriver: 'auto' as const,
    captureAuditFrames: true,
    emergencyStopHotkey: 'CommandOrControl+Shift+X',
    preferBrowserLayer: true
  };

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [res, auditRes, cuStatus, sbStatus] = await Promise.all([
        api.getBuiltinSkillsStatus(),
        api.getComputerAudit(15).catch(() => ({ records: [] })),
        api.getComputerUseStatus().catch(() => null),
        api.getSandboxDesktopStatus().catch(() => null)
      ]);
      setHub(res);
      setAuditRecords(auditRes.records);
      if (cuStatus) {
        setCuDriverInfo(cuStatus as { driver?: string; nativeBinaryAvailable?: boolean });
      }
      if (sbStatus) {
        setSandboxStatus(sbStatus);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isZh
            ? '无法获取浏览器与计算机控制技能状态，请确认后台 Daemon 正在运行。'
            : 'Failed to load browser and computer control skill status.'
      );
    } finally {
      setLoading(false);
    }
  }, [isZh]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const toggleSkillSelection = (skillId: BuiltinSkillId) => {
    setSelectedSkills((prev) =>
      prev.includes(skillId)
        ? prev.length > 1
          ? prev.filter((id) => id !== skillId)
          : prev
        : [...prev, skillId]
    );
  };

  const handleInstall = async (targetIds?: string[]) => {
    const key = targetIds?.length === 1 ? targetIds[0] : '__all__';
    setInstallingId(key);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await api.installBuiltinSkills({
        skillIds: selectedSkills,
        ...(targetIds ? { targetIds } : {})
      });
      setHub(res);
      setNoticeMsg(
        isZh
          ? `已同步安装 ${selectedSkills.length} 项控制技能到目标 Agent 目录`
          : `Synced ${selectedSkills.length} control skill(s) to target agent directories`
      );
      setTimeout(() => setNoticeMsg(null), 3000);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isZh
            ? '同步控制技能失败，请确认后台 Daemon 已更新。'
            : 'Failed to sync control skills.'
      );
    } finally {
      setInstallingId(null);
    }
  };

  const updateBrowserCfg = (patch: Partial<typeof browserCfg>) => {
    void saveSettings({
      browserSkill: { ...browserCfg, ...patch }
    });
  };

  const updateComputerCfg = (patch: Partial<typeof computerCfg>) => {
    void saveSettings({
      computerUse: { ...computerCfg, ...patch }
    });
  };

  const handleToggleEmergencyStop = async () => {
    setEmergencyBusy(true);
    try {
      if (hub?.computerEmergencyStopped) {
        await api.resumeComputerUse();
      } else {
        await api.triggerComputerEmergencyStop();
      }
      await loadStatus();
    } finally {
      setEmergencyBusy(false);
    }
  };

  const copyPrompt = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1500);
    } catch {
      // Ignore clipboard errors
    }
  };

  const skillMetaList = useMemo(
    () => [
      {
        id: 'phasor-browser' as BuiltinSkillId,
        icon: Globe,
        title: isZh ? '内置浏览器控制' : 'Built-in Browser Control',
        desc: isZh
          ? '让 Agent 直接操作 Phasor 内置预览浏览器：DOM 快照、点击输入、下拉选择、元素拖拽、截屏查错与源码样式检视'
          : 'Let agents navigate, snapshot DOM/ARIA refs, click, type, select dropdowns, drag-and-drop, inspect styles/source, screenshot, and read console errors in Phasor preview'
      },
      {
        id: 'phasor-computer' as BuiltinSkillId,
        icon: Monitor,
        title: isZh ? '计算机控制' : 'Computer Control',
        desc: isZh
          ? '通过原生 UI Automation 控件树与安全护栏操控本机桌面窗口、截屏与键鼠输入'
          : 'Control local desktop windows via native UI Automation, screenshots, and guarded input'
      }
    ],
    [isZh]
  );

  const mergedTargets = useMemo(() => {
    if (!hub || hub.skills.length === 0) return [];
    const activeSummaries = hub.skills.filter(
      (s) => DEVICE_SKILL_IDS.includes(s.id) && selectedSkills.includes(s.id)
    );
    if (activeSummaries.length === 0) return [];
    const baseTargets = activeSummaries[0].targets;
    return baseTargets.map((base) => {
      const upToDateAll = activeSummaries.every((s) => {
        const match = s.targets.find((t) => t.id === base.id);
        return Boolean(match?.upToDate);
      });
      const installedCount = activeSummaries.filter((s) => {
        const match = s.targets.find((t) => t.id === base.id);
        return Boolean(match?.upToDate);
      }).length;
      return {
        ...base,
        upToDateAll,
        installedCount,
        totalSelected: activeSummaries.length
      };
    });
  }, [hub, selectedSkills]);

  const detectedTargets = mergedTargets.filter((t) => t.detected);
  const allSelectedUpToDate =
    detectedTargets.length > 0 && detectedTargets.every((t) => t.upToDateAll);

  const scenarios = [
    {
      id: 'browser-verify',
      icon: Globe,
      title: isZh ? '内置浏览器自动验收页面' : 'Verify UI in built-in browser',
      desc: isZh
        ? '让 Agent 打开本地开发页、抓取控件快照、点击交互并截屏自查控制台报错'
        : 'Open local dev URL, snapshot controls, click through flows, capture PNG, and check console errors',
      prompt: isZh
        ? '请使用 Phasor 内置浏览器打开 http://localhost:5173，检查页面交互与控制台是否有报错，并截一张图汇报结果。'
        : 'Open http://localhost:5173 in Phasor built-in browser, verify key interactions and console errors, and capture a screenshot.'
    },
    {
      id: 'desktop-inspect',
      icon: Monitor,
      title: isZh ? '本机桌面应用辅助巡检' : 'Inspect a local desktop app window',
      desc: isZh
        ? '在启用计算机控制与安全护栏后，枚举指定桌面窗口并读取控件树截屏分析'
        : 'After enabling computer control and guardrails, inspect a desktop window UI tree and capture screenshots',
      prompt: isZh
        ? '请先列出当前可访问的本机桌面窗口，定位到目标测试窗口后截取界面并检查关键按钮状态。'
        : 'List accessible local desktop windows, locate the target test window, capture a screenshot, and verify key control states.'
    }
  ];

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-base font-semibold text-slate-900">
          {isZh ? '浏览器与计算机控制' : 'Browser & Computer Control'}
        </h3>
        <p className="mt-0.5 text-xs text-slate-500">
          {isZh
            ? '独立管理内置预览浏览器控制、本机桌面自动化技能分发与安全护栏策略'
            : 'Manage built-in preview browser automation, desktop computer-use skill sync, and safety guardrails'}
        </p>
      </div>

      {/* Browser & Computer Control Built-in Skill Sync */}
      <div className="space-y-5 rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-slate-900">
              {isZh ? '浏览器与计算机控制技能' : 'Browser & Computer Skills'}
            </span>
            {hub && (
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                  hub.browserBridgeConnected
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-slate-100 text-slate-500'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    hub.browserBridgeConnected ? 'bg-emerald-500' : 'bg-slate-400'
                  }`}
                />
                {hub.browserBridgeConnected
                  ? isZh
                    ? '浏览器桥接已连接'
                    : 'Browser Bridge Online'
                  : isZh
                    ? '浏览器桥接未连接'
                    : 'Browser Bridge Offline'}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadStatus()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              {isZh ? '重新检查' : 'Recheck'}
            </button>
            <button
              type="button"
              onClick={() => void handleInstall()}
              disabled={installingId !== null}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {installingId === '__all__' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              {allSelectedUpToDate
                ? isZh
                  ? `重新同步所选 (${selectedSkills.length})`
                  : `Resync Selected (${selectedSkills.length})`
                : isZh
                  ? `一键安装所选 (${selectedSkills.length})`
                  : `Install Selected (${selectedSkills.length})`}
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {errorMsg}
          </div>
        )}
        {noticeMsg && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
            {noticeMsg}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {skillMetaList.map((item) => {
            const Icon = item.icon;
            const summary = hub?.skills.find((s) => s.id === item.id);
            const checked = selectedSkills.includes(item.id);
            const isUpToDate =
              summary !== undefined &&
              summary.detectedCount > 0 &&
              summary.upToDateCount === summary.detectedCount;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => toggleSkillSelection(item.id)}
                className={`flex flex-col items-start gap-2 rounded-xl border p-3.5 text-left transition ${
                  checked
                    ? 'border-slate-900 bg-slate-50/70 ring-1 ring-slate-900/10'
                    : 'border-slate-200/80 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="flex items-center gap-1.5">
                    {isUpToDate ? (
                      <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-emerald-700">
                        <Check className="h-3 w-3" />
                        {isZh ? '已安装' : 'Installed'}
                      </span>
                    ) : (
                      <span className="text-[11px] text-slate-400">
                        {summary
                          ? `${summary.upToDateCount}/${summary.detectedCount}`
                          : isZh
                            ? '检测中'
                            : '...'}
                      </span>
                    )}
                    <span
                      className={`flex h-4 w-4 items-center justify-center rounded-full border ${
                        checked
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {checked && <Check className="h-2.5 w-2.5" />}
                    </span>
                  </div>
                </div>
                <div>
                  <div className="text-xs font-semibold text-slate-900">{item.title}</div>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-500">{item.desc}</p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Agent Coverage */}
        <div className="border-t border-slate-100 pt-4">
          <div>
            <div className="text-xs font-semibold text-slate-800">
              {isZh ? '代理覆盖范围' : 'Agent Coverage'}
            </div>
            <div className="mt-0.5 text-xs text-slate-500">
              {detectedTargets.length > 0
                ? isZh
                  ? `检测到的 ${detectedTargets.length} 个本地技能目录中，${detectedTargets.filter((t) => t.upToDateAll).length} 个已同步全部所选控制技能`
                  : `${detectedTargets.filter((t) => t.upToDateAll).length} of ${detectedTargets.length} detected targets have selected control skills up-to-date`
                : isZh
                  ? '正在扫描本机已安装的编码 Agent...'
                  : 'Scanning locally installed coding agents...'}
            </div>
          </div>

          {mergedTargets.length > 0 && (
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {mergedTargets.map((target) => (
                <div
                  key={target.id}
                  className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs ${
                    target.detected
                      ? 'border-slate-200/80 bg-slate-50/50'
                      : 'border-slate-100 bg-slate-50/20 opacity-60'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <AgentBrandIcon agentId={target.agentId} size={16} />
                    <div className="min-w-0">
                      <div className="truncate font-medium text-slate-800">{target.label}</div>
                      <div className="truncate text-[10px] text-slate-400">
                        {target.upToDateAll
                          ? isZh
                            ? `已最新 (${target.installedCount}/${target.totalSelected})`
                            : `Up to date (${target.installedCount}/${target.totalSelected})`
                          : target.installedCount > 0
                            ? isZh
                              ? `部分已装 (${target.installedCount}/${target.totalSelected})`
                              : `Partial (${target.installedCount}/${target.totalSelected})`
                            : target.detected
                              ? isZh
                                ? '未安装'
                                : 'Not installed'
                              : isZh
                                ? '未检测到目录'
                                : 'Not detected'}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleInstall([target.id])}
                    disabled={installingId !== null}
                    className={`shrink-0 rounded-md px-2 py-1 text-[11px] font-medium transition ${
                      target.upToDateAll
                        ? 'text-emerald-700 hover:bg-emerald-50'
                        : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {installingId === target.id ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : target.upToDateAll ? (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    ) : isZh ? (
                      '安装'
                    ) : (
                      'Install'
                    )}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Browser Control Policy */}
      <div className="space-y-4 rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs">
        <div className="flex items-center gap-2">
          <Globe className="h-4 w-4 text-sky-600" />
          <div className="text-sm font-semibold text-slate-900">
            {isZh ? '内置浏览器控制策略' : 'Built-in Browser Control Policy'}
          </div>
        </div>

        <div className="space-y-3 border-t border-slate-100 pt-3">
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-slate-800">
                {isZh ? '启用内置浏览器控制' : 'Enable built-in browser control'}
              </div>
              <div className="mt-0.5 text-xs text-slate-500">
                {isZh
                  ? '允许 Agent 通过 MCP / HTTP 操作 Phasor 右下角内置预览浏览器'
                  : 'Allow agents to navigate, inspect, click, and capture screenshots in Phasor preview'}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={browserCfg.enabled}
              onClick={() => updateBrowserCfg({ enabled: !browserCfg.enabled })}
              className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                browserCfg.enabled ? 'bg-slate-900' : 'bg-slate-200'
              }`}
            >
              <span
                className={`block h-4 w-4 translate-y-0.5 rounded-full bg-white shadow transition-transform ${
                  browserCfg.enabled ? 'translate-x-4.5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-slate-800">
                {isZh ? '导航时自动展开预览面板' : 'Auto-open Browser Inspector on navigate'}
              </div>
              <div className="mt-0.5 text-xs text-slate-500">
                {isZh
                  ? '当 Agent 打开网页时自动切到右侧「浏览器」标签，实时查看操作过程'
                  : 'Automatically open the Inspector Browser tab so you can watch agent actions live'}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={browserCfg.autoOpenInspector}
              onClick={() => updateBrowserCfg({ autoOpenInspector: !browserCfg.autoOpenInspector })}
              className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                browserCfg.autoOpenInspector ? 'bg-slate-900' : 'bg-slate-200'
              }`}
            >
              <span
                className={`block h-4 w-4 translate-y-0.5 rounded-full bg-white shadow transition-transform ${
                  browserCfg.autoOpenInspector ? 'translate-x-4.5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-slate-800">
                {isZh
                  ? '允许页面 JS 调试求值 (browser_eval)'
                  : 'Allow JavaScript evaluation (browser_eval)'}
              </div>
              <div className="mt-0.5 text-xs text-slate-500">
                {isZh
                  ? '允许 Agent 在预览页面上下文执行调试表达式以检查前端状态'
                  : 'Allow agents to run debug JS expressions inside the preview webview'}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={browserCfg.allowEval}
              onClick={() => updateBrowserCfg({ allowEval: !browserCfg.allowEval })}
              className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                browserCfg.allowEval ? 'bg-slate-900' : 'bg-slate-200'
              }`}
            >
              <span
                className={`block h-4 w-4 translate-y-0.5 rounded-full bg-white shadow transition-transform ${
                  browserCfg.allowEval ? 'translate-x-4.5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-slate-800">
                {isZh ? '后台任务隔离标签页（不抢占当前视图）' : 'Isolated background task tabs'}
              </div>
              <div className="mt-0.5 text-xs text-slate-500">
                {isZh
                  ? '每个 Agent 任务在专属标签页静默执行，不打断你在前台浏览其他页面'
                  : 'Give each agent task its own tab and run in background without stealing your active tab'}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={browserCfg.backgroundTaskTabs !== false}
              onClick={() =>
                updateBrowserCfg({ backgroundTaskTabs: !(browserCfg.backgroundTaskTabs !== false) })
              }
              className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                browserCfg.backgroundTaskTabs !== false ? 'bg-slate-900' : 'bg-slate-200'
              }`}
            >
              <span
                className={`block h-4 w-4 translate-y-0.5 rounded-full bg-white shadow transition-transform ${
                  browserCfg.backgroundTaskTabs !== false ? 'translate-x-4.5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-slate-800">
                {isZh
                  ? '允许可编程浏览器脚本 (phasor_browser_run)'
                  : 'Allow programmable browser scripts (phasor_browser_run)'}
              </div>
              <div className="mt-0.5 text-xs text-slate-500">
                {isZh
                  ? '允许 Agent 在受控隔离沙箱中单轮执行多步条件脚本、多标签并发与可复用 Recipe'
                  : 'Allow agents to execute multi-step conditional scripts and reusable recipes in an isolated VM sandbox'}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={browserCfg.allowScriptRunner !== false}
              onClick={() =>
                updateBrowserCfg({ allowScriptRunner: !(browserCfg.allowScriptRunner !== false) })
              }
              className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                browserCfg.allowScriptRunner !== false ? 'bg-slate-900' : 'bg-slate-200'
              }`}
            >
              <span
                className={`block h-4 w-4 translate-y-0.5 rounded-full bg-white shadow transition-transform ${
                  browserCfg.allowScriptRunner !== false ? 'translate-x-4.5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-slate-800">
                {isZh
                  ? '默认浏览器持久化档案 (Session Partition)'
                  : 'Default persistent browser profile'}
              </div>
              <div className="mt-0.5 text-xs text-slate-500">
                {isZh
                  ? '持久化保留已登录态与 Cookie；可按需切换或一键清空该档案缓存'
                  : 'Persist cookies and login sessions per profile; switch or clear profile storage anytime'}
              </div>
              {partitionNotice && (
                <div className="mt-1 text-[11px] font-medium text-emerald-700">
                  {partitionNotice}
                </div>
              )}
            </div>
            <div className="flex items-center gap-2">
              <select
                value={browserCfg.defaultProfileId || 'default'}
                onChange={(e) => updateBrowserCfg({ defaultProfileId: e.target.value })}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-slate-400 focus:outline-none"
              >
                {(
                  browserCfg.profiles ?? [
                    { id: 'default', name: 'Default', partition: 'persist:phasor-default' },
                    { id: 'clean', name: 'Clean Sandbox', partition: 'persist:phasor-clean' }
                  ]
                ).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              {window.phasorDesktop?.clearBrowserPartition && (
                <button
                  type="button"
                  disabled={Boolean(clearingPartition)}
                  onClick={() => {
                    const activeProf = (browserCfg.profiles ?? []).find(
                      (p) => p.id === (browserCfg.defaultProfileId || 'default')
                    );
                    const partition = activeProf?.partition ?? 'persist:phasor-default';
                    setClearingPartition(partition);
                    setPartitionNotice(null);
                    void window.phasorDesktop
                      ?.clearBrowserPartition?.(partition)
                      .then((res) => {
                        setPartitionNotice(
                          res?.ok
                            ? isZh
                              ? `已清理档案缓存（${partition}）`
                              : `Cleared storage for ${partition}`
                            : res?.error || 'Failed'
                        );
                        setTimeout(() => setPartitionNotice(null), 3500);
                      })
                      .finally(() => setClearingPartition(null));
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                >
                  {clearingPartition
                    ? isZh
                      ? '清理中...'
                      : 'Clearing...'
                    : isZh
                      ? '清理缓存'
                      : 'Clear Data'}
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-slate-800">
                {isZh ? '截图缓存保留时长' : 'Screenshot retention period'}
              </div>
              <div className="mt-0.5 text-xs text-slate-500">
                {isZh
                  ? '超过保留时长的内置浏览器截图将在下次截屏时自动清理'
                  : 'Captured preview screenshots older than this window are automatically cleaned up'}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={1}
                max={168}
                value={browserCfg.screenshotRetentionHours}
                onChange={(e) => {
                  const v = Math.max(1, Math.min(168, Number(e.target.value) || 24));
                  updateBrowserCfg({ screenshotRetentionHours: v });
                }}
                className="w-20 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-center text-xs font-medium text-slate-900 focus:border-slate-400 focus:outline-none"
              />
              <span className="text-xs text-slate-500">{isZh ? '小时' : 'hrs'}</span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-slate-800">
                {isZh ? '关键帧过程留证时间轴' : 'Capture session timeline keyframes'}
              </div>
              <div className="mt-0.5 text-xs text-slate-500">
                {isZh
                  ? '在跳转、点击、输入等关键步骤自动记录过程轨迹与缩略图，支持在浏览器面板回看'
                  : 'Automatically record key browser actions and thumbnails for step-by-step replay in the Browser panel'}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(browserCfg.captureTimelineFrames)}
              onClick={() =>
                updateBrowserCfg({
                  captureTimelineFrames: !browserCfg.captureTimelineFrames
                })
              }
              className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                browserCfg.captureTimelineFrames ? 'bg-slate-900' : 'bg-slate-200'
              }`}
            >
              <span
                className={`block h-4 w-4 translate-y-0.5 rounded-full bg-white shadow transition-transform ${
                  browserCfg.captureTimelineFrames ? 'translate-x-4.5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>

          <div className="space-y-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-xs font-semibold text-slate-900">
                  {isZh
                    ? '独立浏览器子 Agent (phasor_browser_subagent)'
                    : 'Dedicated Browser Subagent (phasor_browser_subagent)'}
                </div>
                <div className="mt-0.5 text-xs text-slate-500">
                  {isZh
                    ? '将多步探索性网页任务委派给独立上下文子 Agent（可单独指定轻量快速模型），避免撑爆主对话上下文'
                    : 'Delegate multi-step web exploration to an isolated-context subagent (optionally using a fast lightweight model)'}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={browserCfg.subagentEnabled !== false}
                onClick={() =>
                  updateBrowserCfg({ subagentEnabled: !(browserCfg.subagentEnabled !== false) })
                }
                className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                  browserCfg.subagentEnabled !== false ? 'bg-slate-900' : 'bg-slate-200'
                }`}
              >
                <span
                  className={`block h-4 w-4 translate-y-0.5 rounded-full bg-white shadow transition-transform ${
                    browserCfg.subagentEnabled !== false ? 'translate-x-4.5' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>
            {browserCfg.subagentEnabled !== false && (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <label className="space-y-1 text-[11px]">
                  <span className="font-medium text-slate-600">
                    {isZh ? '指定执行引擎' : 'Subagent Engine'}
                  </span>
                  <input
                    value={browserCfg.subagentAgentId ?? ''}
                    onChange={(e) =>
                      updateBrowserCfg({ subagentAgentId: e.target.value.trim() || null })
                    }
                    placeholder={isZh ? '留空则沿用当前引擎' : 'Auto (current agent)'}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
                  />
                </label>
                <label className="space-y-1 text-[11px]">
                  <span className="font-medium text-slate-600">
                    {isZh ? '指定轻快模型' : 'Subagent Model'}
                  </span>
                  <input
                    value={browserCfg.subagentModel ?? ''}
                    onChange={(e) =>
                      updateBrowserCfg({ subagentModel: e.target.value.trim() || null })
                    }
                    placeholder={isZh ? '例如 gemini-2.5-flash' : 'e.g. flash / haiku'}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
                  />
                </label>
                <label className="space-y-1 text-[11px]">
                  <span className="font-medium text-slate-600">
                    {isZh ? '单次最大步数' : 'Max Steps'}
                  </span>
                  <input
                    type="number"
                    min={3}
                    max={80}
                    value={browserCfg.subagentMaxSteps ?? 25}
                    onChange={(e) => {
                      const v = Math.max(3, Math.min(80, Number(e.target.value) || 25));
                      updateBrowserCfg({ subagentMaxSteps: v });
                    }}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
                  />
                </label>
              </div>
            )}
          </div>

          <div className="space-y-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-slate-900">
                  {isZh ? '外部站点访问安全策略' : 'External Origin Access Policy'}
                </div>
                <div className="mt-0.5 text-xs text-slate-500">
                  {isZh
                    ? 'localhost / 127.0.0.1 始终自动放行；可控制访问外部域名是否需人工一键授权'
                    : 'localhost / 127.0.0.1 are always allowed; control approval behavior for external origins'}
                </div>
              </div>
              <select
                value={browserCfg.originPolicy ?? 'ask_external'}
                onChange={(e) =>
                  updateBrowserCfg({
                    originPolicy: e.target.value as 'allow_all' | 'ask_external' | 'allowlist'
                  })
                }
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-slate-400 focus:outline-none"
              >
                <option value="ask_external">
                  {isZh ? '外部站点首次弹窗授权（推荐）' : 'Ask on external sites (Recommended)'}
                </option>
                <option value="allow_all">
                  {isZh ? '全部允许（仅拦敏感页）' : 'Allow all origins'}
                </option>
                <option value="allowlist">{isZh ? '仅允许白名单域名' : 'Allowlist only'}</option>
              </select>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-xs font-semibold text-slate-800">
                  {isZh
                    ? '支付/结账敏感页自动暂停交给人'
                    : 'Auto-handoff on payment / checkout pages'}
                </div>
                <div className="mt-0.5 text-xs text-slate-500">
                  {isZh
                    ? '检测到支付网关或结账路由时自动锁定 Agent 写入并等待你亲自操作'
                    : 'Automatically pause mutating browser actions on payment gateways and checkout routes'}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={browserCfg.autoHandoffSensitivePages !== false}
                onClick={() =>
                  updateBrowserCfg({
                    autoHandoffSensitivePages: !(browserCfg.autoHandoffSensitivePages !== false)
                  })
                }
                className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                  browserCfg.autoHandoffSensitivePages !== false ? 'bg-slate-900' : 'bg-slate-200'
                }`}
              >
                <span
                  className={`block h-4 w-4 translate-y-0.5 rounded-full bg-white shadow transition-transform ${
                    browserCfg.autoHandoffSensitivePages !== false
                      ? 'translate-x-4.5'
                      : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-slate-600">
                {isZh ? '已信任外部域名（Origin 白名单）' : 'Trusted External Origins'}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(browserCfg.allowedOrigins ?? []).map((origin) => (
                  <span
                    key={origin}
                    className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 font-mono text-[10.5px] text-slate-700"
                  >
                    <span>{origin}</span>
                    <button
                      type="button"
                      onClick={() =>
                        updateBrowserCfg({
                          allowedOrigins: (browserCfg.allowedOrigins ?? []).filter(
                            (o) => o !== origin
                          )
                        })
                      }
                      className="text-slate-400 hover:text-rose-600"
                    >
                      ×
                    </button>
                  </span>
                ))}
                {(browserCfg.allowedOrigins ?? []).length === 0 && (
                  <span className="text-[11px] text-slate-400">
                    {isZh ? '暂无已保存的外部信任域名' : 'No saved external origins yet'}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  value={newAllowedOrigin}
                  onChange={(e) => setNewAllowedOrigin(e.target.value)}
                  placeholder="https://colab.research.google.com"
                  className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-[11px] text-slate-800 focus:border-slate-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    const raw = newAllowedOrigin.trim();
                    if (!raw) return;
                    let normalized = raw;
                    try {
                      normalized = new URL(
                        /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
                      ).origin.toLowerCase();
                    } catch {
                      return;
                    }
                    const existing = browserCfg.allowedOrigins ?? [];
                    if (!existing.includes(normalized)) {
                      updateBrowserCfg({ allowedOrigins: [...existing, normalized] });
                    }
                    setNewAllowedOrigin('');
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                >
                  {isZh ? '添加' : 'Add'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Computer Control Security & Guardrails */}
      <div className="space-y-4 rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-amber-600" />
            <div className="text-sm font-semibold text-slate-900">
              {isZh ? '计算机控制与安全护栏' : 'Computer Control & Safety Guardrails'}
            </div>
            {hub?.computerEmergencyStopped && (
              <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700">
                {isZh ? '已触发急停锁定' : 'Emergency Stopped'}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => void handleToggleEmergencyStop()}
            disabled={emergencyBusy}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition disabled:opacity-50 ${
              hub?.computerEmergencyStopped
                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                : 'bg-rose-50 text-rose-700 ring-1 ring-rose-200 hover:bg-rose-100'
            }`}
          >
            <OctagonX className="h-3.5 w-3.5" />
            {hub?.computerEmergencyStopped
              ? isZh
                ? '解除急停锁定'
                : 'Resume Control'
              : isZh
                ? '一键急停'
                : 'Emergency Stop'}
          </button>
        </div>

        <div className="space-y-3 border-t border-slate-100 pt-3">
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-slate-800">
                {isZh
                  ? '启用计算机控制（默认关闭）'
                  : 'Enable Computer Control (disabled by default)'}
              </div>
              <div className="mt-0.5 text-xs text-slate-500">
                {isZh
                  ? '开启后允许 Agent 枚举本机窗口、读取 UI Automation 控件树、截屏并发送键鼠操作'
                  : 'Allow agents to list windows, inspect native UI Automation trees, screenshot, and send input'}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={computerCfg.enabled}
              onClick={() => updateComputerCfg({ enabled: !computerCfg.enabled })}
              className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                computerCfg.enabled ? 'bg-slate-900' : 'bg-slate-200'
              }`}
            >
              <span
                className={`block h-4 w-4 translate-y-0.5 rounded-full bg-white shadow transition-transform ${
                  computerCfg.enabled ? 'translate-x-4.5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-slate-800">
                {isZh ? '键鼠输入前要求人工确认' : 'Require approval before mouse/keyboard input'}
              </div>
              <div className="mt-0.5 text-xs text-slate-500">
                {isZh
                  ? '开启后，窗口列表/截屏仍可只读执行，但点击、输入与快捷键需确认'
                  : 'Keep window inspection and screenshots read-only while guarding clicks and typing'}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={computerCfg.requireApprovalForInput}
              onClick={() =>
                updateComputerCfg({ requireApprovalForInput: !computerCfg.requireApprovalForInput })
              }
              className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                computerCfg.requireApprovalForInput ? 'bg-slate-900' : 'bg-slate-200'
              }`}
            >
              <span
                className={`block h-4 w-4 translate-y-0.5 rounded-full bg-white shadow transition-transform ${
                  computerCfg.requireApprovalForInput ? 'translate-x-4.5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-slate-800">
                {isZh ? '进程访问控制模式' : 'Process Access Policy'}
              </div>
              <div className="mt-0.5 text-xs text-slate-500">
                {isZh
                  ? '黑名单模式默认屏蔽密码管理器；白名单模式仅允许操作指定进程'
                  : 'Denylist blocks sensitive apps by default; allowlist restricts control to explicit processes'}
              </div>
            </div>
            <select
              value={computerCfg.accessMode}
              onChange={(e) =>
                updateComputerCfg({
                  accessMode: e.target.value === 'allowlist' ? 'allowlist' : 'denylist'
                })
              }
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-slate-400 focus:outline-none"
            >
              <option value="denylist">{isZh ? '黑名单模式' : 'Denylist Mode'}</option>
              <option value="allowlist">{isZh ? '白名单模式' : 'Allowlist Mode'}</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-800">
              {computerCfg.accessMode === 'allowlist'
                ? isZh
                  ? '允许控制的进程名（逗号分隔，如 chrome, code, figma）'
                  : 'Allowed process names (comma-separated, e.g. chrome, code, figma)'
                : isZh
                  ? '禁止控制的进程名（逗号分隔，密码管理器始终受保护）'
                  : 'Denied process names (comma-separated; password managers are always blocked)'}
            </label>
            <input
              type="text"
              value={
                computerCfg.accessMode === 'allowlist'
                  ? computerCfg.allowedProcesses.join(', ')
                  : computerCfg.deniedProcesses.join(', ')
              }
              onChange={(e) => {
                const list = e.target.value
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean);
                if (computerCfg.accessMode === 'allowlist') {
                  updateComputerCfg({ allowedProcesses: list });
                } else {
                  updateComputerCfg({ deniedProcesses: list });
                }
              }}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-slate-800">
                {isZh ? 'UI 控件树最大节点数' : 'Max UI Automation tree nodes'}
              </div>
              <div className="mt-0.5 text-xs text-slate-500">
                {isZh
                  ? '限制单次抓取桌面控件树返回的节点数量，避免复杂窗口撑爆上下文'
                  : 'Cap returned UI Automation nodes per snapshot to keep agent context compact'}
              </div>
            </div>
            <input
              type="number"
              min={50}
              max={1000}
              step={25}
              value={computerCfg.maxUiTreeNodes}
              onChange={(e) => {
                const v = Math.max(50, Math.min(1000, Number(e.target.value) || 250));
                updateComputerCfg({ maxUiTreeNodes: v });
              }}
              className="w-24 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-center text-xs font-medium text-slate-900 focus:border-slate-400 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
            <div>
              <div className="flex items-center gap-2 text-xs font-medium text-slate-900">
                <span>{isZh ? 'Windows 原生驱动引擎' : 'Windows Native Driver Engine'}</span>
                {cuDriverInfo?.driver && (
                  <span className="rounded-full bg-sky-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-sky-700 ring-1 ring-sky-200/80">
                    {cuDriverInfo.driver}
                  </span>
                )}
              </div>
              <div className="mt-0.5 text-xs text-slate-500">
                {isZh
                  ? '优先使用 Rust 原生常驻 Win32 UIA 驱动（<40ms 静默单窗捕获），未编译时自动降级 PowerShell UIA'
                  : 'Prefer persistent Rust Win32 UIA binary (<40ms silent window capture) with automatic PowerShell fallback'}
              </div>
            </div>
            <select
              value={computerCfg.preferredDriver ?? 'auto'}
              onChange={(e) =>
                updateComputerCfg({
                  preferredDriver: e.target.value as ComputerUseDriverPreference
                })
              }
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-slate-400 focus:outline-none"
            >
              <option value="auto">
                {isZh ? '自动优选 (本机原生优先)' : 'Auto (Native Preferred)'}
              </option>
              <option value="native-rust">
                {isZh ? 'Windows Rust 原生 Win32' : 'Windows Rust Native Win32'}
              </option>
              <option value="powershell-uia">
                {isZh ? 'Windows PowerShell UIA' : 'Windows PowerShell UIA'}
              </option>
              <option value="macos-swift">
                {isZh ? 'macOS Swift (AXUIElement)' : 'macOS Swift (AXUIElement)'}
              </option>
              <option value="linux-atspi">
                {isZh ? 'Linux AT-SPI2 (X11/Wayland)' : 'Linux AT-SPI2 (X11/Wayland)'}
              </option>
            </select>
          </div>

          {/* Phase 7: Isolated Sandbox Virtual Desktop */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-900">
                <span>
                  {isZh
                    ? '沙盒虚拟桌面无打扰执行 (Xvfb / noVNC)'
                    : 'Isolated Sandbox Virtual Desktop (Xvfb / noVNC)'}
                </span>
                {sandboxStatus && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      sandboxStatus.running
                        ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                        : sandboxStatus.dockerAvailable
                          ? 'bg-sky-50 text-sky-700 ring-1 ring-sky-200'
                          : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {sandboxStatus.running
                      ? isZh
                        ? '运行中'
                        : 'Running'
                      : sandboxStatus.dockerAvailable
                        ? isZh
                          ? 'Docker 就绪'
                          : 'Docker Ready'
                        : isZh
                          ? '未检测到 Docker'
                          : 'No Docker'}
                  </span>
                )}
              </div>
              <div className="mt-0.5 text-xs text-slate-500">
                {sandboxStatus?.detail ||
                  (isZh
                    ? '在独立容器中运行无人值守 GUI 桌面任务，不抢占宿主机鼠标键盘，可在内置浏览器实时围观接管。'
                    : 'Run unattended GUI automation inside an isolated container without disturbing host input.')}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {sandboxStatus?.running && sandboxStatus?.previewUrl && (
                <>
                  <button
                    type="button"
                    onClick={() => setShowSandboxVnc((v) => !v)}
                    className="rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-medium text-sky-700 hover:bg-sky-100"
                  >
                    {showSandboxVnc
                      ? isZh
                        ? '收起画面'
                        : 'Hide Screen'
                      : isZh
                        ? '内嵌实时画面'
                        : 'Embedded View'}
                  </button>
                  <a
                    href={sandboxStatus.previewUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    {isZh ? '新窗口打开' : 'Pop Out'}
                  </a>
                </>
              )}
              <button
                type="button"
                disabled={sandboxBusy || !sandboxStatus?.dockerAvailable}
                onClick={async () => {
                  setSandboxBusy(true);
                  setErrorMsg(null);
                  try {
                    const next = sandboxStatus?.running
                      ? await api.stopSandboxDesktop()
                      : await api.startSandboxDesktop();
                    setSandboxStatus(next);
                  } catch (err) {
                    setErrorMsg(err instanceof Error ? err.message : String(err));
                  } finally {
                    setSandboxBusy(false);
                  }
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                  sandboxStatus?.running
                    ? 'border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                    : 'bg-slate-900 text-white hover:bg-slate-800'
                }`}
              >
                {sandboxBusy
                  ? isZh
                    ? '处理中...'
                    : 'Working...'
                  : sandboxStatus?.running
                    ? isZh
                      ? '停止沙盒'
                      : 'Stop Sandbox'
                    : isZh
                      ? '启动沙盒桌面'
                      : 'Start Sandbox'}
              </button>
            </div>
          </div>

          {showSandboxVnc && sandboxStatus?.running && sandboxStatus?.previewUrl && (
            <div className="mt-3 overflow-hidden rounded-xl border border-slate-200 bg-slate-50 shadow-inner">
              <div className="flex items-center justify-between border-b border-slate-200/80 bg-white px-3 py-1.5 text-[11px] text-slate-600">
                <span className="font-mono">{sandboxStatus.previewUrl}</span>
                <span className="text-emerald-600">
                  {isZh ? 'noVNC 实时画面 · 可直接接管交互' : 'noVNC Live Stream · Interactive'}
                </span>
              </div>
              <iframe
                src={sandboxStatus.previewUrl}
                title="Phasor Sandbox Desktop noVNC"
                className="h-[360px] w-full border-0 bg-white"
              />
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
            <div>
              <div className="text-xs font-medium text-slate-900">
                {isZh ? '操作前后截帧与过程树审计回放' : 'Before/After Audit Frame Replay'}
              </div>
              <div className="mt-0.5 text-xs text-slate-500">
                {isZh
                  ? '每次点击/输入自动记录分层路由、元素 ref 与前后截图，写入任务过程树供溯源回放；桌面端随时按 Ctrl+Shift+X 全局急停'
                  : 'Capture before/after frames and element refs into the task Process Tree; press Ctrl+Shift+X globally to lock'}
              </div>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={computerCfg.captureAuditFrames !== false}
                onChange={(e) => updateComputerCfg({ captureAuditFrames: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-sky-600"
              />
              <span>{isZh ? '启用审计截帧' : 'Capture Frames'}</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
            <div>
              <div className="text-xs font-medium text-slate-900">
                {isZh
                  ? '网页任务优先走 L1 内置浏览器桥'
                  : 'Prefer L1 Browser Bridge for Web Targets'}
              </div>
              <div className="mt-0.5 text-xs text-slate-500">
                {isZh
                  ? '分层路由建议：L0 CLI → L1 浏览器 DOM → L2 无障碍树 ref → L3 视觉坐标'
                  : 'Layered routing policy: L0 CLI → L1 Browser DOM → L2 Accessibility Ref → L3 Vision Coordinates'}
              </div>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={computerCfg.preferBrowserLayer !== false}
                onChange={(e) => updateComputerCfg({ preferBrowserLayer: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-sky-600"
              />
              <span>{isZh ? '优先 L1' : 'Prefer L1'}</span>
            </label>
          </div>
        </div>
      </div>

      {/* Recent Computer Use Audit Replay Trail */}
      {auditRecords.length > 0 && (
        <div className="space-y-2.5 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-slate-900">
              {isZh ? '最近桌面操控审计轨迹' : 'Recent Computer Use Audit Trail'}
            </h4>
            <span className="font-mono text-[11px] text-slate-400">
              {auditRecords.length} {isZh ? '条记录' : 'records'}
            </span>
          </div>
          <div className="max-h-56 space-y-1.5 overflow-y-auto">
            {auditRecords.map((rec) => (
              <div
                key={rec.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-[11px]"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 font-medium text-slate-800">
                    <span className="rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[10px]">
                      {rec.layer}
                    </span>
                    <span>{rec.action}</span>
                    {rec.elementRef && (
                      <span className="font-mono text-sky-700">@{rec.elementRef}</span>
                    )}
                    {rec.processName && <span className="text-slate-500">· {rec.processName}</span>}
                  </div>
                  <div className="mt-0.5 text-[10px] text-slate-400">
                    {rec.durationMs}ms · {rec.approvedBy} ·{' '}
                    {new Date(rec.createdAt).toLocaleTimeString()}
                    {rec.error ? ` · ${rec.error}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {rec.beforeScreenshotUrl && (
                    <a
                      href={rec.beforeScreenshotUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:text-sky-700"
                    >
                      {isZh ? '前帧' : 'Before'}
                    </a>
                  )}
                  {rec.afterScreenshotUrl && (
                    <a
                      href={rec.afterScreenshotUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:text-sky-700"
                    >
                      {isZh ? '后帧' : 'After'}
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Quick Prompts */}
      <div className="space-y-3">
        <div>
          <h4 className="text-sm font-semibold text-slate-900">
            {isZh ? '常用操作指令示例' : 'Quick Prompt Templates'}
          </h4>
          <p className="mt-0.5 text-xs text-slate-500">
            {isZh
              ? '点击卡片复制指令，直接发送给任意已同步技能的 Agent'
              : 'Click any card to copy a ready-to-use prompt for your coding agent'}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {scenarios.map((item) => {
            const Icon = item.icon;
            const isCopied = copiedId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => void copyPrompt(item.id, item.prompt)}
                className="group flex items-start gap-3 rounded-xl border border-slate-200/80 bg-white p-3.5 text-left transition hover:border-slate-300 hover:bg-slate-50/70"
              >
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 group-hover:bg-white">
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900">{item.title}</span>
                    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-400 group-hover:text-slate-700">
                      {isCopied ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-600" />
                          <span className="text-emerald-600">{isZh ? '已复制' : 'Copied'}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          <span>{isZh ? '复制' : 'Copy'}</span>
                        </>
                      )}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-500">{item.desc}</p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
