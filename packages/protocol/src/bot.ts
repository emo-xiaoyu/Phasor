import { z } from 'zod';
import { CanvasAccentSchema } from './canvas.js';
import {
  AgentIdSchema,
  GroupBanterModeSchema,
  GroupMessageReactionSchema,
  GroupReplyQuoteSchema,
  GroupRoundModeSchema,
  GroupTurnRoleSchema,
  ReasoningEffortSchema,
  TransportPreferenceSchema
} from './primitives.js';

// Phase 2.7: Phasor Bot Personal Assistant Hub
export const BotPersonaStyleSchema = z.enum(['chief-of-staff', 'concise', 'coach', 'custom']);
export type BotPersonaStyle = z.infer<typeof BotPersonaStyleSchema>;

export const BotAutonomyLevelSchema = z.enum(['suggest', 'assist', 'autopilot']);
export type BotAutonomyLevel = z.infer<typeof BotAutonomyLevelSchema>;

export const BotMemoryCategorySchema = z.enum(['preference', 'repo', 'convention', 'routing']);
export type BotMemoryCategory = z.infer<typeof BotMemoryCategorySchema>;

export const BotMemoryItemSchema = z.object({
  id: z.string(),
  category: BotMemoryCategorySchema,
  content: z.string().min(1),
  source: z.enum(['manual', 'learned']).default('manual'),
  createdAt: z.string()
});
export type BotMemoryItem = z.infer<typeof BotMemoryItemSchema>;

export const BotPlaybookStepSchema = z.object({
  id: z.string(),
  title: z.string().min(1),
  prompt: z.string().min(1),
  preferredAgentId: AgentIdSchema.nullable().default(null)
});
export type BotPlaybookStep = z.infer<typeof BotPlaybookStepSchema>;

export const BotPlaybookSchema = z.object({
  id: z.string(),
  name: z.string().min(1),
  description: z.string().default(''),
  repoPath: z.string().default(''),
  useWorktree: z.boolean().default(true),
  parallel: z.boolean().default(true),
  steps: z.array(BotPlaybookStepSchema),
  updatedAt: z.string()
});
export type BotPlaybook = z.infer<typeof BotPlaybookSchema>;

export const BotImBridgeConfigSchema = z.object({
  telegramEnabled: z.boolean().default(false),
  telegramBotToken: z.string().default(''),
  hasTelegramToken: z.boolean().optional(),
  telegramAllowedChatId: z.string().default(''),
  feishuEnabled: z.boolean().default(false),
  feishuLongConnectionEnabled: z.boolean().default(true),
  feishuWebhookUrl: z.string().default(''),
  feishuAppId: z.string().default(''),
  feishuAppSecret: z.string().default(''),
  hasFeishuSecret: z.boolean().optional(),
  feishuVerificationToken: z.string().default(''),
  feishuChatId: z.string().default(''),
  syncDesktopAndIm: z.boolean().default(true)
});
export type BotImBridgeConfig = z.infer<typeof BotImBridgeConfigSchema>;

export const BotSettingsSchema = z.object({
  enabled: z.boolean().default(false),
  name: z.string().default('Phasor Bot'),
  agentId: AgentIdSchema.default('antigravity'),
  model: z.string().nullable().default(null),
  personaStyle: BotPersonaStyleSchema.default('chief-of-staff'),
  customInstruction: z.string().default(''),
  autonomyLevel: BotAutonomyLevelSchema.default('assist'),
  patrolIntervalSec: z.number().int().min(15).max(3600).default(60),
  autoHealOnFailure: z.boolean().default(true),
  autoBriefingEnabled: z.boolean().default(true),
  im: BotImBridgeConfigSchema.default({})
});
export type BotSettings = z.infer<typeof BotSettingsSchema>;

export const BotActionKindSchema = z.enum([
  'create_task',
  'start_run',
  'handover_task',
  'retry_failed',
  'resolve_approval',
  'run_playbook',
  'generate_briefing',
  'open_task'
]);
export type BotActionKind = z.infer<typeof BotActionKindSchema>;

