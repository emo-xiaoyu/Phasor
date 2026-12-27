import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { PhasorStore } from '@phasor/core';
import type { Task, WorkflowNodeExecution, WorkflowTemplate } from '@phasor/protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { syncBuiltinMcpToTargets } from '../extensions.js';
import { createAuthMiddleware } from '../routes/middleware.js';
import { PhasorRuntime } from '../runtime.js';
import { createDaemonApp } from '../server.js';
import { BotInboxService, normalizeInboxApprovalDecision } from '../services/bot-inbox-service.js';
import { BotJobQueue } from '../services/bot-job-queue.js';
import { runBrowserScript } from '../services/browser-script-runner.js';
import { inspectDatabaseFile } from '../services/db-inspector.js';
import { getTaskGitOverview } from '../services/git-workbench.js';
import { buildWslTcpBridgeArgs, startLoopbackTcpForwarder } from '../services/remote-bridge.js';
import { evaluateIncomingWorkflowEdges, WorkflowEngine } from '../services/workflow-engine.js';
import { TerminalManager } from '../terminal.js';

const cleanups: Array<() => void> = [];

afterEach(() => {
  while (cleanups.length > 0) {
    cleanups.pop()?.();
  }
});

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  cleanups.push(() => {
    if (fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
  return dir;
}

function createPluginHarness() {
  const dataDir = makeTempDir('phasor-audit-data-');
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
  return { app, runtime, dataDir };
}

async function seedSqliteFile(dbPath: string, sql: string): Promise<void> {
  const mod = (await import('node:sqlite')) as {
    DatabaseSync: new (p: string) => { exec: (s: string) => void; close: () => void };
  };
  const db = new mod.DatabaseSync(dbPath);
  try {
    db.exec(sql);
  } finally {
    db.close();
  }
}

describe('Daemon audit regression fixes', () => {
  it('inspects SQLite files via external Node/Python/CLI fallback when built-in node:sqlite is disabled (Electron Node 20)', async () => {
    const dir = makeTempDir('phasor-sqlite-fallback-');
    const dbPath = path.join(dir, 'sample.sqlite');
    await seedSqliteFile(
      dbPath,
      `
      CREATE TABLE audit_logs (id INTEGER PRIMARY KEY, action TEXT NOT NULL);
      INSERT INTO audit_logs (id, action) VALUES (1, 'CREATE'), (2, 'DELETE'), (3, 'UPDATE');
      `
    );

    const prev = process.env.PHASOR_DISABLE_BUILTIN_SQLITE;
    process.env.PHASOR_DISABLE_BUILTIN_SQLITE = '1';
    try {
      const res = await inspectDatabaseFile({ filePath: dbPath, table: 'audit_logs', limit: 2 });
      expect(res.engine).toBe('sqlite');
      expect(res.activeTable).toBe('audit_logs');
      expect(res.tables.find((t) => t.name === 'audit_logs')?.rowCount).toBe(3);
      expect(res.rows).toHaveLength(2);
      expect(res.truncated).toBe(true);
      expect(res.rows[1]).toMatchObject({ id: 2, action: 'DELETE' });
    } finally {
      if (prev === undefined) delete process.env.PHASOR_DISABLE_BUILTIN_SQLITE;
      else process.env.PHASOR_DISABLE_BUILTIN_SQLITE = prev;
    }
  });

  it('blocks URL.constructor sandbox escape inside browser-script-runner isolated worker', async () => {
    const res = await runBrowserScript(
      {
        executeAction: async () => ({ ok: true }),
        requestHandoff: async () => ({ ok: true }),
        getConsoleLogs: () => []
      },
      {
        code: `
          const escaped = URL.constructor('return typeof process !== "undefined" ? process.pid : "blocked"')();
          return escaped;
        `,
        timeoutMs: 5000
      }
    );
    expect(res.ok).toBe(false);
    expect(res.error ?? '').not.toBe('');
  });

  it('idempotently replaces Codex TOML phasor-workbench section without duplicating or clobbering other servers', () => {
    const fakeHome = makeTempDir('phasor-codex-toml-');
    const codexDir = path.join(fakeHome, '.codex');
    fs.mkdirSync(codexDir, { recursive: true });
    const configPath = path.join(codexDir, 'config.toml');
    fs.writeFileSync(
      configPath,
      [
        'model = "o3"',
        '',
        '[mcp_servers.phasor-workbench]',
        'command = "old-node"',
        'args = ["/old.cjs"]',
        '',
        '[mcp_servers.phasor-workbench.env]',
        'OLD_VAR = "1"',
        '',
        '[mcp_servers.other-tool]',
        'command = "npx"',
        'args = ["-y", "other-mcp"]',
        ''
      ].join('\n'),
      'utf8'
    );

    const run1 = syncBuiltinMcpToTargets({
      command: 'node',
      args: ['/new/phasor-mcp.cjs'],
      availableAgentIds: new Set(['codex']),
      targetIds: ['codex'],
      homeDir: fakeHome
    });
    expect(run1.syncedPaths).toContain(configPath);

    const run2 = syncBuiltinMcpToTargets({
      command: 'node',
      args: ['/new/phasor-mcp.cjs'],
      availableAgentIds: new Set(['codex']),
      targetIds: ['codex'],
      homeDir: fakeHome
    });
    expect(run2.syncedPaths).toContain(configPath);

    const finalToml = fs.readFileSync(configPath, 'utf8');
    const matches = finalToml.match(/^\[mcp_servers\.(?:"phasor-workbench"|phasor-workbench)/gm);
    expect(matches).toHaveLength(1);
    expect(finalToml).not.toContain('old-node');
    expect(finalToml).not.toContain('OLD_VAR');
    expect(finalToml).toContain('[mcp_servers.other-tool]');
    expect(finalToml).toContain('command = "npx"');
  });

  it('preserves first character of unstaged paths in git-workbench getTaskGitOverview', () => {
    const repoDir = makeTempDir('phasor-git-porcelain-');
    fs.writeFileSync(path.join(repoDir, 'alpha.ts'), 'export const a = 1;\n', 'utf8');
    execFileSync('git', ['init'], { cwd: repoDir, windowsHide: true });
    execFileSync('git', ['config', 'user.email', 'test@phasor.local'], {
      cwd: repoDir,
      windowsHide: true
    });
    execFileSync('git', ['config', 'user.name', 'Phasor Test'], {
      cwd: repoDir,
      windowsHide: true
    });
    execFileSync('git', ['add', 'alpha.ts'], { cwd: repoDir, windowsHide: true });
    execFileSync('git', ['commit', '-m', 'init'], { cwd: repoDir, windowsHide: true });

    // Modify without staging so git status --porcelain starts with leading space: " M alpha.ts"
    fs.writeFileSync(path.join(repoDir, 'alpha.ts'), 'export const a = 2;\n', 'utf8');

    const fakeTask = {
      id: 'task-git-1',
      title: 'Git Test',
      description: '',
      repoPath: repoDir,
      branchName: 'main',
      worktreePath: repoDir,
      useWorktree: false,
      status: 'todo',
      activeAgentId: 'simulator',
      activeProfileId: null,
      activeModel: null,
      executionMode: 'full-auto',
      reasoningEffort: 'medium',
      previewUrl: null,
      sessionIds: {},
      kind: 'task',
      parentTaskId: null,
      subTopicKind: null,
      forkFromNodeId: null,
      worktreeMode: 'shared_parent',
      priority: 'normal',
      tags: [],
      checklist: [],
      archived: false,
      pinned: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    } as Task;

    const overview = getTaskGitOverview(fakeTask);
    expect(overview?.isGitRepo).toBe(true);
    expect(overview?.changedFiles).toContain('alpha.ts');
    const entry = overview?.changedEntries.find((e) => e.path === 'alpha.ts');
    expect(entry).toEqual({ status: 'M', path: 'alpha.ts' });
  });

  it('fails closed on invalid approval decisions and triggers retryJob on auth inbox retry', async () => {
    expect(() => normalizeInboxApprovalDecision('bogus_decision')).toThrow(/Invalid approval/);
    expect(normalizeInboxApprovalDecision('allow_once')).toBe('allow_once');
    expect(normalizeInboxApprovalDecision('reject')).toBe('reject_once');

    const dir = makeTempDir('phasor-inbox-auth-');
    const store = new PhasorStore(dir);
    const inbox = new BotInboxService(
      store,
      { listApprovals: () => [], resolveApproval: () => undefined },
      () => {}
    );
    const retrySpy = vi.fn(async () => {});
    const cancelSpy = vi.fn(() => true);
    inbox.bindJobHandlers({ retryJob: retrySpy, cancelJob: cancelSpy });

    const authItem = inbox.create({
      botId: 'bot-1',
      kind: 'auth',
      title: 'Auth expired',
      relatedJobId: 'job-auth-1'
    });
    const resolved = await inbox.resolve(authItem.id, { decision: 'retry' });
    expect(resolved?.status).toBe('resolved');
    expect(retrySpy).toHaveBeenCalledWith('job-auth-1');
  });

  it('preserves running jobs for startup recovery and rejects queued entries on BotJobQueue.dispose()', async () => {
    const dir = makeTempDir('phasor-queue-dispose-');
    const store1 = new PhasorStore(dir);
    const inbox1 = new BotInboxService(
      store1,
      { listApprovals: () => [], resolveApproval: () => undefined },
      () => {}
    );
    const queue1 = new BotJobQueue(store1, dir, inbox1, () => {});

    let releaseFirst!: () => void;
    let firstStarted!: () => void;
    const firstStartedPromise = new Promise<void>((r) => {
      firstStarted = r;
    });

    const firstEnq = queue1.enqueue(
      { botId: 'bot-shut', title: 'Running Job', description: '', source: 'manual' },
      async (ctx) => {
        firstStarted();
        await new Promise<void>((resolve, reject) => {
          releaseFirst = resolve;
          ctx.signal.addEventListener('abort', () => reject(new Error('Aborted for shutdown')), {
            once: true
          });
        });
        return { summary: 'done' };
      }
    );

    const secondEnq = queue1.enqueue(
      { botId: 'bot-shut', title: 'Queued Job', description: '', source: 'manual' },
      async () => ({ summary: 'second' })
    );

    await firstStartedPromise;
    queue1.dispose();

    await expect(secondEnq.completion).rejects.toThrow(/disposed/i);
    await expect(firstEnq.completion).rejects.toThrow(/Aborted for shutdown/i);
    releaseFirst?.();

    // Job must NOT be marked terminal 'cancelled'
    const persistedAfterDispose = store1.getBotJob(firstEnq.job.id);
    expect(persistedAfterDispose?.status).toBe('running');

    // Fresh daemon boot recovers it as recoverable_failed
    const store2 = new PhasorStore(dir);
    const inbox2 = new BotInboxService(
      store2,
      { listApprovals: () => [], resolveApproval: () => undefined },
      () => {}
    );
    const queue2 = new BotJobQueue(store2, dir, inbox2, () => {});
    const summary = queue2.recoverOnStartup();
    expect(summary.recoverableJobs).toBe(1);
    expect(queue2.getJob(firstEnq.job.id)?.status).toBe('recoverable_failed');
  });

  it('enforces plugin symlink containment, allows ..foo.ts, blocks redirect/loopback SSRF, maps envFromConfig, and honors task priority', async () => {
    const { app, runtime, dataDir } = createPluginHarness();
    const repoDir = makeTempDir('phasor-plugin-sec-repo-');
    const outsideDir = makeTempDir('phasor-plugin-sec-outside-');
    const secretFile = path.join(outsideDir, 'secret.txt');
    fs.writeFileSync(secretFile, 'TOP_SECRET_OUTSIDE', 'utf8');
    fs.writeFileSync(path.join(repoDir, '..foo.ts'), 'export const validDotDot = true;\n', 'utf8');

    let symlinkCreated = false;
    try {
      fs.symlinkSync(secretFile, path.join(repoDir, 'escape-link.txt'));
      symlinkCreated = true;
    } catch {
      // Some unprivileged Windows setups disallow symlink creation; skip symlink-specific assertion if so
    }

    // Start local HTTP server that redirects to unauthorized domain
    const redirServer = http.createServer((req, res) => {
      if (req.url === '/redirect-evil') {
        res.writeHead(302, { Location: 'https://unauthorized-redirect.example/leak' });
        res.end();
        return;
      }
      if (req.url === '/redirect-localhost') {
        const addr = redirServer.address();
        const port = typeof addr === 'object' && addr ? addr.port : 0;
        res.writeHead(302, { Location: `http://localhost:${port}/secret` });
        res.end();
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
    });
    await new Promise<void>((resolve) => redirServer.listen(0, '127.0.0.1', () => resolve()));
    cleanups.push(() => redirServer.close());
    const port =
      typeof redirServer.address() === 'object' && redirServer.address()
        ? (redirServer.address() as net.AddressInfo).port
        : 0;

    const pluginDir = path.join(dataDir, 'plugins', 'sec-audit-plugin');
    fs.mkdirSync(path.join(pluginDir, 'ui'), { recursive: true });
    fs.writeFileSync(path.join(pluginDir, 'ui', 'index.html'), '<h1>ok</h1>', 'utf8');
    if (symlinkCreated) {
      try {
        fs.symlinkSync(secretFile, path.join(pluginDir, 'ui', 'leak.html'));
      } catch {
        // Ignore if symlink fails
      }
    }

    fs.writeFileSync(
      path.join(pluginDir, 'phasor-plugin.json'),
      JSON.stringify(
        {
          id: 'sec-audit-plugin',
          version: '0.1.0',
          name: { zh: '安全测试插件', en: 'Sec Audit Plugin' },
          description: { zh: '测试安全边界', en: 'Security boundary tests' },
          author: { name: 'Phasor Test' },
          main: './index.mjs',
          permissions: [
            'tasks:read',
            'tasks:write',
            'filesystem:worktree-read',
            'network:127.0.0.1',
            'ui:panel'
          ],
          configSchema: [
            {
              key: 'apiToken',
              type: 'secret',
              label: { zh: 'Token', en: 'Token' },
              required: false,
              defaultValue: ''
            }
          ],
          contributes: {
            taskSources: [{ id: 'sec-src', supportsTwoWaySync: false }],
            mcpServers: [
              {
                name: 'sec-mcp',
                transport: 'stdio',
                command: 'node',
                args: ['server.js'],
                envFromConfig: { SEC_API_TOKEN: 'apiToken' }
              }
            ],
            mcpTools: [
              {
                name: 'sec_read',
                description: 'Read workspace file',
                inputSchema: { type: 'object', properties: { file: { type: 'string' } } }
              },
              {
                name: 'sec_fetch',
                description: 'Fetch URL',
                inputSchema: { type: 'object', properties: { url: { type: 'string' } } }
              }
            ],
            uiPanels: [
              {
                id: 'sec-panel',
                slot: 'inspector.tab',
                title: { zh: 'Sec', en: 'Sec' },
                entry: './ui/index.html'
              }
            ]
          }
        },
        null,
        2
      ),
      'utf8'
    );

    fs.writeFileSync(
      path.join(pluginDir, 'index.mjs'),
      `export default {
        taskSources: {
          'sec-src': {
            async pullTasks() {
              return [
                { externalId: '1', title: 'Urgent Synced', description: 'u', priority: 'urgent' },
                { externalId: '2', title: 'Medium Synced', description: 'm', priority: 'medium' }
              ];
            }
          }
        },
        mcpTools: {
          async sec_read(args, ctx) {
            return { text: ctx.workspace.readText(args.file) };
          },
          async sec_fetch(args, ctx) {
            return await ctx.http.requestText(args.url);
          }
        }
      };\n`,
      'utf8'
    );

    const task = runtime.createTask({
      title: 'Sec Task',
      description: '',
      repoPath: repoDir,
      useWorktree: false,
      activeAgentId: 'simulator',
      activeProfileId: null,
      activeModel: null,
      executionMode: 'full-auto',
      reasoningEffort: 'medium',
      previewUrl: null
    });

    await app.request('/api/plugins');

    // Configure secret & verify envFromConfig propagates to getActivePluginMcpServers
    await app.request('/api/plugins/sec-audit-plugin', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ config: { apiToken: 'tok-xyz-123' } })
    });
    const mcpServers = runtime.plugins.getActivePluginMcpServers();
    const secMcp = mcpServers.find((s) => s.name === 'sec-mcp');
    expect(secMcp?.env).toEqual({ SEC_API_TOKEN: 'tok-xyz-123' });

    // Valid filename starting with ".." inside workspace MUST succeed
    const dotDotRes = await app.request('/api/plugins/sec-audit-plugin/invoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ toolName: 'sec_read', args: { file: '..foo.ts' }, taskId: task.id })
    });
    expect(dotDotRes.status).toBe(200);
    const dotDotBody = (await dotDotRes.json()) as { data: { text: string } };
    expect(dotDotBody.data.text).toContain('validDotDot');

    // Symlink escaping workspace and UI dir must be blocked
    if (symlinkCreated) {
      const symRes = await app.request('/api/plugins/sec-audit-plugin/invoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          toolName: 'sec_read',
          args: { file: 'escape-link.txt' },
          taskId: task.id
        })
      });
      expect(symRes.status).toBe(400);

      const uiLeak = await app.request('/api/plugins/sec-audit-plugin/ui/leak.html');
      expect(uiLeak.status).toBe(404);
    }

    // Redirect to unpermitted host or unpermitted loopback alias must be blocked
    const redirEvil = await app.request('/api/plugins/sec-audit-plugin/invoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        toolName: 'sec_fetch',
        args: { url: `http://127.0.0.1:${port}/redirect-evil` },
        taskId: task.id
      })
    });
    expect(redirEvil.status).toBe(400);

    const redirLocal = await app.request('/api/plugins/sec-audit-plugin/invoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        toolName: 'sec_fetch',
        args: { url: `http://127.0.0.1:${port}/redirect-localhost` },
        taskId: task.id
      })
    });
    expect(redirLocal.status).toBe(400);

    // Synced tasks honor priority ('urgent' stays 'urgent', 'medium' normalizes to 'normal')
    runtime.updateSettings({
      projects: [
        {
          id: 'proj-sec-audit',
          name: 'Sec Audit Repo',
          repoPath: repoDir,
          defaultPreviewUrl: '',
          defaultAgentId: 'simulator'
        }
      ],
      git: {
        ...runtime.getSanitizedSettings().git,
        defaultUseWorktree: false
      }
    });
    const syncRes = await app.request('/api/plugins/sec-audit-plugin/sync', { method: 'POST' });
    expect(syncRes.status).toBe(200);
    const tasks = runtime.listTasks();
    expect(tasks.find((t) => t.title === 'Urgent Synced')?.priority).toBe('urgent');
    expect(tasks.find((t) => t.title === 'Medium Synced')?.priority).toBe('normal');
  }, 30_000);

  it('supports DB Lens SQL string-literal DELETE, Env Guard .gitignore accuracy, and Git Storyteller CJK + true creation commit', async () => {
    const { app, runtime } = createPluginHarness();
    const repoDir = makeTempDir('phasor-devtools-audit-');
    fs.mkdirSync(path.join(repoDir, 'data'), { recursive: true });
    fs.mkdirSync(path.join(repoDir, 'src'), { recursive: true });

    const dbPath = path.join(repoDir, 'data', 'logs.sqlite');
    await seedSqliteFile(
      dbPath,
      `
      CREATE TABLE logs (id INTEGER PRIMARY KEY, action TEXT NOT NULL);
      INSERT INTO logs (id, action) VALUES (1, 'CREATE'), (2, 'DELETE');
      `
    );

    // .gitignore ONLY ignores .env.local, NOT .env!
    fs.writeFileSync(path.join(repoDir, '.gitignore'), '.env.local\n', 'utf8');
    fs.writeFileSync(
      path.join(repoDir, '.env'),
      [
        'DATABASE_URL=file:./data/logs.sqlite?authToken=super_secret_turso_tok',
        'REDIS_URL=redis://bare_secret_token@redis.internal:6379/0'
      ].join('\n'),
      'utf8'
    );
    fs.writeFileSync(path.join(repoDir, '.env.production.local'), 'PROD_FLAG=1\n', 'utf8');
    fs.writeFileSync(
      path.join(repoDir, '.env.production.example'),
      'PROD_FLAG=\nDATABASE_URL=\n',
      'utf8'
    );

    // CJK filename with 2 commits by distinct authors
    const cjkRel = 'src/中文模块.ts';
    fs.writeFileSync(path.join(repoDir, cjkRel), 'export const v = 1;\n', 'utf8');
    execFileSync('git', ['init'], { cwd: repoDir, windowsHide: true });
    execFileSync('git', ['config', 'user.email', 'creator@phasor.local'], {
      cwd: repoDir,
      windowsHide: true
    });
    execFileSync('git', ['config', 'user.name', 'Creator Alice'], {
      cwd: repoDir,
      windowsHide: true
    });
    execFileSync('git', ['add', cjkRel, '.gitignore', '.env.production.example'], {
      cwd: repoDir,
      windowsHide: true
    });
    execFileSync('git', ['commit', '-m', 'feat: create cjk module'], {
      cwd: repoDir,
      windowsHide: true
    });

    execFileSync('git', ['config', 'user.name', 'Modifier Bob'], {
      cwd: repoDir,
      windowsHide: true
    });
    fs.writeFileSync(path.join(repoDir, cjkRel), 'export const v = 2;\n', 'utf8');
    execFileSync('git', ['add', cjkRel], { cwd: repoDir, windowsHide: true });
    execFileSync('git', ['commit', '-m', 'fix: update cjk module'], {
      cwd: repoDir,
      windowsHide: true
    });

    const task = runtime.createTask({
      title: 'Devtools Audit Task',
      description: '',
      repoPath: repoDir,
      useWorktree: false,
      activeAgentId: 'simulator',
      activeProfileId: null,
      activeModel: null,
      executionMode: 'full-auto',
      reasoningEffort: 'medium',
      previewUrl: null
    });

    for (const id of ['com.phasor.db-lens', 'com.phasor.env-guard', 'com.phasor.git-storyteller']) {
      const res = await app.request('/api/plugins/install', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ marketplaceId: id, trustPermissions: true })
      });
      expect(res.status).toBe(201);
    }

    // 1. DB Lens: SELECT with 'DELETE' string literal MUST succeed + URL masking hides tokens
    const dbDisc = (await (
      await app.request('/api/plugins/com.phasor.db-lens/invoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ toolName: 'db_lens_discover', args: {}, taskId: task.id })
      })
    ).json()) as {
      ok: boolean;
      data: { envConnections: Array<{ key: string; maskedTarget: string }> };
    };
    expect(dbDisc.ok).toBe(true);
    expect(dbDisc.data.envConnections.find((e) => e.key === 'DATABASE_URL')?.maskedTarget).toBe(
      'file:./data/logs.sqlite'
    );
    expect(dbDisc.data.envConnections.find((e) => e.key === 'REDIS_URL')?.maskedTarget).toBe(
      'redis://***@redis.internal:6379/0'
    );

    const dbQueryRes = await app.request('/api/plugins/com.phasor.db-lens/invoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        toolName: 'db_lens_inspect',
        args: {
          path: 'data/logs.sqlite',
          query: "/* check delete events */ SELECT * FROM logs WHERE action = 'DELETE'"
        },
        taskId: task.id
      })
    });
    expect(dbQueryRes.status).toBe(200);
    const dbQueryBody = (await dbQueryRes.json()) as {
      ok: boolean;
      data: { rows: Array<{ id: number; action: string }> };
    };
    expect(dbQueryBody.ok).toBe(true);
    expect(dbQueryBody.data.rows).toEqual([{ id: 2, action: 'DELETE' }]);

    // DB Lens must also succeed via external SQLite fallback when built-in node:sqlite is disabled
    const prevSqliteFlag = process.env.PHASOR_DISABLE_BUILTIN_SQLITE;
    process.env.PHASOR_DISABLE_BUILTIN_SQLITE = '1';
    try {
      const fallbackQueryRes = await app.request('/api/plugins/com.phasor.db-lens/invoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          toolName: 'db_lens_inspect',
          args: {
            path: 'data/logs.sqlite',
            query: "SELECT * FROM logs WHERE action = 'DELETE'"
          },
          taskId: task.id
        })
      });
      expect(fallbackQueryRes.status).toBe(200);
      const fallbackBody = (await fallbackQueryRes.json()) as {
        ok: boolean;
        data: { rows: Array<{ id: number; action: string }> };
      };
      expect(fallbackBody.ok).toBe(true);
      expect(fallbackBody.data.rows).toEqual([{ id: 2, action: 'DELETE' }]);
    } finally {
      if (prevSqliteFlag === undefined) delete process.env.PHASOR_DISABLE_BUILTIN_SQLITE;
      else process.env.PHASOR_DISABLE_BUILTIN_SQLITE = prevSqliteFlag;
    }

    // 2. Env Guard: .gitignore with ONLY .env.local must report gitignoreProtectsEnv=false when .env exists
    const envAudit1 = (await (
      await app.request('/api/plugins/com.phasor.env-guard/invoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ toolName: 'env_guard_audit', args: {}, taskId: task.id })
      })
    ).json()) as {
      ok: boolean;
      data: {
        envFiles: string[];
        templateFiles: string[];
        gitignoreProtectsEnv: boolean;
      };
    };
    expect(envAudit1.ok).toBe(true);
    expect(envAudit1.data.envFiles).toContain('.env');
    expect(envAudit1.data.envFiles).toContain('.env.production.local');
    expect(envAudit1.data.templateFiles).toContain('.env.production.example');
    expect(envAudit1.data.gitignoreProtectsEnv).toBe(false);

    // Now cover both .env and .env.*.local in .gitignore -> must report gitignoreProtectsEnv=true
    fs.writeFileSync(path.join(repoDir, '.gitignore'), '/.env\n.env.*.local\n', 'utf8');
    const envAudit2 = (await (
      await app.request('/api/plugins/com.phasor.env-guard/invoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ toolName: 'env_guard_audit', args: {}, taskId: task.id })
      })
    ).json()) as {
      ok: boolean;
      data: { gitignoreProtectsEnv: boolean };
    };
    expect(envAudit2.ok).toBe(true);
    expect(envAudit2.data.gitignoreProtectsEnv).toBe(true);

    // 3. Git Storyteller: CJK file appears in hotspots, analyzedCommits reflects actual 2 commits,
    // and createdBy reports true original creator even when timeline limit=1!
    const hotBody = (await (
      await app.request('/api/plugins/com.phasor.git-storyteller/invoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          toolName: 'git_storyteller_hotspots',
          args: { limitCommits: 500 },
          taskId: task.id
        })
      })
    ).json()) as {
      ok: boolean;
      data: { analyzedCommits: number; hotspots: Array<{ path: string; commits: number }> };
    };
    expect(hotBody.ok).toBe(true);
    expect(hotBody.data.analyzedCommits).toBe(2);
    expect(hotBody.data.hotspots.some((h) => h.path === cjkRel && h.commits === 2)).toBe(true);

    const storyBody = (await (
      await app.request('/api/plugins/com.phasor.git-storyteller/invoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          toolName: 'git_storyteller_file',
          args: { path: cjkRel, limit: 1 },
          taskId: task.id
        })
      })
    ).json()) as {
      ok: boolean;
      data: {
        createdBy: string | null;
        totalCommitsShown: number;
        timeline: Array<{ author: string }>;
      };
    };
    expect(storyBody.ok).toBe(true);
    expect(storyBody.data.totalCommitsShown).toBe(1);
    expect(storyBody.data.timeline[0]?.author).toBe('Modifier Bob');
    expect(storyBody.data.createdBy).toBe('Creator Alice');
  }, 30_000);

  it('blocks protocol-relative // fetch URLs and enforces sensitive-page handoff in executeBrowserBatch', async () => {
    const { runtime } = createPluginHarness();
    const repoDir = makeTempDir('phasor-browser-guard-');
    const cur = runtime.getSanitizedSettings();
    runtime.updateSettings({
      browserSkill: {
        ...cur.browserSkill,
        enabled: true,
        originPolicy: 'allowlist',
        allowedOrigins: ['https://checkout.stripe.com'],
        autoHandoffSensitivePages: true
      }
    });
    const task = runtime.createTask({
      title: 'Browser Guard Task',
      description: '',
      repoPath: repoDir,
      useWorktree: false,
      activeAgentId: 'simulator',
      activeProfileId: null,
      activeModel: null,
      executionMode: 'full-auto',
      reasoningEffort: 'medium',
      previewUrl: 'https://checkout.stripe.com/pay/cs_test_123'
    });

    await expect(
      runtime.executeBrowserAction('fetch', { taskId: task.id, url: '//evil.example/steal' })
    ).rejects.toThrow(/BROWSER_ORIGIN_BLOCKED/);

    await expect(
      runtime.executeBrowserBatch({
        taskId: task.id,
        actions: [{ action: 'fetch', url: '//evil.example/steal' }]
      })
    ).rejects.toThrow(/BROWSER_ORIGIN_BLOCKED/);

    await expect(
      runtime.executeBrowserBatch({
        taskId: task.id,
        actions: [{ action: 'click', ref: 'e1' }]
      })
    ).rejects.toThrow(/BROWSER_SENSITIVE_PAGE_HANDOFF/);
  });

  it('forwards traffic through loopback TCP forwarder without triggering 403 LAN access disabled', async () => {
    const args = buildWslTcpBridgeArgs('Ubuntu-24.04', 4330);
    expect(args.slice(0, 4)).toEqual(['-d', 'Ubuntu-24.04', '--', 'node']);
    expect(() => buildWslTcpBridgeArgs('Ubuntu', 0)).toThrow(/Invalid WSL remote port/);

    const { Hono } = await import('hono');
    const { serve } = await import('@hono/node-server');
    const app = new Hono();
    app.use(
      '/api/*',
      createAuthMiddleware(() => ({
        allowLanAccess: false,
        requireAccessToken: false,
        accessToken: ''
      }))
    );
    app.get('/api/ping-wsl', (c) => c.json({ ok: true, loopback: true }));

    const upstream = serve({ fetch: app.fetch, hostname: '127.0.0.1', port: 0 });
    await new Promise<void>((resolve) => {
      if (upstream.listening) resolve();
      else upstream.once('listening', () => resolve());
    });
    cleanups.push(() => upstream.close());
    const upstreamPort = (upstream.address() as net.AddressInfo).port;

    const forwarder = await startLoopbackTcpForwarder({
      localPort: 0,
      createUpstream: () => {
        const sock = net.connect(upstreamPort, '127.0.0.1');
        return {
          stdin: sock,
          stdout: sock,
          kill: () => sock.destroy(),
          onExit: (cb) => {
            sock.once('close', cb);
            sock.once('error', cb);
          }
        };
      }
    });
    cleanups.push(() => forwarder.close());

    const res = await fetch(`http://127.0.0.1:${forwarder.port}/api/ping-wsl`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, loopback: true });
  });

  it('evaluates mixed/skipped conditional workflow joins accurately and executes independent DAG branches in parallel waves', async () => {
    const makeState = (
      nodeId: string,
      status: WorkflowNodeExecution['status']
    ): WorkflowNodeExecution => ({
      nodeId,
      status,
      taskId: null,
      runId: null,
      outputSummary: null,
      startedAt: null,
      finishedAt: null
    });

    // Diamond reconvergence: deploy succeeded, rollback was skipped -> notify MUST run
    expect(
      evaluateIncomingWorkflowEdges(
        [
          { id: 'e1', source: 'deploy', target: 'notify', condition: 'on_success' },
          { id: 'e2', source: 'rollback', target: 'notify', condition: 'on_success' }
        ],
        {
          deploy: makeState('deploy', 'completed'),
          rollback: makeState('rollback', 'skipped')
        }
      )
    ).toBe(true);

    // Homogeneous fan-in: one succeeded, one failed -> verify MUST skip
    expect(
      evaluateIncomingWorkflowEdges(
        [
          { id: 'e1', source: 'a', target: 'verify', condition: 'on_success' },
          { id: 'e2', source: 'b', target: 'verify', condition: 'on_success' }
        ],
        {
          a: makeState('a', 'completed'),
          b: makeState('b', 'failed')
        }
      )
    ).toBe(false);

    // Mixed on_success + on_failure incoming edges: one satisfied -> join MUST run
    expect(
      evaluateIncomingWorkflowEdges(
        [
          { id: 'e1', source: 'primary', target: 'join', condition: 'on_success' },
          { id: 'e2', source: 'fallback', target: 'join', condition: 'on_failure' }
        ],
        {
          primary: makeState('primary', 'completed'),
          fallback: makeState('fallback', 'skipped')
        }
      )
    ).toBe(true);

    // Parallel wave execution with upstream context forwarding using a mock runtime
    const launchedOrder: string[] = [];
    const activeRuns = new Map<string, { id: string; status: string }>();
    const createdPrompts = new Map<string, string>();
    let maxConcurrent = 0;
    let currentConcurrent = 0;
    let savedTemplates: WorkflowTemplate[] = [];

    const mockRuntime = {
      getSanitizedSettings: () => ({ board: { workflowTemplates: savedTemplates } }),
      updateSettings: (patch: { board?: { workflowTemplates?: WorkflowTemplate[] } }) => {
        if (patch.board?.workflowTemplates) savedTemplates = patch.board.workflowTemplates;
      },
      createTask: (input: { title: string; description: string }) => {
        const id = `task-${launchedOrder.length + 1}`;
        createdPrompts.set(input.title, input.description);
        return { id, ...input };
      },
      startRun: (taskId: string, opts: { prompt: string }) => {
        const runId = `run-${taskId}`;
        launchedOrder.push(taskId);
        currentConcurrent += 1;
        maxConcurrent = Math.max(maxConcurrent, currentConcurrent);
        activeRuns.set(taskId, { id: runId, status: 'running' });
        setTimeout(() => {
          currentConcurrent -= 1;
          activeRuns.set(taskId, { id: runId, status: 'completed' });
        }, 120);
        return { id: runId, taskId, prompt: opts.prompt, status: 'running' };
      },
      listRuns: (taskId: string) => {
        const r = activeRuns.get(taskId);
        return r ? [r] : [];
      },
      listTreeNodes: (taskId: string) => [
        { type: 'message', content: `Result summary from ${taskId}` }
      ],
      cancelRun: () => {},
      log: () => {}
    } as unknown as PhasorRuntime;

    const engine = new WorkflowEngine(mockRuntime);
    const tpl: WorkflowTemplate = {
      id: 'parallel-dag-test',
      name: 'Parallel DAG',
      description: 'Fan-out fan-in test',
      builtIn: false,
      budgetLimit: { maxRuns: 5, maxDurationSec: 300, maxEstimatedCostUsd: 5 },
      nodes: [
        {
          id: 'root',
          kind: 'agent_step',
          label: 'Root',
          agentId: 'simulator',
          prompt: 'Plan {{topic}}',
          conditionExpr: '',
          x: 0,
          y: 0
        },
        {
          id: 'branch-a',
          kind: 'agent_step',
          label: 'Branch A',
          agentId: 'simulator',
          prompt: 'Work A on {{topic}}',
          conditionExpr: '',
          x: 200,
          y: 0
        },
        {
          id: 'branch-b',
          kind: 'agent_step',
          label: 'Branch B',
          agentId: 'simulator',
          prompt: 'Work B on {{topic}}',
          conditionExpr: '',
          x: 200,
          y: 120
        },
        {
          id: 'merge',
          kind: 'agent_step',
          label: 'Merge',
          agentId: 'simulator',
          prompt: 'Combine {{topic}}',
          conditionExpr: '',
          x: 400,
          y: 60
        }
      ],
      edges: [
        { id: 'e1', source: 'root', target: 'branch-a', condition: 'on_success' },
        { id: 'e2', source: 'root', target: 'branch-b', condition: 'on_success' },
        { id: 'e3', source: 'branch-a', target: 'merge', condition: 'on_success' },
        { id: 'e4', source: 'branch-b', target: 'merge', condition: 'on_success' }
      ],
      createdAt: '',
      updatedAt: ''
    };
    engine.upsertTemplate(tpl);
    const wfRun = engine.startWorkflow(tpl.id, { repoPath: os.tmpdir(), topic: 'Alpha' });

    const deadline = Date.now() + 5000;
    while (Date.now() < deadline && wfRun.status === 'running') {
      await new Promise((r) => setTimeout(r, 40));
    }

    expect(wfRun.status).toBe('completed');
    expect(wfRun.runsUsed).toBe(4);
    expect(maxConcurrent).toBe(2);
    const mergePrompt = createdPrompts.get('[Parallel DAG] Merge') ?? '';
    expect(mergePrompt).toContain('[Upstream Workflow Context]');
    expect(mergePrompt).toContain('Branch A');
    expect(mergePrompt).toContain('Branch B');
  });
});
