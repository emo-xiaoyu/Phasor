import React from "react";
import { AbsoluteFill, Audio, Img, Sequence, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { FONT_MONO, clamp, easeInOutCubic, easeOutQuint } from "../theme";
import { LiveViewport } from "../vibe/LiveViewport";
import { VIBE, VibeFrame } from "../vibe/VibeFrame";

const StoryAct1: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps; // 0 .. 9.0s (270f)

  const BOXES = [
    { label: "Claude Code", x: 70, y: 70, w: 400, h: 270, col: "#F59E0B" },
    { label: "Codex CLI", x: 510, y: 70, w: 400, h: 270, col: "#38BDF8" },
    { label: "Kimi / Gemini", x: 70, y: 385, w: 400, h: 270, col: "#A78BFA" },
    { label: "Browser / Git", x: 510, y: 385, w: 400, h: 270, col: "#34D399" },
    { label: "Fragmented Context", x: 150, y: 700, w: 680, h: 190, col: "#F87171" },
  ];

  const particles = Array.from({ length: 48 }).map((_, i) => {
    const b = BOXES[i % 4];
    const vx = ((i * 37) % 19) - 9.5 || 4.2;
    const vy = ((i * 53) % 17) - 8.5 || -3.8;
    const pad = 26;
    const uw = b.w - pad * 2;
    const uh = b.h - pad * 2 - 36;
    const rx = Math.abs((((i * 29 + t * vx * 24) % (uw * 2)) + uw * 2) % (uw * 2) - uw);
    const ry = Math.abs((((i * 41 + t * vy * 24) % (uh * 2)) + uh * 2) % (uh * 2) - uh);
    return { cx: b.x + pad + rx, cy: b.y + 44 + pad + ry, col: b.col, r: 4 + (i % 3) };
  });

  const subZh =
    t < 3.0 ? (
      <>
        2026 年，AI 写代码已经 <span style={{ color: VIBE.amberLight }}>足够快</span>
      </>
    ) : t < 6.0 ? (
      <>
        但你依然在 <span style={{ color: VIBE.cyan }}>5 个终端、3 个窗口</span> 间疲于奔命
      </>
    ) : (
      <>
        不是 AI 不够强——
        <br />
        是它们 <span style={{ color: VIBE.red }}>彼此看不见</span>
      </>
    );

  return (
    <VibeFrame
      actLabel="CHAPTER 01 · THE PROBLEM"
      titleZh="一个人，五座孤岛"
      titleEn="FAST MODELS · FRAGMENTED WORKFLOW"
      subZh={subZh}
      subEn={t < 6.0 ? "ISOLATED TERMINALS · CONTEXT LOSS" : "POWERFUL AGENTS · ZERO COORDINATION"}
    >
      <svg width="980" height="940" viewBox="0 0 980 940">
        {BOXES.map((b, idx) => {
          const alert = t > 4.2 && idx < 2;
          return (
            <g key={b.label}>
              <rect
                x={b.x}
                y={b.y}
                width={b.w}
                height={b.h}
                rx="18"
                fill={alert ? "rgba(239,68,68,0.10)" : "rgba(13,18,31,0.88)"}
                stroke={alert ? "#EF4444" : "rgba(148,163,184,0.28)"}
                strokeWidth={alert ? "2.4" : "1.5"}
                strokeDasharray={idx === 4 ? "8 6" : undefined}
              />
              <text x={b.x + 22} y={b.y + 34} fill={alert ? "#FCA5A5" : VIBE.muted} fontSize="19" fontWeight="700" fontFamily={FONT_MONO}>
                {b.label}
              </text>
              {alert && (
                <text x={b.x + b.w - 22} y={b.y + 34} textAnchor="end" fill="#F87171" fontSize="17" fontWeight="800" fontFamily={FONT_MONO}>
                  429 LIMIT
                </text>
              )}
            </g>
          );
        })}
        {particles.map((p, i) => (
          <circle key={i} cx={p.cx} cy={p.cy} r={p.r} fill={p.col} opacity="0.88" />
        ))}
        <text x="490" y="790" textAnchor="middle" fill="#F8FAFC" fontSize="24" fontWeight="800" fontFamily={FONT_MONO}>
          ENTROPY  H(X) = {(0.35 + clamp(t / 8) * 2.1).toFixed(2)} bits
        </text>
        <text x="490" y="838" textAnchor="middle" fill="#F87171" fontSize="19" fontWeight="700" fontFamily={FONT_MONO}>
          5 WINDOWS · 0 SHARED MEMORY
        </text>
      </svg>
    </VibeFrame>
  );
};

