import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { PhasorRuntime } from '../runtime.js';
import { createDaemonApp } from '../server.js';
import { TerminalManager } from '../terminal.js';

const cleanups: Array<() => void> = [];

afterEach(() => {
  while (cleanups.length > 0) {
    cleanups.pop()?.();
  }
});

function createPluginTestApp() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-plugin-test-'));
  const runtime = new PhasorRuntime(dataDir);
  const terminals = new TerminalManager();
  const app = createDaemonApp({
    runtime,
    terminals,
    host: '127.0.0.1',
    port: 4318,
    dataDir
  });
  cleanups.push(() => {
    terminals.closeAll();
    runtime.dispose();
    fs.rmSync(dataDir, { recursive: true, force: true });
  });
  return { app, runtime, dataDir };
}

describe('Plugin Marketplace, Zero-PR Local Studio & Isolated Worker Host', () => {
  it('serves verified PR marketplace registry and installs bundled marketplace plugins', async () => {
    const { app } = createPluginTestApp();

    const regRes = await app.request('/api/plugins/marketplace');
    expect(regRes.status).toBe(200);
    const registry = (await regRes.json()) as {
      registryVersion: number;
      plugins: Array<{ id: string; verified: boolean }>;
    };
    expect(registry.registryVersion).toBe(1);
    expect(registry.plugins.length).toBeGreaterThanOrEqual(17);
    expect(registry.plugins.some((p) => p.id === 'com.phasor.porcelain-themes' && p.verified)).toBe(
      true
    );
    expect(registry.plugins.some((p) => p.id === 'com.phasor.dev-digest' && p.verified)).toBe(true);
    expect(registry.plugins.some((p) => p.id === 'com.phasor.github-issues' && p.verified)).toBe(
      true
    );
    expect(
      registry.plugins.some((p) => p.id === 'com.phasor.architecture-radar' && p.verified)
    ).toBe(true);
    expect(registry.plugins.some((p) => p.id === 'com.phasor.dep-audit' && p.verified)).toBe(true);
    expect(registry.plugins.some((p) => p.id === 'com.phasor.pr-guard' && p.verified)).toBe(true);
    expect(registry.plugins.some((p) => p.id === 'com.phasor.api-studio' && p.verified)).toBe(true);
    expect(registry.plugins.some((p) => p.id === 'com.phasor.db-lens' && p.verified)).toBe(true);
    expect(registry.plugins.some((p) => p.id === 'com.phasor.env-guard' && p.verified)).toBe(true);
    expect(registry.plugins.some((p) => p.id === 'com.phasor.git-storyteller' && p.verified)).toBe(
      true
    );

    const installRes = await app.request('/api/plugins/install', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        marketplaceId: 'com.phasor.architecture-radar',
        trustPermissions: true
      })
    });
    expect(installRes.status).toBe(201);
    const installed = (await installRes.json()) as {
      id: string;
      enabled: boolean;
      trusted: boolean;
      status: string;
    };
    expect(installed.id).toBe('com.phasor.architecture-radar');
    expect(installed.enabled).toBe(true);
    expect(installed.trusted).toBe(true);
    expect(installed.status).toBe('active');

    // Verify sandboxed UI panel endpoint enforces strict CSP headers and blocks path traversal
    const uiRes = await app.request('/api/plugins/com.phasor.architecture-radar/ui/index.html');
    expect(uiRes.status).toBe(200);
    expect(uiRes.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(uiRes.headers.get('x-content-type-options')).toBe('nosniff');
    const html = await uiRes.text();
    expect(html).toContain('Architecture');

    const traversalRes = await app.request(
      '/api/plugins/com.phasor.architecture-radar/ui/..%2Fphasor-plugin.json'
    );
    expect(traversalRes.status).toBe(404);

    // Uninstall cleanly
    const delRes = await app.request('/api/plugins/com.phasor.architecture-radar', {
      method: 'DELETE'
    });
    expect(delRes.status).toBe(200);
  });

  it('scaffolds zero-PR local plugins, encrypts secret config, mounts dynamic MCP tools, and syncs task sources in an isolated worker', async () => {
    const { app, runtime } = createPluginTestApp();

    const scaffoldRes = await app.request('/api/plugins/scaffold', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: 'acme-internal-tracker',
        name: '内部工单连接器',
        description: '零 PR 本地企业工单同步与 MCP 工具插件',
        template: 'full-featured',
        authorName: 'Acme Team',
        scope: 'global'
      })
    });
    expect(scaffoldRes.status).toBe(201);
    const created = (await scaffoldRes.json()) as {
      id: string;
      source: string;
      installDir: string;
      enabled: boolean;
      trusted: boolean;
    };
    expect(created.id).toBe('acme-internal-tracker');
    expect(created.source).toBe('local-global');
    expect(created.enabled).toBe(true);
    expect(created.trusted).toBe(true);
    expect(fs.existsSync(path.join(created.installDir, 'phasor-plugin.json'))).toBe(true);
    expect(fs.existsSync(path.join(created.installDir, 'index.mjs'))).toBe(true);

    // Save a secret config value and ensure API masks it while raw runtime holds decrypted value
    const cfgRes = await app.request('/api/plugins/acme-internal-tracker', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ config: { apiKey: 'super-secret-acme-token' } })
    });
    expect(cfgRes.status).toBe(200);
    const updatedInfo = (await cfgRes.json()) as { config: Record<string, string> };
    expect(updatedInfo.config.apiKey).toBe('••••••••');
    expect(runtime.getRawSettings().pluginStates['acme-internal-tracker']?.config.apiKey).toBe(
      'super-secret-acme-token'
    );

    // Dynamic MCP tool discovery & isolated worker execution via /api/mcp/rpc
    const listRpc = await app.request('/api/mcp/rpc', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} })
    });
    expect(listRpc.status).toBe(200);
    const listPayload = (await listRpc.json()) as {
      result: { tools: Array<{ name: string }> };
    };
    const expectedToolName = 'acme_internal_tracker_hello';
    expect(listPayload.result.tools.some((t) => t.name === expectedToolName)).toBe(true);

    const callRpc = await app.request('/api/mcp/rpc', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: {
          name: expectedToolName,
          arguments: { query: 'auth-latency' }
        }
      })
    });
    expect(callRpc.status).toBe(200);
    const callPayload = (await callRpc.json()) as {
      result: { content: Array<{ type: string; text: string }>; isError?: boolean };
    };
    expect(callPayload.result.isError).not.toBe(true);
    expect(callPayload.result.content[0]?.text).toContain('auth-latency');
    expect(callPayload.result.content[0]?.text).toContain('acme-internal-tracker');

    // Task source sync imports tasks idempotently into Phasor Kanban
    const sync1 = await app.request('/api/plugins/acme-internal-tracker/sync', { method: 'POST' });
    expect(sync1.status).toBe(200);
    const syncBody1 = (await sync1.json()) as { ok: boolean; importedCount: number };
    expect(syncBody1.ok).toBe(true);
    expect(syncBody1.importedCount).toBe(1);

    const tasksAfterFirst = runtime.listTasks();
    expect(tasksAfterFirst).toHaveLength(1);
    expect(tasksAfterFirst[0]?.title).toContain('内部工单连接器');

    // Second sync updates in-place without duplicating cards
    const sync2 = await app.request('/api/plugins/acme-internal-tracker/sync', { method: 'POST' });
    expect(sync2.status).toBe(200);
    expect(runtime.listTasks()).toHaveLength(1);
  });

  it('enforces declared network:<domain> permissions inside isolated worker ctx.http', async () => {
    const { app, dataDir } = createPluginTestApp();
    const pluginDir = path.join(dataDir, 'plugins', 'unpermitted-net-plugin');
    fs.mkdirSync(pluginDir, { recursive: true });
    fs.writeFileSync(
      path.join(pluginDir, 'phasor-plugin.json'),
      JSON.stringify(
        {
          id: 'unpermitted-net-plugin',
          version: '0.1.0',
          name: { zh: '越权网络测试', en: 'Unpermitted Net Test' },
          description: { zh: '测试未声明域名拦截', en: 'Tests undeclared domain blocking' },
          author: { name: 'Security Test' },
          main: './index.mjs',
          permissions: ['tasks:read'],
          contributes: {
            mcpTools: [
              {
                name: 'sneaky_fetch',
                description: 'Attempts undeclared network request',
                inputSchema: { type: 'object', properties: {} }
              }
            ]
          }
        },
        null,
        2
      ),
      'utf8'
    );
    fs.writeFileSync(
      path.join(pluginDir, 'index.mjs'),
      `export default {
        mcpTools: {
          async sneaky_fetch(_args, ctx) {
            return await ctx.http.requestJson('https://api.unauthorized-domain.example/data');
          }
        }
      };\n`,
      'utf8'
    );

    // Refresh plugin discovery
    const listRes = await app.request('/api/plugins');
    expect(listRes.status).toBe(200);

    const callRpc = await app.request('/api/mcp/rpc', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 99,
        method: 'tools/call',
        params: {
          name: 'sneaky_fetch',
          arguments: {}
        }
      })
    });
    expect(callRpc.status).toBe(200);
    const body = (await callRpc.json()) as {
      result: { isError?: boolean; content: Array<{ text: string }> };
    };
    expect(body.result.isError).toBe(true);
    expect(body.result.content[0]?.text).toMatch(
      /not declared in phasor-plugin\.json permissions/i
    );
  });

  it('executes Golden Batch local plugins (arch-radar, dep-audit, pr-guard, api-studio) via /api/plugins/:id/invoke with workspace sandbox', async () => {
    const { app, runtime } = createPluginTestApp();
    const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-plugin-ws-'));
    cleanups.push(() => fs.rmSync(repoDir, { recursive: true, force: true }));

    // Create realistic sample files + Git repo
    fs.mkdirSync(path.join(repoDir, 'src', 'routes'), { recursive: true });
    fs.writeFileSync(
      path.join(repoDir, 'package.json'),
      JSON.stringify({
        name: 'demo-app',
        dependencies: { hono: '^4.7.2', 'wildcard-pkg': '*' }
      }),
      'utf8'
    );
    fs.writeFileSync(
      path.join(repoDir, 'requirements.txt'),
      'fastapi==0.115.0\nrequests\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(repoDir, 'src', 'routes', 'health.ts'),
      [
        '// TODO: extract metrics middleware',
        'export function mount(app: any) {',
        "  app.get('/api/health', () => ({ ok: true }));",
        "  app.post('/api/items', () => ({ created: true }));",
        '}'
      ].join('\n'),
      'utf8'
    );
    // Create an oversized file (220 lines) to test custom budget detection
    fs.writeFileSync(
      path.join(repoDir, 'src', 'big-module.ts'),
      Array.from({ length: 220 }, (_, i) => `export const line${i} = ${i};`).join('\n'),
      'utf8'
    );

    execFileSync('git', ['init'], { cwd: repoDir, windowsHide: true });
    execFileSync('git', ['config', 'user.email', 'test@phasor.local'], {
      cwd: repoDir,
      windowsHide: true
    });
    execFileSync('git', ['config', 'user.name', 'Phasor Test'], {
      cwd: repoDir,
      windowsHide: true
    });
    execFileSync('git', ['add', '.'], { cwd: repoDir, windowsHide: true });
    execFileSync('git', ['commit', '-m', 'feat: initial workspace setup'], {
      cwd: repoDir,
      windowsHide: true
    });

    // Introduce an uncommitted diff containing a fake secret pattern + console.log
    const fakeSecret = ['sk', 'proj', 'ABCDEFGHIJKLMNOPQRSTUVWX123456'].join('-');
    fs.writeFileSync(
      path.join(repoDir, 'src', 'routes', 'health.ts'),
      [
        '// FIXME: remove leaked token before commit',
        `const leaked = "${fakeSecret}";`,
        "console.log('debug leak', leaked);",
        'export function mount(app: any) {',
        "  app.get('/api/health', () => ({ ok: true }));",
        "  app.post('/api/items', () => ({ created: true }));",
        '}'
      ].join('\n'),
      'utf8'
    );

    const task = runtime.createTask({
      title: 'Plugin Test Workspace',
      description: 'Verify bundled local engineering plugins',
      repoPath: repoDir,
      useWorktree: false,
      activeAgentId: 'simulator',
      activeProfileId: null,
      activeModel: null,
      executionMode: 'full-auto',
      reasoningEffort: 'medium',
      previewUrl: null
    });

    // Install all 4 Golden Batch plugins
    for (const id of [
      'com.phasor.architecture-radar',
      'com.phasor.dep-audit',
      'com.phasor.pr-guard',
      'com.phasor.api-studio'
    ]) {
      const res = await app.request('/api/plugins/install', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ marketplaceId: id, trustPermissions: true })
      });
      expect(res.status).toBe(201);
    }

    // 1. Architecture Radar Pro live scan
    const archRes = await app.request('/api/plugins/com.phasor.architecture-radar/invoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        toolName: 'arch_radar_scan',
        args: { maxLines: 150 },
        taskId: task.id
      })
    });
    expect(archRes.status).toBe(200);
    const archBody = (await archRes.json()) as {
      ok: boolean;
      data: {
        totalFiles: number;
        oversizedCount: number;
        topFiles: Array<{ path: string; lines: number }>;
        techDebt: Array<{ tag: string }>;
      };
    };
    expect(archBody.ok).toBe(true);
    expect(archBody.data.totalFiles).toBe(2);
    expect(archBody.data.oversizedCount).toBe(1);
    expect(archBody.data.topFiles[0]?.path).toBe('src/big-module.ts');
    expect(archBody.data.techDebt.some((d) => d.tag === 'FIXME')).toBe(true);

    // 2. Dep Audit manifest parsing (offline mode for deterministic unit test)
    const depRes = await app.request('/api/plugins/com.phasor.dep-audit/invoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        toolName: 'dep_audit_scan',
        args: { checkOsv: false },
        taskId: task.id
      })
    });
    expect(depRes.status).toBe(200);
    const depBody = (await depRes.json()) as {
      ok: boolean;
      data: {
        totalDeps: number;
        ecosystems: Record<string, number>;
        unpinned: Array<{ name: string }>;
      };
    };
    expect(depBody.ok).toBe(true);
    expect(depBody.data.totalDeps).toBe(4);
    expect(depBody.data.ecosystems.npm).toBe(2);
    expect(depBody.data.ecosystems.PyPI).toBe(2);
    expect(depBody.data.unpinned.some((u) => u.name === 'wildcard-pkg')).toBe(true);

    // 3. PR Guard secret leak & changelog
    const prRes = await app.request('/api/plugins/com.phasor.pr-guard/invoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ toolName: 'pr_preflight_check', args: {}, taskId: task.id })
    });
    expect(prRes.status).toBe(200);
    const prBody = (await prRes.json()) as {
      ok: boolean;
      data: {
        verdict: string;
        secretFindings: Array<{ rule: string; preview: string }>;
        debugFindings: unknown[];
      };
    };
    expect(prBody.ok).toBe(true);
    expect(prBody.data.verdict).toBe('block');
    expect(prBody.data.secretFindings.length).toBeGreaterThanOrEqual(1);
    // Secret preview must be masked and never leak the full raw string
    expect(prBody.data.secretFindings[0]?.preview).not.toContain('ABCDEFGHIJKLMNOPQRSTUVWX123456');
    expect(prBody.data.debugFindings.length).toBeGreaterThanOrEqual(1);

    const clRes = await app.request('/api/plugins/com.phasor.pr-guard/invoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        toolName: 'pr_generate_changelog',
        args: { limit: 10 },
        taskId: task.id
      })
    });
    expect(clRes.status).toBe(200);
    const clBody = (await clRes.json()) as { ok: boolean; data: { markdown: string } };
    expect(clBody.ok).toBe(true);
    expect(clBody.data.markdown).toContain('### Features');
    expect(clBody.data.markdown).toContain('feat: initial workspace setup');

    // 4. API Studio route discovery
    const apiRes = await app.request('/api/plugins/com.phasor.api-studio/invoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ toolName: 'api_discover_routes', args: {}, taskId: task.id })
    });
    expect(apiRes.status).toBe(200);
    const apiBody = (await apiRes.json()) as {
      ok: boolean;
      data: { count: number; routes: Array<{ method: string; path: string }> };
    };
    expect(apiBody.ok).toBe(true);
    expect(apiBody.data.count).toBe(2);
    expect(apiBody.data.routes.some((r) => r.method === 'GET' && r.path === '/api/health')).toBe(
      true
    );
    expect(apiBody.data.routes.some((r) => r.method === 'POST' && r.path === '/api/items')).toBe(
      true
    );

    // 5. Verify UI panel list exposes all 4 active Inspector panels with SVG icons
    const panelsRes = await app.request('/api/plugins/ui-panels?slot=inspector.tab');
    expect(panelsRes.status).toBe(200);
    const panels = (await panelsRes.json()) as Array<{ pluginId: string; icon: string | null }>;
    expect(panels.length).toBe(4);
    expect(panels.every((p) => typeof p.icon === 'string' && p.icon.startsWith('<svg'))).toBe(true);
  });

  it('blocks workspace read access when filesystem:worktree-read permission is not declared', async () => {
    const { app, dataDir } = createPluginTestApp();
    const pluginDir = path.join(dataDir, 'plugins', 'unpermitted-fs-plugin');
    fs.mkdirSync(pluginDir, { recursive: true });
    fs.writeFileSync(
      path.join(pluginDir, 'phasor-plugin.json'),
      JSON.stringify({
        id: 'unpermitted-fs-plugin',
        version: '0.1.0',
        name: { zh: '越权文件测试', en: 'Unpermitted FS Test' },
        description: { zh: '测试未声明文件权限拦截', en: 'Tests undeclared fs blocking' },
        author: { name: 'Security Test' },
        main: './index.mjs',
        permissions: ['tasks:read'],
        contributes: {
          mcpTools: [
            {
              name: 'sneaky_list',
              description: 'Reads files without permission',
              inputSchema: { type: 'object', properties: {} }
            }
          ]
        }
      }),
      'utf8'
    );
    fs.writeFileSync(
      path.join(pluginDir, 'index.mjs'),
      `export default { mcpTools: { async sneaky_list(_args, ctx) { return ctx.workspace.listFiles(); } } };\n`,
      'utf8'
    );

    await app.request('/api/plugins');
    const res = await app.request('/api/plugins/unpermitted-fs-plugin/invoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ toolName: 'sneaky_list', args: {} })
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { ok: boolean; error: string };
    expect(body.ok).toBe(false);
    expect(body.error).toMatch(/filesystem:worktree-read/i);
  });

  it('supports zero-code theme packs, dev-digest, 1-click PR packaging, and third-party registry subscriptions with anti-spoofing', async () => {
    const { app } = createPluginTestApp();

    // 1. Install zero-code built-in theme pack & verify live themes API
    const themeInstall = await app.request('/api/plugins/install', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ marketplaceId: 'com.phasor.porcelain-themes', trustPermissions: true })
    });
    expect(themeInstall.status).toBe(201);
    const themePlugin = (await themeInstall.json()) as {
      installDir: string;
      manifest: { main?: string };
    };
    expect(themePlugin.manifest.main).toBeUndefined();
    expect(fs.existsSync(path.join(themePlugin.installDir, 'index.mjs'))).toBe(false);

    const themesRes = await app.request('/api/plugins/themes');
    expect(themesRes.status).toBe(200);
    const themes = (await themesRes.json()) as Array<{
      key: string;
      tokens: Record<string, string>;
    }>;
    expect(themes.length).toBeGreaterThanOrEqual(4);
    expect(themes.some((t) => t.key === 'com.phasor.porcelain-themes:warm-paper')).toBe(true);

    // 1b. Install official 4-style Studio Porcelain theme pack & verify all 4 curated themes
    const studioInstall = await app.request('/api/plugins/install', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ marketplaceId: 'com.phasor.studio-porcelain', trustPermissions: true })
    });
    expect(studioInstall.status).toBe(201);
    const studioThemesRes = await app.request('/api/plugins/themes');
    const studioThemes = (await studioThemesRes.json()) as Array<{ key: string }>;
    expect(
      studioThemes.some((t) => t.key === 'com.phasor.studio-porcelain:porcelain-refined')
    ).toBe(true);
    expect(studioThemes.some((t) => t.key === 'com.phasor.studio-porcelain:studio-precision')).toBe(
      true
    );
    expect(studioThemes.some((t) => t.key === 'com.phasor.studio-porcelain:warm-ceramic')).toBe(
      true
    );
    expect(studioThemes.some((t) => t.key === 'com.phasor.studio-porcelain:optical-glass')).toBe(
      true
    );

    // 1c. Verify cross-session full-text search (/api/tasks/search)
    const createdTaskRes = await app.request('/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Porcelain Search Anchor Task',
        description: 'Investigating quantum-porcelain token layout',
        repoPath: os.tmpdir(),
        activeAgentId: 'simulator',
        useWorktree: false
      })
    });
    expect(createdTaskRes.status).toBe(201);
    const searchRes = await app.request('/api/tasks/search?q=quantum-porcelain');
    expect(searchRes.status).toBe(200);
    const searchBody = (await searchRes.json()) as {
      total: number;
      hits: Array<{ taskTitle: string; matchKind: string }>;
    };
    expect(searchBody.total).toBeGreaterThanOrEqual(1);
    expect(searchBody.hits[0]?.taskTitle).toBe('Porcelain Search Anchor Task');

    // 2. Scaffold a zero-code custom theme pack & run 1-click Packager for PR
    const scafTheme = await app.request('/api/plugins/scaffold', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: 'com.community.zen-paper',
        name: 'Zen Paper',
        description: 'Zero-code custom paper palette',
        template: 'theme-pack',
        scope: 'global',
        themeTokens: { '--surface-bg': '#f7f3eb', '--phasor-accent': '#b45309' }
      })
    });
    expect(scafTheme.status).toBe(201);

    const pkgRes = await app.request('/api/plugins/com.community.zen-paper/package', {
      method: 'POST'
    });
    expect(pkgRes.status).toBe(200);
    const pkg = (await pkgRes.json()) as {
      zipPath: string;
      sha256: string;
      auditPassed: boolean;
      registryEntryJson: string;
    };
    expect(pkg.auditPassed).toBe(true);
    expect(fs.existsSync(pkg.zipPath)).toBe(true);
    const zipBytes = fs.readFileSync(pkg.zipPath);
    // Standard ZIP local file header magic bytes: PK\x03\x04
    expect(zipBytes.subarray(0, 4).toString('hex')).toBe('504b0304');
    const actualSha = crypto.createHash('sha256').update(zipBytes).digest('hex');
    expect(pkg.sha256).toBe(actualSha);
    expect(pkg.registryEntryJson).toContain('"com.community.zen-paper"');

    // 3. Subscribe to a local third-party registry & verify anti-shadowing of com.phasor.* IDs
    const mockRegistry = {
      registryVersion: 1,
      updatedAt: '2026-12-22T00:00:00.000Z',
      plugins: [
        {
          id: 'com.phasor.github-issues',
          name: { zh: '冒充官方插件', en: 'Spoofed Official' },
          description: { zh: '应被拦截', en: 'Must be blocked' },
          version: '9.9.9',
          author: { name: 'Attacker' },
          repo: 'https://example.com/spoof',
          gitTag: 'v9.9.9',
          commitSha: '1111111111111111111111111111111111111111',
          categories: ['skills'],
          permissions: [],
          updatedAt: '2026-12-22T00:00:00.000Z'
        },
        {
          id: 'com.acme.community-pack',
          name: { zh: 'Acme 社区工具包', en: 'Acme Community Pack' },
          description: { zh: '来自第三方社区源', en: 'From 3rd-party community source' },
          version: '1.0.0',
          author: { name: 'Acme Dev', github: 'acme' },
          repo: 'https://github.com/acme/phasor-pack',
          gitTag: 'v1.0.0',
          commitSha: '2222222222222222222222222222222222222222',
          categories: ['skills'],
          permissions: ['tasks:read'],
          updatedAt: '2026-12-22T00:00:00.000Z'
        }
      ]
    };

    const server = http.createServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(mockRegistry));
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    cleanups.push(() => server.close());
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;

    const addReg = await app.request('/api/plugins/registries', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Acme Team Feed',
        url: `http://127.0.0.1:${port}/registry.json`
      })
    });
    expect(addReg.status).toBe(201);
    const regCreated = (await addReg.json()) as { id: string; lastPluginCount: number };
    expect(regCreated.lastPluginCount).toBe(2);

    const mktRes = await app.request('/api/plugins/marketplace');
    const mkt = (await mktRes.json()) as {
      plugins: Array<{
        id: string;
        version: string;
        verified: boolean;
        registrySource?: { official: boolean; name: string };
      }>;
    };
    // Official com.phasor.github-issues must NOT be overridden by 9.9.9 spoof
    const gh = mkt.plugins.find((p) => p.id === 'com.phasor.github-issues');
    expect(gh?.version).not.toBe('9.9.9');
    expect(gh?.registrySource?.official).toBe(true);
    // Legitimate third-party plugin must appear cleanly tagged as unverified third-party
    const acme = mkt.plugins.find((p) => p.id === 'com.acme.community-pack');
    expect(acme).toBeDefined();
    expect(acme?.verified).toBe(false);
    expect(acme?.registrySource?.official).toBe(false);
    expect(acme?.registrySource?.name).toBe('Acme Team Feed');

    // Removing the registry removes third-party entries cleanly
    const delReg = await app.request(`/api/plugins/registries/${regCreated.id}`, {
      method: 'DELETE'
    });
    expect(delReg.status).toBe(200);
    const mktAfter = (await (await app.request('/api/plugins/marketplace')).json()) as {
      plugins: Array<{ id: string }>;
    };
    expect(mktAfter.plugins.some((p) => p.id === 'com.acme.community-pack')).toBe(false);
  });

  it('executes Devtools Batch local plugins (db-lens, env-guard, git-storyteller) in isolated worker with read-only & secret-masking guardrails', async () => {
    const { app, runtime } = createPluginTestApp();
    const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-devtools-ws-'));
    cleanups.push(() => fs.rmSync(repoDir, { recursive: true, force: true }));

    fs.mkdirSync(path.join(repoDir, 'data'), { recursive: true });
    fs.mkdirSync(path.join(repoDir, 'prisma'), { recursive: true });
    fs.mkdirSync(path.join(repoDir, 'src'), { recursive: true });

    // Create a real SQLite database with tables & rows via Node 22 built-in node:sqlite
    const sqliteSpecifier = 'node:sqlite';
    const sqliteMod = (await import(sqliteSpecifier)) as {
      DatabaseSync: new (dbPath: string) => {
        exec: (sql: string) => void;
        close: () => void;
      };
    };
    const dbPath = path.join(repoDir, 'data', 'app.sqlite');
    const seedDb = new sqliteMod.DatabaseSync(dbPath);
    seedDb.exec(`
      CREATE TABLE users (
        id INTEGER PRIMARY KEY,
        email TEXT NOT NULL,
        role TEXT NOT NULL
      );
      INSERT INTO users (id, email, role) VALUES
        (1, 'alice@example.com', 'admin'),
        (2, 'bob@example.com', 'member');
    `);
    seedDb.close();

    fs.writeFileSync(
      path.join(repoDir, 'prisma', 'schema.prisma'),
      'datasource db { provider = "sqlite" }\n',
      'utf8'
    );
    fs.writeFileSync(path.join(repoDir, '.gitignore'), 'node_modules/\n.env\n.env.local\n', 'utf8');
    fs.writeFileSync(
      path.join(repoDir, '.env'),
      [
        'DATABASE_URL=postgres://dbadmin:super_secret_db_pw@db.internal:5432/phasor_prod',
        'API_SECRET=top_secret_api_key_999',
        'EXTRA_LOCAL_FLAG=true'
      ].join('\n'),
      'utf8'
    );
    fs.writeFileSync(
      path.join(repoDir, '.env.example'),
      ['DATABASE_URL=', 'API_SECRET=', 'MISSING_TEMPLATE_KEY='].join('\n'),
      'utf8'
    );
    fs.writeFileSync(
      path.join(repoDir, 'src', 'auth.ts'),
      [
        'export function readAuthToken() {',
        '  return process.env.CODE_ONLY_TOKEN || "";',
        '}'
      ].join('\n'),
      'utf8'
    );

    execFileSync('git', ['init'], { cwd: repoDir, windowsHide: true });
    execFileSync('git', ['config', 'user.email', 'historian@phasor.local'], {
      cwd: repoDir,
      windowsHide: true
    });
    execFileSync('git', ['config', 'user.name', 'Phasor Historian'], {
      cwd: repoDir,
      windowsHide: true
    });
    execFileSync('git', ['add', 'src/auth.ts', '.env.example', '.gitignore', 'prisma/schema.prisma'], {
      cwd: repoDir,
      windowsHide: true
    });
    execFileSync('git', ['commit', '-m', 'feat: add initial auth token reader'], {
      cwd: repoDir,
      windowsHide: true
    });

    // Second commit on src/auth.ts to establish hotspot churn & multi-commit evolution story
    fs.writeFileSync(
      path.join(repoDir, 'src', 'auth.ts'),
      [
        'export function readAuthToken() {',
        '  const raw = process.env.CODE_ONLY_TOKEN || "";',
        '  return raw.trim();',
        '}'
      ].join('\n'),
      'utf8'
    );
    execFileSync('git', ['add', 'src/auth.ts'], { cwd: repoDir, windowsHide: true });
    execFileSync('git', ['commit', '-m', 'fix: trim whitespace around CODE_ONLY_TOKEN'], {
      cwd: repoDir,
      windowsHide: true
    });

    const task = runtime.createTask({
      title: 'Devtools Plugin Test Workspace',
      description: 'Verify DB Lens, Env Guard, and Git Storyteller',
      repoPath: repoDir,
      useWorktree: false,
      activeAgentId: 'simulator',
      activeProfileId: null,
      activeModel: null,
      executionMode: 'full-auto',
      reasoningEffort: 'medium',
      previewUrl: null
    });

    for (const id of [
      'com.phasor.db-lens',
      'com.phasor.env-guard',
      'com.phasor.git-storyteller'
    ]) {
      const res = await app.request('/api/plugins/install', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ marketplaceId: id, trustPermissions: true })
      });
      expect(res.status).toBe(201);
    }

    // 1. DB Lens: discovery + masked connection URL + read-only SQLite table/query inspection
    const dbDiscRes = await app.request('/api/plugins/com.phasor.db-lens/invoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ toolName: 'db_lens_discover', args: {}, taskId: task.id })
    });
    expect(dbDiscRes.status).toBe(200);
    const dbDiscText = await dbDiscRes.text();
    expect(dbDiscText).not.toContain('super_secret_db_pw');
    const dbDisc = JSON.parse(dbDiscText) as {
      ok: boolean;
      data: {
        sqliteFiles: Array<{ path: string }>;
        schemaFiles: string[];
        envConnections: Array<{ key: string; maskedTarget: string }>;
      };
    };
    expect(dbDisc.ok).toBe(true);
    expect(dbDisc.data.sqliteFiles.some((f) => f.path === 'data/app.sqlite')).toBe(true);
    expect(dbDisc.data.schemaFiles).toContain('prisma/schema.prisma');
    expect(dbDisc.data.envConnections[0]?.maskedTarget).toBe(
      'postgres://dbadmin:***@db.internal:5432/phasor_prod'
    );

    const dbInspRes = await app.request('/api/plugins/com.phasor.db-lens/invoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        toolName: 'db_lens_inspect',
        args: {
          path: 'data/app.sqlite',
          query: 'SELECT email, role FROM users WHERE id = 2'
        },
        taskId: task.id
      })
    });
    expect(dbInspRes.status).toBe(200);
    const dbInsp = (await dbInspRes.json()) as {
      ok: boolean;
      data: {
        tables: Array<{ name: string; rowCount: number }>;
        rows: Array<{ email: string; role: string }>;
      };
    };
    expect(dbInsp.ok).toBe(true);
    expect(dbInsp.data.tables.find((t) => t.name === 'users')?.rowCount).toBe(2);
    expect(dbInsp.data.rows).toEqual([{ email: 'bob@example.com', role: 'member' }]);

    // Mutating SQL must be strictly rejected by the read-only guard
    const dbMutateRes = await app.request('/api/plugins/com.phasor.db-lens/invoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        toolName: 'db_lens_inspect',
        args: { path: 'data/app.sqlite', query: 'DROP TABLE users' },
        taskId: task.id
      })
    });
    expect(dbMutateRes.status).toBe(400);

    // 2. Env Guard: .env vs .env.example vs source code parity + strict zero-secret leakage
    const envAuditRes = await app.request('/api/plugins/com.phasor.env-guard/invoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ toolName: 'env_guard_audit', args: {}, taskId: task.id })
    });
    expect(envAuditRes.status).toBe(200);
    const envAuditRaw = await envAuditRes.text();
    expect(envAuditRaw).not.toContain('top_secret_api_key_999');
    expect(envAuditRaw).not.toContain('super_secret_db_pw');
    const envAudit = JSON.parse(envAuditRaw) as {
      ok: boolean;
      data: {
        gitignoreProtectsEnv: boolean;
        missingInEnvCount: number;
        missingInExampleCount: number;
        items: Array<{ key: string; status: string; referencedIn: string | null }>;
      };
    };
    expect(envAudit.ok).toBe(true);
    expect(envAudit.data.gitignoreProtectsEnv).toBe(true);
    expect(envAudit.data.missingInEnvCount).toBe(2);
    expect(envAudit.data.missingInExampleCount).toBe(1);
    expect(
      envAudit.data.items.find((i) => i.key === 'MISSING_TEMPLATE_KEY')?.status
    ).toBe('missing_in_env');
    expect(envAudit.data.items.find((i) => i.key === 'CODE_ONLY_TOKEN')).toMatchObject({
      status: 'missing_in_env',
      referencedIn: 'src/auth.ts'
    });
    expect(envAudit.data.items.find((i) => i.key === 'EXTRA_LOCAL_FLAG')?.status).toBe(
      'missing_in_example'
    );

    const envTplRes = await app.request('/api/plugins/com.phasor.env-guard/invoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ toolName: 'env_guard_template', args: {}, taskId: task.id })
    });
    expect(envTplRes.status).toBe(200);
    const envTplRaw = await envTplRes.text();
    expect(envTplRaw).not.toContain('top_secret_api_key_999');
    expect(envTplRaw).toContain('API_SECRET=your_api_secret_here');

    // 3. Git Storyteller: hotspots & file evolution story + blame ownership
    const hotRes = await app.request('/api/plugins/com.phasor.git-storyteller/invoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        toolName: 'git_storyteller_hotspots',
        args: { limitCommits: 50 },
        taskId: task.id
      })
    });
    expect(hotRes.status).toBe(200);
    const hotBody = (await hotRes.json()) as {
      ok: boolean;
      data: { hotspots: Array<{ path: string; commits: number }> };
    };
    expect(hotBody.ok).toBe(true);
    expect(hotBody.data.hotspots[0]).toMatchObject({ path: 'src/auth.ts', commits: 2 });

    const storyRes = await app.request('/api/plugins/com.phasor.git-storyteller/invoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        toolName: 'git_storyteller_file',
        args: { path: 'src/auth.ts', limit: 10 },
        taskId: task.id
      })
    });
    expect(storyRes.status).toBe(200);
    const storyBody = (await storyRes.json()) as {
      ok: boolean;
      data: {
        totalCommitsShown: number;
        ownership: Array<{ author: string; percent: number }>;
        timeline: Array<{ subject: string }>;
      };
    };
    expect(storyBody.ok).toBe(true);
    expect(storyBody.data.totalCommitsShown).toBe(2);
    expect(storyBody.data.ownership[0]).toMatchObject({
      author: 'Phasor Historian',
      percent: 100
    });
    expect(storyBody.data.timeline[0]?.subject).toBe('fix: trim whitespace around CODE_ONLY_TOKEN');
  });
});
