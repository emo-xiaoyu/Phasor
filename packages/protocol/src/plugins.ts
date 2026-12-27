import { z } from 'zod';

export const LocalizedTextSchema = z.union([
  z.string().min(1),
  z.object({
    zh: z.string().min(1),
    en: z.string().min(1)
  })
]);
export type LocalizedText = z.infer<typeof LocalizedTextSchema>;

export function resolveLocalizedText(
  value: LocalizedText | undefined | null,
  locale: 'zh' | 'en' = 'zh'
): string {
  if (!value) return '';
  if (typeof value === 'string') return value;
  return locale === 'en' ? value.en || value.zh : value.zh || value.en;
}

export const PluginIdSchema = z
  .string()
  .min(2)
  .max(96)
  .regex(
    /^[a-z0-9][a-z0-9._-]*$/,
    'Plugin ID must be a lowercase slug or reverse-domain identifier'
  );
export type PluginId = z.infer<typeof PluginIdSchema>;

export const PluginCategorySchema = z.enum([
  'task-source',
  'mcp-tools',
  'agent-pack',
  'skills',
  'automation',
  'ui-panel',
  'theme'
]);
export type PluginCategory = z.infer<typeof PluginCategorySchema>;

export const PluginPermissionSchema = z
  .string()
  .regex(
    /^(tasks:read|tasks:write|secrets:plugin|filesystem:worktree-read|process:acp|ui:panel|theme:tokens|network:(\*|[a-zA-Z0-9.-]+))$/,
    'Invalid plugin permission capability'
  );
export type PluginPermission = z.infer<typeof PluginPermissionSchema>;

export const PluginConfigFieldOptionSchema = z.object({
  value: z.string(),
  label: LocalizedTextSchema
});
export type PluginConfigFieldOption = z.infer<typeof PluginConfigFieldOptionSchema>;

export const PluginConfigFieldSchema = z.object({
  key: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-zA-Z0-9_.-]+$/),
  type: z.enum(['string', 'secret', 'number', 'boolean', 'select']).default('string'),
  label: LocalizedTextSchema,
  description: LocalizedTextSchema.optional(),
  placeholder: z.string().default(''),
  required: z.boolean().default(false),
  defaultValue: z.string().default(''),
  options: z.array(PluginConfigFieldOptionSchema).default([])
});
export type PluginConfigField = z.infer<typeof PluginConfigFieldSchema>;

export const PluginTaskSourceContributionSchema = z.object({
  id: z.string().min(1).max(64),
  name: LocalizedTextSchema.optional(),
  supportsTwoWaySync: z.boolean().default(false)
});
export type PluginTaskSourceContribution = z.infer<typeof PluginTaskSourceContributionSchema>;

export const PluginMcpToolContributionSchema = z.object({
  name: z
    .string()
    .min(1)
    .max(80)
    .regex(/^[a-zA-Z0-9_-]+$/),
  description: z.string().min(1).max(600),
  inputSchema: z
    .object({
      type: z.literal('object').default('object'),
      properties: z.record(z.string(), z.unknown()).default(() => ({})),
      required: z.array(z.string()).optional()
    })
    .default(() => ({ type: 'object' as const, properties: {} }))
});
export type PluginMcpToolContribution = z.infer<typeof PluginMcpToolContributionSchema>;

export const PluginMcpServerContributionSchema = z.object({
  name: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-zA-Z0-9_-]+$/),
  transport: z.enum(['stdio', 'http']).default('stdio'),
  command: z.string().default(''),
  args: z.array(z.string()).default([]),
  url: z.string().default(''),
  envFromConfig: z.record(z.string(), z.string()).default({})
});
export type PluginMcpServerContribution = z.infer<typeof PluginMcpServerContributionSchema>;

export const PluginSpecialistContributionSchema = z.object({
  handle: z
    .string()
    .min(1)
    .max(48)
    .regex(/^[a-z0-9][a-z0-9_-]*$/),
  name: LocalizedTextSchema,
  description: LocalizedTextSchema.optional(),
  systemPrompt: z.string().default(''),
  promptFile: z.string().optional(),
  preferredAgentId: z.string().nullable().default(null)
});
export type PluginSpecialistContribution = z.infer<typeof PluginSpecialistContributionSchema>;

