import { useGSAP } from '@gsap/react';
import type {
  ChimePreset,
  DanmakuMode,
  DanmakuScope,
  DanmakuSkin,
  DanmakuStyle
} from '@phasor/protocol';
import gsap from 'gsap';
import {
  Bell,
  Check,
  Layers,
  MousePointerClick,
  Play,
  Radio,
  Sparkles,
  Volume2,
  Waves,
  Zap
} from 'lucide-react';
import { useRef, useState } from 'react';
import { useI18n } from '../../i18n';
import {
  type DanmakuItem,
  normalizeOpticalMode,
  normalizeOpticalSkin,
  playPhasorChime,
  usePhasorStore
} from '../../store';
import { OpticalPulseStage } from '../DanmakuOverlay';
import { FluidPillBar } from '../FluidPillBar';

gsap.registerPlugin(useGSAP);

const MODE_CARDS: Array<{
  id: DanmakuMode;
  titleZh: string;
  titleEn: string;
  descZh: string;
  descEn: string;
  tag: string;
}> = [
  {
    id: 'island',
    titleZh: '灵动光学舱',
    titleEn: 'Dynamic Optical Island',
    descZh: '顶部居中弹性展开，支持悬停驻留与一键直达/秒批',
    descEn: 'Top-center spring capsule with hover-pause & inline actions',
    tag: 'Island'
  },
  {
    id: 'stream',
    titleZh: '视差流光轨',
    titleEn: 'Parallax Stream',
    descZh: '多轨 GPU 横向丝滑飘过，悬停即停，适合高频过程播报',
    descEn: 'Multi-lane GPU glide across top viewport; hover to pause',
    tag: 'Stream'
  },
  {
    id: 'stack',
    titleZh: '棱镜悬浮栈',
    titleEn: 'Prism Stack',
    descZh: '右上角景深堆叠卡片，多 Agent 并行汇报互不遮挡',
    descEn: 'Top-right cascading cards for parallel agent telemetry',
    tag: 'Stack'
  },
  {
    id: 'mixed',
    titleZh: '智能自适应',
    titleEn: 'Adaptive Mix',
    descZh: '重要审批与里程碑进灵动舱，常规进度走流光轨',
    descEn: 'Milestones & approvals use Island; progress uses Stream',
    tag: 'Auto'
  }
];

const SKIN_CARDS: Array<{
  id: DanmakuSkin;
  titleZh: string;
  titleEn: string;
  descZh: string;
  descEn: string;
  chip: string;
  previewBg: string;
}> = [
  {
    id: 'mixed',
    titleZh: '事件自适应',
    titleEn: 'Event Adaptive',
    descZh: '按通知级别自动匹配瓷白、极光、示波或荣光皮肤',
    descEn: 'Automatically matches theme to event severity',
    chip: 'AUTO',
    previewBg: 'from-sky-500 via-violet-500 to-amber-500'
  },
  {
    id: 'prism',
    titleZh: '棱镜瓷白',
    titleEn: 'Porcelain Prism',
    descZh: '高透磨砂瓷白胶囊配光学微光细环，与工作台浑然一体',
    descEn: 'Refractive frosted porcelain with subtle optical rim',
    chip: 'PRISM',
    previewBg: 'from-sky-400 to-indigo-500'
  },
  {
    id: 'cyber',
    titleZh: '相量示波',
    titleEn: 'Cyber Oscilloscope',
    descZh: '曜石暗色胶囊配青紫相量波形与霓虹发光边缘',
    descEn: 'Obsidian capsule with animated cyan phasor waveform',
    chip: 'CYBER',
    previewBg: 'from-slate-900 via-cyan-700 to-violet-700'
  },
  {
    id: 'aurora',
    titleZh: '极光流彩',
    titleEn: 'Iridescent Aurora',
    descZh: '天蓝与紫罗兰轻透渐变，适合多智能体交接与里程碑',
    descEn: 'Luminous sky-violet mesh for handovers & milestones',
    chip: 'AURORA',
    previewBg: 'from-sky-400 via-violet-400 to-emerald-400'
  },
  {
    id: 'solar',
    titleZh: '琥珀荣光',
    titleEn: 'Solar Milestone',
    descZh: '暖金琥珀高光配 GSAP 径向火花粒子爆发特效',
    descEn: 'Warm gold rim with GSAP radial spark burst',
    chip: 'SOLAR',
    previewBg: 'from-amber-400 via-orange-500 to-rose-500'
  }
];

