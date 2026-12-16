import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import type {
  ProcessResourceSample,
  ResourceAlert,
  ResourceHistoryPoint,
  ResourceMonitorSettings,
  ResourceSnapshot,
  Task,
  TaskResourceUsage
} from '@phasor/protocol';

interface NativeProcessReport {
  pid: number;
  parentPid: number | null;
  name: string;
  cpuPercent: number;
  memoryBytes: number;
  command: string;
}

interface NativeResourceReport {
  cpuCores: number;
  cpuPercent: number;
  loadAvg: number[];
  memoryTotalBytes: number;
  memoryUsedBytes: number;
  diskPath: string;
  diskTotalBytes: number;
  diskFreeBytes: number;
  daemonCpuPercent: number;
  daemonMemoryBytes: number;
  processes: NativeProcessReport[];
}

export interface ResourceMonitorContext {
  dataDir: string;
  getSettings: () => ResourceMonitorSettings;
  listTasks: () => Task[];
  getTerminalTaskPids: () => Map<string, number>;
  onSnapshot?: (snapshot: ResourceSnapshot) => void;
  onLog?: (level: 'info' | 'warn' | 'error', message: string) => void;
}

const MAX_HISTORY_POINTS = 60;

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function clampPct(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return round1(Math.max(0, Math.min(100, n)));
}

export function resolveNativeResourceMonitorBinary(): string | null {
  const exeName =
    process.platform === 'win32' ? 'phasor-resource-monitor.exe' : 'phasor-resource-monitor';

  const currentDir =
    typeof __dirname === 'string'
      ? __dirname
      : import.meta.url
        ? path.dirname(fileURLToPath(import.meta.url))
        : process.cwd();

  const candidates = [
    process.env.PHASOR_RESOURCE_MONITOR_BIN?.trim() || '',
    path.resolve(currentDir, '../../../../native/resource-monitor/target/release', exeName),
    path.resolve(currentDir, '../../../native/resource-monitor/target/release', exeName),
    path.resolve(process.cwd(), 'native/resource-monitor/target/release', exeName),
    path.resolve(currentDir, '../native', exeName)
  ].filter(Boolean);

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    } catch {
      // Ignore inaccessible candidate
    }
  }
  return null;
}

