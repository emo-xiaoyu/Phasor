import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ANTIGRAVITY_ACP_MODE_MAP,
  buildAntigravityAcpArgs,
  buildGeminiAcpArgs,
  buildOmpLaunchArgs,
  GEMINI_APPROVAL_MODE_MAP,
  getAdapter,
  listAdapters
} from '../index.js';
import { disposeAcpSessionPool, runAcpSession } from '../transports/acp.js';

describe('@phasor/adapters', () => {
  it('registers all expected adapters with valid metadata', () => {
    const adapters = listAdapters();
    const ids = adapters.map((a) => a.id);
    expect(ids).toContain('antigravity');
    expect(ids).toContain('claude');
    expect(ids).toContain('codex');
    expect(ids).toContain('simulator');

    for (const adapter of adapters) {
      expect(adapter.label.length).toBeGreaterThan(0);
      expect(typeof adapter.run).toBe('function');
    }
  });

  it('executes the builtin simulator adapter and emits normalized stream events', async () => {
    const sim = getAdapter('simulator');
    const events: string[] = [];
    const controller = new AbortController();

    await sim.run({
      cwd: process.cwd(),
      prompt: 'Quick smoke test',
      envOverrides: {},
      signal: controller.signal,
      emit: (evt) => {
        events.push(evt.type);
      }
    });

    expect(events.length).toBeGreaterThan(0);
    expect(events).toContain('message');
  });

  it('defaults adapters to full-auto YOLO/Turbo flags and valid ACP mode mappings', () => {
    expect(buildAntigravityAcpArgs('/repo')).toEqual([
      'acp',
      '--add-dir',
      '/repo',
      '--dangerously-skip-permissions'
    ]);
    expect(buildAntigravityAcpArgs('/repo', 'accept-edits')).toEqual(['acp', '--add-dir', '/repo']);
    expect(ANTIGRAVITY_ACP_MODE_MAP['full-auto']).toBe('accept-edits');

    expect(buildGeminiAcpArgs('gemini-4-neon')).toEqual([
      '--acp',
      '--approval-mode',
      'yolo',
      '-m',
      'gemini-4-neon'
    ]);
    expect(buildGeminiAcpArgs(null, 'plan')).toEqual(['--acp', '--approval-mode', 'plan']);
    expect(GEMINI_APPROVAL_MODE_MAP['full-auto']).toBe('yolo');

    expect(buildOmpLaunchArgs({ cwd: '/repo' })).toEqual([
      '--mode',
      'acp',
      '--no-pty',
      '--cwd',
      '/repo',
      '--approval-mode=yolo',
      '--auto-approve'
    ]);
  });

  it('suppresses historical session/load replay updates before session/prompt', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-acp-replay-'));
    const mockScript = path.join(tmpDir, 'mock-acp.cjs');
    fs.writeFileSync(
      mockScript,
      `
const readline = require('node:readline');
const rl = readline.createInterface({ input: process.stdin });
function send(obj) { process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...obj }) + '\\n'); }
rl.on('line', (line) => {
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') {
    send({ id: msg.id, result: { protocolVersion: 1, agentCapabilities: { loadSession: true } } });
  } else if (msg.method === 'session/load') {
    // Replay old turn history during session/load (per ACP spec)
    send({ method: 'session/update', params: { update: { sessionUpdate: 'tool_call', toolCallId: 'old-1', name: 'old_tool' } } });
    send({ method: 'session/update', params: { update: { sessionUpdate: 'agent_message_chunk', content: { text: 'OLD_HISTORY_REPLY' } } } });
    send({ id: msg.id, result: { sessionId: msg.params.sessionId } });
  } else if (msg.method === 'session/prompt') {
    send({ method: 'session/update', params: { update: { sessionUpdate: 'agent_message_chunk', content: { text: 'FRESH_TURN_REPLY' } } } });
    send({ id: msg.id, result: { stopReason: 'end_turn' } });
  }
});
`,
      'utf8'
    );

    const emitted: Array<{ type: string; content: string }> = [];
    const deltas: string[] = [];
    try {
      await runAcpSession({
        command: 'node',
        args: [mockScript],
        agentLabel: 'MockACP',
        ctx: {
          cwd: tmpDir,
          prompt: 'Follow-up question',
          resumeSessionId: 'sess-prev-1',
          sessionPoolKey: 'test-replay-pool',
          envOverrides: {},
          signal: new AbortController().signal,
          emit: (evt) => emitted.push({ type: evt.type, content: evt.content }),
          emitDelta: (d) => {
            if (d.delta) deltas.push(d.delta);
          }
        }
      });

      const combinedText = `${deltas.join('')} ${emitted.map((e) => e.content).join(' ')}`;
      expect(combinedText).toContain('FRESH_TURN_REPLY');
      expect(combinedText).not.toContain('OLD_HISTORY_REPLY');
      expect(emitted.some((e) => e.type === 'tool_call')).toBe(false);
    } finally {
      disposeAcpSessionPool('test-replay-pool');
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
      } catch {
        // Ignore Windows cwd handle release lag on temp cleanup
      }
    }
  });
});
