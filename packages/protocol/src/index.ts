import { z } from 'zod';
import {
  BotGroupPresenceSchema,
  BotGroupSchema,
  BotInboundEventSchema,
  BotInboxItemSchema,
  BotJobSchema,
  BotMessageSchema,
  BotMessageTraceStepSchema,
  BotProfileSchema,
  BotRunSchema,
  BotRuntimeStatusSchema,
  BotSettingsSchema,
  BotTriggerSchema,
  BotWorkItemSchema
} from './bot.js';
import { CanvasPipelineEdgeSchema } from './canvas.js';
import { MiniHudSettingsSchema } from './mini-hud.js';
import { PluginRegistrySourceSchema, StoredPluginStateSchema } from './plugins.js';
import {
  AcpProtocolModeSchema,
  ActiveTurnBehaviorSchema,
  AgentCapabilitiesSchema,
  type AgentId,
  AgentIdSchema,
  ExecutionModeSchema,
  GroupBanterModeSchema,
  GroupDepthModeSchema,
  GroupMessageReactionSchema,
  GroupReplyQuoteSchema,
  GroupRoundModeSchema,
  GroupTurnRoleSchema,
  ReasoningEffortSchema,
  TaskStatusSchema,
  TransportKindSchema,
  TransportPreferenceSchema
} from './primitives.js';

