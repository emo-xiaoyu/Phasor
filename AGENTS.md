# Phasor Repository Guidelines

Contributor and agent guide for **Phasor** — a local-first, cross-platform multi-agent orchestration workbench built with TypeScript, React, Hono, and Electron.

See [docs/PROJECT_PLAN.md](docs/PROJECT_PLAN.md) for the product roadmap and milestone definitions, and [docs/ACP_STANDARD.md](docs/ACP_STANDARD.md) for the **Phasor Unified ACP Standard (v1.0)**.

## Project Structure & Module Boundaries

- `packages/protocol/` — Single source of truth for domain schemas (`Task`, `Run`, `EventNode`, `Artifact`, `QuotaProfile`, `AgentDetection`, `CustomAcpAgentConfig`, `AcpProbeResult`, `AcpToolKind`, `AcpProtocolMode`) and REST/WebSocket contracts validated with Zod. `AgentId` is a validated slug so custom ACP agents are first-class citizens alongside `BuiltinAgentId`.
- `packages/core/` — Local persistence (`storage.ts`), per-task JSONL process-tree log (`event-tree.ts`), isolated Git worktree provisioning & diff capture (`worktree.ts`), and structured cross-agent handover summary builder (`handover.ts`).
- `packages/adapters/` — Unified ACP-first multi-transport adapter architecture:
  - **Layer 1 — Reusable Transports (`src/transports/`)**:
    - `acp.ts` — Standard Agent Client Protocol (ACP) JSON-RPC 2.0 client over stdio (`runAcpSession` + live `initialize` handshake verifier `probeAcpAgent`).
    - `transport-jsonrpc.ts` — Bidirectional JSON-RPC over stdio (used by Codex `app-server` hybrid bridge).
    - `http-sse.ts` — Local HTTP + Server-Sent Events stream client.
    - `process-helper.ts` — Cross-platform binary resolution, PATH augmentation, line-stream spawning, and proxy env wiring.
  - **Layer 2 — Declarative ACP Registry, Lifecycle & Harness Plugins**:
    - `acp-registry.ts` — Canonical ACP tool taxonomy normalizer (`normalizeAcpToolKind`), declarative `createCustomAcpAdapter()` factory, runtime custom ACP registry (`syncCustomAcpAgents`), and curated ACP agent presets.
    - `lifecycle.ts` — One-click CLI installation, SemVer update checking, browser OAuth / device-code login drivers, isolated multi-account credential slots (`~/.phasor/accounts/<agentId>/<profileId>`), and managed `dsh` ACP runner provisioning (`~/.phasor/bin/dsh-runner.cjs`).
    - `discovery.ts` — Live CLI detection, per-profile auth inspection, and lightweight subscription quota probes (5h / weekly windows for Antigravity and Codex).
    - Built-in harnesses: `antigravity.ts`, `claude.ts`, `codex.ts`, `pi.ts`, `dsh.ts`, `gemini.ts`, `opencode.ts`, `simulator.ts`, registered alongside dynamic custom ACP adapters in `src/index.ts`.
- `apps/daemon/` — Standalone Node.js control plane (`Hono` + `ws`). Owns task orchestration, `@agent` delegation, handover execution, worktree scanning, custom ACP agent registration/probing, CLI install/login/update jobs, WebSocket event broadcasting, Windows subprocess console hiding (`hide-windows.ts`), lockfile (`~/.phasor/daemon.json`), and static hosting of `apps/web/dist`.
- `apps/web/` — Unified React 19 + Vite + Tailwind CSS v4 + Zustand workbench UI shared by both desktop and remote browsers (`Chat`, `Board`, `Canvas`, and the bottom-right 5-in-1 `InspectorPanel` for `Files` / `Git` / `Process Tree` / `Browser` / `Terminal`).
- `apps/desktop/` — Thin Electron shell. Auto-detects or spawns the detached background daemon via `ELECTRON_RUN_AS_NODE=1` (`daemon-manager.ts`), preserves background runs when the window closes, and enables `<webview>` for live local preview.

## Core Architectural Invariants

