import type { MiniHudArtStyle, MiniHudCollabMode, MiniHudDeepSeekPersona } from '@phasor/protocol';
import { useEffect, useId, useMemo, useState } from 'react';
import { LivingAgentBot } from './LivingAgentBot';
import { getLivingBotSpec, type MiniHudCollabDialogueTurn } from './living-bot-meta';

export interface MultiAgentCollabTheaterProps {
  mode: Exclude<MiniHudCollabMode, 'none'>;
  agentIds: string[];
  artStyle: MiniHudArtStyle;
  dark?: boolean;
  alabaster?: boolean;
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
  alabaster = true,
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
    const fallback = ['claude', 'codex', 'antigravity', 'qwen'];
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

  const silkAccent = dark ? '#38BDF8' : alabaster ? '#9A5B25' : '#0EA5E9';
  const guideStroke = dark
    ? 'rgba(255,255,255,0.12)'
    : alabaster
      ? 'rgba(44,34,24,0.12)'
      : 'rgba(15,23,42,0.11)';

  const stageBg = dark
    ? 'bg-[#10131C] text-slate-100 border-white/12'
    : alabaster
      ? 'bg-[#F6F4EF] text-[#1F1D1A] border-[#E5DEC9]/90'
      : 'bg-[#F5F7FA] text-slate-900 border-slate-200/85';

  const pillCls = dark
    ? 'bg-[#181D2B]/95 border border-white/14 text-slate-100 shadow-[0_2px_8px_rgba(0,0,0,0.3)]'
    : alabaster
      ? 'bg-[#FFFDF9]/96 border border-[#E5DEC9]/95 text-[#3F3A33] shadow-[0_2px_8px_rgba(44,34,24,0.05)]'
      : 'bg-white/96 border border-slate-200/90 text-slate-700 shadow-[0_1px_3px_rgba(15,23,42,0.05)]';

  const botSize = compact ? 36 : 48;
  const stageHeight = compact ? 'h-[144px]' : 'h-[196px]';

  const [A, B, C, D] = cast;

  // 1. Relay (@Agent Inline Delegation) & 2. Handoff (Context Baton Seal) — Porcelain Silk Filament
  if (mode === 'relay' || mode === 'handoff') {
    const isHandoff = mode === 'handoff';
    const filamentMid = isHandoff ? '#2E6F5E' : silkAccent;
    return (
      <div
        className={`relative w-full overflow-hidden rounded-xl border ${stageBg} ${stageHeight}`}
      >
        <svg viewBox="0 0 460 190" className="h-full w-full overflow-visible" aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-silk-arc`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor={A.accent} stopOpacity={0.14} />
              <stop offset="50%" stopColor={filamentMid} stopOpacity={0.84} />
              <stop offset="100%" stopColor={B.accent} stopOpacity={0.22} />
            </linearGradient>
            <radialGradient id={`${uid}-pearl`}>
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="46%" stopColor={filamentMid} />
              <stop offset="100%" stopColor={filamentMid} stopOpacity={0} />
            </radialGradient>
          </defs>

          {/* Subtle porcelain hairline guide */}
          <path d="M 108 104 Q 230 34 352 104" fill="none" stroke={guideStroke} strokeWidth={1.1} />

          {/* Flowing tapered silk light filament */}
          <path
            id={`${uid}-silk-path`}
            d="M 108 104 Q 230 34 352 104"
            fill="none"
            stroke={`url(#${uid}-silk-arc)`}
            strokeWidth={2.25}
            strokeLinecap="round"
            strokeDasharray="90 180"
            className="phb-silk-dash"
          />

          {/* Concentric arrival ripple ring */}
          <circle
            cx={352}
            cy={104}
            r={18}
            fill="none"
            stroke={B.accent}
            strokeWidth={1.45}
            className="phb-silk-arrival"
          />

          {/* Spline-eased luminous porcelain pearl */}
          <g>
            <circle r={9.5} fill={`url(#${uid}-pearl)`} />
            <circle r={3.2} fill="#FFFDF9" stroke={filamentMid} strokeWidth={1.25} />
            <animateMotion
              dur="2.6s"
              repeatCount="indefinite"
              keyPoints="0;1"
              keyTimes="0;1"
              calcMode="spline"
              keySplines="0.32 0 0.22 1"
            >
              <mpath href={`#${uid}-silk-path`} />
            </animateMotion>
          </g>
        </svg>

        <button
          type="button"
          onClick={() => onSelectAgent?.(A.id)}
          className="absolute top-[54%] left-[23%] flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1"
        >
          <span
            className={`max-w-[118px] truncate rounded-full px-2.5 py-0.5 text-[10.5px] font-medium ${pillCls}`}
          >
            {isHandoff ? (isZh ? '上下文封存 ✓' : 'Context Sealed ✓') : `@${B.name}`}
          </span>
          <div className="phb-silk-sender">
            <LivingAgentBot
              agentId={A.id}
              mood={isHandoff ? 'done' : 'working'}
              artStyle={artStyle}
              dark={dark}
              alabaster={alabaster}
              size={botSize}
              eyeOffset={{ x: 1.25, y: 0 }}
              noProps
              deepseekPersona={deepseekPersona}
              accentColor={A.accent}
            />
          </div>
          <span className="text-[11px] font-semibold opacity-90">{A.name}</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectAgent?.(B.id)}
          className="absolute top-[54%] left-[77%] flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1"
        >
          <span
            className={`max-w-[126px] truncate rounded-full px-2.5 py-0.5 text-[10.5px] font-medium ${pillCls}`}
          >
            {headline ||
              (isHandoff
                ? isZh
                  ? '无损接棒执行'
                  : 'Seamless Takeover'
                : isZh
                  ? '隔离沙箱协同中'
                  : 'Executing Relay')}
          </span>
          <div className="phb-silk-receiver">
            <LivingAgentBot
              agentId={B.id}
              mood="working"
              artStyle={artStyle}
              dark={dark}
              alabaster={alabaster}
              size={botSize}
              eyeOffset={{ x: -1.25, y: 0 }}
              noProps
              deepseekPersona={deepseekPersona}
              accentColor={B.accent}
            />
          </div>
          <span className="text-[11px] font-semibold opacity-90">{B.name}</span>
        </button>
      </div>
    );
  }

