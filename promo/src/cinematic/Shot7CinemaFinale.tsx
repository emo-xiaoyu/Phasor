import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS, FONT_MONO, FONT_SANS, SPRING_LUXURY, SPRING_SNAPPY } from "../theme";
import { PhasorOrb } from "../purecode/PhasorOrb";
import { AnamorphicFlare, CameraRig, FlashOverlay } from "./CameraFX";

/**
 * SHOT 7 (37.0s - 42.0s, 150 frames):
 * Explosive Flash In -> Slow-Motion Cinematic Breathing Push-In
 * -> Volumetric Anamorphic Flare + Spinning Phasor Orb + PHASOR Wordmark + Single-Line Manifesto + CTA
 */
export const Shot7CinemaFinale: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const flashIn = interpolate(frame, [0, 16], [1, 0], { extrapolateRight: "clamp" });
  const pushScale = interpolate(frame, [0, 150], [1.14, 1.0], { extrapolateRight: "clamp" });

  const titlePop = spring({ frame: Math.max(0, frame - 10), fps, config: SPRING_LUXURY });
  const manifestoPop = spring({ frame: Math.max(0, frame - 26), fps, config: SPRING_SNAPPY });
  const ctaPop = spring({ frame: Math.max(0, frame - 48), fps, config: SPRING_SNAPPY });
  const chimeGlow = interpolate(frame, [66, 78, 110], [0, 1, 0.35], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.bg, fontFamily: FONT_SANS, overflow: "hidden" }}>
      {/* Deep Cinematic Aurora */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "radial-gradient(ellipse 68% 54% at 50% 45%, rgba(14,165,233,0.26) 0%, rgba(16,185,129,0.14) 38%, rgba(99,102,241,0.08) 65%, rgba(4,6,12,0) 86%)",
        }}
      />

      <CameraRig scale={pushScale} rotateX={interpolate(frame, [0, 150], [6, 0])}>
        <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
          <PhasorOrb size={215} frame={frame * 1.1 + 180} glow={1.4 + chimeGlow * 0.5} variant="dark" />

          <div
            style={{
              marginTop: 22,
              fontSize: 124,
              fontWeight: 900,
              letterSpacing: "0.18em",
              background: "linear-gradient(120deg, #FFFFFF 0%, #6EE7B7 44%, #38BDF8 76%, #A5B4FC 100%)",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor: "transparent",
              lineHeight: 1.02,
              opacity: titlePop,
              transform: `translateY(${interpolate(titlePop, [0, 1], [28, 0])}px)`,
            }}
          >
            PHASOR
          </div>

          <div
            style={{
              marginTop: 18,
              fontSize: 44,
              fontWeight: 800,
              color: "#F8FAFC",
              letterSpacing: "0.05em",
              opacity: manifestoPop,
              transform: `translateY(${interpolate(manifestoPop, [0, 1], [24, 0])}px)`,
            }}
          >
            把多个顶尖 AI，编排成一支工程战队
          </div>

          {/* CTA Pill with Crystalline Chime Glow */}
          <div
            style={{
              marginTop: 46,
              display: "flex",
              alignItems: "center",
              gap: 22,
              padding: "16px 38px",
              borderRadius: 999,
              background: "rgba(15, 23, 42, 0.82)",
              border: `2px solid rgba(56,189,248,${0.55 + chimeGlow * 0.45})`,
              boxShadow: `0 0 ${38 + chimeGlow * 48}px rgba(14,165,233,${0.32 + chimeGlow * 0.4})`,
              opacity: ctaPop,
              transform: `scale(${interpolate(ctaPop, [0, 1], [0.88, 1])})`,
            }}
          >
            <span style={{ fontFamily: FONT_MONO, fontSize: 24, fontWeight: 800, color: "#FFFFFF" }}>
              github.com/emo-xiaoyu/Phasor
            </span>
            <span style={{ color: "#475569" }}>|</span>
            <span style={{ fontFamily: FONT_MONO, fontSize: 19, fontWeight: 700, color: "#34D399" }}>
              Win · macOS · Linux · GPL-3.0
            </span>
          </div>
        </AbsoluteFill>
      </CameraRig>

      <AnamorphicFlare y={530} opacity={0.35 + chimeGlow * 0.65} scaleX={0.8 + chimeGlow * 0.3} />
      <FlashOverlay opacity={flashIn} />
    </AbsoluteFill>
  );
};
