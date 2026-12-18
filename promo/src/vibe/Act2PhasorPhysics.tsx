import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { FONT_MONO, clamp, easeInOutCubic } from "../theme";
import { VIBE, VibeFrame } from "./VibeFrame";

const VECTORS = [
  { name: "AGY", col: "#34D399", initPhase: 0.0 },
  { name: "Claude", col: "#F59E0B", initPhase: 1.9 },
  { name: "Codex", col: "#38BDF8", initPhase: 3.5 },
  { name: "CodeBuddy", col: "#A78BFA", initPhase: 5.0 },
];

export const Act2PhasorPhysics: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps; // 0 .. 10.4s

  // 0..4.2s: Out-of-phase scattered vectors (destructive interference)
  // 4.2..7.0s: Smooth phase alignment (Δφ -> 0°) -> Constructive Interference surges 4x!
  const align = easeInOutCubic((t - 4.0) / 2.6);
  const omega = t * 2.4;
  const cx = 490;
  const cy = 260;
  const R = 175;

  const phases = VECTORS.map((v) => v.initPhase * (1 - align));
  const deltaDeg = Math.round(148 * (1 - align));

  // Compute resultant vector sum
  let sumX = 0;
  let sumY = 0;
  phases.forEach((ph) => {
    sumX += Math.cos(omega + ph);
    sumY += Math.sin(omega + ph);
  });
  const ampRatio = (Math.hypot(sumX, sumY) / 1.0).toFixed(2);

  // Build SVG wave paths (x = 70 .. 910, y center = 755)
  const pts = 110;
  const x0 = 70;
  const wLen = 840;
  const wy = 755;

  const buildWave = (ph: number, amp: number) => {
    const arr: string[] = [];
    for (let i = 0; i <= pts; i++) {
      const u = i / pts;
      const x = x0 + u * wLen;
      const y = wy - Math.sin(u * Math.PI * 4 - omega + ph) * amp;
      arr.push(`${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return arr.join(" ");
  };

  const buildSumWave = () => {
    const arr: string[] = [];
    for (let i = 0; i <= pts; i++) {
      const u = i / pts;
      const x = x0 + u * wLen;
      let s = 0;
      phases.forEach((ph) => {
        s += Math.sin(u * Math.PI * 4 - omega + ph);
      });
      const y = wy - s * 36;
      arr.push(`${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return arr.join(" ");
  };

  return (
    <VibeFrame
      actLabel="ACT 02 / 06 · PHASOR PHYSICS"
      titleZh="当杂乱的波，开始同相共振"
      titleEn="CONSTRUCTIVE INTERFERENCE · PHASOR"
      subZh={
        align < 0.45 ? (
          <>
            物理学里有一个优美的概念
            <br />
            叫 <span style={{ color: VIBE.amberLight }}>相量 · Phasor</span>
          </>
        ) : (
          <>
            当不同引擎对齐相位，能量发生{" "}
            <span style={{ color: VIBE.amberLight }}>相长干涉</span>
            <br />
            瞬间放大数倍
          </>
        )
      }
      subEn="R(t) = Σ Aₖ · exp(i · (ωt + φₖ))"
    >
      <svg width="980" height="1020" viewBox="0 0 980 1020">
        {/* Polar Unit Circle */}
        <circle cx={cx} cy={cy} r={R} fill="rgba(13,18,31,0.75)" stroke="rgba(148,163,184,0.28)" strokeWidth="2" />
        <circle cx={cx} cy={cy} r={R * 0.5} fill="none" stroke="rgba(148,163,184,0.12)" strokeWidth="1.5" strokeDasharray="5 5" />
        <line x1={cx - R - 30} y1={cy} x2={cx + R + 30} y2={cy} stroke="rgba(148,163,184,0.2)" strokeWidth="1.5" />
        <line x1={cx} y1={cy - R - 30} x2={cx} y2={cy + R + 30} stroke="rgba(148,163,184,0.2)" strokeWidth="1.5" />

        {/* Individual Rotating Phase Vectors */}
        {VECTORS.map((v, i) => {
          const ang = omega + phases[i];
          const vx = cx + Math.cos(ang) * R;
          const vy = cy - Math.sin(ang) * R;
          return (
            <g key={v.name}>
              <line x1={cx} y1={cy} x2={vx} y2={vy} stroke={v.col} strokeWidth="4" strokeLinecap="round" opacity="0.9" />
              <circle cx={vx} cy={vy} r="8" fill={v.col} />
              <text
                x={cx + Math.cos(ang) * (R + 30)}
                y={cy - Math.sin(ang) * (R + 30)}
                fill={v.col}
                fontSize="18"
                fontWeight="800"
                textAnchor="middle"
                fontFamily={FONT_MONO}
              >
                {v.name}
              </text>
            </g>
          );
        })}

        {/* Resultant Golden Phasor Vector */}
        <line
          x1={cx}
          y1={cy}
          x2={cx + (sumX / 4) * (R + 35)}
          y2={cy - (sumY / 4) * (R + 35)}
          stroke="#FCD34D"
          strokeWidth="6"
          strokeLinecap="round"
          opacity={0.4 + 0.6 * align}
        />

        {/* Telemetry Strip */}
        <text x="90" y="545" fill={VIBE.muted} fontSize="20" fontWeight="700" fontFamily={FONT_MONO}>
          PHASE OFFSET Δφ = {deltaDeg}°
        </text>
        <text
          x="890"
          y="545"
          textAnchor="end"
          fill={align > 0.6 ? VIBE.amberLight : VIBE.cyan}
          fontSize="22"
          fontWeight="800"
          fontFamily={FONT_MONO}
        >
          AMPLITUDE GAIN: {ampRatio}×
        </text>

        {/* Wave Interference Stage */}
        <rect x="60" y="580" width="860" height="350" rx="22" fill="rgba(13,18,31,0.8)" stroke="rgba(148,163,184,0.2)" strokeWidth="1.5" />
        <line x1="70" y1={wy} x2="910" y2={wy} stroke="rgba(148,163,184,0.18)" strokeWidth="1.5" />

        {/* 4 Individual Faint Component Waves */}
        {VECTORS.map((v, i) => (
          <path key={v.name} d={buildWave(phases[i], 34)} fill="none" stroke={v.col} strokeWidth="2" opacity="0.32" />
        ))}

        {/* Combined Constructive Interference Wave (Glows bright amber-gold when aligned!) */}
        <path
          d={buildSumWave()}
          fill="none"
          stroke={align > 0.5 ? "#FCD34D" : "#38BDF8"}
          strokeWidth={align > 0.5 ? "6" : "4"}
          strokeLinecap="round"
        />
      </svg>
    </VibeFrame>
  );
};
