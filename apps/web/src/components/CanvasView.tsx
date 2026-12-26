import type { CanvasAccent, CanvasLayoutPreset } from '@phasor/protocol';
import {
  applyNodeChanges,
  Background,
  BaseEdge,
  type Connection,
  type Edge,
  EdgeLabelRenderer,
  type EdgeProps,
  getSmoothStepPath,
  Handle,
  MiniMap,
  type Node,
  type NodeChange,
  type NodeProps,
  NodeResizer,
  Position,
  ReactFlow,
  ReactFlowProvider,
  SelectionMode,
  useReactFlow,
  useStore as useRfStore,
  useViewport
} from '@xyflow/react';
import {
  AlignHorizontalJustifyCenter,
  AlignStartHorizontal,
  AlignStartVertical,
  ArrowRightLeft,
  Check,
  ChevronDown,
  CornerDownRight,
  FileDiff,
  FolderInput,
  GitBranch,
  GitFork,
  Globe,
  Grid,
  Hand,
  HelpCircle,
  Layers,
  LayoutGrid,
  Magnet,
  Map as MapIcon,
  Maximize2,
  Minus,
  Pause,
  Pencil,
  Pin,
  Play,
  Plus,
  Radio,
  Redo2,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Square,
  StickyNote,
  Trash2,
  Undo2,
  Workflow,
  X
} from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { useI18n } from '../i18n';
import {
  type CanvasQuickJumpItem,
  computeSnapAlignment,
  filterCanvasQuickJumpItems,
  getContainedTaskIdsInSection,
  isRectCenteredInViewport
} from '../lib/canvas-geometry';
import { parseUnifiedDiffFiles } from '../lib/diff-utils';
import { usePhasorStore } from '../store';
import { AgentBrandIcon } from './AgentBrandIcon';
import {
  BrowserWidgetNode,
  type CanvasWidgetNodeData,
  FileDiffWidgetNode,
  PinnedPreviewNode,
  SectionFrameNode,
  StickyNoteNode
} from './CanvasNodes';
import { ContextMenu, type ContextMenuEntry, type ContextMenuState } from './ContextMenu';
import { computeTaskContextUsage } from './ContextUsageRing';
import { SessionConversationPane } from './SessionConversationPane';

interface SessionWindowData extends Record<string, unknown> {
  taskId: string;
  accent: CanvasAccent;
  minimized: boolean;
  onHeaderContextMenu?: (e: React.MouseEvent, taskId: string) => void;
  onSpotlightToggle?: (taskId: string) => void;
  onFocusCenter?: (taskId: string) => void;
  onRevealRelatedTasks?: (anchorTaskId: string, relatedTaskIds: string[]) => void;
}

const ACCENT_ORDER: CanvasAccent[] = ['slate', 'violet', 'sage', 'sky', 'amber', 'rose'];

const ACCENT_HEADER_STYLE: Record<
  CanvasAccent,
  {
    headerBg: string;
    border: string;
    dot: string;
    activeRing: string;
    labelZh: string;
    labelEn: string;
  }
> = {
  slate: {
    headerBg: 'bg-slate-50/90',
    border: 'border-slate-200/90',
    dot: 'bg-slate-400',
    activeRing: 'ring-sky-400/50 border-sky-300',
    labelZh: '石墨灰',
    labelEn: 'Slate'
  },
  violet: {
    headerBg: 'bg-violet-50/85',
    border: 'border-violet-200/80',
    dot: 'bg-violet-400',
    activeRing: 'ring-violet-400/50 border-violet-300',
    labelZh: '紫罗兰',
    labelEn: 'Violet'
  },
  sage: {
    headerBg: 'bg-emerald-50/80',
    border: 'border-emerald-200/80',
    dot: 'bg-emerald-400',
    activeRing: 'ring-emerald-400/50 border-emerald-300',
    labelZh: '翡翠绿',
    labelEn: 'Sage'
  },
  sky: {
    headerBg: 'bg-sky-50/85',
    border: 'border-sky-200/80',
    dot: 'bg-sky-400',
    activeRing: 'ring-sky-400/50 border-sky-300',
    labelZh: '天空蓝',
    labelEn: 'Sky'
  },
  amber: {
    headerBg: 'bg-amber-50/85',
    border: 'border-amber-200/80',
    dot: 'bg-amber-400',
    activeRing: 'ring-amber-400/50 border-amber-300',
    labelZh: '琥珀黄',
    labelEn: 'Amber'
  },
  rose: {
    headerBg: 'bg-rose-50/85',
    border: 'border-rose-200/80',
    dot: 'bg-rose-400',
    activeRing: 'ring-rose-400/50 border-rose-300',
    labelZh: '玫瑰红',
    labelEn: 'Rose'
  }
};

const SEMANTIC_ZOOM_THRESHOLD = 0.55;

function formatShortTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

const EMPTY_RUNS: ReturnType<typeof usePhasorStore.getState>['runsByTask'][string] = [];
const EMPTY_NODES: ReturnType<typeof usePhasorStore.getState>['nodesByTask'][string] = [];

const selectSemanticOverview = (s: { transform: [number, number, number] }) =>
  s.transform[2] < SEMANTIC_ZOOM_THRESHOLD;
const selectZoomPercent = (s: { transform: [number, number, number] }) =>
  Math.round(s.transform[2] * 100);

const CanvasZoomPercentText = memo(function CanvasZoomPercentText() {
  const zoomPercent = useRfStore(selectZoomPercent);
  return <>{zoomPercent}%</>;
});

const CanvasSemanticOverviewBadge = memo(function CanvasSemanticOverviewBadge({
  isZh
}: {
  isZh: boolean;
}) {
  const isSemanticOverview = useRfStore(selectSemanticOverview);
  if (!isSemanticOverview) return null;
  return (
    <div className="apple-glass-pill pointer-events-auto inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium text-sky-700">
      <Sparkles className="h-3 w-3" />
      <span>{isZh ? '全景摘要模式' : 'Overview LOD'}</span>
    </div>
  );
});

const CanvasSnapGuidesOverlay = memo(function CanvasSnapGuidesOverlay({
  guides
}: {
  guides: { vertical: number[]; horizontal: number[] };
}) {
  const viewport = useViewport();
  return (
    <svg
      className="pointer-events-none absolute inset-0 z-30 h-full w-full overflow-visible"
      aria-hidden="true"
    >
      {guides.vertical.map((gx) => {
        const sx = gx * viewport.zoom + viewport.x;
        return (
          <line
            key={`v-${gx}`}
            x1={sx}
            y1={0}
            x2={sx}
            y2="100%"
            stroke="#0ea5e9"
            strokeWidth={1.25}
            strokeDasharray="4 4"
            strokeOpacity={0.85}
          />
        );
      })}
      {guides.horizontal.map((gy) => {
        const sy = gy * viewport.zoom + viewport.y;
        return (
          <line
            key={`h-${gy}`}
            x1={0}
            y1={sy}
            x2="100%"
            y2={sy}
            stroke="#0ea5e9"
            strokeWidth={1.25}
            strokeDasharray="4 4"
            strokeOpacity={0.85}
          />
        );
      })}
    </svg>
  );
});

