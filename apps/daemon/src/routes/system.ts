import os from 'node:os';
import path from 'node:path';
import {
  type AgentId,
  AgentIdSchema,
  ChannelWebhookSchema,
  ConnectRuntimeTargetInputSchema,
  CreateQuotaProfileInputSchema,
  CreateSkillInputSchema,
  CustomAcpAgentConfigSchema,
  HeartbeatJobSchema,
  type PhasorSettings,
  PhasorSettingsSchema,
  RegisterMobileDeviceInputSchema,
  SshHostProfileSchema,
  StartAgentInstallInputSchema,
  StartAgentLoginInputSchema,
  SubmitAgentLoginCodeInputSchema,
  TestProviderInputSchema,
  UpsertSpecialistInputSchema,
  UsageTimeRangeSchema,
  VoiceCorrectInputSchema,
  VoiceTranscribeInputSchema,
  WebSearchProviderSchema,
  WorkflowTemplateSchema
} from '@phasor/protocol';
import type { Hono } from 'hono';
import type { PhasorRuntime } from '../runtime.js';
import type { HeartbeatScheduler } from '../services/heartbeat.js';
import {
  handleMcpJsonRpc,
  type McpJsonRpcRequest,
  PHASOR_MCP_PROTOCOL_VERSION,
  PHASOR_MCP_TOOLS
} from '../services/mcp-server.js';
import { generateAccessToken, type PairingManager } from '../services/pairing.js';
import type { RemoteBridgeManager } from '../services/remote-bridge.js';
import type { ResourceMonitorService } from '../services/resource-monitor.js';
import { generateRelayCredentials, inspectRemoteAccessOverview } from '../services/tunnel.js';
import {
  cancelAppUpdateDownload,
  checkForUpdates,
  getAppUpdateDownloadState,
  installDownloadedAppUpdate,
  startAppUpdateDownload
} from '../services/updater.js';
import {
  applyVoiceHotwords,
  collectProjectHotwords,
  getVoiceStatus,
  transcribeVoiceAudio
} from '../services/voice.js';
import type { WorkflowEngine } from '../services/workflow-engine.js';
import {
  getRequestRemoteAddress,
  isLoopbackRemoteAddress,
  timingSafeTokenEqual
} from './middleware.js';

