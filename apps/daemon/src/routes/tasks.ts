import fs from 'node:fs';
import {
  type BuiltinSkillId,
  BuiltinSkillIdSchema,
  CreatePrInputSchema,
  CreateSubTopicInputSchema,
  CreateTaskInputSchema,
  ExecuteSlashCommandInputSchema,
  FixPrCiInputSchema,
  ForkNodeInputSchema,
  GitCommitInputSchema,
  HandoverInputSchema,
  MergeSubTopicBackInputSchema,
  MergeWorktreeInputSchema,
  ResolveApprovalInputSchema,
  ResolveUserQuestionInputSchema,
  SpawnAgentGroupWorktreeInputSchema,
  StartRunInputSchema,
  ToggleTaskNodeReactionInputSchema,
  UpdateTaskInputSchema
} from '@phasor/protocol';
import type { Context, Hono } from 'hono';
import type { PhasorRuntime } from '../runtime.js';
import type { BrowserCommandAction } from '../services/browser-bridge.js';
import {
  createTaskPr,
  generatePrDraft,
  getTaskPrStatus,
  triggerPrCiAutoFix
} from '../services/pr-ci-service.js';
import type { TerminalManager } from '../terminal.js';

export function registerTaskRoutes(
  app: Hono,
  runtime: PhasorRuntime,
  terminals: TerminalManager
): void {
  app.get('/api/orchestration/status', (c) => {
    return c.json(runtime.getOrchestrationStatus());
  });

  app.post('/api/orchestration/install', async (c) => {
    let body: { targetIds?: string[] } = {};
    try {
      body = (await c.req.json()) as { targetIds?: string[] };
    } catch {
      body = {};
    }
    return c.json(runtime.installOrchestrationSkill(body.targetIds));
  });

  app.get('/api/orchestration/guide', (c) => {
    return c.text(runtime.getOrchestrationGuide());
  });

  // Unified Built-in Skills Hub routes
  app.get('/api/skills/builtin/status', (c) => {
    return c.json(runtime.getBuiltinSkillsStatus());
  });

  app.post('/api/skills/builtin/install', async (c) => {
    let body: { skillIds?: BuiltinSkillId[]; targetIds?: string[] } = {};
    try {
      body = (await c.req.json()) as { skillIds?: BuiltinSkillId[]; targetIds?: string[] };
    } catch {
      body = {};
    }
    return c.json(runtime.installBuiltinSkills(body));
  });

  app.get('/api/skills/builtin/:skillId/guide', (c) => {
    const parsed = BuiltinSkillIdSchema.safeParse(c.req.param('skillId'));
    if (!parsed.success) {
      return c.json({ error: 'Unknown builtin skillId' }, 404);
    }
    return c.text(runtime.getBuiltinSkillGuide(parsed.data));
  });

  // Built-in Browser Control routes
  const handleBrowserPost = (action: BrowserCommandAction) => async (c: Context) => {
    let body: Record<string, unknown> = {};
    try {
      body = (await c.req.json()) as Record<string, unknown>;
    } catch {
      body = {};
    }
    try {
      const result = await runtime.executeBrowserAction(action, body);
      return c.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const status = message.startsWith('BROWSER_BRIDGE_OFFLINE')
        ? 503
        : message.startsWith('BROWSER_USER_IN_CONTROL')
          ? 423
          : 400;
      return c.json({ error: message }, status);
    }
  };

  app.post('/api/browser/navigate', handleBrowserPost('navigate'));
  app.post('/api/browser/snapshot', handleBrowserPost('snapshot'));
  app.post('/api/browser/screenshot', handleBrowserPost('screenshot'));
  app.post('/api/browser/click', handleBrowserPost('click'));
  app.post('/api/browser/type', handleBrowserPost('type'));
  app.post('/api/browser/select', handleBrowserPost('select'));
  app.post('/api/browser/drag', handleBrowserPost('drag'));
  app.post('/api/browser/hover', handleBrowserPost('hover'));
  app.post('/api/browser/press-key', handleBrowserPost('press_key'));
  app.post('/api/browser/wait', handleBrowserPost('wait'));
  app.post('/api/browser/inspect', handleBrowserPost('inspect'));
  app.post('/api/browser/scroll', handleBrowserPost('scroll'));
  app.post('/api/browser/eval', handleBrowserPost('eval'));
  app.post('/api/browser/reload', handleBrowserPost('reload'));
  app.post('/api/browser/back', handleBrowserPost('back'));
  app.post('/api/browser/forward', handleBrowserPost('forward'));
  app.post('/api/browser/tabs/list', handleBrowserPost('list_tabs'));
  app.post('/api/browser/tabs/new', handleBrowserPost('new_tab'));
  app.post('/api/browser/tabs/close', handleBrowserPost('close_tab'));
  app.post('/api/browser/tabs/focus', handleBrowserPost('focus_tab'));
  app.post('/api/browser/set-files', handleBrowserPost('set_files'));
  app.post('/api/browser/dialog', handleBrowserPost('handle_dialog'));
  app.post('/api/browser/fetch', handleBrowserPost('fetch'));
  app.post('/api/browser/state', handleBrowserPost('get_state'));
  app.post('/api/browser/clipboard', handleBrowserPost('clipboard'));
  app.post('/api/browser/select-text', handleBrowserPost('select_text'));
  app.post('/api/browser/find', handleBrowserPost('find'));
  app.post('/api/browser/zoom', handleBrowserPost('zoom'));
  app.post('/api/browser/network', handleBrowserPost('network_logs'));
  app.post('/api/browser/downloads', handleBrowserPost('downloads'));
  app.post('/api/browser/emulate', handleBrowserPost('emulate'));
  app.post('/api/browser/storage', handleBrowserPost('storage'));
  app.post('/api/browser/pdf', handleBrowserPost('pdf'));

  app.get('/api/browser/activity', (c) => {
    const taskId = c.req.query('taskId') || undefined;
    return c.json(runtime.getBrowserActivityState(taskId));
  });

  app.post('/api/browser/activity/stop', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { taskId?: string };
    return c.json(runtime.stopBrowserActivity(body.taskId));
  });

  app.get('/api/browser/timeline', (c) => {
    const taskId = c.req.query('taskId') || undefined;
    const limitRaw = Number(c.req.query('limit') ?? 60);
    const limit = Number.isFinite(limitRaw) ? limitRaw : 60;
    return c.json(runtime.getBrowserTimeline(taskId, limit));
  });

  app.delete('/api/browser/timeline', (c) => {
    const taskId = c.req.query('taskId') || undefined;
    return c.json(runtime.clearBrowserTimeline(taskId));
  });

  app.get('/api/browser/origin-approvals', (c) => {
    const taskId = c.req.query('taskId') || undefined;
    return c.json(runtime.listPendingBrowserOriginApprovals(taskId));
  });

  app.post('/api/browser/origin-approvals/:requestId/decide', async (c) => {
    const requestId = c.req.param('requestId');
    const body = (await c.req.json().catch(() => ({}))) as {
      decision?: 'allow_once' | 'allow_always' | 'deny';
    };
    const decision = body.decision;
    if (decision !== 'allow_once' && decision !== 'allow_always' && decision !== 'deny') {
      return c.json(
        { error: 'Invalid decision. Expected allow_once, allow_always, or deny.' },
        400
      );
    }
    try {
      return c.json(runtime.decideBrowserOriginApproval(requestId, decision));
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 404);
    }
  });

  app.post('/api/browser/subagent', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      taskId?: string;
      goal?: string;
      startUrl?: string;
      expectedOutcome?: string;
      maxSteps?: number;
      requireVisualVerification?: boolean;
    };
    try {
      return c.json(
        runtime.delegateBrowserSubagent({
          taskId: body.taskId,
          goal: String(body.goal ?? ''),
          startUrl: body.startUrl,
          expectedOutcome: body.expectedOutcome,
          maxSteps: body.maxSteps,
          requireVisualVerification: body.requireVisualVerification
        })
      );
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.post('/api/browser/batch', async (c) => {
    let body: Record<string, unknown> = {};
    try {
      body = (await c.req.json()) as Record<string, unknown>;
    } catch {
      body = {};
    }
    try {
      return c.json(await runtime.executeBrowserBatch(body));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const status = message.startsWith('BROWSER_BRIDGE_OFFLINE')
        ? 503
        : message.startsWith('BROWSER_USER_IN_CONTROL')
          ? 423
          : 400;
      return c.json({ error: message }, status);
    }
  });

  app.post('/api/browser/run', async (c) => {
    let body: Record<string, unknown> = {};
    try {
      body = (await c.req.json()) as Record<string, unknown>;
    } catch {
      body = {};
    }
    try {
      return c.json(await runtime.executeBrowserScript(body));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const status = message.startsWith('BROWSER_BRIDGE_OFFLINE')
        ? 503
        : message.startsWith('BROWSER_USER_IN_CONTROL')
          ? 423
          : 400;
      return c.json({ error: message }, status);
    }
  });

  app.get('/api/browser/control', (c) => {
    const taskId = c.req.query('taskId') || undefined;
    return c.json(runtime.getBrowserControlStates(taskId));
  });

  app.post('/api/browser/control/handoff', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      taskId?: string;
      tabId?: string;
      reason?: string;
      waitForResume?: boolean;
      timeoutMs?: number;
    };
    return c.json(await runtime.requestBrowserHandoff(body));
  });

  app.post('/api/browser/control/take-over', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      taskId?: string;
      tabId?: string;
      reason?: string;
    };
    return c.json(runtime.takeBrowserUserControl(body));
  });

  app.post('/api/browser/control/resume', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      taskId?: string;
      tabId?: string;
    };
    return c.json(runtime.resumeBrowserAgentControl(body));
  });

  app.get('/api/browser/recipes', (c) => {
    const taskId = c.req.query('taskId') || undefined;
    return c.json(runtime.listBrowserRecipes(taskId));
  });

  app.post('/api/browser/recipes', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      name: string;
      description?: string;
      code?: string;
      variables?: string[];
      fromTrace?: boolean;
      taskId?: string;
    };
    try {
      return c.json(runtime.saveBrowserRecipe(body));
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.post('/api/browser/recipes/run', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      name: string;
      taskId?: string;
      tabId?: string;
      vars?: Record<string, unknown>;
      timeoutMs?: number;
    };
    try {
      return c.json(await runtime.runBrowserRecipe(body));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const status = message.startsWith('BROWSER_BRIDGE_OFFLINE')
        ? 503
        : message.startsWith('BROWSER_USER_IN_CONTROL')
          ? 423
          : 400;
      return c.json({ error: message }, status);
    }
  });

  app.get('/api/browser/console', (c) => {
    const taskId = c.req.query('taskId') || undefined;
    const level = c.req.query('level') || undefined;
    const limitRaw = Number(c.req.query('limit') ?? 50);
    const limit = Number.isFinite(limitRaw) ? limitRaw : 50;
    const logs = runtime.getBrowserConsoleLogs({ taskId, level, limit });
    return c.json({ count: logs.length, logs });
  });

  // Computer Control routes
  app.get('/api/computer/status', (c) => {
    return c.json(runtime.getComputerUseStatus());
  });

  app.post('/api/computer/emergency-stop', (c) => {
    return c.json(runtime.triggerComputerEmergencyStop());
  });

  app.post('/api/computer/resume', (c) => {
    return c.json(runtime.clearComputerEmergencyStop());
  });

  app.get('/api/computer/sandbox/status', async (c) => {
    return c.json(await runtime.sandboxDesktop.getStatus());
  });

  app.post('/api/computer/sandbox/start', async (c) => {
    try {
      return c.json(await runtime.sandboxDesktop.start());
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.post('/api/computer/sandbox/stop', async (c) => {
    return c.json(await runtime.sandboxDesktop.stop());
  });

  app.get('/api/system/terminal-host', (c) => {
    return c.json(terminals.getStatus());
  });

  const handleComputerPost =
    (
      op:
        | 'focusWindow'
        | 'getUiTree'
        | 'actByRef'
        | 'routeHint'
        | 'screenshot'
        | 'click'
        | 'type'
        | 'hotkey'
        | 'scroll'
    ) =>
    async (c: Context) => {
      let body: Record<string, unknown> = {};
      try {
        body = (await c.req.json()) as Record<string, unknown>;
      } catch {
        body = {};
      }
      try {
        const result = await runtime.executeComputerAction(op, body);
        return c.json(result);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const status =
          message.startsWith('COMPUTER_USE_DISABLED') ||
          message.startsWith('COMPUTER_USE_EMERGENCY_STOPPED') ||
          message.startsWith('COMPUTER_USE_BLOCKED_PROCESS') ||
          message.startsWith('COMPUTER_USE_APPROVAL_DENIED')
            ? 403
            : 400;
        return c.json({ error: message }, status);
      }
    };

  app.get('/api/computer/windows', async (c) => {
    try {
      const includeMinimized = c.req.query('includeMinimized') === 'true';
      const result = await runtime.executeComputerAction('listWindows', { includeMinimized });
      return c.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const status =
        message.startsWith('COMPUTER_USE_DISABLED') ||
        message.startsWith('COMPUTER_USE_EMERGENCY_STOPPED')
          ? 403
          : 400;
      return c.json({ error: message }, status);
    }
  });

  app.get('/api/computer/audit', (c) => {
    const limit = Number(c.req.query('limit') ?? 30);
    const taskId = c.req.query('taskId') || undefined;
    return c.json({
      records: runtime.computerUse.listAuditRecords(Number.isFinite(limit) ? limit : 30, taskId)
    });
  });

  app.get('/api/computer/captures/:filename', (c) => {
    const resolved = runtime.computerUse.resolveCaptureFile(c.req.param('filename'));
    if (!resolved) {
      return c.json({ error: 'Capture not found' }, 404);
    }
    const buf = fs.readFileSync(resolved);
    return c.body(buf, 200, {
      'Content-Type': 'image/png',
      'Cache-Control': 'private, max-age=600'
    });
  });

  app.post('/api/computer/focus', handleComputerPost('focusWindow'));
  app.post('/api/computer/ui-tree', handleComputerPost('getUiTree'));
  app.post('/api/computer/act-ref', handleComputerPost('actByRef'));
  app.post('/api/computer/route-hint', handleComputerPost('routeHint'));
  app.post('/api/computer/screenshot', handleComputerPost('screenshot'));
  app.post('/api/computer/click', handleComputerPost('click'));
  app.post('/api/computer/type', handleComputerPost('type'));
  app.post('/api/computer/hotkey', handleComputerPost('hotkey'));
  app.post('/api/computer/scroll', handleComputerPost('scroll'));

  app.get('/api/tasks/:id/workers', (c) => {
    const id = c.req.param('id');
    const task = runtime.getTask(id);
    if (!task) return c.json({ error: 'Task not found' }, 404);
    const workers = runtime.listWorkerSubTopics(id);
    return c.json({ parentTaskId: id, count: workers.length, workers });
  });

  app.post('/api/tasks/:id/workers', async (c) => {
    const id = c.req.param('id');
    let body: {
      title?: string;
      agentId?: string;
      prompt?: string;
      worktreeMode?: 'shared_parent' | 'isolated';
      model?: string;
      autoReportToParent?: boolean;
      autoWakeParent?: boolean;
    };
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON body' }, 400);
    }
    const parentTask = runtime.getTask(id);
    const resolvedAgentId = body.agentId?.trim() || parentTask?.activeAgentId || '';
    if (!body.title?.trim() || !resolvedAgentId || !body.prompt?.trim()) {
      return c.json({ error: 'title, agentId, and prompt are required' }, 400);
    }
    try {
      const { worker, run } = runtime.spawnWorkerSubTopic(id, {
        title: body.title.trim(),
        agentId: resolvedAgentId,
        prompt: body.prompt.trim(),
        worktreeMode: body.worktreeMode === 'isolated' ? 'isolated' : 'shared_parent',
        ...(body.model?.trim() ? { model: body.model.trim() } : {}),
        ...(typeof body.autoReportToParent === 'boolean'
          ? { autoReportToParent: body.autoReportToParent }
          : {}),
        ...(typeof body.autoWakeParent === 'boolean' ? { autoWakeParent: body.autoWakeParent } : {})
      });
      return c.json({ worker, run }, 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.get('/api/tasks', (c) => c.json(runtime.listTasks()));

  app.get('/api/tasks/search', (c) => {
    const q = (c.req.query('q') ?? '').trim();
    const limitRaw = Number(c.req.query('limit') ?? 30);
    const limit = Number.isFinite(limitRaw) ? Math.min(80, Math.max(1, Math.floor(limitRaw))) : 30;
    const includeArchived =
      c.req.query('includeArchived') === '1' || c.req.query('includeArchived') === 'true';
    return c.json(runtime.searchWorkspaceTasks(q, { limit, includeArchived }));
  });

  app.post('/api/tasks', async (c) => {
    try {
      const body = await c.req.json();
      const parsed = CreateTaskInputSchema.safeParse(body);
      if (!parsed.success) {
        return c.json({ error: parsed.error.flatten() }, 400);
      }
      const task = runtime.createTask(parsed.data);
      return c.json(task, 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.get('/api/tasks/:id', (c) => {
    const task = runtime.getTask(c.req.param('id'));
    if (!task) return c.json({ error: 'Task not found' }, 404);
    return c.json(runtime.enrichTaskWithContextSummary(task));
  });

  app.get('/api/tasks/:id/subagent-traces', (c) => {
    const id = c.req.param('id');
    const task = runtime.getTask(id);
    if (!task) return c.json({ error: 'Task not found' }, 404);
    return c.json(runtime.getTaskSubagentTraces(id));
  });

  app.patch('/api/tasks/:id', async (c) => {
    try {
      const body = await c.req.json();
      const parsed = UpdateTaskInputSchema.safeParse(body);
      if (!parsed.success) {
        return c.json({ error: parsed.error.flatten() }, 400);
      }
      const updated = runtime.updateTask(c.req.param('id'), parsed.data);
      if (!updated) return c.json({ error: 'Task not found' }, 404);
      return c.json(updated);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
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

  app.get('/api/tasks/:id/group/presence', (c) => {
    return c.json(runtime.getAgentGroupPresence(c.req.param('id')));
  });

  app.get('/api/tasks/:id/group/state', (c) => {
    const state = runtime.getGroupStateSnapshot(c.req.param('id'));
    if (!state) return c.json({ error: 'Group task not found' }, 404);
    return c.json(state);
  });

  app.get('/api/tasks/:id/group/history', (c) => {
    const query = c.req.query('q') ?? c.req.query('query') ?? undefined;
    const sender = c.req.query('sender') ?? undefined;
    const limitRaw = Number(c.req.query('limit') ?? '10');
    const offsetRaw = Number(c.req.query('offset') ?? '0');
    const neighborsRaw = Number(c.req.query('neighbors') ?? '0');
    return c.json(
      runtime.searchGroupHistory(c.req.param('id'), {
        query,
        sender,
        limit: Number.isFinite(limitRaw) ? limitRaw : 10,
        offset: Number.isFinite(offsetRaw) ? offsetRaw : 0,
        contextNeighbors: Number.isFinite(neighborsRaw) ? neighborsRaw : 0
      })
    );
  });

  app.post('/api/tasks/:id/group/decisions', async (c) => {
    let body: { content?: unknown; sourceNodeId?: unknown; authorName?: unknown } = {};
    try {
      body = (await c.req.json()) as typeof body;
    } catch {
      return c.json({ error: 'Invalid JSON body' }, 400);
    }
    const content = typeof body.content === 'string' ? body.content.trim() : '';
    if (content.length < 3) {
      return c.json({ error: 'Decision content must be at least 3 characters' }, 400);
    }
    const pinned = runtime.pinGroupDecision(c.req.param('id'), {
      content,
      sourceNodeId: typeof body.sourceNodeId === 'string' ? body.sourceNodeId : null,
      authorName: typeof body.authorName === 'string' ? body.authorName : '用户'
    });
    if (!pinned) return c.json({ error: 'Group task not found' }, 404);
    return c.json(pinned, 201);
  });

  app.delete('/api/tasks/:id/group/decisions/:decisionId', (c) => {
    const updated = runtime.unpinGroupDecision(c.req.param('id'), c.req.param('decisionId'));
    if (!updated) return c.json({ error: 'Group task not found' }, 404);
    return c.json(updated);
  });

  app.post('/api/tasks/:id/group/stop', (c) => {
    return c.json(runtime.stopAgentGroupRound(c.req.param('id')));
  });

  app.post('/api/tasks/:id/group/continue', async (c) => {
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
      const run = runtime.continueAgentGroupRound(c.req.param('id'), prompt);
      return c.json(run, 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.post('/api/tasks/:id/group/new-topic', async (c) => {
    let topicTitle: string | undefined;
    try {
      const body = (await c.req.json()) as { topicTitle?: unknown };
      if (typeof body?.topicTitle === 'string' && body.topicTitle.trim()) {
        topicTitle = body.topicTitle.trim();
      }
    } catch {
      // Optional JSON body
    }
    const result = runtime.startNewGroupTopic(c.req.param('id'), { topicTitle });
    if (!result) return c.json({ error: 'Group task not found' }, 404);
    return c.json(result, 201);
  });

  app.post('/api/tasks/:id/group/members/:memberId/retry', async (c) => {
    let prompt: string | undefined;
    let failedRunId: string | undefined;
    try {
      const body = (await c.req.json()) as { prompt?: unknown; failedRunId?: unknown };
      if (typeof body?.prompt === 'string' && body.prompt.trim()) {
        prompt = body.prompt.trim();
      }
      if (typeof body?.failedRunId === 'string' && body.failedRunId.trim()) {
        failedRunId = body.failedRunId.trim();
      }
    } catch {
      // Optional JSON body
    }
    try {
      const run = runtime.retryAgentGroupMemberTurn(
        c.req.param('id'),
        c.req.param('memberId'),
        { prompt, failedRunId }
      );
      return c.json(run, 201);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const status = msg.startsWith('GROUP_ROUND_BUSY:') ? 409 : 400;
      return c.json({ error: msg }, status);
    }
  });

  app.post('/api/tasks/:id/group/spawn-worktree', async (c) => {
    let body: unknown = {};
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON body' }, 400);
    }
    const parsed = SpawnAgentGroupWorktreeInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    try {
      const result = runtime.spawnAgentGroupWorktreeTask(c.req.param('id'), parsed.data);
      return c.json(result, 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.get('/api/tasks/:id/supervisor', (c) => {
    const snap = runtime.getSupervisorSnapshot(c.req.param('id'));
    if (!snap) return c.json({ error: 'Task not found' }, 404);
    return c.json(snap);
  });

  app.patch('/api/tasks/:id/supervisor', async (c) => {
    let body: Record<string, unknown> = {};
    try {
      body = (await c.req.json()) as Record<string, unknown>;
    } catch {
      return c.json({ error: 'Invalid JSON body' }, 400);
    }
    try {
      const result = runtime.configureSupervisor(c.req.param('id'), {
        ...(typeof body.enabled === 'boolean' ? { enabled: body.enabled } : {}),
        ...(typeof body.status === 'string'
          ? { status: body.status as 'idle' | 'running' | 'paused' | 'completed' | 'halted' }
          : {}),
        ...(typeof body.goal === 'string' ? { goal: body.goal } : {}),
        ...(typeof body.maxCycles === 'number' ? { maxCycles: body.maxCycles } : {}),
        ...(typeof body.maxRevisionsPerItem === 'number'
          ? { maxRevisionsPerItem: body.maxRevisionsPerItem }
          : {}),
        ...(body.wakeMode === 'batch' || body.wakeMode === 'each_worker'
          ? { wakeMode: body.wakeMode }
          : {}),
        ...(typeof body.resetCycleCount === 'boolean'
          ? { resetCycleCount: body.resetCycleCount }
          : {})
      });
      return c.json(result);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.post('/api/tasks/:id/supervisor/plan', async (c) => {
    let body: Record<string, unknown> = {};
    try {
      body = (await c.req.json()) as Record<string, unknown>;
    } catch {
      return c.json({ error: 'Invalid JSON body' }, 400);
    }
    try {
      const result = runtime.updateSupervisorPlan(c.req.param('id'), {
        ...(typeof body.goal === 'string' ? { goal: body.goal } : {}),
        ...(Array.isArray(body.items)
          ? {
              items: body.items as Array<{
                id: string;
                title: string;
                description?: string;
                agentId?: string | null;
                worktreeMode?: 'isolated' | 'shared_parent';
                dependsOn?: string[];
                status?:
                  | 'pending'
                  | 'dispatched'
                  | 'reviewing'
                  | 'revising'
                  | 'merged'
                  | 'completed'
                  | 'failed'
                  | 'skipped';
                maxRevisions?: number;
                lastReviewNote?: string | null;
              }>
            }
          : {}),
        replaceAll: body.replaceAll === true,
        ...(typeof body.maxCycles === 'number' ? { maxCycles: body.maxCycles } : {}),
        ...(typeof body.maxRevisionsPerItem === 'number'
          ? { maxRevisionsPerItem: body.maxRevisionsPerItem }
          : {}),
        ...(body.wakeMode === 'batch' || body.wakeMode === 'each_worker'
          ? { wakeMode: body.wakeMode }
          : {}),
        ...(typeof body.autoEnable === 'boolean' ? { autoEnable: body.autoEnable } : {})
      });
      return c.json(result);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.get('/api/tasks/:id/worker-diff', (c) => {
    const maxDiffCharsRaw = Number(c.req.query('maxDiffChars') ?? '24000');
    try {
      return c.json(
        runtime.getWorkerDiffReport(c.req.param('id'), {
          ...(Number.isFinite(maxDiffCharsRaw) ? { maxDiffChars: maxDiffCharsRaw } : {})
        })
      );
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 404);
    }
  });

  app.post('/api/tasks/:id/revise', async (c) => {
    let body: { feedback?: unknown; planItemId?: unknown; autoWakeParent?: unknown } = {};
    try {
      body = (await c.req.json()) as typeof body;
    } catch {
      return c.json({ error: 'Invalid JSON body' }, 400);
    }
    const feedback = typeof body.feedback === 'string' ? body.feedback.trim() : '';
    if (!feedback) return c.json({ error: 'Missing required field: feedback' }, 400);
    try {
      const result = runtime.reviseWorkerSubTopic(c.req.param('id'), {
        feedback,
        ...(typeof body.planItemId === 'string' && body.planItemId.trim()
          ? { planItemId: body.planItemId.trim() }
          : {}),
        autoWakeParent: body.autoWakeParent !== false
      });
      return c.json(result, result.revised ? 201 : 409);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.post('/api/tasks/:id/nodes/:nodeId/react', async (c) => {
    let body: unknown = {};
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON body' }, 400);
    }
    const parsed = ToggleTaskNodeReactionInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    const updated = runtime.toggleTaskNodeReaction(
      c.req.param('id'),
      c.req.param('nodeId'),
      parsed.data
    );
    if (!updated) return c.json({ error: 'Task not found' }, 404);
    return c.json(updated);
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

  app.post('/api/runs/:runId/retry-delegation', (c) => {
    try {
      const run = runtime.retryDelegationRun(c.req.param('runId'));
      return c.json(run, 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 404);
    }
  });

  app.post('/api/runs/:runId/skip-delegation', (c) => {
    try {
      const res = runtime.skipDelegationRun(c.req.param('runId'));
      return c.json(res);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 404);
    }
  });

  app.get('/api/tasks/:id/delegation-batches', (c) => {
    return c.json({ batches: runtime.listTaskDelegationBatches(c.req.param('id')) });
  });

  app.post('/api/delegation-batches/:batchId/resume', (c) => {
    try {
      const res = runtime.resumeDelegationBatch(c.req.param('batchId'));
      return c.json(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return c.json({ error: msg }, msg.includes('not found') ? 404 : 400);
    }
  });

  app.post('/api/tasks/:id/delegation-batches/resume', (c) => {
    try {
      const res = runtime.resumeTaskDelegationBatches(c.req.param('id'));
      return c.json(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return c.json({ error: msg }, msg.includes('not found') ? 404 : 400);
    }
  });

  app.post('/api/runs/:runId/follow-up', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { prompt?: unknown };
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    if (!prompt) {
      return c.json({ error: 'Follow-up prompt is required.' }, 400);
    }
    try {
      const run = runtime.continueDelegatedRun(c.req.param('runId'), prompt);
      return c.json(run, 201);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return c.json({ error: msg }, msg.includes('not found') ? 404 : 400);
    }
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

  app.post('/api/tasks/:id/slash', async (c) => {
    const body = await c.req.json();
    const parsed = ExecuteSlashCommandInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    try {
      const result = await runtime.executeSlashCommand(c.req.param('id'), parsed.data);
      return c.json(result);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 404);
    }
  });

  app.get('/api/questions', (c) => {
    const taskId = c.req.query('taskId') || undefined;
    return c.json(runtime.listPendingQuestions(taskId));
  });

  app.post('/api/questions/:id/answer', async (c) => {
    const body = await c.req.json();
    const parsed = ResolveUserQuestionInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    const resolved = runtime.resolveUserQuestion(c.req.param('id'), parsed.data);
    if (!resolved) return c.json({ error: 'Question request not found' }, 404);
    return c.json(resolved);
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

  app.post('/api/tasks/:id/undo', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { nodeId?: unknown };
    const nodeId = typeof body.nodeId === 'string' ? body.nodeId.trim() : '';
    if (!nodeId) {
      return c.json({ error: 'nodeId is required' }, 400);
    }
    try {
      const result = runtime.undoToPromptNode(c.req.param('id'), nodeId);
      return c.json(result);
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

  const serveRawMediaResponse = (
    c: Context,
    fileInfo: { resolvedPath: string; mimeType: string; size: number }
  ) => {
    const rangeHeader = c.req.header('range');
    const baseHeaders: Record<string, string> = {
      'Content-Type': fileInfo.mimeType,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, max-age=15',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy':
        "sandbox; default-src 'none'; img-src 'self' data:; media-src 'self' data:; style-src 'unsafe-inline'"
    };

    if (rangeHeader && /^bytes=\d*-\d*$/i.test(rangeHeader.trim())) {
      const [startStr, endStr] = rangeHeader.trim().slice(6).split('-');
      const total = fileInfo.size;
      let start = startStr ? Number.parseInt(startStr, 10) : 0;
      let end = endStr ? Number.parseInt(endStr, 10) : total - 1;
      if (!startStr && endStr) {
        const suffixLen = Number.parseInt(endStr, 10);
        start = Math.max(0, total - suffixLen);
        end = total - 1;
      }
      if (
        !Number.isFinite(start) ||
        !Number.isFinite(end) ||
        start < 0 ||
        start >= total ||
        end < start
      ) {
        return new Response(null, {
          status: 416,
          headers: { 'Content-Range': `bytes */${total}` }
        });
      }
      end = Math.min(end, total - 1);
      const chunkLen = end - start + 1;
      const fd = fs.openSync(fileInfo.resolvedPath, 'r');
      try {
        const buf = Buffer.alloc(chunkLen);
        fs.readSync(fd, buf, 0, chunkLen, start);
        return new Response(buf, {
          status: 206,
          headers: {
            ...baseHeaders,
            'Content-Range': `bytes ${start}-${end}/${total}`,
            'Content-Length': String(chunkLen)
          }
        });
      } finally {
        fs.closeSync(fd);
      }
    }

    const data = fs.readFileSync(fileInfo.resolvedPath);
    return new Response(data, {
      status: 200,
      headers: {
        ...baseHeaders,
        'Content-Length': String(fileInfo.size)
      }
    });
  };

  app.get('/api/tasks/:id/raw-file', (c) => {
    const filePath = c.req.query('path');
    if (!filePath) return c.json({ error: 'Missing path query parameter' }, 400);
    const info = runtime.resolveRawMediaFile(filePath, c.req.param('id'));
    if (!info) return c.json({ error: 'File not found or path not allowed' }, 404);
    return serveRawMediaResponse(c, info);
  });

  app.get('/api/media/file', (c) => {
    const filePath = c.req.query('path');
    if (!filePath) return c.json({ error: 'Missing path query parameter' }, 400);
    const info = runtime.resolveRawMediaFile(filePath);
    if (!info) return c.json({ error: 'Media file not found or path not allowed' }, 404);
    return serveRawMediaResponse(c, info);
  });

  app.get('/api/tasks/:id/artifact-content', (c) => {
    const filePath = c.req.query('path');
    if (!filePath) return c.json({ error: 'Missing path query parameter' }, 400);
    const content = runtime.readArtifactFile(c.req.param('id'), filePath);
    if (content === null) return c.json({ error: 'Artifact file not found' }, 404);
    return c.json({ path: filePath, content });
  });

  app.get('/api/tasks/:id/db-inspect', async (c) => {
    const filePath = c.req.query('path');
    if (!filePath) return c.json({ error: 'Missing path query parameter' }, 400);
    const table = c.req.query('table') || undefined;
    const rawLimit = Number.parseInt(c.req.query('limit') ?? '100', 10);
    const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(500, rawLimit)) : 100;
    try {
      const result = await runtime.inspectTaskDatabase(c.req.param('id'), filePath, table, limit);
      if (!result) return c.json({ error: 'Database file not found or path not allowed' }, 404);
      return c.json(result);
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : 'Failed to inspect database' },
        500
      );
    }
  });

  app.get('/api/tasks/:id/diff', async (c) => {
    const diff = await runtime.getDiffAsync(c.req.param('id'));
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

  app.post('/api/tasks/:id/fs/mkdir', async (c) => {
    const body = (await c.req.json()) as { path?: string };
    if (!body.path?.trim()) return c.json({ error: 'Missing path' }, 400);
    const ok = runtime.createWorkspaceDirectory(c.req.param('id'), body.path);
    if (!ok) return c.json({ error: 'Unable to create directory' }, 403);
    return c.json({ ok: true, path: body.path });
  });

  app.post('/api/tasks/:id/fs/rename', async (c) => {
    const body = (await c.req.json()) as { from?: string; to?: string };
    if (!body.from?.trim() || !body.to?.trim()) return c.json({ error: 'Missing from or to' }, 400);
    const ok = runtime.renameWorkspacePath(c.req.param('id'), body.from, body.to);
    if (!ok) return c.json({ error: 'Unable to rename path' }, 403);
    return c.json({ ok: true, from: body.from, to: body.to });
  });

  app.post('/api/tasks/:id/fs/delete', async (c) => {
    const body = (await c.req.json()) as { path?: string };
    if (!body.path?.trim()) return c.json({ error: 'Missing path' }, 400);
    const ok = runtime.deleteWorkspacePath(c.req.param('id'), body.path);
    if (!ok) return c.json({ error: 'Unable to delete path' }, 403);
    return c.json({ ok: true, path: body.path });
  });

  app.get('/api/git/branches', (c) => {
    const repoPath = c.req.query('repoPath')?.trim() ?? '';
    if (!repoPath) return c.json({ isGitRepo: false, currentBranch: '', branches: [] });
    return c.json(runtime.listRepoBranches(repoPath));
  });

  app.get('/api/tasks/:id/git/overview', (c) => {
    const branch = c.req.query('branch')?.trim() || undefined;
    const overview = runtime.getGitOverview(c.req.param('id'), branch);
    if (!overview) return c.json({ error: 'Task not found' }, 404);
    return c.json(overview);
  });

  app.get('/api/tasks/:id/git/branch-diff', (c) => {
    const branch = c.req.query('branch')?.trim() ?? '';
    if (!branch) return c.json({ error: 'Missing branch query parameter' }, 400);
    const detail = runtime.getGitBranchDiff(c.req.param('id'), branch);
    if (!detail) return c.json({ error: 'Branch not found' }, 404);
    return c.json(detail);
  });

  app.get('/api/tasks/:id/git/commit/:sha', (c) => {
    const detail = runtime.getGitCommitDiff(c.req.param('id'), c.req.param('sha'));
    if (!detail) return c.json({ error: 'Commit not found' }, 404);
    return c.json(detail);
  });

  app.get('/api/tasks/:id/git/file-history', (c) => {
    const filePath = c.req.query('path')?.trim() ?? '';
    const limit = Number(c.req.query('limit') ?? 40);
    if (!filePath) return c.json({ error: 'Missing path query parameter' }, 400);
    const history = runtime.getGitFileHistory(c.req.param('id'), filePath, limit);
    if (!history) return c.json({ error: 'Invalid path or task not found' }, 400);
    return c.json(history);
  });

  app.get('/api/tasks/:id/git/commit/:sha/file', (c) => {
    const filePath = c.req.query('path')?.trim() ?? '';
    if (!filePath) return c.json({ error: 'Missing path query parameter' }, 400);
    const detail = runtime.getGitCommitFileDiff(c.req.param('id'), c.req.param('sha'), filePath);
    if (!detail) return c.json({ error: 'Commit file diff not found' }, 404);
    return c.json(detail);
  });

  app.post('/api/tasks/:id/git/gitignore', async (c) => {
    const body = (await c.req.json()) as { pattern?: string };
    if (!body.pattern?.trim()) return c.json({ error: 'Missing pattern' }, 400);
    try {
      const res = runtime.addToGitignore(c.req.param('id'), body.pattern);
      return c.json(res);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.post('/api/tasks/:id/git/hunk', async (c) => {
    const body = (await c.req.json()) as {
      patch?: string;
      action?: 'stage' | 'unstage' | 'discard';
    };
    if (!body.patch || !body.action) {
      return c.json({ error: 'Missing patch or action' }, 400);
    }
    if (body.action !== 'stage' && body.action !== 'unstage' && body.action !== 'discard') {
      return c.json({ error: 'Invalid hunk action' }, 400);
    }
    try {
      const res = runtime.applyTaskGitHunk(c.req.param('id'), body.patch, body.action);
      return c.json(res);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.post('/api/tasks/:id/git/action', async (c) => {
    const body = (await c.req.json()) as {
      action?: Parameters<PhasorRuntime['runGitAction']>[1];
      branchName?: string;
      extra?: string;
    };
    if (!body.action) return c.json({ error: 'Missing action' }, 400);
    try {
      const res = runtime.runGitAction(c.req.param('id'), body.action, body.branchName, body.extra);
      return c.json(res);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.post('/api/tasks/:id/pr/draft', async (c) => {
    const task = runtime.getTask(c.req.param('id'));
    if (!task) return c.json({ error: 'Task not found' }, 404);
    try {
      const draft = await generatePrDraft(runtime, task);
      return c.json(draft);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.post('/api/tasks/:id/pr/create', async (c) => {
    const task = runtime.getTask(c.req.param('id'));
    if (!task) return c.json({ error: 'Task not found' }, 404);
    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON body' }, 400);
    }
    const parsed = CreatePrInputSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    try {
      const created = await createTaskPr(task, parsed.data);
      return c.json(created, 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.get('/api/tasks/:id/pr/status', async (c) => {
    const task = runtime.getTask(c.req.param('id'));
    if (!task) return c.json({ error: 'Task not found' }, 404);
    try {
      const status = await getTaskPrStatus(task);
      return c.json(status);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.post('/api/tasks/:id/pr/fix-ci', async (c) => {
    const task = runtime.getTask(c.req.param('id'));
    if (!task) return c.json({ error: 'Task not found' }, 404);
    let rawBody: unknown = {};
    try {
      rawBody = await c.req.json();
    } catch {
      rawBody = {};
    }
    const parsed = FixPrCiInputSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    try {
      const result = await triggerPrCiAutoFix(runtime, task, parsed.data);
      return c.json(result);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.get('/api/worktrees', (c) => {
    return c.json(runtime.listWorktrees());
  });

  app.post('/api/tasks/:id/worktree/cleanup', (c) => {
    const id = c.req.param('id');
    terminals.closeTask(id);
    const updated = runtime.cleanupTaskWorktree(id);
    if (!updated) return c.json({ error: 'Task not found' }, 404);
    return c.json(updated);
  });

  app.post('/api/tasks/:id/git/merge-to-target', async (c) => {
    let body: unknown = {};
    try {
      body = await c.req.json();
    } catch {
      body = {};
    }
    const parsed = MergeWorktreeInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    try {
      const result = runtime.mergeWorktreeToBranch(c.req.param('id'), parsed.data);
      return c.json(result);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.post('/api/tasks/:id/git/commit', async (c) => {
    const body = await c.req.json();
    const parsed = GitCommitInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    try {
      const res = await runtime.commitTaskChangesAsync(c.req.param('id'), parsed.data.message);
      return c.json({ ok: true, ...res });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });
}
