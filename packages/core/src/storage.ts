import fs from 'node:fs';
import path from 'node:path';
import {
  type Artifact,
  type BotGroup,
  type BotInboxItem,
  type BotJob,
  type BotMemoryItem,
  type BotMessage,
  type BotPlaybook,
  type BotProfile,
  type BotTrigger,
  type BotWorkItem,
  createDefaultSettings,
  DEFAULT_SETTINGS,
  type PersistedDelegationBatch,
  type PhasorSettings,
  type QuotaProfile,
  type Run,
  type SpecialistPreset,
  type Task
} from '@phasor/protocol';
import { expireStaleBotInboxItems } from './bot-inbox.js';
import { findIdempotentBotJob, migrateWorkItemToBotJob } from './bot-jobs.js';
import { LocalSecretVault } from './secrets.js';

export const CURRENT_SCHEMA_VERSION = 2;

interface PersistedState {
  schemaVersion: number;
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
  botJobs: BotJob[];
  botInboxItems: BotInboxItem[];
  botTriggers: BotTrigger[];
  botMessages: BotMessage[];
  botMemories: BotMemoryItem[];
  botPlaybooks: BotPlaybook[];
  delegationBatches: PersistedDelegationBatch[];
}

function createDefaultState(): PersistedState {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    tasks: [],
    runs: [],
    artifacts: [],
    quotaProfiles: [],
    settings: createDefaultSettings(),
    specialists: [],
    allowedTools: {},
    botProfiles: [],
    botGroups: [],
    botWorkItems: [],
    botJobs: [],
    botInboxItems: [],
    botTriggers: [],
    botMessages: [],
    botMemories: [],
    botPlaybooks: [],
    delegationBatches: []
  };
}

const MAX_CIPHER_CACHE_ENTRIES = 256;
const vaultCipherCache = new WeakMap<LocalSecretVault, Map<string, string>>();
const activeStoresByFile = new Map<string, PhasorStore>();
let exitFlushHookRegistered = false;

function registerStoreExitFlushHook(): void {
  if (exitFlushHookRegistered) return;
  exitFlushHookRegistered = true;
  process.once('exit', () => {
    for (const store of activeStoresByFile.values()) {
      try {
        store.flushSync();
      } catch {
        // Ignore best-effort exit flush failure
      }
    }
  });
}

function encryptCached(vault: LocalSecretVault, plaintext: string): string {
  if (!plaintext) return '';
  if (vault.isEncrypted(plaintext)) return plaintext;
  let cache = vaultCipherCache.get(vault);
  if (!cache) {
    cache = new Map<string, string>();
    vaultCipherCache.set(vault, cache);
  }
  const existing = cache.get(plaintext);
  if (existing !== undefined) {
    return existing;
  }
  const cipher = vault.encrypt(plaintext);
  if (cache.size >= MAX_CIPHER_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(plaintext, cipher);
  return cipher;
}

function encryptRecordCached(
  vault: LocalSecretVault,
  record: Record<string, string>
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(record)) {
    out[k] = encryptCached(vault, v);
  }
  return out;
}