const StoryAct2: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps; // 0 .. 8.0s (240f)

  const VECS = [
    { name: "AGY", col: "#34D399", initPhase: 0.0 },
    { name: "Claude", col: "#F59E0B", initPhase: 1.9 },
    { name: "Codex", col: "#38BDF8", initPhase: 3.5 },
    { name: "CodeBuddy", col: "#A78BFA", initPhase: 5.0 },
  ];
  const align = easeInOutCubic((t - 2.6) / 2.4);
  const omega = t * 2.5;
  const cx = 490;
  const cy = 250;
  const R = 170;
  const phases = VECS.map((v) => v.initPhase * (1 - align));

  let sx = 0;
  let sy = 0;
  phases.forEach((ph) => {
    sx += Math.cos(omega + ph);
    sy += Math.sin(omega + ph);
  });

  const pts = 100;
  const wy = 740;
  const buildSum = () => {
    const arr: string[] = [];
    for (let i = 0; i <= pts; i++) {
      const u = i / pts;
      const x = 70 + u * 840;
      let s = 0;
      phases.forEach((ph) => {
        s += Math.sin(u * Math.PI * 4 - omega + ph);
      });
      arr.push(`${i === 0 ? "M" : "L"}${x.toFixed(1)},${(wy - s * 36).toFixed(1)}`);
    }
    return arr.join(" ");
  };

  const subZh =
    t < 3.0 ? (
      <>
        杂乱的波互相抵消，耗尽你的注意力
      </>
    ) : t < 5.6 ? (
      <>
        直到所有引擎 <span style={{ color: VIBE.amberLight }}>对齐相位</span>（Δφ → 0°）
      </>
    ) : (
      <>
        这就是我们造出 <span style={{ color: VIBE.amberLight }}>Phasor</span> 的原因
      </>
    );

  return (
    <VibeFrame
      actLabel="CHAPTER 02 · THE ORIGIN"
      titleZh="相量 · 让算力同相共振"
      titleEn="WHY WE BUILT PHASOR"
      subZh={subZh}
      subEn="CONSTRUCTIVE INTERFERENCE · R(t) = Σ Aₖ · e^(iωt)"
    >
      <svg width="980" height="980" viewBox="0 0 980 980">
        <circle cx={cx} cy={cy} r={R} fill="rgba(13,18,31,0.75)" stroke="rgba(148,163,184,0.28)" strokeWidth="2" />
        <line x1={cx - R - 28} y1={cy} x2={cx + R + 28} y2={cy} stroke="rgba(148,163,184,0.18)" strokeWidth="1.5" />
        <line x1={cx} y1={cy - R - 28} x2={cx} y2={cy + R + 28} stroke="rgba(148,163,184,0.18)" strokeWidth="1.5" />
        {VECS.map((v, i) => {
          const ang = omega + phases[i];
          const vx = cx + Math.cos(ang) * R;
          const vy = cy - Math.sin(ang) * R;
          return (
            <g key={v.name}>
              <line x1={cx} y1={cy} x2={vx} y2={vy} stroke={v.col} strokeWidth="4" strokeLinecap="round" />
              <circle cx={vx} cy={vy} r="8" fill={v.col} />
            </g>
          );
        })}
        <line
          x1={cx}
          y1={cy}
          x2={cx + (sx / 4) * (R + 34)}
          y2={cy - (sy / 4) * (R + 34)}
          stroke="#FCD34D"
          strokeWidth="6"
          strokeLinecap="round"
          opacity={0.4 + 0.6 * align}
        />
        <text x="90" y="530" fill={VIBE.muted} fontSize="20" fontWeight="700" fontFamily={FONT_MONO}>
          Δφ = {Math.round(148 * (1 - align))}°
        </text>
        <text x="890" y="530" textAnchor="end" fill={align > 0.6 ? VIBE.amberLight : VIBE.cyan} fontSize="22" fontWeight="800" fontFamily={FONT_MONO}>
          RESONANCE: {Math.hypot(sx, sy).toFixed(2)}×
        </text>
        <rect x="60" y="565" width="860" height="340" rx="22" fill="rgba(13,18,31,0.8)" stroke="rgba(148,163,184,0.2)" strokeWidth="1.5" />
        <path d={buildSum()} fill="none" stroke={align > 0.5 ? "#FCD34D" : "#38BDF8"} strokeWidth={align > 0.5 ? "6" : "4"} strokeLinecap="round" />
      </svg>
    </VibeFrame>
  );
};

