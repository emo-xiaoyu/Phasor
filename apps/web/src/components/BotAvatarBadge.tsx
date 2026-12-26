import type { BotProfile, CanvasAccent } from '@phasor/protocol';
import { useEffect, useId, useRef } from 'react';

export type LivingAvatarId =
  | 'liquid-spirit'
  | 'ceramic-pet'
  | 'prism-petal'
  | 'aura-jelly'
  | 'cloud-puff'
  | 'astro-capsule'
  | 'cream-duck'
  | 'holo-core'
  | 'ghost-mochi';

export type BotAvatarMood =
  | 'idle'
  | 'thinking'
  | 'working'
  | 'patrol'
  | 'memory'
  | 'needs'
  | 'delegating'
  | 'succeeded'
  | 'failed'
  | 'sleeping';

export interface BotAvatarPresetMeta {
  id: LivingAvatarId;
  labelZh: string;
  labelEn: string;
  defaultAccent: CanvasAccent;
}

export const BOT_AVATAR_PRESETS: BotAvatarPresetMeta[] = [
  { id: 'liquid-spirit', labelZh: '液态精灵', labelEn: 'Liquid', defaultAccent: 'sky' },
  { id: 'ceramic-pet', labelZh: '软瓷萌宠', labelEn: 'Ceramic', defaultAccent: 'slate' },
  { id: 'prism-petal', labelZh: '棱镜花瓣', labelEn: 'Prism', defaultAccent: 'violet' },
  { id: 'aura-jelly', labelZh: '星环水母', labelEn: 'Jelly', defaultAccent: 'violet' },
  { id: 'cloud-puff', labelZh: '云朵绵羊', labelEn: 'Cloud', defaultAccent: 'sky' },
  { id: 'astro-capsule', labelZh: '太空胶囊', labelEn: 'Astro', defaultAccent: 'sky' },
  { id: 'cream-duck', labelZh: '奶油小鸭', labelEn: 'Duck', defaultAccent: 'amber' },
  { id: 'holo-core', labelZh: '全息智核', labelEn: 'Core', defaultAccent: 'sage' },
  { id: 'ghost-mochi', labelZh: '光环幽灵', labelEn: 'Ghost', defaultAccent: 'rose' }
];

const LEGACY_PRESET_MAP: Record<string, LivingAvatarId> = {
  'liquid-spirit': 'liquid-spirit',
  'ceramic-pet': 'ceramic-pet',
  'prism-petal': 'prism-petal',
  'aura-jelly': 'aura-jelly',
  'cloud-puff': 'cloud-puff',
  'astro-capsule': 'astro-capsule',
  'cream-duck': 'cream-duck',
  'holo-core': 'holo-core',
  'ghost-mochi': 'ghost-mochi',
  'origami-fox': 'cream-duck',
  'jade-whale': 'liquid-spirit',
  'pink-octo': 'aura-jelly',
  'cream-seal': 'cloud-puff',
  'coral-crab': 'ghost-mochi',
  'star-penguin': 'astro-capsule',
  'mint-bear': 'ceramic-pet',
  'amber-shiba': 'cream-duck',
  'violet-jelly': 'aura-jelly',
  'prism-fox': 'cream-duck',
  'cyber-owl': 'holo-core',
  'amber-lynx': 'cream-duck',
  'violet-koi': 'prism-petal',
  'coral-cat': 'ghost-mochi'
};

export function resolveLivingPreset(preset?: string | null): LivingAvatarId {
  if (!preset) return 'liquid-spirit';
  return LEGACY_PRESET_MAP[preset] ?? 'liquid-spirit';
}

interface PaletteSpec {
  c1: string;
  c2: string;
  c3: string;
}

const PALETTES: Record<string, PaletteSpec> = {
  sky: { c1: '#A5F3FC', c2: '#38BDF8', c3: '#0284C7' },
  violet: { c1: '#E9D5FF', c2: '#A78BFA', c3: '#6D28D9' },
  sage: { c1: '#A7F3D0', c2: '#34D399', c3: '#059669' },
  amber: { c1: '#FEF08A', c2: '#FBBF24', c3: '#D97706' },
  rose: { c1: '#FECDD3', c2: '#FB7185', c3: '#BE123C' },
  slate: { c1: '#E2E8F0', c2: '#94A3B8', c3: '#475569' }
};

function getPalette(accent?: string | null): PaletteSpec {
  return PALETTES[accent ?? 'sky'] ?? PALETTES.sky;
}

function makeOrganicPath(phase: number, rx: number, ry: number, amp: number): string {
  const N = 16;
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < N; i += 1) {
    const a = (i / N) * Math.PI * 2;
    const w = Math.sin(a * 3 + phase) * amp + Math.cos(a * 2 - phase * 0.85) * (amp * 0.55);
    pts.push([Math.cos(a) * (rx + w), Math.sin(a) * (ry + w * 0.92)]);
  }
  let d = '';
  for (let i = 0; i < N; i += 1) {
    const p0 = pts[i];
    const p1 = pts[(i + 1) % N];
    const mx = (p0[0] + p1[0]) / 2;
    const my = (p0[1] + p1[1]) / 2;
    if (i === 0) {
      const pr = pts[N - 1];
      d += `M ${(pr[0] + p0[0]) / 2} ${(pr[1] + p0[1]) / 2} `;
    }
    d += `Q ${p0[0].toFixed(1)} ${p0[1].toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)} `;
  }
  return `${d}Z`;
}

