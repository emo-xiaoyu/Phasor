import type { AgentId } from '@phasor/protocol';
import { Gauge, Plus, Trash2, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { api } from '../api';
import { useI18n } from '../i18n';
import { modalBackdropVariants, modalPanelVariants } from '../lib/motion';
import { usePhasorStore } from '../store';
import { AgentBrandIcon } from './AgentBrandIcon';

export function QuotaModal() {
  const { showQuotaModal, setShowQuotaModal, quotas, agents, bootstrap } = usePhasorStore();
  const { t } = useI18n();
  const [name, setName] = useState('');
  const [agentId, setAgentId] = useState<AgentId>('antigravity');
  const [envKey, setEnvKey] = useState('');
  const [envValue, setEnvValue] = useState('');
  const [autoFallback, setAutoFallback] = useState(true);
  const [fallbackAgentId, setFallbackAgentId] = useState<string>('');

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const envOverrides: Record<string, string> = {};
    if (envKey.trim()) {
      envOverrides[envKey.trim()] = envValue;
    }
    await api.createQuota({
      name: name.trim(),
      agentId,
      envOverrides,
      quotaUsedPercent: 0,
      status: 'healthy',
      isDefault: false,
      autoFallback,
      fallbackAgentId: fallbackAgentId ? (fallbackAgentId as AgentId) : null,
      fallbackProfileId: null
    });
    setName('');
    setEnvKey('');
    setEnvValue('');
    setAutoFallback(true);
    setFallbackAgentId('');
    await bootstrap();
  };

  const handleReset = async (id: string) => {
    await api.updateQuota(id, { quotaUsedPercent: 0, status: 'healthy' });
  };

  const handleDelete = async (id: string) => {
    await api.deleteQuota(id);
    await bootstrap();
  };

  return (
    <AnimatePresence>
      {showQuotaModal && (
        <motion.div
          key="quota-backdrop"
          variants={modalBackdropVariants}
          initial="hidden"
          animate="visible"
          exit="exit"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/22 p-4 backdrop-blur-md"
          onClick={() => setShowQuotaModal(false)}
        >
          <motion.div
            key="quota-panel"
            variants={modalPanelVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onClick={(e) => e.stopPropagation()}
            className="apple-glass-panel flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-6 py-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
                  <Gauge className="h-4 w-4" />
                </span>
                <div>
                  <div className="text-sm font-semibold text-slate-900">{t.quotaModal.title}</div>
                  <div className="text-[11px] text-slate-500">{t.quotaModal.subtitle}</div>
                </div>
              </div>
              <button
                onClick={() => setShowQuotaModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-6 text-xs">
              {quotas.map((q) => (
                <div
                  key={q.id}
                  className="rounded-xl border border-slate-200/90 bg-slate-50/50 p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <AgentBrandIcon agentId={q.agentId} size={15} />
                      <span className="font-semibold text-slate-900">{q.name}</span>
                      <span className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-sky-700">
                        {q.agentId}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                          q.status === 'exhausted'
                            ? 'bg-rose-100 text-rose-700'
                            : q.status === 'warning'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-emerald-700'
                        }`}
                      >
                        {q.quotaUsedPercent}% · {t.quotaModal.status[q.status]}
                      </span>
                      <button
                        onClick={() => void handleReset(q.id)}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-100"
                      >
                        {t.quotaModal.resetBtn}
                      </button>
                      <button
                        onClick={() => void handleDelete(q.id)}
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-slate-200/80">
                    <div
                      className={`h-full rounded-full transition-all ${
                        q.status === 'exhausted'
                          ? 'bg-rose-500'
                          : q.status === 'warning'
                            ? 'bg-amber-500'
                            : 'bg-gradient-to-r from-sky-500 to-violet-500'
                      }`}
                      style={{ width: `${q.quotaUsedPercent}%` }}
                    />
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                    <label className="inline-flex cursor-pointer items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={q.autoFallback ?? true}
                        onChange={(e) =>
                          void api.updateQuota(q.id, { autoFallback: e.target.checked })
                        }
                        className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                      />
                      <span>{t.quotaModal.autoFallback}</span>
                    </label>
                    <div className="flex items-center gap-1.5">
                      <span className="text-slate-400">{t.quotaModal.fallbackAgent}:</span>
                      <select
                        value={q.fallbackAgentId ?? ''}
                        onChange={(e) =>
                          void api.updateQuota(q.id, {
                            fallbackAgentId: e.target.value ? (e.target.value as AgentId) : null
                          })
                        }
                        className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-700 outline-none focus:border-sky-400"
                      >
                        <option value="">{t.quotaModal.autoSelect}</option>
                        {agents.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              ))}

              <form
                onSubmit={handleAdd}
                className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs"
              >
                <div className="font-semibold text-slate-900">{t.quotaModal.addTitle}</div>
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={t.quotaModal.namePlaceholder}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-800 outline-none focus:border-sky-400 focus:bg-white"
                    required
                  />
                  <select
                    value={agentId}
                    onChange={(e) => setAgentId(e.target.value as AgentId)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-800 outline-none focus:border-sky-400 focus:bg-white"
                  >
                    {agents.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.label} ({a.transport})
                      </option>
                    ))}
                  </select>
                  <input
                    value={envKey}
                    onChange={(e) => setEnvKey(e.target.value)}
                    placeholder={t.quotaModal.envKeyPlaceholder}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-800 outline-none focus:border-sky-400 focus:bg-white"
                  />
                  <input
                    value={envValue}
                    onChange={(e) => setEnvValue(e.target.value)}
                    placeholder={t.quotaModal.envValPlaceholder}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-800 outline-none focus:border-sky-400 focus:bg-white"
                  />
                  <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-700">
                    <input
                      type="checkbox"
                      checked={autoFallback}
                      onChange={(e) => setAutoFallback(e.target.checked)}
                      className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                    />
                    <span>{t.quotaModal.autoFallback}</span>
                  </label>
                  <select
                    value={fallbackAgentId}
                    onChange={(e) => setFallbackAgentId(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-800 outline-none focus:border-sky-400 focus:bg-white"
                  >
                    <option value="">{t.quotaModal.autoSelect}</option>
                    {agents.map((a) => (
                      <option key={a.id} value={a.id}>
                        {t.quotaModal.fallbackAgent}: {a.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {t.quotaModal.addBtn}
                  </button>
                </div>
              </form>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
