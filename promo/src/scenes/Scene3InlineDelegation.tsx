import React from "react";
import { Img, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { Card3D } from "../components/Card3D";
import { GlowCursor, StudioStage } from "../components/StudioStage";
import { COLORS, FONT_MONO, SPRING_SNAPPY, clamp, easeInOutCubic, easeOutQuint } from "../theme";

export const Scene3InlineDelegation: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps; // 0 .. 13.4s (402f)

  // Timeline choreography:
  // 0.0 - 2.0s: AGY main prompt + optical orb dispatches
  // 2.0 - 6.8s: Dual engines Claude Code & CodeBuddy RUNNING with animated SVG laser beams; CodeBuddy completes at 5.2s
  // 6.8 - 11.2s: Cursor clicks "详情 >", right Delegation Drawer slides open streaming live Claude thinking steps!
  // 11.2 - 13.4s: Claude also completes (green!), AGY coordinator outputs final synthesized summary!
  const orbSp = spring({ frame: frame - 18, fps, config: SPRING_SNAPPY });
  const cbDone = t >= 5.2;
  const claudeDone = t >= 10.6;
  const drawerP = easeInOutCubic((t - 6.9) / 0.55) * (1 - easeInOutCubic((t - 11.2) / 0.45));

  const dashOffset = -(frame * 3.8);
  const claudeSec = Math.min(28, Math.max(1, Math.floor((t - 1.2) * 3.1)));
  const cbSec = cbDone ? 16 : Math.max(1, Math.floor((t - 1.2) * 3.8));

  // Cursor glides to "详情 >" and clicks at 6.6s
  const curP = easeInOutCubic((t - 5.9) / 0.65);
  const curX = 320 + curP * 540;
  const curY = 740 - curP * 240;
  const clickP = clamp((t - 6.6) / 0.4);

  const thinkingLines = [
    "读取 AGENTS.md 与 docs/ACP_STANDARD.md...",
    "分析 Layer 1 传输层 (acp.ts / jsonrpc / sse)",
    "校验 Tier A 原生 ACP 与 Tier B 混合桥接策略",
    "生成一句话精炼架构结论 ✓",
  ];
  const visibleThink = Math.min(thinkingLines.length, Math.max(0, Math.floor((t - 7.1) * 1.35) + 1));

  const sub =
    t < 4.0 ? (
      <>
        王炸一：<span style={{ color: COLORS.emeraldGlow }}>Antigravity 主控</span>
        <br />
        一键内联委派多引擎并行！
      </>
    ) : t < 7.0 ? (
      <>
        光学连线实时驱动 <span style={{ color: COLORS.emeraldGlow }}>并发执行</span>
      </>
    ) : (
      <>
        点开抽屉直击 <span style={{ color: COLORS.emeraldGlow }}>全量思考流</span>
        <br />
        完成后绿光回传自动汇总！
      </>
    );

  return (
    <StudioStage
      eyebrow={t < 7.0 ? "01 · INLINE ORCHESTRATION" : "01 · LIVE THINKING & MERGE"}
      headlineTop={t < 7.0 ? "AGY 主控" : "抽屉直击思考流"}
      headlineAccent={t < 7.0 ? "内联光球并发执行" : "完成绿光自动汇总"}
      subtitle={sub}
    >
      <Card3D durationFrames={402} enterDir={1} background="#F5F6F8">
        {/* Top Phasor App Bar */}
        <div
          style={{
            height: 76,
            background: "#FFFFFF",
            borderBottom: "1px solid #E2E8F0",
            padding: "0 26px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <Img src={staticFile("icon.png")} style={{ width: 34, height: 34, borderRadius: 9 }} />
            <span style={{ fontSize: 22, fontWeight: 800, color: "#0F172A" }}>AGY 多引擎并行委派</span>
            <span style={{ padding: "4px 12px", borderRadius: 999, background: "#EEF2FF", color: "#4F46E5", fontSize: 15, fontWeight: 700, fontFamily: FONT_MONO }}>
              task/agy-a2b554
            </span>
          </div>
          {/* Dynamic Island Running Pill */}
          <div
            style={{
              padding: "8px 18px",
              borderRadius: 999,
              background: "#0F172A",
              color: "#FFFFFF",
              fontSize: 16,
              fontWeight: 700,
              display: "flex",
              alignItems: "center",
              gap: 9,
              boxShadow: "0 10px 24px rgba(15,23,42,0.22)",
            }}
          >
            <span
              style={{
                width: 9,
                height: 9,
                borderRadius: "50%",
                background: claudeDone ? "#34D399" : "#38BDF8",
                boxShadow: `0 0 12px ${claudeDone ? "#34D399" : "#38BDF8"}`,
              }}
            />
            <span>{claudeDone ? "2 个 Agent 已完成" : cbDone ? "1 运行中 · 1 已完成" : "2 个 Agent 并发中"}</span>
          </div>
        </div>

        {/* Main Workspace Area (Shifts slightly left when drawer opens!) */}
        <div style={{ position: "relative", width: "100%", height: 1014, overflow: "hidden" }}>
          <div
            style={{
              position: "absolute",
              inset: 0,
              padding: "28px 34px",
              transform: `translateX(${-drawerP * 195}px)`,
            }}
          >
            {/* User Prompt Bubble */}
            <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 24 }}>
              <div
                style={{
                  maxWidth: 760,
                  background: "#FFFFFF",
                  border: "1px solid #E2E8F0",
                  borderRadius: 20,
                  padding: "16px 22px",
                  fontSize: 19,
                  lineHeight: 1.55,
                  color: "#1E293B",
                  boxShadow: "0 6px 20px rgba(15,23,42,0.04)",
                }}
              >
                <span style={{ color: "#EA580C", fontWeight: 800 }}>@claude</span>{" "}
                <span style={{ color: "#4F46E5", fontWeight: 800 }}>@codebuddy</span>{" "}
                并行执行：分别总结 Phasor 统一 ACP 架构与 47 个内置 MCP 工具。
              </div>
            </div>

            {/* AGY Coordinator Header */}
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 20 }}>
              <span style={{ width: 28, height: 28, borderRadius: 8, background: "linear-gradient(135deg,#0EA5E9,#10B981)", color: "#fff", display: "inline-flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: 15 }}>
                A
              </span>
              <span style={{ fontSize: 20, fontWeight: 800, color: "#0F172A" }}>Antigravity (agy)</span>
              <span style={{ fontSize: 16, color: "#64748B", fontWeight: 600 }}>Gemini 4 Neon</span>
              <span style={{ padding: "3px 12px", borderRadius: 999, background: "#ECFDF5", color: "#059669", fontSize: 15, fontWeight: 700 }}>
                2 个智能体 · 并行调度
              </span>
            </div>

            {/* Optical Delegation Orb + SVG Laser Beams + 2 Engine Cards */}
            <div
              style={{
                position: "relative",
                display: "flex",
                alignItems: "center",
                gap: 24,
                opacity: clamp((frame - 16) / 10),
                transform: `scale(${0.92 + 0.08 * orbSp})`,
              }}
            >
              {/* Left Glowing Mobius Orb */}
              <div style={{ width: 132, display: "flex", flexDirection: "column", alignItems: "center", flexShrink: 0 }}>
                <div
                  style={{
                    width: 96,
                    height: 96,
                    borderRadius: "50%",
                    background: "#FFFFFF",
                    border: `3px solid ${claudeDone ? "#10B981" : "#38BDF8"}`,
                    boxShadow: `0 0 36px ${claudeDone ? "rgba(16,185,129,0.45)" : "rgba(56,189,248,0.48)"}`,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Img src={staticFile("icon.png")} style={{ width: 68, height: 68, borderRadius: 18 }} />
                </div>
                <div style={{ marginTop: 10, fontSize: 17, fontWeight: 800, color: "#0F172A" }}>主会话</div>
                <div style={{ fontSize: 14, color: "#64748B", fontWeight: 600 }}>AGY 派发</div>
              </div>

              {/* Animated Optical SVG Laser Connectors */}
              <svg width="84" height="390" viewBox="0 0 84 390" style={{ flexShrink: 0, overflow: "visible" }}>
                {/* Top Branch -> Claude Code */}
                <path
                  d="M 0 195 C 40 195, 36 95, 84 95"
                  fill="none"
                  stroke={claudeDone ? "#10B981" : "#38BDF8"}
                  strokeWidth="3.5"
                  strokeOpacity="0.3"
                />
                <path
                  d="M 0 195 C 40 195, 36 95, 84 95"
                  fill="none"
                  stroke={claudeDone ? "#10B981" : "#0EA5E9"}
                  strokeWidth="4"
                  strokeDasharray="16 14"
                  strokeDashoffset={claudeDone ? 0 : dashOffset}
                />
                {/* Bottom Branch -> CodeBuddy */}
                <path
                  d="M 0 195 C 40 195, 36 295, 84 295"
                  fill="none"
                  stroke={cbDone ? "#10B981" : "#38BDF8"}
                  strokeWidth="3.5"
                  strokeOpacity="0.3"
                />
                <path
                  d="M 0 195 C 40 195, 36 295, 84 295"
                  fill="none"
                  stroke={cbDone ? "#10B981" : "#0EA5E9"}
                  strokeWidth="4"
                  strokeDasharray="16 14"
                  strokeDashoffset={cbDone ? 0 : dashOffset}
                />
              </svg>

              {/* Right 2 Delegated Agent Cards */}
              <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 22 }}>
                {/* Card 1: Claude Code */}
                <div
                  style={{
                    background: "#FFFFFF",
                    borderRadius: 20,
                    padding: "20px 24px",
                    border: `2px solid ${claudeDone ? "#10B981" : "#38BDF8"}`,
                    boxShadow: claudeDone
                      ? "0 14px 32px rgba(16,185,129,0.12)"
                      : "0 14px 32px rgba(14,165,233,0.14)",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <span style={{ width: 14, height: 14, borderRadius: "50%", background: "#F97316" }} />
                      <span style={{ fontSize: 22, fontWeight: 800, color: "#0F172A" }}>Claude Code</span>
                      <span style={{ fontSize: 15, color: "#64748B", fontFamily: FONT_MONO }}>glm-5.4</span>
                    </div>
                    <span
                      style={{
                        padding: "5px 14px",
                        borderRadius: 999,
                        fontSize: 16,
                        fontWeight: 800,
                        background: claudeDone ? "#ECFDF5" : "#E0F2FE",
                        color: claudeDone ? "#059669" : "#0284C7",
                      }}
                    >
                      {claudeDone ? "✓ 已完成" : "◌ 执行中"}
                    </span>
                  </div>
                  <div style={{ fontSize: 17, color: "#334155", lineHeight: 1.5, marginBottom: 12 }}>
                    {claudeDone
                      ? "✓ Phasor 通过统一 ACP 执行平面与混合桥接，将 10+ 引擎对话/工具/审批归一为标准事件流。"
                      : "正在深度分析 AGENTS.md 与 packages/adapters 传输层架构..."}
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 15, color: "#64748B", fontWeight: 600 }}>
                    <span>{claudeSec} 秒 · {claudeDone ? "6 步" : "3 步"}</span>
                    <span style={{ color: "#EA580C", fontWeight: 800 }}>详情 &gt;</span>
                  </div>
                </div>

                {/* Card 2: CodeBuddy */}
                <div
                  style={{
                    background: "#FFFFFF",
                    borderRadius: 20,
                    padding: "20px 24px",
                    border: `2px solid ${cbDone ? "#10B981" : "#38BDF8"}`,
                    boxShadow: cbDone
                      ? "0 14px 32px rgba(16,185,129,0.12)"
                      : "0 14px 32px rgba(14,165,233,0.14)",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <span style={{ width: 14, height: 14, borderRadius: "50%", background: "#6366F1" }} />
                      <span style={{ fontSize: 22, fontWeight: 800, color: "#0F172A" }}>CodeBuddy</span>
                      <span style={{ fontSize: 15, color: "#64748B", fontFamily: FONT_MONO }}>Hy4 flash</span>
                    </div>
                    <span
                      style={{
                        padding: "5px 14px",
                        borderRadius: 999,
                        fontSize: 16,
                        fontWeight: 800,
                        background: cbDone ? "#ECFDF5" : "#E0F2FE",
                        color: cbDone ? "#059669" : "#0284C7",
                      }}
                    >
                      {cbDone ? "✓ 已完成" : "◌ 执行中"}
                    </span>
                  </div>
                  <div style={{ fontSize: 17, color: "#334155", lineHeight: 1.5, marginBottom: 12 }}>
                    {cbDone
                      ? "✓ 统一挂载 phasor-workbench（47 个 MCP 工具），覆盖看板、编排、内置浏览器与桌面操控。"
                      : "正在扫描 apps/daemon/src/services/mcp-server.ts 工具注册表..."}
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 15, color: "#64748B", fontWeight: 600 }}>
                    <span>{cbSec} 秒 · {cbDone ? "4 步" : "2 步"}</span>
                    <span style={{ color: "#EA580C", fontWeight: 800 }}>详情 &gt;</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Coordinator Auto-Summary Card (Appears when both complete!) */}
            {claudeDone && (
              <div
                style={{
                  marginTop: 26,
                  background: "#ECFDF5",
                  border: "1.5px solid #34D399",
                  borderRadius: 20,
                  padding: "20px 24px",
                  opacity: easeOutQuint((t - 10.6) / 0.5),
                  transform: `translateY(${(1 - easeOutQuint((t - 10.6) / 0.5)) * 22}px)`,
                }}
              >
                <div style={{ fontSize: 18, fontWeight: 900, color: "#059669", marginBottom: 8 }}>
                  ✦ 收到全部委派结果 · AGY 总控已自动汇总
                </div>
                <div style={{ fontSize: 18, color: "#0F172A", lineHeight: 1.55 }}>
                  1）执行层以统一 ACP 协议驱动 10+ 引擎；2）能力层零侵入挂载 47 个内置 MCP 工具，实现端到端协作交付。
                </div>
              </div>
            )}
          </div>

          {/* Right Sliding Delegation Detail Drawer */}
          {drawerP > 0.01 && (
            <div
              style={{
                position: "absolute",
                top: 0,
                right: 0,
                bottom: 0,
                width: 470,
                background: "#FFFFFF",
                borderLeft: "1px solid #E2E8F0",
                boxShadow: "-24px 0 60px rgba(15,23,42,0.14)",
                padding: "26px 26px",
                transform: `translateX(${(1 - drawerP) * 480}px)`,
                zIndex: 30,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20, paddingBottom: 16, borderBottom: "1px solid #F1F5F9" }}>
                <div>
                  <div style={{ fontSize: 22, fontWeight: 900, color: "#0F172A" }}>Claude Code · 思考抽屉</div>
                  <div style={{ fontSize: 15, color: "#64748B", marginTop: 4 }}>实时穿透内部思考与工具调用</div>
                </div>
                <span style={{ padding: "4px 12px", borderRadius: 999, background: "#E0F2FE", color: "#0284C7", fontSize: 14, fontWeight: 800 }}>
                  LIVE
                </span>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                {thinkingLines.slice(0, visibleThink).map((line, idx) => (
                  <div
                    key={line}
                    style={{
                      padding: "14px 16px",
                      borderRadius: 14,
                      background: idx === visibleThink - 1 ? "#F0FDF4" : "#F8FAFC",
                      border: `1px solid ${idx === visibleThink - 1 ? "#86EFAC" : "#E2E8F0"}`,
                      fontSize: 17,
                      color: "#1E293B",
                      fontWeight: 600,
                      lineHeight: 1.45,
                    }}
                  >
                    <span style={{ color: "#10B981", marginRight: 8 }}>●</span>
                    {line}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Animated Cursor Clicking '详情 >' */}
          {t >= 5.8 && t <= 7.4 && <GlowCursor x={curX} y={curY} clickProgress={clickP} />}
        </div>
      </Card3D>
    </StudioStage>
  );
};
