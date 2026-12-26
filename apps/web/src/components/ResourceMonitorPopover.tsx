import type { ResourceHistoryPoint, ResourceSnapshot } from '@phasor/protocol';
import {
  Activity,
  AlertTriangle,
  Cpu,
  HardDrive,
  MemoryStick,
  RefreshCw,
  Skull,
  X
} from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { useI18n } from '../i18n';
import { popoverUpVariants } from '../lib/motion';

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 100 ? Math.round(val) : val.toFixed(1)} ${units[idx]}`;
}

function Sparkline({
  points,
  accessor,
  stroke,
  fill
}: {
  points: ResourceHistoryPoint[];
  accessor: (p: ResourceHistoryPoint) => number;
  stroke: string;
  fill: string;
}) {
  const width = 180;
  const height = 38;
  const data = points.length >= 2 ? points : [...points, ...points];
  if (data.length < 2) {
    return <div className="h-[38px] w-full rounded-lg bg-slate-50" />;
  }
  const coords = data.map((p, idx) => {
    const x = (idx / Math.max(1, data.length - 1)) * width;
    const pct = Math.max(0, Math.min(100, accessor(p)));
    const y = height - (pct / 100) * (height - 4) - 2;
    return { x, y };
  });
  const linePath = coords
    .map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L${width},${height} L0,${height} Z`;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-[38px] w-full overflow-visible">
      <path d={areaPath} fill={fill} />
      <path
        d={linePath}
        fill="none"
        stroke={stroke}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ResourceMonitorPopover({
  snapshot,
  onRefresh,
  onClose
}: {
  snapshot: ResourceSnapshot;
  onRefresh: () => void;
  onClose: () => void;
}) {
  const { locale } = useI18n();
  const isZh = locale === 'zh';
  const panelRef = useRef<HTMLDivElement>(null);
  const [killingPid, setKillingPid] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-resource-chip-trigger="true"]')) return;
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  const handleKill = async (pid: number) => {
    setKillingPid(pid);
    setFeedback(null);
    try {
      const res = await api.killSystemProcess(pid);
      setFeedback(res.detail);
      onRefresh();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : String(err));
    } finally {
      setKillingPid(null);
    }
  };

  const trackedProcesses = snapshot.topProcesses.filter((p) => p.killable).slice(0, 8);
  const displayProcesses =
    trackedProcesses.length > 0 ? trackedProcesses : snapshot.topProcesses.slice(0, 6);

  return (
    <motion.div
      ref={panelRef}
      variants={popoverUpVariants}
      initial="hidden"
      animate="visible"
      exit="exit"
      style={{ transformOrigin: 'bottom left' }}
      className="fixed bottom-10 left-3 z-50 w-[420px] max-w-[calc(100vw-1.5rem)] rounded-2xl border border-slate-200/90 bg-white/98 p-4 text-xs text-slate-700 shadow-2xl backdrop-blur-xl"
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-xl bg-sky-50 text-sky-600 ring-1 ring-sky-200/80">
            <Activity className="h-3.5 w-3.5" />
          </div>
          <div>
            <div className="flex items-center gap-1.5 font-semibold text-slate-900">
              <span>{isZh ? '系统资源与进程树监控' : 'System Resources & Process Tree'}</span>
              <span className="rounded-full bg-slate-100 px-1.5 py-0.5 font-mono text-[9px] font-medium text-slate-500">
                {snapshot.collector === 'rust-native' ? 'Rust Native' : 'Node Fallback'}
              </span>
            </div>
            <div className="text-[10px] text-slate-400">
              {snapshot.platform} · {snapshot.cpuCores} {isZh ? '核' : 'cores'} · Daemon PID{' '}
              {snapshot.daemonPid} ({formatBytes(snapshot.daemonMemoryBytes)})
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onRefresh}
            title={isZh ? '立即刷新' : 'Refresh'}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {snapshot.alerts.length > 0 && (
        <div className="mt-3 space-y-1.5">
          {snapshot.alerts.map((alert, i) => (
            <div
              key={`${alert.kind}-${i}`}
              className={`flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-[11px] font-medium ${
                alert.level === 'critical'
                  ? 'border-rose-200 bg-rose-50 text-rose-700'
                  : 'border-amber-200 bg-amber-50 text-amber-800'
              }`}
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>{alert.message}</span>
            </div>
          ))}
        </div>
      )}

      {/* Sparkline Grid */}
      <div className="mt-3 grid grid-cols-2 gap-2.5">
        <div className="rounded-xl border border-slate-200/80 bg-[var(--surface-subtle)] p-2.5">
          <div className="mb-1 flex items-center justify-between">
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-500">
              <Cpu className="h-3 w-3 text-sky-500" />
              CPU
            </span>
            <span className="font-mono text-xs font-bold text-slate-900">
              {snapshot.cpuPercent.toFixed(1)}%
            </span>
          </div>
          <Sparkline
            points={snapshot.history}
            accessor={(p) => p.cpuPercent}
            stroke="#0284c7"
            fill="rgba(2, 132, 199, 0.10)"
          />
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-[var(--surface-subtle)] p-2.5">
          <div className="mb-1 flex items-center justify-between">
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-500">
              <MemoryStick className="h-3 w-3 text-violet-500" />
              {isZh ? '内存' : 'RAM'}
            </span>
            <span className="font-mono text-xs font-bold text-slate-900">
              {snapshot.memoryPercent.toFixed(1)}%
            </span>
          </div>
          <Sparkline
            points={snapshot.history}
            accessor={(p) => p.memoryPercent}
            stroke="#7c3aed"
            fill="rgba(124, 58, 237, 0.10)"
          />
          <div className="mt-1 text-[10px] text-slate-400">
            {formatBytes(snapshot.memoryUsedBytes)} / {formatBytes(snapshot.memoryTotalBytes)}
          </div>
        </div>
      </div>

      {/* Disk Bar */}
      <div className="mt-2.5 rounded-xl border border-slate-200/80 bg-[var(--surface-subtle)] p-2.5">
        <div className="flex items-center justify-between text-[11px]">
          <span className="inline-flex items-center gap-1 font-medium text-slate-600">
            <HardDrive className="h-3 w-3 text-emerald-600" />
            <span>{isZh ? '工作区磁盘' : 'Workspace Disk'}</span>
            <span className="font-mono text-[10px] text-slate-400">{snapshot.diskPath}</span>
          </span>
          <span className="font-mono text-[11px] font-semibold text-slate-800">
            {formatBytes(snapshot.diskFreeBytes)} {isZh ? '可用' : 'free'} (
            {snapshot.diskUsedPercent.toFixed(0)}%)
          </span>
        </div>
        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
          <div
            className={`h-full rounded-full transition-all ${
              snapshot.diskUsedPercent >= 90
                ? 'bg-rose-500'
                : snapshot.diskUsedPercent >= 75
                  ? 'bg-amber-500'
                  : 'bg-emerald-500'
            }`}
            style={{ width: `${Math.min(100, snapshot.diskUsedPercent)}%` }}
          />
        </div>
      </div>

      {/* Per-Task Attribution */}
      {snapshot.tasks.length > 0 && (
        <div className="mt-3">
          <div className="mb-1.5 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
            {isZh ? '按任务资源归因' : 'Task Resource Attribution'}
          </div>
          <div className="max-h-28 space-y-1 overflow-y-auto">
            {snapshot.tasks.map((task) => (
              <div
                key={task.taskId}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/70 px-2.5 py-1.5"
              >
                <div className="min-w-0">
                  <div className="truncate font-medium text-slate-800">{task.taskTitle}</div>
                  <div className="text-[10px] text-slate-400">
                    {task.processCount} {isZh ? '个子进程' : 'proc(s)'} · PID{' '}
                    {task.rootPids.join(', ')}
                  </div>
                </div>
                <div className="shrink-0 text-right font-mono text-[10px] text-slate-600">
                  <div>CPU {task.cpuPercent.toFixed(1)}%</div>
                  <div className="text-slate-400">{formatBytes(task.memoryBytes)}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tracked / Top Processes */}
      <div className="mt-3">
        <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
          <span>
            {trackedProcesses.length > 0
              ? isZh
                ? 'Phasor 托管子进程'
                : 'Managed Phasor Subprocesses'
              : isZh
                ? '宿主机高占用进程'
                : 'Top Host Processes'}
          </span>
          <span>CPU / RAM</span>
        </div>
        <div className="max-h-36 space-y-1 overflow-y-auto">
          {displayProcesses.map((proc) => (
            <div
              key={proc.pid}
              className="flex items-center justify-between gap-2 rounded-lg px-2 py-1 hover:bg-slate-50"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="truncate font-medium text-slate-800">{proc.name}</span>
                  <span className="font-mono text-[10px] text-slate-400">#{proc.pid}</span>
                </div>
                {proc.command && (
                  <div className="truncate font-mono text-[9.5px] text-slate-400">
                    {proc.command}
                  </div>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="font-mono text-[10px] text-slate-600">
                  {proc.cpuPercent.toFixed(1)}% · {formatBytes(proc.memoryBytes)}
                </span>
                {proc.killable && (
                  <button
                    type="button"
                    disabled={killingPid === proc.pid}
                    onClick={() => void handleKill(proc.pid)}
                    title={isZh ? '终止该托管子进程' : 'Terminate managed subprocess'}
                    className="rounded-md border border-rose-200 bg-rose-50 p-1 text-rose-600 transition hover:bg-rose-100 disabled:opacity-50"
                  >
                    <Skull className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {feedback && (
        <div className="mt-2 rounded-lg bg-slate-100 px-2.5 py-1.5 text-[10.5px] text-slate-600">
          {feedback}
        </div>
      )}
    </motion.div>
  );
}
