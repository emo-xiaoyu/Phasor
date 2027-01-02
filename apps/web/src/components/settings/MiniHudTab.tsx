import type {
  MiniHudArtStyle,
  MiniHudBotMood,
  MiniHudCollabMode,
  MiniHudDeepSeekPersona,
  MiniHudDisplayFilter,
  MiniHudEdge,
  MiniHudFormFactor,
  MiniHudIdleDisplay,
  MiniHudQuotaStyle,
  MiniHudSettings,
  MiniHudSkin,
  MiniHudVisibilityMode
} from '@phasor/protocol';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ExternalLink,
  Eye,
  Keyboard,
  Monitor,
  MonitorSmartphone,
  Sparkles
} from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useI18n } from '../../i18n';
import { usePhasorStore } from '../../store';
import { LivingAgentBot } from '../mini-hud/LivingAgentBot';
import {
  getLivingBotSpec,
  LIVING_BOT_CATALOG,
  MINI_HUD_FORM_CATALOG,
  type MiniHudCollabScene,
  resolveMiniHudAgentSnapshots
} from '../mini-hud/living-bot-meta';
import { MiniHudSurface } from '../mini-hud/MiniHudSurface';
import { MultiAgentCollabTheater } from '../mini-hud/MultiAgentCollabTheater';

const PREVIEW_MOODS: Array<'live' | MiniHudBotMood> = [
  'live',
  'idle',
  'working',
  'thinking',
  'approval',
  'done',
  'error',
  'sleeping',
  'playful'
];

type PreviewCollabScenario = 'none' | 'delegation' | 'subtopic' | 'chatroom';

function FormMiniThumbnail({
  formId,
  artStyle,
  deepseekPersona
}: {
  formId: MiniHudFormFactor;
  artStyle: MiniHudArtStyle;
  deepseekPersona: MiniHudDeepSeekPersona;
}) {
  const rawId = useId();
  const gooId = `ph-thumb-goo-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const bot = (id: string, size = 16, mood: MiniHudBotMood = 'working') => (
    <LivingAgentBot
      agentId={id}
      mood={mood}
      artStyle={artStyle}
      dark={false}
      size={size}
      noProps
      deepseekPersona={deepseekPersona}
    />
  );

  if (formId === 'edge-capsule') {
    return (
      <div className="flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 shadow-2xs">
        {bot('claude', 16)}
        {bot('codex', 16)}
        {bot('dsh', 16)}
      </div>
    );
  }

  if (formId === 'dynamic-island') {
    return (
      <div className="flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 shadow-2xs">
        {bot('claude', 15)}
        {bot('codex', 15)}
        <span className="border-l border-slate-200 pl-1.5 font-mono text-[10px] font-medium text-slate-600">
          Live…
        </span>
      </div>
    );
  }

  if (formId === 'desk-pet-strip') {
    return (
      <div className="flex items-end gap-2.5 border-b-2 border-slate-300/70 px-2.5 pb-0.5">
        {bot('claude', 19)}
        {bot('dsh', 20)}
        {bot('codex', 19)}
      </div>
    );
  }

  if (formId === 'magnetic-dial') {
    return (
      <div className="relative flex h-11 w-14 items-center justify-end pr-0">
        <div className="relative flex h-11 w-9 items-center rounded-l-full border border-r-0 border-slate-200 bg-white pl-1.5 shadow-2xs">
          <div className="flex flex-col items-center gap-0.5">
            {bot('claude', 13)}
            {bot('codex', 14)}
          </div>
        </div>
      </div>
    );
  }

  if (formId === 'orbit-cluster') {
    return (
      <div className="relative flex h-11 w-11 items-center justify-center rounded-full border border-dashed border-sky-300 bg-white/90 shadow-2xs">
        {bot('claude', 17)}
        <span className="absolute -top-1 right-0 rounded-full bg-white p-0.2 shadow-2xs ring-1 ring-emerald-200">
          {bot('codex', 11)}
        </span>
        <span className="absolute -bottom-1 left-0 rounded-full bg-white p-0.2 shadow-2xs ring-1 ring-blue-200">
          {bot('dsh', 11)}
        </span>
      </div>
    );
  }

  if (formId === 'mercury-drop') {
    return (
      <div className="relative flex items-center">
        <svg width="0" height="0" className="absolute" aria-hidden="true">
          <defs>
            <filter id={gooId}>
              <feGaussianBlur in="SourceGraphic" stdDeviation="3.5" result="blur" />
              <feColorMatrix
                in="blur"
                mode="matrix"
                values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 18 -7"
                result="goo"
              />
              <feComposite in="SourceGraphic" in2="goo" operator="atop" />
            </filter>
          </defs>
        </svg>
        <div className="flex items-center" style={{ filter: `url(#${gooId})` }}>
          <div className="rounded-full bg-sky-100/95 p-1">{bot('dsh', 16)}</div>
          <div className="-ml-1.5 rounded-full bg-sky-100/95 p-1">{bot('codex', 15)}</div>
          <div className="-ml-1.5 rounded-full bg-sky-100/95 p-1">{bot('claude', 14)}</div>
        </div>
      </div>
    );
  }

  if (formId === 'fanned-deck') {
    return (
      <div className="flex items-end justify-center pt-1">
        <div className="-rotate-12 rounded-md border border-t-2 border-slate-200 border-t-orange-400 bg-white p-0.5 shadow-2xs">
          {bot('claude', 14)}
        </div>
        <div className="z-10 -ml-1 -translate-y-0.5 rounded-md border border-t-2 border-slate-200 border-t-emerald-500 bg-white p-0.5 shadow-2xs">
          {bot('codex', 15)}
        </div>
        <div className="-ml-1 rotate-12 rounded-md border border-t-2 border-slate-200 border-t-blue-500 bg-white p-0.5 shadow-2xs">
          {bot('dsh', 14)}
        </div>
      </div>
    );
  }

  // flip-placard
  return (
    <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 shadow-2xs">
      {bot('claude', 15)}
      <span className="rounded bg-sky-50 px-1 font-mono text-[9.5px] font-bold text-sky-700 ring-1 ring-sky-200">
        CLAU
      </span>
      <span className="rounded bg-slate-100 px-1 font-mono text-[9.5px] font-semibold text-slate-500">
        CODE
      </span>
    </div>
  );
}

