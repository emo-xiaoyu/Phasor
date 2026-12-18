import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { clamp, easeOutQuint } from "../theme";

export const Card3D: React.FC<{
  durationFrames: number;
  enterDir?: 1 | -1;
  width?: number;
  height?: number;
  background?: string;
  children: React.ReactNode;
}> = ({
  durationFrames,
  enterDir = 1,
  width = 1000,
  height = 1090,
  background = "#F5F6F8",
  children,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const dur = durationFrames / fps;

  const pin = easeOutQuint(t / 0.52);
  const pout = clamp((t - (dur - 0.24)) / 0.24);
  const ry = (1 - pin) * (-22 * enterDir) + pout * (24 * enterDir) + Math.sin(t * 1.3) * 2.4 * enterDir;
  const rx = (1 - pin) * 10 + 2.4 - Math.cos(t * 1.1) * 1.2;
  const tx = (1 - pin) * (240 * enterDir) - pout * (260 * enterDir);
  const floatY = Math.sin(t * 1.8) * 6;
  const blurPx = (1 - pin) * 5 + pout * 7;
  const glareX = -55 + ((t * 36) % 175);

  return (
    <div
      style={{
        position: "relative",
        width,
        height,
        borderRadius: 28,
        background,
        border: "1.5px solid rgba(255,255,255,0.24)",
        boxShadow:
          "0 54px 130px rgba(0,0,0,0.88), 0 0 0 1px rgba(255,255,255,0.08) inset, 0 0 90px rgba(14,165,233,0.18)",
        overflow: "hidden",
        transform: `translate3d(${tx}px, ${floatY}px, 0) rotateY(${ry}deg) rotateX(${rx}deg) scale(${0.88 + 0.12 * pin})`,
        filter: blurPx > 0.2 ? `blur(${blurPx.toFixed(1)}px)` : undefined,
        opacity: clamp(t / 0.16) * (1 - pout * 0.6),
      }}
    >
      {children}
      {/* Sweeping Specular Glass Glare */}
      <div
        style={{
          position: "absolute",
          inset: "-40%",
          pointerEvents: "none",
          zIndex: 60,
          background:
            "linear-gradient(118deg, transparent 43%, rgba(255,255,255,0.12) 49%, rgba(255,255,255,0.02) 54%, transparent 60%)",
          transform: `translateX(${glareX}%)`,
        }}
      />
    </div>
  );
};
