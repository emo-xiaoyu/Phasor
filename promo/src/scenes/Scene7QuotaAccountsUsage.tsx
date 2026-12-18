import React from "react";
import { spring, useCurrentFrame, useVideoConfig } from "remotion";
import { Card3D } from "../components/Card3D";
import { StudioStage } from "../components/StudioStage";
import { COLORS, FONT_MONO, SPRING_SNAPPY, clamp, easeOutQuint } from "../theme";

export const Scene7QuotaAccountsUsage: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps; // 0 .. 9.0s (270f)

  // 0.0 - 3.6s: Bottom Status Bar -> Pop-open 5h / 7-day Remaining Quota Card (Blurred Email!)
  // 3.6 - 9.0s: 3D Dual Split-Screen (Blurred Multi-Account Pool + Auto-Failover Toggle ON + Cost/Heatmap)
  const inPopover = t < 3.6;
  const popSp = spring({ frame: frame - 10, fps, config: SPRING_SNAPPY });

  const ts = Math.max(0, t - 3.6);
  const pinDual = easeOutQuint(ts / 0.48);
  const autoSwitchOn = ts >= 1.2;
  const costVal = (37.85 * easeOutQuint(ts / 1.4)).toFixed(2);

  if (inPopover) {
    return (
      <StudioStage
        eyebrow="06 · LIVE QUOTA MONITOR"
        headlineTop="5h / 7 天双周期额度"
        headlineAccent="底部状态栏一眼掌控"
        subtitle={
          <>
            双周期 <span style={{ color: COLORS.emeraldGlow }}>剩余额度实时监控</span>
            <br />
            告别突然限流！
          </>
        }
      >
        <Card3D durationFrames={108} enterDir={-1} background="#F5F6F8">
          <div style={{ position: "relative", height: "100%", display: "flex", flexDirection: "column", justifyContent: "flex-end", padding: "36px" }}>
            {/* Zoomed-in Bottom-Left Quota Popover Card */}
            <div
              style={{
                width: 780,
                background: "#FFFFFF",
                borderRadius: 28,
                padding: "36px 40px",
                border: "2px solid #E2E8F0",
                boxShadow: "0 30px 90px rgba(15,23,42,0.16)",
                marginBottom: 42,
                transform: `scale(${0.84 + 0.16 * popSp})`,
                transformOrigin: "bottom left",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                <div style={{ fontSize: 32, fontWeight: 900, color: "#0F172A" }}>Antigravity (agy)</div>
                <span style={{ padding: "6px 16px", borderRadius: 999, background: "#DCFCE7", color: "#15803D", fontSize: 17, fontWeight: 800 }}>
                  充裕
                </span>
              </div>
              {/* Blurred Privacy Email */}
              <div style={{ fontSize: 19, color: "#64748B", marginBottom: 28, filter: "blur(6.5px)", userSelect: "none" }}>
                w3••••••@gmail.com
              </div>

              {/* 5h Window */}
              <div style={{ marginBottom: 26 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 21, fontWeight: 800, color: "#0F172A", marginBottom: 10 }}>
                  <span>5 小时周期窗口</span>
                  <span style={{ color: "#059669" }}>已用 16% · 剩余 84%</span>
                </div>
                <div style={{ height: 14, borderRadius: 999, background: "#E2E8F0", overflow: "hidden" }}>
                  <div style={{ width: `${16 * easeOutQuint(t / 1.0)}%`, height: "100%", background: "#10B981" }} />
                </div>
              </div>

              {/* 7-day Window */}
              <div style={{ marginBottom: 24 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 21, fontWeight: 800, color: "#0F172A", marginBottom: 10 }}>
                  <span>7 天周期窗口</span>
                  <span style={{ color: "#0284C7" }}>已用 78% · 剩余 22%</span>
                </div>
                <div style={{ height: 14, borderRadius: 999, background: "#E2E8F0", overflow: "hidden" }}>
                  <div style={{ width: `${78 * easeOutQuint(t / 1.1)}%`, height: "100%", background: "#0EA5E9" }} />
                </div>
              </div>

              <div style={{ padding: "14px 18px", borderRadius: 14, background: "#F8FAFC", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 17, color: "#64748B", filter: "blur(6px)" }}>w3••••••@gmail.com</span>
                <span style={{ fontSize: 16, fontWeight: 800, color: "#059669" }}>✓ 当前活跃账号</span>
              </div>
            </div>

            {/* Bottom Status Bar */}
            <div
              style={{
                height: 68,
                background: "#FFFFFF",
                borderRadius: 18,
                border: "1.5px solid #CBD5E1",
                padding: "0 24px",
                display: "flex",
                alignItems: "center",
                gap: 24,
                fontSize: 17,
                fontWeight: 800,
                color: "#334155",
              }}
            >
              <span style={{ padding: "8px 16px", borderRadius: 10, background: "#ECFDF5", color: "#059669", border: "1.5px solid #10B981" }}>
                ▲ Antigravity (agy) 16%
              </span>
              <span>Claude Code 0%</span>
              <span>Codex CLI 6%</span>
              <span>CodeBuddy 2.56 cr</span>
            </div>
          </div>
        </Card3D>
      </StudioStage>
    );
  }

  return (
    <StudioStage
      eyebrow="PHASOR · ALL-IN-ONE WORKBENCH"
      headlineTop="多账号限流接力"
      headlineAccent="+ 本地费用活跃热力图"
      subtitle={
        ts < 2.2 ? (
          <>
            多账号 <span style={{ color: COLORS.emeraldGlow }}>限流自动接力</span>
            <br />
            本地费用热力图清清楚楚
          </>
        ) : (
          <>
            一个 <span style={{ color: COLORS.emeraldGlow }}>Phasor</span>
            <br />
            搞定你的全部 AI 编程团队！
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
          transform: `translate3d(${(1 - pinDual) * -200}px, 0, 0) rotateY(${(1 - pinDual) * 16}deg)`,
        }}
      >
        {/* TOP 3D CARD: Multi-Account Pool (Blurred Emails) + Auto-Failover Toggle */}
        <div
          style={{
            flex: 1,
            borderRadius: 26,
            padding: "26px 30px",
            background: "#FFFFFF",
            color: "#0F172A",
            border: "1.5px solid rgba(255,255,255,0.22)",
            boxShadow: "0 30px 80px rgba(0,0,0,0.75)",
            transform: "rotateX(4deg)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
            <span style={{ padding: "6px 16px", borderRadius: 999, background: "#0F172A", color: "#34D399", fontSize: 16, fontWeight: 800 }}>
              ✦ 多账号隔离池 &amp; 自动接力（隐私已打码）
            </span>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ fontSize: 16, fontWeight: 800, color: autoSwitchOn ? "#059669" : "#64748B" }}>
                限流自动接力
              </span>
              <div
                style={{
                  width: 54,
                  height: 30,
                  borderRadius: 999,
                  background: autoSwitchOn ? "#10B981" : "#CBD5E1",
                  padding: 3,
                  display: "flex",
                  justifyContent: autoSwitchOn ? "flex-end" : "flex-start",
                }}
              >
                <div style={{ width: 24, height: 24, borderRadius: "50%", background: "#FFFFFF" }} />
              </div>
            </div>
          </div>

          {[
            { name: "Antigravity (agy)", email: "w3••••••@gmail.com", p5: 16, p7: 78, col: "#10B981" },
            { name: "Codex CLI · Plus", email: "oz••••••@qq.com", p5: 6, p7: 2, col: "#0EA5E9" },
            { name: "Claude Code · Pro", email: "dev••••@work.io", p5: 5, p7: 26, col: "#F97316" },
          ].map((acc) => (
            <div
              key={acc.name}
              style={{
                padding: "14px 18px",
                borderRadius: 16,
                background: "#F8FAFC",
                border: "1px solid #E2E8F0",
                marginBottom: 12,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                <span style={{ fontSize: 18, fontWeight: 800 }}>{acc.name}</span>
                <span style={{ fontSize: 16, color: "#64748B", filter: "blur(6px)" }}>{acc.email}</span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, fontSize: 14, color: "#475569", fontWeight: 700 }}>
                <div>
                  5h 剩 {100 - acc.p5}%
                  <div style={{ height: 7, borderRadius: 999, background: "#E2E8F0", marginTop: 4 }}>
                    <div style={{ width: `${acc.p5}%`, height: "100%", borderRadius: 999, background: acc.col }} />
                  </div>
                </div>
                <div>
                  本周剩 {100 - acc.p7}%
                  <div style={{ height: 7, borderRadius: 999, background: "#E2E8F0", marginTop: 4 }}>
                    <div style={{ width: `${acc.p7}%`, height: "100%", borderRadius: 999, background: acc.col }} />
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* BOTTOM 3D CARD: Local Usage, Cost & 12-Week Activity Heatmap */}
        <div
          style={{
            flex: 1,
            borderRadius: 26,
            padding: "26px 30px",
            background: "#FFFFFF",
            color: "#0F172A",
            border: "1.5px solid rgba(255,255,255,0.22)",
            boxShadow: "0 30px 80px rgba(0,0,0,0.75)",
            transform: "rotateX(-4deg)",
          }}
        >
          <div style={{ marginBottom: 18 }}>
            <span style={{ padding: "6px 16px", borderRadius: 999, background: "#0F172A", color: "#FBBF24", fontSize: 16, fontWeight: 800 }}>
              ✦ 本地 Token 统计 &amp; 12 周活跃热力图
            </span>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 14, marginBottom: 22 }}>
            <div style={{ padding: "16px 18px", borderRadius: 16, background: "#F8FAFC", border: "1px solid #E2E8F0" }}>
              <div style={{ fontSize: 14, color: "#64748B", fontWeight: 700 }}>估算费用</div>
              <div style={{ fontSize: 32, fontWeight: 900, color: "#0F172A", fontFamily: FONT_MONO }}>¥{costVal}</div>
            </div>
            <div style={{ padding: "16px 18px", borderRadius: 16, background: "#F8FAFC", border: "1px solid #E2E8F0" }}>
              <div style={{ fontSize: 14, color: "#64748B", fontWeight: 700 }}>累计 Token</div>
              <div style={{ fontSize: 32, fontWeight: 900, color: "#0284C7", fontFamily: FONT_MONO }}>3.02M</div>
            </div>
            <div style={{ padding: "16px 18px", borderRadius: 16, background: "#F8FAFC", border: "1px solid #E2E8F0" }}>
              <div style={{ fontSize: 14, color: "#64748B", fontWeight: 700 }}>成功率</div>
              <div style={{ fontSize: 32, fontWeight: 900, color: "#059669", fontFamily: FONT_MONO }}>94.6%</div>
            </div>
          </div>

          {/* Animated 12-Week Activity Heatmap */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(18, 1fr)", gap: 7 }}>
            {Array.from({ length: 90 }).map((_, idx) => {
              const wave = clamp((ts * 18 - (idx % 18)) / 4);
              const lvl = (idx * 7 + 3) % 5;
              const palette = ["#E2E8F0", "#A7F3D0", "#34D399", "#10B981", "#059669"];
              return (
                <div
                  key={idx}
                  style={{
                    height: 24,
                    borderRadius: 6,
                    background: wave > 0.2 ? palette[lvl] : "#F1F5F9",
                    transform: `scale(${0.7 + 0.3 * wave})`,
                  }}
                />
              );
            })}
          </div>
        </div>
      </div>
    </StudioStage>
  );
};
