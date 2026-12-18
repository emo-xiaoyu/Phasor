import React from "react";
import { Sequence, useCurrentFrame, useVideoConfig } from "remotion";
import { LiveViewport } from "./LiveViewport";
import { VIBE, VibeFrame } from "./VibeFrame";

export const Act5LiveToolsQuota: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps; // 0 .. 9.7s (291f)

  return (
    <VibeFrame
      actLabel="ACT 05 / 06 · PREVIEW · BROWSER · QUOTA"
      titleZh="交互预览 · 内置浏览器 · 实时额度"
      titleEn="INLINE PREVIEW · E2E BROWSER · DUAL-WINDOW QUOTA"
      subZh={
        t < 5.0 ? (
          <>
            对话里直接 <span style={{ color: VIBE.amberLight }}>交互预览</span>
            <br />
            <span style={{ color: VIBE.cyan }}>内置浏览器</span> 完成自动化测试
          </>
        ) : (
          <>
            底部状态栏一眼掌控
            <br />
            <span style={{ color: VIBE.emerald }}>双周期剩余额度</span> 与多账号接力
          </>
        )
      }
      subEn="REAL CAPTURE · ZERO EXTERNAL BROWSER · PRIVACY MASKED"
    >
      {/* 0..150f (5.0s): Dual Real Live Screens (Interactive Preview + Built-in Browser E2E) */}
      <Sequence from={0} durationInFrames={150}>
        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
          <LiveViewport
            src="clips/preview.mp4"
            tag="LIVE · AGY 对话流交互预览"
            width={980}
            height={480}
            z0={1.35}
            z1={1.55}
            fx={0.60}
            fy={0.46}
            holdS={0.4}
            zoomS={2.0}
          />
          <LiveViewport
            src="clips/browser.mp4"
            tag="LIVE · 内置浏览器自动化测试"
            width={980}
            height={480}
            z0={1.55}
            z1={1.75}
            fx={0.94}
            fy={0.92}
            holdS={0.4}
            zoomS={2.0}
          />
        </div>
      </Sequence>

      {/* 150..291f (4.7s): Real 1080p Bottom-Bar 5h/7d Quota Popover (Email Blurred!) */}
      <Sequence from={150} durationInFrames={141}>
        <LiveViewport
          src="clips/qpop.mp4"
          tag="LIVE · 5h / 7天剩余额度（账号已打码）"
          width={980}
          height={980}
          z0={1.0}
          z1={2.35}
          fx={0.08}
          fy={0.74}
          holdS={0.6}
          zoomS={1.4}
        />
      </Sequence>
    </VibeFrame>
  );
};
