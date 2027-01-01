import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  type AdapterApprovalRequest,
  type AdapterNativeCommand,
  type AdapterProviderConfig,
  AGENT_SKILL_TARGET_SPECS,
  type AgentLoginController,
  buildAgentApiKeyEnv,
  buildLocalTokenPlanBalance,
  CUSTOM_ACP_AGENT_PRESETS,
  checkAgentLatestVersion,
  detectAgents,
  detectAgentsLive,
  disposeAcpSessionPool,
  enrichBalanceWithConfiguredTier,
  extractPiEnvProviders,
  getAdapter,
  getAgentDefaultProviderProtocol,
  getAgentLifecycleMeta,
  getCachedAgents,
  getDetectedSystemProxy,
  getIsolatedSlotDirIfOwned,
  hasSecretEnvKey,
  inspectQuotaProfileAuth,
  invalidateAntigravityProbeCache,
  normalizeAcpToolKind,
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
  buildGroupContextWindow,
  buildGroupTurnRoleInstructions,
  buildHandoverPrompt,
  buildSharedWorkspaceBrief,
  buildSupervisorCoordinatorHint,
  buildSupervisorIncrementalWakePrompt,
  canProvisionEphemeralWorktree,
  captureGitDiff,
  captureReadOnlyWorkspaceSnapshot,
  captureWorktreeComparisonDiff,
  collectAgentSwitchContextNodes,
  commitWorktreeChanges,
  commitWorktreeChangesAsync,
  convergeEphemeralWriteWorktree,
  createDefaultSupervisorState,
  decideNextGroupFloorSpeaker,
  deriveSmartConversationTitle,
  type EphemeralWorktreeHandle,
  EventTreeStore,
  extractAttachmentRefsFromText,
  extractInlineHandoverEnvelope,
  extractReactionDirectives,
  formatGroupContextWindowSections,
  formatStructuredHandoverEnvelope,
  getGroupDepthMaxFollowUps,
  getReadySupervisorItems,
  getSupervisorProgress,
  type GitHunkAction,
  type GroupContextTimelineItem,
  type GroupFloorDirective,
  type GroupParticipantSpec,
  type GroupSharedStateBoardInput,
  isExplicitParallelWorkSplit,
  isMutatingReadOnlyApprovalRequest,
  isPrimaryHostedGroupActivity,
  listGitChangedFiles,
  listRepoGitBranches,
  mergeWorktreeIntoBranch,
  normalizeEphemeralPathReference,
  normalizeStructuredHandoverEnvelope,
  normalizeSupervisorItemId,
  PhasorStore,
  parseGroupMentions,
  planGroupTurnWaves,
  provisionEphemeralWriteWorktree,
  provisionWorktree,
  type ReadOnlyWorkspaceSnapshot,
  removeWorktree,
  reorderRemainingWavesByMentions,
  resolveEnrichedGroupReplyQuote,
  resolveNextGroupReadCursor,
  restoreReadOnlyWorkspaceViolations,
  searchGroupTimelineHistory,
  type SearchGroupTimelineHistoryOptions,
  type SupervisorProgressSummary,
  type SupervisorWorkerWakeDigest,
  toggleMessageReaction,
  upsertSupervisorPlanItems,
  type UpsertSupervisorPlanItemInput,
  wantsEveryoneIndependentOutput
} from '@phasor/core';
import type {
  AccountBalanceInfo,
  AcpProbeResult,
  AgentDetection,
  AgentGroupEligibility,
  AgentGroupMember,
  AgentGroupPinnedDecision,
  AgentGroupPresence,
  AgentGroupTaskClaim,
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
  BotGroupPresence,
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
  BrowserOriginApprovalDecision,
  BuiltinSkillId,
  BuiltinSkillsStatusResponse,
  ChannelWebhook,
  CreateBotGroupInput,
  CreateBotJobInput,
  CreateBotProfileInput,
  CreateQuotaProfileInput,
  CreateSkillInput,
  CreateSubTopicInput,
  CreateTaskInput,
  CustomAcpAgentConfig,
  DaemonLogEntry,
  DiffResponse,
  DirectoryListingResponse,
  DiscoveredMcpServer,
  DiscoveredSkill,
  EphemeralWorktreeConvergence,
  EventNode,
  ExecutionMode,
  ForkNodeInput,
  PersistedDelegationBatch,
  PersistedDelegationBatchStatus,
  StructuredHandoverEnvelope,
  SupervisorPlanItem,
  SupervisorState,
  SupervisorStatus,
  SupervisorWakeMode,
  GitOverview,
  GroupTurnRole,
  HandoverInput,
  LanAccessInfo,
  McpProbeResult,
  MergeSubTopicBackInput,
  MergeWorktreeInput,
  MergeWorktreeResult,
  OrchestrationStatusResponse,
  PhasorSettings,
  PickFolderResponse,
  ProviderBalanceSnapshot,
  ProviderModelSpec,
  ProviderProtocol,
  QuotaProfile,
  ReasoningEffort,
  ResolveApprovalInput,
  ResolveBotInboxItemInput,
  Run,
  SpecialistPreset,
  SpawnAgentGroupWorktreeInput,
  SpawnBotGroupWorktreeInput,
  StartAgentInstallInput,
  StartAgentLoginInput,
  StartRunInput,
  SystemDiagnostics,
  Task,
  TaskSubagentTracesResponse,
  TestProviderInput,
  TestProviderResult,
  ToggleBotMessageReactionInput,
  ToggleTaskNodeReactionInput,
  UnifiedProvider,
  UpdateBotGroupInput,
  UpdateBotProfileInput,
  UpdateTaskInput,
  UpsertBotMemoryInput,
  UpsertBotPlaybookInput,
  UpsertBotSkillInput,
  UpsertSpecialistInput,
  UsageAnalyticsResponse,
  UsageTimeRange,
  WebFetchResponse,
  WebhookEventType,
  WebSearchProvider,
  WebSearchResponse,
  WorktreeInfo,
  WsEvent,
  WslDistroInfo
} from '@phasor/protocol';
import {
  type AgentSlashCommand,
  BuiltinAgentIdSchema,
  classifyAgentError,
  computeTaskContextSummaryFromRuns,
  type ExecuteSlashCommandInput,
  type ExecuteSlashCommandResult,
  type ResolveUserQuestionInput,
  resolveProviderEndpointForAgent,
  type TaskSearchHit,
  type TaskSearchResponse,
  type UserQuestionItem,
  type UserQuestionRequest
} from '@phasor/protocol';
import { PhasorBotController } from './bot.js';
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
import { DaemonLogger } from './logger.js';
import { computeUsageAnalytics } from './services/analytics.js';
import {
  BrowserBridgeManager,
  type BrowserCommandAction,
  type BrowserConsoleEntry,
  detectSensitiveBrowserPage,
  extractBrowserOrigin,
  isLocalBrowserOrigin,
  validateBrowserUrl
} from './services/browser-bridge.js';
import { BrowserRecipeStore, generateRecipeScriptFromTrace } from './services/browser-recipes.js';
import { runBrowserScript } from './services/browser-script-runner.js';
import {
  buildBuiltinSkillGuide,
  inspectAllBuiltinSkills,
  installBuiltinSkills
} from './services/builtin-skills.js';
import { CanvasPipelineRunner } from './services/canvas-pipeline-runner.js';
import { ComputerUseManager, recommendComputerUseLayer } from './services/computer-use/index.js';
import { type DatabaseInspectResult, inspectDatabaseFile } from './services/db-inspector.js';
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
  listLocalDirectories as listLocalDirectoriesImpl,
  pickLocalFolderDialog as pickLocalFolderDialogImpl
} from './services/fs-service.js';
import {
  addPatternToTaskGitignore,
  applyTaskWorktreeGitHunk,
  captureTaskDiff,
  captureTaskDiffAsync,
  getTaskGitBranchDiff,
  getTaskGitCommitDiff,
  getTaskGitCommitFileDiff,
  getTaskGitFileHistory,
  getTaskGitOverview,
  listTasksWorktrees,
  runTaskGitAction,
  type TaskGitAction
} from './services/git-workbench.js';
import {
  ensureWorkbenchMcpBridgeAndSkills,
  getWorkbenchMcpScriptPath as getWorkbenchMcpScriptPathImpl
} from './services/mcp-bridge-script.js';
import { registerDynamicMcpToolsProvider } from './services/mcp-server.js';
import { MobileDeviceRegistry, MobilePushDispatcher } from './services/mobile-push.js';
import {
  buildOrchestrationGuide,
  inspectOrchestrationStatus,
  installOrchestrationSkills
} from './services/orchestration.js';
import { PluginManager } from './services/plugin-manager.js';
import { SandboxDesktopManager } from './services/sandbox-desktop.js';
import {
  fetchProviderModelsFromEndpoint,
  mergePhasorSettingsPatch,
  sanitizePhasorSettings,
  testHttpEndpointConnectivity,
  testProviderEndpointConnection
} from './services/settings-service.js';
import {
  executeTaskSlashCommand,
  listMergedAgentSlashCommands
} from './services/slash-command-runner.js';
import { collectTaskSubagentTraces } from './services/subagent-trace.js';
import { runUnifiedWebFetch, runUnifiedWebSearch } from './services/web-search.js';
import {
  createTaskWorkspaceDirectory,
  deleteTaskWorkspacePath,
  listTaskWorkspaceFiles,
  openAllowedLocalPath,
  readTaskArtifactFile,
  renameTaskWorkspacePath,
  resolveSafeWorktreeTarget as resolveSafeWorktreeTargetImpl,
  resolveTaskRawMediaFile,
  WorkspaceFilesCache,
  writeTaskWorkspaceFile
} from './services/workspace-fs.js';
import { matchSpecialistMention, SPECIALIST_PRESETS } from './specialists.js';

type EventListener = (evt: WsEvent) => void;

const GENERIC_LEADING_MENTION_REGEX = /^@([a-z0-9][a-z0-9_-]*)\b\s*/i;

const PHASOR_BUILTIN_SKILL_NAMES = new Set([
  'phasor-workbench',
  'phasor-orchestration',
  'phasor-browser',
  'phasor-computer',
  'phasor-computer-use'
]);

