import { z } from 'zod';

export const TaskStatusSchema = z.enum([
  'todo',
  'planning',
  'running',
  'review',
  'done',
  'failed'
]);
export type TaskStatus = z.infer<typeof TaskStatusSchema>;

export const BuiltinAgentIdSchema = z.enum([
  'antigravity',
  'claude',
  'codex',
  'pi',
  'dsh',
  'gemini',
  'opencode',
  'codebuddy',
  'workbuddy',
  'omp',
  'grok',
  'simulator'
]);
export type BuiltinAgentId = z.infer<typeof BuiltinAgentIdSchema>;

export const AgentIdSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-z0-9][a-z0-9._-]*$/i);
export type AgentId = z.infer<typeof AgentIdSchema>;

export const AcpToolKindSchema = z.enum([
  'read',
  'edit',
  'delete',
  'move',
  'search',
  'execute',
  'think',
  'fetch',
  'other'
]);
export type AcpToolKind = z.infer<typeof AcpToolKindSchema>;

export const AcpProtocolModeSchema = z.enum([
  'native_acp',
  'hybrid_bridge',
  'custom_acp',
  'builtin'
]);
export type AcpProtocolMode = z.infer<typeof AcpProtocolModeSchema>;

export const TransportKindSchema = z.enum([
  'stream-json',
  'acp',
  'jsonrpc',
  'http-sse',
  'builtin'
]);
export type TransportKind = z.infer<typeof TransportKindSchema>;

export const TransportPreferenceSchema = z.enum(['native', 'acp']);
export type TransportPreference = z.infer<typeof TransportPreferenceSchema>;

export const AgentCapabilitiesSchema = z.object({
  supportsEffort: z.boolean().default(false),
  supportsMode: z.boolean().default(false),
  supportsResume: z.boolean().default(false),
  supportsFork: z.boolean().default(false),
  supportsApproval: z.boolean().default(false),
  supportsAcpFallback: z.boolean().default(false),
  supportedTransports: z.array(TransportPreferenceSchema).default(['native'])
});
export type AgentCapabilities = z.infer<typeof AgentCapabilitiesSchema>;

export const ExecutionModeSchema = z.enum([
  'accept-edits',
  'full-auto',
  'plan',
  'ask'
]);
export type ExecutionMode = z.infer<typeof ExecutionModeSchema>;

export const ReasoningEffortSchema = z.enum(['low', 'medium', 'high', 'xhigh', 'max', 'ultra']);
export type ReasoningEffort = z.infer<typeof ReasoningEffortSchema>;

export const QuotaWindowUnitSchema = z.enum([
  'percent',
  'requests',
  'prompts',
  'tokens',
  'credits',
  'usd',
  'cny'
]);
export type QuotaWindowUnit = z.infer<typeof QuotaWindowUnitSchema>;

export const QuotaWindowSchema = z.object({
  usedPercent: z.number().min(0).max(100),
  windowMins: z.number(),
  resetsAt: z.number().nullable().default(null),
  label: z.string().nullable().optional(),
  usedValue: z.number().nullable().optional(),
  remainingValue: z.number().nullable().optional(),
  limitValue: z.number().nullable().optional(),
  unit: QuotaWindowUnitSchema.optional()
});
export type QuotaWindow = z.infer<typeof QuotaWindowSchema>;

export const AccountBalanceInfoSchema = z.object({
  kind: z.enum(['credit', 'token_plan', 'hybrid']).default('credit'),
  source: z.enum(['live_api', 'local_estimate', 'hybrid']).default('live_api'),
  tierLabel: z.string().nullable().default(null),
  currency: z.string().nullable().default(null),
  totalBalance: z.number().nullable().default(null),
  grantedBalance: z.number().nullable().default(null),
  toppedUpBalance: z.number().nullable().default(null),
  usedAmount: z.number().nullable().default(null),
  isAvailable: z.boolean().nullable().default(null),
  planName: z.string().nullable().default(null),
  summaryText: z.string().nullable().default(null),
  quotaWindowPrimary: QuotaWindowSchema.nullable().default(null),
  quotaWindowSecondary: QuotaWindowSchema.nullable().default(null),
  quotaWindowMonthly: QuotaWindowSchema.nullable().default(null),
  checkedAt: z.string(),
  error: z.string().nullable().default(null)
});
export type AccountBalanceInfo = z.infer<typeof AccountBalanceInfoSchema>;

export const TokenPlanTierSpecSchema = z.object({
  id: z.string(),
  labelZh: z.string(),
  labelEn: z.string(),
  unit: z.enum(['requests', 'prompts', 'tokens']).default('requests'),
  limit5h: z.number().nullable().default(null),
  limitWeekly: z.number().nullable().default(null),
  limitMonthly: z.number().nullable().default(null),
  descZh: z.string().optional(),
  descEn: z.string().optional()
});
export type TokenPlanTierSpec = z.infer<typeof TokenPlanTierSpecSchema>;

export const PROVIDER_TOKEN_PLAN_TIERS: Record<string, TokenPlanTierSpec[]> = {
  'zai-glm': [
    { id: 'lite', labelZh: 'Lite 档位', labelEn: 'Lite', unit: 'prompts', limit5h: 120, limitWeekly: 600, limitMonthly: null, descZh: '轻度编程套餐（支持官方实时查询）', descEn: 'Light coding tier (live API supported)' },
    { id: 'pro', labelZh: 'Pro 档位', labelEn: 'Pro', unit: 'prompts', limit5h: 600, limitWeekly: 3000, limitMonthly: null, descZh: '主力编程套餐（支持官方实时查询）', descEn: 'Standard coding tier (live API supported)' },
    { id: 'max', labelZh: 'Max 档位', labelEn: 'Max', unit: 'prompts', limit5h: 2400, limitWeekly: 12000, limitMonthly: null, descZh: '高强度编程套餐（支持官方实时查询）', descEn: 'Heavy coding tier (live API supported)' },
    { id: 'custom', labelZh: '自定义档位', labelEn: 'Custom', unit: 'prompts', limit5h: null, limitWeekly: null, limitMonthly: null }
  ],
  'zhipu-glm': [
    { id: 'lite', labelZh: 'Lite 档位', labelEn: 'Lite', unit: 'prompts', limit5h: 120, limitWeekly: 600, limitMonthly: null, descZh: '智谱 Coding Lite（支持官方实时查询）', descEn: 'Zhipu Coding Lite (live API supported)' },
    { id: 'pro', labelZh: 'Pro 档位', labelEn: 'Pro', unit: 'prompts', limit5h: 600, limitWeekly: 3000, limitMonthly: null, descZh: '智谱 Coding Pro（支持官方实时查询）', descEn: 'Zhipu Coding Pro (live API supported)' },
    { id: 'max', labelZh: 'Max 档位', labelEn: 'Max', unit: 'prompts', limit5h: 2400, limitWeekly: 12000, limitMonthly: null, descZh: '智谱 Coding Max（支持官方实时查询）', descEn: 'Zhipu Coding Max (live API supported)' },
    { id: 'custom', labelZh: '自定义档位', labelEn: 'Custom', unit: 'prompts', limit5h: null, limitWeekly: null, limitMonthly: null }
  ],
  'minimax-cn': [
    { id: 'starter', labelZh: 'Starter 档位', labelEn: 'Starter', unit: 'prompts', limit5h: 40, limitWeekly: null, limitMonthly: null, descZh: 'MiniMax 5h 窗口实时查询', descEn: 'MiniMax 5h window live query' },
    { id: 'plus', labelZh: 'Plus 档位', labelEn: 'Plus', unit: 'prompts', limit5h: 100, limitWeekly: null, limitMonthly: null, descZh: 'MiniMax 5h 窗口实时查询', descEn: 'MiniMax 5h window live query' },
    { id: 'max', labelZh: 'Max 档位', labelEn: 'Max', unit: 'prompts', limit5h: 300, limitWeekly: null, limitMonthly: null, descZh: 'MiniMax 5h 窗口实时查询', descEn: 'MiniMax 5h window live query' },
    { id: 'ultra', labelZh: 'Ultra 档位', labelEn: 'Ultra', unit: 'prompts', limit5h: 2000, limitWeekly: null, limitMonthly: null, descZh: 'MiniMax 5h 窗口实时查询', descEn: 'MiniMax 5h window live query' },
    { id: 'custom', labelZh: '自定义档位', labelEn: 'Custom', unit: 'prompts', limit5h: null, limitWeekly: null, limitMonthly: null }
  ],
  'minimax-global': [
    { id: 'starter', labelZh: 'Starter 档位', labelEn: 'Starter', unit: 'prompts', limit5h: 40, limitWeekly: null, limitMonthly: null },
    { id: 'plus', labelZh: 'Plus 档位', labelEn: 'Plus', unit: 'prompts', limit5h: 100, limitWeekly: null, limitMonthly: null },
    { id: 'max', labelZh: 'Max 档位', labelEn: 'Max', unit: 'prompts', limit5h: 300, limitWeekly: null, limitMonthly: null },
    { id: 'ultra', labelZh: 'Ultra 档位', labelEn: 'Ultra', unit: 'prompts', limit5h: 2000, limitWeekly: null, limitMonthly: null },
    { id: 'custom', labelZh: '自定义档位', labelEn: 'Custom', unit: 'prompts', limit5h: null, limitWeekly: null, limitMonthly: null }
  ],
  'volcengine-coding': [
    { id: 'lite', labelZh: 'Lite 档位', labelEn: 'Lite', unit: 'requests', limit5h: 1200, limitWeekly: 9000, limitMonthly: 18000, descZh: '5h / 周 / 月调用额度', descEn: '5h / weekly / monthly request quota' },
    { id: 'pro', labelZh: 'Pro 档位', labelEn: 'Pro', unit: 'requests', limit5h: 6000, limitWeekly: 45000, limitMonthly: 90000, descZh: '5h / 周 / 月高配额度', descEn: '5h / weekly / monthly Pro quota' },
    { id: 'max', labelZh: 'Max 档位', labelEn: 'Max', unit: 'requests', limit5h: 12000, limitWeekly: 90000, limitMonthly: 180000, descZh: '5h / 周 / 月旗舰额度', descEn: '5h / weekly / monthly Max quota' },
    { id: 'custom', labelZh: '自定义档位', labelEn: 'Custom', unit: 'requests', limit5h: null, limitWeekly: null, limitMonthly: null }
  ],
  'volcengine-agent': [
    { id: 'lite', labelZh: 'Lite 档位', labelEn: 'Lite', unit: 'requests', limit5h: 1200, limitWeekly: 9000, limitMonthly: 18000 },
    { id: 'pro', labelZh: 'Pro 档位', labelEn: 'Pro', unit: 'requests', limit5h: 6000, limitWeekly: 45000, limitMonthly: 90000 },
    { id: 'max', labelZh: 'Max 档位', labelEn: 'Max', unit: 'requests', limit5h: 12000, limitWeekly: 90000, limitMonthly: 180000 },
    { id: 'custom', labelZh: '自定义档位', labelEn: 'Custom', unit: 'requests', limit5h: null, limitWeekly: null, limitMonthly: null }
  ],
  bailian: [
    { id: 'lite', labelZh: 'Lite 档位', labelEn: 'Lite', unit: 'requests', limit5h: 1200, limitWeekly: 9000, limitMonthly: 18000, descZh: '百炼 Coding Plan Lite', descEn: 'Bailian Coding Plan Lite' },
    { id: 'pro', labelZh: 'Pro 档位', labelEn: 'Pro', unit: 'requests', limit5h: 6000, limitWeekly: 45000, limitMonthly: 90000, descZh: '百炼 Coding Plan Pro', descEn: 'Bailian Coding Plan Pro' },
    { id: 'custom', labelZh: '自定义档位', labelEn: 'Custom', unit: 'requests', limit5h: null, limitWeekly: null, limitMonthly: null }
  ],
  'kimi-code': [
    { id: 'andante', labelZh: 'Andante 档位', labelEn: 'Andante', unit: 'requests', limit5h: 300, limitWeekly: 2000, limitMonthly: null },
    { id: 'moderato', labelZh: 'Moderato 档位', labelEn: 'Moderato', unit: 'requests', limit5h: 800, limitWeekly: 5000, limitMonthly: null },
    { id: 'allegretto', labelZh: 'Allegretto 档位', labelEn: 'Allegretto', unit: 'requests', limit5h: 2000, limitWeekly: 12000, limitMonthly: null },
    { id: 'vivace', labelZh: 'Vivace 档位', labelEn: 'Vivace', unit: 'requests', limit5h: 5000, limitWeekly: 30000, limitMonthly: null },
    { id: 'custom', labelZh: '自定义档位', labelEn: 'Custom', unit: 'requests', limit5h: null, limitWeekly: null, limitMonthly: null }
  ],
  deepseek: [
    { id: 'payg', labelZh: '按量计费（官方实时余额）', labelEn: 'Pay-as-you-go (Live Balance)', unit: 'tokens', limit5h: null, limitWeekly: null, limitMonthly: null }
  ],
  cliproxy: [
    { id: 'payg', labelZh: '按量 / 中转余额', labelEn: 'Relay Balance', unit: 'requests', limit5h: null, limitWeekly: null, limitMonthly: null },
    { id: 'custom', labelZh: '自定义 Token Plan 档位', labelEn: 'Custom Token Plan', unit: 'requests', limit5h: null, limitWeekly: null, limitMonthly: null }
  ],
  custom: [
    { id: 'payg', labelZh: '按量计费 / 余额查询', labelEn: 'Pay-as-you-go', unit: 'requests', limit5h: null, limitWeekly: null, limitMonthly: null },
    { id: 'custom', labelZh: '自定义 Token Plan 档位', labelEn: 'Custom Token Plan', unit: 'requests', limit5h: null, limitWeekly: null, limitMonthly: null }
  ]
};

export function getTokenPlanTiersForPreset(presetId: string): TokenPlanTierSpec[] {
  return PROVIDER_TOKEN_PLAN_TIERS[presetId] ?? PROVIDER_TOKEN_PLAN_TIERS.custom;
}

export const ProviderBalanceSnapshotSchema = z.object({
  providerId: z.string(),
  balance: AccountBalanceInfoSchema
});
export type ProviderBalanceSnapshot = z.infer<typeof ProviderBalanceSnapshotSchema>;

export const OAuthProviderOptionSchema = z.object({
  id: z.string(),
  label: z.string(),
  description: z.string().optional(),
  method: z.string().optional()
});
export type OAuthProviderOption = z.infer<typeof OAuthProviderOptionSchema>;

export const PiOfficialProviderSpecSchema = z.object({
  id: z.string(),
  label: z.string(),
  envKey: z.string(),
  consoleUrl: z.string(),
  baseUrlHint: z.string().optional(),
  defaultModels: z.array(z.string()).default([])
});
export type PiOfficialProviderSpec = z.infer<typeof PiOfficialProviderSpecSchema>;

export const PI_OFFICIAL_API_PROVIDERS: PiOfficialProviderSpec[] = [
  {
    id: 'minimax-cn',
    label: 'MiniMax (国内)',
    envKey: 'MINIMAX_API_KEY',
    consoleUrl: 'https://platform.minimaxi.com/user-center/basic-information/interface-key',
    baseUrlHint: 'https://api.minimaxi.com',
    defaultModels: ['minimax-cn/MiniMax-M3', 'minimax-cn/MiniMax-M3.1-Flash', 'minimax-cn/MiniMax-M2.7', 'minimax-cn/MiniMax-M2.7-highspeed']
  },
  {
    id: 'minimax',
    label: 'MiniMax (Global)',
    envKey: 'MINIMAX_API_KEY',
    consoleUrl: 'https://platform.minimax.io/user-center/basic-information/interface-key',
    baseUrlHint: 'https://api.minimax.io',
    defaultModels: ['minimax/MiniMax-M3', 'minimax/MiniMax-M3.1-Flash', 'minimax/MiniMax-M2.7', 'minimax/MiniMax-M2.7-highspeed']
  },
  {
    id: 'deepseek',
    label: 'DeepSeek (按量计费)',
    envKey: 'DEEPSEEK_API_KEY',
    consoleUrl: 'https://platform.deepseek.com/api_keys',
    baseUrlHint: 'https://api.deepseek.com',
    defaultModels: ['deepseek/deepseek-v4-pro', 'deepseek/deepseek-flash', 'deepseek/deepseek-chat', 'deepseek/deepseek-reasoner']
  },
  {
    id: 'zai',
    label: 'Z.ai GLM Coding Plan (Global)',
    envKey: 'ZAI_API_KEY',
    consoleUrl: 'https://z.ai/manage-apikey/apikey-list',
    baseUrlHint: 'https://api.z.ai',
    defaultModels: ['zai/glm-5.4', 'zai/glm-5.3', 'zai/glm-5']
  },
  {
    id: 'zai-coding-cn',
    label: '智谱 GLM Coding Plan (国内)',
    envKey: 'ZAI_CODING_CN_API_KEY',
    consoleUrl: 'https://open.bigmodel.cn/usercenter/apikeys',
    baseUrlHint: 'https://open.bigmodel.cn',
    defaultModels: ['zai-coding-cn/glm-5', 'zai-coding-cn/glm-4.5-air']
  },
  {
    id: 'kimi-coding',
    label: 'Kimi For Coding',
    envKey: 'KIMI_API_KEY',
    consoleUrl: 'https://www.kimi.com/code/console',
    baseUrlHint: 'https://api.kimi.com/coding',
    defaultModels: ['kimi-coding/kimi-for-coding', 'kimi-coding/k3.1-pro', 'kimi-coding/k3']
  },
  {
    id: 'moonshotai-cn',
    label: 'Moonshot AI (国内)',
    envKey: 'MOONSHOT_API_KEY',
    consoleUrl: 'https://platform.moonshot.cn/console/api-keys',
    baseUrlHint: 'https://api.moonshot.cn',
    defaultModels: ['moonshotai-cn/kimi-k2.5', 'moonshotai-cn/kimi-k2-thinking']
  },
  {
    id: 'anthropic',
    label: 'Anthropic Claude',
    envKey: 'ANTHROPIC_API_KEY',
    consoleUrl: 'https://console.anthropic.com/settings/keys',
    baseUrlHint: 'https://api.anthropic.com',
    defaultModels: ['anthropic/claude-sonnet-4-6', 'anthropic/claude-opus-4-6']
  },
  {
    id: 'openai',
    label: 'OpenAI',
    envKey: 'OPENAI_API_KEY',
    consoleUrl: 'https://platform.openai.com/api-keys',
    baseUrlHint: 'https://api.openai.com',
    defaultModels: ['openai/gpt-5.4', 'openai/o3']
  },
  {
    id: 'google',
    label: 'Google Gemini',
    envKey: 'GEMINI_API_KEY',
    consoleUrl: 'https://aistudio.google.com/apikey',
    baseUrlHint: 'https://generativelanguage.googleapis.com',
    defaultModels: ['google/gemini-2.5-pro', 'google/gemini-2.5-flash']
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    envKey: 'OPENROUTER_API_KEY',
    consoleUrl: 'https://openrouter.ai/keys',
    baseUrlHint: 'https://openrouter.ai/api/v1',
    defaultModels: ['openrouter/anthropic/claude-sonnet-4.6', 'openrouter/openai/gpt-5.4']
  },
  {
    id: 'qwen-token-plan-individual-cn',
    label: '阿里云 Qwen Token Plan (国内)',
    envKey: 'QWEN_TOKEN_PLAN_INDIVIDUAL_CN_API_KEY',
    consoleUrl: 'https://bailian.console.aliyun.com/',
    baseUrlHint: 'https://coding.dashscope.aliyuncs.com',
    defaultModels: ['qwen-token-plan-individual-cn/qwen3-coder-plus']
  },
  {
    id: 'xai',
    label: 'xAI Grok',
    envKey: 'XAI_API_KEY',
    consoleUrl: 'https://console.x.ai/',
    baseUrlHint: 'https://api.x.ai',
    defaultModels: ['xai/grok-4']
  },
  {
    id: 'groq',
    label: 'Groq',
    envKey: 'GROQ_API_KEY',
    consoleUrl: 'https://console.groq.com/keys',
    baseUrlHint: 'https://api.groq.com',
    defaultModels: ['groq/llama-3.3-70b-versatile']
  },
  {
    id: 'xiaomi-token-plan-cn',
    label: '小米 MiMo Token Plan (国内)',
    envKey: 'XIAOMI_TOKEN_PLAN_CN_API_KEY',
    consoleUrl: 'https://platform.xiaomimimo.com/',
    baseUrlHint: 'https://api.xiaomimimo.com',
    defaultModels: ['xiaomi-token-plan-cn/mimo-v2-flash']
  }
];