export const PluginSlashCommandContributionSchema = z.object({
  name: z
    .string()
    .min(1)
    .max(48)
    .regex(/^[a-z0-9][a-z0-9_-]*$/),
  title: LocalizedTextSchema,
  description: LocalizedTextSchema.optional(),
  promptTemplate: z.string().min(1)
});
export type PluginSlashCommandContribution = z.infer<typeof PluginSlashCommandContributionSchema>;

export const PluginAcpAgentContributionSchema = z.object({
  id: z
    .string()
    .min(1)
    .max(48)
    .regex(/^[a-z0-9][a-z0-9_-]*$/),
  label: z.string().min(1).max(80),
  command: z.string().min(1),
  args: z.array(z.string()).default(['acp']),
  defaultModel: z.string().nullable().default(null),
  description: LocalizedTextSchema.optional(),
  installCommand: z.string().nullable().default(null),
  iconSvg: z.string().nullable().default(null),
  accentColor: z.string().nullable().default(null),
  envFromConfig: z.record(z.string(), z.string()).default({})
});
export type PluginAcpAgentContribution = z.infer<typeof PluginAcpAgentContributionSchema>;

export const PluginWorkflowNodeContributionSchema = z.object({
  id: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9][a-z0-9_-]*$/),
  label: LocalizedTextSchema,
  description: LocalizedTextSchema.optional()
});
export type PluginWorkflowNodeContribution = z.infer<typeof PluginWorkflowNodeContributionSchema>;

export const PluginUiSlotSchema = z.enum(['inspector.tab', 'task.header.action', 'settings.card']);
export type PluginUiSlot = z.infer<typeof PluginUiSlotSchema>;

export const PluginUiPanelContributionSchema = z.object({
  id: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9][a-z0-9_-]*$/),
  slot: PluginUiSlotSchema.default('inspector.tab'),
  title: LocalizedTextSchema,
  entry: z.string().min(1),
  icon: z.string().optional()
});
export type PluginUiPanelContribution = z.infer<typeof PluginUiPanelContributionSchema>;

export const PluginThemeContributionSchema = z.object({
  id: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9][a-z0-9_-]*$/),
  name: LocalizedTextSchema,
  mode: z.enum(['light', 'dark']).default('light'),
  tokens: z.record(z.string(), z.string()).default({})
});
export type PluginThemeContribution = z.infer<typeof PluginThemeContributionSchema>;

export const PluginContributionsSchema = z.object({
  taskSources: z.array(PluginTaskSourceContributionSchema).default([]),
  mcpTools: z.array(PluginMcpToolContributionSchema).default([]),
  mcpServers: z.array(PluginMcpServerContributionSchema).default([]),
  skills: z.array(z.string()).default([]),
  specialists: z.array(PluginSpecialistContributionSchema).default([]),
  slashCommands: z.array(PluginSlashCommandContributionSchema).default([]),
  acpAgents: z.array(PluginAcpAgentContributionSchema).default([]),
  workflowNodes: z.array(PluginWorkflowNodeContributionSchema).default([]),
  browserRecipes: z.array(z.string()).default([]),
  uiPanels: z.array(PluginUiPanelContributionSchema).default([]),
  themes: z.array(PluginThemeContributionSchema).default([])
});
export type PluginContributions = z.infer<typeof PluginContributionsSchema>;

export const PluginAuthorSchema = z.object({
  name: z.string().min(1).max(80),
  github: z.string().max(80).optional(),
  url: z.string().url().optional()
});
export type PluginAuthor = z.infer<typeof PluginAuthorSchema>;

