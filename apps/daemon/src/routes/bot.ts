import fs from 'node:fs';
import path from 'node:path';
import {
  BotChatInputSchema,
  BotExecuteActionInputSchema,
  CreateBotGroupInputSchema,
  CreateBotJobInputSchema,
  CreateBotProfileInputSchema,
  ResolveBotInboxItemInputSchema,
  SpawnBotGroupWorktreeInputSchema,
  ToggleBotMessageReactionInputSchema,
  UpdateBotGroupInputSchema,
  UpdateBotProfileInputSchema,
  UpsertBotMemoryInputSchema,
  UpsertBotPlaybookInputSchema,
  UpsertBotSkillInputSchema
} from '@phasor/protocol';
import type { Hono } from 'hono';
import type { PhasorRuntime } from '../runtime.js';
import {
  getRequestRemoteAddress,
  isLoopbackRemoteAddress,
  isProxiedRequestHeaders
} from './middleware.js';

const ATTACHMENT_MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon'
};

export function registerBotRoutes(app: Hono, runtime: PhasorRuntime): void {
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
    const msg = await runtime.chatWithBot(parsed.data);
    return c.json(msg, 201);
  });

  app.post('/api/bot/cancel', async (c) => {
    let botId: string | undefined;
    let groupId: string | undefined;
    try {
      const body = (await c.req.json()) as { botId?: string; groupId?: string };
      botId = body?.botId;
      groupId = body?.groupId;
    } catch {
      // Optional JSON body
    }
    return c.json({ ok: runtime.cancelBotChat(botId, groupId) });
  });

  app.post('/api/bot/messages/:id/retry', async (c) => {
    try {
      const res = await runtime.retryBotMessage(c.req.param('id'));
      if (!res) return c.json({ error: 'Message not found or cannot be retried' }, 404);
      return c.json(res, 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.delete('/api/bot/messages', (c) => {
    const kindParam = c.req.query('channelKind');
    const channelKind = kindParam === 'direct' || kindParam === 'group' ? kindParam : undefined;
    const channelId = c.req.query('channelId') || undefined;
    runtime.clearBotMessages(channelKind, channelId);
    return c.json({ ok: true });
  });

  app.get('/api/bot/profiles', (c) => c.json(runtime.listBotProfiles()));

  app.post('/api/bot/profiles', async (c) => {
    const body = await c.req.json();
    const parsed = CreateBotProfileInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    return c.json(runtime.createBotProfile(parsed.data), 201);
  });

  app.patch('/api/bot/profiles/:id', async (c) => {
    const body = await c.req.json();
    const parsed = UpdateBotProfileInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    const updated = runtime.updateBotProfile(c.req.param('id'), parsed.data);
    if (!updated) return c.json({ error: 'Bot not found' }, 404);
    return c.json(updated);
  });

  app.delete('/api/bot/profiles/:id', (c) => {
    const ok = runtime.deleteBotProfile(c.req.param('id'));
    if (!ok) return c.json({ error: 'Bot not found' }, 404);
    return c.json({ ok: true });
  });

  app.post('/api/bot/profiles/:id/retry-bootstrap', async (c) => {
    const updated = await runtime.retryBotBootstrap(c.req.param('id'));
    if (!updated) return c.json({ error: 'Bot not found' }, 404);
    return c.json(updated);
  });

  app.post('/api/bot/profiles/:id/automations/:automationId/run', async (c) => {
    try {
      return c.json(await runtime.runBotAutomation(c.req.param('id'), c.req.param('automationId')));
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 404);
    }
  });

  app.get('/api/bot/profiles/:id/files', (c) => {
    try {
      return c.json(runtime.listBotFiles(c.req.param('id')));
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 404);
    }
  });

  app.get('/api/bot/profiles/:id/file', (c) => {
    const relPath = c.req.query('path') || '';
    if (!relPath) return c.json({ error: 'Missing path query' }, 400);
    try {
      return c.json(runtime.readBotFile(c.req.param('id'), relPath));
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.put('/api/bot/profiles/:id/file', async (c) => {
    const body = (await c.req.json()) as { path?: string; content?: string };
    if (!body?.path || typeof body.content !== 'string') {
      return c.json({ error: 'Missing path or content' }, 400);
    }
    try {
      return c.json(runtime.writeBotFile(c.req.param('id'), body.path, body.content));
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.get('/api/bot/profiles/:id/skills', (c) => {
    try {
      return c.json(runtime.listBotSkills(c.req.param('id')));
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 404);
    }
  });

  app.post('/api/bot/profiles/:id/skills', async (c) => {
    const body = await c.req.json();
    const parsed = UpsertBotSkillInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    try {
      return c.json(runtime.upsertBotSkill(c.req.param('id'), parsed.data), 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 404);
    }
  });

  app.post('/api/bot/profiles/:id/skills/import-local', async (c) => {
    const body = (await c.req.json()) as { skillId?: string };
    if (!body?.skillId) {
      return c.json({ error: 'Missing skillId' }, 400);
    }
    try {
      return c.json(runtime.importLocalSkillToBot(c.req.param('id'), body.skillId), 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 404);
    }
  });

  app.patch('/api/bot/profiles/:id/skills/:slug/toggle', async (c) => {
    const body = (await c.req.json()) as { enabled?: boolean };
    try {
      const updated = runtime.toggleBotSkill(
        c.req.param('id'),
        c.req.param('slug'),
        Boolean(body?.enabled)
      );
      if (!updated) return c.json({ error: 'Skill not found' }, 404);
      return c.json(updated);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 404);
    }
  });

  app.delete('/api/bot/profiles/:id/skills/:slug', (c) => {
    try {
      const ok = runtime.deleteBotSkill(c.req.param('id'), c.req.param('slug'));
      if (!ok) return c.json({ error: 'Skill not found' }, 404);
      return c.json({ ok: true });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 404);
    }
  });

  app.get('/api/bot/groups', (c) => c.json(runtime.listBotGroups()));

  app.post('/api/bot/groups', async (c) => {
    const body = await c.req.json();
    const parsed = CreateBotGroupInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    try {
      return c.json(runtime.createBotGroup(parsed.data), 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.patch('/api/bot/groups/:id', async (c) => {
    const body = await c.req.json();
    const parsed = UpdateBotGroupInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    const updated = runtime.updateBotGroup(c.req.param('id'), parsed.data);
    if (!updated) return c.json({ error: 'Bot group not found' }, 404);
    return c.json(updated);
  });

  app.delete('/api/bot/groups/:id', (c) => {
    const ok = runtime.deleteBotGroup(c.req.param('id'));
    if (!ok) return c.json({ error: 'Bot group not found' }, 404);
    return c.json({ ok: true });
  });

  app.get('/api/bot/groups/:id/presence', (c) => {
    return c.json(runtime.getBotGroupPresence(c.req.param('id')));
  });

  app.delete('/api/bot/groups/:id/queue/:queueId', (c) => {
    const ok = runtime.removeQueuedBotGroupMessage(c.req.param('id'), c.req.param('queueId'));
    if (!ok) return c.json({ error: 'Queued message not found' }, 404);
    return c.json({ ok: true });
  });

  app.post('/api/bot/groups/:id/continue', async (c) => {
    let prompt: string | undefined;
    try {
      const body = (await c.req.json()) as { prompt?: unknown };
      if (typeof body?.prompt === 'string' && body.prompt.trim()) {
        prompt = body.prompt.trim();
      }
    } catch {
      // Optional JSON body
    }
    try {
      const msgs = await runtime.continueBotGroupDiscussion(c.req.param('id'), prompt);
      return c.json(msgs, 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.get('/api/bot/groups/:id/memory', (c) => {
    try {
      return c.json(runtime.readBotGroupMemory(c.req.param('id')));
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 404);
    }
  });

  app.put('/api/bot/groups/:id/memory', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { content?: unknown };
    if (typeof body.content !== 'string') {
      return c.json({ error: 'Missing content string' }, 400);
    }
    try {
      return c.json(runtime.writeBotGroupMemory(c.req.param('id'), body.content));
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 404);
    }
  });

  app.post('/api/bot/groups/:id/pins', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      content?: unknown;
      sourceMessageId?: unknown;
      authorName?: unknown;
    };
    const content = typeof body.content === 'string' ? body.content.trim() : '';
    if (!content) {
      return c.json({ error: 'Missing content' }, 400);
    }
    const updated = runtime.pinBotGroupDecision(c.req.param('id'), {
      content,
      sourceMessageId: typeof body.sourceMessageId === 'string' ? body.sourceMessageId : null,
      authorName: typeof body.authorName === 'string' ? body.authorName : null
    });
    if (!updated) return c.json({ error: 'Bot group not found' }, 404);
    return c.json(updated, 201);
  });

  app.delete('/api/bot/groups/:id/pins/:pinId', (c) => {
    const updated = runtime.unpinBotGroupDecision(c.req.param('id'), c.req.param('pinId'));
    if (!updated) return c.json({ error: 'Bot group not found' }, 404);
    return c.json(updated);
  });

  app.post('/api/bot/groups/:id/spawn-worktree', async (c) => {
    let body: unknown = {};
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON body' }, 400);
    }
    const parsed = SpawnBotGroupWorktreeInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    try {
      return c.json(runtime.spawnBotGroupWorktreeTask(c.req.param('id'), parsed.data), 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.post('/api/bot/messages/:id/react', async (c) => {
    let body: unknown = {};
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON body' }, 400);
    }
    const parsed = ToggleBotMessageReactionInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    const updated = runtime.toggleBotMessageReaction(c.req.param('id'), parsed.data);
    if (!updated) return c.json({ error: 'Bot message not found' }, 404);
    return c.json(updated);
  });

  app.get('/api/attachments/:filename', (c) => {
    const rawName = path.basename(c.req.param('filename') || '');
    if (!rawName || rawName === '.' || rawName === '..') {
      return c.json({ error: 'Invalid filename' }, 400);
    }
    const attachDir = path.resolve(runtime.getSystemDiagnostics().dataDir, 'attachments');
    const full = path.resolve(attachDir, rawName);
    if (
      !full.startsWith(attachDir + path.sep) ||
      !fs.existsSync(full) ||
      !fs.statSync(full).isFile()
    ) {
      return c.json({ error: 'Attachment not found' }, 404);
    }
    const realAttachDir = fs.realpathSync(attachDir);
    const realFull = fs.realpathSync(full);
    const relReal = path.relative(realAttachDir, realFull);
    if (!relReal || relReal.startsWith('..') || path.isAbsolute(relReal)) {
      return c.json({ error: 'Attachment not found' }, 404);
    }
    const ext = path.extname(realFull).toLowerCase();
    const contentType = ATTACHMENT_MIME_TYPES[ext] ?? 'application/octet-stream';
    const forceDownload =
      ext === '.html' || ext === '.htm' || ext === '.js' || ext === '.mjs' || ext === '.svg';
    const headers: Record<string, string> = {
      'Content-Type': contentType,
      'Cache-Control': 'private, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy':
        "sandbox; default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'"
    };
    if (forceDownload) {
      const safeName = rawName.replace(/[^a-zA-Z0-9._-]/g, '_');
      headers['Content-Disposition'] = `attachment; filename="${safeName}"`;
    }
    return new Response(fs.readFileSync(realFull), { headers });
  });

  app.post('/api/attachments/upload', async (c) => {
    const body = (await c.req.json()) as {
      name?: string;
      mimeType?: string;
      dataBase64?: string;
    };
    if (!body?.dataBase64 || typeof body.dataBase64 !== 'string') {
      return c.json({ error: 'Missing dataBase64' }, 400);
    }
    try {
      return c.json(
        runtime.saveAttachment({
          name: body.name || 'file',
          mimeType: body.mimeType || 'application/octet-stream',
          dataBase64: body.dataBase64
        }),
        201
      );
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.post('/api/bot/actions/execute', async (c) => {
    const body = await c.req.json();
    const parsed = BotExecuteActionInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    return c.json(await runtime.executeBotAction(parsed.data));
  });

  app.get('/api/bot/jobs', (c) => {
    const botId = c.req.query('botId') || undefined;
    return c.json(runtime.listBotJobs(botId));
  });

  app.post('/api/bot/jobs', async (c) => {
    const body = await c.req.json();
    const parsed = CreateBotJobInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    const result = runtime.createBotJob(parsed.data);
    return c.json(result, result.deduplicated ? 200 : 201);
  });

  app.post('/api/bot/jobs/:id/retry', async (c) => {
    const updated = await runtime.retryBotJob(c.req.param('id'));
    if (!updated) return c.json({ error: 'Bot job not found' }, 404);
    return c.json(updated);
  });

  app.post('/api/bot/jobs/:id/cancel', (c) => {
    const ok = runtime.cancelBotJob(c.req.param('id'));
    if (!ok) return c.json({ error: 'Bot job not found or already finished' }, 404);
    return c.json({ ok: true });
  });

  app.get('/api/bot/runs', (c) => {
    const botId = c.req.query('botId') || undefined;
    const jobId = c.req.query('jobId') || undefined;
    const limitRaw = c.req.query('limit');
    const limit = limitRaw ? Number(limitRaw) : undefined;
    return c.json(
      runtime.listBotRuns({
        botId,
        jobId,
        limit: Number.isFinite(limit) ? limit : undefined
      })
    );
  });

  app.get('/api/bot/inbox', (c) => {
    const botId = c.req.query('botId') || undefined;
    const statusRaw = c.req.query('status');
    const status =
      statusRaw === 'pending' ||
      statusRaw === 'resolved' ||
      statusRaw === 'dismissed' ||
      statusRaw === 'expired'
        ? statusRaw
        : undefined;
    return c.json(runtime.listBotInbox({ botId, status }));
  });

  app.post('/api/bot/inbox/:id/resolve', async (c) => {
    const body = await c.req.json();
    const parsed = ResolveBotInboxItemInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    try {
      const updated = await runtime.resolveBotInboxItem(c.req.param('id'), parsed.data);
      if (!updated) return c.json({ error: 'Inbox item not found' }, 404);
      return c.json(updated);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.post('/api/bot/inbox/:id/dismiss', (c) => {
    const updated = runtime.dismissBotInboxItem(c.req.param('id'));
    if (!updated) return c.json({ error: 'Inbox item not found' }, 404);
    return c.json(updated);
  });

  app.get('/api/bot/triggers', (c) => {
    const botId = c.req.query('botId') || undefined;
    return c.json(runtime.listBotTriggers(botId));
  });

  app.get('/api/bot/events', (c) => {
    const botId = c.req.query('botId') || undefined;
    const sourceRaw = c.req.query('source');
    const source =
      sourceRaw === 'github' ||
      sourceRaw === 'feishu' ||
      sourceRaw === 'telegram' ||
      sourceRaw === 'webhook' ||
      sourceRaw === 'task_event'
        ? sourceRaw
        : undefined;
    const limitRaw = c.req.query('limit');
    const limit = limitRaw ? Number(limitRaw) : undefined;
    return c.json(
      runtime.listBotEvents({
        botId,
        source,
        limit: Number.isFinite(limit) ? limit : undefined
      })
    );
  });

  app.post('/api/bot/events/:id/replay', async (c) => {
    const res = await runtime.replayBotEvent(c.req.param('id'));
    if (!res) return c.json({ error: 'Bot event not found' }, 404);
    return c.json(res, 201);
  });

  app.post('/api/bot/webhooks/github', async (c) => {
    const remoteAddress = getRequestRemoteAddress(c);
    const isProxied = isProxiedRequestHeaders((name) => c.req.header(name));
    const isDirectLoopback =
      (!remoteAddress || isLoopbackRemoteAddress(remoteAddress)) && !isProxied;
    const rawBody = await c.req.text();
    const result = await runtime.handleBotGitHubWebhook({
      rawBody,
      signatureHeader: c.req.header('x-hub-signature-256'),
      eventType: c.req.header('x-github-event') ?? 'unknown',
      deliveryId: c.req.header('x-github-delivery') ?? null,
      botId: c.req.query('botId') || undefined,
      requireSignature: !isDirectLoopback
    });
    if (!result.ok) {
      return c.json({ error: result.error }, result.status);
    }
    return c.json(result, result.deduplicated || result.ignored ? 200 : 201);
  });

  app.post('/api/bot/webhooks/generic', async (c) => {
    const remoteAddress = getRequestRemoteAddress(c);
    const isProxied = isProxiedRequestHeaders((name) => c.req.header(name));
    const isDirectLoopback =
      (!remoteAddress || isLoopbackRemoteAddress(remoteAddress)) && !isProxied;
    const rawBody = await c.req.text();
    const result = await runtime.handleBotGenericWebhook({
      rawBody,
      signatureHeader: c.req.header('x-phasor-signature') ?? c.req.header('x-hub-signature-256'),
      eventType: c.req.header('x-phasor-event') ?? undefined,
      deliveryId: c.req.header('x-phasor-delivery') ?? null,
      botId: c.req.query('botId') || undefined,
      requireSignature: !isDirectLoopback
    });
    if (!result.ok) {
      return c.json({ error: result.error }, result.status);
    }
    return c.json(result, result.deduplicated || result.ignored ? 200 : 201);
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
    const result = await runtime.handleFeishuBotWebhook(body, { requireVerificationToken: true });
    if (typeof result.error === 'string') {
      return c.json(result, 401);
    }
    return c.json(result);
  });
}