export const BotActionCardSchema = z.object({
  id: z.string(),
  kind: BotActionKindSchema,
  label: z.string(),
  description: z.string().default(''),
  payload: z.record(z.string(), z.unknown()).default({}),
  status: z.enum(['pending', 'executed', 'dismissed']).default('pending'),
  resultText: z.string().nullable().default(null)
});
export type BotActionCard = z.infer<typeof BotActionCardSchema>;

export const BotMessageSourceSchema = z.enum([
  'desktop',
  'telegram',
  'feishu',
  'patrol',
  'briefing'
]);
export type BotMessageSource = z.infer<typeof BotMessageSourceSchema>;

export const BotErrorCategorySchema = z.enum([
  'auth_expired',
  'rate_limited',
  'model_unavailable',
  'context_overflow',
  'permission_denied',
  'timeout',
  'process_lost',
  'validation',
  'unknown'
]);
export type BotErrorCategory = z.infer<typeof BotErrorCategorySchema>;

export const BotMessageStatusSchema = z.enum(['streaming', 'done', 'failed', 'aborted']);
export type BotMessageStatus = z.infer<typeof BotMessageStatusSchema>;

export const BotMessageTraceStepSchema = z.object({
  id: z.string(),
  kind: z.enum(['thought', 'tool_call', 'tool_result', 'status', 'handoff', 'error']),
  title: z.string(),
  detail: z.string().default(''),
  status: z.enum(['running', 'done', 'failed']).default('done'),
  timestamp: z.string()
});
export type BotMessageTraceStep = z.infer<typeof BotMessageTraceStepSchema>;

export const BotMessageSchema = z.object({
  id: z.string(),
  channelKind: z.enum(['direct', 'group']).default('direct'),
  channelId: z.string().default('default-bot'),
  role: z.enum(['user', 'assistant', 'alert', 'briefing']),
  senderKind: z.enum(['user', 'bot', 'system']).default('bot'),
  senderBotId: z.string().nullable().default(null),
  senderName: z.string().nullable().default(null),
  mentionedBotIds: z.array(z.string()).default([]),
  hopDepth: z.number().int().min(0).default(0),
  source: BotMessageSourceSchema.default('desktop'),
  content: z.string(),
  streaming: z.boolean().default(false),
  status: BotMessageStatusSchema.default('done'),
  engineId: AgentIdSchema.nullable().default(null),
  modelId: z.string().nullable().default(null),
  durationMs: z.number().int().min(0).nullable().default(null),
  errorSummary: z.string().nullable().default(null),
  errorDetail: z.string().nullable().default(null),
  errorCategory: BotErrorCategorySchema.nullable().default(null),
  thinking: z.string().default(''),
  trace: z.array(BotMessageTraceStepSchema).default([]),
  replyToMessageId: z.string().nullable().default(null),
  replyQuote: GroupReplyQuoteSchema.nullable().optional(),
  turnRole: GroupTurnRoleSchema.nullable().optional(),
  roundId: z.string().nullable().optional(),
  reactions: z.array(GroupMessageReactionSchema).optional(),
  spawnedTaskId: z.string().nullable().optional(),
  actions: z.array(BotActionCardSchema).default([]),
  relatedTaskIds: z.array(z.string()).default([]),
  createdAt: z.string()
});
export type BotMessage = z.infer<typeof BotMessageSchema>;

export const BotAvatarSchema = z.object({
  preset: z.string().default('prism-fox'),
  accent: CanvasAccentSchema.default('sky'),
  customUrl: z.string().nullable().default(null)
});
export type BotAvatar = z.infer<typeof BotAvatarSchema>;

export const BotAutomationKindSchema = z.enum([
  'patrol',
  'memory_tidy',
  'cron_prompt',
  'event_trigger'
]);
export type BotAutomationKind = z.infer<typeof BotAutomationKindSchema>;

