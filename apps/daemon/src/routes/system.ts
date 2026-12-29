import os from 'node:os';
import {
  type AgentId,
  AgentIdSchema,
  ChannelWebhookSchema,
  ConnectRuntimeTargetInputSchema,
  CreateQuotaProfileInputSchema,
  CreateSkillInputSchema,
  CustomAcpAgentConfigSchema,
  HeartbeatJobSchema,
  InstallPluginInputSchema,
  type PairEndpoint,
  type PhasorSettings,
  PhasorSettingsSchema,
  PluginUiSlotSchema,
  RegisterMobileDeviceInputSchema,
  ScaffoldPluginInputSchema,
  SshHostProfileSchema,
  StartAgentInstallInputSchema,
  StartAgentLoginInputSchema,
  SubmitAgentLoginCodeInputSchema,
  TestProviderInputSchema,
  UpdatePluginStateInputSchema,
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
import {
  generateRelayCredentials,
  inspectRemoteAccessOverview,
  type TunnelManager
} from '../services/tunnel.js';
import {
  cancelAppUpdateDownload,
  checkForUpdates,
  getAppUpdateDownloadState,
  installDownloadedAppUpdate,
  resolveCurrentVersion,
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
  type AccessControlConfig,
  detectRequestChannel,
  extractBearerToken,
  extractClientIp,
  getRequestRemoteAddress,
  isLoopbackRemoteAddress,
  isProxiedRequestHeaders,
  verifyAccessCredential
} from './middleware.js';

export interface SystemRouteContext {
  host: string;
  port: number;
  dataDir: string;
  bundleMtimeMs: number | null;
  remoteBridge?: RemoteBridgeManager;
  pairingManager?: PairingManager;
  tunnelManager?: TunnelManager;
  heartbeatScheduler?: HeartbeatScheduler;
  workflowEngine?: WorkflowEngine;
  resourceMonitor?: ResourceMonitorService;
  getAccessControl?: () => AccessControlConfig;
  getBoundHost?: () => string;
  getRebindError?: () => string | null;
  onRebindHost?: (nextHost: '127.0.0.1' | '0.0.0.0') => void;
  onShutdown?: () => void;
  onRevokeSession?: (sessionId: string) => void;
  onRotateAccessToken?: () => void;
}

export function registerSystemRoutes(
  app: Hono,
  runtime: PhasorRuntime,
  ctx: SystemRouteContext
): void {
  const getBoundHost = () => ctx.getBoundHost?.() ?? ctx.host;
  const getEffectiveAccessControl = (): AccessControlConfig => {
    if (ctx.getAccessControl) {
      return ctx.getAccessControl();
    }
    const base = runtime.getAccessControlConfig();
    return {
      ...base,
      remoteTunnelActive: ctx.tunnelManager?.hasActiveTunnel() ?? false,
      allowedOrigins: [
        ...(base.allowedOrigins ?? []),
        ...(ctx.tunnelManager?.getAllowedTunnelOrigins() ?? [])
      ],
      verifySessionToken: ctx.pairingManager
        ? (token, clientIp) => ctx.pairingManager!.verifySessionToken(token, clientIp)
        : undefined,
      redeemWsTicket: ctx.pairingManager
        ? (ticket) => ctx.pairingManager!.redeemWsTicket(ticket)
        : undefined
    };
  };

  const ensureRemoteTokenGuard = () => {
    const cfg = runtime.getAccessControlConfig();
    const settings = runtime.getSanitizedSettings();
    if (!cfg.accessToken || !cfg.requireAccessToken) {
      runtime.updateSettings({
        channels: {
          ...settings.channels,
          requireAccessToken: true,
          accessToken: cfg.accessToken || generateAccessToken()
        }
      });
    }
  };

  app.get('/api/health', (c) => {
    return c.json({
      ok: true,
      service: 'phasor-daemon',
      version: resolveCurrentVersion(),
      pid: process.pid,
      port: ctx.port,
      host: getBoundHost(),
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
    const isProxied = isProxiedRequestHeaders((name) => c.req.header(name));
    if (isProxied || (remoteAddress && !isLoopbackRemoteAddress(remoteAddress))) {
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

  app.get('/api/agents/group-eligibility', async (c) => {
    const refresh = c.req.query('refresh') === '1';
    return c.json(await runtime.listAgentGroupEligibility(refresh));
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
    const prevAllowLan = runtime.getAccessControlConfig().allowLanAccess;
    const updated = runtime.updateSettings(patchedSections as Partial<PhasorSettings>);
    const nextAllowLan = Boolean(updated.channels.allowLanAccess);
    const desiredHost = nextAllowLan ? '0.0.0.0' : '127.0.0.1';
    if (prevAllowLan !== nextAllowLan || (nextAllowLan && getBoundHost() !== '0.0.0.0')) {
      ctx.onRebindHost?.(desiredHost);
    }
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
    const remoteAddress = getRequestRemoteAddress(c);
    const isProxied = isProxiedRequestHeaders((name) => c.req.header(name));
    if (isProxied || (remoteAddress && !isLoopbackRemoteAddress(remoteAddress))) {
      return c.json({ error: 'Forbidden' }, 403);
    }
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
    const isProxied = isProxiedRequestHeaders((name) => c.req.header(name));
    if (isProxied || (remoteAddress && !isLoopbackRemoteAddress(remoteAddress))) {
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
    const isProxied = isProxiedRequestHeaders((name) => c.req.header(name));
    if (isProxied || (remoteAddress && !isLoopbackRemoteAddress(remoteAddress))) {
      return c.json({ error: 'Forbidden', path: null, canceled: false, supported: false }, 403);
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

  app.get('/api/plugins', (c) => {
    runtime.plugins.reloadFromDisk();
    return c.json({
      pluginsDir: runtime.plugins.getGlobalPluginsDir(),
      plugins: runtime.plugins.listInstalledPlugins(true)
    });
  });

  app.get('/api/plugins/marketplace', async (c) => {
    const refresh = c.req.query('refresh') === '1';
    return c.json(await runtime.plugins.fetchMarketplaceRegistry(refresh));
  });

  app.post('/api/plugins/install', async (c) => {
    try {
      const body = await c.req.json();
      const parsed = InstallPluginInputSchema.safeParse(body);
      if (!parsed.success) {
        return c.json({ error: parsed.error.flatten() }, 400);
      }
      const installed = await runtime.plugins.installPlugin(parsed.data);
      return c.json(installed, 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.post('/api/plugins/scaffold', async (c) => {
    try {
      const body = await c.req.json();
      const parsed = ScaffoldPluginInputSchema.safeParse(body);
      if (!parsed.success) {
        return c.json({ error: parsed.error.flatten() }, 400);
      }
      const created = runtime.plugins.scaffoldLocalPlugin(parsed.data);
      return c.json(created, 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.get('/api/plugins/ui-panels', (c) => {
    const slotQuery = c.req.query('slot');
    const parsedSlot = slotQuery ? PluginUiSlotSchema.safeParse(slotQuery) : null;
    return c.json(
      runtime.plugins.listActiveUiPanels(parsedSlot?.success ? parsedSlot.data : undefined)
    );
  });

  app.get('/api/plugins/themes', (c) => {
    return c.json(runtime.plugins.listActiveThemes());
  });

  app.get('/api/plugins/registries', (c) => {
    return c.json(runtime.plugins.listRegistrySources());
  });

  app.post('/api/plugins/registries', async (c) => {
    try {
      const body = (await c.req.json()) as { name?: string; url?: string };
      if (!body.url?.trim()) {
        return c.json({ error: 'Missing registry url' }, 400);
      }
      const created = await runtime.plugins.addRegistrySource({
        name: body.name?.trim() || '',
        url: body.url.trim()
      });
      return c.json(created, 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.patch('/api/plugins/registries/:id', async (c) => {
    try {
      const body = (await c.req.json()) as { enabled?: boolean; name?: string };
      return c.json(runtime.plugins.updateRegistrySource(c.req.param('id'), body));
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.delete('/api/plugins/registries/:id', (c) => {
    const ok = runtime.plugins.removeRegistrySource(c.req.param('id'));
    if (!ok) return c.json({ error: 'Registry source not found' }, 404);
    return c.json({ ok: true });
  });

  app.post('/api/plugins/:id/package', (c) => {
    try {
      return c.json(runtime.plugins.packagePluginForMarketplace(c.req.param('id')));
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.get('/api/plugins/:id/ui/*', (c) => {
    const pluginId = c.req.param('id');
    const prefix = `/api/plugins/${encodeURIComponent(pluginId)}/ui/`;
    const rawPrefix = `/api/plugins/${pluginId}/ui/`;
    const reqPath = c.req.path;
    const relPath = reqPath.startsWith(prefix)
      ? reqPath.slice(prefix.length)
      : reqPath.startsWith(rawPrefix)
        ? reqPath.slice(rawPrefix.length)
        : '';
    if (!relPath) {
      return c.json({ error: 'Missing plugin UI asset path' }, 400);
    }
    let decodedRelPath: string;
    try {
      decodedRelPath = decodeURIComponent(relPath);
    } catch {
      return c.json({ error: 'Invalid plugin UI asset path encoding' }, 400);
    }
    const asset = runtime.plugins.readPluginUiAsset(pluginId, decodedRelPath);
    if (!asset) {
      return c.json({ error: 'Plugin UI asset not found or not permitted' }, 404);
    }
    return new Response(new Uint8Array(asset.content), {
      status: 200,
      headers: {
        'Content-Type': asset.contentType,
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy':
          "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline' 'self'; style-src 'unsafe-inline' 'self'; img-src 'self' data:; font-src 'self' data:;"
      }
    });
  });

  app.patch('/api/plugins/:id', async (c) => {
    try {
      const body = await c.req.json();
      const parsed = UpdatePluginStateInputSchema.safeParse(body);
      if (!parsed.success) {
        return c.json({ error: parsed.error.flatten() }, 400);
      }
      return c.json(runtime.plugins.updatePluginState(c.req.param('id'), parsed.data));
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.delete('/api/plugins/:id', (c) => {
    const ok = runtime.plugins.uninstallPlugin(c.req.param('id'));
    if (!ok) return c.json({ error: 'Plugin not found' }, 404);
    return c.json({ ok: true });
  });

  app.post('/api/plugins/:id/sync', async (c) => {
    try {
      return c.json(await runtime.syncTaskPlugin(c.req.param('id')));
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.post('/api/plugins/:id/invoke', async (c) => {
    try {
      const body = (await c.req.json()) as {
        toolName?: string;
        args?: Record<string, unknown>;
        taskId?: string;
      };
      const toolName = typeof body.toolName === 'string' ? body.toolName.trim() : '';
      if (!toolName) {
        return c.json({ error: 'Missing toolName' }, 400);
      }
      const data = await runtime.plugins.invokePluginTool(
        c.req.param('id'),
        toolName,
        body.args && typeof body.args === 'object' ? body.args : {},
        typeof body.taskId === 'string' ? body.taskId : undefined
      );
      return c.json({ ok: true, data });
    } catch (err) {
      return c.json({ ok: false, error: err instanceof Error ? err.message : String(err) }, 400);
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
    const seenToolNames = new Set<string>();
    const dedupedTools: Array<{ name: string; description: string }> = [];
    for (const tool of PHASOR_MCP_TOOLS) {
      if (seenToolNames.has(tool.name)) continue;
      seenToolNames.add(tool.name);
      dedupedTools.push({
        name: tool.name,
        description: tool.description
      });
    }
    return c.json({
      name: 'phasor-workbench',
      version: '1.1.0',
      protocolVersion: PHASOR_MCP_PROTOCOL_VERSION,
      httpUrl,
      stdioCommand: 'node',
      stdioArgs: [bridge.scriptPath],
      targets: bridge.targets,
      tools: dedupedTools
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
    return c.json(
      runtime.getLanAccessInfo(ctx.host, ctx.port, {
        boundHost: getBoundHost(),
        rebindError: ctx.getRebindError?.() ?? null
      })
    );
  });

  app.post('/api/channels/rebind', (c) => {
    const cfg = runtime.getAccessControlConfig();
    const desiredHost = cfg.allowLanAccess ? '0.0.0.0' : '127.0.0.1';
    ctx.onRebindHost?.(desiredHost);
    return c.json({
      ok: true,
      desiredHost,
      currentBoundHost: getBoundHost()
    });
  });

  app.get('/api/auth/status', (c) => {
    const cfg = getEffectiveAccessControl();
    const remoteAddress = getRequestRemoteAddress(c);
    const isProxied = isProxiedRequestHeaders((name) => c.req.header(name));
    const isDirectLoopback =
      (!remoteAddress || isLoopbackRemoteAddress(remoteAddress)) && !isProxied;
    const remoteAccessAvailable = cfg.allowLanAccess || Boolean(cfg.remoteTunnelActive);

    if (isDirectLoopback) {
      return c.json({
        authenticated: true,
        requireAccessToken: cfg.requireAccessToken,
        allowLanAccess: cfg.allowLanAccess,
        remoteAccessAvailable,
        isLoopback: true,
        isProxied: false,
        sessionId: null,
        deviceName: null
      });
    }
    if (!remoteAccessAvailable) {
      return c.json({
        authenticated: false,
        requireAccessToken: cfg.requireAccessToken,
        allowLanAccess: false,
        remoteAccessAvailable: false,
        isLoopback: false,
        isProxied,
        sessionId: null,
        deviceName: null
      });
    }
    const requireToken = cfg.requireAccessToken || isProxied;
    if (!requireToken) {
      return c.json({
        authenticated: true,
        requireAccessToken: false,
        allowLanAccess: cfg.allowLanAccess,
        remoteAccessAvailable: true,
        isLoopback: false,
        isProxied,
        sessionId: null,
        deviceName: null
      });
    }

    const bearer = extractBearerToken(c.req.header('authorization'));
    const queryToken = c.req.query('token') ?? '';
    const provided = bearer || queryToken;
    const clientIp = extractClientIp(remoteAddress, (name) => c.req.header(name));
    const verified = verifyAccessCredential(provided, cfg, clientIp);
    return c.json({
      authenticated: verified.ok,
      requireAccessToken: true,
      allowLanAccess: cfg.allowLanAccess,
      remoteAccessAvailable: true,
      isLoopback: false,
      isProxied,
      sessionId: verified.ok ? (verified.session?.id ?? null) : null,
      deviceName: verified.ok ? (verified.session?.deviceName ?? null) : null
    });
  });

  app.post('/api/auth/pair/create', async (c) => {
    const pairing = ctx.pairingManager;
    if (!pairing) {
      return c.json({ error: 'Pairing manager unavailable' }, 503);
    }
    let ttlSec = 300;
    let enableLanOpt: boolean | undefined;
    try {
      const body = (await c.req.json()) as { ttlSec?: number; enableLan?: boolean };
      if (typeof body?.ttlSec === 'number' && Number.isFinite(body.ttlSec)) {
        ttlSec = body.ttlSec;
      }
      if (typeof body?.enableLan === 'boolean') {
        enableLanOpt = body.enableLan;
      }
    } catch {
      // Optional JSON body
    }

    const cfg = runtime.getAccessControlConfig();
    const settings = runtime.getSanitizedSettings();
    const hasActiveTunnel = ctx.tunnelManager?.hasActiveTunnel() ?? false;
    const shouldEnableLan =
      enableLanOpt !== undefined ? enableLanOpt : !hasActiveTunnel || cfg.allowLanAccess;
    const nextAllowLan = shouldEnableLan ? true : cfg.allowLanAccess;

    let token = cfg.accessToken;
    if (!token || !cfg.requireAccessToken || cfg.allowLanAccess !== nextAllowLan) {
      token = token || generateAccessToken();
      runtime.updateSettings({
        channels: {
          ...settings.channels,
          allowLanAccess: nextAllowLan,
          requireAccessToken: true,
          accessToken: token
        }
      });
    }
    if (nextAllowLan && getBoundHost() !== '0.0.0.0') {
      ctx.onRebindHost?.('0.0.0.0');
    }

    const created = pairing.createPairingCode(ttlSec);
    const lanInfo = runtime.getLanAccessInfo(ctx.host, ctx.port, {
      boundHost: getBoundHost(),
      rebindError: ctx.getRebindError?.() ?? null
    });

    const pairEndpoints: PairEndpoint[] = [];
    const seenBase = new Set<string>();
    const pushEndpoint = (ep: Omit<PairEndpoint, 'url' | 'mobileDeepLink'>) => {
      const cleanBase = ep.baseUrl.replace(/\/+$/, '');
      if (seenBase.has(cleanBase)) return;
      seenBase.add(cleanBase);
      pairEndpoints.push({
        ...ep,
        baseUrl: cleanBase,
        url: `${cleanBase}/?pair=${created.rawCode}`,
        mobileDeepLink: `phasor://pair?url=${encodeURIComponent(cleanBase)}&code=${created.rawCode}`
      });
    };

    const tunnelEndpoints = ctx.tunnelManager?.getActiveTunnelEndpoints() ?? [];
    for (const ep of tunnelEndpoints) {
      pushEndpoint({
        baseUrl: ep.url,
        channel: ep.channel,
        label: ep.label,
        isHttps: ep.isHttps,
        recommended: pairEndpoints.length === 0
      });
    }

    if (nextAllowLan) {
      const ifaces = lanInfo.lanInterfaces ?? [];
      if (ifaces.length > 0) {
        for (const iface of ifaces) {
          if (iface.kind === 'virtual' && ifaces.some((i) => i.kind !== 'virtual')) {
            continue;
          }
          pushEndpoint({
            baseUrl: iface.url,
            channel: iface.kind === 'tailscale' ? 'tailscale' : 'lan',
            label:
              iface.kind === 'tailscale'
                ? `Tailscale (${iface.address})`
                : `${iface.name} (${iface.address})`,
            isHttps: false,
            recommended: pairEndpoints.length === 0 && iface.recommended
          });
        }
      } else {
        for (const lanUrl of lanInfo.lanUrls) {
          pushEndpoint({
            baseUrl: lanUrl,
            channel: 'lan',
            label: lanUrl.replace(/^https?:\/\//, ''),
            isHttps: false,
            recommended: pairEndpoints.length === 0
          });
        }
      }
    }

    if (pairEndpoints.length === 0) {
      pushEndpoint({
        baseUrl: `http://127.0.0.1:${ctx.port}`,
        channel: 'loopback',
        label: `127.0.0.1:${ctx.port}`,
        isHttps: false,
        recommended: true
      });
    }

    if (!pairEndpoints.some((ep) => ep.recommended) && pairEndpoints[0]) {
      pairEndpoints[0].recommended = true;
    }

    const pairUrls = pairEndpoints.map((ep) => ep.url);
    runtime.log(
      'info',
      'auth',
      `Generated one-time mobile pairing code (ttl=${created.ttlSec}s, endpoints=${pairEndpoints.length})`
    );
    return c.json({
      code: created.code,
      expiresAt: created.expiresAt,
      ttlSec: created.ttlSec,
      pairUrls,
      pairEndpoints,
      requireAccessToken: true
    });
  });

  app.post('/api/auth/pair/exchange', async (c) => {
    const pairing = ctx.pairingManager;
    if (!pairing) {
      return c.json({ error: 'Pairing manager unavailable' }, 503);
    }
    const cfg = getEffectiveAccessControl();
    const remoteAddress = getRequestRemoteAddress(c);
    const isProxied = isProxiedRequestHeaders((name) => c.req.header(name));
    const isDirectLoopback =
      (!remoteAddress || isLoopbackRemoteAddress(remoteAddress)) && !isProxied;
    const remoteAllowed = cfg.allowLanAccess || Boolean(cfg.remoteTunnelActive);
    if (!isDirectLoopback && !remoteAllowed) {
      return c.json({ error: 'LAN access is disabled' }, 403);
    }

    const body = (await c.req.json()) as { code?: string; deviceName?: string };
    if (!body?.code || typeof body.code !== 'string') {
      return c.json({ error: 'Missing pairing code' }, 400);
    }

    const clientIp = extractClientIp(remoteAddress, (name) => c.req.header(name));
    const redeemed = pairing.redeemPairingCode(body.code, clientIp);
    if (!redeemed.ok) {
      runtime.log('warn', 'auth', `Pairing code exchange failed: ${redeemed.reason}`);
      return c.json({ error: redeemed.reason }, redeemed.rateLimited ? 429 : 401);
    }

    ensureRemoteTokenGuard();

    const userAgent = c.req.header('user-agent') ?? '';
    const channel = detectRequestChannel((name) => c.req.header(name), remoteAddress);
    const createdSession = pairing.createDeviceSession({
      deviceName: typeof body.deviceName === 'string' ? body.deviceName.slice(0, 240) : undefined,
      userAgent,
      channel,
      ip: clientIp
    });

    runtime.log(
      'info',
      'auth',
      `Mobile device paired successfully (${createdSession.session.deviceName}, channel=${channel})`
    );
    return c.json({
      ok: true,
      accessToken: createdSession.accessToken,
      sessionId: createdSession.session.id,
      deviceName: createdSession.session.deviceName,
      pairedAt: createdSession.session.createdAt
    });
  });

  app.post('/api/auth/ws-ticket', (c) => {
    const pairing = ctx.pairingManager;
    if (!pairing) {
      return c.json({ error: 'Pairing manager unavailable' }, 503);
    }
    const cfg = getEffectiveAccessControl();
    const bearer = extractBearerToken(c.req.header('authorization'));
    const queryToken = c.req.query('token') ?? '';
    const provided = bearer || queryToken;
    const clientIp = extractClientIp(getRequestRemoteAddress(c), (name) => c.req.header(name));
    const verified = provided
      ? verifyAccessCredential(provided, cfg, clientIp)
      : { ok: false as const };
    const ticket = pairing.createWsTicket({
      sessionId: verified.ok ? (verified.session?.id ?? null) : null
    });
    return c.json(ticket);
  });

  app.get('/api/auth/sessions', (c) => {
    return c.json({ sessions: ctx.pairingManager?.listSessions() ?? [] });
  });

  app.delete('/api/auth/sessions/:id', (c) => {
    const pairing = ctx.pairingManager;
    if (!pairing) {
      return c.json({ error: 'Pairing manager unavailable' }, 503);
    }
    const id = c.req.param('id');
    const ok = pairing.revokeSession(id);
    if (!ok) {
      return c.json({ error: 'Paired session not found' }, 404);
    }
    ctx.onRevokeSession?.(id);
    runtime.log('info', 'auth', `Revoked paired device session (${id})`);
    return c.json({ ok: true });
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
    ctx.pairingManager?.revokeAllSessions();
    ctx.onRotateAccessToken?.();
    runtime.log('info', 'auth', 'Rotated access token and revoked all paired device sessions');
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
    if (ctx.tunnelManager) {
      const overview = await ctx.tunnelManager.inspectOverview(rawSettings.remote?.relay, {
        boundHost: getBoundHost(),
        allowLanAccess: Boolean(rawSettings.channels?.allowLanAccess)
      });
      return c.json(overview);
    }
    const overview = await inspectRemoteAccessOverview(ctx.port, rawSettings.remote?.relay);
    return c.json(overview);
  });

  app.post('/api/remote/tunnels/cloudflared/install', async (c) => {
    if (!ctx.tunnelManager) {
      return c.json({ error: 'Tunnel manager unavailable' }, 503);
    }
    const status = await ctx.tunnelManager.installCloudflared();
    const rawSettings = runtime.getRawSettings();
    const overview = await ctx.tunnelManager.inspectOverview(rawSettings.remote?.relay, {
      boundHost: getBoundHost(),
      allowLanAccess: Boolean(rawSettings.channels?.allowLanAccess)
    });
    return c.json({ status, overview }, status.installed ? 200 : 500);
  });

  app.post('/api/remote/tunnels/cloudflared/start', async (c) => {
    if (!ctx.tunnelManager) {
      return c.json({ error: 'Tunnel manager unavailable' }, 503);
    }
    let body: { mode?: 'quick' | 'named'; token?: string; publicUrl?: string } = {};
    try {
      body = (await c.req.json()) as {
        mode?: 'quick' | 'named';
        token?: string;
        publicUrl?: string;
      };
    } catch {
      body = {};
    }
    ensureRemoteTokenGuard();
    const rawChannels = runtime.getRawSettings().channels;
    const mode: 'quick' | 'named' = body.mode === 'named' ? 'named' : 'quick';
    const token =
      mode === 'named'
        ? ((body.token && body.token !== '••••••••'
            ? body.token
            : rawChannels.cloudflareNamedToken) ?? '')
        : undefined;
    const publicUrl =
      mode === 'named'
        ? body.publicUrl?.trim() || rawChannels.cloudflarePublicUrl || ''
        : undefined;

    const status = await ctx.tunnelManager.startCloudflared({ mode, token, publicUrl });
    const rawSettings = runtime.getRawSettings();
    const overview = await ctx.tunnelManager.inspectOverview(rawSettings.remote?.relay, {
      boundHost: getBoundHost(),
      allowLanAccess: Boolean(rawSettings.channels?.allowLanAccess)
    });
    return c.json({ status, overview }, status.running ? 200 : 502);
  });

  app.post('/api/remote/tunnels/cloudflared/stop', async (c) => {
    if (!ctx.tunnelManager) {
      return c.json({ error: 'Tunnel manager unavailable' }, 503);
    }
    const status = await ctx.tunnelManager.stopCloudflared();
    const rawSettings = runtime.getRawSettings();
    const overview = await ctx.tunnelManager.inspectOverview(rawSettings.remote?.relay, {
      boundHost: getBoundHost(),
      allowLanAccess: Boolean(rawSettings.channels?.allowLanAccess)
    });
    return c.json({ status, overview });
  });

  app.post('/api/remote/tunnels/tailscale/start', async (c) => {
    if (!ctx.tunnelManager) {
      return c.json({ error: 'Tunnel manager unavailable' }, 503);
    }
    let httpsPort = 443;
    try {
      const body = (await c.req.json()) as { httpsPort?: number };
      if (typeof body?.httpsPort === 'number' && Number.isInteger(body.httpsPort)) {
        httpsPort = body.httpsPort;
      }
    } catch {
      // Optional JSON body
    }
    ensureRemoteTokenGuard();
    const status = await ctx.tunnelManager.startTailscaleServe(httpsPort);
    const rawSettings = runtime.getRawSettings();
    const overview = await ctx.tunnelManager.inspectOverview(rawSettings.remote?.relay, {
      boundHost: getBoundHost(),
      allowLanAccess: Boolean(rawSettings.channels?.allowLanAccess)
    });
    return c.json({ status, overview }, status.running ? 200 : 502);
  });

  app.post('/api/remote/tunnels/tailscale/stop', async (c) => {
    if (!ctx.tunnelManager) {
      return c.json({ error: 'Tunnel manager unavailable' }, 503);
    }
    const status = await ctx.tunnelManager.stopTailscaleServe();
    const rawSettings = runtime.getRawSettings();
    const overview = await ctx.tunnelManager.inspectOverview(rawSettings.remote?.relay, {
      boundHost: getBoundHost(),
      allowLanAccess: Boolean(rawSettings.channels?.allowLanAccess)
    });
    return c.json({ status, overview });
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
      const hotwords = [...collectProjectHotwords(settings, task), ...parsed.data.extraHotwords];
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
    const remoteAddress = getRequestRemoteAddress(c);
    const isProxied = isProxiedRequestHeaders((name) => c.req.header(name));
    if (isProxied || (remoteAddress && !isLoopbackRemoteAddress(remoteAddress))) {
      return c.json({ error: 'Forbidden' }, 403);
    }
    const body = (await c.req.json().catch(() => ({}))) as {
      downloadUrl?: string;
      version?: string;
      fileName?: string;
      useMirror?: boolean;
      expectedSha256?: string;
    };
    if (!body.downloadUrl || !body.version) {
      return c.json({ error: 'downloadUrl and version are required' }, 400);
    }
    try {
      return c.json(
        startAppUpdateDownload({
          downloadUrl: body.downloadUrl,
          version: body.version,
          fileName: body.fileName,
          useMirror: Boolean(body.useMirror),
          expectedSha256: body.expectedSha256
        }),
        201
      );
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.post('/api/system/update-cancel', (c) => {
    const remoteAddress = getRequestRemoteAddress(c);
    const isProxied = isProxiedRequestHeaders((name) => c.req.header(name));
    if (isProxied || (remoteAddress && !isLoopbackRemoteAddress(remoteAddress))) {
      return c.json({ error: 'Forbidden' }, 403);
    }
    return c.json(cancelAppUpdateDownload());
  });

  app.post('/api/system/update-install', (c) => {
    const remoteAddress = getRequestRemoteAddress(c);
    const isProxied = isProxiedRequestHeaders((name) => c.req.header(name));
    if (isProxied || (remoteAddress && !isLoopbackRemoteAddress(remoteAddress))) {
      return c.json({ error: 'Forbidden' }, 403);
    }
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