function renderFaceMarkup(
  ink: string,
  isNeon: boolean,
  form: LivingAvatarId,
  mood: BotAvatarMood,
  eyeOpen: number,
  isHappy: boolean,
  isStrained: boolean,
  isDizzy: boolean,
  frame: number
): string {
  const isDuck = form === 'cream-duck';
  const duckBeak = isDuck ? '<ellipse cx="0" cy="8.5" rx="7.5" ry="4.2" fill="#FB923C"/>' : '';

  if (isStrained) {
    return `
      <path d="M -17 -5 L -10 -1 L -17 3 M 17 -5 L 10 -1 L 17 3" fill="none" stroke="${ink}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
      ${duckBeak || '<ellipse cx="0" cy="9" rx="4" ry="4.8" fill="#FB7185"/>'}
    `;
  }
  if (isDizzy || mood === 'failed') {
    const rot = (frame * 7) % 360;
    return `
      <circle cx="-13" cy="-2" r="5" fill="none" stroke="${ink}" stroke-width="2.2" stroke-dasharray="8 4" transform="rotate(${rot} -13 -2)"/>
      <circle cx="13" cy="-2" r="5" fill="none" stroke="${ink}" stroke-width="2.2" stroke-dasharray="8 4" transform="rotate(${-rot} 13 -2)"/>
      ${duckBeak || `<path d="M -6 10 Q -3 6 0 10 Q 3 14 6 10" fill="none" stroke="${ink}" stroke-width="2.2" stroke-linecap="round"/>`}
    `;
  }
  if (mood === 'sleeping') {
    if (isNeon) {
      return `<path d="M -16 0 L 16 0" stroke="#38BDF8" stroke-width="2.4" stroke-linecap="round" opacity="0.65"/>`;
    }
    return `
      <path d="M -18 0 Q -13 4 -8 0 M 8 0 Q 13 4 18 0" fill="none" stroke="${ink}" stroke-width="2.4" stroke-linecap="round" opacity="0.75"/>
      <ellipse cx="-21" cy="5" rx="4.5" ry="2.2" fill="#FDA4AF" opacity="0.55"/>
      <ellipse cx="21" cy="5" rx="4.5" ry="2.2" fill="#FDA4AF" opacity="0.55"/>
      ${duckBeak || `<circle cx="0" cy="8" r="2.2" fill="${ink}" opacity="0.55"/>`}
    `;
  }
  if (isHappy || mood === 'succeeded' || mood === 'memory') {
    return `
      <path d="M -18 0 Q -13 -7 -8 0 M 8 0 Q 13 -7 18 0" fill="none" stroke="${ink}" stroke-width="2.8" stroke-linecap="round"/>
      ${duckBeak || `<path d="M -7 7 Q 0 14 7 7" fill="none" stroke="${ink}" stroke-width="2.4" stroke-linecap="round"/>`}
      <ellipse cx="-21" cy="5" rx="5" ry="2.6" fill="#FDA4AF" opacity="0.88"/>
      <ellipse cx="21" cy="5" rx="5" ry="2.6" fill="#FDA4AF" opacity="0.88"/>
    `;
  }
  if (mood === 'working') {
    const c = isNeon ? '#38BDF8' : ink;
    return `
      <rect x="-18" y="-5" width="11" height="4.8" rx="2.4" fill="${c}"/>
      <rect x="7" y="-5" width="11" height="4.8" rx="2.4" fill="${c}"/>
      ${duckBeak || `<path d="M -5 9 L 5 9" stroke="${c}" stroke-width="2.4" stroke-linecap="round"/>`}
    `;
  }
  const eh = Math.max(1.2, 9.8 * eyeOpen);
  const eyOff = mood === 'thinking' ? -3 : 0;
  return `
    <rect x="-16" y="${(-eh / 2 - 2 + eyOff).toFixed(1)}" width="6.2" height="${eh.toFixed(1)}" rx="3.1" fill="${ink}"/>
    <rect x="9.8" y="${(-eh / 2 - 2 + eyOff).toFixed(1)}" width="6.2" height="${eh.toFixed(1)}" rx="3.1" fill="${ink}"/>
    ${eh > 4 && !isNeon ? `<circle cx="-11.8" cy="${(-4.2 + eyOff).toFixed(1)}" r="1.6" fill="#FFF"/><circle cx="14" cy="${(-4.2 + eyOff).toFixed(1)}" r="1.6" fill="#FFF"/>` : ''}
    <ellipse cx="-21" cy="5" rx="4.5" ry="2.3" fill="#FDA4AF" opacity="${isNeon ? '0.55' : '0.75'}"/>
    <ellipse cx="21" cy="5" rx="4.5" ry="2.3" fill="#FDA4AF" opacity="${isNeon ? '0.55' : '0.75'}"/>
    ${
      duckBeak ||
      (mood === 'thinking'
        ? `<circle cx="3" cy="9" r="2.6" fill="none" stroke="${ink}" stroke-width="2"/>`
        : `<path d="M -5 8 Q 0 12.5 5 8" fill="none" stroke="${ink}" stroke-width="2.2" stroke-linecap="round"/>`)
    }
  `;
}

