import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { WebSocketServer } from 'ws';
import { registerBotRoutes } from './routes/bot.js';
import {
  createAuthMiddleware,
  createCorsMiddleware,
  handleDaemonError,
  verifyWsUpgrade
} from './routes/middleware.js';
import { registerSystemRoutes } from './routes/system.js';
import { registerTaskRoutes } from './routes/tasks.js';
import { PhasorRuntime } from './runtime.js';
import { HeartbeatScheduler } from './services/heartbeat.js';
import { PairingManager } from './services/pairing.js';
import { RemoteBridgeManager } from './services/remote-bridge.js';
import { ResourceMonitorService } from './services/resource-monitor.js';
import { WorkflowEngine } from './services/workflow-engine.js';
import { TerminalManager } from './terminal.js';

export interface DaemonOptions {
  port?: number;
  host?: string;
  dataDir?: string;
  webDistDir?: string;
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon'
};

function resolveDefaultWebDist(): string | null {
  if (
    process.env.PHASOR_WEB_DIST &&
    fs.existsSync(path.join(process.env.PHASOR_WEB_DIST, 'index.html'))
  ) {
    return process.env.PHASOR_WEB_DIST;
  }

  const currentDir =
    typeof __dirname === 'string'
      ? __dirname
      : import.meta.url
        ? path.dirname(fileURLToPath(import.meta.url))
        : process.cwd();

  const candidates = [
    path.resolve(currentDir, '../web-dist'),
    path.resolve(currentDir, '../../web/dist'),
    path.resolve(process.cwd(), 'apps/web/dist')
  ];

  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'index.html'))) {
      return dir;
    }
  }
  return null;
}

export function createDaemonApp(params: {
  runtime: PhasorRuntime;
  terminals: TerminalManager;
  host: string;
  port: number;
  dataDir: string;
  bundleMtimeMs?: number | null;
  webDistDir?: string | null;
  remoteBridge?: RemoteBridgeManager;
  pairingManager?: PairingManager;
  heartbeatScheduler?: HeartbeatScheduler;
  workflowEngine?: WorkflowEngine;
  resourceMonitor?: ResourceMonitorService;
  onShutdown?: () => void;
}): Hono {
  const {
    runtime,
    terminals,
    host,
    port,
    dataDir,
    bundleMtimeMs = null,
    webDistDir = null,
    remoteBridge,
    pairingManager = new PairingManager(),
    heartbeatScheduler = new HeartbeatScheduler(runtime),
    workflowEngine = new WorkflowEngine(runtime),
    resourceMonitor = new ResourceMonitorService({
      dataDir,
      getSettings: () => runtime.getRawSettings().resources,
      listTasks: () => runtime.listTasks(),
      getTerminalTaskPids: () => terminals.getTaskPids(),
      onLog: (level, msg) => runtime.log(level, 'resources', msg)
    }),
    onShutdown
  } = params;
  const app = new Hono();

  app.onError(handleDaemonError);
  app.use('/api/*', createCorsMiddleware(() => runtime.getAccessControlConfig()));
  app.use('/api/*', createAuthMiddleware(() => runtime.getAccessControlConfig()));

  registerSystemRoutes(app, runtime, {
    host,
    port,
    dataDir,
    bundleMtimeMs,
    remoteBridge,
    pairingManager,
    heartbeatScheduler,
    workflowEngine,
    resourceMonitor,
    onShutdown
  });
  registerTaskRoutes(app, runtime, terminals);
  registerBotRoutes(app, runtime);

  app.all('/api/*', (c) => {
    return c.json({ error: `API endpoint not found: ${c.req.method} ${c.req.path}` }, 404);
  });

  if (webDistDir) {
    app.get('*', (c) => {
      const reqPath = c.req.path === '/' ? '/index.html' : c.req.path;
      const safeRel = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, '');
      let target = path.join(webDistDir, safeRel);
      if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
        target = path.join(webDistDir, 'index.html');
      }
      const ext = path.extname(target).toLowerCase();
      const content = fs.readFileSync(target);
      return c.body(content, 200, {
        'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream'
      });
    });
  }

  return app;
}

