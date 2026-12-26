import type {
  AgentDetection,
  AgentId,
  ApprovalRequest,
  DiffResponse,
  EventNode,
  Run,
  Task,
  TaskChecklistItem,
  TaskPriority,
  TaskStatus
} from '@phasor/protocol';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  Brain,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Copy,
  CopyCheck,
  CornerDownRight,
  ExternalLink,
  FileDiff,
  FilePenLine,
  FileText,
  Filter,
  Folder,
  GitBranch,
  GitCommit,
  GitFork,
  GripVertical,
  Layers,
  LayoutGrid,
  ListChecks,
  Maximize2,
  MessageSquare,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Square,
  Terminal,
  Trash2,
  Wrench,
  X,
  Zap
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { useI18n } from '../i18n';
import { resolveAgentSelectionDefaults } from '../lib/agent-defaults';
import {
  popoverUpVariants,
  SILK_EXIT_EASE,
  silkGentleSpring,
  silkPanelSpring,
  silkSnappySpring
} from '../lib/motion';
import { usePhasorStore } from '../store';
import { AgentBrandIcon } from './AgentBrandIcon';
import { ContextMenu, type ContextMenuEntry, type ContextMenuState } from './ContextMenu';
import { ContextUsageRing, computeTaskContextUsage } from './ContextUsageRing';
import { HeartbeatModal } from './HeartbeatModal';
import { SessionConversationPane } from './SessionConversationPane';
import { SmoothCollapse } from './ui/SmoothCollapse';
import { WorkflowStudioModal } from './WorkflowStudioModal';

type SwimlaneMode = 'none' | 'project' | 'agent';

const PRIORITY_ORDER: Record<TaskPriority, number> = {
  urgent: 0,
  high: 1,
  normal: 2,
  low: 3
};

const PRIORITY_CYCLE: TaskPriority[] = ['urgent', 'high', 'normal', 'low'];

const PRIORITY_STYLES: Record<TaskPriority, string> = {
  urgent: 'border-rose-200 bg-rose-50 text-rose-700',
  high: 'border-amber-200 bg-amber-50 text-amber-800',
  normal: 'border-slate-200 bg-slate-50 text-slate-600',
  low: 'border-slate-200 bg-white text-slate-400'
};

function buildRunPromptFromTask(task: Task): string {
  const parts: string[] = [task.title.trim()];
  if (task.description.trim()) {
    parts.push(task.description.trim());
  }
  const pendingItems = (task.checklist ?? []).filter((c) => !c.done);
  if (pendingItems.length > 0) {
    parts.push(`待完成子任务清单：\n${pendingItems.map((c) => `- ${c.text}`).join('\n')}`);
  }
  return parts.join('\n\n');
}

function repoBasename(repoPath: string): string {
  const clean = repoPath.replace(/[\\/]+$/, '');
  const parts = clean.split(/[\\/]/);
  return parts[parts.length - 1] || repoPath;
}

function getProjectBadgeStyle(_name: string): { badge: string; icon: string } {
  return {
    badge: 'border-transparent bg-slate-100/85 text-slate-600',
    icon: 'text-slate-400'
  };
}

function getBranchBadgeStyle(_branchName: string): string {
  return 'border-transparent bg-slate-100/70 text-slate-500';
}

interface BoardTaskCardProps {
  task: Task;
  runs: Run[];
  nodes: EventNode[];
  diff?: DiffResponse;
  pendingApproval?: ApprovalRequest;
  agents: AgentDetection[];
  selected: boolean;
  isDrawerActive?: boolean;
  isDragging: boolean;
  onToggleSelect: (taskId: string) => void;
  onDragStart: (e: React.DragEvent, taskId: string) => void;
  onDragEnd: () => void;
  onOpenChat: (taskId: string) => void;
  onInspect: (taskId: string) => void;
}

type BoardLiveStepKind = 'thought' | 'read' | 'edit' | 'search' | 'command' | 'tool' | 'message';

interface BoardLiveStep {
  id: string;
  kind: BoardLiveStepKind;
  label: string;
  text: string;
}

function classifyBoardNodeStep(node: EventNode, isZh: boolean): BoardLiveStep | null {
  if (node.type === 'thought') {
    const firstLine = node.content.trim().split(/\r?\n/)[0] || node.title;
    return {
      id: node.id,
      kind: 'thought',
      label: isZh ? '思考' : 'Think',
      text: firstLine.slice(0, 96)
    };
  }
  if (node.type === 'tool_call') {
    const toolName = String(node.meta?.toolName ?? node.title ?? 'tool').trim();
    const acpKind = String(node.meta?.acpKind ?? '').toLowerCase();
    const lower = toolName.toLowerCase();
    const locations = Array.isArray(node.meta?.locations)
      ? (node.meta.locations as Array<{ path?: string }>)
      : [];
    let filePath = locations[0]?.path ? String(locations[0].path) : '';
    let cmdPreview = '';
    let searchPreview = '';
    if (
      !filePath ||
      lower.includes('command') ||
      lower.includes('bash') ||
      lower.includes('grep') ||
      lower.includes('search')
    ) {
      try {
        const parsed = JSON.parse(node.content) as Record<string, unknown>;
        if (!filePath) {
          const cand =
            parsed.Path ??
            parsed.path ??
            parsed.file_path ??
            parsed.AbsolutePath ??
            parsed.TargetFile;
          if (typeof cand === 'string') filePath = cand;
        }
        const cmd = parsed.CommandLine ?? parsed.command ?? parsed.cmd;
        if (typeof cmd === 'string') cmdPreview = cmd.trim();
        const q = parsed.Query ?? parsed.query ?? parsed.Pattern ?? parsed.pattern;
        if (typeof q === 'string') searchPreview = q.trim();
      } catch {
        // Ignore non-JSON payload
      }
    }
    const shortPath = filePath
      ? filePath.replace(/\\/g, '/').split('/').filter(Boolean).slice(-2).join('/')
      : '';

    if (acpKind === 'read' || /read_file|view_file|list_dir|^read$/i.test(lower)) {
      return {
        id: node.id,
        kind: 'read',
        label: isZh ? '读文件' : 'Read',
        text: shortPath || toolName
      };
    }
    if (
      acpKind === 'edit' ||
      /edit_file|write_file|replace_file|write_to_file|^edit$|^write$/i.test(lower)
    ) {
      return {
        id: node.id,
        kind: 'edit',
        label: isZh ? '改文件' : 'Edit',
        text: shortPath || toolName
      };
    }
    if (acpKind === 'search' || /grep|search|find_by_name|glob/i.test(lower)) {
      return {
        id: node.id,
        kind: 'search',
        label: isZh ? '搜索' : 'Search',
        text: searchPreview || shortPath || toolName
      };
    }
    if (acpKind === 'execute' || /run_command|bash|shell|exec/i.test(lower)) {
      return {
        id: node.id,
        kind: 'command',
        label: isZh ? '命令' : 'Run',
        text: (cmdPreview || toolName).slice(0, 96)
      };
    }
    return {
      id: node.id,
      kind: 'tool',
      label: isZh ? '工具' : 'Tool',
      text: shortPath ? `${toolName} · ${shortPath}` : toolName
    };
  }
  if (node.type === 'message' && node.content.trim()) {
    return {
      id: node.id,
      kind: 'message',
      label: isZh ? '输出' : 'Reply',
      text: node.content.trim().split(/\r?\n/)[0].slice(0, 96)
    };
  }
  return null;
}

function LiveStepIcon({ kind }: { kind: BoardLiveStepKind }) {
  switch (kind) {
    case 'thought':
      return <Brain className="mt-0.5 h-2.5 w-2.5 shrink-0 text-violet-500" />;
    case 'read':
      return <FileText className="mt-0.5 h-2.5 w-2.5 shrink-0 text-sky-600" />;
    case 'edit':
      return <FilePenLine className="mt-0.5 h-2.5 w-2.5 shrink-0 text-amber-600" />;
    case 'search':
      return <Search className="mt-0.5 h-2.5 w-2.5 shrink-0 text-indigo-500" />;
    case 'command':
      return <Terminal className="mt-0.5 h-2.5 w-2.5 shrink-0 text-slate-600" />;
    case 'message':
      return <MessageSquare className="mt-0.5 h-2.5 w-2.5 shrink-0 text-emerald-600" />;
    default:
      return <Wrench className="mt-0.5 h-2.5 w-2.5 shrink-0 text-slate-500" />;
  }
}