export const DetectedAccountSchema = z.object({
  id: z.string(),
  agentId: AgentIdSchema,
  label: z.string(),
  email: z.string().nullable().default(null),
  plan: z.string().nullable().default(null),
  source: z.string(),
  isActive: z.boolean().default(false),
  envOverrides: z.record(z.string(), z.string()).default({})
});
export type DetectedAccount = z.infer<typeof DetectedAccountSchema>;

export const AgentModelOptionSchema = z.object({
  id: z.string(),
  label: z.string(),
  description: z.string().optional(),
  isDefault: z.boolean().default(false),
  supportedEfforts: z.array(ReasoningEffortSchema).default([]),
  effortVariantMap: z.record(z.string(), z.string()).optional()
});
export type AgentModelOption = z.infer<typeof AgentModelOptionSchema>;

export const SpecialistPresetSchema = z.object({
  id: z.string(),
  handle: z.string(),
  nameZh: z.string(),
  nameEn: z.string(),
  descZh: z.string(),
  descEn: z.string(),
  preferredAgentId: AgentIdSchema,
  preferredModel: z.string().nullable().default(null),
  systemInstruction: z.string()
});
export type SpecialistPreset = z.infer<typeof SpecialistPresetSchema>;

export const RunStatusSchema = z.enum([
  'queued',
  'running',
  'completed',
  'failed',
  'rate_limited',
  'cancelled'
]);
export type RunStatus = z.infer<typeof RunStatusSchema>;

export const EventNodeTypeSchema = z.enum([
  'prompt',
  'thought',
  'tool_call',
  'tool_result',
  'message',
  'delegation',
  'handover',
  'artifact',
  'approval',
  'status',
  'error'
]);
export type EventNodeType = z.infer<typeof EventNodeTypeSchema>;

export const ApprovalOptionSchema = z.object({
  optionId: z.string(),
  label: z.string(),
  kind: z.enum(['allow_once', 'allow_always', 'reject_once', 'reject_always'])
});
export type ApprovalOption = z.infer<typeof ApprovalOptionSchema>;

export const ApprovalRequestSchema = z.object({
  id: z.string(),
  taskId: z.string(),
  runId: z.string(),
  agentId: AgentIdSchema,
  title: z.string(),
  description: z.string(),
  toolName: z.string().nullable().default(null),
  rawInput: z.unknown().optional(),
  options: z.array(ApprovalOptionSchema),
  status: z.enum(['pending', 'approved', 'rejected']),
  selectedOptionId: z.string().nullable().default(null),
  createdAt: z.string(),
  resolvedAt: z.string().nullable().default(null)
});
export type ApprovalRequest = z.infer<typeof ApprovalRequestSchema>;

export const ResolveApprovalInputSchema = z.object({
  decision: z.enum(['allow_once', 'allow_always', 'reject', 'reject_once', 'reject_always']),
  optionId: z.string().optional()
});
export type ResolveApprovalInput = z.infer<typeof ResolveApprovalInputSchema>;

export const UserQuestionOptionSchema = z.object({
  label: z.string().min(1),
  description: z.string().optional(),
  recommended: z.boolean().default(false)
});
export type UserQuestionOption = z.infer<typeof UserQuestionOptionSchema>;

export const UserQuestionItemSchema = z.object({
  id: z.string().optional(),
  header: z.string().optional(),
  question: z.string().min(1),
  multiSelect: z.boolean().default(false),
  options: z.array(UserQuestionOptionSchema).default([])
});
export type UserQuestionItem = z.infer<typeof UserQuestionItemSchema>;

export const UserQuestionRequestSchema = z.object({
  id: z.string(),
  taskId: z.string(),
  runId: z.string().nullable().default(null),
  agentId: AgentIdSchema,
  title: z.string().default(''),
  questions: z.array(UserQuestionItemSchema).min(1),
  status: z.enum(['pending', 'answered', 'cancelled']).default('pending'),
  answers: z.record(z.string(), z.array(z.string())).optional(),
  createdAt: z.string(),
  resolvedAt: z.string().nullable().default(null)
});
export type UserQuestionRequest = z.infer<typeof UserQuestionRequestSchema>;

export const ResolveUserQuestionInputSchema = z.object({
  answers: z.record(z.string(), z.array(z.string())).default({}),
  cancelled: z.boolean().default(false)
});
export type ResolveUserQuestionInput = z.infer<typeof ResolveUserQuestionInputSchema>;

export const QuotaStatusSchema = z.enum([
  'healthy',
  'warning',
  'exhausted'
]);
export type QuotaStatus = z.infer<typeof QuotaStatusSchema>;

export const QuotaProfileSchema = z.object({
  id: z.string(),
  name: z.string(),
  agentId: AgentIdSchema,
  envOverrides: z.record(z.string(), z.string()),
  quotaUsedPercent: z.number().min(0).max(100),
  status: QuotaStatusSchema,
  isDefault: z.boolean().default(false),
  autoFallback: z.boolean().default(true),
  fallbackAgentId: AgentIdSchema.nullable().default(null),
  fallbackProfileId: z.string().nullable().default(null),
  accountEmail: z.string().nullable().optional(),
  planLabel: z.string().nullable().optional(),
  window5hRemainingPercent: z.number().min(0).max(100).nullable().optional(),
  window5hResetsAt: z.number().nullable().optional(),
  windowWeeklyRemainingPercent: z.number().min(0).max(100).nullable().optional(),
  windowWeeklyResetsAt: z.number().nullable().optional(),
  authKind: z.enum(['local_default', 'oauth_isolated', 'api_key', 'provider']).optional(),
  authenticated: z.boolean().optional(),
  hasEnvSecret: z.boolean().optional(),
  isolatedSlot: z.boolean().optional(),
  balanceInfo: AccountBalanceInfoSchema.nullable().optional(),
  updatedAt: z.string()
});
export type QuotaProfile = z.infer<typeof QuotaProfileSchema>;

export const CreateQuotaProfileInputSchema = z.object({
  name: z.string().min(1),
  agentId: AgentIdSchema,
  envOverrides: z.record(z.string(), z.string()).default({}),
  quotaUsedPercent: z.number().min(0).max(100).default(0),
  status: QuotaStatusSchema.default('healthy'),
  isDefault: z.boolean().default(false),
  autoFallback: z.boolean().default(true),
  fallbackAgentId: AgentIdSchema.nullable().default(null),
  fallbackProfileId: z.string().nullable().default(null),
  accountEmail: z.string().nullable().optional(),
  planLabel: z.string().nullable().optional()
});
export type CreateQuotaProfileInput = z.infer<typeof CreateQuotaProfileInputSchema>;

export const TaskPrioritySchema = z.enum(['urgent', 'high', 'normal', 'low']);
export type TaskPriority = z.infer<typeof TaskPrioritySchema>;

export const TaskKindSchema = z.enum(['session', 'task']);
export type TaskKind = z.infer<typeof TaskKindSchema>;

export const SubTopicKindSchema = z.enum(['branch', 'fork', 'delegate']);
export type SubTopicKind = z.infer<typeof SubTopicKindSchema>;

export const WorktreeModeSchema = z.enum(['shared_parent', 'isolated']);
export type WorktreeMode = z.infer<typeof WorktreeModeSchema>;

export const TaskChecklistItemSchema = z.object({
  id: z.string(),
  text: z.string().min(1),
  done: z.boolean().default(false)
});
export type TaskChecklistItem = z.infer<typeof TaskChecklistItemSchema>;

export const TaskSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  repoPath: z.string(),
  branchName: z.string(),
  worktreePath: z.string(),
  useWorktree: z.boolean(),
  status: TaskStatusSchema,
  activeAgentId: AgentIdSchema,
  activeProfileId: z.string().nullable(),
  activeModel: z.string().nullable().default(null),
  executionMode: ExecutionModeSchema.default('full-auto'),
  reasoningEffort: ReasoningEffortSchema.default('medium'),
  preferredTransport: TransportPreferenceSchema.optional(),
  previewUrl: z.string().nullable(),
  sessionIds: z.record(z.string(), z.string()).default({}),
  kind: TaskKindSchema.default('task'),
  parentTaskId: z.string().nullable().default(null),
  subTopicKind: SubTopicKindSchema.nullable().default(null),
  forkFromNodeId: z.string().nullable().default(null),
  worktreeMode: WorktreeModeSchema.default('isolated'),
  priority: TaskPrioritySchema.default('normal'),
  tags: z.array(z.string()).default([]),
  checklist: z.array(TaskChecklistItemSchema).default([]),
  archived: z.boolean().default(false),
  pinned: z.boolean().default(false),
  createdAt: z.string(),
  updatedAt: z.string()
});
export type Task = z.infer<typeof TaskSchema>;

export const CreateTaskInputSchema = z.object({
  title: z.string().min(1),
  description: z.string().default(''),
  repoPath: z.string().min(1),
  useWorktree: z.boolean().default(true),
  baseBranch: z.string().nullable().optional(),
  activeAgentId: AgentIdSchema.default('simulator'),
  activeProfileId: z.string().nullable().default(null),
  activeModel: z.string().nullable().default(null),
  executionMode: ExecutionModeSchema.default('full-auto'),
  reasoningEffort: ReasoningEffortSchema.default('medium'),
  preferredTransport: TransportPreferenceSchema.optional(),
  previewUrl: z.string().nullable().default(null),
  kind: TaskKindSchema.optional(),
  parentTaskId: z.string().nullable().optional(),
  subTopicKind: SubTopicKindSchema.nullable().optional(),
  forkFromNodeId: z.string().nullable().optional(),
  worktreeMode: WorktreeModeSchema.optional(),
  priority: TaskPrioritySchema.optional(),
  tags: z.array(z.string()).optional(),
  checklist: z.array(TaskChecklistItemSchema).optional()
});
export type CreateTaskInput = z.infer<typeof CreateTaskInputSchema>;

export const UpdateTaskInputSchema = z.object({
  title: z.string().min(1).optional(),
  description: z.string().optional(),
  status: TaskStatusSchema.optional(),
  activeAgentId: AgentIdSchema.optional(),
  activeProfileId: z.string().nullable().optional(),
  activeModel: z.string().nullable().optional(),
  executionMode: ExecutionModeSchema.optional(),
  reasoningEffort: ReasoningEffortSchema.optional(),
  preferredTransport: TransportPreferenceSchema.optional(),
  previewUrl: z.string().nullable().optional(),
  kind: TaskKindSchema.optional(),
  parentTaskId: z.string().nullable().optional(),
  subTopicKind: SubTopicKindSchema.nullable().optional(),
  forkFromNodeId: z.string().nullable().optional(),
  worktreeMode: WorktreeModeSchema.optional(),
  priority: TaskPrioritySchema.optional(),
  tags: z.array(z.string()).optional(),
  checklist: z.array(TaskChecklistItemSchema).optional(),
  archived: z.boolean().optional(),
  pinned: z.boolean().optional()
});
export type UpdateTaskInput = z.infer<typeof UpdateTaskInputSchema>;

export const CreateSubTopicInputSchema = z.object({
  title: z.string().min(1).max(160).optional(),
  subTopicKind: SubTopicKindSchema.default('branch'),
  worktreeMode: WorktreeModeSchema.default('shared_parent'),
  activeAgentId: AgentIdSchema.optional(),
  activeProfileId: z.string().nullable().optional(),
  activeModel: z.string().nullable().optional(),
  executionMode: ExecutionModeSchema.optional(),
  reasoningEffort: ReasoningEffortSchema.optional(),
  forkFromNodeId: z.string().nullable().optional(),
  initialPrompt: z.string().optional()
});
export type CreateSubTopicInput = z.infer<typeof CreateSubTopicInputSchema>;

export const MergeSubTopicBackInputSchema = z.object({
  note: z.string().optional(),
  autoContinueParent: z.boolean().default(false),
  mergeGitBranch: z.boolean().default(true),
  cleanupWorktree: z.boolean().default(false)
});
export type MergeSubTopicBackInput = z.infer<typeof MergeSubTopicBackInputSchema>;

export const MergeWorktreeInputSchema = z.object({
  targetBranch: z.string().min(1).optional(),
  commitMessage: z.string().optional(),
  autoCommitDirty: z.boolean().default(true),
  cleanupWorktree: z.boolean().default(false)
});
export type MergeWorktreeInput = z.infer<typeof MergeWorktreeInputSchema>;

export const MergeWorktreeResultSchema = z.object({
  ok: z.boolean(),
  sourceBranch: z.string(),
  targetBranch: z.string(),
  mergedCommit: z.string().nullable().default(null),
  cleanedWorktree: z.boolean().default(false),
  message: z.string()
});
export type MergeWorktreeResult = z.infer<typeof MergeWorktreeResultSchema>;

export const RunSchema = z.object({
  id: z.string(),
  taskId: z.string(),
  agentId: AgentIdSchema,
  profileId: z.string().nullable(),
  model: z.string().nullable().default(null),
  executionMode: ExecutionModeSchema.default('full-auto'),
  reasoningEffort: ReasoningEffortSchema.default('medium'),
  transportUsed: TransportKindSchema.nullable().default(null),
  prompt: z.string(),
  parentNodeId: z.string().nullable(),
  sessionId: z.string().nullable().default(null),
  status: RunStatusSchema,
  errorMessage: z.string().nullable(),
  inputTokens: z.number().nullable().default(null),
  outputTokens: z.number().nullable().default(null),
  contextUsedTokens: z.number().nullable().default(null),
  contextWindowSize: z.number().nullable().default(null),
  startedAt: z.string(),
  endedAt: z.string().nullable()
});
export type Run = z.infer<typeof RunSchema>;

export const EventNodeSchema = z.object({
  id: z.string(),
  taskId: z.string(),
  runId: z.string(),
  parentId: z.string().nullable(),
  type: EventNodeTypeSchema,
  agentId: AgentIdSchema,
  title: z.string(),
  content: z.string(),
  meta: z.record(z.string(), z.unknown()).default({}),
  createdAt: z.string()
});
export type EventNode = z.infer<typeof EventNodeSchema>;

export const AgentErrorCategorySchema = z.enum([
  'auth_expired',
  'context_overflow',
  'model_unavailable',
  'rate_limited',
  'generic'
]);
export type AgentErrorCategory = z.infer<typeof AgentErrorCategorySchema>;

export function classifyAgentError(rawMessage: string): AgentErrorCategory {
  const text = (rawMessage || '').trim();
  if (!text) return 'generic';

  // 1. Context window / prompt length overflow
  if (
    /context_length_exceeded|maximum context length|context window (?:exceeded|full|limit)|prompt (?:is )?too long|input (?:is )?too long|too many tokens|token limit exceeded|exceeds the maximum number of tokens|exceeds maximum context|上下文超长|超出上下文|输入过长/i.test(
      text
    )
  ) {
    return 'context_overflow';
  }

  // 2. Rate limits / quota exhausted
  if (
    /\b429\b|rate[_\s-]?limit|too many requests|quota exceeded|insufficient[_\s-]?quota|credit balance is too low|usage limit reached|capacity exhausted|overloaded_error|额度已用尽|频率限制|请求过于频繁/i.test(
      text
    )
  ) {
    return 'rate_limited';
  }

  // 3. Model unavailable / not found / unauthorized model (check before generic 401/unauthorized)
  if (
    /model[_\s-]?not[_\s-]?found|unknown model|unsupported model|invalid model|model (?:is )?not available|model[_\s-]?decommissioned|not authorized to (?:use|access) (?:the )?model|no access to model|model .* does not exist|does not have access to model|模型不存在|模型不可用|不支持该模型/i.test(
      text
    )
  ) {
    return 'model_unavailable';
  }

  // 4. Authentication expired / missing credentials / unauthorized
  if (
    /\b401\b|invalid[_\s-]?api[_\s-]?key|authentication[_\s-]?(?:error|failed|required)|unauthenticated|unauthorized|token(?: has)? expired|session(?: has)? expired|invalid (?:access )?token|please (?:sign|log) ?in|login required|not logged in|credentials? (?:not found|missing|expired)|no (?:active )?(?:provider|credentials?|api key)|provider not configured|(?:DEEPSEEK|OPENAI|ANTHROPIC|GEMINI|GOOGLE)_API_KEY.*(?:not configured|missing|not set)|未登录|登录已过期|鉴权失败|认证失败|令牌无效|密钥无效/i.test(
      text
    )
  ) {
    return 'auth_expired';
  }

  return 'generic';
}

export const ArtifactSchema = z.object({
  id: z.string(),
  taskId: z.string(),
  runId: z.string(),
  sourceNodeId: z.string(),
  filePath: z.string(),
  changeType: z.enum(['added', 'modified', 'deleted', 'report']),
  summary: z.string(),
  createdAt: z.string()
});
export type Artifact = z.infer<typeof ArtifactSchema>;

export const ActiveTurnBehaviorSchema = z.enum(['steer', 'queue', 'replace']);
export type ActiveTurnBehavior = z.infer<typeof ActiveTurnBehaviorSchema>;

export const SlashCommandExecutionKindSchema = z.enum([
  'native',
  'compact',
  'clear',
  'context',
  'status',
  'mode',
  'effort',
  'diff',
  'prompt',
  'skill'
]);
export type SlashCommandExecutionKind = z.infer<typeof SlashCommandExecutionKindSchema>;

export const SlashCommandCategorySchema = z.enum(['context', 'mode', 'workflow', 'info']);
export type SlashCommandCategory = z.infer<typeof SlashCommandCategorySchema>;

export const SlashCommandSourceSchema = z.enum(['native', 'workbench', 'skill']);
export type SlashCommandSource = z.infer<typeof SlashCommandSourceSchema>;

export const AgentSlashCommandSchema = z.object({
  name: z.string().min(1),
  aliases: z.array(z.string()).default([]),
  category: SlashCommandCategorySchema.default('workflow'),
  execution: SlashCommandExecutionKindSchema,
  source: SlashCommandSourceSchema.default('workbench'),
  titleZh: z.string(),
  titleEn: z.string(),
  descZh: z.string(),
  descEn: z.string(),
  argsHintZh: z.string().optional(),
  argsHintEn: z.string().optional(),
  immediate: z.boolean().default(false),
  modeValue: ExecutionModeSchema.optional(),
  effortValue: ReasoningEffortSchema.optional(),
  promptTemplate: z.string().optional(),
  skillPath: z.string().nullable().optional()
});
export type AgentSlashCommand = z.infer<typeof AgentSlashCommandSchema>;

