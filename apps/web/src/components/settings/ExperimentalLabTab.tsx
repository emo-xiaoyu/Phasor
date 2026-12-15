import type {
  ExperimentalLabSettings,
  GeneralSettings,
  MultiCursorStageSettings
} from '@phasor/protocol';
import {
  Activity,
  Columns2,
  Flame,
  FlaskConical,
  MessageCircle,
  MousePointer2,
  PenTool,
  Ruler,
  ScanLine,
  Sparkles,
  Waypoints
} from 'lucide-react';
import { useI18n } from '../../i18n';
import { usePhasorStore } from '../../store';
import { MultiCursorDemoStage } from '../MultiCursorOverlay';

function SwitchPill({
  checked,
  onChange,
  accent = 'violet'
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  accent?: 'violet' | 'sky' | 'emerald';
}) {
  const activeBg =
    accent === 'sky'
      ? 'bg-sky-600'
      : accent === 'emerald'
        ? 'bg-emerald-600'
        : 'bg-violet-600';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
        checked ? activeBg : 'bg-slate-200'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
          checked ? 'translate-x-4.5' : 'translate-x-0.5'
        }`}
      />
    </button>
  );
}

export function ExperimentalLabTab() {
  const { settings, saveSettings } = usePhasorStore();
  const { locale, t } = useI18n();
  const isZh = locale === 'zh';
  const gen = settings.general;

  const multiCursorCfg: MultiCursorStageSettings = gen.multiCursorStage ?? {
    enabled: false,
    mode: 'swarm',
    showInProcess: true,
    showInBrowserPreview: true,
    showInInlinePreview: true,
    opticalLinksAndNotes: false,
    cursorChatBubbles: false,
    previewRedlines: false
  };

  const labCfg: ExperimentalLabSettings = gen.experimentalLab ?? {
    previewMarkupSummon: false,
    previewHeatmapReplay: false,
    previewSplitCurtain: false,
    fileTreeHeatRadar: false,
    codeLaserScanDiff: false,
    topologySynapseFlow: false
  };

  const patchGen = (patch: Partial<GeneralSettings>) =>
    saveSettings({ general: { ...gen, ...patch } });

  const patchMultiCursor = (patch: Partial<MultiCursorStageSettings>) =>
    patchGen({ multiCursorStage: { ...multiCursorCfg, ...patch } });

  const patchLab = (patch: Partial<ExperimentalLabSettings>) =>
    patchGen({ experimentalLab: { ...labCfg, ...patch } });

  const handleToggleAll = (enableAll: boolean) => {
    void patchGen({
      multiCursorStage: {
        ...multiCursorCfg,
        enabled: enableAll,
        opticalLinksAndNotes: enableAll,
        cursorChatBubbles: enableAll,
        previewRedlines: enableAll
      },
      experimentalLab: {
        previewMarkupSummon: enableAll,
        previewHeatmapReplay: enableAll,
        previewSplitCurtain: enableAll,
        fileTreeHeatRadar: enableAll,
        codeLaserScanDiff: enableAll,
        topologySynapseFlow: enableAll
      }
    });
  };

  const activeCount = [
    multiCursorCfg.enabled,
    multiCursorCfg.opticalLinksAndNotes,
    multiCursorCfg.cursorChatBubbles,
    multiCursorCfg.previewRedlines,
    labCfg.previewMarkupSummon,
    labCfg.previewHeatmapReplay,
    labCfg.previewSplitCurtain,
    labCfg.fileTreeHeatRadar,
    labCfg.codeLaserScanDiff,
    labCfg.topologySynapseFlow
  ].filter(Boolean).length;

  return (
    <div className="space-y-5 text-xs">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-base font-bold text-slate-900">
              {isZh ? 'Phasor 光学实验室（实验性功能）' : 'Phasor Optical Lab (Experimental)'}
            </h3>
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700 ring-1 ring-amber-200/80">
              <FlaskConical className="h-2.5 w-2.5" />
              {isZh ? `已开启 ${activeCount} / 10` : `${activeCount} / 10 Active`}
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {isZh
              ? '所有实验性视觉与交互增强能力默认关闭，可按需单独开启；内置同屏视觉预算调度，开启多项也不会互相遮挡。'
              : 'All experimental visual and interactive capabilities are off by default. Built-in visual budget coordination prevents overlapping clutter.'}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => handleToggleAll(true)}
            className="rounded-lg border border-violet-200 bg-violet-50 px-2.5 py-1 text-[11px] font-semibold text-violet-700 transition hover:bg-violet-100"
          >
            {isZh ? '全部开启体验' : 'Enable All'}
          </button>
          <button
            type="button"
            onClick={() => handleToggleAll(false)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-slate-50"
          >
            {isZh ? '全部关闭' : 'Reset All'}
          </button>
        </div>
      </div>

      {/* Phase 1: Multi-Cursor 2.0 */}
      <div className="space-y-3.5 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-600 ring-1 ring-violet-200/80">
              <MousePointer2 className="h-3.5 w-3.5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-slate-900">
                  {t.settings.generalTab.multiCursorTitle}
                </span>
                <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-700 ring-1 ring-violet-200/70">
                  {isZh ? '第 1 期 · 多鼠标 2.0' : 'Phase 1 · Multi-Cursor 2.0'}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {t.settings.generalTab.multiCursorDesc}
              </p>
            </div>
          </div>

          <SwitchPill
            checked={multiCursorCfg.enabled}
            onChange={(next) => void patchMultiCursor({ enabled: next })}
          />
        </div>

        {/* Mode & Surface Controls */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2">
            <span className="font-medium text-slate-700">
              {t.settings.generalTab.multiCursorModeLabel}
            </span>
            <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-0.5">
              {(['swarm', 'real'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => void patchMultiCursor({ mode: m })}
                  className={`rounded-md px-2 py-0.5 text-[10.5px] font-medium transition ${
                    multiCursorCfg.mode === m
                      ? 'bg-violet-600 text-white shadow-2xs'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {t.settings.generalTab.multiCursorModes[m]}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-slate-700">
                <input
                  type="checkbox"
                  checked={multiCursorCfg.showInProcess}
                  onChange={(e) => void patchMultiCursor({ showInProcess: e.target.checked })}
                  className="h-3.5 w-3.5 accent-violet-600"
                />
                <span>{t.settings.generalTab.multiCursorSurfaces.process}</span>
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-slate-700">
                <input
                  type="checkbox"
                  checked={multiCursorCfg.showInBrowserPreview}
                  onChange={(e) =>
                    void patchMultiCursor({ showInBrowserPreview: e.target.checked })
                  }
                  className="h-3.5 w-3.5 accent-violet-600"
                />
                <span>{t.settings.generalTab.multiCursorSurfaces.browser}</span>
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-slate-700">
                <input
                  type="checkbox"
                  checked={multiCursorCfg.showInInlinePreview}
                  onChange={(e) => void patchMultiCursor({ showInInlinePreview: e.target.checked })}
                  className="h-3.5 w-3.5 accent-violet-600"
                />
                <span>{t.settings.generalTab.multiCursorSurfaces.inlinePreview}</span>
              </label>
            </div>
          </div>
        </div>

        {/* Phase 1 Sub-features: #1, #7, #8 */}
        <div className="divide-y divide-slate-100 rounded-xl border border-slate-100 bg-slate-50/50">
          <div className="flex items-center justify-between gap-3 px-3 py-2.5">
            <div className="flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-violet-600" />
              <div>
                <div className="font-semibold text-slate-800">
                  {isZh
                    ? '光学协同连线与瞬时便签'
                    : 'Optical Collaboration Links & Sticky Notes'}
                </div>
                <div className="text-[10.5px] text-slate-500">
                  {isZh
                    ? '光标协作时拉出流动光点贝塞尔连线，并在目标旁浮现自动消散的协同微便签'
                    : 'Draw animated bezier light-links between cooperating cursors with ephemeral micro sticky notes'}
                </div>
              </div>
            </div>
            <SwitchPill
              checked={multiCursorCfg.opticalLinksAndNotes}
              onChange={(next) =>
                void patchMultiCursor({
                  opticalLinksAndNotes: next,
                  ...(next ? { enabled: true } : {})
                })
              }
            />
          </div>

          <div className="flex items-center justify-between gap-3 px-3 py-2.5">
            <div className="flex items-center gap-2">
              <MessageCircle className="h-3.5 w-3.5 text-sky-600" />
              <div>
                <div className="font-semibold text-slate-800">
                  {isZh ? '光标实时群聊气泡' : 'Live Cursor Micro-Chat Bubbles'}
                </div>
                <div className="text-[10.5px] text-slate-500">
                  {isZh
                    ? '光标靠近时触发轻量级协同短句接力（同屏限 1 组防遮挡）'
                    : 'Surface brief Figma-style cursor chat exchanges between collaborating roles (1 active at a time)'}
                </div>
              </div>
            </div>
            <SwitchPill
              checked={multiCursorCfg.cursorChatBubbles}
              onChange={(next) =>
                void patchMultiCursor({
                  cursorChatBubbles: next,
                  ...(next ? { enabled: true } : {})
                })
              }
            />
          </div>

          <div className="flex items-center justify-between gap-3 px-3 py-2.5">
            <div className="flex items-center gap-2">
              <Ruler className="h-3.5 w-3.5 text-rose-500" />
              <div>
                <div className="font-semibold text-slate-800">
                  {isZh ? '预览页像素红线与间距标尺' : 'Preview Optical Design Redlines'}
                </div>
                <div className="text-[10.5px] text-slate-500">
                  {isZh
                    ? '在预览页停驻时展示精密像素标尺线、尺寸标注与色卡微标签'
                    : 'Show Figma Alt-hover style spacing guides, pixel measurements, and color chips on previews'}
                </div>
              </div>
            </div>
            <SwitchPill
              checked={multiCursorCfg.previewRedlines}
              onChange={(next) =>
                void patchMultiCursor({
                  previewRedlines: next,
                  ...(next ? { enabled: true } : {})
                })
              }
            />
          </div>
        </div>

        {/* Live Mini Demo Stage */}
        <MultiCursorDemoStage
          mode={multiCursorCfg.mode}
          enabled={multiCursorCfg.enabled}
          opticalLinksAndNotes={multiCursorCfg.opticalLinksAndNotes}
          cursorChatBubbles={multiCursorCfg.cursorChatBubbles}
          previewRedlines={multiCursorCfg.previewRedlines}
        />
      </div>

      {/* Phase 2: Preview Deep Interactions (#9, #2, #10) */}
      <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
        <div className="flex items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-900">
              {isZh ? '内置预览页深度互动' : 'Preview Page Deep Interactions'}
            </span>
            <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700 ring-1 ring-sky-200/70">
              {isZh ? '第 2 期' : 'Phase 2'}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 p-4">
          <div className="flex items-start gap-2.5">
            <PenTool className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
            <div>
              <div className="font-semibold text-slate-900">
                {isZh ? '圈画批注召唤鼠标群' : 'Direct Canvas Markup → Summon Cursors'}
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {isZh
                  ? '在右侧浏览器工具栏开启「圈画批注」直接在预览页画圈写需求，发送后 Agent 光标群立即飞向圈定区域开始修改'
                  : 'Draw a glowing circle or box directly on the preview page to annotate changes; cursors immediately swarm to your markup'}
              </p>
            </div>
          </div>
          <SwitchPill
            accent="sky"
            checked={labCfg.previewMarkupSummon}
            onChange={(next) => void patchLab({ previewMarkupSummon: next })}
          />
        </div>

        <div className="flex items-center justify-between gap-3 p-4">
          <div className="flex items-start gap-2.5">
            <Activity className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
            <div>
              <div className="font-semibold text-slate-900">
                {isZh ? '轨迹热力图与 2x 动作回放' : 'Action Heatmap Trail & 2x Replay'}
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {isZh
                  ? '记录 Agent 在浏览器预览页上的每次点击/输入/检查坐标，留下柔和热力光晕与序号连线，支持一键 2 倍速轨迹重演'
                  : 'Record browser clicks, typing, and inspections with numbered path trails, soft heat glows, and one-click 2x replay'}
              </p>
            </div>
          </div>
          <SwitchPill
            accent="sky"
            checked={labCfg.previewHeatmapReplay}
            onChange={(next) => void patchLab({ previewHeatmapReplay: next })}
          />
        </div>

        <div className="flex items-center justify-between gap-3 p-4">
          <div className="flex items-start gap-2.5">
            <Columns2 className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
            <div>
              <div className="font-semibold text-slate-900">
                {isZh ? '平行宇宙对比拉帘' : 'Parallel Universe Split-Curtain'}
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {isZh
                  ? '内置浏览器支持开启发光分屏对比拉帘，左右拖动实时对比两个标签页 / 两个 Agent 版本的渲染效果'
                  : 'Toggle a glowing draggable split-curtain in the built-in browser to compare two live preview tabs side by side'}
              </p>
            </div>
          </div>
          <SwitchPill
            accent="sky"
            checked={labCfg.previewSplitCurtain}
            onChange={(next) => void patchLab({ previewSplitCurtain: next })}
          />
        </div>
      </div>

      {/* Phase 3: Code & Topology Panorama (#11, #3, #5) */}
      <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
        <div className="flex items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-900">
              {isZh ? '代码与拓扑全景增强' : 'Code & Topology Panorama'}
            </span>
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200/70">
              {isZh ? '第 3 期' : 'Phase 3'}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 p-4">
          <div className="flex items-start gap-2.5">
            <Flame className="mt-0.5 h-4 w-4 shrink-0 text-orange-500" />
            <div>
              <div className="font-semibold text-slate-900">
                {isZh ? '文件树余温热力雷达' : 'File Tree Residual Heat Radar'}
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {isZh
                  ? '右侧 Files 文件树实时感知 Agent 读写热度：读取泛起冰青微光、修改跳动琥珀脉冲，并保留柔和余温条'
                  : 'Highlight workspace files touched by agents with cyan read glows, amber edit pulses, and fading activity bars'}
              </p>
            </div>
          </div>
          <SwitchPill
            accent="emerald"
            checked={labCfg.fileTreeHeatRadar}
            onChange={(next) => void patchLab({ fileTreeHeatRadar: next })}
          />
        </div>

        <div className="flex items-center justify-between gap-3 p-4">
          <div className="flex items-start gap-2.5">
            <ScanLine className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <div>
              <div className="font-semibold text-slate-900">
                {isZh ? '代码激光扫描 Diff' : 'Code Laser Scanline Diff'}
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {isZh
                  ? '查看文件 Diff 或 Agent 写入代码时，以极细光学扫描线拂过变更行并浮现轻量级增删脉冲徽章'
                  : 'Sweep a refined optical porcelain laser scanline across modified diff blocks with live +/- pulse badges'}
              </p>
            </div>
          </div>
          <SwitchPill
            accent="emerald"
            checked={labCfg.codeLaserScanDiff}
            onChange={(next) => void patchLab({ codeLaserScanDiff: next })}
          />
        </div>

        <div className="flex items-center justify-between gap-3 p-4">
          <div className="flex items-start gap-2.5">
            <Waypoints className="mt-0.5 h-4 w-4 shrink-0 text-violet-600" />
            <div>
              <div className="font-semibold text-slate-900">
                {isZh ? '光学神经拓扑粒子流' : 'Optical Neural Topology Particle Flow'}
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {isZh
                  ? '在执行树（Process Tree）中为活跃调用链注入流动光点脉冲粒子与节点呼吸光晕'
                  : 'Animate directional optical pulse particles and node breathing halos along active Process Tree chains'}
              </p>
            </div>
          </div>
          <SwitchPill
            accent="emerald"
            checked={labCfg.topologySynapseFlow}
            onChange={(next) => void patchLab({ topologySynapseFlow: next })}
          />
        </div>
      </div>
    </div>
  );
}