1. **Protocol-First Contracts**: Define or update all shared data models and WS/REST payloads in `packages/protocol/src/index.ts` first. Because workspace packages consume compiled `.d.ts` files from `@phasor/protocol`, always rebuild `@phasor/protocol` (or run `pnpm build`) before running `pnpm typecheck` after protocol edits.
2. **Unified ACP Execution Plane & Hybrid Bridge Policy** (see [docs/ACP_STANDARD.md](docs/ACP_STANDARD.md)):
   - Separate the **Execution Plane (Unified ACP)** from the **Lifecycle & Telemetry Plane** (lightweight subscription quota probes, CLI install/update, browser OAuth, and isolated account slots).
   - **Tier A — Native ACP Direct (`native_acp` / `custom_acp`)**: `antigravity` (`agy acp`), `gemini` (`gemini --acp`), `opencode` (`opencode acp`), `dsh` (`dsh --acp`), and all user-registered custom ACP agents connect directly through `src/transports/acp.ts`.
   - **Tier B — Hybrid ACP Bridge (`hybrid_bridge`)**: `claude`, `codex`, and `pi` support connecting via external ACP bridge binaries (`claude-code-acp` / `claude-agent-acp` / `codex-acp`) when selected and installed, and otherwise fall back seamlessly to Phasor's built-in drivers while normalizing every tool event with canonical `acpKind` (`normalizeAcpToolKind`), `toolCallId`, and `locations`.
   - **Tier C — Built-in Simulator (`builtin`)**: `simulator` for offline testing and workflow demos.
   - Declare accurate `acpProtocolMode` and `capabilities` (`supportsEffort`, `supportsMode`, `supportsResume`, `supportsFork`, `supportsApproval`, `supportsAcpFallback`, `supportedTransports`) on every adapter so the UI dynamically adapts controls without hardcoding agent-specific branches.
   - Normalize all output into `AdapterStreamEvent` / `AdapterDeltaEvent`. Never leak CLI-specific parsing logic into `apps/daemon` or `apps/web`.
3. **Daemon-Client Decoupling**: Business logic, child-process lifecycle, Git worktrees, and filesystem access belong strictly in `packages/core`, `packages/adapters`, and `apps/daemon`. Keep `apps/desktop` a thin native shell and never move agent execution into the Electron renderer or main UI thread.
4. **Unified Multi-View State**: `Chat`, `Process Tree`, `Board`, and `Canvas` are synchronized projections over the same `Task` / `Run` / `EventNode` / `Artifact` state. Do not fork parallel state models per view.
5. **UI Theme & Bilingual Localization**:
   - Maintain the light porcelain visual system (`#F5F6F8` canvas, crisp cards, optical laser animations powered by CSS/SVG GPU compositing). Avoid dark terminal log boxes in settings, install, or login flows; use clean progress bars and status summaries instead.
   - Simplified Chinese (`zh`) is the default UI language with full English (`en`) support. Every new user-facing string must be added to both `zh` and `en` in `apps/web/src/i18n.ts`; avoid hardcoded display text in components.
6. **Originality & Clean Comments (Strict Rule)**:
   - All code in this repository must be independently designed and written for Phasor. Never copy or plagiarize source code from external projects.
   - Never write comments, docstrings, commit messages, or documentation stating that code "references", "borrows from", or "is inspired by" any external project (e.g., no `// 参考 xxx 项目` or `// borrowed from ...`). Keep all comments strictly focused on Phasor's own logic and intent.

## New Agent Onboarding Checklist (Mandatory)

Whenever integrating a new built-in or first-class Agent into Phasor, complete **all 30 items** below across protocol, adapters, daemon, and UI before considering the integration done:

### A. Protocol, Transport & CLI Lifecycle
1. **Protocol Registration & Capability Matrix** (`packages/protocol/src/index.ts`, `packages/adapters/src/index.ts`):
   - Register the agent ID (if built-in) and declare accurate `acpProtocolMode` (`native_acp` / `hybrid_bridge` / `custom_acp`) and `capabilities` (`supportsEffort`, `supportsMode`, `supportsResume`, `supportsFork`, `supportsApproval`, `supportsAcpFallback`, `supportedTransports`) so UI controls adapt dynamically without agent-hardcoded branches.
