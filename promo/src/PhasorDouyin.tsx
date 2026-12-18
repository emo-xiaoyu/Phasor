import React from "react";
import { AbsoluteFill, Audio, Sequence, staticFile } from "remotion";
import { Scene1PainHook } from "./scenes/Scene1PainHook";
import { Scene2EngineReveal } from "./scenes/Scene2EngineReveal";
import { Scene3InlineDelegation } from "./scenes/Scene3InlineDelegation";
import { Scene4SubTopicCollab } from "./scenes/Scene4SubTopicCollab";
import { Scene5SpatialCanvas } from "./scenes/Scene5SpatialCanvas";
import { Scene6PreviewBrowserFiles } from "./scenes/Scene6PreviewBrowserFiles";
import { Scene7QuotaAccountsUsage } from "./scenes/Scene7QuotaAccountsUsage";

// Exact 64.0s (1920 frames @ 30fps) locked to master_audio_v5.wav (120 BPM Drop @ 8.2s + 9 AI VO clips)
export const PhasorDouyin: React.FC = () => {
  return (
    <AbsoluteFill style={{ backgroundColor: "#04060C" }}>
      <Audio src={staticFile("audio.wav")} />

      {/* 0.00s - 8.20s (246f): Dark Pain-Point Hook (NO Logo!) */}
      <Sequence from={0} durationInFrames={246}>
        <Scene1PainHook />
      </Sequence>

      {/* 8.20s - 13.70s (165f): DROP! Obsidian 3D Engine Reveal */}
      <Sequence from={246} durationInFrames={165}>
        <Scene2EngineReveal />
      </Sequence>

      {/* 13.70s - 27.10s (402f): 重点 1 — AGY 内联光球委派（执行中 → 抽屉思考 → 绿光完成） */}
      <Sequence from={411} durationInFrames={402}>
        <Scene3InlineDelegation />
      </Sequence>

      {/* 27.10s - 39.40s (369f): 重点 2 — AGY 委派子主题（Worktree 隔离 → 执行完成 & 一键合并） */}
      <Sequence from={813} durationInFrames={369}>
        <Scene4SubTopicCollab />
      </Sequence>

      {/* 39.40s - 45.50s (183f): 03 — 二维无限空间画布 */}
      <Sequence from={1182} durationInFrames={183}>
        <Scene5SpatialCanvas />
      </Sequence>

      {/* 45.50s - 55.00s (285f): 04 — 交互预览 + 内置浏览器自动化 + 独立文件翡翠绿搜索 */}
      <Sequence from={1365} durationInFrames={285}>
        <Scene6PreviewBrowserFiles />
      </Sequence>

      {/* 55.00s - 64.00s (270f): 05 — 底部状态栏 5h/7天额度弹窗 + 打码多账号自动接力 + 费用热力图 */}
      <Sequence from={1650} durationInFrames={270}>
        <Scene7QuotaAccountsUsage />
      </Sequence>
    </AbsoluteFill>
  );
};
