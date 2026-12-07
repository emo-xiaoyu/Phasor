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