2. **CLI Lifecycle Management** (`packages/adapters/src/lifecycle.ts`, `discovery.ts`, `process-helper.ts`):
   - Support cross-platform binary resolution (including Windows `.cmd`/`.ps1` and user custom paths), live CLI detection, one-click installation (with mirror fallback where applicable), SemVer update checking, and one-click upgrade in the Engines settings tab.
3. **Dynamic Models & Reasoning Effort Mapping**:
   - Dynamically discover unlocked models from the user's signed-in account or configured providers, define a safe default model fallback, and map per-model `supportedEfforts` (`low` / `medium` / `high` / `xhigh` / `max`) to the CLI's native flags or environment variables.
4. **Session Continuity, Pooling & Isolation**:
   - Capture and persist `sessionId` per `agentId` and `agentId@provider:<id>` slot; support resume (`--resume` / `session/load` with replay suppression), fork, auto-generated session titles (`onSessionTitle`), and automatic incremental context sync when switching between agents.

### B. Official Auth, Quota & Provider Distribution
5. **Official Authentication Flow** (`lifecycle.ts`, `runtime.ts`, `AgentAuthModal.tsx`, `AccountsPoolTab.tsx`):
   - Match the agent's official login contract (Browser OAuth, Device Code, Official API Key, or Hybrid OAuth + multi-vendor API key).
   - Support isolated multi-account credential slots (`~/.phasor/accounts/<agentId>/<profileId>`) when the CLI allows config-dir isolation; when credentials are OS-shared, implement explicit logout-before-reauth (`logout` RPC / sign-out) and deduplicate account cards.
6. **Quota, Token Plan & Balance Telemetry** (`discovery.ts`, `balance-probe.ts`, `TokenPlanUsageStrip.tsx`):
   - Probe live subscription windows (5h / weekly / monthly) or pay-as-you-go balances with accurate units (credits / requests / currency), plan tiers, and reset timers; wire into the status bar pills and Accounts/Providers cards.
7. **Unified Provider Distribution Compatibility** (`provider-helper.ts`, `ProvidersHubTab.tsx`):
   - Declare whether the agent accepts distributed third-party providers and which protocols it supports (`anthropic`, `openai`, `openai-responses`); route Base URLs and inject API keys in-memory only without mutating the user's native CLI config files.
8. **Rate-Limit Detection & Auto-Fallback**:
   - Detect engine-specific 429 / quota-exhausted / rate-limit errors (`isRateLimitText`) and emit `rate_limited` events so the account pool's auto-switch-on-exhausted and fallback routing work automatically.

### C. Slash Commands, Streaming UX, Inline Preview & Subagent Observability
9. **Native Slash Commands & Compaction** (`packages/protocol/src/index.ts`, `runtime.ts`, `MentionPopover.tsx`):
   - Register the agent's real official slash commands as `execution: 'native', source: 'native'` so they pass through verbatim from index 0 (`isNativeSlashCommand: true`) without prompt rewriting.
   - Prefer the agent's native context compaction (`/compact` / `/compress` / CLI subcommand) when an active session exists, falling back cleanly to a Phasor checkpoint otherwise.
   - Capture dynamic CLI commands (`onCommandsUpdate` from ACP `available_commands_update` or init events) and scan any native custom command directories alongside local Skills.
10. **Plaintext Reasoning / Thinking Stream**:
    - Stream thinking/reasoning tokens separately via `emitDelta({ channel: 'thought' })` (never mixed into the final answer) with duration tracking and auto-collapse on turn completion.
11. **Live Subagent Internal-Step Observability** (`subagent-trace.ts`, `subagent-tracker.ts`, `ExecutionTraceView.tsx`, `LiveSubagentDeck.tsx`):
    - Expose internal subagent steps (thoughts, file reads/edits, commands, reports) via `meta.parentToolUseId` inline streams, ACP `_meta` child-session updates (e.g. `opencode/child-session-updates`), or local subagent transcript/rollout JSONL parsing.
    - Always populate `meta.subagentRole` and `meta.stepType: 'subagent'` with valid non-truncated JSON payloads, filter `parentToolUseId` child nodes from the top-level chat stream, and drive the bottom `LiveSubagentDeck` overview card with live step counts and completion previews.