export const ExecuteSlashCommandInputSchema = z.object({
  input: z.string().min(1),
  profileId: z.string().nullable().optional(),
  model: z.string().nullable().optional()
});
export type ExecuteSlashCommandInput = z.infer<typeof ExecuteSlashCommandInputSchema>;

export const ExecuteSlashCommandResultSchema = z.object({
  ok: z.boolean(),
  handled: z.boolean(),
  commandName: z.string(),
  action: z.string(),
  summary: z.string(),
  openInspectorTab: z.enum(['files', 'diff', 'tree']).nullable().default(null)
});
export type ExecuteSlashCommandResult = z.infer<typeof ExecuteSlashCommandResultSchema>;

const CMD_COMPACT: AgentSlashCommand = {
  name: 'compact',
  aliases: ['compress', 'summarize'],
  category: 'context',
  execution: 'compact',
  source: 'native',
  titleZh: '压缩上下文',
  titleEn: 'Compact Context',
  descZh: '优先调用当前 Agent 原生压缩命令释放上下文；无活跃原生会话或 CLI 不支持时自动回退为 Phasor 检查点',
  descEn: 'Invoke the agent’s native compaction when an active session exists; otherwise fall back to a Phasor checkpoint',
  argsHintZh: '[保留重点]',
  argsHintEn: '[focus]',
  immediate: true
};

const CMD_CLEAR: AgentSlashCommand = {
  name: 'clear',
  aliases: ['reset'],
  category: 'context',
  execution: 'clear',
  source: 'workbench',
  titleZh: '清空上下文',
  titleEn: 'Clear Context',
  descZh: '重置当前 Agent 会话记忆，开启干净对话而不携带历史上下文',
  descEn: 'Reset current agent session memory and start fresh',
  immediate: true
};

const CMD_NEW: AgentSlashCommand = {
  name: 'new',
  aliases: ['clear'],
  category: 'context',
  execution: 'clear',
  source: 'native',
  titleZh: '开启新会话',
  titleEn: 'New Session',
  descZh: '结束当前底层线程并开启全新干净会话',
  descEn: 'End current thread and start a clean new session',
  immediate: true
};

const CMD_PLAN: AgentSlashCommand = {
  name: 'plan',
  aliases: [],
  category: 'mode',
  execution: 'mode',
  source: 'native',
  modeValue: 'plan',
  titleZh: '规划模式',
  titleEn: 'Plan Mode',
  descZh: '切换为只读分析与方案规划模式；附带目标时直接开始规划',
  descEn: 'Switch to read-only planning mode; starts planning if a goal is provided',
  argsHintZh: '[任务目标]',
  argsHintEn: '[goal]',
  immediate: false
};

const CMD_AUTO: AgentSlashCommand = {
  name: 'auto',
  aliases: [],
  category: 'mode',
  execution: 'mode',
  source: 'workbench',
  modeValue: 'full-auto',
  titleZh: '全自动执行模式',
  titleEn: 'Full-Auto Mode',
  descZh: '切换为全自动执行模式，减少中断确认',
  descEn: 'Switch execution mode to full-auto',
  immediate: true
};

const CMD_CONTEXT: AgentSlashCommand = {
  name: 'context',
  aliases: [],
  category: 'info',
  execution: 'context',
  source: 'workbench',
  titleZh: '查看上下文用量',
  titleEn: 'Inspect Context',
  descZh: '展示当前上下文 Token 占用、会话 ID、修改文件数与压缩状态',
  descEn: 'Show context window usage, active session ID, changed files, and compaction status',
  immediate: true
};

const CMD_DIFF: AgentSlashCommand = {
  name: 'diff',
  aliases: [],
  category: 'info',
  execution: 'diff',
  source: 'workbench',
  titleZh: '查看代码变更',
  titleEn: 'Inspect Git Diff',
  descZh: '统计当前 Worktree 的 Git 改动并打开右侧 Diff 视图',
  descEn: 'Summarize current worktree Git changes and open the Diff view',
  argsHintZh: '[分析要求]',
  argsHintEn: '[question]',
  immediate: true
};

const CMD_STATUS: AgentSlashCommand = {
  name: 'status',
  aliases: [],
  category: 'info',
  execution: 'status',
  source: 'workbench',
  titleZh: '会话与模型状态',
  titleEn: 'Session Status',
  descZh: '显示当前 Agent、模型、账号/套餐、Token 统计与分支状态',
  descEn: 'Display active agent, model, account/provider, token totals, and branch status',
  immediate: true
};

const CMD_REVIEW: AgentSlashCommand = {
  name: 'review',
  aliases: [],
  category: 'workflow',
  execution: 'prompt',
  source: 'workbench',
  titleZh: '代码审查',
  titleEn: 'Code Review',
  descZh: '审查当前分支改动，重点排查 Bug、边界条件、性能与回归风险',
  descEn: 'Review current changes for bugs, edge cases, regressions, and risks',
  argsHintZh: '[关注范围]',
  argsHintEn: '[scope]',
  immediate: false,
  promptTemplate:
    'Please perform a thorough code review of the current repository / git diff. Focus on correctness bugs, edge cases, security issues, regressions, and actionable fixes.'
};

const CMD_INIT_AGENTS: AgentSlashCommand = {
  name: 'init',
  aliases: [],
  category: 'workflow',
  execution: 'native',
  source: 'native',
  titleZh: '初始化项目指南',
  titleEn: 'Init Project Guide',
  descZh: '原样调用底层 Agent 的 /init，扫描项目结构并生成或更新仓库指南',
  descEn: 'Invoke the native /init command to inspect the repository and generate/update its guide',
  immediate: false
};

const CMD_SUBAGENT: AgentSlashCommand = {
  name: 'subagent',
  aliases: ['agents', 'agent'],
  category: 'workflow',
  execution: 'prompt',
  source: 'workbench',
  titleZh: '唤出子 Agent',
  titleEn: 'Spawn Subagent',
  descZh: '派发独立上下文的子 Agent（原生子代理或 Phasor Worker）执行子任务并回报结果',
  descEn: 'Spawn an isolated subagent (native subagent or Phasor worker) for a focused subtask and report back',
  argsHintZh: '<子任务描述>',
  argsHintEn: '<subtask>',
  immediate: false,
  promptTemplate:
    'Spawn a focused subagent in an isolated context (using your native subagent tool when available, or Phasor worker orchestration for cross-agent / isolated-worktree work) to execute the requested subtask independently, then review and synthesize the verified result.'
};

const CMD_TEAMWORK: AgentSlashCommand = {
  name: 'teamwork',
  aliases: ['swarm', 'team'],
  category: 'workflow',
  execution: 'prompt',
  source: 'workbench',
  titleZh: '多子 Agent 并行协作',
  titleEn: 'Multi-Agent Teamwork',
  descZh: '将复杂目标拆分为多条并行轨道，由多个子 Agent 分工执行并统一验收汇总',
  descEn: 'Split a complex goal into parallel tracks handled by multiple subagents and synthesize verified results',
  argsHintZh: '<协作目标>',
  argsHintEn: '<goal>',
  immediate: false,
  promptTemplate:
    'Decompose this goal into independent parallel tracks, dispatch multiple subagents (or Phasor parallel workers) with clear ownership boundaries and completion criteria, monitor their outputs, and integrate & verify the combined result.'
};