export function MiniHudTab() {
  const { locale, t } = useI18n();
  const isZh = locale === 'zh';
  const {
    miniHud,
    agents,
    tasks,
    runsByTask,
    nodesByTask,
    approvals,
    questions,
    quotas,
    botState,
    customAcpAgents,
    saveSettings
  } = usePhasorStore(
    useShallow((s) => ({
      miniHud: s.settings.miniHud,
      agents: s.agents,
      tasks: s.tasks,
      runsByTask: s.runsByTask,
      nodesByTask: s.nodesByTask,
      approvals: s.approvals,
      questions: s.questions,
      quotas: s.quotas,
      botState: s.botState,
      customAcpAgents: s.settings.customAcpAgents,
      saveSettings: s.saveSettings
    }))
  );

  const [demoMood, setDemoMood] = useState<'live' | MiniHudBotMood>('working');
  const [previewCollab, setPreviewCollab] = useState<PreviewCollabScenario>('none');
  const [selectedPreviewAgent, setSelectedPreviewAgent] = useState<string | null>(null);
  const [collabPreviewMode, setCollabPreviewMode] =
    useState<Exclude<MiniHudCollabMode, 'none'>>('group');
  const [desktopPreviewVisible, setDesktopPreviewVisible] = useState(false);
  const [displays, setDisplays] = useState<
    Array<{ id: number; label: string; primary: boolean; width: number; height: number }>
  >([]);
  const [hotkeyDraft, setHotkeyDraft] = useState(miniHud.hotkeyAccelerator || 'Alt+Shift+H');
  const [hotkeyStatus, setHotkeyStatus] = useState<'idle' | 'ok' | 'error'>('idle');

  useEffect(() => {
    setHotkeyDraft(miniHud.hotkeyAccelerator || 'Alt+Shift+H');
  }, [miniHud.hotkeyAccelerator]);

  useEffect(() => {
    const listFn = window.phasorDesktop?.listMiniHudDisplays;
    if (!listFn) return;
    void listFn()
      .then((res) => {
        if (Array.isArray(res)) setDisplays(res);
      })
      .catch(() => {});
  }, []);

  const applyHotkeySetting = async (enabled: boolean, accelerator: string) => {
    const cleanAccel = accelerator.trim() || 'Alt+Shift+H';
    patchMiniHud({ hotkeyEnabled: enabled, hotkeyAccelerator: cleanAccel });
    if (window.phasorDesktop?.setMiniHudGlobalHotkey) {
      const res = await window.phasorDesktop.setMiniHudGlobalHotkey(enabled, cleanAccel);
      setHotkeyStatus(!enabled ? 'idle' : res.ok && res.registered ? 'ok' : 'error');
    }
  };

  const patchMiniHud = (patch: Partial<MiniHudSettings>) => {
    void saveSettings({
      miniHud: { ...miniHud, ...patch }
    });
  };

  const isElectron = typeof window !== 'undefined' && Boolean(window.phasorDesktop?.isElectron);
  const previewDark =
    miniHud.skin === 'obsidian' ||
    (miniHud.skin === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);
  const previewAlabaster =
    !previewDark && (miniHud.skin === 'alabaster' || miniHud.skin === 'system');

  const liveSnapshots = useMemo(
    () =>
      resolveMiniHudAgentSnapshots({
        settings: miniHud,
        agents,
        tasks,
        runsByTask,
        nodesByTask,
        approvals,
        pendingQuestions: questions,
        quotas,
        botState
      }),
    [miniHud, agents, tasks, runsByTask, nodesByTask, approvals, questions, quotas, botState]
  );

  const previewSnapshots = useMemo(() => {
    return liveSnapshots.map((snap, idx) => ({
      ...snap,
      mood: demoMood === 'live' ? snap.mood : demoMood,
      quotaPercentUsed: snap.quotaPercentUsed ?? 24 + ((idx * 17) % 58),
      activeSubTopicCount: previewCollab === 'subtopic' && idx === 0 ? 2 : snap.activeSubTopicCount
    }));
  }, [liveSnapshots, demoMood, previewCollab]);

  const previewCollabScene = useMemo<MiniHudCollabScene | undefined>(() => {
    const first = previewSnapshots[0]?.agentId ?? 'claude';
    const second = previewSnapshots[1]?.agentId ?? 'codex';
    const third = previewSnapshots[2]?.agentId ?? 'dsh';
    if (previewCollab === 'delegation') {
      return {
        mode: 'relay',
        agentIds: [first, second],
        fromAgentId: first,
        toAgentId: second,
        headline: isZh ? '内联委派：审查接口边界' : 'Delegated boundary audit',
        speakerIndex: 0
      };
    }
    if (previewCollab === 'subtopic') {
      return {
        mode: 'collab',
        agentIds: [first, second, third],
        fromAgentId: first,
        toAgentId: second,
        headline: isZh ? '2 个协同子主题并行中' : '2 sub-topics running',
        speakerIndex: 0
      };
    }
    if (previewCollab === 'chatroom') {
      const speakerSpec = getLivingBotSpec(third);
      return {
        mode: 'group',
        agentIds: previewSnapshots.slice(0, 4).map((s) => s.agentId),
        speakerAgentId: third,
        speakerIndex: 2,
        roomName: isZh ? 'Agent 聊天室' : 'Agent Room',
        headline: isZh ? '好哦收到啦~ 我们并行推进！' : 'Got it~ Fanning out together!',
        liveDialogue: [
          {
            agentId: third,
            senderName: speakerSpec.name,
            text: isZh ? '好哦收到啦~ 我们并行推进！' : 'Got it~ Fanning out together!'
          }
        ]
      };
    }
    return undefined;
  }, [previewCollab, previewSnapshots, isZh]);

  const allAgentOptions = useMemo(() => {
    const known = new Set<string>(LIVING_BOT_CATALOG.map((b) => b.id));
    const extras = (customAcpAgents ?? [])
      .filter((a) => !known.has(a.id))
      .map((a) => ({
        id: a.id,
        spec: getLivingBotSpec(a.id, a.label),
        customSvg: agents.find((det) => det.id === a.id)?.iconSvg ?? null
      }));
    return [
      ...LIVING_BOT_CATALOG.map((spec) => ({
        id: spec.id,
        spec,
        customSvg: agents.find((a) => a.id === spec.id)?.iconSvg ?? null
      })),
      ...extras
    ];
  }, [customAcpAgents, agents]);

  const toggleAgentVisible = (agentId: string) => {
    const cur = miniHud.visibleAgents ?? [];
    if (cur.includes(agentId)) {
      if (cur.length <= 1) return;
      patchMiniHud({ visibleAgents: cur.filter((id) => id !== agentId) });
    } else {
      patchMiniHud({ visibleAgents: [...cur, agentId] });
    }
  };

  const moveAgentOrder = (agentId: string, dir: -1 | 1) => {
    const cur = [...(miniHud.visibleAgents ?? [])];
    const idx = cur.indexOf(agentId);
    if (idx < 0) return;
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= cur.length) return;
    const [removed] = cur.splice(idx, 1);
    cur.splice(nextIdx, 0, removed);
    patchMiniHud({ visibleAgents: cur });
  };

  const handleSelectFormFactor = (formId: MiniHudFormFactor) => {
    const meta = MINI_HUD_FORM_CATALOG.find((f) => f.id === formId);
    patchMiniHud({
      formFactor: formId,
      ...(meta ? { edge: meta.defaultEdge } : {})
    });
  };

  const handleToggleDesktopPreview = async () => {
    if (window.phasorDesktop?.toggleMiniHudPreview) {
      const res = await window.phasorDesktop.toggleMiniHudPreview();
      setDesktopPreviewVisible(res.visible);
    } else {
      window.open('/?mode=mini-hud', '_blank', 'noopener,noreferrer');
    }
  };

  const moodLabel = (m: 'live' | MiniHudBotMood): string => {
    const map: Record<'live' | MiniHudBotMood, string> = {
      live: t.miniHud.moods.live,
      idle: t.miniHud.moods.idle,
      working: t.miniHud.moods.working,
      thinking: t.miniHud.moods.thinking,
      approval: t.miniHud.moods.approval,
      done: t.miniHud.moods.done,
      error: t.miniHud.moods.error,
      sleeping: t.miniHud.moods.sleeping,
      playful: t.miniHud.moods.playful
    };
    return map[m];
  };

  return (
    <div className="space-y-6 text-slate-800">
      {/* Header + Desktop Live Preview Button */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-slate-900">
            {t.miniHud.title}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">{t.miniHud.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={() => void handleToggleDesktopPreview()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-sky-200/95 bg-sky-50 px-3 py-1.5 text-xs font-medium text-sky-700 shadow-2xs transition hover:bg-sky-100"
        >
          {isElectron ? (
            <MonitorSmartphone className="h-3.5 w-3.5" />
          ) : (
            <ExternalLink className="h-3.5 w-3.5" />
          )}
          <span>
            {isElectron
              ? desktopPreviewVisible
                ? t.miniHud.hideDesktopPreview
                : t.miniHud.showDesktopPreview
              : t.miniHud.openWebPreview}
          </span>
        </button>
      </div>

      {/* Interactive Live Preview Stage (with Mood + Collaboration / Chatroom Toggles!) */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            <Eye className="h-3.5 w-3.5 text-sky-600" />
            <span>{t.miniHud.livePreviewTitle}</span>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {PREVIEW_MOODS.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setDemoMood(m)}
                className={`rounded-lg border px-2 py-0.5 text-[11px] font-medium transition ${
                  demoMood === m
                    ? 'border-sky-200/95 bg-sky-50 text-sky-700 shadow-[0_1px_2px_rgba(14,165,233,0.08)]'
                    : 'border-transparent bg-slate-100 text-slate-600 hover:bg-slate-200/80'
                }`}
              >
                {moodLabel(m)}
              </button>
            ))}
          </div>
        </div>

        {/* Collaboration & Chatroom Live Stage Switcher */}
        <div className="mb-3 flex flex-wrap items-center gap-1.5 text-[11px]">
          {(
            [
              { id: 'none', label: t.miniHud.previewCollabIdle },
              { id: 'delegation', label: t.miniHud.previewCollabDelegation },
              { id: 'subtopic', label: t.miniHud.previewCollabSubtopic },
              { id: 'chatroom', label: t.miniHud.previewCollabChatroom }
            ] as Array<{ id: PreviewCollabScenario; label: string }>
          ).map((sc) => (
            <button
              key={sc.id}
              type="button"
              onClick={() => setPreviewCollab(sc.id)}
              className={`rounded-full border px-2.5 py-0.5 font-medium transition ${
                previewCollab === sc.id
                  ? 'border-sky-300 bg-sky-50 text-sky-700'
                  : 'border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100'
              }`}
            >
              {sc.label}
            </button>
          ))}
        </div>

        <div
          className={`relative flex min-h-[268px] w-full items-center justify-center overflow-hidden rounded-xl border p-5 transition-colors ${
            previewDark
              ? 'border-slate-800 bg-[radial-gradient(circle_at_top,#1C2133,#0E1018)]'
              : previewAlabaster
                ? 'border-[#E5DEC9] bg-[radial-gradient(circle_at_top,#FFFDF9,#F6F4EF)]'
                : 'border-slate-200/80 bg-[radial-gradient(circle_at_top,#FFFFFF,#EEF1F6)]'
          }`}
        >
          <MiniHudSurface
            snapshots={previewSnapshots}
            settings={miniHud}
            collabScene={previewCollabScene}
            dark={previewDark}
            selectedAgentId={selectedPreviewAgent}
            onSelectAgent={(id) => setSelectedPreviewAgent((prev) => (prev === id ? null : id))}
            previewMode
          />
        </div>

        {selectedPreviewAgent && (
          <div className="mt-2 flex items-center justify-between rounded-lg bg-[var(--surface-bg)] px-3 py-1.5 text-[11px] text-slate-600">
            <span>
              {getLivingBotSpec(selectedPreviewAgent).name} ·{' '}
              {miniHud.artStyle === 'glyph'
                ? isZh
                  ? getLivingBotSpec(selectedPreviewAgent).glyphRoleZh
                  : getLivingBotSpec(selectedPreviewAgent).glyphRoleEn
                : isZh
                  ? getLivingBotSpec(selectedPreviewAgent).roleZh
                  : getLivingBotSpec(selectedPreviewAgent).roleEn}
            </span>
            <span className="font-medium text-[var(--accent-primary)]">
              {demoMood === 'live'
                ? t.miniHud.moods.live
                : isZh
                  ? getLivingBotSpec(selectedPreviewAgent).actionsZh[demoMood]
                  : getLivingBotSpec(selectedPreviewAgent).actionsEn[demoMood]}
            </span>
          </div>
        )}
      </div>

      {/* Curated 8 Switchable Form Factors with Visual Live Mini-Previews! */}
      <div className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-4">
        <div>
          <div className="text-xs font-semibold text-slate-800">{t.miniHud.formsTitle}</div>
          <p className="mt-0.5 text-[11px] text-slate-500">{t.miniHud.formsDesc}</p>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {MINI_HUD_FORM_CATALOG.map((form) => {
            const active = miniHud.formFactor === form.id;
            return (
              <button
                key={form.id}
                type="button"
                onClick={() => handleSelectFormFactor(form.id)}
                className={`flex flex-col items-start rounded-xl border p-2.5 text-left transition ${
                  active
                    ? 'border-sky-300 bg-sky-50/60 ring-1 ring-sky-200/80'
                    : 'border-slate-200/90 bg-slate-50/40 hover:border-sky-200 hover:bg-white'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-1">
                  <span className="text-xs font-semibold text-slate-900">
                    {isZh ? form.nameZh : form.nameEn}
                  </span>
                  {active && (
                    <span className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-sky-200 bg-sky-100 text-sky-700">
                      <Check className="h-2.5 w-2.5" />
                    </span>
                  )}
                </div>

                {/* Live Animated Graphical Mini-Preview Thumbnail */}
                <div className="my-2 flex h-[54px] w-full items-center justify-center overflow-hidden rounded-lg border border-slate-200/75 bg-[var(--surface-bg)]">
                  <FormMiniThumbnail
                    formId={form.id}
                    artStyle={miniHud.artStyle}
                    deepseekPersona={miniHud.deepseekPersona}
                  />
                </div>

                <p className="line-clamp-2 text-[11px] leading-relaxed text-slate-500">
                  {isZh ? form.descZh : form.descEn}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Core Behavior & Appearance Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="space-y-4 rounded-2xl border border-slate-200/90 bg-white p-4">
          <div className="text-xs font-semibold text-slate-800">{t.miniHud.behaviorSection}</div>

          <div>
            <div className="mb-1.5 text-[11px] font-medium text-slate-500">
              {t.miniHud.visibilityLabel}
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'on-minimize', label: t.miniHud.visOnMinimize },
                  { id: 'always', label: t.miniHud.visAlways },
                  { id: 'off', label: t.miniHud.visOff }
                ] as Array<{ id: MiniHudVisibilityMode; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => patchMiniHud({ visibility: opt.id })}
                  className={`rounded-xl border px-2 py-1.5 text-[11px] font-medium transition ${
                    miniHud.visibility === opt.id
                      ? 'border-sky-200/95 bg-sky-50 text-sky-700 shadow-[0_1px_2px_rgba(14,165,233,0.07)]'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1.5 text-[11px] font-medium text-slate-500">
              {t.miniHud.edgeLabel}
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  { id: 'left', label: t.miniHud.edgeLeft },
                  { id: 'right', label: t.miniHud.edgeRight },
                  { id: 'top', label: t.miniHud.edgeTop },
                  { id: 'bottom', label: t.miniHud.edgeBottom }
                ] as Array<{ id: MiniHudEdge; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => patchMiniHud({ edge: opt.id })}
                  className={`rounded-xl border px-2 py-1.5 text-[11px] font-medium transition ${
                    miniHud.edge === opt.id
                      ? 'border-sky-200/95 bg-sky-50 text-sky-700 shadow-[0_1px_2px_rgba(14,165,233,0.07)]'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <label className="block">
            <div className="mb-1 flex items-center justify-between text-[11px] text-slate-500">
              <span>{t.miniHud.offsetLabel}</span>
              <span className="font-mono tabular-nums text-slate-700">
                {miniHud.edgeOffsetPercent}%
              </span>
            </div>
            <input
              type="range"
              min={10}
              max={90}
              value={miniHud.edgeOffsetPercent}
              onChange={(e) => patchMiniHud({ edgeOffsetPercent: Number(e.target.value) })}
              className="w-full accent-sky-500"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <div className="mb-1 flex items-center justify-between text-[11px] text-slate-500">
                <span>{t.miniHud.opacityLabel}</span>
                <span className="font-mono tabular-nums text-slate-700">{miniHud.opacity}%</span>
              </div>
              <input
                type="range"
                min={50}
                max={100}
                value={miniHud.opacity}
                onChange={(e) => patchMiniHud({ opacity: Number(e.target.value) })}
                className="w-full accent-sky-500"
              />
            </label>
            <label className="block">
              <div className="mb-1 flex items-center justify-between text-[11px] text-slate-500">
                <span>{t.miniHud.scaleLabel}</span>
                <span className="font-mono tabular-nums text-slate-700">{miniHud.scale}%</span>
              </div>
              <input
                type="range"
                min={80}
                max={130}
                value={miniHud.scale}
                onChange={(e) => patchMiniHud({ scale: Number(e.target.value) })}
                className="w-full accent-sky-500"
              />
            </label>
          </div>

          {displays.length > 1 && (
            <div>
              <div className="mb-1.5 flex items-center gap-1 text-[11px] font-medium text-slate-500">
                <Monitor className="h-3.5 w-3.5 text-slate-400" />
                <span>{t.miniHud.displayLabel}</span>
              </div>
              <select
                value={miniHud.displayId === null ? '' : String(miniHud.displayId)}
                onChange={(e) => {
                  const val = e.target.value;
                  patchMiniHud({ displayId: val === '' ? null : Number(val) });
                }}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 outline-none transition focus:border-sky-400 focus:bg-white"
              >
                <option value="">{t.miniHud.displayAuto}</option>
                {displays.map((d) => (
                  <option key={d.id} value={String(d.id)}>
                    {d.label} ({d.width}×{d.height}){d.primary ? ` · ${t.miniHud.displayPrimaryTag}` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5">
            <label className="flex cursor-pointer items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                <Keyboard className="h-3.5 w-3.5 text-sky-600" />
                <span>{t.miniHud.hotkeyToggle}</span>
              </span>
              <input
                type="checkbox"
                checked={Boolean(miniHud.hotkeyEnabled)}
                onChange={(e) => void applyHotkeySetting(e.target.checked, hotkeyDraft)}
                className="h-4 w-4 rounded accent-sky-500"
              />
            </label>
            {miniHud.hotkeyEnabled && (
              <div className="space-y-1">
                <div className="flex items-center gap-1.5">
                  <input
                    value={hotkeyDraft}
                    onChange={(e) => setHotkeyDraft(e.target.value)}
                    onBlur={() => void applyHotkeySetting(true, hotkeyDraft)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void applyHotkeySetting(true, hotkeyDraft);
                      }
                    }}
                    placeholder="Alt+Shift+H"
                    className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-[11px] text-slate-800 outline-none focus:border-sky-400"
                  />
                </div>
                <div className="flex items-center justify-between text-[10.5px]">
                  <span className="text-slate-500">{t.miniHud.hotkeyHint}</span>
                  {hotkeyStatus === 'ok' && (
                    <span className="shrink-0 font-medium text-emerald-600">
                      {t.miniHud.hotkeySaved}
                    </span>
                  )}
                  {hotkeyStatus === 'error' && (
                    <span className="shrink-0 font-medium text-rose-600">
                      {t.miniHud.hotkeyConflict}
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="space-y-4 rounded-2xl border border-slate-200/90 bg-white p-4">
          <div className="text-xs font-semibold text-slate-800">{t.miniHud.visualSection}</div>

          <div>
            <div className="mb-1.5 text-[11px] font-medium text-slate-500">
              {t.miniHud.artStyleLabel}
            </div>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {(
                [
                  { id: 'vector', label: t.miniHud.artVector },
                  { id: 'glyph', label: t.miniHud.artGlyph },
                  { id: 'pixel', label: t.miniHud.artPixel },
                  { id: 'logo-only', label: t.miniHud.artLogoOnly }
                ] as Array<{ id: MiniHudArtStyle; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => patchMiniHud({ artStyle: opt.id })}
                  className={`rounded-xl border px-2 py-1.5 text-[11px] font-medium transition ${
                    miniHud.artStyle === opt.id
                      ? 'border-sky-200/95 bg-sky-50 text-sky-700 shadow-[0_1px_2px_rgba(14,165,233,0.07)]'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <div className="mb-1.5 text-[11px] font-medium text-slate-500">
                {t.miniHud.skinLabel}
              </div>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {(
                  [
                    { id: 'alabaster', label: t.miniHud.skinAlabaster },
                    { id: 'porcelain', label: t.miniHud.skinPorcelain },
                    { id: 'obsidian', label: t.miniHud.skinObsidian },
                    { id: 'system', label: t.miniHud.skinSystem }
                  ] as Array<{ id: MiniHudSkin; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => patchMiniHud({ skin: opt.id })}
                    className={`rounded-xl border px-2 py-1.5 text-[11px] font-medium transition ${
                      miniHud.skin === opt.id
                        ? 'border-sky-200/95 bg-sky-50 text-sky-700 shadow-[0_1px_2px_rgba(14,165,233,0.07)]'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-1.5 text-[11px] font-medium text-slate-500">
                {t.miniHud.quotaStyleLabel}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'ring', label: t.miniHud.quotaRing },
                    { id: 'pill', label: t.miniHud.quotaPill },
                    { id: 'hidden', label: t.miniHud.quotaHidden }
                  ] as Array<{ id: MiniHudQuotaStyle; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => patchMiniHud({ quotaStyle: opt.id })}
                    className={`rounded-xl border px-2 py-1.5 text-[11px] font-medium transition ${
                      miniHud.quotaStyle === opt.id
                        ? 'border-sky-200/95 bg-sky-50 text-sky-700 shadow-[0_1px_2px_rgba(14,165,233,0.07)]'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <div className="mb-1.5 text-[11px] font-medium text-slate-500">
              {t.miniHud.idleDisplayLabel}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'sleeping-bot', label: t.miniHud.idleDisplayBot },
                  { id: 'logo', label: t.miniHud.idleDisplayLogo }
                ] as Array<{ id: MiniHudIdleDisplay; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => patchMiniHud({ idleDisplay: opt.id })}
                  className={`rounded-xl border px-2.5 py-1.5 text-[11px] font-medium transition ${
                    miniHud.idleDisplay === opt.id
                      ? 'border-sky-200/95 bg-sky-50 text-sky-700 shadow-[0_1px_2px_rgba(14,165,233,0.07)]'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1.5 text-[11px] font-medium text-slate-500">
              {t.miniHud.deepseekPersonaLabel}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'whale-girl', label: t.miniHud.deepseekWhaleGirl },
                  { id: 'whale', label: t.miniHud.deepseekWhale }
                ] as Array<{ id: MiniHudDeepSeekPersona; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => patchMiniHud({ deepseekPersona: opt.id })}
                  className={`rounded-xl border px-2.5 py-1.5 text-[11px] font-medium transition ${
                    miniHud.deepseekPersona === opt.id
                      ? 'border-sky-200/95 bg-sky-50 text-sky-700 shadow-[0_1px_2px_rgba(14,165,233,0.07)]'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2 pt-1 text-xs">
            {(
              [
                { key: 'eyeTracking', label: t.miniHud.toggleEyeTracking },
                { key: 'showCollabTheater', label: t.miniHud.toggleCollabTheater },
                { key: 'autoFoldIdle', label: t.miniHud.toggleAutoFold }
              ] as const
            ).map((item) => (
              <label
                key={item.key}
                className="flex cursor-pointer items-center justify-between gap-2"
              >
                <span className="text-slate-600">{item.label}</span>
                <input
                  type="checkbox"
                  checked={Boolean(miniHud[item.key])}
                  onChange={(e) => patchMiniHud({ [item.key]: e.target.checked })}
                  className="h-4 w-4 rounded accent-sky-500"
                />
              </label>
            ))}
          </div>
        </div>
      </div>

      {/* Custom Agent Display & Ordering */}
      <div className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold text-slate-800">
              {t.miniHud.agentsRosterTitle}
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500">{t.miniHud.agentsRosterDesc}</p>
          </div>
          <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-[11px]">
            {(
              [
                { id: 'pinned', label: t.miniHud.filterPinned },
                { id: 'active-first', label: t.miniHud.filterActiveFirst },
                { id: 'active-only', label: t.miniHud.filterActiveOnly }
              ] as Array<{ id: MiniHudDisplayFilter; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => patchMiniHud({ displayFilter: opt.id })}
                className={`rounded-lg px-2 py-1 font-medium transition ${
                  miniHud.displayFilter === opt.id
                    ? 'bg-white text-sky-700 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {allAgentOptions.map((item) => {
            const visibleIdx = (miniHud.visibleAgents ?? []).indexOf(item.id);
            const checked = visibleIdx >= 0;
            const previewMood: MiniHudBotMood = demoMood === 'live' ? 'working' : demoMood;
            return (
              <div
                key={item.id}
                className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 transition ${
                  checked
                    ? 'border-sky-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]'
                    : 'border-slate-200/75 bg-slate-50/70 opacity-75'
                }`}
              >
                <button
                  type="button"
                  onClick={() => toggleAgentVisible(item.id)}
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                >
                  <LivingAgentBot
                    agentId={item.id}
                    mood={previewMood}
                    artStyle={miniHud.artStyle}
                    dark={false}
                    alabaster={previewAlabaster}
                    size={36}
                    deepseekPersona={miniHud.deepseekPersona}
                    customSvg={item.customSvg}
                    accentColor={item.spec.accent}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-semibold text-slate-900">
                        {item.spec.name}
                      </span>
                      {checked && (
                        <span className="rounded bg-sky-50 px-1 font-mono text-[10px] text-sky-700">
                          #{visibleIdx + 1}
                        </span>
                      )}
                    </div>
                    <div className="truncate text-[11px] text-slate-500">
                      {miniHud.artStyle === 'glyph'
                        ? isZh
                          ? item.spec.glyphRoleZh
                          : item.spec.glyphRoleEn
                        : isZh
                          ? item.spec.roleZh
                          : item.spec.roleEn}
                    </div>
                  </div>
                </button>

                <div className="flex shrink-0 items-center gap-1">
                  {checked && (
                    <>
                      <button
                        type="button"
                        disabled={visibleIdx <= 0}
                        onClick={() => moveAgentOrder(item.id, -1)}
                        className="rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-25"
                        title={t.miniHud.moveUp}
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={visibleIdx >= (miniHud.visibleAgents?.length ?? 1) - 1}
                        onClick={() => moveAgentOrder(item.id, 1)}
                        className="rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-25"
                        title={t.miniHud.moveDown}
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleAgentVisible(item.id)}
                    className="ml-1 h-4 w-4 rounded accent-sky-500"
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Multi-Agent Collaboration & Chatroom Choreography Preview */}
      <div className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Sparkles className="h-4 w-4 text-sky-600" />
            <div>
              <div className="text-xs font-semibold text-slate-800">
                {t.miniHud.collabPreviewTitle}
              </div>
              <p className="text-[11px] text-slate-500">{t.miniHud.collabPreviewDesc}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1 text-[11px]">
            {(
              [
                { id: 'relay', label: t.miniHud.collabRelay },
                { id: 'handoff', label: t.miniHud.collabHandoff },
                { id: 'collab', label: t.miniHud.collabParallel },
                { id: 'group', label: t.miniHud.collabGroup }
              ] as Array<{ id: Exclude<MiniHudCollabMode, 'none'>; label: string }>
            ).map((scene) => (
              <button
                key={scene.id}
                type="button"
                onClick={() => setCollabPreviewMode(scene.id)}
                className={`rounded-lg px-2.5 py-1 font-medium transition ${
                  collabPreviewMode === scene.id
                    ? 'border border-sky-200/95 bg-sky-50 text-sky-700 shadow-[0_1px_2px_rgba(14,165,233,0.07)]'
                    : 'border border-transparent bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {scene.label}
              </button>
            ))}
          </div>
        </div>
        <MultiAgentCollabTheater
          mode={collabPreviewMode}
          agentIds={miniHud.visibleAgents ?? []}
          artStyle={miniHud.artStyle}
          dark={previewDark}
          alabaster={previewAlabaster}
          deepseekPersona={miniHud.deepseekPersona}
          isZh={isZh}
        />
      </div>
    </div>
  );
}
