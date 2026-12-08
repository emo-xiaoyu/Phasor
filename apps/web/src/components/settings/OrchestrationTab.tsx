import type { BuiltinSkillId, BuiltinSkillsStatusResponse } from '@phasor/protocol';
import {
  ArrowRightLeft,
  Check,
  CheckCircle2,
  Copy,
  Download,
  GitBranch,
  GitFork,
  Globe,
  Layers,
  Loader2,
  Monitor,
  OctagonX,
  RefreshCw,
  ShieldAlert,
  Workflow
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../api';
import { useI18n } from '../../i18n';
import { usePhasorStore } from '../../store';
import { AgentBrandIcon } from '../AgentBrandIcon';

export function OrchestrationTab() {
  const { locale } = useI18n();
  const isZh = locale === 'zh';
  const { settings, saveSettings } = usePhasorStore();

  const [hub, setHub] = useState<BuiltinSkillsStatusResponse | null>(null);
  const [selectedSkills, setSelectedSkills] = useState<BuiltinSkillId[]>([
    'phasor-orchestration',
    'phasor-browser'
  ]);
  const [loading, setLoading] = useState(false);
  const [installingId, setInstallingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const orch = settings.orchestration ?? {
    maxWorkerDepth: 3,
    autoReportToParent: true,
    autoWakeCoordinator: true,
    autoArchiveCompletedMinutes: 0,
    allowCoordinatorApproveWorker: false
  };

  const browserCfg = settings.browserSkill ?? {
    enabled: true,
    allowEval: true,
    autoOpenInspector: true,
    screenshotRetentionHours: 24
  };

  const computerCfg = settings.computerUse ?? {
    enabled: false,
    accessMode: 'denylist' as const,
    allowedProcesses: [] as string[],
    deniedProcesses: ['1password', 'bitwarden', 'keepass', 'keepassxc', 'credentialuibroker'],
    requireApprovalForInput: false,
    maxUiTreeNodes: 250
  };

  const [emergencyBusy, setEmergencyBusy] = useState(false);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await api.getBuiltinSkillsStatus();
      setHub(res);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isZh
            ? '无法获取内置技能状态，请确认后台 Daemon 已更新并重启。'
            : 'Failed to load built-in skills status. Please restart the Phasor daemon.'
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
          ? `已同步安装 ${selectedSkills.length} 项技能到目标 Agent 目录`
          : `Synced ${selectedSkills.length} skill(s) to target agent directories`
      );
      setTimeout(() => setNoticeMsg(null), 3000);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isZh
            ? '安装技能失败，请确认后台 Daemon 已重启到最新版本。'
            : 'Failed to install skills. Please ensure the Phasor daemon is up to date.'
      );
    } finally {
      setInstallingId(null);
    }
  };

  const updateOrch = (patch: Partial<typeof orch>) => {
    void saveSettings({
      orchestration: { ...orch, ...patch }
    });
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
        id: 'phasor-orchestration' as BuiltinSkillId,
        icon: Workflow,
        title: isZh ? '多智能体编排' : 'Agent Orchestration',
        desc: isZh
          ? '让 Agent 通过 Phasor 协调多个引擎并行/隔离执行任务并自动汇总汇报'
          : 'Coordinate multiple coding agents in shared or isolated worktrees with auto-reporting',
        phaseBadge: null as string | null
      },
      {
        id: 'phasor-browser' as BuiltinSkillId,
        icon: Globe,
        title: isZh ? '内置浏览器控制' : 'Built-in Browser Control',
        desc: isZh
          ? '让 Agent 直接操作 Phasor 内置预览浏览器：DOM 快照、点击输入、截屏与查错'
          : 'Let agents navigate, snapshot DOM/ARIA refs, click, type, screenshot, and read console errors in Phasor preview',
        phaseBadge: null as string | null
      },
      {
        id: 'phasor-computer' as BuiltinSkillId,
        icon: Monitor,
        title: isZh ? '计算机控制' : 'Computer Control',
        desc: isZh
          ? '通过原生 UI Automation 控件树与安全护栏操控本机桌面窗口、截屏与键鼠输入'
          : 'Control local desktop windows via native UI Automation, screenshots, and guarded input',
        phaseBadge: null as string | null
      }
    ],
    [isZh]
  );

  // Aggregate per-target coverage for the currently selected skills
  const mergedTargets = useMemo(() => {
    if (!hub || hub.skills.length === 0) return [];
    const activeSummaries = hub.skills.filter((s) => selectedSkills.includes(s.id));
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
      id: 'parallel',
      icon: GitFork,
      title: isZh ? '同工作区并行协作' : 'Parallel workers in same workspace',
      desc: isZh
        ? '主控拆分不重叠文件，拉起多个不同 Agent 在同分支并行干活并自动回报'
        : 'Split non-overlapping files across multiple engines sharing one branch with auto-reporting',
      prompt: isZh
        ? '请作为主控：拉起 Codex 负责修改核心逻辑并跑单测，拉起 Claude 负责补充边界测试，你自己同步更新文档，全部完成后汇总给我。'
        : 'Act as coordinator: spawn Codex for core implementation, spawn Claude for edge-case tests, update docs yourself, and summarize once all workers finish.'
    },
    {
      id: 'handover',
      icon: ArrowRightLeft,
      title: isZh ? '移交当前任务' : 'Hand off active task',
      desc: isZh
        ? '将当前任务完整上下文与变更移交给另一个引擎继续执行'
        : 'Transfer ownership with full context and worktree diff to another agent',
      prompt: isZh
        ? '请把当前任务交接给 Codex 继续完成剩余实现并验证单测。'
        : 'Hand off this task to Codex with full context to finish and verify tests.'
    },
    {
      id: 'isolated-pr',
      icon: GitBranch,
      title: isZh ? '大变更拆分独立工作树' : 'Split large change into isolated worktrees',
      desc: isZh
        ? '为每个子 Agent 分配独立 Git worktree 分支并行开发，验收后再合并回父分支'
        : 'Assign separate Git worktrees to workers so parallel changes stay conflict-free and reviewable',
      prompt: isZh
        ? '请把这项重构拆成 2 个独立 worktree 子任务分别交给 Codex 和 Claude 并行实现，完成后我再逐个合并回主分支。'
        : 'Split this refactor into 2 isolated worktree workers on Codex and Claude so I can review and merge each cleanly.'
    }
  ];

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-base font-semibold text-slate-900">
          {isZh ? '编排与内置技能' : 'Orchestration & Built-in Skills'}
        </h3>
        <p className="mt-0.5 text-xs text-slate-500">
          {isZh
            ? '为本机所有已接入的编码 Agent 一键分发 Phasor 编排、内置浏览器控制与计算机控制技能'
            : 'Distribute Phasor orchestration, built-in browser control, and computer control skills to all local coding agents'}
        </p>
      </div>

      {/* Three Built-in Skill Cards */}
      <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-slate-900">
              {isZh ? '为智能体提供 Phasor 技能' : 'Phasor Built-in Skills'}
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

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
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
                {item.phaseBadge && (
                  <span className="rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">
                    {item.phaseBadge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Agent Coverage */}
        <div className="border-t border-slate-100 pt-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs font-semibold text-slate-800">
                {isZh ? '代理覆盖范围' : 'Agent Coverage'}
              </div>
              <div className="mt-0.5 text-xs text-slate-500">
                {detectedTargets.length > 0
                  ? isZh
                    ? `检测到的 ${detectedTargets.length} 个本地技能目录中，${detectedTargets.filter((t) => t.upToDateAll).length} 个已同步全部所选技能`
                    : `${detectedTargets.filter((t) => t.upToDateAll).length} of ${detectedTargets.length} detected targets have all selected skills up-to-date`
                  : isZh
                    ? '正在扫描本机已安装的编码 Agent...'
                    : 'Scanning locally installed coding agents...'}
              </div>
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
      <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-4">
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
                {isZh ? '允许页面 JS 调试求值 (browser_eval)' : 'Allow JavaScript evaluation (browser_eval)'}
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
        </div>
      </div>

      {/* Computer Control Security & Guardrails */}
      <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-4">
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
                {isZh ? '启用计算机控制（默认关闭）' : 'Enable Computer Control (disabled by default)'}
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
        </div>
      </div>

      {/* Orchestration Policies */}
      <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-4">
        <div className="flex items-center gap-2">
          <Workflow className="h-4 w-4 text-indigo-600" />
          <div className="text-sm font-semibold text-slate-900">
            {isZh ? '多智能体编排策略' : 'Multi-Agent Orchestration Policy'}
          </div>
        </div>

        <div className="space-y-4 border-t border-slate-100 pt-3">
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-slate-800">
                {isZh ? '嵌套工作进程深度' : 'Max Nested Worker Depth'}
              </div>
              <div className="mt-0.5 text-xs text-slate-500">
                {isZh
                  ? '工作进程的最大派生代数。设为 1 时代理树扁平，子 Worker 不再派生下级 Worker。'
                  : 'Maximum worker spawn generations. Set to 1 for a flat tree where workers cannot spawn sub-workers.'}
              </div>
            </div>
            <input
              type="number"
              min={1}
              max={6}
              value={orch.maxWorkerDepth}
              onChange={(e) => {
                const v = Math.max(1, Math.min(6, Number(e.target.value) || 1));
                updateOrch({ maxWorkerDepth: v });
              }}
              className="w-20 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-center text-xs font-medium text-slate-900 focus:border-slate-400 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-slate-800">
                {isZh ? '自动汇报结果给主控' : 'Auto-report worker results to coordinator'}
              </div>
              <div className="mt-0.5 text-xs text-slate-500">
                {isZh
                  ? '子 Worker 完成后自动在主控会话中生成结果汇报卡片。'
                  : 'Automatically post a concise Update from worker card into the coordinator chat upon completion.'}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={orch.autoReportToParent}
              onClick={() => updateOrch({ autoReportToParent: !orch.autoReportToParent })}
              className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                orch.autoReportToParent ? 'bg-slate-900' : 'bg-slate-200'
              }`}
            >
              <span
                className={`block h-4 w-4 translate-y-0.5 rounded-full bg-white shadow transition-transform ${
                  orch.autoReportToParent ? 'translate-x-4.5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-slate-800">
                {isZh ? '全部 Worker 完成后自动唤醒主控' : 'Auto-wake coordinator when all workers finish'}
              </div>
              <div className="mt-0.5 text-xs text-slate-500">
                {isZh
                  ? '所有并行 Worker 完成后自动触发主控汇总结果，无需人工催促。'
                  : 'Automatically trigger a synthesis turn on the coordinator once all parallel workers finish.'}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={orch.autoWakeCoordinator}
              onClick={() => updateOrch({ autoWakeCoordinator: !orch.autoWakeCoordinator })}
              className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                orch.autoWakeCoordinator ? 'bg-slate-900' : 'bg-slate-200'
              }`}
            >
              <span
                className={`block h-4 w-4 translate-y-0.5 rounded-full bg-white shadow transition-transform ${
                  orch.autoWakeCoordinator ? 'translate-x-4.5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-slate-800">
                {isZh ? '自动归档已完成的 Worker' : 'Auto-archive completed workers'}
              </div>
              <div className="mt-0.5 text-xs text-slate-500">
                {isZh
                  ? '开启后，已完成且无新消息的协作 Worker 将在指定分钟后自动归档（0 表示关闭）。'
                  : 'Automatically archive completed worker sub-topics after N minutes of inactivity (0 disables).'}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={0}
                max={120}
                value={orch.autoArchiveCompletedMinutes}
                onChange={(e) => {
                  const v = Math.max(0, Math.min(120, Number(e.target.value) || 0));
                  updateOrch({ autoArchiveCompletedMinutes: v });
                }}
                className="w-20 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-center text-xs font-medium text-slate-900 focus:border-slate-400 focus:outline-none"
              />
              <span className="text-xs text-slate-500">{isZh ? '分钟' : 'min'}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Prompt Templates */}
      <div className="space-y-3">
        <div>
          <h4 className="text-sm font-semibold text-slate-900">
            {isZh ? '如何使用' : 'How to use'}
          </h4>
          <p className="mt-0.5 text-xs text-slate-500">
            {isZh
              ? '点击卡片复制提示词，直接发送给任意已安装 Phasor 技能的 Agent 即可触发'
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
