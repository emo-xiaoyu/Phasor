import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS, FONT_MONO, FONT_SANS, SPRING_LUXURY, SPRING_SNAPPY } from "../theme";
import { PhasorOrb } from "./PhasorOrb";

export const Scene3Orchestration: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const headerAnim = spring({ frame, fps, config: SPRING_SNAPPY });

  // DAG Timeline (300 frames = 10s)
  // 0..35: Coordinator (Antigravity) dispatches DAG
  // 28..115: Stage 1 parallel optical fibers -> OMP & CodeBuddy run
  // 110..185: Optical fibers converge -> Stage 2 Claude Code reviews & synthesizes
  // 180..240: Auto-wakeup -> Antigravity final summary + Right Drawer slides in with Diff
  const stage1Fiber = interpolate(frame, [26, 62], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const ompProg = interpolate(frame, [45, 118], [0, 100], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const cbProg = interpolate(frame, [52, 124], [0, 100], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  const stage2Fiber = interpolate(frame, [118, 152], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const claudeProg = interpolate(frame, [140, 205], [0, 100], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  const wakeupFiber = interpolate(frame, [198, 224], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  const drawerSlide = spring({
    frame: Math.max(0, frame - 172),
    fps,
    config: SPRING_LUXURY,
  });

  const activePrimitiveIdx = Math.min(3, Math.floor(frame / 65));
  const primitives = [
    { label: "Parallel 并行", sub: "多路并发提速" },
    { label: "Pipeline 串行", sub: "阶段接力流水线" },
    { label: "Diamond DAG 汇聚", sub: "先并后串自动汇总" },
    { label: "Loop 对抗闭环", sub: "交叉审查迭代收敛" },
  ];

  const packetT1 = (frame % 36) / 36;
  const packetT2 = ((frame + 18) % 36) / 36;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: COLORS.porcelain,
        fontFamily: FONT_SANS,
        overflow: "hidden",
        padding: "48px 64px",
      }}
    >
      {/* Top Header + 4 Orchestration Primitive Pills */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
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
              background: "rgba(14,165,233,0.12)",
              border: "1px solid rgba(14,165,233,0.35)",
              color: "#0369A1",
              fontSize: 16,
              fontWeight: 700,
              fontFamily: FONT_MONO,
              marginBottom: 10,
            }}
          >
            <span>02</span>
            <span>·</span>
            <span>MULTI-AGENT ORCHESTRATION 2.0</span>
          </div>
          <div style={{ fontSize: 50, fontWeight: 800, color: COLORS.ink, letterSpacing: "-0.02em" }}>
            多 Agent 编排 2.0 · 光学汇聚菱形 DAG
          </div>
        </div>

        <div style={{ display: "flex", gap: 12 }}>
          {primitives.map((p, idx) => {
            const isActive = idx === activePrimitiveIdx || idx === 2;
            const highlight = idx === 2 && frame > 40;
            return (
              <div
                key={p.label}
                style={{
                  padding: "10px 18px",
                  borderRadius: 14,
                  background: highlight
                    ? "linear-gradient(135deg, #0F172A, #1E293B)"
                    : COLORS.surface,
                  color: highlight ? "#FFFFFF" : COLORS.ink,
                  border: highlight
                    ? "1.5px solid #38BDF8"
                    : isActive
                    ? "1.5px solid #94A3B8"
                    : "1px solid #E2E8F0",
                  boxShadow: highlight ? "0 10px 26px rgba(14,165,233,0.25)" : "0 4px 12px rgba(15,23,42,0.04)",
                }}
              >
                <div style={{ fontSize: 16, fontWeight: 700, fontFamily: FONT_MONO }}>{p.label}</div>
                <div style={{ fontSize: 13, opacity: 0.72, marginTop: 2 }}>{p.sub}</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Main Workbench Window Mock */}
      <div
        style={{
          flex: 1,
          display: "flex",
          gap: 24,
          position: "relative",
          height: 820,
        }}
      >
        {/* Left/Center DAG Canvas Card */}
        <div
          style={{
            flex: 1,
            background: COLORS.surface,
            borderRadius: 24,
            border: "1px solid #E2E8F0",
            boxShadow: "0 20px 50px rgba(15,23,42,0.08)",
            position: "relative",
            overflow: "hidden",
            display: "flex",
            flexDirection: "column",
          }}
        >
          {/* Window Chrome */}
          <div
            style={{
              height: 54,
              padding: "0 24px",
              borderBottom: "1px solid #F1F5F9",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              background: "#FAFBFD",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ width: 12, height: 12, borderRadius: 99, background: "#FCA5A5" }} />
              <span style={{ width: 12, height: 12, borderRadius: 99, background: "#FCD34D" }} />
              <span style={{ width: 12, height: 12, borderRadius: 99, background: "#6EE7B7" }} />
              <span style={{ marginLeft: 12, fontSize: 16, fontWeight: 700, color: COLORS.ink }}>
                Phasor Chat · 会话内联委派实景
              </span>
            </div>
            <div style={{ display: "flex", gap: 10, fontFamily: FONT_MONO, fontSize: 14 }}>
              <span
                style={{
                  padding: "4px 12px",
                  borderRadius: 99,
                  background: "rgba(16,185,129,0.12)",
                  color: "#047857",
                  fontWeight: 700,
                }}
              >
                ✦ 自主调度 · Diamond DAG
              </span>
              <span
                style={{
                  padding: "4px 12px",
                  borderRadius: 99,
                  background: "#F1F5F9",
                  color: "#475569",
                  fontWeight: 600,
                }}
              >
                phasor_delegate_agents
              </span>
            </div>
          </div>

          {/* Interactive Optical DAG Stage */}
          <div style={{ position: "relative", flex: 1 }}>
            {/* SVG Optical Fiber Curves */}
            <svg
              width="1260"
              height="760"
              viewBox="0 0 1260 760"
              style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
            >
              <defs>
                <linearGradient id="fiberCyan" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#0EA5E9" />
                  <stop offset="100%" stopColor="#6366F1" />
                </linearGradient>
                <linearGradient id="fiberEmerald" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#10B981" />
                  <stop offset="100%" stopColor="#0EA5E9" />
                </linearGradient>
                <linearGradient id="fiberOrange" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#6366F1" />
                  <stop offset="100%" stopColor="#F97316" />
                </linearGradient>
              </defs>

              {/* Stage 1 Fiber: Coordinator -> OMP (top) */}
              <path
                d="M 270 365 C 365 365, 365 190, 465 190"
                fill="none"
                stroke="#E2E8F0"
                strokeWidth="4"
              />
              <path
                d="M 270 365 C 365 365, 365 190, 465 190"
                fill="none"
                stroke="url(#fiberCyan)"
                strokeWidth="4.5"
                strokeDasharray="340"
                strokeDashoffset={340 * (1 - stage1Fiber)}
              />
              {stage1Fiber > 0.6 && ompProg < 100 && (
                <circle
                  cx={interpolate(packetT1, [0, 1], [270, 465])}
                  cy={interpolate(packetT1, [0, 0.5, 1], [365, 278, 190])}
                  r="7"
                  fill="#0EA5E9"
                />
              )}

              {/* Stage 1 Fiber: Coordinator -> CodeBuddy (bottom) */}
              <path
                d="M 270 365 C 365 365, 365 540, 465 540"
                fill="none"
                stroke="#E2E8F0"
                strokeWidth="4"
              />
              <path
                d="M 270 365 C 365 365, 365 540, 465 540"
                fill="none"
                stroke="url(#fiberEmerald)"
                strokeWidth="4.5"
                strokeDasharray="340"
                strokeDashoffset={340 * (1 - stage1Fiber)}
              />
              {stage1Fiber > 0.6 && cbProg < 100 && (
                <circle
                  cx={interpolate(packetT2, [0, 1], [270, 465])}
                  cy={interpolate(packetT2, [0, 0.5, 1], [365, 452, 540])}
                  r="7"
                  fill="#10B981"
                />
              )}

              {/* Stage 2 Converging Fibers: OMP & CodeBuddy -> Claude Code */}
              <path
                d="M 790 190 C 865 190, 865 365, 920 365"
                fill="none"
                stroke="#E2E8F0"
                strokeWidth="4"
              />
              <path
                d="M 790 190 C 865 190, 865 365, 920 365"
                fill="none"
                stroke="url(#fiberOrange)"
                strokeWidth="4.5"
                strokeDasharray="280"
                strokeDashoffset={280 * (1 - stage2Fiber)}
              />

              <path
                d="M 790 540 C 865 540, 865 365, 920 365"
                fill="none"
                stroke="#E2E8F0"
                strokeWidth="4"
              />
              <path
                d="M 790 540 C 865 540, 865 365, 920 365"
                fill="none"
                stroke="url(#fiberOrange)"
                strokeWidth="4.5"
                strokeDasharray="280"
                strokeDashoffset={280 * (1 - stage2Fiber)}
              />

              {/* Auto-wakeup return arc */}
              <path
                d="M 1070 465 C 1070 690, 165 690, 165 485"
                fill="none"
                stroke="#10B981"
                strokeWidth="3.5"
                strokeDasharray="10 8"
                opacity={wakeupFiber}
              />
            </svg>

            {/* Coordinator Node: Antigravity */}
            <div
              style={{
                position: "absolute",
                left: 42,
                top: 245,
                width: 230,
                padding: "20px",
                borderRadius: 22,
                background: "linear-gradient(160deg, #0F172A, #1E293B)",
                color: "#FFFFFF",
                border: "1.5px solid rgba(56,189,248,0.6)",
                boxShadow: "0 18px 40px rgba(14,165,233,0.22)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                textAlign: "center",
              }}
            >
              <PhasorOrb size={72} frame={frame} glow={0.9} variant="dark" />
              <div style={{ marginTop: 12, fontSize: 21, fontWeight: 800 }}>Antigravity</div>
              <div style={{ fontSize: 13, fontFamily: FONT_MONO, color: "#38BDF8", marginTop: 4 }}>
                主会话总控 · agy
              </div>
              <div
                style={{
                  marginTop: 12,
                  padding: "5px 12px",
                  borderRadius: 99,
                  background: wakeupFiber > 0.5 ? "rgba(16,185,129,0.25)" : "rgba(56,189,248,0.18)",
                  color: wakeupFiber > 0.5 ? "#6EE7B7" : "#7DD3FC",
                  fontSize: 13,
                  fontWeight: 700,
                }}
              >
                {wakeupFiber > 0.5 ? "✓ 已自动唤醒并汇总" : "● 派发 2 阶段 DAG"}
              </div>
            </div>

            {/* Stage 1 Node A: OMP */}
            <div
              style={{
                position: "absolute",
                left: 465,
                top: 96,
                width: 325,
                padding: "20px 22px",
                borderRadius: 20,
                background: "#FFFFFF",
                border: ompProg >= 100 ? "2px solid #10B981" : "1.5px solid #6366F1",
                boxShadow: "0 14px 32px rgba(99,102,241,0.12)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 13, fontFamily: FONT_MONO, fontWeight: 700, color: "#6366F1" }}>
                  STAGE 1 · PARALLEL
                </span>
                <span
                  style={{
                    fontSize: 13,
                    fontWeight: 700,
                    color: ompProg >= 100 ? "#059669" : "#6366F1",
                  }}
                >
                  {ompProg >= 100 ? "✓ 完成 1.8s" : `执行中 ${Math.round(ompProg)}%`}
                </span>
              </div>
              <div style={{ fontSize: 24, fontWeight: 800, color: COLORS.ink, marginTop: 8 }}>
                OMP · 后端调度核查
              </div>
              <div style={{ fontSize: 15, color: COLORS.muted, marginTop: 6 }}>
                扫描 `runtime.ts` 与 ACP 队列，定位并发锁竞争点
              </div>
              <div style={{ height: 7, borderRadius: 99, background: "#F1F5F9", marginTop: 14, overflow: "hidden" }}>
                <div
                  style={{
                    width: `${ompProg}%`,
                    height: "100%",
                    background: "linear-gradient(90deg, #6366F1, #10B981)",
                  }}
                />
              </div>
            </div>

            {/* Stage 1 Node B: CodeBuddy */}
            <div
              style={{
                position: "absolute",
                left: 465,
                top: 446,
                width: 325,
                padding: "20px 22px",
                borderRadius: 20,
                background: "#FFFFFF",
                border: cbProg >= 100 ? "2px solid #10B981" : "1.5px solid #14B8A6",
                boxShadow: "0 14px 32px rgba(20,184,166,0.12)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 13, fontFamily: FONT_MONO, fontWeight: 700, color: "#0D9488" }}>
                  STAGE 1 · PARALLEL
                </span>
                <span
                  style={{
                    fontSize: 13,
                    fontWeight: 700,
                    color: cbProg >= 100 ? "#059669" : "#0D9488",
                  }}
                >
                  {cbProg >= 100 ? "✓ 完成 2.1s" : `执行中 ${Math.round(cbProg)}%`}
                </span>
              </div>
              <div style={{ fontSize: 24, fontWeight: 800, color: COLORS.ink, marginTop: 8 }}>
                CodeBuddy · 前端渲染核查
              </div>
              <div style={{ fontSize: 15, color: COLORS.muted, marginTop: 6 }}>
                检查 `DelegationRunCard` 光学曲线与流式重排性能
              </div>
              <div style={{ height: 7, borderRadius: 99, background: "#F1F5F9", marginTop: 14, overflow: "hidden" }}>
                <div
                  style={{
                    width: `${cbProg}%`,
                    height: "100%",
                    background: "linear-gradient(90deg, #14B8A6, #10B981)",
                  }}
                />
              </div>
            </div>

            {/* Stage 2 Converged Node: Claude Code */}
            <div
              style={{
                position: "absolute",
                left: 920,
                top: 265,
                width: 300,
                padding: "22px",
                borderRadius: 20,
                background: "#FFFFFF",
                border: claudeProg >= 100 ? "2px solid #10B981" : "1.5px solid #F97316",
                boxShadow: "0 16px 36px rgba(249,115,22,0.14)",
                opacity: interpolate(stage2Fiber, [0, 0.4], [0.45, 1], { extrapolateRight: "clamp" }),
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 13, fontFamily: FONT_MONO, fontWeight: 700, color: "#EA580C" }}>
                  STAGE 2 · CONVERGE
                </span>
                <span style={{ fontSize: 13, fontWeight: 700, color: claudeProg >= 100 ? "#059669" : "#EA580C" }}>
                  {claudeProg >= 100 ? "✓ 汇聚完成" : claudeProg > 0 ? `提炼中 ${Math.round(claudeProg)}%` : "等待上游"}
                </span>
              </div>
              <div style={{ fontSize: 24, fontWeight: 800, color: COLORS.ink, marginTop: 8 }}>
                Claude Code
              </div>
              <div style={{ fontSize: 15, color: COLORS.muted, marginTop: 6 }}>
                融合阶段 1 结论，输出架构修复补丁与风险清单
              </div>
              <div style={{ height: 7, borderRadius: 99, background: "#F1F5F9", marginTop: 14, overflow: "hidden" }}>
                <div
                  style={{
                    width: `${claudeProg}%`,
                    height: "100%",
                    background: "linear-gradient(90deg, #F97316, #10B981)",
                  }}
                />
              </div>
            </div>

            {/* Bottom Auto-wakeup Banner */}
            {wakeupFiber > 0.2 && (
              <div
                style={{
                  position: "absolute",
                  left: 340,
                  bottom: 24,
                  padding: "10px 22px",
                  borderRadius: 999,
                  background: "rgba(16,185,129,0.12)",
                  border: "1px solid rgba(16,185,129,0.4)",
                  color: "#047857",
                  fontSize: 16,
                  fontWeight: 700,
                  opacity: wakeupFiber,
                }}
              >
                ⚡ 全部阶段完成 · 自动唤醒主控 Antigravity 输出最终交付结论
              </div>
            )}
          </div>
        </div>

        {/* Right Detail Drawer (Slides in cleanly) */}
        <div
          style={{
            width: 500,
            background: COLORS.surface,
            borderRadius: 24,
            border: "1px solid #E2E8F0",
            boxShadow: "0 20px 50px rgba(15,23,42,0.1)",
            padding: "24px",
            display: "flex",
            flexDirection: "column",
            gap: 16,
            opacity: drawerSlide,
            transform: `translateX(${interpolate(drawerSlide, [0, 1], [120, 0])}px)`,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ fontSize: 20, fontWeight: 800, color: COLORS.ink }}>
              详情抽屉 · 可实时追问与审查
            </div>
            <span
              style={{
                padding: "4px 10px",
                borderRadius: 8,
                background: "rgba(16,185,129,0.14)",
                color: "#059669",
                fontFamily: FONT_MONO,
                fontSize: 13,
                fontWeight: 700,
              }}
            >
              +142 -28
            </span>
          </div>

          {/* Thinking Trace */}
          <div
            style={{
              padding: "14px 16px",
              borderRadius: 14,
              background: "#F8FAFC",
              border: "1px solid #E2E8F0",
            }}
          >
            <div style={{ fontSize: 13, fontWeight: 700, color: "#6366F1", fontFamily: FONT_MONO }}>
              ✦ THINKING STREAM · 1.4s
            </div>
            <div style={{ fontSize: 14, color: "#475569", marginTop: 6, lineHeight: 1.5 }}>
              已对比 OMP 后端队列与 CodeBuddy 渲染帧率，确认通过批量合并事件节流可将重排降低 64%。
            </div>
          </div>

          {/* Inline Diff Preview */}
          <div
            style={{
              flex: 1,
              borderRadius: 16,
              background: "#0F172A",
              padding: "16px",
              fontFamily: FONT_MONO,
              fontSize: 14,
              lineHeight: 1.7,
              color: "#CBD5E1",
              overflow: "hidden",
            }}
          >
            <div style={{ color: "#94A3B8", marginBottom: 10, borderBottom: "1px solid #1E293B", paddingBottom: 8 }}>
              apps/daemon/src/services/runtime.ts #L418
            </div>
            <div style={{ color: "#FCA5A5", background: "rgba(239,68,68,0.15)", padding: "2px 6px", borderRadius: 4 }}>
              - await dispatchSequential(stage.nodes);
            </div>
            <div style={{ color: "#6EE7B7", background: "rgba(16,185,129,0.18)", padding: "2px 6px", borderRadius: 4, marginTop: 4 }}>
              + const results = await Promise.all(
            </div>
            <div style={{ color: "#6EE7B7", background: "rgba(16,185,129,0.18)", padding: "2px 6px", borderRadius: 4 }}>
              +   stage.nodes.map((n) =&gt; runAcpNode(n))
            </div>
            <div style={{ color: "#6EE7B7", background: "rgba(16,185,129,0.18)", padding: "2px 6px", borderRadius: 4 }}>
              + );
            </div>
            <div style={{ color: "#6EE7B7", background: "rgba(16,185,129,0.18)", padding: "2px 6px", borderRadius: 4 }}>
              + emitConvergeEvent(dagId, results);
            </div>
            <div style={{ color: "#38BDF8", marginTop: 12 }}>
              ✓ pnpm typecheck &amp;&amp; vitest passed (48/48)
            </div>
          </div>

          {/* Follow-up Input Mock */}
          <div
            style={{
              padding: "12px 16px",
              borderRadius: 14,
              background: "#F1F5F9",
              border: "1px solid #CBD5E1",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              fontSize: 15,
              color: "#64748B",
            }}
          >
            <span>在抽屉中直接向 Claude Code 追问...</span>
            <span
              style={{
                padding: "4px 12px",
                borderRadius: 8,
                background: COLORS.ink,
                color: "#FFFFFF",
                fontWeight: 700,
                fontSize: 13,
              }}
            >
              发送 ↵
            </span>
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
