import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { Card3D } from "../components/Card3D";
import { StudioStage } from "../components/StudioStage";
import { COLORS, FONT_MONO, easeInOutCubic } from "../theme";

const CARDS = [
  { name: "Antigravity (agy)", color: "#10B981", status: "执行中 · 78%", code: "Analyzing unified ACP stream...\nDispatching @claude @codex", x: 50, y: 80 },
  { name: "Claude Code", color: "#F97316", status: "✓ 已完成", code: "+17 -2 packages/adapters/acp.ts\nAll 42 unit tests passed ✓", x: 510, y: 60 },
  { name: "Codex CLI", color: "#0EA5E9", status: "执行中 · 64%", code: "Running E2E browser checks...\n142 ARIA nodes verified ✓", x: 70, y: 490 },
  { name: "CodeBuddy", color: "#6366F1", status: "✓ 已完成", code: "MCP 47 tools mounted cleanly.\nInteractive preview ready ✓", x: 520, y: 470 },
];

export const Scene5SpatialCanvas: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps; // 0 .. 6.1s (183f)

  const camP = easeInOutCubic((t - 0.8) / 3.8);
  const scale = 0.92 + camP * 0.24;
  const panX = -camP * 70;
  const panY = -camP * 40;

  return (
    <StudioStage
      eyebrow="03 · SPATIAL CANVAS"
      headlineTop="二维无限空间画布"
      headlineAccent="多引擎窗口同屏并排"
      subtitle={
        <>
          多个引擎窗口 <span style={{ color: COLORS.emeraldGlow }}>同屏并排</span>
          <br />
          全局进度一眼看穿！
        </>
      }
    >
      <Card3D durationFrames={183} enterDir={1} background="#F8FAFC">
        {/* Infinite Dot Grid */}
        <div
          style={{
            position: "absolute",
            inset: -200,
            backgroundImage: "radial-gradient(rgba(15,23,42,0.14) 2px, transparent 2px)",
            backgroundSize: "32px 32px",
            transform: `translate(${panX}px, ${panY}px) scale(${scale})`,
          }}
        />

        {/* Floating Multi-Agent Windows */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            transform: `translate(${panX}px, ${panY}px) scale(${scale})`,
            transformOrigin: "50% 48%",
          }}
        >
          {CARDS.map((c, idx) => (
            <div
              key={c.name}
              style={{
                position: "absolute",
                left: c.x,
                top: c.y,
                width: 420,
                background: "#FFFFFF",
                borderRadius: 22,
                border: `2px solid ${c.color}44`,
                boxShadow: "0 22px 50px rgba(15,23,42,0.1)",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  padding: "14px 18px",
                  borderBottom: "1px solid #F1F5F9",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ width: 12, height: 12, borderRadius: "50%", background: c.color }} />
                  <span style={{ fontSize: 19, fontWeight: 800, color: "#0F172A" }}>{c.name}</span>
                </div>
                <span style={{ fontSize: 14, fontWeight: 800, color: c.color }}>{c.status}</span>
              </div>
              <div
                style={{
                  padding: "18px",
                  fontFamily: FONT_MONO,
                  fontSize: 15,
                  lineHeight: 1.65,
                  color: "#334155",
                  whiteSpace: "pre-line",
                }}
              >
                {c.code}
              </div>
              <div style={{ height: 5, background: "#F1F5F9" }}>
                <div
                  style={{
                    height: "100%",
                    width: `${Math.min(100, 48 + idx * 14 + t * 8)}%`,
                    background: c.color,
                  }}
                />
              </div>
            </div>
          ))}
        </div>

        {/* Bottom-Right Interactive Minimap */}
        <div
          style={{
            position: "absolute",
            right: 28,
            bottom: 28,
            width: 210,
            height: 140,
            borderRadius: 18,
            background: "rgba(255,255,255,0.92)",
            border: "1.5px solid #CBD5E1",
            boxShadow: "0 16px 40px rgba(15,23,42,0.14)",
            padding: 14,
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: 10,
          }}
        >
          {CARDS.map((c) => (
            <div key={c.name} style={{ borderRadius: 8, background: `${c.color}28`, border: `1.5px solid ${c.color}` }} />
          ))}
        </div>
      </Card3D>
    </StudioStage>
  );
};
