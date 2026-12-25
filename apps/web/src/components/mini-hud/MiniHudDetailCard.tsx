import type {
  ApprovalRequest,
  MiniHudArtStyle,
  MiniHudFormFactor,
  MiniHudIdleDisplay,
  MiniHudSettings,
  MiniHudSkin,
  ResolveApprovalInput,
  ResolveUserQuestionInput,
  UserQuestionRequest
} from '@phasor/protocol';
import {
  ArrowUpRight,
  Check,
  CheckCheck,
  GitMerge,
  GripHorizontal,
  Layers,
  MessageCircle,
  Plus,
  Send,
  Settings2,
  ShieldAlert,
  SlidersHorizontal,
  Square,
  X
} from 'lucide-react';
import { type PointerEvent as ReactPointerEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../../i18n';
import { LivingAgentBot } from './LivingAgentBot';
import {
  getLivingBotSpec,
  MINI_HUD_FORM_CATALOG,
  type MiniHudAgentSnapshot,
  type MiniHudCollabScene,
  type MiniHudSessionItem
} from './living-bot-meta';
import { MultiAgentCollabTheater } from './MultiAgentCollabTheater';

export type MiniHudPanelTab = 'agent' | 'sessions' | 'quotas';

export interface MiniHudDetailCardProps {
  activeTab: MiniHudPanelTab;
  closing?: boolean;
  onChangeTab: (tab: MiniHudPanelTab) => void;
  snapshot: MiniHudAgentSnapshot | null;
  snapshots: MiniHudAgentSnapshot[];
  allSessions: MiniHudSessionItem[];
  pendingApprovals: ApprovalRequest[];
  pendingQuestions: UserQuestionRequest[];
  settings: MiniHudSettings;
  collabScene: MiniHudCollabScene;
  activeRoom?: { id: string; name: string } | null;
  dark: boolean;
  onClose: () => void;
  onOpenTask: (taskId: string | null) => void;
  onOpenRoom?: (roomId: string) => void;
  onOpenSettings: () => void;
  onResolveApproval?: (approvalId: string, decision: ResolveApprovalInput['decision']) => Promise<void>;
  onResolveQuestion?: (questionId: string, payload: ResolveUserQuestionInput) => Promise<void>;
  onSelectAgent: (agentId: string) => void;
  onQuickSend?: (taskId: string, agentId: string, prompt: string) => Promise<void>;
  onCreateQuickSession?: (agentId: string, prompt?: string) => Promise<string | null>;
  onSendRoomMessage?: (roomId: string, message: string) => Promise<void>;
  onMergeSubTopic?: (subTaskId: string) => Promise<void>;
  onCancelRun?: (runId: string) => Promise<void>;
  onPatchSettings?: (patch: Partial<MiniHudSettings>) => void;
  onInputFocusChange?: (focused: boolean) => void;
  onDragHandlePointerDown?: (e: ReactPointerEvent<HTMLElement>) => void;
}

function formatRelativeShort(iso: string, isZh: boolean): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return isZh ? '刚刚' : 'now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  return `${Math.floor(diffHr / 24)}d`;
}

