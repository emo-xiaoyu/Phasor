import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { normalizeAcpToolKind } from './acp-registry.js';
import { isRateLimitText, spawnLineStream } from './process-helper.js';
import {
  inferProviderModelSpec,
  normalizeAnthropicSdkBaseUrl,
  normalizeOpenAiBaseUrl,
  parseTokenSpecCount,
  stripProviderPrefix,
  toProviderSlug
} from './provider-helper.js';
import type { AgentAdapter } from './types.js';

const PHASOR_PI_EXTENSION_SOURCE = `export default function (pi) {
  const raw = process.env.PHASOR_PI_PROVIDER_SPEC;
  if (!raw) return;
  const spec = JSON.parse(raw);
  pi.registerProvider(spec.providerId, {
    name: spec.name,
    baseUrl: spec.baseUrl,
    api: spec.api,
    apiKey: '$PHASOR_PROVIDER_API_KEY',
    authHeader: true,
    models: spec.models
  });
}
`;

function ensurePhasorPiExtensionFile(): string {
  const extDir = path.join(os.homedir(), '.phasor', 'pi-extensions');
  fs.mkdirSync(extDir, { recursive: true });
  const extFile = path.join(extDir, 'phasor-provider.mjs');
  if (!fs.existsSync(extFile) || fs.readFileSync(extFile, 'utf8') !== PHASOR_PI_EXTENSION_SOURCE) {
    fs.writeFileSync(extFile, PHASOR_PI_EXTENSION_SOURCE, 'utf8');
  }
  return extFile;
}

function resolvePiSessionFile(resumeSessionId?: string | null): string {
  if (resumeSessionId && resumeSessionId.trim()) {
    return resumeSessionId;
  }
  const sessionsDir = path.join(os.homedir(), '.phasor', 'pi-sessions');
  fs.mkdirSync(sessionsDir, { recursive: true });
  return path.join(sessionsDir, `pi-${crypto.randomUUID()}.jsonl`);
}

