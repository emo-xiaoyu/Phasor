import { execFile, execFileSync, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  type AdapterNativeCommand,
  type AdapterProviderConfig,
  type AgentLoginController,
  CUSTOM_ACP_AGENT_PRESETS,
  buildLocalTokenPlanBalance,
  checkAgentLatestVersion,
  compactAntigravityConversation,
  detectAgents,
  detectAgentsLive,
  disposeAcpSessionPool,
  enrichBalanceWithConfiguredTier,
  extractPiEnvProviders,
  getAdapter,
  getAgentLifecycleMeta,
  getCachedAgents,
  getDetectedSystemProxy,
  getIsolatedSlotDirIfOwned,
  hasSecretEnvKey,
  inferModelContextWindowTokens,
  inferProviderModelSpec,
  parseTokenSpecCount,
  inspectQuotaProfileAuth,
  invalidateAntigravityProbeCache,
  normalizeAnthropicSdkBaseUrl,
  normalizeOpenAiBaseUrl,
  probeAcpAgent,
  probeApiBalance,
  provisionIsolatedAccountSlot,
  redeemOfficialQuotaResetCard,
  runAgentInstall,
  setCustomCommandPaths,
  setDiscoveryCacheFile,
  setRuntimeProxySettings,
  startAgentLoginFlow,
  syncCustomAcpAgents
} from '@phasor/adapters';
import {
  buildAgentSwitchContextPrompt,
  buildForkPrompt,
  buildHandoverPrompt,
  applyGitHunk,
  type GitHunkAction,
  captureGitDiff,
  captureGitDiffAsync,
  collectAgentSwitchContextNodes,
  commitWorktreeChanges,
  commitWorktreeChangesAsync,
  EventTreeStore,
  listGitChangedFiles,
  listRepoGitBranches,
  mergeWorktreeIntoBranch,
  PhasorStore,
  provisionWorktree,
  removeWorktree
} from '@phasor/core';
import {
  BuiltinAgentIdSchema,
  classifyAgentError,
  getSlashCommandsForAgent,
  resolveSlashCommandFromList,
  type AgentSlashCommand,
  type ExecuteSlashCommandInput,
  type ExecuteSlashCommandResult,
  type ResolveUserQuestionInput,
  type UserQuestionItem,
  type UserQuestionRequest
} from '@phasor/protocol';
import type {
  AccountBalanceInfo,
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
  BotChatInput,
  BotGroup,
  BotInboundEvent,
  BotInboundEventSource,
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
  CreateBotGroupInput,
  CreateBotJobInput,
  CreateBotProfileInput,
  ResolveBotInboxItemInput,
  UpdateBotGroupInput,
  UpdateBotProfileInput,
  UpsertBotSkillInput,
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
  MergeWorktreeInput,
  MergeWorktreeResult,
  BuiltinSkillId,
  BuiltinSkillsStatusResponse,
  OrchestrationStatusResponse,
  PhasorSettings,
  PickFolderResponse,
  ProviderBalanceSnapshot,
  ProviderModelSpec,
  ProviderProtocol,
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
  TaskSubagentTracesResponse,
  TestProviderInput,
  TestProviderResult,
  UnifiedProvider,
  UpdateTaskInput,
  UpsertBotMemoryInput,
  UpsertBotPlaybookInput,
  UpsertSpecialistInput,
  UsageAnalyticsResponse,
  UsageTimeRange,
  WebFetchResponse,
  WebSearchProvider,
  WebSearchResponse,
  WebhookEventType,
  WorktreeInfo,
  WsEvent,
  WslDistroInfo
} from '@phasor/protocol';
import { resolveProviderEndpointForAgent } from '@phasor/protocol';
import { PhasorBotController } from './bot.js';
import { DaemonLogger } from './logger.js';
import { computeUsageAnalytics } from './services/analytics.js';
import { inspectDatabaseFile, type DatabaseInspectResult } from './services/db-inspector.js';
import {
  clampLoopMaxRounds,
  type DelegationMode,
  type DelegationSelectionSource,
  type DelegationStepInput,
  detectExplicitDelegationMode,
  evaluateLoopCriticVerdict,
  type LoopCriticVerdict,
  normalizeDelegationPlan
} from './services/delegation-plan.js';
import {
  type BrowserCommandAction,
  type BrowserConsoleEntry,
  BrowserBridgeManager,
  validateBrowserUrl
} from './services/browser-bridge.js';
import {
  BrowserRecipeStore,
  generateRecipeScriptFromTrace
} from './services/browser-recipes.js';
import { runBrowserScript } from './services/browser-script-runner.js';
import {
  buildBuiltinSkillGuide,
  buildWorkbenchSkillStub,
  inspectAllBuiltinSkills,
  installBuiltinSkills,
  syncInstalledBuiltinSkills,
  syncWorkbenchSkillToAllAgents
} from './services/builtin-skills.js';
import {
  ComputerUseManager,
  recommendComputerUseLayer
} from './services/computer-use/index.js';
import { MobileDeviceRegistry, MobilePushDispatcher } from './services/mobile-push.js';
import { SandboxDesktopManager } from './services/sandbox-desktop.js';
import {
  buildOrchestrationGuide,
  inspectOrchestrationStatus,
  installOrchestrationSkills
} from './services/orchestration.js';
import { collectTaskSubagentTraces } from './services/subagent-trace.js';
import { runUnifiedWebFetch, runUnifiedWebSearch } from './services/web-search.js';
import {
  type BuiltinMcpTargetStatus,
  createPhasorSkill,
  deletePhasorSkill,
  discoverLocalMcpServers,
  discoverLocalSkills,
  dispatchWebhookPayload,
  getLanInterfaces,
  inspectBuiltinMcpTargets,
  listWslDistros,
  probeMcpServer,
  readSkillMarkdown,
  syncBuiltinMcpToTargets,
  syncCustomMcpToLocal,
  testSshHost
} from './extensions.js';
import {
  listLocalDirectories as listLocalDirectoriesImpl,
  pickLocalFolderDialog as pickLocalFolderDialogImpl
} from './services/fs-service.js';
import { matchSpecialistMention, SPECIALIST_PRESETS } from './specialists.js';

type EventListener = (evt: WsEvent) => void;

const GENERIC_LEADING_MENTION_REGEX = /^@([a-z0-9][a-z0-9_-]*)\b\s*/i;

function normalizeMentionAlias(raw: string): string {
  const lower = raw.toLowerCase();
  if (lower === 'agy') return 'antigravity';
  if (lower === 'cbc') return 'codebuddy';
  if (lower === 'wb' || lower === 'workbuddy-desktop') return 'workbuddy';
  if (lower === 'grok-cli' || lower === 'xai') return 'grok';
  return lower;
}

function matchLeadingAgentMention(
  text: string,
  knownAgentIds: Set<string>
): { rawMention: string; agentId: AgentId; remainder: string } | null {
  const m = text.match(GENERIC_LEADING_MENTION_REGEX);
  if (!m) return null;
  const rawMention = m[1].toLowerCase();
  const normalized = normalizeMentionAlias(rawMention);
  if (!knownAgentIds.has(normalized) && !knownAgentIds.has(rawMention)) {
    return null;
  }
  return {
    rawMention,
    agentId: normalized as AgentId,
    remainder: text.slice(m[0].length).trim()
  };
}

