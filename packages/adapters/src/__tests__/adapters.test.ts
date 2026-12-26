import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { normalizeAcpToolKind } from '../acp-registry.js';
import {
  ANTIGRAVITY_ACP_MODE_MAP,
  buildAntigravityAcpArgs,
  buildGeminiAcpArgs,
  buildOmpLaunchArgs,
  GEMINI_APPROVAL_MODE_MAP,
  getAdapter,
  listAdapters
} from '../index.js';
import { buildNpmInstallConfig } from '../lifecycle.js';
import {
  buildSubprocessEnv,
  isRateLimitText,
  killChildProcessTree,
  unwrapWindowsCandidate
} from '../process-helper.js';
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

  it('unwraps %~dp0 Windows .cmd shims (e.g. dsh.cmd) to shell: false without cmd.exe injection risk', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-shim-test-'));
    try {
      const runnerPath = path.join(tmpDir, 'dsh-runner.cjs');
      const cmdPath = path.join(tmpDir, 'dsh.cmd');
      fs.writeFileSync(runnerPath, 'console.log("ok");\n', 'utf8');
      fs.writeFileSync(cmdPath, '@echo off\r\nnode "%~dp0dsh-runner.cjs" %*\r\n', 'utf8');

      const unwrapped = unwrapWindowsCandidate(cmdPath);
      expect(unwrapped.shell).toBe(false);
      expect(unwrapped.prefixArgs).toEqual([runnerPath]);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('avoids false 429 rate-limit triggers on timestamps/ports and classifies todo_write as think', () => {
    expect(isRateLimitText('2026-12-13T12:00:01.429Z info listening on 127.0.0.1:54291')).toBe(
      false
    );
    expect(isRateLimitText('at src/app.ts:429')).toBe(false);
    expect(isRateLimitText('HTTP 429 Too Many Requests')).toBe(true);
    expect(isRateLimitText('status: 429')).toBe(true);

    expect(normalizeAcpToolKind(null, 'todo_write')).toBe('think');
    expect(normalizeAcpToolKind(null, 'show_diff')).toBe('other');
    expect(normalizeAcpToolKind(null, 'bash')).toBe('execute');
  });

  it('builds optimized npm install config with fast flags and npmmirror NO_PROXY bypass', () => {
    const mirrorCfg = buildNpmInstallConfig('@anthropic-ai/claude-code', true, true, 'win32');
    expect(mirrorCfg.command).toBe('npm.cmd');
    expect(mirrorCfg.args).toContain('--no-audit');
    expect(mirrorCfg.args).toContain('--no-fund');
    expect(mirrorCfg.args).toContain('--prefer-offline');
    expect(mirrorCfg.args).toContain('--registry=https://registry.npmmirror.com');
    expect(mirrorCfg.envOverrides.npm_config_update_notifier).toBe('false');
    expect(mirrorCfg.envOverrides.NO_PROXY).toContain('registry.npmmirror.com');

    const env = buildSubprocessEnv(mirrorCfg.envOverrides);
    expect(env.NO_PROXY).toContain('registry.npmmirror.com');
    expect(env.NO_PROXY).toContain('127.0.0.1');

    const officialCfg = buildNpmInstallConfig('@openai/codex', false, true, 'linux');
    expect(officialCfg.command).toBe('npm');
    expect(officialCfg.args).not.toContain('--registry=https://registry.npmmirror.com');
    expect(officialCfg.envOverrides.NO_PROXY).toBeUndefined();
  });

  it('rejects runAcpSession when ACP returns stopReason "cancelled"', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-acp-cancel-'));
    const mockScript = path.join(tmpDir, 'mock-acp-cancel.mjs');
    fs.writeFileSync(
      mockScript,
      `
import readline from 'node:readline';
const rl = readline.createInterface({ input: process.stdin });
const send = (obj) => process.stdout.write(JSON.stringify(obj) + '\\n');
let pendingPromptId = null;
rl.on('line', (line) => {
  if (!line.trim()) return;
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') {
    send({ jsonrpc: '2.0', id: msg.id, result: { protocolVersion: 1, agentCapabilities: {} } });
  } else if (msg.method === 'session/new') {
    send({ jsonrpc: '2.0', id: msg.id, result: { sessionId: 'sess-cancel-1' } });
  } else if (msg.method === 'session/prompt') {
    pendingPromptId = msg.id;
    send({
      jsonrpc: '2.0',
      method: 'session/update',
      params: { update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'partial' } } }
    });
  } else if (msg.method === 'session/cancel' && pendingPromptId !== null) {
    send({ jsonrpc: '2.0', id: pendingPromptId, result: { stopReason: 'cancelled' } });
    pendingPromptId = null;
  }
});
`,
      'utf8'
    );

    const ac = new AbortController();
    try {
      const runPromise = runAcpSession({
        command: 'node',
        args: [mockScript],
        agentLabel: 'MockCancelACP',
        ctx: {
          cwd: tmpDir,
          prompt: 'Long running turn',
          sessionPoolKey: 'test-cancel-pool',
          envOverrides: {},
          signal: ac.signal,
          emit: () => {},
          emitDelta: (d) => {
            if (d.delta && !ac.signal.aborted) {
              ac.abort();
            }
          }
        }
      });

      await expect(runPromise).rejects.toThrow(/cancelled/i);
    } finally {
      disposeAcpSessionPool('test-cancel-pool');
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
      } catch {
        // Ignore transient Windows cwd handle release delay in OS temp dir
      }
    }
  });

  it('prevents an older evicted ACP turn from killing a newer pooled session sharing the same poolKey', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-acp-pool-race-'));
    const mockScript = path.join(tmpDir, 'mock-acp-race.mjs');
    fs.writeFileSync(
      mockScript,
      `
import readline from 'node:readline';
const rl = readline.createInterface({ input: process.stdin });
const send = (obj) => process.stdout.write(JSON.stringify(obj) + '\\n');
let pendingPromptId = null;
rl.on('line', (line) => {
  if (!line.trim()) return;
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') {
    send({ jsonrpc: '2.0', id: msg.id, result: { protocolVersion: 1, agentCapabilities: {} } });
  } else if (msg.method === 'session/new') {
    send({ jsonrpc: '2.0', id: msg.id, result: { sessionId: 'sess-' + process.pid } });
  } else if (msg.method === 'session/prompt') {
    const text = msg.params?.prompt?.[0]?.text || '';
    if (text === 'TURN_1_SLOW') {
      pendingPromptId = msg.id;
      send({
        jsonrpc: '2.0',
        method: 'session/update',
        params: { update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'T1_STARTED' } } }
      });
    } else {
      setTimeout(() => {
        send({
          jsonrpc: '2.0',
          method: 'session/update',
          params: { update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'T2_OK' } } }
        });
        send({ jsonrpc: '2.0', id: msg.id, result: { stopReason: 'end_turn' } });
      }, 220);
    }
  } else if (msg.method === 'session/cancel' && pendingPromptId !== null) {
    setTimeout(() => {
      send({ jsonrpc: '2.0', id: pendingPromptId, result: { stopReason: 'cancelled' } });
      pendingPromptId = null;
    }, 60);
  }
});
`,
      'utf8'
    );

    const ac1 = new AbortController();
    const ac2 = new AbortController();
    let t1StartedResolve!: () => void;
    const t1Started = new Promise<void>((resolve) => {
      t1StartedResolve = resolve;
    });

    try {
      const t1Promise = runAcpSession({
        command: 'node',
        args: [mockScript],
        agentLabel: 'MockRaceACP',
        ctx: {
          cwd: tmpDir,
          prompt: 'TURN_1_SLOW',
          sessionPoolKey: 'test-race-pool',
          envOverrides: {},
          signal: ac1.signal,
          emit: () => {},
          emitDelta: (d) => {
            if (d.delta?.includes('T1_STARTED')) t1StartedResolve();
          }
        }
      });

      await t1Started;

      // Start T2 on the exact same poolKey while T1 is still active, then abort T1
      const t2Deltas: string[] = [];
      const t2Promise = runAcpSession({
        command: 'node',
        args: [mockScript],
        agentLabel: 'MockRaceACP',
        ctx: {
          cwd: tmpDir,
          prompt: 'TURN_2_NEW',
          sessionPoolKey: 'test-race-pool',
          envOverrides: {},
          signal: ac2.signal,
          emit: () => {},
          emitDelta: (d) => {
            if (d.delta) t2Deltas.push(d.delta);
          }
        }
      });

      ac1.abort();

      await expect(t1Promise).rejects.toThrow();
      // T2 must survive T1's eviction and complete normally
      await expect(t2Promise).resolves.toBeUndefined();
      expect(t2Deltas.join('')).toContain('T2_OK');
    } finally {
      disposeAcpSessionPool('test-race-pool');
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
      } catch {
        // Ignore transient Windows cwd handle release delay in OS temp dir
      }
    }
  });

  it('kills detached child process trees including grandchildren on POSIX', async () => {
    if (process.platform === 'win32') return;
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-tree-kill-'));
    const pidFile = path.join(tmpDir, 'grandchild.pid');
    const parentScript = path.join(tmpDir, 'parent.mjs');
    fs.writeFileSync(
      parentScript,
      `
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const grand = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
fs.writeFileSync(${JSON.stringify(pidFile)}, String(grand.pid), 'utf8');
setInterval(() => {}, 1000);
`,
      'utf8'
    );

    const child = spawn(process.execPath, [parentScript], {
      cwd: tmpDir,
      detached: true,
      stdio: 'ignore'
    });
    let grandPid = 0;
    try {
      for (let i = 0; i < 40; i++) {
        if (fs.existsSync(pidFile)) {
          grandPid = Number(fs.readFileSync(pidFile, 'utf8').trim());
          if (grandPid > 0) break;
        }
        await new Promise((r) => setTimeout(r, 50));
      }
      expect(grandPid).toBeGreaterThan(0);

      killChildProcessTree(child);

      let grandAlive = true;
      for (let i = 0; i < 30; i++) {
        try {
          process.kill(grandPid, 0);
        } catch {
          grandAlive = false;
          break;
        }
        await new Promise((r) => setTimeout(r, 50));
      }
      expect(grandAlive).toBe(false);
    } finally {
      if (grandPid > 0) {
        try {
          process.kill(grandPid, 'SIGKILL');
        } catch {
          // Already exited
        }
      }
      try {
        child.kill('SIGKILL');
      } catch {
        // Already exited
      }
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