export function attributeProcessesToTasks(params: {
  rawProcesses: NativeProcessReport[];
  tasks: Task[];
  terminalPids: Map<string, number>;
  daemonPid: number;
}): {
  processes: ProcessResourceSample[];
  taskUsages: TaskResourceUsage[];
  killablePids: Set<number>;
} {
  const { rawProcesses, tasks, terminalPids, daemonPid } = params;
  const byPid = new Map<number, NativeProcessReport>();
  const childrenMap = new Map<number, number[]>();

  for (const proc of rawProcesses) {
    byPid.set(proc.pid, proc);
    if (proc.parentPid !== null) {
      const list = childrenMap.get(proc.parentPid) ?? [];
      list.push(proc.pid);
      childrenMap.set(proc.parentPid, list);
    }
  }

  // Collect all descendants of daemonPid so we know which processes belong to Phasor.
  const daemonDescendants = new Set<number>();
  const walkStack = [...(childrenMap.get(daemonPid) ?? [])];
  while (walkStack.length > 0) {
    const pid = walkStack.pop()!;
    if (daemonDescendants.has(pid)) continue;
    daemonDescendants.add(pid);
    for (const child of childrenMap.get(pid) ?? []) {
      walkStack.push(child);
    }
  }

  // Direct PID -> task attribution via terminal shell roots + descendant propagation.
  const pidOwner = new Map<number, Task>();
  const taskById = new Map<string, Task>(tasks.map((t) => [t.id, t]));

  for (const [taskId, rootPid] of terminalPids.entries()) {
    const task = taskById.get(taskId);
    if (!task) continue;
    const stack = [rootPid];
    while (stack.length > 0) {
      const pid = stack.pop()!;
      if (pidOwner.has(pid)) continue;
      pidOwner.set(pid, task);
      for (const child of childrenMap.get(pid) ?? []) {
        stack.push(child);
      }
    }
  }

  // Secondary attribution for daemon-spawned CLI/agent descendants by matching worktree/repo paths in command line.
  const normalizedTaskPaths = tasks
    .map((task) => ({
      task,
      paths: [task.worktreePath, task.repoPath]
        .filter((p): p is string => Boolean(p && p.trim().length > 3))
        .map((p) => p.replace(/\\/g, '/').toLowerCase())
    }))
    .sort((a, b) => (b.paths[0]?.length ?? 0) - (a.paths[0]?.length ?? 0));

  for (const pid of daemonDescendants) {
    if (pidOwner.has(pid)) continue;
    const proc = byPid.get(pid);
    if (!proc) continue;
    const cmdNorm = proc.command.replace(/\\/g, '/').toLowerCase();
    if (!cmdNorm) continue;
    for (const entry of normalizedTaskPaths) {
      if (entry.paths.some((p) => cmdNorm.includes(p))) {
        pidOwner.set(pid, entry.task);
        break;
      }
    }
  }

  const killablePids = new Set<number>();
  const taskAgg = new Map<
    string,
    {
      task: Task;
      rootPids: Set<number>;
      processCount: number;
      cpuPercent: number;
      memoryBytes: number;
    }
  >();

  const processes: ProcessResourceSample[] = [];
  for (let i = 0; i < rawProcesses.length; i += 1) {
    const proc = rawProcesses[i];
    const owner = pidOwner.get(proc.pid) ?? null;
    const isSelfMonitor = proc.name.toLowerCase().includes('phasor-resource-monitor');
    const isKillable =
      proc.pid !== daemonPid &&
      !isSelfMonitor &&
      (daemonDescendants.has(proc.pid) || owner !== null);

    if (isKillable) {
      killablePids.add(proc.pid);
    }

    if (owner) {
      const agg = taskAgg.get(owner.id) ?? {
        task: owner,
        rootPids: new Set<number>(),
        processCount: 0,
        cpuPercent: 0,
        memoryBytes: 0
      };
      if (!proc.parentPid || !pidOwner.has(proc.parentPid)) {
        agg.rootPids.add(proc.pid);
      }
      agg.processCount += 1;
      agg.cpuPercent += proc.cpuPercent;
      agg.memoryBytes += proc.memoryBytes;
      taskAgg.set(owner.id, agg);
    }

    if (i < 24 || isKillable || owner !== null) {
      processes.push({
        pid: proc.pid,
        parentPid: proc.parentPid,
        name: proc.name,
        cpuPercent: round1(proc.cpuPercent),
        memoryBytes: proc.memoryBytes,
        command: proc.command,
        taskId: owner?.id ?? null,
        runId: null,
        agentId: owner?.activeAgentId ?? null,
        killable: isKillable
      });
    }
  }

  const taskUsages: TaskResourceUsage[] = [...taskAgg.values()]
    .map((agg) => ({
      taskId: agg.task.id,
      taskTitle: agg.task.title,
      agentId: agg.task.activeAgentId,
      rootPids: [...agg.rootPids],
      processCount: agg.processCount,
      cpuPercent: round1(agg.cpuPercent),
      memoryBytes: agg.memoryBytes
    }))
    .sort((a, b) => b.memoryBytes - a.memoryBytes || b.cpuPercent - a.cpuPercent);

  return { processes, taskUsages, killablePids };
}

