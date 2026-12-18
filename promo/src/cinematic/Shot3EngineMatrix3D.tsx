import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS, FONT_MONO, FONT_SANS, SPRING_SNAPPY } from "../theme";
import { beatPulse, CameraRig, FlashOverlay, SpeedStreaks } from "./CameraFX";

const MATRIX_ENGINES = [
  { name: "Antigravity", sub: "Native ACP · 主控", color: "#0EA5E9", quota: 94, hero: true },
  { name: "Claude Code", sub: "Hybrid Bridge", color: "#F97316", quota: 86 },
  { name: "Codex CLI", sub: "JSON-RPC 审批", color: "#10B981", quota: 81 },
  { name: "OMP", sub: "Native ACP · 高速", color: "#6366F1", quota: 97 },
  { name: "CodeBuddy", sub: "Native ACP", color: "#14B8A6", quota: 89 },
  { name: "Kimi CLI", sub: "Native ACP", color: "#0284C7", quota: 92 },
  { name: "Gemini CLI", sub: "Native ACP", color: "#3B82F6", quota: 95 },
  { name: "OpenCode", sub: "64K 多厂商分发", color: "#8B5CF6", quota: 84 },
  { name: "Pi CLI", sub: "Hybrid Bridge", color: "#EC4899", quota: 88 },
  { name: "DeepSeek", sub: "20 轮工具循环", color: "#2563EB", quota: 96 },
  { name: "Custom ACP", sub: "一键握手扩展", color: "#059669", quota: 100 },
  { name: "Auto Fallback", sub: "限流毫秒级交棒", color: "#F59E0B", quota: 100 },
];

/**
 * SHOT 3 (8.5s - 15.5s, 210 frames):
 * Whip-Pan Catch from Right -> 3D Isometric Camera Swoop across Floating Glass Engine Wall
 * -> Z-Axis Portal Dive directly into Antigravity Hero Card (Match Cut into Shot 4!)
 */
