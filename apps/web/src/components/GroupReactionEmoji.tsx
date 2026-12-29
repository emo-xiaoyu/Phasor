import type { GroupMessageReaction } from '@phasor/protocol';
import { SmilePlus } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useI18n } from '../i18n';

export type PorcelainReactionKey =
  | 'like'
  | 'bullseye'
  | 'fire'
  | 'laugh'
  | 'think'
  | 'idea'
  | 'zing'
  | 'ack'
  | 'love'
  | 'clap'
  | 'party'
  | 'eyes';

export interface PorcelainReactionMeta {
  key: PorcelainReactionKey;
  emoji: string;
  labelZh: string;
  labelEn: string;
}

export const PORCELAIN_3D_REACTIONS: ReadonlyArray<PorcelainReactionMeta> = [
  { key: 'like', emoji: '👍', labelZh: '赞', labelEn: 'Like' },
  { key: 'bullseye', emoji: '🎯', labelZh: '精准', labelEn: 'Spot On' },
  { key: 'fire', emoji: '🔥', labelZh: '火了', labelEn: 'Fire' },
  { key: 'laugh', emoji: '😂', labelZh: '笑死', labelEn: 'LOL' },
  { key: 'think', emoji: '🤔', labelZh: '思考', labelEn: 'Thinking' },
  { key: 'idea', emoji: '💡', labelZh: '灵感', labelEn: 'Idea' },
  { key: 'zing', emoji: '⚡', labelZh: '神补刀', labelEn: 'Zing' },
  { key: 'ack', emoji: '✅', labelZh: '收到', labelEn: 'Got It' },
  { key: 'love', emoji: '❤️', labelZh: '爱了', labelEn: 'Love' },
  { key: 'clap', emoji: '👏', labelZh: '鼓掌', labelEn: 'Clap' },
  { key: 'party', emoji: '🎉', labelZh: '撒花', labelEn: 'Celebrate' },
  { key: 'eyes', emoji: '👀', labelZh: '围观', labelEn: 'Watching' }
];

export const QUICK_REACTION_EMOJIS = ['👍', '🔥', '😂', '🎯', '❤️'] as const;

const EMOJI_TO_KEY: Record<string, PorcelainReactionKey> = {
  '👍': 'like',
  '👍🏻': 'like',
  '👌': 'like',
  '+1': 'like',
  like: 'like',
  '🎯': 'bullseye',
  '💯': 'bullseye',
  bullseye: 'bullseye',
  '🔥': 'fire',
  '🚀': 'fire',
  fire: 'fire',
  '😂': 'laugh',
  '🤣': 'laugh',
  '😄': 'laugh',
  '😆': 'laugh',
  '😅': 'laugh',
  laugh: 'laugh',
  lol: 'laugh',
  '🤔': 'think',
  '🧐': 'think',
  think: 'think',
  '💡': 'idea',
  '✨': 'idea',
  idea: 'idea',
  '⚡': 'zing',
  '⚡️': 'zing',
  zing: 'zing',
  '✅': 'ack',
  '✔️': 'ack',
  '☑️': 'ack',
  ack: 'ack',
  '❤️': 'love',
  '❤': 'love',
  '💖': 'love',
  '💕': 'love',
  '😍': 'love',
  love: 'love',
  '👏': 'clap',
  '🙌': 'clap',
  clap: 'clap',
  '🎉': 'party',
  '🥳': 'party',
  '🎊': 'party',
  party: 'party',
  '👀': 'eyes',
  eyes: 'eyes'
};

export function resolvePorcelainReactionMeta(emoji: string): PorcelainReactionMeta | null {
  const normalized = emoji.trim();
  const key = EMOJI_TO_KEY[normalized] ?? EMOJI_TO_KEY[normalized.toLowerCase()];
  if (!key) return null;
  return PORCELAIN_3D_REACTIONS.find((item) => item.key === key) ?? null;
}

