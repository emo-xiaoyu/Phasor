import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS, FONT_MONO, FONT_SANS, SPRING_SNAPPY } from "../theme";
import { AnamorphicFlare, beatPulse, CameraRig, ChromaticText, FlashOverlay, impactShake } from "./CameraFX";

const MCP_NODES = [
  { label: "浏览器自动化", count: "14", angle: -90, color: "#10B981" },
  { label: "桌面 UI 控制", count: "12", angle: -38, color: "#6366F1" },
  { label: "任务看板 CRUD", count: "10", angle: 14, color: "#0EA5E9" },
  { label: "多 Agent 编排", count: "4", angle: 66, color: "#F97316" },
  { label: "技能与交付物", count: "4", angle: 118, color: "#14B8A6" },
  { label: "统一实时联网", count: "2", angle: 170, color: "#3B82F6" },
  { label: "人机协同 HITL", count: "1", angle: 222, color: "#EC4899" },
];

/**
 * SHOT 6 (31.5s - 37.0s, 165 frames):
 * High-Energy 3-Hit Beat-Drop Montage (every 55 frames):
 *   Hit 1 (f0..55)  : 3D Mid-Air Card Flip — html-preview code flips into 60FPS interactive chart!
 *   Hit 2 (f55..110): Radial 3D Burst — "47 MCP TOOLS" orbital constellation!
 *   Hit 3 (f110..165): Kinetic Slam — 5-in-1 Workbench (FILES · GIT · PROCESS TREE · BROWSER · TERMINAL) -> Flash!
 */
