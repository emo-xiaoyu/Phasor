import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '@phasor/protocol';
import type { WebSocket } from 'ws';
import { PhasorRuntime } from '../runtime.js';
import { createDaemonApp } from '../server.js';
import { PHASOR_MCP_TOOLS } from '../services/mcp-server.js';
import { TerminalManager } from '../terminal.js';

const cleanups: Array<() => void> = [];

afterEach(() => {
  while (cleanups.length > 0) {
    try {
      cleanups.pop()?.();
    } catch {
      // Ignore Windows cleanup race
    }
  }
});

function createTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  cleanups.push(() => {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    } catch {
      // Ignore cleanup race
    }
  });
  return dir;
}

class MockBridgeSocket extends EventEmitter {
  readyState = 1;
  sent: Array<Record<string, unknown>> = [];
  onSend?: (payload: Record<string, unknown>, sock: MockBridgeSocket) => void;

  send(data: string) {
    const parsed = JSON.parse(data) as Record<string, unknown>;
    this.sent.push(parsed);
    this.onSend?.(parsed, this);
  }

  replyOk(requestId: unknown, result: Record<string, unknown>) {
    this.emit(
      'message',
      JSON.stringify({
        type: 'browser.response',
        requestId,
        ok: true,
        result
      })
    );
  }

  replyErr(requestId: unknown, error: string) {
    this.emit(
      'message',
      JSON.stringify({
        type: 'browser.response',
        requestId,
        ok: false,
        error
      })
    );
  }

  close() {
    this.readyState = 3;
    this.emit('close');
  }
}

function createHarness() {
  const dataDir = createTempDir('phasor-browser-upg-');
  const runtime = new PhasorRuntime(dataDir);
  const terminals = new TerminalManager();
  const app = createDaemonApp({
    runtime,
    terminals,
    host: '127.0.0.1',
    port: 4318,
    dataDir
  });
  cleanups.push(() => {
    terminals.closeAll();
    runtime.dispose();
  });
  return { dataDir, runtime, app };
}

