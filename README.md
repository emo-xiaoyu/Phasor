<div align="center">

<img src="./apps/desktop/assets/icon.png" alt="Phasor Logo" width="92" height="92" />

# Phasor

**Local-First Cross-Platform Multi-Agent Orchestration & Delivery Workbench**

<p>
  <strong>English</strong> · <a href="./README.zh-CN.md"><strong>简体中文</strong></a>
</p>

<p>
  <a href="https://github.com/emo-xiaoyu/Phasor/releases"><img src="https://img.shields.io/github/v/release/emo-xiaoyu/Phasor?include_prereleases&style=flat-square&color=10B981&label=Release" alt="GitHub Release" /></a>
  <a href="https://appimage.github.io/Phasor/"><img src="https://img.shields.io/badge/AppImageHub-Listed-2C974B?style=flat-square&logo=linux&logoColor=white" alt="Listed on AppImageHub" /></a>
  <a href="https://raw.githubusercontent.com/emo-xiaoyu/Phasor/main/docs/altstore-source.json"><img src="https://img.shields.io/badge/iOS-AltStore_Source-007AFF?style=flat-square&logo=apple&logoColor=white" alt="iOS AltStore Source" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-GPL--3.0-blue?style=flat-square" alt="License: GPL-3.0" /></a>
  <img src="https://img.shields.io/badge/Platform-Win%20%7C%20macOS%20%7C%20Linux%20%7C%20Android%20%7C%20iOS-0EA5E9?style=flat-square" alt="Platforms" />
  <img src="https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/React-19-0EA5E9?style=flat-square&logo=react&logoColor=white" alt="React 19" />
  <img src="https://img.shields.io/badge/Electron-34-47848F?style=flat-square&logo=electron&logoColor=white" alt="Electron 34" />
  <img src="https://img.shields.io/badge/Unified_ACP-v1.0-10B981?style=flat-square" alt="Unified ACP v1.0" />
  <img src="https://img.shields.io/badge/Built--in_MCP-55_Tools-6366F1?style=flat-square" alt="Built-in MCP 55 Tools" />
</p>

<p>
  <a href="#-multi-platform-downloads">Downloads &amp; Mobile Apps</a> ·
  <a href="#-live-walkthroughs">Walkthroughs</a> ·
  <a href="#-key-features--screenshots">Features &amp; Remote Control</a> ·
  <a href="#-supported-agent-engines">Agent Matrix</a> ·
  <a href="#-built-in-mcp--skills-foundation">MCP &amp; Skills</a> ·
  <a href="#-quick-start">Quick Start</a> ·
  <a href="#-community">Community</a>
</p>

<br />

<img src="./docs/assets/phasor-hero-desktop-mobile.png" alt="Phasor — Desktop and Mobile Local-First Multi-Agent Orchestration Workbench" width="100%" />

</div>

---

## 📦 Multi-Platform Downloads

