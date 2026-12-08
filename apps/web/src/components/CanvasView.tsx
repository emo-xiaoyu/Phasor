import type { CanvasAccent, CanvasLayoutPreset } from '@phasor/protocol';
import {
  applyNodeChanges,
  Background,
  MiniMap,
  NodeResizer,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useViewport,
  type Edge,
  type Node,
  type NodeChange,
  type NodeProps
} from '@xyflow/react';
import {
  Check,
  ChevronDown,
  FolderInput,
  GitFork,
  Layers,
  LayoutGrid,
  Map as MapIcon,
  Maximize2,
  Minus,
  Plus,
  Radio,
  Redo2,
  Send,
  Sparkles,
  Trash2,
  Undo2,
  X
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { useI18n } from '../i18n';
import { usePhasorStore } from '../store';
import { AgentBrandIcon } from './AgentBrandIcon';
import { SessionConversationPane } from './SessionConversationPane';

interface SessionWindowData extends Record<string, unknown> {
  taskId: string;
  accent: CanvasAccent;
  minimized: boolean;
}

const ACCENT_ORDER: CanvasAccent[] = ['slate', 'violet', 'sage', 'sky', 'amber', 'rose'];

const ACCENT_HEADER_STYLE: Record<
  CanvasAccent,
  { headerBg: string; border: string; dot: string; activeRing: string }
> = {
  slate: {
    headerBg: 'bg-slate-50/90',
    border: 'border-slate-200/90',
    dot: 'bg-slate-400',
    activeRing: 'ring-sky-400/50 border-sky-300'
  },
  violet: {
    headerBg: 'bg-violet-50/85',
    border: 'border-violet-200/80',
    dot: 'bg-violet-400',
    activeRing: 'ring-violet-400/50 border-violet-300'
  },
  sage: {
    headerBg: 'bg-emerald-50/80',
    border: 'border-emerald-200/80',
    dot: 'bg-emerald-400',
    activeRing: 'ring-emerald-400/50 border-emerald-300'
  },
  sky: {
    headerBg: 'bg-sky-50/85',
    border: 'border-sky-200/80',
    dot: 'bg-sky-400',
    activeRing: 'ring-sky-400/50 border-sky-300'
  },
  amber: {
    headerBg: 'bg-amber-50/85',
    border: 'border-amber-200/80',
    dot: 'bg-amber-400',
    activeRing: 'ring-amber-400/50 border-amber-300'
  },
  rose: {
    headerBg: 'bg-rose-50/85',
    border: 'border-rose-200/80',
    dot: 'bg-rose-400',
    activeRing: 'ring-rose-400/50 border-rose-300'
  }
};

function formatShortTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

function SessionWindowNode({ data }: NodeProps<Node<SessionWindowData>>) {
  const {
    tasks,
    runsByTask,
    nodesByTask,
    agents,
    selectedTaskId,
    canvasItems,
    canvasBroadcastOpen,
    canvasBroadcastTaskIds,
    selectTask,
    setViewMode,
    openProcessTreeInInspector,
    updateCanvasWindow,
    removeTaskFromCanvas,
    toggleCanvasBroadcastTask
  } = usePhasorStore();
  const { t } = useI18n();

  const task = tasks.find((item) => item.id === data.taskId);
  const runs = runsByTask[data.taskId] ?? [];
  const nodes = nodesByTask[data.taskId] ?? [];
  const activeRun = runs.find((r) => r.status === 'running');
  const isSelected = selectedTaskId === data.taskId;
  const isBroadcastTarget = canvasBroadcastTaskIds.includes(data.taskId);

  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(task?.title ?? '');

  useEffect(() => {
    if (task && !editingTitle) {
      setTitleDraft(task.title);
    }
  }, [task?.title, editingTitle, task]);

  if (!task) return null;

  const palette = ACCENT_HEADER_STYLE[data.accent] ?? ACCENT_HEADER_STYLE.slate;
  const agentObj = agents.find((a) => a.id === task.activeAgentId);
  const lastActivityIso =
    nodes[nodes.length - 1]?.createdAt ??
    runs[runs.length - 1]?.startedAt ??
    task.updatedAt;
  const timeText = formatShortTime(lastActivityIso);

  const handleFocusWindow = () => {
    const maxZ = canvasItems.reduce((acc, item) => Math.max(acc, item.zIndex), 0);
    const currentItem = canvasItems.find((item) => item.taskId === task.id);
    if (currentItem && currentItem.zIndex < maxZ) {
      updateCanvasWindow(task.id, { zIndex: maxZ + 1 }, false);
    }
    if (selectedTaskId !== task.id) {
      void selectTask(task.id);
    }
  };

  const handleCycleAccent = () => {
    const idx = ACCENT_ORDER.indexOf(data.accent);
    const next = ACCENT_ORDER[(idx + 1) % ACCENT_ORDER.length] ?? 'slate';
    updateCanvasWindow(task.id, { accent: next }, true);
  };

  const handleSaveTitle = async () => {
    setEditingTitle(false);
    const trimmed = titleDraft.trim();
    if (!trimmed || trimmed === task.title) {
      setTitleDraft(task.title);
      return;
    }
    await api.updateTask(task.id, { title: trimmed });
  };

  return (
    <div
      onMouseDownCapture={handleFocusWindow}
      className={`group/win relative flex h-full w-full flex-col rounded-2xl border bg-white transition-shadow ${
        activeRun
          ? 'phasor-node-running border-sky-300'
          : isSelected
            ? `ring-2 ${palette.activeRing} shadow-[0_18px_40px_-14px_rgba(15,23,42,0.18)]`
            : `${palette.border} shadow-[0_12px_30px_-12px_rgba(15,23,42,0.12)]`
      }`}
    >
      <NodeResizer
        minWidth={420}
        minHeight={data.minimized ? 46 : 360}
        maxWidth={1320}
        maxHeight={1100}
        isVisible
        lineClassName="phasor-resizer-line"
        handleClassName="phasor-resizer-handle"
        onResizeEnd={(_, params) => {
          updateCanvasWindow(
            task.id,
            {
              x: Math.round(params.x),
              y: Math.round(params.y),
              width: Math.round(params.width),
              ...(data.minimized ? {} : { height: Math.round(params.height) })
            },
            true
          );
        }}
      />

      {/* Draggable Tinted Window Header */}
      <div
        className={`phasor-canvas-drag-handle flex h-11 shrink-0 cursor-grab items-center justify-between gap-2 border-b border-slate-200/70 px-3.5 active:cursor-grabbing ${
          palette.headerBg
        } ${data.minimized ? 'rounded-2xl border-b-0' : 'rounded-t-2xl'}`}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {(canvasBroadcastOpen || isBroadcastTarget) && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleCanvasBroadcastTask(task.id);
              }}
              title={t.canvas.selectBroadcastTip}
              className={`nodrag flex h-4 w-4 shrink-0 items-center justify-center rounded border transition ${
                isBroadcastTarget
                  ? 'border-sky-600 bg-sky-600 text-white'
                  : 'border-slate-300 bg-white text-transparent hover:border-sky-400'
              }`}
            >
              <Check className="h-2.5 w-2.5" />
            </button>
          )}

          <span
            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border bg-white shadow-2xs ${
              activeRun ? 'border-sky-300 phasor-orb-pulse' : 'border-slate-200/80'
            }`}
          >
            <AgentBrandIcon agentId={task.activeAgentId} size={13} />
          </span>

          {editingTitle ? (
            <input
              autoFocus
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={() => void handleSaveTitle()}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleSaveTitle();
                } else if (e.key === 'Escape') {
                  setTitleDraft(task.title);
                  setEditingTitle(false);
                }
              }}
              className="nodrag min-w-0 flex-1 rounded-md border border-sky-300 bg-white px-2 py-0.5 text-xs font-semibold text-slate-900 outline-none"
            />
          ) : (
            <span
              onDoubleClick={() => setEditingTitle(true)}
              title={t.canvas.renameTitleTip}
              className="truncate text-[13px] font-semibold text-slate-900"
            >
              {task.title}
            </span>
          )}

          {activeRun ? (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-sky-200 bg-white/90 px-2 py-0.5 text-[10px] font-semibold text-sky-700">
              <span className="h-1.5 w-1.5 rounded-full bg-sky-500 phasor-orb-pulse" />
              <span className="phasor-shimmer-text">{t.trace.runningNow}</span>
            </span>
          ) : (
            <span className="hidden shrink-0 rounded-md bg-white/75 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 sm:inline-block">
              {agentObj?.label ?? task.activeAgentId}
            </span>
          )}
        </div>

        <div className="nodrag flex shrink-0 items-center gap-1">
          {timeText && (
            <span className="mr-1 font-mono text-[10px] text-slate-400">{timeText}</span>
          )}

          <button
            type="button"
            onClick={handleCycleAccent}
            title={t.canvas.cycleColorTip}
            className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 transition hover:bg-white/80"
          >
            <span className={`h-2.5 w-2.5 rounded-full ${palette.dot} ring-1 ring-black/10`} />
          </button>

          <button
            type="button"
            onClick={() => {
              void selectTask(task.id).then(() => openProcessTreeInInspector(null));
            }}
            title={t.canvas.openTreeTip}
            className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 transition hover:bg-white/80 hover:text-sky-600"
          >
            <GitFork className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              void selectTask(task.id).then(() => setViewMode('chat'));
            }}
            title={t.canvas.focusChatTip}
            className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 transition hover:bg-white/80 hover:text-slate-800"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => updateCanvasWindow(task.id, { minimized: !data.minimized }, true)}
            title={data.minimized ? t.canvas.expandTip : t.canvas.minimizeTip}
            className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 transition hover:bg-white/80 hover:text-slate-800"
          >
            {data.minimized ? <ChevronDown className="h-3.5 w-3.5" /> : <Minus className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => removeTaskFromCanvas(task.id)}
            title={t.canvas.removeFromCanvasTip}
            className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Independent Live Conversation Body */}
      {!data.minimized && (
        <div
          className={`nodrag nowheel flex min-h-0 flex-1 flex-col rounded-b-2xl bg-[#F9FAFC] ${
            !isSelected && !activeRun ? 'phasor-canvas-pane-inactive' : ''
          }`}
        >
          <SessionConversationPane task={task} variant="canvas" />
        </div>
      )}
    </div>
  );
}

const nodeTypes = {
  sessionWindow: SessionWindowNode
};

function CanvasWorkspace() {
  const {
    tasks,
    agents,
    settings,
    runsByTask,
    selectedTaskId,
    canvasItems,
    canvasPast,
    canvasFuture,
    canvasShowMinimap,
    canvasShowRelations,
    canvasBroadcastOpen,
    canvasBroadcastTaskIds,
    canvasFocusSeq,
    canvasLayoutVersion,
    ensureCanvasInitialized,
    addTaskToCanvas,
    removeTaskFromCanvas,
    updateCanvasWindow,
    applyCanvasPreset,
    populateActiveToCanvas,
    clearCanvas,
    undoCanvasLayout,
    redoCanvasLayout,
    setCanvasShowMinimap,
    setCanvasShowRelations,
    setCanvasBroadcastOpen,
    toggleCanvasBroadcastTask,
    setCanvasBroadcastTasks,
    selectTask
  } = usePhasorStore();
  const { t } = useI18n();
  const { fitView, fitBounds, zoomIn, zoomOut, zoomTo, screenToFlowPosition } = useReactFlow();
  const viewport = useViewport();

  const [rfNodes, setRfNodes] = useState<Node<SessionWindowData>[]>([]);
  const [openMenu, setOpenMenu] = useState<'sessions' | 'layout' | 'layers' | null>(null);
  const [broadcastPrompt, setBroadcastPrompt] = useState('');
  const [broadcastSending, setBroadcastSending] = useState(false);
  const [creatingQuick, setCreatingQuick] = useState(false);

  const hudRef = useRef<HTMLDivElement>(null);
  const didInitialFitRef = useRef(false);
  const lastHandledFocusSeqRef = useRef<number>(canvasFocusSeq?.seq ?? 0);

  // Initialize canvas with up to 4 active sessions on first visit
  useEffect(() => {
    ensureCanvasInitialized();
  }, [tasks.length, ensureCanvasInitialized]);

  // Close HUD popovers on outside click
  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (hudRef.current && !hudRef.current.contains(e.target as globalThis.Node | null)) {
        setOpenMenu(null);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, []);

  // Keyboard Undo / Redo for canvas layout when not typing
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          redoCanvasLayout();
        } else {
          undoCanvasLayout();
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redoCanvasLayout();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [undoCanvasLayout, redoCanvasLayout]);

  // Synchronize React Flow controlled nodes whenever store layout version or task membership changes
  const canvasTaskSignature = canvasItems
    .map((i) => `${i.taskId}:${i.accent}:${i.minimized}:${i.zIndex}`)
    .join('|');

  useEffect(() => {
    const validIds = new Set(tasks.map((item) => item.id));
    const nextNodes: Node<SessionWindowData>[] = canvasItems
      .filter((item) => validIds.has(item.taskId))
      .map((item) => ({
        id: item.taskId,
        type: 'sessionWindow',
        position: { x: item.x, y: item.y },
        dragHandle: '.phasor-canvas-drag-handle',
        style: {
          width: item.width,
          height: item.minimized ? 46 : item.height,
          zIndex: item.zIndex
        },
        data: {
          taskId: item.taskId,
          accent: item.accent,
          minimized: item.minimized
        }
      }));
    setRfNodes(nextNodes);

    if (!didInitialFitRef.current && nextNodes.length > 0) {
      didInitialFitRef.current = true;
      requestAnimationFrame(() => {
        void fitView({ padding: 0.12, duration: 240 });
      });
    }
  }, [canvasLayoutVersion, canvasTaskSignature, tasks, fitView, canvasItems]);

  // Smooth camera focus strictly once per explicit focus request (sidebar or layer jumper)
  useEffect(() => {
    if (!canvasFocusSeq || canvasFocusSeq.seq === lastHandledFocusSeqRef.current) return;
    lastHandledFocusSeqRef.current = canvasFocusSeq.seq;
    const item = usePhasorStore
      .getState()
      .canvasItems.find((i) => i.taskId === canvasFocusSeq.taskId);
    if (!item) return;
    void fitBounds(
      {
        x: item.x,
        y: item.y,
        width: item.width,
        height: item.minimized ? 46 : item.height
      },
      { padding: 0.18, duration: 320 }
    );
  }, [canvasFocusSeq, fitBounds]);

  // Optional delegation / shared-workspace relation beams
  const edges = useMemo<Edge[]>(() => {
    if (!canvasShowRelations || canvasItems.length < 2) return [];
    const byRepo = new Map<string, string[]>();
    for (const item of canvasItems) {
      const tObj = tasks.find((x) => x.id === item.taskId);
      if (!tObj) continue;
      const list = byRepo.get(tObj.repoPath) ?? [];
      list.push(tObj.id);
      byRepo.set(tObj.repoPath, list);
    }

    const result: Edge[] = [];
    for (const group of byRepo.values()) {
      if (group.length < 2) continue;
      const sourceId = group[0];
      for (let i = 1; i < group.length; i++) {
        const targetId = group[i];
        const targetRunning = (runsByTask[targetId] ?? []).some((r) => r.status === 'running');
        result.push({
          id: `rel-${sourceId}-${targetId}`,
          source: sourceId,
          target: targetId,
          type: 'smoothstep',
          className: targetRunning ? 'phasor-laser-edge' : undefined,
          style: {
            stroke: targetRunning ? '#0ea5e9' : '#cbd5e1',
            strokeWidth: targetRunning ? 2.4 : 1.5
          }
        });
      }
    }
    return result;
  }, [canvasShowRelations, canvasItems, tasks, runsByTask]);

  const handleNodesChange = (changes: NodeChange<Node<SessionWindowData>>[]) => {
    setRfNodes((nds) => applyNodeChanges(changes, nds));
  };

  const handleQuickNewSession = async () => {
    if (creatingQuick) return;
    setCreatingQuick(true);
    try {
      const preferredAgent =
        agents.find((a) => a.mode === 'cli' && a.authStatus === 'ready') ??
        agents.find((a) => a.available) ??
        agents[0];
      const activeTask = tasks.find((item) => item.id === selectedTaskId);
      const repoPath =
        activeTask?.repoPath ??
        settings.projects[0]?.repoPath ??
        'D:\\Phasor';
      const agentId = preferredAgent?.id ?? 'simulator';
      const created = await api.createTask({
        title: `${t.canvas.newSessionDefaultTitle} ${tasks.length + 1}`,
        description: '',
        repoPath,
        useWorktree: settings.git.defaultUseWorktree,
        activeAgentId: agentId,
        activeProfileId: null,
        activeModel: preferredAgent?.defaultModel ?? null,
        executionMode: settings.permissions.defaultExecutionMode ?? 'accept-edits',
        reasoningEffort: settings.engines[agentId]?.reasoningEffort ?? 'medium',
        previewUrl: null
      });
      await selectTask(created.id);
      addTaskToCanvas(created.id, undefined, true);
    } finally {
      setCreatingQuick(false);
    }
  };

  const handleApplyPreset = (preset: CanvasLayoutPreset) => {
    applyCanvasPreset(preset);
    setOpenMenu(null);
    requestAnimationFrame(() => {
      void fitView({ padding: 0.12, duration: 280 });
    });
  };

  const handleBroadcastSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const prompt = broadcastPrompt.trim();
    if (!prompt || broadcastSending) return;
    const targets = tasks.filter((item) => canvasBroadcastTaskIds.includes(item.id));
    if (targets.length === 0) return;
    setBroadcastSending(true);
    try {
      await Promise.all(
        targets.map((target) =>
          api.startRun(target.id, {
            prompt,
            model: target.activeModel ?? null,
            executionMode: target.executionMode ?? 'accept-edits',
            reasoningEffort: target.reasoningEffort ?? 'medium'
          })
        )
      );
      setBroadcastPrompt('');
    } finally {
      setBroadcastSending(false);
    }
  };

  const onDragOver = (e: React.DragEvent) => {
    if (e.dataTransfer.types.includes('application/phasor-task-id')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    }
  };

  const onDrop = (e: React.DragEvent) => {
    const taskId = e.dataTransfer.getData('application/phasor-task-id');
    if (!taskId) return;
    e.preventDefault();
    const pos = screenToFlowPosition({ x: e.clientX, y: e.clientY });
    addTaskToCanvas(taskId, pos, true);
  };

  const zoomPercent = Math.round(viewport.zoom * 100);
  const onCanvasIds = new Set(canvasItems.map((i) => i.taskId));
  const showBroadcastBar = canvasBroadcastOpen || canvasBroadcastTaskIds.length >= 2;

  return (
    <div
      ref={hudRef}
      onDragOver={onDragOver}
      onDrop={onDrop}
      className="phasor-grid-bg relative flex flex-1 flex-col overflow-hidden"
    >
      <div className="flex-1">
        <ReactFlow
          nodes={rfNodes}
          edges={edges}
          nodeTypes={nodeTypes}
          onNodesChange={handleNodesChange}
          onNodeDragStop={(_, node) => {
            updateCanvasWindow(
              node.id,
              { x: Math.round(node.position.x), y: Math.round(node.position.y) },
              true
            );
          }}
          minZoom={0.2}
          maxZoom={1.6}
          panOnScroll
          zoomOnPinch
          zoomOnScroll={false}
          zoomOnDoubleClick={false}
          proOptions={{ hideAttribution: true }}
        >
          <Background color="#cbd5e1" gap={26} size={1.2} />

          {canvasShowMinimap && rfNodes.length > 0 && (
            <MiniMap
              pannable
              zoomable
              position="bottom-right"
              style={{ marginBottom: 68, marginRight: 18 }}
              className="!rounded-2xl !border !border-slate-200/90 !bg-white/95 !shadow-[0_12px_32px_-10px_rgba(15,23,42,0.16)] !backdrop-blur-md"
              nodeColor={(n) => {
                const isRun = (runsByTask[n.id] ?? []).some((r) => r.status === 'running');
                if (isRun) return '#bae6fd';
                return n.id === selectedTaskId ? '#cbd5e1' : '#e2e8f0';
              }}
              nodeStrokeColor={(n) => (n.id === selectedTaskId ? '#0ea5e9' : '#94a3b8')}
              nodeStrokeWidth={2}
              nodeBorderRadius={8}
              maskColor="rgba(241, 245, 249, 0.65)"
            />
          )}
        </ReactFlow>
      </div>

      {/* Empty Canvas Welcome Overlay */}
      {rfNodes.length === 0 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
          <div className="phasor-card pointer-events-auto max-w-md rounded-2xl p-6 text-center">
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-50 text-sky-600">
              <Sparkles className="h-5 w-5" />
            </div>
            <h3 className="text-sm font-semibold text-slate-900">{t.canvas.emptyCanvasTitle}</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
              {t.canvas.emptyCanvasDesc}
            </p>
            <div className="mt-4 flex items-center justify-center gap-2">
              {tasks.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    populateActiveToCanvas();
                    requestAnimationFrame(() => void fitView({ padding: 0.12, duration: 280 }));
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition hover:border-sky-300 hover:text-sky-700"
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  {t.canvas.populateRecentBtn}
                </button>
              )}
              <button
                type="button"
                disabled={creatingQuick}
                onClick={() => void handleQuickNewSession()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-slate-800 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                {t.canvas.quickNewSession}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Multi-Window Concurrent Broadcast Bar */}
      {showBroadcastBar && rfNodes.length > 0 && (
        <div className="pointer-events-none absolute right-0 bottom-20 left-0 z-20 flex justify-center px-4">
          <form
            onSubmit={handleBroadcastSend}
            className="phasor-animate-in pointer-events-auto w-full max-w-2xl rounded-2xl border border-sky-200/90 bg-white/95 p-2.5 shadow-[0_16px_40px_-12px_rgba(14,165,233,0.22)] backdrop-blur-xl"
          >
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1 text-[11px]">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 font-semibold text-sky-700">
                  <Radio className="h-3.5 w-3.5" />
                  {t.canvas.broadcastTitle}
                </span>
                <span className="rounded-full bg-sky-50 px-2 py-0.5 font-medium text-sky-700">
                  {t.canvas.broadcastSelectedCount.replace('{n}', String(canvasBroadcastTaskIds.length))}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCanvasBroadcastTasks(canvasItems.map((i) => i.taskId))}
                  className="text-sky-600 hover:underline"
                >
                  {t.canvas.broadcastSelectAll}
                </button>
                <button
                  type="button"
                  onClick={() => setCanvasBroadcastTasks([])}
                  className="text-slate-400 hover:text-slate-700"
                >
                  {t.canvas.broadcastClear}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCanvasBroadcastOpen(false);
                    setCanvasBroadcastTasks([]);
                  }}
                  className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <input
                value={broadcastPrompt}
                onChange={(e) => setBroadcastPrompt(e.target.value)}
                placeholder={
                  canvasBroadcastTaskIds.length === 0
                    ? t.canvas.broadcastNeedSelect
                    : t.canvas.broadcastPlaceholder
                }
                className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-800 outline-none focus:border-sky-400 focus:bg-white"
              />
              <button
                type="submit"
                disabled={
                  broadcastSending ||
                  !broadcastPrompt.trim() ||
                  canvasBroadcastTaskIds.length === 0
                }
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400"
              >
                <Send className="h-3.5 w-3.5" />
                {t.canvas.broadcastSendBtn}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Bottom-Center Floating Dual-Pill Control Dock */}
      <div className="pointer-events-none absolute right-0 bottom-5 left-0 z-20 flex items-center justify-center gap-2.5 px-4">
        {/* Undo / Redo Pill */}
        <div className="apple-glass-pill pointer-events-auto flex items-center gap-0.5 rounded-full p-1">
          <button
            type="button"
            disabled={canvasPast.length === 0}
            onClick={undoCanvasLayout}
            title={t.canvas.undoTip}
            className="flex h-8 w-8 items-center justify-center rounded-full text-slate-600 transition hover:bg-slate-100 hover:text-slate-950 disabled:opacity-35 disabled:hover:bg-transparent"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={canvasFuture.length === 0}
            onClick={redoCanvasLayout}
            title={t.canvas.redoTip}
            className="flex h-8 w-8 items-center justify-center rounded-full text-slate-600 transition hover:bg-slate-100 hover:text-slate-950 disabled:opacity-35 disabled:hover:bg-transparent"
          >
            <Redo2 className="h-4 w-4" />
          </button>
        </div>

        {/* Main Action Pill */}
        <div className="apple-glass-pill pointer-events-auto relative flex items-center gap-1 rounded-full p-1">
          <button
            type="button"
            disabled={creatingQuick}
            onClick={() => void handleQuickNewSession()}
            title={t.canvas.quickNewSession}
            className="flex h-8 w-8 items-center justify-center rounded-full text-slate-700 transition hover:bg-slate-100 hover:text-slate-950 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
          </button>

          {/* Manage Sessions Popover */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'sessions' ? null : 'sessions'))}
              title={t.canvas.manageSessionsTip}
              className={`flex h-8 w-8 items-center justify-center rounded-full transition ${
                openMenu === 'sessions'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-950'
              }`}
            >
              <FolderInput className="h-4 w-4" />
            </button>

            {openMenu === 'sessions' && (
              <div className="phasor-animate-in absolute bottom-full left-1/2 mb-2.5 w-72 -translate-x-1/2 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl">
                <div className="mb-1.5 flex items-center justify-between px-2 pt-1 text-[11px] font-semibold text-slate-700">
                  <span>{t.canvas.manageSessionsTitle}</span>
                  <span className="font-mono text-slate-400">
                    {canvasItems.length}/{tasks.length}
                  </span>
                </div>
                <div className="max-h-64 space-y-0.5 overflow-y-auto">
                  {tasks.map((task) => {
                    const onCanvas = onCanvasIds.has(task.id);
                    return (
                      <button
                        key={task.id}
                        type="button"
                        onClick={() => {
                          if (onCanvas) {
                            removeTaskFromCanvas(task.id);
                          } else {
                            addTaskToCanvas(task.id, undefined, true);
                          }
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition ${
                          onCanvas ? 'bg-sky-50/80 text-slate-900' : 'text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <AgentBrandIcon agentId={task.activeAgentId} size={13} />
                          <span className="truncate font-medium">{task.title}</span>
                        </div>
                        {onCanvas && (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700">
                            <Check className="h-2.5 w-2.5" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-1.5 border-t border-slate-100 pt-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      populateActiveToCanvas();
                      setOpenMenu(null);
                      requestAnimationFrame(() => void fitView({ padding: 0.12, duration: 280 }));
                    }}
                    className="flex-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-200/70"
                  >
                    {t.canvas.loadActiveBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      clearCanvas();
                      setOpenMenu(null);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-medium text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3 w-3" />
                    {t.canvas.clearCanvasBtn}
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => void fitView({ padding: 0.12, duration: 280 })}
            title={t.canvas.fitViewTip}
            className="flex h-8 w-8 items-center justify-center rounded-full text-slate-700 transition hover:bg-slate-100 hover:text-slate-950"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>

          {/* Auto Layout Grid */}
          <div className="relative">
            <button
              type="button"
              onClick={() => handleApplyPreset('grid-2x2')}
              onContextMenu={(e) => {
                e.preventDefault();
                setOpenMenu((m) => (m === 'layout' ? null : 'layout'));
              }}
              title={t.canvas.autoLayoutTip}
              className="flex h-8 w-8 items-center justify-center rounded-full text-slate-700 transition hover:bg-slate-100 hover:text-slate-950"
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'layout' ? null : 'layout'))}
              title={t.canvas.autoLayoutTip}
              className="absolute -right-0.5 -bottom-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 hover:text-slate-900"
            >
              <ChevronDown className="h-2.5 w-2.5" />
            </button>

            {openMenu === 'layout' && (
              <div className="phasor-animate-in absolute bottom-full left-1/2 mb-2.5 w-44 -translate-x-1/2 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl text-xs">
                <button
                  type="button"
                  onClick={() => handleApplyPreset('grid-2x2')}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-medium text-slate-700 hover:bg-sky-50 hover:text-sky-900"
                >
                  <LayoutGrid className="h-3.5 w-3.5 text-sky-600" />
                  {t.canvas.layoutGrid2x2}
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyPreset('columns-2')}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-medium text-slate-700 hover:bg-sky-50 hover:text-sky-900"
                >
                  <LayoutGrid className="h-3.5 w-3.5 text-violet-600" />
                  {t.canvas.layoutCols2}
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyPreset('grid-3col')}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-medium text-slate-700 hover:bg-sky-50 hover:text-sky-900"
                >
                  <LayoutGrid className="h-3.5 w-3.5 text-emerald-600" />
                  {t.canvas.layoutGrid3}
                </button>
              </div>
            )}
          </div>

          <span className="mx-0.5 h-4 w-px bg-slate-200" />

          <button
            type="button"
            onClick={() => setCanvasBroadcastOpen(!canvasBroadcastOpen)}
            title={t.canvas.broadcastTip}
            className={`relative flex h-8 w-8 items-center justify-center rounded-full transition ${
              canvasBroadcastOpen || canvasBroadcastTaskIds.length > 0
                ? 'bg-sky-50 text-sky-600 ring-1 ring-sky-200'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950'
            }`}
          >
            <Radio className="h-3.5 w-3.5" />
            {canvasBroadcastTaskIds.length > 0 && (
              <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-sky-600 px-1 text-[9px] font-bold text-white">
                {canvasBroadcastTaskIds.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setCanvasShowRelations(!canvasShowRelations)}
            title={t.canvas.relationsTip}
            className={`flex h-8 w-8 items-center justify-center rounded-full transition ${
              canvasShowRelations
                ? 'bg-violet-50 text-violet-600 ring-1 ring-violet-200'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950'
            }`}
          >
            <GitFork className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Bottom-Right Viewport HUD (Layers + MiniMap Toggle + Zoom Controls) */}
      <div className="apple-glass-pill pointer-events-auto absolute right-4.5 bottom-5 z-20 flex items-center gap-1 rounded-full p-1">
        <div className="relative">
          <button
            type="button"
            onClick={() => setOpenMenu((m) => (m === 'layers' ? null : 'layers'))}
            title={t.canvas.layersTip}
            className={`flex h-8 w-8 items-center justify-center rounded-full transition ${
              openMenu === 'layers'
                ? 'bg-slate-100 text-slate-950'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950'
            }`}
          >
            <Layers className="h-4 w-4" />
          </button>

          {openMenu === 'layers' && (
            <div className="phasor-animate-in absolute right-0 bottom-full mb-2.5 w-64 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl">
              <div className="mb-1 px-2 pt-1 text-[11px] font-semibold text-slate-700">
                {t.canvas.layersTitle} ({canvasItems.length})
              </div>
              <div className="max-h-60 space-y-0.5 overflow-y-auto">
                {canvasItems.map((item) => {
                  const task = tasks.find((x) => x.id === item.taskId);
                  if (!task) return null;
                  const isRunning = (runsByTask[task.id] ?? []).some((r) => r.status === 'running');
                  return (
                    <button
                      key={task.id}
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        addTaskToCanvas(task.id, undefined, true);
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition ${
                        selectedTaskId === task.id
                          ? 'bg-sky-50 font-semibold text-sky-900'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${
                            isRunning ? 'bg-sky-500 animate-pulse' : 'bg-slate-300'
                          }`}
                        />
                        <AgentBrandIcon agentId={task.activeAgentId} size={13} />
                        <span className="truncate">{task.title}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setCanvasShowMinimap(!canvasShowMinimap)}
          title={t.canvas.minimapTip}
          className={`flex h-8 w-8 items-center justify-center rounded-full transition ${
            canvasShowMinimap
              ? 'bg-slate-900 text-white'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950'
          }`}
        >
          <MapIcon className="h-4 w-4" />
        </button>

        <span className="mx-0.5 h-4 w-px bg-slate-200" />

        <button
          type="button"
          onClick={() => void zoomOut({ duration: 180 })}
          title={t.canvas.zoomOutTip}
          className="flex h-8 w-7 items-center justify-center rounded-full text-slate-600 transition hover:bg-slate-100 hover:text-slate-950"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={() => void zoomTo(1, { duration: 200 })}
          title={t.canvas.zoomResetTip}
          className="min-w-10 rounded-full px-1.5 py-1 text-center font-mono text-[11px] font-medium text-slate-700 transition hover:bg-slate-100"
        >
          {zoomPercent}%
        </button>

        <button
          type="button"
          onClick={() => void zoomIn({ duration: 180 })}
          title={t.canvas.zoomInTip}
          className="flex h-8 w-7 items-center justify-center rounded-full text-slate-600 transition hover:bg-slate-100 hover:text-slate-950"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

export function CanvasView() {
  return (
    <ReactFlowProvider>
      <CanvasWorkspace />
    </ReactFlowProvider>
  );
}
