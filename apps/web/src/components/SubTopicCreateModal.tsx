import {
  type AgentId,
  resolveProviderEndpointForAgent,
  type SubTopicKind,
  type Task,
  type WorktreeMode
} from '@phasor/protocol';
import { GitBranch, GitFork, Layers, Loader2, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from '../i18n';
import { resolveAgentSelectionDefaults } from '../lib/agent-defaults';
import { modalBackdropVariants, modalPanelVariants } from '../lib/motion';
import { usePhasorStore } from '../store';
import { AgentBrandIcon } from './AgentBrandIcon';

interface SubTopicCreateModalProps {
  open: boolean;
  parentTask: Task | null;
  defaultKind?: SubTopicKind;
  forkFromNodeId?: string | null;
  onClose: () => void;
}

export function SubTopicCreateModal({
  open,
  parentTask: liveParentTask,
  defaultKind = 'branch',
  forkFromNodeId = null,
  onClose
}: SubTopicCreateModalProps) {
  const { agents, quotas, settings, createSubTopic } = usePhasorStore();
  const { t, locale } = useI18n();
  const isZh = locale === 'zh';
  const [title, setTitle] = useState('');
  const [agentId, setAgentId] = useState<AgentId>('antigravity');
  const [profileId, setProfileId] = useState<string | null>(null);
  const [modelId, setModelId] = useState<string>('');
  const [worktreeMode, setWorktreeMode] = useState<WorktreeMode>('shared_parent');
  const [initialPrompt, setInitialPrompt] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const lastParentRef = useRef(liveParentTask);
  if (liveParentTask) {
    lastParentRef.current = liveParentTask;
  }
  const parentTask = liveParentTask ?? lastParentRef.current;
  const isOpen = Boolean(open && liveParentTask && parentTask);

  useEffect(() => {
    if (!open || !liveParentTask) return;
    setTitle('');
    setAgentId(liveParentTask.activeAgentId);
    const resolved = resolveAgentSelectionDefaults(
      liveParentTask.activeAgentId,
      settings,
      agents,
      quotas
    );
    setProfileId(liveParentTask.activeProfileId ?? resolved.profileId);
    setModelId(liveParentTask.activeModel ?? resolved.model ?? '');
    setWorktreeMode('shared_parent');
    setInitialPrompt('');
  }, [open, liveParentTask, settings, agents, quotas]);

  if (!parentTask || typeof document === 'undefined') return null;

  const availableAgents = agents.filter((a) => a.available);
  const selectedAgentObj = availableAgents.find((a) => a.id === agentId) ?? availableAgents[0];
  const providerModels = (settings.providers ?? [])
    .filter(
      (p) =>
        p.enabled &&
        (p.hasApiKey || Boolean(p.apiKey)) &&
        p.targetAgents.includes(agentId) &&
        Boolean(resolveProviderEndpointForAgent(p, agentId))
    )
    .flatMap((p) =>
      p.models.map((m) => ({
        id: m.id,
        label: `${m.label || m.id} (${p.name})`,
        providerId: p.id
      }))
    );
  const agentModels = selectedAgentObj?.models ?? [];

  const handleAgentChange = (nextId: AgentId) => {
    setAgentId(nextId);
    const resolved = resolveAgentSelectionDefaults(nextId, settings, agents, quotas);
    setProfileId(resolved.profileId);
    setModelId(resolved.model ?? '');
  };

  const handleModelChange = (nextModel: string) => {
    setModelId(nextModel);
    const matchedProv = providerModels.find((pm) => pm.id === nextModel);
    if (matchedProv) {
      setProfileId(`provider:${matchedProv.providerId}`);
    } else if (profileId?.startsWith('provider:')) {
      const nativeDefault =
        quotas.find((q) => q.agentId === agentId && q.isDefault)?.id ??
        quotas.find((q) => q.agentId === agentId)?.id ??
        null;
      setProfileId(nativeDefault);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await createSubTopic(parentTask.id, {
        title: title.trim() || undefined,
        subTopicKind: forkFromNodeId ? 'fork' : defaultKind,
        worktreeMode,
        activeAgentId: agentId,
        activeProfileId: profileId,
        activeModel: modelId || null,
        forkFromNodeId: forkFromNodeId ?? null,
        initialPrompt: initialPrompt.trim() || undefined
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="subtopic-create-backdrop"
          variants={modalBackdropVariants}
          initial="hidden"
          animate="visible"
          exit="exit"
          onClick={onClose}
          className="fixed inset-0 z-[100] flex items-end justify-center bg-slate-900/35 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
        >
          <motion.div
            key="subtopic-create-panel"
            variants={modalPanelVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[90dvh] w-full max-w-[440px] flex-col overflow-hidden rounded-t-3xl border border-slate-200/90 bg-white shadow-[0_24px_60px_-16px_rgba(15,23,42,0.28)] sm:rounded-2xl"
          >
            {/* Header */}
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-100 px-4 py-3.5 sm:px-5 sm:py-4">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                  {forkFromNodeId ? (
                    <GitFork className="h-4 w-4 text-violet-600" />
                  ) : (
                    <Layers className="h-4 w-4 text-sky-600" />
                  )}
                </div>
                <div className="min-w-0">
                  <h3 className="text-[14px] font-semibold text-slate-900">
                    {forkFromNodeId ? t.sidebar.forkToSubTopic : t.sidebar.subTopicModalTitle}
                  </h3>
                  <p className="truncate text-[11px] text-slate-500">
                    {t.sidebar.parentTopicTag}：{parentTask.title}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={handleSubmit}
              className="flex min-h-0 flex-1 flex-col overflow-hidden text-xs"
            >
              <div className="flex-1 space-y-3.5 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">
                {/* Workspace Segmented Toggle */}
                <div className="space-y-2">
                  <div className="text-[11px] font-medium text-slate-500">
                    {isZh ? '工作区隔离方式' : 'Workspace'}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100/90 p-1">
                    <button
                      type="button"
                      onClick={() => setWorktreeMode('shared_parent')}
                      className={`rounded-lg px-3 py-2 text-[11.5px] font-semibold transition ${
                        worktreeMode === 'shared_parent'
                          ? 'bg-slate-900 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {isZh ? '复用父工作区' : 'Shared Workspace'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setWorktreeMode('isolated')}
                      className={`rounded-lg px-3 py-2 text-[11.5px] font-semibold transition ${
                        worktreeMode === 'isolated'
                          ? 'bg-slate-900 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {isZh ? '新建独立 Worktree' : 'New Worktree'}
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-2 text-[11px] text-slate-500">
                    <span className="truncate">
                      {worktreeMode === 'shared_parent'
                        ? t.sidebar.subTopicWorktreeShared
                        : t.sidebar.subTopicWorktreeIsolated}
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-white px-2 py-0.5 font-mono text-[10px] text-slate-600 ring-1 ring-slate-200/70">
                      <GitBranch className="h-2.5 w-2.5 text-violet-500" />
                      {parentTask.branchName}
                    </span>
                  </div>
                </div>

                {/* Agent & Model Selectors */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-slate-500">
                    {isZh ? '执行智能体与模型' : 'Coding Agent & Model'}
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div className="relative flex items-center rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 focus-within:border-sky-400">
                      <AgentBrandIcon agentId={agentId} size={15} className="mr-1.5 shrink-0" />
                      <select
                        value={agentId}
                        onChange={(e) => handleAgentChange(e.target.value)}
                        className="w-full min-w-0 bg-transparent text-xs font-medium text-slate-800 outline-none"
                      >
                        {availableAgents.map((ag) => (
                          <option key={ag.id} value={ag.id}>
                            {ag.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="relative flex items-center rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 focus-within:border-sky-400">
                      <select
                        value={modelId}
                        onChange={(e) => handleModelChange(e.target.value)}
                        className="w-full min-w-0 bg-transparent text-xs text-slate-700 outline-none"
                      >
                        <option value="">{isZh ? '默认模型' : 'Default Model'}</option>
                        {providerModels.map((m) => (
                          <option key={`prov:${m.providerId}:${m.id}`} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                        {agentModels.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* Optional Title & Initial Prompt */}
                <div className="space-y-2">
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={t.sidebar.subTopicTitlePlaceholder}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-sky-400 focus:bg-white"
                  />
                  <textarea
                    rows={2}
                    value={initialPrompt}
                    onChange={(e) => setInitialPrompt(e.target.value)}
                    placeholder={t.sidebar.subTopicPromptPlaceholder}
                    className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-sky-400 focus:bg-white"
                  />
                </div>
              </div>

              {/* Actions */}
              <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-100 bg-white/95 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-50"
                >
                  {t.settings.engines.customAcpCancelBtn}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-slate-800 disabled:opacity-50 sm:flex-none"
                >
                  {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>{t.sidebar.subTopicCreateBtn}</span>
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