export * from './analytics.js';
export * from './bot.js';
export * from './canvas.js';
export * from './defaults.js';
export * from './mini-hud.js';
export * from './plugins.js';
export * from './primitives.js';
export * from './slash-commands.js';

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
    {
      id: 'lite',
      labelZh: 'Lite 档位',
      labelEn: 'Lite',
      unit: 'prompts',
      limit5h: 120,
      limitWeekly: 600,
      limitMonthly: null,
      descZh: '轻度编程套餐（支持官方实时查询）',
      descEn: 'Light coding tier (live API supported)'
    },
    {
      id: 'pro',
      labelZh: 'Pro 档位',
      labelEn: 'Pro',
      unit: 'prompts',
      limit5h: 600,
      limitWeekly: 3000,
      limitMonthly: null,
      descZh: '主力编程套餐（支持官方实时查询）',
      descEn: 'Standard coding tier (live API supported)'
    },
    {
      id: 'max',
      labelZh: 'Max 档位',
      labelEn: 'Max',
      unit: 'prompts',
      limit5h: 2400,
      limitWeekly: 12000,
      limitMonthly: null,
      descZh: '高强度编程套餐（支持官方实时查询）',
      descEn: 'Heavy coding tier (live API supported)'
    },
    {
      id: 'custom',
      labelZh: '自定义档位',
      labelEn: 'Custom',
      unit: 'prompts',
      limit5h: null,
      limitWeekly: null,
      limitMonthly: null
    }
  ],
  'zhipu-glm': [
    {
      id: 'lite',
      labelZh: 'Lite 档位',
      labelEn: 'Lite',
      unit: 'prompts',
      limit5h: 120,
      limitWeekly: 600,
      limitMonthly: null,
      descZh: '智谱 Coding Lite（支持官方实时查询）',
      descEn: 'Zhipu Coding Lite (live API supported)'
    },
    {
      id: 'pro',
      labelZh: 'Pro 档位',
      labelEn: 'Pro',
      unit: 'prompts',
      limit5h: 600,
      limitWeekly: 3000,
      limitMonthly: null,
      descZh: '智谱 Coding Pro（支持官方实时查询）',
      descEn: 'Zhipu Coding Pro (live API supported)'
    },
    {
      id: 'max',
      labelZh: 'Max 档位',
      labelEn: 'Max',
      unit: 'prompts',
      limit5h: 2400,
      limitWeekly: 12000,
      limitMonthly: null,
      descZh: '智谱 Coding Max（支持官方实时查询）',
      descEn: 'Zhipu Coding Max (live API supported)'
    },
    {
      id: 'custom',
      labelZh: '自定义档位',
      labelEn: 'Custom',
      unit: 'prompts',
      limit5h: null,
      limitWeekly: null,
      limitMonthly: null
    }
  ],
  'minimax-cn': [
    {
      id: 'starter',
      labelZh: 'Starter 档位',
      labelEn: 'Starter',
      unit: 'prompts',
      limit5h: 40,
      limitWeekly: null,
      limitMonthly: null,
      descZh: 'MiniMax 5h 窗口实时查询',
      descEn: 'MiniMax 5h window live query'
    },
    {
      id: 'plus',
      labelZh: 'Plus 档位',
      labelEn: 'Plus',
      unit: 'prompts',
      limit5h: 100,
      limitWeekly: null,
      limitMonthly: null,
      descZh: 'MiniMax 5h 窗口实时查询',
      descEn: 'MiniMax 5h window live query'
    },
    {
      id: 'max',
      labelZh: 'Max 档位',
      labelEn: 'Max',
      unit: 'prompts',
      limit5h: 300,
      limitWeekly: null,
      limitMonthly: null,
      descZh: 'MiniMax 5h 窗口实时查询',
      descEn: 'MiniMax 5h window live query'
    },
    {
      id: 'ultra',
      labelZh: 'Ultra 档位',
      labelEn: 'Ultra',
      unit: 'prompts',
      limit5h: 2000,
      limitWeekly: null,
      limitMonthly: null,
      descZh: 'MiniMax 5h 窗口实时查询',
      descEn: 'MiniMax 5h window live query'
    },
    {
      id: 'custom',
      labelZh: '自定义档位',
      labelEn: 'Custom',
      unit: 'prompts',
      limit5h: null,
      limitWeekly: null,
      limitMonthly: null
    }
  ],
  'minimax-global': [
    {
      id: 'starter',
      labelZh: 'Starter 档位',
      labelEn: 'Starter',
      unit: 'prompts',
      limit5h: 40,
      limitWeekly: null,
      limitMonthly: null
    },
    {
      id: 'plus',
      labelZh: 'Plus 档位',
      labelEn: 'Plus',
      unit: 'prompts',
      limit5h: 100,
      limitWeekly: null,
      limitMonthly: null
    },
    {
      id: 'max',
      labelZh: 'Max 档位',
      labelEn: 'Max',
      unit: 'prompts',
      limit5h: 300,
      limitWeekly: null,
      limitMonthly: null
    },
    {
      id: 'ultra',
      labelZh: 'Ultra 档位',
      labelEn: 'Ultra',
      unit: 'prompts',
      limit5h: 2000,
      limitWeekly: null,
      limitMonthly: null
    },
    {
      id: 'custom',
      labelZh: '自定义档位',
      labelEn: 'Custom',
      unit: 'prompts',
      limit5h: null,
      limitWeekly: null,
      limitMonthly: null
    }
  ],
  'volcengine-coding': [
    {
      id: 'lite',
      labelZh: 'Lite 档位',
      labelEn: 'Lite',
      unit: 'requests',
      limit5h: 1200,
      limitWeekly: 9000,
      limitMonthly: 18000,
      descZh: '5h / 周 / 月调用额度',
      descEn: '5h / weekly / monthly request quota'
    },
    {
      id: 'pro',
      labelZh: 'Pro 档位',
      labelEn: 'Pro',
      unit: 'requests',
      limit5h: 6000,
      limitWeekly: 45000,
      limitMonthly: 90000,
      descZh: '5h / 周 / 月高配额度',
      descEn: '5h / weekly / monthly Pro quota'
    },
    {
      id: 'max',
      labelZh: 'Max 档位',
      labelEn: 'Max',
      unit: 'requests',
      limit5h: 12000,
      limitWeekly: 90000,
      limitMonthly: 180000,
      descZh: '5h / 周 / 月旗舰额度',
      descEn: '5h / weekly / monthly Max quota'
    },
    {
      id: 'custom',
      labelZh: '自定义档位',
      labelEn: 'Custom',
      unit: 'requests',
      limit5h: null,
      limitWeekly: null,
      limitMonthly: null
    }
  ],
  'volcengine-agent': [
    {
      id: 'lite',
      labelZh: 'Lite 档位',
      labelEn: 'Lite',
      unit: 'requests',
      limit5h: 1200,
      limitWeekly: 9000,
      limitMonthly: 18000
    },
    {
      id: 'pro',
      labelZh: 'Pro 档位',
      labelEn: 'Pro',
      unit: 'requests',
      limit5h: 6000,
      limitWeekly: 45000,
      limitMonthly: 90000
    },
    {
      id: 'max',
      labelZh: 'Max 档位',
      labelEn: 'Max',
      unit: 'requests',
      limit5h: 12000,
      limitWeekly: 90000,
      limitMonthly: 180000
    },
    {
      id: 'custom',
      labelZh: '自定义档位',
      labelEn: 'Custom',
      unit: 'requests',
      limit5h: null,
      limitWeekly: null,
      limitMonthly: null
    }
  ],
  bailian: [
    {
      id: 'lite',
      labelZh: 'Lite 档位',
      labelEn: 'Lite',
      unit: 'requests',
      limit5h: 1200,
      limitWeekly: 9000,
      limitMonthly: 18000,
      descZh: '百炼 Coding Plan Lite',
      descEn: 'Bailian Coding Plan Lite'
    },
    {
      id: 'pro',
      labelZh: 'Pro 档位',
      labelEn: 'Pro',
      unit: 'requests',
      limit5h: 6000,
      limitWeekly: 45000,
      limitMonthly: 90000,
      descZh: '百炼 Coding Plan Pro',
      descEn: 'Bailian Coding Plan Pro'
    },
    {
      id: 'custom',
      labelZh: '自定义档位',
      labelEn: 'Custom',
      unit: 'requests',
      limit5h: null,
      limitWeekly: null,
      limitMonthly: null
    }
  ],
  'kimi-code': [
    {
      id: 'andante',
      labelZh: 'Andante 档位',
      labelEn: 'Andante',
      unit: 'requests',
      limit5h: 300,
      limitWeekly: 2000,
      limitMonthly: null
    },
    {
      id: 'moderato',
      labelZh: 'Moderato 档位',
      labelEn: 'Moderato',
      unit: 'requests',
      limit5h: 800,
      limitWeekly: 5000,
      limitMonthly: null
    },
    {
      id: 'allegretto',
      labelZh: 'Allegretto 档位',
      labelEn: 'Allegretto',
      unit: 'requests',
      limit5h: 2000,
      limitWeekly: 12000,
      limitMonthly: null
    },
    {
      id: 'vivace',
      labelZh: 'Vivace 档位',
      labelEn: 'Vivace',
      unit: 'requests',
      limit5h: 5000,
      limitWeekly: 30000,
      limitMonthly: null
    },
    {
      id: 'custom',
      labelZh: '自定义档位',
      labelEn: 'Custom',
      unit: 'requests',
      limit5h: null,
      limitWeekly: null,
      limitMonthly: null
    }
  ],
  deepseek: [
    {
      id: 'payg',
      labelZh: '按量计费（官方实时余额）',
      labelEn: 'Pay-as-you-go (Live Balance)',
      unit: 'tokens',
      limit5h: null,
      limitWeekly: null,
      limitMonthly: null
    }
  ],
  cliproxy: [
    {
      id: 'payg',
      labelZh: '按量 / 中转余额',
      labelEn: 'Relay Balance',
      unit: 'requests',
      limit5h: null,
      limitWeekly: null,
      limitMonthly: null
    },
    {
      id: 'custom',
      labelZh: '自定义 Token Plan 档位',
      labelEn: 'Custom Token Plan',
      unit: 'requests',
      limit5h: null,
      limitWeekly: null,
      limitMonthly: null
    }
  ],
  custom: [
    {
      id: 'payg',
      labelZh: '按量计费 / 余额查询',
      labelEn: 'Pay-as-you-go',
      unit: 'requests',
      limit5h: null,
      limitWeekly: null,
      limitMonthly: null
    },
    {
      id: 'custom',
      labelZh: '自定义 Token Plan 档位',
      labelEn: 'Custom Token Plan',
      unit: 'requests',
      limit5h: null,
      limitWeekly: null,
      limitMonthly: null
    }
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
    defaultModels: [
      'minimax-cn/MiniMax-M3',
      'minimax-cn/MiniMax-M3.1-Flash',
      'minimax-cn/MiniMax-M2.7',
      'minimax-cn/MiniMax-M2.7-highspeed'
    ]
  },
  {
    id: 'minimax',
    label: 'MiniMax (Global)',
    envKey: 'MINIMAX_API_KEY',
    consoleUrl: 'https://platform.minimax.io/user-center/basic-information/interface-key',
    baseUrlHint: 'https://api.minimax.io',
    defaultModels: [
      'minimax/MiniMax-M3',
      'minimax/MiniMax-M3.1-Flash',
      'minimax/MiniMax-M2.7',
      'minimax/MiniMax-M2.7-highspeed'
    ]
  },
  {
    id: 'deepseek',
    label: 'DeepSeek (按量计费)',
    envKey: 'DEEPSEEK_API_KEY',
    consoleUrl: 'https://platform.deepseek.com/api_keys',
    baseUrlHint: 'https://api.deepseek.com',
    defaultModels: [
      'deepseek/deepseek-v4-pro',
      'deepseek/deepseek-flash',
      'deepseek/deepseek-chat',
      'deepseek/deepseek-reasoner'
    ]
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

export const QuotaStatusSchema = z.enum(['healthy', 'warning', 'exhausted']);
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

export const TaskContextSummarySchema = z.object({
  usedTokens: z.number().int().nonnegative(),
  windowTokens: z.number().int().positive().nullable().default(null),
  model: z.string().nullable().default(null)
});
export type TaskContextSummary = z.infer<typeof TaskContextSummarySchema>;

export const AgentGroupMemberSchema = z.object({
  id: z.string().min(1),
  agentId: AgentIdSchema,
  profileId: z.string().nullable().default(null),
  model: z.string().nullable().default(null),
  reasoningEffort: ReasoningEffortSchema.default('medium'),
  name: z.string().min(1),
  handle: z.string().min(1),
  roleSummary: z.string().default(''),
  enabled: z.boolean().default(true)
});
export type AgentGroupMember = z.infer<typeof AgentGroupMemberSchema>;

export const AgentGroupTaskClaimStatusSchema = z.enum([
  'claimed',
  'running',
  'completed',
  'failed',
  'released'
]);
export type AgentGroupTaskClaimStatus = z.infer<typeof AgentGroupTaskClaimStatusSchema>;

export const AgentGroupTaskClaimSchema = z.object({
  id: z.string(),
  claimKey: z.string().min(1),
  title: z.string().min(1),
  claimedByMemberId: z.string(),
  claimedByName: z.string(),
  claimedByHandle: z.string(),
  claimedByAgentId: AgentIdSchema,
  workerTaskId: z.string().nullable().default(null),
  status: AgentGroupTaskClaimStatusSchema.default('claimed'),
  roundId: z.string().nullable().default(null),
  createdAt: z.string(),
  updatedAt: z.string()
});
export type AgentGroupTaskClaim = z.infer<typeof AgentGroupTaskClaimSchema>;

export const AgentGroupPinnedDecisionSchema = z.object({
  id: z.string(),
  content: z.string().min(1),
  sourceNodeId: z.string().nullable().default(null),
  authorMemberId: z.string().nullable().default(null),
  authorName: z.string().nullable().default(null),
  createdAt: z.string()
});
export type AgentGroupPinnedDecision = z.infer<typeof AgentGroupPinnedDecisionSchema>;

export const AgentGroupConfigSchema = z.object({
  enabled: z.boolean().default(true),
  members: z.array(AgentGroupMemberSchema).min(1),
  roundMode: GroupRoundModeSchema.default('parallel_burst'),
  banterMode: GroupBanterModeSchema.default('smart_pick'),
  depthMode: GroupDepthModeSchema.optional(),
  systemPrompt: z.string().default(''),
  rotationCursor: z.number().int().min(0).default(0),
  readCursors: z.record(z.string(), z.string()).default({}),
  claims: z.array(AgentGroupTaskClaimSchema).optional(),
  pinnedDecisions: z.array(AgentGroupPinnedDecisionSchema).optional(),
  autoTitlePending: z.boolean().optional()
});
export type AgentGroupConfig = z.infer<typeof AgentGroupConfigSchema>;

export const AgentGroupEligibilityReasonSchema = z.enum([
  'ok',
  'not_installed',
  'unauthenticated',
  'proxy_offline',
  'quota_exhausted'
]);
export type AgentGroupEligibilityReason = z.infer<typeof AgentGroupEligibilityReasonSchema>;

export const AgentGroupEligibilitySchema = z.object({
  agentId: AgentIdSchema,
  label: z.string(),
  eligible: z.boolean(),
  reasonCode: AgentGroupEligibilityReasonSchema,
  reasonZh: z.string(),
  reasonEn: z.string(),
  usedPercent: z.number().min(0).max(100).nullable().default(null),
  remainingPercent: z.number().min(0).max(100).nullable().default(null),
  viaProviderId: z.string().nullable().default(null),
  viaProviderName: z.string().nullable().default(null),
  quotaLabelZh: z.string().nullable().default(null),
  quotaLabelEn: z.string().nullable().default(null)
});
export type AgentGroupEligibility = z.infer<typeof AgentGroupEligibilitySchema>;

export const AgentGroupPresenceSchema = z.object({
  taskId: z.string(),
  activeRoundId: z.string().nullable().default(null),
  phase: z.enum(['idle', 'primary', 'roundtable', 'banter']).default('idle'),
  speakingMembers: z
    .array(
      z.object({
        memberId: z.string(),
        name: z.string(),
        agentId: AgentIdSchema,
        turnRole: GroupTurnRoleSchema,
        activity: z.string().default('')
      })
    )
    .default([]),
  listeningMembers: z
    .array(
      z.object({
        memberId: z.string(),
        name: z.string(),
        agentId: AgentIdSchema,
        nextRole: GroupTurnRoleSchema
      })
    )
    .default([]),
  relayStep: z
    .object({
      current: z.number().int().min(1),
      max: z.number().int().min(1)
    })
    .nullable()
    .optional(),
  queuedCount: z.number().int().min(0).default(0),
  queuedPreviews: z.array(z.string()).default([])
});
export type AgentGroupPresence = z.infer<typeof AgentGroupPresenceSchema>;

export const SpawnAgentGroupWorktreeInputSchema = z.object({
  memberId: z.string().optional(),
  agentId: AgentIdSchema.optional(),
  model: z.string().nullable().optional(),
  title: z.string().min(1).max(160),
  prompt: z.string().min(1),
  sourceNodeId: z.string().nullable().optional()
});
export type SpawnAgentGroupWorktreeInput = z.infer<typeof SpawnAgentGroupWorktreeInputSchema>;

export const ToggleTaskNodeReactionInputSchema = z.object({
  emoji: z.string().min(1).max(16),
  actorId: z.string().default('user'),
  actorName: z.string().default('You')
});
export type ToggleTaskNodeReactionInput = z.infer<typeof ToggleTaskNodeReactionInputSchema>;

export const SupervisorItemStatusSchema = z.enum([
  'pending',
  'dispatched',
  'reviewing',
  'revising',
  'merged',
  'completed',
  'failed',
  'skipped'
]);
export type SupervisorItemStatus = z.infer<typeof SupervisorItemStatusSchema>;

export const SupervisorPlanItemSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string().default(''),
  agentId: AgentIdSchema.nullable().optional(),
  worktreeMode: WorktreeModeSchema.default('isolated'),
  dependsOn: z.array(z.string()).default([]),
  status: SupervisorItemStatusSchema.default('pending'),
  workerTaskId: z.string().nullable().default(null),
  revisionCount: z.number().int().min(0).default(0),
  maxRevisions: z.number().int().min(0).max(10).default(3),
  lastReviewNote: z.string().nullable().default(null),
  updatedAt: z.string()
});
export type SupervisorPlanItem = z.infer<typeof SupervisorPlanItemSchema>;