export function MiniHudDetailCard({
  activeTab,
  closing = false,
  onChangeTab,
  snapshot,
  snapshots,
  allSessions,
  pendingApprovals,
  pendingQuestions,
  settings,
  collabScene,
  activeRoom,
  dark,
  onClose,
  onOpenTask,
  onOpenRoom,
  onOpenSettings,
  onResolveApproval,
  onResolveQuestion,
  onSelectAgent,
  onQuickSend,
  onCreateQuickSession,
  onSendRoomMessage,
  onMergeSubTopic,
  onCancelRun,
  onPatchSettings,
  onInputFocusChange,
  onDragHandlePointerDown
}: MiniHudDetailCardProps) {
  const { locale, t } = useI18n();
  const isZh = locale === 'zh';

  const currentSnap = snapshot ?? snapshots[0] ?? null;
  const [poked, setPoked] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [customReply, setCustomReply] = useState('');
  const [promptDraft, setPromptDraft] = useState('');
  const [sendingPrompt, setSendingPrompt] = useState(false);
  const [sendNotice, setSendNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [peekedSessionId, setPeekedSessionId] = useState<string | null>(null);
  const [creatingNewSession, setCreatingNewSession] = useState(false);
  const [chimeIntoRoom, setChimeIntoRoom] = useState(false);
  const [mergedSubMap, setMergedSubMap] = useState<Record<string, boolean>>({});
  const [sessionFilter, setSessionFilter] = useState<'all' | 'running' | 'approvals'>('all');
  const promptInputRef = useRef<HTMLInputElement>(null);
  const replyInputRef = useRef<HTMLInputElement>(null);
  const composingRef = useRef(false);

  const ensureWindowActiveOnce = () => {
    onInputFocusChange?.(true);
  };

  // Build parent -> child sub-topic map across ALL tasks
  const childrenByParent = useMemo(() => {
    const map = new Map<string, MiniHudSessionItem[]>();
    for (const s of allSessions) {
      if (!s.parentTaskId) continue;
      const list = map.get(s.parentTaskId) ?? [];
      list.push(s);
      map.set(s.parentTaskId, list);
    }
    return map;
  }, [allSessions]);

  // Top-level sessions for current agent (hide child sub-topics whose parent is already in this agent's list)
  const agentRootSessions = useMemo(() => {
    if (!currentSnap) return [];
    const ownIds = new Set(currentSnap.sessions.map((s) => s.taskId));
    return currentSnap.sessions.filter(
      (s) => !s.parentTaskId || !ownIds.has(s.parentTaskId)
    );
  }, [currentSnap]);

  // Sync selected session when switching between agents
  useEffect(() => {
    if (!currentSnap) {
      setSelectedSessionId(null);
      setPeekedSessionId(null);
      return;
    }
    const stillValid = currentSnap.sessions.some((s) => s.taskId === selectedSessionId);
    if (!stillValid) {
      const firstId = agentRootSessions[0]?.taskId ?? currentSnap.sessions[0]?.taskId ?? null;
      setSelectedSessionId(firstId);
      setPeekedSessionId(null);
      setCreatingNewSession(false);
    }
  }, [currentSnap, agentRootSessions, selectedSessionId]);

  // Auto-enable room chime-in when chatroom is actively speaking and user opens panel
  useEffect(() => {
    if (!activeRoom) {
      setChimeIntoRoom(false);
    }
  }, [activeRoom]);

  const effectiveMood = poked ? 'playful' : (currentSnap?.mood ?? 'idle');
  const actionLabel = currentSnap
    ? isZh
      ? currentSnap.spec.actionsZh[effectiveMood]
      : currentSnap.spec.actionsEn[effectiveMood]
    : '';

  const triggerPoke = () => {
    setPoked(true);
    window.setTimeout(() => setPoked(false), 2400);
  };

  const handleApproval = async (approvalId: string, decision: ResolveApprovalInput['decision']) => {
    if (!onResolveApproval || busyAction) return;
    setBusyAction(true);
    try {
      await onResolveApproval(approvalId, decision);
    } finally {
      setBusyAction(false);
    }
  };

  const handleQuestionAnswer = async (question: UserQuestionRequest, value: string) => {
    if (!onResolveQuestion || busyAction) return;
    const firstQ = question.questions[0];
    if (!firstQ) return;
    const qKey = firstQ.id || firstQ.question;
    setBusyAction(true);
    try {
      await onResolveQuestion(question.id, {
        answers: { [qKey]: [value] },
        cancelled: false
      });
      setCustomReply('');
    } finally {
      setBusyAction(false);
    }
  };

  const handleStopRun = async (runId: string) => {
    if (!onCancelRun || busyAction) return;
    setBusyAction(true);
    try {
      await onCancelRun(runId);
    } finally {
      setBusyAction(false);
    }
  };

  const handleMergeChild = async (subTaskId: string) => {
    if (!onMergeSubTopic || busyAction || mergedSubMap[subTaskId]) return;
    setBusyAction(true);
    try {
      await onMergeSubTopic(subTaskId);
      setMergedSubMap((prev) => ({ ...prev, [subTaskId]: true }));
    } finally {
      setBusyAction(false);
    }
  };

  const selectedSession = useMemo(() => {
    if (!currentSnap || creatingNewSession) return null;
    return (
      currentSnap.sessions.find((s) => s.taskId === selectedSessionId) ??
      agentRootSessions[0] ??
      currentSnap.sessions[0] ??
      null
    );
  }, [currentSnap, agentRootSessions, selectedSessionId, creatingNewSession]);

  const handleQuickSubmit = async () => {
    if (!promptDraft.trim() || sendingPrompt) return;
    const text = promptDraft.trim();
    setSendingPrompt(true);
    setSendNotice(null);
    try {
      if (chimeIntoRoom && activeRoom && onSendRoomMessage) {
        await onSendRoomMessage(activeRoom.id, text);
        setPromptDraft('');
        setSendNotice({ ok: true, text: t.miniHud.chimeSentSuccess });
      } else if (currentSnap && selectedSession && onQuickSend) {
        await onQuickSend(selectedSession.taskId, currentSnap.agentId, text);
        setPromptDraft('');
        setSendNotice({ ok: true, text: t.miniHud.sentSuccess });
      } else if (currentSnap && onCreateQuickSession) {
        const createdId = await onCreateQuickSession(currentSnap.agentId, text);
        if (createdId) {
          setSelectedSessionId(createdId);
          setCreatingNewSession(false);
        }
        setPromptDraft('');
        setSendNotice({ ok: true, text: t.miniHud.sentSuccess });
      }
      window.setTimeout(() => setSendNotice(null), 2200);
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.miniHud.sendFailed;
      setSendNotice({ ok: false, text: msg || t.miniHud.sendFailed });
    } finally {
      setSendingPrompt(false);
    }
  };

  const handleCreateBlankSession = async () => {
    if (!currentSnap || !onCreateQuickSession || busyAction) return;
    setBusyAction(true);
    try {
      const createdId = await onCreateQuickSession(currentSnap.agentId);
      if (createdId) {
        setSelectedSessionId(createdId);
        setCreatingNewSession(false);
      }
    } finally {
      setBusyAction(false);
    }
  };

  const runningTotal = useMemo(
    () => allSessions.filter((s) => s.status === 'running').length,
    [allSessions]
  );
  const approvalTotal = pendingApprovals.length + pendingQuestions.length;

  const filteredGlobalSessions = useMemo(() => {
    if (sessionFilter === 'running') return allSessions.filter((s) => s.status === 'running');
    if (sessionFilter === 'approvals') {
      return allSessions.filter((s) => s.hasPendingApproval || s.hasPendingQuestion);
    }
    return allSessions;
  }, [allSessions, sessionFilter]);

  const isHorizontalDock = settings.edge === 'top' || settings.edge === 'bottom';
  const maxHeightCls = isHorizontalDock ? 'max-h-[348px]' : 'max-h-[416px]';
  const cardBg = dark
    ? 'bg-[#121622]/96 border-white/14 text-slate-100 shadow-[0_18px_46px_rgba(0,0,0,0.52),inset_0_1px_0_rgba(255,255,255,0.08)]'
    : 'bg-white/97 border-slate-200/95 text-slate-900 shadow-[0_14px_40px_rgba(15,23,42,0.13),inset_0_1px_0_rgba(255,255,255,0.95)]';
  const muted = dark ? 'text-slate-400' : 'text-slate-500';
  const subSurface = dark ? 'bg-white/[0.045] border-white/10' : 'bg-slate-50/85 border-slate-200/75';
  const dividerCls = dark ? 'border-white/10' : 'border-slate-200/75';
  const auraAccent = currentSnap?.spec.accent ?? '#38BDF8';

  const statusDot = (item: MiniHudSessionItem) => {
    if (item.hasPendingApproval || item.hasPendingQuestion) {
      return <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500 animate-pulse" />;
    }
    if (item.status === 'running') {
      return <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-sky-500 animate-pulse" />;
    }
    if (item.status === 'review') {
      return <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-violet-400" />;
    }
    if (item.status === 'done') {
      return <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />;
    }
    if (item.status === 'failed') {
      return <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500" />;
    }
    return <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dark ? 'bg-slate-600' : 'bg-slate-300'}`} />;
  };

  const renderApprovalCard = (approval: ApprovalRequest) => (
    <div key={approval.id} className="rounded-xl border border-amber-400/35 bg-amber-500/10 p-2">
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex min-w-0 items-center gap-1.5 text-[11.5px] font-semibold text-amber-600 dark:text-amber-400">
          <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{approval.title || approval.toolName}</span>
        </div>
        <button
          type="button"
          onClick={() => onOpenTask(approval.taskId)}
          title={t.miniHud.jumpToTask}
          className="shrink-0 rounded-md p-0.5 text-amber-600/80 transition hover:bg-amber-500/15"
        >
          <ArrowUpRight className="h-3 w-3" />
        </button>
      </div>
      {approval.description && (
        <p className={`mt-0.5 line-clamp-1 font-mono text-[10.5px] ${muted}`}>
          {approval.description}
        </p>
      )}
      <div className="mt-1.5 flex items-center gap-1">
        <button
          type="button"
          disabled={busyAction}
          onClick={() => void handleApproval(approval.id, 'allow_once')}
          className={`inline-flex flex-1 items-center justify-center gap-1 rounded-lg border px-2 py-1 text-[10.5px] font-medium transition disabled:opacity-50 ${
            dark
              ? 'border-emerald-400/35 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
              : 'border-emerald-200/90 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
          }`}
        >
          <Check className="h-3 w-3" />
          {t.miniHud.allowOnce}
        </button>
        <button
          type="button"
          disabled={busyAction}
          onClick={() => void handleApproval(approval.id, 'allow_always')}
          className="inline-flex items-center justify-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[10.5px] font-medium text-emerald-600 transition hover:bg-emerald-500/20 disabled:opacity-50"
        >
          <CheckCheck className="h-3 w-3" />
          {t.miniHud.allowAlways}
        </button>
        <button
          type="button"
          disabled={busyAction}
          onClick={() => void handleApproval(approval.id, 'reject_once')}
          className="inline-flex items-center justify-center rounded-lg border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-[10.5px] font-medium text-rose-500 transition hover:bg-rose-500/20 disabled:opacity-50"
        >
          {t.miniHud.deny}
        </button>
      </div>
    </div>
  );

  const renderQuestionCard = (question: UserQuestionRequest) => {
    const firstQ = question.questions[0];
    if (!firstQ) return null;
    return (
      <div key={question.id} className="rounded-xl border border-sky-400/35 bg-sky-500/10 p-2">
        <div className="flex items-start justify-between gap-1.5">
          <div className="line-clamp-2 text-[11.5px] font-semibold text-sky-700 dark:text-sky-300">
            {firstQ.question}
          </div>
          <button
            type="button"
            onClick={() => onOpenTask(question.taskId)}
            className="shrink-0 rounded-md p-0.5 text-sky-600/80 transition hover:bg-sky-500/15"
          >
            <ArrowUpRight className="h-3 w-3" />
          </button>
        </div>
        {firstQ.options.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1">
            {firstQ.options.slice(0, 3).map((opt) => (
              <button
                key={opt.label}
                type="button"
                disabled={busyAction}
                onClick={() => void handleQuestionAnswer(question, opt.label)}
                className={`rounded-lg border px-2 py-0.5 text-[10.5px] font-medium transition ${
                  dark
                    ? 'border-white/15 bg-white/10 text-white hover:bg-sky-500/25'
                    : 'border-sky-200 bg-white text-slate-800 hover:bg-sky-50'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}
        <form
          className="mt-1.5 flex items-center gap-1"
          onSubmit={(e) => {
            e.preventDefault();
            if (customReply.trim()) void handleQuestionAnswer(question, customReply.trim());
          }}
        >
          <input
            ref={replyInputRef}
            value={customReply}
            onMouseDown={ensureWindowActiveOnce}
            onCompositionStart={() => {
              composingRef.current = true;
            }}
            onCompositionEnd={() => {
              composingRef.current = false;
            }}
            onChange={(e) => setCustomReply(e.target.value)}
            placeholder={t.miniHud.quickReplyPlaceholder}
            className={`min-w-0 flex-1 rounded-lg border px-2 py-1 text-[11px] outline-none ${
              dark
                ? 'border-white/15 bg-black/30 text-white placeholder:text-slate-500'
                : 'border-slate-200 bg-white text-slate-900 placeholder:text-slate-400'
            }`}
          />
          <button
            type="submit"
            disabled={busyAction || !customReply.trim()}
            className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border transition disabled:opacity-40 ${
              dark
                ? 'border-sky-400/35 bg-sky-500/20 text-sky-200 hover:bg-sky-500/30'
                : 'border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100'
            }`}
          >
            <Send className="h-3 w-3" />
          </button>
        </form>
      </div>
    );
  };

  const iconBtnCls = (active = false) =>
    `relative inline-flex h-7 w-7 items-center justify-center rounded-lg border transition ${
      active
        ? dark
          ? 'border-sky-400/35 bg-sky-500/18 text-sky-200'
          : 'border-sky-200/95 bg-sky-50 text-sky-700'
        : dark
          ? 'border-transparent text-slate-400 hover:bg-white/10 hover:text-white'
          : 'border-transparent text-slate-400 hover:bg-slate-100 hover:text-slate-700'
    }`;

  const quickPlaceholder =
    chimeIntoRoom && activeRoom
      ? isZh
        ? `往「${activeRoom.name.slice(0, 12)}」插句话…`
        : `Chime into "${activeRoom.name.slice(0, 14)}"…`
      : selectedSession
        ? isZh
          ? `追问「${selectedSession.title.slice(0, 13)}」...`
          : `Reply to "${selectedSession.title.slice(0, 15)}"...`
        : currentSnap
          ? isZh
            ? `发给 ${currentSnap.spec.name} 新建会话...`
            : `New chat with ${currentSnap.spec.name}...`
          : t.miniHud.quickSendPlaceholder;

  // Magnetic porcelain pointer caret aligned toward the docked HUD
  const caretPosCls =
    settings.edge === 'right'
      ? '-right-1.5 top-1/2 -translate-y-1/2 border-t border-r'
      : settings.edge === 'left'
        ? '-left-1.5 top-1/2 -translate-y-1/2 border-b border-l'
        : settings.edge === 'top'
          ? '-top-1.5 left-1/2 -translate-x-1/2 border-t border-l'
          : '-bottom-1.5 left-1/2 -translate-x-1/2 border-b border-r';

  return (
    <div
      data-hud-interactive="true"
      data-state={closing ? 'closing' : 'open'}
      data-edge={settings.edge}
      className="phb-spring-panel relative shrink-0"
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute z-10 h-3 w-3 rotate-45 ${caretPosCls} ${
          dark ? 'border-white/14 bg-[#121622]' : 'border-slate-200/95 bg-white'
        }`}
      />

      <div
        className={`relative flex w-[294px] flex-col overflow-hidden rounded-2xl border backdrop-blur-2xl ${maxHeightCls} ${cardBg}`}
      >
        {/* Smooth Brand Aura Hairline */}
        <div
          className="h-[2.5px] w-full shrink-0 transition-all duration-300"
          style={{
            background: `linear-gradient(90deg, transparent, ${auraAccent}, transparent)`
          }}
        />

        {/* Ultra-Clean Single Header */}
        <div className={`flex items-center justify-between gap-1.5 border-b px-2.5 py-2 ${dividerCls}`}>
          <div className="flex min-w-0 items-center gap-1.5">
            {onDragHandlePointerDown && (
              <div
                onPointerDown={onDragHandlePointerDown}
                title={t.miniHud.dragHint}
                className={`cursor-grab rounded p-0.5 active:cursor-grabbing ${
                  dark ? 'text-slate-500 hover:text-slate-300' : 'text-slate-300 hover:text-slate-500'
                }`}
              >
                <GripHorizontal className="h-3.5 w-3.5" />
              </div>
            )}

            {activeTab === 'agent' && currentSnap ? (
              <div className="flex min-w-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={triggerPoke}
                  title={t.miniHud.pokeHint}
                  className="shrink-0 cursor-pointer rounded-lg transition-transform hover:scale-105 active:scale-95"
                >
                  <LivingAgentBot
                    agentId={currentSnap.agentId}
                    mood={effectiveMood}
                    artStyle={settings.artStyle}
                    dark={dark}
                    size={28}
                    deepseekPersona={settings.deepseekPersona}
                    customSvg={currentSnap.customSvg}
                    accentColor={currentSnap.spec.accent}
                  />
                </button>
                <div className="min-w-0">
                  <div className="flex items-center gap-1">
                    <span className="truncate text-xs font-semibold">{currentSnap.spec.name}</span>
                    {currentSnap.quotaPercentUsed !== null && settings.quotaStyle !== 'hidden' && (
                      <span
                        title={
                          currentSnap.quotaSecondaryPercentUsed !== null
                            ? `${t.miniHud.quota5h} ${100 - currentSnap.quotaPercentUsed}% · ${t.miniHud.quotaWeekly} ${100 - currentSnap.quotaSecondaryPercentUsed}%`
                            : `${t.miniHud.quota5h} ${100 - currentSnap.quotaPercentUsed}%`
                        }
                        className={`shrink-0 rounded-full px-1.5 py-0.2 font-mono text-[9.5px] font-medium ${
                          dark ? 'bg-white/8 text-slate-300' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {100 - currentSnap.quotaPercentUsed}%
                      </span>
                    )}
                  </div>
                  <div className={`truncate text-[10px] ${muted}`}>{actionLabel}</div>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onChangeTab('agent')}
                className="truncate px-1 text-xs font-semibold hover:opacity-80"
              >
                {activeTab === 'sessions' ? t.miniHud.tabAllSessions : t.miniHud.tabQuotas}
              </button>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={() => onChangeTab(activeTab === 'sessions' ? 'agent' : 'sessions')}
              title={t.miniHud.tabAllSessions}
              className={iconBtnCls(activeTab === 'sessions')}
            >
              <Layers className="h-3.5 w-3.5" />
              {(approvalTotal > 0 || runningTotal > 0) && (
                <span
                  className={`absolute top-1 right-1 h-1.5 w-1.5 rounded-full ${
                    approvalTotal > 0 ? 'bg-amber-500 animate-pulse' : 'bg-sky-500 animate-pulse'
                  }`}
                />
              )}
            </button>
            <button
              type="button"
              onClick={() => onChangeTab(activeTab === 'quotas' ? 'agent' : 'quotas')}
              title={t.miniHud.quickSwitchTitle}
              className={iconBtnCls(activeTab === 'quotas')}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onOpenTask(selectedSession?.taskId ?? null)}
              title={t.miniHud.openPhasor}
              className={iconBtnCls(false)}
            >
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className={iconBtnCls(false)}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* VIEW 1: Streamlined Agent & Accordion Peek Session Tree */}
        {activeTab === 'agent' && currentSnap && (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-2.5 py-2">
              {currentSnap.pendingApproval && renderApprovalCard(currentSnap.pendingApproval)}
              {!currentSnap.pendingApproval &&
                currentSnap.pendingQuestion &&
                renderQuestionCard(currentSnap.pendingQuestion)}

              <div>
                <div className="mb-1 flex items-center justify-between px-1">
                  <span className={`text-[10.5px] font-medium ${muted}`}>
                    {t.miniHud.sessionListTitle} ({agentRootSessions.length})
                  </span>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleCreateBlankSession()}
                    className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10.5px] font-medium transition ${
                      dark ? 'text-sky-300 hover:bg-white/8' : 'text-sky-600 hover:bg-sky-50'
                    }`}
                  >
                    <Plus className="h-3 w-3" />
                    <span>{t.miniHud.newSessionBtn}</span>
                  </button>
                </div>

                {agentRootSessions.length === 0 ? (
                  <div className={`rounded-xl border border-dashed px-3 py-3 text-center text-[11px] ${subSurface} ${muted}`}>
                    {t.miniHud.noSessionsForAgent}
                  </div>
                ) : (
                  <div className="space-y-0.5">
                    {agentRootSessions.slice(0, 10).map((session, idx) => {
                      const isPicked = selectedSession?.taskId === session.taskId;
                      const isPeeked = peekedSessionId === session.taskId;
                      const childTopics = childrenByParent.get(session.taskId) ?? [];

                      return (
                        <div
                          key={session.taskId}
                          style={{ animationDelay: `${idx * 32}ms` }}
                          className={`phb-row-cascade rounded-xl border transition ${
                            isPicked
                              ? dark
                                ? 'border-sky-400/40 bg-sky-500/14'
                                : 'border-sky-200/95 bg-sky-50/75'
                              : dark
                                ? 'border-transparent hover:bg-white/[0.06]'
                                : 'border-transparent hover:bg-slate-100/70'
                          }`}
                        >
                          {/* Single-Line Trigger Row: Click = Smooth Inline Peek; Double-Click = Summon */}
                          <div
                            onClick={() => {
                              setSelectedSessionId(session.taskId);
                              setCreatingNewSession(false);
                              setChimeIntoRoom(false);
                              setPeekedSessionId((prev) =>
                                prev === session.taskId ? null : session.taskId
                              );
                            }}
                            onDoubleClick={() => onOpenTask(session.taskId)}
                            className="group flex cursor-pointer items-center gap-2 px-2 py-1.5"
                          >
                            {statusDot(session)}
                            <span className="min-w-0 flex-1 truncate text-xs font-medium">
                              {session.parentTaskId ? `⑂ ${session.title}` : session.title}
                            </span>
                            {childTopics.length > 0 && (
                              <span
                                className={`shrink-0 rounded-full px-1 font-mono text-[9.5px] font-semibold ${
                                  dark ? 'bg-sky-500/20 text-sky-200' : 'bg-sky-100/90 text-sky-700'
                                }`}
                              >
                                ⑂{childTopics.length}
                              </span>
                            )}
                            <span className={`shrink-0 font-mono text-[10px] ${muted}`}>
                              {formatRelativeShort(session.updatedAt, isZh)}
                            </span>

                            {session.runningRunId && onCancelRun && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleStopRun(session.runningRunId!);
                                }}
                                title={t.miniHud.stopRun}
                                className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-rose-200 bg-rose-50 text-rose-500 transition hover:bg-rose-100 dark:border-rose-400/30 dark:bg-rose-500/15"
                              >
                                <Square className="h-2.5 w-2.5 fill-current" />
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenTask(session.taskId);
                              }}
                              title={t.miniHud.jumpToTask}
                              className={`inline-flex h-5 shrink-0 items-center gap-0.5 rounded-md border px-1.5 text-[10px] font-medium transition ${
                                isPicked
                                  ? dark
                                    ? 'border-sky-400/35 bg-sky-500/20 text-sky-100'
                                    : 'border-sky-200/95 bg-white text-sky-700 hover:bg-sky-100/60'
                                  : dark
                                    ? 'border-transparent text-slate-400 opacity-0 group-hover:opacity-100 hover:bg-white/10 hover:text-white'
                                    : 'border-slate-200/80 bg-white text-slate-600 opacity-0 group-hover:opacity-100 hover:border-sky-200 hover:text-sky-700'
                              }`}
                            >
                              <span>{t.miniHud.jumpShort}</span>
                              <ArrowUpRight className="h-2.5 w-2.5" />
                            </button>
                          </div>

                          {/* Silky CSS-Grid Inline Accordion Peek + Sub-Topic Tree */}
                          <div className="phb-peek-grid" data-expanded={isPeeked ? 'true' : 'false'}>
                            <div>
                              <div className="space-y-1.5 px-2.5 pt-0.5 pb-2">
                                {session.previewText && (
                                  <p className={`line-clamp-2 text-[11px] leading-relaxed ${muted}`}>
                                    {session.previewText}
                                  </p>
                                )}

                                {/* Indented Collaborative Sub-Topics (`↳ 子主题`) */}
                                {childTopics.length > 0 && (
                                  <div className="space-y-1 pt-0.5">
                                    {childTopics.slice(0, 4).map((sub) => {
                                      const subSpec = getLivingBotSpec(sub.agentId);
                                      const canMerge =
                                        (sub.status === 'done' || sub.status === 'review') &&
                                        Boolean(onMergeSubTopic);
                                      return (
                                        <div
                                          key={sub.taskId}
                                          className={`flex items-center justify-between gap-1.5 rounded-lg border px-2 py-1 text-[10.5px] ${
                                            dark
                                              ? 'border-white/10 bg-white/[0.04]'
                                              : 'border-slate-200/80 bg-white/90'
                                          }`}
                                        >
                                          <div className="flex min-w-0 items-center gap-1.5">
                                            <span className={muted}>↳</span>
                                            <LivingAgentBot
                                              agentId={sub.agentId}
                                              mood={sub.status === 'running' ? 'working' : 'idle'}
                                              artStyle={settings.artStyle}
                                              dark={dark}
                                              size={16}
                                              deepseekPersona={settings.deepseekPersona}
                                              accentColor={subSpec.accent}
                                            />
                                            <span className="truncate font-medium">{sub.title}</span>
                                          </div>
                                          <div className="flex shrink-0 items-center gap-1">
                                            {canMerge && (
                                              <button
                                                type="button"
                                                disabled={busyAction || Boolean(mergedSubMap[sub.taskId])}
                                                onClick={(e) => {
                                                  e.stopPropagation();
                                                  void handleMergeChild(sub.taskId);
                                                }}
                                                className={`inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 text-[10px] font-medium transition ${
                                                  dark
                                                    ? 'border-emerald-400/30 bg-emerald-500/18 text-emerald-200'
                                                    : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                                }`}
                                              >
                                                <GitMerge className="h-2.5 w-2.5" />
                                                <span>
                                                  {mergedSubMap[sub.taskId]
                                                    ? t.miniHud.subTopicMerged
                                                    : t.miniHud.mergeShort}
                                                </span>
                                              </button>
                                            )}
                                            <button
                                              type="button"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                onOpenTask(sub.taskId);
                                              }}
                                              className={`inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 text-[10px] font-medium transition ${
                                                dark
                                                  ? 'border-sky-400/30 bg-sky-500/18 text-sky-200'
                                                  : 'border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100'
                                              }`}
                                            >
                                              <span>{t.miniHud.jumpShort}</span>
                                              <ArrowUpRight className="h-2.5 w-2.5" />
                                            </button>
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}

                                <div className="flex justify-end pt-0.5">
                                  <button
                                    type="button"
                                    onClick={() => onOpenTask(session.taskId)}
                                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[10.5px] font-medium shadow-2xs transition ${
                                      dark
                                        ? 'border-sky-400/40 bg-sky-500/20 text-sky-100 hover:bg-sky-500/30'
                                        : 'border-sky-200/95 bg-white text-sky-700 hover:bg-sky-50'
                                    }`}
                                  >
                                    <span>{t.miniHud.silkySummonSession}</span>
                                    <ArrowUpRight className="h-3 w-3" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Live Collaboration / Agent Chatroom Mini-Stage */}
              {settings.showCollabTheater && collabScene.mode !== 'none' && (
                <div
                  onClick={() => {
                    if (collabScene.roomId && onOpenRoom) {
                      onOpenRoom(collabScene.roomId);
                    }
                  }}
                  className={collabScene.roomId && onOpenRoom ? 'cursor-pointer' : undefined}
                >
                  <MultiAgentCollabTheater
                    mode={collabScene.mode}
                    agentIds={collabScene.agentIds}
                    artStyle={settings.artStyle}
                    dark={dark}
                    deepseekPersona={settings.deepseekPersona}
                    headline={collabScene.headline}
                    liveDialogue={collabScene.liveDialogue}
                    roomName={collabScene.roomName}
                    compact
                    isZh={isZh}
                    onSelectAgent={onSelectAgent}
                  />
                </div>
              )}
            </div>

            {/* Single-Row Clean Quick-Send / Agent Chatroom Chime-In Bar */}
            <form
              className={`border-t px-2.5 py-2 ${dividerCls} ${dark ? 'bg-black/15' : 'bg-slate-50/65'}`}
              onSubmit={(e) => {
                e.preventDefault();
                void handleQuickSubmit();
              }}
            >
              {activeRoom && onSendRoomMessage && (
                <div className="mb-1.5 flex items-center justify-between text-[10px]">
                  <button
                    type="button"
                    onClick={() => setChimeIntoRoom((v) => !v)}
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-medium transition ${
                      chimeIntoRoom
                        ? dark
                          ? 'border-indigo-400/45 bg-indigo-500/22 text-indigo-200'
                          : 'border-indigo-200 bg-indigo-50 text-indigo-700'
                        : dark
                          ? 'border-white/10 bg-white/5 text-slate-400 hover:text-slate-200'
                          : 'border-slate-200 bg-white text-slate-500 hover:border-indigo-200 hover:text-indigo-700'
                    }`}
                  >
                    <MessageCircle className="h-2.5 w-2.5" />
                    <span>
                      {chimeIntoRoom
                        ? `${t.miniHud.chimeModeOn}: ${activeRoom.name}`
                        : `${t.miniHud.chimeModeToggle}: ${activeRoom.name}`}
                    </span>
                  </button>
                  {onOpenRoom && (
                    <button
                      type="button"
                      onClick={() => onOpenRoom(activeRoom.id)}
                      className="text-indigo-600 hover:underline dark:text-indigo-300"
                    >
                      {t.miniHud.toastEnterChatroom} ↗
                    </button>
                  )}
                </div>
              )}

              <div className="flex items-center gap-1.5">
                <input
                  ref={promptInputRef}
                  value={promptDraft}
                  onMouseDown={ensureWindowActiveOnce}
                  onCompositionStart={() => {
                    composingRef.current = true;
                  }}
                  onCompositionEnd={() => {
                    composingRef.current = false;
                  }}
                  onChange={(e) => setPromptDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (
                      e.key === 'Enter' &&
                      !e.shiftKey &&
                      !composingRef.current &&
                      !e.nativeEvent.isComposing &&
                      e.keyCode !== 229
                    ) {
                      e.preventDefault();
                      void handleQuickSubmit();
                    }
                  }}
                  placeholder={quickPlaceholder}
                  className={`min-w-0 flex-1 rounded-xl border px-2.5 py-1.5 text-xs outline-none transition ${
                    dark
                      ? 'border-white/14 bg-white/[0.06] text-white placeholder:text-slate-500 focus:border-sky-400/60'
                      : 'border-slate-200 bg-white text-slate-900 placeholder:text-slate-400 focus:border-sky-400'
                  }`}
                />
                <button
                  type="submit"
                  disabled={sendingPrompt || !promptDraft.trim()}
                  className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border transition disabled:opacity-45 ${
                    chimeIntoRoom
                      ? dark
                        ? 'border-indigo-400/35 bg-indigo-500/20 text-indigo-200 hover:bg-indigo-500/30'
                        : 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                      : dark
                        ? 'border-sky-400/35 bg-sky-500/20 text-sky-200 hover:bg-sky-500/30 disabled:border-white/10 disabled:bg-white/5 disabled:text-slate-500'
                        : 'border-sky-200/95 bg-sky-50 text-sky-700 hover:bg-sky-100 disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400'
                  }`}
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </div>
              {sendNotice && (
                <div
                  className={`mt-1 truncate px-0.5 text-[10.5px] font-medium ${
                    sendNotice.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'
                  }`}
                >
                  {sendNotice.text}
                </div>
              )}
            </form>
          </div>
        )}

        {/* VIEW 2: Compact Global All Sessions */}
        {activeTab === 'sessions' && (
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-2.5 py-2">
            <div className={`inline-flex items-center gap-0.5 rounded-xl border p-0.5 text-[10.5px] ${subSurface}`}>
              {(
                [
                  { id: 'all', label: `${t.miniHud.filterAll} ${allSessions.length}` },
                  { id: 'running', label: `${t.miniHud.filterRunning} ${runningTotal}` },
                  { id: 'approvals', label: `${t.miniHud.filterApprovals} ${approvalTotal}` }
                ] as Array<{ id: 'all' | 'running' | 'approvals'; label: string }>
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setSessionFilter(f.id)}
                  className={`rounded-lg px-2 py-0.5 font-medium transition ${
                    sessionFilter === f.id
                      ? dark
                        ? 'bg-sky-500/20 text-sky-100'
                        : 'bg-sky-50 text-sky-700'
                      : muted
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {(pendingApprovals.length > 0 || pendingQuestions.length > 0) && (
              <div className="space-y-1.5">
                {pendingApprovals.map((ap) => renderApprovalCard(ap))}
                {pendingQuestions.map((q) => renderQuestionCard(q))}
              </div>
            )}

            {filteredGlobalSessions.length === 0 ? (
              <div className={`rounded-xl border border-dashed px-3 py-5 text-center text-[11px] ${subSurface} ${muted}`}>
                {t.miniHud.noMatchingSessions}
              </div>
            ) : (
              <div className="space-y-0.5">
                {filteredGlobalSessions.slice(0, 20).map((session) => {
                  const snap = snapshots.find((s) => s.agentId === session.agentId);
                  const spec = snap?.spec ?? getLivingBotSpec(session.agentId);
                  return (
                    <div
                      key={session.taskId}
                      onClick={() => onOpenTask(session.taskId)}
                      className={`group flex cursor-pointer items-center gap-2 rounded-xl border border-transparent px-2 py-1.5 transition ${
                        dark ? 'hover:bg-white/[0.07]' : 'hover:border-sky-200/80 hover:bg-sky-50/55'
                      }`}
                    >
                      <LivingAgentBot
                        agentId={session.agentId}
                        mood={
                          session.hasPendingApproval || session.hasPendingQuestion
                            ? 'approval'
                            : session.status === 'running'
                              ? 'working'
                              : settings.idleDisplay === 'sleeping-bot'
                                ? 'sleeping'
                                : 'idle'
                        }
                        artStyle={settings.artStyle}
                        dark={dark}
                        size={20}
                        deepseekPersona={settings.deepseekPersona}
                        customSvg={snap?.customSvg}
                        accentColor={spec.accent}
                      />
                      <span className="min-w-0 flex-1 truncate text-xs font-medium">
                        {session.parentTaskId ? `↳ ${session.title}` : session.title}
                      </span>
                      {statusDot(session)}
                      <span className={`shrink-0 font-mono text-[10px] ${muted}`}>
                        {formatRelativeShort(session.updatedAt, isZh)}
                      </span>
                      <ArrowUpRight className="h-3 w-3 shrink-0 opacity-40 transition group-hover:text-sky-600 group-hover:opacity-100" />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* VIEW 3: Compact Appearance & 8-Form Quick Switcher */}
        {activeTab === 'quotas' && (
          <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-2.5 py-2.5">
            <div className="space-y-1">
              {snapshots.map((s) => (
                <div
                  key={s.agentId}
                  onClick={() => {
                    onSelectAgent(s.agentId);
                    onChangeTab('agent');
                  }}
                  className={`flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1 transition ${
                    dark ? 'hover:bg-white/6' : 'hover:bg-slate-50'
                  }`}
                >
                  <LivingAgentBot
                    agentId={s.agentId}
                    mood={s.mood}
                    artStyle={settings.artStyle}
                    dark={dark}
                    size={18}
                    deepseekPersona={settings.deepseekPersona}
                    customSvg={s.customSvg}
                    accentColor={s.spec.accent}
                  />
                  <span className="w-20 shrink-0 truncate text-[11px] font-medium">{s.spec.name}</span>
                  <div className={`h-1.5 flex-1 overflow-hidden rounded-full ${dark ? 'bg-white/10' : 'bg-slate-200/80'}`}>
                    {s.quotaPercentUsed !== null && (
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.max(5, 100 - s.quotaPercentUsed)}%`,
                          backgroundColor: s.quotaPercentUsed >= 85 ? '#EF4444' : s.spec.accent
                        }}
                      />
                    )}
                  </div>
                  <span className={`w-9 shrink-0 text-right font-mono text-[10.5px] tabular-nums ${muted}`}>
                    {s.quotaPercentUsed !== null ? `${100 - s.quotaPercentUsed}%` : '--'}
                  </span>
                </div>
              ))}
            </div>

            {onPatchSettings && (
              <div className={`space-y-2 rounded-xl border p-2 ${subSurface}`}>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'vector', label: t.miniHud.artVector },
                      { id: 'pixel', label: t.miniHud.artPixel },
                      { id: 'logo-only', label: t.miniHud.artLogoOnly }
                    ] as Array<{ id: MiniHudArtStyle; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onPatchSettings({ artStyle: opt.id })}
                      className={`rounded-lg border px-1.5 py-1 text-[10px] font-medium transition ${
                        settings.artStyle === opt.id
                          ? dark
                            ? 'border-sky-400/45 bg-sky-500/20 text-sky-100'
                            : 'border-sky-200/95 bg-sky-50 text-sky-700'
                          : dark
                            ? 'border-white/10 bg-white/5 text-slate-300'
                            : 'border-slate-200 bg-white text-slate-600'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-1">
                  {(
                    [
                      { id: 'logo', label: t.miniHud.idleDisplayLogo },
                      { id: 'sleeping-bot', label: t.miniHud.idleDisplayBot }
                    ] as Array<{ id: MiniHudIdleDisplay; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onPatchSettings({ idleDisplay: opt.id })}
                      className={`rounded-lg border px-1.5 py-1 text-[10px] font-medium transition ${
                        settings.idleDisplay === opt.id
                          ? dark
                            ? 'border-sky-400/45 bg-sky-500/20 text-sky-100'
                            : 'border-sky-200/95 bg-sky-50 text-sky-700'
                          : dark
                            ? 'border-white/10 bg-white/5 text-slate-300'
                            : 'border-slate-200 bg-white text-slate-600'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'porcelain', label: t.miniHud.skinPorcelain },
                      { id: 'obsidian', label: t.miniHud.skinObsidian },
                      { id: 'system', label: t.miniHud.skinSystem }
                    ] as Array<{ id: MiniHudSkin; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onPatchSettings({ skin: opt.id })}
                      className={`rounded-lg border px-1.5 py-1 text-[10px] font-medium transition ${
                        settings.skin === opt.id
                          ? dark
                            ? 'border-sky-400/45 bg-sky-500/20 text-sky-100'
                            : 'border-sky-200/95 bg-sky-50 text-sky-700'
                          : dark
                            ? 'border-white/10 bg-white/5 text-slate-300'
                            : 'border-slate-200 bg-white text-slate-600'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {/* Curated 8 Form Factor Quick Grid (2 cols × 4 rows) */}
                <div className="grid grid-cols-2 gap-1 pt-0.5">
                  {MINI_HUD_FORM_CATALOG.map((form) => {
                    const active = settings.formFactor === form.id;
                    return (
                      <button
                        key={form.id}
                        type="button"
                        onClick={() =>
                          onPatchSettings({
                            formFactor: form.id as MiniHudFormFactor,
                            edge: form.defaultEdge
                          })
                        }
                        className={`truncate rounded-lg border px-2 py-1 text-left text-[10px] font-medium transition ${
                          active
                            ? dark
                              ? 'border-sky-400/50 bg-sky-500/22 text-sky-100'
                              : 'border-sky-200/95 bg-sky-50 text-sky-700'
                            : dark
                              ? 'border-white/10 bg-white/5 text-slate-300'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {isZh ? form.nameZh : form.nameEn}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="inline-flex w-full items-center justify-center gap-1 rounded-lg border border-sky-200/80 bg-sky-50/75 py-1 text-[10.5px] font-medium text-sky-700 transition hover:bg-sky-100/80 dark:border-sky-400/30 dark:bg-sky-500/15 dark:text-sky-200"
                >
                  <Settings2 className="h-3 w-3" />
                  <span>{t.miniHud.moreSettings}</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