export function evaluateResourceAlerts(
  snapshot: Pick<
    ResourceSnapshot,
    'cpuPercent' | 'memoryPercent' | 'diskUsedPercent' | 'diskFreeBytes' | 'tasks'
  >,
  settings: ResourceMonitorSettings
): ResourceAlert[] {
  const alerts: ResourceAlert[] = [];

  if (snapshot.cpuPercent >= settings.cpuWarnPercent) {
    alerts.push({
      level: snapshot.cpuPercent >= 95 ? 'critical' : 'warning',
      kind: 'cpu',
      message: `CPU usage is high (${snapshot.cpuPercent}%)`
    });
  }

  if (snapshot.memoryPercent >= settings.memoryWarnPercent) {
    alerts.push({
      level: snapshot.memoryPercent >= 94 ? 'critical' : 'warning',
      kind: 'memory',
      message: `Memory usage is high (${snapshot.memoryPercent}%)`
    });
  }

  if (snapshot.diskUsedPercent >= settings.diskWarnPercent) {
    const freeGb = (snapshot.diskFreeBytes / (1024 ** 3)).toFixed(1);
    alerts.push({
      level: snapshot.diskUsedPercent >= 96 ? 'critical' : 'warning',
      kind: 'disk',
      message: `Disk usage is high (${snapshot.diskUsedPercent}%, ${freeGb} GB free)`
    });
  }

  for (const task of snapshot.tasks) {
    const memGb = task.memoryBytes / (1024 ** 3);
    if (memGb >= 4) {
      alerts.push({
        level: memGb >= 8 ? 'critical' : 'warning',
        kind: 'task',
        taskId: task.taskId,
        message: `Task "${task.taskTitle}" is using ${memGb.toFixed(1)} GB RAM`
      });
    }
  }

  return alerts;
}

export class ResourceMonitorService {
  private readonly ctx: ResourceMonitorContext;
  private child: ChildProcess | null = null;
  private fallbackTimer: ReturnType<typeof setInterval> | null = null;
  private prevCpuTotals: { idle: number; total: number } | null = null;
  private history: ResourceHistoryPoint[] = [];
  private latestSnapshot: ResourceSnapshot | null = null;
  private killablePids = new Set<number>();
  private stopped = false;

  constructor(ctx: ResourceMonitorContext) {
    this.ctx = ctx;
  }

  start(): void {
    this.stopped = false;
    const settings = this.ctx.getSettings();
    if (!settings.enabled) return;

    const nativeBin = settings.enableNativeCollector ? resolveNativeResourceMonitorBinary() : null;
    if (nativeBin) {
      this.startNativeCollector(nativeBin, settings.sampleIntervalMs);
    } else {
      this.startFallbackSampler(settings.sampleIntervalMs);
    }
  }

  stop(): void {
    this.stopped = true;
    if (this.fallbackTimer) {
      clearInterval(this.fallbackTimer);
      this.fallbackTimer = null;
    }
    if (this.child) {
      try {
        this.child.kill('SIGTERM');
      } catch {
        // Ignore kill error
      }
      this.child = null;
    }
  }

  getLatestSnapshot(): ResourceSnapshot {
    if (this.latestSnapshot) {
      return this.latestSnapshot;
    }
    return this.collectFallbackSnapshot();
  }

  killProcess(pid: number): { ok: boolean; pid: number; detail: string } {
    if (!Number.isInteger(pid) || pid <= 1) {
      throw new Error('Invalid PID');
    }
    if (pid === process.pid) {
      throw new Error('Cannot terminate the active Phasor daemon process.');
    }
    if (this.child?.pid === pid) {
      throw new Error('Cannot terminate the resource monitor helper.');
    }
    if (!this.killablePids.has(pid)) {
      throw new Error(
        `PID ${pid} is not a tracked Phasor task subprocess and cannot be terminated from here.`
      );
    }

    if (process.platform === 'win32') {
      try {
        const killer = spawn('taskkill.exe', ['/PID', String(pid), '/T', '/F'], {
          windowsHide: true,
          stdio: 'ignore'
        });
        killer.on('error', () => {});
        killer.unref();
      } catch {
        // Fallback to single-PID kill below
        try {
          process.kill(pid, 'SIGTERM');
        } catch (err) {
          if ((err as NodeJS.ErrnoException)?.code !== 'ESRCH') throw err;
        }
      }
    } else {
      try {
        process.kill(pid, 'SIGTERM');
      } catch (err) {
        if ((err as NodeJS.ErrnoException)?.code !== 'ESRCH') throw err;
      }
    }
    this.ctx.onLog?.('warn', `Terminated tracked subprocess PID ${pid}`);
    return { ok: true, pid, detail: `Terminated PID ${pid}` };
  }

