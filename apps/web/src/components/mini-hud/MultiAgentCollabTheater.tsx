import type {
  MiniHudArtStyle,
  MiniHudCollabMode,
  MiniHudDeepSeekPersona
} from '@phasor/protocol';
import { useEffect, useId, useMemo, useState } from 'react';
import { LivingAgentBot } from './LivingAgentBot';
import { getLivingBotSpec, type MiniHudCollabDialogueTurn } from './living-bot-meta';

export interface MultiAgentCollabTheaterProps {
  mode: Exclude<MiniHudCollabMode, 'none'>;
  agentIds: string[];
  artStyle: MiniHudArtStyle;
  dark?: boolean;
  deepseekPersona?: MiniHudDeepSeekPersona;
  headline?: string;
  liveDialogue?: MiniHudCollabDialogueTurn[];
  roomName?: string | null;
  compact?: boolean;
  isZh?: boolean;
  onSelectAgent?: (agentId: string) => void;
}

export function MultiAgentCollabTheater({
  mode,
  agentIds,
  artStyle,
  dark = false,
  deepseekPersona = 'whale-girl',
  headline,
  liveDialogue,
  roomName,
  compact = false,
  isZh = true,
  onSelectAgent
}: MultiAgentCollabTheaterProps) {
  const rawId = useId();
  const uid = useMemo(() => `phc-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`, [rawId]);
  const [speakerIdx, setSpeakerIdx] = useState(0);

  const cast = useMemo(() => {
    const fallback = ['claude', 'codex', 'dsh', 'kimi'];
    const merged = [...agentIds];
    for (const id of fallback) {
      if (merged.length >= 4) break;
      if (!merged.includes(id)) merged.push(id);
    }
    return merged.slice(0, 4).map((id) => getLivingBotSpec(id));
  }, [agentIds]);

  useEffect(() => {
    if (mode !== 'group') return;
    const timer = window.setInterval(() => {
      setSpeakerIdx((prev) => (prev + 1) % cast.length);
    }, 2600);
    return () => window.clearInterval(timer);
  }, [mode, cast.length]);

  const stageBg = dark
    ? 'bg-[#11131A] text-slate-100 border-white/10'
    : 'bg-[var(--surface-bg)] text-slate-900 border-slate-200/80';
  const pillCls = dark
    ? 'bg-white/10 border border-white/12 text-slate-100'
    : 'bg-white border border-slate-200/90 text-slate-700 shadow-[0_1px_2px_rgba(15,23,42,0.05)]';
  const botSize = compact ? 38 : 50;
  const stageHeight = compact ? 'h-[136px]' : 'h-[192px]';

  const [A, B, C, D] = cast;

  if (mode === 'relay') {
    return (
      <div className={`relative w-full overflow-hidden rounded-xl border ${stageBg} ${stageHeight}`}>
        <svg viewBox="0 0 420 140" className="h-full w-full overflow-visible" aria-hidden="true">
          <path
            id={`${uid}-relay`}
            d="M 105 78 Q 210 12 315 78"
            fill="none"
            stroke={A.accent}
            strokeWidth={2}
            strokeDasharray="5 5"
            opacity={0.65}
            className="phb-flow-f"
          />
          <g opacity={0}>
            <path d="M-8 -4.5 L10 0 L-8 5 L-3.5 0 Z" fill={A.accent} stroke="#FFFFFF" strokeWidth={0.9} />
            <animateMotion
              dur="2.4s"
              repeatCount="indefinite"
              rotate="auto"
              keyPoints="0;0;1;1"
              keyTimes="0;0.42;0.68;1"
              calcMode="spline"
              keySplines="0 0 1 1; 0.25 0.8 0.25 1; 0 0 1 1"
            >
              <mpath href={`#${uid}-relay`} />
            </animateMotion>
            <animate
              attributeName="opacity"
              dur="2.4s"
              repeatCount="indefinite"
              values="0;0;1;1;0;0"
              keyTimes="0;0.4;0.45;0.66;0.71;1"
            />
          </g>
        </svg>
        <button
          type="button"
          onClick={() => onSelectAgent?.(A.id)}
          className="absolute top-1/2 left-[14%] flex -translate-y-1/2 flex-col items-center gap-1"
        >
          <span className={`max-w-[116px] truncate rounded-full px-2 py-0.5 text-[11px] ${pillCls}`}>
            @{B.name}
          </span>
          <LivingAgentBot
            agentId={A.id}
            mood="working"
            artStyle={artStyle}
            dark={dark}
            size={botSize}
            eyeOffset={{ x: 1.3, y: 0 }}
            animOverride="phb-collab-throw"
            noProps
            deepseekPersona={deepseekPersona}
          />
          <span className="text-[11px] font-medium opacity-80">{A.name}</span>
        </button>
        <button
          type="button"
          onClick={() => onSelectAgent?.(B.id)}
          className="absolute top-1/2 right-[14%] flex -translate-y-1/2 flex-col items-center gap-1"
        >
          <span className={`max-w-[116px] truncate rounded-full px-2 py-0.5 text-[11px] ${pillCls}`}>
            {headline || (isZh ? '已接力处理' : 'Relayed')}
          </span>
          <LivingAgentBot
            agentId={B.id}
            mood="working"
            artStyle={artStyle}
            dark={dark}
            size={botSize}
            eyeOffset={{ x: -1.3, y: 0 }}
            animOverride="phb-collab-catch"
            noProps
            deepseekPersona={deepseekPersona}
          />
          <span className="text-[11px] font-medium opacity-80">{B.name}</span>
        </button>
      </div>
    );
  }

  if (mode === 'handoff') {
    return (
      <div className={`relative w-full overflow-hidden rounded-xl border ${stageBg} ${stageHeight}`}>
        <svg viewBox="0 0 420 140" className="h-full w-full overflow-visible" aria-hidden="true">
          <path
            id={`${uid}-baton`}
            d="M 112 80 Q 210 28 308 80"
            fill="none"
            stroke="#0EA5E9"
            strokeWidth={2.2}
            strokeDasharray="4 4"
            opacity={0.75}
            className="phb-flow-f"
          />
          <g opacity={0}>
            <circle r={7} fill="#06B6D4" opacity={0.32} />
            <rect x={-7} y={-2.8} width={14} height={5.6} rx={2.8} fill="#0EA5E9" stroke="#FFFFFF" strokeWidth={0.9} />
            <animateMotion
              dur="2.4s"
              repeatCount="indefinite"
              rotate="auto"
              keyPoints="0;0;1;1"
              keyTimes="0;0.24;0.66;1"
              calcMode="spline"
              keySplines="0 0 1 1; 0.35 0 0.25 1; 0 0 1 1"
            >
              <mpath href={`#${uid}-baton`} />
            </animateMotion>
            <animate
              attributeName="opacity"
              dur="2.4s"
              repeatCount="indefinite"
              values="0;0;1;1;0;0"
              keyTimes="0;0.22;0.28;0.64;0.7;1"
            />
          </g>
        </svg>
        <button
          type="button"
          onClick={() => onSelectAgent?.(A.id)}
          className="absolute top-1/2 left-[14%] flex -translate-y-1/2 flex-col items-center gap-1"
        >
          <span className={`rounded-full px-2 py-0.5 text-[11px] ${pillCls}`}>
            {isZh ? '交棒 ✓' : 'Handoff ✓'}
          </span>
          <LivingAgentBot
            agentId={A.id}
            mood="done"
            artStyle={artStyle}
            dark={dark}
            size={botSize}
            animOverride="phb-collab-nod"
            noProps
            deepseekPersona={deepseekPersona}
          />
          <span className="text-[11px] font-medium opacity-80">{A.name}</span>
        </button>
        <button
          type="button"
          onClick={() => onSelectAgent?.(B.id)}
          className="absolute top-1/2 right-[14%] flex -translate-y-1/2 flex-col items-center gap-1"
        >
          <span className={`rounded-full px-2 py-0.5 text-[11px] ${pillCls}`}>
            {isZh ? '接棒执行' : 'Takeover'}
          </span>
          <LivingAgentBot
            agentId={B.id}
            mood="working"
            artStyle={artStyle}
            dark={dark}
            size={botSize}
            eyeOffset={{ x: -1.2, y: 0 }}
            deepseekPersona={deepseekPersona}
          />
          <span className="text-[11px] font-medium opacity-80">{B.name}</span>
        </button>
      </div>
    );
  }

  if (mode === 'collab') {
    const trio = [A, B, C];
    return (
      <div className={`relative w-full overflow-hidden rounded-xl border ${stageBg} ${stageHeight}`}>
        <svg viewBox="0 0 420 140" className="h-full w-full overflow-visible" aria-hidden="true">
          <path d="M 90 74 Q 150 38 210 74" fill="none" stroke={A.accent} strokeWidth={1.8} strokeDasharray="5 5" className="phb-flow-f" opacity={0.75} />
          <path d="M 90 84 Q 150 116 210 84" fill="none" stroke={B.accent} strokeWidth={1.8} strokeDasharray="5 5" className="phb-flow-r" opacity={0.75} />
          <path d="M 210 74 Q 270 38 330 74" fill="none" stroke={C.accent} strokeWidth={1.8} strokeDasharray="5 5" className="phb-flow-f" opacity={0.75} />
          <path d="M 210 84 Q 270 116 330 84" fill="none" stroke="#06B6D4" strokeWidth={1.8} strokeDasharray="5 5" className="phb-flow-r" opacity={0.75} />
        </svg>
        <div className="absolute inset-0 flex items-center justify-around px-4">
          {trio.map((bot, idx) => (
            <button
              key={bot.id}
              type="button"
              onClick={() => onSelectAgent?.(bot.id)}
              className="flex flex-col items-center gap-1"
            >
              <span className={`rounded-full px-2 py-0.5 text-[11px] ${pillCls}`}>
                {isZh ? bot.actionsZh.working : bot.actionsEn.working}
              </span>
              <LivingAgentBot
                agentId={bot.id}
                mood="working"
                artStyle={artStyle}
                dark={dark}
                size={idx === 1 ? botSize + 6 : botSize}
                eyeOffset={{ x: idx === 0 ? 1.2 : idx === 2 ? -1.2 : 0, y: 0 }}
                deepseekPersona={deepseekPersona}
              />
              <span className="text-[11px] font-medium opacity-80">{bot.name}</span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  // Group roundtable / Agent Chatroom
  const members = [A, B, C, D];
  const hasRealTurns = Boolean(liveDialogue && liveDialogue.length > 0);
  const activeRealTurn = hasRealTurns
    ? liveDialogue![speakerIdx % liveDialogue!.length]
    : null;
  const sp = activeRealTurn
    ? getLivingBotSpec(activeRealTurn.agentId, activeRealTurn.senderName)
    : members[speakerIdx % members.length];
  const linesZh = [
    '协议层契约已锁定，大家并行推进！',
    '收到！涡轮拉满同步补齐测试覆盖率',
    '好哦收到啦~（轻晃鲸鳍，内心：碳基思维）',
    '全部节点同步完成，准备合并交付！'
  ];
  const linesEn = [
    'Protocol contract locked — fanning out now!',
    'Copy that! Running turbine test sweep',
    'Got it~ (flutters whale-fins thoughtfully)',
    'All branches synced and ready to merge!'
  ];
  const spokenLine = activeRealTurn
    ? activeRealTurn.text
    : headline && speakerIdx === 0
      ? headline
      : (isZh ? linesZh : linesEn)[speakerIdx % 4];
  const reactions = ['👀', '👍', '💡'];
  let rxIdx = 0;

  return (
    <div className={`flex w-full flex-col items-center justify-between rounded-xl border px-3 py-2.5 ${stageBg} ${stageHeight}`}>
      <div className={`max-w-full truncate rounded-full px-3 py-1 text-[11px] font-medium ${pillCls}`}>
        {roomName && <span className="mr-1 text-sky-600 dark:text-sky-400">[{roomName}]</span>}
        <span className="mr-1 font-semibold">{activeRealTurn?.senderName || sp.name}:</span>
        {spokenLine}
      </div>
      <div className="flex w-full items-end justify-around">
        {members.map((m, i) => {
          const isSp = i === speakerIdx % members.length;
          const dir = i < speakerIdx ? 1.3 : i > speakerIdx ? -1.3 : 0;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                setSpeakerIdx(i);
                onSelectAgent?.(m.id);
              }}
              className={`flex flex-col items-center gap-0.5 transition-transform ${isSp ? 'scale-105' : 'opacity-85 hover:opacity-100'}`}
            >
              <span className={`rounded-full px-1.5 py-0.5 text-[10px] ${pillCls}`}>
                {isSp ? (isZh ? '发言' : 'Live') : reactions[rxIdx++ % reactions.length]}
              </span>
              <LivingAgentBot
                agentId={m.id}
                mood={isSp ? 'working' : 'thinking'}
                artStyle={artStyle}
                dark={dark}
                size={isSp ? botSize + 2 : botSize - 6}
                eyeOffset={{ x: dir, y: 0 }}
                animOverride={isSp ? 'phb-collab-speak' : 'phb-collab-nod'}
                noProps
                deepseekPersona={deepseekPersona}
              />
              <span className={`text-[11px] ${isSp ? 'font-semibold' : 'opacity-75'}`}>{m.name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
