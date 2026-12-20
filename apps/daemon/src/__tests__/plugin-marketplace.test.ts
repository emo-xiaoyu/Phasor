import fs from 'node:fs';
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
    expect(registry.plugins.length).toBeGreaterThanOrEqual(8);
    expect(registry.plugins.some((p) => p.id === 'com.phasor.github-issues' && p.verified)).toBe(true);
    expect(registry.plugins.some((p) => p.id === 'com.phasor.architecture-radar' && p.verified)).toBe(true);

    const installRes = await app.request('/api/plugins/install', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ marketplaceId: 'com.phasor.architecture-radar', trustPermissions: true })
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

    const traversalRes = await app.request('/api/plugins/com.phasor.architecture-radar/ui/..%2Fphasor-plugin.json');
    expect(traversalRes.status).toBe(404);

    // Uninstall cleanly
    const delRes = await app.request('/api/plugins/com.phasor.architecture-radar', { method: 'DELETE' });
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
    expect(
      runtime.getRawSettings().pluginStates['acme-internal-tracker']?.config.apiKey
    ).toBe('super-secret-acme-token');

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
    expect(body.result.content[0]?.text).toMatch(/not declared in phasor-plugin\.json permissions/i);
  });
});