export const Shot6MontageDrop: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const phase = frame < 55 ? 0 : frame < 110 ? 1 : 2;
  const hitFrames = [0, 55, 110];
  const localF = frame - hitFrames[phase];
  const shake = impactShake(frame, hitFrames[phase], 18, 10);
  const pulse = beatPulse(frame, 128, fps);

  const hitFlash = interpolate(localF, [0, 8], [0.85, 0], { extrapolateRight: "clamp" });
  const endFlash = interpolate(frame, [152, 165], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  // Phase 0: 3D Card Flip (0 -> 180deg)
  const flipDeg = interpolate(localF, [14, 34], [0, 180], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const showFront = flipDeg < 90;

  // Phase 1: Radial Explosion spring
  const burst = spring({ frame: Math.max(0, localF), fps, config: SPRING_SNAPPY });

  // Phase 2: 5-in-1 rapid slam
  const tabs = ["FILES", "GIT DIFF", "PROCESS TREE", "BROWSER", "TERMINAL"];

  return (
    <AbsoluteFill
      style={{
        background:
          phase === 0
            ? "radial-gradient(circle at 50% 50%, #172554 0%, #050811 72%)"
            : phase === 1
            ? "radial-gradient(circle at 50% 50%, #064E3B 0%, #050811 72%)"
            : "radial-gradient(circle at 50% 50%, #312E81 0%, #050811 72%)",
        fontFamily: FONT_SANS,
        overflow: "hidden",
      }}
    >
      <CameraRig
        scale={1.0 + pulse * 0.04 + interpolate(localF, [0, 55], [0.1, 0], { extrapolateRight: "clamp" })}
        x={shake.x}
        y={shake.y}
        rotateZ={shake.rot}
        rotateY={phase === 0 ? interpolate(localF, [0, 55], [-10, 10]) : 0}
      >
        {/* HIT 1: 3D Mid-Air Flip HTML-Preview */}
        {phase === 0 && (
          <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
            <div style={{ textAlign: "center", marginBottom: 30 }}>
              <ChromaticText
                text="聊天流原生内联交互预览"
                fontSize={64}
                offset={interpolate(localF, [0, 8], [12, 0], { extrapolateRight: "clamp" })}
                color="#FFFFFF"
              />
              <div style={{ fontFamily: FONT_MONO, fontSize: 22, color: "#7DD3FC", marginTop: 8 }}>
                HTML-PREVIEW · MERMAID · SVG · THREE.JS · 零外部链接
              </div>
            </div>

            <div
              style={{
                width: 980,
                height: 520,
                borderRadius: 28,
                transform: `perspective(1400px) rotateY(${showFront ? flipDeg : flipDeg - 180}deg)`,
                background: showFront
                  ? "#0F172A"
                  : "linear-gradient(145deg, #FFFFFF 0%, #EEF2FF 55%, #ECFDF5 100%)",
                border: showFront ? "2px solid #38BDF8" : "3px solid #34D399",
                boxShadow: "0 36px 90px rgba(0,0,0,0.6)",
                padding: "36px 44px",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
              }}
            >
              {showFront ? (
                <div style={{ fontFamily: FONT_MONO, fontSize: 24, lineHeight: 1.85, color: "#E2E8F0" }}>
                  <div style={{ color: "#38BDF8" }}>```html-preview</div>
                  <div style={{ color: "#94A3B8" }}>&lt;!-- 任意引擎直接输出可交互组件 --&gt;</div>
                  <div>&lt;LiveTelemetryChart fps=&#123;60&#125; /&gt;</div>
                  <div>&lt;InteractiveMetricStrip speedup=&quot;3.4x&quot; /&gt;</div>
                  <div style={{ color: "#38BDF8" }}>```</div>
                </div>
              ) : (
                <>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div style={{ fontSize: 32, fontWeight: 900, color: COLORS.ink }}>
                      实时吞吐与费用可视化卡片
                    </div>
                    <span
                      style={{
                        padding: "8px 18px",
                        borderRadius: 99,
                        background: "#10B981",
                        color: "#FFFFFF",
                        fontFamily: FONT_MONO,
                        fontSize: 18,
                        fontWeight: 800,
                      }}
                    >
                      ● 60 FPS SANDBOX
                    </span>
                  </div>
                  <svg width="100%" height="230" viewBox="0 0 880 230">
                    <path
                      d="M 0 190 Q 150 130, 300 110 T 600 60 T 880 28 L 880 230 L 0 230 Z"
                      fill="rgba(14,165,233,0.22)"
                    />
                    <path
                      d="M 0 190 Q 150 130, 300 110 T 600 60 T 880 28"
                      fill="none"
                      stroke="#0EA5E9"
                      strokeWidth="6"
                    />
                  </svg>
                  <div style={{ display: "flex", gap: 20 }}>
                    {[
                      ["并发提速", "3.4x", "#059669"],
                      ["成功率", "99.2%", "#0284C7"],
                      ["估算费用", "¥ 0.42", "#4F46E5"],
                    ].map(([k, v, c]) => (
                      <div
                        key={k}
                        style={{
                          flex: 1,
                          background: "#FFFFFF",
                          borderRadius: 16,
                          padding: "14px 20px",
                          border: "1px solid #E2E8F0",
                        }}
                      >
                        <div style={{ fontSize: 15, color: COLORS.muted }}>{k}</div>
                        <div style={{ fontSize: 34, fontWeight: 900, color: c, fontFamily: FONT_MONO }}>{v}</div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </AbsoluteFill>
        )}

        {/* HIT 2: Radial 3D Burst — 47 MCP TOOLS */}
        {phase === 1 && (
          <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
            {/* Connecting Radial Lasers */}
            <svg width="1920" height="1080" style={{ position: "absolute", inset: 0 }}>
              {MCP_NODES.map((n) => {
                const rad = (n.angle * Math.PI) / 180;
                const r = 390 * burst;
                const x2 = 960 + Math.cos(rad) * r;
                const y2 = 540 + Math.sin(rad) * r * 0.72;
                return (
                  <line
                    key={n.label}
                    x1="960"
                    y1="540"
                    x2={x2}
                    y2={y2}
                    stroke={n.color}
                    strokeWidth="3.5"
                    strokeOpacity="0.65"
                  />
                );
              })}
            </svg>

            {/* Center 47 Core */}
            <div
              style={{
                width: 310,
                height: 310,
                borderRadius: "50%",
                background: "linear-gradient(145deg, #0EA5E9, #10B981, #6366F1)",
                boxShadow: "0 0 90px rgba(16,185,129,0.65)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                color: "#FFFFFF",
                transform: `scale(${interpolate(burst, [0, 1], [0.4, 1])})`,
                zIndex: 10,
              }}
            >
              <div style={{ fontSize: 112, fontWeight: 900, fontFamily: FONT_MONO, lineHeight: 0.95 }}>47</div>
              <div style={{ fontSize: 22, fontWeight: 800, fontFamily: FONT_MONO, marginTop: 8 }}>
                MCP TOOLS
              </div>
              <div style={{ fontSize: 15, opacity: 0.9, marginTop: 2 }}>phasor-workbench 自动挂载</div>
            </div>

            {/* 7 Orbital Domain Pills */}
            {MCP_NODES.map((n) => {
              const rad = (n.angle * Math.PI) / 180;
              const r = 450 * burst;
              const x = Math.cos(rad) * r;
              const y = Math.sin(rad) * r * 0.72;
              return (
                <div
                  key={n.label}
                  style={{
                    position: "absolute",
                    left: 960 + x - 140,
                    top: 540 + y - 40,
                    width: 280,
                    padding: "16px 22px",
                    borderRadius: 18,
                    background: "rgba(15, 23, 42, 0.92)",
                    border: `2px solid ${n.color}`,
                    boxShadow: `0 16px 40px ${n.color}33`,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    color: "#FFFFFF",
                    opacity: burst,
                  }}
                >
                  <span style={{ fontSize: 21, fontWeight: 800 }}>{n.label}</span>
                  <span
                    style={{
                      fontFamily: FONT_MONO,
                      fontSize: 24,
                      fontWeight: 900,
                      color: n.color,
                    }}
                  >
                    {n.count}
                  </span>
                </div>
              );
            })}
          </AbsoluteFill>
        )}

        {/* HIT 3: Kinetic 5-in-1 Workbench Slam */}
        {phase === 2 && (
          <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
            <div style={{ fontFamily: FONT_MONO, fontSize: 24, color: "#A5B4FC", letterSpacing: "0.24em", marginBottom: 18 }}>
              FIVE-IN-ONE INTEGRATED INSPECTOR
            </div>
            <ChromaticText
              text="五合一工作台 · 一屏闭环交付"
              fontSize={72}
              offset={interpolate(localF, [0, 8], [14, 0], { extrapolateRight: "clamp" })}
              color="#FFFFFF"
            />
            <div style={{ display: "flex", gap: 22, marginTop: 48 }}>
              {tabs.map((t, i) => {
                const tp = spring({
                  frame: Math.max(0, localF - i * 4),
                  fps,
                  config: { damping: 12, stiffness: 260, mass: 0.6 },
                });
                return (
                  <div
                    key={t}
                    style={{
                      padding: "26px 34px",
                      borderRadius: 20,
                      background: "rgba(15,23,42,0.88)",
                      border: "2px solid #38BDF8",
                      boxShadow: "0 20px 50px rgba(56,189,248,0.28)",
                      fontFamily: FONT_MONO,
                      fontSize: 26,
                      fontWeight: 900,
                      color: "#FFFFFF",
                      opacity: tp,
                      transform: `translateY(${interpolate(tp, [0, 1], [60, 0])}px) scale(${interpolate(
                        tp,
                        [0, 1],
                        [1.3, 1]
                      )})`,
                    }}
                  >
                    {t}
                  </div>
                );
              })}
            </div>
          </AbsoluteFill>
        )}
      </CameraRig>

      <AnamorphicFlare y={540} opacity={hitFlash * 0.9} />
      <FlashOverlay opacity={Math.max(hitFlash * 0.65, endFlash)} />
    </AbsoluteFill>
  );
};
