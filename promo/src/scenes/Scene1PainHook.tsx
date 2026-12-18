import React from "react";
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { StudioStage } from "../components/StudioStage";
import { COLORS, FONT_MONO, SPRING_SNAPPY, clamp, easeOutQuint } from "../theme";

const TERMINALS = [
  {
    title: "Claude Code — Terminal 1",
    cmd: '$ claude "refactor auth & websocket layer..."',
    err: "ERROR 429: Rate limit exceeded · Retry in 4h",
    top: 30,
    rot: -5,
    delay: 5,
  },
  {
    title: "Codex CLI — Terminal 2",
    cmd: '$ codex --full-auto "run regression suite"',
    err: "5h Quota Exhausted · 0% remaining",
    top: 310,
    rot: 5,
    delay: 24,
  },
  {
    title: "Kimi / Gemini / Chrome / Git",
    cmd: "Context missing! Paste chat history manually...",
    err: "CONFLICT (content): Merge conflict in 6 files",
    top: 590,
    rot: -4,
    delay: 44,
  },
];

export const Scene1PainHook: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;

  const a1 = spring({ frame: frame - 108, fps, config: SPRING_SNAPPY });
  const a2 = spring({ frame: frame - 135, fps, config: SPRING_SNAPPY });
  const redPulse = t > 3.5 ? 0.38 + 0.38 * Math.abs(Math.sin(t * 9)) : 0.08;
  const laserP = clamp((t - 7.15) / 0.55);
  const flashP = clamp((t - 7.78) / 0.4);

  const sub =
    t < 3.6 ? (
      <>
        同时开 <span style={{ color: COLORS.amber }}>4、5 个 AI 窗口</span>
        <br />
        切到眼花？
      </>
    ) : t < 7.1 ? (
      <>
        写一半突然 <span style={{ color: COLORS.redGlow }}>限流 · 额度见底</span>
        <br />
        上下文全断了？
      </>
    ) : (
      <>
        一个工作台，<span style={{ color: COLORS.emeraldGlow }}>彻底终结混乱！</span>
      </>
    );

  return (
    <StudioStage
      eyebrow="DEVELOPER REALITY · 2026"
      headlineTop="多 AI 终端开发"
      headlineAccent="正在榨干你的专注力"
      subtitle={sub}
    >
      <div style={{ position: "relative", width: 980, height: 1080 }}>
        {/* Red alert glow */}
        <div
          style={{
            position: "absolute",
            inset: -140,
            background:
              "radial-gradient(circle at 50% 45%, rgba(239,68,68,0.34), transparent 62%)",
            opacity: redPulse,
            pointerEvents: "none",
          }}
        />

        {TERMINALS.map((term, i) => {
          const sp = spring({ frame: frame - term.delay, fps, config: SPRING_SNAPPY });
          const shake = t > 3.6 ? Math.sin(t * 44 + i * 2) * 5 : 0;
          return (
            <div
              key={term.title}
              style={{
                position: "absolute",
                left: 55,
                top: term.top,
                width: 870,
                borderRadius: 22,
                background: "rgba(12, 18, 34, 0.96)",
                border: "1px solid rgba(148,163,184,0.22)",
                boxShadow: "0 36px 90px rgba(0,0,0,0.85)",
                overflow: "hidden",
                opacity: clamp((frame - term.delay) / 6),
                transform: `perspective(1200px) rotateY(${term.rot}deg) translate3d(${shake}px, ${(1 - sp) * 70}px, 0) scale(${0.8 + 0.2 * sp})`,
              }}
            >
              <div
                style={{
                  height: 44,
                  background: "rgba(25, 35, 56, 0.96)",
                  padding: "0 18px",
                  display: "flex",
                  alignItems: "center",
                  gap: 9,
                  fontSize: 17,
                  color: "#94A3B8",
                  fontWeight: 700,
                }}
              >
                <span style={{ width: 12, height: 12, borderRadius: "50%", background: "#EF4444" }} />
                <span style={{ width: 12, height: 12, borderRadius: "50%", background: "#F59E0B" }} />
                <span style={{ width: 12, height: 12, borderRadius: "50%", background: "#10B981" }} />
                <span style={{ marginLeft: 8 }}>{term.title}</span>
              </div>
              <div
                style={{
                  padding: "22px 26px",
                  fontFamily: FONT_MONO,
                  fontSize: 21,
                  lineHeight: 1.65,
                  color: "#E2E8F0",
                }}
              >
                <div>{term.cmd}</div>
                <div
                  style={{
                    display: "inline-block",
                    marginTop: 10,
                    padding: "4px 14px",
                    borderRadius: 8,
                    background: "rgba(239,68,68,0.22)",
                    border: "1px solid #EF4444",
                    color: "#FCA5A5",
                    fontWeight: 800,
                  }}
                >
                  {term.err}
                </div>
              </div>
            </div>
          );
        })}

        {/* Red Alert Modal 1 */}
        <div
          style={{
            position: "absolute",
            left: 40,
            top: 210,
            width: 900,
            borderRadius: 24,
            padding: "30px 34px",
            background: "rgba(34, 8, 14, 0.96)",
            border: "2px solid #EF4444",
            boxShadow: "0 0 80px rgba(239,68,68,0.45), 0 32px 80px rgba(0,0,0,0.9)",
            opacity: clamp((frame - 108) / 5),
            transform: `scale(${0.75 + 0.25 * a1}) rotate(-1.4deg)`,
            zIndex: 10,
          }}
        >
          <div style={{ fontSize: 36, fontWeight: 900, color: "#F87171", marginBottom: 10 }}>
            ⚠ 429 触发限流 · 额度突然见底
          </div>
          <div style={{ fontSize: 24, color: "#FECACA", lineHeight: 1.45 }}>
            写到一半被迫中断，换个终端又得重新复制上下文…
          </div>
        </div>

        {/* Red Alert Modal 2 */}
        <div
          style={{
            position: "absolute",
            left: 40,
            top: 525,
            width: 900,
            borderRadius: 24,
            padding: "30px 34px",
            background: "rgba(34, 8, 14, 0.96)",
            border: "2px solid #EF4444",
            boxShadow: "0 0 80px rgba(239,68,68,0.45), 0 32px 80px rgba(0,0,0,0.9)",
            opacity: clamp((frame - 135) / 5),
            transform: `scale(${0.75 + 0.25 * a2}) rotate(1.4deg)`,
            zIndex: 11,
          }}
        >
          <div style={{ fontSize: 36, fontWeight: 900, color: "#F87171", marginBottom: 10 }}>
            ⚠ 四五个窗口来回切 · 效率全耗光
          </div>
          <div style={{ fontSize: 24, color: "#FECACA", lineHeight: 1.45 }}>
            终端、浏览器、文件、Git 切到怀疑人生！
          </div>
        </div>
      </div>

      {/* Optical Laser Slice + Flash into 8.2s DROP */}
      {laserP > 0 && (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: "50%",
            height: 6,
            zIndex: 45,
            background:
              "linear-gradient(90deg, transparent, #34D399, #38BDF8, #FFFFFF, #38BDF8, #34D399, transparent)",
            boxShadow:
              "0 0 60px 24px rgba(52,211,153,0.9), 0 0 130px 55px rgba(14,165,233,0.7)",
            transform: `scaleX(${easeOutQuint(laserP)}) scaleY(${1 + laserP * 9})`,
          }}
        />
      )}
      {flashP > 0 && (
        <AbsoluteFill style={{ backgroundColor: "#FFFFFF", opacity: flashP, zIndex: 55 }} />
      )}
    </StudioStage>
  );
};
