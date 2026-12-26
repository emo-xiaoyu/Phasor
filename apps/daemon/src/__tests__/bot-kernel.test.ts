import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PhasorStore } from '@phasor/core';
import type { ApprovalRequest, BotTrigger, Task, WsEvent } from '@phasor/protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BotRuntimeHost } from '../bot.js';
import { BotFleetService, mapAutonomyToExecutionMode, parseMentionedBots } from '../bot-fleet.js';
import { classifyBotError } from '../services/bot-error-classifier.js';
import { BotInboxService } from '../services/bot-inbox-service.js';
import { BotJobQueue } from '../services/bot-job-queue.js';

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-bot-kernel-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('Phase 0 Bot Runtime Kernel', () => {
  it('migrates legacy botWorkItems into botJobs on store load', () => {
    const dir = createTempDir();
    const now = new Date().toISOString();
    fs.writeFileSync(
      path.join(dir, 'state.json'),
      JSON.stringify({
        schemaVersion: 2,
        botWorkItems: [
          {
            id: 'wi-legacy-1',
            scopeKind: 'bot',
            scopeId: 'bot-a',
            botId: 'bot-a',
            title: 'Legacy Patrol Finding',
            detail: 'Found 1 failed task',
            status: 'needs_user',
            linkedTaskId: 'task-1',
            linkedApprovalId: null,
            createdAt: now,
            updatedAt: now
          }
        ]
      }),
      'utf8'
    );

    const store = new PhasorStore(dir);
    const jobs = store.listBotJobs('bot-a');
    expect(jobs).toHaveLength(1);
    expect(jobs[0].id).toBe('wi-legacy-1');
    expect(jobs[0].status).toBe('waiting_user');
    expect(jobs[0].linkedTaskId).toBe('task-1');
  });

  it('deduplicates jobs by botId + idempotencyKey and records full BotRun + BotCheckpoint lifecycle', async () => {
    const dir = createTempDir();
    const store = new PhasorStore(dir);
    const events: WsEvent[] = [];
    const inbox = new BotInboxService(
      store,
      { listApprovals: () => [], resolveApproval: () => undefined },
      (evt) => events.push(evt)
    );
    const queue = new BotJobQueue(store, dir, inbox, (evt) => events.push(evt));

    const executor = vi.fn(async (ctx) => {
      ctx.saveCheckpoint({ step: 1 }, { cursor: 'step-1', summary: 'Checked status' });
      return { summary: 'Done cleanly', status: 'succeeded' as const, data: { ok: true } };
    });

    const first = await queue.runImmediate(
      {
        botId: 'bot-alpha',
        title: 'CI Check',
        description: 'Inspect CI failure',
        source: 'webhook',
        idempotencyKey: 'ci-run-42'
      },
      executor
    );

    expect(first.deduplicated).toBe(false);
    expect(first.job.status).toBe('succeeded');
    expect(first.run?.status).toBe('succeeded');
    expect(first.run?.startedAt).toBeTruthy();
    expect(first.run?.finishedAt).toBeTruthy();

    // Second submission with same idempotencyKey is deduplicated
    const second = await queue.runImmediate(
      {
        botId: 'bot-alpha',
        title: 'CI Check Duplicate',
        description: 'Duplicate event',
        source: 'webhook',
        idempotencyKey: 'ci-run-42'
      },
      executor
    );

    expect(second.deduplicated).toBe(true);
    expect(second.job.id).toBe(first.job.id);
    expect(executor).toHaveBeenCalledTimes(1);

    const latestCheckpoint = queue.getLatestCheckpoint('bot-alpha', first.job.id);
    expect(latestCheckpoint?.cursor).toBe('done');

    const persistedRuns = queue.listRuns({ botId: 'bot-alpha', jobId: first.job.id });
    expect(persistedRuns).toHaveLength(1);
    expect(persistedRuns[0].status).toBe('succeeded');
  });

  it('recovers interrupted running jobs as recoverable_failed + creates retry inbox item on restart', () => {
    const dir = createTempDir();
    const store1 = new PhasorStore(dir);
    const inbox1 = new BotInboxService(
      store1,
      { listApprovals: () => [], resolveApproval: () => undefined },
      () => {}
    );
    const queue1 = new BotJobQueue(store1, dir, inbox1, () => {});

    const now = new Date().toISOString();
    store1.upsertBotJob({
      id: 'job-crash-1',
      botId: 'bot-ops',
      title: 'Nightly Release Check',
      description: 'Checking release health',
      source: 'automation',
      sourceRef: null,
      idempotencyKey: null,
      status: 'running',
      priority: 'normal',
      policy: {
        workMode: 'look_around',
        maxRetries: 2,
        maxTokenBudget: null,
        requireApprovalForWrites: true
      },
      triggerId: null,
      linkedTaskId: null,
      linkedApprovalId: null,
      lastRunId: 'run-crash-1',
      lastErrorCategory: null,
      lastError: null,
      retryCount: 0,
      payload: {},
      createdAt: now,
      updatedAt: now
    });
    queue1.runs.record({
      id: 'run-crash-1',
      jobId: 'job-crash-1',
      botId: 'bot-ops',
      triggerId: null,
      workMode: 'look_around',
      status: 'running',
      attempt: 1,
      startedAt: now,
      finishedAt: null,
      errorCategory: null,
      error: null,
      summary: '',
      createdAt: now
    });

    // Simulate Daemon restart with fresh store & queue instances pointing to same dataDir
    const store2 = new PhasorStore(dir);
    const inbox2 = new BotInboxService(
      store2,
      { listApprovals: () => [], resolveApproval: () => undefined },
      () => {}
    );
    const queue2 = new BotJobQueue(store2, dir, inbox2, () => {});

    const summary = queue2.recoverOnStartup();
    expect(summary.recoveredRuns).toBe(1);
    expect(summary.recoverableJobs).toBe(1);

    const recoveredJob = queue2.getJob('job-crash-1');
    expect(recoveredJob?.status).toBe('recoverable_failed');
    expect(recoveredJob?.lastErrorCategory).toBe('process_lost');

    const recoveredRun = queue2.runs.get('run-crash-1', 'bot-ops');
    expect(recoveredRun?.status).toBe('recoverable_failed');
    expect(recoveredRun?.finishedAt).toBeTruthy();

    const retryItems = inbox2.list({ botId: 'bot-ops', status: 'pending' });
    expect(retryItems).toHaveLength(1);
    expect(retryItems[0].kind).toBe('retry');
    expect(retryItems[0].relatedJobId).toBe('job-crash-1');
  });

  it('isolates per-bot queues so multiple bots execute independently without cross-contamination', async () => {
    const dir = createTempDir();
    const store = new PhasorStore(dir);
    const inbox = new BotInboxService(
      store,
      { listApprovals: () => [], resolveApproval: () => undefined },
      () => {}
    );
    const queue = new BotJobQueue(store, dir, inbox, () => {});

    const order: string[] = [];
    const p1 = queue.runImmediate(
      { botId: 'bot-1', title: 'Slow job on bot-1', description: '', source: 'manual' },
      async () => {
        order.push('bot-1:start');
        await new Promise((r) => setTimeout(r, 40));
        order.push('bot-1:end');
        return { summary: 'bot-1 done' };
      }
    );
    const p2 = queue.runImmediate(
      { botId: 'bot-2', title: 'Fast job on bot-2', description: '', source: 'manual' },
      async () => {
        order.push('bot-2:start');
        order.push('bot-2:end');
        return { summary: 'bot-2 done' };
      }
    );

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1.job.botId).toBe('bot-1');
    expect(r2.job.botId).toBe('bot-2');
    // bot-2 should finish before slow bot-1 finishes, proving independent per-bot queues
    expect(order.indexOf('bot-2:end')).toBeLessThan(order.indexOf('bot-1:end'));
  });

  it('enforces trigger cooldown, daily run limit, and consecutive-failure circuit breaker', () => {
    const dir = createTempDir();
    const store = new PhasorStore(dir);
    const inbox = new BotInboxService(
      store,
      { listApprovals: () => [], resolveApproval: () => undefined },
      () => {}
    );
    const queue = new BotJobQueue(store, dir, inbox, () => {});

    const t0 = Date.parse('2026-12-14T10:00:00.000Z');
    const trigger: BotTrigger = {
      id: 'trig-patrol',
      botId: 'bot-ops',
      kind: 'patrol',
      name: 'CI Patrol',
      workMode: 'look_around',
      config: {},
      enabled: true,
      cooldownSec: 60,
      maxRunsPerDay: 5,
      runsToday: 0,
      runsTodayDate: null,
      consecutiveFailures: 0,
      maxConsecutiveFailures: 2,
      pausedReason: null,
      lastTriggeredAt: null,
      nextRunAt: null,
      createdAt: new Date(t0).toISOString(),
      updatedAt: new Date(t0).toISOString()
    };
    queue.upsertTrigger(trigger);

    expect(queue.evaluateTriggerGuard('trig-patrol', t0).allowed).toBe(true);

    // Record failure #1
    queue.recordTriggerOutcome('trig-patrol', false, 'timeout', t0);
    // Within 60s cooldown -> blocked
    expect(queue.evaluateTriggerGuard('trig-patrol', t0 + 10_000).allowed).toBe(false);
    // After cooldown -> allowed
    expect(queue.evaluateTriggerGuard('trig-patrol', t0 + 70_000).allowed).toBe(true);

    // Record failure #2 -> trips circuit breaker (maxConsecutiveFailures = 2)
    const tripped = queue.recordTriggerOutcome('trig-patrol', false, 'timeout again', t0 + 70_000);
    expect(tripped?.enabled).toBe(false);
    expect(tripped?.pausedReason).toContain('自动熔断');
    expect(queue.evaluateTriggerGuard('trig-patrol', t0 + 200_000).allowed).toBe(false);

    // Alert emitted to Inbox
    const alerts = inbox.list({ botId: 'bot-ops', status: 'pending' });
    expect(alerts.some((a) => a.title.includes('自动熔断'))).toBe(true);
  });

  it('aggregates live task approvals in BotInboxService and forwards resolution', async () => {
    const dir = createTempDir();
    const store = new PhasorStore(dir);
    const now = new Date().toISOString();
    let approval: ApprovalRequest = {
      id: 'appr-1',
      taskId: 'task-9',
      runId: 'run-9',
      agentId: 'codex',
      toolName: 'bash',
      title: 'Run npm test',
      description: 'Execute test suite',
      options: [
        { optionId: 'allow_once', label: 'Allow once', kind: 'allow_once' },
        { optionId: 'reject_once', label: 'Reject once', kind: 'reject_once' }
      ],
      status: 'pending',
      selectedOptionId: null,
      createdAt: now,
      resolvedAt: null
    };
    const resolveApproval = vi.fn((_id: string, input: { decision: string }) => {
      approval = {
        ...approval,
        status: input.decision.startsWith('reject') ? 'rejected' : 'approved'
      };
      return approval;
    });

    const inbox = new BotInboxService(
      store,
      {
        listApprovals: () => (approval.status === 'pending' ? [approval] : []),
        resolveApproval
      },
      () => {}
    );

    const pending = inbox.list({ status: 'pending' });
    expect(pending).toHaveLength(1);
    expect(pending[0].id).toBe('inbox-approval-appr-1');

    const resolved = await inbox.resolve('inbox-approval-appr-1', { decision: 'allow_once' });
    expect(resolved?.status).toBe('resolved');
    expect(resolveApproval).toHaveBeenCalledWith('appr-1', { decision: 'allow_once' });
  });

  it('classifies common engine errors into unified BotErrorCategory', () => {
    expect(classifyBotError(new Error('HTTP 429 Too Many Requests')).category).toBe('rate_limited');
    expect(classifyBotError(new Error('401 Unauthorized: token expired')).category).toBe(
      'auth_expired'
    );
    expect(classifyBotError(new Error('model_not_found: foo')).category).toBe('model_unavailable');
    expect(classifyBotError(new Error('maximum context length exceeded')).category).toBe(
      'context_overflow'
    );
    expect(classifyBotError(new Error('Permission denied in look_around mode')).category).toBe(
      'permission_denied'
    );
    expect(classifyBotError(new Error('ETIMEDOUT waiting for response')).category).toBe('timeout');
    expect(classifyBotError(new Error('Daemon restarted: process_lost')).category).toBe(
      'process_lost'
    );
  });

  it('Memory Upkeep generates a Diff proposal in Inbox and only writes to disk after user approval', async () => {
    const dir = createTempDir();
    const store = new PhasorStore(dir);
    const mockHost = {
      listTasks: () => [],
      getTask: () => undefined,
      createTask: vi.fn(),
      listRuns: () => [],
      startRun: vi.fn(),
      handoverTask: vi.fn(),
      listApprovals: () => [],
      resolveApproval: () => null,
      listQuotaProfiles: () => [],
      getDiff: () => ({ files: [], rawDiff: '' }),
      getDefaultRepoPath: () => dir,
      resolveProviderConfig: () => undefined
    } as unknown as BotRuntimeHost;

    const inbox = new BotInboxService(store, mockHost, () => {});
    const queue = new BotJobQueue(store, dir, inbox, () => {});
    const fleet = new BotFleetService(
      mockHost,
      store,
      dir,
      () => {},
      () => {},
      (text) => ({ cleanText: text, actions: [] }),
      queue,
      inbox
    );

    const bot = fleet.listProfiles()[0];
    const memoryRule = bot.automations.find((a) => a.kind === 'memory_tidy')!;
    const now = new Date().toISOString();
    store.upsertBotMessage({
      id: 'msg-pref-1',
      channelKind: 'direct',
      channelId: bot.id,
      role: 'user',
      senderKind: 'user',
      senderBotId: null,
      senderName: 'User',
      mentionedBotIds: [],
      hopDepth: 0,
      source: 'desktop',
      content: '记住：以后所有代码修复必须先建隔离 Worktree 并跑单测',
      streaming: false,
      status: 'done',
      engineId: null,
      modelId: null,
      durationMs: null,
      errorSummary: null,
      errorDetail: null,
      errorCategory: null,
      thinking: '',
      trace: [],
      replyToMessageId: null,
      actions: [],
      relatedTaskIds: [],
      createdAt: now
    });

    const journalPath = path.join(bot.workspaceDir, `memory/journal-${now.slice(0, 7)}.md`);
    expect(fs.existsSync(journalPath)).toBe(false);

    const res = await fleet.runBotAutomation(bot.id, memoryRule.id);
    expect(res.ok).toBe(true);
    // File must NOT be mutated before user approves the diff proposal
    expect(fs.existsSync(journalPath)).toBe(false);

    const pending = inbox.list({ botId: bot.id, status: 'pending' });
    expect(pending).toHaveLength(1);
    expect(pending[0].metadata?.proposalKind).toBe('memory_upkeep');
    expect(pending[0].detail).toContain('+++ b/memory/journal-');

    // User approves -> memory file is written cleanly
    const resolved = await inbox.resolve(pending[0].id, { decision: 'apply_memory' });
    expect(resolved?.status).toBe('resolved');
    expect(fs.existsSync(journalPath)).toBe(true);
    expect(fs.readFileSync(journalPath, 'utf8')).toContain('隔离 Worktree');

    fleet.dispose();
    queue.dispose();
  });

  it('Look Around patrol diagnoses failed task and spawns an isolated Worktree worker upon user approval', async () => {
    const dir = createTempDir();
    const store = new PhasorStore(dir);
    const now = new Date().toISOString();
    const failedTask: Task = {
      id: 'task-failed-1',
      kind: 'task',
      parentTaskId: null,
      subTopicKind: null,
      forkFromNodeId: null,
      title: 'Fix login race condition',
      description: 'Investigate flaky auth test',
      repoPath: dir,
      useWorktree: true,
      worktreePath: dir,
      worktreeMode: 'isolated',
      branchName: 'main',
      status: 'failed',
      activeAgentId: 'codex',
      activeProfileId: null,
      activeModel: null,
      executionMode: 'full-auto',
      reasoningEffort: 'medium',
      priority: 'normal',
      tags: [],
      checklist: [],
      sessionIds: {},
      previewUrl: null,
      pinned: false,
      archived: false,
      createdAt: now,
      updatedAt: now
    };
    const createdTasks: Task[] = [];
    const startedRuns: Array<{ taskId: string; prompt: string }> = [];

    const mockHost = {
      listTasks: () => [failedTask, ...createdTasks],
      getTask: (id: string) => [failedTask, ...createdTasks].find((t) => t.id === id),
      createTask: vi.fn((input) => {
        const created: Task = {
          ...failedTask,
          id: 'task-worker-99',
          title: input.title,
          description: input.description,
          status: 'todo',
          tags: input.tags ?? []
        };
        createdTasks.push(created);
        return created;
      }),
      listRuns: (taskId?: string) =>
        taskId === 'task-failed-1'
          ? [
              {
                id: 'run-err-1',
                taskId: 'task-failed-1',
                agentId: 'codex',
                profileId: null,
                model: null,
                sessionId: null,
                executionMode: 'full-auto',
                reasoningEffort: 'medium',
                prompt: 'Fix auth test',
                status: 'failed',
                startedAt: now,
                finishedAt: now,
                errorMessage: 'AssertionError: expected token refresh lock'
              }
            ]
          : [],
      startRun: vi.fn((taskId: string, input: { prompt: string }) => {
        startedRuns.push({ taskId, prompt: input.prompt });
        return { id: 'run-worker-99', taskId, agentId: 'codex' };
      }),
      handoverTask: vi.fn(),
      listApprovals: () => [],
      resolveApproval: () => null,
      listQuotaProfiles: () => [],
      getDiff: () => ({ files: [], rawDiff: '' }),
      getDefaultRepoPath: () => dir,
      resolveProviderConfig: () => undefined
    } as unknown as BotRuntimeHost;

    const inbox = new BotInboxService(store, mockHost, () => {});
    const queue = new BotJobQueue(store, dir, inbox, () => {});
    const fleet = new BotFleetService(
      mockHost,
      store,
      dir,
      () => {},
      () => {},
      (text) => ({ cleanText: text, actions: [] }),
      queue,
      inbox
    );

    const bot = fleet.listProfiles()[0];
    const patrolRule = bot.automations.find((a) => a.kind === 'patrol')!;

    await fleet.runBotAutomation(bot.id, patrolRule.id);

    const pending = inbox.list({ botId: bot.id, status: 'pending' });
    expect(pending).toHaveLength(1);
    expect(pending[0].detail).toContain('AssertionError: expected token refresh lock');
    expect(pending[0].options.some((o) => o.action === 'spawn_worker')).toBe(true);

    // User approves creating an isolated Worktree worker
    const resolved = await inbox.resolve(pending[0].id, { decision: 'spawn_worker' });
    expect(resolved?.status).toBe('resolved');
    expect(resolved?.relatedTaskId).toBe('task-worker-99');
    expect(mockHost.createTask).toHaveBeenCalledWith(
      expect.objectContaining({
        useWorktree: true,
        repoPath: dir
      })
    );
    expect(startedRuns).toHaveLength(1);
    expect(startedRuns[0].taskId).toBe('task-worker-99');

    fleet.dispose();
    queue.dispose();
  });

  it('parses Chinese inline mentions, multi-word names, @everyone, and ignores email addresses', () => {
    const candidates = [
      { id: 'default-bot', handle: 'phasor-bot', name: 'Phasor Bot' },
      { id: 'bot-ergou', handle: 'ergou', name: '二狗' },
      { id: 'bot-ergou-2', handle: 'ergou-2', name: '二狗助手' }
    ];

    // Chinese mention with no spaces before or after
    const r1 = parseMentionedBots('请@二狗帮我检查这个接口', candidates);
    expect(r1).toEqual({ mentionedIds: ['bot-ergou'], everyone: false });

    // Longest-token-first prevents @二狗 from matching inside @二狗助手
    const r2 = parseMentionedBots('让@二狗助手和@Phasor Bot一起评审', candidates);
    expect(r2).toEqual({ mentionedIds: ['bot-ergou-2', 'default-bot'], everyone: false });

    // Email addresses must NOT trigger false mentions
    const r3 = parseMentionedBots('联系 dev@ergou.com 获取权限', candidates);
    expect(r3).toEqual({ mentionedIds: [], everyone: false });

    // @所有人 triggers everyone broadcast
    const r4 = parseMentionedBots('请@所有人看下这个方案', candidates);
    expect(r4.everyone).toBe(true);
    expect(r4.mentionedIds).toHaveLength(3);
  });

  it('maps Bot autonomyLevel to real Adapter executionMode instead of read-only plan', () => {
    expect(mapAutonomyToExecutionMode('suggest')).toBe('plan');
    expect(mapAutonomyToExecutionMode('assist')).toBe('accept-edits');
    expect(mapAutonomyToExecutionMode('autopilot')).toBe('full-auto');
  });

  it('supports upgraded BotGroup policies (parallel_broadcast, ordered_pipeline, boundProjectPath, resetChannelSessions)', async () => {
    const dir = createTempDir();
    const store = new PhasorStore(dir);
    const events: WsEvent[] = [];
    const mockHost = {
      log: () => {},
      detectAgents: async () => [],
      listTasks: () => [],
      getTask: () => undefined,
      createTask: vi.fn(),
      listRuns: () => [],
      startRun: vi.fn(),
      handoverTask: vi.fn(),
      listApprovals: () => [],
      resolveApproval: () => null,
      listQuotaProfiles: () => [],
      getDiff: () => null
    } as unknown as BotRuntimeHost;

    const inbox = new BotInboxService(store, mockHost, (e) => events.push(e));
    const queue = new BotJobQueue(store, dir, inbox, (e) => events.push(e));
    const fleet = new BotFleetService(
      mockHost,
      store,
      dir,
      (e) => events.push(e),
      () => {},
      (text) => ({ cleanText: text, actions: [] }),
      queue,
      inbox
    );

    const botA = fleet.listProfiles()[0];
    const botB = fleet.createProfile({
      name: '二狗',
      handle: 'ergou',
      agentId: 'simulator',
      runBootstrap: false
    });

    const group = fleet.createGroup({
      name: '架构冲刺群',
      description: '多 Bot 并行评审与协同',
      memberBotIds: [botA.id, botB.id],
      defaultReplyBotId: botA.id,
      turnPolicy: 'parallel_broadcast',
      boundProjectPath: dir,
      systemPrompt: '结论先行并指出风险',
      autoSynthesize: true
    });

    expect(group.turnPolicy).toBe('parallel_broadcast');
    expect(group.boundProjectPath).toBe(dir);
    expect(group.systemPrompt).toBe('结论先行并指出风险');
    expect(group.autoSynthesize).toBe(true);

    // Parallel broadcast invokes both members + autoSynthesize lead summary (3 replies total)
    const replies = await fleet.sendGroupMessage(group.id, '请评估微服务拆分风险');
    expect(replies).toHaveLength(3);
    expect(replies.every((m) => m.status === 'done')).toBe(true);
    expect(replies.every((m) => typeof m.durationMs === 'number' && m.durationMs >= 1)).toBe(true);

    // Resetting channel sessions clears readCursors and stored CLI sessionIds
    const freshBotA = store.getBotProfile(botA.id)!;
    store.upsertBotProfile({
      ...freshBotA,
      sessionIds: { [`group:${group.id}`]: 'sess-old-1' }
    });
    fleet.resetChannelSessions('group', group.id);
    expect(store.getBotProfile(botA.id)?.sessionIds[`group:${group.id}`]).toBeUndefined();
    expect(store.getBotGroup(group.id)?.readCursors).toEqual({});

    fleet.dispose();
    queue.dispose();
  });

  it('deduplicates legacy migrated patrol waiting_user jobs on store load and repeated inbox alerts', () => {
    const dir = createTempDir();
    const now = new Date().toISOString();
    fs.writeFileSync(
      path.join(dir, 'state.json'),
      JSON.stringify({
        schemaVersion: 2,
        botJobs: Array.from({ length: 5 }, (_, idx) => ({
          id: `wi-patrol-dup-${idx}`,
          botId: 'bot-a',
          title: '巡视发现 4 项需关注',
          description: '重复巡视记录',
          source: 'manual',
          sourceRef: null,
          idempotencyKey: null,
          status: 'waiting_user',
          priority: 'normal',
          policy: {
            workMode: 'execute',
            maxRetries: 2,
            maxTokenBudget: null,
            requireApprovalForWrites: true
          },
          triggerId: null,
          linkedTaskId: 'task-1',
          linkedApprovalId: null,
          lastRunId: null,
          lastErrorCategory: null,
          lastError: null,
          retryCount: 0,
          payload: { migratedFromWorkItem: true },
          createdAt: now,
          updatedAt: now
        }))
      }),
      'utf8'
    );

    const store = new PhasorStore(dir);
    expect(store.listBotJobs('bot-a')).toHaveLength(1);

    const inbox = new BotInboxService(
      store,
      { listApprovals: () => [], resolveApproval: () => null },
      () => {}
    );
    const first = inbox.create({
      botId: 'bot-a',
      kind: 'decision',
      title: '巡视诊断：任务失败',
      detail: 'error',
      relatedTaskId: 'task-1'
    });
    const second = inbox.create({
      botId: 'bot-a',
      kind: 'decision',
      title: '巡视诊断：任务失败',
      detail: 'error',
      relatedTaskId: 'task-1'
    });
    expect(second.id).toBe(first.id);
    expect(inbox.list({ botId: 'bot-a', status: 'pending' })).toHaveLength(1);
  });
});