export function startDaemon(options: DaemonOptions = {}) {
  const port = options.port ?? Number(process.env.PHASOR_PORT ?? 4318);
  const dataDir =
    options.dataDir ?? process.env.PHASOR_DATA_DIR ?? path.join(os.homedir(), '.phasor');
  const webDistDir = options.webDistDir ?? resolveDefaultWebDist();

  fs.mkdirSync(dataDir, { recursive: true });
  const runtime = new PhasorRuntime(dataDir);
  const configuredLan = runtime.getAccessControlConfig().allowLanAccess;
  const host = options.host ?? process.env.PHASOR_HOST ?? (configuredLan ? '0.0.0.0' : '127.0.0.1');
  const terminals = new TerminalManager();

  const bundleEntry = process.argv[1] || '';
  let bundleMtimeMs: number | null = null;
  try {
    if (bundleEntry && fs.existsSync(bundleEntry)) {
      bundleMtimeMs = fs.statSync(bundleEntry).mtimeMs;
    }
  } catch {
    bundleMtimeMs = null;
  }

  const clientHost = host === '0.0.0.0' ? '127.0.0.1' : host;
  const remoteBridge = new RemoteBridgeManager(
    {
      host: clientHost,
      port,
      url: `http://${clientHost}:${port}`,
      pid: process.pid
    },
    (level, msg) => runtime.log(level, 'remote', msg)
  );

  const pairingManager = new PairingManager();
  const heartbeatScheduler = new HeartbeatScheduler(runtime);
  heartbeatScheduler.start();
  const workflowEngine = new WorkflowEngine(runtime);

  const wss = new WebSocketServer({ noServer: true });
  const termWss = new WebSocketServer({ noServer: true });
  const browserWss = new WebSocketServer({ noServer: true });

  const resourceMonitor = new ResourceMonitorService({
    dataDir,
    getSettings: () => runtime.getRawSettings().resources,
    listTasks: () => runtime.listTasks(),
    getTerminalTaskPids: () => terminals.getTaskPids(),
    onLog: (level, msg) => runtime.log(level, 'resources', msg),
    onSnapshot: (snapshot) => {
      if (wss.clients.size === 0) return;
      const serialized = JSON.stringify({ event: 'resource.updated', payload: snapshot });
      for (const client of wss.clients) {
        if (client.readyState === 1) {
          client.send(serialized);
        }
      }
    }
  });
  resourceMonitor.start();

  let triggerShutdown: (() => void) | undefined;
  const app = createDaemonApp({
    runtime,
    terminals,
    host,
    port,
    dataDir,
    bundleMtimeMs,
    webDistDir,
    remoteBridge,
    pairingManager,
    heartbeatScheduler,
    workflowEngine,
    resourceMonitor,
    onShutdown: () => triggerShutdown?.()
  });

  const server = serve({
    fetch: app.fetch,
    port,
    hostname: host
  });

  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url ?? '/', `http://${host}:${port}`);
    const authResult = verifyWsUpgrade(request, url, runtime.getAccessControlConfig());
    if (!authResult.ok) {
      socket.write(
        `HTTP/1.1 ${authResult.statusCode} ${authResult.reason}\r\nConnection: close\r\n\r\n`
      );
      socket.destroy();
      return;
    }
    if (url.pathname === '/ws') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else if (url.pathname === '/ws/browser-bridge') {
      browserWss.handleUpgrade(request, socket, head, (ws) => {
        runtime.browserBridge.attachClient(ws);
      });
    } else if (url.pathname === '/ws/terminal') {
      const taskId = url.searchParams.get('taskId');
      const tabId = (url.searchParams.get('tabId') || 'default').slice(0, 64);
      const task = taskId ? runtime.getTask(taskId) : undefined;
      if (!taskId || !task) {
        socket.destroy();
        return;
      }
      termWss.handleUpgrade(request, socket, head, (ws) => {
        terminals.attach(taskId, task.worktreePath, ws, tabId);
      });
    } else {
      socket.destroy();
    }
  });

  const unsubscribe = runtime.subscribe((evt) => {
    const serialized = JSON.stringify(evt);
    for (const client of wss.clients) {
      if (client.readyState === 1) {
        client.send(serialized);
      }
    }
  });

  const lockFile = path.join(dataDir, 'daemon.json');
  fs.writeFileSync(
    lockFile,
    JSON.stringify(
      {
        pid: process.pid,
        host,
        port,
        url: `http://${clientHost}:${port}`,
        startedAt: new Date().toISOString()
      },
      null,
      2
    ),
    'utf8'
  );

  const cleanup = () => {
    unsubscribe();
    resourceMonitor.stop();
    heartbeatScheduler.stop();
    remoteBridge.disposeAll();
    terminals.closeAll();
    runtime.dispose();
    try {
      if (fs.existsSync(lockFile)) {
        const current = JSON.parse(fs.readFileSync(lockFile, 'utf8')) as { pid?: number };
        if (current.pid === process.pid) {
          fs.unlinkSync(lockFile);
        }
      }
    } catch {
      // Ignore cleanup errors
    }
  };

  triggerShutdown = () => {
    cleanup();
    server.close();
    process.exit(0);
  };

  process.on('unhandledRejection', (reason) => {
    const msg = reason instanceof Error ? reason.stack || reason.message : String(reason);
    runtime.log('error', 'process', `Unhandled rejection: ${msg}`);
    console.error('[phasor-daemon] unhandledRejection:', reason);
  });
  process.on('uncaughtException', (err) => {
    runtime.log('error', 'process', `Uncaught exception: ${err.stack || err.message}`);
    console.error('[phasor-daemon] uncaughtException:', err);
  });

  process.on('SIGINT', () => {
    cleanup();
    process.exit(0);
  });
  process.on('SIGTERM', () => {
    cleanup();
    process.exit(0);
  });

  console.log(`[phasor-daemon] listening on http://${host}:${port} (data: ${dataDir})`);
  return { server, wss, runtime, cleanup };
}
