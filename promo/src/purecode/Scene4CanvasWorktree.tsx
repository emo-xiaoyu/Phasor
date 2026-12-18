import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS, FONT_MONO, FONT_SANS, SPRING_LUXURY, SPRING_SNAPPY } from "../theme";

export const Scene4CanvasWorktree: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const headerAnim = spring({ frame, fps, config: SPRING_SNAPPY });
  const leftCard = spring({ frame: Math.max(0, frame - 8), fps, config: SPRING_LUXURY });
  const rightCard = spring({ frame: Math.max(0, frame - 18), fps, config: SPRING_LUXURY });

  const branchSplit = interpolate(frame, [35, 80], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const branchWork = interpolate(frame, [75, 165], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const branchMerge = interpolate(frame, [160, 210], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  const panX = Math.sin(frame * 0.03) * 14;
  const panY = Math.cos(frame * 0.025) * 10;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: COLORS.porcelain,
        fontFamily: FONT_SANS,
        overflow: "hidden",
        padding: "48px 64px",
      }}
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "space-between",
          marginBottom: 28,
          opacity: headerAnim,
          transform: `translateY(${interpolate(headerAnim, [0, 1], [20, 0])}px)`,
        }}
      >
        <div>
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 10,
              padding: "6px 16px",
              borderRadius: 999,
              background: "rgba(99,102,241,0.12)",
              border: "1px solid rgba(99,102,241,0.35)",
              color: "#4338CA",
              fontSize: 16,
              fontWeight: 700,
              fontFamily: FONT_MONO,
              marginBottom: 10,
            }}
          >
            <span>03</span>
            <span>·</span>
            <span>SPATIAL CANVAS &amp; GIT WORKTREE ISOLATION</span>
          </div>
          <div style={{ fontSize: 50, fontWeight: 800, color: COLORS.ink, letterSpacing: "-0.02em" }}>
            二维空间画布 × Git Worktree 零冲突并发
          </div>
        </div>

        <div
          style={{
            padding: "10px 20px",
            borderRadius: 14,
            background: COLORS.surface,
            border: "1px solid #E2E8F0",
            fontSize: 17,
            fontWeight: 700,
            color: "#334155",
            fontFamily: FONT_MONO,
          }}
        >
          Chat · Board · Canvas · Process Tree 四视图同源同步
        </div>
      </div>

      {/* Two-Column Showcase */}
      <div style={{ display: "grid", gridTemplateColumns: "1.12fr 0.88fr", gap: 28, height: 816 }}>
        {/* Left: Spatial Canvas */}
        <div
          style={{
            background: "#FFFFFF",
            borderRadius: 24,
            border: "1px solid #E2E8F0",
            boxShadow: "0 20px 48px rgba(15,23,42,0.08)",
            position: "relative",
            overflow: "hidden",
            opacity: leftCard,
            transform: `translateY(${interpolate(leftCard, [0, 1], [30, 0])}px)`,
          }}
        >
          {/* Dot grid background */}
          <svg width="100%" height="100%" style={{ position: "absolute", inset: 0, opacity: 0.6 }}>
            <defs>
              <pattern id="canvasDots" width="28" height="28" patternUnits="userSpaceOnUse">
                <circle cx="2" cy="2" r="1.4" fill="#CBD5E1" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#canvasDots)" />
          </svg>

          {/* Top Bar */}
          <div
            style={{
              position: "relative",
              zIndex: 3,
              padding: "18px 24px",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              background: "rgba(255,255,255,0.86)",
              borderBottom: "1px solid #F1F5F9",
            }}
          >
            <div style={{ fontSize: 22, fontWeight: 800, color: COLORS.ink }}>
              空间画布 · 多引擎全景同屏
            </div>
            <span
              style={{
                padding: "5px 12px",
                borderRadius: 99,
                background: "rgba(14,165,233,0.12)",
                color: "#0284C7",
                fontFamily: FONT_MONO,
                fontSize: 14,
                fontWeight: 700,
              }}
            >
              3 并发窗口 · 实时广播
            </span>
          </div>

          {/* Floating Windows Container */}
          <div
            style={{
              position: "relative",
              width: "100%",
              height: 740,
              transform: `translate(${panX}px, ${panY}px)`,
            }}
          >
            {/* Connecting edges */}
            <svg width="980" height="740" style={{ position: "absolute", inset: 0 }}>
              <path
                d="M 390 210 C 480 210, 480 170, 560 170"
                fill="none"
                stroke="#0EA5E9"
                strokeWidth="3"
                strokeDasharray="8 6"
              />
              <path
                d="M 390 250 C 460 250, 460 470, 540 470"
                fill="none"
                stroke="#10B981"
                strokeWidth="3"
                strokeDasharray="8 6"
              />
            </svg>

            {/* Window 1: Antigravity */}
            <div
              style={{
                position: "absolute",
                left: 44,
                top: 90,
                width: 350,
                borderRadius: 18,
                background: "#FFFFFF",
                border: "2px solid #0EA5E9",
                boxShadow: "0 16px 36px rgba(14,165,233,0.16)",
                padding: "18px",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <strong style={{ fontSize: 18, color: COLORS.ink }}>Antigravity · 主控</strong>
                <span style={{ fontSize: 12, fontFamily: FONT_MONO, color: "#0284C7", fontWeight: 700 }}>
                  STREAMING
                </span>
              </div>
              <div style={{ marginTop: 10, fontSize: 14, color: "#475569", lineHeight: 1.55 }}>
                已为前后端并行任务创建独立 Worktree，正在同步监控测试覆盖率与构建状态...
              </div>
              <div
                style={{
                  marginTop: 12,
                  padding: "8px 12px",
                  borderRadius: 10,
                  background: "#F0F9FF",
                  fontFamily: FONT_MONO,
                  fontSize: 13,
                  color: "#0369A1",
                }}
              >
                @codex @claude 同步验收中
              </div>
            </div>

            {/* Window 2: Codex CLI */}
            <div
              style={{
                position: "absolute",
                left: 550,
                top: 66,
                width: 365,
                borderRadius: 18,
                background: "#FFFFFF",
                border: "1.5px solid #10B981",
                boxShadow: "0 14px 32px rgba(16,185,129,0.14)",
                padding: "18px",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <strong style={{ fontSize: 18, color: COLORS.ink }}>Codex CLI · API 层</strong>
                <span style={{ fontSize: 12, fontFamily: FONT_MONO, color: "#059669", fontWeight: 700 }}>
                  +86 -12
                </span>
              </div>
              <div
                style={{
                  marginTop: 10,
                  padding: "10px 12px",
                  borderRadius: 10,
                  background: "#0F172A",
                  color: "#6EE7B7",
                  fontFamily: FONT_MONO,
                  fontSize: 13,
                  lineHeight: 1.5,
                }}
              >
                <div>&gt; vitest run packages/core</div>
                <div style={{ color: "#E2E8F0" }}>✓ worktree.test.ts (14 passed)</div>
              </div>
            </div>

            {/* Window 3: Claude Code */}
            <div
              style={{
                position: "absolute",
                left: 520,
                top: 375,
                width: 390,
                borderRadius: 18,
                background: "#FFFFFF",
                border: "1.5px solid #F97316",
                boxShadow: "0 14px 32px rgba(249,115,22,0.14)",
                padding: "18px",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <strong style={{ fontSize: 18, color: COLORS.ink }}>Claude Code · UI 预览</strong>
                <span style={{ fontSize: 12, fontFamily: FONT_MONO, color: "#EA580C", fontWeight: 700 }}>
                  LIVE CARD
                </span>
              </div>
              <div
                style={{
                  marginTop: 12,
                  height: 112,
                  borderRadius: 12,
                  background: "linear-gradient(135deg, #EEF2FF, #ECFDF5)",
                  border: "1px solid #E2E8F0",
                  padding: "12px 16px",
                  display: "flex",
                  alignItems: "flex-end",
                  gap: 12,
                }}
              >
                {[42, 68, 54, 86, 74, 96].map((h, i) => (
                  <div
                    key={i}
                    style={{
                      flex: 1,
                      height: `${h * (0.75 + 0.25 * Math.sin(frame * 0.08 + i))}%`,
                      borderRadius: "6px 6px 2px 2px",
                      background: i % 2 === 0 ? "#6366F1" : "#10B981",
                    }}
                  />
                ))}
              </div>
            </div>

            {/* Mini-map widget */}
            <div
              style={{
                position: "absolute",
                left: 36,
                bottom: 36,
                width: 196,
                height: 124,
                borderRadius: 14,
                background: "rgba(255,255,255,0.92)",
                border: "1px solid #CBD5E1",
                boxShadow: "0 8px 20px rgba(15,23,42,0.08)",
                padding: 12,
              }}
            >
              <div style={{ fontSize: 11, fontFamily: FONT_MONO, color: "#64748B", fontWeight: 700 }}>
                MINIMAP · 100%
              </div>
              <div style={{ position: "relative", height: 84, marginTop: 6, background: "#F8FAFC", borderRadius: 8 }}>
                <div style={{ position: "absolute", left: 10, top: 18, width: 42, height: 24, borderRadius: 4, background: "#0EA5E9" }} />
                <div style={{ position: "absolute", left: 96, top: 10, width: 48, height: 22, borderRadius: 4, background: "#10B981" }} />
                <div style={{ position: "absolute", left: 88, top: 44, width: 52, height: 26, borderRadius: 4, background: "#F97316" }} />
              </div>
            </div>
          </div>
        </div>

        {/* Right: Git Worktree Isolation & Zero-Conflict Merge */}
        <div
          style={{
            background: "linear-gradient(165deg, #0F172A 0%, #111827 100%)",
            borderRadius: 24,
            border: "1px solid rgba(56,189,248,0.28)",
            boxShadow: "0 22px 52px rgba(15,23,42,0.18)",
            padding: "28px 32px",
            color: "#FFFFFF",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            opacity: rightCard,
            transform: `translateY(${interpolate(rightCard, [0, 1], [30, 0])}px)`,
          }}
        >
          <div>
            <div style={{ fontSize: 15, fontFamily: FONT_MONO, color: "#34D399", fontWeight: 700 }}>
              GIT WORKTREE · 协作子主题隔离
            </div>
            <div style={{ fontSize: 32, fontWeight: 800, marginTop: 8 }}>
              独立分支并发写码 · 一键安全合入
            </div>
            <div style={{ fontSize: 16, color: "#94A3B8", marginTop: 8, lineHeight: 1.55 }}>
              每个协作子主题自动派生隔离工作树，彻底告别多个 Agent 互相覆盖文件的噩梦。
            </div>
          </div>

          {/* Animated Git Worktree Graph SVG */}
          <div style={{ position: "relative", height: 420, marginTop: 12 }}>
            <svg width="100%" height="100%" viewBox="0 0 680 420">
              {/* Main branch vertical spine */}
              <line x1="120" y1="36" x2="120" y2="384" stroke="#38BDF8" strokeWidth="5" strokeLinecap="round" />

              {/* Fork to phasor/sub-backend */}
              <path
                d="M 120 84 C 120 135, 320 110, 320 155 L 320 265"
                fill="none"
                stroke="#10B981"
                strokeWidth="4.5"
                strokeDasharray="360"
                strokeDashoffset={360 * (1 - branchSplit)}
              />
              {/* Merge back from backend */}
              <path
                d="M 320 265 C 320 315, 120 300, 120 354"
                fill="none"
                stroke="#10B981"
                strokeWidth="4.5"
                strokeDasharray="280"
                strokeDashoffset={280 * (1 - branchMerge)}
              />

              {/* Fork to phasor/sub-ui */}
              <path
                d="M 120 84 C 120 135, 540 110, 540 155 L 540 265"
                fill="none"
                stroke="#818CF8"
                strokeWidth="4.5"
                strokeDasharray="560"
                strokeDashoffset={560 * (1 - branchSplit)}
              />
              {/* Merge back from UI */}
              <path
                d="M 540 265 C 540 330, 120 310, 120 354"
                fill="none"
                stroke="#818CF8"
                strokeWidth="4.5"
                strokeDasharray="480"
                strokeDashoffset={480 * (1 - branchMerge)}
              />

              {/* Commit nodes */}
              <circle cx="120" cy="84" r="11" fill="#0F172A" stroke="#38BDF8" strokeWidth="4" />
              {branchWork > 0.2 && <circle cx="320" cy="185" r="9" fill="#10B981" />}
              {branchWork > 0.65 && <circle cx="320" cy="245" r="9" fill="#10B981" />}
              {branchWork > 0.3 && <circle cx="540" cy="195" r="9" fill="#818CF8" />}
              {branchWork > 0.75 && <circle cx="540" cy="255" r="9" fill="#818CF8" />}
              <circle
                cx="120"
                cy="354"
                r={branchMerge > 0.8 ? 14 : 10}
                fill={branchMerge > 0.8 ? "#10B981" : "#0F172A"}
                stroke="#34D399"
                strokeWidth="4"
              />
            </svg>

            {/* Branch Labels */}
            <div
              style={{
                position: "absolute",
                left: 144,
                top: 66,
                fontFamily: FONT_MONO,
                fontSize: 15,
                color: "#7DD3FC",
                fontWeight: 700,
              }}
            >
              main · HEAD
            </div>
            <div
              style={{
                position: "absolute",
                left: 230,
                top: 132,
                padding: "6px 12px",
                borderRadius: 10,
                background: "rgba(16,185,129,0.16)",
                border: "1px solid rgba(16,185,129,0.45)",
                fontFamily: FONT_MONO,
                fontSize: 13,
                color: "#6EE7B7",
                opacity: branchSplit,
              }}
            >
              phasor/sub-backend
            </div>
            <div
              style={{
                position: "absolute",
                left: 456,
                top: 132,
                padding: "6px 12px",
                borderRadius: 10,
                background: "rgba(129,140,248,0.18)",
                border: "1px solid rgba(129,140,248,0.45)",
                fontFamily: FONT_MONO,
                fontSize: 13,
                color: "#C7D2FE",
                opacity: branchSplit,
              }}
            >
              phasor/sub-ui
            </div>
            <div
              style={{
                position: "absolute",
                left: 148,
                top: 336,
                padding: "8px 16px",
                borderRadius: 12,
                background: "rgba(16,185,129,0.22)",
                border: "1px solid #34D399",
                fontFamily: FONT_MONO,
                fontSize: 15,
                color: "#6EE7B7",
                fontWeight: 700,
                opacity: branchMerge,
              }}
            >
              ✓ Zero-Conflict Merge · 2 Worktrees Merged
            </div>
          </div>

          {/* Bottom Summary Strip */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              padding: "14px 18px",
              borderRadius: 14,
              background: "rgba(255,255,255,0.06)",
              border: "1px solid rgba(255,255,255,0.1)",
              fontFamily: FONT_MONO,
              fontSize: 14,
              color: "#CBD5E1",
            }}
          >
            <span>JSONL 过程树全程溯源</span>
            <span style={{ color: "#34D399" }}>任意节点一键 Fork</span>
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
