import { z } from 'zod';
import { AgentIdSchema } from './primitives.js';

export const PrProviderSchema = z.enum(['github', 'gitlab', 'unknown']);
export type PrProvider = z.infer<typeof PrProviderSchema>;

export const PrCiCheckStatusSchema = z.enum(['passed', 'failed', 'pending', 'skipped', 'neutral']);
export type PrCiCheckStatus = z.infer<typeof PrCiCheckStatusSchema>;

export const PrCiCheckSchema = z.object({
  name: z.string(),
  status: PrCiCheckStatusSchema,
  conclusion: z.string().nullable().default(null),
  detailsUrl: z.string().nullable().default(null),
  workflowName: z.string().nullable().default(null),
  runId: z.string().nullable().default(null)
});
export type PrCiCheck = z.infer<typeof PrCiCheckSchema>;

export const PrInfoSchema = z.object({
  number: z.number(),
  title: z.string(),
  url: z.string(),
  state: z.string(),
  isDraft: z.boolean().default(false),
  mergeable: z.string().nullable().default(null),
  baseBranch: z.string().nullable().default(null),
  headBranch: z.string().nullable().default(null)
});
export type PrInfo = z.infer<typeof PrInfoSchema>;

export const PrDraftResponseSchema = z.object({
  title: z.string(),
  body: z.string(),
  baseBranch: z.string(),
  headBranch: z.string(),
  provider: PrProviderSchema,
  changedFilesCount: z.number(),
  commitCount: z.number()
});
export type PrDraftResponse = z.infer<typeof PrDraftResponseSchema>;

export const CreatePrInputSchema = z.object({
  title: z.string().trim().min(1).max(200),
  body: z.string().default(''),
  baseBranch: z.string().trim().optional(),
  draft: z.boolean().default(false)
});
export type CreatePrInput = z.infer<typeof CreatePrInputSchema>;

export const CreatePrResponseSchema = z.object({
  ok: z.literal(true),
  url: z.string(),
  number: z.number().nullable().default(null),
  provider: PrProviderSchema,
  headBranch: z.string(),
  baseBranch: z.string().nullable().default(null),
  pushed: z.boolean()
});
export type CreatePrResponse = z.infer<typeof CreatePrResponseSchema>;

export const PrStatusResponseSchema = z.object({
  provider: PrProviderSchema,
  cliAvailable: z.boolean(),
  cliError: z.string().nullable().default(null),
  headBranch: z.string(),
  pr: PrInfoSchema.nullable().default(null),
  checks: z.array(PrCiCheckSchema).default([]),
  summary: z.object({
    total: z.number(),
    passed: z.number(),
    failed: z.number(),
    pending: z.number()
  })
});
export type PrStatusResponse = z.infer<typeof PrStatusResponseSchema>;

export const FixPrCiInputSchema = z.object({
  agentId: AgentIdSchema.optional(),
  model: z.string().nullable().optional(),
  checkName: z.string().trim().optional()
});
export type FixPrCiInput = z.infer<typeof FixPrCiInputSchema>;

export const FixPrCiResponseSchema = z.object({
  ok: z.literal(true),
  runId: z.string(),
  failedChecksCount: z.number(),
  logBytesCaptured: z.number(),
  message: z.string()
});
export type FixPrCiResponse = z.infer<typeof FixPrCiResponseSchema>;
