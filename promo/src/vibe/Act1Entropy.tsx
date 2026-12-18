import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { FONT_MONO, clamp } from "../theme";
import { VIBE, VibeFrame } from "./VibeFrame";

const BOXES = [
  { label: "Claude Code", x: 70, y: 70, w: 400, h: 270, col: "#F59E0B" },
  { label: "Codex CLI", x: 510, y: 70, w: 400, h: 270, col: "#38BDF8" },
  { label: "Kimi / Gemini", x: 70, y: 385, w: 400, h: 270, col: "#A78BFA" },
  { label: "Browser / Git", x: 510, y: 385, w: 400, h: 270, col: "#34D399" },
  { label: "Your Clipboard (Context Lost)", x: 150, y: 700, w: 680, h: 200, col: "#F87171" },
];

export const Act1Entropy: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps; // 0 .. 10.2s

  const entropy = (0.32 + clamp(t / 8.5) * 2.14).toFixed(2);
  const switches = Math.floor(t * 4.8);
  const rateHit = t > 4.6;

  // Deterministic bouncing particles trapped inside each isolated box
  const particles = Array.from({ length: 50 }).map((_, i) => {
    const b = BOXES[i % 4];
    const vx = ((i * 37) % 19) - 9.5 || 4.2;
    const vy = ((i * 53) % 17) - 8.5 || -3.8;
    const pad = 26;
    const uw = b.w - pad * 2;
    const uh = b.h - pad * 2 - 36;
    // Triangle wave bounce
    const rx = Math.abs((((i * 29 + t * vx * 24) % (uw * 2)) + uw * 2) % (uw * 2) - uw);
    const ry = Math.abs((((i * 41 + t * vy * 24) % (uh * 2)) + uh * 2) % (uh * 2) - uh);
    return { cx: b.x + pad + rx, cy: b.y + 44 + pad + ry, col: b.col, r: 4 + (i % 3) };
  });

  return (
    <VibeFrame
      actLabel="ACT 01 / 06 · ENTROPY"
      titleZh="为什么多开 AI 反而更累？"
      titleEn="THE ENTROPY OF ISOLATED AGENTS"
      subZh={
        t < 5.0 ? (
          <>
            同时打开五个 AI 终端，看似在并行
            <br />
            其实在不断制造 <span style={{ color: VIBE.amberLight }}>熵增</span>
          </>
        ) : (
          <>
            窗口切换、<span style={{ color: VIBE.red }}>额度限流</span>、上下文彻底断裂
          </>
        )
      }
      subEn="ISOLATED TERMINALS · FRAGMENTED CONTEXT"
    >
      <div style={{ position: "relative", width: 980, height: 1020 }}>
        <svg width="980" height="960" viewBox="0 0 980 960">
          {BOXES.map((b, idx) => {
            const alert = rateHit && idx < 2;
            return (
              <g key={b.label}>
                <rect
                  x={b.x}
                  y={b.y}
                  width={b.w}
                  height={b.h}
                  rx="18"
                  fill={alert ? "rgba(239,68,68,0.10)" : "rgba(13,18,31,0.88)"}
                  stroke={alert ? "#EF4444" : "rgba(148,163,184,0.28)"}
                  strokeWidth={alert ? "2.4" : "1.5"}
                  strokeDasharray={idx === 4 ? "8 6" : undefined}
                />
                <text
                  x={b.x + 22}
                  y={b.y + 34}
                  fill={alert ? "#FCA5A5" : VIBE.muted}
                  fontSize="19"
                  fontWeight="700"
                  fontFamily={FONT_MONO}
                >
                  {b.label}
                </text>
                {alert && (
                  <text
                    x={b.x + b.w - 22}
                    y={b.y + 34}
                    textAnchor="end"
                    fill="#F87171"
                    fontSize="17"
                    fontWeight="800"
                    fontFamily={FONT_MONO}
                  >
                    429 LIMIT
                  </text>
                )}
              </g>
            );
          })}

          {/* Chaotic bouncing particles */}
          {particles.map((p, i) => (
            <circle key={i} cx={p.cx} cy={p.cy} r={p.r} fill={p.col} opacity="0.88" />
          ))}

          {/* Broken red dashed context-loss lines into clipboard */}
          <line x1="270" y1="655" x2="380" y2="700" stroke="#F87171" strokeWidth="2" strokeDasharray="6 6" opacity="0.65" />
          <line x1="710" y1="655" x2="600" y2="700" stroke="#F87171" strokeWidth="2" strokeDasharray="6 6" opacity="0.65" />

          {/* Telemetry Readout inside bottom box */}
          <text x="195" y="795" fill="#F8FAFC" fontSize="24" fontWeight="800" fontFamily={FONT_MONO}>
            SHANNON ENTROPY  H(X) = {entropy} bits
          </text>
          <text x="195" y="845" fill="#F87171" fontSize="20" fontWeight="700" fontFamily={FONT_MONO}>
            WINDOW SWITCHES: {switches}   ·   SHARED CONTEXT: 0%
          </text>
        </svg>
      </div>
    </VibeFrame>
  );
};