export const SupervisorStatusSchema = z.enum([
  'idle',
  'running',
  'paused',
  'completed',
  'halted'
]);
export type SupervisorStatus = z.infer<typeof SupervisorStatusSchema>;

export const SupervisorWakeModeSchema = z.enum(['batch', 'each_worker']);
export type SupervisorWakeMode = z.infer<typeof SupervisorWakeModeSchema>;

export const StructuredHandoverVerdictSchema = z.enum(['pass', 'revise', 'info']);
export type StructuredHandoverVerdict = z.infer<typeof StructuredHandoverVerdictSchema>;

export const StructuredHandoverEnvelopeSchema = z.object({
  summary: z.string().default(''),
  conclusions: z.array(z.string()).default([]),
  touchedFiles: z.array(z.string()).default([]),
  risks: z.array(z.string()).default([]),
  verification: z.string().nullable().default(null),
  verdict: StructuredHandoverVerdictSchema.nullable().default(null)
});
export type StructuredHandoverEnvelope = z.infer<typeof StructuredHandoverEnvelopeSchema>;

export const EphemeralWorktreeMergeStatusSchema = z.enum([
  'pending',
  'clean',
  'no_changes',
  'conflict',
  'skipped'
]);
export type EphemeralWorktreeMergeStatus = z.infer<typeof EphemeralWorktreeMergeStatusSchema>;

