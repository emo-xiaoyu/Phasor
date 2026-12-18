import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS, FONT_MONO, FONT_SANS, SPRING_SNAPPY } from "../theme";

interface EngineItem {
  name: string;
  tier: "Native ACP" | "Hybrid Bridge" | "Custom ACP";
  color: string;
  quota: number;
  tag: string;
}

const ENGINES: EngineItem[] = [
  { name: "Antigravity (agy)", tier: "Native ACP", color: "#0EA5E9", quota: 92, tag: "5h/周额度探针" },
  { name: "Claude Code", tier: "Hybrid Bridge", color: "#F97316", quota: 84, tag: "明文思考 · 子代理" },
  { name: "Codex CLI", tier: "Hybrid Bridge", color: "#10B981", quota: 78, tag: "JSON-RPC 双向审批" },
  { name: "OMP", tier: "Native ACP", color: "#6366F1", quota: 96, tag: "高速低延迟编排" },
  { name: "CodeBuddy", tier: "Native ACP", color: "#14B8A6", quota: 88, tag: "原生 ACP 全流式" },
  { name: "Kimi CLI", tier: "Native ACP", color: "#0284C7", quota: 90, tag: "Skills & MCP 同步" },
  { name: "Gemini CLI", tier: "Native ACP", color: "#3B82F6", quota: 95, tag: "动态模型发现" },
  { name: "OpenCode", tier: "Native ACP", color: "#8B5CF6", quota: 82, tag: "多厂商 64K 输出" },
  { name: "Pi CLI", tier: "Hybrid Bridge", color: "#EC4899", quota: 86, tag: "自定义扩展子代理" },
  { name: "DeepSeek Harness", tier: "Native ACP", color: "#2563EB", quota: 94, tag: "20 轮工具循环" },
  { name: "任意 Custom ACP", tier: "Custom ACP", color: "#059669", quota: 100, tag: "一键握手接入" },
  { name: "Phasor Simulator", tier: "Native ACP", color: "#64748B", quota: 100, tag: "零消耗离线演练" },
];

