import type { DelegationHubPreset } from '@phasor/protocol';
import { useId } from 'react';

export type DelegationHubState = 'running' | 'completed' | 'failed' | 'warning';

export interface DelegationHubPresetMeta {
  id: DelegationHubPreset;
  nameZh: string;
  nameEn: string;
  badgeZh: string;
  badgeEn: string;
  descZh: string;
  descEn: string;
}

export const DELEGATION_HUB_PRESETS: DelegationHubPresetMeta[] = [
  {
    id: 'mobius-ribbon',
    nameZh: '幻彩相位结',
    nameEn: 'Phasor Möbius',
    badgeZh: '品牌还原',
    badgeEn: 'Signature',
    descZh: '提取项目图标核心莫比乌斯 P 丝带与星芒，四态活态巡航流转，失败失相断裂、限流节拍待机。',
    descEn: 'Signature Möbius-P ribbon and sparkles with living cruise motion across all 4 states.'
  },
  {
    id: 'optical-ribbon',
    nameZh: '光学液态结',
    nameEn: 'Optical Laser',
    badgeZh: '流光炫酷',
    badgeEn: 'Optical',
    descZh: '无描边青绿→天蓝→紫罗兰高饱和激光丝带，执行高能脉冲、完成匀速巡航波纹流转。',
    descEn:
      'Borderless optical laser knot with active beam pulse and smooth cruise ripple when done.'
  },
  {
    id: 'holo-crest',
    nameZh: '全息星盘徽章',
    nameEn: 'Holo Crest',
    badgeZh: '圆角方徽',
    badgeEn: 'Crest',
    descZh: '延续 App 图标圆角方框轮廓，内嵌莫比乌斯相位结，外圈卫星全态环绕巡航运转。',
    descEn:
      'App-icon squircle crest housing the Möbius-P ribbon with continuously orbiting satellites.'
  },
  {
    id: 'ribbon-halo',
    nameZh: '双星相位结',
    nameEn: 'Twin-Planet Knot',
    badgeZh: '丝带进阶',
    badgeEn: 'Dual Orbit',
    descZh: '原版莫比乌斯 P 丝带与波浪光带交织，薄荷绿与香芋紫双行星环绕巡航。',
    descEn: 'Signature Möbius-P ribbon woven with a wave arc and orbiting mint & lilac planets.'
  },
  {
    id: 'prism-crystal',
    nameZh: '棱镜折光晶',
    nameEn: 'Prism Crystal',
    badgeZh: '光学晶体',
    badgeEn: 'Crystal',
    descZh: '多面菱形水晶折光核，执行时分光脉冲流转，完成后匀速巡航与柔波呼吸。',
    descEn: 'Faceted diamond prism refracting spectral beams with living cruise shimmer.'
  },
  {
    id: 'quantum-gyro',
    nameZh: '量子陀螺仪',
    nameEn: 'Quantum Gyro',
    badgeZh: '精密星仪',
    badgeEn: 'Gyro',
    descZh: '三轴交叉立体轨道环与核心能量珠，精致耐看、极具多维秩序感。',
    descEn:
      'Three-axis intersecting orbital rings with a luminous core pearl and smooth counter-spin.'
  },
  {
    id: 'aurora-lotus',
    nameZh: '极光莲瓣核',
    nameEn: 'Aurora Lotus',
    badgeZh: '柔光花瓣',
    badgeEn: 'Lotus',
    descZh: '双层半透明极光色花瓣围合光核，顺逆双层柔旋，温润柔和。',
    descEn: 'Dual-layer translucent aurora petals counter-rotating smoothly around a luminous core.'
  },
  {
    id: 'neural-constellation',
    nameZh: '神经星图阵',
    nameEn: 'Neural Matrix',
    badgeZh: '编排星图',
    badgeEn: 'Matrix',
    descZh: '中央六角主控核向 6 颗外围协同节点发射流光突触，直观表达多智能体派发。',
    descEn: 'Hexagonal coordinator core dispatching optical synapses to six orbiting agent nodes.'
  }
];

const VALID_PRESETS = new Set<string>(DELEGATION_HUB_PRESETS.map((p) => p.id));

export interface DelegationHubIconProps {
  preset?: DelegationHubPreset;
  state: DelegationHubState;
  size?: number;
  className?: string;
}