function renderFormBodyMarkup(
  form: LivingAvatarId,
  pal: PaletteSpec,
  uid: string,
  frame: number,
  mood: BotAvatarMood,
  lagX: number,
  lagY: number,
  dragging: boolean,
  bootProgress: number
): { bodySvg: string; faceInk: string; isNeon: boolean } {
  const liq = `url(#liq-${uid})`;
  const cer = `url(#cer-${uid})`;
  let faceInk = '#0F172A';
  let isNeon = false;

  if (form === 'ceramic-pet') {
    const d = makeOrganicPath(frame * 0.025, 36, 33, dragging ? 2.8 : 1.5);
    const lEar =
      mood === 'failed'
        ? -48
        : mood === 'thinking'
          ? -40
          : mood === 'needs'
            ? -18 + Math.sin(frame * 0.2) * 14
            : -18;
    const rEar = mood === 'failed' ? 48 : mood === 'needs' ? 18 - Math.sin(frame * 0.2) * 14 : 18;
    const earLag = lagX * 0.4;
    return {
      bodySvg: `
        <ellipse cx="${(-22 + earLag).toFixed(1)}" cy="-28" rx="9.5" ry="13.5" fill="${cer}" stroke="#E2E8F0" stroke-width="1.4" transform="rotate(${lEar.toFixed(1)} -22 -18)"/>
        <ellipse cx="${(22 + earLag).toFixed(1)}" cy="-28" rx="9.5" ry="13.5" fill="${cer}" stroke="#E2E8F0" stroke-width="1.4" transform="rotate(${rEar.toFixed(1)} 22 -18)"/>
        <ellipse cx="${(-22 + earLag).toFixed(1)}" cy="-27" rx="4.5" ry="6.8" fill="${pal.c1}" opacity="0.78" transform="rotate(${lEar.toFixed(1)} -22 -18)"/>
        <ellipse cx="${(22 + earLag).toFixed(1)}" cy="-27" rx="4.5" ry="6.8" fill="${pal.c1}" opacity="0.78" transform="rotate(${rEar.toFixed(1)} 22 -18)"/>
        <path d="${d}" fill="${cer}" stroke="#E2E8F0" stroke-width="1.4"/>
        <circle cx="0" cy="-30" r="3.2" fill="${pal.c2}"/>
      `,
      faceInk,
      isNeon
    };
  }

  if (form === 'prism-petal') {
    let petals = '';
    const rot = frame * (mood === 'working' ? 2.4 : mood === 'succeeded' ? 1.4 : 0.45);
    const spread =
      bootProgress < 1
        ? 4 + bootProgress * 14
        : mood === 'succeeded'
          ? 22
          : mood === 'working'
            ? 11
            : mood === 'sleeping'
              ? 8
              : 17;
    for (let i = 0; i < 6; i += 1) {
      const a = i * 60 + rot;
      const r = (a * Math.PI) / 180;
      const ox = Math.cos(r) * spread;
      const oy = Math.sin(r) * spread;
      petals += `<ellipse cx="${ox.toFixed(1)}" cy="${oy.toFixed(1)}" rx="22" ry="15" fill="${i % 2 ? pal.c2 : pal.c1}" opacity="0.52" transform="rotate(${a.toFixed(1)} ${ox.toFixed(1)} ${oy.toFixed(1)})"/>`;
    }
    return {
      bodySvg: `${petals}<circle cx="0" cy="0" r="28" fill="#FFFFFF" opacity="0.95"/>`,
      faceInk,
      isNeon
    };
  }

  if (form === 'aura-jelly') {
    const w1 = Math.sin(frame * (mood === 'working' ? 0.18 : 0.08)) * 4.8;
    const w2 = Math.cos(frame * (mood === 'working' ? 0.18 : 0.08)) * 4.8;
    const memPearls =
      mood === 'memory'
        ? `<circle cx="${(-16 + lagX + w2).toFixed(1)}" cy="46" r="3.5" fill="#FDE047"/><circle cx="${(16 + lagX - w2).toFixed(1)}" cy="46" r="3.5" fill="#FDE047"/>`
        : '';
    return {
      bodySvg: `
        <path d="M -20 12 Q ${(-22 + lagX * 0.6 + w1).toFixed(1)} ${(30 + lagY * 0.4).toFixed(1)} ${(-16 + lagX + w2).toFixed(1)} ${(46 + lagY * 0.5).toFixed(1)}" fill="none" stroke="${pal.c2}" stroke-width="5" stroke-linecap="round" opacity="0.72"/>
        <path d="M -7 14 Q ${(-7 + lagX * 0.6 - w2).toFixed(1)} ${(34 + lagY * 0.4).toFixed(1)} ${(-4 + lagX - w1).toFixed(1)} ${(50 + lagY * 0.5).toFixed(1)}" fill="none" stroke="${pal.c1}" stroke-width="5" stroke-linecap="round" opacity="0.88"/>
        <path d="M 7 14 Q ${(7 + lagX * 0.6 + w2).toFixed(1)} ${(34 + lagY * 0.4).toFixed(1)} ${(4 + lagX + w1).toFixed(1)} ${(50 + lagY * 0.5).toFixed(1)}" fill="none" stroke="${pal.c1}" stroke-width="5" stroke-linecap="round" opacity="0.88"/>
        <path d="M 20 12 Q ${(22 + lagX * 0.6 - w1).toFixed(1)} ${(30 + lagY * 0.4).toFixed(1)} ${(16 + lagX - w2).toFixed(1)} ${(46 + lagY * 0.5).toFixed(1)}" fill="none" stroke="${pal.c2}" stroke-width="5" stroke-linecap="round" opacity="0.72"/>
        ${memPearls}
        <path d="M -38 10 C -40 -24, -22 -38, 0 -38 C 22 -38, 40 -24, 38 10 C 38 20, 24 18, 12 18 L -12 18 C -24 18, -38 20, -38 10 Z" fill="${liq}"/>
        <ellipse cx="-14" cy="-20" rx="12" ry="5" fill="#FFF" opacity="0.58" transform="rotate(-24 -14 -20)"/>
      `,
      faceInk,
      isNeon
    };
  }

  if (form === 'cloud-puff') {
    const cloudFill = mood === 'failed' ? '#CBD5E1' : cer;
    const rain =
      mood === 'failed'
        ? `<path d="M 0 34 Q 4 42 0 46 Q -4 42 0 34 Z" fill="#38BDF8" transform="translate(${(Math.sin(frame * 0.1) * 4).toFixed(1)}, ${((frame * 0.75) % 14).toFixed(1)})"/>`
        : '';
    const rainbow =
      mood === 'succeeded'
        ? `<path d="M -28 -28 A 28 28 0 0 1 28 -28" fill="none" stroke="#FB7185" stroke-width="3"/><path d="M -24 -28 A 24 24 0 0 1 24 -28" fill="none" stroke="#FBBF24" stroke-width="3"/><path d="M -20 -28 A 20 20 0 0 1 20 -28" fill="none" stroke="#38BDF8" stroke-width="3"/>`
        : '';
    return {
      bodySvg: `
        ${rainbow}
        <g fill="${cloudFill}" stroke="#E2E8F0" stroke-width="1.2">
          <circle cx="-25" cy="4" r="18"/>
          <circle cx="25" cy="4" r="18"/>
          <circle cx="-17" cy="-16" r="19"/>
          <circle cx="17" cy="-16" r="19"/>
          <circle cx="0" cy="-22" r="20"/>
          <ellipse cx="0" cy="12" rx="31" ry="16"/>
        </g>
        <circle cx="0" cy="-4" r="25" fill="${cloudFill}"/>
        <circle cx="-18" cy="-20" r="4" fill="${pal.c1}" opacity="0.7"/>
        <circle cx="18" cy="-20" r="4" fill="${pal.c1}" opacity="0.7"/>
        ${rain}
      `,
      faceInk,
      isNeon
    };
  }

  if (form === 'astro-capsule') {
    faceInk = '#67E8F9';
    isNeon = true;
    const antX = (lagX * 0.85 + Math.sin(frame * 0.08) * 2.5).toFixed(1);
    const scanLine =
      mood === 'patrol'
        ? `<line x1="${(Math.sin(frame * 0.08) * 19).toFixed(1)}" y1="-15" x2="${(Math.sin(frame * 0.08) * 19).toFixed(1)}" y2="13" stroke="#38BDF8" stroke-width="2" opacity="0.8"/>`
        : '';
    return {
      bodySvg: `
        <path d="M 0 -35 Q ${(lagX * 0.4).toFixed(1)} -46 ${antX} -51" fill="none" stroke="#94A3B8" stroke-width="3" stroke-linecap="round"/>
        <circle cx="${antX}" cy="-53" r="5" fill="${pal.c2}"/>
        <rect x="-40" y="-7" width="8" height="16" rx="4" fill="${pal.c2}"/>
        <rect x="32" y="-7" width="8" height="16" rx="4" fill="${pal.c2}"/>
        <rect x="-36" y="-36" width="72" height="70" rx="33" fill="${cer}" stroke="#E2E8F0" stroke-width="1.6"/>
        <rect x="-27" y="-19" width="54" height="36" rx="18" fill="#0F172A"/>
        <path d="M -18 -13 Q 0 -18 16 -12" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" opacity="0.28"/>
        ${scanLine}
      `,
      faceInk,
      isNeon
    };
  }

  if (form === 'cream-duck') {
    const flap =
      mood === 'needs' || mood === 'succeeded' || bootProgress < 1
        ? Math.sin(frame * 0.28) * 18
        : mood === 'working'
          ? Math.sin(frame * 0.18) * 10
          : Math.sin(frame * 0.07) * 4;
    const tuftLag = (lagX * 0.35).toFixed(1);
    const d = makeOrganicPath(frame * 0.028, 36, 33, dragging ? 2.6 : 1.5);
    return {
      bodySvg: `
        <path d="M -3 -34 Q ${(-6 + Number(tuftLag)).toFixed(1)} -47 ${(2 + Number(tuftLag)).toFixed(1)} -43 Q ${(6 + Number(tuftLag)).toFixed(1)} -49 7 -35" fill="none" stroke="${pal.c2}" stroke-width="4" stroke-linecap="round"/>
        <ellipse cx="-38" cy="6" rx="9.5" ry="6" fill="${liq}" transform="rotate(${(-20 - flap).toFixed(1)} -32 6)"/>
        <ellipse cx="38" cy="6" rx="9.5" ry="6" fill="${liq}" transform="rotate(${(20 + flap).toFixed(1)} 32 6)"/>
        <path d="${d}" fill="${liq}"/>
        <ellipse cx="-12" cy="-16" rx="10" ry="4.5" fill="#FFFFFF" opacity="0.52" transform="rotate(-24 -12 -16)"/>
      `,
      faceInk,
      isNeon
    };
  }

  if (form === 'holo-core') {
    const r1 = (frame * (mood === 'working' ? 2.5 : mood === 'failed' ? 0.15 : 0.65)) % 360;
    const r2 = (-frame * (mood === 'working' ? 2.0 : 0.5)) % 360;
    const ringColor = mood === 'failed' ? '#FB7185' : pal.c2;
    const sats =
      mood === 'delegating'
        ? `<circle cx="48" cy="0" r="4.8" fill="#38BDF8"/><circle cx="-48" cy="0" r="4.8" fill="#FBBF24"/><circle cx="0" cy="19" r="4.8" fill="#A78BFA"/>`
        : `<circle cx="48" cy="0" r="4.2" fill="${ringColor}"/>`;
    return {
      bodySvg: `
        <g transform="rotate(${r1.toFixed(1)})">
          <ellipse cx="0" cy="0" rx="48" ry="19" fill="none" stroke="${ringColor}" stroke-width="2" opacity="0.58"/>
          ${sats}
        </g>
        <g transform="rotate(${(r2 + 60).toFixed(1)})">
          <ellipse cx="0" cy="0" rx="46" ry="18" fill="none" stroke="${pal.c1}" stroke-width="2" opacity="0.72"/>
          <circle cx="-46" cy="0" r="3.5" fill="#FBBF24"/>
        </g>
        <circle cx="0" cy="0" r="31" fill="${liq}"/>
        <circle cx="0" cy="0" r="25" fill="#FFFFFF" opacity="0.86"/>
      `,
      faceInk,
      isNeon
    };
  }

  if (form === 'ghost-mochi') {
    const w = Math.sin(frame * 0.08) * 3;
    const wave = mood === 'needs' ? Math.sin(frame * 0.24) * 11 : Math.sin(frame * 0.06) * 2.5;
    const haloY = mood === 'sleeping' ? -10 : -44;
    return {
      bodySvg: `
        <ellipse cx="${(lagX * 0.4).toFixed(1)}" cy="${haloY}" rx="16" ry="4" fill="none" stroke="#FBBF24" stroke-width="2.8" opacity="0.9"/>
        <ellipse cx="-40" cy="${(5 - wave).toFixed(1)}" rx="6.5" ry="4.5" fill="${cer}" stroke="#E2E8F0" stroke-width="1.2" transform="rotate(-24 -40 5)"/>
        <ellipse cx="40" cy="${(5 + wave).toFixed(1)}" rx="6.5" ry="4.5" fill="${cer}" stroke="#E2E8F0" stroke-width="1.2" transform="rotate(24 40 5)"/>
        <path d="M -33 14 C -33 -20, -20 -35, 0 -35 C 20 -35, 33 -20, 33 14 L ${(33 + lagX * 0.45).toFixed(1)} ${(32 + lagY * 0.25).toFixed(1)} Q ${(22 + lagX * 0.5).toFixed(1)} ${(25 + w).toFixed(1)} ${(11 + lagX * 0.5).toFixed(1)} ${(32 - w).toFixed(1)} Q ${(0 + lagX * 0.5).toFixed(1)} ${(25 + w).toFixed(1)} ${(-11 + lagX * 0.5).toFixed(1)} ${(32 - w).toFixed(1)} Q ${(-22 + lagX * 0.5).toFixed(1)} ${(25 + w).toFixed(1)} ${(-33 + lagX * 0.45).toFixed(1)} ${(32 + lagY * 0.25).toFixed(1)} Z" fill="${cer}" stroke="${pal.c1}" stroke-width="2"/>
      `,
      faceInk,
      isNeon
    };
  }

  // Default: liquid-spirit
  const d = makeOrganicPath(
    frame * (mood === 'working' ? 0.07 : 0.032),
    38,
    35,
    dragging || mood === 'working' ? 3.2 : 2
  );
  return {
    bodySvg: `
      <path d="${d}" fill="${liq}"/>
      <ellipse cx="-14" cy="-18" rx="12" ry="5.2" fill="#FFFFFF" opacity="0.58" transform="rotate(-24 -14 -18)"/>
      <circle cx="16" cy="-19" r="2.4" fill="#FFFFFF" opacity="0.48"/>
    `,
    faceInk,
    isNeon
  };
}

