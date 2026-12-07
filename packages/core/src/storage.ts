import fs from 'node:fs';
import path from 'node:path';
import type {
  Artifact,
  BotGroup,
  BotMemoryItem,
  BotMessage,
  BotPlaybook,
  BotProfile,
  BotWorkItem,
  PhasorSettings,
  QuotaProfile,
  Run,
  SpecialistPreset,
  Task
} from '@phasor/protocol';

interface PersistedState {
  tasks: Task[];
  runs: Run[];
  artifacts: Artifact[];
  quotaProfiles: QuotaProfile[];
  settings: PhasorSettings;
  specialists: SpecialistPreset[];
  allowedTools: Record<string, string[]>;
  botProfiles: BotProfile[];
  botGroups: BotGroup[];
  botWorkItems: BotWorkItem[];
  botMessages: BotMessage[];
  botMemories: BotMemoryItem[];
  botPlaybooks: BotPlaybook[];
}

const DEFAULT_SETTINGS: PhasorSettings = {
  engines: {},
  proxy: {
    mode: 'system',
    proxyUrl: 'http://127.0.0.1:7897',
    noProxy: '127.0.0.1,localhost'
  },
  quotaDisplay: {
    showStatusBar: true,
    percentMode: 'used',
    warnThresholdPercent: 85,
    smartRecommendation: true
  },
  accounts: {
    autoSwitchOnExhausted: true,
    waitOnAllExhausted: true
  },
  providers: [],
  notifications: {
    desktopEnabled: true,
    soundEnabled: false,
    chimePreset: 'crystal',
    notifyOnComplete: true,
    notifyOnApproval: true,
    notifyOnRateLimit: true,
    danmakuEnabled: false,
    danmakuScope: 'all',
    danmakuStyle: 'witty',
    danmakuCustomPersona: '',
    danmakuSkin: 'prism',
    danmakuMode: 'island',
    danmakuHeightPercent: 50,
    interactiveActions: true
  },
  taskPlugins: [],
  permissions: {
    defaultExecutionMode: 'accept-edits',
    requireApprovalOnDestructive: true,
    blockedCommandPatterns: [
      'rm\\s+-rf\\s+/',
      'git\\s+reset\\s+--hard',
      'git\\s+push\\s+--force',
      'format\\s+[a-z]:',
      'del\\s+/[fqs]'
    ]
  },
  git: {
    defaultUseWorktree: true,
    branchPrefix: 'phasor/',
    worktreesRoot: '',
    autoCleanupOnDone: false,
    gitAuthorName: '',
    gitAuthorEmail: ''
  },
  projects: [
    {
      id: 'proj-phasor',
      name: 'Phasor',
      repoPath: 'D:\\Phasor',
      defaultPreviewUrl: '',
      defaultAgentId: null
    }
  ],
  snippets: [
    {
      id: 'snip-review',
      trigger: 'review',
      title: '代码审查与边界检查',
      content: '请审查当前工作区的代码改动，重点排查边界条件、类型安全、异常处理和潜在回归风险，并给出修复建议。'
    },
    {
      id: 'snip-test',
      trigger: 'test',
      title: '构建与类型自检',
      content: '请运行项目的构建和类型检查命令，验证所有模块零报错；如发现问题请直接定位并修复。'
    },
    {
      id: 'snip-handover',
      trigger: 'handover',
      title: '整理阶段进展摘要',
      content: '请总结当前已完成的核心改动、剩余待办事项与关键注意事项，形成清晰的交接纪要。'
    }
  ],
  skills: {
    disabledSkillIds: [],
    extraSkillDirs: []
  },
  mcp: {
    servers: []
  },
  channels: {
    allowLanAccess: false,
    requireAccessToken: false,
    accessToken: '',
    webhooks: []
  },
  remote: {
    preferredWslDistro: null,
    sshHosts: []
  },
  board: {
    autoStartOnRunning: true,
    autoReviewOnReview: false,
    reviewAgentId: null,
    reviewPrompt: '请审查当前工作区的代码变更与架构边界，总结改动亮点、潜在风险及验收结论。',
    pinBlockedFirst: true
  },
  general: {
    surfaceTheme: 'porcelain',
    uiDensity: 'comfortable',
    laserIntensity: 'standard',
    desktopNotifications: true,
    soundEffects: false
  },
  bot: {
    enabled: false,
    name: 'Phasor Bot',
    agentId: 'antigravity',
    model: null,
    personaStyle: 'chief-of-staff',
    customInstruction: '',
    autonomyLevel: 'assist',
    patrolIntervalSec: 60,
    autoHealOnFailure: true,
    autoBriefingEnabled: true,
    im: {
      telegramEnabled: false,
      telegramBotToken: '',
      telegramAllowedChatId: '',
      feishuEnabled: false,
      feishuWebhookUrl: '',
      feishuAppId: '',
      feishuAppSecret: '',
      feishuVerificationToken: '',
      syncDesktopAndIm: true
    }
  }
};

