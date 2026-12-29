import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { detectAgents, getAdapter } from '@phasor/adapters';
import type { PhasorStore } from '@phasor/core';
import type {
  AgentDetection,
  AgentId,
  ApprovalRequest,
  BotActionCard,
  BotActionKind,
  BotChatInput,
  BotGroup,
  BotGroupPresence,
  BotInboundEvent,
  BotInboundEventSource,
  BotInboxItem,
  BotJob,
  BotMemoryCategory,
  BotMemoryItem,
  BotMessage,
  BotMessageSource,
  BotPlaybook,
  BotProfile,
  BotRun,
  BotRuntimeStatus,
  BotSkill,
  BotStateSnapshot,
  BotTrigger,
  BotWorkspaceFile,
  CreateBotGroupInput,
  CreateBotJobInput,
  CreateBotProfileInput,
  CreateTaskInput,
  DiffResponse,
  HandoverInput,
  QuotaProfile,
  ResolveApprovalInput,
  ResolveBotInboxItemInput,
  Run,
  SpawnBotGroupWorktreeInput,
  StartRunInput,
  Task,
  ToggleBotMessageReactionInput,
  UpdateBotGroupInput,
  UpdateBotProfileInput,
  UpsertBotMemoryInput,
  UpsertBotPlaybookInput,
  UpsertBotSkillInput,
  WsEvent
} from '@phasor/protocol';
import { BotFleetService } from './bot-fleet.js';
import { timingSafeTokenEqual } from './routes/middleware.js';
import { BotEventBus, verifyHmacSha256Signature } from './services/bot-event-bus.js';
import { BotInboxService } from './services/bot-inbox-service.js';
import { BotJobQueue } from './services/bot-job-queue.js';
import { FeishuLongConnectionClient } from './services/feishu-ws.js';
import {
  buildFeishuApprovalCard,
  buildTelegramApprovalPayload,
  formatDecisionLabel,
  parseFeishuCardApprovalAction,
  parseTelegramApprovalCallback
} from './services/im-cards.js';

export interface BotRuntimeHost {
  log(level: 'info' | 'warn' | 'error', scope: string, message: string): void;
  detectAgents(forceRefresh?: boolean): Promise<AgentDetection[]>;
  listTasks(): Task[];
  getTask(id: string): Task | undefined;
  createTask(input: CreateTaskInput): Task;
  listRuns(taskId?: string): Run[];
  startRun(taskId: string, input: StartRunInput): Run;
  handoverTask(taskId: string, input: HandoverInput): Run;
  listApprovals(taskId?: string): ApprovalRequest[];
  resolveApproval(id: string, input: ResolveApprovalInput): ApprovalRequest | null;
  getDiff(taskId: string): DiffResponse | null;
  listQuotaProfiles(): QuotaProfile[];
  getWorkbenchMcpConfig?: (ctx: {
    botId: string;
    channelKind: 'direct' | 'group';
    channelId: string;
    groupId?: string;
    workspaceDir?: string;
  }) => {
    mcpServers: Array<{
      name: string;
      command: string;
      args: string[];
      env: Array<{ name: string; value: string }>;
    }>;
    envOverrides: Record<string, string>;
  };
}

interface ParsedActionDirective {
  kind: BotActionKind;
  label?: string;
  description?: string;
  payload?: Record<string, unknown>;
}

const ACTION_TAG_REGEX = /<phasor-actions>([\s\S]*?)<\/phasor-actions>/gi;

export class PhasorBotController {
  private patrolTimer: ReturnType<typeof setInterval> | null = null;
  private telegramController: AbortController | null = null;
  private feishuWsClient: FeishuLongConnectionClient | null = null;
  private activeChatController: AbortController | null = null;
  private telegramUpdateOffset = 0;
  private lastTelegramChatId: string | null = null;
  private lastFeishuChatId: string | null = null;
  private busy = false;
  private lastPatrolAt: string | null = null;
  private readonly botWorkspaceDir: string;

  private readonly seenRunAlerts = new Set<string>();
  private readonly seenApprovalAlerts = new Set<string>();
  private readonly pushedApprovalCards = new Set<string>();
  private readonly autoHealedTasks = new Set<string>();
  private readonly seenFeishuEventIds = new Set<string>();
  readonly fleet: BotFleetService;
  readonly inbox: BotInboxService;
  readonly jobQueue: BotJobQueue;
  readonly eventBus: BotEventBus;

  constructor(
    private readonly host: BotRuntimeHost,
    private readonly store: PhasorStore,
    dataDir: string,
    private readonly broadcast: (evt: WsEvent) => void
  ) {
    this.botWorkspaceDir = path.join(dataDir, 'bot-workspace');
    this.inbox = new BotInboxService(store, host, broadcast);
    this.jobQueue = new BotJobQueue(store, dataDir, this.inbox, broadcast);
    this.eventBus = new BotEventBus(dataDir, this.jobQueue, this.inbox, broadcast);
    this.fleet = new BotFleetService(
      host,
      store,
      dataDir,
      broadcast,
      () => this.emitStatus(),
      (raw) => this.extractActionCards(raw),
      this.jobQueue,
      this.inbox,
      {
        generateBriefing: (source) => this.generateBriefing(source),
        runPatrol: (manual) => this.runPatrol(manual),
        executeAction: (input) => this.executeAction(input)
      }
    );
    this.eventBus.setNotifyCallback(async (evt, job) => {
      if (evt.source === 'github' && job) {
        const text = `${evt.title}\n${evt.summary}${evt.deepLink ? `\nPhasor 深链：${evt.deepLink}` : ''}`;
        void this.pushImOutbound(text).catch(() => {});
      }
    });
    this.jobQueue.recoverOnStartup();
    this.syncLifecycle();
  }

  dispose(): void {
    this.jobQueue.dispose();
    this.fleet.dispose();
    this.stopBackgroundWorkers();
    if (this.activeChatController) {
      this.activeChatController.abort();
      this.activeChatController = null;
    }
  }

  private stopBackgroundWorkers(): void {
    if (this.patrolTimer) {
      clearInterval(this.patrolTimer);
      this.patrolTimer = null;
    }
    if (this.telegramController) {
      this.telegramController.abort();
      this.telegramController = null;
    }
    if (this.feishuWsClient) {
      this.feishuWsClient.stop();
      this.feishuWsClient = null;
    }
  }

  syncLifecycle(): void {
    const botCfg = this.store.getSettings().bot;
    this.stopBackgroundWorkers();

    if (!botCfg.enabled) {
      if (this.activeChatController) {
        this.activeChatController.abort();
        this.activeChatController = null;
      }
      this.busy = false;
      this.emitStatus();
      return;
    }

    const intervalMs = Math.max(15, botCfg.patrolIntervalSec || 60) * 1000;
    this.patrolTimer = setInterval(() => {
      void this.runPatrol(false).catch(() => {});
    }, intervalMs);
    this.patrolTimer.unref?.();

    if (botCfg.im.telegramEnabled && botCfg.im.telegramBotToken.trim()) {
      this.startTelegramPolling();
    }
    if (
      botCfg.im.feishuEnabled &&
      botCfg.im.feishuLongConnectionEnabled &&
      botCfg.im.feishuAppId.trim() &&
      botCfg.im.feishuAppSecret.trim()
    ) {
      this.startFeishuLongConnection(
        botCfg.im.feishuAppId.trim(),
        botCfg.im.feishuAppSecret.trim()
      );
    }

    if (this.store.listBotMessages().length === 0) {
      this.appendMessage({
        role: 'assistant',
        source: 'desktop',
        content: [
          `你好，我是 **${botCfg.name || 'Phasor Bot'}**，你的私人多 Agent 调度官。`,
          '',
          '你可以直接用自然语言告诉我需求，例如：',
          '- **拆解建卡并并行执行**：「帮我在当前仓库拆两个任务：1. 补全接口单测 2. 优化前端列表性能」',
          '- **主动巡检与简报**：「生成今日研发简报」或点击右上角 `简报` / `巡检`',
          '- **记住偏好**：「记住：默认优先使用 TypeScript 严格模式，UI 变更后跑 pnpm typecheck」'
        ].join('\n'),
        actions: [
          {
            id: crypto.randomUUID(),
            kind: 'generate_briefing',
            label: '生成工作区简报',
            description: '汇总当前任务状态、变更文件与 Agent 额度',
            payload: {},
            status: 'pending',
            resultText: null
          }
        ]
      });
    }

    this.emitStatus();
  }

  getStatus(): BotRuntimeStatus {
    const botCfg = this.store.getSettings().bot;
    const messages = this.store.listBotMessages();
    const activeAlertsCount = messages
      .filter((m) => m.role === 'alert')
      .reduce((acc, m) => acc + m.actions.filter((a) => a.status === 'pending').length, 0);

    const busyBotIds = this.fleet.getBusyBotIds();
    return {
      enabled: botCfg.enabled,
      busy: this.busy || busyBotIds.length > 0,
      busyBotIds,
      lastPatrolAt: this.lastPatrolAt,
      activeAlertsCount,
      telegramConnected: Boolean(
        botCfg.enabled && botCfg.im.telegramEnabled && botCfg.im.telegramBotToken.trim()
      ),
      feishuReady: Boolean(
        botCfg.enabled &&
          botCfg.im.feishuEnabled &&
          (botCfg.im.feishuWebhookUrl.trim() ||
            (botCfg.im.feishuAppId.trim() && botCfg.im.feishuAppSecret.trim()))
      ),
      feishuWsConnected: Boolean(this.feishuWsClient?.isConnected()),
      memoriesCount: this.store.listBotMemories().length,
      playbooksCount: this.store.listBotPlaybooks().length,
      botsCount: this.fleet.listProfiles().filter((b) => !b.archived).length,
      groupsCount: this.fleet.listGroups().filter((g) => !g.archived).length
    };
  }

  getStateSnapshot(): BotStateSnapshot {
    return {
      status: this.getStatus(),
      profiles: this.fleet.listProfiles(),
      groups: this.fleet.listGroups(),
      groupPresences: this.fleet.listGroupPresences(),
      workItems: this.fleet.listWorkItems(),
      jobs: this.jobQueue.listJobs(),
      runs: this.jobQueue.listRuns({ limit: 100 }),
      inbox: this.inbox.list(),
      triggers: this.jobQueue.listTriggers(),
      messages: this.store.listBotMessages(),
      memories: this.store.listBotMemories(),
      playbooks: this.store.listBotPlaybooks()
    };
  }

