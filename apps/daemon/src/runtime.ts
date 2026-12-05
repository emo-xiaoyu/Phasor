import { execFile, execFileSync, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  type AdapterProviderConfig,
  type AgentLoginController,
  CUSTOM_ACP_AGENT_PRESETS,
  checkAgentLatestVersion,
  detectAgents,
  detectAgentsLive,
  disposeAcpSessionPool,
  getAdapter,
  getAgentLifecycleMeta,
  getCachedAgents,
  getDetectedSystemProxy,
  getIsolatedSlotDirIfOwned,
  hasSecretEnvKey,
  inferProviderModelSpec,
  inspectQuotaProfileAuth,
  invalidateAntigravityProbeCache,
  normalizeAnthropicSdkBaseUrl,
  normalizeOpenAiBaseUrl,
  probeAcpAgent,
  provisionIsolatedAccountSlot,
  runAgentInstall,
  setCustomCommandPaths,
  setDiscoveryCacheFile,
  setRuntimeProxySettings,
  startAgentLoginFlow,
  syncCustomAcpAgents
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
import { BuiltinAgentIdSchema } from '@phasor/protocol';
import type {
  AcpProbeResult,
  AgentDetection,
  AgentId,
  AgentInstallJob,
  AgentLoginSession,
  AllowedToolRule,
  ApprovalOption,
  ApprovalRequest,
  Artifact,
  BotActionKind,
  BotMemoryItem,
  BotMessage,
  BotMessageSource,
  BotPlaybook,
  BotStateSnapshot,
  ChannelWebhook,
  CreateQuotaProfileInput,
  CreateSkillInput,
  CreateSubTopicInput,
  CreateTaskInput,
  CustomAcpAgentConfig,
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
  MergeSubTopicBackInput,
  PhasorSettings,
  PickFolderResponse,
  ProviderModelSpec,
  QuotaProfile,
  ReasoningEffort,
  ResolveApprovalInput,
  Run,
  SpecialistPreset,
  StartAgentInstallInput,
  StartAgentLoginInput,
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
  private readonly queuedRuns = new Map<string, StartRunInput[]>();
  private readonly pendingDeltas = new Map<
    string,
    { taskId: string; runId: string; nodeId: string; delta: string }
  >();
  private deltaFlushTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly installJobs = new Map<string, { job: AgentInstallJob; controller: AbortController }>();
  private readonly loginSessions = new Map<
    string,
    { session: AgentLoginSession; controller: AgentLoginController }
  >();
  private readonly logs: DaemonLogEntry[] = [];
  private readonly startedAtMs = Date.now();
  private readonly bot: PhasorBotController;
  private refreshTimer: ReturnType<typeof setInterval> | null = null;
  private startupTimer: ReturnType<typeof setTimeout> | null = null;
  private updateCheckTimer: ReturnType<typeof setInterval> | null = null;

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
    this.healImplicitTransportDefaults();
    syncCustomAcpAgents(this.store.getSettings().customAcpAgents ?? []);
    this.ensureWorkbenchControlSkill();
    setRuntimeProxySettings(this.store.getSettings().proxy);
    this.log('info', 'daemon', `Phasor runtime initialized (dataDir=${dataDir})`);

    // Pre-warm live agent & quota discovery asynchronously after startup
    this.startupTimer = setTimeout(() => {
      void this.detectAgents(true)
        .then((list) => {
          this.log('info', 'discovery', `Probed ${list.filter((a) => a.available).length} available agents`);
          this.broadcast({ event: 'agents.updated', payload: list });
          if (this.store.getSettings().general.autoCheckAgentUpdates !== false) {
            setTimeout(() => {
              void this.checkAgentUpdates(undefined, false).catch(() => {});
            }, 2500).unref?.();
          }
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

    // Periodically check CLI updates in background every 6 hours when enabled
    this.updateCheckTimer = setInterval(() => {
      if (this.store.getSettings().general.autoCheckAgentUpdates !== false) {
        void this.checkAgentUpdates(undefined, true).catch(() => {});
      }
    }, 6 * 60 * 60 * 1000);
    this.updateCheckTimer.unref?.();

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
    if (this.updateCheckTimer) {
      clearInterval(this.updateCheckTimer);
      this.updateCheckTimer = null;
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

  private healImplicitTransportDefaults(): void {
    // Earlier builds stamped every new task with preferredTransport='native', which forced
    // dual-mode engines off their richer ACP channel. Clear it so engine defaults apply again.
    for (const task of this.store.listTasks()) {
      if (task.preferredTransport === 'native') {
        const { preferredTransport: _drop, ...rest } = task;
        this.store.upsertTask(rest as Task);
      }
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
    const customPaths: Partial<Record<string, string | null>> = {};
    for (const [id, cfg] of Object.entries(this.store.getSettings().engines)) {
      if (cfg.customCommandPath) {
        customPaths[id] = cfg.customCommandPath;
      }
    }
    setCustomCommandPaths(customPaths);

    const activeEnvByAgent: Partial<Record<AgentId, Record<string, string>>> = {};
    for (const prof of this.store.listQuotaProfiles()) {
      if (prof.isDefault && Object.keys(prof.envOverrides ?? {}).length > 0) {
        activeEnvByAgent[prof.agentId] = prof.envOverrides;
      }
    }

    const live = await detectAgentsLive({ forceRefresh, activeEnvByAgent });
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
          if (Object.keys(def.envOverrides ?? {}).length === 0 && Object.keys(activeAccount.envOverrides ?? {}).length > 0) {
            patch.envOverrides = activeAccount.envOverrides;
          }
        }
        if (activeAccount?.email && !def.accountEmail) {
          patch.accountEmail = activeAccount.email;
        }
        if (activeAccount?.plan && !def.planLabel) {
          patch.planLabel = activeAccount.plan;
        }
        if (agent.quotaWindowPrimary) {
          const remain5h = Math.max(0, Math.round(100 - agent.quotaWindowPrimary.usedPercent));
          patch.window5hRemainingPercent = remain5h;
          patch.window5hResetsAt = agent.quotaWindowPrimary.resetsAt ?? null;
        }
        if (agent.quotaWindowSecondary) {
          const remainWk = Math.max(0, Math.round(100 - agent.quotaWindowSecondary.usedPercent));
          patch.windowWeeklyRemainingPercent = remainWk;
          patch.windowWeeklyResetsAt = agent.quotaWindowSecondary.resetsAt ?? null;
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

      // Auto-register any additional discovered local accounts as QuotaProfiles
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
          this.broadcast({ event: 'quota.updated', payload: this.sanitizeQuotaProfile(created, agent) });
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
      customAcpAgents: patch.customAcpAgents ?? cur.customAcpAgents ?? [],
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
    if (patch.customAcpAgents) {
      syncCustomAcpAgents(next.customAcpAgents);
    }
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

  listCustomAcpPresets() {
    return CUSTOM_ACP_AGENT_PRESETS;
  }

  async upsertCustomAcpAgent(config: CustomAcpAgentConfig): Promise<AgentDetection[]> {
    const id = config.id.trim().toLowerCase();
    if (BuiltinAgentIdSchema.safeParse(id).success) {
      throw new Error(`Agent ID "${id}" is reserved by a built-in engine.`);
    }
    const normalized: CustomAcpAgentConfig = {
      ...config,
      id,
      label: config.label.trim(),
      command: config.command.trim(),
      args: (config.args ?? []).map((s) => s.trim()).filter(Boolean)
    };
    const cur = this.store.getSettings();
    const list = [...(cur.customAcpAgents ?? [])];
    const idx = list.findIndex((item) => item.id === id);
    if (idx >= 0) {
      list[idx] = normalized;
    } else {
      list.push(normalized);
    }
    this.updateSettings({ customAcpAgents: list });
    const agents = await this.detectAgents(true);
    this.broadcast({ event: 'agents.updated', payload: agents });
    this.log('info', 'acp', `Registered custom ACP agent "${id}" (${normalized.command} ${normalized.args.join(' ')})`);
    return agents;
  }

  async deleteCustomAcpAgent(id: string): Promise<AgentDetection[]> {
    const cur = this.store.getSettings();
    const nextList = (cur.customAcpAgents ?? []).filter((item) => item.id !== id);
    this.updateSettings({ customAcpAgents: nextList });
    const agents = await this.detectAgents(true);
    this.broadcast({ event: 'agents.updated', payload: agents });
    this.log('info', 'acp', `Removed custom ACP agent "${id}"`);
    return agents;
  }

  async probeCustomAcpAgent(input: {
    command: string;
    args: string[];
    env?: Record<string, string>;
  }): Promise<AcpProbeResult> {
    return probeAcpAgent({
      command: input.command.trim(),
      args: (input.args ?? []).map((s) => s.trim()).filter(Boolean),
      envOverrides: input.env ?? {}
    });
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

  chatWithBot(message: string, source: BotMessageSource = 'desktop', repoPath?: string): Promise<BotMessage> {
    return this.bot.handleChatMessage(message, source, repoPath);
  }

  cancelBotChat(): boolean {
    return this.bot.cancelActiveChat();
  }

  clearBotMessages(): void {
    this.bot.clearMessages();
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
      preferredTransport: input.preferredTransport,
      previewUrl: input.previewUrl,
      sessionIds: {},
      kind: input.kind ?? 'task',
      parentTaskId: input.parentTaskId ?? null,
      subTopicKind: input.subTopicKind ?? null,
      forkFromNodeId: input.forkFromNodeId ?? null,
      worktreeMode: input.worktreeMode ?? (provisioned.isolated ? 'isolated' : 'shared_parent'),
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

  createSubTopic(parentId: string, input: CreateSubTopicInput): Task {
    const rawParent = this.store.getTask(parentId);
    if (!rawParent) {
      throw new Error('Parent topic not found');
    }
    // Keep a clean 2-level Topic -> Sub-topic tree
    const parent = rawParent.parentTaskId
      ? (this.store.getTask(rawParent.parentTaskId) ?? rawParent)
      : rawParent;

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const settings = this.store.getSettings();
    const worktreeMode = input.worktreeMode ?? 'shared_parent';
    const subTopicKind = input.subTopicKind ?? 'branch';
    const agentId = input.activeAgentId ?? rawParent.activeAgentId;
    const defaultTitle =
      subTopicKind === 'fork'
        ? `${rawParent.title} · 分叉`
        : subTopicKind === 'delegate'
          ? `${rawParent.title} · @${agentId}`
          : `${rawParent.title} · 子主题`;
    const title = input.title?.trim() || defaultTitle;

    let branchName = parent.branchName;
    let worktreePath = parent.worktreePath;
    let useWorktree = false;

    if (worktreeMode === 'isolated') {
      const effectiveRoot = settings.git.worktreesRoot.trim() || this.worktreesRoot;
      const provisioned = provisionWorktree({
        repoPath: parent.repoPath,
        taskId: id,
        title,
        worktreesRoot: effectiveRoot,
        useWorktree: true,
        branchPrefix: `${settings.git.branchPrefix}sub-`
      });
      branchName = provisioned.branchName;
      worktreePath = provisioned.worktreePath;
      useWorktree = provisioned.isolated;
    }

    const defaultProfile =
      input.activeProfileId !== undefined
        ? input.activeProfileId
        : agentId === rawParent.activeAgentId
          ? rawParent.activeProfileId
          : (this.store.listQuotaProfiles().find((p) => p.agentId === agentId && p.isDefault)?.id ?? null);

    const engineCfg = settings.engines[agentId];
    const subTask: Task = {
      id,
      title,
      description:
        subTopicKind === 'fork'
          ? `Forked from "${rawParent.title}"`
          : `Sub-topic of "${parent.title}"`,
      repoPath: parent.repoPath,
      branchName,
      worktreePath,
      useWorktree,
      status: 'todo',
      activeAgentId: agentId,
      activeProfileId: defaultProfile,
      activeModel:
        input.activeModel !== undefined
          ? input.activeModel
          : agentId === rawParent.activeAgentId
            ? rawParent.activeModel
            : (engineCfg?.defaultModel ?? null),
      executionMode: input.executionMode ?? rawParent.executionMode,
      reasoningEffort: input.reasoningEffort ?? rawParent.reasoningEffort,
      preferredTransport: rawParent.preferredTransport,
      previewUrl: parent.previewUrl,
      sessionIds: {},
      kind: parent.kind,
      parentTaskId: parent.id,
      subTopicKind,
      forkFromNodeId: input.forkFromNodeId ?? null,
      worktreeMode,
      priority: parent.priority,
      tags: [...parent.tags],
      checklist: [],
      archived: false,
      createdAt: now,
      updatedAt: now
    };

    this.store.upsertTask(subTask);
    this.broadcast({ event: 'task.updated', payload: subTask });

    // Seed inherited context from parent when forked from a specific node or topic
    const parentNodes = this.listTreeNodes(rawParent.id);
    if (parentNodes.length > 0 && (input.forkFromNodeId || subTopicKind === 'fork')) {
      let slice = parentNodes;
      if (input.forkFromNodeId) {
        const idx = parentNodes.findIndex((n) => n.id === input.forkFromNodeId);
        if (idx >= 0) {
          slice = parentNodes.slice(0, idx + 1);
        }
      }
      const recentDigest = slice
        .filter((n) => n.type === 'prompt' || n.type === 'message' || n.type === 'handover')
        .slice(-6)
        .map((n) => `**[${n.type}] ${n.title}**\n${n.content.slice(0, 600)}`)
        .join('\n\n---\n\n');
      if (recentDigest) {
        const seedNode: EventNode = {
          id: crypto.randomUUID(),
          taskId: subTask.id,
          runId: 'fork-seed',
          parentId: null,
          type: 'handover',
          agentId: subTask.activeAgentId,
          title: `Context inherited from "${rawParent.title}"`,
          content: recentDigest,
          meta: {
            sourceTaskId: rawParent.id,
            forkFromNodeId: input.forkFromNodeId ?? null
          },
          createdAt: now
        };
        this.trees.append(seedNode);
        this.broadcast({ event: 'node.appended', payload: seedNode });
      }
    }

    if (input.initialPrompt?.trim()) {
      const promptText = input.initialPrompt.trim();
      const seedNodes = this.listTreeNodes(subTask.id);
      const effectivePrompt =
        seedNodes.length > 0 && seedNodes[0].type === 'handover'
          ? `Context inherited from parent topic "${rawParent.title}":\n\n${seedNodes[0].content}\n\n---\n\nTask:\n${promptText}`
          : promptText;
      this.startRun(subTask.id, {
        prompt: effectivePrompt,
        agentId: subTask.activeAgentId,
        profileId: subTask.activeProfileId,
        model: subTask.activeModel,
        executionMode: subTask.executionMode,
        reasoningEffort: subTask.reasoningEffort
      });
    }

    this.log('info', 'subtopic', `Created sub-topic "${subTask.title}" under "${parent.title}" (${subTopicKind}, ${worktreeMode})`);
    return this.store.getTask(subTask.id) ?? subTask;
  }

  mergeSubTopicToParent(
    subTaskId: string,
    input: MergeSubTopicBackInput
  ): { parentTask: Task; handoverNode: EventNode } {
    const sub = this.store.getTask(subTaskId);
    if (!sub || !sub.parentTaskId) {
      throw new Error('Sub-topic or parent topic not found');
    }
    const parent = this.store.getTask(sub.parentTaskId);
    if (!parent) {
      throw new Error('Parent topic not found');
    }

    const subNodes = this.listTreeNodes(sub.id);
    const lastMessages = subNodes
      .filter((n) => n.type === 'message')
      .slice(-2)
      .map((n) => n.content.trim())
      .filter(Boolean);
    const diff = fs.existsSync(sub.worktreePath) ? captureGitDiff(sub.worktreePath) : null;
    const parts: string[] = [];
    if (input.note?.trim()) {
      parts.push(input.note.trim());
    }
    if (lastMessages.length > 0) {
      parts.push(lastMessages.join('\n\n'));
    } else {
      parts.push(`Sub-topic "${sub.title}" (${sub.status}) summary merged back.`);
    }
    if (diff && diff.changedFiles.length > 0) {
      parts.push(`**Changed files (${diff.changedFiles.length})**:\n${diff.changedFiles.map((f) => `- \`${f}\``).join('\n')}`);
    }

    const parentNodes = this.listTreeNodes(parent.id);
    const handoverNode: EventNode = {
      id: crypto.randomUUID(),
      taskId: parent.id,
      runId: 'subtopic-merge',
      parentId: parentNodes[parentNodes.length - 1]?.id ?? null,
      type: 'handover',
      agentId: sub.activeAgentId,
      title: `Sub-topic Summary: ${sub.title}`,
      content: parts.join('\n\n'),
      meta: {
        fromSubTopicId: sub.id,
        fromSubTopicTitle: sub.title,
        fromAgentId: sub.activeAgentId
      },
      createdAt: new Date().toISOString()
    };
    this.trees.append(handoverNode);
    this.broadcast({ event: 'node.appended', payload: handoverNode });

    if (input.autoContinueParent) {
      this.startRun(parent.id, {
        prompt: `The sub-topic "${sub.title}" has reported back with the following findings:\n\n${handoverNode.content}\n\nPlease incorporate these findings and continue the parent topic.`,
        parentNodeId: handoverNode.id
      });
    }

    this.log('info', 'subtopic', `Merged sub-topic "${sub.title}" summary back to "${parent.title}"`);
    return { parentTask: this.store.getTask(parent.id) ?? parent, handoverNode };
  }

  promoteSubTopic(subTaskId: string): Task | null {
    const sub = this.store.getTask(subTaskId);
    if (!sub) return null;
    const updated: Task = {
      ...sub,
      parentTaskId: null,
      subTopicKind: null,
      forkFromNodeId: null,
      updatedAt: new Date().toISOString()
    };
    this.store.upsertTask(updated);
    this.broadcast({ event: 'task.updated', payload: updated });
    return updated;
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

    // Column-driven auto-handoff on Kanban status transitions
    if (patch.status && patch.status !== existing.status) {
      const colAgent = this.store.getSettings().board?.columnAgents?.[patch.status];
      const hasRunning = this.store.listRuns(id).some((r) => r.status === 'running');
      if (colAgent && !hasRunning) {
        const promptForCol =
          patch.status === 'review'
            ? this.store.getSettings().board?.reviewPrompt ||
              '请审查当前工作区的代码变更与架构边界，总结改动亮点、潜在风险及验收结论。'
            : `Task moved to "${patch.status}" column. Please continue and complete the work for "${updated.title}".`;
        this.appendNode({
          taskId: id,
          runId: 'board-column-handoff',
          parentId: this.trees.getLatestNode(id)?.id ?? null,
          type: 'status',
          agentId: colAgent,
          title: `Board Handoff → ${colAgent}`,
          content: `Status changed (${existing.status} → ${patch.status}); automatically assigned to ${colAgent}.`,
          meta: { fromStatus: existing.status, toStatus: patch.status, columnAgent: colAgent }
        });
        setTimeout(() => {
          try {
            this.startRun(id, {
              prompt: promptForCol,
              agentId: colAgent
            });
          } catch {
            // Ignore if task was deleted before timer fired
          }
        }, 50).unref?.();
      }
    }

    return updated;
  }

  private getWorkbenchMcpScriptPath(): string {
    return path.join(os.homedir(), '.phasor', 'bin', 'phasor-mcp.cjs');
  }

  private ensureWorkbenchControlSkill(): void {
    try {
      const mcpPath = this.getWorkbenchMcpScriptPath();
      fs.mkdirSync(path.dirname(mcpPath), { recursive: true });
      const mcpSource = `#!/usr/bin/env node
'use strict';
const readline = require('node:readline');

const DAEMON_URL = (process.env.PHASOR_DAEMON_URL || 'http://127.0.0.1:4318').replace(/\\/+$/, '');
const TASK_ID = process.env.PHASOR_TASK_ID || '';

const TOOLS = [
  {
    name: 'phasor_get_task_context',
    description: 'Read the current Phasor task metadata, checklist, parent topic, and child sub-topics.',
    inputSchema: { type: 'object', properties: { taskId: { type: 'string' } } }
  },
  {
    name: 'phasor_update_checklist',
    description: 'Update or check off checklist items on the current Phasor task.',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string' },
        completeText: { type: 'string', description: 'Substring of a checklist item to mark as done' },
        addItems: { type: 'array', items: { type: 'string' }, description: 'New checklist item titles to append' },
        items: {
          type: 'array',
          items: { type: 'object', properties: { id: { type: 'string' }, text: { type: 'string' }, done: { type: 'boolean' } }, required: ['text', 'done'] }
        }
      }
    }
  },
  {
    name: 'phasor_spawn_subtopic',
    description: 'Spawn a sub-topic under the current Phasor task for parallel investigation, code review, or delegation.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        initialPrompt: { type: 'string' },
        agentId: { type: 'string' },
        worktreeMode: { type: 'string', enum: ['shared_parent', 'isolated'] }
      },
      required: ['title']
    }
  },
  {
    name: 'phasor_advance_status',
    description: 'Advance the current Phasor task status on the Kanban board (e.g. to "review" or "done").',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string' },
        status: { type: 'string', enum: ['todo', 'planning', 'running', 'review', 'done'] }
      },
      required: ['status']
    }
  }
];

function send(obj) {
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...obj }) + '\\n');
}

async function callApi(urlPath, init) {
  const res = await fetch(DAEMON_URL + urlPath, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init && init.headers ? init.headers : {}) }
  });
  const text = await res.text();
  if (!res.ok) throw new Error('HTTP ' + res.status + ': ' + text);
  return text ? JSON.parse(text) : {};
}