export function getSlashCommandsForAgent(agentId: AgentId): AgentSlashCommand[] {
  switch (agentId) {
    case 'claude':
      return [
        CMD_COMPACT,
        { ...CMD_CLEAR, source: 'native' },
        CMD_PLAN,
        {
          name: 'review',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '代码审查（原生）',
          titleEn: 'Code Review',
          descZh: '原样下发 Claude Code 原生 /review 命令执行代码审查',
          descEn: 'Run Claude Code native /review command directly',
          argsHintZh: '[PR 或范围]',
          argsHintEn: '[PR or scope]',
          immediate: false
        },
        {
          name: 'security-review',
          aliases: ['sec'],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '安全审计（原生）',
          titleEn: 'Security Review',
          descZh: '原样下发 Claude Code 原生 /security-review 执行安全审查',
          descEn: 'Run Claude Code native /security-review command directly',
          argsHintZh: '[目录或文件]',
          argsHintEn: '[path]',
          immediate: false
        },
        {
          name: 'init',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '初始化 CLAUDE.md（原生）',
          titleEn: 'Init CLAUDE.md',
          descZh: '原样下发 Claude Code 原生 /init 生成或更新 CLAUDE.md',
          descEn: 'Run Claude Code native /init to create or update CLAUDE.md',
          immediate: false
        },
        {
          ...CMD_SUBAGENT,
          name: 'subagent',
          aliases: ['agents', 'agent'],
          titleZh: '唤出 Claude 子 Agent',
          titleEn: 'Claude Subagents',
          descZh: '调用 Claude Code 子 Agent（原生 Agent 工具或 Phasor Worker）并行处理独立子任务',
          descEn: 'Spawn Claude Code subagent(s) or Phasor workers for an isolated subtask',
          promptTemplate:
            'Use Claude Code’s native Agent/subagent tool (or Phasor worker orchestration if cross-agent / isolated worktree is needed) to delegate the requested subtask to a focused subagent, wait for its findings, and present a verified synthesis.'
        },
        CMD_TEAMWORK,
        CMD_CONTEXT,
        {
          name: 'cost',
          aliases: ['status'],
          category: 'info',
          execution: 'status',
          source: 'workbench',
          titleZh: '会话用量与费用',
          titleEn: 'Session Cost & Usage',
          descZh: '查看本次会话的累计输入/输出 Token、运行次数与套餐状态',
          descEn: 'Show cumulative input/output tokens, run count, and active plan status',
          immediate: true
        },
        CMD_DIFF
      ];

    case 'codex':
      return [
        { ...CMD_COMPACT, source: 'workbench' },
        CMD_NEW,
        {
          name: 'review',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '代码审查（原生）',
          titleEn: 'Code Review',
          descZh: '原样下发 Codex 原生 /review 命令审查当前代码变更',
          descEn: 'Run Codex native /review command directly',
          argsHintZh: '[关注范围]',
          argsHintEn: '[scope]',
          immediate: false
        },
        CMD_INIT_AGENTS,
        CMD_PLAN,
        {
          ...CMD_SUBAGENT,
          titleZh: '唤出 Codex 子 Agent',
          titleEn: 'Spawn Codex Subagent',
          descZh: '派发 Codex 子代理 / Phasor 独立 Worker 执行调研、审查或并行开发并回报',
          descEn: 'Dispatch a Codex subagent or Phasor worker for isolated investigation, review, or parallel work'
        },
        CMD_TEAMWORK,
        CMD_DIFF,
        CMD_STATUS
      ];

    case 'antigravity':
      return [
        {
          name: 'boost',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: 'Boost 多智能体编排',
          titleEn: 'Boost Orchestrator',
          descZh: '原样调用 Antigravity 原生 /boost 多智能体编排器，适合复杂编码与深度研究项目',
          descEn: 'Invoke the native Antigravity Boost multi-agent orchestrator for complex tasks',
          argsHintZh: '<复杂任务目标>',
          argsHintEn: '<complex task>',
          immediate: false
        },
        {
          name: 'teamwork',
          aliases: ['swarm', 'team'],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '多 Agent 自治团队',
          titleEn: 'Agent Teamwork',
          descZh: '原样调用 Antigravity 原生 /teamwork，拉起自治多 Agent 团队协作攻克大型项目',
          descEn: 'Invoke the native Antigravity /teamwork command to coordinate a team of autonomous agents',
          argsHintZh: '<项目协作目标>',
          argsHintEn: '<project goal>',
          immediate: false
        },
        CMD_PLAN,
        {
          name: 'grill-me',
          aliases: ['grill'],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '方案深度质询',
          titleEn: 'Grill Me',
          descZh: '原样调用 Antigravity 原生 /grill-me，通过交互式追问对齐方案与关键设计决策',
          descEn: 'Invoke native Antigravity /grill-me to interview and align on design decisions',
          argsHintZh: '[设计主题]',
          argsHintEn: '[topic]',
          immediate: false
        },
        {
          name: 'goal',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '长程目标攻坚',
          titleEn: 'Goal Mode',
          descZh: '原样调用 Antigravity 原生 /goal，持续彻底推进直至目标完全落地并通过验收',
          descEn: 'Invoke native Antigravity /goal mode for persistent end-to-end execution',
          argsHintZh: '<目标描述>',
          argsHintEn: '<goal>',
          immediate: false
        },
        {
          name: 'browser',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '浏览器代理',
          titleEn: 'Browser Agent',
          descZh: '原样调用 Antigravity 原生 /browser，委派浏览器 Agent 访问网页与执行页面操作',
          descEn: 'Invoke native Antigravity /browser agent for live web browsing and UI tasks',
          argsHintZh: '<网页任务>',
          argsHintEn: '<web task>',
          immediate: false
        },
        {
          name: 'learn',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '沉淀规则与技能',
          titleEn: 'Learn & Persist',
          descZh: '原样调用 Antigravity 原生 /learn，总结近期纠偏与经验并持久化为可复用规则或技能',
          descEn: 'Invoke native Antigravity /learn to reflect and persist reusable rules or skills',
          argsHintZh: '[沉淀主题]',
          argsHintEn: '[topic]',
          immediate: false
        },
        {
          name: 'schedule',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '定时与周期任务',
          titleEn: 'Schedule Automation',
          descZh: '原样调用 Antigravity 原生 /schedule，创建一次性定时器或周期性执行指令',
          descEn: 'Invoke native Antigravity /schedule to set a one-shot timer or recurring cron task',
          argsHintZh: '<调度要求>',
          argsHintEn: '<schedule>',
          immediate: false
        },
        CMD_COMPACT,
        CMD_CLEAR,
        {
          ...CMD_SUBAGENT,
          titleZh: '唤出子 Agent（工作台）',
          titleEn: 'Spawn Subagent',
          descZh: '调用 Antigravity 子 Agent（invoke_subagent）或 Phasor 跨引擎 Worker 并行处理子任务',
          descEn: 'Invoke an Antigravity subagent or Phasor cross-agent worker for an isolated subtask',
          promptTemplate:
            'Invoke a dedicated Antigravity subagent via invoke_subagent with a clear role and completion criteria to handle the requested subtask in an isolated context, then integrate and report the verified outcome.'
        },
        CMD_CONTEXT,
        CMD_DIFF,
        CMD_STATUS
      ];

    case 'gemini':
      return [
        {
          ...CMD_COMPACT,
          name: 'compress',
          aliases: ['compact'],
          source: 'native',
          titleZh: '压缩对话上下文',
          titleEn: 'Compress Context',
          descZh: '优先调用 Gemini CLI 原生 /compress 压缩当前会话；无活跃会话时回退为 Phasor 检查点',
          descEn: 'Invoke Gemini CLI native /compress on the active session; falls back to Phasor checkpoint otherwise'
        },
        { ...CMD_CLEAR, source: 'native' },
        {
          name: 'init',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '初始化 GEMINI.md（原生）',
          titleEn: 'Init GEMINI.md',
          descZh: '原样下发 Gemini CLI 原生 /init 扫描仓库并生成或更新 GEMINI.md',
          descEn: 'Run Gemini CLI native /init to create or update GEMINI.md',
          immediate: false
        },
        CMD_PLAN,
        {
          ...CMD_SUBAGENT,
          titleZh: '唤出 Gemini 子 Agent',
          titleEn: 'Spawn Gemini Subagent',
          descZh: '派发 Gemini 子代理或 Phasor Worker 在独立上下文处理子任务并汇总结果',
          descEn: 'Spawn a Gemini subagent or Phasor worker in an isolated context and synthesize the result'
        },
        {
          name: 'memory',
          aliases: ['context'],
          category: 'info',
          execution: 'context',
          source: 'workbench',
          titleZh: '查看项目记忆与上下文',
          titleEn: 'Inspect Memory & Context',
          descZh: '查看当前会话上下文占用、已同步记忆与修改文件摘要',
          descEn: 'Show current session context usage, synced memory, and changed files',
          immediate: true
        },
        {
          name: 'stats',
          aliases: ['status'],
          category: 'info',
          execution: 'status',
          source: 'workbench',
          titleZh: '会话统计信息',
          titleEn: 'Session Stats',
          descZh: '查看 Gemini 当前模型、账号、累计 Token 与运行次数统计',
          descEn: 'Display Gemini model, account, token totals, and run stats',
          immediate: true
        }
      ];

    case 'opencode':
      return [
        {
          ...CMD_COMPACT,
          aliases: ['summarize', 'compress'],
          source: 'native',
          descZh: '优先调用 OpenCode 原生 /compact 压缩当前会话；无活跃会话时回退为 Phasor 检查点',
          descEn: 'Invoke OpenCode native /compact on the active session; falls back to Phasor checkpoint otherwise'
        },
        CMD_NEW,
        CMD_INIT_AGENTS,
        {
          name: 'review',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '代码审查（原生）',
          titleEn: 'Code Review',
          descZh: '原样下发 OpenCode 原生 /review 命令执行变更审查',
          descEn: 'Run OpenCode native /review command directly',
          argsHintZh: '[关注范围]',
          argsHintEn: '[scope]',
          immediate: false
        },
        CMD_PLAN,
        {
          ...CMD_SUBAGENT,
          titleZh: '唤出 OpenCode 子 Agent',
          titleEn: 'Spawn OpenCode Subagent',
          descZh: '调用 OpenCode 原生 Task 子代理（explore / general）或 Phasor Worker 处理独立子任务',
          descEn: 'Invoke OpenCode native Task subagent (explore/general) or Phasor worker for an isolated subtask'
        },
        CMD_DIFF,
        CMD_STATUS
      ];

    case 'pi':
      return [
        { ...CMD_COMPACT, source: 'workbench' },
        CMD_NEW,
        {
          ...CMD_SUBAGENT,
          titleZh: '唤出 Pi 子 Agent',
          titleEn: 'Spawn Pi Subagent',
          descZh: '通过 Pi 子代理扩展或 Phasor Worker 派发隔离上下文的子任务并回报',
          descEn: 'Dispatch an isolated subtask via Pi subagent extension or Phasor worker and report back'
        },
        {
          name: 'tree',
          aliases: ['context'],
          category: 'info',
          execution: 'context',
          source: 'workbench',
          titleZh: '查看会话过程树与上下文',
          titleEn: 'Session Tree & Context',
          descZh: '打开过程树视图并输出当前会话节点与上下文占用统计',
          descEn: 'Open Process Tree and report session node & context usage stats',
          immediate: true
        },
        { ...CMD_PLAN, source: 'workbench' },
        CMD_REVIEW,
        CMD_DIFF,
        CMD_STATUS
      ];

    case 'codebuddy':
    case 'workbuddy':
      return [
        {
          ...CMD_COMPACT,
          aliases: ['summarize', 'compress'],
          source: 'native',
          descZh: '优先调用 CodeBuddy 原生 /compact 压缩当前会话；无活跃会话时回退为 Phasor 检查点',
          descEn: 'Invoke CodeBuddy native /compact on the active session; falls back to Phasor checkpoint otherwise'
        },
        { ...CMD_CLEAR, aliases: ['new'], source: 'native' },
        {
          ...CMD_PLAN,
          source: 'native',
          descZh: '切换到 CodeBuddy 原生规划模式（仅分析设计不直接改文件）',
          descEn: 'Switch to CodeBuddy native plan mode (analyze and design without modifying files)'
        },
        {
          name: 'review',
          aliases: ['code-review'],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '代码审查（原生）',
          titleEn: 'Code Review',
          descZh: '原样下发 CodeBuddy 原生 /review 命令审查当前分支变更',
          descEn: 'Run CodeBuddy native /review command directly on current changes',
          argsHintZh: '[PR 或关注范围]',
          argsHintEn: '[PR or scope]',
          immediate: false
        },
        {
          name: 'security-review',
          aliases: ['sec'],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '安全审计（原生）',
          titleEn: 'Security Review',
          descZh: '原样下发 CodeBuddy 原生 /security-review 执行安全漏洞排查',
          descEn: 'Run CodeBuddy native /security-review command directly',
          argsHintZh: '[目录或文件]',
          argsHintEn: '[path]',
          immediate: false
        },
        {
          name: 'deep-research',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '深度调研（原生）',
          titleEn: 'Deep Research',
          descZh: '原样下发 CodeBuddy 原生 /deep-research 对复杂技术方案进行系统调研',
          descEn: 'Invoke CodeBuddy native /deep-research for systematic technical analysis',
          argsHintZh: '<调研主题>',
          argsHintEn: '<topic>',
          immediate: false
        },
        {
          name: 'simplify',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '代码精简重构（原生）',
          titleEn: 'Simplify Code',
          descZh: '原样下发 CodeBuddy 原生 /simplify 精简并优化近期改动的代码质量',
          descEn: 'Run CodeBuddy native /simplify to refine and simplify recent changes',
          argsHintZh: '[文件或范围]',
          argsHintEn: '[scope]',
          immediate: false
        },
        {
          name: 'verify',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '端到端验收（原生）',
          titleEn: 'Verify Changes',
          descZh: '原样下发 CodeBuddy 原生 /verify 执行构建、测试与改动验证',
          descEn: 'Run CodeBuddy native /verify to validate build, tests, and changes',
          argsHintZh: '[验证项]',
          argsHintEn: '[target]',
          immediate: false
        },
        {
          name: 'goal',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '长程目标攻坚（原生）',
          titleEn: 'Goal Mode',
          descZh: '原样下发 CodeBuddy 原生 /goal 持续推进直至目标完整交付',
          descEn: 'Invoke CodeBuddy native /goal mode for persistent end-to-end execution',
          argsHintZh: '<目标描述>',
          argsHintEn: '<goal>',
          immediate: false
        },
        {
          name: 'init',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '初始化 CODEBUDDY.md（原生）',
          titleEn: 'Init CODEBUDDY.md',
          descZh: '原样下发 CodeBuddy 原生 /init 扫描项目并生成或更新 CODEBUDDY.md',
          descEn: 'Run CodeBuddy native /init to create or update CODEBUDDY.md',
          immediate: false
        },
        {
          name: 'commit',
          aliases: ['commit-push-pr'],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '智能提交变更（原生）',
          titleEn: 'Smart Commit',
          descZh: '原样下发 CodeBuddy 原生 /commit 生成规范提交信息并提交改动',
          descEn: 'Run CodeBuddy native /commit to stage and commit changes cleanly',
          argsHintZh: '[提交说明]',
          argsHintEn: '[message]',
          immediate: false
        },
        {
          name: 'branch',
          aliases: ['fork'],
          category: 'context',
          execution: 'native',
          source: 'native',
          titleZh: '分叉会话（原生）',
          titleEn: 'Fork Session Branch',
          descZh: '原样下发 CodeBuddy 原生 /branch 从当前节点分叉出独立对话分支',
          descEn: 'Run CodeBuddy native /branch to fork the conversation from this point',
          argsHintZh: '[分支名]',
          argsHintEn: '[name]',
          immediate: false
        },
        {
          name: 'btw',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '旁路快问（原生）',
          titleEn: 'Side Question (/btw)',
          descZh: '原样下发 CodeBuddy 原生 /btw 在不打断主线任务的前提下快速提问',
          descEn: 'Ask a quick side question via CodeBuddy native /btw without disrupting the main task',
          argsHintZh: '<问题>',
          argsHintEn: '<question>',
          immediate: false
        },
        {
          ...CMD_SUBAGENT,
          aliases: ['delegate', 'agents', 'agent'],
          titleZh: '唤出 CodeBuddy 子 Agent',
          titleEn: 'CodeBuddy Subagents',
          descZh: '调用 CodeBuddy 原生子代理或 Phasor Worker 并行处理隔离上下文的子任务',
          descEn: 'Spawn CodeBuddy subagents or Phasor workers for isolated subtasks',
          promptTemplate:
            'Use CodeBuddy’s native subagent / delegate capability (or Phasor worker orchestration if cross-agent / isolated worktree is needed) to delegate the requested subtask with clear ownership and return a verified synthesis.'
        },
        {
          ...CMD_TEAMWORK,
          aliases: ['multitask', 'swarm', 'team']
        },
        {
          name: 'doctor',
          aliases: [],
          category: 'info',
          execution: 'native',
          source: 'native',
          titleZh: '环境自检（原生）',
          titleEn: 'Environment Doctor',
          descZh: '原样下发 CodeBuddy 原生 /doctor 检查 CLI 状态、权限与连接健康度',
          descEn: 'Run CodeBuddy native /doctor to inspect CLI health and environment',
          immediate: true
        },
        CMD_CONTEXT,
        {
          name: 'cost',
          aliases: ['status'],
          category: 'info',
          execution: 'status',
          source: 'workbench',
          titleZh: '会话用量与费用',
          titleEn: 'Session Cost & Usage',
          descZh: '查看当前 CodeBuddy 会话的累计输入/输出 Token、模型与账号状态',
          descEn: 'Show cumulative input/output tokens, model, and active account status',
          immediate: true
        },
        CMD_DIFF
      ];
    case 'omp':
      return [
        {
          ...CMD_COMPACT,
          aliases: ['summarize', 'compress'],
          source: 'native',
          descZh: '优先调用 OMP 原生 /compact 压缩当前会话；无活跃会话时回退为 Phasor 检查点',
          descEn: 'Invoke OMP native /compact on the active session; falls back to Phasor checkpoint otherwise'
        },
        { ...CMD_NEW, aliases: ['clear'], source: 'native' },
        {
          ...CMD_PLAN,
          source: 'native',
          descZh: '切换到 OMP 原生规划模式（仅分析设计并起草方案，不直接改文件）',
          descEn: 'Switch to OMP native plan mode (analyze and draft plan without modifying files)'
        },
        CMD_AUTO,
        {
          name: 'review',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '代码审查（原生）',
          titleEn: 'Code Review',
          descZh: '原样下发 OMP 原生 /review 命令审查当前分支变更',
          descEn: 'Run OMP native /review command directly on current branch changes',
          argsHintZh: '[PR 或关注范围]',
          argsHintEn: '[PR or scope]',
          immediate: false
        },
        {
          name: 'security',
          aliases: ['sec'],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '安全审计（原生）',
          titleEn: 'Security Audit',
          descZh: '原样下发 OMP 原生 /security 执行代码安全与漏洞排查',
          descEn: 'Run OMP native /security command directly for vulnerability review',
          argsHintZh: '[目录或文件]',
          argsHintEn: '[path]',
          immediate: false
        },
        {
          name: 'goal',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '长程目标攻坚（原生）',
          titleEn: 'Goal Mode',
          descZh: '原样下发 OMP 原生 /goal 持续推进直至目标完整交付',
          descEn: 'Invoke OMP native /goal mode for persistent end-to-end delivery',
          argsHintZh: '<目标描述>',
          argsHintEn: '<goal>',
          immediate: false
        },
        {
          name: 'commit',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '智能提交变更（原生）',
          titleEn: 'Smart Commit',
          descZh: '原样下发 OMP 原生 /commit 生成规范提交信息并提交改动',
          descEn: 'Run OMP native /commit to generate commit messages and commit cleanly',
          argsHintZh: '[提交说明]',
          argsHintEn: '[message]',
          immediate: false
        },
        {
          name: 'branch',
          aliases: ['fork'],
          category: 'context',
          execution: 'native',
          source: 'native',
          titleZh: '分叉会话（原生）',
          titleEn: 'Fork Session Branch',
          descZh: '原样下发 OMP 原生 /branch 从当前节点分叉独立对话分支',
          descEn: 'Run OMP native /branch to fork a separate conversation branch from here',
          argsHintZh: '[分支名]',
          argsHintEn: '[name]',
          immediate: false
        },
        CMD_INIT_AGENTS,
        {
          ...CMD_SUBAGENT,
          aliases: ['delegate', 'agents', 'agent', 'task'],
          titleZh: '唤出 OMP 子 Agent',
          titleEn: 'Spawn OMP Subagent',
          descZh: '调用 OMP 原生 task 子代理（scout / task / reviewer）或 Phasor Worker 并行处理隔离上下文子任务',
          descEn: 'Spawn OMP native task subagents (scout/task/reviewer) or Phasor workers for isolated subtasks',
          promptTemplate:
            'Use OMP’s native task subagent capability (or Phasor worker orchestration if cross-agent / isolated worktree is needed) to delegate the requested subtask with clear ownership and return a verified synthesis.'
        },
        {
          ...CMD_TEAMWORK,
          aliases: ['multitask', 'swarm', 'team']
        },
        {
          name: 'tree',
          aliases: ['context'],
          category: 'info',
          execution: 'context',
          source: 'workbench',
          titleZh: '查看会话过程树与上下文',
          titleEn: 'Session Tree & Context',
          descZh: '打开过程树视图并输出当前会话节点与上下文占用统计',
          descEn: 'Open Process Tree and report session node & context usage stats',
          immediate: true
        },
        CMD_DIFF,
        CMD_STATUS
      ];

    case 'grok':
      return [
        {
          ...CMD_COMPACT,
          aliases: ['summarize', 'compress'],
          source: 'native',
          descZh: '优先调用 Grok 原生 /compact 压缩当前会话；无活跃会话时回退为 Phasor 检查点',
          descEn: 'Invoke Grok native /compact on the active session; falls back to Phasor checkpoint otherwise'
        },
        { ...CMD_NEW, aliases: ['clear'], source: 'native' },
        {
          ...CMD_PLAN,
          source: 'native',
          descZh: '切换到 Grok 规划模式（仅分析方案，不直接改文件）',
          descEn: 'Switch to Grok plan mode (analyze and draft plan without modifying files)'
        },
        CMD_AUTO,
        {
          name: 'deep-research',
          aliases: ['research'],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '深度研究（原生）',
          titleEn: 'Deep Research',
          descZh: '原样下发 Grok 原生 /deep-research，并行代理交叉验证证据并撰写带引用的报告',
          descEn: 'Run Grok native /deep-research with parallel agents and cited report synthesis',
          argsHintZh: '<研究主题>',
          argsHintEn: '<query>',
          immediate: false
        },
        {
          name: 'goal',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '自主目标模式（原生）',
          titleEn: 'Autonomous Goal',
          descZh: '原样下发 Grok 原生 /goal 设置、查看或管理自主执行目标',
          descEn: 'Run Grok native /goal to set, check, or manage an autonomous objective',
          argsHintZh: '<目标 | status | pause | resume | clear>',
          argsHintEn: '<objective | status | pause | resume | clear>',
          immediate: false
        },
        {
          name: 'workflow',
          aliases: [],
          category: 'workflow',
          execution: 'native',
          source: 'native',
          titleZh: '运行工作流（原生）',
          titleEn: 'Grok Workflow',
          descZh: '原样下发 Grok 原生 /workflow 启动或管理已保存的工作流',
          descEn: 'Run Grok native /workflow to launch or manage saved workflow runs',
          argsHintZh: '<工作流名 | runs | pause | resume | stop>',
          argsHintEn: '<name | runs | pause | resume | stop>',
          immediate: false
        },
        {
          name: 'rewind',
          aliases: [],
          category: 'context',
          execution: 'native',
          source: 'native',
          titleZh: '回退到历史节点（原生）',
          titleEn: 'Rewind Session',
          descZh: '原样下发 Grok 原生 /rewind 回退到之前的提示并恢复文件状态',
          descEn: 'Run Grok native /rewind to restore an earlier prompt and file snapshot',
          argsHintZh: '[提示关键词]',
          argsHintEn: '[prompt]',
          immediate: false
        },
        {
          name: 'remember',
          aliases: ['memory'],
          category: 'context',
          execution: 'native',
          source: 'native',
          titleZh: '写入跨会话记忆（原生）',
          titleEn: 'Remember Note',
          descZh: '原样下发 Grok 原生 /remember 将长期偏好或项目要点写入全局记忆',
          descEn: 'Run Grok native /remember to persist a note into Grok global memory',
          argsHintZh: '<记忆内容>',
          argsHintEn: '<note>',
          immediate: false
        },
        CMD_INIT_AGENTS,
        {
          ...CMD_SUBAGENT,
          aliases: ['delegate', 'agents', 'agent', 'task'],
          titleZh: '唤出 Grok 子 Agent',
          titleEn: 'Spawn Grok Subagent',
          descZh: '调用 Grok 原生子代理或 Phasor Worker 并行处理隔离上下文子任务',
          descEn: 'Spawn Grok native subagents or Phasor workers for isolated subtasks',
          promptTemplate:
            'Use Grok’s native subagent capability (or Phasor worker orchestration if cross-agent / isolated worktree is needed) to delegate the requested subtask with clear ownership and return a verified synthesis.'
        },
        {
          ...CMD_TEAMWORK,
          aliases: ['multitask', 'swarm', 'team']
        },
        {
          name: 'context',
          aliases: ['session-info'],
          category: 'info',
          execution: 'context',
          source: 'native',
          titleZh: '查看上下文与会话统计',
          titleEn: 'Context & Session Info',
          descZh: '查看当前 Grok 会话的上下文窗口占用与 Token 统计',
          descEn: 'Show current Grok context window usage and session stats',
          immediate: true
        },
        CMD_DIFF,
        CMD_STATUS
      ];


    case 'dsh':
      return [
        { ...CMD_COMPACT, source: 'workbench' },
        CMD_CLEAR,
        {
          ...CMD_SUBAGENT,
          titleZh: '唤出 DSH 子 Agent',
          titleEn: 'Invoke DSH Subagent',
          descZh: '调用 DeepSeek Harness 子 Agent 或 Phasor Worker 并行处理子任务并汇总',
          descEn: 'Invoke a DeepSeek Harness subagent or Phasor worker to handle a focused subtask'
        },
        { ...CMD_PLAN, source: 'workbench' },
        CMD_REVIEW,
        CMD_DIFF,
        CMD_STATUS
      ];

    default:
      return [
        { ...CMD_COMPACT, source: 'workbench' },
        CMD_CLEAR,
        CMD_SUBAGENT,
        { ...CMD_PLAN, source: 'workbench' },
        CMD_AUTO,
        CMD_REVIEW,
        CMD_CONTEXT,
        CMD_DIFF,
        CMD_STATUS
      ];
  }
}

export function resolveSlashCommandFromList(
  commands: AgentSlashCommand[],
  rawInput: string
): { command: AgentSlashCommand; rawCommandToken: string; args: string } | null {
  const trimmed = rawInput.trim();
  if (!trimmed.startsWith('/')) return null;
  const match = trimmed.match(/^\/([a-z0-9_.:-]+)(?:\s+([\s\S]*))?$/i);
  if (!match) return null;
  const token = match[1].toLowerCase();
  const args = (match[2] ?? '').trim();
  const found = commands.find(
    (c) => c.name.toLowerCase() === token || c.aliases.some((a) => a.toLowerCase() === token)
  );
  if (!found) return null;
  return { command: found, rawCommandToken: match[1], args };
}

export function resolveAgentSlashCommand(
  agentId: AgentId,
  rawInput: string
): { command: AgentSlashCommand; rawCommandToken: string; args: string } | null {
  return resolveSlashCommandFromList(getSlashCommandsForAgent(agentId), rawInput);
}

export const StartRunInputSchema = z.object({
  prompt: z.string().min(1),
  agentId: AgentIdSchema.optional(),
  profileId: z.string().nullable().optional(),
  model: z.string().nullable().optional(),
  executionMode: ExecutionModeSchema.optional(),
  reasoningEffort: ReasoningEffortSchema.optional(),
  preferredTransport: TransportPreferenceSchema.optional(),
  parentNodeId: z.string().nullable().optional(),
  activeTurnBehavior: ActiveTurnBehaviorSchema.optional()
});
export type StartRunInput = z.infer<typeof StartRunInputSchema>;

export const ForkNodeInputSchema = z.object({
  prompt: z.string().min(1),
  agentId: AgentIdSchema.optional(),
  profileId: z.string().nullable().optional(),
  model: z.string().nullable().optional(),
  executionMode: ExecutionModeSchema.optional(),
  reasoningEffort: ReasoningEffortSchema.optional(),
  preferredTransport: TransportPreferenceSchema.optional()
});
export type ForkNodeInput = z.infer<typeof ForkNodeInputSchema>;

export const HandoverInputSchema = z.object({
  targetAgentId: AgentIdSchema,
  targetProfileId: z.string().nullable().optional(),
  model: z.string().nullable().optional(),
  executionMode: ExecutionModeSchema.optional(),
  reasoningEffort: ReasoningEffortSchema.optional(),
  preferredTransport: TransportPreferenceSchema.optional(),
  note: z.string().default('Continue task seamlessly from current progress.')
});
export type HandoverInput = z.infer<typeof HandoverInputSchema>;

export const QuotaResetCardInfoSchema = z.object({
  supported: z.boolean().default(false),
  availableCount: z.number().int().min(0).default(0),
  nextExpiresAt: z.number().nullable().default(null),
  canRedeemNow: z.boolean().default(false),
  reason: z.string().nullable().default(null),
  manageUrl: z.string().nullable().default(null),
  mode: z.enum(['direct_rpc', 'cli_command', 'web_console']).default('web_console')
});
export type QuotaResetCardInfo = z.infer<typeof QuotaResetCardInfoSchema>;

export const QuotaResetRedeemResultSchema = z.object({
  ok: z.boolean(),
  agentId: AgentIdSchema,
  message: z.string(),
  remainingCount: z.number().int().min(0).nullable().default(null),
  requiresWebConsole: z.boolean().default(false),
  manageUrl: z.string().nullable().default(null)
});
export type QuotaResetRedeemResult = z.infer<typeof QuotaResetRedeemResultSchema>;