export const EphemeralWorktreeConvergenceSchema = z.object({
  runId: z.string(),
  stepId: z.string().optional(),
  agentId: AgentIdSchema,
  ephemeralPath: z.string(),
  baselineSha: z.string(),
  mergeStatus: EphemeralWorktreeMergeStatusSchema.default('pending'),
  changedFiles: z.array(z.string()).default([]),
  conflictFiles: z.array(z.string()).default([]),
  stat: z.string().default(''),
  diffPreview: z.string().default(''),
  savedPatchPath: z.string().nullable().default(null)
});
export type EphemeralWorktreeConvergence = z.infer<typeof EphemeralWorktreeConvergenceSchema>;

export const PersistedDelegationQueuedStepSchema = z.object({
  stepId: z.string(),
  rawMention: z.string(),
  body: z.string(),
  stepIndex: z.number().int().min(0),
  stageIndex: z.number().int().min(0),
  dependsOnStepIds: z.array(z.string()).default([]),
  dependsOnStepNumbers: z.array(z.number().int()).default([]),
  queuedRunId: z.string(),
  queuedNodeId: z.string(),
  model: z.string().nullable().optional(),
  capability: z.enum(['readOnly', 'write']).optional(),
  ref: z.string().optional(),
  loopRound: z.number().int().optional(),
  loopMaxRounds: z.number().int().optional(),
  loopRole: z.enum(['worker', 'critic']).optional()
});
export type PersistedDelegationQueuedStep = z.infer<typeof PersistedDelegationQueuedStepSchema>;

