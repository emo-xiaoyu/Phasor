import crypto from 'node:crypto';
import fs from 'node:fs';
import { type AdapterProviderConfig, buildAgentApiKeyEnv, getAdapter } from '@phasor/adapters';
import {
  appendBotGroupMemoryBullet,
  appendBotMemoryBullet,
  buildGroupContextWindow,
  buildGroupTurnRoleInstructions,
  deleteBotSkill,
  ensureBotWorkspaceFiles,
  extractAttachmentRefsFromText,
  extractReactionDirectives,
  formatBotSkillsPromptContext,
  formatGroupContextWindowSections,
  type GroupContextTimelineItem,
  type GroupContextWindowResult,
  type GroupParticipantSpec,
  type GroupSharedStateBoardInput,
  listBotSkills,
  listBotWorkspaceFiles,
  type PhasorStore,
  parseGroupMentions,
  planGroupCrossTalkWaves,
  planGroupTurnWaves,
  readBotGroupMemory,
  readBotPromptContextFiles,
  readBotWorkspaceFile,
  reorderRemainingWavesByMentions,
  resolveBotWorkspaceDir,
  resolveEnrichedGroupReplyQuote,
  resolveNextGroupReadCursor,
  type ResolvedGroupReplyQuote,
  toggleBotSkill,
  toggleMessageReaction,
  upsertBotSkill,
  writeBotGroupMemory,
  writeBotWorkspaceFile
} from '@phasor/core';
import type {
  AgentId,
  BotActionCard,
  BotActionKind,
  BotAutomationRule,
  BotErrorCategory,
  BotGroup,
  BotGroupPinnedDecision,
  BotGroupPresence,
  BotMessage,
  BotMessageSource,
  BotMessageStatus,
  BotMessageTraceStep,
  BotProfile,
  BotSkill,
  BotTrigger,
  BotWorkItem,
  BotWorkMode,
  BotWorkspaceFile,
  CreateBotGroupInput,
  CreateBotProfileInput,
  ExecutionMode,
  GroupReplyQuote,
  GroupTurnRole,
  Run,
  SpawnBotGroupWorktreeInput,
  Task,
  ToggleBotMessageReactionInput,
  UpdateBotGroupInput,
  UpdateBotProfileInput,
  UpsertBotSkillInput,
  WsEvent
} from '@phasor/protocol';
import type { BotRuntimeHost } from './bot.js';
import { classifyBotError } from './services/bot-error-classifier.js';
import type { BotInboxService } from './services/bot-inbox-service.js';
import type { BotJobQueue } from './services/bot-job-queue.js';

export interface BotFleetCallbacks {
  generateBriefing?: (source: BotMessageSource) => BotMessage;
  runPatrol?: (manual: boolean) => Promise<{ alertsCreated: number; summary: string }>;
  executeAction?: (input: {
    botId?: string;
    messageId?: string;
    actionId?: string;
    kind: BotActionKind;
    payload: Record<string, unknown>;
  }) => Promise<{ ok: boolean; resultText: string; taskId?: string }>;
}

export function mapAutonomyToExecutionMode(autonomy: BotProfile['autonomyLevel']): ExecutionMode {
  if (autonomy === 'suggest') return 'plan';
  if (autonomy === 'autopilot') return 'full-auto';
  return 'accept-edits';
}

export function parseMentionedBots(
  text: string,
  candidates: Array<Pick<BotProfile, 'id' | 'handle' | 'name'> & { agentId?: AgentId }>
): { mentionedIds: string[]; everyone: boolean } {
  return parseGroupMentions(
    text,
    candidates.map((c) => ({
      id: c.id,
      name: c.name,
      handle: c.handle,
      agentId: c.agentId ?? ('antigravity' as AgentId)
    }))
  );
}

const SILENT_TAG = /<phasor-silent\s*\/>/i;
const ACTION_TAG_REGEX = /<phasor-actions>([\s\S]*?)<\/phasor-actions>/gi;

const AVATAR_PRESETS = [
  'prism-fox',
  'cyber-owl',
  'jade-whale',
  'coral-cat',
  'amber-lynx',
  'violet-koi'
];
const AVATAR_ACCENTS: Array<BotProfile['avatar']['accent']> = [
  'sky',
  'violet',
  'sage',
  'amber',
  'rose',
  'slate'
];

function sanitizeHandle(name: string, existingHandles: Set<string>): string {
  const baseRaw = name
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^\p{L}\p{N}_-]/gu, '');
  const base = baseRaw || 'bot';
  if (!existingHandles.has(base)) return base;
  let i = 2;
  while (existingHandles.has(`${base}-${i}`)) i += 1;
  return `${base}-${i}`;
}

function createDefaultAutomations(): BotAutomationRule[] {
  return [
    {
      id: `auto-patrol-${crypto.randomUUID().slice(0, 6)}`,
      kind: 'patrol',
      name: '巡视',
      enabled: true,
      intervalSec: 3600,
      cronExpr: null,
      prompt: '巡视当前工作区待办、失败任务与审批卡点，如有需要用户关注的变化则汇报。',
      lastRunAt: null,
      maxRunsPerDay: 24
    },
    {
      id: `auto-memory-${crypto.randomUUID().slice(0, 6)}`,
      kind: 'memory_tidy',
      name: '整理记忆',
      enabled: true,
      intervalSec: 86400,
      cronExpr: null,
      prompt:
        '整理近期对话中的用户偏好、项目约定与关键结论，沉淀到 MEMORY.md 与 memory/preferences.md。',
      lastRunAt: null,
      maxRunsPerDay: 4
    }
  ];
}

