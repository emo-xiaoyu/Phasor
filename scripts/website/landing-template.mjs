import { buildQrSvg, escapeHtml, GITHUB_RELEASES, GITHUB_REPO } from './shared.mjs';

export function buildLandingHtml({ appVersion, siteOrigin, downloads }) {
  const cleanOrigin = siteOrigin.replace(/\/+$/, '');
  const altstoreSiteUrl = `${cleanOrigin}/altstore-source.json`;
  const dl = downloads || {
    tag: `v${appVersion}`,
    winExe: {
      name: `Phasor-${appVersion}-win-x64-setup.exe`,
      url: `${GITHUB_REPO}/releases/download/v${appVersion}/Phasor-${appVersion}-win-x64-setup.exe`,
      sizeMb: ''
    },
    macArm64: {
      name: `Phasor-${appVersion}-mac-arm64.dmg`,
      url: `${GITHUB_REPO}/releases/download/v${appVersion}/Phasor-${appVersion}-mac-arm64.dmg`,
      sizeMb: ''
    },
    macX64: {
      name: `Phasor-${appVersion}-mac-x64.dmg`,
      url: `${GITHUB_REPO}/releases/download/v${appVersion}/Phasor-${appVersion}-mac-x64.dmg`,
      sizeMb: ''
    },
    linuxAppImage: {
      name: `Phasor-${appVersion}-linux-x86_64.AppImage`,
      url: `${GITHUB_REPO}/releases/download/v${appVersion}/Phasor-${appVersion}-linux-x86_64.AppImage`,
      sizeMb: ''
    },
    linuxDeb: {
      name: `Phasor-${appVersion}-linux-amd64.deb`,
      url: `${GITHUB_REPO}/releases/download/v${appVersion}/Phasor-${appVersion}-linux-amd64.deb`,
      sizeMb: ''
    },
    androidApk: {
      name: `Phasor-${appVersion}-android.apk`,
      url: `${GITHUB_REPO}/releases/download/v${appVersion}/Phasor-${appVersion}-android.apk`,
      sizeMb: ''
    },
    iosIpa: {
      name: `Phasor-${appVersion}-ios-unsigned.ipa`,
      url: `${GITHUB_REPO}/releases/download/v${appVersion}/Phasor-${appVersion}-ios-unsigned.ipa`,
      sizeMb: ''
    }
  };
  const androidApkQr = buildQrSvg(dl.androidApk.url, 148);
  const altstoreQr = buildQrSvg(altstoreSiteUrl, 148);

  const engines = [
    { name: 'Antigravity', tier: 'Native ACP', icon: 'antigravity.svg', mono: false },
    { name: 'Claude Code', tier: 'Hybrid ACP', icon: 'claude.svg', mono: false },
    { name: 'Codex CLI', tier: 'Hybrid ACP', icon: 'codex.svg', mono: true },
    { name: 'Qwen Code', tier: 'Native ACP', icon: 'qwen.svg', mono: false },
    { name: 'Grok CLI', tier: 'Native ACP', icon: 'grok.svg', mono: true },
    { name: 'Gemini CLI', tier: 'Native ACP', icon: 'gemini.svg', mono: false },
    { name: 'DeepSeek Harness', tier: 'Managed ACP', icon: 'dsh.svg', mono: false },
    { name: 'OMP', tier: 'Native ACP', icon: 'omp.svg', mono: false },
    { name: 'CodeBuddy', tier: 'Native ACP', icon: 'codebuddy.svg', mono: false },
    { name: 'WorkBuddy', tier: 'Native Stream', icon: 'workbuddy.svg', mono: false },
    { name: 'Kimi CLI', tier: 'Native ACP', icon: 'kimi.svg', mono: false },
    { name: 'OpenCode', tier: 'Native ACP', icon: 'opencode.svg', mono: true },
    { name: 'Pi CLI', tier: 'Hybrid ACP', icon: 'pi.svg', mono: true },
    { name: 'Custom ACP', tier: 'Zero-Config', icon: 'custom-acp.svg', mono: false }
  ];

  const engineItems = engines
    .map(
      (e) => `<div class="mq-pill">
        <img class="mq-icon${e.mono ? ' mq-icon-mono' : ''}" src="./assets/brands/${escapeHtml(e.icon)}" alt="${escapeHtml(e.name)}" width="18" height="18" loading="lazy" />
        <span class="mq-name">${escapeHtml(e.name)}</span>
        <span class="mq-tier">${escapeHtml(e.tier)}</span>
      </div>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="zh-CN" data-theme="porcelain">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Phasor — 本地优先多 Agent 自主群聊、编排工作台 & 桌面浮窗 Agent Hub</title>
  <meta name="description" content="Phasor v${escapeHtml(appVersion)}：将 Claude Code、Codex、Antigravity、Gemini、Qwen、DeepSeek、Grok 等 14+ AI 引擎统一到本地优先多 Agent 群聊、编排工作台、桌面浮窗 Agent Hub 与原生 Android/iOS 移动端。" />
  <link rel="icon" type="image/png" href="./assets/icon.png" />
  <script>
    (function(){
      try {
        var t = localStorage.getItem('phasor_site_theme');
        if (t === 'obsidian' || t === 'porcelain') document.documentElement.setAttribute('data-theme', t);
      } catch (e) {}
    })();
  </script>
  <style>
    :root {
      --bg: #F6F4EF;
      --bg-elev: rgba(255, 253, 249, 0.82);
      --surface: #FFFDF9;
      --surface-2: #F2EDE4;
      --surface-hover: #EFE9DD;
      --ink: #1C1A17;
      --ink-2: #3F3A33;
      --muted: #6E665C;
      --border: rgba(44, 34, 24, 0.10);
      --border-strong: rgba(44, 34, 24, 0.17);
      --accent: #9A5B25;
      --accent-2: #C27A3B;
      --accent-soft: #F8EFE5;
      --accent-border: #DFC6AC;
      --sky: #0284C7;
      --sky-soft: #EFF8FF;
      --grid-dot: rgba(44, 34, 24, 0.08);
      --glass-shadow: 0 12px 36px -14px rgba(44, 34, 24, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.92);
      --card-shadow: 0 18px 50px -24px rgba(44, 34, 24, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.96);
      --ease-silk: cubic-bezier(0.22, 1, 0.36, 1);
      --ease-spring: cubic-bezier(0.16, 1, 0.3, 1);
    }

    html[data-theme="obsidian"] {
      --bg: #0D1017;
      --bg-elev: rgba(19, 23, 34, 0.82);
      --surface: #141925;
      --surface-2: #1B2232;
      --surface-hover: #212A3E;
      --ink: #F4F5F7;
      --ink-2: #CBD5E1;
      --muted: #94A3B8;
      --border: rgba(255, 255, 255, 0.10);
      --border-strong: rgba(255, 255, 255, 0.18);
      --accent: #E2A265;
      --accent-2: #38BDF8;
      --accent-soft: rgba(226, 162, 101, 0.13);
      --accent-border: rgba(226, 162, 101, 0.34);
      --sky: #38BDF8;
      --sky-soft: rgba(56, 189, 248, 0.12);
      --grid-dot: rgba(255, 255, 255, 0.06);
      --glass-shadow: 0 16px 44px -14px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.07);
      --card-shadow: 0 26px 70px -24px rgba(0, 0, 0, 0.65), inset 0 1px 0 rgba(255, 255, 255, 0.07);
    }

    * { box-sizing: border-box; }
    html { scroll-behavior: smooth; }
    body {
      margin: 0;
      background: var(--bg);
      color: var(--ink);
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
      line-height: 1.65;
      overflow-x: hidden;
      -webkit-font-smoothing: antialiased;
      transition: background-color 0.32s var(--ease-silk), color 0.32s var(--ease-silk);
    }
    a { color: inherit; text-decoration: none; }
    button { font-family: inherit; }

    /* Atmospheric Porcelain Silk Aura + Architectural Dot Grid */
    .bg-stage {
      position: fixed; inset: 0; z-index: -1; pointer-events: none; overflow: hidden;
    }
    .bg-dots {
      position: absolute; inset: 0;
      background-image: radial-gradient(var(--grid-dot) 1px, transparent 1px);
      background-size: 26px 26px;
      mask-image: radial-gradient(ellipse 85% 60% at 50% 0%, #000 35%, transparent 90%);
      -webkit-mask-image: radial-gradient(ellipse 85% 60% at 50% 0%, #000 35%, transparent 90%);
    }
    .aura {
      position: absolute; border-radius: 999px; filter: blur(90px); opacity: 0.42;
      will-change: transform;
      animation: auraDrift 16s ease-in-out infinite alternate;
    }
    .aura-1 { width: 640px; height: 420px; top: -120px; left: -80px; background: radial-gradient(circle, rgba(212, 163, 115, 0.52), transparent 70%); }
    .aura-2 { width: 560px; height: 380px; top: -90px; right: -80px; background: radial-gradient(circle, rgba(56, 189, 248, 0.32), transparent 70%); animation-delay: -7s; }
    html[data-theme="obsidian"] .aura { opacity: 0.24; }
    @keyframes auraDrift {
      0% { transform: translate3d(0, 0, 0) scale(1); }
      100% { transform: translate3d(38px, 24px, 0) scale(1.08); }
    }

    /* Top Scroll Progress Hairline */
    .scroll-progress {
      position: fixed; top: 0; left: 0; right: 0; height: 2.5px; z-index: 90;
      transform-origin: left center; transform: scaleX(0);
      background: linear-gradient(90deg, var(--accent), var(--accent-2), var(--sky));
      pointer-events: none;
    }

    .container { max-width: 1180px; margin: 0 auto; padding: 0 24px; }

    /* Floating Frosted Capsule Navbar */
    .nav-wrap {
      position: sticky; top: 12px; z-index: 70;
      padding: 0 16px; pointer-events: none;
    }
    .nav-bar {
      pointer-events: auto;
      max-width: 1148px; margin: 0 auto;
      height: 58px; padding: 0 14px 0 18px;
      display: flex; align-items: center; justify-content: space-between; gap: 14px;
      border-radius: 999px;
      background: var(--bg-elev);
      border: 1px solid var(--border);
      backdrop-filter: blur(22px) saturate(140%);
      -webkit-backdrop-filter: blur(22px) saturate(140%);
      box-shadow: var(--glass-shadow);
      transition: max-width 0.35s var(--ease-silk), box-shadow 0.35s var(--ease-silk), background 0.3s ease;
    }
    .nav-bar.scrolled {
      max-width: 980px;
      box-shadow: 0 18px 46px -16px rgba(44, 34, 24, 0.22), inset 0 1px 0 rgba(255,255,255,0.9);
    }
    html[data-theme="obsidian"] .nav-bar.scrolled {
      box-shadow: 0 22px 54px -16px rgba(0, 0, 0, 0.72), inset 0 1px 0 rgba(255,255,255,0.09);
    }

    .brand { display: inline-flex; align-items: center; gap: 10px; font-weight: 800; font-size: 15.5px; letter-spacing: -0.025em; }
    .brand img { width: 30px; height: 30px; border-radius: 9px; box-shadow: 0 2px 10px rgba(44,34,24,0.14); }
    .ver-pill {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 10.5px; font-weight: 700; padding: 2px 8px; border-radius: 999px;
      background: var(--accent-soft); color: var(--accent); border: 1px solid var(--accent-border);
    }
    .nav-links { display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 600; color: var(--ink-2); }
    .nav-links a {
      padding: 6px 12px; border-radius: 999px;
      transition: background 0.18s var(--ease-silk), color 0.18s var(--ease-silk);
    }
    .nav-links a:hover { background: var(--surface-2); color: var(--accent); }
    .nav-actions { display: flex; align-items: center; gap: 6px; }

    /* Buttons */
    .btn {
      display: inline-flex; align-items: center; justify-content: center; gap: 7px;
      padding: 8px 15px; border-radius: 999px; font-size: 13px; font-weight: 600;
      border: 1px solid var(--border); background: var(--surface); color: var(--ink);
      cursor: pointer;
      transition: transform 0.22s var(--ease-silk), background 0.18s ease, border-color 0.18s ease, box-shadow 0.22s var(--ease-silk);
    }
    .btn:hover { background: var(--surface-hover); border-color: var(--border-strong); transform: translateY(-1px); }
    .btn:active { transform: translateY(0) scale(0.98); }
    .btn-icon { width: 34px; height: 34px; padding: 0; }
    .btn-primary {
      background: linear-gradient(135deg, #A4622A 0%, #7F481A 100%);
      border-color: rgba(127, 72, 26, 0.9); color: #FFFDF9;
      box-shadow: 0 10px 26px -10px rgba(154, 91, 37, 0.65), inset 0 1px 0 rgba(255,255,255,0.28);
    }
    .btn-primary:hover {
      background: linear-gradient(135deg, #B36D31 0%, #8C5120 100%);
      border-color: #8C5120;
      box-shadow: 0 14px 32px -10px rgba(154, 91, 37, 0.75), inset 0 1px 0 rgba(255,255,255,0.34);
    }
    html[data-theme="obsidian"] .btn-primary {
      background: linear-gradient(135deg, #D99557 0%, #B46A2C 100%);
      border-color: rgba(226, 162, 101, 0.5); color: #120E0B;
    }
    .btn-soft { background: var(--accent-soft); border-color: var(--accent-border); color: var(--accent); }
    .btn-soft:hover { background: var(--surface-hover); }
    .btn-lg { padding: 12px 24px; font-size: 14.5px; }

    /* Scroll Reveal Motion */
    .reveal {
      opacity: 0; transform: translate3d(0, 22px, 0) scale(0.988);
      transition: opacity 0.68s var(--ease-silk), transform 0.68s var(--ease-silk);
      will-change: opacity, transform;
    }
    .reveal.in { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
    .reveal-d1 { transition-delay: 70ms; }
    .reveal-d2 { transition-delay: 140ms; }
    .reveal-d3 { transition-delay: 210ms; }

    /* Hero */
    .hero { padding: 62px 0 38px; text-align: center; }
    .eyebrow {
      display: inline-flex; align-items: center; gap: 9px;
      padding: 6px 15px 6px 10px; border-radius: 999px;
      background: var(--surface); border: 1px solid var(--border);
      font-size: 12px; font-weight: 600; color: var(--ink-2);
      box-shadow: var(--glass-shadow);
    }
    .live-dot {
      width: 8px; height: 8px; border-radius: 999px; background: #10B981;
      box-shadow: 0 0 0 4px rgba(16, 185, 129, 0.18);
      animation: livePulse 2.4s ease-in-out infinite;
    }
    @keyframes livePulse {
      0%, 100% { box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.18); }
      50% { box-shadow: 0 0 0 7px rgba(16, 185, 129, 0.05); }
    }

    .hero h1 {
      margin: 24px auto 16px; max-width: 900px;
      font-size: clamp(34px, 5.4vw, 60px); line-height: 1.09;
      font-weight: 850; letter-spacing: -0.04em;
    }
    .hero-grad {
      background: linear-gradient(120deg, var(--accent) 0%, #C77C3A 48%, var(--sky) 100%);
      -webkit-background-clip: text; background-clip: text; color: transparent;
    }
    .hero-sub {
      margin: 0 auto 30px; max-width: 710px;
      font-size: clamp(15px, 1.8vw, 18px); color: var(--muted); line-height: 1.72;
    }
    .hero-ctas { display: flex; flex-wrap: wrap; justify-content: center; gap: 12px; margin-bottom: 26px; }

    /* Sliding-Indicator Command Bar */
    .install-shell {
      display: inline-flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 10px;
      padding: 6px 8px 6px 6px; border-radius: 16px;
      background: var(--surface); border: 1px solid var(--border);
      box-shadow: var(--glass-shadow); margin-bottom: 42px; max-width: 100%;
    }
    .seg-control {
      position: relative; display: inline-flex; align-items: center;
      padding: 3px; border-radius: 11px; background: var(--surface-2);
    }
    .seg-thumb {
      position: absolute; top: 3px; bottom: 3px; left: 0; border-radius: 8px;
      background: var(--surface); border: 1px solid var(--border);
      box-shadow: 0 2px 8px rgba(44,34,24,0.08);
      transition: transform 0.34s var(--ease-spring), width 0.34s var(--ease-spring);
      pointer-events: none;
    }
    .seg-btn {
      position: relative; z-index: 1; border: 0; background: transparent;
      padding: 5px 12px; border-radius: 8px; font-size: 12px; font-weight: 600;
      color: var(--muted); cursor: pointer; transition: color 0.2s ease;
    }
    .seg-btn.active { color: var(--ink); }
    .install-cmd {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 12.5px; color: var(--ink-2); padding: 0 8px;
      white-space: nowrap; overflow-x: auto; max-width: min(520px, 76vw);
    }

    /* 3D Perspective Tilt + Specular Sheen Showcase Frame */
    .tilt-wrap { perspective: 1400px; }
    .hero-frame {
      position: relative; border-radius: 26px; overflow: hidden;
      background: var(--surface); border: 1px solid var(--border);
      padding: 10px; box-shadow: var(--card-shadow);
      transform-style: preserve-3d;
      transition: transform 0.28s var(--ease-silk), box-shadow 0.3s var(--ease-silk);
    }
    .hero-frame::after {
      content: ""; position: absolute; inset: 0; pointer-events: none; border-radius: inherit;
      background: radial-gradient(560px circle at var(--mx, 50%) var(--my, 20%), rgba(255,255,255,0.22), transparent 55%);
      opacity: 0; transition: opacity 0.3s ease;
    }
    .hero-frame:hover::after { opacity: 1; }
    .hero-frame img {
      width: 100%; display: block; border-radius: 17px; cursor: zoom-in;
      border: 1px solid var(--border);
    }
    .film-pill {
      position: absolute; bottom: 24px; right: 24px; z-index: 4;
      display: inline-flex; align-items: center; gap: 9px;
      padding: 10px 18px; border-radius: 999px;
      background: rgba(20, 22, 30, 0.84); color: #FFFDF9;
      border: 1px solid rgba(255,255,255,0.22);
      backdrop-filter: blur(14px); font-size: 13px; font-weight: 600; cursor: pointer;
      box-shadow: 0 14px 36px rgba(0, 0, 0, 0.34);
      transition: transform 0.24s var(--ease-silk), background 0.2s ease;
    }
    .film-pill:hover { transform: translateY(-2px) scale(1.025); background: rgba(20, 22, 30, 0.94); }
    .play-ring {
      width: 22px; height: 22px; border-radius: 999px;
      background: linear-gradient(135deg, #E2A265, #9A5B25);
      display: inline-flex; align-items: center; justify-content: center;
      font-size: 10px; color: #FFFDF9; padding-left: 2px;
    }

    /* Metric Bento Strip */
    .stats-grid {
      display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px;
      margin: 26px 0 42px;
    }
    .stat-card {
      background: var(--surface); border: 1px solid var(--border);
      border-radius: 20px; padding: 20px 22px; text-align: left;
      box-shadow: var(--glass-shadow);
      transition: transform 0.24s var(--ease-silk), border-color 0.24s ease;
    }
    .stat-card:hover { transform: translateY(-3px); border-color: var(--accent-border); }
    .stat-num {
      font-size: 28px; font-weight: 850; letter-spacing: -0.03em; color: var(--accent);
      font-variant-numeric: tabular-nums; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    }
    .stat-label { font-size: 13px; color: var(--muted); margin-top: 4px; font-weight: 500; }

    /* Seamless 60fps Engine Marquee */
    .marquee-wrap {
      position: relative; overflow: hidden; padding: 14px 0 46px;
      mask-image: linear-gradient(90deg, transparent, #000 10%, #000 90%, transparent);
      -webkit-mask-image: linear-gradient(90deg, transparent, #000 10%, #000 90%, transparent);
    }
    .marquee-track {
      display: flex; gap: 12px; width: max-content;
      animation: mqScroll 38s linear infinite;
    }
    .marquee-wrap:hover .marquee-track { animation-play-state: paused; }
    @keyframes mqScroll {
      from { transform: translate3d(0, 0, 0); }
      to { transform: translate3d(-50%, 0, 0); }
    }
    .mq-pill {
      display: inline-flex; align-items: center; gap: 8px;
      padding: 8px 15px; border-radius: 999px;
      background: var(--surface); border: 1px solid var(--border);
      box-shadow: 0 3px 12px rgba(44,34,24,0.04); white-space: nowrap;
      transition: border-color 0.2s ease, transform 0.2s var(--ease-silk);
    }
    .mq-pill:hover { border-color: var(--accent-border); transform: translateY(-1px); }
    .mq-icon { width: 18px; height: 18px; object-fit: contain; flex-shrink: 0; border-radius: 4px; }
    html[data-theme="obsidian"] .mq-icon-mono { filter: invert(1) brightness(1.08); }
    .mq-name { font-size: 13px; font-weight: 700; color: var(--ink); }
    .mq-tier { font-size: 11px; color: var(--muted); font-family: ui-monospace, monospace; }

    /* Sections */
    .section { padding: 56px 0; }
    .section-head { text-align: center; max-width: 780px; margin: 0 auto 34px; }
    .kicker {
      display: inline-flex; align-items: center; gap: 6px;
      font-size: 11px; font-weight: 800; letter-spacing: 0.1em; text-transform: uppercase;
      color: var(--accent); padding: 4px 12px; border-radius: 999px;
      background: var(--accent-soft); border: 1px solid var(--accent-border);
      margin-bottom: 12px;
    }
    .section-head h2 {
      margin: 0 0 12px; font-size: clamp(26px, 3.4vw, 40px);
      line-height: 1.16; font-weight: 800; letter-spacing: -0.03em;
    }
    .section-head p { margin: 0; color: var(--muted); font-size: 15.5px; line-height: 1.72; }

    /* Showcase Shell */
    .showcase {
      background: var(--surface); border: 1px solid var(--border);
      border-radius: 26px; padding: 18px; box-shadow: var(--card-shadow);
    }
    .showcase-toolbar {
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px;
      padding: 4px 6px 14px;
    }
    .window-dots { display: inline-flex; gap: 6px; align-items: center; }
    .w-dot { width: 10px; height: 10px; border-radius: 999px; background: var(--border-strong); }
    .w-dot:nth-child(1) { background: #F87171; }
    .w-dot:nth-child(2) { background: #FBBF24; }
    .w-dot:nth-child(3) { background: #34D399; }

    .media-stage {
      position: relative; border-radius: 17px; overflow: hidden;
      border: 1px solid var(--border); background: var(--surface-2);
    }
    .media-stage img {
      width: 100%; display: block; cursor: zoom-in;
      transition: opacity 0.36s var(--ease-silk), transform 0.5s var(--ease-silk), filter 0.36s ease;
    }
    .media-stage img.swapping { opacity: 0.25; transform: scale(0.99); filter: blur(4px); }

    .bento-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; margin-top: 16px; }
    .bento-item {
      background: var(--bg); border: 1px solid var(--border);
      border-radius: 18px; padding: 18px 20px;
      transition: transform 0.24s var(--ease-silk), border-color 0.24s ease;
    }
    .bento-item:hover { transform: translateY(-2px); border-color: var(--accent-border); }
    .bento-item h3 { margin: 0 0 6px; font-size: 14.5px; font-weight: 700; color: var(--ink); }
    .bento-item p { margin: 0; font-size: 13px; color: var(--muted); line-height: 1.65; }

    /* Interactive 5-Tab Workbench Cinema */
    .tabs-bar-wrap { display: flex; justify-content: center; margin-bottom: 22px; overflow-x: auto; padding-bottom: 4px; }
    .tabs-bar {
      position: relative; display: inline-flex; align-items: center; gap: 4px;
      padding: 5px; border-radius: 999px;
      background: var(--surface); border: 1px solid var(--border);
      box-shadow: var(--glass-shadow);
    }
    .tabs-thumb {
      position: absolute; top: 5px; bottom: 5px; left: 0; border-radius: 999px;
      background: var(--accent-soft); border: 1px solid var(--accent-border);
      transition: transform 0.36s var(--ease-spring), width 0.36s var(--ease-spring);
      pointer-events: none;
    }
    .cinema-tab {
      position: relative; z-index: 1; border: 0; background: transparent;
      padding: 8px 16px; border-radius: 999px; font-size: 13px; font-weight: 650;
      color: var(--muted); cursor: pointer; white-space: nowrap;
      transition: color 0.2s ease;
    }
    .cinema-tab.active { color: var(--accent); }
    .cinema-meta {
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 14px;
      padding: 16px 8px 4px;
    }
    .cinema-meta p { margin: 0; font-size: 14px; color: var(--muted); max-width: 760px; }

    /* Smart Multi-Platform Downloads Hub */
    .dl-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; }
    .dl-card {
      position: relative; background: var(--surface); border: 1px solid var(--border);
      border-radius: 22px; padding: 24px;
      display: flex; flex-direction: column; justify-content: space-between; gap: 16px;
      box-shadow: var(--glass-shadow);
      transition: transform 0.26s var(--ease-silk), border-color 0.26s ease, box-shadow 0.26s var(--ease-silk);
    }
    .dl-card:hover { transform: translateY(-4px); border-color: var(--accent-border); box-shadow: var(--card-shadow); }
    .dl-card.featured {
      border-color: var(--accent-border);
      background: linear-gradient(180deg, var(--surface) 0%, var(--accent-soft) 100%);
    }
    .dl-card.os-match {
      border-color: var(--accent);
      box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 18%, transparent), var(--card-shadow);
    }
    .os-match-tag {
      display: none; position: absolute; top: -11px; right: 18px;
      padding: 2px 10px; border-radius: 999px; font-size: 10.5px; font-weight: 700;
      background: linear-gradient(135deg, #A4622A, #7F481A); color: #FFFDF9;
      box-shadow: 0 4px 12px rgba(154, 91, 37, 0.35);
    }
    .dl-card.os-match .os-match-tag { display: inline-flex; }
    .dl-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
    .dl-head h3 { margin: 0; font-size: 16.5px; font-weight: 750; }
    .dl-chip {
      font-family: ui-monospace, monospace; font-size: 10.5px; font-weight: 600;
      padding: 3px 9px; border-radius: 999px; background: var(--surface-2);
      color: var(--muted); border: 1px solid var(--border);
    }
    .dl-desc { margin: 8px 0 0; font-size: 13px; color: var(--muted); line-height: 1.6; }
    .dl-actions { display: flex; flex-wrap: wrap; gap: 8px; }

    .qr-banner {
      margin-top: 18px; background: var(--surface); border: 1px solid var(--accent-border);
      border-radius: 24px; padding: 26px 28px;
      display: grid; grid-template-columns: 1fr auto auto; gap: 22px; align-items: center;
      box-shadow: var(--glass-shadow);
    }
    .qr-box {
      display: flex; flex-direction: column; align-items: center; gap: 8px;
      background: var(--bg); border: 1px solid var(--border); border-radius: 18px; padding: 14px;
      text-align: center; transition: transform 0.24s var(--ease-silk);
    }
    .qr-box:hover { transform: translateY(-2px); }
    .qr-box svg { border-radius: 12px; border: 1px solid var(--border); display: block; }
    .qr-box span { font-size: 11.5px; font-weight: 650; color: var(--ink-2); }

    /* Docs Preview Bento */
    .docs-bento { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; }
    .doc-tile {
      background: var(--surface); border: 1px solid var(--border);
      border-radius: 20px; padding: 20px;
      display: flex; flex-direction: column; justify-content: space-between; gap: 12px;
      box-shadow: var(--glass-shadow);
      transition: transform 0.24s var(--ease-silk), border-color 0.24s ease;
    }
    .doc-tile:hover { transform: translateY(-3px); border-color: var(--accent-border); }
    .doc-tile-top { display: flex; align-items: center; justify-content: space-between; font-size: 11px; color: var(--accent); font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; }
    .doc-tile strong { display: block; font-size: 15px; margin-bottom: 4px; color: var(--ink); }
    .doc-tile p { margin: 0; font-size: 12.8px; color: var(--muted); line-height: 1.55; }

    /* Community & Footer */
    .community-card {
      background: var(--surface); border: 1px solid var(--border); border-radius: 26px;
      padding: 32px 34px; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 24px;
      box-shadow: var(--card-shadow);
    }
    .qq-card {
      display: flex; align-items: center; gap: 16px;
      background: var(--bg); border: 1px solid var(--border); border-radius: 20px; padding: 14px 18px;
    }
    .qq-card img { width: 104px; height: 104px; border-radius: 14px; border: 1px solid var(--border); object-fit: cover; cursor: zoom-in; }

    footer {
      border-top: 1px solid var(--border); margin-top: 52px; padding: 30px 0 48px;
      font-size: 12.5px; color: var(--muted);
    }
    .footer-inner { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 14px; }
    .footer-links { display: flex; flex-wrap: wrap; align-items: center; gap: 14px; }
    .footer-links a { color: var(--accent); font-weight: 600; }
    .footer-links a:hover { text-decoration: underline; }

    /* Lightbox (Video + HD Image Zoom) */
    .lightbox {
      position: fixed; inset: 0; z-index: 140;
      display: flex; align-items: center; justify-content: center; padding: 24px;
      background: rgba(13, 16, 23, 0.8); backdrop-filter: blur(12px);
      opacity: 0; pointer-events: none; transition: opacity 0.24s var(--ease-silk);
    }
    .lightbox.open { opacity: 1; pointer-events: auto; }
    .lightbox-card {
      width: 100%; max-width: 1080px; border-radius: 22px; overflow: hidden;
      background: #141824; border: 1px solid rgba(255,255,255,0.16);
      box-shadow: 0 32px 90px rgba(0,0,0,0.6);
      transform: scale(0.95) translateY(10px);
      transition: transform 0.28s var(--ease-spring);
    }
    .lightbox.open .lightbox-card { transform: scale(1) translateY(0); }
    .lightbox-bar {
      display: flex; align-items: center; justify-content: space-between;
      padding: 10px 16px; color: #F1F5F9; font-size: 13px; font-weight: 600;
      border-bottom: 1px solid rgba(255,255,255,0.1);
    }
    .lightbox-close {
      border: 0; background: rgba(255,255,255,0.12); color: #fff;
      width: 30px; height: 30px; border-radius: 999px; cursor: pointer; font-weight: 700;
    }
    .lightbox-close:hover { background: rgba(255,255,255,0.22); }
    .lightbox-body img, .lightbox-body video {
      width: 100%; max-height: 82vh; object-fit: contain; display: block; background: #0B0E14;
    }

    /* Floating Copy Toast */
    .toast {
      position: fixed; bottom: 26px; left: 50%; z-index: 160;
      transform: translate3d(-50%, 16px, 0) scale(0.95); opacity: 0; pointer-events: none;
      padding: 9px 18px; border-radius: 999px; font-size: 13px; font-weight: 600;
      background: var(--ink); color: var(--surface);
      box-shadow: 0 16px 40px rgba(0,0,0,0.25);
      transition: opacity 0.24s var(--ease-silk), transform 0.28s var(--ease-spring);
    }
    .toast.show { opacity: 1; transform: translate3d(-50%, 0, 0) scale(1); }

    @media (max-width: 980px) {
      .nav-links { display: none; }
      .stats-grid { grid-template-columns: repeat(2, 1fr); }
      .bento-3, .dl-grid, .docs-bento { grid-template-columns: 1fr; }
      .qr-banner { grid-template-columns: 1fr; text-align: center; justify-items: center; }
    }
    @media (prefers-reduced-motion: reduce) {
      .aura, .marquee-track, .live-dot { animation: none !important; }
      .reveal { opacity: 1 !important; transform: none !important; }
    }
  </style>
</head>
<body>
  <div class="scroll-progress" id="scrollProgress"></div>
  <div class="bg-stage" aria-hidden="true">
    <div class="bg-dots"></div>
    <div class="aura aura-1"></div>
    <div class="aura aura-2"></div>
  </div>

  <div class="nav-wrap">
    <header class="nav-bar" id="navBar">
      <a href="#" class="brand">
        <img src="./assets/icon.png" alt="Phasor" />
        <span>Phasor</span>
        <span class="ver-pill" data-live-version="tag">v${escapeHtml(appVersion)}</span>
      </a>
      <nav class="nav-links">
        <a href="#group-chat" data-zh="Agent 群聊" data-en="Group Chat">Agent 群聊</a>
        <a href="#agent-hub" data-zh="桌面浮窗" data-en="Agent Hub">桌面浮窗</a>
        <a href="#workbench" data-zh="工作台" data-en="Workbench">工作台</a>
        <a href="#downloads" data-zh="全端下载" data-en="Downloads">全端下载</a>
        <a href="./docs/" data-zh="文档中心" data-en="Docs">文档中心</a>
      </nav>
      <div class="nav-actions">
        <button type="button" class="btn btn-icon" id="themeBtn" title="Switch Theme" aria-label="Switch Theme">◐</button>
        <button type="button" class="btn" id="langBtn" style="padding:7px 12px;">EN</button>
        <a class="btn" href="${GITHUB_REPO}" target="_blank" rel="noopener noreferrer">GitHub</a>
        <a class="btn btn-primary" href="#downloads" data-zh="立即下载" data-en="Download">立即下载</a>
      </div>
    </header>
  </div>

  <main>
    <!-- Hero -->
    <section class="hero">
      <div class="container">
        <div class="reveal in">
          <span class="eyebrow">
            <span class="live-dot"></span>
            <span data-live-version="eyebrow" data-zh="v${escapeHtml(appVersion)} 现已发布 · 原生多 Agent 群聊 · 桌面浮窗 Agent Hub · 66 内置 MCP" data-en="v${escapeHtml(appVersion)} Live · Native Multi-Agent Group Chat · Floating Agent Hub · 66 MCP Tools">v${escapeHtml(appVersion)} 现已发布 · 原生多 Agent 群聊 · 桌面浮窗 Agent Hub · 66 内置 MCP</span>
          </span>
        </div>

        <h1 class="reveal in reveal-d1">
          <span data-zh="让你的全部 AI 编程引擎，" data-en="Unify Every AI Coding Engine">让你的全部 AI 编程引擎，</span><br />
          <span class="hero-grad" data-zh="在本地工作台里自主协作" data-en="in One Local-First Workbench">在本地工作台里自主协作</span>
        </h1>

        <p class="hero-sub reveal in reveal-d2" data-zh="开源、本地优先、零遥测的跨平台多 Agent 编排工作台。把 Claude Code、Codex、Antigravity、Gemini、Qwen、DeepSeek、Grok 拉进同一个群聊、空间画布、桌面浮窗与原生手机 App，代码与凭据始终留在你本机。" data-en="Open-source, local-first, zero-telemetry multi-agent workbench. Bring Claude Code, Codex, Antigravity, Gemini, Qwen, DeepSeek & Grok together across autonomous group chat, spatial canvas, floating Agent Hub, and native iOS/Android companion apps.">
          开源、本地优先、零遥测的跨平台多 Agent 编排工作台。把 Claude Code、Codex、Antigravity、Gemini、Qwen、DeepSeek、Grok 拉进同一个群聊、空间画布、桌面浮窗与原生手机 App，代码与凭据始终留在你本机。
        </p>

        <div class="hero-ctas reveal in reveal-d3">
          <a href="#downloads" class="btn btn-primary btn-lg" data-zh="⬇ 下载桌面端 & 手机 App" data-en="⬇ Download Desktop & Mobile">⬇ 下载桌面端 & 手机 App</a>
          <a href="./docs/" class="btn btn-soft btn-lg" data-zh="📖 探索文档中心" data-en="📖 Explore Docs">📖 探索文档中心</a>
          <a href="${GITHUB_REPO}" target="_blank" rel="noopener noreferrer" class="btn btn-lg">★ GitHub</a>
        </div>

        <div class="install-shell reveal in reveal-d3">
          <div class="seg-control" id="installSeg">
            <div class="seg-thumb" id="installThumb"></div>
            <button type="button" class="seg-btn active" data-cmd="brew install --cask --no-quarantine emo-xiaoyu/tap/phasor">macOS</button>
            <button type="button" class="seg-btn" data-cmd="winget install Phasor.Phasor">Windows</button>
            <button type="button" class="seg-btn" data-cmd="git clone https://github.com/emo-xiaoyu/Phasor.git && cd Phasor && pnpm install && pnpm dev:desktop">Source</button>
          </div>
          <code class="install-cmd" id="heroCmd">brew install --cask --no-quarantine emo-xiaoyu/tap/phasor</code>
          <button type="button" class="btn btn-soft" id="copyHeroCmd" style="padding:6px 13px;font-size:12px;" data-zh="复制命令" data-en="Copy">复制命令</button>
        </div>

        <div class="tilt-wrap reveal">
          <div class="hero-frame" id="heroTilt">
            <img src="./assets/phasor-hero-desktop-mobile.png" data-zoomable="true" data-zoom-title="Phasor Desktop & Mobile Workbench" alt="Phasor Desktop & Mobile Workbench" />
            <button type="button" class="film-pill" data-play-video="./assets/phasor-v5-promo-16x9.mp4" data-video-title="Phasor v5 Official Film">
              <span class="play-ring">▶</span>
              <span data-zh="观看 16:9 官方宣传片" data-en="Watch 16:9 Official Film">观看 16:9 官方宣传片</span>
            </button>
          </div>
        </div>

        <div class="stats-grid reveal">
          <div class="stat-card">
            <div class="stat-num">14+</div>
            <div class="stat-label" data-zh="主流 Agent 引擎统一 ACP v1.0 接入" data-en="Agent Engines via Unified ACP v1.0">主流 Agent 引擎统一 ACP v1.0 接入</div>
          </div>
          <div class="stat-card">
            <div class="stat-num">66</div>
            <div class="stat-label" data-zh="内置零侵入 MCP 工具（含浏览器/桌面）" data-en="Zero-Config Built-in MCP Tools">内置零侵入 MCP 工具（含浏览器/桌面）</div>
          </div>
          <div class="stat-card">
            <div class="stat-num">8 × 13</div>
            <div class="stat-label" data-zh="桌面浮窗形态 & 品牌灵动小灵" data-en="Floating HUD Forms & Living Bots">桌面浮窗形态 & 品牌灵动小灵</div>
          </div>
          <div class="stat-card">
            <div class="stat-num">5 端</div>
            <div class="stat-label" data-zh="Win / macOS / Linux / Android / iOS" data-en="Win / macOS / Linux / Android / iOS">Win / macOS / Linux / Android / iOS</div>
          </div>
        </div>
      </div>

      <!-- Seamless Infinite Engine Marquee -->
      <div class="marquee-wrap" aria-label="Supported Agent Engines">
        <div class="marquee-track">
          ${engineItems}${engineItems}
        </div>
      </div>
    </section>

    <!-- Flagship #1: Native Multi-Agent Group Chat -->
    <section class="section" id="group-chat">
      <div class="container">
        <div class="section-head reveal">
          <span class="kicker" data-zh="FLAGSHIP 01 · 原生多 AGENT 自主群聊" data-en="FLAGSHIP 01 · NATIVE MULTI-AGENT GROUP CHAT">FLAGSHIP 01 · 原生多 AGENT 自主群聊</span>
          <h2 data-zh="让不同模型的 AI 引擎在同一个群里自主辩论、独占认领与直出预览" data-en="Different AI Engines Debating, Auto-Claiming & Rendering in One Room">
            让不同模型的 AI 引擎在同一个群里自主辩论、独占认领与直出预览
          </h2>
          <p data-zh="发一条消息全员并发开场，基于 <phasor-floor/> 发言权引擎自动展开多轮交锋，配备同轮独占资源锁与 12 款 60fps 瓷釉 3D 动效表情。" data-en="Broadcast one prompt for parallel opening bursts, autonomous multi-turn <phasor-floor/> debates, capability-aware exclusive auto-claim with per-round locks, and 12 Porcelain 3D reactions.">
            发一条消息全员并发开场，基于 &lt;phasor-floor/&gt; 发言权引擎自动展开多轮交锋，配备同轮独占资源锁与 12 款 60fps 瓷釉 3D 动效表情。
          </p>
        </div>

        <div class="showcase reveal">
          <div class="showcase-toolbar">
            <div class="window-dots"><span class="w-dot"></span><span class="w-dot"></span><span class="w-dot"></span></div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" class="btn btn-soft" data-play-video="./assets/phasor-group-chat-walkthrough.mp4" data-video-title="Agent Group Chat 1280p Demo">
                ▶ <span data-zh="观看 1280p 群聊实录" data-en="Watch 1280p Demo">观看 1280p 群聊实录</span>
              </button>
            </div>
          </div>
          <div class="media-stage">
            <img id="groupShowcaseImg" src="./assets/screenshot-agent-group-chat-showcase-zh.png" data-zoomable="true" data-zoom-title="Native Multi-Agent Group Chat" alt="Phasor Native Multi-Agent Group Chat" loading="lazy" />
          </div>
          <div class="bento-3">
            <div class="bento-item">
              <h3 data-zh="🗣️ 自主多轮发言权引擎" data-en="🗣️ Autonomous Multi-Turn Floor">🗣️ 自主多轮发言权引擎</h3>
              <p data-zh="不 @ 全员并发开场，按精炼 / 自然 / 深度三档自主接话补刀并收敛结论；支持静音监听与 @ 唤醒。" data-en="Concurrent opening replies with Concise, Natural, and Deep debate modes, muted listening wake, and natural convergence.">不 @ 全员并发开场，按精炼 / 自然 / 深度三档自主接话补刀并收敛结论；支持静音监听与 @ 唤醒。</p>
            </div>
            <div class="bento-item">
              <h3 data-zh="🎯 独占认领 & 同轮资源锁" data-en="🎯 Exclusive Auto-Claim & Locks">🎯 独占认领 & 同轮资源锁</h3>
              <p data-zh="开放任务由首个匹配能力的引擎独占认领并静默取消竞态；浏览器与桌面操作自动加锁杜绝互相抢控。" data-en="Open tasks go to the first capable agent with silent preemption and per-round browser/desktop resource locks.">开放任务由首个匹配能力的引擎独占认领并静默取消竞态；浏览器与桌面操作自动加锁杜绝互相抢控。</p>
            </div>
            <div class="bento-item">
              <h3 data-zh="⚡ 共享状态板 & 临时 Worktree" data-en="⚡ Shared Board & Worktrees">⚡ 共享状态板 & 临时 Worktree</h3>
              <p data-zh="共享决策板 + 按需历史召回 MCP 工具；并发改代码自动分配独立临时 Worktree 并三路安全汇聚。" data-en="Shared room board, active recall MCP tools, and automatic ephemeral 3-way worktree isolation for parallel edits.">共享决策板 + 按需历史召回 MCP 工具；并发改代码自动分配独立临时 Worktree 并三路安全汇聚。</p>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Flagship #2: Desktop Floating Agent Hub (Mini HUD) -->
    <section class="section" id="agent-hub">
      <div class="container">
        <div class="section-head reveal">
          <span class="kicker" data-zh="FLAGSHIP 02 · 桌面浮窗 AGENT HUB" data-en="FLAGSHIP 02 · FLOATING AGENT HUB (MINI HUD)">FLAGSHIP 02 · 桌面浮窗 AGENT HUB</span>
          <h2 data-zh="零切窗掌控全员：13 位灵动小灵 · 8 种形态 · 多屏四边磁吸" data-en="Zero Window Switching: 13 Living Bots · 8 Forms · Multi-Monitor Snap">
            零切窗掌控全员：13 位灵动小灵 · 8 种形态 · 多屏四边磁吸
          </h2>
          <p data-zh="贴边常驻或最小化唤起，支持跨屏拖拽磁吸四边、全局快捷键一键聚焦追问、悬浮实时对话流与 +N -M 变更预览，以及拖拽/贴图多模态投喂。" data-en="Dock to any screen edge or secondary display with magnetic snap, global hotkey summon, live streaming transcript & +N -M diff peek, inline approvals, and multimodal drop.">
            贴边常驻或最小化唤起，支持跨屏拖拽磁吸四边、全局快捷键一键聚焦追问、悬浮实时对话流与 +N -M 变更预览，以及拖拽/贴图多模态投喂。
          </p>
        </div>

        <div class="showcase reveal">
          <div class="showcase-toolbar">
            <div class="window-dots"><span class="w-dot"></span><span class="w-dot"></span><span class="w-dot"></span></div>
            <div class="seg-control" id="hubViewSeg">
              <div class="seg-thumb" id="hubViewThumb"></div>
              <button type="button" class="seg-btn active" data-hub-view="featured" data-zh="桌宠 & 边缘胶囊" data-en="Pets & Capsule">桌宠 & 边缘胶囊</button>
              <button type="button" class="seg-btn" data-hub-view="all8" data-zh="全部 8 种形态 & 光丝剧场" data-en="All 8 Forms & Silk Stage">全部 8 种形态 & 光丝剧场</button>
            </div>
          </div>
          <div class="media-stage">
            <img id="hubShowcaseImg" src="./assets/screenshot-agent-hub-showcase-zh.png" data-zoomable="true" data-zoom-title="Desktop Floating Agent Hub" alt="Phasor Desktop Floating Agent Hub" loading="lazy" />
          </div>
          <div class="bento-3">
            <div class="bento-item">
              <h3 data-zh="🧲 多屏磁吸 & 全局快捷键" data-en="🧲 Multi-Monitor Snap & Hotkey">🧲 多屏磁吸 & 全局快捷键</h3>
              <p data-zh="拖到任意屏幕边缘自动吸附，默认 Alt+Shift+H 秒开聚焦输入框，隐藏时自动暂停动效零 GPU 空转。" data-en="Snap across monitors and edges smoothly, summon with Alt+Shift+H, and auto-pause animations when hidden.">拖到任意屏幕边缘自动吸附，默认 Alt+Shift+H 秒开聚焦输入框，隐藏时自动暂停动效零 GPU 空转。</p>
            </div>
            <div class="bento-item">
              <h3 data-zh="💬 实时对话流 & 模型切换" data-en="💬 Live Transcript & Pickers">💬 实时对话流 & 模型切换</h3>
              <p data-zh="浮窗内直接展开实时流式回复与工具进度，原地切换项目目录、模型与执行模式，完整支持多题 HITL。" data-en="Stream live replies and tool diffs right inside the floating card, with workspace, model, mode pickers & multi-question HITL.">浮窗内直接展开实时流式回复与工具进度，原地切换项目目录、模型与执行模式，完整支持多题 HITL。</p>
            </div>
            <div class="bento-item">
              <h3 data-zh="📎 拖拽/贴图投喂 & Shift 擂台" data-en="📎 Multimodal Drop & Arena">📎 拖拽/贴图投喂 & Shift 擂台</h3>
              <p data-zh="截图、文件或文本直接拖给任意小灵或 Ctrl+V 贴图，按住 Shift 多选多位引擎一键开启并行与 AI 擂台。" data-en="Drop screenshots/files onto any bot or paste with Ctrl+V; Shift+Click multiple bots to launch parallel runs or Arena.">截图、文件或文本直接拖给任意小灵或 Ctrl+V 贴图，按住 Shift 多选多位引擎一键开启并行与 AI 擂台。</p>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Interactive 5-Tab Core Workbench Cinema -->
    <section class="section" id="workbench">
      <div class="container">
        <div class="section-head reveal">
          <span class="kicker" data-zh="UNIFIED WORKBENCH · 全链路多视图工作台" data-en="UNIFIED WORKBENCH · MULTI-VIEW ORCHESTRATION">UNIFIED WORKBENCH · 全链路多视图工作台</span>
          <h2 data-zh="编排 DAG、空间画布、内置浏览器与手机远程控制，一气呵成" data-en="Staged DAGs, Spatial Canvas, CDP Browser & Native Mobile Control">
            编排 DAG、空间画布、内置浏览器与手机远程控制，一气呵成
          </h2>
        </div>

        <div class="tabs-bar-wrap reveal">
          <div class="tabs-bar" id="cinemaTabs">
            <div class="tabs-thumb" id="cinemaThumb"></div>
            <button type="button" class="cinema-tab active" data-cinema="dag" data-zh="✦ 编排 DAG & 擂台" data-en="✦ Staged DAG & Arena">✦ 编排 DAG & 擂台</button>
            <button type="button" class="cinema-tab" data-cinema="mobile" data-zh="📱 手机端 & 隧道" data-en="📱 Mobile & Tunnels">📱 手机端 & 隧道</button>
            <button type="button" class="cinema-tab" data-cinema="preview" data-zh="🎨 全引擎内联预览" data-en="🎨 Inline Previews">🎨 全引擎内联预览</button>
            <button type="button" class="cinema-tab" data-cinema="canvas" data-zh="🗺 空间画布 & 看板" data-en="🗺 Canvas & Board">🗺 空间画布 & 看板</button>
            <button type="button" class="cinema-tab" data-cinema="engines" data-zh="⚙ 引擎池 & 费用" data-en="⚙ Engines & Cost">⚙ 引擎池 & 费用</button>
          </div>
        </div>

        <div class="showcase reveal">
          <div class="media-stage">
            <img id="cinemaImg" src="./assets/screenshot-delegation-drawer.png" data-zoomable="true" data-zoom-title="Staged DAG Delegation" alt="Phasor Workbench" loading="lazy" />
          </div>
          <div class="cinema-meta">
            <p id="cinemaDesc"></p>
            <div id="cinemaAction"></div>
          </div>
        </div>
      </div>
    </section>

    <!-- Multi-Platform & Mobile Download Hub -->
    <section class="section" id="downloads">
      <div class="container">
        <div class="section-head reveal">
          <span class="kicker" data-zh="MULTI-PLATFORM · 全端下载中心" data-en="MULTI-PLATFORM · DOWNLOAD HUB">MULTI-PLATFORM · 全端下载中心</span>
          <h2 data-zh="桌面工作台与原生手机 App，一站获取" data-en="Desktop Workbenches & Native Mobile Companions">
            桌面工作台与原生手机 App，一站获取
          </h2>
          <p data-zh="桌面端内置独立后台 Daemon、66 工具 MCP 与桌面浮窗 Agent Hub；移动端提供原生 Android APK、iOS AltStore/IPA 与免安装 PWA。" data-en="Desktop builds bundle the standalone daemon, 66-tool MCP server, and floating Agent Hub. Pair with native Android APK, iOS AltStore/IPA, or zero-install PWA.">
            桌面端内置独立后台 Daemon、66 工具 MCP 与桌面浮窗 Agent Hub；移动端提供原生 Android APK、iOS AltStore/IPA 与免安装 PWA。
          </p>
        </div>

        <div class="dl-grid reveal">
          <div class="dl-card" data-os="windows">
            <span class="os-match-tag" data-zh="推荐您的系统" data-en="Your OS">推荐您的系统</span>
            <div>
              <div class="dl-head">
                <h3>Windows</h3>
                <span class="dl-chip" data-dl-size="winExe">x64 · .exe${dl.winExe.sizeMb ? ` · ${escapeHtml(dl.winExe.sizeMb)}` : ''}</span>
              </div>
              <p class="dl-desc" data-zh="NSIS 安装程序，内置 Windows 原生 UIA 桌面驱动与独立终端宿主。点击直接下载安装包。" data-en="NSIS installer with native Windows UIA desktop automation and terminal host. Direct instant download.">NSIS 安装程序，内置 Windows 原生 UIA 桌面驱动与独立终端宿主。点击直接下载安装包。</p>
            </div>
            <div class="dl-actions">
              <a class="btn btn-primary" href="${escapeHtml(dl.winExe.url)}" download="${escapeHtml(dl.winExe.name)}" data-dl-slot="winExe" data-dl-name="${escapeHtml(dl.winExe.name)}" data-zh="⬇ 直接下载 .exe" data-en="⬇ Download .exe">⬇ 直接下载 .exe</a>
              <button type="button" class="btn" data-copy="winget install Phasor.Phasor">WinGet</button>
            </div>
          </div>

          <div class="dl-card" data-os="macos">
            <span class="os-match-tag" data-zh="推荐您的系统" data-en="Your OS">推荐您的系统</span>
            <div>
              <div class="dl-head">
                <h3>macOS</h3>
                <span class="dl-chip" data-dl-size="macArm64">arm64 & x64 · .dmg${dl.macArm64.sizeMb ? ` · ${escapeHtml(dl.macArm64.sizeMb)}` : ''}</span>
              </div>
              <p class="dl-desc" data-zh="全面支持 Apple Silicon (M 系列) 与 Intel 芯片，点击直接下载 DMG，或用 Homebrew 一行安装升级。" data-en="Direct DMG installers for Apple Silicon (M-series) and Intel Macs, plus official Homebrew Tap.">全面支持 Apple Silicon (M 系列) 与 Intel 芯片，点击直接下载 DMG，或用 Homebrew 一行安装升级。</p>
            </div>
            <div class="dl-actions">
              <a class="btn btn-primary" href="${escapeHtml(dl.macArm64.url)}" download="${escapeHtml(dl.macArm64.name)}" data-dl-slot="macArm64" data-dl-name="${escapeHtml(dl.macArm64.name)}" data-zh="⬇ Apple Silicon" data-en="⬇ Apple Silicon">⬇ Apple Silicon</a>
              <a class="btn" href="${escapeHtml(dl.macX64.url)}" download="${escapeHtml(dl.macX64.name)}" data-dl-slot="macX64" data-dl-name="${escapeHtml(dl.macX64.name)}" data-zh="⬇ Intel .dmg" data-en="⬇ Intel .dmg">⬇ Intel .dmg</a>
              <button type="button" class="btn" data-copy="brew install --cask --no-quarantine emo-xiaoyu/tap/phasor">Homebrew</button>
            </div>
          </div>

          <div class="dl-card" data-os="linux">
            <span class="os-match-tag" data-zh="推荐您的系统" data-en="Your OS">推荐您的系统</span>
            <div>
              <div class="dl-head">
                <h3>Linux</h3>
                <span class="dl-chip" data-dl-size="linuxAppImage">x64 · AppImage / .deb${dl.linuxDeb.sizeMb ? ` · ${escapeHtml(dl.linuxDeb.sizeMb)}` : ''}</span>
              </div>
              <p class="dl-desc" data-zh="已正式收录于 AppImageHub 官方目录，支持直接下载免安装 AppImage 与 Debian / Ubuntu .deb 包。" data-en="Direct downloads for portable AppImage and Debian/Ubuntu .deb packages, also listed on AppImageHub.">已正式收录于 AppImageHub 官方目录，支持直接下载免安装 AppImage 与 Debian / Ubuntu .deb 包。</p>
            </div>
            <div class="dl-actions">
              <a class="btn btn-primary" href="${escapeHtml(dl.linuxAppImage.url)}" download="${escapeHtml(dl.linuxAppImage.name)}" data-dl-slot="linuxAppImage" data-dl-name="${escapeHtml(dl.linuxAppImage.name)}" data-zh="⬇ AppImage" data-en="⬇ AppImage">⬇ AppImage</a>
              <a class="btn" href="${escapeHtml(dl.linuxDeb.url)}" download="${escapeHtml(dl.linuxDeb.name)}" data-dl-slot="linuxDeb" data-dl-name="${escapeHtml(dl.linuxDeb.name)}" data-zh="⬇ .deb 安装包" data-en="⬇ .deb">⬇ .deb 安装包</a>
            </div>
          </div>

          <div class="dl-card featured" data-os="android">
            <span class="os-match-tag" data-zh="推荐您的设备" data-en="Your Device">推荐您的设备</span>
            <div>
              <div class="dl-head">
                <h3 data-zh="Android 原生伴侣" data-en="Android Native App">Android 原生伴侣</h3>
                <span class="dl-chip" data-dl-size="androidApk">Kotlin · .apk${dl.androidApk.sizeMb ? ` · ${escapeHtml(dl.androidApk.sizeMb)}` : ''}</span>
              </div>
              <p class="dl-desc" data-zh="Jetpack Compose Material 3 正式签名通用 APK，点击直下安装，支持应用内直装升级与原生扫码配对。" data-en="Signed universal Material 3 Expressive APK with direct instant download, in-app upgrades, and QR scanner.">Jetpack Compose Material 3 正式签名通用 APK，点击直下安装，支持应用内直装升级与原生扫码配对。</p>
            </div>
            <div class="dl-actions">
              <a class="btn btn-primary" href="${escapeHtml(dl.androidApk.url)}" download="${escapeHtml(dl.androidApk.name)}" data-dl-slot="androidApk" data-dl-name="${escapeHtml(dl.androidApk.name)}" data-zh="⬇ 直接下载 APK" data-en="⬇ Download APK">⬇ 直接下载 APK</a>
              <a class="btn" href="./docs/#mobile" data-zh="安装指南" data-en="Guide">安装指南</a>
            </div>
          </div>

          <div class="dl-card featured" data-os="ios">
            <span class="os-match-tag" data-zh="推荐您的设备" data-en="Your Device">推荐您的设备</span>
            <div>
              <div class="dl-head">
                <h3 data-zh="iOS 原生伴侣" data-en="iOS Native App">iOS 原生伴侣</h3>
                <span class="dl-chip" data-dl-size="iosIpa">SwiftUI · .ipa${dl.iosIpa.sizeMb ? ` · ${escapeHtml(dl.iosIpa.sizeMb)}` : ''}</span>
              </div>
              <p class="dl-desc" data-zh="SwiftUI 液态玻璃原生体验，支持 Face ID 应用锁与语音输入。一键复制官方 AltStore 订阅源或直接下载 IPA。" data-en="Native SwiftUI Liquid Glass app with Face ID lock and voice input via AltStore/SideStore source or direct IPA.">SwiftUI 液态玻璃原生体验，支持 Face ID 应用锁与语音输入。一键复制官方 AltStore 订阅源或直接下载 IPA。</p>
            </div>
            <div class="dl-actions">
              <button type="button" class="btn btn-primary" data-copy="${escapeHtml(altstoreSiteUrl)}" data-zh="复制 AltStore 源" data-en="Copy AltStore Source">复制 AltStore 源</button>
              <a class="btn" href="${escapeHtml(dl.iosIpa.url)}" download="${escapeHtml(dl.iosIpa.name)}" data-dl-slot="iosIpa" data-dl-name="${escapeHtml(dl.iosIpa.name)}" data-zh="⬇ 直接下载 IPA" data-en="⬇ Download .ipa">⬇ 直接下载 IPA</a>
            </div>
          </div>

          <div class="dl-card">
            <div>
              <div class="dl-head">
                <h3 data-zh="手机网页 / PWA" data-en="Mobile Web / PWA">手机网页 / PWA</h3>
                <span class="dl-chip">Zero-Install · HTTPS</span>
              </div>
              <p class="dl-desc" data-zh="无需安装 App：在桌面端「设置 → 手机与远程访问」开启局域网 / Cloudflare / Tailscale 隧道，扫码添加到主屏幕即用。" data-en="Zero install: enable LAN, Cloudflare Tunnel, or Tailscale Serve in Desktop Settings and scan the 6-digit QR code.">无需安装 App：在桌面端「设置 → 手机与远程访问」开启局域网 / Cloudflare / Tailscale 隧道，扫码添加到主屏幕即用。</p>
            </div>
            <div class="dl-actions">
              <a class="btn btn-soft" href="./docs/#mobile" data-zh="查看配对教程 →" data-en="Pairing Guide →">查看配对教程 →</a>
              <a class="btn" href="${GITHUB_RELEASES}" target="_blank" rel="noopener noreferrer" data-zh="全部产物 ↗" data-en="All Artifacts ↗">全部产物 ↗</a>
            </div>
          </div>
        </div>

        <div class="qr-banner reveal">
          <div>
            <span class="kicker" data-zh="INSTANT SCAN · 手机扫码获取" data-en="INSTANT SCAN · SCAN ON PHONE">INSTANT SCAN · 手机扫码获取</span>
            <h3 style="margin:2px 0 8px;font-size:20px;letter-spacing:-0.02em;" data-zh="正在电脑上浏览？拿手机直接扫码安装移动端" data-en="Browsing on Desktop? Scan Straight on Your Phone">
              正在电脑上浏览？拿手机直接扫码安装移动端
            </h3>
            <p style="margin:0;font-size:13.5px;color:var(--muted);line-height:1.68;" data-zh="左码手机扫码直接触发 Android .apk 下载（无需打开 GitHub 页面）；右码为本域名托管的 iOS AltStore / SideStore 订阅源（${escapeHtml(altstoreSiteUrl)}）。" data-en="Scan left on Android to download the latest .apk immediately, or scan right for our CDN-hosted iOS AltStore / SideStore source feed (${escapeHtml(altstoreSiteUrl)}).">
              左码手机扫码直接触发 Android .apk 下载（无需打开 GitHub 页面）；右码为本域名托管的 iOS AltStore / SideStore 订阅源（${escapeHtml(altstoreSiteUrl)}）。
            </p>
          </div>
          <div class="qr-box">
            ${androidApkQr}
            <span data-zh="Android APK 扫码直下" data-en="Direct Android APK">Android APK 扫码直下</span>
          </div>
          <div class="qr-box">
            ${altstoreQr}
            <span data-zh="iOS AltStore 源" data-en="iOS AltStore Feed">iOS AltStore 源</span>
          </div>
        </div>
      </div>
    </section>

    <!-- Documentation Portal Entry -->
    <section class="section">
      <div class="container">
        <div class="section-head reveal">
          <span class="kicker" data-zh="DOCUMENTATION · 沉浸式文档中心" data-en="DOCUMENTATION · KNOWLEDGE HUB">DOCUMENTATION · 沉浸式文档中心</span>
          <h2 data-zh="支持 Ctrl+K 全文瞬搜与实时目录跟随的官方技术文档" data-en="Official Docs with Ctrl+K Instant Search & Live Scroll-Spy TOC">
            支持 Ctrl+K 全文瞬搜与实时目录跟随的官方技术文档
          </h2>
        </div>

        <div class="docs-bento reveal">
          <a class="doc-tile" href="./docs/#zh-guide">
            <div class="doc-tile-top"><span>Guide</span><span>→</span></div>
            <div>
              <strong data-zh="全景功能与快速开始" data-en="Quick Start & Overview">全景功能与快速开始</strong>
              <p data-zh="源码构建、桌面与无头启动、14+ 引擎与 66 工具总览" data-en="Setup, desktop & headless run, 14+ engines & 66 MCP tools">源码构建、桌面与无头启动、14+ 引擎与 66 工具总览</p>
            </div>
          </a>
          <a class="doc-tile" href="./docs/#mobile">
            <div class="doc-tile-top"><span>Mobile</span><span>→</span></div>
            <div>
              <strong data-zh="原生移动端伴侣指南" data-en="Native Mobile Companion">原生移动端伴侣指南</strong>
              <p data-zh="Android / iOS 装机、Cloudflare & Tailscale 免重扫配对" data-en="Android / iOS installs, Cloudflare & Tailscale remote pairing">Android / iOS 装机、Cloudflare & Tailscale 免重扫配对</p>
            </div>
          </a>
          <a class="doc-tile" href="./docs/#acp">
            <div class="doc-tile-top"><span>Protocol</span><span>→</span></div>
            <div>
              <strong data-zh="统一 ACP 标准 v1.0" data-en="Unified ACP Standard">统一 ACP 标准 v1.0</strong>
              <p data-zh="Tier A/B/C 分层架构、执行面解耦与自定义 ACP 接入" data-en="Tier A/B/C architecture, transport decoupling & custom agents">Tier A/B/C 分层架构、执行面解耦与自定义 ACP 接入</p>
            </div>
          </a>
          <a class="doc-tile" href="./docs/#release-notes">
            <div class="doc-tile-top"><span data-live-version="tag">v${escapeHtml(appVersion)}</span><span>→</span></div>
            <div>
              <strong data-zh="版本演进与更新日志" data-en="Release Notes & Artifacts">版本演进与更新日志</strong>
              <p data-live-version="changelog" data-zh="从 v0.1.0 到 v${escapeHtml(appVersion)} 的全历史版本更新记录与安装包说明" data-en="Full historical changelog from v0.1.0 to v${escapeHtml(appVersion)}">从 v0.1.0 到 v${escapeHtml(appVersion)} 的全历史版本更新记录与安装包说明</p>
            </div>
          </a>
        </div>
      </div>
    </section>

    <!-- Community -->
    <section class="section">
      <div class="container">
        <div class="community-card reveal">
          <div style="max-width:560px;">
            <span class="kicker" data-zh="OPEN SOURCE COMMUNITY · 交流社区" data-en="OPEN SOURCE COMMUNITY · JOIN US">OPEN SOURCE COMMUNITY · 交流社区</span>
            <h2 style="margin:4px 0 10px;font-size:26px;letter-spacing:-0.025em;" data-zh="加入 Phasor 社区，一起打磨下一代多 Agent 工作台" data-en="Join the Phasor Community">
              加入 Phasor 社区，一起打磨下一代多 Agent 工作台
            </h2>
            <p style="margin:0 0 18px;font-size:14px;color:var(--muted);line-height:1.7;" data-zh="分享多引擎编排实战、反馈 Bug 与功能建议、第一时间体验各平台测试包。欢迎在 GitHub 点 Star、提 Issue 或参与 PR。" data-en="Share multi-agent workflows, report bugs, request features, and grab early cross-platform builds on GitHub or our QQ user group.">
              分享多引擎编排实战、反馈 Bug 与功能建议、第一时间体验各平台测试包。欢迎在 GitHub 点 Star、提 Issue 或参与 PR。
            </p>
            <div style="display:flex;flex-wrap:wrap;gap:10px;">
              <a class="btn btn-primary" href="${GITHUB_REPO}" target="_blank" rel="noopener noreferrer">★ GitHub Repository</a>
              <a class="btn" href="./docs/#security" data-zh="代码签名与安全隐私" data-en="Code Signing & Privacy">代码签名与安全隐私</a>
            </div>
          </div>
          <div class="qq-card">
            <img src="./assets/qq-group-qr.jpg" data-zoomable="true" data-zoom-title="Phasor QQ Group: 1077815165" alt="Phasor QQ Group QR" loading="lazy" />
            <div>
              <div style="font-weight:750;font-size:15px;" data-zh="Phasor 官方 QQ 交流群" data-en="Phasor QQ Group">Phasor 官方 QQ 交流群</div>
              <div style="font-family:ui-monospace,monospace;font-size:16px;font-weight:800;color:var(--accent);margin:4px 0;">1077815165</div>
              <button type="button" class="btn btn-soft" style="padding:4px 10px;font-size:11.5px;margin-top:4px;" data-copy="1077815165" data-zh="复制群号" data-en="Copy ID">复制群号</button>
            </div>
          </div>
        </div>
      </div>
    </section>
  </main>

  <footer>
    <div class="container footer-inner">
      <div>
        <strong>Phasor <span data-live-version="tag">v${escapeHtml(appVersion)}</span></strong> ·
        <span data-zh="GNU GPL-3.0 开源 · 本地优先零遥测" data-en="GNU GPL-3.0 Open Source · Local-First & Zero Telemetry">GNU GPL-3.0 开源 · 本地优先零遥测</span>
      </div>
      <div class="footer-links">
        <span><span data-zh="Windows 代码签名由" data-en="Code signing by">Windows 代码签名由</span> <a href="https://signpath.io" target="_blank" rel="noopener noreferrer">SignPath.io</a></span>
        <a href="./docs/" data-zh="文档中心" data-en="Docs">文档中心</a>
        <a href="./altstore-source.json">AltStore JSON</a>
        <a href="${GITHUB_REPO}" target="_blank" rel="noopener noreferrer">GitHub</a>
      </div>
    </div>
  </footer>

  <!-- Unified Lightbox for Video & HD Image Zoom -->
  <div class="lightbox" id="lightbox" role="dialog" aria-modal="true">
    <div class="lightbox-card">
      <div class="lightbox-bar">
        <span id="lightboxTitle">Phasor</span>
        <button type="button" class="lightbox-close" id="lightboxClose" aria-label="Close">✕</button>
      </div>
      <div class="lightbox-body" id="lightboxBody"></div>
    </div>
  </div>

  <div class="toast" id="toast"></div>

  <script>
    (() => {
      // ── Persisted Theme & Locale ──
      let lang = localStorage.getItem('phasor_site_lang') || ((navigator.language || '').toLowerCase().startsWith('zh') ? 'zh' : 'en');
      let theme = localStorage.getItem('phasor_site_theme') || 'porcelain';
      let hubView = 'featured';
      let activeCinema = 'dag';

      const CINEMA_DATA = {
        dag: {
          img: './assets/screenshot-delegation-drawer.png',
          titleZh: '阶段汇聚 DAG 内联委派',
          titleEn: 'Staged DAG Inline Delegation',
          descZh: '支持并行、串行、菱形汇聚 DAG 与有限轮次迭代审查，搭配隔离 Worktree 的 AI 方案擂台与一键 PR + CI 自动修复。',
          descEn: 'Parallel, pipeline, diamond DAG, and bounded critic loops paired with isolated Worktree Agent Arena comparisons and one-click PR + CI auto-fix.',
          video: './assets/phasor-walkthrough.mp4',
          ctaZh: '▶ 观看 DAG 实录',
          ctaEn: '▶ Watch DAG Demo'
        },
        mobile: {
          img: './assets/screenshot-remote-mobile.png',
          titleZh: '原生手机端 & 远程隧道',
          titleEn: 'Native Mobile & HTTPS Tunnels',
          descZh: '原生 Android (Kotlin M3) 与 iOS (SwiftUI 液态玻璃) 伴侣 App，局域网 / Cloudflare / Tailscale 一键穿透与 6 位扫码配对，随时在手机审 Diff 与批权限。',
          descEn: 'Native Android (Kotlin M3) and iOS (SwiftUI Liquid Glass) companion apps paired over LAN, Cloudflare Tunnel, or Tailscale Serve with 6-digit QR codes.',
          href: './docs/#mobile',
          ctaZh: '移动端指南 →',
          ctaEn: 'Mobile Guide →'
        },
        preview: {
          img: './assets/screenshot-workbench-preview.png',
          titleZh: '全引擎聊天内联交互预览',
          titleEn: 'Universal Inline Interactive Previews',
          descZh: '全引擎统一支持对话内联运行交互式 HTML / React / Mermaid / SVG / Three.js 卡片、Excel/Word/PPT/PDF 文档卡片以及内置 CDP 浏览器操控 HUD。',
          descEn: 'Run interactive HTML, React, Mermaid, SVG, Three.js, Excel, Word, PPT, and PDF cards directly inside chat across every engine, backed by a native CDP browser HUD.',
          video: './assets/phasor-subtopic-walkthrough.mp4',
          ctaZh: '▶ 观看协作分屏演示',
          ctaEn: '▶ Watch Split-View Demo'
        },
        canvas: {
          img: './assets/screenshot-canvas-view.png',
          titleZh: '无限二维空间画布 & 任务看板',
          titleEn: 'Infinite Spatial Canvas & Kanban 2.0',
          descZh: '二维无限空间画布同屏平铺多位引擎窗口与 Daemon 流水线，搭配任务看板 2.0 拖列自动开跑/预审、心跳巡检与安全归档恢复。',
          descEn: 'Arrange live multi-engine sessions on an infinite 2D canvas with daemon-backed pipelines, paired with Kanban Board 2.0 drag triggers and safe archive/restore.',
          href: './docs/#zh-guide',
          ctaZh: '全景功能指南 →',
          ctaEn: 'Full Guide →'
        },
        engines: {
          img: './assets/screenshot-settings-engines.png',
          titleZh: '14+ 引擎管控 & 费用统计仪表盘',
          titleEn: '14+ Engine Hub & Usage Analytics',
          descZh: '一键检测/安装/升级全部 CLI，多账号隔离槽位 + 第三方服务商内存分发（不改原生配置），实时追踪 5h/周额度与 12 周 Token 费用热力图。',
          descEn: 'One-click CLI install & updates, isolated multi-account slots, in-memory third-party provider routing, live 5h/weekly quota probes, and 12-week cost heatmaps.',
          href: './docs/#acp',
          ctaZh: '统一 ACP 标准 →',
          ctaEn: 'ACP Standard →'
        }
      };

      const toastEl = document.getElementById('toast');
      let toastTimer = null;
      function showToast(msg) {
        toastEl.textContent = msg;
        toastEl.classList.add('show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2100);
      }

      function applyTheme() {
        document.documentElement.setAttribute('data-theme', theme);
        document.getElementById('themeBtn').textContent = theme === 'obsidian' ? '☀' : '◐';
      }

      function positionThumb(containerId, thumbId, activeSelector) {
        const box = document.getElementById(containerId);
        const thumb = document.getElementById(thumbId);
        const active = box?.querySelector(activeSelector);
        if (!box || !thumb || !active) return;
        const br = box.getBoundingClientRect();
        const ar = active.getBoundingClientRect();
        thumb.style.width = ar.width + 'px';
        thumb.style.transform = 'translate3d(' + (ar.left - br.left) + 'px, 0, 0)';
      }

      function swapImgSmooth(imgEl, nextSrc, nextTitle) {
        if (!imgEl || imgEl.getAttribute('src') === nextSrc) return;
        imgEl.classList.add('swapping');
        setTimeout(() => {
          imgEl.src = nextSrc;
          if (nextTitle) imgEl.setAttribute('data-zoom-title', nextTitle);
          imgEl.onload = () => imgEl.classList.remove('swapping');
          setTimeout(() => imgEl.classList.remove('swapping'), 260);
        }, 140);
      }

      function updateHubMedia() {
        const hImg = document.getElementById('hubShowcaseImg');
        if (!hImg) return;
        const src =
          hubView === 'all8'
            ? './assets/screenshot-agent-hub.png'
            : lang === 'zh'
              ? './assets/screenshot-agent-hub-showcase-zh.png'
              : './assets/screenshot-agent-hub-showcase-en.png';
        swapImgSmooth(hImg, src, 'Desktop Floating Agent Hub');
      }

      function renderCinema(key, animate = true) {
        activeCinema = key;
        const data = CINEMA_DATA[key];
        if (!data) return;
        const img = document.getElementById('cinemaImg');
        if (animate) swapImgSmooth(img, data.img, lang === 'zh' ? data.titleZh : data.titleEn);
        else img.src = data.img;
        document.getElementById('cinemaDesc').textContent = lang === 'zh' ? data.descZh : data.descEn;
        const act = document.getElementById('cinemaAction');
        if (data.video) {
          act.innerHTML =
            '<button type="button" class="btn btn-soft" data-play-video="' +
            data.video +
            '" data-video-title="' +
            (lang === 'zh' ? data.titleZh : data.titleEn) +
            '">' +
            (lang === 'zh' ? data.ctaZh : data.ctaEn) +
            '</button>';
        } else {
          act.innerHTML =
            '<a class="btn btn-soft" href="' +
            data.href +
            '">' +
            (lang === 'zh' ? data.ctaZh : data.ctaEn) +
            '</a>';
        }
      }

      function applyLang() {
        document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
        document.getElementById('langBtn').textContent = lang === 'zh' ? 'EN' : '中文';
        document.querySelectorAll('[data-zh][data-en]').forEach((el) => {
          el.textContent = lang === 'zh' ? el.getAttribute('data-zh') : el.getAttribute('data-en');
        });
        const gImg = document.getElementById('groupShowcaseImg');
        if (gImg) {
          gImg.src =
            lang === 'zh'
              ? './assets/screenshot-agent-group-chat-showcase-zh.png'
              : './assets/screenshot-agent-group-chat-showcase-en.png';
        }
        updateHubMedia();
        renderCinema(activeCinema, false);
        requestAnimationFrame(() => {
          positionThumb('installSeg', 'installThumb', '.seg-btn.active');
          positionThumb('hubViewSeg', 'hubViewThumb', '.seg-btn.active');
          positionThumb('cinemaTabs', 'cinemaThumb', '.cinema-tab.active');
        });
      }

      document.getElementById('themeBtn').addEventListener('click', () => {
        theme = theme === 'porcelain' ? 'obsidian' : 'porcelain';
        localStorage.setItem('phasor_site_theme', theme);
        applyTheme();
      });

      document.getElementById('langBtn').addEventListener('click', () => {
        lang = lang === 'zh' ? 'en' : 'zh';
        localStorage.setItem('phasor_site_lang', lang);
        applyLang();
      });

      // Install segmented switcher
      document.getElementById('installSeg').addEventListener('click', (e) => {
        const btn = e.target.closest('.seg-btn');
        if (!btn) return;
        document.querySelectorAll('#installSeg .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
        document.getElementById('heroCmd').textContent = btn.getAttribute('data-cmd') || '';
        positionThumb('installSeg', 'installThumb', '.seg-btn.active');
      });

      document.getElementById('copyHeroCmd').addEventListener('click', () => {
        const text = document.getElementById('heroCmd').textContent || '';
        navigator.clipboard?.writeText(text).then(() => showToast(lang === 'zh' ? '安装命令已复制 ✓' : 'Command copied ✓'));
      });

      // Agent Hub view switcher
      document.getElementById('hubViewSeg').addEventListener('click', (e) => {
        const btn = e.target.closest('.seg-btn');
        if (!btn) return;
        document.querySelectorAll('#hubViewSeg .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
        hubView = btn.getAttribute('data-hub-view') || 'featured';
        positionThumb('hubViewSeg', 'hubViewThumb', '.seg-btn.active');
        updateHubMedia();
      });

      // Cinema tabs
      document.getElementById('cinemaTabs').addEventListener('click', (e) => {
        const btn = e.target.closest('.cinema-tab');
        if (!btn) return;
        document.querySelectorAll('#cinemaTabs .cinema-tab').forEach((b) => b.classList.toggle('active', b === btn));
        positionThumb('cinemaTabs', 'cinemaThumb', '.cinema-tab.active');
        renderCinema(btn.getAttribute('data-cinema') || 'dag', true);
      });

      // Copy buttons & Direct download click feedback
      document.addEventListener('click', (e) => {
        const dlBtn = e.target.closest('[data-dl-slot]');
        if (dlBtn) {
          const fname = dlBtn.getAttribute('data-dl-name') || '';
          showToast(lang === 'zh' ? '正在开始下载 ' + fname + ' ...' : 'Downloading ' + fname + ' ...');
          return;
        }
        const cp = e.target.closest('[data-copy]');
        if (!cp) return;
        const val = cp.getAttribute('data-copy') || '';
        navigator.clipboard?.writeText(val).then(() => showToast(lang === 'zh' ? '已复制到剪贴板 ✓' : 'Copied to clipboard ✓'));
      });

      // Auto-detect OS to highlight matching download card
      (() => {
        const ua = (navigator.userAgent || '').toLowerCase();
        let osKey = '';
        if (/iphone|ipad|ipod/.test(ua)) osKey = 'ios';
        else if (/android/.test(ua)) osKey = 'android';
        else if (/mac os x|macintosh/.test(ua)) osKey = 'macos';
        else if (/windows/.test(ua)) osKey = 'windows';
        else if (/linux/.test(ua)) osKey = 'linux';
        if (osKey) {
          document.querySelector('.dl-card[data-os="' + osKey + '"]')?.classList.add('os-match');
        }
      })();

      // Silky 3D Tilt + Specular Sheen on Hero Frame
      const heroTilt = document.getElementById('heroTilt');
      if (heroTilt && window.matchMedia('(pointer: fine)').matches) {
        let tiltRaf = 0;
        heroTilt.addEventListener('mousemove', (e) => {
          if (tiltRaf) return;
          tiltRaf = requestAnimationFrame(() => {
            tiltRaf = 0;
            const r = heroTilt.getBoundingClientRect();
            const px = (e.clientX - r.left) / r.width;
            const py = (e.clientY - r.top) / r.height;
            const rx = (0.5 - py) * 3.4;
            const ry = (px - 0.5) * 4.2;
            heroTilt.style.setProperty('--mx', (px * 100).toFixed(1) + '%');
            heroTilt.style.setProperty('--my', (py * 100).toFixed(1) + '%');
            heroTilt.style.transform = 'rotateX(' + rx.toFixed(2) + 'deg) rotateY(' + ry.toFixed(2) + 'deg)';
          });
        });
        heroTilt.addEventListener('mouseleave', () => {
          heroTilt.style.transform = 'rotateX(0deg) rotateY(0deg)';
        });
      }

      // Unified Lightbox (Video + HD Image Zoom)
      const lb = document.getElementById('lightbox');
      const lbTitle = document.getElementById('lightboxTitle');
      const lbBody = document.getElementById('lightboxBody');
      function closeLb() {
        lb.classList.remove('open');
        setTimeout(() => { lbBody.innerHTML = ''; }, 240);
      }
      document.addEventListener('click', (e) => {
        const vidBtn = e.target.closest('[data-play-video]');
        if (vidBtn) {
          lbTitle.textContent = vidBtn.getAttribute('data-video-title') || 'Phasor Film';
          lbBody.innerHTML = '<video src="' + vidBtn.getAttribute('data-play-video') + '" controls autoplay playsinline></video>';
          lb.classList.add('open');
          return;
        }
        const zoomImg = e.target.closest('img[data-zoomable="true"]');
        if (zoomImg) {
          lbTitle.textContent = zoomImg.getAttribute('data-zoom-title') || zoomImg.alt || 'Phasor';
          lbBody.innerHTML = '<img src="' + zoomImg.src + '" alt="' + (zoomImg.alt || '') + '" />';
          lb.classList.add('open');
        }
      });
      document.getElementById('lightboxClose').addEventListener('click', closeLb);
      lb.addEventListener('click', (e) => { if (e.target === lb) closeLb(); });
      window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && lb.classList.contains('open')) closeLb(); });

      // Scroll Progress & Condensing Navbar (rAF throttled)
      const prog = document.getElementById('scrollProgress');
      const navBar = document.getElementById('navBar');
      let scrollRaf = 0;
      function onScroll() {
        if (scrollRaf) return;
        scrollRaf = requestAnimationFrame(() => {
          scrollRaf = 0;
          const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
          prog.style.transform = 'scaleX(' + Math.min(1, Math.max(0, window.scrollY / max)).toFixed(4) + ')';
          navBar.classList.toggle('scrolled', window.scrollY > 36);
        });
      }
      window.addEventListener('scroll', onScroll, { passive: true });
      window.addEventListener('resize', () => {
        positionThumb('installSeg', 'installThumb', '.seg-btn.active');
        positionThumb('hubViewSeg', 'hubViewThumb', '.seg-btn.active');
        positionThumb('cinemaTabs', 'cinemaThumb', '.cinema-tab.active');
      });

      // IntersectionObserver Scroll Reveals
      const io = new IntersectionObserver(
        (entries) => {
          entries.forEach((en) => {
            if (en.isIntersecting) {
              en.target.classList.add('in');
              io.unobserve(en.target);
            }
          });
        },
        { threshold: 0.08, rootMargin: '0px 0px -36px 0px' }
      );
      document.querySelectorAll('.reveal').forEach((el) => io.observe(el));

      // Live GitHub Releases version + direct binary URL auto-sync (cached 10m in sessionStorage)
      function applyLiveAssets(assets) {
        if (!Array.isArray(assets) || !assets.length) return;
        const byLower = assets.map((a) => ({
          name: String(a.name || ''),
          low: String(a.name || '').toLowerCase(),
          url: String(a.url || '')
        }));
        const slots = {
          winExe: byLower.find((a) => a.low.endsWith('-setup.exe')) || byLower.find((a) => a.low.endsWith('.exe')),
          macArm64: byLower.find((a) => a.low.includes('arm64') && a.low.endsWith('.dmg')),
          macX64: byLower.find((a) => a.low.includes('x64') && a.low.endsWith('.dmg')),
          linuxAppImage: byLower.find((a) => a.low.endsWith('.appimage')),
          linuxDeb: byLower.find((a) => a.low.endsWith('.deb')),
          androidApk: byLower.find((a) => a.low.endsWith('.apk')),
          iosIpa: byLower.find((a) => a.low.endsWith('.ipa'))
        };
        Object.keys(slots).forEach((key) => {
          const hit = slots[key];
          if (!hit || !hit.url) return;
          document.querySelectorAll('[data-dl-slot="' + key + '"]').forEach((el) => {
            el.setAttribute('href', hit.url);
            el.setAttribute('download', hit.name);
            el.setAttribute('data-dl-name', hit.name);
          });
        });
      }
      function applyLiveTag(tag) {
        if (!tag || !tag.toLowerCase().startsWith('v') || !tag.includes('.')) return;
        document.querySelectorAll('[data-live-version="tag"]').forEach((el) => {
          el.textContent = tag;
        });
        document.querySelectorAll('[data-live-version="eyebrow"]').forEach((el) => {
          el.setAttribute('data-zh', tag + ' 现已发布 · 原生多 Agent 群聊 · 桌面浮窗 Agent Hub · 66 内置 MCP');
          el.setAttribute('data-en', tag + ' Live · Native Multi-Agent Group Chat · Floating Agent Hub · 66 MCP Tools');
          el.textContent = lang === 'zh' ? el.getAttribute('data-zh') : el.getAttribute('data-en');
        });
        document.querySelectorAll('[data-live-version="changelog"]').forEach((el) => {
          el.setAttribute('data-zh', '从 v0.1.0 到 ' + tag + ' 的全历史版本更新记录与安装包说明');
          el.setAttribute('data-en', 'Full historical changelog from v0.1.0 to ' + tag);
          el.textContent = lang === 'zh' ? el.getAttribute('data-zh') : el.getAttribute('data-en');
        });
      }
      (function syncLatestReleaseTag() {
        try {
          const cached = JSON.parse(sessionStorage.getItem('phasor_live_ver_v2') || 'null');
          if (cached && Date.now() - cached.ts < 600000 && cached.tag) {
            applyLiveTag(cached.tag);
            applyLiveAssets(cached.assets);
            return;
          }
        } catch {}
        fetch('https://api.github.com/repos/emo-xiaoyu/Phasor/releases/latest', {
          headers: { Accept: 'application/vnd.github+json' }
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((data) => {
            const tag = data && typeof data.tag_name === 'string' ? data.tag_name.trim() : '';
            if (!tag) return;
            const assets = Array.isArray(data.assets)
              ? data.assets.map((a) => ({ name: a.name || '', url: a.browser_download_url || '' }))
              : [];
            try {
              sessionStorage.setItem('phasor_live_ver_v2', JSON.stringify({ tag, assets, ts: Date.now() }));
            } catch {}
            applyLiveTag(tag);
            applyLiveAssets(assets);
          })
          .catch(() => {});
      })();

      applyTheme();
      applyLang();
      onScroll();
    })();
  </script>
</body>
</html>`;
}
