import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS, FONT_MONO, FONT_SANS, SPRING_LUXURY, SPRING_SNAPPY } from "../theme";
import { PhasorOrb } from "../purecode/PhasorOrb";
import {
  AnamorphicFlare,
  beatPulse,
  CameraRig,
  FlashOverlay,
  impactShake,
  SpeedStreaks,
} from "./CameraFX";

/**
 * SHOT 2 (3.5s - 8.5s, 150 frames):
 * Blinding white-cyan Flash -> Dramatic Macro Zoom-Out from inside Phasor Orb
 * -> Floating 3D Glass Shards + PHASOR Kinetic Slam -> High-velocity Whip-Pan Right out!
 */
export const Shot2OrbReveal: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const flashIn = interpolate(frame, [0, 14], [1, 0], { extrapolateRight: "clamp" });
  const zoomOut = spring({ frame, fps, config: { damping: 18, stiffness: 95, mass: 1.1 } });
  const camScale = interpolate(zoomOut, [0, 1], [2.9, 1.0]);

  const titleSlam = spring({ frame: Math.max(0, frame - 18), fps, config: SPRING_SNAPPY });
  const subSlam = spring({ frame: Math.max(0, frame - 34), fps, config: SPRING_LUXURY });
  const shake = impactShake(frame, 18, 12, 10);
  const pulse = beatPulse(frame, 128, fps);

  // Whip-Pan Right Exit (frames 134..150)
  const whip = interpolate(frame, [134, 150], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const whipEase = whip * whip * whip;
  const whipX = interpolate(whipEase, [0, 1], [0, -1950]);
  const whipBlur = interpolate(whipEase, [0, 0.3, 1], [0, 28, 52]);

  const shards = [
    { label: "UNIFIED ACP v1.0", x: 180, y: 210, z: 60, rot: -8, color: "#34D399" },
    { label: "11+ AI ENGINES", x: 1410, y: 230, z: 90, rot: 7, color: "#38BDF8" },
    { label: "47 MCP TOOLS", x: 210, y: 790, z: 70, rot: 6, color: "#818CF8" },
    { label: "LOCAL-FIRST", x: 1440, y: 780, z: 50, rot: -6, color: "#FBBF24" },
  ];

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.bg, fontFamily: FONT_SANS, overflow: "hidden" }}>
      {/* Volumetric Aurora */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "radial-gradient(circle at 50% 48%, rgba(14,165,233,0.28) 0%, rgba(16,185,129,0.14) 36%, rgba(99,102,241,0.08) 62%, rgba(4,6,12,0) 82%)",
          transform: `scale(${1 + pulse * 0.06})`,
        }}
      />

      <CameraRig
        scale={camScale + pulse * 0.025}
        x={shake.x + whipX}
        y={shake.y}
        rotateX={interpolate(frame, [0, 134], [14, -4], { extrapolateRight: "clamp" })}
        rotateY={interpolate(frame, [0, 134], [-10, 8], { extrapolateRight: "clamp" })}
        rotateZ={shake.rot}
        blurX={whipBlur}
        filterId="shot2Blur"
      >
        {/* 3D Floating Glass Shards */}
        {shards.map((s, idx) => {
          const sp = spring({ frame: Math.max(0, frame - 26 - idx * 6), fps, config: SPRING_SNAPPY });
          const driftY = Math.sin(frame * 0.07 + idx * 1.7) * 14;
          return (
            <div
              key={s.label}
              style={{
                position: "absolute",
                left: s.x,
                top: s.y + driftY,
                padding: "14px 26px",
                borderRadius: 16,
                background: "rgba(15, 23, 42, 0.72)",
                border: `1.5px solid ${s.color}66`,
                boxShadow: `0 18px 44px rgba(0,0,0,0.5), 0 0 28px ${s.color}28`,
                fontFamily: FONT_MONO,
                fontSize: 20,
                fontWeight: 800,
                color: "#F8FAFC",
                letterSpacing: "0.08em",
                opacity: sp,
                transform: `scale(${interpolate(sp, [0, 1], [0.5, 1])}) rotate(${s.rot}deg)`,
              }}
            >
              <span style={{ color: s.color, marginRight: 10 }}>◆</span>
              {s.label}
            </div>
          );
        })}

        {/* Center Hero Orb + Wordmark */}
        <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
          <PhasorOrb size={240} frame={frame * 1.4} glow={1.45 + pulse * 0.35} variant="dark" />

          <div
            style={{
              marginTop: 22,
              fontSize: 132,
              fontWeight: 900,
              letterSpacing: "0.18em",
              background: "linear-gradient(120deg, #FFFFFF 0%, #6EE7B7 44%, #38BDF8 78%, #A5B4FC 100%)",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor: "transparent",
              lineHeight: 1.0,
              opacity: titleSlam,
              transform: `scale(${interpolate(titleSlam, [0, 1], [1.45, 1])})`,
            }}
          >
            PHASOR
          </div>

          <div
            style={{
              marginTop: 18,
              fontSize: 40,
              fontWeight: 700,
              color: "#E2E8F0",
              letterSpacing: "0.06em",
              opacity: subSlam,
              transform: `translateY(${interpolate(subSlam, [0, 1], [28, 0])}px)`,
            }}
          >
            多 Agent 编排与交付工作台 · 一体成型
          </div>
        </AbsoluteFill>
      </CameraRig>

      <AnamorphicFlare y={520} opacity={interpolate(frame, [0, 35, 130], [1, 0.45, 0.25])} />
      <SpeedStreaks intensity={whipEase * 0.95} direction="horizontal" color="#38BDF8" />
      <FlashOverlay opacity={flashIn} />
    </AbsoluteFill>
  );
};
