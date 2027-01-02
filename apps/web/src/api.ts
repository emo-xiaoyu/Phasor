import {
  appendQueryToken,
  buildPhasorWsUrl,
  PhasorClient,
  PhasorWsClient
} from '@phasor/client-sdk';

export interface AppUpdateCheckInfo {
  currentVersion: string;
  latestVersion: string | null;
  updateAvailable: boolean;
  releaseUrl: string;
  downloadUrl: string | null;
  assetName?: string | null;
  assetSize?: number | null;
  releaseNotes: string | null;
  checkedAt: string;
  error: string | null;
}

export interface AppUpdateDownloadInfo {
  status: 'idle' | 'downloading' | 'downloaded' | 'installing' | 'error' | 'cancelled';
  version: string | null;
  fileName: string | null;
  filePath: string | null;
  downloadedBytes: number;
  totalBytes: number | null;
  percent: number;
  speedBytesPerSec: number;
  error: string | null;
  updatedAt: string;
}

import type {
  AcpProbeResult,
  ActivePluginTheme,
  AdoptArenaWinnerInput,
  AdoptArenaWinnerResponse,
  AgentDetection,
  AgentGroupEligibility,
  AgentGroupPinnedDecision,
  AgentGroupPresence,
  AgentId,
  AgentInstallJob,
  AgentLoginMode,
  AgentLoginSession,
  AgentSlashCommand,
  AllowedToolRule,
  ApprovalRequest,
  ArenaSession,
  Artifact,
  AuthStatusResponse,
  BotActionKind,
  BotChatInput,
  BotGroup,
  BotGroupPresence,
  BotInboxItem,
  BotJob,
  BotMemoryItem,
  BotMessage,
  BotMessageSource,
  BotPlaybook,
  BotProfile,
  BotRun,
  BotSkill,
  BotStateSnapshot,
  BotTrigger,
  BotWorkspaceFile,
  BrowserActivityState,
  BrowserControlState,
  BrowserOriginApprovalDecision,
  BrowserOriginApprovalRequest,
  BrowserRecipeSummary,
  BrowserTimelineEntry,
  BuiltinSkillId,
  BuiltinSkillsStatusResponse,
  ChannelWebhook,
  ComputerActionAuditRecord,
  ConnectRuntimeTargetInput,
  CreateArenaInput,
  CreateBotGroupInput,
  CreateBotJobInput,
  CreateBotProfileInput,
  CreatePrInput,
  CreatePrResponse,
  CreateQuotaProfileInput,
  CreateSkillInput,
  CreateSubTopicInput,
  CreateTaskInput,
  CustomAcpAgentConfig,
  DiffResponse,
  DirectoryListingResponse,
  DiscoveredMcpServer,
  DiscoveredSkill,
  EventNode,
  ExecuteSlashCommandInput,
  ExecuteSlashCommandResult,
  FixPrCiInput,
  FixPrCiResponse,
  ForkNodeInput,
  GitOverview,
  HandoverInput,
  HeartbeatJob,
  InstallPluginInput,
  LanAccessInfo,
  MarketplaceRegistry,
  McpProbeResult,
  MergeSubTopicBackInput,
  MergeWorktreeInput,
  MergeWorktreeResult,
  MobileDeviceRegistration,
  OrchestrationStatusResponse,
  PairExchangeResponse,
  PairedSession,
  PairingCodeInfo,
  PersistedDelegationBatch,
  PhasorSettings,
  PickFolderResponse,
  PluginPackageResult,
  PluginRegistrySource,
  PluginUiSlot,
  PrDraftResponse,
  ProviderBalanceSnapshot,
  ProviderModelSpec,
  PrStatusResponse,
  QuotaProfile,
  QuotaResetRedeemResult,
  RemoteAccessOverview,
  RemoteTunnelToolStatus,
  ResolveApprovalInput,
  ResolveUserQuestionInput,
  Run,
  RuntimePluginInfo,
  RuntimeTargetConnectionState,
  RuntimeTargetListResponse,
  SandboxDesktopStatus,
  ScaffoldPluginInput,
  SpawnAgentGroupWorktreeInput,
  SpawnBotGroupWorktreeInput,
  SpecialistPreset,
  StartRunInput,
  SystemDiagnostics,
  Task,
  TaskSearchResponse,
  TaskSubagentTracesResponse,
  TerminalHostStatus,
  TestProviderInput,
  TestProviderResult,
  ToggleBotMessageReactionInput,
  ToggleTaskNodeReactionInput,
  UpdateBotGroupInput,
  UpdateBotProfileInput,
  UpdatePluginStateInput,
  UpdateTaskInput,
  UpsertBotMemoryInput,
  UpsertBotPlaybookInput,
  UpsertBotSkillInput,
  UpsertSpecialistInput,
  UsageAnalyticsResponse,
  UsageTimeRange,
  UserQuestionRequest,
  VoiceCorrectInput,
  VoiceTranscribeInput,
  WebFetchResponse,
  WebSearchProvider,
  WebSearchResponse,
  WorkflowRun,
  WorkflowTemplate,
  WorktreeInfo,
  WsEvent,
  WslDistroInfo,
  WsTicketResponse
} from '@phasor/protocol';

declare global {
  interface Window {
    phasorDesktop?: {
      daemonUrl: string;
      isElectron: boolean;
      platform: string;
      selectFolder?: (defaultPath?: string) => Promise<string | null>;
      openExternal?: (url: string) => Promise<boolean>;
      showNotification?: (title: string, body: string) => Promise<boolean>;
      getAppInfo?: () => Promise<{
        version: string;
        platform: string;
        arch: string;
        electronVersion: string;
      }>;
      captureWebview?: (
        webContentsId: number
      ) => Promise<{ base64: string; width: number; height: number } | null>;
      sendWebviewInput?: (
        webContentsId: number,
        inputEvent: Record<string, unknown>
      ) => Promise<boolean>;
      cdpSnapshot?: (payload: {
        webContentsId: number;
        scope?: 'viewport' | 'full_page' | 'subtree';
        rootRef?: string;
        maxElements?: number;
        tabId?: string;
      }) => Promise<Record<string, unknown>>;
      cdpAction?: (payload: {
        webContentsId: number;
        action: string;
        params?: Record<string, unknown>;
      }) => Promise<Record<string, unknown>>;
      clearBrowserPartition?: (
        partition: string
      ) => Promise<{ ok: boolean; partition: string; error?: string }>;
      getBrowserDownloads?: (limit?: number) => Promise<Array<Record<string, unknown>>>;
      onWebviewOpenTab?: (
        callback: (payload: string | { url: string; openerWebContentsId?: number }) => void
      ) => () => void;
      getSystemIntegrationStatus?: () => Promise<{
        osKeychainActive: boolean;
        protocolRegistered: boolean;
        launchAtLogin: boolean;
        platform: string;
      }>;
      setLaunchAtLogin?: (
        enabled: boolean
      ) => Promise<{ ok: boolean; launchAtLogin: boolean; error?: string }>;
      setVoiceGlobalHotkey?: (
        enabled: boolean,
        accelerator: string
      ) => Promise<{ ok: boolean; registered: boolean; error?: string }>;
      onVoiceHotkey?: (callback: () => void) => () => void;
      onDeepLink?: (callback: (url: string) => void) => () => void;
      consumePendingDesktopIntents?: () => Promise<{
        miniHudNavigate: {
          taskId?: string | null;
          botGroupId?: string | null;
          openSettingsTab?: string | null;
          openArena?: boolean;
        } | null;
        voiceHotkey: boolean;
        deepLinks: string[];
      }>;
      downloadAndLaunchUpdate?: (
        downloadUrl: string
      ) => Promise<{ ok: boolean; filePath?: string; error?: string }>;
      onCloseRequested?: (callback: () => void) => () => void;
      confirmClose?: (action: 'minimize' | 'quit') => Promise<boolean>;
      restartApp?: () => Promise<boolean>;
      syncMiniHudConfig?: (cfg: {
        visibility: string;
        edge: string;
        edgeOffsetPercent: number;
        formFactor: string;
        displayId?: number | null;
        scale?: number;
        agentCount?: number;
      }) => Promise<boolean>;
      miniHudDragTo?: (
        screenX: number,
        screenY: number
      ) => Promise<{
        displayId: number;
        edge: 'left' | 'right' | 'top' | 'bottom';
        edgeOffsetPercent: number;
      } | null>;
      listMiniHudDisplays?: () => Promise<
        Array<{ id: number; label: string; primary: boolean; width: number; height: number }>
      >;
      setMiniHudGlobalHotkey?: (
        enabled: boolean,
        accelerator: string
      ) => Promise<{ ok: boolean; registered: boolean; accelerator?: string; error?: string }>;
      onMiniHudHotkey?: (callback: () => void) => () => void;
      onMiniHudVisibility?: (callback: (visible: boolean) => void) => () => void;
      toggleMiniHudPreview?: (show?: boolean) => Promise<{ visible: boolean }>;
      miniHudSetIgnoreMouseEvents?: (ignore: boolean, forward?: boolean) => void;
      miniHudSetFocusable?: (focusable: boolean) => void;
      miniHudOpenMain?: (payload?: {
        taskId?: string | null;
        botGroupId?: string | null;
        openSettingsTab?: string | null;
        openArena?: boolean;
      }) => Promise<boolean>;
      onMiniHudNavigate?: (
        callback: (payload: {
          taskId?: string | null;
          botGroupId?: string | null;
          openSettingsTab?: string | null;
          openArena?: boolean;
        }) => void
      ) => () => void;
    };
  }
}