export function GroupReactionEmoji({
  emoji,
  size = 18,
  className = ''
}: {
  emoji: string;
  size?: number;
  className?: string;
}) {
  const rawUid = useId();
  const uid = rawUid.replace(/[^a-zA-Z0-9_-]/g, '');
  const meta = resolvePorcelainReactionMeta(emoji);

  if (!meta) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center leading-none ${className}`}
        style={{ width: size, height: size, fontSize: Math.max(11, Math.round(size * 0.78)) }}
      >
        {emoji}
      </span>
    );
  }

  const gid = (name: string) => `p3d-${name}-${uid}`;

  switch (meta.key) {
    case 'like':
      return (
        <svg
          viewBox="0 0 42 42"
          width={size}
          height={size}
          fill="none"
          className={`shrink-0 ${className}`}
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={gid('lkh')} x1="12" y1="8" x2="34" y2="36" gradientUnits="userSpaceOnUse">
              <stop stopColor="#FEF08A" />
              <stop offset="0.48" stopColor="#FBBF24" />
              <stop offset="1" stopColor="#EA580C" />
            </linearGradient>
            <linearGradient id={gid('lkc')} x1="6" y1="18" x2="14" y2="36" gradientUnits="userSpaceOnUse">
              <stop stopColor="#7DD3FC" />
              <stop offset="1" stopColor="#2563EB" />
            </linearGradient>
          </defs>
          <g className="phasor-p3d-g phasor-p3d-anim phasor-p3d-thumb">
            <rect x="6" y="20" width="7.2" height="15" rx="3.4" fill={`url(#${gid('lkc')})`} />
            <ellipse cx="8.4" cy="23.5" rx="1.1" ry="2.6" fill="#E0F2FE" opacity="0.65" />
            <path
              d="M14.2 21c0-1.4 1-2.8 2.1-4.6l3.1-5.8c.9-1.6 3.3-1.4 3.8.4.5 1.6.1 3.7-.6 5.6h8.2c2.3 0 4 2.1 3.4 4.4l-1.9 9c-.5 2.2-2.4 3.8-4.7 3.8H17a2.8 2.8 0 01-2.8-2.8V21z"
              fill={`url(#${gid('lkh')})`}
            />
            <path d="M21 18.8h8.8" stroke="#FEF9C3" strokeWidth="1.8" strokeLinecap="round" opacity="0.75" />
            <ellipse cx="20.4" cy="12.5" rx="1.1" ry="2" fill="#FFFBEB" opacity="0.7" transform="rotate(14 20.4 12.5)" />
          </g>
          <path
            className="phasor-p3d-g phasor-p3d-anim phasor-p3d-spark1"
            d="M34 7l.9 2.2 2.2.9-2.2.9-.9 2.2-.9-2.2-2.2-.9 2.2-.9L34 7z"
            fill="#FBBF24"
          />
          <circle className="phasor-p3d-g phasor-p3d-anim phasor-p3d-spark2" cx="12" cy="11" r="1.8" fill="#38BDF8" />
        </svg>
      );

    case 'bullseye':
      return (
        <svg
          viewBox="0 0 42 42"
          width={size}
          height={size}
          fill="none"
          className={`shrink-0 ${className}`}
          aria-hidden="true"
        >
          <defs>
            <radialGradient id={gid('tg')} cx="34%" cy="28%" r="72%">
              <stop stopColor="#FDA4AF" />
              <stop offset="0.52" stopColor="#F43F5E" />
              <stop offset="1" stopColor="#BE123C" />
            </radialGradient>
          </defs>
          <g className="phasor-p3d-g phasor-p3d-anim phasor-p3d-target">
            <circle cx="19.5" cy="22.5" r="14.2" fill={`url(#${gid('tg')})`} />
            <circle cx="19.5" cy="22.5" r="9.6" fill="#FFF1F2" />
            <circle cx="19.5" cy="22.5" r="5.3" fill="#F43F5E" />
            <circle cx="19.5" cy="22.5" r="2" fill="#FFF" />
            <ellipse cx="13.5" cy="14" rx="3.4" ry="1.6" fill="#FFF" opacity="0.4" transform="rotate(-32 13.5 14)" />
          </g>
          <g className="phasor-p3d-g phasor-p3d-anim phasor-p3d-dart">
            <path d="M20.5 21.5L33 9" stroke="#0EA5E9" strokeWidth="2.8" strokeLinecap="round" />
            <path d="M30.2 7l4.6 1.5-1.5 4.6-3.1-3V7z" fill="#38BDF8" />
            <path d="M31.6 11.4l4.2 1.2-2.5 2.5-1.7-3.7z" fill="#0284C7" />
          </g>
        </svg>
      );

    case 'fire':
      return (
        <svg
          viewBox="0 0 42 42"
          width={size}
          height={size}
          fill="none"
          className={`shrink-0 ${className}`}
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={gid('fro')} x1="21" y1="5" x2="21" y2="37" gradientUnits="userSpaceOnUse">
              <stop stopColor="#FDE047" />
              <stop offset="0.42" stopColor="#F97316" />
              <stop offset="1" stopColor="#DC2626" />
            </linearGradient>
            <linearGradient id={gid('fri')} x1="21" y1="18" x2="21" y2="35" gradientUnits="userSpaceOnUse">
              <stop stopColor="#FEFCE8" />
              <stop offset="1" stopColor="#FBBF24" />
            </linearGradient>
          </defs>
          <g className="phasor-p3d-gb phasor-p3d-anim phasor-p3d-flame-out">
            <path
              d="M22.2 6c.9 4.8-2.4 7.8-2.4 7.8s4.5-.6 5.5-4.4c4 3.4 7.7 8.4 7.7 14.5 0 7-5.4 12.4-12 12.4S9 30.9 9 23.9c0-5.4 3.5-9.8 6.5-12.7-.2 2.4.9 4.3 2.5 4.8-1.2-3.5.8-7.4 4.2-10z"
              fill={`url(#${gid('fro')})`}
            />
            <path
              className="phasor-p3d-gb phasor-p3d-anim phasor-p3d-flame-in"
              d="M21 19c3 2.7 5.5 5.6 5.5 9.4 0 3.3-2.5 5.7-5.5 5.7s-5.5-2.4-5.5-5.7c0-2.7 1.7-4.9 3.4-6.7.2 1.2 1 2.2 1.8 2.5-.5-1.9-.3-3.7.3-5.2z"
              fill={`url(#${gid('fri')})`}
            />
          </g>
          <circle className="phasor-p3d-g phasor-p3d-anim phasor-p3d-ember1" cx="14" cy="12" r="1.7" fill="#FDE047" />
          <circle className="phasor-p3d-g phasor-p3d-anim phasor-p3d-ember2" cx="29" cy="13" r="1.4" fill="#FB923C" />
        </svg>
      );

    case 'laugh':
      return (
        <svg
          viewBox="0 0 42 42"
          width={size}
          height={size}
          fill="none"
          className={`shrink-0 ${className}`}
          aria-hidden="true"
        >
          <defs>
            <radialGradient id={gid('ll')} cx="35%" cy="28%" r="72%">
              <stop stopColor="#FEF08A" />
              <stop offset="0.58" stopColor="#FACC15" />
              <stop offset="1" stopColor="#EA580C" />
            </radialGradient>
          </defs>
          <g className="phasor-p3d-g phasor-p3d-anim phasor-p3d-lol-face">
            <circle cx="21" cy="21" r="14.8" fill={`url(#${gid('ll')})`} />
            <ellipse cx="15.2" cy="13.5" rx="4.2" ry="2.1" fill="#FFF" opacity="0.48" transform="rotate(-24 15.2 13.5)" />
            <ellipse cx="12.5" cy="22.8" rx="2.6" ry="1.5" fill="#FB7185" opacity="0.55" />
            <ellipse cx="29.5" cy="22.8" rx="2.6" ry="1.5" fill="#FB7185" opacity="0.55" />
            <path d="M12.2 18.2c1.3-2.4 3.8-2.4 5 0M24.8 18.2c1.3-2.4 3.8-2.4 5 0" stroke="#78350F" strokeWidth="2.4" strokeLinecap="round" />
            <path d="M13.2 23.2h15.6c0 4.8-3.5 8.2-7.8 8.2s-7.8-3.4-7.8-8.2z" fill="#7C2D12" />
            <path d="M15 23.2h12v2.4H15z" fill="#FFF" />
            <ellipse cx="21" cy="29.6" rx="4" ry="1.8" fill="#FB7185" />
          </g>
          <path className="phasor-p3d-g phasor-p3d-anim phasor-p3d-tear-l" d="M9.8 21.8c-2.6.9-3.6 3.8-1.5 5.1 1.7 1.1 3.7-.9 2.9-3.1l-1.4-2z" fill="#38BDF8" />
          <path className="phasor-p3d-g phasor-p3d-anim phasor-p3d-tear-r" d="M32.2 21.8c2.6.9 3.6 3.8 1.5 5.1-1.7 1.1-3.7-.9-2.9-3.1l1.4-2z" fill="#38BDF8" />
        </svg>
      );

    case 'think':
      return (
        <svg
          viewBox="0 0 42 42"
          width={size}
          height={size}
          fill="none"
          className={`shrink-0 ${className}`}
          aria-hidden="true"
        >
          <defs>
            <radialGradient id={gid('tk')} cx="35%" cy="28%" r="72%">
              <stop stopColor="#E0E7FF" />
              <stop offset="0.55" stopColor="#A5B4FC" />
              <stop offset="1" stopColor="#4F46E5" />
            </radialGradient>
          </defs>
          <g className="phasor-p3d-g phasor-p3d-anim phasor-p3d-think-head">
            <circle cx="20.5" cy="21.5" r="14.5" fill={`url(#${gid('tk')})`} />
            <ellipse cx="14.6" cy="14" rx="4.1" ry="2" fill="#FFF" opacity="0.52" transform="rotate(-24 14.6 14)" />
            <path d="M13 15.8l4.4-.8M24 14.2c1.6-.9 3.4-.6 4.4.6" stroke="#312E81" strokeWidth="2" strokeLinecap="round" />
            <g className="phasor-p3d-g phasor-p3d-anim phasor-p3d-think-eyes">
              <circle cx="15.5" cy="19.6" r="2.2" fill="#1E1B4B" />
              <circle cx="14.9" cy="18.9" r="0.7" fill="#FFF" />
              <circle cx="25.5" cy="18.8" r="2.2" fill="#1E1B4B" />
              <circle cx="24.9" cy="18.1" r="0.7" fill="#FFF" />
            </g>
            <ellipse cx="12.6" cy="23.5" rx="2.2" ry="1.2" fill="#F472B6" opacity="0.4" />
            <ellipse cx="28.4" cy="23.5" rx="2.2" ry="1.2" fill="#F472B6" opacity="0.4" />
            <path d="M16.8 26.8c2.2-1 5-.8 7.2.4" stroke="#1E1B4B" strokeWidth="2.1" strokeLinecap="round" />
          </g>
          <circle className="phasor-p3d-g phasor-p3d-anim phasor-p3d-think-dot1" cx="33.5" cy="10.5" r="2.8" fill="#C7D2FE" />
          <circle className="phasor-p3d-g phasor-p3d-anim phasor-p3d-think-dot2" cx="37.2" cy="6.5" r="1.7" fill="#E0E7FF" />
        </svg>
      );

    case 'idea':
      return (
        <svg
          viewBox="0 0 42 42"
          width={size}
          height={size}
          fill="none"
          className={`shrink-0 ${className}`}
          aria-hidden="true"
        >
          <defs>
            <radialGradient id={gid('id')} cx="44%" cy="34%" r="65%">
              <stop stopColor="#FEFCE8" />
              <stop offset="0.5" stopColor="#FDE047" />
              <stop offset="1" stopColor="#F59E0B" />
            </radialGradient>
          </defs>
          <g className="phasor-p3d-g phasor-p3d-anim phasor-p3d-rays" stroke="#F59E0B" strokeWidth="2.2" strokeLinecap="round">
            <path d="M21 3.2V5.6M8 11.2l2 1.5M34 11.2l-2 1.5M6.5 21h2.4M33.1 21h2.4" />
          </g>
          <g className="phasor-p3d-g phasor-p3d-anim phasor-p3d-bulb">
            <path
              d="M21 8.5c-5.9 0-10.4 4.4-10.4 10.2 0 3.7 2.1 6.8 4.4 8.8.8.7 1.3 1.6 1.4 2.6h9.2c.1-1 .6-1.9 1.4-2.6 2.3-2 4.4-5.1 4.4-8.8 0-5.8-4.5-10.2-10.4-10.2z"
              fill={`url(#${gid('id')})`}
            />
            <ellipse cx="16.4" cy="14.5" rx="2.8" ry="1.5" fill="#FFF" opacity="0.65" transform="rotate(-28 16.4 14.5)" />
            <path d="M21 15v7m-2.7-4.4L21 20.3l2.7-2.7" stroke="#B45309" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
            <rect x="16.2" y="30.8" width="9.6" height="3.1" rx="1.5" fill="#94A3B8" />
            <rect x="17.8" y="34.8" width="6.4" height="2.6" rx="1.3" fill="#64748B" />
          </g>
        </svg>
      );

    case 'zing':
      return (
        <svg
          viewBox="0 0 42 42"
          width={size}
          height={size}
          fill="none"
          className={`shrink-0 ${className}`}
          aria-hidden="true"
        >
          <defs>
            <radialGradient id={gid('zo')} cx="35%" cy="30%" r="70%">
              <stop stopColor="#FAF5FF" />
              <stop offset="0.65" stopColor="#EDE9FE" />
              <stop offset="1" stopColor="#DDD6FE" />
            </radialGradient>
            <linearGradient id={gid('zb')} x1="14" y1="6" x2="29" y2="36" gradientUnits="userSpaceOnUse">
              <stop stopColor="#E879F9" />
              <stop offset="0.48" stopColor="#7C3AED" />
              <stop offset="1" stopColor="#2563EB" />
            </linearGradient>
          </defs>
          <circle className="phasor-p3d-g phasor-p3d-anim phasor-p3d-bolt-orb" cx="21" cy="21" r="15.2" fill={`url(#${gid('zo')})`} />
          <g className="phasor-p3d-g phasor-p3d-anim phasor-p3d-bolt">
            <path d="M23.8 6.8L12 22.4h7.8L17.8 35.2l12.4-16.4h-7.6l1.2-12z" fill={`url(#${gid('zb')})`} />
            <path d="M22.2 11.2l-5.6 8.2h4.4" stroke="#FAF5FF" strokeWidth="1.6" strokeLinecap="round" opacity="0.8" />
          </g>
        </svg>
      );

    case 'ack':
      return (
        <svg
          viewBox="0 0 42 42"
          width={size}
          height={size}
          fill="none"
          className={`shrink-0 ${className}`}
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={gid('ck')} x1="8" y1="7" x2="34" y2="36" gradientUnits="userSpaceOnUse">
              <stop stopColor="#6EE7B7" />
              <stop offset="0.52" stopColor="#10B981" />
              <stop offset="1" stopColor="#047857" />
            </linearGradient>
          </defs>
          <g className="phasor-p3d-g phasor-p3d-anim phasor-p3d-check-bg">
            <circle cx="21" cy="21" r="15" fill={`url(#${gid('ck')})`} />
            <ellipse cx="15.2" cy="13.2" rx="4.4" ry="2" fill="#FFF" opacity="0.38" transform="rotate(-24 15.2 13.2)" />
            <path
              className="phasor-p3d-anim phasor-p3d-check-path"
              d="M13.8 21.4l4.8 4.8 9.8-10.4"
              stroke="#FFF"
              strokeWidth="3.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        </svg>
      );

    case 'love':
      return (
        <svg
          viewBox="0 0 42 42"
          width={size}
          height={size}
          fill="none"
          className={`shrink-0 ${className}`}
          aria-hidden="true"
        >
          <defs>
            <radialGradient id={gid('lv')} cx="35%" cy="28%" r="72%">
              <stop stopColor="#FDA4AF" />
              <stop offset="0.45" stopColor="#F43F5E" />
              <stop offset="1" stopColor="#BE123C" />
            </radialGradient>
          </defs>
          <g className="phasor-p3d-g phasor-p3d-anim phasor-p3d-heart">
            <path
              d="M21 35.5S7 26.8 7 16.5C7 11.4 10.9 8 15.4 8c2.6 0 4.6 1.3 5.6 3.1C22 9.3 24 8 26.6 8 31.1 8 35 11.4 35 16.5 35 26.8 21 35.5 21 35.5z"
              fill={`url(#${gid('lv')})`}
            />
            <ellipse cx="14.5" cy="14" rx="3.4" ry="1.8" fill="#FFF" opacity="0.48" transform="rotate(-30 14.5 14)" />
          </g>
          <path
            className="phasor-p3d-g phasor-p3d-anim phasor-p3d-mini-heart"
            d="M31.5 10.5c0-1.3 1.4-2.1 2.4-1 1-1.1 2.4-.3 2.4 1 0 1.7-2.4 3.2-2.4 3.2s-2.4-1.5-2.4-3.2z"
            fill="#FB7185"
          />
        </svg>
      );

    case 'clap':
      return (
        <svg
          viewBox="0 0 42 42"
          width={size}
          height={size}
          fill="none"
          className={`shrink-0 ${className}`}
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={gid('cp1')} x1="8" y1="12" x2="26" y2="36" gradientUnits="userSpaceOnUse">
              <stop stopColor="#FEF08A" />
              <stop offset="0.55" stopColor="#FBBF24" />
              <stop offset="1" stopColor="#D97706" />
            </linearGradient>
            <linearGradient id={gid('cp2')} x1="16" y1="12" x2="34" y2="36" gradientUnits="userSpaceOnUse">
              <stop stopColor="#FDE047" />
              <stop offset="0.55" stopColor="#F59E0B" />
              <stop offset="1" stopColor="#B45309" />
            </linearGradient>
          </defs>
          <g className="phasor-p3d-g phasor-p3d-anim phasor-p3d-clap-burst" stroke="#F59E0B" strokeWidth="2.1" strokeLinecap="round">
            <path d="M21 4.5v3.2M13.5 7l2 2.4M28.5 7l-2 2.4" />
          </g>
          <path
            className="phasor-p3d-g phasor-p3d-anim phasor-p3d-clap-l"
            d="M11 22.8l4.2-8.2c.9-1.6 3.1-1.1 3.2.7l.2 3.8 2.2 12c.3 1.8-.9 3.6-2.7 3.9l-4.2.7c-2.2.4-4.2-1.2-4.3-3.4l-.2-5.4c0-1.5.5-2.9 1.6-4.1z"
            fill={`url(#${gid('cp1')})`}
          />
          <path
            className="phasor-p3d-g phasor-p3d-anim phasor-p3d-clap-r"
            d="M31 22.8l-4.2-8.2c-.9-1.6-3.1-1.1-3.2.7l-.2 3.8-2.2 12c-.3 1.8.9 3.6 2.7 3.9l4.2.7c2.2.4 4.2-1.2 4.3-3.4l.2-5.4c0-1.5-.5-2.9-1.6-4.1z"
            fill={`url(#${gid('cp2')})`}
          />
        </svg>
      );

    case 'party':
      return (
        <svg
          viewBox="0 0 42 42"
          width={size}
          height={size}
          fill="none"
          className={`shrink-0 ${className}`}
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={gid('pt')} x1="8" y1="34" x2="25" y2="17" gradientUnits="userSpaceOnUse">
              <stop stopColor="#F59E0B" />
              <stop offset="0.55" stopColor="#FBBF24" />
              <stop offset="1" stopColor="#FDE047" />
            </linearGradient>
          </defs>
          <g className="phasor-p3d-g phasor-p3d-anim phasor-p3d-cone">
            <path d="M8.5 33.8l7.2-18.8 11.6 11.6-18.8 7.2z" fill={`url(#${gid('pt')})`} />
            <path d="M13.5 20.6l7.9 7.9M11.2 26.8l4 4" stroke="#F43F5E" strokeWidth="2.2" strokeLinecap="round" />
            <ellipse cx="21.5" cy="20.8" rx="3" ry="6.2" fill="#B45309" transform="rotate(-45 21.5 20.8)" />
          </g>
          <g className="phasor-p3d-g phasor-p3d-anim phasor-p3d-confetti">
            <circle cx="24" cy="10" r="2.2" fill="#F43F5E" />
            <rect x="29" y="13" width="4.5" height="2.4" rx="1.2" fill="#38BDF8" transform="rotate(-24 29 13)" />
            <circle cx="34" cy="20" r="2" fill="#10B981" />
            <path d="M26 17c1.8-2.2 4.2-2.6 5.6-1.4" stroke="#A855F7" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M18.5 8.5l.8 1.9 1.9.8-1.9.8-.8 1.9-.8-1.9-1.9-.8 1.9-.8.8-1.9z" fill="#FACC15" />
          </g>
        </svg>
      );

    case 'eyes':
      return (
        <svg
          viewBox="0 0 42 42"
          width={size}
          height={size}
          fill="none"
          className={`shrink-0 ${className}`}
          aria-hidden="true"
        >
          <defs>
            <radialGradient id={gid('ey')} cx="35%" cy="28%" r="72%">
              <stop stopColor="#FFFFFF" />
              <stop offset="0.75" stopColor="#F1F5F9" />
              <stop offset="1" stopColor="#CBD5E1" />
            </radialGradient>
          </defs>
          <g className="phasor-p3d-g phasor-p3d-anim phasor-p3d-eye-blink">
            <ellipse cx="13.5" cy="21" rx="7.6" ry="10.2" fill={`url(#${gid('ey')})`} stroke="#CBD5E1" strokeWidth="1.2" />
            <ellipse cx="28.5" cy="21" rx="7.6" ry="10.2" fill={`url(#${gid('ey')})`} stroke="#CBD5E1" strokeWidth="1.2" />
            <g className="phasor-p3d-g phasor-p3d-anim phasor-p3d-pupils">
              <circle cx="14.5" cy="21.5" r="4" fill="#0F172A" />
              <circle cx="13.2" cy="19.8" r="1.4" fill="#FFF" />
              <circle cx="29.5" cy="21.5" r="4" fill="#0F172A" />
              <circle cx="28.2" cy="19.8" r="1.4" fill="#FFF" />
            </g>
          </g>
        </svg>
      );
  }
}

