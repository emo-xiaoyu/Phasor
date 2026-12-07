import type { BotProfile, CanvasAccent } from '@phasor/protocol';

export interface BotAvatarPresetMeta {
  id: string;
  labelZh: string;
  labelEn: string;
  defaultAccent: CanvasAccent;
}

export const BOT_AVATAR_PRESETS: BotAvatarPresetMeta[] = [
  { id: 'jade-whale', labelZh: '小蓝鲸', labelEn: 'Whale', defaultAccent: 'sky' },
  { id: 'pink-octo', labelZh: '粉章鱼', labelEn: 'Octo', defaultAccent: 'violet' },
  { id: 'cream-seal', labelZh: '奶油海豹', labelEn: 'Seal', defaultAccent: 'slate' },
  { id: 'coral-crab', labelZh: '珊瑚蟹', labelEn: 'Crab', defaultAccent: 'rose' },
  { id: 'star-penguin', labelZh: '星光企鹅', labelEn: 'Penguin', defaultAccent: 'sky' },
  { id: 'mint-bear', labelZh: '薄荷熊', labelEn: 'Bear', defaultAccent: 'sage' },
  { id: 'amber-shiba', labelZh: '琥珀柴', labelEn: 'Shiba', defaultAccent: 'amber' },
  { id: 'violet-jelly', labelZh: '紫水母', labelEn: 'Jelly', defaultAccent: 'violet' }
];

const BG_GRADIENT: Record<string, [string, string]> = {
  sky: ['#E0F2FE', '#BAE6FD'],
  violet: ['#F3E8FF', '#DDD6FE'],
  sage: ['#DCFCE7', '#BBF7D0'],
  amber: ['#FEF3C7', '#FDE68A'],
  rose: ['#FFE4E6', '#FECDD3'],
  slate: ['#F1F5F9', '#E2E8F0']
};

