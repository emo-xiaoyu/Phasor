import React from "react";
import { AbsoluteFill, Audio, interpolate, Sequence, staticFile, useCurrentFrame } from "remotion";
import { Scene1Opening } from "./Scene1Opening";
import { Scene2Engines } from "./Scene2Engines";
import { Scene3Orchestration } from "./Scene3Orchestration";
import { Scene4CanvasWorktree } from "./Scene4CanvasWorktree";
import { Scene5PreviewMcp } from "./Scene5PreviewMcp";
import { Scene6Finale } from "./Scene6Finale";

/**
 * 100% Pure-Code 50-second (1500 frames @ 30fps, 1920x1080) Promotional Video for Phasor.
 * Zero external video clips, zero static screenshots — every visual element and audio wave
 * is procedurally generated in code.
 */
const SCENES = [
  { id: "opening", from: 0, duration: 210, Component: Scene1Opening },
  { id: "engines", from: 210, duration: 240, Component: Scene2Engines },
  { id: "orchestration", from: 450, duration: 300, Component: Scene3Orchestration },
  { id: "canvas", from: 750, duration: 270, Component: Scene4CanvasWorktree },
  { id: "preview-mcp", from: 1020, duration: 240, Component: Scene5PreviewMcp },
  { id: "finale", from: 1260, duration: 240, Component: Scene6Finale },
] as const;

const FADE_FRAMES = 12;

export const PhasorPureCodePromo: React.FC = () => {
  const frame = useCurrentFrame();
  const totalFrames = 1500;
  const progressPct = Math.min(100, (frame / totalFrames) * 100);

  return (
    <AbsoluteFill style={{ backgroundColor: "#04060C" }}>
      <Audio src={staticFile("pure_promo_bgm.wav")} volume={0.85} />

      {SCENES.map(({ id, from, duration, Component }, idx) => {
        const localFrame = frame - from;
        const fadeIn =
          idx === 0
            ? 1
            : interpolate(localFrame, [0, FADE_FRAMES], [0, 1], {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
              });
        const fadeOut =
          idx === SCENES.length - 1
            ? 1
            : interpolate(localFrame, [duration - FADE_FRAMES, duration], [1, 0], {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
              });

        return (
          <Sequence key={id} from={from} durationInFrames={duration}>
            <AbsoluteFill style={{ opacity: Math.min(fadeIn, fadeOut) }}>
              <Component />
            </AbsoluteFill>
          </Sequence>
        );
      })}

      {/* Minimal Optical Timeline Progress Hairline */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: 5,
          background: "rgba(15, 23, 42, 0.14)",
          zIndex: 20,
        }}
      >
        <div
          style={{
            width: `${progressPct}%`,
            height: "100%",
            background: "linear-gradient(90deg, #10B981 0%, #0EA5E9 55%, #6366F1 100%)",
            boxShadow: "0 0 12px rgba(14,165,233,0.7)",
          }}
        />
      </div>
    </AbsoluteFill>
  );
};
