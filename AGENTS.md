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
    - Built-in harnesses: `antigravity.ts`, `claude.ts`, `codex.ts`, `pi.ts`, `dsh.ts`, `gemini.ts`, `opencode.ts`, `codebuddy.ts`, `omp.ts`, `simulator.ts`, registered alongside dynamic custom ACP adapters (e.g. Kimi ACP) in `src/index.ts`.
- `apps/daemon/` — Standalone Node.js control plane (`Hono` + `ws`). Owns task orchestration, `@agent` delegation, handover execution, worktree scanning, custom ACP agent registration/probing, CLI install/login/update jobs, WebSocket event broadcasting, Windows subprocess console hiding (`hide-windows.ts`), lockfile (`~/.phasor/daemon.json`), and static hosting of `apps/web/dist`.
- `apps/web/` — Unified React 19 + Vite + Tailwind CSS v4 + Zustand workbench UI shared by both desktop and remote browsers (`Chat`, `Board`, `Canvas`, and the bottom-right 5-in-1 `InspectorPanel` for `Files` / `Git` / `Process Tree` / `Browser` / `Terminal`).
- `apps/desktop/` — Thin Electron shell. Auto-detects or spawns the detached background daemon via `ELECTRON_RUN_AS_NODE=1` (`daemon-manager.ts`), preserves background runs when the window closes, and enables `<webview>` for live local preview.

## Core Architectural Invariants

1. **Protocol-First Contracts**: Define or update all shared data models and WS/REST payloads in `packages/protocol/src/index.ts` first. Because workspace packages consume compiled `.d.ts` files from `@phasor/protocol`, always rebuild `@phasor/protocol` (or run `pnpm build`) before running `pnpm typecheck` after protocol edits.
2. **Unified ACP Execution Plane & Hybrid Bridge Policy** (see [docs/ACP_STANDARD.md](docs/ACP_STANDARD.md)):
   - Separate the **Execution Plane (Unified ACP)** from the **Lifecycle & Telemetry Plane** (lightweight subscription quota probes, CLI install/update, browser OAuth, and isolated account slots).
   - **Tier A — Native ACP Direct (`native_acp` / `custom_acp`)**: `antigravity` (`agy acp`), `gemini` (`gemini --acp`), `opencode` (`opencode acp`), `codebuddy` (`codebuddy --acp`), `omp` (`omp --acp`), `dsh` (`dsh --acp`), and all user-registered custom ACP agents connect directly through `src/transports/acp.ts`.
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
      - `phasor-browser` (built-in preview browser automation; preferred for local previews and user-visible web interaction, while allowing CLI-native browsers for background scraping, external authenticated sites, or deep DevTools debugging)
      - `phasor-computer` (Windows UI Automation / macOS Accessibility desktop control, opt-in with safety guardrails; ALWAYS preferred over any CLI-native desktop-control tool when `PHASOR_TASK_ID` is set so approval gates, trace icons, and global `Ctrl+Shift+X` emergency stop apply; never preferred for web pages)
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

## Historical Integration Pitfalls & Mandatory Regression Guardrails

The rules below distill recurring real-world bugs encountered and fixed across Phasor's historical agent integrations (`antigravity`, `claude`, `codex`, `pi`, `dsh`, `gemini`, `opencode`, `codebuddy`, `omp`, `kimi`). Every new agent onboarding MUST verify against all 7 guardrail groups below before sign-off:

### 1. Built-in MCP Mounting & Environment Forwarding (`phasor-workbench`)
- **Preserve exact MCP server keys on CLI override (never normalize `-` to `_`)**: When injecting `phasor-workbench` via CLI flags (e.g. Codex TOML `-c mcp_servers.phasor-workbench.*`), keep the exact hyphenated key so it cleanly overrides any static `[mcp_servers.phasor-workbench]` entry in the user's native config (`~/.codex/config.toml`). Renaming it to `phasor_workbench` leaves the static config active as a duplicate server missing live `PHASOR_TASK_ID`, `PHASOR_DAEMON_URL`, `PHASOR_PARENT_TASK_ID`, and `PHASOR_WORKER_DEPTH`.
- **Forward grouped/namespaced MCP tool schemas across API bridges**: Local provider bridges (such as `openai-responses-bridge.ts`) must recognize and flatten/deduplicate newer CLI tool formats (e.g. OpenAI Responses `type: "namespace"` grouped MCP tools) when forwarding to third-party endpoints that do not natively accept `namespace` tool blocks, and route tool calls/results back cleanly.
- **Provide a managed workbench extension for CLIs without native stdio MCP**: When a CLI does not consume `--mcp-config` or ACP `mcpServers` natively (e.g. Pi CLI), provision a managed runtime extension (`~/.phasor/pi-extensions/phasor-workbench.mjs`) calling `/api/mcp/rpc` with `X-Phasor-Task-Id`. For CLIs that do support stdio/ACP MCP (`claude`, `codex`, `codebuddy`, `opencode`, `omp`, `dsh`, `antigravity`, `gemini`), wire BOTH one-click native MCP config sync (`extensions.ts` / `DiscoveredMcpServerSchema`) AND per-launch dynamic injection (`--mcp-config`, `-c mcp_servers.*`, or ACP `mcpServers`), and verify the launched process actually sees all 47 `phasor-workbench` tools with live `PHASOR_TASK_ID`.
- **Bypass HTTP proxies for local daemon & bridge traffic**: Always ensure `127.0.0.1` and `localhost` are appended to `NO_PROXY` in subprocess environments so MCP RPC calls (`$PHASOR_DAEMON_URL`) and local provider bridges never fail with proxy errors.
- **Register across all protocol & ecosystem registries**: When adding a built-in agent, register its ID in `BuiltinAgentIdSchema`, `SkillSourceSchema`, `DiscoveredMcpServerSchema`, native slash command catalogs, and Bot engine routing so no schema validation silently drops its skills, MCP entries, or commands.

