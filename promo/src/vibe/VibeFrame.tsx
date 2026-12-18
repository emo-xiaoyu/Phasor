import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { FONT_MONO, FONT_SANS, easeOutQuint } from "../theme";

export const VIBE = {
  bg: "#07090F",
  panel: "#0D121F",
  amber: "#F59E0B",
  amberLight: "#FCD34D",
  cyan: "#38BDF8",
  emerald: "#34D399",
  red: "#F87171",
  ink: "#F8FAFC",
  muted: "#94A3B8",
  line: "rgba(148, 163, 184, 0.16)",
};

export const VibeFrame: React.FC<{
  actLabel: string;
  titleZh: string;
  titleEn: string;
  subZh: React.ReactNode;
  subEn?: string;
  children: React.ReactNode;
}> = ({ actLabel, titleZh, titleEn, subZh, subEn, children }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const p = easeOutQuint(t / 0.55);

  return (
    <AbsoluteFill
      style={{
        backgroundColor: VIBE.bg,
        fontFamily: FONT_SANS,
        color: VIBE.ink,
        overflow: "hidden",
      }}
    >
      {/* Subtle Museum Warm-Amber & Cold-Cyan Atmospheric Glow */}
      <div
        style={{
          position: "absolute",
          width: 820,
          height: 820,
          borderRadius: "50%",
          filter: "blur(150px)",
          top: -220,
          right: -200,
          background: "radial-gradient(circle, rgba(245,158,11,0.16), transparent 68%)",
        }}
      />
      <div
        style={{
          position: "absolute",
          width: 860,
          height: 860,
          borderRadius: "50%",
          filter: "blur(150px)",
          bottom: -240,
          left: -200,
          background: "radial-gradient(circle, rgba(56,189,248,0.15), transparent 68%)",
        }}
      />

      {/* Fine Blueprint Coordinate Grid */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          opacity: 0.25,
          backgroundImage:
            "linear-gradient(rgba(148,163,184,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.08) 1px, transparent 1px)",
          backgroundSize: "54px 54px",
        }}
      />

      {/* Editorial Top Bar */}
      <div
        style={{
          position: "absolute",
          top: 86,
          left: 56,
          right: 56,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          paddingBottom: 18,
          borderBottom: "1px solid rgba(245, 158, 11, 0.28)",
          fontFamily: FONT_MONO,
          fontSize: 18,
          letterSpacing: "0.14em",
          color: VIBE.muted,
          zIndex: 30,
        }}
      >
        <span style={{ color: VIBE.amberLight, fontWeight: 700 }}>
          VIBE CODING 鉴赏 · 《相量的形状》
        </span>
        <span>{actLabel}</span>
      </div>

      {/* Editorial Section Title */}
      <div
        style={{
          position: "absolute",
          top: 156,
          left: 56,
          right: 56,
          zIndex: 30,
          opacity: p,
          transform: `translateY(${(1 - p) * 18}px)`,
        }}
      >
        <div
          style={{
            fontSize: 52,
            fontWeight: 800,
            letterSpacing: "-0.02em",
            color: "#FFFFFF",
            lineHeight: 1.2,
          }}
        >
          {titleZh}
        </div>
        <div
          style={{
            marginTop: 8,
            fontFamily: FONT_MONO,
            fontSize: 19,
            letterSpacing: "0.16em",
            textTransform: "uppercase",
            color: VIBE.cyan,
            opacity: 0.88,
          }}
        >
          {titleEn}
        </div>
      </div>

      {/* Main Canvas / Live Stage (y: 315 .. 1520) */}
      <div
        style={{
          position: "absolute",
          top: 315,
          left: 0,
          right: 0,
          height: 1205,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          zIndex: 20,
        }}
      >
        {children}
      </div>

      {/* Poetic Bilingual Documentary Subtitle */}
      <div
        style={{
          position: "absolute",
          bottom: 148,
          left: 56,
          right: 56,
          textAlign: "center",
          zIndex: 35,
        }}
      >
        <div
          style={{
            fontSize: 38,
            fontWeight: 700,
            lineHeight: 1.42,
            color: "#F8FAFC",
            textShadow: "0 4px 24px rgba(0,0,0,0.92)",
          }}
        >
          {subZh}
        </div>
        {subEn && (
          <div
            style={{
              marginTop: 10,
              fontFamily: FONT_MONO,
              fontSize: 17,
              letterSpacing: "0.08em",
              color: VIBE.muted,
            }}
          >
            {subEn}
          </div>
        )}
      </div>

      {/* Soft Vignette */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
          zIndex: 40,
          background:
            "radial-gradient(circle at 50% 48%, transparent 56%, rgba(4,6,11,0.72) 100%)",
        }}
      />
    </AbsoluteFill>
  );
};