const SHELL_OR_CONTROL_CHAR_RE = /[\r\n\0;|&$`<>]/;

const STRUCTURED_COMMAND_INPUT_KEYS = new Set(['command', 'cmd', 'script', 'argv', 'shell']);

const STRUCTURED_FILE_PATH_KEYS = [
  'file_path',
  'filePath',
  'path',
  'target_file',
  'targetFile',
  'absolute_path',
  'AbsolutePath',
  'uri'
];

function collectStructuredReadTargetPaths(
  rawInput: unknown,
  depth = 0
): { paths: string[]; hasCommandInput: boolean } {
  const paths: string[] = [];
  let hasCommandInput = false;
  if (!rawInput || typeof rawInput !== 'object' || Array.isArray(rawInput) || depth > 2) {
    return { paths, hasCommandInput };
  }
  const obj = rawInput as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (STRUCTURED_COMMAND_INPUT_KEYS.has(key) && obj[key] != null && obj[key] !== '') {
      hasCommandInput = true;
    }
  }
  for (const key of STRUCTURED_FILE_PATH_KEYS) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim()) {
      paths.push(val.trim());
    }
  }
  if (Array.isArray(obj.locations)) {
    for (const loc of obj.locations) {
      if (loc && typeof loc === 'object' && typeof (loc as { path?: unknown }).path === 'string') {
        const p = (loc as { path: string }).path.trim();
        if (p) paths.push(p);
      }
    }
  }
  if (obj.toolCall && typeof obj.toolCall === 'object' && !Array.isArray(obj.toolCall)) {
    const nested = collectStructuredReadTargetPaths(obj.toolCall, depth + 1);
    paths.push(...nested.paths);
    if (nested.hasCommandInput) hasCommandInput = true;
  }
  if (obj.rawInput && typeof obj.rawInput === 'object' && !Array.isArray(obj.rawInput)) {
    const nested = collectStructuredReadTargetPaths(obj.rawInput, depth + 1);
    paths.push(...nested.paths);
    if (nested.hasCommandInput) hasCommandInput = true;
  }
  return { paths, hasCommandInput };
}

function normalizeCandidateSkillFilePath(rawPath: string, homeDir: string): string | null {
  const trimmed = rawPath.trim();
  if (!trimmed || SHELL_OR_CONTROL_CHAR_RE.test(trimmed)) {
    return null;
  }
  let localPath = trimmed;
  if (/^file:\/\//i.test(localPath)) {
    try {
      const parsed = new URL(localPath);
      if (parsed.protocol !== 'file:') return null;
      localPath = decodeURIComponent(parsed.pathname);
      if (process.platform === 'win32' && /^\/[a-zA-Z]:/.test(localPath)) {
        localPath = localPath.slice(1);
      }
    } catch {
      return null;
    }
  }
  if (localPath === '~' || localPath.startsWith('~/') || localPath.startsWith('~\\')) {
    localPath = path.join(homeDir, localPath.slice(2));
  }
  if (!path.isAbsolute(localPath)) {
    return null;
  }
  return path.resolve(localPath);
}

/**
 * Strictly validates that an approval request is a read-only access targeting
 * one of Phasor's own built-in SKILL.md files under a known agent skills root.
 * Never approves shell commands, edits, or free-text payload mentions.
 */
export function isSafePhasorBuiltinSkillReadApproval(
  req: AdapterApprovalRequest,
  opts?: { dataDir?: string; homeDir?: string }
): boolean {
  const canonicalKind = req.acpKind ?? normalizeAcpToolKind(null, req.toolName);
  if (canonicalKind !== 'read') {
    return false;
  }

  const structured = collectStructuredReadTargetPaths(req.rawInput);
  if (structured.hasCommandInput) {
    return false;
  }

  const candidatePaths: string[] = [];
  if (Array.isArray(req.locations)) {
    for (const loc of req.locations) {
      if (typeof loc?.path === 'string' && loc.path.trim()) {
        candidatePaths.push(loc.path.trim());
      }
    }
  }
  candidatePaths.push(...structured.paths);

  if (candidatePaths.length === 0) {
    return false;
  }

  const homeDir = opts?.homeDir ?? os.homedir();
  const isWin = process.platform === 'win32';
  const norm = (p: string) => (isWin ? p.toLowerCase() : p);
  const allowedRoots = new Set<string>(
    AGENT_SKILL_TARGET_SPECS.map((spec) => norm(path.resolve(homeDir, ...spec.relRoot)))
  );
  if (opts?.dataDir) {
    allowedRoots.add(norm(path.resolve(opts.dataDir, 'skills')));
  }

  for (const rawPath of candidatePaths) {
    const resolved = normalizeCandidateSkillFilePath(rawPath, homeDir);
    if (!resolved) {
      return false;
    }
    const baseName = path.basename(resolved);
    if (isWin ? baseName.toLowerCase() !== 'skill.md' : baseName !== 'SKILL.md') {
      return false;
    }
    const skillDir = path.dirname(resolved);
    const skillName = path.basename(skillDir).toLowerCase();
    if (!PHASOR_BUILTIN_SKILL_NAMES.has(skillName)) {
      return false;
    }
    const skillsRoot = path.dirname(skillDir);
    if (!allowedRoots.has(norm(skillsRoot))) {
      return false;
    }
  }

  return true;
}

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
function stripInternalCitationMarkers(text: string): string {
  return text
    .replace(/\uE200[\s\S]*?\uE201/g, '')
    .replace(/\uE200cite[^\r\n]*/gi, '')
    .replace(/[\uE200-\uE20F]/g, '')
    .replace(/(?:^|\n)\s*::(?:browser|computer|cua)-[a-z0-9_-]+\{[^\r\n]*\}\s*(?=\n|$)/gi, '\n')
    .replace(/::(?:browser|computer|cua)-[a-z0-9_-]+\{[^\r\n]*\}/gi, '');
}

export function collectDelegationRunReport(runNodes: EventNode[], maxChars = 24_000): string {
  const indexedMsgs: Array<{ idx: number; text: string }> = [];
  let lastToolIdx = -1;
  let explicitEnvelope: StructuredHandoverEnvelope | null = null;

  for (let i = 0; i < runNodes.length; i++) {
    const node = runNodes[i];
    if (node.type === 'status' && node.meta?.kind === 'structured_handover') {
      const normalized = normalizeStructuredHandoverEnvelope(
        node.meta.envelope as Record<string, unknown> | undefined
      );
      if (normalized) {
        explicitEnvelope = normalized;
      }
      continue;
    }
    if (node.type === 'tool_call' || node.type === 'tool_result') {
      lastToolIdx = i;
      continue;
    }
    if (node.type === 'message') {
      const rawClean = stripInternalCitationMarkers(node.content).trim();
      if (!rawClean) continue;
      const { envelope: inlineEnv, cleanText } = extractInlineHandoverEnvelope(rawClean);
      if (inlineEnv) {
        explicitEnvelope = inlineEnv;
      }
      if (!cleanText) continue;
      if (indexedMsgs.length > 0 && indexedMsgs[indexedMsgs.length - 1].text === cleanText) {
        continue;
      }
      indexedMsgs.push({ idx: i, text: cleanText });
    }
  }

  let proseReport = '';
  if (indexedMsgs.length === 1) {
    proseReport = indexedMsgs[0].text;
  } else if (indexedMsgs.length > 1) {
    const postToolMsgs = indexedMsgs.filter((m) => m.idx > lastToolIdx).map((m) => m.text);
    const preToolMsgs = indexedMsgs.filter((m) => m.idx <= lastToolIdx).map((m) => m.text);

    if (postToolMsgs.length > 0) {
      const finalTail = postToolMsgs.join('\n\n').trim();
      // Rescue a substantive pre-tool report whenever the post-tool reply is just a closing
      // confirmation (< 700 chars without headings/lists) OR noticeably shorter prose (< 900 chars)
      // following a much richer pre-verification report.
      const shouldRescuePreTool =
        preToolMsgs.length > 0 &&
        ((finalTail.length < 700 && !looksLikeSubstantiveReport(finalTail)) ||
          (finalTail.length < 900 && !/^#{1,4}\s+\S/m.test(finalTail)));
      if (shouldRescuePreTool) {
        const prevSubstantive = [...preToolMsgs]
          .reverse()
          .find((m) => looksLikeSubstantiveReport(m));
        if (
          prevSubstantive &&
          prevSubstantive !== finalTail &&
          (finalTail.length < 280 || prevSubstantive.length > finalTail.length * 1.6)
        ) {
          proseReport = `${prevSubstantive}\n\n${finalTail}`;
        } else {
          proseReport = finalTail;
        }
      } else {
        proseReport = finalTail;
      }
    } else {
      const lastSubstantive = [...preToolMsgs]
        .reverse()
        .find((m) => looksLikeSubstantiveReport(m));
      proseReport = lastSubstantive ?? preToolMsgs[preToolMsgs.length - 1];
    }
  }

  if (explicitEnvelope) {
    return formatStructuredHandoverEnvelope(explicitEnvelope, {
      proseDetail: proseReport,
      maxChars
    });
  }

  return capDelegationReportText(proseReport, maxChars);
}

const INLINE_PREVIEW_INTENT_RE =
  /(展示|预览|演示|动效|动画|交互|原型|方案对比|卡片|效果图|界面方案|画给我看|画出来|画张图|画一只|画一个|画个|生图|出图|照片|海报|图标|网页|做个网页|写个网页|做个表|出个表|表格|报表|统计表|数据表|图片|可视化|在这个页面|直接看|直接展示|做几个方案|组件|页面|弹窗|表单|仪表盘|流程图|架构图|图表|接口文档|\b(preview|mockup|prototype|interactive|widget|visuali[sz]e|showcase|animation|interactive\s+demo|visual\s+demo|ui\s+demo|compare\s+designs?|render\s+inline|show\s+(?:me\s+)?inline|html|svg|excel|xlsx|xls|csv|docx|pptx|pdf|react|jsx|tsx|component|dashboard|diagram|flowchart|chart|openapi|swagger|logo|poster|photo|image)\b)/i;

export const PHASOR_INLINE_PREVIEW_HINT = `[Phasor Inline Preview]
You are running inside Phasor chat, which natively renders fenced \`\`\`html-preview, \`\`\`tsx-preview / \`\`\`jsx-preview (offline React + Tailwind sandbox), \`\`\`openapi / \`\`\`swagger (interactive API docs), \`\`\`mermaid, and \`\`\`svg blocks directly in the conversation, as well as local workspace documents (\`.xlsx\`/\`.xls\`, \`.docx\`, \`.pptx\`, \`.pdf\`, \`.csv\`/\`.tsv\`) and media (\`.png\`/\`.mp4\`/\`.mp3\`) via standard Markdown \`![caption](relative/path)\` (supported identically for ALL agents).
Rules when the user asks to visually preview, animate, demonstrate, build a UI/component prototype, document an API, or compare design variants directly on this page:
1. Do at most 2-3 quick read-only checks for brand colors/motifs (NEVER write Python scripts to crop/grid-measure PNG pixels).
2. Keep reasoning VERY BRIEF (< 500 words). NEVER draft or rehearse HTML/CSS/SVG/JS/JSX code inside thinking — write the code directly in your final response so output tokens are not spent in thinking.
3. For local Excel/Word/PowerPoint/PDF/CSV files generated in the workspace, simply embed \`![Title](relative/path.xlsx)\` (or \`.docx\`/\`.pptx\`/\`.pdf\`/\`.csv\`) so Phasor renders its native interactive viewer directly in chat; otherwise output ONE concise, self-contained fenced block directly in your reply: \`\`\`html-preview (~150-300 lines, pure HTML + inline <style> + inline <script>/<svg>, zero external CDN links), OR \`\`\`tsx-preview / \`\`\`jsx-preview (self-contained default-exported React component using hooks & Tailwind classes, zero external imports), OR \`\`\`openapi / \`\`\`mermaid / \`\`\`svg as appropriate. Do NOT return external cloud preview URLs or only save a local .html/.gif file and tell the user to open it externally.`;

export const PHASOR_WORKER_SUBTOPIC_HINT = `[Phasor Worker Sub-Topic]
You are executing inside a dispatched Phasor worker sub-topic (PHASOR_PARENT_TASK_ID is set).
Rules:
1. Complete your assigned task directly for your own agent role and reply concisely in this sub-topic; before finishing, you may call \`phasor_submit_report\` (or append \`<phasor-handover>{"summary":"...","conclusions":[...],"touchedFiles":[...],"verification":"..."}</phasor-handover>\`) so the parent coordinator receives a high-signal structured handover.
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
const MULTI_ENGINE_ORCHESTRATION_INTENT_RE =
  /(?:多\s*agent\s*(?:并行|串行|流水线|编排|协同|协作|审查|评审)|不同(?:的)?\s*agent|(?:两个|三个|多个)\s*(?:不同)?\s*agent\s*(?:分别|并行|依次|串行|分工)|一个\s*agent.*另一个\s*agent|\bmulti-?agent\s+(?:parallel|pipeline|dag|loop|review|audit|orchestrat\w*)\b|\bdifferent\s+agents?\s+(?:to|in\s+parallel)\b)/i;

const ZERO_RTT_TOPOLOGY_CONTRACT = `Zero-RTT Topology Contract for \`phasor_delegate_agents\` (call directly in ONE single call — do NOT call \`phasor_get_orchestration_guide\` first):
- \`mode: "parallel"\`: independent tracks -> \`tasks: [{ agent: "<id>", capability: "readOnly"|"write", prompt: "..." }, ...]\`
- \`mode: "pipeline"\`: ordered serial steps (\`A -> B -> C\`) -> put ALL steps in order in ONE \`tasks\` array
- \`mode: "dag"\`: fan-out/fan-in (\`[A || B] -> C\` or \`A -> [B || C]\`) -> assign short \`id\` on upstream steps and \`dependsOn: ["id1", "id2"]\` on downstream steps in ONE call
- \`mode: "loop"\`: implement <-> review cycle -> \`tasks: [workerStep, criticStep]\` + \`maxRounds: 3\` (critic ends with \`VERDICT: PASS\` or \`VERDICT: REVISE\`)
- Rules: set \`capability: "readOnly"\` for reviews/audits; omit \`model\` unless requested; pass 1-sentence \`rationale\`; after calling \`phasor_delegate_agents\`, briefly inform the user and **END YOUR TURN immediately** (never poll or sleep).`;

export function buildDelegationRoutingHint(
  prompt: string,
  currentAgentId: AgentId,
  opts?: { availableAgents?: ReadonlyArray<string> }
): string | null {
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

  const readyHint =
    opts?.availableAgents && opts.availableAgents.length > 0
      ? `\nReady local agents on this machine: ${opts.availableAgents.join(', ')}.`
      : '';

  if (mentionedOtherAgents.length > 0) {
    return `[Phasor Routing Rule — Cross-Engine Inline Delegation]
The user explicitly named other Phasor agents (${mentionedOtherAgents.join(', ')}). You MUST dispatch them via MCP \`phasor_delegate_agents\` in ONE single call (choose \`mode: "parallel" | "pipeline" | "dag" | "loop"\` to match the user's instruction). NEVER simulate or roleplay named external agents using your native internal subagent tools (\`Agent\`, \`Task\`, \`invoke_subagent\`).${readyHint}
${ZERO_RTT_TOPOLOGY_CONTRACT}`;
  }

  if (MULTI_ENGINE_ORCHESTRATION_INTENT_RE.test(trimmed) && !GENERIC_SUBAGENT_INTENT_RE.test(trimmed)) {
    return `[Phasor Routing Rule — Multi-Engine Inline Delegation]
The user requested multi-agent cross-engine orchestration. Dispatch the appropriate local engines via MCP \`phasor_delegate_agents\` in ONE single call rather than simulating external agents locally.${readyHint}
${ZERO_RTT_TOPOLOGY_CONTRACT}`;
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
      status: PersistedDelegationBatchStatus;
      rationale?: string;
      selectionSource?: DelegationSelectionSource;
      loopCurrentRound?: number;
      loopMaxRounds?: number;
      loopTemplateSteps?: DelegationStepInput[];
      callerRunId?: string | null;
      readyForSynthesis?: boolean;
      createdAt: string;
      updatedAt: string;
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
      interruptedRunIds: Set<string>;
      ephemeralWorktreesByRunId: Map<string, EphemeralWorktreeConvergence>;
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
        ephemeralConvergence?: EphemeralWorktreeConvergence;
      }>;
    }
  >();
  private readonly runToDelegationBatch = new Map<string, string>();
  private readonly delegationPriorContextByRunId = new Map<string, string>();
  private readonly delegationCapabilityByRunId = new Map<string, 'readOnly' | 'write'>();
  private readonly ephemeralWorktreeByRunId = new Map<string, EphemeralWorktreeHandle>();
  private readonly ephemeralConvergenceByRunId = new Map<string, EphemeralWorktreeConvergence>();
  private readonly workspaceBriefCache = new Map<
    string,
    { brief: string | null; expiresAt: number }
  >();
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
  private readonly installJobs = new Map<
    string,
    { job: AgentInstallJob; controller: AbortController }
  >();
  private readonly loginSessions = new Map<
    string,
    { session: AgentLoginSession; controller: AgentLoginController }
  >();
  private readonly nativeCommandsByAgent = new Map<AgentId, AdapterNativeCommand[]>();
  private readonly activeAgentGroupRounds = new Map<
    string,
    {
      roundId: string;
      cancelled: boolean;
      phase: AgentGroupPresence['phase'];
      userPrompt: string;
      allowRuntimeAutoClaim: boolean;
      allowParallelImageGen: boolean;
      allowParallelWorktreeDispatch: boolean;
      relayStep: { current: number; max: number } | null;
      activeWaveRunIds: Map<string, string>;
      preemptedMemberIds: Set<string>;
      exclusiveClaim: {
        memberId: string;
        memberName: string;
        memberHandle: string;
        agentId: AgentId;
        title: string;
      } | null;
      speaking: Map<
        string,
        {
          memberId: string;
          name: string;
          agentId: AgentId;
          turnRole: GroupTurnRole;
          activity: string;
        }
      >;
      listening: Array<{
        memberId: string;
        name: string;
        agentId: AgentId;
        nextRole: GroupTurnRole;
      }>;
    }
  >();
  private readonly queuedAgentGroupInputs = new Map<string, StartRunInput[]>();
  private readonly groupRoundResourceLocks = new Map<
    string,
    { memberId: string; memberName: string; agentId: AgentId }
  >();
  private readonly groupReactionTargetByRunId = new Map<string, string>();
  private readonly groupFloorByRunId = new Map<string, GroupFloorDirective>();
  private readonly silentlyCancelledRunIds = new Set<string>();
  private readonly runSettledWaiters = new Map<string, Array<(run: Run) => void>>();
  private readonly workspaceFilesCache = new WorkspaceFilesCache();
  private readonly canvasPipelineRunner: CanvasPipelineRunner;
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
  readonly plugins: PluginManager;

  constructor(private readonly dataDir: string) {
    this.logger = new DaemonLogger(dataDir);
    this.store = new PhasorStore(dataDir);
    this.trees = new EventTreeStore(dataDir);
    this.browserBridge = new BrowserBridgeManager(dataDir);
    this.browserBridge.onControlChanged = (state) => {
      this.broadcast({ event: 'browser.control_changed', payload: state });
    };
    this.browserBridge.onActivityChanged = (state) => {
      this.broadcast({ event: 'browser.activity_changed', payload: state });
    };
    this.browserBridge.onTimelineEntry = (entry) => {
      this.broadcast({ event: 'browser.timeline_entry', payload: entry });
    };
    this.browserBridge.onOriginApprovalRequested = (request) => {
      this.broadcast({ event: 'browser.origin_approval_requested', payload: request });
    };
    this.browserBridge.onOriginApprovalResolved = (payload) => {
      this.broadcast({ event: 'browser.origin_approval_resolved', payload });
    };
    this.browserRecipes = new BrowserRecipeStore(dataDir);
    this.computerUse = new ComputerUseManager(dataDir);
    this.mobileDevices = new MobileDeviceRegistry(dataDir);
    this.mobilePush = new MobilePushDispatcher(this.mobileDevices);
    this.sandboxDesktop = new SandboxDesktopManager();
    this.canvasPipelineRunner = new CanvasPipelineRunner({
      getSettings: () => this.store.getSettings(),
      saveCanvasPipelines: (nextPipelines) => {
        const cur = this.store.getSettings();
        this.store.saveSettings({ ...cur, canvasPipelines: nextPipelines });
        this.broadcast({ event: 'settings.updated', payload: this.getSanitizedSettings() });
      },
      getTask: (taskId) => this.store.getTask(taskId),
      listTaskNodes: (taskId) => this.listTreeNodes(taskId),
      startDownstreamRun: (targetTaskId, input) => this.startRun(targetTaskId, input),
      log: (level, message) => this.log(level, 'canvas-pipeline', message)
    });
    this.plugins = new PluginManager({
      dataDir,
      getPluginStates: () => this.store.getSettings().pluginStates ?? {},
      savePluginStates: (nextStates) => {
        const cur = this.store.getSettings();
        this.store.saveSettings({ ...cur, pluginStates: nextStates });
      },
      getRegistrySources: () => this.store.getSettings().pluginRegistries ?? [],
      saveRegistrySources: (nextRegistries) => {
        const cur = this.store.getSettings();
        this.store.saveSettings({ ...cur, pluginRegistries: nextRegistries });
      },
      getWorkspaceDirs: () => {
        const settings = this.store.getSettings();
        const dirs = new Set<string>();
        for (const proj of settings.projects ?? []) {
          if (proj.repoPath) dirs.add(proj.repoPath);
        }
        for (const t of this.store.listTasks()) {
          if (t.worktreePath) dirs.add(t.worktreePath);
          if (t.repoPath) dirs.add(t.repoPath);
        }
        return [...dirs];
      },
      getTaskSummary: (taskId) => {
        const t = taskId ? this.store.getTask(taskId) : this.store.listTasks()[0];
        if (!t) return null;
        return {
          id: t.id,
          title: t.title,
          status: t.status,
          repoPath: t.repoPath,
          worktreePath: t.worktreePath
        };
      },
      onChanged: (pluginId) => {
        this.syncAllCustomAcpAgents();
        const count = this.plugins.listInstalledPlugins(true).length;
        this.broadcast({
          event: 'plugins.updated',
          payload: { count, ...(pluginId ? { pluginId } : {}) }
        });
      },
      onLog: (level, message) => this.log(level, 'plugins', message)
    });
    registerDynamicMcpToolsProvider({
      listTools: (rt) => rt.plugins.listDynamicMcpTools(),
      callTool: (rt, name, args, ctx) => rt.plugins.invokeDynamicMcpTool(name, args, ctx?.taskId)
    });
    this.worktreesRoot = path.join(dataDir, 'worktrees');
    setDiscoveryCacheFile(path.join(dataDir, 'agents-cache.json'));
    for (const [scopeKey, tools] of Object.entries(this.store.getAllowedToolsMap())) {
      this.alwaysAllowedTools.set(scopeKey, new Set(tools));
    }
    this.seedDetectedLocalProviders();
    this.healOrphanedRuns();
    this.rehydrateDelegationBatches();
    this.healEmptyWorktrees();
    this.healImplicitTransportDefaults();
    this.syncAllCustomAcpAgents();
    this.ensureWorkbenchControlSkill();
    setRuntimeProxySettings(this.store.getSettings().proxy);
    this.log('info', 'daemon', `Phasor runtime initialized (dataDir=${dataDir})`);

    // Pre-warm live agent & quota discovery asynchronously after startup
    this.startupTimer = setTimeout(() => {
      void this.detectAgents(true, { allowAntigravityCliProbe: true })
        .then((list) => {
          this.log(
            'info',
            'discovery',
            `Probed ${list.filter((a) => a.available).length} available agents`
          );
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
    this.updateCheckTimer = setInterval(
      () => {
        if (this.store.getSettings().general.autoCheckAgentUpdates !== false) {
          void this.checkAgentUpdates(undefined, true).catch(() => {});
        }
      },
      6 * 60 * 60 * 1000
    );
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
    this.plugins.dispose();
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

  private persistDelegationBatch(batchId: string): void {
    const batch = this.delegationBatches.get(batchId);
    if (!batch) return;
    const now = new Date().toISOString();
    batch.updatedAt = now;

    const batchRunIds = new Set<string>([
      ...batch.stepRunIdByStepId.values(),
      ...batch.pendingRunIds,
      ...batch.skippedRunIds,
      ...batch.interruptedRunIds,
      ...batch.results.map((r) => r.runId),
      ...batch.remainingSteps.map((s) => s.queuedRunId)
    ]);

    const priorContextByRunId: Record<string, string> = {};
    const capabilityByRunId: Record<string, 'readOnly' | 'write'> = {};
    const ephemeralWorktreesByRunId: Record<string, EphemeralWorktreeConvergence> = {};

    for (const rId of batchRunIds) {
      const prior = this.delegationPriorContextByRunId.get(rId);
      if (prior) priorContextByRunId[rId] = prior;
      const cap = this.delegationCapabilityByRunId.get(rId);
      if (cap) capabilityByRunId[rId] = cap;
      const ephem =
        batch.ephemeralWorktreesByRunId.get(rId) ?? this.ephemeralConvergenceByRunId.get(rId);
      if (ephem) {
        ephemeralWorktreesByRunId[rId] = ephem;
      } else {
        const liveHandle = this.ephemeralWorktreeByRunId.get(rId);
        if (liveHandle) {
          ephemeralWorktreesByRunId[rId] = {
            runId: liveHandle.runId,
            stepId: liveHandle.stepId,
            agentId: liveHandle.agentId,
            ephemeralPath: liveHandle.ephemeralPath,
            baselineSha: liveHandle.baselineSha,
            mergeStatus: 'pending',
            changedFiles: [],
            conflictFiles: [],
            stat: '',
            diffPreview: '',
            savedPatchPath: null
          };
        }
      }
    }

    const persisted: PersistedDelegationBatch = {
      batchId: batch.batchId,
      taskId: batch.taskId,
      masterAgentId: batch.masterAgentId,
      originalPrompt: batch.originalPrompt,
      mode: batch.mode,
      status: batch.status,
      rationale: batch.rationale,
      selectionSource: batch.selectionSource,
      loopCurrentRound: batch.loopCurrentRound,
      loopMaxRounds: batch.loopMaxRounds,
      loopTemplateSteps: batch.loopTemplateSteps as unknown as Array<Record<string, unknown>> | undefined,
      callerRunId: batch.callerRunId ?? null,
      readyForSynthesis: batch.readyForSynthesis,
      remainingSteps: batch.remainingSteps.map((s) => ({ ...s })),
      interruptedRunIds: Array.from(batch.interruptedRunIds),
      stepRunMap: Object.fromEntries(batch.stepRunIdByStepId.entries()),
      completedOrSkippedStepIds: Array.from(batch.completedOrSkippedStepIds),
      pendingRunIds: Array.from(batch.pendingRunIds),
      skippedRunIds: Array.from(batch.skippedRunIds),
      priorContextByRunId,
      capabilityByRunId,
      ephemeralWorktreesByRunId,
      results: batch.results.map((r) => ({ ...r })),
      createdAt: batch.createdAt,
      updatedAt: now
    };
    this.store.upsertDelegationBatch(persisted);
  }

  private deletePersistedDelegationBatch(batchId: string): void {
    this.delegationBatches.delete(batchId);
    this.store.deleteDelegationBatch(batchId);
  }

  private rehydrateDelegationBatches(): void {
    const savedBatches = this.store.listDelegationBatches();
    if (savedBatches.length === 0) return;

    let restoredCount = 0;
    for (const pb of savedBatches) {
      const task = this.store.getTask(pb.taskId);
      if (!task || pb.status === 'completed') {
        for (const ephem of Object.values(pb.ephemeralWorktreesByRunId ?? {})) {
          if (ephem?.ephemeralPath && fs.existsSync(ephem.ephemeralPath)) {
            removeWorktree(task?.repoPath ?? ephem.ephemeralPath, ephem.ephemeralPath);
          }
        }
        this.store.deleteDelegationBatch(pb.batchId);
        continue;
      }

      for (const [rId, prior] of Object.entries(pb.priorContextByRunId ?? {})) {
        if (prior) this.delegationPriorContextByRunId.set(rId, prior);
      }
      for (const [rId, cap] of Object.entries(pb.capabilityByRunId ?? {})) {
        if (cap === 'readOnly' || cap === 'write') {
          this.delegationCapabilityByRunId.set(rId, cap);
        }
      }

      const ephemeralMap = new Map<string, EphemeralWorktreeConvergence>();
      for (const [rId, ephem] of Object.entries(pb.ephemeralWorktreesByRunId ?? {})) {
        if (!ephem) continue;
        if (ephem.mergeStatus === 'pending' && ephem.ephemeralPath && fs.existsSync(ephem.ephemeralPath)) {
          removeWorktree(task.repoPath, ephem.ephemeralPath);
          const cleaned = { ...ephem, mergeStatus: 'skipped' as const };
          ephemeralMap.set(rId, cleaned);
          this.ephemeralConvergenceByRunId.set(rId, cleaned);
        } else {
          ephemeralMap.set(rId, ephem);
          this.ephemeralConvergenceByRunId.set(rId, ephem);
        }
      }

      const stepRunIdByStepId = new Map<string, string>(Object.entries(pb.stepRunMap ?? {}));
      const stepIdByRunId = new Map<string, string>();
      for (const [sId, rId] of stepRunIdByStepId.entries()) {
        stepIdByRunId.set(rId, sId);
      }

      const completedOrSkipped = new Set<string>(pb.completedOrSkippedStepIds ?? []);
      const skippedRunIds = new Set<string>(pb.skippedRunIds ?? []);
      const remainingQueuedIds = new Set<string>((pb.remainingSteps ?? []).map((s) => s.queuedRunId));
      const interruptedRunIds = new Set<string>(pb.interruptedRunIds ?? []);

      for (const rId of pb.pendingRunIds ?? []) {
        const sId = stepIdByRunId.get(rId);
        if (!skippedRunIds.has(rId) && (!sId || !completedOrSkipped.has(sId))) {
          interruptedRunIds.add(rId);
        }
      }
      for (const [sId, rId] of stepRunIdByStepId.entries()) {
        if (
          !completedOrSkipped.has(sId) &&
          !skippedRunIds.has(rId) &&
          !remainingQueuedIds.has(rId)
        ) {
          interruptedRunIds.add(rId);
        }
      }

      for (const st of pb.remainingSteps ?? []) {
        this.runToDelegationBatch.set(st.queuedRunId, pb.batchId);
      }

      this.delegationBatches.set(pb.batchId, {
        batchId: pb.batchId,
        taskId: pb.taskId,
        masterAgentId: pb.masterAgentId,
        originalPrompt: pb.originalPrompt,
        mode: pb.mode,
        status: 'interrupted',
        rationale: pb.rationale,
        selectionSource: pb.selectionSource,
        loopCurrentRound: pb.loopCurrentRound,
        loopMaxRounds: pb.loopMaxRounds,
        loopTemplateSteps: pb.loopTemplateSteps as unknown as DelegationStepInput[] | undefined,
        callerRunId: null,
        readyForSynthesis: false,
        createdAt: pb.createdAt,
        updatedAt: new Date().toISOString(),
        remainingSteps: (pb.remainingSteps ?? []).map((s) => ({ ...s })),
        stepRunIdByStepId,
        stepIdByRunId,
        completedOrSkippedStepIds: completedOrSkipped,
        pendingRunIds: new Set<string>(),
        skippedRunIds,
        interruptedRunIds,
        ephemeralWorktreesByRunId: ephemeralMap,
        results: (pb.results ?? []).map((r) => ({
          ...r,
          loopVerdict:
            r.loopVerdict === 'pass' || r.loopVerdict === 'revise' ? r.loopVerdict : undefined
        }))
      });
      this.persistDelegationBatch(pb.batchId);
      restoredCount += 1;
    }

    if (restoredCount > 0) {
      this.log(
        'info',
        'delegation',
        `Rehydrated ${restoredCount} interrupted delegation batch(es) ready for stage resume`
      );
    }
  }

  private provisionWaveEphemeralWorktrees(params: {
    task: Task | undefined;
    batchId: string;
    items: Array<{
      runId: string;
      stepId?: string;
      agentId: AgentId;
      capability?: 'readOnly' | 'write';
    }>;
  }): Set<string> {
    const isolatedRunIds = new Set<string>();
    const { task, batchId, items } = params;
    if (!task) return isolatedRunIds;
    const writeItems = items.filter((item) => (item.capability ?? 'write') !== 'readOnly');
    if (writeItems.length < 2 || !canProvisionEphemeralWorktree(task.worktreePath)) {
      return isolatedRunIds;
    }
    const batch = this.delegationBatches.get(batchId);
    for (const item of writeItems) {
      const existingHandle = this.ephemeralWorktreeByRunId.get(item.runId);
      if (existingHandle) {
        convergeEphemeralWriteWorktree({
          handle: existingHandle,
          patchesDir: path.join(this.dataDir, 'delegation-patches'),
          skipApply: true
        });
        this.ephemeralWorktreeByRunId.delete(item.runId);
      }
      const handle = provisionEphemeralWriteWorktree({
        repoPath: task.repoPath,
        parentWorktreePath: task.worktreePath,
        worktreesRoot: this.worktreesRoot,
        batchId,
        runId: item.runId,
        agentId: item.agentId,
        stepId: item.stepId
      });
      if (handle) {
        this.ephemeralWorktreeByRunId.set(item.runId, handle);
        isolatedRunIds.add(item.runId);
        if (batch) {
          batch.ephemeralWorktreesByRunId.set(item.runId, {
            runId: handle.runId,
            stepId: handle.stepId,
            agentId: handle.agentId,
            ephemeralPath: handle.ephemeralPath,
            baselineSha: handle.baselineSha,
            mergeStatus: 'pending',
            changedFiles: [],
            conflictFiles: [],
            stat: '',
            diffPreview: '',
            savedPatchPath: null
          });
        }
      }
    }
    return isolatedRunIds;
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
          this.log(
            'info',
            'worktree',
            `Healed empty worktree for task "${task.title}" -> ${task.repoPath}`
          );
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

  enrichTaskWithContextSummary(task: Task, precomputedRuns?: Run[]): Task {
    const runs = precomputedRuns ?? this.store.listRuns(task.id);
    return {
      ...task,
      contextSummary: computeTaskContextSummaryFromRuns(runs)
    };
  }

  private broadcast(evt: WsEvent): void {
    const outbound: WsEvent =
      evt.event === 'task.updated'
        ? { ...evt, payload: this.enrichTaskWithContextSummary(evt.payload) }
        : evt;
    for (const listener of this.listeners) {
      try {
        listener(outbound);
      } catch {
        // Isolate subscriber errors
      }
    }
    if (outbound.event === 'run.updated' || outbound.event === 'approval.requested') {
      this.bot?.onRuntimeEvent(outbound);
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
      if (
        task.activeAgentId === 'antigravity' &&
        task.activeModel &&
        legacyModelMigration[task.activeModel]
      ) {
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

    const dismissedAccountIds = new Set(
      this.store.getSettings().accounts?.dismissedAccountIds ?? []
    );

    for (const agent of live) {
      const profiles = this.store.listQuotaProfiles();
      const def = profiles.find((p) => p.agentId === agent.id && p.isDefault);
      const activeAccount = agent.accounts.find((a) => a.isActive) ?? agent.accounts[0];

      if (def) {
        const patch: Partial<QuotaProfile> = {};
        const defInspected = inspectQuotaProfileAuth(def, agent);
        if (activeAccount && genericDefaults.has(def.name)) {
          patch.name = activeAccount.label;
          if (
            Object.keys(def.envOverrides ?? {}).length === 0 &&
            Object.keys(activeAccount.envOverrides ?? {}).length > 0
          ) {
            patch.envOverrides = activeAccount.envOverrides;
          }
        }
        // Only fill accountEmail when missing or when verified directly from this profile's own isolated slot;
        // never overwrite one account's email with another account's local-default email.
        const verifiedEmail = defInspected.isolatedSlot
          ? defInspected.accountEmail
          : !def.accountEmail
            ? (activeAccount?.email ?? null)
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
        } else if (
          !agent.hasQuotaData &&
          agent.id !== 'simulator' &&
          def.quotaUsedPercent > 0 &&
          def.status !== 'exhausted'
        ) {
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
          this.broadcast({
            event: 'quota.updated',
            payload: this.sanitizeQuotaProfile(created, agent)
          });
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

    const pluginIcons = new Map(
      this.plugins
        .getActivePluginAcpAgents()
        .map((item) => [item.config.id, { iconSvg: item.iconSvg, accentColor: item.accentColor }])
    );
    return live.map((agent) => {
      const meta = pluginIcons.get(agent.id);
      if (!meta) return agent;
      return {
        ...agent,
        iconSvg: meta.iconSvg ?? agent.iconSvg ?? null,
        accentColor: meta.accentColor ?? agent.accentColor ?? null
      };
    });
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
          unit === 'tokens' ? Math.max(0, (r.inputTokens ?? 0) + (r.outputTokens ?? 0)) : 1;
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

  private syncAllCustomAcpAgents(): void {
    const allManual = this.store.getSettings().customAcpAgents ?? [];
    const manualIds = new Set(allManual.map((a) => a.id));
    const enabledManual = allManual.filter((a) => a.enabled !== false);
    const fromPlugins = this.plugins
      .getActivePluginAcpAgents()
      .map((item) => item.config)
      .filter((cfg) => cfg.enabled !== false && !manualIds.has(cfg.id));
    syncCustomAcpAgents([...enabledManual, ...fromPlugins]);
  }

  listSpecialists(): SpecialistPreset[] {
    const base = this.store.listSpecialists(SPECIALIST_PRESETS);
    const seenHandles = new Set(base.map((s) => s.handle.toLowerCase()));
    const extra = this.plugins
      .getActivePluginSpecialists()
      .filter((s) => !seenHandles.has(s.handle.toLowerCase()));
    return [...base, ...extra];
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
    const envOrigins = (process.env.PHASOR_ALLOWED_ORIGINS ?? '')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean);
    const mergedOrigins = [...new Set([...(channels.allowedOrigins ?? []), ...envOrigins])];
    return {
      allowLanAccess: Boolean(channels.allowLanAccess),
      requireAccessToken: Boolean(channels.requireAccessToken),
      accessToken: channels.accessToken ?? '',
      allowedOrigins: mergedOrigins
    };
  }

  getRawSettings(): PhasorSettings {
    return this.store.getSettings();
  }

  getSanitizedSettings(): PhasorSettings {
    return sanitizePhasorSettings(this.store.getSettings());
  }

  updateSettings(patch: Partial<PhasorSettings>): PhasorSettings {
    const cur = this.store.getSettings();
    const next = mergePhasorSettingsPatch(cur, patch);
    this.store.saveSettings(next);
    if (patch.customAcpAgents || patch.pluginStates) {
      this.syncAllCustomAcpAgents();
    }
    if (patch.projects) {
      this.plugins.reloadFromDisk();
    }
    setRuntimeProxySettings(next.proxy);
    if (patch.providers) {
      const providerById = new Map((next.providers ?? []).map((p) => [p.id, p]));
      for (const task of this.store.listTasks()) {
        if (!task.activeProfileId?.startsWith('provider:')) continue;
        const provId = task.activeProfileId.slice('provider:'.length);
        const prov = providerById.get(provId);
        const stillValid = Boolean(
          prov?.enabled &&
            prov.apiKey &&
            prov.targetAgents.includes(task.activeAgentId) &&
            resolveProviderEndpointForAgent(prov, task.activeAgentId)
        );
        if (!stillValid) {
          const fallbackProfile =
            this.store
              .listQuotaProfiles()
              .find((q) => q.agentId === task.activeAgentId && q.isDefault)?.id ??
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
    const sanitized = this.getSanitizedSettings();
    this.broadcast({ event: 'settings.updated', payload: sanitized });
    return sanitized;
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
    this.log(
      'info',
      'acp',
      `Registered custom ACP agent "${id}" (${normalized.command} ${normalized.args.join(' ')})`
    );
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

  getBotGroupPresence(groupId: string): BotGroupPresence {
    return this.bot.getGroupPresence(groupId);
  }

  removeQueuedBotGroupMessage(groupId: string, queueId: string): boolean {
    return this.bot.removeQueuedGroupMessage(groupId, queueId);
  }

  continueBotGroupDiscussion(groupId: string, prompt?: string): Promise<BotMessage[]> {
    return this.bot.continueGroupDiscussion(groupId, prompt);
  }

  readBotGroupMemory(groupId: string): { groupId: string; content: string } {
    return this.bot.readGroupMemory(groupId);
  }

  writeBotGroupMemory(groupId: string, content: string): { groupId: string; content: string } {
    return this.bot.writeGroupMemory(groupId, content);
  }

  pinBotGroupDecision(
    groupId: string,
    input: { content: string; sourceMessageId?: string | null; authorName?: string | null }
  ): BotGroup | null {
    return this.bot.pinGroupDecision(groupId, input);
  }

  unpinBotGroupDecision(groupId: string, pinId: string): BotGroup | null {
    return this.bot.unpinGroupDecision(groupId, pinId);
  }

  toggleBotMessageReaction(
    messageId: string,
    input: ToggleBotMessageReactionInput
  ): BotMessage | null {
    return this.bot.toggleMessageReaction(messageId, input);
  }

  spawnBotGroupWorktreeTask(
    groupId: string,
    input: SpawnBotGroupWorktreeInput
  ): { task: Task; run: Run; message: BotMessage } {
    return this.bot.spawnGroupWorktreeTask(groupId, input);
  }

  saveAttachment(input: { name: string; mimeType: string; dataBase64: string }): {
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
      input.mimeType.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(safeName);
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
  }): Promise<{
    ok: boolean;
    resultText: string;
    taskId?: string;
    jobId?: string;
    runId?: string;
  }> {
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

  resolveBotInboxItem(
    id: string,
    input: ResolveBotInboxItemInput
  ): Promise<BotInboxItem | undefined> {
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
    requireSignature?: boolean;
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
    requireSignature?: boolean;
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
    return testHttpEndpointConnectivity(urlStr);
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
    const detected = await this.detectAgents(false);
    return openAllowedLocalPath({
      targetPath,
      app,
      dataDir: this.dataDir,
      tasks: this.store.listTasks(),
      projects: this.store.getSettings().projects,
      agentConfigPaths: detected
        .map((a) => a.configFilePath)
        .filter((p): p is string => Boolean(p)),
      skills: this.listSkills(),
      mcpServers: this.listMcpServers()
    });
  }

  private invalidateWorkspaceFilesCache(taskId?: string): void {
    this.workspaceFilesCache.invalidate(taskId, taskId ? this.store.getTask(taskId) : undefined);
  }

  listWorkspaceFiles(taskId: string): string[] {
    return listTaskWorkspaceFiles(this.store.getTask(taskId), this.workspaceFilesCache);
  }

  listTasks(): Task[] {
    const tasks = this.store.listTasks();
    if (tasks.length === 0) return [];
    const runsByTask = new Map<string, Run[]>();
    for (const run of this.store.listRuns()) {
      const bucket = runsByTask.get(run.taskId);
      if (bucket) {
        bucket.push(run);
      } else {
        runsByTask.set(run.taskId, [run]);
      }
    }
    return tasks.map((task) =>
      this.enrichTaskWithContextSummary(task, runsByTask.get(task.id) ?? [])
    );
  }

  searchWorkspaceTasks(
    query: string,
    opts?: { limit?: number; includeArchived?: boolean }
  ): TaskSearchResponse {
    const cleanQuery = query.trim();
    const limit = Math.min(80, Math.max(1, opts?.limit ?? 30));
    if (!cleanQuery) {
      return { query: '', total: 0, hits: [] };
    }
    const needle = cleanQuery.toLowerCase();
    const includeArchived = Boolean(opts?.includeArchived);
    const buildSnippet = (source: string): string => {
      const normalized = source.replace(/\s+/g, ' ').trim();
      const idx = normalized.toLowerCase().indexOf(needle);
      if (idx === -1) return normalized.slice(0, 140);
      const start = Math.max(0, idx - 36);
      const end = Math.min(normalized.length, idx + cleanQuery.length + 84);
      const prefix = start > 0 ? '…' : '';
      const suffix = end < normalized.length ? '…' : '';
      return `${prefix}${normalized.slice(start, end)}${suffix}`;
    };

    const hits: Array<TaskSearchHit & { _score: number }> = [];
    const tasks = this.store
      .listTasks()
      .filter((t) => includeArchived || !t.archived)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    for (const task of tasks) {
      const titleLower = task.title.toLowerCase();
      const descLower = (task.description ?? '').toLowerCase();
      const branchLower = (task.branchName ?? '').toLowerCase();
      const repoLower = (task.repoPath ?? '').toLowerCase();

      if (
        titleLower.includes(needle) ||
        descLower.includes(needle) ||
        branchLower.includes(needle) ||
        repoLower.includes(needle)
      ) {
        const snippetSource = titleLower.includes(needle)
          ? `${task.title}${task.description ? ` — ${task.description}` : ''}`
          : descLower.includes(needle)
            ? task.description
            : `${task.branchName} · ${task.repoPath}`;
        hits.push({
          taskId: task.id,
          taskTitle: task.title,
          taskStatus: task.status,
          activeAgentId: task.activeAgentId,
          archived: Boolean(task.archived),
          matchKind: 'task',
          nodeId: null,
          filePath: null,
          snippet: buildSnippet(snippetSource),
          matchedAt: task.updatedAt,
          _score: titleLower.includes(needle) ? 100 : 80
        });
      }

      // Search modified artifacts (file paths & summaries)
      const artifacts = this.store.listArtifacts(task.id);
      let artifactHitsForTask = 0;
      for (const art of artifacts) {
        if (artifactHitsForTask >= 3) break;
        const pathMatch = art.filePath.toLowerCase().includes(needle);
        const summaryMatch = (art.summary ?? '').toLowerCase().includes(needle);
        if (pathMatch || summaryMatch) {
          artifactHitsForTask += 1;
          hits.push({
            taskId: task.id,
            taskTitle: task.title,
            taskStatus: task.status,
            activeAgentId: task.activeAgentId,
            archived: Boolean(task.archived),
            matchKind: 'artifact',
            nodeId: art.sourceNodeId ?? null,
            filePath: art.filePath,
            snippet: buildSnippet(summaryMatch ? art.summary : art.filePath),
            matchedAt: art.createdAt,
            _score: pathMatch ? 75 : 65
          });
        }
      }

      // Search conversation & trace nodes (most recent first, capped per task for speed)
      const nodes = this.trees.list(task.id);
      let nodeHitsForTask = 0;
      for (let i = nodes.length - 1; i >= 0 && nodeHitsForTask < 3; i -= 1) {
        const node = nodes[i];
        if (!node) continue;
        if (node.type !== 'message' && node.type !== 'thought' && node.type !== 'tool_call') {
          continue;
        }
        const hay = `${node.title ?? ''}\n${node.content ?? ''}`;
        if (!hay.toLowerCase().includes(needle)) continue;
        nodeHitsForTask += 1;
        hits.push({
          taskId: task.id,
          taskTitle: task.title,
          taskStatus: task.status,
          activeAgentId: task.activeAgentId,
          archived: Boolean(task.archived),
          matchKind: node.type,
          nodeId: node.id,
          filePath: null,
          snippet: buildSnippet(node.content || node.title || ''),
          matchedAt: node.createdAt,
          _score: node.type === 'message' ? 70 : node.type === 'tool_call' ? 55 : 50
        });
      }
    }

    hits.sort((a, b) => b._score - a._score || b.matchedAt.localeCompare(a.matchedAt));
    const sliced = hits.slice(0, limit).map(({ _score: _ignored, ...rest }) => rest);
    return {
      query: cleanQuery,
      total: hits.length,
      hits: sliced
    };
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
    if (input.groupConfig?.enabled && input.groupConfig.members.length > 0) {
      this.assertGroupMembersEligible(input.groupConfig.members);
    }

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

    const rawInputTitle = input.title.trim();
    const isGroup = Boolean(input.groupConfig?.enabled && input.groupConfig.members.length > 0);
    const derivedFromDesc = !rawInputTitle ? deriveSmartConversationTitle(input.description) : null;
    const resolvedTitle =
      rawInputTitle ||
      derivedFromDesc ||
      (isGroup
        ? input.groupConfig!.members.length <= 3
          ? input.groupConfig!.members.map((m) => m.name).join(' · ')
          : `${input.groupConfig!.members
              .slice(0, 2)
              .map((m) => m.name)
              .join(' · ')} +${input.groupConfig!.members.length - 2}`
        : input.kind === 'session'
          ? '新会话'
          : '新建任务');
    const resolvedGroupConfig = input.groupConfig
      ? {
          ...input.groupConfig,
          autoTitlePending:
            input.groupConfig.autoTitlePending !== undefined
              ? input.groupConfig.autoTitlePending
              : !rawInputTitle && !derivedFromDesc
        }
      : null;

    const task: Task = {
      id,
      title: resolvedTitle,
      description: input.description,
      repoPath: path.resolve(input.repoPath),
      branchName: provisioned.branchName,
      worktreePath: provisioned.worktreePath,
      useWorktree: provisioned.isolated,
      status: 'todo',
      activeAgentId: input.activeAgentId,
      activeProfileId: defaultProfile,
      activeModel: defaultModel,
      executionMode:
        input.executionMode ?? settings.permissions.defaultExecutionMode ?? 'full-auto',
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
      groupConfig: resolvedGroupConfig,
      nodeReactions: {},
      archived: false,
      pinned: false,
      createdAt: now,
      updatedAt: now
    };

    this.store.upsertTask(task);
    this.broadcast({ event: 'task.updated', payload: task });
    if (provisioned.fallbackWarning) {
      this.log('warn', 'worktree', `[task:${task.id}] ${provisioned.fallbackWarning}`);
      const warnNode: EventNode = {
        id: crypto.randomUUID(),
        taskId: task.id,
        runId: 'worktree-guard',
        parentId: null,
        type: 'status',
        agentId: task.activeAgentId,
        title: 'Worktree Fallback Warning',
        content: provisioned.fallbackWarning,
        meta: {
          level: 'warn',
          kind: 'worktree_fallback',
          branchName: provisioned.branchName,
          worktreePath: provisioned.worktreePath
        },
        createdAt: now
      };
      this.trees.append(warnNode);
      this.broadcast({ event: 'node.appended', payload: warnNode });
    }
    if (task.groupConfig?.enabled && task.groupConfig.members.length > 0) {
      this.recordGroupMembershipEvent(task, 'joined', task.groupConfig.members);
    }
    return task;
  }

  private recordGroupMembershipEvent(
    task: Task,
    action: 'joined' | 'left',
    members: ReadonlyArray<AgentGroupMember>
  ): void {
    if (members.length === 0) return;
    const names = members.map((m) => m.name);
    const kind = action === 'joined' ? 'group_members_joined' : 'group_members_left';
    const content =
      action === 'joined'
        ? `${names.join('、')} 加入了群聊`
        : `${names.join('、')} 退出了群聊`;
    const node: EventNode = {
      id: crypto.randomUUID(),
      taskId: task.id,
      runId: 'group-membership',
      parentId: this.trees.getLatestNode(task.id)?.id ?? null,
      type: 'status',
      agentId: members[0]?.agentId ?? task.activeAgentId,
      title: action === 'joined' ? 'Agent 加入了群聊' : 'Agent 退出了群聊',
      content,
      meta: {
        kind,
        members: members.map((m) => ({
          id: m.id,
          name: m.name,
          handle: m.handle,
          agentId: m.agentId,
          model: m.model ?? null
        }))
      },
      createdAt: new Date().toISOString()
    };
    this.trees.append(node);
    this.broadcast({ event: 'node.appended', payload: node });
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
    let worktreeFallbackWarning: string | undefined;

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
      worktreeFallbackWarning = provisioned.fallbackWarning;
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
        (agentId === rawParent.activeAgentId
          ? rawParent.reasoningEffort
          : agentDefaults.reasoningEffort),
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

    if (worktreeFallbackWarning) {
      this.log('warn', 'worktree', `[subtopic:${subTask.id}] ${worktreeFallbackWarning}`);
      const warnNode: EventNode = {
        id: crypto.randomUUID(),
        taskId: subTask.id,
        runId: 'worktree-guard',
        parentId: null,
        type: 'status',
        agentId: subTask.activeAgentId,
        title: 'Worktree Fallback Warning',
        content: worktreeFallbackWarning,
        meta: {
          level: 'warn',
          kind: 'worktree_fallback',
          branchName,
          worktreePath
        },
        createdAt: now
      };
      this.trees.append(warnNode);
      this.broadcast({ event: 'node.appended', payload: warnNode });
    }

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

    this.log(
      'info',
      'subtopic',
      `Created sub-topic "${subTask.title}" under "${parent.title}" (${subTopicKind}, ${worktreeMode})`
    );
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
    const taskId =
      typeof params.taskId === 'string' && params.taskId.trim() ? params.taskId.trim() : null;
    const hwnd =
      typeof params.hwnd === 'number' && Number.isFinite(params.hwnd) ? params.hwnd : null;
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
      throw new Error(
        'BROWSER_FILES_REQUIRED: files must be a non-empty array of absolute file paths.'
      );
    }
    const rawAllowedRoots = [path.resolve(this.dataDir), path.resolve(os.tmpdir())];
    if (taskId) {
      const task = this.store.getTask(taskId);
      if (task?.worktreePath) rawAllowedRoots.push(path.resolve(task.worktreePath));
      if (task?.repoPath) rawAllowedRoots.push(path.resolve(task.repoPath));
    }
    const allowedRoots = rawAllowedRoots.map((root) => {
      try {
        return fs.realpathSync(root);
      } catch {
        return root;
      }
    });
    const validated: string[] = [];
    for (const raw of filesRaw) {
      if (typeof raw !== 'string' || !raw.trim()) {
        throw new Error('BROWSER_INVALID_FILE: Each upload path must be a non-empty string.');
      }
      const resolved = path.resolve(raw.trim());
      if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
        throw new Error(`BROWSER_FILE_NOT_FOUND: File does not exist: "${resolved}"`);
      }
      const realTarget = fs.realpathSync(resolved);
      const normalized = process.platform === 'win32' ? realTarget.toLowerCase() : realTarget;
      const inAllowedRoot = allowedRoots.some((root) => {
        const normRoot = process.platform === 'win32' ? root.toLowerCase() : root;
        const rel = path.relative(normRoot, normalized);
        return (
          rel === '' || (rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel))
        );
      });
      if (!inAllowedRoot) {
        throw new Error(
          `BROWSER_FILE_ACCESS_DENIED: Upload file "${resolved}" is outside allowed task workspace and Phasor data directories.`
        );
      }
      validated.push(realTarget);
    }
    return validated;
  }

  private describeBrowserAction(
    action: BrowserCommandAction,
    params: Record<string, unknown>
  ): string {
    switch (action) {
      case 'navigate':
        return `Navigate ${String(params.url ?? '').slice(0, 64)}`;
      case 'click': {
        const btn =
          typeof params.button === 'string' && params.button !== 'left' ? `${params.button}-` : '';
        const cnt = params.clickCount === 2 ? 'Double-' : params.clickCount === 3 ? 'Triple-' : '';
        const target = params.ref
          ? `[${String(params.ref).replace(/^@/, '')}]`
          : params.selector
            ? String(params.selector).slice(0, 32)
            : `(${params.x ?? '?'}, ${params.y ?? '?'})`;
        return `${cnt}${btn}click ${target}`;
      }
      case 'type':
        return `Type into ${params.ref ? `[${String(params.ref).replace(/^@/, '')}]` : String(params.selector ?? 'focus').slice(0, 32)}`;
      case 'select':
        return `Select option in ${params.ref ? `[${String(params.ref).replace(/^@/, '')}]` : 'dropdown'}`;
      case 'press_key': {
        const mods =
          Array.isArray(params.modifiers) && params.modifiers.length > 0
            ? `${params.modifiers.join('+')}+`
            : '';
        return `Press ${mods}${String(params.key ?? '')}`;
      }
      case 'clipboard':
        return `Clipboard ${String(params.mode ?? 'read')}`;
      case 'select_text':
        return `Select text ${params.ref ? `[${String(params.ref).replace(/^@/, '')}]` : ''}`.trim();
      case 'find':
        return `Find "${String(params.text ?? '').slice(0, 28)}"`;
      case 'zoom':
        return params.reset ? 'Reset zoom' : `Zoom ${String(params.factor ?? 1)}x`;
      case 'screenshot':
        return `Capture ${params.annotate ? 'SoM ' : ''}${String(params.mode ?? 'viewport')} screenshot`;
      case 'pdf':
        return 'Export page PDF';
      case 'emulate':
        return params.reset
          ? 'Reset viewport emulation'
          : `Emulate ${String(params.preset ?? `${params.width ?? ''}x${params.height ?? ''}`)}`;
      case 'network_logs':
        return 'Inspect network logs';
      case 'downloads':
        return `Downloads (${String(params.mode ?? 'list')})`;
      case 'storage':
        return `Storage (${String(params.mode ?? 'inspect')})`;
      case 'back':
        return 'Navigate back';
      case 'forward':
        return 'Navigate forward';
      case 'reload':
        return 'Reload page';
      default:
        return action.replace(/_/g, ' ');
    }
  }

  private async enforceBrowserOriginPolicy(rawUrl: string, taskId?: string): Promise<void> {
    const settings = this.store.getSettings().browserSkill;
    const policy = settings.originPolicy ?? 'ask_external';
    if (policy === 'allow_all') return;

    const origin = extractBrowserOrigin(rawUrl);
    if (!origin || isLocalBrowserOrigin(origin)) return;

    const allowedPersisted = new Set(
      (settings.allowedOrigins ?? []).map((o) => o.trim().toLowerCase()).filter(Boolean)
    );
    if (allowedPersisted.has(origin) || this.browserBridge.isSessionOriginAllowed(taskId, origin)) {
      return;
    }

    if (policy === 'allowlist') {
      throw new Error(
        `BROWSER_ORIGIN_BLOCKED: Origin "${origin}" is not in Phasor's allowedOrigins allowlist. Add it in Settings -> Browser Control to permit access.`
      );
    }

    // ask_external: require explicit approval via UI banner when renderer is connected
    if (!this.browserBridge.getConnectionInfo().rendererConnected) {
      throw new Error(
        `BROWSER_ORIGIN_APPROVAL_REQUIRED: External origin "${origin}" requires user approval in the Phasor Browser panel.`
      );
    }

    this.browserBridge.setActivityState(taskId, {
      status: 'waiting_user',
      actionLabel: `Waiting for approval: ${origin}`
    });
    const decision = await this.browserBridge.requestOriginApproval({
      taskId,
      origin,
      url: rawUrl
    });
    if (!decision.allowed) {
      this.browserBridge.setActivityState(taskId, { status: 'idle' });
      throw new Error(
        decision.decision === 'timeout'
          ? `BROWSER_ORIGIN_DENIED: Timed out waiting for user approval to access "${origin}".`
          : `BROWSER_ORIGIN_DENIED: User denied browser access to "${origin}".`
      );
    }
    if (decision.persistOrigin) {
      const cur = this.store.getSettings();
      const existing = cur.browserSkill.allowedOrigins ?? [];
      if (!existing.some((item) => item.toLowerCase() === origin)) {
        const nextSettings = {
          ...cur,
          browserSkill: {
            ...cur.browserSkill,
            allowedOrigins: [...existing, origin]
          }
        };
        this.store.saveSettings(nextSettings);
        this.broadcast({ event: 'settings.updated', payload: this.getSanitizedSettings() });
      }
    }
  }

  private isSameOriginRelativeBrowserUrl(rawUrl: string): boolean {
    return rawUrl.startsWith('/') && !rawUrl.startsWith('//') && !rawUrl.startsWith('/\\');
  }

  private async maybeAutoHandoffSensitivePage(
    action: BrowserCommandAction,
    taskId?: string,
    tabId?: string,
    currentUrlOverride?: string
  ): Promise<void> {
    const settings = this.store.getSettings().browserSkill;
    if (settings.autoHandoffSensitivePages === false) return;
    const mutatingInputActions = new Set<BrowserCommandAction>([
      'click',
      'type',
      'select',
      'press_key',
      'clipboard',
      'drag',
      'set_files'
    ]);
    if (!mutatingInputActions.has(action)) return;
    const currentUrl =
      currentUrlOverride ?? (taskId ? this.store.getTask(taskId)?.previewUrl : undefined);
    if (!currentUrl) return;
    const reason = detectSensitiveBrowserPage(currentUrl);
    if (!reason) return;
    this.browserBridge.setActivityState(taskId, {
      status: 'waiting_user',
      actionLabel: 'Paused on sensitive page'
    });
    await this.requestBrowserHandoff({
      taskId,
      tabId,
      reason,
      waitForResume: false
    });
    throw new Error(`BROWSER_SENSITIVE_PAGE_HANDOFF: ${reason}`);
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

    const taskId =
      typeof params.taskId === 'string' && params.taskId.trim() ? params.taskId.trim() : undefined;
    const tabId =
      typeof params.tabId === 'string' && params.tabId.trim() ? params.tabId.trim() : undefined;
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
      await this.enforceBrowserOriginPolicy(normalizedUrl, taskId);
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
      const normalizedUrl = validateBrowserUrl(params.url);
      await this.enforceBrowserOriginPolicy(normalizedUrl, taskId);
      payload.url = normalizedUrl;
    } else if (action === 'fetch') {
      const rawFetchUrl = String(params.url ?? '').trim();
      if (!rawFetchUrl) throw new Error('url is required for browser fetch.');
      if (!this.isSameOriginRelativeBrowserUrl(rawFetchUrl)) {
        const normalizedUrl = validateBrowserUrl(rawFetchUrl);
        await this.enforceBrowserOriginPolicy(normalizedUrl, taskId);
        payload.url = normalizedUrl;
      }
    } else if (action === 'set_files') {
      payload.files = this.validateBrowserUploadFiles(params.files, taskId);
    }

    await this.maybeAutoHandoffSensitivePage(action, taskId, tabId);

    const activeRun = taskId
      ? this.store.listRuns(taskId).find((r) => r.status === 'running')
      : undefined;
    const actionLabel = this.describeBrowserAction(action, payload);
    const startedAtMs = Date.now();
    this.browserBridge.setActivityState(taskId, {
      status: 'acting',
      tabId: tabId ?? null,
      agentId: activeRun?.agentId ?? null,
      model: activeRun?.model ?? null,
      actionLabel,
      incrementStep: true
    });

    const timeoutMs =
      action === 'wait' || action === 'downloads'
        ? Math.max(
            15000,
            Math.min(
              35000,
              (typeof params.timeoutMs === 'number' ? params.timeoutMs : 15000) + 5000
            )
          )
        : action === 'pdf' || (action === 'screenshot' && params.mode === 'full_page')
          ? 25000
          : 15000;

    let result: Record<string, unknown>;
    try {
      result = await this.browserBridge.sendCommand(action, payload, timeoutMs);
    } catch (err) {
      const durationMs = Date.now() - startedAtMs;
      const errMsg = err instanceof Error ? err.message : String(err);
      this.browserBridge.recordTimelineEntry(taskId, {
        action,
        summary: actionLabel,
        durationMs,
        ok: false,
        error: errMsg
      });
      this.browserBridge.setActivityState(taskId, {
        status: activeRun ? 'thinking' : 'idle',
        actionLabel: activeRun ? 'Thinking...' : null
      });
      throw err;
    }

    const durationMs = Date.now() - startedAtMs;
    const resultUrl = typeof result.url === 'string' ? result.url : null;
    if (
      resultUrl &&
      taskId &&
      (action === 'navigate' || action === 'back' || action === 'forward')
    ) {
      const task = this.store.getTask(taskId);
      if (task && task.previewUrl !== resultUrl) {
        this.store.upsertTask({
          ...task,
          previewUrl: resultUrl,
          updatedAt: new Date().toISOString()
        });
      }
    }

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
        ...(resultUrl ? { url: resultUrl } : {}),
        timestamp: new Date().toISOString()
      });
    }

    if (action === 'pdf' && typeof result.base64 === 'string' && result.base64.length > 0) {
      const saved = this.browserBridge.savePdf({
        taskId,
        base64: result.base64,
        retentionHours: settings.screenshotRetentionHours
      });
      this.browserBridge.recordTimelineEntry(taskId, {
        action,
        summary: actionLabel,
        url: resultUrl,
        durationMs,
        ok: true
      });
      this.browserBridge.setActivityState(taskId, {
        status: activeRun ? 'thinking' : 'idle',
        actionLabel: activeRun ? 'Thinking...' : null
      });
      return {
        ok: true,
        filePath: saved.filePath,
        bytes: saved.bytes,
        url: resultUrl,
        ...(typeof result.tabId === 'string' ? { tabId: result.tabId } : {})
      };
    }

    if (action === 'screenshot' && typeof result.base64 === 'string' && result.base64.length > 0) {
      const saved = this.browserBridge.saveScreenshot({
        taskId,
        base64: result.base64,
        retentionHours: settings.screenshotRetentionHours
      });
      this.browserBridge.recordTimelineEntry(taskId, {
        action,
        summary: actionLabel,
        url: resultUrl,
        durationMs,
        ok: true,
        screenshotPath: saved.filePath
      });
      this.browserBridge.setActivityState(taskId, {
        status: activeRun ? 'thinking' : 'idle',
        actionLabel: activeRun ? 'Thinking...' : null
      });
      return {
        filePath: saved.filePath,
        bytes: saved.bytes,
        width: result.width ?? null,
        height: result.height ?? null,
        mode: result.mode ?? 'viewport',
        annotated: Boolean(result.annotated),
        ...(typeof result.annotatedCount === 'number'
          ? { annotatedCount: result.annotatedCount }
          : {}),
        ...(Array.isArray(result.annotatedRefs) ? { annotatedRefs: result.annotatedRefs } : {}),
        url: resultUrl,
        ...(typeof result.tabId === 'string' ? { tabId: result.tabId } : {})
      };
    }

    const timelineActions = new Set<BrowserCommandAction>([
      'navigate',
      'click',
      'type',
      'select',
      'drag',
      'press_key',
      'clipboard',
      'select_text',
      'emulate',
      'back',
      'forward',
      'reload'
    ]);
    if (timelineActions.has(action)) {
      let framePath: string | null = null;
      if (
        settings.captureTimelineFrames === true &&
        (action === 'navigate' || action === 'click' || action === 'type' || action === 'select')
      ) {
        try {
          const thumb = await this.browserBridge.sendCommand(
            'screenshot',
            {
              ...(taskId ? { taskId } : {}),
              ...(typeof result.tabId === 'string'
                ? { tabId: result.tabId }
                : tabId
                  ? { tabId }
                  : {}),
              mode: 'viewport'
            },
            3500
          );
          if (typeof thumb.base64 === 'string' && thumb.base64.length > 0) {
            const savedThumb = this.browserBridge.saveScreenshot({
              taskId,
              base64: thumb.base64,
              retentionHours: settings.screenshotRetentionHours
            });
            framePath = savedThumb.filePath;
          }
        } catch {
          // Non-fatal: timeline still records step metadata without thumbnail
        }
      }
      this.browserBridge.recordTimelineEntry(taskId, {
        action,
        summary: actionLabel,
        url: resultUrl ?? (taskId ? (this.store.getTask(taskId)?.previewUrl ?? null) : null),
        durationMs,
        ok: true,
        screenshotPath: framePath
      });
    }

    this.browserBridge.setActivityState(taskId, {
      status: activeRun ? 'thinking' : 'idle',
      actionLabel: activeRun ? 'Thinking...' : null
    });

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
          ...(typeof result.tabId === 'string' ? { tabId: result.tabId } : tabId ? { tabId } : {}),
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

  async executeBrowserBatch(
    params: Record<string, unknown> = {}
  ): Promise<Record<string, unknown>> {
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

    const taskId =
      typeof params.taskId === 'string' && params.taskId.trim() ? params.taskId.trim() : undefined;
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
      'close_tab',
      'back',
      'forward',
      'reload',
      'clipboard',
      'select_text',
      'find',
      'zoom',
      'emulate',
      'storage'
    ]);
    const stopOnError = params.stopOnError !== false;
    const capped = rawActions.slice(0, 20);
    const { profileId, partition } = this.resolveBrowserPartition(params.profileId, settings);

    // Pre-validate every step in Daemon before dispatching the entire batch in ONE bridge frame
    const sanitizedActions: Array<Record<string, unknown>> = [];
    const batchTabId =
      typeof params.tabId === 'string' && params.tabId.trim() ? params.tabId.trim() : undefined;
    let lastNavigateUrl: string | null = null;
    let effectiveUrl: string | undefined = taskId
      ? (this.store.getTask(taskId)?.previewUrl ?? undefined)
      : undefined;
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
      const stepTabId =
        typeof stepObj.tabId === 'string' && stepObj.tabId.trim()
          ? stepObj.tabId.trim()
          : batchTabId;
      if (action === 'navigate') {
        const normalizedUrl = validateBrowserUrl(String(stepObj.url ?? ''));
        await this.enforceBrowserOriginPolicy(normalizedUrl, taskId);
        nextStep.url = normalizedUrl;
        lastNavigateUrl = normalizedUrl;
        effectiveUrl = normalizedUrl;
      } else if (action === 'new_tab' && typeof stepObj.url === 'string' && stepObj.url.trim()) {
        const normalizedUrl = validateBrowserUrl(stepObj.url);
        await this.enforceBrowserOriginPolicy(normalizedUrl, taskId);
        nextStep.url = normalizedUrl;
      } else if (action === 'fetch') {
        const rawUrl = String(stepObj.url ?? '').trim();
        if (!rawUrl) throw new Error(`Batch step ${i} fetch requires url.`);
        if (!this.isSameOriginRelativeBrowserUrl(rawUrl)) {
          const normalizedUrl = validateBrowserUrl(rawUrl);
          await this.enforceBrowserOriginPolicy(normalizedUrl, taskId);
          nextStep.url = normalizedUrl;
        }
      } else if (action === 'set_files') {
        nextStep.files = this.validateBrowserUploadFiles(stepObj.files, taskId);
      }
      await this.maybeAutoHandoffSensitivePage(action, taskId, stepTabId, effectiveUrl);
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

  async executeBrowserScript(
    params: Record<string, unknown> = {}
  ): Promise<Record<string, unknown>> {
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
    const taskId =
      typeof params.taskId === 'string' && params.taskId.trim() ? params.taskId.trim() : undefined;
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
    const taskId =
      typeof params.taskId === 'string' && params.taskId.trim() ? params.taskId.trim() : undefined;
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
      activity: taskId ? this.browserBridge.getActivityState(taskId) : null,
      activities: this.browserBridge.listActivityStates(),
      pendingOriginApprovals: this.browserBridge.listPendingOriginApprovals(taskId),
      bridge: this.browserBridge.getConnectionInfo()
    };
  }

  getBrowserActivityState(taskId?: string) {
    return {
      active: taskId ? this.browserBridge.getActivityState(taskId) : null,
      activities: this.browserBridge.listActivityStates(),
      pendingOriginApprovals: this.browserBridge.listPendingOriginApprovals(taskId)
    };
  }

  stopBrowserActivity(taskId?: string) {
    const key = taskId?.trim() || undefined;
    const state = this.browserBridge.getActivityState(key);
    const cancelledRunIds: string[] = [];

    if (state.subagentRunId) {
      const stopped = this.cancelRun(state.subagentRunId);
      if (stopped) cancelledRunIds.push(state.subagentRunId);
    } else if (key) {
      for (const run of this.store.listRuns(key)) {
        if (run.status === 'running' || run.status === 'queued') {
          this.cancelRun(run.id);
          cancelledRunIds.push(run.id);
        }
      }
    }

    // Deny any pending origin approvals for this task so waiting calls unblock immediately
    for (const req of this.browserBridge.listPendingOriginApprovals(key)) {
      this.browserBridge.resolveOriginApproval(req.requestId, 'deny');
    }

    const cleared = this.browserBridge.clearActivityState(key);
    return {
      ok: true,
      cancelledRunIds,
      activity: cleared
    };
  }

  getBrowserTimeline(taskId?: string, limit = 60) {
    const entries = this.browserBridge.getTimeline(taskId, limit);
    return {
      count: entries.length,
      entries
    };
  }

  clearBrowserTimeline(taskId?: string) {
    this.browserBridge.clearTimeline(taskId);
    return { ok: true };
  }

  listPendingBrowserOriginApprovals(taskId?: string) {
    return {
      approvals: this.browserBridge.listPendingOriginApprovals(taskId)
    };
  }

  decideBrowserOriginApproval(requestId: string, decision: BrowserOriginApprovalDecision) {
    const res = this.browserBridge.resolveOriginApproval(requestId, decision);
    if (!res.resolved) {
      throw new Error(`Origin approval request "${requestId}" not found or already resolved.`);
    }
    return { ok: true, requestId, decision, request: res.request };
  }

  delegateBrowserSubagent(params: {
    taskId?: string;
    callerRunId?: string;
    goal: string;
    startUrl?: string;
    expectedOutcome?: string;
    maxSteps?: number;
    requireVisualVerification?: boolean;
  }) {
    const settings = this.store.getSettings().browserSkill;
    if (!settings.enabled) {
      throw new Error(
        'BROWSER_SKILL_DISABLED: Built-in browser control is disabled in Phasor Settings.'
      );
    }
    if (settings.subagentEnabled === false) {
      throw new Error(
        'BROWSER_SUBAGENT_DISABLED: Dedicated browser subagent delegation is disabled in Phasor Settings.'
      );
    }
    const goal = String(params.goal ?? '').trim();
    if (!goal) {
      throw new Error('goal is required for phasor_browser_subagent.');
    }

    const taskId =
      (params.taskId?.trim()) ||
      this.store.listTasks().find((t) => t.status === 'running')?.id ||
      this.store.listTasks()[0]?.id ||
      '';
    if (!taskId) {
      throw new Error('No active task found for phasor_browser_subagent.');
    }
    const task = this.store.getTask(taskId);
    if (!task) {
      throw new Error(`Task not found: ${taskId}`);
    }

    const maxSteps = Math.max(3, Math.min(80, params.maxSteps ?? settings.subagentMaxSteps ?? 25));
    const preferredAgent =
      settings.subagentAgentId?.trim() ||
      task.activeAgentId ||
      detectAgents().find((a) => a.available && a.authStatus === 'ready')?.id ||
      'claude';
    const preferredModel = settings.subagentModel?.trim() || null;

    const startUrlLine = params.startUrl?.trim()
      ? `- Start URL: ${params.startUrl.trim()}`
      : '- Start URL: inspect current open browser tab first via phasor_browser_snapshot or navigate as required.';
    const outcomeLine = params.expectedOutcome?.trim()
      ? `- Expected Outcome / Completion Condition: ${params.expectedOutcome.trim()}`
      : '- Expected Outcome: Verify the requested goal is fully completed and observable on the page.';
    const visualLine = params.requireVisualVerification
      ? '- Visual Verification Required: Capture at least one final screenshot (use annotate=true if visual element positions matter) and inspect console/network errors.'
      : '- Use compact viewport snapshots (includeSnapshot=true) for speed; take screenshots with annotate=true whenever visual layout, Canvas, or ambiguous UI needs inspection.';

    const subagentPrompt = [
      '[Phasor Dedicated Browser Subagent]',
      'You are operating exclusively as an isolated browser execution subagent for this task.',
      `- Goal: ${goal}`,
      startUrlLine,
      outcomeLine,
      `- Step Budget: Keep browser interactions within ${maxSteps} steps.`,
      visualLine,
      '- Execution Rules:',
      '  1. Always use Phasor built-in browser MCP tools (`phasor_browser_*`). Combine deterministic sequences with `phasor_browser_batch` or `phasor_browser_run` where appropriate, and step carefully when the page state is dynamic.',
      '  2. For login walls, 2FA, CAPTCHAs, or payments, NEVER attempt to bypass them — call `phasor_browser_handoff({ reason, waitForResume: true })` so the human completes that step and resumes you.',
      '  3. Check `phasor_browser_console_logs` and `phasor_browser_network_logs({ failedOnly: true })` if something fails or behaves unexpectedly.',
      '  4. Return a concise, factual final report containing: Outcome (done/blocked), Final URL, Key Actions Taken, Any Console/Network Errors, and Captured Screenshot/Download Paths.'
    ].join('\n');

    const delegated = this.delegateAgentsFromMcp({
      taskId,
      callerRunId: params.callerRunId,
      mode: 'parallel',
      summary: `Browser Subagent: ${goal.slice(0, 72)}`,
      rationale: 'Isolated browser subagent execution to preserve main conversation context.',
      tasks: [
        {
          id: 'browser-subagent',
          agent: preferredAgent,
          prompt: subagentPrompt,
          capability: 'write',
          model: preferredModel
        }
      ]
    });

    const runId = delegated.dispatched[0]?.runId ?? null;
    this.browserBridge.setActivityState(taskId, {
      status: 'thinking',
      agentId: delegated.dispatched[0]?.agentId ?? preferredAgent,
      model: delegated.dispatched[0]?.model ?? preferredModel,
      actionLabel: `Browser Subagent: ${goal.slice(0, 48)}`,
      stepCount: 0,
      subagentRunId: runId
    });

    return {
      ok: true,
      taskId,
      batchId: delegated.batchId,
      runId,
      agentId: delegated.dispatched[0]?.agentId ?? preferredAgent,
      model: delegated.dispatched[0]?.model ?? preferredModel,
      maxSteps,
      status: 'dispatched'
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

  getCachedWorkspaceBrief(worktreePath: string): string | null {
    if (!worktreePath) return null;
    const key = path.resolve(worktreePath);
    const now = Date.now();
    const cached = this.workspaceBriefCache.get(key);
    if (cached && cached.expiresAt > now) {
      return cached.brief;
    }
    const brief = buildSharedWorkspaceBrief(key);
    if (this.workspaceBriefCache.size >= 60) {
      const oldestKey = this.workspaceBriefCache.keys().next().value;
      if (oldestKey) this.workspaceBriefCache.delete(oldestKey);
    }
    this.workspaceBriefCache.set(key, { brief, expiresAt: now + 20_000 });
    return brief;
  }

  getMcpRunPruningContext(taskId?: string, runId?: string): {
    computerUseEnabled: boolean;
    browserSkillEnabled: boolean;
    isAgentGroup: boolean;
    groupTurnRole: GroupTurnRole | null;
    isDelegatedChild: boolean;
    isWorkerSubTopic: boolean;
    reachedMaxWorkerDepth: boolean;
    capability: 'readOnly' | 'write' | null;
  } {
    const settings = this.store.getSettings();
    const run = runId ? this.store.getRun(runId) : undefined;
    const resolvedTaskId = taskId || run?.taskId || '';
    const task = resolvedTaskId ? this.store.getTask(resolvedTaskId) : undefined;
    const maxWorkerDepth = settings.orchestration?.maxWorkerDepth ?? 2;
    const currentDepth = task ? this.getTaskNestingDepth(task.id) : 0;

    const delNode =
      run && task
        ? this.trees.list(task.id).find((n) => n.runId === run.id && n.type === 'delegation')
        : undefined;
    let capability: 'readOnly' | 'write' | null =
      runId ? (this.delegationCapabilityByRunId.get(runId) ?? null) : null;
    if (!capability && delNode) {
      const metaCap = (delNode.meta as Record<string, unknown> | undefined)?.capability;
      if (metaCap === 'readOnly' || metaCap === 'write') {
        capability = metaCap;
      }
    }

    return {
      computerUseEnabled: Boolean(settings.computerUse?.enabled),
      browserSkillEnabled: settings.browserSkill?.enabled !== false,
      isAgentGroup: Boolean(task?.groupConfig?.enabled),
      groupTurnRole: run?.groupTurnRole ?? null,
      isDelegatedChild: Boolean((runId && this.runToDelegationBatch.has(runId)) || delNode),
      isWorkerSubTopic: Boolean(task?.parentTaskId),
      reachedMaxWorkerDepth: Boolean(task?.parentTaskId && currentDepth >= maxWorkerDepth),
      capability
    };
  }

  submitStructuredHandoverReport(
    taskId: string,
    runId: string | undefined,
    rawEnvelope: Record<string, unknown>
  ): { ok: true; envelope: StructuredHandoverEnvelope; nodeId: string } {
    const task = this.store.getTask(taskId);
    if (!task) {
      throw new Error(`Task not found: ${taskId}`);
    }
    const envelope = normalizeStructuredHandoverEnvelope(rawEnvelope);
    if (!envelope) {
      throw new Error(
        'Structured handover report requires at least one of: summary, conclusions, touchedFiles, risks, verification, or verdict.'
      );
    }
    const resolvedRun =
      (runId ? this.store.getRun(runId) : undefined) ??
      this.store.listRuns(taskId).find((r) => r.status === 'running') ??
      this.store.listRuns(taskId).slice(-1)[0];
    const effectiveRunId = resolvedRun?.id ?? runId ?? 'structured-handover';
    const agentId = resolvedRun?.agentId ?? task.activeAgentId;
    const node = this.appendNode({
      taskId: task.id,
      runId: effectiveRunId,
      parentId: this.trees.getLatestNode(task.id)?.id ?? null,
      type: 'status',
      agentId,
      title: 'Submitted Structured Handover Report',
      content: formatStructuredHandoverEnvelope(envelope, { maxChars: 4000 }),
      meta: {
        kind: 'structured_handover',
        envelope
      }
    });
    return { ok: true, envelope, nodeId: node.id };
  }

  getSupervisorSnapshot(taskId: string): {
    taskId: string;
    state: SupervisorState;
    progress: SupervisorProgressSummary;
    readyItemIds: string[];
  } | null {
    const task = this.store.getTask(taskId);
    if (!task) return null;
    const state =
      task.supervisorState ?? createDefaultSupervisorState({ enabled: false, goal: task.title });
    return {
      taskId: task.id,
      state,
      progress: getSupervisorProgress(state),
      readyItemIds: getReadySupervisorItems(state).map((i) => i.id)
    };
  }

  configureSupervisor(
    taskId: string,
    patch: {
      enabled?: boolean;
      status?: SupervisorStatus;
      goal?: string;
      maxCycles?: number;
      maxRevisionsPerItem?: number;
      wakeMode?: SupervisorWakeMode;
      resetCycleCount?: boolean;
    }
  ): { task: Task; state: SupervisorState; progress: SupervisorProgressSummary } {
    const task = this.store.getTask(taskId);
    if (!task) {
      throw new Error(`Task not found: ${taskId}`);
    }
    if (task.groupConfig?.enabled) {
      throw new Error('Autonomous Supervisor mode is not used inside Agent Group Chats');
    }
    const now = new Date().toISOString();
    const base =
      task.supervisorState ??
      createDefaultSupervisorState({
        enabled: patch.enabled ?? true,
        goal: patch.goal ?? task.title,
        maxCycles: patch.maxCycles,
        maxRevisionsPerItem: patch.maxRevisionsPerItem,
        wakeMode: patch.wakeMode,
        now
      });
    const enabled = patch.enabled !== undefined ? patch.enabled : base.enabled;
    let nextStatus = patch.status ?? base.status;
    if (patch.enabled === true && (nextStatus === 'idle' || nextStatus === 'paused' || nextStatus === 'halted')) {
      nextStatus = 'running';
    } else if (patch.enabled === false) {
      nextStatus = 'idle';
    }
    const nextState: SupervisorState = {
      ...base,
      enabled,
      status: nextStatus,
      goal: patch.goal !== undefined ? patch.goal.trim() : base.goal,
      maxCycles:
        patch.maxCycles !== undefined
          ? Math.max(1, Math.min(50, Math.floor(patch.maxCycles)))
          : base.maxCycles,
      maxRevisionsPerItem:
        patch.maxRevisionsPerItem !== undefined
          ? Math.max(0, Math.min(10, Math.floor(patch.maxRevisionsPerItem)))
          : base.maxRevisionsPerItem,
      wakeMode: patch.wakeMode ?? base.wakeMode,
      cycleCount: patch.resetCycleCount ? 0 : base.cycleCount,
      haltReason: nextStatus === 'running' ? null : base.haltReason,
      updatedAt: now
    };
    const updated = this.updateTask(task.id, { supervisorState: nextState }) ?? task;

    // If resuming while completed worker reports are queued, immediately trigger supervisor inspection
    if (
      nextState.enabled &&
      nextState.status === 'running' &&
      nextState.pendingReportWorkerIds.length > 0
    ) {
      this.pendingWorkerSynthesisParents.add(task.id);
      this.tryWakeParentAfterWorkers(task.id);
    }

    return {
      task: updated,
      state: nextState,
      progress: getSupervisorProgress(nextState)
    };
  }

  updateSupervisorPlan(
    taskId: string,
    input: {
      goal?: string;
      items?: UpsertSupervisorPlanItemInput[];
      replaceAll?: boolean;
      maxCycles?: number;
      maxRevisionsPerItem?: number;
      wakeMode?: SupervisorWakeMode;
      autoEnable?: boolean;
    }
  ): {
    task: Task;
    state: SupervisorState;
    progress: SupervisorProgressSummary;
    readyItems: SupervisorPlanItem[];
  } {
    const task = this.store.getTask(taskId);
    if (!task) {
      throw new Error(`Task not found: ${taskId}`);
    }
    if (task.groupConfig?.enabled) {
      throw new Error('Autonomous Supervisor mode is not used inside Agent Group Chats');
    }
    const now = new Date().toISOString();
    const existing =
      task.supervisorState ??
      createDefaultSupervisorState({
        enabled: input.autoEnable !== false,
        goal: input.goal ?? task.title,
        maxCycles: input.maxCycles,
        maxRevisionsPerItem: input.maxRevisionsPerItem,
        wakeMode: input.wakeMode,
        now
      });
    let nextState: SupervisorState = {
      ...existing,
      enabled: input.autoEnable === false ? existing.enabled : true,
      status:
        existing.status === 'paused'
          ? 'paused'
          : input.autoEnable === false
            ? existing.status
            : 'running',
      goal: input.goal !== undefined ? input.goal.trim() : existing.goal,
      maxCycles:
        input.maxCycles !== undefined
          ? Math.max(1, Math.min(50, Math.floor(input.maxCycles)))
          : existing.maxCycles,
      maxRevisionsPerItem:
        input.maxRevisionsPerItem !== undefined
          ? Math.max(0, Math.min(10, Math.floor(input.maxRevisionsPerItem)))
          : existing.maxRevisionsPerItem,
      wakeMode: input.wakeMode ?? existing.wakeMode,
      updatedAt: now
    };
    if (Array.isArray(input.items) && input.items.length > 0) {
      nextState = upsertSupervisorPlanItems(nextState, input.items, {
        replaceAll: Boolean(input.replaceAll),
        now
      });
    }

    const syncedChecklist = nextState.items.map((item) => ({
      id: `sup-${item.id}`,
      text: item.title,
      done: item.status === 'merged' || item.status === 'completed' || item.status === 'skipped'
    }));
    const updated =
      this.updateTask(task.id, {
        supervisorState: nextState,
        ...(syncedChecklist.length > 0 ? { checklist: syncedChecklist } : {})
      }) ?? task;

    return {
      task: updated,
      state: nextState,
      progress: getSupervisorProgress(nextState),
      readyItems: getReadySupervisorItems(nextState)
    };
  }

  getWorkerDiffReport(
    workerTaskId: string,
    opts?: { maxDiffChars?: number }
  ): {
    workerTaskId: string;
    parentTaskId: string | null;
    title: string;
    agentId: AgentId;
    status: string;
    worktreeMode: Task['worktreeMode'];
    worktreePath: string;
    branchName: string;
    parentBranch: string | null;
    changedFiles: string[];
    diffStat: string;
    diffPatch: string;
    diffTruncated: boolean;
    latestReport: string;
    planItemId: string | null;
    revisionCount: number;
    maxRevisions: number;
  } {
    const worker = this.store.getTask(workerTaskId);
    if (!worker) {
      throw new Error(`Worker task not found: ${workerTaskId}`);
    }
    const parent = worker.parentTaskId ? this.store.getTask(worker.parentTaskId) : null;
    const baseBranch =
      worker.worktreeMode === 'isolated' &&
      parent?.branchName &&
      parent.branchName !== worker.branchName
        ? parent.branchName
        : null;
    const diffSnap = fs.existsSync(worker.worktreePath)
      ? captureWorktreeComparisonDiff(worker.worktreePath, baseBranch)
      : { stat: 'Worktree path missing', diff: '', changedFiles: [] };

    const maxDiffChars = Math.max(2000, Math.min(80_000, opts?.maxDiffChars ?? 24_000));
    const diffTruncated = diffSnap.diff.length > maxDiffChars;
    const diffPatch = diffTruncated
      ? `${diffSnap.diff.slice(0, maxDiffChars)}\n\n... [diff truncated at ${maxDiffChars} chars; total ${diffSnap.diff.length} chars]`
      : diffSnap.diff;

    const workerRuns = this.store.listRuns(worker.id);
    const latestRun = workerRuns[workerRuns.length - 1];
    const workerNodes = this.listTreeNodes(worker.id);
    const latestReport = collectDelegationRunReport(workerNodes, 16_000);
    const linkedItem = parent?.supervisorState?.items.find((i) => i.workerTaskId === worker.id);

    return {
      workerTaskId: worker.id,
      parentTaskId: worker.parentTaskId ?? null,
      title: worker.title,
      agentId: worker.activeAgentId,
      status: latestRun?.status ?? worker.status,
      worktreeMode: worker.worktreeMode,
      worktreePath: worker.worktreePath,
      branchName: worker.branchName,
      parentBranch: parent?.branchName ?? null,
      changedFiles: diffSnap.changedFiles,
      diffStat: diffSnap.stat,
      diffPatch,
      diffTruncated,
      latestReport,
      planItemId: linkedItem?.id ?? null,
      revisionCount: linkedItem?.revisionCount ?? 0,
      maxRevisions: linkedItem?.maxRevisions ?? parent?.supervisorState?.maxRevisionsPerItem ?? 3
    };
  }

  reviseWorkerSubTopic(
    workerTaskId: string,
    input: {
      feedback: string;
      planItemId?: string;
      autoWakeParent?: boolean;
    }
  ): {
    revised: boolean;
    limitReached?: boolean;
    reason?: string;
    workerTaskId: string;
    runId: string | null;
    revisionCount: number;
    maxRevisions: number;
    planItemId: string | null;
  } {
    const worker = this.store.getTask(workerTaskId);
    if (!worker?.parentTaskId) {
      throw new Error(`Worker sub-topic not found: ${workerTaskId}`);
    }
    const parent = this.store.getTask(worker.parentTaskId);
    if (!parent) {
      throw new Error(`Parent coordinator task not found: ${worker.parentTaskId}`);
    }
    const feedback = input.feedback.trim();
    if (!feedback) {
      throw new Error('Revision feedback is required');
    }

    const now = new Date().toISOString();
    const sup = parent.supervisorState;
    const matchedItem = sup?.items.find(
      (i) =>
        i.workerTaskId === worker.id ||
        (input.planItemId ? i.id === normalizeSupervisorItemId(input.planItemId) : false)
    );
    const currentRev = matchedItem?.revisionCount ?? 0;
    const maxRev = matchedItem?.maxRevisions ?? sup?.maxRevisionsPerItem ?? 3;

    if (currentRev >= maxRev) {
      return {
        revised: false,
        limitReached: true,
        reason: `Worker "${worker.title}" reached max revisions (${currentRev}/${maxRev}). Inspect manually, reassign to another agent, or ask the user via phasor_ask_user.`,
        workerTaskId: worker.id,
        runId: null,
        revisionCount: currentRev,
        maxRevisions: maxRev,
        planItemId: matchedItem?.id ?? null
      };
    }

    const nextRev = currentRev + 1;
    if (sup) {
      const nextItems = sup.items.map((item) =>
        item.id === matchedItem?.id
          ? {
              ...item,
              workerTaskId: worker.id,
              status: 'revising' as const,
              revisionCount: nextRev,
              lastReviewNote: feedback.slice(0, 1000),
              updatedAt: now
            }
          : item
      );
      const tracked = Array.from(new Set([...sup.trackedWorkerIds, worker.id]));
      const pending = sup.pendingReportWorkerIds.filter((id) => id !== worker.id);
      this.updateTask(parent.id, {
        supervisorState: {
          ...sup,
          status: sup.status === 'paused' ? 'paused' : 'running',
          items: nextItems,
          trackedWorkerIds: tracked,
          pendingReportWorkerIds: pending,
          updatedAt: now
        }
      });
    }

    const existingArchiveTimer = this.autoArchiveTimers.get(worker.id);
    if (existingArchiveTimer) {
      clearTimeout(existingArchiveTimer);
      this.autoArchiveTimers.delete(worker.id);
    }
    if (worker.archived) {
      this.updateTask(worker.id, { archived: false });
    }

    // Re-hook auto-reporting & parent wake so the coordinator is guaranteed to be woken after rework!
    this.autoReportWorkers.set(worker.id, {
      wakeParent: input.autoWakeParent !== false
    });

    const revisionPrompt = `[Supervisor Review Feedback — Revision ${nextRev}/${maxRev}]
The parent coordinator reviewed your previous work and requested the following changes before merging:

${feedback}

Please fix every issue raised above in this sub-topic workspace, verify your changes (run relevant tests/checks), and report back concisely with what was fixed.`;

    const run = this.startRun(worker.id, {
      prompt: revisionPrompt,
      executionMode: 'full-auto'
    });

    this.appendNode({
      taskId: parent.id,
      runId: `worker-revise:${worker.id}:r${nextRev}`,
      parentId: this.trees.getLatestNode(parent.id)?.id ?? null,
      type: 'status',
      agentId: worker.activeAgentId,
      title: `Supervisor requested Revision ${nextRev}/${maxRev} on ${worker.title}`,
      content: feedback.slice(0, 2000),
      meta: {
        supervisorRevision: true,
        workerTaskId: worker.id,
        workerTitle: worker.title,
        planItemId: matchedItem?.id ?? null,
        revisionCount: nextRev,
        maxRevisions: maxRev
      }
    });

    return {
      revised: true,
      workerTaskId: worker.id,
      runId: run.id,
      revisionCount: nextRev,
      maxRevisions: maxRev,
      planItemId: matchedItem?.id ?? null
    };
  }

  mergeWorkerSubTopic(
    workerTaskId: string,
    input?: {
      note?: string;
      mergeGitBranch?: boolean;
      cleanupWorktree?: boolean;
      archiveWorker?: boolean;
      planItemId?: string;
    }
  ): {
    merged: boolean;
    workerTaskId: string;
    parentTask: Task;
    handoverNode: EventNode;
    planItemId: string | null;
    progress: SupervisorProgressSummary | null;
  } {
    const worker = this.store.getTask(workerTaskId);
    if (!worker?.parentTaskId) {
      throw new Error(`Worker sub-topic not found: ${workerTaskId}`);
    }
    const parentId = worker.parentTaskId;
    const isIsolated = worker.worktreeMode === 'isolated' && Boolean(worker.useWorktree);

    const { handoverNode } = this.mergeSubTopicToParent(workerTaskId, {
      note: input?.note,
      autoContinueParent: false,
      mergeGitBranch: input?.mergeGitBranch !== false,
      cleanupWorktree: input?.cleanupWorktree ?? true
    });

    if (input?.archiveWorker !== false) {
      this.updateTask(workerTaskId, { status: 'done', archived: true });
    } else {
      this.updateTask(workerTaskId, { status: 'done' });
    }

    const freshParent = this.store.getTask(parentId);
    let planItemId: string | null = null;
    let progress: SupervisorProgressSummary | null = null;
    if (freshParent?.supervisorState) {
      const now = new Date().toISOString();
      const sup = freshParent.supervisorState;
      const matched = sup.items.find(
        (i) =>
          i.workerTaskId === workerTaskId ||
          (input?.planItemId ? i.id === normalizeSupervisorItemId(input.planItemId) : false)
      );
      planItemId = matched?.id ?? null;
      const nextItems = sup.items.map((item) =>
        item.id === matched?.id
          ? {
              ...item,
              workerTaskId,
              status: isIsolated ? ('merged' as const) : ('completed' as const),
              lastReviewNote: input?.note?.trim() || item.lastReviewNote,
              updatedAt: now
            }
          : item
      );
      const nextSup: SupervisorState = {
        ...sup,
        items: nextItems,
        trackedWorkerIds: sup.trackedWorkerIds.filter((id) => id !== workerTaskId),
        pendingReportWorkerIds: sup.pendingReportWorkerIds.filter((id) => id !== workerTaskId),
        updatedAt: now
      };
      progress = getSupervisorProgress(nextSup);
      if (progress.allDone && nextSup.status === 'running') {
        nextSup.status = 'completed';
      }
      const syncedChecklist = nextSup.items.map((item) => ({
        id: `sup-${item.id}`,
        text: item.title,
        done: item.status === 'merged' || item.status === 'completed' || item.status === 'skipped'
      }));
      this.updateTask(parentId, {
        supervisorState: nextSup,
        ...(syncedChecklist.length > 0 ? { checklist: syncedChecklist } : {})
      });
    }

    return {
      merged: true,
      workerTaskId,
      parentTask: this.store.getTask(parentId) ?? freshParent!,
      handoverNode,
      planItemId,
      progress
    };
  }

  spawnWorkerSubTopic(
    parentTaskId: string,
    input: {
      title: string;
      agentId: AgentId;
      prompt: string;
      worktreeMode?: 'shared_parent' | 'isolated';
      model?: string;
      planItemId?: string;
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

    const supervised = Boolean(rootParent.supervisorState?.enabled);
    const effectiveWorktreeMode =
      input.worktreeMode ?? (supervised ? 'isolated' : 'shared_parent');

    const worker = this.createSubTopic(rootParent.id, {
      title: input.title.trim(),
      subTopicKind: 'delegate',
      worktreeMode: effectiveWorktreeMode,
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
      input.autoWakeParent !== undefined ? input.autoWakeParent : orchSettings.autoWakeCoordinator;

    if (shouldReport) {
      this.autoReportWorkers.set(worker.id, {
        wakeParent: shouldWake
      });
    }

    const latestRootParent = this.store.getTask(rootParent.id);
    if (latestRootParent?.supervisorState?.enabled) {
      const now = new Date().toISOString();
      const sup = latestRootParent.supervisorState;
      const normalizedPlanId = input.planItemId
        ? normalizeSupervisorItemId(input.planItemId)
        : normalizeSupervisorItemId(input.title);
      const existsIdx = sup.items.findIndex((i) => i.id === normalizedPlanId);
      const nextItems: SupervisorPlanItem[] = [...sup.items];
      if (existsIdx >= 0) {
        nextItems[existsIdx] = {
          ...nextItems[existsIdx],
          agentId: input.agentId,
          worktreeMode: worker.worktreeMode,
          status: 'dispatched',
          workerTaskId: worker.id,
          updatedAt: now
        };
      } else {
        nextItems.push({
          id: normalizedPlanId,
          title: input.title.trim(),
          description: input.prompt.trim().slice(0, 300),
          agentId: input.agentId,
          worktreeMode: worker.worktreeMode,
          dependsOn: [],
          status: 'dispatched',
          workerTaskId: worker.id,
          revisionCount: 0,
          maxRevisions: sup.maxRevisionsPerItem,
          lastReviewNote: null,
          updatedAt: now
        });
      }
      const nextSup: SupervisorState = {
        ...sup,
        status: sup.status === 'paused' ? 'paused' : 'running',
        items: nextItems,
        trackedWorkerIds: Array.from(new Set([...sup.trackedWorkerIds, worker.id])),
        pendingReportWorkerIds: sup.pendingReportWorkerIds.filter((id) => id !== worker.id),
        updatedAt: now
      };
      this.updateTask(rootParent.id, { supervisorState: nextSup });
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
        worktreeMode: worker.worktreeMode,
        ...(input.planItemId ? { planItemId: normalizeSupervisorItemId(input.planItemId) } : {})
      }
    });

    const runs = this.store.listRuns(worker.id);
    return { worker, run: runs[runs.length - 1] ?? null };
  }

  private tryWakeParentAfterWorkers(parentTaskId: string): void {
    const parent = this.store.getTask(parentTaskId);
    if (!parent) {
      this.pendingWorkerSynthesisParents.delete(parentTaskId);
      return;
    }

    const sup = parent.supervisorState;
    const hasPendingSupervisedReports = Boolean(
      sup?.enabled && sup.pendingReportWorkerIds.length > 0
    );
    if (!this.pendingWorkerSynthesisParents.has(parentTaskId) && !hasPendingSupervisedReports) {
      return;
    }

    const parentStillRunning = this.store.listRuns(parent.id).some((r) => r.status === 'running');
    if (parentStillRunning) return;

    // ── Autonomous Supervisor Incremental Wake Path ──
    if (sup?.enabled) {
      if (sup.status === 'paused' || sup.status === 'halted') {
        this.pendingWorkerSynthesisParents.delete(parentTaskId);
        return;
      }

      const activeTrackedIds = sup.trackedWorkerIds.filter((wid) => {
        const wTask = this.store.getTask(wid);
        if (!wTask || wTask.archived) return false;
        return (
          this.autoReportWorkers.has(wid) ||
          this.store.listRuns(wid).some((r) => r.status === 'running')
        );
      });
      if (sup.wakeMode !== 'each_worker' && activeTrackedIds.length > 0) {
        return;
      }

      const pendingIds = sup.pendingReportWorkerIds.filter((wid) => Boolean(this.store.getTask(wid)));
      this.pendingWorkerSynthesisParents.delete(parentTaskId);
      if (pendingIds.length === 0) return;

      const justFinishedWorkers: SupervisorWorkerWakeDigest[] = pendingIds
        .map((wid): SupervisorWorkerWakeDigest | null => {
          const w = this.store.getTask(wid);
          if (!w) return null;
          const wNodes = this.listTreeNodes(w.id);
          const wRuns = this.store.listRuns(w.id);
          const wLastRun = wRuns[wRuns.length - 1];
          const wStatus = wLastRun?.status ?? w.status;
          const wFullReport = collectDelegationRunReport(wNodes, 12_000);
          const wBody =
            wStatus === 'completed'
              ? wFullReport || `Worker "${w.title}" completed.`
              : `Worker "${w.title}" (${wStatus}${wLastRun?.errorMessage ? `: ${wLastRun.errorMessage}` : ''}).${wFullReport ? `\n\n${wFullReport}` : ''}`;
          const baseBranch =
            w.worktreeMode === 'isolated' && parent.branchName !== w.branchName
              ? parent.branchName
              : null;
          const diffSnap = fs.existsSync(w.worktreePath)
            ? captureWorktreeComparisonDiff(w.worktreePath, baseBranch)
            : { stat: '', diff: '', changedFiles: [] };
          const linkedItem = sup.items.find((item) => item.workerTaskId === w.id);
          return {
            workerTaskId: w.id,
            planItemId: linkedItem?.id ?? null,
            title: w.title,
            agentId: w.activeAgentId,
            status: String(wStatus),
            worktreeMode: w.worktreeMode,
            branchName: w.branchName,
            parentBranch: parent.branchName,
            changedFiles: diffSnap.changedFiles,
            revisionCount: linkedItem?.revisionCount ?? 0,
            maxRevisions: linkedItem?.maxRevisions ?? sup.maxRevisionsPerItem,
            report: wBody
          };
        })
        .filter((x): x is SupervisorWorkerWakeDigest => x !== null);

      const now = new Date().toISOString();
      const nextCycleCount = sup.cycleCount + 1;
      const haltedByBudget = nextCycleCount > sup.maxCycles;
      const nextSup: SupervisorState = {
        ...sup,
        cycleCount: haltedByBudget ? sup.maxCycles : nextCycleCount,
        status: haltedByBudget ? 'halted' : sup.status,
        haltReason: haltedByBudget
          ? `Reached configured max autonomous supervisor cycles (${sup.maxCycles}).`
          : sup.haltReason,
        trackedWorkerIds: activeTrackedIds,
        pendingReportWorkerIds: [],
        updatedAt: now
      };
      this.updateTask(parent.id, { supervisorState: nextSup });

      const wakePrompt = buildSupervisorIncrementalWakePrompt({
        parentTitle: parent.title,
        state: nextSup,
        justFinishedWorkers,
        haltedByBudget
      });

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
      return;
    }

    // ── Standard Non-Supervised Sub-Topic Synthesis Wake Path ──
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

    const hasIsolatedWorker = siblingWorkers.some(
      (w) => w.worktreeMode === 'isolated' && w.branchName
    );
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
    const worker = this.store.getTask(workerTaskId);
    if (!worker?.parentTaskId) {
      this.autoReportWorkers.delete(workerTaskId);
      return;
    }
    const parent = this.store.getTask(worker.parentTaskId);
    if (!parent) {
      this.autoReportWorkers.delete(workerTaskId);
      return;
    }

    const reportCfg = this.autoReportWorkers.get(workerTaskId);
    const isPersistedSupervisedWorker = Boolean(
      parent.supervisorState?.enabled &&
        parent.supervisorState.trackedWorkerIds.includes(workerTaskId)
    );
    if (!reportCfg && !isPersistedSupervisedWorker) return;
    // One-shot guard so a worker finish event can never trigger an infinite loop
    this.autoReportWorkers.delete(workerTaskId);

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
      const baseBranch =
        worker.worktreeMode === 'isolated' && parent.branchName !== worker.branchName
          ? parent.branchName
          : null;
      workerChangedFiles = captureWorktreeComparisonDiff(worker.worktreePath, baseBranch).changedFiles;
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

    // Persist incremental report queue & item reviewing/failed state when supervised
    const freshParent = this.store.getTask(parent.id);
    if (freshParent?.supervisorState?.enabled) {
      const now = new Date().toISOString();
      const sup = freshParent.supervisorState;
      const nextItems = sup.items.map((item) =>
        item.workerTaskId === worker.id
          ? {
              ...item,
              status: finalStatus === 'completed' ? ('reviewing' as const) : ('failed' as const),
              updatedAt: now
            }
          : item
      );
      const nextSup: SupervisorState = {
        ...sup,
        items: nextItems,
        trackedWorkerIds: sup.trackedWorkerIds.filter((id) => id !== worker.id),
        pendingReportWorkerIds: Array.from(new Set([...sup.pendingReportWorkerIds, worker.id])),
        updatedAt: now
      };
      this.updateTask(parent.id, { supervisorState: nextSup });
    }

    const existingTimer = this.autoArchiveTimers.get(workerTaskId);
    if (existingTimer) {
      clearTimeout(existingTimer);
      this.autoArchiveTimers.delete(workerTaskId);
    }
    const autoArchiveMin = this.store.getSettings().orchestration?.autoArchiveCompletedMinutes ?? 0;
    if (autoArchiveMin > 0 && finalStatus === 'completed' && !freshParent?.supervisorState?.enabled) {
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

    const shouldWake = reportCfg ? reportCfg.wakeParent : true;
    if (!shouldWake) return;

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
    if (!sub?.parentTaskId) {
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
      parts.push(
        `**Changed files (${diff.changedFiles.length})**:\n${diff.changedFiles.map((f) => `- \`${f}\``).join('\n')}`
      );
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

    this.log(
      'info',
      'subtopic',
      `Merged sub-topic "${sub.title}" summary back to "${parent.title}"`
    );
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
    return this.enrichTaskWithContextSummary(updated);
  }

  updateTask(id: string, patch: UpdateTaskInput): Task | null {
    const existing = this.store.getTask(id);
    if (!existing) return null;

    const prevGroupMembers = existing.groupConfig?.enabled ? existing.groupConfig.members : [];
    const prevMemberById = new Map(prevGroupMembers.map((m) => [m.id, m]));
    const prevMemberIds = new Set(prevGroupMembers.map((m) => m.id));
    const addedGroupMembers =
      patch.groupConfig?.enabled && patch.groupConfig.members.length > 0
        ? patch.groupConfig.members.filter((m) => !prevMemberIds.has(m.id))
        : [];
    if (addedGroupMembers.length > 0) {
      this.assertGroupMembersEligible(addedGroupMembers);
    }

    let nextGroupConfig =
      patch.groupConfig !== undefined
        ? patch.groupConfig
        : patch.title !== undefined &&
            patch.title.trim() !== existing.title.trim() &&
            existing.groupConfig?.autoTitlePending
          ? { ...existing.groupConfig, autoTitlePending: false }
          : existing.groupConfig;

    // Prune stale readCursors and native member session slots whenever a group member is removed
    // or switches engine/profile so the next turn cleanly cold-start hydrates without stale state.
    let prunedSessionIds: Record<string, string> | undefined;
    if (existing.groupConfig?.enabled && nextGroupConfig?.enabled) {
      const nextMemberIds = new Set(nextGroupConfig.members.map((m) => m.id));
      const invalidatedMemberIds = new Set<string>();
      for (const prev of prevGroupMembers) {
        if (!nextMemberIds.has(prev.id)) {
          invalidatedMemberIds.add(prev.id);
        }
      }
      for (const nextMember of nextGroupConfig.members) {
        const prev = prevMemberById.get(nextMember.id);
        if (
          prev &&
          (prev.agentId !== nextMember.agentId ||
            (prev.profileId ?? null) !== (nextMember.profileId ?? null))
        ) {
          invalidatedMemberIds.add(nextMember.id);
        }
      }
      if (invalidatedMemberIds.size > 0) {
        const curCursors = nextGroupConfig.readCursors ?? {};
        let cursorPruned = false;
        const cleanedCursors: Record<string, string> = {};
        for (const [mid, cid] of Object.entries(curCursors)) {
          if (invalidatedMemberIds.has(mid)) {
            cursorPruned = true;
          } else {
            cleanedCursors[mid] = cid;
          }
        }
        if (cursorPruned) {
          nextGroupConfig = { ...nextGroupConfig, readCursors: cleanedCursors };
        }

        const baseSessions = {
          ...(patch.sessionIds !== undefined ? patch.sessionIds : (existing.sessionIds ?? {}))
        };
        let sessionPruned = false;
        for (const key of Object.keys(baseSessions)) {
          for (const mid of invalidatedMemberIds) {
            if (key.startsWith(`member:${mid}:`)) {
              delete baseSessions[key];
              sessionPruned = true;
              break;
            }
          }
        }
        if (sessionPruned) {
          prunedSessionIds = baseSessions;
        }
      }
    }

    const updated: Task = {
      ...existing,
      ...patch,
      ...(nextGroupConfig !== undefined ? { groupConfig: nextGroupConfig } : {}),
      ...(prunedSessionIds !== undefined ? { sessionIds: prunedSessionIds } : {}),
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

    if (existing.groupConfig?.enabled && updated.groupConfig?.enabled) {
      const nextMemberIds = new Set(updated.groupConfig.members.map((m) => m.id));
      const removedGroupMembers = prevGroupMembers.filter((m) => !nextMemberIds.has(m.id));
      if (addedGroupMembers.length > 0) {
        this.recordGroupMembershipEvent(updated, 'joined', addedGroupMembers);
      }
      if (removedGroupMembers.length > 0) {
        this.recordGroupMembershipEvent(updated, 'left', removedGroupMembers);
      }
    }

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

    return this.enrichTaskWithContextSummary(updated);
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
      this.log('info', 'board', `Auto-handover review for task "${task.title}" -> ${reviewAgent}`);
      this.startRun(task.id, {
        agentId: reviewAgent,
        prompt: boardCfg.reviewPrompt
      });
    }
  }

  private getWorkbenchMcpScriptPath(): string {
    return getWorkbenchMcpScriptPathImpl();
  }

  private ensureWorkbenchControlSkill(): void {
    ensureWorkbenchMcpBridgeAndSkills();
  }

  private enqueueDeltaBroadcast(
    taskId: string,
    runId: string,
    nodeId: string,
    delta: string
  ): void {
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
    return listTasksWorktrees(this.store.listTasks());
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
    return discoverLocalSkills(
      this.dataDir,
      this.store.getSettings().skills,
      this.plugins.getActivePluginSkillDirs()
    );
  }

  readSkillContent(skillFilePath: string): string | null {
    return readSkillMarkdown(
      skillFilePath,
      this.dataDir,
      this.store.getSettings().skills.extraSkillDirs,
      this.plugins.getActivePluginSkillDirs()
    );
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
    this.log(
      res.ok ? 'info' : 'warn',
      'mcp',
      `Probed MCP (${target.command || target.url}): ${res.detail}`
    );
    return res;
  }

  syncMcpToLocal(): { syncedPaths: string[] } {
    const res = syncCustomMcpToLocal(this.store.getSettings().mcp.servers);
    this.log(
      'info',
      'mcp',
      `Synced custom MCP servers to ${res.syncedPaths.length} local config(s)`
    );
    return res;
  }

  getBuiltinMcpBridgeInfo(): {
    scriptPath: string;
    targets: BuiltinMcpTargetStatus[];
  } {
    const available = new Set(
      detectAgents()
        .filter((a) => a.available)
        .map((a) => a.id)
    );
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
    const available = new Set(
      detectAgents()
        .filter((a) => a.available)
        .map((a) => a.id)
    );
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

  async testWebhook(
    webhook: ChannelWebhook
  ): Promise<{ ok: boolean; status: number | null; detail: string }> {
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
    this.log(
      res.ok ? 'info' : 'warn',
      'channels',
      `Webhook test (${resolved.name}): ${res.detail}`
    );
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
    this.log(
      res.ok ? 'info' : 'warn',
      'remote',
      `SSH check (${profile.user}@${profile.host}): ${res.banner}`
    );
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
        for (const [rId, handle] of this.ephemeralWorktreeByRunId.entries()) {
          if (this.runToDelegationBatch.get(rId) === batchId) {
            this.ephemeralWorktreeByRunId.delete(rId);
            convergeEphemeralWriteWorktree({
              handle,
              patchesDir: path.join(this.dataDir, 'delegation-patches'),
              skipApply: true
            });
          }
        }
        this.deletePersistedDelegationBatch(batchId);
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
      ...(task.groupConfig?.enabled
        ? { groupConfig: { ...task.groupConfig, readCursors: {} } }
        : {}),
      updatedAt: new Date().toISOString()
    };
    this.store.upsertTask(updatedTask);
    this.broadcast({ event: 'task.updated', payload: updatedTask });

    const remainingRuns = this.store.listRuns(taskId);
    const enrichedTask = this.enrichTaskWithContextSummary(updatedTask, remainingRuns);
    return {
      task: enrichedTask,
      nodes: keptNodes,
      runs: remainingRuns,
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
      const timeout = setTimeout(
        () => {
          if (this.pendingQuestions.has(questionId)) {
            this.pendingQuestions.delete(questionId);
            this.broadcast({
              event: 'question.resolved',
              payload: { ...req, status: 'cancelled', resolvedAt: new Date().toISOString() }
            });
            resolve({ answers: {}, cancelled: true });
          }
        },
        params.timeoutMs ?? 10 * 60_000
      );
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

  resolveUserQuestion(
    questionId: string,
    input: ResolveUserQuestionInput
  ): UserQuestionRequest | null {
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
      entry.request.options.find((o) =>
        approved ? o.kind.startsWith('allow') : o.kind.startsWith('reject')
      )?.optionId;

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
    return readTaskArtifactFile(this.store.getTask(taskId), relFilePath);
  }

  resolveRawMediaFile(
    rawFilePath: string,
    taskId?: string
  ): { resolvedPath: string; mimeType: string; size: number } | null {
    const task = taskId ? this.store.getTask(taskId) : undefined;
    return resolveTaskRawMediaFile(this.dataDir, task, rawFilePath);
  }

  async inspectTaskDatabase(
    taskId: string,
    relFilePath: string,
    table?: string | null,
    limit = 100
  ): Promise<DatabaseInspectResult | null> {
    const target = resolveSafeWorktreeTargetImpl(this.store.getTask(taskId), relFilePath);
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
    return writeTaskWorkspaceFile(
      this.store.getTask(taskId),
      relFilePath,
      content,
      this.workspaceFilesCache
    );
  }

  createWorkspaceDirectory(taskId: string, relDirPath: string): boolean {
    return createTaskWorkspaceDirectory(this.store.getTask(taskId), relDirPath);
  }

  renameWorkspacePath(taskId: string, fromRelPath: string, toRelPath: string): boolean {
    return renameTaskWorkspacePath(
      this.store.getTask(taskId),
      fromRelPath,
      toRelPath,
      this.workspaceFilesCache
    );
  }

  deleteWorkspacePath(taskId: string, relPath: string): boolean {
    return deleteTaskWorkspacePath(this.store.getTask(taskId), relPath, this.workspaceFilesCache);
  }

  getGitOverview(taskId: string, branch?: string): GitOverview | null {
    return getTaskGitOverview(this.store.getTask(taskId), branch);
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
    return getTaskGitBranchDiff(this.store.getTask(taskId), branchName);
  }

  getGitCommitDiff(
    taskId: string,
    sha: string
  ): { sha: string; stat: string; diff: string } | null {
    return getTaskGitCommitDiff(this.store.getTask(taskId), sha);
  }

  addToGitignore(
    taskId: string,
    rawPattern: string
  ): { ok: true; added: boolean; pattern: string } {
    return addPatternToTaskGitignore(this.store.getTask(taskId), rawPattern);
  }

  getGitFileHistory(
    taskId: string,
    relPath: string,
    limit = 40
  ): {
    path: string;
    commits: Array<{
      sha: string;
      shortSha: string;
      author: string;
      date: string;
      message: string;
    }>;
  } | null {
    return getTaskGitFileHistory(this.store.getTask(taskId), relPath, limit);
  }

  getGitCommitFileDiff(
    taskId: string,
    sha: string,
    relPath: string
  ): { sha: string; path: string; diff: string } | null {
    return getTaskGitCommitFileDiff(this.store.getTask(taskId), sha, relPath);
  }

  applyTaskGitHunk(
    taskId: string,
    patch: string,
    action: GitHunkAction
  ): { ok: true; action: GitHunkAction } {
    return applyTaskWorktreeGitHunk(this.store.getTask(taskId), patch, action);
  }

  runGitAction(
    taskId: string,
    action: TaskGitAction,
    branchName?: string,
    extra?: string
  ): { ok: boolean; output: string } {
    const task = this.store.getTask(taskId);
    return runTaskGitAction({
      task,
      action,
      branchName,
      extra,
      onBranchOrMergeCompleted: () => {
        if (task) {
          this.updateTask(taskId, { status: task.status });
        }
      }
    });
  }

  async fetchProviderModels(input: {
    providerId?: string;
    baseUrl: string;
    apiKey?: string;
    protocol?: ProviderProtocol;
  }): Promise<{ ok: boolean; models: ProviderModelSpec[]; detail: string }> {
    return fetchProviderModelsFromEndpoint(input, this.store.getSettings().providers ?? []);
  }

  async testProviderConnection(input: TestProviderInput): Promise<TestProviderResult> {
    return testProviderEndpointConnection(input, this.store.getSettings().providers ?? []);
  }

  async syncTaskPlugin(
    pluginId: string
  ): Promise<{ ok: boolean; importedCount: number; detail: string }> {
    const settings = this.store.getSettings();
    const defaultRepo = settings.projects[0]?.repoPath || process.cwd();
    const existingTitles = new Set(this.store.listTasks().map((t) => t.title.trim()));

    const installedManaged = this.plugins
      .listInstalledPlugins(false)
      .find((p) => p.id === pluginId);
    if (installedManaged) {
      const drafts = await this.plugins.pullTasksFromPlugin(pluginId);
      let createdCount = 0;
      for (const item of drafts) {
        if (existingTitles.has(item.title)) continue;
        const priority: CreateTaskInput['priority'] =
          item.priority === 'urgent' ||
          item.priority === 'high' ||
          item.priority === 'normal' ||
          item.priority === 'low'
            ? item.priority
            : 'normal';
        this.createTask({
          title: item.title,
          description: item.description,
          repoPath: defaultRepo,
          useWorktree: settings.git.defaultUseWorktree,
          activeAgentId: item.preferredAgentId || 'antigravity',
          activeProfileId: null,
          activeModel: null,
          executionMode: settings.permissions.defaultExecutionMode,
          reasoningEffort: 'medium',
          priority,
          previewUrl: null
        });
        existingTitles.add(item.title);
        createdCount += 1;
      }
      this.plugins.recordPluginTaskSync(pluginId, createdCount);
      return {
        ok: true,
        importedCount: createdCount,
        detail: `Imported ${createdCount} new tasks from ${
          typeof installedManaged.manifest.name === 'string'
            ? installedManaged.manifest.name
            : installedManaged.manifest.name.zh
        }`
      };
    }

    const plugin = (settings.taskPlugins ?? []).find((p) => p.id === pluginId);
    if (!plugin) {
      throw new Error('Plugin not found');
    }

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
      const res = await fetch(
        `https://api.github.com/repos/${repo}/issues?state=open&per_page=10`,
        {
          headers,
          signal: AbortSignal.timeout(10_000)
        }
      );
      if (!res.ok) {
        throw new Error(`GitHub API HTTP ${res.status}`);
      }
      const issues = (await res.json()) as Array<{
        number: number;
        title: string;
        body?: string;
        pull_request?: unknown;
      }>;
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
      const res = await fetch(
        `${base}/api/v4/projects/${project}/issues?state=opened&per_page=10`,
        {
          headers,
          signal: AbortSignal.timeout(10_000)
        }
      );
      if (!res.ok) {
        throw new Error(`GitLab API HTTP ${res.status}`);
      }
      const issues = (await res.json()) as Array<{
        iid: number;
        title: string;
        description?: string;
      }>;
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
    return captureTaskDiff(this.store.getTask(taskId));
  }

  async getDiffAsync(taskId: string): Promise<DiffResponse | null> {
    return captureTaskDiffAsync(this.store.getTask(taskId));
  }

  private sanitizeQuotaProfile(
    profile: QuotaProfile,
    detectedOverride?: AgentDetection
  ): QuotaProfile {
    const detected =
      detectedOverride ??
      (getCachedAgents() ?? detectAgents()).find((a) => a.id === profile.agentId);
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
    return this.store
      .listQuotaProfiles()
      .map((p) => this.sanitizeQuotaProfile(p, detectedById.get(p.agentId)));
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
    if (
      input.isDefault ||
      input.agentId === 'pi' ||
      input.agentId === 'omp' ||
      input.agentId === 'dsh'
    ) {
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
      (a) => a.mode === 'cli' && a.canInstall && a.available && (!agentId || a.id === agentId)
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
        this.broadcast({
          event: 'agent.install.updated',
          payload: { ...job, logs: [...job.logs] }
        });
        return;
      }
      if (!flushTimer) {
        flushTimer = setTimeout(() => {
          flushTimer = null;
          lastBroadcastAt = Date.now();
          this.broadcast({
            event: 'agent.install.updated',
            payload: { ...job, logs: [...job.logs] }
          });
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

  evaluateAgentGroupEligibility(agent: AgentDetection): AgentGroupEligibility {
    if (agent.mode === 'builtin') {
      return {
        agentId: agent.id,
        label: agent.label,
        eligible: true,
        reasonCode: 'ok',
        reasonZh: '内置引擎已就绪',
        reasonEn: 'Built-in engine ready',
        usedPercent: 0,
        remainingPercent: 100,
        viaProviderId: null,
        viaProviderName: null,
        quotaLabelZh: '内置引擎',
        quotaLabelEn: 'Built-in'
      };
    }

    if (!agent.available) {
      return {
        agentId: agent.id,
        label: agent.label,
        eligible: false,
        reasonCode: 'not_installed',
        reasonZh: 'CLI 尚未安装，无法加入群聊',
        reasonEn: 'CLI is not installed yet',
        usedPercent: null,
        remainingPercent: null,
        viaProviderId: null,
        viaProviderName: null,
        quotaLabelZh: '未安装',
        quotaLabelEn: 'Not installed'
      };
    }

    const settings = this.store.getSettings();
    const matchingProviders = (settings.providers ?? []).filter(
      (p) =>
        p.enabled &&
        Boolean(p.apiKey?.trim()) &&
        p.targetAgents.includes(agent.id) &&
        Boolean(resolveProviderEndpointForAgent(p, agent.id))
    );
    const agentProfiles = this.store.listQuotaProfiles().filter((p) => p.agentId === agent.id);
    const defaults = this.resolveAgentDefaults(agent.id);

    if (defaults.profileId?.startsWith('provider:')) {
      const provId = defaults.profileId.slice('provider:'.length);
      const activeProv = matchingProviders.find((p) => p.id === provId);
      if (activeProv) {
        return {
          agentId: agent.id,
          label: agent.label,
          eligible: true,
          reasonCode: 'ok',
          reasonZh: `通过第三方服务商 ${activeProv.name} 就绪`,
          reasonEn: `Ready via provider ${activeProv.name}`,
          usedPercent: null,
          remainingPercent: null,
          viaProviderId: activeProv.id,
          viaProviderName: activeProv.name,
          quotaLabelZh: `通道 · ${activeProv.name}`,
          quotaLabelEn: `Via ${activeProv.name}`
        };
      }
    }

    const defaultProfile =
      (defaults.profileId ? agentProfiles.find((p) => p.id === defaults.profileId) : undefined) ??
      agentProfiles.find((p) => p.isDefault) ??
      agentProfiles[0];

    const nativeAuthenticated =
      agent.authStatus === 'ready' ||
      agentProfiles.some((p) => inspectQuotaProfileAuth(p, agent).authenticated);

    if (agent.authStatus === 'proxy_offline' && matchingProviders.length === 0) {
      return {
        agentId: agent.id,
        label: agent.label,
        eligible: false,
        reasonCode: 'proxy_offline',
        reasonZh: '本地代理或服务离线，暂时无法对话',
        reasonEn: 'Proxy or local service is offline',
        usedPercent: null,
        remainingPercent: null,
        viaProviderId: null,
        viaProviderName: null,
        quotaLabelZh: '服务离线',
        quotaLabelEn: 'Offline'
      };
    }

    if (!nativeAuthenticated) {
      if (matchingProviders.length > 0) {
        const prov = matchingProviders[0];
        return {
          agentId: agent.id,
          label: agent.label,
          eligible: true,
          reasonCode: 'ok',
          reasonZh: `通过第三方服务商 ${prov.name} 就绪`,
          reasonEn: `Ready via provider ${prov.name}`,
          usedPercent: null,
          remainingPercent: null,
          viaProviderId: prov.id,
          viaProviderName: prov.name,
          quotaLabelZh: `通道 · ${prov.name}`,
          quotaLabelEn: `Via ${prov.name}`
        };
      }
      return {
        agentId: agent.id,
        label: agent.label,
        eligible: false,
        reasonCode: 'unauthenticated',
        reasonZh: '尚未登录或配置可用凭证，无法加入群聊',
        reasonEn: 'Not signed in and no provider configured',
        usedPercent: null,
        remainingPercent: null,
        viaProviderId: null,
        viaProviderName: null,
        quotaLabelZh: '未登录',
        quotaLabelEn: 'Sign in required'
      };
    }

    const usedPct =
      agent.liveQuotaPercent ??
      agent.quotaWindowPrimary?.usedPercent ??
      defaultProfile?.quotaUsedPercent ??
      null;
    const primaryRemaining =
      agent.quotaWindowPrimary != null
        ? Math.max(0, 100 - agent.quotaWindowPrimary.usedPercent)
        : (defaultProfile?.window5hRemainingPercent ?? null);
    const secondaryRemaining =
      agent.quotaWindowSecondary != null
        ? Math.max(0, 100 - agent.quotaWindowSecondary.usedPercent)
        : (defaultProfile?.windowWeeklyRemainingPercent ?? null);
    const balanceUnavailable =
      agent.balanceInfo?.isAvailable === false ||
      (agent.balanceInfo?.totalBalance != null && agent.balanceInfo.totalBalance <= 0) ||
      (agent.balanceInfo?.quotaWindowPrimary != null &&
        agent.balanceInfo.quotaWindowPrimary.usedPercent >= 100);
    const profileExhausted = defaultProfile?.status === 'exhausted';

    const isNativeExhausted = Boolean(
      profileExhausted ||
        balanceUnavailable ||
        (usedPct !== null && usedPct >= 100) ||
        (primaryRemaining !== null && primaryRemaining <= 0) ||
        (secondaryRemaining !== null && secondaryRemaining <= 0)
    );

    if (isNativeExhausted) {
      const altHealthy = agentProfiles.find(
        (p) =>
          p.id !== defaultProfile?.id &&
          inspectQuotaProfileAuth(p, agent).authenticated &&
          p.status !== 'exhausted' &&
          (p.quotaUsedPercent ?? 0) < 100 &&
          (p.window5hRemainingPercent == null || p.window5hRemainingPercent > 0) &&
          (p.windowWeeklyRemainingPercent == null || p.windowWeeklyRemainingPercent > 0)
      );
      if (altHealthy) {
        const altRem = Math.max(0, Math.round(100 - (altHealthy.quotaUsedPercent ?? 0)));
        return {
          agentId: agent.id,
          label: agent.label,
          eligible: true,
          reasonCode: 'ok',
          reasonZh: `存在可用备用账号（${altHealthy.name}）`,
          reasonEn: `Backup account ready (${altHealthy.name})`,
          usedPercent: altHealthy.quotaUsedPercent ?? 0,
          remainingPercent: altRem,
          viaProviderId: null,
          viaProviderName: null,
          quotaLabelZh: `备用余 ${altRem}%`,
          quotaLabelEn: `Backup ${altRem}%`
        };
      }
      if (matchingProviders.length > 0) {
        const prov = matchingProviders[0];
        return {
          agentId: agent.id,
          label: agent.label,
          eligible: true,
          reasonCode: 'ok',
          reasonZh: `官方额度已尽，已自动切换第三方通道 ${prov.name}`,
          reasonEn: `Official quota exhausted; ready via ${prov.name}`,
          usedPercent: usedPct ?? 100,
          remainingPercent: null,
          viaProviderId: prov.id,
          viaProviderName: prov.name,
          quotaLabelZh: `通道 · ${prov.name}`,
          quotaLabelEn: `Via ${prov.name}`
        };
      }
      return {
        agentId: agent.id,
        label: agent.label,
        eligible: false,
        reasonCode: 'quota_exhausted',
        reasonZh: '当前额度已耗尽（100%），无法加入群聊',
        reasonEn: 'Quota exhausted (100%). Switch account or recharge first.',
        usedPercent: usedPct ?? 100,
        remainingPercent: 0,
        viaProviderId: null,
        viaProviderName: null,
        quotaLabelZh: '额度已尽 100%',
        quotaLabelEn: 'Quota 100% used'
      };
    }

    const computedRemaining =
      primaryRemaining !== null
        ? Math.max(0, Math.min(100, Math.round(primaryRemaining)))
        : usedPct !== null
          ? Math.max(0, Math.min(100, Math.round(100 - usedPct)))
          : null;

    let quotaLabelZh = '已就绪';
    let quotaLabelEn = 'Ready';
    if (agent.balanceInfo?.totalBalance != null) {
      const amt = agent.balanceInfo.totalBalance;
      const sym =
        agent.balanceInfo.currency === 'USD'
          ? '$'
          : agent.balanceInfo.currency === 'CNY'
            ? '¥'
            : '';
      const formatted = amt >= 100 ? String(Math.round(amt)) : amt.toFixed(2).replace(/\.00$/, '');
      quotaLabelZh = `余 ${sym}${formatted}`;
      quotaLabelEn = `${sym}${formatted} left`;
    } else if (agent.balanceInfo?.summaryText?.trim()) {
      quotaLabelZh = agent.balanceInfo.summaryText.trim().slice(0, 18);
      quotaLabelEn = agent.balanceInfo.summaryText.trim().slice(0, 18);
    } else if (computedRemaining !== null && (agent.hasQuotaData || (usedPct ?? 0) > 0)) {
      quotaLabelZh = `余 ${computedRemaining}%`;
      quotaLabelEn = `${computedRemaining}% left`;
    }

    return {
      agentId: agent.id,
      label: agent.label,
      eligible: true,
      reasonCode: 'ok',
      reasonZh: '状态正常，可正常对话',
      reasonEn: 'Ready to converse',
      usedPercent: usedPct,
      remainingPercent: computedRemaining,
      viaProviderId: null,
      viaProviderName: null,
      quotaLabelZh,
      quotaLabelEn
    };
  }

  async listAgentGroupEligibility(refresh = false): Promise<AgentGroupEligibility[]> {
    const agents = await this.detectAgents(refresh, { allowAntigravityCliProbe: refresh });
    return agents.map((a) => this.evaluateAgentGroupEligibility(a));
  }

  private assertGroupMembersEligible(members: ReadonlyArray<AgentGroupMember>): void {
    const detectedList = getCachedAgents() ?? detectAgents();
    const detectedById = new Map(detectedList.map((a) => [a.id, a]));
    const settings = this.store.getSettings();
    const allProfiles = this.store.listQuotaProfiles();

    for (const member of members) {
      if (member.enabled === false) continue;
      const detected = detectedById.get(member.agentId);
      if (!detected) {
        throw new Error(`未找到 Agent "${member.agentId}"，无法加入群聊。`);
      }
      if (detected.mode === 'builtin') continue;
      if (!detected.available) {
        throw new Error(`${detected.label} CLI 尚未安装，无法加入群聊。`);
      }

      if (member.profileId?.startsWith('provider:')) {
        const provId = member.profileId.slice('provider:'.length);
        const prov = (settings.providers ?? []).find(
          (p) =>
            p.id === provId &&
            p.enabled &&
            Boolean(p.apiKey?.trim()) &&
            p.targetAgents.includes(member.agentId) &&
            Boolean(resolveProviderEndpointForAgent(p, member.agentId))
        );
        if (!prov) {
          throw new Error(`${detected.label} 所选第三方通道不可用或未启用，无法加入群聊。`);
        }
        continue;
      }

      if (member.profileId) {
        const profile = allProfiles.find(
          (p) => p.id === member.profileId && p.agentId === member.agentId
        );
        if (profile) {
          const auth = inspectQuotaProfileAuth(profile, detected);
          if (!auth.authenticated) {
            throw new Error(`${detected.label} 账号「${profile.name}」尚未登录，无法加入群聊。`);
          }
          const exhausted =
            profile.status === 'exhausted' ||
            (profile.quotaUsedPercent ?? 0) >= 100 ||
            (profile.window5hRemainingPercent != null && profile.window5hRemainingPercent <= 0) ||
            (profile.windowWeeklyRemainingPercent != null &&
              profile.windowWeeklyRemainingPercent <= 0);
          if (exhausted) {
            throw new Error(
              `${detected.label} 账号「${profile.name}」额度已耗尽，无法加入群聊。`
            );
          }
          continue;
        }
      }

      const eligibility = this.evaluateAgentGroupEligibility(detected);
      if (!eligibility.eligible) {
        throw new Error(`${detected.label} 无法加入群聊：${eligibility.reasonZh}`);
      }
    }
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
      browserOpenedByCli: false,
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
        if (patch.browserOpenedByCli !== undefined) {
          session.browserOpenedByCli = patch.browserOpenedByCli;
        }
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
                  const internetEnv =
                    prov === 'ioa' ? 'ioa' : prov === 'external' ? 'external' : 'internal';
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
            ...(agentId === 'pi' && session.oauthProvider
              ? { PHASOR_PI_PROVIDER: session.oauthProvider }
              : {}),
            ...(agentId === 'omp' && session.oauthProvider
              ? { PHASOR_OMP_PROVIDER: session.oauthProvider }
              : {})
          };
          const labelName =
            input.labelHint?.trim() ||
            (finalEmail
              ? `${finalEmail}${finalPlan && !finalPlan.includes(finalEmail) ? ` (${finalPlan})` : ''}`
              : session.oauthProvider
                ? `${session.oauthProvider} (${detected.label})`
                : `${detected.label} Account`);
          const existing = resolvedProfileId
            ? this.store.getQuotaProfile(resolvedProfileId)
            : undefined;
          const preservePreviousEmail = !(agentId === 'antigravity' && Boolean(input.forceReauth));
          const savedProfile: QuotaProfile = existing
            ? {
                ...existing,
                name: labelName,
                envOverrides: finalEnvOverrides,
                quotaUsedPercent: 0,
                status: 'healthy',
                accountEmail:
                  finalEmail ?? (preservePreviousEmail ? (existing.accountEmail ?? null) : null),
                planLabel: finalPlan ?? existing.planLabel ?? null,
                ...(!preservePreviousEmail
                  ? {
                      window5hRemainingPercent: null,
                      window5hResetsAt: null,
                      windowWeeklyRemainingPercent: null,
                      windowWeeklyResetsAt: null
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
            this.broadcast({
              event: 'quota.updated',
              payload: this.sanitizeQuotaProfile(savedProfile)
            });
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
          this.log(
            'info',
            'login',
            `Completed OAuth login for ${agentId} (${finalEmail ?? savedProfile.name})`
          );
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
    this.broadcast({
      event: 'agent.login.updated',
      payload: { ...session, logs: [...session.logs] }
    });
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

  private clearBrowserActivityIfRunEnded(taskId: string, endedRunId: string): void {
    const cur = this.browserBridge.getActivityState(taskId);
    if (cur.status === 'idle') return;
    if (cur.subagentRunId && cur.subagentRunId === endedRunId) {
      this.browserBridge.clearActivityState(taskId);
      return;
    }
    const stillRunning = this.store
      .listRuns(taskId)
      .some((r) => r.id !== endedRunId && r.status === 'running');
    if (!stillRunning) {
      this.browserBridge.clearActivityState(taskId);
    }
  }

  private forceFinalizeCancelledRun(
    runId: string,
    reason = 'Stopped by user.',
    opts?: { silent?: boolean }
  ): Run | null {
    const existing = this.store.getRun(runId);
    if (!existing) return null;
    const isSilent = Boolean(opts?.silent || this.silentlyCancelledRunIds.has(runId));

    if (existing.status !== 'running' && existing.status !== 'queued') {
      const parentTask = this.store.getTask(existing.taskId);
      if (parentTask && parentTask.status === 'running') {
        const hasOtherRunning = this.store
          .listRuns(parentTask.id)
          .some((r) => r.id !== existing.id && r.status === 'running');
        if (!hasOtherRunning && !this.hasActiveAgentGroupRound(parentTask.id)) {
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
        if (!isSilent || channel === 'thought') {
          this.trees.append(node);
        }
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
      if (
        entry.request.runId === runId ||
        (!entry.request.runId && entry.request.taskId === existing.taskId)
      ) {
        this.resolveUserQuestion(questionId, { answers: {}, cancelled: true });
      }
    }

    const existingNodes = this.trees.list(existing.taskId);
    const hasCancelledNode = existingNodes.some(
      (n) => n.runId === runId && n.type === 'error' && n.title === 'Run Cancelled'
    );
    if (!hasCancelledNode && !isSilent) {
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
    this.clearBrowserActivityIfRunEnded(existing.taskId, runId);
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
    this.notifyRunSettled(cancelledRun);

    return cancelledRun;
  }

  cancelRun(runId: string, opts?: { silent?: boolean; reason?: string }): Run | null {
    const controller = this.activeControllers.get(runId);
    const run = this.store.getRun(runId);
    const reason = opts?.reason ?? 'Stopped by user.';
    if (opts?.silent) {
      this.silentlyCancelledRunIds.add(runId);
    }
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
      if (opts?.silent) {
        this.forceFinalizeCancelledRun(runId, reason, { silent: true });
        return this.store.getRun(runId) ?? run ?? null;
      }
      const watchdog = setTimeout(() => {
        const latest = this.store.getRun(runId);
        if (latest && (latest.status === 'running' || latest.status === 'queued')) {
          this.forceFinalizeCancelledRun(runId, reason, opts);
        }
      }, 1500);
      watchdog.unref?.();
      return run ?? null;
    }
    if (run) {
      return this.forceFinalizeCancelledRun(runId, reason, opts);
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
      isGroupMemberTurn?: boolean;
      rawUserPrompt?: string;
      groupMemberId?: string;
      groupMemberName?: string;
      groupMemberHandle?: string;
      groupTurnRole?: GroupTurnRole;
      groupRoundId?: string;
      reactionTargetNodeId?: string;
    }
  ): Run {
    const task = this.store.getTask(taskId);
    if (!task) {
      throw new Error(`Task not found: ${taskId}`);
    }

    const isPlaceholderTitle = (curTask: Task): boolean => {
      const trimmed = curTask.title.trim();
      if (
        !trimmed ||
        /^(新会话|新建任务|新建群聊|未命名任务|Agent 群聊|New Session|New Task|New Group Chat|Untitled)(\s*\d+)?$/i.test(
          trimmed
        )
      ) {
        return true;
      }
      if (curTask.groupConfig?.enabled && curTask.groupConfig.autoTitlePending === true) {
        return true;
      }
      if (
        curTask.groupConfig?.enabled &&
        curTask.groupConfig.autoTitlePending !== false &&
        curTask.groupConfig.members.length > 0
      ) {
        const names = curTask.groupConfig.members.map((m) => m.name);
        const autoMemberTitle =
          names.length <= 3
            ? names.join(' · ')
            : `${names.slice(0, 2).join(' · ')} +${names.length - 2}`;
        if (trimmed === autoMemberTitle) return true;
      }
      return false;
    };

    if (
      !internalOpts?.isGroupMemberTurn &&
      !internalOpts?.isFork &&
      !internalOpts?.isHandover &&
      !internalOpts?.isDelegationSynthesis &&
      !internalOpts?.isDelegationPlanning &&
      !internalOpts?.isDelegationFollowUp &&
      !internalOpts?.isNativeSlashCommand &&
      !task.groupConfig?.enabled &&
      isPlaceholderTitle(task)
    ) {
      const autoTitle = deriveSmartConversationTitle(input.prompt);
      if (autoTitle) {
        this.updateTask(task.id, { title: autoTitle });
      }
    }

    if (
      task.groupConfig?.enabled &&
      task.groupConfig.members.length > 0 &&
      !internalOpts?.isGroupMemberTurn &&
      !internalOpts?.isFork &&
      !internalOpts?.isHandover &&
      !internalOpts?.isDelegationSynthesis &&
      !internalOpts?.isDelegationPlanning &&
      !internalOpts?.isDelegationFollowUp &&
      !internalOpts?.isNativeSlashCommand
    ) {
      return this.startAgentGroupRound(task, input);
    }

    // Multi-agent delegation parser:
    // - Routes through the Main Agent first as Master Coordinator (plans pipeline vs parallel + crafts rich briefs)
    // - Then launches visual Delegation Cards (pipeline chains outputs step-by-step; parallel runs concurrently)
    // - Finally wakes the Main Agent to synthesize all delegated outcomes
    if (
      !internalOpts?.skipActiveRunConflict &&
      !internalOpts?.isGroupMemberTurn &&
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
      for (const m of rawTrimmed.matchAll(tokenRegex)) {
        const rawMention = m[1];
        const lower = rawMention.toLowerCase();
        if (!specialistHandles.has(lower) && !knownAgentIds.has(lower)) continue;
        const mIdx = m.index ?? 0;
        const atIdx = mIdx + m[0].indexOf('@');
        mentionMatches.push({
          rawMention,
          index: atIdx,
          end: mIdx + m[0].length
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
            idx + 1 < mentionMatches.length
              ? rawBody.replace(connectorTailRegex, '').trim()
              : rawBody;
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
        const reviewPlanRe =
          /(审查|检查|review|audit|分析|排查|定位|找出|找\s*bug|查找|扫描|规划|设计|诊断)/i;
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
    if (
      existingActiveRun &&
      !internalOpts?.autoHopCount &&
      !internalOpts?.skipActiveRunConflict &&
      !internalOpts?.isGroupMemberTurn
    ) {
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
    let specialistMeta: { id: string; handle: string; nameZh: string; nameEn: string } | null =
      null;
    let specialistPreferredModel: string | null = null;

    const specialistMatch =
      internalOpts?.isDelegationFollowUp || internalOpts?.isGroupMemberTurn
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
    } else if (!internalOpts?.isDelegationFollowUp && !internalOpts?.isGroupMemberTurn) {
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

    // Delegated runs execute non-interactively (plan/read-only sandbox when capability === 'readOnly',
    // otherwise full-auto) and inherit concise main-session context + shared workspace brief.
    if (isDelegation) {
      executionMode = internalOpts?.delegationCapability === 'readOnly' ? 'plan' : 'full-auto';
      const contextBlocks: string[] = [];
      const workspaceBrief = this.getCachedWorkspaceBrief(task.worktreePath);
      if (workspaceBrief) {
        contextBlocks.push(workspaceBrief);
      }
      const mainDigest = this.buildMainSessionContextDigest(taskId);
      if (mainDigest) {
        contextBlocks.push(`[主会话最近上下文摘要]\n${mainDigest}`);
      }
      if (internalOpts?.delegationPriorContext) {
        contextBlocks.push(internalOpts.delegationPriorContext);
      }
      if (internalOpts?.delegationCapability === 'readOnly') {
        contextBlocks.push(
          '[只读硬边界模式] 本次委派处于运行时硬件级只读沙箱保护中：仅允许读取文件、搜索代码和运行只读诊断/测试命令；任何文件修改、新增或删除操作均会被系统直接拦截或自动回滚。'
        );
      }
      contextBlocks.push(
        '[高信噪比结构化交接（推荐）] 完成分析或修改后，可调用 `phasor_submit_report`（或在回复末尾附 `<phasor-handover>{"summary":"...","conclusions":["..."],"touchedFiles":["path#L10"],"risks":["..."],"verification":"..."}</phasor-handover>`）提交高密度结构化交接信封。'
      );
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
    const baseParentId =
      input.parentNodeId !== undefined ? input.parentNodeId : (latestNode?.id ?? null);
    // Pre-run quota-aware auto-switch when explicitly enabled by user and active account is already exhausted
    const accountSettings = this.store.getSettings().accounts;
    if (accountSettings?.autoSwitchOnExhausted && profileId) {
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
            meta: {
              fromAgentId: agentId,
              fromProfileId: profileId,
              toAgentId: alt.agentId,
              toProfileId: alt.profileId
            }
          });
          agentId = alt.agentId;
          profileId = alt.profileId;
        }
      }
    }
    const baseSessionSlotKey = chosenProvider
      ? `${agentId}@provider:${chosenProvider.id}`
      : agentId;
    const sessionSlotKey = internalOpts?.groupMemberId
      ? `member:${internalOpts.groupMemberId}:${baseSessionSlotKey}`
      : baseSessionSlotKey;
    const resumeSessionId = internalOpts?.isDelegationFollowUp
      ? (internalOpts.explicitResumeSessionId ?? null)
      : internalOpts?.isFork || isDelegation
        ? null
        : (task.sessionIds?.[sessionSlotKey] ?? null);

    let autoContextSynced = false;
    let contextSyncedFromAgent: string | null = null;
    if (
      !isDelegation &&
      !internalOpts?.isGroupMemberTurn &&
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

    // Inject concise worker-role boundary hint (& pre-scanned workspace brief on cold start)
    // into dispatched worker sub-topics so workers skip redundant root scans and never sub-delegate spuriously.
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
      const workerBrief = !resumeSessionId
        ? this.getCachedWorkspaceBrief(task.worktreePath)
        : null;
      const prefixBlocks = [PHASOR_WORKER_SUBTOPIC_HINT];
      if (workerBrief && !adapterPrompt.includes('[Phasor Shared Workspace Brief]')) {
        prefixBlocks.push(workerBrief);
      }
      adapterPrompt = `${prefixBlocks.join('\n\n')}\n\n${adapterPrompt}`;
    }

    // Inject lightweight universal inline-preview capability hint when user asks for visual/interactive previews
    if (
      !isDelegation &&
      !internalOpts?.isDelegationFollowUp &&
      !internalOpts?.isHandover &&
      !internalOpts?.isFork &&
      !internalOpts?.isDelegationSynthesis &&
      !internalOpts?.isNativeSlashCommand &&
      shouldInjectInlinePreviewHint(internalOpts?.rawUserPrompt ?? input.prompt) &&
      !adapterPrompt.includes('[Phasor Inline Preview]')
    ) {
      adapterPrompt = `${PHASOR_INLINE_PREVIEW_HINT}\n\n${adapterPrompt}`;
    }

    // Inject Autonomous Supervisor Coordinator prompt when enabled on root tasks
    if (
      !isDelegation &&
      !internalOpts?.isGroupMemberTurn &&
      !internalOpts?.isDelegationFollowUp &&
      !internalOpts?.isHandover &&
      !internalOpts?.isFork &&
      !internalOpts?.isNativeSlashCommand &&
      !task.parentTaskId &&
      !task.groupConfig?.enabled &&
      task.supervisorState?.enabled &&
      task.supervisorState.status !== 'paused' &&
      !adapterPrompt.includes('[Phasor Autonomous Supervisor Mode]')
    ) {
      adapterPrompt = `${buildSupervisorCoordinatorHint(task.supervisorState)}\n\n${adapterPrompt}`;
    }

    // Inject crisp cross-engine delegation vs native subagent routing boundary hint (Zero-RTT contract)
    if (
      !isDelegation &&
      !internalOpts?.isGroupMemberTurn &&
      !internalOpts?.isDelegationFollowUp &&
      !internalOpts?.isHandover &&
      !internalOpts?.isFork &&
      !internalOpts?.isDelegationSynthesis &&
      !internalOpts?.isNativeSlashCommand &&
      !task.parentTaskId &&
      !task.supervisorState?.enabled &&
      !adapterPrompt.includes('[Phasor Routing Rule')
    ) {
      const readyLocalAgents = detectAgents()
        .filter((a) => a.available && a.id !== 'simulator')
        .map((a) => a.id);
      const routingHint = buildDelegationRoutingHint(input.prompt, agentId, {
        availableAgents: readyLocalAgents
      });
      if (routingHint) {
        adapterPrompt = `${routingHint}\n\n${adapterPrompt}`;
      }
    }

    const runId = internalOpts?.existingQueuedRunId ?? crypto.randomUUID();
    const hasEphemeralWorktree = this.ephemeralWorktreeByRunId.has(runId);
    if (isDelegation && hasEphemeralWorktree) {
      adapterPrompt = `[并发写临时隔离工作树] 当前阶段存在多个并发写入智能体，系统已为你自动挂载独立的临时 Git 工作树，执行完成后会自动按三路归并（3-Way Merge）将你的变更合入主工作区并附带独立署名 Diff；请专注修改你负责的文件范围。\n\n${adapterPrompt}`;
    }
    const now = new Date().toISOString();
    if (internalOpts?.delegationCapability) {
      this.delegationCapabilityByRunId.set(runId, internalOpts.delegationCapability);
      if (this.delegationCapabilityByRunId.size > 400) {
        const oldestCapKey = this.delegationCapabilityByRunId.keys().next().value;
        if (oldestCapKey) this.delegationCapabilityByRunId.delete(oldestCapKey);
      }
    }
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
      groupMemberId: internalOpts?.groupMemberId ?? null,
      groupMemberName: internalOpts?.groupMemberName ?? null,
      groupMemberHandle: internalOpts?.groupMemberHandle ?? null,
      groupTurnRole: internalOpts?.groupTurnRole ?? null,
      groupRoundId: internalOpts?.groupRoundId ?? null,
      startedAt: now,
      endedAt: null
    };
    if (internalOpts?.reactionTargetNodeId) {
      this.groupReactionTargetByRunId.set(runId, internalOpts.reactionTargetNodeId);
    }
    this.store.upsertRun(run);
    this.broadcast({ event: 'run.updated', payload: run });

    if (
      isDelegation ||
      internalOpts?.isGroupMemberTurn ||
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
                  : {}),
                ...(hasEphemeralWorktree ? { isolatedEphemeralWorktree: true } : {})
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
          ...(autoContextSynced ? { autoContextSynced: true, contextSyncedFromAgent } : {}),
          resumeSessionId
        }
      });
      entryNodeId = entryNode.id;
    }

    if (internalOpts?.delegationBatchId) {
      const batch = this.delegationBatches.get(internalOpts.delegationBatchId);
      if (batch) {
        batch.pendingRunIds.add(runId);
        batch.interruptedRunIds.delete(runId);
        batch.status = 'running';
        this.runToDelegationBatch.set(runId, batch.batchId);
        this.persistDelegationBatch(batch.batchId);
      }
    }

    const isolatedDelegationSession = Boolean(isDelegation || internalOpts?.isDelegationFollowUp);
    const delegationThreadRootRunId =
      internalOpts?.delegationThreadRootRunId ?? (isDelegation ? runId : undefined);
    void this.executeRun(task, run, entryNodeId, resumeSessionId, internalOpts?.autoHopCount ?? 0, {
      isolatedDelegationSession,
      delegationThreadRootRunId
    });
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

  listAgentSlashCommands(agentId: AgentId, taskId?: string): AgentSlashCommand[] {
    const task = taskId ? this.store.getTask(taskId) : undefined;
    let skills: DiscoveredSkill[] = [];
    try {
      skills = this.listSkills();
    } catch {
      // Ignore skill discovery errors
    }
    return listMergedAgentSlashCommands({
      agentId,
      worktreePath: task?.worktreePath ?? null,
      dynamicNativeCommands: this.nativeCommandsByAgent.get(agentId) ?? [],
      skills
    });
  }

  async executeSlashCommand(
    taskId: string,
    input: ExecuteSlashCommandInput
  ): Promise<ExecuteSlashCommandResult> {
    const task = this.store.getTask(taskId);
    if (!task) {
      throw new Error(`Task not found: ${taskId}`);
    }
    return executeTaskSlashCommand({
      task,
      input,
      effectiveCommands: this.listAgentSlashCommands(task.activeAgentId, taskId),
      allNodes: this.trees.list(taskId),
      allRuns: this.store.listRuns(taskId),
      providers: this.store.getSettings().providers ?? [],
      getQuotaProfile: (profileId) => this.store.getQuotaProfile(profileId),
      upsertTaskAndBroadcast: (updatedTask) => {
        this.store.upsertTask(updatedTask);
        this.broadcast({ event: 'task.updated', payload: updatedTask });
      },
      updateTask: (id, patch) => this.updateTask(id, patch),
      upsertRunAndBroadcast: (markerRun) => {
        this.store.upsertRun(markerRun);
        this.broadcast({ event: 'run.updated', payload: markerRun });
      },
      appendNode: (node) => this.appendNode(node),
      startRun: (id, runInput, internalOpts) => this.startRun(id, runInput, internalOpts),
      log: (level, message) => this.log(level, 'slash', message)
    });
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
        (p) =>
          p.id === exhaustedProfile.fallbackProfileId &&
          p.status !== 'exhausted' &&
          availableAgents.has(p.agentId)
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

    if (
      exhaustedProfile?.fallbackAgentId &&
      availableAgents.has(exhaustedProfile.fallbackAgentId)
    ) {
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
      const simProfile = allProfiles.find(
        (p) => p.agentId === 'simulator' && p.status !== 'exhausted'
      );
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
      if (!m?.trim()) return false;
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
      selection.profileId !== undefined
        ? selection.profileId
        : (existing?.defaultProfileId ?? null);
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
      ...(existing?.autoAcpFallback !== undefined
        ? { autoAcpFallback: existing.autoAcpFallback }
        : {})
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

  private resolveUnifiedProvider(
    agentId: AgentId,
    profileId: string | null
  ): UnifiedProvider | undefined {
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

  private notifyRunSettled(run: Run): void {
    this.groupReactionTargetByRunId.delete(run.id);
    const waiters = this.runSettledWaiters.get(run.id);
    if (!waiters || waiters.length === 0) return;
    this.runSettledWaiters.delete(run.id);
    for (const resolve of waiters) {
      try {
        resolve(run);
      } catch {
        // Ignore waiter errors
      }
    }
  }

  private waitForRunSettled(runId: string): Promise<Run> {
    const cur = this.store.getRun(runId);
    if (cur && cur.status !== 'running' && cur.status !== 'queued') {
      return Promise.resolve(cur);
    }
    return new Promise<Run>((resolve) => {
      const list = this.runSettledWaiters.get(runId) ?? [];
      list.push(resolve);
      this.runSettledWaiters.set(runId, list);
    });
  }

  private hasActiveAgentGroupRound(taskId: string): boolean {
    const state = this.activeAgentGroupRounds.get(taskId);
    return Boolean(state && !state.cancelled);
  }

  getAgentGroupPresence(taskId: string): AgentGroupPresence {
    const state = this.activeAgentGroupRounds.get(taskId);
    const queued = this.queuedAgentGroupInputs.get(taskId) ?? [];
    if (!state || state.cancelled) {
      return {
        taskId,
        activeRoundId: null,
        phase: 'idle',
        speakingMembers: [],
        listeningMembers: [],
        relayStep: null,
        queuedCount: queued.length,
        queuedPreviews: queued.map((q) => q.prompt.trim().slice(0, 80))
      };
    }
    return {
      taskId,
      activeRoundId: state.roundId,
      phase: state.phase,
      speakingMembers: Array.from(state.speaking.values()),
      listeningMembers: state.listening,
      relayStep: state.relayStep,
      queuedCount: queued.length,
      queuedPreviews: queued.map((q) => q.prompt.trim().slice(0, 80))
    };
  }

  private emitAgentGroupPresence(taskId: string): void {
    this.broadcast({
      event: 'task.group.presence',
      payload: this.getAgentGroupPresence(taskId)
    });
  }

  stopAgentGroupRound(
    taskId: string,
    opts?: { silent?: boolean; reason?: string; preservePartialText?: boolean }
  ): { ok: boolean } {
    const state = this.activeAgentGroupRounds.get(taskId);
    let stoppedAny = false;
    if (state && !state.cancelled) {
      state.cancelled = true;
      state.speaking.clear();
      state.listening = [];
      this.activeAgentGroupRounds.delete(taskId);
      stoppedAny = true;
    }
    if (!opts?.silent) {
      this.queuedAgentGroupInputs.delete(taskId);
    }
    const cancelReason =
      opts?.reason ??
      (opts?.silent ? 'Superseded by user interjection.' : 'Group round stopped by user.');
    for (const r of this.store.listRuns(taskId)) {
      if (r.status === 'running' || r.status === 'queued') {
        const msgKey = `${r.id}:message`;
        const thoughtKey = `${r.id}:thought`;
        const inFlightMsg = this.inFlightNodes.get(msgKey);
        if (inFlightMsg) {
          this.flushPendingDelta(inFlightMsg.id);
          this.inFlightNodes.delete(msgKey);
          const { cleanText } = extractReactionDirectives(inFlightMsg.content);
          if (opts?.preservePartialText !== false && cleanText.length >= 24) {
            inFlightMsg.content = cleanText;
            inFlightMsg.meta = {
              ...(inFlightMsg.meta ?? {}),
              streaming: false,
              interruptedGracefully: true
            };
            this.trees.append(inFlightMsg);
          }
          this.broadcast({
            event: 'node.delta',
            payload: {
              taskId,
              runId: r.id,
              nodeId: inFlightMsg.id,
              delta: '',
              done: true
            }
          });
        }
        const inFlightThought = this.inFlightNodes.get(thoughtKey);
        if (inFlightThought) {
          this.inFlightNodes.delete(thoughtKey);
          this.broadcast({
            event: 'node.delta',
            payload: {
              taskId,
              runId: r.id,
              nodeId: inFlightThought.id,
              delta: '',
              done: true
            }
          });
        }
        // Always cancel group runs silently so soft interjections and "Stop All"
        // never clutter the group conversation with red "Run Cancelled" error boxes.
        this.cancelRun(r.id, { silent: true, reason: cancelReason });
        stoppedAny = true;
      }
    }
    this.emitAgentGroupPresence(taskId);
    return { ok: stoppedAny };
  }

  continueAgentGroupRound(taskId: string, prompt?: string): Run {
    const task = this.store.getTask(taskId);
    if (!task) {
      throw new Error(`Task not found: ${taskId}`);
    }
    if (!task.groupConfig?.enabled || task.groupConfig.members.length === 0) {
      throw new Error('This session is not an Agent Group Chat');
    }
    const customPrompt = prompt?.trim();
    return this.startRun(taskId, {
      prompt: customPrompt || '继续聊一轮',
      continueGroupDiscussion: true,
      activeTurnBehavior: 'steer'
    });
  }

  startNewGroupTopic(
    taskId: string,
    input?: { topicTitle?: string | null }
  ): { task: Task; node: EventNode } | null {
    const task = this.store.getTask(taskId);
    if (!task?.groupConfig?.enabled) return null;

    if (this.hasActiveAgentGroupRound(taskId)) {
      this.stopAgentGroupRound(taskId, {
        silent: true,
        reason: 'Started a new group topic.',
        preservePartialText: true
      });
    }

    const nextSessionIds: Record<string, string> = {};
    for (const [k, v] of Object.entries(task.sessionIds ?? {})) {
      if (!k.startsWith('member:') && k !== task.activeAgentId) {
        nextSessionIds[k] = v;
      }
    }
    disposeAcpSessionPool(`${taskId}:`);

    const liveWorktreeClaims = (task.groupConfig.claims ?? []).filter(
      (c) => Boolean(c.workerTaskId) && (c.status === 'running' || c.status === 'claimed')
    );
    const topicTitle = input?.topicTitle?.trim() || null;

    const updated =
      this.updateTask(taskId, {
        ...(topicTitle ? { title: topicTitle } : {}),
        status: 'review',
        sessionIds: nextSessionIds,
        groupConfig: {
          ...task.groupConfig,
          readCursors: {},
          pinnedDecisions: [],
          claims: liveWorktreeClaims,
          ...(topicTitle ? { autoTitlePending: false } : {})
        }
      } as UpdateTaskInput) ?? task;

    const node = this.appendNode({
      taskId,
      runId: `group-new-topic-${crypto.randomUUID().slice(0, 8)}`,
      parentId: this.trees.getLatestNode(taskId)?.id ?? null,
      type: 'status',
      agentId: task.activeAgentId,
      title: topicTitle ? `新话题：${topicTitle}` : '开启新话题',
      content: topicTitle
        ? `开启新话题「${topicTitle}」，已清空上一话题上下文与状态板`
        : '开启新话题，已清空上一话题上下文与状态板',
      meta: {
        kind: 'group_new_topic',
        sessionCleared: true,
        topicTitle
      }
    });

    return { task: updated, node };
  }

  /**
   * Independently retries a single member in an Agent Group Chat without re-triggering
   * teammates or appending a duplicate user message bubble.
   */
  retryAgentGroupMemberTurn(
    taskId: string,
    memberId: string,
    opts?: { prompt?: string; failedRunId?: string }
  ): Run {
    const task = this.store.getTask(taskId);
    if (!task) {
      throw new Error(`Task not found: ${taskId}`);
    }
    if (!task.groupConfig?.enabled || task.groupConfig.members.length === 0) {
      throw new Error('This session is not an Agent Group Chat');
    }
    if (this.hasActiveAgentGroupRound(taskId)) {
      throw new Error('GROUP_ROUND_BUSY: Another group round is currently running');
    }

    const allMembers = task.groupConfig.members;
    const member = allMembers.find((m) => m.id === memberId);
    if (!member) {
      throw new Error(`Group member not found: ${memberId}`);
    }

    const allNodes = this.trees.list(taskId);
    let latestClearIdx = -1;
    for (let i = allNodes.length - 1; i >= 0; i -= 1) {
      if ((allNodes[i].meta as Record<string, unknown> | undefined)?.sessionCleared) {
        latestClearIdx = i;
        break;
      }
    }
    const topicNodes = latestClearIdx >= 0 ? allNodes.slice(latestClearIdx + 1) : allNodes;

    let targetPromptNode: EventNode | undefined;
    if (opts?.failedRunId) {
      const failedRun = this.store.getRun(opts.failedRunId);
      if (failedRun?.groupRoundId) {
        targetPromptNode = topicNodes.find(
          (n) =>
            n.type === 'prompt' &&
            (n.meta as Record<string, unknown> | undefined)?.isGroupUserPrompt === true &&
            (n.meta as Record<string, unknown> | undefined)?.groupRoundId === failedRun.groupRoundId
        );
      }
    }
    if (!targetPromptNode) {
      for (let i = topicNodes.length - 1; i >= 0; i -= 1) {
        const n = topicNodes[i];
        const meta = n.meta as Record<string, unknown> | undefined;
        if (n.type === 'prompt' && meta?.isGroupUserPrompt === true && !meta?.isGroupContinueMarker) {
          targetPromptNode = n;
          break;
        }
      }
    }

    const rawText = opts?.prompt?.trim() || targetPromptNode?.content?.trim() || '';
    if (!rawText) {
      throw new Error('No user prompt found in the current topic to retry');
    }

    const retryRoundId = `grp-retry-${crypto.randomUUID().slice(0, 8)}`;
    const parentNodeId = targetPromptNode?.id ?? this.trees.getLatestNode(taskId)?.id ?? null;

    this.updateTask(taskId, { status: 'running' });

    const roundState = {
      roundId: retryRoundId,
      cancelled: false,
      phase: 'primary' as AgentGroupPresence['phase'],
      userPrompt: rawText,
      allowRuntimeAutoClaim: false,
      allowParallelImageGen: true,
      allowParallelWorktreeDispatch: false,
      relayStep: null as { current: number; max: number } | null,
      activeWaveRunIds: new Map<string, string>(),
      preemptedMemberIds: new Set<string>(),
      exclusiveClaim: null,
      speaking: new Map<
        string,
        {
          memberId: string;
          name: string;
          agentId: AgentId;
          turnRole: GroupTurnRole;
          activity: string;
        }
      >(),
      listening: [] as Array<{
        memberId: string;
        name: string;
        agentId: AgentId;
        nextRole: GroupTurnRole;
      }>
    };
    roundState.speaking.set(member.id, {
      memberId: member.id,
      name: member.name,
      agentId: member.agentId,
      turnRole: 'primary',
      activity: '重试回复中...'
    });
    this.activeAgentGroupRounds.set(taskId, roundState);

    const { items: timelineBefore } = this.extractGroupTimelineFromNodes(allNodes);
    const preLaunchLastId = timelineBefore[timelineBefore.length - 1]?.id ?? null;

    const memberPrompt = this.buildAgentGroupMemberPrompt({
      task,
      member,
      members: allMembers,
      turnRole: 'primary',
      userPromptText: rawText,
      currentUserPromptNodeId: targetPromptNode?.id ?? null,
      priorRoundReplies: [],
      primaryTargetNames: [member.name],
      replyQuote:
        (targetPromptNode?.meta as Record<string, unknown> | undefined)?.replyQuote as
          | StartRunInput['replyQuote']
          | undefined
    });

    const launched = this.startRun(
      taskId,
      {
        prompt: memberPrompt,
        agentId: member.agentId,
        profileId: member.profileId,
        model: member.model,
        reasoningEffort: member.reasoningEffort,
        executionMode: 'full-auto',
        parentNodeId
      },
      {
        isGroupMemberTurn: true,
        rawUserPrompt: rawText,
        skipActiveRunConflict: true,
        existingQueuedNodeId: targetPromptNode?.id,
        groupMemberId: member.id,
        groupMemberName: member.name,
        groupMemberHandle: member.handle,
        groupTurnRole: 'primary',
        groupRoundId: retryRoundId,
        reactionTargetNodeId: targetPromptNode?.id ?? undefined
      }
    );
    roundState.activeWaveRunIds.set(member.id, launched.id);
    this.emitAgentGroupPresence(taskId);

    void (async () => {
      try {
        await this.waitForRunSettled(launched.id);
        const freshRun = this.store.getRun(launched.id) ?? launched;
        const completed = freshRun.status === 'completed';
        const allNodesAfter = this.trees.list(taskId);
        const artifactsAfter = this.scopeArtifactsAfterLatestClear(
          allNodesAfter,
          this.store.listArtifacts(taskId)
        );
        const {
          items: timelineAfter,
          itemSenderById,
          resolveLegacyCursorId
        } = this.extractGroupTimelineFromNodes(allNodesAfter, artifactsAfter);

        const runNodes = allNodesAfter.filter((n) => n.runId === launched.id);
        const report = collectDelegationRunReport(runNodes, 4000);
        const { decisions: parsedDecisions } = extractReactionDirectives(report);
        const lastMsgNode = [...runNodes]
          .reverse()
          .find((n) => n.type === 'message' && !n.meta?.emptyReplyRecovery);

        if (parsedDecisions.length > 0) {
          for (const decision of parsedDecisions) {
            this.pinGroupDecision(taskId, {
              content: decision,
              sourceNodeId: lastMsgNode?.id ?? null,
              authorMemberId: member.id,
              authorName: member.name
            });
          }
        }

        const latestTaskSnap = this.store.getTask(taskId);
        if (latestTaskSnap?.groupConfig) {
          const nextReadCursors = { ...(latestTaskSnap.groupConfig.readCursors ?? {}) };
          const prevCanonical = resolveLegacyCursorId(nextReadCursors[member.id]);
          const nextCursor = resolveNextGroupReadCursor({
            orderedItemIds: timelineAfter.map((item) => item.id),
            itemSenderById,
            previousCursorId: prevCanonical,
            wavePreLaunchLastId: preLaunchLastId,
            memberId: member.id,
            completed,
            isConcurrentWave: false,
            ownEmittedItemIds: lastMsgNode ? [lastMsgNode.id] : []
          });
          if (nextCursor && nextCursor !== nextReadCursors[member.id]) {
            nextReadCursors[member.id] = nextCursor;
            this.updateTask(taskId, {
              groupConfig: {
                ...latestTaskSnap.groupConfig,
                readCursors: nextReadCursors
              }
            });
          }
        }
      } finally {
        this.releaseGroupRoundResourceLocks(taskId, retryRoundId);
        const curState = this.activeAgentGroupRounds.get(taskId);
        if (curState?.roundId === retryRoundId) {
          this.activeAgentGroupRounds.delete(taskId);
          this.emitAgentGroupPresence(taskId);
          const stillRunning = this.store
            .listRuns(taskId)
            .some((r) => r.status === 'running');
          if (!stillRunning) {
            this.updateTask(taskId, { status: 'review' });
          }
        }
      }
    })();

    return launched;
  }

  toggleTaskNodeReaction(
    taskId: string,
    nodeId: string,
    input: ToggleTaskNodeReactionInput
  ): Task | null {
    const task = this.store.getTask(taskId);
    if (!task) return null;
    const currentMap = { ...(task.nodeReactions ?? {}) };
    const prevList = currentMap[nodeId] ?? [];
    const nextList = toggleMessageReaction(prevList, {
      emoji: input.emoji,
      actorId: input.actorId || 'user',
      actorName: input.actorName || 'You'
    });
    if (nextList.length > 0) {
      currentMap[nodeId] = nextList;
    } else {
      delete currentMap[nodeId];
    }
    return this.updateTask(taskId, { nodeReactions: currentMap });
  }

  private addAutoTaskNodeReaction(
    taskId: string,
    nodeId: string,
    input: { emoji: string; actorId: string; actorName: string }
  ): void {
    const task = this.store.getTask(taskId);
    if (!task) return;
    const currentMap = { ...(task.nodeReactions ?? {}) };
    const prevList = currentMap[nodeId] ?? [];
    currentMap[nodeId] = toggleMessageReaction(prevList, input, 'add');
    this.updateTask(taskId, { nodeReactions: currentMap });
  }

  getRun(id: string): Run | undefined {
    return this.store.getRun(id);
  }

  acquireGroupRoundResourceLock(
    ctx: { taskId?: string; runId?: string } | undefined,
    resource: 'browser' | 'computer'
  ): { acquired: true } | { acquired: false; ownerName: string; ownerAgentId: AgentId } {
    if (!ctx?.runId) return { acquired: true };
    const callerRun = this.store.getRun(ctx.runId);
    if (!callerRun?.groupRoundId || !callerRun.groupMemberId) {
      return { acquired: true };
    }
    if (callerRun.groupTurnRole === 'banter') {
      return {
        acquired: false,
        ownerName: '本轮主执行成员',
        ownerAgentId: callerRun.agentId
      };
    }
    const taskId = callerRun.taskId;
    const key = `${taskId}:${callerRun.groupRoundId}:${resource}`;
    const existing = this.groupRoundResourceLocks.get(key);
    if (existing) {
      if (existing.memberId === callerRun.groupMemberId) {
        return { acquired: true };
      }
      return {
        acquired: false,
        ownerName: existing.memberName,
        ownerAgentId: existing.agentId
      };
    }
    this.groupRoundResourceLocks.set(key, {
      memberId: callerRun.groupMemberId,
      memberName: callerRun.groupMemberName ?? callerRun.agentId,
      agentId: callerRun.agentId
    });
    // Physical host locks (browser/computer) are ALWAYS exclusive per round.
    // In single-owner open rounds, also auto-claim to smoothly move peers into bystander mode;
    // in explicit multi-member parallel worktree splits, hold the physical lock ONLY without
    // cancelling teammates who are coding independently in isolated Git Worktrees!
    const roundState = this.activeAgentGroupRounds.get(taskId);
    if (!roundState?.allowParallelWorktreeDispatch) {
      this.tryAutoClaimExclusiveGroupAction(
        taskId,
        callerRun,
        resource === 'browser' ? 'phasor_browser_navigate' : 'phasor_computer_action',
        'execute',
        ''
      );
    }
    return { acquired: true };
  }

  private classifyExclusiveGroupTool(
    toolName: string,
    acpKind: string | undefined,
    content: string,
    allowParallelImageGen: boolean
  ): 'browser' | 'computer' | 'workspace_edit' | 'image_gen' | null {
    const tn = toolName.trim().toLowerCase();
    const hay = `${tn} ${content.slice(0, 400).toLowerCase()}`;
    if (
      /^(?:mcp__phasor-workbench__)?phasor_browser_|browser_navigate|browser_click|browser_type/.test(
        tn
      )
    ) {
      return 'browser';
    }
    if (/^(?:mcp__phasor-workbench__)?phasor_computer_|^cua_repl$|computer_click|computer_type/.test(tn)) {
      return 'computer';
    }
    if (
      acpKind === 'edit' ||
      acpKind === 'delete' ||
      acpKind === 'move' ||
      /^(?:write_file|edit_file|replace_file_content|multi_replace_file_content|apply_patch|write|edit|multiedit|notebookedit)$/.test(
        tn
      )
    ) {
      return 'workspace_edit';
    }
    const isImageGen =
      /image[-_ ]?gen|generate[-_ ]?image|text[-_ ]?to[-_ ]?image|imagen|nanobanana|dall[-_ ]?e|t2i|draw[-_ ]?image|create[-_ ]?image|photo\s*generator|image-generator/.test(
        hay
      ) ||
      (/invoke_subagent|subagent/.test(tn) &&
        /generate\s+(?:a\s+)?[^\n]{0,40}\b(?:photo|photograph|image|picture|illustration)\b/.test(
          hay
        ));
    if (isImageGen && !allowParallelImageGen) {
      return 'image_gen';
    }
    return null;
  }

  private preemptGroupPeersOnClaim(
    taskId: string,
    roundId: string,
    winner: {
      memberId: string;
      memberName: string;
      memberHandle: string;
      agentId: AgentId;
      title: string;
    }
  ): void {
    const roundState = this.activeAgentGroupRounds.get(taskId);
    if (!roundState || roundState.roundId !== roundId) return;
    if (!roundState.exclusiveClaim) {
      roundState.exclusiveClaim = winner;
    }
    for (const [peerMemberId, peerRunId] of Array.from(roundState.activeWaveRunIds.entries())) {
      if (peerMemberId === winner.memberId) continue;
      roundState.preemptedMemberIds.add(peerMemberId);
      roundState.speaking.delete(peerMemberId);
      const peerRun = this.store.getRun(peerRunId);
      if (peerRun && (peerRun.status === 'running' || peerRun.status === 'queued')) {
        this.cancelRun(peerRunId, {
          silent: true,
          reason: `Yielded to ${winner.memberName}`
        });
      }
    }
    this.emitAgentGroupPresence(taskId);
  }

  private tryAutoClaimExclusiveGroupAction(
    taskId: string,
    run: Run,
    toolName: string,
    acpKind: string | undefined,
    content: string
  ): 'none' | 'owner' | 'preempted' {
    if (!run.groupRoundId || !run.groupMemberId) return 'none';
    const roundState = this.activeAgentGroupRounds.get(taskId);
    if (!roundState || roundState.roundId !== run.groupRoundId || roundState.cancelled) {
      return 'none';
    }
    if (!roundState.allowRuntimeAutoClaim) return 'none';
    if (run.groupTurnRole === 'banter') {
      // Bystander banter turns must never run exclusive side-effect tools
      this.cancelRun(run.id, { silent: true, reason: 'Blocked tool in bystander turn' });
      return 'preempted';
    }

    const kind = this.classifyExclusiveGroupTool(
      toolName,
      acpKind,
      content,
      roundState.allowParallelImageGen
    );
    if (!kind) return 'none';

    if (roundState.exclusiveClaim) {
      if (roundState.exclusiveClaim.memberId === run.groupMemberId) {
        return 'owner';
      }
      roundState.preemptedMemberIds.add(run.groupMemberId);
      roundState.speaking.delete(run.groupMemberId);
      this.cancelRun(run.id, {
        silent: true,
        reason: `Yielded to ${roundState.exclusiveClaim.memberName}`
      });
      this.emitAgentGroupPresence(taskId);
      return 'preempted';
    }

    const claimTitle =
      deriveSmartConversationTitle(roundState.userPrompt, 32) ||
      roundState.userPrompt.trim().slice(0, 32) ||
      'Group Task';
    const winner = {
      memberId: run.groupMemberId,
      memberName: run.groupMemberName ?? run.agentId,
      memberHandle: run.groupMemberHandle ?? run.agentId,
      agentId: run.agentId,
      title: claimTitle
    };
    roundState.exclusiveClaim = winner;

    try {
      this.claimGroupTask(taskId, {
        claimKey: 'main',
        title: claimTitle,
        prompt: roundState.userPrompt,
        memberId: winner.memberId,
        agentId: winner.agentId,
        roundId: roundState.roundId,
        spawnWorktree: false
      });
    } catch {
      // Non-fatal: still enforce exclusive peer preemption
    }
    this.preemptGroupPeersOnClaim(taskId, roundState.roundId, winner);
    return 'owner';
  }

  private releaseGroupRoundResourceLocks(taskId: string, roundId: string): void {
    const prefix = `${taskId}:${roundId}:`;
    for (const key of Array.from(this.groupRoundResourceLocks.keys())) {
      if (key.startsWith(prefix)) {
        this.groupRoundResourceLocks.delete(key);
      }
    }
  }

  listGroupTaskClaims(taskId: string): AgentGroupTaskClaim[] {
    const task = this.store.getTask(taskId);
    const claims = task?.groupConfig?.claims ?? [];
    const activeRoundId = this.activeAgentGroupRounds.get(taskId)?.roundId ?? null;
    return claims.map((claim) => {
      if (claim.status === 'released') return claim;
      if (!claim.workerTaskId) {
        if (
          (claim.status === 'running' || claim.status === 'claimed') &&
          claim.roundId &&
          claim.roundId !== activeRoundId
        ) {
          return { ...claim, status: 'completed' as const };
        }
        return claim;
      }
      const worker = this.store.getTask(claim.workerTaskId);
      if (!worker) return claim;
      const runs = this.store.listRuns(worker.id);
      const latestRun = runs[runs.length - 1];
      let liveStatus = claim.status;
      if (latestRun?.status === 'running' || latestRun?.status === 'queued') {
        liveStatus = 'running';
      } else if (latestRun?.status === 'completed' || worker.status === 'done' || worker.status === 'review') {
        liveStatus = 'completed';
      } else if (latestRun?.status === 'failed' || latestRun?.status === 'cancelled') {
        liveStatus = 'failed';
      }
      return liveStatus === claim.status ? claim : { ...claim, status: liveStatus };
    });
  }

  claimGroupTask(
    taskId: string,
    input: {
      claimKey?: string | null;
      title: string;
      prompt: string;
      memberId?: string | null;
      agentId?: AgentId | null;
      roundId?: string | null;
      spawnWorktree?: boolean;
    }
  ): {
    claimed: boolean;
    claim: AgentGroupTaskClaim;
    alreadyClaimedBy?: AgentGroupTaskClaim;
    workerTaskId?: string | null;
    runId?: string | null;
    reason?: string;
  } {
    const task = this.store.getTask(taskId);
    if (!task) {
      throw new Error(`Task not found: ${taskId}`);
    }
    if (!task.groupConfig?.enabled || task.groupConfig.members.length === 0) {
      throw new Error('This session is not an Agent Group Chat');
    }

    const members = task.groupConfig.members;
    const claimant =
      (input.memberId ? members.find((m) => m.id === input.memberId) : undefined) ??
      (input.agentId ? members.find((m) => m.agentId === input.agentId) : undefined) ??
      members[0];

    const normalizeKey = (raw?: string | null): string => {
      const cleaned = (raw ?? '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9\u4e00-\u9fa5_-]+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '');
      return cleaned || 'main';
    };
    const normalizeTitle = (raw: string): string =>
      raw
        .trim()
        .toLowerCase()
        .replace(/[\s\-_.,，。:：;；/\\|]+/g, '');

    const claimKey = normalizeKey(input.claimKey);
    const title = input.title.trim() || 'Group Task';
    const normTitle = normalizeTitle(title);
    const activeRoundId =
      input.roundId ?? this.activeAgentGroupRounds.get(taskId)?.roundId ?? null;

    const liveClaims = this.listGroupTaskClaims(taskId);
    const activeClaims = liveClaims.filter(
      (c) => c.status === 'claimed' || c.status === 'running'
    );

    const hasSameActionDomain = (a: string, b: string): boolean => {
      const domains = [
        /browser|浏览器|网页|搜索|百度|bing|google|chrome/,
        /computer|桌面|电脑|窗口|点击|uia/,
        /deploy|部署|发布|build|打包/,
        /commit|push|提交|推送|merge|合并/
      ];
      const la = a.toLowerCase();
      const lb = b.toLowerCase();
      return domains.some((re) => re.test(la) && re.test(lb));
    };

    const isGenericClaimKey = (k: string): boolean =>
      k === 'main' || k === 'default' || k === 'task';
    const isParallelWorktreeClaim = input.spawnWorktree === true && !isGenericClaimKey(claimKey);

    const conflict = activeClaims.find((existing) => {
      const existingKey = normalizeKey(existing.claimKey);
      const existingNormTitle = normalizeTitle(existing.title);
      if (existingKey === claimKey) {
        return true;
      }
      if (normTitle && existingNormTitle && normTitle === existingNormTitle) {
        return true;
      }
      if (activeRoundId && existing.roundId === activeRoundId) {
        if (hasSameActionDomain(`${existing.claimKey} ${existing.title}`, `${claimKey} ${title}`)) {
          return true;
        }
        // Distinct scoped parallel worktree subtasks never conflict with each other;
        // generic single-owner keys ("main"/"default"/"task") remain mutually exclusive per round.
        if (isParallelWorktreeClaim && existing.workerTaskId && !isGenericClaimKey(existingKey)) {
          return false;
        }
        if (isGenericClaimKey(existingKey) || isGenericClaimKey(claimKey)) {
          return true;
        }
      }
      return false;
    });

    if (conflict) {
      return {
        claimed: false,
        claim: conflict,
        alreadyClaimedBy: conflict,
        workerTaskId: conflict.workerTaskId,
        reason: `该任务已被 ${conflict.claimedByName} (@${conflict.claimedByHandle}) 认领并执行中，请勿重复认领或重复执行。`
      };
    }

    const now = new Date().toISOString();
    const newClaim: AgentGroupTaskClaim = {
      id: `claim-${crypto.randomUUID().slice(0, 8)}`,
      claimKey,
      title,
      claimedByMemberId: claimant.id,
      claimedByName: claimant.name,
      claimedByHandle: claimant.handle,
      claimedByAgentId: claimant.agentId,
      workerTaskId: null,
      status: 'running',
      roundId: activeRoundId,
      createdAt: now,
      updatedAt: now
    };

    // Atomically persist claim BEFORE spawning worker so concurrent tool calls immediately observe the lock
    const nextClaims = [...liveClaims.slice(-39), newClaim];
    this.updateTask(taskId, {
      groupConfig: {
        ...task.groupConfig,
        claims: nextClaims
      }
    });

    let workerTaskId: string | null = null;
    let runId: string | null = null;
    if (input.spawnWorktree !== false) {
      try {
        const spawned = this.spawnWorkerSubTopic(taskId, {
          title,
          agentId: claimant.agentId,
          prompt: input.prompt.trim() || title,
          worktreeMode: 'isolated',
          ...(claimant.model ? { model: claimant.model } : {}),
          autoReportToParent: true,
          autoWakeParent: false
        });
        workerTaskId = spawned.worker.id;
        runId = spawned.run?.id ?? null;

        const latestAfterSpawn = this.store.getTask(taskId);
        if (latestAfterSpawn?.groupConfig) {
          const updatedClaims = (latestAfterSpawn.groupConfig.claims ?? []).map((c) =>
            c.id === newClaim.id
              ? { ...c, workerTaskId, updatedAt: new Date().toISOString() }
              : c
          );
          this.updateTask(taskId, {
            groupConfig: {
              ...latestAfterSpawn.groupConfig,
              claims: updatedClaims
            }
          });
        }
        newClaim.workerTaskId = workerTaskId;
      } catch (err) {
        console.warn('[Phasor] claimGroupTask worktree spawn failed, falling back to in-room claim:', err);
      }
    }

    const claimedNode: EventNode = {
      id: crypto.randomUUID(),
      taskId,
      runId: 'group-task-claim',
      parentId: this.trees.getLatestNode(taskId)?.id ?? null,
      type: 'status',
      agentId: claimant.agentId,
      title: `${claimant.name} 认领了任务`,
      content: `${claimant.name} 认领了任务「${title}」${workerTaskId ? '（独立 Worktree 并行）' : ''}`,
      meta: {
        kind: 'group_task_claimed',
        claimId: newClaim.id,
        claimKey: newClaim.claimKey,
        claimTitle: title,
        claimedByMemberId: claimant.id,
        claimedByName: claimant.name,
        claimedByHandle: claimant.handle,
        workerTaskId,
        parallelWorktree: Boolean(workerTaskId && isParallelWorktreeClaim)
      },
      createdAt: new Date().toISOString()
    };
    this.trees.append(claimedNode);
    this.broadcast({ event: 'node.appended', payload: claimedNode });

    if (activeRoundId && !isParallelWorktreeClaim) {
      this.preemptGroupPeersOnClaim(taskId, activeRoundId, {
        memberId: claimant.id,
        memberName: claimant.name,
        memberHandle: claimant.handle,
        agentId: claimant.agentId,
        title
      });
    }

    return {
      claimed: true,
      claim: newClaim,
      workerTaskId,
      runId
    };
  }

  spawnAgentGroupWorktreeTask(
    taskId: string,
    input: SpawnAgentGroupWorktreeInput
  ): { worker: Task; run: Run | null } {
    const task = this.store.getTask(taskId);
    if (!task) {
      throw new Error(`Task not found: ${taskId}`);
    }
    const members = task.groupConfig?.members ?? [];
    const matchedMember = input.memberId
      ? members.find((m) => m.id === input.memberId)
      : input.agentId
        ? members.find((m) => m.agentId === input.agentId)
        : members[0];
    const resolvedAgentId = input.agentId ?? matchedMember?.agentId ?? task.activeAgentId;
    const resolvedModel =
      input.model !== undefined ? input.model : (matchedMember?.model ?? undefined);

    return this.spawnWorkerSubTopic(taskId, {
      title: input.title.trim(),
      agentId: resolvedAgentId,
      prompt: input.prompt.trim(),
      worktreeMode: 'isolated',
      ...(resolvedModel ? { model: resolvedModel } : {}),
      autoReportToParent: true,
      autoWakeParent: false
    });
  }

  pinGroupDecision(
    taskId: string,
    input: {
      content: string;
      sourceNodeId?: string | null;
      authorMemberId?: string | null;
      authorName?: string | null;
    }
  ): AgentGroupPinnedDecision | null {
    const task = this.store.getTask(taskId);
    if (!task?.groupConfig?.enabled) return null;
    const cleaned = input.content.replace(/\s+/g, ' ').trim();
    if (cleaned.length < 3) return null;
    const clipped = cleaned.length > 220 ? `${cleaned.slice(0, 219).trimEnd()}…` : cleaned;
    const existing = task.groupConfig.pinnedDecisions ?? [];
    const norm = clipped.toLowerCase();
    const duplicate = existing.find((d) => d.content.trim().toLowerCase() === norm);
    if (duplicate) return duplicate;

    const created: AgentGroupPinnedDecision = {
      id: `dec-${crypto.randomUUID().slice(0, 8)}`,
      content: clipped,
      sourceNodeId: input.sourceNodeId ?? null,
      authorMemberId: input.authorMemberId ?? null,
      authorName: input.authorName ?? null,
      createdAt: new Date().toISOString()
    };
    const nextDecisions = [...existing, created].slice(-12);
    this.updateTask(taskId, {
      groupConfig: {
        ...task.groupConfig,
        pinnedDecisions: nextDecisions
      }
    });
    return created;
  }

  unpinGroupDecision(taskId: string, decisionId: string): Task | null {
    const task = this.store.getTask(taskId);
    if (!task?.groupConfig?.enabled) return null;
    const existing = task.groupConfig.pinnedDecisions ?? [];
    const nextDecisions = existing.filter((d) => d.id !== decisionId);
    if (nextDecisions.length === existing.length) return task;
    return this.updateTask(taskId, {
      groupConfig: {
        ...task.groupConfig,
        pinnedDecisions: nextDecisions
      }
    });
  }

  searchGroupHistory(
    taskId: string,
    opts: SearchGroupTimelineHistoryOptions = {}
  ): ReturnType<typeof searchGroupTimelineHistory> {
    const task = this.store.getTask(taskId);
    if (!task?.groupConfig?.enabled) {
      return { totalTimelineItems: 0, totalMatches: 0, offset: 0, limit: 10, hits: [] };
    }
    const allNodes = this.trees.list(taskId);
    const artifacts = this.store.listArtifacts(taskId);
    const { items } = this.extractGroupTimelineFromNodes(allNodes, artifacts);
    return searchGroupTimelineHistory(items, opts);
  }

  getGroupStateSnapshot(taskId: string): {
    taskId: string;
    title: string;
    members: Array<{
      id: string;
      name: string;
      handle: string;
      agentId: AgentId;
      roleSummary: string;
      enabled: boolean;
      hasActiveNativeSession: boolean;
      readCursorId: string | null;
    }>;
    pinnedDecisions: AgentGroupPinnedDecision[];
    claims: AgentGroupTaskClaim[];
    recentArtifacts: Array<{
      id: string;
      filePath: string;
      changeType: string;
      summary: string;
      createdAt: string;
    }>;
    workerOutcomes: Array<{ title: string; status: string; changedFiles: string[] }>;
    totalTimelineItems: number;
  } | null {
    const task = this.store.getTask(taskId);
    if (!task?.groupConfig?.enabled) return null;
    const allNodes = this.trees.list(taskId);
    const artifacts = this.scopeArtifactsAfterLatestClear(allNodes, this.store.listArtifacts(taskId));
    const { items, workerOutcomes, resolveLegacyCursorId } = this.extractGroupTimelineFromNodes(
      allNodes,
      artifacts
    );
    let lastClearItemIdx = -1;
    for (let i = items.length - 1; i >= 0; i -= 1) {
      if (items[i].kind === 'boundary_clear') {
        lastClearItemIdx = i;
        break;
      }
    }
    const activeTopicItems = lastClearItemIdx >= 0 ? items.slice(lastClearItemIdx + 1) : items;
    return {
      taskId: task.id,
      title: task.title,
      members: task.groupConfig.members.map((m) => ({
        id: m.id,
        name: m.name,
        handle: m.handle,
        agentId: m.agentId,
        roleSummary: m.roleSummary ?? '',
        enabled: m.enabled !== false,
        hasActiveNativeSession: this.hasActiveGroupMemberSession(task, m),
        readCursorId: resolveLegacyCursorId(task.groupConfig?.readCursors?.[m.id])
      })),
      pinnedDecisions: task.groupConfig.pinnedDecisions ?? [],
      claims: task.groupConfig.claims ?? [],
      recentArtifacts: artifacts.slice(-12).map((a) => ({
        id: a.id,
        filePath: a.filePath,
        changeType: a.changeType,
        summary: a.summary,
        createdAt: a.createdAt
      })),
      workerOutcomes,
      totalTimelineItems: activeTopicItems.filter(
        (i) => i.kind !== 'boundary_clear' && i.kind !== 'boundary_compact'
      ).length
    };
  }

  private scopeArtifactsAfterLatestClear(
    allNodes: ReadonlyArray<EventNode>,
    artifacts: ReadonlyArray<Artifact>
  ): Artifact[] {
    let latestClearIdx = -1;
    for (let i = allNodes.length - 1; i >= 0; i -= 1) {
      const meta = allNodes[i].meta as Record<string, unknown> | undefined;
      if (meta?.sessionCleared) {
        latestClearIdx = i;
        break;
      }
    }
    if (latestClearIdx < 0) return [...artifacts];
    const clearNode = allNodes[latestClearIdx];
    const postClearNodeIds = new Set(allNodes.slice(latestClearIdx + 1).map((n) => n.id));
    return artifacts.filter((art) => {
      if (art.sourceNodeId && postClearNodeIds.has(art.sourceNodeId)) return true;
      if (art.sourceNodeId && !postClearNodeIds.has(art.sourceNodeId)) {
        const existsBefore = allNodes.slice(0, latestClearIdx + 1).some((n) => n.id === art.sourceNodeId);
        if (existsBefore) return false;
      }
      return art.createdAt > clearNode.createdAt;
    });
  }

  private extractGroupTimelineFromNodes(
    allNodes: ReadonlyArray<EventNode>,
    artifacts: ReadonlyArray<Artifact> = []
  ): {
    items: GroupContextTimelineItem[];
    itemSenderById: Map<string, string | null>;
    itemRunIdById: Map<string, string>;
    toolDigestByRunId: Map<string, string[]>;
    artifactRefsByRunId: Map<string, string[]>;
    workerOutcomes: Array<{ title: string; status: string; changedFiles: string[] }>;
    resolveLegacyCursorId: (rawCursorId?: string | null) => string | null;
  } {
    // Track latest /clear or new-topic boundary so old workerOutcomes never leak into a new topic's board
    let latestClearIdx = -1;
    for (let i = allNodes.length - 1; i >= 0; i -= 1) {
      const meta = allNodes[i].meta as Record<string, unknown> | undefined;
      if (meta?.sessionCleared) {
        latestClearIdx = i;
        break;
      }
    }

    // Pre-pass: aggregate factual tool execution counts, artifact paths, and last message per runId
    const toolCountsByRunId = new Map<string, Map<string, number>>();
    const artifactSetsByRunId = new Map<string, Set<string>>();
    const lastMessageNodeIdByRunId = new Map<string, string>();
    const workerOutcomes: Array<{ title: string; status: string; changedFiles: string[] }> = [];

    const addRunArtifact = (runId: string | null | undefined, filePath: string | null | undefined) => {
      if (!runId || !filePath?.trim()) return;
      let set = artifactSetsByRunId.get(runId);
      if (!set) {
        set = new Set<string>();
        artifactSetsByRunId.set(runId, set);
      }
      set.add(filePath.trim());
    };

    for (const art of artifacts) {
      addRunArtifact(art.runId, art.filePath);
    }

    for (const node of allNodes) {
      const meta = node.meta as Record<string, unknown> | undefined;
      if (node.type === 'tool_call') {
        const rawTool =
          (typeof meta?.toolName === 'string' && meta.toolName.trim()) ||
          (typeof meta?.acpKind === 'string' && meta.acpKind.trim()) ||
          node.title.replace(/^Tool:\s*/i, '').trim() ||
          'tool';
        const conciseTool = rawTool.replace(/^phasor_/, '').slice(0, 36);
        let counts = toolCountsByRunId.get(node.runId);
        if (!counts) {
          counts = new Map<string, number>();
          toolCountsByRunId.set(node.runId, counts);
        }
        counts.set(conciseTool, (counts.get(conciseTool) ?? 0) + 1);

        const locs = Array.isArray(meta?.locations) ? meta.locations : [];
        const acpKind = typeof meta?.acpKind === 'string' ? meta.acpKind : '';
        if (acpKind === 'edit' || acpKind === 'write' || acpKind === 'delete') {
          for (const loc of locs) {
            const fp =
              loc && typeof loc === 'object' && typeof (loc as { path?: unknown }).path === 'string'
                ? (loc as { path: string }).path
                : null;
            addRunArtifact(node.runId, fp);
          }
        }
      } else if (node.type === 'artifact') {
        const fp = typeof meta?.filePath === 'string' ? meta.filePath : null;
        addRunArtifact(node.runId, fp);
      } else if (node.type === 'message' && node.content.trim() && !meta?.emptyReplyRecovery) {
        lastMessageNodeIdByRunId.set(node.runId, node.id);
      }
    }

    const toolDigestByRunId = new Map<string, string[]>();
    for (const [runId, counts] of toolCountsByRunId.entries()) {
      const entries = [...counts.entries()]
        .slice(0, 6)
        .map(([name, count]) => (count > 1 ? `${name}×${count}` : name));
      if (entries.length > 0) toolDigestByRunId.set(runId, entries);
    }

    const artifactRefsByRunId = new Map<string, string[]>();
    for (const [runId, set] of artifactSetsByRunId.entries()) {
      const refs = [...set].slice(0, 6);
      if (refs.length > 0) artifactRefsByRunId.set(runId, refs);
    }

    const items: GroupContextTimelineItem[] = [];
    const itemSenderById = new Map<string, string | null>();
    const itemRunIdById = new Map<string, string>();
    const itemSourceNodeIndices: number[] = [];
    const itemIdSet = new Set<string>();
    const nodeIndexById = new Map<string, number>();

    for (let i = 0; i < allNodes.length; i += 1) {
      const node = allNodes[i];
      nodeIndexById.set(node.id, i);
      const meta = node.meta as Record<string, unknown> | undefined;

      if (meta?.sessionCleared) {
        items.push({
          id: node.id,
          kind: 'boundary_clear',
          senderId: null,
          senderName: 'System',
          content: node.content
        });
        itemSenderById.set(node.id, null);
        itemRunIdById.set(node.id, node.runId);
        itemSourceNodeIndices.push(i);
        itemIdSet.add(node.id);
        continue;
      }

      if (meta?.compacted) {
        items.push({
          id: node.id,
          kind: 'boundary_compact',
          senderId: null,
          senderName: 'System',
          content: node.content,
          compactedSummary: node.content,
          nativeCompacted: Boolean(meta.nativeCompacted)
        });
        itemSenderById.set(node.id, null);
        itemRunIdById.set(node.id, node.runId);
        itemSourceNodeIndices.push(i);
        itemIdSet.add(node.id);
        continue;
      }

      if (node.type === 'prompt' && meta?.isGroupUserPrompt) {
        if (meta?.isGroupContinueMarker) {
          continue;
        }
        const { attachments } = extractAttachmentRefsFromText(node.content);
        items.push({
          id: node.id,
          kind: 'user',
          senderId: null,
          senderName: '用户',
          content: node.content,
          ...(attachments.length > 0 ? { attachmentRefs: attachments } : {})
        });
        itemSenderById.set(node.id, null);
        itemRunIdById.set(node.id, node.runId);
        itemSourceNodeIndices.push(i);
        itemIdSet.add(node.id);
        continue;
      }

      if (node.type === 'status' && meta?.kind === 'group_task_claimed' && node.content.trim()) {
        const claimedByMemberId =
          typeof meta.claimedByMemberId === 'string' && meta.claimedByMemberId
            ? meta.claimedByMemberId
            : null;
        const claimedByName =
          typeof meta.claimedByName === 'string' && meta.claimedByName
            ? meta.claimedByName
            : node.agentId;
        items.push({
          id: node.id,
          kind: 'claim',
          senderId: claimedByMemberId,
          senderName: claimedByName,
          content: node.content
        });
        itemSenderById.set(node.id, claimedByMemberId);
        itemRunIdById.set(node.id, node.runId);
        itemSourceNodeIndices.push(i);
        itemIdSet.add(node.id);
        continue;
      }

      if (node.type === 'handover' && meta?.workerUpdate === true && node.content.trim()) {
        const workerTitle =
          typeof meta.workerTitle === 'string' && meta.workerTitle.trim()
            ? meta.workerTitle.trim()
            : node.title || node.agentId;
        const workerStatus =
          typeof meta.workerStatus === 'string' && meta.workerStatus ? meta.workerStatus : 'completed';
        const changedFiles = Array.isArray(meta.changedFiles)
          ? meta.changedFiles.filter((f): f is string => typeof f === 'string' && f.trim().length > 0)
          : [];
        if (i > latestClearIdx) {
          workerOutcomes.push({ title: workerTitle, status: workerStatus, changedFiles });
        }
        items.push({
          id: node.id,
          kind: 'worker_report',
          senderId: null,
          senderName: workerTitle,
          content: node.content,
          ...(changedFiles.length > 0 ? { artifactRefs: changedFiles.slice(0, 6) } : {})
        });
        itemSenderById.set(node.id, null);
        itemRunIdById.set(node.id, node.runId);
        itemSourceNodeIndices.push(i);
        itemIdSet.add(node.id);
        continue;
      }

      if (node.type === 'message' && node.content.trim() && !meta?.emptyReplyRecovery) {
        const senderMemberId =
          typeof meta?.groupMemberId === 'string' && meta.groupMemberId ? meta.groupMemberId : null;
        const senderName =
          typeof meta?.groupMemberName === 'string' && meta.groupMemberName
            ? meta.groupMemberName
            : node.agentId;
        const isLastMsgForRun = lastMessageNodeIdByRunId.get(node.runId) === node.id;
        const toolDigest = isLastMsgForRun ? toolDigestByRunId.get(node.runId) : undefined;
        const artifactRefs = isLastMsgForRun ? artifactRefsByRunId.get(node.runId) : undefined;
        items.push({
          id: node.id,
          kind: 'member',
          senderId: senderMemberId,
          senderName,
          content: node.content,
          ...(toolDigest ? { toolDigest } : {}),
          ...(artifactRefs ? { artifactRefs } : {})
        });
        itemSenderById.set(node.id, senderMemberId);
        itemRunIdById.set(node.id, node.runId);
        itemSourceNodeIndices.push(i);
        itemIdSet.add(node.id);
      }
    }

    const resolveLegacyCursorId = (rawCursorId?: string | null): string | null => {
      if (!rawCursorId) return null;
      if (itemIdSet.has(rawCursorId)) return rawCursorId;
      const rawNodeIdx = nodeIndexById.get(rawCursorId);
      if (rawNodeIdx === undefined) return null;
      for (let i = itemSourceNodeIndices.length - 1; i >= 0; i -= 1) {
        if (itemSourceNodeIndices[i] <= rawNodeIdx) {
          return items[i].id;
        }
      }
      return null;
    };

    return {
      items,
      itemSenderById,
      itemRunIdById,
      toolDigestByRunId,
      artifactRefsByRunId,
      workerOutcomes,
      resolveLegacyCursorId
    };
  }

  private hasActiveGroupMemberSession(task: Task, member: AgentGroupMember): boolean {
    const chosenProvider = this.resolveUnifiedProvider(member.agentId, member.profileId ?? null);
    const baseSessionSlotKey = chosenProvider
      ? `${member.agentId}@provider:${chosenProvider.id}`
      : member.agentId;
    const sessionSlotKey = `member:${member.id}:${baseSessionSlotKey}`;
    return Boolean(task.sessionIds?.[sessionSlotKey]);
  }

  private buildAgentGroupMemberPrompt(opts: {
    task: Task;
    member: AgentGroupMember;
    members: AgentGroupMember[];
    turnRole: GroupTurnRole;
    userPromptText: string;
    currentUserPromptNodeId?: string | null;
    priorRoundReplies: Array<{
      nodeId?: string;
      senderName: string;
      senderHandle: string;
      content: string;
      turnRole: GroupTurnRole;
      toolDigest?: ReadonlyArray<string>;
      artifactRefs?: ReadonlyArray<string>;
    }>;
    primaryTargetNames: string[];
    replyQuote?: StartRunInput['replyQuote'];
    continueDiscussion?: boolean;
    isCrossTalk?: boolean;
    isClaimedTaskOwner?: boolean;
    isPostClaimBanter?: boolean;
    isParallelWorkSplit?: boolean;
    isClosingBeat?: boolean;
    floorPromptHint?: string;
    relayStep?: { current: number; max: number };
  }): string {
    const groupCfg = opts.task.groupConfig!;
    const allNodes = this.trees.list(opts.task.id);
    const taskArtifacts = this.scopeArtifactsAfterLatestClear(
      allNodes,
      this.store.listArtifacts(opts.task.id)
    );
    const {
      items: timelineItems,
      workerOutcomes,
      resolveLegacyCursorId
    } = this.extractGroupTimelineFromNodes(allNodes, taskArtifacts);
    const readCursorId = resolveLegacyCursorId(groupCfg.readCursors?.[opts.member.id]);
    const hasActiveNativeSession = this.hasActiveGroupMemberSession(opts.task, opts.member);

    const priorRoundItemIds = new Set<string>();
    for (const r of opts.priorRoundReplies) {
      if (r.nodeId) priorRoundItemIds.add(r.nodeId);
    }

    const contextWindow = buildGroupContextWindow({
      items: timelineItems,
      selfId: opts.member.id,
      selfName: opts.member.name,
      readCursorId,
      hasActiveNativeSession,
      currentUserPromptId: opts.currentUserPromptNodeId ?? null,
      priorRoundItemIds,
      priorRoundFallbackMatches: opts.priorRoundReplies.map((r) => ({
        senderName: r.senderName,
        content: r.content
      }))
    });

    const sharedStateBoard: GroupSharedStateBoardInput = {
      pinnedDecisions: (groupCfg.pinnedDecisions ?? []).map((d) => ({
        content: d.content,
        authorName: d.authorName
      })),
      claims: (groupCfg.claims ?? []).map((c) => ({
        title: c.title,
        claimedByName: c.claimedByName,
        status: c.status,
        workerTaskId: c.workerTaskId
      })),
      recentArtifacts: taskArtifacts.slice(-12).map((a) => ({
        filePath: a.filePath,
        changeType: a.changeType,
        summary: a.summary
      })),
      workerOutcomes
    };

    const participants: GroupParticipantSpec[] = opts.members.map((m) => ({
      id: m.id,
      name: m.name,
      handle: m.handle,
      agentId: m.agentId,
      model: m.model,
      roleSummary: m.roleSummary,
      enabled: m.enabled
    }));

    const enrichedReplyQuote = resolveEnrichedGroupReplyQuote(
      timelineItems,
      opts.replyQuote
        ? {
            messageId: opts.replyQuote.messageId,
            senderName: opts.replyQuote.senderName,
            excerpt: opts.replyQuote.excerpt
          }
        : null
    );

    const roleBlock = buildGroupTurnRoleInstructions({
      self: {
        id: opts.member.id,
        name: opts.member.name,
        handle: opts.member.handle,
        agentId: opts.member.agentId,
        model: opts.member.model,
        roleSummary: opts.member.roleSummary,
        enabled: opts.member.enabled
      },
      roomName: opts.task.title,
      turnRole: opts.turnRole,
      members: participants,
      priorRoundReplies: opts.priorRoundReplies,
      primaryTargetNames: opts.primaryTargetNames,
      replyQuote: enrichedReplyQuote,
      continueDiscussion: opts.continueDiscussion,
      isCrossTalk: opts.isCrossTalk,
      isClaimedTaskOwner: opts.isClaimedTaskOwner,
      isPostClaimBanter: opts.isPostClaimBanter,
      isParallelWorkSplit: opts.isParallelWorkSplit,
      isClosingBeat: opts.isClosingBeat,
      floorPromptHint: opts.floorPromptHint,
      relayStep: opts.relayStep,
      sharedMemory: groupCfg.systemPrompt || undefined,
      sharedStateBoard
    });

    const sections: string[] = [roleBlock, ...formatGroupContextWindowSections(contextWindow)];
    if (opts.continueDiscussion && opts.userPromptText.trim() === '继续聊一轮') {
      sections.push(
        `[触发指令]\n用户点击了「继续聊一轮」，请顺着群里刚刚停下的最新内容自然往下接茬（严禁重头复读或突然切换话题）。`
      );
    } else if (opts.turnRole === 'banter' && !opts.isCrossTalk && opts.primaryTargetNames.length > 0) {
      sections.push(
        `[用户发给 ${opts.primaryTargetNames.join('、')} 的消息（注意：不是发给你 ${opts.member.name} 的，请仅以第三方队友视角决定是否自然插话，严禁以被问者自居）]\n${opts.userPromptText.trim()}`
      );
    } else {
      sections.push(`[User Message]\n${opts.userPromptText.trim()}`);
    }
    return sections.join('\n\n');
  }

  private startAgentGroupRound(task: Task, input: StartRunInput): Run {
    const groupCfg = task.groupConfig!;
    const allMembers = groupCfg.members;
    const activeMembers = allMembers.filter((m) => m.enabled !== false);
    const members = activeMembers.length > 0 ? activeMembers : allMembers;

    // Handle active round concurrency: 'queue' queues follow-up; 'steer'/'replace' softly interjects
    // (preserving any already-streamed partial message >= 24 chars and cancelling silently with zero error cards).
    if (this.hasActiveAgentGroupRound(task.id)) {
      const behavior = input.activeTurnBehavior ?? 'steer';
      if (behavior === 'queue') {
        const list = this.queuedAgentGroupInputs.get(task.id) ?? [];
        list.push({ ...input, activeTurnBehavior: undefined });
        this.queuedAgentGroupInputs.set(task.id, list);
        this.emitAgentGroupPresence(task.id);
        const curRun =
          this.store.listRuns(task.id).find((r) => r.status === 'running') ??
          this.store.listRuns(task.id).slice(-1)[0];
        if (curRun) return curRun;
      } else {
        this.stopAgentGroupRound(task.id, {
          silent: true,
          reason: 'Superseded by user interjection.',
          preservePartialText: true
        });
      }
    }

    const rawText = input.prompt.trim();
    const allParticipants: GroupParticipantSpec[] = allMembers.map((m) => ({
      id: m.id,
      name: m.name,
      handle: m.handle,
      agentId: m.agentId,
      model: m.model,
      roleSummary: m.roleSummary,
      enabled: m.enabled
    }));
    const participants: GroupParticipantSpec[] = members.map((m) => ({
      id: m.id,
      name: m.name,
      handle: m.handle,
      agentId: m.agentId,
      model: m.model,
      roleSummary: m.roleSummary,
      enabled: m.enabled
    }));

    // Parse @mentions and replyQuote against ALL members so explicitly @mentioning or quoting
    // a muted/listening member cleanly wakes them for this turn.
    const { mentionedIds, everyone } = parseGroupMentions(rawText, allParticipants);
    let quotedMemberId: string | null = null;
    if (input.replyQuote) {
      const matched = allMembers.find(
        (m) =>
          (input.replyQuote?.senderId && m.id === input.replyQuote.senderId) ||
          (input.replyQuote?.senderHandle &&
            m.handle.toLowerCase() === input.replyQuote.senderHandle.toLowerCase()) ||
          m.name.toLowerCase() === input.replyQuote?.senderName.toLowerCase()
      );
      quotedMemberId = matched?.id ?? null;
    }

    const existingTimeline = this.extractGroupTimelineFromNodes(this.trees.list(task.id)).items;
    const lastMemberItem = [...existingTimeline]
      .reverse()
      .find((item) => item.kind === 'member' && Boolean(item.senderId));

    const planned = planGroupTurnWaves({
      members: allParticipants,
      userText: rawText,
      mentionedIds,
      everyone,
      quotedMemberId,
      policy: 'roundtable',
      roundMode: groupCfg.roundMode ?? 'parallel_burst',
      banterMode: groupCfg.banterMode ?? 'smart_pick',
      rotationCursor: groupCfg.rotationCursor ?? 0,
      continueDiscussion: Boolean(input.continueGroupDiscussion),
      lastSpeakerId: lastMemberItem?.senderId ?? null
    });

    const roundId = `grp-round-${crypto.randomUUID().slice(0, 8)}`;
    const maybeDerivedGroupTitle = (() => {
      if (input.continueGroupDiscussion) return null;
      const curTitle = task.title.trim();
      const autoMemberTitle =
        allMembers.length <= 3
          ? allMembers.map((m) => m.name).join(' · ')
          : `${allMembers
              .slice(0, 2)
              .map((m) => m.name)
              .join(' · ')} +${allMembers.length - 2}`;
      const needsAutoTitle =
        groupCfg.autoTitlePending === true ||
        (groupCfg.autoTitlePending !== false &&
          (curTitle === autoMemberTitle ||
            /^(新建群聊|Agent 群聊|New Group Chat)$/i.test(curTitle)));
      if (!needsAutoTitle) return null;
      return deriveSmartConversationTitle(rawText);
    })();
    const updatedCfg = {
      ...groupCfg,
      rotationCursor: planned.nextRotationCursor,
      ...(maybeDerivedGroupTitle ? { autoTitlePending: false } : {})
    };
    this.updateTask(task.id, {
      status: 'running',
      ...(maybeDerivedGroupTitle ? { title: maybeDerivedGroupTitle } : {}),
      groupConfig: updatedCfg
    });

    const baseParentId =
      input.parentNodeId !== undefined
        ? input.parentNodeId
        : (this.trees.getLatestNode(task.id)?.id ?? null);

    const isAutoContinueMarker = Boolean(input.continueGroupDiscussion) && rawText === '继续聊一轮';
    const userPromptNode = this.appendNode({
      taskId: task.id,
      runId: roundId,
      parentId: baseParentId,
      type: 'prompt',
      agentId: task.activeAgentId,
      title: input.continueGroupDiscussion ? '继续圆桌讨论 (+1)' : 'Group Prompt',
      content: rawText,
      meta: {
        isGroupUserPrompt: true,
        ...(isAutoContinueMarker ? { isGroupContinueMarker: true } : {}),
        groupRoundId: roundId,
        mentionedMemberIds: mentionedIds,
        everyone,
        replyQuote: input.replyQuote ?? null,
        continueGroupDiscussion: Boolean(input.continueGroupDiscussion)
      }
    });

    const primaryTargetNames = planned.primaryMemberIds
      .map((id) => allMembers.find((m) => m.id === id)?.name)
      .filter((n): n is string => Boolean(n));

    if (planned.waves.length === 0) {
      throw new Error('No active group members available to respond');
    }

    const allScheduledSlots = planned.waves.flat();
    const allowParallelImageGen = everyone || wantsEveryoneIndependentOutput(rawText);
    const allowParallelWorktreeDispatch =
      !input.continueGroupDiscussion && isExplicitParallelWorkSplit(rawText, mentionedIds);
    const allowRuntimeAutoClaim =
      !everyone &&
      !allowParallelWorktreeDispatch &&
      mentionedIds.length === 0 &&
      !quotedMemberId &&
      !input.continueGroupDiscussion &&
      members.length >= 2;

    const roundState: {
      roundId: string;
      cancelled: boolean;
      phase: AgentGroupPresence['phase'];
      userPrompt: string;
      allowRuntimeAutoClaim: boolean;
      allowParallelImageGen: boolean;
      allowParallelWorktreeDispatch: boolean;
      relayStep: { current: number; max: number } | null;
      activeWaveRunIds: Map<string, string>;
      preemptedMemberIds: Set<string>;
      exclusiveClaim: {
        memberId: string;
        memberName: string;
        memberHandle: string;
        agentId: AgentId;
        title: string;
      } | null;
      speaking: Map<
        string,
        {
          memberId: string;
          name: string;
          agentId: AgentId;
          turnRole: GroupTurnRole;
          activity: string;
        }
      >;
      listening: Array<{
        memberId: string;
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
      userPrompt: rawText,
      allowRuntimeAutoClaim,
      allowParallelImageGen,
      allowParallelWorktreeDispatch,
      relayStep: null,
      activeWaveRunIds: new Map(),
      preemptedMemberIds: new Set(),
      exclusiveClaim: null,
      speaking: new Map(),
      listening: []
    };
    this.activeAgentGroupRounds.set(task.id, roundState);

    const priorRoundReplies: Array<{
      nodeId?: string;
      senderName: string;
      senderHandle: string;
      content: string;
      turnRole: GroupTurnRole;
      toolDigest?: ReadonlyArray<string>;
      artifactRefs?: ReadonlyArray<string>;
    }> = [];
    let latestPrimaryMessageNodeId = userPromptNode.id;
    let latestRelayMessageNodeId = userPromptNode.id;

    const captureTimelineTailId = (): string | null => {
      const { items } = this.extractGroupTimelineFromNodes(this.trees.list(task.id));
      return items[items.length - 1]?.id ?? null;
    };

    const launchSlotRun = (
      slot: { memberId: string; turnRole: GroupTurnRole },
      opts?: {
        isCrossTalk?: boolean;
        isPostClaimBanter?: boolean;
        isClosingBeat?: boolean;
        floorPromptHint?: string;
        relayStep?: { current: number; max: number };
        primaryNamesOverride?: string[];
      }
    ): Run | null => {
      if (roundState.cancelled) return null;
      const latestTask = this.store.getTask(task.id);
      const curMembers = latestTask?.groupConfig?.members ?? members;
      const member = curMembers.find((m) => m.id === slot.memberId);
      if (!member) return null;

      const activityLabel = opts?.isClosingBeat
        ? '自然收口...'
        : opts?.relayStep
          ? `接力讨论 (${opts.relayStep.current}/${opts.relayStep.max})...`
          : opts?.isPostClaimBanter
            ? '围观接话...'
            : slot.turnRole === 'banter'
              ? '准备接话...'
              : '思考中...';

      roundState.speaking.set(member.id, {
        memberId: member.id,
        name: member.name,
        agentId: member.agentId,
        turnRole: slot.turnRole,
        activity: activityLabel
      });

      const memberPrompt = this.buildAgentGroupMemberPrompt({
        task: latestTask ?? task,
        member,
        members: curMembers,
        turnRole: slot.turnRole,
        userPromptText: rawText,
        currentUserPromptNodeId: userPromptNode.id,
        priorRoundReplies,
        primaryTargetNames: opts?.primaryNamesOverride ?? primaryTargetNames,
        replyQuote: input.replyQuote,
        continueDiscussion: Boolean(input.continueGroupDiscussion),
        isCrossTalk: opts?.isCrossTalk,
        isPostClaimBanter: opts?.isPostClaimBanter,
        isParallelWorkSplit: allowParallelWorktreeDispatch && slot.turnRole !== 'banter',
        isClosingBeat: opts?.isClosingBeat,
        floorPromptHint: opts?.floorPromptHint,
        relayStep: opts?.relayStep
      });

      const launched = this.startRun(
        task.id,
        {
          prompt: memberPrompt,
          agentId: member.agentId,
          profileId: member.profileId,
          model: member.model,
          reasoningEffort: member.reasoningEffort,
          executionMode: 'full-auto',
          parentNodeId: userPromptNode.id
        },
        {
          isGroupMemberTurn: true,
          rawUserPrompt: rawText,
          skipActiveRunConflict: true,
          existingQueuedNodeId: userPromptNode.id,
          groupMemberId: member.id,
          groupMemberName: member.name,
          groupMemberHandle: member.handle,
          groupTurnRole: slot.turnRole,
          groupRoundId: roundId,
          reactionTargetNodeId: opts?.isCrossTalk
            ? latestRelayMessageNodeId
            : slot.turnRole === 'banter'
              ? latestPrimaryMessageNodeId
              : userPromptNode.id
        }
      );
      roundState.activeWaveRunIds.set(member.id, launched.id);
      return launched;
    };

    const mutableWaves: Array<{
      slots: Array<{ memberId: string; turnRole: GroupTurnRole }>;
      isCrossTalk: boolean;
      floorPromptHint?: string;
    }> = planned.waves.map((wave) => ({
      slots: wave.map((s) => ({ memberId: s.memberId, turnRole: s.turnRole })),
      isCrossTalk: false
    }));

    const setListeningForWave = (waveIdx: number) => {
      const remainingSlots = mutableWaves.slice(waveIdx + 1).flatMap((w) => w.slots);
      roundState.listening = remainingSlots
        .map((s) => {
          const m = members.find((item) => item.id === s.memberId);
          if (!m) return null;
          return {
            memberId: m.id,
            name: m.name,
            agentId: m.agentId,
            nextRole: s.turnRole
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));
    };

    // Synchronously launch Wave 0 so startRun returns a live Run handle immediately.
    // Capture the exact canonical timeline watermark BEFORE Wave 0 launches so concurrent
    // siblings never advance readCursors past each other's outputs.
    setListeningForWave(0);
    const wave0PreLaunchLastId = captureTimelineTailId();
    const firstWaveRuns = mutableWaves[0].slots
      .map((slot) => ({ slot, run: launchSlotRun(slot) }))
      .filter((entry): entry is { slot: { memberId: string; turnRole: GroupTurnRole }; run: Run } =>
        Boolean(entry.run)
      );
    this.emitAgentGroupPresence(task.id);

    if (firstWaveRuns.length === 0) {
      this.activeAgentGroupRounds.delete(task.id);
      this.emitAgentGroupPresence(task.id);
      throw new Error('Failed to start initial group chat wave');
    }

    const harvestWaveOutputs = (
      waveEntries: Array<{ slot: { memberId: string; turnRole: GroupTurnRole }; run: Run }>,
      wavePreLaunchLastId: string | null
    ): Array<{
      memberId: string;
      senderName: string;
      senderHandle: string;
      content: string;
      floor: GroupFloorDirective | null;
      silent: boolean;
    }> => {
      const allNodesAfter = this.trees.list(task.id);
      const artifactsAfter = this.store.listArtifacts(task.id);
      const {
        items: timelineItemsAfter,
        itemSenderById,
        itemRunIdById,
        toolDigestByRunId,
        artifactRefsByRunId,
        resolveLegacyCursorId
      } = this.extractGroupTimelineFromNodes(allNodesAfter, artifactsAfter);
      const orderedItemIds = timelineItemsAfter.map((item) => item.id);
      const isConcurrentWave = waveEntries.length >= 2;
      const latestTaskSnap = this.store.getTask(task.id);
      const nextReadCursors = { ...(latestTaskSnap?.groupConfig?.readCursors ?? {}) };
      let cursorsChanged = false;
      const harvested: Array<{
        memberId: string;
        senderName: string;
        senderHandle: string;
        content: string;
        floor: GroupFloorDirective | null;
        silent: boolean;
      }> = [];

      for (const { slot, run } of waveEntries) {
        roundState.speaking.delete(slot.memberId);
        roundState.activeWaveRunIds.delete(slot.memberId);
        if (roundState.preemptedMemberIds.has(slot.memberId)) {
          this.groupFloorByRunId.delete(run.id);
          continue;
        }
        const freshRun = this.store.getRun(run.id) ?? run;
        const runCompleted = freshRun.status === 'completed';
        const member = allMembers.find((m) => m.id === slot.memberId);
        const runNodes = allNodesAfter.filter((n) => n.runId === run.id);
        const report = collectDelegationRunReport(runNodes, 4000);
        const {
          cleanText,
          silent,
          floor: parsedFloor,
          decisions: parsedDecisions
        } = extractReactionDirectives(report);
        const capturedFloor = this.groupFloorByRunId.get(run.id) ?? parsedFloor ?? null;
        this.groupFloorByRunId.delete(run.id);

        const lastMsgNode = [...runNodes]
          .reverse()
          .find((n) => n.type === 'message' && !n.meta?.emptyReplyRecovery);

        if (member && parsedDecisions.length > 0) {
          for (const decision of parsedDecisions) {
            this.pinGroupDecision(task.id, {
              content: decision,
              sourceNodeId: lastMsgNode?.id ?? null,
              authorMemberId: member.id,
              authorName: member.name
            });
          }
        }

        if (member) {
          const runTools = toolDigestByRunId.get(run.id);
          const runArtifacts = artifactRefsByRunId.get(run.id);
          if (
            !silent &&
            (cleanText || (runTools && runTools.length > 0) || (runArtifacts && runArtifacts.length > 0))
          ) {
            priorRoundReplies.push({
              nodeId: lastMsgNode?.id,
              senderName: member.name,
              senderHandle: member.handle,
              content: cleanText,
              turnRole: slot.turnRole,
              ...(runTools ? { toolDigest: runTools } : {}),
              ...(runArtifacts ? { artifactRefs: runArtifacts } : {})
            });
          }
          harvested.push({
            memberId: member.id,
            senderName: member.name,
            senderHandle: member.handle,
            content: cleanText,
            floor: capturedFloor,
            silent: silent || !cleanText
          });
        }
        if (lastMsgNode && cleanText && !silent) {
          latestRelayMessageNodeId = lastMsgNode.id;
        }
        if (slot.turnRole === 'primary' || slot.turnRole === 'roundtable') {
          if (lastMsgNode) {
            latestPrimaryMessageNodeId = lastMsgNode.id;
          }
        }

        const ownEmittedItemIds = timelineItemsAfter
          .filter(
            (item) =>
              itemRunIdById.get(item.id) === run.id ||
              (item.kind === 'claim' && item.senderId === slot.memberId)
          )
          .map((item) => item.id);

        const prevCanonicalCursor = resolveLegacyCursorId(nextReadCursors[slot.memberId]);
        const nextCursor = resolveNextGroupReadCursor({
          orderedItemIds,
          itemSenderById,
          previousCursorId: prevCanonicalCursor,
          wavePreLaunchLastId,
          memberId: slot.memberId,
          completed: runCompleted,
          isConcurrentWave,
          ownEmittedItemIds
        });
        if (nextCursor && nextCursor !== nextReadCursors[slot.memberId]) {
          nextReadCursors[slot.memberId] = nextCursor;
          cursorsChanged = true;
        }
      }

      if (latestTaskSnap?.groupConfig && cursorsChanged) {
        this.updateTask(task.id, {
          groupConfig: {
            ...latestTaskSnap.groupConfig,
            readCursors: nextReadCursors
          }
        });
      }
      return harvested;
    };

    const waitForWaveRunsSettled = async (
      waveEntries: Array<{ slot: { memberId: string; turnRole: GroupTurnRole }; run: Run }>
    ): Promise<void> => {
      await Promise.all(
        waveEntries.map((entry) =>
          this.waitForRunSettled(entry.run.id).finally(() => {
            roundState.activeWaveRunIds.delete(entry.slot.memberId);
            if (roundState.speaking.delete(entry.slot.memberId)) {
              this.emitAgentGroupPresence(task.id);
            }
          })
        )
      );
    };

    const isTargetedShortQuote =
      mentionedIds.length === 0 && Boolean(quotedMemberId) && rawText.length <= 16;
    const isParallelOpeningBurst =
      mutableWaves.length === 1 &&
      mutableWaves[0].slots.length >= 2 &&
      mutableWaves[0].slots[0]?.turnRole === 'roundtable';

    void (async () => {
      try {
        await waitForWaveRunsSettled(firstWaveRuns);
        if (roundState.cancelled) return;
        let latestHarvested = harvestWaveOutputs(firstWaveRuns, wave0PreLaunchLastId);
        const recentSpeakerIds: string[] = latestHarvested
          .filter((h) => !h.silent && h.content.trim().length > 0)
          .map((h) => h.memberId);

        // Case A: An agent dynamically claimed exclusive execution during Wave 0 -> invite 1~2 teammates
        // as read-only post-claim bystanders (no duplicate execution!) and conclude cleanly.
        if (roundState.exclusiveClaim) {
          const curCfg = this.store.getTask(task.id)?.groupConfig ?? groupCfg;
          const liveBanter = curCfg.banterMode ?? 'smart_pick';
          if (liveBanter !== 'off') {
            const ownerId = roundState.exclusiveClaim.memberId;
            const ownerName = roundState.exclusiveClaim.memberName;
            const peers = participants.filter((m) => m.id !== ownerId);
            const maxPeers = liveBanter === 'all_chime_in' ? peers.length : Math.min(2, peers.length);
            const selectedPeers = peers.slice(0, maxPeers);
            roundState.phase = 'banter';
            roundState.relayStep = null;
            for (let peerIdx = 0; peerIdx < selectedPeers.length; peerIdx += 1) {
              const peer = selectedPeers[peerIdx];
              if (roundState.cancelled) break;
              roundState.listening = selectedPeers.slice(peerIdx + 1).map((nextPeer) => ({
                memberId: nextPeer.id,
                name: nextPeer.name,
                agentId: nextPeer.agentId,
                nextRole: 'banter' as const
              }));
              const banterPreLaunchLastId = captureTimelineTailId();
              const run = launchSlotRun(
                { memberId: peer.id, turnRole: 'banter' },
                { isPostClaimBanter: true, primaryNamesOverride: [ownerName] }
              );
              this.emitAgentGroupPresence(task.id);
              if (!run) continue;
              const entry = [{ slot: { memberId: peer.id, turnRole: 'banter' as const }, run }];
              await waitForWaveRunsSettled(entry);
              if (roundState.cancelled) break;
              harvestWaveOutputs(entry, banterPreLaunchLastId);
            }
          }
          return;
        }

        // Case B: Run any remaining pre-planned waves (e.g. rolling roundtable or @mention initial banter).
        // When a targeted primary turn launches a room-wide interactive activity (e.g. puzzle/game/PK hosted
        // by @someone), expand ALL remaining active members into staggered 1-by-1 active participant turns
        // rather than capping smart_pick at 2 passive bystanders.
        const liveCfgAfterW0 = this.store.getTask(task.id)?.groupConfig ?? groupCfg;
        const primaryHostId =
          planned.primaryMemberIds.length === 1 ? planned.primaryMemberIds[0] : null;
        const wave0PrimaryReply = latestHarvested[0];
        const isPrimaryHostedActivity =
          Boolean(primaryHostId) &&
          !isTargetedShortQuote &&
          (liveCfgAfterW0.banterMode ?? 'smart_pick') !== 'off' &&
          mutableWaves[0]?.slots.length === 1 &&
          mutableWaves[0]?.slots[0]?.turnRole === 'primary' &&
          isPrimaryHostedGroupActivity(rawText, wave0PrimaryReply?.content);

        if (isPrimaryHostedActivity && primaryHostId) {
          const maxFollowUpsForActivity = getGroupDepthMaxFollowUps(
            liveCfgAfterW0.depthMode ?? 'natural'
          );
          const remainingPeers = participants.filter((m) => m.id !== primaryHostId);
          const rotOffset =
            remainingPeers.length > 1
              ? (liveCfgAfterW0.rotationCursor ?? 0) % remainingPeers.length
              : 0;
          const orderedPeers =
            rotOffset > 0
              ? [...remainingPeers.slice(rotOffset), ...remainingPeers.slice(0, rotOffset)]
              : remainingPeers;
          const maxInitialPlayers = Math.min(
            orderedPeers.length,
            Math.max(2, maxFollowUpsForActivity - 1)
          );
          const hostName = wave0PrimaryReply?.senderName || primaryTargetNames[0] || '出题队友';
          const expandedActivityWaves = orderedPeers.slice(0, maxInitialPlayers).map((peer) => ({
            slots: [{ memberId: peer.id, turnRole: 'banter' as const }],
            isCrossTalk: true,
            floorPromptHint: `${hostName} 刚刚发起了全群互动/出题，请直接积极参与作答、推理、挑刺或接招（不要只当旁观者）！`
          }));
          mutableWaves.splice(1, mutableWaves.length - 1, ...expandedActivityWaves);
        } else if (mutableWaves.length > 1 && latestHarvested.length > 0) {
          const reordered = reorderRemainingWavesByMentions(
            mutableWaves.slice(1).map((w) => w.slots),
            latestHarvested.map((h) => ({ memberId: h.memberId, content: h.content })),
            participants
          );
          mutableWaves.splice(
            1,
            mutableWaves.length - 1,
            ...reordered.map((slots) => ({ slots, isCrossTalk: false }))
          );
        }

        let followUpCount = 0;
        const caseBMaxFollowUps = getGroupDepthMaxFollowUps(liveCfgAfterW0.depthMode ?? 'natural');
        for (let w = 1; w < mutableWaves.length; w += 1) {
          if (roundState.cancelled) break;
          const wave = mutableWaves[w];
          if (wave.slots.length === 0) continue;
          const waveRole = wave.slots[0].turnRole;
          roundState.phase =
            waveRole === 'banter'
              ? 'banter'
              : waveRole === 'roundtable'
                ? 'roundtable'
                : 'primary';
          const waveRelayStep =
            wave.isCrossTalk && waveRole === 'banter'
              ? { current: followUpCount + 1, max: caseBMaxFollowUps }
              : null;
          roundState.relayStep = waveRelayStep;
          setListeningForWave(w);

          const wavePreLaunchLastId = captureTimelineTailId();
          const waveRuns = wave.slots
            .map((slot) => ({
              slot,
              run: launchSlotRun(slot, {
                isCrossTalk: wave.isCrossTalk,
                floorPromptHint: wave.floorPromptHint,
                ...(waveRelayStep ? { relayStep: waveRelayStep } : {})
              })
            }))
            .filter(
              (entry): entry is { slot: { memberId: string; turnRole: GroupTurnRole }; run: Run } =>
                Boolean(entry.run)
            );
          this.emitAgentGroupPresence(task.id);
          if (waveRuns.length === 0) continue;

          await waitForWaveRunsSettled(waveRuns);
          if (roundState.cancelled) break;
          latestHarvested = harvestWaveOutputs(waveRuns, wavePreLaunchLastId);
          for (const h of latestHarvested) {
            if (!h.silent && h.content.trim()) {
              recentSpeakerIds.push(h.memberId);
              if (waveRole === 'banter') followUpCount += 1;
            }
          }

          if (w + 1 < mutableWaves.length && latestHarvested.length > 0) {
            const remainingHintByKey = new Map<string, { isCrossTalk: boolean; floorPromptHint?: string }>();
            for (const item of mutableWaves.slice(w + 1)) {
              for (const s of item.slots) {
                remainingHintByKey.set(s.memberId, {
                  isCrossTalk: item.isCrossTalk,
                  floorPromptHint: item.floorPromptHint
                });
              }
            }
            const reordered = reorderRemainingWavesByMentions(
              mutableWaves.slice(w + 1).map((item) => item.slots),
              latestHarvested.map((h) => ({ memberId: h.memberId, content: h.content })),
              participants
            );
            mutableWaves.splice(
              w + 1,
              mutableWaves.length - (w + 1),
              ...reordered.map((slots) => {
                const preserved = slots[0] ? remainingHintByKey.get(slots[0].memberId) : undefined;
                return {
                  slots,
                  isCrossTalk: preserved?.isCrossTalk ?? false,
                  ...(preserved?.floorPromptHint ? { floorPromptHint: preserved.floorPromptHint } : {})
                };
              })
            );
          }
        }

        // Case C: Autonomous Multi-Turn Dynamic Floor Loop!
        // Continues passing the floor while agents debate, challenge, PK, or pass to peers,
        // and naturally converges on <phasor-floor action="done"/> or depthMode budget cap.
        if (!roundState.cancelled && !isTargetedShortQuote && latestHarvested.length > 0) {
          let consecutiveDoneCount = 0;
          let closingBeatUsed = false;
          while (!roundState.cancelled) {
            const liveCfg = this.store.getTask(task.id)?.groupConfig ?? groupCfg;
            const liveMembers: GroupParticipantSpec[] = (liveCfg.members ?? members)
              .filter((m) => m.enabled !== false)
              .map((m) => ({
                id: m.id,
                name: m.name,
                handle: m.handle,
                agentId: m.agentId,
                model: m.model,
                roleSummary: m.roleSummary,
                enabled: m.enabled
              }));
            const liveDepthMode = liveCfg.depthMode ?? 'natural';
            const liveBanterMode = liveCfg.banterMode ?? 'smart_pick';
            const maxFollowUps = getGroupDepthMaxFollowUps(liveDepthMode);

            const decision = decideNextGroupFloorSpeaker({
              members: liveMembers,
              latestReplies: latestHarvested,
              recentSpeakerIds,
              followUpCount,
              consecutiveDoneCount,
              userText: rawText,
              afterParallelOpening: isParallelOpeningBurst && !input.continueGroupDiscussion,
              banterMode: liveBanterMode,
              depthMode: liveDepthMode,
              rotationCursor: liveCfg.rotationCursor ?? 0,
              primaryHostMemberId: primaryHostId,
              closingBeatUsed
            });
            consecutiveDoneCount = decision.nextConsecutiveDone;
            if (!decision.continue || !decision.nextMemberId) {
              break;
            }

            const isClosingBeat = Boolean(decision.isClosingBeat);
            if (isClosingBeat) {
              closingBeatUsed = true;
            }
            followUpCount += 1;
            roundState.phase = 'banter';
            roundState.relayStep = { current: followUpCount, max: maxFollowUps };
            roundState.listening = [];
            const nextSlot = { memberId: decision.nextMemberId, turnRole: 'banter' as const };
            const relayPreLaunchLastId = captureTimelineTailId();
            const relayRun = launchSlotRun(nextSlot, {
              isCrossTalk: true,
              isClosingBeat,
              floorPromptHint: decision.reasonHint,
              relayStep: { current: followUpCount, max: maxFollowUps }
            });
            this.emitAgentGroupPresence(task.id);
            if (!relayRun) break;

            const relayEntry = [{ slot: nextSlot, run: relayRun }];
            await waitForWaveRunsSettled(relayEntry);
            if (roundState.cancelled) break;
            latestHarvested = harvestWaveOutputs(relayEntry, relayPreLaunchLastId);
            for (const h of latestHarvested) {
              if (!h.silent && h.content.trim()) {
                recentSpeakerIds.push(h.memberId);
              }
            }
          }
        }
      } finally {
        this.releaseGroupRoundResourceLocks(task.id, roundId);
        // Settle any in-room (non-worktree) claims created in this round so future rounds never stall on stale locks
        const snapBeforeCleanup = this.store.getTask(task.id);
        if (snapBeforeCleanup?.groupConfig?.claims?.length) {
          let changed = false;
          const settledClaims = snapBeforeCleanup.groupConfig.claims.map((c) => {
            if (
              c.roundId === roundId &&
              !c.workerTaskId &&
              (c.status === 'running' || c.status === 'claimed')
            ) {
              changed = true;
              return {
                ...c,
                status: roundState.cancelled ? ('released' as const) : ('completed' as const),
                updatedAt: new Date().toISOString()
              };
            }
            return c;
          });
          if (changed) {
            this.updateTask(task.id, {
              groupConfig: {
                ...snapBeforeCleanup.groupConfig,
                claims: settledClaims
              }
            });
          }
        }
        const curState = this.activeAgentGroupRounds.get(task.id);
        if (curState?.roundId === roundId) {
          this.activeAgentGroupRounds.delete(task.id);
          this.emitAgentGroupPresence(task.id);

          const queued = this.queuedAgentGroupInputs.get(task.id);
          if (!roundState.cancelled && queued && queued.length > 0) {
            const nextInput = queued.shift()!;
            if (queued.length === 0) {
              this.queuedAgentGroupInputs.delete(task.id);
            }
            this.emitAgentGroupPresence(task.id);
            setTimeout(() => {
              try {
                this.startRun(task.id, nextInput);
              } catch {
                // Ignore if task was deleted
              }
            }, 40).unref?.();
          } else {
            const stillRunning = this.store
              .listRuns(task.id)
              .some((r) => r.status === 'running');
            if (!stillRunning) {
              this.updateTask(task.id, { status: 'review' });
            }
          }
        }
      }
    })();

    void allScheduledSlots;
    return firstWaveRuns[0].run;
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
    const baseSessionSlotKey = chosenProvider
      ? `${run.agentId}@provider:${chosenProvider.id}`
      : run.agentId;
    const sessionSlotKey = run.groupMemberId
      ? `member:${run.groupMemberId}:${baseSessionSlotKey}`
      : baseSessionSlotKey;
    const groupNodeMeta: Record<string, unknown> = run.groupMemberId
      ? {
          groupMemberId: run.groupMemberId,
          groupMemberName: run.groupMemberName ?? null,
          groupMemberHandle: run.groupMemberHandle ?? null,
          groupTurnRole: run.groupTurnRole ?? null,
          groupRoundId: run.groupRoundId ?? null
        }
      : {};
    const updateGroupMemberActivity = (activity: string) => {
      if (!run.groupMemberId) return;
      const roundState = this.activeAgentGroupRounds.get(task.id);
      const entry = roundState?.speaking.get(run.groupMemberId);
      if (entry && entry.activity !== activity) {
        entry.activity = activity;
        this.emitAgentGroupPresence(task.id);
      }
    };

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
          Object.assign(engineEnv, buildAgentApiKeyEnv(run.agentId, engineCfg.apiKey));
        } else if (engineCfg.authMode === 'provider') {
          const provider =
            engineCfg.providers.find((p) => p.id === engineCfg.activeProviderId && p.enabled) ??
            engineCfg.providers.find((p) => p.enabled);
          if (provider) {
            providerConfig = {
              id: provider.id,
              name: provider.name,
              protocol: getAgentDefaultProviderProtocol(run.agentId),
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
    const isCurrentController = () => this.activeControllers.get(run.id) === controller;
    let banterTimedOut = false;
    const banterTimeoutTimer =
      run.groupTurnRole === 'banter'
        ? setTimeout(() => {
            banterTimedOut = true;
            controller.abort();
          }, 90_000)
        : null;
    banterTimeoutTimer?.unref?.();

    const ephemeralHandle = this.ephemeralWorktreeByRunId.get(run.id) ?? null;
    const effectiveWorktreePath = ephemeralHandle?.ephemeralPath ?? task.worktreePath;
    const beforeFiles = new Set(listGitChangedFiles(effectiveWorktreePath));
    const isReadOnlyDelegation =
      this.getMcpRunPruningContext(task.id, run.id).capability === 'readOnly';
    const hasConcurrentWriteRunOnSameWorktree =
      isReadOnlyDelegation &&
      !ephemeralHandle &&
      this.store.listRuns(task.id).some((other) => {
        if (other.id === run.id || other.status !== 'running') return false;
        if (this.ephemeralWorktreeByRunId.has(other.id)) return false;
        return this.getMcpRunPruningContext(task.id, other.id).capability !== 'readOnly';
      });
    const readOnlySnapshot: ReadOnlyWorkspaceSnapshot | null =
      isReadOnlyDelegation && !hasConcurrentWriteRunOnSameWorktree
        ? captureReadOnlyWorkspaceSnapshot(effectiveWorktreePath)
        : null;
    let readOnlyRestoredOnce = false;
    const enforceReadOnlyRollbackIfNeeded = () => {
      if (!readOnlySnapshot || readOnlyRestoredOnce) return;
      readOnlyRestoredOnce = true;
      const rollback = restoreReadOnlyWorkspaceViolations(readOnlySnapshot);
      if (rollback.violated) {
        const touched = [
          ...rollback.restoredModified.map((f) => `restored: ${f}`),
          ...rollback.restoredDeleted.map((f) => `undeleted: ${f}`),
          ...rollback.removedCreated.map((f) => `removed: ${f}`)
        ];
        this.invalidateWorkspaceFilesCache(task.id);
        this.appendNode({
          taskId: task.id,
          runId: run.id,
          parentId: this.trees.getLatestNode(task.id)?.id ?? parentNodeId,
          type: 'status',
          agentId: run.agentId,
          title: 'Read-Only Guard Rolled Back Unauthorized File Changes',
          content: `Reverted ${touched.length} unauthorized file change(s) made during readOnly run: ${touched.slice(0, 10).join(', ')}`,
          meta: {
            kind: 'readonly_guard_rollback',
            restoredModified: rollback.restoredModified,
            restoredDeleted: rollback.restoredDeleted,
            removedCreated: rollback.removedCreated
          }
        });
      }
    };
    let currentParentId = parentNodeId;
    let sawRateLimit = false;
    let capturedSessionId: string | null = run.sessionId ?? resumeSessionId;

    const flushInFlightChannel = (channel: 'message' | 'thought') => {
      const key = `${run.id}:${channel}`;
      const existing = this.inFlightNodes.get(key);
      if (!existing) return;
      this.flushPendingDelta(existing.id);
      this.inFlightNodes.delete(key);
      if (channel === 'message' && run.groupMemberId && existing.content) {
        const { cleanText, emojis, silent, floor, decisions } = extractReactionDirectives(
          existing.content
        );
        existing.content = cleanText;
        if (floor) {
          this.groupFloorByRunId.set(run.id, floor);
        }
        if (decisions.length > 0) {
          for (const decision of decisions) {
            this.pinGroupDecision(task.id, {
              content: decision,
              sourceNodeId: existing.id,
              authorMemberId: run.groupMemberId,
              authorName: run.groupMemberName || run.agentId
            });
          }
        }
        const targetNodeId = this.groupReactionTargetByRunId.get(run.id);
        if (targetNodeId && emojis.length > 0) {
          for (const emoji of emojis) {
            this.addAutoTaskNodeReaction(task.id, targetNodeId, {
              emoji,
              actorId: run.groupMemberId,
              actorName: run.groupMemberName || run.agentId
            });
          }
        }
        if (silent && !cleanText) {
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
          return;
        }
      }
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

      const extraStdioMcpServers = [
        ...(this.store.getSettings().mcp.servers ?? []),
        ...this.plugins.getActivePluginMcpServers()
      ]
        .filter((s) => s.enabled && s.transport === 'stdio' && s.command.trim().length > 0)
        .map((s) => ({
          name: s.name,
          command: s.command.trim(),
          args: s.args ?? [],
          env: Object.entries(s.env ?? {}).map(([name, value]) => ({ name, value }))
        }));
      const combinedMcpServers = [...workbenchMcpServers, ...extraStdioMcpServers];

      await adapter.run({
        cwd: effectiveWorktreePath,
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
          : run.groupMemberId
            ? `${task.id}:member:${run.groupMemberId}:${run.agentId}:${run.profileId ?? 'default'}`
            : `${task.id}:${run.agentId}:${run.profileId ?? 'default'}`,
        mcpServers: combinedMcpServers,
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
            (/^(新会话|新建任务|新建群聊|未命名任务|New Session|New Task|New Group Chat|Untitled)(\s*\d+)?$/i.test(
              latestTask.title.trim()
            ) ||
              latestTask.groupConfig?.autoTitlePending === true)
          ) {
            this.updateTask(task.id, {
              title: clean,
              ...(latestTask.groupConfig
                ? { groupConfig: { ...latestTask.groupConfig, autoTitlePending: false } }
                : {})
            });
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
          if (!isCurrentController()) return;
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
              meta: {
                ...groupNodeMeta,
                streaming: true,
                model: run.model,
                executionMode: run.executionMode
              },
              createdAt: new Date().toISOString()
            };
            this.inFlightNodes.set(key, node);
            currentParentId = node.id;
            updateGroupMemberActivity(evt.channel === 'thought' ? '思考中...' : '正在发言...');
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

          // Hard read-only guard: auto-deny any file/git mutation approval request on readOnly runs
          if (isReadOnlyDelegation) {
            if (isMutatingReadOnlyApprovalRequest(req)) {
              this.appendNode({
                taskId: task.id,
                runId: run.id,
                parentId: currentParentId,
                type: 'status',
                agentId: run.agentId,
                title: `Blocked by Read-Only Guard: ${req.title}`,
                content: `Denied mutating tool request (${toolName ?? 'tool'}) because this run has capability="readOnly".`,
                meta: {
                  kind: 'readonly_guard_denied',
                  toolName
                }
              });
              return { approved: false, rememberAlways: false };
            }
            if (!matchedPattern) {
              const preferredReadAllow =
                req.options?.find((o) => o.kind === 'allow_once') ??
                req.options?.find((o) => o.kind === 'allow_always');
              return {
                approved: true,
                optionId: preferredReadAllow?.optionId,
                rememberAlways: false
              };
            }
          }

          // Auto-approve reading Phasor's own built-in skill files without interrupting the user
          const isPhasorBuiltinSkillRead =
            !matchedPattern && isSafePhasorBuiltinSkillReadApproval(req, { dataDir: this.dataDir });
          if (isPhasorBuiltinSkillRead) {
            return { approved: true, rememberAlways: false };
          }

          // YOLO (full-auto) mode auto-approves non-destructive tool calls silently without interrupting the user
          if (!matchedPattern && (run.executionMode ?? 'full-auto') === 'full-auto') {
            const preferredAllow =
              req.options?.find((o) => o.kind === 'allow_always') ??
              req.options?.find((o) => o.kind === 'allow_once');
            return {
              approved: true,
              optionId: preferredAllow?.optionId,
              rememberAlways: true
            };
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
          this.fireWebhooks(
            'approval.requested',
            `Approval Needed (${task.title})`,
            `${req.title}\n${req.description}`
          );

          const result = await new Promise<{
            approved: boolean;
            optionId?: string;
            rememberAlways?: boolean;
          }>((resolve) => {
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
          });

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
          if (!isCurrentController()) return;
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

          let nodeContent = evt.content;
          let pendingDecisions: string[] = [];
          if (evt.type === 'tool_call') {
            updateGroupMemberActivity(evt.title || '调用工具中...');
            if (run.groupMemberId) {
              const toolName = String(evt.meta?.toolName ?? evt.title ?? '');
              const acpKind = typeof evt.meta?.acpKind === 'string' ? evt.meta.acpKind : undefined;
              const claimOutcome = this.tryAutoClaimExclusiveGroupAction(
                task.id,
                run,
                toolName,
                acpKind,
                nodeContent
              );
              if (claimOutcome === 'preempted') {
                return;
              }
            }
          } else if (evt.type === 'message' && run.groupMemberId && nodeContent) {
            const { cleanText, emojis, silent, floor, decisions } =
              extractReactionDirectives(nodeContent);
            nodeContent = cleanText;
            pendingDecisions = decisions;
            if (floor) {
              this.groupFloorByRunId.set(run.id, floor);
            }
            const targetNodeId = this.groupReactionTargetByRunId.get(run.id);
            if (targetNodeId && emojis.length > 0) {
              for (const emoji of emojis) {
                this.addAutoTaskNodeReaction(task.id, targetNodeId, {
                  emoji,
                  actorId: run.groupMemberId,
                  actorName: run.groupMemberName || run.agentId
                });
              }
            }
            if (silent && !cleanText) {
              if (pendingDecisions.length > 0) {
                for (const decision of pendingDecisions) {
                  this.pinGroupDecision(task.id, {
                    content: decision,
                    sourceNodeId: null,
                    authorMemberId: run.groupMemberId,
                    authorName: run.groupMemberName || run.agentId
                  });
                }
              }
              return;
            }
          }

          const normalizedFilePath =
            ephemeralHandle && evt.filePath
              ? normalizeEphemeralPathReference(
                  evt.filePath,
                  ephemeralHandle.ephemeralPath,
                  task.worktreePath
                )
              : evt.filePath;
          const normalizedMeta =
            ephemeralHandle && Array.isArray(evt.meta?.locations)
              ? {
                  ...(evt.meta ?? {}),
                  locations: (evt.meta.locations as Array<Record<string, unknown>>).map((loc) =>
                    typeof loc?.path === 'string'
                      ? {
                          ...loc,
                          path: normalizeEphemeralPathReference(
                            loc.path,
                            ephemeralHandle.ephemeralPath,
                            task.worktreePath
                          )
                        }
                      : loc
                  )
                }
              : (evt.meta ?? {});

          const node = this.appendNode({
            taskId: task.id,
            runId: run.id,
            parentId: currentParentId,
            type: evt.type === 'rate_limited' ? 'error' : evt.type,
            agentId: run.agentId,
            title: evt.title,
            content: nodeContent,
            meta: {
              ...groupNodeMeta,
              ...normalizedMeta,
              model: run.model,
              executionMode: run.executionMode,
              filePath: normalizedFilePath,
              rateLimited: evt.type === 'rate_limited',
              ...(errorCategory ? { errorCategory } : {})
            }
          });
          currentParentId = node.id;

          if (run.groupMemberId && pendingDecisions.length > 0) {
            for (const decision of pendingDecisions) {
              this.pinGroupDecision(task.id, {
                content: decision,
                sourceNodeId: node.id,
                authorMemberId: run.groupMemberId,
                authorName: run.groupMemberName || run.agentId
              });
            }
          }

          if (evt.type === 'artifact' && normalizedFilePath) {
            this.recordArtifact({
              taskId: task.id,
              runId: run.id,
              sourceNodeId: node.id,
              filePath: normalizedFilePath,
              changeType: evt.changeType ?? 'report',
              summary: evt.content
            });
          }
        }
      });

      if (!isCurrentController()) {
        return;
      }
      flushAllInFlight();
      if (controller.signal.aborted) {
        throw new Error('Stopped by user.');
      }

      // Guard against silent empty-reply completions (e.g., reasoning models exhausting
      // max_tokens purely inside thinking before emitting the final response or html-preview).
      const finishedRunNodes = this.trees
        .list(task.id)
        .filter(
          (n) =>
            n.runId === run.id && !(n.meta && (n.meta as Record<string, unknown>).parentToolUseId)
        );
      const hasVisibleAssistantMsg = finishedRunNodes.some(
        (n) => n.type === 'message' && typeof n.content === 'string' && n.content.trim().length > 0
      );
      const hasErrorNode = finishedRunNodes.some((n) => n.type === 'error');
      const totalThoughtChars = finishedRunNodes
        .filter((n) => n.type === 'thought')
        .reduce((sum, n) => sum + (n.content?.length ?? 0), 0);
      const toolStepCount = finishedRunNodes.filter((n) => n.type === 'tool_call').length;

      if (
        !hasVisibleAssistantMsg &&
        !hasErrorNode &&
        (totalThoughtChars > 0 || toolStepCount > 0)
      ) {
        const looksLikeThinkingTruncation =
          totalThoughtChars >= 8000 ||
          (typeof run.outputTokens === 'number' && run.outputTokens >= 15500);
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
      if (controller.signal.aborted) {
        throw new Error('Stopped by user.');
      }

      // Enforce readOnly workspace integrity BEFORE scanning for newly produced artifacts
      enforceReadOnlyRollbackIfNeeded();

      // Converge isolated ephemeral write worktree (when active) or scan primary worktree for artifacts
      this.invalidateWorkspaceFilesCache(task.id);
      const existingArtifacts = new Set(
        this.store
          .listArtifacts(task.id)
          .filter((a) => a.runId === run.id)
          .map((a) => a.filePath)
      );
      if (ephemeralHandle) {
        this.ephemeralWorktreeByRunId.delete(run.id);
        const convergence = convergeEphemeralWriteWorktree({
          handle: ephemeralHandle,
          patchesDir: path.join(this.dataDir, 'delegation-patches'),
          skipApply: sawRateLimit || controller.signal.aborted
        });
        this.ephemeralConvergenceByRunId.set(run.id, convergence);
        const owningBatchId = this.runToDelegationBatch.get(run.id);
        const owningBatch = owningBatchId ? this.delegationBatches.get(owningBatchId) : undefined;
        if (owningBatch) {
          owningBatch.ephemeralWorktreesByRunId.set(run.id, convergence);
          this.persistDelegationBatch(owningBatch.batchId);
        }
        if (convergence.mergeStatus === 'clean' && convergence.changedFiles.length > 0) {
          const convNode = this.appendNode({
            taskId: task.id,
            runId: run.id,
            parentId: currentParentId,
            type: 'status',
            agentId: run.agentId,
            title: `Isolated Worktree Converged (${convergence.changedFiles.length} file(s))`,
            content:
              convergence.stat ||
              `Merged ${convergence.changedFiles.join(', ')} cleanly into workspace via 3-way apply.`,
            meta: {
              kind: 'ephemeral_worktree_converged',
              mergeStatus: convergence.mergeStatus,
              changedFiles: convergence.changedFiles,
              stat: convergence.stat
            }
          });
          currentParentId = convNode.id;
          for (const file of convergence.changedFiles) {
            if (!existingArtifacts.has(file)) {
              this.recordArtifact({
                taskId: task.id,
                runId: run.id,
                sourceNodeId: currentParentId,
                filePath: file,
                changeType: 'modified',
                summary: `Converged from @${run.agentId} isolated ephemeral worktree`
              });
            }
          }
        } else if (convergence.mergeStatus === 'conflict') {
          const conflictNode = this.appendNode({
            taskId: task.id,
            runId: run.id,
            parentId: currentParentId,
            type: 'status',
            agentId: run.agentId,
            title: `Parallel Write Conflict Isolated (${convergence.conflictFiles.join(', ')})`,
            content: `Primary workspace kept clean without conflict markers. Full patch preserved at ${convergence.savedPatchPath ?? 'patchesDir'} for coordinator reconciliation.`,
            meta: {
              kind: 'ephemeral_worktree_converged',
              mergeStatus: 'conflict',
              changedFiles: convergence.changedFiles,
              conflictFiles: convergence.conflictFiles,
              savedPatchPath: convergence.savedPatchPath
            }
          });
          currentParentId = conflictNode.id;
        }
      } else {
        const afterFiles = listGitChangedFiles(task.worktreePath);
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
      this.clearBrowserActivityIfRunEnded(task.id, finalRun.id);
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
      if (!hasOtherActiveRun && !this.hasActiveAgentGroupRound(task.id)) {
        this.updateTask(task.id, {
          status: 'review'
        });
      }
      if ((task.tags ?? []).includes('bot-group-worker')) {
        this.bot.notifySpawnedWorktreeTaskFinished?.(task, finalRun);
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
        if (!sawRateLimit) {
          this.canvasPipelineRunner.onTaskRunCompleted(finalRun);
        }
      }
      this.tryWakeParentAfterWorkers(task.id);
      if (task.parentTaskId) {
        this.tryWakeParentAfterWorkers(task.parentTaskId);
      }
    } catch (err) {
      if (this.disposed || !isCurrentController()) return;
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

      const isSilentlyCancelled = this.silentlyCancelledRunIds.delete(run.id);
      if (!banterTimedOut && !isSilentlyCancelled) {
        this.appendNode({
          taskId: task.id,
          runId: run.id,
          parentId: currentParentId,
          type: 'error',
          agentId: run.agentId,
          title: aborted ? 'Run Cancelled' : 'Run Failed',
          content: message,
          meta: { ...groupNodeMeta, aborted, errorCategory, model: run.model ?? null }
        });
      }

      const finalRun: Run = {
        ...run,
        sessionId: capturedSessionId,
        status: aborted ? 'cancelled' : 'failed',
        errorMessage: message,
        endedAt: new Date().toISOString()
      };
      this.store.upsertRun(finalRun);
      this.broadcast({ event: 'run.updated', payload: finalRun });
      this.clearBrowserActivityIfRunEnded(task.id, finalRun.id);
      this.log(
        aborted ? 'warn' : 'error',
        'run',
        `Run ${run.id.slice(0, 8)} ${aborted ? 'cancelled' : 'failed'}: ${message}`
      );
      if (!aborted) {
        this.fireWebhooks('run.failed', `${task.title} (failed)`, `${run.agentId}: ${message}`);
      }

      const hasOtherActiveRunErr = this.store
        .listRuns(task.id)
        .some((r) => r.id !== finalRun.id && r.status === 'running');
      if (!hasOtherActiveRunErr && !this.hasActiveAgentGroupRound(task.id)) {
        this.updateTask(task.id, {
          status: aborted ? 'review' : 'failed'
        });
      }
      if ((task.tags ?? []).includes('bot-group-worker')) {
        this.bot.notifySpawnedWorktreeTaskFinished?.(task, finalRun);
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
      enforceReadOnlyRollbackIfNeeded();
      const leftoverEphem = this.ephemeralWorktreeByRunId.get(run.id);
      if (leftoverEphem) {
        this.ephemeralWorktreeByRunId.delete(run.id);
        convergeEphemeralWriteWorktree({
          handle: leftoverEphem,
          patchesDir: path.join(this.dataDir, 'delegation-patches'),
          skipApply: true
        });
      }
      if (banterTimeoutTimer) {
        clearTimeout(banterTimeoutTimer);
      }
      if (this.activeControllers.get(run.id) === controller) {
        this.activeControllers.delete(run.id);
      }
      const settled = this.store.getRun(run.id) ?? run;
      this.notifyRunSettled(settled);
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
    let specialistMeta: { id: string; handle: string; nameZh: string; nameEn: string } | null =
      null;
    let specialistPreferredModel: string | null = null;
    const specialistMatch = matchSpecialistMention(
      `@${rawMention} ${body}`,
      this.listSpecialists()
    );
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
    const profileId = sameAsTask
      ? (task.activeProfileId ?? defaults.profileId)
      : defaults.profileId;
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
      const fileList = snap.changedFiles
        .slice(0, 20)
        .map((f) => `- ${f}`)
        .join('\n');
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
    const batchCreatedAt = new Date().toISOString();
    if (normalizedSteps.length >= 2 || hasCrossAgentTarget || callerRunId) {
      batchId = crypto.randomUUID();
      this.delegationBatches.set(batchId, {
        batchId,
        taskId,
        masterAgentId,
        originalPrompt,
        mode: effectiveMode,
        status: 'running',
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
        createdAt: batchCreatedAt,
        updatedAt: batchCreatedAt,
        remainingSteps: [],
        stepRunIdByStepId: new Map<string, string>(),
        stepIdByRunId: new Map<string, string>(),
        completedOrSkippedStepIds: new Set<string>(),
        pendingRunIds: new Set<string>(),
        skippedRunIds: new Set<string>(),
        interruptedRunIds: new Set<string>(),
        ephemeralWorktreesByRunId: new Map<string, EphemeralWorktreeConvergence>(),
        results: []
      });
    }

    const batch = batchId ? this.delegationBatches.get(batchId) : undefined;
    const dispatchedRuns = new Array<Run>(normalizedSteps.length);
    const isOrderedMode =
      effectiveMode === 'pipeline' || effectiveMode === 'dag' || effectiveMode === 'loop';
    const isLoopMode = effectiveMode === 'loop';

    // Pre-allocate run IDs for root steps and provision ephemeral worktrees up front when >= 2 concurrent write steps launch
    const preAllocatedRootRunIdByIdx = new Map<number, string>();
    const rootWaveSpecs: Array<{
      runId: string;
      stepId: string;
      agentId: AgentId;
      capability?: 'readOnly' | 'write';
    }> = [];
    for (let i = 0; i < normalizedSteps.length; i++) {
      const step = normalizedSteps[i];
      const runtimeStepId = isLoopMode ? `r1-${step.stepId}` : step.stepId;
      const runtimeDeps = isLoopMode
        ? step.dependsOnStepIds.map((d) => `r1-${d}`)
        : step.dependsOnStepIds;
      if (runtimeDeps.length === 0) {
        const rootRunId = crypto.randomUUID();
        preAllocatedRootRunIdByIdx.set(i, rootRunId);
        const preview = this.resolveDelegationStepPreview(task, step.rawMention, step.body);
        rootWaveSpecs.push({
          runId: rootRunId,
          stepId: runtimeStepId,
          agentId: preview.agentId,
          capability: step.capability
        });
      }
    }
    if (batchId && rootWaveSpecs.length >= 2) {
      this.provisionWaveEphemeralWorktrees({
        task,
        batchId,
        items: rootWaveSpecs
      });
    }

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
        const preRunId = preAllocatedRootRunIdByIdx.get(i);
        if (batch && preRunId) {
          batch.stepRunIdByStepId.set(runtimeStepId, preRunId);
          batch.stepIdByRunId.set(preRunId, runtimeStepId);
        }
        const startedRun = this.startRun(
          taskId,
          i === 0
            ? { ...(baseInput ?? {}), prompt: `@${step.rawMention} ${step.body}` }
            : { prompt: `@${step.rawMention} ${step.body}` },
          {
            ...(i === 0 ? (baseOpts ?? {}) : {}),
            existingQueuedRunId: preRunId,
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
        if (step.capability) {
          this.delegationCapabilityByRunId.set(queuedRunId, step.capability);
        }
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

    if (batchId) {
      this.persistDelegationBatch(batchId);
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
  ): {
    mode: DelegationMode;
    maxRounds?: number;
    steps: DelegationStepInput[];
    rationale?: string;
  } {
    const tagMatch = rawText.match(
      /<phasor_delegation_plan>\s*([\s\S]*?)\s*<\/phasor_delegation_plan>/i
    );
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
      const allowedHandles = new Set(fallbackSteps.map((s) => normalizeMentionAlias(s.rawMention)));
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
          const rawAgent = String(st?.agent ?? '')
            .replace(/^@/, '')
            .trim();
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
          const dependsOn = rawDeps.map((d) => String(d ?? '').trim()).filter((d) => d.length > 0);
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
    const durationMs =
      !Number.isNaN(startMs) && !Number.isNaN(endMs) ? Math.max(0, endMs - startMs) : 0;
    const toolCalls = runNodes.filter((n) => n.type === 'tool_call').length;
    const thoughts = runNodes.filter((n) => n.type === 'thought').length;
    const stepCount = toolCalls > 0 ? toolCalls : thoughts;

    const existingResultIdx = batch.results.findIndex((r) => r.runId === run.id);
    const stepId =
      batch.stepIdByRunId.get(run.id) ??
      (typeof delNode?.meta?.delegationStepId === 'string'
        ? delNode.meta.delegationStepId
        : undefined);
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

    const ephemeralConv =
      batch.ephemeralWorktreesByRunId.get(run.id) ?? this.ephemeralConvergenceByRunId.get(run.id);
    const attributionBlock =
      ephemeralConv?.mergeStatus === 'clean' && ephemeralConv.changedFiles.length > 0
        ? `\n\n[隔离工作树三路归并 — @${run.agentId} 独立变更 (${ephemeralConv.changedFiles.length} 个文件)]\n- 变更文件: ${ephemeralConv.changedFiles.map((f) => `\`${f}\``).join(', ')}${ephemeralConv.stat ? `\n- Diff 统计:\n${ephemeralConv.stat}` : ''}`
        : ephemeralConv?.mergeStatus === 'conflict'
          ? `\n\n[⚠️ 并发写冲突已安全隔离 — @${run.agentId}]\n- 冲突文件: ${ephemeralConv.conflictFiles.map((f) => `\`${f}\``).join(', ')}\n- 说明: 主工作区已保持无冲突干净状态，完整补丁已保存至 \`${ephemeralConv.savedPatchPath ?? 'patchesDir'}\` 待主控裁决整合${ephemeralConv.diffPreview ? `\n\`\`\`diff\n${ephemeralConv.diffPreview}\n\`\`\`` : ''}`
          : '';
    const enrichedSummary =
      !wasSkipped && finalStatus === 'completed' && attributionBlock
        ? `${summary}${attributionBlock}`
        : summary;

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
      summary: enrichedSummary,
      durationMs,
      stepCount,
      ref: typeof delNode?.meta?.ref === 'string' ? delNode.meta.ref : undefined,
      emittedResultNode: false,
      ...(ephemeralConv ? { ephemeralConvergence: ephemeralConv } : {})
    };
    if (existingResultIdx >= 0) {
      batch.results[existingResultIdx] = resultRecord;
    } else {
      batch.results.push(resultRecord);
    }

    if (stepId && (wasSkipped || finalStatus === 'completed')) {
      batch.completedOrSkippedStepIds.add(stepId);
      batch.interruptedRunIds.delete(run.id);
    } else if (!wasSkipped && finalStatus !== 'completed') {
      batch.interruptedRunIds.add(run.id);
      if (batch.pendingRunIds.size === 0 && batch.remainingSteps.length > 0) {
        batch.status = 'paused';
      }
    }
    this.persistDelegationBatch(batchId);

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
      this.deletePersistedDelegationBatch(batchId);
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
        batch.remainingSteps = batch.remainingSteps.filter(
          (st) => !readyRunIds.has(st.queuedRunId)
        );
        if (readySteps.length >= 2) {
          this.provisionWaveEphemeralWorktrees({
            task,
            batchId: batch.batchId,
            items: readySteps.map((st) => ({
              runId: st.queuedRunId,
              stepId: st.stepId,
              agentId: this.resolveDelegationStepPreview(task, st.rawMention, st.body).agentId,
              capability: st.capability
            }))
          });
        }

        for (const nextStep of readySteps) {
          // Mark pending synchronously before setTimeout so concurrent completions cannot trigger premature synthesis
          batch.pendingRunIds.add(nextStep.queuedRunId);
          batch.interruptedRunIds.delete(nextStep.queuedRunId);
          batch.status = 'running';
          this.runToDelegationBatch.set(nextStep.queuedRunId, batch.batchId);
          if (nextStep.capability) {
            this.delegationCapabilityByRunId.set(nextStep.queuedRunId, nextStep.capability);
          }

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
          this.delegationPriorContextByRunId.set(nextStep.queuedRunId, priorContextBlock);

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
        this.persistDelegationBatch(batch.batchId);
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

      if (
        latestCritic &&
        latestCritic.status === 'completed' &&
        latestCritic.loopVerdict === 'revise'
      ) {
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
              ...(batch.selectionSource
                ? { delegationSelectionSource: batch.selectionSource }
                : {}),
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
        this.delegationPriorContextByRunId.set(firstRunId, feedbackContextBlock);
        this.persistDelegationBatch(batch.batchId);
        return true;
      }
    }

    // Wait for the dispatching coordinator MCP turn to conclude before waking synthesis
    if (batch.callerRunId && this.store.getRun(batch.callerRunId)?.status === 'running') {
      batch.readyForSynthesis = true;
      this.persistDelegationBatch(batch.batchId);
      return false;
    }

    // Flush any deferred delegation_result nodes cleanly right before coordinator synthesis
    for (const r of batch.results) {
      if (r.status !== 'cancelled') {
        this.emitDelegationResultNode(batch, r);
      }
    }

    this.deletePersistedDelegationBatch(batchId);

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
      (params.taskId?.trim()) ||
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
        throw new Error(
          `Unknown agent "${item.agent}". Available agents: ${availableList || 'simulator'}`
        );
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
      batch.interruptedRunIds.delete(runId);
      if (stepId) batch.completedOrSkippedStepIds.delete(stepId);
      batch.results = batch.results.filter((r) => r.runId !== runId);
      batch.remainingSteps = batch.remainingSteps.filter((st) => st.queuedRunId !== runId);
      this.restoreQueuedRunsForDelegationBatch(batch);
      batch.status = 'running';
      this.persistDelegationBatch(batch.batchId);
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
    const stepIndex =
      typeof meta.pipelineStepIndex === 'number' ? meta.pipelineStepIndex : undefined;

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
        delegationStage:
          typeof meta.delegationStage === 'number' ? meta.delegationStage : undefined,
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
    batch.interruptedRunIds.delete(runId);
    batch.skippedRunIds.add(runId);
    batch.remainingSteps = batch.remainingSteps.filter((st) => st.queuedRunId !== runId);
    this.restoreQueuedRunsForDelegationBatch(batch);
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
    this.persistDelegationBatch(batchId);

    const advanced = this.advanceDelegationBatch(batchId);
    return { ok: true, skippedRunId: runId, advanced };
  }

  private restoreQueuedRunsForDelegationBatch(batch: {
    batchId: string;
    remainingSteps: Array<{ queuedRunId: string }>;
  }): string[] {
    const restored: string[] = [];
    for (const st of batch.remainingSteps) {
      this.runToDelegationBatch.set(st.queuedRunId, batch.batchId);
      const qRun = this.store.getRun(st.queuedRunId);
      if (qRun && qRun.status !== 'queued' && qRun.status !== 'running') {
        const nextQueued: Run = {
          ...qRun,
          status: 'queued',
          errorMessage: null,
          endedAt: null
        };
        this.store.upsertRun(nextQueued);
        this.broadcast({ event: 'run.updated', payload: nextQueued });
        restored.push(st.queuedRunId);
      }
    }
    return restored;
  }

  listTaskDelegationBatches(taskId: string): PersistedDelegationBatch[] {
    for (const [bId, b] of this.delegationBatches.entries()) {
      if (b.taskId === taskId) {
        this.persistDelegationBatch(bId);
      }
    }
    return this.store.listDelegationBatches(taskId);
  }

  resumeDelegationBatch(batchId: string): {
    ok: boolean;
    batchId: string;
    status: string;
    resumedRunIds: string[];
    queuedRunIds: string[];
    advancedToNextStage: boolean;
  } {
    const batch = this.delegationBatches.get(batchId);
    if (!batch) {
      throw new Error(`Delegation batch not found: ${batchId}`);
    }
    const task = this.store.getTask(batch.taskId);
    if (!task) {
      this.deletePersistedDelegationBatch(batchId);
      throw new Error(`Task not found for delegation batch: ${batchId}`);
    }

    this.restoreQueuedRunsForDelegationBatch(batch);
    const remainingQueuedIds = new Set(batch.remainingSteps.map((s) => s.queuedRunId));
    const runsToRetrySet = new Set<string>(batch.interruptedRunIds);

    for (const [stId, rId] of batch.stepRunIdByStepId.entries()) {
      if (
        !batch.completedOrSkippedStepIds.has(stId) &&
        !batch.skippedRunIds.has(rId) &&
        !batch.pendingRunIds.has(rId) &&
        !remainingQueuedIds.has(rId)
      ) {
        runsToRetrySet.add(rId);
      }
    }

    const runsToRetry = Array.from(runsToRetrySet).filter((rId) => Boolean(this.store.getRun(rId)));
    batch.interruptedRunIds.clear();
    batch.callerRunId = null;
    batch.status = 'running';

    if (runsToRetry.length > 0) {
      if (runsToRetry.length >= 2) {
        this.provisionWaveEphemeralWorktrees({
          task,
          batchId: batch.batchId,
          items: runsToRetry.map((rId) => {
            const existingRun = this.store.getRun(rId);
            return {
              runId: rId,
              stepId: batch.stepIdByRunId.get(rId),
              agentId: existingRun?.agentId ?? task.activeAgentId,
              capability: this.delegationCapabilityByRunId.get(rId) ?? 'write'
            };
          })
        });
      }
      const resumedRunIds: string[] = [];
      for (const rId of runsToRetry) {
        const retried = this.retryDelegationRun(rId);
        resumedRunIds.push(retried.id);
      }
      this.persistDelegationBatch(batchId);
      return {
        ok: true,
        batchId,
        status: 'running',
        resumedRunIds,
        queuedRunIds: batch.remainingSteps.map((s) => s.queuedRunId),
        advancedToNextStage: false
      };
    }

    const advanced = this.advanceDelegationBatch(batchId);
    const stillActive = this.delegationBatches.has(batchId);
    if (stillActive) {
      this.persistDelegationBatch(batchId);
    }
    return {
      ok: true,
      batchId,
      status: stillActive ? 'running' : 'completed',
      resumedRunIds: [],
      queuedRunIds: stillActive ? batch.remainingSteps.map((s) => s.queuedRunId) : [],
      advancedToNextStage: advanced
    };
  }

  resumeTaskDelegationBatches(taskId: string): {
    ok: boolean;
    resumedBatches: Array<{
      batchId: string;
      status: string;
      resumedRunIds: string[];
      queuedRunIds: string[];
      advancedToNextStage: boolean;
    }>;
  } {
    const candidates = Array.from(this.delegationBatches.values()).filter(
      (b) => b.taskId === taskId && b.pendingRunIds.size === 0
    );
    if (candidates.length === 0) {
      throw new Error(`No resumable delegation batch found for task: ${taskId}`);
    }
    const resumedBatches = candidates.map((b) => this.resumeDelegationBatch(b.batchId));
    return {
      ok: true,
      resumedBatches
    };
  }

  listLocalDirectories(requestedPath?: string): DirectoryListingResponse {
    return listLocalDirectoriesImpl(this.store.getSettings().projects, requestedPath);
  }

  async pickLocalFolderDialog(initialPath?: string): Promise<PickFolderResponse> {
    return pickLocalFolderDialogImpl(initialPath);
  }
}