function encryptSecretsForDisk(state: PersistedState, vault: LocalSecretVault): PersistedState {
  const srcSettings = state.settings;
  let encryptedEngines = srcSettings.engines;
  if (srcSettings.engines) {
    const nextEngines: typeof srcSettings.engines = {};
    for (const key of Object.keys(srcSettings.engines)) {
      const eng = srcSettings.engines[key];
      if (!eng) continue;
      nextEngines[key] = {
        ...eng,
        apiKey: encryptCached(vault, eng.apiKey ?? ''),
        providers: (eng.providers ?? []).map((p) => ({
          ...p,
          apiKey: encryptCached(vault, p.apiKey ?? '')
        }))
      };
    }
    encryptedEngines = nextEngines;
  }

  return {
    ...state,
    quotaProfiles: state.quotaProfiles.map((p) => ({
      ...p,
      envOverrides: encryptRecordCached(vault, p.envOverrides ?? {})
    })),
    settings: {
      ...srcSettings,
      engines: encryptedEngines,
      providers: srcSettings.providers.map((prov) => ({
        ...prov,
        apiKey: encryptCached(vault, prov.apiKey ?? '')
      })),
      channels: {
        ...srcSettings.channels,
        accessToken: encryptCached(vault, srcSettings.channels.accessToken ?? ''),
        webhooks: srcSettings.channels.webhooks.map((w) => ({
          ...w,
          secret: w.secret ? encryptCached(vault, w.secret) : w.secret
        }))
      },
      bot: {
        ...srcSettings.bot,
        im: {
          ...srcSettings.bot.im,
          telegramBotToken: encryptCached(vault, srcSettings.bot.im.telegramBotToken ?? ''),
          feishuAppSecret: encryptCached(vault, srcSettings.bot.im.feishuAppSecret ?? ''),
          feishuVerificationToken: encryptCached(
            vault,
            srcSettings.bot.im.feishuVerificationToken ?? ''
          )
        }
      },
      webSearch: srcSettings.webSearch
        ? {
            ...srcSettings.webSearch,
            tavilyApiKey: encryptCached(vault, srcSettings.webSearch.tavilyApiKey ?? ''),
            bochaApiKey: encryptCached(vault, srcSettings.webSearch.bochaApiKey ?? ''),
            braveApiKey: encryptCached(vault, srcSettings.webSearch.braveApiKey ?? ''),
            keenableApiKey: encryptCached(vault, srcSettings.webSearch.keenableApiKey ?? '')
          }
        : srcSettings.webSearch,
      remote: srcSettings.remote?.relay
        ? {
            ...srcSettings.remote,
            relay: {
              ...srcSettings.remote.relay,
              sharedSecret: encryptCached(vault, srcSettings.remote.relay.sharedSecret ?? '')
            }
          }
        : srcSettings.remote,
      voice: srcSettings.voice
        ? {
            ...srcSettings.voice,
            customSttApiKey: encryptCached(vault, srcSettings.voice.customSttApiKey ?? '')
          }
        : srcSettings.voice,
      taskPlugins: Array.isArray(srcSettings.taskPlugins)
        ? srcSettings.taskPlugins.map((pl) => ({
            ...pl,
            config: encryptRecordCached(vault, pl.config ?? {})
          }))
        : srcSettings.taskPlugins,
      pluginStates:
        srcSettings.pluginStates && typeof srcSettings.pluginStates === 'object'
          ? Object.fromEntries(
              Object.entries(srcSettings.pluginStates).map(([pid, st]) => [
                pid,
                {
                  ...st,
                  config: encryptRecordCached(vault, st.config ?? {})
                }
              ])
            )
          : srcSettings.pluginStates,
      customAcpAgents: Array.isArray(srcSettings.customAcpAgents)
        ? srcSettings.customAcpAgents.map((agent) => ({
            ...agent,
            env: encryptRecordCached(vault, agent.env ?? {})
          }))
        : srcSettings.customAcpAgents
    },
    botProfiles: Array.isArray(state.botProfiles)
      ? state.botProfiles.map((bp) =>
          bp.im
            ? {
                ...bp,
                im: {
                  ...bp.im,
                  telegramBotToken: encryptCached(vault, bp.im.telegramBotToken ?? ''),
                  feishuAppSecret: encryptCached(vault, bp.im.feishuAppSecret ?? ''),
                  feishuVerificationToken: encryptCached(vault, bp.im.feishuVerificationToken ?? '')
                }
              }
            : bp
        )
      : state.botProfiles
  };
}

