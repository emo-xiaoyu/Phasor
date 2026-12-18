import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS, FONT_MONO, FONT_SANS, SPRING_LUXURY, SPRING_SNAPPY } from "../theme";
import { PhasorOrb } from "./PhasorOrb";

const METRICS = [
  { value: "11+", label: "主流与自定义 ACP 引擎", color: "#34D399" },
  { value: "47", label: "内置 MCP 统一工具", color: "#38BDF8" },
  { value: "4 种", label: "DAG / 并行 / 串行 / 闭环", color: "#818CF8" },
  { value: "3 平台", label: "Win · macOS · Linux", color: "#FBBF24" },
];

export const Scene6Finale: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const orbPop = spring({ frame: Math.max(0, frame - 6), fps, config: SPRING_LUXURY });
  const titlePop = spring({ frame: Math.max(0, frame - 18), fps, config: SPRING_LUXURY });
  const taglinePop = spring({ frame: Math.max(0, frame - 34), fps, config: SPRING_SNAPPY });
  const ctaPop = spring({ frame: Math.max(0, frame - 56), fps, config: SPRING_SNAPPY });

  // Fade to clean end on final 18 frames
  const endFade = interpolate(frame, [222, 240], [1, 0.92], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill
      style={{
        backgroundColor: COLORS.bg,
        fontFamily: FONT_SANS,
        overflow: "hidden",
        opacity: endFade,
      }}
    >
      {/* Luminous Aurora Background */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "radial-gradient(ellipse 70% 55% at 50% 42%, rgba(14,165,233,0.22) 0%, rgba(16,185,129,0.12) 38%, rgba(99,102,241,0.08) 65%, rgba(4,6,12,0) 85%)",
        }}
      />

      {/* Converging Optical Laser Lines */}
      <svg width="1920" height="1080" style={{ position: "absolute", inset: 0, opacity: 0.28 }}>
        <defs>
          <linearGradient id="finLaser" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#10B981" stopOpacity="0" />
            <stop offset="50%" stopColor="#38BDF8" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#6366F1" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[220, 380, 540, 700, 860].map((y, i) => (
          <line
            key={y}
            x1="0"
            y1={y + Math.sin(frame * 0.04 + i) * 18}
            x2="1920"
            y2={y - Math.sin(frame * 0.04 + i) * 18}
            stroke="url(#finLaser)"
            strokeWidth="1.5"
          />
        ))}
      </svg>

      {/* Main Centered Finale Stack */}
      <div
        style={{
          position: "relative",
          zIndex: 2,
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: "0 96px",
        }}
      >
        <div
          style={{
            opacity: orbPop,
            transform: `scale(${interpolate(orbPop, [0, 1], [0.75, 1])})`,
          }}
        >
          <PhasorOrb size={190} frame={frame + 120} glow={1.35} variant="dark" />
        </div>

        <div
          style={{
            marginTop: 24,
            fontSize: 102,
            fontWeight: 900,
            letterSpacing: "0.16em",
            background: "linear-gradient(120deg, #FFFFFF 0%, #6EE7B7 42%, #38BDF8 76%, #A5B4FC 100%)",
            WebkitBackgroundClip: "text",
            WebkitTextFillColor: "transparent",
            lineHeight: 1.05,
            opacity: titlePop,
            transform: `translateY(${interpolate(titlePop, [0, 1], [24, 0])}px)`,
          }}
        >
          PHASOR
        </div>

        <div
          style={{
            marginTop: 18,
            fontSize: 40,
            fontWeight: 700,
            color: "#F1F5F9",
            letterSpacing: "0.03em",
            opacity: taglinePop,
            transform: `translateY(${interpolate(taglinePop, [0, 1], [20, 0])}px)`,
          }}
        >
          让多个顶尖 AI，像一支工程团队一样协同交付
        </div>

        {/* 4 Metric Cards */}
        <div
          style={{
            marginTop: 48,
            display: "grid",
            gridTemplateColumns: "repeat(4, 1fr)",
            gap: 22,
            width: "100%",
            maxWidth: 1360,
          }}
        >
          {METRICS.map((m, idx) => {
            const mp = spring({ frame: Math.max(0, frame - 42 - idx * 6), fps, config: SPRING_SNAPPY });
            return (
              <div
                key={m.label}
                style={{
                  padding: "22px 24px",
                  borderRadius: 20,
                  background: "rgba(15, 23, 42, 0.72)",
                  border: `1px solid ${m.color}44`,
                  boxShadow: "0 14px 36px rgba(0,0,0,0.35)",
                  textAlign: "center",
                  opacity: mp,
                  transform: `translateY(${interpolate(mp, [0, 1], [24, 0])}px)`,
                }}
              >
                <div
                  style={{
                    fontSize: 42,
                    fontWeight: 900,
                    fontFamily: FONT_MONO,
                    color: m.color,
                  }}
                >
                  {m.value}
                </div>
                <div style={{ fontSize: 18, color: "#CBD5E1", marginTop: 6, fontWeight: 600 }}>
                  {m.label}
                </div>
              </div>
            );
          })}
        </div>

        {/* Bottom CTA Pill */}
        <div
          style={{
            marginTop: 48,
            display: "flex",
            alignItems: "center",
            gap: 20,
            padding: "14px 32px",
            borderRadius: 999,
            background: "rgba(255,255,255,0.08)",
            border: "1px solid rgba(56,189,248,0.45)",
            boxShadow: "0 0 36px rgba(14,165,233,0.22)",
            opacity: ctaPop,
            transform: `translateY(${interpolate(ctaPop, [0, 1], [18, 0])}px)`,
          }}
        >
          <span
            style={{
              fontFamily: FONT_MONO,
              fontSize: 22,
              fontWeight: 700,
              color: "#FFFFFF",
            }}
          >
            github.com/emo-xiaoyu/Phasor
          </span>
          <span style={{ color: "#475569" }}>|</span>
          <span
            style={{
              fontFamily: FONT_MONO,
              fontSize: 18,
              fontWeight: 600,
              color: "#34D399",
            }}
          >
            Open Source · Local-First · GPL-3.0
          </span>
        </div>
      </div>
    </AbsoluteFill>
  );
};