export const Scene2Engines: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const headerAnim = spring({ frame, fps, config: SPRING_SNAPPY });
  const busAnim = spring({ frame: Math.max(0, frame - 10), fps, config: SPRING_SNAPPY });
  const laserPulse = (frame * 3.5) % 100;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: COLORS.porcelain,
        fontFamily: FONT_SANS,
        overflow: "hidden",
        padding: "56px 72px",
      }}
    >
      {/* Subtle porcelain dot grid */}
      <svg width="1920" height="1080" style={{ position: "absolute", inset: 0, opacity: 0.45 }}>
        <defs>
          <pattern id="s2dots" width="32" height="32" patternUnits="userSpaceOnUse">
            <circle cx="2" cy="2" r="1.4" fill="#CBD5E1" />
          </pattern>
        </defs>
        <rect width="1920" height="1080" fill="url(#s2dots)" />
      </svg>

      {/* Top Header */}
      <div
        style={{
          position: "relative",
          zIndex: 2,
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "space-between",
          opacity: headerAnim,
          transform: `translateY(${interpolate(headerAnim, [0, 1], [24, 0])}px)`,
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
              background: "rgba(16,185,129,0.12)",
              border: "1px solid rgba(16,185,129,0.35)",
              color: "#047857",
              fontSize: 17,
              fontWeight: 700,
              fontFamily: FONT_MONO,
              marginBottom: 12,
            }}
          >
            <span>01</span>
            <span>·</span>
            <span>UNIFIED ACP v1.0 EXECUTION PLANE</span>
          </div>
          <div style={{ fontSize: 54, fontWeight: 800, color: COLORS.ink, letterSpacing: "-0.02em" }}>
            11+ 顶尖 Agent 引擎 · 一个协议全部统一
          </div>
        </div>

        <div style={{ display: "flex", gap: 14 }}>
          {[
            "多账号隔离池",
            "5h / 周额度实时监控",
            "限流自动交棒",
          ].map((pill, idx) => {
            const p = spring({ frame: Math.max(0, frame - 24 - idx * 6), fps, config: SPRING_SNAPPY });
            return (
              <div
                key={pill}
                style={{
                  padding: "10px 18px",
                  borderRadius: 12,
                  background: COLORS.surface,
                  border: "1px solid #E2E8F0",
                  boxShadow: "0 6px 20px rgba(15,23,42,0.06)",
                  fontSize: 18,
                  fontWeight: 600,
                  color: "#334155",
                  opacity: p,
                  transform: `translateY(${interpolate(p, [0, 1], [16, 0])}px)`,
                }}
              >
                <span style={{ color: COLORS.emerald, marginRight: 8 }}>✓</span>
                {pill}
              </div>
            );
          })}
        </div>
      </div>

      {/* Unified ACP Optical Protocol Bus */}
      <div
        style={{
          position: "relative",
          zIndex: 2,
          marginTop: 32,
          marginBottom: 32,
          height: 76,
          borderRadius: 18,
          background: "linear-gradient(90deg, #0F172A 0%, #1E293B 50%, #0F172A 100%)",
          border: "1px solid rgba(56,189,248,0.45)",
          boxShadow: "0 16px 40px rgba(15,23,42,0.16)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 32px",
          overflow: "hidden",
          opacity: busAnim,
          transform: `scaleX(${interpolate(busAnim, [0, 1], [0.88, 1])})`,
        }}
      >
        {/* Animated optical scan line */}
        <div
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: `${laserPulse * 1.2 - 20}%`,
            width: 240,
            background:
              "linear-gradient(90deg, transparent, rgba(56,189,248,0.35), rgba(16,185,129,0.45), transparent)",
            pointerEvents: "none",
          }}
        />
        <div style={{ display: "flex", alignItems: "center", gap: 16, zIndex: 1 }}>
          <div
            style={{
              width: 14,
              height: 14,
              borderRadius: 99,
              background: COLORS.emerald,
              boxShadow: "0 0 16px #10B981",
            }}
          />
          <span style={{ color: "#FFFFFF", fontSize: 22, fontWeight: 700, fontFamily: FONT_MONO }}>
            @phasor/adapters · Unified ACP Bus
          </span>
        </div>
        <div style={{ display: "flex", gap: 28, zIndex: 1, fontFamily: FONT_MONO, fontSize: 17, color: "#94A3B8" }}>
          <span>
            <strong style={{ color: "#34D399" }}>Tier A</strong> Native / Custom ACP
          </span>
          <span>
            <strong style={{ color: "#38BDF8" }}>Tier B</strong> Hybrid Bridge
          </span>
          <span>
            <strong style={{ color: "#818CF8" }}>Provider Hub</strong> OpenAI / Anthropic / Responses 内存分发
          </span>
        </div>
      </div>

      {/* 4x3 Engine Matrix Grid */}
      <div
        style={{
          position: "relative",
          zIndex: 2,
          display: "grid",
          gridTemplateColumns: "repeat(4, 1fr)",
          gap: 22,
        }}
      >
        {ENGINES.map((eng, idx) => {
          const cardPop = spring({
            frame: Math.max(0, frame - 18 - idx * 3),
            fps,
            config: SPRING_SNAPPY,
          });
          const fillW = interpolate(frame, [30 + idx * 3, 72 + idx * 3], [0, eng.quota], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          });
          const tierColor =
            eng.tier === "Native ACP"
              ? "#059669"
              : eng.tier === "Hybrid Bridge"
              ? "#0284C7"
              : "#6366F1";

          return (
            <div
              key={eng.name}
              style={{
                background: COLORS.surface,
                borderRadius: 20,
                padding: "22px 24px",
                border: "1px solid #E2E8F0",
                boxShadow: "0 10px 28px rgba(15,23,42,0.05)",
                opacity: cardPop,
                transform: `translateY(${interpolate(cardPop, [0, 1], [32, 0])}px) scale(${interpolate(
                  cardPop,
                  [0, 1],
                  [0.94, 1]
                )})`,
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                height: 192,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <div
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 12,
                      background: `${eng.color}18`,
                      border: `1.5px solid ${eng.color}55`,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: eng.color,
                      fontWeight: 800,
                      fontSize: 18,
                      fontFamily: FONT_MONO,
                    }}
                  >
                    {eng.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div style={{ fontSize: 22, fontWeight: 700, color: COLORS.ink }}>{eng.name}</div>
                </div>
              </div>

              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 8 }}>
                <span
                  style={{
                    fontSize: 14,
                    fontWeight: 700,
                    fontFamily: FONT_MONO,
                    color: tierColor,
                    background: `${tierColor}14`,
                    padding: "4px 10px",
                    borderRadius: 8,
                  }}
                >
                  {eng.tier}
                </span>
                <span style={{ fontSize: 15, color: COLORS.muted, fontWeight: 500 }}>{eng.tag}</span>
              </div>

              {/* Animated Quota Bar */}
              <div style={{ marginTop: 12 }}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: 13,
                    fontFamily: FONT_MONO,
                    color: COLORS.muted,
                    marginBottom: 6,
                  }}
                >
                  <span>ONLINE · READY</span>
                  <span style={{ color: COLORS.ink, fontWeight: 700 }}>{Math.round(fillW)}%</span>
                </div>
                <div
                  style={{
                    height: 8,
                    borderRadius: 99,
                    background: "#F1F5F9",
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      width: `${fillW}%`,
                      height: "100%",
                      borderRadius: 99,
                      background: `linear-gradient(90deg, ${eng.color}, ${COLORS.emerald})`,
                    }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};
