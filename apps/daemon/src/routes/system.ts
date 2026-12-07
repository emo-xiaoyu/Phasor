import {
  type AgentId,
  AgentIdSchema,
  ChannelWebhookSchema,
  CreateQuotaProfileInputSchema,
  CreateSkillInputSchema,
  CustomAcpAgentConfigSchema,
  PhasorSettingsSchema,
  SshHostProfileSchema,
  StartAgentInstallInputSchema,
  StartAgentLoginInputSchema,
  SubmitAgentLoginCodeInputSchema,
  TestProviderInputSchema,
  UpsertSpecialistInputSchema
} from '@phasor/protocol';
import type { Hono } from 'hono';
import type { PhasorRuntime } from '../runtime.js';
import { getRequestRemoteAddress, isLoopbackRemoteAddress } from './middleware.js';

export interface SystemRouteContext {
  host: string;
  port: number;
  dataDir: string;
  bundleMtimeMs: number | null;
  onShutdown?: () => void;
}

export function registerSystemRoutes(
  app: Hono,
  runtime: PhasorRuntime,
  ctx: SystemRouteContext
): void {
  app.get('/api/health', (c) => {
    return c.json({
      ok: true,
      service: 'phasor-daemon',
      pid: process.pid,
      port: ctx.port,
      host: ctx.host,
      dataDir: ctx.dataDir,
      bundleMtimeMs: ctx.bundleMtimeMs,
      activeRunsCount: runtime.getActiveRunCount(),
      startedAt: new Date().toISOString()
    });
  });

  app.post('/api/daemon/shutdown', (c) => {
    const remoteAddress = getRequestRemoteAddress(c);
    if (remoteAddress && !isLoopbackRemoteAddress(remoteAddress)) {
      return c.json({ error: 'Forbidden' }, 403);
    }
    if (ctx.onShutdown) {
      setTimeout(() => {
        ctx.onShutdown?.();
      }, 50).unref?.();
    }
    return c.json({ ok: true });
  });

  app.get('/api/agents', async (c) => {
    const refresh = c.req.query('refresh') === '1';
    return c.json(await runtime.detectAgents(refresh));
  });

  app.get('/api/agents/acp/presets', (c) => {
    return c.json(runtime.listCustomAcpPresets());
  });

  app.post('/api/agents/acp/custom', async (c) => {
    try {
      const body = await c.req.json();
      const parsed = CustomAcpAgentConfigSchema.safeParse(body);
      if (!parsed.success) {
        return c.json({ error: parsed.error.flatten() }, 400);
      }
      const agents = await runtime.upsertCustomAcpAgent(parsed.data);
      return c.json(agents, 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.delete('/api/agents/acp/custom/:id', async (c) => {
    const agents = await runtime.deleteCustomAcpAgent(c.req.param('id'));
    return c.json(agents);
  });

  app.post('/api/agents/acp/probe', async (c) => {
    try {
      const body = (await c.req.json()) as {
        command?: string;
        args?: string[];
        env?: Record<string, string>;
      };
      if (!body?.command?.trim()) {
        return c.json({ error: 'command is required' }, 400);
      }
      const res = await runtime.probeCustomAcpAgent({
        command: body.command,
        args: Array.isArray(body.args) ? body.args : ['acp'],
        env: body.env ?? {}
      });
      return c.json(res);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.get('/api/agents/install-jobs', (c) => {
    return c.json(runtime.listAgentInstallJobs());
  });

  app.post('/api/agents/check-updates', async (c) => {
    let agentId: AgentId | undefined;
    try {
      const body = (await c.req.json()) as { agentId?: string };
      if (body?.agentId) {
        const parsed = AgentIdSchema.safeParse(body.agentId);
        if (!parsed.success) {
          return c.json({ error: 'Invalid agentId' }, 400);
        }
        agentId = parsed.data;
      }
    } catch {
      // Optional JSON body
    }
    return c.json(await runtime.checkAgentUpdates(agentId, true));
  });

  app.post('/api/agents/update-all', async (c) => {
    let useMirror = true;
    try {
      const body = (await c.req.json()) as { useMirror?: boolean };
      if (typeof body?.useMirror === 'boolean') {
        useMirror = body.useMirror;
      }
    } catch {
      // Optional JSON body
    }
    return c.json(await runtime.updateAllOutdatedAgents(useMirror), 201);
  });

  app.post('/api/agents/:id/install', async (c) => {
    const agentParsed = AgentIdSchema.safeParse(c.req.param('id'));
    if (!agentParsed.success) {
      return c.json({ error: 'Invalid agent id' }, 400);
    }
    let body: unknown = {};
    try {
      body = await c.req.json();
    } catch {
      body = {};
    }
    const parsed = StartAgentInstallInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    try {
      return c.json(runtime.startAgentInstall(agentParsed.data, parsed.data), 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.post('/api/agents/install-jobs/:jobId/cancel', (c) => {
    const job = runtime.cancelAgentInstall(c.req.param('jobId'));
    if (!job) return c.json({ error: 'Install job not found' }, 404);
    return c.json(job);
  });

  app.get('/api/agents/login-sessions', (c) => {
    return c.json(runtime.listAgentLoginSessions());
  });

  app.post('/api/agents/:id/login', async (c) => {
    const agentParsed = AgentIdSchema.safeParse(c.req.param('id'));
    if (!agentParsed.success) {
      return c.json({ error: 'Invalid agent id' }, 400);
    }
    let body: unknown = {};
    try {
      body = await c.req.json();
    } catch {
      body = {};
    }
    const parsed = StartAgentLoginInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    try {
      return c.json(await runtime.startAgentLogin(agentParsed.data, parsed.data), 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.post('/api/agents/login-sessions/:sessionId/code', async (c) => {
    const body = await c.req.json();
    const parsed = SubmitAgentLoginCodeInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    const session = runtime.submitAgentLoginCode(c.req.param('sessionId'), parsed.data.code);
    if (!session) return c.json({ error: 'Login session not found' }, 404);
    return c.json(session);
  });

  app.post('/api/agents/login-sessions/:sessionId/cancel', (c) => {
    const session = runtime.cancelAgentLogin(c.req.param('sessionId'));
    if (!session) return c.json({ error: 'Login session not found' }, 404);
    return c.json(session);
  });

  app.get('/api/specialists', (c) => c.json(runtime.listSpecialists()));

  app.post('/api/specialists', async (c) => {
    const body = await c.req.json();
    const parsed = UpsertSpecialistInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    return c.json(runtime.upsertSpecialist(parsed.data), 201);
  });

  app.delete('/api/specialists/:id', (c) => {
    const ok = runtime.deleteSpecialist(c.req.param('id'));
    if (!ok) return c.json({ error: 'Specialist not found' }, 404);
    return c.json({ ok: true });
  });

  app.get('/api/settings', (c) => {
    return c.json({
      settings: runtime.getSanitizedSettings(),
      systemProxy: runtime.getSystemProxyInfo().systemProxy
    });
  });

  app.patch('/api/settings', async (c) => {
    const body = await c.req.json();
    const parsed = PhasorSettingsSchema.partial().safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    const updated = runtime.updateSettings(parsed.data);
    return c.json({
      settings: updated,
      systemProxy: runtime.getSystemProxyInfo().systemProxy
    });
  });

  app.post('/api/settings/test-endpoint', async (c) => {
    const body = (await c.req.json()) as { url?: string };
    if (!body.url) return c.json({ error: 'Missing url' }, 400);
    return c.json(await runtime.testEndpointConnectivity(body.url));
  });

  app.post('/api/settings/open-path', async (c) => {
    const body = (await c.req.json()) as { path?: string };
    if (!body.path) return c.json({ error: 'Missing path' }, 400);
    const ok = await runtime.openLocalPath(body.path);
    if (!ok) return c.json({ error: 'Path not allowed' }, 403);
    return c.json({ ok: true });
  });

  app.post('/api/settings/open-url', async (c) => {
    const remoteAddress = getRequestRemoteAddress(c);
    if (remoteAddress && !isLoopbackRemoteAddress(remoteAddress)) {
      return c.json({ error: 'Forbidden' }, 403);
    }
    const body = (await c.req.json()) as { url?: string };
    if (!body.url) return c.json({ error: 'Missing url' }, 400);
    const ok = await runtime.openExternalUrl(body.url);
    if (!ok) return c.json({ error: 'Invalid URL' }, 400);
    return c.json({ ok: true });
  });

  app.get('/api/fs/directories', (c) => {
    return c.json(runtime.listLocalDirectories(c.req.query('path')));
  });

  app.post('/api/fs/pick-folder', async (c) => {
    const remoteAddress = getRequestRemoteAddress(c);
    if (remoteAddress && !isLoopbackRemoteAddress(remoteAddress)) {
      return c.json({ path: null, canceled: false, supported: false });
    }
    let initialPath: string | undefined;
    try {
      const body = (await c.req.json()) as { initialPath?: string };
      if (typeof body?.initialPath === 'string') {
        initialPath = body.initialPath;
      }
    } catch {
      // Optional JSON body
    }
    return c.json(await runtime.pickLocalFolderDialog(initialPath));
  });

  app.post('/api/providers/fetch-models', async (c) => {
    const body = (await c.req.json()) as {
      providerId?: string;
      baseUrl?: string;
      apiKey?: string;
      protocol?: 'anthropic' | 'openai';
    };
    if (!body.baseUrl) return c.json({ error: 'Missing baseUrl' }, 400);
    return c.json(
      await runtime.fetchProviderModels({
        providerId: body.providerId,
        baseUrl: body.baseUrl,
        apiKey: body.apiKey,
        protocol: body.protocol
      })
    );
  });

  app.post('/api/settings/providers/test', async (c) => {
    const body = await c.req.json();
    const parsed = TestProviderInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    return c.json(await runtime.testProviderConnection(parsed.data));
  });

  app.post('/api/plugins/:id/sync', async (c) => {
    try {
      return c.json(await runtime.syncTaskPlugin(c.req.param('id')));
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.get('/api/permissions/allowlist', (c) => {
    return c.json(runtime.listAllowedTools());
  });

  app.delete('/api/permissions/allowlist', async (c) => {
    const scopeKey = c.req.query('scopeKey');
    const toolName = c.req.query('toolName');
    if (scopeKey) {
      return c.json({ ok: runtime.revokeAllowedTool(scopeKey, toolName || undefined) });
    }
    try {
      const body = (await c.req.json()) as { scopeKey?: string; toolName?: string };
      if (!body.scopeKey) return c.json({ error: 'Missing scopeKey' }, 400);
      return c.json({ ok: runtime.revokeAllowedTool(body.scopeKey, body.toolName) });
    } catch {
      return c.json({ error: 'Missing scopeKey' }, 400);
    }
  });

  app.get('/api/skills', (c) => c.json(runtime.listSkills()));

  app.get('/api/skills/content', (c) => {
    const filePath = c.req.query('path');
    if (!filePath) return c.json({ error: 'Missing path' }, 400);
    const content = runtime.readSkillContent(filePath);
    if (content === null) return c.json({ error: 'Skill file not found or forbidden' }, 404);
    return c.json({ path: filePath, content });
  });

  app.post('/api/skills', async (c) => {
    const body = await c.req.json();
    const parsed = CreateSkillInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    return c.json(runtime.createSkill(parsed.data), 201);
  });

  app.delete('/api/skills/:slug', (c) => {
    const ok = runtime.deleteSkill(c.req.param('slug'));
    if (!ok) return c.json({ error: 'Custom skill not found' }, 404);
    return c.json({ ok: true });
  });

  app.get('/api/mcp/servers', (c) => c.json(runtime.listMcpServers()));

  app.post('/api/mcp/probe', async (c) => {
    const body = (await c.req.json()) as {
      transport?: 'stdio' | 'http';
      command?: string | null;
      args?: string[];
      url?: string | null;
    };
    if (!body.transport) return c.json({ error: 'Missing transport' }, 400);
    return c.json(
      await runtime.probeMcp({
        transport: body.transport,
        command: body.command ?? null,
        args: body.args ?? [],
        url: body.url ?? null
      })
    );
  });

  app.post('/api/mcp/sync', (c) => {
    return c.json(runtime.syncMcpToLocal());
  });

  app.get('/api/channels/info', (c) => {
    return c.json(runtime.getLanAccessInfo(ctx.host, ctx.port));
  });

  app.post('/api/channels/test-webhook', async (c) => {
    const body = await c.req.json();
    const parsed = ChannelWebhookSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    return c.json(await runtime.testWebhook(parsed.data));
  });

  app.get('/api/remote/wsl', async (c) => {
    return c.json(await runtime.getWslDistros());
  });

  app.post('/api/remote/test-ssh', async (c) => {
    const body = await c.req.json();
    const parsed = SshHostProfileSchema.partial().safeParse(body);
    if (!parsed.success || !parsed.data.host || !parsed.data.user) {
      return c.json({ error: 'Missing host or user' }, 400);
    }
    return c.json(
      await runtime.testSsh({
        host: parsed.data.host,
        port: parsed.data.port ?? 22,
        user: parsed.data.user,
        identityFile: parsed.data.identityFile
      })
    );
  });

  app.get('/api/system/diagnostics', (c) => {
    return c.json(runtime.getSystemDiagnostics());
  });

  app.post('/api/system/clear-cache', (c) => {
    return c.json(runtime.clearCachesAndLogs());
  });

  app.get('/api/system/export', (c) => {
    return c.json(runtime.getSanitizedSettings());
  });

  app.post('/api/system/import', async (c) => {
    const body = await c.req.json();
    const parsed = PhasorSettingsSchema.partial().safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    return c.json({ settings: runtime.updateSettings(parsed.data) });
  });

  app.get('/api/quotas', (c) => c.json(runtime.listQuotaProfiles()));

  app.post('/api/quotas', async (c) => {
    const body = await c.req.json();
    const parsed = CreateQuotaProfileInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    return c.json(runtime.createQuotaProfile(parsed.data), 201);
  });

  app.patch('/api/quotas/:id', async (c) => {
    const body = await c.req.json();
    const updated = runtime.updateQuotaProfile(c.req.param('id'), body);
    if (!updated) return c.json({ error: 'Quota profile not found' }, 404);
    return c.json(updated);
  });

  app.post('/api/quotas/:id/set-default', (c) => {
    const updated = runtime.setDefaultQuotaProfile(c.req.param('id'));
    if (!updated) return c.json({ error: 'Quota profile not found' }, 404);
    return c.json(updated);
  });

  app.delete('/api/quotas/:id', (c) => {
    const ok = runtime.deleteQuotaProfile(c.req.param('id'));
    if (!ok) return c.json({ error: 'Quota profile not found' }, 404);
    return c.json({ ok: true });
  });
}
