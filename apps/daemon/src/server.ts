import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import {
  type AgentId,
  AgentIdSchema,
  BotChatInputSchema,
  BotExecuteActionInputSchema,
  ChannelWebhookSchema,
  CreateQuotaProfileInputSchema,
  CreateSkillInputSchema,
  CreateSubTopicInputSchema,
  CreateTaskInputSchema,
  CustomAcpAgentConfigSchema,
  ForkNodeInputSchema,
  GitCommitInputSchema,
  HandoverInputSchema,
  MergeSubTopicBackInputSchema,
  PhasorSettingsSchema,
  ResolveApprovalInputSchema,
  SshHostProfileSchema,
  StartAgentInstallInputSchema,
  StartAgentLoginInputSchema,
  StartRunInputSchema,
  SubmitAgentLoginCodeInputSchema,
  TestProviderInputSchema,
  UpdateTaskInputSchema,
  UpsertBotMemoryInputSchema,
  UpsertBotPlaybookInputSchema,
  UpsertSpecialistInputSchema
} from '@phasor/protocol';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { WebSocketServer } from 'ws';
import { PhasorRuntime } from './runtime.js';
import { TerminalManager } from './terminal.js';

export interface DaemonOptions {
  port?: number;
  host?: string;
  dataDir?: string;
  webDistDir?: string;
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon'
};

function resolveDefaultWebDist(): string | null {
  if (
    process.env.PHASOR_WEB_DIST &&
    fs.existsSync(path.join(process.env.PHASOR_WEB_DIST, 'index.html'))
  ) {
    return process.env.PHASOR_WEB_DIST;
  }

  const currentDir =
    typeof __dirname === 'string'
      ? __dirname
      : import.meta.url
        ? path.dirname(fileURLToPath(import.meta.url))
        : process.cwd();

  const candidates = [
    path.resolve(currentDir, '../web-dist'),
    path.resolve(currentDir, '../../web/dist'),
    path.resolve(process.cwd(), 'apps/web/dist')
  ];

  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'index.html'))) {
      return dir;
    }
  }
  return null;
}

function isLoopbackRemoteAddress(remoteAddress: string | undefined): boolean {
  if (!remoteAddress) return false;
  const addr = remoteAddress.toLowerCase();
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}

function getRequestRemoteAddress(c: { env?: unknown }): string | undefined {
  const incoming = (c.env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined)?.incoming;
  return incoming?.socket?.remoteAddress;
}