export const AgentDetectionSchema = z.object({
  id: AgentIdSchema,
  label: z.string(),
  available: z.boolean(),
  commandPath: z.string().nullable(),
  mode: z.enum(['cli', 'builtin']),
  transport: TransportKindSchema,
  tier: z.enum(['primary', 'extended', 'builtin']),
  capabilities: AgentCapabilitiesSchema.default({}),
  version: z.string().nullable().default(null),
  authStatus: z.enum(['ready', 'unauthenticated', 'proxy_offline', 'not_installed']).default('ready'),
  statusDetail: z.string().nullable().default(null),
  configFilePath: z.string().nullable().default(null),
  accounts: z.array(DetectedAccountSchema).default([]),
  activeAccountLabel: z.string().nullable().default(null),
  hasQuotaData: z.boolean().default(false),
  liveQuotaPercent: z.number().min(0).max(100).nullable().default(null),
  quotaWindowPrimary: QuotaWindowSchema.nullable().default(null),
  quotaWindowSecondary: QuotaWindowSchema.nullable().default(null),
  quotaResetCards: QuotaResetCardInfoSchema.nullable().default(null),
  balanceInfo: AccountBalanceInfoSchema.nullable().default(null),
  models: z.array(AgentModelOptionSchema).default([]),
  defaultModel: z.string().nullable().default(null),
  canInstall: z.boolean().default(false),
  installCommand: z.string().nullable().default(null),
  supportsMirrorInstall: z.boolean().default(false),
  supportsOAuthLogin: z.boolean().default(false),
  supportsDeviceAuth: z.boolean().default(false),
  supportsApiKeyInAccounts: z.boolean().default(false),
  oauthProviders: z.array(OAuthProviderOptionSchema).default([]),
  consoleKeyUrl: z.string().nullable().default(null),
  latestVersion: z.string().nullable().default(null),
  updateAvailable: z.boolean().default(false),
  updateCheckedAt: z.string().nullable().default(null),
  isCustomAcp: z.boolean().default(false),
  acpProtocolMode: AcpProtocolModeSchema.default('native_acp'),
  acpCommandArgs: z.array(z.string()).default([]),
  description: z.string().nullable().default(null)
});
export type AgentDetection = z.infer<typeof AgentDetectionSchema>;

export const CustomAcpAgentConfigSchema = z.object({
  id: AgentIdSchema,
  label: z.string().min(1).max(80),
  command: z.string().min(1),
  args: z.array(z.string()).default(['acp']),
  env: z.record(z.string(), z.string()).default({}),
  defaultModel: z.string().nullable().default(null),
  models: z.array(AgentModelOptionSchema).default([]),
  description: z.string().default(''),
  installCommand: z.string().nullable().default(null),
  presetId: z.string().nullable().default(null),
  enabled: z.boolean().default(true),
  showInStatusBar: z.boolean().default(false)
});
export type CustomAcpAgentConfig = z.infer<typeof CustomAcpAgentConfigSchema>;

export const AcpProbeResultSchema = z.object({
  ok: z.boolean(),
  latencyMs: z.number(),
  protocolVersion: z.number().nullable().default(null),
  agentName: z.string().nullable().default(null),
  agentVersion: z.string().nullable().default(null),
  loadSession: z.boolean().default(false),
  detail: z.string()
});
export type AcpProbeResult = z.infer<typeof AcpProbeResultSchema>;

export const AgentInstallJobStatusSchema = z.enum(['running', 'completed', 'failed', 'cancelled']);
export type AgentInstallJobStatus = z.infer<typeof AgentInstallJobStatusSchema>;

export const AgentInstallJobSchema = z.object({
  id: z.string(),
  agentId: AgentIdSchema,
  status: AgentInstallJobStatusSchema,
  commandDisplay: z.string(),
  useMirror: z.boolean().default(false),
  logs: z.array(z.string()).default([]),
  errorMessage: z.string().nullable().default(null),
  startedAt: z.string(),
  endedAt: z.string().nullable().default(null)
});
export type AgentInstallJob = z.infer<typeof AgentInstallJobSchema>;

export const StartAgentInstallInputSchema = z.object({
  useMirror: z.boolean().default(false)
});
export type StartAgentInstallInput = z.infer<typeof StartAgentInstallInputSchema>;

export const AgentLoginModeSchema = z.enum(['browser_oauth', 'device_auth']);
export type AgentLoginMode = z.infer<typeof AgentLoginModeSchema>;

export const AgentLoginSessionStatusSchema = z.enum([
  'starting',
  'waiting_browser',
  'waiting_code',
  'completed',
  'failed',
  'cancelled'
]);
export type AgentLoginSessionStatus = z.infer<typeof AgentLoginSessionStatusSchema>;

export const AgentLoginSessionSchema = z.object({
  id: z.string(),
  agentId: AgentIdSchema,
  profileId: z.string().nullable().default(null),
  createNewSlot: z.boolean().default(false),
  setAsDefault: z.boolean().default(true),
  loginMode: AgentLoginModeSchema.default('browser_oauth'),
  oauthProvider: z.string().nullable().default(null),
  oauthMethod: z.string().nullable().default(null),
  status: AgentLoginSessionStatusSchema,
  authUrl: z.string().nullable().default(null),
  deviceCode: z.string().nullable().default(null),
  needsCodeInput: z.boolean().default(false),
  logs: z.array(z.string()).default([]),
  detectedEmail: z.string().nullable().default(null),
  detectedPlan: z.string().nullable().default(null),
  errorMessage: z.string().nullable().default(null),
  startedAt: z.string(),
  endedAt: z.string().nullable().default(null)
});
export type AgentLoginSession = z.infer<typeof AgentLoginSessionSchema>;

export const StartAgentLoginInputSchema = z.object({
  profileId: z.string().nullable().optional(),
  createNewSlot: z.boolean().default(false),
  setAsDefault: z.boolean().default(true),
  loginMode: AgentLoginModeSchema.default('browser_oauth'),
  oauthProvider: z.string().optional(),
  oauthMethod: z.string().optional(),
  forceReauth: z.boolean().default(false),
  labelHint: z.string().optional()
});
export type StartAgentLoginInput = z.infer<typeof StartAgentLoginInputSchema>;

export const SubmitAgentLoginCodeInputSchema = z.object({
  code: z.string().min(1)
});
export type SubmitAgentLoginCodeInput = z.infer<typeof SubmitAgentLoginCodeInputSchema>;

export const AgentAuthModeSchema = z.enum(['oauth', 'api_key', 'provider']);
export type AgentAuthMode = z.infer<typeof AgentAuthModeSchema>;

export const AgentProviderEndpointSchema = z.object({
  id: z.string(),
  name: z.string(),
  baseUrl: z.string(),
  apiKey: z.string().default(''),
  enabled: z.boolean().default(true)
});
export type AgentProviderEndpoint = z.infer<typeof AgentProviderEndpointSchema>;

export const AgentEngineConfigSchema = z.object({
  agentId: AgentIdSchema,
  enabled: z.boolean().default(true),
  showInStatusBar: z.boolean().default(true),
  customCommandPath: z.string().nullable().default(null),
  authMode: AgentAuthModeSchema.default('oauth'),
  apiKey: z.string().default(''),
  hasApiKey: z.boolean().optional(),
  providers: z.array(AgentProviderEndpointSchema).default([]),
  activeProviderId: z.string().nullable().default(null),
  defaultProfileId: z.string().nullable().optional(),
  defaultModel: z.string().nullable().default(null),
  reasoningEffort: ReasoningEffortSchema.default('medium'),
  defaultExecutionMode: ExecutionModeSchema.default('full-auto'),
  preferredTransport: TransportPreferenceSchema.optional(),
  autoAcpFallback: z.boolean().optional()
});
export type AgentEngineConfig = z.infer<typeof AgentEngineConfigSchema>;

export const ProxySettingsSchema = z.object({
  mode: z.enum(['system', 'manual', 'direct']).default('system'),
  proxyUrl: z.string().default('http://127.0.0.1:7897'),
  noProxy: z.string().default('127.0.0.1,localhost')
});
export type ProxySettings = z.infer<typeof ProxySettingsSchema>;

export const QuotaDisplaySettingsSchema = z.object({
  showStatusBar: z.boolean().default(true),
  percentMode: z.enum(['used', 'remaining']).default('used'),
  warnThresholdPercent: z.number().min(10).max(99).default(85),
  smartRecommendation: z.boolean().default(true)
});
export type QuotaDisplaySettings = z.infer<typeof QuotaDisplaySettingsSchema>;

export const PermissionsSettingsSchema = z.object({
  defaultExecutionMode: ExecutionModeSchema.default('full-auto'),
  defaultExecutionModeVersion: z.number().int().default(2),
  requireApprovalOnDestructive: z.boolean().default(true),
  blockedCommandPatterns: z.array(z.string()).default([
    'rm\\s+-rf\\s+/',
    'git\\s+reset\\s+--hard',
    'git\\s+push\\s+--force',
    'format\\s+[a-z]:',
    'del\\s+/[fqs]'
  ])
});
export type PermissionsSettings = z.infer<typeof PermissionsSettingsSchema>;

export const GitWorktreeSettingsSchema = z.object({
  defaultUseWorktree: z.boolean().default(true),
  branchPrefix: z.string().default('task/'),
  worktreesRoot: z.string().default(''),
  autoCleanupOnDone: z.boolean().default(false),
  gitAuthorName: z.string().default(''),
  gitAuthorEmail: z.string().default('')
});
export type GitWorktreeSettings = z.infer<typeof GitWorktreeSettingsSchema>;

export const SavedProjectSchema = z.object({
  id: z.string(),
  name: z.string().min(1),
  repoPath: z.string().min(1),
  defaultPreviewUrl: z.string().default(''),
  defaultAgentId: AgentIdSchema.nullable().default(null)
});
export type SavedProject = z.infer<typeof SavedProjectSchema>;

export const PromptSnippetSchema = z.object({
  id: z.string(),
  trigger: z.string().min(1),
  title: z.string().min(1),
  content: z.string().min(1)
});
export type PromptSnippet = z.infer<typeof PromptSnippetSchema>;

export const SkillSourceSchema = z.enum(['phasor', 'agents', 'claude', 'codex', 'gemini', 'pi', 'opencode', 'codebuddy', 'workbuddy', 'omp', 'grok']);
export type SkillSource = z.infer<typeof SkillSourceSchema>;

export const DiscoveredSkillSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  source: SkillSourceSchema,
  skillFilePath: z.string(),
  dirPath: z.string(),
  enabled: z.boolean().default(true)
});
export type DiscoveredSkill = z.infer<typeof DiscoveredSkillSchema>;

export const CreateSkillInputSchema = z.object({
  slug: z.string().min(1),
  name: z.string().min(1),
  description: z.string().min(1),
  body: z.string().min(1)
});
export type CreateSkillInput = z.infer<typeof CreateSkillInputSchema>;

export const SkillsSettingsSchema = z.object({
  disabledSkillIds: z.array(z.string()).default([]),
  extraSkillDirs: z.array(z.string()).default([])
});
export type SkillsSettings = z.infer<typeof SkillsSettingsSchema>;

export const CustomMcpServerSchema = z.object({
  id: z.string(),
  name: z.string().min(1),
  transport: z.enum(['stdio', 'http']).default('stdio'),
  command: z.string().default(''),
  args: z.array(z.string()).default([]),
  url: z.string().default(''),
  enabled: z.boolean().default(true)
});
export type CustomMcpServer = z.infer<typeof CustomMcpServerSchema>;

export const DiscoveredMcpServerSchema = z.object({
  id: z.string(),
  name: z.string(),
  source: z.enum(['phasor', 'claude', 'antigravity', 'codex', 'gemini', 'opencode', 'codebuddy', 'workbuddy', 'omp', 'grok']),
  transport: z.enum(['stdio', 'http']),
  command: z.string().nullable().default(null),
  args: z.array(z.string()).default([]),
  url: z.string().nullable().default(null),
  envKeys: z.array(z.string()).default([]),
  enabled: z.boolean().default(true),
  configPath: z.string().nullable().default(null)
});
export type DiscoveredMcpServer = z.infer<typeof DiscoveredMcpServerSchema>;

export const McpProbeResultSchema = z.object({
  ok: z.boolean(),
  latencyMs: z.number(),
  serverName: z.string().nullable().default(null),
  serverVersion: z.string().nullable().default(null),
  toolsCount: z.number().default(0),
  toolNames: z.array(z.string()).default([]),
  detail: z.string()
});
export type McpProbeResult = z.infer<typeof McpProbeResultSchema>;

export const McpSettingsSchema = z.object({
  servers: z.array(CustomMcpServerSchema).default([])
});
export type McpSettings = z.infer<typeof McpSettingsSchema>;

export const WebhookEventTypeSchema = z.enum([
  'run.completed',
  'run.failed',
  'approval.requested',
  'quota.exhausted'
]);
export type WebhookEventType = z.infer<typeof WebhookEventTypeSchema>;

export const ChannelWebhookSchema = z.object({
  id: z.string(),
  name: z.string().min(1),
  kind: z.enum(['feishu', 'slack', 'discord', 'generic']).default('feishu'),
  url: z.string().min(1),
  secret: z.string().default(''),
  enabled: z.boolean().default(true),
  events: z.array(WebhookEventTypeSchema).default([
    'run.completed',
    'run.failed',
    'approval.requested',
    'quota.exhausted'
  ])
});
export type ChannelWebhook = z.infer<typeof ChannelWebhookSchema>;

export const ChannelsSettingsSchema = z.object({
  allowLanAccess: z.boolean().default(false),
  requireAccessToken: z.boolean().default(false),
  accessToken: z.string().default(''),
  allowedOrigins: z.array(z.string()).optional(),
  cloudflareNamedToken: z.string().optional(),
  hasCloudflareNamedToken: z.boolean().optional(),
  cloudflarePublicUrl: z.string().optional(),
  autoStartNamedTunnel: z.boolean().optional(),
  webhooks: z.array(ChannelWebhookSchema).default([])
});
export type ChannelsSettings = z.infer<typeof ChannelsSettingsSchema>;

export const LanInterfaceInfoSchema = z.object({
  name: z.string(),
  address: z.string(),
  url: z.string(),
  kind: z.enum(['physical', 'tailscale', 'virtual']),
  recommended: z.boolean()
});
export type LanInterfaceInfo = z.infer<typeof LanInterfaceInfoSchema>;

export const LanAccessInfoSchema = z.object({
  host: z.string(),
  boundHost: z.string().optional(),
  port: z.number(),
  lanUrls: z.array(z.string()),
  lanInterfaces: z.array(LanInterfaceInfoSchema).optional(),
  allowLanAccess: z.boolean(),
  needsRebind: z.boolean().optional(),
  rebindError: z.string().nullable().optional(),
  platform: z.string().optional()
});
export type LanAccessInfo = z.infer<typeof LanAccessInfoSchema>;

export const PairEndpointChannelSchema = z.enum([
  'cloudflare',
  'tailscale',
  'lan',
  'loopback'
]);
export type PairEndpointChannel = z.infer<typeof PairEndpointChannelSchema>;

export const PairEndpointSchema = z.object({
  url: z.string(),
  baseUrl: z.string(),
  mobileDeepLink: z.string().optional(),
  channel: PairEndpointChannelSchema,
  label: z.string(),
  isHttps: z.boolean(),
  recommended: z.boolean()
});
export type PairEndpoint = z.infer<typeof PairEndpointSchema>;

export const PairingCodeInfoSchema = z.object({
  code: z.string(),
  expiresAt: z.string(),
  ttlSec: z.number().int(),
  pairUrls: z.array(z.string()),
  pairEndpoints: z.array(PairEndpointSchema).optional(),
  requireAccessToken: z.boolean()
});
export type PairingCodeInfo = z.infer<typeof PairingCodeInfoSchema>;

export const PairedSessionChannelSchema = z.enum([
  'lan',
  'tailscale',
  'cloudflare',
  'proxy',
  'local'
]);
export type PairedSessionChannel = z.infer<typeof PairedSessionChannelSchema>;

export const PairedSessionSchema = z.object({
  id: z.string(),
  deviceName: z.string(),
  userAgent: z.string().default(''),
  channel: PairedSessionChannelSchema.default('lan'),
  createdAt: z.string(),
  lastSeenAt: z.string(),
  lastIp: z.string().default('')
});
export type PairedSession = z.infer<typeof PairedSessionSchema>;

export const PairExchangeResponseSchema = z.object({
  ok: z.boolean(),
  accessToken: z.string(),
  sessionId: z.string().optional(),
  deviceName: z.string().optional(),
  pairedAt: z.string()
});
export type PairExchangeResponse = z.infer<typeof PairExchangeResponseSchema>;

export const AuthStatusResponseSchema = z.object({
  authenticated: z.boolean(),
  requireAccessToken: z.boolean(),
  allowLanAccess: z.boolean(),
  remoteAccessAvailable: z.boolean().optional(),
  isLoopback: z.boolean(),
  isProxied: z.boolean().optional(),
  sessionId: z.string().nullable().optional(),
  deviceName: z.string().nullable().optional()
});
export type AuthStatusResponse = z.infer<typeof AuthStatusResponseSchema>;

export const WsTicketResponseSchema = z.object({
  ticket: z.string(),
  expiresAt: z.string(),
  ttlSec: z.number().int()
});
export type WsTicketResponse = z.infer<typeof WsTicketResponseSchema>;

export const WslDistroInfoSchema = z.object({
  name: z.string(),
  state: z.string(),
  version: z.string(),
  isDefault: z.boolean()
});
export type WslDistroInfo = z.infer<typeof WslDistroInfoSchema>;

export const SshHostProfileSchema = z.object({
  id: z.string(),
  name: z.string().min(1),
  host: z.string().min(1),
  port: z.number().int().min(1).max(65535).default(22),
  user: z.string().min(1),
  identityFile: z.string().default(''),
  remoteWorkspacePath: z.string().default('~'),
  remoteDaemonPort: z.number().int().min(1).max(65535).default(4318),
  remoteDaemonCommand: z.string().default(''),
  autoBootstrap: z.boolean().default(true),
  enabled: z.boolean().default(true)
});
export type SshHostProfile = z.infer<typeof SshHostProfileSchema>;

export const RuntimeTargetKindSchema = z.enum(['local', 'wsl', 'ssh']);
export type RuntimeTargetKind = z.infer<typeof RuntimeTargetKindSchema>;

export const RuntimeTargetStatusSchema = z.enum([
  'disconnected',
  'connecting',
  'connected',
  'error'
]);
export type RuntimeTargetStatus = z.infer<typeof RuntimeTargetStatusSchema>;

export const RuntimeTargetSchema = z.object({
  id: z.string().min(1),
  kind: RuntimeTargetKindSchema,
  label: z.string().min(1),
  wslDistro: z.string().optional(),
  sshHostId: z.string().optional(),
  host: z.string().optional(),
  port: z.number().int().min(1).max(65535).optional(),
  user: z.string().optional(),
  identityFile: z.string().optional(),
  remoteWorkspacePath: z.string().optional(),
  remotePort: z.number().int().min(1).max(65535).default(4318),
  remoteDaemonCommand: z.string().default(''),
  autoBootstrap: z.boolean().default(true)
});
export type RuntimeTarget = z.infer<typeof RuntimeTargetSchema>;

export const RuntimeTargetConnectionStateSchema = z.object({
  targetId: z.string(),
  kind: RuntimeTargetKindSchema,
  label: z.string(),
  status: RuntimeTargetStatusSchema,
  localUrl: z.string().nullable().default(null),
  remoteUrl: z.string().nullable().default(null),
  localPort: z.number().int().nullable().default(null),
  remotePort: z.number().int().nullable().default(null),
  platform: z.string().nullable().default(null),
  hostname: z.string().nullable().default(null),
  pid: z.number().int().nullable().default(null),
  latencyMs: z.number().nullable().default(null),
  error: z.string().nullable().default(null),
  connectedAt: z.string().nullable().default(null)
});
export type RuntimeTargetConnectionState = z.infer<typeof RuntimeTargetConnectionStateSchema>;

