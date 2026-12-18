import React from "react";
import { Img, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { Card3D } from "../components/Card3D";
import { GlowCursor, StudioStage } from "../components/StudioStage";
import { COLORS, FONT_MONO, SPRING_SNAPPY, clamp, easeInOutCubic, easeOutQuint } from "../theme";

export const Scene4SubTopicCollab: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps; // 0 .. 12.3s (369f)

  // 0.0 - 4.5s: "+ 新建子主题" modal springs in -> "新建独立 Worktree" highlighted -> clicks "创建子主题" at 4.1s
  // 4.5 - 9.4s: Animated Git Worktree branch tree (main -> phasor/sub-a9c2) + live progress 0% -> 100%
  // 9.4 - 12.3s: Completed emerald badge + cursor clicks "合并回主分支" with emerald merge beam!
  const inModal = t < 4.4;
  const modalSp = spring({ frame: frame - 10, fps, config: SPRING_SNAPPY });
  const clickCreate = clamp((t - 3.95) / 0.35);

  const runProg = clamp((t - 4.7) / 4.2);
  const pct = Math.round(easeInOutCubic(runProg) * 100);
  const done = t >= 9.0;
  const merged = t >= 10.7;

  const branchDraw = easeOutQuint((t - 4.5) / 1.1);
  const mergeDraw = easeOutQuint((t - 10.4) / 0.8);

  const sub =
    t < 4.5 ? (
      <>
        王炸二：<span style={{ color: COLORS.emeraldGlow }}>委派子主题协作</span>
        <br />
        一键拉起独立 Git Worktree
      </>
    ) : t < 9.0 ? (
      <>
        多分支并行改码 <span style={{ color: COLORS.emeraldGlow }}>彻底零冲突</span>
      </>
    ) : (
      <>
        执行完成直接验收
        <br />
        <span style={{ color: COLORS.emeraldGlow }}>一键安全合并回主分支！</span>
      </>
    );

  return (
    <StudioStage
      eyebrow={done ? "02 · SAFE MERGE TO MAIN" : "02 · ISOLATED SUB-TOPICS"}
      headlineTop={done ? "验收完毕" : "委派子主题协作"}
      headlineAccent={done ? "一键合并回主分支" : "独立 Worktree 零冲突"}
      subtitle={sub}
    >
      <Card3D durationFrames={369} enterDir={-1} background="#F5F6F8">
        {/* App Header */}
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
            <span style={{ fontSize: 22, fontWeight: 800, color: "#0F172A" }}>AGY 子主题隔离协作</span>
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <div style={{ padding: "8px 16px", borderRadius: 12, background: "#F1F5F9", color: "#0F172A", fontSize: 16, fontWeight: 700 }}>
              + 新建子主题
            </div>
            <div
              style={{
                padding: "8px 18px",
                borderRadius: 12,
                background: done ? "#10B981" : "#ECFDF5",
                color: done ? "#FFFFFF" : "#059669",
                fontSize: 16,
                fontWeight: 800,
                boxShadow: done ? "0 0 24px rgba(16,185,129,0.45)" : "none",
              }}
            >
              {merged ? "✓ 已合并回 main" : "合并回主分支"}
            </div>
          </div>
        </div>

        <div style={{ position: "relative", padding: "30px 36px", height: 1014 }}>
          {inModal ? (
            /* Modal View: Creating Isolated Worktree Sub-Topic */
            <div
              style={{
                marginTop: 70,
                background: "#FFFFFF",
                borderRadius: 26,
                padding: "36px 38px",
                border: "1.5px solid #E2E8F0",
                boxShadow: "0 30px 80px rgba(15,23,42,0.12)",
                transform: `scale(${0.86 + 0.14 * modalSp})`,
                opacity: clamp((frame - 8) / 8),
              }}
            >
              <div style={{ fontSize: 28, fontWeight: 900, color: "#0F172A", marginBottom: 8 }}>
                新建协作子主题
              </div>
              <div style={{ fontSize: 17, color: "#64748B", marginBottom: 26 }}>
                主控引擎：Antigravity (agy) · 自动分配隔离分支
              </div>

              <div style={{ marginBottom: 22 }}>
                <div style={{ fontSize: 15, fontWeight: 700, color: "#475569", marginBottom: 8 }}>子主题标题</div>
                <div style={{ padding: "14px 18px", borderRadius: 14, background: "#F8FAFC", border: "1.5px solid #CBD5E1", fontSize: 20, fontWeight: 700, color: "#0F172A" }}>
                  AGY 独立分支核查子主题
                </div>
              </div>

              <div style={{ marginBottom: 24 }}>
                <div style={{ fontSize: 15, fontWeight: 700, color: "#475569", marginBottom: 10 }}>工作区隔离模式</div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                  <div style={{ padding: "16px 18px", borderRadius: 16, background: "#F8FAFC", border: "1.5px solid #E2E8F0", fontSize: 18, color: "#64748B", fontWeight: 700 }}>
                    复用父工作区
                  </div>
                  <div
                    style={{
                      padding: "16px 18px",
                      borderRadius: 16,
                      background: "#ECFDF5",
                      border: "2.5px solid #10B981",
                      fontSize: 18,
                      color: "#059669",
                      fontWeight: 900,
                      boxShadow: "0 10px 26px rgba(16,185,129,0.18)",
                    }}
                  >
                    ✓ 新建独立 Worktree
                  </div>
                </div>
              </div>

              <div style={{ marginBottom: 30 }}>
                <div style={{ fontSize: 15, fontWeight: 700, color: "#475569", marginBottom: 8 }}>首条执行指令</div>
                <div style={{ padding: "14px 18px", borderRadius: 14, background: "#F8FAFC", border: "1.5px solid #CBD5E1", fontSize: 18, color: "#334155", lineHeight: 1.5 }}>
                  在独立分支核查核心架构模块并输出验证报告，不影响主分支开发。
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <div
                  style={{
                    padding: "14px 32px",
                    borderRadius: 14,
                    background: "#0F172A",
                    color: "#FFFFFF",
                    fontSize: 20,
                    fontWeight: 800,
                    transform: `scale(${1 - clickCreate * 0.06})`,
                  }}
                >
                  创建子主题 →
                </div>
              </div>
              {t > 3.2 && <GlowCursor x={760} y={645} clickProgress={clickCreate} />}
            </div>
          ) : (
            /* Live Isolated Worktree Branch Execution + Merge */
            <div>
              {/* Animated SVG Git Worktree Topology */}
              <div
                style={{
                  background: "#FFFFFF",
                  borderRadius: 24,
                  padding: "26px 30px",
                  border: "1.5px solid #E2E8F0",
                  marginBottom: 26,
                  boxShadow: "0 14px 36px rgba(15,23,42,0.06)",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                  <span style={{ fontSize: 20, fontWeight: 900, color: "#0F172A" }}>Git Worktree 隔离拓扑</span>
                  <span style={{ fontFamily: FONT_MONO, fontSize: 16, fontWeight: 700, color: "#059669", background: "#ECFDF5", padding: "5px 14px", borderRadius: 999 }}>
                    phasor/sub-task-a9c2
                  </span>
                </div>
                <svg width="860" height="175" viewBox="0 0 860 175">
                  {/* Main branch rail */}
                  <line x1="40" y1="44" x2="820" y2="44" stroke="#94A3B8" strokeWidth="5" strokeLinecap="round" />
                  <circle cx="80" cy="44" r="11" fill="#0F172A" />
                  <text x="62" y="22" fontSize="16" fontWeight="800" fill="#475569" fontFamily={FONT_MONO}>main</text>

                  {/* Worktree branch curve out */}
                  <path
                    d="M 140 44 C 210 44, 210 132, 290 132 L 620 132"
                    fill="none"
                    stroke={done ? "#10B981" : "#0EA5E9"}
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray="620"
                    strokeDashoffset={620 * (1 - branchDraw)}
                  />
                  {/* Merge curve back to main */}
                  {t >= 10.2 && (
                    <path
                      d="M 620 132 C 690 132, 700 44, 770 44"
                      fill="none"
                      stroke="#10B981"
                      strokeWidth="6"
                      strokeLinecap="round"
                      strokeDasharray="240"
                      strokeDashoffset={240 * (1 - mergeDraw)}
                    />
                  )}
                  <circle cx="320" cy="132" r="11" fill={done ? "#10B981" : "#0EA5E9"} />
                  <circle cx="580" cy="132" r="11" fill={done ? "#10B981" : "#38BDF8"} opacity={runProg > 0.5 ? 1 : 0.3} />
                  {merged && <circle cx="770" cy="44" r="14" fill="#10B981" />}
                  <text x="345" y="164" fontSize="16" fontWeight="800" fill={done ? "#059669" : "#0284C7"} fontFamily={FONT_MONO}>
                    独立 Worktree 分支并行推进 · 零文件冲突
                  </text>
                </svg>
              </div>

              {/* Split-Screen Parent + Sub-Topic Cards */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
                <div style={{ background: "#FFFFFF", borderRadius: 22, padding: "24px", border: "1.5px solid #E2E8F0" }}>
                  <div style={{ fontSize: 16, fontWeight: 800, color: "#64748B", marginBottom: 8 }}>主控话题 · main</div>
                  <div style={{ fontSize: 22, fontWeight: 900, color: "#0F172A", marginBottom: 14 }}>AGY 主工作区</div>
                  <div style={{ padding: "14px 16px", borderRadius: 14, background: "#F8FAFC", fontSize: 17, color: "#475569", lineHeight: 1.55 }}>
                    主分支保持干净就绪，可随时继续其他开发任务，互不阻塞。
                  </div>
                </div>

                <div
                  style={{
                    background: "#FFFFFF",
                    borderRadius: 22,
                    padding: "24px",
                    border: `2.5px solid ${done ? "#10B981" : "#0EA5E9"}`,
                    boxShadow: done ? "0 18px 40px rgba(16,185,129,0.16)" : "0 18px 40px rgba(14,165,233,0.15)",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                    <span style={{ fontSize: 16, fontWeight: 800, color: done ? "#059669" : "#0284C7" }}>
                      {done ? "✓ 执行完成" : "◌ 并行执行中"}
                    </span>
                    <span style={{ fontFamily: FONT_MONO, fontSize: 18, fontWeight: 900, color: "#0F172A" }}>{pct}%</span>
                  </div>
                  <div style={{ fontSize: 22, fontWeight: 900, color: "#0F172A", marginBottom: 14 }}>AGY 独立分支子主题</div>
                  {/* Progress Bar */}
                  <div style={{ height: 10, borderRadius: 999, background: "#E2E8F0", overflow: "hidden", marginBottom: 16 }}>
                    <div
                      style={{
                        width: `${pct}%`,
                        height: "100%",
                        background: done ? "#10B981" : "linear-gradient(90deg, #0EA5E9, #34D399)",
                      }}
                    />
                  </div>
                  <div style={{ fontSize: 16, color: "#334155", lineHeight: 1.5 }}>
                    {done
                      ? "✓ 全部架构检查通过，Diff 已自动校验无冲突，随时一键合回主分支！"
                      : "正在独立 Worktree 中执行只读校验与单元测试..."}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </Card3D>
    </StudioStage>
  );
};