/**
 * Full spring-physics interactive Living Bot Avatar with per-entity unique boot-up combo,
 * grab/pull/stretch/slingshot release, triple-tap spin, head-petting, and 10 live mood animations.
 */
function InteractiveLivingSvg({
  form,
  accent,
  mood,
  playBoot
}: {
  form: LivingAvatarId;
  accent: string;
  mood: BotAvatarMood;
  playBoot: boolean;
}) {
  const rawUid = useId().replace(/:/g, '');
  const svgRef = useRef<SVGSVGElement | null>(null);
  const moodRef = useRef<BotAvatarMood>(mood);
  const formRef = useRef<LivingAvatarId>(form);
  const accentRef = useRef<string>(accent);
  moodRef.current = mood;
  formRef.current = form;
  accentRef.current = accent;

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;

    const CX = 64;
    const CY = 66;
    const phys = {
      x: 0,
      y: playBoot ? 16 : 0,
      vx: 0,
      vy: playBoot ? -6 : 0,
      trailX: 0,
      trailY: 0,
      sx: playBoot ? 0.15 : 1,
      sy: playBoot ? 0.15 : 1,
      svx: 0,
      svy: 0,
      rot: 0,
      vrot: 0,
      eyeOpen: playBoot ? 0 : 1,
      lookX: 0,
      lookY: 0,
      targetLookX: 0,
      targetLookY: 0
    };

    let dragging = false;
    let dragStartX = 0;
    let dragStartY = 0;
    let dragMoved = false;
    let stretchMag = 0;
    let stretchAngle = 0;
    let petEnergy = 0;
    let lastHoverX: number | null = null;
    let tapCount = 0;
    let lastTapTime = 0;
    let happyTimer = 0;
    let dizzyTimer = 0;
    const bootStart = performance.now();
    let bootActive = playBoot;

    const particles: Array<{
      kind: 'star' | 'heart' | 'ripple';
      x: number;
      y: number;
      vx: number;
      vy: number;
      r: number;
      life: number;
      color: string;
    }> = [];

    const spawnParticle = (
      kind: 'star' | 'heart',
      x: number,
      y: number,
      vx: number,
      vy: number,
      color: string
    ) => {
      particles.push({ kind, x, y, vx, vy, r: 0, life: 1, color });
    };

    const spawnRipple = (color: string) => {
      particles.push({
        kind: 'ripple',
        x: CX + phys.x,
        y: CY + phys.y,
        vx: 0,
        vy: 0,
        r: 22,
        life: 1,
        color
      });
    };

    const toSvgPoint = (e: PointerEvent) => {
      const rect = svg.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * 128,
        y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * 128
      };
    };

    const onPointerDown = (e: PointerEvent) => {
      e.stopPropagation();
      const pt = toSvgPoint(e);
      dragging = true;
      dragMoved = false;
      bootActive = false;
      dragStartX = pt.x;
      dragStartY = pt.y;
      try {
        svg.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failure
      }
      phys.svx += 0.08;
      phys.svy -= 0.08;
    };

    const onPointerMove = (e: PointerEvent) => {
      const pt = toSvgPoint(e);
      const dxC = pt.x - (CX + phys.x);
      const dyC = pt.y - (CY + phys.y);
      phys.targetLookX = Math.max(-1, Math.min(1, dxC / 48));
      phys.targetLookY = Math.max(-1, Math.min(1, dyC / 48));

      if (dragging) {
        const pullX = pt.x - CX;
        const pullY = pt.y - CY;
        if (Math.hypot(pt.x - dragStartX, pt.y - dragStartY) > 4) dragMoved = true;
        const dist = Math.hypot(pullX, pullY);
        const maxPull = 32;
        const eased = dist > 0 ? maxPull * (1 - Math.exp(-dist / 42)) : 0;
        const ang = Math.atan2(pullY, pullX);
        phys.x = Math.cos(ang) * eased;
        phys.y = Math.sin(ang) * eased;
        stretchMag = eased / maxPull;
        stretchAngle = (ang * 180) / Math.PI;
        return;
      }

      if (
        Math.abs(dxC) < 28 &&
        dyC > -45 &&
        dyC < -4 &&
        lastHoverX !== null &&
        Math.abs(pt.x - lastHoverX) > 2
      ) {
        petEnergy = Math.min(1, petEnergy + 0.16);
        if (petEnergy > 0.55 && Math.random() < 0.2) {
          spawnParticle(
            'heart',
            CX + phys.x + (Math.random() - 0.5) * 20,
            CY + phys.y - 28,
            (Math.random() - 0.5) * 0.5,
            -1.1,
            '#FB7185'
          );
        }
      }
      lastHoverX = pt.x;
    };

    const endDrag = (e: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      try {
        svg.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore release failure
      }
      const pal = getPalette(accentRef.current);
      if (!dragMoved) {
        const now = performance.now();
        tapCount = now - lastTapTime < 550 ? tapCount + 1 : 1;
        lastTapTime = now;
        phys.svx += 0.16;
        phys.svy -= 0.16;
        phys.vy -= 4;
        if (tapCount >= 3) {
          happyTimer = 90;
          phys.vrot += 24;
          tapCount = 0;
          for (let i = 0; i < 5; i += 1) {
            const a = (i / 5) * Math.PI * 2;
            spawnParticle(
              'heart',
              CX + phys.x,
              CY + phys.y,
              Math.cos(a) * 1.6,
              Math.sin(a) * 1.6 - 0.9,
              '#FB7185'
            );
          }
        } else {
          happyTimer = 34;
          spawnParticle(
            'star',
            CX + phys.x + (Math.random() - 0.5) * 18,
            CY + phys.y - 24,
            (Math.random() - 0.5) * 0.9,
            -1.4,
            '#FBBF24'
          );
        }
      } else {
        const mag = Math.hypot(phys.x, phys.y);
        phys.vx = -phys.x * 0.26;
        phys.vy = -phys.y * 0.26;
        if (mag > 16) {
          dizzyTimer = 55;
          spawnRipple(pal.c2);
        }
      }
      stretchMag = 0;
    };

    const onWindowPointerMove = (e: PointerEvent) => {
      if (dragging) return;
      const rect = svg.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      phys.targetLookX = Math.max(-1, Math.min(1, (e.clientX - cx) / 180));
      phys.targetLookY = Math.max(-1, Math.min(1, (e.clientY - cy) / 180));
    };

    svg.addEventListener('pointerdown', onPointerDown);
    svg.addEventListener('pointermove', onPointerMove);
    svg.addEventListener('pointerup', endDrag);
    svg.addEventListener('pointercancel', endDrag);
    window.addEventListener('pointermove', onWindowPointerMove, { passive: true });

    let frame = 0;
    let rafId = 0;

    const tick = (now: number) => {
      frame += 1;
      const pal = getPalette(accentRef.current);
      const curMood = moodRef.current;
      const curForm = formRef.current;

      const bp = bootActive ? Math.min(1, (now - bootStart) / 1350) : 1;
      if (bp >= 1) bootActive = false;

      let targetSX = 1;
      let targetSY = 1;
      let targetRot = 0;
      let targetY = 0;
      let bodyOpacity = 1;
      let bootFx = '';

      if (bootActive) {
        if (curForm === 'liquid-spirit') {
          if (bp < 0.35) {
            const p = bp / 0.35;
            targetY = -44 * (1 - p * p);
            targetSX = 0.45;
            targetSY = 0.85;
            phys.eyeOpen = 0;
          } else if (bp < 0.65) {
            targetY = 5;
            targetSX = 1.24;
            targetSY = 0.76;
            phys.eyeOpen = (bp - 0.35) / 0.3;
            const r = 18 + ((bp - 0.35) / 0.3) * 34;
            bootFx = `<circle cx="${CX}" cy="${CY}" r="${r.toFixed(1)}" fill="none" stroke="${pal.c2}" stroke-width="2" opacity="${(1 - (bp - 0.35) / 0.3).toFixed(2)}"/>`;
          } else {
            phys.eyeOpen = 1;
          }
        } else if (curForm === 'ceramic-pet') {
          targetY = bp < 0.4 ? 26 * (1 - bp / 0.4) : bp < 0.75 ? -5 : 0;
          targetRot = bp > 0.35 && bp < 0.85 ? Math.sin((bp - 0.35) * Math.PI * 4) * 9 : 0;
          phys.eyeOpen = bp < 0.45 ? 0 : 1;
        } else if (curForm === 'prism-petal') {
          targetSX = 0.4 + bp * 0.6;
          targetSY = 0.4 + bp * 0.6;
          targetRot = (1 - bp) * -80;
          phys.eyeOpen = bp < 0.5 ? 0 : 1;
        } else if (curForm === 'aura-jelly') {
          targetY = (1 - bp) * 32 - Math.sin(bp * Math.PI * 2) * 8;
          targetSX = 1 - Math.sin(bp * Math.PI * 2) * 0.12;
          targetSY = 1 + Math.sin(bp * Math.PI * 2) * 0.12;
          phys.eyeOpen = bp < 0.35 ? 0 : 1;
        } else if (curForm === 'cloud-puff') {
          if (bp < 0.45) {
            const p = 1 - bp / 0.45;
            targetSX = 0.5 + (1 - p) * 0.5;
            targetSY = 0.5 + (1 - p) * 0.5;
            phys.eyeOpen = 0;
            bootFx = `<circle cx="${(CX - p * 40).toFixed(1)}" cy="${CY}" r="11" fill="#FFF" opacity="0.8"/><circle cx="${(CX + p * 40).toFixed(1)}" cy="${CY}" r="11" fill="#FFF" opacity="0.8"/>`;
          } else {
            phys.eyeOpen = 1;
          }
        } else if (curForm === 'astro-capsule') {
          targetY = bp < 0.35 ? -26 * (1 - bp / 0.35) : 0;
          phys.eyeOpen = bp < 0.65 ? 0 : 1;
          if (bp >= 0.35 && bp < 0.75) {
            const lx = -22 + ((bp - 0.35) / 0.4) * 44;
            bootFx = `<line x1="${(CX + lx).toFixed(1)}" y1="${CY - 14}" x2="${(CX + lx).toFixed(1)}" y2="${CY + 12}" stroke="#38BDF8" stroke-width="2.4" opacity="0.9"/>`;
          }
        } else if (curForm === 'cream-duck') {
          targetY = -Math.abs(Math.sin(bp * Math.PI * 2)) * 18;
          targetRot = Math.sin(bp * Math.PI * 2) * 8;
          phys.eyeOpen = 1;
        } else if (curForm === 'holo-core') {
          targetSX = 0.35 + bp * 0.65;
          targetSY = 0.35 + bp * 0.65;
          phys.eyeOpen = bp < 0.5 ? 0 : 1;
        } else if (curForm === 'ghost-mochi') {
          bodyOpacity = Math.min(1, bp * 1.4);
          targetY = (1 - bp) * 20;
          phys.eyeOpen = bp < 0.3 ? 0 : 1;
        }
      } else {
        phys.eyeOpen = Math.min(1, phys.eyeOpen + 0.12);
        const br = Math.sin(frame * 0.045);
        targetSX = 1 + br * 0.024;
        targetSY = 1 - br * 0.024;
        targetY = br * 2.2;
        if (curMood === 'working') {
          targetSX = 0.97;
          targetSY = 1.03;
          targetY = -2 + Math.sin(frame * 0.1) * 2.5;
        } else if (curMood === 'thinking') {
          targetY = -4;
          targetRot = 5;
        } else if (curMood === 'patrol') {
          targetRot = Math.sin(frame * 0.045) * 6;
        } else if (curMood === 'needs') {
          targetY = -2 + Math.sin(frame * 0.09) * 2.5;
          targetRot = Math.sin(frame * 0.09) * 4;
        } else if (curMood === 'succeeded') {
          targetY = -4 + Math.sin(frame * 0.09) * 3;
        } else if (curMood === 'failed') {
          targetY = 3;
          targetRot = -5 + Math.sin(frame * 0.14) * 2.2;
        } else if (curMood === 'sleeping') {
          targetSX = 1.1;
          targetSY = 0.86;
          targetY = 5;
        }
      }

      if (!dragging) {
        phys.vx = (phys.vx + (0 - phys.x) * 0.14) * 0.76;
        phys.vy = (phys.vy + (targetY - phys.y) * 0.14) * 0.76;
        phys.x += phys.vx;
        phys.y += phys.vy;
      }

      phys.trailX += (phys.x - phys.trailX) * 0.16;
      phys.trailY += (phys.y - phys.trailY) * 0.16;
      const lagX = Math.max(-16, Math.min(16, (phys.trailX - phys.x) * 0.8));
      const lagY = Math.max(-14, Math.min(14, (phys.trailY - phys.y) * 0.7));

      const stretchX = dragging ? 1 + stretchMag * 0.28 : targetSX;
      const stretchY = dragging ? 1 - stretchMag * 0.18 : targetSY;
      phys.svx = (phys.svx + (stretchX - phys.sx) * 0.18) * 0.72;
      phys.svy = (phys.svy + (stretchY - phys.sy) * 0.18) * 0.72;
      phys.sx += phys.svx;
      phys.sy += phys.svy;

      phys.vrot = (phys.vrot + (targetRot - phys.rot) * 0.14) * 0.76;
      phys.rot += phys.vrot;
      phys.lookX += (phys.targetLookX - phys.lookX) * 0.12;
      phys.lookY += (phys.targetLookY - phys.lookY) * 0.12;

      petEnergy = Math.max(0, petEnergy - 0.014);
      if (happyTimer > 0) happyTimer -= 1;
      if (dizzyTimer > 0) dizzyTimer -= 1;

      const px = CX + phys.x;
      const py = CY + phys.y;
      const fx = phys.lookX * 5.2 + (curMood === 'patrol' ? Math.sin(frame * 0.05) * 4.5 : 0);
      const fy = phys.lookY * 3.8;

      const isHappy = happyTimer > 0 || petEnergy > 0.45 || (bootActive && bp > 0.72);
      const isStrained = dragging && stretchMag > 0.48;
      const isDizzy = dizzyTimer > 0;
      const blinkClosed = !bootActive && frame % 230 > 220;
      const eOpen = blinkClosed ? 0.08 : phys.eyeOpen;

      const { bodySvg, faceInk, isNeon } = renderFormBodyMarkup(
        curForm,
        pal,
        rawUid,
        frame,
        curMood,
        lagX,
        lagY,
        dragging,
        bp
      );
      const faceSvg = renderFaceMarkup(
        faceInk,
        isNeon,
        curForm,
        curMood,
        eOpen,
        isHappy,
        isStrained,
        isDizzy,
        frame
      );

      let auraSvg = '';
      if (curMood === 'working') {
        const ang = frame * 0.065;
        auraSvg = `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="52" fill="none" stroke="${pal.c2}" stroke-width="1.8" opacity="0.32"/><circle cx="${(px + Math.cos(ang) * 52).toFixed(1)}" cy="${(py + Math.sin(ang) * 52).toFixed(1)}" r="4" fill="${pal.c2}"/>`;
      } else if (curMood === 'patrol' && curForm !== 'astro-capsule') {
        const rr = 40 + ((frame * 0.55) % 22);
        const ro = Math.max(0, 1 - (rr - 40) / 22) * 0.65;
        auraSvg = `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${rr.toFixed(1)}" fill="none" stroke="${pal.c2}" stroke-width="2" opacity="${ro.toFixed(2)}"/>`;
      } else if (curMood === 'delegating' && curForm !== 'holo-core') {
        const a = frame * 0.055;
        auraSvg = `<circle cx="${(px + Math.cos(a) * 50).toFixed(1)}" cy="${(py + Math.sin(a) * 50).toFixed(1)}" r="7" fill="${pal.c2}" stroke="#FFF" stroke-width="1.8"/><circle cx="${(px - Math.cos(a) * 50).toFixed(1)}" cy="${(py - Math.sin(a) * 50).toFixed(1)}" r="7" fill="#34D399" stroke="#FFF" stroke-width="1.8"/>`;
      } else if (curMood === 'needs') {
        const ro = 0.35 + Math.sin(frame * 0.09) * 0.3;
        auraSvg = `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="52" fill="none" stroke="#F59E0B" stroke-width="2.6" opacity="${ro.toFixed(2)}"/>`;
      } else if (curMood === 'failed') {
        const ro = 0.35 + Math.sin(frame * 0.09) * 0.3;
        auraSvg = `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="52" fill="none" stroke="#FB7185" stroke-width="2.6" opacity="${ro.toFixed(2)}"/>`;
      }

      let partSvg = '';
      for (let i = particles.length - 1; i >= 0; i -= 1) {
        const p = particles[i];
        p.life -= 0.024;
        if (p.life <= 0) {
          particles.splice(i, 1);
          continue;
        }
        if (p.kind === 'ripple') {
          p.r += 1.4;
          partSvg += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${p.r.toFixed(1)}" fill="none" stroke="${p.color}" stroke-width="2" opacity="${(p.life * 0.55).toFixed(2)}"/>`;
        } else if (p.kind === 'heart') {
          p.x += p.vx;
          p.y += p.vy;
          partSvg += `<path d="M0 -3 C-3 -7 -8 -3 -5 1 L0 6 L5 1 C8 -3 3 -7 0 -3 Z" fill="${p.color}" opacity="${p.life.toFixed(2)}" transform="translate(${p.x.toFixed(1)},${p.y.toFixed(1)}) scale(${(0.65 + p.life * 0.45).toFixed(2)})"/>`;
        } else {
          p.x += p.vx;
          p.y += p.vy;
          p.vy += 0.03;
          partSvg += `<path d="M0 -5 L1.5 -1.5 L5 0 L1.5 1.5 L0 5 L-1.5 1.5 L-5 0 L-1.5 -1.5 Z" fill="${p.color}" opacity="${p.life.toFixed(2)}" transform="translate(${p.x.toFixed(1)},${p.y.toFixed(1)}) scale(${(0.6 + p.life * 0.4).toFixed(2)})"/>`;
        }
      }

      const transformStr = dragging
        ? `translate(${px.toFixed(1)}, ${py.toFixed(1)}) rotate(${stretchAngle.toFixed(1)}) scale(${phys.sx.toFixed(3)}, ${phys.sy.toFixed(3)}) rotate(${(-stretchAngle).toFixed(1)})`
        : `translate(${px.toFixed(1)}, ${py.toFixed(1)}) rotate(${phys.rot.toFixed(2)}) scale(${phys.sx.toFixed(3)}, ${phys.sy.toFixed(3)})`;

      svg.innerHTML = `
        <defs>
          <radialGradient id="liq-${rawUid}" cx="34%" cy="28%" r="72%">
            <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.95"/>
            <stop offset="38%" stop-color="${pal.c1}"/>
            <stop offset="76%" stop-color="${pal.c2}"/>
            <stop offset="100%" stop-color="${pal.c3}"/>
          </radialGradient>
          <linearGradient id="cer-${rawUid}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#FFFFFF"/><stop offset="100%" stop-color="#F1F5F9"/>
          </linearGradient>
        </defs>
        ${bootFx}
        ${auraSvg}
        <ellipse cx="${px.toFixed(1)}" cy="108" rx="${(24 * phys.sx).toFixed(1)}" ry="4.5" fill="${pal.c3}" opacity="0.14"/>
        <g opacity="${bodyOpacity.toFixed(2)}" transform="${transformStr}">
          ${bodySvg}
          <g transform="translate(${fx.toFixed(1)}, ${fy.toFixed(1)})">${faceSvg}</g>
        </g>
        ${partSvg}
      `;

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      svg.removeEventListener('pointerdown', onPointerDown);
      svg.removeEventListener('pointermove', onPointerMove);
      svg.removeEventListener('pointerup', endDrag);
      svg.removeEventListener('pointercancel', endDrag);
      window.removeEventListener('pointermove', onWindowPointerMove);
    };
  }, [form, accent, playBoot, rawUid]);

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 128 128"
      className="h-full w-full cursor-grab overflow-visible touch-none active:cursor-grabbing"
      aria-hidden="true"
    />
  );
}