const ACCESS_TOKEN_STORAGE_KEY = 'phasor_access_token';
const ACTIVE_TARGET_URL_STORAGE_KEY = 'phasor_active_target_url';

let activeTargetUrl: string | null = null;
try {
  const saved = window.sessionStorage.getItem(ACTIVE_TARGET_URL_STORAGE_KEY)?.trim();
  if (saved) activeTargetUrl = saved;
} catch {
  // Ignore sessionStorage errors
}

export function getControlApiBase(): string {
  if (window.phasorDesktop?.daemonUrl) {
    return window.phasorDesktop.daemonUrl;
  }
  return '';
}

export function getActiveTargetUrl(): string | null {
  return activeTargetUrl;
}

export function setActiveTargetUrl(url: string | null): void {
  const normalized = url?.trim() ? url.trim().replace(/\/+$/, '') : null;
  const controlBase = getControlApiBase().replace(/\/+$/, '');
  activeTargetUrl = normalized && normalized !== controlBase ? normalized : null;
  try {
    if (activeTargetUrl) {
      window.sessionStorage.setItem(ACTIVE_TARGET_URL_STORAGE_KEY, activeTargetUrl);
    } else {
      window.sessionStorage.removeItem(ACTIVE_TARGET_URL_STORAGE_KEY);
    }
  } catch {
    // Ignore sessionStorage errors
  }
}

export function isRemoteTargetActive(): boolean {
  return activeTargetUrl !== null;
}

