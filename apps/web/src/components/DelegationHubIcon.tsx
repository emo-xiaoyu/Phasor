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
    descZh: '提取项目图标核心莫比乌斯 P 丝带与星芒，执行时流光运转、完成后原色静止、失败时失相断裂。',
    descEn: 'Signature Möbius-P ribbon and sparkles: animated while running, calm original colors when done, fractured on failure.'
  },
  {
    id: 'optical-ribbon',
    nameZh: '光学液态结',
    nameEn: 'Optical Laser',
    badgeZh: '流光炫酷',
    badgeEn: 'Optical',
    descZh: '无描边青绿→天蓝→紫罗兰高饱和激光丝带，执行时脉冲流转、完成后原色静置。',
    descEn: 'Borderless optical laser knot: pulsing beam while running, serene static original palette when done.'
  },
  {
    id: 'holo-crest',
    nameZh: '全息星盘徽章',
    nameEn: 'Holo Crest',
    badgeZh: '圆角方徽',
    badgeEn: 'Crest',
    descZh: '延续 App 图标圆角方框轮廓，内嵌莫比乌斯相位结、执行时外圈卫星环绕运转。',
    descEn: 'App-icon squircle crest housing the Möbius-P ribbon with orbiting satellites while active.'
  },
  {
    id: 'portal-gate',
    nameZh: '星门穿梭舱',
    nameEn: 'Portal Gate',
    badgeZh: '深邃方徽',
    badgeEn: 'Portal',
    descZh: '深靛蓝星门舱内嵌幻彩光弧，执行时星门旋涡流转、完成后原色静止、失败变深红裂隙。',
    descEn: 'Deep indigo portal with holographic arcs: swirling when active, still when complete, crimson breach on failure.'
  }
];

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

  const isRunning = state === 'running';
  const isCompleted = state === 'completed';
  const isFailed = state === 'failed';
  const isWarning = state === 'warning';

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
          <radialGradient id={`${uid}-aura-err`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#f43f5e" stopOpacity="0.32" />
            <stop offset="65%" stopColor="#fb923c" stopOpacity="0.12" />
            <stop offset="100%" stopColor="#fb923c" stopOpacity="0" />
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
          <linearGradient id={`${uid}-portal-run`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#1e1b4b" />
            <stop offset="100%" stopColor="#0f172a" />
          </linearGradient>
          <linearGradient id={`${uid}-portal-err`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#4c0519" />
            <stop offset="100%" stopColor="#1f1024" />
          </linearGradient>
          <clipPath id={`${uid}-squircle`}>
            <rect x="13" y="13" width="46" height="46" rx="14" />
          </clipPath>
        </defs>

        {/* ── PRESET 1: A · Phasor Möbius Ribbon ── */}
        {preset === 'mobius-ribbon' && (
          <>
            {isRunning && (
              <>
                <circle cx="36" cy="36" r="29" fill={`url(#${uid}-aura-run)`} className="phasor-hub-c phasor-hub-pulse" />
                <g className="phasor-hub-c phasor-hub-spin-fast">
                  <circle cx="36" cy="36" r="28" fill="none" stroke="#6366f1" strokeOpacity="0.38" strokeWidth="1.2" strokeDasharray="2.2 4.5" strokeLinecap="round" />
                  <circle cx="64" cy="36" r="2.2" fill="#7dd3fc" stroke="#2d2559" strokeWidth="0.9" />
                  <circle cx="8" cy="36" r="1.9" fill="#a7f3d0" stroke="#2d2559" strokeWidth="0.9" />
                </g>
                <g className="phasor-hub-c phasor-hub-float">
                  <ellipse cx="36" cy="36" rx="22" ry="9.5" transform="rotate(-33 36 36)" fill="none" stroke="#2d2559" strokeWidth="6.2" />
                  <ellipse cx="36" cy="36" rx="22" ry="9.5" transform="rotate(-33 36 36)" fill="none" stroke={`url(#${uid}-pastel-1)`} strokeWidth="3.6" />
                  <path d="M27,54 C21,54 20,44 26,38 C32,32 45,25 46,18 C47,12 37,11 33,19 C29,27 29,40 27,54 Z" fill="none" stroke="#2d2559" strokeWidth="6.8" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M27,54 C21,54 20,44 26,38 C32,32 45,25 46,18 C47,12 37,11 33,19 C29,27 29,40 27,54 Z" fill="none" stroke={`url(#${uid}-pastel-2)`} strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M27,54 C21,54 20,44 26,38 C32,32 45,25 46,18 C47,12 37,11 33,19 C29,27 29,40 27,54 Z" fill="none" stroke="#ffffff" strokeWidth="1.9" strokeLinecap="round" strokeDasharray="14 106" className="phasor-hub-flow" />
                </g>
                <path d="M54,13 Q55,17 59,18 Q55,19 54,23 Q53,19 49,18 Q53,17 54,13 Z" fill="#fef0c7" stroke="#2d2559" strokeWidth="0.9" strokeLinejoin="round" className="phasor-hub-c phasor-hub-twinkle" />
                <path d="M16,18 Q16.8,21 20,21.8 Q16.8,22.6 16,25.6 Q15.2,22.6 12,21.8 Q15.2,21 16,18 Z" fill="#c4b5fd" stroke="#2d2559" strokeWidth="0.85" strokeLinejoin="round" className="phasor-hub-c phasor-hub-twinkle-2" />
                <path d="M55,50 Q55.6,52.5 58,53 Q55.6,53.5 55,56 Q54.4,53.5 52,53 Q54.4,52.5 55,50 Z" fill="#a7f3d0" stroke="#2d2559" strokeWidth="0.85" strokeLinejoin="round" className="phasor-hub-c phasor-hub-twinkle" />
              </>
            )}

            {isCompleted && (
              <>
                <circle cx="36" cy="36" r="27" fill={`url(#${uid}-aura-run)`} opacity="0.55" />
                <circle cx="36" cy="36" r="28" fill="none" stroke="#6366f1" strokeOpacity="0.28" strokeWidth="1.2" strokeDasharray="2.2 4.5" strokeLinecap="round" />
                <circle cx="64" cy="36" r="2.2" fill="#7dd3fc" stroke="#2d2559" strokeWidth="0.9" />
                <circle cx="8" cy="36" r="1.9" fill="#a7f3d0" stroke="#2d2559" strokeWidth="0.9" />
                <g>
                  <ellipse cx="36" cy="36" rx="22" ry="9.5" transform="rotate(-33 36 36)" fill="none" stroke="#2d2559" strokeWidth="6.2" />
                  <ellipse cx="36" cy="36" rx="22" ry="9.5" transform="rotate(-33 36 36)" fill="none" stroke={`url(#${uid}-pastel-1)`} strokeWidth="3.6" />
                  <path d="M27,54 C21,54 20,44 26,38 C32,32 45,25 46,18 C47,12 37,11 33,19 C29,27 29,40 27,54 Z" fill="none" stroke="#2d2559" strokeWidth="6.8" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M27,54 C21,54 20,44 26,38 C32,32 45,25 46,18 C47,12 37,11 33,19 C29,27 29,40 27,54 Z" fill="none" stroke={`url(#${uid}-pastel-2)`} strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" />
                </g>
                <path d="M54,13 Q55,17 59,18 Q55,19 54,23 Q53,19 49,18 Q53,17 54,13 Z" fill="#fef0c7" stroke="#2d2559" strokeWidth="0.9" strokeLinejoin="round" />
                <path d="M16,18 Q16.8,21 20,21.8 Q16.8,22.6 16,25.6 Q15.2,22.6 12,21.8 Q15.2,21 16,18 Z" fill="#c4b5fd" stroke="#2d2559" strokeWidth="0.85" strokeLinejoin="round" />
                <path d="M55,50 Q55.6,52.5 58,53 Q55.6,53.5 55,56 Q54.4,53.5 52,53 Q54.4,52.5 55,50 Z" fill="#a7f3d0" stroke="#2d2559" strokeWidth="0.85" strokeLinejoin="round" />
              </>
            )}

            {isFailed && (
              <>
                <circle cx="36" cy="36" r="27" fill={`url(#${uid}-aura-err)`} className="phasor-hub-c phasor-hub-err-pulse" />
                <circle cx="36" cy="36" r="28" fill="none" stroke="#f43f5e" strokeOpacity="0.45" strokeWidth="1.3" strokeDasharray="6 5" />
                <g className="phasor-hub-c phasor-hub-jitter">
                  <path d="M16,47 C13,44 15,38 22,33" fill="none" stroke="#2d2559" strokeWidth="5.4" strokeLinecap="round" />
                  <path d="M16,47 C13,44 15,38 22,33" fill="none" stroke="#fb7185" strokeWidth="3" strokeLinecap="round" />
                  <path d="M49,39 C56,34 59,28 56,24" fill="none" stroke="#2d2559" strokeWidth="5.4" strokeLinecap="round" />
                  <path d="M49,39 C56,34 59,28 56,24" fill="none" stroke="#fb923c" strokeWidth="3" strokeLinecap="round" />
                  <path d="M39,28 C44,24 47,20 46.5,16.5 C45.8,11.5 36.5,11 33,18.5 C31.5,21.8 30.8,25.5 30.2,29.5" fill="none" stroke="#2d2559" strokeWidth="6.4" strokeLinecap="round" />
                  <path d="M39,28 C44,24 47,20 46.5,16.5 C45.8,11.5 36.5,11 33,18.5 C31.5,21.8 30.8,25.5 30.2,29.5" fill="none" stroke={`url(#${uid}-err)`} strokeWidth="3.8" strokeLinecap="round" />
                  <path d="M28.5,41 C27.8,45.5 27.2,50 26.5,53.5 C20.5,53 19.5,43.5 26,37.5" fill="none" stroke="#2d2559" strokeWidth="6.4" strokeLinecap="round" />
                  <path d="M28.5,41 C27.8,45.5 27.2,50 26.5,53.5 C20.5,53 19.5,43.5 26,37.5" fill="none" stroke={`url(#${uid}-err)`} strokeWidth="3.8" strokeLinecap="round" />
                  <path d="M29,34 L35,31 L33,36 L41,33" fill="none" stroke="#e11d48" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                </g>
                <circle cx="53" cy="52" r="8" fill="#f43f5e" stroke="#ffffff" strokeWidth="2" />
                <path d="M50,49 L56,55 M56,49 L50,55" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" />
              </>
            )}

            {isWarning && (
              <>
                <circle cx="36" cy="36" r="26" fill="#f59e0b" fillOpacity="0.1" />
                <ellipse cx="36" cy="36" rx="22" ry="9.5" transform="rotate(-33 36 36)" fill="none" stroke={`url(#${uid}-warn)`} strokeWidth="3.4" strokeDasharray="6 5" opacity="0.82" />
                <path d="M27,54 C21,54 20,44 26,38 C32,32 45,25 46,18 C47,12 37,11 33,19 C29,27 29,40 27,54 Z" fill="none" stroke="#64748b" strokeWidth="5.6" strokeLinecap="round" strokeLinejoin="round" opacity="0.55" />
                <path d="M27,54 C21,54 20,44 26,38 C32,32 45,25 46,18 C47,12 37,11 33,19 C29,27 29,40 27,54 Z" fill="none" stroke={`url(#${uid}-warn)`} strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
                <circle cx="53" cy="52" r="8" fill="#f59e0b" stroke="#ffffff" strokeWidth="2" />
                <path d="M53,48.3 L53,52.6 M53,55.2 L53,55.4" stroke="#ffffff" strokeWidth="2.1" strokeLinecap="round" />
              </>
            )}
          </>
        )}

        {/* ── PRESET 2: B · Optical Laser Ribbon ── */}
        {preset === 'optical-ribbon' && (
          <>
            {isRunning && (
              <>
                <circle cx="36" cy="36" r="24" fill="none" stroke={`url(#${uid}-laser-1)`} strokeWidth="1.3" className="phasor-hub-c phasor-hub-ripple" />
                <circle cx="36" cy="36" r="28" fill={`url(#${uid}-aura-run)`} className="phasor-hub-c phasor-hub-pulse" />
                <g className="phasor-hub-c phasor-hub-spin-fast">
                  <circle cx="36" cy="36" r="28.5" fill="none" stroke={`url(#${uid}-laser-1)`} strokeOpacity="0.5" strokeWidth="1.3" strokeDasharray="18 10 4 10" strokeLinecap="round" />
                </g>
                <g className="phasor-hub-c phasor-hub-float">
                  <ellipse cx="36" cy="36" rx="23" ry="9.5" transform="rotate(-32 36 36)" fill="none" stroke={`url(#${uid}-laser-1)`} strokeWidth="4.5" strokeOpacity="0.88" />
                  <ellipse cx="36" cy="36" rx="23" ry="9.5" transform="rotate(-32 36 36)" fill="none" stroke="#ffffff" strokeWidth="1.2" strokeOpacity="0.7" />
                  <path d="M27,54 C20.5,53.5 19.5,43.5 26,37.5 C32.5,31.5 45.5,24.5 46.5,17.5 C47.2,11.5 36.8,10.5 32.8,18.8 C28.8,27 29.2,40 27,54 Z" fill="none" stroke={`url(#${uid}-laser-2)`} strokeWidth="5.6" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M27,54 C20.5,53.5 19.5,43.5 26,37.5 C32.5,31.5 45.5,24.5 46.5,17.5 C47.2,11.5 36.8,10.5 32.8,18.8 C28.8,27 29.2,40 27,54 Z" fill="none" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" strokeDasharray="18 102" className="phasor-hub-flow" />
                  <circle cx="34.5" cy="34.5" r="2.8" fill="#ffffff" opacity="0.92" />
                </g>
                <path d="M55,14 Q55.8,17.2 59,18 Q55.8,18.8 55,22 Q54.2,18.8 51,18 Q54.2,17.2 55,14 Z" fill="#0ea5e9" className="phasor-hub-c phasor-hub-twinkle" />
                <path d="M16,50 Q16.6,52.4 19,53 Q16.6,53.6 16,56 Q15.4,53.6 13,53 Q15.4,52.4 16,50 Z" fill="#10b981" className="phasor-hub-c phasor-hub-twinkle-2" />
              </>
            )}

            {isCompleted && (
              <>
                <circle cx="36" cy="36" r="27" fill={`url(#${uid}-aura-run)`} opacity="0.52" />
                <circle cx="36" cy="36" r="28.5" fill="none" stroke={`url(#${uid}-laser-1)`} strokeOpacity="0.34" strokeWidth="1.2" strokeDasharray="18 10 4 10" strokeLinecap="round" />
                <g>
                  <ellipse cx="36" cy="36" rx="23" ry="9.5" transform="rotate(-32 36 36)" fill="none" stroke={`url(#${uid}-laser-1)`} strokeWidth="4.4" strokeOpacity="0.88" />
                  <ellipse cx="36" cy="36" rx="23" ry="9.5" transform="rotate(-32 36 36)" fill="none" stroke="#ffffff" strokeWidth="1.1" strokeOpacity="0.65" />
                  <path d="M27,54 C20.5,53.5 19.5,43.5 26,37.5 C32.5,31.5 45.5,24.5 46.5,17.5 C47.2,11.5 36.8,10.5 32.8,18.8 C28.8,27 29.2,40 27,54 Z" fill="none" stroke={`url(#${uid}-laser-2)`} strokeWidth="5.4" strokeLinecap="round" strokeLinejoin="round" />
                  <circle cx="34.5" cy="34.5" r="2.6" fill="#ffffff" opacity="0.88" />
                </g>
                <path d="M55,14 Q55.8,17.2 59,18 Q55.8,18.8 55,22 Q54.2,18.8 51,18 Q54.2,17.2 55,14 Z" fill="#0ea5e9" opacity="0.85" />
                <path d="M16,50 Q16.6,52.4 19,53 Q16.6,53.6 16,56 Q15.4,53.6 13,53 Q15.4,52.4 16,50 Z" fill="#10b981" opacity="0.85" />
              </>
            )}

            {isFailed && (
              <>
                <circle cx="36" cy="36" r="27" fill={`url(#${uid}-aura-err)`} className="phasor-hub-c phasor-hub-err-pulse" />
                <circle cx="36" cy="36" r="28" fill="none" stroke="#f43f5e" strokeOpacity="0.45" strokeWidth="1.4" strokeDasharray="7 6" />
                <g className="phasor-hub-c phasor-hub-jitter">
                  <path d="M39,28 C44,24 47,20 46.5,16.5 C45.8,11.5 36.5,11 33,18.5 C31.5,21.8 30.8,25.5 30.2,29.5" fill="none" stroke={`url(#${uid}-err)`} strokeWidth="5.2" strokeLinecap="round" />
                  <path d="M28.5,41 C27.8,45.5 27.2,50 26.5,53.5 C20.5,53 19.5,43.5 26,37.5" fill="none" stroke={`url(#${uid}-err)`} strokeWidth="5.2" strokeLinecap="round" />
                  <path d="M16,47 C13,44 15,38 22,33" fill="none" stroke="#fb7185" strokeWidth="3.2" strokeLinecap="round" opacity="0.72" />
                  <path d="M49,39 C56,34 59,28 56,24" fill="none" stroke="#fb923c" strokeWidth="3.2" strokeLinecap="round" opacity="0.72" />
                  <path d="M29,34 L35,31 L33,36 L41,33" fill="none" stroke="#e11d48" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                </g>
                <circle cx="53" cy="52" r="8" fill="#f43f5e" stroke="#ffffff" strokeWidth="2" />
                <path d="M50,49 L56,55 M56,49 L50,55" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" />
              </>
            )}

            {isWarning && (
              <>
                <circle cx="36" cy="36" r="26" fill="#f59e0b" fillOpacity="0.1" />
                <ellipse cx="36" cy="36" rx="22" ry="9" transform="rotate(-32 36 36)" fill="none" stroke={`url(#${uid}-warn)`} strokeWidth="3.2" strokeDasharray="6 5" opacity="0.82" />
                <path d="M27,54 C20.5,53.5 19.5,43.5 26,37.5 C32.5,31.5 45.5,24.5 46.5,17.5 C47.2,11.5 36.8,10.5 32.8,18.8 C28.8,27 29.2,40 27,54 Z" fill="none" stroke={`url(#${uid}-warn)`} strokeWidth="4.4" strokeLinecap="round" opacity="0.85" />
                <circle cx="53" cy="52" r="8" fill="#f59e0b" stroke="#ffffff" strokeWidth="2" />
                <path d="M53,48.3 L53,52.6 M53,55.2 L53,55.4" stroke="#ffffff" strokeWidth="2.1" strokeLinecap="round" />
              </>
            )}
          </>
        )}

        {/* ── PRESET 3: D · Holographic Crest ── */}
        {preset === 'holo-crest' && (
          <>
            {isRunning && (
              <>
                <g className="phasor-hub-c phasor-hub-spin-fast">
                  <circle cx="36" cy="36" r="31" fill="none" stroke="#94a3b8" strokeOpacity="0.34" strokeWidth="1" strokeDasharray="2.5 4.5" />
                  <circle cx="67" cy="36" r="3.3" fill="#86efac" stroke="#2d2559" strokeWidth="1.1" />
                  <path d="M18,9 L19.6,12.5 L23.5,13 L20.5,15.5 L21.4,19.3 L18,17.4 L14.6,19.3 L15.5,15.5 L12.5,13 L16.4,12.5 Z" fill="#7dd3fc" stroke="#2d2559" strokeWidth="1" strokeLinejoin="round" />
                  <circle cx="19" cy="61" r="2.9" fill="#c4b5fd" stroke="#2d2559" strokeWidth="1.1" />
                </g>
                <rect x="13" y="13" width="46" height="46" rx="14" fill={`url(#${uid}-crest-bg)`} stroke="#2d2559" strokeWidth="1.8" />
                <rect x="15.5" y="15.5" width="41" height="41" rx="11.5" fill="none" stroke={`url(#${uid}-crest-bezel)`} strokeWidth="1.8" strokeDasharray="32 18" className="phasor-hub-flow" />
                <g className="phasor-hub-c phasor-hub-float">
                  <ellipse cx="36" cy="36" rx="15" ry="6.2" transform="rotate(-32 36 36)" fill="none" stroke="#2d2559" strokeWidth="4.4" />
                  <ellipse cx="36" cy="36" rx="15" ry="6.2" transform="rotate(-32 36 36)" fill="none" stroke={`url(#${uid}-pastel-1)`} strokeWidth="2.5" />
                  <path d="M30,48 C25.5,47.5 25,40.5 29.5,36.5 C34,32.5 42.5,27.5 43,23 C43.5,19 36.8,18.2 34.2,23.8 C31.5,29.5 31.8,38.5 30,48 Z" fill="none" stroke="#2d2559" strokeWidth="4.8" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M30,48 C25.5,47.5 25,40.5 29.5,36.5 C34,32.5 42.5,27.5 43,23 C43.5,19 36.8,18.2 34.2,23.8 C31.5,29.5 31.8,38.5 30,48 Z" fill="none" stroke={`url(#${uid}-pastel-2)`} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M30,48 C25.5,47.5 25,40.5 29.5,36.5 C34,32.5 42.5,27.5 43,23 C43.5,19 36.8,18.2 34.2,23.8 C31.5,29.5 31.8,38.5 30,48 Z" fill="none" stroke="#ffffff" strokeWidth="1.3" strokeLinecap="round" strokeDasharray="10 70" className="phasor-hub-flow" />
                </g>
              </>
            )}

            {isCompleted && (
              <>
                <circle cx="36" cy="36" r="31" fill="none" stroke="#94a3b8" strokeOpacity="0.28" strokeWidth="1" strokeDasharray="2.5 4.5" />
                <circle cx="67" cy="36" r="3.3" fill="#86efac" stroke="#2d2559" strokeWidth="1.1" />
                <path d="M18,9 L19.6,12.5 L23.5,13 L20.5,15.5 L21.4,19.3 L18,17.4 L14.6,19.3 L15.5,15.5 L12.5,13 L16.4,12.5 Z" fill="#7dd3fc" stroke="#2d2559" strokeWidth="1" strokeLinejoin="round" />
                <circle cx="19" cy="61" r="2.9" fill="#c4b5fd" stroke="#2d2559" strokeWidth="1.1" />
                <rect x="13" y="13" width="46" height="46" rx="14" fill={`url(#${uid}-crest-bg)`} stroke="#2d2559" strokeWidth="1.8" />
                <rect x="15.5" y="15.5" width="41" height="41" rx="11.5" fill="none" stroke={`url(#${uid}-crest-bezel)`} strokeWidth="1.6" opacity="0.82" />
                <g>
                  <ellipse cx="36" cy="36" rx="15" ry="6.2" transform="rotate(-32 36 36)" fill="none" stroke="#2d2559" strokeWidth="4.4" />
                  <ellipse cx="36" cy="36" rx="15" ry="6.2" transform="rotate(-32 36 36)" fill="none" stroke={`url(#${uid}-pastel-1)`} strokeWidth="2.5" />
                  <path d="M30,48 C25.5,47.5 25,40.5 29.5,36.5 C34,32.5 42.5,27.5 43,23 C43.5,19 36.8,18.2 34.2,23.8 C31.5,29.5 31.8,38.5 30,48 Z" fill="none" stroke="#2d2559" strokeWidth="4.8" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M30,48 C25.5,47.5 25,40.5 29.5,36.5 C34,32.5 42.5,27.5 43,23 C43.5,19 36.8,18.2 34.2,23.8 C31.5,29.5 31.8,38.5 30,48 Z" fill="none" stroke={`url(#${uid}-pastel-2)`} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
                </g>
              </>
            )}

            {isFailed && (
              <>
                <rect x="10" y="10" width="52" height="52" rx="16.5" fill="none" stroke="#f43f5e" strokeOpacity="0.45" strokeWidth="1.4" strokeDasharray="7 5" className="phasor-hub-c phasor-hub-err-pulse" />
                <g className="phasor-hub-c phasor-hub-jitter">
                  <rect x="13" y="13" width="46" height="46" rx="14" fill="#fff1f2" stroke="#9f1239" strokeWidth="1.8" />
                  <rect x="15.5" y="15.5" width="41" height="41" rx="11.5" fill="none" stroke="#f43f5e" strokeWidth="1.5" strokeDasharray="16 8" />
                  <path d="M38,31 C42,27.5 44,24 43.2,21.5 C42.5,18.2 36.5,18 34.2,23 C33,25.5 32.5,28 32,31" fill="none" stroke="#9f1239" strokeWidth="4.4" strokeLinecap="round" />
                  <path d="M38,31 C42,27.5 44,24 43.2,21.5 C42.5,18.2 36.5,18 34.2,23 C33,25.5 32.5,28 32,31" fill="none" stroke={`url(#${uid}-err)`} strokeWidth="2.5" strokeLinecap="round" />
                  <path d="M30.8,40.5 C30.2,43.5 29.8,46.2 29.2,48.5 C25,48 24.5,41.5 29,37.2" fill="none" stroke="#9f1239" strokeWidth="4.4" strokeLinecap="round" />
                  <path d="M30.8,40.5 C30.2,43.5 29.8,46.2 29.2,48.5 C25,48 24.5,41.5 29,37.2" fill="none" stroke={`url(#${uid}-err)`} strokeWidth="2.5" strokeLinecap="round" />
                  <path d="M30,35.5 L35.5,33 L34,37.5 L41,35" fill="none" stroke="#e11d48" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </g>
                <circle cx="55" cy="54" r="8" fill="#f43f5e" stroke="#ffffff" strokeWidth="2" />
                <path d="M52,51 L58,57 M58,51 L52,57" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" />
              </>
            )}

            {isWarning && (
              <>
                <rect x="13" y="13" width="46" height="46" rx="14" fill="#fffbeb" stroke="#b45309" strokeWidth="1.7" strokeDasharray="10 4" />
                <path d="M30,48 C25.5,47.5 25,40.5 29.5,36.5 C34,32.5 42.5,27.5 43,23 C43.5,19 36.8,18.2 34.2,23.8 C31.5,29.5 31.8,38.5 30,48 Z" fill="none" stroke={`url(#${uid}-warn)`} strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
                <circle cx="55" cy="54" r="8" fill="#f59e0b" stroke="#ffffff" strokeWidth="2" />
                <path d="M55,50.3 L55,54.6 M55,57.2 L55,57.4" stroke="#ffffff" strokeWidth="2.1" strokeLinecap="round" />
              </>
            )}
          </>
        )}

        {/* ── PRESET 4: L · Portal Gate ── */}
        {preset === 'portal-gate' && (
          <>
            {isRunning && (
              <>
                <rect x="10" y="10" width="52" height="52" rx="16.5" fill="none" stroke={`url(#${uid}-laser-1)`} strokeWidth="1.6" strokeDasharray="28 14" className="phasor-hub-flow" />
                <rect x="13" y="13" width="46" height="46" rx="14" fill={`url(#${uid}-portal-run)`} stroke={`url(#${uid}-laser-1)`} strokeWidth="1.8" />
                <g clipPath={`url(#${uid}-squircle)`}>
                  <g className="phasor-hub-c phasor-hub-vortex">
                    <path d="M36,16 A20,20 0 0,1 56,36" fill="none" stroke="#5eead4" strokeWidth="2.6" strokeLinecap="round" />
                    <path d="M56,36 A20,20 0 0,1 36,56" fill="none" stroke="#38bdf8" strokeWidth="2.6" strokeLinecap="round" />
                    <path d="M36,56 A20,20 0 0,1 16,36" fill="none" stroke="#c084fc" strokeWidth="2.6" strokeLinecap="round" />
                    <path d="M23,36 A13,13 0 0,1 36,23" fill="none" stroke="#f472b6" strokeWidth="2.2" strokeLinecap="round" />
                    <path d="M49,36 A13,13 0 0,1 36,49" fill="none" stroke="#38bdf8" strokeWidth="2.2" strokeLinecap="round" />
                  </g>
                  <circle cx="36" cy="36" r="9" fill="#38bdf8" fillOpacity="0.35" className="phasor-hub-c phasor-hub-pulse" />
                  <circle cx="36" cy="36" r="4.8" fill="#ffffff" className="phasor-hub-c phasor-hub-pulse" />
                </g>
              </>
            )}

            {isCompleted && (
              <>
                <rect x="10" y="10" width="52" height="52" rx="16.5" fill="none" stroke={`url(#${uid}-laser-1)`} strokeOpacity="0.45" strokeWidth="1.4" />
                <rect x="13" y="13" width="46" height="46" rx="14" fill={`url(#${uid}-portal-run)`} stroke={`url(#${uid}-laser-1)`} strokeWidth="1.8" />
                <g clipPath={`url(#${uid}-squircle)`}>
                  <path d="M36,16 A20,20 0 0,1 56,36" fill="none" stroke="#5eead4" strokeWidth="2.5" strokeLinecap="round" />
                  <path d="M56,36 A20,20 0 0,1 36,56" fill="none" stroke="#38bdf8" strokeWidth="2.5" strokeLinecap="round" />
                  <path d="M36,56 A20,20 0 0,1 16,36" fill="none" stroke="#c084fc" strokeWidth="2.5" strokeLinecap="round" />
                  <path d="M23,36 A13,13 0 0,1 36,23" fill="none" stroke="#f472b6" strokeWidth="2.1" strokeLinecap="round" />
                  <path d="M49,36 A13,13 0 0,1 36,49" fill="none" stroke="#38bdf8" strokeWidth="2.1" strokeLinecap="round" />
                  <circle cx="36" cy="36" r="8.5" fill="#38bdf8" fillOpacity="0.28" />
                  <circle cx="36" cy="36" r="4.6" fill="#ffffff" />
                </g>
              </>
            )}

            {isFailed && (
              <>
                <rect x="10" y="10" width="52" height="52" rx="16.5" fill="none" stroke="#f43f5e" strokeOpacity="0.55" strokeWidth="1.6" strokeDasharray="8 6" className="phasor-hub-c phasor-hub-err-pulse" />
                <g className="phasor-hub-c phasor-hub-jitter">
                  <rect x="13" y="13" width="46" height="46" rx="14" fill={`url(#${uid}-portal-err)`} stroke="#f43f5e" strokeWidth="2" />
                  <g clipPath={`url(#${uid}-squircle)`}>
                    <rect x="13" y="23" width="46" height="2.5" fill="#f43f5e" opacity="0.28" />
                    <rect x="13" y="45" width="46" height="3" fill="#fb923c" opacity="0.24" />
                    <path d="M23,28 A15,15 0 0,1 48,25" fill="none" stroke="#fb7185" strokeWidth="2.2" strokeLinecap="round" />
                    <path d="M49,44 A15,15 0 0,1 24,47" fill="none" stroke="#fb923c" strokeWidth="2.2" strokeLinecap="round" />
                    <path d="M29,29 L43,43 M43,29 L29,43" stroke="#fff1f2" strokeWidth="3" strokeLinecap="round" />
                    <path d="M29,29 L43,43 M43,29 L29,43" stroke="#f43f5e" strokeWidth="1.2" strokeLinecap="round" />
                  </g>
                </g>
              </>
            )}

            {isWarning && (
              <>
                <rect x="13" y="13" width="46" height="46" rx="14" fill="#fffbeb" stroke="#f59e0b" strokeWidth="1.8" strokeDasharray="10 4" />
                <circle cx="36" cy="36" r="13" fill="none" stroke="#f59e0b" strokeWidth="2" strokeDasharray="5 4" />
                <path d="M36,29 L36,38 M36,42.5 L36,43" stroke="#d97706" strokeWidth="2.8" strokeLinecap="round" />
              </>
            )}
          </>
        )}
      </svg>
    </div>
  );
}
