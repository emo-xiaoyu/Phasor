import type { WorkflowRun, WorkflowTemplate } from '@phasor/protocol';
import { Background, Controls, type Edge, type Node, ReactFlow } from '@xyflow/react';
import { GitBranch, Play, ShieldAlert, Square, X } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { useI18n } from '../i18n';
import { modalBackdropVariants, modalPanelVariants } from '../lib/motion';
import { usePhasorStore } from '../store';

export function WorkflowStudioModal({ onClose }: { onClose: () => void }) {
  const { settings, tasks } = usePhasorStore();
  const { locale } = useI18n();
  const isZh = locale === 'zh';

  const [templates, setTemplates] = useState<WorkflowTemplate[]>([]);
  const [runs, setRuns] = useState<WorkflowRun[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [topic, setTopic] = useState('');
  const [repoPath, setRepoPath] = useState(
    settings.projects[0]?.repoPath ?? tasks[0]?.repoPath ?? ''
  );
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [launching, setLaunching] = useState(false);

  const loadAll = async () => {
    try {
      const [tpls, rns] = await Promise.all([api.listWorkflowTemplates(), api.listWorkflowRuns()]);
      setTemplates(tpls);
      setRuns(rns);
      if (!selectedId && tpls[0]) {
        setSelectedId(tpls[0].id);
      }
    } catch {
      // Ignore load errors
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  useEffect(() => {
    if (!activeRunId) return;
    const timer = setInterval(() => {
      void api
        .listWorkflowRuns()
        .then((nextRuns) => {
          setRuns(nextRuns);
          const cur = nextRuns.find((r) => r.id === activeRunId);
          if (cur && cur.status !== 'running') {
            clearInterval(timer);
          }
        })
        .catch(() => {});
    }, 1000);
    return () => clearInterval(timer);
  }, [activeRunId]);

  const selectedTemplate = useMemo(
    () => templates.find((t) => t.id === selectedId) ?? templates[0] ?? null,
    [templates, selectedId]
  );

  const activeRun = useMemo(() => {
    if (activeRunId) {
      return runs.find((r) => r.id === activeRunId) ?? null;
    }
    return selectedTemplate
      ? (runs.find((r) => r.templateId === selectedTemplate.id) ?? null)
      : null;
  }, [runs, activeRunId, selectedTemplate]);

  const flowNodes: Node[] = useMemo(() => {
    if (!selectedTemplate) return [];
    return selectedTemplate.nodes.map((n) => {
      const st = activeRun?.nodeStates[n.id]?.status ?? 'pending';
      const borderColor =
        st === 'completed'
          ? '#10b981'
          : st === 'running'
            ? '#0284c7'
            : st === 'failed' || st === 'budget_exceeded'
              ? '#e11d48'
              : '#cbd5e1';
      const bgColor =
        st === 'completed'
          ? '#ecfdf5'
          : st === 'running'
            ? '#f0f9ff'
            : st === 'failed' || st === 'budget_exceeded'
              ? '#fff1f2'
              : '#ffffff';
      return {
        id: n.id,
        position: { x: n.x, y: n.y },
        data: {
          label: (
            <div className="text-left">
              <div className="text-[11px] font-semibold text-slate-900">{n.label}</div>
              <div className="mt-0.5 flex items-center justify-between gap-2 font-mono text-[9px] text-slate-500">
                <span>{n.agentId}</span>
                <span className="uppercase">{st}</span>
              </div>
            </div>
          )
        },
        style: {
          border: `1.5px solid ${borderColor}`,
          background: bgColor,
          borderRadius: 14,
          padding: '8px 12px',
          minWidth: 170
        }
      };
    });
  }, [selectedTemplate, activeRun]);

  const flowEdges: Edge[] = useMemo(() => {
    if (!selectedTemplate) return [];
    return selectedTemplate.edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      label: e.condition === 'on_failure' ? 'on_failure' : undefined,
      animated: activeRun?.nodeStates[e.target]?.status === 'running',
      style: { stroke: '#64748b', strokeWidth: 1.5 }
    }));
  }, [selectedTemplate, activeRun]);

  const handleRun = async () => {
    if (!selectedTemplate || !repoPath.trim()) return;
    setError(null);
    setLaunching(true);
    try {
      const wfRun = await api.startWorkflowTemplate(selectedTemplate.id, {
        repoPath: repoPath.trim(),
        topic: topic.trim() || selectedTemplate.name
      });
      setActiveRunId(wfRun.id);
      setRuns((prev) => [wfRun, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLaunching(false);
    }
  };

  const handleCancel = async () => {
    if (!activeRun) return;
    await api.cancelWorkflowRun(activeRun.id);
    await loadAll();
  };

  return (
    <motion.div
      variants={modalBackdropVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]"
    >
      <motion.div
        variants={modalPanelVariants}
        initial="initial"
        animate="animate"
        exit="exit"
        onClick={(e) => e.stopPropagation()}
        className="flex h-[85vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <GitBranch className="h-4 w-4 text-sky-600" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {isZh
                  ? '可视化 DAG 工作流模板与预算熔断'
                  : 'Visual DAG Workflow Templates & Budget Guard'}
              </h2>
              <p className="text-[11px] text-slate-500">
                {isZh
                  ? '一键复用多步骤 Agent 编排模板，支持条件分支与 Run/耗时/成本硬熔断。'
                  : 'Run reusable multi-step Agent DAG templates with conditional branches and hard budget limits.'}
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

        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {/* Left Template List */}
          <div className="w-full shrink-0 space-y-2 border-b border-slate-100 bg-slate-50/70 p-3 md:w-64 md:border-r md:border-b-0">
            <div className="px-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
              {isZh ? '工作流模板' : 'Templates'}
            </div>
            {templates.map((tpl) => {
              const active = tpl.id === selectedTemplate?.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(tpl.id);
                    setActiveRunId(null);
                  }}
                  className={`w-full rounded-2xl border p-3 text-left text-xs transition ${
                    active
                      ? 'border-sky-300 bg-white shadow-2xs'
                      : 'border-transparent hover:bg-white/80'
                  }`}
                >
                  <div className="font-semibold text-slate-900">{tpl.name}</div>
                  <div className="mt-1 line-clamp-2 text-[10px] text-slate-500">
                    {tpl.description}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1 font-mono text-[9px] text-slate-400">
                    <span>{tpl.nodes.length} nodes</span>
                    <span>· max {tpl.budgetLimit.maxRuns} runs</span>
                    <span>· ${tpl.budgetLimit.maxEstimatedCostUsd}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right DAG Canvas + Launch Controls */}
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-white px-4 py-2.5 text-xs">
              <input
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder={
                  isZh ? '输入本次需求主题（替换 {{topic}}）' : 'Workflow topic ({{topic}})'
                }
                className="min-w-44 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] outline-none focus:border-sky-400 focus:bg-white"
              />
              <input
                value={repoPath}
                onChange={(e) => setRepoPath(e.target.value)}
                placeholder={isZh ? '仓库路径' : 'Repo path'}
                className="w-48 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] outline-none focus:border-sky-400 focus:bg-white"
              />
              {activeRun?.status === 'running' ? (
                <button
                  type="button"
                  onClick={() => void handleCancel()}
                  className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-rose-700"
                >
                  <Square className="h-3 w-3" />
                  <span>{isZh ? '终止执行' : 'Cancel'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={launching || !selectedTemplate || !repoPath.trim()}
                  onClick={() => void handleRun()}
                  className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3.5 py-1.5 text-[11px] font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  <Play className="h-3 w-3" />
                  <span>{isZh ? '一键运行 DAG' : 'Run Workflow'}</span>
                </button>
              )}
            </div>

            {error && (
              <div className="mx-4 mt-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs text-rose-700">
                {error}
              </div>
            )}

            {activeRun && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/80 px-4 py-2 text-[11px]">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-semibold text-slate-700">{activeRun.id}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                      activeRun.status === 'completed'
                        ? 'bg-emerald-100 text-emerald-800'
                        : activeRun.status === 'running'
                          ? 'bg-sky-100 text-sky-800'
                          : 'bg-rose-100 text-rose-800'
                    }`}
                  >
                    {activeRun.status}
                  </span>
                  {activeRun.budgetReason && (
                    <span className="inline-flex items-center gap-1 text-rose-700">
                      <ShieldAlert className="h-3.5 w-3.5" />
                      {activeRun.budgetReason}
                    </span>
                  )}
                </div>
                <div className="font-mono text-[10px] text-slate-500">
                  Runs: {activeRun.runsUsed}/{selectedTemplate?.budgetLimit.maxRuns ?? '-'} · Est: $
                  {activeRun.estimatedCostUsd.toFixed(2)}/$
                  {selectedTemplate?.budgetLimit.maxEstimatedCostUsd ?? '-'}
                </div>
              </div>
            )}

            <div className="min-h-64 flex-1 bg-[var(--surface-bg)]">
              <ReactFlow nodes={flowNodes} edges={flowEdges} fitView nodesDraggable={false}>
                <Background gap={18} color="#cbd5e1" />
                <Controls showInteractive={false} />
              </ReactFlow>
            </div>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