export const Shot3EngineMatrix3D: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Whip-Pan In (f0..14)
  const whipIn = interpolate(frame, [0, 14], [1, 0], { extrapolateRight: "clamp" });
  const whipInX = whipIn * whipIn * 1600;
  const whipInBlur = whipIn * 44;

  // Dramatic 3D Orbital Camera Swoop (f14..186)
  const swoopRotX = interpolate(frame, [10, 100, 186], [28, 16, 4], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const swoopRotY = interpolate(frame, [10, 105, 186], [-24, 6, 16], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const swoopPanX = interpolate(frame, [14, 186], [-80, 120], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Z-Axis Portal Dive into Antigravity card (f186..210) -> Match Cut!
  const dive = interpolate(frame, [186, 210], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const diveEase = dive * dive * dive;
  const diveScale = interpolate(diveEase, [0, 1], [1.0, 6.2]);
  const divePanX = interpolate(diveEase, [0, 1], [0, 520]);
  const divePanY = interpolate(diveEase, [0, 1], [0, 260]);
  const diveFlash = interpolate(dive, [0.68, 1], [0, 1], { extrapolateLeft: "clamp" });

  const pulse = beatPulse(frame, 128, fps);
  const titlePop = spring({ frame: Math.max(0, frame - 8), fps, config: SPRING_SNAPPY });

  return (
    <AbsoluteFill
      style={{
        background: "linear-gradient(150deg, #F5F6F8 0%, #EAF2FF 52%, #ECFDF5 100%)",
        fontFamily: FONT_SANS,
        overflow: "hidden",
      }}
    >
      {/* Subtle architectural perspective grid */}
      <svg width="1920" height="1080" style={{ position: "absolute", inset: 0, opacity: 0.45 }}>
        <defs>
          <pattern id="s3grid" width="44" height="44" patternUnits="userSpaceOnUse">
            <circle cx="2" cy="2" r="1.5" fill="#94A3B8" />
          </pattern>
        </defs>
        <rect width="1920" height="1080" fill="url(#s3grid)" />
      </svg>

      {/* Foreground Kinetic Callout (Parallax Layer) */}
      <div
        style={{
          position: "absolute",
          top: 56,
          left: 72,
          right: 72,
          zIndex: 25,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          opacity: titlePop * (1 - diveEase),
          transform: `translateY(${interpolate(titlePop, [0, 1], [-30, 0])}px)`,
        }}
      >
        <div>
          <div
            style={{
              fontFamily: FONT_MONO,
              fontSize: 18,
              fontWeight: 800,
              color: "#0284C7",
              letterSpacing: "0.18em",
            }}
          >
            UNIFIED ACP v1.0 · ZERO CONFIG LOCK-IN
          </div>
          <div style={{ fontSize: 64, fontWeight: 900, color: COLORS.ink, letterSpacing: "-0.03em", lineHeight: 1.08 }}>
            11+ 顶尖引擎 · <span style={{ color: "#0EA5E9" }}>全息统一</span>
          </div>
        </div>
        <div
          style={{
            padding: "14px 26px",
            borderRadius: 18,
            background: "#0F172A",
            color: "#FFFFFF",
            fontFamily: FONT_MONO,
            fontSize: 20,
            fontWeight: 700,
            boxShadow: "0 16px 40px rgba(15,23,42,0.22)",
          }}
        >
          <span style={{ color: "#34D399" }}>⚡</span> 5h/周额度探针 · 限流自动交棒
        </div>
      </div>

      {/* 3D Tilted Floating Engine Wall */}
      <CameraRig
        scale={(1.06 + pulse * 0.015) * diveScale}
        x={whipInX + swoopPanX + divePanX}
        y={82 + divePanY}
        rotateX={swoopRotX * (1 - diveEase)}
        rotateY={swoopRotY * (1 - diveEase)}
        blurX={whipInBlur}
        perspective={1350}
        filterId="shot3Blur"
      >
        <div
          style={{
            position: "absolute",
            left: 160,
            top: 200,
            width: 1600,
            display: "grid",
            gridTemplateColumns: "repeat(4, 1fr)",
            gap: 26,
            transformStyle: "preserve-3d",
          }}
        >
          {MATRIX_ENGINES.map((eng, idx) => {
            const cardPop = spring({
              frame: Math.max(0, frame - 8 - idx * 3),
              fps,
              config: SPRING_SNAPPY,
            });
            const barW = interpolate(frame, [20 + idx * 3, 62 + idx * 3], [0, eng.quota], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            });
            const isHero = Boolean(eng.hero);
            return (
              <div
                key={eng.name}
                style={{
                  height: 204,
                  borderRadius: 22,
                  padding: "24px 26px",
                  background: isHero
                    ? "linear-gradient(145deg, #0F172A 0%, #1E293B 100%)"
                    : "rgba(255, 255, 255, 0.92)",
                  border: isHero ? "2.5px solid #38BDF8" : `1.5px solid ${eng.color}44`,
                  boxShadow: isHero
                    ? "0 26px 65px rgba(14,165,233,0.42)"
                    : "0 20px 44px rgba(15,23,42,0.10)",
                  color: isHero ? "#FFFFFF" : COLORS.ink,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  opacity: cardPop,
                  transform: `translateZ(${isHero ? 60 : (idx % 3) * 16}px) scale(${interpolate(
                    cardPop,
                    [0, 1],
                    [0.82, 1]
                  )})`,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div style={{ fontSize: 28, fontWeight: 900, letterSpacing: "-0.02em" }}>{eng.name}</div>
                  <div
                    style={{
                      width: 14,
                      height: 14,
                      borderRadius: 99,
                      background: eng.color,
                      boxShadow: `0 0 16px ${eng.color}`,
                    }}
                  />
                </div>

                <div
                  style={{
                    fontFamily: FONT_MONO,
                    fontSize: 16,
                    fontWeight: 700,
                    color: isHero ? "#7DD3FC" : COLORS.muted,
                  }}
                >
                  {eng.sub}
                </div>

                <div>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontFamily: FONT_MONO,
                      fontSize: 14,
                      marginBottom: 6,
                      color: isHero ? "#94A3B8" : "#64748B",
                    }}
                  >
                    <span>ACP CONNECTED</span>
                    <strong style={{ color: isHero ? "#34D399" : COLORS.ink }}>{Math.round(barW)}%</strong>
                  </div>
                  <div
                    style={{
                      height: 9,
                      borderRadius: 99,
                      background: isHero ? "rgba(255,255,255,0.14)" : "#E2E8F0",
                      overflow: "hidden",
                    }}
                  >
                    <div
                      style={{
                        width: `${barW}%`,
                        height: "100%",
                        borderRadius: 99,
                        background: `linear-gradient(90deg, ${eng.color}, #10B981)`,
                      }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </CameraRig>

      <SpeedStreaks intensity={whipIn * 0.9} direction="horizontal" color="#0EA5E9" />
      <FlashOverlay opacity={diveFlash} color="rgba(56,189,248,1)" />
    </AbsoluteFill>
  );
};
