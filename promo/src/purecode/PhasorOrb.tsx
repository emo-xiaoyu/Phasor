import React from "react";

interface PhasorOrbProps {
  size?: number;
  frame: number;
  glow?: number;
  variant?: "dark" | "light";
}

/**
 * 100% pure-code procedural SVG Phasor Phase-Knot Orb.
 * Renders concentric optical wave rings, rotating phase arcs, and a luminous prism core.
 */
export const PhasorOrb: React.FC<PhasorOrbProps> = ({
  size = 180,
  frame,
  glow = 1,
  variant = "dark",
}) => {
  const rot1 = frame * 1.4;
  const rot2 = -frame * 1.9;
  const rot3 = frame * 0.8;
  const pulse = 1 + Math.sin(frame * 0.12) * 0.045;

  return (
    <div
      style={{
        width: size,
        height: size,
        position: "relative",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        filter:
          variant === "dark"
            ? `drop-shadow(0 0 ${26 * glow}px rgba(16,185,129,0.55)) drop-shadow(0 0 ${52 * glow}px rgba(14,165,233,0.35))`
            : `drop-shadow(0 12px ${28 * glow}px rgba(14,165,233,0.28))`,
      }}
    >
      <svg width={size} height={size} viewBox="0 0 200 200" fill="none">
        <defs>
          <radialGradient id="phasorCoreGrad" cx="50%" cy="45%" r="55%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="28%" stopColor="#6EE7B7" />
            <stop offset="65%" stopColor="#0EA5E9" />
            <stop offset="100%" stopColor="#6366F1" />
          </radialGradient>
          <linearGradient id="phasorRingA" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#10B981" />
            <stop offset="50%" stopColor="#0EA5E9" />
            <stop offset="100%" stopColor="#6366F1" />
          </linearGradient>
          <linearGradient id="phasorRingB" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#38BDF8" />
            <stop offset="50%" stopColor="#818CF8" />
            <stop offset="100%" stopColor="#34D399" />
          </linearGradient>
        </defs>

        {/* Outer halo ring */}
        <circle
          cx="100"
          cy="100"
          r="90"
          stroke="url(#phasorRingA)"
          strokeWidth="1.5"
          strokeOpacity="0.35"
          strokeDasharray="6 8"
          transform={`rotate(${rot3} 100 100)`}
        />

        {/* Phase-knot orbital ellipses */}
        <g transform={`rotate(${rot1} 100 100)`}>
          <ellipse
            cx="100"
            cy="100"
            rx="78"
            ry="34"
            stroke="url(#phasorRingA)"
            strokeWidth="3.2"
            strokeOpacity="0.92"
          />
          <circle cx="178" cy="100" r="5" fill="#34D399" />
        </g>

        <g transform={`rotate(${rot2 + 60} 100 100)`}>
          <ellipse
            cx="100"
            cy="100"
            rx="78"
            ry="34"
            stroke="url(#phasorRingB)"
            strokeWidth="3.2"
            strokeOpacity="0.88"
          />
          <circle cx="22" cy="100" r="4.5" fill="#38BDF8" />
        </g>

        <g transform={`rotate(${rot1 * 0.7 - 60} 100 100)`}>
          <ellipse
            cx="100"
            cy="100"
            rx="78"
            ry="34"
            stroke="url(#phasorRingA)"
            strokeWidth="2.8"
            strokeOpacity="0.78"
          />
          <circle cx="100" cy="66" r="4" fill="#818CF8" />
        </g>

        {/* Center prism core */}
        <g transform={`translate(100 100) scale(${pulse}) translate(-100 -100)`}>
          <circle
            cx="100"
            cy="100"
            r="34"
            fill="url(#phasorCoreGrad)"
            fillOpacity="0.95"
          />
          <circle
            cx="100"
            cy="100"
            r="42"
            stroke="#FFFFFF"
            strokeOpacity="0.35"
            strokeWidth="1.5"
          />
          {/* Stylized P / Phase glyph */}
          <path
            d="M91 116V84H105C112.5 84 117 88.2 117 94.8C117 101.4 112.5 105.6 105 105.6H97.5V116H91ZM97.5 99.6H104.2C108.2 99.6 110.4 97.8 110.4 94.8C110.4 91.8 108.2 90 104.2 90H97.5V99.6Z"
            fill="#0F172A"
            fillOpacity="0.88"
          />
        </g>
      </svg>
    </div>
  );
};
