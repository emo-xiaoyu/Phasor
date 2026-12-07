import { execFile, execFileSync, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  type AdapterProviderConfig,
  detectAgents,
  detectAgentsLive,
  getAdapter,
  getDetectedSystemProxy,
  inferProviderModelSpec,
  normalizeAnthropicSdkBaseUrl,
  normalizeOpenAiBaseUrl,
  setDiscoveryCacheFile,
  setRuntimeProxySettings
} from '@phasor/adapters';
import {
  buildForkPrompt,
  buildHandoverPrompt,
  captureGitDiff,
  commitWorktreeChanges,
  EventTreeStore,
  PhasorStore,
  provisionWorktree,
  removeWorktree
} from '@phasor/core';
import type {
  AgentDetection,
  AgentId,
  AllowedToolRule,
  ApprovalOption,
  ApprovalRequest,
  Artifact,
  BotActionKind,
  BotChatInput,
  BotGroup,
  BotMemoryItem,
  BotMessage,
  BotMessageSource,
  BotPlaybook,
  BotProfile,
  BotSkill,
  BotStateSnapshot,
  BotWorkspaceFile,
  CreateBotGroupInput,
  CreateBotProfileInput,
  UpdateBotGroupInput,
  UpdateBotProfileInput,
  UpsertBotSkillInput,
  ChannelWebhook,
  CreateQuotaProfileInput,
  CreateSkillInput,
  CreateTaskInput,
  DaemonLogEntry,
  DiffResponse,
  DirectoryEntryItem,
  DirectoryListingResponse,
  DirectoryRootItem,
  DiscoveredMcpServer,
  DiscoveredSkill,
  EventNode,
  ExecutionMode,
  ForkNodeInput,
  GitBranchInfo,
  GitCommitInfo,
  GitOverview,
  HandoverInput,
  LanAccessInfo,
  McpProbeResult,
  PhasorSettings,
  PickFolderResponse,
  ProviderModelSpec,
  QuotaProfile,
  ReasoningEffort,
  ResolveApprovalInput,
  Run,
  SpecialistPreset,
  StartRunInput,
  SystemDiagnostics,
  Task,
  TestProviderInput,
  TestProviderResult,
  UnifiedProvider,
  UpdateTaskInput,
  UpsertBotMemoryInput,
  UpsertBotPlaybookInput,
  UpsertSpecialistInput,
  WebhookEventType,
  WorktreeInfo,
  WsEvent,
  WslDistroInfo
} from '@phasor/protocol';
import { PhasorBotController } from './bot.js';
import {
  createPhasorSkill,
  deletePhasorSkill,
  discoverLocalMcpServers,
  discoverLocalSkills,
  dispatchWebhookPayload,
  getLanUrls,
  listWslDistros,
  probeMcpServer,
  readSkillMarkdown,
  syncCustomMcpToLocal,
  testSshHost
} from './extensions.js';
import { matchSpecialistMention, SPECIALIST_PRESETS } from './specialists.js';

type EventListener = (evt: WsEvent) => void;

const MENTION_REGEX = /^@(antigravity|agy|claude|codex|pi|dsh|gemini|opencode|simulator)\b\s*/i;

interface PendingApprovalEntry {
  request: ApprovalRequest;
  resolve: (result: { approved: boolean; optionId?: string; rememberAlways?: boolean }) => void;
}

