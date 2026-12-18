import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { Card3D } from "../components/Card3D";
import { GlowCursor, StudioStage } from "../components/StudioStage";
import { COLORS, FONT_MONO, clamp, easeOutQuint } from "../theme";

export const Scene6PreviewBrowserFiles: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps; // 0 .. 9.5s (285f)

  // 0.0 - 6.1s: Dual 3D Cards (Interactive Preview + Built-in Browser E2E)
  // 6.1 - 9.5s: Standalone Files Panel ONLY (character-by-character 'Phasor' emerald highlight)
  const isFiles = t >= 6.1;

  // Preview card theme flips to dark glow at 2.6s when cursor clicks "深色光效"
  const darkPreview = t >= 2.6;
  const clickPrev = clamp((t - 2.45) / 0.35);

  // Built-in browser log lines stream live
  const logs = [
    "[phasor_browser_navigate] -> http://127.0.0.1:5299 (14ms)",
    "[phasor_browser_snapshot] -> 142 ARIA nodes indexed",
    '[phasor_browser_click]    -> "运行自动化回归测试" ✓',
    "[phasor_browser_console]  -> 0 errors · 18/18 Passed ✓",
  ];
  const visLogs = Math.min(logs.length, Math.max(1, Math.floor(t * 0.9) + 1));

  // Standalone Files typing "Phasor"
  const tf = Math.max(0, t - 6.1);
  const query = "Phasor".slice(0, Math.min(6, Math.floor(tf * 4.5)));
  const matched = query.length >= 4;

  const pinDual = easeOutQuint(t / 0.48);
  const poutDual = clamp((t - 5.85) / 0.25);

  if (isFiles) {
    return (
      <StudioStage
        eyebrow="05 · STANDALONE FILES"
        headlineTop="独立文件面板"
        headlineAccent="实时翡翠绿高亮搜索"
        subtitle={
          <>
            看代码单独开文件面板
            <br />
            <span style={{ color: COLORS.emeraldGlow }}>实时翡翠绿高亮搜索！</span>
          </>
        }
      >
        <Card3D durationFrames={102} enterDir={1} background="#FFFFFF">
          <div style={{ display: "grid", gridTemplateColumns: "280px 1fr", height: "100%" }}>
            {/* Clean File Tree */}
            <div style={{ background: "#F8FAFC", borderRight: "1px solid #E2E8F0", padding: "26px 20px" }}>
              <div style={{ fontSize: 18, fontWeight: 900, color: "#0F172A", marginBottom: 18 }}>Phasor</div>
              {["apps/", "packages/", "docs/", "AGENTS.md", "README.md", "package.json"].map((f) => (
                <div
                  key={f}
                  style={{
                    padding: "11px 14px",
                    borderRadius: 10,
                    marginBottom: 6,
                    fontSize: 17,
                    fontWeight: f === "README.md" ? 800 : 600,
                    background: f === "README.md" ? "#E0F2FE" : "transparent",
                    color: f === "README.md" ? "#0369A1" : "#475569",
                    fontFamily: FONT_MONO,
                  }}
                >
                  {f}
                </div>
              ))}
            </div>

            {/* Markdown Preview + Live Emerald Search */}
            <div style={{ padding: "24px 30px" }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "12px 18px",
                  borderRadius: 14,
                  border: "2px solid #10B981",
                  background: "#F0FDF4",
                  marginBottom: 28,
                }}
              >
                <span style={{ fontFamily: FONT_MONO, fontSize: 22, fontWeight: 800, color: "#0F172A" }}>
                  🔍 {query}
                  <span style={{ color: "#10B981" }}>|</span>
                </span>
                <span style={{ fontSize: 18, fontWeight: 900, color: "#059669" }}>
                  {matched ? "1 / 13 命中" : "搜索中..."}
                </span>
              </div>

              <div style={{ fontSize: 34, fontWeight: 900, color: "#0F172A", marginBottom: 16 }}>
                <span
                  style={{
                    padding: matched ? "2px 10px" : 0,
                    borderRadius: 8,
                    background: matched ? "#34D399" : "transparent",
                    color: "#0F172A",
                  }}
                >
                  Phasor
                </span>{" "}
                工作台
              </div>
              <div style={{ fontSize: 21, color: "#334155", lineHeight: 1.7, marginBottom: 22 }}>
                本地优先的跨平台多 Agent 编排与交付工作台。在{" "}
                <span
                  style={{
                    padding: matched ? "2px 8px" : 0,
                    borderRadius: 6,
                    background: matched ? "#A7F3D0" : "transparent",
                    fontWeight: 800,
                  }}
                >
                  Phasor
                </span>{" "}
                中可一键联动全部主流编程引擎。
              </div>
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                {["Unified ACP v1.0", "Built-in MCP · 47 Tools", "React 19 + Electron"].map((b) => (
                  <span
                    key={b}
                    style={{
                      padding: "8px 16px",
                      borderRadius: 10,
                      background: "#0F172A",
                      color: "#FFFFFF",
                      fontSize: 16,
                      fontWeight: 700,
                      fontFamily: FONT_MONO,
                    }}
                  >
                    {b}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </Card3D>
      </StudioStage>
    );
  }

  return (
    <StudioStage
      eyebrow="04 · PREVIEW & BUILT-IN BROWSER"
      headlineTop="原生交互预览"
      headlineAccent="+ 内置浏览器自动化测试"
      subtitle={
        t < 2.8 ? (
          <>
            对话里直接 <span style={{ color: COLORS.emeraldGlow }}>交互预览</span>
          </>
        ) : (
          <>
            自带 <span style={{ color: COLORS.emeraldGlow }}>内置浏览器</span> 自动化测试
            <br />
            <span style={{ color: COLORS.amber }}>完全不用外部浏览器！</span>
          </>
        )
      }
    >
      <div
        style={{
          width: 1000,
          height: 1110,
          display: "flex",
          flexDirection: "column",
          gap: 24,
          transform: `translate3d(${(1 - pinDual) * 220 - poutDual * 240}px, 0, 0) rotateY(${(1 - pinDual) * -18 + poutDual * 20}deg)`,
        }}
      >
        {/* TOP 3D CARD: Interactive HTML Preview */}
        <div
          style={{
            position: "relative",
            flex: 1,
            borderRadius: 26,
            padding: "24px 28px",
            background: darkPreview ? "#0F172A" : "#FFFFFF",
            color: darkPreview ? "#F8FAFC" : "#0F172A",
            border: "1.5px solid rgba(255,255,255,0.22)",
            boxShadow: "0 30px 80px rgba(0,0,0,0.75)",
            transform: "rotateX(4deg)",
            overflow: "hidden",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18 }}>
            <span style={{ padding: "6px 16px", borderRadius: 999, background: "#0F172A", border: "1px solid #34D399", color: "#34D399", fontSize: 16, fontWeight: 800 }}>
              ✦ 对话流原生交互预览（AGY）
            </span>
            <div style={{ display: "flex", gap: 10 }}>
              <span style={{ padding: "7px 16px", borderRadius: 10, fontSize: 16, fontWeight: 800, background: !darkPreview ? "#2563EB" : "#1E293B", color: "#fff" }}>
                Phasor 瓷白
              </span>
              <span style={{ padding: "7px 16px", borderRadius: 10, fontSize: 16, fontWeight: 800, background: darkPreview ? "#10B981" : "#E2E8F0", color: darkPreview ? "#fff" : "#334155" }}>
                深色光效
              </span>
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
            {[
              ["A. 幻彩相位结", "提取莫比乌斯 P 结与光学流光丝带", "#10B981"],
              ["B. 光学液态环", "高饱和翠绿→天蓝激光脉动光效", "#38BDF8"],
            ].map(([title, desc, col]) => (
              <div
                key={title}
                style={{
                  borderRadius: 18,
                  padding: "22px 20px",
                  background: darkPreview ? "rgba(255,255,255,0.06)" : "#F8FAFC",
                  border: `2px solid ${col}66`,
                }}
              >
                <div style={{ width: 54, height: 54, borderRadius: "50%", background: `${col}22`, border: `3px solid ${col}`, marginBottom: 14, boxShadow: `0 0 24px ${col}55` }} />
                <div style={{ fontSize: 22, fontWeight: 900, marginBottom: 6 }}>{title}</div>
                <div style={{ fontSize: 16, opacity: 0.78 }}>{desc}</div>
              </div>
            ))}
          </div>
          {t >= 1.6 && t <= 3.1 && <GlowCursor x={860} y={42} clickProgress={clickPrev} />}
        </div>

        {/* BOTTOM 3D CARD: Built-in Browser Automation */}
        <div
          style={{
            position: "relative",
            flex: 1,
            borderRadius: 26,
            padding: "24px 28px",
            background: "#FFFFFF",
            color: "#0F172A",
            border: "1.5px solid rgba(255,255,255,0.22)",
            boxShadow: "0 30px 80px rgba(0,0,0,0.75)",
            transform: "rotateX(-4deg)",
            overflow: "hidden",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
            <span style={{ padding: "6px 16px", borderRadius: 999, background: "#0F172A", color: "#38BDF8", fontSize: 16, fontWeight: 800 }}>
              ✦ 内置浏览器 · MCP 14 项自动化测试
            </span>
            <span style={{ padding: "6px 14px", borderRadius: 10, background: "#DCFCE7", color: "#15803D", fontSize: 16, fontWeight: 800 }}>
              ● 18 / 18 Passed
            </span>
          </div>

          <div style={{ display: "flex", gap: 10, marginBottom: 16 }}>
            <div style={{ flex: 1, padding: "10px 16px", borderRadius: 12, background: "#F1F5F9", fontFamily: FONT_MONO, fontSize: 17, color: "#0F172A", fontWeight: 700 }}>
              http://127.0.0.1:5299/
            </div>
            <div style={{ padding: "10px 18px", borderRadius: 12, background: "#0F172A", color: "#fff", fontSize: 16, fontWeight: 800 }}>
              🎯 拾取元素
            </div>
          </div>

          <div
            style={{
              background: "#0B1120",
              borderRadius: 16,
              padding: "16px 20px",
              fontFamily: FONT_MONO,
              fontSize: 16,
              lineHeight: 1.75,
              color: "#34D399",
            }}
          >
            {logs.slice(0, visLogs).map((l) => (
              <div key={l}>{l}</div>
            ))}
          </div>
        </div>
      </div>
    </StudioStage>
  );
};
