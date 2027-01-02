<div align="center">

<img src="./apps/desktop/assets/icon.png" alt="Phasor Logo" width="92" height="92" />

# Phasor

**Local-First Multi-Agent Group Chat, Orchestration Workbench & Desktop Floating Agent Hub**

<p>
  <a href="https://phasor.asia"><strong>🌐 Official Website (phasor.asia)</strong></a> ·
  <a href="https://phasor.asia/docs/"><strong>📖 Docs Center</strong></a> ·
  <strong>English</strong> · <a href="./README.zh-CN.md"><strong>简体中文</strong></a>
</p>

<p>
  <a href="https://phasor.asia"><img src="https://img.shields.io/badge/Website-phasor.asia-9A5B25?style=flat-square" alt="Phasor Website" /></a>
  <a href="https://phasor.asia/docs/"><img src="https://img.shields.io/badge/Docs-phasor.asia%2Fdocs-0284C7?style=flat-square" alt="Phasor Docs" /></a>
  <a href="https://github.com/emo-xiaoyu/Phasor/releases"><img src="https://img.shields.io/github/v/release/emo-xiaoyu/Phasor?include_prereleases&style=flat-square&color=10B981&label=Release" alt="GitHub Release" /></a>
  <a href="#-native-multi-agent-group-chat"><img src="https://img.shields.io/badge/Agent_Group_Chat-Autonomous_Multi--Turn-D97706?style=flat-square" alt="Native Multi-Agent Group Chat" /></a>
  <a href="#-desktop-floating-agent-hub-mini-hud"><img src="https://img.shields.io/badge/Desktop_Agent_Hub-8_Forms_%C2%B7_13_Bots-F59E0B?style=flat-square" alt="Desktop Floating Agent Hub" /></a>
  <a href="https://github.com/emo-xiaoyu/homebrew-tap"><img src="https://img.shields.io/badge/macOS-Homebrew_Tap-FBB040?style=flat-square&logo=homebrew&logoColor=white" alt="macOS Homebrew Tap" /></a>
  <a href="https://github.com/microsoft/winget-pkgs/pull/521618"><img src="https://img.shields.io/badge/Windows-WinGet-0078D4?style=flat-square&logo=windows&logoColor=white" alt="Windows WinGet" /></a>
  <a href="https://appimage.github.io/Phasor/"><img src="https://img.shields.io/badge/AppImageHub-Listed-2C974B?style=flat-square&logo=linux&logoColor=white" alt="Listed on AppImageHub" /></a>
  <a href="https://raw.githubusercontent.com/emo-xiaoyu/Phasor/main/docs/altstore-source.json"><img src="https://img.shields.io/badge/iOS-AltStore_Source-007AFF?style=flat-square&logo=apple&logoColor=white" alt="iOS AltStore Source" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-GPL--3.0-blue?style=flat-square" alt="License: GPL-3.0" /></a>
  <img src="https://img.shields.io/badge/Platform-Win%20%7C%20macOS%20%7C%20Linux%20%7C%20Android%20%7C%20iOS-0EA5E9?style=flat-square" alt="Platforms" />
  <img src="https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/React-19-0EA5E9?style=flat-square&logo=react&logoColor=white" alt="React 19" />
  <img src="https://img.shields.io/badge/Electron-34-47848F?style=flat-square&logo=electron&logoColor=white" alt="Electron 34" />
  <img src="https://img.shields.io/badge/Unified_ACP-v1.0-10B981?style=flat-square" alt="Unified ACP v1.0" />
  <img src="https://img.shields.io/badge/Built--in_MCP-66_Tools-6366F1?style=flat-square" alt="Built-in MCP 66 Tools" />
</p>

<p>
  <a href="https://phasor.asia"><strong>🌐 Website</strong></a> ·
  <a href="https://phasor.asia/docs/"><strong>📖 Docs</strong></a> ·
  <a href="#-native-multi-agent-group-chat"><strong>💬 Agent Group Chat</strong></a> ·
  <a href="#-desktop-floating-agent-hub-mini-hud"><strong>🫧 Desktop Agent Hub</strong></a> ·
  <a href="#-live-walkthroughs">Walkthroughs</a> ·
  <a href="#-multi-platform-downloads">Downloads &amp; Mobile Apps</a> ·
  <a href="#-key-features--screenshots">Features &amp; Remote Control</a> ·
  <a href="#-supported-agent-engines">Agent Matrix</a> ·
  <a href="#-built-in-mcp--skills-foundation">MCP &amp; Skills</a> ·
  <a href="#-quick-start">Quick Start</a> ·
  <a href="#-community">Community</a>