export const PhasorPluginManifestSchema = z.object({
  $schema: z.string().optional(),
  id: PluginIdSchema,
  name: LocalizedTextSchema,
  version: z.string().regex(/^\d+\.\d+\.\d+(-[a-zA-Z0-9.-]+)?$/, 'Must be valid SemVer'),
  description: LocalizedTextSchema,
  author: PluginAuthorSchema,
  homepage: z.string().optional(),
  repository: z.string().optional(),
  license: z.string().default('MIT'),
  icon: z.string().optional(),
  categories: z.array(PluginCategorySchema).default([]),
  minPhasorVersion: z.string().default('4.1.0'),
  permissions: z.array(PluginPermissionSchema).default([]),
  configSchema: z.array(PluginConfigFieldSchema).default([]),
  main: z.string().optional(),
  contributes: PluginContributionsSchema.default({})
});
export type PhasorPluginManifest = z.infer<typeof PhasorPluginManifestSchema>;

export const PluginInstallSourceSchema = z.enum([
  'builtin',
  'marketplace',
  'local-global',
  'local-workspace',
  'git-url'
]);
export type PluginInstallSource = z.infer<typeof PluginInstallSourceSchema>;

export const StoredPluginStateSchema = z.object({
  id: PluginIdSchema,
  enabled: z.boolean().default(true),
  trusted: z.boolean().default(false),
  source: PluginInstallSourceSchema.default('local-global'),
  installedVersion: z.string().default('1.0.0'),
  repoUrl: z.string().default(''),
  commitSha: z.string().nullable().default(null),
  sha256: z.string().nullable().default(null),
  config: z.record(z.string(), z.string()).default({}),
  lastSyncedAt: z.string().nullable().default(null),
  syncedCount: z.number().default(0)
});
export type StoredPluginState = z.infer<typeof StoredPluginStateSchema>;

export const RuntimePluginInfoSchema = z.object({
  id: PluginIdSchema,
  manifest: PhasorPluginManifestSchema,
  source: PluginInstallSourceSchema,
  installDir: z.string(),
  enabled: z.boolean(),
  trusted: z.boolean(),
  verified: z.boolean().default(false),
  status: z.enum(['active', 'disabled', 'untrusted', 'error']),
  lastError: z.string().nullable().default(null),
  config: z.record(z.string(), z.string()).default({}),
  secretKeysConfigured: z.array(z.string()).default([]),
  iconSvg: z.string().nullable().default(null),
  lastSyncedAt: z.string().nullable().default(null),
  syncedCount: z.number().default(0),
  updateAvailableVersion: z.string().nullable().default(null)
});
export type RuntimePluginInfo = z.infer<typeof RuntimePluginInfoSchema>;

export const PluginRegistrySourceSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(80),
  url: z.string().url(),
  enabled: z.boolean().default(true),
  addedAt: z.string(),
  lastSyncedAt: z.string().nullable().default(null),
  lastPluginCount: z.number().default(0),
  lastError: z.string().nullable().default(null)
});
export type PluginRegistrySource = z.infer<typeof PluginRegistrySourceSchema>;

export const ActivePluginThemeSchema = z.object({
  key: z.string(),
  pluginId: PluginIdSchema,
  pluginName: z.object({ zh: z.string(), en: z.string() }),
  themeId: z.string(),
  name: z.object({ zh: z.string(), en: z.string() }),
  mode: z.enum(['light', 'dark']).default('light'),
  tokens: z.record(z.string(), z.string()).default({})
});
export type ActivePluginTheme = z.infer<typeof ActivePluginThemeSchema>;

export const PluginAuditCheckSchema = z.object({
  id: z.string(),
  status: z.enum(['pass', 'warn', 'fail']),
  label: z.object({ zh: z.string(), en: z.string() }),
  detail: z.string().default('')
});
export type PluginAuditCheck = z.infer<typeof PluginAuditCheckSchema>;

export const PluginPackageResultSchema = z.object({
  pluginId: PluginIdSchema,
  version: z.string(),
  zipPath: z.string(),
  sizeBytes: z.number(),
  sha256: z.string(),
  commitSha: z.string().nullable().default(null),
  auditPassed: z.boolean(),
  checks: z.array(PluginAuditCheckSchema),
  registryEntryJson: z.string(),
  prGuideUrl: z.string()
});
export type PluginPackageResult = z.infer<typeof PluginPackageResultSchema>;