export const BotAutomationRuleSchema = z.object({
  id: z.string(),
  kind: BotAutomationKindSchema,
  name: z.string().min(1),
  enabled: z.boolean().default(true),
  intervalSec: z.number().int().min(60).nullable().default(null),
  cronExpr: z.string().nullable().default(null),
  prompt: z.string().default(''),
  lastRunAt: z.string().nullable().default(null),
  maxRunsPerDay: z.number().int().min(1).default(24)
});
export type BotAutomationRule = z.infer<typeof BotAutomationRuleSchema>;

export const BotBootstrapStateSchema = z.enum([
  'creating',
  'starting',
  'bootstrapping',
  'ready',
  'failed'
]);
export type BotBootstrapState = z.infer<typeof BotBootstrapStateSchema>;

export const BotConnectorBindingSchema = z.object({
  id: z.string(),
  appId: z.string(),
  name: z.string(),
  category: z.string().default('dev'),
  enabled: z.boolean().default(true),
  endpointUrl: z.string().default(''),
  notes: z.string().default(''),
  addedAt: z.string()
});
export type BotConnectorBinding = z.infer<typeof BotConnectorBindingSchema>;

export const BotNotificationPrefsSchema = z.object({
  muted: z.boolean().default(false),
  onApproval: z.boolean().default(true),
  onComplete: z.boolean().default(true),
  onFailure: z.boolean().default(true)
});
export type BotNotificationPrefs = z.infer<typeof BotNotificationPrefsSchema>;

export const BotSkillScopeSchema = z.enum(['inherit', 'exclusive']);
export type BotSkillScope = z.infer<typeof BotSkillScopeSchema>;

export const BotProfileSchema = z.object({
  id: z.string(),
  handle: z.string().min(1),
  name: z.string().min(1),
  avatar: BotAvatarSchema.default({}),
  agentId: AgentIdSchema.default('antigravity'),
  profileId: z.string().nullable().default(null),
  model: z.string().nullable().default(null),
  reasoningEffort: ReasoningEffortSchema.default('medium'),
  preferredTransport: TransportPreferenceSchema.optional(),
  personaStyle: BotPersonaStyleSchema.default('chief-of-staff'),
  roleSummary: z.string().default(''),
  customInstruction: z.string().default(''),
  autonomyLevel: BotAutonomyLevelSchema.default('assist'),
  enabled: z.boolean().default(true),
  skillScope: BotSkillScopeSchema.default('inherit'),
  boundProjectPath: z.string().nullable().default(null),
  connectors: z.array(BotConnectorBindingSchema).default([]),
  notifications: BotNotificationPrefsSchema.default({}),
  workspaceDir: z.string().default(''),
  sessionIds: z.record(z.string(), z.string()).default({}),
  automations: z.array(BotAutomationRuleSchema).default([]),
  im: BotImBridgeConfigSchema.default({}),
  bootstrapState: BotBootstrapStateSchema.default('ready'),
  lastError: z.string().nullable().default(null),
  archived: z.boolean().default(false),
  createdAt: z.string(),
  updatedAt: z.string()
});
export type BotProfile = z.infer<typeof BotProfileSchema>;

export const CreateBotProfileInputSchema = z.object({
  name: z.string().min(1),
  handle: z.string().optional(),
  avatar: BotAvatarSchema.partial().optional(),
  agentId: AgentIdSchema.default('antigravity'),
  profileId: z.string().nullable().optional(),
  model: z.string().nullable().optional(),
  reasoningEffort: ReasoningEffortSchema.optional(),
  preferredTransport: TransportPreferenceSchema.optional(),
  personaStyle: BotPersonaStyleSchema.optional(),
  roleSummary: z.string().optional(),
  customInstruction: z.string().optional(),
  autonomyLevel: BotAutonomyLevelSchema.optional(),
  skillScope: BotSkillScopeSchema.optional(),
  boundProjectPath: z.string().nullable().optional(),
  connectors: z.array(BotConnectorBindingSchema).optional(),
  runBootstrap: z.boolean().default(true)
});
export type CreateBotProfileInput = z.infer<typeof CreateBotProfileInputSchema>;

