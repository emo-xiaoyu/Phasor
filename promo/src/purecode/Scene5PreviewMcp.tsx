import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS, FONT_MONO, FONT_SANS, SPRING_LUXURY, SPRING_SNAPPY } from "../theme";

const MCP_DOMAINS = [
  { name: "任务与看板 CRUD", count: 10, color: "#0EA5E9", detail: "上下文 / 清单 / 交棒 / 状态流转" },
  { name: "内置浏览器自动化", count: 14, color: "#10B981", detail: "ARIA 快照 / 点击 / 截屏 / 查错" },
  { name: "计算机桌面控制", count: 12, color: "#6366F1", detail: "UI Automation / 安全护栏 / 急停" },
  { name: "多 Agent 编排调度", count: 4, color: "#F97316", detail: "内联光球委派 / Worktree 子主题" },
  { name: "技能与交付物", count: 4, color: "#14B8A6", detail: "Artifact 溯源 / Skill 指南" },
  { name: "统一实时联网", count: 2, color: "#3B82F6", detail: "Tavily / Brave / Exa / Bocha" },
  { name: "人机协同 HITL", count: 1, color: "#EC4899", detail: "交互式单选/多选卡片暂停追问" },
];

export const Scene5PreviewMcp: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const headerAnim = spring({ frame, fps, config: SPRING_SNAPPY });
  const leftAnim = spring({ frame: Math.max(0, frame - 8), fps, config: SPRING_LUXURY });
  const previewMorph = interpolate(frame, [38, 72], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  const inspectorTabs = ["Files", "Git", "Process Tree", "Browser", "Terminal"];
  const activeTab = Math.floor(frame / 45) % inspectorTabs.length;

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
              background: "rgba(16,185,129,0.12)",
              border: "1px solid rgba(16,185,129,0.35)",
              color: "#047857",
              fontSize: 16,
              fontWeight: 700,
              fontFamily: FONT_MONO,
              marginBottom: 10,
            }}
          >
            <span>04</span>
            <span>·</span>
            <span>INLINE INTERACTIVE PREVIEW &amp; 47 BUILT-IN MCP TOOLS</span>
          </div>
          <div style={{ fontSize: 50, fontWeight: 800, color: COLORS.ink, letterSpacing: "-0.02em" }}>
            全引擎内联预览 · 47 工具统一 MCP 底座
          </div>
        </div>
      </div>

      {/* Two-Column Split */}
      <div style={{ display: "grid", gridTemplateColumns: "0.96fr 1.04fr", gap: 28, height: 820 }}>
        {/* Left: Inline Preview + 5-in-1 Inspector */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 20,
            opacity: leftAnim,
            transform: `translateY(${interpolate(leftAnim, [0, 1], [28, 0])}px)`,
          }}
        >
          {/* Chat Inline Preview Card */}
          <div
            style={{
              flex: 1,
              background: COLORS.surface,
              borderRadius: 24,
              border: "1px solid #E2E8F0",
              boxShadow: "0 18px 44px rgba(15,23,42,0.07)",
              padding: "24px",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ fontSize: 22, fontWeight: 800, color: COLORS.ink }}>
                聊天流原生内联交互预览
              </div>
              <div style={{ display: "flex", gap: 8, fontFamily: FONT_MONO, fontSize: 13 }}>
                {["html-preview", "Mermaid", "SVG", "Three.js"].map((t) => (
                  <span
                    key={t}
                    style={{
                      padding: "4px 10px",
                      borderRadius: 8,
                      background: "#F1F5F9",
                      color: "#334155",
                      fontWeight: 700,
                    }}
                  >
                    {t}
                  </span>
                ))}
              </div>
            </div>

            {/* Code -> Rendered Interactive UI Morph */}
            <div style={{ position: "relative", height: 390, marginTop: 14 }}>
              {/* Source Code View */}
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  borderRadius: 18,
                  background: "#0F172A",
                  padding: "22px",
                  fontFamily: FONT_MONO,
                  fontSize: 15,
                  color: "#E2E8F0",
                  lineHeight: 1.65,
                  opacity: 1 - previewMorph,
                  transform: `scale(${interpolate(previewMorph, [0, 1], [1, 0.96])})`,
                }}
              >
                <div style={{ color: "#38BDF8" }}>```html-preview</div>
                <div style={{ color: "#94A3B8" }}>&lt;!-- 零外部链接 · 任意引擎原生直出交互卡片 --&gt;</div>
                <div>&lt;div class=&quot;telemetry-card&quot;&gt;</div>
                <div style={{ paddingLeft: 20 }}>&lt;h3&gt;Phasor Live Latency &amp; Token Cost&lt;/h3&gt;</div>
                <div style={{ paddingLeft: 20 }}>&lt;svg viewBox=&quot;0 0 600 180&quot;&gt;...&lt;/svg&gt;</div>
                <div>&lt;/div&gt;</div>
                <div style={{ color: "#38BDF8" }}>```</div>
              </div>

              {/* Rendered Live Interactive Card */}
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  borderRadius: 18,
                  background: "linear-gradient(155deg, #F8FAFC 0%, #EEF2FF 55%, #ECFDF5 100%)",
                  border: "1.5px solid #C7D2FE",
                  padding: "22px 24px",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  opacity: previewMorph,
                  transform: `scale(${interpolate(previewMorph, [0, 1], [0.95, 1])})`,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div>
                    <div style={{ fontSize: 13, fontFamily: FONT_MONO, color: "#4F46E5", fontWeight: 700 }}>
                      INTERACTIVE LIVE PREVIEW · SANDBOXED
                    </div>
                    <div style={{ fontSize: 22, fontWeight: 800, color: COLORS.ink, marginTop: 2 }}>
                      实时吞吐量与费用监控卡片
                    </div>
                  </div>
                  <div
                    style={{
                      padding: "6px 14px",
                      borderRadius: 99,
                      background: "#10B981",
                      color: "#FFFFFF",
                      fontSize: 14,
                      fontWeight: 700,
                      fontFamily: FONT_MONO,
                    }}
                  >
                    ● 60 FPS LIVE
                  </div>
                </div>

                {/* Animated Wave Chart SVG */}
                <svg width="100%" height="180" viewBox="0 0 680 180">
                  <defs>
                    <linearGradient id="chartArea" x1="0%" y1="0%" x2="0%" y2="100%">
                      <stop offset="0%" stopColor="#0EA5E9" stopOpacity="0.38" />
                      <stop offset="100%" stopColor="#0EA5E9" stopOpacity="0.02" />
                    </linearGradient>
                  </defs>
                  <path
                    d={`M 0 150 Q 90 ${105 + Math.sin(frame * 0.1) * 14}, 170 95 T 340 ${70 + Math.cos(frame * 0.09) * 12} T 510 52 T 680 34 L 680 180 L 0 180 Z`}
                    fill="url(#chartArea)"
                  />
                  <path
                    d={`M 0 150 Q 90 ${105 + Math.sin(frame * 0.1) * 14}, 170 95 T 340 ${70 + Math.cos(frame * 0.09) * 12} T 510 52 T 680 34`}
                    fill="none"
                    stroke="#0EA5E9"
                    strokeWidth="4"
                  />
                </svg>

                {/* Live KPI pills */}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12 }}>
                  {[
                    { k: "并发加速比", v: "3.4x", c: "#059669" },
                    { k: "成功率", v: "99.2%", c: "#0284C7" },
                    { k: "估算费用", v: "¥ 0.42", c: "#4F46E5" },
                  ].map((m) => (
                    <div
                      key={m.k}
                      style={{
                        background: "#FFFFFF",
                        borderRadius: 12,
                        padding: "10px 14px",
                        border: "1px solid #E2E8F0",
                      }}
                    >
                      <div style={{ fontSize: 13, color: COLORS.muted }}>{m.k}</div>
                      <div style={{ fontSize: 24, fontWeight: 800, color: m.c, fontFamily: FONT_MONO }}>
                        {m.v}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Bottom 5-in-1 Inspector Bar */}
          <div
            style={{
              background: COLORS.surface,
              borderRadius: 20,
              border: "1px solid #E2E8F0",
              padding: "18px 22px",
              boxShadow: "0 12px 30px rgba(15,23,42,0.06)",
            }}
          >
            <div style={{ fontSize: 14, fontFamily: FONT_MONO, color: COLORS.muted, fontWeight: 700, marginBottom: 12 }}>
              五合一工作台检视器 · INSPECTOR PANEL
            </div>
            <div style={{ display: "flex", gap: 10 }}>
              {inspectorTabs.map((tab, i) => {
                const isAct = i === activeTab;
                return (
                  <div
                    key={tab}
                    style={{
                      flex: 1,
                      textAlign: "center",
                      padding: "10px 8px",
                      borderRadius: 12,
                      background: isAct ? COLORS.ink : "#F8FAFC",
                      color: isAct ? "#FFFFFF" : "#475569",
                      fontFamily: FONT_MONO,
                      fontSize: 15,
                      fontWeight: 700,
                      border: isAct ? "1px solid #0F172A" : "1px solid #E2E8F0",
                    }}
                  >
                    {tab}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: 47 Built-in MCP Tools + 4 Built-in Skills */}
        <div
          style={{
            background: COLORS.surface,
            borderRadius: 24,
            border: "1px solid #E2E8F0",
            boxShadow: "0 20px 48px rgba(15,23,42,0.08)",
            padding: "26px 28px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <div style={{ fontSize: 14, fontFamily: FONT_MONO, color: "#6366F1", fontWeight: 700 }}>
                AUTO-MOUNTED ON EVERY LAUNCH · ZERO CONFIG
              </div>
              <div style={{ fontSize: 28, fontWeight: 800, color: COLORS.ink, marginTop: 4 }}>
                phasor-workbench · 47 个统一内置工具
              </div>
            </div>
            <div
              style={{
                width: 68,
                height: 68,
                borderRadius: 18,
                background: "linear-gradient(135deg, #0EA5E9, #6366F1)",
                color: "#FFFFFF",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 30,
                fontWeight: 900,
                fontFamily: FONT_MONO,
                boxShadow: "0 10px 24px rgba(99,102,241,0.3)",
              }}
            >
              47
            </div>
          </div>

          {/* 7 Domains Grid */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 14, marginTop: 18 }}>
            {MCP_DOMAINS.map((d, idx) => {
              const pop = spring({
                frame: Math.max(0, frame - 18 - idx * 5),
                fps,
                config: SPRING_SNAPPY,
              });
              const isFull = idx === MCP_DOMAINS.length - 1;
              return (
                <div
                  key={d.name}
                  style={{
                    gridColumn: isFull ? "span 2" : "span 1",
                    padding: "16px 18px",
                    borderRadius: 16,
                    background: "#F8FAFC",
                    border: `1.5px solid ${d.color}33`,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    opacity: pop,
                    transform: `translateY(${interpolate(pop, [0, 1], [18, 0])}px)`,
                  }}
                >
                  <div>
                    <div style={{ fontSize: 18, fontWeight: 800, color: COLORS.ink }}>{d.name}</div>
                    <div style={{ fontSize: 14, color: COLORS.muted, marginTop: 4 }}>{d.detail}</div>
                  </div>
                  <div
                    style={{
                      minWidth: 46,
                      height: 46,
                      borderRadius: 12,
                      background: `${d.color}1A`,
                      color: d.color,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontFamily: FONT_MONO,
                      fontSize: 20,
                      fontWeight: 800,
                    }}
                  >
                    {d.count}
                  </div>
                </div>
              );
            })}
          </div>

          {/* 4 Built-in Skills Footer */}
          <div
            style={{
              marginTop: 18,
              padding: "16px 20px",
              borderRadius: 16,
              background: "#0F172A",
              color: "#FFFFFF",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <div style={{ fontSize: 15, fontWeight: 700, color: "#94A3B8" }}>4 大内置 Skills 一键同步</div>
            <div style={{ display: "flex", gap: 10, fontFamily: FONT_MONO, fontSize: 14 }}>
              {["phasor-workbench", "orchestration", "browser", "computer"].map((sk) => (
                <span
                  key={sk}
                  style={{
                    padding: "5px 11px",
                    borderRadius: 8,
                    background: "rgba(56,189,248,0.16)",
                    color: "#7DD3FC",
                    fontWeight: 700,
                  }}
                >
                  {sk}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
