import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { type AgentDetection, DEFAULT_SETTINGS } from '@phasor/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import type { WebSocket } from 'ws';
import { PhasorRuntime } from '../runtime.js';
import { createDaemonApp } from '../server.js';
import { BrowserBridgeManager, validateBrowserUrl } from '../services/browser-bridge.js';
import {
  BROWSER_SKILL_VERSION,
  inspectAllBuiltinSkills,
  installBuiltinSkills,
  syncInstalledBuiltinSkills
} from '../services/builtin-skills.js';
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
  sent: string[] = [];
  onSend?: (payload: Record<string, unknown>) => void;

  send(data: string) {
    this.sent.push(data);
    const parsed = JSON.parse(data) as Record<string, unknown>;
    this.onSend?.(parsed);
  }

  close() {
    this.readyState = 3;
    this.emit('close');
  }
}

describe('Phasor Built-in Browser Skill & Unified Skills Hub', () => {
  it('validates allowed HTTP/HTTPS URLs and blocks unsafe protocols', () => {
    expect(validateBrowserUrl('http://localhost:5173/test')).toBe('http://localhost:5173/test');
    expect(validateBrowserUrl('localhost:3000')).toBe('http://localhost:3000/');
    expect(validateBrowserUrl('https://example.com')).toBe('https://example.com/');
    expect(() => validateBrowserUrl('file:///C:/Windows/win.ini')).toThrow(
      /Blocked browser protocol/i
    );
    expect(() => validateBrowserUrl('chrome://settings')).toThrow(/Blocked browser protocol/i);
    expect(() => validateBrowserUrl('javascript:alert(1)')).toThrow(/Blocked browser protocol/i);
  });

  it('installs and tracks multiple builtin skills across isolated home targets', () => {
    const fakeHome = createTempDir('phasor-hub-home-');
    const mockAgents = [
      { id: 'claude', label: 'Claude Code', available: true, authStatus: 'ready' }
    ] as AgentDetection[];

    const before = inspectAllBuiltinSkills({
      homeDir: fakeHome,
      detectedAgents: mockAgents,
      orchestration: DEFAULT_SETTINGS.orchestration,
      browserSkill: DEFAULT_SETTINGS.browserSkill,
      computerUse: DEFAULT_SETTINGS.computerUse,
      browserBridgeConnected: false,
      computerEmergencyStopped: false
    });
    expect(before.skills.map((s) => s.id)).toEqual([
      'phasor-workbench',
      'phasor-orchestration',
      'phasor-browser',
      'phasor-computer'
    ]);

    const after = installBuiltinSkills({
      homeDir: fakeHome,
      detectedAgents: mockAgents,
      orchestration: DEFAULT_SETTINGS.orchestration,
      browserSkill: DEFAULT_SETTINGS.browserSkill,
      computerUse: DEFAULT_SETTINGS.computerUse,
      browserBridgeConnected: true,
      computerEmergencyStopped: false,
      skillIds: ['phasor-browser'],
      targetIds: ['claude']
    });

    const browserSummary = after.skills.find((s) => s.id === 'phasor-browser');
    expect(browserSummary?.upToDateCount).toBe(1);
    const claudeTarget = browserSummary?.targets.find((t) => t.id === 'claude');
    const stubContent = fs.readFileSync(claudeTarget!.skillFilePath, 'utf8');
    expect(stubContent).toContain(BROWSER_SKILL_VERSION);
    expect(stubContent).toContain('/api/browser/navigate');

    // Simulate an outdated v1 skill stub and verify syncInstalledBuiltinSkills upgrades it in place
    fs.writeFileSync(claudeTarget!.skillFilePath, '<!-- phasor-browser-v1 -->\nold stub', 'utf8');
    const updated = syncInstalledBuiltinSkills(fakeHome);
    expect(updated).toContain(claudeTarget!.skillFilePath);
    expect(fs.readFileSync(claudeTarget!.skillFilePath, 'utf8')).toContain(BROWSER_SKILL_VERSION);
    // Uninstalled targets must not be created by sync
    const codexTarget = browserSummary?.targets.find((t) => t.id === 'codex');
    expect(fs.existsSync(codexTarget!.skillFilePath)).toBe(false);
    // Verify Pi CLI native skills root (~/.pi/agent/skills) is registered in builtin skill targets
    const piTarget = browserSummary?.targets.find((t) => t.id === 'pi');
    expect(piTarget).toBeDefined();
    expect(piTarget!.skillFilePath.replace(/\\/g, '/')).toContain(
      '/.pi/agent/skills/phasor-browser/SKILL.md'
    );
  });

  it('executes browser commands over mock bridge, persists screenshots, and enforces policy guards', async () => {
    const dataDir = createTempDir('phasor-browser-data-');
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

    // Offline bridge returns 503
    const offlineRes = await app.request('/api/browser/snapshot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    expect(offlineRes.status).toBe(503);

    // Attach mock bridge client
    const mockWs = new MockBridgeSocket();
    const tinyPngBase64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

    mockWs.onSend = (cmd) => {
      if (cmd.action === 'screenshot') {
        mockWs.emit(
          'message',
          JSON.stringify({
            type: 'browser.response',
            requestId: cmd.requestId,
            ok: true,
            result: {
              base64: tinyPngBase64,
              width: 1280,
              height: 720,
              url: 'http://localhost:5173'
            }
          })
        );
      } else {
        mockWs.emit(
          'message',
          JSON.stringify({
            type: 'browser.response',
            requestId: cmd.requestId,
            ok: true,
            result: { url: 'http://localhost:5173', title: 'Test App', elementCount: 2 }
          })
        );
      }
    };

    runtime.browserBridge.attachClient(mockWs as unknown as WebSocket);
    expect(runtime.browserBridge.isConnected()).toBe(true);

    // Console log streaming
    mockWs.emit(
      'message',
      JSON.stringify({
        type: 'browser.console',
        entry: { taskId: 't1', level: 'error', message: 'Uncaught ReferenceError: foo' }
      })
    );
    const consoleRes = await app.request('/api/browser/console?taskId=t1&level=error');
    expect(consoleRes.status).toBe(200);
    const consoleJson = (await consoleRes.json()) as {
      count: number;
      logs: Array<{ message: string }>;
    };
    expect(consoleJson.count).toBe(1);
    expect(consoleJson.logs[0].message).toContain('ReferenceError');

    // Screenshot saves PNG on disk
    const shotRes = await app.request('/api/browser/screenshot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ taskId: 't1' })
    });
    expect(shotRes.status).toBe(200);
    const shotJson = (await shotRes.json()) as { filePath: string; bytes: number };
    expect(fs.existsSync(shotJson.filePath)).toBe(true);
    expect(shotJson.bytes).toBeGreaterThan(20);

    // Policy: disable allowEval and confirm eval is rejected
    runtime.updateSettings({
      browserSkill: { ...DEFAULT_SETTINGS.browserSkill, allowEval: false }
    });
    const evalRes = await app.request('/api/browser/eval', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ expression: 'document.title' })
    });
    expect(evalRes.status).toBe(400);
    expect(await evalRes.text()).toContain('BROWSER_EVAL_DISABLED');

    // Live skill guide via HTTP & MCP
    const guideRes = await app.request('/api/skills/builtin/phasor-browser/guide');
    expect(guideRes.status).toBe(200);
    const guideText = await guideRes.text();
    expect(guideText).toContain('Desktop browser bridge connected: `true`');
    expect(guideText).toContain('phasor_browser_select');
    expect(guideText).toContain('phasor_browser_drag');
    expect(guideText).toContain('phasor_browser_inspect');

    // Extended automation routes: select, drag, hover, press-key, wait, inspect
    const automationEndpoints = [
      { path: '/api/browser/select', body: { ref: 'e3', label: 'Pro' }, expectedAction: 'select' },
      {
        path: '/api/browser/drag',
        body: { sourceRef: 'e4', targetRef: 'e7', steps: 8 },
        expectedAction: 'drag'
      },
      { path: '/api/browser/hover', body: { ref: 'e2' }, expectedAction: 'hover' },
      {
        path: '/api/browser/press-key',
        body: { key: 'Enter', modifiers: ['control'] },
        expectedAction: 'press_key'
      },
      {
        path: '/api/browser/wait',
        body: { text: 'Saved', timeoutMs: 2000 },
        expectedAction: 'wait'
      },
      { path: '/api/browser/inspect', body: { selector: '#submit-btn' }, expectedAction: 'inspect' }
    ];

    for (const ep of automationEndpoints) {
      const beforeCount = mockWs.sent.length;
      const res = await app.request(ep.path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(ep.body)
      });
      expect(res.status).toBe(200);
      const lastCmd = JSON.parse(mockWs.sent[mockWs.sent.length - 1]) as {
        action: string;
        params: Record<string, unknown>;
      };
      expect(mockWs.sent.length).toBe(beforeCount + 1);
      expect(lastCmd.action).toBe(ep.expectedAction);
    }

    // MCP tool catalog and dispatch for new browser automation tools
    const toolNames = PHASOR_MCP_TOOLS.map((t) => t.name);
    expect(toolNames).toContain('phasor_browser_select');
    expect(toolNames).toContain('phasor_browser_drag');
    expect(toolNames).toContain('phasor_browser_hover');
    expect(toolNames).toContain('phasor_browser_press_key');
    expect(toolNames).toContain('phasor_browser_wait');
    expect(toolNames).toContain('phasor_browser_inspect');

    const mcpDragRes = await app.request('/api/mcp/rpc', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 101,
        method: 'tools/call',
        params: {
          name: 'phasor_browser_drag',
          arguments: { sourceRef: 'e1', targetRef: 'e9', mode: 'auto' }
        }
      })
    });
    expect(mcpDragRes.status).toBe(200);
    const mcpDragJson = (await mcpDragRes.json()) as { result?: { isError?: boolean } };
    expect(mcpDragJson.result?.isError).toBeUndefined();
    const lastMcpCmd = JSON.parse(mockWs.sent[mockWs.sent.length - 1]) as { action: string };
    expect(lastMcpCmd.action).toBe('drag');
  });

  it('prunes old screenshots cleanly via BrowserBridgeManager', () => {
    const dir = createTempDir('phasor-prune-');
    const mgr = new BrowserBridgeManager(dir);
    const saved = mgr.saveScreenshot({
      taskId: 'prune_test',
      base64:
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      retentionHours: 24
    });
    expect(fs.existsSync(saved.filePath)).toBe(true);
    mgr.dispose();
  });
});
