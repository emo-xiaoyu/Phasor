import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ReasoningEffort } from '@phasor/protocol';
import { getCachedAgents } from './discovery.js';
import { activateAntigravityCredentialsFromSlot } from './lifecycle.js';
import { isRateLimitText, spawnLineStream } from './process-helper.js';
import { runAcpSession } from './transports/acp.js';
import type { AdapterRunContext, AgentAdapter } from './types.js';

const LEGACY_MODEL_MAP: Record<string, string> = {
  'gemini-4-argon': 'gemini-pro-orchestrator-argon'
};

export const ANTIGRAVITY_ACP_MODE_MAP = {
  plan: 'plan',
  'accept-edits': 'accept-edits',
  'full-auto': 'accept-edits',
  ask: 'default'
} as const;

export function buildAntigravityAcpArgs(
  cwd: string,
  executionMode?: AdapterRunContext['executionMode']
): string[] {
  const effectiveMode = executionMode ?? 'full-auto';
  return [
    'acp',
    '--add-dir',
    cwd,
    ...(effectiveMode === 'full-auto' ? ['--dangerously-skip-permissions'] : [])
  ];
}

function resolveAntigravityCliModel(
  modelInput: string | null | undefined,
  effort: ReasoningEffort | undefined
): string {
  const raw = modelInput ? (LEGACY_MODEL_MAP[modelInput] ?? modelInput) : 'gemini-4-neon';
  const discoveredModels =
    getCachedAgents()?.find((a) => a.id === 'antigravity')?.models ??
    antigravityAdapter.models ??
    [];

  const matchedFamily = discoveredModels.find((m) => m.id === raw);
  if (matchedFamily?.effortVariantMap) {
    const map = matchedFamily.effortVariantMap;
    const preferred = effort ? map[effort] : undefined;
    if (preferred) return preferred;
    for (const fallback of ['medium', 'high', 'low', 'xhigh', 'max'] as const) {
      if (map[fallback]) return map[fallback];
    }
  }

  return raw;
}

const AGY_AUTH_ERROR_RE =
  /not logged into antigravity|please sign in|triggering interactive oauth|starting oauth authentication|unauthenticated|sign-in required|login required/i;

export class AntigravityAuthRequiredError extends Error {
  constructor() {
    super(
      'Antigravity CLI 尚未登录（或登录已失效）。为避免反复弹出浏览器，Phasor 已停止本次执行；请在「设置中心 → 外部智能体与引擎 → Antigravity」点击「浏览器登录账号」完成登录后重试。'
    );
    this.name = 'AntigravityAuthRequiredError';
  }
}

function isAgyAuthError(err: unknown): boolean {
  if (err instanceof AntigravityAuthRequiredError) return true;
  const msg = err instanceof Error ? err.message : String(err);
  return AGY_AUTH_ERROR_RE.test(msg);
}