</p>

<br />

<img src="./docs/assets/phasor-hero-desktop-mobile.png" alt="Phasor v5.0 — Native Multi-Agent Group Chat, Orchestration Workbench and Mobile Companion" width="100%" />

</div>

> [!TIP]
> **✨ v5.0 Flagship Spotlight · Native Multi-Agent Group Chat (`Agent Group Chat`)** — Bring **Antigravity, Claude Code, Codex CLI, WorkBuddy, Qwen Code, Gemini, OMP**, and more into a single autonomous room! Send one message for concurrent opening bursts followed by natural **multi-turn `<phasor-floor/>` peer debates**, capability-aware **exclusive task auto-claim** with browser/desktop resource locks, **12 Porcelain 3D animated reactions**, and live inline HTML/SVG/image previews! **[Explore Agent Group Chat ↓](#-native-multi-agent-group-chat)**

---

## 💬 Native Multi-Agent Group Chat

> Put multiple AI coding engines in one shared room so they read each other's replies, debate architectures across autonomous turns, claim open tasks exclusively without collisions, and render interactive previews directly in the thread (**Top Bar → Agent Group Chat**).

<div align="center">
  <img src="./docs/assets/screenshot-agent-group-chat-showcase-en.png" alt="Phasor Native Multi-Agent Group Chat — Autonomous Multi-Turn Floor, Quota-Gated Creation, 3D Reactions & Exclusive Resource Locks" width="100%" />
</div>

- **🗣️ Parallel Opening + Autonomous Multi-Turn Floor (`<phasor-floor/>`)**: Every member replies to unmentioned prompts concurrently, then naturally hands off the floor across turns (**Concise / Natural / Deep** depth modes) so agents critique, complement, and converge without manual nudging; `@mention` a member for a targeted primary answer followed by ambient peer banter.
- **🎯 Capability-Aware Exclusive Auto-Claim & Per-Round Resource Locks**: Open tasks automatically go to the first capable agent with silent peer preemption and post-claim bystander reactions, backed by exclusive per-round locks on `phasor_browser_*` and `phasor_computer_*` MCP tools plus automatic Browser Inspector expansion on origin approvals.
- **⚡ Quota-Gated Instant Setup & Porcelain 3D Reactions**: Pick members from an official brand icon grid with live authentication and remaining-quota verification (blocking exhausted or unauthenticated engines before entry), enjoy **12 GPU-composited Porcelain 3D animated SVG reactions**, composite multi-agent avatars, frameless inline `@agent` icons, smart automatic titling, a minimal single-row composer, and refactored **Bot Groups** with shared `GROUP_MEMORY.md` & isolated Worktree dispatch.

<details>
<summary><strong>View live Phasor v5.0 Agent Group Chat desktop screenshot (with inline interactive preview &amp; telemetry HUD)</strong></summary>
<br />
<div align="center">
  <img src="./docs/assets/screenshot-agent-group-chat.png" alt="Phasor v5.0 Live Agent Group Chat Workbench Screenshot" width="100%" />
</div>
</details>

---

## 🫧 Desktop Floating Agent Hub (Mini HUD)

> Always-on desktop companion for your multi-agent team — highlighting **Desk Pet Strip** & **Edge Capsule**, docked cleanly to your taskbar or screen edge whenever Phasor is minimized or pinned always-on-top (**Settings → Desktop Floating Agent Hub & Living Bot**).

<div align="center">
  <img src="./docs/assets/screenshot-agent-hub-showcase-en.png" alt="Phasor Desktop Floating Agent Hub — Clean Showcase of Desk Pet Strip and Edge Capsule" width="100%" />
</div>

- **🐾 Desk Pet Strip (Taskbar-Docked)**: Borderless **Porcelain Critter** vector mascots (**Claude, Codex, Antigravity, DeepSeek, Gemini, Qwen**, and 7 more engines) perched cleanly above your taskbar with real-time moods (`idle / working / thinking / approval / done / error / sleeping / playful`), cursor eye-tracking, floating `+N -M` live diff pills, activity toasts, and direct drag-and-drop file/text dispatch.
- **💊 Edge Capsule (Side-Edge Docked)**: A whisper-slim vertical/horizontal pill docked to any screen edge featuring animated **Porcelain Critters**, live **5h / weekly quota rings**, Silk-Filament delegation arcs, and an instant pop-out card for **one-click tool approvals, HITL answers, session switching, and quick replies** — zero window switching while you code.
- **✨ 13 Agents · 4 Art Styles · 8 Curated Forms**: Defaults to the classic **Porcelain Critter** vector mascots with instant switching to **Brand Glyph, Crisp Pixel, or Official Logo**; `Shift+Click` multiple agents to launch parallel delegation or **Agent Arena**, or switch across 6 additional forms (**Dynamic Island, Magnetic Dial, Orbit Cluster, Mercury Drop, Fanned Deck, Flip Placard**) with automatic 4px magnetic breathing fold when idle.

<details>
<summary><strong>Preview all 8 edge-docked forms &amp; Silk-Filament Collaboration Theater</strong></summary>
<br />
<div align="center">
  <img src="./docs/assets/screenshot-agent-hub.png" alt="Phasor Desktop Floating Agent Hub — All 8 Curated Edge Forms and Silk-Filament Collaboration Stage" width="100%" />
</div>
</details>

---

## 🎬 Live Walkthroughs

### 1. Native Multi-Agent Group Chat (Icon-Grid Creation · Autonomous Multi-Turn · Auto-Claim & Inline Preview)

> Live v5.0 group run: Pick 4 quota-verified engines (**Antigravity, Codex CLI, Claude Code, WorkBuddy**) directly from the icon grid → send one prompt in the minimal group composer → watch parallel opening replies with frameless `@agent` brand icons, **Porcelain 3D animated reactions**, and the **Tactile Porcelain Telemetry Instrument HUD** → **Antigravity** exclusively auto-claims the visualization task, renders an interactive HTML architecture diagram inline, and **WorkBuddy** chimes in with post-claim banter.

<div align="center">

<img src="./docs/assets/phasor-group-chat-walkthrough.gif" alt="Phasor v5.0 Native Multi-Agent Group Chat Live Walkthrough" width="100%" />

<p>
  <a href="./docs/assets/phasor-group-chat-walkthrough.mp4"><strong>▶ Watch 1280p Full Agent Group Chat Walkthrough (MP4)</strong></a>
</p>

</div>

### 2. Inline Multi-Agent Delegation (Antigravity Coordinator · Staged Fan-Out/Fan-In DAG)

> Live multi-engine run: **Antigravity (`agy`)** dispatches a **parallel-then-serial diamond DAG** inline via `phasor_delegate_agents` → Stage 1 runs **OMP** and **CodeBuddy** concurrently → optical convergence curves stream upstream findings into Stage 2 **Claude Code** → **Antigravity** automatically wakes up to synthesize the final report. Click any card to inspect full traces or follow up in the detail drawer.

<div align="center">

<img src="./docs/assets/phasor-walkthrough.gif" alt="Phasor Inline Multi-Agent DAG Delegation Walkthrough" width="100%" />

<p>
  <a href="./docs/assets/phasor-walkthrough.mp4"><strong>▶ Watch 1280p Full Inline Delegation Walkthrough (MP4)</strong></a>
</p>

</div>

### 3. Collaborative Sub-Topics (Antigravity Coordinator · 3-Pane Split View & Auto-Wake)

> Live sub-topic collaboration: **Antigravity (`agy`)** calls `phasor_spawn_worker` to spawn two parallel sub-topic workers (**OMP** for backend audit + **CodeBuddy** for frontend audit) → switch into **Split View (3)** to watch the coordinator and both workers execute side by side → workers auto-report upon completion and wake **Antigravity** to deliver the final synthesis.

<div align="center">

<img src="./docs/assets/phasor-subtopic-walkthrough.gif" alt="Phasor Collaborative Sub-Topics Split-View Walkthrough" width="100%" />

<p>
  <a href="./docs/assets/phasor-subtopic-walkthrough.mp4"><strong>▶ Watch 1280p Full Sub-Topic Collaboration Walkthrough (MP4)</strong></a>
</p>

</div>

---

## 📦 Multi-Platform Downloads

### ⚡ One-Line Package Manager Install

```bash
# macOS (Apple Silicon & Intel · Official Homebrew Tap)
brew install --cask --no-quarantine emo-xiaoyu/tap/phasor
```

```powershell
# Windows 10 / 11 (WinGet · official manifest PR #521618 submitted)
winget install Phasor.Phasor
```

Download ready-to-run desktop installers (bundled with the standalone local background Daemon and **Desktop Floating Agent Hub**) and native **Android / iOS** companion apps from [**GitHub Releases**](https://github.com/emo-xiaoyu/Phasor/releases):

| Platform | Architecture / Client | Format | Download &amp; Store |
| :--- | :--- | :--- | :--- |
| **Windows** | `x64` | `.exe` (NSIS Installer) / `winget` | [Download for Windows](https://github.com/emo-xiaoyu/Phasor/releases/latest) · [**WinGet (`Phasor.Phasor`)**](https://github.com/microsoft/winget-pkgs/pull/521618) |
| **macOS** | `Apple Silicon (arm64)` / `Intel (x64)` | `.dmg` / `.zip` / Homebrew Cask | [Download for macOS](https://github.com/emo-xiaoyu/Phasor/releases/latest) · [**Homebrew Tap**](https://github.com/emo-xiaoyu/homebrew-tap) |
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

## ✨ Key Features & Screenshots

### 1. Multi-Agent Orchestration 2.0, Segmented Subagent Mission Console & AI Agent Arena

- **Four Orchestration Topologies & Segmented Subagent Console**: Run agents in **Parallel (`parallel`)**, **Sequential Pipeline (`pipeline`)**, **Staged Fan-Out/Fan-In DAG (`dag`)**, or **Bounded Critic Revision Loops (`loop`)** via manual `@claude @codex @omp` mentions or autonomous `phasor_delegate_agents` calls, with a redesigned **Segmented Mission Console** tracking live internal subagent steps.
- **AI Agent Arena (`ArenaModal`)**: Dispatch the same requirement to 2–3 engines concurrently in isolated Git Worktrees with automated test verification, compare unified diffs, test pass badges, wall-clock duration, and token cost side by side, and adopt the winning implementation into `main` while cleaning up remaining worktrees in one click.
- **Isolated Collaborative Sub-Topics & One-Click PR + Live CI Auto-Fix**: Spawn parallel code-editing workers in isolated Git Worktrees (`phasor/sub-*` branches), draft & open GitHub/GitLab Pull Requests directly from the workbench, monitor live CI checks, and automatically feed failing CI logs back to your active agent for fix-and-push recovery.

<div align="center">
  <img src="./docs/assets/screenshot-delegation-drawer.png" alt="Phasor Staged DAG Inline Delegation View" width="100%" />
</div>

---

### 2. Remote Control, Zero-Config HTTPS Tunnels & Native Android / iOS Apps

- **Phone-to-Desktop Live Control**: Monitor live desktop Agent streams, approve tool permissions & Browser Origin Guard prompts, trigger remote emergency stop, answer HITL clarification questions, follow up on inline delegations, manage collaborative sub-topics, review colored Git diffs, and dispatch new desktop tasks from your phone — while all Agents, Git worktrees, and local tools execute securely on your desktop workstation.
- **One-Click Remote Access & 6-Digit QR Pairing**: Hot-switch between **LAN Direct Access**, **Cloudflare Quick / Fixed-Domain HTTPS Tunnel** (zero-config `cloudflared` setup), and **Tailscale Serve HTTPS** with zero daemon restart, protected by 5-minute single-use QR pairing codes, per-device revocation, HttpOnly cookie sessions, and one-time WebSocket tickets (`/api/auth/ws-ticket`).
- **Native Companion Apps + Zero-Install PWA**: Native **Android** (Kotlin + Jetpack Compose · Material 3 Expressive) and **iOS** (SwiftUI · Liquid Glass) apps ([`apps/mobile/`](./apps/mobile/README.md)) featuring hardware Keystore/Keychain token encryption, Face ID / Fingerprint lock, QR scanner, and Home Screen Widgets — alongside a responsive conversation-first Mobile Web / PWA.

<div align="center">
  <img src="./docs/assets/screenshot-remote-mobile.png" alt="Phasor Remote Control, QR Pairing, HTTPS Tunnels and Native Mobile Companion" width="100%" />
</div>

---

### 3. Universal Inline Previews, Diffusion Latent Decode Loader & Browser Subagent HUD

- **Rich Interactive Rendering Across All Engines**: Regardless of the active agent (**Antigravity, Claude Code, Codex CLI, Qwen Code, Grok, WorkBuddy, CodeBuddy, OMP, OpenCode, Pi, DeepSeek Harness**, or custom ACP agents), chat streams natively render interactive `html-preview` / `html` / `jsx` / `mermaid` / `svg` / Three.js 3D cards, **Excel / Word / PowerPoint / PDF** previews, and generated images — unified with a **Diffusion Latent Matrix Decode Loader** and diagonal shutter reveal transition.
- **Live Browser Activity HUD & Reusable Recipes**: Built-in CDP browser workbench with live action HUD, Set-of-Mark (SoM) visual grounding, Origin Guard approvals, timeline drawer, and one-click recording of browser timelines into replayable `phasor_browser_recipes`.
- **Effortless Long-Session Navigation**: Global **`Ctrl+K` Command Palette & Cross-Session Full-Text Search**, floating **Turn Navigator**, one-click **Lossless Undo back to Composer**, and zero-reflow 5-in-1 right Inspector (`Files / Git / Process Tree / Browser / Terminal`) with 120fps `rAF` splitter dragging.

<div align="center">
  <img src="./docs/assets/screenshot-workbench-preview.png" alt="Universal Inline Interactive Preview and Turn Navigator" width="100%" />
</div>

---

### 4. Spatial Canvas: Multi-Engine Parallel Workspace

An infinite 2D canvas powered by `@xyflow/react` where you can arrange live sessions across **Antigravity, Claude Code, Codex CLI, Qwen Code, Grok, OMP, OpenCode, Pi CLI** side by side with real-time streaming outputs, inline previews, minimap navigation, layout presets, grouping, and daemon-backed canvas pipelines.

<div align="center">
  <img src="./docs/assets/screenshot-canvas-view.png" alt="Spatial Canvas Multi-Engine Parallel Workspace" width="100%" />
</div>

---

### 5. Kanban Board 2.0 & Safe Archive/Restore

- **Kanban Board 2.0**: Four-column board (`Todo / Running / Review / Done`) with crisp FLIP card reordering, drag-to-run & auto-review column triggers, surfaced approval/error cards, project/agent swimlanes, Heartbeat patrols, and visual DAG workflows with hard budget circuit breakers.
- **Safe Archiving & Event Tree Forking**: Delete tasks with a clear **Archive (recoverable)** vs **Delete Permanently** choice, backed by full per-task JSONL event trees (`id → parentId`) for auditability and forking from any turn.

<div align="center">
  <img src="./docs/assets/screenshot-board-view.png" alt="Kanban Board 2.0 Four-Column View" width="100%" />
</div>

---

### 6. Warm Alabaster UI, Porcelain Telemetry HUD, Theme Packs & Local Plugin Studio

- **Warm Alabaster, Porcelain Silk Motion & Telemetry Instrument HUD**: Unified `#F6F4EF` Warm Alabaster porcelain surface system paired with high-damping, zero-wobble spring physics (`150ms–260ms`), a warm **Tactile Porcelain Telemetry Instrument HUD** (3×3 optical LED matrix, `RUN`/`GATE` monospace badge, and live elapsed timer), zero-reflow spatial panel rails, and full exit lifecycles across every modal, drawer, and popover.
- **Zero-Code Theme Packs & Local Plugin Marketplace**: Switch between official porcelain theme packs (`Warm Alabaster`, `Studio Porcelain`, `Minimal Obsidian Porcelain`, `Liquid Glass`), or scaffold zero-PR local plugins & themes running inside an isolated worker host (bundled with Golden Batch engineering plugins: `arch-radar`, `dep-audit`, `pr-guard`, `api-studio`).

<div align="center">
  <img src="./docs/assets/screenshot-settings-hub-icons.png" alt="Custom Dispatch Icons and Theme Settings" width="100%" />
</div>

---

### 7. 14+ Engine Management, Isolated Account Pools & Usage Analytics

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
| **Qwen Code (`qwen`)** | Tier A · Native ACP | ACP | Standard ACP streaming, Agent Hub brand glyph/mascot, automatic Skills & MCP sync |
| **Grok (`grok`)** | Tier A · Native ACP | ACP | Native ACP streaming, dynamic models & reasoning effort, official quota reset cards, provider routing |
| **OMP (`omp`)** | Tier A · Native ACP | ACP | Native ACP streaming, built-in MCP & multimodal, low-latency orchestration |
| **CodeBuddy** | Tier A · Native ACP | ACP | Native ACP streaming, quota/credit tracking, built-in MCP & inline preview |
| **WorkBuddy** | Tier B · Native Stream | Native Stream | Bundled desktop engine integration, live credit refresh, MCP & Skills sync |
| **Kimi CLI** | Tier A · Native ACP | ACP | Native ACP integration, automatic Skills & MCP sync |
| **Gemini CLI** | Tier A · Native ACP | ACP | Standard ACP, dynamic models & slash command discovery |
| **OpenCode** | Tier A · Native ACP | ACP | Standard ACP, child-session step tracing, multi-vendor provider routing |
| **Pi CLI** | Tier B · Hybrid Bridge | Native Stream | Interactive OAuth login, live thinking stream, managed workbench extension (delegation, browser & computer control) |
| **DeepSeek Harness (`dsh`)** | Tier A · Managed ACP | ACP / Native | Phasor-managed runtime, 20-round tool loop, vision, web search, browser & computer control |
| **Custom ACP Agents** | Tier A · Custom ACP | Standard ACP | One-click presets (Goose, Augment, Cline, etc.) or custom ACP binaries with live handshake probing |
| **Phasor Simulator** | Tier C · Built-in | Built-in | Zero-cost offline simulator for workflow testing, approvals, Arena, and regression checks |

---

## 🧩 Built-in MCP & Skills Foundation

### Unified Built-in MCP Server: `phasor-workbench` (66 Tools)
Mounted automatically on every agent launch (zero mutation to native configs), with optional one-click sync to native CLI configs in **Settings → MCP Hub**:

- **Task & Board CRUD (10)**: `phasor_get_task_context`, `phasor_update_checklist`, `phasor_spawn_subtopic`, `phasor_advance_status`, `phasor_list_tasks`, `phasor_get_task`, `phasor_create_task`, `phasor_update_task_status`, `phasor_start_run`, `phasor_handover_task`
- **Multi-Agent Delegation & Workers (4)**: `phasor_get_orchestration_guide`, `phasor_delegate_agents`, `phasor_spawn_worker`, `phasor_list_workers`
- **Human-in-the-Loop Interactive Questions (1)**: `phasor_ask_user` (single/multi-select cards with recommended badges & custom input)
- **Unified Web Search & Fetch (2)**: `phasor_web_search`, `phasor_web_fetch` (Tavily / Brave / Exa / Serper / Bocha / SearXNG / Keenable / DuckDuckGo)
- **Built-in Browser Automation & Subagent (33)**: Autonomous `phasor_browser_subagent`, native CDP compact AX snapshots (viewport / full-page / subtree, piercing iframes & OOPIFs), Set-of-Mark screenshots & PDF export (`phasor_browser_pdf`), task-scoped background tabs (`phasor_browser_tabs`), single-frame batch execution (`phasor_browser_batch`), isolated VM script runner (`phasor_browser_run`), human-in-the-loop handoff (`phasor_browser_handoff`), network/console logs, device emulation, storage/downloads/clipboard/history/find/zoom, file upload/dialogs/in-page fetch, and timeline-recorded QA recipes (`phasor_browser_recipes`)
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
│    Client Layer: Electron Desktop (+ Agent Hub HUD) / WebUI / Mobile / Bot   │
│  (React 19 · Porcelain Silk UI · Chat / Board / Canvas / Arena · Inspector)  │
└────────────────────────────────────▲─────────────────────────────────────────┘
                                     │ HTTP + WebSocket (/ws & /ws/terminal)
┌────────────────────────────────────▼─────────────────────────────────────────┐
│               Control Plane: @phasor/daemon (Hono + EventBus)                │
│  Orchestration · Arena · PR/CI Loop · 66-Tool MCP · Plugin Host · Worktree   │
└────────────────────────────────────▲─────────────────────────────────────────┘
                                     │ Unified AdapterStreamEvent / AdapterDelta
┌────────────────────────────────────▼─────────────────────────────────────────┐
│             Unified ACP-First Adapter Layer: @phasor/adapters                │
│  [Tier A · Native/Custom ACP]  Antigravity / Qwen / Grok / OMP / CodeBuddy / │
│                                Kimi / Gemini / OpenCode / DSH / Custom ACP   │
│  [Tier B · Hybrid ACP Bridge]  Claude Code / Codex CLI / Pi CLI / WorkBuddy  │
│  [Tier C · Built-in]           Phasor Simulator                              │
└──────────────────────────────────────────────────────────────────────────────┘
```

| Directory | Responsibility |
| :--- | :--- |
| [`packages/protocol/`](./packages/protocol/) | Single source of truth for Zod domain schemas (`Task`, `Run`, `MiniHudSettings`, `ArenaSession`, `PluginManifest`) and REST/WS contracts |
| [`packages/core/`](./packages/core/) | Atomic local persistence (`storage.ts`), JSONL event trees (`event-tree.ts`), Git Worktree isolation & merge (`worktree.ts`), handover builder |
| [`packages/adapters/`](./packages/adapters/) | Unified ACP transport, CLI lifecycle & multi-account slots, quota probes, in-memory provider routing, and 13+ engine adapters |
| [`packages/plugin-sdk/`](./packages/plugin-sdk/) | Typed SDK for zero-PR local plugins, MCP tool extensions, Inspector views, and declarative porcelain theme packs |
| [`packages/client-sdk/`](./packages/client-sdk/) | Shared HTTP / WebSocket client SDK |
| [`apps/daemon/`](./apps/daemon/) | Standalone Node.js control plane (Hono REST + `ws`, 66-tool MCP server, Arena, PR/CI auto-fix, isolated plugin worker host, Bot controller) |
| [`apps/web/`](./apps/web/) | React 19 + Vite + Tailwind CSS v4 + Zustand unified workbench & Agent Hub UI (English / Simplified Chinese) |
| [`apps/desktop/`](./apps/desktop/) | Thin Electron 34 shell managing the detached background daemon, floating Agent Hub Mini HUD window, native CDP browser engine, and tray lifecycle |
| [`apps/mobile/`](./apps/mobile/README.md) | Native Android (Kotlin + Jetpack Compose M3) and iOS (SwiftUI Liquid Glass) companion apps |
| [`docs/ACP_STANDARD.md`](./docs/ACP_STANDARD.md) | Phasor Unified ACP Standard (v1.0) |
| [`docs/PROJECT_PLAN.md`](./docs/PROJECT_PLAN.md) | Product roadmap and milestone definitions |

---

## 🚀 Quick Start

### Prerequisites
- **Node.js** `>= 22.0.0`
- **pnpm** `>= 9.0.0`
- **Git** (for Worktree isolation, Agent Arena, branch merging, and diff review)

### 1. Clone & Build

```bash
git clone https://github.com/emo-xiaoyu/Phasor.git
cd Phasor
pnpm install
pnpm build
pnpm typecheck
```

### 2. Launch the Electron Desktop App (Auto-Spawns Detached Daemon & Agent Hub)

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
- **Workspace, Browser & Desktop Guardrails**: File reads/writes and local plugins enforce strict workspace sandbox boundaries; Browser automation includes Origin Guard domain approvals synced across desktop and mobile; desktop computer control is opt-in, protected by process denylists/allowlists, approval prompts, and a global `Ctrl+Shift+X` emergency stop hotkey.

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