export const piAdapter: AgentAdapter = {
  id: 'pi',
  label: 'Pi CLI',
  mode: 'cli',
  transport: 'stream-json',
  tier: 'primary',
  acpProtocolMode: 'hybrid_bridge',
  capabilities: {
    supportsEffort: true,
    supportsMode: false,
    supportsResume: true,
    supportsFork: true,
    supportsApproval: false,
    supportsAcpFallback: false,
    supportedTransports: ['native']
  },
  commandName: 'pi',
  defaultModel: 'sonnet',
  models: [
    { id: 'sonnet', label: 'Claude Sonnet', isDefault: true, supportedEfforts: ['low', 'medium', 'high', 'xhigh'] },
    { id: 'sonnet:high', label: 'Sonnet · High Thinking', isDefault: false, supportedEfforts: ['low', 'medium', 'high', 'xhigh'] },
    { id: 'openai/gpt-5.4', label: 'GPT-5.4', isDefault: false, supportedEfforts: ['low', 'medium', 'high', 'xhigh'] },
    { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro', isDefault: false, supportedEfforts: ['low', 'medium', 'high', 'xhigh'] }
  ],
  async run(ctx) {
    ctx.onTransportUsed?.('stream-json');

    const sessionFile = resolvePiSessionFile(ctx.resumeSessionId);
    ctx.onSessionId?.(sessionFile);

    const args = ['-p', ctx.prompt, '--mode', 'json', '--session', sessionFile];
    const piEnvOverrides: Record<string, string> = { ...ctx.envOverrides };
    let allowThinkingFlag = true;

    if (ctx.providerConfig) {
      const providerSlug = toProviderSlug(ctx.providerConfig.id);
      const rawModelId = stripProviderPrefix(
        ctx.model || ctx.providerConfig.defaultModelId || ctx.providerConfig.models[0]?.id || '',
        providerSlug
      );
      const api =
        ctx.providerConfig.protocol === 'anthropic' ? 'anthropic-messages' : 'openai-completions';
      const baseUrl =
        ctx.providerConfig.protocol === 'anthropic'
          ? normalizeAnthropicSdkBaseUrl(ctx.providerConfig.baseUrl)
          : normalizeOpenAiBaseUrl(ctx.providerConfig.baseUrl);

      const normalizedModels = ctx.providerConfig.models
        .filter((m) => m.id.trim().length > 0)
        .map((m) => inferProviderModelSpec(m));

      if (rawModelId && !normalizedModels.some((m) => m.id === rawModelId)) {
        normalizedModels.push(
          inferProviderModelSpec({
            id: rawModelId,
            label: rawModelId,
            contextWindow: '128k',
            maxOutput: '16k',
            reasoningEfforts: [],
            supportsVision: false
          })
        );
      }

      const specModels = normalizedModels.map((m) => ({
        id: m.id,
        name: m.label?.trim() || m.id,
        reasoning: (m.reasoningEfforts?.length ?? 0) > 0,
        input: m.supportsVision ? ['text', 'image'] : ['text'],
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
        contextWindow: parseTokenSpecCount(m.contextWindow, 128000),
        maxTokens: parseTokenSpecCount(m.maxOutput, 16384)
      }));

      const activeSpecModel = specModels.find((m) => m.id === rawModelId) ?? specModels[0];
      allowThinkingFlag = Boolean(activeSpecModel?.reasoning);

      const extPath = ensurePhasorPiExtensionFile();
      args.push('-e', extPath, '--provider', providerSlug);
      if (rawModelId) {
        args.push('--model', rawModelId);
      }

      piEnvOverrides.PHASOR_PI_PROVIDER_SPEC = JSON.stringify({
        providerId: providerSlug,
        name: ctx.providerConfig.name,
        baseUrl,
        api,
        models: specModels
      });
      piEnvOverrides.PHASOR_PROVIDER_API_KEY = ctx.providerConfig.apiKey;
    } else {
      if (ctx.envOverrides.PHASOR_PI_PROVIDER && (!ctx.model || !ctx.model.includes('/'))) {
        args.push('--provider', ctx.envOverrides.PHASOR_PI_PROVIDER);
      }
      if (ctx.model) {
        args.push('--model', ctx.model);
      }
    }

    if (ctx.reasoningEffort && allowThinkingFlag) {
      args.push(
        '--thinking',
        ctx.reasoningEffort === 'max' || ctx.reasoningEffort === 'ultra' ? 'xhigh' : ctx.reasoningEffort
      );
    }

    let streamedMessage = false;
    let streamedThought = false;
    let fatalPiError: string | null = null;
    let sawRateLimit = false;

    const flushStreams = () => {
      if (streamedThought && ctx.emitDelta) {
        ctx.emitDelta({ channel: 'thought', title: 'Pi Thinking', delta: '', done: true });
        streamedThought = false;
      }
      if (streamedMessage && ctx.emitDelta) {
        ctx.emitDelta({ channel: 'message', title: 'Pi Response', delta: '', done: true });
        streamedMessage = false;
      }
    };

    const exitCode = await spawnLineStream({
      command: 'pi',
      args,
      cwd: ctx.cwd,
      envOverrides: piEnvOverrides,
      signal: ctx.signal,
      onStdoutLine(line) {
        const trimmed = line.trim();
        if (!trimmed) return;
        try {
          const obj = JSON.parse(trimmed) as Record<string, unknown>;
          const type = String(obj.type ?? '');

          if (type === 'message_update') {
            const ev = obj.assistantMessageEvent as { type?: string; delta?: string } | undefined;
            if (ev?.type === 'text_delta' && ev.delta && ctx.emitDelta) {
              fatalPiError = null;
              sawRateLimit = false;
              streamedMessage = true;
              ctx.emitDelta({ channel: 'message', title: 'Pi Response', delta: ev.delta });
            } else if (ev?.type === 'thinking_delta' && ev.delta && ctx.emitDelta) {
              fatalPiError = null;
              sawRateLimit = false;
              streamedThought = true;
              ctx.emitDelta({ channel: 'thought', title: 'Pi Thinking', delta: ev.delta });
            }
          } else if (type === 'auto_retry_end') {
            if (obj.success === true) {
              fatalPiError = null;
              sawRateLimit = false;
            }
          } else if (type === 'message_end' || type === 'turn_end' || type === 'assistant_message') {
            const hadStreamed = streamedMessage;
            flushStreams();

            const msg = obj.message as {
              role?: string;
              stopReason?: string;
              errorMessage?: string;
              usage?: { input?: number; output?: number; input_tokens?: number; output_tokens?: number };
              content?: Array<{ type?: string; text?: string; thinking?: string }>;
            } | undefined;

            if (msg?.role && msg.role !== 'assistant') {
              return;
            }

            if (msg?.usage) {
              const inTok =
                typeof msg.usage.input === 'number'
                  ? msg.usage.input
                  : typeof msg.usage.input_tokens === 'number'
                    ? msg.usage.input_tokens
                    : null;
              const outTok =
                typeof msg.usage.output === 'number'
                  ? msg.usage.output
                  : typeof msg.usage.output_tokens === 'number'
                    ? msg.usage.output_tokens
                    : null;
              if (inTok !== null || outTok !== null) {
                ctx.onUsage?.({ inputTokens: inTok, outputTokens: outTok });
              }
            }

            if (msg?.stopReason === 'error' && msg.errorMessage) {
              if (isRateLimitText(msg.errorMessage)) {
                sawRateLimit = true;
                ctx.emit({
                  type: 'rate_limited',
                  title: 'Pi Quota Limit',
                  content: msg.errorMessage
                });
              } else {
                fatalPiError = msg.errorMessage;
              }
              return;
            }

            // A subsequent non-error assistant completion means any earlier transient
            // error was recovered by Pi's internal auto-retry.
            if (msg && msg.stopReason !== 'error') {
              fatalPiError = null;
              sawRateLimit = false;
            }
            if (type === 'turn_end') return;

            const textFromBlocks = Array.isArray(msg?.content)
              ? msg.content
                  .filter((b) => b.type === 'text' && b.text)
                  .map((b) => b.text)
                  .join('')
              : '';
            const text =
              typeof obj.content === 'string'
                ? obj.content
                : textFromBlocks || (msg ? '' : JSON.stringify(obj, null, 2));
            if (text && !hadStreamed) {
              ctx.emit({ type: 'message', title: 'Pi Response', content: text });
            }
          } else if (type === 'tool_execution_start') {
            fatalPiError = null;
            sawRateLimit = false;
            flushStreams();
            const toolName = String(obj.toolName ?? 'tool');
            const toolCallId = obj.toolCallId ? String(obj.toolCallId) : undefined;
            ctx.emit({
              type: 'tool_call',
              title: `Pi Tool: ${toolName}`,
              content: JSON.stringify(obj.args ?? {}, null, 2).slice(0, 1800),
              meta: {
                ...(toolCallId ? { toolCallId } : {}),
                toolName,
                acpKind: normalizeAcpToolKind(null, toolName)
              }
            });
          } else if (type === 'tool_execution_end') {
            const toolName = String(obj.toolName ?? 'tool');
            const toolCallId = obj.toolCallId ? String(obj.toolCallId) : undefined;
            const rawResult = obj.result;
            const formattedResult =
              typeof rawResult === 'string'
                ? rawResult
                : rawResult && typeof rawResult === 'object'
                  ? JSON.stringify(rawResult, null, 2)
                  : '';
            ctx.emit({
              type: 'tool_result',
              title: `Pi Result: ${toolName}`,
              content: formattedResult.slice(0, 1800),
              meta: {
                ...(toolCallId ? { toolCallId } : {}),
                toolName,
                acpKind: normalizeAcpToolKind(null, toolName),
                hasError: Boolean(obj.isError)
              }
            });
          }
        } catch {
          ctx.emit({ type: 'message', title: 'Pi Output', content: trimmed });
        }
      },
      onStderrLine(line) {
        const trimmed = line.trim();
        if (!trimmed) return;
        if (/^Warning: Extension package/i.test(trimmed) || /peerDependencies/i.test(trimmed)) {
          return;
        }
        if (isRateLimitText(trimmed)) {
          ctx.emit({ type: 'rate_limited', title: 'Quota / Rate Limit', content: trimmed });
        } else {
          ctx.emit({ type: 'thought', title: 'Pi Stderr', content: trimmed });
        }
      }
    });

    flushStreams();

    if (fatalPiError && !sawRateLimit && !ctx.signal.aborted) {
      throw new Error(fatalPiError);
    }

    if (exitCode !== 0 && !ctx.signal.aborted) {
      throw new Error(`Pi CLI exited with code ${exitCode}`);
    }
  }
};