  /**
   * Resolves the canonical BotProfile for execution so global settings and multi-bot
   * profiles share one source of truth without cross-bot configuration drift.
   */
  resolveExecutionProfile(botId?: string): BotProfile {
    const profiles = this.fleet.listProfiles();
    if (botId) {
      const exact = profiles.find((p) => p.id === botId);
      if (exact) return exact;
    }
    const defaultProfile = profiles.find((p) => p.id === 'default-bot') ?? profiles[0];
    if (defaultProfile) return defaultProfile;
    throw new Error('No BotProfile available');
  }

  listJobs(botId?: string): BotJob[] {
    return this.jobQueue.listJobs(botId);
  }

  createJob(input: CreateBotJobInput): { job: BotJob; deduplicated: boolean } {
    const profile = this.resolveExecutionProfile(input.botId);
    const { job, deduplicated } = this.jobQueue.enqueue({
      ...input,
      botId: profile.id
    });
    return { job, deduplicated };
  }

  retryJob(jobId: string): Promise<BotJob | undefined> {
    return this.jobQueue.retryJob(jobId);
  }

  cancelJob(jobId: string): boolean {
    return this.jobQueue.cancelJob(jobId);
  }

  listRuns(options?: { botId?: string; jobId?: string; limit?: number }): BotRun[] {
    return this.jobQueue.listRuns(options);
  }

  listInbox(options?: { botId?: string; status?: BotInboxItem['status'] }): BotInboxItem[] {
    return this.inbox.list(options);
  }

  resolveInboxItem(id: string, input: ResolveBotInboxItemInput): Promise<BotInboxItem | undefined> {
    return this.inbox.resolve(id, input);
  }

  dismissInboxItem(id: string): BotInboxItem | undefined {
    return this.inbox.dismiss(id);
  }

  listTriggers(botId?: string): BotTrigger[] {
    return this.jobQueue.listTriggers(botId);
  }

  listEvents(options?: {
    botId?: string;
    source?: BotInboundEventSource;
    limit?: number;
  }): BotInboundEvent[] {
    return this.eventBus.listEvents(options);
  }

  replayEvent(eventId: string) {
    return this.eventBus.replayEvent(eventId);
  }

  private resolveWebhookSecret(source: 'github' | 'generic'): string {
    const webhooks = this.store.getSettings().channels?.webhooks ?? [];
    const matched = webhooks.find(
      (w) =>
        w.enabled &&
        Boolean(w.secret?.trim()) &&
        (source === 'github' ? /github/i.test(w.name || w.url) : true)
    );
    if (matched?.secret?.trim()) return matched.secret.trim();
    if (source === 'github' && process.env.PHASOR_GITHUB_WEBHOOK_SECRET?.trim()) {
      return process.env.PHASOR_GITHUB_WEBHOOK_SECRET.trim();
    }
    return process.env.PHASOR_WEBHOOK_SECRET?.trim() ?? '';
  }