function looksLikeSubstantiveReport(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (/^#{1,4}\s+\S/m.test(trimmed)) return true;
  const listLines = trimmed.match(/^(?:\d+\.\s+|[-*]\s+)\S/gm);
  if (listLines && listLines.length >= 2) return true;
  if (trimmed.length >= 400) return true;
  return false;
}

function capDelegationReportText(combined: string, maxChars: number): string {
  if (!combined) return '';
  if (combined.length <= maxChars) return combined;
  const headBudget = Math.floor(maxChars * 0.72);
  const tailBudget = Math.max(800, maxChars - headBudget - 120);
  const omitted = combined.length - headBudget - tailBudget;
  return `${combined.slice(0, headBudget).trimEnd()}\n\n…(中间省略 ${omitted} 字符，可在「详情」抽屉查看完整输出)…\n\n${combined.slice(combined.length - tailBudget).trimStart()}`;
}

/**
 * Extracts the final deliverable conclusion of a delegated run, omitting intermediate
 * step-by-step progress narrations emitted between tool calls (e.g. "Let me read...",
 * "我先来了解..."). If the worker emitted a full structured report right before a final
 * verification tool call and then only wrote a brief closing confirmation afterwards,
 * both the substantive report and closing note are preserved.
 */
export function collectDelegationRunReport(runNodes: EventNode[], maxChars = 24_000): string {
  const indexedMsgs: Array<{ idx: number; text: string }> = [];
  let lastToolIdx = -1;

  for (let i = 0; i < runNodes.length; i++) {
    const node = runNodes[i];
    if (node.type === 'tool_call' || node.type === 'tool_result') {
      lastToolIdx = i;
      continue;
    }
    if (node.type === 'message') {
      const text = node.content.trim();
      if (!text) continue;
      if (indexedMsgs.length > 0 && indexedMsgs[indexedMsgs.length - 1].text === text) continue;
      indexedMsgs.push({ idx: i, text });
    }
  }

  if (indexedMsgs.length === 0) return '';
  if (indexedMsgs.length === 1) return capDelegationReportText(indexedMsgs[0].text, maxChars);

  const postToolMsgs = indexedMsgs.filter((m) => m.idx > lastToolIdx).map((m) => m.text);
  const preToolMsgs = indexedMsgs.filter((m) => m.idx <= lastToolIdx).map((m) => m.text);

  if (postToolMsgs.length > 0) {
    const finalTail = postToolMsgs.join('\n\n').trim();
    // If post-tool reply is only a short closing confirmation (e.g. "报告已完整输出，工作区干净"),
    // rescue the last substantive report produced right before the final verification tool call.
    if (finalTail.length < 280 && !looksLikeSubstantiveReport(finalTail) && preToolMsgs.length > 0) {
      const prevSubstantive = [...preToolMsgs]
        .reverse()
        .find((m) => looksLikeSubstantiveReport(m));
      if (prevSubstantive && prevSubstantive !== finalTail) {
        return capDelegationReportText(`${prevSubstantive}\n\n${finalTail}`, maxChars);
      }
    }
    return capDelegationReportText(finalTail, maxChars);
  }

  // Fallback when run ended on a tool call without a trailing message: pick last substantive message or last message
  const lastSubstantive = [...preToolMsgs].reverse().find((m) => looksLikeSubstantiveReport(m));
  return capDelegationReportText(lastSubstantive ?? preToolMsgs[preToolMsgs.length - 1], maxChars);
}

const INLINE_PREVIEW_INTENT_RE =
  /(展示|预览|演示|动效|动画|交互|原型|方案对比|卡片|效果图|界面方案|画给我看|画出来|可视化|在这个页面|直接看|直接展示|做几个方案|组件|页面|弹窗|表单|仪表盘|流程图|架构图|图表|接口文档|\b(preview|mockup|prototype|interactive|widget|visuali[sz]e|showcase|animation|interactive\s+demo|visual\s+demo|ui\s+demo|compare\s+designs?|render\s+inline|show\s+(?:me\s+)?inline|react|jsx|tsx|component|dashboard|diagram|flowchart|chart|openapi|swagger)\b)/i;

export const PHASOR_INLINE_PREVIEW_HINT = `[Phasor Inline Preview]
You are running inside Phasor chat, which natively renders fenced \`\`\`html-preview, \`\`\`tsx-preview / \`\`\`jsx-preview (offline React + Tailwind sandbox), \`\`\`openapi / \`\`\`swagger (interactive API docs), \`\`\`mermaid, and \`\`\`svg blocks directly in the conversation, as well as local workspace documents (\`.xlsx\`/\`.xls\`, \`.docx\`, \`.pptx\`, \`.pdf\`, \`.csv\`/\`.tsv\`) and media (\`.png\`/\`.mp4\`/\`.mp3\`) via standard Markdown \`![caption](relative/path)\` (supported identically for ALL agents).
Rules when the user asks to visually preview, animate, demonstrate, build a UI/component prototype, document an API, or compare design variants directly on this page:
1. Do at most 2-3 quick read-only checks for brand colors/motifs (NEVER write Python scripts to crop/grid-measure PNG pixels).
2. Keep reasoning VERY BRIEF (< 500 words). NEVER draft or rehearse HTML/CSS/SVG/JS/JSX code inside thinking — write the code directly in your final response so output tokens are not spent in thinking.
3. For local Excel/Word/PowerPoint/PDF/CSV files generated in the workspace, simply embed \`![Title](relative/path.xlsx)\` (or \`.docx\`/\`.pptx\`/\`.pdf\`/\`.csv\`) so Phasor renders its native interactive viewer directly in chat; otherwise output ONE concise, self-contained fenced block directly in your reply: \`\`\`html-preview (~150-300 lines, pure HTML + inline <style> + inline <script>/<svg>, zero external CDN links), OR \`\`\`tsx-preview / \`\`\`jsx-preview (self-contained default-exported React component using hooks & Tailwind classes, zero external imports), OR \`\`\`openapi / \`\`\`mermaid / \`\`\`svg as appropriate. Do NOT return external cloud preview URLs or only save a local .html/.gif file and tell the user to open it externally.`;

export const PHASOR_WORKER_SUBTOPIC_HINT = `[Phasor Worker Sub-Topic]
You are executing inside a dispatched Phasor worker sub-topic (PHASOR_PARENT_TASK_ID is set).
Rules:
1. Complete your assigned task directly for your own agent role and reply concisely in this sub-topic; Phasor will automatically deliver your reply back to the parent coordinator.
2. Do NOT call phasor_delegate_agents, phasor_spawn_worker, or internal subagent/supervisor tools (e.g. invoke_subagent, subagent_supervisor) just because your prompt mentions the parent coordinator or sibling agents — unless your assigned task explicitly instructs you to spawn nested sub-delegations.`;

export function shouldInjectInlinePreviewHint(prompt: string): boolean {
  const trimmed = prompt.trim();
  if (!trimmed || trimmed.startsWith('/')) return false;
  return INLINE_PREVIEW_INTENT_RE.test(trimmed);
}

const NAMED_ENGINE_PATTERNS: Array<{ id: string; re: RegExp }> = [
  { id: 'claude', re: /(?<![a-zA-Z0-9_-])claude(?:\s*code)?(?![a-zA-Z0-9_-])/i },
  { id: 'codex', re: /(?<![a-zA-Z0-9_-])codex(?:\s*cli)?(?![a-zA-Z0-9_-])/i },
  { id: 'dsh', re: /(?<![a-zA-Z0-9_-])dsh(?![a-zA-Z0-9_-])/i },
  { id: 'omp', re: /(?<![a-zA-Z0-9_-])omp(?![a-zA-Z0-9_-])/i },
  { id: 'workbuddy', re: /(?<![a-zA-Z0-9_-])workbuddy(?![a-zA-Z0-9_-])/i },
  { id: 'codebuddy', re: /(?<![a-zA-Z0-9_-])codebuddy(?![a-zA-Z0-9_-])/i },
  { id: 'antigravity', re: /(?<![a-zA-Z0-9_-])(?:antigravity|agy)(?![a-zA-Z0-9_-])/i },
  { id: 'gemini', re: /(?<![a-zA-Z0-9_-])gemini(?:\s*cli)?(?![a-zA-Z0-9_-])/i },
  { id: 'opencode', re: /(?<![a-zA-Z0-9_-])opencode(?![a-zA-Z0-9_-])/i },
  { id: 'grok', re: /(?<![a-zA-Z0-9_-])grok(?:\s*cli)?(?![a-zA-Z0-9_-])/i },
  {
    id: 'pi',
    re: /(?:@pi(?![a-zA-Z0-9_-])|(?:让|交给|派|调用|委派|叫|请|和|跟|与)\s*pi(?![a-zA-Z0-9_-])|(?<![a-zA-Z0-9_-])pi\s*(?:cli|审|写|查|改|跑|看|来|做|汇总|审查|复审))/i
  }
];

const GENERIC_SUBAGENT_INTENT_RE = /(子代理|子智能体|\bsub-?agents?\b)/i;
const EXPLICIT_SUBTOPIC_INTENT_RE = /(子主题|\bsub-?topics?\b)/i;

export function buildDelegationRoutingHint(prompt: string, currentAgentId: AgentId): string | null {
  const trimmed = prompt.trim();
  if (!trimmed || trimmed.startsWith('/')) return null;
  if (EXPLICIT_SUBTOPIC_INTENT_RE.test(trimmed)) return null;

  const mentionedOtherAgents: string[] = [];
  for (const entry of NAMED_ENGINE_PATTERNS) {
    if (entry.id === currentAgentId) continue;
    if (entry.re.test(trimmed)) {
      mentionedOtherAgents.push(entry.id);
    }
  }

  if (mentionedOtherAgents.length > 0) {
    return `[Phasor Routing Rule — Cross-Engine Inline Delegation]
The user explicitly named other Phasor agents (${mentionedOtherAgents.join(', ')}). You MUST dispatch them via MCP \`phasor_delegate_agents\` in ONE single call (choose \`mode: "parallel" | "pipeline" | "dag" | "loop"\` to match the user's instruction). NEVER simulate or roleplay named external agents using your native internal subagent tools (\`Agent\`, \`Task\`, \`invoke_subagent\`).`;
  }

  if (GENERIC_SUBAGENT_INTENT_RE.test(trimmed)) {
    return `[Phasor Routing Rule — Native Internal Subagents]
The user asked for generic subagents without naming any other external Phasor engine. Use your own native internal subagent tool (\`Task\`, \`Agent\`, \`invoke_subagent\`, etc.) directly — do NOT call \`phasor_delegate_agents\` to summon other external engines.`;
  }

  return null;
}

interface PendingApprovalEntry {
  request: ApprovalRequest;
  resolve: (result: { approved: boolean; optionId?: string; rememberAlways?: boolean }) => void;
}

interface PendingQuestionEntry {
  request: UserQuestionRequest;
  resolve: (result: { answers: Record<string, string[]>; cancelled: boolean }) => void;
}

export class PhasorRuntime {
  private readonly store: PhasorStore;
  private readonly trees: EventTreeStore;
  private readonly worktreesRoot: string;
  private readonly listeners = new Set<EventListener>();
  private readonly activeControllers = new Map<string, AbortController>();
  private readonly pendingApprovals = new Map<string, PendingApprovalEntry>();
  private readonly pendingQuestions = new Map<string, PendingQuestionEntry>();
  private readonly alwaysAllowedTools = new Map<string, Set<string>>();
  private readonly inFlightNodes = new Map<string, EventNode>();
  private readonly boardTriggerCooldown = new Map<string, number>();
  private readonly queuedRuns = new Map<string, StartRunInput[]>();
  private readonly autoReportWorkers = new Map<string, { wakeParent: boolean }>();
  private readonly pendingWorkerSynthesisParents = new Set<string>();
  private readonly autoArchiveTimers = new Map<string, NodeJS.Timeout>();
  private readonly pendingDeltas = new Map<
    string,
    { taskId: string; runId: string; nodeId: string; delta: string }
  >();
  private deltaFlushTimer: ReturnType<typeof setTimeout> | null = null;
  private boundPort: number | null = null;
  private disposed = false;

  setBoundPort(port: number): void {
    this.boundPort = port;
  }
  private readonly delegationBatches = new Map<
    string,
    {
      batchId: string;
      taskId: string;
      masterAgentId: AgentId;
      originalPrompt: string;
      mode: DelegationMode;
      rationale?: string;
      selectionSource?: DelegationSelectionSource;
      loopCurrentRound?: number;
      loopMaxRounds?: number;
      loopTemplateSteps?: DelegationStepInput[];
      callerRunId?: string | null;
      readyForSynthesis?: boolean;
      remainingSteps: Array<{
        stepId: string;
        rawMention: string;
        body: string;
        stepIndex: number;
        stageIndex: number;
        dependsOnStepIds: string[];
        dependsOnStepNumbers: number[];
        queuedRunId: string;
        queuedNodeId: string;
        model?: string | null;
        capability?: 'readOnly' | 'write';
        ref?: string;
        loopRound?: number;
        loopMaxRounds?: number;
        loopRole?: 'worker' | 'critic';
      }>;
      stepRunIdByStepId: Map<string, string>;
      stepIdByRunId: Map<string, string>;
      completedOrSkippedStepIds: Set<string>;
      pendingRunIds: Set<string>;
      skippedRunIds: Set<string>;
      results: Array<{
        runId: string;
        stepId?: string;
        stepIndex?: number;
        loopRound?: number;
        loopRole?: 'worker' | 'critic';
        loopVerdict?: LoopCriticVerdict;
        agentId: AgentId;
        model?: string | null;
        specialist?: unknown;
        prompt: string;
        status: string;
        summary: string;
        durationMs?: number;
        stepCount?: number;
        ref?: string;
        emittedResultNode?: boolean;
      }>;
    }
  >();
  private readonly runToDelegationBatch = new Map<string, string>();
  private readonly delegationPriorContextByRunId = new Map<string, string>();
  private readonly pendingDelegationPlans = new Map<
    string,
    {
      taskId: string;
      masterAgentId: AgentId;
      originalPrompt: string;
      explicitMode: DelegationMode | null;
      fallbackMode: DelegationMode;
      fallbackSteps: DelegationStepInput[];
    }
  >();
  private readonly installJobs = new Map<string, { job: AgentInstallJob; controller: AbortController }>();
  private readonly loginSessions = new Map<
    string,
    { session: AgentLoginSession; controller: AgentLoginController }
  >();
  private readonly nativeCommandsByAgent = new Map<AgentId, AdapterNativeCommand[]>();
  private readonly workspaceFilesCache = new Map<
    string,
    { rootDir: string; files: string[]; expiresAt: number }
  >();
  private readonly logger: DaemonLogger;
  private readonly startedAtMs = Date.now();
  private readonly bot: PhasorBotController;
  private refreshTimer: ReturnType<typeof setInterval> | null = null;
  private startupTimer: ReturnType<typeof setTimeout> | null = null;
  private updateCheckTimer: ReturnType<typeof setInterval> | null = null;
  readonly browserBridge: BrowserBridgeManager;
  readonly browserRecipes: BrowserRecipeStore;
  readonly computerUse: ComputerUseManager;
  readonly mobileDevices: MobileDeviceRegistry;
  readonly mobilePush: MobilePushDispatcher;
  readonly sandboxDesktop: SandboxDesktopManager;

  constructor(private readonly dataDir: string) {
    this.logger = new DaemonLogger(dataDir);
    this.store = new PhasorStore(dataDir);
    this.trees = new EventTreeStore(dataDir);
    this.browserBridge = new BrowserBridgeManager(dataDir);
    this.browserBridge.onControlChanged = (state) => {
      this.broadcast({ event: 'browser.control_changed', payload: state });
    };
    this.browserRecipes = new BrowserRecipeStore(dataDir);
    this.computerUse = new ComputerUseManager(dataDir);
    this.mobileDevices = new MobileDeviceRegistry(dataDir);
    this.mobilePush = new MobilePushDispatcher(this.mobileDevices);
    this.sandboxDesktop = new SandboxDesktopManager();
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
      void this.detectAgents(true, { allowAntigravityCliProbe: true })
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
      // Refresh all live quotas every 60s (Antigravity probe is serialized by agyProbeInFlight)
      void this.detectAgents(true, { allowAntigravityCliProbe: true })
        .then((list) => this.broadcast({ event: 'agents.updated', payload: list }))
        .catch(() => {});
    }, 60_000);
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
    this.logger.log(level, scope, message);
  }

  dispose(): void {
    this.disposed = true;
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
    for (const controller of this.activeControllers.values()) {
      try {
        controller.abort();
      } catch {
        // Ignore abort error
      }
    }
    this.activeControllers.clear();
    for (const timer of this.autoArchiveTimers.values()) {
      clearTimeout(timer);
    }
    this.autoArchiveTimers.clear();
    if (this.deltaFlushTimer) {
      clearTimeout(this.deltaFlushTimer);
      this.deltaFlushTimer = null;
    }
    for (const [qId, entry] of this.pendingQuestions.entries()) {
      this.pendingQuestions.delete(qId);
      entry.resolve({ answers: {}, cancelled: true });
    }
    for (const [aId, entry] of this.pendingApprovals.entries()) {
      this.pendingApprovals.delete(aId);
      entry.resolve({ approved: false });
    }
    disposeAcpSessionPool();
    this.browserBridge.dispose();
    this.computerUse.dispose();
    this.bot.dispose();
    this.workspaceFilesCache.clear();
    this.store.dispose();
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
        defaultExecutionMode: claudeCfg?.defaultExecutionMode ?? 'full-auto'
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

  async redeemAgentQuotaResetCard(agentId: AgentId) {
    const profiles = this.store.listQuotaProfiles().filter((p) => p.agentId === agentId);
    const activeProfile = profiles.find((p) => p.isDefault) ?? profiles[0];
    const envOverrides = activeProfile?.envOverrides ?? {};
    const result = await redeemOfficialQuotaResetCard(agentId, envOverrides);
    if (result.ok) {
      try {
        await this.detectAgents(true);
      } catch {
        // Best-effort refresh after successful reset
      }
    }
    return result;
  }

  async detectAgents(
    forceRefresh = false,
    opts?: { allowAntigravityCliProbe?: boolean }
  ): Promise<AgentDetection[]> {
    const customPaths: Partial<Record<string, string | null>> = {};
    for (const [id, cfg] of Object.entries(this.store.getSettings().engines)) {
      if (cfg.customCommandPath) {
        customPaths[id] = cfg.customCommandPath;
      }
    }
    setCustomCommandPaths(customPaths);

    const activeEnvByAgent: Partial<Record<AgentId, Record<string, string>>> = {};
    const allProfileEnvsByAgent: Partial<Record<AgentId, Array<Record<string, string>>>> = {};
    for (const prof of this.store.listQuotaProfiles()) {
      const env = prof.envOverrides ?? {};
      if (Object.keys(env).length > 0) {
        if (prof.isDefault) {
          activeEnvByAgent[prof.agentId] = env;
        }
        const list = allProfileEnvsByAgent[prof.agentId] ?? [];
        list.push(env);
        allProfileEnvsByAgent[prof.agentId] = list;
      }
    }

    const dismissedIds = this.store.getSettings().accounts?.dismissedAccountIds ?? [];
    const live = await detectAgentsLive({
      forceRefresh,
      allowAntigravityCliProbe: Boolean(opts?.allowAntigravityCliProbe),
      activeEnvByAgent,
      allProfileEnvsByAgent,
      dismissedAccountIds: dismissedIds
    });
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

    const dismissedAccountIds = new Set(this.store.getSettings().accounts?.dismissedAccountIds ?? []);

    for (const agent of live) {
      const profiles = this.store.listQuotaProfiles();
      const def = profiles.find((p) => p.agentId === agent.id && p.isDefault);
      const activeAccount = agent.accounts.find((a) => a.isActive) ?? agent.accounts[0];

      if (def) {
        const patch: Partial<QuotaProfile> = {};
        const defInspected = inspectQuotaProfileAuth(def, agent);
        if (activeAccount && genericDefaults.has(def.name)) {
          patch.name = activeAccount.label;
          if (Object.keys(def.envOverrides ?? {}).length === 0 && Object.keys(activeAccount.envOverrides ?? {}).length > 0) {
            patch.envOverrides = activeAccount.envOverrides;
          }
        }
        // Only fill accountEmail when missing or when verified directly from this profile's own isolated slot;
        // never overwrite one account's email with another account's local-default email.
        const verifiedEmail = defInspected.isolatedSlot
          ? defInspected.accountEmail
          : !def.accountEmail
            ? activeAccount?.email ?? null
            : null;
        if (verifiedEmail && def.accountEmail !== verifiedEmail) {
          patch.accountEmail = verifiedEmail;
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
        if (agent.balanceInfo) {
          patch.balanceInfo = agent.balanceInfo;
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

      // Auto-register or enrich any additional discovered local accounts as QuotaProfiles,
      // respecting user-deleted accounts and avoiding duplicate email cards.
      for (const acct of agent.accounts) {
        if (acct.id === activeAccount?.id && def) continue;
        if (dismissedAccountIds.has(acct.id)) continue;
        const existing = this.store.getQuotaProfile(acct.id);
        if (!existing) {
          const sameEmailExists =
            acct.email &&
            profiles.some(
              (p) =>
                p.agentId === agent.id &&
                p.accountEmail?.toLowerCase() === acct.email!.toLowerCase()
            );
          if (sameEmailExists) continue;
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

    // Probe live balances for API-key accounts (e.g. non-default dsh or Pi vendor keys)
    void this.refreshApiKeyProfileBalances(forceRefresh).catch(() => {});

    return live;
  }

  private async probeSingleProfileBalance(
    profile: QuotaProfile,
    forceRefresh = false
  ): Promise<AccountBalanceInfo | null> {
    const env = profile.envOverrides ?? {};
    if (profile.agentId === 'dsh') {
      const apiKey = env.DEEPSEEK_API_KEY?.trim() || env.OPENAI_API_KEY?.trim() || '';
      if (!apiKey) return null;
      return probeApiBalance({
        apiKey,
        baseUrl: env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com',
        providerHint: 'deepseek',
        forceRefresh
      });
    }
    if (profile.agentId === 'pi' || profile.agentId === 'omp') {
      const piProvs = extractPiEnvProviders(env);
      const primary = piProvs[0];
      if (!primary?.apiKey) return null;
      return probeApiBalance({
        apiKey: primary.apiKey,
        baseUrl: primary.baseUrlHint,
        providerHint: primary.providerId,
        forceRefresh
      });
    }
    return null;
  }

  async refreshApiKeyProfileBalances(forceRefresh = false): Promise<void> {
    const targets = this.store
      .listQuotaProfiles()
      .filter((p) => p.agentId === 'dsh' || p.agentId === 'pi' || p.agentId === 'omp');
    await Promise.all(
      targets.map(async (profile) => {
        const balance = await this.probeSingleProfileBalance(profile, forceRefresh);
        if (!balance) return;
        const patch: Partial<QuotaProfile> = { balanceInfo: balance };
        if (balance.quotaWindowPrimary) {
          patch.window5hRemainingPercent = Math.max(
            0,
            Math.round(100 - balance.quotaWindowPrimary.usedPercent)
          );
          patch.window5hResetsAt = balance.quotaWindowPrimary.resetsAt ?? null;
          patch.quotaUsedPercent = balance.quotaWindowPrimary.usedPercent;
        }
        if (balance.quotaWindowSecondary) {
          patch.windowWeeklyRemainingPercent = Math.max(
            0,
            Math.round(100 - balance.quotaWindowSecondary.usedPercent)
          );
          patch.windowWeeklyResetsAt = balance.quotaWindowSecondary.resetsAt ?? null;
        }
        this.updateQuotaProfile(profile.id, patch);
      })
    );
  }

  async probeProviderBalances(forceRefresh = false): Promise<ProviderBalanceSnapshot[]> {
    const providers = (this.store.getSettings().providers ?? []).filter(
      (p) => p.enabled && Boolean(p.apiKey?.trim())
    );
    const nowMs = Date.now();
    const cutoff5h = nowMs - 5 * 3600 * 1000;
    const cutoffWeekly = nowMs - 7 * 24 * 3600 * 1000;
    const cutoffMonthly = nowMs - 30 * 24 * 3600 * 1000;
    const allRuns = this.store.listRuns();

    const computeLocalUsage = (provId: string, unit: 'requests' | 'prompts' | 'tokens') => {
      const targetProfileId = `provider:${provId}`;
      let used5h = 0;
      let usedWeekly = 0;
      let usedMonthly = 0;
      for (const r of allRuns) {
        if (r.profileId !== targetProfileId) continue;
        const ts = Date.parse(r.startedAt);
        if (!Number.isFinite(ts) || ts < cutoffMonthly) continue;
        const weight =
          unit === 'tokens'
            ? Math.max(0, (r.inputTokens ?? 0) + (r.outputTokens ?? 0))
            : 1;
        usedMonthly += weight;
        if (ts >= cutoffWeekly) usedWeekly += weight;
        if (ts >= cutoff5h) used5h += weight;
      }
      return { used5h, usedWeekly, usedMonthly };
    };

    const settled = await Promise.all(
      providers.map(async (prov): Promise<ProviderBalanceSnapshot | null> => {
        const live = await probeApiBalance({
          apiKey: prov.apiKey,
          baseUrl: prov.baseUrl,
          providerHint: prov.presetId || prov.name,
          newApiQuotaCheck: prov.newApiQuotaCheck,
          forceRefresh
        });
        if (live && !live.error) {
          const enriched = enrichBalanceWithConfiguredTier(live, {
            presetId: prov.presetId,
            tierId: prov.tokenPlanTier || null,
            unit: prov.tokenPlanUnit,
            limit5h: prov.tokenPlanLimit5h,
            limitWeekly: prov.tokenPlanLimitWeekly,
            limitMonthly: prov.tokenPlanLimitMonthly
          });
          return { providerId: prov.id, balance: enriched };
        }

        // Fall back to local rolling-window usage against the provider's Token Plan tier limits
        const unit = prov.tokenPlanUnit ?? 'requests';
        const local = computeLocalUsage(prov.id, unit);
        const estimated = buildLocalTokenPlanBalance({
          presetId: prov.presetId,
          planName: prov.name,
          tierId: prov.tokenPlanTier || null,
          unit,
          limit5h: prov.tokenPlanLimit5h,
          limitWeekly: prov.tokenPlanLimitWeekly,
          limitMonthly: prov.tokenPlanLimitMonthly,
          ...local
        });
        if (estimated) {
          return { providerId: prov.id, balance: estimated };
        }
        if (live) {
          return { providerId: prov.id, balance: live };
        }
        return null;
      })
    );
    return settled.filter((x): x is ProviderBalanceSnapshot => x !== null);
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

  getAccessControlConfig(): {
    allowLanAccess: boolean;
    requireAccessToken: boolean;
    accessToken: string;
    allowedOrigins: string[];
  } {
    const channels = this.store.getSettings().channels;
    return {
      allowLanAccess: Boolean(channels.allowLanAccess),
      requireAccessToken: Boolean(channels.requireAccessToken),
      accessToken: channels.accessToken ?? '',
      allowedOrigins: channels.allowedOrigins ?? []
    };
  }

  getRawSettings(): PhasorSettings {
    return this.store.getSettings();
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
      hasCloudflareNamedToken: Boolean(raw.channels.cloudflareNamedToken),
      cloudflareNamedToken: raw.channels.cloudflareNamedToken ? '••••••••' : '',
      webhooks: raw.channels.webhooks.map((w) => ({
        ...w,
        secret: w.secret ? '••••••••' : ''
      }))
    };
    const providers = (raw.providers ?? []).map((p) => ({
      ...p,
      models: (p.models ?? []).map((m) => inferProviderModelSpec(m)),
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
    const remote = {
      ...raw.remote,
      relay: {
        ...(raw.remote.relay ?? {
          enabled: false,
          relayUrl: '',
          deviceId: '',
          sharedSecret: '',
          e2eeEnabled: true
        }),
        hasSharedSecret: Boolean(raw.remote.relay?.sharedSecret),
        sharedSecret: raw.remote.relay?.sharedSecret ? '••••••••' : ''
      }
    };
    const voice = {
      ...raw.voice,
      hasCustomSttApiKey: Boolean(raw.voice?.customSttApiKey),
      customSttApiKey: raw.voice?.customSttApiKey ? '••••••••' : ''
    };
    const webSearch = {
      ...raw.webSearch,
      hasTavilyApiKey: Boolean(raw.webSearch?.tavilyApiKey),
      tavilyApiKey: raw.webSearch?.tavilyApiKey ? '••••••••' : '',
      hasBochaApiKey: Boolean(raw.webSearch?.bochaApiKey),
      bochaApiKey: raw.webSearch?.bochaApiKey ? '••••••••' : '',
      hasBraveApiKey: Boolean(raw.webSearch?.braveApiKey),
      braveApiKey: raw.webSearch?.braveApiKey ? '••••••••' : ''
    };
    const customAcpAgents = (raw.customAcpAgents ?? []).map((agent) => {
      const sanitizedEnv: Record<string, string> = {};
      for (const [k, v] of Object.entries(agent.env ?? {})) {
        sanitizedEnv[k] = /token|key|secret|password|auth/i.test(k) && v ? '••••••••' : v;
      }
      return { ...agent, env: sanitizedEnv };
    });
    return { ...raw, engines, customAcpAgents, channels, providers, taskPlugins, remote, voice, webSearch, bot };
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
        cloudflareNamedToken:
          patch.channels.cloudflareNamedToken === '••••••••'
            ? (cur.channels.cloudflareNamedToken ?? '')
            : (patch.channels.cloudflareNamedToken ?? cur.channels.cloudflareNamedToken ?? ''),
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
        models: (p.models ?? []).map((m) => inferProviderModelSpec(m)),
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

    let nextRemote = cur.remote;
    if (patch.remote) {
      const prevRelay = cur.remote.relay ?? {
        enabled: false,
        relayUrl: '',
        deviceId: '',
        sharedSecret: '',
        e2eeEnabled: true
      };
      const incomingRelay = patch.remote.relay;
      nextRemote = {
        ...cur.remote,
        ...patch.remote,
        relay: incomingRelay
          ? {
              ...prevRelay,
              ...incomingRelay,
              sharedSecret:
                incomingRelay.sharedSecret === '••••••••'
                  ? prevRelay.sharedSecret
                  : (incomingRelay.sharedSecret ?? prevRelay.sharedSecret)
            }
          : prevRelay
      };
    }

    let nextVoice = cur.voice;
    if (patch.voice) {
      nextVoice = {
        ...cur.voice,
        ...patch.voice,
        customSttApiKey:
          patch.voice.customSttApiKey === '••••••••'
            ? cur.voice.customSttApiKey
            : (patch.voice.customSttApiKey ?? cur.voice.customSttApiKey)
      };
    }

    let nextWebSearch = cur.webSearch;
    if (patch.webSearch) {
      nextWebSearch = {
        ...cur.webSearch,
        ...patch.webSearch,
        tavilyApiKey:
          patch.webSearch.tavilyApiKey === '••••••••'
            ? cur.webSearch.tavilyApiKey
            : (patch.webSearch.tavilyApiKey ?? cur.webSearch.tavilyApiKey),
        bochaApiKey:
          patch.webSearch.bochaApiKey === '••••••••'
            ? cur.webSearch.bochaApiKey
            : (patch.webSearch.bochaApiKey ?? cur.webSearch.bochaApiKey),
        braveApiKey:
          patch.webSearch.braveApiKey === '••••••••'
            ? cur.webSearch.braveApiKey
            : (patch.webSearch.braveApiKey ?? cur.webSearch.braveApiKey)
      };
    }

    const nextCustomAcpAgents = patch.customAcpAgents
      ? patch.customAcpAgents.map((agent) => {
          const prev = (cur.customAcpAgents ?? []).find((p) => p.id === agent.id);
          const mergedEnv: Record<string, string> = {};
          for (const [k, v] of Object.entries(agent.env ?? {})) {
            mergedEnv[k] = v === '••••••••' && prev?.env?.[k] ? prev.env[k] : v;
          }
          return { ...agent, env: mergedEnv };
        })
      : (cur.customAcpAgents ?? []);

    const next: PhasorSettings = {
      engines: nextEngines,
      customAcpAgents: nextCustomAcpAgents,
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
      remote: nextRemote,
      board: patch.board ? { ...cur.board, ...patch.board } : cur.board,
      orchestration: patch.orchestration
        ? { ...cur.orchestration, ...patch.orchestration }
        : cur.orchestration,
      browserSkill: patch.browserSkill
        ? { ...cur.browserSkill, ...patch.browserSkill }
        : cur.browserSkill,
      computerUse: patch.computerUse
        ? { ...cur.computerUse, ...patch.computerUse }
        : cur.computerUse,
      webSearch: nextWebSearch,
      resources: patch.resources ? { ...cur.resources, ...patch.resources } : cur.resources,
      voice: nextVoice,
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
            resolveProviderEndpointForAgent(prov, task.activeAgentId)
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

  getWorkbenchMcpConfig(ctx: {
    botId: string;
    channelKind: 'direct' | 'group';
    channelId: string;
    groupId?: string;
    workspaceDir?: string;
  }): {
    mcpServers: Array<{
      name: string;
      command: string;
      args: string[];
      env: Array<{ name: string; value: string }>;
    }>;
    envOverrides: Record<string, string>;
  } {
    const activePort = this.boundPort ?? Number(process.env.PHASOR_PORT || 4318);
    const daemonUrl = `http://127.0.0.1:${activePort}`;
    const accessToken = this.getAccessControlConfig().accessToken?.trim() ?? '';
    const envOverrides: Record<string, string> = {
      PHASOR_DAEMON_URL: daemonUrl,
      PHASOR_BOT_ID: ctx.botId,
      PHASOR_BOT_CHANNEL_KIND: ctx.channelKind,
      PHASOR_BOT_CHANNEL_ID: ctx.channelId,
      ...(ctx.groupId ? { PHASOR_BOT_GROUP_ID: ctx.groupId } : {}),
      ...(ctx.workspaceDir ? { PHASOR_BOT_WORKSPACE_DIR: ctx.workspaceDir } : {}),
      ...(accessToken ? { PHASOR_ACCESS_TOKEN: accessToken } : {})
    };
    const mcpScriptPath = this.getWorkbenchMcpScriptPath();
    const mcpServers = fs.existsSync(mcpScriptPath)
      ? [
          {
            name: 'phasor-workbench',
            command: process.execPath,
            args: [mcpScriptPath],
            env: [
              { name: 'ELECTRON_RUN_AS_NODE', value: '1' },
              { name: 'PHASOR_DAEMON_URL', value: daemonUrl },
              { name: 'PHASOR_BOT_ID', value: ctx.botId },
              { name: 'PHASOR_BOT_CHANNEL_KIND', value: ctx.channelKind },
              { name: 'PHASOR_BOT_CHANNEL_ID', value: ctx.channelId },
              ...(ctx.groupId ? [{ name: 'PHASOR_BOT_GROUP_ID', value: ctx.groupId }] : []),
              ...(ctx.workspaceDir
                ? [{ name: 'PHASOR_BOT_WORKSPACE_DIR', value: ctx.workspaceDir }]
                : []),
              ...(accessToken ? [{ name: 'PHASOR_ACCESS_TOKEN', value: accessToken }] : [])
            ]
          }
        ]
      : [];
    return { mcpServers, envOverrides };
  }

  cancelBotChat(botId?: string, groupId?: string): boolean {
    return this.bot.cancelActiveChat(botId, groupId);
  }

  retryBotMessage(messageId: string): Promise<BotMessage | BotMessage[] | null> {
    return this.bot.retryMessage(messageId);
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
    botId?: string;
    messageId?: string;
    actionId?: string;
    kind: BotActionKind;
    payload: Record<string, unknown>;
  }): Promise<{ ok: boolean; resultText: string; taskId?: string; jobId?: string; runId?: string }> {
    return this.bot.executeAction(input);
  }

  listBotJobs(botId?: string): BotJob[] {
    return this.bot.listJobs(botId);
  }

  createBotJob(input: CreateBotJobInput): { job: BotJob; deduplicated: boolean } {
    return this.bot.createJob(input);
  }

  retryBotJob(jobId: string): Promise<BotJob | undefined> {
    return this.bot.retryJob(jobId);
  }

  cancelBotJob(jobId: string): boolean {
    return this.bot.cancelJob(jobId);
  }

  listBotRuns(options?: { botId?: string; jobId?: string; limit?: number }): BotRun[] {
    return this.bot.listRuns(options);
  }

  listBotInbox(options?: { botId?: string; status?: BotInboxItem['status'] }): BotInboxItem[] {
    return this.bot.listInbox(options);
  }

  resolveBotInboxItem(id: string, input: ResolveBotInboxItemInput): Promise<BotInboxItem | undefined> {
    return this.bot.resolveInboxItem(id, input);
  }

  dismissBotInboxItem(id: string): BotInboxItem | undefined {
    return this.bot.dismissInboxItem(id);
  }

  listBotTriggers(botId?: string): BotTrigger[] {
    return this.bot.listTriggers(botId);
  }

  listBotEvents(options?: {
    botId?: string;
    source?: BotInboundEventSource;
    limit?: number;
  }): BotInboundEvent[] {
    return this.bot.listEvents(options);
  }

  replayBotEvent(eventId: string) {
    return this.bot.replayEvent(eventId);
  }

  handleBotGitHubWebhook(input: {
    rawBody: string;
    signatureHeader?: string;
    eventType: string;
    deliveryId?: string | null;
    botId?: string;
    secretOverride?: string;
  }) {
    return this.bot.handleGitHubWebhook(input);
  }

  handleBotGenericWebhook(input: {
    rawBody: string;
    signatureHeader?: string;
    eventType?: string;
    deliveryId?: string | null;
    botId?: string;
    secretOverride?: string;
  }) {
    return this.bot.handleGenericWebhook(input);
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

  handleFeishuBotWebhook(
    body: Record<string, unknown>,
    opts?: { requireVerificationToken?: boolean }
  ): Promise<Record<string, unknown>> {
    return this.bot.handleFeishuInboundWebhook(body, opts);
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

  async openLocalPath(
    targetPath: string,
    app: 'explorer' | 'default' | 'vscode' | 'cursor' | 'notepad' = 'explorer'
  ): Promise<boolean> {
    const res = await this.openLocalPathDetailed(targetPath, app);
    return res.ok;
  }

  async openLocalPathDetailed(
    targetPath: string,
    app: 'explorer' | 'default' | 'vscode' | 'cursor' | 'notepad' = 'explorer'
  ): Promise<{ ok: boolean; error?: string }> {
    const knownPaths = new Set<string>([this.dataDir, path.join(this.dataDir, 'skills')]);
    const allowedRoots: string[] = [path.resolve(this.dataDir)];
    const tasks = this.store.listTasks();
    for (const agent of await this.detectAgents(false)) {
      if (agent.configFilePath) knownPaths.add(path.resolve(agent.configFilePath));
    }
    for (const task of tasks) {
      const wt = path.resolve(task.worktreePath);
      const repo = path.resolve(task.repoPath);
      knownPaths.add(wt);
      knownPaths.add(repo);
      allowedRoots.push(wt, repo);
    }
    for (const proj of this.store.getSettings().projects) {
      const repo = path.resolve(proj.repoPath);
      knownPaths.add(repo);
      allowedRoots.push(repo);
    }
    for (const sk of this.listSkills()) {
      knownPaths.add(path.resolve(sk.dirPath));
      knownPaths.add(path.resolve(sk.skillFilePath));
    }
    for (const srv of this.listMcpServers()) {
      if (srv.configPath) knownPaths.add(path.resolve(srv.configPath));
    }

    let resolved = path.resolve(targetPath);
    const isInsideRoot = (candidate: string, root: string): boolean => {
      const normCand = process.platform === 'win32' ? candidate.toLowerCase() : candidate;
      const normRoot = process.platform === 'win32' ? root.toLowerCase() : root;
      const rel = path.relative(normRoot, normCand);
      return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
    };
    const allowed =
      knownPaths.has(resolved) || allowedRoots.some((root) => isInsideRoot(resolved, root));
    if (!allowed) return { ok: false, error: 'Path not allowed' };

    // If a task's worktree was cleaned up or does not exist on disk, fall back to the same relative path inside repoPath.
    if (!fs.existsSync(resolved)) {
      for (const task of tasks) {
        const wt = path.resolve(task.worktreePath);
        const repo = path.resolve(task.repoPath);
        if (isInsideRoot(resolved, wt) && fs.existsSync(repo)) {
          const rel = path.relative(wt, resolved);
          const fallback = rel ? path.join(repo, rel) : repo;
          if (fs.existsSync(fallback)) {
            resolved = fallback;
            break;
          }
        }
      }
    }

    const exists = fs.existsSync(resolved);
    const isFile = exists && fs.statSync(resolved).isFile();
    const target = exists ? resolved : path.dirname(resolved);
    if (!fs.existsSync(target)) {
      return { ok: false, error: 'Target path does not exist' };
    }

    const spawnDetached = (
      cmd: string,
      args: string[],
      opts?: { shell?: boolean; windowsHide?: boolean; windowsVerbatimArguments?: boolean }
    ): boolean => {
      try {
        const child = spawn(cmd, args, {
          detached: true,
          stdio: 'ignore',
          shell: opts?.shell ?? false,
          // Explicit windowsHide: false is critical on Windows for GUI apps (Explorer/Notepad/Code/Cursor),
          // because hide-windows.ts defaults undefined windowsHide to true.
          windowsHide: opts?.windowsHide ?? false,
          ...(opts?.windowsVerbatimArguments ? { windowsVerbatimArguments: true } : {})
        });
        child.on('error', () => {});
        child.unref();
        return true;
      } catch {
        return false;
      }
    };

    const resolveWinBin = (name: string): string | null => {
      try {
        const out = execFileSync('where.exe', [name], {
          encoding: 'utf8',
          windowsHide: true,
          timeout: 1500
        });
        const first = out
          .split(/\r?\n/)
          .map((l) => l.trim())
          .find((l) => l.length > 0 && fs.existsSync(l));
        return first ?? null;
      } catch {
        return null;
      }
    };

    const launchWinEditor = (
      exeCandidates: string[],
      cliName: string,
      displayName: string
    ): { ok: boolean; error?: string } => {
      const foundExe = exeCandidates.find((p) => fs.existsSync(p));
      if (foundExe) {
        return { ok: spawnDetached(foundExe, [target], { windowsHide: false }) };
      }
      const fromPath = resolveWinBin(cliName);
      if (fromPath) {
        if (/\.(cmd|bat)$/i.test(fromPath)) {
          return {
            ok: spawnDetached('cmd.exe', ['/d', '/c', `"${fromPath}"`, `"${target}"`], {
              windowsHide: true,
              windowsVerbatimArguments: true
            })
          };
        }
        return { ok: spawnDetached(fromPath, [target], { windowsHide: false }) };
      }
      return { ok: false, error: `${displayName} not found on this machine` };
    };

    if (app === 'vscode') {
      if (process.platform === 'win32') {
        const winCandidates = [
          process.env.LOCALAPPDATA
            ? path.join(process.env.LOCALAPPDATA, 'Programs', 'Microsoft VS Code', 'Code.exe')
            : '',
          'C:\\Program Files\\Microsoft VS Code\\Code.exe',
          'C:\\Program Files (x86)\\Microsoft VS Code\\Code.exe'
        ].filter(Boolean);
        return launchWinEditor(winCandidates, 'code', 'VS Code');
      }
      return { ok: spawnDetached('code', [target]) };
    }

    if (app === 'cursor') {
      if (process.platform === 'win32') {
        const winCandidates = [
          process.env.LOCALAPPDATA
            ? path.join(process.env.LOCALAPPDATA, 'Programs', 'cursor', 'Cursor.exe')
            : '',
          'C:\\Program Files\\cursor\\Cursor.exe'
        ].filter(Boolean);
        return launchWinEditor(winCandidates, 'cursor', 'Cursor');
      }
      return { ok: spawnDetached('cursor', [target]) };
    }

    if (app === 'notepad') {
      if (process.platform === 'win32') {
        const notepadExe = process.env.SystemRoot
          ? path.join(process.env.SystemRoot, 'System32', 'notepad.exe')
          : 'notepad.exe';
        return { ok: spawnDetached(notepadExe, [target], { windowsHide: false }) };
      }
      if (process.platform === 'darwin') {
        return { ok: spawnDetached('open', ['-a', 'TextEdit', target]) };
      }
      return { ok: spawnDetached('xdg-open', [target]) };
    }

    if (app === 'default') {
      if (process.platform === 'win32') {
        return {
          ok: spawnDetached('cmd.exe', ['/d', '/c', 'start', '""', `"${target}"`], {
            windowsHide: true,
            windowsVerbatimArguments: true
          })
        };
      }
      const cmd = process.platform === 'darwin' ? 'open' : 'xdg-open';
      return { ok: spawnDetached(cmd, [target]) };
    }

    // Default: reveal in OS File Explorer / Finder
    if (process.platform === 'win32') {
      if (isFile) {
        return {
          ok: spawnDetached('explorer.exe', [`/select,"${resolved}"`], {
            windowsHide: false,
            windowsVerbatimArguments: true
          })
        };
      }
      return { ok: spawnDetached('explorer.exe', [target], { windowsHide: false }) };
    }
    if (process.platform === 'darwin') {
      return { ok: spawnDetached('open', isFile ? ['-R', resolved] : [target]) };
    }
    return { ok: spawnDetached('xdg-open', [isFile ? path.dirname(resolved) : target]) };
  }

  private invalidateWorkspaceFilesCache(taskId?: string): void {
    if (!taskId) {
      this.workspaceFilesCache.clear();
      return;
    }
    const task = this.store.getTask(taskId);
    this.workspaceFilesCache.delete(taskId);
    if (!task) return;
    const targetDirs = new Set(
      [task.worktreePath, task.repoPath]
        .filter(Boolean)
        .map((dir) => path.resolve(dir))
    );
    for (const [cachedId, entry] of this.workspaceFilesCache.entries()) {
      if (targetDirs.has(entry.rootDir)) {
        this.workspaceFilesCache.delete(cachedId);
      }
    }
  }

  listWorkspaceFiles(taskId: string): string[] {
    const task = this.store.getTask(taskId);
    const rootDir =
      task && fs.existsSync(task.worktreePath)
        ? path.resolve(task.worktreePath)
        : task && task.repoPath && fs.existsSync(task.repoPath)
          ? path.resolve(task.repoPath)
          : '';
    if (!task || !rootDir) return [];

    const now = Date.now();
    const cached = this.workspaceFilesCache.get(taskId);
    if (cached && cached.rootDir === rootDir && cached.expiresAt > now) {
      return cached.files;
    }

    const storeCachedFiles = (result: string[]): string[] => {
      if (this.workspaceFilesCache.size >= 16 && !this.workspaceFilesCache.has(taskId)) {
        const oldestKey = this.workspaceFilesCache.keys().next().value;
        if (oldestKey !== undefined) {
          this.workspaceFilesCache.delete(oldestKey);
        }
      }
      this.workspaceFilesCache.set(taskId, {
        rootDir,
        files: result,
        expiresAt: now + 8000
      });
      return result;
    };

    const maxFiles = 4000;
    const isGitRoot = fs.existsSync(path.join(rootDir, '.git'));
    const changed = isGitRoot ? listGitChangedFiles(rootDir) : [];
    const files: string[] = [];
    const seen = new Set<string>();
    const IGNORED_DIRS = new Set([
      '.git',
      'node_modules',
      'dist',
      '__pycache__',
      '.venv',
      'venv',
      '.next',
      '.nuxt',
      'target'
    ]);
    const isIgnoredPath = (rel: string) => {
      const segments = rel.replace(/\\/g, '/').split('/');
      return segments.some((seg) => IGNORED_DIRS.has(seg));
    };

    for (const f of changed) {
      const normalized = f.replace(/\\/g, '/');
      if (!normalized || isIgnoredPath(normalized) || seen.has(normalized)) continue;
      seen.add(normalized);
      files.push(normalized);
    }

    if (isGitRoot) {
      try {
        const out = execFileSync(
          'git',
          ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
          {
            cwd: rootDir,
            encoding: 'utf8',
            windowsHide: true,
            maxBuffer: 12 * 1024 * 1024,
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
          return storeCachedFiles(files);
        }
      } catch {
        // Fall back to directory walk when git ls-files is unavailable
      }
    }

    const walk = (dir: string, relBase: string, depth: number) => {
      if (depth > 10 || files.length >= maxFiles) return;
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      entries.sort((a, b) => a.name.localeCompare(b.name));
      for (const entry of entries) {
        if (files.length >= maxFiles) break;
        if (IGNORED_DIRS.has(entry.name)) continue;
        const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(fullPath, rel, depth + 1);
        } else if (entry.isFile()) {
          if (!seen.has(rel)) {
            seen.add(rel);
            files.push(rel);
          }
        } else if (entry.isSymbolicLink()) {
          try {
            const st = fs.statSync(fullPath);
            if (st.isDirectory()) {
              walk(fullPath, rel, depth + 1);
            } else if (st.isFile() && !seen.has(rel)) {
              seen.add(rel);
              files.push(rel);
            }
          } catch {
            // Skip broken symlinks
          }
        }
      }
    };
    walk(rootDir, '', 0);
    return storeCachedFiles(files);
  }

  listTasks(): Task[] {
    return this.store.listTasks();
  }

  getTask(id: string): Task | undefined {
    return this.store.getTask(id);
  }

  listRepoBranches(repoPath: string): {
    isGitRepo: boolean;
    currentBranch: string;
    branches: string[];
  } {
    return listRepoGitBranches(repoPath);
  }

  getTaskSubagentTraces(taskId: string): TaskSubagentTracesResponse {
    const task = this.store.getTask(taskId);
    if (!task) {
      return { taskId, traces: [] };
    }
    const nodes = this.trees.list(taskId);
    return {
      taskId,
      traces: collectTaskSubagentTraces(task, nodes)
    };
  }

  createTask(input: CreateTaskInput): Task {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const settings = this.store.getSettings();
    const effectiveRoot = settings.git.worktreesRoot.trim() || this.worktreesRoot;
    const effectivePrefix =
      !settings.git.branchPrefix || settings.git.branchPrefix.trim() === 'phasor/'
        ? 'task/'
        : settings.git.branchPrefix.trim();
    const provisioned = provisionWorktree({
      repoPath: input.repoPath,
      taskId: id,
      title: input.title,
      worktreesRoot: effectiveRoot,
      useWorktree: input.useWorktree,
      branchPrefix: effectivePrefix,
      baseBranch: input.baseBranch
    });

    const defaults = this.resolveAgentDefaults(input.activeAgentId);
    const defaultProfile = input.activeProfileId ?? defaults.profileId;
    const defaultModel = input.activeModel ?? defaults.model;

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
      activeModel: defaultModel,
      executionMode: input.executionMode ?? settings.permissions.defaultExecutionMode ?? 'full-auto',
      reasoningEffort: input.reasoningEffort ?? defaults.reasoningEffort,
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
      pinned: false,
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
      const rawPrefix = settings.git.branchPrefix?.trim() || 'phasor/';
      const normalizedPrefix = rawPrefix.endsWith('/') ? rawPrefix : `${rawPrefix}/`;
      const effectiveSubPrefix = `${normalizedPrefix}sub-`;
      const provisioned = provisionWorktree({
        repoPath: parent.repoPath,
        taskId: id,
        title,
        worktreesRoot: effectiveRoot,
        useWorktree: true,
        branchPrefix: effectiveSubPrefix
      });
      branchName = provisioned.branchName;
      worktreePath = provisioned.worktreePath;
      useWorktree = provisioned.isolated;
    }

    const agentDefaults = this.resolveAgentDefaults(agentId);
    const defaultProfile =
      input.activeProfileId !== undefined && input.activeProfileId !== null
        ? input.activeProfileId
        : agentId === rawParent.activeAgentId
          ? (rawParent.activeProfileId ?? agentDefaults.profileId)
          : agentDefaults.profileId;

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
        input.activeModel !== undefined && input.activeModel !== null
          ? input.activeModel
          : agentId === rawParent.activeAgentId
            ? (rawParent.activeModel ?? agentDefaults.model)
            : agentDefaults.model,
      executionMode:
        input.executionMode ??
        (subTopicKind === 'delegate' ? 'full-auto' : rawParent.executionMode),
      reasoningEffort:
        input.reasoningEffort ??
        (agentId === rawParent.activeAgentId ? rawParent.reasoningEffort : agentDefaults.reasoningEffort),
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
      pinned: false,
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
      this.startRun(
        subTask.id,
        {
          prompt: effectivePrompt,
          agentId: subTask.activeAgentId,
          profileId: subTask.activeProfileId,
          model: subTask.activeModel,
          executionMode: subTask.executionMode,
          reasoningEffort: subTask.reasoningEffort
        },
        { displayPromptOverride: promptText }
      );
    }

    this.log('info', 'subtopic', `Created sub-topic "${subTask.title}" under "${parent.title}" (${subTopicKind}, ${worktreeMode})`);
    return this.store.getTask(subTask.id) ?? subTask;
  }

  getOrchestrationStatus(): OrchestrationStatusResponse {
    const settings = this.store.getSettings();
    return inspectOrchestrationStatus({
      detectedAgents: detectAgents(),
      settings: settings.orchestration
    });
  }

  getBuiltinSkillsStatus(): BuiltinSkillsStatusResponse {
    const settings = this.store.getSettings();
    return inspectAllBuiltinSkills({
      detectedAgents: detectAgents(),
      orchestration: settings.orchestration,
      browserSkill: settings.browserSkill,
      computerUse: settings.computerUse,
      browserBridgeConnected: this.browserBridge.isConnected(),
      computerEmergencyStopped: this.computerUse.isEmergencyStopped()
    });
  }

  installBuiltinSkills(opts?: {
    skillIds?: BuiltinSkillId[];
    targetIds?: string[];
  }): BuiltinSkillsStatusResponse {
    const settings = this.store.getSettings();
    const res = installBuiltinSkills({
      detectedAgents: detectAgents(),
      orchestration: settings.orchestration,
      browserSkill: settings.browserSkill,
      computerUse: settings.computerUse,
      browserBridgeConnected: this.browserBridge.isConnected(),
      computerEmergencyStopped: this.computerUse.isEmergencyStopped(),
      skillIds: opts?.skillIds,
      targetIds: opts?.targetIds
    });
    this.log(
      'info',
      'skills',
      `Installed/synced builtin skills (${(opts?.skillIds ?? ['phasor-orchestration', 'phasor-browser']).join(', ')})`
    );
    return res;
  }

  getBuiltinSkillGuide(skillId: BuiltinSkillId, daemonUrl = 'http://127.0.0.1:4318'): string {
    const settings = this.store.getSettings();
    return buildBuiltinSkillGuide({
      skillId,
      daemonUrl,
      availableAgents: detectAgents(),
      orchestration: settings.orchestration,
      browserSkill: settings.browserSkill,
      computerUse: settings.computerUse,
      browserBridgeConnected: this.browserBridge.isConnected(),
      computerEmergencyStopped: this.computerUse.isEmergencyStopped()
    });
  }

  getComputerUseStatus() {
    const settings = this.store.getSettings().computerUse;
    return {
      ...this.computerUse.getStatus(settings),
      enabled: settings.enabled,
      accessMode: settings.accessMode,
      preferredDriver: settings.preferredDriver,
      emergencyStopHotkey: settings.emergencyStopHotkey
    };
  }

  triggerComputerEmergencyStop() {
    this.computerUse.triggerEmergencyStop();
    this.log('warn', 'computer-use', 'Emergency Stop triggered by user; computer control locked.');
    return this.getComputerUseStatus();
  }

  clearComputerEmergencyStop() {
    this.computerUse.clearEmergencyStop();
    this.log('info', 'computer-use', 'Emergency Stop cleared by user.');
    return this.getComputerUseStatus();
  }

  private async requestComputerInputApproval(
    op: string,
    params: Record<string, unknown>,
    taskId: string | null
  ): Promise<boolean> {
    const targetTask =
      (taskId ? this.store.getTask(taskId) : undefined) ??
      this.store.listTasks().find((t) => t.status === 'running') ??
      this.store.listTasks()[0];

    const approvalId = `appr_cu_${crypto.randomUUID().slice(0, 10)}`;
    const targetSummary =
      typeof params.ref === 'string'
        ? `ref=${params.ref} (hwnd=${params.hwnd ?? '?'})`
        : typeof params.x === 'number' && typeof params.y === 'number'
          ? `(${params.x}, ${params.y})`
          : typeof params.text === 'string'
            ? `"${String(params.text).slice(0, 48)}"`
            : Array.isArray(params.keys)
              ? params.keys.join('+')
              : 'desktop input';

    const approvalReq: ApprovalRequest = {
      id: approvalId,
      taskId: targetTask?.id ?? 'system',
      runId: 'computer-use',
      agentId: targetTask?.activeAgentId ?? 'antigravity',
      title: `Computer Use: ${op} ${targetSummary}`,
      description: `Desktop automation requested "${op}" (${targetSummary}). Approve to execute input on host.`,
      toolName: `computer.${op}`,
      rawInput: { op, ...params },
      status: 'pending',
      options: [
        { optionId: 'allow_once', label: 'Allow Once', kind: 'allow_once' },
        { optionId: 'reject_once', label: 'Reject', kind: 'reject_once' }
      ],
      selectedOptionId: null,
      createdAt: new Date().toISOString(),
      resolvedAt: null
    };

    this.broadcast({ event: 'approval.requested', payload: approvalReq });
    this.log('info', 'approval', `Computer Use approval requested: ${approvalReq.title}`);
    this.fireWebhooks('approval.requested', approvalReq.title, approvalReq.description);

    const decision = await new Promise<{ approved: boolean }>((resolve) => {
      const timer = setTimeout(() => {
        if (this.pendingApprovals.has(approvalId)) {
          this.pendingApprovals.delete(approvalId);
          this.broadcast({
            event: 'approval.resolved',
            payload: { ...approvalReq, status: 'rejected', resolvedAt: new Date().toISOString() }
          });
          resolve({ approved: false });
        }
      }, 60_000);
      timer.unref?.();

      this.pendingApprovals.set(approvalId, {
        request: approvalReq,
        resolve: (res) => {
          clearTimeout(timer);
          resolve({ approved: res.approved });
        }
      });
    });

    return decision.approved;
  }

  async executeComputerAction(
    op:
      | 'listWindows'
      | 'focusWindow'
      | 'getUiTree'
      | 'actByRef'
      | 'routeHint'
      | 'screenshot'
      | 'click'
      | 'type'
      | 'hotkey'
      | 'scroll'
      | 'drag'
      | 'clipboard',
    params: Record<string, unknown> = {}
  ): Promise<unknown> {
    const settings = this.store.getSettings().computerUse;
    if (op === 'routeHint') {
      return recommendComputerUseLayer({
        targetUrl: typeof params.targetUrl === 'string' ? params.targetUrl : undefined,
        processName: typeof params.processName === 'string' ? params.processName : undefined,
        hasUiRefs: typeof params.hasUiRefs === 'boolean' ? params.hasUiRefs : true,
        browserBridgeConnected: this.browserBridge.isConnected(),
        settings
      });
    }

    const startedAt = Date.now();
    const taskId = typeof params.taskId === 'string' && params.taskId.trim() ? params.taskId.trim() : null;
    const hwnd = typeof params.hwnd === 'number' && Number.isFinite(params.hwnd) ? params.hwnd : null;
    const isMutating =
      op === 'click' ||
      op === 'type' ||
      op === 'hotkey' ||
      op === 'scroll' ||
      op === 'drag' ||
      op === 'actByRef' ||
      (op === 'clipboard' && params.mode === 'set');
    const layer =
      op === 'getUiTree' || op === 'actByRef'
        ? ('L2_accessibility' as const)
        : op === 'screenshot' || op === 'click' || op === 'scroll' || op === 'drag'
          ? ('L3_vision' as const)
          : ('L2_accessibility' as const);

    this.log('info', 'computer-use', `Action=${op}`);

    let approvedBy: 'policy' | 'user' | 'denied' = 'policy';
    if (isMutating && settings.requireApprovalForInput) {
      const allowed = await this.requestComputerInputApproval(op, params, taskId);
      if (!allowed) {
        approvedBy = 'denied';
        const deniedRecord = this.computerUse.recordAudit({
          id: `cua_${crypto.randomUUID().slice(0, 10)}`,
          taskId,
          action: op,
          layer,
          hwnd,
          processName: null,
          windowTitle: null,
          elementRef: typeof params.ref === 'string' ? params.ref : null,
          x: typeof params.x === 'number' ? params.x : null,
          y: typeof params.y === 'number' ? params.y : null,
          approvedBy,
          beforeScreenshotUrl: null,
          afterScreenshotUrl: null,
          durationMs: Date.now() - startedAt,
          ok: false,
          error: 'COMPUTER_USE_APPROVAL_DENIED: User rejected desktop input approval.',
          createdAt: new Date().toISOString()
        });
        this.broadcast({ event: 'computer.action', payload: deniedRecord });
        throw new Error('COMPUTER_USE_APPROVAL_DENIED: User rejected desktop input approval.');
      }
      approvedBy = 'user';
    }

    let beforeScreenshotUrl: string | null = null;
    let afterScreenshotUrl: string | null = null;
    let windowMeta: { processName: string; title: string } | null = null;

    if (isMutating && hwnd !== null) {
      const meta = await this.computerUse.resolveWindowMeta(settings, hwnd).catch(() => null);
      if (meta) {
        windowMeta = { processName: meta.processName, title: meta.title };
      }
    }

    if (isMutating && settings.captureAuditFrames) {
      const before = await this.computerUse
        .screenshot(settings, hwnd !== null ? { hwnd } : undefined)
        .catch(() => null);
      beforeScreenshotUrl = before?.url ?? null;
    }

    let result: unknown;
    let actionError: string | null = null;
    try {
      switch (op) {
        case 'listWindows':
          result = {
            windows: await this.computerUse.listWindows(settings, Boolean(params.includeMinimized))
          };
          break;
        case 'focusWindow':
          result = await this.computerUse.focusWindow(settings, Number(params.hwnd));
          break;
        case 'getUiTree':
          result = await this.computerUse.getUiTree(
            settings,
            Number(params.hwnd),
            typeof params.maxDepth === 'number' ? params.maxDepth : 5,
            typeof params.maxNodes === 'number' ? params.maxNodes : undefined
          );
          break;
        case 'actByRef':
          result = await this.computerUse.actByRef(settings, {
            hwnd: Number(params.hwnd),
            ref: String(params.ref ?? ''),
            action: params.action === 'type' ? 'type' : 'click',
            ...(typeof params.text === 'string' ? { text: params.text } : {}),
            ...(params.button === 'right' || params.button === 'middle'
              ? { button: params.button }
              : {}),
            ...(typeof params.clickCount === 'number' ? { clickCount: params.clickCount } : {})
          });
          break;
        case 'screenshot':
          result = await this.computerUse.screenshot(settings, {
            ...(typeof params.hwnd === 'number' ? { hwnd: params.hwnd } : {}),
            ...(params.region && typeof params.region === 'object'
              ? { region: params.region as { x: number; y: number; width: number; height: number } }
              : {})
          });
          break;
        case 'click':
          result = await this.computerUse.click(settings, {
            x: Number(params.x),
            y: Number(params.y),
            button:
              params.button === 'right' || params.button === 'middle' ? params.button : 'left',
            clickCount: typeof params.clickCount === 'number' ? params.clickCount : 1,
            ...(typeof params.hwnd === 'number' ? { hwnd: params.hwnd } : {})
          });
          break;
        case 'type':
          result = await this.computerUse.type(settings, {
            text: String(params.text ?? ''),
            ...(typeof params.hwnd === 'number' ? { hwnd: params.hwnd } : {})
          });
          break;
        case 'hotkey':
          result = await this.computerUse.hotkey(
            settings,
            Array.isArray(params.keys) ? params.keys.map((k) => String(k)) : []
          );
          break;
        case 'scroll':
          result = await this.computerUse.scroll(settings, {
            x: Number(params.x),
            y: Number(params.y),
            deltaY: Number(params.deltaY ?? 120)
          });
          break;
        case 'drag':
          result = await this.computerUse.drag(settings, {
            fromX: Number(params.fromX),
            fromY: Number(params.fromY),
            toX: Number(params.toX),
            toY: Number(params.toY),
            steps: typeof params.steps === 'number' ? params.steps : 16,
            hwnd: hwnd ?? undefined
          });
          break;
        case 'clipboard':
          result = await this.computerUse.clipboard(settings, {
            mode: params.mode === 'set' ? 'set' : 'get',
            text: typeof params.text === 'string' ? params.text : undefined
          });
          break;
      }
    } catch (err) {
      actionError = err instanceof Error ? err.message : String(err);
      throw err;
    } finally {
      if (isMutating) {
        if (!actionError && settings.captureAuditFrames) {
          const after = await this.computerUse
            .screenshot(settings, hwnd !== null ? { hwnd } : undefined)
            .catch(() => null);
          afterScreenshotUrl = after?.url ?? null;
        }
        const auditRecord = this.computerUse.recordAudit({
          id: `cua_${crypto.randomUUID().slice(0, 10)}`,
          taskId,
          action: op,
          layer,
          hwnd,
          processName: windowMeta?.processName ?? null,
          windowTitle: windowMeta?.title ?? null,
          elementRef: typeof params.ref === 'string' ? params.ref : null,
          x:
            typeof params.x === 'number'
              ? params.x
              : result && typeof result === 'object' && 'x' in result
                ? Number((result as { x?: number }).x ?? null)
                : null,
          y:
            typeof params.y === 'number'
              ? params.y
              : result && typeof result === 'object' && 'y' in result
                ? Number((result as { y?: number }).y ?? null)
                : null,
          approvedBy,
          beforeScreenshotUrl,
          afterScreenshotUrl,
          durationMs: Date.now() - startedAt,
          ok: actionError === null,
          error: actionError,
          createdAt: new Date().toISOString()
        });
        this.broadcast({ event: 'computer.action', payload: auditRecord });

        if (taskId && this.store.getTask(taskId)) {
          const parentId = this.trees.getLatestNode(taskId)?.id ?? null;
          const node = this.trees.append({
            id: `node_${crypto.randomUUID().slice(0, 12)}`,
            taskId,
            runId: 'computer-use',
            parentId,
            type: 'tool_call',
            agentId: this.store.getTask(taskId)?.activeAgentId ?? 'antigravity',
            title: `Computer Use · ${op}${auditRecord.elementRef ? ` (${auditRecord.elementRef})` : ''}`,
            content: actionError
              ? `Failed: ${actionError}`
              : `${op} via ${layer}${windowMeta ? ` on ${windowMeta.processName}` : ''} (${auditRecord.durationMs}ms)`,
            createdAt: new Date().toISOString(),
            meta: {
              acpKind: 'other',
              computerAction: auditRecord
            }
          });
          this.broadcast({ event: 'node.appended', payload: node });
        }
      }
    }

    return result;
  }

  private resolveBrowserPartition(
    profileIdRaw: unknown,
    settings: ReturnType<PhasorStore['getSettings']>['browserSkill']
  ): { profileId: string; partition: string } {
    const profiles = Array.isArray(settings.profiles) ? settings.profiles : [];
    const wantId =
      typeof profileIdRaw === 'string' && profileIdRaw.trim()
        ? profileIdRaw.trim()
        : settings.defaultProfileId || 'default';
    const found = profiles.find((p) => p.id === wantId) ?? profiles[0];
    const rawPartition = found?.partition ?? 'persist:phasor-default';
    const safePartition = /^persist:phasor-[a-z0-9_-]{1,48}$/i.test(rawPartition)
      ? rawPartition
      : 'persist:phasor-default';
    return {
      profileId: found?.id ?? wantId,
      partition: safePartition
    };
  }

  private validateBrowserUploadFiles(filesRaw: unknown, taskId?: string): string[] {
    if (!Array.isArray(filesRaw) || filesRaw.length === 0) {
      throw new Error('BROWSER_FILES_REQUIRED: files must be a non-empty array of absolute file paths.');
    }
    const allowedRoots = [path.resolve(this.dataDir), path.resolve(os.tmpdir())];
    if (taskId) {
      const task = this.store.getTask(taskId);
      if (task?.worktreePath) allowedRoots.push(path.resolve(task.worktreePath));
      if (task?.repoPath) allowedRoots.push(path.resolve(task.repoPath));
    }
    const validated: string[] = [];
    for (const raw of filesRaw) {
      if (typeof raw !== 'string' || !raw.trim()) {
        throw new Error('BROWSER_INVALID_FILE: Each upload path must be a non-empty string.');
      }
      const resolved = path.resolve(raw.trim());
      if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
        throw new Error(`BROWSER_FILE_NOT_FOUND: File does not exist: "${resolved}"`);
      }
      const normalized = process.platform === 'win32' ? resolved.toLowerCase() : resolved;
      const inAllowedRoot = allowedRoots.some((root) => {
        const normRoot = process.platform === 'win32' ? root.toLowerCase() : root;
        return normalized === normRoot || normalized.startsWith(normRoot + path.sep);
      });
      if (!inAllowedRoot) {
        throw new Error(
          `BROWSER_FILE_ACCESS_DENIED: Upload file "${resolved}" is outside allowed task workspace and Phasor data directories.`
        );
      }
      validated.push(resolved);
    }
    return validated;
  }

  async executeBrowserAction(
    action: BrowserCommandAction,
    params: Record<string, unknown> = {}
  ): Promise<Record<string, unknown>> {
    const settings = this.store.getSettings().browserSkill;
    if (!settings.enabled) {
      throw new Error(
        'BROWSER_SKILL_DISABLED: Built-in browser control is disabled in Phasor Settings.'
      );
    }
    if (action === 'eval' && !settings.allowEval) {
      throw new Error(
        'BROWSER_EVAL_DISABLED: Executing JavaScript via browser_eval is disabled in Phasor Settings.'
      );
    }

    const taskId = typeof params.taskId === 'string' && params.taskId.trim() ? params.taskId.trim() : undefined;
    this.browserBridge.assertAgentControl(taskId, action);

    const { profileId, partition } = this.resolveBrowserPartition(params.profileId, settings);
    const payload: Record<string, unknown> = {
      ...params,
      ...(taskId ? { taskId } : {}),
      profileId,
      partition,
      autoOpenInspector: settings.autoOpenInspector,
      backgroundTaskTabs: settings.backgroundTaskTabs
    };

    if (action === 'navigate') {
      const normalizedUrl = validateBrowserUrl(String(params.url ?? ''));
      payload.url = normalizedUrl;
      if (taskId) {
        const task = this.store.getTask(taskId);
        if (task) {
          this.store.upsertTask({
            ...task,
            previewUrl: normalizedUrl,
            updatedAt: new Date().toISOString()
          });
        }
      }
    } else if (action === 'new_tab' && typeof params.url === 'string' && params.url.trim()) {
      payload.url = validateBrowserUrl(params.url);
    } else if (action === 'fetch') {
      const rawFetchUrl = String(params.url ?? '').trim();
      if (!rawFetchUrl) throw new Error('url is required for browser fetch.');
      if (!rawFetchUrl.startsWith('/')) {
        payload.url = validateBrowserUrl(rawFetchUrl);
      }
    } else if (action === 'set_files') {
      payload.files = this.validateBrowserUploadFiles(params.files, taskId);
    }

    const timeoutMs =
      action === 'wait' && typeof params.timeoutMs === 'number'
        ? Math.max(15000, Math.min(35000, params.timeoutMs + 5000))
        : 15000;
    const result = await this.browserBridge.sendCommand(action, payload, timeoutMs);

    if (
      action === 'navigate' ||
      action === 'click' ||
      action === 'type' ||
      action === 'select' ||
      action === 'wait' ||
      action === 'press_key'
    ) {
      this.browserBridge.recordAction(taskId, {
        action,
        params: { ...params },
        ...(typeof result.url === 'string' ? { url: result.url } : {}),
        timestamp: new Date().toISOString()
      });
    }

    if (action === 'screenshot' && typeof result.base64 === 'string' && result.base64.length > 0) {
      const saved = this.browserBridge.saveScreenshot({
        taskId,
        base64: result.base64,
        retentionHours: settings.screenshotRetentionHours
      });
      return {
        filePath: saved.filePath,
        bytes: saved.bytes,
        width: result.width ?? null,
        height: result.height ?? null,
        url: result.url ?? null,
        ...(typeof result.tabId === 'string' ? { tabId: result.tabId } : {})
      };
    }
    if (
      params.includeSnapshot === true &&
      action !== 'snapshot' &&
      action !== 'screenshot' &&
      action !== 'inspect' &&
      action !== 'list_tabs'
    ) {
      try {
        const maxElements = typeof params.maxElements === 'number' ? params.maxElements : 100;
        const snapshot = await this.browserBridge.sendCommand('snapshot', {
          ...(taskId ? { taskId } : {}),
          ...(typeof result.tabId === 'string'
            ? { tabId: result.tabId }
            : typeof params.tabId === 'string'
              ? { tabId: params.tabId }
              : {}),
          ...(typeof params.scope === 'string' ? { scope: params.scope } : {}),
          maxElements
        });
        return { ...result, snapshot };
      } catch {
        // Return primary action result even if follow-up snapshot fails
      }
    }
    return result;
  }

  async executeBrowserBatch(params: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    const settings = this.store.getSettings().browserSkill;
    if (!settings.enabled) {
      throw new Error(
        'BROWSER_SKILL_DISABLED: Built-in browser control is disabled in Phasor Settings.'
      );
    }

    const rawActions = Array.isArray(params.actions) ? params.actions : [];
    if (rawActions.length === 0) {
      throw new Error('actions must be a non-empty array of browser actions.');
    }

    const taskId = typeof params.taskId === 'string' && params.taskId.trim() ? params.taskId.trim() : undefined;
    this.browserBridge.assertAgentControl(taskId, 'batch');

    const allowedBatchActions = new Set<BrowserCommandAction>([
      'navigate',
      'click',
      'type',
      'select',
      'drag',
      'hover',
      'press_key',
      'wait',
      'scroll',
      'snapshot',
      'screenshot',
      'eval',
      'set_files',
      'handle_dialog',
      'fetch',
      'focus_tab',
      'new_tab',
      'close_tab'
    ]);
    const stopOnError = params.stopOnError !== false;
    const capped = rawActions.slice(0, 20);
    const { profileId, partition } = this.resolveBrowserPartition(params.profileId, settings);

    // Pre-validate every step in Daemon before dispatching the entire batch in ONE bridge frame
    const sanitizedActions: Array<Record<string, unknown>> = [];
    let lastNavigateUrl: string | null = null;
    for (let i = 0; i < capped.length; i += 1) {
      const item = capped[i];
      if (!item || typeof item !== 'object') continue;
      const stepObj = item as Record<string, unknown>;
      const action = String(stepObj.action ?? '').trim() as BrowserCommandAction;
      if (!allowedBatchActions.has(action)) {
        throw new Error(`Unsupported batch browser action at index ${i}: "${action}"`);
      }
      if (action === 'eval' && !settings.allowEval) {
        throw new Error(
          'BROWSER_EVAL_DISABLED: Executing JavaScript via browser_eval is disabled in Phasor Settings.'
        );
      }
      const nextStep: Record<string, unknown> = { ...stepObj, action };
      if (action === 'navigate') {
        const normalizedUrl = validateBrowserUrl(String(stepObj.url ?? ''));
        nextStep.url = normalizedUrl;
        lastNavigateUrl = normalizedUrl;
      } else if (action === 'new_tab' && typeof stepObj.url === 'string' && stepObj.url.trim()) {
        nextStep.url = validateBrowserUrl(stepObj.url);
      } else if (action === 'fetch') {
        const rawUrl = String(stepObj.url ?? '').trim();
        if (!rawUrl) throw new Error(`Batch step ${i} fetch requires url.`);
        if (!rawUrl.startsWith('/')) nextStep.url = validateBrowserUrl(rawUrl);
      } else if (action === 'set_files') {
        nextStep.files = this.validateBrowserUploadFiles(stepObj.files, taskId);
      }
      sanitizedActions.push(nextStep);
    }

    if (lastNavigateUrl && taskId) {
      const task = this.store.getTask(taskId);
      if (task) {
        this.store.upsertTask({
          ...task,
          previewUrl: lastNavigateUrl,
          updatedAt: new Date().toISOString()
        });
      }
    }

    const batchRes = await this.browserBridge.sendCommand(
      'batch',
      {
        ...(taskId ? { taskId } : {}),
        ...(typeof params.tabId === 'string' ? { tabId: params.tabId } : {}),
        profileId,
        partition,
        autoOpenInspector: settings.autoOpenInspector,
        backgroundTaskTabs: settings.backgroundTaskTabs,
        stopOnError,
        includeFinalSnapshot: params.includeFinalSnapshot === true,
        ...(typeof params.scope === 'string' ? { scope: params.scope } : {}),
        ...(typeof params.maxElements === 'number' ? { maxElements: params.maxElements } : {}),
        actions: sanitizedActions
      },
      45_000
    );

    // Persist any raw screenshot base64 payloads returned inside batch steps
    if (Array.isArray(batchRes.results)) {
      for (const entry of batchRes.results as Array<{
        action?: string;
        ok?: boolean;
        result?: Record<string, unknown>;
      }>) {
        if (
          entry?.action === 'screenshot' &&
          entry.ok &&
          entry.result &&
          typeof entry.result.base64 === 'string' &&
          entry.result.base64.length > 0
        ) {
          const saved = this.browserBridge.saveScreenshot({
            taskId,
            base64: entry.result.base64,
            retentionHours: settings.screenshotRetentionHours
          });
          entry.result = {
            filePath: saved.filePath,
            bytes: saved.bytes,
            width: entry.result.width ?? null,
            height: entry.result.height ?? null,
            url: entry.result.url ?? null
          };
        }
      }
    }

    // Record successful batch actions for recipe export
    for (const step of sanitizedActions) {
      const act = step.action as BrowserCommandAction;
      if (
        act === 'navigate' ||
        act === 'click' ||
        act === 'type' ||
        act === 'select' ||
        act === 'wait' ||
        act === 'press_key'
      ) {
        const { action: _ignored, ...rest } = step;
        this.browserBridge.recordAction(taskId, {
          action: act,
          params: rest,
          timestamp: new Date().toISOString()
        });
      }
    }

    return batchRes;
  }

  async executeBrowserScript(params: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    const settings = this.store.getSettings().browserSkill;
    if (!settings.enabled) {
      throw new Error(
        'BROWSER_SKILL_DISABLED: Built-in browser control is disabled in Phasor Settings.'
      );
    }
    if (!settings.allowScriptRunner) {
      throw new Error(
        'BROWSER_SCRIPT_DISABLED: Programmable browser scripts (phasor_browser_run) are disabled in Phasor Settings.'
      );
    }
    const taskId = typeof params.taskId === 'string' && params.taskId.trim() ? params.taskId.trim() : undefined;
    this.browserBridge.assertAgentControl(taskId, 'eval');

    const result = await runBrowserScript(
      {
        executeAction: (action, actionParams) => this.executeBrowserAction(action, actionParams),
        requestHandoff: (handoffParams) => this.requestBrowserHandoff(handoffParams),
        getConsoleLogs: (filter) =>
          this.browserBridge.getConsoleLogs(filter) as unknown as Array<Record<string, unknown>>
      },
      {
        code: String(params.code ?? ''),
        taskId,
        tabId: typeof params.tabId === 'string' ? params.tabId : undefined,
        vars:
          params.vars && typeof params.vars === 'object'
            ? (params.vars as Record<string, unknown>)
            : undefined,
        timeoutMs: typeof params.timeoutMs === 'number' ? params.timeoutMs : undefined,
        maxOps: typeof params.maxOps === 'number' ? params.maxOps : undefined
      }
    );
    return result as unknown as Record<string, unknown>;
  }

  async requestBrowserHandoff(params: {
    taskId?: string;
    tabId?: string;
    reason?: string;
    waitForResume?: boolean;
    timeoutMs?: number;
  }): Promise<Record<string, unknown>> {
    const taskId = typeof params.taskId === 'string' && params.taskId.trim() ? params.taskId.trim() : undefined;
    // Focus target tab in UI best-effort so the user immediately sees the page needing action
    if (this.browserBridge.isConnected()) {
      void this.browserBridge
        .sendCommand(
          'focus_tab',
          {
            ...(taskId ? { taskId } : {}),
            ...(typeof params.tabId === 'string' ? { tabId: params.tabId } : {}),
            autoOpenInspector: true
          },
          4000
        )
        .catch(() => {});
    }

    const res = await this.browserBridge.requestHandoff({
      taskId,
      tabId: params.tabId,
      reason: params.reason?.trim() || 'Manual action required in browser',
      waitForResume: params.waitForResume !== false,
      timeoutMs: params.timeoutMs
    });

    if (res.resumed && this.browserBridge.isConnected()) {
      try {
        const snapshot = await this.browserBridge.sendCommand(
          'snapshot',
          {
            ...(taskId ? { taskId } : {}),
            ...(res.state.tabId ? { tabId: res.state.tabId } : {}),
            scope: 'viewport',
            maxElements: 100
          },
          8000
        );
        return { ...res, snapshot };
      } catch {
        // Return handoff outcome even if post-resume snapshot fails
      }
    }
    return res;
  }

  takeBrowserUserControl(params: { taskId?: string; tabId?: string; reason?: string }) {
    return this.browserBridge.takeUserControl(params);
  }

  resumeBrowserAgentControl(params: { taskId?: string; tabId?: string }) {
    return this.browserBridge.resumeAgentControl(params);
  }

  getBrowserControlStates(taskId?: string) {
    return {
      active: taskId ? this.browserBridge.getControlState(taskId) : null,
      states: this.browserBridge.listControlStates(),
      bridge: this.browserBridge.getConnectionInfo()
    };
  }

  private resolveTaskWorktree(taskId?: string): string | null {
    if (!taskId) return null;
    const task = this.store.getTask(taskId);
    return task?.worktreePath || task?.repoPath || null;
  }

  listBrowserRecipes(taskId?: string) {
    const worktreePath = this.resolveTaskWorktree(taskId);
    return {
      recipes: this.browserRecipes.listRecipes(worktreePath),
      recentTraceCount: this.browserBridge.getRecordedTrace(taskId).length
    };
  }

  saveBrowserRecipe(params: {
    name: string;
    description?: string;
    code?: string;
    variables?: string[];
    fromTrace?: boolean;
    taskId?: string;
  }) {
    const worktreePath = this.resolveTaskWorktree(params.taskId);
    let code = typeof params.code === 'string' ? params.code.trim() : '';
    let variables = Array.isArray(params.variables) ? params.variables : [];
    if (!code && params.fromTrace !== false) {
      const steps = this.browserBridge.getRecordedTrace(params.taskId);
      if (steps.length === 0) {
        throw new Error(
          'BROWSER_TRACE_EMPTY: No recent browser actions recorded for this task. Provide explicit code or run browser actions first.'
        );
      }
      const generated = generateRecipeScriptFromTrace({
        name: params.name,
        description: params.description,
        steps
      });
      code = generated.code;
      variables = Array.from(new Set([...variables, ...generated.variables]));
    }
    if (!code) {
      throw new Error('code is required to save a browser recipe.');
    }
    return this.browserRecipes.saveRecipe({
      name: params.name,
      description: params.description,
      code,
      variables,
      worktreePath
    });
  }

  async runBrowserRecipe(params: {
    name: string;
    taskId?: string;
    tabId?: string;
    vars?: Record<string, unknown>;
    timeoutMs?: number;
  }) {
    const worktreePath = this.resolveTaskWorktree(params.taskId);
    const loaded = this.browserRecipes.readRecipe(params.name, worktreePath);
    const runResult = await this.executeBrowserScript({
      code: loaded.code,
      taskId: params.taskId,
      tabId: params.tabId,
      vars: params.vars,
      timeoutMs: params.timeoutMs
    });
    return {
      recipe: loaded.summary,
      ...runResult
    };
  }

  async executeWebSearch(input: {
    query: string;
    maxResults?: number;
    provider?: WebSearchProvider;
    bypassEnabledCheck?: boolean;
  }): Promise<WebSearchResponse> {
    const settings = this.store.getSettings().webSearch;
    const res = await runUnifiedWebSearch(settings, input);
    this.log(
      res.ok ? 'info' : 'warn',
      'web-search',
      `Search (${res.providerUsed}, ${res.latencyMs}ms): "${input.query.slice(0, 60)}" -> ${res.ok ? `${res.results.length} results` : res.error}`
    );
    return res;
  }

  async executeWebFetch(input: { url: string; maxChars?: number }): Promise<WebFetchResponse> {
    const settings = this.store.getSettings().webSearch;
    const res = await runUnifiedWebFetch(settings, input);
    this.log(
      res.ok ? 'info' : 'warn',
      'web-search',
      `Fetch (${res.latencyMs}ms): "${input.url.slice(0, 80)}" -> ${res.ok ? `${res.content.length} chars` : res.error}`
    );
    return res;
  }

  getBrowserConsoleLogs(filter?: {
    taskId?: string;
    level?: string;
    limit?: number;
  }): BrowserConsoleEntry[] {
    return this.browserBridge.getConsoleLogs(filter);
  }

  installOrchestrationSkill(targetIds?: string[]): OrchestrationStatusResponse {
    const settings = this.store.getSettings();
    const res = installOrchestrationSkills({
      detectedAgents: detectAgents(),
      settings: settings.orchestration,
      targetIds
    });
    this.log(
      'info',
      'orchestration',
      `Installed/synced orchestration skill (${res.upToDateCount}/${res.detectedCount} detected targets up-to-date)`
    );
    return res;
  }

  getOrchestrationGuide(): string {
    const daemonUrl = `http://127.0.0.1:${process.env.PHASOR_PORT || '4318'}`;
    const settings = this.store.getSettings();
    return buildOrchestrationGuide({
      daemonUrl,
      settings: settings.orchestration,
      availableAgents: detectAgents()
    });
  }

  getTaskNestingDepth(taskId: string): number {
    let depth = 0;
    let cur = this.store.getTask(taskId);
    const seen = new Set<string>();
    while (cur?.parentTaskId && !seen.has(cur.id) && depth < 12) {
      seen.add(cur.id);
      depth += 1;
      cur = this.store.getTask(cur.parentTaskId);
    }
    return depth;
  }

  listWorkerSubTopics(parentTaskId: string): Array<{
    workerTaskId: string;
    title: string;
    agentId: AgentId;
    model: string | null;
    status: string;
    worktreeMode: string;
    lastMessagePreview: string | null;
  }> {
    return this.store
      .listTasks()
      .filter((t) => t.parentTaskId === parentTaskId && !t.archived)
      .map((w) => {
        const runs = this.store.listRuns(w.id);
        const latestRun = runs[runs.length - 1] ?? null;
        const nodes = this.listTreeNodes(w.id);
        const lastMsg = [...nodes].reverse().find((n) => n.type === 'message' && n.content.trim());
        return {
          workerTaskId: w.id,
          title: w.title,
          agentId: w.activeAgentId,
          model: w.activeModel,
          status: latestRun?.status ?? w.status,
          worktreeMode: w.worktreeMode,
          lastMessagePreview: lastMsg?.content.trim().slice(0, 400) ?? null
        };
      });
  }

  spawnWorkerSubTopic(
    parentTaskId: string,
    input: {
      title: string;
      agentId: AgentId;
      prompt: string;
      worktreeMode?: 'shared_parent' | 'isolated';
      model?: string;
      autoReportToParent?: boolean;
      autoWakeParent?: boolean;
    }
  ): { worker: Task; run: Run | null } {
    const parent = this.store.getTask(parentTaskId);
    if (!parent) {
      throw new Error(`Parent task not found: ${parentTaskId}`);
    }
    const orchSettings = this.store.getSettings().orchestration;
    const currentDepth = this.getTaskNestingDepth(parent.id);
    if (currentDepth >= orchSettings.maxWorkerDepth) {
      throw new Error(
        `Worker nesting depth limit reached (${currentDepth}/${orchSettings.maxWorkerDepth}). Increase maxWorkerDepth in Settings -> Orchestration to allow deeper delegation.`
      );
    }

    const rootParent = parent.parentTaskId
      ? (this.store.getTask(parent.parentTaskId) ?? parent)
      : parent;

    const worker = this.createSubTopic(rootParent.id, {
      title: input.title.trim(),
      subTopicKind: 'delegate',
      worktreeMode: input.worktreeMode ?? 'shared_parent',
      activeAgentId: input.agentId,
      ...(input.model ? { activeModel: input.model } : {}),
      executionMode: 'full-auto',
      initialPrompt: input.prompt
    });

    const shouldReport =
      input.autoReportToParent !== undefined
        ? input.autoReportToParent
        : orchSettings.autoReportToParent;
    const shouldWake =
      input.autoWakeParent !== undefined
        ? input.autoWakeParent
        : orchSettings.autoWakeCoordinator;

    if (shouldReport) {
      this.autoReportWorkers.set(worker.id, {
        wakeParent: shouldWake
      });
    }

    this.appendNode({
      taskId: rootParent.id,
      runId: `worker-spawn:${worker.id}`,
      parentId: this.trees.getLatestNode(rootParent.id)?.id ?? null,
      type: 'status',
      agentId: worker.activeAgentId,
      title: `Started worker ${worker.title}`,
      content: input.prompt.trim().slice(0, 2000),
      meta: {
        workerStarted: true,
        workerTaskId: worker.id,
        workerTitle: worker.title,
        workerAgentId: worker.activeAgentId,
        workerModel: worker.activeModel ?? null,
        worktreeMode: worker.worktreeMode
      }
    });

    const runs = this.store.listRuns(worker.id);
    return { worker, run: runs[runs.length - 1] ?? null };
  }

  private tryWakeParentAfterWorkers(parentTaskId: string): void {
    if (!this.pendingWorkerSynthesisParents.has(parentTaskId)) return;
    const parent = this.store.getTask(parentTaskId);
    if (!parent) {
      this.pendingWorkerSynthesisParents.delete(parentTaskId);
      return;
    }
    const parentStillRunning = this.store
      .listRuns(parent.id)
      .some((r) => r.status === 'running');
    if (parentStillRunning) return;

    const stillRunningSibling = this.store.listTasks().some((t) => {
      if (t.parentTaskId !== parent.id || t.archived) return false;
      return (
        this.autoReportWorkers.has(t.id) ||
        this.store.listRuns(t.id).some((r) => r.status === 'running')
      );
    });
    if (stillRunningSibling) return;

    this.pendingWorkerSynthesisParents.delete(parentTaskId);

    const siblingWorkers = this.store
      .listTasks()
      .filter((t) => t.parentTaskId === parent.id && !t.archived);
    if (siblingWorkers.length === 0) return;

    const workerDigests = siblingWorkers.map((w) => {
      const wNodes = this.listTreeNodes(w.id);
      const wRuns = this.store.listRuns(w.id);
      const wLastRun = wRuns[wRuns.length - 1];
      const wStatus = wLastRun?.status ?? w.status;
      const wFullReport = collectDelegationRunReport(wNodes, 12_000);
      const wBody =
        wStatus === 'completed'
          ? wFullReport || `Worker "${w.title}" completed.`
          : `Worker "${w.title}" (${wStatus}${wLastRun?.errorMessage ? `: ${wLastRun.errorMessage}` : ''}).${wFullReport ? `\n\n${wFullReport}` : ''}`;
      const branchHint =
        w.worktreeMode === 'isolated' && w.branchName
          ? ` | Isolated worktree branch: ${w.branchName} (review & merge into ${parent.branchName} if ready)`
          : ' | Shared parent workspace';
      return `### Worker: ${w.title} (${w.activeAgentId}, status: ${wStatus})${branchHint}\n${wBody}`;
    });

    const hasIsolatedWorker = siblingWorkers.some((w) => w.worktreeMode === 'isolated' && w.branchName);
    const mergeInstruction = hasIsolatedWorker
      ? ' If any isolated worker branches have ready code changes, review and merge them into the parent branch as appropriate.'
      : '';
    const wakePrompt = `[All Delegated Workers Completed]\n\n${workerDigests.join('\n\n')}\n\nAll ${siblingWorkers.length} delegated sub-topic workers under "${parent.title}" have finished.${mergeInstruction}\nDo NOT call phasor_list_workers or sleep/poll again. Directly present a clear, concise final summary in the user's language covering each sub-topic worker's result.`;
    setTimeout(() => {
      try {
        this.startRun(
          parent.id,
          {
            prompt: wakePrompt,
            executionMode: 'full-auto'
          },
          {
            skipActiveRunConflict: true,
            isDelegationSynthesis: true
          }
        );
      } catch {
        // Ignore if parent task was deleted
      }
    }, 80).unref?.();
  }

  private notifyParentOnWorkerFinished(
    workerTaskId: string,
    finalStatus: 'completed' | 'failed' | 'rate_limited' | 'cancelled',
    errorMessage?: string | null
  ): void {
    const reportCfg = this.autoReportWorkers.get(workerTaskId);
    if (!reportCfg) return;
    // One-shot guard so a worker finish event can never trigger a loop
    this.autoReportWorkers.delete(workerTaskId);

    const worker = this.store.getTask(workerTaskId);
    if (!worker?.parentTaskId) return;
    const parent = this.store.getTask(worker.parentTaskId);
    if (!parent) return;

    const workerNodes = this.listTreeNodes(worker.id);
    const workerRuns = this.store.listRuns(worker.id);
    const latestWorkerRun = workerRuns[workerRuns.length - 1];
    const fullWorkerReport = collectDelegationRunReport(workerNodes, 24_000);
    const summaryBody =
      finalStatus === 'completed'
        ? fullWorkerReport || `Worker "${worker.title}" completed.`
        : `Worker "${worker.title}" ${finalStatus}${errorMessage ? `: ${errorMessage}` : ''}.${fullWorkerReport ? `\n\n${fullWorkerReport}` : ''}`;

    const startMs = latestWorkerRun?.startedAt ? Date.parse(latestWorkerRun.startedAt) : Number.NaN;
    const endMs = latestWorkerRun?.endedAt ? Date.parse(latestWorkerRun.endedAt) : Date.now();
    const durationMs =
      !Number.isNaN(startMs) && !Number.isNaN(endMs) ? Math.max(0, endMs - startMs) : 0;
    const toolCalls = workerNodes.filter((n) => n.type === 'tool_call').length;
    const thoughts = workerNodes.filter((n) => n.type === 'thought').length;
    const stepCount = toolCalls > 0 ? toolCalls : thoughts;

    let workerChangedFiles: string[] = [];
    try {
      workerChangedFiles = listGitChangedFiles(worker.worktreePath);
    } catch {
      // Non-git workspace
    }

    this.appendNode({
      taskId: parent.id,
      runId: `worker-report:${worker.id}`,
      parentId: this.trees.getLatestNode(parent.id)?.id ?? null,
      type: 'handover',
      agentId: worker.activeAgentId,
      title: `Update from worker ${worker.title}`,
      content: summaryBody,
      meta: {
        workerUpdate: true,
        workerTaskId: worker.id,
        workerTitle: worker.title,
        workerAgentId: worker.activeAgentId,
        workerModel: worker.activeModel ?? latestWorkerRun?.model ?? null,
        workerStatus: finalStatus,
        worktreeMode: worker.worktreeMode,
        workerBranch: worker.branchName,
        parentBranch: parent.branchName,
        changedFilesCount: workerChangedFiles.length,
        changedFiles: workerChangedFiles.slice(0, 12),
        durationMs,
        stepCount
      }
    });

    const existingTimer = this.autoArchiveTimers.get(workerTaskId);
    if (existingTimer) {
      clearTimeout(existingTimer);
      this.autoArchiveTimers.delete(workerTaskId);
    }
    const autoArchiveMin = this.store.getSettings().orchestration?.autoArchiveCompletedMinutes ?? 0;
    if (autoArchiveMin > 0 && finalStatus === 'completed') {
      const timer = setTimeout(() => {
        this.autoArchiveTimers.delete(workerTaskId);
        const curWorker = this.store.getTask(workerTaskId);
        const stillRunning = this.store.listRuns(workerTaskId).some((r) => r.status === 'running');
        if (curWorker && !curWorker.archived && !stillRunning) {
          this.updateTask(workerTaskId, { archived: true });
        }
      }, autoArchiveMin * 60_000);
      timer.unref?.();
      this.autoArchiveTimers.set(workerTaskId, timer);
    }

    if (!reportCfg.wakeParent) return;

    this.pendingWorkerSynthesisParents.add(parent.id);
    this.tryWakeParentAfterWorkers(parent.id);
  }

  mergeWorktreeToBranch(taskId: string, input: MergeWorktreeInput): MergeWorktreeResult {
    const task = this.store.getTask(taskId);
    if (!task) {
      throw new Error('Task not found');
    }
    const result = mergeWorktreeIntoBranch({
      repoPath: task.repoPath,
      worktreePath: task.worktreePath,
      sourceBranch: task.branchName,
      targetRepoPath: task.repoPath,
      targetBranch: input.targetBranch,
      autoCommitDirty: input.autoCommitDirty,
      commitMessage: input.commitMessage || `chore: complete ${task.title}`,
      cleanupWorktree: input.cleanupWorktree
    });

    if (result.cleanedWorktree) {
      this.updateTask(task.id, {
        worktreePath: task.repoPath,
        useWorktree: false,
        branchName: result.targetBranch,
        status: 'done'
      } as UpdateTaskInput);
      // Direct store update for non-UpdateTaskInput fields worktreePath/useWorktree/branchName
      const fresh = this.store.getTask(task.id);
      if (fresh) {
        const updated: Task = {
          ...fresh,
          worktreePath: task.repoPath,
          useWorktree: false,
          branchName: result.targetBranch,
          status: 'done',
          updatedAt: new Date().toISOString()
        };
        this.store.upsertTask(updated);
        this.broadcast({ event: 'task.updated', payload: updated });
      }
    }

    this.appendNode({
      taskId: task.id,
      runId: 'git-merge',
      parentId: this.trees.getLatestNode(task.id)?.id ?? null,
      type: 'status',
      agentId: task.activeAgentId,
      title: `Merged ${result.sourceBranch} → ${result.targetBranch}`,
      content: result.message,
      meta: {
        sourceBranch: result.sourceBranch,
        targetBranch: result.targetBranch,
        mergedCommit: result.mergedCommit,
        cleanedWorktree: result.cleanedWorktree
      }
    });
    this.log('info', 'git', result.message);
    return result;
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

    let gitMergeSummary: string | null = null;
    if (
      sub.useWorktree &&
      input.mergeGitBranch !== false &&
      path.resolve(sub.worktreePath) !== path.resolve(parent.worktreePath) &&
      sub.branchName &&
      parent.branchName &&
      sub.branchName !== parent.branchName &&
      fs.existsSync(sub.worktreePath) &&
      fs.existsSync(parent.worktreePath)
    ) {
      const mergeRes = mergeWorktreeIntoBranch({
        repoPath: sub.repoPath,
        worktreePath: sub.worktreePath,
        sourceBranch: sub.branchName,
        targetRepoPath: parent.worktreePath,
        targetBranch: parent.branchName,
        autoCommitDirty: true,
        commitMessage: `chore: merge sub-topic "${sub.title}"`,
        cleanupWorktree: Boolean(input.cleanupWorktree)
      });
      gitMergeSummary = mergeRes.message;
      if (mergeRes.cleanedWorktree) {
        const updatedSub: Task = {
          ...sub,
          worktreePath: parent.worktreePath,
          useWorktree: false,
          branchName: parent.branchName,
          status: 'done',
          updatedAt: new Date().toISOString()
        };
        this.store.upsertTask(updatedSub);
        this.broadcast({ event: 'task.updated', payload: updatedSub });
      }
    }

    const subNodes = this.listTreeNodes(sub.id);
    const lastMessages = subNodes
      .filter((n) => n.type === 'message')
      .slice(-2)
      .map((n) => n.content.trim())
      .filter(Boolean);
    const diff = fs.existsSync(sub.worktreePath) ? captureGitDiff(sub.worktreePath) : null;
    const parts: string[] = [];
    if (gitMergeSummary) {
      parts.push(`**Git Merge**: ${gitMergeSummary}`);
    }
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

    // Persist the user's latest provider/profile, model, and effort choice per agent
    if (
      patch.activeProfileId !== undefined ||
      patch.activeModel !== undefined ||
      patch.reasoningEffort !== undefined
    ) {
      this.rememberAgentSelection(updated.activeAgentId, {
        ...(patch.activeProfileId !== undefined ? { profileId: updated.activeProfileId } : {}),
        ...(patch.activeModel !== undefined ? { model: updated.activeModel } : {}),
        ...(patch.reasoningEffort !== undefined ? { reasoningEffort: updated.reasoningEffort } : {})
      });
    }

    // Daemon-side Board Column Auto-Handover (supports columnAgents, autoStartOnRunning, autoReviewOnReview)
    if (patch.status && patch.status !== existing.status) {
      this.maybeTriggerBoardColumnAutomation(updated, existing.status, patch.status);
    }

    return updated;
  }

  private maybeTriggerBoardColumnAutomation(
    task: Task,
    previousStatus: Task['status'],
    newStatus: Task['status']
  ): void {
    const boardCfg = this.store.getSettings().board;
    const now = Date.now();
    const cooldownKey = `${task.id}:${newStatus}`;
    const lastTriggered = this.boardTriggerCooldown.get(cooldownKey) ?? 0;
    if (now - lastTriggered < 10_000) return;

    const hasRunning = this.store
      .listRuns(task.id)
      .some((r) => r.status === 'running' || r.status === 'queued');
    if (hasRunning) return;

    const colAgent = boardCfg?.columnAgents?.[newStatus];
    if (colAgent) {
      this.boardTriggerCooldown.set(cooldownKey, now);
      const promptForCol =
        newStatus === 'review'
          ? boardCfg?.reviewPrompt ||
            '请审查当前工作区的代码变更与架构边界，总结改动亮点、潜在风险及验收结论。'
          : `Task moved to "${newStatus}" column. Please continue and complete the work for "${task.title}".`;
      this.appendNode({
        taskId: task.id,
        runId: 'board-column-handoff',
        parentId: this.trees.getLatestNode(task.id)?.id ?? null,
        type: 'status',
        agentId: colAgent,
        title: `Board Handoff → ${colAgent}`,
        content: `Status changed (${previousStatus} → ${newStatus}); automatically assigned to ${colAgent}.`,
        meta: { fromStatus: previousStatus, toStatus: newStatus, columnAgent: colAgent }
      });
      this.startRun(task.id, { prompt: promptForCol, agentId: colAgent });
      return;
    }

    if (newStatus === 'running' && boardCfg.autoStartOnRunning && task.description.trim()) {
      this.boardTriggerCooldown.set(cooldownKey, now);
      this.log('info', 'board', `Auto-starting run for task "${task.title}" moved to running`);
      this.startRun(task.id, {
        agentId: task.activeAgentId,
        prompt: task.description
      });
    } else if (newStatus === 'review' && boardCfg.autoReviewOnReview) {
      this.boardTriggerCooldown.set(cooldownKey, now);
      const reviewAgent = boardCfg.reviewAgentId ?? task.activeAgentId;
      this.log(
        'info',
        'board',
        `Auto-handover review for task "${task.title}" -> ${reviewAgent}`
      );
      this.startRun(task.id, {
        agentId: reviewAgent,
        prompt: boardCfg.reviewPrompt
      });
    }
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
const RUN_ID = process.env.PHASOR_RUN_ID || '';
const ACCESS_TOKEN = (process.env.PHASOR_ACCESS_TOKEN || '').trim();

const LOCAL_TOOLS = [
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
    description:
      '[EXPLICIT SUB-TOPIC ONLY] Spawn a collaborating sub-topic under the current Phasor task. After spawning all requested sub-topics, briefly tell the user what was created and END YOUR TURN immediately without polling or sleeping — Phasor will collect all results and wake you automatically.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        initialPrompt: { type: 'string' },
        prompt: { type: 'string' },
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
const LOCAL_TOOL_NAMES = new Set(LOCAL_TOOLS.map((t) => t.name));

function send(obj) {
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...obj }) + '\\n');
}

function authHeaders(extra) {
  return {
    'Content-Type': 'application/json',
    'X-Phasor-Mcp-Bridge': 'stdio',
    ...(TASK_ID ? { 'X-Phasor-Task-Id': TASK_ID } : {}),
    ...(RUN_ID ? { 'X-Phasor-Run-Id': RUN_ID } : {}),
    ...(ACCESS_TOKEN ? { Authorization: 'Bearer ' + ACCESS_TOKEN } : {}),
    ...(extra || {})
  };
}

async function callApi(urlPath, init) {
  const res = await fetch(DAEMON_URL + urlPath, {
    ...init,
    headers: authHeaders(init && init.headers ? init.headers : null)
  });
  const text = await res.text();
  if (!res.ok) throw new Error('HTTP ' + res.status + ': ' + text);
  return text ? JSON.parse(text) : {};
}

async function callDaemonMcp(payload) {
  const res = await fetch(DAEMON_URL + '/api/mcp/rpc', {
    method: 'POST',
    headers: authHeaders(null),
    body: JSON.stringify(payload)
  });
  const text = await res.text();
  if (!res.ok) throw new Error('Daemon MCP HTTP ' + res.status + ': ' + text);
  return text ? JSON.parse(text) : null;
}

async function listAllTools() {
  const merged = [...LOCAL_TOOLS];
  const seen = new Set(LOCAL_TOOL_NAMES);
  try {
    const rpc = await callDaemonMcp({ jsonrpc: '2.0', id: 'list', method: 'tools/list', params: {} });
    const daemonTools = rpc && rpc.result && Array.isArray(rpc.result.tools) ? rpc.result.tools : [];
    for (const tool of daemonTools) {
      if (tool && typeof tool.name === 'string' && !seen.has(tool.name)) {
        seen.add(tool.name);
        merged.push(tool);
      }
    }
  } catch {
    // Keep local workbench tools available even if daemon MCP probe temporarily fails
  }
  return merged;
}

async function handleLocalToolCall(name, args) {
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
    const promptText = String(args.initialPrompt || args.prompt || '').trim();
    if (promptText) {
      const spawned = await callApi('/api/tasks/' + encodeURIComponent(targetId) + '/workers', {
        method: 'POST',
        body: JSON.stringify({
          title: args.title,
          agentId: args.agentId || undefined,
          worktreeMode: args.worktreeMode || 'shared_parent',
          prompt: promptText,
          autoReportToParent: true,
          autoWakeParent: true
        })
      });
      const worker = spawned.worker || spawned;
      return {
        ok: true,
        subTopicId: worker.id,
        workerTaskId: worker.id,
        runId: spawned.run ? spawned.run.id : null,
        title: worker.title,
        agentId: worker.activeAgentId,
        status: worker.status,
        note: 'Sub-topic worker started asynchronously. Do NOT poll or sleep — briefly tell the user what sub-topics were opened and end your turn immediately. Phasor will automatically deliver all reports and wake you up for final synthesis once all finish.'
      };
    }
    const sub = await callApi('/api/tasks/' + encodeURIComponent(targetId) + '/subtopics', {
      method: 'POST',
      body: JSON.stringify({
        title: args.title,
        subTopicKind: 'delegate',
        worktreeMode: args.worktreeMode || 'shared_parent',
        activeAgentId: args.agentId || undefined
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
        serverInfo: { name: 'phasor-workbench', version: '1.1.0' },
        capabilities: { tools: {} }
      }
    });
    return;
  }
  if (method === 'notifications/initialized') return;
  if (method === 'tools/list') {
    const tools = await listAllTools();
    send({ id, result: { tools } });
    return;
  }
  if (method === 'tools/call') {
    const toolName = params && params.name;
    const rawArgs = (params && params.arguments) || {};
    if (LOCAL_TOOL_NAMES.has(toolName)) {
      try {
        const data = await handleLocalToolCall(toolName, rawArgs);
        send({ id, result: { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] } });
      } catch (err) {
        send({ id, result: { isError: true, content: [{ type: 'text', text: err && err.message ? err.message : String(err) }] } });
      }
      return;
    }
    try {
      const forwardedArgs = TASK_ID && rawArgs && !rawArgs.taskId ? { ...rawArgs, taskId: TASK_ID } : rawArgs;
      const rpc = await callDaemonMcp({
        jsonrpc: '2.0',
        id: id !== undefined ? id : 'call',
        method: 'tools/call',
        params: { name: toolName, arguments: forwardedArgs }
      });
      if (rpc && rpc.result !== undefined) {
        send({ id, result: rpc.result });
      } else if (rpc && rpc.error) {
        send({ id, result: { isError: true, content: [{ type: 'text', text: rpc.error.message || 'MCP call failed' }] } });
      } else {
        send({ id, result: { isError: true, content: [{ type: 'text', text: 'Empty response from Phasor daemon MCP.' }] } });
      }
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

      const skillContent = buildWorkbenchSkillStub();
      if (process.env.VITEST) {
        for (const dir of [
          path.join(os.homedir(), '.phasor', 'skills', 'phasor-workbench'),
          path.join(os.homedir(), '.agents', 'skills', 'phasor-workbench')
        ]) {
          fs.mkdirSync(dir, { recursive: true });
          fs.writeFileSync(path.join(dir, 'SKILL.md'), skillContent, 'utf8');
        }
      } else {
        syncWorkbenchSkillToAllAgents(skillContent);
        syncInstalledBuiltinSkills();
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
      }, 16);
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
    const changedCountByDir = new Map<string, number>();
    return this.store.listTasks().map((task) => {
      const resolvedWorktree = path.resolve(task.worktreePath);
      const isolated = resolvedWorktree !== path.resolve(task.repoPath);
      const exists = fs.existsSync(resolvedWorktree);
      let changedFilesCount = 0;
      if (exists) {
        const cachedCount = changedCountByDir.get(resolvedWorktree);
        if (cachedCount !== undefined) {
          changedFilesCount = cachedCount;
        } else {
          changedFilesCount = listGitChangedFiles(resolvedWorktree).length;
          changedCountByDir.set(resolvedWorktree, changedFilesCount);
        }
      }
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
    disposeAcpSessionPool(`${taskId}:`);
    const isSharedChild =
      Boolean(existing.parentTaskId) && existing.worktreeMode === 'shared_parent';
    if (!isSharedChild) {
      removeWorktree(existing.repoPath, existing.worktreePath);
    }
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

  async commitTaskChangesAsync(
    taskId: string,
    message: string
  ): Promise<{ commitSha: string; summary: string }> {
    const task = this.store.getTask(taskId);
    if (!task) {
      throw new Error(`Task not found: ${taskId}`);
    }
    const gitCfg = this.store.getSettings().git;
    const result = await commitWorktreeChangesAsync({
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

  getBuiltinMcpBridgeInfo(): {
    scriptPath: string;
    targets: BuiltinMcpTargetStatus[];
  } {
    const available = new Set(detectAgents().filter((a) => a.available).map((a) => a.id));
    return {
      scriptPath: this.getWorkbenchMcpScriptPath(),
      targets: inspectBuiltinMcpTargets(available)
    };
  }

  syncBuiltinMcpToLocal(targetIds?: string[]): {
    syncedPaths: string[];
    targets: BuiltinMcpTargetStatus[];
  } {
    this.ensureWorkbenchControlSkill();
    const available = new Set(detectAgents().filter((a) => a.available).map((a) => a.id));
    const res = syncBuiltinMcpToTargets({
      command: 'node',
      args: [this.getWorkbenchMcpScriptPath()],
      availableAgentIds: available,
      targetIds
    });
    this.log(
      'info',
      'mcp',
      `Synced built-in phasor-workbench MCP to ${res.syncedPaths.length} local agent config(s)`
    );
    return res;
  }

  getLanAccessInfo(
    host: string,
    port: number,
    extra?: { boundHost?: string; rebindError?: string | null }
  ): LanAccessInfo {
    const allowLanAccess = this.store.getSettings().channels.allowLanAccess;
    const boundHost = extra?.boundHost ?? host;
    const lanInterfaces = getLanInterfaces(port);
    const nonVirtual = lanInterfaces.filter((item) => item.kind !== 'virtual');
    const ordered =
      nonVirtual.length > 0
        ? [...nonVirtual, ...lanInterfaces.filter((item) => item.kind === 'virtual')]
        : lanInterfaces;
    const desiredHost = allowLanAccess ? '0.0.0.0' : '127.0.0.1';
    return {
      host: boundHost,
      boundHost,
      port,
      lanUrls: ordered.map((item) => item.url),
      lanInterfaces,
      allowLanAccess,
      needsRebind: boundHost !== desiredHost,
      rebindError: extra?.rebindError ?? null,
      platform: process.platform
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
      logs: this.logger.listRecent()
    };
  }

  getUsageAnalytics(query?: {
    range?: UsageTimeRange;
    agentId?: string | null;
    repoPath?: string | null;
  }): UsageAnalyticsResponse {
    return computeUsageAnalytics({
      runs: this.store.listRuns(),
      tasks: this.store.listTasks(),
      artifacts: this.store.listArtifacts(),
      providers: this.store.getSettings().providers ?? [],
      treesDir: path.join(this.dataDir, 'trees'),
      range: query?.range ?? '7d',
      agentId: query?.agentId ?? null,
      repoPath: query?.repoPath ?? null
    });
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
    this.logger.clearMemory();
    this.log('info', 'system', 'Cleared discovery cache and runtime log buffer.');
    return { ok: true };
  }

  deleteTask(id: string): boolean {
    const existing = this.store.getTask(id);
    if (!existing) return false;
    this.cancelTaskRuns(id);
    disposeAcpSessionPool(`${id}:`);
    this.queuedRuns.delete(id);
    this.autoReportWorkers.delete(id);
    const archiveTimer = this.autoArchiveTimers.get(id);
    if (archiveTimer) {
      clearTimeout(archiveTimer);
      this.autoArchiveTimers.delete(id);
    }
    for (const [qId, qEntry] of this.pendingQuestions.entries()) {
      if (qEntry.request.taskId === id) {
        this.resolveUserQuestion(qId, { answers: {}, cancelled: true });
      }
    }
    for (const [batchId, batch] of this.delegationBatches.entries()) {
      if (batch.taskId === id) {
        this.delegationBatches.delete(batchId);
        for (const [rId, mappedBatchId] of this.runToDelegationBatch.entries()) {
          if (mappedBatchId === batchId) {
            this.runToDelegationBatch.delete(rId);
          }
        }
      }
    }
    for (const [key, node] of this.inFlightNodes.entries()) {
      if (node.taskId === id) {
        this.inFlightNodes.delete(key);
      }
    }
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
    this.invalidateWorkspaceFilesCache(id);
    this.trees.remove(id);
    const ok = this.store.deleteTask(id);
    if (ok) {
      this.broadcast({ event: 'task.deleted', payload: { id } });
      if (existing.parentTaskId) {
        this.tryWakeParentAfterWorkers(existing.parentTaskId);
      }
    }
    return ok;
  }

  listRuns(taskId?: string): Run[] {
    return this.store.listRuns(taskId);
  }

  undoToPromptNode(
    taskId: string,
    nodeId: string
  ): {
    task: Task;
    nodes: EventNode[];
    runs: Run[];
    restoredContent: string;
  } {
    const task = this.store.getTask(taskId);
    if (!task) {
      throw new Error(`Task not found: ${taskId}`);
    }
    this.cancelTaskRuns(taskId);
    for (const [key, inflight] of this.inFlightNodes.entries()) {
      if (inflight.taskId === taskId) {
        this.inFlightNodes.delete(key);
      }
    }

    const allNodes = this.trees.list(taskId);
    const targetIdx = allNodes.findIndex((n) => n.id === nodeId && n.type === 'prompt');
    if (targetIdx < 0) {
      throw new Error(`Prompt node not found: ${nodeId}`);
    }

    const targetNode = allNodes[targetIdx];
    const keptNodes = allNodes.slice(0, targetIdx);
    const removedNodes = allNodes.slice(targetIdx);

    const keptRunIds = new Set(keptNodes.map((n) => n.runId).filter(Boolean));
    const removedRunIds = new Set(
      removedNodes
        .map((n) => n.runId)
        .filter((rid): rid is string => Boolean(rid) && !keptRunIds.has(rid))
    );

    this.trees.replace(taskId, keptNodes);
    this.store.deleteRunsByIds(taskId, removedRunIds);

    const updatedTask: Task = {
      ...task,
      status: keptNodes.length > 0 ? 'review' : 'todo',
      sessionIds: {},
      updatedAt: new Date().toISOString()
    };
    this.store.upsertTask(updatedTask);
    this.broadcast({ event: 'task.updated', payload: updatedTask });

    return {
      task: updatedTask,
      nodes: keptNodes,
      runs: this.store.listRuns(taskId),
      restoredContent: targetNode.content
    };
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

  listPendingQuestions(taskId?: string): UserQuestionRequest[] {
    const all = [...this.pendingQuestions.values()].map((e) => e.request);
    return taskId ? all.filter((q) => q.taskId === taskId) : all;
  }

  requestUserQuestion(params: {
    taskId: string;
    runId?: string | null;
    agentId?: AgentId;
    title?: string;
    questions: UserQuestionItem[];
    timeoutMs?: number;
  }): Promise<{ answers: Record<string, string[]>; cancelled: boolean }> {
    const task = this.store.getTask(params.taskId);
    const agentId = params.agentId ?? task?.activeAgentId ?? 'simulator';
    const questionId = `q_${crypto.randomUUID().slice(0, 10)}`;
    const req: UserQuestionRequest = {
      id: questionId,
      taskId: params.taskId,
      runId: params.runId ?? null,
      agentId,
      title: params.title?.trim() || params.questions[0]?.question || 'User Decision Required',
      questions: params.questions,
      status: 'pending',
      createdAt: new Date().toISOString(),
      resolvedAt: null
    };
    this.broadcast({ event: 'question.requested', payload: req });
    return new Promise((resolve) => {
      const timeout = setTimeout(() => {
        if (this.pendingQuestions.has(questionId)) {
          this.pendingQuestions.delete(questionId);
          this.broadcast({
            event: 'question.resolved',
            payload: { ...req, status: 'cancelled', resolvedAt: new Date().toISOString() }
          });
          resolve({ answers: {}, cancelled: true });
        }
      }, params.timeoutMs ?? 10 * 60_000);
      timeout.unref?.();
      this.pendingQuestions.set(questionId, {
        request: req,
        resolve: (result) => {
          clearTimeout(timeout);
          resolve(result);
        }
      });
    });
  }

  resolveUserQuestion(questionId: string, input: ResolveUserQuestionInput): UserQuestionRequest | null {
    const entry = this.pendingQuestions.get(questionId);
    if (!entry) return null;
    this.pendingQuestions.delete(questionId);
    const resolvedReq: UserQuestionRequest = {
      ...entry.request,
      status: input.cancelled ? 'cancelled' : 'answered',
      answers: input.answers,
      resolvedAt: new Date().toISOString()
    };
    this.broadcast({ event: 'question.resolved', payload: resolvedReq });
    entry.resolve({ answers: input.answers, cancelled: Boolean(input.cancelled) });
    return resolvedReq;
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
          try {
            const realRoot = fs.realpathSync(root);
            const realTarget = fs.realpathSync(resolved);
            const realRel = path.relative(realRoot, realTarget);
            if (!realRel || realRel.startsWith('..') || path.isAbsolute(realRel)) {
              continue;
            }
            return fs.readFileSync(realTarget, 'utf8').slice(0, 262_144);
          } catch {
            continue;
          }
        }
      }
    }
    return null;
  }

  resolveRawMediaFile(
    rawFilePath: string,
    taskId?: string
  ): { resolvedPath: string; mimeType: string; size: number } | null {
    let cleaned = rawFilePath.trim();
    if (!cleaned) return null;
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
    cleaned = cleaned.replace(/[#?].*$/, '').trim();
    if (!cleaned) return null;

    const MIME_BY_EXT: Record<string, string> = {
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.webp': 'image/webp',
      '.gif': 'image/gif',
      '.svg': 'image/svg+xml',
      '.ico': 'image/x-icon',
      '.bmp': 'image/bmp',
      '.avif': 'image/avif',
      '.mp4': 'video/mp4',
      '.webm': 'video/webm',
      '.mov': 'video/quicktime',
      '.m4v': 'video/mp4',
      '.mp3': 'audio/mpeg',
      '.wav': 'audio/wav',
      '.ogg': 'audio/ogg',
      '.m4a': 'audio/mp4',
      '.flac': 'audio/flac',
      '.aac': 'audio/aac',
      '.pdf': 'application/pdf',
      '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      '.xls': 'application/vnd.ms-excel',
      '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      '.csv': 'text/csv; charset=utf-8',
      '.tsv': 'text/tab-separated-values; charset=utf-8',
      '.glb': 'model/gltf-binary',
      '.gltf': 'model/gltf+json',
      '.stl': 'model/stl',
      '.obj': 'text/plain; charset=utf-8',
      '.ttf': 'font/ttf',
      '.otf': 'font/otf',
      '.woff': 'font/woff',
      '.woff2': 'font/woff2',
      '.zip': 'application/zip',
      '.tar': 'application/x-tar',
      '.gz': 'application/gzip',
      '.tgz': 'application/gzip'
    };

    const isInside = (candidate: string, root: string): boolean => {
      const normCand = process.platform === 'win32' ? candidate.toLowerCase() : candidate;
      const normRoot = process.platform === 'win32' ? root.toLowerCase() : root;
      const rel = path.relative(normRoot, normCand);
      if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return false;
      try {
        if (!fs.existsSync(normRoot) || !fs.existsSync(normCand)) return false;
        const realRoot = fs.realpathSync(normRoot);
        const realCand = fs.realpathSync(normCand);
        const realRel = path.relative(realRoot, realCand);
        return Boolean(realRel) && !realRel.startsWith('..') && !path.isAbsolute(realRel);
      } catch {
        return false;
      }
    };

    const workspaceRoots: string[] = [];
    if (taskId) {
      const task = this.store.getTask(taskId);
      if (task) {
        workspaceRoots.push(path.resolve(task.worktreePath), path.resolve(task.repoPath));
      }
    }
    const home = os.homedir();
    const mediaArtifactRoots = [
      path.resolve(this.dataDir, 'browser-captures'),
      path.resolve(this.dataDir, 'attachments'),
      path.resolve(home, '.phasor'),
      path.resolve(home, '.gemini', 'antigravity', 'brain'),
      path.resolve(home, '.codebuddy'),
      path.resolve(home, '.workbuddy'),
      path.resolve(home, '.omp'),
      path.resolve(home, '.grok')
    ];

    const tryCandidate = (resolved: string, allowAnyExt: boolean): { resolvedPath: string; mimeType: string; size: number } | null => {
      const ext = path.extname(resolved).toLowerCase();
      const mimeType = MIME_BY_EXT[ext] ?? (allowAnyExt ? 'application/octet-stream' : null);
      if (!mimeType) return null;
      try {
        if (!fs.existsSync(resolved)) return null;
        const stat = fs.statSync(resolved);
        if (!stat.isFile()) return null;
        return { resolvedPath: resolved, mimeType, size: stat.size };
      } catch {
        return null;
      }
    };

    // 1. Resolve inside task worktree / repo roots (supports both relative & absolute paths)
    for (const root of workspaceRoots) {
      const resolved = path.isAbsolute(cleaned) ? path.resolve(cleaned) : path.resolve(root, cleaned);
      if (isInside(resolved, root)) {
        const hit = tryCandidate(resolved, true);
        if (hit) return hit;
      }
    }

    // 2. For absolute paths outside the task repo, strictly restrict to known safe media artifact dirs & media MIME types
    if (path.isAbsolute(cleaned)) {
      const resolved = path.resolve(cleaned);
      if (mediaArtifactRoots.some((root) => isInside(resolved, root))) {
        const hit = tryCandidate(resolved, false);
        if (hit) return hit;
      }
    }

    return null;
  }

  async inspectTaskDatabase(
    taskId: string,
    relFilePath: string,
    table?: string | null,
    limit = 100
  ): Promise<DatabaseInspectResult | null> {
    const target = this.resolveSafeWorktreeTarget(taskId, relFilePath);
    if (!target || !fs.existsSync(target.resolved) || !fs.statSync(target.resolved).isFile()) {
      return null;
    }
    return inspectDatabaseFile({
      filePath: target.resolved,
      table,
      limit
    });
  }

  writeWorkspaceFile(taskId: string, relFilePath: string, content: string): boolean {
    const target = this.resolveSafeWorktreeTarget(taskId, relFilePath);
    if (!target) return false;
    fs.mkdirSync(path.dirname(target.resolved), { recursive: true });
    fs.writeFileSync(target.resolved, content, 'utf8');
    this.invalidateWorkspaceFilesCache(taskId);
    return true;
  }

  private resolveSafeWorktreeTarget(taskId: string, relPath: string): { root: string; resolved: string; rel: string } | null {
    const task = this.store.getTask(taskId);
    if (!task) return null;
    const root = path.resolve(task.worktreePath);
    const cleaned = relPath.trim().replace(/^[/\\]+/, '');
    if (!cleaned) return null;
    const resolved = path.resolve(root, cleaned);
    const rel = path.relative(root, resolved);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
      return null;
    }
    const segments = rel.split(/[\\/]/).filter(Boolean);
    if (segments.some((seg) => /^\.git$/i.test(seg) || /^git~\d+$/i.test(seg))) {
      return null;
    }
    if (fs.existsSync(root)) {
      try {
        const realRoot = fs.realpathSync(root);
        // Resolve the target itself if it exists, otherwise its deepest existing ancestor directory
        let cur = resolved;
        while (!fs.existsSync(cur)) {
          const parent = path.dirname(cur);
          if (parent === cur) return null;
          cur = parent;
        }
        const realCur = fs.realpathSync(cur);
        const realRel = path.relative(realRoot, realCur);
        if (realRel.startsWith('..') || path.isAbsolute(realRel)) {
          return null;
        }
      } catch {
        return null;
      }
    }
    return { root, resolved, rel };
  }

  createWorkspaceDirectory(taskId: string, relDirPath: string): boolean {
    const target = this.resolveSafeWorktreeTarget(taskId, relDirPath);
    if (!target) return false;
    fs.mkdirSync(target.resolved, { recursive: true });
    return true;
  }

  renameWorkspacePath(taskId: string, fromRelPath: string, toRelPath: string): boolean {
    const src = this.resolveSafeWorktreeTarget(taskId, fromRelPath);
    const dst = this.resolveSafeWorktreeTarget(taskId, toRelPath);
    if (!src || !dst) return false;
    if (!fs.existsSync(src.resolved) || fs.existsSync(dst.resolved)) return false;
    fs.mkdirSync(path.dirname(dst.resolved), { recursive: true });
    fs.renameSync(src.resolved, dst.resolved);
    return true;
  }

  deleteWorkspacePath(taskId: string, relPath: string): boolean {
    const target = this.resolveSafeWorktreeTarget(taskId, relPath);
    if (!target) return false;
    try {
      const lstat = fs.lstatSync(target.resolved);
      if (lstat.isSymbolicLink()) {
        fs.unlinkSync(target.resolved);
        return true;
      }
    } catch {
      return false;
    }
    fs.rmSync(target.resolved, { recursive: true, force: false });
    return true;
  }

  getGitOverview(taskId: string, branch?: string): GitOverview | null {
    const task = this.store.getTask(taskId);
    if (!task) return null;
    const cwd = fs.existsSync(task.worktreePath) ? task.worktreePath : task.repoPath;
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
        changedFiles: [],
        changedEntries: []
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
    const changedEntries = porcelain
      .split(/\r?\n/)
      .filter((l) => l.trim().length > 0)
      .map((l) => ({
        status: l.slice(0, 2).trim() || 'M',
        path: l.slice(3).trim()
      }))
      .filter((entry) => Boolean(entry.path));
    const changedFiles = changedEntries.map((e) => e.path);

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

    const safeBranch = branch?.trim();
    const isValidBranchRef = Boolean(
      safeBranch &&
        !safeBranch.startsWith('-') &&
        !/[\s~^:?*\\[\]@{]/.test(safeBranch) &&
        !safeBranch.includes('..')
    );

    const logArgs = isValidBranchRef
      ? [
          'log',
          safeBranch!,
          '--topo-order',
          '-n',
          '60',
          '--pretty=format:%H%x1f%h%x1f%P%x1f%s%x1f%an%x1f%ad%x1f%D',
          '--date=short'
        ]
      : [
          'log',
          '--all',
          '--topo-order',
          '-n',
          '60',
          '--pretty=format:%H%x1f%h%x1f%P%x1f%s%x1f%an%x1f%ad%x1f%D',
          '--date=short'
        ];

    const logRaw = runGit(logArgs) ?? '';
    const commits: GitCommitInfo[] = logRaw
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        const [sha, shortSha, parentsRaw, message, author, date, refsRaw] = line.split('\x1f');
        const parents = (parentsRaw ?? '')
          .split(/\s+/)
          .map((p) => p.trim())
          .filter(Boolean);
        const refs = (refsRaw ?? '')
          .split(',')
          .map((r) => r.trim())
          .filter(Boolean);
        return {
          sha: sha ?? '',
          shortSha: shortSha ?? '',
          parents,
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
      changedFiles,
      changedEntries
    };
  }

  getGitBranchDiff(
    taskId: string,
    branchName: string
  ): {
    branch: string;
    baseBranch: string | null;
    tipSha: string;
    tipMessage: string;
    aheadCount: number;
    stat: string;
    diff: string;
  } | null {
    const task = this.store.getTask(taskId);
    if (!task) return null;
    const cleanBranch = branchName.trim();
    if (
      !cleanBranch ||
      cleanBranch.startsWith('-') ||
      /[\s~^:?*\\[\]@{]/.test(cleanBranch) ||
      cleanBranch.includes('..')
    ) {
      return null;
    }
    const cwd = fs.existsSync(task.worktreePath) ? task.worktreePath : task.repoPath;
    const runGit = (args: string[]): string | null => {
      try {
        return execFileSync('git', args, {
          cwd,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
          timeout: 8000
        });
      } catch {
        return null;
      }
    };

    const tipSha = runGit(['rev-parse', '--verify', cleanBranch])?.trim();
    if (!tipSha) return null;
    const tipMessage = runGit(['log', '-1', '--pretty=format:%s', tipSha])?.trim() ?? '';

    const baseCandidates = ['main', 'master', 'origin/main', 'origin/master'];
    let baseBranch: string | null = null;
    for (const candidate of baseCandidates) {
      if (candidate === cleanBranch) continue;
      if (runGit(['rev-parse', '--verify', candidate])?.trim()) {
        baseBranch = candidate;
        break;
      }
    }

    let aheadCount = 0;
    let stat = '';
    let diff = '';

    if (baseBranch) {
      const countRaw = runGit(['rev-list', '--count', `${baseBranch}..${cleanBranch}`])?.trim();
      aheadCount = Number.parseInt(countRaw ?? '0', 10) || 0;
      if (aheadCount > 0) {
        stat = (runGit(['diff', '--stat', `${baseBranch}...${cleanBranch}`]) ?? '').trim();
        diff = (runGit(['diff', '--no-color', `${baseBranch}...${cleanBranch}`]) ?? '').slice(0, 120_000);
      }
    }

    // If this IS the base branch or has no diff against base, show its latest commit diff.
    if (!diff.trim()) {
      stat = (runGit(['show', '-m', '--first-parent', '--stat', '--oneline', tipSha]) ?? '').trim();
      diff = (runGit(['show', '-m', '--first-parent', '--patch', '--no-color', tipSha]) ?? '').slice(0, 120_000);
    }

    return {
      branch: cleanBranch,
      baseBranch,
      tipSha,
      tipMessage,
      aheadCount,
      stat,
      diff
    };
  }

  getGitCommitDiff(taskId: string, sha: string): { sha: string; stat: string; diff: string } | null {
    const task = this.store.getTask(taskId);
    if (!task) return null;
    if (!/^[0-9a-f]{6,40}$/i.test(sha.trim())) return null;
    const cwd = fs.existsSync(task.worktreePath) ? task.worktreePath : task.repoPath;
    try {
      const stat = execFileSync('git', ['show', '-m', '--first-parent', '--stat', '--oneline', sha.trim()], {
        cwd,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: 8000
      });
      const diff = execFileSync('git', ['show', '-m', '--first-parent', '--patch', '--no-color', sha.trim()], {
        cwd,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: 8000
      }).slice(0, 120_000);
      return { sha: sha.trim(), stat: stat.trim(), diff };
    } catch {
      return null;
    }
  }

  addToGitignore(taskId: string, rawPattern: string): { ok: true; added: boolean; pattern: string } {
    const task = this.store.getTask(taskId);
    if (!task) throw new Error('Task not found');
    const cwd = fs.existsSync(task.worktreePath) ? task.worktreePath : task.repoPath;
    const normalized = rawPattern.trim().replace(/\\/g, '/').replace(/^\.\//, '');
    if (!normalized || /[\r\n]/.test(normalized) || normalized.includes('..') || normalized === '.git') {
      throw new Error('Invalid .gitignore pattern');
    }
    const gitignorePath = path.join(cwd, '.gitignore');
    const existing = fs.existsSync(gitignorePath) ? fs.readFileSync(gitignorePath, 'utf8') : '';
    const lines = existing.split(/\r?\n/).map((line) => line.trim());
    if (lines.includes(normalized)) {
      return { ok: true, added: false, pattern: normalized };
    }
    const prefix = existing.length > 0 && !existing.endsWith('\n') ? '\n' : '';
    fs.writeFileSync(gitignorePath, `${existing}${prefix}${normalized}\n`, 'utf8');
    return { ok: true, added: true, pattern: normalized };
  }

  getGitFileHistory(
    taskId: string,
    relPath: string,
    limit = 40
  ): {
    path: string;
    commits: Array<{ sha: string; shortSha: string; author: string; date: string; message: string }>;
  } | null {
    const task = this.store.getTask(taskId);
    if (!task) return null;
    const cwd = fs.existsSync(task.worktreePath) ? task.worktreePath : task.repoPath;
    const normalized = relPath.trim().replace(/\\/g, '/').replace(/^\.\//, '');
    if (!normalized || normalized.startsWith('-') || normalized.includes('..') || path.isAbsolute(normalized)) {
      return null;
    }
    const bounded = Math.max(1, Math.min(200, Math.floor(limit) || 40));
    try {
      const raw = execFileSync(
        'git',
        ['log', '--follow', '-n', String(bounded), '--format=%H%x1f%h%x1f%an%x1f%aI%x1f%s', '--', normalized],
        {
          cwd,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
          timeout: 8000
        }
      );
      const commits = raw
        .split(/\r?\n/)
        .filter(Boolean)
        .map((line) => {
          const [sha = '', shortSha = '', author = '', date = '', message = ''] = line.split('\x1f');
          return { sha, shortSha, author, date, message };
        })
        .filter((item) => item.sha.length >= 6);
      return { path: normalized, commits };
    } catch {
      return { path: normalized, commits: [] };
    }
  }

  getGitCommitFileDiff(
    taskId: string,
    sha: string,
    relPath: string
  ): { sha: string; path: string; diff: string } | null {
    const task = this.store.getTask(taskId);
    if (!task) return null;
    if (!/^[0-9a-f]{6,40}$/i.test(sha.trim())) return null;
    const normalized = relPath.trim().replace(/\\/g, '/').replace(/^\.\//, '');
    if (!normalized || normalized.startsWith('-') || normalized.includes('..') || path.isAbsolute(normalized)) {
      return null;
    }
    const cwd = fs.existsSync(task.worktreePath) ? task.worktreePath : task.repoPath;
    try {
      const diff = execFileSync(
        'git',
        ['show', '-m', '--first-parent', '--patch', '--no-color', sha.trim(), '--', normalized],
        {
          cwd,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
          timeout: 8000
        }
      ).slice(0, 120_000);
      return { sha: sha.trim(), path: normalized, diff };
    } catch {
      return null;
    }
  }

  applyTaskGitHunk(
    taskId: string,
    patch: string,
    action: GitHunkAction
  ): { ok: true; action: GitHunkAction } {
    const task = this.store.getTask(taskId);
    if (!task) throw new Error('Task not found');
    const cwd = fs.existsSync(task.worktreePath) ? task.worktreePath : task.repoPath;
    return applyGitHunk(cwd, { patch, action });
  }

  runGitAction(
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
  ): { ok: boolean; output: string } {
    const task = this.store.getTask(taskId);
    if (!task) throw new Error('Task not found');
    const cwd = fs.existsSync(task.worktreePath) ? task.worktreePath : task.repoPath;
    const refArg = branchName?.trim() ?? '';
    const extraArg = extra?.trim() ?? '';
    const assertSafeRef = (val: string, label: string) => {
      if (!val || val.startsWith('-') || /[\s~^:?*\\[\]@{]/.test(val) || val.includes('..')) {
        throw new Error(`Invalid ${label}: ${val}`);
      }
      return val;
    };
    const args: string[] = [];
    if (action === 'fetch') {
      args.push('fetch', '--all', '--prune');
    } else if (action === 'pull') {
      args.push('pull');
    } else if (action === 'push') {
      const hasUpstream = (() => {
        try {
          execFileSync('git', ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}'], {
            cwd,
            stdio: ['ignore', 'pipe', 'pipe'],
            timeout: 4000
          });
          return true;
        } catch {
          return false;
        }
      })();
      if (hasUpstream) {
        args.push('push');
      } else {
        const curBranch = execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], {
          cwd,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
          timeout: 4000
        }).trim();
        args.push('push', '-u', 'origin', curBranch || 'HEAD');
      }
    } else if (action === 'checkout') {
      args.push('checkout', assertSafeRef(refArg, 'branch name'));
    } else if (action === 'create-branch') {
      args.push('checkout', '-b', assertSafeRef(refArg, 'branch name'));
    } else if (action === 'create-branch-from') {
      args.push('checkout', '-b', assertSafeRef(extraArg, 'new branch name'), assertSafeRef(refArg, 'base ref'));
    } else if (action === 'delete-branch') {
      args.push('branch', extraArg === 'force' ? '-D' : '-d', assertSafeRef(refArg, 'branch name'));
    } else if (action === 'rename-branch') {
      args.push('branch', '-m', assertSafeRef(refArg, 'branch name'), assertSafeRef(extraArg, 'new branch name'));
    } else if (action === 'merge') {
      args.push('merge', '--no-edit', assertSafeRef(refArg, 'branch name'));
    } else if (action === 'rebase') {
      args.push('rebase', assertSafeRef(refArg, 'base branch'));
    } else if (action === 'cherry-pick') {
      args.push('cherry-pick', assertSafeRef(refArg, 'commit SHA'));
    } else if (action === 'revert') {
      args.push('revert', '--no-edit', assertSafeRef(refArg, 'commit SHA'));
    } else if (action === 'reset-soft') {
      args.push('reset', '--soft', assertSafeRef(refArg, 'commit SHA'));
    } else if (action === 'reset-mixed') {
      args.push('reset', '--mixed', assertSafeRef(refArg, 'commit SHA'));
    } else if (action === 'reset-hard') {
      args.push('reset', '--hard', assertSafeRef(refArg, 'commit SHA'));
    } else if (action === 'stage-file') {
      const safe = this.resolveSafeWorktreeTarget(taskId, refArg);
      if (!safe) throw new Error('Invalid file path');
      args.push('add', '--', safe.rel);
    } else if (action === 'unstage-file') {
      const safe = this.resolveSafeWorktreeTarget(taskId, refArg);
      if (!safe) throw new Error('Invalid file path');
      args.push('reset', 'HEAD', '--', safe.rel);
    } else if (action === 'discard-file') {
      const safe = this.resolveSafeWorktreeTarget(taskId, refArg);
      if (!safe) throw new Error('Invalid file path');
      const tracked = (() => {
        try {
          execFileSync('git', ['ls-files', '--error-unmatch', '--', safe.rel], {
            cwd,
            stdio: ['ignore', 'pipe', 'pipe'],
            timeout: 4000
          });
          return true;
        } catch {
          return false;
        }
      })();
      if (!tracked) {
        if (fs.existsSync(safe.resolved)) {
          fs.rmSync(safe.resolved, { recursive: true, force: false });
        }
        return { ok: true, output: `Removed untracked path ${safe.rel}` };
      }
      args.push('checkout', '--', safe.rel);
    } else if (action === 'stash-push') {
      args.push('stash', 'push', '-u', '-m', refArg || 'Phasor stash');
    } else if (action === 'stash-pop') {
      args.push('stash', 'pop');
    } else {
      throw new Error(`Unsupported git action: ${String(action)}`);
    }

    const out = execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 25_000
    });
    if (action === 'checkout' || action === 'create-branch' || action === 'merge') {
      this.updateTask(taskId, { status: task.status });
    }
    return { ok: true, output: out.trim() || `git ${args.join(' ')} succeeded` };
  }

  async fetchProviderModels(input: {
    providerId?: string;
    baseUrl: string;
    apiKey?: string;
    protocol?: ProviderProtocol;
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
      } else if (input.protocol === 'openai-responses') {
        const openAiBase = normalizeOpenAiBaseUrl(cleanBase);
        url = `${openAiBase}/responses`;
        headers = {
          'content-type': 'application/json',
          ...(resolvedKey ? { Authorization: `Bearer ${resolvedKey}` } : {})
        };
        payload = {
          model: modelToTest,
          input: 'ping',
          max_output_tokens: 16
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

  async getDiffAsync(taskId: string): Promise<DiffResponse | null> {
    const task = this.store.getTask(taskId);
    if (!task) return null;
    const snap = await captureGitDiffAsync(task.worktreePath);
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
    if (input.isDefault || input.agentId === 'pi' || input.agentId === 'omp' || input.agentId === 'dsh') {
      void this.detectAgents(true, { allowAntigravityCliProbe: input.agentId === 'antigravity' })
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
    void this.detectAgents(true, { allowAntigravityCliProbe: target.agentId === 'antigravity' })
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
      // Remember dismissed auto-discovered local accounts so live discovery never resurrects them.
      if (existing.id.startsWith('acct-')) {
        const settings = this.store.getSettings();
        const dismissed = new Set(settings.accounts?.dismissedAccountIds ?? []);
        if (!dismissed.has(existing.id)) {
          dismissed.add(existing.id);
          this.store.saveSettings({
            ...settings,
            accounts: {
              ...settings.accounts,
              dismissedAccountIds: [...dismissed]
            }
          });
        }
      }
      this.broadcast({ event: 'quota.deleted', payload: { id } });
      // If the active default profile was removed, promote the next available profile for the same agent.
      if (existing.isDefault) {
        const remaining = this.store
          .listQuotaProfiles()
          .filter((p) => p.agentId === existing.agentId);
        const nextDefault =
          remaining.find((p) => inspectQuotaProfileAuth(p).authenticated) ?? remaining[0];
        if (nextDefault) {
          this.setDefaultQuotaProfile(nextDefault.id);
        }
      }
      // Immediately refresh live agent discovery so status bar, models, and provider counts reflect the deletion
      void this.detectAgents(true, { allowAntigravityCliProbe: existing.agentId === 'antigravity' })
        .then((list) => this.broadcast({ event: 'agents.updated', payload: list }))
        .catch(() => {});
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
    const refreshed = await this.detectAgents(true, { allowAntigravityCliProbe: false });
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
        const list = await this.detectAgents(true, {
          allowAntigravityCliProbe: agentId === 'antigravity'
        });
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
          'Antigravity CLI 与本机 Antigravity 桌面应用共用同一个系统登录凭据，无法创建隔离账号；请取消隔离槽位或点击重新授权。'
        );
      }
      if (!input.forceReauth && detected.authStatus === 'ready') {
        throw new Error(
          'Antigravity CLI 已经是登录状态（与本机 Antigravity 桌面应用共用登录）。如需重新授权或切换 Google 账号，请点击弹窗中的「重新授权 / 切换 Google 账号」。'
        );
      }
      invalidateAntigravityProbeCache();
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

    if (agentId === 'antigravity') {
      // Antigravity shares a single OS-level OAuth session; never spawn isolated slot directories
      // or duplicate cards for the same host credential.
      const canonical =
        targetProfile ??
        existingProfiles.find((p) => p.isDefault && !p.envOverrides.GEMINI_API_KEY) ??
        existingProfiles.find((p) => !p.envOverrides.GEMINI_API_KEY) ??
        existingProfiles[0];
      targetProfile = canonical;
      resolvedProfileId = canonical?.id ?? null;
      envOverrides = {};
    } else if (input.createNewSlot || !targetProfile) {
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
      oauthProvider: input.oauthProvider?.trim() || null,
      oauthMethod: input.oauthMethod?.trim() || null,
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
      oauthProvider: session.oauthProvider,
      oauthMethod: session.oauthMethod,
      forceReauth: Boolean(input.forceReauth),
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
          const cbRegionEnv: Record<string, string> =
            agentId === 'codebuddy'
              ? (() => {
                  const prov = (session.oauthProvider?.trim() || 'internal').toLowerCase();
                  const internetEnv = prov === 'ioa' ? 'ioa' : prov === 'external' ? 'external' : 'internal';
                  return {
                    CODEBUDDY_INTERNET_ENVIRONMENT: internetEnv,
                    CODEBUDDY_BASE_URL:
                      internetEnv === 'external'
                        ? 'https://www.codebuddy.ai/v2'
                        : 'https://www.codebuddy.cn/v2'
                  };
                })()
              : {};
          const finalEnvOverrides: Record<string, string> = {
            ...envOverrides,
            ...cbRegionEnv,
            ...(agentId === 'pi' && session.oauthProvider ? { PHASOR_PI_PROVIDER: session.oauthProvider } : {}),
            ...(agentId === 'omp' && session.oauthProvider ? { PHASOR_OMP_PROVIDER: session.oauthProvider } : {})
          };
          const labelName =
            input.labelHint?.trim() ||
            (finalEmail
              ? `${finalEmail}${finalPlan && !finalPlan.includes(finalEmail) ? ` (${finalPlan})` : ''}`
              : session.oauthProvider
                ? `${session.oauthProvider} (${detected.label})`
                : `${detected.label} Account`);
          const existing = resolvedProfileId ? this.store.getQuotaProfile(resolvedProfileId) : undefined;
          const preservePreviousEmail = !(agentId === 'antigravity' && Boolean(input.forceReauth));
          const savedProfile: QuotaProfile = existing
            ? {
                ...existing,
                name: labelName,
                envOverrides: finalEnvOverrides,
                quotaUsedPercent: 0,
                status: 'healthy',
                accountEmail: finalEmail ?? (preservePreviousEmail ? existing.accountEmail ?? null : null),
                planLabel: finalPlan ?? existing.planLabel ?? null,
                ...(!preservePreviousEmail
                  ? {
                      window5hRemainingPercent: null,
                      window5hResetAt: null,
                      windowWeeklyRemainingPercent: null,
                      windowWeeklyResetAt: null
                    }
                  : {}),
                updatedAt: new Date().toISOString()
              }
            : {
                id: resolvedProfileId ?? crypto.randomUUID(),
                name: labelName,
                agentId,
                envOverrides: finalEnvOverrides,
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
          if (agentId === 'antigravity') {
            // Remove stale duplicate Antigravity OAuth/slot cards pointing to the same OS credential.
            const agyOthers = this.store
              .listQuotaProfiles()
              .filter(
                (p) =>
                  p.agentId === 'antigravity' &&
                  p.id !== savedProfile.id &&
                  !p.envOverrides.GEMINI_API_KEY &&
                  (Boolean(p.envOverrides.PHASOR_AGY_SLOT_DIR) ||
                    (finalEmail && p.accountEmail?.toLowerCase() === finalEmail.toLowerCase()))
              );
            for (const dup of agyOthers) {
              this.deleteQuotaProfile(dup.id);
            }
          }
          session.profileId = savedProfile.id;
          if (session.setAsDefault) {
            this.setDefaultQuotaProfile(savedProfile.id);
          } else {
            this.broadcast({ event: 'quota.updated', payload: this.sanitizeQuotaProfile(savedProfile) });
          }
          // Always trigger an immediate fresh agent & quota probe after OAuth binding so UI reflects live windows/balance automatically
          void this.detectAgents(true, { allowAntigravityCliProbe: agentId === 'antigravity' })
            .then((list) => {
              this.broadcast({ event: 'agents.updated', payload: list });
              const refreshedProfile = this.store.getQuotaProfile(savedProfile.id);
              if (refreshedProfile) {
                this.broadcast({
                  event: 'quota.updated',
                  payload: this.sanitizeQuotaProfile(refreshedProfile)
                });
              }
            })
            .catch(() => {});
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
          .some((r) => r.id !== existing.id && r.status === 'running');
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

    for (const [questionId, entry] of this.pendingQuestions.entries()) {
      if (entry.request.runId === runId || (!entry.request.runId && entry.request.taskId === existing.taskId)) {
        this.resolveUserQuestion(questionId, { answers: {}, cancelled: true });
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
        .some((r) => r.id !== runId && r.status === 'running');
      if (!stillRunning) {
        this.updateTask(task.id, { status: 'review' });
      }
    }

    const isDelegatedChild = this.runToDelegationBatch.has(cancelledRun.id);
    this.onDelegationRunFinished(cancelledRun, 'cancelled', reason);
    if (!isDelegatedChild) {
      this.notifyParentOnWorkerFinished(existing.taskId, 'cancelled', reason);
    }
    this.tryWakeParentAfterWorkers(existing.taskId);
    if (task?.parentTaskId) {
      this.tryWakeParentAfterWorkers(task.parentTaskId);
    }

    return cancelledRun;
  }

  cancelRun(runId: string): Run | null {
    const controller = this.activeControllers.get(runId);
    const run = this.store.getRun(runId);
    // If cancelling a queued pipeline/DAG placeholder directly, remove it from remainingSteps
    if (run?.status === 'queued') {
      const batchId = this.runToDelegationBatch.get(runId);
      if (batchId) {
        this.runToDelegationBatch.delete(runId);
        const batch = this.delegationBatches.get(batchId);
        if (batch) {
          batch.remainingSteps = batch.remainingSteps.filter((st) => st.queuedRunId !== runId);
        }
      }
    }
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
      if (run.status === 'running' || run.status === 'queued') {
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

  private buildMainSessionContextDigest(taskId: string): string | null {
    const nodes = this.listTreeNodes(taskId);
    const relevant = nodes
      .filter(
        (n) =>
          (n.type === 'prompt' || n.type === 'message' || n.type === 'handover') &&
          n.content.trim().length > 0
      )
      .slice(-6);
    if (relevant.length === 0) return null;

    const lines: string[] = [];
    let total = 0;
    for (const n of relevant) {
      const role =
        n.type === 'prompt'
          ? 'User'
          : n.type === 'handover'
            ? `Handover(${n.agentId})`
            : `Assistant(${n.agentId})`;
      const snippet = n.content.replace(/\s+/g, ' ').trim().slice(0, 360);
      const entry = `- [${role}] ${snippet}`;
      if (total + entry.length > 1800) break;
      lines.push(entry);
      total += entry.length;
    }
    return lines.length > 0 ? lines.join('\n') : null;
  }

  startRun(
    taskId: string,
    input: StartRunInput,
    internalOpts?: {
      isFork?: boolean;
      isHandover?: boolean;
      displayPromptOverride?: string;
      autoHopCount?: number;
      skipActiveRunConflict?: boolean;
      delegationBatchId?: string;
      isDelegationSynthesis?: boolean;
      isDelegationPlanning?: boolean;
      skipCoordinatorPlan?: boolean;
      delegationPriorContext?: string;
      existingQueuedRunId?: string;
      existingQueuedNodeId?: string;
      pipelineStepIndex?: number;
      delegationStepId?: string;
      delegationStage?: number;
      dependsOnStepIds?: string[];
      dependsOnStepNumbers?: number[];
      delegationRationale?: string;
      delegationSelectionSource?: DelegationSelectionSource;
      loopRound?: number;
      loopMaxRounds?: number;
      loopRole?: 'worker' | 'critic';
      loopFeedbackFromRound?: number;
      rawMention?: string;
      isNativeSlashCommand?: boolean;
      isDelegationFollowUp?: boolean;
      delegationThreadRootRunId?: string;
      explicitResumeSessionId?: string | null;
      delegationCapability?: 'readOnly' | 'write';
      delegationRef?: string;
      delegationModelOverride?: string | null;
    }
  ): Run {
    const task = this.store.getTask(taskId);
    if (!task) {
      throw new Error(`Task not found: ${taskId}`);
    }

    // Multi-agent delegation parser:
    // - Routes through the Main Agent first as Master Coordinator (plans pipeline vs parallel + crafts rich briefs)
    // - Then launches visual Delegation Cards (pipeline chains outputs step-by-step; parallel runs concurrently)
    // - Finally wakes the Main Agent to synthesize all delegated outcomes
    if (
      !internalOpts?.skipActiveRunConflict &&
      !internalOpts?.isFork &&
      !internalOpts?.isHandover &&
      !internalOpts?.isDelegationSynthesis &&
      !internalOpts?.isDelegationPlanning &&
      !internalOpts?.skipCoordinatorPlan
    ) {
      const rawTrimmed = input.prompt.trim();
      const specialists = this.listSpecialists();
      const specialistHandles = new Set(specialists.map((s) => s.handle.toLowerCase()));
      const knownAgentIds = new Set<string>([
        'agy',
        'antigravity',
        'claude',
        'codex',
        'pi',
        'dsh',
        'gemini',
        'opencode',
        'codebuddy',
        'cbc',
        'workbuddy',
        'wb',
        'omp',
        'grok',
        'simulator',
        ...detectAgents().map((a) => a.id.toLowerCase())
      ]);

      const mentionMatches: Array<{ rawMention: string; index: number; end: number }> = [];
      const tokenRegex = /(?:^|\s|->|→|=>)@([a-zA-Z0-9_-]+)(?=\s|$)/g;
      let m: RegExpExecArray | null;
      while ((m = tokenRegex.exec(rawTrimmed)) !== null) {
        const rawMention = m[1];
        const lower = rawMention.toLowerCase();
        if (!specialistHandles.has(lower) && !knownAgentIds.has(lower)) continue;
        const atIdx = m.index + m[0].indexOf('@');
        mentionMatches.push({
          rawMention,
          index: atIdx,
          end: m.index + m[0].length
        });
      }

      if (mentionMatches.length >= 1 && mentionMatches[0].index === 0) {
        const connectorTailRegex =
          /(?:\s*(?:->|→|=>|然后让|然后再|然后|再交给|再让|再|接着让|接着|之后让|之后|并交给|交给)\s*)+$/;
        let hasExplicitConnector = false;
        const segments = mentionMatches.map((entry, idx) => {
          const nextStart =
            idx + 1 < mentionMatches.length ? mentionMatches[idx + 1].index : rawTrimmed.length;
          const rawBody = rawTrimmed.slice(entry.end, nextStart).trim();
          if (idx + 1 < mentionMatches.length && connectorTailRegex.test(rawBody)) {
            hasExplicitConnector = true;
          }
          const cleanBody =
            idx + 1 < mentionMatches.length ? rawBody.replace(connectorTailRegex, '').trim() : rawBody;
          return {
            rawMention: entry.rawMention,
            body: cleanBody
          };
        });

        // Propagate shared trailing prompt backward for consecutive mentions like "@a @b shared"
        for (let i = segments.length - 2; i >= 0; i--) {
          if (!segments[i].body && segments[i + 1].body) {
            segments[i].body = segments[i + 1].body;
          }
        }

        const validSegments = segments.filter((s) => s.body.length > 0);
        if (validSegments.length === 0) {
          throw new Error(
            `Please provide an instruction after @${mentionMatches.map((x) => x.rawMention).join(' @')}.`
          );
        }

        const deduped: Array<{ rawMention: string; body: string }> = [];
        const seenKeys = new Set<string>();
        for (const seg of validSegments) {
          const norm = normalizeMentionAlias(seg.rawMention);
          const key = `${norm}::${seg.body}`;
          if (seenKeys.has(key)) continue;
          seenKeys.add(key);
          deduped.push(seg);
        }

        // Detect natural sequential pipeline dependencies (e.g. find bug -> fix plan, review -> fix, implement -> test)
        const reviewPlanRe = /(审查|检查|review|audit|分析|排查|定位|找出|找\s*bug|查找|扫描|规划|设计|诊断)/i;
        const fixImplRe = /(修改|修复|方案|解决|fix|改代码|改动|实现|重构|编写|落地)/i;
        const verifyTestRe = /(测试|验证|回归|跑一下|test|verify)/i;
        let hasSequentialDependency = false;
        if (deduped.length >= 2) {
          for (let i = 0; i < deduped.length - 1; i++) {
            const cur = deduped[i].body;
            const nxt = deduped[i + 1].body;
            if (cur === nxt) continue; // Identical shared prompt runs in parallel
            if (
              (reviewPlanRe.test(cur) && fixImplRe.test(nxt)) ||
              (fixImplRe.test(cur) && verifyTestRe.test(nxt)) ||
              (reviewPlanRe.test(cur) && verifyTestRe.test(nxt))
            ) {
              hasSequentialDependency = true;
              break;
            }
          }
        }

        const explicitMode = deduped.length >= 2 ? detectExplicitDelegationMode(rawTrimmed) : null;
        const delegationMode: DelegationMode =
          explicitMode ??
          (deduped.length >= 2 && (hasExplicitConnector || hasSequentialDependency)
            ? 'pipeline'
            : 'parallel');

        const hasCrossAgentTarget = deduped.some((seg) => {
          const norm = normalizeMentionAlias(seg.rawMention);
          return norm !== task.activeAgentId.toLowerCase();
        });

        // Let the Main Agent act as Master Coordinator to plan mode and craft rich briefs
        if ((deduped.length >= 2 || hasCrossAgentTarget) && task.activeAgentId !== 'simulator') {
          const targetSummary = deduped
            .map((seg, idx) => `${idx + 1}. @${seg.rawMention}: ${seg.body}`)
            .join('\n');
          const explicitModeRule = explicitMode
            ? `【硬性约束】用户在指令中已明确指定调度方式为 "${explicitMode}"，必须严格服从，禁止擅自改写为其他模式。`
            : `【调度优先规则】若用户明确指定了调度方式（全部并行 / 串行依次 / 先并后串或菱形汇聚），必须无条件服从；未指定时默认从简（优先 parallel 或 pipeline，仅在存在多路汇聚/扇出时使用 dag）。`;
          const coordinatorPlanPrompt = [
            `你是当前主会话的总控调度 Agent（${task.activeAgentId}），工作区位于：${task.worktreePath}。`,
            `用户下达了委派指令：`,
            rawTrimmed,
            ``,
            `解析出的目标委派智能体列表：`,
            targetSummary,
            ``,
            explicitModeRule,
            `你现在只需要做【总控规划与任务拆解】，不要亲自代替被委派智能体去修改代码或完成全部审查（如需快速确认项目目录结构或 git 状态可做极轻量只读查看，但请保持规划阶段高效简洁）。`,
            `请完成以下两步：`,
            `1. 用 2~4 句简洁清晰的中文向用户说明你的调度计划与选择该调度方式的原因（并行、串行流水线、阶段式 DAG，或写↔审迭代闭环 loop，以及每个智能体负责的具体范围）。`,
            `2. 在回复最末尾严格输出一个 JSON 规划块（使用 <phasor_delegation_plan> 标签包裹），为每个被委派智能体编写具体、可执行、带目标范围和输出要求的详细任务书（不要只写一句话）：`,
            `<phasor_delegation_plan>`,
            `{`,
            `  "mode": "parallel | pipeline | dag | loop（独立填 parallel；线性填 pipeline；先并后串/菱形填 dag 并用 id/dependsOn；仅当用户明确要求写↔审/测对抗循环闭环时填 loop 并可选 maxRounds 默认3）",`,
            `  "maxRounds": 3,`,
            `  "rationale": "一句简短说明选择该调度方式的理由（12~40字，如：用户显式指定串行依次执行 / 前后端只读审计独立并行，完成后汇聚出修复方案）",`,
            `  "steps": [`,
            `    { "id": "可选短标识如 backend/frontend/summary", "agent": "目标agent或专员标识（必须来自上面列表）", "dependsOn": ["可选，仅 dag 模式需要填写所依赖的上游步骤 id"], "prompt": "给该智能体的具体详细任务书，包含检查范围、重点关注项、期望输出结构" }`,
            `  ]`,
            `}`,
            `</phasor_delegation_plan>`,
            ``,
            `注意：请务必保留用户指定的全部目标智能体；显式指令永远优先；上游智能体的输出结果会自动由系统传递给依赖它的下游智能体，请在下游 prompt 中明确要求其基于前序产出继续推进。`
          ].join('\n');

          const planningRun = this.startRun(
            taskId,
            {
              agentId: task.activeAgentId,
              prompt: coordinatorPlanPrompt,
              executionMode: 'full-auto'
            },
            {
              ...internalOpts,
              isDelegationPlanning: true,
              skipCoordinatorPlan: true,
              displayPromptOverride: rawTrimmed
            }
          );

          this.pendingDelegationPlans.set(planningRun.id, {
            taskId,
            masterAgentId: task.activeAgentId,
            originalPrompt: rawTrimmed,
            explicitMode,
            fallbackMode: delegationMode,
            fallbackSteps: deduped
          });

          return planningRun;
        }

        return this.launchDelegationBatch({
          taskId,
          masterAgentId: task.activeAgentId,
          originalPrompt: rawTrimmed,
          mode: delegationMode,
          selectionSource: explicitMode ? 'explicit' : 'auto',
          steps: deduped,
          baseInput: input,
          baseOpts: internalOpts
        });
      }
    }

    // Mid-turn Steering / Queue / Replace when a run is already active on this task
    const existingActiveRun = this.store.listRuns(taskId).find((r) => r.status === 'running');
    let steeredFromRun = false;
    if (existingActiveRun && !internalOpts?.autoHopCount && !internalOpts?.skipActiveRunConflict) {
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
    let executionMode: ExecutionMode = input.executionMode ?? task.executionMode ?? 'full-auto';
    const reasoningEffort: ReasoningEffort =
      input.reasoningEffort ??
      task.reasoningEffort ??
      this.store.getSettings().engines[agentId]?.reasoningEffort ??
      'medium';
    let isDelegation = false;
    let specialistMeta: { id: string; handle: string; nameZh: string; nameEn: string } | null = null;
    let specialistPreferredModel: string | null = null;

    const specialistMatch = internalOpts?.isDelegationFollowUp
      ? null
      : matchSpecialistMention(displayPrompt, this.listSpecialists());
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
      specialistPreferredModel = agentId === preset.preferredAgentId ? preset.preferredModel : null;
      displayPrompt = body;
      adapterPrompt = `[Role: ${preset.nameEn} (${preset.nameZh})]\n${preset.systemInstruction}\n\n[User Request]\n${body}`;
      isDelegation = true;
      specialistMeta = {
        id: preset.id,
        handle: preset.handle,
        nameZh: preset.nameZh,
        nameEn: preset.nameEn
      };
    } else if (!internalOpts?.isDelegationFollowUp) {
      const knownAgentIds = new Set<string>(['agy', 'cbc']);
      for (const a of detectAgents()) knownAgentIds.add(a.id.toLowerCase());
      if (internalOpts?.rawMention) {
        knownAgentIds.add(normalizeMentionAlias(internalOpts.rawMention));
        knownAgentIds.add(internalOpts.rawMention.toLowerCase());
      }
      const mentionMatch = matchLeadingAgentMention(displayPrompt, knownAgentIds);
      if (mentionMatch) {
        agentId = mentionMatch.agentId;
        if (!mentionMatch.remainder) {
          throw new Error(`Please provide an instruction after @${mentionMatch.rawMention}.`);
        }
        displayPrompt = mentionMatch.remainder;
        adapterPrompt = mentionMatch.remainder;
        isDelegation = true;
      } else if (internalOpts?.delegationBatchId) {
        isDelegation = true;
      }
    }

    const targetDefaults = this.resolveAgentDefaults(agentId);
    const sameAgentAsTask = agentId === task.activeAgentId;
    const isCrossAgentDelegation = isDelegation && !sameAgentAsTask && !input.agentId;

    // Delegated runs always execute in full-auto mode and inherit concise main-session context
    if (isDelegation) {
      executionMode = 'full-auto';
      const contextBlocks: string[] = [];
      const mainDigest = this.buildMainSessionContextDigest(taskId);
      if (mainDigest) {
        contextBlocks.push(`[主会话最近上下文摘要]\n${mainDigest}`);
      }
      if (internalOpts?.delegationPriorContext) {
        contextBlocks.push(internalOpts.delegationPriorContext);
      }
      if (internalOpts?.delegationCapability === 'readOnly') {
        contextBlocks.push(
          '[只读模式约束] 本次委派为只读审查模式：仅允许读取文件、搜索代码和运行只读诊断/测试命令，严禁修改、新增或删除任何项目文件，严禁执行提交或推送操作。'
        );
      }
      if (internalOpts?.loopRole === 'critic') {
        contextBlocks.push(
          `[迭代闭环审查判定要求（第 ${internalOpts.loopRound ?? 1}/${internalOpts.loopMaxRounds ?? 3} 轮）] 请仔细审查或运行验证前序产出，并在回复最末尾单独一行输出判定标记：通过则输出 \`VERDICT: PASS\`；未通过需要回炉修改则输出 \`VERDICT: REVISE\` 并列出清晰可执行的待修复问题清单。`
        );
      }
      if (contextBlocks.length > 0) {
        adapterPrompt = `${contextBlocks.join('\n\n')}\n\n[当前分配给你的任务]\n${adapterPrompt}`;
      }
    } else if (
      internalOpts?.isDelegationFollowUp &&
      !internalOpts.explicitResumeSessionId &&
      internalOpts.delegationPriorContext
    ) {
      adapterPrompt = `${internalOpts.delegationPriorContext}\n\n[用户追问]\n${adapterPrompt}`;
    }

    let profileId: string | null = isCrossAgentDelegation
      ? targetDefaults.profileId
      : input.profileId !== undefined && input.profileId !== null
        ? input.profileId
        : sameAgentAsTask
          ? (task.activeProfileId ?? targetDefaults.profileId)
          : targetDefaults.profileId;

    if (internalOpts?.delegationModelOverride) {
      model = internalOpts.delegationModelOverride;
    } else if (isCrossAgentDelegation) {
      model = targetDefaults.model ?? specialistPreferredModel ?? null;
    } else if (isDelegation && specialistPreferredModel && input.model === undefined) {
      model = targetDefaults.model ?? specialistPreferredModel;
    }

    if (model === null) {
      model = sameAgentAsTask ? (task.activeModel ?? targetDefaults.model) : targetDefaults.model;
    }

    const effectiveEffort: ReasoningEffort = isCrossAgentDelegation
      ? targetDefaults.reasoningEffort
      : (input.reasoningEffort ??
        (sameAgentAsTask ? task.reasoningEffort : targetDefaults.reasoningEffort) ??
        reasoningEffort);

    const chosenProvider = this.resolveUnifiedProvider(agentId, profileId);
    if (chosenProvider) {
      profileId = `provider:${chosenProvider.id}`;
      const provModelIds = new Set(chosenProvider.models.map((m) => m.id));
      if (
        !model ||
        ((input.model === undefined || isCrossAgentDelegation) &&
          provModelIds.size > 0 &&
          !provModelIds.has(model))
      ) {
        model = chosenProvider.defaultModelId || chosenProvider.models[0]?.id || model;
      }
    } else if (model) {
      // Guard native accounts from inheriting third-party provider-only models (e.g. glm-5.4 on native Claude after 429 fallback)
      const cachedNative = detectAgents().find((a) => a.id === agentId);
      const nativeModelIds = new Set((cachedNative?.models ?? []).map((m) => m.id));
      const allProviderOnlyModels = new Set(
        (this.store.getSettings().providers ?? [])
          .flatMap((p) => [p.defaultModelId, ...p.models.map((m) => m.id)])
          .filter((id): id is string => Boolean(id) && !nativeModelIds.has(id))
      );
      if (allProviderOnlyModels.has(model)) {
        model = cachedNative?.defaultModel ?? null;
      }
    }

    const latestNode = this.trees.getLatestNode(taskId);
    const baseParentId = input.parentNodeId !== undefined ? input.parentNodeId : (latestNode?.id ?? null);
    // Pre-run quota-aware auto-switch when explicitly enabled by user and active account is already exhausted
    const accountSettings = this.store.getSettings().accounts;
    if (Boolean(accountSettings?.autoSwitchOnExhausted) && profileId) {
      const selectedProfile = this.store.listQuotaProfiles().find((p) => p.id === profileId);
      const isQuotaDepleted =
        selectedProfile &&
        (selectedProfile.status === 'exhausted' ||
          (selectedProfile.agentId !== 'antigravity' &&
            typeof selectedProfile.window5hRemainingPercent === 'number' &&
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
    const resumeSessionId = internalOpts?.isDelegationFollowUp
      ? (internalOpts.explicitResumeSessionId ?? null)
      : internalOpts?.isFork || isDelegation
        ? null
        : (task.sessionIds?.[sessionSlotKey] ?? null);

    let autoContextSynced = false;
    let contextSyncedFromAgent: string | null = null;
    if (
      !isDelegation &&
      !internalOpts?.isDelegationFollowUp &&
      !internalOpts?.isHandover &&
      !internalOpts?.isFork &&
      !internalOpts?.isDelegationSynthesis &&
      !internalOpts?.isNativeSlashCommand
    ) {
      const allTaskNodes = this.trees.list(taskId);
      // Respect explicit /clear or /compact session boundaries
      let latestBoundaryIdx = -1;
      let latestBoundaryNode: EventNode | null = null;
      for (let i = allTaskNodes.length - 1; i >= 0; i -= 1) {
        const meta = allTaskNodes[i].meta as Record<string, unknown> | undefined;
        if (meta?.sessionCleared || meta?.compacted) {
          latestBoundaryIdx = i;
          latestBoundaryNode = allTaskNodes[i];
          break;
        }
      }

      const boundaryMeta = latestBoundaryNode?.meta as Record<string, unknown> | undefined;
      const hasNewerAgentTurn =
        latestBoundaryIdx >= 0 &&
        allTaskNodes
          .slice(latestBoundaryIdx + 1)
          .some((n) => n.type === 'message' && n.agentId === agentId);

      if (
        !resumeSessionId &&
        boundaryMeta?.compacted &&
        !boundaryMeta?.nativeCompacted &&
        latestBoundaryNode &&
        !hasNewerAgentTurn
      ) {
        adapterPrompt = `[Compacted Context Checkpoint]\n${latestBoundaryNode.content}\n\n[User Message]\n${adapterPrompt}`;
        autoContextSynced = true;
        contextSyncedFromAgent = latestBoundaryNode.agentId;
      } else {
        const scopedNodes =
          latestBoundaryIdx >= 0 && boundaryMeta?.sessionCleared
            ? allTaskNodes.slice(latestBoundaryIdx + 1)
            : allTaskNodes;
        const switchContext = collectAgentSwitchContextNodes({
          nodes: scopedNodes,
          targetAgentId: agentId,
          hasResumeSession: Boolean(resumeSessionId)
        });
        if (switchContext.shouldInject) {
          let changedFiles: string[] = [];
          try {
            changedFiles = listGitChangedFiles(task.worktreePath);
          } catch {
            // Worktree may not be a git repository; continue with trajectory summary only
          }
          adapterPrompt = buildAgentSwitchContextPrompt({
            task,
            contextNodes: switchContext.contextNodes,
            changedFiles,
            previousAgentId: switchContext.previousAgentId,
            isIncremental: switchContext.isIncremental,
            userPrompt: adapterPrompt
          });
          autoContextSynced = true;
          contextSyncedFromAgent = switchContext.previousAgentId;
        }
      }
    }

    // Inject concise worker-role boundary hint into dispatched worker sub-topics so workers
    // answer directly instead of spuriously sub-delegating to sibling agents.
    if (
      task.parentTaskId &&
      task.subTopicKind === 'delegate' &&
      !isDelegation &&
      !internalOpts?.isDelegationFollowUp &&
      !internalOpts?.isHandover &&
      !internalOpts?.isFork &&
      !internalOpts?.isDelegationSynthesis &&
      !internalOpts?.isNativeSlashCommand &&
      !adapterPrompt.includes('[Phasor Worker Sub-Topic]')
    ) {
      adapterPrompt = `${PHASOR_WORKER_SUBTOPIC_HINT}\n\n${adapterPrompt}`;
    }

    // Inject lightweight universal inline-preview capability hint when user asks for visual/interactive previews
    if (
      !isDelegation &&
      !internalOpts?.isDelegationFollowUp &&
      !internalOpts?.isHandover &&
      !internalOpts?.isFork &&
      !internalOpts?.isDelegationSynthesis &&
      !internalOpts?.isNativeSlashCommand &&
      shouldInjectInlinePreviewHint(input.prompt) &&
      !adapterPrompt.includes('[Phasor Inline Preview]')
    ) {
      adapterPrompt = `${PHASOR_INLINE_PREVIEW_HINT}\n\n${adapterPrompt}`;
    }

    // Inject crisp cross-engine delegation vs native subagent routing boundary hint
    if (
      !isDelegation &&
      !internalOpts?.isDelegationFollowUp &&
      !internalOpts?.isHandover &&
      !internalOpts?.isFork &&
      !internalOpts?.isDelegationSynthesis &&
      !internalOpts?.isNativeSlashCommand &&
      !task.parentTaskId &&
      !adapterPrompt.includes('[Phasor Routing Rule')
    ) {
      const routingHint = buildDelegationRoutingHint(input.prompt, agentId);
      if (routingHint) {
        adapterPrompt = `${routingHint}\n\n${adapterPrompt}`;
      }
    }

    const runId = internalOpts?.existingQueuedRunId ?? crypto.randomUUID();
    const now = new Date().toISOString();
    if (internalOpts?.delegationPriorContext) {
      this.delegationPriorContextByRunId.set(runId, internalOpts.delegationPriorContext);
      if (this.delegationPriorContextByRunId.size > 200) {
        const oldestKey = this.delegationPriorContextByRunId.keys().next().value;
        if (oldestKey) this.delegationPriorContextByRunId.delete(oldestKey);
      }
    }
    const run: Run = {
      id: runId,
      taskId,
      agentId,
      profileId,
      model,
      executionMode,
      reasoningEffort: effectiveEffort,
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

    if (
      isDelegation ||
      internalOpts?.isDelegationFollowUp ||
      internalOpts?.isFork ||
      internalOpts?.isDelegationPlanning ||
      internalOpts?.isDelegationSynthesis
    ) {
      this.updateTask(taskId, { status: 'running' });
    } else {
      this.updateTask(taskId, {
        status: 'running',
        activeAgentId: agentId,
        activeProfileId: profileId,
        activeModel: model,
        executionMode,
        reasoningEffort: effectiveEffort,
        ...(input.preferredTransport ? { preferredTransport: input.preferredTransport } : {})
      });
    }

    let nodeDisplayContent =
      internalOpts?.displayPromptOverride !== undefined
        ? internalOpts.displayPromptOverride
        : displayPrompt;
    if (internalOpts?.displayPromptOverride === undefined) {
      if (nodeDisplayContent.startsWith('[Cross-Agent Context Sync]')) {
        const reqMatch = nodeDisplayContent.match(/##\s*User Request\s*\r?\n+([\s\S]*)$/i);
        if (reqMatch?.[1]?.trim()) {
          nodeDisplayContent = reqMatch[1].trim();
          autoContextSynced = true;
        }
      } else if (nodeDisplayContent.startsWith('[Compacted Context Checkpoint]')) {
        const msgMatch = nodeDisplayContent.match(/\[User Message\]\s*\r?\n+([\s\S]*)$/i);
        if (msgMatch?.[1]?.trim()) {
          nodeDisplayContent = msgMatch[1].trim();
          autoContextSynced = true;
        }
      }
    }

    let entryNodeId = baseParentId;
    if (internalOpts?.existingQueuedNodeId) {
      entryNodeId = internalOpts.existingQueuedNodeId;
    } else if (internalOpts?.isDelegationSynthesis) {
      const statusNode = this.appendNode({
        taskId,
        runId,
        parentId: baseParentId,
        type: 'status',
        agentId,
        title: `主控汇总 (${agentId})`,
        content: '各委派智能体已执行完毕，正在由主会话 Agent 汇总最终结果...',
        meta: { isDelegationSynthesis: true }
      });
      entryNodeId = statusNode.id;
    } else {
      const entryNode = this.appendNode({
        taskId,
        runId,
        parentId: baseParentId,
        type: isDelegation ? 'delegation' : 'prompt',
        agentId,
        title: internalOpts?.isHandover
          ? `Handover Prompt (${agentId})`
          : internalOpts?.isFork
            ? `Forked Branch (${agentId})`
            : specialistMeta
              ? `${specialistMeta.nameZh} (@${specialistMeta.handle})`
              : isDelegation
                ? `Delegated to @${agentId}`
                : `Prompt (${agentId})`,
        content: nodeDisplayContent,
        meta: {
          profileId,
          model,
          executionMode,
          specialist: specialistMeta,
          ...(isDelegation
            ? {
                fromAgentId: task.activeAgentId,
                fromModel: task.activeModel ?? null,
                ...(internalOpts?.rawMention ? { rawMention: internalOpts.rawMention } : {}),
                ...(internalOpts?.delegationCapability
                  ? { capability: internalOpts.delegationCapability }
                  : {}),
                ...(internalOpts?.delegationRef ? { ref: internalOpts.delegationRef } : {}),
                ...(typeof internalOpts?.pipelineStepIndex === 'number'
                  ? { pipelineStepIndex: internalOpts.pipelineStepIndex }
                  : {}),
                ...(internalOpts?.delegationStepId
                  ? { delegationStepId: internalOpts.delegationStepId }
                  : {}),
                ...(typeof internalOpts?.delegationStage === 'number'
                  ? { delegationStage: internalOpts.delegationStage }
                  : {}),
                ...(Array.isArray(internalOpts?.dependsOnStepIds) &&
                internalOpts.dependsOnStepIds.length > 0
                  ? { dependsOnStepIds: internalOpts.dependsOnStepIds }
                  : {}),
                ...(Array.isArray(internalOpts?.dependsOnStepNumbers) &&
                internalOpts.dependsOnStepNumbers.length > 0
                  ? { dependsOnStepNumbers: internalOpts.dependsOnStepNumbers }
                  : {}),
                ...(internalOpts?.delegationRationale
                  ? { delegationRationale: internalOpts.delegationRationale }
                  : {}),
                ...(internalOpts?.delegationSelectionSource
                  ? { delegationSelectionSource: internalOpts.delegationSelectionSource }
                  : {}),
                ...(typeof internalOpts?.loopRound === 'number'
                  ? { loopRound: internalOpts.loopRound }
                  : {}),
                ...(typeof internalOpts?.loopMaxRounds === 'number'
                  ? { loopMaxRounds: internalOpts.loopMaxRounds }
                  : {}),
                ...(internalOpts?.loopRole ? { loopRole: internalOpts.loopRole } : {}),
                ...(typeof internalOpts?.loopFeedbackFromRound === 'number'
                  ? { loopFeedbackFromRound: internalOpts.loopFeedbackFromRound }
                  : {}),
                ...(internalOpts?.delegationBatchId
                  ? {
                      delegationBatchId: internalOpts.delegationBatchId,
                      delegationMode:
                        this.delegationBatches.get(internalOpts.delegationBatchId)?.mode ?? null
                    }
                  : {})
              }
            : {}),
          ...(internalOpts?.isDelegationFollowUp
            ? {
                isDelegationFollowUp: true,
                delegationThreadRootRunId: internalOpts.delegationThreadRootRunId ?? null
              }
            : {}),
          isFork: Boolean(internalOpts?.isFork),
          isHandover: Boolean(internalOpts?.isHandover),
          ...(autoContextSynced
            ? { autoContextSynced: true, contextSyncedFromAgent }
            : {}),
          resumeSessionId
        }
      });
      entryNodeId = entryNode.id;
    }

    if (internalOpts?.delegationBatchId) {
      const batch = this.delegationBatches.get(internalOpts.delegationBatchId);
      if (batch) {
        batch.pendingRunIds.add(runId);
        this.runToDelegationBatch.set(runId, batch.batchId);
      }
    }

    const isolatedDelegationSession = Boolean(isDelegation || internalOpts?.isDelegationFollowUp);
    const delegationThreadRootRunId =
      internalOpts?.delegationThreadRootRunId ?? (isDelegation ? runId : undefined);
    void this.executeRun(
      task,
      run,
      entryNodeId,
      resumeSessionId,
      internalOpts?.autoHopCount ?? 0,
      {
        isolatedDelegationSession,
        delegationThreadRootRunId
      }
    );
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
      { isFork: true, displayPromptOverride: input.prompt.trim() }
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

    // Resolve a compatible model when handing over / auto-falling back to a different account or engine
    let resolvedHandoverModel: string | null | undefined = input.model;
    if (resolvedHandoverModel === undefined) {
      const targetPid = input.targetProfileId ?? null;
      if (targetPid?.startsWith('provider:')) {
        const provId = targetPid.slice('provider:'.length);
        const prov = (this.store.getSettings().providers ?? []).find((p) => p.id === provId);
        resolvedHandoverModel = prov?.defaultModelId || prov?.models[0]?.id || null;
      } else if (
        internalOpts?.autoFallback ||
        input.targetAgentId !== task.activeAgentId ||
        task.activeProfileId?.startsWith('provider:')
      ) {
        const cachedTarget = detectAgents().find((a) => a.id === input.targetAgentId);
        resolvedHandoverModel = cachedTarget?.defaultModel ?? null;
      }
    }

    return this.startRun(
      taskId,
      {
        prompt: handoverPrompt,
        agentId: input.targetAgentId,
        profileId: input.targetProfileId ?? undefined,
        model: resolvedHandoverModel,
        executionMode: input.executionMode,
        parentNodeId: handoverNode.id
      },
      {
        isFork: true,
        isHandover: true,
        displayPromptOverride: input.note?.trim() || '',
        autoHopCount: internalOpts?.autoHopCount ?? 0
      }
    );
  }

  private scanCustomCommandFiles(agentId: AgentId, worktreePath?: string | null): AgentSlashCommand[] {
    const home = os.homedir();
    const dirs: string[] = [];
    if (agentId === 'claude') {
      dirs.push(path.join(home, '.claude', 'commands'));
      if (worktreePath) dirs.push(path.join(worktreePath, '.claude', 'commands'));
    } else if (agentId === 'codex') {
      dirs.push(path.join(home, '.codex', 'prompts'));
    } else if (agentId === 'gemini') {
      dirs.push(path.join(home, '.gemini', 'commands'));
      if (worktreePath) dirs.push(path.join(worktreePath, '.gemini', 'commands'));
    } else if (agentId === 'opencode') {
      dirs.push(path.join(home, '.config', 'opencode', 'command'));
      if (worktreePath) dirs.push(path.join(worktreePath, '.opencode', 'command'));
    } else if (agentId === 'codebuddy') {
      dirs.push(path.join(home, '.codebuddy', 'commands'));
      if (worktreePath) {
        dirs.push(path.join(worktreePath, '.codebuddy', 'commands'));
      }
    } else if (agentId === 'workbuddy') {
      dirs.push(path.join(home, '.workbuddy', 'commands'));
      if (worktreePath) {
        dirs.push(path.join(worktreePath, '.workbuddy', 'commands'));
      }
    } else if (agentId === 'omp') {
      dirs.push(path.join(home, '.omp', 'agent', 'commands'));
      if (worktreePath) {
        dirs.push(path.join(worktreePath, '.omp', 'commands'));
      }
    } else if (agentId === 'grok') {
      dirs.push(path.join(home, '.grok', 'commands'));
      if (worktreePath) {
        dirs.push(path.join(worktreePath, '.grok', 'commands'));
      }
    }
    const found: AgentSlashCommand[] = [];
    const seen = new Set<string>();
    for (const dir of dirs) {
      if (!fs.existsSync(dir)) continue;
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const entry of entries) {
        if (!entry.isFile()) continue;
        const ext = path.extname(entry.name).toLowerCase();
        if (ext !== '.md' && ext !== '.toml') continue;
        const slug = entry.name.slice(0, -ext.length).trim();
        if (!slug || seen.has(slug.toLowerCase())) continue;
        seen.add(slug.toLowerCase());
        let desc = '';
        try {
          const raw = fs.readFileSync(path.join(dir, entry.name), 'utf8').slice(0, 600);
          const fmDesc = raw.match(/^description\s*[:=]\s*["']?([^\r\n"']+)["']?/im);
          if (fmDesc?.[1]) {
            desc = fmDesc[1].trim();
          } else {
            const firstLine = raw
              .split(/\r?\n/)
              .map((l) => l.replace(/^#+\s*/, '').trim())
              .find((l) => l && !l.startsWith('---'));
            if (firstLine) desc = firstLine.slice(0, 120);
          }
        } catch {
          // Ignore unreadable file
        }
        found.push({
          name: slug,
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: slug,
          titleEn: slug,
          descZh: desc || `自定义原生命令 (/${slug})`,
          descEn: desc || `Custom native command (/${slug})`,
          argsHintZh: '[参数]',
          argsHintEn: '[args]',
          immediate: false
        });
      }
    }
    return found;
  }

  listAgentSlashCommands(agentId: AgentId, taskId?: string): AgentSlashCommand[] {
    const task = taskId ? this.store.getTask(taskId) : undefined;
    const base = getSlashCommandsForAgent(agentId);
    const merged: AgentSlashCommand[] = [...base];
    const seen = new Set<string>();
    for (const cmd of base) {
      seen.add(cmd.name.toLowerCase());
      for (const alias of cmd.aliases) {
        seen.add(alias.toLowerCase());
      }
    }

    // 1. Merge dynamically discovered native CLI commands (ACP available_commands_update / Claude init)
    for (const dyn of this.nativeCommandsByAgent.get(agentId) ?? []) {
      const key = dyn.name.toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      merged.push({
        name: dyn.name,
        aliases: [],
        category: 'workflow',
        execution: 'native',
        source: 'native',
        titleZh: dyn.name,
        titleEn: dyn.name,
        descZh: dyn.description || `原生 ${agentId} 斜杠命令`,
        descEn: dyn.description || `Native ${agentId} slash command`,
        ...(dyn.inputHint ? { argsHintZh: dyn.inputHint, argsHintEn: dyn.inputHint } : {}),
        immediate: false
      });
    }

    // 2. Merge local custom command files (.claude/commands, .codex/prompts, .gemini/commands, .opencode/command)
    for (const custom of this.scanCustomCommandFiles(agentId, task?.worktreePath ?? null)) {
      const key = custom.name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(custom);
    }

    // 3. Merge enabled local skills (similar to native IDE slash menus listing skills below core commands)
    try {
      const skills = this.listSkills();
      for (const skill of skills) {
        if (skill.enabled === false) continue;
        const rawSlug = path.basename(skill.dirPath || '') || skill.name;
        const slug = rawSlug
          .trim()
          .replace(/\s+/g, '-')
          .replace(/[^a-z0-9_.:-]/gi, '');
        const key = slug.toLowerCase();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        merged.push({
          name: slug,
          aliases: [],
          category: 'workflow',
          execution: 'skill',
          source: 'skill',
          titleZh: skill.name,
          titleEn: skill.name,
          descZh: skill.description || `调用技能 ${skill.name}`,
          descEn: skill.description || `Invoke skill ${skill.name}`,
          argsHintZh: '[任务说明]',
          argsHintEn: '[task]',
          immediate: false,
          skillPath: skill.skillFilePath
        });
      }
    } catch {
      // Ignore skill discovery errors
    }

    return merged;
  }

  async executeSlashCommand(
    taskId: string,
    input: ExecuteSlashCommandInput
  ): Promise<ExecuteSlashCommandResult> {
    const task = this.store.getTask(taskId);
    if (!task) {
      throw new Error(`Task not found: ${taskId}`);
    }
    const agentId = task.activeAgentId;
    const effectiveCommands = this.listAgentSlashCommands(agentId, taskId);
    const resolved = resolveSlashCommandFromList(effectiveCommands, input.input);
    if (!resolved) {
      return {
        ok: false,
        handled: false,
        commandName: input.input.trim().split(/\s+/)[0] ?? '',
        action: 'unknown',
        summary: `Unsupported slash command for ${agentId}`,
        openInspectorTab: null
      };
    }

    const { command, rawCommandToken, args } = resolved;
    const allNodes = this.trees.list(taskId);
    const parentId = allNodes[allNodes.length - 1]?.id ?? null;
    const profileId = input.profileId !== undefined ? input.profileId : task.activeProfileId;
    const chosenProvider = profileId?.startsWith('provider:')
      ? (this.store.getSettings().providers ?? []).find((p) => `provider:${p.id}` === profileId)
      : undefined;
    const sessionSlotKey = chosenProvider ? `${agentId}@provider:${chosenProvider.id}` : agentId;
    const activeModel = input.model ?? task.activeModel ?? null;

    const allRuns = this.store.listRuns(taskId);
    const latestTokenRun = [...allRuns].reverse().find((r) => (r.contextUsedTokens ?? 0) > 0);
    const prevContextTokens = latestTokenRun?.contextUsedTokens ?? 0;
    const matchedProvModel = activeModel
      ? chosenProvider?.models.find((m) => m.id === activeModel)
      : undefined;
    const inferredPrevWindow = inferModelContextWindowTokens(latestTokenRun?.model ?? activeModel);
    const providerPrevWindow = matchedProvModel?.contextWindow
      ? parseTokenSpecCount(inferProviderModelSpec(matchedProvModel).contextWindow, 0)
      : 0;
    const prevContextWindow =
      latestTokenRun?.contextWindowSize ??
      (providerPrevWindow > 0 ? Math.max(providerPrevWindow, inferredPrevWindow) : inferredPrevWindow);

    const resetSessionSlots = () => {
      const nextSessionIds = { ...(task.sessionIds ?? {}) };
      delete nextSessionIds[sessionSlotKey];
      delete nextSessionIds[agentId];
      task.sessionIds = nextSessionIds;
      task.updatedAt = new Date().toISOString();
      this.store.upsertTask(task);
      disposeAcpSessionPool(`${taskId}:${agentId}:`);
      this.broadcast({ event: 'task.updated', payload: task });
    };

    const appendMarkerRun = (contextUsedTokens: number, label: string) => {
      const now = new Date().toISOString();
      const markerRun: Run = {
        id: `slash-${crypto.randomUUID().slice(0, 8)}`,
        taskId,
        agentId,
        profileId: profileId ?? null,
        model: activeModel,
        executionMode: task.executionMode ?? 'full-auto',
        reasoningEffort: task.reasoningEffort ?? 'medium',
        transportUsed: null,
        prompt: label,
        parentNodeId: parentId,
        sessionId: null,
        status: 'completed',
        errorMessage: null,
        inputTokens: 0,
        outputTokens: 0,
        contextUsedTokens,
        contextWindowSize: prevContextWindow,
        startedAt: now,
        endedAt: now
      };
      this.store.upsertRun(markerRun);
      this.broadcast({ event: 'run.updated', payload: markerRun });
      return markerRun;
    };

    switch (command.execution) {
      case 'compact': {
        const resumeSessionId = task.sessionIds?.[sessionSlotKey] ?? task.sessionIds?.[agentId] ?? null;
        let nativeFallbackReason: string | null = null;

        // 1. Prefer real native CLI compaction whenever an active CLI session exists.
        if (resumeSessionId && agentId === 'antigravity') {
          const profileEnv =
            profileId && !profileId.startsWith('provider:')
              ? (this.store.getQuotaProfile(profileId)?.envOverrides ?? {})
              : {};
          const nativeRes = await compactAntigravityConversation(resumeSessionId, profileEnv);
          if (nativeRes.ok) {
            const detailLines = [
              `已调用 Antigravity CLI 原生命令（\`agy conversations compact --yes\`）压缩会话 \`${resumeSessionId}\`。`,
              `- **模式**：Agent 原生压缩（底层会话保持连续，无需重置）`,
              ...(args ? [`- **附加重点**：${args}`] : []),
              ...(nativeRes.output ? ['', '```text', nativeRes.output.slice(0, 600), '```'] : [])
            ];
            this.appendNode({
              taskId,
              runId: `slash-${crypto.randomUUID().slice(0, 8)}`,
              parentId,
              type: 'handover',
              agentId,
              title: `原生上下文已压缩 (/${rawCommandToken})`,
              content: detailLines.join('\n'),
              meta: {
                compacted: true,
                nativeCompacted: true,
                nativeEngine: 'antigravity',
                keptSessionId: resumeSessionId,
                previousContextTokens: prevContextTokens,
                focus: args || null
              }
            });
            return {
              ok: true,
              handled: true,
              commandName: rawCommandToken,
              action: 'compact_native',
              summary: '已通过 Antigravity 原生命令完成压缩，底层会话保持连续',
              openInspectorTab: null
            };
          }
          nativeFallbackReason = nativeRes.error || 'Antigravity 原生压缩未就绪';
          this.log('warn', 'slash', `Antigravity native compact failed, falling back: ${nativeFallbackReason}`);
        } else if (
          resumeSessionId &&
          (agentId === 'claude' ||
            agentId === 'gemini' ||
            agentId === 'opencode' ||
            agentId === 'codebuddy' ||
            agentId === 'workbuddy' ||
            agentId === 'omp' ||
            agentId === 'grok')
        ) {
          const nativeToken = agentId === 'gemini' ? 'compress' : 'compact';
          const nativeCmd = `/${nativeToken}${args ? ` ${args}` : ''}`;
          const engineLabel =
            agentId === 'claude'
              ? 'Claude Code'
              : agentId === 'gemini'
                ? 'Gemini CLI'
                : agentId === 'codebuddy'
                  ? 'CodeBuddy'
                  : agentId === 'workbuddy'
                    ? 'WorkBuddy'
                    : agentId === 'omp'
                      ? 'OMP'
                      : agentId === 'grok'
                        ? 'Grok'
                        : 'OpenCode';
          this.appendNode({
            taskId,
            runId: `slash-${crypto.randomUUID().slice(0, 8)}`,
            parentId,
            type: 'handover',
            agentId,
            title: `原生上下文压缩 (${nativeCmd})`,
            content: [
              `已向 **${engineLabel}** 当前底层会话 \`${resumeSessionId}\` 直接下发原生 \`${nativeCmd}\` 指令。`,
              `- **模式**：Agent 原生压缩（底层会话保持连续，由 ${engineLabel} 自行在窗口内完成压缩）`
            ].join('\n'),
            meta: {
              compacted: true,
              nativeCompacted: true,
              nativeEngine: agentId,
              keptSessionId: resumeSessionId,
              previousContextTokens: prevContextTokens,
              focus: args || null
            }
          });
          this.startRun(
            taskId,
            {
              prompt: nativeCmd,
              profileId,
              model: activeModel
            },
            { displayPromptOverride: nativeCmd, isNativeSlashCommand: true }
          );
          return {
            ok: true,
            handled: true,
            commandName: rawCommandToken,
            action: 'compact_native',
            summary: `已向 ${engineLabel} 原生会话下发 ${nativeCmd} 压缩指令`,
            openInspectorTab: null
          };
        } else if (!resumeSessionId) {
          nativeFallbackReason = '当前尚无已建立的底层原生会话';
        } else {
          nativeFallbackReason = `${agentId} 暂不支持无头原生压缩指令`;
        }

        // 2. Fallback: Phasor structured checkpoint compaction + fresh CLI session on next turn.
        let boundaryIdx = -1;
        for (let i = allNodes.length - 1; i >= 0; i -= 1) {
          const m = allNodes[i].meta as Record<string, unknown> | undefined;
          if (m?.sessionCleared || m?.compacted) {
            boundaryIdx = i;
            break;
          }
        }
        const relevantNodes = boundaryIdx >= 0 ? allNodes.slice(boundaryIdx) : allNodes;
        const userPrompts = relevantNodes
          .filter((n) => n.type === 'prompt')
          .slice(-5)
          .map((n) => `- ${n.content.replace(/\s+/g, ' ').trim().slice(0, 220)}`);
        const assistantMsgs = relevantNodes
          .filter((n) => n.type === 'message' || n.type === 'handover')
          .slice(-5)
          .map((n) => {
            const prefix = n.type === 'handover' ? '[交接/摘要]' : `[${n.agentId}]`;
            return `- ${prefix} ${n.content.replace(/\s+/g, ' ').trim().slice(0, 320)}`;
          });
        let changedFiles: string[] = [];
        try {
          changedFiles = listGitChangedFiles(task.worktreePath);
        } catch {
          // Ignore non-git worktree
        }

        const lines: string[] = [
          `### Phasor 摘要检查点 (\`/${rawCommandToken}\`)`,
          `- **任务**：${task.title}（分支 \`${task.branchName}\`）`,
          ...(nativeFallbackReason
            ? [`- **压缩方式**：Phasor 检查点回退（${nativeFallbackReason}）`]
            : []),
          ...(args ? [`- **指定保留重点**：${args}`] : []),
          ...(changedFiles.length > 0
            ? [
                `- **当前变更文件 (${changedFiles.length})**：${changedFiles
                  .slice(0, 12)
                  .map((f) => `\`${f}\``)
                  .join('、')}${changedFiles.length > 12 ? ' 等' : ''}`
              ]
            : []),
          ...(userPrompts.length > 0 ? ['', '**近期指令要点：**', ...userPrompts] : []),
          ...(assistantMsgs.length > 0 ? ['', '**关键进展与结论：**', ...assistantMsgs] : [])
        ];
        const summaryContent = lines.join('\n');
        const estimatedCompactTokens = Math.max(120, Math.round(summaryContent.length / 2.6));

        resetSessionSlots();
        const marker = appendMarkerRun(estimatedCompactTokens, `/${rawCommandToken}${args ? ` ${args}` : ''}`);
        this.appendNode({
          taskId,
          runId: marker.id,
          parentId,
          type: 'handover',
          agentId,
          title: `上下文已压缩 · Phasor 检查点 (/${rawCommandToken})`,
          content: summaryContent,
          meta: {
            compacted: true,
            nativeCompacted: false,
            fallbackReason: nativeFallbackReason,
            clearedSessionKey: sessionSlotKey,
            previousContextTokens: prevContextTokens,
            estimatedCompactTokens,
            focus: args || null
          }
        });

        const beforeText =
          prevContextTokens > 0 ? `${(prevContextTokens / 1000).toFixed(1)}k` : '当前';
        const afterText = `${(estimatedCompactTokens / 1000).toFixed(1)}k`;
        return {
          ok: true,
          handled: true,
          commandName: rawCommandToken,
          action: 'compact',
          summary: `已完成 Phasor 检查点压缩（${beforeText} → ~${afterText} tokens），下一轮将携带摘要开启新会话`,
          openInspectorTab: null
        };
      }

      case 'clear': {
        resetSessionSlots();
        const marker = appendMarkerRun(0, `/${rawCommandToken}`);
        this.appendNode({
          taskId,
          runId: marker.id,
          parentId,
          type: 'status',
          agentId,
          title: `会话上下文已重置 (/${rawCommandToken})`,
          content: `已清除 \`${agentId}\` 的底层会话记忆，接下来的对话将从全新空白上下文开始。`,
          meta: {
            sessionCleared: true,
            clearedSessionKey: sessionSlotKey
          }
        });
        return {
          ok: true,
          handled: true,
          commandName: rawCommandToken,
          action: 'clear',
          summary: `已重置 ${agentId} 会话上下文`,
          openInspectorTab: null
        };
      }

      case 'mode': {
        const nextMode = command.modeValue ?? 'plan';
        this.updateTask(taskId, { executionMode: nextMode });
        this.appendNode({
          taskId,
          runId: `slash-${crypto.randomUUID().slice(0, 8)}`,
          parentId,
          type: 'status',
          agentId,
          title: `已切换执行模式 → ${nextMode}`,
          content: `执行模式已切换为 \`${nextMode}\`。${args ? '正在按新模式执行指令...' : ''}`,
          meta: { slashCommand: rawCommandToken, executionMode: nextMode }
        });
        if (args) {
          this.startRun(taskId, {
            prompt: args,
            executionMode: nextMode,
            profileId,
            model: activeModel
          });
        }
        return {
          ok: true,
          handled: true,
          commandName: rawCommandToken,
          action: 'mode',
          summary: `已切换执行模式为 ${nextMode}`,
          openInspectorTab: null
        };
      }

      case 'effort': {
        const nextEffort = command.effortValue ?? 'high';
        this.updateTask(taskId, { reasoningEffort: nextEffort });
        this.appendNode({
          taskId,
          runId: `slash-${crypto.randomUUID().slice(0, 8)}`,
          parentId,
          type: 'status',
          agentId,
          title: `已切换推理深度 → ${nextEffort}`,
          content: `当前 \`${agentId}\` 推理强度已调整为 \`${nextEffort}\`。${args ? '正在执行指令...' : ''}`,
          meta: { slashCommand: rawCommandToken, reasoningEffort: nextEffort }
        });
        if (args) {
          this.startRun(taskId, {
            prompt: args,
            reasoningEffort: nextEffort,
            profileId,
            model: activeModel
          });
        }
        return {
          ok: true,
          handled: true,
          commandName: rawCommandToken,
          action: 'effort',
          summary: `已切换推理深度为 ${nextEffort}`,
          openInspectorTab: null
        };
      }

      case 'context': {
        let changedFiles: string[] = [];
        try {
          changedFiles = listGitChangedFiles(task.worktreePath);
        } catch {
          // Ignore non-git worktree
        }
        const pct =
          prevContextWindow > 0 ? Math.min(100, Math.round((prevContextTokens / prevContextWindow) * 100)) : 0;
        const activeSid = task.sessionIds?.[sessionSlotKey] ?? null;
        const msgCount = allNodes.filter((n) => n.type === 'prompt' || n.type === 'message').length;
        const toolCount = allNodes.filter((n) => n.type === 'tool_call').length;
        const content = [
          `### 上下文状态 (\`/${rawCommandToken}\`)`,
          `- **当前智能体**：\`${agentId}\` · 模型 \`${activeModel ?? '默认'}\``,
          `- **底层会话 ID**：\`${activeSid ?? '尚未建立 / 新会话'}\``,
          `- **上下文占用**：\`${(prevContextTokens / 1000).toFixed(1)}k / ${(prevContextWindow / 1000).toFixed(0)}k\`（**${pct}%**）`,
          `- **历史节点**：${msgCount} 条对话消息 · ${toolCount} 次工具调用 · ${changedFiles.length} 个变更文件`,
          `- **建议**：当上下文超过 60% 时可输入 \`/${agentId === 'gemini' ? 'compress' : 'compact'}\` 压缩上下文。`
        ].join('\n');
        this.appendNode({
          taskId,
          runId: `slash-${crypto.randomUUID().slice(0, 8)}`,
          parentId,
          type: 'status',
          agentId,
          title: `上下文诊断 (/${rawCommandToken})`,
          content,
          meta: { slashCommand: rawCommandToken }
        });
        return {
          ok: true,
          handled: true,
          commandName: rawCommandToken,
          action: 'context',
          summary: `上下文已用 ${pct}%`,
          openInspectorTab: command.name === 'tree' ? 'tree' : null
        };
      }

      case 'status': {
        const totalIn = allRuns.reduce((s, r) => s + (r.inputTokens ?? 0), 0);
        const totalOut = allRuns.reduce((s, r) => s + (r.outputTokens ?? 0), 0);
        const detected = (getCachedAgents() ?? detectAgents()).find((a) => a.id === agentId);
        const activeProf = profileId && !profileId.startsWith('provider:')
          ? this.store.getQuotaProfile(profileId)
          : undefined;
        const balanceLine =
          activeProf?.balanceInfo?.summaryText ?? detected?.balanceInfo?.summaryText ?? null;
        const accountLabel = chosenProvider
          ? `${chosenProvider.name} (服务商)`
          : activeProf?.name ?? detected?.activeAccountLabel ?? '默认账号';
        const content = [
          `### 会话状态与用量 (\`/${rawCommandToken}\`)`,
          `- **Agent / 模型**：\`${detected?.label ?? agentId}\` · \`${activeModel ?? '默认'}\``,
          `- **模式 / 推理**：\`${task.executionMode ?? 'full-auto'}\` · \`${task.reasoningEffort ?? 'medium'}\``,
          `- **当前账号 / 套餐**：${accountLabel}${balanceLine ? `（${balanceLine}）` : ''}`,
          `- **累计 Token**：输入 \`${(totalIn / 1000).toFixed(1)}k\` · 输出 \`${(totalOut / 1000).toFixed(1)}k\`（共 ${allRuns.length} 次运行）`,
          `- **工作区分支**：\`${task.branchName}\``
        ].join('\n');
        this.appendNode({
          taskId,
          runId: `slash-${crypto.randomUUID().slice(0, 8)}`,
          parentId,
          type: 'status',
          agentId,
          title: `会话状态 (/${rawCommandToken})`,
          content,
          meta: { slashCommand: rawCommandToken }
        });
        return {
          ok: true,
          handled: true,
          commandName: rawCommandToken,
          action: 'status',
          summary: `已输出 ${agentId} 会话状态`,
          openInspectorTab: null
        };
      }

      case 'diff': {
        let changedFiles: string[] = [];
        try {
          changedFiles = listGitChangedFiles(task.worktreePath);
        } catch {
          // Ignore non-git worktree
        }
        const content =
          changedFiles.length > 0
            ? [
                `### Git 变更摘要 (\`/${rawCommandToken}\`)`,
                `当前分支 \`${task.branchName}\` 共检测到 **${changedFiles.length}** 个变更文件：`,
                ...changedFiles.slice(0, 20).map((f) => `- \`${f}\``)
              ].join('\n')
            : `当前工作区（\`${task.branchName}\`）暂无未提交改动。`;
        this.appendNode({
          taskId,
          runId: `slash-${crypto.randomUUID().slice(0, 8)}`,
          parentId,
          type: 'status',
          agentId,
          title: `代码变更概览 (/${rawCommandToken})`,
          content,
          meta: { slashCommand: rawCommandToken }
        });
        if (args) {
          this.startRun(taskId, {
            prompt: `Inspect the current git diff in this workspace and answer:\n${args}`,
            profileId,
            model: activeModel
          });
        }
        return {
          ok: true,
          handled: true,
          commandName: rawCommandToken,
          action: 'diff',
          summary: `共 ${changedFiles.length} 个变更文件`,
          openInspectorTab: 'diff'
        };
      }

      case 'native': {
        const rawNativePrompt = `/${rawCommandToken}${args ? ` ${args}` : ''}`;
        this.startRun(
          taskId,
          {
            prompt: rawNativePrompt,
            profileId,
            model: activeModel
          },
          {
            displayPromptOverride: rawNativePrompt,
            isNativeSlashCommand: true
          }
        );
        return {
          ok: true,
          handled: true,
          commandName: rawCommandToken,
          action: 'native',
          summary: `已原样透传原生命令 /${rawCommandToken}`,
          openInspectorTab: null
        };
      }

      case 'skill': {
        const display = `/${rawCommandToken}${args ? ` ${args}` : ''}`;
        const skillPrompt = command.skillPath
          ? `Use the skill "${command.titleEn}" by reading and following its instructions at \`${command.skillPath}\`.${args ? `\n\nUser request:\n${args}` : ''}`
          : `Apply the "${command.titleEn}" skill.${args ? `\n\nUser request:\n${args}` : ''}`;
        this.startRun(
          taskId,
          {
            prompt: skillPrompt,
            profileId,
            model: activeModel
          },
          { displayPromptOverride: display }
        );
        return {
          ok: true,
          handled: true,
          commandName: rawCommandToken,
          action: 'skill',
          summary: `已调用技能 /${rawCommandToken}`,
          openInspectorTab: null
        };
      }

      case 'prompt': {
        const basePrompt = command.promptTemplate ?? `Execute /${rawCommandToken}`;
        const finalPrompt = args ? `${basePrompt}\n\nUser focus:\n${args}` : basePrompt;
        this.startRun(taskId, {
          prompt: finalPrompt,
          profileId,
          model: activeModel
        });
        return {
          ok: true,
          handled: true,
          commandName: rawCommandToken,
          action: 'prompt',
          summary: `已触发 /${rawCommandToken}`,
          openInspectorTab: null
        };
      }
    }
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

    // Antigravity shares one OS-level credential, so never cycle between duplicate agy profiles
    const sameAgentAlt =
      currentAgentId === 'antigravity'
        ? undefined
        : allProfiles.find(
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

  resolveAgentDefaults(agentId: AgentId): {
    profileId: string | null;
    model: string | null;
    reasoningEffort: ReasoningEffort;
  } {
    const settings = this.store.getSettings();
    const engineCfg = settings.engines[agentId];
    const providers = (settings.providers ?? []).filter(
      (p) =>
        p.enabled &&
        Boolean(p.apiKey) &&
        p.targetAgents.includes(agentId) &&
        Boolean(resolveProviderEndpointForAgent(p, agentId))
    );
    const agentProfiles = this.store.listQuotaProfiles().filter((p) => p.agentId === agentId);

    let profileId: string | null = null;
    let chosenProvider: UnifiedProvider | undefined;

    const savedProfileId = engineCfg?.defaultProfileId;
    if (savedProfileId?.startsWith('provider:')) {
      const provId = savedProfileId.slice('provider:'.length);
      chosenProvider = providers.find((p) => p.id === provId);
      if (chosenProvider) {
        profileId = `provider:${chosenProvider.id}`;
      }
    } else if (savedProfileId) {
      const matched = agentProfiles.find((p) => p.id === savedProfileId);
      if (matched) {
        profileId = matched.id;
      }
    }

    if (!profileId && !chosenProvider) {
      const cached = detectAgents().find((a) => a.id === agentId);
      if (cached && cached.authStatus !== 'ready' && providers.length > 0) {
        chosenProvider = providers[0];
        profileId = `provider:${chosenProvider.id}`;
      } else {
        profileId = (agentProfiles.find((p) => p.isDefault) ?? agentProfiles[0])?.id ?? null;
      }
    }

    const savedModel = engineCfg?.defaultModel?.trim() || null;
    const cachedAgent = detectAgents().find((a) => a.id === agentId);
    const nativeModelIds = new Set((cachedAgent?.models ?? []).map((m) => m.id));
    const validProfileIds = new Set(agentProfiles.map((p) => p.id));
    const validProviderIds = new Set(providers.map((p) => `provider:${p.id}`));
    const foreignProviderModels = new Set(
      (settings.providers ?? [])
        .filter((p) => !p.targetAgents.includes(agentId))
        .flatMap((p) => [p.defaultModelId, ...p.models.map((m) => m.id)])
        .filter((id): id is string => Boolean(id) && !nativeModelIds.has(id))
    );

    const isProfileCompatible = (pid: string | null | undefined): boolean => {
      if (!pid) return true;
      if (pid.startsWith('provider:')) return validProviderIds.has(pid);
      return validProfileIds.has(pid);
    };

    const isModelCompatible = (
      m: string | null | undefined,
      pid: string | null | undefined
    ): m is string => {
      if (!m || !m.trim()) return false;
      if (pid?.startsWith('provider:')) return validProviderIds.has(pid);
      if (nativeModelIds.size > 0 && nativeModelIds.has(m)) return true;
      return !foreignProviderModels.has(m);
    };

    let model: string | null = isModelCompatible(savedModel, profileId) ? savedModel : null;
    let reasoningEffort: ReasoningEffort = engineCfg?.reasoningEffort ?? 'medium';

    // Fall back to the most recently used valid model/profile from this agent's past tasks & runs
    if (!model) {
      const historyCandidates: Array<{
        ts: string;
        profileId: string | null;
        model: string | null;
        reasoningEffort?: ReasoningEffort;
      }> = [];

      for (const t of this.store.listTasks()) {
        if (t.activeAgentId === agentId && t.activeModel) {
          historyCandidates.push({
            ts: t.updatedAt,
            profileId: t.activeProfileId ?? null,
            model: t.activeModel,
            reasoningEffort: t.reasoningEffort
          });
        }
      }
      for (const r of this.store.listRuns()) {
        if (r.agentId === agentId && r.model) {
          historyCandidates.push({
            ts: r.startedAt,
            profileId: r.profileId ?? null,
            model: r.model,
            reasoningEffort: r.reasoningEffort
          });
        }
      }

      historyCandidates.sort((a, b) => b.ts.localeCompare(a.ts));
      const matchedHistory = historyCandidates.find(
        (c) => isProfileCompatible(c.profileId) && isModelCompatible(c.model, c.profileId)
      );
      if (matchedHistory) {
        model = matchedHistory.model;
        if (matchedHistory.profileId) {
          profileId = matchedHistory.profileId;
          if (profileId.startsWith('provider:')) {
            const provId = profileId.slice('provider:'.length);
            chosenProvider = providers.find((p) => p.id === provId);
          }
        }
        if (matchedHistory.reasoningEffort) {
          reasoningEffort = matchedHistory.reasoningEffort;
        }
      }
    }

    if (!model && cachedAgent?.defaultModel) {
      model = cachedAgent.defaultModel;
    }

    if (chosenProvider) {
      const provModelIds = new Set(chosenProvider.models.map((m) => m.id));
      if (!model || (provModelIds.size > 0 && !provModelIds.has(model))) {
        model = chosenProvider.defaultModelId || chosenProvider.models[0]?.id || model;
      }
    }

    return {
      profileId,
      model,
      reasoningEffort
    };
  }

  private rememberAgentSelection(
    agentId: AgentId,
    selection: {
      profileId?: string | null;
      model?: string | null;
      reasoningEffort?: ReasoningEffort;
    }
  ): void {
    const settings = this.store.getSettings();
    const existing = settings.engines[agentId];
    const nextProfileId =
      selection.profileId !== undefined ? selection.profileId : (existing?.defaultProfileId ?? null);
    const nextModel =
      selection.model !== undefined ? selection.model : (existing?.defaultModel ?? null);
    const nextEffort =
      selection.reasoningEffort !== undefined
        ? selection.reasoningEffort
        : (existing?.reasoningEffort ?? 'medium');

    if (
      existing &&
      (existing.defaultProfileId ?? null) === nextProfileId &&
      (existing.defaultModel ?? null) === nextModel &&
      existing.reasoningEffort === nextEffort
    ) {
      return;
    }

    const nextEngine = {
      agentId,
      enabled: existing?.enabled ?? true,
      showInStatusBar: existing?.showInStatusBar ?? true,
      customCommandPath: existing?.customCommandPath ?? null,
      authMode: existing?.authMode ?? 'oauth',
      apiKey: existing?.apiKey ?? '',
      providers: existing?.providers ?? [],
      activeProviderId: existing?.activeProviderId ?? null,
      defaultProfileId: nextProfileId,
      defaultModel: nextModel,
      reasoningEffort: nextEffort,
      defaultExecutionMode: existing?.defaultExecutionMode ?? 'full-auto',
      ...(existing?.preferredTransport ? { preferredTransport: existing.preferredTransport } : {}),
      ...(existing?.autoAcpFallback !== undefined ? { autoAcpFallback: existing.autoAcpFallback } : {})
    };

    this.store.saveSettings({
      ...settings,
      engines: {
        ...settings.engines,
        [agentId]: nextEngine
      }
    });
    this.broadcast({ event: 'settings.updated', payload: this.getSanitizedSettings() });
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
          p.targetAgents.includes(agentId) &&
          Boolean(resolveProviderEndpointForAgent(p, agentId))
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
            Boolean(resolveProviderEndpointForAgent(p, agentId))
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
    autoHopCount = 0,
    sessionOpts?: {
      isolatedDelegationSession?: boolean;
      delegationThreadRootRunId?: string;
    }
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
      const resolvedEndpoint = resolveProviderEndpointForAgent(chosenProvider, run.agentId);
      effectiveModel =
        run.model || chosenProvider.defaultModelId || chosenProvider.models[0]?.id || null;
      providerConfig = {
        id: chosenProvider.id,
        name: chosenProvider.name,
        protocol: resolvedEndpoint?.protocol ?? chosenProvider.protocol,
        baseUrl: resolvedEndpoint?.baseUrl ?? chosenProvider.baseUrl,
        apiKey: chosenProvider.apiKey,
        models: chosenProvider.models,
        defaultModelId: chosenProvider.defaultModelId,
        smallModelId: chosenProvider.smallModelId
      };
    } else {
      const engineEnv: Record<string, string> = {};
      const inspectedProfile = profile ? inspectQuotaProfileAuth(profile) : null;
      const isOfficialOAuthProfile =
        inspectedProfile !== null &&
        (inspectedProfile.authKind === 'local_default' ||
          inspectedProfile.authKind === 'oauth_isolated') &&
        !inspectedProfile.hasEnvSecret;
      if (engineCfg && !isOfficialOAuthProfile) {
        if (engineCfg.authMode === 'api_key' && engineCfg.apiKey) {
          if (run.agentId === 'claude') engineEnv.ANTHROPIC_API_KEY = engineCfg.apiKey;
          else if (run.agentId === 'codex') engineEnv.OPENAI_API_KEY = engineCfg.apiKey;
          else if (run.agentId === 'gemini') engineEnv.GEMINI_API_KEY = engineCfg.apiKey;
          else if (run.agentId === 'codebuddy' || run.agentId === 'workbuddy') engineEnv.CODEBUDDY_API_KEY = engineCfg.apiKey;
          else if (run.agentId === 'grok') engineEnv.XAI_API_KEY = engineCfg.apiKey;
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

    const beforeFiles = new Set(listGitChangedFiles(task.worktreePath));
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
      const activePort = this.boundPort ?? Number(process.env.PHASOR_PORT || 4318);
      const daemonUrl = `http://127.0.0.1:${activePort}`;
      const accessToken = this.getAccessControlConfig().accessToken?.trim() ?? '';
      const workerDepth = this.getTaskNestingDepth(task.id);
      const runEnvOverrides: Record<string, string> = {
        ...envOverrides,
        PHASOR_TASK_ID: task.id,
        PHASOR_RUN_ID: run.id,
        PHASOR_DAEMON_URL: daemonUrl,
        PHASOR_WORKER_DEPTH: String(workerDepth),
        ...(accessToken ? { PHASOR_ACCESS_TOKEN: accessToken } : {}),
        ...(task.parentTaskId ? { PHASOR_PARENT_TASK_ID: task.parentTaskId } : {})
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
                { name: 'PHASOR_DAEMON_URL', value: daemonUrl },
                { name: 'PHASOR_WORKER_DEPTH', value: String(workerDepth) },
                ...(accessToken ? [{ name: 'PHASOR_ACCESS_TOKEN', value: accessToken }] : []),
                ...(task.parentTaskId
                  ? [{ name: 'PHASOR_PARENT_TASK_ID', value: task.parentTaskId }]
                  : [])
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
          (run.agentId === 'antigravity' ||
          run.agentId === 'dsh' ||
          run.agentId === 'codebuddy' ||
          run.agentId === 'omp' ||
          run.agentId === 'grok'
            ? 'acp'
            : 'native'),
        autoAcpFallback: engineCfg?.autoAcpFallback ?? true,
        resumeSessionId,
        sessionPoolKey: sessionOpts?.isolatedDelegationSession
          ? `${task.id}:delegation:${sessionOpts.delegationThreadRootRunId ?? run.id}:${run.agentId}:${run.profileId ?? 'default'}`
          : `${task.id}:${run.agentId}:${run.profileId ?? 'default'}`,
        mcpServers: workbenchMcpServers,
        onTransportUsed: (transportUsed) => {
          run.transportUsed = transportUsed;
          this.store.upsertRun(run);
          this.broadcast({ event: 'run.updated', payload: run });
        },
        onCommandsUpdate: (commands) => {
          if (commands.length > 0) {
            this.nativeCommandsByAgent.set(run.agentId, commands);
          }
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
          run.sessionId = sid;
          this.store.upsertRun(run);
          this.broadcast({ event: 'run.updated', payload: run });
          if (!sessionOpts?.isolatedDelegationSession) {
            const latestTask = this.store.getTask(task.id);
            if (latestTask) {
              this.updateTask(task.id, {
                sessionIds: { ...(latestTask.sessionIds ?? {}), [sessionSlotKey]: sid }
              } as UpdateTaskInput);
            }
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

          // Auto-approve reading Phasor's own built-in skill files without interrupting the user
          const isPhasorBuiltinSkillRead =
            !matchedPattern &&
            /[\\/]skills[\\/]phasor-(?:orchestration|browser|computer-use|workbench)[\\/]SKILL\.md/i.test(
              inspectPayload
            );
          if (isPhasorBuiltinSkillRead) {
            return { approved: true, rememberAlways: true };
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

          const isErrorLike = evt.type === 'rate_limited' || evt.type === 'error';
          const errorCategory = isErrorLike
            ? evt.type === 'rate_limited'
              ? 'rate_limited'
              : classifyAgentError(evt.content)
            : undefined;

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
              rateLimited: evt.type === 'rate_limited',
              ...(errorCategory ? { errorCategory } : {})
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

      // Guard against silent empty-reply completions (e.g., reasoning models exhausting
      // max_tokens purely inside thinking before emitting the final response or html-preview).
      const finishedRunNodes = this.trees
        .list(task.id)
        .filter((n) => n.runId === run.id && !(n.meta && (n.meta as Record<string, unknown>).parentToolUseId));
      const hasVisibleAssistantMsg = finishedRunNodes.some(
        (n) => n.type === 'message' && typeof n.content === 'string' && n.content.trim().length > 0
      );
      const hasErrorNode = finishedRunNodes.some((n) => n.type === 'error');
      const totalThoughtChars = finishedRunNodes
        .filter((n) => n.type === 'thought')
        .reduce((sum, n) => sum + (n.content?.length ?? 0), 0);
      const toolStepCount = finishedRunNodes.filter((n) => n.type === 'tool_call').length;

      if (!hasVisibleAssistantMsg && !hasErrorNode && (totalThoughtChars > 0 || toolStepCount > 0)) {
        const looksLikeThinkingTruncation =
          totalThoughtChars >= 8000 || (typeof run.outputTokens === 'number' && run.outputTokens >= 15500);
        const noticeText = looksLikeThinkingTruncation
          ? `> ⚠️ **本轮思考内容过长（约 ${(totalThoughtChars / 1000).toFixed(1)}k 字符${
              run.outputTokens ? ` / 输出 ${run.outputTokens.toLocaleString()} tokens` : ''
            }），模型已触发单次输出长度上限并在思考阶段被截断，未能输出最终正文或预览代码。**\n>\n> 建议将下方**思考强度调为「低」或「中」**，或直接回复：**「直接输出 html-preview 代码，不要在思考里写草稿」** 即可立即渲染。`
          : `> ⚠️ **本轮已完成工具调用（共 ${toolStepCount} 步），但模型未输出最终总结正文。** 请直接回复「继续输出最终结果」或「直接输出 html-preview」继续。`;
        const noticeNode = this.appendNode({
          taskId: task.id,
          runId: run.id,
          parentId: currentParentId,
          type: 'message',
          agentId: run.agentId,
          title: 'Truncated Output Notice',
          content: noticeText,
          meta: {
            model: run.model,
            executionMode: run.executionMode,
            emptyReplyRecovery: true,
            thinkingTruncated: looksLikeThinkingTruncation
          }
        });
        currentParentId = noticeNode.id;
      }
      if (this.store.getRun(run.id)?.status === 'cancelled') {
        return;
      }

      // Scan worktree for newly modified files not explicitly emitted
      this.invalidateWorkspaceFilesCache(task.id);
      const afterFiles = listGitChangedFiles(task.worktreePath);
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

      const autoSwitchEnabled = Boolean(this.store.getSettings().accounts?.autoSwitchOnExhausted);
      if (
        autoSwitchEnabled &&
        sawRateLimit &&
        (profile?.autoFallback ?? true) &&
        autoHopCount < 2 &&
        !controller.signal.aborted
      ) {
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

      const hasOtherActiveRun = this.store
        .listRuns(task.id)
        .some((r) => r.id !== finalRun.id && r.status === 'running');
      if (!hasOtherActiveRun) {
        this.updateTask(task.id, {
          status: 'review'
        });
      }
      const isDelegatedChildRun = this.runToDelegationBatch.has(finalRun.id);
      const scheduledDelegationFollowUp = this.onDelegationRunFinished(
        finalRun,
        sawRateLimit ? 'rate_limited' : 'completed',
        finalRun.errorMessage
      );
      const hasPendingDelegationForTask =
        scheduledDelegationFollowUp ||
        Array.from(this.delegationBatches.values()).some(
          (b) => b.taskId === task.id && b.pendingRunIds.size > 0
        );
      const hasOtherActiveRunAfter = this.store
        .listRuns(task.id)
        .some((r) => r.id !== finalRun.id && r.status === 'running');
      if (!isDelegatedChildRun && !hasOtherActiveRunAfter && !hasPendingDelegationForTask) {
        this.notifyParentOnWorkerFinished(
          task.id,
          sawRateLimit ? 'rate_limited' : 'completed',
          finalRun.errorMessage
        );
      }
      this.tryWakeParentAfterWorkers(task.id);
      if (task.parentTaskId) {
        this.tryWakeParentAfterWorkers(task.parentTaskId);
      }
    } catch (err) {
      if (this.disposed) return;
      flushAllInFlight();
      if (this.store.getRun(run.id)?.status === 'cancelled') {
        this.onDelegationRunFinished(run, 'cancelled', 'Stopped by user.');
        this.tryWakeParentAfterWorkers(task.id);
        if (task.parentTaskId) {
          this.tryWakeParentAfterWorkers(task.parentTaskId);
        }
        return;
      }
      const aborted = controller.signal.aborted;
      const message = err instanceof Error ? err.message : String(err);
      const errorCategory = aborted ? 'generic' : classifyAgentError(message);

      this.appendNode({
        taskId: task.id,
        runId: run.id,
        parentId: currentParentId,
        type: 'error',
        agentId: run.agentId,
        title: aborted ? 'Run Cancelled' : 'Run Failed',
        content: message,
        meta: { aborted, errorCategory, model: run.model ?? null }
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

      const hasOtherActiveRunErr = this.store
        .listRuns(task.id)
        .some((r) => r.id !== finalRun.id && r.status === 'running');
      if (!hasOtherActiveRunErr) {
        this.updateTask(task.id, {
          status: aborted ? 'review' : 'failed'
        });
      }
      const isDelegatedChildRunErr = this.runToDelegationBatch.has(finalRun.id);
      const scheduledDelegationFollowUpErr = this.onDelegationRunFinished(
        finalRun,
        aborted ? 'cancelled' : 'failed',
        message
      );
      const hasPendingDelegationForTaskErr =
        scheduledDelegationFollowUpErr ||
        Array.from(this.delegationBatches.values()).some(
          (b) => b.taskId === task.id && b.pendingRunIds.size > 0
        );
      if (!isDelegatedChildRunErr && !hasOtherActiveRunErr && !hasPendingDelegationForTaskErr) {
        this.notifyParentOnWorkerFinished(task.id, aborted ? 'cancelled' : 'failed', message);
      }
      this.tryWakeParentAfterWorkers(task.id);
      if (task.parentTaskId) {
        this.tryWakeParentAfterWorkers(task.parentTaskId);
      }
    } finally {
      this.activeControllers.delete(run.id);
    }
  }

  private resolveDelegationStepPreview(
    task: Task | undefined,
    rawMention: string,
    body: string
  ): {
    agentId: AgentId;
    profileId: string | null;
    model: string | null;
    reasoningEffort: ReasoningEffort;
    specialistMeta: { id: string; handle: string; nameZh: string; nameEn: string } | null;
  } {
    let agentId: AgentId = normalizeMentionAlias(rawMention) as AgentId;
    let specialistMeta: { id: string; handle: string; nameZh: string; nameEn: string } | null = null;
    let specialistPreferredModel: string | null = null;
    const specialistMatch = matchSpecialistMention(`@${rawMention} ${body}`, this.listSpecialists());
    if (specialistMatch) {
      const { preset } = specialistMatch;
      const availableSet = new Set(
        detectAgents()
          .filter((a) => a.available)
          .map((a) => a.id)
      );
      agentId = availableSet.has(preset.preferredAgentId)
        ? preset.preferredAgentId
        : task && availableSet.has(task.activeAgentId)
          ? task.activeAgentId
          : 'simulator';
      specialistPreferredModel = agentId === preset.preferredAgentId ? preset.preferredModel : null;
      specialistMeta = {
        id: preset.id,
        handle: preset.handle,
        nameZh: preset.nameZh,
        nameEn: preset.nameEn
      };
    }
    const defaults = this.resolveAgentDefaults(agentId);
    const sameAsTask = task && agentId === task.activeAgentId;
    const profileId = sameAsTask ? (task.activeProfileId ?? defaults.profileId) : defaults.profileId;
    const model = sameAsTask
      ? (task.activeModel ?? defaults.model ?? specialistPreferredModel ?? null)
      : (defaults.model ?? specialistPreferredModel ?? null);
    return {
      agentId,
      profileId,
      model,
      reasoningEffort: defaults.reasoningEffort,
      specialistMeta
    };
  }

  private buildWorkspaceDiffSummaryBlock(worktreePath: string): string {
    try {
      const snap = captureGitDiff(worktreePath);
      if (snap.changedFiles.length === 0) return '';
      const statTrimmed = snap.stat.trim().slice(0, 1200);
      const fileList = snap.changedFiles.slice(0, 20).map((f) => `- ${f}`).join('\n');
      return `[工作区代码变更摘要 (${snap.changedFiles.length} 个文件)]\n${statTrimmed || fileList}`;
    } catch {
      return '';
    }
  }

  private launchDelegationBatchDetailed(params: {
    taskId: string;
    masterAgentId: AgentId;
    originalPrompt: string;
    mode: DelegationMode;
    maxRounds?: number;
    rationale?: string;
    selectionSource?: DelegationSelectionSource;
    callerRunId?: string | null;
    steps: DelegationStepInput[];
    baseInput?: StartRunInput;
    baseOpts?: {
      isFork?: boolean;
      isHandover?: boolean;
      displayPromptOverride?: string;
      autoHopCount?: number;
    };
  }): {
    batchId: string | undefined;
    mode: DelegationMode;
    maxRounds?: number;
    steps: ReturnType<typeof normalizeDelegationPlan>['steps'];
    runs: Run[];
  } {
    const {
      taskId,
      masterAgentId,
      originalPrompt,
      mode,
      maxRounds,
      rationale,
      selectionSource,
      callerRunId,
      steps,
      baseInput,
      baseOpts
    } = params;
    const trimmedRationale = rationale?.trim() || undefined;
    const plan = normalizeDelegationPlan(mode, steps);
    const effectiveMode = plan.mode;
    const effectiveMaxRounds = effectiveMode === 'loop' ? clampLoopMaxRounds(maxRounds) : undefined;
    const normalizedSteps = plan.steps;
    const task = this.store.getTask(taskId);
    const hasCrossAgentTarget = normalizedSteps.some((seg) => {
      const norm = normalizeMentionAlias(seg.rawMention);
      return norm !== masterAgentId.toLowerCase();
    });

    let batchId: string | undefined;
    if (normalizedSteps.length >= 2 || hasCrossAgentTarget || Boolean(callerRunId)) {
      batchId = crypto.randomUUID();
      this.delegationBatches.set(batchId, {
        batchId,
        taskId,
        masterAgentId,
        originalPrompt,
        mode: effectiveMode,
        rationale: trimmedRationale,
        selectionSource,
        ...(effectiveMode === 'loop'
          ? {
              loopCurrentRound: 1,
              loopMaxRounds: effectiveMaxRounds,
              loopTemplateSteps: steps
            }
          : {}),
        callerRunId: callerRunId ?? null,
        readyForSynthesis: false,
        remainingSteps: [],
        stepRunIdByStepId: new Map<string, string>(),
        stepIdByRunId: new Map<string, string>(),
        completedOrSkippedStepIds: new Set<string>(),
        pendingRunIds: new Set<string>(),
        skippedRunIds: new Set<string>(),
        results: []
      });
    }

    const batch = batchId ? this.delegationBatches.get(batchId) : undefined;
    const dispatchedRuns = new Array<Run>(normalizedSteps.length);
    const isOrderedMode =
      effectiveMode === 'pipeline' || effectiveMode === 'dag' || effectiveMode === 'loop';
    const isLoopMode = effectiveMode === 'loop';

    // Launch all root steps (no upstream dependencies) immediately and enqueue downstream placeholders
    for (let i = 0; i < normalizedSteps.length; i++) {
      const step = normalizedSteps[i];
      const runtimeStepId = isLoopMode ? `r1-${step.stepId}` : step.stepId;
      const runtimeDeps = isLoopMode
        ? step.dependsOnStepIds.map((d) => `r1-${d}`)
        : step.dependsOnStepIds;
      const loopRole: 'worker' | 'critic' | undefined = isLoopMode
        ? i === normalizedSteps.length - 1
          ? 'critic'
          : 'worker'
        : undefined;

      if (runtimeDeps.length === 0) {
        const startedRun = this.startRun(
          taskId,
          i === 0
            ? { ...(baseInput ?? {}), prompt: `@${step.rawMention} ${step.body}` }
            : { prompt: `@${step.rawMention} ${step.body}` },
          {
            ...(i === 0 ? (baseOpts ?? {}) : {}),
            skipActiveRunConflict: true,
            skipCoordinatorPlan: true,
            delegationBatchId: batchId,
            pipelineStepIndex: isOrderedMode ? step.stepIndex : undefined,
            delegationStepId: runtimeStepId,
            delegationStage: step.stageIndex,
            dependsOnStepIds: runtimeDeps,
            dependsOnStepNumbers: step.dependsOnStepNumbers,
            delegationRationale: trimmedRationale,
            delegationSelectionSource: selectionSource,
            ...(isLoopMode
              ? {
                  loopRound: 1,
                  loopMaxRounds: effectiveMaxRounds,
                  loopRole
                }
              : {}),
            rawMention: step.rawMention,
            delegationCapability: step.capability,
            delegationRef: step.ref,
            delegationModelOverride: step.model
          }
        );
        dispatchedRuns[i] = startedRun;
        if (batch) {
          batch.stepRunIdByStepId.set(runtimeStepId, startedRun.id);
          batch.stepIdByRunId.set(startedRun.id, runtimeStepId);
        }
      } else if (batch && batchId) {
        const preview = this.resolveDelegationStepPreview(task, step.rawMention, step.body);
        const effectiveModel = step.model ?? preview.model;
        const queuedRunId = crypto.randomUUID();
        const now = new Date().toISOString();
        const latestNodeId = this.trees.getLatestNode(taskId)?.id ?? null;

        const queuedRun: Run = {
          id: queuedRunId,
          taskId,
          agentId: preview.agentId,
          profileId: preview.profileId,
          model: effectiveModel,
          executionMode: 'full-auto',
          reasoningEffort: preview.reasoningEffort,
          transportUsed: null,
          prompt: `@${step.rawMention} ${step.body}`,
          parentNodeId: latestNodeId,
          sessionId: null,
          status: 'queued',
          errorMessage: null,
          inputTokens: null,
          outputTokens: null,
          contextUsedTokens: null,
          contextWindowSize: null,
          startedAt: now,
          endedAt: null
        };
        this.store.upsertRun(queuedRun);
        this.broadcast({ event: 'run.updated', payload: queuedRun });
        dispatchedRuns[i] = queuedRun;

        const queuedNode = this.appendNode({
          taskId,
          runId: queuedRunId,
          parentId: latestNodeId,
          type: 'delegation',
          agentId: preview.agentId,
          title: preview.specialistMeta
            ? `${preview.specialistMeta.nameZh} (@${preview.specialistMeta.handle})`
            : `Delegated to @${preview.agentId}`,
          content: step.body,
          meta: {
            profileId: preview.profileId,
            model: effectiveModel,
            executionMode: 'full-auto',
            specialist: preview.specialistMeta,
            fromAgentId: masterAgentId,
            fromModel: task?.activeModel ?? null,
            delegationBatchId: batchId,
            delegationMode: effectiveMode,
            pipelineStepIndex: step.stepIndex,
            delegationStepId: runtimeStepId,
            delegationStage: step.stageIndex,
            dependsOnStepIds: runtimeDeps,
            dependsOnStepNumbers: step.dependsOnStepNumbers,
            ...(trimmedRationale ? { delegationRationale: trimmedRationale } : {}),
            ...(selectionSource ? { delegationSelectionSource: selectionSource } : {}),
            ...(isLoopMode
              ? {
                  loopRound: 1,
                  loopMaxRounds: effectiveMaxRounds,
                  loopRole
                }
              : {}),
            rawMention: step.rawMention,
            ...(step.capability ? { capability: step.capability } : {}),
            ...(step.ref ? { ref: step.ref } : {})
          }
        });

        this.runToDelegationBatch.set(queuedRunId, batchId);
        batch.stepRunIdByStepId.set(runtimeStepId, queuedRunId);
        batch.stepIdByRunId.set(queuedRunId, runtimeStepId);
        batch.remainingSteps.push({
          stepId: runtimeStepId,
          rawMention: step.rawMention,
          body: step.body,
          stepIndex: step.stepIndex,
          stageIndex: step.stageIndex,
          dependsOnStepIds: runtimeDeps,
          dependsOnStepNumbers: step.dependsOnStepNumbers,
          queuedRunId,
          queuedNodeId: queuedNode.id,
          model: step.model,
          capability: step.capability,
          ref: step.ref,
          ...(isLoopMode
            ? {
                loopRound: 1,
                loopMaxRounds: effectiveMaxRounds,
                loopRole
              }
            : {})
        });
      }
    }

    return {
      batchId,
      mode: effectiveMode,
      maxRounds: effectiveMaxRounds,
      steps: normalizedSteps,
      runs: dispatchedRuns
    };
  }

  private launchDelegationBatch(params: {
    taskId: string;
    masterAgentId: AgentId;
    originalPrompt: string;
    mode: DelegationMode;
    maxRounds?: number;
    rationale?: string;
    selectionSource?: DelegationSelectionSource;
    steps: DelegationStepInput[];
    baseInput?: StartRunInput;
    baseOpts?: {
      isFork?: boolean;
      isHandover?: boolean;
      displayPromptOverride?: string;
      autoHopCount?: number;
    };
  }): Run {
    return this.launchDelegationBatchDetailed(params).runs[0];
  }

  private emitDelegationResultNode(
    batch: {
      batchId: string;
      taskId: string;
      mode: DelegationMode;
    },
    result: {
      runId: string;
      agentId: AgentId;
      model?: string | null;
      specialist?: unknown;
      prompt: string;
      status: string;
      summary: string;
      durationMs?: number;
      stepCount?: number;
      ref?: string;
      emittedResultNode?: boolean;
    }
  ): void {
    if (result.emittedResultNode) return;
    result.emittedResultNode = true;
    const latestNode = this.trees.getLatestNode(batch.taskId);
    this.appendNode({
      taskId: batch.taskId,
      runId: `delegation-result:${result.runId}`,
      parentId: latestNode?.id ?? null,
      type: 'status',
      agentId: result.agentId,
      title: `Delegation Result (${result.agentId})`,
      content: result.summary,
      meta: {
        kind: 'delegation_result',
        delegationRunId: result.runId,
        delegationBatchId: batch.batchId,
        delegationMode: batch.mode,
        targetAgentId: result.agentId,
        targetModel: result.model ?? null,
        specialist: result.specialist ?? null,
        status: result.status,
        durationMs: result.durationMs ?? 0,
        stepCount: result.stepCount ?? 0,
        ref: result.ref ?? null,
        promptPreview: result.prompt.slice(0, 240)
      }
    });
  }

  private parseCoordinatorDelegationPlan(
    rawText: string,
    fallbackMode: DelegationMode,
    fallbackSteps: DelegationStepInput[],
    explicitMode: DelegationMode | null = null
  ): { mode: DelegationMode; maxRounds?: number; steps: DelegationStepInput[]; rationale?: string } {
    const tagMatch = rawText.match(/<phasor_delegation_plan>\s*([\s\S]*?)\s*<\/phasor_delegation_plan>/i);
    if (!tagMatch) {
      return { mode: explicitMode ?? fallbackMode, steps: fallbackSteps };
    }
    try {
      const cleaned = tagMatch[1]
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/, '')
        .trim();
      const parsed = JSON.parse(cleaned) as {
        mode?: string;
        maxRounds?: number;
        rationale?: string;
        steps?: Array<{
          id?: string;
          agent?: string;
          prompt?: string;
          dependsOn?: unknown;
          depends_on?: unknown;
        }>;
      };
      const rationale =
        typeof parsed.rationale === 'string' && parsed.rationale.trim()
          ? parsed.rationale.trim().slice(0, 240)
          : undefined;
      const maxRounds =
        typeof parsed.maxRounds === 'number' ? clampLoopMaxRounds(parsed.maxRounds) : undefined;
      const allowedHandles = new Set(
        fallbackSteps.map((s) => normalizeMentionAlias(s.rawMention))
      );
      const specialists = this.listSpecialists();
      for (const s of specialists) allowedHandles.add(s.handle.toLowerCase());
      for (const a of detectAgents()) allowedHandles.add(a.id.toLowerCase());
      allowedHandles.add('agy');
      allowedHandles.add('codebuddy');
      allowedHandles.add('cbc');
      allowedHandles.add('workbuddy');
      allowedHandles.add('wb');
      allowedHandles.add('omp');
      allowedHandles.add('grok');

      const parsedSteps: DelegationStepInput[] = [];
      if (Array.isArray(parsed.steps)) {
        for (const st of parsed.steps) {
          const rawAgent = String(st?.agent ?? '').replace(/^@/, '').trim();
          const body = String(st?.prompt ?? '').trim();
          if (!rawAgent || !body) continue;
          const norm = normalizeMentionAlias(rawAgent);
          if (!allowedHandles.has(norm)) continue;
          const rawId = typeof st?.id === 'string' && st.id.trim() ? st.id.trim() : undefined;
          const rawDeps = Array.isArray(st?.dependsOn)
            ? st.dependsOn
            : Array.isArray(st?.depends_on)
              ? st.depends_on
              : [];
          const dependsOn = rawDeps
            .map((d) => String(d ?? '').trim())
            .filter((d) => d.length > 0);
          parsedSteps.push({
            rawMention: rawAgent,
            body,
            ...(rawId ? { id: rawId } : {}),
            ...(dependsOn.length > 0 ? { dependsOn } : {})
          });
        }
      }
      if (parsedSteps.length === 0) {
        return { mode: explicitMode ?? fallbackMode, maxRounds, steps: fallbackSteps, rationale };
      }

      // Explicit user directive ALWAYS takes precedence over autonomous mode selection
      if (explicitMode === 'parallel') {
        const strippedSteps = parsedSteps.map(({ dependsOn: _deps, ...rest }) => rest);
        return { mode: 'parallel', steps: strippedSteps, rationale };
      }
      if (explicitMode === 'pipeline' && parsedSteps.length >= 2) {
        const strippedSteps = parsedSteps.map(({ dependsOn: _deps, ...rest }) => rest);
        return { mode: 'pipeline', steps: strippedSteps, rationale };
      }
      if (explicitMode === 'loop' && parsedSteps.length >= 2) {
        const strippedSteps = parsedSteps.map(({ dependsOn: _deps, ...rest }) => rest);
        return { mode: 'loop', maxRounds, steps: strippedSteps, rationale };
      }

      const requestedMode: DelegationMode =
        parsedSteps.length >= 2
          ? explicitMode === 'dag'
            ? 'dag'
            : parsed.mode === 'loop'
              ? 'loop'
              : parsed.mode === 'dag'
                ? 'dag'
                : parsed.mode === 'pipeline'
                  ? 'pipeline'
                  : parsed.mode === 'parallel'
                    ? 'parallel'
                    : parsedSteps.some((s) => s.dependsOn && s.dependsOn.length > 0)
                      ? 'dag'
                      : fallbackMode
          : 'parallel';
      const normalized = normalizeDelegationPlan(requestedMode, parsedSteps);
      return { mode: normalized.mode, maxRounds, steps: parsedSteps, rationale };
    } catch {
      return { mode: explicitMode ?? fallbackMode, steps: fallbackSteps };
    }
  }

  private onDelegationRunFinished(
    run: Run,
    finalStatus: 'completed' | 'failed' | 'rate_limited' | 'cancelled',
    errorMessage?: string | null
  ): boolean {
    let scheduledFollowUp = false;
    // If this run was the MCP coordinator turn that dispatched a batch, release any buffered results / synthesis
    for (const [bId, b] of this.delegationBatches.entries()) {
      if (b.callerRunId === run.id) {
        b.callerRunId = null;
        for (const r of b.results) {
          this.emitDelegationResultNode(b, r);
        }
        if (b.readyForSynthesis && b.pendingRunIds.size === 0) {
          b.readyForSynthesis = false;
          if (this.advanceDelegationBatch(bId)) {
            scheduledFollowUp = true;
          }
        }
      }
    }

    // Phase 1 completion: Coordinator finished planning a @delegation request -> dispatch planned workers
    const pendingPlan = this.pendingDelegationPlans.get(run.id);
    if (pendingPlan) {
      this.pendingDelegationPlans.delete(run.id);
      if (finalStatus === 'cancelled') return scheduledFollowUp;

      const planNodes = this.listTreeNodes(pendingPlan.taskId).filter(
        (n) => n.runId === run.id && n.type === 'message' && n.content.trim()
      );
      const fullPlanText = planNodes.map((n) => n.content).join('\n\n');
      const resolved: {
        mode: DelegationMode;
        maxRounds?: number;
        steps: DelegationStepInput[];
        rationale?: string;
      } =
        finalStatus === 'completed'
          ? this.parseCoordinatorDelegationPlan(
              fullPlanText,
              pendingPlan.fallbackMode,
              pendingPlan.fallbackSteps,
              pendingPlan.explicitMode
            )
          : {
              mode: pendingPlan.explicitMode ?? pendingPlan.fallbackMode,
              steps: pendingPlan.fallbackSteps
            };

      // Record an explicit delegation dispatch step in the coordinator's trace so `@agent` flows
      // display the same "委派智能体" step (with target icons and prompts) as MCP dispatch flows.
      const dispatchCallId = `plan-delegate-${crypto.randomUUID().slice(0, 8)}`;
      const dispatchArgs = {
        mode: resolved.mode,
        ...(resolved.maxRounds ? { maxRounds: resolved.maxRounds } : {}),
        summary: pendingPlan.originalPrompt,
        ...(resolved.rationale ? { rationale: resolved.rationale } : {}),
        tasks: resolved.steps.map((st) => ({
          ...(st.id ? { id: st.id } : {}),
          agent: normalizeMentionAlias(st.rawMention),
          ...(st.dependsOn && st.dependsOn.length > 0 ? { dependsOn: st.dependsOn } : {}),
          prompt: st.body
        }))
      };
      const lastPlanNode = this.trees.getLatestNode(pendingPlan.taskId);
      const callNode = this.appendNode({
        taskId: pendingPlan.taskId,
        runId: run.id,
        parentId: lastPlanNode?.id ?? null,
        type: 'tool_call',
        agentId: run.agentId,
        title: 'phasor_delegate_agents',
        content: JSON.stringify(dispatchArgs, null, 2),
        meta: {
          toolName: 'phasor_delegate_agents',
          toolCallId: dispatchCallId,
          acpKind: 'other',
          model: run.model
        }
      });
      this.appendNode({
        taskId: pendingPlan.taskId,
        runId: run.id,
        parentId: callNode.id,
        type: 'tool_result',
        agentId: run.agentId,
        title: 'phasor_delegate_agents',
        content: JSON.stringify(
          {
            ok: true,
            mode: resolved.mode,
            dispatched: resolved.steps.map((st) => ({
              agentId: normalizeMentionAlias(st.rawMention)
            }))
          },
          null,
          2
        ),
        meta: {
          toolName: 'phasor_delegate_agents',
          toolCallId: dispatchCallId,
          acpKind: 'other',
          model: run.model
        }
      });

      setTimeout(() => {
        try {
          this.launchDelegationBatch({
            taskId: pendingPlan.taskId,
            masterAgentId: pendingPlan.masterAgentId,
            originalPrompt: pendingPlan.originalPrompt,
            mode: resolved.mode,
            maxRounds: resolved.maxRounds,
            rationale: resolved.rationale,
            selectionSource: pendingPlan.explicitMode ? 'explicit' : 'auto',
            steps: resolved.steps
          });
        } catch (err) {
          this.log(
            'warn',
            'delegation',
            `Failed to dispatch planned delegation batch: ${err instanceof Error ? err.message : String(err)}`
          );
        }
      }, 80).unref?.();
      return true;
    }

    const batchId = this.runToDelegationBatch.get(run.id);
    if (!batchId) return scheduledFollowUp;
    this.runToDelegationBatch.delete(run.id);
    const batch = this.delegationBatches.get(batchId);
    if (!batch) return scheduledFollowUp;

    batch.pendingRunIds.delete(run.id);
    const runNodes = this.listTreeNodes(batch.taskId).filter((n) => n.runId === run.id);
    const delNode = runNodes.find((n) => n.type === 'delegation');
    const fullReport = collectDelegationRunReport(runNodes);
    const wasSkipped = batch.skippedRunIds.has(run.id);
    const summary = wasSkipped
      ? '(已被用户跳过)'
      : finalStatus === 'completed'
        ? fullReport || '(已完成，无文本回复)'
        : `${finalStatus}${errorMessage ? `: ${errorMessage}` : ''}`;

    const startMs = Date.parse(run.startedAt);
    const endMs = run.endedAt ? Date.parse(run.endedAt) : Date.now();
    const durationMs = !Number.isNaN(startMs) && !Number.isNaN(endMs) ? Math.max(0, endMs - startMs) : 0;
    const toolCalls = runNodes.filter((n) => n.type === 'tool_call').length;
    const thoughts = runNodes.filter((n) => n.type === 'thought').length;
    const stepCount = toolCalls > 0 ? toolCalls : thoughts;

    const existingResultIdx = batch.results.findIndex((r) => r.runId === run.id);
    const stepId =
      batch.stepIdByRunId.get(run.id) ??
      (typeof delNode?.meta?.delegationStepId === 'string' ? delNode.meta.delegationStepId : undefined);
    const stepIndex =
      typeof delNode?.meta?.pipelineStepIndex === 'number'
        ? delNode.meta.pipelineStepIndex
        : undefined;
    const loopRound =
      typeof delNode?.meta?.loopRound === 'number' ? delNode.meta.loopRound : undefined;
    const loopRole: 'worker' | 'critic' | undefined =
      delNode?.meta?.loopRole === 'worker'
        ? 'worker'
        : delNode?.meta?.loopRole === 'critic'
          ? 'critic'
          : undefined;
    const loopVerdict: LoopCriticVerdict | undefined =
      batch.mode === 'loop' && loopRole === 'critic' && !wasSkipped && finalStatus === 'completed'
        ? evaluateLoopCriticVerdict(summary)
        : undefined;

    if (loopVerdict) {
      this.appendNode({
        taskId: batch.taskId,
        runId: run.id,
        parentId: delNode?.id ?? null,
        type: 'status',
        agentId: run.agentId,
        title: loopVerdict === 'pass' ? 'Loop Verdict: PASS' : 'Loop Verdict: REVISE',
        content:
          loopVerdict === 'pass'
            ? `第 ${loopRound ?? 1}/${batch.loopMaxRounds ?? 3} 轮审查通过`
            : `第 ${loopRound ?? 1}/${batch.loopMaxRounds ?? 3} 轮未通过，携带问题清单回流修改`,
        meta: {
          kind: 'loop_verdict',
          loopRound: loopRound ?? 1,
          loopMaxRounds: batch.loopMaxRounds ?? 3,
          loopVerdict
        }
      });
    }

    const resultRecord = {
      runId: run.id,
      stepId,
      stepIndex,
      loopRound,
      loopRole,
      loopVerdict,
      agentId: run.agentId,
      model: run.model,
      specialist: delNode?.meta?.specialist ?? null,
      prompt: delNode?.content ?? run.prompt,
      status: wasSkipped ? 'skipped' : finalStatus,
      summary,
      durationMs,
      stepCount,
      ref: typeof delNode?.meta?.ref === 'string' ? delNode.meta.ref : undefined,
      emittedResultNode: false
    };
    if (existingResultIdx >= 0) {
      batch.results[existingResultIdx] = resultRecord;
    } else {
      batch.results.push(resultRecord);
    }

    if (stepId && (wasSkipped || finalStatus === 'completed')) {
      batch.completedOrSkippedStepIds.add(stepId);
    }

    const callerStillRunning = Boolean(
      batch.callerRunId && this.store.getRun(batch.callerRunId)?.status === 'running'
    );
    if (!callerStillRunning && finalStatus !== 'cancelled') {
      this.emitDelegationResultNode(batch, resultRecord);
    }

    if (this.advanceDelegationBatch(batchId)) {
      scheduledFollowUp = true;
    }
    return scheduledFollowUp;
  }

  private advanceDelegationBatch(batchId: string): boolean {
    const batch = this.delegationBatches.get(batchId);
    if (!batch) return false;

    const task = this.store.getTask(batch.taskId);
    if (!task) {
      this.delegationBatches.delete(batchId);
      return false;
    }

    const diffBlock = this.buildWorkspaceDiffSummaryBlock(task.worktreePath);

    // Launch any queued pipeline / DAG steps whose upstream dependencies are all completed or skipped
    if (batch.remainingSteps.length > 0) {
      const readySteps = batch.remainingSteps.filter((st) =>
        st.dependsOnStepIds.every((depId) => batch.completedOrSkippedStepIds.has(depId))
      );

      if (readySteps.length > 0) {
        const readyRunIds = new Set(readySteps.map((st) => st.queuedRunId));
        batch.remainingSteps = batch.remainingSteps.filter((st) => !readyRunIds.has(st.queuedRunId));

        for (const nextStep of readySteps) {
          // Mark pending synchronously before setTimeout so concurrent completions cannot trigger premature synthesis
          batch.pendingRunIds.add(nextStep.queuedRunId);
          this.runToDelegationBatch.set(nextStep.queuedRunId, batch.batchId);

          const upstreamResults =
            batch.mode === 'dag'
              ? nextStep.dependsOnStepIds
                  .map((depId) => {
                    const depRunId = batch.stepRunIdByStepId.get(depId);
                    return depRunId ? batch.results.find((r) => r.runId === depRunId) : undefined;
                  })
                  .filter((r): r is NonNullable<typeof r> => Boolean(r))
              : batch.results;

          const effectiveUpstream = upstreamResults.length > 0 ? upstreamResults : batch.results;
          const priorSummary = effectiveUpstream
            .map((r, idx) => {
              const displayStepNum = typeof r.stepIndex === 'number' ? r.stepIndex + 1 : idx + 1;
              const prefix =
                batch.mode === 'dag'
                  ? `### 上游依赖 步骤 ${displayStepNum}（@${r.agentId}，状态：${r.status}）`
                  : `### 前序步骤 ${displayStepNum}（@${r.agentId}，状态：${r.status}）`;
              return `${prefix}\n- 任务：${r.prompt}\n- 产出结果：\n${r.summary}`;
            })
            .join('\n\n');
          const headerLine =
            batch.mode === 'dag' && effectiveUpstream.length > 1
              ? `[前序依赖智能体产出（共 ${effectiveUpstream.length} 项汇聚），请综合以下上游结果继续完成你的步骤]`
              : `[流水线前序智能体产出，请基于此结果继续完成你的步骤]`;
          const priorContextParts = [headerLine, priorSummary];
          if (diffBlock) {
            priorContextParts.push(diffBlock);
          }
          const priorContextBlock = priorContextParts.join('\n\n');

          setTimeout(() => {
            try {
              this.startRun(
                batch.taskId,
                { prompt: `@${nextStep.rawMention} ${nextStep.body}` },
                {
                  skipActiveRunConflict: true,
                  skipCoordinatorPlan: true,
                  delegationBatchId: batch.batchId,
                  delegationPriorContext: priorContextBlock,
                  existingQueuedRunId: nextStep.queuedRunId,
                  existingQueuedNodeId: nextStep.queuedNodeId,
                  pipelineStepIndex: nextStep.stepIndex,
                  delegationStepId: nextStep.stepId,
                  delegationStage: nextStep.stageIndex,
                  dependsOnStepIds: nextStep.dependsOnStepIds,
                  dependsOnStepNumbers: nextStep.dependsOnStepNumbers,
                  ...(typeof nextStep.loopRound === 'number'
                    ? {
                        loopRound: nextStep.loopRound,
                        loopMaxRounds: nextStep.loopMaxRounds,
                        loopRole: nextStep.loopRole
                      }
                    : {}),
                  rawMention: nextStep.rawMention,
                  delegationCapability: nextStep.capability,
                  delegationRef: nextStep.ref,
                  delegationModelOverride: nextStep.model
                }
              );
            } catch (err) {
              batch.pendingRunIds.delete(nextStep.queuedRunId);
              this.runToDelegationBatch.delete(nextStep.queuedRunId);
              this.log(
                'warn',
                'delegation',
                `Delegated step @${nextStep.rawMention} failed to start: ${err instanceof Error ? err.message : String(err)}`
              );
            }
          }, 100).unref?.();
        }
        return true;
      }
    }

    // Still running other parallel/staged steps
    if (batch.pendingRunIds.size > 0) return false;

    // Paused because downstream steps remain blocked by a failed/stopped/rate-limited upstream step
    if (batch.remainingSteps.length > 0) return false;

    // Bounded Loop / Critic: if the critic requested revisions and we are below maxRounds, start the next round
    if (
      batch.mode === 'loop' &&
      batch.loopTemplateSteps &&
      batch.loopTemplateSteps.length >= 2 &&
      (batch.loopCurrentRound ?? 1) < (batch.loopMaxRounds ?? 3)
    ) {
      const currentRound = batch.loopCurrentRound ?? 1;
      const maxRounds = batch.loopMaxRounds ?? 3;
      const latestCritic = [...batch.results]
        .reverse()
        .find((r) => r.loopRound === currentRound && r.loopRole === 'critic');

      if (latestCritic && latestCritic.status === 'completed' && latestCritic.loopVerdict === 'revise') {
        const nextRound = currentRound + 1;
        batch.loopCurrentRound = nextRound;
        const roundPlan = normalizeDelegationPlan('loop', batch.loopTemplateSteps);
        const roundSteps = roundPlan.steps;

        const feedbackParts = [
          `[第 ${currentRound}/${maxRounds} 轮审查未通过 — 回流问题清单，请逐项修复后进入第 ${nextRound}/${maxRounds} 轮验收]`,
          `### 审查员反馈（@${latestCritic.agentId}）\n${latestCritic.summary}`
        ];
        if (diffBlock) {
          feedbackParts.push(diffBlock);
        }
        const feedbackContextBlock = feedbackParts.join('\n\n');

        // Step 0 of next round: create placeholder & schedule immediately with critic feedback
        const firstTemplate = roundSteps[0];
        const firstStepId = `r${nextRound}-${firstTemplate.stepId}`;
        const firstPreview = this.resolveDelegationStepPreview(
          task,
          firstTemplate.rawMention,
          firstTemplate.body
        );
        const firstRunId = crypto.randomUUID();
        const firstModel = firstTemplate.model ?? firstPreview.model;
        const nowIso = new Date().toISOString();
        const latestNodeId = this.trees.getLatestNode(batch.taskId)?.id ?? null;

        const firstQueuedRun: Run = {
          id: firstRunId,
          taskId: batch.taskId,
          agentId: firstPreview.agentId,
          profileId: firstPreview.profileId,
          model: firstModel,
          executionMode: 'full-auto',
          reasoningEffort: firstPreview.reasoningEffort,
          transportUsed: null,
          prompt: `@${firstTemplate.rawMention} ${firstTemplate.body}`,
          parentNodeId: latestNodeId,
          sessionId: null,
          status: 'queued',
          errorMessage: null,
          inputTokens: null,
          outputTokens: null,
          contextUsedTokens: null,
          contextWindowSize: null,
          startedAt: nowIso,
          endedAt: null
        };
        this.store.upsertRun(firstQueuedRun);
        this.broadcast({ event: 'run.updated', payload: firstQueuedRun });

        const firstNode = this.appendNode({
          taskId: batch.taskId,
          runId: firstRunId,
          parentId: latestNodeId,
          type: 'delegation',
          agentId: firstPreview.agentId,
          title: firstPreview.specialistMeta
            ? `${firstPreview.specialistMeta.nameZh} (@${firstPreview.specialistMeta.handle})`
            : `Delegated to @${firstPreview.agentId}`,
          content: firstTemplate.body,
          meta: {
            profileId: firstPreview.profileId,
            model: firstModel,
            executionMode: 'full-auto',
            specialist: firstPreview.specialistMeta,
            fromAgentId: batch.masterAgentId,
            fromModel: task.activeModel ?? null,
            delegationBatchId: batch.batchId,
            delegationMode: 'loop',
            pipelineStepIndex: firstTemplate.stepIndex,
            delegationStepId: firstStepId,
            delegationStage: firstTemplate.stageIndex,
            loopRound: nextRound,
            loopMaxRounds: maxRounds,
            loopRole: 'worker',
            loopFeedbackFromRound: currentRound,
            ...(batch.rationale ? { delegationRationale: batch.rationale } : {}),
            ...(batch.selectionSource ? { delegationSelectionSource: batch.selectionSource } : {}),
            rawMention: firstTemplate.rawMention,
            ...(firstTemplate.capability ? { capability: firstTemplate.capability } : {}),
            ...(firstTemplate.ref ? { ref: firstTemplate.ref } : {})
          }
        });

        batch.stepRunIdByStepId.set(firstStepId, firstRunId);
        batch.stepIdByRunId.set(firstRunId, firstStepId);
        batch.pendingRunIds.add(firstRunId);
        this.runToDelegationBatch.set(firstRunId, batch.batchId);

        // Enqueue remaining steps of the new round (critic, etc.)
        for (let i = 1; i < roundSteps.length; i++) {
          const st = roundSteps[i];
          const stId = `r${nextRound}-${st.stepId}`;
          const stDeps = st.dependsOnStepIds.map((d) => `r${nextRound}-${d}`);
          const stRole: 'worker' | 'critic' = i === roundSteps.length - 1 ? 'critic' : 'worker';
          const preview = this.resolveDelegationStepPreview(task, st.rawMention, st.body);
          const stModel = st.model ?? preview.model;
          const qRunId = crypto.randomUUID();
          const curLatestId = this.trees.getLatestNode(batch.taskId)?.id ?? null;

          const qRun: Run = {
            id: qRunId,
            taskId: batch.taskId,
            agentId: preview.agentId,
            profileId: preview.profileId,
            model: stModel,
            executionMode: 'full-auto',
            reasoningEffort: preview.reasoningEffort,
            transportUsed: null,
            prompt: `@${st.rawMention} ${st.body}`,
            parentNodeId: curLatestId,
            sessionId: null,
            status: 'queued',
            errorMessage: null,
            inputTokens: null,
            outputTokens: null,
            contextUsedTokens: null,
            contextWindowSize: null,
            startedAt: new Date().toISOString(),
            endedAt: null
          };
          this.store.upsertRun(qRun);
          this.broadcast({ event: 'run.updated', payload: qRun });

          const qNode = this.appendNode({
            taskId: batch.taskId,
            runId: qRunId,
            parentId: curLatestId,
            type: 'delegation',
            agentId: preview.agentId,
            title: preview.specialistMeta
              ? `${preview.specialistMeta.nameZh} (@${preview.specialistMeta.handle})`
              : `Delegated to @${preview.agentId}`,
            content: st.body,
            meta: {
              profileId: preview.profileId,
              model: stModel,
              executionMode: 'full-auto',
              specialist: preview.specialistMeta,
              fromAgentId: batch.masterAgentId,
              fromModel: task.activeModel ?? null,
              delegationBatchId: batch.batchId,
              delegationMode: 'loop',
              pipelineStepIndex: st.stepIndex,
              delegationStepId: stId,
              delegationStage: st.stageIndex,
              dependsOnStepIds: stDeps,
              dependsOnStepNumbers: st.dependsOnStepNumbers,
              loopRound: nextRound,
              loopMaxRounds: maxRounds,
              loopRole: stRole,
              ...(batch.rationale ? { delegationRationale: batch.rationale } : {}),
              ...(batch.selectionSource ? { delegationSelectionSource: batch.selectionSource } : {}),
              rawMention: st.rawMention,
              ...(st.capability ? { capability: st.capability } : {}),
              ...(st.ref ? { ref: st.ref } : {})
            }
          });

          this.runToDelegationBatch.set(qRunId, batch.batchId);
          batch.stepRunIdByStepId.set(stId, qRunId);
          batch.stepIdByRunId.set(qRunId, stId);
          batch.remainingSteps.push({
            stepId: stId,
            rawMention: st.rawMention,
            body: st.body,
            stepIndex: st.stepIndex,
            stageIndex: st.stageIndex,
            dependsOnStepIds: stDeps,
            dependsOnStepNumbers: st.dependsOnStepNumbers,
            queuedRunId: qRunId,
            queuedNodeId: qNode.id,
            model: st.model,
            capability: st.capability,
            ref: st.ref,
            loopRound: nextRound,
            loopMaxRounds: maxRounds,
            loopRole: stRole
          });
        }

        setTimeout(() => {
          try {
            this.startRun(
              batch.taskId,
              { prompt: `@${firstTemplate.rawMention} ${firstTemplate.body}` },
              {
                skipActiveRunConflict: true,
                skipCoordinatorPlan: true,
                delegationBatchId: batch.batchId,
                delegationPriorContext: feedbackContextBlock,
                existingQueuedRunId: firstRunId,
                existingQueuedNodeId: firstNode.id,
                pipelineStepIndex: firstTemplate.stepIndex,
                delegationStepId: firstStepId,
                delegationStage: firstTemplate.stageIndex,
                loopRound: nextRound,
                loopMaxRounds: maxRounds,
                loopRole: 'worker',
                loopFeedbackFromRound: currentRound,
                rawMention: firstTemplate.rawMention,
                delegationCapability: firstTemplate.capability,
                delegationRef: firstTemplate.ref,
                delegationModelOverride: firstTemplate.model
              }
            );
          } catch (err) {
            batch.pendingRunIds.delete(firstRunId);
            this.runToDelegationBatch.delete(firstRunId);
            this.log(
              'warn',
              'delegation',
              `Loop round ${nextRound} worker @${firstTemplate.rawMention} failed to start: ${err instanceof Error ? err.message : String(err)}`
            );
          }
        }, 100).unref?.();
        return true;
      }
    }

    // Wait for the dispatching coordinator MCP turn to conclude before waking synthesis
    if (batch.callerRunId && this.store.getRun(batch.callerRunId)?.status === 'running') {
      batch.readyForSynthesis = true;
      return false;
    }

    // Flush any deferred delegation_result nodes cleanly right before coordinator synthesis
    for (const r of batch.results) {
      if (r.status !== 'cancelled') {
        this.emitDelegationResultNode(batch, r);
      }
    }

    this.delegationBatches.delete(batchId);

    // Skip synthesis if every delegated run was cancelled (and none completed/skipped)
    const anySynthesizable = batch.results.some((r) => r.status !== 'cancelled');
    if (!anySynthesizable) return false;

    const digest = batch.results
      .map(
        (r, idx) =>
          `### 委派 ${idx + 1}: @${r.agentId}（状态：${r.status}）\n- 分配任务：${r.prompt}\n- 完整执行结果：\n${r.summary}`
      )
      .join('\n\n');

    const synthesisParts = [
      `你是当前主会话的总控 Agent（${batch.masterAgentId}）。`,
      `用户刚才下达了委派指令：${batch.originalPrompt}`,
      `以下是各个被委派智能体的完整执行回报：`,
      '',
      digest
    ];
    if (diffBlock) {
      synthesisParts.push('', diffBlock);
    }
    synthesisParts.push(
      '',
      `请你作为总控 Agent，综合以上各智能体的执行结果，直接向用户给出清晰、结构化的最终汇总结论（如有审查问题与修改结果，请对照列出；如有失败或跳过项也请明确说明并给出建议）。不需要重复复述原始提示词。`
    );
    const synthesisPrompt = synthesisParts.join('\n');

    setTimeout(() => {
      try {
        this.startRun(
          batch.taskId,
          {
            agentId: batch.masterAgentId,
            prompt: synthesisPrompt,
            executionMode: 'full-auto'
          },
          {
            skipActiveRunConflict: true,
            isDelegationSynthesis: true
          }
        );
      } catch (err) {
        this.log(
          'warn',
          'delegation',
          `Master synthesis failed to start for task ${batch.taskId}: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }, 120).unref?.();
    return true;
  }

  /**
   * Continues an existing delegated worker inside the detail drawer as a multi-turn follow-up.
   * Resumes the delegated worker's isolated sessionId (or injects prior thread context as fallback)
   * without clobbering the main chat timeline or task active agent.
   */
  continueDelegatedRun(runId: string, prompt: string): Run {
    const trimmed = prompt.trim();
    if (!trimmed) {
      throw new Error('Follow-up prompt cannot be empty.');
    }
    const initialRun = this.store.getRun(runId);
    if (!initialRun) {
      throw new Error(`Run not found: ${runId}`);
    }
    const taskNodes = this.listTreeNodes(initialRun.taskId);

    // Resolve root delegation runId in case caller passed a follow-up runId
    let rootRunId = runId;
    const initialPromptNode = taskNodes.find(
      (n) => n.runId === runId && n.type === 'prompt' && n.meta?.isDelegationFollowUp
    );
    if (
      initialPromptNode &&
      typeof initialPromptNode.meta?.delegationThreadRootRunId === 'string' &&
      initialPromptNode.meta.delegationThreadRootRunId
    ) {
      rootRunId = initialPromptNode.meta.delegationThreadRootRunId;
    }

    const rootRun = this.store.getRun(rootRunId);
    if (!rootRun) {
      throw new Error(`Delegation root run not found: ${rootRunId}`);
    }
    const rootDelNode = taskNodes.find((n) => n.runId === rootRunId && n.type === 'delegation');
    if (!rootDelNode) {
      throw new Error(`Delegation node not found for run: ${rootRunId}`);
    }

    // Collect every run belonging to this delegation thread (root + follow-ups in chronological order)
    const threadRunIds: string[] = [rootRunId];
    const seenRunIds = new Set<string>([rootRunId]);
    for (const node of taskNodes) {
      if (
        node.type === 'prompt' &&
        node.meta?.isDelegationFollowUp &&
        node.meta?.delegationThreadRootRunId === rootRunId &&
        !seenRunIds.has(node.runId)
      ) {
        seenRunIds.add(node.runId);
        threadRunIds.push(node.runId);
      }
    }

    // Stop any currently running turn inside this delegation thread before launching the new follow-up
    let latestSessionId: string | null = null;
    for (const tid of threadRunIds) {
      const r = this.store.getRun(tid);
      if (!r) continue;
      if (r.status === 'running') {
        this.cancelRun(r.id);
      }
      if (r.sessionId) {
        latestSessionId = r.sessionId;
      }
    }

    // Build fallback context digest if the CLI adapter did not expose a resumable sessionId
    let fallbackContext: string | undefined;
    if (!latestSessionId) {
      const lines: string[] = [
        '[先前委派会话上下文]',
        `[初始委派指令]\n${rootDelNode.content.trim().slice(0, 3000)}`
      ];
      for (const tid of threadRunIds) {
        const nodesForTurn = taskNodes.filter((n) => n.runId === tid);
        if (tid !== rootRunId) {
          const pNode = nodesForTurn.find((n) => n.type === 'prompt');
          if (pNode?.content.trim()) {
            lines.push(`[用户追问]\n${pNode.content.trim().slice(0, 1500)}`);
          }
        }
        const reply = collectDelegationRunReport(nodesForTurn, 6000);
        if (reply) {
          lines.push(`[你的回复]\n${reply}`);
        }
      }
      fallbackContext = lines.join('\n\n');
    }

    return this.startRun(
      rootRun.taskId,
      {
        agentId: rootRun.agentId,
        profileId: rootRun.profileId,
        model: rootRun.model,
        executionMode: rootRun.executionMode,
        reasoningEffort: rootRun.reasoningEffort,
        prompt: trimmed
      },
      {
        skipActiveRunConflict: true,
        skipCoordinatorPlan: true,
        isDelegationFollowUp: true,
        delegationThreadRootRunId: rootRunId,
        explicitResumeSessionId: latestSessionId,
        delegationPriorContext: fallbackContext
      }
    );
  }

  /**
   * Autonomous multi-agent inline delegation entrypoint invoked by any coordinator via MCP
   * (`phasor_delegate_agents`). Supports single, parallel fan-out, sequential pipeline,
   * and staged fan-out/fan-in diamond DAG batches.
   */
  delegateAgentsFromMcp(params: {
    taskId?: string;
    callerRunId?: string;
    viaStdioBridge?: boolean;
    mode: DelegationMode;
    maxRounds?: number;
    summary?: string;
    rationale?: string;
    tasks: Array<{
      id?: string;
      agent: string;
      prompt: string;
      dependsOn?: string[];
      capability?: 'readOnly' | 'write';
      model?: string | null;
      ref?: string;
    }>;
  }): {
    ok: boolean;
    batchId: string | null;
    taskId: string;
    mode: DelegationMode;
    maxRounds?: number;
    dispatched: Array<{
      runId: string;
      stepId: string;
      stageIndex: number;
      dependsOn: string[];
      agentId: AgentId;
      model: string | null;
      status: string;
      capability: 'readOnly' | 'write';
      ref: string | null;
    }>;
  } {
    const taskId =
      (params.taskId && params.taskId.trim()) ||
      this.store.listTasks().find((t) => t.status === 'running')?.id ||
      this.store.listTasks()[0]?.id ||
      '';
    if (!taskId) {
      throw new Error('No active task found for phasor_delegate_agents.');
    }
    const task = this.store.getTask(taskId);
    if (!task) {
      throw new Error(`Task not found: ${taskId}`);
    }

    const orchSettings = this.store.getSettings().orchestration;
    const maxDepth = orchSettings?.maxWorkerDepth ?? 2;
    const currentDepth = this.getTaskNestingDepth(taskId);
    if (currentDepth >= maxDepth) {
      throw new Error(
        `Delegation nesting depth (${currentDepth}) reached configured limit (${maxDepth}).`
      );
    }

    const callerRun = params.callerRunId
      ? this.store.getRun(params.callerRunId)
      : this.store.listRuns(taskId).find((r) => r.status === 'running');
    // Prevent delegated workers from recursively spawning unbounded nested delegation batches
    if (callerRun && this.runToDelegationBatch.has(callerRun.id)) {
      throw new Error(
        'Delegated workers cannot recursively invoke phasor_delegate_agents; return your findings to the coordinator instead.'
      );
    }

    const cappedTasks = params.tasks.slice(0, 8);
    if (cappedTasks.length === 0) {
      throw new Error('At least one delegated task is required.');
    }

    const allowedHandles = new Set<string>(['agy', 'cbc']);
    for (const a of detectAgents()) allowedHandles.add(a.id.toLowerCase());
    for (const s of this.listSpecialists()) allowedHandles.add(s.handle.toLowerCase());

    const steps: DelegationStepInput[] = [];
    for (const item of cappedTasks) {
      const rawAgent = item.agent.replace(/^@/, '').trim();
      const norm = normalizeMentionAlias(rawAgent);
      if (!allowedHandles.has(norm) && !allowedHandles.has(rawAgent.toLowerCase())) {
        const availableList = detectAgents()
          .filter((a) => a.available)
          .map((a) => a.id)
          .join(', ');
        throw new Error(`Unknown agent "${item.agent}". Available agents: ${availableList || 'simulator'}`);
      }
      steps.push({
        id: item.id,
        rawMention: rawAgent,
        body: item.prompt.trim(),
        dependsOn: item.dependsOn,
        model: item.model ?? null,
        capability: item.capability ?? 'write',
        ref: item.ref
      });
    }

    const hasExplicitDeps = steps.some((s) => Array.isArray(s.dependsOn) && s.dependsOn.length > 0);
    const requestedMode: DelegationMode =
      steps.length >= 2
        ? params.mode === 'loop'
          ? 'loop'
          : hasExplicitDeps || params.mode === 'dag'
            ? 'dag'
            : params.mode === 'pipeline'
              ? 'pipeline'
              : 'parallel'
        : 'parallel';
    const masterAgentId: AgentId = callerRun?.agentId ?? task.activeAgentId;
    const originalPrompt =
      params.summary?.trim() ||
      steps.map((s) => `@${s.rawMention}: ${s.body.slice(0, 120)}`).join(' | ');
    const callerExplicitMode = callerRun?.prompt
      ? detectExplicitDelegationMode(callerRun.prompt)
      : null;
    const selectionSource: DelegationSelectionSource =
      callerExplicitMode && callerExplicitMode === requestedMode ? 'explicit' : 'auto';
    const rationale = params.rationale?.trim() ? params.rationale.trim().slice(0, 240) : undefined;

    const {
      batchId,
      mode: effectiveMode,
      maxRounds: effectiveMaxRounds,
      steps: normalizedSteps,
      runs
    } = this.launchDelegationBatchDetailed({
      taskId,
      masterAgentId,
      originalPrompt,
      mode: requestedMode,
      maxRounds: params.maxRounds,
      rationale,
      selectionSource,
      callerRunId: callerRun?.id ?? null,
      steps
    });

    // When an agent invokes /api/mcp/rpc directly via HTTP fallback (e.g. curl/Invoke-RestMethod)
    // instead of a native MCP tool call, synthesize a structured phasor_delegate_agents trace node
    // so ExecutionTraceView renders the exact same "委派智能体" step with target icons and mode pill.
    if (callerRun && !params.viaStdioBridge) {
      const runNodes = this.trees.list(taskId).filter((n) => n.runId === callerRun.id);
      const alreadyHasDelegationNode = runNodes.some(
        (n) =>
          n.type === 'tool_call' &&
          (String(n.meta?.toolName ?? '')
            .toLowerCase()
            .includes('phasor_delegate_agents') ||
            (typeof n.content === 'string' &&
              n.content.includes('phasor_delegate_agents') &&
              n.content.includes('"tasks"')))
      );
      if (!alreadyHasDelegationNode) {
        const dispatchCallId = `http-delegate-${crypto.randomUUID().slice(0, 8)}`;
        const dispatchArgs = {
          mode: effectiveMode,
          ...(effectiveMaxRounds ? { maxRounds: effectiveMaxRounds } : {}),
          summary: originalPrompt,
          ...(rationale ? { rationale } : {}),
          tasks: normalizedSteps.map((st, idx) => ({
            id: st.stepId,
            agent: normalizeMentionAlias(st.rawMention),
            prompt: st.body,
            ...(st.dependsOnStepIds.length > 0 ? { dependsOn: st.dependsOnStepIds } : {}),
            capability: st.capability ?? 'write',
            ...(st.ref ? { ref: st.ref } : {}),
            ...(runs[idx]?.model ? { model: runs[idx].model } : {})
          }))
        };
        const lastNode = this.trees.getLatestNode(taskId);
        const callNode = this.appendNode({
          taskId,
          runId: callerRun.id,
          parentId: lastNode?.id ?? null,
          type: 'tool_call',
          agentId: callerRun.agentId,
          title: 'phasor_delegate_agents',
          content: JSON.stringify(dispatchArgs, null, 2),
          meta: {
            toolName: 'phasor_delegate_agents',
            toolCallId: dispatchCallId,
            acpKind: 'other',
            model: callerRun.model
          }
        });
        this.appendNode({
          taskId,
          runId: callerRun.id,
          parentId: callNode.id,
          type: 'tool_result',
          agentId: callerRun.agentId,
          title: 'phasor_delegate_agents',
          content: JSON.stringify(
            {
              ok: true,
              batchId: batchId ?? null,
              mode: effectiveMode,
              dispatched: runs.map((r, idx) => ({
                agentId: r.agentId,
                runId: r.id,
                stepId: normalizedSteps[idx]?.stepId,
                stageIndex: normalizedSteps[idx]?.stageIndex ?? 0
              }))
            },
            null,
            2
          ),
          meta: {
            toolName: 'phasor_delegate_agents',
            toolCallId: dispatchCallId,
            acpKind: 'other',
            model: callerRun.model
          }
        });
      }
    }

    return {
      ok: true,
      batchId: batchId ?? null,
      taskId,
      mode: effectiveMode,
      ...(effectiveMaxRounds ? { maxRounds: effectiveMaxRounds } : {}),
      dispatched: runs.map((r, idx) => ({
        runId: r.id,
        stepId: normalizedSteps[idx]?.stepId ?? `step-${idx + 1}`,
        stageIndex: normalizedSteps[idx]?.stageIndex ?? 0,
        dependsOn: normalizedSteps[idx]?.dependsOnStepIds ?? [],
        agentId: r.agentId,
        model: r.model,
        status: r.status,
        capability: normalizedSteps[idx]?.capability ?? 'write',
        ref: normalizedSteps[idx]?.ref ?? null
      }))
    };
  }

  retryDelegationRun(runId: string): Run {
    const existingRun = this.store.getRun(runId);
    if (!existingRun) {
      throw new Error(`Run not found: ${runId}`);
    }
    const taskNodes = this.listTreeNodes(existingRun.taskId);
    const delNode = taskNodes.find((n) => n.runId === runId && n.type === 'delegation');
    if (!delNode) {
      throw new Error(`Delegation node not found for run: ${runId}`);
    }

    const activeController = this.activeControllers.get(runId);
    if (activeController) {
      this.runToDelegationBatch.delete(runId);
      activeController.abort();
      this.activeControllers.delete(runId);
    }

    const meta = (delNode.meta ?? {}) as Record<string, unknown>;
    const batchId =
      typeof meta.delegationBatchId === 'string' && meta.delegationBatchId.trim()
        ? meta.delegationBatchId.trim()
        : undefined;
    const batch = batchId ? this.delegationBatches.get(batchId) : undefined;
    const stepId =
      batch?.stepIdByRunId.get(runId) ??
      (typeof meta.delegationStepId === 'string' ? meta.delegationStepId : undefined);
    if (batch) {
      batch.skippedRunIds.delete(runId);
      if (stepId) batch.completedOrSkippedStepIds.delete(stepId);
      batch.results = batch.results.filter((r) => r.runId !== runId);
      batch.remainingSteps = batch.remainingSteps.filter((st) => st.queuedRunId !== runId);
    }

    const specialistHandle =
      meta.specialist && typeof meta.specialist === 'object'
        ? String((meta.specialist as { handle?: string }).handle ?? '').trim()
        : '';
    const rawMention =
      (typeof meta.rawMention === 'string' && meta.rawMention.trim()) ||
      specialistHandle ||
      existingRun.agentId;
    const body =
      delNode.content.trim() ||
      existingRun.prompt.replace(GENERIC_LEADING_MENTION_REGEX, '').trim();
    const priorContext = this.delegationPriorContextByRunId.get(runId);
    const stepIndex = typeof meta.pipelineStepIndex === 'number' ? meta.pipelineStepIndex : undefined;

    this.appendNode({
      taskId: existingRun.taskId,
      runId,
      parentId: delNode.id,
      type: 'status',
      agentId: existingRun.agentId,
      title: `Retrying @${rawMention}`,
      content: 'Re-running delegated step...',
      meta: { delegationRetry: true }
    });

    return this.startRun(
      existingRun.taskId,
      { prompt: `@${rawMention} ${body}` },
      {
        skipActiveRunConflict: true,
        skipCoordinatorPlan: true,
        delegationBatchId: batch?.batchId,
        delegationPriorContext: priorContext,
        existingQueuedRunId: runId,
        existingQueuedNodeId: delNode.id,
        pipelineStepIndex: stepIndex,
        delegationStepId: stepId,
        delegationStage: typeof meta.delegationStage === 'number' ? meta.delegationStage : undefined,
        dependsOnStepIds: Array.isArray(meta.dependsOnStepIds)
          ? (meta.dependsOnStepIds as string[])
          : undefined,
        dependsOnStepNumbers: Array.isArray(meta.dependsOnStepNumbers)
          ? (meta.dependsOnStepNumbers as number[])
          : undefined,
        loopRound: typeof meta.loopRound === 'number' ? meta.loopRound : undefined,
        loopMaxRounds: typeof meta.loopMaxRounds === 'number' ? meta.loopMaxRounds : undefined,
        loopRole:
          meta.loopRole === 'worker' || meta.loopRole === 'critic' ? meta.loopRole : undefined,
        loopFeedbackFromRound:
          typeof meta.loopFeedbackFromRound === 'number' ? meta.loopFeedbackFromRound : undefined,
        rawMention,
        delegationCapability:
          meta.capability === 'readOnly' || meta.capability === 'write'
            ? meta.capability
            : undefined,
        delegationRef: typeof meta.ref === 'string' ? meta.ref : undefined
      }
    );
  }

  skipDelegationRun(runId: string): { ok: boolean; skippedRunId: string; advanced: boolean } {
    const existingRun = this.store.getRun(runId);
    if (!existingRun) {
      throw new Error(`Run not found: ${runId}`);
    }
    const taskNodes = this.listTreeNodes(existingRun.taskId);
    const delNode = taskNodes.find((n) => n.runId === runId && n.type === 'delegation');
    const meta = (delNode?.meta ?? {}) as Record<string, unknown>;
    const batchId =
      this.runToDelegationBatch.get(runId) ??
      (typeof meta.delegationBatchId === 'string' ? meta.delegationBatchId : undefined);
    const batch = batchId ? this.delegationBatches.get(batchId) : undefined;

    // Detach from runToDelegationBatch first so async abort catch will not double-advance
    this.runToDelegationBatch.delete(runId);

    const activeController = this.activeControllers.get(runId);
    if (activeController) {
      activeController.abort();
      this.activeControllers.delete(runId);
    }

    if (existingRun.status === 'running' || existingRun.status === 'queued') {
      this.forceFinalizeCancelledRun(runId, 'Skipped by user.');
    }

    if (!batch || !batchId) {
      return { ok: true, skippedRunId: runId, advanced: false };
    }

    batch.pendingRunIds.delete(runId);
    batch.skippedRunIds.add(runId);
    batch.remainingSteps = batch.remainingSteps.filter((st) => st.queuedRunId !== runId);
    const skippedStepId =
      batch.stepIdByRunId.get(runId) ??
      (typeof meta.delegationStepId === 'string' ? meta.delegationStepId : undefined);
    if (skippedStepId) {
      batch.completedOrSkippedStepIds.add(skippedStepId);
    }

    const existingResultIdx = batch.results.findIndex((r) => r.runId === runId);
    const skippedRecord = {
      runId,
      stepId: skippedStepId,
      stepIndex: typeof meta.pipelineStepIndex === 'number' ? meta.pipelineStepIndex : undefined,
      agentId: existingRun.agentId,
      prompt: delNode?.content ?? existingRun.prompt,
      status: 'skipped',
      summary: '(已被用户跳过)'
    };
    if (existingResultIdx >= 0) {
      batch.results[existingResultIdx] = skippedRecord;
    } else {
      batch.results.push(skippedRecord);
    }

    const advanced = this.advanceDelegationBatch(batchId);
    return { ok: true, skippedRunId: runId, advanced };
  }

  listLocalDirectories(requestedPath?: string): DirectoryListingResponse {
    return listLocalDirectoriesImpl(this.store.getSettings().projects, requestedPath);
  }

  async pickLocalFolderDialog(initialPath?: string): Promise<PickFolderResponse> {
    return pickLocalFolderDialogImpl(initialPath);
  }
}