const StoryAct3: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps; // 0 .. 12.0s (360f)

  const subZh =
    t < 3.2 ? (
      <>
        你只需要向主控 <span style={{ color: VIBE.amberLight }}>说出目标</span>
      </>
    ) : t < 6.0 ? (
      <>
        Antigravity 瞬间调度 <span style={{ color: VIBE.cyan }}>多引擎并发思考</span>
      </>
    ) : t < 9.0 ? (
      <>
        点开抽屉，每一步推理 <span style={{ color: VIBE.amberLight }}>透明可见</span>
      </>
    ) : (
      <>
        任务完成，<span style={{ color: VIBE.emerald }}>绿光自动汇聚结果</span>
      </>
    );

  return (
    <VibeFrame
      actLabel="CHAPTER 03 · ORCHESTRATION"
      titleZh="不再一个人单打独斗"
      titleEn="ONE GOAL · PARALLEL INTELLIGENCE"
      subZh={subZh}
      subEn="REAL RUNNING PHASOR · AGY + CLAUDE + CODEBUDDY"
    >
      <Sequence from={0} durationInFrames={180}>
        <LiveViewport src="clips/deleg_run.mp4" tag="LIVE · AGY 并行调度" z0={1.0} z1={1.72} fx={0.58} fy={0.44} holdS={0.9} zoomS={1.8} />
      </Sequence>
      <Sequence from={180} durationInFrames={180}>
        <LiveViewport src="clips/deleg_done.mp4" tag="LIVE · 思考抽屉 & 完成汇总" z0={1.25} z1={1.75} fx={0.70} fy={0.48} holdS={0.5} zoomS={1.7} />
      </Sequence>
    </VibeFrame>
  );
};

const StoryAct4: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps; // 0 .. 11.0s (330f)

  return (
    <VibeFrame
      actLabel="CHAPTER 04 · PARALLEL WORLDS"
      titleZh="并行改码，零冲突交付"
      titleEn="ISOLATED WORKTREES & SPATIAL CANVAS"
      subZh={
        t < 5.5 ? (
          <>
            同时推进多条线？
            <br />
            一键拉起 <span style={{ color: VIBE.cyan }}>独立 Git Worktree 子主题</span>
          </>
        ) : (
          <>
            切到无限空间画布
            <br />
            像导演一样 <span style={{ color: VIBE.amberLight }}>俯瞰你的 AI 团队</span>
          </>
        )
      }
      subEn="REAL RUNNING PHASOR · ZERO-CONFLICT BRANCHES"
    >
      <Sequence from={0} durationInFrames={165}>
        <LiveViewport src="clips/sub_run.mp4" tag="LIVE · 独立 Worktree 子主题" z0={1.0} z1={1.65} fx={0.54} fy={0.48} holdS={0.8} zoomS={1.6} />
      </Sequence>
      <Sequence from={165} durationInFrames={165}>
        <LiveViewport src="clips/canvas.mp4" tag="LIVE · 二维无限空间画布" z0={1.0} z1={1.45} fx={0.60} fy={0.48} holdS={0.8} zoomS={1.8} />
      </Sequence>
    </VibeFrame>
  );
};

const StoryAct5: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps; // 0 .. 11.0s (330f)

  return (
    <VibeFrame
      actLabel="CHAPTER 05 · ONE CONTINUOUS FLOW"
      titleZh="从写代码到验收，一镜到底"
      titleEn="PREVIEW · BUILT-IN E2E · QUOTA CONTROL"
      subZh={
        t < 5.5 ? (
          <>
            对话里直接 <span style={{ color: VIBE.amberLight }}>交互预览</span>
            <br />
            <span style={{ color: VIBE.cyan }}>内置浏览器</span> 自动跑完回归测试
          </>
        ) : (
          <>
            底部状态栏一眼掌控 <span style={{ color: VIBE.emerald }}>5h / 7 天额度</span>
            <br />
            多账号限流自动接力
          </>
        )
      }
      subEn="REAL RUNNING PHASOR · ZERO CONTEXT SWITCHING"
    >
      <Sequence from={0} durationInFrames={165}>
        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
          <LiveViewport src="clips/preview.mp4" tag="LIVE · AGY 交互预览" width={980} height={480} z0={1.35} z1={1.55} fx={0.60} fy={0.46} holdS={0.4} zoomS={2.0} />
          <LiveViewport src="clips/browser.mp4" tag="LIVE · 内置浏览器自动化测试" width={980} height={480} z0={1.55} z1={1.75} fx={0.94} fy={0.92} holdS={0.4} zoomS={2.0} />
        </div>
      </Sequence>
      <Sequence from={165} durationInFrames={165}>
        <LiveViewport src="clips/qpop.mp4" tag="LIVE · 5h / 7天剩余额度（账号已打码）" width={980} height={980} z0={1.0} z1={2.35} fx={0.08} fy={0.74} holdS={0.6} zoomS={1.4} />
      </Sequence>
    </VibeFrame>
  );
};