function CutePetSvg({ preset, accent }: { preset: string; accent: string }) {
  const [c1, c2] = BG_GRADIENT[accent] ?? BG_GRADIENT.sky;
  const uid = `${preset}-${accent}`;

  return (
    <svg viewBox="0 0 64 64" className="h-full w-full" aria-hidden="true">
      <defs>
        <linearGradient id={`bg-${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={c1} />
          <stop offset="100%" stopColor={c2} />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill={`url(#bg-${uid})`} />

      {preset === 'pink-octo' ? (
        <g>
          <path
            d="M16 40c0-11 7-20 16-20s16 9 16 20c0 5-2 9-4 11-2 2-4-1-5-3-1 3-3 5-5 5s-4-2-5-5c-1 2-3 5-5 5s-4-2-5-5c-1 2-3 5-5 3-2-2-4-6-4-11z"
            fill="#C084FC"
            stroke="#3B0764"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <circle cx="25" cy="34" r="3" fill="#1E1B4B" />
          <circle cx="39" cy="34" r="3" fill="#1E1B4B" />
          <circle cx="26" cy="33" r="1" fill="#FFF" />
          <circle cx="40" cy="33" r="1" fill="#FFF" />
          <ellipse cx="20" cy="38" rx="3" ry="1.8" fill="#F472B6" opacity="0.65" />
          <ellipse cx="44" cy="38" rx="3" ry="1.8" fill="#F472B6" opacity="0.65" />
          <path d="M29 39c1.5 2 4.5 2 6 0" fill="none" stroke="#3B0764" strokeWidth="2" strokeLinecap="round" />
        </g>
      ) : preset === 'cream-seal' ? (
        <g>
          <ellipse cx="32" cy="39" rx="19" ry="15" fill="#F8FAFC" stroke="#334155" strokeWidth="2.2" />
          <path d="M13 43c-3 2-4 5-1 6s6-1 8-3" fill="#E2E8F0" stroke="#334155" strokeWidth="2" strokeLinecap="round" />
          <path d="M51 43c3 2 4 5 1 6s-6-1-8-3" fill="#E2E8F0" stroke="#334155" strokeWidth="2" strokeLinecap="round" />
          <circle cx="25" cy="34" r="2.8" fill="#0F172A" />
          <circle cx="39" cy="34" r="2.8" fill="#0F172A" />
          <circle cx="26" cy="33" r="1" fill="#FFF" />
          <circle cx="40" cy="33" r="1" fill="#FFF" />
          <ellipse cx="32" cy="38" rx="3.2" ry="2.2" fill="#334155" />
          <path d="M28 42c1.5 1.8 3.2 1.2 4 0 .8 1.2 2.5 1.8 4 0" fill="none" stroke="#334155" strokeWidth="1.8" strokeLinecap="round" />
          <ellipse cx="20" cy="38" rx="3" ry="1.7" fill="#FDA4AF" opacity="0.7" />
          <ellipse cx="44" cy="38" rx="3" ry="1.7" fill="#FDA4AF" opacity="0.7" />
        </g>
      ) : preset === 'coral-crab' ? (
        <g>
          <path d="M16 26c-5-4-4-11 2-11 3 0 5 2 5 5l-3 2 3 2" fill="#FB7185" stroke="#881337" strokeWidth="2.1" strokeLinejoin="round" />
          <path d="M48 26c5-4 4-11-2-11-3 0-5 2-5 5l3 2-3 2" fill="#FB7185" stroke="#881337" strokeWidth="2.1" strokeLinejoin="round" />
          <ellipse cx="32" cy="38" rx="18" ry="13" fill="#FB7185" stroke="#881337" strokeWidth="2.2" />
          <ellipse cx="32" cy="43" rx="11" ry="6" fill="#FFE4E6" />
          <circle cx="25" cy="34" r="2.8" fill="#1F2937" />
          <circle cx="39" cy="34" r="2.8" fill="#1F2937" />
          <circle cx="26" cy="33" r="1" fill="#FFF" />
          <circle cx="40" cy="33" r="1" fill="#FFF" />
          <path d="M29 39c1.6 1.8 4.4 1.8 6 0" fill="none" stroke="#881337" strokeWidth="2" strokeLinecap="round" />
        </g>
      ) : preset === 'star-penguin' ? (
        <g>
          <ellipse cx="32" cy="37" rx="17" ry="19" fill="#334155" stroke="#0F172A" strokeWidth="2.2" />
          <ellipse cx="32" cy="40" rx="12" ry="14" fill="#FFFFFF" />
          <circle cx="25.5" cy="32" r="2.7" fill="#0F172A" />
          <circle cx="38.5" cy="32" r="2.7" fill="#0F172A" />
          <circle cx="26.5" cy="31" r="1" fill="#FFF" />
          <circle cx="39.5" cy="31" r="1" fill="#FFF" />
          <path d="M28.5 36.5h7l-3.5 4.2z" fill="#FBBF24" stroke="#B45309" strokeWidth="1.5" strokeLinejoin="round" />
          <ellipse cx="21" cy="36" rx="2.6" ry="1.6" fill="#FDA4AF" opacity="0.8" />
          <ellipse cx="43" cy="36" rx="2.6" ry="1.6" fill="#FDA4AF" opacity="0.8" />
        </g>
      ) : preset === 'mint-bear' ? (
        <g>
          <circle cx="20" cy="22" r="7" fill="#34D399" stroke="#065F46" strokeWidth="2.2" />
          <circle cx="44" cy="22" r="7" fill="#34D399" stroke="#065F46" strokeWidth="2.2" />
          <circle cx="20" cy="22" r="3.2" fill="#A7F3D0" />
          <circle cx="44" cy="22" r="3.2" fill="#A7F3D0" />
          <circle cx="32" cy="36" r="17" fill="#34D399" stroke="#065F46" strokeWidth="2.2" />
          <ellipse cx="32" cy="41" rx="8" ry="6" fill="#ECFDF5" />
          <circle cx="25" cy="33" r="2.7" fill="#064E3B" />
          <circle cx="39" cy="33" r="2.7" fill="#064E3B" />
          <circle cx="26" cy="32" r="1" fill="#FFF" />
          <circle cx="40" cy="32" r="1" fill="#FFF" />
          <ellipse cx="32" cy="38.5" rx="2.5" ry="1.8" fill="#064E3B" />
          <path d="M29.5 42c1.2 1.4 3.8 1.4 5 0" fill="none" stroke="#064E3B" strokeWidth="1.8" strokeLinecap="round" />
        </g>
      ) : preset === 'amber-shiba' ? (
        <g>
          <path d="M16 28l4-13 10 8z" fill="#F59E0B" stroke="#78350F" strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M48 28l-4-13-10 8z" fill="#F59E0B" stroke="#78350F" strokeWidth="2.2" strokeLinejoin="round" />
          <ellipse cx="32" cy="38" rx="18" ry="15" fill="#FBBF24" stroke="#78350F" strokeWidth="2.2" />
          <path d="M18 42c4-5 10-6 14-6s10 1 14 6c-3 7-9 10-14 10s-11-3-14-10z" fill="#FFFBEB" />
          <circle cx="25" cy="34" r="2.7" fill="#451A03" />
          <circle cx="39" cy="34" r="2.7" fill="#451A03" />
          <circle cx="26" cy="33" r="1" fill="#FFF" />
          <circle cx="40" cy="33" r="1" fill="#FFF" />
          <ellipse cx="32" cy="38.5" rx="2.6" ry="1.8" fill="#451A03" />
          <path d="M29 42c1.5 1.8 4.5 1.8 6 0" fill="none" stroke="#451A03" strokeWidth="1.8" strokeLinecap="round" />
        </g>
      ) : preset === 'violet-jelly' ? (
        <g>
          <path
            d="M15 36c0-11 7.6-19 17-19s17 8 17 19c0 3-2 4-5 4H20c-3 0-5-1-5-4z"
            fill="#818CF8"
            stroke="#312E81"
            strokeWidth="2.2"
          />
          <path d="M22 40c-1 5 2 8 0 12M30 40c1 5-1 9 1 13M38 40c-1 5 2 8 0 12M44 40c1 4-1 8 1 11" stroke="#6366F1" strokeWidth="2.5" strokeLinecap="round" fill="none" />
          <circle cx="26" cy="31" r="2.6" fill="#1E1B4B" />
          <circle cx="38" cy="31" r="2.6" fill="#1E1B4B" />
          <circle cx="27" cy="30" r="1" fill="#FFF" />
          <circle cx="39" cy="30" r="1" fill="#FFF" />
          <path d="M29.5 35c1.3 1.5 3.7 1.5 5 0" fill="none" stroke="#1E1B4B" strokeWidth="1.8" strokeLinecap="round" />
        </g>
      ) : (
        /* Default: jade-whale (cute ocean whale) */
        <g>
          <path
            d="M13 38c0-11 8-19 19-19 12 0 19 8 19 18 0 8-6 14-18 14-12 0-20-5-20-13z"
            fill="#2DD4BF"
            stroke="#134E4A"
            strokeWidth="2.2"
          />
          <path
            d="M17 42c4 4 10 6 17 6 7 0 12-2 15-6-4 1-9 2-16 2-7 0-12-1-16-2z"
            fill="#F0FDFA"
          />
          <path d="M31 19c0-4-3-6-5-5M33 19c0-4 3-6 5-5" stroke="#0EA5E9" strokeWidth="2.2" strokeLinecap="round" fill="none" />
          <circle cx="24" cy="34" r="2.8" fill="#0F172A" />
          <circle cx="40" cy="34" r="2.8" fill="#0F172A" />
          <circle cx="25" cy="33" r="1" fill="#FFF" />
          <circle cx="41" cy="33" r="1" fill="#FFF" />
          <ellipse cx="19.5" cy="38" rx="2.8" ry="1.6" fill="#FB7185" opacity="0.7" />
          <ellipse cx="44.5" cy="38" rx="2.8" ry="1.6" fill="#FB7185" opacity="0.7" />
          <path d="M29 39c1.8 2 4.2 2 6 0" fill="none" stroke="#134E4A" strokeWidth="2" strokeLinecap="round" />
        </g>
      )}
    </svg>
  );
}

export function BotAvatarBadge({
  bot,
  size = 'md'
}: {
  bot?: Pick<BotProfile, 'name' | 'avatar'> | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
}) {
  const sizeClass =
    size === 'xs'
      ? 'h-5 w-5 rounded-md'
      : size === 'sm'
        ? 'h-7 w-7 rounded-lg'
        : size === 'lg'
          ? 'h-12 w-12 rounded-2xl'
          : size === 'xl'
            ? 'h-16 w-16 rounded-2xl'
            : 'h-8 w-8 rounded-xl';

  return (
    <span
      className={`inline-flex shrink-0 overflow-hidden shadow-xs ring-1 ring-slate-200/80 select-none ${sizeClass}`}
      title={bot?.name}
    >
      <CutePetSvg
        preset={bot?.avatar?.preset ?? 'jade-whale'}
        accent={bot?.avatar?.accent ?? 'sky'}
      />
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
  const subClass = size === 'sm' ? 'h-4.5 w-4.5 rounded-md' : 'h-5 w-5 rounded-md';

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center bg-slate-100 ring-1 ring-slate-200/90 ${boxClass}`}
    >
      <span className={`absolute left-0 top-0 overflow-hidden ring-1 ring-white ${subClass}`}>
        <CutePetSvg
          preset={shown[0].avatar?.preset ?? 'jade-whale'}
          accent={shown[0].avatar?.accent ?? 'sky'}
        />
      </span>
      <span className={`absolute bottom-0 right-0 overflow-hidden ring-1 ring-white ${subClass}`}>
        <CutePetSvg
          preset={shown[1].avatar?.preset ?? 'pink-octo'}
          accent={shown[1].avatar?.accent ?? 'violet'}
        />
      </span>
    </span>
  );
}