  // 3. Parallel Fan-Out Collaboration (Clean S-Curve Silk Filaments without overlapping dashed wires)
  if (mode === 'collab') {
    const fanSize = compact ? 31 : 42;
    return (
      <div
        className={`relative w-full overflow-hidden rounded-xl border ${stageBg} ${stageHeight}`}
      >
        <svg viewBox="0 0 460 190" className="h-full w-full overflow-visible" aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-fan-g1`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor={A.accent} stopOpacity={0.18} />
              <stop offset="52%" stopColor={silkAccent} stopOpacity={0.85} />
              <stop offset="100%" stopColor={B.accent} stopOpacity={0.28} />
            </linearGradient>
            <linearGradient id={`${uid}-fan-g2`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor={A.accent} stopOpacity={0.18} />
              <stop offset="52%" stopColor={silkAccent} stopOpacity={0.85} />
              <stop offset="100%" stopColor={C.accent} stopOpacity={0.28} />
            </linearGradient>
          </defs>

          {/* Clean dual S-curve base hairlines */}
          <path
            d="M 104 98 C 192 98, 238 48, 348 48"
            fill="none"
            stroke={guideStroke}
            strokeWidth={1}
          />
          <path
            d="M 104 98 C 192 98, 238 148, 348 148"
            fill="none"
            stroke={guideStroke}
            strokeWidth={1}
          />

          {/* Flowing silk filaments */}
          <path
            id={`${uid}-fan-1`}
            d="M 104 98 C 192 98, 238 48, 348 48"
            fill="none"
            stroke={`url(#${uid}-fan-g1)`}
            strokeWidth={1.9}
            strokeLinecap="round"
            strokeDasharray="90 180"
            className="phb-silk-dash"
          />
          <path
            id={`${uid}-fan-2`}
            d="M 104 98 C 192 98, 238 148, 348 148"
            fill="none"
            stroke={`url(#${uid}-fan-g2)`}
            strokeWidth={1.9}
            strokeLinecap="round"
            strokeDasharray="90 180"
            className="phb-silk-dash"
          />

          {/* Arrival ripples on parallel workers */}
          <circle
            cx={348}
            cy={48}
            r={14}
            fill="none"
            stroke={B.accent}
            strokeWidth={1.3}
            className="phb-silk-arrival"
          />
          <circle
            cx={348}
            cy={148}
            r={14}
            fill="none"
            stroke={C.accent}
            strokeWidth={1.3}
            className="phb-silk-arrival"
          />

          {/* Staggered spline-eased pearls */}
          <g>
            <circle r={5.5} fill={silkAccent} opacity={0.28} />
            <circle r={2.8} fill="#FFFDF9" stroke={silkAccent} strokeWidth={1.15} />
            <animateMotion
              dur="2.3s"
              repeatCount="indefinite"
              keyPoints="0;1"
              keyTimes="0;1"
              calcMode="spline"
              keySplines="0.4 0 0.2 1"
            >
              <mpath href={`#${uid}-fan-1`} />
            </animateMotion>
          </g>
          <g>
            <circle r={5.5} fill={C.accent} opacity={0.28} />
            <circle r={2.8} fill="#FFFDF9" stroke={C.accent} strokeWidth={1.15} />
            <animateMotion
              dur="2.3s"
              begin="0.48s"
              repeatCount="indefinite"
              keyPoints="0;1"
              keyTimes="0;1"
              calcMode="spline"
              keySplines="0.4 0 0.2 1"
            >
              <mpath href={`#${uid}-fan-2`} />
            </animateMotion>
          </g>
        </svg>

        {/* Coordinator Node */}
        <button
          type="button"
          onClick={() => onSelectAgent?.(A.id)}
          className="absolute top-[52%] left-[21%] flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-0.5"
        >
          <span className={`rounded-full px-2 py-0.2 text-[10px] font-medium ${pillCls}`}>
            {isZh ? '主控编排' : 'Coordinator'}
          </span>
          <div className="phb-silk-sender">
            <LivingAgentBot
              agentId={A.id}
              mood="working"
              artStyle={artStyle}
              dark={dark}
              alabaster={alabaster}
              size={fanSize + 3}
              eyeOffset={{ x: 1.2, y: 0 }}
              noProps
              deepseekPersona={deepseekPersona}
              accentColor={A.accent}
            />
          </div>
          <span className="text-[10.5px] font-semibold opacity-90">{A.name}</span>
        </button>

        {/* Parallel Worker #1 */}
        <button
          type="button"
          onClick={() => onSelectAgent?.(B.id)}
          className="absolute top-[26%] left-[76%] flex -translate-x-1/2 -translate-y-1/2 items-center gap-1.5"
        >
          <div className="phb-silk-receiver">
            <LivingAgentBot
              agentId={B.id}
              mood="working"
              artStyle={artStyle}
              dark={dark}
              alabaster={alabaster}
              size={fanSize}
              eyeOffset={{ x: -1.1, y: 0.3 }}
              noProps
              deepseekPersona={deepseekPersona}
              accentColor={B.accent}
            />
          </div>
          <div className="text-left">
            <div className="text-[10.5px] font-semibold leading-tight">{B.name}</div>
            <div className="text-[9.5px] opacity-65">Worktree #1</div>
          </div>
        </button>

        {/* Parallel Worker #2 */}
        <button
          type="button"
          onClick={() => onSelectAgent?.(C.id)}
          className="absolute top-[76%] left-[76%] flex -translate-x-1/2 -translate-y-1/2 items-center gap-1.5"
        >
          <div className="phb-silk-receiver">
            <LivingAgentBot
              agentId={C.id}
              mood="working"
              artStyle={artStyle}
              dark={dark}
              alabaster={alabaster}
              size={fanSize}
              eyeOffset={{ x: -1.1, y: -0.3 }}
              noProps
              deepseekPersona={deepseekPersona}
              accentColor={C.accent}
            />
          </div>
          <div className="text-left">
            <div className="text-[10.5px] font-semibold leading-tight">{C.name}</div>
            <div className="text-[9.5px] opacity-65">Worktree #2</div>
          </div>
        </button>
      </div>
    );
  }

  // 4. Group Roundtable / Agent Chatroom — 3-Bar Vector Soundwave Equalizer & Spotlight Underline
  const members = [A, B, C, D];
  const hasRealTurns = Boolean(liveDialogue && liveDialogue.length > 0);
  const activeRealTurn = hasRealTurns ? liveDialogue![speakerIdx % liveDialogue!.length] : null;
  const sp = activeRealTurn
    ? getLivingBotSpec(activeRealTurn.agentId, activeRealTurn.senderName)
    : members[speakerIdx % members.length];

  const linesZh = [
    '协议契约已对齐，准备并行派发子任务',
    '单测与类型检查全部绿灯通过',
    'UI 宣瓷暖雾色阶与边界校验完毕',
    '上下文摘要已归档，随时可合入主干'
  ];
  const linesEn = [
    'Protocol contract aligned — dispatching parallel tasks',
    'Unit tests and typechecks all green',
    'Warm Alabaster surface tokens verified',
    'Context summary archived and ready to merge'
  ];
  const spokenLine = activeRealTurn
    ? activeRealTurn.text
    : headline && speakerIdx === 0
      ? headline
      : (isZh ? linesZh : linesEn)[speakerIdx % 4];

  const activeMemberIndex = activeRealTurn
    ? Math.max(
        0,
        members.findIndex((m) => m.id === activeRealTurn.agentId)
      )
    : speakerIdx % members.length;

  return (
    <div
      className={`flex w-full flex-col items-center justify-between rounded-xl border px-3 py-2.5 ${stageBg} ${stageHeight}`}
    >
      <div
        className={`flex max-w-full items-center gap-1.5 truncate rounded-full px-3 py-1 text-[11px] ${pillCls}`}
      >
        <span
          className="inline-block h-2 w-2 shrink-0 rounded-full"
          style={{ backgroundColor: sp.accent }}
        />
        {roomName && (
          <span className="shrink-0 font-medium" style={{ color: silkAccent }}>
            [{roomName}]
          </span>
        )}
        <span className="shrink-0 font-semibold">{activeRealTurn?.senderName || sp.name}:</span>
        <span className="truncate opacity-85">{spokenLine}</span>
      </div>

      <div className="flex w-full items-end justify-around pb-0.5">
        {members.map((m, i) => {
          const isSp = i === activeMemberIndex;
          const dir = i < activeMemberIndex ? 1.25 : i > activeMemberIndex ? -1.25 : 0;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                setSpeakerIdx(i);
                onSelectAgent?.(m.id);
              }}
              className={`flex flex-col items-center gap-0.5 transition-all duration-300 ${
                isSp ? '-translate-y-1' : 'opacity-78 hover:opacity-100'
              }`}
            >
              {/* 3-Bar Vector Soundwave Equalizer (replaces tacky emojis) */}
              <div className="flex h-3.5 items-end justify-center gap-0.5">
                {isSp ? (
                  <>
                    <span
                      className="phb-eq-1 inline-block h-3 w-[3px] rounded-full"
                      style={{ backgroundColor: m.accent }}
                    />
                    <span
                      className="phb-eq-2 inline-block h-3.5 w-[3px] rounded-full"
                      style={{ backgroundColor: m.accent }}
                    />
                    <span
                      className="phb-eq-3 inline-block h-2.5 w-[3px] rounded-full"
                      style={{ backgroundColor: m.accent }}
                    />
                  </>
                ) : (
                  <span
                    className="mb-0.5 inline-block h-1 w-1 rounded-full opacity-35"
                    style={{ backgroundColor: m.accent }}
                  />
                )}
              </div>

              <LivingAgentBot
                agentId={m.id}
                mood={isSp ? 'working' : 'thinking'}
                artStyle={artStyle}
                dark={dark}
                alabaster={alabaster}
                size={isSp ? botSize : botSize - 6}
                eyeOffset={{ x: dir, y: 0 }}
                noProps
                deepseekPersona={deepseekPersona}
                accentColor={m.accent}
              />

              <span className={`text-[10.5px] ${isSp ? 'font-semibold' : 'opacity-75'}`}>
                {m.name}
              </span>
              <span
                className="h-[2px] w-5 rounded-full transition-all duration-300"
                style={{ backgroundColor: isSp ? m.accent : 'transparent' }}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}