export const RuntimeTargetEntrySchema = z.object({
  target: RuntimeTargetSchema,
  state: RuntimeTargetConnectionStateSchema
});
export type RuntimeTargetEntry = z.infer<typeof RuntimeTargetEntrySchema>;

export const RuntimeTargetListResponseSchema = z.object({
  activeTargetId: z.string().default('local'),
  targets: z.array(RuntimeTargetEntrySchema)
});
export type RuntimeTargetListResponse = z.infer<typeof RuntimeTargetListResponseSchema>;

export const ConnectRuntimeTargetInputSchema = z.object({
  targetId: z.string().min(1),
  autoBootstrap: z.boolean().optional(),
  remotePort: z.number().int().min(1).max(65535).optional(),
  remoteDaemonCommand: z.string().optional()
});
export type ConnectRuntimeTargetInput = z.infer<typeof ConnectRuntimeTargetInputSchema>;

export const RelaySettingsSchema = z.object({
  enabled: z.boolean().default(false),
  relayUrl: z.string().default(''),
  deviceId: z.string().default(''),
  sharedSecret: z.string().default(''),
  hasSharedSecret: z.boolean().optional(),
  e2eeEnabled: z.boolean().default(true)
});
export type RelaySettings = z.infer<typeof RelaySettingsSchema>;

export const RemoteTunnelToolStatusSchema = z.object({
  installed: z.boolean().default(false),
  running: z.boolean().default(false),
  version: z.string().nullable().default(null),
  hostname: z.string().nullable().default(null),
  addresses: z.array(z.string()).default([]),
  accessUrls: z.array(z.string()).default([]),
  detail: z.string().default(''),
  managed: z.boolean().optional(),
  mode: z.enum(['quick', 'named']).optional(),
  publicUrl: z.string().nullable().optional(),
  canInstall: z.boolean().optional(),
  installing: z.boolean().optional(),
  error: z.string().nullable().optional(),
  startedAt: z.string().nullable().optional()
});
export type RemoteTunnelToolStatus = z.infer<typeof RemoteTunnelToolStatusSchema>;

export const RemoteAccessOverviewSchema = z.object({
  tailscale: RemoteTunnelToolStatusSchema,
  tailscaleServe: RemoteTunnelToolStatusSchema.optional(),
  cloudflared: RemoteTunnelToolStatusSchema,
  boundHost: z.string().optional(),
  allowLanAccess: z.boolean().optional(),
  relay: z.object({
    enabled: z.boolean().default(false),
    configured: z.boolean().default(false),
    relayUrl: z.string().default(''),
    deviceId: z.string().default(''),
    e2eeEnabled: z.boolean().default(true),
    status: z.enum(['disabled', 'ready', 'connected', 'error']).default('disabled'),
    detail: z.string().default('')
  })
});
export type RemoteAccessOverview = z.infer<typeof RemoteAccessOverviewSchema>;

export const RemoteSettingsSchema = z.object({
  activeTargetId: z.string().default('local'),
  preferredWslDistro: z.string().nullable().default(null),
  sshHosts: z.array(SshHostProfileSchema).default([]),
  relay: RelaySettingsSchema.default({})
});
export type RemoteSettings = z.infer<typeof RemoteSettingsSchema>;

export const TraceIconPresetSchema = z.enum([
  'porcelain-mono',
  'semantic-soft',
  'vivid-prism',
  'classic-minimal'
]);
export type TraceIconPreset = z.infer<typeof TraceIconPresetSchema>;

export const DelegationHubPresetSchema = z.enum([
  'mobius-ribbon',
  'optical-ribbon',
  'holo-crest',
  'ribbon-halo',
  'prism-crystal',
  'quantum-gyro',
  'aurora-lotus',
  'neural-constellation'
]);
export type DelegationHubPreset = z.infer<typeof DelegationHubPresetSchema>;

export const ChatBubbleStyleSchema = z.enum([
  'porcelain-pill',
  'porcelain-card',
  'editorial-strip',
  'editorial-quote'
]);
export type ChatBubbleStyle = z.infer<typeof ChatBubbleStyleSchema>;

export const ChatTurnNavStyleSchema = z.enum([
  'dot-rail',
  'tick-minimap',
  'numbered-badges',
  'mini-bubbles',
  'off'
]);
export type ChatTurnNavStyle = z.infer<typeof ChatTurnNavStyleSchema>;

export const MultiCursorModeSchema = z.enum(['swarm', 'real']);
export type MultiCursorMode = z.infer<typeof MultiCursorModeSchema>;

export const MultiCursorStageSettingsSchema = z.object({
  enabled: z.boolean().default(false),
  mode: MultiCursorModeSchema.default('swarm'),
  showInProcess: z.boolean().default(true),
  showInBrowserPreview: z.boolean().default(true),
  showInInlinePreview: z.boolean().default(true),
  /** Phase 1 — #1 Optical collaboration links & ephemeral sticky notes */
  opticalLinksAndNotes: z.boolean().default(false),
  /** Phase 1 — #7 Figma-style cursor micro-chat bubbles */
  cursorChatBubbles: z.boolean().default(false),
  /** Phase 1 — #8 Preview optical design redlines & spacing rulers */
  previewRedlines: z.boolean().default(false)
});
export type MultiCursorStageSettings = z.infer<typeof MultiCursorStageSettingsSchema>;

export const ExperimentalLabSettingsSchema = z.object({
  /** Phase 2 — #9 Direct canvas circle/pin markup that summons agent cursors */
  previewMarkupSummon: z.boolean().default(false),
  /** Phase 2 — #2 Preview heatmap trail & 2x action replay */
  previewHeatmapReplay: z.boolean().default(false),
  /** Phase 2 — #10 Parallel universe split-curtain comparison */
  previewSplitCurtain: z.boolean().default(false),
  /** Phase 3 — #11 File tree residual heat radar */
  fileTreeHeatRadar: z.boolean().default(false),
  /** Phase 3 — #3 Code laser scanline & ghost diff pulse */
  codeLaserScanDiff: z.boolean().default(false),
  /** Phase 3 — #5 Optical neural topology particle flow */
  topologySynapseFlow: z.boolean().default(false)
});
export type ExperimentalLabSettings = z.infer<typeof ExperimentalLabSettingsSchema>;

export const GeneralSettingsSchema = z.object({
  surfaceTheme: z.enum(['porcelain', 'frost', 'slate']).default('porcelain'),
  uiDensity: z.enum(['comfortable', 'compact']).default('comfortable'),
  laserIntensity: z.enum(['standard', 'subtle', 'off']).default('standard'),
  traceIconPreset: TraceIconPresetSchema.default('porcelain-mono'),
  delegationHubPreset: z
    .preprocess(
      (v) => (v === 'portal-gate' ? 'mobius-ribbon' : v),
      DelegationHubPresetSchema
    )
    .default('mobius-ribbon'),
  chatBubbleStyle: ChatBubbleStyleSchema.default('porcelain-card'),
  chatTurnNavStyle: ChatTurnNavStyleSchema.default('tick-minimap'),
  desktopNotifications: z.boolean().default(true),
  soundEffects: z.boolean().default(false),
  autoCheckAgentUpdates: z.boolean().default(true),
  launchAtLogin: z.boolean().default(false),
  multiCursorStage: MultiCursorStageSettingsSchema.default({}),
  experimentalLab: ExperimentalLabSettingsSchema.default({})
});
export type GeneralSettings = z.infer<typeof GeneralSettingsSchema>;

export const DanmakuSkinSchema = z.enum([
  'mixed',
  'prism',
  'cyber',
  'aurora',
  'solar',
  'glass',
  'neon',
  'banner',
  'sticker'
]);
export type DanmakuSkin = z.infer<typeof DanmakuSkinSchema>;

export const DanmakuStyleSchema = z.enum(['telemetry', 'witty', 'official', 'custom']);
export type DanmakuStyle = z.infer<typeof DanmakuStyleSchema>;

export const DanmakuScopeSchema = z.enum(['current', 'all']);
export type DanmakuScope = z.infer<typeof DanmakuScopeSchema>;

export const DanmakuModeSchema = z.enum([
  'island',
  'stream',
  'stack',
  'mixed',
  'floating',
  'popup'
]);
export type DanmakuMode = z.infer<typeof DanmakuModeSchema>;

export const ChimePresetSchema = z.enum(['crystal', 'harmonic', 'sonar', 'mute']);
export type ChimePreset = z.infer<typeof ChimePresetSchema>;

export const NotificationSettingsSchema = z.object({
  desktopEnabled: z.boolean().default(true),
  soundEnabled: z.boolean().default(false),
  chimePreset: ChimePresetSchema.default('crystal'),
  notifyOnComplete: z.boolean().default(true),
  notifyOnApproval: z.boolean().default(true),
  notifyOnRateLimit: z.boolean().default(true),
  danmakuEnabled: z.boolean().default(false),
  danmakuScope: DanmakuScopeSchema.default('all'),
  danmakuStyle: DanmakuStyleSchema.default('witty'),
  danmakuCustomPersona: z.string().default(''),
  danmakuSkin: DanmakuSkinSchema.default('prism'),
  danmakuMode: DanmakuModeSchema.default('island'),
  danmakuHeightPercent: z.number().min(15).max(85).default(50),
  interactiveActions: z.boolean().default(true)
});
export type NotificationSettings = z.infer<typeof NotificationSettingsSchema>;

export const AccountsSettingsSchema = z.object({
  autoSwitchOnExhausted: z.boolean().default(false),
  autoSwitchPolicyVersion: z.number().int().default(2),
  waitOnAllExhausted: z.boolean().default(true),
  dismissedAccountIds: z.array(z.string()).default([])
});
export type AccountsSettings = z.infer<typeof AccountsSettingsSchema>;

export const ProviderModelSpecSchema = z.object({
  id: z.string().min(1),
  label: z.string().default(''),
  contextWindow: z.string().default('128k'),
  maxOutput: z.string().default('8k'),
  reasoningEfforts: z.array(z.string()).default([]),
  supportsVision: z.boolean().default(false)
});
export type ProviderModelSpec = z.infer<typeof ProviderModelSpecSchema>;

export const ProviderProtocolSchema = z.enum([
  'anthropic',
  'openai',
  'openai-responses'
]);
export type ProviderProtocol = z.infer<typeof ProviderProtocolSchema>;

export const ProtocolBaseUrlsSchema = z
  .object({
    anthropic: z.string().optional(),
    openai: z.string().optional(),
    'openai-responses': z.string().optional()
  })
  .default({});
export type ProtocolBaseUrls = z.infer<typeof ProtocolBaseUrlsSchema>;

export const UnifiedProviderSchema = z.object({
  id: z.string(),
  presetId: z.string().default('custom'),
  name: z.string().min(1),
  baseUrl: z.string().default(''),
  apiKey: z.string().default(''),
  hasApiKey: z.boolean().optional(),
  protocol: ProviderProtocolSchema.default('anthropic'),
  protocolBaseUrls: ProtocolBaseUrlsSchema.optional(),
  enabled: z.boolean().default(true),
  targetAgents: z.array(AgentIdSchema).default([]),
  models: z.array(ProviderModelSpecSchema).default([]),
  defaultModelId: z.string().default(''),
  smallModelId: z.string().default(''),
  tokenPlanTier: z.string().optional(),
  tokenPlanUnit: z.enum(['requests', 'prompts', 'tokens']).optional(),
  tokenPlanLimit5h: z.number().nullable().optional(),
  tokenPlanLimitWeekly: z.number().nullable().optional(),
  tokenPlanLimitMonthly: z.number().nullable().optional(),
  newApiQuotaCheck: z.boolean().default(false),
  verified: z.boolean().default(false)
});
export type UnifiedProvider = z.infer<typeof UnifiedProviderSchema>;

export function getProviderProtocolUrls(
  provider: Pick<UnifiedProvider, 'protocol' | 'baseUrl' | 'protocolBaseUrls'>
): Partial<Record<ProviderProtocol, string>> {
  const map: Partial<Record<ProviderProtocol, string>> = {};
  const extra = provider.protocolBaseUrls ?? {};
  if (extra.anthropic?.trim()) map.anthropic = extra.anthropic.trim();
  if (extra.openai?.trim()) map.openai = extra.openai.trim();
  if (extra['openai-responses']?.trim()) map['openai-responses'] = extra['openai-responses'].trim();
  if (provider.baseUrl?.trim()) {
    map[provider.protocol] = provider.baseUrl.trim();
  }
  return map;
}

export function resolveProviderEndpointForAgent(
  provider: Pick<UnifiedProvider, 'protocol' | 'baseUrl' | 'protocolBaseUrls'>,
  agentId: AgentId
): { protocol: ProviderProtocol; baseUrl: string } | null {
  if (agentId === 'gemini' || agentId === 'antigravity') {
    return null;
  }
  const urls = getProviderProtocolUrls(provider);
  const pick = (order: ProviderProtocol[]) => {
    for (const proto of order) {
      const url = urls[proto];
      if (url) return { protocol: proto, baseUrl: url };
    }
    return null;
  };
  if (agentId === 'claude') {
    return pick(['anthropic']);
  }
  if (agentId === 'codex') {
    return pick(['openai-responses', 'openai']);
  }
  if (agentId === 'dsh') {
    return pick(['openai', 'anthropic', 'openai-responses']);
  }
  if (agentId === 'codebuddy' || agentId === 'workbuddy' || agentId === 'grok') {
    return pick(['openai', 'openai-responses']);
  }
  return pick([provider.protocol, 'anthropic', 'openai', 'openai-responses']);
}

export const TestProviderInputSchema = z.object({
  providerId: z.string().optional(),
  baseUrl: z.string().min(1),
  apiKey: z.string().default(''),
  protocol: ProviderProtocolSchema.default('anthropic'),
  modelId: z.string().optional()
});
export type TestProviderInput = z.infer<typeof TestProviderInputSchema>;

export const TestProviderResultSchema = z.object({
  ok: z.boolean(),
  latencyMs: z.number(),
  modelUsed: z.string().nullable().default(null),
  detail: z.string()
});
export type TestProviderResult = z.infer<typeof TestProviderResultSchema>;

export const TaskSourcePluginKindSchema = z.enum([
  'github',
  'gitlab',
  'jira',
  'linear',
  'feishu-meego',
  'zentao',
  'tapd',
  'custom'
]);
export type TaskSourcePluginKind = z.infer<typeof TaskSourcePluginKindSchema>;

export const InstalledTaskPluginSchema = z.object({
  id: z.string(),
  kind: TaskSourcePluginKindSchema,
  name: z.string().min(1),
  description: z.string().default(''),
  repoUrl: z.string().default(''),
  version: z.string().default('1.0.0'),
  enabled: z.boolean().default(true),
  config: z.record(z.string(), z.string()).default({}),
  hasToken: z.boolean().optional(),
  lastSyncedAt: z.string().nullable().default(null),
  syncedCount: z.number().default(0)
});
export type InstalledTaskPlugin = z.infer<typeof InstalledTaskPluginSchema>;

export const GitBranchInfoSchema = z.object({
  name: z.string(),
  isCurrent: z.boolean(),
  isRemote: z.boolean(),
  upstream: z.string().nullable().default(null)
});
export type GitBranchInfo = z.infer<typeof GitBranchInfoSchema>;

export const GitCommitInfoSchema = z.object({
  sha: z.string(),
  shortSha: z.string(),
  parents: z.array(z.string()).default([]),
  message: z.string(),
  author: z.string(),
  date: z.string(),
  refs: z.array(z.string()).default([])
});
export type GitCommitInfo = z.infer<typeof GitCommitInfoSchema>;

export const GitChangedFileSchema = z.object({
  path: z.string(),
  status: z.string()
});
export type GitChangedFile = z.infer<typeof GitChangedFileSchema>;

export const GitOverviewSchema = z.object({
  isGitRepo: z.boolean(),
  currentBranch: z.string(),
  upstream: z.string().nullable().default(null),
  ahead: z.number().default(0),
  behind: z.number().default(0),
  changedCount: z.number().default(0),
  branches: z.array(GitBranchInfoSchema).default([]),
  commits: z.array(GitCommitInfoSchema).default([]),
  changedFiles: z.array(z.string()).default([]),
  changedEntries: z.array(GitChangedFileSchema).default([])
});
export type GitOverview = z.infer<typeof GitOverviewSchema>;

export const DaemonLogEntrySchema = z.object({
  id: z.string(),
  timestamp: z.string(),
  level: z.enum(['info', 'warn', 'error']),
  scope: z.string(),
  message: z.string()
});
export type DaemonLogEntry = z.infer<typeof DaemonLogEntrySchema>;

export const SystemDiagnosticsSchema = z.object({
  pid: z.number(),
  uptimeSec: z.number(),
  nodeVersion: z.string(),
  platform: z.string(),
  arch: z.string(),
  dataDir: z.string(),
  stateSizeBytes: z.number(),
  tasksCount: z.number(),
  runsCount: z.number(),
  treesCount: z.number(),
  worktreesCount: z.number(),
  agentsCacheExists: z.boolean(),
  logs: z.array(DaemonLogEntrySchema)
});
export type SystemDiagnostics = z.infer<typeof SystemDiagnosticsSchema>;

export const HeartbeatJobSchema = z.object({
  id: z.string(),
  name: z.string().min(1),
  cron: z.string().min(1),
  enabled: z.boolean().default(true),
  repoPath: z.string().min(1),
  agentId: AgentIdSchema.default('antigravity'),
  prompt: z.string().min(1),
  taskId: z.string().nullable().default(null),
  lastRunAt: z.string().nullable().default(null),
  lastStatus: z.enum(['idle', 'running', 'succeeded', 'failed']).default('idle'),
  lastSummary: z.string().nullable().default(null)
});
export type HeartbeatJob = z.infer<typeof HeartbeatJobSchema>;

export const WorkflowNodeKindSchema = z.enum([
  'agent_step',
  'condition',
  'approval_gate',
  'handover'
]);
export type WorkflowNodeKind = z.infer<typeof WorkflowNodeKindSchema>;

export const WorkflowNodeSchema = z.object({
  id: z.string().min(1),
  kind: WorkflowNodeKindSchema.default('agent_step'),
  label: z.string().min(1),
  agentId: AgentIdSchema.default('simulator'),
  prompt: z.string().default(''),
  conditionExpr: z.string().default(''),
  x: z.number().default(0),
  y: z.number().default(0)
});
export type WorkflowNode = z.infer<typeof WorkflowNodeSchema>;

export const WorkflowEdgeSchema = z.object({
  id: z.string().min(1),
  source: z.string().min(1),
  target: z.string().min(1),
  condition: z.enum(['always', 'on_success', 'on_failure']).default('on_success')
});
export type WorkflowEdge = z.infer<typeof WorkflowEdgeSchema>;

export const WorkflowBudgetLimitSchema = z.object({
  maxRuns: z.number().int().min(1).max(100).default(6),
  maxDurationSec: z.number().int().min(10).max(86400).default(1800),
  maxEstimatedCostUsd: z.number().min(0.01).max(1000).default(5)
});
export type WorkflowBudgetLimit = z.infer<typeof WorkflowBudgetLimitSchema>;