  private startNativeCollector(binPath: string, intervalMs: number): void {
    try {
      const child = spawn(
        binPath,
        [
          '--interval-ms',
          String(intervalMs),
          '--disk-path',
          this.ctx.dataDir,
          '--daemon-pid',
          String(process.pid)
        ],
        {
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe']
        }
      );
      this.child = child;
      this.ctx.onLog?.('info', `Started native resource monitor: ${binPath}`);

      const rl = readline.createInterface({ input: child.stdout });
      rl.on('line', (line) => {
        if (!line.trim()) return;
        try {
          const report = JSON.parse(line) as NativeResourceReport;
          const snapshot = this.buildSnapshotFromNative(report);
          this.recordAndEmit(snapshot);
        } catch {
          // Ignore malformed collector line
        }
      });

      child.on('exit', (code) => {
        if (this.child === child) {
          this.child = null;
        }
        if (!this.stopped) {
          this.ctx.onLog?.(
            'warn',
            `Native resource monitor exited (code ${code ?? -1}); switching to Node fallback sampler`
          );
          this.startFallbackSampler(intervalMs);
        }
      });

      child.on('error', () => {
        if (this.child === child) {
          this.child = null;
        }
        if (!this.stopped) {
          this.startFallbackSampler(intervalMs);
        }
      });
    } catch {
      this.startFallbackSampler(intervalMs);
    }
  }

  private startFallbackSampler(intervalMs: number): void {
    if (this.fallbackTimer) return;
    const tick = () => {
      if (this.stopped) return;
      const settings = this.ctx.getSettings();
      if (!settings.enabled) return;
      const snapshot = this.collectFallbackSnapshot();
      this.recordAndEmit(snapshot);
    };
    tick();
    this.fallbackTimer = setInterval(tick, Math.max(1000, intervalMs));
    this.fallbackTimer.unref?.();
  }

  private buildSnapshotFromNative(report: NativeResourceReport): ResourceSnapshot {
    const settings = this.ctx.getSettings();
    const memoryPercent =
      report.memoryTotalBytes > 0
        ? clampPct((report.memoryUsedBytes / report.memoryTotalBytes) * 100)
        : 0;
    const diskUsedBytes = Math.max(0, report.diskTotalBytes - report.diskFreeBytes);
    const diskUsedPercent =
      report.diskTotalBytes > 0 ? clampPct((diskUsedBytes / report.diskTotalBytes) * 100) : 0;

    const { processes, taskUsages, killablePids } = attributeProcessesToTasks({
      rawProcesses: report.processes ?? [],
      tasks: this.ctx.listTasks(),
      terminalPids: this.ctx.getTerminalTaskPids(),
      daemonPid: process.pid
    });
    this.killablePids = killablePids;

    const timestamp = new Date().toISOString();
    const historyPoint: ResourceHistoryPoint = {
      timestamp,
      cpuPercent: clampPct(report.cpuPercent),
      memoryPercent,
      memoryUsedBytes: report.memoryUsedBytes,
      activeProcessCount: killablePids.size
    };
    this.pushHistory(historyPoint);

    const base = {
      timestamp,
      collector: 'rust-native' as const,
      platform: process.platform,
      cpuCores: report.cpuCores || os.cpus().length || 1,
      cpuPercent: clampPct(report.cpuPercent),
      loadAvg: report.loadAvg ?? [],
      memoryTotalBytes: report.memoryTotalBytes,
      memoryUsedBytes: report.memoryUsedBytes,
      memoryPercent,
      diskPath: report.diskPath || this.ctx.dataDir,
      diskTotalBytes: report.diskTotalBytes,
      diskFreeBytes: report.diskFreeBytes,
      diskUsedPercent,
      daemonPid: process.pid,
      daemonCpuPercent: clampPct(report.daemonCpuPercent),
      daemonMemoryBytes: report.daemonMemoryBytes || process.memoryUsage().rss,
      tasks: taskUsages,
      topProcesses: processes.slice(0, 24),
      history: [...this.history]
    };

    return {
      ...base,
      alerts: evaluateResourceAlerts(base, settings)
    };
  }

