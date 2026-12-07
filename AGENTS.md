# Phasor Repository Guidelines

Contributor and agent guide for **Phasor** — a local-first, cross-platform multi-agent orchestration workbench built with TypeScript, React, Hono, and Electron.

See [docs/PROJECT_PLAN.md](docs/PROJECT_PLAN.md) for the product roadmap and milestone definitions.

## Project Structure & Module Boundaries

- `packages/protocol/` — Single source of truth for domain schemas (`Task`, `Run`, `EventNode`, `Artifact`, `QuotaProfile`, `AgentDetection`) and REST/WebSocket contracts validated with Zod.
- `packages/core/` — Local persistence (`storage.ts`), per-task JSONL process-tree log (`event-tree.ts`), isolated Git worktree provisioning & diff capture (`worktree.ts`), and structured cross-agent handover summary builder (`handover.ts`).
- `packages/adapters/` — Two-layer multi-transport agent adapter architecture:
  - **Layer 1 — Reusable Transports (`src/transports/`)**:
    - `transport-jsonrpc.ts` — Bidirectional JSON-RPC over stdio (persistent multi-turn sessions, approval interception, live interruption).
    - `transport-stream-json.ts` — Unidirectional / half-duplex NDJSON line stream over stdio (also currently provided via `process-helper.ts` until migrated).
    - `transport-acp.ts` — Standard Agent Client Protocol (ACP) JSON-RPC 2.0 client over stdio (`src/transports/acp.ts`).
    - `transport-http-sse.ts` — Local HTTP + Server-Sent Events stream client (`src/transports/http-sse.ts`).
    - `transport-pty.ts` — Pseudo-terminal fallback & interactive CLI login/terminal helper.
  - **Layer 2 — Independent Harness Plugins (`src/<agent>.ts`)**:
    - Primary harnesses: `antigravity.ts`, `claude.ts`, `codex.ts`, `pi.ts`, `dsh.ts`.
    - Extended & built-in harnesses: `gemini.ts`, `opencode.ts`, `simulator.ts`.
    - Each plugin imports whichever transport best matches its native protocol and normalizes output into `AdapterStreamEvent`, registered in `src/index.ts`.
- `apps/daemon/` — Standalone Node.js control plane (`Hono` + `ws`). Owns task orchestration, `@agent` delegation, handover execution, worktree scanning, WebSocket event broadcasting, lockfile (`~/.phasor/daemon.json`), and static hosting of `apps/web/dist`.
- `apps/web/` — Unified React 19 + Vite + Tailwind CSS v4 + Zustand workbench UI shared by both desktop and remote browsers (`Chat`, `Board`, `Canvas`, and the bottom-right 5-in-1 `InspectorPanel` for `Files` / `Git` / `Process Tree` / `Browser` / `Terminal`).
- `apps/desktop/` — Thin Electron shell. Auto-detects or spawns the detached background daemon via `ELECTRON_RUN_AS_NODE=1` (`daemon-manager.ts`), preserves background runs when the window closes, and enables `<webview>` for live local preview.

## Core Architectural Invariants

1. **Protocol-First Contracts**: Define or update all shared data models and WS/REST payloads in `packages/protocol/src/index.ts` first. Because workspace packages consume compiled `.d.ts` files from `@phasor/protocol`, always rebuild `@phasor/protocol` (or run `pnpm build`) before running `pnpm typecheck` after protocol edits.
2. **Two-Layer Multi-Transport Adapter Isolation & Native/ACP Dual-Mode Policy**:
   - Follow the two-layer split inside `packages/adapters/`: reusable protocol transports (`transport-jsonrpc`, `transport-stream-json`, `transport-acp`, `transport-http-sse`, `transport-pty`) at the bottom, independent harness plugins on top.
   - **Routing Policy**:
     - **Primary harnesses default to Native transport** (`antigravity`, `claude`, `codex`, `pi`, `dsh`) to preserve full vendor-native capabilities (models, effort tiers, resume/fork, native tool streams).
     - **ACP-native harnesses connect directly via unified ACP** (`gemini`, `opencode`, and any future ACP-compatible CLI) through the shared `src/transports/acp.ts` client.
     - **Dual-mode harnesses support one-click Native ↔ ACP switching and automatic ACP fallback** (e.g., `antigravity` supports both native `agy -p --output-format stream-json` and standard `agy acp` via `preferredTransport: 'native' | 'acp'` and `autoAcpFallback`), enabling the same agent to run in either native or ACP mode seamlessly.
   - Declare accurate `capabilities` (`supportsEffort`, `supportsMode`, `supportsResume`, `supportsFork`, `supportsApproval`, `supportsAcpFallback`, `supportedTransports`) on every adapter so the UI dynamically adapts controls without hardcoding agent-specific branches.
   - Normalize all output into `AdapterStreamEvent`. Never leak CLI-specific parsing logic into `apps/daemon` or `apps/web`.
3. **Daemon-Client Decoupling**: Business logic, child-process lifecycle, Git worktrees, and filesystem access belong strictly in `packages/core`, `packages/adapters`, and `apps/daemon`. Keep `apps/desktop` a thin native shell and never move agent execution into the Electron renderer or main UI thread.
4. **Unified Multi-View State**: `Chat`, `Process Tree`, `Board`, and `Canvas` are synchronized projections over the same `Task` / `Run` / `EventNode` / `Artifact` state. Do not fork parallel state models per view.
5. **UI Theme & Bilingual Localization**:
   - Maintain the light porcelain visual system (`#F5F6F8` canvas, crisp cards, optical laser animations powered by CSS/SVG GPU compositing).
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
