import React from "react";
import { AbsoluteFill, Audio, Sequence, staticFile } from "remotion";
import { Act1Entropy } from "./vibe/Act1Entropy";
import { Act2PhasorPhysics } from "./vibe/Act2PhasorPhysics";
import { Act3LiveDelegation } from "./vibe/Act3LiveDelegation";
import { Act4LiveSubCanvas } from "./vibe/Act4LiveSubCanvas";
import { Act5LiveToolsQuota } from "./vibe/Act5LiveToolsQuota";
import { Act6HarmonicFinale } from "./vibe/Act6HarmonicFinale";

// 62.0s (1860 frames @ 30fps) — 《Vibe Coding 鉴赏 · 相量的形状》
export const VibeAppreciation: React.FC = () => {
  return (
    <AbsoluteFill style={{ backgroundColor: "#07090F" }}>
      <Audio src={staticFile("vibe_audio.wav")} />

      <Sequence from={0} durationInFrames={306}>
        <Act1Entropy />
      </Sequence>

      <Sequence from={306} durationInFrames={312}>
        <Act2PhasorPhysics />
      </Sequence>

      <Sequence from={618} durationInFrames={384}>
        <Act3LiveDelegation />
      </Sequence>

      <Sequence from={1002} durationInFrames={312}>
        <Act4LiveSubCanvas />
      </Sequence>

      <Sequence from={1314} durationInFrames={291}>
        <Act5LiveToolsQuota />
      </Sequence>

      <Sequence from={1605} durationInFrames={255}>
        <Act6HarmonicFinale />
      </Sequence>
    </AbsoluteFill>
  );
};
