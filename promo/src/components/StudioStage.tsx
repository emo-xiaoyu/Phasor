import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS, FONT_MONO, FONT_SANS, easeOutQuint } from "../theme";

export const StudioStage: React.FC<{
  eyebrow: string;
  headlineTop: string;
  headlineAccent: string;
  subtitle: React.ReactNode;
  children: React.ReactNode;
}> = ({ eyebrow, headlineTop, headlineAccent, subtitle, children }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const pHdr = easeOutQuint(t / 0.45);

  return (
    <AbsoluteFill
      style={{
        backgroundColor: COLORS.bg,
        fontFamily: FONT_SANS,
        color: "#F8FAFC",
        overflow: "hidden",
      }}
    >
      {/* Volumetric Studio Light Cones */}
      <div
        style={{
          position: "absolute",
          width: 920,
          height: 920,
          borderRadius: "50%",
          filter: "blur(130px)",
          top: -260,
          left: -240,
          background:
            "radial-gradient(circle, rgba(16,185,129,0.28), transparent 68%)",
          transform: `translate(${Math.sin(t * 0.6) * 40}px, ${Math.cos(t * 0.4) * 30}px)`,
        }}
      />
      <div
        style={{
          position: "absolute",
          width: 960,
          height: 960,
          borderRadius: "50%",
          filter: "blur(130px)",
          bottom: -260,
          right: -260,
          background:
            "radial-gradient(circle, rgba(14,165,233,0.26), transparent 68%)",
          transform: `translate(${Math.cos(t * 0.5) * 40}px, ${Math.sin(t * 0.5) * 30}px)`,
        }}
      />
      <div
        style={{
          position: "absolute",
          width: 720,
          height: 720,
          borderRadius: "50%",
          filter: "blur(130px)",
          top: 520,
          left: 180,
          background:
            "radial-gradient(circle, rgba(99,102,241,0.22), transparent 68%)",
        }}
      />

      {/* 3D Perspective Floor Grid */}
      <div
        style={{
          position: "absolute",
          left: -300,
          right: -300,
          bottom: -140,
          height: 780,
          backgroundImage:
            "linear-gradient(rgba(148,163,184,0.11) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.11) 1px, transparent 1px)",
          backgroundSize: "64px 64px",
          transform: "perspective(650px) rotateX(68deg)",
          maskImage: "linear-gradient(to top, rgba(0,0,0,0.85), transparent 90%)",
          WebkitMaskImage:
            "linear-gradient(to top, rgba(0,0,0,0.85), transparent 90%)",
        }}
      />

      {/* Editorial Top Header */}
      <div
        style={{
          position: "absolute",
          top: 102,
          left: 52,
          right: 52,
          textAlign: "center",
          zIndex: 30,
          opacity: pHdr,
          transform: `translateY(${(1 - pHdr) * 24}px)`,
        }}
      >
        <div
          style={{
            fontFamily: FONT_MONO,
            fontSize: 21,
            fontWeight: 700,
            letterSpacing: "0.22em",
            textTransform: "uppercase",
            color: COLORS.emeraldGlow,
            marginBottom: 14,
          }}
        >
          {eyebrow}
        </div>
        <div
          style={{
            fontSize: 58,
            fontWeight: 900,
            lineHeight: 1.16,
            letterSpacing: "-0.03em",
            color: "#FFFFFF",
          }}
        >
          <div>{headlineTop}</div>
          <div
            style={{
              background:
                "linear-gradient(135deg, #34D399 0%, #38BDF8 55%, #818CF8 100%)",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor: "transparent",
            }}
          >
            {headlineAccent}
          </div>
        </div>
      </div>

      {/* Main 3D Content Stage */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 336,
          height: 1190,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          perspective: 1800,
          zIndex: 20,
        }}
      >
        {children}
      </div>

      {/* Minimalist Floating Kinetic Subtitle (No Clunky Box) */}
      <div
        style={{
          position: "absolute",
          bottom: 158,
          left: 50,
          right: 50,
          textAlign: "center",
          zIndex: 35,
        }}
      >
        <div
          style={{
            fontSize: 42,
            fontWeight: 900,
            lineHeight: 1.35,
            letterSpacing: "-0.01em",
            color: "#FFFFFF",
            textShadow:
              "0 4px 28px rgba(0,0,0,0.95), 0 2px 6px rgba(0,0,0,0.9)",
          }}
        >
          {subtitle}
        </div>
      </div>

      {/* Subtle Cinema Vignette */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
          zIndex: 40,
          background:
            "radial-gradient(circle at 50% 48%, transparent 52%, rgba(2,4,9,0.72) 100%)",
        }}
      />
    </AbsoluteFill>
  );
};

export const GlowCursor: React.FC<{
  x: number;
  y: number;
  clickProgress?: number; // 0..1 when clicking
}> = ({ x, y, clickProgress = 0 }) => {
  const showRipple = clickProgress > 0 && clickProgress < 1;
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        zIndex: 99,
        pointerEvents: "none",
      }}
    >
      {showRipple && (
        <div
          style={{
            position: "absolute",
            left: -26,
            top: -26,
            width: 52,
            height: 52,
            borderRadius: "50%",
            border: "3px solid #10B981",
            boxShadow: "0 0 24px rgba(16,185,129,0.8)",
            transform: `scale(${0.4 + clickProgress * 1.4})`,
            opacity: 1 - clickProgress,
          }}
        />
      )}
      <svg width="34" height="34" viewBox="0 0 28 28" style={{ filter: "drop-shadow(0 6px 12px rgba(0,0,0,0.45))" }}>
        <path
          d="M4 3L22 13L14 15.5L10.5 23.5L4 3Z"
          fill="#0F172A"
          stroke="#FFFFFF"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
};