export const PersistedDelegationStepResultSchema = z.object({
  runId: z.string(),
  stepId: z.string().optional(),
  stepIndex: z.number().int().optional(),
  loopRound: z.number().int().optional(),
  loopRole: z.enum(['worker', 'critic']).optional(),
  loopVerdict: z.enum(['pass', 'revise']).optional(),
  agentId: AgentIdSchema,
  model: z.string().nullable().optional(),
  specialist: z.unknown().optional(),
  prompt: z.string(),
  status: z.string(),
  summary: z.string(),
  durationMs: z.number().optional(),
  stepCount: z.number().optional(),
  ref: z.string().optional(),
  emittedResultNode: z.boolean().optional(),
  ephemeralConvergence: EphemeralWorktreeConvergenceSchema.optional()
});
export type PersistedDelegationStepResult = z.infer<typeof PersistedDelegationStepResultSchema>;

export const PersistedDelegationBatchStatusSchema = z.enum([
  'running',
  'interrupted',
  'paused',
  'completed'
]);
export type PersistedDelegationBatchStatus = z.infer<typeof PersistedDelegationBatchStatusSchema>;

export const PersistedDelegationBatchSchema = z.object({
  batchId: z.string(),
  taskId: z.string(),
  masterAgentId: AgentIdSchema,
  originalPrompt: z.string(),
  mode: z.enum(['parallel', 'pipeline', 'dag', 'loop']),
  status: PersistedDelegationBatchStatusSchema.default('running'),
  rationale: z.string().optional(),
  selectionSource: z.enum(['explicit', 'auto']).optional(),
  loopCurrentRound: z.number().int().optional(),
  loopMaxRounds: z.number().int().optional(),
  loopTemplateSteps: z.array(z.record(z.unknown())).optional(),
  callerRunId: z.string().nullable().optional(),
  readyForSynthesis: z.boolean().optional(),
  remainingSteps: z.array(PersistedDelegationQueuedStepSchema).default([]),
  interruptedRunIds: z.array(z.string()).default([]),
  stepRunMap: z.record(z.string()).default({}),
  completedOrSkippedStepIds: z.array(z.string()).default([]),
  pendingRunIds: z.array(z.string()).default([]),
  skippedRunIds: z.array(z.string()).default([]),
  priorContextByRunId: z.record(z.string()).default({}),
  capabilityByRunId: z.record(z.enum(['readOnly', 'write'])).default({}),
  ephemeralWorktreesByRunId: z.record(EphemeralWorktreeConvergenceSchema).default({}),
  results: z.array(PersistedDelegationStepResultSchema).default([]),
  createdAt: z.string(),
  updatedAt: z.string()
});
export type PersistedDelegationBatch = z.infer<typeof PersistedDelegationBatchSchema>;