12. **Canonical Tool Normalization, File Line-Jump & Inline File Diff** (`acp-registry.ts`, `ExecutionTraceView.tsx`, `WorkspaceFilesPane.tsx`):
    - Normalize every tool call with `acpKind`, `toolCallId`, and `locations` (file path + line numbers), and emit structured edit before/after payloads or patches so chat `+N -M` modified-file lists, `#L` line-jump highlighting, and inline red/green diffs inside the `Files` panel work automatically.
13. **Execution Modes & Interactive Approval Gate**:
    - Map `plan`, `accept-edits`, and `full-auto` modes to native CLI permissions; wire `ctx.requestApproval` for interactive permission cards and "Always Allow" rules outside `full-auto`.
14. **Human-in-the-Loop Interactive Questions (HITL)** (`hitl-questions.ts`, `AskUserQuestionCard.tsx`, `mcp-server.ts`):
    - Support complex-task human-in-the-loop clarification: map both the agent's native user-question tool (e.g. `AskUserQuestion` / `ask_user` / `request_user_input`) AND Phasor's unified `phasor_ask_user` MCP tool to interactive single-select / multi-select cards with recommended badges and custom "Other" input.
    - Pause cleanly while waiting for the user's answer (emitting structured `question` / `question_answered` events without failing or timing out the turn) and resume execution seamlessly with the user's selections.
15. **Inline Interactive Preview & Rich Media Rendering** (`runtime.ts`, `MarkdownView.tsx`, `RichMediaBlocks.tsx`, `previewUtils.ts`):
    - Ensure the agent receives the synced `phasor-workbench` Skill and runtime `[Phasor Inline Preview]` capability hint so visual/demo/comparison turns output a self-contained fenced ```` ```html-preview ```` (or complete ```` ```html ````), ```` ```mermaid ````, ```` ```svg ````, or local media Markdown directly in chat instead of returning external cloud links or asking the user to open local `.html`/`.gif` files manually.
16. **Context Window, Token Usage & Cost Analytics** (`analytics.ts`):
    - Report `ctx.onUsage({ inputTokens, outputTokens, contextUsedTokens, contextWindowSize })` so the composer `ContextUsageRing`, `/context`, `/status`, and Usage/Cost Analytics stay accurate.
17. **Brand Identity & Bilingual Localization** (`AgentBrandIcon.tsx`, `MentionPopover.tsx`, `i18n.ts`):
    - Add the official brand SVG icon from `@lobehub/icons-static-svg`, mention badge colors, and full `zh` + `en` strings in `apps/web/src/i18n.ts`.

### D. Multi-Agent Collaboration, Built-in MCP/Skills & Execution Safety
18. **Inline Session Delegation (Orb Card + Right Drawer) & Collaborative Sub-Topics (`+ 新建子主题` / Split-Screen)** (`runtime.ts`, `DelegationRunCard.tsx`, `ChatView.tsx`):
    - Support **inline session delegation** via both manual `@<handle>` (parallel & pipeline) and MCP `phasor_delegate_agents`, rendering live **orb cards + right detail drawer** (full thinking/tool stream, direct interactive follow-up inside the drawer, full-auto delegated execution with last-used model, and automatic parent coordinator synthesis).
    - Support **collaborative sub-topics** (`+ 新建子主题` / `phasor_spawn_worker` / `phasor_spawn_subtopic`) with shared-parent or isolated Git Worktree (`phasor/sub-*` branch prefix), split-screen multi-agent view, auto-report/wake back to parent, and merge-to-main workflow.