/**
 * Lightweight zero-rAF static SVG for compact list items and historical messages.
 */
function StaticLivingSvg({
  form,
  accent,
  mood = 'idle'
}: {
  form: LivingAvatarId;
  accent: string;
  mood?: BotAvatarMood;
}) {
  const rawUid = useId().replace(/:/g, '');
  const pal = getPalette(accent);
  const { bodySvg, faceInk, isNeon } = renderFormBodyMarkup(
    form,
    pal,
    rawUid,
    0,
    mood,
    0,
    0,
    false,
    1
  );
  const faceSvg = renderFaceMarkup(faceInk, isNeon, form, mood, 1, false, false, false, 0);

  const markup = `
    <defs>
      <radialGradient id="liq-${rawUid}" cx="34%" cy="28%" r="72%">
        <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.95"/>
        <stop offset="38%" stop-color="${pal.c1}"/>
        <stop offset="76%" stop-color="${pal.c2}"/>
        <stop offset="100%" stop-color="${pal.c3}"/>
      </radialGradient>
      <linearGradient id="cer-${rawUid}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#FFFFFF"/><stop offset="100%" stop-color="#F1F5F9"/>
      </linearGradient>
    </defs>
    <ellipse cx="64" cy="108" rx="24" ry="4.5" fill="${pal.c3}" opacity="0.14"/>
    <g transform="translate(64, 66)">
      ${bodySvg}
      ${faceSvg}
    </g>
  `;

  return (
    <svg
      viewBox="0 0 128 128"
      className="h-full w-full overflow-visible"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
}

export function BotAvatarBadge({
  bot,
  size = 'md',
  mood = 'idle',
  interactive = false,
  playBoot = false
}: {
  bot?: Pick<BotProfile, 'name' | 'avatar'> | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  mood?: BotAvatarMood;
  interactive?: boolean;
  playBoot?: boolean;
}) {
  const sizeClass =
    size === 'xs'
      ? 'h-5 w-5'
      : size === 'sm'
        ? 'h-7 w-7'
        : size === 'lg'
          ? 'h-12 w-12'
          : size === 'xl'
            ? 'h-16 w-16'
            : size === '2xl'
              ? 'h-20 w-20'
              : 'h-8 w-8';

  const form = resolveLivingPreset(bot?.avatar?.preset);
  const accent = bot?.avatar?.accent ?? 'sky';

  return (
    <span
      className={`inline-flex shrink-0 overflow-visible select-none transition-transform duration-200 ${interactive ? '' : 'hover:scale-105'} ${sizeClass}`}
      title={bot?.name}
    >
      {interactive ? (
        <InteractiveLivingSvg form={form} accent={accent} mood={mood} playBoot={playBoot} />
      ) : (
        <StaticLivingSvg form={form} accent={accent} mood={mood} />
      )}
    </span>
  );
}

export function BotGroupAvatar({
  members,
  size = 'md'
}: {
  members: Array<Pick<BotProfile, 'id' | 'name' | 'avatar'>>;
  size?: 'sm' | 'md';
}) {
  const shown = members.slice(0, 2);
  if (shown.length <= 1) {
    return <BotAvatarBadge bot={shown[0]} size={size} />;
  }

  const boxClass = size === 'sm' ? 'h-7 w-7 rounded-lg' : 'h-8 w-8 rounded-xl';
  const subClass = size === 'sm' ? 'h-4.5 w-4.5' : 'h-5 w-5';

  return (
    <span className={`relative inline-flex shrink-0 items-center justify-center ${boxClass}`}>
      <span className={`absolute left-0 top-0 overflow-visible ${subClass}`}>
        <StaticLivingSvg
          form={resolveLivingPreset(shown[0].avatar?.preset)}
          accent={shown[0].avatar?.accent ?? 'sky'}
        />
      </span>
      <span className={`absolute bottom-0 right-0 overflow-visible ${subClass}`}>
        <StaticLivingSvg
          form={resolveLivingPreset(shown[1].avatar?.preset)}
          accent={shown[1].avatar?.accent ?? 'violet'}
        />
      </span>
    </span>
  );
}
