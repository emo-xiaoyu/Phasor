import { z } from 'zod';
import { AgentIdSchema, ReasoningEffortSchema } from './primitives.js';

export const ArenaContestantStatusSchema = z.enum([
  'queued',
  'running',
  'completed',
  'failed',
  'cancelled',
  'adopted',
  'discarded'
]);
export type ArenaContestantStatus = z.infer<typeof ArenaContestantStatusSchema>;

export const ArenaContestantTestStatusSchema = z.enum([
  'skipped',
  'pending',
  'running',
  'passed',
  'failed'
]);
export type ArenaContestantTestStatus = z.infer<typeof ArenaContestantTestStatusSchema>;

export const ArenaContestantSchema = z.object({
  taskId: z.string(),
  runId: z.string().nullable().default(null),
  agentId: AgentIdSchema,
  model: z.string().nullable().default(null),
  reasoningEffort: ReasoningEffortSchema.optional(),
  branchName: z.string(),
  worktreePath: z.string(),
  isolated: z.boolean().default(true),
  status: ArenaContestantStatusSchema.default('queued'),
  startedAt: z.string().nullable().default(null),
  endedAt: z.string().nullable().default(null),
  durationMs: z.number().nullable().default(null),
  inputTokens: z.number().default(0),
  outputTokens: z.number().default(0),
  estimatedCostUsd: z.number().default(0),
  changedFilesCount: z.number().default(0),
  changedFiles: z.array(z.string()).default([]),
  additions: z.number().default(0),
  deletions: z.number().default(0),
  stat: z.string().optional(),
  diff: z.string().optional(),
  summary: z.string().default(''),
  testStatus: ArenaContestantTestStatusSchema.default('skipped'),
  testExitCode: z.number().nullable().default(null),
  testSummary: z.string().nullable().default(null),
  errorMessage: z.string().nullable().default(null)
});
export type ArenaContestant = z.infer<typeof ArenaContestantSchema>;

export const ArenaSessionStatusSchema = z.enum(['running', 'ready', 'adopted', 'cancelled']);
export type ArenaSessionStatus = z.infer<typeof ArenaSessionStatusSchema>;

export const ArenaSessionSchema = z.object({
  id: z.string(),
  title: z.string(),
  prompt: z.string(),
  repoPath: z.string(),
  baseBranch: z.string().nullable().default(null),
  testCommand: z.string().nullable().default(null),
  status: ArenaSessionStatusSchema.default('running'),
  winnerTaskId: z.string().nullable().default(null),
  mergedCommit: z.string().nullable().default(null),
  contestants: z.array(ArenaContestantSchema).default([]),
  createdAt: z.string(),
  updatedAt: z.string()
});
export type ArenaSession = z.infer<typeof ArenaSessionSchema>;

export const CreateArenaAgentSpecSchema = z.object({
  agentId: AgentIdSchema,
  model: z.string().nullable().optional(),
  reasoningEffort: ReasoningEffortSchema.optional()
});
export type CreateArenaAgentSpec = z.infer<typeof CreateArenaAgentSpecSchema>;

export const CreateArenaInputSchema = z.object({
  title: z.string().trim().min(1).max(160),
  prompt: z.string().trim().min(1),
  repoPath: z.string().trim().min(1),
  baseBranch: z.string().trim().nullable().optional(),
  testCommand: z.string().trim().max(400).nullable().optional(),
  agents: z.array(CreateArenaAgentSpecSchema).min(2).max(4)
});
export type CreateArenaInput = z.infer<typeof CreateArenaInputSchema>;

export const AdoptArenaWinnerInputSchema = z.object({
  winnerTaskId: z.string().min(1),
  targetBranch: z.string().trim().nullable().optional(),
  cleanupLosers: z.boolean().default(true),
  commitMessage: z.string().trim().max(300).optional()
});
export type AdoptArenaWinnerInput = z.infer<typeof AdoptArenaWinnerInputSchema>;

export const AdoptArenaWinnerResponseSchema = z.object({
  arena: ArenaSessionSchema,
  mergeResult: z.object({
    ok: z.literal(true),
    sourceBranch: z.string(),
    targetBranch: z.string(),
    mergedCommit: z.string().nullable(),
    cleanedWorktree: z.boolean(),
    message: z.string()
  }),
  cleanedLoserTaskIds: z.array(z.string())
});
export type AdoptArenaWinnerResponse = z.infer<typeof AdoptArenaWinnerResponseSchema>;
