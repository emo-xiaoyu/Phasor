import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEFAULT_SETTINGS } from '@phasor/protocol';
import { afterEach, describe, expect, it } from 'vitest';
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
              result: {
                base64: tinyPngBase64,
                width: 1280,
                height: 800,
                url: 'http://localhost:5173'
              }
            }
          ],
          finalSnapshot: {
            url: 'http://localhost:5173',
            elementCount: 4,
            treeText: '[e1] button "OK"'
          }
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
        mockWs.replyOk(cmd.requestId, {
          ok: true,
          url: p.url,
          title: 'Demo',
          tabId: p.tabId ?? 'tab-1'
        });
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
    expect(runtime.browserBridge.getControlState('task-handoff').owner).toBe(
      'user_requested_handoff'
    );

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
      rendererWs.replyErr(
        cmd.requestId,
        'WEBVIEW_NOT_MOUNTED: Built-in browser webview is not mounted yet.'
      );
    };
    hostWs.onSend = (cmd) => {
      hostWs.replyOk(cmd.requestId, {
        ok: true,
        host: 'desktop-main',
        url: 'http://localhost:5173'
      });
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
        mockWs.replyOk(cmd.requestId, {
          url: 'http://localhost:3000/done',
          title: 'Done',
          elementCount: 1
        });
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
    await runtime.executeBrowserAction('navigate', {
      taskId: 'task-rec',
      url: 'http://localhost:3000/login'
    });
    await runtime.executeBrowserAction('type', {
      taskId: 'task-rec',
      selector: 'input[name="password"]',
      text: 'super-secret-value'
    });
    await runtime.executeBrowserAction('click', {
      taskId: 'task-rec',
      selector: 'button[type="submit"]'
    });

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

  it('registers all Phase 1-4 MCP browser tools and routes human interaction, DevTools, PDF, SoM screenshot, and timeline', async () => {
    const { runtime, app } = createHarness();
    const mockWs = new MockBridgeSocket();
    const tinyPngBase64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const tinyPdfBase64 = Buffer.from('%PDF-1.4\n%mock\n').toString('base64');

    const toolNames = PHASOR_MCP_TOOLS.map((t) => t.name);
    for (const expectedTool of [
      'phasor_browser_clipboard',
      'phasor_browser_select_text',
      'phasor_browser_history',
      'phasor_browser_find',
      'phasor_browser_zoom',
      'phasor_browser_network_logs',
      'phasor_browser_downloads',
      'phasor_browser_emulate',
      'phasor_browser_storage',
      'phasor_browser_pdf',
      'phasor_browser_subagent'
    ]) {
      expect(toolNames).toContain(expectedTool);
    }

    mockWs.onSend = (cmd) => {
      const p = (cmd.params ?? {}) as Record<string, unknown>;
      if (cmd.action === 'click') {
        mockWs.replyOk(cmd.requestId, {
          ok: true,
          x: 120,
          y: 220,
          button: p.button ?? 'left',
          clickCount: p.clickCount ?? 1,
          modifiers: p.modifiers ?? []
        });
      } else if (cmd.action === 'clipboard') {
        mockWs.replyOk(cmd.requestId, { ok: true, mode: p.mode, text: 'copied-text', length: 11 });
      } else if (cmd.action === 'network_logs') {
        mockWs.replyOk(cmd.requestId, {
          ok: true,
          count: 1,
          entries: [
            { requestId: 'r1', url: 'http://localhost:3000/api/fail', status: 500, failed: true }
          ]
        });
      } else if (cmd.action === 'downloads') {
        mockWs.replyOk(cmd.requestId, {
          ok: true,
          downloads: [
            { id: 'dl1', filename: 'report.csv', state: 'completed', filePath: '/tmp/report.csv' }
          ]
        });
      } else if (cmd.action === 'emulate') {
        mockWs.replyOk(cmd.requestId, {
          ok: true,
          preset: p.preset,
          width: 390,
          height: 844,
          mobile: true
        });
      } else if (cmd.action === 'screenshot') {
        mockWs.replyOk(cmd.requestId, {
          ok: true,
          base64: tinyPngBase64,
          mode: p.mode ?? 'viewport',
          annotated: Boolean(p.annotate),
          annotatedCount: p.annotate ? 2 : 0,
          annotatedRefs: p.annotate
            ? [{ ref: 'e1', role: 'button', name: 'Run', x: 50, y: 60 }]
            : undefined,
          url: 'http://localhost:3000'
        });
      } else if (cmd.action === 'pdf') {
        mockWs.replyOk(cmd.requestId, {
          ok: true,
          base64: tinyPdfBase64,
          bytes: 15,
          url: 'http://localhost:3000'
        });
      } else {
        mockWs.replyOk(cmd.requestId, { ok: true, url: 'http://localhost:3000' });
      }
    };
    runtime.browserBridge.attachClient(mockWs as unknown as WebSocket, 'renderer');

    // Right-click & double-click
    const clickRes = await app.request('/api/browser/click', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        taskId: 'task-p14',
        ref: 'e3',
        button: 'right',
        clickCount: 2,
        modifiers: ['shift']
      })
    });
    expect(clickRes.status).toBe(200);
    const clickJson = (await clickRes.json()) as {
      button: string;
      clickCount: number;
      modifiers: string[];
    };
    expect(clickJson.button).toBe('right');
    expect(clickJson.clickCount).toBe(2);
    expect(clickJson.modifiers).toEqual(['shift']);

    // Clipboard + Network + Downloads + Emulate
    const clipRes = await app.request('/api/browser/clipboard', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ taskId: 'task-p14', mode: 'read' })
    });
    expect(clipRes.status).toBe(200);
    expect(((await clipRes.json()) as { text: string }).text).toBe('copied-text');

    const netRes = await app.request('/api/browser/network', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ taskId: 'task-p14', failedOnly: true })
    });
    expect(netRes.status).toBe(200);
    expect(((await netRes.json()) as { count: number }).count).toBe(1);

    const dlRes = await app.request('/api/browser/downloads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ taskId: 'task-p14', mode: 'list' })
    });
    expect(dlRes.status).toBe(200);
    expect(((await dlRes.json()) as { downloads: unknown[] }).downloads.length).toBe(1);

    const emuRes = await app.request('/api/browser/emulate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ taskId: 'task-p14', preset: 'mobile', colorScheme: 'dark' })
    });
    expect(emuRes.status).toBe(200);
    expect(((await emuRes.json()) as { preset: string }).preset).toBe('mobile');

    // Annotated SoM screenshot & PDF persistence
    const shotRes = await app.request('/api/browser/screenshot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ taskId: 'task-p14', mode: 'full_page', annotate: true })
    });
    expect(shotRes.status).toBe(200);
    const shotJson = (await shotRes.json()) as {
      filePath: string;
      mode: string;
      annotated: boolean;
      annotatedCount: number;
    };
    expect(shotJson.mode).toBe('full_page');
    expect(shotJson.annotated).toBe(true);
    expect(shotJson.annotatedCount).toBe(2);
    expect(fs.existsSync(shotJson.filePath)).toBe(true);

    const pdfRes = await app.request('/api/browser/pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ taskId: 'task-p14', landscape: true })
    });
    expect(pdfRes.status).toBe(200);
    const pdfJson = (await pdfRes.json()) as { filePath: string; bytes: number };
    expect(pdfJson.filePath.endsWith('.pdf')).toBe(true);
    expect(fs.existsSync(pdfJson.filePath)).toBe(true);

    // Timeline captured steps and supports clear
    const tlRes = await app.request('/api/browser/timeline?taskId=task-p14');
    expect(tlRes.status).toBe(200);
    const tlJson = (await tlRes.json()) as { count: number; entries: Array<{ action: string }> };
    expect(tlJson.count).toBeGreaterThanOrEqual(4);

    const clearTlRes = await app.request('/api/browser/timeline?taskId=task-p14', {
      method: 'DELETE'
    });
    expect(clearTlRes.status).toBe(200);
    const tlAfter = (await (await app.request('/api/browser/timeline?taskId=task-p14')).json()) as {
      count: number;
    };
    expect(tlAfter.count).toBe(0);

    // Activity Stop endpoint clears HUD state cleanly
    runtime.browserBridge.setActivityState('task-p14', {
      status: 'thinking',
      actionLabel: 'Analyzing page'
    });
    const stopRes = await app.request('/api/browser/activity/stop', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ taskId: 'task-p14' })
    });
    expect(stopRes.status).toBe(200);
    const stopJson = (await stopRes.json()) as { ok: boolean; activity: { status: string } };
    expect(stopJson.ok).toBe(true);
    expect(stopJson.activity.status).toBe('idle');
  });

  it('enforces external origin approval policy and sensitive payment page auto-handoff', async () => {
    const { runtime, app } = createHarness();
    const mockWs = new MockBridgeSocket();
    mockWs.onSend = (cmd) => {
      const p = (cmd.params ?? {}) as Record<string, unknown>;
      mockWs.replyOk(cmd.requestId, { ok: true, url: p.url ?? 'https://example.com' });
    };
    runtime.browserBridge.attachClient(mockWs as unknown as WebSocket, 'renderer');

    // Localhost always passes under ask_external without prompting
    const localRes = await app.request('/api/browser/navigate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ taskId: 'task-sec', url: 'http://localhost:5173/app' })
    });
    expect(localRes.status).toBe(200);

    // External origin triggers pending approval; deciding allow_always unblocks and persists origin
    const navPromise = runtime.executeBrowserAction('navigate', {
      taskId: 'task-sec',
      url: 'https://colab.research.google.com/drive/abc'
    });
    await new Promise((r) => setTimeout(r, 30));
    const pendingRes = await app.request('/api/browser/origin-approvals?taskId=task-sec');
    expect(pendingRes.status).toBe(200);
    const pendingJson = (await pendingRes.json()) as {
      approvals: Array<{ requestId: string; origin: string }>;
    };
    expect(pendingJson.approvals.length).toBe(1);
    expect(pendingJson.approvals[0]!.origin).toBe('https://colab.research.google.com');

    const decideRes = await app.request(
      `/api/browser/origin-approvals/${pendingJson.approvals[0]!.requestId}/decide`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision: 'allow_always' })
      }
    );
    expect(decideRes.status).toBe(200);

    const navResult = await navPromise;
    expect(navResult.ok).toBe(true);
    expect(runtime.getRawSettings().browserSkill.allowedOrigins).toContain(
      'https://colab.research.google.com'
    );

    // Allowlist mode rejects unlisted external origins immediately
    runtime.updateSettings({
      browserSkill: {
        ...runtime.getRawSettings().browserSkill,
        originPolicy: 'allowlist'
      }
    });
    await expect(
      runtime.executeBrowserAction('navigate', {
        taskId: 'task-sec',
        url: 'https://untrusted.example.org'
      })
    ).rejects.toThrow(/BROWSER_ORIGIN_BLOCKED/);

    // Sensitive payment page triggers automatic handoff on mutating action
    const createTaskRes = await app.request('/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Checkout Test',
        description: 'Test sensitive page guard',
        repoPath: createTempDir('phasor-sec-repo-'),
        useWorktree: false
      })
    });
    expect(createTaskRes.status).toBe(201);
    const task = (await createTaskRes.json()) as { id: string };
    runtime.updateTask(task.id, {
      previewUrl: 'https://checkout.stripe.com/c/pay/cs_test_123'
    });
    await expect(
      runtime.executeBrowserAction('click', {
        taskId: task.id,
        ref: 'e1'
      })
    ).rejects.toThrow(/BROWSER_SENSITIVE_PAGE_HANDOFF/);
    expect(runtime.browserBridge.getControlState(task.id).owner).toBe('user_requested_handoff');
  });
});
