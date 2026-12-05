import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isRateLimitText, spawnLineStream } from './process-helper.js';
import type { AgentAdapter } from './types.js';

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
    if (ctx.envOverrides.PHASOR_PI_PROVIDER && (!ctx.model || !ctx.model.includes('/'))) {
      args.push('--provider', ctx.envOverrides.PHASOR_PI_PROVIDER);
    }
    if (ctx.model) {
      args.push('--model', ctx.model);
    }
    if (ctx.reasoningEffort) {
      args.push(
        '--thinking',
        ctx.reasoningEffort === 'max' || ctx.reasoningEffort === 'ultra' ? 'xhigh' : ctx.reasoningEffort
      );
    }

    let streamedMessage = false;
    let streamedThought = false;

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
      envOverrides: ctx.envOverrides,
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
              streamedMessage = true;
              ctx.emitDelta({ channel: 'message', title: 'Pi Response', delta: ev.delta });
            } else if (ev?.type === 'thinking_delta' && ev.delta && ctx.emitDelta) {
              streamedThought = true;
              ctx.emitDelta({ channel: 'thought', title: 'Pi Thinking', delta: ev.delta });
            }
          } else if (type === 'message_end' || type === 'turn_end' || type === 'assistant_message') {
            const hadStreamed = streamedMessage;
            flushStreams();

            const msg = obj.message as {
              stopReason?: string;
              errorMessage?: string;
              content?: Array<{ type?: string; text?: string; thinking?: string }>;
            } | undefined;

            if (msg?.stopReason === 'error' && msg.errorMessage) {
              ctx.emit({
                type: isRateLimitText(msg.errorMessage) ? 'rate_limited' : 'error',
                title: 'Pi Error',
                content: msg.errorMessage
              });
              return;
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
            flushStreams();
            ctx.emit({
              type: 'tool_call',
              title: `Pi Tool: ${String(obj.toolName ?? 'tool')}`,
              content: JSON.stringify(obj.args ?? {}, null, 2).slice(0, 900)
            });
          } else if (type === 'tool_execution_end') {
            ctx.emit({
              type: 'tool_result',
              title: `Pi Result: ${String(obj.toolName ?? 'tool')}`,
              content: String(obj.result ?? '').slice(0, 900)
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

    if (exitCode !== 0 && !ctx.signal.aborted) {
      throw new Error(`Pi CLI exited with code ${exitCode}`);
    }
  }
};
