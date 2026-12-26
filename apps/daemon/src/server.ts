import fs from 'node:fs';
import type { IncomingMessage } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { Duplex } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { type ServerType, serve } from '@hono/node-server';
import { Hono } from 'hono';
import { type WebSocket, WebSocketServer } from 'ws';
import { registerArenaRoutes } from './routes/arena.js';
import { registerBotRoutes } from './routes/bot.js';
import {
  type AccessControlConfig,
  createAuthMiddleware,
  createCorsMiddleware,
  handleDaemonError,
  verifyWsUpgrade
} from './routes/middleware.js';
import { registerSystemRoutes } from './routes/system.js';
import { registerTaskRoutes } from './routes/tasks.js';
import { PhasorRuntime } from './runtime.js';
import { ArenaManager } from './services/arena.js';
import { HeartbeatScheduler } from './services/heartbeat.js';
import { generateAccessToken, PairingManager } from './services/pairing.js';
import { RemoteBridgeManager } from './services/remote-bridge.js';
import { ResourceMonitorService } from './services/resource-monitor.js';
import { TunnelManager } from './services/tunnel.js';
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
  '.webmanifest': 'application/manifest+json; charset=utf-8',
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

function buildEffectiveAccessControl(
  runtime: PhasorRuntime,
  pairingManager: PairingManager,
  tunnelManager: TunnelManager,
  daemonPort?: number
): AccessControlConfig {
  const base = runtime.getAccessControlConfig();
  return {
    ...base,
    daemonPort,
    remoteTunnelActive: tunnelManager.hasActiveTunnel(),
    allowedOrigins: [...(base.allowedOrigins ?? []), ...tunnelManager.getAllowedTunnelOrigins()],
    verifySessionToken: (token, clientIp) => pairingManager.verifySessionToken(token, clientIp),
    redeemWsTicket: (ticket) => pairingManager.redeemWsTicket(ticket)
  };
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
  tunnelManager?: TunnelManager;
  heartbeatScheduler?: HeartbeatScheduler;
  workflowEngine?: WorkflowEngine;
  resourceMonitor?: ResourceMonitorService;
  arenaManager?: ArenaManager;
  getBoundHost?: () => string;
  getRebindError?: () => string | null;
  onRebindHost?: (nextHost: '127.0.0.1' | '0.0.0.0') => void;
  onShutdown?: () => void;
  onRevokeSession?: (sessionId: string) => void;
  onRotateAccessToken?: () => void;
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
    pairingManager = new PairingManager(dataDir),
    tunnelManager = new TunnelManager({
      dataDir,
      port,
      onLog: (level, msg) => runtime.log(level, 'tunnel', msg)
    }),
    heartbeatScheduler = new HeartbeatScheduler(runtime),
    workflowEngine = new WorkflowEngine(runtime),
    resourceMonitor = new ResourceMonitorService({
      dataDir,
      getSettings: () => runtime.getRawSettings().resources,
      listTasks: () => runtime.listTasks(),
      getTerminalTaskPids: () => terminals.getTaskPids(),
      onLog: (level, msg) => runtime.log(level, 'resources', msg)
    }),
    arenaManager = new ArenaManager(dataDir, runtime),
    getBoundHost,
    getRebindError,
    onRebindHost,
    onShutdown,
    onRevokeSession,
    onRotateAccessToken
  } = params;
  const app = new Hono();
  const getAccessControl = () =>
    buildEffectiveAccessControl(runtime, pairingManager, tunnelManager, port);

  app.onError(handleDaemonError);
  app.use('/api/*', createCorsMiddleware(getAccessControl));
  app.use('/api/*', createAuthMiddleware(getAccessControl));

  registerSystemRoutes(app, runtime, {
    host,
    port,
    dataDir,
    bundleMtimeMs,
    remoteBridge,
    pairingManager,
    tunnelManager,
    heartbeatScheduler,
    workflowEngine,
    resourceMonitor,
    getAccessControl,
    getBoundHost,
    getRebindError,
    onRebindHost,
    onShutdown,
    onRevokeSession,
    onRotateAccessToken
  });
  registerTaskRoutes(app, runtime, terminals);
  registerArenaRoutes(app, arenaManager);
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
  runtime.setBoundPort(port);
  const configuredLan = runtime.getAccessControlConfig().allowLanAccess;
  const explicitEnvHost = process.env.PHASOR_HOST?.trim() || undefined;
  const initialHost = options.host ?? explicitEnvHost ?? (configuredLan ? '0.0.0.0' : '127.0.0.1');
  let boundHost = initialHost;
  let rebindError: string | null = null;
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

  const clientHost = initialHost === '0.0.0.0' ? '127.0.0.1' : initialHost;
  const remoteBridge = new RemoteBridgeManager(
    {
      host: clientHost,
      port,
      url: `http://${clientHost}:${port}`,
      pid: process.pid
    },
    (level, msg) => runtime.log(level, 'remote', msg)
  );

  const pairingManager = new PairingManager(dataDir);
  const tunnelManager = new TunnelManager({
    dataDir,
    port,
    onLog: (level, msg) => runtime.log(level, 'tunnel', msg)
  });
  const heartbeatScheduler = new HeartbeatScheduler(runtime);
  heartbeatScheduler.start();
  const workflowEngine = new WorkflowEngine(runtime);

  const MAX_WS_PAYLOAD_BYTES = 16 * 1024 * 1024;
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_WS_PAYLOAD_BYTES });
  const termWss = new WebSocketServer({ noServer: true, maxPayload: MAX_WS_PAYLOAD_BYTES });
  const browserWss = new WebSocketServer({ noServer: true, maxPayload: MAX_WS_PAYLOAD_BYTES });

  interface TrackedWsMeta {
    sessionId: string | null;
    isDirectLoopback: boolean;
  }
  const trackedSockets = new Map<WebSocket, TrackedWsMeta>();
  const trackSocket = (ws: WebSocket, meta: TrackedWsMeta) => {
    trackedSockets.set(ws, meta);
    ws.once('close', () => {
      trackedSockets.delete(ws);
    });
  };
  const closeTrackedSocket = (ws: WebSocket, reason: string) => {
    trackedSockets.delete(ws);
    try {
      ws.close(4401, reason);
    } catch {
      try {
        ws.terminate();
      } catch {
        // Ignore
      }
    }
  };
  const disconnectSessionSockets = (sessionId: string) => {
    for (const [ws, meta] of [...trackedSockets.entries()]) {
      if (meta.sessionId === sessionId) {
        closeTrackedSocket(ws, 'Session revoked');
      }
    }
  };
  const disconnectRemoteSockets = () => {
    for (const [ws, meta] of [...trackedSockets.entries()]) {
      if (!meta.isDirectLoopback || meta.sessionId !== null) {
        closeTrackedSocket(ws, 'Access token rotated');
      }
    }
  };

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
        if (client.readyState === 1 && client.bufferedAmount < MAX_WS_PAYLOAD_BYTES) {
          client.send(serialized);
        }
      }
    }
  });
  resourceMonitor.start();

  const lockFile = path.join(dataDir, 'daemon.json');
  const writeLockFile = (activeHost: string) => {
    const localClientHost = activeHost === '0.0.0.0' ? '127.0.0.1' : activeHost;
    try {
      fs.writeFileSync(
        lockFile,
        JSON.stringify(
          {
            pid: process.pid,
            host: activeHost,
            port,
            url: `http://${localClientHost}:${port}`,
            startedAt: new Date().toISOString()
          },
          null,
          2
        ),
        'utf8'
      );
    } catch {
      // Ignore lock file write errors
    }
  };

  const arenaManager = new ArenaManager(dataDir, runtime);
  let triggerShutdown: (() => void) | undefined;
  let scheduleRebind: ((nextHost: '127.0.0.1' | '0.0.0.0') => void) | undefined;

  const app = createDaemonApp({
    runtime,
    terminals,
    host: initialHost,
    port,
    dataDir,
    bundleMtimeMs,
    webDistDir,
    arenaManager,
    remoteBridge,
    pairingManager,
    tunnelManager,
    heartbeatScheduler,
    workflowEngine,
    resourceMonitor,
    getBoundHost: () => boundHost,
    getRebindError: () => rebindError,
    onRebindHost: (nextHost) => scheduleRebind?.(nextHost),
    onShutdown: () => triggerShutdown?.(),
    onRevokeSession: disconnectSessionSockets,
    onRotateAccessToken: disconnectRemoteSockets
  });

  const handleUpgrade = (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    const url = new URL(request.url ?? '/', `http://${boundHost}:${port}`);
    const authResult = verifyWsUpgrade(
      request,
      url,
      buildEffectiveAccessControl(runtime, pairingManager, tunnelManager, port)
    );
    if (!authResult.ok) {
      socket.write(
        `HTTP/1.1 ${authResult.statusCode} ${authResult.reason}\r\nConnection: close\r\n\r\n`
      );
      socket.destroy();
      return;
    }
    const wsMeta: TrackedWsMeta = {
      sessionId: authResult.sessionId,
      isDirectLoopback: authResult.isDirectLoopback
    };
    if (url.pathname === '/ws') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        trackSocket(ws, wsMeta);
        wss.emit('connection', ws, request);
      });
    } else if (url.pathname === '/ws/browser-bridge') {
      const role = url.searchParams.get('role') === 'desktop-host' ? 'desktop-host' : 'renderer';
      browserWss.handleUpgrade(request, socket, head, (ws) => {
        trackSocket(ws, wsMeta);
        runtime.browserBridge.attachClient(ws, role);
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
        trackSocket(ws, wsMeta);
        terminals.attach(taskId, task.worktreePath, ws, tabId);
      });
    } else {
      socket.destroy();
    }
  };

  const bindServer = (targetHost: string): ServerType => {
    const srv = serve({
      fetch: app.fetch,
      port,
      hostname: targetHost
    });
    srv.on('upgrade', handleUpgrade);
    return srv;
  };

  const closeServerGracefully = async (srv: ServerType): Promise<void> => {
    // Close active WS clients cleanly so server.close() finishes promptly without hanging
    for (const client of wss.clients) {
      try {
        client.close(1012, 'Rebinding daemon network listener');
      } catch {
        // Ignore
      }
    }
    for (const client of browserWss.clients) {
      try {
        client.close(1012, 'Rebinding daemon network listener');
      } catch {
        // Ignore
      }
    }
    for (const client of termWss.clients) {
      try {
        client.close(1012, 'Rebinding daemon network listener');
      } catch {
        // Ignore
      }
    }
    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(fallbackTimer);
        resolve();
      };
      const fallbackTimer = setTimeout(done, 1500);
      try {
        srv.close(() => done());
        const closable = srv as unknown as {
          closeIdleConnections?: () => void;
          closeAllConnections?: () => void;
        };
        closable.closeIdleConnections?.();
        closable.closeAllConnections?.();
      } catch {
        done();
      }
    });
  };

  const bindServerAndWait = async (targetHost: string): Promise<ServerType> => {
    return new Promise<ServerType>((resolve, reject) => {
      let settled = false;
      const srv = serve(
        {
          fetch: app.fetch,
          port,
          hostname: targetHost
        },
        () => {
          if (settled) return;
          settled = true;
          resolve(srv);
        }
      );
      srv.on('upgrade', handleUpgrade);
      srv.once('error', (err) => {
        if (settled) return;
        settled = true;
        reject(err);
      });
    });
  };

  let activeServer: ServerType = bindServer(boundHost);
  let rebindChain: Promise<void> = Promise.resolve();

  const performRebind = async (nextHost: '127.0.0.1' | '0.0.0.0'): Promise<void> => {
    if (explicitEnvHost && explicitEnvHost !== nextHost) {
      rebindError = `Host is locked by PHASOR_HOST=${explicitEnvHost}`;
      return;
    }
    if (boundHost === nextHost && !rebindError) {
      return;
    }
    const prevHost = boundHost;
    runtime.log(
      'info',
      'network',
      `Hot-rebinding daemon listener from ${prevHost}:${port} to ${nextHost}:${port}`
    );
    await closeServerGracefully(activeServer);
    try {
      activeServer = await bindServerAndWait(nextHost);
      boundHost = nextHost;
      rebindError = null;
      writeLockFile(boundHost);
      runtime.log('info', 'network', `Daemon listener rebound to http://${boundHost}:${port}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      rebindError = `Failed to bind ${nextHost}:${port}: ${msg}`;
      runtime.log('error', 'network', rebindError);
      try {
        activeServer = await bindServerAndWait('127.0.0.1');
        boundHost = '127.0.0.1';
        writeLockFile(boundHost);
      } catch (fallbackErr) {
        runtime.log(
          'error',
          'network',
          `Fallback bind to 127.0.0.1:${port} also failed: ${fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr)}`
        );
      }
    }
  };

  scheduleRebind = (nextHost: '127.0.0.1' | '0.0.0.0') => {
    // Allow the in-flight HTTP response to flush before swapping the listener socket
    setTimeout(() => {
      rebindChain = rebindChain.then(() => performRebind(nextHost)).catch(() => {});
    }, 80).unref?.();
  };

  const unsubscribe = runtime.subscribe((evt) => {
    const serialized = JSON.stringify(evt);
    for (const client of wss.clients) {
      if (client.readyState === 1 && client.bufferedAmount < MAX_WS_PAYLOAD_BYTES) {
        client.send(serialized);
      }
    }
  });

  writeLockFile(boundHost);

  // Auto-start persistent Cloudflare Named Tunnel on daemon boot when configured
  const bootChannels = runtime.getRawSettings().channels;
  if (
    bootChannels.autoStartNamedTunnel &&
    bootChannels.cloudflareNamedToken?.trim() &&
    bootChannels.cloudflarePublicUrl?.trim()
  ) {
    if (!bootChannels.requireAccessToken || !bootChannels.accessToken) {
      runtime.updateSettings({
        channels: {
          ...runtime.getSanitizedSettings().channels,
          requireAccessToken: true,
          accessToken: bootChannels.accessToken || generateAccessToken()
        }
      });
    }
    void tunnelManager
      .startCloudflared({
        mode: 'named',
        token: bootChannels.cloudflareNamedToken,
        publicUrl: bootChannels.cloudflarePublicUrl
      })
      .catch(() => {});
  }

  const cleanup = () => {
    unsubscribe();
    arenaManager.dispose();
    tunnelManager.dispose();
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
    activeServer.close();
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

  console.log(`[phasor-daemon] listening on http://${boundHost}:${port} (data: ${dataDir})`);
  return { server: activeServer, wss, runtime, cleanup };
}