const SessionWindowNode = memo(function SessionWindowNode({
  data,
  selected: rfSelected
}: NodeProps<Node<SessionWindowData>>) {
  const taskId = data.taskId;
  const task = usePhasorStore((s) => s.tasks.find((item) => item.id === taskId));
  const runs = usePhasorStore((s) => s.runsByTask[taskId] ?? EMPTY_RUNS);
  const nodes = usePhasorStore((s) => s.nodesByTask[taskId] ?? EMPTY_NODES);
  const pendingApproval = usePhasorStore((s) => s.approvals.find((a) => a.taskId === taskId));
  const pendingQuestion = usePhasorStore((s) =>
    s.questions.find((q) => q.taskId === taskId && q.status === 'pending')
  );
  const agents = usePhasorStore((s) => s.agents);
  const providers = usePhasorStore((s) => s.settings.providers);
  const isStoreSelected = usePhasorStore((s) => s.selectedTaskId === taskId);
  const canvasBroadcastOpen = usePhasorStore((s) => s.canvasBroadcastOpen);
  const isBroadcastTarget = usePhasorStore((s) => s.canvasBroadcastTaskIds.includes(taskId));
  const selectTask = usePhasorStore((s) => s.selectTask);
  const setViewMode = usePhasorStore((s) => s.setViewMode);
  const openProcessTreeInInspector = usePhasorStore((s) => s.openProcessTreeInInspector);
  const updateCanvasWindow = usePhasorStore((s) => s.updateCanvasWindow);
  const removeTaskFromCanvas = usePhasorStore((s) => s.removeTaskFromCanvas);
  const toggleCanvasBroadcastTask = usePhasorStore((s) => s.toggleCanvasBroadcastTask);
  const insertTextIntoComposer = usePhasorStore((s) => s.insertTextIntoComposer);
  const stopRun = usePhasorStore((s) => s.stopRun);

  const { t, locale } = useI18n();
  const isZh = locale === 'zh';
  const isSemanticOverview = useRfStore(selectSemanticOverview);

  const tasks = usePhasorStore((s) => s.tasks);
  const selectedTaskId = usePhasorStore((s) => s.selectedTaskId);
  const parentTask = task?.parentTaskId
    ? tasks.find((item) => item.id === task.parentTaskId)
    : undefined;
  const childSubTopics = useMemo(
    () => (task ? tasks.filter((item) => item.parentTaskId === task.id && !item.archived) : []),
    [tasks, task]
  );
  const selectedTaskObj = selectedTaskId
    ? tasks.find((item) => item.id === selectedTaskId)
    : undefined;
  const isRelatedFamilyMember = Boolean(
    task &&
      selectedTaskId &&
      selectedTaskId !== task.id &&
      (task.parentTaskId === selectedTaskId ||
        selectedTaskObj?.parentTaskId === task.id ||
        (task.parentTaskId && task.parentTaskId === selectedTaskObj?.parentTaskId))
  );
  const activeRun = runs.find((r) => r.status === 'running');
  const isSelected = isStoreSelected || Boolean(rfSelected);

  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(task?.title ?? '');
  const [dropActive, setDropActive] = useState(false);
  const [quickBusy, setQuickBusy] = useState(false);
  const windowRef = useRef<HTMLDivElement | null>(null);
  const lastAutoCenterAtRef = useRef(0);
  const pointerDownInComposerAtRef = useRef(0);

  useEffect(() => {
    if (task && !editingTitle) {
      setTitleDraft(task.title);
    }
  }, [task?.title, editingTitle, task]);

  if (!task) return null;

  const palette = ACCENT_HEADER_STYLE[data.accent] ?? ACCENT_HEADER_STYLE.slate;
  const agentObj = agents.find((a) => a.id === task.activeAgentId);
  const lastActivityIso =
    nodes[nodes.length - 1]?.createdAt ?? runs[runs.length - 1]?.startedAt ?? task.updatedAt;
  const timeText = formatShortTime(lastActivityIso);
  const latestNode = nodes[nodes.length - 1];
  const ctxUsage = computeTaskContextUsage(task, runs, providers);

  const handleFocusWindow = () => {
    const { canvasItems: latestCanvasItems, selectedTaskId: currentSelectedId } =
      usePhasorStore.getState();
    const maxZ = latestCanvasItems.reduce((acc, item) => Math.max(acc, item.zIndex), 0);
    const currentItem = latestCanvasItems.find((item) => item.taskId === task.id);
    if (currentItem && currentItem.zIndex < maxZ) {
      updateCanvasWindow(task.id, { zIndex: maxZ + 1 }, false);
    }
    if (currentSelectedId !== task.id) {
      void selectTask(task.id);
    }
  };

  const isWindowCenteredInViewport = () => {
    const el = windowRef.current;
    const flowEl = el?.closest('.react-flow') as HTMLElement | null;
    if (!el || !flowEl) return false;
    return isRectCenteredInViewport(el.getBoundingClientRect(), flowEl.getBoundingClientRect());
  };

  const triggerAutoCenterIfNeeded = () => {
    const now = Date.now();
    if (now - lastAutoCenterAtRef.current < 350) return;
    if (isWindowCenteredInViewport()) return;
    lastAutoCenterAtRef.current = now;
    data.onFocusCenter?.(task.id);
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

  const handleWindowDragOver = (e: React.DragEvent) => {
    if (
      e.dataTransfer.types.includes('application/phasor-file-path') ||
      e.dataTransfer.types.includes('application/phasor-sticky-text') ||
      e.dataTransfer.types.includes('application/phasor-message-text')
    ) {
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = 'copy';
      if (!dropActive) setDropActive(true);
    }
  };

  const handleWindowDrop = (e: React.DragEvent) => {
    const filePath = e.dataTransfer.getData('application/phasor-file-path');
    const stickyText = e.dataTransfer.getData('application/phasor-sticky-text');
    const messageText = e.dataTransfer.getData('application/phasor-message-text');
    if (!filePath && !stickyText && !messageText) return;
    e.preventDefault();
    e.stopPropagation();
    setDropActive(false);
    if (filePath) {
      insertTextIntoComposer(task.id, `@${filePath} `);
    } else if (messageText) {
      insertTextIntoComposer(task.id, messageText);
    } else if (stickyText) {
      insertTextIntoComposer(task.id, stickyText);
    }
    void selectTask(task.id);
  };

  return (
    <div
      ref={windowRef}
      style={{ contain: 'layout style' }}
      onMouseDownCapture={(e) => {
        handleFocusWindow();
        const target = e.target as HTMLElement | null;
        if (target?.closest('textarea')) {
          pointerDownInComposerAtRef.current = Date.now();
        }
      }}
      onClick={(e) => {
        const target = e.target as HTMLElement | null;
        if (!target) return;
        const textarea = target.closest('textarea') as HTMLTextAreaElement | null;
        if (textarea) {
          if (textarea.selectionStart !== textarea.selectionEnd) return;
          handleFocusWindow();
          triggerAutoCenterIfNeeded();
          return;
        }
        if (
          target.closest('form') &&
          !target.closest('button, a, input, select, [contenteditable="true"]')
        ) {
          handleFocusWindow();
          triggerAutoCenterIfNeeded();
        }
      }}
      onFocusCapture={(e) => {
        const target = e.target as HTMLElement | null;
        if (
          target?.tagName === 'TEXTAREA' &&
          Date.now() - pointerDownInComposerAtRef.current >= 250
        ) {
          handleFocusWindow();
          triggerAutoCenterIfNeeded();
        }
      }}
      onDoubleClick={(e) => {
        const target = e.target as HTMLElement | null;
        if (
          target?.closest(
            'button, a, input, select, [contenteditable="true"], [data-title-span="1"]'
          )
        ) {
          return;
        }
        const textarea = target?.closest('textarea') as HTMLTextAreaElement | null;
        if (textarea && textarea.value.trim().length > 0 && isWindowCenteredInViewport()) {
          return;
        }
        e.stopPropagation();
        handleFocusWindow();
        lastAutoCenterAtRef.current = Date.now();
        data.onFocusCenter?.(task.id);
      }}
      onDragOver={handleWindowDragOver}
      onDragLeave={() => setDropActive(false)}
      onDrop={handleWindowDrop}
      className={`group/win relative flex h-full w-full flex-col rounded-2xl border bg-white transition-shadow ${
        dropActive
          ? 'border-sky-500 ring-4 ring-sky-400/35'
          : pendingApproval
            ? 'border-amber-400 ring-2 ring-amber-400/40'
            : activeRun
              ? 'phasor-node-running border-sky-300'
              : isSelected
                ? `ring-2 ${palette.activeRing} shadow-[0_18px_40px_-14px_rgba(15,23,42,0.18)]`
                : isRelatedFamilyMember
                  ? 'border-indigo-300 ring-2 ring-indigo-300/45 shadow-[0_16px_36px_-14px_rgba(79,70,229,0.22)]'
                  : `${palette.border} shadow-[0_12px_30px_-12px_rgba(15,23,42,0.12)]`
      }`}
    >
      {/* Left Target & Right Source Pipeline Handles */}
      <Handle
        type="target"
        position={Position.Left}
        className="!h-3.5 !w-3.5 !border-2 !border-white !bg-sky-500 opacity-0 shadow-sm transition-opacity group-hover/win:opacity-100"
        title={isZh ? '接收上游交接或流水线连线' : 'Receive handover or pipeline edge'}
      />
      <Handle
        type="source"
        position={Position.Right}
        className="!h-3.5 !w-3.5 !border-2 !border-white !bg-violet-500 opacity-0 shadow-sm transition-opacity group-hover/win:opacity-100"
        title={
          isZh
            ? '拖拽连线到另一窗口触发交接或自动流水线'
            : 'Drag to another window for Handover or Auto-Pipeline'
        }
      />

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
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          data.onHeaderContextMenu?.(e, task.id);
        }}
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
              data-title-span="1"
              onDoubleClick={(e) => {
                e.stopPropagation();
                setEditingTitle(true);
              }}
              title={t.canvas.renameTitleTip}
              className="truncate text-[13px] font-semibold text-slate-900"
            >
              {task.title}
            </span>
          )}

          {parentTask && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                data.onRevealRelatedTasks?.(task.id, [parentTask.id]);
              }}
              title={`${t.canvas.jumpToParentTip}: ${parentTask.title}`}
              className="nodrag inline-flex max-w-[140px] shrink-0 items-center gap-1 rounded-full border border-indigo-200/90 bg-indigo-50/90 px-2 py-0.5 text-[10px] font-medium text-indigo-700 transition hover:border-indigo-300 hover:bg-indigo-100"
            >
              <CornerDownRight className="h-2.5 w-2.5 shrink-0" />
              <span className="truncate">{parentTask.title}</span>
            </button>
          )}

          {!parentTask && childSubTopics.length > 0 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                data.onRevealRelatedTasks?.(
                  task.id,
                  childSubTopics.map((c) => c.id)
                );
              }}
              title={t.canvas.revealSubTopicsTip}
              className="nodrag inline-flex shrink-0 items-center gap-1 rounded-full border border-indigo-200/90 bg-indigo-50/90 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 transition hover:border-indigo-300 hover:bg-indigo-100"
            >
              <GitFork className="h-2.5 w-2.5 shrink-0" />
              <span>
                {t.canvas.parentTopicBadge} · {childSubTopics.length}
              </span>
            </button>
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
            {data.minimized ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <Minus className="h-3.5 w-3.5" />
            )}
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

      {/* Semantic Zoom (LOD Summary Card when zoomed out < 55%) OR Full Live Conversation */}
      {!data.minimized &&
        (isSemanticOverview ? (
          <div
            onClick={() => data.onSpotlightToggle?.(task.id)}
            className="nodrag flex min-h-0 flex-1 cursor-pointer flex-col justify-between gap-4 rounded-b-2xl bg-[var(--surface-inspector)] p-6"
          >
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-slate-200 bg-white shadow-sm">
                  <AgentBrandIcon agentId={task.activeAgentId} size={28} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xl font-bold text-slate-900">{task.title}</div>
                  <div className="mt-0.5 flex items-center gap-2 text-sm text-slate-500">
                    <span>{agentObj?.label ?? task.activeAgentId}</span>
                    {task.branchName && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-600">
                        <GitBranch className="h-3.5 w-3.5" />
                        {task.branchName}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200/80 bg-white p-4 text-base text-slate-700">
                <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-400">
                  {activeRun
                    ? isZh
                      ? '正在执行'
                      : 'Running'
                    : isZh
                      ? '最新动态'
                      : 'Latest Activity'}
                </div>
                <div className="line-clamp-3 font-medium">
                  {latestNode?.title ||
                    latestNode?.content?.slice(0, 140) ||
                    (isZh ? '点击放大查看会话详情' : 'Click to zoom in')}
                </div>
              </div>
            </div>

            <div className="space-y-3">
              {pendingApproval && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="flex items-center justify-between gap-3 rounded-xl border-2 border-amber-300 bg-amber-50 p-3.5"
                >
                  <div className="flex min-w-0 items-center gap-2 text-sm font-bold text-amber-900">
                    <ShieldAlert className="h-5 w-5 shrink-0 text-amber-600" />
                    <span className="truncate">{pendingApproval.title}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      disabled={quickBusy}
                      onClick={async () => {
                        setQuickBusy(true);
                        try {
                          await api.resolveApproval(pendingApproval.id, { decision: 'reject' });
                        } finally {
                          setQuickBusy(false);
                        }
                      }}
                      className="rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-sm font-semibold text-rose-700 hover:bg-rose-50"
                    >
                      {isZh ? '拒绝' : 'Reject'}
                    </button>
                    <button
                      type="button"
                      disabled={quickBusy}
                      onClick={async () => {
                        setQuickBusy(true);
                        try {
                          await api.resolveApproval(pendingApproval.id, { decision: 'allow_once' });
                        } finally {
                          setQuickBusy(false);
                        }
                      }}
                      className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700"
                    >
                      {isZh ? '允许' : 'Approve'}
                    </button>
                  </div>
                </div>
              )}

              {pendingQuestion && (
                <div className="flex items-center justify-between gap-2 rounded-xl border-2 border-violet-300 bg-violet-50 p-3.5 text-sm font-bold text-violet-900">
                  <span className="flex items-center gap-2 truncate">
                    <HelpCircle className="h-5 w-5 shrink-0 text-violet-600" />
                    <span className="truncate">
                      {pendingQuestion.title || (isZh ? '等待用户回答问题' : 'Waiting for answer')}
                    </span>
                  </span>
                  <span className="shrink-0 rounded-lg bg-violet-600 px-3 py-1 text-xs text-white">
                    {isZh ? '点击放大回答' : 'Zoom to Answer'}
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between gap-3">
                <div className="flex flex-1 items-center gap-2">
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200">
                    <div
                      className="h-full rounded-full bg-sky-500 transition-all"
                      style={{ width: `${Math.min(100, ctxUsage?.percent ?? 0)}%` }}
                    />
                  </div>
                  <span className="font-mono text-xs font-semibold text-slate-500">
                    {ctxUsage?.percent ?? 0}%
                  </span>
                </div>
                {activeRun && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void stopRun(activeRun.id);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                  >
                    <Square className="h-3 w-3 fill-current" />
                    {isZh ? '停止' : 'Stop'}
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div
            className={`nodrag nowheel flex min-h-0 flex-1 flex-col rounded-b-2xl bg-[var(--surface-inspector)] ${
              !isSelected && !activeRun ? 'phasor-canvas-pane-inactive' : ''
            }`}
          >
            <SessionConversationPane task={task} variant="canvas" />
          </div>
        ))}
    </div>
  );
});

const nodeTypes = {
  sessionWindow: SessionWindowNode,
  stickyWidget: StickyNoteNode,
  previewWidget: PinnedPreviewNode,
  sectionWidget: SectionFrameNode,
  fileDiffWidget: FileDiffWidgetNode,
  browserWidget: BrowserWidgetNode
};

interface OpticalPipelineEdgeData extends Record<string, unknown> {
  pipelineId: string;
  enabled: boolean;
  pulsing: boolean;
  promptPrefix?: string;
  isZh: boolean;
  onTriggerNow: (id: string) => void;
  onEditPrompt: (id: string) => void;
  onToggle: (id: string) => void;
}

function OpticalPipelineEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data
}: EdgeProps<Edge<OpticalPipelineEdgeData>>) {
  const [edgePath, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: 16
  });
  const enabled = data?.enabled ?? true;
  const pulsing = Boolean(data?.pulsing && enabled);
  const isZh = data?.isZh ?? true;
  const shortPrefix = data?.promptPrefix?.trim()
    ? data.promptPrefix.trim().slice(0, 18) + (data.promptPrefix.trim().length > 18 ? '…' : '')
    : isZh
      ? '自动流水线'
      : 'Auto-Pipe';

  return (
    <>
      {pulsing && (
        <path
          d={edgePath}
          fill="none"
          stroke="#a78bfa"
          strokeWidth={7}
          strokeOpacity={0.25}
          className="pointer-events-none"
        />
      )}
      <BaseEdge
        id={id}
        path={edgePath}
        style={{
          stroke: enabled ? (pulsing ? '#7c3aed' : '#8b5cf6') : '#cbd5e1',
          strokeWidth: enabled ? (pulsing ? 3 : 2.4) : 1.6,
          strokeDasharray: enabled ? undefined : '6 4'
        }}
      />
      {pulsing && (
        <circle
          r="4.5"
          fill="#7c3aed"
          stroke="#ffffff"
          strokeWidth="1.5"
          className="pointer-events-none"
        >
          <animateMotion dur="1.5s" repeatCount="indefinite" path={edgePath} />
        </circle>
      )}
      <EdgeLabelRenderer>
        <div
          style={{
            position: 'absolute',
            transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
            pointerEvents: 'all'
          }}
          className="nodrag nopan group/edge inline-flex items-center gap-1 rounded-full border border-violet-200/90 bg-white/95 px-2 py-0.5 text-[10px] font-semibold shadow-sm backdrop-blur-xs transition hover:border-violet-400"
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              !enabled ? 'bg-slate-300' : pulsing ? 'bg-violet-600 animate-ping' : 'bg-violet-500'
            }`}
          />
          <span className={enabled ? 'text-violet-700' : 'text-slate-400'}>
            {enabled ? shortPrefix : isZh ? '已暂停' : 'Paused'}
          </span>
          {data && (
            <span className="ml-0.5 hidden items-center gap-0.5 group-hover/edge:inline-flex">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  data.onTriggerNow(data.pipelineId);
                }}
                title={isZh ? '立即触发一次流转' : 'Run pipeline once now'}
                className="rounded p-0.5 text-emerald-600 hover:bg-emerald-50"
              >
                <Play className="h-2.5 w-2.5 fill-current" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  data.onEditPrompt(data.pipelineId);
                }}
                title={isZh ? '编辑流水线提示词模板' : 'Edit pipeline prompt template'}
                className="rounded p-0.5 text-slate-500 hover:bg-slate-100 hover:text-violet-700"
              >
                <Pencil className="h-2.5 w-2.5" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  data.onToggle(data.pipelineId);
                }}
                title={
                  enabled ? (isZh ? '暂停自动触发' : 'Pause') : isZh ? '恢复自动触发' : 'Resume'
                }
                className="rounded p-0.5 text-slate-500 hover:bg-slate-100 hover:text-amber-600"
              >
                {enabled ? <Pause className="h-2.5 w-2.5" /> : <Play className="h-2.5 w-2.5" />}
              </button>
            </span>
          )}
        </div>
      </EdgeLabelRenderer>
    </>
  );
}

interface SubtopicRelationEdgeData extends Record<string, unknown> {
  parentTaskId: string;
  childTaskId: string;
  kindLabel: string;
  running: boolean;
  highlighted: boolean;
  focusTip: string;
  onFocusChild: (taskId: string) => void;
}

function SubtopicRelationEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data
}: EdgeProps<Edge<SubtopicRelationEdgeData>>) {
  const [edgePath, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: 18
  });
  const running = Boolean(data?.running);
  const highlighted = Boolean(data?.highlighted);
  const stroke = running ? '#0ea5e9' : highlighted ? '#4f46e5' : '#818cf8';

  return (
    <>
      {(running || highlighted) && (
        <path
          d={edgePath}
          fill="none"
          stroke={running ? '#38bdf8' : '#a5b4fc'}
          strokeWidth={6}
          strokeOpacity={0.25}
          className="pointer-events-none"
        />
      )}
      <BaseEdge
        id={id}
        path={edgePath}
        style={{
          stroke,
          strokeWidth: running || highlighted ? 2.4 : 1.8,
          strokeDasharray: running ? undefined : '5 3'
        }}
      />
      {running && (
        <circle
          r="4"
          fill="#0ea5e9"
          stroke="#ffffff"
          strokeWidth="1.5"
          className="pointer-events-none"
        >
          <animateMotion dur="1.6s" repeatCount="indefinite" path={edgePath} />
        </circle>
      )}
      {data && (
        <EdgeLabelRenderer>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              data.onFocusChild(data.childTaskId);
            }}
            title={data.focusTip}
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
              pointerEvents: 'all'
            }}
            className={`nodrag nopan inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold shadow-2xs backdrop-blur-xs transition ${
              running
                ? 'border-sky-300 bg-sky-50/95 text-sky-700 hover:border-sky-400'
                : highlighted
                  ? 'border-indigo-300 bg-indigo-50/95 text-indigo-700 hover:border-indigo-400'
                  : 'border-indigo-200/80 bg-white/95 text-indigo-600 hover:border-indigo-300 hover:bg-indigo-50'
            }`}
          >
            <GitBranch className="h-2.5 w-2.5 shrink-0" />
            <span>{data.kindLabel}</span>
          </button>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

const edgeTypes = {
  opticalPipeline: OpticalPipelineEdge,
  subtopicRelation: SubtopicRelationEdge
};

function CanvasWorkspace() {
  const {
    tasks,
    agents,
    settings,
    runsByTask,
    diffByTask,
    approvals,
    questions,
    selectedTaskId,
    canvasItems,
    canvasWidgets,
    canvasPipelines,
    canvasBoards,
    activeCanvasBoardId,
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
    commitCanvasPositions,
    applyCanvasPreset,
    applyCanvasRepoClusterLayout,
    batchUpdateCanvasWindows,
    populateActiveToCanvas,
    clearCanvas,
    undoCanvasLayout,
    redoCanvasLayout,
    setCanvasShowMinimap,
    setCanvasShowRelations,
    setCanvasBroadcastOpen,
    toggleCanvasBroadcastTask,
    setCanvasBroadcastTasks,
    addCanvasWidget,
    updateCanvasWidget,
    addCanvasPipeline,
    removeCanvasPipeline,
    toggleCanvasPipeline,
    updateCanvasPipeline,
    triggerCanvasPipelineNow,
    setCanvasBoardViewport,
    createCanvasBoard,
    switchCanvasBoard,
    renameCanvasBoard,
    deleteCanvasBoard,
    pinFileToCanvas,
    openFileInInspector,
    requestCanvasFocus,
    selectTask,
    setViewMode,
    stopRun
  } = usePhasorStore();
  const { t, locale } = useI18n();
  const isZh = locale === 'zh';
  const {
    fitView,
    fitBounds,
    zoomIn,
    zoomOut,
    zoomTo,
    setViewport,
    getViewport,
    screenToFlowPosition
  } = useReactFlow();

  const [rfNodes, setRfNodes] = useState<Node[]>([]);
  const [openMenu, setOpenMenu] = useState<'sessions' | 'layout' | 'layers' | null>(null);
  const [broadcastPrompt, setBroadcastPrompt] = useState('');
  const [broadcastSending, setBroadcastSending] = useState(false);
  const [creatingQuick, setCreatingQuick] = useState(false);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [snapGuides, setSnapGuides] = useState<{ vertical: number[]; horizontal: number[] }>({
    vertical: [],
    horizontal: []
  });
  const [aggregateDiffOpen, setAggregateDiffOpen] = useState(false);
  const [aggregateDiffLoading, setAggregateDiffLoading] = useState(false);
  const [spotlightTaskId, setSpotlightTaskId] = useState<string | null>(null);
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [quickJumpOpen, setQuickJumpOpen] = useState(false);
  const [quickJumpQuery, setQuickJumpQuery] = useState('');
  const [quickJumpIdx, setQuickJumpIdx] = useState(0);
  const [connectPromptDraft, setConnectPromptDraft] = useState('');
  const [pulseClock, setPulseClock] = useState(() => Date.now());
  const [pendingConnect, setPendingConnect] = useState<{
    sourceTaskId: string;
    targetTaskId: string;
  } | null>(null);
  const [canvasCtx, setCanvasCtx] = useState<ContextMenuState<
    | { kind: 'pane'; flowPos: { x: number; y: number } }
    | { kind: 'window'; taskId: string }
    | { kind: 'multi'; taskIds: string[] }
    | { kind: 'edge'; pipelineId: string }
    | { kind: 'board'; boardId: string; boardName: string }
  > | null>(null);

  const hudRef = useRef<HTMLDivElement>(null);
  const canvasContainerRef = useRef<HTMLDivElement>(null);
  const didInitialFitRef = useRef(false);
  const lastHandledFocusSeqRef = useRef<number>(canvasFocusSeq?.seq ?? 0);
  const sectionDragOriginRef = useRef<Record<string, { x: number; y: number; childIds: string[] }>>(
    {}
  );
  const lastBoardIdRef = useRef<string>(activeCanvasBoardId);
  const rfNodesRef = useRef<Node[]>(rfNodes);
  rfNodesRef.current = rfNodes;
  const spotlightTaskIdRef = useRef<string | null>(spotlightTaskId);
  spotlightTaskIdRef.current = spotlightTaskId;
  const rfApiRef = useRef({ fitView, fitBounds, setViewport, getViewport });
  rfApiRef.current = { fitView, fitBounds, setViewport, getViewport };

  // Allow Ctrl/Cmd + mouse wheel (and trackpad pinch) to zoom the canvas viewport even when
  // the pointer is hovering inside a `.nowheel` scrollable area (such as a session card or composer).
  // Coalesce high-frequency wheel events into a single animation frame and debounce viewport persistence.
  useEffect(() => {
    const container = canvasContainerRef.current;
    if (!container) return;
    let rafId: number | null = null;
    let persistTimer: number | null = null;
    let pendingDelta = 0;
    let lastClientX = 0;
    let lastClientY = 0;

    const flushZoom = () => {
      rafId = null;
      if (pendingDelta === 0) return;
      const clampedDelta = Math.max(-300, Math.min(300, pendingDelta));
      pendingDelta = 0;

      const rect = container.getBoundingClientRect();
      const pointerX = lastClientX - rect.left;
      const pointerY = lastClientY - rect.top;
      const vp = rfApiRef.current.getViewport();
      const factor = 2 ** (-clampedDelta * 0.002);
      const nextZoom = Math.min(1.6, Math.max(0.2, vp.zoom * factor));
      if (Math.abs(nextZoom - vp.zoom) < 1e-4) return;

      const scaleRatio = nextZoom / vp.zoom;
      const nextViewport = {
        x: pointerX - (pointerX - vp.x) * scaleRatio,
        y: pointerY - (pointerY - vp.y) * scaleRatio,
        zoom: nextZoom
      };
      void rfApiRef.current.setViewport(nextViewport, { duration: 0 });

      if (persistTimer !== null) {
        window.clearTimeout(persistTimer);
      }
      persistTimer = window.setTimeout(() => {
        persistTimer = null;
        setCanvasBoardViewport(
          usePhasorStore.getState().activeCanvasBoardId,
          rfApiRef.current.getViewport()
        );
      }, 200);
    };

    const onWheel = (e: WheelEvent) => {
      if (e.defaultPrevented || (!e.ctrlKey && !e.metaKey) || e.deltaY === 0) return;
      const target = e.target instanceof Element ? e.target : null;
      if (!target?.closest('.nowheel')) return;

      e.preventDefault();
      e.stopPropagation();

      const rawDelta =
        e.deltaMode === 1
          ? e.deltaY * 16
          : e.deltaMode === 2
            ? e.deltaY * container.clientHeight
            : e.deltaY;
      pendingDelta += rawDelta;
      lastClientX = e.clientX;
      lastClientY = e.clientY;

      if (rafId === null) {
        rafId = window.requestAnimationFrame(flushZoom);
      }
    };

    container.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      container.removeEventListener('wheel', onWheel);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (persistTimer !== null) window.clearTimeout(persistTimer);
    };
  }, [setCanvasBoardViewport]);

  // Refresh pulse visual state shortly after pipeline triggers so optical beam gracefully settles
  useEffect(() => {
    const hasFreshPulse = canvasPipelines.some(
      (p) => p.lastTriggeredAt && Date.now() - p.lastTriggeredAt < 12000
    );
    if (!hasFreshPulse) return;
    const id = window.setInterval(() => setPulseClock(Date.now()), 2000);
    return () => window.clearInterval(id);
  }, [canvasPipelines]);

  // Restore per-board saved viewport (pan & zoom) when switching between Multi-Boards
  useEffect(() => {
    if (lastBoardIdRef.current === activeCanvasBoardId) return;
    lastBoardIdRef.current = activeCanvasBoardId;
    const board = usePhasorStore.getState().canvasBoards.find((b) => b.id === activeCanvasBoardId);
    requestAnimationFrame(() => {
      if (board?.viewport) {
        void setViewport(board.viewport, { duration: 240 });
      } else {
        void fitView({ padding: 0.12, duration: 240 });
      }
    });
  }, [activeCanvasBoardId, setViewport, fitView]);

  useEffect(() => {
    ensureCanvasInitialized();
  }, [tasks.length, ensureCanvasInitialized]);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (hudRef.current && !hudRef.current.contains(e.target as globalThis.Node | null)) {
        setOpenMenu(null);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, []);

  const handleFocusSessionWindow = useCallback(
    (taskId: string) => {
      const items = usePhasorStore.getState().canvasItems;
      const item = items.find((i) => i.taskId === taskId);
      if (!item) return;
      const maxZ = items.reduce((acc, i) => Math.max(acc, i.zIndex), 0);
      if (item.zIndex < maxZ) {
        updateCanvasWindow(taskId, { zIndex: maxZ + 1 }, false);
      }
      void selectTask(taskId);
      setSpotlightTaskId(taskId);
      void rfApiRef.current.fitBounds(
        {
          x: item.x,
          y: item.y,
          width: item.width,
          height: item.minimized ? 46 : item.height
        },
        { padding: 0.09, duration: 280 }
      );
    },
    [selectTask, updateCanvasWindow]
  );

  const handleFocusMiniMapNode = useCallback(
    (node: Node) => {
      if (node.type === 'sessionWindow') {
        handleFocusSessionWindow(node.id);
        return;
      }
      const width =
        typeof node.measured?.width === 'number'
          ? node.measured.width
          : typeof node.style?.width === 'number'
            ? node.style.width
            : 420;
      const height =
        typeof node.measured?.height === 'number'
          ? node.measured.height
          : typeof node.style?.height === 'number'
            ? node.style.height
            : 320;
      void rfApiRef.current.fitBounds(
        {
          x: node.position.x,
          y: node.position.y,
          width,
          height
        },
        { padding: 0.12, duration: 280 }
      );
    },
    [handleFocusSessionWindow]
  );

  const handleMiniMapClick = useCallback(
    (_event: React.MouseEvent, position: { x: number; y: number }) => {
      const items = usePhasorStore.getState().canvasItems;
      if (items.length === 0) return;
      const directHit = items.find((item) => {
        const h = item.minimized ? 46 : item.height;
        return (
          position.x >= item.x &&
          position.x <= item.x + item.width &&
          position.y >= item.y &&
          position.y <= item.y + h
        );
      });
      if (directHit) {
        requestAnimationFrame(() => handleFocusSessionWindow(directHit.taskId));
        return;
      }
      let nearest = items[0];
      let bestDistSq = Number.POSITIVE_INFINITY;
      for (const item of items) {
        const h = item.minimized ? 46 : item.height;
        const cx = item.x + item.width / 2;
        const cy = item.y + h / 2;
        const dx = position.x - cx;
        const dy = position.y - cy;
        const distSq = dx * dx + dy * dy;
        if (distSq < bestDistSq) {
          bestDistSq = distSq;
          nearest = item;
        }
      }
      if (nearest) {
        requestAnimationFrame(() => handleFocusSessionWindow(nearest.taskId));
      }
    },
    [handleFocusSessionWindow]
  );

  const handleSpotlightToggle = useCallback(
    (taskId: string) => {
      if (spotlightTaskIdRef.current === taskId && rfApiRef.current.getViewport().zoom > 0.72) {
        setSpotlightTaskId(null);
        void rfApiRef.current.fitView({ padding: 0.14, duration: 280 });
        return;
      }
      handleFocusSessionWindow(taskId);
    },
    [handleFocusSessionWindow]
  );

  const handleRevealRelatedTasks = useCallback(
    (anchorTaskId: string, relatedTaskIds: string[]) => {
      if (relatedTaskIds.length === 0) return;
      const currentItems = usePhasorStore.getState().canvasItems;
      const anchor = currentItems.find((i) => i.taskId === anchorTaskId);
      const onCanvasSet = new Set(currentItems.map((i) => i.taskId));
      const missingIds = relatedTaskIds.filter((id) => !onCanvasSet.has(id));

      if (missingIds.length > 0) {
        const baseX = anchor ? anchor.x + anchor.width + 90 : 120;
        const baseY = anchor ? anchor.y : 80;
        missingIds.forEach((relId, idx) => {
          addTaskToCanvas(relId, { x: baseX, y: baseY + idx * 460 }, false);
        });
      }

      const targetId = missingIds[0] ?? relatedTaskIds[0];
      if (targetId) {
        requestAnimationFrame(() => handleFocusSessionWindow(targetId));
      }
    },
    [addTaskToCanvas, handleFocusSessionWindow]
  );

  // Keyboard shortcuts: Space+Drag Hand Pan, Ctrl+K Quick-Jump, Undo/Redo, Ctrl+0 FitView, 1-9 jump
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickJumpOpen((open) => {
          if (!open) {
            setQuickJumpQuery('');
            setQuickJumpIdx(0);
          }
          return !open;
        });
        return;
      }
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      if (e.code === 'Space' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setSpaceHeld(true);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redoCanvasLayout();
        else undoCanvasLayout();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redoCanvasLayout();
      } else if ((e.metaKey || e.ctrlKey) && e.key === '0') {
        e.preventDefault();
        setSpotlightTaskId(null);
        void fitView({ padding: 0.12, duration: 260 });
      } else if (!e.metaKey && !e.ctrlKey && !e.altKey && /^[1-9]$/.test(e.key)) {
        const idx = Number(e.key) - 1;
        const item = usePhasorStore.getState().canvasItems[idx];
        if (item) {
          e.preventDefault();
          void selectTask(item.taskId);
          requestCanvasFocus(item.taskId);
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpaceHeld(false);
      }
    };
    const onBlur = () => setSpaceHeld(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [undoCanvasLayout, redoCanvasLayout, fitView, selectTask, requestCanvasFocus]);

  const handleHeaderContextMenu = useCallback((e: React.MouseEvent, taskId: string) => {
    const selectedWinIds = rfNodesRef.current
      .filter((n) => n.type === 'sessionWindow' && n.selected)
      .map((n) => n.id);
    if (selectedWinIds.length >= 2 && selectedWinIds.includes(taskId)) {
      setCanvasCtx({
        x: e.clientX,
        y: e.clientY,
        data: { kind: 'multi', taskIds: selectedWinIds }
      });
    } else {
      setCanvasCtx({ x: e.clientX, y: e.clientY, data: { kind: 'window', taskId } });
    }
  }, []);

  const canvasTaskSignature = canvasItems
    .map((i) => `${i.taskId}:${i.accent}:${i.minimized}:${i.zIndex}`)
    .join('|');
  const canvasWidgetSignature = canvasWidgets
    .map((w) => `${w.id}:${w.kind}:${w.accent}:${w.collapsed ? 1 : 0}:${w.width}x${w.height}`)
    .join('|');

  useEffect(() => {
    const { canvasItems: latestItems, canvasWidgets: latestWidgets } = usePhasorStore.getState();
    const validIds = new Set(tasks.map((item) => item.id));
    const sectionNodes: Node<CanvasWidgetNodeData>[] = latestWidgets
      .filter((w) => w.kind === 'section')
      .map((w) => ({
        id: w.id,
        type: 'sectionWidget',
        position: { x: w.x, y: w.y },
        dragHandle: '.phasor-canvas-drag-handle',
        selectable: true,
        style: {
          width: w.width,
          height: w.collapsed ? 46 : w.height,
          zIndex: -5
        },
        data: { widgetId: w.id }
      }));

    const sessionNodes: Node<SessionWindowData>[] = latestItems
      .filter((item) => validIds.has(item.taskId))
      .map((item) => ({
        id: item.taskId,
        type: 'sessionWindow',
        position: { x: item.x, y: item.y },
        dragHandle: '.phasor-canvas-drag-handle',
        style: {
          width: item.width,
          height: item.minimized ? 46 : item.height,
          zIndex: item.zIndex + 10
        },
        data: {
          taskId: item.taskId,
          accent: item.accent,
          minimized: item.minimized,
          onHeaderContextMenu: handleHeaderContextMenu,
          onSpotlightToggle: handleSpotlightToggle,
          onFocusCenter: handleFocusSessionWindow,
          onRevealRelatedTasks: handleRevealRelatedTasks
        }
      }));

    const cardWidgets: Node<CanvasWidgetNodeData>[] = latestWidgets
      .filter((w) => w.kind !== 'section')
      .map((w) => ({
        id: w.id,
        type:
          w.kind === 'preview'
            ? 'previewWidget'
            : w.kind === 'file-diff'
              ? 'fileDiffWidget'
              : w.kind === 'browser'
                ? 'browserWidget'
                : 'stickyWidget',
        position: { x: w.x, y: w.y },
        dragHandle: '.phasor-canvas-drag-handle',
        style: {
          width: w.width,
          height: w.height,
          zIndex: 25
        },
        data: { widgetId: w.id }
      }));

    const nextNodes: Node[] = [...sectionNodes, ...sessionNodes, ...cardWidgets];
    setRfNodes(nextNodes);

    if (!didInitialFitRef.current && nextNodes.length > 0) {
      didInitialFitRef.current = true;
      requestAnimationFrame(() => {
        void rfApiRef.current.fitView({ padding: 0.12, duration: 240 });
      });
    }
  }, [
    canvasLayoutVersion,
    canvasTaskSignature,
    canvasWidgetSignature,
    tasks,
    handleHeaderContextMenu,
    handleSpotlightToggle,
    handleFocusSessionWindow
  ]);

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

  // Combine live Auto-Pipeline edges + optional shared-workspace relation beams
  const handleEditPipelinePrompt = useCallback(
    (pipelineId: string) => {
      const pipe = usePhasorStore.getState().canvasPipelines.find((p) => p.id === pipelineId);
      if (!pipe) return;
      const next = window.prompt(
        isZh
          ? '编辑自动流水线前置提示词模板（留空使用默认交接头）：'
          : 'Edit Auto-Pipeline prompt prefix template (empty for default):',
        pipe.promptPrefix ?? ''
      );
      if (next === null) return;
      updateCanvasPipeline(pipelineId, { promptPrefix: next.trim() || undefined });
    },
    [isZh, updateCanvasPipeline]
  );

  const edges = useMemo<Edge[]>(() => {
    const result: Edge[] = [];
    const onCanvasSet = new Set(canvasItems.map((i) => i.taskId));

    for (const pipe of canvasPipelines) {
      if (!onCanvasSet.has(pipe.sourceTaskId) || !onCanvasSet.has(pipe.targetTaskId)) continue;
      const srcRunning = (runsByTask[pipe.sourceTaskId] ?? []).some((r) => r.status === 'running');
      const recentlyFired = Boolean(
        pipe.lastTriggeredAt && pulseClock - pipe.lastTriggeredAt < 12000
      );
      result.push({
        id: pipe.id,
        source: pipe.sourceTaskId,
        target: pipe.targetTaskId,
        type: 'opticalPipeline',
        data: {
          pipelineId: pipe.id,
          enabled: pipe.enabled,
          pulsing: srcRunning || recentlyFired,
          promptPrefix: pipe.promptPrefix,
          isZh,
          onTriggerNow: (id: string) => void triggerCanvasPipelineNow(id),
          onEditPrompt: handleEditPipelinePrompt,
          onToggle: toggleCanvasPipeline
        } satisfies OpticalPipelineEdgeData
      });
    }

    const subtopicPairs = new Set<string>();
    const onCanvasTaskIds = new Set(canvasItems.map((i) => i.taskId));
    for (const item of canvasItems) {
      const childTask = tasks.find((x) => x.id === item.taskId);
      if (!childTask?.parentTaskId || !onCanvasTaskIds.has(childTask.parentTaskId)) continue;
      const parentId = childTask.parentTaskId;
      subtopicPairs.add(`${parentId}->${childTask.id}`);
      subtopicPairs.add(`${childTask.id}->${parentId}`);
      const childRunning = (runsByTask[childTask.id] ?? []).some((r) => r.status === 'running');
      const highlighted = selectedTaskId === parentId || selectedTaskId === childTask.id;
      const kindSuffix =
        childTask.subTopicKind === 'fork'
          ? t.canvas.subTopicKindFork
          : childTask.subTopicKind === 'delegate'
            ? t.canvas.subTopicKindDelegate
            : t.canvas.subTopicKindBranch;
      result.push({
        id: `subtopic-${parentId}-${childTask.id}`,
        source: parentId,
        target: childTask.id,
        type: 'subtopicRelation',
        data: {
          parentTaskId: parentId,
          childTaskId: childTask.id,
          kindLabel: `${t.canvas.subTopicLinkPrefix} · ${kindSuffix}`,
          running: childRunning,
          highlighted,
          focusTip: t.canvas.focusSubTopicTip,
          onFocusChild: handleFocusSessionWindow
        } satisfies SubtopicRelationEdgeData
      });
    }

    if (canvasShowRelations && canvasItems.length >= 2) {
      const byRepo = new Map<string, string[]>();
      for (const item of canvasItems) {
        const tObj = tasks.find((x) => x.id === item.taskId);
        if (!tObj) continue;
        const list = byRepo.get(tObj.repoPath) ?? [];
        list.push(tObj.id);
        byRepo.set(tObj.repoPath, list);
      }
      for (const group of byRepo.values()) {
        if (group.length < 2) continue;
        const sourceId = group[0];
        for (let i = 1; i < group.length; i++) {
          const targetId = group[i];
          if (subtopicPairs.has(`${sourceId}->${targetId}`)) continue;
          const targetRunning = (runsByTask[targetId] ?? []).some((r) => r.status === 'running');
          result.push({
            id: `rel-${sourceId}-${targetId}`,
            source: sourceId,
            target: targetId,
            type: 'smoothstep',
            className: targetRunning ? 'phasor-laser-edge' : undefined,
            style: {
              stroke: targetRunning ? '#0ea5e9' : '#cbd5e1',
              strokeWidth: targetRunning ? 2.2 : 1.4
            }
          });
        }
      }
    }
    return result;
  }, [
    canvasShowRelations,
    canvasItems,
    canvasPipelines,
    tasks,
    runsByTask,
    selectedTaskId,
    isZh,
    t.canvas.subTopicLinkPrefix,
    t.canvas.subTopicKindFork,
    t.canvas.subTopicKindDelegate,
    t.canvas.subTopicKindBranch,
    t.canvas.focusSubTopicTip,
    pulseClock,
    handleFocusSessionWindow,
    triggerCanvasPipelineNow,
    handleEditPipelinePrompt,
    toggleCanvasPipeline
  ]);

  const handleNodesChange = (changes: NodeChange<Node>[]) => {
    setRfNodes((nds) => applyNodeChanges(changes, nds));
  };

  const handleQuickNewSession = async (atPos?: { x: number; y: number }) => {
    if (creatingQuick) return;
    setCreatingQuick(true);
    try {
      const preferredAgent =
        agents.find((a) => a.mode === 'cli' && a.authStatus === 'ready') ??
        agents.find((a) => a.available) ??
        agents[0];
      const activeTask = tasks.find((item) => item.id === selectedTaskId);
      const repoPath = activeTask?.repoPath ?? settings.projects[0]?.repoPath ?? 'D:\\Phasor';
      const agentId = preferredAgent?.id ?? 'simulator';
      const created = await api.createTask({
        title: `${t.canvas.newSessionDefaultTitle} ${tasks.length + 1}`,
        description: '',
        repoPath,
        useWorktree: settings.git.defaultUseWorktree,
        activeAgentId: agentId,
        activeProfileId: null,
        activeModel: preferredAgent?.defaultModel ?? null,
        executionMode: settings.permissions.defaultExecutionMode ?? 'full-auto',
        reasoningEffort: settings.engines[agentId]?.reasoningEffort ?? 'medium',
        previewUrl: null
      });
      await selectTask(created.id);
      addTaskToCanvas(created.id, atPos, !atPos);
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
            executionMode: target.executionMode ?? 'full-auto',
            reasoningEffort: target.reasoningEffort ?? 'medium'
          })
        )
      );
      setBroadcastPrompt('');
    } finally {
      setBroadcastSending(false);
    }
  };

  const handleConnect = useCallback((conn: Connection) => {
    if (!conn.source || !conn.target || conn.source === conn.target) return;
    const onCanvasSet = new Set(usePhasorStore.getState().canvasItems.map((i) => i.taskId));
    if (!onCanvasSet.has(conn.source) || !onCanvasSet.has(conn.target)) return;
    setPendingConnect({ sourceTaskId: conn.source, targetTaskId: conn.target });
  }, []);

  const executeOneShotHandover = async (sourceTaskId: string, targetTaskId: string) => {
    const srcTask = tasks.find((tObj) => tObj.id === sourceTaskId);
    const dstTask = tasks.find((tObj) => tObj.id === targetTaskId);
    if (!srcTask || !dstTask) return;
    const srcNodes = usePhasorStore.getState().nodesByTask[sourceTaskId] ?? [];
    const lastMsg = [...srcNodes].reverse().find((n) => n.type === 'message' && n.content.trim());
    const body =
      lastMsg?.content?.trim().slice(0, 6000) ||
      `Upstream task "${srcTask.title}" context handover.`;
    await api.startRun(dstTask.id, {
      prompt: `[Handover ← ${srcTask.title} (${srcTask.activeAgentId})]\n\n${body}`,
      profileId: dstTask.activeProfileId ?? null,
      model: dstTask.activeModel ?? null,
      executionMode: dstTask.executionMode ?? 'full-auto',
      reasoningEffort: dstTask.reasoningEffort ?? 'medium'
    });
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

  const buildCanvasContextMenuItems = (): ContextMenuEntry[] => {
    if (!canvasCtx) return [];
    const { data } = canvasCtx;

    if (data.kind === 'board') {
      return [
        { kind: 'label', label: data.boardName },
        {
          id: 'board-rename',
          label: isZh ? '重命名画布...' : 'Rename Board...',
          icon: <Pencil className="h-3.5 w-3.5 text-slate-500" />,
          onSelect: () => {
            const next = window.prompt(
              isZh ? '输入画布新名称：' : 'New board name:',
              data.boardName
            );
            if (next?.trim()) renameCanvasBoard(data.boardId, next.trim());
          }
        },
        {
          id: 'board-delete',
          label: isZh ? '删除画布' : 'Delete Board',
          icon: <Trash2 className="h-3.5 w-3.5 text-rose-500" />,
          danger: true,
          disabled: canvasBoards.length <= 1,
          onSelect: () => {
            if (
              window.confirm(
                isZh
                  ? `确定删除画布 "${data.boardName}"？（不会删除会话本身）`
                  : `Delete board "${data.boardName}"?`
              )
            ) {
              deleteCanvasBoard(data.boardId);
            }
          }
        }
      ];
    }

    if (data.kind === 'edge') {
      const pipe = canvasPipelines.find((p) => p.id === data.pipelineId);
      if (!pipe) return [];
      return [
        { kind: 'label', label: isZh ? '自动流水线连线' : 'Auto-Pipeline Edge' },
        {
          id: 'edge-run-now',
          label: isZh ? '立即执行一次流转' : 'Run Pipeline Once Now',
          icon: <Play className="h-3.5 w-3.5 text-emerald-600" />,
          accent: 'sky',
          onSelect: () => void triggerCanvasPipelineNow(pipe.id)
        },
        {
          id: 'edge-edit-prompt',
          label: isZh ? '编辑提示词模板...' : 'Edit Prompt Template...',
          icon: <Pencil className="h-3.5 w-3.5 text-violet-600" />,
          onSelect: () => handleEditPipelinePrompt(pipe.id)
        },
        { kind: 'separator' },
        {
          id: 'edge-toggle',
          label: pipe.enabled
            ? isZh
              ? '暂停自动触发'
              : 'Pause Auto-Trigger'
            : isZh
              ? '恢复自动触发'
              : 'Resume Auto-Trigger',
          icon: pipe.enabled ? (
            <Pause className="h-3.5 w-3.5 text-amber-600" />
          ) : (
            <Play className="h-3.5 w-3.5 text-emerald-600" />
          ),
          onSelect: () => toggleCanvasPipeline(pipe.id)
        },
        {
          id: 'edge-delete',
          label: isZh ? '删除连线' : 'Delete Pipeline Edge',
          icon: <Trash2 className="h-3.5 w-3.5 text-rose-500" />,
          danger: true,
          onSelect: () => removeCanvasPipeline(pipe.id)
        }
      ];
    }

    if (data.kind === 'pane') {
      const { flowPos } = data;
      const offCanvasTasks = tasks.filter((tObj) => !onCanvasIds.has(tObj.id) && !tObj.archived);
      return [
        {
          id: 'pane-new-session',
          label: isZh ? '在此处新建会话窗口' : 'New Session Here',
          icon: <Plus className="h-3.5 w-3.5 text-sky-600" />,
          accent: 'sky',
          onSelect: () => void handleQuickNewSession(flowPos)
        },
        ...(offCanvasTasks.length > 0
          ? [
              {
                id: 'pane-add-existing',
                label: isZh ? '添加已有会话到此处' : 'Add Existing Session Here',
                icon: <FolderInput className="h-3.5 w-3.5 text-slate-500" />,
                children: offCanvasTasks.slice(0, 12).map((tObj) => ({
                  id: `pane-add-${tObj.id}`,
                  label: tObj.title,
                  onSelect: () => addTaskToCanvas(tObj.id, flowPos, false)
                }))
              } as ContextMenuEntry
            ]
          : []),
        { kind: 'separator' },
        {
          id: 'pane-new-sticky',
          label: isZh ? '在此处新建便签' : 'Add Sticky Note Here',
          icon: <StickyNote className="h-3.5 w-3.5 text-amber-600" />,
          onSelect: () =>
            addCanvasWidget({
              kind: 'sticky',
              title: isZh ? '架构便签' : 'Sticky Note',
              content: '',
              x: Math.round(flowPos.x),
              y: Math.round(flowPos.y),
              width: 300,
              height: 220,
              accent: 'amber'
            })
        },
        {
          id: 'pane-new-section',
          label: isZh ? '在此处新建分组框 (Section)' : 'Add Section Group Here',
          icon: <Grid className="h-3.5 w-3.5 text-violet-600" />,
          onSelect: () =>
            addCanvasWidget({
              kind: 'section',
              title: isZh ? '协作分组' : 'Group Section',
              x: Math.round(flowPos.x),
              y: Math.round(flowPos.y),
              width: 1320,
              height: 620,
              accent: 'sky'
            })
        },
        {
          id: 'pane-new-browser',
          label: isZh ? '在此处新建浏览器预览卡...' : 'Add Browser Preview Card...',
          icon: <Globe className="h-3.5 w-3.5 text-sky-600" />,
          onSelect: () => {
            const raw = window.prompt(
              isZh ? '输入本地或网页预览 URL：' : 'Enter preview URL:',
              'http://localhost:5173'
            );
            if (!raw?.trim()) return;
            const url = /^https?:\/\//i.test(raw.trim()) ? raw.trim() : `http://${raw.trim()}`;
            addCanvasWidget({
              kind: 'browser',
              title: url,
              url,
              x: Math.round(flowPos.x),
              y: Math.round(flowPos.y),
              width: 640,
              height: 480,
              accent: 'sky'
            });
          }
        },
        { kind: 'separator' },
        {
          id: 'pane-layout-sub',
          label: isZh ? '自动排版布局' : 'Auto Layout',
          icon: <LayoutGrid className="h-3.5 w-3.5 text-slate-500" />,
          children: [
            {
              id: 'lay-2x2',
              label: t.canvas.layoutGrid2x2,
              onSelect: () => handleApplyPreset('grid-2x2')
            },
            {
              id: 'lay-col2',
              label: t.canvas.layoutCols2,
              onSelect: () => handleApplyPreset('columns-2')
            },
            {
              id: 'lay-3col',
              label: t.canvas.layoutGrid3,
              onSelect: () => handleApplyPreset('grid-3col')
            },
            { kind: 'separator' },
            {
              id: 'lay-repo',
              label: isZh ? '按项目仓库自动聚类' : 'Cluster by Repository',
              icon: <Sparkles className="h-3.5 w-3.5 text-violet-600" />,
              onSelect: () => {
                applyCanvasRepoClusterLayout();
                requestAnimationFrame(() => void fitView({ padding: 0.12, duration: 280 }));
              }
            }
          ]
        },
        {
          id: 'pane-fit',
          label: isZh ? '适应全屏视野' : 'Fit View',
          shortcut: 'Ctrl+0',
          icon: <Maximize2 className="h-3.5 w-3.5 text-slate-500" />,
          onSelect: () => void fitView({ padding: 0.12, duration: 260 })
        },
        {
          id: 'pane-zoom-100',
          label: isZh ? '重置缩放 100%' : 'Reset Zoom 100%',
          onSelect: () => void zoomTo(1, { duration: 200 })
        },
        { kind: 'separator' },
        {
          id: 'pane-snap',
          label: isZh ? '网格磁吸对齐' : 'Snap to Grid',
          icon: <Magnet className="h-3.5 w-3.5 text-sky-600" />,
          active: snapEnabled,
          onSelect: () => setSnapEnabled((v) => !v)
        },
        {
          id: 'pane-rel',
          label: isZh ? '显示同仓库连线' : 'Show Repo Relations',
          icon: <GitFork className="h-3.5 w-3.5 text-violet-600" />,
          active: canvasShowRelations,
          onSelect: () => setCanvasShowRelations(!canvasShowRelations)
        },
        {
          id: 'pane-minimap',
          label: isZh ? '显示小地图' : 'Show Minimap',
          icon: <MapIcon className="h-3.5 w-3.5 text-slate-500" />,
          active: canvasShowMinimap,
          onSelect: () => setCanvasShowMinimap(!canvasShowMinimap)
        },
        { kind: 'separator' },
        {
          id: 'pane-load-active',
          label: t.canvas.loadActiveBtn,
          onSelect: () => {
            populateActiveToCanvas();
            requestAnimationFrame(() => void fitView({ padding: 0.12, duration: 280 }));
          }
        },
        {
          id: 'pane-clear',
          label: t.canvas.clearCanvasBtn,
          icon: <Trash2 className="h-3.5 w-3.5" />,
          danger: true,
          disabled: canvasItems.length === 0,
          onSelect: clearCanvas
        }
      ];
    }

    if (data.kind === 'multi') {
      const selectedItems = canvasItems.filter((i) => data.taskIds.includes(i.taskId));
      const minX = Math.min(...selectedItems.map((i) => i.x));
      const minY = Math.min(...selectedItems.map((i) => i.y));
      return [
        {
          kind: 'label',
          label: isZh
            ? `已框选 ${selectedItems.length} 个窗口`
            : `${selectedItems.length} Windows Selected`
        },
        {
          id: 'm-broadcast',
          label: isZh ? '全部加入广播队列' : 'Add Selected to Broadcast',
          icon: <Radio className="h-3.5 w-3.5 text-sky-600" />,
          accent: 'sky',
          onSelect: () => {
            setCanvasBroadcastTasks(data.taskIds);
            setCanvasBroadcastOpen(true);
          }
        },
        {
          id: 'm-wrap-section',
          label: isZh ? '打包为分组框 (Section)' : 'Wrap in Section Frame',
          icon: <Grid className="h-3.5 w-3.5 text-violet-600" />,
          onSelect: () => {
            const maxX = Math.max(...selectedItems.map((i) => i.x + i.width));
            const maxY = Math.max(...selectedItems.map((i) => i.y + (i.minimized ? 46 : i.height)));
            addCanvasWidget({
              kind: 'section',
              title: isZh ? '协作分组' : 'Group Section',
              x: Math.round(minX - 28),
              y: Math.round(minY - 56),
              width: Math.round(maxX - minX + 56),
              height: Math.round(maxY - minY + 84),
              accent: 'violet'
            });
          }
        },
        { kind: 'separator' },
        {
          id: 'm-align-left',
          label: isZh ? '左对齐' : 'Align Left',
          icon: <AlignStartVertical className="h-3.5 w-3.5 text-slate-500" />,
          onSelect: () =>
            commitCanvasPositions(
              selectedItems.map((i) => ({ taskId: i.taskId, x: minX, y: i.y })),
              true
            )
        },
        {
          id: 'm-align-top',
          label: isZh ? '顶部对齐' : 'Align Top',
          icon: <AlignStartHorizontal className="h-3.5 w-3.5 text-slate-500" />,
          onSelect: () =>
            commitCanvasPositions(
              selectedItems.map((i) => ({ taskId: i.taskId, x: i.x, y: minY })),
              true
            )
        },
        {
          id: 'm-distribute-h',
          label: isZh ? '横向等距排列' : 'Distribute Horizontally',
          icon: <AlignHorizontalJustifyCenter className="h-3.5 w-3.5 text-slate-500" />,
          onSelect: () => {
            const sorted = [...selectedItems].sort((a, b) => a.x - b.x);
            let cursorX = minX;
            commitCanvasPositions(
              sorted.map((i) => {
                const pos = { taskId: i.taskId, x: cursorX, y: minY };
                cursorX += i.width + 32;
                return pos;
              }),
              true
            );
          }
        },
        {
          id: 'm-color-sub',
          label: isZh ? '批量设置标题颜色' : 'Set Color for Selected',
          children: ACCENT_ORDER.map((accent) => ({
            id: `m-c-${accent}`,
            label: isZh ? ACCENT_HEADER_STYLE[accent].labelZh : ACCENT_HEADER_STYLE[accent].labelEn,
            icon: (
              <span className={`h-2.5 w-2.5 rounded-full ${ACCENT_HEADER_STYLE[accent].dot}`} />
            ),
            onSelect: () => batchUpdateCanvasWindows(data.taskIds, { accent })
          }))
        },
        {
          id: 'm-min',
          label: isZh ? '批量最小化' : 'Minimize Selected',
          onSelect: () => batchUpdateCanvasWindows(data.taskIds, { minimized: true })
        },
        {
          id: 'm-exp',
          label: isZh ? '批量展开' : 'Expand Selected',
          onSelect: () => batchUpdateCanvasWindows(data.taskIds, { minimized: false })
        },
        { kind: 'separator' },
        {
          id: 'm-stop-all',
          label: isZh ? '停止选中窗口运行' : 'Stop Running Selected',
          icon: <Square className="h-3 w-3 fill-rose-500 text-rose-500" />,
          danger: true,
          onSelect: () => {
            for (const tid of data.taskIds) {
              const r = (runsByTask[tid] ?? []).find((x) => x.status === 'running');
              if (r) void stopRun(r.id);
            }
          }
        },
        {
          id: 'm-remove-all',
          label: isZh ? '批量移出画布' : 'Remove Selected from Canvas',
          icon: <Trash2 className="h-3.5 w-3.5" />,
          danger: true,
          onSelect: () => {
            for (const tid of data.taskIds) removeTaskFromCanvas(tid);
          }
        }
      ];
    }

    // kind === 'window'
    const winItem = canvasItems.find((i) => i.taskId === data.taskId);
    const targetTask = tasks.find((x) => x.id === data.taskId);
    if (!winItem || !targetTask) return [];
    const activeRun = (runsByTask[targetTask.id] ?? []).find((r) => r.status === 'running');
    const otherCanvasTasks = canvasItems
      .filter((i) => i.taskId !== targetTask.id)
      .map((i) => tasks.find((x) => x.id === i.taskId))
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    return [
      { kind: 'label', label: targetTask.title },
      {
        id: 'w-spotlight',
        label: isZh ? '聚光灯居中聚焦' : 'Spotlight Focus',
        shortcut: 'DblClick',
        icon: <Maximize2 className="h-3.5 w-3.5 text-sky-600" />,
        onSelect: () => handleSpotlightToggle(targetTask.id)
      },
      {
        id: 'w-fullchat',
        label: isZh ? '进入全屏聊天流' : 'Open Full Chat View',
        icon: <Maximize2 className="h-3.5 w-3.5 text-slate-500" />,
        onSelect: () => void selectTask(targetTask.id).then(() => setViewMode('chat'))
      },
      {
        id: 'w-broadcast',
        label: canvasBroadcastTaskIds.includes(targetTask.id)
          ? isZh
            ? '移出广播队列'
            : 'Remove from Broadcast'
          : isZh
            ? '加入广播队列'
            : 'Add to Broadcast',
        icon: <Radio className="h-3.5 w-3.5 text-sky-600" />,
        onSelect: () => {
          toggleCanvasBroadcastTask(targetTask.id);
          setCanvasBroadcastOpen(true);
        }
      },
      {
        id: 'w-subtopic-side',
        label: isZh ? '在右侧并排新建子主题' : 'New Sub-Topic Side-by-Side',
        icon: <CornerDownRight className="h-3.5 w-3.5 text-violet-600" />,
        onSelect: () => {
          void api
            .createSubTopic(targetTask.id, {
              title: `${targetTask.title} · Sub`,
              activeAgentId: targetTask.activeAgentId,
              worktreeMode: 'shared_parent'
            })
            .then((child) => {
              addTaskToCanvas(child.id, { x: winItem.x + winItem.width + 36, y: winItem.y }, false);
            });
        }
      },
      ...(otherCanvasTasks.length > 0
        ? [
            {
              id: 'w-handover-to',
              label: isZh ? '交接结论给画布上另一窗口' : 'Handover to Canvas Window',
              icon: <ArrowRightLeft className="h-3.5 w-3.5 text-violet-600" />,
              children: otherCanvasTasks.map((dst) => ({
                id: `w-ho-${dst.id}`,
                label: dst.title,
                onSelect: () => void executeOneShotHandover(targetTask.id, dst.id)
              }))
            } as ContextMenuEntry,
            {
              id: 'w-pipe-to',
              label: isZh ? '建立自动流水线 (完成后触发)' : 'Auto-Pipe to Canvas Window',
              icon: <Workflow className="h-3.5 w-3.5 text-emerald-600" />,
              children: otherCanvasTasks.map((dst) => ({
                id: `w-pp-${dst.id}`,
                label: dst.title,
                onSelect: () => addCanvasPipeline(targetTask.id, dst.id)
              }))
            } as ContextMenuEntry
          ]
        : []),
      { kind: 'separator' },
      {
        id: 'w-color-sub',
        label: isZh ? '标题栏配色' : 'Header Color',
        children: ACCENT_ORDER.map((accent) => ({
          id: `w-c-${accent}`,
          label: isZh ? ACCENT_HEADER_STYLE[accent].labelZh : ACCENT_HEADER_STYLE[accent].labelEn,
          icon: <span className={`h-2.5 w-2.5 rounded-full ${ACCENT_HEADER_STYLE[accent].dot}`} />,
          active: winItem.accent === accent,
          onSelect: () => updateCanvasWindow(targetTask.id, { accent }, true)
        }))
      },
      {
        id: 'w-minimize',
        label: winItem.minimized
          ? isZh
            ? '展开窗口'
            : 'Expand Window'
          : isZh
            ? '最小化窗口'
            : 'Minimize Window',
        icon: winItem.minimized ? (
          <ChevronDown className="h-3.5 w-3.5" />
        ) : (
          <Minus className="h-3.5 w-3.5" />
        ),
        onSelect: () => updateCanvasWindow(targetTask.id, { minimized: !winItem.minimized }, true)
      },
      ...(activeRun
        ? [
            {
              id: 'w-stop',
              label: isZh ? '停止当前运行' : 'Stop Active Run',
              icon: <Square className="h-3 w-3 fill-rose-500 text-rose-500" />,
              danger: true,
              onSelect: () => void stopRun(activeRun.id)
            } as ContextMenuEntry
          ]
        : []),
      { kind: 'separator' },
      {
        id: 'w-remove',
        label: isZh ? '移出画布（保留会话）' : 'Remove from Canvas',
        icon: <X className="h-3.5 w-3.5 text-slate-500" />,
        onSelect: () => removeTaskFromCanvas(targetTask.id)
      },
      {
        id: 'w-delete',
        label: isZh ? '删除或归档会话' : 'Archive / Delete Session',
        icon: <Trash2 className="h-3.5 w-3.5" />,
        danger: true,
        onSelect: () => usePhasorStore.getState().requestDeleteTask(targetTask.id)
      }
    ];
  };

  const onCanvasIds = new Set(canvasItems.map((i) => i.taskId));
  const showBroadcastBar = canvasBroadcastOpen || canvasBroadcastTaskIds.length >= 2;
  const runningCanvasRuns = canvasItems
    .map((i) => (runsByTask[i.taskId] ?? []).find((r) => r.status === 'running'))
    .filter((r): r is NonNullable<typeof r> => Boolean(r));
  const pendingCanvasApprovals = approvals.filter((a) => onCanvasIds.has(a.taskId));
  const pendingCanvasQuestions = questions.filter(
    (q) => q.status === 'pending' && onCanvasIds.has(q.taskId)
  );

  return (
    <div
      ref={hudRef}
      onDragOver={onDragOver}
      onDrop={onDrop}
      className="phasor-grid-bg relative flex flex-1 flex-col overflow-hidden"
    >
      {/* Top-Left Multi-Board Canvas Workspace Tabs */}
      <div className="apple-glass-pill pointer-events-auto absolute top-3.5 left-4 z-20 flex max-w-[55vw] items-center gap-1 overflow-x-auto rounded-full p-1 text-[11px]">
        {canvasBoards.map((board) => {
          const active = board.id === activeCanvasBoardId;
          return (
            <button
              key={board.id}
              type="button"
              onClick={() => switchCanvasBoard(board.id)}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setCanvasCtx({
                  x: e.clientX,
                  y: e.clientY,
                  data: { kind: 'board', boardId: board.id, boardName: board.name }
                });
              }}
              onDoubleClick={() => {
                const next = window.prompt(isZh ? '重命名画布：' : 'Rename board:', board.name);
                if (next?.trim()) renameCanvasBoard(board.id, next.trim());
              }}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 font-medium transition ${
                active
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span className="max-w-28 truncate">{board.name}</span>
              <span
                className={`rounded-full px-1 text-[9.5px] font-mono ${
                  active ? 'bg-white/20 text-white' : 'bg-slate-200/70 text-slate-500'
                }`}
              >
                {active ? canvasItems.length : board.items.length}
              </span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => {
            const name = window.prompt(
              isZh ? '输入新画布名称（如「设计比稿」「Bug 排查」）：' : 'New canvas board name:',
              isZh ? `画布 ${canvasBoards.length + 1}` : `Board ${canvasBoards.length + 1}`
            );
            if (name?.trim()) createCanvasBoard(name.trim());
          }}
          title={isZh ? '新建画布空间' : 'New Canvas Board'}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Top-Right Global Canvas Status Radar HUD */}
      <div className="pointer-events-none absolute top-3.5 right-4 z-20 flex items-center gap-1.5">
        {spaceHeld && (
          <div className="apple-glass-pill pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-sky-300 bg-sky-50/95 px-2.5 py-1 text-[11px] font-semibold text-sky-700">
            <Hand className="h-3.5 w-3.5" />
            <span>{isZh ? '抓手平移中 (Space)' : 'Hand Pan (Space)'}</span>
          </div>
        )}
        <CanvasSemanticOverviewBadge isZh={isZh} />
        {pendingCanvasApprovals.length > 0 && (
          <button
            type="button"
            onClick={() => requestCanvasFocus(pendingCanvasApprovals[0].taskId)}
            className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50/95 px-2.5 py-1 text-[11px] font-semibold text-amber-800 shadow-sm hover:bg-amber-100"
          >
            <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
            <span>
              {isZh
                ? `待审批 ${pendingCanvasApprovals.length}`
                : `${pendingCanvasApprovals.length} Approvals`}
            </span>
          </button>
        )}
        {pendingCanvasQuestions.length > 0 && (
          <button
            type="button"
            onClick={() => requestCanvasFocus(pendingCanvasQuestions[0].taskId)}
            className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-violet-300 bg-violet-50/95 px-2.5 py-1 text-[11px] font-semibold text-violet-800 shadow-sm hover:bg-violet-100"
          >
            <HelpCircle className="h-3.5 w-3.5 text-violet-600" />
            <span>
              {isZh
                ? `待回答 ${pendingCanvasQuestions.length}`
                : `${pendingCanvasQuestions.length} Questions`}
            </span>
          </button>
        )}
        {runningCanvasRuns.length > 0 && (
          <div className="apple-glass-pill pointer-events-auto inline-flex items-center gap-1.5 rounded-full py-1 pr-1.5 pl-2.5 text-[11px] font-semibold text-sky-800">
            <span className="h-2 w-2 rounded-full bg-sky-500 animate-pulse" />
            <span>
              {isZh ? `运行中 ${runningCanvasRuns.length}` : `${runningCanvasRuns.length} Running`}
            </span>
            <button
              type="button"
              onClick={() => {
                for (const r of runningCanvasRuns) void stopRun(r.id);
              }}
              className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-600 hover:bg-rose-100"
            >
              {isZh ? '全停' : 'Stop All'}
            </button>
          </div>
        )}
        {(() => {
          const canvasDiffEntries = canvasItems
            .map((ci) => {
              const tk = tasks.find((x) => x.id === ci.taskId);
              const raw = diffByTask[ci.taskId]?.diff ?? '';
              const files = parseUnifiedDiffFiles(raw);
              return tk && files.length > 0 ? { task: tk, files } : null;
            })
            .filter(
              (
                x
              ): x is {
                task: (typeof tasks)[number];
                files: ReturnType<typeof parseUnifiedDiffFiles>;
              } => Boolean(x)
            );
          const totalFiles = canvasDiffEntries.reduce((sum, g) => sum + g.files.length, 0);
          const totalAdd = canvasDiffEntries.reduce(
            (sum, g) => sum + g.files.reduce((s, f) => s + f.added, 0),
            0
          );
          const totalDel = canvasDiffEntries.reduce(
            (sum, g) => sum + g.files.reduce((s, f) => s + f.removed, 0),
            0
          );
          const refreshAllCanvasDiffs = async () => {
            setAggregateDiffLoading(true);
            try {
              await Promise.all(
                canvasItems.map(async (ci) => {
                  try {
                    const d = await api.getDiff(ci.taskId);
                    usePhasorStore.setState((s) => ({
                      diffByTask: { ...s.diffByTask, [ci.taskId]: d }
                    }));
                  } catch {
                    // Ignore individual task diff errors
                  }
                })
              );
            } finally {
              setAggregateDiffLoading(false);
            }
          };
          return (
            <div className="pointer-events-auto relative">
              <button
                type="button"
                onClick={() => {
                  const next = !aggregateDiffOpen;
                  setAggregateDiffOpen(next);
                  if (next) void refreshAllCanvasDiffs();
                }}
                title={
                  isZh
                    ? '汇总当前画布所有窗口的代码变更 Diff'
                    : 'Aggregate Diff across all Canvas windows'
                }
                className={`apple-glass-pill inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                  aggregateDiffOpen
                    ? 'text-emerald-700 ring-1 ring-emerald-300'
                    : 'text-slate-700 hover:text-emerald-700'
                }`}
              >
                <FileDiff className="h-3.5 w-3.5 text-emerald-600" />
                <span>{isZh ? '汇总 Diff' : 'All Diffs'}</span>
                {totalFiles > 0 && (
                  <span className="rounded-full bg-emerald-50 px-1.5 py-0 font-mono text-[10px] text-emerald-700">
                    {totalFiles}
                  </span>
                )}
              </button>
              {aggregateDiffOpen && (
                <div className="phasor-animate-in absolute top-full right-0 mt-2 w-96 overflow-hidden rounded-2xl border border-slate-200 bg-white/95 shadow-2xl backdrop-blur-md">
                  <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-3 py-2 text-xs">
                    <div className="flex items-center gap-2 font-semibold text-slate-800">
                      <FileDiff className="h-3.5 w-3.5 text-emerald-600" />
                      <span>{isZh ? '画布变更汇总' : 'Canvas Aggregate Diff'}</span>
                      {totalFiles > 0 && (
                        <span className="font-mono text-[10.5px] font-normal">
                          <span className="text-emerald-600">+{totalAdd}</span>{' '}
                          <span className="text-rose-500">-{totalDel}</span>
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void refreshAllCanvasDiffs()}
                        className="rounded p-1 text-slate-400 hover:bg-white hover:text-slate-700"
                        title={isZh ? '刷新全部 Diff' : 'Refresh all diffs'}
                      >
                        <RefreshCw
                          className={`h-3 w-3 ${aggregateDiffLoading ? 'animate-spin' : ''}`}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => setAggregateDiffOpen(false)}
                        className="rounded p-1 text-slate-400 hover:bg-white hover:text-slate-700"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="max-h-80 space-y-2.5 overflow-y-auto p-2.5 text-xs">
                    {canvasDiffEntries.length === 0 ? (
                      <div className="py-6 text-center text-slate-400">
                        {aggregateDiffLoading
                          ? isZh
                            ? '正在扫描各窗口变更...'
                            : 'Scanning workspace diffs...'
                          : isZh
                            ? '当前画布窗口暂无未提交代码改动'
                            : 'No uncommitted changes across canvas windows'}
                      </div>
                    ) : (
                      canvasDiffEntries.map(({ task: tk, files }) => (
                        <div
                          key={tk.id}
                          className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-2"
                        >
                          <button
                            type="button"
                            onClick={() => requestCanvasFocus(tk.id)}
                            className="mb-1.5 flex w-full items-center justify-between gap-2 text-left text-[11px] font-semibold text-slate-700 hover:text-sky-700"
                          >
                            <span className="truncate">{tk.title}</span>
                            <span className="shrink-0 font-mono text-[10px] text-slate-400">
                              {files.length} {isZh ? '文件' : 'files'}
                            </span>
                          </button>
                          <div className="space-y-1">
                            {files.map((f) => (
                              <div
                                key={`${tk.id}:${f.filePath}`}
                                className="flex items-center justify-between gap-2 rounded-lg bg-white px-2 py-1 text-[11px] shadow-2xs"
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAggregateDiffOpen(false);
                                    setViewMode('chat');
                                    void openFileInInspector(tk.id, f.filePath, {
                                      preferDiff: true
                                    });
                                  }}
                                  className="min-w-0 flex-1 truncate text-left font-mono text-slate-700 hover:text-sky-700 hover:underline"
                                  title={f.filePath}
                                >
                                  {f.filePath}
                                </button>
                                <span className="shrink-0 font-mono text-[10px]">
                                  <span className="text-emerald-600">+{f.added}</span>{' '}
                                  <span className="text-rose-500">-{f.removed}</span>
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    pinFileToCanvas({
                                      taskId: tk.id,
                                      filePath: f.filePath,
                                      diffMode: true
                                    });
                                    setAggregateDiffOpen(false);
                                  }}
                                  title={isZh ? '钉到空间画布' : 'Pin Diff to Canvas'}
                                  className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-emerald-50 hover:text-emerald-600"
                                >
                                  <Pin className="h-3 w-3" />
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })()}
        <button
          type="button"
          onClick={() => setSnapEnabled((v) => !v)}
          title={isZh ? '网格磁吸对齐开关' : 'Toggle Snap to Grid'}
          className={`apple-glass-pill pointer-events-auto flex h-7 w-7 items-center justify-center rounded-full transition ${
            snapEnabled
              ? 'text-sky-600 ring-1 ring-sky-300/80'
              : 'text-slate-400 hover:text-slate-700'
          }`}
        >
          <Magnet className="h-3.5 w-3.5" />
        </button>
      </div>

      <div
        ref={canvasContainerRef}
        className={`relative flex-1 ${spaceHeld ? 'cursor-grab active:cursor-grabbing' : ''}`}
      >
        <ReactFlow
          nodes={rfNodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={handleNodesChange}
          onConnect={handleConnect}
          onMoveEnd={(_, nextVp) => {
            setCanvasBoardViewport(activeCanvasBoardId, nextVp);
          }}
          onNodeDragStart={(_, node) => {
            if (node.type === 'sectionWidget') {
              const sec = canvasWidgets.find((w) => w.id === node.id);
              if (sec) {
                sectionDragOriginRef.current[node.id] = {
                  x: node.position.x,
                  y: node.position.y,
                  childIds: getContainedTaskIdsInSection(sec, canvasItems)
                };
              }
            }
          }}
          onNodeDrag={(_, node) => {
            if (!snapEnabled) {
              if (snapGuides.vertical.length > 0 || snapGuides.horizontal.length > 0) {
                setSnapGuides({ vertical: [], horizontal: [] });
              }
              return;
            }
            const w = Number(node.style?.width ?? node.measured?.width ?? 520);
            const h = Number(node.style?.height ?? node.measured?.height ?? 420);
            const others = rfNodes
              .filter((other) => other.id !== node.id && other.type !== 'sectionWidget')
              .map((other) => ({
                x: other.position.x,
                y: other.position.y,
                width: Number(other.style?.width ?? other.measured?.width ?? 520),
                height: Number(other.style?.height ?? other.measured?.height ?? 420)
              }));
            const aligned = computeSnapAlignment(
              { x: node.position.x, y: node.position.y, width: w, height: h },
              others,
              12
            );
            setSnapGuides((prev) => {
              const sameV =
                prev.vertical.length === aligned.verticalGuides.length &&
                prev.vertical.every((v, i) => v === aligned.verticalGuides[i]);
              const sameH =
                prev.horizontal.length === aligned.horizontalGuides.length &&
                prev.horizontal.every((v, i) => v === aligned.horizontalGuides[i]);
              if (sameV && sameH) return prev;
              return {
                vertical: aligned.verticalGuides,
                horizontal: aligned.horizontalGuides
              };
            });
            if (
              (aligned.verticalGuides.length > 0 || aligned.horizontalGuides.length > 0) &&
              (Math.round(node.position.x) !== aligned.snappedX ||
                Math.round(node.position.y) !== aligned.snappedY)
            ) {
              setRfNodes((prev) =>
                prev.map((n) =>
                  n.id === node.id
                    ? { ...n, position: { x: aligned.snappedX, y: aligned.snappedY } }
                    : n
                )
              );
            }
          }}
          onNodeDragStop={(_, node) => {
            if (snapGuides.vertical.length > 0 || snapGuides.horizontal.length > 0) {
              setSnapGuides({ vertical: [], horizontal: [] });
            }
            if (node.type === 'sessionWindow') {
              updateCanvasWindow(
                node.id,
                { x: Math.round(node.position.x), y: Math.round(node.position.y) },
                true
              );
            } else if (node.type === 'sectionWidget') {
              const origin = sectionDragOriginRef.current[node.id];
              delete sectionDragOriginRef.current[node.id];
              const dx = Math.round(node.position.x - (origin?.x ?? node.position.x));
              const dy = Math.round(node.position.y - (origin?.y ?? node.position.y));
              updateCanvasWidget(node.id, {
                x: Math.round(node.position.x),
                y: Math.round(node.position.y)
              });
              if (origin && (dx !== 0 || dy !== 0) && origin.childIds.length > 0) {
                const updates = origin.childIds
                  .map((tid) => {
                    const item = canvasItems.find((i) => i.taskId === tid);
                    return item ? { taskId: tid, x: item.x + dx, y: item.y + dy } : null;
                  })
                  .filter((u): u is { taskId: string; x: number; y: number } => Boolean(u));
                if (updates.length > 0) {
                  commitCanvasPositions(updates, true);
                }
              }
            } else {
              updateCanvasWidget(node.id, {
                x: Math.round(node.position.x),
                y: Math.round(node.position.y)
              });
            }
          }}
          onPaneContextMenu={(e) => {
            e.preventDefault();
            const flowPos = screenToFlowPosition({ x: e.clientX, y: e.clientY });
            setCanvasCtx({ x: e.clientX, y: e.clientY, data: { kind: 'pane', flowPos } });
          }}
          onEdgeContextMenu={(e, edge) => {
            if (!edge.id.startsWith('pipe-')) return;
            e.preventDefault();
            setCanvasCtx({
              x: e.clientX,
              y: e.clientY,
              data: { kind: 'edge', pipelineId: edge.id }
            });
          }}
          snapToGrid={snapEnabled}
          snapGrid={[20, 20]}
          selectionOnDrag={!spaceHeld}
          selectionMode={SelectionMode.Partial}
          panOnDrag={spaceHeld ? true : [1, 2]}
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
              nodeClassName="cursor-pointer"
              onNodeClick={(event, node) => {
                event.stopPropagation();
                requestAnimationFrame(() => handleFocusMiniMapNode(node));
              }}
              onClick={handleMiniMapClick}
              nodeColor={(n) => {
                if (n.type === 'sectionWidget') return '#ede9fe';
                if (n.type === 'stickyWidget') return '#fef3c7';
                if (n.type === 'previewWidget') return '#e0e7ff';
                if (n.type === 'fileDiffWidget') return '#d1fae5';
                if (n.type === 'browserWidget') return '#e0f2fe';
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
        {(snapGuides.vertical.length > 0 || snapGuides.horizontal.length > 0) && (
          <CanvasSnapGuidesOverlay guides={snapGuides} />
        )}
      </div>

      {/* Drag-Connect Modal: Choose One-Shot Handover vs Persistent Auto-Pipeline */}
      {pendingConnect && (
        <div className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-900/25 p-4 backdrop-blur-[2px]">
          <div className="phasor-animate-in w-full max-w-md rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl">
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Workflow className="h-4 w-4 text-violet-600" />
                <span>{isZh ? '建立跨窗口协作连线' : 'Connect Canvas Windows'}</span>
              </div>
              <button
                type="button"
                onClick={() => setPendingConnect(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mb-3 text-xs text-slate-500">
              {tasks.find((x) => x.id === pendingConnect.sourceTaskId)?.title} →{' '}
              {tasks.find((x) => x.id === pendingConnect.targetTaskId)?.title}
            </p>
            <div className="mb-3 space-y-1.5">
              <input
                value={connectPromptDraft}
                onChange={(e) => setConnectPromptDraft(e.target.value)}
                placeholder={
                  isZh
                    ? '可选：流转前置指令（如「请审查上游方案的边界风险」）'
                    : 'Optional prompt prefix (e.g. "Review upstream plan for edge cases")'
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-1.5 text-xs text-slate-800 outline-none focus:border-violet-400 focus:bg-white"
              />
              <div className="flex flex-wrap gap-1">
                {(isZh
                  ? [
                      '请审查上游代码改动与边界风险：',
                      '请按上游技术方案直接实现代码：',
                      '请为上游改动补充单元测试：'
                    ]
                  : [
                      'Review upstream changes for bugs & edge cases:',
                      'Implement the upstream design plan directly:',
                      'Write deterministic unit tests for upstream changes:'
                    ]
                ).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setConnectPromptDraft(preset)}
                    className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] text-slate-600 transition hover:border-violet-300 hover:text-violet-700"
                  >
                    {preset.slice(0, 16)}…
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={async () => {
                  const { sourceTaskId, targetTaskId } = pendingConnect;
                  const customPrefix = connectPromptDraft.trim();
                  setPendingConnect(null);
                  setConnectPromptDraft('');
                  if (customPrefix) {
                    const srcTask = tasks.find((tObj) => tObj.id === sourceTaskId);
                    const dstTask = tasks.find((tObj) => tObj.id === targetTaskId);
                    if (srcTask && dstTask) {
                      const srcNodes = usePhasorStore.getState().nodesByTask[sourceTaskId] ?? [];
                      const lastMsg = [...srcNodes]
                        .reverse()
                        .find((n) => n.type === 'message' && n.content.trim());
                      const body =
                        lastMsg?.content?.trim().slice(0, 6000) ||
                        `Upstream task "${srcTask.title}" context handover.`;
                      await api.startRun(dstTask.id, {
                        prompt: `${customPrefix}\n\n[Handover ← ${srcTask.title}]\n\n${body}`,
                        profileId: dstTask.activeProfileId ?? null,
                        model: dstTask.activeModel ?? null,
                        executionMode: dstTask.executionMode ?? 'full-auto',
                        reasoningEffort: dstTask.reasoningEffort ?? 'medium'
                      });
                      return;
                    }
                  }
                  void executeOneShotHandover(sourceTaskId, targetTaskId);
                }}
                className="flex flex-col items-start gap-1 rounded-xl border border-sky-200 bg-sky-50/70 p-3 text-left transition hover:bg-sky-100/80"
              >
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-900">
                  <ArrowRightLeft className="h-3.5 w-3.5 text-sky-600" />
                  {isZh ? '立即一次性交接' : 'One-Shot Handover'}
                </span>
                <span className="text-[11px] leading-snug text-sky-700/80">
                  {isZh
                    ? '立刻把上游最新结论发给下游窗口开始执行'
                    : 'Immediately send upstream conclusion to downstream window'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const { sourceTaskId, targetTaskId } = pendingConnect;
                  const customPrefix = connectPromptDraft.trim() || undefined;
                  setPendingConnect(null);
                  setConnectPromptDraft('');
                  addCanvasPipeline(sourceTaskId, targetTaskId, customPrefix);
                }}
                className="flex flex-col items-start gap-1 rounded-xl border border-violet-200 bg-violet-50/70 p-3 text-left transition hover:bg-violet-100/80"
              >
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-violet-900">
                  <Workflow className="h-3.5 w-3.5 text-violet-600" />
                  {isZh ? '持久自动流水线' : 'Persistent Auto-Pipe'}
                </span>
                <span className="text-[11px] leading-snug text-violet-700/80">
                  {isZh
                    ? '每当上游窗口一轮执行完成，自动触发下游窗口'
                    : 'Whenever upstream finishes a run, automatically trigger downstream'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Canvas Quick-Jump Search Palette (Ctrl+K) */}
      {quickJumpOpen &&
        (() => {
          const candidates: CanvasQuickJumpItem[] = [
            ...canvasItems.map((item) => {
              const tk = tasks.find((x) => x.id === item.taskId);
              return {
                id: `win:${item.taskId}`,
                kind: 'session' as const,
                title: tk?.title ?? item.taskId,
                subtitle: tk ? `@${tk.activeAgentId} · ${tk.branchName || tk.repoPath}` : undefined,
                taskId: item.taskId,
                bounds: {
                  x: item.x,
                  y: item.y,
                  width: item.width,
                  height: item.minimized ? 46 : item.height
                }
              };
            }),
            ...canvasWidgets.map((w) => ({
              id: `wid:${w.id}`,
              kind: w.kind,
              title: w.title,
              subtitle: w.filePath || w.url || w.kind,
              bounds: { x: w.x, y: w.y, width: w.width, height: w.collapsed ? 46 : w.height }
            })),
            ...tasks
              .filter((tk) => !tk.archived && !onCanvasIds.has(tk.id))
              .map((tk) => ({
                id: `off:${tk.id}`,
                kind: 'off-canvas-session' as const,
                title: tk.title,
                subtitle: isZh
                  ? `未在画布 · 点击加入 (@${tk.activeAgentId})`
                  : `Off canvas · click to add (@${tk.activeAgentId})`,
                taskId: tk.id
              }))
          ];
          const filtered = filterCanvasQuickJumpItems(quickJumpQuery, candidates);
          const safeIdx = Math.min(quickJumpIdx, Math.max(0, filtered.length - 1));
          const activate = (entry: CanvasQuickJumpItem | undefined) => {
            if (!entry) return;
            setQuickJumpOpen(false);
            if (entry.kind === 'off-canvas-session' && entry.taskId) {
              addTaskToCanvas(entry.taskId, undefined, true);
              void selectTask(entry.taskId);
              return;
            }
            if (entry.taskId) void selectTask(entry.taskId);
            if (entry.bounds) {
              void fitBounds(entry.bounds, { padding: 0.16, duration: 280 });
            }
          };
          return (
            <div
              className="fixed inset-0 z-[110] flex items-start justify-center bg-slate-900/20 pt-20 backdrop-blur-[2px]"
              onMouseDown={(e) => {
                if (e.target === e.currentTarget) setQuickJumpOpen(false);
              }}
            >
              <div className="phasor-animate-in w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
                <div className="flex items-center gap-2 border-b border-slate-100 px-3.5 py-2.5">
                  <Search className="h-4 w-4 shrink-0 text-sky-600" />
                  <input
                    autoFocus
                    value={quickJumpQuery}
                    onChange={(e) => {
                      setQuickJumpQuery(e.target.value);
                      setQuickJumpIdx(0);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.preventDefault();
                        setQuickJumpOpen(false);
                      } else if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        setQuickJumpIdx((i) => Math.min(filtered.length - 1, i + 1));
                      } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        setQuickJumpIdx((i) => Math.max(0, i - 1));
                      } else if (e.key === 'Enter') {
                        e.preventDefault();
                        activate(filtered[safeIdx]);
                      }
                    }}
                    placeholder={
                      isZh
                        ? '快速跳转画布会话、分组框、便签、文件/浏览器卡...'
                        : 'Jump to canvas session, section, sticky note, file or browser card...'
                    }
                    className="min-w-0 flex-1 bg-transparent text-xs text-slate-900 outline-none placeholder:text-slate-400"
                  />
                  <kbd className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                    ESC
                  </kbd>
                </div>
                <div className="max-h-80 overflow-y-auto p-1.5">
                  {filtered.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-400">
                      {isZh ? '未找到匹配的画布节点或会话' : 'No matching canvas nodes or sessions'}
                    </div>
                  ) : (
                    filtered.slice(0, 20).map((entry, idx) => (
                      <button
                        key={entry.id}
                        type="button"
                        onMouseEnter={() => setQuickJumpIdx(idx)}
                        onClick={() => activate(entry)}
                        className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs transition ${
                          idx === safeIdx
                            ? 'bg-sky-50 text-sky-900'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-semibold">{entry.title}</div>
                          {entry.subtitle && (
                            <div className="truncate font-mono text-[10.5px] text-slate-400">
                              {entry.subtitle}
                            </div>
                          )}
                        </div>
                        <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500">
                          {entry.kind === 'session'
                            ? isZh
                              ? '会话窗口'
                              : 'Window'
                            : entry.kind === 'off-canvas-session'
                              ? isZh
                                ? '加入画布'
                                : 'Add'
                              : entry.kind === 'section'
                                ? isZh
                                  ? '分组框'
                                  : 'Section'
                                : entry.kind === 'sticky'
                                  ? isZh
                                    ? '便签'
                                    : 'Sticky'
                                  : entry.kind === 'file-diff'
                                    ? 'File/Diff'
                                    : entry.kind === 'browser'
                                      ? isZh
                                        ? '浏览器'
                                        : 'Browser'
                                      : isZh
                                        ? '预览卡'
                                        : 'Preview'}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            </div>
          );
        })()}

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
                  {t.canvas.broadcastSelectedCount.replace(
                    '{n}',
                    String(canvasBroadcastTaskIds.length)
                  )}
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
                  broadcastSending || !broadcastPrompt.trim() || canvasBroadcastTaskIds.length === 0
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

          <button
            type="button"
            onClick={() => {
              const center = screenToFlowPosition({
                x: window.innerWidth / 2,
                y: window.innerHeight / 2
              });
              addCanvasWidget({
                kind: 'sticky',
                title: isZh ? '架构便签' : 'Sticky Note',
                content: '',
                x: Math.round(center.x - 150),
                y: Math.round(center.y - 110),
                width: 300,
                height: 220,
                accent: 'amber'
              });
            }}
            title={isZh ? '新建画布便签' : 'Add Sticky Note'}
            className="flex h-8 w-8 items-center justify-center rounded-full text-amber-600 transition hover:bg-amber-50"
          >
            <StickyNote className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              const center = screenToFlowPosition({
                x: window.innerWidth / 2,
                y: window.innerHeight / 2
              });
              addCanvasWidget({
                kind: 'section',
                title: isZh ? '协作分组' : 'Group Section',
                x: Math.round(center.x - 420),
                y: Math.round(center.y - 240),
                width: 960,
                height: 540,
                accent: 'sky'
              });
            }}
            title={isZh ? '新建分组框 (Section)' : 'Add Section Group'}
            className="flex h-8 w-8 items-center justify-center rounded-full text-violet-600 transition hover:bg-violet-50"
          >
            <Grid className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              const raw = window.prompt(
                isZh ? '输入浏览器预览卡 URL：' : 'Enter browser preview URL:',
                'http://localhost:5173'
              );
              if (!raw?.trim()) return;
              const url = /^https?:\/\//i.test(raw.trim()) ? raw.trim() : `http://${raw.trim()}`;
              const center = screenToFlowPosition({
                x: window.innerWidth / 2,
                y: window.innerHeight / 2
              });
              addCanvasWidget({
                kind: 'browser',
                title: url,
                url,
                x: Math.round(center.x - 320),
                y: Math.round(center.y - 240),
                width: 640,
                height: 480,
                accent: 'sky'
              });
            }}
            title={isZh ? '新建浏览器预览卡' : 'Add Browser Preview Card'}
            className="flex h-8 w-8 items-center justify-center rounded-full text-sky-600 transition hover:bg-sky-50"
          >
            <Globe className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              setQuickJumpQuery('');
              setQuickJumpIdx(0);
              setQuickJumpOpen(true);
            }}
            title={isZh ? '快速跳转节点 (Ctrl+K)' : 'Quick Jump (Ctrl+K)'}
            className="flex h-8 w-8 items-center justify-center rounded-full text-slate-600 transition hover:bg-slate-100 hover:text-slate-950"
          >
            <Search className="h-4 w-4" />
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'sessions' ? null : 'sessions'))}
              title={isZh ? '添加已有会话到画布' : 'Add existing sessions to canvas'}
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
                  <span>{isZh ? '画布会话列表' : 'Sessions on Canvas'}</span>
                  <span className="text-[10px] font-normal text-slate-400">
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
                          onCanvas
                            ? 'bg-sky-50/90 text-sky-900'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <AgentBrandIcon agentId={task.activeAgentId} size={14} />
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
              <div className="phasor-animate-in absolute bottom-full left-1/2 mb-2.5 w-48 -translate-x-1/2 rounded-xl border border-slate-200 bg-white p-1.5 text-xs shadow-xl">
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
                <div className="my-1 border-t border-slate-100" />
                <button
                  type="button"
                  onClick={() => {
                    applyCanvasRepoClusterLayout();
                    setOpenMenu(null);
                    requestAnimationFrame(() => void fitView({ padding: 0.12, duration: 280 }));
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-medium text-violet-700 hover:bg-violet-50"
                >
                  <Sparkles className="h-3.5 w-3.5 text-violet-600" />
                  {isZh ? '按项目仓库聚类' : 'Cluster by Repo'}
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

      {/* Bottom-Right Viewport HUD */}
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
                {canvasItems.map((item, idx) => {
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
                      {idx < 9 && (
                        <span className="shrink-0 rounded border border-slate-200 bg-slate-50 px-1 font-mono text-[9.5px] text-slate-400">
                          {idx + 1}
                        </span>
                      )}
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
          <CanvasZoomPercentText />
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

      <ContextMenu
        open={Boolean(canvasCtx)}
        x={canvasCtx?.x ?? 0}
        y={canvasCtx?.y ?? 0}
        items={buildCanvasContextMenuItems()}
        onClose={() => setCanvasCtx(null)}
        minWidth={224}
      />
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
