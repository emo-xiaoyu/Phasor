import type {
  MiniHudSettings,
  ResolveApprovalInput,
  ResolveUserQuestionInput,
  WsEvent
} from '@phasor/protocol';
import {
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react';
import { useShallow } from 'zustand/react/shallow';
import { api, connectWs } from '../../api';
import { usePhasorStore } from '../../store';
import {
  getLivingBotSpec,
  type MiniHudCollabScene,
  type MiniHudSessionItem,
  resolveMiniHudAgentSnapshots,
  resolveMiniHudCollabScene
} from './living-bot-meta';
import { type HudActivityBubble, MiniHudActivityToasts } from './MiniHudActivityToasts';
import { MiniHudDetailCard, type MiniHudPanelTab } from './MiniHudDetailCard';
import { isFlushEdgeForm, MiniHudSurface } from './MiniHudSurface';

/**
 * Forward-compatible custom event payload for any standalone Agent Chatroom module.
 * Dispatching `window.dispatchEvent(new CustomEvent('phasor:agent-chatroom-message', { detail }))`
 * lights up Mini HUD roundtable eye-tracking, speaking hop, and floating speech bubbles automatically.
 */
export interface ExternalAgentChatroomEventDetail {
  roomId: string;
  roomName: string;
  agentId: string;
  senderName?: string;
  text: string;
  memberAgentIds?: string[];
}

function cleanSnippet(raw?: string | null, maxLen = 84): string {
  if (!raw) return '';
  const cleaned = raw
    .replace(/```[\s\S]*?```/g, '[code]')
    .replace(/[#>*_`]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen).trim()}…`;
}

export function MiniHudWindowApp() {
  const {
    agents,
    tasks,
    runsByTask,
    nodesByTask,
    approvals,
    questions,
    quotas,
    botState,
    settings,
    locale,
    bootstrap,
    applyWsEvent,
    setConnected,
    saveSettings
  } = usePhasorStore(
    useShallow((s) => ({
      agents: s.agents,
      tasks: s.tasks,
      runsByTask: s.runsByTask,
      nodesByTask: s.nodesByTask,
      approvals: s.approvals,
      questions: s.questions,
      quotas: s.quotas,
      botState: s.botState,
      settings: s.settings,
      locale: s.locale,
      bootstrap: s.bootstrap,
      applyWsEvent: s.applyWsEvent,
      setConnected: s.setConnected,
      saveSettings: s.saveSettings
    }))
  );

  const miniHud = settings.miniHud;
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [multiSelectedAgentIds, setMultiSelectedAgentIds] = useState<string[]>([]);
  const [panelTab, setPanelTab] = useState<'closed' | MiniHudPanelTab>('closed');
  const [closingPanel, setClosingPanel] = useState(false);
  const [warpKey, setWarpKey] = useState<number>(0);
  const [activityBubbles, setActivityBubbles] = useState<HudActivityBubble[]>([]);
  const [externalRoomScene, setExternalRoomScene] = useState<MiniHudCollabScene | null>(null);
  const [hoveringToasts, setHoveringToasts] = useState(false);
  const [prefersDark, setPrefersDark] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false
  );
  const ignoreMouseRef = useRef<boolean>(true);
  const dragActiveRef = useRef<boolean>(false);
  const dismissedRunningRef = useRef<Set<string>>(new Set());
  const closeTimerRef = useRef<number | null>(null);

  const smoothClosePanel = useCallback(() => {
    if (panelTab === 'closed' || closingPanel) return;
    setClosingPanel(true);
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => {
      setPanelTab('closed');
      setSelectedAgentId(null);
      setClosingPanel(false);
      closeTimerRef.current = null;
    }, 210);
  }, [panelTab, closingPanel]);

  const smoothOpenPanel = useCallback((tab: MiniHudPanelTab, agentId?: string | null) => {
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setClosingPanel(false);
    if (agentId !== undefined) {
      setSelectedAgentId(agentId);
    }
    setPanelTab(tab);
  }, []);

  const upsertBubble = useCallback((next: HudActivityBubble) => {
    setActivityBubbles((prev) => {
      const filtered = prev.filter(
        (b) =>
          b.id !== next.id &&
          !(b.taskId === next.taskId && b.phase !== 'completed' && next.phase === 'completed')
      );
      return [next, ...filtered].slice(0, 3);
    });
  }, []);

  const handleWsActivity = useCallback(
    (evt: WsEvent) => {
      const store = usePhasorStore.getState();
      const getTask = (taskId: string) => store.tasks.find((t) => t.id === taskId);
      const getTaskTitle = (taskId: string) =>
        getTask(taskId)?.title || (store.locale === 'zh' ? '会话任务' : 'Session');

      if (evt.event === 'run.updated') {
        const run = evt.payload;
        const task = getTask(run.taskId);
        const taskTitle = getTaskTitle(run.taskId);
        if (run.status === 'running') {
          if (dismissedRunningRef.current.has(run.id)) return;
          const nodes = store.nodesByTask[run.taskId] ?? [];
          const last = nodes[nodes.length - 1];
          const detail =
            cleanSnippet(last?.title || last?.content) ||
            (store.locale === 'zh' ? '正在执行任务...' : 'Running task...');
          upsertBubble({
            id: run.id,
            taskId: run.taskId,
            agentId: run.agentId,
            phase: last?.type === 'thought' ? 'thinking' : 'running',
            taskTitle: task?.parentTaskId ? `⑂ ${taskTitle}` : taskTitle,
            detailText: detail,
            updatedAt: Date.now()
          });
          return;
        }
        if (
          run.status === 'completed' ||
          run.status === 'failed' ||
          run.status === 'rate_limited'
        ) {
          dismissedRunningRef.current.delete(run.id);
          const nodes = store.nodesByTask[run.taskId] ?? [];
          const latestReply = [...nodes]
            .reverse()
            .find((n) => n.type === 'message' || n.type === 'status');
          const durSec =
            run.startedAt && run.endedAt
              ? Math.max(
                  1,
                  Math.round((Date.parse(run.endedAt) - Date.parse(run.startedAt)) / 1000)
                )
              : null;
          const fallbackDetail =
            run.status === 'completed'
              ? store.locale === 'zh'
                ? '本轮执行已完成，点击丝滑进入查看回复与变更'
                : 'Run completed. Click to inspect output & diff.'
              : store.locale === 'zh'
                ? '执行遇到异常，点击进入查看详情'
                : 'Run failed. Click to inspect logs.';
          upsertBubble({
            id: `${run.id}:done`,
            taskId: run.taskId,
            agentId: run.agentId,
            phase: run.status === 'completed' ? 'completed' : 'failed',
            taskTitle: task?.parentTaskId ? `⑂ ${taskTitle}` : taskTitle,
            detailText: cleanSnippet(latestReply?.content || latestReply?.title) || fallbackDetail,
            durationSec: durSec,
            subTopicMergeTaskId:
              run.status === 'completed' && task?.parentTaskId ? run.taskId : null,
            updatedAt: Date.now()
          });
          return;
        }
        if (run.status === 'cancelled') {
          setActivityBubbles((prev) => prev.filter((b) => b.id !== run.id));
        }
      } else if (evt.event === 'node.appended') {
        const node = evt.payload;
        // Live Inline Delegation (`@agent`) or Handover popup!
        if (node.type === 'delegation' || node.type === 'handover') {
          const targetId =
            (typeof node.meta?.targetAgentId === 'string' && node.meta.targetAgentId) ||
            node.agentId;
          const fromSpec = getLivingBotSpec(getTask(node.taskId)?.activeAgentId || node.agentId);
          const toSpec = getLivingBotSpec(targetId);
          upsertBubble({
            id: `collab:${node.id}`,
            taskId: node.taskId,
            agentId: targetId,
            phase: 'delegation',
            taskTitle:
              node.type === 'handover'
                ? `${fromSpec.name} → ${toSpec.name}`
                : `${fromSpec.name} ✦ @${toSpec.name}`,
            detailText: cleanSnippet(node.title || node.content) || getTaskTitle(node.taskId),
            updatedAt: Date.now()
          });
          return;
        }

        if (dismissedRunningRef.current.has(node.runId)) return;
        const runs = store.runsByTask[node.taskId] ?? [];
        const activeRun = runs.find((r) => r.id === node.runId && r.status === 'running');
        if (!activeRun) return;
        const detail = cleanSnippet(node.title || node.content);
        if (!detail) return;
        const task = getTask(node.taskId);
        upsertBubble({
          id: activeRun.id,
          taskId: node.taskId,
          agentId: node.agentId || activeRun.agentId,
          phase: node.type === 'thought' ? 'thinking' : 'running',
          taskTitle: task?.parentTaskId
            ? `⑂ ${getTaskTitle(node.taskId)}`
            : getTaskTitle(node.taskId),
          detailText: detail,
          updatedAt: Date.now()
        });
      } else if (evt.event === 'node.delta') {
        const { taskId, nodeId, delta } = evt.payload;
        if (!delta.trim()) return;
        const runs = store.runsByTask[taskId] ?? [];
        const activeRun = runs.find((r) => r.status === 'running');
        if (!activeRun || dismissedRunningRef.current.has(activeRun.id)) return;
        const node = (store.nodesByTask[taskId] ?? []).find((n) => n.id === nodeId);
        const detail = cleanSnippet((node?.content ?? '') + delta);
        if (!detail) return;
        const task = getTask(taskId);
        upsertBubble({
          id: activeRun.id,
          taskId,
          agentId: activeRun.agentId,
          phase: node?.type === 'thought' ? 'thinking' : 'running',
          taskTitle: task?.parentTaskId ? `⑂ ${getTaskTitle(taskId)}` : getTaskTitle(taskId),
          detailText: detail,
          updatedAt: Date.now()
        });
      } else if (evt.event === 'bot.message') {
        // Live Bot Group / Agent Chatroom message!
        const msg = evt.payload;
        if (msg.channelKind !== 'group' || !msg.content.trim()) return;
        const grp = store.botState.groups.find((g) => g.id === msg.channelId);
        const prof = msg.senderBotId
          ? store.botState.profiles.find((p) => p.id === msg.senderBotId)
          : null;
        const agentId = msg.engineId || prof?.agentId || 'claude';
        upsertBubble({
          id: `room:${msg.channelId}`,
          taskId: '',
          roomId: msg.channelId,
          agentId,
          phase: 'chatroom',
          taskTitle: `💬 ${grp?.name || (store.locale === 'zh' ? 'Agent 聊天室' : 'Agent Room')}`,
          detailText: `${msg.senderName || prof?.name || getLivingBotSpec(agentId).name}: ${cleanSnippet(msg.content, 72)}`,
          updatedAt: Date.now()
        });
      } else if (evt.event === 'bot.delta') {
        const { channelKind, channelId, senderBotId, delta, messageId } = evt.payload;
        if (channelKind !== 'group' || !channelId || !delta.trim()) return;
        const grp = store.botState.groups.find((g) => g.id === channelId);
        const prof = senderBotId ? store.botState.profiles.find((p) => p.id === senderBotId) : null;
        const existingMsg = store.botState.messages.find((m) => m.id === messageId);
        const agentId = existingMsg?.engineId || prof?.agentId || 'claude';
        const fullText = cleanSnippet((existingMsg?.content ?? '') + delta, 72);
        if (!fullText) return;
        upsertBubble({
          id: `room:${channelId}`,
          taskId: '',
          roomId: channelId,
          agentId,
          phase: 'chatroom',
          taskTitle: `💬 ${grp?.name || (store.locale === 'zh' ? 'Agent 聊天室' : 'Agent Room')}`,
          detailText: `${prof?.name || getLivingBotSpec(agentId).name}: ${fullText}`,
          updatedAt: Date.now()
        });
      } else if (evt.event === 'approval.requested') {
        const req = evt.payload;
        upsertBubble({
          id: `ap:${req.id}`,
          taskId: req.taskId,
          agentId: req.agentId,
          phase: 'approval',
          taskTitle: getTaskTitle(req.taskId),
          detailText: cleanSnippet(req.title || req.description || req.toolName),
          updatedAt: Date.now()
        });
      } else if (evt.event === 'approval.resolved') {
        const req = evt.payload;
        setActivityBubbles((prev) => prev.filter((b) => b.id !== `ap:${req.id}`));
      } else if (evt.event === 'question.requested') {
        const req = evt.payload;
        const owner = req.agentId || getTask(req.taskId)?.activeAgentId || 'claude';
        upsertBubble({
          id: `q:${req.id}`,
          taskId: req.taskId,
          agentId: owner,
          phase: 'approval',
          taskTitle: getTaskTitle(req.taskId),
          detailText: cleanSnippet(req.questions[0]?.question || req.title),
          updatedAt: Date.now()
        });
      } else if (evt.event === 'question.resolved') {
        const req = evt.payload;
        setActivityBubbles((prev) => prev.filter((b) => b.id !== `q:${req.id}`));
      }
    },
    [upsertBubble]
  );

  // Listen for future standalone Agent Chatroom custom events as well
  useEffect(() => {
    const onExternalChatroom = (e: Event) => {
      const detail = (e as CustomEvent<ExternalAgentChatroomEventDetail>).detail;
      if (!detail?.roomId || !detail.text) return;
      const members = detail.memberAgentIds?.length
        ? detail.memberAgentIds
        : [detail.agentId, 'claude', 'codex', 'dsh'];
      setExternalRoomScene({
        mode: 'group',
        agentIds: members.slice(0, 4),
        headline: cleanSnippet(detail.text, 68),
        speakerIndex: Math.max(0, members.indexOf(detail.agentId)),
        speakerAgentId: detail.agentId,
        roomId: detail.roomId,
        roomName: detail.roomName,
        liveDialogue: [
          {
            agentId: detail.agentId,
            senderName: detail.senderName || getLivingBotSpec(detail.agentId).name,
            text: cleanSnippet(detail.text, 68)
          }
        ]
      });
      upsertBubble({
        id: `room:${detail.roomId}`,
        taskId: '',
        roomId: detail.roomId,
        agentId: detail.agentId,
        phase: 'chatroom',
        taskTitle: `💬 ${detail.roomName}`,
        detailText: `${detail.senderName || getLivingBotSpec(detail.agentId).name}: ${cleanSnippet(detail.text, 72)}`,
        updatedAt: Date.now()
      });
    };
    window.addEventListener('phasor:agent-chatroom-message', onExternalChatroom);
    return () => window.removeEventListener('phasor:agent-chatroom-message', onExternalChatroom);
  }, [upsertBubble]);

  useEffect(() => {
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    document.body.style.overflow = 'hidden';
    const rootEl = document.getElementById('root');
    if (rootEl) {
      rootEl.style.background = 'transparent';
    }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onTheme = (e: MediaQueryListEvent) => setPrefersDark(e.matches);
    mq.addEventListener('change', onTheme);
    return () => {
      mq.removeEventListener('change', onTheme);
    };
  }, []);

  useEffect(() => {
    void bootstrap();
    const dispose = connectWs(
      (evt) => {
        applyWsEvent(evt);
        handleWsActivity(evt);
      },
      (isConnected) => {
        setConnected(isConnected);
      }
    );
    return () => dispose();
  }, [bootstrap, applyWsEvent, setConnected, handleWsActivity]);

  // Auto-expire finished/failed/chatroom/delegation toast bubbles after 18s (paused while hovering)
  useEffect(() => {
    if (hoveringToasts) return;
    const hasExpiring = activityBubbles.some(
      (b) =>
        b.phase === 'completed' ||
        b.phase === 'failed' ||
        b.phase === 'chatroom' ||
        b.phase === 'delegation'
    );
    if (!hasExpiring) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setActivityBubbles((prev) =>
        prev.filter((b) => {
          if (
            b.phase !== 'completed' &&
            b.phase !== 'failed' &&
            b.phase !== 'chatroom' &&
            b.phase !== 'delegation'
          ) {
            return true;
          }
          return now - b.updatedAt < 18_000;
        })
      );
    }, 1500);
    return () => window.clearInterval(timer);
  }, [activityBubbles, hoveringToasts]);

  // Seed live running bubble if a task is already running when Mini HUD opens
  useEffect(() => {
    for (const [taskId, runs] of Object.entries(runsByTask)) {
      const running = runs.find((r) => r.status === 'running');
      if (!running || dismissedRunningRef.current.has(running.id)) continue;
      const task = tasks.find((t) => t.id === taskId);
      const taskTitle = task?.title || taskId;
      const nodes = nodesByTask[taskId] ?? [];
      const last = nodes[nodes.length - 1];
      setActivityBubbles((prev) => {
        if (prev.some((b) => b.id === running.id)) return prev;
        return [
          {
            id: running.id,
            taskId,
            agentId: running.agentId,
            phase: (last?.type === 'thought'
              ? 'thinking'
              : 'running') as HudActivityBubble['phase'],
            taskTitle: task?.parentTaskId ? `⑂ ${taskTitle}` : taskTitle,
            detailText:
              cleanSnippet(last?.title || last?.content) ||
              (locale === 'zh' ? '正在执行任务...' : 'Running task...'),
            updatedAt: Date.now()
          },
          ...prev
        ].slice(0, 3);
      });
    }
  }, [runsByTask, tasks, nodesByTask, locale]);

  // Dynamic pointer hit-testing for transparent Electron click-through
  useEffect(() => {
    const desktop = window.phasorDesktop;
    if (!desktop?.miniHudSetIgnoreMouseEvents) return;

    const isTypingInInput = () => {
      const tag = document.activeElement?.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA';
    };

    const setIgnore = (ignore: boolean) => {
      if (ignoreMouseRef.current === ignore) return;
      ignoreMouseRef.current = ignore;
      desktop.miniHudSetIgnoreMouseEvents?.(ignore, true);
    };

    desktop.miniHudSetIgnoreMouseEvents(true, true);
    ignoreMouseRef.current = true;

    const onPointerMove = (e: MouseEvent) => {
      if (dragActiveRef.current) {
        setIgnore(false);
        return;
      }
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const hit = Boolean(el?.closest('[data-hud-interactive="true"]'));
      if (!hit && isTypingInInput()) {
        return;
      }
      setIgnore(!hit);
    };

    const onMouseLeave = () => {
      if (dragActiveRef.current || isTypingInInput()) return;
      setIgnore(true);
    };

    const onWindowBlur = () => {
      if (isTypingInInput()) {
        (document.activeElement as HTMLElement | null)?.blur();
      }
      desktop.miniHudSetFocusable?.(false);
      if (!dragActiveRef.current) {
        setIgnore(true);
      }
    };

    window.addEventListener('mousemove', onPointerMove, { passive: true });
    window.addEventListener('dragover', onPointerMove, { passive: true });
    document.addEventListener('mouseleave', onMouseLeave);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('mousemove', onPointerMove);
      window.removeEventListener('dragover', onPointerMove);
      document.removeEventListener('mouseleave', onMouseLeave);
      window.removeEventListener('blur', onWindowBlur);
      desktop.miniHudSetIgnoreMouseEvents?.(false, false);
    };
  }, []);

  const dark = miniHud.skin === 'obsidian' || (miniHud.skin === 'system' && prefersDark);

  const snapshots = useMemo(
    () =>
      resolveMiniHudAgentSnapshots({
        settings: miniHud,
        agents,
        tasks,
        runsByTask,
        nodesByTask,
        approvals,
        pendingQuestions: questions,
        quotas,
        botState
      }),
    [miniHud, agents, tasks, runsByTask, nodesByTask, approvals, questions, quotas, botState]
  );

  const collabScene = useMemo(
    () => externalRoomScene ?? resolveMiniHudCollabScene(snapshots, tasks, botState, nodesByTask),
    [externalRoomScene, snapshots, tasks, botState, nodesByTask]
  );

  // Active Bot Group / Agent Chatroom available for desk-side chime-in
  const activeRoom = useMemo(() => {
    if (collabScene.roomId && collabScene.roomName) {
      return { id: collabScene.roomId, name: collabScene.roomName };
    }
    const firstGroup = (botState?.groups ?? []).find(
      (g) => !g.archived && g.memberBotIds.length >= 2
    );
    return firstGroup ? { id: firstGroup.id, name: firstGroup.name } : null;
  }, [collabScene.roomId, collabScene.roomName, botState?.groups]);

  const pendingApprovals = useMemo(
    () => approvals.filter((a) => a.status === 'pending'),
    [approvals]
  );

  const pendingQuestions = useMemo(
    () => questions.filter((q) => q.status === 'pending'),
    [questions]
  );

  const allSessions = useMemo<MiniHudSessionItem[]>(() => {
    const apTaskIds = new Set(pendingApprovals.map((a) => a.taskId));
    const qTaskIds = new Set(pendingQuestions.map((q) => q.taskId));
    return tasks
      .filter((t) => !t.archived)
      .map((t) => {
        const taskRuns = runsByTask[t.id] ?? [];
        const runningRun = taskRuns.find((r) => r.status === 'running') ?? null;
        const tNodes = nodesByTask[t.id] ?? [];
        const latestNode = [...tNodes]
          .reverse()
          .find(
            (n) =>
              n.type === 'message' ||
              n.type === 'tool_call' ||
              n.type === 'thought' ||
              n.type === 'status'
          );
        return {
          taskId: t.id,
          agentId: t.activeAgentId,
          title: t.title || t.id,
          status: runningRun ? 'running' : t.status,
          kind: t.kind,
          subTopicKind: t.subTopicKind ?? null,
          activeModel: runningRun?.model ?? t.activeModel ?? null,
          runningRunId: runningRun?.id ?? null,
          updatedAt: t.updatedAt,
          parentTaskId: t.parentTaskId ?? null,
          hasPendingApproval: apTaskIds.has(t.id),
          hasPendingQuestion: qTaskIds.has(t.id),
          previewText:
            cleanSnippet(latestNode?.content || latestNode?.title || t.description) || null
        };
      })
      .sort((a, b) => {
        const score = (s: MiniHudSessionItem) =>
          (s.hasPendingApproval || s.hasPendingQuestion ? 4 : 0) +
          (s.status === 'running' ? 3 : s.status === 'review' ? 2 : 0);
        const diff = score(b) - score(a);
        if (diff !== 0) return diff;
        return (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0);
      });
  }, [tasks, runsByTask, nodesByTask, pendingApprovals, pendingQuestions]);

  const selectedSnapshot = useMemo(() => {
    if (selectedAgentId) {
      return snapshots.find((s) => s.agentId === selectedAgentId) ?? snapshots[0] ?? null;
    }
    return snapshots[0] ?? null;
  }, [selectedAgentId, snapshots]);

  const handleDragStart = (e: ReactPointerEvent<HTMLElement>) => {
    e.preventDefault();
    dragActiveRef.current = true;
    window.phasorDesktop?.miniHudSetIgnoreMouseEvents?.(false, true);
    const startY = e.screenY;
    const startX = e.screenX;
    const startOffset = miniHud.edgeOffsetPercent;
    const isVertical = miniHud.edge === 'left' || miniHud.edge === 'right';
    const screenSpan = isVertical
      ? Math.max(400, window.screen.availHeight)
      : Math.max(600, window.screen.availWidth);
    let latestOffset = startOffset;

    const onMove = (ev: PointerEvent) => {
      const delta = isVertical ? ev.screenY - startY : ev.screenX - startX;
      latestOffset = Math.max(
        8,
        Math.min(92, Math.round(startOffset + (delta / screenSpan) * 100))
      );
      void window.phasorDesktop?.syncMiniHudConfig?.({
        visibility: miniHud.visibility,
        edge: miniHud.edge,
        edgeOffsetPercent: latestOffset,
        formFactor: miniHud.formFactor
      });
    };

    const onUp = () => {
      dragActiveRef.current = false;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (latestOffset !== startOffset) {
        void saveSettings({
          miniHud: { ...miniHud, edgeOffsetPercent: latestOffset }
        });
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Silky Optical-Glide Summon into Main Phasor Workbench
  const handleSummonMain = useCallback(
    (
      payload: {
        taskId?: string | null;
        botGroupId?: string | null;
        openSettingsTab?: string | null;
        openArena?: boolean;
      } = {}
    ) => {
      setWarpKey(Date.now());
      if (panelTab !== 'closed') {
        smoothClosePanel();
      }
      window.setTimeout(() => {
        if (window.phasorDesktop?.miniHudOpenMain) {
          void window.phasorDesktop.miniHudOpenMain(payload);
        } else {
          window.location.href = '/';
        }
      }, 150);
    },
    [panelTab, smoothClosePanel]
  );

  const handleResolveApproval = async (
    approvalId: string,
    decision: ResolveApprovalInput['decision']
  ) => {
    await api.resolveApproval(approvalId, { decision });
  };

  const handleResolveQuestion = async (questionId: string, payload: ResolveUserQuestionInput) => {
    await api.answerQuestion(questionId, payload);
  };

  const handleQuickSend = async (taskId: string, agentId: string, prompt: string) => {
    const targetTask = tasks.find((t) => t.id === taskId);
    await api.startRun(taskId, {
      prompt,
      agentId,
      profileId: targetTask?.activeProfileId ?? null,
      model: targetTask?.activeModel ?? null,
      ...(targetTask?.executionMode ? { executionMode: targetTask.executionMode } : {}),
      ...(targetTask?.reasoningEffort ? { reasoningEffort: targetTask.reasoningEffort } : {}),
      activeTurnBehavior: 'queue'
    });
  };

  const resolveDefaultRepoPath = () =>
    tasks.find((t) => !t.archived && t.repoPath)?.repoPath ||
    settings.projects[0]?.repoPath ||
    'D:\\Phasor';

  const handleCreateQuickSession = async (
    agentId: string,
    initialPrompt?: string
  ): Promise<string | null> => {
    const repoPath = resolveDefaultRepoPath();
    const det = agents.find((a) => a.id === agentId);
    const defaultProfile =
      quotas.find((q) => q.agentId === agentId && q.isDefault) ??
      quotas.find((q) => q.agentId === agentId) ??
      null;
    const title = initialPrompt
      ? initialPrompt.replace(/\s+/g, ' ').trim().slice(0, 32)
      : locale === 'zh'
        ? '快捷会话'
        : 'Quick Session';
    const created = await api.createTask({
      title,
      description: '',
      repoPath,
      useWorktree: false,
      activeAgentId: agentId,
      activeProfileId: defaultProfile?.id ?? null,
      activeModel: det?.defaultModel ?? null,
      executionMode: settings.permissions.defaultExecutionMode ?? 'full-auto',
      reasoningEffort: 'medium',
      previewUrl: null,
      kind: 'session'
    });
    if (initialPrompt?.trim()) {
      await api.startRun(created.id, {
        prompt: initialPrompt.trim(),
        agentId,
        activeTurnBehavior: 'queue'
      });
    }
    return created.id;
  };

  const handleDropPayload = async (
    targetAgentId: string,
    payloadText: string,
    delegateMode: boolean
  ) => {
    const trimmed = payloadText.trim();
    if (!trimmed) return;
    const activeParent =
      allSessions.find((s) => s.status === 'running' && !s.parentTaskId) ??
      allSessions.find((s) => !s.parentTaskId) ??
      null;

    if (delegateMode && activeParent && activeParent.agentId !== targetAgentId) {
      await handleQuickSend(
        activeParent.taskId,
        activeParent.agentId,
        `@${targetAgentId} ${trimmed}`
      );
      upsertBubble({
        id: `drop:${Date.now()}`,
        taskId: activeParent.taskId,
        agentId: targetAgentId,
        phase: 'delegation',
        taskTitle: `${getLivingBotSpec(activeParent.agentId).name} ✦ @${getLivingBotSpec(targetAgentId).name}`,
        detailText: cleanSnippet(trimmed, 76),
        updatedAt: Date.now()
      });
      return;
    }

    const taskId = await handleCreateQuickSession(targetAgentId, trimmed);
    if (taskId) {
      upsertBubble({
        id: `drop:${taskId}`,
        taskId,
        agentId: targetAgentId,
        phase: 'running',
        taskTitle: trimmed.replace(/\s+/g, ' ').slice(0, 32),
        detailText:
          locale === 'zh'
            ? '已接收拖拽内容并启动后台执行'
            : 'Dropped payload dispatched to background run',
        updatedAt: Date.now()
      });
    }
  };

  const handleToggleMultiSelectAgent = (agentId: string) => {
    setMultiSelectedAgentIds((prev) => {
      const exists = prev.includes(agentId);
      const next = exists ? prev.filter((id) => id !== agentId) : [...prev, agentId].slice(0, 4);
      if (next.length >= 2 && panelTab === 'closed') {
        smoothOpenPanel('agent', next[0]);
      }
      return next;
    });
  };

  const handleDispatchParallel = async (agentIds: string[], prompt: string) => {
    await Promise.all(agentIds.map((aid) => handleCreateQuickSession(aid, prompt)));
    setMultiSelectedAgentIds([]);
  };

  const handleLaunchArena = async (agentIds: string[], prompt: string) => {
    const repoPath = resolveDefaultRepoPath();
    await api.createArena({
      title: prompt.replace(/\s+/g, ' ').trim().slice(0, 48) || 'HUD Arena Match',
      prompt,
      repoPath,
      agents: agentIds.slice(0, 4).map((agentId) => {
        const det = agents.find((a) => a.id === agentId);
        return {
          agentId,
          model: det?.defaultModel ?? null
        };
      })
    });
    setMultiSelectedAgentIds([]);
    handleSummonMain({ openArena: true });
  };

  const handleSendRoomMessage = async (roomId: string, message: string) => {
    await api.sendBotChannelMessage({
      message,
      channelKind: 'group',
      channelId: roomId,
      groupId: roomId,
      source: 'desktop'
    });
  };

  const handleMergeSubTopic = async (subTaskId: string) => {
    await api.mergeSubTopicToParent(subTaskId, {
      autoContinueParent: false,
      mergeGitBranch: true
    });
  };

  const handleCancelRun = async (runId: string) => {
    await api.cancelRun(runId);
  };

  const handlePatchMiniHud = (patch: Partial<MiniHudSettings>) => {
    const next = { ...miniHud, ...patch };
    void saveSettings({ miniHud: next });
    void window.phasorDesktop?.syncMiniHudConfig?.({
      visibility: next.visibility,
      edge: next.edge,
      edgeOffsetPercent: next.edgeOffsetPercent,
      formFactor: next.formFactor
    });
  };

  const handleDismissBubble = (bubbleId: string) => {
    const target = activityBubbles.find((b) => b.id === bubbleId);
    if (target && (target.phase === 'running' || target.phase === 'thinking')) {
      dismissedRunningRef.current.add(bubbleId);
    }
    setActivityBubbles((prev) => prev.filter((b) => b.id !== bubbleId));
  };

  const handleOpenBubbleTask = (taskId: string, bubbleId: string) => {
    setActivityBubbles((prev) => prev.filter((b) => b.id !== bubbleId));
    handleSummonMain({ taskId });
  };

  const handleOpenBubbleRoom = (roomId: string, bubbleId: string) => {
    setActivityBubbles((prev) => prev.filter((b) => b.id !== bubbleId));
    handleSummonMain({ botGroupId: roomId });
  };

  const flush = isFlushEdgeForm(miniHud.formFactor);
  const isVerticalEdge = miniHud.edge === 'left' || miniHud.edge === 'right';
  const isAlabasterSkin = !dark && (miniHud.skin === 'alabaster' || miniHud.skin === 'system');
  const layoutClass =
    miniHud.edge === 'right'
      ? `flex-row-reverse items-center justify-start py-3 pl-3 ${flush ? 'pr-0' : 'pr-3'}`
      : miniHud.edge === 'left'
        ? `flex-row items-center justify-start py-3 pr-3 ${flush ? 'pl-0' : 'pl-3'}`
        : miniHud.edge === 'top'
          ? `flex-col items-center justify-start px-3 pb-3 ${flush ? 'pt-0' : 'pt-3'}`
          : `flex-col-reverse items-center justify-start px-3 pt-3 ${flush ? 'pb-0' : 'pb-3'}`;

  const handleSelectSurfaceAgent = (id: string) => {
    if (panelTab === 'agent' && !closingPanel && selectedAgentId === id) {
      smoothClosePanel();
      return;
    }
    smoothOpenPanel('agent', id);
  };

  const handleToggleOverview = () => {
    if (panelTab === 'sessions' && !closingPanel) {
      smoothClosePanel();
      return;
    }
    smoothOpenPanel('sessions');
  };

  const handleInputFocusChange = useCallback((focused: boolean) => {
    window.phasorDesktop?.miniHudSetFocusable?.(focused);
  }, []);

  const visibleBubbles = useMemo(() => {
    if (panelTab === 'closed') return activityBubbles;
    return activityBubbles.filter(
      (b) => b.phase === 'completed' || b.phase === 'failed' || b.phase === 'chatroom'
    );
  }, [activityBubbles, panelTab]);

  return (
    <div
      onMouseDown={(e) => {
        const target = e.target as HTMLElement | null;
        if (!target?.closest('[data-hud-interactive="true"]')) {
          (document.activeElement as HTMLElement | null)?.blur();
          window.phasorDesktop?.miniHudSetFocusable?.(false);
          if (panelTab !== 'closed') {
            smoothClosePanel();
          }
          window.phasorDesktop?.miniHudSetIgnoreMouseEvents?.(true, true);
          ignoreMouseRef.current = true;
        }
      }}
      className={`relative flex h-screen w-screen gap-2.5 overflow-hidden bg-transparent ${layoutClass}`}
    >
      {/* Silky Optical Glide Beam when summoning Phasor main window */}
      {warpKey > 0 && (
        <div
          key={warpKey}
          className="phb-warp-beam pointer-events-none absolute top-1/2 right-12 left-8 z-40 h-1 -translate-y-1/2 rounded-full"
          style={{
            background: isAlabasterSkin
              ? 'linear-gradient(90deg, rgba(154,91,37,0) 0%, rgba(154,91,37,0.85) 50%, rgba(212,163,115,0) 100%)'
              : 'linear-gradient(90deg, rgba(14,165,233,0) 0%, rgba(56,189,248,0.88) 50%, rgba(125,211,252,0) 100%)',
            boxShadow: isAlabasterSkin
              ? '0 0 18px rgba(154,91,37,0.48)'
              : '0 0 18px rgba(56,189,248,0.65)'
          }}
        />
      )}

      <MiniHudSurface
        snapshots={snapshots}
        settings={miniHud}
        collabScene={collabScene}
        dark={dark}
        selectedAgentId={panelTab === 'agent' && !closingPanel ? selectedAgentId : null}
        multiSelectedAgentIds={multiSelectedAgentIds}
        panelOpen={panelTab !== 'closed' && !closingPanel}
        onSelectAgent={handleSelectSurfaceAgent}
        onToggleMultiSelectAgent={handleToggleMultiSelectAgent}
        onDropPayload={(agentId, text, delegate) => void handleDropPayload(agentId, text, delegate)}
        onOpenTask={(taskId) => handleSummonMain({ taskId })}
        onToggleOverview={handleToggleOverview}
        onOpenMainWindow={() => handleSummonMain({ taskId: null })}
        onDragHandlePointerDown={handleDragStart}
      />

      {(visibleBubbles.length > 0 || panelTab !== 'closed') && (
        <div
          className={`flex shrink-0 gap-2 ${
            isVerticalEdge
              ? miniHud.edge === 'left'
                ? 'flex-col items-start'
                : 'flex-col items-end'
              : 'flex-row items-start justify-center'
          }`}
        >
          {visibleBubbles.length > 0 && (
            <MiniHudActivityToasts
              bubbles={visibleBubbles}
              settings={miniHud}
              dark={dark}
              onOpenTask={handleOpenBubbleTask}
              onOpenRoom={handleOpenBubbleRoom}
              onMergeSubTopic={async (subTaskId) => {
                await handleMergeSubTopic(subTaskId);
              }}
              onDismiss={handleDismissBubble}
              onHoverChange={setHoveringToasts}
            />
          )}

          {panelTab !== 'closed' && (
            <MiniHudDetailCard
              activeTab={panelTab}
              closing={closingPanel}
              onChangeTab={(nextTab) => smoothOpenPanel(nextTab)}
              snapshot={selectedSnapshot}
              snapshots={snapshots}
              allSessions={allSessions}
              pendingApprovals={pendingApprovals}
              pendingQuestions={pendingQuestions}
              settings={miniHud}
              collabScene={collabScene}
              activeRoom={activeRoom}
              dark={dark}
              multiSelectedAgentIds={multiSelectedAgentIds}
              onClearMultiSelect={() => setMultiSelectedAgentIds([])}
              onDispatchParallel={handleDispatchParallel}
              onLaunchArena={handleLaunchArena}
              onClose={smoothClosePanel}
              onOpenTask={(taskId) => handleSummonMain({ taskId })}
              onOpenRoom={(roomId) => handleSummonMain({ botGroupId: roomId })}
              onOpenSettings={() => handleSummonMain({ openSettingsTab: 'miniHud' })}
              onResolveApproval={handleResolveApproval}
              onResolveQuestion={handleResolveQuestion}
              onSelectAgent={(id) => setSelectedAgentId(id)}
              onQuickSend={handleQuickSend}
              onCreateQuickSession={handleCreateQuickSession}
              onSendRoomMessage={handleSendRoomMessage}
              onMergeSubTopic={handleMergeSubTopic}
              onCancelRun={handleCancelRun}
              onPatchSettings={handlePatchMiniHud}
              onInputFocusChange={handleInputFocusChange}
              onDragHandlePointerDown={handleDragStart}
            />
          )}
        </div>
      )}
    </div>
  );
}