export const UpdateBotProfileInputSchema = z.object({
  name: z.string().min(1).optional(),
  handle: z.string().min(1).optional(),
  avatar: BotAvatarSchema.partial().optional(),
  agentId: AgentIdSchema.optional(),
  profileId: z.string().nullable().optional(),
  model: z.string().nullable().optional(),
  reasoningEffort: ReasoningEffortSchema.optional(),
  preferredTransport: TransportPreferenceSchema.optional(),
  personaStyle: BotPersonaStyleSchema.optional(),
  roleSummary: z.string().optional(),
  customInstruction: z.string().optional(),
  autonomyLevel: BotAutonomyLevelSchema.optional(),
  enabled: z.boolean().optional(),
  skillScope: BotSkillScopeSchema.optional(),
  boundProjectPath: z.string().nullable().optional(),
  connectors: z.array(BotConnectorBindingSchema).optional(),
  notifications: BotNotificationPrefsSchema.partial().optional(),
  automations: z.array(BotAutomationRuleSchema).optional(),
  im: BotImBridgeConfigSchema.partial().optional(),
  archived: z.boolean().optional()
});
export type UpdateBotProfileInput = z.infer<typeof UpdateBotProfileInputSchema>;

export const BotGroupTurnPolicySchema = z.enum([
  'roundtable',
  'mention_or_default',
  'coordinator',
  'parallel_broadcast',
  'ordered_pipeline'
]);
export type BotGroupTurnPolicy = z.infer<typeof BotGroupTurnPolicySchema>;

export const BotGroupPinnedDecisionSchema = z.object({
  id: z.string(),
  content: z.string().min(1),
  sourceMessageId: z.string().nullable().default(null),
  authorName: z.string().nullable().default(null),
  createdAt: z.string()
});
export type BotGroupPinnedDecision = z.infer<typeof BotGroupPinnedDecisionSchema>;

export const BotGroupSchema = z.object({
  id: z.string(),
  name: z.string().min(1),
  description: z.string().default(''),
  memberBotIds: z.array(z.string()).min(1),
  defaultReplyBotId: z.string().nullable().default(null),
  turnPolicy: BotGroupTurnPolicySchema.default('roundtable'),
  roundMode: GroupRoundModeSchema.optional(),
  banterMode: GroupBanterModeSchema.optional(),
  rotationCursor: z.number().int().min(0).optional(),
  pinnedDecisions: z.array(BotGroupPinnedDecisionSchema).optional(),
  maxBotHops: z.number().int().min(0).max(6).default(2),
  boundProjectPath: z.string().nullable().default(null),
  systemPrompt: z.string().default(''),
  autoSynthesize: z.boolean().default(false),
  readCursors: z.record(z.string(), z.string()).default({}),
  archived: z.boolean().default(false),
  createdAt: z.string(),
  updatedAt: z.string()
});
export type BotGroup = z.infer<typeof BotGroupSchema>;

export const CreateBotGroupInputSchema = z.object({
  name: z.string().min(1),
  description: z.string().default(''),
  memberBotIds: z.array(z.string()).min(1),
  defaultReplyBotId: z.string().nullable().optional(),
  turnPolicy: BotGroupTurnPolicySchema.optional(),
  roundMode: GroupRoundModeSchema.optional(),
  banterMode: GroupBanterModeSchema.optional(),
  maxBotHops: z.number().int().min(0).max(6).optional(),
  boundProjectPath: z.string().nullable().optional(),
  systemPrompt: z.string().optional(),
  autoSynthesize: z.boolean().optional()
});
export type CreateBotGroupInput = z.infer<typeof CreateBotGroupInputSchema>;