export function setStoredAccessToken(token: string): void {
  const clean = token.trim();
  try {
    if (clean) {
      window.localStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, clean);
      window.sessionStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, clean);
    } else {
      window.localStorage.removeItem(ACCESS_TOKEN_STORAGE_KEY);
      window.sessionStorage.removeItem(ACCESS_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function getStoredAccessToken(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get('token')?.trim();
    if (fromUrl) {
      setStoredAccessToken(fromUrl);
      return fromUrl;
    }
    return (
      window.localStorage.getItem(ACCESS_TOKEN_STORAGE_KEY) ??
      window.sessionStorage.getItem(ACCESS_TOKEN_STORAGE_KEY) ??
      ''
    );
  } catch {
    return '';
  }
}

export function getApiBase(): string {
  if (activeTargetUrl) {
    return activeTargetUrl;
  }
  return getControlApiBase();
}

export function buildRawMediaUrl(
  filePath: string,
  taskId?: string | null,
  cacheVersion?: string | number | null
): string {
  const trimmed = filePath.trim();
  if (!trimmed) return '';
  if (/^(https?:\/\/|data:image\/|data:video\/|data:audio\/|blob:)/i.test(trimmed)) {
    return trimmed;
  }
  const base = getApiBase().replace(/\/+$/, '');
  const verSuffix =
    cacheVersion !== undefined && cacheVersion !== null && String(cacheVersion).trim() !== ''
      ? `&v=${encodeURIComponent(String(cacheVersion))}`
      : '';
  const endpoint = taskId
    ? `${base}/api/tasks/${encodeURIComponent(taskId)}/raw-file?path=${encodeURIComponent(trimmed)}${verSuffix}`
    : `${base}/api/media/file?path=${encodeURIComponent(trimmed)}${verSuffix}`;
  return appendQueryToken(endpoint, getStoredAccessToken());
}

export const phasorClient = new PhasorClient({
  getBaseUrl: () => getApiBase(),
  getAccessToken: () => getStoredAccessToken(),
  fallbackOrigin: () =>
    typeof window !== 'undefined'
      ? { protocol: window.location.protocol, host: window.location.host }
      : null
});

export function getWsUrl(): string {
  return phasorClient.getWsUrl('/ws');
}

export function getTerminalWsUrl(taskId: string, tabId?: string): string {
  const tabQuery = tabId ? `&tabId=${encodeURIComponent(tabId)}` : '';
  return buildPhasorWsUrl({
    baseUrl: getApiBase(),
    path: `/ws/terminal?taskId=${encodeURIComponent(taskId)}${tabQuery}`,
    token: getStoredAccessToken(),
    fallbackOrigin: { protocol: window.location.protocol, host: window.location.host }
  });
}

export function getBrowserBridgeWsUrl(): string {
  return buildPhasorWsUrl({
    baseUrl: getApiBase(),
    path: '/ws/browser-bridge',
    token: getStoredAccessToken(),
    fallbackOrigin: { protocol: window.location.protocol, host: window.location.host }
  });
}

export interface PluginUiPanelInfo {
  pluginId: string;
  pluginName: { zh: string; en: string };
  panelId: string;
  slot: PluginUiSlot;
  title: { zh: string; en: string };
  url: string;
  icon: string | null;
}

export function getPluginUiUrl(rawPath: string): string {
  const base = getApiBase().replace(/\/+$/, '');
  const cleanPath = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
  const url = base ? `${base}${cleanPath}` : cleanPath;
  return appendQueryToken(url, getStoredAccessToken());
}

export function getAttachmentUrl(fileName: string): string {
  const base = getApiBase().replace(/\/+$/, '');
  const path = `/api/attachments/${encodeURIComponent(fileName)}`;
  const url = base ? `${base}${path}` : path;
  return appendQueryToken(url, getStoredAccessToken());
}

type ApiRequestInit = RequestInit & { timeoutMs?: number };

async function requestFromBase<T>(base: string, path: string, init?: ApiRequestInit): Promise<T> {
  return phasorClient.http.request<T>(path, { ...init, baseUrlOverride: base });
}

async function request<T>(path: string, init?: ApiRequestInit): Promise<T> {
  return requestFromBase<T>(getApiBase(), path, init);
}

async function controlRequest<T>(path: string, init?: ApiRequestInit): Promise<T> {
  return requestFromBase<T>(getControlApiBase(), path, init);
}

export const api = {
  getAgents: (refresh = false) =>
    request<AgentDetection[]>(`/api/agents${refresh ? '?refresh=1' : ''}`),
  getAcpPresets: () =>
    request<
      Array<{
        presetId: string;
        id: string;
        label: string;
        command: string;
        args: string[];
        descriptionZh: string;
        descriptionEn: string;
        installCommand: string;
      }>
    >('/api/agents/acp/presets'),
  upsertCustomAcpAgent: (config: CustomAcpAgentConfig) =>
    request<AgentDetection[]>('/api/agents/acp/custom', {
      method: 'POST',
      body: JSON.stringify(config)
    }),
  deleteCustomAcpAgent: (id: string) =>
    request<AgentDetection[]>(`/api/agents/acp/custom/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),
  probeCustomAcpAgent: (input: { command: string; args: string[]; env?: Record<string, string> }) =>
    request<AcpProbeResult>('/api/agents/acp/probe', {
      method: 'POST',
      body: JSON.stringify(input)
    }),
  getSpecialists: () => request<SpecialistPreset[]>('/api/specialists'),
  upsertSpecialist: (input: UpsertSpecialistInput) =>
    request<SpecialistPreset>('/api/specialists', { method: 'POST', body: JSON.stringify(input) }),
  deleteSpecialist: (id: string) =>
    request<{ ok: boolean }>(`/api/specialists/${id}`, { method: 'DELETE' }),
  getSettings: () =>
    request<{ settings: PhasorSettings; systemProxy: string | null }>('/api/settings'),
  updateSettings: (patch: Partial<PhasorSettings>) =>
    request<{ settings: PhasorSettings; systemProxy: string | null }>('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify(patch)
    }),
  testEndpoint: (url: string) =>
    request<{ ok: boolean; latencyMs: number; status: number | null; detail: string }>(
      '/api/settings/test-endpoint',
      { method: 'POST', body: JSON.stringify({ url }) }
    ),
  openLocalPath: (path: string, app?: 'explorer' | 'default' | 'vscode' | 'cursor' | 'notepad') =>
    request<{ ok: boolean }>('/api/settings/open-path', {
      method: 'POST',
      body: JSON.stringify({ path, ...(app ? { app } : {}) })
    }),
  openExternalUrl: (url: string) =>
    request<{ ok: boolean }>('/api/settings/open-url', {
      method: 'POST',
      body: JSON.stringify({ url })
    }),
  listAgentInstallJobs: () => request<AgentInstallJob[]>('/api/agents/install-jobs'),
  startAgentInstall: (agentId: AgentId, useMirror = false) =>
    request<AgentInstallJob>(`/api/agents/${encodeURIComponent(agentId)}/install`, {
      method: 'POST',
      body: JSON.stringify({ useMirror })
    }),
  cancelAgentInstall: (jobId: string) =>
    request<AgentInstallJob>(`/api/agents/install-jobs/${encodeURIComponent(jobId)}/cancel`, {
      method: 'POST'
    }),
  checkAgentUpdates: (agentId?: AgentId) =>
    request<AgentDetection[]>('/api/agents/check-updates', {
      method: 'POST',
      body: JSON.stringify(agentId ? { agentId } : {})
    }),
  updateAllAgents: (useMirror = true) =>
    request<AgentInstallJob[]>('/api/agents/update-all', {
      method: 'POST',
      body: JSON.stringify({ useMirror })
    }),
  listAgentLoginSessions: () => request<AgentLoginSession[]>('/api/agents/login-sessions'),
  startAgentLogin: (
    agentId: AgentId,
    input: {
      profileId?: string | null;
      createNewSlot?: boolean;
      setAsDefault?: boolean;
      loginMode?: AgentLoginMode;
      oauthProvider?: string;
      oauthMethod?: string;
      forceReauth?: boolean;
      labelHint?: string;
    }
  ) =>
    request<AgentLoginSession>(`/api/agents/${encodeURIComponent(agentId)}/login`, {
      method: 'POST',
      body: JSON.stringify(input)
    }),
  submitAgentLoginCode: (sessionId: string, code: string) =>
    request<AgentLoginSession>(`/api/agents/login-sessions/${encodeURIComponent(sessionId)}/code`, {
      method: 'POST',
      body: JSON.stringify({ code })
    }),
  cancelAgentLogin: (sessionId: string) =>
    request<AgentLoginSession>(
      `/api/agents/login-sessions/${encodeURIComponent(sessionId)}/cancel`,
      {
        method: 'POST'
      }
    ),
  listDirectories: (dirPath?: string) =>
    request<DirectoryListingResponse>(
      dirPath ? `/api/fs/directories?path=${encodeURIComponent(dirPath)}` : '/api/fs/directories'
    ),
  pickNativeFolder: (initialPath?: string) =>
    request<PickFolderResponse>('/api/fs/pick-folder', {
      method: 'POST',
      body: JSON.stringify({ initialPath })
    }),
  listTasks: () => request<Task[]>('/api/tasks'),
  searchTasks: (query: string, opts?: { limit?: number; includeArchived?: boolean }) => {
    const qs = new URLSearchParams({ q: query });
    if (opts?.limit) qs.set('limit', String(opts.limit));
    if (opts?.includeArchived) qs.set('includeArchived', '1');
    return request<TaskSearchResponse>(`/api/tasks/search?${qs.toString()}`);
  },
  inspectTaskDatabase: (taskId: string, filePath: string, table?: string, limit = 100) => {
    const qs = new URLSearchParams({ path: filePath, limit: String(limit) });
    if (table) qs.set('table', table);
    return request<{
      engine: 'sqlite' | 'duckdb';
      fileName: string;
      sizeBytes: number;
      tables: Array<{
        name: string;
        type: 'table' | 'view';
        rowCount: number | null;
        columns: Array<{ name: string; type: string; notNull?: boolean; primaryKey?: boolean }>;
      }>;
      activeTable: string | null;
      columns: string[];
      rows: Array<Record<string, unknown>>;
      truncated: boolean;
      error?: string;
    }>(`/api/tasks/${encodeURIComponent(taskId)}/db-inspect?${qs.toString()}`);
  },
  createTask: (input: CreateTaskInput) =>
    request<Task>('/api/tasks', { method: 'POST', body: JSON.stringify(input) }),
  updateTask: (id: string, patch: UpdateTaskInput) =>
    request<Task>(`/api/tasks/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteTask: (id: string) => request<{ ok: boolean }>(`/api/tasks/${id}`, { method: 'DELETE' }),
  createSubTopic: (parentId: string, input: Partial<CreateSubTopicInput>) =>
    request<Task>(`/api/tasks/${encodeURIComponent(parentId)}/subtopics`, {
      method: 'POST',
      body: JSON.stringify(input)
    }),
  mergeSubTopicToParent: (subTaskId: string, input?: Partial<MergeSubTopicBackInput>) =>
    request<{ parentTask: Task; handoverNode: EventNode }>(
      `/api/tasks/${encodeURIComponent(subTaskId)}/merge-to-parent`,
      {
        method: 'POST',
        body: JSON.stringify(input ?? {})
      }
    ),
  promoteSubTopic: (subTaskId: string) =>
    request<Task>(`/api/tasks/${encodeURIComponent(subTaskId)}/promote`, {
      method: 'POST'
    }),
  listRuns: (taskId: string) => request<Run[]>(`/api/tasks/${taskId}/runs`),
  startRun: (taskId: string, input: StartRunInput) =>
    request<Run>(`/api/tasks/${taskId}/runs`, { method: 'POST', body: JSON.stringify(input) }),
  getAgentGroupPresence: (taskId: string) =>
    request<AgentGroupPresence>(`/api/tasks/${encodeURIComponent(taskId)}/group/presence`),
  stopAgentGroupRound: (taskId: string) =>
    request<{ ok: boolean }>(`/api/tasks/${encodeURIComponent(taskId)}/group/stop`, {
      method: 'POST'
    }),
  continueAgentGroupRound: (taskId: string, prompt?: string) =>
    request<Run>(`/api/tasks/${encodeURIComponent(taskId)}/group/continue`, {
      method: 'POST',
      body: JSON.stringify(prompt ? { prompt } : {})
    }),
  startNewAgentGroupTopic: (taskId: string, topicTitle?: string) =>
    request<{ task: Task; node: EventNode }>(
      `/api/tasks/${encodeURIComponent(taskId)}/group/new-topic`,
      {
        method: 'POST',
        body: JSON.stringify(topicTitle ? { topicTitle } : {})
      }
    ),
  retryAgentGroupMember: (
    taskId: string,
    memberId: string,
    input?: { failedRunId?: string; prompt?: string }
  ) =>
    request<Run>(
      `/api/tasks/${encodeURIComponent(taskId)}/group/members/${encodeURIComponent(memberId)}/retry`,
      {
        method: 'POST',
        body: JSON.stringify(input ?? {})
      }
    ),
  configureSupervisor: (
    taskId: string,
    patch: {
      enabled?: boolean;
      status?: 'idle' | 'running' | 'paused' | 'completed' | 'halted';
      goal?: string;
      maxCycles?: number;
      maxRevisionsPerItem?: number;
      wakeMode?: 'batch' | 'each_worker';
      resetCycleCount?: boolean;
    }
  ) =>
    request<{ task: Task; state: NonNullable<Task['supervisorState']> }>(
      `/api/tasks/${encodeURIComponent(taskId)}/supervisor`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch)
      }
    ),
  reviseWorkerSubTopic: (
    workerTaskId: string,
    input: { feedback: string; planItemId?: string; autoWakeParent?: boolean }
  ) =>
    request<{
      revised: boolean;
      limitReached?: boolean;
      reason?: string;
      workerTaskId: string;
      runId: string | null;
      revisionCount: number;
      maxRevisions: number;
    }>(`/api/tasks/${encodeURIComponent(workerTaskId)}/revise`, {
      method: 'POST',
      body: JSON.stringify(input)
    }),
  pinAgentGroupDecision: (
    taskId: string,
    input: { content: string; sourceNodeId?: string | null; authorName?: string | null }
  ) =>
    request<AgentGroupPinnedDecision>(`/api/tasks/${encodeURIComponent(taskId)}/group/decisions`, {
      method: 'POST',
      body: JSON.stringify(input)
    }),
  unpinAgentGroupDecision: (taskId: string, decisionId: string) =>
    request<Task>(
      `/api/tasks/${encodeURIComponent(taskId)}/group/decisions/${encodeURIComponent(decisionId)}`,
      { method: 'DELETE' }
    ),
  spawnAgentGroupWorktree: (taskId: string, input: SpawnAgentGroupWorktreeInput) =>
    request<{ worker: Task; run: Run | null }>(
      `/api/tasks/${encodeURIComponent(taskId)}/group/spawn-worktree`,
      {
        method: 'POST',
        body: JSON.stringify(input)
      }
    ),
  toggleTaskNodeReaction: (taskId: string, nodeId: string, input: ToggleTaskNodeReactionInput) =>
    request<Task>(
      `/api/tasks/${encodeURIComponent(taskId)}/nodes/${encodeURIComponent(nodeId)}/react`,
      {
        method: 'POST',
        body: JSON.stringify(input)
      }
    ),
  cancelRun: (runId: string) =>
    request<{ ok: boolean; run?: Run | null }>(`/api/runs/${runId}/cancel`, { method: 'POST' }),
  retryDelegationRun: (runId: string) =>
    request<Run>(`/api/runs/${encodeURIComponent(runId)}/retry-delegation`, { method: 'POST' }),
  skipDelegationRun: (runId: string) =>
    request<{ ok: boolean; skippedRunId: string; advanced: boolean }>(
      `/api/runs/${encodeURIComponent(runId)}/skip-delegation`,
      { method: 'POST' }
    ),
  listTaskDelegationBatches: (taskId: string) =>
    request<{ batches: PersistedDelegationBatch[] }>(
      `/api/tasks/${encodeURIComponent(taskId)}/delegation-batches`
    ),
  resumeDelegationBatch: (batchId: string) =>
    request<{
      ok: boolean;
      batchId: string;
      status: string;
      resumedRunIds: string[];
      queuedRunIds: string[];
      advancedToNextStage: boolean;
    }>(`/api/delegation-batches/${encodeURIComponent(batchId)}/resume`, { method: 'POST' }),
  resumeTaskDelegationBatches: (taskId: string) =>
    request<{
      ok: boolean;
      resumedBatches: Array<{
        batchId: string;
        status: string;
        resumedRunIds: string[];
        queuedRunIds: string[];
        advancedToNextStage: boolean;
      }>;
    }>(`/api/tasks/${encodeURIComponent(taskId)}/delegation-batches/resume`, { method: 'POST' }),
  followUpDelegationRun: (runId: string, prompt: string) =>
    request<Run>(`/api/runs/${encodeURIComponent(runId)}/follow-up`, {
      method: 'POST',
      body: JSON.stringify({ prompt })
    }),
  handoverTask: (taskId: string, input: HandoverInput) =>
    request<Run>(`/api/tasks/${taskId}/handover`, { method: 'POST', body: JSON.stringify(input) }),
  listTree: (taskId: string) => request<EventNode[]>(`/api/tasks/${taskId}/tree`),
  forkNode: (taskId: string, nodeId: string, input: ForkNodeInput) =>
    request<Run>(`/api/tasks/${taskId}/nodes/${nodeId}/fork`, {
      method: 'POST',
      body: JSON.stringify(input)
    }),
  undoTaskToNode: (taskId: string, nodeId: string) =>
    request<{ task: Task; nodes: EventNode[]; runs: Run[]; restoredContent: string }>(
      `/api/tasks/${taskId}/undo`,
      {
        method: 'POST',
        body: JSON.stringify({ nodeId })
      }
    ),
  listApprovals: (taskId?: string) =>
    request<ApprovalRequest[]>(
      taskId ? `/api/approvals?taskId=${encodeURIComponent(taskId)}` : '/api/approvals'
    ),
  resolveApproval: (id: string, input: ResolveApprovalInput) =>
    request<ApprovalRequest>(`/api/approvals/${id}/resolve`, {
      method: 'POST',
      body: JSON.stringify(input)
    }),
  listQuestions: (taskId?: string) =>
    request<UserQuestionRequest[]>(
      taskId ? `/api/questions?taskId=${encodeURIComponent(taskId)}` : '/api/questions'
    ),
  answerQuestion: (id: string, input: ResolveUserQuestionInput) =>
    request<UserQuestionRequest>(`/api/questions/${encodeURIComponent(id)}/answer`, {
      method: 'POST',
      body: JSON.stringify(input)
    }),
  listArtifacts: (taskId: string) => request<Artifact[]>(`/api/tasks/${taskId}/artifacts`),
  listAgentSlashCommands: (agentId: AgentId, taskId?: string) =>
    request<{ agentId: AgentId; commands: AgentSlashCommand[] }>(
      `/api/agents/${encodeURIComponent(agentId)}/commands${taskId ? `?taskId=${encodeURIComponent(taskId)}` : ''}`
    ),
  listAgentGroupEligibility: (refresh = false) =>
    request<AgentGroupEligibility[]>(
      `/api/agents/group-eligibility${refresh ? '?refresh=1' : ''}`
    ),
  executeSlashCommand: (taskId: string, input: ExecuteSlashCommandInput) =>
    request<ExecuteSlashCommandResult>(`/api/tasks/${taskId}/slash`, {
      method: 'POST',
      body: JSON.stringify(input)
    }),
  getSubagentTraces: (taskId: string) =>
    request<TaskSubagentTracesResponse>(`/api/tasks/${taskId}/subagent-traces`),
  readArtifact: (taskId: string, filePath: string) =>
    request<{ path: string; content: string }>(
      `/api/tasks/${taskId}/artifact-content?path=${encodeURIComponent(filePath)}`
    ),
  getDiff: (taskId: string) => request<DiffResponse>(`/api/tasks/${taskId}/diff`),
  listTaskFiles: (taskId: string) => request<string[]>(`/api/tasks/${taskId}/files`),
  writeTaskFile: (taskId: string, path: string, content: string) =>
    request<{ ok: boolean; path: string }>(`/api/tasks/${taskId}/file-content`, {
      method: 'PUT',
      body: JSON.stringify({ path, content })
    }),
  createTaskDir: (taskId: string, path: string) =>
    request<{ ok: boolean; path: string }>(`/api/tasks/${taskId}/fs/mkdir`, {
      method: 'POST',
      body: JSON.stringify({ path })
    }),
  renameTaskPath: (taskId: string, from: string, to: string) =>
    request<{ ok: boolean; from: string; to: string }>(`/api/tasks/${taskId}/fs/rename`, {
      method: 'POST',
      body: JSON.stringify({ from, to })
    }),
  deleteTaskPath: (taskId: string, path: string) =>
    request<{ ok: boolean; path: string }>(`/api/tasks/${taskId}/fs/delete`, {
      method: 'POST',
      body: JSON.stringify({ path })
    }),
  listRepoBranches: (repoPath: string) =>
    request<{ isGitRepo: boolean; currentBranch: string; branches: string[] }>(
      `/api/git/branches?repoPath=${encodeURIComponent(repoPath)}`
    ),
  getOrchestrationStatus: () => request<OrchestrationStatusResponse>('/api/orchestration/status'),
  installOrchestrationSkill: (targetIds?: string[]) =>
    request<OrchestrationStatusResponse>('/api/orchestration/install', {
      method: 'POST',
      body: JSON.stringify(targetIds ? { targetIds } : {})
    }),
  getBuiltinSkillsStatus: () => request<BuiltinSkillsStatusResponse>('/api/skills/builtin/status'),
  installBuiltinSkills: (opts?: { skillIds?: BuiltinSkillId[]; targetIds?: string[] }) =>
    request<BuiltinSkillsStatusResponse>('/api/skills/builtin/install', {
      method: 'POST',
      body: JSON.stringify(opts ?? {})
    }),
  getComputerUseStatus: () =>
    request<{
      supported: boolean;
      enabled: boolean;
      emergencyStopped: boolean;
      recentlyActive: boolean;
      lastActionAt: string | null;
      accessMode: 'denylist' | 'allowlist';
    }>('/api/computer/status'),
  getUsageAnalytics: (params?: {
    range?: UsageTimeRange;
    agentId?: string | null;
    repoPath?: string | null;
  }) => {
    const qs = new URLSearchParams();
    if (params?.range) qs.set('range', params.range);
    if (params?.agentId) qs.set('agentId', params.agentId);
    if (params?.repoPath) qs.set('repoPath', params.repoPath);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<UsageAnalyticsResponse>(`/api/analytics/usage${suffix}`);
  },
  queryWebSearch: (input: {
    query: string;
    maxResults?: number;
    provider?: WebSearchProvider;
    bypassEnabledCheck?: boolean;
  }) =>
    request<WebSearchResponse>('/api/web-search/query', {
      method: 'POST',
      body: JSON.stringify(input)
    }),
  fetchWebUrl: (input: { url: string; maxChars?: number }) =>
    request<WebFetchResponse>('/api/web-search/fetch', {
      method: 'POST',
      body: JSON.stringify(input)
    }),
  triggerComputerEmergencyStop: () =>
    request<{ emergencyStopped: boolean }>('/api/computer/emergency-stop', { method: 'POST' }),
  resumeComputerUse: () =>
    request<{ emergencyStopped: boolean }>('/api/computer/resume', { method: 'POST' }),
  getGitOverview: (taskId: string, branch?: string) =>
    request<GitOverview>(
      `/api/tasks/${taskId}/git/overview${branch ? `?branch=${encodeURIComponent(branch)}` : ''}`
    ),
  getGitBranchDiff: (taskId: string, branch: string) =>
    request<{
      branch: string;
      baseBranch: string | null;
      tipSha: string;
      tipMessage: string;
      aheadCount: number;
      stat: string;
      diff: string;
    }>(`/api/tasks/${taskId}/git/branch-diff?branch=${encodeURIComponent(branch)}`),
  getGitCommitDiff: (taskId: string, sha: string) =>
    request<{ sha: string; stat: string; diff: string }>(
      `/api/tasks/${taskId}/git/commit/${encodeURIComponent(sha)}`
    ),
  getGitFileHistory: (taskId: string, filePath: string, limit = 40) =>
    request<{
      path: string;
      commits: Array<{
        sha: string;
        shortSha: string;
        author: string;
        date: string;
        message: string;
      }>;
    }>(`/api/tasks/${taskId}/git/file-history?path=${encodeURIComponent(filePath)}&limit=${limit}`),
  getGitCommitFileDiff: (taskId: string, sha: string, filePath: string) =>
    request<{ sha: string; path: string; diff: string }>(
      `/api/tasks/${taskId}/git/commit/${encodeURIComponent(sha)}/file?path=${encodeURIComponent(filePath)}`
    ),
  addToGitignore: (taskId: string, pattern: string) =>
    request<{ ok: boolean; added: boolean; pattern: string }>(
      `/api/tasks/${taskId}/git/gitignore`,
      {
        method: 'POST',
        body: JSON.stringify({ pattern })
      }
    ),
  applyGitHunk: (
    taskId: string,
    payload: { patch: string; action: 'stage' | 'unstage' | 'discard' }
  ) =>
    request<{ ok: boolean; action: 'stage' | 'unstage' | 'discard' }>(
      `/api/tasks/${taskId}/git/hunk`,
      {
        method: 'POST',
        body: JSON.stringify(payload)
      }
    ),
  runGitAction: (
    taskId: string,
    action:
      | 'checkout'
      | 'create-branch'
      | 'create-branch-from'
      | 'delete-branch'
      | 'rename-branch'
      | 'rebase'
      | 'cherry-pick'
      | 'revert'
      | 'reset-soft'
      | 'reset-mixed'
      | 'reset-hard'
      | 'stage-file'
      | 'unstage-file'
      | 'discard-file'
      | 'stash-push'
      | 'stash-pop'
      | 'fetch'
      | 'pull'
      | 'push'
      | 'merge',
    branchName?: string,
    extra?: string
  ) =>
    request<{ ok: boolean; output: string }>(`/api/tasks/${taskId}/git/action`, {
      method: 'POST',
      body: JSON.stringify({ action, branchName, ...(extra !== undefined ? { extra } : {}) })
    }),
  listProviderBalances: (force = false) =>
    request<{ balances: ProviderBalanceSnapshot[] }>(
      force ? '/api/providers/balances?force=1' : '/api/providers/balances'
    ),
  fetchProviderModels: (input: {
    providerId?: string;
    baseUrl: string;
    apiKey?: string;
    protocol?: 'anthropic' | 'openai' | 'openai-responses';
  }) =>
    request<{ ok: boolean; models: ProviderModelSpec[]; detail: string }>(
      '/api/providers/fetch-models',
      { method: 'POST', body: JSON.stringify(input) }
    ),
  testProvider: (input: TestProviderInput) =>
    request<TestProviderResult>('/api/settings/providers/test', {
      method: 'POST',
      body: JSON.stringify(input)
    }),
  listInstalledPlugins: () =>
    request<{ pluginsDir: string; plugins: RuntimePluginInfo[] }>('/api/plugins'),
  getPluginMarketplace: (refresh = false) =>
    request<MarketplaceRegistry>(`/api/plugins/marketplace${refresh ? '?refresh=1' : ''}`),
  installPlugin: (input: InstallPluginInput) =>
    request<RuntimePluginInfo>('/api/plugins/install', {
      method: 'POST',
      body: JSON.stringify(input)
    }),
  scaffoldLocalPlugin: (input: ScaffoldPluginInput) =>
    request<RuntimePluginInfo>('/api/plugins/scaffold', {
      method: 'POST',
      body: JSON.stringify(input)
    }),
  updatePluginState: (pluginId: string, input: UpdatePluginStateInput) =>
    request<RuntimePluginInfo>(`/api/plugins/${encodeURIComponent(pluginId)}`, {
      method: 'PATCH',
      body: JSON.stringify(input)
    }),
  uninstallPlugin: (pluginId: string) =>
    request<{ ok: boolean }>(`/api/plugins/${encodeURIComponent(pluginId)}`, {
      method: 'DELETE'
    }),
  listPluginUiPanels: (slot?: PluginUiSlot) =>
    request<PluginUiPanelInfo[]>(
      `/api/plugins/ui-panels${slot ? `?slot=${encodeURIComponent(slot)}` : ''}`
    ),
  listPluginThemes: () => request<ActivePluginTheme[]>('/api/plugins/themes'),
  listPluginRegistries: () => request<PluginRegistrySource[]>('/api/plugins/registries'),
  addPluginRegistry: (input: { name: string; url: string }) =>
    request<PluginRegistrySource>('/api/plugins/registries', {
      method: 'POST',
      body: JSON.stringify(input)
    }),
  updatePluginRegistry: (id: string, input: { enabled?: boolean; name?: string }) =>
    request<PluginRegistrySource>(`/api/plugins/registries/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(input)
    }),
  removePluginRegistry: (id: string) =>
    request<{ ok: boolean }>(`/api/plugins/registries/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),
  packageLocalPlugin: (pluginId: string) =>
    request<PluginPackageResult>(`/api/plugins/${encodeURIComponent(pluginId)}/package`, {
      method: 'POST'
    }),
  syncTaskPlugin: (pluginId: string) =>
    request<{ ok: boolean; importedCount: number; detail: string }>(
      `/api/plugins/${encodeURIComponent(pluginId)}/sync`,
      { method: 'POST' }
    ),
  invokePluginTool: (
    pluginId: string,
    toolName: string,
    args: Record<string, unknown> = {},
    taskId?: string
  ) =>
    request<{ ok: boolean; data?: unknown; error?: string }>(
      `/api/plugins/${encodeURIComponent(pluginId)}/invoke`,
      {
        method: 'POST',
        body: JSON.stringify({ toolName, args, ...(taskId ? { taskId } : {}) })
      }
    ),
  listAllowlist: () => request<AllowedToolRule[]>('/api/permissions/allowlist'),
  revokeAllowlist: (scopeKey: string, toolName?: string) =>
    request<{ ok: boolean }>('/api/permissions/allowlist', {
      method: 'DELETE',
      body: JSON.stringify({ scopeKey, toolName })
    }),
  listWorktrees: () => request<WorktreeInfo[]>('/api/worktrees'),
  cleanupWorktree: (taskId: string) =>
    request<Task>(`/api/tasks/${taskId}/worktree/cleanup`, { method: 'POST' }),
  mergeWorktreeToTarget: (taskId: string, input: Partial<MergeWorktreeInput> = {}) =>
    request<MergeWorktreeResult>(`/api/tasks/${taskId}/git/merge-to-target`, {
      method: 'POST',
      body: JSON.stringify(input)
    }),
  commitTaskGit: (taskId: string, message: string) =>
    request<{ ok: boolean; commitSha: string; summary: string }>(
      `/api/tasks/${taskId}/git/commit`,
      {
        method: 'POST',
        body: JSON.stringify({ message })
      }
    ),
  listSkills: () => request<DiscoveredSkill[]>('/api/skills'),
  readSkillContent: (filePath: string) =>
    request<{ path: string; content: string }>(
      `/api/skills/content?path=${encodeURIComponent(filePath)}`
    ),
  createSkill: (input: CreateSkillInput) =>
    request<DiscoveredSkill>('/api/skills', { method: 'POST', body: JSON.stringify(input) }),
  deleteSkill: (slug: string) =>
    request<{ ok: boolean }>(`/api/skills/${encodeURIComponent(slug)}`, { method: 'DELETE' }),
  listMcpServers: () => request<DiscoveredMcpServer[]>('/api/mcp/servers'),
  probeMcp: (target: {
    transport: 'stdio' | 'http';
    command?: string | null;
    args?: string[];
    url?: string | null;
  }) => request<McpProbeResult>('/api/mcp/probe', { method: 'POST', body: JSON.stringify(target) }),
  syncMcpToLocal: () => request<{ syncedPaths: string[] }>('/api/mcp/sync', { method: 'POST' }),
  syncBuiltinMcp: (targetIds?: string[]) =>
    request<{
      syncedPaths: string[];
      targets: Array<{
        id: string;
        agentId: string;
        label: string;
        configPath: string;
        detected: boolean;
        installed: boolean;
        runtimeAutoMount: boolean;
      }>;
    }>('/api/mcp/builtin/sync', {
      method: 'POST',
      body: JSON.stringify(targetIds ? { targetIds } : {})
    }),
  getMcpServerInfo: () =>
    request<{
      name: string;
      version: string;
      protocolVersion: string;
      httpUrl: string;
      stdioCommand: string;
      stdioArgs: string[];
      targets?: Array<{
        id: string;
        agentId: string;
        label: string;
        configPath: string;
        detected: boolean;
        installed: boolean;
        runtimeAutoMount: boolean;
      }>;
      tools: Array<{ name: string; description: string }>;
    }>('/api/mcp/server-info'),
  listHeartbeats: () => request<HeartbeatJob[]>('/api/automation/heartbeats'),
  upsertHeartbeat: (job: Omit<HeartbeatJob, 'id'> & { id?: string }) =>
    request<HeartbeatJob>('/api/automation/heartbeats', {
      method: 'POST',
      body: JSON.stringify(job)
    }),
  deleteHeartbeat: (id: string) =>
    request<{ ok: boolean }>(`/api/automation/heartbeats/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),
  triggerHeartbeat: (id: string) =>
    request<{ job: HeartbeatJob; taskId: string; runId: string }>(
      `/api/automation/heartbeats/${encodeURIComponent(id)}/trigger`,
      { method: 'POST' }
    ),
  listWorkflowTemplates: () => request<WorkflowTemplate[]>('/api/workflows/templates'),
  upsertWorkflowTemplate: (tpl: WorkflowTemplate) =>
    request<WorkflowTemplate>('/api/workflows/templates', {
      method: 'POST',
      body: JSON.stringify(tpl)
    }),
  deleteWorkflowTemplate: (id: string) =>
    request<{ ok: boolean }>(`/api/workflows/templates/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),
  listWorkflowRuns: () => request<WorkflowRun[]>('/api/workflows/runs'),
  startWorkflowTemplate: (id: string, input: { repoPath: string; topic?: string }) =>
    request<WorkflowRun>(`/api/workflows/templates/${encodeURIComponent(id)}/run`, {
      method: 'POST',
      body: JSON.stringify(input)
    }),
  cancelWorkflowRun: (id: string) =>
    request<WorkflowRun>(`/api/workflows/runs/${encodeURIComponent(id)}/cancel`, {
      method: 'POST'
    }),
  getChannelsInfo: () => controlRequest<LanAccessInfo>('/api/channels/info'),
  rebindLanListener: () =>
    controlRequest<{ ok: boolean; desiredHost: string; currentBoundHost: string }>(
      '/api/channels/rebind',
      { method: 'POST' }
    ),
  getAuthStatus: () => request<AuthStatusResponse>('/api/auth/status'),
  createWsTicket: () => request<WsTicketResponse>('/api/auth/ws-ticket', { method: 'POST' }),
  createPairingCode: (ttlSec?: number, enableLan?: boolean) =>
    controlRequest<PairingCodeInfo>('/api/auth/pair/create', {
      method: 'POST',
      body: JSON.stringify({
        ...(ttlSec ? { ttlSec } : {}),
        ...(enableLan !== undefined ? { enableLan } : {})
      })
    }),
  exchangePairingCode: (code: string, deviceName?: string) =>
    request<PairExchangeResponse>('/api/auth/pair/exchange', {
      method: 'POST',
      body: JSON.stringify({ code, ...(deviceName ? { deviceName } : {}) })
    }),
  listPairedSessions: () => controlRequest<{ sessions: PairedSession[] }>('/api/auth/sessions'),
  revokePairedSession: (id: string) =>
    controlRequest<{ ok: boolean }>(`/api/auth/sessions/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),
  rotateAccessToken: () =>
    controlRequest<{ ok: boolean; requireAccessToken: boolean }>('/api/auth/token/rotate', {
      method: 'POST'
    }),
  testWebhook: (webhook: ChannelWebhook) =>
    request<{ ok: boolean; status: number | null; detail: string }>('/api/channels/test-webhook', {
      method: 'POST',
      body: JSON.stringify(webhook)
    }),
  listWslDistros: () => controlRequest<WslDistroInfo[]>('/api/remote/wsl'),
  testSshHost: (profile: { host: string; port: number; user: string; identityFile?: string }) =>
    controlRequest<{ ok: boolean; latencyMs: number; banner: string; sshAuthOk: boolean }>(
      '/api/remote/test-ssh',
      {
        method: 'POST',
        body: JSON.stringify(profile)
      }
    ),
  listRuntimeTargets: () => controlRequest<RuntimeTargetListResponse>('/api/remote/targets'),
  connectRuntimeTarget: (input: ConnectRuntimeTargetInput) =>
    controlRequest<{ state: RuntimeTargetConnectionState; activeTargetId: string }>(
      '/api/remote/targets/connect',
      {
        method: 'POST',
        body: JSON.stringify(input)
      }
    ),
  disconnectRuntimeTarget: (targetId: string) =>
    controlRequest<{
      ok: boolean;
      state: RuntimeTargetConnectionState | null;
      activeTargetId: string;
    }>('/api/remote/targets/disconnect', {
      method: 'POST',
      body: JSON.stringify({ targetId })
    }),
  selectRuntimeTarget: (targetId: string) =>
    controlRequest<{ activeTargetId: string; state: RuntimeTargetConnectionState }>(
      '/api/remote/targets/select',
      {
        method: 'POST',
        body: JSON.stringify({ targetId })
      }
    ),
  getSystemDiagnostics: () => request<SystemDiagnostics>('/api/system/diagnostics'),
  checkForUpdates: async (currentVersion?: string) => {
    let resolvedVersion = currentVersion?.trim();
    if (!resolvedVersion && typeof window !== 'undefined' && window.phasorDesktop?.getAppInfo) {
      try {
        const info = await window.phasorDesktop.getAppInfo();
        resolvedVersion = info?.version?.trim();
      } catch {
        // Fallback to daemon version resolution
      }
    }
    return request<AppUpdateCheckInfo>(
      `/api/system/update-check${resolvedVersion ? `?currentVersion=${encodeURIComponent(resolvedVersion)}` : ''}`
    );
  },
  getAppUpdateStatus: () => request<AppUpdateDownloadInfo>('/api/system/update-status'),
  startAppUpdateDownload: (payload: {
    downloadUrl: string;
    version: string;
    fileName?: string;
    useMirror?: boolean;
  }) =>
    request<AppUpdateDownloadInfo>('/api/system/update-download', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  cancelAppUpdateDownload: () =>
    request<AppUpdateDownloadInfo>('/api/system/update-cancel', { method: 'POST' }),
  installAppUpdate: () =>
    request<{ ok: boolean; message: string; filePath?: string }>('/api/system/update-install', {
      method: 'POST'
    }),
  clearSystemCache: () => request<{ ok: boolean }>('/api/system/clear-cache', { method: 'POST' }),
  redeemQuotaResetCard: (agentId: AgentId) =>
    request<QuotaResetRedeemResult>(`/api/agents/${encodeURIComponent(agentId)}/quota-reset`, {
      method: 'POST'
    }),
  exportSettings: () => request<PhasorSettings>('/api/system/export'),
  importSettings: (patch: Partial<PhasorSettings>) =>
    request<{ settings: PhasorSettings }>('/api/system/import', {
      method: 'POST',
      body: JSON.stringify(patch)
    }),
  listQuotas: () => request<QuotaProfile[]>('/api/quotas'),
  createQuota: (input: CreateQuotaProfileInput) =>
    request<QuotaProfile>('/api/quotas', { method: 'POST', body: JSON.stringify(input) }),
  updateQuota: (id: string, patch: Partial<QuotaProfile>) =>
    request<QuotaProfile>(`/api/quotas/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  setDefaultQuota: (id: string) =>
    request<QuotaProfile>(`/api/quotas/${id}/set-default`, { method: 'POST' }),
  deleteQuota: (id: string) => request<{ ok: boolean }>(`/api/quotas/${id}`, { method: 'DELETE' }),

  // Phase 2.7: Phasor Bot
  getBotState: () => request<BotStateSnapshot>('/api/bot/state'),
  toggleBot: (enabled: boolean) =>
    request<{ state: BotStateSnapshot; settings: PhasorSettings }>('/api/bot/toggle', {
      method: 'POST',
      body: JSON.stringify({ enabled })
    }),
  chatWithBot: (message: string, source: BotMessageSource = 'desktop', repoPath?: string) =>
    request<BotMessage>('/api/bot/chat', {
      method: 'POST',
      body: JSON.stringify({ message, source, repoPath })
    }),
  sendBotChannelMessage: (input: BotChatInput) =>
    request<BotMessage | BotMessage[]>('/api/bot/chat', {
      method: 'POST',
      body: JSON.stringify(input)
    }),
  cancelBotChat: (botId?: string, groupId?: string) =>
    request<{ ok: boolean }>('/api/bot/cancel', {
      method: 'POST',
      body: JSON.stringify({
        ...(botId ? { botId } : {}),
        ...(groupId ? { groupId } : {})
      })
    }),
  retryBotMessage: (messageId: string) =>
    request<BotMessage | BotMessage[]>(`/api/bot/messages/${encodeURIComponent(messageId)}/retry`, {
      method: 'POST'
    }),
  clearBotMessages: (channelKind?: 'direct' | 'group', channelId?: string) => {
    const qs =
      channelKind && channelId
        ? `?channelKind=${encodeURIComponent(channelKind)}&channelId=${encodeURIComponent(channelId)}`
        : '';
    return request<{ ok: boolean }>(`/api/bot/messages${qs}`, { method: 'DELETE' });
  },
  listBotProfiles: () => request<BotProfile[]>('/api/bot/profiles'),
  createBotProfile: (input: CreateBotProfileInput) =>
    request<BotProfile>('/api/bot/profiles', { method: 'POST', body: JSON.stringify(input) }),
  updateBotProfile: (id: string, patch: UpdateBotProfileInput) =>
    request<BotProfile>(`/api/bot/profiles/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch)
    }),
  deleteBotProfile: (id: string) =>
    request<{ ok: boolean }>(`/api/bot/profiles/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  retryBotBootstrap: (id: string) =>
    request<BotProfile>(`/api/bot/profiles/${encodeURIComponent(id)}/retry-bootstrap`, {
      method: 'POST'
    }),
  runBotAutomation: (botId: string, automationId: string) =>
    request<{ ok: boolean; summary: string }>(
      `/api/bot/profiles/${encodeURIComponent(botId)}/automations/${encodeURIComponent(automationId)}/run`,
      { method: 'POST' }
    ),
  listBotFiles: (botId: string) =>
    request<BotWorkspaceFile[]>(`/api/bot/profiles/${encodeURIComponent(botId)}/files`),
  readBotFile: (botId: string, relPath: string) =>
    request<BotWorkspaceFile>(
      `/api/bot/profiles/${encodeURIComponent(botId)}/file?path=${encodeURIComponent(relPath)}`
    ),
  writeBotFile: (botId: string, relPath: string, content: string) =>
    request<BotWorkspaceFile>(`/api/bot/profiles/${encodeURIComponent(botId)}/file`, {
      method: 'PUT',
      body: JSON.stringify({ path: relPath, content })
    }),
  listBotSkills: (botId: string) =>
    request<BotSkill[]>(`/api/bot/profiles/${encodeURIComponent(botId)}/skills`),
  upsertBotSkill: (botId: string, input: UpsertBotSkillInput) =>
    request<BotSkill>(`/api/bot/profiles/${encodeURIComponent(botId)}/skills`, {
      method: 'POST',
      body: JSON.stringify(input)
    }),
  importLocalSkillToBot: (botId: string, skillId: string) =>
    request<BotSkill>(`/api/bot/profiles/${encodeURIComponent(botId)}/skills/import-local`, {
      method: 'POST',
      body: JSON.stringify({ skillId })
    }),
  toggleBotSkill: (botId: string, slug: string, enabled: boolean) =>
    request<BotSkill>(
      `/api/bot/profiles/${encodeURIComponent(botId)}/skills/${encodeURIComponent(slug)}/toggle`,
      { method: 'PATCH', body: JSON.stringify({ enabled }) }
    ),
  deleteBotSkill: (botId: string, slug: string) =>
    request<{ ok: boolean }>(
      `/api/bot/profiles/${encodeURIComponent(botId)}/skills/${encodeURIComponent(slug)}`,
      { method: 'DELETE' }
    ),
  listBotGroups: () => request<BotGroup[]>('/api/bot/groups'),
  createBotGroup: (input: CreateBotGroupInput) =>
    request<BotGroup>('/api/bot/groups', { method: 'POST', body: JSON.stringify(input) }),
  updateBotGroup: (id: string, patch: UpdateBotGroupInput) =>
    request<BotGroup>(`/api/bot/groups/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch)
    }),
  deleteBotGroup: (id: string) =>
    request<{ ok: boolean }>(`/api/bot/groups/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  getBotGroupPresence: (groupId: string) =>
    request<BotGroupPresence>(`/api/bot/groups/${encodeURIComponent(groupId)}/presence`),
  removeQueuedBotGroupMessage: (groupId: string, queueId: string) =>
    request<{ ok: boolean }>(
      `/api/bot/groups/${encodeURIComponent(groupId)}/queue/${encodeURIComponent(queueId)}`,
      { method: 'DELETE' }
    ),
  continueBotGroupDiscussion: (groupId: string, prompt?: string) =>
    request<BotMessage[]>(`/api/bot/groups/${encodeURIComponent(groupId)}/continue`, {
      method: 'POST',
      body: JSON.stringify(prompt ? { prompt } : {})
    }),
  readBotGroupMemory: (groupId: string) =>
    request<{ groupId: string; content: string }>(
      `/api/bot/groups/${encodeURIComponent(groupId)}/memory`
    ),
  writeBotGroupMemory: (groupId: string, content: string) =>
    request<{ groupId: string; content: string }>(
      `/api/bot/groups/${encodeURIComponent(groupId)}/memory`,
      {
        method: 'PUT',
        body: JSON.stringify({ content })
      }
    ),
  pinBotGroupDecision: (
    groupId: string,
    input: { content: string; sourceMessageId?: string | null; authorName?: string | null }
  ) =>
    request<BotGroup>(`/api/bot/groups/${encodeURIComponent(groupId)}/pins`, {
      method: 'POST',
      body: JSON.stringify(input)
    }),
  unpinBotGroupDecision: (groupId: string, pinId: string) =>
    request<BotGroup>(
      `/api/bot/groups/${encodeURIComponent(groupId)}/pins/${encodeURIComponent(pinId)}`,
      { method: 'DELETE' }
    ),
  spawnBotGroupWorktree: (groupId: string, input: SpawnBotGroupWorktreeInput) =>
    request<{ task: Task; run: Run; message: BotMessage }>(
      `/api/bot/groups/${encodeURIComponent(groupId)}/spawn-worktree`,
      {
        method: 'POST',
        body: JSON.stringify(input)
      }
    ),
  toggleBotMessageReaction: (messageId: string, input: ToggleBotMessageReactionInput) =>
    request<BotMessage>(`/api/bot/messages/${encodeURIComponent(messageId)}/react`, {
      method: 'POST',
      body: JSON.stringify(input)
    }),
  uploadAttachment: (input: { name: string; mimeType: string; dataBase64: string }) =>
    request<{
      id: string;
      name: string;
      mimeType: string;
      filePath: string;
      sizeBytes: number;
      isImage: boolean;
    }>('/api/attachments/upload', {
      method: 'POST',
      body: JSON.stringify(input)
    }),
  executeBotAction: (input: {
    botId?: string;
    messageId?: string;
    actionId?: string;
    kind: BotActionKind;
    payload: Record<string, unknown>;
  }) =>
    request<{ ok: boolean; resultText: string; taskId?: string; jobId?: string; runId?: string }>(
      '/api/bot/actions/execute',
      {
        method: 'POST',
        body: JSON.stringify(input)
      }
    ),
  listBotJobs: (botId?: string) =>
    request<BotJob[]>(botId ? `/api/bot/jobs?botId=${encodeURIComponent(botId)}` : '/api/bot/jobs'),
  createBotJob: (input: CreateBotJobInput) =>
    request<{ job: BotJob; deduplicated: boolean }>('/api/bot/jobs', {
      method: 'POST',
      body: JSON.stringify(input)
    }),
  retryBotJob: (jobId: string) =>
    request<BotJob>(`/api/bot/jobs/${encodeURIComponent(jobId)}/retry`, { method: 'POST' }),
  cancelBotJob: (jobId: string) =>
    request<{ ok: boolean }>(`/api/bot/jobs/${encodeURIComponent(jobId)}/cancel`, {
      method: 'POST'
    }),
  listBotRuns: (options?: { botId?: string; jobId?: string; limit?: number }) => {
    const params = new URLSearchParams();
    if (options?.botId) params.set('botId', options.botId);
    if (options?.jobId) params.set('jobId', options.jobId);
    if (options?.limit) params.set('limit', String(options.limit));
    const qs = params.toString() ? `?${params.toString()}` : '';
    return request<BotRun[]>(`/api/bot/runs${qs}`);
  },
  listBotInbox: (options?: { botId?: string; status?: BotInboxItem['status'] }) => {
    const params = new URLSearchParams();
    if (options?.botId) params.set('botId', options.botId);
    if (options?.status) params.set('status', options.status);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return request<BotInboxItem[]>(`/api/bot/inbox${qs}`);
  },
  resolveBotInboxItem: (
    id: string,
    input: { optionId?: string; decision?: string; note?: string }
  ) =>
    request<BotInboxItem>(`/api/bot/inbox/${encodeURIComponent(id)}/resolve`, {
      method: 'POST',
      body: JSON.stringify(input)
    }),
  dismissBotInboxItem: (id: string) =>
    request<BotInboxItem>(`/api/bot/inbox/${encodeURIComponent(id)}/dismiss`, { method: 'POST' }),
  listBotTriggers: (botId?: string) =>
    request<BotTrigger[]>(
      botId ? `/api/bot/triggers?botId=${encodeURIComponent(botId)}` : '/api/bot/triggers'
    ),
  runBotPatrol: () =>
    request<{ alertsCreated: number; summary: string }>('/api/bot/patrol', { method: 'POST' }),
  generateBotBriefing: () => request<BotMessage>('/api/bot/briefing', { method: 'POST' }),
  upsertBotMemory: (input: UpsertBotMemoryInput) =>
    request<BotMemoryItem>('/api/bot/memories', { method: 'POST', body: JSON.stringify(input) }),
  deleteBotMemory: (id: string) =>
    request<{ ok: boolean }>(`/api/bot/memories/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  upsertBotPlaybook: (input: UpsertBotPlaybookInput) =>
    request<BotPlaybook>('/api/bot/playbooks', { method: 'POST', body: JSON.stringify(input) }),
  deleteBotPlaybook: (id: string) =>
    request<{ ok: boolean }>(`/api/bot/playbooks/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  runBotPlaybook: (id: string, topic?: string, repoPath?: string) =>
    request<{ playbook: BotPlaybook; tasks: Task[]; summary: string }>(
      `/api/bot/playbooks/${encodeURIComponent(id)}/run`,
      { method: 'POST', body: JSON.stringify({ topic, repoPath }) }
    ),
  testBotIm: (channel: 'telegram' | 'feishu') =>
    request<{ ok: boolean; detail: string }>('/api/bot/im/test', {
      method: 'POST',
      body: JSON.stringify({ channel })
    }),
  getSystemResources: () => phasorClient.getResources(),
  killSystemProcess: (pid: number) => phasorClient.killResourceProcess(pid),
  getRemoteTunnels: () => controlRequest<RemoteAccessOverview>('/api/remote/tunnels'),
  installCloudflared: () =>
    controlRequest<{ status: RemoteTunnelToolStatus; overview: RemoteAccessOverview }>(
      '/api/remote/tunnels/cloudflared/install',
      { method: 'POST', timeoutMs: 240_000 }
    ),
  startCloudflaredTunnel: (options?: {
    mode?: 'quick' | 'named';
    token?: string;
    publicUrl?: string;
  }) =>
    controlRequest<{ status: RemoteTunnelToolStatus; overview: RemoteAccessOverview }>(
      '/api/remote/tunnels/cloudflared/start',
      {
        method: 'POST',
        body: JSON.stringify(options ?? {}),
        timeoutMs: 55_000
      }
    ),
  stopCloudflaredTunnel: () =>
    controlRequest<{ status: RemoteTunnelToolStatus; overview: RemoteAccessOverview }>(
      '/api/remote/tunnels/cloudflared/stop',
      { method: 'POST' }
    ),
  startTailscaleServe: (httpsPort?: number) =>
    controlRequest<{ status: RemoteTunnelToolStatus; overview: RemoteAccessOverview }>(
      '/api/remote/tunnels/tailscale/start',
      { method: 'POST', body: JSON.stringify(httpsPort ? { httpsPort } : {}) }
    ),
  stopTailscaleServe: () =>
    controlRequest<{ status: RemoteTunnelToolStatus; overview: RemoteAccessOverview }>(
      '/api/remote/tunnels/tailscale/stop',
      { method: 'POST' }
    ),
  generateRelaySecret: () =>
    controlRequest<{ deviceId: string; sharedSecret: string }>(
      '/api/remote/relay/generate-secret',
      { method: 'POST' }
    ),
  getVoiceStatus: () => phasorClient.getVoiceStatus(),
  transcribeVoice: (input: VoiceTranscribeInput) => phasorClient.transcribeVoice(input),
  correctVoiceText: (input: VoiceCorrectInput) => phasorClient.correctVoiceText(input),
  getComputerAudit: (limit = 20) =>
    request<{ records: ComputerActionAuditRecord[] }>(`/api/computer/audit?limit=${limit}`),
  getSandboxDesktopStatus: () => request<SandboxDesktopStatus>('/api/computer/sandbox/status'),
  startSandboxDesktop: () =>
    request<SandboxDesktopStatus>('/api/computer/sandbox/start', { method: 'POST' }),
  stopSandboxDesktop: () =>
    request<SandboxDesktopStatus>('/api/computer/sandbox/stop', { method: 'POST' }),
  getTerminalHostStatus: () => request<TerminalHostStatus>('/api/system/terminal-host'),
  listMobileDevices: () => request<{ devices: MobileDeviceRegistration[] }>('/api/mobile/devices'),
  deleteMobileDevice: (deviceId: string) =>
    request<{ ok: boolean }>(`/api/mobile/devices/${encodeURIComponent(deviceId)}`, {
      method: 'DELETE'
    }),
  getBrowserControl: (taskId?: string) =>
    request<{
      active: BrowserControlState | null;
      states: BrowserControlState[];
      activity?: BrowserActivityState | null;
      activities?: BrowserActivityState[];
      pendingOriginApprovals?: BrowserOriginApprovalRequest[];
      bridge: { connected: boolean; rendererConnected: boolean; desktopHostConnected: boolean };
    }>(`/api/browser/control${taskId ? `?taskId=${encodeURIComponent(taskId)}` : ''}`),
  takeBrowserControl: (input: { taskId?: string; tabId?: string; reason?: string }) =>
    request<BrowserControlState>('/api/browser/control/take-over', {
      method: 'POST',
      body: JSON.stringify(input)
    }),
  resumeBrowserControl: (input: { taskId?: string; tabId?: string }) =>
    request<BrowserControlState>('/api/browser/control/resume', {
      method: 'POST',
      body: JSON.stringify(input)
    }),
  getBrowserActivity: (taskId?: string) =>
    request<{
      active: BrowserActivityState | null;
      activities: BrowserActivityState[];
      pendingOriginApprovals: BrowserOriginApprovalRequest[];
    }>(`/api/browser/activity${taskId ? `?taskId=${encodeURIComponent(taskId)}` : ''}`),
  stopBrowserActivity: (input: { taskId?: string }) =>
    request<{ ok: boolean; cancelledRunIds: string[]; activity: BrowserActivityState }>(
      '/api/browser/activity/stop',
      {
        method: 'POST',
        body: JSON.stringify(input)
      }
    ),
  getBrowserTimeline: (taskId?: string, limit = 60) =>
    request<{ count: number; entries: BrowserTimelineEntry[] }>(
      `/api/browser/timeline?limit=${limit}${taskId ? `&taskId=${encodeURIComponent(taskId)}` : ''}`
    ),
  clearBrowserTimeline: (taskId?: string) =>
    request<{ ok: boolean }>(
      `/api/browser/timeline${taskId ? `?taskId=${encodeURIComponent(taskId)}` : ''}`,
      { method: 'DELETE' }
    ),
  decideBrowserOriginApproval: (requestId: string, decision: BrowserOriginApprovalDecision) =>
    request<{ ok: boolean; requestId: string; decision: BrowserOriginApprovalDecision }>(
      `/api/browser/origin-approvals/${encodeURIComponent(requestId)}/decide`,
      {
        method: 'POST',
        body: JSON.stringify({ decision })
      }
    ),
  emulateBrowserViewport: (input: {
    taskId?: string;
    tabId?: string;
    preset?: 'desktop' | 'tablet' | 'mobile';
    colorScheme?: 'light' | 'dark' | 'no-preference';
    reset?: boolean;
  }) =>
    request<Record<string, unknown>>('/api/browser/emulate', {
      method: 'POST',
      body: JSON.stringify(input)
    }),
  listBrowserRecipes: (taskId?: string) =>
    request<{ recipes: BrowserRecipeSummary[]; recentTraceCount: number }>(
      `/api/browser/recipes${taskId ? `?taskId=${encodeURIComponent(taskId)}` : ''}`
    ),
  saveBrowserRecipe: (input: {
    name: string;
    description?: string;
    code?: string;
    variables?: string[];
    fromTrace?: boolean;
    taskId?: string;
  }) =>
    request<BrowserRecipeSummary>('/api/browser/recipes', {
      method: 'POST',
      body: JSON.stringify(input)
    }),
  runBrowserRecipe: (input: {
    name: string;
    taskId?: string;
    tabId?: string;
    vars?: Record<string, unknown>;
    timeoutMs?: number;
  }) =>
    request<Record<string, unknown>>('/api/browser/recipes/run', {
      method: 'POST',
      body: JSON.stringify(input)
    }),
  listArenas: () => request<{ arenas: ArenaSession[] }>('/api/arenas'),
  createArena: (input: CreateArenaInput) =>
    request<ArenaSession>('/api/arenas', {
      method: 'POST',
      body: JSON.stringify(input)
    }),
  getArena: (id: string, includeDiff = true) =>
    request<ArenaSession>(`/api/arenas/${encodeURIComponent(id)}?diff=${includeDiff ? '1' : '0'}`),
  runArenaTests: (id: string, taskId?: string) =>
    request<ArenaSession>(`/api/arenas/${encodeURIComponent(id)}/test`, {
      method: 'POST',
      body: JSON.stringify(taskId ? { taskId } : {})
    }),
  adoptArenaWinner: (id: string, input: AdoptArenaWinnerInput) =>
    request<AdoptArenaWinnerResponse>(`/api/arenas/${encodeURIComponent(id)}/adopt`, {
      method: 'POST',
      body: JSON.stringify(input)
    }),
  deleteArena: (id: string) =>
    request<{ ok: boolean }>(`/api/arenas/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),
  draftTaskPr: (taskId: string) =>
    request<PrDraftResponse>(`/api/tasks/${encodeURIComponent(taskId)}/pr/draft`, {
      method: 'POST'
    }),
  createTaskPr: (taskId: string, input: CreatePrInput) =>
    request<CreatePrResponse>(`/api/tasks/${encodeURIComponent(taskId)}/pr/create`, {
      method: 'POST',
      body: JSON.stringify(input)
    }),
  getTaskPrStatus: (taskId: string) =>
    request<PrStatusResponse>(`/api/tasks/${encodeURIComponent(taskId)}/pr/status`),
  fixTaskPrCi: (taskId: string, input?: FixPrCiInput) =>
    request<FixPrCiResponse>(`/api/tasks/${encodeURIComponent(taskId)}/pr/fix-ci`, {
      method: 'POST',
      body: JSON.stringify(input ?? {})
    })
};

export async function openExternalBrowserUrl(url: string): Promise<boolean> {
  if (!/^https?:\/\//i.test(url)) return false;
  if (window.phasorDesktop?.openExternal) {
    try {
      return await window.phasorDesktop.openExternal(url);
    } catch {
      // Fall through to daemon/browser fallback
    }
  }
  try {
    const res = await api.openExternalUrl(url);
    if (res.ok) return true;
  } catch {
    // Fall back to window.open for remote browser clients
  }
  try {
    const opened = window.open(url, '_blank', 'noopener,noreferrer');
    return Boolean(opened);
  } catch {
    return false;
  }
}

export async function pickLocalFolder(
  initialPath?: string
): Promise<{ path: string | null; fallbackToBrowserModal: boolean }> {
  // When targeting a remote WSL/SSH daemon, browse the remote filesystem instead of local Electron dialog
  if (isRemoteTargetActive()) {
    return { path: null, fallbackToBrowserModal: true };
  }
  if (window.phasorDesktop?.selectFolder) {
    const chosen = await window.phasorDesktop.selectFolder(initialPath);
    return { path: chosen, fallbackToBrowserModal: false };
  }
  try {
    const res = await api.pickNativeFolder(initialPath);
    if (!res.supported) {
      return { path: null, fallbackToBrowserModal: true };
    }
    return { path: res.path, fallbackToBrowserModal: false };
  } catch {
    return { path: null, fallbackToBrowserModal: true };
  }
}

export function connectWs(
  onEvent: (evt: WsEvent) => void,
  onStatus: (connected: boolean) => void,
  onReconnect?: () => void
): () => void {
  const wsClient = new PhasorWsClient({
    getUrl: () => getWsUrl(),
    resolveUrl: () => phasorClient.getWsUrlWithTicket('/ws'),
    minReconnectDelayMs: 1000,
    maxReconnectDelayMs: 12_000,
    onEvent,
    onStatusChange: (status) => onStatus(status === 'connected'),
    onReconnect: () => onReconnect?.()
  });

  wsClient.start();

  const handleWake = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    wsClient.reconnectNow();
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('online', handleWake);
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleWake);
  }

  return () => {
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', handleWake);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleWake);
    }
    wsClient.stop();
  };
}
