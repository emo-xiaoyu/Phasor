import React from "react";
import { Img, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { FONT_MONO, easeOutQuint } from "../theme";
import { VIBE, VibeFrame } from "./VibeFrame";

const NODES = [
  "Antigravity",
  "Claude Code",
  "Codex CLI",
  "CodeBuddy",
  "Kimi CLI",
  "Gemini CLI",
  "OpenCode",
  "Pi CLI",
  "DeepSeek",
  "Custom ACP",
];

export const Act6HarmonicFinale: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps; // 0 .. 8.5s (255f)

  const p = easeOutQuint(t / 1.4);
  const cx = 490;
  const cy = 470;
  const R = 310 * (0.75 + 0.25 * p);
  const rot = t * 0.32;

  const coords = NODES.map((name, i) => {
    const a = rot + (i / NODES.length) * Math.PI * 2;
    return {
      name,
      x: cx + Math.cos(a) * R,
      y: cy + Math.sin(a) * R,
      col: i % 2 === 0 ? VIBE.amberLight : VIBE.cyan,
    };
  });

  return (
    <VibeFrame
      actLabel="ACT 06 / 06 · RESONANCE"
      titleZh="工作台的形状"
      titleEn="THE SHAPE OF VIBE CODING"
      subZh={
        t < 4.0 ? (
          <>
            单个 AI 只是工具
            <br />
            <span style={{ color: VIBE.amberLight }}>同相共振的 AI</span> 才是系统
          </>
        ) : (
          <>
            这，就是 <span style={{ color: VIBE.amberLight }}>Vibe Coding</span> 时代
            <br />
            工作台的形状
          </>
        )
      }
      subEn="VIBE CODING 鉴赏 · PHASOR"
    >
      <div style={{ position: "relative", width: 980, height: 960 }}>
        <svg width="980" height="960" viewBox="0 0 980 960">
          {/* Concentric Sacred Geometry Harmonic Rings */}
          <circle cx={cx} cy={cy} r={R} fill="none" stroke="rgba(245,158,11,0.28)" strokeWidth="1.5" />
          <circle cx={cx} cy={cy} r={R * 0.62} fill="none" stroke="rgba(56,189,248,0.22)" strokeWidth="1.5" strokeDasharray="6 6" />
          <circle cx={cx} cy={cy} r={R * 1.18} fill="none" stroke="rgba(148,163,184,0.12)" strokeWidth="1" />

          {/* Harmonic Chord Mesh Connecting Every 3rd Node (Sacred Mandala!) */}
          {coords.map((c, i) => {
            const nxt = coords[(i + 3) % coords.length];
            return (
              <g key={c.name}>
                <line x1={cx} y1={cy} x2={c.x} y2={c.y} stroke={c.col} strokeWidth="1.5" opacity={0.35 * p} />
                <line x1={c.x} y1={c.y} x2={nxt.x} y2={nxt.y} stroke="#F59E0B" strokeWidth="1.2" opacity={0.28 * p} />
              </g>
            );
          })}

          {/* Orbiting Engine Nodes */}
          {coords.map((c) => (
            <g key={c.name} opacity={p}>
              <circle cx={c.x} cy={c.y} r="10" fill={c.col} />
              <circle cx={c.x} cy={c.y} r="18" fill="none" stroke={c.col} strokeWidth="1.5" opacity="0.45" />
              <text
                x={c.x}
                y={c.y + (c.y > cy ? 36 : -24)}
                textAnchor="middle"
                fill="#E2E8F0"
                fontSize="17"
                fontWeight="700"
                fontFamily={FONT_MONO}
              >
                {c.name}
              </text>
            </g>
          ))}
        </svg>

        {/* Central Phasor Emblem */}
        <div
          style={{
            position: "absolute",
            left: cx - 64,
            top: cy - 64,
            width: 128,
            height: 128,
            borderRadius: 32,
            background: "rgba(13, 18, 31, 0.94)",
            border: "2px solid rgba(245, 158, 11, 0.65)",
            boxShadow: "0 0 70px rgba(245, 158, 11, 0.35)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Img src={staticFile("icon.png")} style={{ width: 96, height: 96, borderRadius: 22 }} />
        </div>
      </div>
    </VibeFrame>
  );
};