function LiveCardTraceFeed({
  nodes,
  activeRunId,
  busyAction,
  onStop
}: {
  nodes: EventNode[];
  activeRunId: string;
  busyAction: boolean;
  onStop: (e: React.MouseEvent) => void;
}) {
  const { t, locale } = useI18n();
  const isZh = locale === 'zh';
  const scrollRef = useRef<HTMLDivElement>(null);

  const steps = useMemo(() => {
    const runNodes = nodes.filter((n) => n.runId === activeRunId);
    const source = runNodes.length > 0 ? runNodes : nodes.slice(-24);
    const out: BoardLiveStep[] = [];
    for (const n of source) {
      const step = classifyBoardNodeStep(n, isZh);
      if (step) out.push(step);
    }
    return out.slice(-30);
  }, [nodes, activeRunId, isZh]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [steps.length, steps[steps.length - 1]?.text]);

  const readCount = steps.filter((s) => s.kind === 'read').length;
  const editCount = steps.filter((s) => s.kind === 'edit').length;
  const toolCount = steps.filter(
    (s) => s.kind === 'command' || s.kind === 'search' || s.kind === 'tool'
  ).length;

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="mt-2 overflow-hidden rounded-xl border border-sky-200/85 bg-gradient-to-b from-sky-50/80 to-white shadow-2xs"
    >
      <div className="flex items-center justify-between gap-1.5 border-b border-sky-100/90 px-2 py-1 text-[10px]">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-sky-500" />
          <span className="font-semibold text-sky-800">{isZh ? '实时执行过程' : 'Live Trace'}</span>
          {readCount > 0 && (
            <span className="rounded bg-white/90 px-1 text-[9px] text-sky-700">
              {isZh ? `读 ${readCount}` : `R ${readCount}`}
            </span>
          )}
          {editCount > 0 && (
            <span className="rounded bg-amber-50 px-1 text-[9px] text-amber-700">
              {isZh ? `改 ${editCount}` : `E ${editCount}`}
            </span>
          )}
          {toolCount > 0 && (
            <span className="rounded bg-slate-100 px-1 text-[9px] text-slate-600">
              {isZh ? `工具 ${toolCount}` : `T ${toolCount}`}
            </span>
          )}
        </div>
        <button
          type="button"
          disabled={busyAction}
          onClick={onStop}
          className="inline-flex shrink-0 items-center gap-0.5 rounded bg-rose-600 px-1.5 py-0.5 text-[9px] font-semibold text-white hover:bg-rose-500"
        >
          <Square className="h-2.5 w-2.5 fill-current" />
          {t.board.actions.stop}
        </button>
      </div>

      <div ref={scrollRef} className="max-h-32 space-y-1 overflow-y-auto px-2 py-1.5 text-[10px]">
        {steps.length === 0 ? (
          <div className="flex items-center gap-1.5 text-sky-700/80">
            <Brain className="h-3 w-3 animate-pulse text-sky-500" />
            <span>{isZh ? '正在启动并思考...' : 'Starting & thinking...'}</span>
          </div>
        ) : (
          steps.map((step) => (
            <div key={step.id} className="flex items-start gap-1.5 leading-snug">
              <LiveStepIcon kind={step.kind} />
              <span className="shrink-0 font-semibold text-slate-500">{step.label}</span>
              <span className="min-w-0 flex-1 truncate font-mono text-[9.5px] text-slate-700">
                {step.text}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function BoardAgentPicker({
  value,
  agents,
  onChange
}: {
  value: AgentId;
  agents: AgentDetection[];
  onChange: (nextAgent: AgentId) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [open]);

  const active = agents.find((a) => a.id === value);

  return (
    <div ref={ref} className="relative" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1 rounded-md border border-slate-200/80 bg-slate-100/90 px-1.5 py-0.5 text-[10px] font-medium text-slate-700 transition hover:border-sky-300 hover:bg-white"
      >
        <AgentBrandIcon agentId={value} size={12} />
        <span className="max-w-[78px] truncate">{active?.label ?? value}</span>
        <ChevronDown className="h-2.5 w-2.5 text-slate-400" />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            key="board-agent-picker-menu"
            variants={popoverUpVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            style={{ transformOrigin: 'bottom right' }}
            className="absolute right-0 bottom-full z-50 mb-1 w-44 rounded-xl border border-slate-200 bg-white p-1 shadow-xl"
          >
            <div className="max-h-56 overflow-y-auto">
              {agents.map((a) => {
                const selected = a.id === value;
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      onChange(a.id);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] transition ${
                      selected
                        ? 'bg-sky-50 font-semibold text-sky-900'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <AgentBrandIcon agentId={a.id} size={13} />
                      <span className="truncate">{a.label}</span>
                    </span>
                    {selected && <Check className="h-3 w-3 shrink-0 text-sky-600" />}
                  </button>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function BoardTaskCard({
  task,
  runs,
  nodes,
  diff,
  pendingApproval,
  agents,
  selected,
  isDrawerActive,
  isDragging,
  onToggleSelect,
  onDragStart,
  onDragEnd,
  onOpenChat,
  onInspect,
  onContextMenu
}: BoardTaskCardProps & { onContextMenu?: (e: React.MouseEvent, task: Task) => void }) {
  const { t, locale } = useI18n();
  const isZh = locale === 'zh';
  const stopRun = usePhasorStore((s) => s.stopRun);
  const allTasks = usePhasorStore((s) => s.tasks);
  const quotas = usePhasorStore((s) => s.quotas);
  const settings = usePhasorStore((s) => s.settings);
  const parentTopic = task.parentTaskId
    ? allTasks.find((item) => item.id === task.parentTaskId)
    : null;
  const childTopics = useMemo(
    () => allTasks.filter((item) => item.parentTaskId === task.id && !item.archived),
    [allTasks, task.id]
  );
  const projectName = useMemo(() => {
    const norm = (task.repoPath || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
    const matched = (settings.projects ?? []).find(
      (p) => p.repoPath.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase() === norm
    );
    return matched?.name || repoBasename(task.repoPath);
  }, [task.repoPath, settings.projects]);
  const [checklistOpen, setChecklistOpen] = useState(false);
  const [newCheckText, setNewCheckText] = useState('');
  const [busyAction, setBusyAction] = useState(false);

  const activeRun = runs.find((r) => r.status === 'running');
  const lastRun = runs.length > 0 ? runs[runs.length - 1] : null;
  const isFailed = task.status === 'failed' || (!activeRun && lastRun?.status === 'failed');
  const isRateLimited = !activeRun && lastRun?.status === 'rate_limited';
  const changedCount = diff?.changedFiles.length ?? 0;
  const priority: TaskPriority = task.priority ?? 'normal';
  const checklist = task.checklist ?? [];
  const doneChecks = checklist.filter((c) => c.done).length;
  const contextUsage = computeTaskContextUsage(task, runs, settings.providers);

  const cyclePriority = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const idx = PRIORITY_CYCLE.indexOf(priority);
    const next = PRIORITY_CYCLE[(idx + 1) % PRIORITY_CYCLE.length];
    await api.updateTask(task.id, { priority: next });
  };

  const toggleChecklistItem = async (itemId: string) => {
    const next = checklist.map((item) =>
      item.id === itemId ? { ...item, done: !item.done } : item
    );
    await api.updateTask(task.id, { checklist: next });
  };

  const addChecklistItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCheckText.trim()) return;
    const next: TaskChecklistItem[] = [
      ...checklist,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        text: newCheckText.trim(),
        done: false
      }
    ];
    setNewCheckText('');
    await api.updateTask(task.id, { checklist: next });
  };

  const removeChecklistItem = async (itemId: string) => {
    const next = checklist.filter((item) => item.id !== itemId);
    await api.updateTask(task.id, { checklist: next });
  };

  const dispatchSubtaskItem = async (item: TaskChecklistItem) => {
    if (busyAction || !item.text.trim()) return;
    setBusyAction(true);
    try {
      onOpenChat(task.id);
      await api.startRun(task.id, {
        prompt: item.text.trim(),
        ...(activeRun ? { activeTurnBehavior: 'queue' } : {})
      });
      if (!item.done) {
        const next = checklist.map((c) => (c.id === item.id ? { ...c, done: true } : c));
        await api.updateTask(task.id, { checklist: next });
      }
    } finally {
      setBusyAction(false);
    }
  };

  const dispatchAllPendingSubtasks = async () => {
    const pending = checklist.filter((c) => !c.done && c.text.trim());
    if (busyAction || pending.length === 0) return;
    setBusyAction(true);
    try {
      onOpenChat(task.id);
      for (let i = 0; i < pending.length; i += 1) {
        const item = pending[i];
        await api.startRun(task.id, {
          prompt: item.text.trim(),
          ...(activeRun || i > 0 ? { activeTurnBehavior: 'queue' } : {})
        });
      }
      const next = checklist.map((c) => (!c.done ? { ...c, done: true } : c));
      await api.updateTask(task.id, { checklist: next });
    } finally {
      setBusyAction(false);
    }
  };

  const handleQuickStart = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (busyAction || activeRun) return;
    setBusyAction(true);
    try {
      let promptToRun = lastRun?.prompt ?? buildRunPromptFromTask(task);
      if (promptToRun.startsWith('[Cross-Agent Context Sync]')) {
        const m = promptToRun.match(/##\s*User Request\s*\r?\n+([\s\S]*)$/i);
        if (m?.[1]?.trim()) promptToRun = m[1].trim();
      } else if (promptToRun.startsWith('[Compacted Context Checkpoint]')) {
        const m = promptToRun.match(/\[User Message\]\s*\r?\n+([\s\S]*)$/i);
        if (m?.[1]?.trim()) promptToRun = m[1].trim();
      }
      await api.startRun(task.id, { prompt: promptToRun });
    } finally {
      setBusyAction(false);
    }
  };

  const handleStop = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!activeRun || busyAction) return;
    setBusyAction(true);
    try {
      await stopRun(activeRun.id, task.id);
    } finally {
      setBusyAction(false);
    }
  };

  const handleAgentChange = async (nextAgent: AgentId) => {
    if (nextAgent === task.activeAgentId) return;
    const resolved = resolveAgentSelectionDefaults(nextAgent, settings, agents, quotas);
    await api.updateTask(task.id, {
      activeAgentId: nextAgent,
      activeProfileId: resolved.profileId,
      activeModel: resolved.model,
      reasoningEffort: resolved.reasoningEffort
    });
  };

  const handleQuickCommit = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (busyAction) return;
    setBusyAction(true);
    try {
      await api.commitTaskGit(task.id, `chore: complete ${task.title}`);
    } finally {
      setBusyAction(false);
    }
  };

  const handleCleanupWorktree = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (busyAction) return;
    setBusyAction(true);
    try {
      await api.cleanupWorktree(task.id);
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <motion.div
      layout="position"
      initial={{ opacity: 0, scale: 0.985 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.975, transition: { duration: 0.11, ease: SILK_EXIT_EASE } }}
      transition={silkGentleSpring}
    >
      <div
        draggable
        onDragStart={(e) => onDragStart(e, task.id)}
        onDragEnd={onDragEnd}
        onClick={() => onOpenChat(task.id)}
        onContextMenu={(e) => {
          if (!onContextMenu) return;
          e.preventDefault();
          e.stopPropagation();
          onContextMenu(e, task);
        }}
        className={`group phasor-card phasor-card-hover cursor-pointer rounded-xl p-3 text-left transition-[border-color,background-color,box-shadow,opacity] duration-150 ${
          activeRun
            ? 'phasor-node-running border-sky-300'
            : isDrawerActive
              ? 'border-slate-300 bg-slate-50/40 shadow-[0_4px_16px_-6px_rgba(15,23,42,0.14)] ring-1 ring-slate-900/10'
              : pendingApproval
                ? 'border-amber-300 bg-amber-50/30'
                : isFailed
                  ? 'border-rose-300 bg-rose-50/30'
                  : 'border-slate-200/80'
        } ${parentTopic ? 'border-l-[2.5px] border-l-slate-300' : ''} ${
          selected && !isDrawerActive ? 'ring-2 ring-slate-900/20' : ''
        } ${isDragging ? 'opacity-50' : ''} ${task.archived ? 'opacity-70' : ''}`}
      >
        {/* Top Row: Checkbox + Project Badge + Priority + Title + Grip/Archive */}
        <div className="flex items-start justify-between gap-1.5">
          <div className="flex min-w-0 flex-1 items-start gap-1.5">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleSelect(task.id);
              }}
              className="mt-0.5 shrink-0 text-slate-300 transition hover:text-sky-600"
            >
              {selected ? (
                <CheckSquare className="h-3.5 w-3.5 text-sky-600" />
              ) : (
                <Square className="h-3.5 w-3.5 opacity-60 group-hover:opacity-100" />
              )}
            </button>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1">
                {(() => {
                  const projStyle = getProjectBadgeStyle(projectName);
                  return (
                    <span
                      title={task.repoPath}
                      className={`inline-flex max-w-[120px] items-center gap-1 truncate rounded-md border px-1.5 py-0 text-[9.5px] font-semibold ${projStyle.badge}`}
                    >
                      <Folder className={`h-2.5 w-2.5 shrink-0 ${projStyle.icon}`} />
                      <span className="truncate">{projectName}</span>
                    </span>
                  );
                })()}
                <button
                  type="button"
                  onClick={cyclePriority}
                  className={`rounded border px-1.5 py-0 text-[9px] font-semibold transition ${PRIORITY_STYLES[priority]}`}
                >
                  {t.board.priorities[priority]}
                </button>
                {isFailed && (
                  <span className="inline-flex items-center gap-0.5 rounded bg-rose-100 px-1.5 py-0 text-[9px] font-semibold text-rose-700">
                    <AlertTriangle className="h-2.5 w-2.5" />
                    {t.board.badges.failed}
                  </span>
                )}
                {isRateLimited && (
                  <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0 text-[9px] font-semibold text-amber-800">
                    <Zap className="h-2.5 w-2.5" />
                    {t.board.badges.rateLimited}
                  </span>
                )}
                {pendingApproval && (
                  <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0 text-[9px] font-semibold text-amber-800">
                    <ShieldAlert className="h-2.5 w-2.5 animate-pulse" />
                    {t.board.badges.pendingApproval}
                  </span>
                )}
              </div>
              {parentTopic && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenChat(parentTopic.id);
                  }}
                  title={
                    isZh ? `打开父主题：${parentTopic.title}` : `Open parent: ${parentTopic.title}`
                  }
                  className="mt-1 inline-flex max-w-full items-center gap-1 truncate rounded-md bg-slate-100/80 px-1.5 py-0.5 text-[9.5px] font-medium text-slate-600 transition hover:bg-slate-200/70"
                >
                  <CornerDownRight className="h-2.5 w-2.5 shrink-0 text-slate-400" />
                  <span className="shrink-0 text-slate-400">{isZh ? '属于' : 'In'}</span>
                  <span className="truncate font-semibold text-slate-700">{parentTopic.title}</span>
                </button>
              )}
              <div className="mt-1 line-clamp-2 text-xs font-semibold text-slate-900">
                {task.title}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              title={task.archived ? t.board.actions.unarchive : t.board.actions.archive}
              onClick={(e) => {
                e.stopPropagation();
                void api.updateTask(task.id, { archived: !task.archived });
              }}
              className="rounded p-1 text-slate-300 opacity-0 transition group-hover:opacity-100 hover:bg-slate-100 hover:text-slate-600"
            >
              {task.archived ? (
                <ArchiveRestore className="h-3 w-3" />
              ) : (
                <Archive className="h-3 w-3" />
              )}
            </button>
            <GripVertical className="h-3.5 w-3.5 text-slate-300" />
          </div>
        </div>

        {task.description && (
          <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-slate-500">
            {task.description}
          </p>
        )}

        {/* Live Execution / Blocker Micro-Ticker */}
        {pendingApproval && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="mt-2 rounded-lg border border-amber-200 bg-amber-50/90 p-2 text-[10px] text-amber-900"
          >
            <div className="truncate font-semibold">{pendingApproval.title}</div>
            <div className="mt-1.5 flex items-center justify-end gap-1">
              <button
                type="button"
                onClick={() => void api.resolveApproval(pendingApproval.id, { decision: 'reject' })}
                className="rounded border border-rose-200 bg-white px-2 py-0.5 font-semibold text-rose-700 hover:bg-rose-50"
              >
                {t.approval.reject}
              </button>
              <button
                type="button"
                onClick={() =>
                  void api.resolveApproval(pendingApproval.id, { decision: 'allow_once' })
                }
                className="rounded bg-slate-900 px-2 py-0.5 font-semibold text-white hover:bg-slate-800"
              >
                {t.approval.allowOnce}
              </button>
            </div>
          </div>
        )}

        {activeRun && !pendingApproval && (
          <LiveCardTraceFeed
            nodes={nodes}
            activeRunId={activeRun.id}
            busyAction={busyAction}
            onStop={handleStop}
          />
        )}

        {/* Linked Child Sub-topics Strip for Parent Topics */}
        {childTopics.length > 0 && (
          <div className="mt-2 space-y-1 rounded-lg border border-slate-200/70 bg-slate-50/65 px-2 py-1.5 text-[10px]">
            <div className="flex items-center gap-1 font-semibold text-slate-600">
              <GitFork className="h-2.5 w-2.5 text-slate-400" />
              <span>
                {isZh ? `关联子主题 (${childTopics.length})` : `Sub-topics (${childTopics.length})`}
              </span>
            </div>
            <div className="space-y-0.5">
              {childTopics.slice(0, 3).map((child) => (
                <button
                  key={child.id}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenChat(child.id);
                  }}
                  className="flex w-full items-center justify-between gap-1.5 rounded-md px-1.5 py-0.5 text-left text-slate-700 transition hover:bg-white"
                >
                  <span className="flex min-w-0 items-center gap-1">
                    <CornerDownRight className="h-2.5 w-2.5 shrink-0 text-slate-400" />
                    <AgentBrandIcon agentId={child.activeAgentId} size={11} />
                    <span className="truncate font-medium">{child.title}</span>
                  </span>
                  <span
                    className={`shrink-0 rounded-full px-1.5 py-0 text-[9px] font-medium ${
                      child.status === 'running'
                        ? 'bg-sky-100 text-sky-700'
                        : child.status === 'done'
                          ? 'bg-emerald-100 text-emerald-700'
                          : child.status === 'failed'
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-slate-200/70 text-slate-500'
                    }`}
                  >
                    {t.board.cols[
                      child.status === 'planning'
                        ? 'todo'
                        : child.status === 'failed'
                          ? 'review'
                          : child.status
                    ] ?? child.status}
                  </span>
                </button>
              ))}
              {childTopics.length > 3 && (
                <div className="pl-4 text-[9.5px] text-slate-400">
                  +{childTopics.length - 3} {isZh ? '更多子主题' : 'more'}
                </div>
              )}
            </div>
          </div>
        )}

        {!activeRun && isFailed && !pendingApproval && (
          <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-rose-200/90 bg-rose-50/80 px-2 py-1 text-[10px] text-rose-800">
            <span className="truncate">{lastRun?.errorMessage ?? t.board.badges.failed}</span>
            <button
              type="button"
              disabled={busyAction}
              onClick={(e) => {
                e.stopPropagation();
                void handleQuickStart(e);
              }}
              className="inline-flex shrink-0 items-center gap-0.5 rounded bg-rose-600 px-1.5 py-0.5 text-[9px] font-semibold text-white hover:bg-rose-500"
            >
              <RotateCcw className="h-2.5 w-2.5" />
              {t.board.actions.retry}
            </button>
          </div>
        )}

        {/* Checklist Progress & Inline Editor */}
        <div className="mt-2">
          <div className="flex items-center justify-between text-[10px]">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setChecklistOpen((v) => !v);
              }}
              className={`inline-flex items-center gap-1 rounded px-1 py-0.5 font-medium transition ${
                checklist.length > 0
                  ? 'text-slate-600 hover:bg-slate-100'
                  : 'text-slate-400 opacity-0 group-hover:opacity-100 hover:bg-slate-100 hover:text-slate-600'
              }`}
            >
              <ListChecks className="h-3 w-3 text-sky-600" />
              <span>
                {checklist.length > 0
                  ? `${doneChecks}/${checklist.length}`
                  : t.board.actions.addChecklist}
              </span>
              {checklistOpen ? (
                <ChevronDown className="h-3 w-3" />
              ) : (
                <ChevronRight className="h-3 w-3" />
              )}
            </button>

            {checklist.length > 0 && (
              <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full bg-emerald-500 transition-all"
                  style={{ width: `${Math.round((doneChecks / checklist.length) * 100)}%` }}
                />
              </div>
            )}
          </div>

          <SmoothCollapse open={checklistOpen}>
            <div
              onClick={(e) => e.stopPropagation()}
              className="mt-1.5 space-y-1 rounded-lg border border-slate-200/80 bg-slate-50/70 p-2 text-[11px]"
            >
              {checklist.map((item) => (
                <div
                  key={item.id}
                  className="group/sub flex items-center justify-between gap-1.5 rounded-md px-1 py-0.5 transition hover:bg-white"
                >
                  <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-slate-700">
                    <input
                      type="checkbox"
                      checked={item.done}
                      onChange={() => void toggleChecklistItem(item.id)}
                      className="h-3 w-3 shrink-0 accent-emerald-600"
                    />
                    <span className={`truncate ${item.done ? 'line-through text-slate-400' : ''}`}>
                      {item.text}
                    </span>
                  </label>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => void dispatchSubtaskItem(item)}
                      title={isZh ? '发送此子任务执行' : 'Send subtask to execute'}
                      className="inline-flex items-center gap-0.5 rounded bg-sky-50 px-1.5 py-0.5 text-[9.5px] font-semibold text-sky-700 transition hover:bg-sky-600 hover:text-white disabled:opacity-40"
                    >
                      <Send className="h-2.5 w-2.5" />
                      <span>{isZh ? '发送' : 'Run'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void removeChecklistItem(item.id)}
                      title={isZh ? '删除' : 'Remove'}
                      className="rounded p-0.5 text-slate-300 opacity-0 transition hover:bg-rose-50 hover:text-rose-500 group-hover/sub:opacity-100"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  </div>
                </div>
              ))}
              <form onSubmit={addChecklistItem} className="flex items-center gap-1 pt-1">
                <input
                  value={newCheckText}
                  onChange={(e) => setNewCheckText(e.target.value)}
                  placeholder={t.board.actions.addChecklist}
                  className="min-w-0 flex-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] outline-none focus:border-sky-400"
                />
                <button
                  type="submit"
                  disabled={!newCheckText.trim()}
                  className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold text-white disabled:opacity-40"
                >
                  <Plus className="h-3 w-3" />
                </button>
              </form>
              {checklist.some((c) => !c.done) && (
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => void dispatchAllPendingSubtasks()}
                  className="mt-1 flex w-full items-center justify-center gap-1 rounded-md bg-slate-900 py-1 text-[10px] font-semibold text-white transition hover:bg-slate-800 disabled:opacity-40"
                >
                  <Send className="h-2.5 w-2.5" />
                  <span>
                    {isZh
                      ? `发送全部待执行子任务 (${checklist.filter((c) => !c.done).length})`
                      : `Send all pending subtasks (${checklist.filter((c) => !c.done).length})`}
                  </span>
                </button>
              )}
            </div>
          </SmoothCollapse>
        </div>

        {/* Footer Telemetry & Inline Actions */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5 border-t border-slate-100 pt-2 text-[10px]">
          <div className="flex min-w-0 items-center gap-1.5">
            <span
              title={task.branchName}
              className={`inline-flex max-w-[122px] items-center gap-1 truncate rounded-md border px-1.5 py-0 font-mono text-[9.5px] font-medium ${getBranchBadgeStyle(task.branchName)}`}
            >
              <GitBranch className="h-2.5 w-2.5 shrink-0" />
              <span className="truncate">{task.branchName}</span>
            </span>
            {changedCount > 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onInspect(task.id);
                }}
                title={t.board.actions.inspect}
                className="inline-flex items-center gap-0.5 rounded bg-sky-50 px-1.5 py-0.5 font-mono font-semibold text-sky-700 hover:bg-sky-100"
              >
                <FileDiff className="h-2.5 w-2.5" />±{changedCount}
              </button>
            )}
            <ContextUsageRing usage={contextUsage} variant="sidebar" />
          </div>

          <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
            {!activeRun && (task.status === 'todo' || task.status === 'planning') && (
              <button
                type="button"
                disabled={busyAction}
                onClick={handleQuickStart}
                title={t.board.actions.start}
                className="inline-flex items-center gap-0.5 rounded-md bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-slate-800"
              >
                <Play className="h-2.5 w-2.5 fill-current" />
                {t.board.actions.start}
              </button>
            )}

            {task.status === 'done' && changedCount > 0 && (
              <button
                type="button"
                disabled={busyAction}
                onClick={handleQuickCommit}
                className="inline-flex items-center gap-0.5 rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 hover:bg-emerald-100"
              >
                <GitCommit className="h-2.5 w-2.5" />
                {t.board.actions.commit}
              </button>
            )}

            {task.status === 'done' && task.useWorktree && (
              <button
                type="button"
                disabled={busyAction}
                onClick={handleCleanupWorktree}
                className="inline-flex items-center gap-0.5 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-100"
              >
                {t.board.actions.cleanupWorktree}
              </button>
            )}

            <BoardAgentPicker
              value={task.activeAgentId}
              agents={agents}
              onChange={(nextAgent) => void handleAgentChange(nextAgent)}
            />
          </div>
        </div>
      </div>
    </motion.div>
  );
}

