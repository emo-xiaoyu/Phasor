import React from "react";
import { AbsoluteFill, Audio, Sequence, staticFile, useCurrentFrame } from "remotion";
import { CinemaFrameHUD } from "./CameraFX";
import { Shot1GlitchHook } from "./Shot1GlitchHook";
import { Shot2OrbReveal } from "./Shot2OrbReveal";
import { Shot3EngineMatrix3D } from "./Shot3EngineMatrix3D";
import { Shot4DagTracking } from "./Shot4DagTracking";
import { Shot5LaserScanWipe } from "./Shot5LaserScanWipe";
import { Shot6MontageDrop } from "./Shot6MontageDrop";
import { Shot7CinemaFinale } from "./Shot7CinemaFinale";

/**
 * 42-second (1260 frames @ 30fps, 1920x1080) High-Energy Douyin / Apple-Style
 * Pure-Code Cinematic Promo for Phasor.
 *
 * Features real 3D camera rigs, beat-synced micro-shake, RGB chromatic glitch hooks,
 * directional motion-blurred Whip-Pans, Z-Axis Portal Match Cut, Optical Laser Scan Wipe,
 * 3D Mid-air Card Flip, and 128 BPM SFX-layered procedural soundtrack.
 */
export const PhasorCinematicPromo: React.FC = () => {
  const frame = useCurrentFrame();
  const isLightScene = (frame >= 255 && frame < 465) || (frame >= 810 && frame < 945);

  return (
    <AbsoluteFill style={{ backgroundColor: "#04060C" }}>
      <Audio src={staticFile("cinematic_promo_bgm.wav")} volume={0.9} />

      {/* Shot 1: 0.0s - 3.5s (105f) — 3s Glitch Hook + Laser Blade Slice */}
      <Sequence from={0} durationInFrames={105}>
        <Shot1GlitchHook />
      </Sequence>

      {/* Shot 2: 3.5s - 8.5s (150f) — Macro Zoom-Out Orb Reveal + Whip-Pan Right */}
      <Sequence from={105} durationInFrames={150}>
        <Shot2OrbReveal />
      </Sequence>

      {/* Shot 3: 8.5s - 15.5s (210f) — 3D Isometric Engine Wall Swoop + Z-Dive Match Cut */}
      <Sequence from={255} durationInFrames={210}>
        <Shot3EngineMatrix3D />
      </Sequence>

      {/* Shot 4: 15.5s - 24.5s (270f) — Optical Fiber Camera-Follow DAG Tracking + Vertical Whip-Pan */}
      <Sequence from={465} durationInFrames={270}>
        <Shot4DagTracking />
      </Sequence>

      {/* Shot 5: 24.5s - 31.5s (210f) — Before/After Laser Scan Wipe -> Spatial Canvas & Git Worktree */}
      <Sequence from={735} durationInFrames={210}>
        <Shot5LaserScanWipe />
      </Sequence>

      {/* Shot 6: 31.5s - 37.0s (165f) — 3-Hit Beat-Drop Montage (3D Flip / 47 MCP Burst / 5-in-1 Slam) */}
      <Sequence from={945} durationInFrames={165}>
        <Shot6MontageDrop />
      </Sequence>

      {/* Shot 7: 37.0s - 42.0s (150f) — Slow-Motion Breathing Finale + Brand Chime CTA */}
      <Sequence from={1110} durationInFrames={150}>
        <Shot7CinemaFinale />
      </Sequence>

      <CinemaFrameHUD frame={frame} totalFrames={1260} lightBg={isLightScene} />
    </AbsoluteFill>
  );
};
