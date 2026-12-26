import type { AgentId, HeartbeatJob } from '@phasor/protocol';
import { Clock, Play, Plus, Trash2, X } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { api } from '../api';
import { useI18n } from '../i18n';
import { modalBackdropVariants, modalPanelVariants } from '../lib/motion';
import { usePhasorStore } from '../store';

const CRON_PRESETS = [
  { labelZh: '每 15 分钟', labelEn: 'Every 15m', cron: '*/15 * * * *' },
  { labelZh: '每小时整点', labelEn: 'Hourly', cron: '0 * * * *' },
  { labelZh: '工作日 09:00', labelEn: 'Weekdays 9am', cron: '0 9 * * 1-5' }
];

export function HeartbeatModal({ onClose }: { onClose: () => void }) {
  const { agents, settings, tasks } = usePhasorStore();
  const { locale } = useI18n();
  const isZh = locale === 'zh';

  const [jobs, setJobs] = useState<HeartbeatJob[]>([]);
  const [name, setName] = useState('');
  const [cron, setCron] = useState('*/30 * * * *');
  const [agentId, setAgentId] = useState<AgentId>('simulator');
  const [repoPath, setRepoPath] = useState(
    settings.projects[0]?.repoPath ?? tasks[0]?.repoPath ?? ''
  );
  const [prompt, setPrompt] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [triggeringId, setTriggeringId] = useState<string | null>(null);

  const loadJobs = async () => {
    try {
      setJobs(await api.listHeartbeats());
    } catch {
      // Ignore load errors
    }
  };

  useEffect(() => {
    void loadJobs();
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim() || !cron.trim() || !repoPath.trim() || !prompt.trim()) return;
    try {
      await api.upsertHeartbeat({
        name: name.trim(),
        cron: cron.trim(),
        enabled: true,
        repoPath: repoPath.trim(),
        agentId,
        prompt: prompt.trim(),
        taskId: null,
        lastRunAt: null,
        lastStatus: 'idle',
        lastSummary: null
      });
      setName('');
      setPrompt('');
      await loadJobs();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleToggle = async (job: HeartbeatJob) => {
    await api.upsertHeartbeat({ ...job, enabled: !job.enabled });
    await loadJobs();
  };

  const handleTrigger = async (id: string) => {
    setTriggeringId(id);
    try {
      await api.triggerHeartbeat(id);
      await loadJobs();
    } finally {
      setTriggeringId(null);
    }
  };

  const handleDelete = async (id: string) => {
    await api.deleteHeartbeat(id);
    await loadJobs();
  };

  return (
    <motion.div
      variants={modalBackdropVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-[2px]"
    >
      <motion.div
        variants={modalPanelVariants}
        initial="initial"
        animate="animate"
        exit="exit"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-sky-600" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {isZh ? '定时心跳巡检 (Cron Heartbeat)' : 'Scheduled Heartbeat Jobs (Cron)'}
              </h2>
              <p className="text-[11px] text-slate-500">
                {isZh
                  ? '按 Cron 计划自动唤醒指定 Agent 检查 CI、扫描待办或执行回归测试。'
                  : 'Wake an agent on a Cron schedule to inspect CI, triage todos, or run checks.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {jobs.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center text-slate-400">
              {isZh ? '暂无定时心跳任务，可在下方创建。' : 'No heartbeat jobs configured yet.'}
            </div>
          ) : (
            <div className="space-y-2">
              {jobs.map((job) => (
                <div
                  key={job.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900">{job.name}</span>
                      <span className="rounded bg-sky-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-700">
                        {job.cron}
                      </span>
                      <span className="rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-[10px] text-slate-700">
                        {job.agentId}
                      </span>
                    </div>
                    <div className="mt-1 truncate text-[11px] text-slate-500">{job.prompt}</div>
                    {job.lastRunAt && (
                      <div className="mt-0.5 font-mono text-[10px] text-slate-400">
                        {isZh ? '最近触发：' : 'Last run: '}
                        {new Date(job.lastRunAt).toLocaleString()}
                      </div>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={job.enabled}
                      onChange={() => void handleToggle(job)}
                      className="h-4 w-4 cursor-pointer accent-sky-600"
                    />
                    <button
                      type="button"
                      disabled={triggeringId === job.id}
                      onClick={() => void handleTrigger(job.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-sky-50 hover:text-sky-700 disabled:opacity-50"
                    >
                      <Play className="h-3 w-3" />
                      <span>{isZh ? '立即执行' : 'Run Now'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(job.id)}
                      className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <form
            onSubmit={handleAdd}
            className="space-y-2.5 rounded-2xl border border-slate-200/90 bg-white p-4"
          >
            <div className="font-semibold text-slate-900">
              {isZh ? '新增定时心跳巡检' : 'Add Heartbeat Job'}
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={
                  isZh ? '任务名称（如：每日 CI 巡检）' : 'Job name (e.g. Daily CI Patrol)'
                }
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] outline-none focus:border-sky-400 focus:bg-white"
                required
              />
              <input
                value={cron}
                onChange={(e) => setCron(e.target.value)}
                placeholder="*/30 * * * *"
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] outline-none focus:border-sky-400 focus:bg-white"
                required
              />
              <select
                value={agentId}
                onChange={(e) => setAgentId(e.target.value as AgentId)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] outline-none focus:border-sky-400"
              >
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label}
                  </option>
                ))}
              </select>
              <input
                value={repoPath}
                onChange={(e) => setRepoPath(e.target.value)}
                placeholder={isZh ? '目标仓库路径' : 'Target repo path'}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] outline-none focus:border-sky-400 focus:bg-white"
                required
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {CRON_PRESETS.map((p) => (
                <button
                  key={p.cron}
                  type="button"
                  onClick={() => setCron(p.cron)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] text-slate-600 hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700"
                >
                  {isZh ? p.labelZh : p.labelEn} ({p.cron})
                </button>
              ))}
            </div>

            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={2}
              placeholder={
                isZh
                  ? '巡检提示词（如：检查最新 git log 与测试状态，若发现失败则总结原因）'
                  : 'Prompt to run on each heartbeat tick...'
              }
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] outline-none focus:border-sky-400 focus:bg-white"
              required
            />

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-[11px] text-rose-700">
                {error}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3.5 py-1.5 font-medium text-white hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{isZh ? '保存心跳任务' : 'Save Heartbeat'}</span>
              </button>
            </div>
          </form>
        </div>
      </motion.div>
    </motion.div>
  );
}
