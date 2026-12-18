import React from "react";
import { AbsoluteFill, interpolate } from "remotion";
import { FONT_MONO } from "../theme";

/**
 * Beat pulse helper for 128 BPM @ 30fps (14.0625 frames per beat).
 * Returns a snappy 1 -> 0 decay curve on every beat.
 */
export const beatPulse = (frame: number, bpm = 128, fps = 30): number => {
  const framesPerBeat = (60 / bpm) * fps;
  const phase = ((frame % framesPerBeat) + framesPerBeat) % framesPerBeat;
  return Math.exp(-phase * 0.42);
};

/**
 * Deterministic high-frequency micro-shake for bass-drop impacts.
 */
export const impactShake = (
  frame: number,
  hitFrame: number,
  strength = 16,
  decayFrames = 12
): { x: number; y: number; rot: number } => {
  const dt = frame - hitFrame;
  if (dt < 0 || dt > decayFrames) return { x: 0, y: 0, rot: 0 };
  const amp = strength * Math.pow(1 - dt / decayFrames, 2);
  return {
    x: Math.sin(dt * 21.7) * amp,
    y: Math.cos(dt * 17.3) * amp * 0.8,
    rot: Math.sin(dt * 13.1) * (amp * 0.08),
  };
};

interface CameraRigProps {
  children: React.ReactNode;
  scale?: number;
  x?: number;
  y?: number;
  rotateX?: number;
  rotateY?: number;
  rotateZ?: number;
  blurX?: number;
  blurY?: number;
  perspective?: number;
  filterId?: string;
}

/**
 * 3D Perspective Camera Rig with optional SVG directional motion blur (for Whip-Pans).
 */
export const CameraRig: React.FC<CameraRigProps> = ({
  children,
  scale = 1,
  x = 0,
  y = 0,
  rotateX = 0,
  rotateY = 0,
  rotateZ = 0,
  blurX = 0,
  blurY = 0,
  perspective = 1400,
  filterId = "camMotionBlur",
}) => {
  const hasBlur = blurX > 0.4 || blurY > 0.4;
  return (
    <AbsoluteFill
      style={{
        perspective,
        perspectiveOrigin: "50% 50%",
        overflow: "hidden",
      }}
    >
      {hasBlur && (
        <svg width="0" height="0" style={{ position: "absolute" }}>
          <defs>
            <filter id={filterId}>
              <feGaussianBlur in="SourceGraphic" stdDeviation={`${blurX.toFixed(1)} ${blurY.toFixed(1)}`} />
            </filter>
          </defs>
        </svg>
      )}
      <AbsoluteFill
        style={{
          transformStyle: "preserve-3d",
          transform: `translate3d(${x}px, ${y}px, 0) scale(${scale}) rotateX(${rotateX}deg) rotateY(${rotateY}deg) rotateZ(${rotateZ}deg)`,
          filter: hasBlur ? `url(#${filterId})` : undefined,
        }}
      >
        {children}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

interface FlashOverlayProps {
  opacity: number;
  color?: string;
}

export const FlashOverlay: React.FC<FlashOverlayProps> = ({
  opacity,
  color = "rgba(224, 242, 254, 1)",
}) => {
  if (opacity <= 0.005) return null;
  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(circle at 50% 50%, #FFFFFF 0%, ${color} 55%, rgba(16,185,129,0.4) 100%)`,
        opacity: Math.min(1, opacity),
        pointerEvents: "none",
        zIndex: 50,
      }}
    />
  );
};

interface AnamorphicFlareProps {
  y?: number;
  opacity?: number;
  scaleX?: number;
  color?: string;
}

export const AnamorphicFlare: React.FC<AnamorphicFlareProps> = ({
  y = 540,
  opacity = 0.85,
  scaleX = 1,
  color = "#38BDF8",
}) => {
  if (opacity <= 0.01) return null;
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top: y - 3,
        height: 6,
        background: `linear-gradient(90deg, transparent 0%, ${color} 22%, #FFFFFF 50%, #34D399 78%, transparent 100%)`,
        boxShadow: `0 0 32px ${color}, 0 0 80px ${color}`,
        transform: `scaleX(${scaleX})`,
        opacity,
        pointerEvents: "none",
        zIndex: 35,
      }}
    />
  );
};

interface ChromaticTextProps {
  text: string;
  fontSize: number;
  offset: number;
  color?: string;
  fontFamily?: string;
  letterSpacing?: string;
}