export const SupervisorStateSchema = z.object({
  enabled: z.boolean().default(false),
  status: SupervisorStatusSchema.default('idle'),
  goal: z.string().default(''),
  cycleCount: z.number().int().min(0).default(0),
  maxCycles: z.number().int().min(1).max(50).default(12),
  maxRevisionsPerItem: z.number().int().min(0).max(10).default(3),
  wakeMode: SupervisorWakeModeSchema.default('batch'),
  trackedWorkerIds: z.array(z.string()).default([]),
  pendingReportWorkerIds: z.array(z.string()).default([]),
  haltReason: z.string().nullable().default(null),
  items: z.array(SupervisorPlanItemSchema).default([]),
  updatedAt: z.string()
});
export type SupervisorState = z.infer<typeof SupervisorStateSchema>;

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
  groupConfig: AgentGroupConfigSchema.nullable().optional(),
  supervisorState: SupervisorStateSchema.nullable().optional(),
  nodeReactions: z.record(z.string(), z.array(GroupMessageReactionSchema)).optional(),
  archived: z.boolean().default(false),
  pinned: z.boolean().default(false),
  contextSummary: TaskContextSummarySchema.nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string()
});
export type Task = z.infer<typeof TaskSchema>;

export const CreateTaskInputSchema = z.object({
  title: z.string().default(''),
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
  checklist: z.array(TaskChecklistItemSchema).optional(),
  groupConfig: AgentGroupConfigSchema.nullable().optional(),
  supervisorState: SupervisorStateSchema.nullable().optional()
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
  sessionIds: z.record(z.string(), z.string()).optional(),
  groupConfig: AgentGroupConfigSchema.nullable().optional(),
  supervisorState: SupervisorStateSchema.nullable().optional(),
  nodeReactions: z.record(z.string(), z.array(GroupMessageReactionSchema)).optional(),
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
  groupMemberId: z.string().nullable().optional(),
  groupMemberName: z.string().nullable().optional(),
  groupMemberHandle: z.string().nullable().optional(),
  groupTurnRole: GroupTurnRoleSchema.nullable().optional(),
  groupRoundId: z.string().nullable().optional(),
  startedAt: z.string(),
  endedAt: z.string().nullable()
});
export type Run = z.infer<typeof RunSchema>;

export function computeTaskContextSummaryFromRuns(
  runs: ReadonlyArray<
    Pick<
      Run,
      'id' | 'contextUsedTokens' | 'contextWindowSize' | 'inputTokens' | 'outputTokens' | 'model'
    >
  >
): TaskContextSummary | null {
  if (!runs || runs.length === 0) return null;
  for (let i = runs.length - 1; i >= 0; i -= 1) {
    const r = runs[i];
    if (r.id.startsWith('slash-') && r.contextUsedTokens === 0) {
      // Explicit /clear or /new reset boundary — context is clean (0%)
      return null;
    }
    const used =
      typeof r.contextUsedTokens === 'number' && r.contextUsedTokens > 0
        ? Math.round(r.contextUsedTokens)
        : Math.round((r.inputTokens ?? 0) + (r.outputTokens ?? 0));
    if (used > 0) {
      return {
        usedTokens: used,
        windowTokens:
          typeof r.contextWindowSize === 'number' && r.contextWindowSize > 0
            ? Math.round(r.contextWindowSize)
            : null,
        model: r.model ?? null
      };
    }
  }
  return null;
}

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