const DEFAULT_STATE: PersistedState = {
  tasks: [],
  runs: [],
  artifacts: [],
  quotaProfiles: [],
  settings: DEFAULT_SETTINGS,
  specialists: [],
  allowedTools: {},
  botProfiles: [],
  botGroups: [],
  botWorkItems: [],
  botMessages: [],
  botMemories: [],
  botPlaybooks: []
};

export class PhasorStore {
  private readonly stateFile: string;
  private state: PersistedState;

  constructor(dataDir: string) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.stateFile = path.join(dataDir, 'state.json');
    this.state = this.load();
    this.seedDefaults();
  }

  private load(): PersistedState {
    if (!fs.existsSync(this.stateFile)) {
      return structuredClone(DEFAULT_STATE);
    }
    try {
      const raw = fs.readFileSync(this.stateFile, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      return {
        tasks: Array.isArray(parsed.tasks)
          ? parsed.tasks.map((t) => ({
              ...t,
              sessionIds: t.sessionIds ?? {},
              kind: t.kind === 'session' ? 'session' : 'task',
              activeModel: t.activeModel ?? null,
              executionMode: t.executionMode ?? 'accept-edits',
              reasoningEffort: t.reasoningEffort ?? 'medium',
              priority: t.priority ?? 'normal',
              tags: Array.isArray(t.tags) ? t.tags : [],
              checklist: Array.isArray(t.checklist) ? t.checklist : [],
              archived: Boolean(t.archived)
            }))
          : [],
        runs: Array.isArray(parsed.runs)
          ? parsed.runs.map((r) => ({
              ...r,
              sessionId: r.sessionId ?? null,
              model: r.model ?? null,
              executionMode: r.executionMode ?? 'accept-edits',
              reasoningEffort: r.reasoningEffort ?? 'medium'
            }))
          : [],
        artifacts: Array.isArray(parsed.artifacts) ? parsed.artifacts : [],
        quotaProfiles: Array.isArray(parsed.quotaProfiles)
          ? parsed.quotaProfiles.map((p) => {
              const legacyMockPercents = new Set([15, 42, 25, 12, 8, 5, 18]);
              const isLegacySeed =
                typeof p.id === 'string' &&
                p.id.startsWith('profile-') &&
                legacyMockPercents.has(p.quotaUsedPercent);
              return {
                ...p,
                quotaUsedPercent: isLegacySeed ? 0 : p.quotaUsedPercent,
                autoFallback: p.autoFallback ?? true,
                fallbackAgentId: p.fallbackAgentId ?? null,
                fallbackProfileId: p.fallbackProfileId ?? null
              };
            })
          : [],
        settings: {
          engines: parsed.settings?.engines ?? {},
          proxy: { ...DEFAULT_SETTINGS.proxy, ...(parsed.settings?.proxy ?? {}) },
          quotaDisplay: { ...DEFAULT_SETTINGS.quotaDisplay, ...(parsed.settings?.quotaDisplay ?? {}) },
          accounts: { ...DEFAULT_SETTINGS.accounts, ...(parsed.settings?.accounts ?? {}) },
          providers: Array.isArray(parsed.settings?.providers) ? parsed.settings.providers : [],
          notifications: { ...DEFAULT_SETTINGS.notifications, ...(parsed.settings?.notifications ?? {}) },
          taskPlugins: Array.isArray(parsed.settings?.taskPlugins) ? parsed.settings.taskPlugins : [],
          permissions: { ...DEFAULT_SETTINGS.permissions, ...(parsed.settings?.permissions ?? {}) },
          git: { ...DEFAULT_SETTINGS.git, ...(parsed.settings?.git ?? {}) },
          projects: Array.isArray(parsed.settings?.projects)
            ? parsed.settings.projects
            : DEFAULT_SETTINGS.projects,
          snippets: Array.isArray(parsed.settings?.snippets)
            ? parsed.settings.snippets
            : DEFAULT_SETTINGS.snippets,
          skills: { ...DEFAULT_SETTINGS.skills, ...(parsed.settings?.skills ?? {}) },
          mcp: { ...DEFAULT_SETTINGS.mcp, ...(parsed.settings?.mcp ?? {}) },
          channels: { ...DEFAULT_SETTINGS.channels, ...(parsed.settings?.channels ?? {}) },
          remote: { ...DEFAULT_SETTINGS.remote, ...(parsed.settings?.remote ?? {}) },
          board: { ...DEFAULT_SETTINGS.board, ...(parsed.settings?.board ?? {}) },
          general: { ...DEFAULT_SETTINGS.general, ...(parsed.settings?.general ?? {}) },
          bot: {
            ...DEFAULT_SETTINGS.bot,
            ...(parsed.settings?.bot ?? {}),
            im: {
              ...DEFAULT_SETTINGS.bot.im,
              ...(parsed.settings?.bot?.im ?? {})
            }
          }
        },
        specialists: Array.isArray(parsed.specialists) ? parsed.specialists : [],
        allowedTools: parsed.allowedTools && typeof parsed.allowedTools === 'object' ? parsed.allowedTools : {},
        botProfiles: Array.isArray(parsed.botProfiles)
          ? parsed.botProfiles.map((b) => ({
              ...b,
              enabled: b.enabled ?? true,
              skillScope: b.skillScope === 'exclusive' ? 'exclusive' : 'inherit',
              boundProjectPath: b.boundProjectPath ?? null,
              connectors: Array.isArray(b.connectors) ? b.connectors : [],
              notifications: {
                muted: b.notifications?.muted ?? false,
                onApproval: b.notifications?.onApproval ?? true,
                onComplete: b.notifications?.onComplete ?? true,
                onFailure: b.notifications?.onFailure ?? true
              }
            }))
          : [],
        botGroups: Array.isArray(parsed.botGroups) ? parsed.botGroups : [],
        botWorkItems: Array.isArray(parsed.botWorkItems) ? parsed.botWorkItems : [],
        botMessages: Array.isArray(parsed.botMessages)
          ? parsed.botMessages.slice(-400).map((m) => ({
              ...m,
              channelKind: m.channelKind === 'group' ? 'group' : 'direct',
              channelId: m.channelId || 'default-bot',
              senderKind: m.senderKind ?? (m.role === 'user' ? 'user' : m.role === 'assistant' ? 'bot' : 'system'),
              senderBotId: m.senderBotId ?? (m.role === 'assistant' ? 'default-bot' : null),
              senderName: m.senderName ?? null,
              mentionedBotIds: Array.isArray(m.mentionedBotIds) ? m.mentionedBotIds : [],
              hopDepth: typeof m.hopDepth === 'number' ? m.hopDepth : 0
            }))
          : [],
        botMemories: Array.isArray(parsed.botMemories) ? parsed.botMemories : [],
        botPlaybooks: Array.isArray(parsed.botPlaybooks) ? parsed.botPlaybooks : []
      };
    } catch {
      return structuredClone(DEFAULT_STATE);
    }
  }

  private save(): void {
    const tmpFile = `${this.stateFile}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(this.state, null, 2), 'utf8');
    fs.renameSync(tmpFile, this.stateFile);
  }

  private seedDefaults(): void {
    const now = new Date().toISOString();
    const defaults: QuotaProfile[] = [
      {
        id: 'profile-antigravity-main',
        name: 'Antigravity Local Auth',
        agentId: 'antigravity',
        envOverrides: {},
        quotaUsedPercent: 0,
        status: 'healthy',
        isDefault: true,
        autoFallback: true,
        fallbackAgentId: null,
        fallbackProfileId: null,
        updatedAt: now
      },
      {
        id: 'profile-claude-main',
        name: 'Claude Local Auth',
        agentId: 'claude',
        envOverrides: {},
        quotaUsedPercent: 0,
        status: 'healthy',
        isDefault: true,
        autoFallback: true,
        fallbackAgentId: null,
        fallbackProfileId: null,
        updatedAt: now
      },
      {
        id: 'profile-codex-main',
        name: 'Codex Local Auth',
        agentId: 'codex',
        envOverrides: {},
        quotaUsedPercent: 0,
        status: 'healthy',
        isDefault: true,
        autoFallback: true,
        fallbackAgentId: null,
        fallbackProfileId: null,
        updatedAt: now
      },
      {
        id: 'profile-pi-main',
        name: 'Pi Local Auth',
        agentId: 'pi',
        envOverrides: {},
        quotaUsedPercent: 0,
        status: 'healthy',
        isDefault: true,
        autoFallback: true,
        fallbackAgentId: null,
        fallbackProfileId: null,
        updatedAt: now
      },
      {
        id: 'profile-dsh-main',
        name: 'DSH Local Auth',
        agentId: 'dsh',
        envOverrides: {},
        quotaUsedPercent: 0,
        status: 'healthy',
        isDefault: true,
        autoFallback: true,
        fallbackAgentId: null,
        fallbackProfileId: null,
        updatedAt: now
      },
      {
        id: 'profile-gemini-main',
        name: 'Gemini ACP Local Auth',
        agentId: 'gemini',
        envOverrides: {},
        quotaUsedPercent: 0,
        status: 'healthy',
        isDefault: true,
        autoFallback: true,
        fallbackAgentId: null,
        fallbackProfileId: null,
        updatedAt: now
      },
      {
        id: 'profile-opencode-main',
        name: 'OpenCode ACP Local Auth',
        agentId: 'opencode',
        envOverrides: {},
        quotaUsedPercent: 0,
        status: 'healthy',
        isDefault: true,
        autoFallback: true,
        fallbackAgentId: null,
        fallbackProfileId: null,
        updatedAt: now
      },
      {
        id: 'profile-sim-default',
        name: 'Simulator Primary',
        agentId: 'simulator',
        envOverrides: {},
        quotaUsedPercent: 0,
        status: 'healthy',
        isDefault: true,
        autoFallback: true,
        fallbackAgentId: null,
        fallbackProfileId: null,
        updatedAt: now
      }
    ];

    let changed = false;
    for (const def of defaults) {
      if (!this.state.quotaProfiles.some((p) => p.agentId === def.agentId)) {
        this.state.quotaProfiles.push(def);
        changed = true;
      }
    }

    if (this.state.botPlaybooks.length === 0) {
      this.state.botPlaybooks = [
        {
          id: 'pb-feature-review',
          name: '并行编码实现 + 独立代码审查',
          description: '在隔离 Worktree 中先完成功能实现，并同步安排独立审查任务检查架构边界与回归风险。',
          repoPath: '',
          useWorktree: true,
          parallel: true,
          steps: [
            {
              id: 'step-impl',
              title: '功能实现与自测',
              prompt: '针对当前需求完成核心代码实现，补全必要的类型定义与单元测试，并确保构建通过。',
              preferredAgentId: null
            },
            {
              id: 'step-review',
              title: '独立代码审查',
              prompt: '审查当前仓库的变更与架构边界，重点检查类型安全、异常处理、边界条件及潜在回归风险。',
              preferredAgentId: null
            }
          ],
          updatedAt: now
        },
        {
          id: 'pb-build-heal',
          name: '全量构建与类型自检修复',
          description: '执行全量 build 与 typecheck，自动定位并修复所有编译与类型错误。',
          repoPath: '',
          useWorktree: true,
          parallel: false,
          steps: [
            {
              id: 'step-check',
              title: '构建与类型检查修复',
              prompt: '运行项目的全量构建与 TypeScript 类型检查，定位并修复所有报错，直到零错误通过。',
              preferredAgentId: null
            }
          ],
          updatedAt: now
        },
        {
          id: 'pb-multi-module',
          name: '前后端双分支并行拆解推进',
          description: '同时开启后端协议/控制面与前端 UI 交互两个隔离分支，并行推进交付。',
          repoPath: '',
          useWorktree: true,
          parallel: true,
          steps: [
            {
              id: 'step-backend',
              title: '后端协议与接口实现',
              prompt: '完成后端协议契约、持久化逻辑与 REST/WebSocket 接口实现，并验证类型与构建通过。',
              preferredAgentId: null
            },
            {
              id: 'step-frontend',
              title: '前端状态与界面实现',
              prompt: '完成前端 Store 状态同步、交互组件与中英双语适配，保持瓷白光学主题一致性。',
              preferredAgentId: null
            }
          ],
          updatedAt: now
        }
      ];
      changed = true;
    }

    if (changed) {
      this.save();
    }
  }

  listTasks(): Task[] {
    return [...this.state.tasks].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  getTask(id: string): Task | undefined {
    return this.state.tasks.find((t) => t.id === id);
  }

  upsertTask(task: Task): Task {
    const idx = this.state.tasks.findIndex((t) => t.id === task.id);
    if (idx >= 0) {
      this.state.tasks[idx] = task;
    } else {
      this.state.tasks.unshift(task);
    }
    this.save();
    return task;
  }

  deleteTask(id: string): boolean {
    const before = this.state.tasks.length;
    this.state.tasks = this.state.tasks.filter((t) => t.id !== id);
    this.state.runs = this.state.runs.filter((r) => r.taskId !== id);
    this.state.artifacts = this.state.artifacts.filter((a) => a.taskId !== id);
    const changed = this.state.tasks.length !== before;
    if (changed) this.save();
    return changed;
  }

  listRuns(taskId?: string): Run[] {
    const filtered = taskId
      ? this.state.runs.filter((r) => r.taskId === taskId)
      : this.state.runs;
    return [...filtered].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  }

  getRun(id: string): Run | undefined {
    return this.state.runs.find((r) => r.id === id);
  }

  upsertRun(run: Run): Run {
    const idx = this.state.runs.findIndex((r) => r.id === run.id);
    if (idx >= 0) {
      this.state.runs[idx] = run;
    } else {
      this.state.runs.push(run);
    }
    this.save();
    return run;
  }

  listArtifacts(taskId: string): Artifact[] {
    return this.state.artifacts
      .filter((a) => a.taskId === taskId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  addArtifact(artifact: Artifact): Artifact {
    this.state.artifacts.push(artifact);
    this.save();
    return artifact;
  }

  listQuotaProfiles(): QuotaProfile[] {
    return [...this.state.quotaProfiles];
  }

  getQuotaProfile(id: string): QuotaProfile | undefined {
    return this.state.quotaProfiles.find((p) => p.id === id);
  }

  upsertQuotaProfile(profile: QuotaProfile): QuotaProfile {
    const idx = this.state.quotaProfiles.findIndex((p) => p.id === profile.id);
    if (idx >= 0) {
      this.state.quotaProfiles[idx] = profile;
    } else {
      this.state.quotaProfiles.push(profile);
    }
    this.save();
    return profile;
  }

  deleteQuotaProfile(id: string): boolean {
    const before = this.state.quotaProfiles.length;
    this.state.quotaProfiles = this.state.quotaProfiles.filter((p) => p.id !== id);
    const changed = this.state.quotaProfiles.length !== before;
    if (changed) this.save();
    return changed;
  }

  getSettings(): PhasorSettings {
    return this.state.settings;
  }

  saveSettings(next: PhasorSettings): PhasorSettings {
    this.state.settings = next;
    this.save();
    return next;
  }

  listSpecialists(defaults: SpecialistPreset[]): SpecialistPreset[] {
    if (this.state.specialists.length === 0) {
      this.state.specialists = defaults;
      this.save();
    }
    return [...this.state.specialists];
  }

  upsertSpecialist(preset: SpecialistPreset): SpecialistPreset {
    const idx = this.state.specialists.findIndex((s) => s.id === preset.id);
    if (idx >= 0) {
      this.state.specialists[idx] = preset;
    } else {
      this.state.specialists.push(preset);
    }
    this.save();
    return preset;
  }

  deleteSpecialist(id: string): boolean {
    const before = this.state.specialists.length;
    this.state.specialists = this.state.specialists.filter((s) => s.id !== id);
    const changed = this.state.specialists.length !== before;
    if (changed) this.save();
    return changed;
  }

  getAllowedToolsMap(): Record<string, string[]> {
    return { ...this.state.allowedTools };
  }

  addAllowedTool(scopeKey: string, toolName: string): void {
    const existing = this.state.allowedTools[scopeKey] ?? [];
    if (!existing.includes(toolName)) {
      this.state.allowedTools[scopeKey] = [...existing, toolName];
      this.save();
    }
  }

  removeAllowedTool(scopeKey: string, toolName?: string): boolean {
    if (!this.state.allowedTools[scopeKey]) return false;
    if (!toolName) {
      delete this.state.allowedTools[scopeKey];
      this.save();
      return true;
    }
    const next = this.state.allowedTools[scopeKey].filter((t) => t !== toolName);
    if (next.length === this.state.allowedTools[scopeKey].length) return false;
    if (next.length === 0) {
      delete this.state.allowedTools[scopeKey];
    } else {
      this.state.allowedTools[scopeKey] = next;
    }
    this.save();
    return true;
  }

  listBotProfiles(): BotProfile[] {
    return [...this.state.botProfiles];
  }

  getBotProfile(id: string): BotProfile | undefined {
    return this.state.botProfiles.find((b) => b.id === id);
  }

  upsertBotProfile(profile: BotProfile): BotProfile {
    const idx = this.state.botProfiles.findIndex((b) => b.id === profile.id);
    if (idx >= 0) {
      this.state.botProfiles[idx] = profile;
    } else {
      this.state.botProfiles.push(profile);
    }
    this.save();
    return profile;
  }

  deleteBotProfile(id: string): boolean {
    const before = this.state.botProfiles.length;
    this.state.botProfiles = this.state.botProfiles.filter((b) => b.id !== id);
    const changed = this.state.botProfiles.length !== before;
    if (changed) {
      this.state.botMessages = this.state.botMessages.filter(
        (m) => !(m.channelKind === 'direct' && m.channelId === id)
      );
      this.state.botWorkItems = this.state.botWorkItems.filter(
        (w) => !(w.scopeKind === 'bot' && w.scopeId === id)
      );
      this.state.botGroups = this.state.botGroups
        .map((g) => {
          const members = g.memberBotIds.filter((mid) => mid !== id);
          return {
            ...g,
            memberBotIds: members,
            defaultReplyBotId: g.defaultReplyBotId === id ? (members[0] ?? null) : g.defaultReplyBotId
          };
        })
        .filter((g) => g.memberBotIds.length > 0);
      this.save();
    }
    return changed;
  }

  listBotGroups(): BotGroup[] {
    return [...this.state.botGroups];
  }

  getBotGroup(id: string): BotGroup | undefined {
    return this.state.botGroups.find((g) => g.id === id);
  }

  upsertBotGroup(group: BotGroup): BotGroup {
    const idx = this.state.botGroups.findIndex((g) => g.id === group.id);
    if (idx >= 0) {
      this.state.botGroups[idx] = group;
    } else {
      this.state.botGroups.unshift(group);
    }
    this.save();
    return group;
  }

  deleteBotGroup(id: string): boolean {
    const before = this.state.botGroups.length;
    this.state.botGroups = this.state.botGroups.filter((g) => g.id !== id);
    const changed = this.state.botGroups.length !== before;
    if (changed) {
      this.state.botMessages = this.state.botMessages.filter(
        (m) => !(m.channelKind === 'group' && m.channelId === id)
      );
      this.state.botWorkItems = this.state.botWorkItems.filter(
        (w) => !(w.scopeKind === 'group' && w.scopeId === id)
      );
      this.save();
    }
    return changed;
  }

  listBotWorkItems(scopeKind?: 'bot' | 'group', scopeId?: string): BotWorkItem[] {
    if (!scopeKind || !scopeId) return [...this.state.botWorkItems];
    return this.state.botWorkItems.filter((w) => w.scopeKind === scopeKind && w.scopeId === scopeId);
  }

  upsertBotWorkItem(item: BotWorkItem): BotWorkItem {
    const idx = this.state.botWorkItems.findIndex((w) => w.id === item.id);
    if (idx >= 0) {
      this.state.botWorkItems[idx] = item;
    } else {
      this.state.botWorkItems.unshift(item);
      if (this.state.botWorkItems.length > 200) {
        this.state.botWorkItems = this.state.botWorkItems.slice(0, 200);
      }
    }
    this.save();
    return item;
  }

  listBotMessages(channelKind?: 'direct' | 'group', channelId?: string): BotMessage[] {
    if (!channelKind || !channelId) return [...this.state.botMessages];
    return this.state.botMessages.filter(
      (m) => m.channelKind === channelKind && m.channelId === channelId
    );
  }

  getBotMessage(id: string): BotMessage | undefined {
    return this.state.botMessages.find((m) => m.id === id);
  }

  upsertBotMessage(msg: BotMessage): BotMessage {
    const idx = this.state.botMessages.findIndex((m) => m.id === msg.id);
    if (idx >= 0) {
      this.state.botMessages[idx] = msg;
    } else {
      this.state.botMessages.push(msg);
      if (this.state.botMessages.length > 500) {
        this.state.botMessages = this.state.botMessages.slice(-500);
      }
    }
    this.save();
    return msg;
  }

  clearBotMessages(channelKind?: 'direct' | 'group', channelId?: string): void {
    if (channelKind && channelId) {
      this.state.botMessages = this.state.botMessages.filter(
        (m) => !(m.channelKind === channelKind && m.channelId === channelId)
      );
    } else {
      this.state.botMessages = [];
    }
    this.save();
  }

  listBotMemories(): BotMemoryItem[] {
    return [...this.state.botMemories];
  }

  upsertBotMemory(mem: BotMemoryItem): BotMemoryItem {
    const idx = this.state.botMemories.findIndex((m) => m.id === mem.id);
    if (idx >= 0) {
      this.state.botMemories[idx] = mem;
    } else {
      this.state.botMemories.unshift(mem);
    }
    this.save();
    return mem;
  }

  deleteBotMemory(id: string): boolean {
    const before = this.state.botMemories.length;
    this.state.botMemories = this.state.botMemories.filter((m) => m.id !== id);
    const changed = this.state.botMemories.length !== before;
    if (changed) this.save();
    return changed;
  }

  listBotPlaybooks(): BotPlaybook[] {
    return [...this.state.botPlaybooks];
  }

  getBotPlaybook(id: string): BotPlaybook | undefined {
    return this.state.botPlaybooks.find((p) => p.id === id);
  }

  upsertBotPlaybook(pb: BotPlaybook): BotPlaybook {
    const idx = this.state.botPlaybooks.findIndex((p) => p.id === pb.id);
    if (idx >= 0) {
      this.state.botPlaybooks[idx] = pb;
    } else {
      this.state.botPlaybooks.unshift(pb);
    }
    this.save();
    return pb;
  }

  deleteBotPlaybook(id: string): boolean {
    const before = this.state.botPlaybooks.length;
    this.state.botPlaybooks = this.state.botPlaybooks.filter((p) => p.id !== id);
    const changed = this.state.botPlaybooks.length !== before;
    if (changed) this.save();
    return changed;
  }
}
