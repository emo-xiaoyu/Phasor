import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS, FONT_MONO, FONT_SANS, SPRING_SNAPPY } from "../theme";
import { beatPulse, CameraRig, FlashOverlay, impactShake, SpeedStreaks } from "./CameraFX";

/**
 * SHOT 5 (24.5s - 31.5s, 210 frames):
 * Vertical Whip-Pan Catch -> High-Contrast Optical Laser Scan Wipe!
 * A luminous vertical laser blade sweeps left-to-right across the screen,
 * transforming dark chaotic "BEFORE · 单分支互相覆盖" live into
 * crisp 3D Spatial Canvas + Git Worktree 隔离分屏 + ZERO-CONFLICT MERGE!
 */
export const Shot5LaserScanWipe: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Vertical Whip-Pan In (f0..14)
  const whipIn = interpolate(frame, [0, 14], [1, 0], { extrapolateRight: "clamp" });
  const whipInY = whipIn * whipIn * 1100;
  const whipBlurY = whipIn * 44;

  // Optical Laser Scan sweeps across f34..132 (0% -> 100%)
  const scanPct = interpolate(frame, [34, 132], [8, 102], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const scanX = (scanPct / 100) * 1920;

  // Merge Impact Stamp at f146
  const mergePop = spring({ frame: Math.max(0, frame - 144), fps, config: { damping: 12, stiffness: 260, mass: 0.7 } });
  const shake = impactShake(frame, 144, 14, 10);
  const pulse = beatPulse(frame, 128, fps);

  // Flash cut out on final 10 frames
  const outFlash = interpolate(frame, [198, 210], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  return (
    <AbsoluteFill style={{ backgroundColor: "#090D16", fontFamily: FONT_SANS, overflow: "hidden" }}>
      <CameraRig
        scale={1.03 + pulse * 0.014}
        x={shake.x}
        y={whipInY + shake.y}
        rotateX={interpolate(frame, [14, 190], [6, 2], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })}
        rotateY={interpolate(frame, [14, 190], [-5, 4], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })}
        rotateZ={shake.rot}
        blurY={whipBlurY}
        filterId="shot5Blur"
      >
        {/* LAYER A: "BEFORE" Dark Chaotic Conflict World (Right of laser) */}
        <AbsoluteFill
          style={{
            background: "radial-gradient(circle at 60% 50%, #2A0F18 0%, #090D16 70%)",
            padding: "64px 72px",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div
              style={{
                padding: "8px 20px",
                borderRadius: 99,
                background: "rgba(239,68,68,0.2)",
                border: "1px solid #F87171",
                color: "#FCA5A5",
                fontFamily: FONT_MONO,
                fontSize: 18,
                fontWeight: 800,
              }}
            >
              BEFORE · 传统多 Agent 单目录混跑
            </div>
          </div>

          <div
            style={{
              marginTop: 120,
              display: "grid",
              gridTemplateColumns: "repeat(3, 1fr)",
              gap: 32,
              opacity: 0.85,
            }}
          >
            {[
              { title: "Agent #1 改了 auth.ts", err: "ERROR: Unstaged overwrite" },
              { title: "Agent #2 同时改 auth.ts", err: "<<<<<<< HEAD CONFLICT" },
              { title: "构建直接炸裂", err: "TS2304 · 37 errors" },
            ].map((item, i) => (
              <div
                key={item.title}
                style={{
                  height: 440,
                  borderRadius: 24,
                  background: "rgba(15, 23, 42, 0.85)",
                  border: "2px dashed rgba(239,68,68,0.55)",
                  padding: "32px",
                  transform: `rotate(${i === 1 ? -3 : i === 0 ? 2 : 3}deg)`,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                }}
              >
                <div style={{ fontSize: 30, fontWeight: 900, color: "#FCA5A5" }}>{item.title}</div>
                <div
                  style={{
                    fontFamily: FONT_MONO,
                    fontSize: 20,
                    color: "#EF4444",
                    background: "rgba(239,68,68,0.12)",
                    padding: "16px",
                    borderRadius: 12,
                  }}
                >
                  ✖ {item.err}
                </div>
              </div>
            ))}
          </div>
        </AbsoluteFill>

        {/* LAYER B: "AFTER" Crisp Phasor Spatial Canvas + Git Worktree (Clipped Left of Laser!) */}
        <AbsoluteFill
          style={{
            background: "linear-gradient(145deg, #F5F6F8 0%, #EEF6FF 52%, #ECFDF5 100%)",
            padding: "56px 72px",
            clipPath: `inset(0 ${Math.max(0, 100 - scanPct)}% 0 0)`,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
            <div>
              <div
                style={{
                  display: "inline-block",
                  padding: "7px 18px",
                  borderRadius: 99,
                  background: "rgba(16,185,129,0.14)",
                  border: "1px solid rgba(16,185,129,0.45)",
                  color: "#047857",
                  fontFamily: FONT_MONO,
                  fontSize: 16,
                  fontWeight: 800,
                }}
              >
                PHASOR · 空间画布 × GIT WORKTREE 隔离分屏
              </div>
              <div style={{ fontSize: 56, fontWeight: 900, color: COLORS.ink, marginTop: 10, letterSpacing: "-0.02em" }}>
                独立工作树并发写码 · <span style={{ color: "#10B981" }}>零冲突一键合入</span>
              </div>
            </div>
          </div>

          {/* 3-Column Live Split-Screen + Worktree Branch Cards */}
          <div
            style={{
              marginTop: 42,
              display: "grid",
              gridTemplateColumns: "repeat(3, 1fr)",
              gap: 28,
              height: 580,
            }}
          >
            {[
              {
                branch: "main · 主控编排",
                agent: "Antigravity",
                color: "#0EA5E9",
                lines: ["● 派生 2 个独立 Git Worktree", "● 同屏三栏实时监控输出", "✓ 自动验收并准备合并"],
              },
              {
                branch: "phasor/sub-backend",
                agent: "Codex CLI · API",
                color: "#10B981",
                lines: ["+ 新增 ACP 并发调度锁", "+ packages/core/worktree.ts", "✓ vitest 14/14 passed"],
              },
              {
                branch: "phasor/sub-ui",
                agent: "Claude Code · UI",
                color: "#6366F1",
                lines: ["+ 空间画布小地图与框选编组", "+ apps/web/CanvasView.tsx", "✓ 60fps zero layout shift"],
              },
            ].map((col) => (
              <div
                key={col.branch}
                style={{
                  borderRadius: 26,
                  background: "#FFFFFF",
                  border: `2px solid ${col.color}`,
                  boxShadow: `0 22px 52px ${col.color}22`,
                  padding: "28px",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                }}
              >
                <div>
                  <div
                    style={{
                      display: "inline-block",
                      padding: "6px 14px",
                      borderRadius: 10,
                      background: `${col.color}18`,
                      color: col.color,
                      fontFamily: FONT_MONO,
                      fontSize: 15,
                      fontWeight: 800,
                    }}
                  >
                    ⎇ {col.branch}
                  </div>
                  <div style={{ fontSize: 32, fontWeight: 900, color: COLORS.ink, marginTop: 14 }}>
                    {col.agent}
                  </div>
                </div>

                <div
                  style={{
                    padding: "20px",
                    borderRadius: 16,
                    background: "#0F172A",
                    fontFamily: FONT_MONO,
                    fontSize: 16,
                    lineHeight: 1.9,
                    color: "#E2E8F0",
                  }}
                >
                  {col.lines.map((l) => (
                    <div key={l} style={{ color: l.startsWith("✓") ? "#34D399" : l.startsWith("+") ? "#7DD3FC" : "#E2E8F0" }}>
                      {l}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Bottom Impact Stamp: ZERO-CONFLICT MERGE */}
          <div
            style={{
              marginTop: 36,
              display: "flex",
              justifyContent: "center",
              opacity: mergePop,
              transform: `scale(${interpolate(mergePop, [0, 1], [1.5, 1])})`,
            }}
          >
            <div
              style={{
                padding: "18px 46px",
                borderRadius: 999,
                background: "linear-gradient(90deg, #0F172A 0%, #064E3B 50%, #0F172A 100%)",
                border: "2px solid #34D399",
                boxShadow: "0 18px 50px rgba(16,185,129,0.35)",
                color: "#FFFFFF",
                fontFamily: FONT_MONO,
                fontSize: 26,
                fontWeight: 900,
                letterSpacing: "0.08em",
              }}
            >
              ✓ ZERO-CONFLICT MERGE ➔ main · JSONL 全链路可溯源
            </div>
          </div>
        </AbsoluteFill>

        {/* Glowing Vertical Optical Laser Scanner Blade */}
        {scanPct < 101 && (
          <div
            style={{
              position: "absolute",
              left: scanX - 5,
              top: 0,
              bottom: 0,
              width: 10,
              background: "linear-gradient(180deg, #34D399, #FFFFFF, #38BDF8, #818CF8)",
              boxShadow: "0 0 40px #38BDF8, 0 0 90px #10B981",
              zIndex: 40,
            }}
          />
        )}
      </CameraRig>

      <SpeedStreaks intensity={whipIn * 0.9} direction="vertical" color="#34D399" />
      <FlashOverlay opacity={outFlash} />
    </AbsoluteFill>
  );
};