describe('Phasor Built-in Browser P0/P1/P2 Architecture Upgrades', () => {
  it('sinks batch execution into one single bridge frame and persists embedded screenshots', async () => {
    const { runtime, app } = createHarness();
    const mockWs = new MockBridgeSocket();
    const tinyPngBase64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

    mockWs.onSend = (cmd) => {
      if (cmd.action === 'batch') {
        mockWs.replyOk(cmd.requestId, {
          ok: true,
          executedCount: 3,
          results: [
            { index: 0, action: 'navigate', ok: true, result: { url: 'http://localhost:5173' } },
            { index: 1, action: 'click', ok: true, result: { ok: true, x: 100, y: 200 } },
            {
              index: 2,
              action: 'screenshot',
              ok: true,
              result: { base64: tinyPngBase64, width: 1280, height: 800, url: 'http://localhost:5173' }
            }
          ],
          finalSnapshot: { url: 'http://localhost:5173', elementCount: 4, treeText: '[e1] button "OK"' }
        });
      }
    };
    runtime.browserBridge.attachClient(mockWs as unknown as WebSocket, 'renderer');

    const res = await app.request('/api/browser/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        taskId: 'task-batch-1',
        includeFinalSnapshot: true,
        actions: [
          { action: 'navigate', url: 'http://localhost:5173' },
          { action: 'click', ref: 'e1' },
          { action: 'screenshot' }
        ]
      })
    });
    expect(res.status).toBe(200);
    // Entire 3-step batch + final snapshot dispatched in ONE single WS message
    expect(mockWs.sent.length).toBe(1);
    expect(mockWs.sent[0]?.action).toBe('batch');

    const json = (await res.json()) as {
      ok: boolean;
      results: Array<{ action: string; result: { filePath?: string; base64?: string } }>;
      finalSnapshot?: { elementCount: number };
    };
    expect(json.ok).toBe(true);
    expect(json.finalSnapshot?.elementCount).toBe(4);
    const shotStep = json.results[2]!;
    expect(shotStep.result.base64).toBeUndefined();
    expect(typeof shotStep.result.filePath).toBe('string');
    expect(fs.existsSync(shotStep.result.filePath!)).toBe(true);
  });

  it('executes programmable VM scripts (phasor_browser_run) with multi-tab support and sandbox hardening', async () => {
    const { runtime, app } = createHarness();
    const mockWs = new MockBridgeSocket();
    let tabCounter = 1;

    mockWs.onSend = (cmd) => {
      const p = (cmd.params ?? {}) as Record<string, unknown>;
      if (cmd.action === 'new_tab') {
        tabCounter += 1;
        mockWs.replyOk(cmd.requestId, { ok: true, tabId: `tab-${tabCounter}`, url: p.url ?? '' });
      } else if (cmd.action === 'navigate') {
        mockWs.replyOk(cmd.requestId, { ok: true, url: p.url, title: 'Demo', tabId: p.tabId ?? 'tab-1' });
      } else if (cmd.action === 'snapshot') {
        mockWs.replyOk(cmd.requestId, {
          url: 'http://localhost:3000',
          title: 'Demo',
          elementCount: 2,
          treeText: '[e1] button "Go"'
        });
      } else if (cmd.action === 'fetch') {
        mockWs.replyOk(cmd.requestId, { ok: true, status: 200, body: '{"items":[1,2,3]}' });
      } else {
        mockWs.replyOk(cmd.requestId, { ok: true });
      }
    };
    runtime.browserBridge.attachClient(mockWs as unknown as WebSocket, 'renderer');

    // Run a multi-tab conditional script in ONE turn
    const runRes = await app.request('/api/browser/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        taskId: 'task-script-1',
        vars: { targetUrl: 'http://localhost:3000/dashboard' },
        code: `
          await page.goto(vars.targetUrl);
          const extra = await task.newTab('http://localhost:3000/settings');
          const [snap, apiRes] = await Promise.all([
            page.snapshot({ scope: 'viewport' }),
            extra.fetch('/api/items')
          ]);
          console.log('loaded', snap.elementCount, apiRes.status);
          return { elements: snap.elementCount, status: apiRes.status, extraTab: extra.tabId };
        `
      })
    });
    expect(runRes.status).toBe(200);
    const runJson = (await runRes.json()) as {
      ok: boolean;
      returnValue: { elements: number; status: number; extraTab: string };
      logs: string[];
      opsCount: number;
    };
    expect(runJson.ok).toBe(true);
    expect(runJson.returnValue).toEqual({ elements: 2, status: 200, extraTab: 'tab-2' });
    expect(runJson.logs[0]).toContain('loaded 2 200');
    expect(runJson.opsCount).toBe(4);

    // Sandbox security: process / require / Function codegen are blocked
    const escapeRes = await runtime.executeBrowserScript({
      taskId: 'task-script-1',
      code: `
        const hasProcess = typeof process !== 'undefined';
        const hasRequire = typeof require !== 'undefined';
        let codegenBlocked = false;
        try {
          new Function('return 1')();
        } catch {
          codegenBlocked = true;
        }
        return { hasProcess, hasRequire, codegenBlocked };
      `
    });
    expect(escapeRes.ok).toBe(true);
    expect(escapeRes.returnValue).toEqual({
      hasProcess: false,
      hasRequire: false,
      codegenBlocked: true
    });

    // Enforce maxOps breaker
    const loopRes = await runtime.executeBrowserScript({
      taskId: 'task-script-1',
      maxOps: 3,
      code: `
        for (let i = 0; i < 10; i++) {
          await page.snapshot();
        }
      `
    });
    expect(loopRes.ok).toBe(false);
    expect(String(loopRes.error)).toContain('BROWSER_SCRIPT_OP_LIMIT');

    // Enforce allowScriptRunner policy toggle
    runtime.updateSettings({
      browserSkill: { ...DEFAULT_SETTINGS.browserSkill, allowScriptRunner: false }
    });
    await expect(
      runtime.executeBrowserScript({ taskId: 'task-script-1', code: 'return 1;' })
    ).rejects.toThrow(/BROWSER_SCRIPT_DISABLED/);
  });

  it('enforces handoff & user-control locks and wakes paused agents on resume', async () => {
    const { runtime, app } = createHarness();
    const mockWs = new MockBridgeSocket();
    mockWs.onSend = (cmd) => {
      if (cmd.action === 'snapshot') {
        mockWs.replyOk(cmd.requestId, {
          url: 'https://app.example.com/logged-in',
          title: 'Dashboard',
          elementCount: 5
        });
      } else {
        mockWs.replyOk(cmd.requestId, { ok: true, tabs: [] });
      }
    };
    runtime.browserBridge.attachClient(mockWs as unknown as WebSocket, 'renderer');

    // User takes control -> mutating commands blocked with 423, read-only list_tabs still allowed
    const takeRes = await app.request('/api/browser/control/take-over', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ taskId: 'task-lock', reason: 'Entering 2FA' })
    });
    expect(takeRes.status).toBe(200);

    const blockedClick = await app.request('/api/browser/click', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ taskId: 'task-lock', ref: 'e1' })
    });
    expect(blockedClick.status).toBe(423);
    expect(await blockedClick.text()).toContain('BROWSER_USER_IN_CONTROL');

    const allowedList = await app.request('/api/browser/tabs/list', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ taskId: 'task-lock' })
    });
    expect(allowedList.status).toBe(200);

    // Agent handoff suspends until user resumes, then returns post-resume snapshot
    const handoffPromise = runtime.requestBrowserHandoff({
      taskId: 'task-handoff',
      reason: 'Please scan QR code to sign in',
      waitForResume: true,
      timeoutMs: 5000
    });

    await new Promise((r) => setTimeout(r, 30));
    expect(runtime.browserBridge.getControlState('task-handoff').owner).toBe('user_requested_handoff');

    const resumeRes = await app.request('/api/browser/control/resume', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ taskId: 'task-handoff' })
    });
    expect(resumeRes.status).toBe(200);

    const handoffOutcome = (await handoffPromise) as {
      resumed: boolean;
      snapshot?: { url: string };
    };
    expect(handoffOutcome.resumed).toBe(true);
    expect(handoffOutcome.snapshot?.url).toBe('https://app.example.com/logged-in');
  });

  it('automatically falls back from unmounted renderer to desktop-host bridge (P2.1)', async () => {
    const { runtime } = createHarness();
    const rendererWs = new MockBridgeSocket();
    const hostWs = new MockBridgeSocket();

    rendererWs.onSend = (cmd) => {
      rendererWs.replyErr(cmd.requestId, 'WEBVIEW_NOT_MOUNTED: Built-in browser webview is not mounted yet.');
    };
    hostWs.onSend = (cmd) => {
      hostWs.replyOk(cmd.requestId, { ok: true, host: 'desktop-main', url: 'http://localhost:5173' });
    };

    runtime.browserBridge.attachClient(rendererWs as unknown as WebSocket, 'renderer');
    runtime.browserBridge.attachClient(hostWs as unknown as WebSocket, 'desktop-host');

    const res = await runtime.executeBrowserAction('navigate', {
      taskId: 'task-bg',
      url: 'http://localhost:5173'
    });
    expect(rendererWs.sent.length).toBe(1);
    expect(hostWs.sent.length).toBe(1);
    expect(res.host).toBe('desktop-main');
  });

  it('validates file upload roots and saves/replays reusable browser recipes (P1/P2.2)', async () => {
    const { dataDir, runtime, app } = createHarness();
    const mockWs = new MockBridgeSocket();
    mockWs.onSend = (cmd) => {
      if (cmd.action === 'snapshot') {
        mockWs.replyOk(cmd.requestId, { url: 'http://localhost:3000/done', title: 'Done', elementCount: 1 });
      } else {
        mockWs.replyOk(cmd.requestId, { ok: true, url: 'http://localhost:3000/login' });
      }
    };
    runtime.browserBridge.attachClient(mockWs as unknown as WebSocket, 'renderer');

    // Allowed file inside dataDir succeeds; disallowed external path is rejected
    const allowedFile = path.join(dataDir, 'sample.txt');
    fs.writeFileSync(allowedFile, 'hello', 'utf8');
    const okUpload = await runtime.executeBrowserAction('set_files', {
      ref: 'e3',
      files: [allowedFile]
    });
    expect(okUpload.ok).toBe(true);

    const outsideFile = path.resolve(process.cwd(), 'package.json');
    await expect(
      runtime.executeBrowserAction('set_files', { ref: 'e3', files: [outsideFile] })
    ).rejects.toThrow(/BROWSER_FILE_ACCESS_DENIED/);

    // Record trace actions and export as a parameterized recipe
    await runtime.executeBrowserAction('navigate', { taskId: 'task-rec', url: 'http://localhost:3000/login' });
    await runtime.executeBrowserAction('type', {
      taskId: 'task-rec',
      selector: 'input[name="password"]',
      text: 'super-secret-value'
    });
    await runtime.executeBrowserAction('click', { taskId: 'task-rec', selector: 'button[type="submit"]' });

    const saveRes = await app.request('/api/browser/recipes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'login-smoke',
        description: 'Reusable login smoke flow',
        fromTrace: true,
        taskId: 'task-rec'
      })
    });
    expect(saveRes.status).toBe(200);
    const saved = (await saveRes.json()) as { name: string; filePath: string; variables: string[] };
    expect(saved.name).toBe('login-smoke');
    expect(saved.variables).toContain('secretInput');
    const savedSource = fs.readFileSync(saved.filePath, 'utf8');
    expect(savedSource).not.toContain('super-secret-value');
    expect(savedSource).toContain('vars.secretInput');

    // Replay recipe via MCP tool
    const toolNames = PHASOR_MCP_TOOLS.map((t) => t.name);
    expect(toolNames).toContain('phasor_browser_run');
    expect(toolNames).toContain('phasor_browser_tabs');
    expect(toolNames).toContain('phasor_browser_handoff');
    expect(toolNames).toContain('phasor_browser_set_files');
    expect(toolNames).toContain('phasor_browser_handle_dialog');
    expect(toolNames).toContain('phasor_browser_fetch');
    expect(toolNames).toContain('phasor_browser_recipes');

    const replayRes = await app.request('/api/browser/recipes/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'login-smoke',
        taskId: 'task-rec',
        vars: { secretInput: 'injected-pass' }
      })
    });
    expect(replayRes.status).toBe(200);
    const replayJson = (await replayRes.json()) as { ok: boolean; returnValue: { title: string } };
    expect(replayJson.ok).toBe(true);
    expect(replayJson.returnValue.title).toBe('Done');
  });
});