19. **Unified Built-in MCP (`phasor-workbench`) & Built-in Skills Mounting** (`runtime.ts`, `mcp-server.ts`, `builtin-skills.ts`):
    - Mount `ctx.mcpServers` (`phasor-workbench`, backed by `~/.phasor/bin/phasor-mcp.cjs` → `/api/mcp/rpc`, exposing all 47 unified tools across 7 domains: Task/Board CRUD, Multi-Agent Delegation & Workers, `phasor_ask_user` HITL, Live `phasor_web_search`/`phasor_web_fetch`, Built-in Browser Control, Desktop Computer Control, and Artifacts/Skills/Agents discovery) on every launch.
    - Verify the agent works seamlessly with all 4 Phasor built-in Skills:
      - `phasor-workbench` (auto-synced on startup: task context/checklist/board + inline `html-preview` interactive UI cards)
      - `phasor-orchestration` (multi-agent inline delegation & collaborative sub-topic orchestration)
      - `phasor-browser` (built-in preview browser automation)
      - `phasor-computer` (Windows UI Automation desktop control, opt-in with safety guardrails)
20. **Multimodal Attachments, Live Steering & Clean Process-Tree Termination**:
    - Pass uploaded image/file attachments cleanly; support mid-turn `steer` / `queue` / `replace`; and ensure `AbortSignal` / Stop reliably terminates the full child process tree (Windows `taskkill /T /F`) with zero orphan processes.
21. **Automated Tests & Smoke Verification**:
    - Add unit tests covering detection/auth/balance, slash command catalog & native passthrough, normalized tool/diff events, HITL questions, and subagent trace extraction; verify `pnpm build`, `pnpm typecheck`, and `pnpm test` pass with zero errors.

### E. Ecosystem Sync, Bot/Workflow Integration & Runtime Resilience
22. **Native Skills Directory & Local MCP Config Sync** (`builtin-skills.ts`, `orchestration.ts`, `skills.ts`, `mcp.ts`):
    - Register the agent's native Skills root (e.g. `~/.claude/skills`, `~/.codex/skills`, `~/.codebuddy/skills`, `~/.kimi/skills`, `~/.pi/agent/skills`, `~/.config/opencode/skills`) in `TARGET_DIR_SPECS` (and `orchestration.ts`) so automatic `phasor-workbench` sync and one-click built-in skill installation (`phasor-orchestration` / `phasor-browser` / `phasor-computer`) reach it, and wire its native MCP config path into local MCP discovery/sync.
23. **Personal Assistant (Bot) Engine & Skill Isolation** (`bot.ts`):
    - Verify the agent works as a Bot / Bot-Group backend engine, honors `isolateSkills` when running in isolated Bot workspaces, and supports patrol/scheduled triggers cleanly.
24. **Proxy, Windows Console Hiding, UTF-8/Space Paths & Remote Targets** (`process-helper.ts`, `remote-bridge.ts`):
    - Inherit Phasor proxy settings (`HTTP_PROXY` / `HTTPS_PROXY` / `NO_PROXY`) via `buildSubprocessEnv`, always set `windowsHide: true` on Windows, handle spaces and CJK characters in paths, and remain compatible with WSL/SSH remote runtimes.
25. **Structured Error Classification & Recovery UX**:
    - Translate engine-specific failures beyond 429 — specifically **auth expired / unauthenticated**, **model unavailable / unauthorized**, and **context window overflow** — into actionable localized messages with clear recovery paths (re-login modal, default model fallback, or `/compact`).
26. **Board Automation, DAG Workflow Engine & Heartbeat Compatibility** (`workflow-engine.ts`, `heartbeat.ts`):
    - Ensure the agent can be assigned to automated Kanban column triggers (e.g. auto-review on `review`), DAG workflow steps (respecting `maxRuns` budget breakers), and recurring Heartbeat jobs.
27. **Status Bar, Notifications/Danmaku, Voice & Mobile/Remote Parity** (`NotificationsDanmakuTab.tsx`, `StatusBar`, `apps/mobile`):
    - Confirm the agent can be toggled in Status Bar quota settings and renders its proper brand icon and localized display name across desktop notifications, danmaku/voice announcements, and mobile/remote web clients.