export class PhasorRuntime {
  private readonly store: PhasorStore;
  private readonly trees: EventTreeStore;
  private readonly worktreesRoot: string;
  private readonly listeners = new Set<EventListener>();
  private readonly activeControllers = new Map<string, AbortController>();
  private readonly pendingApprovals = new Map<string, PendingApprovalEntry>();
  private readonly alwaysAllowedTools = new Map<string, Set<string>>();
  private readonly inFlightNodes = new Map<string, EventNode>();
  private readonly logs: DaemonLogEntry[] = [];
  private readonly startedAtMs = Date.now();
  private readonly bot: PhasorBotController;
  private refreshTimer: ReturnType<typeof setInterval> | null = null;
  private startupTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly dataDir: string) {
    this.store = new PhasorStore(dataDir);
    this.trees = new EventTreeStore(dataDir);
    this.worktreesRoot = path.join(dataDir, 'worktrees');
    setDiscoveryCacheFile(path.join(dataDir, 'agents-cache.json'));
    for (const [scopeKey, tools] of Object.entries(this.store.getAllowedToolsMap())) {
      this.alwaysAllowedTools.set(scopeKey, new Set(tools));
    }
    this.seedDetectedLocalProviders();
    this.healOrphanedRuns();
    this.healEmptyWorktrees();
    setRuntimeProxySettings(this.store.getSettings().proxy);
    this.log('info', 'daemon', `Phasor runtime initialized (dataDir=${dataDir})`);

    // Pre-warm live agent & quota discovery asynchronously after startup
    this.startupTimer = setTimeout(() => {
      void this.detectAgents(true)
        .then((list) => {
          this.log('info', 'discovery', `Probed ${list.filter((a) => a.available).length} available agents`);
          this.broadcast({ event: 'agents.updated', payload: list });
        })
        .catch(() => {});
    }, 150);
    this.startupTimer.unref?.();

    this.refreshTimer = setInterval(() => {
      void this.detectAgents(true)
        .then((list) => this.broadcast({ event: 'agents.updated', payload: list }))
        .catch(() => {});
    }, 300_000);
    this.refreshTimer.unref?.();

    this.bot = new PhasorBotController(this, this.store, dataDir, (evt) => this.broadcast(evt));
  }

  log(level: DaemonLogEntry['level'], scope: string, message: string): void {
    this.logs.push({
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      level,
      scope,
      message
    });
    if (this.logs.length > 150) {
      this.logs.splice(0, this.logs.length - 150);
    }
  }

  dispose(): void {
    if (this.startupTimer) {
      clearTimeout(this.startupTimer);
      this.startupTimer = null;
    }
    if (this.refreshTimer) {
      clearInterval(this.refreshTimer);
      this.refreshTimer = null;
    }
    this.bot.dispose();
  }

  getActiveRunCount(): number {
    return this.activeControllers.size;
  }

  private healOrphanedRuns(): void {
    const now = new Date().toISOString();
    let healedRuns = 0;
    for (const run of this.store.listRuns()) {
      if (run.status === 'running' || run.status === 'queued') {
        this.store.upsertRun({
          ...run,
          status: 'cancelled',
          errorMessage: 'Interrupted when daemon restarted.',
          endedAt: now
        });
        healedRuns += 1;
      }
    }
    let healedTasks = 0;
    for (const task of this.store.listTasks()) {
      if (task.status === 'running') {
        this.store.upsertTask({
          ...task,
          status: 'review',
          updatedAt: now
        });
        healedTasks += 1;
      }
    }
    if (healedRuns > 0 || healedTasks > 0) {
      this.log(
        'warn',
        'daemon',
        `Recovered ${healedRuns} orphaned run(s) and ${healedTasks} task(s) from previous daemon session`
      );
    }
  }

  private healEmptyWorktrees(): void {
    for (const task of this.store.listTasks()) {
      if (!task.useWorktree) continue;
      if (path.resolve(task.worktreePath) === path.resolve(task.repoPath)) continue;
      if (!fs.existsSync(task.worktreePath)) {
        this.store.upsertTask({
          ...task,
          worktreePath: task.repoPath,
          useWorktree: false
        });
        continue;
      }
      try {
        const entries = fs.readdirSync(task.worktreePath).filter((n) => n !== '.git');
        if (entries.length === 0) {
          removeWorktree(task.repoPath, task.worktreePath);
          this.store.upsertTask({
            ...task,
            worktreePath: task.repoPath,
            useWorktree: false
          });
          this.log('info', 'worktree', `Healed empty worktree for task "${task.title}" -> ${task.repoPath}`);
        }
      } catch {
        // Ignore directory inspection errors
      }
    }
  }

  private seedDetectedLocalProviders(): void {
    const settings = this.store.getSettings();
    const claudeCfg = settings.engines.claude;
    if (claudeCfg && claudeCfg.providers.length > 0) return;

    try {
      const rawPath = path.join(os.homedir(), '.claude', 'settings.json');
      if (!fs.existsSync(rawPath)) return;
      const parsed = JSON.parse(fs.readFileSync(rawPath, 'utf8')) as {
        env?: { ANTHROPIC_BASE_URL?: string };
      };
      const baseUrl = parsed.env?.ANTHROPIC_BASE_URL;
      if (!baseUrl) return;

      const nextEngines = { ...settings.engines };
      const providerId = 'local-claude-router';
      nextEngines.claude = {
        agentId: 'claude',
        enabled: claudeCfg?.enabled ?? true,
        showInStatusBar: claudeCfg?.showInStatusBar ?? true,
        customCommandPath: claudeCfg?.customCommandPath ?? null,
        authMode: 'provider',
        apiKey: claudeCfg?.apiKey ?? '',
        providers: [
          {
            id: providerId,
            name: 'Local Router (settings.json)',
            baseUrl,
            apiKey: '',
            enabled: true
          }
        ],
        activeProviderId: providerId,
        defaultModel: claudeCfg?.defaultModel ?? null,
        reasoningEffort: claudeCfg?.reasoningEffort ?? 'medium',
        defaultExecutionMode: claudeCfg?.defaultExecutionMode ?? 'accept-edits'
      };
      this.store.saveSettings({ ...settings, engines: nextEngines });
    } catch {
      // Ignore malformed local settings
    }
  }

  subscribe(listener: EventListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private broadcast(evt: WsEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(evt);
      } catch {
        // Isolate subscriber errors
      }
    }
    if (evt.event === 'run.updated' || evt.event === 'approval.requested') {
      this.bot?.onRuntimeEvent(evt);
    }
  }

  async detectAgents(forceRefresh = false): Promise<AgentDetection[]> {
    const live = await detectAgentsLive({ forceRefresh });
    const genericDefaults = new Set([
      'Antigravity Local Auth',
      'Claude Local Auth',
      'Codex Local Auth',
      'Pi Local Auth',
      'DSH Local Auth',
      'Gemini ACP Local Auth',
      'OpenCode ACP Local Auth'
    ]);
    const legacyModelMigration: Record<string, { model: string; effort?: ReasoningEffort }> = {
      'gemini-4-neon-low': { model: 'gemini-4-neon', effort: 'low' },
      'gemini-4-neon-medium': { model: 'gemini-4-neon', effort: 'medium' },
      'gemini-4-neon-high': { model: 'gemini-4-neon', effort: 'high' },
      'gemini-4-neon-xhigh': { model: 'gemini-4-neon', effort: 'xhigh' },
      'gemini-4-carbon-low': { model: 'gemini-4-carbon', effort: 'low' },
      'gemini-4-carbon-medium': { model: 'gemini-4-carbon', effort: 'medium' },
      'gemini-4-carbon-high': { model: 'gemini-4-carbon', effort: 'high' },
      'gemini-4-hydrogen-low': { model: 'gemini-4-hydrogen', effort: 'low' },
      'gemini-4-hydrogen-medium': { model: 'gemini-4-hydrogen', effort: 'medium' },
      'gemini-4-hydrogen-high': { model: 'gemini-4-hydrogen', effort: 'high' },
      'gemini-4-hydrogen-xhigh': { model: 'gemini-4-hydrogen', effort: 'xhigh' },
      'claude-opus-5-5-medium': { model: 'claude-opus-5-5', effort: 'medium' },
      'claude-opus-5-5-high': { model: 'claude-opus-5-5', effort: 'high' },
      'claude-sonnet-5-5-medium': { model: 'claude-sonnet-5-5', effort: 'medium' },
      'claude-sonnet-5-5-high': { model: 'claude-sonnet-5-5', effort: 'high' },
      'gemini-4-argon': { model: 'gemini-pro-orchestrator-argon' }
    };

    const codexAgent = live.find((a) => a.id === 'codex');
    const codexModelIds = new Set((codexAgent?.models ?? []).map((m) => m.id));

    for (const task of this.store.listTasks()) {
      if (task.activeAgentId === 'antigravity' && task.activeModel && legacyModelMigration[task.activeModel]) {
        const mig = legacyModelMigration[task.activeModel];
        this.updateTask(task.id, {
          activeModel: mig.model,
          ...(mig.effort ? { reasoningEffort: mig.effort } : {})
        });
      } else if (
        task.activeAgentId === 'codex' &&
        task.activeModel &&
        (task.activeModel === 'gpt-5.6-sol' || task.activeModel === 'gpt-5.6-terra') &&
        !codexModelIds.has(task.activeModel)
      ) {
        this.updateTask(task.id, {
          activeModel: codexAgent?.defaultModel ?? 'gpt-6.2-sol'
        });
      }
    }

    for (const agent of live) {
      const profiles = this.store.listQuotaProfiles();
      const def = profiles.find((p) => p.agentId === agent.id && p.isDefault);
      const activeAccount = agent.accounts.find((a) => a.isActive) ?? agent.accounts[0];

      if (def) {
        const patch: Partial<QuotaProfile> = {};
        if (activeAccount && genericDefaults.has(def.name)) {
          patch.name = activeAccount.label;
          patch.envOverrides = activeAccount.envOverrides;
        }
        if (activeAccount?.email && def.accountEmail !== activeAccount.email) {
          patch.accountEmail = activeAccount.email;
        }
        if (activeAccount?.plan && def.planLabel !== activeAccount.plan) {
          patch.planLabel = activeAccount.plan;
        }
        if (agent.liveQuotaPercent !== null && def.quotaUsedPercent !== agent.liveQuotaPercent) {
          patch.quotaUsedPercent = agent.liveQuotaPercent;
          patch.status =
            agent.liveQuotaPercent >= 100
              ? 'exhausted'
              : agent.liveQuotaPercent >= 85
                ? 'warning'
                : 'healthy';
        } else if (!agent.hasQuotaData && agent.id !== 'simulator' && def.quotaUsedPercent > 0 && def.status !== 'exhausted') {
          patch.quotaUsedPercent = 0;
          patch.status = 'healthy';
        }
        if (Object.keys(patch).length > 0) {
          this.updateQuotaProfile(def.id, patch);
        }
      }

      // Auto-register or enrich any additional discovered local accounts as QuotaProfiles
      for (const acct of agent.accounts) {
        if (acct.id === activeAccount?.id && def) continue;
        const existing = this.store.getQuotaProfile(acct.id);
        if (!existing) {
          const created: QuotaProfile = {
            id: acct.id,
            name: acct.label,
            agentId: agent.id,
            envOverrides: acct.envOverrides ?? {},
            quotaUsedPercent: 0,
            status: 'healthy',
            isDefault: false,
            autoFallback: true,
            fallbackAgentId: null,
            fallbackProfileId: null,
            accountEmail: acct.email ?? null,
            planLabel: acct.plan ?? null,
            updatedAt: new Date().toISOString()
          };
          this.store.upsertQuotaProfile(created);
          this.broadcast({ event: 'quota.updated', payload: created });
        } else {
          const patch: Partial<QuotaProfile> = {};
          if (!existing.accountEmail && acct.email) patch.accountEmail = acct.email;
          if (!existing.planLabel && acct.plan) patch.planLabel = acct.plan;
          if (Object.keys(patch).length > 0) {
            this.updateQuotaProfile(existing.id, patch);
          }
        }
      }
    }

    return live;
  }

  listSpecialists(): SpecialistPreset[] {
    return this.store.listSpecialists(SPECIALIST_PRESETS);
  }

  upsertSpecialist(input: UpsertSpecialistInput): SpecialistPreset {
    const preset: SpecialistPreset = {
      id: input.id || crypto.randomUUID(),
      handle: input.handle.replace(/^@+/, '').trim(),
      nameZh: input.nameZh.trim(),
      nameEn: input.nameEn.trim(),
      descZh: input.descZh.trim(),
      descEn: input.descEn.trim(),
      preferredAgentId: input.preferredAgentId,
      preferredModel: input.preferredModel ?? null,
      systemInstruction: input.systemInstruction.trim()
    };
    return this.store.upsertSpecialist(preset);
  }

  deleteSpecialist(id: string): boolean {
    return this.store.deleteSpecialist(id);
  }

  getSanitizedSettings(): PhasorSettings {
    const raw = this.store.getSettings();
    const engines: PhasorSettings['engines'] = {};
    for (const [id, cfg] of Object.entries(raw.engines)) {
      engines[id] = {
        ...cfg,
        hasApiKey: Boolean(cfg.apiKey),
        apiKey: cfg.apiKey ? '••••••••' : '',
        providers: cfg.providers.map((p) => ({
          ...p,
          apiKey: p.apiKey ? '••••••••' : ''
        }))
      };
    }
    const channels = {
      ...raw.channels,
      accessToken: raw.channels.accessToken ? '••••••••' : '',
      webhooks: raw.channels.webhooks.map((w) => ({
        ...w,
        secret: w.secret ? '••••••••' : ''
      }))
    };
    const providers = (raw.providers ?? []).map((p) => ({
      ...p,
      hasApiKey: Boolean(p.apiKey),
      apiKey: p.apiKey ? '••••••••' : ''
    }));
    const taskPlugins = (raw.taskPlugins ?? []).map((pl) => {
      const sanitizedCfg: Record<string, string> = {};
      let hasToken = false;
      for (const [k, v] of Object.entries(pl.config ?? {})) {
        if (/token|key|secret|password/i.test(k)) {
          if (v) hasToken = true;
          sanitizedCfg[k] = v ? '••••••••' : '';
        } else {
          sanitizedCfg[k] = v;
        }
      }
      return { ...pl, hasToken, config: sanitizedCfg };
    });
    const bot = {
      ...raw.bot,
      im: {
        ...raw.bot.im,
        hasTelegramToken: Boolean(raw.bot.im.telegramBotToken),
        telegramBotToken: raw.bot.im.telegramBotToken ? '••••••••' : '',
        hasFeishuSecret: Boolean(raw.bot.im.feishuAppSecret),
        feishuAppSecret: raw.bot.im.feishuAppSecret ? '••••••••' : '',
        feishuVerificationToken: raw.bot.im.feishuVerificationToken ? '••••••••' : ''
      }
    };
    return { ...raw, engines, channels, providers, taskPlugins, bot };
  }

  updateSettings(patch: Partial<PhasorSettings>): PhasorSettings {
    const cur = this.store.getSettings();
    const nextEngines: PhasorSettings['engines'] = { ...cur.engines };

    if (patch.engines) {
      for (const [id, incoming] of Object.entries(patch.engines)) {
        const prev = cur.engines[id];
        const resolvedApiKey =
          incoming.apiKey === '••••••••' ? (prev?.apiKey ?? '') : (incoming.apiKey ?? '');
        const prevProvMap = new Map((prev?.providers ?? []).map((p) => [p.id, p]));
        const resolvedProviders = (incoming.providers ?? []).map((p) => ({
          ...p,
          apiKey: p.apiKey === '••••••••' ? (prevProvMap.get(p.id)?.apiKey ?? '') : (p.apiKey ?? '')
        }));
        nextEngines[id] = {
          ...incoming,
          apiKey: resolvedApiKey,
          providers: resolvedProviders
        };
      }
    }

    let nextChannels = cur.channels;
    if (patch.channels) {
      const prevWhMap = new Map(cur.channels.webhooks.map((w) => [w.id, w]));
      nextChannels = {
        ...cur.channels,
        ...patch.channels,
        accessToken:
          patch.channels.accessToken === '••••••••'
            ? cur.channels.accessToken
            : (patch.channels.accessToken ?? cur.channels.accessToken),
        webhooks: (patch.channels.webhooks ?? cur.channels.webhooks).map((w) => ({
          ...w,
          secret: w.secret === '••••••••' ? (prevWhMap.get(w.id)?.secret ?? '') : (w.secret ?? '')
        }))
      };
    }

    let nextProviders = cur.providers ?? [];
    if (patch.providers) {
      const prevMap = new Map(nextProviders.map((p) => [p.id, p]));
      nextProviders = patch.providers.map((p) => ({
        ...p,
        apiKey: p.apiKey === '••••••••' ? (prevMap.get(p.id)?.apiKey ?? '') : (p.apiKey ?? '')
      }));
    }

    let nextTaskPlugins = cur.taskPlugins ?? [];
    if (patch.taskPlugins) {
      const prevMap = new Map(nextTaskPlugins.map((pl) => [pl.id, pl]));
      nextTaskPlugins = patch.taskPlugins.map((pl) => {
        const prevCfg = prevMap.get(pl.id)?.config ?? {};
        const mergedCfg: Record<string, string> = {};
        for (const [k, v] of Object.entries(pl.config ?? {})) {
          mergedCfg[k] = v === '••••••••' ? (prevCfg[k] ?? '') : v;
        }
        return { ...pl, config: mergedCfg };
      });
    }

    let nextBot = cur.bot;
    if (patch.bot) {
      const incomingIm = patch.bot.im ?? cur.bot.im;
      nextBot = {
        ...cur.bot,
        ...patch.bot,
        im: {
          ...cur.bot.im,
          ...incomingIm,
          telegramBotToken:
            incomingIm.telegramBotToken === '••••••••'
              ? cur.bot.im.telegramBotToken
              : (incomingIm.telegramBotToken ?? cur.bot.im.telegramBotToken),
          feishuAppSecret:
            incomingIm.feishuAppSecret === '••••••••'
              ? cur.bot.im.feishuAppSecret
              : (incomingIm.feishuAppSecret ?? cur.bot.im.feishuAppSecret),
          feishuVerificationToken:
            incomingIm.feishuVerificationToken === '••••••••'
              ? cur.bot.im.feishuVerificationToken
              : (incomingIm.feishuVerificationToken ?? cur.bot.im.feishuVerificationToken)
        }
      };
    }

    const next: PhasorSettings = {
      engines: nextEngines,
      proxy: patch.proxy ? { ...cur.proxy, ...patch.proxy } : cur.proxy,
      quotaDisplay: patch.quotaDisplay
        ? { ...cur.quotaDisplay, ...patch.quotaDisplay }
        : cur.quotaDisplay,
      accounts: patch.accounts ? { ...cur.accounts, ...patch.accounts } : cur.accounts,
      providers: nextProviders,
      notifications: patch.notifications
        ? { ...cur.notifications, ...patch.notifications }
        : cur.notifications,
      taskPlugins: nextTaskPlugins,
      permissions: patch.permissions
        ? { ...cur.permissions, ...patch.permissions }
        : cur.permissions,
      git: patch.git ? { ...cur.git, ...patch.git } : cur.git,
      projects: patch.projects ?? cur.projects,
      snippets: patch.snippets ?? cur.snippets,
      skills: patch.skills ? { ...cur.skills, ...patch.skills } : cur.skills,
      mcp: patch.mcp ? { ...cur.mcp, ...patch.mcp } : cur.mcp,
      channels: nextChannels,
      remote: patch.remote ? { ...cur.remote, ...patch.remote } : cur.remote,
      board: patch.board ? { ...cur.board, ...patch.board } : cur.board,
      general: patch.general ? { ...cur.general, ...patch.general } : cur.general,
      bot: nextBot
    };
    this.store.saveSettings(next);
    setRuntimeProxySettings(next.proxy);
    if (patch.providers) {
      const providerById = new Map(nextProviders.map((p) => [p.id, p]));
      for (const task of this.store.listTasks()) {
        if (!task.activeProfileId?.startsWith('provider:')) continue;
        const provId = task.activeProfileId.slice('provider:'.length);
        const prov = providerById.get(provId);
        const stillValid = Boolean(
          prov &&
            prov.enabled &&
            prov.apiKey &&
            prov.targetAgents.includes(task.activeAgentId) &&
            (task.activeAgentId !== 'codex' || prov.protocol === 'openai')
        );
        if (!stillValid) {
          const fallbackProfile =
            this.store.listQuotaProfiles().find((q) => q.agentId === task.activeAgentId && q.isDefault)?.id ??
            this.store.listQuotaProfiles().find((q) => q.agentId === task.activeAgentId)?.id ??
            null;
          this.updateTask(task.id, {
            activeProfileId: fallbackProfile,
            activeModel: null
          });
        }
      }
    }
    if (patch.bot) {
      this.bot.syncLifecycle();
    }
    this.log('info', 'settings', `Updated settings (${Object.keys(patch).join(', ')})`);
    return this.getSanitizedSettings();
  }

  getBotState(): BotStateSnapshot {
    return this.bot.getStateSnapshot();
  }

  toggleBot(enabled: boolean): BotStateSnapshot {
    const cur = this.store.getSettings();
    this.store.saveSettings({
      ...cur,
      bot: { ...cur.bot, enabled }
    });
    this.bot.syncLifecycle();
    this.log('info', 'bot', `Phasor Bot ${enabled ? 'enabled' : 'disabled'}`);
    return this.bot.getStateSnapshot();
  }

  chatWithBot(
    messageOrInput: string | BotChatInput,
    source: BotMessageSource = 'desktop',
    repoPath?: string
  ): Promise<BotMessage | BotMessage[]> {
    if (typeof messageOrInput === 'string') {
      return this.bot.handleChatMessage(messageOrInput, source, repoPath);
    }
    return this.bot.sendChannelMessage(messageOrInput);
  }

  cancelBotChat(botId?: string): boolean {
    return this.bot.cancelActiveChat(botId);
  }

  clearBotMessages(channelKind?: 'direct' | 'group', channelId?: string): void {
    this.bot.clearMessages(channelKind, channelId);
  }

  listBotProfiles(): BotProfile[] {
    return this.bot.listProfiles();
  }

  createBotProfile(input: CreateBotProfileInput): BotProfile {
    return this.bot.createProfile(input);
  }

  updateBotProfile(id: string, patch: UpdateBotProfileInput): BotProfile | null {
    return this.bot.updateProfile(id, patch);
  }

  deleteBotProfile(id: string): boolean {
    return this.bot.deleteProfile(id);
  }

  retryBotBootstrap(id: string): Promise<BotProfile | null> {
    return this.bot.retryBootstrap(id);
  }

  listBotFiles(botId: string): BotWorkspaceFile[] {
    return this.bot.listBotFiles(botId);
  }

  readBotFile(botId: string, relPath: string): BotWorkspaceFile {
    return this.bot.readBotFile(botId, relPath);
  }

  writeBotFile(botId: string, relPath: string, content: string): BotWorkspaceFile {
    return this.bot.writeBotFile(botId, relPath, content);
  }

  listBotSkills(botId: string): BotSkill[] {
    return this.bot.listBotSkills(botId);
  }

  upsertBotSkill(botId: string, input: UpsertBotSkillInput): BotSkill {
    return this.bot.upsertBotSkill(botId, input);
  }

  toggleBotSkill(botId: string, slug: string, enabled: boolean): BotSkill | null {
    return this.bot.toggleBotSkill(botId, slug, enabled);
  }

  deleteBotSkill(botId: string, slug: string): boolean {
    return this.bot.deleteBotSkill(botId, slug);
  }

  importLocalSkillToBot(botId: string, skillId: string): BotSkill {
    const discovered = this.listSkills().find((s) => s.id === skillId);
    if (!discovered) {
      throw new Error('Local skill not found');
    }
    const raw = fs.readFileSync(discovered.skillFilePath, 'utf8');
    const fmMatch = raw.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n?([\s\S]*)$/);
    const body = (fmMatch ? fmMatch[1] : raw).trim() || raw.trim();
    const slug = path.basename(discovered.dirPath) || discovered.name;
    return this.bot.upsertBotSkill(botId, {
      slug,
      name: discovered.name,
      description: discovered.description || '',
      triggers: [],
      enabled: true,
      content: body
    });
  }

  runBotAutomation(botId: string, automationId: string): Promise<{ ok: boolean; summary: string }> {
    return this.bot.runBotAutomation(botId, automationId);
  }

  listBotGroups(): BotGroup[] {
    return this.bot.listGroups();
  }

  createBotGroup(input: CreateBotGroupInput): BotGroup {
    return this.bot.createGroup(input);
  }

  updateBotGroup(id: string, patch: UpdateBotGroupInput): BotGroup | null {
    return this.bot.updateGroup(id, patch);
  }

  deleteBotGroup(id: string): boolean {
    return this.bot.deleteGroup(id);
  }

  saveAttachment(input: {
    name: string;
    mimeType: string;
    dataBase64: string;
  }): {
    id: string;
    name: string;
    mimeType: string;
    filePath: string;
    sizeBytes: number;
    isImage: boolean;
  } {
    const rawBase64 = input.dataBase64.replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(rawBase64, 'base64');
    if (buffer.length > 15 * 1024 * 1024) {
      throw new Error('Attachment exceeds 15MB limit');
    }
    const id = crypto.randomUUID().slice(0, 8);
    const safeName = (input.name || 'attachment')
      .replace(/[\\/:*?"<>|]/g, '_')
      .replace(/\s+/g, '_')
      .slice(-80);
    const dir = path.join(this.dataDir, 'attachments');
    fs.mkdirSync(dir, { recursive: true });
    const filePath = path.join(dir, `${id}-${safeName}`);
    fs.writeFileSync(filePath, buffer);
    const isImage =
      input.mimeType.startsWith('image/') ||
      /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(safeName);
    return {
      id,
      name: input.name || safeName,
      mimeType: input.mimeType || 'application/octet-stream',
      filePath,
      sizeBytes: buffer.length,
      isImage
    };
  }

  executeBotAction(input: {
    messageId?: string;
    actionId?: string;
    kind: BotActionKind;
    payload: Record<string, unknown>;
  }): Promise<{ ok: boolean; resultText: string; taskId?: string }> {
    return this.bot.executeAction(input);
  }

  runBotPatrol(manual = true): Promise<{ alertsCreated: number; summary: string }> {
    return this.bot.runPatrol(manual);
  }

  generateBotBriefing(): BotMessage {
    return this.bot.generateBriefing('briefing');
  }

  upsertBotMemory(input: UpsertBotMemoryInput): BotMemoryItem {
    return this.bot.upsertMemory(input);
  }

  deleteBotMemory(id: string): boolean {
    return this.bot.deleteMemory(id);
  }

  upsertBotPlaybook(input: UpsertBotPlaybookInput): BotPlaybook {
    return this.bot.upsertPlaybook(input);
  }

  deleteBotPlaybook(id: string): boolean {
    return this.bot.deletePlaybook(id);
  }

  runBotPlaybook(id: string, topic?: string, repoPath?: string) {
    return this.bot.runPlaybook(id, topic, repoPath);
  }

  testBotIm(channel: 'telegram' | 'feishu'): Promise<{ ok: boolean; detail: string }> {
    return this.bot.testImConnection(channel);
  }

  handleFeishuBotWebhook(body: Record<string, unknown>): Promise<Record<string, unknown>> {
    return this.bot.handleFeishuInboundWebhook(body);
  }

  getSystemProxyInfo(): { systemProxy: string | null } {
    return { systemProxy: getDetectedSystemProxy() };
  }

  async testEndpointConnectivity(urlStr: string): Promise<{
    ok: boolean;
    latencyMs: number;
    status: number | null;
    detail: string;
  }> {
    const started = Date.now();
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(urlStr, { method: 'GET', signal: controller.signal });
      clearTimeout(timer);
      return {
        ok: res.status < 500,
        latencyMs: Date.now() - started,
        status: res.status,
        detail: `HTTP ${res.status} (${Date.now() - started}ms)`
      };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Date.now() - started,
        status: null,
        detail: err instanceof Error ? err.message : String(err)
      };
    }
  }

  async openLocalPath(targetPath: string): Promise<boolean> {
    const knownPaths = new Set<string>([this.dataDir, path.join(this.dataDir, 'skills')]);
    for (const agent of await this.detectAgents(false)) {
      if (agent.configFilePath) knownPaths.add(path.resolve(agent.configFilePath));
    }
    for (const task of this.store.listTasks()) {
      knownPaths.add(path.resolve(task.worktreePath));
      knownPaths.add(path.resolve(task.repoPath));
    }
    for (const proj of this.store.getSettings().projects) {
      knownPaths.add(path.resolve(proj.repoPath));
    }
    for (const sk of this.listSkills()) {
      knownPaths.add(path.resolve(sk.dirPath));
      knownPaths.add(path.resolve(sk.skillFilePath));
    }
    for (const srv of this.listMcpServers()) {
      if (srv.configPath) knownPaths.add(path.resolve(srv.configPath));
    }
    const resolved = path.resolve(targetPath);
    if (!knownPaths.has(resolved)) return false;

    const dir = fs.existsSync(resolved) ? resolved : path.dirname(resolved);
    if (process.platform === 'win32') {
      const args = fs.existsSync(resolved) && fs.statSync(resolved).isFile()
        ? ['/select,', resolved]
        : [dir];
      spawn('explorer.exe', args, { detached: true, stdio: 'ignore' }).unref();
    } else {
      const cmd = process.platform === 'darwin' ? 'open' : 'xdg-open';
      spawn(cmd, [dir], { detached: true, stdio: 'ignore' }).unref();
    }
    return true;
  }

  listWorkspaceFiles(taskId: string): string[] {
    const task = this.store.getTask(taskId);
    if (!task || !fs.existsSync(task.worktreePath)) return [];

    const maxFiles = 1500;
    const changed = captureGitDiff(task.worktreePath).changedFiles;
    const files: string[] = [];
    const seen = new Set<string>();
    const isIgnoredPath = (rel: string) => {
      const normalized = rel.replace(/\\/g, '/');
      return (
        normalized === '.git' ||
        normalized.startsWith('.git/') ||
        normalized.includes('/.git/') ||
        normalized === 'node_modules' ||
        normalized.startsWith('node_modules/') ||
        normalized.includes('/node_modules/') ||
        normalized === 'dist' ||
        normalized.startsWith('dist/') ||
        normalized.includes('/dist/')
      );
    };

    for (const f of changed) {
      const normalized = f.replace(/\\/g, '/');
      if (!normalized || isIgnoredPath(normalized) || seen.has(normalized)) continue;
      seen.add(normalized);
      files.push(normalized);
    }

    try {
      const out = execFileSync(
        'git',
        ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
        {
          cwd: task.worktreePath,
          encoding: 'utf8',
          maxBuffer: 8 * 1024 * 1024,
          stdio: ['ignore', 'pipe', 'ignore']
        }
      );
      for (const entry of out.split('\0')) {
        const trimmed = entry.trim().replace(/\\/g, '/');
        if (!trimmed || isIgnoredPath(trimmed) || seen.has(trimmed)) continue;
        seen.add(trimmed);
        files.push(trimmed);
        if (files.length >= maxFiles) break;
      }
      if (files.length > 0) {
        return files;
      }
    } catch {
      // Fall back to directory walk when git ls-files is unavailable
    }

    const walk = (dir: string, relBase: string, depth: number) => {
      if (depth > 6 || files.length >= maxFiles) return;
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (files.length >= maxFiles) break;
        if (entry.name === '.git' || entry.name === 'node_modules' || entry.name === 'dist') continue;
        const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
        if (entry.isDirectory()) {
          walk(path.join(dir, entry.name), rel, depth + 1);
        } else if (entry.isFile() && !seen.has(rel)) {
          seen.add(rel);
          files.push(rel);
        }
      }
    };
    walk(task.worktreePath, '', 0);
    return files;
  }

  listTasks(): Task[] {
    return this.store.listTasks();
  }

  getTask(id: string): Task | undefined {
    return this.store.getTask(id);
  }

  createTask(input: CreateTaskInput): Task {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const settings = this.store.getSettings();
    const effectiveRoot = settings.git.worktreesRoot.trim() || this.worktreesRoot;
    const provisioned = provisionWorktree({
      repoPath: input.repoPath,
      taskId: id,
      title: input.title,
      worktreesRoot: effectiveRoot,
      useWorktree: input.useWorktree,
      branchPrefix: settings.git.branchPrefix
    });

    const defaultProfile =
      input.activeProfileId ??
      this.store.listQuotaProfiles().find((p) => p.agentId === input.activeAgentId && p.isDefault)?.id ??
      null;

    const engineCfg = settings.engines[input.activeAgentId];
    const task: Task = {
      id,
      title: input.title,
      description: input.description,
      repoPath: path.resolve(input.repoPath),
      branchName: provisioned.branchName,
      worktreePath: provisioned.worktreePath,
      useWorktree: provisioned.isolated,
      status: 'todo',
      activeAgentId: input.activeAgentId,
      activeProfileId: defaultProfile,
      activeModel: input.activeModel ?? null,
      executionMode: input.executionMode ?? settings.permissions.defaultExecutionMode ?? 'accept-edits',
      reasoningEffort: input.reasoningEffort ?? engineCfg?.reasoningEffort ?? 'medium',
      preferredTransport: input.preferredTransport ?? 'native',
      previewUrl: input.previewUrl,
      sessionIds: {},
      kind: input.kind ?? 'task',
      priority: input.priority ?? 'normal',
      tags: input.tags ?? [],
      checklist: input.checklist ?? [],
      archived: false,
      createdAt: now,
      updatedAt: now
    };

    this.store.upsertTask(task);
    this.broadcast({ event: 'task.updated', payload: task });
    return task;
  }

  updateTask(id: string, patch: UpdateTaskInput): Task | null {
    const existing = this.store.getTask(id);
    if (!existing) return null;
    const updated: Task = {
      ...existing,
      ...patch,
      updatedAt: new Date().toISOString()
    };

    if (
      patch.status === 'done' &&
      existing.status !== 'done' &&
      existing.useWorktree &&
      this.store.getSettings().git.autoCleanupOnDone
    ) {
      removeWorktree(existing.repoPath, existing.worktreePath);
      updated.worktreePath = existing.repoPath;
      updated.useWorktree = false;
    }

    this.store.upsertTask(updated);
    this.broadcast({ event: 'task.updated', payload: updated });
    return updated;
  }

  listWorktrees(): WorktreeInfo[] {
    return this.store.listTasks().map((task) => {
      const isolated = path.resolve(task.worktreePath) !== path.resolve(task.repoPath);
      const exists = fs.existsSync(task.worktreePath);
      const changedFilesCount = exists ? captureGitDiff(task.worktreePath).changedFiles.length : 0;
      return {
        taskId: task.id,
        taskTitle: task.title,
        taskStatus: task.status,
        repoPath: task.repoPath,
        branchName: task.branchName,
        worktreePath: task.worktreePath,
        isolated,
        exists,
        changedFilesCount
      };
    });
  }

  cleanupTaskWorktree(taskId: string): Task | null {
    const existing = this.store.getTask(taskId);
    if (!existing) return null;
    this.cancelTaskRuns(taskId);
    removeWorktree(existing.repoPath, existing.worktreePath);
    return this.updateTask(taskId, {
      useWorktree: false,
      worktreePath: existing.repoPath
    } as UpdateTaskInput);
  }

  commitTaskChanges(taskId: string, message: string): { commitSha: string; summary: string } {
    const task = this.store.getTask(taskId);
    if (!task) {
      throw new Error(`Task not found: ${taskId}`);
    }
    const gitCfg = this.store.getSettings().git;
    const result = commitWorktreeChanges({
      worktreePath: task.worktreePath,
      message,
      authorName: gitCfg.gitAuthorName,
      authorEmail: gitCfg.gitAuthorEmail
    });
    const latestNode = this.trees.getLatestNode(taskId);
    this.appendNode({
      taskId,
      runId: 'git-commit',
      parentId: latestNode?.id ?? null,
      type: 'status',
      agentId: task.activeAgentId,
      title: `Git Commit (${result.commitSha})`,
      content: `${message.trim()}\n\n${result.summary}`,
      meta: { commitSha: result.commitSha }
    });
    return result;
  }

  listAllowedTools(): AllowedToolRule[] {
    const tasksById = new Map(this.store.listTasks().map((t) => [t.id, t]));
    const rules: AllowedToolRule[] = [];
    for (const [scopeKey, tools] of this.alwaysAllowedTools.entries()) {
      const idx = scopeKey.lastIndexOf(':');
      if (idx <= 0) continue;
      const taskId = scopeKey.slice(0, idx);
      const agentId = scopeKey.slice(idx + 1) as AgentId;
      const taskTitle = tasksById.get(taskId)?.title ?? taskId.slice(0, 8);
      for (const toolName of tools) {
        rules.push({ scopeKey, taskId, taskTitle, agentId, toolName });
      }
    }
    return rules;
  }

  revokeAllowedTool(scopeKey: string, toolName?: string): boolean {
    const set = this.alwaysAllowedTools.get(scopeKey);
    if (set) {
      if (!toolName) {
        this.alwaysAllowedTools.delete(scopeKey);
      } else {
        set.delete(toolName);
        if (set.size === 0) {
          this.alwaysAllowedTools.delete(scopeKey);
        }
      }
    }
    return this.store.removeAllowedTool(scopeKey, toolName);
  }

  // Batch 3: Skills, MCP, Channels & Remote
  listSkills(): DiscoveredSkill[] {
    return discoverLocalSkills(this.dataDir, this.store.getSettings().skills);
  }

  readSkillContent(skillFilePath: string): string | null {
    return readSkillMarkdown(skillFilePath, this.dataDir, this.store.getSettings().skills.extraSkillDirs);
  }

  createSkill(input: CreateSkillInput): DiscoveredSkill {
    const created = createPhasorSkill(this.dataDir, input);
    this.log('info', 'skills', `Created custom skill: ${created.id}`);
    return created;
  }

  deleteSkill(slugOrId: string): boolean {
    const ok = deletePhasorSkill(this.dataDir, slugOrId);
    if (ok) this.log('info', 'skills', `Deleted custom skill: ${slugOrId}`);
    return ok;
  }

  listMcpServers(): DiscoveredMcpServer[] {
    return discoverLocalMcpServers(this.store.getSettings().mcp.servers);
  }

  async probeMcp(target: {
    transport: 'stdio' | 'http';
    command?: string | null;
    args?: string[];
    url?: string | null;
  }): Promise<McpProbeResult> {
    const res = await probeMcpServer(target);
    this.log(res.ok ? 'info' : 'warn', 'mcp', `Probed MCP (${target.command || target.url}): ${res.detail}`);
    return res;
  }

  syncMcpToLocal(): { syncedPaths: string[] } {
    const res = syncCustomMcpToLocal(this.store.getSettings().mcp.servers);
    this.log('info', 'mcp', `Synced custom MCP servers to ${res.syncedPaths.length} local config(s)`);
    return res;
  }

  getLanAccessInfo(host: string, port: number): LanAccessInfo {
    return {
      host,
      port,
      lanUrls: getLanUrls(port),
      allowLanAccess: this.store.getSettings().channels.allowLanAccess
    };
  }

  async testWebhook(webhook: ChannelWebhook): Promise<{ ok: boolean; status: number | null; detail: string }> {
    const saved = this.store.getSettings().channels.webhooks.find((w) => w.id === webhook.id);
    const resolved: ChannelWebhook = {
      ...webhook,
      secret: webhook.secret === '••••••••' ? (saved?.secret ?? '') : webhook.secret
    };
    const res = await dispatchWebhookPayload(
      resolved,
      'Connectivity Test',
      'Phasor webhook delivery check succeeded.'
    );
    this.log(res.ok ? 'info' : 'warn', 'channels', `Webhook test (${resolved.name}): ${res.detail}`);
    return res;
  }

  private fireWebhooks(eventType: WebhookEventType, title: string, text: string): void {
    const webhooks = this.store.getSettings().channels.webhooks;
    for (const wh of webhooks) {
      if (!wh.enabled || !wh.events.includes(eventType)) continue;
      void dispatchWebhookPayload(wh, title, text).catch(() => {});
    }
  }

  getWslDistros(): Promise<WslDistroInfo[]> {
    return listWslDistros();
  }

  async testSsh(profile: { host: string; port: number; user: string; identityFile?: string }) {
    const res = await testSshHost(profile);
    this.log(res.ok ? 'info' : 'warn', 'remote', `SSH check (${profile.user}@${profile.host}): ${res.banner}`);
    return res;
  }

  // Batch 4: System Diagnostics, Cache Cleanup & Settings Backup
  getSystemDiagnostics(): SystemDiagnostics {
    const stateFile = path.join(this.dataDir, 'state.json');
    const stateSizeBytes = fs.existsSync(stateFile) ? fs.statSync(stateFile).size : 0;
    const treesDir = path.join(this.dataDir, 'trees');
    const treesCount = fs.existsSync(treesDir)
      ? fs.readdirSync(treesDir).filter((f) => f.endsWith('.jsonl')).length
      : 0;
    const tasks = this.store.listTasks();
    const worktreesCount = tasks.filter(
      (t) => path.resolve(t.worktreePath) !== path.resolve(t.repoPath)
    ).length;

    return {
      pid: process.pid,
      uptimeSec: Math.floor((Date.now() - this.startedAtMs) / 1000),
      nodeVersion: process.version,
      platform: process.platform,
      arch: process.arch,
      dataDir: this.dataDir,
      stateSizeBytes,
      tasksCount: tasks.length,
      runsCount: this.store.listRuns().length,
      treesCount,
      worktreesCount,
      agentsCacheExists: fs.existsSync(path.join(this.dataDir, 'agents-cache.json')),
      logs: [...this.logs].reverse()
    };
  }

  clearCachesAndLogs(): { ok: boolean } {
    const cacheFile = path.join(this.dataDir, 'agents-cache.json');
    if (fs.existsSync(cacheFile)) {
      try {
        fs.unlinkSync(cacheFile);
      } catch {
        // Ignore cache delete errors
      }
    }
    this.logs.length = 0;
    this.log('info', 'system', 'Cleared discovery cache and runtime log buffer.');
    return { ok: true };
  }

  deleteTask(id: string): boolean {
    const existing = this.store.getTask(id);
    if (!existing) return false;
    this.cancelTaskRuns(id);
    removeWorktree(existing.repoPath, existing.worktreePath);
    this.trees.remove(id);
    const ok = this.store.deleteTask(id);
    if (ok) {
      this.broadcast({ event: 'task.deleted', payload: { id } });
    }
    return ok;
  }

  listRuns(taskId?: string): Run[] {
    return this.store.listRuns(taskId);
  }

  listTreeNodes(taskId: string): EventNode[] {
    const persisted = this.trees.list(taskId);
    const inFlight = [...this.inFlightNodes.values()].filter((n) => n.taskId === taskId);
    if (inFlight.length === 0) return persisted;
    const merged = [...persisted];
    for (const node of inFlight) {
      if (!merged.some((n) => n.id === node.id)) {
        merged.push(node);
      }
    }
    return merged;
  }

  listApprovals(taskId?: string): ApprovalRequest[] {
    const all = [...this.pendingApprovals.values()].map((e) => e.request);
    return taskId ? all.filter((a) => a.taskId === taskId) : all;
  }

  resolveApproval(id: string, input: ResolveApprovalInput): ApprovalRequest | null {
    const entry = this.pendingApprovals.get(id);
    if (!entry) return null;

    const approved = input.decision === 'allow_once' || input.decision === 'allow_always';
    const rememberAlways = input.decision === 'allow_always';
    const matchingOpt =
      input.optionId ??
      entry.request.options.find((o) =>
        approved
          ? o.kind === (rememberAlways ? 'allow_always' : 'allow_once')
          : o.kind === 'reject_once' || o.kind === 'reject_always'
      )?.optionId ??
      entry.request.options.find((o) => (approved ? o.kind.startsWith('allow') : o.kind.startsWith('reject')))?.optionId;

    if (rememberAlways && entry.request.toolName) {
      const key = `${entry.request.taskId}:${entry.request.agentId}`;
      const set = this.alwaysAllowedTools.get(key) ?? new Set<string>();
      set.add(entry.request.toolName);
      this.alwaysAllowedTools.set(key, set);
      this.store.addAllowedTool(key, entry.request.toolName);
    }

    const resolved: ApprovalRequest = {
      ...entry.request,
      status: approved ? 'approved' : 'rejected',
      selectedOptionId: matchingOpt ?? null,
      resolvedAt: new Date().toISOString()
    };
    this.pendingApprovals.delete(id);
    this.broadcast({ event: 'approval.resolved', payload: resolved });
    entry.resolve({ approved, optionId: matchingOpt, rememberAlways });
    return resolved;
  }

  listArtifacts(taskId: string): Artifact[] {
    return this.store.listArtifacts(taskId);
  }

  readArtifactFile(taskId: string, relFilePath: string): string | null {
    const task = this.store.getTask(taskId);
    if (!task) return null;

    let cleaned = relFilePath.trim();
    if (/^file:\/\//i.test(cleaned)) {
      cleaned = cleaned.replace(/^file:\/\/\/?/i, '');
      try {
        cleaned = decodeURIComponent(cleaned);
      } catch {
        // Keep raw string if URI decoding fails
      }
      if (/^\/[a-zA-Z]:/.test(cleaned)) {
        cleaned = cleaned.slice(1);
      }
    }
    cleaned = cleaned.replace(/#.*$/, '');

    const allowedRoots = [path.resolve(task.worktreePath), path.resolve(task.repoPath)];
    for (const root of allowedRoots) {
      const resolved = path.isAbsolute(cleaned) ? path.resolve(cleaned) : path.resolve(root, cleaned);
      const rel = path.relative(root, resolved);
      if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) {
        if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
          return fs.readFileSync(resolved, 'utf8').slice(0, 262_144);
        }
      }
    }
    return null;
  }

  writeWorkspaceFile(taskId: string, relFilePath: string, content: string): boolean {
    const task = this.store.getTask(taskId);
    if (!task) return false;
    const root = path.resolve(task.worktreePath);
    const cleaned = relFilePath.trim().replace(/^[/\\]+/, '');
    if (!cleaned) return false;
    const resolved = path.resolve(root, cleaned);
    const rel = path.relative(root, resolved);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
      return false;
    }
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    fs.writeFileSync(resolved, content, 'utf8');
    return true;
  }

  getGitOverview(taskId: string): GitOverview | null {
    const task = this.store.getTask(taskId);
    if (!task) return null;
    const cwd = task.worktreePath;
    const runGit = (args: string[]): string | null => {
      try {
        return execFileSync('git', args, {
          cwd,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
          timeout: 8000
        }).trim();
      } catch {
        return null;
      }
    };

    const isRepo = runGit(['rev-parse', '--is-inside-work-tree']) === 'true';
    if (!isRepo) {
      return {
        isGitRepo: false,
        currentBranch: task.branchName || 'none',
        upstream: null,
        ahead: 0,
        behind: 0,
        changedCount: 0,
        branches: [],
        commits: [],
        changedFiles: []
      };
    }

    const currentBranch = runGit(['rev-parse', '--abbrev-ref', 'HEAD']) || task.branchName || 'HEAD';
    const upstream = runGit(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}']);
    let ahead = 0;
    let behind = 0;
    if (upstream) {
      const counts = runGit(['rev-list', '--left-right', '--count', `${upstream}...HEAD`]);
      if (counts) {
        const parts = counts.split(/\s+/).map((n) => Number.parseInt(n, 10));
        behind = Number.isFinite(parts[0]) ? parts[0]! : 0;
        ahead = Number.isFinite(parts[1]) ? parts[1]! : 0;
      }
    }

    const porcelain = runGit(['status', '--porcelain']) ?? '';
    const changedFiles = porcelain
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => l.slice(3).trim());

    const branchRaw = runGit(['branch', '-a', '--format=%(HEAD)|%(refname:short)|%(refname)|%(upstream:short)']) ?? '';
    const branches: GitBranchInfo[] = branchRaw
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        const [head, shortName, fullRef, up] = line.split('|');
        return {
          name: shortName ?? '',
          isCurrent: head === '*',
          isRemote: Boolean(fullRef?.startsWith('refs/remotes/')),
          upstream: up || null
        };
      })
      .filter((b) => b.name && !b.name.includes('HEAD ->'));

    const logRaw =
      runGit(['log', '-n', '40', '--pretty=format:%H%x1f%h%x1f%s%x1f%an%x1f%ad%x1f%D', '--date=short']) ?? '';
    const commits: GitCommitInfo[] = logRaw
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        const [sha, shortSha, message, author, date, refsRaw] = line.split('\x1f');
        const refs = (refsRaw ?? '')
          .split(',')
          .map((r) => r.trim())
          .filter(Boolean);
        return {
          sha: sha ?? '',
          shortSha: shortSha ?? '',
          message: message ?? '',
          author: author ?? '',
          date: date ?? '',
          refs
        };
      })
      .filter((c) => Boolean(c.sha));

    return {
      isGitRepo: true,
      currentBranch,
      upstream: upstream || null,
      ahead,
      behind,
      changedCount: changedFiles.length,
      branches,
      commits,
      changedFiles
    };
  }

  getGitCommitDiff(taskId: string, sha: string): { sha: string; stat: string; diff: string } | null {
    const task = this.store.getTask(taskId);
    if (!task) return null;
    if (!/^[0-9a-f]{6,40}$/i.test(sha.trim())) return null;
    try {
      const stat = execFileSync('git', ['show', '--stat', '--oneline', sha.trim()], {
        cwd: task.worktreePath,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: 8000
      });
      const diff = execFileSync('git', ['show', '--patch', '--no-color', sha.trim()], {
        cwd: task.worktreePath,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: 8000
      }).slice(0, 120_000);
      return { sha: sha.trim(), stat: stat.trim(), diff };
    } catch {
      return null;
    }
  }

  runGitAction(
    taskId: string,
    action: 'checkout' | 'create-branch' | 'fetch' | 'pull' | 'push',
    branchName?: string
  ): { ok: boolean; output: string } {
    const task = this.store.getTask(taskId);
    if (!task) throw new Error('Task not found');
    const cwd = task.worktreePath;
    const args: string[] = [];
    if (action === 'fetch') {
      args.push('fetch', '--all', '--prune');
    } else if (action === 'pull') {
      args.push('pull', '--ff-only');
    } else if (action === 'push') {
      args.push('push');
    } else if (action === 'checkout') {
      if (!branchName?.trim()) throw new Error('Missing branch name');
      args.push('checkout', branchName.trim());
    } else if (action === 'create-branch') {
      if (!branchName?.trim()) throw new Error('Missing branch name');
      args.push('checkout', '-b', branchName.trim());
    }

    const out = execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 20_000
    });
    if (action === 'checkout' || action === 'create-branch') {
      this.updateTask(taskId, { status: task.status });
    }
    return { ok: true, output: out.trim() || `git ${args.join(' ')} succeeded` };
  }

  async fetchProviderModels(input: {
    providerId?: string;
    baseUrl: string;
    apiKey?: string;
    protocol?: 'anthropic' | 'openai';
  }): Promise<{ ok: boolean; models: ProviderModelSpec[]; detail: string }> {
    const savedProvider = input.providerId
      ? (this.store.getSettings().providers ?? []).find((p) => p.id === input.providerId)
      : undefined;
    let resolvedKey = input.apiKey ?? '';
    if ((!resolvedKey || resolvedKey === '••••••••') && savedProvider) {
      resolvedKey = savedProvider.apiKey ?? '';
    }
    const existingById = new Map((savedProvider?.models ?? []).map((m) => [m.id, m]));
    const cleanBase = input.baseUrl.trim().replace(/\/+$/, '');
    if (!cleanBase) {
      return { ok: false, models: [], detail: 'Base URL is required' };
    }
    const urls = cleanBase.endsWith('/v1')
      ? [`${cleanBase}/models`]
      : [`${cleanBase}/v1/models`, `${cleanBase}/models`];

    const headers: Record<string, string> = { Accept: 'application/json' };
    if (resolvedKey) {
      headers.Authorization = `Bearer ${resolvedKey}`;
      if (input.protocol === 'anthropic') {
        headers['x-api-key'] = resolvedKey;
        headers['anthropic-version'] = '2023-06-01';
      }
    }

    let lastErr = 'Unable to reach models endpoint';
    for (const url of urls) {
      try {
        const res = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
        if (!res.ok) {
          lastErr = `HTTP ${res.status} from ${url}`;
          continue;
        }
        const json = (await res.json()) as { data?: Array<{ id?: string; display_name?: string }> };
        const items = Array.isArray(json.data) ? json.data : [];
        const models: ProviderModelSpec[] = items
          .filter((m) => typeof m.id === 'string' && m.id.trim().length > 0)
          .slice(0, 50)
          .map((m) => {
            const id = m.id!.trim();
            const existing = existingById.get(id);
            const inferred = inferProviderModelSpec({
              id,
              label: m.display_name?.trim() || existing?.label || '',
              contextWindow: existing?.contextWindow || '128k',
              maxOutput: existing?.maxOutput || '8k',
              reasoningEfforts: existing?.reasoningEfforts ?? [],
              supportsVision: existing?.supportsVision ?? false
            });
            return inferred;
          });
        return {
          ok: true,
          models,
          detail: `Loaded ${models.length} models from ${url}`
        };
      } catch (err) {
        lastErr = err instanceof Error ? err.message : String(err);
      }
    }
    return { ok: false, models: [], detail: lastErr };
  }

  async testProviderConnection(input: TestProviderInput): Promise<TestProviderResult> {
    const started = Date.now();
    const saved = input.providerId
      ? (this.store.getSettings().providers ?? []).find((p) => p.id === input.providerId)
      : undefined;
    let resolvedKey = input.apiKey ?? '';
    if ((!resolvedKey || resolvedKey === '••••••••') && saved) {
      resolvedKey = saved.apiKey ?? '';
    }
    const cleanBase = input.baseUrl.trim().replace(/\/+$/, '');
    if (!cleanBase) {
      return { ok: false, latencyMs: 0, modelUsed: null, detail: 'Base URL is required' };
    }
    const modelToTest =
      input.modelId?.trim() ||
      saved?.defaultModelId ||
      saved?.models[0]?.id ||
      (input.protocol === 'anthropic' ? 'claude-3-5-haiku-latest' : 'gpt-4o-mini');

    try {
      let url: string;
      let headers: Record<string, string>;
      let payload: Record<string, unknown>;

      if (input.protocol === 'anthropic') {
        const anthropicBase = normalizeAnthropicSdkBaseUrl(cleanBase);
        url = `${anthropicBase}/v1/messages`;
        headers = {
          'content-type': 'application/json',
          'anthropic-version': '2023-06-01',
          ...(resolvedKey
            ? {
                'x-api-key': resolvedKey,
                Authorization: `Bearer ${resolvedKey}`
              }
            : {})
        };
        payload = {
          model: modelToTest,
          max_tokens: 8,
          messages: [{ role: 'user', content: 'ping' }]
        };
      } else {
        const openAiBase = normalizeOpenAiBaseUrl(cleanBase);
        url = `${openAiBase}/chat/completions`;
        headers = {
          'content-type': 'application/json',
          ...(resolvedKey ? { Authorization: `Bearer ${resolvedKey}` } : {})
        };
        payload = {
          model: modelToTest,
          max_tokens: 8,
          messages: [{ role: 'user', content: 'ping' }]
        };
      }

      const res = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(12_000)
      });
      const latencyMs = Date.now() - started;
      const rawText = await res.text().catch(() => '');
      if (res.ok) {
        return {
          ok: true,
          latencyMs,
          modelUsed: modelToTest,
          detail: `OK · HTTP ${res.status} (${latencyMs}ms) · ${modelToTest}`
        };
      }
      let errMsg = `HTTP ${res.status}`;
      try {
        const parsed = JSON.parse(rawText) as { error?: { message?: string }; message?: string };
        const msg = parsed.error?.message || parsed.message;
        if (msg) errMsg = `HTTP ${res.status}: ${msg}`;
      } catch {
        if (rawText.trim()) errMsg = `HTTP ${res.status}: ${rawText.trim().slice(0, 160)}`;
      }
      return {
        ok: false,
        latencyMs,
        modelUsed: modelToTest,
        detail: errMsg
      };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Date.now() - started,
        modelUsed: modelToTest,
        detail: err instanceof Error ? err.message : String(err)
      };
    }
  }

  async syncTaskPlugin(pluginId: string): Promise<{ ok: boolean; importedCount: number; detail: string }> {
    const settings = this.store.getSettings();
    const plugin = (settings.taskPlugins ?? []).find((p) => p.id === pluginId);
    if (!plugin) {
      throw new Error('Plugin not found');
    }

    const defaultRepo = settings.projects[0]?.repoPath || process.cwd();
    const existingTitles = new Set(this.store.listTasks().map((t) => t.title.trim()));
    const imported: Array<{ title: string; description: string }> = [];

    if (plugin.kind === 'github' && plugin.config.repo) {
      const repo = plugin.config.repo.trim();
      const headers: Record<string, string> = {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'Phasor-Workbench'
      };
      if (plugin.config.token) {
        headers.Authorization = `Bearer ${plugin.config.token}`;
      }
      const res = await fetch(`https://api.github.com/repos/${repo}/issues?state=open&per_page=10`, {
        headers,
        signal: AbortSignal.timeout(10_000)
      });
      if (!res.ok) {
        throw new Error(`GitHub API HTTP ${res.status}`);
      }
      const issues = (await res.json()) as Array<{ number: number; title: string; body?: string; pull_request?: unknown }>;
      for (const issue of issues) {
        if (issue.pull_request) continue;
        imported.push({
          title: `[GH #${issue.number}] ${issue.title}`,
          description: (issue.body ?? '').slice(0, 2000)
        });
      }
    } else if (plugin.kind === 'gitlab' && plugin.config.endpoint && plugin.config.project) {
      const base = plugin.config.endpoint.trim().replace(/\/+$/, '');
      const project = encodeURIComponent(plugin.config.project.trim());
      const headers: Record<string, string> = {};
      if (plugin.config.token) {
        headers['PRIVATE-TOKEN'] = plugin.config.token;
      }
      const res = await fetch(`${base}/api/v4/projects/${project}/issues?state=opened&per_page=10`, {
        headers,
        signal: AbortSignal.timeout(10_000)
      });
      if (!res.ok) {
        throw new Error(`GitLab API HTTP ${res.status}`);
      }
      const issues = (await res.json()) as Array<{ iid: number; title: string; description?: string }>;
      for (const issue of issues) {
        imported.push({
          title: `[GL #${issue.iid}] ${issue.title}`,
          description: (issue.description ?? '').slice(0, 2000)
        });
      }
    } else {
      imported.push({
        title: `[${plugin.name}] Sample synced work item`,
        description: `Imported from ${plugin.name} (${plugin.kind}). Configure endpoint/token in Settings -> Plugins for live sync.`
      });
    }

    let createdCount = 0;
    for (const item of imported) {
      if (existingTitles.has(item.title)) continue;
      this.createTask({
        title: item.title,
        description: item.description,
        repoPath: defaultRepo,
        useWorktree: settings.git.defaultUseWorktree,
        activeAgentId: 'antigravity',
        activeProfileId: null,
        activeModel: null,
        executionMode: settings.permissions.defaultExecutionMode,
        reasoningEffort: 'medium',
        previewUrl: null
      });
      existingTitles.add(item.title);
      createdCount += 1;
    }

    const now = new Date().toISOString();
    const updatedPlugins = (settings.taskPlugins ?? []).map((p) =>
      p.id === pluginId
        ? { ...p, lastSyncedAt: now, syncedCount: (p.syncedCount ?? 0) + createdCount }
        : p
    );
    this.store.saveSettings({ ...settings, taskPlugins: updatedPlugins });
    return {
      ok: true,
      importedCount: createdCount,
      detail: `Imported ${createdCount} new tasks from ${plugin.name}`
    };
  }

  getDiff(taskId: string): DiffResponse | null {
    const task = this.store.getTask(taskId);
    if (!task) return null;
    const snap = captureGitDiff(task.worktreePath);
    return {
      taskId: task.id,
      branchName: task.branchName,
      worktreePath: task.worktreePath,
      stat: snap.stat,
      diff: snap.diff,
      changedFiles: snap.changedFiles
    };
  }

  listQuotaProfiles(): QuotaProfile[] {
    return this.store.listQuotaProfiles();
  }

  createQuotaProfile(input: CreateQuotaProfileInput): QuotaProfile {
    if (input.isDefault) {
      for (const existing of this.store.listQuotaProfiles()) {
        if (existing.agentId === input.agentId && existing.isDefault) {
          this.updateQuotaProfile(existing.id, { isDefault: false });
        }
      }
    }
    const profile: QuotaProfile = {
      id: crypto.randomUUID(),
      name: input.name,
      agentId: input.agentId,
      envOverrides: input.envOverrides,
      quotaUsedPercent: input.quotaUsedPercent,
      status: input.status,
      isDefault: input.isDefault,
      autoFallback: input.autoFallback,
      fallbackAgentId: input.fallbackAgentId,
      fallbackProfileId: input.fallbackProfileId,
      accountEmail: input.accountEmail ?? null,
      planLabel: input.planLabel ?? null,
      updatedAt: new Date().toISOString()
    };
    this.store.upsertQuotaProfile(profile);
    this.broadcast({ event: 'quota.updated', payload: profile });
    return profile;
  }

  setDefaultQuotaProfile(id: string): QuotaProfile | null {
    const target = this.store.getQuotaProfile(id);
    if (!target) return null;
    for (const existing of this.store.listQuotaProfiles()) {
      if (existing.agentId === target.agentId && existing.id !== target.id && existing.isDefault) {
        this.updateQuotaProfile(existing.id, { isDefault: false });
      }
    }
    return this.updateQuotaProfile(target.id, { isDefault: true });
  }

  updateQuotaProfile(id: string, patch: Partial<QuotaProfile>): QuotaProfile | null {
    const existing = this.store.getQuotaProfile(id);
    if (!existing) return null;
    const updated: QuotaProfile = {
      ...existing,
      ...patch,
      id: existing.id,
      updatedAt: new Date().toISOString()
    };
    this.store.upsertQuotaProfile(updated);
    this.broadcast({ event: 'quota.updated', payload: updated });
    return updated;
  }

  deleteQuotaProfile(id: string): boolean {
    return this.store.deleteQuotaProfile(id);
  }

  private forceFinalizeCancelledRun(runId: string, reason = 'Stopped by user.'): Run | null {
    const existing = this.store.getRun(runId);
    if (!existing) return null;

    if (existing.status !== 'running' && existing.status !== 'queued') {
      const parentTask = this.store.getTask(existing.taskId);
      if (parentTask && parentTask.status === 'running') {
        const hasOtherRunning = this.store
          .listRuns(parentTask.id)
          .some((r) => r.id !== existing.id && (r.status === 'running' || r.status === 'queued'));
        if (!hasOtherRunning) {
          this.updateTask(parentTask.id, { status: 'review' });
        }
      }
      return existing;
    }

    for (const channel of ['thought', 'message'] as const) {
      const key = `${runId}:${channel}`;
      const node = this.inFlightNodes.get(key);
      if (node) {
        this.inFlightNodes.delete(key);
        this.trees.append(node);
        this.broadcast({
          event: 'node.delta',
          payload: {
            taskId: existing.taskId,
            runId,
            nodeId: node.id,
            delta: '',
            done: true
          }
        });
      }
    }

    for (const [approvalId, entry] of this.pendingApprovals.entries()) {
      if (entry.request.runId === runId) {
        this.pendingApprovals.delete(approvalId);
        this.broadcast({
          event: 'approval.resolved',
          payload: {
            ...entry.request,
            status: 'rejected',
            resolvedAt: new Date().toISOString()
          }
        });
        entry.resolve({ approved: false });
      }
    }

    const existingNodes = this.trees.list(existing.taskId);
    const hasCancelledNode = existingNodes.some(
      (n) => n.runId === runId && n.type === 'error' && n.title === 'Run Cancelled'
    );
    if (!hasCancelledNode) {
      const latest = this.trees.getLatestNode(existing.taskId);
      this.appendNode({
        taskId: existing.taskId,
        runId,
        parentId: latest?.id ?? existing.parentNodeId ?? null,
        type: 'error',
        agentId: existing.agentId,
        title: 'Run Cancelled',
        content: reason,
        meta: { aborted: true }
      });
    }

    const cancelledRun: Run = {
      ...existing,
      status: 'cancelled',
      errorMessage: reason,
      endedAt: new Date().toISOString()
    };
    this.store.upsertRun(cancelledRun);
    this.broadcast({ event: 'run.updated', payload: cancelledRun });
    this.activeControllers.delete(runId);
    this.log('warn', 'run', `Run ${runId.slice(0, 8)} (${existing.agentId}) cancelled: ${reason}`);

    const task = this.store.getTask(existing.taskId);
    if (task && task.status === 'running') {
      const stillRunning = this.store
        .listRuns(task.id)
        .some((r) => r.id !== runId && (r.status === 'running' || r.status === 'queued'));
      if (!stillRunning) {
        this.updateTask(task.id, { status: 'review' });
      }
    }

    return cancelledRun;
  }

  cancelRun(runId: string): Run | null {
    const controller = this.activeControllers.get(runId);
    const run = this.store.getRun(runId);
    if (controller) {
      controller.abort();
      const watchdog = setTimeout(() => {
        const latest = this.store.getRun(runId);
        if (latest && (latest.status === 'running' || latest.status === 'queued')) {
          this.forceFinalizeCancelledRun(runId, 'Stopped by user.');
        }
      }, 1500);
      watchdog.unref?.();
      return run ?? null;
    }
    if (run) {
      return this.forceFinalizeCancelledRun(runId, 'Stopped by user.');
    }
    return null;
  }

  private cancelTaskRuns(taskId: string): void {
    for (const run of this.store.listRuns(taskId)) {
      if (run.status === 'running') {
        this.cancelRun(run.id);
      }
    }
  }

  private appendNode(node: Omit<EventNode, 'id' | 'createdAt'>): EventNode {
    const full: EventNode = {
      ...node,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString()
    };
    this.trees.append(full);
    this.broadcast({ event: 'node.appended', payload: full });
    return full;
  }

  private recordArtifact(input: Omit<Artifact, 'id' | 'createdAt'>): Artifact {
    const artifact: Artifact = {
      ...input,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString()
    };
    this.store.addArtifact(artifact);
    this.broadcast({ event: 'artifact.recorded', payload: artifact });
    return artifact;
  }

  startRun(
    taskId: string,
    input: StartRunInput,
    internalOpts?: { isFork?: boolean; autoHopCount?: number }
  ): Run {
    const task = this.store.getTask(taskId);
    if (!task) {
      throw new Error(`Task not found: ${taskId}`);
    }

    let displayPrompt = input.prompt.trim();
    let adapterPrompt = displayPrompt;
    let agentId: AgentId = input.agentId ?? task.activeAgentId;
    let model: string | null =
      input.model !== undefined
        ? input.model
        : agentId === task.activeAgentId
          ? (task.activeModel ?? null)
          : null;
    const executionMode: ExecutionMode = input.executionMode ?? task.executionMode ?? 'accept-edits';
    const reasoningEffort: ReasoningEffort =
      input.reasoningEffort ??
      task.reasoningEffort ??
      this.store.getSettings().engines[agentId]?.reasoningEffort ??
      'medium';
    let isDelegation = false;
    let specialistMeta: { id: string; handle: string; nameZh: string; nameEn: string } | null = null;

    const specialistMatch = matchSpecialistMention(displayPrompt, this.listSpecialists());
    if (specialistMatch) {
      const { preset, body } = specialistMatch;
      const availableSet = new Set(
        detectAgents()
          .filter((a) => a.available)
          .map((a) => a.id)
      );
      if (!input.agentId) {
        agentId = availableSet.has(preset.preferredAgentId)
          ? preset.preferredAgentId
          : availableSet.has(task.activeAgentId)
            ? task.activeAgentId
            : 'simulator';
      }
      if (input.model === undefined) {
        model = agentId === preset.preferredAgentId ? preset.preferredModel : null;
      }
      displayPrompt = body;
      adapterPrompt = `[Role: ${preset.nameEn} (${preset.nameZh})]\n${preset.systemInstruction}\n\n[User Request]\n${body}`;
      isDelegation = true;
      specialistMeta = {
        id: preset.id,
        handle: preset.handle,
        nameZh: preset.nameZh,
        nameEn: preset.nameEn
      };
    } else {
      const mentionMatch = displayPrompt.match(MENTION_REGEX);
      if (mentionMatch) {
        const rawMention = mentionMatch[1].toLowerCase();
        agentId = (rawMention === 'agy' ? 'antigravity' : rawMention) as AgentId;
        const remainder = displayPrompt.slice(mentionMatch[0].length).trim();
        if (!remainder) {
          throw new Error(`Please provide an instruction after @${rawMention}.`);
        }
        displayPrompt = remainder;
        adapterPrompt = remainder;
        if (input.model === undefined && agentId !== task.activeAgentId) {
          model = null;
        }
        isDelegation = true;
      }
    }

    let profileId =
      input.profileId !== undefined
        ? input.profileId
        : agentId === task.activeAgentId
          ? task.activeProfileId
          : (this.store.listQuotaProfiles().find((p) => p.agentId === agentId && p.isDefault)?.id ?? null);

    const chosenProvider = this.resolveUnifiedProvider(agentId, profileId);
    if (chosenProvider) {
      profileId = `provider:${chosenProvider.id}`;
      const provModelIds = new Set(chosenProvider.models.map((m) => m.id));
      if (!model || (input.model === undefined && provModelIds.size > 0 && !provModelIds.has(model))) {
        model = chosenProvider.defaultModelId || chosenProvider.models[0]?.id || model;
      }
    }

    const latestNode = this.trees.getLatestNode(taskId);
    const baseParentId = input.parentNodeId !== undefined ? input.parentNodeId : (latestNode?.id ?? null);
    const sessionSlotKey = chosenProvider ? `${agentId}@provider:${chosenProvider.id}` : agentId;
    const resumeSessionId =
      internalOpts?.isFork || isDelegation ? null : (task.sessionIds?.[sessionSlotKey] ?? null);

    const runId = crypto.randomUUID();
    const now = new Date().toISOString();
    const run: Run = {
      id: runId,
      taskId,
      agentId,
      profileId,
      model,
      executionMode,
      reasoningEffort,
      transportUsed: null,
      prompt: adapterPrompt,
      parentNodeId: baseParentId,
      sessionId: resumeSessionId,
      status: 'running',
      errorMessage: null,
      inputTokens: null,
      outputTokens: null,
      contextUsedTokens: null,
      contextWindowSize: null,
      startedAt: now,
      endedAt: null
    };
    this.store.upsertRun(run);
    this.broadcast({ event: 'run.updated', payload: run });

    if (isDelegation || internalOpts?.isFork) {
      this.updateTask(taskId, { status: 'running' });
    } else {
      this.updateTask(taskId, {
        status: 'running',
        activeAgentId: agentId,
        activeProfileId: profileId,
        activeModel: model,
        executionMode,
        reasoningEffort,
        ...(input.preferredTransport ? { preferredTransport: input.preferredTransport } : {})
      });
    }

    const entryNode = this.appendNode({
      taskId,
      runId,
      parentId: baseParentId,
      type: isDelegation ? 'delegation' : 'prompt',
      agentId,
      title: internalOpts?.isFork
        ? `Forked Branch (${agentId})`
        : specialistMeta
          ? `${specialistMeta.nameZh} (@${specialistMeta.handle})`
          : isDelegation
            ? `Delegated to @${agentId}`
            : `Prompt (${agentId})`,
      content: displayPrompt,
      meta: {
        profileId,
        model,
        executionMode,
        specialist: specialistMeta,
        isFork: Boolean(internalOpts?.isFork),
        resumeSessionId
      }
    });

    void this.executeRun(task, run, entryNode.id, resumeSessionId, internalOpts?.autoHopCount ?? 0);
    return run;
  }

  forkFromNode(taskId: string, nodeId: string, input: ForkNodeInput): Run {
    const task = this.store.getTask(taskId);
    if (!task) {
      throw new Error(`Task not found: ${taskId}`);
    }

    const nodes = this.trees.list(taskId);
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const target = byId.get(nodeId);
    if (!target) {
      throw new Error(`Node not found: ${nodeId}`);
    }

    const chain: EventNode[] = [];
    let cursor: EventNode | undefined = target;
    const seen = new Set<string>();
    while (cursor && !seen.has(cursor.id)) {
      seen.add(cursor.id);
      chain.unshift(cursor);
      cursor = cursor.parentId ? byId.get(cursor.parentId) : undefined;
    }

    const forkPrompt = buildForkPrompt({
      task,
      ancestorNodes: chain,
      prompt: input.prompt.trim()
    });

    return this.startRun(
      taskId,
      {
        prompt: forkPrompt,
        agentId: input.agentId ?? target.agentId,
        profileId: input.profileId,
        model: input.model,
        executionMode: input.executionMode,
        parentNodeId: nodeId
      },
      { isFork: true }
    );
  }

  handoverTask(
    taskId: string,
    input: HandoverInput,
    internalOpts?: { autoHopCount?: number; autoFallback?: boolean }
  ): Run {
    const task = this.store.getTask(taskId);
    if (!task) {
      throw new Error(`Task not found: ${taskId}`);
    }

    const nodes = this.trees.list(taskId);
    const diff = captureGitDiff(task.worktreePath);
    const handoverPrompt = buildHandoverPrompt({
      task,
      nodes,
      changedFiles: diff.changedFiles,
      note: input.note
    });

    const latestNode = nodes.length > 0 ? nodes[nodes.length - 1] : null;
    const handoverNode = this.appendNode({
      taskId,
      runId: 'handover',
      parentId: latestNode?.id ?? null,
      type: 'handover',
      agentId: input.targetAgentId,
      title: internalOpts?.autoFallback
        ? `Auto-Fallback -> ${input.targetAgentId}`
        : `Handover -> ${input.targetAgentId}`,
      content: input.note,
      meta: {
        fromAgent: task.activeAgentId,
        toAgent: input.targetAgentId,
        targetProfileId: input.targetProfileId ?? null,
        changedFiles: diff.changedFiles,
        autoFallback: Boolean(internalOpts?.autoFallback)
      }
    });

    return this.startRun(
      taskId,
      {
        prompt: handoverPrompt,
        agentId: input.targetAgentId,
        profileId: input.targetProfileId ?? null,
        model: input.model,
        executionMode: input.executionMode,
        parentNodeId: handoverNode.id
      },
      { isFork: true, autoHopCount: internalOpts?.autoHopCount ?? 0 }
    );
  }

  private selectAutoFallback(
    currentAgentId: AgentId,
    exhaustedProfile?: QuotaProfile
  ): { agentId: AgentId; profileId: string | null } | null {
    const allProfiles = this.store.listQuotaProfiles();
    const availableAgents = new Set(
      detectAgents()
        .filter((a) => a.available)
        .map((a) => a.id)
    );

    if (exhaustedProfile?.fallbackProfileId) {
      const explicit = allProfiles.find(
        (p) => p.id === exhaustedProfile.fallbackProfileId && p.status !== 'exhausted' && availableAgents.has(p.agentId)
      );
      if (explicit) {
        return { agentId: explicit.agentId, profileId: explicit.id };
      }
    }

    const sameAgentAlt = allProfiles.find(
      (p) =>
        p.agentId === currentAgentId &&
        p.id !== exhaustedProfile?.id &&
        p.status !== 'exhausted' &&
        availableAgents.has(p.agentId)
    );
    if (sameAgentAlt) {
      return { agentId: sameAgentAlt.agentId, profileId: sameAgentAlt.id };
    }

    if (exhaustedProfile?.fallbackAgentId && availableAgents.has(exhaustedProfile.fallbackAgentId)) {
      const targetProfile = allProfiles.find(
        (p) => p.agentId === exhaustedProfile.fallbackAgentId && p.status !== 'exhausted'
      );
      return {
        agentId: exhaustedProfile.fallbackAgentId,
        profileId: targetProfile?.id ?? null
      };
    }

    const otherProfile = allProfiles.find(
      (p) =>
        p.agentId !== currentAgentId &&
        p.agentId !== 'simulator' &&
        p.status !== 'exhausted' &&
        availableAgents.has(p.agentId)
    );
    if (otherProfile) {
      return { agentId: otherProfile.agentId, profileId: otherProfile.id };
    }

    if (currentAgentId !== 'simulator' && availableAgents.has('simulator')) {
      const simProfile = allProfiles.find((p) => p.agentId === 'simulator' && p.status !== 'exhausted');
      return { agentId: 'simulator', profileId: simProfile?.id ?? null };
    }

    return null;
  }

  private resolveUnifiedProvider(agentId: AgentId, profileId: string | null): UnifiedProvider | undefined {
    const providers = this.store.getSettings().providers ?? [];
    if (profileId?.startsWith('provider:')) {
      const provId = profileId.slice('provider:'.length);
      return providers.find(
        (p) =>
          p.id === provId &&
          p.enabled &&
          Boolean(p.apiKey) &&
          p.targetAgents.includes(agentId)
      );
    }
    if (!profileId) {
      const cached = detectAgents().find((a) => a.id === agentId);
      if (cached && cached.authStatus !== 'ready') {
        return providers.find(
          (p) =>
            p.enabled &&
            Boolean(p.apiKey) &&
            p.targetAgents.includes(agentId) &&
            (agentId !== 'codex' || p.protocol === 'openai')
        );
      }
    }
    return undefined;
  }

  private async executeRun(
    task: Task,
    run: Run,
    parentNodeId: string,
    resumeSessionId: string | null = null,
    autoHopCount = 0
  ): Promise<void> {
    const adapter = getAdapter(run.agentId);
    const chosenProvider = this.resolveUnifiedProvider(run.agentId, run.profileId);
    const profile =
      !chosenProvider && run.profileId && !run.profileId.startsWith('provider:')
        ? this.store.getQuotaProfile(run.profileId)
        : undefined;
    const allSettings = this.store.getSettings();
    const engineCfg = allSettings.engines[run.agentId];
    let effectiveModel: string | null = run.model;
    let envOverrides: Record<string, string> = {};
    let providerConfig: AdapterProviderConfig | null = null;
    const sessionSlotKey = chosenProvider
      ? `${run.agentId}@provider:${chosenProvider.id}`
      : run.agentId;

    if (chosenProvider) {
      effectiveModel =
        run.model || chosenProvider.defaultModelId || chosenProvider.models[0]?.id || null;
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
      const engineEnv: Record<string, string> = {};
      if (engineCfg) {
        if (engineCfg.authMode === 'api_key' && engineCfg.apiKey) {
          if (run.agentId === 'claude') engineEnv.ANTHROPIC_API_KEY = engineCfg.apiKey;
          else if (run.agentId === 'codex') engineEnv.OPENAI_API_KEY = engineCfg.apiKey;
          else if (run.agentId === 'gemini') engineEnv.GEMINI_API_KEY = engineCfg.apiKey;
        } else if (engineCfg.authMode === 'provider') {
          const provider =
            engineCfg.providers.find((p) => p.id === engineCfg.activeProviderId && p.enabled) ??
            engineCfg.providers.find((p) => p.enabled);
          if (provider) {
            providerConfig = {
              id: provider.id,
              name: provider.name,
              protocol: run.agentId === 'codex' ? 'openai' : 'anthropic',
              baseUrl: provider.baseUrl,
              apiKey: provider.apiKey,
              models: [],
              defaultModelId: effectiveModel ?? undefined
            };
          }
        }
      }
      envOverrides = { ...engineEnv, ...(profile?.envOverrides ?? {}) };
    }
    const controller = new AbortController();
    this.activeControllers.set(run.id, controller);

    const beforeFiles = new Set(captureGitDiff(task.worktreePath).changedFiles);
    let currentParentId = parentNodeId;
    let sawRateLimit = false;
    let capturedSessionId: string | null = run.sessionId ?? resumeSessionId;

    const flushInFlightChannel = (channel: 'message' | 'thought') => {
      const key = `${run.id}:${channel}`;
      const existing = this.inFlightNodes.get(key);
      if (!existing) return;
      this.inFlightNodes.delete(key);
      this.trees.append(existing);
      this.broadcast({
        event: 'node.delta',
        payload: {
          taskId: task.id,
          runId: run.id,
          nodeId: existing.id,
          delta: '',
          done: true
        }
      });
    };

    const flushAllInFlight = () => {
      flushInFlightChannel('thought');
      flushInFlightChannel('message');
    };

    try {
      await adapter.run({
        cwd: task.worktreePath,
        prompt: run.prompt,
        envOverrides,
        providerConfig,
        signal: controller.signal,
        model: effectiveModel,
        executionMode: run.executionMode,
        reasoningEffort: run.reasoningEffort ?? engineCfg?.reasoningEffort ?? 'medium',
        preferredTransport:
          task.preferredTransport ??
          engineCfg?.preferredTransport ??
          (run.agentId === 'antigravity' ? 'acp' : 'native'),
        autoAcpFallback: engineCfg?.autoAcpFallback ?? true,
        resumeSessionId,
        onTransportUsed: (transportUsed) => {
          run.transportUsed = transportUsed;
          this.store.upsertRun(run);
          this.broadcast({ event: 'run.updated', payload: run });
        },
        onUsage: (usage) => {
          let changed = false;
          if (typeof usage.inputTokens === 'number' && usage.inputTokens !== run.inputTokens) {
            run.inputTokens = usage.inputTokens;
            changed = true;
          }
          if (typeof usage.outputTokens === 'number' && usage.outputTokens !== run.outputTokens) {
            run.outputTokens = usage.outputTokens;
            changed = true;
          }
          if (
            typeof usage.contextUsedTokens === 'number' &&
            usage.contextUsedTokens !== run.contextUsedTokens
          ) {
            run.contextUsedTokens = usage.contextUsedTokens;
            changed = true;
          }
          if (
            typeof usage.contextWindowSize === 'number' &&
            usage.contextWindowSize !== run.contextWindowSize
          ) {
            run.contextWindowSize = usage.contextWindowSize;
            changed = true;
          }
          if (changed) {
            this.store.upsertRun(run);
            this.broadcast({ event: 'run.updated', payload: run });
          }
        },
        onSessionTitle: (autoTitle) => {
          const clean = autoTitle.trim().slice(0, 60);
          if (!clean) return;
          const latestTask = this.store.getTask(task.id);
          if (
            latestTask &&
            /^(新会话|新建任务|New Session|New Task)(\s*\d+)?$/i.test(latestTask.title.trim())
          ) {
            this.updateTask(task.id, { title: clean });
          }
        },
        onSessionId: (sid) => {
          if (!sid || sid === capturedSessionId) return;
          capturedSessionId = sid;
          const latestTask = this.store.getTask(task.id);
          if (latestTask) {
            this.updateTask(task.id, {
              sessionIds: { ...(latestTask.sessionIds ?? {}), [sessionSlotKey]: sid }
            } as UpdateTaskInput);
          }
        },
        emitDelta: (evt) => {
          const otherChannel = evt.channel === 'message' ? 'thought' : 'message';
          flushInFlightChannel(otherChannel);

          const key = `${run.id}:${evt.channel}`;
          let node = this.inFlightNodes.get(key);
          if (!node) {
            if (!evt.delta && evt.done) return;
            node = {
              id: crypto.randomUUID(),
              taskId: task.id,
              runId: run.id,
              parentId: currentParentId,
              type: evt.channel === 'thought' ? 'thought' : 'message',
              agentId: run.agentId,
              title: evt.title,
              content: evt.delta,
              meta: { streaming: true, model: run.model, executionMode: run.executionMode },
              createdAt: new Date().toISOString()
            };
            this.inFlightNodes.set(key, node);
            currentParentId = node.id;
            this.broadcast({ event: 'node.appended', payload: node });
          } else if (evt.delta) {
            node.content += evt.delta;
            this.broadcast({
              event: 'node.delta',
              payload: {
                taskId: task.id,
                runId: run.id,
                nodeId: node.id,
                delta: evt.delta,
                done: Boolean(evt.done)
              }
            });
          }

          if (evt.done) {
            flushInFlightChannel(evt.channel);
          }
        },
        requestApproval: async (req) => {
          flushAllInFlight();
          const toolName = req.toolName ?? null;
          const allowKey = `${task.id}:${run.agentId}`;
          const permSettings = this.store.getSettings().permissions;
          const inspectPayload = `${req.title}\n${req.description}\n${JSON.stringify(req.rawInput ?? '')}`;
          let matchedPattern: string | null = null;
          if (permSettings.requireApprovalOnDestructive) {
            for (const pat of permSettings.blockedCommandPatterns) {
              try {
                if (new RegExp(pat, 'i').test(inspectPayload)) {
                  matchedPattern = pat;
                  break;
                }
              } catch {
                // Ignore invalid user regex
              }
            }
          }

          if (!matchedPattern && toolName && this.alwaysAllowedTools.get(allowKey)?.has(toolName)) {
            this.appendNode({
              taskId: task.id,
              runId: run.id,
              parentId: currentParentId,
              type: 'approval',
              agentId: run.agentId,
              title: `Auto-Allowed: ${req.title}`,
              content: `Remembered "Always Allow" policy for ${toolName}.`,
              meta: { status: 'approved', remembered: true, toolName }
            });
            return { approved: true, rememberAlways: true };
          }

          const options: ApprovalOption[] =
            req.options && req.options.length > 0
              ? req.options
              : [
                  { optionId: 'allow_once', label: 'Allow Once', kind: 'allow_once' },
                  { optionId: 'allow_always', label: 'Always Allow', kind: 'allow_always' },
                  { optionId: 'reject_once', label: 'Reject', kind: 'reject_once' }
                ];

          const approvalId = crypto.randomUUID();
          const approvalReq: ApprovalRequest = {
            id: approvalId,
            taskId: task.id,
            runId: run.id,
            agentId: run.agentId,
            title: matchedPattern ? `[High Risk] ${req.title}` : req.title,
            description: matchedPattern
              ? `${req.description}\n\nMatched destructive command guard: /${matchedPattern}/i`
              : req.description,
            toolName,
            rawInput: req.rawInput,
            options,
            status: 'pending',
            selectedOptionId: null,
            createdAt: new Date().toISOString(),
            resolvedAt: null
          };

          const reqNode = this.appendNode({
            taskId: task.id,
            runId: run.id,
            parentId: currentParentId,
            type: 'approval',
            agentId: run.agentId,
            title: `Approval Required: ${req.title}`,
            content: req.description,
            meta: { approvalId, status: 'pending', toolName }
          });
          currentParentId = reqNode.id;
          this.broadcast({ event: 'approval.requested', payload: approvalReq });
          this.log('info', 'approval', `Approval requested for ${run.agentId}: ${req.title}`);
          this.fireWebhooks('approval.requested', `Approval Needed (${task.title})`, `${req.title}\n${req.description}`);

          const result = await new Promise<{ approved: boolean; optionId?: string; rememberAlways?: boolean }>(
            (resolve) => {
              const onAbort = () => {
                if (this.pendingApprovals.has(approvalId)) {
                  this.pendingApprovals.delete(approvalId);
                  this.broadcast({
                    event: 'approval.resolved',
                    payload: {
                      ...approvalReq,
                      status: 'rejected',
                      resolvedAt: new Date().toISOString()
                    }
                  });
                  resolve({ approved: false });
                }
              };
              controller.signal.addEventListener('abort', onAbort, { once: true });

              this.pendingApprovals.set(approvalId, {
                request: approvalReq,
                resolve: (res) => {
                  controller.signal.removeEventListener('abort', onAbort);
                  resolve(res);
                }
              });
            }
          );

          const decisionNode = this.appendNode({
            taskId: task.id,
            runId: run.id,
            parentId: currentParentId,
            type: 'approval',
            agentId: run.agentId,
            title: result.approved
              ? result.rememberAlways
                ? `Approved (Always): ${req.title}`
                : `Approved: ${req.title}`
              : `Rejected: ${req.title}`,
            content: result.approved ? 'User granted permission.' : 'User denied permission.',
            meta: {
              approvalId,
              status: result.approved ? 'approved' : 'rejected',
              rememberAlways: Boolean(result.rememberAlways)
            }
          });
          currentParentId = decisionNode.id;
          return result;
        },
        emit: (evt) => {
          flushAllInFlight();
          if (evt.type === 'rate_limited') {
            sawRateLimit = true;
            if (profile) {
              this.updateQuotaProfile(profile.id, {
                quotaUsedPercent: 100,
                status: 'exhausted'
              });
            }
          }

          const node = this.appendNode({
            taskId: task.id,
            runId: run.id,
            parentId: currentParentId,
            type: evt.type === 'rate_limited' ? 'error' : evt.type,
            agentId: run.agentId,
            title: evt.title,
            content: evt.content,
            meta: {
              ...(evt.meta ?? {}),
              model: run.model,
              executionMode: run.executionMode,
              filePath: evt.filePath,
              rateLimited: evt.type === 'rate_limited'
            }
          });
          currentParentId = node.id;

          if (evt.type === 'artifact' && evt.filePath) {
            this.recordArtifact({
              taskId: task.id,
              runId: run.id,
              sourceNodeId: node.id,
              filePath: evt.filePath,
              changeType: evt.changeType ?? 'report',
              summary: evt.content
            });
          }
        }
      });

      flushAllInFlight();
      if (controller.signal.aborted) {
        throw new Error('Stopped by user.');
      }
      if (this.store.getRun(run.id)?.status === 'cancelled') {
        return;
      }

      // Scan worktree for newly modified files not explicitly emitted
      const afterFiles = captureGitDiff(task.worktreePath).changedFiles;
      const existingArtifacts = new Set(
        this.store.listArtifacts(task.id).filter((a) => a.runId === run.id).map((a) => a.filePath)
      );
      for (const file of afterFiles) {
        if (!beforeFiles.has(file) && !existingArtifacts.has(file)) {
          this.recordArtifact({
            taskId: task.id,
            runId: run.id,
            sourceNodeId: currentParentId,
            filePath: file,
            changeType: 'modified',
            summary: `Updated in worktree during ${run.agentId} run`
          });
        }
      }

      if (profile && !sawRateLimit && run.agentId === 'simulator') {
        const nextPercent = Math.min(95, profile.quotaUsedPercent + 4);
        this.updateQuotaProfile(profile.id, {
          quotaUsedPercent: nextPercent,
          status: nextPercent >= 85 ? 'warning' : 'healthy'
        });
      }

      const finalRun: Run = {
        ...run,
        sessionId: capturedSessionId,
        status: sawRateLimit ? 'rate_limited' : 'completed',
        errorMessage: sawRateLimit ? 'Active quota profile reached rate limit.' : null,
        endedAt: new Date().toISOString()
      };
      this.store.upsertRun(finalRun);
      this.broadcast({ event: 'run.updated', payload: finalRun });
      this.log(
        sawRateLimit ? 'warn' : 'info',
        'run',
        `Run ${finalRun.id.slice(0, 8)} (${run.agentId}) -> ${finalRun.status}`
      );
      this.fireWebhooks(
        sawRateLimit ? 'quota.exhausted' : 'run.completed',
        `${task.title} (${finalRun.status})`,
        `Agent: ${run.agentId}${finalRun.model ? ` · ${finalRun.model}` : ''}`
      );

      if (sawRateLimit && (profile?.autoFallback ?? true) && autoHopCount < 2 && !controller.signal.aborted) {
        const fallback = this.selectAutoFallback(run.agentId, profile);
        if (fallback) {
          this.handoverTask(
            task.id,
            {
              targetAgentId: fallback.agentId,
              targetProfileId: fallback.profileId,
              note: `Automatic fallback from ${run.agentId} after quota rate-limit.`
            },
            { autoHopCount: autoHopCount + 1, autoFallback: true }
          );
          return;
        }
      }

      this.updateTask(task.id, {
        status: 'review'
      });
    } catch (err) {
      flushAllInFlight();
      if (this.store.getRun(run.id)?.status === 'cancelled') {
        return;
      }
      const aborted = controller.signal.aborted;
      const message = err instanceof Error ? err.message : String(err);

      this.appendNode({
        taskId: task.id,
        runId: run.id,
        parentId: currentParentId,
        type: 'error',
        agentId: run.agentId,
        title: aborted ? 'Run Cancelled' : 'Run Failed',
        content: message,
        meta: { aborted }
      });

      const finalRun: Run = {
        ...run,
        sessionId: capturedSessionId,
        status: aborted ? 'cancelled' : 'failed',
        errorMessage: message,
        endedAt: new Date().toISOString()
      };
      this.store.upsertRun(finalRun);
      this.broadcast({ event: 'run.updated', payload: finalRun });
      this.log(aborted ? 'warn' : 'error', 'run', `Run ${run.id.slice(0, 8)} ${aborted ? 'cancelled' : 'failed'}: ${message}`);
      if (!aborted) {
        this.fireWebhooks('run.failed', `${task.title} (failed)`, `${run.agentId}: ${message}`);
      }

      this.updateTask(task.id, {
        status: aborted ? 'review' : 'failed'
      });
    } finally {
      this.activeControllers.delete(run.id);
    }
  }

  listLocalDirectories(requestedPath?: string): DirectoryListingResponse {
    const roots: DirectoryRootItem[] = [];
    const seenRootPaths = new Set<string>();
    const pushRoot = (item: DirectoryRootItem) => {
      const normalized = path.resolve(item.path);
      if (seenRootPaths.has(normalized.toLowerCase())) return;
      if (!fs.existsSync(normalized)) return;
      seenRootPaths.add(normalized.toLowerCase());
      roots.push({ ...item, path: normalized });
    };

    if (process.platform === 'win32') {
      for (let code = 67; code <= 90; code++) {
        const letter = String.fromCharCode(code);
        const drivePath = `${letter}:\\`;
        try {
          if (fs.existsSync(drivePath)) {
            pushRoot({ label: drivePath, path: drivePath, kind: 'drive' });
          }
        } catch {
          // Ignore inaccessible drives
        }
      }
    } else {
      pushRoot({ label: '/', path: '/', kind: 'drive' });
    }

    const homeDir = os.homedir();
    pushRoot({ label: 'Home', path: homeDir, kind: 'home' });
    pushRoot({ label: 'Desktop', path: path.join(homeDir, 'Desktop'), kind: 'desktop' });
    pushRoot({ label: 'Documents', path: path.join(homeDir, 'Documents'), kind: 'documents' });

    for (const proj of this.store.getSettings().projects) {
      pushRoot({ label: proj.name, path: proj.repoPath, kind: 'project' });
    }

    let targetPath = '';
    if (requestedPath && requestedPath.trim()) {
      const candidate = path.resolve(requestedPath.trim());
      try {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
          targetPath = candidate;
        }
      } catch {
        // Fall back to cwd / home
      }
    }

    if (!targetPath) {
      const cwd = process.cwd();
      try {
        targetPath = fs.existsSync(cwd) && fs.statSync(cwd).isDirectory() ? cwd : homeDir;
      } catch {
        targetPath = homeDir;
      }
    }

    const parentCandidate = path.dirname(targetPath);
    const parentPath = parentCandidate && parentCandidate !== targetPath ? parentCandidate : null;

    let isGitRepo = false;
    try {
      isGitRepo = fs.existsSync(path.join(targetPath, '.git'));
    } catch {
      isGitRepo = false;
    }

    const excludedNames = new Set([
      '$recycle.bin',
      'system volume information',
      'recovery',
      'node_modules',
      '.git'
    ]);

    const directories: DirectoryEntryItem[] = [];
    try {
      const entries = fs.readdirSync(targetPath, { withFileTypes: true });
      for (const entry of entries) {
        if (excludedNames.has(entry.name.toLowerCase())) continue;
        const fullPath = path.join(targetPath, entry.name);
        let isDir = entry.isDirectory();
        if (!isDir && entry.isSymbolicLink()) {
          try {
            isDir = fs.statSync(fullPath).isDirectory();
          } catch {
            isDir = false;
          }
        }
        if (!isDir) continue;
        let entryIsGit = false;
        try {
          entryIsGit = fs.existsSync(path.join(fullPath, '.git'));
        } catch {
          entryIsGit = false;
        }
        directories.push({
          name: entry.name,
          path: fullPath,
          isGitRepo: entryIsGit
        });
      }
    } catch {
      // Return empty directory list for restricted folders
    }

    directories.sort((a, b) => {
      if (a.isGitRepo !== b.isGitRepo) return a.isGitRepo ? -1 : 1;
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    });

    return {
      currentPath: targetPath,
      parentPath,
      isGitRepo,
      roots,
      directories: directories.slice(0, 300)
    };
  }

  async pickLocalFolderDialog(initialPath?: string): Promise<PickFolderResponse> {
    let startDir = os.homedir();
    if (initialPath && initialPath.trim()) {
      const candidate = path.resolve(initialPath.trim());
      try {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
          startDir = candidate;
        } else {
          const parent = path.dirname(candidate);
          if (fs.existsSync(parent) && fs.statSync(parent).isDirectory()) {
            startDir = parent;
          }
        }
      } catch {
        // Keep homeDir fallback
      }
    }

    if (process.platform === 'win32') {
      const psScript = [
        "$ProgressPreference = 'SilentlyContinue'",
        '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
        '$initDir = $env:PHASOR_INIT_DIR',
        'try {',
        "  Add-Type -TypeDefinition @'",
        'using System;',
        'using System.Runtime.InteropServices;',
        'namespace PhasorNative {',
        '  [ComImport, Guid("DC1C5A9C-E88A-4dde-A5A1-60F82A20AEF7")] internal class FileOpenDialogRCW {}',
        '  [ComImport, Guid("42f85136-db7e-439c-85f1-e4075d135fc8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]',
        '  internal interface IFileOpenDialog {',
        '    [PreserveSig] int Show(IntPtr parent);',
        '    void SetFileTypes(uint cFileTypes, IntPtr rgFilterSpec);',
        '    void SetFileTypeIndex(uint iFileType);',
        '    void GetFileTypeIndex(out uint piFileType);',
        '    void Advise(IntPtr pfde, out uint pdwCookie);',
        '    void Unadvise(uint dwCookie);',
        '    void SetOptions(uint fos);',
        '    void GetOptions(out uint pfos);',
        '    void SetDefaultFolder(IShellItem psi);',
        '    void SetFolder(IShellItem psi);',
        '    void GetFolder(out IShellItem ppsi);',
        '    void GetCurrentSelection(out IShellItem ppsi);',
        '    void SetFileName([MarshalAs(UnmanagedType.LPWStr)] string pszName);',
        '    void GetFileName([MarshalAs(UnmanagedType.LPWStr)] out string pszName);',
        '    void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string pszTitle);',
        '    void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string pszText);',
        '    void SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string pszLabel);',
        '    void GetResult(out IShellItem ppsi);',
        '  }',
        '  [ComImport, Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]',
        '  internal interface IShellItem {',
        '    void BindToHandler(IntPtr pbc, [MarshalAs(UnmanagedType.LPStruct)] Guid bhid, [MarshalAs(UnmanagedType.LPStruct)] Guid riid, out IntPtr ppv);',
        '    void GetParent(out IShellItem ppsi);',
        '    void GetDisplayName(uint sigdnName, [MarshalAs(UnmanagedType.LPWStr)] out string ppszName);',
        '    void GetAttributes(uint sfgaoMask, out uint psfgaoAttribs);',
        '    void Compare(IShellItem psi, uint hint, out int piOrder);',
        '  }',
        '  public static class FolderPicker {',
        '    [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]',
        '    private static extern void SHCreateItemFromParsingName([MarshalAs(UnmanagedType.LPWStr)] string pszPath, IntPtr pbc, [MarshalAs(UnmanagedType.LPStruct)] Guid riid, out IShellItem ppv);',
        '    [DllImport("user32.dll")]',
        '    private static extern IntPtr GetForegroundWindow();',
        '    public static string Pick(string initialPath) {',
        '      var dlg = (IFileOpenDialog)(new FileOpenDialogRCW());',
        '      uint opts;',
        '      dlg.GetOptions(out opts);',
        '      dlg.SetOptions(opts | 0x20u | 0x40u);',
        '      if (!string.IsNullOrEmpty(initialPath)) {',
        '        try {',
        '          IShellItem item;',
        '          SHCreateItemFromParsingName(initialPath, IntPtr.Zero, typeof(IShellItem).GUID, out item);',
        '          dlg.SetFolder(item);',
        '        } catch {}',
        '      }',
        '      int hr = dlg.Show(GetForegroundWindow());',
        '      if (hr != 0) return null;',
        '      IShellItem result;',
        '      dlg.GetResult(out result);',
        '      string path;',
        '      result.GetDisplayName(0x80058000u, out path);',
        '      return path;',
        '    }',
        '  }',
        '}',
        "'@",
        '  $picked = [PhasorNative.FolderPicker]::Pick($initDir)',
        "  if ($picked) { Write-Output ('PHASOR_PICKED:' + $picked) } else { Write-Output 'PHASOR_CANCELED' }",
        '} catch {',
        '  Add-Type -AssemblyName System.Windows.Forms',
        '  $owner = New-Object System.Windows.Forms.Form',
        '  $owner.TopMost = $true',
        '  $dlg = New-Object System.Windows.Forms.FolderBrowserDialog',
        '  if ($initDir) { $dlg.SelectedPath = $initDir }',
        '  if ($dlg.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) {',
        "    Write-Output ('PHASOR_PICKED:' + $dlg.SelectedPath)",
        '  } else {',
        "    Write-Output 'PHASOR_CANCELED'",
        '  }',
        '  $owner.Dispose()',
        '}'
      ].join('\n');

      const encoded = Buffer.from(psScript, 'utf16le').toString('base64');
      return await new Promise<PickFolderResponse>((resolve) => {
        execFile(
          'powershell.exe',
          ['-NoProfile', '-NonInteractive', '-STA', '-EncodedCommand', encoded],
          {
            windowsHide: true,
            timeout: 120_000,
            env: { ...process.env, PHASOR_INIT_DIR: startDir }
          },
          (err, stdout) => {
            if (err) {
              resolve({ path: null, canceled: false, supported: false });
              return;
            }
            const match = stdout.match(/^PHASOR_PICKED:(.+)$/m);
            if (match?.[1]) {
              resolve({ path: match[1].trim(), canceled: false, supported: true });
              return;
            }
            if (/^PHASOR_CANCELED$/m.test(stdout)) {
              resolve({ path: null, canceled: true, supported: true });
              return;
            }
            resolve({ path: null, canceled: false, supported: false });
          }
        );
      });
    }

    if (process.platform === 'darwin') {
      return await new Promise<PickFolderResponse>((resolve) => {
        execFile(
          'osascript',
          [
            '-e',
            'POSIX path of (choose folder default location (POSIX file (system attribute "PHASOR_INIT_DIR")))'
          ],
          {
            timeout: 120_000,
            env: { ...process.env, PHASOR_INIT_DIR: startDir }
          },
          (err, stdout) => {
            if (err) {
              const canceled = /User canceled|-128/i.test(err.message);
              resolve({ path: null, canceled, supported: true });
              return;
            }
            const picked = stdout.trim().replace(/\/+$/, '') || '/';
            resolve({ path: picked, canceled: false, supported: true });
          }
        );
      });
    }

    return await new Promise<PickFolderResponse>((resolve) => {
      execFile(
        'zenity',
        ['--file-selection', '--directory', `--filename=${startDir}/`],
        { timeout: 120_000 },
        (err, stdout) => {
          if (!err && stdout.trim()) {
            resolve({ path: stdout.trim(), canceled: false, supported: true });
            return;
          }
          if (err && (err as NodeJS.ErrnoException).code !== 'ENOENT') {
            resolve({ path: null, canceled: true, supported: true });
            return;
          }
          execFile('kdialog', ['--getexistingdirectory', startDir], { timeout: 120_000 }, (kErr, kOut) => {
            if (!kErr && kOut.trim()) {
              resolve({ path: kOut.trim(), canceled: false, supported: true });
              return;
            }
            if (kErr && (kErr as NodeJS.ErrnoException).code === 'ENOENT') {
              resolve({ path: null, canceled: false, supported: false });
              return;
            }
            resolve({ path: null, canceled: true, supported: true });
          });
        }
      );
    });
  }
}