export const UpdateBotGroupInputSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().optional(),
  memberBotIds: z.array(z.string()).min(1).optional(),
  defaultReplyBotId: z.string().nullable().optional(),
  turnPolicy: BotGroupTurnPolicySchema.optional(),
  roundMode: GroupRoundModeSchema.optional(),
  banterMode: GroupBanterModeSchema.optional(),
  rotationCursor: z.number().int().min(0).optional(),
  pinnedDecisions: z.array(BotGroupPinnedDecisionSchema).optional(),
  maxBotHops: z.number().int().min(0).max(6).optional(),
  boundProjectPath: z.string().nullable().optional(),
  systemPrompt: z.string().optional(),
  autoSynthesize: z.boolean().optional(),
  archived: z.boolean().optional()
});
export type UpdateBotGroupInput = z.infer<typeof UpdateBotGroupInputSchema>;

export const BotGroupPresenceSchema = z.object({
  groupId: z.string(),
  activeRoundId: z.string().nullable().default(null),
  phase: z.enum(['idle', 'primary', 'roundtable', 'banter', 'synthesis']).default('idle'),
  speakingBots: z
    .array(
      z.object({
        botId: z.string(),
        name: z.string(),
        agentId: AgentIdSchema,
        turnRole: GroupTurnRoleSchema,
        activity: z.string().default('')
      })
    )
    .default([]),
  listeningBots: z
    .array(
      z.object({
        botId: z.string(),
        name: z.string(),
        agentId: AgentIdSchema,
        nextRole: GroupTurnRoleSchema
      })
    )
    .default([]),
  queuedMessages: z
    .array(
      z.object({
        id: z.string(),
        content: z.string(),
        createdAt: z.string()
      })
    )
    .default([])
});
export type BotGroupPresence = z.infer<typeof BotGroupPresenceSchema>;

export const BotWorkItemSchema = z.object({
  id: z.string(),
  scopeKind: z.enum(['bot', 'group']),
  scopeId: z.string(),
  botId: z.string().nullable().default(null),
  title: z.string(),
  detail: z.string().default(''),
  status: z.enum(['working', 'needs_user', 'done', 'failed']).default('working'),
  linkedTaskId: z.string().nullable().default(null),
  linkedApprovalId: z.string().nullable().default(null),
  createdAt: z.string(),
  updatedAt: z.string()
});
export type BotWorkItem = z.infer<typeof BotWorkItemSchema>;

// Phase 0: Digital Employee Runtime Kernel
export const BotWorkModeSchema = z.enum(['look_around', 'execute', 'memory_upkeep']);
export type BotWorkMode = z.infer<typeof BotWorkModeSchema>;

export const BotJobStatusSchema = z.enum([
  'queued',
  'running',
  'waiting_user',
  'waiting_external',
  'succeeded',
  'failed',
  'recoverable_failed',
  'cancelled',
  'paused'
]);
export type BotJobStatus = z.infer<typeof BotJobStatusSchema>;

export const BotJobSourceSchema = z.enum([
  'chat',
  'action_card',
  'automation',
  'patrol',
  'task_event',
  'webhook',
  'feishu',
  'telegram',
  'manual'
]);
export type BotJobSource = z.infer<typeof BotJobSourceSchema>;

export const BotJobPrioritySchema = z.enum(['low', 'normal', 'high', 'urgent']);
export type BotJobPriority = z.infer<typeof BotJobPrioritySchema>;

export const BotJobPolicySchema = z.object({
  workMode: BotWorkModeSchema.default('execute'),
  maxRetries: z.number().int().min(0).max(10).default(2),
  maxTokenBudget: z.number().int().min(1000).nullable().default(null),
  requireApprovalForWrites: z.boolean().default(true)
});
export type BotJobPolicy = z.infer<typeof BotJobPolicySchema>;