export const WorkflowTemplateSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().default(''),
  nodes: z.array(WorkflowNodeSchema).min(1),
  edges: z.array(WorkflowEdgeSchema).default([]),
  budgetLimit: WorkflowBudgetLimitSchema.default({}),
  builtIn: z.boolean().default(false),
  createdAt: z.string().default(''),
  updatedAt: z.string().default('')
});
export type WorkflowTemplate = z.infer<typeof WorkflowTemplateSchema>;

export const WorkflowNodeExecutionSchema = z.object({
  nodeId: z.string(),
  status: z.enum(['pending', 'running', 'completed', 'failed', 'skipped', 'budget_exceeded']),
  taskId: z.string().nullable().default(null),
  runId: z.string().nullable().default(null),
  outputSummary: z.string().nullable().default(null),
  startedAt: z.string().nullable().default(null),
  finishedAt: z.string().nullable().default(null)
});
export type WorkflowNodeExecution = z.infer<typeof WorkflowNodeExecutionSchema>;

export const WorkflowRunSchema = z.object({
  id: z.string(),
  templateId: z.string(),
  templateName: z.string(),
  repoPath: z.string(),
  topic: z.string().default(''),
  status: z.enum(['running', 'completed', 'failed', 'budget_exceeded', 'canceled']),
  runsUsed: z.number().int().default(0),
  estimatedCostUsd: z.number().default(0),
  budgetReason: z.string().nullable().default(null),
  nodeStates: z.record(z.string(), WorkflowNodeExecutionSchema).default({}),
  startedAt: z.string(),
  finishedAt: z.string().nullable().default(null)
});
export type WorkflowRun = z.infer<typeof WorkflowRunSchema>;

export const BoardAutomationSettingsSchema = z.object({
  autoStartOnRunning: z.boolean().default(true),
  autoReviewOnReview: z.boolean().default(false),
  reviewAgentId: AgentIdSchema.nullable().default(null),
  reviewPrompt: z
    .string()
    .default('请审查当前工作区的代码变更与架构边界，总结改动亮点、潜在风险及验收结论。'),
  pinBlockedFirst: z.boolean().default(true),
  heartbeatJobs: z.array(HeartbeatJobSchema).default([]),
  workflowTemplates: z.array(WorkflowTemplateSchema).default([]),
  columnAgents: z.record(z.string(), AgentIdSchema.nullable()).default({})
});
export type BoardAutomationSettings = z.infer<typeof BoardAutomationSettingsSchema>;

export const OrchestrationSettingsSchema = z.object({
  maxWorkerDepth: z.number().int().min(1).max(6).default(3),
  autoReportToParent: z.boolean().default(true),
  autoWakeCoordinator: z.boolean().default(true),
  autoArchiveCompletedMinutes: z.number().int().min(0).max(120).default(0),
  allowCoordinatorApproveWorker: z.boolean().default(false)
});
export type OrchestrationSettings = z.infer<typeof OrchestrationSettingsSchema>;

export const AgentSkillTargetStatusSchema = z.object({
  id: z.string(),
  agentId: z.string(),
  label: z.string(),
  skillFilePath: z.string(),
  installed: z.boolean(),
  upToDate: z.boolean(),
  detected: z.boolean()
});
export type AgentSkillTargetStatus = z.infer<typeof AgentSkillTargetStatusSchema>;

export const OrchestrationStatusResponseSchema = z.object({
  skillVersion: z.string(),
  targets: z.array(AgentSkillTargetStatusSchema).default([]),
  detectedCount: z.number().int().default(0),
  installedCount: z.number().int().default(0),
  upToDateCount: z.number().int().default(0),
  settings: OrchestrationSettingsSchema
});
export type OrchestrationStatusResponse = z.infer<typeof OrchestrationStatusResponseSchema>;

export const BrowserProfileSchema = z.object({
  id: z.string().min(1).max(48),
  name: z.string().min(1).max(64),
  partition: z.string().min(1).max(96)
});
export type BrowserProfile = z.infer<typeof BrowserProfileSchema>;

export const DEFAULT_BROWSER_PROFILES: BrowserProfile[] = [
  { id: 'default', name: 'Default', partition: 'persist:phasor-default' },
  { id: 'clean', name: 'Clean Sandbox', partition: 'persist:phasor-clean' }
];

export const BrowserSnapshotScopeSchema = z.enum(['viewport', 'full_page', 'subtree']);
export type BrowserSnapshotScope = z.infer<typeof BrowserSnapshotScopeSchema>;

export const BrowserTabSummarySchema = z.object({
  tabId: z.string(),
  taskId: z.string().nullable().default(null),
  owner: z.enum(['user', 'agent']).default('user'),
  profileId: z.string().default('default'),
  url: z.string().default(''),
  title: z.string().default(''),
  active: z.boolean().default(false),
  loading: z.boolean().default(false),
  openerTabId: z.string().nullable().default(null)
});
export type BrowserTabSummary = z.infer<typeof BrowserTabSummarySchema>;

export const BrowserControlOwnerSchema = z.enum([
  'agent',
  'user_requested_handoff',
  'user_taken_over'
]);
export type BrowserControlOwner = z.infer<typeof BrowserControlOwnerSchema>;

export const BrowserControlStateSchema = z.object({
  taskId: z.string(),
  tabId: z.string().nullable().default(null),
  owner: BrowserControlOwnerSchema.default('agent'),
  reason: z.string().nullable().default(null),
  updatedAt: z.string()
});
export type BrowserControlState = z.infer<typeof BrowserControlStateSchema>;

export const BrowserRecipeSummarySchema = z.object({
  name: z.string(),
  description: z.string().default(''),
  filePath: z.string(),
  variables: z.array(z.string()).default([]),
  createdAt: z.string(),
  updatedAt: z.string()
});
export type BrowserRecipeSummary = z.infer<typeof BrowserRecipeSummarySchema>;

export const BrowserSkillSettingsSchema = z.object({
  enabled: z.boolean().default(true),
  allowEval: z.boolean().default(true),
  allowScriptRunner: z.boolean().default(true),
  autoOpenInspector: z.boolean().default(true),
  backgroundTaskTabs: z.boolean().default(true),
  defaultProfileId: z.string().default('default'),
  profiles: z.array(BrowserProfileSchema).default(DEFAULT_BROWSER_PROFILES),
  screenshotRetentionHours: z.number().int().min(1).max(168).default(24)
});
export type BrowserSkillSettings = z.infer<typeof BrowserSkillSettingsSchema>;

export const ComputerUseDriverPreferenceSchema = z.enum([
  'auto',
  'native-rust',
  'powershell-uia',
  'macos-swift',
  'linux-atspi'
]);
export type ComputerUseDriverPreference = z.infer<typeof ComputerUseDriverPreferenceSchema>;

export const ComputerUseLayerSchema = z.enum([
  'L0_cli',
  'L1_browser',
  'L2_accessibility',
  'L3_vision'
]);
export type ComputerUseLayer = z.infer<typeof ComputerUseLayerSchema>;

export const ComputerUseSettingsSchema = z.object({
  enabled: z.boolean().default(false),
  accessMode: z.enum(['denylist', 'allowlist']).default('denylist'),
  allowedProcesses: z.array(z.string()).default([]),
  deniedProcesses: z
    .array(z.string())
    .default(['1password', 'bitwarden', 'keepass', 'keepassxc', 'credentialuibroker']),
  requireApprovalForInput: z.boolean().default(false),
  maxUiTreeNodes: z.number().int().min(50).max(1000).default(250),
  preferredDriver: ComputerUseDriverPreferenceSchema.default('auto'),
  captureAuditFrames: z.boolean().default(true),
  emergencyStopHotkey: z.string().default('CommandOrControl+Shift+X'),
  preferBrowserLayer: z.boolean().default(true)
});
export type ComputerUseSettings = z.infer<typeof ComputerUseSettingsSchema>;

export const ComputerActionAuditRecordSchema = z.object({
  id: z.string(),
  taskId: z.string().nullable().default(null),
  action: z.string(),
  layer: ComputerUseLayerSchema.default('L2_accessibility'),
  hwnd: z.number().int().nullable().default(null),
  processName: z.string().nullable().default(null),
  windowTitle: z.string().nullable().default(null),
  elementRef: z.string().nullable().default(null),
  x: z.number().nullable().default(null),
  y: z.number().nullable().default(null),
  approvedBy: z.enum(['policy', 'user', 'denied']).default('policy'),
  beforeScreenshotUrl: z.string().nullable().default(null),
  afterScreenshotUrl: z.string().nullable().default(null),
  durationMs: z.number().default(0),
  ok: z.boolean().default(true),
  error: z.string().nullable().default(null),
  createdAt: z.string()
});
export type ComputerActionAuditRecord = z.infer<typeof ComputerActionAuditRecordSchema>;

export const MobileDevicePlatformSchema = z.enum(['ios', 'android']);
export type MobileDevicePlatform = z.infer<typeof MobileDevicePlatformSchema>;

export const RegisterMobileDeviceInputSchema = z.object({
  deviceId: z.string().min(1),
  platform: MobileDevicePlatformSchema,
  deviceName: z.string().min(1).default('Mobile Device'),
  pushToken: z.string().default(''),
  appVersion: z.string().default('0.1.0'),
  biometricEnabled: z.boolean().default(false),
  supportsTwoWayAudio: z.boolean().default(true)
});
export type RegisterMobileDeviceInput = z.infer<typeof RegisterMobileDeviceInputSchema>;

export const MobileDeviceRegistrationSchema = RegisterMobileDeviceInputSchema.extend({
  registeredAt: z.string(),
  lastSeenAt: z.string()
});
export type MobileDeviceRegistration = z.infer<typeof MobileDeviceRegistrationSchema>;

export const SandboxDesktopBackendSchema = z.enum(['docker-xvfb', 'xvfb-local', 'none']);
export type SandboxDesktopBackend = z.infer<typeof SandboxDesktopBackendSchema>;

export const SandboxDesktopStatusSchema = z.object({
  backend: SandboxDesktopBackendSchema.default('none'),
  dockerAvailable: z.boolean().default(false),
  running: z.boolean().default(false),
  containerName: z.string().default('phasor-sandbox-desktop'),
  imageName: z.string().default('phasor-sandbox-desktop:latest'),
  display: z.string().default(':99'),
  vncPort: z.number().int().default(5900),
  noVncPort: z.number().int().default(6080),
  previewUrl: z.string().nullable().default(null),
  startedAt: z.string().nullable().default(null),
  detail: z.string().default('')
});
export type SandboxDesktopStatus = z.infer<typeof SandboxDesktopStatusSchema>;

export const TerminalHostStatusSchema = z.object({
  mode: z.enum(['rust-host', 'node-direct']).default('node-direct'),
  nativeBinaryAvailable: z.boolean().default(false),
  hostPid: z.number().int().nullable().default(null),
  activeSessions: z.number().int().default(0)
});
export type TerminalHostStatus = z.infer<typeof TerminalHostStatusSchema>;

export const BuiltinSkillIdSchema = z.enum([
  'phasor-workbench',
  'phasor-orchestration',
  'phasor-browser',
  'phasor-computer'
]);
export type BuiltinSkillId = z.infer<typeof BuiltinSkillIdSchema>;

export const BuiltinSkillSummarySchema = z.object({
  id: BuiltinSkillIdSchema,
  version: z.string(),
  enabled: z.boolean(),
  availableOnPlatform: z.boolean().default(true),
  detectedCount: z.number().int().default(0),
  installedCount: z.number().int().default(0),
  upToDateCount: z.number().int().default(0),
  targets: z.array(AgentSkillTargetStatusSchema).default([])
});
export type BuiltinSkillSummary = z.infer<typeof BuiltinSkillSummarySchema>;

export const BuiltinSkillsStatusResponseSchema = z.object({
  skills: z.array(BuiltinSkillSummarySchema).default([]),
  browserBridgeConnected: z.boolean().default(false),
  computerEmergencyStopped: z.boolean().default(false),
  orchestration: OrchestrationSettingsSchema,
  browserSkill: BrowserSkillSettingsSchema,
  computerUse: ComputerUseSettingsSchema
});
export type BuiltinSkillsStatusResponse = z.infer<typeof BuiltinSkillsStatusResponseSchema>;

export const ResourceMonitorSettingsSchema = z.object({
  enabled: z.boolean().default(true),
  showStatusBar: z.boolean().default(true),
  sampleIntervalMs: z.number().int().min(1000).max(15000).default(2500),
  cpuWarnPercent: z.number().min(50).max(99).default(85),
  memoryWarnPercent: z.number().min(50).max(99).default(85),
  diskWarnPercent: z.number().min(60).max(99).default(90),
  enableNativeCollector: z.boolean().default(true)
});
export type ResourceMonitorSettings = z.infer<typeof ResourceMonitorSettingsSchema>;

export const ProcessResourceSampleSchema = z.object({
  pid: z.number().int(),
  parentPid: z.number().int().nullable().default(null),
  name: z.string(),
  cpuPercent: z.number().default(0),
  memoryBytes: z.number().default(0),
  command: z.string().default(''),
  taskId: z.string().nullable().default(null),
  runId: z.string().nullable().default(null),
  agentId: z.string().nullable().default(null),
  killable: z.boolean().default(false)
});
export type ProcessResourceSample = z.infer<typeof ProcessResourceSampleSchema>;

export const TaskResourceUsageSchema = z.object({
  taskId: z.string(),
  taskTitle: z.string(),
  agentId: z.string().nullable().default(null),
  rootPids: z.array(z.number().int()).default([]),
  processCount: z.number().int().default(0),
  cpuPercent: z.number().default(0),
  memoryBytes: z.number().default(0)
});
export type TaskResourceUsage = z.infer<typeof TaskResourceUsageSchema>;

export const ResourceHistoryPointSchema = z.object({
  timestamp: z.string(),
  cpuPercent: z.number().default(0),
  memoryPercent: z.number().default(0),
  memoryUsedBytes: z.number().default(0),
  activeProcessCount: z.number().int().default(0)
});
export type ResourceHistoryPoint = z.infer<typeof ResourceHistoryPointSchema>;

export const ResourceAlertSchema = z.object({
  level: z.enum(['warning', 'critical']),
  kind: z.enum(['cpu', 'memory', 'disk', 'task']),
  message: z.string(),
  taskId: z.string().optional()
});
export type ResourceAlert = z.infer<typeof ResourceAlertSchema>;

export const ResourceSnapshotSchema = z.object({
  timestamp: z.string(),
  collector: z.enum(['rust-native', 'node-fallback']).default('node-fallback'),
  platform: z.string(),
  cpuCores: z.number().int().default(1),
  cpuPercent: z.number().default(0),
  loadAvg: z.array(z.number()).default([]),
  memoryTotalBytes: z.number().default(0),
  memoryUsedBytes: z.number().default(0),
  memoryPercent: z.number().default(0),
  diskPath: z.string().default(''),
  diskTotalBytes: z.number().default(0),
  diskFreeBytes: z.number().default(0),
  diskUsedPercent: z.number().default(0),
  daemonPid: z.number().int().default(0),
  daemonCpuPercent: z.number().default(0),
  daemonMemoryBytes: z.number().default(0),
  tasks: z.array(TaskResourceUsageSchema).default([]),
  topProcesses: z.array(ProcessResourceSampleSchema).default([]),
  alerts: z.array(ResourceAlertSchema).default([]),
  history: z.array(ResourceHistoryPointSchema).default([])
});
export type ResourceSnapshot = z.infer<typeof ResourceSnapshotSchema>;

export const VoiceSttEngineSchema = z.enum([
  'browser-speech',
  'provider-api',
  'custom-openai',
  'local-whisper'
]);
export type VoiceSttEngine = z.infer<typeof VoiceSttEngineSchema>;

export const VoiceTtsEngineSchema = z.enum(['off', 'browser-tts']);
export type VoiceTtsEngine = z.infer<typeof VoiceTtsEngineSchema>;

export const VoiceSettingsSchema = z.object({
  enabled: z.boolean().default(true),
  sttEngine: VoiceSttEngineSchema.default('browser-speech'),
  sttProviderId: z.string().nullable().default(null),
  sttModel: z.string().default('whisper-1'),
  sttLanguage: z.string().default('zh-CN'),
  customSttUrl: z.string().default(''),
  customSttApiKey: z.string().default(''),
  hasCustomSttApiKey: z.boolean().optional(),
  localWhisperUrl: z.string().default('http://127.0.0.1:8178/inference'),
  localWhisperCmd: z.string().default(''),
  localWhisperModelPath: z.string().default(''),
  vadEnabled: z.boolean().default(true),
  vadSilenceMs: z.number().int().min(500).max(5000).default(1400),
  globalHotkeyEnabled: z.boolean().default(false),
  pushToTalkKey: z.string().default('Alt+Space'),
  autoSubmitAfterVoice: z.boolean().default(false),
  hotwords: z
    .array(z.string())
    .default([
      'Phasor',
      'Worktree',
      'ACP',
      'Claude Code',
      'Codex',
      'Antigravity',
      'TypeScript',
      'Vitest'
    ]),
  autoProjectHotwords: z.boolean().default(true),
  ttsEngine: VoiceTtsEngineSchema.default('off'),
  ttsVoice: z.string().default(''),
  ttsRate: z.number().min(0.6).max(1.8).default(1.05),
  announceOnComplete: z.boolean().default(false),
  announceOnApproval: z.boolean().default(false),
  announceOnFailure: z.boolean().default(false)
});
export type VoiceSettings = z.infer<typeof VoiceSettingsSchema>;

export const VoiceTranscribeInputSchema = z.object({
  audioBase64: z.string().min(1),
  mimeType: z.string().default('audio/webm'),
  language: z.string().optional(),
  taskId: z.string().optional(),
  extraHotwords: z.array(z.string()).default([])
});
export type VoiceTranscribeInput = z.infer<typeof VoiceTranscribeInputSchema>;

export const VoiceTranscribeResultSchema = z.object({
  text: z.string(),
  rawText: z.string(),
  engine: z.string(),
  durationMs: z.number().default(0),
  appliedHotwords: z.array(z.string()).default([])
});
export type VoiceTranscribeResult = z.infer<typeof VoiceTranscribeResultSchema>;

export const VoiceCorrectInputSchema = z.object({
  text: z.string(),
  taskId: z.string().optional(),
  extraHotwords: z.array(z.string()).default([])
});
export type VoiceCorrectInput = z.infer<typeof VoiceCorrectInputSchema>;

export const VoiceCorrectResultSchema = z.object({
  text: z.string(),
  rawText: z.string(),
  appliedHotwords: z.array(z.string()).default([])
});
export type VoiceCorrectResult = z.infer<typeof VoiceCorrectResultSchema>;

export const VoiceStatusResponseSchema = z.object({
  enabled: z.boolean(),
  sttEngine: VoiceSttEngineSchema,
  providerConfigured: z.boolean(),
  localWhisperAvailable: z.boolean().optional(),
  localWhisperDetail: z.string().optional(),
  activeHotwordCount: z.number().int().default(0),
  sampleHotwords: z.array(z.string()).default([])
});
export type VoiceStatusResponse = z.infer<typeof VoiceStatusResponseSchema>;

export const WebSearchProviderSchema = z.enum([
  'auto',
  'bing',
  'duckduckgo',
  'tavily',
  'bocha',
  'brave',
  'searxng'
]);
export type WebSearchProvider = z.infer<typeof WebSearchProviderSchema>;