export const ChromaticText: React.FC<ChromaticTextProps> = ({
  text,
  fontSize,
  offset,
  color = "#FFFFFF",
  fontFamily,
  letterSpacing = "-0.03em",
}) => {
  return (
    <div style={{ position: "relative", display: "inline-block" }}>
      {offset > 0.3 && (
        <>
          <div
            style={{
              position: "absolute",
              inset: 0,
              transform: `translateX(${-offset}px)`,
              color: "#FF2A5F",
              opacity: 0.78,
              fontSize,
              fontWeight: 900,
              fontFamily,
              letterSpacing,
              mixBlendMode: "screen",
              pointerEvents: "none",
            }}
          >
            {text}
          </div>
          <div
            style={{
              position: "absolute",
              inset: 0,
              transform: `translateX(${offset}px)`,
              color: "#00F0FF",
              opacity: 0.78,
              fontSize,
              fontWeight: 900,
              fontFamily,
              letterSpacing,
              mixBlendMode: "screen",
              pointerEvents: "none",
            }}
          >
            {text}
          </div>
        </>
      )}
      <div
        style={{
          position: "relative",
          color,
          fontSize,
          fontWeight: 900,
          fontFamily,
          letterSpacing,
        }}
      >
        {text}
      </div>
    </div>
  );
};

interface SpeedStreaksProps {
  intensity: number;
  direction?: "horizontal" | "vertical";
  color?: string;
}

export const SpeedStreaks: React.FC<SpeedStreaksProps> = ({
  intensity,
  direction = "horizontal",
  color = "#38BDF8",
}) => {
  if (intensity <= 0.02) return null;
  const lines = [12, 24, 38, 52, 66, 78, 89];
  return (
    <AbsoluteFill style={{ pointerEvents: "none", zIndex: 40, opacity: intensity }}>
      {lines.map((pos, i) =>
        direction === "horizontal" ? (
          <div
            key={i}
            style={{
              position: "absolute",
              top: `${pos}%`,
              left: 0,
              right: 0,
              height: i % 2 === 0 ? 3 : 2,
              background: `linear-gradient(90deg, transparent, ${color}, #FFFFFF, transparent)`,
              opacity: 0.55 + (i % 3) * 0.15,
            }}
          />
        ) : (
          <div
            key={i}
            style={{
              position: "absolute",
              left: `${pos}%`,
              top: 0,
              bottom: 0,
              width: i % 2 === 0 ? 3 : 2,
              background: `linear-gradient(180deg, transparent, ${color}, #FFFFFF, transparent)`,
              opacity: 0.55 + (i % 3) * 0.15,
            }}
          />
        )
      )}
    </AbsoluteFill>
  );
};

/**
 * Subtle Cinema Letterbox + Minimal HUD Viewfinder + Progress Bar
 */
export const CinemaFrameHUD: React.FC<{ frame: number; totalFrames: number; lightBg?: boolean }> = ({
  frame,
  totalFrames,
  lightBg = false,
}) => {
  const secs = (frame / 30).toFixed(2).padStart(5, "0");
  const pct = interpolate(frame, [0, totalFrames], [0, 100], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const hudColor = lightBg ? "rgba(15,23,42,0.45)" : "rgba(226,232,240,0.45)";

  return (
    <AbsoluteFill style={{ pointerEvents: "none", zIndex: 60 }}>
      {/* Subtle Top & Bottom Cinema Letterbox Hairlines */}
      <div
        style={{
          position: "absolute",
          top: 22,
          left: 34,
          right: 34,
          display: "flex",
          justifyContent: "space-between",
          fontFamily: FONT_MONO,
          fontSize: 13,
          fontWeight: 700,
          letterSpacing: "0.12em",
          color: hudColor,
        }}
      >
        <span>PHASOR // ACP v1.0</span>
        <span>REC ● {secs}s</span>
      </div>

      {/* Bottom Optical Timeline Bar */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: 4,
          background: lightBg ? "rgba(15,23,42,0.10)" : "rgba(255,255,255,0.10)",
        }}
      >
        <div
          style={{
            width: `${pct}%`,
            height: "100%",
            background: "linear-gradient(90deg, #10B981, #0EA5E9, #6366F1)",
            boxShadow: "0 0 14px rgba(56,189,248,0.8)",
          }}
        />
      </div>
    </AbsoluteFill>
  );
};
