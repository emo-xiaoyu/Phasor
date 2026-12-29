import type {
  AgentGroupMember,
  AgentId,
  GroupBanterMode,
  GroupRoundMode
} from '@phasor/protocol';
import {
  Check,
  FolderGit2,
  FolderOpen,
  MessageCircle,
  Plus,
  Sparkles,
  Trash2,
  Users,
  X
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../api';
import { useI18n } from '../i18n';
import { resolveAgentSelectionDefaults } from '../lib/agent-defaults';
import { usePhasorStore } from '../store';
import { AgentBrandIcon } from './AgentBrandIcon';

function makeUniqueHandle(base: string, existing: Set<string>): string {
  const clean =
    base
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9\u4e00-\u9fa5_-]/g, '') || 'agent';
  if (!existing.has(clean)) return clean;
  let idx = 2;
  while (existing.has(`${clean}-${idx}`)) idx += 1;
  return `${clean}-${idx}`;
}

export function CreateAgentGroupModal({
  defaultRepoPath,
  onClose
}: {
  defaultRepoPath?: string;
  onClose: () => void;
}) {
  const { agents, quotas, settings, tasks, selectedTaskId, createAgentGroupSession } =
    usePhasorStore();
  const { t, locale } = useI18n();
  const isZh = locale === 'zh';
  const agText = t.botFleet.agentGroup;
  const gText = t.botFleet.group;

  const selectedTask = tasks.find((tk) => tk.id === selectedTaskId);
  const initialRepo =
    defaultRepoPath?.trim() ||
    selectedTask?.repoPath?.trim() ||
    settings.projects[0]?.repoPath?.trim() ||
    'D:\\Phasor';

  const availableProjects = useMemo(() => {
    const map = new Map<string, { name: string; repoPath: string }>();
    for (const p of settings.projects) {
      if (p.repoPath) map.set(p.repoPath.toLowerCase(), { name: p.name, repoPath: p.repoPath });
    }
    for (const tk of tasks) {
      if (!tk.repoPath) continue;
      const key = tk.repoPath.toLowerCase();
      if (!map.has(key)) {
        const base =
          tk.repoPath
            .replace(/[\\/]+$/, '')
            .split(/[\\/]/)
            .pop() || tk.repoPath;
        map.set(key, { name: base, repoPath: tk.repoPath });
      }
    }
    if (initialRepo && !map.has(initialRepo.toLowerCase())) {
      const base =
        initialRepo
          .replace(/[\\/]+$/, '')
          .split(/[\\/]/)
          .pop() || initialRepo;
      map.set(initialRepo.toLowerCase(), { name: base, repoPath: initialRepo });
    }
    return Array.from(map.values());
  }, [settings.projects, tasks, initialRepo]);

  const candidateAgents = useMemo(() => {
    const readyFirst = [...agents].sort((a, b) => {
      const aScore = (a.available ? 4 : 0) + (a.authStatus === 'ready' ? 2 : 0) + (a.mode === 'cli' ? 1 : 0);
      const bScore = (b.available ? 4 : 0) + (b.authStatus === 'ready' ? 2 : 0) + (b.mode === 'cli' ? 1 : 0);
      return bScore - aScore;
    });
    return readyFirst;
  }, [agents]);

  const buildMemberSlot = (agentId: AgentId, currentRoster: AgentGroupMember[]): AgentGroupMember => {
    const agentMeta = agents.find((a) => a.id === agentId);
    const resolved = resolveAgentSelectionDefaults(agentId, settings, agents, quotas);
    const sameEngineCount = currentRoster.filter((m) => m.agentId === agentId).length;
    const usedHandles = new Set(currentRoster.map((m) => m.handle.toLowerCase()));
    const baseLabel = agentMeta?.label || agentId;
    const name = sameEngineCount === 0 ? baseLabel : `${baseLabel} #${sameEngineCount + 1}`;
    const handle = makeUniqueHandle(agentId, usedHandles);
    return {
      id: `mbr-${agentId}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      agentId,
      profileId: resolved.profileId,
      model: resolved.model,
      reasoningEffort: resolved.reasoningEffort,
      name,
      handle,
      roleSummary: '',
      enabled: true
    };
  };

  const [roster, setRoster] = useState<AgentGroupMember[]>(() => {
    const preferred = candidateAgents.filter((a) => a.available && a.id !== 'simulator').slice(0, 3);
    const seeds = preferred.length >= 2 ? preferred : candidateAgents.slice(0, 2);
    const acc: AgentGroupMember[] = [];
    for (const ag of seeds) {
      acc.push(buildMemberSlot(ag.id, acc));
    }
    return acc;
  });

  const [title, setTitle] = useState('');
  const [repoPath, setRepoPath] = useState(initialRepo);
  const [roundMode, setRoundMode] = useState<GroupRoundMode>('parallel_burst');
  const [banterMode, setBanterMode] = useState<GroupBanterMode>('smart_pick');
  const [systemPrompt, setSystemPrompt] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleToggleOrAddAgent = (agentId: AgentId, forceAddClone = false) => {
    setRoster((prev) => {
      const existingForEngine = prev.filter((m) => m.agentId === agentId);
      if (!forceAddClone && existingForEngine.length > 0) {
        if (prev.length <= 1) return prev;
        return prev.filter((m) => m.agentId !== agentId);
      }
      return [...prev, buildMemberSlot(agentId, prev)];
    });
  };

  const handleUpdateMember = (id: string, patch: Partial<AgentGroupMember>) => {
    setRoster((prev) => prev.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  };

  const handleRemoveMember = (id: string) => {
    setRoster((prev) => (prev.length <= 1 ? prev : prev.filter((m) => m.id !== id)));
  };

  const handleBrowseFolder = async () => {
    const picked = await api.pickNativeFolder(repoPath || undefined);
    if (picked.path) {
      setRepoPath(picked.path);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (roster.length === 0 || !repoPath.trim() || submitting) return;
    setSubmitting(true);
    try {
      const autoTitle =
        title.trim() ||
        `${roster
          .slice(0, 3)
          .map((m) => m.name)
          .join(' · ')}${roster.length > 3 ? ` +${roster.length - 3}` : ''} ${isZh ? '群聊' : 'Group'}`;

      await createAgentGroupSession({
        title: autoTitle,
        repoPath: repoPath.trim(),
        groupConfig: {
          enabled: true,
          members: roster.map((m) => ({
            ...m,
            name: m.name.trim() || m.agentId,
            handle: m.handle.trim().replace(/^@+/, '') || m.agentId
          })),
          roundMode,
          banterMode,
          systemPrompt: systemPrompt.trim(),
          rotationCursor: 0,
          readCursors: {},
          autoTitlePending: !title.trim()
        }
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs sm:p-6"
      onClick={onClose}
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xl"
      >
        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-100 bg-gradient-to-b from-sky-50/80 to-white px-5 py-4">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/10 text-sky-600 ring-1 ring-sky-500/20">
              <Users className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">{agText.modalTitle}</h2>
              <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                {agText.modalSubtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="space-y-4 overflow-y-auto px-5 py-4 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                {agText.groupTitleLabel}
              </label>
              <input
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={agText.groupTitlePlaceholder}
                className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-slate-900 outline-none transition focus:border-sky-400 focus:bg-white"
              />
            </div>

            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                {agText.projectLabel}
              </label>
              <div className="flex items-center gap-1.5">
                <div className="flex min-w-0 flex-1 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-2">
                  <FolderGit2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <select
                    value={repoPath}
                    onChange={(e) => setRepoPath(e.target.value)}
                    className="min-w-0 flex-1 truncate bg-transparent text-slate-900 outline-none"
                  >
                    {availableProjects.map((p) => (
                      <option key={p.repoPath} value={p.repoPath}>
                        {p.name} ({p.repoPath})
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={() => void handleBrowseFolder()}
                  title={isZh ? '选择文件夹' : 'Browse folder'}
                  className="inline-flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 transition hover:bg-slate-100"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Agent Picker Chips */}
          <div>
            <label className="mb-1.5 block font-semibold text-slate-700">
              {agText.selectAgentsLabel}
            </label>
            <div className="flex flex-wrap gap-1.5">
              {candidateAgents.map((ag) => {
                const count = roster.filter((m) => m.agentId === ag.id).length;
                const active = count > 0;
                return (
                  <div
                    key={ag.id}
                    className={`inline-flex items-center rounded-xl border text-[11.5px] transition ${
                      active
                        ? 'border-sky-300 bg-sky-50/90 text-sky-950 shadow-2xs'
                        : 'border-slate-200/90 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleOrAddAgent(ag.id, false)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 font-medium"
                    >
                      <AgentBrandIcon agentId={ag.id} size={13} />
                      <span>{ag.label}</span>
                      {!ag.available && (
                        <span className="rounded bg-slate-100 px-1 text-[9.5px] text-slate-400">
                          {isZh ? '未安装' : 'N/A'}
                        </span>
                      )}
                      {active && (
                        <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-sky-600 px-1 text-[10px] font-bold text-white">
                          {count > 1 ? count : <Check className="h-2.5 w-2.5" />}
                        </span>
                      )}
                    </button>
                    {active && (
                      <button
                        type="button"
                        onClick={() => handleToggleOrAddAgent(ag.id, true)}
                        title={agText.addCloneTip}
                        className="border-l border-sky-200/80 px-1.5 py-1.5 text-sky-600 transition hover:bg-sky-100/70"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Selected Roster Editor */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="font-semibold text-slate-700">
                {agText.selectedRosterLabel} ({roster.length})
              </span>
              <span className="text-[10.5px] text-slate-400">
                {isZh
                  ? '可在群内用 @标识符 定向提问'
                  : 'Mention @handle in chat to ask a specific member'}
              </span>
            </div>
            <div className="max-h-52 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200/90 bg-slate-50/40">
              {roster.map((member) => {
                const agMeta = agents.find((a) => a.id === member.agentId);
                const modelOpts = agMeta?.models ?? [];
                return (
                  <div
                    key={member.id}
                    className="grid grid-cols-1 items-center gap-2 bg-white px-3 py-2 sm:grid-cols-12"
                  >
                    <div className="flex items-center gap-2 sm:col-span-4">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-slate-200/80 bg-slate-50">
                        <AgentBrandIcon agentId={member.agentId} size={13} />
                      </span>
                      <input
                        value={member.name}
                        onChange={(e) => handleUpdateMember(member.id, { name: e.target.value })}
                        className="min-w-0 flex-1 rounded-lg border border-slate-200/80 bg-slate-50/60 px-2 py-1 text-[11.5px] font-semibold text-slate-900 outline-none focus:border-sky-400 focus:bg-white"
                      />
                    </div>
                    <div className="flex items-center gap-1 sm:col-span-3">
                      <span className="text-[11px] font-mono text-slate-400">@</span>
                      <input
                        value={member.handle}
                        onChange={(e) =>
                          handleUpdateMember(member.id, {
                            handle: e.target.value.replace(/^@+/, '').replace(/\s+/g, '-')
                          })
                        }
                        className="min-w-0 flex-1 rounded-lg border border-slate-200/80 bg-slate-50/60 px-2 py-1 font-mono text-[11px] text-slate-700 outline-none focus:border-sky-400 focus:bg-white"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <input
                        value={member.roleSummary}
                        onChange={(e) =>
                          handleUpdateMember(member.id, { roleSummary: e.target.value })
                        }
                        placeholder={agText.rolePlaceholder}
                        className="w-full rounded-lg border border-slate-200/80 bg-slate-50/60 px-2 py-1 text-[11px] text-slate-700 outline-none placeholder:text-slate-300 focus:border-sky-400 focus:bg-white"
                      />
                      {modelOpts.length > 0 && (
                        <select
                          value={member.model ?? ''}
                          onChange={(e) =>
                            handleUpdateMember(member.id, { model: e.target.value || null })
                          }
                          className="mt-1 w-full truncate rounded border border-slate-100 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-500 outline-none"
                        >
                          <option value="">
                            {isZh ? '默认模型' : 'Default model'}
                            {agMeta?.defaultModel ? ` (${agMeta.defaultModel})` : ''}
                          </option>
                          {modelOpts.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.label || m.id}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    <div className="flex justify-end sm:col-span-1">
                      <button
                        type="button"
                        disabled={roster.length <= 1}
                        onClick={() => handleRemoveMember(member.id)}
                        className="rounded-lg p-1 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Rhythm & Banter Controls */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-3">
              <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-slate-700">
                <Users className="h-3.5 w-3.5 text-sky-600" />
                <span>{gText.roundModeLabel}</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'rolling_roundtable', label: gText.roundModeRolling },
                    { id: 'parallel_burst', label: gText.roundModeParallel }
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setRoundMode(opt.id)}
                    className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
                      roundMode === opt.id
                        ? 'bg-slate-900 text-white shadow-2xs'
                        : 'bg-white text-slate-600 ring-1 ring-slate-200/80 hover:bg-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-3">
              <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-slate-700">
                <MessageCircle className="h-3.5 w-3.5 text-violet-600" />
                <span>{gText.banterModeLabel}</span>
              </div>
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    { id: 'all_chime_in', label: gText.banterModeAll },
                    { id: 'smart_pick', label: gText.banterModeSmart },
                    { id: 'off', label: gText.banterModeOff }
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setBanterMode(opt.id)}
                    className={`truncate rounded-lg px-2 py-1.5 text-[10.5px] font-semibold transition ${
                      banterMode === opt.id
                        ? 'bg-slate-900 text-white shadow-2xs'
                        : 'bg-white text-slate-600 ring-1 ring-slate-200/80 hover:bg-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              {agText.standingRulesLabel}
            </label>
            <textarea
              rows={2}
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              placeholder={agText.standingRulesPlaceholder}
              className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-slate-900 outline-none focus:border-sky-400 focus:bg-white"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-100"
          >
            {isZh ? '取消' : 'Cancel'}
          </button>
          <button
            type="submit"
            disabled={roster.length === 0 || !repoPath.trim() || submitting}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-40"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>{agText.createBtn}</span>
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}