export function GroupReactionPills({
  reactions,
  onToggle,
  align = 'left',
  className = ''
}: {
  reactions: ReadonlyArray<GroupMessageReaction>;
  onToggle?: (emoji: string) => void;
  align?: 'left' | 'right';
  className?: string;
}) {
  const { locale } = useI18n();
  const isZh = locale === 'zh';
  if (reactions.length === 0) return null;

  return (
    <div
      className={`flex flex-wrap items-center gap-1.5 ${align === 'right' ? 'justify-end' : ''} ${className}`}
    >
      {reactions.map((r) => {
        const likedByMe = r.actorIds.includes('user');
        const meta = resolvePorcelainReactionMeta(r.emoji);
        const label = meta ? (isZh ? meta.labelZh : meta.labelEn) : r.emoji;
        const tooltip = r.actorNames.length > 0 ? `${label} · ${r.actorNames.join(', ')}` : label;
        return (
          <button
            key={r.emoji}
            type="button"
            onClick={() => onToggle?.(r.emoji)}
            title={tooltip}
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] shadow-2xs transition hover:-translate-y-[0.5px] ${
              likedByMe
                ? 'border-sky-300/90 bg-sky-50/90 font-semibold text-sky-800'
                : 'border-slate-200/85 bg-white/95 text-slate-600 hover:border-slate-300 hover:bg-white'
            }`}
          >
            <GroupReactionEmoji emoji={r.emoji} size={18} />
            <span className="font-mono text-[10.5px] tabular-nums">{r.actorIds.length}</span>
          </button>
        );
      })}
    </div>
  );
}

export function GroupReactionQuickPicker({
  onSelect,
  popoverPlacement = 'top',
  className = ''
}: {
  onSelect: (emoji: string) => void;
  popoverPlacement?: 'top' | 'bottom';
  className?: string;
}) {
  const { locale } = useI18n();
  const isZh = locale === 'zh';
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [open]);

  return (
    <div
      ref={rootRef}
      className={`relative inline-flex items-center gap-0.5 border-l border-slate-200 pl-1 ${className}`}
    >
      {QUICK_REACTION_EMOJIS.map((emoji) => {
        const meta = resolvePorcelainReactionMeta(emoji);
        return (
          <button
            key={emoji}
            type="button"
            onClick={() => onSelect(emoji)}
            title={meta ? (isZh ? meta.labelZh : meta.labelEn) : emoji}
            className="inline-flex h-6 w-6 items-center justify-center rounded-md transition hover:scale-110 hover:bg-slate-200/60"
          >
            <GroupReactionEmoji emoji={emoji} size={18} />
          </button>
        );
      })}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title={isZh ? '更多表情' : 'More reactions'}
        className={`inline-flex h-6 w-6 items-center justify-center rounded-md transition ${
          open
            ? 'bg-sky-100 text-sky-700'
            : 'text-slate-400 hover:bg-slate-200/60 hover:text-slate-700'
        }`}
      >
        <SmilePlus className="h-3.5 w-3.5" />
      </button>

      {open && (
        <div
          className={`absolute right-0 z-40 w-[236px] rounded-2xl border border-slate-200/90 bg-white/98 p-2 shadow-xl backdrop-blur-md ${
            popoverPlacement === 'bottom' ? 'top-full mt-1.5' : 'bottom-full mb-1.5'
          }`}
        >
          <div className="grid grid-cols-4 gap-1">
            {PORCELAIN_3D_REACTIONS.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  onSelect(item.emoji);
                  setOpen(false);
                }}
                title={isZh ? item.labelZh : item.labelEn}
                className="flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 transition hover:bg-slate-100/90"
              >
                <GroupReactionEmoji emoji={item.emoji} size={24} />
                <span className="text-[10px] font-medium text-slate-600">
                  {isZh ? item.labelZh : item.labelEn}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