async function handleToolCall(name, args) {
  const targetId = (args && args.taskId) || TASK_ID;
  if (!targetId) throw new Error('PHASOR_TASK_ID is not set and no taskId was provided.');

  if (name === 'phasor_get_task_context') {
    const tasks = await callApi('/api/tasks');
    const task = tasks.find((t) => t.id === targetId);
    if (!task) throw new Error('Task not found: ' + targetId);
    const parent = task.parentTaskId ? tasks.find((t) => t.id === task.parentTaskId) : null;
    const subTopics = tasks.filter((t) => t.parentTaskId === targetId).map((t) => ({ id: t.id, title: t.title, status: t.status, agentId: t.activeAgentId }));
    return { id: task.id, title: task.title, description: task.description, status: task.status, branchName: task.branchName, checklist: task.checklist || [], parent: parent ? { id: parent.id, title: parent.title } : null, subTopics };
  }

  if (name === 'phasor_update_checklist') {
    const tasks = await callApi('/api/tasks');
    const task = tasks.find((t) => t.id === targetId);
    if (!task) throw new Error('Task not found: ' + targetId);
    let next = Array.isArray(task.checklist) ? task.checklist.map((c) => ({ ...c })) : [];
    if (Array.isArray(args.items)) {
      next = args.items.map((item, idx) => ({ id: item.id || ('chk-' + Date.now() + '-' + idx), text: String(item.text), done: Boolean(item.done) }));
    }
    if (Array.isArray(args.addItems)) {
      for (const text of args.addItems) {
        if (typeof text === 'string' && text.trim()) {
          next.push({ id: 'chk-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6), text: text.trim(), done: false });
        }
      }
    }
    if (typeof args.completeText === 'string' && args.completeText.trim()) {
      const needle = args.completeText.trim().toLowerCase();
      next = next.map((c) => (c.text.toLowerCase().includes(needle) ? { ...c, done: true } : c));
    }
    const updated = await callApi('/api/tasks/' + encodeURIComponent(targetId), { method: 'PATCH', body: JSON.stringify({ checklist: next }) });
    return { ok: true, checklist: updated.checklist };
  }

  if (name === 'phasor_spawn_subtopic') {
    const sub = await callApi('/api/tasks/' + encodeURIComponent(targetId) + '/subtopics', {
      method: 'POST',
      body: JSON.stringify({
        title: args.title,
        subTopicKind: 'delegate',
        worktreeMode: args.worktreeMode || 'shared_parent',
        activeAgentId: args.agentId || undefined,
        initialPrompt: args.initialPrompt || undefined
      })
    });
    return { ok: true, subTopicId: sub.id, title: sub.title, status: sub.status };
  }

  if (name === 'phasor_advance_status') {
    const updated = await callApi('/api/tasks/' + encodeURIComponent(targetId), {
      method: 'PATCH',
      body: JSON.stringify({ status: args.status })
    });
    return { ok: true, id: updated.id, status: updated.status };
  }

  throw new Error('Unknown tool: ' + name);
}

const rl = readline.createInterface({ input: process.stdin });
rl.on('line', async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let msg;
  try { msg = JSON.parse(trimmed); } catch { return; }
  const { id, method, params } = msg;
  if (method === 'initialize') {
    send({
      id,
      result: {
        protocolVersion: '2024-11-05',
        serverInfo: { name: 'phasor-workbench', version: '1.0.0' },
        capabilities: { tools: {} }
      }
    });
    return;
  }
  if (method === 'notifications/initialized') return;
  if (method === 'tools/list') {
    send({ id, result: { tools: TOOLS } });
    return;
  }
  if (method === 'tools/call') {
    try {
      const data = await handleToolCall(params && params.name, (params && params.arguments) || {});
      send({ id, result: { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] } });
    } catch (err) {
      send({ id, result: { isError: true, content: [{ type: 'text', text: err && err.message ? err.message : String(err) }] } });
    }
    return;
  }
  if (id !== undefined) {
    send({ id, error: { code: -32601, message: 'Method not found: ' + method } });
  }
});
`;
      fs.writeFileSync(mcpPath, mcpSource, 'utf8');

      const skillContent = `---
