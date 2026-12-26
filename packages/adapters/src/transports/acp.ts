import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import type { AcpProbeResult, ApprovalOption } from '@phasor/protocol';
import { normalizeAcpToolKind } from '../acp-registry.js';
import {
  buildSubprocessEnv,
  isRateLimitText,
  killChildProcessTree,
  resolveSpawnTarget
} from '../process-helper.js';
import { serializeToolPayloadSafely } from '../provider-helper.js';
import type { AdapterRunContext } from '../types.js';

const MAX_POOLED_ACP_SESSIONS = 6;
const ACP_POOL_IDLE_TTL_MS = 10 * 60 * 1000;

interface ActiveTurnState {
  ctx: AdapterRunContext;
  agentLabel: string;
  acceptingUpdates: boolean;
  messageBuffer: string;
  thoughtBuffer: string;
  streamedMessage: boolean;
  streamedThought: boolean;
  peakUsedTokens: number;
  toolCallsById: Map<string, { name: string; kind: string; title: string; locations: unknown[] }>;
  childSessions: Map<
    string,
    { role: string; thoughtBuffer: string; messageBuffer: string; announced: boolean }
  >;
}

interface PooledAcpSession {
  key: string;
  permissionArgsKey: string;
  child: ChildProcessWithoutNullStreams;
  sessionId: string;
  nextId: number;
  pending: Map<
    number,
    { resolve: (value: Record<string, unknown>) => void; reject: (err: Error) => void }
  >;
  activeTurn: ActiveTurnState | null;
  closed: boolean;
  lastUsedAt: number;
  lastModel: string | null;
  lastEffort: string | null;
  lastMode: string | null;
  effortConfigId: string;
  supportsImagePrompt: boolean;
  idleTimer: ReturnType<typeof setTimeout> | null;
  sendMessage: (payload: Record<string, unknown>) => void;
  sendRequest: (
    method: string,
    params: Record<string, unknown>
  ) => Promise<Record<string, unknown>>;
}

const acpSessionPool = new Map<string, PooledAcpSession>();

function hashEnvOverrides(env: Record<string, string>): string {
  // Exclude ephemeral per-turn PHASOR_RUN_ID so warm ACP sessions are reused across turns
  const entries = Object.entries(env)
    .filter(([k]) => k !== 'PHASOR_RUN_ID')
    .sort(([a], [b]) => a.localeCompare(b));
  if (entries.length === 0) return 'default';
  return crypto.createHash('sha1').update(JSON.stringify(entries)).digest('hex').slice(0, 10);
}

function extractPermissionArgsKey(args: string[]): string {
  const flags: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const token = args[i] ?? '';
    if (
      token === '--dangerously-skip-permissions' ||
      token === '--auto-approve' ||
      token === '--always-approve' ||
      token === '--yolo' ||
      token === '-y' ||
      token.startsWith('--approval-mode=') ||
      token.startsWith('--permission-mode=')
    ) {
      flags.push(token);
    } else if (token === '--approval-mode' || token === '--permission-mode') {
      flags.push(`${token}=${args[i + 1] ?? ''}`);
      i++;
    }
  }
  return flags.sort().join('|');
}

function evictPooledSession(key: string, expectedEntry?: PooledAcpSession): void {
  const current = acpSessionPool.get(key);
  const entry = expectedEntry ?? current;
  if (!entry) return;
  if (!expectedEntry || current === expectedEntry) {
    acpSessionPool.delete(key);
  }
  if (entry.idleTimer) {
    clearTimeout(entry.idleTimer);
    entry.idleTimer = null;
  }
  entry.closed = true;
  for (const [, waiter] of entry.pending) {
    waiter.reject(new Error('ACP pooled session closed'));
  }
  entry.pending.clear();
  try {
    entry.child.stdin.end();
    killChildProcessTree(entry.child);
  } catch {
    // Ignore cleanup errors
  }
}

function scheduleIdleEviction(entry: PooledAcpSession): void {
  if (entry.idleTimer) {
    clearTimeout(entry.idleTimer);
  }
  entry.lastUsedAt = Date.now();
  entry.idleTimer = setTimeout(() => {
    if (!entry.activeTurn) {
      evictPooledSession(entry.key, entry);
    }
  }, ACP_POOL_IDLE_TTL_MS);
  entry.idleTimer.unref?.();
}

function enforcePoolCapacity(): void {
  if (acpSessionPool.size < MAX_POOLED_ACP_SESSIONS) return;
  const idle = [...acpSessionPool.values()]
    .filter((s) => !s.activeTurn)
    .sort((a, b) => a.lastUsedAt - b.lastUsedAt);
  while (acpSessionPool.size >= MAX_POOLED_ACP_SESSIONS && idle.length > 0) {
    const oldest = idle.shift()!;
    evictPooledSession(oldest.key, oldest);
  }
}

export function disposeAcpSessionPool(keyPrefix?: string): void {
  for (const key of [...acpSessionPool.keys()]) {
    if (!keyPrefix || key.startsWith(keyPrefix)) {
      evictPooledSession(key);
    }
  }
}

export function getAcpSessionPoolStats(): { total: number; busy: number; idle: number } {
  let busy = 0;
  for (const s of acpSessionPool.values()) {
    if (s.activeTurn) busy++;
  }
  return { total: acpSessionPool.size, busy, idle: acpSessionPool.size - busy };
}