export const BotJobSchema = z.object({
  id: z.string(),
  botId: z.string(),
  title: z.string().min(1),
  description: z.string().default(''),
  source: BotJobSourceSchema.default('manual'),
  sourceRef: z.string().nullable().default(null),
  idempotencyKey: z.string().nullable().default(null),
  status: BotJobStatusSchema.default('queued'),
  priority: BotJobPrioritySchema.default('normal'),
  policy: BotJobPolicySchema.default({}),
  triggerId: z.string().nullable().default(null),
  linkedTaskId: z.string().nullable().default(null),
  linkedApprovalId: z.string().nullable().default(null),
  lastRunId: z.string().nullable().default(null),
  lastErrorCategory: BotErrorCategorySchema.nullable().default(null),
  lastError: z.string().nullable().default(null),
  retryCount: z.number().int().min(0).default(0),
  payload: z.record(z.string(), z.unknown()).default({}),
  createdAt: z.string(),
  updatedAt: z.string()
});
export type BotJob = z.infer<typeof BotJobSchema>;

export const CreateBotJobInputSchema = z.object({
  botId: z.string().optional(),
  title: z.string().min(1),
  description: z.string().default(''),
  source: BotJobSourceSchema.default('manual'),
  sourceRef: z.string().nullable().optional(),
  idempotencyKey: z.string().nullable().optional(),
  priority: BotJobPrioritySchema.optional(),
  policy: BotJobPolicySchema.partial().optional(),
  triggerId: z.string().nullable().optional(),
  linkedTaskId: z.string().nullable().optional(),
  linkedApprovalId: z.string().nullable().optional(),
  payload: z.record(z.string(), z.unknown()).optional()
});
export type CreateBotJobInput = z.infer<typeof CreateBotJobInputSchema>;

export const BotRunStatusSchema = z.enum([
  'queued',
  'running',
  'succeeded',
  'failed',
  'recoverable_failed',
  'cancelled'
]);
export type BotRunStatus = z.infer<typeof BotRunStatusSchema>;

export const BotRunSchema = z.object({
  id: z.string(),
  jobId: z.string(),
  botId: z.string(),
  triggerId: z.string().nullable().default(null),
  workMode: BotWorkModeSchema.default('execute'),
  status: BotRunStatusSchema.default('queued'),
  attempt: z.number().int().min(1).default(1),
  startedAt: z.string().nullable().default(null),
  finishedAt: z.string().nullable().default(null),
  errorCategory: BotErrorCategorySchema.nullable().default(null),
  error: z.string().nullable().default(null),
  summary: z.string().default(''),
  createdAt: z.string()
});
export type BotRun = z.infer<typeof BotRunSchema>;

export const BotInboxItemKindSchema = z.enum([
  'approval',
  'hitl_question',
  'decision',
  'auth',
  'retry'
]);
export type BotInboxItemKind = z.infer<typeof BotInboxItemKindSchema>;

export const BotInboxItemStatusSchema = z.enum(['pending', 'resolved', 'dismissed', 'expired']);
export type BotInboxItemStatus = z.infer<typeof BotInboxItemStatusSchema>;

export const BotInboxOptionSchema = z.object({
  id: z.string(),
  label: z.string(),
  description: z.string().default(''),
  recommended: z.boolean().default(false),
  action: z.string().default('resolve')
});
export type BotInboxOption = z.infer<typeof BotInboxOptionSchema>;

export const BotInboxItemSchema = z.object({
  id: z.string(),
  botId: z.string(),
  kind: BotInboxItemKindSchema,
  title: z.string().min(1),
  detail: z.string().default(''),
  options: z.array(BotInboxOptionSchema).default([]),
  status: BotInboxItemStatusSchema.default('pending'),
  resolution: z.string().nullable().default(null),
  relatedJobId: z.string().nullable().default(null),
  relatedRunId: z.string().nullable().default(null),
  relatedTaskId: z.string().nullable().default(null),
  linkedApprovalId: z.string().nullable().default(null),
  metadata: z.record(z.string(), z.unknown()).default({}),
  expiresAt: z.string().nullable().default(null),
  createdAt: z.string(),
  updatedAt: z.string()
});
export type BotInboxItem = z.infer<typeof BotInboxItemSchema>;

export const ResolveBotInboxItemInputSchema = z.object({
  optionId: z.string().optional(),
  decision: z.string().optional(),
  note: z.string().optional()
});
export type ResolveBotInboxItemInput = z.infer<typeof ResolveBotInboxItemInputSchema>;