### 2. Built-in Skills Sync, Prompt Priority & Output-Token Safety
- **Register every agent's native Skills root in BOTH sync registries**: Add the agent's native skills directory to both `TARGET_DIR_SPECS` in `apps/daemon/src/services/builtin-skills.ts` and `SKILL_TARGET_SPECS` in `apps/daemon/src/services/orchestration.ts` so startup auto-sync (`phasor-workbench`) and one-click installs (`phasor-orchestration`, `phasor-browser`, `phasor-computer`) always reach it.
- **Keep live guidance daemon-served with `PHASOR_TASK_ID` priority**: Static skill stubs should stay compact and direct agents to fetch live version-matched rules from `phasor_get_orchestration_guide` (with an explicit `PHASOR_TASK_ID` priority rule so skills belonging to other host environments do not override Phasor orchestration).
- **Preserve native slash commands at index 0 & honor `isolateSkills`**: Never prepend runtime hints (`[Phasor Inline Preview]`, `[Phasor Worker Sub-Topic]`, or context-sync preambles) when `isNativeSlashCommand` is true, or the CLI will fail to recognize `/compact`, `/boost`, etc.; and honor `isolateSkills` when launching isolated Bot workspaces so Bots do not accidentally inherit global developer skills.
- **Guard against thinking-truncated empty replies & low output caps**: Some models/CLIs exhaust low default `max_output_tokens` inside reasoning/thinking before emitting final text or inline ```` ```html-preview ```` blocks. Raise model/CLI output limits where needed (e.g. OpenCode / GLM-5 / DSH), keep `[Phasor Inline Preview]` reasoning concise, and surface a clear fallback rather than a silent empty reply if thinking consumes the entire budget.

### 3. Inline Delegation (`phasor_delegate_agents`) & Collaborative Sub-Topics (`phasor_spawn_worker` / `phasor_spawn_subtopic`)
- **Enforce strict routing & single-call topology**:
  - `phasor_delegate_agents` is the mandatory default for all natural-language and `@agent` delegations (`parallel`, `pipeline`, `dag` with `dependsOn`, and `loop` with `maxRounds`). Explicit user topology directives always win over autonomous heuristics.
  - Serial multi-agent requests MUST pass all ordered agents in ONE `mode: "pipeline"` call — never split into N separate single-agent calls across N wake-up turns.
  - `phasor_spawn_worker` / `phasor_spawn_subtopic` are reserved strictly for explicit sub-topic requests (`创建子主题` / `开子主题` / `分屏子主题`).
- **Resolve target-agent defaults on delegation (never inherit master model)**: Delegated runs must always resolve the target agent's own saved profile/model (`resolveAgentSelectionDefaults` / fallback model guard) and force `executionMode: 'full-auto'` — never pass the coordinator's model ID to a different agent or leave delegated workers stuck on approval prompts. Keep collapsible `delegation_result` cards focused on the final conclusion while full traces stay in the detail drawer.
- **Unify `phasor_spawn_subtopic` with `phasor_spawn_worker`**: Whenever an agent invokes `phasor_spawn_subtopic` with an `initialPrompt` / `prompt`, route it through `/api/tasks/:id/workers` (`spawnWorkerSubTopic`) rather than bare `/subtopics` so it emits `workerStarted` cards, auto-reports back to parent, and wakes parent synthesis identically to `phasor_spawn_worker`.
- **Forbid coordinator polling/sleeping after dispatch**: Both `phasor_delegate_agents` and `phasor_spawn_worker` / `phasor_spawn_subtopic` schemas, guides, and tool return JSON (`note`) must explicitly instruct coordinators to end their turn immediately after dispatch without calling `phasor_list_workers` or sleeping in shell commands (preventing double summaries and wasted 30–60s turns).
- **Enforce Dispatched Worker Role Boundaries**:
  - Inject `[Phasor Worker Sub-Topic]` runtime guidance into dispatched worker sub-topic runs (`task.parentTaskId && task.subTopicKind === 'delegate'`).
  - Suppress coordinator-style `"ALWAYS call phasor_delegate_agents"` prompt guidelines in runtime extensions (e.g. Pi's `phasor-workbench.mjs`) whenever `PHASOR_PARENT_TASK_ID` is set.
  - Instruct coordinators to write self-contained per-worker prompts (do not tell Worker A to message/delegate to sibling Worker B directly).
- **Race-safe Worker Completion & Parent Synthesis Wake-Up**:
  - Never trigger `notifyParentOnWorkerFinished` on a nested delegated child run (`isDelegatedChildRun`), nor while the worker still has active runs, active `delegationBatches`, or an async scheduled delegation follow-up (`onDelegationRunFinished` returning `scheduledFollowUp: true`).
  - Always invoke `tryWakeParentAfterWorkers` for BOTH `task.id` and `task.parentTaskId` on both success and error/cancel exit paths so `pendingWorkerSynthesisParents` can never be stranded.
  - Keep `[All Delegated Workers Completed]` synthesis prompts concise and uniform: only mention merging isolated worktree branches when at least one worker actually used `worktreeMode: 'isolated'`, and forbid redundant `phasor_list_workers` re-polling.

### 4. Execution Trace Normalization & Native Subagent Deck Separation
- **Strictly separate Phasor orchestration from native internal subagents**: `extractSubagentWorkers` (`apps/web/src/lib/subagent-tracker.ts`) MUST explicitly exclude `phasor_spawn_worker`, `phasor_spawn_subtopic`, `phasor_delegate_agents`, `subagent_supervisor`, and `manage_subagents` so Phasor's own orchestration never renders duplicate fake `LiveSubagentDeck` ("子智能体协作已完成") boxes. Internal subagent child events MUST carry `meta.parentToolUseId` (filtered out of top-level chat) and use valid non-truncated JSON serialization (never raw `.slice()` mid-JSON).
- **Narrow adapter `stepType: 'subagent'` classification**: Never use broad regexes like `/subagent/i` (which falsely match read-only polling tools like `subagent_supervisor`); match only genuine subagent-launch tools (`invoke_subagent`, `subagent`, `spawn_subagent`, `launch_subagent`, `run_subagent`).
- **Unwrap ALL CLI-specific MCP wrapper formats (1-to-N expansion & streaming dedup)** in `apps/web/src/components/ExecutionTraceView.tsx`:
  - **Deferred MCP wrappers** (e.g. CodeBuddy `DeferExecuteTool`): unwrap `params.toolName` + `params.params`, AND deduplicate streaming `tool_call` events sharing the same `toolCallId` so an initial empty `{}` call followed by populated arguments updates in place instead of rendering a ghost command step.
  - **Batched `execute` tool results** (e.g. OpenCode `output.metadata.toolCalls`): expand ALL matching `phasor_delegate_agents` / `phasor_spawn_worker` / `phasor_spawn_subtopic` entries (`extractAllResultWrappedPhasorDelegations`), never stopping at the first match.
  - **Shell-wrapped MCP CLI invocations** (e.g. OMP `bash` calling `mcp__phasor_workbench_phasor_spawn_worker`): parse ALL invocations in one shell command (`extractAllShellWrappedPhasorDelegations`), supporting both JSON payloads (`-j '{...}'`) AND multi-line `--flag "value"` CLI flags while skipping `--help` / `-h` probes.
  - **Direct MCP & HTTP fallbacks**: emit complete tool arguments on `mcpToolCall` / `call_mcp_tool` (handling both `toolName` and `ToolName` casing), and preserve daemon `/api/mcp/rpc` delegation trace fallback if an adapter omits native tool events.

### 5. Execution Modes, Transports, Windows Shims & Session/Context Accuracy
- **Default to `full-auto` (YOLO / Turbo)**: Ensure every new adapter maps `full-auto` to the CLI's real non-interactive permission/sandbox bypass flags on Windows, macOS, and Linux so automated runs and delegated workers never stall in approval loops.
- **Windows `.cmd` / Bun shim unwrapping & cross-platform paths**: Unwrap npm/Bun `.cmd` shims in `process-helper.ts` before spawning stdio JSON-RPC/ACP processes so Windows does not mangle quoted arguments or break stdin pipes; always handle both `/` and `\` when extracting repo basenames or normalizing worktree paths for Linux/macOS CI parity.
- **ACP `session/set_mode`, `session/load`, dynamic `configId` & multimodal blocks**: Only send `session/set_mode` when `ctx.executionMode` is explicitly specified (wrapped in a short timeout so minimal ACP servers never hang on unsupported methods), suppress historical `session/load` replay updates prior to `session/prompt`, support dynamic effort `configId`s (e.g. `thought_level` vs `reasoning_effort`), and pass uploaded attachments as native ACP `image` content blocks (or adapter-specific multimodal payloads) with generous agentic round limits (`maxRounds` in managed runners like DSH).
- **Per-agent session slot isolation, `/clear` reset & accurate context windows**: Store `sessionId` per `agentId` and `agentId@provider:<id>` (never reuse official OAuth session IDs across providers/agents), trigger incremental context sync when switching agents mid-task, clear both `sessionId` and context stats on `/clear`, and register large-context models (e.g. 1M context for GLM-5.4) so stale `128k`/`200k` fallbacks never under-report capacity.

### 6. Auth, Account Pools, Background Probing & Provider Compatibility
- **Never contend with OS-shared desktop logins in background timers**: CLIs backed by a single OS-shared login session (such as `agy`) MUST NOT be probed by startup or background refresh timers (`allowAntigravityCliProbe: false`); only run CLI probes on explicit user action, and implement explicit logout-before-reauth so adding/switching accounts does not silently reuse the old OS session.
- **Regional endpoints, multi-vendor OAuth & quota scale normalization**: Pin domestic regional endpoints with explicit proxy bypass where required (e.g. CodeBuddy CN `www.codebuddy.cn/v2`), auto-close auth modals upon successful binding, immediately refresh live quota telemetry, and verify percentage scales (`0..1` vs `0..100`, e.g. Z.ai `1%` scaling).
- **Provider URL hygiene, schema defaults & transient retry recovery**: Never double-append `/v1` onto versioned provider endpoints (e.g. `/v4/chat/completions`), supply required provider model schema fields (such as default `cost` entries for Pi provider models), route across `anthropic` / `openai` / `openai-responses` cleanly, clear stale transient retry error flags once subsequent tool/message events succeed, list native accounts/models ahead of third-party providers in pickers, and keep quota auto-switch off by default unless opted in.
- **UI modal state isolation**: Modals/forms (`CreateTaskModal`, etc.) must initialize defaults strictly once on open rather than re-running effects on background `tasks`/`agents` WebSocket updates so live background runs never reset user selections.

### 7. Mandatory Live E2E Gate for Every New Agent
Before marking a new agent integration complete (in addition to `pnpm build`, `pnpm typecheck`, and `pnpm test`), run a live smoke verification against an **isolated temporary daemon** (ephemeral port + temporary `dataDir`, never mutating `~/.phasor/state.json`) covering:
1. **Inline delegation (parallel + serial pipeline)**: confirm single-call `phasor_delegate_agents`, clean `委派智能体` trace with target icons/prompts, collapsible `delegation_result` cards, and `主控汇总`.
2. **Collaborative sub-topics**: send `"开启子主题 agy和pi打个招呼"` and verify `subs = 2`, `traceSpawns = 2`, `fakeSubagentDeck = 0`, `polls = 0`, sub-topics produce `0` spurious nested delegations/subagents, and parent `主控汇总` completes cleanly.
3. **Multimodal, streaming & stop**: verify thinking stream separation, file attachments, and clean process-tree abort (`taskkill /T /F` on Windows) with zero orphaned child processes.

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

## Release & Multi-Platform Publishing Workflow (Explicit Trigger Only)

- **Never Auto-Release on Commit/Push**: Regular commits or pushes to `main` MUST NOT create a tag or publish a GitHub Release. Only execute the release workflow below when the user **explicitly asks to cut a release** (e.g. "发版" / "发布新版本" / "发一个 release").
- **Step-by-Step Standard Release Procedure**:
  1. **Collect Changes Since Previous Tag & Author Bilingual Release Notes**:
     - Identify the previous release tag (`git describe --tags --abbrev=0`).
     - Inspect all commits since that tag (`git log <prevTag>..HEAD --oneline`) and update `docs/RELEASE_NOTES.md` in **both English and Simplified Chinese**, grouped into **新增 (Added)**, **修复 (Fixed)**, and **改动与优化 (Changed)**, plus the 5-platform download table (**Windows / macOS arm64 & x64 / Linux AppImage & deb / Android APK / iOS IPA**).
     - Keep the mandatory SignPath Foundation attribution notice in `docs/RELEASE_NOTES.md` / GitHub Release body:
       `Free code signing provided by SignPath.io, certificate by SignPath Foundation.`
     - Strictly follow Rule #6 (Originality & Clean Comments): keep release notes focused exclusively on Phasor's own features and fixes.
  2. **Bump Version Uniformly Across ALL 5 Platforms (Mandatory Checklist)**:
     - Create a `release/vX.Y.Z` branch from `main`.
     - Update `"version"` to `X.Y.Z` in all 10 workspace manifests: root `package.json`, `apps/*/package.json`, and `packages/*/package.json`.
     - Update fallback version strings in `apps/web/src/components/FeedbackModal.tsx` and `packages/adapters/src/discovery.ts`.
     - **Android (`apps/mobile/android/app/build.gradle.kts`)**:
       - Update `versionName = "X.Y.Z"`.
       - **Strictly increment `versionCode` by +1** (e.g. `4 -> 5`) on EVERY release — Android rejects in-place upgrades if `versionCode` does not strictly increase.
     - **iOS (`apps/mobile/ios/project.yml` & `docs/altstore-source.json`)**:
       - Update `MARKETING_VERSION: "X.Y.Z"` and strictly increment `CURRENT_PROJECT_VERSION` by +1.
       - Run `node scripts/update-altstore-source.mjs --version X.Y.Z --build <N> --notes "..."` to prepend the new version entry to `docs/altstore-source.json` so AltStore / SideStore iOS users receive one-tap update prompts.
  3. **Run Full Pre-Release Verification**:
     - Run `pnpm install --frozen-lockfile`, `pnpm build`, `pnpm typecheck`, `pnpm lint`, and `pnpm test` and verify **0 errors**.
     - Verify Android unit tests (`gradle testDebugUnitTest --no-daemon`) and release packaging if Android sources changed.
     - Commit on `release/vX.Y.Z` (`chore(release): bump version to vX.Y.Z`), merge into `main` with `--no-ff`, and push `main` and `release/vX.Y.Z` to `origin`.
  4. **Tag, Trigger 5-Platform CI & Approve SignPath Signing**:
     - Create an annotated tag `vX.Y.Z` and push it (`git tag -a vX.Y.Z -m "Phasor vX.Y.Z"` and `git push origin vX.Y.Z`).
     - Pushing `v*` triggers `.github/workflows/release-multiplatform.yml`, which executes exclusively on **GitHub-hosted runners** and builds/attaches all 5 platforms:
       - **Windows**: `Phasor-X.Y.Z-win-x64-setup.exe` + `latest.yml` (submitted to SignPath Foundation HSM when `SIGNPATH_API_TOKEN` & `SIGNPATH_ORG_ID` are configured; approver clicks **Approve** in SignPath to complete signing and resume publishing).
       - **macOS**: `Phasor-X.Y.Z-mac-arm64.dmg` / `.zip`, `Phasor-X.Y.Z-mac-x64.dmg` / `.zip`, `latest-mac.yml`.
       - **Linux**: `Phasor-X.Y.Z-linux-x86_64.AppImage`, `Phasor-X.Y.Z-linux-amd64.deb`, `latest-linux.yml`.
       - **Android**: `Phasor-X.Y.Z-android.apk` (signed R8 Release APK when `ANDROID_KEYSTORE_BASE64` + password/alias secrets are configured) and `Phasor-X.Y.Z-android.aab` (Google Play bundle).
       - **iOS**: `Phasor-X.Y.Z-ios-unsigned.ipa` (built on `macos-15` via XcodeGen + `xcodebuild`).
  5. **Verify GitHub Release Assets & Cross-Platform In-App Update Notifications**:
     - Confirm all expected assets are attached on `https://github.com/emo-xiaoyu/Phasor/releases/tag/vX.Y.Z`.
     - Existing **Desktop** users automatically see the top-bar **「新版 vX.Y.Z」** badge (`AppUpdateModal`) and upgrade via `latest*.yml`.
     - Existing **Android** users automatically see the in-app update banner (`AppUpdateManager.kt`), download the signed `Phasor-X.Y.Z-android.apk` with progress bar, and trigger `FileProvider` in-place installation preserving all paired hosts.
     - Existing **iOS** users automatically see the in-app update banner (`AppUpdateChecker.swift`) linking to the release / App Store / TestFlight / `docs/altstore-source.json`.

