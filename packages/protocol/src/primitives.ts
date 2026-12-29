import { z } from 'zod';

export const TaskStatusSchema = z.enum(['todo', 'planning', 'running', 'review', 'done', 'failed']);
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

export const TransportKindSchema = z.enum(['stream-json', 'acp', 'jsonrpc', 'http-sse', 'builtin']);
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

export const ExecutionModeSchema = z.enum(['accept-edits', 'full-auto', 'plan', 'ask']);
export type ExecutionMode = z.infer<typeof ExecutionModeSchema>;

export const ReasoningEffortSchema = z.enum(['low', 'medium', 'high', 'xhigh', 'max', 'ultra']);
export type ReasoningEffort = z.infer<typeof ReasoningEffortSchema>;

export const ActiveTurnBehaviorSchema = z.enum(['steer', 'queue', 'replace']);
export type ActiveTurnBehavior = z.infer<typeof ActiveTurnBehaviorSchema>;

export const GroupRoundModeSchema = z.enum(['rolling_roundtable', 'parallel_burst']);
export type GroupRoundMode = z.infer<typeof GroupRoundModeSchema>;

export const GroupBanterModeSchema = z.enum(['all_chime_in', 'smart_pick', 'off']);
export type GroupBanterMode = z.infer<typeof GroupBanterModeSchema>;

export const GroupDepthModeSchema = z.enum(['concise', 'natural', 'deep']);
export type GroupDepthMode = z.infer<typeof GroupDepthModeSchema>;

export const GroupTurnRoleSchema = z.enum(['primary', 'roundtable', 'banter', 'synthesis']);
export type GroupTurnRole = z.infer<typeof GroupTurnRoleSchema>;

export const GroupReplyQuoteSchema = z.object({
  messageId: z.string(),
  senderName: z.string(),
  senderHandle: z.string().nullable().default(null),
  senderId: z.string().nullable().default(null),
  excerpt: z.string()
});
export type GroupReplyQuote = z.infer<typeof GroupReplyQuoteSchema>;

export const GroupMessageReactionSchema = z.object({
  emoji: z.string().min(1),
  actorIds: z.array(z.string()).default([]),
  actorNames: z.array(z.string()).default([])
});
export type GroupMessageReaction = z.infer<typeof GroupMessageReactionSchema>;
