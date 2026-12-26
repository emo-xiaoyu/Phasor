import type { BotMemoryCategory, BotMessage } from '@phasor/protocol';
import {
  AlertTriangle,
  Bot,
  Brain,
  CheckCircle2,
  ClipboardList,
  Play,
  Plus,
  Power,
  Radar,
  Send,
  Settings2,
  Sparkles,
  Square,
  Trash2,
  Workflow,
  X
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import { applePanelSpring } from '../lib/motion';
import { type BotSectionTab, usePhasorStore } from '../store';
import { MarkdownView } from './MarkdownView';

const MEMORY_CATEGORIES: BotMemoryCategory[] = ['preference', 'repo', 'convention', 'routing'];
const BOT_TABS: BotSectionTab[] = ['chat', 'alerts', 'briefings', 'playbooks', 'memories'];

function BotAssistantPanel({ mode }: { mode: 'dock' | 'workspace' }) {
  const {
    botState,
    botDockTab,
    setBotDockTab,
    setShowBotDock,
    settings,
    tasks,
    selectedTaskId,
    selectTask,
    setViewMode,
    setSidebarTab,
    openSettings,
    toggleBot,
    sendBotMessage,
    cancelBotChat,
    clearBotMessages,
    executeBotAction,
    runBotPatrol,
    generateBotBriefing,
    upsertBotMemory,
    deleteBotMemory,
    upsertBotPlaybook,
    deleteBotPlaybook,
    runBotPlaybook
  } = usePhasorStore();
  const { t } = useI18n();

  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [selectedRepo, setSelectedRepo] = useState('');
  const [playbookTopic, setPlaybookTopic] = useState('');
  const [runningPlaybookId, setRunningPlaybookId] = useState<string | null>(null);
  const [showNewPlaybook, setShowNewPlaybook] = useState(false);
  const [pbName, setPbName] = useState('');
  const [pbDesc, setPbDesc] = useState('');
  const [pbStepTitle, setPbStepTitle] = useState('');
  const [pbStepPrompt, setPbStepPrompt] = useState('');
  const [memCategory, setMemCategory] = useState<BotMemoryCategory>('preference');
  const [memContent, setMemContent] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);

  const selectedTask = tasks.find((tk) => tk.id === selectedTaskId);
  const effectiveRepo =
    selectedRepo || selectedTask?.repoPath || settings.projects[0]?.repoPath || '';

  useEffect(() => {
    if (scrollRef.current && botDockTab === 'chat') {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [botState.messages.length, botDockTab]);

  const isEnabled = botState.status.enabled;
  const isWorkspace = mode === 'workspace';
  const alertMessages = botState.messages.filter((m) => m.role === 'alert');
  const briefingMessages = botState.messages.filter((m) => m.role === 'briefing');

  const handleSend = async (textOverride?: string) => {
    const content = (textOverride ?? input).trim();
    if (!content || sending) return;
    if (!textOverride) setInput('');
    setSending(true);
    try {
      await sendBotMessage(content, effectiveRepo || undefined);
    } finally {
      setSending(false);
    }
  };

  const handleCreatePlaybook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pbName.trim() || !pbStepTitle.trim() || !pbStepPrompt.trim()) return;
    await upsertBotPlaybook({
      name: pbName.trim(),
      description: pbDesc.trim(),
      repoPath: effectiveRepo,
      useWorktree: true,
      parallel: true,
      steps: [
        {
          id: `step-${Date.now()}`,
          title: pbStepTitle.trim(),
          prompt: pbStepPrompt.trim(),
          preferredAgentId: null
        }
      ]
    });
    setPbName('');
    setPbDesc('');
    setPbStepTitle('');
    setPbStepPrompt('');
    setShowNewPlaybook(false);
  };

  const handleAddMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!memContent.trim()) return;
    await upsertBotMemory({
      category: memCategory,
      content: memContent.trim(),
      source: 'manual'
    });
    setMemContent('');
  };

  const renderMessage = (msg: BotMessage) => {
    const isUser = msg.role === 'user';
    const isAlert = msg.role === 'alert';
    const isBriefing = msg.role === 'briefing';

    return (
      <div key={msg.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
        <div
          className={`${isWorkspace ? 'max-w-[82%]' : 'max-w-[94%]'} rounded-2xl border px-3.5 py-2.5 text-xs shadow-2xs ${
            isUser
              ? 'border-sky-200 bg-sky-50/90 text-slate-900'
              : isAlert
                ? 'border-amber-200 bg-amber-50/85 text-slate-900'
                : isBriefing
                  ? 'border-emerald-200 bg-emerald-50/75 text-slate-900'
                  : 'border-slate-200/90 bg-white text-slate-800'
          }`}
        >
          <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-400">
            {isAlert && <AlertTriangle className="h-3 w-3 text-amber-600" />}
            {isBriefing && <ClipboardList className="h-3 w-3 text-emerald-600" />}
            <span className="font-semibold text-slate-600">
              {isUser
                ? 'You'
                : isAlert
                  ? t.botDock.roles.alert
                  : isBriefing
                    ? t.botDock.roles.briefing
                    : settings.bot.name || 'Phasor Bot'}
            </span>
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] text-slate-500">
              {t.botDock.sources[msg.source]}
            </span>
            {msg.streaming && (
              <span className="inline-flex h-1.5 w-1.5 animate-pulse rounded-full bg-sky-500" />
            )}
          </div>

          <div className="prose-xs leading-relaxed text-slate-800">
            <MarkdownView content={msg.content || '...'} />
          </div>

          {msg.relatedTaskIds.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {msg.relatedTaskIds.map((tid) => {
                const tk = tasks.find((x) => x.id === tid);
                if (!tk) return null;
                return (
                  <button
                    key={tid}
                    type="button"
                    onClick={() => {
                      void selectTask(tid);
                      setSidebarTab((tk.kind ?? 'task') === 'session' ? 'sessions' : 'tasks');
                      setViewMode('chat');
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 hover:border-sky-300 hover:text-sky-700"
                  >
                    <span className="max-w-[160px] truncate">{tk.title}</span>
                  </button>
                );
              })}
            </div>
          )}

          {msg.actions.length > 0 && (
            <div className="mt-2.5 space-y-1.5 border-t border-slate-200/70 pt-2">
              {msg.actions.map((act) => {
                const done = act.status === 'executed';
                return (
                  <button
                    key={act.id}
                    type="button"
                    disabled={done}
                    onClick={() =>
                      void executeBotAction({
                        messageId: msg.id,
                        actionId: act.id,
                        kind: act.kind,
                        payload: act.payload
                      })
                    }
                    className={`flex w-full items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-left text-[11px] transition ${
                      done
                        ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800'
                        : 'border-sky-200 bg-sky-50/70 text-sky-900 hover:bg-sky-100/80'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold">{act.label}</div>
                      {(act.resultText || act.description) && (
                        <div className="truncate text-[10px] text-slate-500">
                          {act.resultText || act.description}
                        </div>
                      )}
                    </div>
                    {done ? (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-700">
                        <CheckCircle2 className="h-3 w-3" />
                        {t.botDock.executedBadge}
                      </span>
                    ) : (
                      <Play className="h-3.5 w-3.5 shrink-0 text-sky-600" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  };

  const outerClass = isWorkspace
    ? 'flex flex-1 flex-col overflow-hidden bg-[var(--surface-bg)]'
    : 'apple-glass-panel flex h-full w-full flex-col overflow-hidden rounded-2xl';

  const contentWrapClass = isWorkspace ? 'mx-auto w-full max-w-4xl' : 'w-full';

  return (
    <div className={outerClass}>
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 bg-white/90 px-4 py-2.5 backdrop-blur-md">
        <div className="flex min-w-0 items-center gap-2.5">
          <div
            className={`relative flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${
              isEnabled
                ? 'border-emerald-200 bg-emerald-50 text-emerald-600'
                : 'border-slate-200 bg-slate-100 text-slate-400'
            }`}
          >
            <Bot className="h-4 w-4" />
            {isEnabled && (
              <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 animate-pulse rounded-full border-2 border-white bg-emerald-500" />
            )}
          </div>
          <div className="min-w-0">
            <div className="truncate text-xs font-bold text-slate-900">
              {settings.bot.name || t.botDock.title}
            </div>
            <div className="truncate text-[10px] text-slate-500">
              {isEnabled ? t.botDock.subtitleOn : t.botDock.subtitleOff}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => void toggleBot(!isEnabled)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
              isEnabled
                ? 'border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                : 'border-sky-300 bg-sky-600 text-white hover:bg-sky-700'
            }`}
          >
            <Power className="h-3 w-3" />
            <span>{isEnabled ? t.botDock.disableBtn : t.botDock.enableBtn}</span>
          </button>
          <button
            type="button"
            onClick={() => openSettings('bot')}
            title={t.botDock.settingsBtn}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 hover:text-slate-900"
          >
            <Settings2 className="h-3.5 w-3.5" />
          </button>
          {!isWorkspace && (
            <button
              type="button"
              onClick={() => setShowBotDock(false)}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-800"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Sub-Tabs & Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-white px-4 py-1.5 text-[11px]">
        <div className="flex items-center gap-1 overflow-x-auto rounded-xl bg-slate-100/80 p-0.5">
          {BOT_TABS.map((tab) => {
            const active = botDockTab === tab;
            const badge =
              tab === 'alerts' && alertMessages.length > 0
                ? alertMessages.length
                : tab === 'briefings' && briefingMessages.length > 0
                  ? briefingMessages.length
                  : tab === 'memories' && botState.memories.length > 0
                    ? botState.memories.length
                    : 0;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setBotDockTab(tab)}
                className={`shrink-0 rounded-lg px-2.5 py-1 font-medium transition ${
                  active
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {t.botDock.tabs[tab]}
                {badge > 0 && <span className="ml-1 text-[9px] text-slate-400">{badge}</span>}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setBotDockTab('briefings');
              void generateBotBriefing();
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-medium text-slate-700 hover:border-sky-300 hover:text-sky-700"
          >
            <ClipboardList className="h-3 w-3 text-emerald-600" />
            {t.botDock.briefingBtn}
          </button>
          <button
            type="button"
            onClick={() => void runBotPatrol()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-medium text-slate-700 hover:border-sky-300 hover:text-sky-700"
          >
            <Radar className="h-3 w-3 text-sky-600" />
            {t.botDock.patrolBtn}
          </button>
          {botDockTab === 'chat' && botState.messages.length > 0 && (
            <button
              type="button"
              onClick={() => void clearBotMessages()}
              title={t.botDock.clearBtn}
              className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      {botDockTab === 'chat' && (
        <>
          <div ref={scrollRef} className="flex-1 overflow-y-auto bg-slate-50/40 p-4">
            <div className={`${contentWrapClass} space-y-3`}>
              {botState.messages.length === 0 ? (
                <div className="space-y-3 rounded-2xl border border-dashed border-slate-200 bg-white/80 p-5 text-center">
                  <Sparkles className="mx-auto h-6 w-6 text-sky-500" />
                  <div>
                    <div className="text-xs font-bold text-slate-900">{t.botDock.emptyTitle}</div>
                    <div className="mt-1 text-[11px] text-slate-500">{t.botDock.emptyDesc}</div>
                  </div>
                  <div className="space-y-1.5 pt-1 text-left">
                    {t.botDock.quickPrompts.map((qp) => (
                      <button
                        key={qp}
                        type="button"
                        onClick={() => void handleSend(qp)}
                        className="block w-full rounded-xl border border-slate-200/90 bg-slate-50/70 px-3 py-2 text-[11px] text-slate-700 transition hover:border-sky-300 hover:bg-sky-50/60"
                      >
                        {qp}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                botState.messages.map(renderMessage)
              )}
            </div>
          </div>

          <div className="border-t border-slate-200/80 bg-white p-3">
            <div className={contentWrapClass}>
              {settings.projects.length > 0 && (
                <div className="mb-1.5 flex items-center gap-1.5 text-[10px] text-slate-500">
                  <span>{t.botDock.repoTargetLabel}:</span>
                  <select
                    value={selectedRepo}
                    onChange={(e) => setSelectedRepo(e.target.value)}
                    className="max-w-[280px] truncate rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-700 outline-none"
                  >
                    <option value="">
                      {selectedTask?.repoPath || settings.projects[0]?.repoPath || 'Auto'}
                    </option>
                    {settings.projects.map((p) => (
                      <option key={p.id} value={p.repoPath}>
                        {p.name} ({p.repoPath})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex items-end gap-2">
                <textarea
                  rows={2}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (
                      e.key === 'Enter' &&
                      !e.shiftKey &&
                      !e.nativeEvent.isComposing &&
                      e.keyCode !== 229
                    ) {
                      e.preventDefault();
                      void handleSend();
                    }
                  }}
                  placeholder={t.botDock.inputPlaceholder}
                  className="flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-sky-400 focus:bg-white"
                />
                {botState.status.busy ? (
                  <button
                    type="button"
                    onClick={() => void cancelBotChat()}
                    className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl bg-rose-600 px-3 text-xs font-semibold text-white hover:bg-rose-700"
                  >
                    <Square className="h-3 w-3" />
                    {t.botDock.stopBtn}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!input.trim() || sending}
                    onClick={() => void handleSend()}
                    className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl bg-slate-900 px-3.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-40"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {t.botDock.sendBtn}
                  </button>
                )}
              </div>
            </div>
          </div>
        </>
      )}

      {botDockTab === 'alerts' && (
        <div className="flex-1 overflow-y-auto bg-slate-50/40 p-4">
          <div className={`${contentWrapClass} space-y-3`}>
            {alertMessages.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-white/80 p-6 text-center text-xs text-slate-500">
                <AlertTriangle className="mx-auto mb-2 h-6 w-6 text-amber-400" />
                <p>{t.botDock.noAlerts}</p>
                <button
                  type="button"
                  onClick={() => void runBotPatrol()}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800"
                >
                  <Radar className="h-3.5 w-3.5" />
                  {t.botDock.patrolBtn}
                </button>
              </div>
            ) : (
              alertMessages.map(renderMessage)
            )}
          </div>
        </div>
      )}

      {botDockTab === 'briefings' && (
        <div className="flex-1 overflow-y-auto bg-slate-50/40 p-4">
          <div className={`${contentWrapClass} space-y-3`}>
            {briefingMessages.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-white/80 p-6 text-center text-xs text-slate-500">
                <ClipboardList className="mx-auto mb-2 h-6 w-6 text-emerald-500" />
                <p>{t.botDock.noBriefings}</p>
                <button
                  type="button"
                  onClick={() => void generateBotBriefing()}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800"
                >
                  <ClipboardList className="h-3.5 w-3.5" />
                  {t.botDock.briefingBtn}
                </button>
              </div>
            ) : (
              briefingMessages.map(renderMessage)
            )}
          </div>
        </div>
      )}

      {botDockTab === 'playbooks' && (
        <div className="flex-1 overflow-y-auto bg-slate-50/40 p-4 text-xs">
          <div className={`${contentWrapClass} space-y-3`}>
            <div className="flex items-center gap-2">
              <input
                value={playbookTopic}
                onChange={(e) => setPlaybookTopic(e.target.value)}
                placeholder={t.botDock.playbookTopicPlaceholder}
                className="flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] outline-none focus:border-sky-400"
              />
              <button
                type="button"
                onClick={() => setShowNewPlaybook(!showNewPlaybook)}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:border-sky-300"
              >
                <Plus className="h-3.5 w-3.5" />
                {t.botDock.newPlaybookTitle.slice(0, 4)}
              </button>
            </div>

            {showNewPlaybook && (
              <form
                onSubmit={handleCreatePlaybook}
                className="space-y-2 rounded-2xl border border-sky-200 bg-white p-3 shadow-2xs"
              >
                <div className="font-semibold text-slate-900">{t.botDock.newPlaybookTitle}</div>
                <input
                  value={pbName}
                  onChange={(e) => setPbName(e.target.value)}
                  placeholder={t.botDock.pbNamePlaceholder}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] outline-none"
                  required
                />
                <input
                  value={pbDesc}
                  onChange={(e) => setPbDesc(e.target.value)}
                  placeholder={t.botDock.pbDescPlaceholder}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] outline-none"
                />
                <input
                  value={pbStepTitle}
                  onChange={(e) => setPbStepTitle(e.target.value)}
                  placeholder={t.botDock.pbStepTitlePlaceholder}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] outline-none"
                  required
                />
                <textarea
                  rows={2}
                  value={pbStepPrompt}
                  onChange={(e) => setPbStepPrompt(e.target.value)}
                  placeholder={t.botDock.pbStepPromptPlaceholder}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] outline-none"
                  required
                />
                <button
                  type="submit"
                  className="w-full rounded-xl bg-slate-900 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800"
                >
                  {t.botDock.savePlaybookBtn}
                </button>
              </form>
            )}

            {botState.playbooks.map((pb) => (
              <div
                key={pb.id}
                className="space-y-2 rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <Workflow className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
                    <div>
                      <div className="font-semibold text-slate-900">{pb.name}</div>
                      {pb.description && (
                        <div className="mt-0.5 text-[11px] text-slate-500">{pb.description}</div>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void deleteBotPlaybook(pb.id)}
                    className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="flex flex-wrap gap-1">
                  {pb.steps.map((s) => (
                    <span
                      key={s.id}
                      className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] text-slate-600"
                    >
                      {s.title}
                    </span>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={runningPlaybookId === pb.id}
                  onClick={async () => {
                    setRunningPlaybookId(pb.id);
                    try {
                      await runBotPlaybook(
                        pb.id,
                        playbookTopic || undefined,
                        effectiveRepo || undefined
                      );
                      setBotDockTab('chat');
                    } finally {
                      setRunningPlaybookId(null);
                    }
                  }}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-sky-600 py-1.5 text-[11px] font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
                >
                  <Play className="h-3 w-3" />
                  {t.botDock.runPlaybookBtn}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {botDockTab === 'memories' && (
        <div className="flex-1 overflow-y-auto bg-slate-50/40 p-4 text-xs">
          <div className={`${contentWrapClass} space-y-3`}>
            <form
              onSubmit={handleAddMemory}
              className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs"
            >
              <div className="flex flex-wrap gap-1">
                {MEMORY_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setMemCategory(cat)}
                    className={`rounded-lg border px-2 py-0.5 text-[10px] font-medium transition ${
                      memCategory === cat
                        ? 'border-sky-300 bg-sky-50 text-sky-800'
                        : 'border-slate-200 bg-slate-50 text-slate-500'
                    }`}
                  >
                    {t.botDock.memoryCategories[cat]}
                  </button>
                ))}
              </div>
              <div className="flex gap-1.5">
                <input
                  value={memContent}
                  onChange={(e) => setMemContent(e.target.value)}
                  placeholder={t.botDock.newMemoryPlaceholder}
                  className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] outline-none focus:border-sky-400 focus:bg-white"
                  required
                />
                <button
                  type="submit"
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800"
                >
                  <Plus className="h-3 w-3" />
                  {t.botDock.addMemoryBtn}
                </button>
              </div>
            </form>

            <div className="space-y-2">
              {botState.memories.map((mem) => (
                <div
                  key={mem.id}
                  className="flex items-start justify-between gap-2 rounded-xl border border-slate-200/80 bg-white p-3 shadow-2xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex items-center gap-1.5 text-[10px]">
                      <Brain className="h-3 w-3 text-violet-600" />
                      <span className="rounded bg-violet-50 px-1.5 py-0.5 font-medium text-violet-700">
                        {t.botDock.memoryCategories[mem.category]}
                      </span>
                      <span className="text-slate-400">
                        {mem.source === 'learned' ? t.botDock.learnedBadge : t.botDock.manualBadge}
                      </span>
                    </div>
                    <div className="text-[11px] leading-relaxed text-slate-800">{mem.content}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void deleteBotMemory(mem.id)}
                    className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function BotAssistantDock() {
  const showBotDock = usePhasorStore((s) => s.showBotDock);
  const sidebarTab = usePhasorStore((s) => s.sidebarTab);
  const viewMode = usePhasorStore((s) => s.viewMode);

  const visible = showBotDock && !(sidebarTab === 'bot' && viewMode === 'chat');

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="bot-assistant-dock"
          initial={{ opacity: 0, x: 20, scale: 0.982 }}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          exit={{
            opacity: 0,
            x: 16,
            scale: 0.986,
            transition: { duration: 0.13, ease: [0.32, 0, 0.67, 0] }
          }}
          transition={applePanelSpring}
          style={{ transformOrigin: 'bottom right' }}
          className="fixed inset-0 z-40 flex w-full bg-white md:top-14 md:right-3 md:bottom-10 md:left-auto md:w-[445px] md:max-w-[calc(100vw-24px)] md:bg-transparent"
        >
          <BotAssistantPanel mode="dock" />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function BotWorkspaceView() {
  return <BotAssistantPanel mode="workspace" />;
}