name: phasor-workbench
description: Interact with the local Phasor multi-agent workbench to read current task context, check off checklist items, spawn sub-topics, or advance board status.
---

# Phasor Workbench Control Skill

When running inside Phasor, these environment variables are injected automatically:
- \`PHASOR_TASK_ID\`: Current task ID
- \`PHASOR_RUN_ID\`: Current run ID
- \`PHASOR_DAEMON_URL\`: Local control plane URL (default \`http://127.0.0.1:4318\`)

## Preferred: Native MCP Tools (\`phasor-workbench\`)
- \`phasor_get_task_context\` — Read current task title, description, checklist, parent/sub-topics.
- \`phasor_update_checklist\` — Mark checklist items done (\`completeText\`) or add new items (\`addItems\`).
- \`phasor_spawn_subtopic\` — Create a parallel sub-topic under the current task.
- \`phasor_advance_status\` — Move the task on the Kanban board (e.g. \`review\` or \`done\`).

## Fallback: Local HTTP Endpoints
- \`GET $PHASOR_DAEMON_URL/api/tasks\`
- \`PATCH $PHASOR_DAEMON_URL/api/tasks/$PHASOR_TASK_ID\`
- \`POST $PHASOR_DAEMON_URL/api/tasks/$PHASOR_TASK_ID/subtopics\`
`;
      for (const dir of [
        path.join(os.homedir(), '.phasor', 'skills', 'phasor-workbench'),
        path.join(os.homedir(), '.agents', 'skills', 'phasor-workbench')
      ]) {
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, 'SKILL.md'), skillContent, 'utf8');
      }
    } catch {
      // Non-fatal
    }
  }

  private enqueueDeltaBroadcast(taskId: string, runId: string, nodeId: string, delta: string): void {
    const existing = this.pendingDeltas.get(nodeId);
    if (existing) {
      existing.delta += delta;
    } else {
      this.pendingDeltas.set(nodeId, { taskId, runId, nodeId, delta });
    }
    if (!this.deltaFlushTimer) {
      this.deltaFlushTimer = setTimeout(() => {
        this.deltaFlushTimer = null;
        this.flushAllPendingDeltas();
      }, 30);
      this.deltaFlushTimer.unref?.();
    }
  }

  private flushPendingDelta(nodeId: string): void {
    const item = this.pendingDeltas.get(nodeId);
    if (!item) return;
    this.pendingDeltas.delete(nodeId);
    this.broadcast({
      event: 'node.delta',
      payload: {
        taskId: item.taskId,
        runId: item.runId,
        nodeId: item.nodeId,
        delta: item.delta,
        done: false
      }
    });
  }

  private flushAllPendingDeltas(): void {
    for (const nodeId of [...this.pendingDeltas.keys()]) {
      this.flushPendingDelta(nodeId);
    }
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
    disposeAcpSessionPool(`${id}:`);
    this.queuedRuns.delete(id);
    // Never remove the parent's shared worktree when deleting a shared_parent sub-topic
    const isSharedChild =
      Boolean(existing.parentTaskId) && existing.worktreeMode === 'shared_parent';
    if (!isSharedChild) {
      removeWorktree(existing.repoPath, existing.worktreePath);
    }
    // Promote any child sub-topics so they are not orphaned
    for (const child of this.store.listTasks().filter((t) => t.parentTaskId === id)) {
      const promoted: Task = {
        ...child,
        parentTaskId: null,
        subTopicKind: null,
        forkFromNodeId: null,
        updatedAt: new Date().toISOString()
      };
      this.store.upsertTask(promoted);
      this.broadcast({ event: 'task.updated', payload: promoted });
    }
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

  private sanitizeQuotaProfile(profile: QuotaProfile, detectedOverride?: AgentDetection): QuotaProfile {
    const detected =
      detectedOverride ?? (getCachedAgents() ?? detectAgents()).find((a) => a.id === profile.agentId);
    const inspected = inspectQuotaProfileAuth(profile, detected);
    const maskedEnv: Record<string, string> = {};
    for (const [k, v] of Object.entries(profile.envOverrides ?? {})) {
      maskedEnv[k] = hasSecretEnvKey(k) && v ? '••••••••' : v;
    }
    return {
      ...profile,
      envOverrides: maskedEnv,
      accountEmail: profile.accountEmail ?? inspected.accountEmail,
      planLabel: profile.planLabel ?? inspected.planLabel,
      authKind: inspected.authKind,
      authenticated: inspected.authenticated,
      hasEnvSecret: inspected.hasEnvSecret,
      isolatedSlot: inspected.isolatedSlot
    };
  }

  listQuotaProfiles(): QuotaProfile[] {
    const detectedById = new Map((getCachedAgents() ?? detectAgents()).map((a) => [a.id, a]));
    return this.store.listQuotaProfiles().map((p) => this.sanitizeQuotaProfile(p, detectedById.get(p.agentId)));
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
    const sanitized = this.sanitizeQuotaProfile(profile);
    this.broadcast({ event: 'quota.updated', payload: sanitized });
    if (input.isDefault) {
      void this.detectAgents(true)
        .then((list) => this.broadcast({ event: 'agents.updated', payload: list }))
        .catch(() => {});
    }
    return sanitized;
  }

  setDefaultQuotaProfile(id: string): QuotaProfile | null {
    const target = this.store.getQuotaProfile(id);
    if (!target) return null;
    for (const existing of this.store.listQuotaProfiles()) {
      if (existing.agentId === target.agentId && existing.id !== target.id && existing.isDefault) {
        this.updateQuotaProfile(existing.id, { isDefault: false });
      }
    }
    if (target.agentId === 'antigravity' && target.envOverrides?.PHASOR_AGY_SLOT_DIR) {
      // Antigravity CLI shares one OS keyring login with the local Antigravity desktop app;
      // slot switching never rewrites that shared credential.
    }
    const updated = this.updateQuotaProfile(target.id, { isDefault: true });
    for (const task of this.store.listTasks()) {
      if (
        task.activeAgentId === target.agentId &&
        task.status !== 'running' &&
        !task.activeProfileId?.startsWith('provider:')
      ) {
        this.updateTask(task.id, { activeProfileId: target.id });
      }
    }
    void this.detectAgents(true)
      .then((list) => this.broadcast({ event: 'agents.updated', payload: list }))
      .catch(() => {});
    return updated;
  }

  updateQuotaProfile(id: string, patch: Partial<QuotaProfile>): QuotaProfile | null {
    const existing = this.store.getQuotaProfile(id);
    if (!existing) return null;
    let nextEnv = existing.envOverrides ?? {};
    if (patch.envOverrides) {
      const mergedEnv: Record<string, string> = {};
      for (const [k, v] of Object.entries(patch.envOverrides)) {
        mergedEnv[k] = v === '••••••••' ? (existing.envOverrides?.[k] ?? '') : v;
      }
      nextEnv = mergedEnv;
    }
    const updated: QuotaProfile = {
      ...existing,
      ...patch,
      envOverrides: nextEnv,
      id: existing.id,
      updatedAt: new Date().toISOString()
    };
    this.store.upsertQuotaProfile(updated);
    const sanitized = this.sanitizeQuotaProfile(updated);
    this.broadcast({ event: 'quota.updated', payload: sanitized });
    return sanitized;
  }

  deleteQuotaProfile(id: string): boolean {
    const existing = this.store.getQuotaProfile(id);
    const ok = this.store.deleteQuotaProfile(id);
    if (ok && existing) {
      const slotDir = getIsolatedSlotDirIfOwned(this.dataDir, existing.envOverrides ?? {});
      if (slotDir && fs.existsSync(slotDir)) {
        try {
          fs.rmSync(slotDir, { recursive: true, force: true });
        } catch {
          // Ignore slot cleanup error
        }
      }
    }
    return ok;
  }

  listAgentInstallJobs(): AgentInstallJob[] {
    return [...this.installJobs.values()].map((entry) => entry.job);
  }

  async checkAgentUpdates(agentId?: AgentId, force = true): Promise<AgentDetection[]> {
    const current = await this.detectAgents(false);
    const targets = current.filter(
      (a) =>
        a.mode === 'cli' &&
        a.canInstall &&
        a.available &&
        (!agentId || a.id === agentId)
    );
    await Promise.all(
      targets.map((a) => checkAgentLatestVersion(a.id, a.version, { force }).catch(() => null))
    );
    const refreshed = await this.detectAgents(true);
    const updatable = refreshed.filter((a) => a.available && a.updateAvailable);
    if (updatable.length > 0) {
      this.log(
        'info',
        'updates',
        `Updates available for ${updatable.map((a) => `${a.id}(${a.latestVersion})`).join(', ')}`
      );
    }
    this.broadcast({ event: 'agents.updated', payload: refreshed });
    return refreshed;
  }

  async updateAllOutdatedAgents(useMirror = true): Promise<AgentInstallJob[]> {
    const current = await this.detectAgents(false);
    const targets = current.filter((a) => a.available && a.canInstall && a.updateAvailable);
    const jobs: AgentInstallJob[] = [];
    for (const agent of targets) {
      jobs.push(this.startAgentInstall(agent.id, { useMirror }));
    }
    return jobs;
  }

  startAgentInstall(agentId: AgentId, input: StartAgentInstallInput): AgentInstallJob {
    for (const entry of this.installJobs.values()) {
      if (entry.job.agentId === agentId && entry.job.status === 'running') {
        return entry.job;
      }
    }
    const meta = getAgentLifecycleMeta(agentId);
    if (!meta.canInstall) {
      throw new Error(`Agent "${agentId}" does not support installation.`);
    }

    const job: AgentInstallJob = {
      id: crypto.randomUUID(),
      agentId,
      status: 'running',
      commandDisplay: meta.installCommand ?? agentId,
      useMirror: Boolean(input.useMirror && meta.supportsMirrorInstall),
      logs: [],
      errorMessage: null,
      startedAt: new Date().toISOString(),
      endedAt: null
    };
    const controller = new AbortController();
    this.installJobs.set(job.id, { job, controller });
    this.broadcast({ event: 'agent.install.updated', payload: { ...job, logs: [...job.logs] } });
    this.log('info', 'install', `Started installation for ${agentId} (mirror=${job.useMirror})`);

    let lastBroadcastAt = 0;
    let flushTimer: ReturnType<typeof setTimeout> | null = null;
    const emitJob = (force = false) => {
      const now = Date.now();
      if (force || now - lastBroadcastAt >= 120) {
        if (flushTimer) {
          clearTimeout(flushTimer);
          flushTimer = null;
        }
        lastBroadcastAt = now;
        this.broadcast({ event: 'agent.install.updated', payload: { ...job, logs: [...job.logs] } });
        return;
      }
      if (!flushTimer) {
        flushTimer = setTimeout(() => {
          flushTimer = null;
          lastBroadcastAt = Date.now();
          this.broadcast({ event: 'agent.install.updated', payload: { ...job, logs: [...job.logs] } });
        }, 120);
        flushTimer.unref?.();
      }
    };

    void runAgentInstall({
      agentId,
      useMirror: job.useMirror,
      signal: controller.signal,
      onLog(line) {
        job.logs.push(line);
        if (job.logs.length > 250) {
          job.logs.splice(0, job.logs.length - 250);
        }
        emitJob(false);
      }
    })
      .then(async () => {
        job.status = 'completed';
        job.endedAt = new Date().toISOString();
        emitJob(true);
        this.log('info', 'install', `Installation completed for ${agentId}`);
        const list = await this.detectAgents(true);
        this.broadcast({ event: 'agents.updated', payload: list });
      })
      .catch((err) => {
        if (controller.signal.aborted || job.status === 'cancelled') {
          job.status = 'cancelled';
          job.errorMessage = 'Cancelled by user.';
        } else {
          job.status = 'failed';
          job.errorMessage = err instanceof Error ? err.message : String(err);
        }
        job.endedAt = new Date().toISOString();
        emitJob(true);
        this.log('error', 'install', `Installation failed for ${agentId}: ${job.errorMessage}`);
      });

    return { ...job, logs: [...job.logs] };
  }

  cancelAgentInstall(jobId: string): AgentInstallJob | null {
    const entry = this.installJobs.get(jobId);
    if (!entry) return null;
    if (entry.job.status === 'running') {
      entry.job.status = 'cancelled';
      entry.job.errorMessage = 'Cancelled by user.';
      entry.job.endedAt = new Date().toISOString();
      entry.controller.abort();
      this.broadcast({
        event: 'agent.install.updated',
        payload: { ...entry.job, logs: [...entry.job.logs] }
      });
    }
    return { ...entry.job, logs: [...entry.job.logs] };
  }

  listAgentLoginSessions(): AgentLoginSession[] {
    return [...this.loginSessions.values()].map((entry) => entry.session);
  }

  async openExternalUrl(url: string): Promise<boolean> {
    if (!/^https?:\/\/[^\s"'<>]+$/i.test(url)) return false;
    try {
      if (process.platform === 'win32') {
        spawn(
          'powershell.exe',
          ['-NoProfile', '-NonInteractive', '-Command', 'Start-Process $env:PHASOR_OPEN_URL'],
          {
            detached: true,
            windowsHide: true,
            stdio: 'ignore',
            env: { ...process.env, PHASOR_OPEN_URL: url }
          }
        ).unref();
      } else {
        const cmd = process.platform === 'darwin' ? 'open' : 'xdg-open';
        spawn(cmd, [url], { detached: true, stdio: 'ignore' }).unref();
      }
      return true;
    } catch {
      return false;
    }
  }

  async startAgentLogin(agentId: AgentId, input: StartAgentLoginInput): Promise<AgentLoginSession> {
    const meta = getAgentLifecycleMeta(agentId);
    if (!meta.supportsOAuthLogin) {
      throw new Error(`Agent "${agentId}" does not support browser OAuth sign-in.`);
    }
    const detected = (await this.detectAgents(false)).find((a) => a.id === agentId);
    if (!detected?.available) {
      throw new Error(`${detected?.label ?? agentId} CLI is not installed yet. Install it first.`);
    }
    if (agentId === 'antigravity') {
      if (input.createNewSlot) {
        throw new Error(
          'Antigravity CLI 与本机 Antigravity 桌面应用共用同一个系统登录凭据，无法创建隔离账号；请直接使用当前已登录的账号。'
        );
      }
      const fresh = (await (invalidateAntigravityProbeCache(), this.detectAgents(true))).find(
        (a) => a.id === 'antigravity'
      );
      if (fresh?.authStatus === 'ready') {
        throw new Error(
          'Antigravity CLI 已经是登录状态（与本机 Antigravity 桌面应用共用登录），无需重复登录。重复授权会覆盖桌面应用的登录状态并导致其反复要求登录。'
        );
      }
    }

    for (const entry of this.loginSessions.values()) {
      if (
        entry.session.agentId === agentId &&
        (entry.session.status === 'starting' ||
          entry.session.status === 'waiting_browser' ||
          entry.session.status === 'waiting_code')
      ) {
        entry.controller.cancel();
      }
    }

    const existingProfiles = this.store.listQuotaProfiles().filter((p) => p.agentId === agentId);
    let targetProfile: QuotaProfile | undefined = input.profileId
      ? this.store.getQuotaProfile(input.profileId)
      : undefined;

    let envOverrides: Record<string, string> = {};
    let resolvedProfileId = targetProfile?.id ?? null;

    if (input.createNewSlot || !targetProfile) {
      const hasAuthenticated = existingProfiles.some(
        (p) => inspectQuotaProfileAuth(p, detected).authenticated
      );
      if (input.createNewSlot || hasAuthenticated || existingProfiles.length === 0) {
        const slotId = `acct-${agentId}-${crypto.randomUUID().slice(0, 8)}`;
        resolvedProfileId = slotId;
        envOverrides = provisionIsolatedAccountSlot(this.dataDir, agentId, slotId);
      } else {
        targetProfile = existingProfiles.find((p) => p.isDefault) ?? existingProfiles[0];
        resolvedProfileId = targetProfile?.id ?? null;
        envOverrides = { ...(targetProfile?.envOverrides ?? {}) };
      }
    } else {
      envOverrides = { ...(targetProfile.envOverrides ?? {}) };
      if (Object.keys(envOverrides).length === 0) {
        const otherAuthExists = existingProfiles.some(
          (p) => p.id !== targetProfile!.id && inspectQuotaProfileAuth(p, detected).authenticated
        );
        if (otherAuthExists) {
          envOverrides = provisionIsolatedAccountSlot(this.dataDir, agentId, targetProfile.id);
        }
      }
    }

    const session: AgentLoginSession = {
      id: crypto.randomUUID(),
      agentId,
      profileId: resolvedProfileId,
      createNewSlot: Boolean(input.createNewSlot),
      setAsDefault: input.setAsDefault ?? true,
      loginMode: input.loginMode ?? 'browser_oauth',
      status: 'starting',
      authUrl: null,
      deviceCode: null,
      needsCodeInput: false,
      logs: [],
      detectedEmail: null,
      detectedPlan: null,
      errorMessage: null,
      startedAt: new Date().toISOString(),
      endedAt: null
    };

    const controller = startAgentLoginFlow({
      agentId,
      dataDir: this.dataDir,
      envOverrides,
      loginMode: session.loginMode,
      onUpdate: (patch) => {
        if (patch.status) session.status = patch.status;
        if (patch.authUrl !== undefined) session.authUrl = patch.authUrl;
        if (patch.deviceCode !== undefined) session.deviceCode = patch.deviceCode;
        if (patch.needsCodeInput !== undefined) session.needsCodeInput = patch.needsCodeInput;
        if (patch.detectedEmail !== undefined) session.detectedEmail = patch.detectedEmail;
        if (patch.detectedPlan !== undefined) session.detectedPlan = patch.detectedPlan;
        if (patch.errorMessage !== undefined) session.errorMessage = patch.errorMessage;
        if (patch.logLine) {
          session.logs.push(patch.logLine);
          if (session.logs.length > 150) {
            session.logs.splice(0, session.logs.length - 150);
          }
        }
        if (session.status === 'completed') {
          session.endedAt = new Date().toISOString();
          if (agentId === 'antigravity') invalidateAntigravityProbeCache();
          const finalEmail = session.detectedEmail;
          const finalPlan = session.detectedPlan;
          const labelName =
            input.labelHint?.trim() ||
            (finalEmail ? `${finalEmail}${finalPlan ? ` (${finalPlan})` : ''}` : `${detected.label} Account`);
          const existing = resolvedProfileId ? this.store.getQuotaProfile(resolvedProfileId) : undefined;
          const savedProfile: QuotaProfile = existing
            ? {
                ...existing,
                name: labelName,
                envOverrides,
                quotaUsedPercent: 0,
                status: 'healthy',
                accountEmail: finalEmail ?? existing.accountEmail ?? null,
                planLabel: finalPlan ?? existing.planLabel ?? null,
                updatedAt: new Date().toISOString()
              }
            : {
                id: resolvedProfileId ?? crypto.randomUUID(),
                name: labelName,
                agentId,
                envOverrides,
                quotaUsedPercent: 0,
                status: 'healthy',
                isDefault: false,
                autoFallback: true,
                fallbackAgentId: null,
                fallbackProfileId: null,
                accountEmail: finalEmail,
                planLabel: finalPlan,
                updatedAt: new Date().toISOString()
              };
          this.store.upsertQuotaProfile(savedProfile);
          session.profileId = savedProfile.id;
          if (session.setAsDefault) {
            this.setDefaultQuotaProfile(savedProfile.id);
          } else {
            this.broadcast({ event: 'quota.updated', payload: this.sanitizeQuotaProfile(savedProfile) });
            void this.detectAgents(true)
              .then((list) => this.broadcast({ event: 'agents.updated', payload: list }))
              .catch(() => {});
          }
          this.log('info', 'login', `Completed OAuth login for ${agentId} (${finalEmail ?? savedProfile.name})`);
        } else if (session.status === 'failed' || session.status === 'cancelled') {
          session.endedAt = new Date().toISOString();
        }

        this.broadcast({
          event: 'agent.login.updated',
          payload: { ...session, logs: [...session.logs] }
        });
      }
    });

    this.loginSessions.set(session.id, { session, controller });
    this.broadcast({ event: 'agent.login.updated', payload: { ...session, logs: [...session.logs] } });
    return { ...session, logs: [...session.logs] };
  }

  submitAgentLoginCode(sessionId: string, code: string): AgentLoginSession | null {
    const entry = this.loginSessions.get(sessionId);
    if (!entry) return null;
    entry.controller.submitCode(code);
    return { ...entry.session, logs: [...entry.session.logs] };
  }

  cancelAgentLogin(sessionId: string): AgentLoginSession | null {
    const entry = this.loginSessions.get(sessionId);
    if (!entry) return null;
    entry.controller.cancel();
    return { ...entry.session, logs: [...entry.session.logs] };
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

    // Mid-turn Steering / Queue / Replace when a run is already active on this task
    const existingActiveRun = this.store.listRuns(taskId).find((r) => r.status === 'running');
    let steeredFromRun = false;
    if (existingActiveRun && !internalOpts?.autoHopCount) {
      const behavior = input.activeTurnBehavior ?? 'steer';
      if (behavior === 'queue') {
        const list = this.queuedRuns.get(taskId) ?? [];
        list.push({ ...input, activeTurnBehavior: undefined });
        this.queuedRuns.set(taskId, list);
        this.appendNode({
          taskId,
          runId: existingActiveRun.id,
          parentId: this.trees.getLatestNode(taskId)?.id ?? null,
          type: 'status',
          agentId: existingActiveRun.agentId,
          title: `Queued Follow-up (#${list.length})`,
          content: input.prompt.trim().slice(0, 240),
          meta: { queued: true, queuePosition: list.length }
        });
        return existingActiveRun;
      }
      // 'steer' or 'replace': cancel the in-flight run cleanly and launch updated turn immediately
      this.cancelRun(existingActiveRun.id);
      steeredFromRun = behavior === 'steer';
    }

    let displayPrompt = input.prompt.trim();
    let adapterPrompt = steeredFromRun
      ? `[Mid-turn Steering Update]\nThe user sent a live course-correction while the previous turn was in progress. Continue from current workspace state and prioritize this new guidance:\n\n${displayPrompt}`
      : displayPrompt;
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
    // Pre-run quota-aware auto-switch when active account is already exhausted
    const accountSettings = this.store.getSettings().accounts;
    if (accountSettings?.autoSwitchOnExhausted && profileId) {
      const selectedProfile = this.store.listQuotaProfiles().find((p) => p.id === profileId);
      const isQuotaDepleted =
        selectedProfile &&
        (selectedProfile.status === 'exhausted' ||
          (typeof selectedProfile.window5hRemainingPercent === 'number' &&
            selectedProfile.window5hRemainingPercent <= 2));
      if (isQuotaDepleted) {
        const alt = this.selectAutoFallback(agentId, selectedProfile);
        if (alt && (alt.profileId !== profileId || alt.agentId !== agentId)) {
          this.appendNode({
            taskId,
            runId: 'quota-preswitch',
            parentId: baseParentId,
            type: 'handover',
            agentId: alt.agentId,
            title: `Quota Auto-Switch → ${alt.agentId}`,
            content: `Active account "${selectedProfile.name}" is depleted; automatically routed to healthy backup profile before starting.`,
            meta: { fromAgentId: agentId, fromProfileId: profileId, toAgentId: alt.agentId, toProfileId: alt.profileId }
          });
          agentId = alt.agentId;
          profileId = alt.profileId;
        }
      }
    }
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
      this.flushPendingDelta(existing.id);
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
      const daemonUrl = `http://127.0.0.1:${process.env.PHASOR_PORT || '4318'}`;
      const runEnvOverrides: Record<string, string> = {
        ...envOverrides,
        PHASOR_TASK_ID: task.id,
        PHASOR_RUN_ID: run.id,
        PHASOR_DAEMON_URL: daemonUrl
      };
      const mcpScriptPath = this.getWorkbenchMcpScriptPath();
      const workbenchMcpServers = fs.existsSync(mcpScriptPath)
        ? [
            {
              name: 'phasor-workbench',
              command: process.execPath,
              args: [mcpScriptPath],
              env: [
                { name: 'ELECTRON_RUN_AS_NODE', value: '1' },
                { name: 'PHASOR_TASK_ID', value: task.id },
                { name: 'PHASOR_RUN_ID', value: run.id },
                { name: 'PHASOR_DAEMON_URL', value: daemonUrl }
              ]
            }
          ]
        : [];

      await adapter.run({
        cwd: task.worktreePath,
        prompt: run.prompt,
        envOverrides: runEnvOverrides,
        providerConfig,
        signal: controller.signal,
        model: effectiveModel,
        executionMode: run.executionMode,
        reasoningEffort: run.reasoningEffort ?? engineCfg?.reasoningEffort ?? 'medium',
        preferredTransport:
          task.preferredTransport ??
          engineCfg?.preferredTransport ??
          (run.agentId === 'antigravity' || run.agentId === 'dsh' ? 'acp' : 'native'),
        autoAcpFallback: engineCfg?.autoAcpFallback ?? true,
        resumeSessionId,
        sessionPoolKey: `${task.id}:${run.agentId}:${run.profileId ?? 'default'}`,
        mcpServers: workbenchMcpServers,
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
            this.enqueueDeltaBroadcast(task.id, run.id, node.id, evt.delta);
          }

          if (evt.done) {
            if (node) {
              this.flushPendingDelta(node.id);
            }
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

      // Drain next queued follow-up prompt if any before moving to review
      const queuedList = this.queuedRuns.get(task.id);
      if (!sawRateLimit && queuedList && queuedList.length > 0 && !controller.signal.aborted) {
        const nextInput = queuedList.shift()!;
        if (queuedList.length === 0) {
          this.queuedRuns.delete(task.id);
        }
        setTimeout(() => {
          try {
            this.startRun(task.id, nextInput);
          } catch {
            // Ignore if task removed
          }
        }, 40).unref?.();
        return;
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