export const WebSearchSettingsSchema = z.object({
  enabled: z.boolean().default(true),
  provider: WebSearchProviderSchema.default('auto'),
  maxResults: z.number().int().min(1).max(20).default(6),
  timeoutSec: z.number().int().min(3).max(60).default(15),
  enableWebFetch: z.boolean().default(true),
  maxFetchChars: z.number().int().min(1000).max(50000).default(16000),
  tavilyApiKey: z.string().default(''),
  hasTavilyApiKey: z.boolean().optional(),
  bochaApiKey: z.string().default(''),
  hasBochaApiKey: z.boolean().optional(),
  braveApiKey: z.string().default(''),
  hasBraveApiKey: z.boolean().optional(),
  searxngBaseUrl: z.string().default('')
});
export type WebSearchSettings = z.infer<typeof WebSearchSettingsSchema>;

export const WebSearchResultItemSchema = z.object({
  title: z.string(),
  url: z.string(),
  snippet: z.string().default(''),
  source: z.string().optional(),
  publishedAt: z.string().optional()
});
export type WebSearchResultItem = z.infer<typeof WebSearchResultItemSchema>;

export const WebSearchResponseSchema = z.object({
  ok: z.boolean(),
  query: z.string(),
  providerUsed: z.string(),
  latencyMs: z.number(),
  answer: z.string().optional(),
  results: z.array(WebSearchResultItemSchema).default([]),
  error: z.string().optional()
});
export type WebSearchResponse = z.infer<typeof WebSearchResponseSchema>;

export const WebFetchResponseSchema = z.object({
  ok: z.boolean(),
  url: z.string(),
  finalUrl: z.string().optional(),
  title: z.string().optional(),
  contentType: z.string().optional(),
  content: z.string().default(''),
  truncated: z.boolean().default(false),
  latencyMs: z.number(),
  error: z.string().optional()
});
export type WebFetchResponse = z.infer<typeof WebFetchResponseSchema>;

export const PhasorSettingsSchema = z.object({
  engines: z.record(z.string(), AgentEngineConfigSchema).default({}),
  customAcpAgents: z.array(CustomAcpAgentConfigSchema).default([]),
  proxy: ProxySettingsSchema.default({}),
  quotaDisplay: QuotaDisplaySettingsSchema.default({}),
  accounts: AccountsSettingsSchema.default({}),
  providers: z.array(UnifiedProviderSchema).default([]),
  notifications: NotificationSettingsSchema.default({}),
  taskPlugins: z.array(InstalledTaskPluginSchema).default([]),
  permissions: PermissionsSettingsSchema.default({}),
  git: GitWorktreeSettingsSchema.default({}),
  projects: z.array(SavedProjectSchema).default([]),
  snippets: z.array(PromptSnippetSchema).default([]),
  skills: SkillsSettingsSchema.default({}),
  mcp: McpSettingsSchema.default({}),
  channels: ChannelsSettingsSchema.default({}),
  remote: RemoteSettingsSchema.default({}),
  board: BoardAutomationSettingsSchema.default({}),
  orchestration: OrchestrationSettingsSchema.default({}),
  browserSkill: BrowserSkillSettingsSchema.default({}),
  computerUse: ComputerUseSettingsSchema.default({}),
  webSearch: WebSearchSettingsSchema.default({}),
  resources: ResourceMonitorSettingsSchema.default({}),
  voice: VoiceSettingsSchema.default({}),
  general: GeneralSettingsSchema.default({}),
  bot: z.lazy(() => BotSettingsSchema).default({})
});
export type PhasorSettings = z.infer<typeof PhasorSettingsSchema>;

export const AllowedToolRuleSchema = z.object({
  scopeKey: z.string(),
  taskId: z.string(),
  taskTitle: z.string(),
  agentId: AgentIdSchema,
  toolName: z.string()
});
export type AllowedToolRule = z.infer<typeof AllowedToolRuleSchema>;

export const WorktreeInfoSchema = z.object({
  taskId: z.string(),
  taskTitle: z.string(),
  taskStatus: TaskStatusSchema,
  repoPath: z.string(),
  branchName: z.string(),
  worktreePath: z.string(),
  isolated: z.boolean(),
  exists: z.boolean(),
  changedFilesCount: z.number()
});
export type WorktreeInfo = z.infer<typeof WorktreeInfoSchema>;

export const GitCommitInputSchema = z.object({
  message: z.string().min(1)
});
export type GitCommitInput = z.infer<typeof GitCommitInputSchema>;

export const UpsertSpecialistInputSchema = z.object({
  id: z.string().optional(),
  handle: z.string().min(1),
  nameZh: z.string().min(1),
  nameEn: z.string().min(1),
  descZh: z.string().default(''),
  descEn: z.string().default(''),
  preferredAgentId: AgentIdSchema,
  preferredModel: z.string().nullable().default(null),
  systemInstruction: z.string().min(1)
});
export type UpsertSpecialistInput = z.infer<typeof UpsertSpecialistInputSchema>;

export const DiffResponseSchema = z.object({
  taskId: z.string(),
  branchName: z.string(),
  worktreePath: z.string(),
  stat: z.string(),
  diff: z.string(),
  changedFiles: z.array(z.string())
});
export type DiffResponse = z.infer<typeof DiffResponseSchema>;

export const DirectoryRootItemSchema = z.object({
  label: z.string(),
  path: z.string(),
  kind: z.enum(['drive', 'home', 'desktop', 'documents', 'project'])
});
export type DirectoryRootItem = z.infer<typeof DirectoryRootItemSchema>;

export const DirectoryEntryItemSchema = z.object({
  name: z.string(),
  path: z.string(),
  isGitRepo: z.boolean()
});
export type DirectoryEntryItem = z.infer<typeof DirectoryEntryItemSchema>;

export const DirectoryListingResponseSchema = z.object({
  currentPath: z.string(),
  parentPath: z.string().nullable(),
  isGitRepo: z.boolean(),
  roots: z.array(DirectoryRootItemSchema),
  directories: z.array(DirectoryEntryItemSchema)
});
export type DirectoryListingResponse = z.infer<typeof DirectoryListingResponseSchema>;

export const PickFolderResponseSchema = z.object({
  path: z.string().nullable(),
  canceled: z.boolean(),
  supported: z.boolean()
});
export type PickFolderResponse = z.infer<typeof PickFolderResponseSchema>;

export const CanvasAccentSchema = z.enum(['slate', 'violet', 'sage', 'sky', 'amber', 'rose']);
export type CanvasAccent = z.infer<typeof CanvasAccentSchema>;

export const CanvasLayoutPresetSchema = z.enum(['grid-2x2', 'columns-2', 'grid-3col']);
export type CanvasLayoutPreset = z.infer<typeof CanvasLayoutPresetSchema>;

export const CanvasWindowLayoutSchema = z.object({
  taskId: z.string(),
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
  accent: CanvasAccentSchema.default('slate'),
  minimized: z.boolean().default(false),
  zIndex: z.number().default(1)
});
export type CanvasWindowLayout = z.infer<typeof CanvasWindowLayoutSchema>;

export const WsEventSchema = z.discriminatedUnion('event', [
  z.object({
    event: z.literal('task.updated'),
    payload: TaskSchema
  }),
  z.object({
    event: z.literal('task.deleted'),
    payload: z.object({ id: z.string() })
  }),
  z.object({
    event: z.literal('run.updated'),
    payload: RunSchema
  }),
  z.object({
    event: z.literal('node.appended'),
    payload: EventNodeSchema
  }),
  z.object({
    event: z.literal('node.delta'),
    payload: z.object({
      taskId: z.string(),
      runId: z.string(),
      nodeId: z.string(),
      delta: z.string(),
      done: z.boolean().optional()
    })
  }),
  z.object({
    event: z.literal('approval.requested'),
    payload: ApprovalRequestSchema
  }),
  z.object({
    event: z.literal('approval.resolved'),
    payload: ApprovalRequestSchema
  }),
  z.object({
    event: z.literal('question.requested'),
    payload: UserQuestionRequestSchema
  }),
  z.object({
    event: z.literal('question.resolved'),
    payload: UserQuestionRequestSchema
  }),
  z.object({
    event: z.literal('artifact.recorded'),
    payload: ArtifactSchema
  }),
  z.object({
    event: z.literal('quota.updated'),
    payload: QuotaProfileSchema
  }),
  z.object({
    event: z.literal('quota.deleted'),
    payload: z.object({ id: z.string() })
  }),
  z.object({
    event: z.literal('agents.updated'),
    payload: z.array(AgentDetectionSchema)
  }),
  z.object({
    event: z.literal('agent.install.updated'),
    payload: AgentInstallJobSchema
  }),
  z.object({
    event: z.literal('agent.login.updated'),
    payload: AgentLoginSessionSchema
  }),
  z.object({
    event: z.literal('bot.status'),
    payload: z.lazy(() => BotRuntimeStatusSchema)
  }),
  z.object({
    event: z.literal('bot.message'),
    payload: z.lazy(() => BotMessageSchema)
  }),
  z.object({
    event: z.literal('bot.delta'),
    payload: z.object({
      messageId: z.string(),
      delta: z.string(),
      channel: z.enum(['message', 'thought']).optional(),
      done: z.boolean().optional(),
      channelKind: z.enum(['direct', 'group']).optional(),
      channelId: z.string().optional(),
      senderBotId: z.string().nullable().optional()
    })
  }),
  z.object({
    event: z.literal('bot.trace'),
    payload: z.object({
      messageId: z.string(),
      step: z.lazy(() => BotMessageTraceStepSchema),
      channelKind: z.enum(['direct', 'group']).optional(),
      channelId: z.string().optional(),
      senderBotId: z.string().nullable().optional()
    })
  }),
  z.object({
    event: z.literal('bot.cleared'),
    payload: z.object({
      ok: z.boolean(),
      channelKind: z.enum(['direct', 'group']).optional(),
      channelId: z.string().optional()
    })
  }),
  z.object({
    event: z.literal('bot.profile.updated'),
    payload: z.lazy(() => BotProfileSchema)
  }),
  z.object({
    event: z.literal('bot.profile.deleted'),
    payload: z.object({ id: z.string() })
  }),
  z.object({
    event: z.literal('bot.group.updated'),
    payload: z.lazy(() => BotGroupSchema)
  }),
  z.object({
    event: z.literal('bot.group.deleted'),
    payload: z.object({ id: z.string() })
  }),
  z.object({
    event: z.literal('bot.item.updated'),
    payload: z.lazy(() => BotWorkItemSchema)
  }),
  z.object({
    event: z.literal('bot.job.updated'),
    payload: z.lazy(() => BotJobSchema)
  }),
  z.object({
    event: z.literal('bot.run.updated'),
    payload: z.lazy(() => BotRunSchema)
  }),
  z.object({
    event: z.literal('bot.inbox.updated'),
    payload: z.lazy(() => BotInboxItemSchema)
  }),
  z.object({
    event: z.literal('bot.trigger.updated'),
    payload: z.lazy(() => BotTriggerSchema)
  }),
  z.object({
    event: z.literal('bot.event.received'),
    payload: z.lazy(() => BotInboundEventSchema)
  }),
  z.object({
    event: z.literal('settings.updated'),
    payload: PhasorSettingsSchema
  }),
  z.object({
    event: z.literal('resource.updated'),
    payload: ResourceSnapshotSchema
  }),
  z.object({
    event: z.literal('computer.action'),
    payload: ComputerActionAuditRecordSchema
  }),
  z.object({
    event: z.literal('browser.control_changed'),
    payload: BrowserControlStateSchema
  })
]);
export type WsEvent = z.infer<typeof WsEventSchema>;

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
  'mention_or_default',
  'coordinator',
  'parallel_broadcast',
  'ordered_pipeline'
]);
export type BotGroupTurnPolicy = z.infer<typeof BotGroupTurnPolicySchema>;

export const BotGroupSchema = z.object({
  id: z.string(),
  name: z.string().min(1),
  description: z.string().default(''),
  memberBotIds: z.array(z.string()).min(1),
  defaultReplyBotId: z.string().nullable().default(null),
  turnPolicy: BotGroupTurnPolicySchema.default('coordinator'),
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
  maxBotHops: z.number().int().min(0).max(6).optional(),
  boundProjectPath: z.string().nullable().optional(),
  systemPrompt: z.string().optional(),
  autoSynthesize: z.boolean().optional(),
  archived: z.boolean().optional()
});
export type UpdateBotGroupInput = z.infer<typeof UpdateBotGroupInputSchema>;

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

export const BotInboxItemStatusSchema = z.enum([
  'pending',
  'resolved',
  'dismissed',
  'expired'
]);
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
  defaultReplyBotId: z.string().nullable().optional()
});
export type BotChatInput = z.infer<typeof BotChatInputSchema>;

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

export const SubagentTraceStepKindSchema = z.enum([
  'thought',
  'read',
  'edit',
  'command',
  'search',
  'tool',
  'message'
]);
export type SubagentTraceStepKind = z.infer<typeof SubagentTraceStepKindSchema>;

export const SubagentTraceStepSchema = z.object({
  id: z.string(),
  kind: SubagentTraceStepKindSchema,
  title: z.string(),
  detail: z.string().default(''),
  filePath: z.string().nullable().default(null),
  toolName: z.string().nullable().default(null),
  status: z.enum(['running', 'done', 'error']).default('done'),
  createdAt: z.string().nullable().default(null)
});
export type SubagentTraceStep = z.infer<typeof SubagentTraceStepSchema>;

export const SubagentTraceEntrySchema = z.object({
  conversationId: z.string(),
  role: z.string(),
  typeName: z.string().default(''),
  state: z.enum(['running', 'completed']).default('completed'),
  model: z.string().nullable().default(null),
  inputTokens: z.number().nullable().default(null),
  outputTokens: z.number().nullable().default(null),
  steps: z.array(SubagentTraceStepSchema).default([])
});
export type SubagentTraceEntry = z.infer<typeof SubagentTraceEntrySchema>;

export const TaskSubagentTracesResponseSchema = z.object({
  taskId: z.string(),
  traces: z.array(SubagentTraceEntrySchema).default([])
});
export type TaskSubagentTracesResponse = z.infer<typeof TaskSubagentTracesResponseSchema>;

export const UsageTimeRangeSchema = z.enum(['today', '7d', '30d', 'all']);
export type UsageTimeRange = z.infer<typeof UsageTimeRangeSchema>;

export const UsageAnalyticsSummarySchema = z.object({
  totalRuns: z.number().default(0),
  completedRuns: z.number().default(0),
  failedRuns: z.number().default(0),
  rateLimitedRuns: z.number().default(0),
  cancelledRuns: z.number().default(0),
  runningRuns: z.number().default(0),
  successRate: z.number().default(0),
  totalInputTokens: z.number().default(0),
  totalOutputTokens: z.number().default(0),
  totalTokens: z.number().default(0),
  runsWithTokenTelemetry: z.number().default(0),
  estimatedCostUsd: z.number().default(0),
  estimatedCostCny: z.number().default(0),
  totalDurationMs: z.number().default(0),
  avgDurationMs: z.number().default(0),
  avgContextUsagePercent: z.number().nullable().default(null),
  activeTasksCount: z.number().default(0),
  activeSessionsCount: z.number().default(0),
  artifactsCount: z.number().default(0),
  delegatedRunsCount: z.number().default(0),
  pipelineDelegationsCount: z.number().default(0),
  parallelDelegationsCount: z.number().default(0),
  workerSubTopicsCount: z.number().default(0),
  isolatedWorktreeWorkersCount: z.number().default(0)
});
export type UsageAnalyticsSummary = z.infer<typeof UsageAnalyticsSummarySchema>;

export const UsageDailyPointSchema = z.object({
  date: z.string(),
  runs: z.number().default(0),
  completedRuns: z.number().default(0),
  failedRuns: z.number().default(0),
  inputTokens: z.number().default(0),
  outputTokens: z.number().default(0),
  totalTokens: z.number().default(0),
  estimatedCostUsd: z.number().default(0),
  durationMs: z.number().default(0)
});
export type UsageDailyPoint = z.infer<typeof UsageDailyPointSchema>;

export const UsageHeatmapCellSchema = z.object({
  date: z.string(),
  runs: z.number().default(0),
  totalTokens: z.number().default(0),
  level: z.number().int().min(0).max(4).default(0)
});
export type UsageHeatmapCell = z.infer<typeof UsageHeatmapCellSchema>;

export const UsageAgentBreakdownSchema = z.object({
  agentId: z.string(),
  runs: z.number().default(0),
  completedRuns: z.number().default(0),
  failedRuns: z.number().default(0),
  rateLimitedRuns: z.number().default(0),
  successRate: z.number().default(0),
  inputTokens: z.number().default(0),
  outputTokens: z.number().default(0),
  totalTokens: z.number().default(0),
  estimatedCostUsd: z.number().default(0),
  totalDurationMs: z.number().default(0),
  avgDurationMs: z.number().default(0)
});
export type UsageAgentBreakdown = z.infer<typeof UsageAgentBreakdownSchema>;

export const UsageModelBreakdownSchema = z.object({
  model: z.string(),
  agentId: z.string(),
  sourceLabel: z.string(),
  isProvider: z.boolean().default(false),
  runs: z.number().default(0),
  inputTokens: z.number().default(0),
  outputTokens: z.number().default(0),
  totalTokens: z.number().default(0),
  estimatedCostUsd: z.number().default(0),
  avgDurationMs: z.number().default(0)
});
export type UsageModelBreakdown = z.infer<typeof UsageModelBreakdownSchema>;

export const UsageRepoBreakdownSchema = z.object({
  repoPath: z.string(),
  repoName: z.string(),
  tasksCount: z.number().default(0),
  runs: z.number().default(0),
  totalTokens: z.number().default(0),
  estimatedCostUsd: z.number().default(0),
  artifactsCount: z.number().default(0)
});
export type UsageRepoBreakdown = z.infer<typeof UsageRepoBreakdownSchema>;

export const UsageToolKindBreakdownSchema = z.object({
  kind: z.string(),
  count: z.number().default(0)
});
export type UsageToolKindBreakdown = z.infer<typeof UsageToolKindBreakdownSchema>;

export const UsageTransportBreakdownSchema = z.object({
  transport: z.string(),
  runs: z.number().default(0)
});
export type UsageTransportBreakdown = z.infer<typeof UsageTransportBreakdownSchema>;

export const UsageAnalyticsResponseSchema = z.object({
  range: UsageTimeRangeSchema,
  generatedAt: z.string(),
  exchangeRateUsdToCny: z.number().default(7.25),
  availableAgents: z.array(z.string()).default([]),
  availableRepos: z
    .array(z.object({ repoPath: z.string(), repoName: z.string() }))
    .default([]),
  summary: UsageAnalyticsSummarySchema,
  daily: z.array(UsageDailyPointSchema).default([]),
  heatmap: z.array(UsageHeatmapCellSchema).default([]),
  byAgent: z.array(UsageAgentBreakdownSchema).default([]),
  byModel: z.array(UsageModelBreakdownSchema).default([]),
  byRepo: z.array(UsageRepoBreakdownSchema).default([]),
  byToolKind: z.array(UsageToolKindBreakdownSchema).default([]),
  byTransport: z.array(UsageTransportBreakdownSchema).default([])
});
export type UsageAnalyticsResponse = z.infer<typeof UsageAnalyticsResponseSchema>;

export * from './defaults.js';
