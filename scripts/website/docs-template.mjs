import fs from 'node:fs';
import path from 'node:path';
import { escapeHtml, GITHUB_RELEASES, GITHUB_REPO, renderMarkdownDoc, slugify } from './shared.mjs';

function safeJsonForScript(data) {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

function buildReleaseTimelineDoc(releases, rootDir) {
  const headings = [];
  const plainParts = [];
  const pillsHtml = releases
    .map((r, idx) => {
      const slug = `release-notes-${slugify(r.tag.replace(/\./g, '-'))}`;
      return `<a class="release-pill${idx === 0 ? ' latest' : ''}" href="#${escapeHtml(slug)}">${escapeHtml(r.tag)}${idx === 0 ? '<span class="release-pill-dot"></span>' : ''}</a>`;
    })
    .join('');

  const cardsHtml = releases
    .map((r, idx) => {
      const slug = `release-notes-${slugify(r.tag.replace(/\./g, '-'))}`;
      const isLatest = idx === 0;
      const firstH1 = r.body.match(/^#\s+(.+)$/m)?.[1]?.trim() || r.name || r.tag;
      const cleanSubtitle = firstH1
        .replace(/^Phasor\s+v[\d.]+\s*[—–-]\s*/i, '')
        .replace(/[*`]/g, '')
        .trim();
      const bodyWithoutTopH1 = r.body.replace(/^#\s+.+\r?\n?/, '').trim();
      const rendered = renderMarkdownDoc(bodyWithoutTopH1 || r.body, slug, rootDir, {
        headingShift: 1,
        includeHeadings: false
      });

      headings.push({
        level: 2,
        id: slug,
        text: `${r.tag}${r.date ? ` (${r.date})` : ''}`
      });
      plainParts.push(`${r.tag} ${cleanSubtitle} ${r.body}`);

      return `<details class="release-card${isLatest ? ' is-latest' : ''}" id="${escapeHtml(slug)}"${idx < 2 ? ' open' : ''}>
        <summary class="release-card-head">
          <div class="release-card-left">
            <span class="release-ver-tag">${escapeHtml(r.tag)}</span>
            ${isLatest ? '<span class="release-latest-badge">Latest</span>' : ''}
            ${r.date ? `<span class="release-date">${escapeHtml(r.date)}</span>` : ''}
            <span class="release-sub">${escapeHtml(cleanSubtitle || r.name)}</span>
          </div>
          <div class="release-card-right">
            <a class="release-gh-btn" href="${escapeHtml(r.url)}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">GitHub ↗</a>
            <span class="release-chevron" aria-hidden="true">▾</span>
          </div>
        </summary>
        <div class="release-card-body">
          ${rendered.html}
        </div>
      </details>`;
    })
    .join('\n');

  const html = `
    <div class="release-header">
      <h1><span data-zh="版本演进与全历史更新日志" data-en="Release History & Full Changelog">版本演进与全历史更新日志</span></h1>
      <p data-zh="收录 Phasor 自首个公开版本以来的全部 ${releases.length} 个正式发布记录。点击上方版本胶囊或展开任意卡片即可查阅详情与对应安装包。" data-en="Complete archive of all ${releases.length} official Phasor releases. Jump via version pills or expand any card to read notes and download historical artifacts.">收录 Phasor 自首个公开版本以来的全部 ${releases.length} 个正式发布记录。点击上方版本胶囊或展开任意卡片即可查阅详情与对应安装包。</p>
      <div class="release-toolbar">
        <div class="release-pills">${pillsHtml}</div>
        <button type="button" class="release-toggle-all" id="releaseToggleAll" data-expanded="false" data-zh="展开全部版本" data-en="Expand All">展开全部版本</button>
      </div>
    </div>
    <div class="release-timeline">
      ${cardsHtml}
    </div>
  `;

  const plainText = plainParts
    .join(' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#>*_`|[\]()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const readMinutes = Math.max(3, Math.round(releases.length * 1.4));

  return { html, headings, readMinutes, plainText };
}

export function buildDocsHtml({ appVersion, rootDir, releases = [] }) {
  const docSpecs = [
    {
      id: 'zh-guide',
      groupKey: 'start',
      groupZh: '快速开始',
      groupEn: 'Getting Started',
      titleZh: '全景功能指南（中文）',
      titleEn: 'Complete Guide (ZH)',
      descZh: '从安装、多 Agent 群聊、Agent Hub 浮窗到移动端的完整中文指南',
      descEn: 'Complete Chinese guide covering setup, Group Chat, Agent Hub, and Mobile',
      relPath: 'README.zh-CN.md',
      file: path.join(rootDir, 'README.zh-CN.md')
    },
    {
      id: 'en-guide',
      groupKey: 'start',
      groupZh: '快速开始',
      groupEn: 'Getting Started',
      titleZh: 'Overview & Quick Start (EN)',
      titleEn: 'Overview & Quick Start',
      descZh: '英文版快速上手、核心特性与工作流总览',
      descEn: 'English quick start, architecture highlights, and workflow overview',
      relPath: 'README.md',
      file: path.join(rootDir, 'README.md')
    },
    {
      id: 'mobile',
      groupKey: 'platform',
      groupZh: '跨端协同',
      groupEn: 'Multi-Platform',
      titleZh: '原生移动端 App（Android & iOS）',
      titleEn: 'Native Mobile Companion Apps',
      descZh: 'Android APK、iOS AltStore 侧载源、局域网/公网配对与远程控制',
      descEn: 'Android APK, iOS AltStore feed, QR pairing, and remote orchestration',
      relPath: 'apps/mobile/README.md',
      file: path.join(rootDir, 'apps', 'mobile', 'README.md')
    },
    {
      id: 'release-notes',
      groupKey: 'releases',
      groupZh: '版本发布',
      groupEn: 'Releases',
      titleZh: `版本更新日志 (v${appVersion})`,
      titleEn: `Release Notes (v${appVersion})`,
      descZh: `收录全部 ${Math.max(1, releases.length)} 个历史版本的完整发布说明与安装包入口`,
      descEn: `Complete release archive across all ${Math.max(1, releases.length)} versions`,
      relPath: 'docs/RELEASE_NOTES.md',
      file: path.join(rootDir, 'docs', 'RELEASE_NOTES.md')
    },
    {
      id: 'acp',
      groupKey: 'arch',
      groupZh: '核心架构',
      groupEn: 'Architecture',
      titleZh: 'Phasor 统一 ACP 标准 v1.0',
      titleEn: 'Unified ACP Standard v1.0',
      descZh: 'Native ACP / Hybrid Bridge 分层传输、工具规范化与自定义接入',
      descEn: 'Layered ACP execution plane, tool taxonomy, and custom agent registry',
      relPath: 'docs/ACP_STANDARD.md',
      file: path.join(rootDir, 'docs', 'ACP_STANDARD.md')
    },
    {
      id: 'roadmap',
      groupKey: 'arch',
      groupZh: '核心架构',
      groupEn: 'Architecture',
      titleZh: '产品路线图与里程碑',
      titleEn: 'Product Roadmap & Plan',
      descZh: '阶段规划、核心不变量与后续演进方向',
      descEn: 'Milestones, architectural invariants, and upcoming product direction',
      relPath: 'docs/PROJECT_PLAN.md',
      file: path.join(rootDir, 'docs', 'PROJECT_PLAN.md')
    },
    {
      id: 'bot-plan',
      groupKey: 'arch',
      groupZh: '核心架构',
      groupEn: 'Architecture',
      titleZh: '个人助手与数字员工方案',
      titleEn: 'Digital Employee Bot Plan',
      descZh: '自主 Bot、巡检调度、技能隔离与多 Agent 协同设计',
      descEn: 'Autonomous Bots, patrol schedules, skill isolation, and teamwork',
      relPath: 'docs/BOT_DIGITAL_EMPLOYEE_PLAN.md',
      file: path.join(rootDir, 'docs', 'BOT_DIGITAL_EMPLOYEE_PLAN.md')
    },
    {
      id: 'security',
      groupKey: 'trust',
      groupZh: '安全与合规',
      groupEn: 'Trust & Security',
      titleZh: '代码签名与隐私策略',
      titleEn: 'Code Signing & Privacy Policy',
      descZh: 'SignPath 免费代码签名、本地优先架构与零遥测承诺',
      descEn: 'SignPath code signing policy, local-first storage, and zero telemetry',
      relPath: 'docs/CODE_SIGNING_POLICY.md',
      file: path.join(rootDir, 'docs', 'CODE_SIGNING_POLICY.md')
    }
  ];

  const renderedDocs = docSpecs
    .filter((d) => d.id === 'release-notes' || fs.existsSync(d.file))
    .map((d) => {
      if (d.id === 'release-notes' && releases.length > 0) {
        const built = buildReleaseTimelineDoc(releases, rootDir);
        return { ...d, ...built };
      }
      const raw = fs.readFileSync(d.file, 'utf8');
      const { html, headings, readMinutes } = renderMarkdownDoc(raw, d.id, rootDir);
      const plainText = raw
        .replace(/```[\s\S]*?```/g, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/[#>*_`|[\]()]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      return { ...d, html, headings, readMinutes, plainText };
    });

  // Group docs for sidebar presentation
  const groups = [];
  const groupMap = new Map();
  for (const doc of renderedDocs) {
    if (!groupMap.has(doc.groupKey)) {
      const g = { key: doc.groupKey, zh: doc.groupZh, en: doc.groupEn, items: [] };
      groupMap.set(doc.groupKey, g);
      groups.push(g);
    }
    groupMap.get(doc.groupKey).items.push(doc);
  }

  const sidebarHtml = groups
    .map(
      (g) => `<div class="nav-group">
        <div class="nav-group-label" data-zh="${escapeHtml(g.zh)}" data-en="${escapeHtml(g.en)}">${escapeHtml(g.zh)}</div>
        ${g.items
          .map(
            (
              d,
              idx
            ) => `<button type="button" class="side-link${d.id === renderedDocs[0]?.id ? ' active' : ''}" data-doc-id="${escapeHtml(d.id)}" data-idx="${idx}">
              <span class="side-link-text"${d.id === 'release-notes' ? ' data-live-release-title="true"' : ''} data-zh="${escapeHtml(d.titleZh)}" data-en="${escapeHtml(d.titleEn)}">${escapeHtml(d.titleZh)}</span>
              <span class="side-link-meta">${d.readMinutes}m</span>
            </button>`
          )
          .join('')}
      </div>`
    )
    .join('\n');

  const articlesHtml = renderedDocs
    .map(
      (
        d,
        idx
      ) => `<article class="doc-article${idx === 0 ? ' active' : ''}" id="doc-panel-${escapeHtml(d.id)}" data-doc-panel="${escapeHtml(d.id)}">
        <header class="article-hero">
          <div class="article-crumb">
            <span data-zh="文档中心" data-en="Docs">文档中心</span>
            <span class="crumb-sep">/</span>
            <span data-zh="${escapeHtml(d.groupZh)}" data-en="${escapeHtml(d.groupEn)}">${escapeHtml(d.groupZh)}</span>
          </div>
          <div class="article-meta-row">
            <span class="meta-pill">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
              <span data-zh="约 ${d.readMinutes} 分钟阅读" data-en="~${d.readMinutes} min read">约 ${d.readMinutes} 分钟阅读</span>
            </span>
            <span class="meta-pill">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6h16M4 12h10M4 18h14"/></svg>
              <span data-zh="${d.headings.length} 个章节" data-en="${d.headings.length} sections">${d.headings.length} 个章节</span>
            </span>
            <a class="meta-pill meta-link" href="${GITHUB_REPO}/blob/main/${escapeHtml(d.relPath)}" target="_blank" rel="noopener noreferrer">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
              <span data-zh="查看源文件" data-en="View Source">查看源文件</span>
            </a>
          </div>
        </header>
        <div class="doc-prose">
          ${d.html}
        </div>
      </article>`
    )
    .join('\n');

  const docsIndexPayload = renderedDocs.map((d) => ({
    id: d.id,
    groupZh: d.groupZh,
    groupEn: d.groupEn,
    titleZh: d.titleZh,
    titleEn: d.titleEn,
    descZh: d.descZh,
    descEn: d.descEn,
    readMinutes: d.readMinutes,
    headings: d.headings,
    // Keep search index crisp & fast while covering deep content
    body: d.plainText.slice(0, 14000)
  }));

  return `<!DOCTYPE html>
<html lang="zh-CN" data-theme="porcelain">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Phasor 文档中心 — 架构规范、安装指南与移动端协同</title>
  <meta name="description" content="Phasor v${escapeHtml(appVersion)} 官方文档中心：全景中文指南、原生移动端 App（Android & iOS）、统一 ACP 标准 v1.0、路线图、个人助手方案与代码签名策略。" />
  <link rel="icon" type="image/png" href="../assets/icon.png" />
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
      --bg-elev: rgba(255, 253, 249, 0.86);
      --surface: #FFFDF9;
      --surface-2: #F2EDE4;
      --surface-code: #F7F3EC;
      --surface-hover: #EFE9DD;
      --ink: #1C1A17;
      --ink-2: #3F3A33;
      --muted: #6E665C;
      --border: rgba(44, 34, 24, 0.10);
      --border-strong: rgba(44, 34, 24, 0.18);
      --accent: #9A5B25;
      --accent-2: #C27A3B;
      --accent-soft: #F8EFE5;
      --accent-border: #DFC6AC;
      --sky: #0284C7;
      --sky-soft: #EFF8FF;
      --grid-dot: rgba(44, 34, 24, 0.065);
      --glass-shadow: 0 10px 30px -14px rgba(44, 34, 24, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.92);
      --card-shadow: 0 18px 48px -28px rgba(44, 34, 24, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.95);
      --ease-silk: cubic-bezier(0.22, 1, 0.36, 1);

      /* Porcelain Syntax Tinting */
      --tok-cm: #8C8275;
      --tok-str: #1C7C54;
      --tok-kw: #9A5B25;
      --tok-flag: #0369A1;
      --tok-key: #7C3AED;
      --tok-num: #B45309;
    }

    html[data-theme="obsidian"] {
      --bg: #0D1017;
      --bg-elev: rgba(18, 22, 33, 0.86);
      --surface: #141925;
      --surface-2: #1B2232;
      --surface-code: #101521;
      --surface-hover: #212A3E;
      --ink: #F4F5F7;
      --ink-2: #CBD5E1;
      --muted: #94A3B8;
      --border: rgba(255, 255, 255, 0.10);
      --border-strong: rgba(255, 255, 255, 0.18);
      --accent: #E2A265;
      --accent-2: #38BDF8;
      --accent-soft: rgba(226, 162, 101, 0.14);
      --accent-border: rgba(226, 162, 101, 0.35);
      --sky: #38BDF8;
      --sky-soft: rgba(56, 189, 248, 0.12);
      --grid-dot: rgba(255, 255, 255, 0.05);
      --glass-shadow: 0 14px 36px -14px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.07);
      --card-shadow: 0 24px 64px -28px rgba(0, 0, 0, 0.65), inset 0 1px 0 rgba(255, 255, 255, 0.06);

      /* Obsidian Syntax Tinting */
      --tok-cm: #64748B;
      --tok-str: #6EE7B7;
      --tok-kw: #F5B97F;
      --tok-flag: #7DD3FC;
      --tok-key: #C4B5FD;
      --tok-num: #FBBF24;
    }

    * { box-sizing: border-box; }
    html { scroll-behavior: smooth; }
    body {
      margin: 0;
      background: var(--bg);
      color: var(--ink);
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
      line-height: 1.72;
      -webkit-font-smoothing: antialiased;
      transition: background-color 0.28s var(--ease-silk), color 0.28s var(--ease-silk);
    }
    a { color: inherit; text-decoration: none; }
    button { font-family: inherit; }

    /* Subtle Porcelain Atmosphere */
    .bg-stage {
      position: fixed; inset: 0; z-index: -1; pointer-events: none; overflow: hidden;
    }
    .bg-dots {
      position: absolute; inset: 0;
      background-image: radial-gradient(var(--grid-dot) 1px, transparent 1px);
      background-size: 28px 28px;
      mask-image: radial-gradient(ellipse 90% 55% at 50% 0%, #000 25%, transparent 88%);
      -webkit-mask-image: radial-gradient(ellipse 90% 55% at 50% 0%, #000 25%, transparent 88%);
    }
    .aura {
      position: absolute; border-radius: 999px; filter: blur(95px); opacity: 0.34;
    }
    .aura-1 { width: 520px; height: 320px; top: -120px; left: 8%; background: radial-gradient(circle, rgba(212, 163, 115, 0.45), transparent 72%); }
    .aura-2 { width: 460px; height: 280px; top: -100px; right: 6%; background: radial-gradient(circle, rgba(56, 189, 248, 0.26), transparent 72%); }
    html[data-theme="obsidian"] .aura { opacity: 0.18; }

    /* Top Reading Progress Hairline */
    .reading-progress {
      position: fixed; top: 0; left: 0; right: 0; height: 2.5px; z-index: 95;
      transform-origin: left center; transform: scaleX(0);
      background: linear-gradient(90deg, var(--accent), var(--accent-2), var(--sky));
      pointer-events: none;
    }

    /* Sticky Frosted Topbar */
    .topbar {
      position: sticky; top: 0; z-index: 70;
      height: 62px;
      background: var(--bg-elev);
      border-bottom: 1px solid var(--border);
      backdrop-filter: blur(22px) saturate(140%);
      -webkit-backdrop-filter: blur(22px) saturate(140%);
      transition: background 0.28s ease, border-color 0.28s ease;
    }
    .topbar-inner {
      max-width: 1440px; height: 100%; margin: 0 auto; padding: 0 22px;
      display: flex; align-items: center; justify-content: space-between; gap: 14px;
    }
    .tb-left { display: flex; align-items: center; gap: 10px; min-width: 0; }
    .menu-btn {
      display: none; width: 34px; height: 34px; border-radius: 10px;
      border: 1px solid var(--border); background: var(--surface); color: var(--ink);
      align-items: center; justify-content: center; cursor: pointer;
    }
    .brand {
      display: inline-flex; align-items: center; gap: 9px; font-weight: 700; font-size: 15px; letter-spacing: -0.02em;
    }
    .brand img { width: 28px; height: 28px; border-radius: 8px; box-shadow: 0 2px 8px rgba(44, 34, 24, 0.14); }
    .docs-pill {
      font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 999px;
      background: var(--accent-soft); color: var(--accent); border: 1px solid var(--accent-border);
      letter-spacing: 0.02em;
    }
    .ver-pill {
      font-size: 11px; font-weight: 600; color: var(--muted); font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    }

    /* Command Search Trigger Pill */
    .cmd-trigger {
      flex: 0 1 380px; height: 36px; padding: 0 10px 0 12px;
      border-radius: 999px; border: 1px solid var(--border);
      background: var(--surface); color: var(--muted);
      display: inline-flex; align-items: center; justify-content: space-between; gap: 10px;
      font-size: 13px; cursor: pointer;
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.65);
      transition: border-color 0.2s ease, box-shadow 0.2s ease, color 0.2s ease, transform 0.2s var(--ease-silk);
    }
    html[data-theme="obsidian"] .cmd-trigger { box-shadow: none; }
    .cmd-trigger:hover {
      border-color: var(--accent-border); color: var(--ink);
      box-shadow: 0 6px 18px -10px rgba(154, 91, 37, 0.28);
    }
    .cmd-trigger-left { display: inline-flex; align-items: center; gap: 8px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
    .kbd {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11px; font-weight: 600; padding: 2px 6px; border-radius: 6px;
      background: var(--surface-2); border: 1px solid var(--border); color: var(--muted);
      line-height: 1.2; flex-shrink: 0;
    }

    .tb-right { display: flex; align-items: center; gap: 8px; }
    .tb-link {
      font-size: 13px; font-weight: 500; color: var(--muted); padding: 6px 11px; border-radius: 999px;
      transition: background 0.2s ease, color 0.2s ease; white-space: nowrap;
    }
    .tb-link:hover { color: var(--ink); background: var(--surface-hover); }
    .tb-cta {
      font-size: 12.5px; font-weight: 600; padding: 6px 13px; border-radius: 999px;
      background: var(--ink); color: var(--bg);
      transition: transform 0.2s var(--ease-silk), opacity 0.2s ease; white-space: nowrap;
    }
    .tb-cta:hover { transform: translateY(-1px); opacity: 0.92; }
    .icon-btn {
      height: 32px; padding: 0 10px; border-radius: 999px;
      border: 1px solid var(--border); background: var(--surface); color: var(--ink-2);
      font-size: 12px; font-weight: 600; cursor: pointer;
      display: inline-flex; align-items: center; justify-content: center; gap: 4px;
      transition: border-color 0.2s ease, background 0.2s ease, color 0.2s ease;
    }
    .icon-btn:hover { border-color: var(--border-strong); background: var(--surface-hover); color: var(--ink); }

    /* Main 3-Column Documentation Shell */
    .docs-shell {
      max-width: 1440px; margin: 0 auto; padding: 26px 22px 72px;
      display: grid; grid-template-columns: 264px minmax(0, 1fr) 236px; gap: 28px;
      align-items: start;
    }

    /* Left Sidebar */
    .sidebar {
      position: sticky; top: 84px; max-height: calc(100vh - 104px);
      overflow-y: auto; padding-right: 6px;
      scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent;
    }
    .nav-group { margin-bottom: 20px; }
    .nav-group-label {
      font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em;
      color: var(--muted); padding: 0 12px 7px;
    }
    .side-link {
      width: 100%; border: none; background: transparent; color: var(--ink-2);
      text-align: left; padding: 8px 12px; border-radius: 10px; margin-bottom: 3px;
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      font-size: 13.5px; font-weight: 500; cursor: pointer; position: relative;
      transition: background 0.2s var(--ease-silk), color 0.2s ease, transform 0.2s var(--ease-silk);
    }
    .side-link::before {
      content: ""; position: absolute; left: 0; top: 8px; bottom: 8px; width: 2.5px; border-radius: 99px;
      background: var(--accent); opacity: 0; transform: scaleY(0.35);
      transition: opacity 0.22s ease, transform 0.26s var(--ease-silk);
    }
    .side-link:hover { background: var(--surface-hover); color: var(--ink); }
    .side-link.active {
      background: var(--accent-soft); color: var(--accent); font-weight: 600;
      box-shadow: inset 0 0 0 1px var(--accent-border);
    }
    .side-link.active::before { opacity: 1; transform: scaleY(1); }
    .side-link-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .side-link-meta {
      font-size: 11px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      color: var(--muted); flex-shrink: 0; opacity: 0.8;
    }
    .side-link.active .side-link-meta { color: var(--accent); opacity: 0.9; }

    .side-footer-card {
      margin-top: 14px; padding: 14px; border-radius: 14px;
      background: var(--surface); border: 1px solid var(--border);
      box-shadow: var(--card-shadow);
    }
    .side-footer-title { font-size: 12.5px; font-weight: 700; color: var(--ink); margin-bottom: 6px; }
    .side-footer-desc { font-size: 12px; color: var(--muted); line-height: 1.55; margin-bottom: 10px; }
    .side-footer-links { display: flex; flex-direction: column; gap: 5px; }
    .side-footer-links a {
      font-size: 12px; font-weight: 600; color: var(--accent);
      display: inline-flex; align-items: center; justify-content: space-between;
      padding: 5px 8px; border-radius: 8px; background: var(--accent-soft);
      transition: transform 0.18s var(--ease-silk), opacity 0.18s ease;
    }
    .side-footer-links a:hover { transform: translateX(2px); }

    /* Center Reading Stage */
    .docs-main { min-width: 0; }
    .doc-article { display: none; }
    .doc-article.active {
      display: block;
      animation: docFadeIn 0.34s var(--ease-silk) both;
    }
    @keyframes docFadeIn {
      from { opacity: 0; transform: translate3d(0, 10px, 0); }
      to { opacity: 1; transform: translate3d(0, 0, 0); }
    }

    .article-hero {
      margin-bottom: 18px; padding: 16px 22px; border-radius: 16px;
      background: var(--surface); border: 1px solid var(--border);
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px;
      box-shadow: var(--glass-shadow);
    }
    .article-crumb {
      display: inline-flex; align-items: center; gap: 7px;
      font-size: 12.5px; font-weight: 600; color: var(--muted);
    }
    .article-crumb span:last-child { color: var(--accent); }
    .crumb-sep { opacity: 0.45; }
    .article-meta-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .meta-pill {
      display: inline-flex; align-items: center; gap: 5px;
      font-size: 12px; font-weight: 500; color: var(--muted);
      padding: 4px 10px; border-radius: 999px;
      background: var(--surface-2); border: 1px solid var(--border);
    }
    .meta-link { color: var(--ink-2); transition: border-color 0.2s ease, color 0.2s ease; }
    .meta-link:hover { border-color: var(--accent-border); color: var(--accent); }

    /* Prose Card */
    .doc-prose {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 22px;
      padding: 38px 44px 44px;
      box-shadow: var(--card-shadow);
      overflow-wrap: break-word;
    }

    .doc-prose h1 {
      font-size: clamp(26px, 3vw, 34px); font-weight: 800; letter-spacing: -0.03em; line-height: 1.24;
      margin: 0 0 18px; padding-bottom: 16px; border-bottom: 1px solid var(--border);
      color: var(--ink);
    }
    .doc-prose h2 {
      font-size: 22px; font-weight: 750; letter-spacing: -0.02em; line-height: 1.35;
      margin: 40px 0 14px; padding-top: 18px; border-top: 1px solid var(--border);
      scroll-margin-top: 86px; position: relative; color: var(--ink);
    }
    .doc-prose h1 + h2 { margin-top: 22px; padding-top: 0; border-top: none; }
    .doc-prose h3 {
      font-size: 17px; font-weight: 700; letter-spacing: -0.015em; line-height: 1.4;
      margin: 26px 0 10px; scroll-margin-top: 86px; position: relative; color: var(--ink);
    }
    .doc-prose h4 {
      font-size: 14.5px; font-weight: 700; margin: 20px 0 8px; scroll-margin-top: 86px; color: var(--ink-2);
    }

    .h-anchor {
      margin-left: 8px; font-weight: 500; font-size: 0.85em;
      color: var(--accent); opacity: 0; padding: 1px 6px; border-radius: 6px;
      transition: opacity 0.18s ease, background 0.18s ease;
    }
    .doc-prose h2:hover .h-anchor,
    .doc-prose h3:hover .h-anchor,
    .doc-prose h4:hover .h-anchor,
    .h-anchor:focus-visible { opacity: 0.9; }
    .h-anchor:hover { background: var(--accent-soft); opacity: 1; }

    .heading-flash {
      animation: headingPulse 1.35s var(--ease-silk);
      border-radius: 8px;
    }
    @keyframes headingPulse {
      0% { background: var(--accent-soft); box-shadow: -8px 0 0 var(--accent-soft), 8px 0 0 var(--accent-soft); }
      100% { background: transparent; box-shadow: none; }
    }

    .doc-prose p { margin: 0 0 15px; color: var(--ink-2); font-size: 15px; }
    .doc-prose strong { color: var(--ink); font-weight: 650; }
    .doc-prose a:not(.h-anchor) {
      color: var(--accent); font-weight: 500;
      text-decoration: underline; text-decoration-color: var(--accent-border); text-underline-offset: 3px;
      transition: text-decoration-color 0.2s ease, opacity 0.2s ease;
    }
    .doc-prose a:not(.h-anchor):hover { text-decoration-color: var(--accent); }
    .doc-prose ul, .doc-prose ol { margin: 0 0 16px; padding-left: 22px; color: var(--ink-2); font-size: 15px; }
    .doc-prose li { margin-bottom: 7px; }
    .doc-prose li::marker { color: var(--accent); }
    .doc-prose hr { border: none; height: 1px; background: var(--border); margin: 28px 0; }

    .doc-prose :not(pre) > code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 0.86em; padding: 2px 6px; border-radius: 6px;
      background: var(--surface-2); border: 1px solid var(--border); color: var(--ink);
    }

    /* Porcelain Syntax-Tinted Code Blocks */
    .doc-code-wrap {
      margin: 18px 0 22px; border-radius: 14px; overflow: hidden;
      border: 1px solid var(--border); background: var(--surface-code);
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.55);
    }
    html[data-theme="obsidian"] .doc-code-wrap { box-shadow: none; }
    .doc-code-head {
      display: flex; align-items: center; justify-content: space-between;
      padding: 8px 14px; border-bottom: 1px solid var(--border);
      background: var(--surface-2);
    }
    .doc-code-lang {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em;
      color: var(--muted);
    }
    .copy-code-btn {
      display: inline-flex; align-items: center; gap: 5px;
      font-size: 11.5px; font-weight: 600; color: var(--muted);
      background: var(--surface); border: 1px solid var(--border); border-radius: 7px;
      padding: 3px 9px; cursor: pointer;
      transition: color 0.18s ease, border-color 0.18s ease, background 0.18s ease;
    }
    .copy-code-btn:hover { color: var(--ink); border-color: var(--accent-border); background: var(--accent-soft); }
    .copy-code-btn.copied { color: #15803D; border-color: rgba(21, 128, 61, 0.35); background: rgba(21, 128, 61, 0.09); }
    html[data-theme="obsidian"] .copy-code-btn.copied { color: #6EE7B7; }
    .doc-code-wrap pre {
      margin: 0; padding: 15px 18px; overflow-x: auto;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 13px; line-height: 1.66; color: var(--ink);
    }
    .tok-cm { color: var(--tok-cm); font-style: italic; }
    .tok-str { color: var(--tok-str); }
    .tok-kw { color: var(--tok-kw); font-weight: 600; }
    .tok-flag { color: var(--tok-flag); }
    .tok-key { color: var(--tok-key); }
    .tok-num { color: var(--tok-num); }

    /* Callouts & Blockquotes */
    .doc-prose blockquote {
      margin: 18px 0; padding: 12px 18px; border-radius: 0 12px 12px 0;
      border-left: 3px solid var(--accent); background: var(--accent-soft);
      color: var(--ink-2); font-size: 14.5px;
    }
    .doc-alert {
      margin: 18px 0; padding: 14px 18px; border-radius: 14px;
      border: 1px solid var(--border); border-left-width: 3.5px;
      background: var(--surface-2); font-size: 14.5px;
    }
    .doc-alert-tag {
      font-size: 11px; font-weight: 800; letter-spacing: 0.08em; margin-bottom: 5px;
    }
    .doc-alert-body { color: var(--ink-2); }
    .doc-alert-tip { border-left-color: #16A34A; background: rgba(22, 163, 74, 0.06); }
    .doc-alert-tip .doc-alert-tag { color: #15803D; }
    .doc-alert-note { border-left-color: var(--sky); background: var(--sky-soft); }
    .doc-alert-note .doc-alert-tag { color: var(--sky); }
    .doc-alert-important { border-left-color: #7C3AED; background: rgba(124, 58, 237, 0.06); }
    .doc-alert-important .doc-alert-tag { color: #7C3AED; }
    .doc-alert-warning { border-left-color: #D97706; background: rgba(217, 119, 6, 0.07); }
    .doc-alert-warning .doc-alert-tag { color: #B45309; }
    .doc-alert-caution { border-left-color: #DC2626; background: rgba(220, 38, 38, 0.06); }
    .doc-alert-caution .doc-alert-tag { color: #DC2626; }
    html[data-theme="obsidian"] .doc-alert-tip .doc-alert-tag { color: #4ADE80; }
    html[data-theme="obsidian"] .doc-alert-important .doc-alert-tag { color: #C4B5FD; }
    html[data-theme="obsidian"] .doc-alert-warning .doc-alert-tag { color: #FBBF24; }
    html[data-theme="obsidian"] .doc-alert-caution .doc-alert-tag { color: #F87171; }

    /* Tables */
    .doc-table-wrap {
      margin: 18px 0 22px; overflow-x: auto; border-radius: 14px;
      border: 1px solid var(--border); background: var(--surface);
    }
    .doc-prose table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
    .doc-prose th {
      text-align: left; font-weight: 700; color: var(--ink);
      background: var(--surface-2); padding: 10px 14px; border-bottom: 1px solid var(--border);
      white-space: nowrap;
    }
    .doc-prose td {
      padding: 10px 14px; border-bottom: 1px solid var(--border); color: var(--ink-2); vertical-align: top;
    }
    .doc-prose tr:last-child td { border-bottom: none; }
    .doc-prose tbody tr { transition: background 0.16s ease; }
    .doc-prose tbody tr:hover { background: var(--surface-hover); }

    /* Media & Collapsible Details */
    .doc-figure { margin: 18px 0; text-align: center; }
    .doc-img {
      max-width: 100%; height: auto; border-radius: 14px;
      border: 1px solid var(--border); cursor: zoom-in;
      box-shadow: 0 12px 32px -18px rgba(44, 34, 24, 0.24);
      transition: transform 0.28s var(--ease-silk), box-shadow 0.28s var(--ease-silk);
    }
    .doc-img:hover { transform: translateY(-2px); box-shadow: 0 18px 42px -18px rgba(44, 34, 24, 0.34); }
    .doc-badge { height: 21px; vertical-align: middle; margin: 0; border-radius: 5px; display: inline-block; }
    .doc-badges-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 12px 0 18px !important; }
    .doc-badges-row a { display: inline-flex; text-decoration: none !important; }
    .doc-prose li.li-sub { margin-left: 20px; list-style-type: circle; font-size: 14.3px; }
    .doc-kbd {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.82em;
      padding: 1px 6px; border-radius: 5px; background: var(--surface-2);
      border: 1px solid var(--border-strong); color: var(--ink);
    }

    /* Full Historical Release Timeline */
    .release-header { margin-bottom: 22px; }
    .release-toolbar {
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px;
      margin-top: 14px; padding: 12px 14px; border-radius: 14px;
      background: var(--surface-2); border: 1px solid var(--border);
    }
    .release-pills { display: flex; flex-wrap: wrap; gap: 6px; }
    .release-pill {
      display: inline-flex; align-items: center; gap: 5px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 12px; font-weight: 650; padding: 4px 10px; border-radius: 999px;
      background: var(--surface); border: 1px solid var(--border); color: var(--ink-2) !important;
      text-decoration: none !important;
      transition: border-color 0.18s ease, color 0.18s ease, transform 0.18s var(--ease-silk);
    }
    .release-pill:hover { border-color: var(--accent-border); color: var(--accent) !important; transform: translateY(-1px); }
    .release-pill.latest { background: var(--accent-soft); border-color: var(--accent-border); color: var(--accent) !important; }
    .release-pill-dot { width: 6px; height: 6px; border-radius: 999px; background: #10B981; }
    .release-toggle-all {
      border: 1px solid var(--border-strong); background: var(--surface); color: var(--ink-2);
      border-radius: 999px; padding: 5px 12px; font-size: 12px; font-weight: 600; cursor: pointer;
      white-space: nowrap; transition: border-color 0.18s ease, color 0.18s ease;
    }
    .release-toggle-all:hover { border-color: var(--accent-border); color: var(--accent); }
    .release-timeline { display: flex; flex-direction: column; gap: 14px; }
    .release-card {
      border-radius: 16px; border: 1px solid var(--border); background: var(--bg);
      scroll-margin-top: 86px; overflow: hidden;
      transition: border-color 0.22s ease, box-shadow 0.22s ease;
    }
    .release-card.is-latest { border-color: var(--accent-border); }
    .release-card[open] { box-shadow: var(--glass-shadow); }
    .release-card-head {
      list-style: none; cursor: pointer; padding: 14px 18px;
      display: flex; align-items: center; justify-content: space-between; gap: 12px;
      background: var(--surface-2); user-select: none;
      transition: background 0.18s ease;
    }
    .release-card-head::-webkit-details-marker { display: none; }
    .release-card-head:hover { background: var(--surface-hover); }
    .release-card-left { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-width: 0; flex: 1; }
    .release-ver-tag {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 13px; font-weight: 800; padding: 2px 9px; border-radius: 999px;
      background: var(--accent-soft); color: var(--accent); border: 1px solid var(--accent-border);
      flex-shrink: 0;
    }
    .release-latest-badge {
      font-size: 10.5px; font-weight: 750; padding: 2px 8px; border-radius: 999px;
      background: #10B981; color: #FFFFFF; letter-spacing: 0.03em; flex-shrink: 0;
    }
    .release-date {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 12px; color: var(--muted); flex-shrink: 0;
    }
    .release-sub {
      font-size: 13.5px; font-weight: 650; color: var(--ink);
      overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    }
    .release-card-right { display: inline-flex; align-items: center; gap: 8px; flex-shrink: 0; }
    .release-gh-btn {
      font-size: 11.5px; font-weight: 650; padding: 3px 9px; border-radius: 999px;
      background: var(--surface); border: 1px solid var(--border); color: var(--ink-2) !important;
      text-decoration: none !important;
    }
    .release-gh-btn:hover { border-color: var(--accent-border); color: var(--accent) !important; }
    .release-chevron {
      font-size: 14px; color: var(--muted); transition: transform 0.24s var(--ease-silk);
    }
    .release-card[open] .release-chevron { transform: rotate(180deg); color: var(--accent); }
    .release-card-body { padding: 18px 22px 22px; background: var(--surface); border-top: 1px solid var(--border); }
    .release-card-body > :first-child { margin-top: 0; padding-top: 0; border-top: none; }

    .doc-media-frame {
      margin: 18px 0; border-radius: 16px; overflow: hidden;
      border: 1px solid var(--border); background: #0C0E14;
      box-shadow: 0 18px 46px -22px rgba(44, 34, 24, 0.28);
    }
    .doc-video { width: 100%; max-height: 520px; display: block; }
    .doc-details {
      margin: 16px 0; padding: 12px 16px; border-radius: 14px;
      border: 1px solid var(--border); background: var(--surface-2);
    }
    .doc-details summary { cursor: pointer; font-weight: 650; color: var(--ink); font-size: 14.5px; }
    .doc-details[open] summary { margin-bottom: 10px; }

    /* Bottom Previous / Next Document Cards */
    .doc-pager {
      margin-top: 22px; display: grid; grid-template-columns: 1fr 1fr; gap: 14px;
    }
    .pager-card {
      padding: 16px 20px; border-radius: 16px;
      background: var(--surface); border: 1px solid var(--border);
      display: flex; flex-direction: column; gap: 4px; cursor: pointer; text-align: left;
      box-shadow: var(--glass-shadow);
      transition: transform 0.24s var(--ease-silk), border-color 0.24s ease, box-shadow 0.24s ease;
    }
    .pager-card:hover {
      transform: translateY(-2px); border-color: var(--accent-border);
      box-shadow: 0 16px 34px -18px rgba(154, 91, 37, 0.26);
    }
    .pager-card.next { text-align: right; align-items: flex-end; }
    .pager-dir { font-size: 11.5px; font-weight: 700; color: var(--muted); text-transform: uppercase; letter-spacing: 0.05em; }
    .pager-title { font-size: 14.5px; font-weight: 700; color: var(--ink); }
    .pager-card:hover .pager-title { color: var(--accent); }
    .pager-empty { visibility: hidden; pointer-events: none; }

    /* Right Sticky Scroll-Spy TOC */
    .toc-rail {
      position: sticky; top: 84px; max-height: calc(100vh - 104px);
      display: flex; flex-direction: column;
    }
    .toc-head {
      display: flex; align-items: center; justify-content: space-between;
      margin-bottom: 10px; padding-left: 12px;
    }
    .toc-title {
      font-size: 11.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: var(--muted);
    }
    .toc-pct {
      font-size: 11px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      color: var(--accent); font-weight: 600;
    }
    .toc-list-wrap {
      position: relative; overflow-y: auto; padding-left: 12px;
      border-left: 1px solid var(--border);
      scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent;
    }
    .toc-indicator {
      position: absolute; left: -1px; top: 0; width: 2.5px; height: 22px; border-radius: 99px;
      background: linear-gradient(180deg, var(--accent), var(--accent-2));
      transform: translate3d(0, 0, 0); opacity: 0;
      transition: transform 0.28s var(--ease-silk), height 0.28s var(--ease-silk), opacity 0.2s ease;
      pointer-events: none;
    }
    .toc-link {
      display: block; padding: 5px 8px; border-radius: 7px;
      font-size: 12.5px; line-height: 1.45; color: var(--muted);
      transition: color 0.18s ease, background 0.18s ease;
      overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    }
    .toc-link.l3 { padding-left: 18px; font-size: 12px; }
    .toc-link:hover { color: var(--ink); background: var(--surface-hover); }
    .toc-link.active { color: var(--accent); font-weight: 600; }

    /* Command Search Palette Modal (Ctrl+K / ⌘K) */
    .cmd-backdrop {
      position: fixed; inset: 0; z-index: 120;
      background: rgba(18, 16, 14, 0.44);
      backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px);
      display: flex; align-items: flex-start; justify-content: center;
      padding: 10vh 18px 24px;
      opacity: 0; pointer-events: none;
      transition: opacity 0.2s ease;
    }
    .cmd-backdrop.open { opacity: 1; pointer-events: auto; }
    .cmd-dialog {
      width: 100%; max-width: 640px; border-radius: 20px; overflow: hidden;
      background: var(--surface); border: 1px solid var(--border-strong);
      box-shadow: 0 32px 90px -20px rgba(0, 0, 0, 0.42);
      transform: translate3d(0, -10px, 0) scale(0.98);
      transition: transform 0.24s var(--ease-silk);
    }
    .cmd-backdrop.open .cmd-dialog { transform: translate3d(0, 0, 0) scale(1); }
    .cmd-input-row {
      display: flex; align-items: center; gap: 10px;
      padding: 14px 16px; border-bottom: 1px solid var(--border);
    }
    .cmd-input-row svg { color: var(--accent); flex-shrink: 0; }
    .cmd-input {
      flex: 1; border: none; outline: none; background: transparent;
      color: var(--ink); font-size: 15px; font-weight: 500;
    }
    .cmd-input::placeholder { color: var(--muted); }
    .cmd-results {
      max-height: min(56vh, 440px); overflow-y: auto; padding: 10px;
    }
    .cmd-group-title {
      font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em;
      color: var(--muted); padding: 6px 10px 4px;
    }
    .cmd-item {
      width: 100%; border: none; background: transparent; text-align: left;
      padding: 10px 12px; border-radius: 11px; cursor: pointer;
      display: flex; align-items: flex-start; justify-content: space-between; gap: 12px;
      color: var(--ink); transition: background 0.14s ease;
    }
    .cmd-item.selected, .cmd-item:hover { background: var(--accent-soft); }
    .cmd-item-main { min-width: 0; flex: 1; }
    .cmd-item-title {
      font-size: 13.5px; font-weight: 650; color: var(--ink);
      display: flex; align-items: center; gap: 7px;
    }
    .cmd-item.selected .cmd-item-title { color: var(--accent); }
    .cmd-item-badge {
      font-size: 10.5px; font-weight: 600; padding: 1px 6px; border-radius: 6px;
      background: var(--surface-2); border: 1px solid var(--border); color: var(--muted); flex-shrink: 0;
    }
    .cmd-item-sub {
      font-size: 12px; color: var(--muted); margin-top: 2px;
      overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    }
    .cmd-item mark {
      background: rgba(194, 122, 59, 0.24); color: inherit; border-radius: 3px; padding: 0 2px;
    }
    .cmd-empty {
      padding: 36px 16px; text-align: center; color: var(--muted); font-size: 13.5px;
    }
    .cmd-foot {
      padding: 9px 16px; border-top: 1px solid var(--border); background: var(--surface-2);
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
      font-size: 11.5px; color: var(--muted);
    }
    .cmd-foot-keys { display: flex; align-items: center; gap: 12px; }

    /* HD Image Lightbox */
    .lightbox {
      position: fixed; inset: 0; z-index: 130;
      background: rgba(12, 14, 20, 0.78);
      backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
      display: flex; align-items: center; justify-content: center; padding: 24px;
      opacity: 0; pointer-events: none; transition: opacity 0.22s ease;
    }
    .lightbox.open { opacity: 1; pointer-events: auto; }
    .lightbox-card {
      max-width: min(1160px, 95vw); max-height: 92vh;
      border-radius: 18px; overflow: hidden;
      background: var(--surface); border: 1px solid var(--border-strong);
      box-shadow: 0 32px 90px -20px rgba(0, 0, 0, 0.65);
      transform: scale(0.96); transition: transform 0.25s var(--ease-silk);
      display: flex; flex-direction: column;
    }
    .lightbox.open .lightbox-card { transform: scale(1); }
    .lightbox-bar {
      padding: 11px 16px; border-bottom: 1px solid var(--border);
      display: flex; align-items: center; justify-content: space-between; gap: 12px;
      font-size: 13px; font-weight: 600; color: var(--ink);
    }
    .lightbox-close {
      width: 28px; height: 28px; border-radius: 8px; border: 1px solid var(--border);
      background: var(--surface-2); color: var(--ink); cursor: pointer;
    }
    .lightbox-body { background: #0C0E14; display: flex; align-items: center; justify-content: center; overflow: auto; }
    .lightbox-body img { max-width: 100%; max-height: 82vh; display: block; }

    /* Back-to-Top Floating Pill & Toast */
    .back-top {
      position: fixed; right: 24px; bottom: 24px; z-index: 60;
      width: 40px; height: 40px; border-radius: 999px;
      border: 1px solid var(--border-strong); background: var(--bg-elev); color: var(--ink);
      backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px);
      box-shadow: var(--glass-shadow); cursor: pointer;
      display: flex; align-items: center; justify-content: center;
      opacity: 0; pointer-events: none; transform: translate3d(0, 12px, 0);
      transition: opacity 0.24s ease, transform 0.28s var(--ease-silk), border-color 0.2s ease;
    }
    .back-top.show { opacity: 1; pointer-events: auto; transform: translate3d(0, 0, 0); }
    .back-top:hover { border-color: var(--accent-border); color: var(--accent); transform: translate3d(0, -2px, 0); }

    .toast {
      position: fixed; left: 50%; bottom: 26px; z-index: 150;
      padding: 9px 18px; border-radius: 999px;
      background: var(--ink); color: var(--bg);
      font-size: 13px; font-weight: 600;
      box-shadow: 0 14px 36px -10px rgba(0, 0, 0, 0.36);
      transform: translate3d(-50%, 16px, 0); opacity: 0; pointer-events: none;
      transition: opacity 0.22s ease, transform 0.28s var(--ease-silk);
    }
    .toast.show { opacity: 1; transform: translate3d(-50%, 0, 0); }

    /* Mobile Drawer Backdrop */
    .drawer-backdrop {
      display: none; position: fixed; inset: 0; z-index: 75;
      background: rgba(15, 14, 12, 0.42); backdrop-filter: blur(6px);
    }
    .drawer-backdrop.open { display: block; }

    /* Responsive Breakpoints */
    @media (max-width: 1220px) {
      .docs-shell { grid-template-columns: 248px minmax(0, 1fr); }
      .toc-rail { display: none; }
    }
    @media (max-width: 920px) {
      .menu-btn { display: inline-flex; }
      .tb-link, .ver-pill { display: none; }
      .cmd-trigger { flex: 1 1 auto; max-width: 240px; }
      .docs-shell { grid-template-columns: 1fr; padding: 18px 14px 64px; gap: 16px; }
      .sidebar {
        position: fixed; top: 0; left: 0; bottom: 0; width: min(300px, 84vw); max-height: 100vh;
        z-index: 80; padding: 20px 14px 28px;
        background: var(--bg); border-right: 1px solid var(--border);
        transform: translate3d(-105%, 0, 0); transition: transform 0.28s var(--ease-silk);
      }
      .sidebar.open { transform: translate3d(0, 0, 0); }
      .doc-prose { padding: 24px 20px 28px; border-radius: 18px; }
      .doc-pager { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  <div class="bg-stage" aria-hidden="true">
    <div class="bg-dots"></div>
    <div class="aura aura-1"></div>
    <div class="aura aura-2"></div>
  </div>
  <div class="reading-progress" id="readingProgress"></div>

  <header class="topbar">
    <div class="topbar-inner">
      <div class="tb-left">
        <button type="button" class="menu-btn" id="menuBtn" aria-label="Toggle Menu">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="17" x2="20" y2="17"/></svg>
        </button>
        <a href="../" class="brand">
          <img src="../assets/icon.png" alt="Phasor" />
          <span>Phasor</span>
        </a>
        <span class="docs-pill" data-zh="文档中心" data-en="Docs">文档中心</span>
        <span class="ver-pill" data-live-version="tag">v${escapeHtml(appVersion)}</span>
      </div>

      <button type="button" class="cmd-trigger" id="cmdTrigger" aria-label="Search Documentation">
        <span class="cmd-trigger-left">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="11" cy="11" r="7"/><line x1="20" y1="20" x2="16.2" y2="16.2"/></svg>
          <span data-zh="搜索文档、章节、命令..." data-en="Search docs, headings, commands...">搜索文档、章节、命令...</span>
        </span>
        <kbd class="kbd" id="kbdShortcut">Ctrl K</kbd>
      </button>

      <div class="tb-right">
        <a class="tb-link" href="../" data-zh="← 宣传首页" data-en="← Home">← 宣传首页</a>
        <a class="tb-link" href="${GITHUB_REPO}" target="_blank" rel="noopener noreferrer">GitHub</a>
        <button type="button" class="icon-btn" id="themeBtn" title="Switch Theme">◐</button>
        <button type="button" class="icon-btn" id="langBtn">EN</button>
        <a class="tb-cta" href="../#downloads" data-zh="全端下载" data-en="Download">全端下载</a>
      </div>
    </div>
  </header>

  <div class="drawer-backdrop" id="drawerBackdrop"></div>

  <div class="docs-shell">
    <aside class="sidebar" id="sidebar" aria-label="Documentation Navigation">
      ${sidebarHtml}
      <div class="side-footer-card">
        <div class="side-footer-title" data-zh="准备开始使用 Phasor？" data-en="Ready to try Phasor?">准备开始使用 Phasor？</div>
        <div class="side-footer-desc" data-zh="支持 Windows、macOS、Linux、Android APK 与 iOS AltStore 原生客户端。" data-en="Available for Windows, macOS, Linux, Android APK, and iOS AltStore.">支持 Windows、macOS、Linux、Android APK 与 iOS AltStore 原生客户端。</div>
        <div class="side-footer-links">
          <a href="../#downloads"><span data-zh="下载全端客户端" data-en="All-Platform Downloads">下载全端客户端</span><span>→</span></a>
          <a href="${GITHUB_RELEASES}" target="_blank" rel="noopener noreferrer"><span>GitHub Releases</span><span>↗</span></a>
        </div>
      </div>
    </aside>

    <main class="docs-main" id="docsMain">
      ${articlesHtml}
      <nav class="doc-pager" id="docPager" aria-label="Document Pagination"></nav>
    </main>

    <aside class="toc-rail" aria-label="On This Page">
      <div class="toc-head">
        <span class="toc-title" data-zh="本页目录" data-en="On This Page">本页目录</span>
        <span class="toc-pct" id="tocPct">0%</span>
      </div>
      <div class="toc-list-wrap" id="tocListWrap">
        <div class="toc-indicator" id="tocIndicator"></div>
        <div id="tocList"></div>
      </div>
    </aside>
  </div>

  <!-- Ctrl+K / ⌘K Command Palette -->
  <div class="cmd-backdrop" id="cmdBackdrop" role="dialog" aria-modal="true" aria-label="Search Documentation">
    <div class="cmd-dialog">
      <div class="cmd-input-row">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="11" cy="11" r="7"/><line x1="20" y1="20" x2="16.2" y2="16.2"/></svg>
        <input type="text" class="cmd-input" id="cmdInput" autocomplete="off" spellcheck="false" placeholder="输入关键词搜索全部文档与章节..." />
        <kbd class="kbd">ESC</kbd>
      </div>
      <div class="cmd-results" id="cmdResults"></div>
      <div class="cmd-foot">
        <div class="cmd-foot-keys">
          <span><kbd class="kbd">↑</kbd> <kbd class="kbd">↓</kbd> <span data-zh="选择" data-en="Navigate">选择</span></span>
          <span><kbd class="kbd">↵</kbd> <span data-zh="跳转" data-en="Open">跳转</span></span>
        </div>
        <span id="cmdCount"></span>
      </div>
    </div>
  </div>

  <!-- HD Image Lightbox -->
  <div class="lightbox" id="lightbox" role="dialog" aria-modal="true">
    <div class="lightbox-card">
      <div class="lightbox-bar">
        <span id="lightboxTitle">Phasor Docs</span>
        <button type="button" class="lightbox-close" id="lightboxClose" aria-label="Close">✕</button>
      </div>
      <div class="lightbox-body" id="lightboxBody"></div>
    </div>
  </div>

  <button type="button" class="back-top" id="backTop" aria-label="Back to top" title="Top">
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><polyline points="18 15 12 9 6 15"/></svg>
  </button>
  <div class="toast" id="toast" role="status" aria-live="polite"></div>

  <script>
    (function () {
      const DOCS = ${safeJsonForScript(docsIndexPayload)};
      const DOC_MAP = new Map(DOCS.map((d) => [d.id, d]));

      let lang = localStorage.getItem('phasor_site_lang') || ((navigator.language || '').toLowerCase().startsWith('zh') ? 'zh' : 'en');
      let theme = localStorage.getItem('phasor_site_theme') || 'porcelain';
      let currentDocId = DOCS[0]?.id || 'zh-guide';
      let activeTocSlug = '';

      const isMac = /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent || '');
      document.getElementById('kbdShortcut').textContent = isMac ? '⌘K' : 'Ctrl K';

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

      function applyLang() {
        document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
        document.getElementById('langBtn').textContent = lang === 'zh' ? 'EN' : '中文';
        document.querySelectorAll('[data-zh][data-en]').forEach((el) => {
          el.textContent = lang === 'zh' ? el.getAttribute('data-zh') : el.getAttribute('data-en');
        });
        document.getElementById('cmdInput').placeholder =
          lang === 'zh' ? '输入关键词搜索全部 8 篇文档与章节...' : 'Search all 8 docs, sections & commands...';
        renderPager();
      }

      function closeDrawer() {
        document.getElementById('sidebar').classList.remove('open');
        document.getElementById('drawerBackdrop').classList.remove('open');
      }

      function renderToc(docId) {
        const doc = DOC_MAP.get(docId);
        const list = document.getElementById('tocList');
        const indicator = document.getElementById('tocIndicator');
        if (!doc || !doc.headings.length) {
          list.innerHTML = '<div style="padding:8px;font-size:12px;color:var(--muted);">—</div>';
          indicator.style.opacity = '0';
          return;
        }
        list.innerHTML = doc.headings
          .map(
            (h) =>
              '<a class="toc-link' +
              (h.level === 3 ? ' l3' : '') +
              '" href="#' +
              h.id +
              '" data-toc-id="' +
              h.id +
              '">' +
              h.text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') +
              '</a>'
          )
          .join('');
        activeTocSlug = '';
        requestAnimationFrame(updateScrollSpy);
      }

      function renderPager() {
        const idx = DOCS.findIndex((d) => d.id === currentDocId);
        const prev = idx > 0 ? DOCS[idx - 1] : null;
        const next = idx >= 0 && idx < DOCS.length - 1 ? DOCS[idx + 1] : null;
        const pager = document.getElementById('docPager');
        const prevHtml = prev
          ? '<button type="button" class="pager-card prev" data-jump-doc="' +
            prev.id +
            '"><span class="pager-dir">← ' +
            (lang === 'zh' ? '上一篇' : 'Previous') +
            '</span><span class="pager-title">' +
            (lang === 'zh' ? prev.titleZh : prev.titleEn) +
            '</span></button>'
          : '<div class="pager-empty"></div>';
        const nextHtml = next
          ? '<button type="button" class="pager-card next" data-jump-doc="' +
            next.id +
            '"><span class="pager-dir">' +
            (lang === 'zh' ? '下一篇' : 'Next') +
            ' →</span><span class="pager-title">' +
            (lang === 'zh' ? next.titleZh : next.titleEn) +
            '</span></button>'
          : '<div class="pager-empty"></div>';
        pager.innerHTML = prevHtml + nextHtml;
      }

      function activateDoc(docId, targetSlug = '', updateHash = true) {
        if (!DOC_MAP.has(docId)) docId = DOCS[0]?.id || 'zh-guide';
        const changed = currentDocId !== docId;
        currentDocId = docId;

        document.querySelectorAll('.side-link').forEach((btn) => {
          btn.classList.toggle('active', btn.getAttribute('data-doc-id') === docId);
        });
        document.querySelectorAll('.doc-article').forEach((art) => {
          art.classList.toggle('active', art.getAttribute('data-doc-panel') === docId);
        });

        renderToc(docId);
        renderPager();
        closeDrawer();

        if (updateHash) {
          const nextHash = '#' + (targetSlug || docId);
          if (location.hash !== nextHash) history.replaceState(null, '', nextHash);
        }

        if (targetSlug) {
          requestAnimationFrame(() => {
            const el = document.getElementById(targetSlug);
            if (el) {
              if (el.tagName === 'DETAILS') el.open = true;
              const parentDetails = el.closest('details');
              if (parentDetails) parentDetails.open = true;
              el.scrollIntoView({ behavior: changed ? 'auto' : 'smooth', block: 'start' });
              el.classList.remove('heading-flash');
              void el.offsetWidth;
              el.classList.add('heading-flash');
            }
            updateScrollSpy();
          });
        } else if (changed) {
          window.scrollTo({ top: 0, behavior: 'auto' });
          requestAnimationFrame(updateScrollSpy);
        }
      }

      function resolveHashAndOpen() {
        const raw = decodeURIComponent((location.hash || '').replace(/^#/, '')).trim();
        if (!raw) {
          const defaultDoc = lang === 'en' && DOC_MAP.has('en-guide') ? 'en-guide' : 'zh-guide';
          activateDoc(defaultDoc, '', false);
          return;
        }
        if (DOC_MAP.has(raw)) {
          activateDoc(raw, '', false);
          return;
        }
        for (const d of DOCS) {
          if (raw.startsWith(d.id + '-') || d.headings.some((h) => h.id === raw)) {
            activateDoc(d.id, raw, false);
            return;
          }
        }
        activateDoc(DOCS[0]?.id || 'zh-guide', '', false);
      }

      // Live Scroll-Spy + Reading Progress + Back-to-Top
      const progEl = document.getElementById('readingProgress');
      const pctEl = document.getElementById('tocPct');
      const backTopEl = document.getElementById('backTop');
      const tocWrap = document.getElementById('tocListWrap');
      const tocIndicator = document.getElementById('tocIndicator');

      let scrollRaf = 0;
      function updateScrollSpy() {
        const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        const ratio = Math.min(1, Math.max(0, window.scrollY / max));
        progEl.style.transform = 'scaleX(' + ratio.toFixed(4) + ')';
        pctEl.textContent = Math.round(ratio * 100) + '%';
        backTopEl.classList.toggle('show', window.scrollY > 420);

        const doc = DOC_MAP.get(currentDocId);
        if (!doc || !doc.headings.length) return;
        let current = doc.headings[0].id;
        const threshold = 118;
        for (const h of doc.headings) {
          const el = document.getElementById(h.id);
          if (el && el.getBoundingClientRect().top <= threshold) {
            current = h.id;
          }
        }
        if (current !== activeTocSlug) {
          activeTocSlug = current;
          const links = document.querySelectorAll('#tocList .toc-link');
          let activeLink = null;
          links.forEach((lnk) => {
            const isAct = lnk.getAttribute('data-toc-id') === current;
            lnk.classList.toggle('active', isAct);
            if (isAct) activeLink = lnk;
          });
          if (activeLink && tocWrap) {
            const top = activeLink.offsetTop;
            const h = activeLink.offsetHeight;
            tocIndicator.style.opacity = '1';
            tocIndicator.style.height = Math.max(18, h - 6) + 'px';
            tocIndicator.style.transform = 'translate3d(0, ' + (top + 3) + 'px, 0)';
            // Keep active link comfortably in view inside tall TOC
            const relTop = top - tocWrap.scrollTop;
            if (relTop < 20 || relTop > tocWrap.clientHeight - 48) {
              tocWrap.scrollTo({ top: Math.max(0, top - tocWrap.clientHeight / 3), behavior: 'smooth' });
            }
          }
        }
      }

      window.addEventListener(
        'scroll',
        () => {
          if (scrollRaf) return;
          scrollRaf = requestAnimationFrame(() => {
            scrollRaf = 0;
            updateScrollSpy();
          });
        },
        { passive: true }
      );

      // ── Command Search Palette (Ctrl+K / ⌘K) ──
      const cmdBackdrop = document.getElementById('cmdBackdrop');
      const cmdInput = document.getElementById('cmdInput');
      const cmdResults = document.getElementById('cmdResults');
      const cmdCount = document.getElementById('cmdCount');
      let cmdItems = [];
      let cmdSelected = 0;

      function esc(s) {
        return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      }

      function highlightMatch(text, query) {
        if (!query) return esc(text);
        const lower = text.toLowerCase();
        const q = query.toLowerCase();
        let out = '';
        let pos = 0;
        let idx = lower.indexOf(q, pos);
        while (idx !== -1) {
          out += esc(text.slice(pos, idx)) + '<mark>' + esc(text.slice(idx, idx + q.length)) + '</mark>';
          pos = idx + q.length;
          idx = lower.indexOf(q, pos);
        }
        return out + esc(text.slice(pos));
      }

      function buildSearchResults(rawQuery) {
        const q = rawQuery.trim().toLowerCase();
        const results = [];

        if (!q) {
          for (const d of DOCS) {
            results.push({
              kind: 'doc',
              docId: d.id,
              slug: '',
              title: lang === 'zh' ? d.titleZh : d.titleEn,
              badge: lang === 'zh' ? d.groupZh : d.groupEn,
              sub: lang === 'zh' ? d.descZh : d.descEn
            });
          }
          return results;
        }

        for (const d of DOCS) {
          const title = lang === 'zh' ? d.titleZh : d.titleEn;
          const altTitle = lang === 'zh' ? d.titleEn : d.titleZh;
          const group = lang === 'zh' ? d.groupZh : d.groupEn;
          const titleHay = (d.titleZh + ' ' + d.titleEn + ' ' + d.descZh + ' ' + d.descEn).toLowerCase();
          if (titleHay.includes(q)) {
            results.push({
              score: title.toLowerCase().includes(q) ? 100 : 80,
              kind: 'doc',
              docId: d.id,
              slug: '',
              title,
              badge: group,
              sub: (lang === 'zh' ? d.descZh : d.descEn) || altTitle
            });
          }
          for (const h of d.headings) {
            if (h.text.toLowerCase().includes(q)) {
              results.push({
                score: h.level === 2 ? 70 : 62,
                kind: 'heading',
                docId: d.id,
                slug: h.id,
                title: h.text,
                badge: title,
                sub: (h.level === 2 ? '## ' : '### ') + group
              });
            }
          }
          const bodyIdx = d.body.toLowerCase().indexOf(q);
          if (bodyIdx >= 0) {
            const start = Math.max(0, bodyIdx - 34);
            const end = Math.min(d.body.length, bodyIdx + q.length + 74);
            const snippet = (start > 0 ? '…' : '') + d.body.slice(start, end) + (end < d.body.length ? '…' : '');
            results.push({
              score: 40,
              kind: 'content',
              docId: d.id,
              slug: '',
              title,
              badge: lang === 'zh' ? '正文匹配' : 'Match',
              sub: snippet
            });
          }
        }

        results.sort((a, b) => (b.score || 0) - (a.score || 0));
        return results.slice(0, 24);
      }

      function renderCmdResults(query) {
        cmdItems = buildSearchResults(query);
        cmdSelected = 0;
        const q = query.trim();

        if (!cmdItems.length) {
          cmdResults.innerHTML =
            '<div class="cmd-empty">' +
            (lang === 'zh' ? '未找到匹配 “' + esc(q) + '” 的文档或章节' : 'No matching docs or sections for "' + esc(q) + '"') +
            '</div>';
          cmdCount.textContent = '0';
          return;
        }

        const headerLabel = !q
          ? lang === 'zh'
            ? '全部文档'
            : 'All Documents'
          : lang === 'zh'
            ? '搜索结果'
            : 'Search Results';

        cmdResults.innerHTML =
          '<div class="cmd-group-title">' +
          headerLabel +
          '</div>' +
          cmdItems
            .map(
              (item, idx) =>
                '<button type="button" class="cmd-item' +
                (idx === 0 ? ' selected' : '') +
                '" data-cmd-idx="' +
                idx +
                '">' +
                '<div class="cmd-item-main">' +
                '<div class="cmd-item-title"><span>' +
                highlightMatch(item.title, q) +
                '</span><span class="cmd-item-badge">' +
                esc(item.badge) +
                '</span></div>' +
                '<div class="cmd-item-sub">' +
                highlightMatch(item.sub, q) +
                '</div>' +
                '</div>' +
                '</button>'
            )
            .join('');

        cmdCount.textContent = (lang === 'zh' ? '共 ' : '') + cmdItems.length + (lang === 'zh' ? ' 条' : ' results');
      }

      function selectCmdIndex(nextIdx) {
        if (!cmdItems.length) return;
        cmdSelected = (nextIdx + cmdItems.length) % cmdItems.length;
        const btns = cmdResults.querySelectorAll('.cmd-item');
        btns.forEach((b, i) => {
          const isSel = i === cmdSelected;
          b.classList.toggle('selected', isSel);
          if (isSel) b.scrollIntoView({ block: 'nearest' });
        });
      }

      function openCmd() {
        cmdBackdrop.classList.add('open');
        cmdInput.value = '';
        renderCmdResults('');
        setTimeout(() => cmdInput.focus(), 30);
      }

      function closeCmd() {
        cmdBackdrop.classList.remove('open');
      }

      function executeCmdItem(idx) {
        const item = cmdItems[idx];
        if (!item) return;
        closeCmd();
        activateDoc(item.docId, item.slug, true);
      }

      document.getElementById('cmdTrigger').addEventListener('click', openCmd);
      cmdBackdrop.addEventListener('click', (e) => {
        if (e.target === cmdBackdrop) closeCmd();
      });
      cmdInput.addEventListener('input', () => renderCmdResults(cmdInput.value));
      cmdResults.addEventListener('click', (e) => {
        const btn = e.target.closest('.cmd-item');
        if (!btn) return;
        executeCmdItem(Number(btn.getAttribute('data-cmd-idx')));
      });

      // Global shortcuts (Ctrl+K / ⌘K / / / Esc / Arrows inside palette)
      window.addEventListener('keydown', (e) => {
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
          e.preventDefault();
          if (cmdBackdrop.classList.contains('open')) closeCmd();
          else openCmd();
          return;
        }
        if (cmdBackdrop.classList.contains('open')) {
          if (e.key === 'Escape') {
            e.preventDefault();
            closeCmd();
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            selectCmdIndex(cmdSelected + 1);
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            selectCmdIndex(cmdSelected - 1);
          } else if (e.key === 'Enter') {
            e.preventDefault();
            executeCmdItem(cmdSelected);
          }
          return;
        }
        if (
          e.key === '/' &&
          document.activeElement?.tagName !== 'INPUT' &&
          document.activeElement?.tagName !== 'TEXTAREA'
        ) {
          e.preventDefault();
          openCmd();
        } else if (e.key === 'Escape') {
          closeDrawer();
          closeLb();
        }
      });

      // Sidebar, Pager, TOC, Internal Doc Links, Copy Code, Anchor Copy, Image Zoom
      document.getElementById('sidebar').addEventListener('click', (e) => {
        const btn = e.target.closest('.side-link');
        if (!btn) return;
        activateDoc(btn.getAttribute('data-doc-id'), '', true);
      });

      document.getElementById('docPager').addEventListener('click', (e) => {
        const btn = e.target.closest('[data-jump-doc]');
        if (!btn) return;
        activateDoc(btn.getAttribute('data-jump-doc'), '', true);
      });

      document.getElementById('menuBtn').addEventListener('click', () => {
        document.getElementById('sidebar').classList.toggle('open');
        document.getElementById('drawerBackdrop').classList.toggle('open');
      });
      document.getElementById('drawerBackdrop').addEventListener('click', closeDrawer);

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

      document.getElementById('backTop').addEventListener('click', () => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });

      // Lightbox
      const lb = document.getElementById('lightbox');
      const lbTitle = document.getElementById('lightboxTitle');
      const lbBody = document.getElementById('lightboxBody');
      function closeLb() {
        lb.classList.remove('open');
        setTimeout(() => { lbBody.innerHTML = ''; }, 220);
      }
      document.getElementById('lightboxClose').addEventListener('click', closeLb);
      lb.addEventListener('click', (e) => { if (e.target === lb) closeLb(); });

      document.addEventListener('click', (e) => {
        const copyCodeBtn = e.target.closest('[data-copy-code]');
        if (copyCodeBtn) {
          const code = copyCodeBtn.closest('.doc-code-wrap')?.querySelector('pre code')?.textContent || '';
          navigator.clipboard?.writeText(code).then(() => {
            copyCodeBtn.classList.add('copied');
            const label = copyCodeBtn.querySelector('span');
            if (label) label.textContent = lang === 'zh' ? '已复制 ✓' : 'Copied ✓';
            showToast(lang === 'zh' ? '代码已复制到剪贴板 ✓' : 'Code copied ✓');
            setTimeout(() => {
              copyCodeBtn.classList.remove('copied');
              if (label) label.textContent = 'Copy';
            }, 1600);
          });
          return;
        }

        const anchorBtn = e.target.closest('[data-copy-anchor]');
        if (anchorBtn) {
          e.preventDefault();
          const slug = anchorBtn.getAttribute('data-copy-anchor');
          const url = location.origin + location.pathname + '#' + slug;
          history.replaceState(null, '', '#' + slug);
          navigator.clipboard?.writeText(url).then(() => {
            showToast(lang === 'zh' ? '章节链接已复制 ✓' : 'Section link copied ✓');
          });
          return;
        }

        const zoomImg = e.target.closest('img[data-zoomable="true"]');
        if (zoomImg) {
          lbTitle.textContent = zoomImg.alt || 'Phasor Docs';
          lbBody.innerHTML = '<img src="' + zoomImg.src + '" alt="' + esc(zoomImg.alt || '') + '" />';
          lb.classList.add('open');
          return;
        }

        // Expand / Collapse all historical release cards
        const toggleAllBtn = e.target.closest('#releaseToggleAll');
        if (toggleAllBtn) {
          const isExp = toggleAllBtn.getAttribute('data-expanded') === 'true';
          const next = !isExp;
          document.querySelectorAll('.release-card').forEach((card, i) => {
            card.open = next ? true : i < 2;
          });
          toggleAllBtn.setAttribute('data-expanded', String(next));
          toggleAllBtn.setAttribute('data-zh', next ? '收起早期版本' : '展开全部版本');
          toggleAllBtn.setAttribute('data-en', next ? 'Collapse Older' : 'Expand All');
          toggleAllBtn.textContent = lang === 'zh' ? toggleAllBtn.getAttribute('data-zh') : toggleAllBtn.getAttribute('data-en');
          return;
        }

        // Handle cross-doc links inside markdown prose (#mobile, #acp, #release-notes-v5-1-0, etc.)
        const link = e.target.closest('.doc-prose a[href^="#"], #tocList a[href^="#"]');
        if (link) {
          const target = link.getAttribute('href').slice(1);
          if (DOC_MAP.has(target)) {
            e.preventDefault();
            activateDoc(target, '', true);
          } else {
            const el = document.getElementById(target);
            if (el) {
              e.preventDefault();
              if (el.tagName === 'DETAILS') el.open = true;
              const parentDetails = el.closest('details');
              if (parentDetails) parentDetails.open = true;
              history.replaceState(null, '', '#' + target);
              el.scrollIntoView({ behavior: 'smooth', block: 'start' });
              el.classList.remove('heading-flash');
              void el.offsetWidth;
              el.classList.add('heading-flash');
            }
          }
        }
      });

      window.addEventListener('hashchange', resolveHashAndOpen);

      // Live GitHub Releases version auto-sync (cached 10m in sessionStorage)
      function applyLiveTag(tag) {
        if (!tag || !tag.toLowerCase().startsWith('v') || !tag.includes('.')) return;
        document.querySelectorAll('[data-live-version="tag"]').forEach((el) => {
          el.textContent = tag;
        });
        document.querySelectorAll('[data-live-release-title]').forEach((el) => {
          el.setAttribute('data-zh', '版本更新日志 (' + tag + ')');
          el.setAttribute('data-en', 'Release Notes (' + tag + ')');
          el.textContent = lang === 'zh' ? el.getAttribute('data-zh') : el.getAttribute('data-en');
        });
      }
      (function syncLatestReleaseTag() {
        try {
          const cached = JSON.parse(sessionStorage.getItem('phasor_live_ver_v1') || 'null');
          if (cached && Date.now() - cached.ts < 600000 && cached.tag) {
            applyLiveTag(cached.tag);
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
            try {
              sessionStorage.setItem('phasor_live_ver_v1', JSON.stringify({ tag, ts: Date.now() }));
            } catch {}
            applyLiveTag(tag);
          })
          .catch(() => {});
      })();

      applyTheme();
      applyLang();
      resolveHashAndOpen();
    })();
  </script>
</body>
</html>`;
}