function extractAcpToolOutput(
  rawOutput: unknown,
  content: unknown,
  fallbackStatus: string
): unknown {
  if (rawOutput !== undefined && rawOutput !== null) {
    return rawOutput;
  }
  if (Array.isArray(content) && content.length > 0) {
    const parts: string[] = [];
    for (const item of content) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      if (rec.type === 'content' && rec.content && typeof rec.content === 'object') {
        const inner = rec.content as Record<string, unknown>;
        if (typeof inner.text === 'string' && inner.text.trim()) {
          parts.push(inner.text);
        }
      } else if (rec.type === 'diff') {
        const diffPath = typeof rec.path === 'string' ? rec.path : 'file';
        const oldText = typeof rec.oldText === 'string' ? rec.oldText : '';
        const newText = typeof rec.newText === 'string' ? rec.newText : '';
        parts.push(
          `[diff] ${diffPath}\n--- old (${oldText.length} chars)\n+++ new (${newText.length} chars)`
        );
      } else if (typeof rec.text === 'string' && rec.text.trim()) {
        parts.push(rec.text);
      }
    }
    if (parts.length > 0) {
      return parts.join('\n\n');
    }
    return content;
  }
  return content ?? fallbackStatus;
}

interface JsonRpcResponse {
  jsonrpc?: string;
  id?: number | string;
  result?: Record<string, unknown>;
  error?: { code?: number; message?: string; data?: unknown };
  method?: string;
  params?: Record<string, unknown>;
}

export interface AcpRunOptions {
  command: string;
  args: string[];
  agentLabel: string;
  resolvedModel?: string | null;
  baseModel?: string | null;
  modeIdMap?: Partial<Record<'plan' | 'accept-edits' | 'full-auto' | 'ask', string>>;
  effortValueMap?: Partial<Record<'low' | 'medium' | 'high' | 'xhigh' | 'max' | 'ultra', string>>;
  effortConfigId?: string;
  unsetEnvKeys?: string[];
  ctx: AdapterRunContext;
}

function flushChildBuffer(turn: ActiveTurnState, parentToolUseId: string): void {
  const child = turn.childSessions.get(parentToolUseId);
  if (!child) return;
  if (child.thoughtBuffer.trim()) {
    turn.ctx.emit({
      type: 'thought',
      title: `${turn.agentLabel} Subagent Thinking`,
      content: child.thoughtBuffer.trim().slice(0, 1400),
      meta: { parentToolUseId, subagentRole: child.role }
    });
    child.thoughtBuffer = '';
  }
  if (child.messageBuffer.trim()) {
    turn.ctx.emit({
      type: 'message',
      title: `${turn.agentLabel} Subagent Report`,
      content: child.messageBuffer.trim().slice(0, 1600),
      meta: { parentToolUseId, subagentRole: child.role }
    });
    child.messageBuffer = '';
  }
}

function flushTurnBuffers(turn: ActiveTurnState): void {
  const { ctx, agentLabel } = turn;
  for (const childId of turn.childSessions.keys()) {
    flushChildBuffer(turn, childId);
  }
  if (ctx.emitDelta) {
    if (turn.streamedThought) {
      ctx.emitDelta({
        channel: 'thought',
        title: `${agentLabel} Reasoning`,
        delta: '',
        done: true
      });
      turn.streamedThought = false;
    }
    if (turn.streamedMessage) {
      ctx.emitDelta({ channel: 'message', title: `${agentLabel} Response`, delta: '', done: true });
      turn.streamedMessage = false;
    }
  }
  if (turn.thoughtBuffer.trim()) {
    ctx.emit({
      type: 'thought',
      title: `${agentLabel} Reasoning`,
      content: turn.thoughtBuffer.trim()
    });
    turn.thoughtBuffer = '';
  }
  if (turn.messageBuffer.trim()) {
    ctx.emit({
      type: 'message',
      title: `${agentLabel} Response`,
      content: turn.messageBuffer.trim()
    });
    turn.messageBuffer = '';
  }
}

