import React from "react";
import { OffthreadVideo, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { FONT_MONO, easeInOutCubic, easeOutQuint } from "../theme";
import { VIBE } from "./VibeFrame";

export const LiveViewport: React.FC<{
  src: string;
  tag: string;
  width?: number;
  height?: number;
  z0?: number;
  z1?: number;
  fx?: number;
  fy?: number;
  holdS?: number;
  zoomS?: number;
  startFrom?: number;
}> = ({
  src,
  tag,
  width = 980,
  height = 980,
  z0 = 1.0,
  z1 = 1.55,
  fx = 0.56,
  fy = 0.46,
  holdS = 1.0,
  zoomS = 1.8,
  startFrom = 0,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;

  const pin = easeOutQuint(t / 0.45);
  const zp = easeInOutCubic((t - holdS) / zoomS);
  const z = z0 + (z1 - z0) * zp;

  // Source clips are 1280x800 (1.6 ratio). At z=1.0 fit full width = width, height = width / 1.6
  const vw = width * z;
  const vh = (width / 1.6) * z;
  let ox = width / 2 - fx * vw;
  let oy = height / 2 - fy * vh;
  if (vw > width) ox = Math.min(0, Math.max(width - vw, ox));
  else ox = (width - vw) / 2;
  if (vh > height) oy = Math.min(0, Math.max(height - vh, oy));
  else oy = (height - vh) / 2;

  return (
    <div
      style={{
        position: "relative",
        width,
        height,
        borderRadius: 24,
        background: "#0B101C",
        border: "1.5px solid rgba(245, 158, 11, 0.42)",
        boxShadow:
          "0 44px 110px rgba(0,0,0,0.86), 0 0 60px rgba(245,158,11,0.12)",
        overflow: "hidden",
        opacity: pin,
        transform: `translateY(${(1 - pin) * 28}px) scale(${0.95 + 0.05 * pin})`,
      }}
    >
      <OffthreadVideo
        src={staticFile(src)}
        startFrom={startFrom}
        muted
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: vw,
          height: vh,
          maxWidth: "none",
          maxHeight: "none",
          transform: `translate3d(${ox}px, ${oy}px, 0)`,
        }}
      />

      {/* Editorial Live Telemetry Chip */}
      <div
        style={{
          position: "absolute",
          top: 18,
          left: 18,
          padding: "7px 16px",
          borderRadius: 999,
          background: "rgba(7, 9, 15, 0.86)",
          border: "1px solid rgba(245, 158, 11, 0.45)",
          fontFamily: FONT_MONO,
          fontSize: 16,
          fontWeight: 700,
          color: VIBE.amberLight,
          display: "flex",
          alignItems: "center",
          gap: 8,
          zIndex: 10,
        }}
      >
        <span
          style={{
            width: 8,
            height: 8,
            borderRadius: "50%",
            background: VIBE.emerald,
            boxShadow: `0 0 10px ${VIBE.emerald}`,
          }}
        />
        <span>{tag}</span>
      </div>
    </div>
  );
};