export const BotTriggerKindSchema = z.enum([
  'manual',
  'schedule',
  'patrol',
  'memory_tidy',
  'task_event',
  'webhook',
  'feishu',
  'telegram'
]);
export type BotTriggerKind = z.infer<typeof BotTriggerKindSchema>;

export const BotTriggerSchema = z.object({
  id: z.string(),
  botId: z.string(),
  kind: BotTriggerKindSchema,
  name: z.string().min(1),
  workMode: BotWorkModeSchema.default('look_around'),
  config: z.record(z.string(), z.unknown()).default({}),
  enabled: z.boolean().default(true),
  cooldownSec: z.number().int().min(0).default(60),
  maxRunsPerDay: z.number().int().min(1).default(24),
  runsToday: z.number().int().min(0).default(0),
  runsTodayDate: z.string().nullable().default(null),
  consecutiveFailures: z.number().int().min(0).default(0),
  maxConsecutiveFailures: z.number().int().min(1).default(3),
  pausedReason: z.string().nullable().default(null),
  lastTriggeredAt: z.string().nullable().default(null),
  nextRunAt: z.string().nullable().default(null),
  createdAt: z.string(),
  updatedAt: z.string()
});
export type BotTrigger = z.infer<typeof BotTriggerSchema>;

export const BotCheckpointSchema = z.object({
  botId: z.string(),
  jobId: z.string(),
  runId: z.string().nullable().default(null),
  state: z.record(z.string(), z.unknown()).default({}),
  cursor: z.string().nullable().default(null),
  summary: z.string().default(''),
  updatedAt: z.string()
});
export type BotCheckpoint = z.infer<typeof BotCheckpointSchema>;

// Phase 3: Bot Event Connectors & Unified Event Bus
export const BotInboundEventSourceSchema = z.enum([
  'github',
  'feishu',
  'telegram',
  'webhook',
  'task_event'
]);
export type BotInboundEventSource = z.infer<typeof BotInboundEventSourceSchema>;

export const BotInboundEventStatusSchema = z.enum([
  'accepted',
  'deduplicated',
  'ignored',
  'replayed'
]);
export type BotInboundEventStatus = z.infer<typeof BotInboundEventStatusSchema>;

export const BotInboundEventSchema = z.object({
  id: z.string(),
  source: BotInboundEventSourceSchema,
  eventType: z.string().min(1),
  deliveryId: z.string().nullable().default(null),
  botId: z.string(),
  actor: z.string().default('external'),
  title: z.string().min(1),
  summary: z.string().default(''),
  untrustedExternal: z.boolean().default(true),
  status: BotInboundEventStatusSchema.default('accepted'),
  jobId: z.string().nullable().default(null),
  deepLink: z.string().nullable().default(null),
  payload: z.record(z.string(), z.unknown()).default({}),
  receivedAt: z.string()
});
export type BotInboundEvent = z.infer<typeof BotInboundEventSchema>;

export const BotWorkspaceFileSchema = z.object({
  path: z.string(),
  name: z.string(),
  sizeBytes: z.number().default(0),
  updatedAt: z.string(),
  content: z.string().optional()
});
export type BotWorkspaceFile = z.infer<typeof BotWorkspaceFileSchema>;

export const BotSkillSchema = z.object({
  slug: z.string().min(1),
  name: z.string().min(1),
  description: z.string().default(''),
  triggers: z.array(z.string()).default([]),
  enabled: z.boolean().default(true),
  content: z.string().default(''),
  filePath: z.string().default(''),
  updatedAt: z.string()
});
export type BotSkill = z.infer<typeof BotSkillSchema>;

export const UpsertBotSkillInputSchema = z.object({
  slug: z.string().optional(),
  name: z.string().min(1),
  description: z.string().default(''),
  triggers: z.array(z.string()).default([]),
  enabled: z.boolean().default(true),
  content: z.string().min(1)
});
export type UpsertBotSkillInput = z.infer<typeof UpsertBotSkillInputSchema>;