export const StartRunInputSchema = z.object({
  prompt: z.string().min(1),
  agentId: AgentIdSchema.optional(),
  profileId: z.string().nullable().optional(),
  model: z.string().nullable().optional(),
  executionMode: ExecutionModeSchema.optional(),
  reasoningEffort: ReasoningEffortSchema.optional(),
  preferredTransport: TransportPreferenceSchema.optional(),
  parentNodeId: z.string().nullable().optional(),
  activeTurnBehavior: ActiveTurnBehaviorSchema.optional(),
  replyQuote: GroupReplyQuoteSchema.nullable().optional(),
  continueGroupDiscussion: z.boolean().optional()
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

const BaseHandoverInputSchema = z.object({
  targetAgentId: AgentIdSchema,
  targetProfileId: z.string().nullable().optional(),
  model: z.string().nullable().optional(),
  executionMode: ExecutionModeSchema.optional(),
  reasoningEffort: ReasoningEffortSchema.optional(),
  preferredTransport: TransportPreferenceSchema.optional(),
  note: z.string().default('Continue task seamlessly from current progress.')
});

export const HandoverInputSchema = z.preprocess((raw) => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  const obj = raw as Record<string, unknown>;
  const explicitNote = typeof obj.note === 'string' ? obj.note.trim() : '';
  const reason = typeof obj.reason === 'string' ? obj.reason.trim() : '';
  const extra =
    typeof obj.additionalInstruction === 'string' ? obj.additionalInstruction.trim() : '';
  if (!explicitNote && (reason || extra)) {
    const merged = [reason ? `Reason: ${reason}` : '', extra].filter(Boolean).join('\n\n');
    return { ...obj, note: merged };
  }
  if (explicitNote && (reason || extra)) {
    const merged = [explicitNote, reason ? `Reason: ${reason}` : '', extra]
      .filter(Boolean)
      .join('\n\n');
    return { ...obj, note: merged };
  }
  return raw;
}, BaseHandoverInputSchema);
export type HandoverInput = z.infer<typeof BaseHandoverInputSchema>;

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
  authStatus: z
    .enum(['ready', 'unauthenticated', 'proxy_offline', 'not_installed'])
    .default('ready'),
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
  description: z.string().nullable().default(null),
  iconSvg: z.string().nullable().optional(),
  accentColor: z.string().nullable().optional()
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
  browserOpenedByCli: z.boolean().optional(),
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
  blockedCommandPatterns: z
    .array(z.string())
    .default([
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

export const SkillSourceSchema = z.enum([
  'phasor',
  'plugin',
  'agents',
  'antigravity',
  'claude',
  'codex',
  'gemini',
  'pi',
  'opencode',
  'codebuddy',
  'workbuddy',
  'omp',
  'grok',
  'kimi'
]);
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
  env: z.record(z.string(), z.string()).optional(),
  enabled: z.boolean().default(true)
});
export type CustomMcpServer = z.infer<typeof CustomMcpServerSchema>;

export const DiscoveredMcpServerSchema = z.object({
  id: z.string(),
  name: z.string(),
  source: z.enum([
    'phasor',
    'plugin',
    'claude',
    'antigravity',
    'codex',
    'gemini',
    'opencode',
    'codebuddy',
    'workbuddy',
    'omp',
    'grok',
    'kimi'
  ]),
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
  events: z
    .array(WebhookEventTypeSchema)
    .default(['run.completed', 'run.failed', 'approval.requested', 'quota.exhausted'])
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

export const PairEndpointChannelSchema = z.enum(['cloudflare', 'tailscale', 'lan', 'loopback']);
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

export const ChatTurnNavStyleSchema = z.enum(['tick-minimap', 'numbered-badges', 'off']);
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
  activePluginThemeId: z.string().nullable().default(null),
  uiDensity: z.enum(['comfortable', 'compact']).default('comfortable'),
  laserIntensity: z.enum(['standard', 'subtle', 'off']).default('standard'),
  traceIconPreset: TraceIconPresetSchema.default('porcelain-mono'),
  delegationHubPreset: z
    .preprocess((v) => (v === 'portal-gate' ? 'mobius-ribbon' : v), DelegationHubPresetSchema)
    .default('mobius-ribbon'),
  chatBubbleStyle: ChatBubbleStyleSchema.default('porcelain-card'),
  chatTurnNavStyle: z
    .preprocess(
      (v) => (v === 'dot-rail' || v === 'mini-bubbles' ? 'tick-minimap' : v),
      ChatTurnNavStyleSchema
    )
    .default('tick-minimap'),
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

export const ProviderProtocolSchema = z.enum(['anthropic', 'openai', 'openai-responses']);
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

export const BrowserOriginPolicySchema = z.enum(['allow_all', 'ask_external', 'allowlist']);
export type BrowserOriginPolicy = z.infer<typeof BrowserOriginPolicySchema>;

export const BrowserActivityStatusSchema = z.enum(['idle', 'thinking', 'acting', 'waiting_user']);
export type BrowserActivityStatus = z.infer<typeof BrowserActivityStatusSchema>;

export const BrowserActivityStateSchema = z.object({
  taskId: z.string(),
  tabId: z.string().nullable().default(null),
  status: BrowserActivityStatusSchema.default('idle'),
  agentId: z.string().nullable().default(null),
  model: z.string().nullable().default(null),
  actionLabel: z.string().nullable().default(null),
  stepCount: z.number().int().min(0).default(0),
  startedAt: z.string().nullable().default(null),
  updatedAt: z.string(),
  subagentRunId: z.string().nullable().default(null)
});
export type BrowserActivityState = z.infer<typeof BrowserActivityStateSchema>;

export const BrowserOriginApprovalDecisionSchema = z.enum(['allow_once', 'allow_always', 'deny']);
export type BrowserOriginApprovalDecision = z.infer<typeof BrowserOriginApprovalDecisionSchema>;

export const BrowserOriginApprovalRequestSchema = z.object({
  requestId: z.string(),
  taskId: z.string(),
  origin: z.string(),
  url: z.string(),
  reason: z.string().default(''),
  createdAt: z.string()
});
export type BrowserOriginApprovalRequest = z.infer<typeof BrowserOriginApprovalRequestSchema>;

export const BrowserTimelineEntrySchema = z.object({
  id: z.string(),
  stepIndex: z.number().int().min(1),
  taskId: z.string(),
  action: z.string(),
  summary: z.string(),
  url: z.string().nullable().default(null),
  durationMs: z.number().int().min(0).default(0),
  ok: z.boolean().default(true),
  error: z.string().nullable().default(null),
  screenshotPath: z.string().nullable().default(null),
  timestamp: z.string()
});
export type BrowserTimelineEntry = z.infer<typeof BrowserTimelineEntrySchema>;

export const BrowserNetworkEntrySchema = z.object({
  requestId: z.string(),
  url: z.string(),
  method: z.string().default('GET'),
  resourceType: z.string().default('other'),
  status: z.number().int().nullable().default(null),
  statusText: z.string().default(''),
  mimeType: z.string().default(''),
  failed: z.boolean().default(false),
  errorText: z.string().nullable().default(null),
  durationMs: z.number().int().min(0).nullable().default(null),
  startedAt: z.string(),
  finishedAt: z.string().nullable().default(null)
});
export type BrowserNetworkEntry = z.infer<typeof BrowserNetworkEntrySchema>;

export const BrowserSkillSettingsSchema = z.object({
  enabled: z.boolean().default(true),
  allowEval: z.boolean().default(true),
  allowScriptRunner: z.boolean().default(true),
  autoOpenInspector: z.boolean().default(true),
  backgroundTaskTabs: z.boolean().default(true),
  defaultProfileId: z.string().default('default'),
  profiles: z
    .array(BrowserProfileSchema)
    .default(() => DEFAULT_BROWSER_PROFILES.map((p) => ({ ...p }))),
  screenshotRetentionHours: z.number().int().min(1).max(168).default(24),
  captureTimelineFrames: z.boolean().default(false),
  subagentEnabled: z.boolean().default(true),
  subagentAgentId: z.string().nullable().default(null),
  subagentModel: z.string().nullable().default(null),
  subagentMaxSteps: z.number().int().min(3).max(80).default(25),
  originPolicy: BrowserOriginPolicySchema.default('ask_external'),
  allowedOrigins: z.array(z.string()).default([]),
  autoHandoffSensitivePages: z.boolean().default(true)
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
  'searxng',
  'keenable'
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
  keenableApiKey: z.string().default(''),
  hasKeenableApiKey: z.boolean().optional(),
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
  pluginStates: z
    .record(
      z.string(),
      z.lazy(() => StoredPluginStateSchema)
    )
    .default({}),
  pluginRegistries: z.array(z.lazy(() => PluginRegistrySourceSchema)).default([]),
  permissions: PermissionsSettingsSchema.default({}),
  git: GitWorktreeSettingsSchema.default({}),
  projects: z.array(SavedProjectSchema).default([]),
  snippets: z.array(PromptSnippetSchema).default([]),
  skills: SkillsSettingsSchema.default({}),
  mcp: McpSettingsSchema.default({}),
  channels: ChannelsSettingsSchema.default({}),
  remote: RemoteSettingsSchema.default({}),
  board: BoardAutomationSettingsSchema.default({}),
  canvasPipelines: z.array(CanvasPipelineEdgeSchema).default([]),
  orchestration: OrchestrationSettingsSchema.default({}),
  browserSkill: BrowserSkillSettingsSchema.default({}),
  computerUse: ComputerUseSettingsSchema.default({}),
  webSearch: WebSearchSettingsSchema.default({}),
  resources: ResourceMonitorSettingsSchema.default({}),
  voice: VoiceSettingsSchema.default({}),
  miniHud: MiniHudSettingsSchema.default({}),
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
    event: z.literal('bot.group.presence'),
    payload: z.lazy(() => BotGroupPresenceSchema)
  }),
  z.object({
    event: z.literal('task.group.presence'),
    payload: AgentGroupPresenceSchema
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
  }),
  z.object({
    event: z.literal('browser.activity_changed'),
    payload: BrowserActivityStateSchema
  }),
  z.object({
    event: z.literal('browser.origin_approval_requested'),
    payload: BrowserOriginApprovalRequestSchema
  }),
  z.object({
    event: z.literal('browser.origin_approval_resolved'),
    payload: z.object({
      requestId: z.string(),
      taskId: z.string(),
      origin: z.string(),
      decision: BrowserOriginApprovalDecisionSchema
    })
  }),
  z.object({
    event: z.literal('browser.timeline_entry'),
    payload: BrowserTimelineEntrySchema
  }),
  z.object({
    event: z.literal('plugins.updated'),
    payload: z.object({
      count: z.number(),
      pluginId: z.string().optional()
    })
  })
]);
export type WsEvent = z.infer<typeof WsEventSchema>;

export const TaskSearchMatchKindSchema = z.enum([
  'task',
  'message',
  'thought',
  'tool_call',
  'artifact'
]);
export type TaskSearchMatchKind = z.infer<typeof TaskSearchMatchKindSchema>;

export const TaskSearchHitSchema = z.object({
  taskId: z.string(),
  taskTitle: z.string(),
  taskStatus: TaskStatusSchema,
  activeAgentId: AgentIdSchema,
  archived: z.boolean().default(false),
  matchKind: TaskSearchMatchKindSchema,
  nodeId: z.string().nullable().default(null),
  filePath: z.string().nullable().default(null),
  snippet: z.string(),
  matchedAt: z.string()
});
export type TaskSearchHit = z.infer<typeof TaskSearchHitSchema>;

export const TaskSearchResponseSchema = z.object({
  query: z.string(),
  total: z.number().int().nonnegative(),
  hits: z.array(TaskSearchHitSchema)
});
export type TaskSearchResponse = z.infer<typeof TaskSearchResponseSchema>;

export * from './arena.js';
export * from './pr-ci.js';
