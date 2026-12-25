import type {
  MiniHudSettings,
  ResolveApprovalInput,
  ResolveUserQuestionInput,
  WsEvent
} from '@phasor/protocol';
import { type PointerEvent as ReactPointerEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { api, connectWs } from '../../api';
import { usePhasorStore } from '../../store';
import {
  type HudActivityBubble,
  MiniHudActivityToasts
} from './MiniHudActivityToasts';
import { MiniHudDetailCard, type MiniHudPanelTab } from './MiniHudDetailCard';
import { isFlushEdgeForm, MiniHudSurface } from './MiniHudSurface';
import {
  type MiniHudSessionItem,
  resolveMiniHudAgentSnapshots,
  resolveMiniHudCollabScene
} from './living-bot-meta';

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
  const [panelTab, setPanelTab] = useState<'closed' | MiniHudPanelTab>('closed');
  const [activityBubbles, setActivityBubbles] = useState<HudActivityBubble[]>([]);
  const [hoveringToasts, setHoveringToasts] = useState(false);
  const [prefersDark, setPrefersDark] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)').matches : false
  );
  const ignoreMouseRef = useRef<boolean>(true);
  const dragActiveRef = useRef<boolean>(false);
  const dismissedRunningRef = useRef<Set<string>>(new Set());

  const upsertBubble = useCallback((next: HudActivityBubble) => {
    setActivityBubbles((prev) => {
      const filtered = prev.filter((b) => b.id !== next.id && !(b.taskId === next.taskId && b.phase !== 'completed' && next.phase === 'completed'));
      return [next, ...filtered].slice(0, 3);
    });
  }, []);

  const handleWsActivity = useCallback(
    (evt: WsEvent) => {
      const store = usePhasorStore.getState();
      const getTaskTitle = (taskId: string) =>
        store.tasks.find((t) => t.id === taskId)?.title || (store.locale === 'zh' ? '会话任务' : 'Session');

      if (evt.event === 'run.updated') {
        const run = evt.payload;
        const taskTitle = getTaskTitle(run.taskId);
        if (run.status === 'running') {
          if (dismissedRunningRef.current.has(run.id)) return;
          const nodes = store.nodesByTask[run.taskId] ?? [];
          const last = nodes[nodes.length - 1];
          const detail = cleanSnippet(last?.title || last?.content) || (store.locale === 'zh' ? '正在执行任务...' : 'Running task...');
          upsertBubble({
            id: run.id,
            taskId: run.taskId,
            agentId: run.agentId,
            phase: (last?.type === 'thought' ? 'thinking' : 'running') as HudActivityBubble['phase'],
            taskTitle,
            detailText: detail,
            updatedAt: Date.now()
          });
          return;
        }
        if (run.status === 'completed' || run.status === 'failed' || run.status === 'rate_limited') {
          // Always pop completion/error card even if user dismissed the in-progress bubble
          dismissedRunningRef.current.delete(run.id);
          const nodes = store.nodesByTask[run.taskId] ?? [];
          const latestReply = [...nodes]
            .reverse()
            .find((n) => n.type === 'message' || n.type === 'status' || n.type === 'error');
          const durSec =
            run.startedAt && run.endedAt
              ? Math.max(1, Math.round((Date.parse(run.endedAt) - Date.parse(run.startedAt)) / 1000))
              : null;
          const fallbackDetail =
            run.status === 'completed'
              ? store.locale === 'zh'
                ? '本轮执行已完成，点击进入查看回复与变更'
                : 'Run completed. Click to inspect output & diff.'
              : store.locale === 'zh'
                ? '执行遇到异常，点击进入查看详情'
                : 'Run failed. Click to inspect logs.';
          upsertBubble({
            id: `${run.id}:done`,
            taskId: run.taskId,
            agentId: run.agentId,
            phase: run.status === 'completed' ? 'completed' : 'failed',
            taskTitle,
            detailText: cleanSnippet(latestReply?.content || latestReply?.title) || fallbackDetail,
            durationSec: durSec,
            updatedAt: Date.now()
          });
          return;
        }
        if (run.status === 'cancelled') {
          setActivityBubbles((prev) => prev.filter((b) => b.id !== run.id));
        }
      } else if (evt.event === 'node.appended') {
        const node = evt.payload;
        if (dismissedRunningRef.current.has(node.runId)) return;
        const runs = store.runsByTask[node.taskId] ?? [];
        const activeRun = runs.find((r) => r.id === node.runId && r.status === 'running');
        if (!activeRun) return;
        const detail = cleanSnippet(node.title || node.content);
        if (!detail) return;
        upsertBubble({
          id: activeRun.id,
          taskId: node.taskId,
          agentId: node.agentId || activeRun.agentId,
          phase: node.type === 'thought' ? 'thinking' : 'running',
          taskTitle: getTaskTitle(node.taskId),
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
        upsertBubble({
          id: activeRun.id,
          taskId,
          agentId: activeRun.agentId,
          phase: node?.type === 'thought' ? 'thinking' : 'running',
          taskTitle: getTaskTitle(taskId),
          detailText: detail,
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
        const owner = req.agentId || store.tasks.find((t) => t.id === req.taskId)?.activeAgentId || 'claude';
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

  // Enforce crisp transparent viewport background in Mini HUD window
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

  // Connect to Phasor daemon & live WS stream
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

  // Auto-expire finished/failed toast bubbles after 18s (paused while hovering)
  useEffect(() => {
    if (hoveringToasts) return;
    const hasExpiring = activityBubbles.some(
      (b) => b.phase === 'completed' || b.phase === 'failed'
    );
    if (!hasExpiring) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setActivityBubbles((prev) =>
        prev.filter((b) => {
          if (b.phase !== 'completed' && b.phase !== 'failed') return true;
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
      const taskTitle = tasks.find((t) => t.id === taskId)?.title || taskId;
      const nodes = nodesByTask[taskId] ?? [];
      const last = nodes[nodes.length - 1];
      setActivityBubbles((prev) => {
        if (prev.some((b) => b.id === running.id)) return prev;
        return [
          {
            id: running.id,
            taskId,
            agentId: running.agentId,
            phase: (last?.type === 'thought' ? 'thinking' : 'running') as HudActivityBubble['phase'],
            taskTitle,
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
      if (!dragActiveRef.current) {
        setIgnore(true);
      }
    };

    window.addEventListener('mousemove', onPointerMove, { passive: true });
    document.addEventListener('mouseleave', onMouseLeave);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('mousemove', onPointerMove);
      document.removeEventListener('mouseleave', onMouseLeave);
      window.removeEventListener('blur', onWindowBlur);
      desktop.miniHudSetIgnoreMouseEvents?.(false, false);
    };
  }, []);

  const dark =
    miniHud.skin === 'obsidian' || (miniHud.skin === 'system' && prefersDark);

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
    () => resolveMiniHudCollabScene(snapshots, tasks, botState),
    [snapshots, tasks, botState]
  );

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
        return {
          taskId: t.id,
          agentId: t.activeAgentId,
          title: t.title || t.id,
          status: runningRun ? 'running' : t.status,
          kind: t.kind,
          activeModel: runningRun?.model ?? t.activeModel ?? null,
          runningRunId: runningRun?.id ?? null,
          updatedAt: t.updatedAt,
          parentTaskId: t.parentTaskId ?? null,
          hasPendingApproval: apTaskIds.has(t.id),
          hasPendingQuestion: qTaskIds.has(t.id)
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
  }, [tasks, runsByTask, pendingApprovals, pendingQuestions]);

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
      latestOffset = Math.max(8, Math.min(92, Math.round(startOffset + (delta / screenSpan) * 100)));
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

  const handleOpenMain = (taskId: string | null = null) => {
    if (window.phasorDesktop?.miniHudOpenMain) {
      void window.phasorDesktop.miniHudOpenMain({ taskId });
    } else {
      window.location.href = '/';
    }
  };

  const handleOpenSettings = () => {
    if (window.phasorDesktop?.miniHudOpenMain) {
      void window.phasorDesktop.miniHudOpenMain({ openSettingsTab: 'miniHud' });
    } else {
      window.location.href = '/';
    }
  };

  const handleResolveApproval = async (
    approvalId: string,
    decision: ResolveApprovalInput['decision']
  ) => {
    await api.resolveApproval(approvalId, { decision });
  };

  const handleResolveQuestion = async (
    questionId: string,
    payload: ResolveUserQuestionInput
  ) => {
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

  const handleCreateQuickSession = async (
    agentId: string,
    initialPrompt?: string
  ): Promise<string | null> => {
    const repoPath =
      tasks.find((t) => !t.archived && t.repoPath)?.repoPath ||
      settings.projects[0]?.repoPath ||
      'D:\\Phasor';
    const det = agents.find((a) => a.id === agentId);
    const defaultProfile =
      quotas.find((q) => q.agentId === agentId && q.isDefault) ??
      quotas.find((q) => q.agentId === agentId) ??
      null;
    const title = initialPrompt
      ? initialPrompt.slice(0, 32)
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
    handleOpenMain(taskId);
  };

  const flush = isFlushEdgeForm(miniHud.formFactor);
  const isVerticalEdge = miniHud.edge === 'left' || miniHud.edge === 'right';
  const layoutClass =
    miniHud.edge === 'right'
      ? `flex-row-reverse items-center justify-start py-3 pl-3 ${flush ? 'pr-0' : 'pr-3'}`
      : miniHud.edge === 'left'
        ? `flex-row items-center justify-start py-3 pr-3 ${flush ? 'pl-0' : 'pl-3'}`
        : miniHud.edge === 'top'
          ? `flex-col items-center justify-start px-3 pb-3 ${flush ? 'pt-0' : 'pt-3'}`
          : `flex-col-reverse items-center justify-start px-3 pt-3 ${flush ? 'pb-0' : 'pb-3'}`;

  const handleSelectSurfaceAgent = (id: string) => {
    if (panelTab === 'agent' && selectedAgentId === id) {
      setPanelTab('closed');
      setSelectedAgentId(null);
      return;
    }
    setSelectedAgentId(id);
    setPanelTab('agent');
  };

  const handleToggleOverview = () => {
    if (panelTab === 'sessions') {
      setPanelTab('closed');
      return;
    }
    setPanelTab('sessions');
  };

  // Show completion/error/approval popups even when panel is open; show running progress popups when panel is closed
  const visibleBubbles = useMemo(() => {
    if (panelTab === 'closed') return activityBubbles;
    return activityBubbles.filter((b) => b.phase === 'completed' || b.phase === 'failed');
  }, [activityBubbles, panelTab]);

  return (
    <div
      onMouseDown={(e) => {
        const target = e.target as HTMLElement | null;
        if (!target?.closest('[data-hud-interactive="true"]')) {
          (document.activeElement as HTMLElement | null)?.blur();
          window.phasorDesktop?.miniHudSetIgnoreMouseEvents?.(true, true);
          ignoreMouseRef.current = true;
        }
      }}
      className={`flex h-screen w-screen gap-2.5 overflow-hidden bg-transparent ${layoutClass}`}
    >
      <MiniHudSurface
        snapshots={snapshots}
        settings={miniHud}
        dark={dark}
        selectedAgentId={panelTab === 'agent' ? selectedAgentId : null}
        panelOpen={panelTab !== 'closed'}
        onSelectAgent={handleSelectSurfaceAgent}
        onToggleOverview={handleToggleOverview}
        onOpenMainWindow={() => handleOpenMain(null)}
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
              onDismiss={handleDismissBubble}
              onHoverChange={setHoveringToasts}
            />
          )}

          {panelTab !== 'closed' && (
            <MiniHudDetailCard
              activeTab={panelTab}
              onChangeTab={(nextTab) => setPanelTab(nextTab)}
              snapshot={selectedSnapshot}
              snapshots={snapshots}
              allSessions={allSessions}
              pendingApprovals={pendingApprovals}
              pendingQuestions={pendingQuestions}
              settings={miniHud}
              collabScene={collabScene}
              dark={dark}
              onClose={() => {
                setPanelTab('closed');
                setSelectedAgentId(null);
              }}
              onOpenTask={(taskId) => handleOpenMain(taskId)}
              onOpenSettings={handleOpenSettings}
              onResolveApproval={handleResolveApproval}
              onResolveQuestion={handleResolveQuestion}
              onSelectAgent={(id) => setSelectedAgentId(id)}
              onQuickSend={handleQuickSend}
              onCreateQuickSession={handleCreateQuickSession}
              onCancelRun={handleCancelRun}
              onPatchSettings={handlePatchMiniHud}
              onInputFocusChange={(focused) => window.phasorDesktop?.miniHudSetFocusable?.(focused)}
              onDragHandlePointerDown={handleDragStart}
            />
          )}
        </div>
      )}
    </div>
  );
}