export const BotRuntimeStatusSchema = z.object({
  enabled: z.boolean(),
  busy: z.boolean(),
  busyBotIds: z.array(z.string()).default([]),
  lastPatrolAt: z.string().nullable().default(null),
  activeAlertsCount: z.number().default(0),
  telegramConnected: z.boolean().default(false),
  feishuReady: z.boolean().default(false),
  feishuWsConnected: z.boolean().default(false),
  memoriesCount: z.number().default(0),
  playbooksCount: z.number().default(0),
  botsCount: z.number().default(0),
  groupsCount: z.number().default(0)
});
export type BotRuntimeStatus = z.infer<typeof BotRuntimeStatusSchema>;

export const BotStateSnapshotSchema = z.object({
  status: BotRuntimeStatusSchema,
  profiles: z.array(BotProfileSchema).default([]),
  groups: z.array(BotGroupSchema).default([]),
  groupPresences: z.record(z.string(), BotGroupPresenceSchema).optional(),
  workItems: z.array(BotWorkItemSchema).default([]),
  jobs: z.array(BotJobSchema).default([]),
  runs: z.array(BotRunSchema).default([]),
  inbox: z.array(BotInboxItemSchema).default([]),
  triggers: z.array(BotTriggerSchema).default([]),
  messages: z.array(BotMessageSchema),
  memories: z.array(BotMemoryItemSchema),
  playbooks: z.array(BotPlaybookSchema)
});
export type BotStateSnapshot = z.infer<typeof BotStateSnapshotSchema>;

export const BotChatInputSchema = z.object({
  message: z.string().min(1),
  source: BotMessageSourceSchema.optional(),
  repoPath: z.string().optional(),
  channelKind: z.enum(['direct', 'group']).optional(),
  channelId: z.string().optional(),
  botId: z.string().optional(),
  groupId: z.string().optional(),
  defaultReplyBotId: z.string().nullable().optional(),
  replyToMessageId: z.string().nullable().optional(),
  replyQuote: GroupReplyQuoteSchema.nullable().optional(),
  busyBehavior: z.enum(['steer', 'queue']).optional(),
  continueDiscussion: z.boolean().optional()
});
export type BotChatInput = z.infer<typeof BotChatInputSchema>;

export const SpawnBotGroupWorktreeInputSchema = z.object({
  botId: z.string().min(1),
  title: z.string().min(1).max(160),
  prompt: z.string().min(1),
  sourceMessageId: z.string().nullable().optional(),
  repoPath: z.string().optional()
});
export type SpawnBotGroupWorktreeInput = z.infer<typeof SpawnBotGroupWorktreeInputSchema>;

export const ToggleBotMessageReactionInputSchema = z.object({
  emoji: z.string().min(1).max(16),
  actorId: z.string().default('user'),
  actorName: z.string().default('You')
});
export type ToggleBotMessageReactionInput = z.infer<typeof ToggleBotMessageReactionInputSchema>;

export const BotExecuteActionInputSchema = z.object({
  botId: z.string().optional(),
  messageId: z.string().optional(),
  actionId: z.string().optional(),
  kind: BotActionKindSchema,
  payload: z.record(z.string(), z.unknown()).default({})
});
export type BotExecuteActionInput = z.infer<typeof BotExecuteActionInputSchema>;

export const UpsertBotMemoryInputSchema = z.object({
  id: z.string().optional(),
  category: BotMemoryCategorySchema,
  content: z.string().min(1),
  source: z.enum(['manual', 'learned']).optional()
});
export type UpsertBotMemoryInput = z.infer<typeof UpsertBotMemoryInputSchema>;

export const UpsertBotPlaybookInputSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(1),
  description: z.string().default(''),
  repoPath: z.string().default(''),
  useWorktree: z.boolean().default(true),
  parallel: z.boolean().default(true),
  steps: z.array(BotPlaybookStepSchema).min(1)
});
export type UpsertBotPlaybookInput = z.infer<typeof UpsertBotPlaybookInputSchema>;
