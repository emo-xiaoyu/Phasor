import { useId } from 'react';

interface PhasorLogoProps {
  size?: number;
  className?: string;
}

export function PhasorLogo({ size = 32, className = '' }: PhasorLogoProps) {
  const uid = useId().replace(/:/g, '');
  const bgId = `phasor-bg-${uid}`;
  const rimId = `phasor-rim-${uid}`;
  const glowId = `phasor-glow-${uid}`;
  const orbitId = `phasor-orbit-${uid}`;
  const beamId = `phasor-beam-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 512 512"
      fill="none"
      className={`shrink-0 ${className}`}
      aria-label="Phasor"
    >
      <defs>
        <linearGradient id={bgId} x1="48" y1="36" x2="464" y2="476" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0B1120" />
          <stop offset="52%" stopColor="#131D38" />
          <stop offset="100%" stopColor="#1B1740" />
        </linearGradient>
        <linearGradient id={rimId} x1="48" y1="48" x2="464" y2="464" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.45" />
          <stop offset="50%" stopColor="#6366F1" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#A855F7" stopOpacity="0.45" />
        </linearGradient>
        <radialGradient id={glowId} cx="50%" cy="48%" r="48%">
          <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.26" />
          <stop offset="55%" stopColor="#6366F1" stopOpacity="0.1" />
          <stop offset="100%" stopColor="#0B1120" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={orbitId} x1="120" y1="380" x2="395" y2="140" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="55%" stopColor="#6366F1" />
          <stop offset="100%" stopColor="#C084FC" />
        </linearGradient>
        <linearGradient id={beamId} x1="176" y1="284" x2="362" y2="162" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#38BDF8" />
        </linearGradient>
      </defs>

      <rect x="24" y="24" width="464" height="464" rx="112" fill={`url(#${bgId})`} />
      <rect x="24" y="24" width="464" height="464" rx="112" fill={`url(#${glowId})`} />
      <rect x="28" y="28" width="456" height="456" rx="108" stroke={`url(#${rimId})`} strokeWidth="5" />

      <path
        d="M 133 335 A 142 142 0 1 1 362 358"
        stroke={`url(#${orbitId})`}
        strokeWidth="22"
        strokeLinecap="round"
        opacity="0.92"
      />

      <path
        d="M 176 364 V 156 H 268 A 64 64 0 0 1 268 284 H 176"
        stroke="#FFFFFF"
        strokeWidth="34"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      <path
        d="M 176 284 L 362 162"
        stroke={`url(#${beamId})`}
        strokeWidth="18"
        strokeLinecap="round"
      />

      <circle cx="176" cy="284" r="14" fill="#38BDF8" stroke="#FFFFFF" strokeWidth="6" />
      <circle cx="362" cy="162" r="20" fill="#38BDF8" />
      <circle cx="362" cy="162" r="11" fill="#FFFFFF" />
      <circle cx="362" cy="358" r="14" fill="#C084FC" stroke="#FFFFFF" strokeWidth="5" />
    </svg>
  );
}
