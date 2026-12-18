import React from "react";
import { Sequence, useCurrentFrame, useVideoConfig } from "remotion";
import { LiveViewport } from "./LiveViewport";
import { VIBE, VibeFrame } from "./VibeFrame";

export const Act3LiveDelegation: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps; // 0 .. 12.8s (384f)

  return (
    <VibeFrame
      actLabel="ACT 03 / 06 · LIVE PHASOR UI"
      titleZh="把「相量」写进真实工作台"
      titleEn="REAL-TIME AGY INLINE ORCHESTRATION"
      subZh={
        t < 6.2 ? (
          <>
            主控引擎一声令下，光球连线
            <br />
            <span style={{ color: VIBE.amberLight }}>并行驱动多引擎思考</span>
          </>
        ) : (
          <>
            抽屉直击全量推理
            <br />
            完成后 <span style={{ color: VIBE.emerald }}>绿光自动汇聚</span>
          </>
        )
      }
      subEn="REAL CAPTURE · ANTIGRAVITY + CLAUDE CODE + CODEBUDDY"
    >
      {/* 0..186f (6.2s): Real AGY delegation running */}
      <Sequence from={0} durationInFrames={186}>
        <LiveViewport
          src="clips/deleg_run.mp4"
          tag="LIVE · AGY 并行派发中"
          z0={1.0}
          z1={1.72}
          fx={0.58}
          fy={0.44}
          holdS={1.0}
          zoomS={1.8}
        />
      </Sequence>

      {/* 186..384f (6.6s): Real Delegation Drawer live thinking + CodeBuddy completed */}
      <Sequence from={186} durationInFrames={198}>
        <LiveViewport
          src="clips/deleg_done.mp4"
          tag="LIVE · 思考抽屉 & 完成汇聚"
          z0={1.25}
          z1={1.75}
          fx={0.70}
          fy={0.48}
          holdS={0.6}
          zoomS={1.8}
        />
      </Sequence>
    </VibeFrame>
  );
};