const StoryAct6: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps; // 0 .. 9.0s (270f)

  const NODES = ["Antigravity", "Claude Code", "Codex CLI", "CodeBuddy", "Kimi CLI", "Gemini CLI", "OpenCode", "Pi CLI", "DeepSeek", "Custom ACP"];
  const p = easeOutQuint(t / 1.4);
  const cx = 490;
  const cy = 470;
  const R = 310 * (0.75 + 0.25 * p);
  const rot = t * 0.34;
  const coords = NODES.map((name, i) => {
    const a = rot + (i / NODES.length) * Math.PI * 2;
    return { name, x: cx + Math.cos(a) * R, y: cy + Math.sin(a) * R, col: i % 2 === 0 ? VIBE.amberLight : VIBE.cyan };
  });

  const subZh =
    t < 3.2 ? (
      <>过去，你是一个人在使用工具</>
    ) : t < 6.4 ? (
      <>
        现在，你正在指挥一支{" "}
        <span style={{ color: VIBE.amberLight }}>同相共振的 AI 团队</span>
      </>
    ) : (
      <>
        <span style={{ color: VIBE.amberLight }}>Phasor</span> · 让多 Agent 像光一样协作
      </>
    );

  return (
    <VibeFrame
      actLabel="FINALE · THE SHAPE OF CREATION"
      titleZh="让工具隐形，让创造显形"
      titleEn="ONE WORKBENCH · INFINITE HARMONY"
      subZh={subZh}
      subEn="VIBE CODING 鉴赏 · PHASOR"
    >
      <div style={{ position: "relative", width: 980, height: 960 }}>
        <svg width="980" height="960" viewBox="0 0 980 960">
          <circle cx={cx} cy={cy} r={R} fill="none" stroke="rgba(245,158,11,0.3)" strokeWidth="1.5" />
          <circle cx={cx} cy={cy} r={R * 0.62} fill="none" stroke="rgba(56,189,248,0.22)" strokeWidth="1.5" strokeDasharray="6 6" />
          {coords.map((c, i) => {
            const nxt = coords[(i + 3) % coords.length];
            return (
              <g key={c.name}>
                <line x1={cx} y1={cy} x2={c.x} y2={c.y} stroke={c.col} strokeWidth="1.5" opacity={0.35 * p} />
                <line x1={c.x} y1={c.y} x2={nxt.x} y2={nxt.y} stroke="#F59E0B" strokeWidth="1.2" opacity={0.28 * p} />
              </g>
            );
          })}
          {coords.map((c) => (
            <g key={c.name} opacity={p}>
              <circle cx={c.x} cy={c.y} r="10" fill={c.col} />
              <text x={c.x} y={c.y + (c.y > cy ? 36 : -24)} textAnchor="middle" fill="#E2E8F0" fontSize="17" fontWeight="700" fontFamily={FONT_MONO}>
                {c.name}
              </text>
            </g>
          ))}
        </svg>
        <div
          style={{
            position: "absolute",
            left: cx - 64,
            top: cy - 64,
            width: 128,
            height: 128,
            borderRadius: 32,
            background: "rgba(13,18,31,0.94)",
            border: "2px solid rgba(245,158,11,0.65)",
            boxShadow: "0 0 70px rgba(245,158,11,0.35)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Img src={staticFile("icon.png")} style={{ width: 96, height: 96, borderRadius: 22 }} />
        </div>
      </div>
    </VibeFrame>
  );
};

// 60.0s (1800 frames @ 30fps) — Pure-Instrumental Product Story (NO Voiceover!)
export const VibeStory: React.FC = () => {
  return (
    <AbsoluteFill style={{ backgroundColor: "#07090F" }}>
      <Audio src={staticFile("vibe_story_bgm.wav")} />
      <Sequence from={0} durationInFrames={270}><StoryAct1 /></Sequence>
      <Sequence from={270} durationInFrames={240}><StoryAct2 /></Sequence>
      <Sequence from={510} durationInFrames={360}><StoryAct3 /></Sequence>
      <Sequence from={870} durationInFrames={330}><StoryAct4 /></Sequence>
      <Sequence from={1200} durationInFrames={330}><StoryAct5 /></Sequence>
      <Sequence from={1530} durationInFrames={270}><StoryAct6 /></Sequence>
    </AbsoluteFill>
  );
};