export const antigravityAdapter: AgentAdapter = {
  id: 'antigravity',
  label: 'Antigravity (agy)',
  mode: 'cli',
  transport: 'acp',
  tier: 'primary',
  acpProtocolMode: 'native_acp',
  acpCommandArgs: ['acp'],
  capabilities: {
    supportsEffort: true,
    supportsMode: true,
    supportsResume: true,
    supportsFork: true,
    supportsApproval: true,
    supportsAcpFallback: true,
    supportedTransports: ['acp', 'native']
  },
  commandName: 'agy',
  defaultModel: 'gemini-4-neon',
  models: [
    {
      id: 'gemini-4-neon',
      label: 'Gemini 4 Neon',
      isDefault: true,
      supportedEfforts: ['low', 'medium', 'high', 'xhigh'],
      effortVariantMap: {
        low: 'gemini-4-neon-low',
        medium: 'gemini-4-neon-medium',
        high: 'gemini-4-neon-high',
        xhigh: 'gemini-4-neon-xhigh'
      }
    },
    {
      id: 'gemini-4-carbon',
      label: 'Gemini 4 Carbon',
      isDefault: false,
      supportedEfforts: ['low', 'medium', 'high'],
      effortVariantMap: {
        low: 'gemini-4-carbon-low',
        medium: 'gemini-4-carbon-medium',
        high: 'gemini-4-carbon-high'
      }
    },
    {
      id: 'gemini-4-hydrogen',
      label: 'Gemini 4 Hydrogen',
      isDefault: false,
      supportedEfforts: ['low', 'medium', 'high', 'xhigh'],
      effortVariantMap: {
        low: 'gemini-4-hydrogen-low',
        medium: 'gemini-4-hydrogen-medium',
        high: 'gemini-4-hydrogen-high',
        xhigh: 'gemini-4-hydrogen-xhigh'
      }
    },
    {
      id: 'claude-opus-5-5',
      label: 'Claude Opus 5.5',
      isDefault: false,
      supportedEfforts: ['medium', 'high'],
      effortVariantMap: {
        medium: 'claude-opus-5-5-medium',
        high: 'claude-opus-5-5-high'
      }
    },
    {
      id: 'claude-sonnet-5-5',
      label: 'Claude Sonnet 5.5',
      isDefault: false,
      supportedEfforts: ['medium', 'high'],
      effortVariantMap: {
        medium: 'claude-sonnet-5-5-medium',
        high: 'claude-sonnet-5-5-high'
      }
    },
    {
      id: 'gemini-pro-orchestrator-neon',
      label: 'Orchestrator (Neon)',
      isDefault: false,
      supportedEfforts: []
    },
    {
      id: 'gemini-pro-orchestrator',
      label: 'Orchestrator (Carbon)',
      isDefault: false,
      supportedEfforts: []
    }
  ],
  async run(ctx) {
    // Never spawn agy when discovery already knows it is signed out: native print mode
    // would launch an interactive OAuth browser window on every attempt.
    if (ctx.providerConfig) {
      throw new Error(
        `Antigravity CLI uses Google OAuth and does not support third-party provider "${ctx.providerConfig.name}".`
      );
    }
    const dataDir = process.env.PHASOR_DATA_DIR || path.join(os.homedir(), '.phasor');
    const activeSlotMarker = path.join(os.homedir(), '.gemini', '.phasor-active-agy-slot');
    if (ctx.envOverrides.PHASOR_AGY_SLOT_DIR) {
      activateAntigravityCredentialsFromSlot(dataDir, ctx.envOverrides.PHASOR_AGY_SLOT_DIR);
    } else if (fs.existsSync(activeSlotMarker)) {
      activateAntigravityCredentialsFromSlot(dataDir, null);
    }
    const cachedAgy = getCachedAgents()?.find((a) => a.id === 'antigravity');
    if (cachedAgy?.authStatus === 'unauthenticated' && !ctx.envOverrides.PHASOR_AGY_SLOT_DIR) {
      throw new AntigravityAuthRequiredError();
    }
    const effectiveModel = resolveAntigravityCliModel(ctx.model, ctx.reasoningEffort);
    const baseModel = ctx.model ? (LEGACY_MODEL_MAP[ctx.model] ?? ctx.model) : 'gemini-4-neon';

    const effectiveMode = ctx.executionMode ?? 'full-auto';
    // Default to ACP full-duplex mode unless native stream-json is explicitly selected
    if (ctx.preferredTransport !== 'native') {
      const acpArgs = buildAntigravityAcpArgs(ctx.cwd, effectiveMode);
      try {
        ctx.onTransportUsed?.('acp');
        await runAcpSession({
          command: 'agy',
          args: acpArgs,
          agentLabel: 'Antigravity',
          resolvedModel: effectiveModel,
          baseModel,
          modeIdMap: ANTIGRAVITY_ACP_MODE_MAP,
          ctx: { ...ctx, executionMode: effectiveMode }
        });
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (isAgyAuthError(err)) {
          throw new AntigravityAuthRequiredError();
        }
        if (ctx.signal.aborted || isRateLimitText(msg) || ctx.autoAcpFallback === false) {
          throw err;
        }
        ctx.emit({
          type: 'thought',
          title: 'Transport Fallback -> Stream-JSON',
          content: `ACP session exited (${msg}); falling back to native stream-json.`
        });
      }
    }

    ctx.onTransportUsed?.('stream-json');
    let sawOutput = false;
    let sawRateLimit = false;
    let streamedResponse = false;
    let streamedThought = false;

    const cliMode = effectiveMode === 'plan' ? 'plan' : 'accept-edits';

    const args = [
      '-p',
      ctx.prompt,
      '--output-format',
      'stream-json',
      '--mode',
      cliMode,
      '--add-dir',
      ctx.cwd,
      '--model',
      effectiveModel
    ];
    if (effectiveMode === 'full-auto') {
      args.push('--dangerously-skip-permissions');
    }
    // Note: agy model IDs already encode effort tiers (-low/-medium/-high/-xhigh);
    // passing --effort alongside --model causes agy CLI to exit with an error.
    if (ctx.resumeSessionId) {
      args.push('--conversation', ctx.resumeSessionId);
    }

    let autoDeniedReason: string | null = null;
    let authRequired = false;
    const nativeController = new AbortController();
    const forwardAbort = () => nativeController.abort();
    ctx.signal.addEventListener('abort', forwardAbort, { once: true });
    const flagAuthRequired = (text: string) => {
      if (!authRequired && AGY_AUTH_ERROR_RE.test(text)) {
        authRequired = true;
        nativeController.abort();
      }
    };

    const exitCode = await spawnLineStream({
      command: 'agy',
      args,
      cwd: ctx.cwd,
      envOverrides: ctx.envOverrides,
      signal: nativeController.signal,
      onStdoutLine(line) {
        const trimmed = line.trim();
        if (!trimmed) return;
        flagAuthRequired(trimmed);
        if (authRequired) return;
        sawOutput = true;
        try {
          const obj = JSON.parse(trimmed) as Record<string, unknown>;
          const evKind = String(obj.event ?? obj.type ?? '');
          const sid = obj.session_id ?? obj.conversation_id;
          if (typeof sid === 'string' && sid) {
            ctx.onSessionId?.(sid);
          }

          if (evKind === 'init') {
            return;
          }

          if (evKind === 'step_update') {
            const step = (obj.step_update as Record<string, unknown> | undefined) ?? {};
            if (typeof step.conversation_id === 'string' && step.conversation_id) {
              ctx.onSessionId?.(step.conversation_id);
            }
            const stepType = String(step.step_type ?? '');
            const state = String(step.state ?? '');
            const textDelta = typeof step.text_delta === 'string' ? step.text_delta : '';
            const thinkDelta =
              typeof step.thinking_delta === 'string'
                ? step.thinking_delta
                : typeof step.thought_delta === 'string'
                  ? step.thought_delta
                  : '';

            if (stepType === 'thinking' || stepType === 'thought') {
              const reasoningDelta = thinkDelta || textDelta;
              if (reasoningDelta && ctx.emitDelta) {
                streamedThought = true;
                ctx.emitDelta({
                  channel: 'thought',
                  title: 'Antigravity Thinking',
                  delta: reasoningDelta,
                  done: state === 'DONE'
                });
              } else if (state === 'DONE' && streamedThought && ctx.emitDelta) {
                ctx.emitDelta({
                  channel: 'thought',
                  title: 'Antigravity Thinking',
                  delta: '',
                  done: true
                });
                streamedThought = false;
              }
            } else if (thinkDelta && ctx.emitDelta) {
              streamedThought = true;
              ctx.emitDelta({
                channel: 'thought',
                title: 'Antigravity Thinking',
                delta: thinkDelta,
                done: state === 'DONE'
              });
            } else if (stepType === 'agent_response') {
              if (textDelta && ctx.emitDelta) {
                streamedResponse = true;
                ctx.emitDelta({
                  channel: 'message',
                  title: 'Antigravity Response',
                  delta: textDelta,
                  done: state === 'DONE'
                });
              } else if (state === 'DONE' && streamedResponse && ctx.emitDelta) {
                ctx.emitDelta({
                  channel: 'message',
                  title: 'Antigravity Response',
                  delta: '',
                  done: true
                });
                streamedResponse = false;
              }
            } else if (stepType && stepType !== 'user_input') {
              const toolName = String(
                step.tool_name ??
                  (step.tool_info as { name?: string } | undefined)?.name ??
                  step.subagent_type ??
                  step.name ??
                  stepType
              );
              const detail = JSON.stringify(step.tool_info ?? step.input ?? step, null, 2).slice(
                0,
                4000
              );
              const hasError = Boolean(step.error) || state === 'ERROR' || state === 'FAILED';
              const stepMeta: Record<string, unknown> = {
                toolName,
                stepType,
                ...(step.step_index !== undefined ? { stepIndex: step.step_index } : {}),
                ...(step.subagent_info ? { subagentInfo: step.subagent_info } : {})
              };
              if (state === 'DONE' || hasError) {
                ctx.emit({
                  type: 'tool_result',
                  title: hasError
                    ? `Antigravity Tool Error: ${toolName}`
                    : `Antigravity Tool Done: ${toolName}`,
                  content: detail,
                  meta: { ...stepMeta, hasError }
                });
              } else {
                ctx.emit({
                  type: 'tool_call',
                  title: `Antigravity Tool: ${toolName}`,
                  content: detail,
                  meta: stepMeta
                });
              }
            }
            return;
          }

          if (evKind === 'result') {
            const resObj = obj.result as
              | {
                  response?: string;
                  conversation_id?: string;
                  status?: string;
                  usage?: { input_tokens?: number; output_tokens?: number };
                }
              | undefined;
            if (resObj?.conversation_id) {
              ctx.onSessionId?.(resObj.conversation_id);
            }
            if (resObj?.usage) {
              const inTok =
                typeof resObj.usage.input_tokens === 'number' ? resObj.usage.input_tokens : null;
              const outTok =
                typeof resObj.usage.output_tokens === 'number' ? resObj.usage.output_tokens : null;
              if (inTok !== null || outTok !== null) {
                ctx.onUsage?.({ inputTokens: inTok, outputTokens: outTok });
              }
            }
            if (streamedThought && ctx.emitDelta) {
              ctx.emitDelta({
                channel: 'thought',
                title: 'Antigravity Thinking',
                delta: '',
                done: true
              });
              streamedThought = false;
            }
            if (streamedResponse && ctx.emitDelta) {
              ctx.emitDelta({
                channel: 'message',
                title: 'Antigravity Response',
                delta: '',
                done: true
              });
              streamedResponse = false;
              return;
            }
            const finalStr =
              typeof resObj?.response === 'string'
                ? resObj.response
                : typeof obj.result === 'string'
                  ? obj.result
                  : '';
            if (finalStr.trim()) {
              ctx.emit({
                type: 'message',
                title: 'Antigravity Response',
                content: finalStr.trim()
              });
            }
            return;
          }

          if (evKind === 'assistant') {
            const msg = obj.message as
              | {
                  content?: Array<{
                    type?: string;
                    text?: string;
                    thinking?: string;
                    name?: string;
                    input?: unknown;
                  }>;
                }
              | undefined;
            for (const block of msg?.content ?? []) {
              if (block.type === 'thinking' && (block.thinking || block.text)) {
                ctx.emit({
                  type: 'thought',
                  title: 'Antigravity Thinking',
                  content: String(block.thinking ?? block.text ?? '')
                });
              } else if (block.type === 'text' && block.text) {
                ctx.emit({
                  type: 'message',
                  title: 'Antigravity Response',
                  content: block.text
                });
              } else if (block.type === 'tool_use') {
                ctx.emit({
                  type: 'tool_call',
                  title: `Antigravity Tool: ${block.name ?? 'tool'}`,
                  content: JSON.stringify(block.input ?? {}, null, 2)
                });
              }
            }
          } else if (evKind === 'error') {
            const errMsg = String(obj.message ?? obj.error ?? trimmed);
            ctx.emit({
              type: isRateLimitText(errMsg) ? 'rate_limited' : 'error',
              title: 'Antigravity Error',
              content: errMsg
            });
          } else if (typeof obj.text === 'string' && obj.text.trim()) {
            ctx.emit({
              type: 'message',
              title: 'Antigravity Output',
              content: obj.text
            });
          }
        } catch {
          ctx.emit({ type: 'message', title: 'Antigravity Output', content: trimmed });
        }
      },
      onStderrLine(line) {
        const trimmed = line.trim();
        if (!trimmed) return;
        flagAuthRequired(trimmed);
        if (authRequired) return;
        if (isRateLimitText(trimmed)) {
          sawRateLimit = true;
          ctx.emit({ type: 'rate_limited', title: 'Antigravity Quota Limit', content: trimmed });
        } else if (/auto-denied|no output produced/i.test(trimmed)) {
          autoDeniedReason = trimmed;
          ctx.emit({
            type: 'error',
            title: 'Antigravity Permission Denied',
            content: `${trimmed}\n（提示：请在下方模式中选择「全自动执行」以自动授予 headless 工具权限）`
          });
        } else if (/^warning:\s+--mode\b/i.test(trimmed)) {
          return;
        } else {
          ctx.emit({ type: 'thought', title: 'Antigravity Log', content: trimmed });
        }
      }
    });

    ctx.signal.removeEventListener('abort', forwardAbort);
    if (authRequired) {
      throw new AntigravityAuthRequiredError();
    }

    if (autoDeniedReason && exitCode === 0 && !ctx.signal.aborted) {
      throw new Error(autoDeniedReason);
    }

    if (exitCode !== 0 && !ctx.signal.aborted) {
      // Automatic fallback from native stream-json to standard ACP when native execution fails
      if (!sawRateLimit && ctx.autoAcpFallback !== false) {
        ctx.emit({
          type: 'thought',
          title: 'Transport Auto-Fallback -> ACP',
          content: `Native agy stream-json exited with code ${exitCode}. Falling back seamlessly to agy ACP session.`
        });
        ctx.onTransportUsed?.('acp');
        await runAcpSession({
          command: 'agy',
          args: buildAntigravityAcpArgs(ctx.cwd, effectiveMode),
          agentLabel: 'Antigravity (ACP Fallback)',
          resolvedModel: effectiveModel,
          baseModel,
          modeIdMap: ANTIGRAVITY_ACP_MODE_MAP,
          ctx
        });
        return;
      }
      throw new Error(`agy CLI exited with code ${exitCode}${sawOutput ? '' : ' (no output)'}`);
    }
  }
};