export interface SystemRouteContext {
  host: string;
  port: number;
  dataDir: string;
  bundleMtimeMs: number | null;
  remoteBridge?: RemoteBridgeManager;
  pairingManager?: PairingManager;
  heartbeatScheduler?: HeartbeatScheduler;
  workflowEngine?: WorkflowEngine;
  resourceMonitor?: ResourceMonitorService;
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
      platform: process.platform,
      arch: process.arch,
      hostname: os.hostname(),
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
    return c.json(await runtime.detectAgents(refresh, { allowAntigravityCliProbe: refresh }));
  });

  app.get('/api/agents/:id/commands', (c) => {
    const agentId = c.req.param('id');
    const taskId = c.req.query('taskId') || undefined;
    return c.json({
      agentId,
      commands: runtime.listAgentSlashCommands(agentId, taskId)
    });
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

  app.post('/api/agents/:id/quota-reset', async (c) => {
    const agentParsed = AgentIdSchema.safeParse(c.req.param('id'));
    if (!agentParsed.success) {
      return c.json({ error: 'Invalid agent id' }, 400);
    }
    try {
      const result = await runtime.redeemAgentQuotaResetCard(agentParsed.data);
      return c.json(result);
    } catch (err) {
      return c.json(
        {
          ok: false,
          agentId: agentParsed.data,
          message: err instanceof Error ? err.message : String(err),
          remainingCount: null,
          requiresWebConsole: false,
          manageUrl: null
        },
        500
      );
    }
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
    const body = (await c.req.json()) as unknown;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return c.json({ error: 'Settings patch must be a JSON object' }, 400);
    }
    const isPlainObj = (v: unknown): v is Record<string, unknown> =>
      Boolean(v) && typeof v === 'object' && !Array.isArray(v);
    const deepMergeSection = (
      base: Record<string, unknown>,
      patch: Record<string, unknown>
    ): Record<string, unknown> => {
      const out: Record<string, unknown> = { ...base };
      for (const [k, v] of Object.entries(patch)) {
        if (v === undefined) continue;
        if (isPlainObj(v) && isPlainObj(out[k])) {
          out[k] = deepMergeSection(out[k] as Record<string, unknown>, v);
        } else {
          out[k] = v;
        }
      }
      return out;
    };
    const currentSanitized = runtime.getSanitizedSettings() as unknown as Record<string, unknown>;
    const mergedCandidate = deepMergeSection(currentSanitized, body as Record<string, unknown>);
    const parsed = PhasorSettingsSchema.safeParse(mergedCandidate);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    const patchedSections: Record<string, unknown> = {};
    for (const key of Object.keys(body as Record<string, unknown>)) {
      if (key in parsed.data) {
        patchedSections[key] = (parsed.data as Record<string, unknown>)[key];
      }
    }
    const updated = runtime.updateSettings(patchedSections as Partial<PhasorSettings>);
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
    const body = (await c.req.json()) as {
      path?: string;
      app?: 'explorer' | 'default' | 'vscode' | 'cursor' | 'notepad';
    };
    if (!body.path) return c.json({ error: 'Missing path' }, 400);
    const allowedApps = new Set(['explorer', 'default', 'vscode', 'cursor', 'notepad']);
    const targetApp = body.app && allowedApps.has(body.app) ? body.app : 'explorer';
    const res = await runtime.openLocalPathDetailed(body.path, targetApp);
    if (!res.ok) {
      const status = res.error === 'Path not allowed' ? 403 : 400;
      return c.json({ error: res.error ?? 'Failed to open path' }, status);
    }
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

  app.get('/api/providers/balances', async (c) => {
    const force = c.req.query('force') === '1' || c.req.query('force') === 'true';
    const balances = await runtime.probeProviderBalances(force);
    return c.json({ balances });
  });

  app.post('/api/providers/fetch-models', async (c) => {
    const body = (await c.req.json()) as {
      providerId?: string;
      baseUrl?: string;
      apiKey?: string;
      protocol?: 'anthropic' | 'openai' | 'openai-responses';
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

  app.post('/api/mcp/builtin/sync', async (c) => {
    let body: { targetIds?: string[] } = {};
    try {
      body = (await c.req.json()) as { targetIds?: string[] };
    } catch {
      body = {};
    }
    return c.json(runtime.syncBuiltinMcpToLocal(body.targetIds));
  });

  app.get('/api/mcp/server-info', (c) => {
    const clientHost = ctx.host === '0.0.0.0' ? '127.0.0.1' : ctx.host;
    const httpUrl = `http://${clientHost}:${ctx.port}/api/mcp/rpc`;
    const bridge = runtime.getBuiltinMcpBridgeInfo();
    const workbenchLocalTools = [
      {
        name: 'phasor_get_task_context',
        description: 'Read current task metadata, checklist, parent topic, and child sub-topics.'
      },
      {
        name: 'phasor_update_checklist',
        description: 'Update or check off checklist items on the current Phasor task.'
      },
      {
        name: 'phasor_spawn_subtopic',
        description: 'Spawn a sub-topic under the current Phasor task for parallel collaboration.'
      },
      {
        name: 'phasor_advance_status',
        description: 'Advance the current Phasor task status on the Kanban board.'
      }
    ];
    return c.json({
      name: 'phasor-workbench',
      version: '1.1.0',
      protocolVersion: PHASOR_MCP_PROTOCOL_VERSION,
      httpUrl,
      stdioCommand: 'node',
      stdioArgs: [bridge.scriptPath],
      targets: bridge.targets,
      tools: [
        ...workbenchLocalTools,
        ...PHASOR_MCP_TOOLS.map((tool) => ({
          name: tool.name,
          description: tool.description
        }))
      ]
    });
  });

  app.post('/api/mcp/rpc', async (c) => {
    const body = (await c.req.json()) as McpJsonRpcRequest | McpJsonRpcRequest[];
    const callerCtx = {
      taskId: c.req.header('x-phasor-task-id')?.trim() || undefined,
      runId: c.req.header('x-phasor-run-id')?.trim() || undefined,
      viaStdioBridge: c.req.header('x-phasor-mcp-bridge')?.trim() === 'stdio'
    };
    if (Array.isArray(body)) {
      const results = (
        await Promise.all(body.map((item) => handleMcpJsonRpc(runtime, item, callerCtx)))
      ).filter((item) => item !== null);
      if (results.length === 0) return c.body(null, 204);
      return c.json(results);
    }
    const res = await handleMcpJsonRpc(runtime, body, callerCtx);
    if (res === null) return c.body(null, 204);
    return c.json(res);
  });

  app.get('/api/automation/heartbeats', (c) => {
    const scheduler = ctx.heartbeatScheduler;
    return c.json(scheduler ? scheduler.listJobs() : []);
  });

  app.post('/api/automation/heartbeats', async (c) => {
    const scheduler = ctx.heartbeatScheduler;
    if (!scheduler) return c.json({ error: 'Heartbeat scheduler unavailable' }, 503);
    const body = await c.req.json();
    const parsed = HeartbeatJobSchema.partial({ id: true }).safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    try {
      return c.json(scheduler.upsertJob(parsed.data), 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.delete('/api/automation/heartbeats/:id', (c) => {
    const scheduler = ctx.heartbeatScheduler;
    if (!scheduler) return c.json({ error: 'Heartbeat scheduler unavailable' }, 503);
    const ok = scheduler.deleteJob(c.req.param('id'));
    if (!ok) return c.json({ error: 'Heartbeat job not found' }, 404);
    return c.json({ ok: true });
  });

  app.post('/api/automation/heartbeats/:id/trigger', async (c) => {
    const scheduler = ctx.heartbeatScheduler;
    if (!scheduler) return c.json({ error: 'Heartbeat scheduler unavailable' }, 503);
    try {
      return c.json(await scheduler.triggerJob(c.req.param('id')));
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 404);
    }
  });

  app.get('/api/workflows/templates', (c) => {
    return c.json(ctx.workflowEngine ? ctx.workflowEngine.listTemplates() : []);
  });

  app.post('/api/workflows/templates', async (c) => {
    const engine = ctx.workflowEngine;
    if (!engine) return c.json({ error: 'Workflow engine unavailable' }, 503);
    const body = await c.req.json();
    const parsed = WorkflowTemplateSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    try {
      return c.json(engine.upsertTemplate(parsed.data), 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.delete('/api/workflows/templates/:id', (c) => {
    const engine = ctx.workflowEngine;
    if (!engine) return c.json({ error: 'Workflow engine unavailable' }, 503);
    const ok = engine.deleteTemplate(c.req.param('id'));
    if (!ok) return c.json({ error: 'Workflow template not found' }, 404);
    return c.json({ ok: true });
  });

  app.get('/api/workflows/runs', (c) => {
    return c.json(ctx.workflowEngine ? ctx.workflowEngine.listRuns() : []);
  });

  app.post('/api/workflows/templates/:id/run', async (c) => {
    const engine = ctx.workflowEngine;
    if (!engine) return c.json({ error: 'Workflow engine unavailable' }, 503);
    const body = (await c.req.json()) as { repoPath?: string; topic?: string };
    if (!body?.repoPath?.trim()) {
      return c.json({ error: 'Missing repoPath' }, 400);
    }
    try {
      return c.json(
        engine.startWorkflow(c.req.param('id'), {
          repoPath: body.repoPath.trim(),
          topic: body.topic
        }),
        201
      );
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.post('/api/workflows/runs/:id/cancel', (c) => {
    const engine = ctx.workflowEngine;
    if (!engine) return c.json({ error: 'Workflow engine unavailable' }, 503);
    const run = engine.cancelRun(c.req.param('id'));
    if (!run) return c.json({ error: 'Workflow run not found' }, 404);
    return c.json(run);
  });

  app.get('/api/channels/info', (c) => {
    return c.json(runtime.getLanAccessInfo(ctx.host, ctx.port));
  });

  app.get('/api/auth/status', (c) => {
    const cfg = runtime.getAccessControlConfig();
    const remoteAddress = getRequestRemoteAddress(c);
    const isLoopback = !remoteAddress || isLoopbackRemoteAddress(remoteAddress);
    if (isLoopback) {
      return c.json({
        authenticated: true,
        requireAccessToken: cfg.requireAccessToken,
        allowLanAccess: cfg.allowLanAccess,
        isLoopback: true
      });
    }
    if (!cfg.allowLanAccess) {
      return c.json({
        authenticated: false,
        requireAccessToken: cfg.requireAccessToken,
        allowLanAccess: false,
        isLoopback: false
      });
    }
    if (!cfg.requireAccessToken) {
      return c.json({
        authenticated: true,
        requireAccessToken: false,
        allowLanAccess: true,
        isLoopback: false
      });
    }

    if (!cfg.accessToken) {
      return c.json({
        authenticated: false,
        requireAccessToken: true,
        allowLanAccess: true,
        isLoopback: false
      });
    }
    const authHeader = c.req.header('authorization') ?? '';
    const bearer = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
    const queryToken = c.req.query('token') ?? '';
    const provided = bearer || queryToken;
    return c.json({
      authenticated: timingSafeTokenEqual(provided, cfg.accessToken),
      requireAccessToken: cfg.requireAccessToken,
      allowLanAccess: cfg.allowLanAccess,
      isLoopback: false
    });
  });

  app.post('/api/auth/pair/create', async (c) => {
    const pairing = ctx.pairingManager;
    if (!pairing) {
      return c.json({ error: 'Pairing manager unavailable' }, 503);
    }
    let ttlSec = 300;
    try {
      const body = (await c.req.json()) as { ttlSec?: number };
      if (typeof body?.ttlSec === 'number' && Number.isFinite(body.ttlSec)) {
        ttlSec = body.ttlSec;
      }
    } catch {
      // Optional JSON body
    }

    const cfg = runtime.getAccessControlConfig();
    const settings = runtime.getSanitizedSettings();
    let token = cfg.accessToken;
    if (!token) {
      token = generateAccessToken();
      runtime.updateSettings({
        channels: {
          ...settings.channels,
          allowLanAccess: true,
          requireAccessToken: true,
          accessToken: token
        }
      });
    } else if (!cfg.requireAccessToken || !cfg.allowLanAccess) {
      runtime.updateSettings({
        channels: {
          ...settings.channels,
          allowLanAccess: true,
          requireAccessToken: true
        }
      });
    }

    const created = pairing.createPairingCode(ttlSec);
    const lanInfo = runtime.getLanAccessInfo(ctx.host, ctx.port);
    const baseUrls =
      lanInfo.lanUrls.length > 0 ? lanInfo.lanUrls : [`http://127.0.0.1:${ctx.port}`];
    const pairUrls = baseUrls.map((u) => `${u.replace(/\/+$/, '')}/?pair=${created.rawCode}`);

    runtime.log('info', 'auth', `Generated one-time mobile pairing code (ttl=${created.ttlSec}s)`);
    return c.json({
      code: created.code,
      expiresAt: created.expiresAt,
      ttlSec: created.ttlSec,
      pairUrls,
      requireAccessToken: true
    });
  });

  app.post('/api/auth/pair/exchange', async (c) => {
    const pairing = ctx.pairingManager;
    if (!pairing) {
      return c.json({ error: 'Pairing manager unavailable' }, 503);
    }
    const cfg = runtime.getAccessControlConfig();
    const remoteAddress = getRequestRemoteAddress(c);
    const isLoopback = !remoteAddress || isLoopbackRemoteAddress(remoteAddress);
    if (!isLoopback && !cfg.allowLanAccess) {
      return c.json({ error: 'LAN access is disabled' }, 403);
    }

    const body = (await c.req.json()) as { code?: string; deviceName?: string };
    if (!body?.code || typeof body.code !== 'string') {
      return c.json({ error: 'Missing pairing code' }, 400);
    }

    const redeemed = pairing.redeemPairingCode(body.code);
    if (!redeemed.ok) {
      runtime.log('warn', 'auth', `Pairing code exchange failed: ${redeemed.reason}`);
      return c.json({ error: redeemed.reason }, 401);
    }

    let token = cfg.accessToken;
    if (!token) {
      token = generateAccessToken();
      const settings = runtime.getSanitizedSettings();
      runtime.updateSettings({
        channels: {
          ...settings.channels,
          requireAccessToken: true,
          accessToken: token
        }
      });
    }

    const deviceName = typeof body.deviceName === 'string' ? body.deviceName.slice(0, 80) : undefined;
    runtime.log('info', 'auth', `Mobile device paired successfully${deviceName ? ` (${deviceName})` : ''}`);
    return c.json({
      ok: true,
      accessToken: token,
      ...(deviceName ? { deviceName } : {}),
      pairedAt: new Date().toISOString()
    });
  });

  app.post('/api/auth/token/rotate', (c) => {
    const settings = runtime.getSanitizedSettings();
    const nextToken = generateAccessToken();
    runtime.updateSettings({
      channels: {
        ...settings.channels,
        requireAccessToken: true,
        accessToken: nextToken
      }
    });
    ctx.pairingManager?.clearAll();
    runtime.log('info', 'auth', 'Rotated LAN access token and cleared active pairing codes');
    return c.json({ ok: true, requireAccessToken: true });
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

  app.get('/api/remote/targets', async (c) => {
    const bridge = ctx.remoteBridge;
    if (!bridge) {
      return c.json({ activeTargetId: 'local', targets: [] });
    }
    const settings = runtime.getSanitizedSettings();
    const wslDistros = await runtime.getWslDistros();
    const targets = bridge.buildAvailableTargets(wslDistros, settings.remote.sshHosts);
    const savedActive = settings.remote.activeTargetId || 'local';
    const activeEntry = targets.find((t) => t.target.id === savedActive);
    const activeTargetId =
      activeEntry && activeEntry.state.status === 'connected' ? savedActive : 'local';
    return c.json({ activeTargetId, targets });
  });

  app.post('/api/remote/targets/connect', async (c) => {
    const bridge = ctx.remoteBridge;
    if (!bridge) {
      return c.json({ error: 'Remote bridge unavailable' }, 503);
    }
    const body = await c.req.json();
    const parsed = ConnectRuntimeTargetInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    const settings = runtime.getSanitizedSettings();
    const wslDistros = await runtime.getWslDistros();
    const available = bridge.buildAvailableTargets(wslDistros, settings.remote.sshHosts);
    const entry = available.find((item) => item.target.id === parsed.data.targetId);
    if (!entry) {
      return c.json({ error: `Runtime target not found: ${parsed.data.targetId}` }, 404);
    }

    const target = {
      ...entry.target,
      ...(parsed.data.autoBootstrap !== undefined
        ? { autoBootstrap: parsed.data.autoBootstrap }
        : {}),
      ...(parsed.data.remotePort !== undefined ? { remotePort: parsed.data.remotePort } : {}),
      ...(parsed.data.remoteDaemonCommand !== undefined
        ? { remoteDaemonCommand: parsed.data.remoteDaemonCommand }
        : {})
    };
    const state = await bridge.connectTarget(target);
    let activeTargetId = settings.remote.activeTargetId || 'local';
    if (state.status === 'connected') {
      activeTargetId = target.id;
      runtime.updateSettings({
        remote: { ...settings.remote, activeTargetId }
      });
    }
    return c.json({ state, activeTargetId }, state.status === 'error' ? 502 : 200);
  });

  app.post('/api/remote/targets/disconnect', async (c) => {
    const bridge = ctx.remoteBridge;
    if (!bridge) {
      return c.json({ error: 'Remote bridge unavailable' }, 503);
    }
    const body = (await c.req.json()) as { targetId?: string };
    if (!body?.targetId) {
      return c.json({ error: 'Missing targetId' }, 400);
    }
    const state = await bridge.disconnectTarget(body.targetId);
    const settings = runtime.getSanitizedSettings();
    let activeTargetId = settings.remote.activeTargetId || 'local';
    if (activeTargetId === body.targetId) {
      activeTargetId = 'local';
      runtime.updateSettings({
        remote: { ...settings.remote, activeTargetId: 'local' }
      });
    }
    return c.json({ ok: true, state, activeTargetId });
  });

  app.post('/api/remote/targets/select', async (c) => {
    const bridge = ctx.remoteBridge;
    if (!bridge) {
      return c.json({ error: 'Remote bridge unavailable' }, 503);
    }
    const body = (await c.req.json()) as { targetId?: string };
    const targetId = body?.targetId || 'local';
    const state = bridge.getConnectionState(targetId);
    if (state?.status !== 'connected') {
      return c.json({ error: `Target "${targetId}" is not connected` }, 400);
    }
    const settings = runtime.getSanitizedSettings();
    runtime.updateSettings({
      remote: { ...settings.remote, activeTargetId: targetId }
    });
    return c.json({ activeTargetId: targetId, state });
  });

  app.get('/api/system/diagnostics', (c) => {
    return c.json(runtime.getSystemDiagnostics());
  });

  app.get('/api/system/resources', (c) => {
    if (!ctx.resourceMonitor) {
      return c.json({ error: 'Resource monitor unavailable' }, 503);
    }
    return c.json(ctx.resourceMonitor.getLatestSnapshot());
  });

  app.post('/api/system/resources/kill', async (c) => {
    if (!ctx.resourceMonitor) {
      return c.json({ error: 'Resource monitor unavailable' }, 503);
    }
    try {
      const body = (await c.req.json()) as { pid?: number };
      const pid = Number(body?.pid);
      if (!Number.isInteger(pid) || pid <= 1) {
        return c.json({ error: 'Valid pid is required' }, 400);
      }
      return c.json(ctx.resourceMonitor.killProcess(pid));
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.get('/api/remote/tunnels', async (c) => {
    const rawSettings = runtime.getRawSettings();
    const overview = await inspectRemoteAccessOverview(ctx.port, rawSettings.remote?.relay);
    return c.json(overview);
  });

  app.post('/api/remote/relay/generate-secret', (c) => {
    return c.json(generateRelayCredentials());
  });

  app.get('/api/mobile/devices', (c) => {
    return c.json({ devices: runtime.mobileDevices.list() });
  });

  app.post('/api/mobile/devices/register', async (c) => {
    try {
      const body = await c.req.json();
      const parsed = RegisterMobileDeviceInputSchema.safeParse(body);
      if (!parsed.success) {
        return c.json({ error: parsed.error.flatten() }, 400);
      }
      return c.json(runtime.mobileDevices.register(parsed.data), 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.delete('/api/mobile/devices/:deviceId', (c) => {
    const ok = runtime.mobileDevices.remove(c.req.param('deviceId'));
    if (!ok) return c.json({ error: 'Mobile device not found' }, 404);
    return c.json({ ok: true });
  });

  app.get('/api/mobile/push/status', (c) => {
    return c.json(runtime.mobilePush.getStatus());
  });

  app.post('/api/mobile/push/test', async (c) => {
    let body: { title?: string; body?: string; taskId?: string } = {};
    try {
      body = (await c.req.json()) as { title?: string; body?: string; taskId?: string };
    } catch {
      body = {};
    }
    const deliveries = await runtime.mobilePush.dispatchToAll({
      title: body.title?.trim() || 'Phasor Test Push',
      body: body.body?.trim() || 'Mobile push channel is connected.',
      category: 'test',
      taskId: body.taskId
    });
    return c.json({ count: deliveries.length, deliveries });
  });

  app.get('/api/voice/status', (c) => {
    const taskId = c.req.query('taskId');
    const task = taskId ? runtime.getTask(taskId) : undefined;
    return c.json(getVoiceStatus(runtime.getRawSettings(), task));
  });

  app.post('/api/voice/correct', async (c) => {
    try {
      const body = await c.req.json();
      const parsed = VoiceCorrectInputSchema.safeParse(body);
      if (!parsed.success) {
        return c.json({ error: parsed.error.flatten() }, 400);
      }
      const settings = runtime.getRawSettings();
      const task = parsed.data.taskId ? runtime.getTask(parsed.data.taskId) : undefined;
      const hotwords = [
        ...collectProjectHotwords(settings, task),
        ...parsed.data.extraHotwords
      ];
      return c.json(applyVoiceHotwords(parsed.data.text, hotwords));
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.post('/api/voice/transcribe', async (c) => {
    try {
      const body = await c.req.json();
      const parsed = VoiceTranscribeInputSchema.safeParse(body);
      if (!parsed.success) {
        return c.json({ error: parsed.error.flatten() }, 400);
      }
      const settings = runtime.getRawSettings();
      const task = parsed.data.taskId ? runtime.getTask(parsed.data.taskId) : undefined;
      const result = await transcribeVoiceAudio(parsed.data, settings, task);
      return c.json(result);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.get('/api/analytics/usage', (c) => {
    const rawRange = c.req.query('range') || '7d';
    const parsedRange = UsageTimeRangeSchema.safeParse(rawRange);
    const range = parsedRange.success ? parsedRange.data : '7d';
    const agentId = c.req.query('agentId') || null;
    const repoPath = c.req.query('repoPath') || null;
    return c.json(runtime.getUsageAnalytics({ range, agentId, repoPath }));
  });

  app.post('/api/web-search/query', async (c) => {
    try {
      const body = (await c.req.json()) as {
        query?: string;
        maxResults?: number;
        provider?: string;
        bypassEnabledCheck?: boolean;
      };
      const query = typeof body.query === 'string' ? body.query.trim() : '';
      if (!query) {
        return c.json({ error: 'Search query is required' }, 400);
      }
      const parsedProv = body.provider ? WebSearchProviderSchema.safeParse(body.provider) : null;
      const res = await runtime.executeWebSearch({
        query,
        ...(typeof body.maxResults === 'number' ? { maxResults: body.maxResults } : {}),
        ...(parsedProv?.success ? { provider: parsedProv.data } : {}),
        bypassEnabledCheck: Boolean(body.bypassEnabledCheck)
      });
      return c.json(res);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.post('/api/web-search/fetch', async (c) => {
    try {
      const body = (await c.req.json()) as { url?: string; maxChars?: number };
      const url = typeof body.url === 'string' ? body.url.trim() : '';
      if (!url) {
        return c.json({ error: 'URL is required' }, 400);
      }
      const res = await runtime.executeWebFetch({
        url,
        ...(typeof body.maxChars === 'number' ? { maxChars: body.maxChars } : {})
      });
      return c.json(res);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.get('/api/system/update-check', async (c) => {
    const currentVersion = c.req.query('currentVersion') || undefined;
    return c.json(await checkForUpdates(currentVersion));
  });

  app.get('/api/system/update-status', (c) => {
    return c.json(getAppUpdateDownloadState());
  });

  app.post('/api/system/update-download', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      downloadUrl?: string;
      version?: string;
      fileName?: string;
      useMirror?: boolean;
    };
    if (!body.downloadUrl || !body.version) {
      return c.json({ error: 'downloadUrl and version are required' }, 400);
    }
    return c.json(
      startAppUpdateDownload({
        downloadUrl: body.downloadUrl,
        version: body.version,
        fileName: body.fileName,
        useMirror: Boolean(body.useMirror)
      }),
      201
    );
  });

  app.post('/api/system/update-cancel', (c) => {
    return c.json(cancelAppUpdateDownload());
  });

  app.post('/api/system/update-install', (c) => {
    const res = installDownloadedAppUpdate(() => {
      runtime.dispose();
    });
    return c.json(res, res.ok ? 200 : 400);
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
