# Phasor Plugin Development & Community Marketplace Guide

Phasor provides a **three-track community plugin ecosystem**:
1. **AI & Zero-Code Studio (5 Minutes, Zero PR)** — Describe what you want in 1 sentence inside Phasor so your coding agent writes it directly into `~/.phasor/plugins/`, or use the built-in Zero-Code Creator for **Theme Packs (`contributes.themes`)** and **`@Specialist` + `Skill` + `/Command` Packs**.
2. **Official Plugin Marketplace (PR-Reviewed)** — Click **「打包 & 发 PR」(Package & PR)** on any local plugin to run an automated security audit, build a deterministic `.zip`, compute `SHA-256`, and generate a ready-to-paste `marketplace/registry.json` snippet.
3. **Third-Party & Team Registry Subscriptions** — Publish your own `registry.json` (on GitHub, Gitee, or a private company server) and subscribe to it via **Settings → Plugin Marketplace → 订阅源 (Sources)**.

Looking for inspiration? Browse the [Community Plugin Wishlist](./WISHLIST.md) or clone the [Official Plugin Starter Template](./templates/plugin-starter/README.md).

---

## Track A: Build with AI or Zero-Code (No PR Required)

### 1. One-Sentence AI Plugin Builder
1. Open **Settings → Plugin Marketplace → 创造插件（AI / 零代码）**.
2. Enter your plugin idea (e.g. *"Build an Inspector panel showing SQLite schemas"*) and click **「让 AI 立即开发」**.
3. Your active coding agent writes `phasor-plugin.json`, `icon.svg`, and optional `index.mjs` / `ui/index.html` straight into `~/.phasor/plugins/<id>/` with automatic hot-reload.

### 2. Zero-Code Theme Packs & Specialist Packs
Zero-code plugins require **no `index.mjs`** and pass security audit immediately:
- **Theme Pack**: Set `permissions: ["theme:tokens"]` and populate `contributes.themes` with CSS custom properties (`--surface-bg`, `--surface-panel`, `--surface-card`, `--border-subtle`, `--border-strong`, `--phasor-accent`).
- **Specialist / Skill / Slash Command Pack**: Set `permissions: ["tasks:read"]` and contribute `skills`, `specialists`, and `slashCommands`.

### 3. Worker Runtime API (`index.mjs` — Zero Build Step)
Inside `index.mjs`, your plugin runs in an isolated Node.js `worker_threads` sandbox with:
- `ctx.config` — User settings (secrets encrypted at rest)
- `ctx.task` — Active task metadata (`tasks:read`)
- `ctx.http.requestJson / requestText` — Strictly gated by `network:<domain>` permissions
- `ctx.workspace.listFiles / readText / gitStatus / gitDiff / gitLog` — Strictly read-only, gated by `filesystem:worktree-read`
- Inspector UI panels (`ui/index.html`) communicate safely with your plugin's own MCP tools via `window.parent.postMessage({ type: 'phasor-plugin:rpc', requestId, toolName, args }, '*')` under strict `default-src 'none'` CSP.

---

## Track B: Publish to the Official Phasor Marketplace (1-Click Packager + PR)

1. In **Settings → Plugin Marketplace → 已安装**, click **「打包 & 发 PR」** on your local plugin.
   - Phasor runs automated schema/bilingual/icon/permission/size checks, creates `<plugin-id>-v<version>.zip` in `~/.phasor/plugin-exports/`, computes its 64-char `SHA-256`, and outputs a ready-to-paste `registry.json` entry.
   - Alternatively, copy [`.github/workflows/release-plugin.yml`](./templates/plugin-starter/.github/workflows/release-plugin.yml) into your plugin repo to auto-build and attach the `.zip` on every `v*` Git tag.
2. Upload the `.zip` to a tagged GitHub Release in your public plugin repo and fill in your pinned 40-char `commitSha`.
3. Append your JSON entry to [`marketplace/registry.json`](./registry.json), verify locally with:
   ```bash
   node scripts/verify-plugin-registry.mjs
   ```
4. Open a Pull Request to `main`. GitHub Actions runs automated audit verification before maintainer review.

---

## Track C: Host a Community or Team Registry Source

Any JSON URL conforming to `MarketplaceRegistrySchema` (`registryVersion: 1`, `plugins: [...]`) can be added in **Settings → Plugin Marketplace → 订阅源 (Sources)**. Third-party registries are clearly labeled in the storefront and are prevented from shadowing official `com.phasor.*` plugin IDs.