  private collectFallbackSnapshot(): ResourceSnapshot {
    const settings = this.ctx.getSettings();
    const cpus = os.cpus();
    let idle = 0;
    let total = 0;
    for (const cpu of cpus) {
      idle += cpu.times.idle;
      total +=
        cpu.times.user + cpu.times.nice + cpu.times.sys + cpu.times.irq + cpu.times.idle;
    }

    let cpuPercent = 0;
    if (this.prevCpuTotals) {
      const idleDiff = idle - this.prevCpuTotals.idle;
      const totalDiff = total - this.prevCpuTotals.total;
      if (totalDiff > 0) {
        cpuPercent = clampPct(((totalDiff - idleDiff) / totalDiff) * 100);
      }
    }
    this.prevCpuTotals = { idle, total };

    const memoryTotalBytes = os.totalmem();
    const memoryUsedBytes = Math.max(0, memoryTotalBytes - os.freemem());
    const memoryPercent =
      memoryTotalBytes > 0 ? clampPct((memoryUsedBytes / memoryTotalBytes) * 100) : 0;

    let diskTotalBytes = 0;
    let diskFreeBytes = 0;
    try {
      const stat = fs.statfsSync(this.ctx.dataDir);
      diskTotalBytes = Number(stat.blocks) * Number(stat.bsize);
      diskFreeBytes = Number(stat.bavail) * Number(stat.bsize);
    } catch {
      // Ignore unsupported statfs environments
    }
    const diskUsedPercent =
      diskTotalBytes > 0
        ? clampPct(((diskTotalBytes - diskFreeBytes) / diskTotalBytes) * 100)
        : 0;

    const daemonMem = process.memoryUsage().rss;
    const timestamp = new Date().toISOString();
    const historyPoint: ResourceHistoryPoint = {
      timestamp,
      cpuPercent,
      memoryPercent,
      memoryUsedBytes,
      activeProcessCount: this.ctx.getTerminalTaskPids().size
    };
    this.pushHistory(historyPoint);

    const base = {
      timestamp,
      collector: 'node-fallback' as const,
      platform: process.platform,
      cpuCores: cpus.length || 1,
      cpuPercent,
      loadAvg: os.loadavg().map((v) => Math.round(v * 100) / 100),
      memoryTotalBytes,
      memoryUsedBytes,
      memoryPercent,
      diskPath: this.ctx.dataDir,
      diskTotalBytes,
      diskFreeBytes,
      diskUsedPercent,
      daemonPid: process.pid,
      daemonCpuPercent: 0,
      daemonMemoryBytes: daemonMem,
      tasks: [],
      topProcesses: [
        {
          pid: process.pid,
          parentPid: process.ppid || null,
          name: 'phasor-daemon',
          cpuPercent: 0,
          memoryBytes: daemonMem,
          command: process.argv.join(' ').slice(0, 200),
          taskId: null,
          runId: null,
          agentId: null,
          killable: false
        }
      ],
      history: [...this.history]
    };

    return {
      ...base,
      alerts: evaluateResourceAlerts(base, settings)
    };
  }

  private pushHistory(point: ResourceHistoryPoint): void {
    this.history.push(point);
    if (this.history.length > MAX_HISTORY_POINTS) {
      this.history.splice(0, this.history.length - MAX_HISTORY_POINTS);
    }
  }

  private recordAndEmit(snapshot: ResourceSnapshot): void {
    this.latestSnapshot = snapshot;
    this.ctx.onSnapshot?.(snapshot);
  }
}
