# Phasor Plugin Development & Marketplace Publishing Guide

Phasor provides a **dual-track plugin architecture**:
1. **Local / Private Plugins (Zero PR Required)** — Build, hot-reload, and use personal or internal team plugins in under 5 minutes without modifying Phasor core or submitting a pull request.
2. **Official Plugin Marketplace (PR-Reviewed)** — Publish your plugin repository and open a pull request to [`marketplace/registry.json`](./registry.json). Once reviewed and merged into `main`, every Phasor desktop and mobile user can discover and install it in one click.

---

## Track A: Build a Local / Private Plugin in 5 Minutes (No PR Required)

### Option 1 — One-Click Scaffold in Phasor UI
1. Open **Settings → Plugin Marketplace → Local Dev (`本地开发`)**.
2. Click **Create Local Plugin (`一键生成插件工程`)**, choose a template (`MCP Tools`, `Task Source`, `Skill & Specialist Pack`, or `Inspector UI Panel`), and submit.
3. Phasor immediately scaffolds `~/.phasor/plugins/<your-plugin-id>/` and hot-loads it. Any edit to `phasor-plugin.json` or `index.mjs` reloads automatically!

### Option 2 — Workspace-Shared Team Plugin (`<repo>/.phasor/plugins/`)
Drop a plugin directory into `<your-project>/.phasor/plugins/<plugin-id>/phasor-plugin.json`. Teammates working on that repository will see the workspace plugin automatically (gated by a one-click trust confirmation before any code runs).

### Minimal Directory Layout

```text
~/.phasor/plugins/com.myteam.internal-erp/
├── phasor-plugin.json        # Required declarative manifest + permissions + configSchema
├── index.mjs                 # Optional runtime hooks (runs in an isolated Worker thread)
├── icon.svg                  # Optional vector brand icon (rendered on Desktop, Android & iOS)
├── skills/
│   └── erp-guide/SKILL.md    # Optional Agent Skill auto-mounted when enabled
└── ui/
    └── index.html            # Optional sandboxed Inspector tab UI
```

### Example `index.mjs` (Zero Build Step Needed)

```js
export default {
  async onActivate(ctx) {
    ctx.logger.info(`Activated ${ctx.pluginId}`);
  },
  taskSources: {
    default: {
      async pullTasks(ctx) {
        const data = await ctx.http.requestJson(`${ctx.config.endpoint}/api/open-items`, {
          headers: { Authorization: `Bearer ${ctx.config.apiKey}` }
        });
        return (data.items ?? []).map((item) => ({
          externalId: String(item.id),
          title: `[ERP #${item.id}] ${item.title}`,
          description: item.summary ?? ''
        }));
      }
    }
  },
  mcpTools: {
    async erp_lookup_ticket(args, ctx) {
      return ctx.http.requestJson(`${ctx.config.endpoint}/api/tickets/${encodeURIComponent(String(args.ticketId ?? ''))}`, {
        headers: { Authorization: `Bearer ${ctx.config.apiKey}` }
      });
    }
  }
};
```

For full TypeScript autocomplete, add `@phasor/plugin-sdk` and wrap your export in `definePhasorPlugin({ ... })`.

---

## Track B: Publish to the Official Phasor Marketplace (via PR)

1. Push your plugin to a public GitHub repository and create an immutable release tag (e.g. `v1.0.0`) with a `.zip` bundle containing `phasor-plugin.json` at its root.
2. Compute the 40-character Git commit SHA and 64-character SHA-256 digest of your release `.zip`:
   ```bash
   git rev-parse v1.0.0^{commit}
   shasum -a 256 plugin.zip
   ```
3. Append your entry to [`marketplace/registry.json`](./registry.json) with:
   - Least-privilege `permissions` (prefer `network:api.yourservice.com` over `network:*`)
   - Bilingual `name` and `description` (`{ "zh": "...", "en": "..." }`)
   - Pinned `commitSha` and `sha256` (floating branch refs without commit pinning are rejected by CI)
4. Run `node scripts/verify-plugin-registry.mjs` locally and open a Pull Request to `main`. GitHub Actions will automatically audit the manifest schema, permissions, and pinning before maintainer review.
