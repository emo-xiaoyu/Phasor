import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS, FONT_MONO, FONT_SANS, SPRING_LUXURY, SPRING_SNAPPY } from "../theme";
import { PhasorOrb } from "../purecode/PhasorOrb";
import { beatPulse, CameraRig, FlashOverlay, SpeedStreaks } from "./CameraFX";

/**
 * SHOT 4 (15.5s - 24.5s, 270 frames):
 * Match-Cut emerges from Antigravity core -> Dynamic Camera-Follow Tracking Shot:
 *   f0..75   : Tight zoom on Antigravity firing twin optical lasers
 *   f75..150 : Camera tracks right across OMP + CodeBuddy -> converging into Claude Code
 *   f150..252: Camera pulls back in 3D tilt as Right Detail Drawer snaps in with +142 -28 Diff
 *   f252..270: Vertical Whip-Pan Up out!
 */
export const Shot4DagTracking: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const flashIn = interpolate(frame, [0, 12], [0.95, 0], { extrapolateRight: "clamp" });
  const pulse = beatPulse(frame, 128, fps);

  // Camera Choreography (Dynamic Tracking Pan & Zoom)
  const camScale = interpolate(frame, [0, 60, 130, 185, 250], [1.58, 1.42, 1.24, 0.98, 1.0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const camX = interpolate(frame, [0, 65, 135, 185], [460, 140, -180, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const camRotY = interpolate(frame, [0, 75, 155, 210], [14, 4, -8, 6], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const camRotX = interpolate(frame, [0, 120, 200], [8, 4, 2], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Vertical Whip-Pan Up Exit (f252..270)
  const whipOut = interpolate(frame, [252, 270], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const whipEase = whipOut * whipOut * whipOut;
  const whipY = interpolate(whipEase, [0, 1], [0, -1200]);
  const whipBlurY = interpolate(whipEase, [0, 0.35, 1], [0, 26, 52]);

  // Optical Fiber Progress
  const fiber1 = interpolate(frame, [16, 60], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const ompPct = interpolate(frame, [45, 108], [0, 100], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const cbPct = interpolate(frame, [52, 114], [0, 100], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const fiber2 = interpolate(frame, [104, 142], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const claudePct = interpolate(frame, [128, 184], [0, 100], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const wakeArc = interpolate(frame, [176, 204], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  const drawerPop = spring({ frame: Math.max(0, frame - 164), fps, config: SPRING_LUXURY });
  const stampPop = spring({ frame: Math.max(0, frame - 196), fps, config: SPRING_SNAPPY });

  const pkt1 = (frame % 28) / 28;
  const pkt2 = ((frame + 14) % 28) / 28;

  return (
    <AbsoluteFill
      style={{
        background: "linear-gradient(155deg, #060A14 0%, #0B1222 55%, #07131E 100%)",
        fontFamily: FONT_SANS,
        overflow: "hidden",
      }}
    >
      {/* Subtle Top Floating Label */}
      <div
        style={{
          position: "absolute",
          top: 52,
          left: 64,
          right: 64,
          zIndex: 25,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          opacity: 1 - whipEase,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <span
            style={{
              padding: "8px 18px",
              borderRadius: 99,
              background: "rgba(14,165,233,0.18)",
              border: "1px solid rgba(56,189,248,0.5)",
              color: "#7DD3FC",
              fontFamily: FONT_MONO,
              fontSize: 16,
              fontWeight: 800,
            }}
          >
            DIAMOND DAG · 先并后串光学汇聚
          </span>
          <span style={{ fontSize: 34, fontWeight: 900, color: "#FFFFFF" }}>
            像一支战队，自动分工与合流
          </span>
        </div>
        <div style={{ fontFamily: FONT_MONO, fontSize: 16, color: "#34D399", fontWeight: 700 }}>
          PARALLEL ➔ CONVERGE ➔ AUTO-WAKEUP
        </div>
      </div>

      {/* 3D Camera Tracking Stage */}
      <CameraRig
        scale={camScale + pulse * 0.012}
        x={camX}
        y={whipY}
        rotateX={camRotX}
        rotateY={camRotY}
        blurY={whipBlurY}
        filterId="shot4Blur"
      >
        <div style={{ position: "relative", width: 1920, height: 1080 }}>
          {/* Luminous SVG Optical Fibers */}
          <svg width="1920" height="1080" style={{ position: "absolute", inset: 0 }}>
            <defs>
              <linearGradient id="c4Cyan" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#38BDF8" />
                <stop offset="100%" stopColor="#818CF8" />
              </linearGradient>
              <linearGradient id="c4Green" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#34D399" />
                <stop offset="100%" stopColor="#14B8A6" />
              </linearGradient>
              <linearGradient id="c4Orange" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#818CF8" />
                <stop offset="100%" stopColor="#FB923C" />
              </linearGradient>
            </defs>

            {/* Coordinator -> OMP */}
            <path
              d="M 335 540 C 445 540, 445 315, 555 315"
              fill="none"
              stroke="url(#c4Cyan)"
              strokeWidth="6"
              strokeDasharray="420"
              strokeDashoffset={420 * (1 - fiber1)}
              style={{ filter: "drop-shadow(0 0 12px #38BDF8)" }}
            />
            {fiber1 > 0.5 && ompPct < 100 && (
              <circle
                cx={interpolate(pkt1, [0, 1], [335, 555])}
                cy={interpolate(pkt1, [0, 0.5, 1], [540, 425, 315])}
                r="9"
                fill="#FFFFFF"
                style={{ filter: "drop-shadow(0 0 14px #38BDF8)" }}
              />
            )}

            {/* Coordinator -> CodeBuddy */}
            <path
              d="M 335 540 C 445 540, 445 765, 555 765"
              fill="none"
              stroke="url(#c4Green)"
              strokeWidth="6"
              strokeDasharray="420"
              strokeDashoffset={420 * (1 - fiber1)}
              style={{ filter: "drop-shadow(0 0 12px #34D399)" }}
            />
            {fiber1 > 0.5 && cbPct < 100 && (
              <circle
                cx={interpolate(pkt2, [0, 1], [335, 555])}
                cy={interpolate(pkt2, [0, 0.5, 1], [540, 655, 765])}
                r="9"
                fill="#FFFFFF"
                style={{ filter: "drop-shadow(0 0 14px #34D399)" }}
              />
            )}

            {/* OMP & CodeBuddy -> Claude Code */}
            <path
              d="M 905 315 C 985 315, 985 540, 1055 540"
              fill="none"
              stroke="url(#c4Orange)"
              strokeWidth="6"
              strokeDasharray="340"
              strokeDashoffset={340 * (1 - fiber2)}
              style={{ filter: "drop-shadow(0 0 12px #FB923C)" }}
            />
            <path
              d="M 905 765 C 985 765, 985 540, 1055 540"
              fill="none"
              stroke="url(#c4Orange)"
              strokeWidth="6"
              strokeDasharray="340"
              strokeDashoffset={340 * (1 - fiber2)}
              style={{ filter: "drop-shadow(0 0 12px #FB923C)" }}
            />

            {/* Return Auto-Wakeup Optical Arc */}
            <path
              d="M 1215 655 C 1215 940, 200 940, 200 685"
              fill="none"
              stroke="#34D399"
              strokeWidth="4.5"
              strokeDasharray="12 8"
              opacity={wakeArc}
              style={{ filter: "drop-shadow(0 0 12px #10B981)" }}
            />
          </svg>

          {/* Coordinator: Antigravity */}
          <div
            style={{
              position: "absolute",
              left: 72,
              top: 390,
              width: 265,
              padding: "26px 22px",
              borderRadius: 26,
              background: "rgba(15, 23, 42, 0.88)",
              border: "2px solid #38BDF8",
              boxShadow: "0 24px 64px rgba(14,165,233,0.38)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              color: "#FFFFFF",
            }}
          >
            <PhasorOrb size={96} frame={frame * 1.5} glow={1.2} variant="dark" />
            <div style={{ fontSize: 26, fontWeight: 900, marginTop: 14 }}>Antigravity</div>
            <div style={{ fontFamily: FONT_MONO, fontSize: 14, color: "#7DD3FC", marginTop: 4 }}>
              主控总调度 · agy
            </div>
            <div
              style={{
                marginTop: 14,
                padding: "6px 14px",
                borderRadius: 99,
                background: wakeArc > 0.5 ? "rgba(16,185,129,0.25)" : "rgba(56,189,248,0.2)",
                color: wakeArc > 0.5 ? "#6EE7B7" : "#7DD3FC",
                fontSize: 13,
                fontWeight: 800,
                fontFamily: FONT_MONO,
              }}
            >
              {wakeArc > 0.5 ? "✓ AUTO-WOKEN" : "● DISPATCHING"}
            </div>
          </div>

          {/* Stage 1A: OMP */}
          <div
            style={{
              position: "absolute",
              left: 555,
              top: 210,
              width: 350,
              padding: "24px",
              borderRadius: 22,
              background: "rgba(15, 23, 42, 0.88)",
              border: ompPct >= 100 ? "2px solid #34D399" : "2px solid #818CF8",
              boxShadow: "0 20px 50px rgba(99,102,241,0.25)",
              color: "#FFFFFF",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", fontFamily: FONT_MONO, fontSize: 13 }}>
              <span style={{ color: "#A5B4FC", fontWeight: 800 }}>STAGE 1 · PARALLEL</span>
              <span style={{ color: "#34D399", fontWeight: 800 }}>{Math.round(ompPct)}%</span>
            </div>
            <div style={{ fontSize: 28, fontWeight: 900, marginTop: 8 }}>OMP · 后端核查</div>
            <div style={{ fontSize: 15, color: "#94A3B8", marginTop: 6 }}>ACP 队列并发锁分析与重构</div>
            <div style={{ height: 8, borderRadius: 99, background: "rgba(255,255,255,0.12)", marginTop: 16, overflow: "hidden" }}>
              <div style={{ width: `${ompPct}%`, height: "100%", background: "linear-gradient(90deg, #818CF8, #34D399)" }} />
            </div>
          </div>

          {/* Stage 1B: CodeBuddy */}
          <div
            style={{
              position: "absolute",
              left: 555,
              top: 660,
              width: 350,
              padding: "24px",
              borderRadius: 22,
              background: "rgba(15, 23, 42, 0.88)",
              border: cbPct >= 100 ? "2px solid #34D399" : "2px solid #2DD4BF",
              boxShadow: "0 20px 50px rgba(20,184,166,0.25)",
              color: "#FFFFFF",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", fontFamily: FONT_MONO, fontSize: 13 }}>
              <span style={{ color: "#5EEAD4", fontWeight: 800 }}>STAGE 1 · PARALLEL</span>
              <span style={{ color: "#34D399", fontWeight: 800 }}>{Math.round(cbPct)}%</span>
            </div>
            <div style={{ fontSize: 28, fontWeight: 900, marginTop: 8 }}>CodeBuddy · 前端核查</div>
            <div style={{ fontSize: 15, color: "#94A3B8", marginTop: 6 }}>光学曲线与 60fps 流式渲染优化</div>
            <div style={{ height: 8, borderRadius: 99, background: "rgba(255,255,255,0.12)", marginTop: 16, overflow: "hidden" }}>
              <div style={{ width: `${cbPct}%`, height: "100%", background: "linear-gradient(90deg, #14B8A6, #34D399)" }} />
            </div>
          </div>

          {/* Stage 2: Claude Code */}
          <div
            style={{
              position: "absolute",
              left: 1055,
              top: 430,
              width: 325,
              padding: "24px",
              borderRadius: 22,
              background: "rgba(15, 23, 42, 0.92)",
              border: claudePct >= 100 ? "2px solid #34D399" : "2px solid #FB923C",
              boxShadow: "0 24px 60px rgba(249,115,22,0.28)",
              color: "#FFFFFF",
              opacity: interpolate(fiber2, [0, 0.4], [0.35, 1], { extrapolateRight: "clamp" }),
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", fontFamily: FONT_MONO, fontSize: 13 }}>
              <span style={{ color: "#FDBA74", fontWeight: 800 }}>STAGE 2 · CONVERGE</span>
              <span style={{ color: "#34D399", fontWeight: 800 }}>{Math.round(claudePct)}%</span>
            </div>
            <div style={{ fontSize: 28, fontWeight: 900, marginTop: 8 }}>Claude Code</div>
            <div style={{ fontSize: 15, color: "#94A3B8", marginTop: 6 }}>交叉审查汇聚 · 输出修复补丁</div>
            <div style={{ height: 8, borderRadius: 99, background: "rgba(255,255,255,0.12)", marginTop: 16, overflow: "hidden" }}>
              <div style={{ width: `${claudePct}%`, height: "100%", background: "linear-gradient(90deg, #FB923C, #34D399)" }} />
            </div>
          </div>

          {/* Floating 3D Right Detail Drawer (Snaps in on beat!) */}
          <div
            style={{
              position: "absolute",
              right: 54,
              top: 185,
              width: 440,
              borderRadius: 24,
              background: "rgba(255, 255, 255, 0.96)",
              border: "2px solid #38BDF8",
              boxShadow: "0 30px 80px rgba(0,0,0,0.55)",
              padding: "24px",
              color: COLORS.ink,
              opacity: drawerPop,
              transform: `translateX(${interpolate(drawerPop, [0, 1], [220, 0])}px)`,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ fontSize: 20, fontWeight: 900 }}>实时详情抽屉</div>
              <span
                style={{
                  padding: "4px 12px",
                  borderRadius: 8,
                  background: "rgba(16,185,129,0.16)",
                  color: "#059669",
                  fontFamily: FONT_MONO,
                  fontSize: 14,
                  fontWeight: 800,
                }}
              >
                +142 -28
              </span>
            </div>
            <div
              style={{
                marginTop: 14,
                padding: "16px",
                borderRadius: 16,
                background: "#0F172A",
                fontFamily: FONT_MONO,
                fontSize: 14,
                lineHeight: 1.7,
                color: "#CBD5E1",
              }}
            >
              <div style={{ color: "#94A3B8", marginBottom: 8 }}>runtime.ts #L418</div>
              <div style={{ color: "#FCA5A5" }}>- await dispatchSeq(nodes);</div>
              <div style={{ color: "#6EE7B7" }}>+ await Promise.all(</div>
              <div style={{ color: "#6EE7B7" }}>+   nodes.map(runAcpNode)</div>
              <div style={{ color: "#6EE7B7" }}>+ );</div>
            </div>
            <div
              style={{
                marginTop: 16,
                padding: "12px 16px",
                borderRadius: 14,
                background: "linear-gradient(90deg, #10B981, #0EA5E9)",
                color: "#FFFFFF",
                fontFamily: FONT_MONO,
                fontSize: 16,
                fontWeight: 900,
                textAlign: "center",
                transform: `scale(${interpolate(stampPop, [0, 1], [1.4, 1])})`,
                opacity: stampPop,
              }}
            >
              ✓ 48/48 TESTS PASSED · READY
            </div>
          </div>
        </div>
      </CameraRig>

      <SpeedStreaks intensity={whipEase * 0.95} direction="vertical" color="#34D399" />
      <FlashOverlay opacity={flashIn} color="rgba(56,189,248,1)" />
    </AbsoluteFill>
  );
};
