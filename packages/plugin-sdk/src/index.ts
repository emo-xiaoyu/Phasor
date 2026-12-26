import {
  type PhasorPluginManifest,
  PhasorPluginManifestSchema,
  type PluginPermission
} from '@phasor/protocol';

export type {
  LocalizedText,
  MarketplacePluginEntry,
  MarketplaceRegistry,
  PhasorPluginManifest,
  PluginCategory,
  PluginConfigField,
  PluginContributions,
  PluginId,
  PluginPermission,
  RuntimePluginInfo
} from '@phasor/protocol';

export interface PluginLogger {
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
}

export interface PluginHttpRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  headers?: Record<string, string>;
  body?: string | Record<string, unknown>;
  timeoutMs?: number;
}

export interface PluginHttpClient {
  requestJson<T = unknown>(url: string, options?: PluginHttpRequestOptions): Promise<T>;
  requestText(
    url: string,
    options?: PluginHttpRequestOptions
  ): Promise<{ status: number; text: string }>;
}

export interface SyncedExternalTaskItem {
  externalId?: string;
  title: string;
  description?: string;
  priority?: 'low' | 'medium' | 'high' | 'urgent';
  preferredAgentId?: string;
}

export interface PluginExecutionContext {
  pluginId: string;
  pluginDir: string;
  permissions: readonly PluginPermission[];
  config: Readonly<Record<string, string>>;
  http: PluginHttpClient;
  logger: PluginLogger;
  task?: {
    id: string;
    title: string;
    status: string;
    repoPath: string;
    worktreePath: string;
  } | null;
}

export interface TaskSourceHandler {
  pullTasks(ctx: PluginExecutionContext): Promise<SyncedExternalTaskItem[]>;
  onTaskStatusChanged?(
    event: {
      taskId: string;
      title: string;
      previousStatus: string;
      nextStatus: string;
      branchName: string;
    },
    ctx: PluginExecutionContext
  ): Promise<void>;
}

export type PluginMcpToolHandler = (
  args: Record<string, unknown>,
  ctx: PluginExecutionContext
) => Promise<unknown> | unknown;

export type PluginWorkflowNodeHandler = (
  inputs: Record<string, unknown>,
  ctx: PluginExecutionContext
) => Promise<{ summary: string; data?: Record<string, unknown> }>;

export interface PhasorPluginModule {
  onActivate?(ctx: PluginExecutionContext): Promise<void> | void;
  onDeactivate?(): Promise<void> | void;
  taskSources?: Record<string, TaskSourceHandler>;
  mcpTools?: Record<string, PluginMcpToolHandler>;
  workflowNodes?: Record<string, PluginWorkflowNodeHandler>;
}

/**
 * Ergonomic typed helper for authoring local or Marketplace Phasor plugins.
 * Works out-of-the-box in both `.ts` (compiled) and zero-build `.mjs` plugins.
 */
export function definePhasorPlugin(definition: PhasorPluginModule): PhasorPluginModule {
  return definition;
}

/**
 * Validates and returns a strongly typed `phasor-plugin.json` manifest object.
 */
export function definePluginManifest(manifest: PhasorPluginManifest): PhasorPluginManifest {
  return PhasorPluginManifestSchema.parse(manifest);
}