function decryptSecretsFromDisk(state: PersistedState, vault: LocalSecretVault): PersistedState {
  state.quotaProfiles = state.quotaProfiles.map((p) => ({
    ...p,
    envOverrides: vault.decryptRecord(p.envOverrides ?? {})
  }));
  state.settings.providers = state.settings.providers.map((prov) => ({
    ...prov,
    apiKey: vault.decrypt(prov.apiKey ?? '')
  }));
  state.settings.channels = {
    ...state.settings.channels,
    accessToken: vault.decrypt(state.settings.channels.accessToken ?? ''),
    webhooks: state.settings.channels.webhooks.map((w) => ({
      ...w,
      secret: w.secret ? vault.decrypt(w.secret) : w.secret
    }))
  };
  state.settings.bot = {
    ...state.settings.bot,
    im: {
      ...state.settings.bot.im,
      telegramBotToken: vault.decrypt(state.settings.bot.im.telegramBotToken ?? ''),
      feishuAppSecret: vault.decrypt(state.settings.bot.im.feishuAppSecret ?? ''),
      feishuVerificationToken: vault.decrypt(state.settings.bot.im.feishuVerificationToken ?? '')
    }
  };
  if (state.settings.webSearch) {
    state.settings.webSearch = {
      ...state.settings.webSearch,
      tavilyApiKey: vault.decrypt(state.settings.webSearch.tavilyApiKey ?? ''),
      bochaApiKey: vault.decrypt(state.settings.webSearch.bochaApiKey ?? ''),
      braveApiKey: vault.decrypt(state.settings.webSearch.braveApiKey ?? ''),
      keenableApiKey: vault.decrypt(state.settings.webSearch.keenableApiKey ?? '')
    };
  }
  if (state.settings.engines) {
    for (const key of Object.keys(state.settings.engines)) {
      const eng = state.settings.engines[key];
      if (!eng) continue;
      state.settings.engines[key] = {
        ...eng,
        apiKey: vault.decrypt(eng.apiKey ?? ''),
        providers: (eng.providers ?? []).map((p) => ({
          ...p,
          apiKey: vault.decrypt(p.apiKey ?? '')
        }))
      };
    }
  }
  if (state.settings.remote?.relay) {
    state.settings.remote = {
      ...state.settings.remote,
      relay: {
        ...state.settings.remote.relay,
        sharedSecret: vault.decrypt(state.settings.remote.relay.sharedSecret ?? '')
      }
    };
  }
  if (state.settings.voice) {
    state.settings.voice = {
      ...state.settings.voice,
      customSttApiKey: vault.decrypt(state.settings.voice.customSttApiKey ?? '')
    };
  }
  if (Array.isArray(state.settings.taskPlugins)) {
    state.settings.taskPlugins = state.settings.taskPlugins.map((pl) => ({
      ...pl,
      config: vault.decryptRecord(pl.config ?? {})
    }));
  }
  if (state.settings.pluginStates && typeof state.settings.pluginStates === 'object') {
    for (const [pid, st] of Object.entries(state.settings.pluginStates)) {
      if (!st) continue;
      state.settings.pluginStates[pid] = {
        ...st,
        config: vault.decryptRecord(st.config ?? {})
      };
    }
  }
  if (Array.isArray(state.settings.customAcpAgents)) {
    state.settings.customAcpAgents = state.settings.customAcpAgents.map((agent) => ({
      ...agent,
      env: vault.decryptRecord(agent.env ?? {})
    }));
  }
  if (Array.isArray(state.botProfiles)) {
    state.botProfiles = state.botProfiles.map((bp) =>
      bp.im
        ? {
            ...bp,
            im: {
              ...bp.im,
              telegramBotToken: vault.decrypt(bp.im.telegramBotToken ?? ''),
              feishuAppSecret: vault.decrypt(bp.im.feishuAppSecret ?? ''),
              feishuVerificationToken: vault.decrypt(bp.im.feishuVerificationToken ?? '')
            }
          }
        : bp
    );
  }
  return state;
}