const CHIME_PRESETS: Array<{
  id: ChimePreset;
  zh: string;
  en: string;
}> = [
  { id: 'crystal', zh: '棱镜泛音', en: 'Crystal Fifth' },
  { id: 'harmonic', zh: '温暖和弦', en: 'Warm Triad' },
  { id: 'sonar', zh: '相量声呐', en: 'Phasor Sonar' },
  { id: 'mute', zh: '静音', en: 'Mute' }
];

export function NotificationsDanmakuTab() {
  const { settings, saveSettings, pushDanmaku, clearDanmaku } = usePhasorStore();
  const { locale } = useI18n();
  const isZh = locale === 'zh';

  const [subTab, setSubTab] = useState<'danmaku' | 'general'>('danmaku');
  const [previewItems, setPreviewItems] = useState<DanmakuItem[]>([]);
  const stageContainerRef = useRef<HTMLDivElement>(null);

  const notif = settings.notifications;
  const chimePreset: ChimePreset = notif.chimePreset ?? 'crystal';
  const interactiveActions = notif.interactiveActions !== false;

  const updateNotif = (patch: Partial<typeof notif>) => {
    void saveSettings({
      notifications: { ...notif, ...patch }
    });
  };

  useGSAP(
    () => {
      if (!stageContainerRef.current || settings.general.laserIntensity === 'off') return;
      gsap.fromTo(
        '.phasor-notif-card',
        { y: 10, autoAlpha: 0 },
        {
          y: 0,
          autoAlpha: 1,
          duration: 0.28,
          stagger: 0.04,
          ease: 'power3.out',
          clearProps: 'transform'
        }
      );
    },
    { dependencies: [subTab, settings.general.laserIntensity], scope: stageContainerRef }
  );

  const fireSample = (opts: {
    badge: string;
    text: string;
    kind: DanmakuItem['kind'];
    agentId?: DanmakuItem['agentId'];
    metrics?: string;
    approvalId?: string;
    taskId?: string;
  }) => {
    const skin = normalizeOpticalSkin(notif.danmakuSkin, opts.kind);
    const mode = normalizeOpticalMode(notif.danmakuMode, opts.kind);
    const item: DanmakuItem = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      badge: opts.badge,
      text: opts.text,
      kind: opts.kind,
      skin,
      mode,
      lane: Math.floor(Math.random() * 4),
      agentId: opts.agentId,
      taskId: opts.taskId,
      approvalId: opts.approvalId,
      metrics: opts.metrics,
      createdAt: Date.now()
    };
    setPreviewItems((prev) => [...prev.slice(-6), item]);
    if (notif.soundEnabled) {
      playPhasorChime(chimePreset, opts.kind);
    }
    pushDanmaku({
      badge: opts.badge,
      text: opts.text,
      kind: opts.kind,
      skin,
      mode,
      agentId: opts.agentId,
      taskId: opts.taskId,
      approvalId: opts.approvalId,
      metrics: opts.metrics
    });
  };

  const fireCombo = () => {
    const batch: Array<Parameters<typeof fireSample>[0]> = [
      {
        badge: isZh ? '推进' : 'STEP',
        text: isZh ? 'Antigravity 完成核心架构扫描' : 'Antigravity finished architecture scan',
        kind: 'progress',
        agentId: 'antigravity',
        metrics: '14.2s'
      },
      {
        badge: isZh ? '名场面' : 'EPIC',
        text: isZh
          ? 'Claude 完成多文件并发重构与单测'
          : 'Claude completed parallel refactor & tests',
        kind: 'milestone',
        agentId: 'claude',
        metrics: '↑18k ↓2.1k'
      },
      {
        badge: isZh ? '暴击' : 'CRIT',
        text: isZh
          ? 'Codex 校验通过：0 错误 · 全量绿灯！'
          : 'Codex verified: 0 errors · All green!',
        kind: 'crit',
        agentId: 'codex',
        metrics: '100%'
      }
    ];
    batch.forEach((entry, idx) => {
      setTimeout(() => fireSample(entry), idx * 220);
    });
  };

  return (
    <div ref={stageContainerRef} className="space-y-5 text-xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">
            {isZh ? '光学通知与实时脉冲舱' : 'Optical Notifications & Live Pulse'}
          </h3>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {isZh
              ? '由 GSAP 驱动的灵动光学舱、视差流光轨与多声道和弦提示——悬停即驻留，支持一键直达与审批秒批。'
              : 'GSAP-choreographed Optical Island, Parallax Stream, and harmonic audio chimes with hover-pause and inline actions.'}
          </p>
        </div>

        <FluidPillBar
          value={subTab}
          onChange={(id) => setSubTab(id)}
          options={[
            {
              id: 'danmaku',
              label: (
                <>
                  <Sparkles className="h-3.5 w-3.5 text-sky-600" />
                  <span>{isZh ? '灵动脉冲舱' : 'Optical Pulse'}</span>
                </>
              )
            },
            {
              id: 'general',
              label: (
                <>
                  <Bell className="h-3.5 w-3.5 text-violet-600" />
                  <span>{isZh ? '系统与音效' : 'System & Audio'}</span>
                </>
              )
            }
          ]}
        />
      </div>

      {subTab === 'general' ? (
        <div className="phasor-notif-card space-y-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs">
          <label className="flex items-center justify-between gap-3 py-1">
            <div className="flex items-center gap-2.5">
              <Bell className="h-4 w-4 text-sky-600" />
              <div>
                <div className="font-semibold text-slate-900">
                  {isZh ? '系统桌面通知' : 'Desktop Notifications'}
                </div>
                <div className="text-[11px] text-slate-500">
                  {isZh
                    ? '在后台运行完成、等待审批或触发限流时弹出系统提醒'
                    : 'Show OS notifications for key task events'}
                </div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={notif.desktopEnabled}
              onChange={(e) => updateNotif({ desktopEnabled: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 text-sky-600"
            />
          </label>

          <div className="space-y-3 border-t border-slate-100 pt-3">
            <label className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Volume2 className="h-4 w-4 text-violet-600" />
                <div>
                  <div className="font-semibold text-slate-900">
                    {isZh ? '多声道和弦提示音' : 'Harmonic Chime Synth'}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {isZh
                      ? '使用内置 WebAudio 合成器为完成、审批与暴击播放不同音程'
                      : 'Synthesizes distinct intervals for completion, approvals, and alerts'}
                  </div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={notif.soundEnabled}
                onChange={(e) => updateNotif({ soundEnabled: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-sky-600"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-2 pl-6">
              <FluidPillBar
                value={chimePreset}
                onChange={(preset) => {
                  updateNotif({ chimePreset: preset });
                  if (preset !== 'mute') playPhasorChime(preset, 'milestone');
                }}
                options={CHIME_PRESETS.map((p) => ({
                  id: p.id,
                  label: <span>{isZh ? p.zh : p.en}</span>
                }))}
              />
              <button
                type="button"
                onClick={() =>
                  playPhasorChime(chimePreset === 'mute' ? 'crystal' : chimePreset, 'milestone')
                }
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-medium text-slate-700 hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700"
              >
                <Play className="h-3 w-3" />
                {isZh ? '试听音效' : 'Audition'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 border-t border-slate-100 pt-3 sm:grid-cols-3">
            <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-700">
              <input
                type="checkbox"
                checked={notif.notifyOnComplete}
                onChange={(e) => updateNotif({ notifyOnComplete: e.target.checked })}
                className="rounded border-slate-300 text-sky-600"
              />
              <span>{isZh ? '任务完成提醒' : 'On completion'}</span>
            </label>
            <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-700">
              <input
                type="checkbox"
                checked={notif.notifyOnApproval}
                onChange={(e) => updateNotif({ notifyOnApproval: e.target.checked })}
                className="rounded border-slate-300 text-sky-600"
              />
              <span>{isZh ? '权限审批等待' : 'On approval'}</span>
            </label>
            <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-700">
              <input
                type="checkbox"
                checked={notif.notifyOnRateLimit}
                onChange={(e) => updateNotif({ notifyOnRateLimit: e.target.checked })}
                className="rounded border-slate-300 text-sky-600"
              />
              <span>{isZh ? '额度限流告警' : 'On rate limit'}</span>
            </label>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={() => {
                playPhasorChime(chimePreset === 'mute' ? 'crystal' : chimePreset, 'milestone');
                if (window.phasorDesktop?.showNotification) {
                  void window.phasorDesktop.showNotification(
                    'Phasor',
                    isZh
                      ? '这是一条桌面端测试通知。'
                      : 'This is a Phasor desktop test notification.'
                  );
                } else if (typeof Notification !== 'undefined') {
                  void Notification.requestPermission().then((perm) => {
                    if (perm === 'granted') {
                      new Notification('Phasor', {
                        body: isZh ? '这是一条测试通知。' : 'Test notification.'
                      });
                    }
                  });
                }
              }}
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
            >
              {isZh ? '发送桌面测试通知' : 'Send Test Notification'}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Live GSAP Optical Stage */}
          <div className="phasor-notif-card overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                <Waves className="h-3.5 w-3.5 text-sky-500" />
                {isZh ? 'GSAP 实时光学演练舱' : 'Live GSAP Optical Stage'}
              </span>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() =>
                    fireSample({
                      badge: isZh ? '推进' : 'STEP',
                      text: isZh
                        ? 'Antigravity 正在分析工作区依赖树...'
                        : 'Scanning workspace dependencies...',
                      kind: 'progress',
                      agentId: 'antigravity',
                      metrics: '6.2s'
                    })
                  }
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 font-medium text-slate-600 transition hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700"
                >
                  {isZh ? '⚡ 实时推进' : 'Progress'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    fireSample({
                      badge: isZh ? '名场面' : 'EPIC',
                      text: isZh
                        ? 'Claude 一口气干完一轮重构，点击验收！'
                        : 'Claude finished a full refactor pass!',
                      kind: 'milestone',
                      agentId: 'claude',
                      taskId: 'demo',
                      metrics: '↑14k ↓1.8k'
                    })
                  }
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 font-medium text-slate-600 transition hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700"
                >
                  {isZh ? '🏆 里程碑' : 'Milestone'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    fireSample({
                      badge: isZh ? '暴击' : 'CRIT',
                      text: isZh
                        ? '单测 100% 全绿通过，零警告交付！'
                        : '100% tests green, zero warnings!',
                      kind: 'crit',
                      agentId: 'codex',
                      metrics: '100%'
                    })
                  }
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 font-medium text-slate-600 transition hover:border-amber-300 hover:bg-amber-50 hover:text-amber-700"
                >
                  {isZh ? '🔥 全绿暴击' : 'Crit'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    fireSample({
                      badge: isZh ? '审批' : 'APPROVE',
                      text: isZh
                        ? 'Codex 请求执行 pnpm test --filter web'
                        : 'Codex requests permission for pnpm test',
                      kind: 'warning',
                      agentId: 'codex',
                      approvalId: 'demo-approval',
                      taskId: 'demo'
                    })
                  }
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 font-medium text-slate-600 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700"
                >
                  {isZh ? '🛡️ 权限秒批' : 'Approval'}
                </button>
                <button
                  type="button"
                  onClick={fireCombo}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-0.5 font-semibold text-white transition hover:bg-slate-800"
                >
                  <Zap className="h-3 w-3 text-amber-400" />
                  {isZh ? '三连并发 ×3' : 'Combo ×3'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPreviewItems([]);
                    clearDanmaku();
                  }}
                  className="rounded-lg px-2 py-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  {isZh ? '清空' : 'Clear'}
                </button>
              </div>
            </div>

            <div className="phasor-grid-bg relative h-44 overflow-hidden">
              <div
                style={{ height: `${notif.danmakuHeightPercent}%` }}
                className="pointer-events-none absolute top-0 right-0 left-0 border-b border-dashed border-sky-300/70 bg-sky-50/20"
              >
                <span className="absolute right-2 bottom-1 rounded bg-white/90 px-1.5 py-0.5 text-[10px] font-medium text-sky-700 shadow-2xs">
                  {isZh
                    ? `轨道高度 ${notif.danmakuHeightPercent}%`
                    : `Coverage ${notif.danmakuHeightPercent}%`}
                </span>
              </div>

              {previewItems.length === 0 && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-[11px] text-slate-400">
                  {isZh
                    ? '点击上方任意触发器（推荐点「三连并发 ×3」）实时体验 GSAP 动效，悬停胶囊可暂停'
                    : 'Trigger any scenario above (try Combo ×3) to preview live GSAP choreography — hover any capsule to pause'}
                </div>
              )}

              <OpticalPulseStage
                items={previewItems}
                heightPercent={notif.danmakuHeightPercent}
                interactiveActions={interactiveActions}
                isPreview
                onJumpTask={() => {}}
                onQuickApprove={() => {}}
                onDismiss={(id) => setPreviewItems((prev) => prev.filter((x) => x.id !== id))}
              />
            </div>
          </div>

          {/* Primary Switch & Quick Actions */}
          <div className="phasor-notif-card divide-y divide-slate-100 rounded-2xl border border-slate-200/90 bg-white px-4 shadow-2xs">
            <div className="flex items-center justify-between gap-4 py-3.5">
              <div>
                <div className="font-semibold text-slate-900">
                  {isZh ? '开启全局光学脉冲通知' : 'Enable Global Optical Pulse'}
                </div>
                <div className="text-[11px] text-slate-500">
                  {isZh
                    ? '背景层完全点击穿透，仅胶囊本体响应悬停暂停与快捷操作。'
                    : 'Backdrop is click-through; only active capsules respond to hover and quick actions.'}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={notif.danmakuEnabled}
                onClick={() => updateNotif({ danmakuEnabled: !notif.danmakuEnabled })}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition ${
                  notif.danmakuEnabled ? 'bg-sky-600' : 'bg-slate-200'
                }`}
              >
                <span
                  className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow transition ${
                    notif.danmakuEnabled ? 'translate-x-5.5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-4 py-3.5">
              <div className="flex items-center gap-2.5">
                <MousePointerClick className="h-4 w-4 text-sky-600" />
                <div>
                  <div className="font-semibold text-slate-900">
                    {isZh
                      ? '胶囊内联快捷交互（直达 / 一键允许）'
                      : 'Inline Capsule Actions (Jump / Quick Approve)'}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {isZh
                      ? '在灵动舱或流光胶囊上直接跳转对应会话或放行高危权限请求。'
                      : 'Jump directly to the source session or approve pending tool permissions right from the capsule.'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={interactiveActions}
                onClick={() => updateNotif({ interactiveActions: !interactiveActions })}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition ${
                  interactiveActions ? 'bg-emerald-600' : 'bg-slate-200'
                }`}
              >
                <span
                  className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow transition ${
                    interactiveActions ? 'translate-x-5.5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
              <div>
                <div className="font-semibold text-slate-900">
                  {isZh ? '播报范围' : 'Broadcast Scope'}
                </div>
                <div className="text-[11px] text-slate-500">
                  {isZh
                    ? '全局模式下，后台任务完成或等待审批也会在窗口顶部实时提醒。'
                    : 'Choose whether to show only the active task or all running tasks.'}
                </div>
              </div>
              <FluidPillBar
                value={notif.danmakuScope}
                onChange={(id) => updateNotif({ danmakuScope: id as DanmakuScope })}
                options={[
                  { id: 'current', label: isZh ? '仅当前会话' : 'Current Task' },
                  { id: 'all', label: isZh ? '全局所有运行中任务' : 'All Running Tasks' }
                ]}
              />
            </div>

            <div className="space-y-2.5 py-3.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-slate-900">
                    {isZh ? '播报风格与人设' : 'Tone & Persona'}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {isZh
                      ? '决定事件播报的语气风格，也可以自定义专属解说人设。'
                      : 'Choose the commentary persona for live status messages.'}
                  </div>
                </div>
                <FluidPillBar
                  value={notif.danmakuStyle}
                  onChange={(id) => updateNotif({ danmakuStyle: id as DanmakuStyle })}
                  options={[
                    { id: 'witty', label: isZh ? '毒舌趣味' : 'Witty' },
                    { id: 'official', label: isZh ? '官方播报' : 'Official' },
                    { id: 'telemetry', label: isZh ? '极简遥测' : 'Telemetry' },
                    { id: 'custom', label: isZh ? '自定义人设' : 'Custom' }
                  ]}
                />
              </div>
              {notif.danmakuStyle === 'custom' && (
                <input
                  value={notif.danmakuCustomPersona}
                  onChange={(e) => updateNotif({ danmakuCustomPersona: e.target.value })}
                  placeholder={
                    isZh
                      ? '例如：像电竞解说一样激情播报每次提交与单测结果'
                      : 'Describe custom commentary persona...'
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] outline-none focus:border-sky-400 focus:bg-white"
                />
              )}
            </div>
          </div>

          {/* 4 Choreography Modes */}
          <div className="phasor-notif-card">
            <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-slate-700">
              <Layers className="h-3.5 w-3.5 text-sky-600" />
              <span>{isZh ? 'GSAP 编排呈现模式' : 'GSAP Choreography Mode'}</span>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {MODE_CARDS.map((card) => {
                const selected =
                  notif.danmakuMode === card.id ||
                  (card.id === 'island' && notif.danmakuMode === 'popup') ||
                  (card.id === 'stream' && notif.danmakuMode === 'floating');
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => updateNotif({ danmakuMode: card.id })}
                    className={`flex flex-col items-start rounded-2xl border p-3 text-left transition ${
                      selected
                        ? 'border-sky-400 bg-sky-50/45 ring-2 ring-sky-500/15'
                        : 'border-slate-200/90 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="mb-1.5 flex w-full items-center justify-between">
                      <span className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[9px] font-bold text-slate-700">
                        {card.tag}
                      </span>
                      {selected && <Check className="h-3.5 w-3.5 text-sky-600" />}
                    </div>
                    <div className="font-semibold text-slate-900">
                      {isZh ? card.titleZh : card.titleEn}
                    </div>
                    <p className="mt-0.5 text-[10px] leading-relaxed text-slate-500">
                      {isZh ? card.descZh : card.descEn}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 5 Optical Skins */}
          <div className="phasor-notif-card">
            <div className="mb-2 text-[11px] font-semibold text-slate-700">
              {isZh ? '光学视觉主题' : 'Optical Visual Themes'}
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
              {SKIN_CARDS.map((card) => {
                const selected =
                  notif.danmakuSkin === card.id ||
                  (card.id === 'prism' && notif.danmakuSkin === 'glass') ||
                  (card.id === 'cyber' && notif.danmakuSkin === 'neon') ||
                  (card.id === 'aurora' && notif.danmakuSkin === 'banner') ||
                  (card.id === 'solar' && notif.danmakuSkin === 'sticker');
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => updateNotif({ danmakuSkin: card.id })}
                    className={`flex flex-col items-start rounded-2xl border p-3 text-left transition hover:-translate-y-0.5 ${
                      selected
                        ? 'border-sky-400 bg-sky-50/40 ring-2 ring-sky-500/15'
                        : 'border-slate-200/90 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="mb-2 flex w-full items-center justify-between">
                      <span
                        className={`rounded-md bg-gradient-to-r px-1.5 py-0.5 text-[9px] font-bold text-white ${card.previewBg}`}
                      >
                        {card.chip}
                      </span>
                      {selected && <Check className="h-3.5 w-3.5 text-sky-600" />}
                    </div>
                    <div className="font-semibold text-slate-900">
                      {isZh ? card.titleZh : card.titleEn}
                    </div>
                    <p className="mt-0.5 text-[10px] leading-relaxed text-slate-500">
                      {isZh ? card.descZh : card.descEn}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Coverage Slider & Quick Sound Switch */}
          <div className="phasor-notif-card divide-y divide-slate-100 rounded-2xl border border-slate-200/90 bg-white px-4 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-4 py-3.5">
              <div>
                <div className="font-semibold text-slate-900">
                  {isZh ? '流光轨覆盖高度' : 'Stream Coverage Height'}
                </div>
                <div className="text-[11px] text-slate-500">
                  {isZh
                    ? '控制视差流光轨占据窗口上方的高度比例，默认 50%。'
                    : 'Percentage of top window height used for stream lanes.'}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <input
                  type="range"
                  min={15}
                  max={85}
                  step={5}
                  value={notif.danmakuHeightPercent}
                  onChange={(e) => updateNotif({ danmakuHeightPercent: Number(e.target.value) })}
                  className="w-36 accent-sky-600"
                />
                <span className="w-16 text-right font-mono text-[11px] font-semibold text-slate-700">
                  {isZh
                    ? `上方 ${notif.danmakuHeightPercent}%`
                    : `Top ${notif.danmakuHeightPercent}%`}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
              <div className="flex items-center gap-2">
                <Radio className="h-4 w-4 text-violet-600" />
                <span className="font-semibold text-slate-900">
                  {isZh ? '提示音和弦方案' : 'Chime Preset'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <FluidPillBar
                  value={chimePreset}
                  onChange={(preset) => {
                    updateNotif({ chimePreset: preset });
                    if (preset !== 'mute') playPhasorChime(preset, 'milestone');
                  }}
                  options={CHIME_PRESETS.map((p) => ({
                    id: p.id,
                    label: <span>{isZh ? p.zh : p.en}</span>
                  }))}
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