export const MarketplacePluginEntrySchema = z.object({
  id: PluginIdSchema,
  name: LocalizedTextSchema,
  description: LocalizedTextSchema,
  version: z.string().regex(/^\d+\.\d+\.\d+(-[a-zA-Z0-9.-]+)?$/),
  author: PluginAuthorSchema,
  repo: z.string().url(),
  gitTag: z.string().min(1),
  commitSha: z.string().regex(/^[0-9a-f]{40}$/i, 'commitSha must be a pinned 40-char Git SHA'),
  archiveUrl: z.string().url().optional(),
  sha256: z
    .string()
    .regex(/^[0-9a-f]{64}$/i, 'sha256 must be a 64-char hex digest')
    .optional(),
  subpath: z.string().optional(),
  categories: z.array(PluginCategorySchema).min(1),
  permissions: z.array(PluginPermissionSchema).default([]),
  verified: z.boolean().default(true),
  featured: z.boolean().default(false),
  builtinBundled: z.boolean().default(false),
  iconSvg: z.string().optional(),
  tags: z.array(z.string()).default([]),
  highlights: z.array(LocalizedTextSchema).default([]),
  screenshots: z.array(z.string()).default([]),
  themeSwatches: z.array(z.string()).default([]),
  registrySource: z
    .object({
      id: z.string(),
      name: z.string(),
      official: z.boolean().default(true)
    })
    .optional(),
  minPhasorVersion: z.string().default('4.1.0'),
  configSchema: z.array(PluginConfigFieldSchema).default([]),
  contributesSummary: z
    .object({
      taskSources: z.number().default(0),
      mcpTools: z.number().default(0),
      skills: z.number().default(0),
      acpAgents: z.number().default(0),
      uiPanels: z.number().default(0),
      themes: z.number().default(0)
    })
    .default({}),
  updatedAt: z.string()
});
export type MarketplacePluginEntry = z.infer<typeof MarketplacePluginEntrySchema>;

export const MarketplaceRegistrySchema = z.object({
  $schema: z.string().optional(),
  registryVersion: z.literal(1).default(1),
  updatedAt: z.string(),
  plugins: z.array(MarketplacePluginEntrySchema)
});
export type MarketplaceRegistry = z.infer<typeof MarketplaceRegistrySchema>;

export const ScaffoldPluginTemplateSchema = z.enum([
  'task-source',
  'mcp-tools',
  'skill-pack',
  'theme-pack',
  'ui-inspector',
  'full-featured'
]);
export type ScaffoldPluginTemplate = z.infer<typeof ScaffoldPluginTemplateSchema>;

export const ScaffoldPluginInputSchema = z.object({
  id: PluginIdSchema,
  name: z.string().min(1).max(80),
  description: z.string().max(300).default(''),
  authorName: z.string().min(1).max(80).default('Local Developer'),
  template: ScaffoldPluginTemplateSchema.default('mcp-tools'),
  scope: z.enum(['global', 'workspace']).default('global'),
  workspacePath: z.string().optional(),
  specialistHandle: z.string().max(48).optional(),
  specialistPrompt: z.string().max(4000).optional(),
  slashCommand: z.string().max(48).optional(),
  themeTokens: z.record(z.string(), z.string()).optional()
});
export type ScaffoldPluginInput = z.infer<typeof ScaffoldPluginInputSchema>;

export const InstallPluginInputSchema = z.object({
  marketplaceId: PluginIdSchema.optional(),
  localPath: z.string().optional(),
  archiveUrl: z.string().url().optional(),
  expectedSha256: z.string().optional(),
  trustPermissions: z.boolean().default(true)
});
export type InstallPluginInput = z.infer<typeof InstallPluginInputSchema>;

export const UpdatePluginStateInputSchema = z.object({
  enabled: z.boolean().optional(),
  trusted: z.boolean().optional(),
  config: z.record(z.string(), z.string()).optional()
});
export type UpdatePluginStateInput = z.infer<typeof UpdatePluginStateInputSchema>;