function spawnPooledAcpProcess(key: string, options: AcpRunOptions): PooledAcpSession {
  const { command, args, agentLabel, ctx } = options;
  const target = resolveSpawnTarget(command, args);
  const spawnEnvOverrides =
    target.command === process.execPath && process.versions.electron
      ? { ...ctx.envOverrides, ELECTRON_RUN_AS_NODE: '1' }
      : ctx.envOverrides;
  const child = spawn(target.command, target.args, {
    cwd: ctx.cwd,
    env: buildSubprocessEnv(spawnEnvOverrides, options.unsetEnvKeys),
    shell: target.shell,
    detached: process.platform !== 'win32',
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe']
  });
  child.stdin.on('error', () => {
    // Prevent unhandled EPIPE/EOF errors on early child termination
  });

  const pending = new Map<
    number,
    { resolve: (value: Record<string, unknown>) => void; reject: (err: Error) => void }
  >();

  const entry: PooledAcpSession = {
    key,
    permissionArgsKey: extractPermissionArgsKey(args),
    child,
    sessionId: '',
    nextId: 1,
    pending,
    activeTurn: null,
    closed: false,
    lastUsedAt: Date.now(),
    lastModel: null,
    lastEffort: null,
    lastMode: null,
    effortConfigId: options.effortConfigId ?? 'thought_level',
    supportsImagePrompt: false,
    idleTimer: null,
    sendMessage(payload) {
      if (child.stdin.destroyed) return;
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...payload })}\n`);
    },
    sendRequest(method, params) {
      const id = entry.nextId++;
      return new Promise((resolve, reject) => {
        if (entry.closed) {
          reject(new Error(`${agentLabel} ACP session is closed`));
          return;
        }
        pending.set(id, { resolve, reject });
        entry.sendMessage({ id, method, params });
      });
    }
  };

  const outRl = readline.createInterface({ input: child.stdout });
  outRl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;

    let msg: JsonRpcResponse;
    try {
      msg = JSON.parse(trimmed) as JsonRpcResponse;
    } catch {
      return;
    }

    const turn = entry.activeTurn;

    if (msg.id !== undefined && !msg.method) {
      const waiter = pending.get(Number(msg.id));
      if (!waiter) return;
      pending.delete(Number(msg.id));
      if (msg.error) {
        const errMsg = msg.error.message ?? JSON.stringify(msg.error);
        if (turn && isRateLimitText(errMsg)) {
          turn.ctx.emit({
            type: 'rate_limited',
            title: `${turn.agentLabel} Rate Limit`,
            content: errMsg
          });
        }
        waiter.reject(new Error(errMsg));
      } else {
        waiter.resolve(msg.result ?? {});
      }
      return;
    }

    if (msg.id !== undefined && msg.method) {
      if (msg.method === 'session/request_permission') {
        const rawOpts =
          (msg.params?.options as
            | Array<{ optionId?: string; name?: string; kind?: string }>
            | undefined) ?? [];
        const mappedOptions: ApprovalOption[] = rawOpts.map((o, idx) => {
          const kind =
            o.kind === 'allow_always' || o.kind === 'reject_once' || o.kind === 'reject_always'
              ? o.kind
              : 'allow_once';
          return {
            optionId: o.optionId ?? `opt-${idx}`,
            label: o.name ?? o.kind ?? 'Allow',
            kind
          };
        });

        const toolCall = msg.params?.toolCall as
          | {
              title?: string;
              kind?: string;
              toolCallId?: string;
              rawInput?: unknown;
              locations?: Array<{ path?: string; line?: number }>;
            }
          | undefined;
        const toolName = String(toolCall?.title ?? toolCall?.toolCallId ?? 'tool');
        const acpKind = normalizeAcpToolKind(toolCall?.kind, toolName);
        const locations = Array.isArray(toolCall?.locations)
          ? toolCall.locations
              .filter(
                (loc): loc is { path: string; line?: number } =>
                  typeof loc?.path === 'string' && loc.path.length > 0
              )
              .map((loc) => ({
                path: loc.path,
                ...(typeof loc.line === 'number' ? { line: loc.line } : {})
              }))
          : undefined;

        if (turn?.ctx.requestApproval && (turn.ctx.executionMode ?? 'full-auto') !== 'full-auto') {
          void turn.ctx
            .requestApproval({
              title: `${turn.agentLabel}: ${toolName}`,
              description: `Permission requested by ${turn.agentLabel} to run ${toolName}`,
              toolName,
              acpKind,
              ...(locations && locations.length > 0 ? { locations } : {}),
              rawInput: toolCall?.rawInput ?? msg.params,
              options: mappedOptions
            })
            .then((res) => {
              const fallbackAllow = mappedOptions.find(
                (o) => o.kind === 'allow_once' || o.kind === 'allow_always'
              );
              const selectedId = res.optionId ?? fallbackAllow?.optionId;
              entry.sendMessage({
                id: msg.id,
                result: {
                  outcome:
                    res.approved && selectedId
                      ? { outcome: 'selected', optionId: selectedId }
                      : { outcome: 'cancelled' }
                }
              });
            })
            .catch(() => {
              entry.sendMessage({
                id: msg.id,
                result: { outcome: { outcome: 'cancelled' } }
              });
            });
        } else {
          const allowOpt =
            mappedOptions.find((o) => o.kind === 'allow_once' || o.kind === 'allow_always') ??
            mappedOptions[0];
          turn?.ctx.emit({
            type: 'thought',
            title: `${turn.agentLabel} Permission`,
            content: `Auto-approved tool permission (${allowOpt?.optionId ?? 'default'})`
          });
          entry.sendMessage({
            id: msg.id,
            result: {
              outcome: allowOpt?.optionId
                ? { outcome: 'selected', optionId: allowOpt.optionId }
                : { outcome: 'cancelled' }
            }
          });
        }
      } else {
        entry.sendMessage({
          id: msg.id,
          error: { code: -32601, message: `Unsupported client method: ${msg.method}` }
        });
      }
      return;
    }

    if (msg.method === 'session/update' && msg.params && turn) {
      const update = (msg.params.update as Record<string, unknown> | undefined) ?? msg.params;
      const kind = String(update.sessionUpdate ?? update.type ?? '');
      // Ignore historical conversation replay emitted by ACP servers during session/load
      // before session/prompt is dispatched for the current turn.
      if (
        !turn.acceptingUpdates &&
        kind !== 'usage_update' &&
        kind !== 'session_info_update' &&
        kind !== 'available_commands_update'
      ) {
        return;
      }
      const contentObj = update.content as { text?: string } | undefined;
      const text = typeof contentObj?.text === 'string' ? contentObj.text : '';

      // Detect nested child-session / subagent events (OpenCode `_meta['opencode/child-session']` or DSH `_meta.parentToolUseId`)
      const rawUpdateMeta =
        (update._meta as Record<string, unknown> | undefined) ??
        (msg.params._meta as Record<string, unknown> | undefined);
      const ocChild = rawUpdateMeta?.['opencode/child-session'] as
        | { id?: string; parentID?: string; depth?: number; title?: string }
        | undefined;
      const explicitParentToolId =
        typeof rawUpdateMeta?.parentToolUseId === 'string'
          ? rawUpdateMeta.parentToolUseId.trim()
          : '';
      const childParentId =
        (typeof ocChild?.id === 'string' ? ocChild.id.trim() : '') || explicitParentToolId;
      const childRole =
        (typeof ocChild?.title === 'string' && ocChild.title.trim()) ||
        (typeof rawUpdateMeta?.subagentRole === 'string' && rawUpdateMeta.subagentRole.trim()) ||
        'Subagent';

      if (childParentId) {
        let childState = turn.childSessions.get(childParentId);
        if (!childState) {
          childState = {
            role: childRole,
            thoughtBuffer: '',
            messageBuffer: '',
            announced: Boolean(explicitParentToolId) || turn.toolCallsById.has(childParentId)
          };
          turn.childSessions.set(childParentId, childState);
        } else if (childRole !== 'Subagent' && childState.role === 'Subagent') {
          childState.role = childRole;
        }
        // For OpenCode child sessions without a matching top-level toolCallId, emit a clean subagent anchor node
        if (!childState.announced && ocChild?.id) {
          childState.announced = true;
          flushTurnBuffers(turn);
          turn.ctx.emit({
            type: 'tool_call',
            title: `${turn.agentLabel} Subagent: ${childState.role}`,
            content: JSON.stringify(
              {
                role: childState.role,
                childSessionId: ocChild.id,
                parentSessionId: ocChild.parentID ?? null,
                depth: ocChild.depth ?? 1
              },
              null,
              2
            ),
            meta: {
              toolCallId: childParentId,
              toolName: 'subagent',
              stepType: 'subagent',
              subagentRole: childState.role,
              subagentType: 'child-session',
              childSessionId: ocChild.id,
              acpKind: 'other'
            }
          });
        }

        if (kind === 'agent_message_chunk' && text) {
          childState.messageBuffer += text;
          return;
        }
        if (kind === 'agent_thought_chunk' && text) {
          childState.thoughtBuffer += text;
          return;
        }
        if (kind === 'tool_call') {
          flushChildBuffer(turn, childParentId);
          const toolCallId = String(update.toolCallId ?? '');
          const toolName = String(update.name ?? update.title ?? toolCallId ?? 'tool');
          const acpKind = normalizeAcpToolKind(
            typeof update.kind === 'string' ? update.kind : null,
            toolName
          );
          const displayTitle = String(update.title ?? '');
          const locations = Array.isArray(update.locations) ? update.locations : [];
          const payload = update.args ?? update.rawInput ?? update;
          turn.ctx.emit({
            type: 'tool_call',
            title: `${turn.agentLabel} Subagent Tool: ${toolName}`,
            content: JSON.stringify(payload, null, 2).slice(0, 2400),
            meta: {
              parentToolUseId: childParentId,
              subagentRole: childState.role,
              ...(ocChild?.id ? { childSessionId: ocChild.id } : {}),
              ...(toolCallId ? { toolCallId } : {}),
              toolName,
              acpKind,
              ...(displayTitle ? { displayTitle } : {}),
              locations
            }
          });
          return;
        }
        if (kind === 'tool_call_update') {
          const status = String(update.status ?? '');
          if (status === 'completed' || status === 'failed' || status === 'error') {
            const toolCallId = String(update.toolCallId ?? '');
            const toolName = String(update.name ?? update.title ?? 'tool');
            const extractedOutput = extractAcpToolOutput(update.rawOutput, update.content, status);
            turn.ctx.emit({
              type: 'tool_result',
              title: `${turn.agentLabel} Subagent Result (${status})`,
              content: JSON.stringify({ output: extractedOutput }, null, 2).slice(0, 1800),
              meta: {
                parentToolUseId: childParentId,
                subagentRole: childState.role,
                ...(ocChild?.id ? { childSessionId: ocChild.id } : {}),
                ...(toolCallId ? { toolCallId } : {}),
                toolName,
                hasError: status !== 'completed'
              }
            });
          }
          return;
        }
      }

      if (kind === 'agent_message_chunk' && text) {
        if (turn.ctx.emitDelta) {
          turn.streamedMessage = true;
          turn.ctx.emitDelta({
            channel: 'message',
            title: `${turn.agentLabel} Response`,
            delta: text
          });
        } else {
          turn.messageBuffer += text;
        }
      } else if (kind === 'agent_thought_chunk' && text) {
        if (turn.ctx.emitDelta) {
          turn.streamedThought = true;
          turn.ctx.emitDelta({
            channel: 'thought',
            title: `${turn.agentLabel} Reasoning`,
            delta: text
          });
        } else {
          turn.thoughtBuffer += text;
        }
      } else if (kind === 'tool_call') {
        flushTurnBuffers(turn);
        const toolCallId = String(update.toolCallId ?? '');
        const toolName = String(update.name ?? update.title ?? toolCallId ?? 'tool');
        const acpKind = normalizeAcpToolKind(
          typeof update.kind === 'string' ? update.kind : null,
          toolName
        );
        const displayTitle = String(update.title ?? '');
        const locations = Array.isArray(update.locations) ? update.locations : [];
        const payload = update.args ?? update.rawInput ?? update;
        const isSubagentTool =
          /^(invoke_subagent|subagent|agent|task|spawn_agent|delegate_task|delegate|delegatetool|delegate_tool)$/i.test(
            toolName
          );
        const payloadObj =
          payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : null;
        const ompTasks =
          isSubagentTool && Array.isArray(payloadObj?.tasks)
            ? (payloadObj.tasks as Array<Record<string, unknown>>)
            : null;
        const subRole = isSubagentTool
          ? String(
              payloadObj?.role ??
                payloadObj?.Role ??
                payloadObj?.description ??
                payloadObj?.subagent_type ??
                (ompTasks && ompTasks.length > 0
                  ? ompTasks
                      .map((t) => String(t?.name ?? t?.agent ?? 'Subagent').trim())
                      .filter(Boolean)
                      .join(', ')
                  : '') ??
                displayTitle ??
                ''
            ).trim()
          : '';
        if (toolCallId) {
          turn.toolCallsById.set(toolCallId, {
            name: toolName,
            kind: acpKind,
            title: displayTitle,
            locations
          });
        }
        const ompPromptSummary =
          ompTasks && ompTasks.length > 0
            ? ompTasks
                .map((t) => {
                  const label = String(t?.name ?? t?.agent ?? 'task').trim();
                  const body = String(t?.task ?? '').trim();
                  return body ? `[${label}] ${body}` : `[${label}]`;
                })
                .join('\n')
            : '';
        const safeContent =
          isSubagentTool && payloadObj
            ? JSON.stringify(
                {
                  role: subRole || displayTitle || 'Subagent',
                  prompt: String(payloadObj.prompt ?? payloadObj.Prompt ?? ompPromptSummary).slice(
                    0,
                    1400
                  )
                },
                null,
                2
              )
            : serializeToolPayloadSafely(toolName, payload, 3000);
        const ompSubagents =
          ompTasks && ompTasks.length > 1
            ? ompTasks.map((t, idx) => ({
                role:
                  String(
                    t?.name ?? t?.id ?? t?.description ?? t?.agent ?? `Subagent ${idx + 1}`
                  ).trim() || `Subagent ${idx + 1}`,
                type_name: String(t?.agent ?? payloadObj?.agent ?? 'task').trim(),
                initial_prompt: String(
                  t?.task ?? t?.assignment ?? t?.prompt ?? t?.description ?? ''
                )
                  .trim()
                  .slice(0, 800)
              }))
            : null;
        turn.ctx.emit({
          type: 'tool_call',
          title:
            isSubagentTool && subRole
              ? `${turn.agentLabel} Subagent: ${subRole}`
              : `${turn.agentLabel} Tool: ${toolName}`,
          content: safeContent,
          meta: {
            ...(toolCallId ? { toolCallId } : {}),
            toolName,
            ...(isSubagentTool
              ? {
                  stepType: 'subagent',
                  ...(subRole ? { subagentRole: subRole } : {}),
                  ...(ompSubagents ? { subagentInfo: { subagents: ompSubagents } } : {})
                }
              : {}),
            acpKind,
            ...(displayTitle ? { displayTitle } : {}),
            locations
          }
        });
      } else if (kind === 'tool_call_update') {
        const toolCallId = String(update.toolCallId ?? '');
        const status = String(update.status ?? '');
        const prev = toolCallId ? turn.toolCallsById.get(toolCallId) : undefined;
        const toolName = String(update.name ?? prev?.name ?? update.title ?? prev?.title ?? 'tool');
        const acpKind = normalizeAcpToolKind(
          typeof update.kind === 'string' ? update.kind : (prev?.kind ?? null),
          toolName
        );
        const displayTitle = String(update.title ?? prev?.title ?? '');
        const locations = Array.isArray(update.locations)
          ? update.locations
          : (prev?.locations ?? []);
        if (toolCallId) {
          turn.toolCallsById.set(toolCallId, {
            name: toolName,
            kind: acpKind,
            title: displayTitle,
            locations
          });
        }
        if (status === 'completed' || status === 'failed' || status === 'error') {
          const extractedOutput = extractAcpToolOutput(update.rawOutput, update.content, status);
          turn.ctx.emit({
            type: 'tool_result',
            title: `${turn.agentLabel} Result (${status})`,
            content: serializeToolPayloadSafely(toolName, { output: extractedOutput }, 2400),
            meta: {
              ...(toolCallId ? { toolCallId } : {}),
              toolName,
              acpKind,
              ...(displayTitle ? { displayTitle } : {}),
              locations,
              hasError: status !== 'completed'
            }
          });
        }
      } else if (kind === 'usage_update') {
        const used = typeof update.used === 'number' ? update.used : null;
        const size = typeof update.size === 'number' ? update.size : null;
        if (used !== null && used > 0) {
          turn.peakUsedTokens = Math.max(turn.peakUsedTokens, used);
          turn.ctx.onUsage?.({
            contextUsedTokens: used,
            contextWindowSize: size,
            inputTokens: turn.peakUsedTokens
          });
        }
      } else if (kind === 'session_info_update') {
        if (typeof update.title === 'string' && update.title.trim()) {
          turn.ctx.onSessionTitle?.(update.title.trim());
        }
      } else if (kind === 'available_commands_update') {
        const rawCmds = Array.isArray(update.availableCommands)
          ? (update.availableCommands as Array<{
              name?: string;
              description?: string;
              input?: { hint?: string };
            }>)
          : [];
        const normalized = rawCmds
          .filter((c) => typeof c?.name === 'string' && c.name.trim().length > 0)
          .map((c) => ({
            name: c.name!.trim().replace(/^\//, ''),
            description: typeof c.description === 'string' ? c.description.trim() : undefined,
            inputHint: typeof c.input?.hint === 'string' ? c.input.hint.trim() : null
          }));
        if (normalized.length > 0) {
          turn.ctx.onCommandsUpdate?.(normalized);
        }
      } else if (kind === 'plan' && Array.isArray(update.entries)) {
        const summary = (update.entries as Array<{ content?: string; status?: string }>)
          .map((e) => `- [${e.status ?? 'pending'}] ${e.content ?? ''}`)
          .join('\n');
        turn.ctx.emit({
          type: 'thought',
          title: `${turn.agentLabel} Plan`,
          content: summary,
          meta: { acpKind: 'think', acpPlan: update.entries }
        });
      }
    }
  });

  const errRl = readline.createInterface({ input: child.stderr });
  errRl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    if (entry.activeTurn && isRateLimitText(trimmed)) {
      entry.activeTurn.ctx.emit({
        type: 'rate_limited',
        title: `${entry.activeTurn.agentLabel} Rate Limit`,
        content: trimmed
      });
    }
  });

  child.on('error', (err) => {
    entry.closed = true;
    if (acpSessionPool.get(key) === entry) {
      acpSessionPool.delete(key);
    }
    for (const [, waiter] of pending) {
      waiter.reject(err);
    }
    pending.clear();
  });

  child.on('close', (code) => {
    entry.closed = true;
    if (acpSessionPool.get(key) === entry) {
      acpSessionPool.delete(key);
    }
    if (entry.idleTimer) {
      clearTimeout(entry.idleTimer);
      entry.idleTimer = null;
    }
    for (const [, waiter] of pending) {
      waiter.reject(
        new Error(`${agentLabel} ACP process closed unexpectedly (code ${code ?? -1})`)
      );
    }
    pending.clear();
  });

  return entry;
}

/**
 * Persistent-pool-backed Agent Client Protocol (ACP) JSON-RPC 2.0 client over stdio.
 * Keeps warm ACP child processes alive across turns for instant follow-up latency,
 * with automatic idle eviction and clean abort recovery.
 */
export async function runAcpSession(options: AcpRunOptions): Promise<void> {
  const { command, args, agentLabel, ctx } = options;
  const envHash = hashEnvOverrides(ctx.envOverrides);
  const poolKey = ctx.sessionPoolKey
    ? `${ctx.sessionPoolKey}:${command}:${envHash}`
    : `${command}:${args.join(' ')}:${ctx.cwd}:${envHash}`;

  const permissionArgsKey = extractPermissionArgsKey(args);
  let entry = acpSessionPool.get(poolKey);
  let reused = false;

  if (
    entry &&
    !entry.closed &&
    !entry.activeTurn &&
    !entry.child.killed &&
    entry.child.exitCode === null &&
    entry.permissionArgsKey === permissionArgsKey &&
    entry.sessionId &&
    (!ctx.resumeSessionId || entry.sessionId === ctx.resumeSessionId)
  ) {
    reused = true;
    if (entry.idleTimer) {
      clearTimeout(entry.idleTimer);
      entry.idleTimer = null;
    }
  } else {
    if (entry && !entry.activeTurn) {
      evictPooledSession(poolKey, entry);
    }
    enforcePoolCapacity();
    entry = spawnPooledAcpProcess(poolKey, options);
    acpSessionPool.set(poolKey, entry);
  }

  const turn: ActiveTurnState = {
    ctx,
    agentLabel,
    acceptingUpdates: false,
    messageBuffer: '',
    thoughtBuffer: '',
    streamedMessage: false,
    streamedThought: false,
    peakUsedTokens: 0,
    toolCallsById: new Map(),
    childSessions: new Map()
  };
  entry.activeTurn = turn;

  const turnEntry = entry;
  let shouldEvict = false;
  let abortEvictTimer: ReturnType<typeof setTimeout> | null = null;
  const onAbort = () => {
    shouldEvict = true;
    try {
      if (turnEntry?.sessionId) {
        turnEntry.sendMessage({
          method: 'session/cancel',
          params: { sessionId: turnEntry.sessionId }
        });
      }
      abortEvictTimer = setTimeout(() => {
        abortEvictTimer = null;
        evictPooledSession(poolKey, turnEntry);
      }, 250);
      abortEvictTimer.unref?.();
    } catch {
      evictPooledSession(poolKey, turnEntry);
    }
  };
  ctx.signal.addEventListener('abort', onAbort, { once: true });

  try {
    ctx.onTransportUsed?.('acp');

    if (!reused) {
      const initRes = await entry.sendRequest('initialize', {
        protocolVersion: 1,
        clientCapabilities: {
          fs: { readTextFile: false, writeTextFile: false },
          terminal: false,
          _meta: {
            'opencode/child-session-updates': true
          }
        },
        clientInfo: { name: 'phasor', version: '0.1.0' },
        _meta: {
          'opencode/child-session-updates': true
        }
      });

      const agentCaps =
        (initRes.agentCapabilities as
          | {
              loadSession?: boolean;
              promptCapabilities?: { image?: boolean };
            }
          | undefined) ?? {};
      entry.supportsImagePrompt = Boolean(agentCaps.promptCapabilities?.image);
      let sessionId = '';
      let sessionMetaRes: Record<string, unknown> | null = null;

      if (ctx.resumeSessionId && agentCaps.loadSession !== false) {
        const loaded = await entry
          .sendRequest('session/load', {
            sessionId: ctx.resumeSessionId,
            cwd: ctx.cwd,
            mcpServers: ctx.mcpServers ?? []
          })
          .catch(() => null);
        if (loaded) {
          sessionId = String(loaded.sessionId ?? ctx.resumeSessionId);
          sessionMetaRes = loaded;
        }
      }

      if (!sessionId) {
        const sessionRes = await entry.sendRequest('session/new', {
          cwd: ctx.cwd,
          mcpServers: ctx.mcpServers ?? []
        });
        sessionId = String(sessionRes.sessionId ?? '');
        sessionMetaRes = sessionRes;
      }

      if (!sessionId) {
        throw new Error(`${agentLabel} ACP did not return a sessionId`);
      }
      if (!options.effortConfigId && Array.isArray(sessionMetaRes?.configOptions)) {
        const thoughtOpt = (sessionMetaRes.configOptions as Array<Record<string, unknown>>).find(
          (opt) =>
            opt && opt.category === 'thought_level' && typeof opt.id === 'string' && opt.id.trim()
        );
        if (thoughtOpt && typeof thoughtOpt.id === 'string') {
          entry.effortConfigId = thoughtOpt.id.trim();
        }
      }
      entry.sessionId = sessionId;
    }
    const sessionId = entry.sessionId;
    ctx.onSessionId?.(sessionId);

    const modelToSet = options.resolvedModel ?? ctx.model ?? null;
    if (modelToSet && modelToSet !== entry.lastModel) {
      await entry
        .sendRequest('session/set_model', {
          sessionId,
          modelId: modelToSet
        })
        .catch(() =>
          entry!
            .sendRequest('session/set_config_option', {
              sessionId,
              configId: 'model',
              value: options.baseModel ?? modelToSet
            })
            .catch(() => {})
        );
      entry.lastModel = modelToSet;
    }

    const mappedEffort = ctx.reasoningEffort
      ? (options.effortValueMap?.[ctx.reasoningEffort] ??
        (ctx.reasoningEffort === 'ultra' || ctx.reasoningEffort === 'max'
          ? 'xhigh'
          : ctx.reasoningEffort))
      : null;
    if (mappedEffort && mappedEffort !== entry.lastEffort) {
      await entry
        .sendRequest('session/set_config_option', {
          sessionId,
          configId: entry.effortConfigId,
          value: mappedEffort
        })
        .catch(() => {});
      entry.lastEffort = mappedEffort;
    }

    const mappedMode = ctx.executionMode
      ? (options.modeIdMap?.[ctx.executionMode] ??
        (ctx.executionMode === 'full-auto'
          ? 'auto'
          : ctx.executionMode === 'plan'
            ? 'plan'
            : ctx.executionMode === 'ask'
              ? 'default'
              : 'accept-edits'))
      : null;
    if (mappedMode && mappedMode !== entry.lastMode) {
      const withModeTimeout = <T>(p: Promise<T>): Promise<T | null> =>
        Promise.race([
          p,
          new Promise<null>((resolve) => {
            const timer = setTimeout(() => resolve(null), 3000);
            timer.unref?.();
          })
        ]);
      await withModeTimeout(
        entry
          .sendRequest('session/set_mode', {
            sessionId,
            modeId: mappedMode
          })
          .catch(() =>
            entry!
              .sendRequest('session/set_config_option', {
                sessionId,
                configId: 'mode',
                value: mappedMode
              })
              .catch(() => {})
          )
      );
      entry.lastMode = mappedMode;
    }

    turn.acceptingUpdates = true;
    const promptBlocks: Array<Record<string, unknown>> = [{ type: 'text', text: ctx.prompt }];
    if (entry.supportsImagePrompt) {
      const allowedImageExts = new Map<string, string>([
        ['.png', 'image/png'],
        ['.jpg', 'image/jpeg'],
        ['.jpeg', 'image/jpeg'],
        ['.webp', 'image/webp'],
        ['.gif', 'image/gif']
      ]);
      const allowedRoots: string[] = [];
      for (const candidateRoot of [
        ctx.cwd,
        path.join(process.env.PHASOR_DATA_DIR || path.join(os.homedir(), '.phasor'), 'attachments')
      ]) {
        try {
          if (candidateRoot && fs.existsSync(candidateRoot)) {
            allowedRoots.push(fs.realpathSync(candidateRoot));
          }
        } catch {
          // Ignore inaccessible root
        }
      }
      const imgMatches = [...ctx.prompt.matchAll(/\[Attached Image:[^\]]*\]\s*([^\r\n]+)/gi)];
      for (const m of imgMatches.slice(0, 6)) {
        const rawPath = (m[1] ?? '').trim().replace(/^["']|["']$/g, '');
        if (!rawPath) continue;
        try {
          const ext = path.extname(rawPath).toLowerCase();
          const mimeType = allowedImageExts.get(ext);
          if (!mimeType) continue;
          if (!fs.existsSync(rawPath)) continue;
          const realPath = fs.realpathSync(rawPath);
          const insideAllowedRoot = allowedRoots.some((root) => {
            const rel = path.relative(root, realPath);
            return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
          });
          if (!insideAllowedRoot) continue;
          const stat = fs.statSync(realPath);
          if (!stat.isFile() || stat.size > 12 * 1024 * 1024) continue;
          promptBlocks.push({
            type: 'image',
            data: fs.readFileSync(realPath).toString('base64'),
            mimeType
          });
        } catch {
          // Skip unreadable attachment
        }
      }
    }
    const promptRes = await entry.sendRequest('session/prompt', {
      sessionId,
      prompt: promptBlocks
    });
    const usageObj = promptRes?.usage as Record<string, unknown> | undefined;
    if (usageObj) {
      const inTok =
        typeof usageObj.inputTokens === 'number'
          ? usageObj.inputTokens
          : typeof usageObj.input_tokens === 'number'
            ? usageObj.input_tokens
            : null;
      const outTok =
        typeof usageObj.outputTokens === 'number'
          ? usageObj.outputTokens
          : typeof usageObj.output_tokens === 'number'
            ? usageObj.output_tokens
            : null;
      if (inTok !== null || outTok !== null) {
        ctx.onUsage?.({ inputTokens: inTok, outputTokens: outTok });
      }
    }

    flushTurnBuffers(turn);
    const stopReason =
      typeof promptRes?.stopReason === 'string' ? promptRes.stopReason.toLowerCase() : '';
    if (stopReason === 'cancelled' || ctx.signal.aborted) {
      shouldEvict = true;
      throw new Error('Run cancelled by user');
    }
  } catch (err) {
    shouldEvict = true;
    throw err;
  } finally {
    ctx.signal.removeEventListener('abort', onAbort);
    if (abortEvictTimer) {
      clearTimeout(abortEvictTimer);
      abortEvictTimer = null;
    }
    turnEntry.activeTurn = null;
    if (
      shouldEvict ||
      turnEntry.closed ||
      ctx.signal.aborted ||
      acpSessionPool.get(poolKey) !== turnEntry
    ) {
      evictPooledSession(poolKey, turnEntry);
    } else {
      scheduleIdleEviction(turnEntry);
    }
  }
}

export interface AcpProbeOptions {
  command: string;
  args: string[];
  envOverrides?: Record<string, string>;
  cwd?: string;
  timeoutMs?: number;
}

/**
 * Perform a lightweight ACP `initialize` handshake to verify that an external CLI
 * speaks the Phasor ACP JSON-RPC 2.0 standard over stdio.
 */
export async function probeAcpAgent(options: AcpProbeOptions): Promise<AcpProbeResult> {
  const startedAt = Date.now();
  const timeoutMs = options.timeoutMs ?? 8000;
  const target = resolveSpawnTarget(options.command, options.args);

  return new Promise<AcpProbeResult>((resolve) => {
    let settled = false;
    const finish = (result: AcpProbeResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        killChildProcessTree(child);
      } catch {
        // Ignore cleanup errors
      }
      resolve(result);
    };

    const probeEnvOverrides =
      target.command === process.execPath && process.versions.electron
        ? { ...(options.envOverrides ?? {}), ELECTRON_RUN_AS_NODE: '1' }
        : (options.envOverrides ?? {});
    const child = spawn(target.command, target.args, {
      cwd: options.cwd ?? process.cwd(),
      env: buildSubprocessEnv(probeEnvOverrides),
      shell: target.shell,
      detached: process.platform !== 'win32',
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe']
    });
    child.stdin.on('error', () => {
      // Ignore EPIPE/EOF on probe shutdown
    });

    const stderrLines: string[] = [];
    const errRl = readline.createInterface({ input: child.stderr });
    errRl.on('line', (line) => {
      const trimmed = line.trim();
      if (trimmed && stderrLines.length < 6) stderrLines.push(trimmed);
    });

    const outRl = readline.createInterface({ input: child.stdout });
    outRl.on('line', (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      try {
        const msg = JSON.parse(trimmed) as JsonRpcResponse;
        if (msg.id === 1) {
          if (msg.error) {
            finish({
              ok: false,
              latencyMs: Date.now() - startedAt,
              protocolVersion: null,
              agentName: null,
              agentVersion: null,
              loadSession: false,
              detail: msg.error.message ?? JSON.stringify(msg.error)
            });
            return;
          }
          const res = msg.result ?? {};
          const agentInfo =
            (res.agentInfo as { name?: string; version?: string } | undefined) ?? {};
          const agentCaps = (res.agentCapabilities as { loadSession?: boolean } | undefined) ?? {};
          finish({
            ok: true,
            latencyMs: Date.now() - startedAt,
            protocolVersion: typeof res.protocolVersion === 'number' ? res.protocolVersion : 1,
            agentName: typeof agentInfo.name === 'string' ? agentInfo.name : null,
            agentVersion: typeof agentInfo.version === 'string' ? agentInfo.version : null,
            loadSession: Boolean(agentCaps.loadSession),
            detail: `ACP handshake OK (${agentInfo.name ?? options.command}${agentInfo.version ? ` v${agentInfo.version}` : ''})`
          });
        }
      } catch {
        // Ignore non-JSON preamble lines
      }
    });

    child.on('error', (err) => {
      finish({
        ok: false,
        latencyMs: Date.now() - startedAt,
        protocolVersion: null,
        agentName: null,
        agentVersion: null,
        loadSession: false,
        detail: err.message
      });
    });

    child.on('close', (code) => {
      finish({
        ok: false,
        latencyMs: Date.now() - startedAt,
        protocolVersion: null,
        agentName: null,
        agentVersion: null,
        loadSession: false,
        detail:
          stderrLines.join(' | ') ||
          `Process exited with code ${code ?? -1} before ACP initialize response`
      });
    });

    const timer = setTimeout(() => {
      finish({
        ok: false,
        latencyMs: Date.now() - startedAt,
        protocolVersion: null,
        agentName: null,
        agentVersion: null,
        loadSession: false,
        detail: stderrLines.join(' | ') || `ACP initialize timed out after ${timeoutMs}ms`
      });
    }, timeoutMs);

    try {
      child.stdin.write(
        `${JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {
            protocolVersion: 1,
            clientCapabilities: {
              fs: { readTextFile: false, writeTextFile: false },
              terminal: false
            },
            clientInfo: { name: 'phasor', version: '0.1.0' }
          }
        })}\n`
      );
    } catch (err) {
      finish({
        ok: false,
        latencyMs: Date.now() - startedAt,
        protocolVersion: null,
        agentName: null,
        agentVersion: null,
        loadSession: false,
        detail: err instanceof Error ? err.message : String(err)
      });
    }
  });
}
