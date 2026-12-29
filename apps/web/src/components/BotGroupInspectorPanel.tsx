import type {
  BotGroup,
  BotGroupTurnPolicy,
  BotProfile,
  BotWorkItem,
  UpdateBotGroupInput
} from '@phasor/protocol';
import {
  ArrowDown,
  ArrowUp,
  Brain,
  Check,
  Crown,
  FolderGit2,
  Pin,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  UserMinus,
  Users,
  X
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../api';
import { useI18n } from '../i18n';
import { AgentBrandIcon } from './AgentBrandIcon';
import { BotAvatarBadge, BotGroupAvatar } from './BotAvatarBadge';

interface BotGroupInspectorPanelProps {
  group: BotGroup;
  allBots: BotProfile[];
  busyBotIds: Set<string>;
  workItems: BotWorkItem[];
  availableProjects: Array<{ name: string; repoPath: string }>;
  onUpdateGroup: (id: string, patch: UpdateBotGroupInput) => Promise<void>;
  onDeleteGroup: (id: string) => Promise<void>;
  onClearGroup: () => Promise<void>;
  onQuickPrompt: (text: string) => void;
  onPinDecision?: (content: string) => Promise<void>;
  onUnpinDecision?: (pinId: string) => Promise<void>;
}

export function BotGroupInspectorPanel({
  group,
  allBots,
  busyBotIds,
  workItems,
  availableProjects,
  onUpdateGroup,
  onDeleteGroup,
  onClearGroup,
  onQuickPrompt,
  onPinDecision,
  onUnpinDecision
}: BotGroupInspectorPanelProps) {
  const { t, locale } = useI18n();
  const isZh = locale === 'zh';
  const gText = t.botFleet.group;

  const [nameDraft, setNameDraft] = useState(group.name);
  const [descDraft, setDescDraft] = useState(group.description ?? '');
  const [missionDraft, setMissionDraft] = useState(group.systemPrompt ?? '');
  const [missionSaved, setMissionSaved] = useState(false);
  const [showAddMember, setShowAddMember] = useState(false);
  const [groupMemoryDraft, setGroupMemoryDraft] = useState('');
  const [groupMemorySaved, setGroupMemorySaved] = useState(false);
  const [newPinDraft, setNewPinDraft] = useState('');

  useEffect(() => {
    setNameDraft(group.name);
    setDescDraft(group.description ?? '');
    setMissionDraft(group.systemPrompt ?? '');
    setShowAddMember(false);
    let cancelled = false;
    void api
      .readBotGroupMemory(group.id)
      .then((res) => {
        if (!cancelled) setGroupMemoryDraft(res.content ?? '');
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [group.id, group.name, group.description, group.systemPrompt]);

  const members = group.memberBotIds
    .map((id) => allBots.find((b) => b.id === id))
    .filter((b): b is BotProfile => Boolean(b));

  const nonMembers = allBots.filter((b) => !b.archived && !group.memberBotIds.includes(b.id));

  const activeWorkingCount = members.filter((m) => busyBotIds.has(m.id)).length;

  const policyOptions: Array<{
    id: BotGroupTurnPolicy;
    label: string;
    desc: string;
  }> = [
    {
      id: 'roundtable',
      label: gText.policyRoundtable,
      desc: gText.policyDescRoundtable
    },
    {
      id: 'coordinator',
      label: gText.policyCoordinator,
      desc: gText.policyDescCoordinator
    },
    {
      id: 'parallel_broadcast',
      label: gText.policyParallel,
      desc: gText.policyDescParallel
    },
    {
      id: 'ordered_pipeline',
      label: gText.policyPipeline,
      desc: gText.policyDescPipeline
    },
    {
      id: 'mention_or_default',
      label: gText.policyMention,
      desc: gText.policyDescMention
    }
  ];

  const handleSaveMeta = async () => {
    const trimmedName = nameDraft.trim();
    if (!trimmedName) {
      setNameDraft(group.name);
      return;
    }
    if (trimmedName !== group.name || descDraft.trim() !== (group.description ?? '')) {
      await onUpdateGroup(group.id, {
        name: trimmedName,
        description: descDraft.trim()
      });
    }
  };

  const handleSaveMission = async () => {
    await onUpdateGroup(group.id, { systemPrompt: missionDraft.trim() });
    setMissionSaved(true);
    window.setTimeout(() => setMissionSaved(false), 1600);
  };

  const handlePickProjectFolder = async () => {
    const res = await api.pickNativeFolder(group.boundProjectPath || undefined);
    if (res.path) {
      await onUpdateGroup(group.id, { boundProjectPath: res.path });
    }
  };

  const handleAddMember = async (botId: string) => {
    if (group.memberBotIds.includes(botId)) return;
    await onUpdateGroup(group.id, {
      memberBotIds: [...group.memberBotIds, botId]
    });
    setShowAddMember(false);
  };

  const handleRemoveMember = async (botId: string) => {
    if (group.memberBotIds.length <= 1) return;
    const next = group.memberBotIds.filter((id) => id !== botId);
    await onUpdateGroup(group.id, {
      memberBotIds: next,
      ...(group.defaultReplyBotId === botId ? { defaultReplyBotId: next[0] } : {})
    });
  };

  const handleMoveMember = async (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= group.memberBotIds.length) return;
    const next = [...group.memberBotIds];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    await onUpdateGroup(group.id, { memberBotIds: next });
  };

  return (
    <div className="space-y-4">
      {/* Group Identity Card */}
      <div className="rounded-xl border border-slate-200/80 bg-white p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <BotGroupAvatar members={members} size="md" />
            <div className="min-w-0 flex-1">
              <input
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                onBlur={() => void handleSaveMeta()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.currentTarget.blur();
                  }
                }}
                className="w-full truncate rounded px-1 -ml-1 text-xs font-bold text-slate-900 outline-none focus:bg-slate-50 focus:ring-1 focus:ring-slate-200"
              />
              <input
                value={descDraft}
                onChange={(e) => setDescDraft(e.target.value)}
                onBlur={() => void handleSaveMeta()}
                placeholder={isZh ? '添加群组说明...' : 'Add group description...'}
                className="mt-0.5 w-full truncate rounded px-1 -ml-1 text-[10.5px] text-slate-400 outline-none placeholder:text-slate-300 focus:bg-slate-50 focus:text-slate-600 focus:ring-1 focus:ring-slate-200"
              />
            </div>
          </div>
          {activeWorkingCount > 0 && (
            <span className="shrink-0 rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700">
              {activeWorkingCount} {t.botFleet.workingCount}
            </span>
          )}
        </div>

        {/* Quick Group Actions */}
        <div className="mt-2.5 grid grid-cols-2 gap-1.5 border-t border-slate-100 pt-2.5">
          <button
            type="button"
            onClick={() =>
              onQuickPrompt(
                isZh
                  ? '@everyone 请从各自职责角度分析当前方案与潜在风险：'
                  : '@everyone Please review from your respective specialties: '
              )
            }
            className="inline-flex items-center justify-center gap-1 rounded-lg bg-slate-50 py-1.5 text-[10.5px] font-medium text-slate-700 transition hover:bg-sky-50 hover:text-sky-700"
          >
            <Sparkles className="h-3 w-3 text-sky-500" />
            <span>{isZh ? '@全员评审' : '@everyone review'}</span>
          </button>
          <button
            type="button"
            onClick={() => void onClearGroup()}
            className="inline-flex items-center justify-center gap-1 rounded-lg bg-slate-50 py-1.5 text-[10.5px] font-medium text-slate-700 transition hover:bg-slate-100 hover:text-slate-900"
          >
            <RotateCcw className="h-3 w-3 text-slate-500" />
            <span>{isZh ? '重置上下文' : 'Reset context'}</span>
          </button>
        </div>
      </div>

      {/* Shared Project Workspace */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between px-1">
          <span className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">
            {gText.boundProject}
          </span>
          <button
            type="button"
            onClick={() => void handlePickProjectFolder()}
            className="text-[10px] font-semibold text-sky-600 hover:text-sky-700"
          >
            {isZh ? '浏览文件夹...' : 'Browse...'}
          </button>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-white p-2.5">
          <div className="flex items-center gap-1.5">
            <FolderGit2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <select
              value={group.boundProjectPath ?? ''}
              onChange={(e) =>
                void onUpdateGroup(group.id, {
                  boundProjectPath: e.target.value || null
                })
              }
              className="min-w-0 flex-1 truncate bg-transparent text-[11px] font-medium text-slate-800 outline-none"
            >
              <option value="">{isZh ? '跟随各 Bot 绑定项目' : 'Inherit each bot project'}</option>
              {availableProjects.map((p) => (
                <option key={p.repoPath} value={p.repoPath}>
                  {p.name} ({p.repoPath})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Members Management */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between px-1">
          <span className="inline-flex items-center gap-1 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
            <Users className="h-3 w-3" />
            <span>
              {gText.members} ({members.length})
            </span>
          </span>
          {nonMembers.length > 0 && (
            <button
              type="button"
              onClick={() => setShowAddMember((v) => !v)}
              className="inline-flex items-center gap-0.5 text-[10.5px] font-semibold text-sky-600 hover:text-sky-700"
            >
              <Plus className="h-3 w-3" />
              <span>{gText.addMember}</span>
            </button>
          )}
        </div>

        {showAddMember && nonMembers.length > 0 && (
          <div className="space-y-1 rounded-xl border border-sky-200/80 bg-sky-50/40 p-2">
            {nonMembers.map((candidate) => (
              <button
                key={candidate.id}
                type="button"
                onClick={() => void handleAddMember(candidate.id)}
                className="flex w-full items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 text-left text-[11px] transition hover:bg-sky-50"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <BotAvatarBadge bot={candidate} size="xs" />
                  <span className="truncate font-semibold text-slate-800">{candidate.name}</span>
                </span>
                <span className="shrink-0 text-[10px] text-slate-400">{candidate.agentId}</span>
              </button>
            ))}
          </div>
        )}

        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 bg-white">
          {members.map((m, idx) => {
            const isLead =
              group.defaultReplyBotId === m.id || (!group.defaultReplyBotId && idx === 0);
            const isBusy = busyBotIds.has(m.id);
            return (
              <div key={m.id} className="flex items-center justify-between gap-2 px-2.5 py-2">
                <div className="flex min-w-0 items-center gap-2">
                  <div className="relative shrink-0">
                    <BotAvatarBadge bot={m} size="xs" />
                    {isBusy && (
                      <span className="absolute -right-0.5 -bottom-0.5 h-2 w-2 animate-pulse rounded-full border border-white bg-sky-500" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1">
                      <span className="truncate text-[11.5px] font-semibold text-slate-800">
                        {m.name}
                      </span>
                      {isLead && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-amber-50 px-1 py-0 text-[9px] font-semibold text-amber-700">
                          <Crown className="h-2.5 w-2.5" />
                          {gText.replyTarget}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1 text-[10px] text-slate-400">
                      <AgentBrandIcon agentId={m.agentId} size={10} />
                      <span className="truncate">{m.agentId}</span>
                      <span>· @{m.handle}</span>
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-0.5">
                  {!isLead && (
                    <button
                      type="button"
                      onClick={() => void onUpdateGroup(group.id, { defaultReplyBotId: m.id })}
                      title={isZh ? '设为协调官 / 默认回复者' : 'Set as lead'}
                      className="rounded p-1 text-slate-400 hover:bg-amber-50 hover:text-amber-600"
                    >
                      <Crown className="h-3 w-3" />
                    </button>
                  )}
                  {members.length > 1 && (
                    <>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => void handleMoveMember(idx, -1)}
                        title={isZh ? '上移顺序' : 'Move up'}
                        className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-25"
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === members.length - 1}
                        onClick={() => void handleMoveMember(idx, 1)}
                        title={isZh ? '下移顺序' : 'Move down'}
                        className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-25"
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRemoveMember(m.id)}
                        title={isZh ? '移出群组' : 'Remove member'}
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <UserMinus className="h-3 w-3" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Collaboration Mode & Controls */}
      <div className="space-y-2">
        <div className="px-1 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
          {gText.turnPolicy}
        </div>
        <div className="space-y-1.5">
          {policyOptions.map((opt) => {
            const active = group.turnPolicy === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => void onUpdateGroup(group.id, { turnPolicy: opt.id })}
                className={`flex w-full items-start justify-between gap-2 rounded-xl border px-3 py-2 text-left transition ${
                  active
                    ? 'border-slate-900/20 bg-white shadow-2xs ring-1 ring-slate-900/10'
                    : 'border-slate-200/70 bg-white/60 hover:bg-white'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-[11.5px] font-semibold text-slate-800">{opt.label}</div>
                  <div className="mt-0.5 text-[10px] leading-snug text-slate-400">{opt.desc}</div>
                </div>
                <span
                  className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                    active
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-300 bg-white'
                  }`}
                >
                  {active && <Check className="h-2.5 w-2.5" />}
                </span>
              </button>
            );
          })}
        </div>

        {/* Roundtable Rhythm & Banter Vibe */}
        <div className="space-y-2.5 rounded-xl border border-slate-200/80 bg-white p-3">
          <div>
            <div className="mb-1.5 text-[10.5px] font-semibold text-slate-600">
              {gText.roundModeLabel}
            </div>
            <div className="grid grid-cols-2 gap-1">
              {(
                [
                  ['parallel_burst', gText.roundModeParallel],
                  ['rolling_roundtable', gText.roundModeRolling]
                ] as const
              ).map(([id, label]) => {
                const active = (group.roundMode ?? 'parallel_burst') === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => void onUpdateGroup(group.id, { roundMode: id })}
                    className={`truncate rounded-lg px-2 py-1 text-[10.5px] font-semibold transition ${
                      active
                        ? 'bg-slate-900 text-white shadow-2xs'
                        : 'bg-slate-50 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-t border-slate-100 pt-2">
            <div className="mb-1.5 text-[10.5px] font-semibold text-slate-600">
              {gText.banterModeLabel}
            </div>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  ['smart_pick', gText.banterModeSmart],
                  ['all_chime_in', gText.banterModeAll],
                  ['off', gText.banterModeOff]
                ] as const
              ).map(([id, label]) => {
                const active = (group.banterMode ?? 'smart_pick') === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => void onUpdateGroup(group.id, { banterMode: id })}
                    className={`truncate rounded-lg px-1.5 py-1 text-[10px] font-semibold transition ${
                      active
                        ? 'bg-slate-900 text-white shadow-2xs'
                        : 'bg-slate-50 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Auto-Synthesize + Max Hops */}
        <div className="space-y-3 rounded-xl border border-slate-200/80 bg-white p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-slate-700">{gText.autoSynthesize}</div>
              <div className="text-[10px] text-slate-400">{gText.autoSynthesizeHint}</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(group.autoSynthesize)}
              onClick={() =>
                void onUpdateGroup(group.id, { autoSynthesize: !group.autoSynthesize })
              }
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition ${
                group.autoSynthesize ? 'bg-slate-900' : 'bg-slate-200'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition ${
                  group.autoSynthesize ? 'translate-x-4.5' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className="border-t border-slate-100 pt-2.5">
            <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-slate-600">
              <span>{gText.maxHops}</span>
              <span className="font-mono text-slate-800">{group.maxBotHops}</span>
            </div>
            <input
              type="range"
              min={0}
              max={5}
              value={group.maxBotHops}
              onChange={(e) => void onUpdateGroup(group.id, { maxBotHops: Number(e.target.value) })}
              className="w-full accent-slate-900"
            />
          </div>
        </div>
      </div>

      {/* Group Mission / Standing Rules */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between px-1">
          <span className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">
            {gText.systemPrompt}
          </span>
          <button
            type="button"
            onClick={() => void handleSaveMission()}
            className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-slate-800"
          >
            {missionSaved ? <Check className="h-2.5 w-2.5" /> : <Save className="h-2.5 w-2.5" />}
            <span>{missionSaved ? t.botFleet.files.saved : t.botFleet.files.save}</span>
          </button>
        </div>
        <textarea
          rows={3}
          value={missionDraft}
          onChange={(e) => setMissionDraft(e.target.value)}
          placeholder={gText.systemPromptPlaceholder}
          className="w-full resize-none rounded-xl border border-slate-200/80 bg-white p-2.5 text-[11px] leading-relaxed text-slate-700 outline-none placeholder:text-slate-300 focus:border-slate-300"
        />
      </div>

      {/* Pinned Group Decisions */}
      <div className="space-y-1.5">
        <div className="flex items-center gap-1 px-1 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
          <Pin className="h-3 w-3 text-amber-500" />
          <span>
            {gText.pinnedTitle} ({(group.pinnedDecisions ?? []).length})
          </span>
        </div>
        <div className="space-y-1.5 rounded-xl border border-slate-200/80 bg-white p-2.5">
          {(group.pinnedDecisions ?? []).length > 0 && (
            <div className="max-h-36 space-y-1 overflow-y-auto">
              {(group.pinnedDecisions ?? []).map((pin) => (
                <div
                  key={pin.id}
                  className="flex items-start justify-between gap-2 rounded-lg bg-amber-50/50 px-2 py-1.5 text-[11px] text-slate-700 ring-1 ring-amber-200/60"
                >
                  <span className="min-w-0 flex-1 leading-snug">{pin.content}</span>
                  {onUnpinDecision && (
                    <button
                      type="button"
                      onClick={() => void onUnpinDecision(pin.id)}
                      title={gText.unpinDecision}
                      className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
          {onPinDecision && (
            <div className="flex items-center gap-1">
              <input
                value={newPinDraft}
                onChange={(e) => setNewPinDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && newPinDraft.trim()) {
                    e.preventDefault();
                    const text = newPinDraft.trim();
                    setNewPinDraft('');
                    void onPinDecision(text);
                  }
                }}
                placeholder={isZh ? '新增群置顶共识，回车固定...' : 'Add decision & press Enter...'}
                className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50/70 px-2 py-1 text-[11px] text-slate-800 outline-none focus:border-sky-400 focus:bg-white"
              />
              <button
                type="button"
                disabled={!newPinDraft.trim()}
                onClick={() => {
                  const text = newPinDraft.trim();
                  if (!text) return;
                  setNewPinDraft('');
                  void onPinDecision(text);
                }}
                className="rounded-lg bg-slate-900 px-2 py-1 text-[10.5px] font-semibold text-white hover:bg-slate-800 disabled:opacity-35"
              >
                <Plus className="h-3 w-3" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Shared Group Memory (GROUP_MEMORY.md) */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between px-1">
          <span className="inline-flex items-center gap-1 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
            <Brain className="h-3 w-3 text-sky-500" />
            <span>{gText.groupMemoryTitle}</span>
          </span>
          <button
            type="button"
            onClick={async () => {
              await api.writeBotGroupMemory(group.id, groupMemoryDraft);
              setGroupMemorySaved(true);
              window.setTimeout(() => setGroupMemorySaved(false), 1600);
            }}
            className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-slate-800"
          >
            {groupMemorySaved ? <Check className="h-2.5 w-2.5" /> : <Save className="h-2.5 w-2.5" />}
            <span>{groupMemorySaved ? t.botFleet.files.saved : t.botFleet.files.save}</span>
          </button>
        </div>
        <textarea
          rows={4}
          value={groupMemoryDraft}
          onChange={(e) => setGroupMemoryDraft(e.target.value)}
          placeholder={gText.groupMemoryPlaceholder}
          className="w-full resize-none rounded-xl border border-slate-200/80 bg-white p-2.5 font-mono text-[10.5px] leading-relaxed text-slate-700 outline-none placeholder:text-slate-300 focus:border-slate-300"
        />
      </div>

      {/* Recent Group Activity */}
      {workItems.length > 0 && (
        <div className="space-y-1.5">
          <div className="px-1 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
            {isZh ? '群组动态' : 'Group Activity'}
          </div>
          <div className="space-y-1.5">
            {workItems.slice(0, 6).map((wi) => (
              <div
                key={wi.id}
                className="rounded-xl border border-slate-200/80 bg-white px-2.5 py-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[11px] font-semibold text-slate-800">
                    {wi.title}
                  </span>
                  <span
                    className={`shrink-0 rounded-full px-1.5 py-0 text-[9px] font-semibold ${
                      wi.status === 'working'
                        ? 'bg-sky-50 text-sky-700'
                        : wi.status === 'needs_user'
                          ? 'bg-amber-50 text-amber-700'
                          : wi.status === 'failed'
                            ? 'bg-rose-50 text-rose-700'
                            : 'bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    {wi.status}
                  </span>
                </div>
                {wi.detail && (
                  <div className="mt-0.5 truncate text-[10px] text-slate-400">{wi.detail}</div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Danger Zone */}
      <button
        type="button"
        onClick={() => void onDeleteGroup(group.id)}
        className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-200/70 bg-white py-2 text-[11px] font-semibold text-rose-600 transition hover:bg-rose-50"
      >
        <Trash2 className="h-3.5 w-3.5" />
        <span>{gText.deleteGroup}</span>
      </button>
    </div>
  );
}
