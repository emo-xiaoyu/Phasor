import React from "react";
import { Sequence, useCurrentFrame, useVideoConfig } from "remotion";
import { LiveViewport } from "./LiveViewport";
import { VIBE, VibeFrame } from "./VibeFrame";

export const Act4LiveSubCanvas: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps; // 0 .. 10.4s (312f)

  return (
    <VibeFrame
      actLabel="ACT 04 / 06 · WORKTREE & CANVAS"
      titleZh="平行宇宙隔离 · 全景空间画布"
      titleEn="ISOLATED WORKTREES & SPATIAL CANVAS"
      subZh={
        t < 5.2 ? (
          <>
            独立 <span style={{ color: VIBE.cyan }}>Git Worktree</span> 让每个子主题
            <br />
            在平行宇宙里 <span style={{ color: VIBE.amberLight }}>零冲突推进</span>
          </>
        ) : (
          <>
            切到无限空间画布
            <br />
            所有并发窗口与实时流 <span style={{ color: VIBE.emerald }}>尽收眼底</span>
          </>
        )
      }
      subEn="REAL CAPTURE · ZERO-CONFLICT BRANCHES & 2D CANVAS"
    >
      {/* 0..156f (5.2s): Real Sub-Topic Worktree Modal & Execution */}
      <Sequence from={0} durationInFrames={156}>
        <LiveViewport
          src="clips/sub_run.mp4"
          tag="LIVE · 独立 Worktree 子主题"
          z0={1.0}
          z1={1.65}
          fx={0.54}
          fy={0.48}
          holdS={0.8}
          zoomS={1.6}
        />
      </Sequence>

      {/* 156..312f (5.2s): Real Spatial Canvas Panning */}
      <Sequence from={156} durationInFrames={156}>
        <LiveViewport
          src="clips/canvas.mp4"
          tag="LIVE · 二维无限空间画布"
          z0={1.0}
          z1={1.45}
          fx={0.60}
          fy={0.48}
          holdS={0.8}
          zoomS={1.8}
        />
      </Sequence>
    </VibeFrame>
  );
};
