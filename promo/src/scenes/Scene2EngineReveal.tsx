import React from "react";
import { AbsoluteFill, Img, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { StudioStage } from "../components/StudioStage";
import { COLORS, SPRING_SNAPPY, clamp, easeOutQuint } from "../theme";

const ENGINES = [
  ["Antigravity (agy)", "Native ACP", "#10B981", "主控编排 · 5h/7天额度"],
  ["Claude Code", "Hybrid", "#F97316", "深度思考 · 子代理追踪"],
  ["Codex CLI", "Hybrid", "#38BDF8", "双向会话 · 额度探针"],
  ["CodeBuddy", "Native ACP", "#818CF8", "全流式 · 点数追踪"],
  ["Kimi CLI", "Native ACP", "#A78BFA", "Skills & MCP 同步"],
  ["Gemini CLI", "Native ACP", "#0EA5E9", "标准 ACP · 动态模型"],
  ["OpenCode", "Native ACP", "#2DD4BF", "多厂商 64k 分发"],
  ["Pi CLI", "Hybrid", "#F472B6", "实时思考 · 扩展子代理"],
  ["DeepSeek", "Managed", "#60A5FA", "20 轮工具循环 · 联网"],
  ["自定义 ACP", "Custom", "#34D399", "一键接入任意智能体"],
] as const;

export const Scene2EngineReveal: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const flashDecay = Math.max(0, 1 - t / 0.35);
  const coreSp = spring({ frame, fps, config: SPRING_SNAPPY });

  return (
    <StudioStage
      eyebrow="INTRODUCING PHASOR"
      headlineTop="一个界面"
      headlineAccent="统管全网顶尖 AI 引擎"
      subtitle={
        <>
          本地多 Agent 工作台 <span style={{ color: COLORS.emeraldGlow }}>Phasor</span>
          <br />
          统管全网顶尖引擎！
        </>
      }
    >
      <div style={{ width: 960, height: 1120, display: "flex", flexDirection: "column", alignItems: "center" }}>
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 18,
            padding: "14px 30px",
            borderRadius: 999,
            background: "rgba(255,255,255,0.08)",
            border: "1px solid rgba(52,211,153,0.45)",
            boxShadow: "0 0 55px rgba(16,185,129,0.24)",
            marginBottom: 34,
            transform: `scale(${0.75 + 0.25 * coreSp})`,
          }}
        >
          <Img src={staticFile("icon.png")} style={{ width: 48, height: 48, borderRadius: 12 }} />
          <span style={{ fontSize: 32, fontWeight: 900, color: "#FFFFFF" }}>Phasor</span>
        </div>

        <div
          style={{
            width: "100%",
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: 18,
          }}
        >
          {ENGINES.map(([name, tag, color, desc], i) => {
            const p = easeOutQuint((t - (0.18 + i * 0.06)) / 0.42);
            return (
              <div
                key={name}
                style={{
                  background: "rgba(255,255,255,0.055)",
                  border: "1px solid rgba(255,255,255,0.12)",
                  borderRadius: 22,
                  padding: "22px 24px",
                  boxShadow: "0 18px 40px rgba(0,0,0,0.45)",
                  opacity: p,
                  transform: `translateY(${(1 - p) * 38}px) scale(${0.92 + 0.08 * p})`,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                  <span style={{ width: 12, height: 12, borderRadius: "50%", background: color, boxShadow: `0 0 12px ${color}` }} />
                  <span style={{ padding: "4px 12px", borderRadius: 999, fontSize: 14, fontWeight: 800, background: `${color}22`, color }}>
                    {tag}
                  </span>
                </div>
                <div style={{ fontSize: 27, fontWeight: 900, color: "#F8FAFC", marginBottom: 4 }}>{name}</div>
                <div style={{ fontSize: 17, color: "#94A3B8", fontWeight: 600 }}>{desc}</div>
              </div>
            );
          })}
        </div>
      </div>

      {flashDecay > 0 && (
        <AbsoluteFill style={{ backgroundColor: "#FFFFFF", opacity: flashDecay, zIndex: 55, pointerEvents: "none" }} />
      )}
    </StudioStage>
  );
};