export function BoardView() {
  const {
    tasks,
    selectedTaskId,
    runsByTask,
    nodesByTask,
    diffByTask,
    approvals,
    agents,
    settings,
    selectTask,
    hydrateTasks,
    setViewMode,
    addTaskToCanvas,
    setShowCreateModal,
    requestDeleteTask,
    saveSettings,
    openTaskReviewInInspector
  } = usePhasorStore();
  const { locale, t } = useI18n();
  const stopRun = usePhasorStore((s) => s.stopRun);
  const [boardCtx, setBoardCtx] = useState<ContextMenuState<
    | { kind: 'card'; task: Task }
    | { kind: 'column'; colId: TaskStatus; colLabel: string; count: number }
  > | null>(null);

  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [showHeartbeatModal, setShowHeartbeatModal] = useState(false);
  const [showWorkflowModal, setShowWorkflowModal] = useState(false);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [projectFilter, setProjectFilter] = useState('all');
  const [agentFilter, setAgentFilter] = useState('all');
  const [blockedOnly, setBlockedOnly] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [swimlaneMode, setSwimlaneMode] = useState<SwimlaneMode>('none');
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [drawerTaskId, setDrawerTaskId] = useState<string | null>(null);
  const [drawerWidth, setDrawerWidth] = useState<number>(500);
  const [editingDrawerTitle, setEditingDrawerTitle] = useState(false);
  const [drawerTitleDraft, setDrawerTitleDraft] = useState('');
  const prevSelectedTaskIdRef = useRef<string | null>(selectedTaskId);
  const drawerShellRef = useRef<HTMLDivElement>(null);
  const drawerInnerRef = useRef<HTMLDivElement>(null);
  const lastDrawerTaskRef = useRef<Task | null>(null);
  const drawerTask = drawerTaskId ? (tasks.find((item) => item.id === drawerTaskId) ?? null) : null;
  if (drawerTask) {
    lastDrawerTaskRef.current = drawerTask;
  }
  const activeDrawerTask = drawerTask ?? lastDrawerTaskRef.current;
  const drawerRuns = activeDrawerTask ? (runsByTask[activeDrawerTask.id] ?? []) : [];
  const drawerActiveRun = drawerRuns.find((r) => r.status === 'running');
  const drawerDiff = activeDrawerTask ? diffByTask[activeDrawerTask.id] : undefined;
  const availableAgents = agents.filter((a) => a.available);

  useEffect(() => {
    if (selectedTaskId === prevSelectedTaskIdRef.current) return;
    prevSelectedTaskIdRef.current = selectedTaskId;
    if (selectedTaskId && tasks.some((item) => item.id === selectedTaskId)) {
      setDrawerTaskId(selectedTaskId);
    }
  }, [selectedTaskId, tasks]);

  useEffect(() => {
    setEditingDrawerTitle(false);
    setDrawerTitleDraft(drawerTask?.title ?? '');
  }, [drawerTask?.id]);

  const commitDrawerTitle = async () => {
    setEditingDrawerTitle(false);
    const trimmed = drawerTitleDraft.trim();
    if (!drawerTask || !trimmed || trimmed === drawerTask.title) return;
    await api.updateTask(drawerTask.id, { title: trimmed });
  };

  useEffect(() => {
    if (!drawerTaskId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawerTaskId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerTaskId]);

  const startResizeDrawer = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = drawerInnerRef.current?.getBoundingClientRect().width || drawerWidth;
    let latestW = startW;
    let rafId = 0;

    document.body.setAttribute('data-resizing', 'true');
    drawerShellRef.current?.setAttribute('data-resizing', 'true');
    drawerInnerRef.current?.setAttribute('data-resizing', 'true');

    const applyWidth = () => {
      rafId = 0;
      if (drawerInnerRef.current) {
        drawerInnerRef.current.style.setProperty('--board-drawer-w', `${latestW}px`);
      }
      if (drawerShellRef.current) {
        drawerShellRef.current.style.width = `${latestW}px`;
      }
    };

    const onMove = (ev: MouseEvent) => {
      latestW = Math.min(780, Math.max(360, Math.round(startW + (startX - ev.clientX))));
      if (!rafId) {
        rafId = window.requestAnimationFrame(applyWidth);
      }
    };
    const onUp = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      document.body.removeAttribute('data-resizing');
      drawerShellRef.current?.removeAttribute('data-resizing');
      drawerInnerRef.current?.removeAttribute('data-resizing');
      setDrawerWidth(latestW);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };
  const [batchBusy, setBatchBusy] = useState(false);

  const boardCfg = settings.board ?? {
    autoStartOnRunning: true,
    autoReviewOnReview: false,
    reviewAgentId: null,
    reviewPrompt: '请审查当前工作区的代码变更与架构边界，总结改动亮点、潜在风险及验收结论。',
    pinBlockedFirst: true
  };

  useEffect(() => {
    const ids = tasks.map((item) => item.id);
    if (ids.length > 0) {
      void hydrateTasks(ids);
    }
  }, [tasks, hydrateTasks]);

  const approvalByTask = useMemo(() => {
    const map = new Map<string, ApprovalRequest>();
    for (const req of approvals) {
      if (req.status === 'pending' && !map.has(req.taskId)) {
        map.set(req.taskId, req);
      }
    }
    return map;
  }, [approvals]);

  const archivedCount = useMemo(() => tasks.filter((item) => item.archived).length, [tasks]);

  const distinctProjects = useMemo(() => {
    const set = new Set<string>();
    for (const item of tasks) set.add(item.repoPath);
    return Array.from(set);
  }, [tasks]);

  const distinctAgents = useMemo(() => {
    const set = new Set<AgentId>();
    for (const item of tasks) set.add(item.activeAgentId);
    return Array.from(set);
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((item) => {
      if ((item.kind ?? 'task') === 'session') return false;
      if (!showArchived && item.archived) return false;
      if (projectFilter !== 'all' && item.repoPath !== projectFilter) return false;
      if (agentFilter !== 'all' && item.activeAgentId !== agentFilter) return false;
      if (blockedOnly) {
        const runs = runsByTask[item.id] ?? [];
        const lastRun = runs[runs.length - 1];
        const isBlocked =
          approvalByTask.has(item.id) ||
          item.status === 'failed' ||
          lastRun?.status === 'failed' ||
          lastRun?.status === 'rate_limited';
        if (!isBlocked) return false;
      }
      if (q) {
        const hay =
          `${item.title}\n${item.description}\n${item.branchName}\n${item.activeAgentId}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    tasks,
    showArchived,
    projectFilter,
    agentFilter,
    blockedOnly,
    searchQuery,
    runsByTask,
    approvalByTask
  ]);

  const runningCount = useMemo(
    () => filteredTasks.filter((item) => item.status === 'running').length,
    [filteredTasks]
  );
  const failedCount = useMemo(
    () =>
      filteredTasks.filter((item) => {
        const runs = runsByTask[item.id] ?? [];
        const last = runs[runs.length - 1];
        return item.status === 'failed' || (item.status !== 'running' && last?.status === 'failed');
      }).length,
    [filteredTasks, runsByTask]
  );
  const pendingApprovalCount = useMemo(
    () => filteredTasks.filter((item) => approvalByTask.has(item.id)).length,
    [filteredTasks, approvalByTask]
  );

  const columns: Array<{ id: TaskStatus; label: string; dot: string; countBg: string }> = [
    {
      id: 'todo',
      label: t.board.cols.todo,
      dot: 'bg-slate-400',
      countBg: 'bg-slate-200/80 text-slate-700'
    },
    {
      id: 'running',
      label: t.board.cols.running,
      dot: 'bg-sky-500',
      countBg: 'bg-sky-100 text-sky-700'
    },
    {
      id: 'review',
      label: t.board.cols.review,
      dot: 'bg-violet-500',
      countBg: 'bg-violet-100 text-violet-700'
    },
    {
      id: 'done',
      label: t.board.cols.done,
      dot: 'bg-emerald-500',
      countBg: 'bg-emerald-100 text-emerald-700'
    }
  ];

  const sortColumnTasks = (list: Task[]): Task[] => {
    return [...list].sort((a, b) => {
      if (boardCfg.pinBlockedFirst) {
        const aRuns = runsByTask[a.id] ?? [];
        const bRuns = runsByTask[b.id] ?? [];
        const aLast = aRuns[aRuns.length - 1];
        const bLast = bRuns[bRuns.length - 1];
        const aScore = approvalByTask.has(a.id)
          ? 0
          : a.status === 'failed' || aLast?.status === 'failed' || aLast?.status === 'rate_limited'
            ? 1
            : a.status === 'running'
              ? 2
              : 3;
        const bScore = approvalByTask.has(b.id)
          ? 0
          : b.status === 'failed' || bLast?.status === 'failed' || bLast?.status === 'rate_limited'
            ? 1
            : b.status === 'running'
              ? 2
              : 3;
        if (aScore !== bScore) return aScore - bScore;
      }
      const pa = PRIORITY_ORDER[a.priority ?? 'normal'] ?? 2;
      const pb = PRIORITY_ORDER[b.priority ?? 'normal'] ?? 2;
      if (pa !== pb) return pa - pb;
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    });
  };

  const handleDropToColumn = async (taskId: string, colStatus: TaskStatus) => {
    const task = tasks.find((item) => item.id === taskId);
    if (!task) return;
    await api.updateTask(taskId, { status: colStatus });

    const runs = runsByTask[taskId] ?? [];
    const hasActive = runs.some((r) => r.status === 'running');

    if (colStatus === 'running' && boardCfg.autoStartOnRunning && !hasActive) {
      await api.startRun(taskId, { prompt: buildRunPromptFromTask(task) });
    } else if (colStatus === 'review') {
      await openTaskReviewInInspector(taskId);
      if (boardCfg.autoReviewOnReview && !hasActive) {
        await api.startRun(taskId, {
          prompt: boardCfg.reviewPrompt,
          agentId: boardCfg.reviewAgentId ?? task.activeAgentId
        });
      }
    }
  };

  const selectedTaskIds = Object.entries(selectedIds)
    .filter(([, checked]) => checked)
    .map(([id]) => id);

  const toggleSelect = (taskId: string) => {
    setSelectedIds((prev) => ({ ...prev, [taskId]: !prev[taskId] }));
  };

  const selectDuplicateTasks = () => {
    const seenTitle = new Set<string>();
    const dupMap: Record<string, boolean> = {};
    for (const item of filteredTasks) {
      const key = item.title.trim().toLowerCase();
      if (seenTitle.has(key)) {
        dupMap[item.id] = true;
      } else {
        seenTitle.add(key);
      }
    }
    setSelectedIds(dupMap);
  };

  const archiveAllDone = async () => {
    setBatchBusy(true);
    try {
      const doneTasks = filteredTasks.filter((item) => item.status === 'done' && !item.archived);
      await Promise.all(doneTasks.map((item) => api.updateTask(item.id, { archived: true })));
    } finally {
      setBatchBusy(false);
    }
  };

  const runBatchAction = async (kind: 'start' | 'archive' | 'delete') => {
    if (selectedTaskIds.length === 0 || batchBusy) return;
    setBatchBusy(true);
    try {
      if (kind === 'start') {
        for (const id of selectedTaskIds) {
          const item = tasks.find((x) => x.id === id);
          const hasActive = (runsByTask[id] ?? []).some((r) => r.status === 'running');
          if (item && !hasActive) {
            await api.startRun(id, { prompt: buildRunPromptFromTask(item) });
          }
        }
      } else if (kind === 'archive') {
        await Promise.all(selectedTaskIds.map((id) => api.updateTask(id, { archived: true })));
      } else if (kind === 'delete') {
        await Promise.all(selectedTaskIds.map((id) => api.deleteTask(id)));
      }
      setSelectedIds({});
    } finally {
      setBatchBusy(false);
    }
  };

  const swimlanes = useMemo<Array<{ key: string; label: string; items: Task[] }>>(() => {
    if (swimlaneMode === 'none') {
      return [{ key: 'all', label: '', items: filteredTasks }];
    }
    const groups = new Map<string, { label: string; items: Task[] }>();
    for (const item of filteredTasks) {
      const key = swimlaneMode === 'project' ? item.repoPath : item.activeAgentId;
      const label = swimlaneMode === 'project' ? repoBasename(item.repoPath) : item.activeAgentId;
      const existing = groups.get(key);
      if (existing) {
        existing.items.push(item);
      } else {
        groups.set(key, { label, items: [item] });
      }
    }
    return Array.from(groups.entries()).map(([key, val]) => ({ key, ...val }));
  }, [filteredTasks, swimlaneMode]);

  const toggleAutomation = (patch: Partial<typeof boardCfg>) => {
    void saveSettings({ board: { ...boardCfg, ...patch } });
  };

  return (
    <div className="phasor-grid-bg flex flex-1 overflow-hidden">
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden p-2.5 sm:p-4 xl:p-5">
        {/* Header Row */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-slate-900">{t.board.title}</h2>
              {runningCount > 0 && (
                <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-semibold text-sky-700">
                  {runningCount} {t.board.badges.running}
                </span>
              )}
              {pendingApprovalCount > 0 && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                  {pendingApprovalCount} {t.board.badges.pendingApproval}
                </span>
              )}
              {failedCount > 0 && (
                <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                  {failedCount} {t.board.badges.failed}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">{t.board.subtitle}</p>
          </div>

          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            {/* Column Automation Pills */}
            <div className="flex max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-slate-200/80 bg-white/90 px-2 py-1 text-[10.5px] whitespace-nowrap shadow-2xs [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:flex-wrap">
              <span className="inline-flex items-center gap-1 px-1 font-medium text-slate-400">
                <Sparkles className="h-3 w-3 text-slate-400" />
                {t.board.automation.title}
              </span>
              <button
                type="button"
                onClick={() =>
                  toggleAutomation({ autoStartOnRunning: !boardCfg.autoStartOnRunning })
                }
                className={`rounded-lg px-2 py-0.5 font-medium transition ${
                  boardCfg.autoStartOnRunning
                    ? 'bg-slate-900/[0.07] text-slate-900'
                    : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
                }`}
              >
                {t.board.automation.autoStart}
              </button>
              <button
                type="button"
                onClick={() =>
                  toggleAutomation({ autoReviewOnReview: !boardCfg.autoReviewOnReview })
                }
                className={`rounded-lg px-2 py-0.5 font-medium transition ${
                  boardCfg.autoReviewOnReview
                    ? 'bg-slate-900/[0.07] text-slate-900'
                    : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
                }`}
              >
                {t.board.automation.autoReview}
              </button>
              <button
                type="button"
                onClick={() => toggleAutomation({ pinBlockedFirst: !boardCfg.pinBlockedFirst })}
                className={`rounded-lg px-2 py-0.5 font-medium transition ${
                  boardCfg.pinBlockedFirst
                    ? 'bg-slate-900/[0.07] text-slate-900'
                    : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
                }`}
              >
                {t.board.automation.pinBlocked}
              </button>
              <button
                type="button"
                onClick={() => setShowHeartbeatModal(true)}
                className="rounded-lg bg-slate-900 px-2 py-0.5 font-medium text-white transition hover:bg-slate-800"
              >
                {locale === 'zh'
                  ? `心跳巡检 (${boardCfg.heartbeatJobs?.length ?? 0})`
                  : `Heartbeat (${boardCfg.heartbeatJobs?.length ?? 0})`}
              </button>
              <button
                type="button"
                onClick={() => setShowWorkflowModal(true)}
                className="rounded-lg bg-sky-600 px-2 py-0.5 font-medium text-white transition hover:bg-sky-700"
              >
                {locale === 'zh' ? 'DAG 工作流' : 'DAG Workflows'}
              </button>
            </div>

            <button
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-medium text-white shadow-xs transition hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" />
              {t.board.newTask}
            </button>
          </div>
        </div>

        {/* Filter, Swimlane & Batch Governance Bar */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white/85 px-3 py-2 text-[11px] backdrop-blur-md">
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="relative w-full sm:w-auto">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.board.searchPlaceholder}
                className="w-full rounded-lg border border-slate-200 bg-slate-50/80 py-1 pr-2.5 pl-7 text-[11px] outline-none focus:border-sky-400 focus:bg-white sm:w-44"
              />
            </div>

            {distinctProjects.length > 1 && (
              <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 focus-within:border-sky-400">
                <Folder className="h-3.5 w-3.5 shrink-0 text-sky-600/80" />
                <select
                  value={projectFilter}
                  onChange={(e) => setProjectFilter(e.target.value)}
                  className="bg-transparent text-[11px] font-medium text-slate-700 outline-none"
                >
                  <option value="all">{t.board.allProjects}</option>
                  {distinctProjects.map((repo) => (
                    <option key={repo} value={repo}>
                      {repoBasename(repo)}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {distinctAgents.length > 1 && (
              <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 focus-within:border-sky-400">
                {agentFilter !== 'all' ? (
                  <AgentBrandIcon agentId={agentFilter} size={13} />
                ) : (
                  <Sparkles className="h-3 w-3 shrink-0 text-sky-500" />
                )}
                <select
                  value={agentFilter}
                  onChange={(e) => setAgentFilter(e.target.value)}
                  className="bg-transparent text-[11px] font-medium text-slate-700 outline-none"
                >
                  <option value="all">{t.board.allAgents}</option>
                  {distinctAgents.map((aid) => (
                    <option key={aid} value={aid}>
                      {agents.find((a) => a.id === aid)?.label ?? aid}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={() => setBlockedOnly((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-medium transition ${
                blockedOnly
                  ? 'border-rose-300 bg-rose-50 text-rose-700'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Filter className="h-3 w-3" />
              {t.board.blockedOnly}
            </button>

            {archivedCount > 0 && (
              <button
                type="button"
                onClick={() => setShowArchived((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-medium transition ${
                  showArchived
                    ? 'border-slate-400 bg-slate-100 text-slate-800'
                    : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
                }`}
              >
                <Archive className="h-3 w-3" />
                {t.board.showArchived} ({archivedCount})
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {/* Swimlane Switcher */}
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100/80 p-0.5 text-[10px]">
              {(['none', 'project', 'agent'] as SwimlaneMode[]).map((mode) => {
                const active = swimlaneMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setSwimlaneMode(mode)}
                    className={`relative inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition-colors ${
                      active ? 'text-sky-700' : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="board-swimlane-pill"
                        transition={silkSnappySpring}
                        className="pointer-events-none absolute inset-0 rounded-md bg-white shadow-2xs"
                      />
                    )}
                    <Layers className="relative z-10 h-3 w-3" />
                    <span className="relative z-10">{t.board.swimlanes[mode]}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={selectDuplicateTasks}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-medium text-slate-600 hover:border-sky-300 hover:text-sky-700"
            >
              <CopyCheck className="h-3 w-3" />
              {t.board.actions.selectDuplicates}
            </button>

            <button
              type="button"
              disabled={batchBusy}
              onClick={() => void archiveAllDone()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-medium text-slate-600 hover:border-emerald-300 hover:text-emerald-700 disabled:opacity-40"
            >
              <Check className="h-3 w-3" />
              {t.board.actions.archiveDone}
            </button>
          </div>
        </div>

        {/* Batch Action Bar */}
        <SmoothCollapse open={selectedTaskIds.length > 0}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50/90 px-3.5 py-2 text-xs text-sky-900">
            <span className="font-semibold">
              {t.board.badges.selectedCount}: {selectedTaskIds.length}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={batchBusy}
                onClick={() => void runBatchAction('start')}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                <Play className="h-3 w-3" />
                {t.board.actions.batchStart}
              </button>
              <button
                type="button"
                disabled={batchBusy}
                onClick={() => void runBatchAction('archive')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <Archive className="h-3 w-3" />
                {t.board.actions.batchArchive}
              </button>
              <button
                type="button"
                disabled={batchBusy}
                onClick={() => void runBatchAction('delete')}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
              >
                <Trash2 className="h-3 w-3" />
                {t.board.actions.batchDelete}
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds({})}
                className="rounded-lg px-2 py-1 text-[11px] text-slate-500 hover:bg-white"
              >
                {t.board.actions.clearSelection}
              </button>
            </div>
          </div>
        </SmoothCollapse>

        {/* Swimlanes + 4 Columns */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto">
          {swimlanes.map((lane) => (
            <div key={lane.key} className="flex flex-col">
              {swimlaneMode !== 'none' && (
                <div className="mb-2 flex items-center gap-2 px-1 text-xs font-bold text-slate-700">
                  <span className="rounded-md bg-white px-2 py-0.5 shadow-2xs ring-1 ring-slate-200/80">
                    {lane.label}
                  </span>
                  <span className="text-[11px] font-normal text-slate-400">
                    ({lane.items.length})
                  </span>
                </div>
              )}

              <div
                className={
                  drawerTask
                    ? 'flex gap-3.5 overflow-x-auto pb-2'
                    : 'grid grid-cols-1 gap-3.5 md:grid-cols-4'
                }
              >
                {columns.map((col) => {
                  const colTasks = sortColumnTasks(
                    lane.items.filter((item) => {
                      if (col.id === 'todo')
                        return item.status === 'todo' || item.status === 'planning';
                      if (col.id === 'running')
                        return item.status === 'running' || item.status === 'failed';
                      return item.status === col.id;
                    })
                  );
                  const dropKey = `${lane.key}:${col.id}`;
                  const isOver = dragOverKey === dropKey;

                  return (
                    <div
                      key={col.id}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragOverKey(dropKey);
                      }}
                      onDragLeave={() => setDragOverKey((cur) => (cur === dropKey ? null : cur))}
                      onDrop={async (e) => {
                        e.preventDefault();
                        const droppedId = e.dataTransfer.getData('text/plain') || draggingId;
                        setDragOverKey(null);
                        setDraggingId(null);
                        if (droppedId) {
                          await handleDropToColumn(droppedId, col.id);
                        }
                      }}
                      className={`flex min-h-[220px] flex-col rounded-2xl border p-3 transition-[border-color,background-color,box-shadow] duration-150 ${
                        drawerTask ? 'w-[270px] shrink-0 xl:w-[290px]' : ''
                      } ${
                        isOver
                          ? 'border-sky-400 bg-sky-50/60 ring-2 ring-sky-400/20'
                          : 'border-slate-200/80 bg-white/70 backdrop-blur-md'
                      }`}
                    >
                      <div
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setBoardCtx({
                            x: e.clientX,
                            y: e.clientY,
                            data: {
                              kind: 'column',
                              colId: col.id,
                              colLabel: col.label,
                              count: colTasks.length
                            }
                          });
                        }}
                        className="mb-2.5 flex items-center justify-between gap-1.5 px-1"
                      >
                        <div className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-slate-800">
                          <span className={`h-2 w-2 shrink-0 rounded-full ${col.dot}`} />
                          <span className="truncate">{col.label}</span>
                          <span
                            className={`rounded-full px-1.5 py-0 text-[10px] font-semibold ${col.countBg}`}
                          >
                            {colTasks.length}
                          </span>
                        </div>
                        <select
                          value={settings.board.columnAgents?.[col.id] ?? ''}
                          onChange={(e) => {
                            const nextAgent = e.target.value || null;
                            void saveSettings({
                              board: {
                                ...settings.board,
                                columnAgents: {
                                  ...(settings.board.columnAgents ?? {}),
                                  [col.id]: nextAgent
                                }
                              }
                            });
                          }}
                          title="Column Auto-Handoff Agent"
                          className="max-w-[96px] truncate rounded-md border border-slate-200/80 bg-white/90 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 outline-none focus:border-sky-400"
                        >
                          <option value="">自动接棒…</option>
                          {availableAgents.map((ag) => (
                            <option key={ag.id} value={ag.id}>
                              → {ag.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex-1 space-y-2.5">
                        {colTasks.length === 0 ? (
                          <div className="flex h-24 items-center justify-center rounded-xl border border-dashed border-slate-200/80 text-[11px] text-slate-400">
                            {t.board.emptyCol}
                          </div>
                        ) : (
                          <AnimatePresence initial={false}>
                            {colTasks.map((task) => (
                              <BoardTaskCard
                                key={task.id}
                                task={task}
                                runs={runsByTask[task.id] ?? []}
                                nodes={nodesByTask[task.id] ?? []}
                                diff={diffByTask[task.id]}
                                pendingApproval={approvalByTask.get(task.id)}
                                agents={agents}
                                selected={Boolean(selectedIds[task.id])}
                                isDrawerActive={drawerTaskId === task.id}
                                isDragging={draggingId === task.id}
                                onToggleSelect={toggleSelect}
                                onContextMenu={(e, target) =>
                                  setBoardCtx({
                                    x: e.clientX,
                                    y: e.clientY,
                                    data: { kind: 'card', task: target }
                                  })
                                }
                                onDragStart={(e, id) => {
                                  setDraggingId(id);
                                  e.dataTransfer.setData('text/plain', id);
                                  e.dataTransfer.effectAllowed = 'move';
                                }}
                                onDragEnd={() => {
                                  setDraggingId(null);
                                  setDragOverKey(null);
                                }}
                                onOpenChat={(id) => {
                                  prevSelectedTaskIdRef.current = id;
                                  setDrawerTaskId(id);
                                  void selectTask(id);
                                }}
                                onInspect={(id) => void openTaskReviewInInspector(id)}
                              />
                            ))}
                          </AnimatePresence>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Right Resizable Slide-Out Task Detail Drawer */}
      <AnimatePresence initial={false}>
        {drawerTask && activeDrawerTask && (
          <motion.div
            key="board-task-detail-rail"
            ref={drawerShellRef}
            initial={
              typeof window !== 'undefined' && window.innerWidth < 768
                ? { opacity: 0, y: 18 }
                : { width: 0, opacity: 0 }
            }
            animate={
              typeof window !== 'undefined' && window.innerWidth < 768
                ? { opacity: 1, y: 0 }
                : { width: drawerWidth, opacity: 1 }
            }
            exit={
              typeof window !== 'undefined' && window.innerWidth < 768
                ? { opacity: 0, y: 14, transition: { duration: 0.14, ease: SILK_EXIT_EASE } }
                : { width: 0, opacity: 0, transition: { duration: 0.17, ease: SILK_EXIT_EASE } }
            }
            transition={silkPanelSpring}
            className="fixed inset-0 z-40 flex shrink-0 overflow-hidden bg-white md:static md:inset-auto md:z-auto md:bg-transparent"
          >
            <div
              ref={drawerInnerRef}
              style={{ '--board-drawer-w': `${drawerWidth}px` } as React.CSSProperties}
              className="relative flex w-full flex-col bg-white pt-[env(safe-area-inset-top)] shadow-[-10px_0_32px_-14px_rgba(15,23,42,0.14)] md:w-[var(--board-drawer-w)] md:shrink-0 md:border-l md:border-slate-200/90 md:pt-0"
            >
              {/* Left Drag Resize Handle */}
              <div
                onMouseDown={startResizeDrawer}
                title="Drag to resize"
                className="absolute top-0 bottom-0 -left-1 z-20 hidden w-2 cursor-col-resize transition hover:bg-sky-400/30 md:block"
              />

              {/* Clean Master-Detail Drawer Header */}
              <div className="space-y-2 border-b border-slate-200/80 bg-white/95 px-4 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="shrink-0 font-mono text-[10.5px] font-medium text-slate-400">
                      #{activeDrawerTask.id.slice(0, 6)}
                    </span>
                    {editingDrawerTitle ? (
                      <input
                        autoFocus
                        value={drawerTitleDraft}
                        onChange={(e) => setDrawerTitleDraft(e.target.value)}
                        onBlur={() => void commitDrawerTitle()}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void commitDrawerTitle();
                          } else if (e.key === 'Escape') {
                            setEditingDrawerTitle(false);
                            setDrawerTitleDraft(activeDrawerTask.title);
                          }
                        }}
                        className="min-w-0 flex-1 rounded-md border border-sky-400 bg-white px-2 py-0.5 text-[13px] font-semibold text-slate-900 outline-none ring-2 ring-sky-500/15"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setDrawerTitleDraft(activeDrawerTask.title);
                          setEditingDrawerTitle(true);
                        }}
                        title={locale === 'zh' ? '点击修改任务标题' : 'Click to rename task'}
                        className="group/title flex min-w-0 items-center gap-1 rounded-md px-1 py-0.5 text-left transition hover:bg-slate-100"
                      >
                        <span className="truncate text-[13px] font-semibold text-slate-900">
                          {activeDrawerTask.title}
                        </span>
                        <Pencil className="h-3 w-3 shrink-0 text-slate-400 opacity-0 transition group-hover/title:opacity-100" />
                      </button>
                    )}
                    {drawerActiveRun && (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700 ring-1 ring-sky-200/70">
                        <span className="h-1.5 w-1.5 rounded-full bg-sky-500 animate-pulse" />
                        {activeDrawerTask.activeAgentId}
                      </span>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {drawerDiff && drawerDiff.changedFiles.length > 0 && (
                      <button
                        type="button"
                        onClick={() => void openTaskReviewInInspector(activeDrawerTask.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 hover:bg-emerald-100"
                      >
                        <FileDiff className="h-3 w-3" />
                        {drawerDiff.changedFiles.length}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        await selectTask(activeDrawerTask.id);
                        setViewMode('chat');
                      }}
                      title="Open Full Chat"
                      className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDrawerTaskId(null)}
                      className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <select
                    value={activeDrawerTask.status}
                    onChange={(e) =>
                      void api.updateTask(activeDrawerTask.id, {
                        status: e.target.value as TaskStatus
                      })
                    }
                    className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10.5px] font-medium text-slate-700 outline-none focus:border-sky-400"
                  >
                    <option value="todo">{t.board.cols.todo}</option>
                    <option value="running">{t.board.cols.running}</option>
                    <option value="review">{t.board.cols.review}</option>
                    <option value="done">{t.board.cols.done}</option>
                  </select>

                  <BoardAgentPicker
                    value={activeDrawerTask.activeAgentId}
                    agents={availableAgents}
                    onChange={(nextAgent) => {
                      if (nextAgent === activeDrawerTask.activeAgentId) return;
                      const resolved = resolveAgentSelectionDefaults(
                        nextAgent,
                        settings,
                        agents,
                        usePhasorStore.getState().quotas
                      );
                      void api.updateTask(activeDrawerTask.id, {
                        activeAgentId: nextAgent,
                        activeProfileId: resolved.profileId,
                        activeModel: resolved.model,
                        reasoningEffort: resolved.reasoningEffort
                      });
                    }}
                  />

                  <span
                    className={`truncate rounded-md border px-1.5 py-0 font-mono text-[10px] ${getBranchBadgeStyle(activeDrawerTask.branchName)}`}
                  >
                    {activeDrawerTask.branchName}
                  </span>
                </div>
              </div>

              <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--surface-inspector)]">
                <SessionConversationPane task={activeDrawerTask} variant="full" />
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showHeartbeatModal && (
          <HeartbeatModal
            key="board-heartbeat-modal"
            onClose={() => setShowHeartbeatModal(false)}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {showWorkflowModal && (
          <WorkflowStudioModal
            key="board-workflow-modal"
            onClose={() => setShowWorkflowModal(false)}
          />
        )}
      </AnimatePresence>
      <ContextMenu
        open={Boolean(boardCtx)}
        x={boardCtx?.x ?? 0}
        y={boardCtx?.y ?? 0}
        onClose={() => setBoardCtx(null)}
        minWidth={208}
        items={(() => {
          if (!boardCtx) return [] as ContextMenuEntry[];
          const isZh = locale === 'zh';
          if (boardCtx.data.kind === 'column') {
            const { colId, colLabel, count } = boardCtx.data;
            return [
              { kind: 'label', label: `${colLabel} (${count})` },
              {
                id: 'col-new-task',
                label: isZh ? '在此列新建任务' : 'New Task in Column',
                icon: <Plus className="h-3.5 w-3.5 text-sky-600" />,
                accent: 'sky',
                onSelect: () => setShowCreateModal(true)
              },
              ...(colId === 'done'
                ? [
                    {
                      id: 'col-archive-done',
                      label: isZh ? '一键归档所有已完成' : 'Archive All Done',
                      icon: <Archive className="h-3.5 w-3.5 text-emerald-600" />,
                      disabled: count === 0,
                      onSelect: () => void archiveAllDone()
                    } as ContextMenuEntry
                  ]
                : [])
            ];
          }

          const card = boardCtx.data.task;
          const activeRun = (runsByTask[card.id] ?? []).find((r) => r.status === 'running');
          const workDir = card.worktreePath || card.repoPath;
          const statuses: Array<{ id: TaskStatus; label: string }> = [
            { id: 'todo', label: isZh ? '待开始 (Todo)' : 'Todo' },
            { id: 'running', label: isZh ? '执行中 (Running)' : 'Running' },
            { id: 'review', label: isZh ? '待验收 (Review)' : 'Review' },
            { id: 'done', label: isZh ? '已完成 (Done)' : 'Done' }
          ];
          const priorities: Array<{ id: TaskPriority; label: string }> = [
            { id: 'urgent', label: t.board.priorities.urgent },
            { id: 'high', label: t.board.priorities.high },
            { id: 'normal', label: t.board.priorities.normal },
            { id: 'low', label: t.board.priorities.low }
          ];
          return [
            { kind: 'label', label: card.title },
            {
              id: 'b-open-chat',
              label: isZh ? '全屏进入聊天流' : 'Open Full Chat',
              icon: <MessageSquare className="h-3.5 w-3.5 text-sky-600" />,
              onSelect: () => {
                void selectTask(card.id);
                setViewMode('chat');
              }
            },
            {
              id: 'b-open-canvas',
              label: isZh ? '在空间画布中打开' : 'Open on Spatial Canvas',
              icon: <LayoutGrid className="h-3.5 w-3.5 text-violet-600" />,
              onSelect: () => {
                setViewMode('canvas');
                addTaskToCanvas(card.id, undefined, true);
              }
            },
            {
              id: 'b-inspect',
              label: isZh ? '查看代码变更 Diff' : 'Inspect Code Diff',
              icon: <FileDiff className="h-3.5 w-3.5 text-emerald-600" />,
              onSelect: () => openTaskReviewInInspector(card.id)
            },
            ...(activeRun
              ? [
                  {
                    id: 'b-stop',
                    label: isZh ? '停止运行' : 'Stop Run',
                    icon: <Square className="h-3 w-3 fill-rose-500 text-rose-500" />,
                    danger: true,
                    onSelect: () => void stopRun(activeRun.id)
                  } as ContextMenuEntry
                ]
              : []),
            { kind: 'separator' },
            {
              id: 'b-move-col',
              label: isZh ? '移动到列' : 'Move to Column',
              icon: <Layers className="h-3.5 w-3.5 text-slate-500" />,
              children: statuses.map((s) => ({
                id: `b-st-${s.id}`,
                label: s.label,
                active: card.status === s.id,
                onSelect: () => void handleDropToColumn(card.id, s.id)
              }))
            },
            {
              id: 'b-priority',
              label: isZh ? '设置优先级' : 'Set Priority',
              icon: <Zap className="h-3.5 w-3.5 text-amber-500" />,
              children: priorities.map((p) => ({
                id: `b-pr-${p.id}`,
                label: p.label,
                active: (card.priority ?? 'normal') === p.id,
                onSelect: () => void api.updateTask(card.id, { priority: p.id })
              }))
            },
            {
              id: 'b-handover',
              label: isZh ? '交接给其他 Agent' : 'Handover to Agent',
              icon: <Sparkles className="h-3.5 w-3.5 text-violet-600" />,
              children: availableAgents.slice(0, 10).map((ag) => ({
                id: `b-ho-${ag.id}`,
                label: ag.label,
                active: card.activeAgentId === ag.id,
                onSelect: () =>
                  void api.handoverTask(card.id, {
                    targetAgentId: ag.id,
                    note: isZh ? `看板快捷交接至 ${ag.label}` : `Board handover to ${ag.label}`
                  })
              }))
            },
            { kind: 'separator' },
            {
              id: 'b-open-ext',
              label: isZh ? '外部打开工作区' : 'Open Worktree',
              icon: <ExternalLink className="h-3.5 w-3.5 text-slate-500" />,
              disabled: !workDir,
              children: [
                {
                  id: 'b-exp',
                  label: isZh ? '资源管理器' : 'Explorer',
                  onSelect: () => void api.openLocalPath(workDir, 'explorer')
                },
                {
                  id: 'b-vs',
                  label: 'VS Code',
                  onSelect: () => void api.openLocalPath(workDir, 'vscode')
                },
                {
                  id: 'b-cur',
                  label: 'Cursor',
                  onSelect: () => void api.openLocalPath(workDir, 'cursor')
                }
              ]
            },
            {
              id: 'b-copy-branch',
              label: isZh ? '复制分支名' : 'Copy Branch',
              hint: card.branchName ?? undefined,
              icon: <Copy className="h-3.5 w-3.5 text-slate-500" />,
              disabled: !card.branchName,
              onSelect: () => void navigator.clipboard?.writeText(card.branchName ?? '')
            },
            {
              id: 'b-archive',
              label: card.archived
                ? isZh
                  ? '取消归档'
                  : 'Unarchive'
                : isZh
                  ? '归档任务'
                  : 'Archive Task',
              icon: card.archived ? (
                <ArchiveRestore className="h-3.5 w-3.5 text-sky-600" />
              ) : (
                <Archive className="h-3.5 w-3.5 text-slate-500" />
              ),
              onSelect: () => void api.updateTask(card.id, { archived: !card.archived })
            },
            {
              id: 'b-delete',
              label: isZh ? '删除任务' : 'Delete Task',
              icon: <Trash2 className="h-3.5 w-3.5" />,
              danger: true,
              onSelect: () => requestDeleteTask(card.id)
            }
          ];
        })()}
      />
    </div>
  );
}