export function DelegationHubIcon({
  preset = 'mobius-ribbon',
  state,
  size = 64,
  className = ''
}: DelegationHubIconProps) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const activePreset: DelegationHubPreset = VALID_PRESETS.has(preset) ? preset : 'mobius-ribbon';

  const isRunning = state === 'running';
  const isCompleted = state === 'completed';
  const isFailed = state === 'failed';
  const isWarning = state === 'warning';

  const errBadge = (cx = 53, cy = 52) => (
    <g className="phasor-hub-c phasor-hub-badge-beat">
      <circle cx={cx} cy={cy} r="8" fill="#f43f5e" stroke="#ffffff" strokeWidth="2" />
      <path
        d={`M${cx - 3},${cy - 3} L${cx + 3},${cy + 3} M${cx + 3},${cy - 3} L${cx - 3},${cy + 3}`}
        stroke="#ffffff"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </g>
  );

  const warnBadge = (cx = 53, cy = 52) => (
    <g className="phasor-hub-c phasor-hub-badge-beat">
      <circle cx={cx} cy={cy} r="8" fill="#f59e0b" stroke="#ffffff" strokeWidth="2" />
      <path
        d={`M${cx},${cy - 3.7} L${cx},${cy + 0.6} M${cx},${cy + 3.2} L${cx},${cy + 3.4}`}
        stroke="#ffffff"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
    </g>
  );

  return (
    <div
      style={{ width: size, height: size }}
      className={`relative flex shrink-0 items-center justify-center select-none ${className}`}
    >
      <svg
        viewBox="0 0 72 72"
        width={size}
        height={size}
        className="overflow-visible"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`${uid}-pastel-1`} x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#86efac" />
            <stop offset="38%" stopColor="#7dd3fc" />
            <stop offset="72%" stopColor="#c4b5fd" />
            <stop offset="100%" stopColor="#f5d0fe" />
          </linearGradient>
          <linearGradient id={`${uid}-pastel-2`} x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#fef0c7" />
            <stop offset="42%" stopColor="#c4b5fd" />
            <stop offset="78%" stopColor="#93c5fd" />
            <stop offset="100%" stopColor="#a7f3d0" />
          </linearGradient>
          <linearGradient id={`${uid}-laser-1`} x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#10b981" />
            <stop offset="48%" stopColor="#0ea5e9" />
            <stop offset="100%" stopColor="#8b5cf6" />
          </linearGradient>
          <linearGradient id={`${uid}-laser-2`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#38bdf8" />
            <stop offset="52%" stopColor="#818cf8" />
            <stop offset="100%" stopColor="#e879f9" />
          </linearGradient>
          <linearGradient id={`${uid}-err`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#f43f5e" />
            <stop offset="100%" stopColor="#fb923c" />
          </linearGradient>
          <linearGradient id={`${uid}-warn`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#94a3b8" />
          </linearGradient>
          <radialGradient id={`${uid}-aura-run`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.38" />
            <stop offset="58%" stopColor="#a78bfa" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#86efac" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${uid}-aura-done`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#34d399" stopOpacity="0.32" />
            <stop offset="58%" stopColor="#38bdf8" stopOpacity="0.15" />
            <stop offset="100%" stopColor="#c4b5fd" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${uid}-aura-err`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#f43f5e" stopOpacity="0.34" />
            <stop offset="65%" stopColor="#fb923c" stopOpacity="0.12" />
            <stop offset="100%" stopColor="#fb923c" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${uid}-aura-warn`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.28" />
            <stop offset="65%" stopColor="#fbbf24" stopOpacity="0.1" />
            <stop offset="100%" stopColor="#fbbf24" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`${uid}-crest-bg`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#f0fdfa" />
            <stop offset="50%" stopColor="#ffffff" />
            <stop offset="100%" stopColor="#fdf4ff" />
          </linearGradient>
          <linearGradient id={`${uid}-crest-bezel`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#86efac" />
            <stop offset="35%" stopColor="#38bdf8" />
            <stop offset="70%" stopColor="#a78bfa" />
            <stop offset="100%" stopColor="#f472b6" />
          </linearGradient>
        </defs>

        {/* ── PRESET 1: Phasor Möbius Ribbon ── */}
        {activePreset === 'mobius-ribbon' && (
          <>
            {isRunning && (
              <>
                <circle
                  cx="36"
                  cy="36"
                  r="29"
                  fill={`url(#${uid}-aura-run)`}
                  className="phasor-hub-c phasor-hub-pulse"
                />
                <g className="phasor-hub-c phasor-hub-spin-fast">
                  <circle
                    cx="36"
                    cy="36"
                    r="28"
                    fill="none"
                    stroke="#6366f1"
                    strokeOpacity="0.38"
                    strokeWidth="1.2"
                    strokeDasharray="2.2 4.5"
                    strokeLinecap="round"
                  />
                  <circle
                    cx="64"
                    cy="36"
                    r="2.2"
                    fill="#7dd3fc"
                    stroke="#2d2559"
                    strokeWidth="0.9"
                  />
                  <circle
                    cx="8"
                    cy="36"
                    r="1.9"
                    fill="#a7f3d0"
                    stroke="#2d2559"
                    strokeWidth="0.9"
                  />
                </g>
                <g className="phasor-hub-c phasor-hub-float">
                  <ellipse
                    cx="36"
                    cy="36"
                    rx="22"
                    ry="9.5"
                    transform="rotate(-33 36 36)"
                    fill="none"
                    stroke="#2d2559"
                    strokeWidth="6.2"
                  />
                  <ellipse
                    cx="36"
                    cy="36"
                    rx="22"
                    ry="9.5"
                    transform="rotate(-33 36 36)"
                    fill="none"
                    stroke={`url(#${uid}-pastel-1)`}
                    strokeWidth="3.6"
                  />
                  <path
                    d="M27,54 C21,54 20,44 26,38 C32,32 45,25 46,18 C47,12 37,11 33,19 C29,27 29,40 27,54 Z"
                    fill="none"
                    stroke="#2d2559"
                    strokeWidth="6.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M27,54 C21,54 20,44 26,38 C32,32 45,25 46,18 C47,12 37,11 33,19 C29,27 29,40 27,54 Z"
                    fill="none"
                    stroke={`url(#${uid}-pastel-2)`}
                    strokeWidth="4.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M27,54 C21,54 20,44 26,38 C32,32 45,25 46,18 C47,12 37,11 33,19 C29,27 29,40 27,54 Z"
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                    strokeDasharray="14 106"
                    className="phasor-hub-flow"
                  />
                </g>
                <path
                  d="M54,13 Q55,17 59,18 Q55,19 54,23 Q53,19 49,18 Q53,17 54,13 Z"
                  fill="#fef0c7"
                  stroke="#2d2559"
                  strokeWidth="0.9"
                  strokeLinejoin="round"
                  className="phasor-hub-c phasor-hub-twinkle"
                />
                <path
                  d="M16,18 Q16.8,21 20,21.8 Q16.8,22.6 16,25.6 Q15.2,22.6 12,21.8 Q15.2,21 16,18 Z"
                  fill="#c4b5fd"
                  stroke="#2d2559"
                  strokeWidth="0.85"
                  strokeLinejoin="round"
                  className="phasor-hub-c phasor-hub-twinkle-2"
                />
                <path
                  d="M55,50 Q55.6,52.5 58,53 Q55.6,53.5 55,56 Q54.4,53.5 52,53 Q54.4,52.5 55,50 Z"
                  fill="#a7f3d0"
                  stroke="#2d2559"
                  strokeWidth="0.85"
                  strokeLinejoin="round"
                  className="phasor-hub-c phasor-hub-twinkle"
                />
              </>
            )}

            {isCompleted && (
              <>
                <circle
                  cx="36"
                  cy="36"
                  r="24"
                  fill="none"
                  stroke="#34d399"
                  strokeWidth="1.2"
                  className="phasor-hub-c phasor-hub-ripple-soft"
                />
                <circle
                  cx="36"
                  cy="36"
                  r="27"
                  fill={`url(#${uid}-aura-done)`}
                  className="phasor-hub-c phasor-hub-pulse-gentle"
                />
                <g className="phasor-hub-c phasor-hub-spin-cruise">
                  <circle
                    cx="36"
                    cy="36"
                    r="28"
                    fill="none"
                    stroke="#6366f1"
                    strokeOpacity="0.3"
                    strokeWidth="1.2"
                    strokeDasharray="2.2 4.5"
                    strokeLinecap="round"
                  />
                  <circle
                    cx="64"
                    cy="36"
                    r="2.2"
                    fill="#7dd3fc"
                    stroke="#2d2559"
                    strokeWidth="0.9"
                  />
                  <circle
                    cx="8"
                    cy="36"
                    r="1.9"
                    fill="#a7f3d0"
                    stroke="#2d2559"
                    strokeWidth="0.9"
                  />
                </g>
                <g className="phasor-hub-c phasor-hub-float-slow">
                  <ellipse
                    cx="36"
                    cy="36"
                    rx="22"
                    ry="9.5"
                    transform="rotate(-33 36 36)"
                    fill="none"
                    stroke="#2d2559"
                    strokeWidth="6.2"
                  />
                  <ellipse
                    cx="36"
                    cy="36"
                    rx="22"
                    ry="9.5"
                    transform="rotate(-33 36 36)"
                    fill="none"
                    stroke={`url(#${uid}-pastel-1)`}
                    strokeWidth="3.6"
                  />
                  <path
                    d="M27,54 C21,54 20,44 26,38 C32,32 45,25 46,18 C47,12 37,11 33,19 C29,27 29,40 27,54 Z"
                    fill="none"
                    stroke="#2d2559"
                    strokeWidth="6.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M27,54 C21,54 20,44 26,38 C32,32 45,25 46,18 C47,12 37,11 33,19 C29,27 29,40 27,54 Z"
                    fill="none"
                    stroke={`url(#${uid}-pastel-2)`}
                    strokeWidth="4.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M27,54 C21,54 20,44 26,38 C32,32 45,25 46,18 C47,12 37,11 33,19 C29,27 29,40 27,54 Z"
                    fill="none"
                    stroke="#ffffff"
                    strokeOpacity="0.9"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                    strokeDasharray="14 106"
                    className="phasor-hub-flow-cruise"
                  />
                </g>
                <path
                  d="M54,13 Q55,17 59,18 Q55,19 54,23 Q53,19 49,18 Q53,17 54,13 Z"
                  fill="#fef0c7"
                  stroke="#2d2559"
                  strokeWidth="0.9"
                  strokeLinejoin="round"
                  className="phasor-hub-c phasor-hub-twinkle-soft"
                />
                <path
                  d="M16,18 Q16.8,21 20,21.8 Q16.8,22.6 16,25.6 Q15.2,22.6 12,21.8 Q15.2,21 16,18 Z"
                  fill="#c4b5fd"
                  stroke="#2d2559"
                  strokeWidth="0.85"
                  strokeLinejoin="round"
                  className="phasor-hub-c phasor-hub-twinkle-soft-2"
                />
                <path
                  d="M55,50 Q55.6,52.5 58,53 Q55.6,53.5 55,56 Q54.4,53.5 52,53 Q54.4,52.5 55,50 Z"
                  fill="#a7f3d0"
                  stroke="#2d2559"
                  strokeWidth="0.85"
                  strokeLinejoin="round"
                  className="phasor-hub-c phasor-hub-twinkle-soft-3"
                />
              </>
            )}

            {isFailed && (
              <>
                <circle
                  cx="36"
                  cy="36"
                  r="24"
                  fill="none"
                  stroke="#f43f5e"
                  strokeWidth="1.4"
                  className="phasor-hub-c phasor-hub-ripple-err"
                />
                <circle
                  cx="36"
                  cy="36"
                  r="27"
                  fill={`url(#${uid}-aura-err)`}
                  className="phasor-hub-c phasor-hub-err-pulse"
                />
                <circle
                  cx="36"
                  cy="36"
                  r="28"
                  fill="none"
                  stroke="#f43f5e"
                  strokeOpacity="0.48"
                  strokeWidth="1.3"
                  strokeDasharray="6 5"
                />
                <g className="phasor-hub-c phasor-hub-glitch">
                  <path
                    d="M16,47 C13,44 15,38 22,33"
                    fill="none"
                    stroke="#2d2559"
                    strokeWidth="5.4"
                    strokeLinecap="round"
                  />
                  <path
                    d="M16,47 C13,44 15,38 22,33"
                    fill="none"
                    stroke="#fb7185"
                    strokeWidth="3"
                    strokeLinecap="round"
                  />
                  <path
                    d="M49,39 C56,34 59,28 56,24"
                    fill="none"
                    stroke="#2d2559"
                    strokeWidth="5.4"
                    strokeLinecap="round"
                  />
                  <path
                    d="M49,39 C56,34 59,28 56,24"
                    fill="none"
                    stroke="#fb923c"
                    strokeWidth="3"
                    strokeLinecap="round"
                  />
                  <path
                    d="M39,28 C44,24 47,20 46.5,16.5 C45.8,11.5 36.5,11 33,18.5 C31.5,21.8 30.8,25.5 30.2,29.5"
                    fill="none"
                    stroke="#2d2559"
                    strokeWidth="6.4"
                    strokeLinecap="round"
                  />
                  <path
                    d="M39,28 C44,24 47,20 46.5,16.5 C45.8,11.5 36.5,11 33,18.5 C31.5,21.8 30.8,25.5 30.2,29.5"
                    fill="none"
                    stroke={`url(#${uid}-err)`}
                    strokeWidth="3.8"
                    strokeLinecap="round"
                  />
                  <path
                    d="M28.5,41 C27.8,45.5 27.2,50 26.5,53.5 C20.5,53 19.5,43.5 26,37.5"
                    fill="none"
                    stroke="#2d2559"
                    strokeWidth="6.4"
                    strokeLinecap="round"
                  />
                  <path
                    d="M28.5,41 C27.8,45.5 27.2,50 26.5,53.5 C20.5,53 19.5,43.5 26,37.5"
                    fill="none"
                    stroke={`url(#${uid}-err)`}
                    strokeWidth="3.8"
                    strokeLinecap="round"
                  />
                  <path
                    d="M29,34 L35,31 L33,36 L41,33"
                    fill="none"
                    stroke="#e11d48"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="phasor-hub-c phasor-hub-spark"
                  />
                </g>
                {errBadge(53, 52)}
              </>
            )}

            {isWarning && (
              <>
                <circle
                  cx="36"
                  cy="36"
                  r="28"
                  fill="none"
                  stroke="#f59e0b"
                  strokeOpacity="0.45"
                  strokeWidth="1.3"
                  strokeDasharray="5 5"
                  className="phasor-hub-c phasor-hub-spin-step"
                />
                <circle cx="36" cy="36" r="26" fill={`url(#${uid}-aura-warn)`} />
                <g className="phasor-hub-c phasor-hub-warn-sway">
                  <ellipse
                    cx="36"
                    cy="36"
                    rx="22"
                    ry="9.5"
                    transform="rotate(-33 36 36)"
                    fill="none"
                    stroke={`url(#${uid}-warn)`}
                    strokeWidth="3.4"
                    strokeDasharray="6 5"
                    opacity="0.85"
                  />
                  <path
                    d="M27,54 C21,54 20,44 26,38 C32,32 45,25 46,18 C47,12 37,11 33,19 C29,27 29,40 27,54 Z"
                    fill="none"
                    stroke="#64748b"
                    strokeWidth="5.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity="0.55"
                  />
                  <path
                    d="M27,54 C21,54 20,44 26,38 C32,32 45,25 46,18 C47,12 37,11 33,19 C29,27 29,40 27,54 Z"
                    fill="none"
                    stroke={`url(#${uid}-warn)`}
                    strokeWidth="3.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </g>
                {warnBadge(53, 52)}
              </>
            )}
          </>
        )}

        {/* ── PRESET 2: Optical Laser Ribbon ── */}
        {activePreset === 'optical-ribbon' && (
          <>
            {isRunning && (
              <>
                <circle
                  cx="36"
                  cy="36"
                  r="24"
                  fill="none"
                  stroke={`url(#${uid}-laser-1)`}
                  strokeWidth="1.3"
                  className="phasor-hub-c phasor-hub-ripple"
                />
                <circle
                  cx="36"
                  cy="36"
                  r="28"
                  fill={`url(#${uid}-aura-run)`}
                  className="phasor-hub-c phasor-hub-pulse"
                />
                <g className="phasor-hub-c phasor-hub-spin-fast">
                  <circle
                    cx="36"
                    cy="36"
                    r="28.5"
                    fill="none"
                    stroke={`url(#${uid}-laser-1)`}
                    strokeOpacity="0.5"
                    strokeWidth="1.3"
                    strokeDasharray="18 10 4 10"
                    strokeLinecap="round"
                  />
                </g>
                <g className="phasor-hub-c phasor-hub-float">
                  <ellipse
                    cx="36"
                    cy="36"
                    rx="23"
                    ry="9.5"
                    transform="rotate(-32 36 36)"
                    fill="none"
                    stroke={`url(#${uid}-laser-1)`}
                    strokeWidth="4.5"
                    strokeOpacity="0.88"
                  />
                  <ellipse
                    cx="36"
                    cy="36"
                    rx="23"
                    ry="9.5"
                    transform="rotate(-32 36 36)"
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth="1.2"
                    strokeOpacity="0.7"
                  />
                  <path
                    d="M27,54 C20.5,53.5 19.5,43.5 26,37.5 C32.5,31.5 45.5,24.5 46.5,17.5 C47.2,11.5 36.8,10.5 32.8,18.8 C28.8,27 29.2,40 27,54 Z"
                    fill="none"
                    stroke={`url(#${uid}-laser-2)`}
                    strokeWidth="5.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M27,54 C20.5,53.5 19.5,43.5 26,37.5 C32.5,31.5 45.5,24.5 46.5,17.5 C47.2,11.5 36.8,10.5 32.8,18.8 C28.8,27 29.2,40 27,54 Z"
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeDasharray="18 102"
                    className="phasor-hub-flow"
                  />
                  <circle cx="34.5" cy="34.5" r="2.8" fill="#ffffff" opacity="0.92" />
                </g>
                <path
                  d="M55,14 Q55.8,17.2 59,18 Q55.8,18.8 55,22 Q54.2,18.8 51,18 Q54.2,17.2 55,14 Z"
                  fill="#0ea5e9"
                  className="phasor-hub-c phasor-hub-twinkle"
                />
                <path
                  d="M16,50 Q16.6,52.4 19,53 Q16.6,53.6 16,56 Q15.4,53.6 13,53 Q15.4,52.4 16,50 Z"
                  fill="#10b981"
                  className="phasor-hub-c phasor-hub-twinkle-2"
                />
              </>
            )}

            {isCompleted && (
              <>
                <circle
                  cx="36"
                  cy="36"
                  r="24"
                  fill="none"
                  stroke={`url(#${uid}-laser-1)`}
                  strokeWidth="1.2"
                  className="phasor-hub-c phasor-hub-ripple-soft"
                />
                <circle
                  cx="36"
                  cy="36"
                  r="27"
                  fill={`url(#${uid}-aura-done)`}
                  className="phasor-hub-c phasor-hub-pulse-gentle"
                />
                <circle
                  cx="36"
                  cy="36"
                  r="28.5"
                  fill="none"
                  stroke={`url(#${uid}-laser-1)`}
                  strokeOpacity="0.4"
                  strokeWidth="1.25"
                  strokeDasharray="18 10 4 10"
                  strokeLinecap="round"
                  className="phasor-hub-c phasor-hub-spin-cruise"
                />
                <g className="phasor-hub-c phasor-hub-float-slow">
                  <ellipse
                    cx="36"
                    cy="36"
                    rx="23"
                    ry="9.5"
                    transform="rotate(-32 36 36)"
                    fill="none"
                    stroke={`url(#${uid}-laser-1)`}
                    strokeWidth="4.4"
                    strokeOpacity="0.88"
                  />
                  <ellipse
                    cx="36"
                    cy="36"
                    rx="23"
                    ry="9.5"
                    transform="rotate(-32 36 36)"
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth="1.1"
                    strokeOpacity="0.65"
                  />
                  <path
                    d="M27,54 C20.5,53.5 19.5,43.5 26,37.5 C32.5,31.5 45.5,24.5 46.5,17.5 C47.2,11.5 36.8,10.5 32.8,18.8 C28.8,27 29.2,40 27,54 Z"
                    fill="none"
                    stroke={`url(#${uid}-laser-2)`}
                    strokeWidth="5.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M27,54 C20.5,53.5 19.5,43.5 26,37.5 C32.5,31.5 45.5,24.5 46.5,17.5 C47.2,11.5 36.8,10.5 32.8,18.8 C28.8,27 29.2,40 27,54 Z"
                    fill="none"
                    stroke="#ffffff"
                    strokeOpacity="0.88"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeDasharray="16 104"
                    className="phasor-hub-flow-cruise"
                  />
                  <circle
                    cx="34.5"
                    cy="34.5"
                    r="2.6"
                    fill="#ffffff"
                    opacity="0.88"
                    className="phasor-hub-c phasor-hub-pulse-gentle"
                  />
                </g>
                <path
                  d="M55,14 Q55.8,17.2 59,18 Q55.8,18.8 55,22 Q54.2,18.8 51,18 Q54.2,17.2 55,14 Z"
                  fill="#0ea5e9"
                  className="phasor-hub-c phasor-hub-twinkle-soft"
                />
                <path
                  d="M16,50 Q16.6,52.4 19,53 Q16.6,53.6 16,56 Q15.4,53.6 13,53 Q15.4,52.4 16,50 Z"
                  fill="#10b981"
                  className="phasor-hub-c phasor-hub-twinkle-soft-2"
                />
              </>
            )}

            {isFailed && (
              <>
                <circle
                  cx="36"
                  cy="36"
                  r="24"
                  fill="none"
                  stroke="#f43f5e"
                  strokeWidth="1.4"
                  className="phasor-hub-c phasor-hub-ripple-err"
                />
                <circle
                  cx="36"
                  cy="36"
                  r="27"
                  fill={`url(#${uid}-aura-err)`}
                  className="phasor-hub-c phasor-hub-err-pulse"
                />
                <circle
                  cx="36"
                  cy="36"
                  r="28"
                  fill="none"
                  stroke="#f43f5e"
                  strokeOpacity="0.48"
                  strokeWidth="1.4"
                  strokeDasharray="7 6"
                />
                <g className="phasor-hub-c phasor-hub-glitch">
                  <path
                    d="M39,28 C44,24 47,20 46.5,16.5 C45.8,11.5 36.5,11 33,18.5 C31.5,21.8 30.8,25.5 30.2,29.5"
                    fill="none"
                    stroke={`url(#${uid}-err)`}
                    strokeWidth="5.2"
                    strokeLinecap="round"
                  />
                  <path
                    d="M28.5,41 C27.8,45.5 27.2,50 26.5,53.5 C20.5,53 19.5,43.5 26,37.5"
                    fill="none"
                    stroke={`url(#${uid}-err)`}
                    strokeWidth="5.2"
                    strokeLinecap="round"
                  />
                  <path
                    d="M16,47 C13,44 15,38 22,33"
                    fill="none"
                    stroke="#fb7185"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                    opacity="0.72"
                  />
                  <path
                    d="M49,39 C56,34 59,28 56,24"
                    fill="none"
                    stroke="#fb923c"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                    opacity="0.72"
                  />
                  <path
                    d="M29,34 L35,31 L33,36 L41,33"
                    fill="none"
                    stroke="#e11d48"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="phasor-hub-c phasor-hub-spark"
                  />
                </g>
                {errBadge(53, 52)}
              </>
            )}

            {isWarning && (
              <>
                <circle
                  cx="36"
                  cy="36"
                  r="28"
                  fill="none"
                  stroke="#f59e0b"
                  strokeOpacity="0.45"
                  strokeWidth="1.3"
                  strokeDasharray="10 6"
                  className="phasor-hub-c phasor-hub-spin-step"
                />
                <circle cx="36" cy="36" r="26" fill={`url(#${uid}-aura-warn)`} />
                <g className="phasor-hub-c phasor-hub-warn-sway">
                  <ellipse
                    cx="36"
                    cy="36"
                    rx="22"
                    ry="9"
                    transform="rotate(-32 36 36)"
                    fill="none"
                    stroke={`url(#${uid}-warn)`}
                    strokeWidth="3.2"
                    strokeDasharray="6 5"
                    opacity="0.85"
                  />
                  <path
                    d="M27,54 C20.5,53.5 19.5,43.5 26,37.5 C32.5,31.5 45.5,24.5 46.5,17.5 C47.2,11.5 36.8,10.5 32.8,18.8 C28.8,27 29.2,40 27,54 Z"
                    fill="none"
                    stroke={`url(#${uid}-warn)`}
                    strokeWidth="4.4"
                    strokeLinecap="round"
                    opacity="0.88"
                  />
                </g>
                {warnBadge(53, 52)}
              </>
            )}
          </>
        )}

        {/* ── PRESET 3: Holographic Crest ── */}
        {activePreset === 'holo-crest' && (
          <>
            {isRunning && (
              <>
                <g className="phasor-hub-c phasor-hub-spin-fast">
                  <circle
                    cx="36"
                    cy="36"
                    r="31"
                    fill="none"
                    stroke="#94a3b8"
                    strokeOpacity="0.34"
                    strokeWidth="1"
                    strokeDasharray="2.5 4.5"
                  />
                  <circle
                    cx="67"
                    cy="36"
                    r="3.3"
                    fill="#86efac"
                    stroke="#2d2559"
                    strokeWidth="1.1"
                  />
                  <path
                    d="M18,9 L19.6,12.5 L23.5,13 L20.5,15.5 L21.4,19.3 L18,17.4 L14.6,19.3 L15.5,15.5 L12.5,13 L16.4,12.5 Z"
                    fill="#7dd3fc"
                    stroke="#2d2559"
                    strokeWidth="1"
                    strokeLinejoin="round"
                  />
                  <circle
                    cx="19"
                    cy="61"
                    r="2.9"
                    fill="#c4b5fd"
                    stroke="#2d2559"
                    strokeWidth="1.1"
                  />
                </g>
                <rect
                  x="13"
                  y="13"
                  width="46"
                  height="46"
                  rx="14"
                  fill={`url(#${uid}-crest-bg)`}
                  stroke="#2d2559"
                  strokeWidth="1.8"
                />
                <rect
                  x="15.5"
                  y="15.5"
                  width="41"
                  height="41"
                  rx="11.5"
                  fill="none"
                  stroke={`url(#${uid}-crest-bezel)`}
                  strokeWidth="1.8"
                  strokeDasharray="32 18"
                  className="phasor-hub-flow"
                />
                <g className="phasor-hub-c phasor-hub-float">
                  <ellipse
                    cx="36"
                    cy="36"
                    rx="15"
                    ry="6.2"
                    transform="rotate(-32 36 36)"
                    fill="none"
                    stroke="#2d2559"
                    strokeWidth="4.4"
                  />
                  <ellipse
                    cx="36"
                    cy="36"
                    rx="15"
                    ry="6.2"
                    transform="rotate(-32 36 36)"
                    fill="none"
                    stroke={`url(#${uid}-pastel-1)`}
                    strokeWidth="2.5"
                  />
                  <path
                    d="M30,48 C25.5,47.5 25,40.5 29.5,36.5 C34,32.5 42.5,27.5 43,23 C43.5,19 36.8,18.2 34.2,23.8 C31.5,29.5 31.8,38.5 30,48 Z"
                    fill="none"
                    stroke="#2d2559"
                    strokeWidth="4.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M30,48 C25.5,47.5 25,40.5 29.5,36.5 C34,32.5 42.5,27.5 43,23 C43.5,19 36.8,18.2 34.2,23.8 C31.5,29.5 31.8,38.5 30,48 Z"
                    fill="none"
                    stroke={`url(#${uid}-pastel-2)`}
                    strokeWidth="2.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M30,48 C25.5,47.5 25,40.5 29.5,36.5 C34,32.5 42.5,27.5 43,23 C43.5,19 36.8,18.2 34.2,23.8 C31.5,29.5 31.8,38.5 30,48 Z"
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth="1.3"
                    strokeLinecap="round"
                    strokeDasharray="10 70"
                    className="phasor-hub-flow"
                  />
                </g>
              </>
            )}

            {isCompleted && (
              <>
                <g className="phasor-hub-c phasor-hub-spin-cruise">
                  <circle
                    cx="36"
                    cy="36"
                    r="31"
                    fill="none"
                    stroke="#94a3b8"
                    strokeOpacity="0.3"
                    strokeWidth="1"
                    strokeDasharray="2.5 4.5"
                  />
                  <circle
                    cx="67"
                    cy="36"
                    r="3.3"
                    fill="#86efac"
                    stroke="#2d2559"
                    strokeWidth="1.1"
                  />
                  <path
                    d="M18,9 L19.6,12.5 L23.5,13 L20.5,15.5 L21.4,19.3 L18,17.4 L14.6,19.3 L15.5,15.5 L12.5,13 L16.4,12.5 Z"
                    fill="#7dd3fc"
                    stroke="#2d2559"
                    strokeWidth="1"
                    strokeLinejoin="round"
                  />
                  <circle
                    cx="19"
                    cy="61"
                    r="2.9"
                    fill="#c4b5fd"
                    stroke="#2d2559"
                    strokeWidth="1.1"
                  />
                </g>
                <rect
                  x="13"
                  y="13"
                  width="46"
                  height="46"
                  rx="14"
                  fill={`url(#${uid}-crest-bg)`}
                  stroke="#2d2559"
                  strokeWidth="1.8"
                />
                <rect
                  x="15.5"
                  y="15.5"
                  width="41"
                  height="41"
                  rx="11.5"
                  fill="none"
                  stroke={`url(#${uid}-crest-bezel)`}
                  strokeWidth="1.65"
                  strokeDasharray="32 18"
                  className="phasor-hub-flow-cruise"
                />
                <g className="phasor-hub-c phasor-hub-float-slow">
                  <ellipse
                    cx="36"
                    cy="36"
                    rx="15"
                    ry="6.2"
                    transform="rotate(-32 36 36)"
                    fill="none"
                    stroke="#2d2559"
                    strokeWidth="4.4"
                  />
                  <ellipse
                    cx="36"
                    cy="36"
                    rx="15"
                    ry="6.2"
                    transform="rotate(-32 36 36)"
                    fill="none"
                    stroke={`url(#${uid}-pastel-1)`}
                    strokeWidth="2.5"
                  />
                  <path
                    d="M30,48 C25.5,47.5 25,40.5 29.5,36.5 C34,32.5 42.5,27.5 43,23 C43.5,19 36.8,18.2 34.2,23.8 C31.5,29.5 31.8,38.5 30,48 Z"
                    fill="none"
                    stroke="#2d2559"
                    strokeWidth="4.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M30,48 C25.5,47.5 25,40.5 29.5,36.5 C34,32.5 42.5,27.5 43,23 C43.5,19 36.8,18.2 34.2,23.8 C31.5,29.5 31.8,38.5 30,48 Z"
                    fill="none"
                    stroke={`url(#${uid}-pastel-2)`}
                    strokeWidth="2.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </g>
              </>
            )}

            {isFailed && (
              <>
                <rect
                  x="10"
                  y="10"
                  width="52"
                  height="52"
                  rx="16.5"
                  fill="none"
                  stroke="#f43f5e"
                  strokeWidth="1.5"
                  className="phasor-hub-c phasor-hub-ripple-err"
                />
                <rect
                  x="10"
                  y="10"
                  width="52"
                  height="52"
                  rx="16.5"
                  fill="none"
                  stroke="#f43f5e"
                  strokeOpacity="0.45"
                  strokeWidth="1.4"
                  strokeDasharray="7 5"
                  className="phasor-hub-c phasor-hub-err-pulse"
                />
                <g className="phasor-hub-c phasor-hub-glitch">
                  <rect
                    x="13"
                    y="13"
                    width="46"
                    height="46"
                    rx="14"
                    fill="#fff1f2"
                    stroke="#9f1239"
                    strokeWidth="1.8"
                  />
                  <rect
                    x="15.5"
                    y="15.5"
                    width="41"
                    height="41"
                    rx="11.5"
                    fill="none"
                    stroke="#f43f5e"
                    strokeWidth="1.5"
                    strokeDasharray="16 8"
                  />
                  <path
                    d="M38,31 C42,27.5 44,24 43.2,21.5 C42.5,18.2 36.5,18 34.2,23 C33,25.5 32.5,28 32,31"
                    fill="none"
                    stroke="#9f1239"
                    strokeWidth="4.4"
                    strokeLinecap="round"
                  />
                  <path
                    d="M38,31 C42,27.5 44,24 43.2,21.5 C42.5,18.2 36.5,18 34.2,23 C33,25.5 32.5,28 32,31"
                    fill="none"
                    stroke={`url(#${uid}-err)`}
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                  <path
                    d="M30.8,40.5 C30.2,43.5 29.8,46.2 29.2,48.5 C25,48 24.5,41.5 29,37.2"
                    fill="none"
                    stroke="#9f1239"
                    strokeWidth="4.4"
                    strokeLinecap="round"
                  />
                  <path
                    d="M30.8,40.5 C30.2,43.5 29.8,46.2 29.2,48.5 C25,48 24.5,41.5 29,37.2"
                    fill="none"
                    stroke={`url(#${uid}-err)`}
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                  <path
                    d="M30,35.5 L35.5,33 L34,37.5 L41,35"
                    fill="none"
                    stroke="#e11d48"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="phasor-hub-c phasor-hub-spark"
                  />
                </g>
                {errBadge(55, 54)}
              </>
            )}

            {isWarning && (
              <>
                <g className="phasor-hub-c phasor-hub-warn-sway">
                  <rect
                    x="13"
                    y="13"
                    width="46"
                    height="46"
                    rx="14"
                    fill="#fffbeb"
                    stroke="#b45309"
                    strokeWidth="1.7"
                    strokeDasharray="10 4"
                    className="phasor-hub-warn-dash"
                  />
                  <path
                    d="M30,48 C25.5,47.5 25,40.5 29.5,36.5 C34,32.5 42.5,27.5 43,23 C43.5,19 36.8,18.2 34.2,23.8 C31.5,29.5 31.8,38.5 30,48 Z"
                    fill="none"
                    stroke={`url(#${uid}-warn)`}
                    strokeWidth="3.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </g>
                {warnBadge(55, 54)}
              </>
            )}
          </>
        )}

        {/* ── PRESET 4: Twin-Planet Möbius Ribbon ── */}
        {activePreset === 'ribbon-halo' && (
          <>
            {isCompleted && (
              <circle
                cx="36"
                cy="36"
                r="24"
                fill="none"
                stroke="#34d399"
                strokeWidth="1.2"
                className="phasor-hub-c phasor-hub-ripple-soft"
              />
            )}
            {isFailed && (
              <circle
                cx="36"
                cy="36"
                r="24"
                fill="none"
                stroke="#f43f5e"
                strokeWidth="1.4"
                className="phasor-hub-c phasor-hub-ripple-err"
              />
            )}
            <circle
              cx="36"
              cy="36"
              r="28.5"
              fill={
                isFailed
                  ? `url(#${uid}-aura-err)`
                  : isWarning
                    ? `url(#${uid}-aura-warn)`
                    : isCompleted
                      ? `url(#${uid}-aura-done)`
                      : `url(#${uid}-aura-run)`
              }
              className={`phasor-hub-c ${
                isRunning
                  ? 'phasor-hub-pulse'
                  : isCompleted
                    ? 'phasor-hub-pulse-gentle'
                    : isFailed
                      ? 'phasor-hub-err-pulse'
                      : ''
              }`}
            />
            <g
              className={`phasor-hub-c ${
                isRunning
                  ? 'phasor-hub-spin-fast'
                  : isCompleted
                    ? 'phasor-hub-spin-cruise'
                    : isWarning
                      ? 'phasor-hub-spin-step'
                      : ''
              }`}
            >
              <circle
                cx="36"
                cy="36"
                r="28"
                fill="none"
                stroke={isFailed ? '#f43f5e' : isWarning ? '#f59e0b' : '#2d2559'}
                strokeOpacity={isFailed || isWarning ? '0.45' : '0.3'}
                strokeWidth="1.2"
                strokeDasharray={isFailed ? '6 5' : '2.5 4.5'}
              />
              <circle
                cx="8.5"
                cy="36"
                r="4.5"
                fill={isFailed ? '#fda4af' : isWarning ? '#fde68a' : '#a7f3d0'}
                stroke={isFailed ? '#881337' : isWarning ? '#92400e' : '#2d2559'}
                strokeWidth="1.5"
              />
              <circle cx="7.2" cy="34.5" r="1.15" fill="#ffffff" opacity="0.85" />
              <circle
                cx="63.5"
                cy="36"
                r="4.5"
                fill={isFailed ? '#fdba74' : isWarning ? '#fcd34d' : '#c4b5fd'}
                stroke={isFailed ? '#881337' : isWarning ? '#92400e' : '#2d2559'}
                strokeWidth="1.5"
              />
              <circle cx="62.2" cy="34.5" r="1.15" fill="#ffffff" opacity="0.85" />
            </g>
            <g
              className={`phasor-hub-c ${
                isRunning
                  ? 'phasor-hub-float'
                  : isCompleted
                    ? 'phasor-hub-float-slow'
                    : isFailed
                      ? 'phasor-hub-glitch'
                      : 'phasor-hub-warn-sway'
              }`}
            >
              <path
                d="M15,45 C19,31 28,28 36,36 C44,44 53,41 57,27"
                fill="none"
                stroke={isFailed ? '#881337' : isWarning ? '#64748b' : '#2d2559'}
                strokeWidth="6"
                strokeLinecap="round"
                opacity={isWarning ? '0.55' : '1'}
              />
              <path
                d="M15,45 C19,31 28,28 36,36 C44,44 53,41 57,27"
                fill="none"
                stroke={
                  isFailed
                    ? `url(#${uid}-err)`
                    : isWarning
                      ? `url(#${uid}-warn)`
                      : `url(#${uid}-pastel-1)`
                }
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeDasharray={isWarning ? '6 4' : undefined}
              />
              <path
                d="M27,54 C21,54 20,44 26,38 C32,32 45,25 46,18 C47,12 37,11 33,19 C29,27 29,40 27,54 Z"
                fill="none"
                stroke={isFailed ? '#881337' : isWarning ? '#64748b' : '#2d2559'}
                strokeWidth="6.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={isWarning ? '0.55' : '1'}
              />
              <path
                d="M27,54 C21,54 20,44 26,38 C32,32 45,25 46,18 C47,12 37,11 33,19 C29,27 29,40 27,54 Z"
                fill="none"
                stroke={
                  isFailed
                    ? `url(#${uid}-err)`
                    : isWarning
                      ? `url(#${uid}-warn)`
                      : `url(#${uid}-laser-1)`
                }
                strokeWidth="3.9"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {(isRunning || isCompleted) && (
                <path
                  d="M27,54 C21,54 20,44 26,38 C32,32 45,25 46,18 C47,12 37,11 33,19 C29,27 29,40 27,54 Z"
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeDasharray="14 106"
                  className={isRunning ? 'phasor-hub-flow' : 'phasor-hub-flow-cruise'}
                />
              )}
              {isFailed && (
                <path
                  d="M29,34 L35,31 L33,36 L41,33"
                  fill="none"
                  stroke="#e11d48"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  className="phasor-hub-c phasor-hub-spark"
                />
              )}
            </g>
            {(isRunning || isCompleted) && (
              <>
                <path
                  d="M53,13 Q53.8,16.4 57,17.2 Q53.8,18 53,21.4 Q52.2,18 49,17.2 Q52.2,16.4 53,13 Z"
                  fill="#fef0c7"
                  stroke="#2d2559"
                  strokeWidth="0.9"
                  className={`phasor-hub-c ${isRunning ? 'phasor-hub-twinkle' : 'phasor-hub-twinkle-soft'}`}
                />
                <path
                  d="M18,52 Q18.6,54.4 21,55 Q18.6,55.6 18,58 Q17.4,55.6 15,55 Q17.4,54.4 18,52 Z"
                  fill="#bae6fd"
                  stroke="#2d2559"
                  strokeWidth="0.85"
                  className={`phasor-hub-c ${isRunning ? 'phasor-hub-twinkle-2' : 'phasor-hub-twinkle-soft-2'}`}
                />
              </>
            )}
            {isFailed && errBadge(54, 53)}
            {isWarning && warnBadge(54, 53)}
          </>
        )}

        {/* ── PRESET 5: Prism Crystal ── */}
        {activePreset === 'prism-crystal' && (
          <>
            {isCompleted && (
              <circle
                cx="36"
                cy="36"
                r="24"
                fill="none"
                stroke="#34d399"
                strokeWidth="1.2"
                className="phasor-hub-c phasor-hub-ripple-soft"
              />
            )}
            {isFailed && (
              <circle
                cx="36"
                cy="36"
                r="24"
                fill="none"
                stroke="#f43f5e"
                strokeWidth="1.4"
                className="phasor-hub-c phasor-hub-ripple-err"
              />
            )}
            <circle
              cx="36"
              cy="36"
              r="29"
              fill={
                isFailed
                  ? `url(#${uid}-aura-err)`
                  : isWarning
                    ? `url(#${uid}-aura-warn)`
                    : isCompleted
                      ? `url(#${uid}-aura-done)`
                      : `url(#${uid}-aura-run)`
              }
              className={`phasor-hub-c ${
                isRunning
                  ? 'phasor-hub-pulse'
                  : isCompleted
                    ? 'phasor-hub-pulse-gentle'
                    : isFailed
                      ? 'phasor-hub-err-pulse'
                      : ''
              }`}
            />
            <g
              className={`phasor-hub-c ${
                isRunning
                  ? 'phasor-hub-spin-fast'
                  : isCompleted
                    ? 'phasor-hub-spin-cruise'
                    : isWarning
                      ? 'phasor-hub-spin-step'
                      : ''
              }`}
            >
              <circle
                cx="36"
                cy="36"
                r="28"
                fill="none"
                stroke={isFailed ? '#f43f5e' : isWarning ? '#f59e0b' : '#6366f1'}
                strokeOpacity={isFailed || isWarning ? '0.45' : '0.35'}
                strokeWidth="1.2"
                strokeDasharray={isFailed ? '6 5' : '3 5'}
                strokeLinecap="round"
              />
              {(isRunning || isCompleted) && (
                <>
                  <circle cx="64" cy="36" r="2.1" fill="#38bdf8" />
                  <circle cx="8" cy="36" r="1.8" fill="#34d399" />
                </>
              )}
            </g>
            <g
              className={`phasor-hub-c ${
                isRunning
                  ? 'phasor-hub-float'
                  : isCompleted
                    ? 'phasor-hub-float-slow'
                    : isFailed
                      ? 'phasor-hub-glitch'
                      : 'phasor-hub-warn-sway'
              }`}
            >
              <polygon
                points="36,11 55,36 36,61 17,36"
                fill={isFailed ? '#fff1f2' : isWarning ? '#fffbeb' : `url(#${uid}-pastel-1)`}
                fillOpacity={isFailed || isWarning ? '0.92' : '0.35'}
                stroke={isFailed ? '#9f1239' : isWarning ? '#b45309' : '#2d2559'}
                strokeWidth="2"
                strokeLinejoin="round"
              />
              <path
                d="M36,11 L43,36 L36,61 M36,11 L29,36 L36,61 M17,36 L55,36"
                fill="none"
                stroke={
                  isFailed
                    ? `url(#${uid}-err)`
                    : isWarning
                      ? `url(#${uid}-warn)`
                      : `url(#${uid}-laser-1)`
                }
                strokeWidth="1.6"
                strokeLinejoin="round"
                strokeDasharray={isWarning ? '4 3' : undefined}
                className={isWarning ? 'phasor-hub-warn-dash' : undefined}
              />
              {(isRunning || isCompleted) && (
                <polygon
                  points="36,11 55,36 36,61 17,36"
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth="1.6"
                  strokeDasharray="18 102"
                  className={isRunning ? 'phasor-hub-flow' : 'phasor-hub-flow-cruise'}
                />
              )}
              {isFailed ? (
                <path
                  d="M27,32 L34,35 L31,39 L43,35"
                  fill="none"
                  stroke="#e11d48"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="phasor-hub-c phasor-hub-spark"
                />
              ) : (
                <polygon
                  points="36,26 42,36 36,46 30,36"
                  fill={isWarning ? `url(#${uid}-warn)` : `url(#${uid}-laser-1)`}
                  fillOpacity="0.84"
                  className={`phasor-hub-c ${isRunning ? 'phasor-hub-pulse' : 'phasor-hub-pulse-gentle'}`}
                />
              )}
            </g>
            {(isRunning || isCompleted) && (
              <path
                d="M55,14 Q55.8,17.2 59,18 Q55.8,18.8 55,22 Q54.2,18.8 51,18 Q54.2,17.2 55,14 Z"
                fill="#fef0c7"
                stroke="#2d2559"
                strokeWidth="0.8"
                className={`phasor-hub-c ${isRunning ? 'phasor-hub-twinkle' : 'phasor-hub-twinkle-soft'}`}
              />
            )}
            {isFailed && errBadge(55, 54)}
            {isWarning && warnBadge(55, 54)}
          </>
        )}

        {/* ── PRESET 6: Quantum Gyro ── */}
        {activePreset === 'quantum-gyro' && (
          <>
            {isCompleted && (
              <circle
                cx="36"
                cy="36"
                r="24"
                fill="none"
                stroke={`url(#${uid}-laser-1)`}
                strokeWidth="1.2"
                className="phasor-hub-c phasor-hub-ripple-soft"
              />
            )}
            {isFailed && (
              <circle
                cx="36"
                cy="36"
                r="24"
                fill="none"
                stroke="#f43f5e"
                strokeWidth="1.4"
                className="phasor-hub-c phasor-hub-ripple-err"
              />
            )}
            <circle
              cx="36"
              cy="36"
              r="28"
              fill={
                isFailed
                  ? `url(#${uid}-aura-err)`
                  : isWarning
                    ? `url(#${uid}-aura-warn)`
                    : isCompleted
                      ? `url(#${uid}-aura-done)`
                      : `url(#${uid}-aura-run)`
              }
              className={`phasor-hub-c ${
                isRunning
                  ? 'phasor-hub-pulse'
                  : isCompleted
                    ? 'phasor-hub-pulse-gentle'
                    : isFailed
                      ? 'phasor-hub-err-pulse'
                      : ''
              }`}
            />
            <g
              className={`phasor-hub-c ${isFailed ? 'phasor-hub-glitch' : isWarning ? 'phasor-hub-warn-sway' : ''}`}
            >
              <g
                className={`phasor-hub-c ${
                  isRunning
                    ? 'phasor-hub-spin-fast'
                    : isCompleted
                      ? 'phasor-hub-spin-cruise'
                      : isWarning
                        ? 'phasor-hub-spin-step'
                        : ''
                }`}
              >
                <ellipse
                  cx="36"
                  cy="36"
                  rx="25"
                  ry="10.5"
                  transform="rotate(-30 36 36)"
                  fill="none"
                  stroke={
                    isFailed
                      ? `url(#${uid}-err)`
                      : isWarning
                        ? `url(#${uid}-warn)`
                        : `url(#${uid}-laser-1)`
                  }
                  strokeWidth="2.4"
                  strokeDasharray={isFailed || isWarning ? '14 8' : undefined}
                />
                {(isRunning || isCompleted) && (
                  <>
                    <ellipse
                      cx="36"
                      cy="36"
                      rx="25"
                      ry="10.5"
                      transform="rotate(-30 36 36)"
                      fill="none"
                      stroke="#ffffff"
                      strokeWidth="1.5"
                      strokeDasharray="14 106"
                      className={isRunning ? 'phasor-hub-flow' : 'phasor-hub-flow-cruise'}
                    />
                    <circle
                      cx="57.6"
                      cy="23.5"
                      r="2.6"
                      fill="#38bdf8"
                      stroke="#ffffff"
                      strokeWidth="0.9"
                    />
                  </>
                )}
              </g>
              <g
                className={`phasor-hub-c ${
                  isRunning
                    ? 'phasor-hub-spin-ccw-med'
                    : isCompleted
                      ? 'phasor-hub-spin-ccw-cruise'
                      : ''
                }`}
              >
                <ellipse
                  cx="36"
                  cy="36"
                  rx="25"
                  ry="10.5"
                  transform="rotate(30 36 36)"
                  fill="none"
                  stroke={isFailed ? '#fb7185' : isWarning ? '#f59e0b' : `url(#${uid}-laser-2)`}
                  strokeWidth="2.4"
                  strokeDasharray={isFailed || isWarning ? '10 8' : undefined}
                />
                {(isRunning || isCompleted) && (
                  <circle
                    cx="14.4"
                    cy="23.5"
                    r="2.4"
                    fill="#10b981"
                    stroke="#ffffff"
                    strokeWidth="0.9"
                  />
                )}
              </g>
              <ellipse
                cx="36"
                cy="36"
                rx="10.5"
                ry="24"
                fill="none"
                stroke={
                  isFailed
                    ? `url(#${uid}-err)`
                    : isWarning
                      ? `url(#${uid}-warn)`
                      : `url(#${uid}-laser-1)`
                }
                strokeOpacity="0.45"
                strokeWidth="1.6"
                strokeDasharray={isWarning ? '5 4' : '22 10'}
                className={
                  isRunning
                    ? 'phasor-hub-flow'
                    : isCompleted
                      ? 'phasor-hub-flow-cruise'
                      : isWarning
                        ? 'phasor-hub-warn-dash'
                        : undefined
                }
              />
              {isFailed ? (
                <path
                  d="M29,34 L35,31 L33,37 L42,33"
                  fill="none"
                  stroke="#e11d48"
                  strokeWidth="2.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="phasor-hub-c phasor-hub-spark"
                />
              ) : (
                <>
                  <circle
                    cx="36"
                    cy="36"
                    r="6.2"
                    fill={isWarning ? `url(#${uid}-warn)` : `url(#${uid}-laser-1)`}
                    className={`phasor-hub-c ${isRunning ? 'phasor-hub-pulse' : 'phasor-hub-pulse-gentle'}`}
                  />
                  <circle cx="34.5" cy="34.5" r="2.1" fill="#ffffff" opacity="0.9" />
                </>
              )}
            </g>
            {isFailed && errBadge(55, 54)}
            {isWarning && warnBadge(55, 54)}
          </>
        )}

        {/* ── PRESET 7: Aurora Lotus ── */}
        {activePreset === 'aurora-lotus' && (
          <>
            {isCompleted && (
              <circle
                cx="36"
                cy="36"
                r="24"
                fill="none"
                stroke="#34d399"
                strokeWidth="1.2"
                className="phasor-hub-c phasor-hub-ripple-soft"
              />
            )}
            {isFailed && (
              <circle
                cx="36"
                cy="36"
                r="24"
                fill="none"
                stroke="#f43f5e"
                strokeWidth="1.4"
                className="phasor-hub-c phasor-hub-ripple-err"
              />
            )}
            <circle
              cx="36"
              cy="36"
              r="29"
              fill={
                isFailed
                  ? `url(#${uid}-aura-err)`
                  : isWarning
                    ? `url(#${uid}-aura-warn)`
                    : isCompleted
                      ? `url(#${uid}-aura-done)`
                      : `url(#${uid}-aura-run)`
              }
              className={`phasor-hub-c ${
                isRunning
                  ? 'phasor-hub-pulse'
                  : isCompleted
                    ? 'phasor-hub-pulse-gentle'
                    : isFailed
                      ? 'phasor-hub-err-pulse'
                      : ''
              }`}
            />
            <g
              className={`phasor-hub-c ${
                isRunning
                  ? 'phasor-hub-spin-med'
                  : isCompleted
                    ? 'phasor-hub-spin-cruise'
                    : isFailed
                      ? 'phasor-hub-glitch'
                      : 'phasor-hub-spin-step'
              }`}
            >
              {[0, 60, 120, 180, 240, 300].map((deg, idx) => {
                const fill =
                  idx % 2 === 0
                    ? isFailed
                      ? '#fb7185'
                      : isWarning
                        ? '#fbbf24'
                        : `url(#${uid}-laser-1)`
                    : isFailed
                      ? '#fb923c'
                      : isWarning
                        ? '#f59e0b'
                        : `url(#${uid}-laser-2)`;
                return (
                  <ellipse
                    key={deg}
                    cx="36"
                    cy="22"
                    rx="7"
                    ry="13"
                    transform={`rotate(${deg} 36 36)`}
                    fill={fill}
                    fillOpacity={isFailed ? '0.28' : isWarning ? '0.22' : '0.32'}
                    stroke={fill}
                    strokeWidth="1.2"
                    strokeDasharray={isWarning ? '4 3' : undefined}
                  />
                );
              })}
            </g>
            <g
              className={`phasor-hub-c ${
                isRunning
                  ? 'phasor-hub-spin-ccw-med'
                  : isCompleted
                    ? 'phasor-hub-spin-ccw-cruise'
                    : isWarning
                      ? 'phasor-hub-warn-sway'
                      : ''
              }`}
            >
              {[30, 150, 270].map((deg) => (
                <ellipse
                  key={deg}
                  cx="36"
                  cy="27"
                  rx="4.6"
                  ry="8.5"
                  transform={`rotate(${deg} 36 36)`}
                  fill="#ffffff"
                  fillOpacity="0.55"
                  stroke={isFailed ? '#fb7185' : isWarning ? '#f59e0b' : `url(#${uid}-laser-1)`}
                  strokeWidth="1.1"
                />
              ))}
            </g>
            {isFailed ? (
              <path
                d="M29,34 L35,31 L33,37 L42,33"
                fill="none"
                stroke="#e11d48"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="phasor-hub-c phasor-hub-spark"
              />
            ) : (
              <circle
                cx="36"
                cy="36"
                r="5.5"
                fill="#ffffff"
                stroke={isWarning ? '#f59e0b' : `url(#${uid}-laser-1)`}
                strokeWidth="2"
                className={`phasor-hub-c ${isRunning ? 'phasor-hub-pulse' : 'phasor-hub-pulse-gentle'}`}
              />
            )}
            {(isRunning || isCompleted) && (
              <>
                <circle
                  cx="59"
                  cy="18"
                  r="1.9"
                  fill="#38bdf8"
                  className={`phasor-hub-c ${isRunning ? 'phasor-hub-twinkle' : 'phasor-hub-twinkle-soft'}`}
                />
                <circle
                  cx="13"
                  cy="54"
                  r="1.8"
                  fill="#10b981"
                  className={`phasor-hub-c ${isRunning ? 'phasor-hub-twinkle-2' : 'phasor-hub-twinkle-soft-2'}`}
                />
              </>
            )}
            {isFailed && errBadge(55, 54)}
            {isWarning && warnBadge(55, 54)}
          </>
        )}

        {/* ── PRESET 8: Neural Constellation ── */}
        {activePreset === 'neural-constellation' && (
          <>
            {isCompleted && (
              <circle
                cx="36"
                cy="36"
                r="24"
                fill="none"
                stroke="#34d399"
                strokeWidth="1.2"
                className="phasor-hub-c phasor-hub-ripple-soft"
              />
            )}
            {isFailed && (
              <circle
                cx="36"
                cy="36"
                r="24"
                fill="none"
                stroke="#f43f5e"
                strokeWidth="1.4"
                className="phasor-hub-c phasor-hub-ripple-err"
              />
            )}
            <circle
              cx="36"
              cy="36"
              r="28"
              fill={
                isFailed
                  ? `url(#${uid}-aura-err)`
                  : isWarning
                    ? `url(#${uid}-aura-warn)`
                    : isCompleted
                      ? `url(#${uid}-aura-done)`
                      : `url(#${uid}-aura-run)`
              }
              className={`phasor-hub-c ${
                isRunning
                  ? 'phasor-hub-pulse'
                  : isCompleted
                    ? 'phasor-hub-pulse-gentle'
                    : isFailed
                      ? 'phasor-hub-err-pulse'
                      : ''
              }`}
            />
            <g
              className={`phasor-hub-c ${
                isRunning
                  ? 'phasor-hub-spin-med'
                  : isCompleted
                    ? 'phasor-hub-spin-cruise'
                    : isFailed
                      ? 'phasor-hub-glitch'
                      : 'phasor-hub-spin-step'
              }`}
            >
              <path
                d="M36,11 L57.5,23.5 L57.5,48.5 L36,61 L14.5,48.5 L14.5,23.5 Z"
                fill="none"
                stroke={
                  isFailed
                    ? `url(#${uid}-err)`
                    : isWarning
                      ? `url(#${uid}-warn)`
                      : `url(#${uid}-laser-1)`
                }
                strokeOpacity="0.28"
                strokeWidth="1.2"
                strokeDasharray={isFailed || isWarning ? '6 5' : undefined}
              />
              {(
                [
                  [36, 11, '#10b981'],
                  [57.5, 23.5, '#38bdf8'],
                  [57.5, 48.5, '#818cf8'],
                  [36, 61, '#c084fc'],
                  [14.5, 48.5, '#38bdf8'],
                  [14.5, 23.5, '#34d399']
                ] as const
              ).map(([x, y, col], idx) => {
                const broken = isFailed && (idx === 1 || idx === 4);
                return (
                  <g key={idx}>
                    {broken ? (
                      <line
                        x1="36"
                        y1="36"
                        x2={36 + (x - 36) * 0.45}
                        y2={36 + (y - 36) * 0.45}
                        stroke="#f43f5e"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                      />
                    ) : (
                      <line
                        x1="36"
                        y1="36"
                        x2={x}
                        y2={y}
                        stroke={
                          isFailed
                            ? `url(#${uid}-err)`
                            : isWarning
                              ? `url(#${uid}-warn)`
                              : `url(#${uid}-laser-1)`
                        }
                        strokeOpacity="0.55"
                        strokeWidth="1.6"
                        strokeDasharray={isWarning ? '3 3' : '5 3'}
                        className={
                          isRunning
                            ? 'phasor-hub-flow'
                            : isCompleted
                              ? 'phasor-hub-flow-cruise'
                              : isWarning
                                ? 'phasor-hub-warn-dash'
                                : undefined
                        }
                      />
                    )}
                    <circle
                      cx={x}
                      cy={y}
                      r="3.2"
                      fill={isFailed ? '#fb7185' : isWarning ? '#f59e0b' : col}
                      stroke="#ffffff"
                      strokeWidth="1.2"
                      className={
                        isRunning
                          ? `phasor-hub-c ${idx % 2 === 0 ? 'phasor-hub-twinkle' : 'phasor-hub-twinkle-2'}`
                          : isCompleted
                            ? `phasor-hub-c ${idx % 2 === 0 ? 'phasor-hub-twinkle-soft' : 'phasor-hub-twinkle-soft-2'}`
                            : undefined
                      }
                    />
                  </g>
                );
              })}
            </g>
            <polygon
              points="36,26 44.5,31 44.5,41 36,46 27.5,41 27.5,31"
              fill={isFailed ? '#fff1f2' : isWarning ? '#fffbeb' : '#ffffff'}
              stroke={
                isFailed
                  ? `url(#${uid}-err)`
                  : isWarning
                    ? `url(#${uid}-warn)`
                    : `url(#${uid}-laser-1)`
              }
              strokeWidth="2.2"
              strokeLinejoin="round"
              className={`phasor-hub-c ${
                isRunning
                  ? 'phasor-hub-pulse'
                  : isCompleted
                    ? 'phasor-hub-pulse-gentle'
                    : isFailed
                      ? 'phasor-hub-glitch'
                      : 'phasor-hub-warn-sway'
              }`}
            />
            {isFailed ? (
              <path
                d="M31,34 L36,32 L34,37 L41,35"
                fill="none"
                stroke="#e11d48"
                strokeWidth="2"
                strokeLinecap="round"
                className="phasor-hub-c phasor-hub-spark"
              />
            ) : (
              <circle
                cx="36"
                cy="36"
                r="3.4"
                fill={isWarning ? `url(#${uid}-warn)` : `url(#${uid}-laser-1)`}
              />
            )}
            {isFailed && errBadge(55, 54)}
            {isWarning && warnBadge(55, 54)}
          </>
        )}
      </svg>
    </div>
  );
}