### Mandatory Packaging & Code-Signing Invariants (Do Not Break)

1. **Preserve Exact Windows Installer Filename Format (`Phasor-X.Y.Z-win-x64-setup.exe`)**:
   - Never rename the Windows NSIS `artifactName` in `apps/desktop/package.json` (`Phasor-${version}-win-${arch}-setup.${ext}`) without simultaneously updating `docs/signpath-artifact-configuration.xml` (`<pe-file path="Phasor-*-win-x64-setup.exe">`), `.github/workflows/release-multiplatform.yml`, and SignPath's dashboard Artifact Configuration.
2. **Keep SignPath Intermediate Artifact Out of `phasor-*` Glob & Refresh `latest.yml`**:
   - In `.github/workflows/release-multiplatform.yml`, the unsigned Windows installer artifact submitted to SignPath MUST remain named `signpath-unsigned-win` (never `phasor-*`), so `publish-release`'s `pattern: phasor-*` download never overwrites the signed `.exe` with the unsigned build.
   - Always keep the post-signing Node step that removes the stale `.blockmap` and recalculates `sha512` and `size` in `release/latest.yml` for the signed `.exe`; otherwise `electron-updater` rejects the signed installer with a checksum mismatch.
3. **Maintain SignPath Foundation OSS Compliance**:
   - Never remove or obscure the `Code signing policy` section and mandatory attribution (`Free code signing provided by SignPath.io, certificate by SignPath Foundation.`) in `README.md`, `README.zh-CN.md`, and `docs/CODE_SIGNING_POLICY.md`.
   - Keep all release workflow jobs on GitHub-hosted runners (`windows-latest`, `macos-latest`, `macos-15`, `ubuntu-latest`) and keep `main` branch protection active.
4. **Protect Android Release Keystore & Never Change Signing Keys**:
   - Never commit `apps/mobile/android/keystore.properties`, `*.jks`, or `*.keystore` (enforced in `.gitignore`). Keep an offline encrypted backup of the release keystore; losing it breaks in-place upgrades for all existing Android installations.
   - Keep R8/ProGuard keep rules in `apps/mobile/android/app/proguard-rules.pro` synchronized with `dev.phasor.mobile.model.**`, `FileProvider`, `PhasorMonitorService`, and `PhasorStatusWidgetProvider`.
5. **Preserve iOS Asset Catalog & IPA Output Path**:
   - Never delete `apps/mobile/ios/App/Assets.xcassets/AppIcon.appiconset` (1024×1024 opaque PNG required by Xcode 16 release builds) or the 10 official SVG `.imageset`s.
   - Always write the packaged iOS IPA to `"$GITHUB_WORKSPACE/release-mobile/Phasor-${VERSION}-ios-unsigned.ipa"` rather than fragile relative `../` paths.