export class BotFleetService {
  private readonly busyBots = new Set<string>();
  private readonly botControllers = new Map<string, AbortController>();
  private readonly groupControllers = new Map<string, Set<AbortController>>();
  private readonly cancelledGroups = new Set<string>();
  private readonly botQueues = new Map<string, Promise<void>>();
  private readonly activeGroupRounds = new Map<
    string,
    {
      roundId: string;
      cancelled: boolean;
      phase: BotGroupPresence['phase'];
      speaking: Map<
        string,
        {
          botId: string;
          name: string;
          agentId: AgentId;
          turnRole: GroupTurnRole;
          activity: string;
        }
      >;
      listening: Array<{
        botId: string;
        name: string;
        agentId: AgentId;
        nextRole: GroupTurnRole;
      }>;
    }
  >();
  private readonly groupMessageQueues = new Map<
    string,
    Array<{
      id: string;
      content: string;
      source: BotMessageSource;
      defaultReplyBotId?: string | null;
      repoPath?: string;
      replyToMessageId?: string | null;
      replyQuote?: GroupReplyQuote | null;
      createdAt: string;
    }>
  >();
  private automationTimer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly host: BotRuntimeHost,
    private readonly store: PhasorStore,
    private readonly dataDir: string,
    private readonly broadcast: (evt: WsEvent) => void,
    private readonly onStatusChanged: () => void,
    private readonly parseAndAttachActions: (text: string) => {
      cleanText: string;
      actions: BotActionCard[];
    },
    private readonly jobQueue?: BotJobQueue,
    private readonly inbox?: BotInboxService,
    private readonly callbacks?: BotFleetCallbacks
  ) {
    this.ensureInitialProfiles();
    if (this.inbox) {
      this.inbox.bindDecisionHandler((item, decision) => this.handleInboxDecision(item, decision));
    }
    this.startAutomationTicker();
  }

  private async handleInboxDecision(
    item: import('@phasor/protocol').BotInboxItem,
    decision: string
  ): Promise<{ relatedTaskId?: string | null; note?: string } | undefined> {
    const bot = this.store.getBotProfile(item.botId);
    const meta = item.metadata ?? {};

    if (decision === 'apply_memory') {
      if (!bot) return { note: 'Bot 不存在，跳过写入' };
      const relPath = typeof meta.targetRelPath === 'string' ? meta.targetRelPath : '';
      const content = typeof meta.appendedContent === 'string' ? meta.appendedContent : '';
      if (!relPath || !content) return { note: '缺少记忆提案内容' };
      appendBotMemoryBullet(bot.workspaceDir, content, relPath);
      return { note: `已写入 ${relPath}` };
    }

    if (decision === 'discard_memory') {
      return { note: '已忽略本次记忆更新提案' };
    }

    if (decision === 'spawn_worker') {
      const failedTaskId =
        typeof meta.failedTaskId === 'string' ? meta.failedTaskId : item.relatedTaskId;
      const failedTask = failedTaskId ? this.host.getTask(failedTaskId) : undefined;
      const repoPath =
        (typeof meta.repoPath === 'string' && meta.repoPath) ||
        failedTask?.repoPath ||
        bot?.boundProjectPath ||
        process.cwd();
      const diagnosis = typeof meta.diagnosis === 'string' ? meta.diagnosis : item.detail;
      const settings = this.store.getSettings();
      const workerTitle = failedTask
        ? `修复失败任务：${failedTask.title}`
        : `隔离 Worker 修复：${item.title}`;
      const workerPrompt = [
        `请针对以下异常在独立 Worktree 中进行根因定位、修复并运行验证测试：`,
        diagnosis,
        failedTask?.description ? `\n原任务描述：${failedTask.description}` : ''
      ]
        .filter(Boolean)
        .join('\n');

      const created = this.host.createTask({
        title: workerTitle,
        description: workerPrompt,
        repoPath,
        useWorktree: true,
        activeAgentId: bot?.agentId ?? settings.bot.agentId,
        activeProfileId: bot?.profileId ?? null,
        activeModel: bot?.model ?? null,
        executionMode: settings.permissions.defaultExecutionMode,
        reasoningEffort: bot?.reasoningEffort ?? 'medium',
        previewUrl: null,
        tags: ['bot-worker', 'auto-remediation']
      });
      this.host.startRun(created.id, {
        prompt: workerPrompt,
        agentId: created.activeAgentId,
        profileId: created.activeProfileId
      });
      return { relatedTaskId: created.id, note: `已创建隔离 Worktree Worker (${created.id})` };
    }

    if (decision === 'retry_task') {
      const failedTaskId =
        typeof meta.failedTaskId === 'string' ? meta.failedTaskId : item.relatedTaskId;
      if (!failedTaskId) return { note: '未关联待重试任务' };
      const task = this.host.getTask(failedTaskId);
      if (!task) return { note: '原任务不存在' };
      const lastRun = this.host.listRuns(failedTaskId).slice(-1)[0];
      this.host.startRun(failedTaskId, {
        prompt: lastRun?.prompt || task.description || 'Retry failed task and fix the root cause.'
      });
      return { relatedTaskId: failedTaskId, note: `已重新启动任务「${task.title}」` };
    }
  }

  dispose(): void {
    if (this.automationTimer) {
      clearInterval(this.automationTimer);
      this.automationTimer = null;
    }
    for (const ctrl of this.botControllers.values()) {
      ctrl.abort();
    }
    for (const set of this.groupControllers.values()) {
      for (const ctrl of set) ctrl.abort();
    }
    this.botControllers.clear();
    this.groupControllers.clear();
    this.cancelledGroups.clear();
    this.busyBots.clear();
  }

  getBusyBotIds(): string[] {
    return Array.from(this.busyBots);
  }

  private ensureInitialProfiles(): void {
    const existing = this.store.listBotProfiles();
    if (existing.length > 0) {
      for (const p of existing) {
        const ws = p.workspaceDir || resolveBotWorkspaceDir(this.dataDir, p.id);
        ensureBotWorkspaceFiles(ws, p);
        if (ws !== p.workspaceDir) {
          this.store.upsertBotProfile({ ...p, workspaceDir: ws });
        }
      }
      return;
    }

    // Smoothly migrate legacy single-bot config into default-bot profile
    const legacy = this.store.getSettings().bot;
    const now = new Date().toISOString();
    const ws = resolveBotWorkspaceDir(this.dataDir, 'default-bot');
    const profile: BotProfile = {
      id: 'default-bot',
      handle: sanitizeHandle(legacy.name || 'phasor', new Set()),
      name: legacy.name || 'Phasor Bot',
      avatar: { preset: 'prism-fox', accent: 'sky', customUrl: null },
      agentId: legacy.agentId || 'antigravity',
      profileId: null,
      model: legacy.model ?? null,
      reasoningEffort: 'medium',
      personaStyle: legacy.personaStyle || 'chief-of-staff',
      roleSummary: '默认多 Agent 调度官与研发助理',
      customInstruction: legacy.customInstruction || '',
      autonomyLevel: legacy.autonomyLevel || 'assist',
      enabled: true,
      skillScope: 'inherit',
      boundProjectPath: null,
      connectors: [],
      notifications: { muted: false, onApproval: true, onComplete: true, onFailure: true },
      workspaceDir: ws,
      sessionIds: {},
      automations: createDefaultAutomations(),
      im: { ...legacy.im },
      bootstrapState: 'ready',
      lastError: null,
      archived: false,
      createdAt: now,
      updatedAt: now
    };
    ensureBotWorkspaceFiles(ws, profile, this.store.listBotMemories());
    this.store.upsertBotProfile(profile);
  }

  private startAutomationTicker(): void {
    if (this.automationTimer) clearInterval(this.automationTimer);
    this.automationTimer = setInterval(() => {
      void this.tickAutomations().catch(() => {});
    }, 60_000);
    this.automationTimer.unref?.();
  }

  private async tickAutomations(): Promise<void> {
    if (!this.store.getSettings().bot.enabled) return;
    const now = Date.now();
    for (const bot of this.store.listBotProfiles()) {
      if (bot.archived || !bot.enabled || bot.bootstrapState !== 'ready') continue;
      for (const rule of bot.automations) {
        if (!rule.enabled || !rule.intervalSec) continue;
        const last = rule.lastRunAt ? Date.parse(rule.lastRunAt) : 0;
        if (now - last >= rule.intervalSec * 1000) {
          void this.runBotAutomation(bot.id, rule.id).catch(() => {});
        }
      }
    }
  }

  private sanitizeProfile(profile: BotProfile): BotProfile {
    if (!profile.im) return profile;
    return {
      ...profile,
      im: {
        ...profile.im,
        telegramBotToken: profile.im.telegramBotToken ? '••••••••' : '',
        feishuAppSecret: profile.im.feishuAppSecret ? '••••••••' : '',
        feishuVerificationToken: profile.im.feishuVerificationToken ? '••••••••' : ''
      }
    };
  }

  listProfiles(): BotProfile[] {
    return this.store.listBotProfiles().map((p) => this.sanitizeProfile(p));
  }

  getProfile(id: string): BotProfile | undefined {
    const p = this.store.getBotProfile(id);
    return p ? this.sanitizeProfile(p) : undefined;
  }

  createProfile(input: CreateBotProfileInput): BotProfile {
    const existing = this.store.listBotProfiles();
    const existingHandles = new Set(existing.map((b) => b.handle.toLowerCase()));
    const id = `bot-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    const ws = resolveBotWorkspaceDir(this.dataDir, id);
    const idx = existing.length;

    const profile: BotProfile = {
      id,
      handle: input.handle?.trim()
        ? sanitizeHandle(input.handle, existingHandles)
        : sanitizeHandle(input.name, existingHandles),
      name: input.name.trim(),
      avatar: {
        preset: input.avatar?.preset || AVATAR_PRESETS[idx % AVATAR_PRESETS.length],
        accent: input.avatar?.accent || AVATAR_ACCENTS[idx % AVATAR_ACCENTS.length],
        customUrl: input.avatar?.customUrl ?? null
      },
      agentId: input.agentId,
      profileId: input.profileId ?? null,
      model: input.model ?? null,
      reasoningEffort: input.reasoningEffort ?? 'medium',
      preferredTransport: input.preferredTransport,
      personaStyle: input.personaStyle ?? 'chief-of-staff',
      roleSummary: input.roleSummary?.trim() || '',
      customInstruction: input.customInstruction?.trim() || '',
      autonomyLevel: input.autonomyLevel ?? 'assist',
      enabled: true,
      skillScope: input.skillScope ?? 'inherit',
      boundProjectPath: input.boundProjectPath ?? null,
      connectors: input.connectors ?? [],
      notifications: { muted: false, onApproval: true, onComplete: true, onFailure: true },
      workspaceDir: ws,
      sessionIds: {},
      automations: createDefaultAutomations(),
      im: {
        telegramEnabled: false,
        telegramBotToken: '',
        telegramAllowedChatId: '',
        feishuEnabled: false,
        feishuLongConnectionEnabled: true,
        feishuWebhookUrl: '',
        feishuAppId: '',
        feishuAppSecret: '',
        feishuVerificationToken: '',
        feishuChatId: '',
        syncDesktopAndIm: true
      },
      bootstrapState: input.runBootstrap ? 'creating' : 'ready',
      lastError: null,
      archived: false,
      createdAt: now,
      updatedAt: now
    };

    ensureBotWorkspaceFiles(ws, profile);
    this.store.upsertBotProfile(profile);
    const sanitized = this.sanitizeProfile(profile);
    this.broadcast({ event: 'bot.profile.updated', payload: sanitized });
    this.onStatusChanged();

    if (input.runBootstrap) {
      void this.runBootstrapSequence(profile.id);
    }

    return sanitized;
  }

  updateProfile(id: string, patch: UpdateBotProfileInput): BotProfile | null {
    const cur = this.store.getBotProfile(id);
    if (!cur) return null;

    const engineOrProfileChanged =
      (patch.agentId !== undefined && patch.agentId !== cur.agentId) ||
      (patch.profileId !== undefined && (patch.profileId ?? null) !== (cur.profileId ?? null));

    const updated: BotProfile = {
      ...cur,
      ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
      ...(patch.handle !== undefined ? { handle: patch.handle.trim() } : {}),
      ...(patch.avatar ? { avatar: { ...cur.avatar, ...patch.avatar } } : {}),
      ...(patch.agentId !== undefined ? { agentId: patch.agentId } : {}),
      ...(patch.profileId !== undefined ? { profileId: patch.profileId } : {}),
      ...(engineOrProfileChanged ? { sessionIds: {} } : {}),
      ...(patch.model !== undefined ? { model: patch.model } : {}),
      ...(patch.reasoningEffort !== undefined ? { reasoningEffort: patch.reasoningEffort } : {}),
      ...(patch.preferredTransport !== undefined
        ? { preferredTransport: patch.preferredTransport }
        : {}),
      ...(patch.personaStyle !== undefined ? { personaStyle: patch.personaStyle } : {}),
      ...(patch.roleSummary !== undefined ? { roleSummary: patch.roleSummary } : {}),
      ...(patch.customInstruction !== undefined
        ? { customInstruction: patch.customInstruction }
        : {}),
      ...(patch.autonomyLevel !== undefined ? { autonomyLevel: patch.autonomyLevel } : {}),
      ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
      ...(patch.skillScope !== undefined ? { skillScope: patch.skillScope } : {}),
      ...(patch.boundProjectPath !== undefined ? { boundProjectPath: patch.boundProjectPath } : {}),
      ...(patch.connectors !== undefined ? { connectors: patch.connectors } : {}),
      ...(patch.notifications
        ? { notifications: { ...cur.notifications, ...patch.notifications } }
        : {}),
      ...(patch.automations !== undefined ? { automations: patch.automations } : {}),
      ...(patch.im
        ? {
            im: {
              ...cur.im,
              ...patch.im,
              telegramBotToken:
                patch.im.telegramBotToken === '••••••••'
                  ? (cur.im?.telegramBotToken ?? '')
                  : (patch.im.telegramBotToken ?? cur.im?.telegramBotToken ?? ''),
              feishuAppSecret:
                patch.im.feishuAppSecret === '••••••••'
                  ? (cur.im?.feishuAppSecret ?? '')
                  : (patch.im.feishuAppSecret ?? cur.im?.feishuAppSecret ?? ''),
              feishuVerificationToken:
                patch.im.feishuVerificationToken === '••••••••'
                  ? (cur.im?.feishuVerificationToken ?? '')
                  : (patch.im.feishuVerificationToken ?? cur.im?.feishuVerificationToken ?? '')
            }
          }
        : {}),
      ...(patch.archived !== undefined ? { archived: patch.archived } : {}),
      updatedAt: new Date().toISOString()
    };

    this.store.upsertBotProfile(updated);
    const sanitized = this.sanitizeProfile(updated);
    this.broadcast({ event: 'bot.profile.updated', payload: sanitized });
    this.onStatusChanged();
    return sanitized;
  }

  deleteProfile(id: string): boolean {
    this.cancelBot(id);
    const ok = this.store.deleteBotProfile(id);
    if (ok) {
      this.broadcast({ event: 'bot.profile.deleted', payload: { id } });
      this.onStatusChanged();
    }
    return ok;
  }

  async retryBootstrap(id: string): Promise<BotProfile | null> {
    const cur = this.store.getBotProfile(id);
    if (!cur) return null;
    await this.runBootstrapSequence(id);
    const after = this.store.getBotProfile(id);
    return after ? this.sanitizeProfile(after) : null;
  }

  private updateBootstrapState(
    id: string,
    state: BotProfile['bootstrapState'],
    lastError: string | null = null
  ): void {
    const cur = this.store.getBotProfile(id);
    if (!cur) return;
    const next: BotProfile = {
      ...cur,
      bootstrapState: state,
      lastError,
      updatedAt: new Date().toISOString()
    };
    this.store.upsertBotProfile(next);
    this.broadcast({ event: 'bot.profile.updated', payload: this.sanitizeProfile(next) });
  }

  private async runBootstrapSequence(botId: string): Promise<void> {
    const bot = this.store.getBotProfile(botId);
    if (!bot) return;

    try {
      this.updateBootstrapState(botId, 'creating', null);
      ensureBotWorkspaceFiles(bot.workspaceDir, bot);

      this.updateBootstrapState(botId, 'starting', null);
      const detected = await this.host.detectAgents(false);
      const engine = detected.find((a) => a.id === bot.agentId);

      this.updateBootstrapState(botId, 'bootstrapping', null);

      const greetingPrompt = [
        `你是新创建的专属助理「${bot.name}」（@${bot.handle}）。`,
        bot.roleSummary ? `你的职责定位：${bot.roleSummary}` : '',
        '请用 2-3 句自然简洁的中文向主人打个招呼，说明你的角色与擅长方向，并询问今天想先从哪件事开始。不要输出代码块或长篇模板。'
      ]
        .filter(Boolean)
        .join('\n');

      if (engine?.available && engine.id !== 'simulator') {
        const res = await this.invokeBotTurn(bot, {
          channelKind: 'direct',
          channelId: bot.id,
          prompt: greetingPrompt,
          source: 'desktop',
          hopDepth: 0
        });
        if (!res.ok) {
          this.updateBootstrapState(botId, 'failed', res.error || `${bot.agentId} 响应失败`);
          return;
        }
      } else {
        this.appendChannelMessage({
          channelKind: 'direct',
          channelId: bot.id,
          role: 'assistant',
          senderKind: 'bot',
          senderBotId: bot.id,
          senderName: bot.name,
          source: 'desktop',
          content: `你好！我是 **${bot.name}**（\`@${bot.handle}\`）${bot.roleSummary ? `，负责${bot.roleSummary}` : ''}。我已经准备好为你工作了，想让我先从哪件事开始？`
        });
      }

      this.updateBootstrapState(botId, 'ready', null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.updateBootstrapState(botId, 'failed', msg);
    }
  }

  // --- Workspace Files ---
  listFiles(botId: string): BotWorkspaceFile[] {
    const bot = this.store.getBotProfile(botId);
    if (!bot) throw new Error('Bot not found');
    ensureBotWorkspaceFiles(bot.workspaceDir, bot);
    return listBotWorkspaceFiles(bot.workspaceDir);
  }

  readFile(botId: string, relPath: string): BotWorkspaceFile {
    const bot = this.store.getBotProfile(botId);
    if (!bot) throw new Error('Bot not found');
    return readBotWorkspaceFile(bot.workspaceDir, relPath);
  }

  writeFile(botId: string, relPath: string, content: string): BotWorkspaceFile {
    const bot = this.store.getBotProfile(botId);
    if (!bot) throw new Error('Bot not found');
    return writeBotWorkspaceFile(bot.workspaceDir, relPath, content);
  }

  // --- Per-Bot Exclusive Skills ---
  listSkills(botId: string): BotSkill[] {
    const bot = this.store.getBotProfile(botId);
    if (!bot) throw new Error('Bot not found');
    ensureBotWorkspaceFiles(bot.workspaceDir, bot);
    return listBotSkills(bot.workspaceDir);
  }

  upsertSkill(botId: string, input: UpsertBotSkillInput): BotSkill {
    const bot = this.store.getBotProfile(botId);
    if (!bot) throw new Error('Bot not found');
    ensureBotWorkspaceFiles(bot.workspaceDir, bot);
    const skill = upsertBotSkill(bot.workspaceDir, input);
    this.broadcast({
      event: 'bot.profile.updated',
      payload: this.sanitizeProfile({ ...bot, updatedAt: new Date().toISOString() })
    });
    return skill;
  }

  toggleSkill(botId: string, slug: string, enabled: boolean): BotSkill | null {
    const bot = this.store.getBotProfile(botId);
    if (!bot) throw new Error('Bot not found');
    const updated = toggleBotSkill(bot.workspaceDir, slug, enabled);
    if (updated) {
      this.broadcast({
        event: 'bot.profile.updated',
        payload: this.sanitizeProfile({ ...bot, updatedAt: new Date().toISOString() })
      });
    }
    return updated;
  }

  deleteSkill(botId: string, slug: string): boolean {
    const bot = this.store.getBotProfile(botId);
    if (!bot) throw new Error('Bot not found');
    const ok = deleteBotSkill(bot.workspaceDir, slug);
    if (ok) {
      this.broadcast({
        event: 'bot.profile.updated',
        payload: this.sanitizeProfile({ ...bot, updatedAt: new Date().toISOString() })
      });
    }
    return ok;
  }

  // --- Groups ---
  listGroups(): BotGroup[] {
    return this.store.listBotGroups();
  }

  createGroup(input: CreateBotGroupInput): BotGroup {
    const validMembers = input.memberBotIds.filter((id) => Boolean(this.store.getBotProfile(id)));
    if (validMembers.length === 0) {
      throw new Error('At least one valid bot member is required');
    }
    const now = new Date().toISOString();
    const group: BotGroup = {
      id: `grp-${crypto.randomUUID().slice(0, 8)}`,
      name: input.name.trim(),
      description: input.description?.trim() || '',
      memberBotIds: validMembers,
      defaultReplyBotId:
        input.defaultReplyBotId && validMembers.includes(input.defaultReplyBotId)
          ? input.defaultReplyBotId
          : validMembers[0],
      turnPolicy: input.turnPolicy ?? 'roundtable',
      roundMode: input.roundMode ?? 'parallel_burst',
      banterMode: input.banterMode ?? 'smart_pick',
      rotationCursor: 0,
      pinnedDecisions: [],
      maxBotHops: input.maxBotHops ?? 2,
      boundProjectPath: input.boundProjectPath ?? null,
      systemPrompt: input.systemPrompt?.trim() || '',
      autoSynthesize: input.autoSynthesize ?? false,
      readCursors: {},
      archived: false,
      createdAt: now,
      updatedAt: now
    };
    this.store.upsertBotGroup(group);
    this.broadcast({ event: 'bot.group.updated', payload: group });
    const memberNames = validMembers
      .map((mid) => this.store.getBotProfile(mid)?.name)
      .filter((n): n is string => Boolean(n));
    if (memberNames.length > 0) {
      this.appendChannelMessage({
        channelKind: 'group',
        channelId: group.id,
        role: 'assistant',
        senderKind: 'system',
        senderBotId: null,
        senderName: 'System',
        source: 'desktop',
        content: `${memberNames.join('、')} 加入了群聊`
      });
    }
    this.onStatusChanged();
    return group;
  }

  updateGroup(id: string, patch: UpdateBotGroupInput): BotGroup | null {
    const cur = this.store.getBotGroup(id);
    if (!cur) return null;
    const nextMembers = patch.memberBotIds
      ? patch.memberBotIds.filter((mid) => Boolean(this.store.getBotProfile(mid)))
      : cur.memberBotIds;
    if (nextMembers.length === 0) return null;

    const nextDefault =
      patch.defaultReplyBotId !== undefined
        ? patch.defaultReplyBotId && nextMembers.includes(patch.defaultReplyBotId)
          ? patch.defaultReplyBotId
          : nextMembers[0]
        : cur.defaultReplyBotId && nextMembers.includes(cur.defaultReplyBotId)
          ? cur.defaultReplyBotId
          : nextMembers[0];

    const nextMemberSet = new Set(nextMembers);
    const cleanedReadCursors: Record<string, string> = {};
    for (const [bid, cid] of Object.entries(cur.readCursors ?? {})) {
      if (nextMemberSet.has(bid)) {
        cleanedReadCursors[bid] = cid;
      }
    }

    const updated: BotGroup = {
      ...cur,
      ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
      ...(patch.description !== undefined ? { description: patch.description } : {}),
      memberBotIds: nextMembers,
      defaultReplyBotId: nextDefault,
      readCursors: cleanedReadCursors,
      ...(patch.turnPolicy !== undefined ? { turnPolicy: patch.turnPolicy } : {}),
      ...(patch.roundMode !== undefined ? { roundMode: patch.roundMode } : {}),
      ...(patch.banterMode !== undefined ? { banterMode: patch.banterMode } : {}),
      ...(patch.rotationCursor !== undefined ? { rotationCursor: patch.rotationCursor } : {}),
      ...(patch.pinnedDecisions !== undefined ? { pinnedDecisions: patch.pinnedDecisions } : {}),
      ...(patch.maxBotHops !== undefined ? { maxBotHops: patch.maxBotHops } : {}),
      ...(patch.boundProjectPath !== undefined ? { boundProjectPath: patch.boundProjectPath } : {}),
      ...(patch.systemPrompt !== undefined ? { systemPrompt: patch.systemPrompt } : {}),
      ...(patch.autoSynthesize !== undefined ? { autoSynthesize: patch.autoSynthesize } : {}),
      ...(patch.archived !== undefined ? { archived: patch.archived } : {}),
      updatedAt: new Date().toISOString()
    };
    this.store.upsertBotGroup(updated);
    this.broadcast({ event: 'bot.group.updated', payload: updated });
    if (patch.memberBotIds) {
      const addedBotNames = nextMembers
        .filter((mid) => !cur.memberBotIds.includes(mid))
        .map((mid) => this.store.getBotProfile(mid)?.name)
        .filter((n): n is string => Boolean(n));
      const removedBotNames = cur.memberBotIds
        .filter((mid) => !nextMembers.includes(mid))
        .map((mid) => this.store.getBotProfile(mid)?.name)
        .filter((n): n is string => Boolean(n));
      if (addedBotNames.length > 0) {
        this.appendChannelMessage({
          channelKind: 'group',
          channelId: updated.id,
          role: 'assistant',
          senderKind: 'system',
          senderBotId: null,
          senderName: 'System',
          source: 'desktop',
          content: `${addedBotNames.join('、')} 加入了群聊`
        });
      }
      if (removedBotNames.length > 0) {
        this.appendChannelMessage({
          channelKind: 'group',
          channelId: updated.id,
          role: 'assistant',
          senderKind: 'system',
          senderBotId: null,
          senderName: 'System',
          source: 'desktop',
          content: `${removedBotNames.join('、')} 退出了群聊`
        });
      }
    }
    this.onStatusChanged();
    return updated;
  }

  deleteGroup(id: string): boolean {
    this.cancelGroup(id);
    const ok = this.store.deleteBotGroup(id);
    if (ok) {
      this.broadcast({ event: 'bot.group.deleted', payload: { id } });
      this.onStatusChanged();
    }
    return ok;
  }

  resetChannelSessions(channelKind?: 'direct' | 'group', channelId?: string): void {
    const now = new Date().toISOString();
    if (!channelKind || !channelId) {
      for (const bot of this.store.listBotProfiles()) {
        if (Object.keys(bot.sessionIds ?? {}).length > 0) {
          this.store.upsertBotProfile({ ...bot, sessionIds: {}, updatedAt: now });
        }
      }
      for (const grp of this.store.listBotGroups()) {
        if (Object.keys(grp.readCursors ?? {}).length > 0) {
          const next = { ...grp, readCursors: {}, updatedAt: now };
          this.store.upsertBotGroup(next);
          this.broadcast({ event: 'bot.group.updated', payload: next });
        }
      }
      return;
    }

    const sessionKey = `${channelKind}:${channelId}`;
    if (channelKind === 'direct') {
      const bot = this.store.getBotProfile(channelId);
      if (bot?.sessionIds?.[sessionKey]) {
        const nextSessions = { ...bot.sessionIds };
        delete nextSessions[sessionKey];
        this.store.upsertBotProfile({ ...bot, sessionIds: nextSessions, updatedAt: now });
      }
      return;
    }

    const group = this.store.getBotGroup(channelId);
    if (group) {
      const nextGroup: BotGroup = { ...group, readCursors: {}, updatedAt: now };
      this.store.upsertBotGroup(nextGroup);
      this.broadcast({ event: 'bot.group.updated', payload: nextGroup });
      for (const memberId of group.memberBotIds) {
        const bot = this.store.getBotProfile(memberId);
        if (bot?.sessionIds?.[sessionKey]) {
          const nextSessions = { ...bot.sessionIds };
          delete nextSessions[sessionKey];
          this.store.upsertBotProfile({ ...bot, sessionIds: nextSessions, updatedAt: now });
        }
      }
    }
  }

  // --- Work Items ---
  listWorkItems(): BotWorkItem[] {
    return this.store.listBotWorkItems();
  }

  private upsertWorkItem(item: BotWorkItem): BotWorkItem {
    this.store.upsertBotWorkItem(item);
    this.broadcast({ event: 'bot.item.updated', payload: item });
    return item;
  }

  // --- Messaging & Routing ---
  private appendChannelMessage(input: {
    channelKind: 'direct' | 'group';
    channelId: string;
    role: BotMessage['role'];
    senderKind: BotMessage['senderKind'];
    senderBotId: string | null;
    senderName: string | null;
    mentionedBotIds?: string[];
    hopDepth?: number;
    source: BotMessageSource;
    content: string;
    streaming?: boolean;
    status?: BotMessageStatus;
    engineId?: AgentId | null;
    modelId?: string | null;
    durationMs?: number | null;
    errorSummary?: string | null;
    errorDetail?: string | null;
    errorCategory?: BotErrorCategory | null;
    thinking?: string;
    trace?: BotMessageTraceStep[];
    replyToMessageId?: string | null;
    replyQuote?: GroupReplyQuote | null;
    turnRole?: GroupTurnRole | null;
    roundId?: string | null;
    reactions?: BotMessage['reactions'];
    spawnedTaskId?: string | null;
    actions?: BotActionCard[];
    relatedTaskIds?: string[];
  }): BotMessage {
    const msg: BotMessage = {
      id: crypto.randomUUID(),
      channelKind: input.channelKind,
      channelId: input.channelId,
      role: input.role,
      senderKind: input.senderKind,
      senderBotId: input.senderBotId,
      senderName: input.senderName,
      mentionedBotIds: input.mentionedBotIds ?? [],
      hopDepth: input.hopDepth ?? 0,
      source: input.source,
      content: input.content,
      streaming: Boolean(input.streaming),
      status: input.status ?? (input.streaming ? 'streaming' : 'done'),
      engineId: input.engineId ?? null,
      modelId: input.modelId ?? null,
      durationMs: input.durationMs ?? null,
      errorSummary: input.errorSummary ?? null,
      errorDetail: input.errorDetail ?? null,
      errorCategory: input.errorCategory ?? null,
      thinking: input.thinking ?? '',
      trace: input.trace ?? [],
      replyToMessageId: input.replyToMessageId ?? null,
      replyQuote: input.replyQuote ?? null,
      turnRole: input.turnRole ?? null,
      roundId: input.roundId ?? null,
      reactions: input.reactions ?? [],
      spawnedTaskId: input.spawnedTaskId ?? null,
      actions: input.actions ?? [],
      relatedTaskIds: input.relatedTaskIds ?? [],
      createdAt: new Date().toISOString()
    };
    this.store.upsertBotMessage(msg);
    this.broadcast({ event: 'bot.message', payload: msg });
    this.onStatusChanged();
    return msg;
  }

  private async tryHandleFastSlashCommand(
    text: string,
    ctx: {
      channelKind: 'direct' | 'group';
      channelId: string;
      bot: BotProfile;
      source: BotMessageSource;
      replyToMessageId: string;
    }
  ): Promise<BotMessage | null> {
    // 1. /reset or /clear -> reset active CLI session(s) cleanly
    if (/^\/(?:reset|new|fresh)\b/i.test(text)) {
      this.resetChannelSessions(ctx.channelKind, ctx.channelId);
      return this.appendChannelMessage({
        channelKind: ctx.channelKind,
        channelId: ctx.channelId,
        role: 'assistant',
        senderKind: 'bot',
        senderBotId: ctx.bot.id,
        senderName: ctx.bot.name,
        source: ctx.source,
        engineId: ctx.bot.agentId,
        modelId: ctx.bot.model,
        replyToMessageId: ctx.replyToMessageId,
        content: '已重置当前会话上下文，接下来的对话将从全新上下文开始。'
      });
    }

    // 2a. /remember-group <text> or 群记住：... -> shared group memory & pinned decision
    const groupMemMatch =
      ctx.channelKind === 'group'
        ? (text.match(/^\/remember-group\s+(.+)$/i) ??
          text.match(/^(?:群记住|群记忆|群共识|群规范)\s*[:：]\s*(.+)$/i))
        : null;
    if (groupMemMatch?.[1] && ctx.channelKind === 'group') {
      const bullet = groupMemMatch[1].trim();
      this.pinGroupDecision(ctx.channelId, {
        content: bullet,
        sourceMessageId: ctx.replyToMessageId,
        authorName: 'You'
      });
      return this.appendChannelMessage({
        channelKind: 'group',
        channelId: ctx.channelId,
        role: 'assistant',
        senderKind: 'bot',
        senderBotId: ctx.bot.id,
        senderName: ctx.bot.name,
        source: ctx.source,
        engineId: ctx.bot.agentId,
        modelId: ctx.bot.model,
        replyToMessageId: ctx.replyToMessageId,
        content: `📌 已将这条共识写入本群共享记忆（\`GROUP_MEMORY.md\` 与置顶共识栏）：\n> ${bullet}`
      });
    }

    // 2b. /remember <text> or 记住：...
    const memMatch =
      text.match(/^\/remember\s+(.+)$/i) ??
      text.match(/^(?:记住|记忆|偏好|规范|remember)\s*[:：]\s*(.+)$/i);
    if (memMatch?.[1]) {
      const bullet = memMatch[1].trim();
      appendBotMemoryBullet(ctx.bot.workspaceDir, bullet, 'memory/preferences.md');
      appendBotMemoryBullet(ctx.bot.workspaceDir, bullet, 'MEMORY.md');
      return this.appendChannelMessage({
        channelKind: ctx.channelKind,
        channelId: ctx.channelId,
        role: 'assistant',
        senderKind: 'bot',
        senderBotId: ctx.bot.id,
        senderName: ctx.bot.name,
        source: ctx.source,
        engineId: ctx.bot.agentId,
        modelId: ctx.bot.model,
        replyToMessageId: ctx.replyToMessageId,
        content: `已将这条偏好写入记忆文件（\`MEMORY.md\` 与 \`memory/preferences.md\`）：\n> ${bullet}`
      });
    }

    // 3. /brief or /status
    if (/^\/(?:brief|status)\b/i.test(text) && this.callbacks?.generateBriefing) {
      const briefing = this.callbacks.generateBriefing(
        ctx.source === 'desktop' ? 'briefing' : ctx.source
      );
      if (ctx.channelKind === 'direct' && ctx.channelId === 'default-bot') {
        return briefing;
      }
      return this.appendChannelMessage({
        channelKind: ctx.channelKind,
        channelId: ctx.channelId,
        role: 'briefing',
        senderKind: 'bot',
        senderBotId: ctx.bot.id,
        senderName: ctx.bot.name,
        source: 'briefing',
        engineId: ctx.bot.agentId,
        modelId: ctx.bot.model,
        replyToMessageId: ctx.replyToMessageId,
        content: briefing.content,
        actions: briefing.actions,
        relatedTaskIds: briefing.relatedTaskIds
      });
    }

    // 4. /patrol
    if (/^\/patrol\b/i.test(text) && this.callbacks?.runPatrol) {
      const res = await this.callbacks.runPatrol(true);
      return this.appendChannelMessage({
        channelKind: ctx.channelKind,
        channelId: ctx.channelId,
        role: 'assistant',
        senderKind: 'bot',
        senderBotId: ctx.bot.id,
        senderName: ctx.bot.name,
        source: 'patrol',
        engineId: ctx.bot.agentId,
        modelId: ctx.bot.model,
        replyToMessageId: ctx.replyToMessageId,
        content: res.summary
      });
    }

    // 5. /approve or /reject
    if (/^\/(?:approve|reject)\b/i.test(text) && this.callbacks?.executeAction) {
      const approve = /^\/approve\b/i.test(text);
      const pending = this.host.listApprovals();
      if (pending.length === 0) {
        return this.appendChannelMessage({
          channelKind: ctx.channelKind,
          channelId: ctx.channelId,
          role: 'assistant',
          senderKind: 'bot',
          senderBotId: ctx.bot.id,
          senderName: ctx.bot.name,
          source: ctx.source,
          replyToMessageId: ctx.replyToMessageId,
          content: '当前没有待审批的请求。'
        });
      }
      const target = pending[0];
      const res = await this.callbacks.executeAction({
        botId: ctx.bot.id,
        kind: 'resolve_approval',
        payload: { approvalId: target.id, decision: approve ? 'allow_once' : 'reject' }
      });
      return this.appendChannelMessage({
        channelKind: ctx.channelKind,
        channelId: ctx.channelId,
        role: 'assistant',
        senderKind: 'bot',
        senderBotId: ctx.bot.id,
        senderName: ctx.bot.name,
        source: ctx.source,
        replyToMessageId: ctx.replyToMessageId,
        content: `${res.ok ? '✅' : '❌'} 已处理审批「**${target.title}**」：${res.resultText}`,
        relatedTaskIds: [target.taskId]
      });
    }

    return null;
  }

  async sendDirectMessage(
    botId: string,
    rawText: string,
    source: BotMessageSource = 'desktop',
    repoPath?: string
  ): Promise<BotMessage> {
    const bot = this.store.getBotProfile(botId);
    if (!bot) throw new Error('Bot not found');

    const text = rawText.trim();
    const userMsg = this.appendChannelMessage({
      channelKind: 'direct',
      channelId: bot.id,
      role: 'user',
      senderKind: 'user',
      senderBotId: null,
      senderName: 'You',
      source,
      content: text
    });

    const fastReply = await this.tryHandleFastSlashCommand(text, {
      channelKind: 'direct',
      channelId: bot.id,
      bot,
      source,
      replyToMessageId: userMsg.id
    });
    if (fastReply) return fastReply;

    const effectiveRepo = repoPath || bot.boundProjectPath || undefined;
    const prompt = this.buildBotTurnPrompt(bot, {
      channelKind: 'direct',
      channelId: bot.id,
      userText: text,
      repoPath: effectiveRepo
    });

    const result = await this.enqueueBotTurn(bot.id, () =>
      this.invokeBotTurn(bot, {
        channelKind: 'direct',
        channelId: bot.id,
        prompt,
        source,
        hopDepth: 0,
        repoPath: effectiveRepo,
        replyToMessageId: userMsg.id
      })
    );

    if (bot.bootstrapState !== 'ready' && result.ok) {
      this.updateBootstrapState(bot.id, 'ready', null);
    }

    return (
      result.message ??
      this.appendChannelMessage({
        channelKind: 'direct',
        channelId: bot.id,
        role: 'assistant',
        senderKind: 'bot',
        senderBotId: bot.id,
        senderName: bot.name,
        source,
        engineId: bot.agentId,
        modelId: bot.model,
        status: result.ok ? 'done' : 'failed',
        errorSummary: result.error ?? null,
        replyToMessageId: userMsg.id,
        content: result.error ? '' : '已完成。'
      })
    );
  }

  getGroupPresence(groupId: string): BotGroupPresence {
    const state = this.activeGroupRounds.get(groupId);
    const queued = this.groupMessageQueues.get(groupId) ?? [];
    if (!state || state.cancelled) {
      return {
        groupId,
        activeRoundId: null,
        phase: 'idle',
        speakingBots: [],
        listeningBots: [],
        queuedMessages: queued.map((q) => ({
          id: q.id,
          content: q.content,
          createdAt: q.createdAt
        }))
      };
    }
    return {
      groupId,
      activeRoundId: state.roundId,
      phase: state.phase,
      speakingBots: Array.from(state.speaking.values()),
      listeningBots: state.listening,
      queuedMessages: queued.map((q) => ({
        id: q.id,
        content: q.content,
        createdAt: q.createdAt
      }))
    };
  }

  listGroupPresences(): Record<string, BotGroupPresence> {
    const out: Record<string, BotGroupPresence> = {};
    for (const grp of this.store.listBotGroups()) {
      out[grp.id] = this.getGroupPresence(grp.id);
    }
    return out;
  }

  private emitGroupPresence(groupId: string): void {
    this.broadcast({
      event: 'bot.group.presence',
      payload: this.getGroupPresence(groupId)
    });
  }

  removeQueuedGroupMessage(groupId: string, queueId: string): boolean {
    const list = this.groupMessageQueues.get(groupId);
    if (!list) return false;
    const next = list.filter((item) => item.id !== queueId);
    if (next.length === list.length) return false;
    if (next.length > 0) {
      this.groupMessageQueues.set(groupId, next);
    } else {
      this.groupMessageQueues.delete(groupId);
    }
    this.emitGroupPresence(groupId);
    return true;
  }

  readGroupMemory(groupId: string): { groupId: string; content: string } {
    const grp = this.store.getBotGroup(groupId);
    if (!grp) throw new Error('Bot group not found');
    return {
      groupId,
      content: readBotGroupMemory(this.dataDir, groupId, grp.name)
    };
  }

  writeGroupMemory(groupId: string, content: string): { groupId: string; content: string } {
    const grp = this.store.getBotGroup(groupId);
    if (!grp) throw new Error('Bot group not found');
    return {
      groupId,
      content: writeBotGroupMemory(this.dataDir, groupId, content, grp.name)
    };
  }

  pinGroupDecision(
    groupId: string,
    input: { content: string; sourceMessageId?: string | null; authorName?: string | null }
  ): BotGroup | null {
    const grp = this.store.getBotGroup(groupId);
    if (!grp) return null;
    const trimmed = input.content.replace(/\s+/g, ' ').trim();
    if (!trimmed) return grp;
    const norm = trimmed.toLowerCase();
    if ((grp.pinnedDecisions ?? []).some((p) => p.content.trim().toLowerCase() === norm)) {
      return grp;
    }
    const pin: BotGroupPinnedDecision = {
      id: `pin-${crypto.randomUUID().slice(0, 8)}`,
      content: trimmed,
      sourceMessageId: input.sourceMessageId ?? null,
      authorName: input.authorName ?? null,
      createdAt: new Date().toISOString()
    };
    const nextPins = [...(grp.pinnedDecisions ?? []), pin].slice(-30);
    appendBotGroupMemoryBullet(this.dataDir, groupId, trimmed, grp.name);
    return this.updateGroup(groupId, { pinnedDecisions: nextPins });
  }

  unpinGroupDecision(groupId: string, pinId: string): BotGroup | null {
    const grp = this.store.getBotGroup(groupId);
    if (!grp) return null;
    const nextPins = (grp.pinnedDecisions ?? []).filter((p) => p.id !== pinId);
    return this.updateGroup(groupId, { pinnedDecisions: nextPins });
  }

  toggleMessageReaction(
    messageId: string,
    input: ToggleBotMessageReactionInput
  ): BotMessage | null {
    const msg = this.store.getBotMessage(messageId);
    if (!msg) return null;
    const nextReactions = toggleMessageReaction(msg.reactions ?? [], {
      emoji: input.emoji,
      actorId: input.actorId || 'user',
      actorName: input.actorName || 'You'
    });
    const updated: BotMessage = {
      ...msg,
      reactions: nextReactions
    };
    this.store.upsertBotMessage(updated);
    this.broadcast({ event: 'bot.message', payload: updated });
    return updated;
  }

  private addAutoBotMessageReaction(
    messageId: string,
    input: { emoji: string; actorId: string; actorName: string }
  ): void {
    const msg = this.store.getBotMessage(messageId);
    if (!msg) return;
    const nextReactions = toggleMessageReaction(msg.reactions ?? [], input, 'add');
    const updated: BotMessage = {
      ...msg,
      reactions: nextReactions
    };
    this.store.upsertBotMessage(updated);
    this.broadcast({ event: 'bot.message', payload: updated });
  }

  spawnGroupWorktreeTask(
    groupId: string,
    input: SpawnBotGroupWorktreeInput
  ): { task: Task; run: Run; message: BotMessage } {
    const group = this.store.getBotGroup(groupId);
    if (!group) throw new Error('Bot group not found');
    const bot = this.store.getBotProfile(input.botId);
    if (!bot) throw new Error('Bot profile not found');

    const settings = this.store.getSettings();
    const repoPath =
      input.repoPath?.trim() ||
      group.boundProjectPath?.trim() ||
      bot.boundProjectPath?.trim() ||
      settings.projects[0]?.repoPath?.trim() ||
      process.cwd();

    const createdTask = this.host.createTask({
      title: input.title.trim(),
      description: input.prompt.trim(),
      repoPath,
      useWorktree: true,
      worktreeMode: 'isolated',
      activeAgentId: bot.agentId,
      activeProfileId: bot.profileId ?? null,
      activeModel: bot.model ?? null,
      executionMode: 'full-auto',
      reasoningEffort: bot.reasoningEffort ?? 'medium',
      previewUrl: null,
      tags: ['bot-group-worker', `bot-group:${group.id}`, `bot-id:${bot.id}`]
    });

    const run = this.host.startRun(createdTask.id, {
      prompt: input.prompt.trim(),
      agentId: bot.agentId,
      profileId: bot.profileId ?? null,
      model: bot.model ?? null
    });

    const now = new Date().toISOString();
    this.upsertWorkItem({
      id: `wi-wt-${createdTask.id.slice(0, 8)}`,
      scopeKind: 'group',
      scopeId: group.id,
      botId: bot.id,
      title: `独立 Worktree：${createdTask.title}`,
      detail: `${bot.name} (${bot.agentId}) · 分支 ${createdTask.branchName}`,
      status: 'working',
      linkedTaskId: createdTask.id,
      linkedApprovalId: null,
      createdAt: now,
      updatedAt: now
    });

    const message = this.appendChannelMessage({
      channelKind: 'group',
      channelId: group.id,
      role: 'assistant',
      senderKind: 'bot',
      senderBotId: bot.id,
      senderName: bot.name,
      source: 'desktop',
      engineId: bot.agentId,
      modelId: bot.model,
      turnRole: 'primary',
      replyToMessageId: input.sourceMessageId ?? null,
      spawnedTaskId: createdTask.id,
      relatedTaskIds: [createdTask.id],
      content: `🌿 已为你启动独立 Git Worktree 隔离编码任务：**${createdTask.title}**（分支 \`${createdTask.branchName}\`），完成后会自动在群内汇报改动结果。`
    });

    return { task: createdTask, run, message };
  }

  onSpawnedWorktreeTaskFinished(task: Task, finalRun: Run): void {
    const groupTag = (task.tags ?? []).find((t) => t.startsWith('bot-group:'));
    if (!groupTag) return;
    const groupId = groupTag.slice('bot-group:'.length);
    const group = this.store.getBotGroup(groupId);
    if (!group) return;

    const botTag = (task.tags ?? []).find((t) => t.startsWith('bot-id:'));
    const botId = botTag ? botTag.slice('bot-id:'.length) : group.defaultReplyBotId;
    const bot = (botId && this.store.getBotProfile(botId)) || null;

    const diff = this.host.getDiff(task.id);
    const changedCount = diff?.changedFiles?.length ?? 0;
    const succeeded = finalRun.status === 'completed';

    this.upsertWorkItem({
      id: `wi-wt-${task.id.slice(0, 8)}`,
      scopeKind: 'group',
      scopeId: group.id,
      botId: bot?.id ?? null,
      title: `独立 Worktree：${task.title}`,
      detail: succeeded
        ? `已完成 · ${changedCount} 个文件变更 (${task.branchName})`
        : `执行结束 (${finalRun.status})${finalRun.errorMessage ? `：${finalRun.errorMessage}` : ''}`,
      status: succeeded ? 'done' : 'failed',
      linkedTaskId: task.id,
      linkedApprovalId: null,
      createdAt: task.createdAt,
      updatedAt: new Date().toISOString()
    });

    const filesLine =
      changedCount > 0 && diff?.changedFiles
        ? `\n- 变更文件（${changedCount}）：${diff.changedFiles
            .slice(0, 6)
            .map((f) => `\`${f}\``)
            .join('、')}${changedCount > 6 ? ' 等' : ''}`
        : '';

    this.appendChannelMessage({
      channelKind: 'group',
      channelId: group.id,
      role: 'assistant',
      senderKind: 'bot',
      senderBotId: bot?.id ?? null,
      senderName: bot?.name ?? task.activeAgentId,
      source: 'desktop',
      engineId: bot?.agentId ?? task.activeAgentId,
      modelId: finalRun.model ?? bot?.model ?? null,
      turnRole: 'primary',
      spawnedTaskId: task.id,
      relatedTaskIds: [task.id],
      content: succeeded
        ? `✅ 独立 Worktree 任务 **${task.title}**（\`${task.branchName}\`）已执行完成！${filesLine}\n你可以直接点击下方任务卡片查看 Diff 或一键合并回主分支。`
        : `⚠️ 独立 Worktree 任务 **${task.title}**（\`${task.branchName}\`）未完成（状态：\`${finalRun.status}\`${finalRun.errorMessage ? `，原因：${finalRun.errorMessage}` : ''}）。`
    });
  }

  continueGroupDiscussion(groupId: string, prompt?: string): Promise<BotMessage[]> {
    const group = this.store.getBotGroup(groupId);
    if (!group) throw new Error('Bot group not found');
    return this.sendGroupMessage(
      groupId,
      prompt?.trim() || '请大家继续接着刚才的话题深入聊一轮，碰撞分歧并给出下一步落地建议。',
      'desktop',
      group.defaultReplyBotId,
      group.boundProjectPath ?? undefined,
      { continueDiscussion: true, busyBehavior: 'steer' }
    );
  }

  async sendGroupMessage(
    groupId: string,
    rawText: string,
    source: BotMessageSource = 'desktop',
    defaultReplyBotOverride?: string | null,
    repoPath?: string,
    extraOpts?: {
      replyToMessageId?: string | null;
      replyQuote?: GroupReplyQuote | null;
      busyBehavior?: 'steer' | 'queue';
      continueDiscussion?: boolean;
    }
  ): Promise<BotMessage[]> {
    const group = this.store.getBotGroup(groupId);
    if (!group) throw new Error('Bot group not found');

    const activeState = this.activeGroupRounds.get(groupId);
    if (activeState && !activeState.cancelled) {
      if (extraOpts?.busyBehavior === 'queue') {
        const list = this.groupMessageQueues.get(groupId) ?? [];
        list.push({
          id: `q-${crypto.randomUUID().slice(0, 8)}`,
          content: rawText.trim(),
          source,
          defaultReplyBotId: defaultReplyBotOverride,
          repoPath,
          replyToMessageId: extraOpts.replyToMessageId ?? null,
          replyQuote: extraOpts.replyQuote ?? null,
          createdAt: new Date().toISOString()
        });
        this.groupMessageQueues.set(groupId, list);
        this.emitGroupPresence(groupId);
        return [];
      }
      // Steer / interrupt: gracefully stop pending waves and active turns while keeping message queue
      this.cancelGroup(groupId, { keepQueue: true });
    }

    if (defaultReplyBotOverride && group.memberBotIds.includes(defaultReplyBotOverride)) {
      this.updateGroup(groupId, { defaultReplyBotId: defaultReplyBotOverride });
    }
    const freshGroup = this.store.getBotGroup(groupId) ?? group;
    const allMembers = freshGroup.memberBotIds
      .map((id) => this.store.getBotProfile(id))
      .filter((b): b is BotProfile => Boolean(b));
    const enabledMembers = allMembers.filter((b) => b.enabled !== false);
    const members = enabledMembers.length > 0 ? enabledMembers : allMembers;
    if (members.length === 0) {
      throw new Error('Bot group has no active members');
    }

    const leadBot = members.find((m) => m.id === freshGroup.defaultReplyBotId) ?? members[0];
    const effectiveRepo = repoPath || freshGroup.boundProjectPath || undefined;
    const text = rawText.trim();
    const { mentionedIds, everyone } = parseMentionedBots(text, members);

    // Resolve quoted bot target if user used Quote Reply
    let resolvedReplyQuote: GroupReplyQuote | null = extraOpts?.replyQuote ?? null;
    if (!resolvedReplyQuote && extraOpts?.replyToMessageId) {
      const targetMsg = this.store.getBotMessage(extraOpts.replyToMessageId);
      if (targetMsg) {
        const quotedBot = targetMsg.senderBotId
          ? members.find((m) => m.id === targetMsg.senderBotId)
          : null;
        resolvedReplyQuote = {
          messageId: targetMsg.id,
          senderName: targetMsg.senderName || quotedBot?.name || 'User',
          senderHandle: quotedBot?.handle ?? null,
          senderId: targetMsg.senderBotId ?? null,
          excerpt: targetMsg.content.slice(0, 220)
        };
      }
    }

    let quotedMemberId: string | null = null;
    if (resolvedReplyQuote) {
      const matched = members.find(
        (m) =>
          (resolvedReplyQuote?.senderId && m.id === resolvedReplyQuote.senderId) ||
          (resolvedReplyQuote?.senderHandle &&
            m.handle.toLowerCase() === resolvedReplyQuote.senderHandle.toLowerCase()) ||
          m.name.toLowerCase() === resolvedReplyQuote?.senderName.toLowerCase()
      );
      quotedMemberId = matched?.id ?? null;
    }

    const roundId = `bgrp-round-${crypto.randomUUID().slice(0, 8)}`;

    const userMsg = this.appendChannelMessage({
      channelKind: 'group',
      channelId: freshGroup.id,
      role: 'user',
      senderKind: 'user',
      senderBotId: null,
      senderName: 'You',
      mentionedBotIds: mentionedIds,
      hopDepth: 0,
      source,
      replyToMessageId: extraOpts?.replyToMessageId ?? resolvedReplyQuote?.messageId ?? null,
      replyQuote: resolvedReplyQuote,
      roundId,
      content: text
    });

    const fastReply = await this.tryHandleFastSlashCommand(text, {
      channelKind: 'group',
      channelId: freshGroup.id,
      bot: leadBot,
      source,
      replyToMessageId: userMsg.id
    });
    if (fastReply) return [fastReply];

    const participants: GroupParticipantSpec[] = members.map((m) => ({
      id: m.id,
      name: m.name,
      handle: m.handle,
      agentId: m.agentId,
      model: m.model,
      roleSummary: m.roleSummary,
      enabled: m.enabled
    }));

    const policy = freshGroup.turnPolicy ?? 'roundtable';
    const planned = planGroupTurnWaves({
      members: participants,
      userText: text,
      mentionedIds,
      everyone,
      quotedMemberId,
      policy,
      roundMode: freshGroup.roundMode ?? 'parallel_burst',
      banterMode: freshGroup.banterMode ?? 'smart_pick',
      rotationCursor: freshGroup.rotationCursor ?? 0,
      leadMemberId: leadBot.id,
      autoSynthesize: freshGroup.autoSynthesize,
      continueDiscussion: Boolean(extraOpts?.continueDiscussion)
    });

    if (planned.nextRotationCursor !== (freshGroup.rotationCursor ?? 0)) {
      this.updateGroup(freshGroup.id, { rotationCursor: planned.nextRotationCursor });
    }

    this.cancelledGroups.delete(freshGroup.id);
    const roundState: {
      roundId: string;
      cancelled: boolean;
      phase: BotGroupPresence['phase'];
      speaking: Map<
        string,
        {
          botId: string;
          name: string;
          agentId: AgentId;
          turnRole: GroupTurnRole;
          activity: string;
        }
      >;
      listening: Array<{
        botId: string;
        name: string;
        agentId: AgentId;
        nextRole: GroupTurnRole;
      }>;
    } = {
      roundId,
      cancelled: false,
      phase:
        planned.waves[0]?.[0]?.turnRole === 'banter'
          ? 'banter'
          : planned.waves[0]?.[0]?.turnRole === 'roundtable'
            ? 'roundtable'
            : 'primary',
      speaking: new Map(),
      listening: []
    };
    this.activeGroupRounds.set(freshGroup.id, roundState);

    const visitCounts = new Map<string, number>();
    const replies: BotMessage[] = [];
    const priorRoundReplies: Array<{
      messageId?: string;
      senderName: string;
      senderHandle: string;
      content: string;
      turnRole: GroupTurnRole;
      toolDigest?: ReadonlyArray<string>;
    }> = [];
    const primaryTargetNames = planned.primaryMemberIds
      .map((id) => members.find((m) => m.id === id)?.name)
      .filter((n): n is string => Boolean(n));
    let latestPrimaryMsgId = userMsg.id;

    const captureGroupTimelineTailId = (): string | null => {
      const { items } = this.extractBotGroupTimeline(
        this.store.listBotMessages('group', freshGroup.id)
      );
      return items[items.length - 1]?.id ?? null;
    };

    const mutableWaves: Array<{
      slots: Array<{
        memberId: string;
        turnRole: GroupTurnRole;
        pipelineStage?: { index: number; total: number };
      }>;
      isCrossTalk: boolean;
    }> = planned.waves.map((wave) => ({
      slots: wave.map((s) => ({
        memberId: s.memberId,
        turnRole: s.turnRole,
        pipelineStage: s.pipelineStage
      })),
      isCrossTalk: false
    }));

    const setListeningFromWaves = (fromWaveIdx: number) => {
      const remaining = mutableWaves.slice(fromWaveIdx).flatMap((w) => w.slots);
      roundState.listening = remaining
        .map((s) => {
          const b = members.find((m) => m.id === s.memberId);
          if (!b) return null;
          return {
            botId: b.id,
            name: b.name,
            agentId: b.agentId,
            nextRole: s.turnRole
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));
    };

    const runOne = async (
      botId: string,
      hopDepth: number,
      turnRole: GroupTurnRole,
      pipelineStage?: { index: number; total: number },
      isCrossTalk = false,
      waveOpts?: { wavePreLaunchLastId?: string | null; isConcurrentWave?: boolean }
    ): Promise<BotMessage | null> => {
      if (this.cancelledGroups.has(freshGroup.id) || roundState.cancelled) return null;
      const count = visitCounts.get(botId) ?? 0;
      const maxVisits = turnRole === 'synthesis' ? 3 : 2;
      if (count >= maxVisits) return null;
      visitCounts.set(botId, count + 1);

      const botObj = members.find((m) => m.id === botId);
      if (botObj) {
        roundState.speaking.set(botId, {
          botId,
          name: botObj.name,
          agentId: botObj.agentId,
          turnRole,
          activity: turnRole === 'banter' ? '准备接话...' : '正在思考...'
        });
        this.emitGroupPresence(freshGroup.id);
      }

      try {
        const msg = await this.dispatchGroupBotTurn(
          freshGroup.id,
          botId,
          source,
          hopDepth,
          effectiveRepo,
          userMsg.id,
          {
            turnRole,
            roundId,
            pipelineStage,
            priorRoundReplies: [...priorRoundReplies],
            primaryTargetNames,
            replyQuote: resolvedReplyQuote,
            continueDiscussion: Boolean(extraOpts?.continueDiscussion),
            isCrossTalk,
            reactionTargetMessageId: turnRole === 'banter' ? latestPrimaryMsgId : userMsg.id,
            wavePreLaunchLastId: waveOpts?.wavePreLaunchLastId,
            isConcurrentWave: waveOpts?.isConcurrentWave
          }
        );
        if (msg) {
          replies.push(msg);
          if (
            msg.status !== 'failed' &&
            msg.status !== 'aborted' &&
            msg.content.trim() &&
            botObj
          ) {
            const msgTools = this.summarizeBotTraceTools(msg.trace);
            priorRoundReplies.push({
              messageId: msg.id,
              senderName: botObj.name,
              senderHandle: botObj.handle,
              content: msg.content.trim(),
              turnRole,
              ...(msgTools.length > 0 ? { toolDigest: msgTools } : {})
            });
          }
          if (turnRole === 'primary' || turnRole === 'roundtable') {
            latestPrimaryMsgId = msg.id;
          }
        }
        return msg;
      } finally {
        roundState.speaking.delete(botId);
        this.emitGroupPresence(freshGroup.id);
      }
    };

    const runCoordinatedHops = async (
      seedReplies: BotMessage[],
      currentDepth: number
    ): Promise<number> => {
      if (this.cancelledGroups.has(freshGroup.id) || roundState.cancelled) return 0;
      const nextDepth = currentDepth + 1;
      if (nextDepth > freshGroup.maxBotHops) return 0;

      const scheduledInPlan = new Set(planned.waves.flat().map((s) => s.memberId));
      const hopTargets: string[] = [];
      for (const reply of seedReplies) {
        if (!reply.content.trim() || reply.status === 'failed' || reply.status === 'aborted') {
          continue;
        }
        const otherMembers = members.filter((m) => m.id !== reply.senderBotId);
        const parsed = parseMentionedBots(reply.content, otherMembers);
        for (const tid of parsed.mentionedIds) {
          if (policy === 'coordinator' || !scheduledInPlan.has(tid)) {
            if (!hopTargets.includes(tid)) hopTargets.push(tid);
          }
        }
      }
      if (hopTargets.length === 0) return 0;

      roundState.phase = 'primary';
      const hopBatch = hopTargets.slice(0, 4);
      const hopPreLaunchLastId = captureGroupTimelineTailId();
      const isConcurrentHop = hopBatch.length >= 2;
      const hopResults = await Promise.all(
        hopBatch.map((tid) =>
          runOne(tid, nextDepth, 'primary', undefined, false, {
            wavePreLaunchLastId: hopPreLaunchLastId,
            isConcurrentWave: isConcurrentHop
          })
        )
      );
      const validHopReplies = hopResults.filter((m): m is BotMessage => Boolean(m));
      const nestedCount =
        validHopReplies.length > 0 ? await runCoordinatedHops(validHopReplies, nextDepth) : 0;
      return validHopReplies.length + nestedCount;
    };

    const isParallelOpeningBurst =
      policy === 'roundtable' &&
      mutableWaves.length === 1 &&
      mutableWaves[0].slots.length >= 2 &&
      mutableWaves[0].slots[0]?.turnRole === 'roundtable';

    try {
      const wave0Replies: BotMessage[] = [];
      for (let w = 0; w < mutableWaves.length; w += 1) {
        if (this.cancelledGroups.has(freshGroup.id) || roundState.cancelled) break;
        const wave = mutableWaves[w];
        if (wave.slots.length === 0) continue;
        const waveRole = wave.slots[0].turnRole;
        roundState.phase =
          waveRole === 'banter'
            ? 'banter'
            : waveRole === 'roundtable'
              ? 'roundtable'
              : 'primary';
        setListeningFromWaves(w + 1);
        this.emitGroupPresence(freshGroup.id);

        const wavePreLaunchLastId = captureGroupTimelineTailId();
        const isConcurrentWave = wave.slots.length >= 2;
        const waveResults = (
          await Promise.all(
            wave.slots.map((slot) =>
              runOne(
                slot.memberId,
                slot.turnRole === 'banter' ? 1 : 0,
                slot.turnRole,
                slot.pipelineStage,
                wave.isCrossTalk,
                { wavePreLaunchLastId, isConcurrentWave }
              )
            )
          )
        ).filter((m): m is BotMessage => Boolean(m));

        if (w === 0) {
          wave0Replies.push(...waveResults);
          if (policy === 'coordinator' && wave0Replies.length > 0) {
            const specialistCount = await runCoordinatedHops(wave0Replies, 0);
            if (
              freshGroup.autoSynthesize &&
              specialistCount > 0 &&
              !this.cancelledGroups.has(freshGroup.id) &&
              !roundState.cancelled
            ) {
              roundState.phase = 'synthesis';
              roundState.listening = [];
              this.emitGroupPresence(freshGroup.id);
              const synthPreLaunchLastId = captureGroupTimelineTailId();
              await runOne(
                leadBot.id,
                Math.min(freshGroup.maxBotHops + 1, 6),
                'synthesis',
                undefined,
                false,
                { wavePreLaunchLastId: synthPreLaunchLastId, isConcurrentWave: false }
              );
            }
          } else if (
            isParallelOpeningBurst &&
            !extraOpts?.continueDiscussion &&
            wave0Replies.length >= 2 &&
            (freshGroup.banterMode ?? 'smart_pick') !== 'off'
          ) {
            const openingReplies = wave0Replies
              .filter((m) => Boolean(m.senderBotId) && m.content.trim().length > 0)
              .map((m) => {
                const b = members.find((x) => x.id === m.senderBotId);
                return {
                  memberId: m.senderBotId!,
                  senderName: b?.name ?? m.senderName ?? 'Bot',
                  senderHandle: b?.handle ?? 'bot',
                  content: m.content.trim()
                };
              });
            const crossTalkWaves = planGroupCrossTalkWaves({
              members: participants,
              openingReplies,
              userText: rawText,
              banterMode: freshGroup.banterMode ?? 'smart_pick',
              rotationCursor: freshGroup.rotationCursor ?? 0
            });
            for (const ctWave of crossTalkWaves) {
              mutableWaves.push({
                slots: ctWave.map((s) => ({ memberId: s.memberId, turnRole: s.turnRole })),
                isCrossTalk: true
              });
            }
          }
        }

        if (!wave.isCrossTalk && w + 1 < mutableWaves.length && waveResults.length > 0) {
          const latest = waveResults
            .filter((m) => Boolean(m.senderBotId) && m.content.trim().length > 0)
            .map((m) => ({ memberId: m.senderBotId!, content: m.content }));
          const reordered = reorderRemainingWavesByMentions(
            mutableWaves.slice(w + 1).map((item) => item.slots),
            latest,
            participants
          );
          mutableWaves.splice(
            w + 1,
            mutableWaves.length - (w + 1),
            ...reordered.map((slots) => ({ slots, isCrossTalk: false }))
          );
        }
      }

      if (
        policy !== 'coordinator' &&
        wave0Replies.length > 0 &&
        !this.cancelledGroups.has(freshGroup.id) &&
        !roundState.cancelled
      ) {
        await runCoordinatedHops(wave0Replies, 0);
      }

      if (
        planned.shouldSynthesizeWithLeadId &&
        replies.length >= 2 &&
        !this.cancelledGroups.has(freshGroup.id) &&
        !roundState.cancelled
      ) {
        roundState.phase = 'synthesis';
        roundState.listening = [];
        this.emitGroupPresence(freshGroup.id);
        const leadSynthPreLaunchLastId = captureGroupTimelineTailId();
        await runOne(planned.shouldSynthesizeWithLeadId, 1, 'synthesis', undefined, false, {
          wavePreLaunchLastId: leadSynthPreLaunchLastId,
          isConcurrentWave: false
        });
      }
    } finally {
      if (this.activeGroupRounds.get(freshGroup.id)?.roundId === roundId) {
        this.activeGroupRounds.delete(freshGroup.id);
        this.cancelledGroups.delete(freshGroup.id);
        this.emitGroupPresence(freshGroup.id);

        // Auto-drain next queued user message if group was not forcefully cleared
        const queue = this.groupMessageQueues.get(freshGroup.id);
        if (!roundState.cancelled && queue && queue.length > 0) {
          const nextItem = queue.shift()!;
          if (queue.length === 0) {
            this.groupMessageQueues.delete(freshGroup.id);
          }
          this.emitGroupPresence(freshGroup.id);
          setTimeout(() => {
            void this.sendGroupMessage(
              freshGroup.id,
              nextItem.content,
              nextItem.source,
              nextItem.defaultReplyBotId,
              nextItem.repoPath,
              {
                replyToMessageId: nextItem.replyToMessageId,
                replyQuote: nextItem.replyQuote,
                busyBehavior: 'steer'
              }
            ).catch(() => {});
          }, 50).unref?.();
        }
      }
    }

    return replies;
  }

  async retryMessage(messageId: string): Promise<BotMessage | BotMessage[] | null> {
    const failedMsg = this.store.getBotMessage(messageId);
    if (!failedMsg) return null;

    const channelMessages = this.store.listBotMessages(failedMsg.channelKind, failedMsg.channelId);
    let userPromptMsg = failedMsg.replyToMessageId
      ? channelMessages.find((m) => m.id === failedMsg.replyToMessageId)
      : undefined;

    if (!userPromptMsg) {
      const idx = channelMessages.findIndex((m) => m.id === messageId);
      for (let i = idx - 1; i >= 0; i -= 1) {
        if (channelMessages[i].role === 'user') {
          userPromptMsg = channelMessages[i];
          break;
        }
      }
    }
    if (!userPromptMsg) return null;

    if (failedMsg.channelKind === 'group') {
      const group = this.store.getBotGroup(failedMsg.channelId);
      if (!group) return null;
      const targetBotId = failedMsg.senderBotId;
      if (targetBotId && this.store.getBotProfile(targetBotId)) {
        const retried = await this.dispatchGroupBotTurn(
          group.id,
          targetBotId,
          failedMsg.source,
          failedMsg.hopDepth,
          group.boundProjectPath ?? undefined,
          userPromptMsg.id,
          undefined,
          failedMsg.id
        );
        return retried ? [retried] : [];
      }
      return this.sendGroupMessage(
        group.id,
        userPromptMsg.content,
        failedMsg.source,
        group.defaultReplyBotId,
        group.boundProjectPath ?? undefined
      );
    }

    const bot = this.store.getBotProfile(failedMsg.senderBotId || failedMsg.channelId);
    if (!bot) return null;
    const effectiveRepo = bot.boundProjectPath ?? undefined;
    const prompt = this.buildBotTurnPrompt(bot, {
      channelKind: 'direct',
      channelId: bot.id,
      userText: userPromptMsg.content,
      repoPath: effectiveRepo
    });
    const res = await this.enqueueBotTurn(bot.id, () =>
      this.invokeBotTurn(bot, {
        channelKind: 'direct',
        channelId: bot.id,
        prompt,
        source: failedMsg.source,
        hopDepth: 0,
        repoPath: effectiveRepo,
        replyToMessageId: userPromptMsg!.id,
        reuseMessageId: failedMsg.id
      })
    );
    return res.message;
  }

  private summarizeBotTraceTools(trace?: ReadonlyArray<BotMessageTraceStep>): string[] {
    if (!trace || trace.length === 0) return [];
    const counts = new Map<string, number>();
    for (const step of trace) {
      if (step.kind !== 'tool_call') continue;
      const raw = step.title.replace(/^Tool:\s*/i, '').trim() || 'tool';
      const concise = raw.replace(/^phasor_/, '').slice(0, 36);
      counts.set(concise, (counts.get(concise) ?? 0) + 1);
    }
    return [...counts.entries()]
      .slice(0, 6)
      .map(([name, count]) => (count > 1 ? `${name}×${count}` : name));
  }

  private extractBotGroupTimeline(allMsgs: ReadonlyArray<BotMessage>): {
    items: GroupContextTimelineItem[];
    itemSenderById: Map<string, string | null>;
  } {
    const items: GroupContextTimelineItem[] = [];
    const itemSenderById = new Map<string, string | null>();
    for (const m of allMsgs) {
      if (m.status === 'failed' || m.status === 'aborted' || m.streaming) continue;
      if (!m.content.trim()) continue;
      if (m.senderKind === 'user') {
        const { attachments } = extractAttachmentRefsFromText(m.content);
        items.push({
          id: m.id,
          kind: 'user',
          senderId: null,
          senderName: '用户',
          content: m.content,
          ...(attachments.length > 0 ? { attachmentRefs: attachments } : {})
        });
        itemSenderById.set(m.id, null);
      } else if (m.senderKind === 'bot') {
        const senderId = m.senderBotId ?? null;
        const toolDigest = this.summarizeBotTraceTools(m.trace);
        items.push({
          id: m.id,
          kind: 'member',
          senderId,
          senderName: m.senderName || m.senderBotId || 'Bot',
          content: m.content,
          ...(toolDigest.length > 0 ? { toolDigest } : {})
        });
        itemSenderById.set(m.id, senderId);
      } else if (m.senderKind === 'system' && m.spawnedTaskId) {
        items.push({
          id: m.id,
          kind: 'worker_report',
          senderId: null,
          senderName: m.senderName || 'Worktree Worker',
          content: m.content
        });
        itemSenderById.set(m.id, null);
      }
    }
    return { items, itemSenderById };
  }

  private async dispatchGroupBotTurn(
    groupId: string,
    botId: string,
    source: BotMessageSource,
    hopDepth: number,
    repoPath?: string,
    replyToMessageId?: string | null,
    extra?: {
      turnRole?: GroupTurnRole;
      roundId?: string;
      pipelineStage?: { index: number; total: number };
      priorRoundReplies?: Array<{
        messageId?: string;
        senderName: string;
        senderHandle: string;
        content: string;
        turnRole: GroupTurnRole;
        toolDigest?: ReadonlyArray<string>;
      }>;
      primaryTargetNames?: string[];
      replyQuote?: GroupReplyQuote | null;
      continueDiscussion?: boolean;
      isCrossTalk?: boolean;
      reactionTargetMessageId?: string | null;
      wavePreLaunchLastId?: string | null;
      isConcurrentWave?: boolean;
    },
    reuseMessageId?: string
  ): Promise<BotMessage | null> {
    const group = this.store.getBotGroup(groupId);
    const bot = this.store.getBotProfile(botId);
    if (!group || !bot) return null;

    const members = group.memberBotIds
      .map((id) => this.store.getBotProfile(id))
      .filter((b): b is BotProfile => Boolean(b));

    const allMsgs = this.store.listBotMessages('group', group.id);
    const timelineBefore = this.extractBotGroupTimeline(allMsgs);
    const effectivePreLaunchLastId =
      extra?.wavePreLaunchLastId !== undefined
        ? extra.wavePreLaunchLastId
        : (timelineBefore.items[timelineBefore.items.length - 1]?.id ?? null);

    const hasActiveNativeSession = Boolean(bot.sessionIds?.[`group:${group.id}`]);
    const priorRoundItemIds = new Set<string>();
    for (const r of extra?.priorRoundReplies ?? []) {
      if (r.messageId) priorRoundItemIds.add(r.messageId);
    }

    const currentUserMsg =
      (replyToMessageId ? allMsgs.find((m) => m.id === replyToMessageId) : undefined) ??
      [...allMsgs].reverse().find((m) => m.senderKind === 'user');

    const contextWindow = buildGroupContextWindow({
      items: timelineBefore.items,
      selfId: bot.id,
      selfName: bot.name,
      readCursorId: group.readCursors[bot.id] ?? null,
      hasActiveNativeSession,
      forceFullWindow: extra?.turnRole === 'synthesis',
      currentUserPromptId: currentUserMsg?.id ?? replyToMessageId ?? null,
      priorRoundItemIds,
      priorRoundFallbackMatches: (extra?.priorRoundReplies ?? []).map((r) => ({
        senderName: r.senderName,
        content: r.content
      }))
    });

    const enrichedReplyQuote = resolveEnrichedGroupReplyQuote(
      timelineBefore.items,
      extra?.replyQuote
        ? {
            messageId: extra.replyQuote.messageId,
            senderName: extra.replyQuote.senderName,
            excerpt: extra.replyQuote.excerpt
          }
        : null
    );

    const effectiveRepo = repoPath || group.boundProjectPath || bot.boundProjectPath || undefined;
    const prompt = this.buildBotTurnPrompt(bot, {
      channelKind: 'group',
      channelId: group.id,
      group,
      members,
      contextWindow,
      currentUserMessageText: currentUserMsg?.content ?? '',
      hopDepth,
      repoPath: effectiveRepo,
      turnRole: extra?.turnRole ?? 'primary',
      pipelineStage: extra?.pipelineStage,
      priorRoundReplies: extra?.priorRoundReplies,
      primaryTargetNames: extra?.primaryTargetNames,
      replyQuote: enrichedReplyQuote,
      continueDiscussion: extra?.continueDiscussion,
      isCrossTalk: extra?.isCrossTalk
    });

    const result = await this.enqueueBotTurn(bot.id, () =>
      this.invokeBotTurn(bot, {
        channelKind: 'group',
        channelId: group.id,
        prompt,
        source,
        hopDepth,
        repoPath: effectiveRepo,
        replyToMessageId: replyToMessageId ?? null,
        groupId: group.id,
        turnRole: extra?.turnRole ?? null,
        roundId: extra?.roundId ?? null,
        reactionTargetMessageId: extra?.reactionTargetMessageId ?? null,
        reuseMessageId
      })
    );

    const latestGroup = this.store.getBotGroup(groupId);
    if (latestGroup) {
      const allMsgsAfter = this.store.listBotMessages('group', group.id);
      const timelineAfter = this.extractBotGroupTimeline(allMsgsAfter);
      const nextCursor = resolveNextGroupReadCursor({
        orderedItemIds: timelineAfter.items.map((item) => item.id),
        itemSenderById: timelineAfter.itemSenderById,
        previousCursorId: latestGroup.readCursors[bot.id] ?? null,
        wavePreLaunchLastId: effectivePreLaunchLastId,
        memberId: bot.id,
        completed: result.ok,
        isConcurrentWave: Boolean(extra?.isConcurrentWave),
        ownEmittedItemIds: result.message ? [result.message.id] : []
      });
      if (nextCursor && nextCursor !== latestGroup.readCursors[bot.id]) {
        const nextGroup: BotGroup = {
          ...latestGroup,
          readCursors: { ...latestGroup.readCursors, [bot.id]: nextCursor },
          updatedAt: new Date().toISOString()
        };
        this.store.upsertBotGroup(nextGroup);
        this.broadcast({ event: 'bot.group.updated', payload: nextGroup });
      }
    }

    return result.message;
  }

  private buildBotTurnPrompt(
    bot: BotProfile,
    ctx: {
      channelKind: 'direct' | 'group';
      channelId: string;
      userText?: string;
      group?: BotGroup;
      members?: BotProfile[];
      contextWindow?: GroupContextWindowResult;
      currentUserMessageText?: string;
      hopDepth?: number;
      repoPath?: string;
      turnRole?: GroupTurnRole;
      pipelineStage?: { index: number; total: number };
      priorRoundReplies?: Array<{
        messageId?: string;
        senderName: string;
        senderHandle: string;
        content: string;
        turnRole: GroupTurnRole;
        toolDigest?: ReadonlyArray<string>;
      }>;
      primaryTargetNames?: string[];
      replyQuote?: ResolvedGroupReplyQuote | GroupReplyQuote | null;
      continueDiscussion?: boolean;
      isCrossTalk?: boolean;
    }
  ): string {
    const files = readBotPromptContextFiles(bot.workspaceDir);
    const queryHint =
      ctx.userText ??
      [
        ...(ctx.contextWindow?.transcriptLines ?? []),
        ctx.currentUserMessageText ?? ''
      ]
        .join('\n')
        .slice(-1000);
    const skillsContext = formatBotSkillsPromptContext(
      bot.workspaceDir,
      queryHint,
      bot.skillScope ?? 'inherit'
    );
    const tasks = this.host
      .listTasks()
      .filter((t) => !t.archived)
      .slice(0, 8);
    const approvals = this.host.listApprovals();
    const executionMode = mapAutonomyToExecutionMode(bot.autonomyLevel);

    const sections: string[] = [
      `[Bot Identity]\n${files.identity || `Name: ${bot.name} (@${bot.handle})`}`,
      files.soul ? `[SOUL / Core Rules]\n${files.soul}` : '',
      files.memory ? `[MEMORY.md]\n${files.memory}` : '',
      files.preferences ? `[Preferences]\n${files.preferences}` : '',
      skillsContext,
      `[BotWorkspaceDir] ${bot.workspaceDir}`,
      `[ExecutionMode] ${executionMode} (autonomy=${bot.autonomyLevel})`,
      ctx.repoPath || bot.boundProjectPath
        ? `[WorkingProject] ${ctx.repoPath || bot.boundProjectPath}`
        : '',
      bot.connectors.filter((c) => c.enabled).length > 0
        ? `[ConnectedApps] ${bot.connectors
            .filter((c) => c.enabled)
            .map((c) => `${c.name}${c.endpointUrl ? `(${c.endpointUrl})` : ''}`)
            .join(', ')}`
        : '',
      `[ActiveTasks (${tasks.length})] ${tasks.map((t) => `${t.title}(${t.status}/${t.activeAgentId})`).join(' | ') || 'none'}`,
      approvals.length > 0
        ? `[PendingApprovals (${approvals.length})] ${approvals.map((a) => a.title).join(', ')}`
        : ''
    ].filter(Boolean);

    if (ctx.channelKind === 'group' && ctx.group) {
      const members = ctx.members ?? [];
      const participants: GroupParticipantSpec[] = members.map((m) => ({
        id: m.id,
        name: m.name,
        handle: m.handle,
        agentId: m.agentId,
        model: m.model,
        roleSummary: m.roleSummary,
        enabled: m.enabled
      }));

      const groupMemoryRaw = readBotGroupMemory(this.dataDir, ctx.group.id, ctx.group.name);
      const combinedSharedMemory = [ctx.group.systemPrompt, groupMemoryRaw]
        .map((s) => s.trim())
        .filter(Boolean)
        .join('\n\n');

      const groupWorkerOutcomes = this.host
        .listTasks()
        .filter((t) => (t.tags ?? []).includes('bot-group-worker'))
        .slice(-4)
        .map((t) => {
          let changedFiles: string[] = [];
          try {
            changedFiles = this.host.getDiff(t.id)?.changedFiles ?? [];
          } catch {
            changedFiles = [];
          }
          return {
            title: t.title,
            status: t.status,
            changedFiles
          };
        });

      const sharedStateBoard: GroupSharedStateBoardInput = {
        pinnedDecisions: (ctx.group.pinnedDecisions ?? []).map((d) => ({
          content: d.content,
          authorName: d.authorName
        })),
        workerOutcomes: groupWorkerOutcomes
      };

      const roleInstructions = buildGroupTurnRoleInstructions({
        self: {
          id: bot.id,
          name: bot.name,
          handle: bot.handle,
          agentId: bot.agentId,
          model: bot.model,
          roleSummary: bot.roleSummary,
          enabled: bot.enabled
        },
        roomName: ctx.group.name,
        turnRole: ctx.turnRole ?? 'primary',
        members: participants,
        priorRoundReplies: ctx.priorRoundReplies,
        primaryTargetNames: ctx.primaryTargetNames,
        replyQuote: ctx.replyQuote
          ? {
              senderName: ctx.replyQuote.senderName,
              excerpt: ctx.replyQuote.excerpt,
              ...('fullContent' in ctx.replyQuote
                ? {
                    fullContent: ctx.replyQuote.fullContent,
                    parentContext: ctx.replyQuote.parentContext,
                    metaTrail: ctx.replyQuote.metaTrail
                  }
                : {})
            }
          : null,
        continueDiscussion: ctx.continueDiscussion,
        isCrossTalk: ctx.isCrossTalk,
        pipelineStage: ctx.pipelineStage,
        sharedMemory: combinedSharedMemory,
        sharedStateBoard
      });

      const contextSections = ctx.contextWindow
        ? formatGroupContextWindowSections(ctx.contextWindow)
        : [];
      const userPromptText = (ctx.currentUserMessageText ?? '').trim();

      sections.push(
        roleInstructions,
        ctx.group.turnPolicy === 'coordinator' && ctx.turnRole === 'primary' && (ctx.hopDepth ?? 0) === 0
          ? `- 当前群策略为主协调官模式：如果任务跨领域需要专长成员接力，可在回复中用 \`@handle\` 明确点名相关成员（连跳上限 ${ctx.group.maxBotHops}）。`
          : '',
        ...contextSections,
        `- 如果消息与你完全无关且确实无需发言，仅输出 <phasor-silent/>。`,
        userPromptText ? `[User Message]\n${userPromptText}` : ''
      );
    } else {
      const recentDirect = this.store
        .listBotMessages('direct', bot.id)
        .filter((m) => m.status !== 'failed' && m.content.trim().length > 0)
        .slice(-10, -1);
      if (recentDirect.length > 0) {
        sections.push(
          '[Recent Conversation]',
          recentDirect
            .map((m) => `${m.role === 'user' ? '用户' : bot.name}: ${m.content.slice(0, 500)}`)
            .join('\n')
        );
      }
      sections.push(
        '你已接入 Phasor 工作台 MCP 工具（phasor-workbench），可直接查询/创建任务、派生子主题 Worker、联网检索或操作内置浏览器。如仅需给出待用户确认的快捷按钮，也可在回复末尾附带 <phasor-actions>[...]</phasor-actions>。',
        `[User Message]\n${ctx.userText ?? ''}`
      );
    }

    return sections.filter(Boolean).join('\n\n');
  }

  private enqueueBotTurn<T>(botId: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.botQueues.get(botId) ?? Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    const nextChain = prev.then(() => gate);
    this.botQueues.set(botId, nextChain);

    return prev.then(async () => {
      try {
        return await fn();
      } finally {
        release();
        if (this.botQueues.get(botId) === nextChain) {
          this.botQueues.delete(botId);
        }
      }
    });
  }

  cancelBot(botId: string): boolean {
    const ctrl = this.botControllers.get(botId);
    if (!ctrl) return false;
    ctrl.abort();
    return true;
  }

  cancelGroup(groupId: string, opts?: { keepQueue?: boolean }): boolean {
    this.cancelledGroups.add(groupId);
    const activeRound = this.activeGroupRounds.get(groupId);
    if (activeRound) {
      activeRound.cancelled = true;
      activeRound.speaking.clear();
      activeRound.listening = [];
      this.activeGroupRounds.delete(groupId);
    }
    if (!opts?.keepQueue) {
      this.groupMessageQueues.delete(groupId);
    }
    let abortedAny = Boolean(activeRound);
    const set = this.groupControllers.get(groupId);
    if (!set || set.size === 0) {
      const group = this.store.getBotGroup(groupId);
      if (group) {
        for (const bid of group.memberBotIds) {
          if (this.cancelBot(bid)) abortedAny = true;
        }
      }
    } else {
      for (const ctrl of set) {
        ctrl.abort();
        abortedAny = true;
      }
    }
    this.emitGroupPresence(groupId);
    return abortedAny;
  }

  private async invokeBotTurn(
    bot: BotProfile,
    opts: {
      channelKind: 'direct' | 'group';
      channelId: string;
      prompt: string;
      source: BotMessageSource;
      hopDepth: number;
      repoPath?: string;
      replyToMessageId?: string | null;
      groupId?: string;
      turnRole?: GroupTurnRole | null;
      roundId?: string | null;
      reactionTargetMessageId?: string | null;
      reuseMessageId?: string;
    }
  ): Promise<{ ok: boolean; message: BotMessage | null; error?: string }> {
    const turnStartedAt = Date.now();
    const detected = await this.host.detectAgents(false);
    const engine = detected.find((a) => a.id === bot.agentId);
    const useExternal = Boolean(engine?.available && engine.id !== 'simulator');

    const allSettings = this.store.getSettings();
    const providers = allSettings.providers ?? [];
    const chosenProvider = bot.profileId?.startsWith('provider:')
      ? providers.find(
          (p) =>
            p.id === bot.profileId!.slice('provider:'.length) &&
            p.enabled &&
            Boolean(p.apiKey) &&
            p.targetAgents.includes(bot.agentId)
        )
      : !bot.profileId && engine && engine.authStatus !== 'ready'
        ? providers.find(
            (p) =>
              p.enabled &&
              Boolean(p.apiKey) &&
              p.targetAgents.includes(bot.agentId) &&
              (bot.agentId !== 'codex' ||
                p.protocol === 'openai' ||
                p.protocol === 'openai-responses' ||
                Boolean(p.protocolBaseUrls?.openai) ||
                Boolean(p.protocolBaseUrls?.['openai-responses']))
          )
        : undefined;

    const effectiveModel: string | null = chosenProvider
      ? bot.model || chosenProvider.defaultModelId || chosenProvider.models[0]?.id || null
      : bot.model;

    const placeholder: BotMessage = opts.reuseMessageId
      ? (() => {
          const prev = this.store.getBotMessage(opts.reuseMessageId);
          const reset: BotMessage = {
            id: opts.reuseMessageId,
            channelKind: opts.channelKind,
            channelId: opts.channelId,
            role: 'assistant',
            senderKind: 'bot',
            senderBotId: bot.id,
            senderName: bot.name,
            mentionedBotIds: [],
            hopDepth: opts.hopDepth,
            source: opts.source,
            content: '',
            streaming: true,
            status: 'streaming',
            engineId: bot.agentId,
            modelId: effectiveModel,
            durationMs: null,
            errorSummary: null,
            errorDetail: null,
            errorCategory: null,
            thinking: '',
            trace: [],
            replyToMessageId: opts.replyToMessageId ?? prev?.replyToMessageId ?? null,
            turnRole: opts.turnRole ?? prev?.turnRole ?? null,
            roundId: opts.roundId ?? prev?.roundId ?? null,
            actions: [],
            relatedTaskIds: [],
            createdAt: new Date().toISOString()
          };
          this.store.upsertBotMessage(reset);
          this.broadcast({ event: 'bot.message', payload: reset });
          this.onStatusChanged();
          return reset;
        })()
      : this.appendChannelMessage({
          channelKind: opts.channelKind,
          channelId: opts.channelId,
          role: 'assistant',
          senderKind: 'bot',
          senderBotId: bot.id,
          senderName: bot.name,
          hopDepth: opts.hopDepth,
          source: opts.source,
          content: '',
          streaming: true,
          status: 'streaming',
          engineId: bot.agentId,
          modelId: effectiveModel,
          replyToMessageId: opts.replyToMessageId ?? null,
          turnRole: opts.turnRole ?? null,
          roundId: opts.roundId ?? null
        });

    const workItem: BotWorkItem = {
      id: `wi-${crypto.randomUUID().slice(0, 8)}`,
      scopeKind: opts.channelKind === 'group' ? 'group' : 'bot',
      scopeId: opts.channelId,
      botId: bot.id,
      title:
        opts.channelKind === 'group'
          ? `${bot.name} 正在群聊中思考与回复`
          : `${bot.name} 正在处理对话`,
      detail: `${bot.agentId}${effectiveModel ? ` · ${effectiveModel}` : ''}`,
      status: 'working',
      linkedTaskId: null,
      linkedApprovalId: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    this.upsertWorkItem(workItem);

    const controller = new AbortController();
    this.botControllers.set(bot.id, controller);
    if (opts.groupId) {
      let set = this.groupControllers.get(opts.groupId);
      if (!set) {
        set = new Set();
        this.groupControllers.set(opts.groupId, set);
      }
      set.add(controller);
    }
    this.busyBots.add(bot.id);
    this.onStatusChanged();

    fs.mkdirSync(bot.workspaceDir, { recursive: true });
    const effectiveCwd =
      opts.repoPath && fs.existsSync(opts.repoPath)
        ? opts.repoPath
        : bot.boundProjectPath && fs.existsSync(bot.boundProjectPath)
          ? bot.boundProjectPath
          : bot.workspaceDir;

    let accumulated = '';
    let thinking = '';
    let capturedSessionId: string | undefined;
    const trace: BotMessageTraceStep[] = [];

    const pushTraceStep = (step: BotMessageTraceStep) => {
      const idx = trace.findIndex((s) => s.id === step.id);
      if (idx >= 0) {
        trace[idx] = step;
      } else {
        trace.push(step);
        if (trace.length > 60) trace.shift();
      }
      this.broadcast({
        event: 'bot.trace',
        payload: {
          messageId: placeholder.id,
          step,
          channelKind: opts.channelKind,
          channelId: opts.channelId,
          senderBotId: bot.id
        }
      });
    };

    const cleanupControllers = () => {
      this.busyBots.delete(bot.id);
      if (this.botControllers.get(bot.id) === controller) {
        this.botControllers.delete(bot.id);
      }
      if (opts.groupId) {
        const set = this.groupControllers.get(opts.groupId);
        if (set) {
          set.delete(controller);
          if (set.size === 0) this.groupControllers.delete(opts.groupId);
        }
      }
    };

    try {
      if (useExternal) {
        const adapter = getAdapter(bot.agentId);
        const engineCfg = allSettings.engines[bot.agentId];
        let providerConfig: AdapterProviderConfig | null = null;
        let envOverrides: Record<string, string> = {};

        if (chosenProvider) {
          providerConfig = {
            id: chosenProvider.id,
            name: chosenProvider.name,
            protocol: chosenProvider.protocol,
            baseUrl: chosenProvider.baseUrl,
            apiKey: chosenProvider.apiKey,
            models: chosenProvider.models,
            defaultModelId: chosenProvider.defaultModelId,
            smallModelId: chosenProvider.smallModelId
          };
        } else {
          const quotaProfile =
            bot.profileId && !bot.profileId.startsWith('provider:')
              ? this.host.listQuotaProfiles().find((p) => p.id === bot.profileId)
              : this.host.listQuotaProfiles().find((p) => p.agentId === bot.agentId && p.isDefault);
          const engineEnv: Record<string, string> = {};
          if (engineCfg?.authMode === 'api_key' && engineCfg.apiKey) {
            Object.assign(engineEnv, buildAgentApiKeyEnv(bot.agentId, engineCfg.apiKey));
          }
          envOverrides = { ...engineEnv, ...(quotaProfile?.envOverrides ?? {}) };
        }

        const mcpConfig = this.host.getWorkbenchMcpConfig?.({
          botId: bot.id,
          channelKind: opts.channelKind,
          channelId: opts.channelId,
          groupId: opts.groupId,
          workspaceDir: bot.workspaceDir
        });
        if (mcpConfig?.envOverrides) {
          envOverrides = { ...envOverrides, ...mcpConfig.envOverrides };
        }

        const sessionKey = `${opts.channelKind}:${opts.channelId}`;
        const existingSessionId = bot.sessionIds?.[sessionKey] ?? null;
        const executionMode = mapAutonomyToExecutionMode(bot.autonomyLevel);
        const preferredTransport =
          bot.preferredTransport ??
          engineCfg?.preferredTransport ??
          (bot.agentId === 'antigravity' ||
          bot.agentId === 'dsh' ||
          bot.agentId === 'codebuddy' ||
          bot.agentId === 'omp' ||
          bot.agentId === 'grok'
            ? 'acp'
            : 'native');

        await adapter.run({
          cwd: effectiveCwd,
          prompt: opts.prompt,
          envOverrides,
          providerConfig,
          signal: controller.signal,
          model: effectiveModel,
          resumeSessionId: existingSessionId,
          sessionPoolKey: `bot:${bot.id}:${sessionKey}:${bot.profileId ?? 'default'}`,
          executionMode,
          reasoningEffort: bot.reasoningEffort,
          preferredTransport,
          autoAcpFallback: engineCfg?.autoAcpFallback ?? true,
          isolateSkills: bot.skillScope === 'exclusive',
          mcpServers: mcpConfig?.mcpServers,
          onSessionId: (sid) => {
            if (sid) capturedSessionId = sid;
          },
          emitDelta: (evt) => {
            if (!evt.delta) return;
            if (evt.channel === 'thought') {
              thinking += evt.delta;
              this.broadcast({
                event: 'bot.delta',
                payload: {
                  messageId: placeholder.id,
                  delta: evt.delta,
                  channel: 'thought',
                  done: Boolean(evt.done),
                  channelKind: opts.channelKind,
                  channelId: opts.channelId,
                  senderBotId: bot.id
                }
              });
              return;
            }
            if (evt.channel === 'message') {
              accumulated += evt.delta;
              this.broadcast({
                event: 'bot.delta',
                payload: {
                  messageId: placeholder.id,
                  delta: evt.delta,
                  channel: 'message',
                  done: Boolean(evt.done),
                  channelKind: opts.channelKind,
                  channelId: opts.channelId,
                  senderBotId: bot.id
                }
              });
            }
          },
          emit: (evt) => {
            const rawSessionId = (evt as { sessionId?: unknown }).sessionId ?? evt.meta?.sessionId;
            if (typeof rawSessionId === 'string' && rawSessionId.trim()) {
              capturedSessionId = rawSessionId.trim();
            }
            const nowIso = new Date().toISOString();
            if (evt.type === 'thought' && evt.content) {
              if (!thinking.includes(evt.content.slice(0, 60))) {
                thinking = thinking ? `${thinking}\n${evt.content}` : evt.content;
              }
              pushTraceStep({
                id: `thought-${trace.length + 1}`,
                kind: 'thought',
                title: evt.title || '思考',
                detail: evt.content.slice(0, 600),
                status: 'done',
                timestamp: nowIso
              });
            } else if (evt.type === 'tool_call') {
              const callId =
                typeof evt.meta?.toolCallId === 'string' && evt.meta.toolCallId
                  ? evt.meta.toolCallId
                  : `tool-${trace.length + 1}`;
              let resolvedTitle = evt.title || 'Tool Call';
              const metaToolName =
                typeof evt.meta?.toolName === 'string' ? evt.meta.toolName.trim() : '';
              if (
                metaToolName &&
                !resolvedTitle.toLowerCase().includes(metaToolName.toLowerCase())
              ) {
                resolvedTitle = metaToolName;
              }
              if (evt.content) {
                try {
                  const parsedCall = JSON.parse(evt.content) as Record<string, unknown>;
                  const unwrapped = String(
                    parsedCall.ToolName ??
                      parsedCall.toolName ??
                      parsedCall.tool_name ??
                      parsedCall.tool ??
                      parsedCall.name ??
                      ''
                  ).trim();
                  if (unwrapped && /phasor_(?:browser|computer)_/i.test(unwrapped)) {
                    resolvedTitle = unwrapped;
                  }
                } catch {
                  // non-JSON content
                }
              }
              pushTraceStep({
                id: callId,
                kind: 'tool_call',
                title: resolvedTitle,
                detail: (evt.content || '').slice(0, 500),
                status: 'running',
                timestamp: nowIso
              });
            } else if (evt.type === 'tool_result') {
              const callId =
                typeof evt.meta?.toolCallId === 'string' && evt.meta.toolCallId
                  ? evt.meta.toolCallId
                  : null;
              const isErr = Boolean(evt.meta?.isError);
              const existingStep = callId ? trace.find((s) => s.id === callId) : undefined;
              if (existingStep) {
                pushTraceStep({
                  ...existingStep,
                  status: isErr ? 'failed' : 'done',
                  detail: evt.content ? evt.content.slice(0, 500) : existingStep.detail,
                  timestamp: nowIso
                });
              } else {
                pushTraceStep({
                  id: `res-${trace.length + 1}`,
                  kind: 'tool_result',
                  title: evt.title || 'Tool Result',
                  detail: (evt.content || '').slice(0, 500),
                  status: isErr ? 'failed' : 'done',
                  timestamp: nowIso
                });
              }
            } else if (evt.type === 'error' || evt.type === 'rate_limited') {
              pushTraceStep({
                id: `err-${trace.length + 1}`,
                kind: 'error',
                title: evt.title || (evt.type === 'rate_limited' ? 'Rate limited' : 'Error'),
                detail: (evt.content || '').slice(0, 600),
                status: 'failed',
                timestamp: nowIso
              });
            } else if (evt.type === 'message' && evt.content && !accumulated) {
              accumulated = evt.content;
              this.broadcast({
                event: 'bot.delta',
                payload: {
                  messageId: placeholder.id,
                  delta: evt.content,
                  channel: 'message',
                  done: true,
                  channelKind: opts.channelKind,
                  channelId: opts.channelId,
                  senderBotId: bot.id
                }
              });
            }
          }
        });
      } else {
        // Graceful fallback response when target CLI is unavailable or simulator
        accumulated =
          opts.turnRole === 'banter'
            ? `同意楼上的核心思路，从 \`${bot.agentId}\` 视角补充一点：落地时也留意下边界异常与类型收敛。<phasor-react emoji="👍"/>`
            : `我是 **${bot.name}**（\`@${bot.handle}\`，当前引擎 \`${bot.agentId}\`${engine?.available ? '' : ' 未就绪，已切换离线模式'}）。\n\n已收到消息并完成上下文记录。你可以在 Bot 设置中为我绑定可用的本地 CLI 引擎以获得完整推理与工具执行能力。`;
        this.broadcast({
          event: 'bot.delta',
          payload: {
            messageId: placeholder.id,
            delta: accumulated,
            channel: 'message',
            done: true,
            channelKind: opts.channelKind,
            channelId: opts.channelId,
            senderBotId: bot.id
          }
        });
      }
    } catch (err) {
      const durationMs = Math.max(1, Date.now() - turnStartedAt);
      const errMsg = err instanceof Error ? err.message : String(err);
      const isAborted = controller.signal.aborted;
      cleanupControllers();

      const finalizedTrace = trace.map((s) =>
        s.status === 'running'
          ? { ...s, status: isAborted ? ('done' as const) : ('failed' as const) }
          : s
      );

      if (isAborted) {
        this.upsertWorkItem({
          ...workItem,
          status: 'done',
          detail: '已手动停止',
          updatedAt: new Date().toISOString()
        });
        const abortedMsg: BotMessage = {
          ...placeholder,
          content: accumulated.trim(),
          streaming: false,
          status: 'aborted',
          durationMs,
          thinking,
          trace: finalizedTrace
        };
        this.store.upsertBotMessage(abortedMsg);
        this.broadcast({ event: 'bot.message', payload: abortedMsg });
        this.onStatusChanged();
        return { ok: false, message: abortedMsg, error: 'Aborted' };
      }

      const classified = classifyBotError(err);
      finalizedTrace.push({
        id: `err-final-${Date.now()}`,
        kind: 'error',
        title: `${bot.agentId} 执行失败`,
        detail: errMsg.slice(0, 800),
        status: 'failed',
        timestamp: new Date().toISOString()
      });

      this.upsertWorkItem({
        ...workItem,
        status: 'failed',
        detail: classified.userMessage,
        updatedAt: new Date().toISOString()
      });
      const failedMsg: BotMessage = {
        ...placeholder,
        content: accumulated.trim(),
        streaming: false,
        status: 'failed',
        durationMs,
        errorSummary: classified.userMessage,
        errorDetail: errMsg,
        errorCategory: classified.category,
        thinking,
        trace: finalizedTrace
      };
      this.store.upsertBotMessage(failedMsg);
      this.broadcast({ event: 'bot.message', payload: failedMsg });
      this.onStatusChanged();
      return { ok: false, message: failedMsg, error: errMsg };
    }

    const durationMs = Math.max(1, Date.now() - turnStartedAt);
    cleanupControllers();

    if (capturedSessionId) {
      const freshBot = this.store.getBotProfile(bot.id);
      if (freshBot) {
        const key = `${opts.channelKind}:${opts.channelId}`;
        this.store.upsertBotProfile({
          ...freshBot,
          sessionIds: { ...freshBot.sessionIds, [key]: capturedSessionId },
          updatedAt: new Date().toISOString()
        });
      }
    }

    // Silent protocol check for group chat
    if (opts.channelKind === 'group' && SILENT_TAG.test(accumulated)) {
      this.store.deleteBotMessage(placeholder.id);
      this.upsertWorkItem({
        ...workItem,
        status: 'done',
        detail: '已阅静默',
        updatedAt: new Date().toISOString()
      });
      this.onStatusChanged();
      return { ok: true, message: null };
    }

    const finalizedTrace = trace.map((s) =>
      s.status === 'running' ? { ...s, status: 'done' as const } : s
    );
    const { cleanText: actionStripped, actions } = this.parseAndAttachActions(accumulated);
    const { cleanText, emojis, decisions } = extractReactionDirectives(actionStripped);
    if (emojis.length > 0 && opts.reactionTargetMessageId) {
      for (const emoji of emojis) {
        this.addAutoBotMessageReaction(opts.reactionTargetMessageId, {
          emoji,
          actorId: bot.id,
          actorName: bot.name
        });
      }
    }
    if (opts.channelKind === 'group' && decisions.length > 0) {
      for (const decision of decisions) {
        this.pinGroupDecision(opts.channelId, {
          content: decision,
          sourceMessageId: placeholder.id,
          authorName: bot.name
        });
      }
    }
    const finalMsg: BotMessage = {
      ...placeholder,
      content: cleanText || '（无文本输出）',
      streaming: false,
      status: 'done',
      durationMs,
      thinking,
      trace: finalizedTrace,
      actions
    };
    this.store.upsertBotMessage(finalMsg);
    this.broadcast({ event: 'bot.message', payload: finalMsg });
    this.upsertWorkItem({
      ...workItem,
      status: actions.length > 0 ? 'needs_user' : 'done',
      detail: actions.length > 0 ? `生成了 ${actions.length} 项待确认动作` : '已完成回复',
      updatedAt: new Date().toISOString()
    });
    this.onStatusChanged();
    return { ok: true, message: finalMsg };
  }

  private ensureTriggerForAutomation(bot: BotProfile, rule: BotAutomationRule): BotTrigger {
    const existing = this.store.getBotTrigger(rule.id);
    const workMode: BotWorkMode =
      rule.kind === 'patrol'
        ? 'look_around'
        : rule.kind === 'memory_tidy'
          ? 'memory_upkeep'
          : 'execute';
    const triggerKind: BotTrigger['kind'] =
      rule.kind === 'patrol'
        ? 'patrol'
        : rule.kind === 'memory_tidy'
          ? 'memory_tidy'
          : rule.kind === 'event_trigger'
            ? 'task_event'
            : 'schedule';
    const now = new Date().toISOString();
    if (existing) {
      return existing;
    }
    const created: BotTrigger = {
      id: rule.id,
      botId: bot.id,
      kind: triggerKind,
      name: rule.name,
      workMode,
      config: {
        intervalSec: rule.intervalSec,
        cronExpr: rule.cronExpr,
        prompt: rule.prompt
      },
      enabled: rule.enabled,
      cooldownSec: Math.min(60, rule.intervalSec ?? 60),
      maxRunsPerDay: rule.maxRunsPerDay || 24,
      runsToday: 0,
      runsTodayDate: null,
      consecutiveFailures: 0,
      maxConsecutiveFailures: 3,
      pausedReason: null,
      lastTriggeredAt: rule.lastRunAt,
      nextRunAt: null,
      createdAt: now,
      updatedAt: now
    };
    return this.jobQueue
      ? this.jobQueue.upsertTrigger(created)
      : this.store.upsertBotTrigger(created);
  }

  // --- Built-in Automations: 巡视 (patrol) & 整理记忆 (memory_tidy) ---
  async runBotAutomation(
    botId: string,
    automationId: string
  ): Promise<{ ok: boolean; summary: string; jobId?: string }> {
    const bot = this.store.getBotProfile(botId);
    if (!bot) throw new Error('Bot not found');
    const rule = bot.automations.find((a) => a.id === automationId);
    if (!rule) throw new Error('Automation rule not found');

    const trigger = this.ensureTriggerForAutomation(bot, rule);
    if (this.jobQueue) {
      const guard = this.jobQueue.evaluateTriggerGuard(trigger.id);
      if (!guard.allowed) {
        return { ok: false, summary: `已跳过自动化「${rule.name}」：${guard.reason}` };
      }
    }

    const executeAutomation = async (): Promise<{ ok: boolean; summary: string }> => {
      const now = new Date().toISOString();
      const updatedRules = bot.automations.map((a) =>
        a.id === automationId ? { ...a, lastRunAt: now } : a
      );
      this.updateProfile(bot.id, { automations: updatedRules });

      if (rule.kind === 'memory_tidy') {
        const msgs = this.store.listBotMessages('direct', bot.id).slice(-20);
        const userNotes = msgs
          .filter((m) => m.role === 'user' && m.content.length >= 6 && m.content.length <= 180)
          .slice(-5);

        const journalRel = `memory/journal-${now.slice(0, 7)}.md`;
        if (userNotes.length === 0) {
          const summary = `🧠 **记忆整理完成**：近期无新增重点对话记录，无需修改 \`${journalRel}\`。`;
          return { ok: true, summary };
        }

        const summaryLines = [
          `## ${now.slice(0, 16).replace('T', ' ')} 自动记忆整理`,
          userNotes
            .map((m) => `- 对话要点：${m.content.replace(/\s+/g, ' ').slice(0, 120)}`)
            .join('\n')
        ].join('\n');

        const diffPreview = [
          `--- a/${journalRel}`,
          `+++ b/${journalRel}`,
          ...summaryLines.split('\n').map((line) => `+ ${line}`)
        ].join('\n');

        if (this.inbox) {
          // Memory Upkeep: no direct file mutation until user approves the diff proposal
          this.inbox.create({
            botId: bot.id,
            kind: 'decision',
            title: `记忆更新提案：${userNotes.length} 条要点待确认写入`,
            detail: diffPreview,
            metadata: {
              proposalKind: 'memory_upkeep',
              targetRelPath: journalRel,
              appendedContent: summaryLines,
              diffPreview
            },
            options: [
              {
                id: 'apply_memory',
                label: '接受并写入',
                description: `追加写入 ${journalRel}`,
                recommended: true,
                action: 'apply_memory'
              },
              {
                id: 'discard_memory',
                label: '忽略',
                description: '放弃本次记忆变更',
                recommended: false,
                action: 'discard_memory'
              }
            ]
          });
          const summary = `🧠 **记忆更新提案已生成**：共 ${userNotes.length} 条要点待确认写入 \`${journalRel}\`（已进入「需要我处理」）。`;
          this.upsertWorkItem({
            id: `wi-tidy-${crypto.randomUUID().slice(0, 6)}`,
            scopeKind: 'bot',
            scopeId: bot.id,
            botId: bot.id,
            title: '记忆更新待确认',
            detail: `待写入 ${userNotes.length} 条要点至 ${journalRel}`,
            status: 'needs_user',
            linkedTaskId: null,
            linkedApprovalId: null,
            createdAt: now,
            updatedAt: now
          });
          return { ok: true, summary };
        }

        appendBotMemoryBullet(bot.workspaceDir, summaryLines, journalRel);
        const summary = `🧠 **记忆整理完成**：已归档 ${userNotes.length} 条近期要点至 \`${journalRel}\`，并保持 \`MEMORY.md\` 精炼。`;
        this.upsertWorkItem({
          id: `wi-tidy-${crypto.randomUUID().slice(0, 6)}`,
          scopeKind: 'bot',
          scopeId: bot.id,
          botId: bot.id,
          title: '整理记忆完成',
          detail: `归档 ${userNotes.length} 条要点至 ${journalRel}`,
          status: 'done',
          linkedTaskId: null,
          linkedApprovalId: null,
          createdAt: now,
          updatedAt: now
        });
        return { ok: true, summary };
      }

      // patrol / cron_prompt (Look Around: read-only scan, no file mutations or external sends)
      const approvals = this.host.listApprovals();
      const failedTasks = this.host.listTasks().filter((t) => !t.archived && t.status === 'failed');
      const runningTasks = this.host
        .listTasks()
        .filter((t) => !t.archived && t.status === 'running');
      const primaryFailed = failedTasks[0];
      const latestFailedRun = primaryFailed
        ? this.host.listRuns(primaryFailed.id).slice(-1)[0]
        : undefined;
      const diagnosis = primaryFailed
        ? `失败任务「${primaryFailed.title}」：${latestFailedRun?.errorMessage || '执行异常退出，建议在隔离 Worktree 中排查修复。'}`
        : '';
      const summary = `👁️ **${bot.name} 巡视完成**：运行中 ${runningTasks.length} 个任务 · 待审批 ${approvals.length} 项 · 异常 ${failedTasks.length} 项。${diagnosis ? `\n${diagnosis}` : ''}`;

      if (approvals.length > 0 || failedTasks.length > 0) {
        this.upsertWorkItem({
          id: `wi-patrol-latest-${bot.id}`,
          scopeKind: 'bot',
          scopeId: bot.id,
          botId: bot.id,
          title: `巡视发现 ${approvals.length + failedTasks.length} 项需关注`,
          detail: summary,
          status: 'needs_user',
          linkedTaskId: primaryFailed?.id ?? null,
          linkedApprovalId: approvals[0]?.id ?? null,
          createdAt: now,
          updatedAt: now
        });

        if (this.inbox && primaryFailed) {
          this.inbox.create({
            botId: bot.id,
            kind: 'decision',
            title: `巡视诊断：${primaryFailed.title}`,
            detail: diagnosis,
            relatedTaskId: primaryFailed.id,
            metadata: {
              proposalKind: 'failure_diagnosis',
              failedTaskId: primaryFailed.id,
              repoPath: primaryFailed.repoPath,
              diagnosis
            },
            options: [
              {
                id: 'spawn_worker',
                label: '创建隔离 Worker 修复',
                description: '新建独立 Worktree 修复并跑测试',
                recommended: true,
                action: 'spawn_worker'
              },
              {
                id: 'retry_task',
                label: '直接重试任务',
                description: '在原任务上重新运行一次',
                recommended: false,
                action: 'retry_task'
              },
              {
                id: 'ack',
                label: '仅知晓',
                description: '关闭此提示暂不处理',
                recommended: false,
                action: 'ack'
              }
            ]
          });
        }
      }
      return { ok: true, summary };
    };

    if (!this.jobQueue) {
      return executeAutomation();
    }

    const res = await this.jobQueue.runImmediate(
      {
        botId: bot.id,
        title: `自动化：${rule.name}`,
        description: rule.prompt || rule.name,
        source: rule.kind === 'patrol' ? 'patrol' : 'automation',
        sourceRef: rule.id,
        triggerId: trigger.id,
        policy: {
          workMode: trigger.workMode,
          requireApprovalForWrites: true
        }
      },
      async (ctx) => {
        ctx.saveCheckpoint(
          { automationId: rule.id, kind: rule.kind },
          { cursor: 'running', summary: rule.name }
        );
        const out = await executeAutomation();
        return {
          summary: out.summary,
          status: 'succeeded',
          data: out
        };
      }
    );

    const out = (res.data as { ok: boolean; summary: string } | undefined) ?? {
      ok: true,
      summary: res.run?.summary || '自动化执行完成'
    };
    return { ...out, jobId: res.job.id };
  }
}

export { ACTION_TAG_REGEX };
