import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS, FONT_MONO, FONT_SANS, SPRING_LUXURY, SPRING_SNAPPY } from "../theme";
import { PhasorOrb } from "./PhasorOrb";

const CHAOS_TERMINALS = [
  {
    title: "bash — claude-code",
    cmd: "$ claude --resume feat/auth",
    err: "ERR: Context window 98% · No shared state",
    x: 110,
    y: 120,
    rot: -4,
    accent: "#F97316",
  },
  {
    title: "zsh — codex-cli",
    cmd: "$ codex exec 'fix merge conflict'",
    err: "429 Rate Limit · Manual account switch required",
    x: 1180,
    y: 110,
    rot: 3.5,
    accent: "#38BDF8",
  },
  {
    title: "pwsh — gemini-cli",
    cmd: "$ gemini --acp",
    err: "WARN: Isolated worktree missing · dirty git",
    x: 160,
    y: 620,
    rot: 2.5,
    accent: "#818CF8",
  },
  {
    title: "tmux — opencode + kimi",
    cmd: "$ opencode run && kimi chat",
    err: "COPY/PASTE HANDOVER · 4 terminals out of sync",
    x: 1140,
    y: 610,
    rot: -3,
    accent: "#34D399",
  },
];

export const Scene1Opening: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Phase 1 (0..75): Chaos terminals appear & jitter
  // Phase 2 (68..105): Phase wave sweeps across and collapses chaos into center
  // Phase 3 (80..210): Phasor Orb + Hero Typography reveal
  const collapseProgress = interpolate(frame, [66, 92], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const waveRadius = interpolate(frame, [68, 118], [0, 2200], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const waveOpacity = interpolate(frame, [68, 86, 120], [0, 0.9, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const heroPop = spring({
    frame: Math.max(0, frame - 82),
    fps,
    config: SPRING_LUXURY,
  });

  const subPop = spring({
    frame: Math.max(0, frame - 102),
    fps,
    config: SPRING_SNAPPY,
  });

  const badgePop = spring({
    frame: Math.max(0, frame - 118),
    fps,
    config: SPRING_SNAPPY,
  });

  const chaosHeadlineOpacity = interpolate(frame, [6, 18, 62, 74], [0, 1, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill
      style={{
        backgroundColor: COLORS.bg,
        overflow: "hidden",
        fontFamily: FONT_SANS,
      }}
    >
      {/* Ambient radial glow */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "radial-gradient(circle at 50% 48%, rgba(14,165,233,0.18) 0%, rgba(16,185,129,0.08) 32%, rgba(4,6,12,0) 70%)",
          opacity: interpolate(frame, [70, 110], [0.25, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
        }}
      />

      {/* Subtle perspective grid */}
      <svg
        width="1920"
        height="1080"
        style={{ position: "absolute", inset: 0, opacity: 0.16 }}
      >
        <defs>
          <pattern id="s1grid" width="60" height="60" patternUnits="userSpaceOnUse">
            <path
              d="M 60 0 L 0 0 0 60"
              fill="none"
              stroke="#38BDF8"
              strokeWidth="0.7"
              strokeOpacity="0.35"
            />
          </pattern>
        </defs>
        <rect width="1920" height="1080" fill="url(#s1grid)" />
      </svg>

      {/* Phase 1: Scattered Chaotic Terminals */}
      {CHAOS_TERMINALS.map((term, i) => {
        const enter = spring({
          frame: Math.max(0, frame - i * 5),
          fps,
          config: SPRING_SNAPPY,
        });
        const cx = interpolate(collapseProgress, [0, 1], [term.x, 760]);
        const cy = interpolate(collapseProgress, [0, 1], [term.y, 440]);
        const sc = interpolate(collapseProgress, [0, 1], [1, 0.12]) * enter;
        const op = interpolate(collapseProgress, [0, 0.85, 1], [0.95, 0.4, 0]);
        const jitterY = Math.sin(frame * 0.25 + i * 2.1) * 4 * (1 - collapseProgress);

        return (
          <div
            key={term.title}
            style={{
              position: "absolute",
              left: cx,
              top: cy + jitterY,
              width: 580,
              borderRadius: 16,
              background: "rgba(15, 23, 42, 0.88)",
              border: `1px solid ${term.accent}55`,
              boxShadow: `0 24px 60px rgba(0,0,0,0.6), 0 0 24px ${term.accent}22`,
              transform: `scale(${sc}) rotate(${term.rot * (1 - collapseProgress)}deg)`,
              opacity: op,
              overflow: "hidden",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "10px 16px",
                background: "rgba(30, 41, 59, 0.9)",
                borderBottom: "1px solid rgba(148,163,184,0.16)",
              }}
            >
              <span style={{ width: 10, height: 10, borderRadius: 99, background: "#EF4444" }} />
              <span style={{ width: 10, height: 10, borderRadius: 99, background: "#FBBF24" }} />
              <span style={{ width: 10, height: 10, borderRadius: 99, background: "#10B981" }} />
              <span
                style={{
                  marginLeft: 10,
                  fontFamily: FONT_MONO,
                  fontSize: 14,
                  color: "#94A3B8",
                }}
              >
                {term.title}
              </span>
            </div>
            <div style={{ padding: "18px 20px", fontFamily: FONT_MONO, fontSize: 17 }}>
              <div style={{ color: "#E2E8F0", marginBottom: 10 }}>{term.cmd}</div>
              <div style={{ color: "#F87171", fontWeight: 600 }}>✖ {term.err}</div>
            </div>
          </div>
        );
      })}

      {/* Phase 1 Center Pain-Point Text */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          opacity: chaosHeadlineOpacity,
          pointerEvents: "none",
        }}
      >
        <div
          style={{
            padding: "10px 24px",
            borderRadius: 999,
            background: "rgba(239,68,68,0.14)",
            border: "1px solid rgba(248,113,113,0.45)",
            color: "#FCA5A5",
            fontSize: 20,
            fontWeight: 600,
            letterSpacing: "0.08em",
            marginBottom: 20,
          }}
        >
          多终端割裂 · 上下文丢失 · 额度限流中断
        </div>
        <div
          style={{
            fontSize: 64,
            fontWeight: 800,
            color: "#F8FAFC",
            letterSpacing: "-0.02em",
            textShadow: "0 8px 36px rgba(0,0,0,0.8)",
          }}
        >
          还在十个终端里手忙脚乱？
        </div>
      </div>

      {/* Phase 2: Expanding Optical Phase-Wave Ring */}
      <div
        style={{
          position: "absolute",
          left: 960 - waveRadius / 2,
          top: 540 - waveRadius / 2,
          width: waveRadius,
          height: waveRadius,
          borderRadius: "50%",
          border: "4px solid rgba(56,189,248,0.9)",
          boxShadow:
            "0 0 80px rgba(16,185,129,0.7), inset 0 0 80px rgba(99,102,241,0.5)",
          opacity: waveOpacity,
          pointerEvents: "none",
        }}
      />

      {/* Phase 3: Phasor Brand Reveal */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          opacity: heroPop,
          transform: `scale(${interpolate(heroPop, [0, 1], [0.84, 1])})`,
        }}
      >
        <PhasorOrb size={210} frame={frame} glow={1.25} variant="dark" />

        <div
          style={{
            marginTop: 28,
            fontSize: 108,
            fontWeight: 900,
            letterSpacing: "0.14em",
            background: "linear-gradient(120deg, #FFFFFF 0%, #6EE7B7 45%, #38BDF8 80%, #818CF8 100%)",
            WebkitBackgroundClip: "text",
            WebkitTextFillColor: "transparent",
            lineHeight: 1.05,
          }}
        >
          PHASOR
        </div>

        <div
          style={{
            marginTop: 20,
            fontSize: 38,
            fontWeight: 600,
            color: "#E2E8F0",
            letterSpacing: "0.04em",
            opacity: subPop,
            transform: `translateY(${interpolate(subPop, [0, 1], [24, 0])}px)`,
          }}
        >
          本地优先的跨平台多 Agent 编排与交付工作台
        </div>

        <div
          style={{
            marginTop: 26,
            display: "flex",
            gap: 16,
            opacity: badgePop,
            transform: `translateY(${interpolate(badgePop, [0, 1], [20, 0])}px)`,
          }}
        >
          {[
            { label: "Unified ACP v1.0", color: COLORS.emerald },
            { label: "11+ 顶尖引擎", color: COLORS.cyan },
            { label: "47 工具内置 MCP", color: COLORS.indigo },
            { label: "Win · macOS · Linux", color: "#94A3B8" },
          ].map((b) => (
            <div
              key={b.label}
              style={{
                padding: "9px 20px",
                borderRadius: 999,
                background: "rgba(15,23,42,0.75)",
                border: `1px solid ${b.color}66`,
                color: "#F8FAFC",
                fontSize: 19,
                fontFamily: FONT_MONO,
                fontWeight: 600,
              }}
            >
              <span style={{ color: b.color, marginRight: 8 }}>●</span>
              {b.label}
            </div>
          ))}
        </div>
      </div>
    </AbsoluteFill>
  );
};
