import { z } from 'zod';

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
