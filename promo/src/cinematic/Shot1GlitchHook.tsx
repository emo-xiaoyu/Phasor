import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS, FONT_MONO, FONT_SANS, SPRING_SNAPPY } from "../theme";
import { AnamorphicFlare, CameraRig, ChromaticText, FlashOverlay, impactShake } from "./CameraFX";

/**
 * SHOT 1 (0.0s - 3.5s, 105 frames):
 * Ultra-fast Douyin 3-second Hook:
 *   f0..22  : Macro 3D Glitch — "429 RATE LIMIT"
 *   f22..44 : Macro 3D Glitch — "GIT MERGE CONFLICT"
 *   f44..66 : Macro 3D Glitch — "10 TERMINALS · CONTEXT LOST"
 *   f66..105: Giant Kinetic Slam "够了。" + Diagonal Laser Blade Slice -> White Flash
 */
export const Shot1GlitchHook: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const cutIdx = frame < 22 ? 0 : frame < 44 ? 1 : frame < 66 ? 2 : 3;
  const hitFrames = [0, 22, 44, 66];
  const localF = frame - hitFrames[cutIdx];
  const shake = impactShake(frame, hitFrames[cutIdx], cutIdx === 3 ? 22 : 16, 10);

  const glitchOffset = interpolate(localF, [0, 4, 10], [18, 10, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Diagonal Laser Slice sweeps across f84..104
  const sliceProg = interpolate(frame, [82, 102], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const endFlash = interpolate(frame, [95, 104], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const slamScale = spring({
    frame: Math.max(0, localF),
    fps,
    config: { damping: 12, stiffness: 280, mass: 0.7 },
  });

  const bgTint =
    cutIdx === 0
      ? "radial-gradient(circle at 50% 50%, rgba(239,68,68,0.28) 0%, #05070D 68%)"
      : cutIdx === 1
      ? "radial-gradient(circle at 50% 50%, rgba(249,115,22,0.26) 0%, #05070D 68%)"
      : cutIdx === 2
      ? "radial-gradient(circle at 50% 50%, rgba(99,102,241,0.24) 0%, #05070D 68%)"
      : "#04060C";

  return (
    <AbsoluteFill style={{ background: bgTint, fontFamily: FONT_SANS, overflow: "hidden" }}>
      {/* Scanline overlay */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          backgroundImage:
            "repeating-linear-gradient(0deg, rgba(255,255,255,0.035) 0px, rgba(255,255,255,0.035) 1px, transparent 1px, transparent 4px)",
          pointerEvents: "none",
          zIndex: 20,
        }}
      />

      <CameraRig
        scale={interpolate(localF, [0, 22], [1.14, 1.0], { extrapolateRight: "clamp" })}
        x={shake.x}
        y={shake.y}
        rotateX={cutIdx === 0 ? 12 : cutIdx === 1 ? -10 : cutIdx === 2 ? 8 : 0}
        rotateY={cutIdx === 0 ? -14 : cutIdx === 1 ? 15 : cutIdx === 2 ? -10 : 0}
        rotateZ={shake.rot + (cutIdx === 1 ? -2 : cutIdx === 0 ? 1.5 : 0)}
      >
        {cutIdx === 0 && (
          <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
            <div
              style={{
                padding: "36px 56px",
                borderRadius: 24,
                background: "rgba(15,23,42,0.92)",
                border: "2px solid rgba(239,68,68,0.7)",
                boxShadow: "0 30px 90px rgba(239,68,68,0.28)",
                textAlign: "center",
              }}
            >
              <div style={{ fontFamily: FONT_MONO, fontSize: 24, color: "#FCA5A5", letterSpacing: "0.2em" }}>
                CLAUDE / CODEX / GEMINI · TERMINAL #07
              </div>
              <div style={{ marginTop: 14 }}>
                <ChromaticText
                  text="429 RATE LIMIT"
                  fontSize={124}
                  offset={glitchOffset}
                  color="#F87171"
                  fontFamily={FONT_MONO}
                />
              </div>
              <div style={{ fontSize: 34, fontWeight: 700, color: "#E2E8F0", marginTop: 10 }}>
                额度耗尽 · 手动切号 · 任务中断
              </div>
            </div>
          </AbsoluteFill>
        )}

        {cutIdx === 1 && (
          <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
            <div
              style={{
                padding: "36px 56px",
                borderRadius: 24,
                background: "rgba(15,23,42,0.92)",
                border: "2px solid rgba(249,115,22,0.7)",
                boxShadow: "0 30px 90px rgba(249,115,22,0.28)",
                textAlign: "center",
              }}
            >
              <div style={{ fontFamily: FONT_MONO, fontSize: 22, color: "#FDBA74", letterSpacing: "0.14em" }}>
                &lt;&lt;&lt;&lt;&lt;&lt;&lt; HEAD // AGENT_A OVERWROTE AGENT_B
              </div>
              <div style={{ marginTop: 14 }}>
                <ChromaticText
                  text="MERGE CONFLICT"
                  fontSize={118}
                  offset={glitchOffset}
                  color="#FB923C"
                  fontFamily={FONT_MONO}
                />
              </div>
              <div style={{ fontSize: 34, fontWeight: 700, color: "#E2E8F0", marginTop: 10 }}>
                多 Agent 裸奔写代码 · 互相覆盖崩溃
              </div>
            </div>
          </AbsoluteFill>
        )}

        {cutIdx === 2 && (
          <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
            <div
              style={{
                padding: "36px 56px",
                borderRadius: 24,
                background: "rgba(15,23,42,0.92)",
                border: "2px solid rgba(129,140,248,0.7)",
                boxShadow: "0 30px 90px rgba(99,102,241,0.28)",
                textAlign: "center",
              }}
            >
              <div style={{ fontFamily: FONT_MONO, fontSize: 24, color: "#C7D2FE", letterSpacing: "0.18em" }}>
                COPY ➔ PASTE ➔ REPEAT × 10 WINDOWS
              </div>
              <div style={{ marginTop: 14 }}>
                <ChromaticText
                  text="CONTEXT LOST"
                  fontSize={124}
                  offset={glitchOffset}
                  color="#A5B4FC"
                  fontFamily={FONT_MONO}
                />
              </div>
              <div style={{ fontSize: 34, fontWeight: 700, color: "#E2E8F0", marginTop: 10 }}>
                十个窗口来回复制 · 你在给 AI 当搬运工？
              </div>
            </div>
          </AbsoluteFill>
        )}

        {cutIdx === 3 && (
          <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
            <div
              style={{
                transform: `scale(${interpolate(slamScale, [0, 1], [1.6, 1])})`,
                textAlign: "center",
              }}
            >
              <ChromaticText
                text="该 终 结 混 乱 了"
                fontSize={118}
                offset={glitchOffset * 1.1}
                color="#FFFFFF"
                letterSpacing="0.08em"
              />
              <div
                style={{
                  marginTop: 18,
                  fontFamily: FONT_MONO,
                  fontSize: 28,
                  color: COLORS.cyanGlow,
                  letterSpacing: "0.35em",
                  fontWeight: 700,
                }}
              >
                INITIATING PHASE-LOCK
              </div>
            </div>
          </AbsoluteFill>
        )}
      </CameraRig>

      {/* Diagonal Optical Laser Blade Slicing Chaos Open */}
      {sliceProg > 0 && (
        <div
          style={{
            position: "absolute",
            left: -400,
            top: interpolate(sliceProg, [0, 1], [1180, -180]),
            width: 2800,
            height: interpolate(sliceProg, [0, 0.7, 1], [12, 34, 180]),
            background: "linear-gradient(90deg, #10B981, #FFFFFF, #0EA5E9, #6366F1)",
            boxShadow: "0 0 80px #38BDF8, 0 0 180px #10B981",
            transform: "rotate(-18deg)",
            zIndex: 45,
          }}
        />
      )}

      <AnamorphicFlare y={540} opacity={sliceProg * 0.9} scaleX={0.4 + sliceProg * 1.2} />
      <FlashOverlay opacity={endFlash} />
    </AbsoluteFill>
  );
};