Download ready-to-run desktop installers (bundled with the standalone local background Daemon) and native **Android / iOS** companion apps from [**GitHub Releases**](https://github.com/emo-xiaoyu/Phasor/releases):

| Platform | Architecture / Client | Format | Download &amp; Store |
| :--- | :--- | :--- | :--- |
| **Windows** | `x64` | `.exe` (NSIS Installer) | [Download for Windows](https://github.com/emo-xiaoyu/Phasor/releases/latest) |
| **macOS** | `Apple Silicon (arm64)` / `Intel (x64)` | `.dmg` / `.zip` | [Download for macOS](https://github.com/emo-xiaoyu/Phasor/releases/latest) |
| **Linux** | `x64` | `.AppImage` / `.deb` | [Download for Linux](https://github.com/emo-xiaoyu/Phasor/releases/latest) · [**AppImageHub Catalog**](https://appimage.github.io/Phasor/) |
| **Android** | Native Kotlin + Jetpack Compose (M3) | Universal `.apk` | [Download Android APK](https://github.com/emo-xiaoyu/Phasor/releases/latest) |
| **iOS** | Native SwiftUI (iOS 17+ · Liquid Glass) | Unsigned `.ipa` | [Download iOS IPA](https://github.com/emo-xiaoyu/Phasor/releases/latest) · [**AltStore / SideStore Source**](https://raw.githubusercontent.com/emo-xiaoyu/Phasor/main/docs/altstore-source.json) |
| **Mobile Web / PWA** | Any Phone / Tablet Browser | LAN · Cloudflare · Tailscale HTTPS | Open **Desktop Settings → Mobile &amp; Remote Access** to scan the 6-digit QR pairing link |

> **Installation Tips**:
> - **macOS**: If Gatekeeper warns about an unverified developer, run `xattr -cr /Applications/Phasor.app` in Terminal and reopen Phasor.
> - **Linux**: Listed in the official [**AppImageHub Catalog**](https://appimage.github.io/Phasor/) ([PR #13770](https://github.com/AppImage/appimage.github.io/pull/13770)); for `.AppImage`, run `chmod +x Phasor-*.AppImage` and launch directly.
> - **Android / iOS**: Install `Phasor-*-android.apk` directly on Android, or add `https://raw.githubusercontent.com/emo-xiaoyu/Phasor/main/docs/altstore-source.json` in **AltStore / SideStore** (or sideload `.ipa` via Sideloadly / Xcode) on iOS. Zero-install **Mobile Web / PWA** also works out of the box in Safari / Chrome.
> - **Language**: Phasor automatically follows your system/browser locale (English by default on non-Chinese systems, Simplified Chinese on `zh*` locales), with one-click switching in the top bar.

---

## 🎬 Live Walkthroughs

### 1. Inline Multi-Agent Delegation (Antigravity Coordinator · Staged Fan-Out/Fan-In DAG)

> Live multi-engine run: **Antigravity (`agy`)** dispatches a **parallel-then-serial diamond DAG** inline via `phasor_delegate_agents` → Stage 1 runs **OMP** and **CodeBuddy** concurrently → optical convergence curves stream upstream findings into Stage 2 **Claude Code** → **Antigravity** automatically wakes up to synthesize the final report. Click any card to inspect full traces or follow up in the detail drawer.

<div align="center">

<img src="./docs/assets/phasor-walkthrough.gif" alt="Phasor Inline Multi-Agent DAG Delegation Walkthrough" width="100%" />

<p>
  <a href="./docs/assets/phasor-walkthrough.mp4"><strong>▶ Watch 1280p Full Inline Delegation Walkthrough (MP4)</strong></a>
</p>

</div>

### 2. Collaborative Sub-Topics (Antigravity Coordinator · 3-Pane Split View & Auto-Wake)

> Live sub-topic collaboration: **Antigravity (`agy`)** calls `phasor_spawn_worker` to spawn two parallel sub-topic workers (**OMP** for backend audit + **CodeBuddy** for frontend audit) → switch into **Split View (3)** to watch the coordinator and both workers execute side by side → workers auto-report upon completion and wake **Antigravity** to deliver the final synthesis.

<div align="center">

<img src="./docs/assets/phasor-subtopic-walkthrough.gif" alt="Phasor Collaborative Sub-Topics Split-View Walkthrough" width="100%" />

<p>
  <a href="./docs/assets/phasor-subtopic-walkthrough.mp4"><strong>▶ Watch 1280p Full Sub-Topic Collaboration Walkthrough (MP4)</strong></a>
</p>

</div>

---

## ✨ Key Features & Screenshots

### 1. Multi-Agent Orchestration 2.0: Parallel · Pipeline · Staged DAG · Critic Loop

- **Four Orchestration Topologies**: Run agents in **Parallel (`parallel`)**, **Sequential Pipeline (`pipeline`)**, **Staged Fan-Out/Fan-In DAG (`dag`)**, or **Bounded Critic Revision Loops (`loop`)** via manual `@claude @codex @omp` mentions or autonomous `phasor_delegate_agents` calls.
- **Explicit Topology Priority & Explainability**: Explicit user routing instructions always take precedence, with `Directed` / `Autonomous` rationale badges and optical connection curves linking the coordinator to each delegated stage.
- **Isolated Collaborative Sub-Topics (`+ New Sub-Topic`)**: Spawn parallel code-editing workers in shared-parent directories or isolated Git Worktrees (`phasor/sub-*` branches) with conflict-free merge back to `main`.

<div align="center">
  <img src="./docs/assets/screenshot-delegation-drawer.png" alt="Phasor Staged DAG Inline Delegation View" width="100%" />
</div>

---

### 2. Remote Control, Zero-Config HTTPS Tunnels & Native Android / iOS Apps

- **Phone-to-Desktop Live Control**: Monitor live desktop Agent streams, approve tool permissions, answer HITL clarification questions, follow up on inline delegations, manage collaborative sub-topics, review colored Git diffs, and dispatch new desktop tasks from your phone — while all Agents, Git worktrees, and local tools execute securely on your desktop workstation.
- **One-Click Remote Access & 6-Digit QR Pairing**: Hot-switch between **LAN Direct Access**, **Cloudflare Quick / Fixed-Domain HTTPS Tunnel** (zero-config `cloudflared` setup), and **Tailscale Serve HTTPS** with zero daemon restart, protected by 5-minute single-use QR pairing codes, per-device revocation, HttpOnly cookie sessions, and one-time WebSocket tickets (`/api/auth/ws-ticket`).
- **Native Companion Apps + Zero-Install PWA**: Native **Android** (Kotlin + Jetpack Compose · Material 3 Expressive) and **iOS** (SwiftUI · Liquid Glass) apps ([`apps/mobile/`](./apps/mobile/README.md)) featuring hardware Keystore/Keychain token encryption, Face ID / Fingerprint lock, QR scanner, and Home Screen Widgets — alongside a responsive conversation-first Mobile Web / PWA.

<div align="center">
  <img src="./docs/assets/screenshot-remote-mobile.png" alt="Phasor Remote Control, QR Pairing, HTTPS Tunnels and Native Mobile Companion" width="100%" />
</div>

---

### 3. Universal Inline Interactive Previews, Office Docs & Lossless Undo

- **Rich Interactive Rendering Across All Engines**: Regardless of the active agent (**Antigravity, Claude Code, Codex CLI, Grok, WorkBuddy, CodeBuddy, OMP, OpenCode, Pi, DeepSeek Harness**, or custom ACP agents), chat streams natively render interactive `html-preview` / `html` / `jsx` / `mermaid` / `svg` / Three.js 3D cards, **Excel / Word / PowerPoint / PDF** previews, and local audio/video.
- **Effortless Long-Session Navigation**: Floating **Turn Navigator**, one-click **Lossless Undo back to Composer** (restoring text + attachments while truncating downstream history/event tree), and on-demand right Inspector (`Files / Git / Process Tree / Browser / Terminal`).

<div align="center">
  <img src="./docs/assets/screenshot-workbench-preview.png" alt="Universal Inline Interactive Preview and Turn Navigator" width="100%" />
</div>

---

### 4. Spatial Canvas: Multi-Engine Parallel Workspace

An infinite 2D canvas powered by `@xyflow/react` where you can arrange live sessions across **Antigravity, Claude Code, Codex CLI, Grok, OMP, OpenCode, Pi CLI** side by side with real-time streaming outputs, inline previews, minimap navigation, layout presets, grouping, and broadcast controls.

<div align="center">
  <img src="./docs/assets/screenshot-canvas-view.png" alt="Spatial Canvas Multi-Engine Parallel Workspace" width="100%" />
</div>

---

### 5. Kanban Board 2.0 & Safe Archive/Restore

- **Kanban Board 2.0**: Four-column board (`Todo / Running / Review / Done`) with drag-to-run & auto-review column triggers, surfaced approval/error cards, project/agent swimlanes, Heartbeat patrols, and DAG workflows.
- **Safe Archiving & Event Tree Forking**: Delete tasks with a clear **Archive (recoverable)** vs **Delete Permanently** choice, backed by full per-task JSONL event trees (`id → parentId`) for auditability and forking from any turn.

<div align="center">
  <img src="./docs/assets/screenshot-board-view.png" alt="Kanban Board 2.0 Four-Column View" width="100%" />
</div>

---

### 6. Customizable Dispatch Icons & Minimal Porcelain Theme

Includes **8 signature Phasor dispatch orb icons** with live 4-state optical animations (`running / completed / failed / rate-limited`), 4 message bubble presets, and a clean minimal porcelain interface designed for long coding sessions.

<div align="center">
  <img src="./docs/assets/screenshot-settings-hub-icons.png" alt="Custom Dispatch Icons and Theme Settings" width="100%" />
</div>

---

### 7. 12+ Engine Management, Isolated Account Pools & Usage Analytics

- **Unified Engines & Providers Hub**: Detect, install, and upgrade CLIs in one click; configure official OAuth, API keys, or in-memory third-party provider routing (`OpenAI` / `Anthropic` / `OpenAI Responses`) without mutating native CLI config files; monitor 5h/weekly quota windows with optional auto-fallback.
- **Usage & Cost Analytics**: Local analytics for run counts, success rates, token consumption, 12-week activity heatmaps, and estimated **USD / CNY** cost with CSV/JSON export.

<div align="center">
  <img src="./docs/assets/screenshot-settings-engines.png" alt="Unified Agent Engines Management Hub" width="100%" />
  <br /><br />
  <img src="./docs/assets/screenshot-settings-usage.png" alt="Usage Heatmap and Cost Analytics Dashboard" width="100%" />
</div>

---

## 🤖 Supported Agent Engines

| Agent Engine | Architecture Tier | Transport | Core Capabilities |
| :--- | :--- | :--- | :--- |
| **Antigravity (`agy`)** | Tier A · Native ACP | ACP (recommended) / Native | Bidirectional approvals, thinking stream, 5h/weekly quota probes, native slash commands, multimodal |
| **Claude Code** | Tier B · Hybrid Bridge | Native (recommended) / ACP Bridge | Thinking stream, subagent trace tracking, custom commands, provider routing, multi-account slots |
| **Codex CLI** | Tier B · Hybrid Bridge | Native JSON-RPC / ACP Bridge | `app-server` bidirectional sessions, 5h/weekly quota probes, provider routing, approval interception |
| **Grok (`grok`)** | Tier A · Native ACP | ACP | Native ACP streaming, dynamic models & reasoning effort, official quota reset cards, provider routing |
| **OMP (`omp`)** | Tier A · Native ACP | ACP | Native ACP streaming, built-in MCP & multimodal, low-latency orchestration |
| **CodeBuddy** | Tier A · Native ACP | ACP | Native ACP streaming, quota/credit tracking, built-in MCP & inline preview |
| **WorkBuddy** | Tier B · Native Stream | Native Stream | Bundled desktop engine integration, live credit refresh, MCP & Skills sync |
| **Kimi CLI** | Tier A · Native ACP | ACP | Native ACP integration, automatic Skills & MCP sync |
| **Gemini CLI** | Tier A · Native ACP | ACP | Standard ACP, dynamic models & slash command discovery |
| **OpenCode** | Tier A · Native ACP | ACP | Standard ACP, child-session step tracing, multi-vendor provider routing |
| **Pi CLI** | Tier B · Hybrid Bridge | Native Stream | Live thinking stream, managed workbench extension (delegation, browser & computer control) |
| **DeepSeek Harness (`dsh`)** | Tier A · Managed ACP | ACP / Native | Phasor-managed runtime, 20-round tool loop, vision, web search, browser & computer control |
| **Custom ACP Agents** | Tier A · Custom ACP | Standard ACP | Add any third-party or in-house ACP agent from Settings with live handshake probing |
| **Phasor Simulator** | Tier C · Built-in | Built-in | Zero-cost offline simulator for workflow testing, approvals, and regression checks |

---

## 🧩 Built-in MCP & Skills Foundation

### Unified Built-in MCP Server: `phasor-workbench` (55 Tools)
Mounted automatically on every agent launch (zero mutation to native configs), with optional one-click sync to native CLI configs in **Settings → MCP Hub**:

- **Task & Board CRUD (10)**: `phasor_get_task_context`, `phasor_update_checklist`, `phasor_spawn_subtopic`, `phasor_advance_status`, `phasor_list_tasks`, `phasor_get_task`, `phasor_create_task`, `phasor_update_task_status`, `phasor_start_run`, `phasor_handover_task`
- **Multi-Agent Delegation & Workers (4)**: `phasor_get_orchestration_guide`, `phasor_delegate_agents`, `phasor_spawn_worker`, `phasor_list_workers`
- **Human-in-the-Loop Interactive Questions (1)**: `phasor_ask_user` (single/multi-select cards with recommended badges & custom input)
- **Unified Web Search & Fetch (2)**: `phasor_web_search`, `phasor_web_fetch` (Tavily / Brave / Exa / Serper / Bocha / SearXNG / DuckDuckGo)
- **Built-in Browser Automation (22)**: Native CDP compact AX snapshots (viewport / full-page / subtree, piercing iframes & OOPIFs), task-scoped isolated background tabs (`phasor_browser_tabs`), single-frame batch execution (`phasor_browser_batch`), isolated VM programmable script runner (`phasor_browser_run`), human-in-the-loop control handoff (`phasor_browser_handoff`), file upload/dialog/in-page fetch, reusable QA recipes (`phasor_browser_recipes`), click, type, select, drag, hover, press key, wait, inspect, scroll, eval, console logs, screenshot
- **Desktop Computer Control (12)**: Native Windows UI Automation / macOS Accessibility / Linux AT-SPI window listing, focus, UI tree, ref-based actions, screenshots, mouse/keyboard & clipboard with allowlist/denylist guardrails and global `Ctrl+Shift+X` emergency stop
- **Skill Guides, Artifacts & Discovery (4)**: `phasor_get_skill_guide`, `phasor_list_artifacts`, `phasor_read_artifact`, `phasor_list_agents`

### 4 Built-in Skills (Auto-Sync & One-Click Distribution)

| Built-in Skill | Purpose | Settings Location |
| :--- | :--- | :--- |
| **`phasor-workbench`** | Workbench context control + universal inline interactive preview (`html-preview` / Mermaid / SVG / media) | Settings → Skills Hub |
| **`phasor-orchestration`** | Multi-agent inline delegation vs. isolated collaborative sub-topic orchestration | Settings → Orchestration |
| **`phasor-browser`** | Built-in preview browser automation for local dev servers and live visual collaboration | Settings → Browser & Computer |
| **`phasor-computer`** | Opt-in native desktop GUI automation with approval gates and global emergency stop | Settings → Browser & Computer |

---

## 🏛 Architecture & Repository Layout

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│       Client Layer: Electron Desktop / Browser WebUI / Mobile / IM Bot       │
│  (React 19 · Bot / Session / Task · Chat / Board / Canvas · 5-in-1 Inspector)│
└────────────────────────────────────▲─────────────────────────────────────────┘
                                     │ HTTP + WebSocket (/ws & /ws/terminal)
┌────────────────────────────────────▼─────────────────────────────────────────┐
│               Control Plane: @phasor/daemon (Hono + EventBus)                │
│   Orchestration · Delegation · Sub-Topics · 55-Tool MCP · Worktree · PTY     │
└────────────────────────────────────▲─────────────────────────────────────────┘
                                     │ Unified AdapterStreamEvent / AdapterDelta
┌────────────────────────────────────▼─────────────────────────────────────────┐
│             Unified ACP-First Adapter Layer: @phasor/adapters                │
│  [Tier A · Native/Custom ACP]  Antigravity / Grok / OMP / CodeBuddy / Kimi / │
│                                Gemini / OpenCode / DSH / Custom ACP Agents   │
│  [Tier B · Hybrid ACP Bridge]  Claude Code / Codex CLI / Pi CLI / WorkBuddy  │
│  [Tier C · Built-in]           Phasor Simulator                              │
└──────────────────────────────────────────────────────────────────────────────┘
```

| Directory | Responsibility |
| :--- | :--- |
| [`packages/protocol/`](./packages/protocol/) | Single source of truth for Zod domain schemas and REST/WS contracts |
| [`packages/core/`](./packages/core/) | Atomic local persistence (`storage.ts`), JSONL event trees (`event-tree.ts`), Git Worktree isolation & merge (`worktree.ts`), handover builder |
| [`packages/adapters/`](./packages/adapters/) | Unified ACP transport, CLI lifecycle & multi-account slots, quota probes, in-memory provider routing, and 12+ engine adapters |
| [`packages/client-sdk/`](./packages/client-sdk/) | Shared HTTP / WebSocket client SDK |
| [`apps/daemon/`](./apps/daemon/) | Standalone Node.js control plane (Hono REST + `ws`, built-in MCP server, orchestration/browser/computer/search services, Bot controller) |
| [`apps/web/`](./apps/web/) | React 19 + Vite + Tailwind CSS v4 + Zustand unified workbench UI (English / Simplified Chinese) |
| [`apps/desktop/`](./apps/desktop/) | Thin Electron 34 shell managing the detached background daemon, native CDP browser engine, and tray lifecycle |
| [`apps/mobile/`](./apps/mobile/README.md) | Native Android (Kotlin + Jetpack Compose M3) and iOS (SwiftUI Liquid Glass) companion apps |
| [`docs/ACP_STANDARD.md`](./docs/ACP_STANDARD.md) | Phasor Unified ACP Standard (v1.0) |
| [`docs/PROJECT_PLAN.md`](./docs/PROJECT_PLAN.md) | Product roadmap and milestone definitions |

---

## 🚀 Quick Start

### Prerequisites
- **Node.js** `>= 22.0.0`
- **pnpm** `>= 9.0.0`
- **Git** (for Worktree isolation, branch merging, and diff review)

### 1. Clone & Build

```bash
git clone https://github.com/emo-xiaoyu/Phasor.git
cd Phasor
pnpm install
pnpm build
pnpm typecheck
```

### 2. Launch the Electron Desktop App (Auto-Spawns Detached Daemon)

```bash
pnpm dev:desktop
```

### 3. Launch Headless Daemon + Browser WebUI (LAN / Mobile Ready)

```bash
PHASOR_HOST=0.0.0.0 PHASOR_PORT=4318 pnpm start:daemon
```

Open `http://127.0.0.1:4318` (or `http://<your-lan-ip>:4318` from your phone/tablet).

### 4. Run Tests & Package Installers

```bash
# Run full unit & integration test suite
pnpm test

# Build desktop installer for the current OS (outputs to release/)
pnpm dist:desktop
```

---

## 🔒 Security & Privacy Boundaries

- **Local-First & Zero Telemetry**: All tasks, event trees, memories, and encrypted credentials stay strictly in `~/.phasor`. Phasor never uploads code, API keys, or account data to third-party servers.
- **In-Memory Credential Injection**: Account `envOverrides`, third-party provider API keys, and Bot IM tokens are injected only into targeted subprocess memory and never written to logs, JSONL trees, or native CLI configs.
- **Workspace & Desktop Guardrails**: File reads/writes enforce strict worktree path validation; desktop computer control is opt-in, protected by process denylists/allowlists, approval prompts, and a global `Ctrl+Shift+X` emergency stop hotkey.

---

## Code signing policy

Free code signing provided by [SignPath.io](https://signpath.io), certificate by [SignPath Foundation](https://signpath.org).

See our full [Code signing policy](./docs/CODE_SIGNING_POLICY.md) for team roles, build provenance guarantees, and privacy boundaries.

---

## 💬 Community

- **GitHub Issues & Discussions**: [emo-xiaoyu/Phasor/issues](https://github.com/emo-xiaoyu/Phasor/issues)
- **Chinese User Group (QQ)**: `1077815165` (see [README.zh-CN.md](./README.zh-CN.md) for QR code)

---

## 📄 License

Phasor is open-source software licensed under the **GNU General Public License v3.0 (GPL-3.0)**. See [LICENSE](./LICENSE) for details.