  async handleGitHubWebhook(input: {
    rawBody: string;
    signatureHeader?: string;
    eventType: string;
    deliveryId?: string | null;
    botId?: string;
    secretOverride?: string;
    requireSignature?: boolean;
  }): Promise<
    | {
        ok: true;
        event: BotInboundEvent;
        job: BotJob | null;
        deduplicated: boolean;
        ignored: boolean;
      }
    | { ok: false; status: 400 | 401; error: string }
  > {
    const secret = (input.secretOverride ?? this.resolveWebhookSecret('github')).trim();
    if (input.requireSignature && !secret) {
      return {
        ok: false,
        status: 401,
        error: 'GitHub webhook secret must be configured for external or proxied requests'
      };
    }
    if (
      (input.requireSignature || secret) &&
      !verifyHmacSha256Signature(input.rawBody, input.signatureHeader, secret)
    ) {
      return { ok: false, status: 401, error: 'Invalid GitHub webhook signature' };
    }
    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(input.rawBody || '{}') as Record<string, unknown>;
    } catch {
      return { ok: false, status: 400, error: 'Invalid JSON payload' };
    }
    const profile = this.resolveExecutionProfile(input.botId);
    const res = await this.eventBus.ingestGitHubWebhook({
      eventType: input.eventType || 'unknown',
      deliveryId: input.deliveryId,
      botId: profile.id,
      payload
    });
    return { ok: true, ...res };
  }

  async handleGenericWebhook(input: {
    rawBody: string;
    signatureHeader?: string;
    eventType?: string;
    deliveryId?: string | null;
    botId?: string;
    secretOverride?: string;
    requireSignature?: boolean;
  }): Promise<
    | {
        ok: true;
        event: BotInboundEvent;
        job: BotJob | null;
        deduplicated: boolean;
        ignored: boolean;
      }
    | { ok: false; status: 400 | 401; error: string }
  > {
    const secret = (input.secretOverride ?? this.resolveWebhookSecret('generic')).trim();
    if (input.requireSignature && !secret) {
      return {
        ok: false,
        status: 401,
        error: 'Webhook secret must be configured for external or proxied requests'
      };
    }
    if (
      (input.requireSignature || secret) &&
      !verifyHmacSha256Signature(input.rawBody, input.signatureHeader, secret)
    ) {
      return { ok: false, status: 401, error: 'Invalid webhook signature' };
    }
    let body: Record<string, unknown>;
    try {
      body = JSON.parse(input.rawBody || '{}') as Record<string, unknown>;
    } catch {
      return { ok: false, status: 400, error: 'Invalid JSON payload' };
    }
    const profile = this.resolveExecutionProfile(
      input.botId ?? (typeof body.botId === 'string' ? body.botId : undefined)
    );
    const res = await this.eventBus.ingestGenericWebhook({
      eventType:
        input.eventType || (typeof body.eventType === 'string' ? body.eventType : 'webhook.event'),
      deliveryId:
        input.deliveryId ?? (typeof body.deliveryId === 'string' ? body.deliveryId : null),
      botId: profile.id,
      actor: typeof body.actor === 'string' ? body.actor : 'webhook',
      title: typeof body.title === 'string' ? body.title : undefined,
      summary: typeof body.summary === 'string' ? body.summary : undefined,
      repoPath: typeof body.repoPath === 'string' ? body.repoPath : undefined,
      requestWorkerApproval: Boolean(body.requestWorkerApproval),
      payload: body
    });
    return { ok: true, ...res };
  }

  private extractActionCards(raw: string): { cleanText: string; actions: BotActionCard[] } {
    const directives: ParsedActionDirective[] = [];
    const cleanText = raw
      .replace(ACTION_TAG_REGEX, (_, jsonBody: string) => {
        try {
          const parsed = JSON.parse(jsonBody.trim()) as unknown;
          if (Array.isArray(parsed)) {
            for (const item of parsed) {
              if (item && typeof item === 'object' && 'kind' in item) {
                directives.push(item as ParsedActionDirective);
              }
            }
          }
        } catch {
          // ignore malformed action blocks
        }
        return '';
      })
      .trim();

    const actions: BotActionCard[] = directives.map((d) => ({
      id: crypto.randomUUID(),
      kind: d.kind,
      label: d.label || d.kind,
      description: d.description || '',
      payload: d.payload ?? {},
      status: 'pending',
      resultText: null
    }));

    return { cleanText, actions };
  }

  // --- Multi-Bot & Group Chat Delegation ---
  listProfiles(): BotProfile[] {
    return this.fleet.listProfiles();
  }

  createProfile(input: CreateBotProfileInput): BotProfile {
    return this.fleet.createProfile(input);
  }

  updateProfile(id: string, patch: UpdateBotProfileInput): BotProfile | null {
    const updated = this.fleet.updateProfile(id, patch);
    if (updated && id === 'default-bot') {
      const cur = this.store.getSettings();
      this.store.saveSettings({
        ...cur,
        bot: {
          ...cur.bot,
          name: updated.name,
          agentId: updated.agentId,
          model: updated.model,
          autonomyLevel: updated.autonomyLevel,
          personaStyle: updated.personaStyle,
          customInstruction: updated.customInstruction
        }
      });
    }
    return updated;
  }

  deleteProfile(id: string): boolean {
    return this.fleet.deleteProfile(id);
  }

  retryBootstrap(id: string): Promise<BotProfile | null> {
    return this.fleet.retryBootstrap(id);
  }

  listBotFiles(botId: string): BotWorkspaceFile[] {
    return this.fleet.listFiles(botId);
  }

  readBotFile(botId: string, relPath: string): BotWorkspaceFile {
    return this.fleet.readFile(botId, relPath);
  }

  writeBotFile(botId: string, relPath: string, content: string): BotWorkspaceFile {
    return this.fleet.writeFile(botId, relPath, content);
  }

  listBotSkills(botId: string): BotSkill[] {
    return this.fleet.listSkills(botId);
  }

  upsertBotSkill(botId: string, input: UpsertBotSkillInput): BotSkill {
    return this.fleet.upsertSkill(botId, input);
  }

  toggleBotSkill(botId: string, slug: string, enabled: boolean): BotSkill | null {
    return this.fleet.toggleSkill(botId, slug, enabled);
  }

  deleteBotSkill(botId: string, slug: string): boolean {
    return this.fleet.deleteSkill(botId, slug);
  }

  runBotAutomation(botId: string, automationId: string): Promise<{ ok: boolean; summary: string }> {
    return this.fleet.runBotAutomation(botId, automationId);
  }

  listGroups(): BotGroup[] {
    return this.fleet.listGroups();
  }

  createGroup(input: CreateBotGroupInput): BotGroup {
    return this.fleet.createGroup(input);
  }

  updateGroup(id: string, patch: UpdateBotGroupInput): BotGroup | null {
    return this.fleet.updateGroup(id, patch);
  }

  deleteGroup(id: string): boolean {
    return this.fleet.deleteGroup(id);
  }

  getGroupPresence(groupId: string): BotGroupPresence {
    return this.fleet.getGroupPresence(groupId);
  }

  removeQueuedGroupMessage(groupId: string, queueId: string): boolean {
    return this.fleet.removeQueuedGroupMessage(groupId, queueId);
  }

  continueGroupDiscussion(groupId: string, prompt?: string): Promise<BotMessage[]> {
    return this.fleet.continueGroupDiscussion(groupId, prompt);
  }

  readGroupMemory(groupId: string): { groupId: string; content: string } {
    return this.fleet.readGroupMemory(groupId);
  }

  writeGroupMemory(groupId: string, content: string): { groupId: string; content: string } {
    return this.fleet.writeGroupMemory(groupId, content);
  }

  pinGroupDecision(
    groupId: string,
    input: { content: string; sourceMessageId?: string | null; authorName?: string | null }
  ): BotGroup | null {
    return this.fleet.pinGroupDecision(groupId, input);
  }

  unpinGroupDecision(groupId: string, pinId: string): BotGroup | null {
    return this.fleet.unpinGroupDecision(groupId, pinId);
  }

  toggleMessageReaction(
    messageId: string,
    input: ToggleBotMessageReactionInput
  ): BotMessage | null {
    return this.fleet.toggleMessageReaction(messageId, input);
  }

  spawnGroupWorktreeTask(
    groupId: string,
    input: SpawnBotGroupWorktreeInput
  ): { task: Task; run: Run; message: BotMessage } {
    return this.fleet.spawnGroupWorktreeTask(groupId, input);
  }

  notifySpawnedWorktreeTaskFinished(task: Task, finalRun: Run): void {
    this.fleet.onSpawnedWorktreeTaskFinished(task, finalRun);
  }

  async sendChannelMessage(input: BotChatInput): Promise<BotMessage | BotMessage[]> {
    const source = input.source ?? 'desktop';
    if (input.channelKind === 'group' || input.groupId) {
      const gid = input.groupId || input.channelId;
      if (!gid) throw new Error('Missing groupId');
      return this.fleet.sendGroupMessage(
        gid,
        input.message,
        source,
        input.defaultReplyBotId,
        input.repoPath,
        {
          replyToMessageId: input.replyToMessageId,
          replyQuote: input.replyQuote,
          busyBehavior: input.busyBehavior,
          continueDiscussion: input.continueDiscussion
        }
      );
    }
    const targetBotId =
      input.botId ||
      (input.channelKind === 'direct' ? input.channelId : undefined) ||
      'default-bot';
    if (this.fleet.getProfile(targetBotId)) {
      return this.fleet.sendDirectMessage(targetBotId, input.message, source, input.repoPath);
    }
    return this.handleChatMessage(input.message, source, input.repoPath);
  }

  retryMessage(messageId: string): Promise<BotMessage | BotMessage[] | null> {
    return this.fleet.retryMessage(messageId);
  }

  private emitStatus(): void {
    this.broadcast({ event: 'bot.status', payload: this.getStatus() });
  }

  private appendMessage(input: {
    role: BotMessage['role'];
    source: BotMessageSource;
    content: string;
    streaming?: boolean;
    actions?: BotActionCard[];
    relatedTaskIds?: string[];
    channelKind?: 'direct' | 'group';
    channelId?: string;
    senderBotId?: string | null;
    senderName?: string | null;
  }): BotMessage {
    const defaultName = this.store.getSettings().bot.name || 'Phasor Bot';
    const msg: BotMessage = {
      id: crypto.randomUUID(),
      channelKind: input.channelKind ?? 'direct',
      channelId: input.channelId ?? 'default-bot',
      role: input.role,
      senderKind: input.role === 'user' ? 'user' : input.role === 'assistant' ? 'bot' : 'system',
      senderBotId: input.senderBotId ?? (input.role === 'assistant' ? 'default-bot' : null),
      senderName:
        input.senderName ??
        (input.role === 'user' ? 'You' : input.role === 'assistant' ? defaultName : 'System'),
      mentionedBotIds: [],
      hopDepth: 0,
      source: input.source,
      content: input.content,
      streaming: Boolean(input.streaming),
      status: input.streaming ? 'streaming' : 'done',
      engineId: null,
      modelId: null,
      durationMs: null,
      errorSummary: null,
      errorDetail: null,
      errorCategory: null,
      thinking: '',
      trace: [],
      replyToMessageId: null,
      actions: input.actions ?? [],
      relatedTaskIds: input.relatedTaskIds ?? [],
      createdAt: new Date().toISOString()
    };
    this.store.upsertBotMessage(msg);
    this.broadcast({ event: 'bot.message', payload: msg });
    this.emitStatus();
    return msg;
  }

  private updateMessage(msg: BotMessage): BotMessage {
    this.store.upsertBotMessage(msg);
    this.broadcast({ event: 'bot.message', payload: msg });
    this.emitStatus();
    return msg;
  }

  clearMessages(channelKind?: 'direct' | 'group', channelId?: string): void {
    this.store.clearBotMessages(channelKind, channelId);
    this.fleet.resetChannelSessions(channelKind, channelId);
    this.broadcast({ event: 'bot.cleared', payload: { ok: true, channelKind, channelId } });
    this.emitStatus();
  }

  cancelActiveChat(botId?: string, groupId?: string): boolean {
    if (groupId && this.fleet.cancelGroup(groupId)) return true;
    if (botId && this.fleet.cancelBot(botId)) return true;
    if (!this.activeChatController) return false;
    this.activeChatController.abort();
    return true;
  }

  upsertMemory(input: UpsertBotMemoryInput): BotMemoryItem {
    const item: BotMemoryItem = {
      id: input.id || crypto.randomUUID(),
      category: input.category,
      content: input.content.trim(),
      source: input.source ?? 'manual',
      createdAt: new Date().toISOString()
    };
    this.store.upsertBotMemory(item);
    this.emitStatus();
    return item;
  }

  deleteMemory(id: string): boolean {
    const ok = this.store.deleteBotMemory(id);
    if (ok) this.emitStatus();
    return ok;
  }

  upsertPlaybook(input: UpsertBotPlaybookInput): BotPlaybook {
    const pb: BotPlaybook = {
      id: input.id || crypto.randomUUID(),
      name: input.name.trim(),
      description: input.description.trim(),
      repoPath: input.repoPath.trim(),
      useWorktree: input.useWorktree,
      parallel: input.parallel,
      steps: input.steps.map((s) => ({
        id: s.id || crypto.randomUUID(),
        title: s.title.trim(),
        prompt: s.prompt.trim(),
        preferredAgentId: s.preferredAgentId ?? null
      })),
      updatedAt: new Date().toISOString()
    };
    this.store.upsertBotPlaybook(pb);
    this.emitStatus();
    return pb;
  }

  deletePlaybook(id: string): boolean {
    const ok = this.store.deleteBotPlaybook(id);
    if (ok) this.emitStatus();
    return ok;
  }

  private resolveTargetRepo(requestedRepo?: string): string {
    const trimmed = requestedRepo?.trim();
    if (trimmed && fs.existsSync(trimmed)) return path.resolve(trimmed);

    const repoMemories = this.store.listBotMemories().filter((m) => m.category === 'repo');
    for (const mem of repoMemories) {
      const match = mem.content.match(/([a-zA-Z]:\\[^\s,;]+|\/[^\s,;]+)/);
      if (match?.[1] && fs.existsSync(match[1])) {
        return path.resolve(match[1]);
      }
    }

    const projects = this.store.getSettings().projects;
    for (const proj of projects) {
      if (proj.repoPath && fs.existsSync(proj.repoPath)) {
        return path.resolve(proj.repoPath);
      }
    }

    const latestTask = this.host.listTasks()[0];
    if (latestTask?.repoPath && fs.existsSync(latestTask.repoPath)) {
      return path.resolve(latestTask.repoPath);
    }

    return process.cwd();
  }

  private pickSmartAgent(
    excludeAgentId?: AgentId,
    taskHint = ''
  ): {
    agentId: AgentId;
    profileId: string | null;
    reason: string;
  } {
    const detected = detectAgents();
    const available = detected.filter((a) => a.available);
    const profiles = this.host.listQuotaProfiles();

    const routingMemories = this.store.listBotMemories().filter((m) => m.category === 'routing');
    const hintLower = taskHint.toLowerCase();
    for (const mem of routingMemories) {
      const memLower = mem.content.toLowerCase();
      for (const agent of available) {
        if (agent.id === 'simulator' || agent.id === excludeAgentId) continue;
        if (
          memLower.includes(agent.id) &&
          (hintLower === '' ||
            memLower.split(/\W+/).some((w) => w.length > 2 && hintLower.includes(w)))
        ) {
          const prof = profiles.find((p) => p.agentId === agent.id && p.status !== 'exhausted');
          if (prof || !profiles.some((p) => p.agentId === agent.id)) {
            return {
              agentId: agent.id,
              profileId: prof?.id ?? null,
              reason: `遵循个人分工偏好 (${agent.label})`
            };
          }
        }
      }
    }

    const candidates = available
      .filter((a) => a.id !== 'simulator' && a.id !== excludeAgentId)
      .map((agent) => {
        const agentProfiles = profiles.filter((p) => p.agentId === agent.id);
        const healthyProfile =
          agentProfiles.find((p) => p.isDefault && p.status !== 'exhausted') ??
          agentProfiles.find((p) => p.status !== 'exhausted');
        const usedPercent = agent.liveQuotaPercent ?? healthyProfile?.quotaUsedPercent ?? 0;
        const exhausted = healthyProfile
          ? healthyProfile.status === 'exhausted'
          : agentProfiles.length > 0;
        return { agent, healthyProfile, usedPercent, exhausted };
      })
      .filter((c) => !c.exhausted)
      .sort((a, b) => a.usedPercent - b.usedPercent);

    if (candidates.length > 0) {
      const top = candidates[0];
      return {
        agentId: top.agent.id,
        profileId: top.healthyProfile?.id ?? null,
        reason: `当前额度余量充足 (${Math.max(0, 100 - Math.round(top.usedPercent))}% 可用)`
      };
    }

    const simProfile = profiles.find((p) => p.agentId === 'simulator');
    return {
      agentId: 'simulator',
      profileId: simProfile?.id ?? null,
      reason: '外部 CLI 均不可用或已限流，回退至内置 Simulator'
    };
  }

  private getConventionAppendix(): string {
    const mems = this.store
      .listBotMemories()
      .filter((m) => m.category === 'convention' || m.category === 'preference');
    if (mems.length === 0) return '';
    return `\n\n[用户偏好与规范记忆]\n${mems.map((m) => `- ${m.content}`).join('\n')}`;
  }

  private tryLearnMemoryFromMessage(text: string): BotMemoryItem | null {
    const match = text.match(
      /^(?:记住|记忆|偏好|规范|分工|remember|preference|convention)\s*[:：]\s*(.+)$/i
    );
    if (!match?.[1]) return null;
    const content = match[1].trim();
    if (!content) return null;

    let category: BotMemoryCategory = 'preference';
    if (/^(?:规范|convention)|ts|typescript|eslint|test|测试|代码风格/i.test(text)) {
      category = 'convention';
    } else if (
      /^(?:分工)|agent|codex|claude|antigravity|gemini|opencode|codebuddy|workbuddy|omp|grok/i.test(
        text
      )
    ) {
      category = 'routing';
    } else if (/[a-zA-Z]:\\|\/Users\/|\/home\/|仓库|repo/i.test(content)) {
      category = 'repo';
    }

    return this.upsertMemory({
      category,
      content,
      source: 'learned'
    });
  }

  async runPlaybook(
    playbookId: string,
    topic?: string,
    repoOverride?: string
  ): Promise<{
    playbook: BotPlaybook;
    tasks: Task[];
    summary: string;
  }> {
    const pb = this.store.getBotPlaybook(playbookId);
    if (!pb) throw new Error('Playbook not found');

    const settings = this.store.getSettings();
    const repoPath = this.resolveTargetRepo(repoOverride || pb.repoPath);
    const conventionAppendix = this.getConventionAppendix();
    const createdTasks: Task[] = [];

    for (const step of pb.steps) {
      const smart = step.preferredAgentId
        ? {
            agentId: step.preferredAgentId,
            profileId:
              this.host
                .listQuotaProfiles()
                .find((p) => p.agentId === step.preferredAgentId && p.status !== 'exhausted')?.id ??
              null,
            reason: '剧本指定 Agent'
          }
        : this.pickSmartAgent(undefined, `${step.title} ${step.prompt}`);

      const title = topic?.trim() ? `[${topic.trim()}] ${step.title}` : step.title;
      const fullPrompt = `${topic?.trim() ? `主题目标：${topic.trim()}\n\n` : ''}${step.prompt}${conventionAppendix}`;
      const task = this.host.createTask({
        title,
        description: step.prompt,
        repoPath,
        useWorktree: pb.useWorktree,
        activeAgentId: smart.agentId,
        activeProfileId: smart.profileId,
        activeModel: null,
        executionMode: settings.permissions.defaultExecutionMode,
        reasoningEffort: 'medium',
        previewUrl: null,
        tags: ['bot-playbook', pb.name]
      });
      this.host.startRun(task.id, {
        prompt: fullPrompt,
        agentId: smart.agentId,
        profileId: smart.profileId
      });
      createdTasks.push(task);
    }

    const summary = `已启动剧本 **${pb.name}**（仓库 \`${repoPath}\`），共创建并启动 **${createdTasks.length}** 个隔离任务：\n${createdTasks
      .map((t) => `- \`${t.title}\` → **${t.activeAgentId}** (分支 \`${t.branchName}\`)`)
      .join('\n')}`;

    this.appendMessage({
      role: 'assistant',
      source: 'desktop',
      content: summary,
      actions: createdTasks.map((t) => ({
        id: crypto.randomUUID(),
        kind: 'open_task',
        label: `查看任务：${t.title.slice(0, 22)}`,
        description: `${t.activeAgentId} · ${t.branchName}`,
        payload: { taskId: t.id },
        status: 'pending',
        resultText: null
      })),
      relatedTaskIds: createdTasks.map((t) => t.id)
    });

    return { playbook: pb, tasks: createdTasks, summary };
  }

  generateBriefing(source: BotMessageSource = 'briefing'): BotMessage {
    const tasks = this.host.listTasks().filter((t) => !t.archived);
    const approvals = this.host.listApprovals();
    const quotas = this.host.listQuotaProfiles();
    const running = tasks.filter((t) => t.status === 'running');
    const review = tasks.filter((t) => t.status === 'review');
    const failed = tasks.filter((t) => t.status === 'failed');
    const todo = tasks.filter((t) => t.status === 'todo' || t.status === 'planning');

    const lines: string[] = [
      `### 📋 Phasor 研发进度简报 (${new Date().toLocaleTimeString('zh-CN', { hour12: false })})`,
      '',
      `- **执行中**：${running.length} ｜ **待验收**：${review.length} ｜ **待开始**：${todo.length} ｜ **异常**：${failed.length} ｜ **待审批**：${approvals.length}`
    ];

    if (review.length > 0) {
      lines.push('', '#### ✅ 待验收交付物');
      for (const t of review.slice(0, 6)) {
        const diff = this.host.getDiff(t.id);
        const filesCount = diff?.changedFiles.length ?? 0;
        lines.push(
          `- **${t.title}**（${t.activeAgentId} · 分支 \`${t.branchName}\` · 变更 ${filesCount} 个文件）`
        );
      }
    }

    if (failed.length > 0) {
      lines.push('', '#### ⚠️ 异常 / 需救援任务');
      for (const t of failed.slice(0, 5)) {
        const lastRun = this.host.listRuns(t.id).slice(-1)[0];
        lines.push(
          `- **${t.title}**（${t.activeAgentId}）：${lastRun?.errorMessage || '执行异常'}`
        );
      }
    }

    if (approvals.length > 0) {
      lines.push('', '#### 🛡️ 等待审批卡点');
      for (const ap of approvals.slice(0, 5)) {
        lines.push(`- **${ap.title}**（${ap.agentId}）：${ap.description.slice(0, 120)}`);
      }
    }

    const healthySummary = quotas
      .filter((q) => q.isDefault && q.agentId !== 'simulator')
      .map(
        (q) =>
          `${q.agentId}:${q.status === 'exhausted' ? '已耗尽' : `${Math.max(0, 100 - Math.round(q.quotaUsedPercent))}%余量`}`
      )
      .join(' · ');
    if (healthySummary) {
      lines.push('', `**额度健康度**：${healthySummary}`);
    }

    const actions: BotActionCard[] = [];
    for (const t of failed.slice(0, 2)) {
      const smart = this.pickSmartAgent(t.activeAgentId, t.title);
      actions.push({
        id: crypto.randomUUID(),
        kind: 'handover_task',
        label: `救援交棒：${t.title.slice(0, 18)} -> ${smart.agentId}`,
        description: smart.reason,
        payload: {
          taskId: t.id,
          targetAgentId: smart.agentId,
          targetProfileId: smart.profileId,
          note: 'Bot 简报一键救援交棒'
        },
        status: 'pending',
        resultText: null
      });
    }
    for (const t of review.slice(0, 2)) {
      actions.push({
        id: crypto.randomUUID(),
        kind: 'open_task',
        label: `验收 Diff：${t.title.slice(0, 18)}`,
        description: `${t.activeAgentId} · ${t.branchName}`,
        payload: { taskId: t.id },
        status: 'pending',
        resultText: null
      });
    }

    const msg = this.appendMessage({
      role: 'briefing',
      source,
      content: lines.join('\n'),
      actions,
      relatedTaskIds: [...review.map((t) => t.id), ...failed.map((t) => t.id)].slice(0, 8)
    });

    if (source === 'briefing') {
      void this.pushImOutbound(`📋 ${lines.join('\n')}`);
    }
    return msg;
  }

  async executeAction(input: {
    botId?: string;
    messageId?: string;
    actionId?: string;
    kind: BotActionKind;
    payload: Record<string, unknown>;
  }): Promise<{
    ok: boolean;
    resultText: string;
    taskId?: string;
    jobId?: string;
    runId?: string;
  }> {
    const msgBotId = input.messageId
      ? (this.store.getBotMessage(input.messageId)?.senderBotId ?? undefined)
      : undefined;
    const profile = this.resolveExecutionProfile(input.botId ?? msgBotId);
    const idempotencyKey = input.actionId ? `action:${input.actionId}` : null;

    try {
      const outcome = await this.jobQueue.runImmediate(
        {
          botId: profile.id,
          title: `动作执行：${input.kind}`,
          description: typeof input.payload.title === 'string' ? input.payload.title : input.kind,
          source: 'action_card',
          sourceRef: input.actionId ?? input.messageId ?? null,
          idempotencyKey,
          policy: {
            workMode:
              input.kind === 'generate_briefing' || input.kind === 'open_task'
                ? 'look_around'
                : 'execute',
            requireApprovalForWrites: true
          },
          payload: input.payload
        },
        async (ctx) => {
          let resultText = '';
          let relatedTaskId: string | undefined;

          if (input.kind === 'create_task') {
            const title = String(input.payload.title ?? 'Bot Task').trim();
            const prompt = String(
              input.payload.prompt ?? input.payload.description ?? title
            ).trim();
            const repoPath = this.resolveTargetRepo(
              typeof input.payload.repoPath === 'string'
                ? input.payload.repoPath
                : (profile.boundProjectPath ?? undefined)
            );
            const requestedAgent =
              typeof input.payload.agentId === 'string' ? (input.payload.agentId as AgentId) : null;
            const smart = requestedAgent
              ? { agentId: requestedAgent, profileId: null }
              : this.pickSmartAgent(undefined, `${title} ${prompt}`);
            const settings = this.store.getSettings();
            const task = this.host.createTask({
              title,
              description: prompt,
              repoPath,
              useWorktree: input.payload.useWorktree !== false && settings.git.defaultUseWorktree,
              activeAgentId: smart.agentId,
              activeProfileId: smart.profileId,
              activeModel: null,
              executionMode: settings.permissions.defaultExecutionMode,
              reasoningEffort: 'medium',
              previewUrl: null,
              tags: ['bot-orchestrated']
            });
            relatedTaskId = task.id;
            if (input.payload.autoStart !== false) {
              this.host.startRun(task.id, {
                prompt: `${prompt}${this.getConventionAppendix()}`,
                agentId: smart.agentId,
                profileId: smart.profileId
              });
              resultText = `已创建并启动任务「${task.title}」(${smart.agentId})`;
            } else {
              resultText = `已创建任务「${task.title}」(${smart.agentId})`;
            }
          } else if (input.kind === 'start_run') {
            const taskId = String(input.payload.taskId ?? '');
            const prompt = String(input.payload.prompt ?? '继续推进当前任务').trim();
            const run = this.host.startRun(taskId, {
              prompt,
              agentId:
                typeof input.payload.agentId === 'string'
                  ? (input.payload.agentId as AgentId)
                  : undefined
            });
            relatedTaskId = taskId;
            resultText = `已启动执行 (${run.agentId})`;
          } else if (input.kind === 'handover_task') {
            const taskId = String(input.payload.taskId ?? '');
            const targetAgentId =
              (input.payload.targetAgentId as AgentId) ?? this.pickSmartAgent().agentId;
            const targetProfileId =
              typeof input.payload.targetProfileId === 'string'
                ? input.payload.targetProfileId
                : null;
            const note = String(input.payload.note ?? 'Phasor Bot 调度交棒续跑');
            const run = this.host.handoverTask(taskId, {
              targetAgentId,
              targetProfileId,
              note
            });
            relatedTaskId = taskId;
            resultText = `已交棒至 ${run.agentId} 续跑`;
          } else if (input.kind === 'retry_failed') {
            const taskId = String(input.payload.taskId ?? '');
            const task = this.host.getTask(taskId);
            if (!task) throw new Error('Task not found');
            const lastRun = this.host.listRuns(taskId).slice(-1)[0];
            const run = this.host.startRun(taskId, {
              prompt:
                lastRun?.prompt || task.description || 'Retry failed task and fix the root cause.'
            });
            relatedTaskId = taskId;
            resultText = `已使用 ${run.agentId} 重新启动`;
          } else if (input.kind === 'resolve_approval') {
            const approvalId = String(input.payload.approvalId ?? '');
            const decision =
              (input.payload.decision as ResolveApprovalInput['decision']) ?? 'allow_once';
            const resolved = this.host.resolveApproval(approvalId, { decision });
            if (!resolved) throw new Error('Approval already resolved or expired');
            relatedTaskId = resolved.taskId;
            resultText = resolved.status === 'approved' ? '已批准放行' : '已拒绝操作';
          } else if (input.kind === 'run_playbook') {
            const playbookId = String(input.payload.playbookId ?? '');
            const topic = typeof input.payload.topic === 'string' ? input.payload.topic : undefined;
            const res = await this.runPlaybook(playbookId, topic);
            relatedTaskId = res.tasks[0]?.id;
            resultText = `已启动剧本 ${res.playbook.name} (${res.tasks.length} 个任务)`;
          } else if (input.kind === 'generate_briefing') {
            this.generateBriefing('desktop');
            resultText = '已生成最新简报';
          } else if (input.kind === 'open_task') {
            relatedTaskId = String(input.payload.taskId ?? '');
            resultText = '已在工作台定位任务';
          }

          ctx.saveCheckpoint(
            { kind: input.kind, relatedTaskId: relatedTaskId ?? null },
            { cursor: 'executed', summary: resultText }
          );
          return {
            summary: resultText,
            status: 'succeeded',
            linkedTaskId: relatedTaskId ?? null,
            data: { resultText, taskId: relatedTaskId }
          };
        }
      );

      const data = (outcome.data as { resultText?: string; taskId?: string } | undefined) ?? {};
      const resultText = data.resultText ?? outcome.run?.summary ?? '已执行';
      const relatedTaskId = data.taskId ?? outcome.job.linkedTaskId ?? undefined;

      if (input.messageId && input.actionId) {
        const msg = this.store.getBotMessage(input.messageId);
        if (msg) {
          const updated: BotMessage = {
            ...msg,
            actions: msg.actions.map((a) =>
              a.id === input.actionId ? { ...a, status: 'executed', resultText } : a
            )
          };
          this.updateMessage(updated);
        }
      }

      return {
        ok: true,
        resultText,
        taskId: relatedTaskId,
        jobId: outcome.job.id,
        runId: outcome.run?.id
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return { ok: false, resultText: msg };
    }
  }

  onRuntimeEvent(evt: WsEvent): void {
    const botCfg = this.store.getSettings().bot;
    if (!botCfg.enabled) return;

    if (evt.event === 'run.updated') {
      const run = evt.payload;
      if (
        (run.status === 'failed' || run.status === 'rate_limited') &&
        !this.seenRunAlerts.has(run.id)
      ) {
        this.seenRunAlerts.add(run.id);
        void this.handleRunFailureAlert(run);
      }
    } else if (evt.event === 'approval.requested') {
      const approval = evt.payload;
      if (!this.pushedApprovalCards.has(approval.id)) {
        this.pushedApprovalCards.add(approval.id);
        void this.pushApprovalCardToIm(approval);
      }
    }
  }

  private diagnoseFailure(run: Run): string {
    const err = run.errorMessage || '';
    if (run.status === 'rate_limited' || /rate[\s_-]?limit|quota|429|exhaust/i.test(err)) {
      return '触发订阅/接口限流上限，建议立即交棒给额度健康的备用 Agent。';
    }
    if (/auth|login|api[\s_-]?key|401|403|unauthorized/i.test(err)) {
      return '鉴权凭证失效或未登录，建议切换备用账号/引擎或前往设置检查。';
    }
    if (/timeout|etimedout|econn|network|socket|proxy/i.test(err)) {
      return '网络连接超时或代理不可达，建议检查网络代理或换引擎重试。';
    }
    return err
      ? `执行返回异常：${err.slice(0, 180)}`
      : '子进程非零退出，建议查看过程树或换 Agent 交棒续跑。';
  }

  private async handleRunFailureAlert(run: Run): Promise<void> {
    const botCfg = this.store.getSettings().bot;
    if (!botCfg.enabled) return;
    const task = this.host.getTask(run.taskId);
    if (!task) return;

    const diagnosis = this.diagnoseFailure(run);
    const smart = this.pickSmartAgent(run.agentId, task.title);

    if (
      botCfg.autoHealOnFailure &&
      botCfg.autonomyLevel === 'autopilot' &&
      !this.autoHealedTasks.has(task.id)
    ) {
      this.autoHealedTasks.add(task.id);
      try {
        this.host.handoverTask(task.id, {
          targetAgentId: smart.agentId,
          targetProfileId: smart.profileId,
          note: `Phasor Bot 自动自愈交棒：原 ${run.agentId} 异常 (${diagnosis})`
        });
        const content = `🩺 **自动自愈已触发**：任务「**${task.title}**」(${run.agentId}) 遇到异常，已自动交棒给 **${smart.agentId}** 续跑。\n- 诊断：${diagnosis}\n- 选路依据：${smart.reason}`;
        this.appendMessage({
          role: 'alert',
          source: 'patrol',
          content,
          actions: [
            {
              id: crypto.randomUUID(),
              kind: 'open_task',
              label: '查看任务进度',
              description: task.branchName,
              payload: { taskId: task.id },
              status: 'pending',
              resultText: null
            }
          ],
          relatedTaskIds: [task.id]
        });
        void this.pushImOutbound(content);
        return;
      } catch {
        // Fall through to manual rescue card if auto-handover fails
      }
    }

    const content = `🚨 **巡检告警**：任务「**${task.title}**」(${run.agentId}) ${run.status === 'rate_limited' ? '已限流' : '执行失败'}。\n- 诊断：${diagnosis}\n- 推荐救援：**${smart.agentId}**（${smart.reason}）`;
    this.appendMessage({
      role: 'alert',
      source: 'patrol',
      content,
      actions: [
        {
          id: crypto.randomUUID(),
          kind: 'handover_task',
          label: `一键交棒给 ${smart.agentId} 救援`,
          description: smart.reason,
          payload: {
            taskId: task.id,
            targetAgentId: smart.agentId,
            targetProfileId: smart.profileId,
            note: `Bot 巡检救援交棒：${diagnosis}`
          },
          status: 'pending',
          resultText: null
        },
        {
          id: crypto.randomUUID(),
          kind: 'retry_failed',
          label: '原 Agent 重试',
          description: task.activeAgentId,
          payload: { taskId: task.id },
          status: 'pending',
          resultText: null
        },
        {
          id: crypto.randomUUID(),
          kind: 'open_task',
          label: '打开任务',
          description: task.branchName,
          payload: { taskId: task.id },
          status: 'pending',
          resultText: null
        }
      ],
      relatedTaskIds: [task.id]
    });
    void this.pushImOutbound(content);
  }

  async runPatrol(manual = false): Promise<{ alertsCreated: number; summary: string }> {
    const botCfg = this.store.getSettings().bot;
    this.lastPatrolAt = new Date().toISOString();
    let alertsCreated = 0;

    if (!botCfg.enabled && !manual) {
      return { alertsCreated: 0, summary: 'Bot is disabled' };
    }

    const nowMs = Date.now();
    const pendingApprovals = this.host.listApprovals();
    for (const ap of pendingApprovals) {
      const ageMs = nowMs - Date.parse(ap.createdAt);
      if ((manual || ageMs >= 45_000) && !this.seenApprovalAlerts.has(ap.id)) {
        this.seenApprovalAlerts.add(ap.id);
        const task = this.host.getTask(ap.taskId);
        const content = `⏳ **审批卡点提醒**：任务「**${task?.title ?? ap.taskId.slice(0, 8)}**」正在等待权限放行。\n- 工具/操作：\`${ap.title}\`\n- 说明：${ap.description.slice(0, 180)}`;
        this.appendMessage({
          role: 'alert',
          source: 'patrol',
          content,
          actions: [
            {
              id: crypto.randomUUID(),
              kind: 'resolve_approval',
              label: '允许本次 (Allow Once)',
              description: ap.title,
              payload: { approvalId: ap.id, decision: 'allow_once' },
              status: 'pending',
              resultText: null
            },
            {
              id: crypto.randomUUID(),
              kind: 'resolve_approval',
              label: '拒绝 (Reject)',
              description: ap.title,
              payload: { approvalId: ap.id, decision: 'reject' },
              status: 'pending',
              resultText: null
            }
          ],
          relatedTaskIds: [ap.taskId]
        });
        void this.pushImOutbound(content);
        alertsCreated += 1;
      }
    }

    const failedTasks = this.host.listTasks().filter((t) => !t.archived && t.status === 'failed');
    for (const task of failedTasks) {
      const latestRun = this.host.listRuns(task.id).slice(-1)[0];
      if (latestRun && !this.seenRunAlerts.has(latestRun.id)) {
        this.seenRunAlerts.add(latestRun.id);
        await this.handleRunFailureAlert(latestRun);
        alertsCreated += 1;
      }
    }

    if (manual && alertsCreated === 0) {
      const runningCount = this.host
        .listTasks()
        .filter((t) => !t.archived && t.status === 'running').length;
      const summary = `🛡️ **主动巡检完成**：所有运行中任务（${runningCount} 个）与审批队列均健康，暂无异常卡点。`;
      this.appendMessage({
        role: 'assistant',
        source: 'patrol',
        content: summary
      });
      this.emitStatus();
      return { alertsCreated, summary };
    }

    this.emitStatus();
    return {
      alertsCreated,
      summary: `巡检发现 ${alertsCreated} 项待处理事项`
    };
  }

  async handleChatMessage(
    rawText: string,
    source: BotMessageSource = 'desktop',
    repoPathOverride?: string
  ): Promise<BotMessage> {
    const text = rawText.trim();
    const userMsg = this.appendMessage({
      role: 'user',
      source,
      content: text
    });

    const botCfg = this.store.getSettings().bot;
    if (!botCfg.enabled && source === 'desktop') {
      this.store.saveSettings({
        ...this.store.getSettings(),
        bot: { ...botCfg, enabled: true }
      });
      this.syncLifecycle();
    }

    // 1. Learn explicit preference/convention memories immediately
    const learned = this.tryLearnMemoryFromMessage(text);
    if (learned) {
      const reply = this.appendMessage({
        role: 'assistant',
        source,
        content: `已记住这条偏好（分类：**${learned.category}**）：\n> ${learned.content}\n\n后续拆解任务或跨 Agent 调度时会自动带入。`
      });
      if (source !== 'desktop') void this.replyToImSource(source, reply.content);
      return reply;
    }

    // 2. Deterministic fast-path intents
    if (/^(\/brief|\/status|简报|工作简报|生成简报|今日进展|项目进度)/i.test(text)) {
      const briefing = this.generateBriefing(source === 'desktop' ? 'briefing' : source);
      if (source !== 'desktop') void this.replyToImSource(source, briefing.content);
      return briefing;
    }

    if (/^(\/patrol|巡检|检查异常|扫描任务)/i.test(text)) {
      const res = await this.runPatrol(true);
      const reply =
        this.store.listBotMessages().slice(-1)[0] ??
        this.appendMessage({ role: 'assistant', source, content: res.summary });
      if (source !== 'desktop') void this.replyToImSource(source, reply.content);
      return reply;
    }

    // 3. Approve / Reject from IM or quick command
    if (/^\/(approve|reject)\b/i.test(text)) {
      const approve = /^\/approve\b/i.test(text);
      const pending = this.host.listApprovals();
      if (pending.length === 0) {
        const reply = this.appendMessage({
          role: 'assistant',
          source,
          content: '当前没有待审批的请求。'
        });
        if (source !== 'desktop') void this.replyToImSource(source, reply.content);
        return reply;
      }
      const target = pending[0];
      const res = await this.executeAction({
        kind: 'resolve_approval',
        payload: { approvalId: target.id, decision: approve ? 'allow_once' : 'reject' }
      });
      const reply = this.appendMessage({
        role: 'assistant',
        source,
        content: `${res.ok ? '✅' : '❌'} 已处理审批「**${target.title}**」：${res.resultText}`,
        relatedTaskIds: [target.taskId]
      });
      if (source !== 'desktop') void this.replyToImSource(source, reply.content);
      return reply;
    }

    // 4. General orchestration / Q&A
    const targetRepo = this.resolveTargetRepo(repoPathOverride);
    const detected = await this.host.detectAgents(false);
    const activeBotCfg = this.store.getSettings().bot;
    const chosenEngine = detected.find((a) => a.id === activeBotCfg.agentId);
    const canUseExternalCli = Boolean(
      chosenEngine?.available && chosenEngine.id !== 'simulator'
    );

    if (canUseExternalCli) {
      const cliReply = await this.runCliOrchestration(text, source, targetRepo);
      if (cliReply) {
        if (source !== 'desktop') void this.replyToImSource(source, cliReply.content);
        return cliReply;
      }
    }

    const nativeReply = await this.runNativeOrchestrator(text, source, targetRepo);
    if (source !== 'desktop') void this.replyToImSource(source, nativeReply.content);
    void userMsg;
    return nativeReply;
  }

  private buildOrchestratorPrompt(userText: string, targetRepo: string): string {
    const botCfg = this.store.getSettings().bot;
    const tasks = this.host
      .listTasks()
      .filter((t) => !t.archived)
      .slice(0, 12);
    const approvals = this.host.listApprovals();
    const memories = this.store.listBotMemories().slice(0, 15);
    const playbooks = this.store.listBotPlaybooks().slice(0, 8);
    const quotas = this.host.listQuotaProfiles().filter((q) => q.isDefault);

    const personaDesc =
      botCfg.personaStyle === 'concise'
        ? '极简干练，直击要点。'
        : botCfg.personaStyle === 'coach'
          ? '温和细致，像资深架构师一样给出思路拆解。'
          : botCfg.personaStyle === 'custom' && botCfg.customInstruction.trim()
            ? botCfg.customInstruction.trim()
            : '你是用户的私人多 Agent 调度官（Chief of Staff），统筹全局任务与额度，主动分派并行工作。';

    return [
      `[Identity] ${botCfg.name}: ${personaDesc}`,
      `[TargetRepo] ${targetRepo}`,
      `[Tasks (${tasks.length})]`,
      tasks
        .map(
          (t) =>
            `- id=${t.id} title="${t.title}" status=${t.status} agent=${t.activeAgentId} branch=${t.branchName}`
        )
        .join('\n') || '(none)',
      `[PendingApprovals (${approvals.length})]`,
      approvals.map((a) => `- id=${a.id} task=${a.taskId} title="${a.title}"`).join('\n') ||
        '(none)',
      `[Quotas] ${quotas.map((q) => `${q.agentId}:${q.status}(${q.quotaUsedPercent}%)`).join(', ')}`,
      `[Memories]`,
      memories.map((m) => `- [${m.category}] ${m.content}`).join('\n') || '(none)',
      `[Playbooks]`,
      playbooks.map((p) => `- id=${p.id} name="${p.name}"`).join('\n') || '(none)',
      '',
      '如果用户要求拆解需求建卡、并行执行、交棒救援或运行剧本，请在回答末尾附加一个 <phasor-actions>JSON数组</phasor-actions> 块（仅支持 create_task, start_run, handover_task, retry_failed, resolve_approval, run_playbook, generate_briefing）。例如：',
      '<phasor-actions>[{"kind":"create_task","label":"创建并执行后端任务","payload":{"title":"...","prompt":"...","autoStart":true}}]</phasor-actions>',
      '',
      `[User Request] ${userText}`
    ].join('\n');
  }

  private async runCliOrchestration(
    userText: string,
    source: BotMessageSource,
    targetRepo: string
  ): Promise<BotMessage | null> {
    const botCfg = this.store.getSettings().bot;
    const assistantMsg = this.appendMessage({
      role: 'assistant',
      source,
      content: '',
      streaming: true
    });

    if (this.activeChatController) {
      this.activeChatController.abort();
    }
    const controller = new AbortController();
    this.activeChatController = controller;
    this.busy = true;
    this.emitStatus();

    fs.mkdirSync(this.botWorkspaceDir, { recursive: true });
    let accumulated = '';
    const prompt = this.buildOrchestratorPrompt(userText, targetRepo);

    try {
      const adapter = getAdapter(botCfg.agentId);
      await adapter.run({
        cwd: this.botWorkspaceDir,
        prompt,
        envOverrides: {},
        signal: controller.signal,
        model: botCfg.model,
        executionMode: 'plan',
        reasoningEffort: 'medium',
        emitDelta: (evt) => {
          if (evt.channel !== 'message' || !evt.delta) return;
          accumulated += evt.delta;
          this.broadcast({
            event: 'bot.delta',
            payload: { messageId: assistantMsg.id, delta: evt.delta, done: Boolean(evt.done) }
          });
        },
        emit: (evt) => {
          if (evt.type === 'message' && evt.content && !accumulated) {
            accumulated = evt.content;
            this.broadcast({
              event: 'bot.delta',
              payload: { messageId: assistantMsg.id, delta: evt.content, done: true }
            });
          }
        }
      });
    } catch {
      if (this.activeChatController === controller) {
        this.busy = false;
        this.activeChatController = null;
      }
      this.emitStatus();
      if (controller.signal.aborted) {
        if (!accumulated.trim()) {
          this.store.deleteBotMessage(assistantMsg.id);
          return null;
        }
        const cancelledMsg: BotMessage = {
          ...assistantMsg,
          content: `${accumulated.trim()}\n\n*(已中止)*`,
          streaming: false
        };
        this.store.upsertBotMessage(cancelledMsg);
        this.broadcast({ event: 'bot.message', payload: cancelledMsg });
        return cancelledMsg;
      }
      // Remove empty placeholder so native orchestrator can respond cleanly
      if (!accumulated.trim()) {
        this.store.deleteBotMessage(assistantMsg.id);
        return null;
      }
    } finally {
      if (this.activeChatController === controller) {
        this.busy = false;
        this.activeChatController = null;
      }
    }

    const { cleanText, directives } = this.extractActionDirectives(accumulated);
    const finalized = await this.applyActionDirectives(
      {
        ...assistantMsg,
        content: cleanText || '已完成分析与调度。',
        streaming: false
      },
      directives,
      targetRepo
    );
    return finalized;
  }

  private extractActionDirectives(raw: string): {
    cleanText: string;
    directives: ParsedActionDirective[];
  } {
    const directives: ParsedActionDirective[] = [];
    const cleanText = raw
      .replace(ACTION_TAG_REGEX, (_, jsonBody: string) => {
        try {
          const parsed = JSON.parse(jsonBody.trim()) as unknown;
          if (Array.isArray(parsed)) {
            for (const item of parsed) {
              if (item && typeof item === 'object' && 'kind' in item) {
                directives.push(item as ParsedActionDirective);
              }
            }
          }
        } catch {
          // Ignore malformed JSON action tags
        }
        return '';
      })
      .trim();
    return { cleanText, directives };
  }

  private async applyActionDirectives(
    msg: BotMessage,
    directives: ParsedActionDirective[],
    targetRepo: string
  ): Promise<BotMessage> {
    const autonomy = this.store.getSettings().bot.autonomyLevel;
    const cards: BotActionCard[] = [];
    const relatedIds = new Set<string>(msg.relatedTaskIds);

    for (const dir of directives.slice(0, 6)) {
      const cardId = crypto.randomUUID();
      const payload = { repoPath: targetRepo, ...(dir.payload ?? {}) };
      const card: BotActionCard = {
        id: cardId,
        kind: dir.kind,
        label: dir.label || dir.kind,
        description: dir.description || '',
        payload,
        status: 'pending',
        resultText: null
      };

      const isSafeAuto =
        autonomy !== 'suggest' &&
        (dir.kind === 'create_task' || dir.kind === 'start_run' || dir.kind === 'run_playbook');

      if (isSafeAuto) {
        const res = await this.executeAction({ kind: dir.kind, payload });
        card.status = res.ok ? 'executed' : 'pending';
        card.resultText = res.resultText;
        if (res.taskId) relatedIds.add(res.taskId);
      }
      cards.push(card);
    }

    return this.updateMessage({
      ...msg,
      actions: cards,
      relatedTaskIds: [...relatedIds]
    });
  }

  private splitCompoundTasks(text: string): Array<{ title: string; prompt: string }> {
    const cleaned = text
      .replace(
        /^(?:请|帮我|帮忙|请帮我|麻烦)?(?:拆解|拆分|创建|新建|启动|安排|并行)?(?:多个|几个|\d+个)?(?:任务|工单|分支)?[:：\s]*/i,
        ''
      )
      .trim();

    const numbered = cleaned
      .split(/(?:\n|\s+)(?:\d+[.、)\]]|[-*•])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 3);

    if (numbered.length >= 2) {
      return numbered.slice(0, 5).map((item) => ({
        title: item.slice(0, 40),
        prompt: item
      }));
    }

    const clauses = cleaned
      .split(/[;；\n]+|\s*(?:以及|并且|同时|和)\s*/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 4);

    if (clauses.length >= 2) {
      return clauses.slice(0, 4).map((item) => ({
        title: item.slice(0, 40),
        prompt: item
      }));
    }

    return [
      {
        title: (cleaned || text).slice(0, 42),
        prompt: cleaned || text
      }
    ];
  }

  private async runNativeOrchestrator(
    text: string,
    source: BotMessageSource,
    targetRepo: string
  ): Promise<BotMessage> {
    const autonomy = this.store.getSettings().bot.autonomyLevel;

    // Intent A: Summarize Diffs across tasks
    if (/汇总|总结.*diff|变更汇总|改动汇总|diff\s*summary/i.test(text)) {
      const activeTasks = this.host.listTasks().filter((t) => !t.archived && t.status !== 'done');
      const lines = ['### 🧩 当前工作区多任务变更汇总', ''];
      const related: string[] = [];
      for (const t of activeTasks.slice(0, 8)) {
        const diff = this.host.getDiff(t.id);
        const count = diff?.changedFiles.length ?? 0;
        if (count > 0 || t.status === 'review') {
          related.push(t.id);
          lines.push(
            `- **${t.title}**（\`${t.branchName}\` · ${t.activeAgentId}）：**${count}** 个变更文件`
          );
          if (diff?.changedFiles.length) {
            lines.push(
              `  - ${diff.changedFiles
                .slice(0, 5)
                .map((f) => `\`${f}\``)
                .join(', ')}`
            );
          }
        }
      }
      if (related.length === 0) {
        lines.push('当前暂未检测到未合并的文件改动。');
      }
      return this.appendMessage({
        role: 'assistant',
        source,
        content: lines.join('\n'),
        relatedTaskIds: related
      });
    }

    // Intent B: Decompose / Create & Execute parallel tasks
    if (
      /拆解|拆分|建卡|创建任务|新建任务|并行|帮我实现|帮我做|开发|修复|重构|review|审查/i.test(text)
    ) {
      const specs = this.splitCompoundTasks(text);
      const cards: BotActionCard[] = [];
      const createdLines: string[] = [];
      const relatedIds: string[] = [];

      for (const spec of specs) {
        const smart = this.pickSmartAgent(undefined, spec.prompt);
        const payload: Record<string, unknown> = {
          title: spec.title,
          prompt: spec.prompt,
          repoPath: targetRepo,
          agentId: smart.agentId,
          autoStart: true
        };

        if (autonomy === 'suggest') {
          cards.push({
            id: crypto.randomUUID(),
            kind: 'create_task',
            label: `创建并启动：${spec.title.slice(0, 22)} (${smart.agentId})`,
            description: `${smart.reason} · 仓库 ${path.basename(targetRepo)}`,
            payload,
            status: 'pending',
            resultText: null
          });
        } else {
          const res = await this.executeAction({ kind: 'create_task', payload });
          if (res.taskId) relatedIds.push(res.taskId);
          createdLines.push(`- **${spec.title}** → 分配给 **${smart.agentId}**（${smart.reason}）`);
          if (res.taskId) {
            cards.push({
              id: crypto.randomUUID(),
              kind: 'open_task',
              label: `查看：${spec.title.slice(0, 20)}`,
              description: smart.agentId,
              payload: { taskId: res.taskId },
              status: 'pending',
              resultText: null
            });
          }
        }
      }

      const content =
        autonomy === 'suggest'
          ? `已为你拆解出 **${specs.length}** 个子任务方案（目标仓库 \`${targetRepo}\`），点击下方卡片即可一键建卡并启动：`
          : `已为你自动拆解并在隔离 Worktree 中启动 **${specs.length}** 个任务（仓库 \`${targetRepo}\`）：\n\n${createdLines.join('\n')}`;

      return this.appendMessage({
        role: 'assistant',
        source,
        content,
        actions: cards,
        relatedTaskIds: relatedIds
      });
    }

    // Intent C: General workbench status & guidance
    const tasks = this.host.listTasks().filter((t) => !t.archived);
    const smart = this.pickSmartAgent(undefined, text);
    return this.appendMessage({
      role: 'assistant',
      source,
      content: [
        `收到：**"${text}"**`,
        '',
        `当前工作台共有 **${tasks.length}** 个活跃任务，最健康的调度引擎为 **${smart.agentId}**（${smart.reason}）。`,
        '你可以直接让我「拆解需求并并行开跑」、「生成研发简报」或「汇总所有变更 Diff」。'
      ].join('\n'),
      actions: [
        {
          id: crypto.randomUUID(),
          kind: 'create_task',
          label: `派发为新任务 (${smart.agentId})`,
          description: text.slice(0, 48),
          payload: {
            title: text.slice(0, 42),
            prompt: text,
            repoPath: targetRepo,
            agentId: smart.agentId,
            autoStart: true
          },
          status: 'pending',
          resultText: null
        },
        {
          id: crypto.randomUUID(),
          kind: 'generate_briefing',
          label: '生成当前进度简报',
          description: '汇总各任务状态与审批队列',
          payload: {},
          status: 'pending',
          resultText: null
        }
      ]
    });
  }

  // Bi-directional IM Bridges (Telegram Long Polling & Feishu Long Connection / Interactive Cards)
  private startFeishuLongConnection(appId: string, appSecret: string): void {
    const client = new FeishuLongConnectionClient({
      appId,
      appSecret,
      onEventPayload: async (payload) => this.handleFeishuInboundWebhook(payload),
      onStatusChange: () => {
        this.emitStatus();
      },
      onLog: (level, msg) => {
        this.host.log(level, 'bot:feishu', msg);
      }
    });
    this.feishuWsClient = client;
    client.start();
  }

  private async pushApprovalCardToIm(approval: ApprovalRequest): Promise<void> {
    const botCfg = this.store.getSettings().bot;
    if (!botCfg.enabled || !botCfg.im.syncDesktopAndIm) return;
    const task = this.host.getTask(approval.taskId);
    const taskTitle = task?.title;

    if (botCfg.im.telegramEnabled && botCfg.im.telegramBotToken.trim()) {
      const chatId = this.lastTelegramChatId || botCfg.im.telegramAllowedChatId.trim();
      if (chatId) {
        const payload = buildTelegramApprovalPayload(approval, taskTitle);
        void this.sendTelegramMessage(
          botCfg.im.telegramBotToken.trim(),
          chatId,
          payload.text,
          payload.reply_markup
        );
      }
    }
    if (botCfg.im.feishuEnabled) {
      const card = buildFeishuApprovalCard(approval, { taskTitle });
      void this.sendFeishuInteractiveCard(card);
    }
  }

  private startTelegramPolling(): void {
    const controller = new AbortController();
    this.telegramController = controller;
    void this.telegramPollLoop(controller.signal);
  }

  private async telegramPollLoop(signal: AbortSignal): Promise<void> {
    let backoffMs = 1500;
    while (!signal.aborted) {
      const botCfg = this.store.getSettings().bot;
      const token = botCfg.im.telegramBotToken.trim();
      if (!botCfg.enabled || !botCfg.im.telegramEnabled || !token) break;

      try {
        const allowedUpdates = encodeURIComponent(JSON.stringify(['message', 'callback_query']));
        const res = await fetch(
          `https://api.telegram.org/bot${token}/getUpdates?timeout=15&offset=${this.telegramUpdateOffset}&allowed_updates=${allowedUpdates}`,
          { signal }
        );
        if (!res.ok) {
          throw new Error(`Telegram HTTP ${res.status}`);
        }
        const json = (await res.json()) as {
          ok: boolean;
          result?: Array<{
            update_id: number;
            message?: { chat?: { id?: number | string }; text?: string };
            callback_query?: {
              id: string;
              data?: string;
              message?: { message_id?: number; text?: string; chat?: { id?: number | string } };
            };
          }>;
        };
        backoffMs = 1500;

        for (const update of json.result ?? []) {
          this.telegramUpdateOffset = Math.max(this.telegramUpdateOffset, update.update_id + 1);
          const allowed = botCfg.im.telegramAllowedChatId.trim();

          // Handle interactive approval button callbacks
          if (update.callback_query?.id && update.callback_query.data) {
            const cb = update.callback_query;
            const cbChatId = cb.message?.chat?.id ? String(cb.message.chat.id) : '';
            if (allowed && cbChatId && allowed !== cbChatId) continue;
            const parsedCb = parseTelegramApprovalCallback(cb.data ?? '');
            if (parsedCb) {
              const resolved = this.host.resolveApproval(parsedCb.approvalId, {
                decision: parsedCb.decision
              });
              const statusText = resolved
                ? formatDecisionLabel(parsedCb.decision)
                : '⚠️ 该审批已处理或已过期';
              await this.answerTelegramCallback(token, cb.id, statusText);
              if (cbChatId && cb.message?.message_id) {
                const origText = cb.message.text ?? '🛡️ Phasor 权限审批请求';
                await this.editTelegramMessage(
                  token,
                  cbChatId,
                  cb.message.message_id,
                  `${origText}\n\n${statusText}`
                );
              }
            }
            continue;
          }

          const chatId = update.message?.chat?.id ? String(update.message.chat.id) : '';
          const msgText = update.message?.text?.trim() ?? '';
          if (!chatId || !msgText) continue;

          if (allowed && allowed !== chatId) continue;

          this.lastTelegramChatId = chatId;
          await this.handleChatMessage(msgText, 'telegram');
        }
      } catch {
        if (signal.aborted) break;
        await new Promise((r) => setTimeout(r, backoffMs));
        backoffMs = Math.min(30_000, backoffMs * 2);
      }
    }
  }

  private async replyToImSource(source: BotMessageSource, text: string): Promise<void> {
    const botCfg = this.store.getSettings().bot;
    if (!botCfg.im.syncDesktopAndIm) return;

    if (source === 'telegram' && botCfg.im.telegramEnabled && botCfg.im.telegramBotToken.trim()) {
      const chatId = this.lastTelegramChatId || botCfg.im.telegramAllowedChatId.trim();
      if (chatId) {
        await this.sendTelegramText(botCfg.im.telegramBotToken.trim(), chatId, text);
      }
    } else if (source === 'feishu' && botCfg.im.feishuEnabled) {
      await this.sendFeishuText(text);
    }
  }

  private async pushImOutbound(text: string): Promise<void> {
    const botCfg = this.store.getSettings().bot;
    if (!botCfg.enabled || !botCfg.im.syncDesktopAndIm) return;

    if (botCfg.im.telegramEnabled && botCfg.im.telegramBotToken.trim()) {
      const chatId = this.lastTelegramChatId || botCfg.im.telegramAllowedChatId.trim();
      if (chatId) {
        void this.sendTelegramText(botCfg.im.telegramBotToken.trim(), chatId, text);
      }
    }
    if (botCfg.im.feishuEnabled) {
      void this.sendFeishuText(text);
    }
  }

  private async sendTelegramMessage(
    token: string,
    chatId: string,
    text: string,
    replyMarkup?: Record<string, unknown>
  ): Promise<boolean> {
    try {
      const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: text.slice(0, 3900),
          ...(replyMarkup ? { reply_markup: replyMarkup } : {})
        }),
        signal: AbortSignal.timeout(8000)
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  private async sendTelegramText(token: string, chatId: string, text: string): Promise<boolean> {
    return this.sendTelegramMessage(token, chatId, text);
  }

  private async answerTelegramCallback(
    token: string,
    callbackQueryId: string,
    text: string
  ): Promise<void> {
    try {
      await fetch(`https://api.telegram.org/bot${token}/answerCallbackQuery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          callback_query_id: callbackQueryId,
          text: text.slice(0, 180)
        }),
        signal: AbortSignal.timeout(5000)
      });
    } catch {
      // Ignore callback ack errors
    }
  }

  private async editTelegramMessage(
    token: string,
    chatId: string,
    messageId: number,
    text: string
  ): Promise<void> {
    try {
      await fetch(`https://api.telegram.org/bot${token}/editMessageText`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          message_id: messageId,
          text: text.slice(0, 3900)
        }),
        signal: AbortSignal.timeout(5000)
      });
    } catch {
      // Ignore edit errors
    }
  }

  private async fetchFeishuTenantToken(appId: string, appSecret: string): Promise<string | null> {
    try {
      const res = await fetch(
        'https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ app_id: appId, app_secret: appSecret }),
          signal: AbortSignal.timeout(8000)
        }
      );
      if (!res.ok) return null;
      const json = (await res.json()) as { code?: number; tenant_access_token?: string };
      return json.code === 0 && json.tenant_access_token ? json.tenant_access_token : null;
    } catch {
      return null;
    }
  }

  private async sendFeishuOpenApiMessage(
    msgType: 'text' | 'interactive',
    contentObj: Record<string, unknown>
  ): Promise<boolean> {
    const im = this.store.getSettings().bot.im;
    const chatId = this.lastFeishuChatId || im.feishuChatId.trim();
    if (!chatId || !im.feishuAppId.trim() || !im.feishuAppSecret.trim()) return false;
    const tenantToken = await this.fetchFeishuTenantToken(
      im.feishuAppId.trim(),
      im.feishuAppSecret.trim()
    );
    if (!tenantToken) return false;
    try {
      const res = await fetch(
        'https://open.feishu.cn/open-apis/im/v1/messages?receive_id_type=chat_id',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${tenantToken}`
          },
          body: JSON.stringify({
            receive_id: chatId,
            msg_type: msgType,
            content: JSON.stringify(contentObj)
          }),
          signal: AbortSignal.timeout(8000)
        }
      );
      return res.ok;
    } catch {
      return false;
    }
  }

  private async sendFeishuText(text: string): Promise<boolean> {
    const im = this.store.getSettings().bot.im;
    if (im.feishuWebhookUrl.trim()) {
      try {
        const res = await fetch(im.feishuWebhookUrl.trim(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            msg_type: 'text',
            content: { text: text.slice(0, 4000) }
          }),
          signal: AbortSignal.timeout(8000)
        });
        if (res.ok) return true;
      } catch {
        // Fallback to OpenAPI if configured
      }
    }
    return this.sendFeishuOpenApiMessage('text', { text: text.slice(0, 4000) });
  }

  private async sendFeishuInteractiveCard(card: Record<string, unknown>): Promise<boolean> {
    const im = this.store.getSettings().bot.im;
    if (im.feishuWebhookUrl.trim()) {
      try {
        const res = await fetch(im.feishuWebhookUrl.trim(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            msg_type: 'interactive',
            card
          }),
          signal: AbortSignal.timeout(8000)
        });
        if (res.ok) return true;
      } catch {
        // Fallback to OpenAPI if configured
      }
    }
    return this.sendFeishuOpenApiMessage('interactive', card);
  }

  async handleFeishuInboundWebhook(
    body: Record<string, unknown>,
    opts?: { requireVerificationToken?: boolean }
  ): Promise<Record<string, unknown>> {
    const botCfg = this.store.getSettings().bot;
    const im = botCfg.im;
    const expectedToken = im.feishuVerificationToken.trim();
    const header = body.header as
      | { event_id?: string; event_type?: string; token?: string }
      | undefined;
    const bodyToken = typeof body.token === 'string' ? body.token : '';
    const headerToken = typeof header?.token === 'string' ? header.token : '';
    const providedToken = headerToken || bodyToken;

    if (opts?.requireVerificationToken && !expectedToken) {
      return { error: 'Feishu verification token is not configured' };
    }

    if (
      expectedToken &&
      (opts?.requireVerificationToken || providedToken || typeof body.challenge === 'string')
    ) {
      if (!timingSafeTokenEqual(providedToken, expectedToken)) {
        return { error: 'Invalid verification token' };
      }
    }

    const challenge = body.challenge;
    if (typeof challenge === 'string') {
      return { challenge };
    }

    if (!botCfg.enabled || !im.feishuEnabled) {
      return { ok: true };
    }

    // Handle Feishu Interactive Approval Card button clicks (v2 card.action.trigger or legacy action.value)
    const cardAction = parseFeishuCardApprovalAction(body);
    if (cardAction) {
      const existing = this.host.listApprovals().find((a) => a.id === cardAction.approvalId);
      const resolved = this.host.resolveApproval(cardAction.approvalId, {
        decision: cardAction.decision
      });
      const label = formatDecisionLabel(cardAction.decision);
      if (!resolved) {
        return {
          toast: {
            type: 'warning',
            content: '该审批已处理或已过期'
          }
        };
      }
      const task = this.host.getTask(resolved.taskId);
      const updatedCard = buildFeishuApprovalCard(existing ?? resolved, {
        taskTitle: task?.title,
        resolvedDecision: cardAction.decision
      });
      return {
        toast: {
          type: cardAction.decision === 'reject' ? 'info' : 'success',
          content: label
        },
        card: {
          type: 'raw',
          data: updatedCard
        }
      };
    }

    if (header?.event_id) {
      if (this.seenFeishuEventIds.has(header.event_id)) {
        return { ok: true, deduplicated: true };
      }
      this.seenFeishuEventIds.add(header.event_id);
      if (this.seenFeishuEventIds.size > 500) {
        const first = this.seenFeishuEventIds.values().next().value;
        if (first) this.seenFeishuEventIds.delete(first);
      }
    }

    const event = body.event as
      | { message?: { content?: string; message_type?: string; chat_id?: string } }
      | undefined;
    if (event?.message?.chat_id) {
      this.lastFeishuChatId = event.message.chat_id;
    }
    const rawContent = event?.message?.content;
    if (typeof rawContent === 'string') {
      let text = rawContent;
      try {
        const parsed = JSON.parse(rawContent) as { text?: string };
        if (typeof parsed.text === 'string') text = parsed.text;
      } catch {
        // Keep raw string
      }
      text = text.replace(/@_user_\d+\s*/g, '').trim();
      if (text) {
        void this.handleChatMessage(text, 'feishu').catch(() => {});
      }
    }
    return { ok: true };
  }

  async testImConnection(channel: 'telegram' | 'feishu'): Promise<{ ok: boolean; detail: string }> {
    const im = this.store.getSettings().bot.im;
    if (channel === 'telegram') {
      const token = im.telegramBotToken.trim();
      if (!token) return { ok: false, detail: 'Missing Telegram Bot Token' };
      try {
        const res = await fetch(`https://api.telegram.org/bot${token}/getMe`, {
          signal: AbortSignal.timeout(6000)
        });
        if (!res.ok) return { ok: false, detail: `Telegram API HTTP ${res.status}` };
        const json = (await res.json()) as { ok: boolean; result?: { username?: string } };
        if (!json.ok) return { ok: false, detail: 'Telegram getMe returned false' };
        const chatId = im.telegramAllowedChatId.trim();
        if (chatId) {
          await this.sendTelegramText(token, chatId, '✅ Phasor Bot Telegram 双向通道测试成功！');
        }
        return {
          ok: true,
          detail: `Connected @${json.result?.username || 'bot'}${chatId ? ' (test message sent)' : ''}`
        };
      } catch (err) {
        return { ok: false, detail: err instanceof Error ? err.message : String(err) };
      }
    }

    if (!im.feishuWebhookUrl.trim()) {
      return { ok: false, detail: 'Missing Feishu Webhook URL' };
    }
    const sent = await this.sendFeishuText('✅ Phasor Bot 飞书通道连通性测试成功！');
    return {
      ok: sent,
      detail: sent ? 'Feishu webhook delivered' : 'Failed to deliver to Feishu webhook'
    };
  }
}
