import type { MiniHudArtStyle, MiniHudBotMood, MiniHudDeepSeekPersona } from '@phasor/protocol';
import { memo, type ReactNode, type RefObject, useEffect, useId, useMemo, useState } from 'react';
import { AgentBrandIcon } from '../AgentBrandIcon';
import './living-bot-keyframes.css';

export interface EyeOffset {
  x: number;
  y: number;
}

export interface LivingAgentBotProps {
  agentId: string;
  mood: MiniHudBotMood;
  artStyle: MiniHudArtStyle;
  dark?: boolean;
  alabaster?: boolean;
  size?: number;
  eyeTracking?: boolean;
  eyeOffset?: EyeOffset | null;
  animOverride?: string;
  noProps?: boolean;
  deepseekPersona?: MiniHudDeepSeekPersona;
  customSvg?: string | null;
  accentColor?: string;
  className?: string;
}

export function useCursorEyeOffset(
  ref: RefObject<HTMLElement | null>,
  enabled: boolean,
  maxOffset = 1.35
): EyeOffset | null {
  const [offset, setOffset] = useState<EyeOffset | null>(null);

  useEffect(() => {
    if (!enabled) {
      setOffset((prev) => (prev === null ? prev : null));
      return;
    }
    let rafId = 0;
    let lastX = 0;
    let lastY = 0;
    const update = () => {
      rafId = 0;
      if (typeof document !== 'undefined' && document.hidden) return;
      const el = ref.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = lastX - cx;
      const dy = lastY - cy;
      const dist = Math.hypot(dx, dy) || 1;
      const mag = Math.min(1, dist / (dist + 95)) * maxOffset;
      const nx = Number(((dx / dist) * mag).toFixed(2));
      const ny = Number(((dy / dist) * mag * 0.8).toFixed(2));
      setOffset((prev) => {
        if (prev && Math.abs(prev.x - nx) < 0.08 && Math.abs(prev.y - ny) < 0.08) {
          return prev;
        }
        return { x: nx, y: ny };
      });
    };
    const onMove = (e: MouseEvent) => {
      if (typeof document !== 'undefined' && document.hidden) return;
      lastX = e.clientX;
      lastY = e.clientY;
      if (!rafId) {
        rafId = window.requestAnimationFrame(update);
      }
    };
    window.addEventListener('mousemove', onMove, { passive: true });
    return () => {
      window.removeEventListener('mousemove', onMove);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [ref, enabled, maxOffset]);

  return offset;
}

function buildLobePath(
  cx: number,
  cy: number,
  lobes: number,
  rBase: number,
  rAmp: number,
  phase = 0
): string {
  const pts: string[] = [];
  const total = lobes * 10;
  for (let i = 0; i < total; i++) {
    const a = (i / total) * Math.PI * 2 + phase;
    const r = rBase + rAmp * Math.cos(lobes * (a - phase));
    pts.push(`${(cx + Math.cos(a) * r).toFixed(2)},${(cy + Math.sin(a) * r).toFixed(2)}`);
  }
  return `M${pts[0]} L${pts.slice(1).join(' L')} Z`;
}

const CODEX_ROSETTE_PATH = buildLobePath(0, 0, 6, 9.8, 1.5, -Math.PI / 2);
const GEMINI_STAR_PATH = buildLobePath(16, 16, 4, 10, 2.2, -Math.PI / 2);

function CenterWrap({ cls, children }: { cls?: string; children: ReactNode }) {
  if (!cls) return <>{children}</>;
  return (
    <g transform="translate(16,16)">
      <g className={cls}>
        <g transform="translate(-16,-16)">{children}</g>
      </g>
    </g>
  );
}

interface PillEyesCfg {
  ex1: number;
  ex2: number;
  ey: number;
  ew: number;
  eh: number;
  ink: string;
}

function PillEyes({
  cfg,
  mood,
  pixel,
  offset,
  scan
}: {
  cfg: PillEyesCfg;
  mood: MiniHudBotMood;
  pixel: boolean;
  offset?: EyeOffset | null;
  scan?: boolean;
}) {
  const { ex1, ex2, ey, ew, eh, ink } = cfg;
  if (mood === 'done') {
    return (
      <g fill="none" stroke={ink} strokeWidth={1.65} strokeLinecap="round">
        <path d={`M${ex1 - 1.6} ${ey + 0.8} Q${ex1} ${ey - 1.6} ${ex1 + 1.6} ${ey + 0.8}`} />
        <path d={`M${ex2 - 1.6} ${ey + 0.8} Q${ex2} ${ey - 1.6} ${ex2 + 1.6} ${ey + 0.8}`} />
      </g>
    );
  }
  if (mood === 'sleeping') {
    return (
      <g stroke={ink} strokeWidth={1.6} strokeLinecap="round" opacity={0.85}>
        <line x1={ex1 - 1.5} y1={ey + 0.4} x2={ex1 + 1.5} y2={ey + 0.4} />
        <line x1={ex2 - 1.5} y1={ey + 0.4} x2={ex2 + 1.5} y2={ey + 0.4} />
      </g>
    );
  }
  if (mood === 'error') {
    return (
      <g stroke={ink} strokeWidth={1.55} strokeLinecap="round">
        <path
          d={`M${ex1 - 1.3} ${ey - 1.3}L${ex1 + 1.3} ${ey + 1.3}M${ex1 + 1.3} ${ey - 1.3}L${ex1 - 1.3} ${ey + 1.3}M${ex2 - 1.3} ${ey - 1.3}L${ex2 + 1.3} ${ey + 1.3}M${ex2 + 1.3} ${ey - 1.3}L${ex2 - 1.3} ${ey + 1.3}`}
        />
      </g>
    );
  }

  const h = mood === 'approval' ? eh * 1.24 : eh;
  const rx = pixel ? 0.35 : ew / 2;
  const ox = scan ? 0 : (offset?.x ?? 0);
  const oy = scan ? 0 : (offset?.y ?? (mood === 'thinking' ? -0.55 : 0));

  return (
    <g className={`${scan ? 'phb-scan ' : ''}phb-blink`}>
      <rect x={ex1 - ew / 2 + ox} y={ey - h / 2 + oy} width={ew} height={h} rx={rx} fill={ink} />
      <rect x={ex2 - ew / 2 + ox} y={ey - h / 2 + oy} width={ew} height={h} rx={rx} fill={ink} />
    </g>
  );
}

function ApprovalTag({ dark }: { dark: boolean }) {
  const strokeBg = dark ? '#11131A' : '#F3F3EF';
  return (
    <g>
      <rect
        x={23.2}
        y={1}
        width={7}
        height={10}
        rx={3.5}
        fill="#F59E0B"
        stroke={strokeBg}
        strokeWidth={1.4}
      />
      <rect x={26} y={2.9} width={1.4} height={3.5} rx={0.7} fill="#FFFFFF" />
      <circle cx={26.7} cy={8.4} r={0.85} fill="#FFFFFF" />
    </g>
  );
}

const CLAUDE_RAYS = Array.from({ length: 12 }, (_, idx) => ({
  angle: idx * 30,
  outerY: idx % 2 === 0 ? 12.2 : 15.1
}));

const CODEX_PETALS = [0, 60, 120, 180, 240, 300];

function LivingAgentBotInner({
  agentId,
  mood,
  artStyle,
  dark = false,
  alabaster = true,
  size = 34,
  eyeOffset = null,
  animOverride,
  noProps = false,
  deepseekPersona = 'whale-girl',
  customSvg = null,
  accentColor = '#9A5B25',
  className = ''
}: LivingAgentBotProps) {
  const rawId = useId();
  const uid = useMemo(() => `phb-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`, [rawId]);

  if (artStyle === 'glyph') {
    const medalFill = dark ? '#181D2B' : alabaster ? '#FFFDF9' : '#FFFFFF';
    const medalStroke = dark
      ? 'rgba(255,255,255,0.16)'
      : alabaster
        ? '#E3DAC5'
        : 'rgba(15,23,42,0.13)';
    const monoInk = dark ? '#E2E8F0' : '#1F1D1A';
    const spinCls =
      mood === 'working' ? 'phb-glyph-spin-med' : mood === 'thinking' ? 'phb-glyph-spin-slow' : '';
    const bodyAnim =
      animOverride ??
      (mood === 'working'
        ? 'phb-zg-float'
        : mood === 'thinking'
          ? 'phb-zg-tilt'
          : mood === 'approval'
            ? 'phb-ask-hop'
            : mood === 'done'
              ? 'phb-done-hop'
              : mood === 'error'
                ? 'phb-err-shake'
                : mood === 'sleeping'
                  ? 'phb-sleep-br'
                  : mood === 'playful'
                    ? 'phb-glyph-flip'
                    : '');

    const renderGlyphCore = (): ReactNode => {
      if (agentId === 'claude') {
        return (
          <g className={spinCls}>
            {CLAUDE_RAYS.map((ray) => (
              <line
                key={ray.angle}
                x1={24}
                y1={20.6}
                x2={24}
                y2={ray.outerY}
                stroke="#D97757"
                strokeWidth={2.15}
                strokeLinecap="round"
                transform={`rotate(${ray.angle} 24 24)`}
              />
            ))}
            <circle cx={24} cy={24} r={3.6} fill="#D97757" />
          </g>
        );
      }

      if (agentId === 'codex') {
        return (
          <g className={spinCls}>
            {CODEX_PETALS.map((deg) => (
              <rect
                key={deg}
                x={20.6}
                y={10.8}
                width={6.8}
                height={10.8}
                rx={3.4}
                fill="none"
                stroke="#10A37F"
                strokeWidth={2}
                transform={`rotate(${deg} 24 24)`}
              />
            ))}
            <circle cx={24} cy={24} r={3.1} fill="#10A37F" opacity={0.24} />
          </g>
        );
      }

      if (agentId === 'antigravity') {
        return (
          <>
            <defs>
              <linearGradient id={`${uid}-ag-g`} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#EA4335" />
                <stop offset="35%" stopColor="#FBBC04" />
                <stop offset="70%" stopColor="#34A853" />
                <stop offset="100%" stopColor="#4285F4" />
              </linearGradient>
            </defs>
            <path
              d="M14.2 30.8 C15.2 18.2 19.1 12.2 24 12.2 C28.9 12.2 32.8 18.2 33.8 30.8"
              fill="none"
              stroke={`url(#${uid}-ag-g)`}
              strokeWidth={3.5}
              strokeLinecap="round"
            />
            <ellipse
              cx={24}
              cy={33.4}
              rx={7}
              ry={1.7}
              fill="#4285F4"
              opacity={0.3}
              className="phb-glyph-breathe"
            />
          </>
        );
      }

      if (agentId === 'gemini') {
        return (
          <>
            <defs>
              <linearGradient id={`${uid}-gm-g`} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#4285F4" />
                <stop offset="55%" stopColor="#9B72CB" />
                <stop offset="100%" stopColor="#D96570" />
              </linearGradient>
            </defs>
            <path
              d="M24 11 Q25.2 22.8 37 24 Q25.2 25.2 24 37 Q22.8 25.2 11 24 Q22.8 22.8 24 11 Z"
              fill={`url(#${uid}-gm-g)`}
              className={
                mood === 'working' || mood === 'thinking' ? 'phb-glyph-breathe' : undefined
              }
            />
            <g transform="translate(24,24)">
              <g className={mood === 'working' ? 'phb-glyph-orbit' : undefined}>
                <circle
                  cx={mood === 'working' ? 0 : 7.2}
                  cy={mood === 'working' ? 0 : -7.2}
                  r={2.1}
                  fill="#FABC12"
                />
              </g>
            </g>
          </>
        );
      }

      if (agentId === 'dsh') {
        return (
          <>
            <path
              d="M13 25.2 C13 17.6 18.2 13.8 24.4 14.4 C29.5 15 32.8 18.7 32.8 23.9 C32.8 28.9 28.4 32 22.6 32 C16.8 32 13 29.2 13 25.2 Z"
              fill="none"
              stroke="#4D6BFE"
              strokeWidth={2.35}
            />
            <path
              d="M15.4 25.4 Q23 22.1 30.6 25.7"
              fill="none"
              stroke="#93C5FD"
              strokeWidth={1.75}
              strokeLinecap="round"
            />
            <path d="M32.4 22.5 L36.8 18.7 L35.6 24 L36.8 28 L32.4 25.1" fill="#4D6BFE" />
            <circle cx={19.4} cy={21.2} r={1.5} fill="#4D6BFE" />
          </>
        );
      }

      if (agentId === 'kimi') {
        return (
          <>
            <circle cx={22.6} cy={24.8} r={9.2} fill="none" stroke={monoInk} strokeWidth={2.35} />
            <g transform="translate(22.6,24.8)">
              <g className={mood === 'working' ? 'phb-glyph-orbit' : undefined}>
                <circle
                  cx={mood === 'working' ? 0 : 9.6}
                  cy={mood === 'working' ? 0 : -7.8}
                  r={3.1}
                  fill="#1783FF"
                />
              </g>
            </g>
          </>
        );
      }

      if (agentId === 'qwen') {
        return (
          <>
            <g className={spinCls}>
              <polygon
                points="24,11.6 35,30.2 13,30.2"
                fill="none"
                stroke="#615CED"
                strokeWidth={2.1}
                strokeLinejoin="round"
              />
              <polygon
                points="24,34.4 13,15.8 35,15.8"
                fill="none"
                stroke="#A78BFA"
                strokeWidth={1.7}
                strokeLinejoin="round"
                opacity={0.88}
              />
            </g>
            <circle cx={24} cy={23.4} r={2.9} fill="#615CED" />
          </>
        );
      }

      if (agentId === 'opencode') {
        return (
          <>
            <rect
              x={12.8}
              y={14.2}
              width={22.4}
              height={19.6}
              rx={4.2}
              fill="none"
              stroke={monoInk}
              strokeWidth={2.15}
            />
            <path
              d="M17.6 21.4 L21.4 24.5 L17.6 27.6"
              fill="none"
              stroke={monoInk}
              strokeWidth={2.05}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <line
              x1={23.8}
              y1={27.6}
              x2={29.2}
              y2={27.6}
              stroke="#22C55E"
              strokeWidth={2.2}
              strokeLinecap="round"
              className="phb-glyph-breathe"
            />
          </>
        );
      }

      if (agentId === 'codebuddy' || agentId === 'workbuddy') {
        const primary = agentId === 'workbuddy' ? '#0EC8A9' : '#6C4DFF';
        const secondary = agentId === 'workbuddy' ? '#6EE7B7' : '#22D3EE';
        return (
          <>
            <path
              d="M14.5 20.2 L16.2 13 L20.6 16.8 H27.4 L31.8 13 L33.5 20.2 V26.4 C33.5 30.5 29.5 33.4 24 33.4 C18.5 33.4 14.5 30.5 14.5 26.4 Z"
              fill="none"
              stroke={primary}
              strokeWidth={2.15}
              strokeLinejoin="round"
            />
            <circle cx={20.4} cy={23.8} r={1.65} fill={primary} />
            <circle cx={27.6} cy={23.8} r={1.65} fill={secondary} />
          </>
        );
      }

      if (agentId === 'grok') {
        return (
          <>
            <circle cx={24} cy={24} r={7.4} fill={monoInk} />
            <ellipse
              cx={24}
              cy={24}
              rx={14.2}
              ry={4.4}
              fill="none"
              stroke="#A1A1AA"
              strokeWidth={2}
              transform="rotate(-26 24 24)"
            />
          </>
        );
      }

      if (agentId === 'pi' || agentId === 'omp') {
        const isOmp = agentId === 'omp';
        const piStroke = isOmp ? '#9362F4' : monoInk;
        const ringStroke = isOmp ? '#00DBE4' : '#9A5B25';
        return (
          <>
            <path
              d="M15.2 17 H32.8 M19.8 17 V31.6 M28.2 17 V28.8 C28.2 31 29.8 32 31.6 31.4"
              fill="none"
              stroke={piStroke}
              strokeWidth={2.45}
              strokeLinecap="round"
            />
            <circle
              cx={24}
              cy={24}
              r={12.8}
              fill="none"
              stroke={ringStroke}
              strokeWidth={1.3}
              strokeDasharray="6 5"
              className={spinCls}
            />
          </>
        );
      }

      // Custom ACP geometric phasor prism emblem
      return (
        <>
          <g className={spinCls}>
            <rect
              x={15.5}
              y={15.5}
              width={17}
              height={17}
              rx={3.5}
              fill="none"
              stroke={accentColor}
              strokeWidth={2}
              transform="rotate(45 24 24)"
            />
          </g>
          <circle cx={24} cy={24} r={3.6} fill={accentColor} />
        </>
      );
    };

    const eyeShiftX = (eyeOffset?.x ?? 0) * 0.7;
    const eyeShiftY = (eyeOffset?.y ?? 0) * 0.7;
    const auraColor = agentId === 'grok' || agentId === 'opencode' ? monoInk : accentColor;

    return (
      <span
        className={`relative inline-flex shrink-0 items-center justify-center ${className}`}
        style={{ width: size, height: size }}
      >
        <svg
          viewBox="0 0 48 48"
          width={size}
          height={size}
          className="overflow-visible"
          aria-hidden="true"
        >
          <circle
            cx={24}
            cy={24}
            r={19.4}
            fill={medalFill}
            stroke={medalStroke}
            strokeWidth={1.25}
          />
          {!noProps && mood === 'working' && (
            <circle
              cx={24}
              cy={24}
              r={18.8}
              fill="none"
              stroke={auraColor}
              strokeWidth={1.35}
              opacity={0.34}
              className="phb-ring-pulse"
            />
          )}
          {!noProps && mood === 'approval' && (
            <>
              <circle
                cx={24}
                cy={24}
                r={18.8}
                fill="none"
                stroke="#D97706"
                strokeWidth={1.6}
                opacity={0.55}
                className="phb-ring-pulse"
              />
              <circle
                cx={37.5}
                cy={10.5}
                r={4.4}
                fill="#D97706"
                stroke={medalFill}
                strokeWidth={1.5}
              />
            </>
          )}
          {!noProps && mood === 'done' && (
            <>
              <circle
                cx={37.5}
                cy={10.5}
                r={4.4}
                fill="#2E6F5E"
                stroke={medalFill}
                strokeWidth={1.5}
              />
              <path
                d="M35.7 10.5 l1.3 1.3 l2.4 -2.4"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth={1.35}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </>
          )}
          {!noProps && mood === 'error' && (
            <circle
              cx={37.5}
              cy={10.5}
              r={4.4}
              fill="#B42318"
              stroke={medalFill}
              strokeWidth={1.5}
            />
          )}
          <g
            transform={
              eyeShiftX || eyeShiftY
                ? `translate(${eyeShiftX.toFixed(2)},${eyeShiftY.toFixed(2)})`
                : undefined
            }
            opacity={mood === 'sleeping' ? 0.68 : 1}
          >
            <g className={`phb-svg-origin ${bodyAnim}`}>{renderGlyphCore()}</g>
          </g>
        </svg>
      </span>
    );
  }

  const showLogoOnly = mood === 'idle' || artStyle === 'logo-only';
  const pixel = artStyle === 'pixel';
  const darkBody = dark ? '#27272D' : '#18181B';
  const darkRim = dark ? 'rgba(255,255,255,0.22)' : 'none';
  const lightEye = '#F8FAFC';
  const darkEye = '#16161A';

  if (showLogoOnly) {
    const logoSize = Math.max(14, Math.round(size * 0.78));
    return (
      <span
        className={`relative inline-flex shrink-0 items-center justify-center transition-transform duration-200 ${className}`}
        style={{ width: size, height: size }}
      >
        <AgentBrandIcon
          agentId={agentId}
          size={logoSize}
          customSvg={customSvg}
          className={
            dark &&
            (agentId === 'grok' || agentId === 'pi' || agentId === 'opencode' || agentId === 'kimi')
              ? 'brightness-0 invert'
              : ''
          }
        />
        {mood === 'approval' && !noProps && (
          <span className="absolute -top-0.5 -right-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-amber-500 text-[9px] font-bold text-white shadow-xs">
            !
          </span>
        )}
      </span>
    );
  }

  const renderBrandSvgContent = (): ReactNode => {
    const ask = !noProps && mood === 'approval' ? <ApprovalTag dark={dark} /> : null;

    if (agentId === 'codex') {
      const spinCls =
        mood === 'working'
          ? 'phb-c-spin'
          : mood === 'playful'
            ? 'phb-c-spin-fast'
            : mood === 'thinking'
              ? 'phb-c-bloom'
              : mood === 'error'
                ? 'phb-c-jam'
                : mood === 'done'
                  ? 'phb-c-spin-slow'
                  : '';
      const wrapCls =
        animOverride ??
        (mood === 'playful'
          ? 'phb-c-heli'
          : mood === 'approval'
            ? 'phb-c-pulse'
            : mood === 'sleeping'
              ? 'phb-sleep-br'
              : mood === 'done'
                ? 'phb-done-hop'
                : 'phb-zg-float');
      return (
        <>
          {!noProps && mood === 'working' && (
            <g transform="translate(16,16)">
              <g className="phb-c-spin-slow">
                <circle cx={13} cy={0} r={1.4} fill="#34D399" />
                <circle cx={-13} cy={0} r={1.4} fill="#34D399" />
                <circle cx={0} cy={-13} r={1.2} fill="#6EE7B7" />
              </g>
            </g>
          )}
          {!noProps && mood === 'approval' && (
            <circle
              className="phb-ring-pulse"
              cx={16}
              cy={16}
              r={11}
              fill="none"
              stroke="#F59E0B"
              strokeWidth={1.6}
            />
          )}
          {!noProps && mood === 'done' && (
            <g fill="#34D399">
              <circle className="phb-rise-a" cx={6} cy={7} r={1.5} />
              <circle className="phb-rise-b" cx={26} cy={7} r={1.5} />
              <circle className="phb-rise-a" cx={16} cy={3} r={1.4} fill="#FBBF24" />
            </g>
          )}
          {!noProps && mood === 'error' && (
            <path
              className="phb-rise-a"
              d="M24 9l3-3m0 3l-3-3"
              stroke="#F59E0B"
              strokeWidth={1.6}
              strokeLinecap="round"
            />
          )}
          {!noProps && mood === 'playful' && (
            <ellipse cx={16} cy={28.5} rx={5.5} ry={1.2} fill="#10A37F" opacity={0.28} />
          )}
          <CenterWrap cls={wrapCls}>
            <g transform="translate(16,16)">
              <g className={spinCls}>
                {pixel ? (
                  <g shapeRendering="crispEdges" fill="#10A37F">
                    <rect x={-5} y={-10} width={10} height={3} />
                    <rect x={-9} y={-7} width={18} height={14} />
                    <rect x={-11} y={-4} width={2} height={8} />
                    <rect x={9} y={-4} width={2} height={8} />
                    <rect x={-5} y={7} width={10} height={3} />
                  </g>
                ) : (
                  <path d={CODEX_ROSETTE_PATH} fill="#10A37F" />
                )}
              </g>
            </g>
            <PillEyes
              cfg={{ ex1: 13.4, ex2: 18.6, ey: 16, ew: 2.1, eh: 4.3, ink: darkEye }}
              mood={mood}
              pixel={pixel}
              offset={eyeOffset}
            />
          </CenterWrap>
          {ask}
        </>
      );
    }

    if (agentId === 'claude') {
      const rx = pixel ? 0 : 2.6;
      const wrapCls =
        animOverride ??
        (mood === 'working' || mood === 'playful'
          ? 'phb-crab-run'
          : mood === 'approval'
            ? 'phb-ask-hop'
            : mood === 'done'
              ? 'phb-done-hop'
              : mood === 'error'
                ? 'phb-crab-err'
                : mood === 'sleeping'
                  ? 'phb-sleep-br'
                  : '');
      const lA = mood === 'working' || mood === 'playful' || mood === 'error' ? 'phb-leg-a' : '';
      const lB = mood === 'working' || mood === 'playful' || mood === 'error' ? 'phb-leg-b' : '';
      const cL =
        mood === 'working' || mood === 'approval' || mood === 'done' || mood === 'playful'
          ? 'phb-claw-l'
          : mood === 'thinking'
            ? 'phb-claw-chin'
            : '';
      const cR =
        mood === 'working' || mood === 'approval' || mood === 'done' || mood === 'playful'
          ? 'phb-claw-r'
          : '';
      const legsTransform = mood === 'sleeping' ? 'translate(0,-1.5) scale(1,0.7)' : undefined;
      return (
        <>
          {!noProps && mood === 'working' && (
            <>
              <circle className="phb-rise-a" cx={4} cy={9} r={1.2} fill="#FBBF24" />
              <circle className="phb-rise-b" cx={28} cy={9} r={1.2} fill="#FB923C" />
            </>
          )}
          {!noProps && mood === 'done' && (
            <>
              <circle className="phb-rise-a" cx={7} cy={5} r={1.4} fill="#F59E0B" />
              <circle className="phb-rise-b" cx={25} cy={5} r={1.4} fill="#10B981" />
            </>
          )}
          {!noProps && mood === 'thinking' && (
            <text className="phb-rise-a" x={24} y={8} fontSize={7} fontWeight={700} fill="#DA7758">
              ?
            </text>
          )}
          <CenterWrap cls={wrapCls}>
            <g fill="#DA7758" shapeRendering={pixel ? 'crispEdges' : undefined}>
              <g transform="translate(6.6,14.8)">
                <g className={cL}>
                  <rect
                    x={mood === 'sleeping' ? -2 : -3.8}
                    y={-2.4}
                    width={3.8}
                    height={4.8}
                    rx={pixel ? 0 : 1.4}
                  />
                </g>
              </g>
              <g transform="translate(25.4,14.8)">
                <g className={cR}>
                  <rect
                    x={mood === 'sleeping' ? -1.8 : 0}
                    y={-2.4}
                    width={3.8}
                    height={4.8}
                    rx={pixel ? 0 : 1.4}
                  />
                </g>
              </g>
              <rect x={6} y={8} width={20} height={13.5} rx={rx} />
              <g transform={legsTransform}>
                <rect className={lA} x={7.8} y={21} width={2.8} height={4.6} rx={pixel ? 0 : 1.1} />
                <rect
                  className={lB}
                  x={11.8}
                  y={21}
                  width={2.8}
                  height={4.6}
                  rx={pixel ? 0 : 1.1}
                />
                <rect
                  className={lA}
                  x={17.4}
                  y={21}
                  width={2.8}
                  height={4.6}
                  rx={pixel ? 0 : 1.1}
                />
                <rect
                  className={lB}
                  x={21.4}
                  y={21}
                  width={2.8}
                  height={4.6}
                  rx={pixel ? 0 : 1.1}
                />
              </g>
              <PillEyes
                cfg={{ ex1: 11.4, ex2: 20.6, ey: 13.8, ew: 2.3, eh: 4.1, ink: darkEye }}
                mood={mood}
                pixel={pixel}
                offset={eyeOffset}
              />
            </g>
          </CenterWrap>
          {ask}
        </>
      );
    }

    if (agentId === 'dsh') {
      if (deepseekPersona === 'whale') {
        // Optional classic DeepSeek Blue Whale persona
        const wrapCls =
          animOverride ??
          (mood === 'working'
            ? 'phb-wh-swim'
            : mood === 'approval'
              ? 'phb-ask-hop'
              : mood === 'playful'
                ? 'phb-wh-roll'
                : mood === 'done'
                  ? 'phb-done-hop'
                  : mood === 'error'
                    ? 'phb-err-shake'
                    : mood === 'sleeping'
                      ? 'phb-sleep-br'
                      : 'phb-zg-float');
        const wag =
          mood === 'working' || mood === 'approval' || mood === 'done' || mood === 'playful'
            ? 'phb-tail-wag'
            : '';
        return (
          <>
            <CenterWrap cls={wrapCls}>
              {pixel ? (
                <g shapeRendering="crispEdges">
                  <rect x={5} y={10} width={17} height={12} fill="#4D6BFE" />
                  <rect x={8} y={8} width={11} height={2} fill="#4D6BFE" />
                  <rect x={8} y={19} width={12} height={3} fill="#DCE6FF" />
                  <g transform="translate(22,16)">
                    <g className={wag}>
                      <rect x={0} y={-2} width={3} height={4} fill="#4D6BFE" />
                      <rect x={3} y={-5} width={3} height={3} fill="#4D6BFE" />
                      <rect x={3} y={1} width={3} height={3} fill="#4D6BFE" />
                    </g>
                  </g>
                </g>
              ) : (
                <>
                  <defs>
                    <clipPath id={`${uid}-wh`}>
                      <path d="M4.5 17.6 C4.5 10.6 9.8 8.2 15.5 8.8 C20 9.2 22.8 12.2 23 16.8 C23 21.8 19 24.4 13.6 24.4 C7.8 24.4 4.5 21.6 4.5 17.6 Z" />
                    </clipPath>
                  </defs>
                  <g transform="translate(22,17)">
                    <g className={wag}>
                      <path
                        d="M-0.5 -0.5 C2.2 -1.4 4.2 -4 5.6 -5.8 C6.2 -3.5 5.2 -1.2 3.5 -0.2 C5.2 0.6 6.4 2.6 5.4 4.2 C3.6 3 1.6 1.8 -0.5 1.2 Z"
                        fill="#4D6BFE"
                      />
                    </g>
                  </g>
                  <path
                    d="M4.5 17.6 C4.5 10.6 9.8 8.2 15.5 8.8 C20 9.2 22.8 12.2 23 16.8 C23 21.8 19 24.4 13.6 24.4 C7.8 24.4 4.5 21.6 4.5 17.6 Z"
                    fill="#4D6BFE"
                  />
                  <ellipse
                    cx={13.2}
                    cy={24}
                    rx={9.2}
                    ry={4.5}
                    fill="#DCE6FF"
                    clipPath={`url(#${uid}-wh)`}
                  />
                  <ellipse
                    cx={14.5}
                    cy={21}
                    rx={3.2}
                    ry={1.5}
                    transform="rotate(-18 14.5 21)"
                    fill="#3854E8"
                  />
                </>
              )}
              <PillEyes
                cfg={{
                  ex1: pixel ? 10.2 : 9.8,
                  ex2: pixel ? 15.8 : 15.2,
                  ey: 14.7,
                  ew: 2,
                  eh: 4,
                  ink: darkEye
                }}
                mood={mood}
                pixel={pixel}
                offset={eyeOffset}
              />
            </CenterWrap>
            {!noProps && mood === 'thinking' && (
              <g fill="#38BDF8">
                <circle className="phb-rise-a" cx={12.5} cy={6.2} r={1.45} />
                <circle className="phb-rise-b" cx={16.2} cy={4.8} r={1.2} />
              </g>
            )}
            {!noProps && mood === 'sleeping' && (
              <circle
                className="phb-bub-inf"
                cx={5.2}
                cy={13.5}
                r={2.6}
                fill="#38BDF8"
                opacity={0.45}
                stroke="#38BDF8"
                strokeWidth={0.9}
              />
            )}
            {ask}
          </>
        );
      }

      // Default DeepSeek Blue-Haired Lace-Headband Whale-Girl persona
      const wrapCls =
        animOverride ??
        (mood === 'working'
          ? 'phb-dsh-work'
          : mood === 'thinking'
            ? 'phb-dsh-think'
            : mood === 'approval'
              ? 'phb-ask-hop'
              : mood === 'done'
                ? 'phb-done-hop'
                : mood === 'error'
                  ? 'phb-err-shake'
                  : mood === 'sleeping'
                    ? 'phb-sleep-br'
                    : 'phb-dsh-play');
      const finL =
        mood === 'error'
          ? 'phb-fin-dl'
          : mood === 'approval'
            ? 'phb-fin-ul'
            : mood === 'working' || mood === 'playful' || mood === 'done'
              ? 'phb-fin-l'
              : '';
      const finR =
        mood === 'error'
          ? 'phb-fin-dr'
          : mood === 'approval'
            ? 'phb-fin-ur'
            : mood === 'working' || mood === 'playful' || mood === 'done'
              ? 'phb-fin-r'
              : '';
      const ahoCls =
        mood === 'working' || mood === 'thinking' || mood === 'playful' || mood === 'done'
          ? 'phb-aho-wag'
          : '';
      const tailCls =
        mood === 'working' || mood === 'playful' || mood === 'done' || mood === 'approval'
          ? 'phb-tail-wag'
          : '';
      const huggingPlushie = !noProps && (mood === 'done' || mood === 'sleeping');
      const ox = eyeOffset?.x ?? 0;
      const oy = eyeOffset?.y ?? 0;

      const plushieEl = huggingPlushie ? (
        <g transform="translate(0, 0.6)">
          <ellipse
            cx={14.2}
            cy={24.2}
            rx={7.6}
            ry={4.6}
            fill="#4669C9"
            stroke="#1E2D5A"
            strokeWidth={0.65}
          />
          <path
            d="M7.2 25.4 Q14.2 22.8 21.2 25.4 C20 27.6 17.4 28.6 14.2 28.6 C11 28.6 8.4 27.6 7.2 25.4 Z"
            fill="#E8F0FF"
          />
          <line x1={11.2} y1={24.8} x2={11.2} y2={28.1} stroke="#B6CBEF" strokeWidth={0.5} />
          <line x1={14.2} y1={24.4} x2={14.2} y2={28.4} stroke="#B6CBEF" strokeWidth={0.5} />
          <line x1={17.2} y1={24.8} x2={17.2} y2={28.1} stroke="#B6CBEF" strokeWidth={0.5} />
          <circle cx={10.2} cy={23.4} r={0.7} fill="#1E294B" />
          <circle cx={17.4} cy={23.4} r={0.7} fill="#1E294B" />
          <ellipse cx={18.6} cy={24.3} rx={0.9} ry={0.5} fill="#FDA4AF" opacity={0.8} />
          <circle cx={19.8} cy={22.8} r={1.45} fill="#FFF1E8" stroke="#1E2D5A" strokeWidth={0.5} />
        </g>
      ) : null;

      const whaleGirlEyesEl = (() => {
        const ex1 = 12.6;
        const ex2 = 19.4;
        const ey = 16.9;
        if (mood === 'done') {
          return (
            <g fill="none" stroke="#1E294B" strokeWidth={1.65} strokeLinecap="round">
              <path d={`M${ex1 - 1.7} ${ey + 0.6} Q${ex1} ${ey - 1.6} ${ex1 + 1.7} ${ey + 0.6}`} />
              <path d={`M${ex2 - 1.7} ${ey + 0.6} Q${ex2} ${ey - 1.6} ${ex2 + 1.7} ${ey + 0.6}`} />
            </g>
          );
        }
        if (mood === 'sleeping') {
          return (
            <g stroke="#1E294B" strokeWidth={1.5} strokeLinecap="round">
              <line x1={ex1 - 1.6} y1={ey + 0.5} x2={ex1 + 1.6} y2={ey + 0.5} />
              <line x1={ex2 - 1.6} y1={ey + 0.5} x2={ex2 + 1.6} y2={ey + 0.5} />
            </g>
          );
        }
        if (mood === 'error') {
          return (
            <g stroke="#1E294B" strokeWidth={1.5} strokeLinecap="round">
              <path
                d={`M${ex1 - 1.3} ${ey - 1.3}L${ex1 + 1.3} ${ey + 1.3}M${ex1 + 1.3} ${ey - 1.3}L${ex1 - 1.3} ${ey + 1.3}M${ex2 - 1.3} ${ey - 1.3}L${ex2 + 1.3} ${ey + 1.3}M${ex2 + 1.3} ${ey - 1.3}L${ex2 - 1.3} ${ey + 1.3}`}
              />
            </g>
          );
        }
        if (mood === 'thinking') {
          return (
            <g>
              <rect x={ex1 - 1.3} y={ey - 0.3} width={2.6} height={2.2} rx={0.9} fill="#3B6CE0" />
              <rect x={ex2 - 1.3} y={ey - 0.3} width={2.6} height={2.2} rx={0.9} fill="#3B6CE0" />
              <rect x={ex1 - 1.2} y={ey + 0.9} width={2.4} height={1} rx={0.5} fill="#7DD3FC" />
              <rect x={ex2 - 1.2} y={ey + 0.9} width={2.4} height={1} rx={0.5} fill="#7DD3FC" />
              <line
                x1={ex1 - 1.7}
                y1={ey - 0.3}
                x2={ex1 + 1.7}
                y2={ey - 0.3}
                stroke="#1E294B"
                strokeWidth={1.35}
                strokeLinecap="round"
              />
              <line
                x1={ex2 - 1.7}
                y1={ey - 0.3}
                x2={ex2 + 1.7}
                y2={ey - 0.3}
                stroke="#1E294B"
                strokeWidth={1.35}
                strokeLinecap="round"
              />
            </g>
          );
        }
        const ew = 2.6;
        const eh = mood === 'approval' ? 4.3 : 3.8;
        const rx = pixel ? 0.35 : 1.3;
        return (
          <>
            <defs>
              <linearGradient id={`${uid}-eg`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#1E2D5E" />
                <stop offset="55%" stopColor="#2F62D6" />
                <stop offset="100%" stopColor="#7DD3FC" />
              </linearGradient>
            </defs>
            <g className="phb-blink">
              <rect
                x={ex1 - ew / 2 + ox}
                y={ey - eh / 2 + oy}
                width={ew}
                height={eh}
                rx={rx}
                fill={`url(#${uid}-eg)`}
              />
              <rect
                x={ex2 - ew / 2 + ox}
                y={ey - eh / 2 + oy}
                width={ew}
                height={eh}
                rx={rx}
                fill={`url(#${uid}-eg)`}
              />
              <circle cx={ex1 - 0.55 + ox} cy={ey - eh / 2 + 1.05 + oy} r={0.72} fill="#FFFFFF" />
              <circle cx={ex2 - 0.55 + ox} cy={ey - eh / 2 + 1.05 + oy} r={0.72} fill="#FFFFFF" />
            </g>
          </>
        );
      })();

      return (
        <>
          <CenterWrap cls={wrapCls}>
            {pixel ? (
              <g shapeRendering="crispEdges">
                <g transform="translate(23,25)">
                  <g className={tailCls}>
                    <rect x={0} y={-1} width={4} height={2} fill="#2E437A" />
                    <rect x={3} y={-4} width={3} height={4} fill="#2E437A" />
                    <rect x={5} y={-6} width={3} height={2} fill="#2E437A" />
                  </g>
                </g>
                <rect x={6} y={8} width={20} height={17} fill="#2D55B8" />
                <rect x={4} y={13} width={24} height={11} fill="#3B6CE0" />
                <rect x={4} y={21} width={4} height={4} fill="#67B7FF" />
                <rect x={24} y={21} width={4} height={4} fill="#67B7FF" />
                <rect x={8} y={6} width={16} height={2} fill="#FFFFFF" />
                <rect x={10} y={5} width={12} height={2} fill="#FFFFFF" />
                <rect x={7} y={8} width={2} height={4} fill="#FFFFFF" />
                <rect x={23} y={8} width={2} height={4} fill="#FFFFFF" />
                <g transform="translate(16,6)">
                  <g className={ahoCls}>
                    <rect x={-1} y={-3} width={2} height={3} fill="#2B4FA8" />
                    <rect x={-4} y={-4} width={3} height={2} fill="#2B4FA8" />
                  </g>
                </g>
                <g transform="translate(7,14)">
                  <g className={finL}>
                    <rect x={-5} y={0} width={5} height={3} fill="#263B70" />
                    <rect x={-4} y={2} width={4} height={1} fill="#DCE8FF" />
                    <rect x={-1} y={-2} width={3} height={2} fill="#60A5FA" />
                  </g>
                </g>
                <g transform="translate(25,14)">
                  <g className={finR}>
                    <rect x={0} y={0} width={5} height={3} fill="#263B70" />
                    <rect x={0} y={2} width={4} height={1} fill="#DCE8FF" />
                    <rect x={-2} y={-2} width={3} height={2} fill="#60A5FA" />
                  </g>
                </g>
                <rect x={9} y={12} width={14} height={10} fill="#FFF1E8" />
                <rect x={8} y={9} width={16} height={4} fill="#345EC9" />
                <rect x={11} y={12} width={2} height={2} fill="#345EC9" />
                <rect x={15} y={12} width={2} height={3} fill="#345EC9" />
                <rect x={19} y={12} width={2} height={2} fill="#345EC9" />
                <rect x={9.5} y={19} width={2} height={1.3} fill="#FDA4AF" />
                <rect x={20.5} y={19} width={2} height={1.3} fill="#FDA4AF" />
                <rect x={10} y={22} width={12} height={6} fill="#22305A" />
                <rect x={12} y={22} width={8} height={5} fill="#FFFFFF" />
                <rect x={14} y={22} width={4} height={2} fill="#22305A" />
              </g>
            ) : (
              <>
                <defs>
                  <linearGradient id={`${uid}-bh`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#284B9E" />
                    <stop offset="62%" stopColor="#3B6BE0" />
                    <stop offset="100%" stopColor="#6DC0FF" />
                  </linearGradient>
                </defs>
                <g transform="translate(22.6,25.2)">
                  <g className={tailCls}>
                    <path
                      d="M0 0 C3.6 0.6 6.2 -1 7.2 -3.8 C7.7 -5.2 9.2 -5.8 9.2 -4.2 C9.2 -2.6 8.2 -1.2 7.2 -0.6 C8.4 0.2 8.4 1.6 7 2 C5 2.4 2.4 2 0 1.4 Z"
                      fill="#2E437A"
                      stroke="#1E2D5A"
                      strokeWidth={0.55}
                      strokeLinejoin="round"
                    />
                  </g>
                </g>
                <path
                  d="M5.8 14.8 C5.8 8.2 10 6.2 16 6.2 C22 6.2 26.2 8.2 26.2 14.8 C27 19 28.4 22.8 26.6 25.4 C25.2 27.2 23.2 26.2 22.2 25 H9.8 C8.8 26.2 6.8 27.2 5.4 25.4 C3.6 22.8 5 19 5.8 14.8 Z"
                  fill={`url(#${uid}-bh)`}
                  stroke="#1E2D5A"
                  strokeWidth={0.65}
                />
                <g fill="#FFFFFF" stroke="#243561" strokeWidth={0.6}>
                  <circle cx={8.6} cy={10.8} r={1.9} />
                  <circle cx={10.8} cy={8.4} r={2} />
                  <circle cx={13.4} cy={6.9} r={2} />
                  <circle cx={16} cy={6.4} r={2.05} />
                  <circle cx={18.6} cy={6.9} r={2} />
                  <circle cx={21.2} cy={8.4} r={2} />
                  <circle cx={23.4} cy={10.8} r={1.9} />
                </g>
                <g transform="translate(16,6.4)">
                  <g className={ahoCls}>
                    <path
                      d="M0.3 0.2 C-0.4 -3.6 -4.4 -3.8 -5.8 -1.4 C-3.6 -2.2 -1.2 -1.5 -0.4 0.4 Z"
                      fill="#284B9E"
                      stroke="#1E2D5A"
                      strokeWidth={0.45}
                    />
                  </g>
                </g>
                <g transform="translate(7.8,14.2)">
                  <g className={finL}>
                    <path
                      d="M0.8 -1.2 C-2 -0.6 -5.4 1.5 -6.2 3.1 C-4.2 3.6 -1.4 2.5 0.9 1.2 Z"
                      fill="#283C74"
                      stroke="#1E2D5A"
                      strokeWidth={0.55}
                    />
                    <path
                      d="M-5.2 2.8 C-3.5 3.3 -1.4 2.4 0.4 1.3 L-0.3 0.6 C-2 1.5 -3.8 2.2 -5.2 2.8 Z"
                      fill="#E2ECFF"
                    />
                    <path
                      d="M-1.5 -2.2 L0.5 -1.1 L-1.4 0.1 Z M2.2 -2.2 L0.5 -1.1 L2.1 0.1 Z"
                      fill="#60A5FA"
                      stroke="#1E2D5A"
                      strokeWidth={0.4}
                    />
                  </g>
                </g>
                <g transform="translate(24.2,14.2)">
                  <g className={finR}>
                    <path
                      d="M-0.8 -1.2 C2 -0.6 5.4 1.5 6.2 3.1 C4.2 3.6 1.4 2.5 -0.9 1.2 Z"
                      fill="#283C74"
                      stroke="#1E2D5A"
                      strokeWidth={0.55}
                    />
                    <path
                      d="M5.2 2.8 C3.5 3.3 1.4 2.4 -0.4 1.3 L0.3 0.6 C2 1.5 3.8 2.2 5.2 2.8 Z"
                      fill="#E2ECFF"
                    />
                    <path
                      d="M1.5 -2.2 L-0.5 -1.1 L1.4 0.1 Z M-2.2 -2.2 L-0.5 -1.1 L-2.1 0.1 Z"
                      fill="#60A5FA"
                      stroke="#1E2D5A"
                      strokeWidth={0.4}
                    />
                  </g>
                </g>
                <path
                  d="M10.4 22.4 H21.6 L23.4 28.6 C20.8 29.6 11.2 29.6 8.6 28.6 Z"
                  fill="#22305A"
                  stroke="#1E2D5A"
                  strokeWidth={0.55}
                />
                <path d="M12.2 22.5 H19.8 L20.8 28.2 C18.6 29 13.4 29 11.2 28.2 Z" fill="#FFFFFF" />
                <path
                  d="M13.5 22.4 L16 23.8 L13.5 24.9 Z M18.5 22.4 L16 23.8 L18.5 24.9 Z"
                  fill="#22305A"
                />
                <path
                  d="M8.8 13.8 C8.8 10.6 11.6 9.6 16 9.6 C20.4 9.6 23.2 10.6 23.2 13.8 V18.2 C23.2 21.6 20 23.2 16 23.2 C12 23.2 8.8 21.6 8.8 18.2 Z"
                  fill="#FFF1E8"
                />
                <path
                  d="M7.6 15.2 C7.6 9.4 11 7.2 16 7.2 C21 7.2 24.4 9.4 24.4 15.2 L22 12.2 L20.2 14.8 L18.1 11.4 L16 15.1 L13.9 11.5 L11.8 14.8 L10 12.2 Z"
                  fill={`url(#${uid}-bh)`}
                  stroke="#1E2D5A"
                  strokeWidth={0.55}
                  strokeLinejoin="round"
                />
                <ellipse cx={14.5} cy={9.6} rx={2.6} ry={0.8} fill="#93C5FD" opacity={0.55} />
                <ellipse
                  cx={10.4}
                  cy={19.6}
                  rx={1.5}
                  ry={0.85}
                  fill="#FDA4AF"
                  opacity={mood === 'done' || mood === 'playful' ? 0.92 : 0.72}
                />
                <ellipse
                  cx={21.6}
                  cy={19.6}
                  rx={1.5}
                  ry={0.85}
                  fill="#FDA4AF"
                  opacity={mood === 'done' || mood === 'playful' ? 0.92 : 0.72}
                />
                {mood === 'thinking' ? (
                  <>
                    <line
                      x1={15}
                      y1={20.8}
                      x2={17.2}
                      y2={20.8}
                      stroke="#64748B"
                      strokeWidth={0.95}
                      strokeLinecap="round"
                    />
                    <circle
                      cx={15.2}
                      cy={22.4}
                      r={1.25}
                      fill="#FFF1E8"
                      stroke="#1E2D5A"
                      strokeWidth={0.45}
                    />
                  </>
                ) : mood === 'error' || mood === 'sleeping' ? (
                  <path
                    d="M15 21 Q16 20.3 17 21"
                    fill="none"
                    stroke="#64748B"
                    strokeWidth={0.9}
                    strokeLinecap="round"
                  />
                ) : (
                  <path d="M14.7 19.9 H17.3 C17.3 21.6 14.7 21.6 14.7 19.9 Z" fill="#E87979" />
                )}
                {(mood === 'working' || mood === 'approval' || mood === 'playful') && (
                  <>
                    <circle
                      cx={12.2}
                      cy={24.2}
                      r={1.4}
                      fill="#FFF1E8"
                      stroke="#1E2D5A"
                      strokeWidth={0.5}
                    />
                    <circle
                      cx={19.8}
                      cy={24.2}
                      r={1.4}
                      fill="#FFF1E8"
                      stroke="#1E2D5A"
                      strokeWidth={0.5}
                    />
                  </>
                )}
              </>
            )}
            {whaleGirlEyesEl}
            {plushieEl}
          </CenterWrap>
          {!noProps && mood === 'working' && (
            <path
              className="phb-rise-a"
              d="M25.5 6.8 C25.5 5.6 27 5.2 27.5 6.3 C28 5.2 29.5 5.6 29.5 6.8 C29.5 8 27.5 9.2 27.5 9.2 C27.5 9.2 25.5 8 25.5 6.8 Z"
              fill="#F87171"
            />
          )}
          {!noProps && mood === 'thinking' && (
            <path
              className="phb-scr-jig"
              d="M23.5 6.5 C24.5 4.2 26.8 4.4 26.2 6.4 C25.6 8 28.4 7.8 28.4 5.8"
              fill="none"
              stroke="#94A3B8"
              strokeWidth={1.25}
              strokeLinecap="round"
            />
          )}
          {!noProps && mood === 'done' && (
            <path
              className="phb-rise-a"
              d="M4.2 13 C4.2 11.7 5.8 11.2 6.3 12.4 C6.8 11.2 8.4 11.7 8.4 13 C8.4 14.4 6.3 15.8 6.3 15.8 C6.3 15.8 4.2 14.4 4.2 13 Z"
              fill="#F87171"
            />
          )}
          {!noProps && mood === 'error' && (
            <g fill="#38BDF8">
              <ellipse className="phb-tear-a" cx={9.8} cy={19.6} rx={0.95} ry={1.45} />
              <ellipse className="phb-tear-b" cx={22.2} cy={19.6} rx={0.95} ry={1.45} />
            </g>
          )}
          {!noProps && mood === 'sleeping' && (
            <text
              className="phb-rise-a"
              x={23.5}
              y={7.5}
              fontSize={6.8}
              fontWeight={700}
              fill="#94A3B8"
            >
              z
            </text>
          )}
          {!noProps && mood === 'playful' && (
            <path
              className="phb-rise-a"
              d="M25.5 7.5 C25.5 6.4 26.8 6 27.3 7 C27.8 6 29.1 6.4 29.1 7.5 C29.1 8.6 27.3 9.8 27.3 9.8 C27.3 9.8 25.5 8.6 25.5 7.5 Z"
              fill="#F87171"
            />
          )}
          {ask}
        </>
      );
    }

    if (agentId === 'antigravity') {
      const wrapCls =
        animOverride ??
        (mood === 'thinking'
          ? 'phb-zg-tilt'
          : mood === 'playful'
            ? 'phb-zg-inv'
            : mood === 'error'
              ? 'phb-zg-tumble'
              : mood === 'approval'
                ? 'phb-ask-hop'
                : mood === 'done'
                  ? 'phb-done-hop'
                  : mood === 'sleeping'
                    ? 'phb-sleep-br'
                    : 'phb-zg-float');
      return (
        <>
          {!noProps && mood === 'working' && (
            <ellipse
              className="phb-ring-pulse"
              cx={16}
              cy={27.2}
              rx={6.8}
              ry={1.8}
              fill="none"
              stroke="#3186FF"
              strokeWidth={1.6}
            />
          )}
          {!noProps && mood === 'approval' && (
            <polygon points="12,24 20,24 23,31 9,31" fill="#F59E0B" opacity={0.28} />
          )}
          {!noProps && mood === 'done' && (
            <g>
              <circle className="phb-rise-a" cx={7} cy={7} r={1.4} fill="#FC413D" />
              <circle className="phb-rise-b" cx={25} cy={7} r={1.4} fill="#FFE432" />
              <circle className="phb-rise-a" cx={6} cy={18} r={1.3} fill="#00B95C" />
              <circle className="phb-rise-b" cx={26} cy={18} r={1.3} fill="#3186FF" />
            </g>
          )}
          {!noProps && mood !== 'working' && mood !== 'approval' && (
            <ellipse
              cx={16}
              cy={27.4}
              rx={mood === 'error' ? 6 : 5}
              ry={1.2}
              fill={mood === 'error' ? '#EF4444' : '#3186FF'}
              opacity={mood === 'sleeping' ? 0.18 : 0.38}
            />
          )}
          <CenterWrap cls={wrapCls}>
            <defs>
              <clipPath id={`${uid}-ag`}>
                {pixel ? (
                  <path
                    shapeRendering="crispEdges"
                    d="M13 4h6v3h3v4h2v5h2v6h-6v-2h-8v2H6v-6h2v-5h2V7h3V4z"
                  />
                ) : (
                  <path d="M16 4.4 C21.2 4.4 25.2 14.8 25.6 20.6 C25.9 23.8 23 24.8 20.5 23.8 C18.4 22.9 17.5 22.2 16 22.2 C14.5 22.2 13.6 22.9 11.5 23.8 C9 24.8 6.1 23.8 6.4 20.6 C6.8 14.8 10.8 4.4 16 4.4 Z" />
                )}
              </clipPath>
              <radialGradient id={`${uid}-r`} cx="62%" cy="22%" r="48%">
                <stop offset="0%" stopColor="#FC413D" />
                <stop offset="100%" stopColor="#FC413D" stopOpacity={0} />
              </radialGradient>
              <radialGradient id={`${uid}-y`} cx="38%" cy="15%" r="44%">
                <stop offset="0%" stopColor="#FFE432" />
                <stop offset="100%" stopColor="#FFE432" stopOpacity={0} />
              </radialGradient>
              <radialGradient id={`${uid}-g`} cx="20%" cy="52%" r="46%">
                <stop offset="0%" stopColor="#00B95C" />
                <stop offset="100%" stopColor="#00B95C" stopOpacity={0} />
              </radialGradient>
            </defs>
            <g clipPath={`url(#${uid}-ag)`}>
              <rect width={32} height={32} fill="#3186FF" />
              <rect width={32} height={32} fill={`url(#${uid}-g)`} />
              <rect width={32} height={32} fill={`url(#${uid}-y)`} />
              <rect width={32} height={32} fill={`url(#${uid}-r)`} />
            </g>
            <PillEyes
              cfg={{ ex1: 13.5, ex2: 18.5, ey: 15.2, ew: 2, eh: 4.3, ink: darkEye }}
              mood={mood}
              pixel={pixel}
              offset={eyeOffset}
            />
          </CenterWrap>
          {ask}
        </>
      );
    }

    if (agentId === 'gemini') {
      const wrapCls =
        animOverride ??
        (mood === 'thinking'
          ? 'phb-st-rock'
          : mood === 'working'
            ? 'phb-st-pulse'
            : mood === 'approval'
              ? 'phb-ask-hop'
              : mood === 'done'
                ? 'phb-done-hop'
                : mood === 'error'
                  ? 'phb-err-shake'
                  : mood === 'sleeping'
                    ? 'phb-sleep-br'
                    : 'phb-zg-float');
      const starlet = (
        <path
          d="M0 -3.2 Q0.6 -0.6 3.2 0 Q0.6 0.6 0 3.2 Q-0.6 0.6 -3.2 0 Q-0.6 -0.6 0 -3.2 Z"
          fill={mood === 'error' ? '#94A3B8' : '#3186FF'}
        />
      );
      return (
        <>
          <CenterWrap cls={wrapCls}>
            <defs>
              <clipPath id={`${uid}-gm`}>
                {pixel ? (
                  <path
                    shapeRendering="crispEdges"
                    d="M13 4h6v3h3v3h3v3h3v6h-3v3h-3v3h-3v3h-6v-3h-3v-3H7v-3H4v-6h3v-3h3V7h3V4z"
                  />
                ) : (
                  <path d={GEMINI_STAR_PATH} />
                )}
              </clipPath>
              <radialGradient id={`${uid}-gr`} cx="32%" cy="22%" r="52%">
                <stop offset="0%" stopColor="#F94543" />
                <stop offset="100%" stopColor="#F94543" stopOpacity={0} />
              </radialGradient>
              <radialGradient id={`${uid}-gy`} cx="18%" cy="52%" r="48%">
                <stop offset="0%" stopColor="#FABC12" />
                <stop offset="100%" stopColor="#FABC12" stopOpacity={0} />
              </radialGradient>
              <radialGradient id={`${uid}-gg`} cx="34%" cy="82%" r="52%">
                <stop offset="0%" stopColor="#08B962" />
                <stop offset="100%" stopColor="#08B962" stopOpacity={0} />
              </radialGradient>
            </defs>
            <g clipPath={`url(#${uid}-gm)`} opacity={mood === 'sleeping' ? 0.82 : 1}>
              <rect width={32} height={32} fill="#3186FF" />
              <rect width={32} height={32} fill={`url(#${uid}-gg)`} />
              <rect width={32} height={32} fill={`url(#${uid}-gy)`} />
              <rect width={32} height={32} fill={`url(#${uid}-gr)`} />
            </g>
            <PillEyes
              cfg={{ ex1: 13.5, ex2: 18.5, ey: 16, ew: 2, eh: 4.3, ink: darkEye }}
              mood={mood}
              pixel={pixel}
              offset={eyeOffset}
            />
          </CenterWrap>
          {mood === 'working' ? (
            <g transform="translate(16,16)">
              <g className="phb-tw-orbit">{starlet}</g>
            </g>
          ) : mood === 'playful' ? (
            <g transform="translate(16,16)">
              <g className="phb-tw-eight">{starlet}</g>
            </g>
          ) : mood === 'sleeping' ? (
            <g transform="translate(23.5,22) scale(0.85)">{starlet}</g>
          ) : mood === 'done' && !noProps ? (
            <g>
              <g className="phb-rise-a" transform="translate(7,6) scale(0.8)">
                {starlet}
              </g>
              <g className="phb-rise-b" transform="translate(25,6) scale(0.9)">
                {starlet}
              </g>
            </g>
          ) : (
            <g transform={mood === 'error' ? 'translate(26,23) rotate(25)' : 'translate(26,7.5)'}>
              {starlet}
            </g>
          )}
          {ask}
        </>
      );
    }

    if (agentId === 'codebuddy' || agentId === 'workbuddy') {
      const isCB = agentId === 'codebuddy';
      const g1 = isCB ? '#6C4DFF' : '#0EC8A9';
      const g2 = isCB ? '#2EA99D' : '#01C886';
      const wrapCls =
        animOverride ??
        (mood === 'working'
          ? isCB
            ? 'phb-cat-type'
            : 'phb-cat-stamp'
          : mood === 'thinking'
            ? 'phb-cat-curious'
            : mood === 'approval'
              ? 'phb-ask-hop'
              : mood === 'done'
                ? 'phb-done-hop'
                : mood === 'error'
                  ? 'phb-cat-bristle'
                  : mood === 'sleeping'
                    ? 'phb-cat-loaf'
                    : 'phb-crab-run');
      const tailCls =
        mood === 'working' || mood === 'done' || mood === 'playful' || mood === 'approval'
          ? 'phb-tail-wag'
          : '';
      const tailD =
        mood === 'sleeping'
          ? 'M0 0 C3 1 5 2 2 3'
          : mood === 'error'
            ? 'M0 0 C1 -4 2 -8 1 -11'
            : 'M0 0 C3.7 -0.4 5.7 -3.4 4.9 -6.7';
      return (
        <>
          {!noProps && mood === 'working' && isCB && (
            <>
              <circle className="phb-rise-a" cx={9} cy={26} r={1.2} fill="#2EA99D" />
              <circle className="phb-rise-b" cx={23} cy={26} r={1.2} fill="#6C4DFF" />
            </>
          )}
          {!noProps && mood === 'working' && !isCB && (
            <g className="phb-rise-a" transform="translate(24,7)">
              <circle r={3.6} fill="#10B981" />
              <path
                d="M-1.5 0l1.1 1.2 2-2.2"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth={1.3}
                strokeLinecap="round"
              />
            </g>
          )}
          {!noProps && mood === 'done' && (
            <text className="phb-rise-a" x={23} y={8} fontSize={8} fontWeight={700} fill={g1}>
              {isCB ? '♪' : '✓'}
            </text>
          )}
          {!noProps && mood === 'sleeping' && (
            <text className="phb-rise-a" x={23} y={9} fontSize={7} fontWeight={700} fill="#94A3B8">
              z
            </text>
          )}
          <CenterWrap cls={wrapCls}>
            <defs>
              <linearGradient id={`${uid}-cat`} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor={g1} />
                <stop offset="100%" stopColor={g2} />
              </linearGradient>
            </defs>
            <g transform="translate(23.5,23.2)">
              <g className={tailCls}>
                <path d={tailD} fill="none" stroke={g1} strokeWidth={2.6} strokeLinecap="round" />
              </g>
            </g>
            <path
              d="M6.8 14.5 L8.2 5.4 L13.8 10.4 H18.2 L23.8 5.4 L25.2 14.5 V18.8 C25.2 23.5 21.2 26.4 16 26.4 C10.8 26.4 6.8 23.5 6.8 18.8 Z"
              fill="#18181F"
              stroke={darkRim}
              strokeWidth={0.7}
            />
            <rect
              x={8.3}
              y={11.4}
              width={15.4}
              height={13.4}
              rx={pixel ? 2 : 5.8}
              fill={`url(#${uid}-cat)`}
            />
            <polygon points="15.2,21.4 16.8,21.4 16,22.3" fill={darkEye} opacity={0.65} />
            <PillEyes
              cfg={{ ex1: 13.2, ex2: 18.8, ey: 17.6, ew: 2.1, eh: 4.3, ink: darkEye }}
              mood={mood}
              pixel={pixel}
              offset={eyeOffset}
              scan={!isCB && mood === 'thinking'}
            />
          </CenterWrap>
          {ask}
        </>
      );
    }

    if (agentId === 'grok') {
      const rInk =
        mood === 'approval'
          ? '#F59E0B'
          : mood === 'error'
            ? '#EF4444'
            : dark
              ? '#E4E4E7'
              : '#18181B';
      const ringCls = mood === 'playful' ? 'phb-gk-hula' : mood === 'error' ? 'phb-gk-glitch' : '';
      const wrapCls =
        animOverride ??
        (mood === 'approval'
          ? 'phb-ask-hop'
          : mood === 'done'
            ? 'phb-done-hop'
            : mood === 'sleeping'
              ? 'phb-sleep-br'
              : 'phb-zg-float');
      return (
        <>
          <CenterWrap cls={wrapCls}>
            <defs>
              <radialGradient id={`${uid}-gk`} cx="35%" cy="28%" r="70%">
                <stop offset="0%" stopColor="#3F3F46" />
                <stop offset="55%" stopColor="#18181B" />
                <stop offset="100%" stopColor="#09090B" />
              </radialGradient>
            </defs>
            <g transform="translate(16,17.2)">
              <g className={ringCls}>
                <ellipse
                  cx={0}
                  cy={0}
                  rx={13.5}
                  ry={3.4}
                  fill="none"
                  stroke={rInk}
                  strokeWidth={1.9}
                  transform={mood === 'sleeping' ? 'rotate(0)' : 'rotate(-24)'}
                />
                {mood === 'working' && (
                  <ellipse
                    cx={0}
                    cy={0}
                    rx={13.5}
                    ry={3.4}
                    fill="none"
                    stroke="#38BDF8"
                    strokeWidth={2.1}
                    strokeDasharray="9 27"
                    className="phb-dash-race"
                    transform="rotate(-24)"
                  />
                )}
              </g>
            </g>
            <circle
              cx={16}
              cy={16}
              r={9.4}
              fill={`url(#${uid}-gk)`}
              stroke={darkRim}
              strokeWidth={0.8}
            />
            <g transform="translate(16,17.2)">
              <g className={ringCls}>
                <path
                  d="M-12.33 5.49 A13.5 3.4 -24 0 0 12.33 -5.49"
                  fill="none"
                  stroke={rInk}
                  strokeWidth={2}
                  strokeLinecap="round"
                  opacity={mood === 'sleeping' ? 0.35 : 1}
                />
              </g>
            </g>
            <PillEyes
              cfg={{ ex1: 13.6, ex2: 18.4, ey: 14.8, ew: 2, eh: 4.3, ink: lightEye }}
              mood={mood}
              pixel={pixel}
              offset={eyeOffset}
            />
          </CenterWrap>
          {!noProps && mood === 'done' && (
            <path
              className="phb-rise-a"
              d="M23.2 6.8 L24.2 9.4 L26.8 10.4 L24.2 11.4 L23.2 14 L22.2 11.4 L19.6 10.4 L22.2 9.4 Z"
              fill="#F8FAFC"
              stroke="#0EA5E9"
              strokeWidth={0.6}
            />
          )}
          {ask}
        </>
      );
    }

    if (agentId === 'opencode') {
      const wrapCls =
        animOverride ??
        (mood === 'playful'
          ? 'phb-oc-car'
          : mood === 'approval'
            ? 'phb-ask-hop'
            : mood === 'done'
              ? 'phb-done-hop'
              : mood === 'error'
                ? 'phb-err-shake'
                : mood === 'sleeping'
                  ? 'phb-sleep-br'
                  : '');
      const lidCls =
        mood === 'working'
          ? 'phb-lid-pop'
          : mood === 'approval' || mood === 'thinking' || mood === 'done'
            ? 'phb-lid-open'
            : '';
      return (
        <>
          {!noProps && mood === 'working' && (
            <>
              <rect
                className="phb-rise-a"
                x={11}
                y={5}
                width={4}
                height={1.6}
                rx={0.6}
                fill="#22C55E"
              />
              <rect
                className="phb-rise-b"
                x={17}
                y={4}
                width={5}
                height={1.6}
                rx={0.6}
                fill="#38BDF8"
              />
            </>
          )}
          <CenterWrap cls={wrapCls}>
            <g shapeRendering={pixel ? 'crispEdges' : undefined}>
              <g transform="translate(6,8.5)">
                <g className={lidCls}>
                  <rect x={0} y={-2.5} width={20} height={5.2} rx={pixel ? 0 : 1} fill="#C7C7CC" />
                </g>
              </g>
              <rect
                x={7}
                y={10.6}
                width={18}
                height={13.6}
                rx={pixel ? 0 : 1.2}
                fill={darkBody}
                stroke={darkRim}
                strokeWidth={0.7}
              />
              <rect
                className={mood === 'working' ? 'phb-leg-a' : ''}
                x={9.5}
                y={24}
                width={3.5}
                height={2.8}
                fill={darkBody}
              />
              <rect
                className={mood === 'working' ? 'phb-leg-b' : ''}
                x={19}
                y={24}
                width={3.5}
                height={2.8}
                fill={darkBody}
              />
              {mood === 'working' ? (
                <rect
                  className="phb-cur-blink"
                  x={11}
                  y={20.2}
                  width={10}
                  height={2}
                  rx={0.5}
                  fill="#22C55E"
                />
              ) : mood === 'error' ? (
                <rect x={11} y={20.2} width={10} height={2} rx={0.5} fill="#EF4444" />
              ) : mood === 'done' ? (
                <path
                  d="M11.6 20.4 Q16 23.2 20.4 20.4"
                  fill="none"
                  stroke="#C7C7CC"
                  strokeWidth={1.6}
                  strokeLinecap="round"
                />
              ) : (
                <rect
                  className={mood === 'thinking' ? 'phb-cur-blink' : ''}
                  x={11.4}
                  y={20.4}
                  width={9.2}
                  height={1.7}
                  rx={0.4}
                  fill="#C7C7CC"
                  opacity={mood === 'sleeping' ? 0.35 : 1}
                />
              )}
              <PillEyes
                cfg={{ ex1: 13.4, ex2: 18.6, ey: 16.2, ew: 2.1, eh: 3.3, ink: '#E4E4E7' }}
                mood={mood}
                pixel={pixel}
                offset={eyeOffset}
              />
            </g>
          </CenterWrap>
          {ask}
        </>
      );
    }

    if (agentId === 'pi' || agentId === 'omp') {
      const isOmp = agentId === 'omp';
      const wrapCls =
        animOverride ??
        (mood === 'working'
          ? isOmp
            ? 'phb-omp-turbo'
            : 'phb-pi-march'
          : mood === 'thinking'
            ? 'phb-pi-stand'
            : mood === 'approval'
              ? 'phb-ask-hop'
              : mood === 'done'
                ? 'phb-pi-split'
                : mood === 'error'
                  ? 'phb-err-shake'
                  : mood === 'sleeping'
                    ? 'phb-sleep-br'
                    : isOmp
                      ? 'phb-omp-flip'
                      : 'phb-pi-inv');
      const lA =
        mood === 'working'
          ? isOmp
            ? 'phb-leg-turbo-a'
            : 'phb-leg-a'
          : mood === 'approval'
            ? 'phb-leg-a'
            : '';
      const lB =
        mood === 'working'
          ? isOmp
            ? 'phb-leg-turbo-b'
            : 'phb-leg-b'
          : mood === 'approval'
            ? 'phb-leg-b'
            : '';
      return (
        <>
          {!noProps && isOmp && mood === 'working' && (
            <g strokeWidth={1.6} strokeLinecap="round">
              <line className="phb-streak" x1={2} y1={10} x2={6} y2={10} stroke="#F84FCC" />
              <line className="phb-streak" x1={1} y1={15} x2={5} y2={15} stroke="#00DBE4" />
            </g>
          )}
          {!noProps && isOmp && mood === 'done' && (
            <>
              <circle className="phb-rise-a" cx={6} cy={5} r={1.4} fill="#F84FCC" />
              <circle className="phb-rise-b" cx={26} cy={5} r={1.4} fill="#00DBE4" />
            </>
          )}
          <CenterWrap cls={wrapCls}>
            {isOmp && (
              <defs>
                <linearGradient id={`${uid}-omp`} x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#F84FCC" />
                  <stop offset="50%" stopColor="#9362F4" />
                  <stop offset="100%" stopColor="#00DBE4" />
                </linearGradient>
              </defs>
            )}
            <g
              fill={isOmp ? `url(#${uid}-omp)` : darkBody}
              stroke={isOmp ? 'none' : darkRim}
              strokeWidth={0.7}
              shapeRendering={pixel ? 'crispEdges' : undefined}
            >
              <rect
                x={4.5}
                y={mood === 'sleeping' ? 11.5 : 7.5}
                width={23}
                height={8.2}
                rx={pixel ? 0 : 1.3}
              />
              <g
                transform={
                  mood === 'thinking'
                    ? 'translate(0,-3)'
                    : mood === 'done'
                      ? 'rotate(12 11 15)'
                      : undefined
                }
              >
                <rect
                  className={lA}
                  x={8.5}
                  y={mood === 'sleeping' ? 19 : 15}
                  width={5.2}
                  height={mood === 'sleeping' ? 6 : 11}
                  rx={pixel ? 0 : 0.9}
                />
              </g>
              <g transform={mood === 'done' ? 'rotate(-12 21 15)' : undefined}>
                <rect
                  className={lB}
                  x={18.3}
                  y={mood === 'sleeping' ? 19 : 15}
                  width={5.2}
                  height={mood === 'sleeping' ? 6 : 11}
                  rx={pixel ? 0 : 0.9}
                />
              </g>
            </g>
            <PillEyes
              cfg={{
                ex1: 13.6,
                ex2: 18.4,
                ey: mood === 'sleeping' ? 15.6 : 11.6,
                ew: 1.9,
                eh: 3.1,
                ink: isOmp ? '#0F0A14' : lightEye
              }}
              mood={mood}
              pixel={pixel}
              offset={eyeOffset}
            />
          </CenterWrap>
          {ask}
        </>
      );
    }

    if (agentId === 'kimi') {
      const wrapCls =
        animOverride ??
        (mood === 'approval'
          ? 'phb-ask-hop'
          : mood === 'done'
            ? 'phb-done-hop'
            : mood === 'error'
              ? 'phb-err-shake'
              : mood === 'sleeping'
                ? 'phb-sleep-br'
                : 'phb-zg-float');
      return (
        <>
          <CenterWrap cls={wrapCls}>
            <rect
              x={5.5}
              y={11}
              width={16.5}
              height={14.5}
              rx={pixel ? 2.5 : 6.8}
              fill={darkBody}
              stroke={darkRim}
              strokeWidth={0.7}
            />
            <PillEyes
              cfg={{ ex1: 11.6, ex2: 16.4, ey: 18.4, ew: 2, eh: 4.3, ink: lightEye }}
              mood={mood}
              pixel={pixel}
              offset={eyeOffset}
            />
          </CenterWrap>
          {mood === 'working' ? (
            <g transform="translate(14,18)">
              <g className="phb-km-orbit">
                <circle cx={0} cy={0} r={2.7} fill="#1783FF" />
                <circle cx={-3} cy={1} r={1.1} fill="#60A5FA" opacity={0.6} />
              </g>
            </g>
          ) : mood === 'thinking' || mood === 'playful' ? (
            <g className="phb-km-juggle">
              <circle cx={24.4} cy={8} r={2.8} fill="#1783FF" />
            </g>
          ) : mood === 'sleeping' ? (
            <g>
              <circle cx={22.8} cy={21} r={4.5} fill="#1783FF" opacity={0.22} />
              <circle cx={22.8} cy={21} r={2.6} fill="#1783FF" />
            </g>
          ) : mood === 'error' ? (
            <g className="phb-km-err">
              <circle cx={25.5} cy={9} r={2.7} fill="#1783FF" />
            </g>
          ) : (
            <g>
              {mood === 'approval' && (
                <circle
                  className="phb-ring-pulse"
                  cx={24.6}
                  cy={7.6}
                  r={3.6}
                  fill="none"
                  stroke="#1783FF"
                  strokeWidth={1.3}
                />
              )}
              <circle cx={24.6} cy={7.6} r={2.8} fill="#1783FF" />
              {!noProps && mood === 'done' && (
                <path
                  className="phb-rise-a"
                  d="M24.6 2.5 L25.2 4.3 L27 4.9 L25.2 5.5 L24.6 7.3 L24 5.5 L22.2 4.9 L24 4.3 Z"
                  fill="#93C5FD"
                />
              )}
            </g>
          )}
          {ask}
        </>
      );
    }

    if (agentId === 'qwen') {
      const wrapCls =
        animOverride ??
        (mood === 'working'
          ? 'phb-cat-type'
          : mood === 'thinking'
            ? 'phb-cat-curious'
            : mood === 'approval'
              ? 'phb-ask-hop'
              : mood === 'done'
                ? 'phb-done-hop'
                : mood === 'error'
                  ? 'phb-err-shake'
                  : mood === 'sleeping'
                    ? 'phb-cat-loaf'
                    : 'phb-glyph-flip');
      return (
        <>
          <CenterWrap cls={wrapCls}>
            <g shapeRendering={pixel ? 'crispEdges' : undefined}>
              <polygon points="7.5,12.5 9.8,5.8 14.2,10.5" fill="#615CED" />
              <polygon points="24.5,12.5 22.2,5.8 17.8,10.5" fill="#A78BFA" />
              <rect
                x={6.5}
                y={10.2}
                width={19}
                height={15.6}
                rx={pixel ? 2 : 7.4}
                fill="#615CED"
                stroke={darkRim}
                strokeWidth={0.7}
              />
              <rect
                x={8.5}
                y={11.8}
                width={15}
                height={3.2}
                rx={pixel ? 0 : 1.6}
                fill="#FFFFFF"
                opacity={0.18}
              />
            </g>
            <PillEyes
              cfg={{ ex1: 13.2, ex2: 18.8, ey: 18.2, ew: 2.1, eh: 4.1, ink: lightEye }}
              mood={mood}
              pixel={pixel}
              offset={eyeOffset}
            />
          </CenterWrap>
          {!noProps && mood !== 'sleeping' && (
            <g transform="translate(25.2,6.8)">
              <g className={mood === 'working' ? 'phb-glyph-spin-med' : 'phb-glyph-breathe'}>
                <polygon
                  points="0,-3.4 3,1.8 -3,1.8"
                  fill="none"
                  stroke="#A78BFA"
                  strokeWidth={1.15}
                />
                <polygon
                  points="0,3.4 -3,-1.8 3,-1.8"
                  fill="none"
                  stroke="#C4B5FD"
                  strokeWidth={1}
                />
              </g>
            </g>
          )}
          {ask}
        </>
      );
    }

    // Automatic optical prism-orb bot for custom ACP agents & simulator
    const wrapCls =
      animOverride ??
      (mood === 'approval'
        ? 'phb-ask-hop'
        : mood === 'done'
          ? 'phb-done-hop'
          : mood === 'error'
            ? 'phb-err-shake'
            : mood === 'sleeping'
              ? 'phb-sleep-br'
              : 'phb-zg-float');
    return (
      <>
        <CenterWrap cls={wrapCls}>
          <rect
            x={6}
            y={7}
            width={20}
            height={18}
            rx={pixel ? 2 : 8.5}
            fill={accentColor}
            stroke={darkRim}
            strokeWidth={0.7}
          />
          {mood === 'working' && (
            <circle
              className="phb-ring-pulse"
              cx={16}
              cy={16}
              r={11.5}
              fill="none"
              stroke={accentColor}
              strokeWidth={1.4}
            />
          )}
          <PillEyes
            cfg={{ ex1: 13.4, ex2: 18.6, ey: 16, ew: 2.1, eh: 4.2, ink: lightEye }}
            mood={mood}
            pixel={pixel}
            offset={eyeOffset}
          />
        </CenterWrap>
        {ask}
      </>
    );
  };

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center ${className}`}
      style={{ width: size, height: size }}
    >
      <svg
        viewBox="0 0 32 32"
        width={size}
        height={size}
        className="overflow-visible"
        aria-hidden="true"
      >
        {renderBrandSvgContent()}
      </svg>
    </span>
  );
}

function areLivingBotPropsEqual(prev: LivingAgentBotProps, next: LivingAgentBotProps): boolean {
  return (
    prev.agentId === next.agentId &&
    prev.mood === next.mood &&
    prev.artStyle === next.artStyle &&
    prev.dark === next.dark &&
    prev.alabaster === next.alabaster &&
    prev.size === next.size &&
    prev.eyeTracking === next.eyeTracking &&
    prev.animOverride === next.animOverride &&
    prev.noProps === next.noProps &&
    prev.deepseekPersona === next.deepseekPersona &&
    prev.customSvg === next.customSvg &&
    prev.accentColor === next.accentColor &&
    prev.className === next.className &&
    (prev.eyeOffset?.x ?? null) === (next.eyeOffset?.x ?? null) &&
    (prev.eyeOffset?.y ?? null) === (next.eyeOffset?.y ?? null)
  );
}

export const LivingAgentBot = memo(LivingAgentBotInner, areLivingBotPropsEqual);