28. **Non-Interactive / Headless Safety**:
    - Explicitly disable interactive workspace-trust, ToS/telemetry onboarding, and self-update confirmation prompts on headless launches, and enforce bounded initialization/handshake timeouts so background runs never hang on TTY prompts.
29. **Environment Hygiene & Worktree `cwd` Isolation**:
    - Clear conflicting host/provider environment variables (`OPENAI_BASE_URL`, `ANTHROPIC_BASE_URL`, `*_API_KEY`, etc.) when launching official OAuth accounts so stale shell or third-party provider vars never hijack auth; strictly lock subprocess `cwd` to `task.worktreePath`.
30. **Project Instruction File Alignment**:
    - Document and align the agent's native repository instruction file (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, etc.) with its `/init` slash command and Phasor workspace guidance.

## Build, Typecheck, and Development Commands

- `pnpm install` — Install workspace dependencies (use `$env:ELECTRON_MIRROR = "https://npmmirror.com/mirrors/electron/"` in China if needed).
- `pnpm build` — Build all packages and apps in dependency order (`protocol` → `core` → `adapters` → `daemon` → `web` → `desktop`).
- `pnpm typecheck` — Run TypeScript `--noEmit` across all workspace packages.
- `pnpm dev:desktop` — Build and launch the Electron desktop app (auto-spawns the detached local daemon).
- `pnpm start:daemon` — Run the headless daemon + WebUI (set `PHASOR_HOST=0.0.0.0` for LAN / mobile browser access).
- `pnpm dev:daemon` / `pnpm dev:web` — Run daemon watch mode and Vite dev server separately during frontend iteration.

## Branching, Verification & Commit Discipline

- **Branch-First Workflow (Strict Rule)**:
  - For every change, always create a new dedicated branch from `main` before editing. Do not develop directly on `main`.
  - Standard branch naming prefixes:
    - `feat/<topic>` — New features or capabilities
    - `fix/<topic>` — Regular bug fixes
    - `hotfix/<topic>` — Urgent production/release fixes
    - `refactor/<topic>` — Code restructuring without changing external behavior
    - `perf/<topic>` — Performance optimizations (rendering, memory, startup, bundle size)
    - `docs/<topic>` — Documentation updates (`PROJECT_PLAN.md`, `README.md`, `AGENTS.md`, guides)
    - `test/<topic>` — Unit, integration, or E2E test additions/updates
    - `ci/<topic>` — CI/CD workflows, build scripts, packaging configs
    - `chore/<topic>` — Dependency updates, tooling, maintenance tasks
    - `style/<topic>` — Formatting, lint cleanup, or minor UI styling tweaks with no logic change
    - `release/<version>` — Release preparation, version bumps, and installer packaging
    - `spike/<topic>` — Exploratory prototypes or technical research (may remain unmerged)
  - After verification passes, commit with Conventional Commits, merge the branch into `main`, and push updates to `origin`.
  - **Preserve Merged Branches**: Never delete local or remote branches after merging into `main` (keep all historical branches intact for traceability unless the user explicitly requests deleting a specific branch).
- Before finishing any change, run `pnpm build`, `pnpm typecheck`, and `pnpm test` and ensure zero errors across all workspace packages.
- For adapter changes, verify local CLI detection (`node -e "import('./packages/adapters/dist/index.js').then(m => console.table(m.detectAgents()))"`) and smoke-test with `Phasor Simulator` or the target CLI.
- Use Conventional Commits (`feat:`, `fix:`, `refactor:`, `docs:`, `chore:`) with a concise scope, e.g. `feat(adapters): add approval gate callback to acp transport`. Do not commit `dist/`, `node_modules/`, or `.phasor-data/`.

## Security & Credential Boundaries

- Phasor does not collect, upload, or log API keys, tokens, or account credentials.
- Multi-account `QuotaProfile.envOverrides` remain local and are injected in-memory only when spawning the targeted child process; never echo `envOverrides` values to logs, JSONL event trees, or WebSocket broadcasts.
- File-reading endpoints (such as deliverable previews) must strictly validate resolved paths stay inside the task's `worktreePath` to prevent path traversal.