function migratePersistedState(parsed: Partial<PersistedState>): {
  state: PersistedState;
  migrated: boolean;
} {
  const incomingVersion = typeof parsed.schemaVersion === 'number' ? parsed.schemaVersion : 1;
  let migrated = incomingVersion < CURRENT_SCHEMA_VERSION;
  const rawPermVer = (
    parsed.settings?.permissions as { defaultExecutionModeVersion?: number } | undefined
  )?.defaultExecutionModeVersion;
  const shouldMigrateExecutionMode = rawPermVer !== 2;

  const state: PersistedState = {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    tasks: Array.isArray(parsed.tasks)
      ? parsed.tasks.map((t) => ({
          ...t,
          sessionIds: t.sessionIds ?? {},
          kind: t.kind === 'session' ? 'session' : 'task',
          parentTaskId: t.parentTaskId ?? null,
          subTopicKind: t.subTopicKind ?? null,
          forkFromNodeId: t.forkFromNodeId ?? null,
          worktreeMode: t.worktreeMode === 'shared_parent' ? 'shared_parent' : 'isolated',
          activeModel: t.activeModel ?? null,
          executionMode:
            shouldMigrateExecutionMode && (!t.executionMode || t.executionMode === 'accept-edits')
              ? 'full-auto'
              : (t.executionMode ?? 'full-auto'),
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
          executionMode: r.executionMode ?? 'full-auto',
          reasoningEffort: r.reasoningEffort ?? 'medium'
        }))
      : [],
    artifacts: Array.isArray(parsed.artifacts) ? parsed.artifacts : [],
    quotaProfiles: Array.isArray(parsed.quotaProfiles)
      ? parsed.quotaProfiles.map((p) => {
          const legacyMockPercents = new Set([15, 42, 25, 12, 8, 5, 18]);
          const isLegacySeed =
            incomingVersion < 2 &&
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
      engines: (() => {
        const rawEngines = parsed.settings?.engines ?? {};
        if (!shouldMigrateExecutionMode) return rawEngines;
        const migrated: typeof rawEngines = {};
        for (const [key, cfg] of Object.entries(rawEngines)) {
          if (!cfg) continue;
          migrated[key] =
            !cfg.defaultExecutionMode || cfg.defaultExecutionMode === 'accept-edits'
              ? { ...cfg, defaultExecutionMode: 'full-auto' }
              : cfg;
        }
        return migrated;
      })(),
      customAcpAgents: Array.isArray(parsed.settings?.customAcpAgents)
        ? parsed.settings.customAcpAgents
        : [],
      proxy: { ...DEFAULT_SETTINGS.proxy, ...(parsed.settings?.proxy ?? {}) },
      quotaDisplay: { ...DEFAULT_SETTINGS.quotaDisplay, ...(parsed.settings?.quotaDisplay ?? {}) },
      accounts: (() => {
        const merged = { ...DEFAULT_SETTINGS.accounts, ...(parsed.settings?.accounts ?? {}) };
        const rawVer = (
          parsed.settings?.accounts as { autoSwitchPolicyVersion?: number } | undefined
        )?.autoSwitchPolicyVersion;
        if (rawVer !== 2) {
          return { ...merged, autoSwitchOnExhausted: false, autoSwitchPolicyVersion: 2 };
        }
        return merged;
      })(),
      providers: Array.isArray(parsed.settings?.providers) ? parsed.settings.providers : [],
      notifications: {
        ...DEFAULT_SETTINGS.notifications,
        ...(parsed.settings?.notifications ?? {})
      },
      taskPlugins: Array.isArray(parsed.settings?.taskPlugins) ? parsed.settings.taskPlugins : [],
      pluginStates:
        parsed.settings?.pluginStates && typeof parsed.settings.pluginStates === 'object'
          ? parsed.settings.pluginStates
          : {},
      pluginRegistries: Array.isArray(parsed.settings?.pluginRegistries)
        ? parsed.settings.pluginRegistries
        : [],
      permissions: (() => {
        const merged = { ...DEFAULT_SETTINGS.permissions, ...(parsed.settings?.permissions ?? {}) };
        if (shouldMigrateExecutionMode) {
          return {
            ...merged,
            defaultExecutionMode:
              !merged.defaultExecutionMode || merged.defaultExecutionMode === 'accept-edits'
                ? 'full-auto'
                : merged.defaultExecutionMode,
            defaultExecutionModeVersion: 2
          };
        }
        return merged;
      })(),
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
      remote: {
        ...DEFAULT_SETTINGS.remote,
        ...(parsed.settings?.remote ?? {}),
        relay: {
          ...DEFAULT_SETTINGS.remote.relay,
          ...(parsed.settings?.remote?.relay ?? {})
        }
      },
      board: { ...DEFAULT_SETTINGS.board, ...(parsed.settings?.board ?? {}) },
      canvasPipelines: Array.isArray(parsed.settings?.canvasPipelines)
        ? parsed.settings.canvasPipelines
        : [],
      orchestration: {
        ...DEFAULT_SETTINGS.orchestration,
        ...(parsed.settings?.orchestration ?? {})
      },
      browserSkill: {
        ...DEFAULT_SETTINGS.browserSkill,
        ...(parsed.settings?.browserSkill ?? {})
      },
      computerUse: {
        ...DEFAULT_SETTINGS.computerUse,
        ...(parsed.settings?.computerUse ?? {})
      },
      webSearch: {
        ...DEFAULT_SETTINGS.webSearch,
        ...(parsed.settings?.webSearch ?? {})
      },
      resources: {
        ...DEFAULT_SETTINGS.resources,
        ...(parsed.settings?.resources ?? {})
      },
      voice: {
        ...DEFAULT_SETTINGS.voice,
        ...(parsed.settings?.voice ?? {})
      },
      miniHud: (() => {
        let merged = {
          ...DEFAULT_SETTINGS.miniHud,
          ...(parsed.settings?.miniHud ?? {}),
          visibleAgents: Array.isArray(parsed.settings?.miniHud?.visibleAgents)
            ? parsed.settings.miniHud.visibleAgents
            : DEFAULT_SETTINGS.miniHud.visibleAgents
        };
        const rawArtVer = (
          parsed.settings?.miniHud as { artStyleDefaultVersion?: number } | undefined
        )?.artStyleDefaultVersion;
        if (rawArtVer !== 2) {
          migrated = true;
          merged = {
            ...merged,
            artStyle: merged.artStyle === 'glyph' ? 'vector' : merged.artStyle,
            artStyleDefaultVersion: 2
          };
        }
        const rawIdleVer = (
          parsed.settings?.miniHud as { idleDisplayDefaultVersion?: number } | undefined
        )?.idleDisplayDefaultVersion;
        if (rawIdleVer !== 2) {
          migrated = true;
          merged = {
            ...merged,
            idleDisplay: merged.idleDisplay === 'logo' ? 'sleeping-bot' : merged.idleDisplay,
            idleDisplayDefaultVersion: 2
          };
        }
        return merged;
      })(),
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
    allowedTools:
      parsed.allowedTools && typeof parsed.allowedTools === 'object' ? parsed.allowedTools : {},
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
    botGroups: Array.isArray(parsed.botGroups)
      ? parsed.botGroups.map((g) => ({
          ...g,
          boundProjectPath: g.boundProjectPath ?? null,
          systemPrompt: typeof g.systemPrompt === 'string' ? g.systemPrompt : '',
          autoSynthesize: Boolean(g.autoSynthesize),
          readCursors: g.readCursors && typeof g.readCursors === 'object' ? g.readCursors : {}
        }))
      : [],
    botWorkItems: Array.isArray(parsed.botWorkItems) ? parsed.botWorkItems : [],
    botJobs: (() => {
      const rawJobs = Array.isArray(parsed.botJobs)
        ? parsed.botJobs
        : Array.isArray(parsed.botWorkItems) && parsed.botWorkItems.length > 0
          ? parsed.botWorkItems.map((item) => migrateWorkItemToBotJob(item))
          : [];
      // Collapse historical duplicate migrated patrol work items (wi-patrol-*) stuck in waiting_user
      const seenPatrolWaitingByBot = new Set<string>();
      const cleaned: BotJob[] = [];
      for (const job of rawJobs) {
        const isLegacyPatrolWaiting =
          job.status === 'waiting_user' &&
          (job.id.startsWith('wi-patrol-') ||
            (Boolean(job.payload?.migratedFromWorkItem) && /^巡视发现/.test(job.title)));
        if (isLegacyPatrolWaiting) {
          if (seenPatrolWaitingByBot.has(job.botId)) {
            migrated = true;
            continue;
          }
          seenPatrolWaitingByBot.add(job.botId);
        }
        cleaned.push(job);
      }
      return cleaned;
    })(),
    botInboxItems: (() => {
      const rawInbox = Array.isArray(parsed.botInboxItems) ? parsed.botInboxItems : [];
      return expireStaleBotInboxItems(rawInbox).items;
    })(),
    botTriggers: Array.isArray(parsed.botTriggers) ? parsed.botTriggers : [],
    botMessages: Array.isArray(parsed.botMessages)
      ? parsed.botMessages.slice(-400).map((m) => ({
          ...m,
          channelKind: m.channelKind === 'group' ? 'group' : 'direct',
          channelId: m.channelId || 'default-bot',
          senderKind:
            m.senderKind ??
            (m.role === 'user' ? 'user' : m.role === 'assistant' ? 'bot' : 'system'),
          senderBotId: m.senderBotId ?? (m.role === 'assistant' ? 'default-bot' : null),
          senderName: m.senderName ?? null,
          mentionedBotIds: Array.isArray(m.mentionedBotIds) ? m.mentionedBotIds : [],
          hopDepth: typeof m.hopDepth === 'number' ? m.hopDepth : 0,
          status: m.status ?? (m.streaming ? 'streaming' : 'done'),
          engineId: m.engineId ?? null,
          modelId: m.modelId ?? null,
          durationMs: typeof m.durationMs === 'number' ? m.durationMs : null,
          errorSummary: m.errorSummary ?? null,
          errorDetail: m.errorDetail ?? null,
          errorCategory: m.errorCategory ?? null,
          thinking: typeof m.thinking === 'string' ? m.thinking : '',
          trace: Array.isArray(m.trace) ? m.trace : [],
          replyToMessageId: m.replyToMessageId ?? null
        }))
      : [],
    botMemories: Array.isArray(parsed.botMemories) ? parsed.botMemories : [],
    botPlaybooks: Array.isArray(parsed.botPlaybooks) ? parsed.botPlaybooks : [],
    delegationBatches: Array.isArray(parsed.delegationBatches) ? parsed.delegationBatches : []
  };
  return { state, migrated };
}

export class PhasorStore {
  private readonly stateFile: string;
  private readonly vault: LocalSecretVault;
  private state: PersistedState;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private dirty = false;

  constructor(dataDir: string) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.stateFile = path.resolve(dataDir, 'state.json');
    const prevInstance = activeStoresByFile.get(this.stateFile);
    if (prevInstance) {
      prevInstance.flushSync();
    }
    this.vault = new LocalSecretVault(dataDir);
    const { state, shouldPersist } = this.load();
    this.state = state;
    this.seedDefaults();
    if (shouldPersist) {
      this.save();
    }
    activeStoresByFile.set(this.stateFile, this);
    registerStoreExitFlushHook();
  }

  private backupCorruptStateFile(): void {
    try {
      if (!fs.existsSync(this.stateFile)) return;
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const backupPath = `${this.stateFile}.corrupt.${stamp}`;
      fs.copyFileSync(this.stateFile, backupPath);
    } catch {
      // Best-effort backup; do not block startup
    }
  }

  private load(): { state: PersistedState; shouldPersist: boolean } {
    if (!fs.existsSync(this.stateFile)) {
      return { state: createDefaultState(), shouldPersist: false };
    }
    try {
      const raw = fs.readFileSync(this.stateFile, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      const { state, migrated } = migratePersistedState(parsed);
      return {
        state: decryptSecretsFromDisk(state, this.vault),
        shouldPersist: migrated
      };
    } catch {
      this.backupCorruptStateFile();
      return { state: createDefaultState(), shouldPersist: false };
    }
  }

  private saveRetryCount = 0;

  private scheduleSave(delayMs = 60): void {
    this.dirty = true;
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      if (!fs.existsSync(path.dirname(this.stateFile))) {
        this.dirty = false;
        this.saveRetryCount = 0;
        if (activeStoresByFile.get(this.stateFile) === this) {
          activeStoresByFile.delete(this.stateFile);
        }
        return;
      }
      try {
        this.flushSync();
        this.saveRetryCount = 0;
      } catch (err) {
        const code = (err as NodeJS.ErrnoException | undefined)?.code;
        if (code === 'ENOENT') {
          return;
        }
        // Keep dirty=true and retry with bounded backoff instead of throwing uncaught inside setTimeout
        this.dirty = true;
        if (this.saveRetryCount < 5) {
          this.saveRetryCount += 1;
          const retryDelay = Math.min(2400, 150 * 2 ** (this.saveRetryCount - 1));
          this.scheduleSave(retryDelay);
        } else {
          // eslint-disable-next-line no-console
          console.error('[PhasorStore] Failed to persist state.json after retries:', err);
        }
      }
    }, delayMs);
    this.saveTimer.unref?.();
  }

  flushSync(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    if (!this.dirty) return;
    if (!fs.existsSync(path.dirname(this.stateFile))) {
      this.dirty = false;
      if (activeStoresByFile.get(this.stateFile) === this) {
        activeStoresByFile.delete(this.stateFile);
      }
      return;
    }
    this.writeToDisk();
    this.dirty = false;
    this.saveRetryCount = 0;
  }

  dispose(): void {
    try {
      this.flushSync();
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('[PhasorStore] Failed to flush state.json during dispose:', err);
    }
    if (activeStoresByFile.get(this.stateFile) === this) {
      activeStoresByFile.delete(this.stateFile);
    }
  }

  private save(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    this.dirty = true;
    this.writeToDisk();
    this.dirty = false;
    this.saveRetryCount = 0;
  }

  private writeToDisk(): void {
    const tmpFile = `${this.stateFile}.${process.pid}.${Date.now()}.tmp`;
    const payload = JSON.stringify(encryptSecretsForDisk(this.state, this.vault), null, 2);
    try {
      fs.writeFileSync(tmpFile, payload, 'utf8');
      let lastError: unknown = null;
      for (let attempt = 0; attempt < 4; attempt += 1) {
        try {
          fs.renameSync(tmpFile, this.stateFile);
          return;
        } catch (err) {
          lastError = err;
          const code = (err as NodeJS.ErrnoException | undefined)?.code;
          if (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES') {
            break;
          }
        }
      }
      // Fallback copy + unlink when atomic rename is temporarily locked on Windows
      fs.copyFileSync(tmpFile, this.stateFile);
      if (lastError && !fs.existsSync(this.stateFile)) {
        throw lastError;
      }
    } finally {
      try {
        if (fs.existsSync(tmpFile)) {
          fs.unlinkSync(tmpFile);
        }
      } catch {
        // Ignore temp cleanup failure
      }
    }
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
        id: 'profile-codebuddy-main',
        name: 'CodeBuddy ACP Local Auth',
        agentId: 'codebuddy',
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
        id: 'profile-workbuddy-main',
        name: 'WorkBuddy Local Auth',
        agentId: 'workbuddy',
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
        id: 'profile-grok-main',
        name: 'Grok ACP Local Auth',
        agentId: 'grok',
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
          description:
            '在隔离 Worktree 中先完成功能实现，并同步安排独立审查任务检查架构边界与回归风险。',
          repoPath: '',
          useWorktree: true,
          parallel: true,
          steps: [
            {
              id: 'step-impl',
              title: '功能实现与自测',
              prompt:
                '针对当前需求完成核心代码实现，补全必要的类型定义与单元测试，并确保构建通过。',
              preferredAgentId: null
            },
            {
              id: 'step-review',
              title: '独立代码审查',
              prompt:
                '审查当前仓库的变更与架构边界，重点检查类型安全、异常处理、边界条件及潜在回归风险。',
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
              prompt:
                '运行项目的全量构建与 TypeScript 类型检查，定位并修复所有报错，直到零错误通过。',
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
              prompt:
                '完成后端协议契约、持久化逻辑与 REST/WebSocket 接口实现，并验证类型与构建通过。',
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
    const persisted: Task =
      'contextSummary' in task
        ? (() => {
            const { contextSummary: _derivedContextSummary, ...rest } = task;
            return rest;
          })()
        : task;
    const idx = this.state.tasks.findIndex((t) => t.id === persisted.id);
    if (idx >= 0) {
      this.state.tasks[idx] = persisted;
    } else {
      this.state.tasks.unshift(persisted);
    }
    this.scheduleSave();
    return persisted;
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
    const filtered = taskId ? this.state.runs.filter((r) => r.taskId === taskId) : this.state.runs;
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
    this.scheduleSave();
    return run;
  }

  deleteRunsByIds(taskId: string, runIds: Set<string>): void {
    if (runIds.size === 0) return;
    const before = this.state.runs.length;
    this.state.runs = this.state.runs.filter((r) => !(r.taskId === taskId && runIds.has(r.id)));
    if (this.state.runs.length !== before) {
      this.save();
    }
  }

  listArtifacts(taskId?: string): Artifact[] {
    const items = taskId
      ? this.state.artifacts.filter((a) => a.taskId === taskId)
      : [...this.state.artifacts];
    return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  addArtifact(artifact: Artifact): Artifact {
    this.state.artifacts.push(artifact);
    this.scheduleSave();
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
      this.state.botJobs = this.state.botJobs.filter((j) => j.botId !== id);
      this.state.botInboxItems = this.state.botInboxItems.filter((item) => item.botId !== id);
      this.state.botTriggers = this.state.botTriggers.filter((t) => t.botId !== id);
      const removedGroupIds = new Set<string>();
      this.state.botGroups = this.state.botGroups
        .map((g) => {
          const members = g.memberBotIds.filter((mid) => mid !== id);
          if (members.length === 0) {
            removedGroupIds.add(g.id);
          }
          return {
            ...g,
            memberBotIds: members,
            defaultReplyBotId:
              g.defaultReplyBotId === id ? (members[0] ?? null) : g.defaultReplyBotId
          };
        })
        .filter((g) => g.memberBotIds.length > 0);
      if (removedGroupIds.size > 0) {
        this.state.botMessages = this.state.botMessages.filter(
          (m) => !(m.channelKind === 'group' && removedGroupIds.has(m.channelId))
        );
        this.state.botWorkItems = this.state.botWorkItems.filter(
          (w) => !(w.scopeKind === 'group' && removedGroupIds.has(w.scopeId))
        );
      }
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
    return this.state.botWorkItems.filter(
      (w) => w.scopeKind === scopeKind && w.scopeId === scopeId
    );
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
    this.scheduleSave();
    return item;
  }

  listBotJobs(botId?: string): BotJob[] {
    if (!botId) return [...this.state.botJobs];
    return this.state.botJobs.filter((j) => j.botId === botId);
  }

  getBotJob(id: string): BotJob | undefined {
    return this.state.botJobs.find((j) => j.id === id);
  }

  findIdempotentBotJob(
    botId: string,
    idempotencyKey: string | null | undefined
  ): BotJob | undefined {
    return findIdempotentBotJob(this.state.botJobs, botId, idempotencyKey);
  }

  upsertBotJob(job: BotJob): BotJob {
    const idx = this.state.botJobs.findIndex((j) => j.id === job.id);
    if (idx >= 0) {
      this.state.botJobs[idx] = job;
    } else {
      this.state.botJobs.unshift(job);
      if (this.state.botJobs.length > 500) {
        this.state.botJobs = this.state.botJobs.slice(0, 500);
      }
    }
    this.scheduleSave();
    return job;
  }

  deleteBotJob(id: string): boolean {
    const before = this.state.botJobs.length;
    this.state.botJobs = this.state.botJobs.filter((j) => j.id !== id);
    const changed = this.state.botJobs.length !== before;
    if (changed) this.save();
    return changed;
  }

  listBotInboxItems(botId?: string): BotInboxItem[] {
    const { items, changed } = expireStaleBotInboxItems(this.state.botInboxItems);
    if (changed) {
      this.state.botInboxItems = items;
      this.save();
    }
    if (!botId) return [...this.state.botInboxItems];
    return this.state.botInboxItems.filter((item) => item.botId === botId);
  }

  getBotInboxItem(id: string): BotInboxItem | undefined {
    return this.state.botInboxItems.find((item) => item.id === id);
  }

  upsertBotInboxItem(item: BotInboxItem): BotInboxItem {
    const idx = this.state.botInboxItems.findIndex((i) => i.id === item.id);
    if (idx >= 0) {
      this.state.botInboxItems[idx] = item;
    } else {
      this.state.botInboxItems.unshift(item);
      if (this.state.botInboxItems.length > 300) {
        this.state.botInboxItems = this.state.botInboxItems.slice(0, 300);
      }
    }
    this.scheduleSave();
    return item;
  }

  listBotTriggers(botId?: string): BotTrigger[] {
    if (!botId) return [...this.state.botTriggers];
    return this.state.botTriggers.filter((t) => t.botId === botId);
  }

  getBotTrigger(id: string): BotTrigger | undefined {
    return this.state.botTriggers.find((t) => t.id === id);
  }

  upsertBotTrigger(trigger: BotTrigger): BotTrigger {
    const idx = this.state.botTriggers.findIndex((t) => t.id === trigger.id);
    if (idx >= 0) {
      this.state.botTriggers[idx] = trigger;
    } else {
      this.state.botTriggers.push(trigger);
    }
    this.save();
    return trigger;
  }

  deleteBotTrigger(id: string): boolean {
    const before = this.state.botTriggers.length;
    this.state.botTriggers = this.state.botTriggers.filter((t) => t.id !== id);
    const changed = this.state.botTriggers.length !== before;
    if (changed) this.save();
    return changed;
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
    this.scheduleSave();
    return msg;
  }

  deleteBotMessage(id: string): boolean {
    const before = this.state.botMessages.length;
    this.state.botMessages = this.state.botMessages.filter((m) => m.id !== id);
    if (this.state.botMessages.length !== before) {
      this.save();
      return true;
    }
    return false;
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

  listDelegationBatches(taskId?: string): PersistedDelegationBatch[] {
    if (taskId) {
      return this.state.delegationBatches.filter((b) => b.taskId === taskId);
    }
    return [...this.state.delegationBatches];
  }

  getDelegationBatch(batchId: string): PersistedDelegationBatch | undefined {
    return this.state.delegationBatches.find((b) => b.batchId === batchId);
  }

  upsertDelegationBatch(batch: PersistedDelegationBatch): PersistedDelegationBatch {
    const idx = this.state.delegationBatches.findIndex((b) => b.batchId === batch.batchId);
    if (idx >= 0) {
      this.state.delegationBatches[idx] = batch;
    } else {
      this.state.delegationBatches.push(batch);
      if (this.state.delegationBatches.length > 200) {
        this.state.delegationBatches = this.state.delegationBatches.slice(-200);
      }
    }
    this.scheduleSave();
    return batch;
  }

  deleteDelegationBatch(batchId: string): boolean {
    const before = this.state.delegationBatches.length;
    this.state.delegationBatches = this.state.delegationBatches.filter(
      (b) => b.batchId !== batchId
    );
    const changed = this.state.delegationBatches.length !== before;
    if (changed) this.scheduleSave();
    return changed;
  }
}