export function startDaemon(options: DaemonOptions = {}) {
  const port = options.port ?? Number(process.env.PHASOR_PORT ?? 4318);
  const dataDir = options.dataDir ?? process.env.PHASOR_DATA_DIR ?? path.join(os.homedir(), '.phasor');
  const webDistDir = options.webDistDir ?? resolveDefaultWebDist();

  fs.mkdirSync(dataDir, { recursive: true });
  const runtime = new PhasorRuntime(dataDir);
  const configuredLan = runtime.getSanitizedSettings().channels.allowLanAccess;
  const host = options.host ?? process.env.PHASOR_HOST ?? (configuredLan ? '0.0.0.0' : '127.0.0.1');
  const terminals = new TerminalManager();
  const app = new Hono();

  app.use('/api/*', cors());

  const bundleEntry = process.argv[1] || '';
  let bundleMtimeMs: number | null = null;
  try {
    if (bundleEntry && fs.existsSync(bundleEntry)) {
      bundleMtimeMs = fs.statSync(bundleEntry).mtimeMs;
    }
  } catch {
    bundleMtimeMs = null;
  }

  app.get('/api/health', (c) => {
    return c.json({
      ok: true,
      service: 'phasor-daemon',
      pid: process.pid,
      port,
      host,
      dataDir,
      bundleMtimeMs,
      activeRunsCount: runtime.getActiveRunCount(),
      startedAt: new Date().toISOString()
    });
  });

  app.post('/api/daemon/shutdown', (c) => {
    const remoteAddress = getRequestRemoteAddress(c);
    if (remoteAddress && !isLoopbackRemoteAddress(remoteAddress)) {
      return c.json({ error: 'Forbidden' }, 403);
    }
    setTimeout(() => {
      cleanup();
      server.close();
      process.exit(0);
    }, 50).unref?.();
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
    const remoteAddress = getRequestRemoteAddress(c);
    const isLoopback = isLoopbackRemoteAddress(remoteAddress);
    const channels = runtime.getSanitizedSettings().channels;
    if (!isLoopback) {
      if (!channels.allowLanAccess) {
        return c.json({ error: 'Forbidden' }, 403);
      }
      if (channels.requireAccessToken && channels.accessToken) {
        const authHeader = c.req.header('authorization') ?? '';
        const bearer = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
        const queryToken = c.req.query('token') ?? '';
        if (bearer !== channels.accessToken && queryToken !== channels.accessToken) {
          return c.json({ error: 'Unauthorized' }, 401);
        }
      }
    }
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

  app.get('/api/tasks', (c) => c.json(runtime.listTasks()));

  app.post('/api/tasks', async (c) => {
    const body = await c.req.json();
    const parsed = CreateTaskInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    const task = runtime.createTask(parsed.data);
    return c.json(task, 201);
  });

  app.get('/api/tasks/:id', (c) => {
    const task = runtime.getTask(c.req.param('id'));
    if (!task) return c.json({ error: 'Task not found' }, 404);
    return c.json(task);
  });

  app.patch('/api/tasks/:id', async (c) => {
    const body = await c.req.json();
    const parsed = UpdateTaskInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    const updated = runtime.updateTask(c.req.param('id'), parsed.data);
    if (!updated) return c.json({ error: 'Task not found' }, 404);
    return c.json(updated);
  });

  app.delete('/api/tasks/:id', (c) => {
    const id = c.req.param('id');
    terminals.closeTask(id);
    const ok = runtime.deleteTask(id);
    if (!ok) return c.json({ error: 'Task not found' }, 404);
    return c.json({ ok: true });
  });

  app.post('/api/tasks/:id/subtopics', async (c) => {
    try {
      let body: unknown = {};
      try {
        body = await c.req.json();
      } catch {
        body = {};
      }
      const parsed = CreateSubTopicInputSchema.safeParse(body);
      if (!parsed.success) {
        return c.json({ error: parsed.error.flatten() }, 400);
      }
      const subTask = runtime.createSubTopic(c.req.param('id'), parsed.data);
      return c.json(subTask, 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.post('/api/tasks/:id/merge-to-parent', async (c) => {
    try {
      let body: unknown = {};
      try {
        body = await c.req.json();
      } catch {
        body = {};
      }
      const parsed = MergeSubTopicBackInputSchema.safeParse(body);
      if (!parsed.success) {
        return c.json({ error: parsed.error.flatten() }, 400);
      }
      const res = runtime.mergeSubTopicToParent(c.req.param('id'), parsed.data);
      return c.json(res, 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.post('/api/tasks/:id/promote', (c) => {
    const promoted = runtime.promoteSubTopic(c.req.param('id'));
    if (!promoted) return c.json({ error: 'Sub-topic not found' }, 404);
    return c.json(promoted);
  });

  app.get('/api/tasks/:id/runs', (c) => {
    return c.json(runtime.listRuns(c.req.param('id')));
  });

  app.post('/api/tasks/:id/runs', async (c) => {
    const body = await c.req.json();
    const parsed = StartRunInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    try {
      const run = runtime.startRun(c.req.param('id'), parsed.data);
      return c.json(run, 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 404);
    }
  });

  app.post('/api/runs/:runId/cancel', (c) => {
    const cancelled = runtime.cancelRun(c.req.param('runId'));
    return c.json({ ok: Boolean(cancelled), run: cancelled });
  });

  app.post('/api/tasks/:id/handover', async (c) => {
    const body = await c.req.json();
    const parsed = HandoverInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    try {
      const run = runtime.handoverTask(c.req.param('id'), parsed.data);
      return c.json(run, 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 404);
    }
  });

  app.get('/api/tasks/:id/tree', (c) => {
    return c.json(runtime.listTreeNodes(c.req.param('id')));
  });

  app.post('/api/tasks/:id/nodes/:nodeId/fork', async (c) => {
    const body = await c.req.json();
    const parsed = ForkNodeInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    try {
      const run = runtime.forkFromNode(c.req.param('id'), c.req.param('nodeId'), parsed.data);
      return c.json(run, 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 404);
    }
  });

  app.get('/api/approvals', (c) => {
    const taskId = c.req.query('taskId');
    return c.json(runtime.listApprovals(taskId));
  });

  app.post('/api/approvals/:id/resolve', async (c) => {
    const body = await c.req.json();
    const parsed = ResolveApprovalInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    const resolved = runtime.resolveApproval(c.req.param('id'), parsed.data);
    if (!resolved) return c.json({ error: 'Approval request not found' }, 404);
    return c.json(resolved);
  });

  app.get('/api/tasks/:id/artifacts', (c) => {
    return c.json(runtime.listArtifacts(c.req.param('id')));
  });

  app.get('/api/tasks/:id/artifact-content', (c) => {
    const filePath = c.req.query('path');
    if (!filePath) return c.json({ error: 'Missing path query parameter' }, 400);
    const content = runtime.readArtifactFile(c.req.param('id'), filePath);
    if (content === null) return c.json({ error: 'Artifact file not found' }, 404);
    return c.json({ path: filePath, content });
  });

  app.get('/api/tasks/:id/diff', (c) => {
    const diff = runtime.getDiff(c.req.param('id'));
    if (!diff) return c.json({ error: 'Task not found' }, 404);
    return c.json(diff);
  });

  app.get('/api/tasks/:id/files', (c) => {
    return c.json(runtime.listWorkspaceFiles(c.req.param('id')));
  });

  app.put('/api/tasks/:id/file-content', async (c) => {
    const body = (await c.req.json()) as { path?: string; content?: string };
    if (!body.path || typeof body.content !== 'string') {
      return c.json({ error: 'Missing path or content' }, 400);
    }
    const ok = runtime.writeWorkspaceFile(c.req.param('id'), body.path, body.content);
    if (!ok) return c.json({ error: 'Unable to write file' }, 403);
    return c.json({ ok: true, path: body.path });
  });

  app.get('/api/tasks/:id/git/overview', (c) => {
    const overview = runtime.getGitOverview(c.req.param('id'));
    if (!overview) return c.json({ error: 'Task not found' }, 404);
    return c.json(overview);
  });

  app.get('/api/tasks/:id/git/commit/:sha', (c) => {
    const detail = runtime.getGitCommitDiff(c.req.param('id'), c.req.param('sha'));
    if (!detail) return c.json({ error: 'Commit not found' }, 404);
    return c.json(detail);
  });

  app.post('/api/tasks/:id/git/action', async (c) => {
    const body = (await c.req.json()) as {
      action?: 'checkout' | 'create-branch' | 'fetch' | 'pull' | 'push';
      branchName?: string;
    };
    if (!body.action) return c.json({ error: 'Missing action' }, 400);
    try {
      const res = runtime.runGitAction(c.req.param('id'), body.action, body.branchName);
      return c.json(res);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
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

  app.get('/api/worktrees', (c) => {
    return c.json(runtime.listWorktrees());
  });

  app.post('/api/tasks/:id/worktree/cleanup', (c) => {
    const updated = runtime.cleanupTaskWorktree(c.req.param('id'));
    if (!updated) return c.json({ error: 'Task not found' }, 404);
    return c.json(updated);
  });

  app.post('/api/tasks/:id/git/commit', async (c) => {
    const body = await c.req.json();
    const parsed = GitCommitInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    try {
      const res = runtime.commitTaskChanges(c.req.param('id'), parsed.data.message);
      return c.json({ ok: true, ...res });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  // Batch 3: Skills, MCP, Channels & Remote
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
    return c.json(runtime.getLanAccessInfo(host, port));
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

  // Batch 4: System Diagnostics, Cache & Backup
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

  // Phase 2.7: Phasor Bot Personal Assistant Hub
  app.get('/api/bot/state', (c) => c.json(runtime.getBotState()));

  app.post('/api/bot/toggle', async (c) => {
    const body = (await c.req.json()) as { enabled?: boolean };
    const enabled = Boolean(body.enabled);
    return c.json({
      state: runtime.toggleBot(enabled),
      settings: runtime.getSanitizedSettings()
    });
  });

  app.post('/api/bot/chat', async (c) => {
    const body = await c.req.json();
    const parsed = BotChatInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    const msg = await runtime.chatWithBot(
      parsed.data.message,
      parsed.data.source ?? 'desktop',
      parsed.data.repoPath
    );
    return c.json(msg, 201);
  });

  app.post('/api/bot/cancel', (c) => {
    return c.json({ ok: runtime.cancelBotChat() });
  });

  app.delete('/api/bot/messages', (c) => {
    runtime.clearBotMessages();
    return c.json({ ok: true });
  });

  app.post('/api/bot/actions/execute', async (c) => {
    const body = await c.req.json();
    const parsed = BotExecuteActionInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    return c.json(await runtime.executeBotAction(parsed.data));
  });

  app.post('/api/bot/patrol', async (c) => {
    return c.json(await runtime.runBotPatrol(true));
  });

  app.post('/api/bot/briefing', (c) => {
    return c.json(runtime.generateBotBriefing(), 201);
  });

  app.post('/api/bot/memories', async (c) => {
    const body = await c.req.json();
    const parsed = UpsertBotMemoryInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    return c.json(runtime.upsertBotMemory(parsed.data), 201);
  });

  app.delete('/api/bot/memories/:id', (c) => {
    const ok = runtime.deleteBotMemory(c.req.param('id'));
    if (!ok) return c.json({ error: 'Memory not found' }, 404);
    return c.json({ ok: true });
  });

  app.post('/api/bot/playbooks', async (c) => {
    const body = await c.req.json();
    const parsed = UpsertBotPlaybookInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    return c.json(runtime.upsertBotPlaybook(parsed.data), 201);
  });

  app.delete('/api/bot/playbooks/:id', (c) => {
    const ok = runtime.deleteBotPlaybook(c.req.param('id'));
    if (!ok) return c.json({ error: 'Playbook not found' }, 404);
    return c.json({ ok: true });
  });

  app.post('/api/bot/playbooks/:id/run', async (c) => {
    let topic: string | undefined;
    let repoPath: string | undefined;
    try {
      const body = (await c.req.json()) as { topic?: string; repoPath?: string };
      topic = body?.topic;
      repoPath = body?.repoPath;
    } catch {
      // Optional JSON body
    }
    try {
      return c.json(await runtime.runBotPlaybook(c.req.param('id'), topic, repoPath), 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 404);
    }
  });

  app.post('/api/bot/im/test', async (c) => {
    const body = (await c.req.json()) as { channel?: 'telegram' | 'feishu' };
    if (body.channel !== 'telegram' && body.channel !== 'feishu') {
      return c.json({ error: 'Invalid channel' }, 400);
    }
    return c.json(await runtime.testBotIm(body.channel));
  });

  app.post('/api/bot/im/feishu/webhook', async (c) => {
    const body = (await c.req.json()) as Record<string, unknown>;
    return c.json(await runtime.handleFeishuBotWebhook(body));
  });

  // Serve built WebUI for desktop & remote browser access
  if (webDistDir) {
    app.get('*', (c) => {
      const reqPath = c.req.path === '/' ? '/index.html' : c.req.path;
      const safeRel = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, '');
      let target = path.join(webDistDir, safeRel);
      if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
        target = path.join(webDistDir, 'index.html');
      }
      const ext = path.extname(target).toLowerCase();
      const content = fs.readFileSync(target);
      return c.body(content, 200, {
        'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream'
      });
    });
  }

  const server = serve({
    fetch: app.fetch,
    port,
    hostname: host
  });

  const wss = new WebSocketServer({ noServer: true });
  const termWss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url ?? '/', `http://${host}:${port}`);
    if (url.pathname === '/ws') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else if (url.pathname === '/ws/terminal') {
      const taskId = url.searchParams.get('taskId');
      const task = taskId ? runtime.getTask(taskId) : undefined;
      if (!taskId || !task) {
        socket.destroy();
        return;
      }
      termWss.handleUpgrade(request, socket, head, (ws) => {
        terminals.attach(taskId, task.worktreePath, ws);
      });
    } else {
      socket.destroy();
    }
  });

  const unsubscribe = runtime.subscribe((evt) => {
    const serialized = JSON.stringify(evt);
    for (const client of wss.clients) {
      if (client.readyState === 1) {
        client.send(serialized);
      }
    }
  });

  const lockFile = path.join(dataDir, 'daemon.json');
  const clientHost = host === '0.0.0.0' ? '127.0.0.1' : host;
  const writeLock = () => {
    fs.writeFileSync(
      lockFile,
      JSON.stringify(
        {
          pid: process.pid,
          host,
          port,
          url: `http://${clientHost}:${port}`,
          startedAt: new Date().toISOString()
        },
        null,
        2
      ),
      'utf8'
    );
  };
  writeLock();

  const cleanup = () => {
    unsubscribe();
    terminals.closeAll();
    runtime.dispose();
    try {
      if (fs.existsSync(lockFile)) {
        const current = JSON.parse(fs.readFileSync(lockFile, 'utf8')) as { pid?: number };
        if (current.pid === process.pid) {
          fs.unlinkSync(lockFile);
        }
      }
    } catch {
      // Ignore cleanup errors
    }
  };

  process.on('SIGINT', () => {
    cleanup();
    process.exit(0);
  });
  process.on('SIGTERM', () => {
    cleanup();
    process.exit(0);
  });

  console.log(`[phasor-daemon] listening on http://${host}:${port} (data: ${dataDir})`);
  return { server, wss, runtime, cleanup };
}
