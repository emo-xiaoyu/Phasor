import type { AgentId, EventNode, Run } from '@phasor/protocol';
import {
  Background,
  Controls,
  type Edge,
  Handle,
  MiniMap,
  type Node,
  type NodeProps,
  Position,
  ReactFlow
} from '@xyflow/react';
import {
  AlertTriangle,
  ArrowRightLeft,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  FileCode2,
  GitBranch,
  GitCompareArrows,
  GitFork,
  Layers,
  ListTree,
  Maximize2,
  MessageSquare,
  Network,
  RotateCcw,
  Search,
  Sparkles,
  X
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { useI18n } from '../i18n';
import { usePhasorStore } from '../store';
import { AgentBrandIcon } from './AgentBrandIcon';
import { ContextMenu } from './ContextMenu';

interface ProcessTreeViewProps {
  embedded?: boolean;
  isStacked?: boolean;
  onClose?: () => void;
  onSolo?: () => void;
}

type TreeViewStyle = 'spine' | 'graph';
type TreeFilterMode = 'milestones' | 'all' | 'issues' | 'artifacts';

interface TreeNodeData extends Record<string, unknown> {
  kind: 'event';
  eventNode: EventNode;
  isRunning: boolean;
  isHighlighted: boolean;
}

interface ClusterNodeData extends Record<string, unknown> {
  kind: 'cluster';
  nodes: EventNode[];
  agentId: AgentId;
  summary: string;
  isRunning: boolean;
}

type GraphNodeData = TreeNodeData | ClusterNodeData;

const MILESTONE_TYPES = new Set<EventNode['type']>([
  'prompt',
  'delegation',
  'handover',
  'artifact',
  'approval',
  'message',
  'error'
]);

const NOISE_TYPES = new Set<EventNode['type']>(['thought', 'tool_call', 'tool_result', 'status']);

const TYPE_PILL: Record<string, string> = {
  prompt: 'bg-sky-50 text-sky-700 border-sky-200',
  delegation: 'bg-violet-50 text-violet-700 border-violet-200',
  handover: 'bg-amber-50 text-amber-800 border-amber-200',
  thought: 'bg-slate-100 text-slate-600 border-slate-200',
  tool_call: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  tool_result: 'bg-teal-50 text-teal-700 border-teal-200',
  status: 'bg-slate-100 text-slate-600 border-slate-200',
  artifact: 'bg-emerald-50 text-emerald-700 border-emerald-300',
  approval: 'bg-amber-50 text-amber-800 border-amber-300',
  message: 'bg-blue-50 text-blue-700 border-blue-200',
  error: 'bg-rose-50 text-rose-700 border-rose-200'
};

const TYPE_STRIP: Record<string, string> = {
  prompt: 'bg-sky-500',
  delegation: 'bg-violet-500',
  handover: 'bg-amber-500',
  thought: 'bg-slate-400',
  tool_call: 'bg-indigo-500',
  tool_result: 'bg-teal-500',
  status: 'bg-slate-400',
  artifact: 'bg-emerald-500',
  approval: 'bg-amber-500',
  message: 'bg-blue-500',
  error: 'bg-rose-500'
};

function formatDuration(
  startedAt?: string | null,
  endedAt?: string | null,
  nowMs = Date.now()
): string {
  if (!startedAt) return '—';
  const start = Date.parse(startedAt);
  const end = endedAt ? Date.parse(endedAt) : nowMs;
  if (!Number.isFinite(start) || !Number.isFinite(end)) return '—';
  const sec = Math.max(0, Math.round((end - start) / 1000));
  if (sec < 60) return `${sec}s`;
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${mins}m${rem}s`;
}

function summarizeCluster(nodes: EventNode[]): string {
  const counts = new Map<string, number>();
  for (const n of nodes) {
    const key = n.title.trim() || n.type;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const parts = Array.from(counts.entries())
    .slice(0, 3)
    .map(([label, count]) => (count > 1 ? `${label} ×${count}` : label));
  return parts.join(' · ');
}

function getNodeFilePath(node: EventNode): string | null {
  if (typeof node.meta?.filePath === 'string' && node.meta.filePath) {
    return node.meta.filePath;
  }
  if (node.type === 'artifact') {
    const line = node.content.split('\n')[0]?.trim();
    if (line && !line.includes(' ')) return line;
  }
  return null;
}

interface SpineItemCluster {
  kind: 'cluster';
  id: string;
  nodes: EventNode[];
  summary: string;
}

interface SpineItemNode {
  kind: 'node';
  id: string;
  node: EventNode;
}

type SpineItem = SpineItemCluster | SpineItemNode;

interface RunGroup {
  runId: string;
  run: Run | null;
  agentId: AgentId;
  nodes: EventNode[];
  items: SpineItem[];
  isFork: boolean;
  hasError: boolean;
  artifactCount: number;
  toolCount: number;
}

function buildSpineItems(nodes: EventNode[], collapseNoise: boolean): SpineItem[] {
  if (!collapseNoise) {
    return nodes.map((node) => ({ kind: 'node', id: node.id, node }));
  }
  const result: SpineItem[] = [];
  let buffer: EventNode[] = [];

  const flush = () => {
    if (buffer.length === 0) return;
    if (buffer.length === 1 && buffer[0].type !== 'thought') {
      result.push({ kind: 'node', id: buffer[0].id, node: buffer[0] });
    } else {
      result.push({
        kind: 'cluster',
        id: `cluster-${buffer[0].id}`,
        nodes: buffer,
        summary: summarizeCluster(buffer)
      });
    }
    buffer = [];
  };

  for (const node of nodes) {
    if (NOISE_TYPES.has(node.type)) {
      buffer.push(node);
    } else {
      flush();
      result.push({ kind: 'node', id: node.id, node });
    }
  }
  flush();
  return result;
}

function PhasorTreeNode({ data }: NodeProps<Node<GraphNodeData>>) {
  if (data.kind === 'cluster') {
    return (
      <div
        className={`relative w-64 overflow-hidden rounded-xl border border-dashed border-slate-300 bg-slate-50/95 px-3 py-2 text-left shadow-2xs ${
          data.isRunning ? 'phasor-node-running' : ''
        }`}
      >
        <Handle
          type="target"
          position={Position.Top}
          className="!h-2 !w-2 !border-2 !border-white !bg-slate-400"
        />
        <div className="flex items-center justify-between gap-2 text-[10px] font-semibold text-slate-600">
          <span className="inline-flex items-center gap-1">
            <Layers className="h-3 w-3 text-slate-500" />
            {data.nodes.length} steps
          </span>
          <span className="inline-flex items-center gap-1 rounded bg-white px-1.5 py-0.5 font-mono text-slate-500">
            <AgentBrandIcon agentId={data.agentId} size={10} />
            {data.agentId}
          </span>
        </div>
        <div className="mt-1 truncate text-[11px] text-slate-500">{data.summary}</div>
        <Handle
          type="source"
          position={Position.Bottom}
          className="!h-2 !w-2 !border-2 !border-white !bg-slate-400"
        />
      </div>
    );
  }

  const { eventNode, isRunning, isHighlighted } = data;
  const pill = TYPE_PILL[eventNode.type] ?? 'bg-slate-100 text-slate-600 border-slate-200';
  const strip = TYPE_STRIP[eventNode.type] ?? 'bg-slate-400';

  return (
    <div
      className={`phasor-card relative w-68 overflow-hidden rounded-2xl p-3.5 pl-4 text-left transition ${
        isHighlighted
          ? 'phasor-node-highlighted'
          : isRunning
            ? 'phasor-node-running'
            : 'hover:border-sky-300'
      }`}
    >
      <div className={`absolute top-2 bottom-2 left-1.5 w-1 rounded-full ${strip}`} />
      <Handle
        type="target"
        position={Position.Top}
        className="!h-2.5 !w-2.5 !border-2 !border-white !bg-sky-500"
      />

      <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider">
        <span className={`rounded-md border px-1.5 py-0.5 ${pill}`}>{eventNode.type}</span>
        <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-slate-600">
          <AgentBrandIcon agentId={eventNode.agentId} size={11} />
          {eventNode.agentId}
        </span>
      </div>
      <div className="mt-1.5 truncate text-xs font-semibold text-slate-900">{eventNode.title}</div>
      <div className="mt-1 line-clamp-2 text-[11px] leading-snug text-slate-500">
        {eventNode.content}
      </div>

      <Handle
        type="source"
        position={Position.Bottom}
        className="!h-2.5 !w-2.5 !border-2 !border-white !bg-violet-500"
      />
    </div>
  );
}

const nodeTypes = {
  phasorNode: PhasorTreeNode
};

interface GraphEntry {
  id: string;
  parentId: string | null;
  runId: string;
  agentId: AgentId;
  type: EventNode['type'] | 'cluster';
  eventNode?: EventNode;
  clusterNodes?: EventNode[];
}

function buildCollapsedGraphEntries(eventNodes: EventNode[], collapseNoise: boolean): GraphEntry[] {
  if (!collapseNoise) {
    return eventNodes.map((n) => ({
      id: n.id,
      parentId: n.parentId,
      runId: n.runId,
      agentId: n.agentId,
      type: n.type,
      eventNode: n
    }));
  }

  const childCount = new Map<string, number>();
  for (const n of eventNodes) {
    if (n.parentId) childCount.set(n.parentId, (childCount.get(n.parentId) ?? 0) + 1);
  }

  const entries: GraphEntry[] = [];
  const remapParent = new Map<string, string>();
  let buf: EventNode[] = [];

  const resolveParent = (pid: string | null): string | null => {
    if (!pid) return null;
    let cur: string | undefined = pid;
    const seen = new Set<string>();
    while (cur && remapParent.has(cur) && !seen.has(cur)) {
      seen.add(cur);
      cur = remapParent.get(cur);
    }
    return cur ?? null;
  };

  const flushCluster = () => {
    if (buf.length === 0) return;
    if (buf.length === 1 && buf[0].type !== 'thought') {
      const only = buf[0];
      entries.push({
        id: only.id,
        parentId: resolveParent(only.parentId),
        runId: only.runId,
        agentId: only.agentId,
        type: only.type,
        eventNode: only
      });
    } else {
      const clusterId = `gcluster-${buf[0].id}`;
      const firstParent = resolveParent(buf[0].parentId);
      for (const item of buf) {
        remapParent.set(item.id, clusterId);
      }
      entries.push({
        id: clusterId,
        parentId: firstParent,
        runId: buf[0].runId,
        agentId: buf[0].agentId,
        type: 'cluster',
        clusterNodes: buf
      });
    }
    buf = [];
  };

  for (const n of eventNodes) {
    const canFold = NOISE_TYPES.has(n.type) && (childCount.get(n.id) ?? 0) <= 1;
    const prev = buf[buf.length - 1];
    const sameLinearRun =
      !prev ||
      (prev.runId === n.runId && n.parentId === prev.id && (childCount.get(prev.id) ?? 0) <= 1);
    if (canFold && sameLinearRun) {
      buf.push(n);
    } else {
      flushCluster();
      if (canFold) {
        buf.push(n);
      } else {
        entries.push({
          id: n.id,
          parentId: resolveParent(n.parentId),
          runId: n.runId,
          agentId: n.agentId,
          type: n.type,
          eventNode: n
        });
      }
    }
  }
  flushCluster();
  return entries;
}

function layoutTree(
  eventNodes: EventNode[],
  runningRunIds: Set<string>,
  highlightedNodeId: string | null,
  collapseNoise: boolean,
  synapseFlow = false
): { nodes: Node<GraphNodeData>[]; edges: Edge[] } {
  const entries = buildCollapsedGraphEntries(eventNodes, collapseNoise);
  const childrenMap = new Map<string | null, GraphEntry[]>();
  const idSet = new Set(entries.map((n) => n.id));

  for (const n of entries) {
    const parent = n.parentId && idSet.has(n.parentId) ? n.parentId : null;
    const list = childrenMap.get(parent) ?? [];
    list.push(n);
    childrenMap.set(parent, list);
  }

  const nodes: Node<GraphNodeData>[] = [];
  const edges: Edge[] = [];
  let cursorX = 0;

  const visit = (entry: GraphEntry, depth: number): number => {
    const children = childrenMap.get(entry.id) ?? [];
    let x: number;
    if (children.length === 0) {
      x = cursorX * 310;
      cursorX += 1;
    } else {
      const childXs = children.map((child) => visit(child, depth + 1));
      x = (childXs[0] + childXs[childXs.length - 1]) / 2;
    }

    const isRunning = runningRunIds.has(entry.runId);

    if (entry.type === 'cluster' && entry.clusterNodes) {
      nodes.push({
        id: entry.id,
        type: 'phasorNode',
        position: { x, y: depth * 140 },
        data: {
          kind: 'cluster',
          nodes: entry.clusterNodes,
          agentId: entry.agentId,
          summary: summarizeCluster(entry.clusterNodes),
          isRunning
        }
      });
    } else if (entry.eventNode) {
      const isHighlighted = entry.eventNode.id === highlightedNodeId;
      nodes.push({
        id: entry.id,
        type: 'phasorNode',
        position: { x, y: depth * 140 },
        data: {
          kind: 'event',
          eventNode: entry.eventNode,
          isRunning,
          isHighlighted
        }
      });
    }

    if (entry.parentId && idSet.has(entry.parentId)) {
      const isHighlightedEdge = entry.eventNode?.id === highlightedNodeId;
      const isLaser =
        isRunning ||
        isHighlightedEdge ||
        entry.type === 'delegation' ||
        entry.type === 'handover' ||
        entry.type === 'artifact';
      edges.push({
        id: `${entry.parentId}->${entry.id}`,
        source: entry.parentId,
        target: entry.id,
        type: 'smoothstep',
        animated: synapseFlow,
        className: synapseFlow ? 'phasor-synapse-edge' : isLaser ? 'phasor-laser-edge' : undefined,
        style: {
          stroke: isHighlightedEdge
            ? '#10b981'
            : entry.type === 'handover'
              ? '#f59e0b'
              : entry.type === 'delegation'
                ? '#7c3aed'
                : entry.type === 'artifact'
                  ? '#10b981'
                  : isRunning || synapseFlow
                    ? '#0ea5e9'
                    : '#cbd5e1',
          strokeWidth: isLaser || synapseFlow ? 2.5 : 1.75
        }
      });
    }

    return x;
  };

  const roots = childrenMap.get(null) ?? [];
  for (const root of roots) {
    visit(root, 0);
  }

  return { nodes, edges };
}

export function ProcessTreeView({
  embedded = false,
  isStacked = false,
  onClose,
  onSolo
}: ProcessTreeViewProps) {
  const {
    selectedTaskId,
    nodesByTask,
    runsByTask,
    agents,
    highlightedNodeId,
    inspectorMaximized,
    setHighlightedNodeId,
    focusNodeInChat,
    openFileInInspector,
    toggleInspectorDockTab,
    inspectorPanels
  } = usePhasorStore();
  const { t, locale } = useI18n();

  const [viewStyle, setViewStyle] = useState<TreeViewStyle>(
    embedded && !inspectorMaximized ? 'spine' : 'graph'
  );
  const [filterMode, setFilterMode] = useState<TreeFilterMode>('milestones');
  const [agentFilter, setAgentFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedClusters, setExpandedClusters] = useState<Record<string, boolean>>({});
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareRunA, setCompareRunA] = useState<string>('');
  const [compareRunB, setCompareRunB] = useState<string>('');

  const [selectedNode, setSelectedNode] = useState<EventNode | null>(null);
  const [actionMode, setActionMode] = useState<'none' | 'fork' | 'retry'>('none');
  const [forkPrompt, setForkPrompt] = useState('');
  const [forkAgentId, setForkAgentId] = useState<AgentId>('simulator');
  const [forking, setForking] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; node: EventNode } | null>(
    null
  );
  const [tickNow, setTickNow] = useState(Date.now());

  const eventNodes = selectedTaskId ? (nodesByTask[selectedTaskId] ?? []) : [];
  const runs = selectedTaskId ? (runsByTask[selectedTaskId] ?? []) : [];
  const hasRunning = runs.some((r) => r.status === 'running');

  useEffect(() => {
    if (!hasRunning) return;
    const id = window.setInterval(() => setTickNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [hasRunning]);

  useEffect(() => {
    if (highlightedNodeId) {
      const target = eventNodes.find((n) => n.id === highlightedNodeId);
      if (target) setSelectedNode(target);
    }
  }, [highlightedNodeId, eventNodes]);

  useEffect(() => {
    if (runs.length >= 2) {
      setCompareRunA((prev) => (runs.some((r) => r.id === prev) ? prev : runs[runs.length - 2].id));
      setCompareRunB((prev) => (runs.some((r) => r.id === prev) ? prev : runs[runs.length - 1].id));
    }
  }, [runs]);

  const runningRunIds = useMemo(
    () => new Set(runs.filter((r) => r.status === 'running').map((r) => r.id)),
    [runs]
  );

  const runsById = useMemo(() => new Map(runs.map((r) => [r.id, r])), [runs]);

  const filteredNodes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return eventNodes.filter((node) => {
      if (agentFilter !== 'all' && node.agentId !== agentFilter) return false;
      if (filterMode === 'issues' && node.type !== 'error' && node.type !== 'approval')
        return false;
      if (filterMode === 'artifacts' && node.type !== 'artifact') return false;
      if (q) {
        const hay = `${node.title}\n${node.content}\n${node.type}\n${node.agentId}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [eventNodes, agentFilter, filterMode, searchQuery]);

  const runGroups = useMemo<RunGroup[]>(() => {
    const groups: RunGroup[] = [];
    const map = new Map<string, RunGroup>();
    const collapseNoise = filterMode === 'milestones' && !searchQuery.trim();

    for (const node of filteredNodes) {
      let group = map.get(node.runId);
      if (!group) {
        const run = runsById.get(node.runId) ?? null;
        group = {
          runId: node.runId,
          run,
          agentId: run?.agentId ?? node.agentId,
          nodes: [],
          items: [],
          isFork: Boolean(node.meta?.isFork),
          hasError: run?.status === 'failed',
          artifactCount: 0,
          toolCount: 0
        };
        map.set(node.runId, group);
        groups.push(group);
      }
      group.nodes.push(node);
      if (node.type === 'error') group.hasError = true;
      if (node.type === 'artifact') group.artifactCount += 1;
      if (node.type === 'tool_call') group.toolCount += 1;
      if (node.meta?.isFork) group.isFork = true;
    }

    for (const g of groups) {
      g.items = buildSpineItems(g.nodes, collapseNoise);
    }
    return groups;
  }, [filteredNodes, runsById, filterMode, searchQuery]);

  const topologySynapseFlow = usePhasorStore((s) =>
    Boolean(s.settings.general?.experimentalLab?.topologySynapseFlow)
  );

  const { nodes, edges } = useMemo(
    () =>
      layoutTree(
        filteredNodes,
        runningRunIds,
        highlightedNodeId,
        filterMode === 'milestones',
        topologySynapseFlow
      ),
    [filteredNodes, runningRunIds, highlightedNodeId, filterMode, topologySynapseFlow]
  );

  const distinctAgents = useMemo(() => {
    const set = new Set<AgentId>();
    for (const n of eventNodes) set.add(n.agentId);
    return Array.from(set);
  }, [eventNodes]);

  const openForkOrRetry = (node: EventNode, mode: 'fork' | 'retry') => {
    setSelectedNode(node);
    setActionMode(mode);
    if (mode === 'retry') {
      const run = runsById.get(node.runId);
      const fallbackAgent =
        agents.find((a) => a.available && a.id !== node.agentId)?.id ?? node.agentId;
      setForkAgentId(fallbackAgent);
      setForkPrompt(run?.prompt ?? node.content ?? '');
    } else {
      setForkAgentId(node.agentId);
      setForkPrompt('');
    }
  };

  const handleInspectFileOrDiff = (node: EventNode) => {
    if (!selectedTaskId) return;
    const fp = getNodeFilePath(node);
    if (fp) {
      void openFileInInspector(selectedTaskId, fp);
      return;
    }
    if (!inspectorPanels.includes('diff')) {
      toggleInspectorDockTab('diff');
    }
  };

  if (!selectedTaskId) {
    return (
      <div className="flex h-full min-h-0 flex-col overflow-hidden bg-white text-xs">
        {embedded && (
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50/90 px-3 py-1.5 text-[11px]">
            <div className="flex min-w-0 items-center gap-1.5 font-semibold text-slate-800">
              <GitFork className="h-3.5 w-3.5 text-cyan-600" />
              <span className="truncate">{t.tree.title}</span>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {isStacked && onSolo && (
                <button
                  type="button"
                  onClick={onSolo}
                  title={t.inspector.soloSectionTip}
                  className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                >
                  <Maximize2 className="h-3 w-3" />
                </button>
              )}
              {onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  title={t.inspector.closeSectionTip}
                  className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        )}
        <div className="phasor-grid-bg flex flex-1 items-center justify-center p-4 text-center text-xs text-slate-500">
          {t.tree.empty}
        </div>
      </div>
    );
  }

  const runA = runsById.get(compareRunA) ?? null;
  const runB = runsById.get(compareRunB) ?? null;

  const renderCompareCard = (
    run: Run | null,
    label: string,
    selectedId: string,
    onSelectId: (id: string) => void
  ) => {
    if (!run) return null;
    const runNodes = eventNodes.filter((n) => n.runId === run.id);
    const errNode = runNodes.find((n) => n.type === 'error');
    const msgNode = [...runNodes].reverse().find((n) => n.type === 'message');
    const artCount = runNodes.filter((n) => n.type === 'artifact').length;
    const toolCount = runNodes.filter((n) => n.type === 'tool_call').length;
    const totalTokens = (run.inputTokens ?? 0) + (run.outputTokens ?? 0);
    const tailNode = runNodes[runNodes.length - 1];

    return (
      <div className="flex flex-col rounded-xl border border-slate-200/90 bg-white p-2.5 text-[11px] shadow-2xs">
        <div className="mb-2 flex items-center justify-between gap-1.5">
          <span className="font-semibold text-slate-500">{label}</span>
          <select
            value={selectedId}
            onChange={(e) => onSelectId(e.target.value)}
            className="max-w-[170px] truncate rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-medium text-slate-800 outline-none focus:border-sky-400"
          >
            {runs.map((r, idx) => (
              <option key={r.id} value={r.id}>
                #{idx + 1} · {r.agentId} ({r.status})
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
            <AgentBrandIcon agentId={run.agentId} size={11} />
            {run.agentId}
          </span>
          {run.model && (
            <span className="rounded bg-sky-50 px-1.5 py-0.5 font-mono text-[10px] text-sky-700">
              {run.model}
            </span>
          )}
          <span
            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
              run.status === 'completed'
                ? 'bg-emerald-50 text-emerald-700'
                : run.status === 'failed'
                  ? 'bg-rose-50 text-rose-700'
                  : 'bg-sky-50 text-sky-700'
            }`}
          >
            {run.status}
          </span>
        </div>

        <div className="mt-2 grid grid-cols-3 gap-1 rounded-lg bg-slate-50 p-1.5 text-center font-mono text-[10px] text-slate-600">
          <div>
            <div className="text-[9px] text-slate-400">Time</div>
            <div>{formatDuration(run.startedAt, run.endedAt, tickNow)}</div>
          </div>
          <div>
            <div className="text-[9px] text-slate-400">Tokens</div>
            <div>{totalTokens > 0 ? totalTokens.toLocaleString() : '—'}</div>
          </div>
          <div>
            <div className="text-[9px] text-slate-400">Tools/Art</div>
            <div>
              {toolCount}/{artCount}
            </div>
          </div>
        </div>

        <div className="mt-2 line-clamp-4 flex-1 rounded-lg border border-slate-100 bg-slate-50/70 p-2 text-[10px] leading-relaxed text-slate-600">
          {errNode ? errNode.content : (msgNode?.content ?? run.errorMessage ?? run.prompt)}
        </div>

        {tailNode && (
          <button
            type="button"
            onClick={() => {
              setCompareOpen(false);
              openForkOrRetry(tailNode, 'fork');
            }}
            className="mt-2 inline-flex items-center justify-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2 py-1 text-[10px] font-semibold text-sky-700 hover:bg-sky-100"
          >
            <GitFork className="h-3 w-3" />
            {t.tree.forkFromBranch}
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="phasor-grid-bg relative flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      {/* Header Bar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-white/95 px-3 py-1.5 text-[11px] backdrop-blur-md">
        <div className="flex min-w-0 items-center gap-1.5 font-semibold text-slate-800">
          <GitFork className="h-3.5 w-3.5 shrink-0 text-cyan-600" />
          <span className="truncate">{t.tree.title}</span>
          <span className="shrink-0 rounded-full bg-slate-100 px-1.5 py-0 text-[10px] font-medium text-slate-600">
            {eventNodes.length}
          </span>
          {highlightedNodeId && (
            <button
              type="button"
              onClick={() => setHighlightedNodeId(null)}
              className="shrink-0 rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0 text-[10px] font-medium text-emerald-700 hover:bg-emerald-100"
            >
              {t.tree.clearHighlight}
            </button>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100/80 p-0.5 text-[10px]">
            <button
              type="button"
              onClick={() => setViewStyle('spine')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition ${
                viewStyle === 'spine'
                  ? 'bg-white text-cyan-700 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <ListTree className="h-3 w-3" />
              <span>{t.tree.modeSpine}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewStyle('graph')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition ${
                viewStyle === 'graph'
                  ? 'bg-white text-sky-700 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Network className="h-3 w-3" />
              <span>{t.tree.modeGraph}</span>
            </button>
          </div>

          {runs.length >= 2 && (
            <button
              type="button"
              onClick={() => setCompareOpen((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-medium transition ${
                compareOpen
                  ? 'border-violet-300 bg-violet-50 text-violet-700'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-violet-300 hover:text-violet-700'
              }`}
            >
              <GitCompareArrows className="h-3 w-3" />
              <span>{t.tree.compareBtn}</span>
            </button>
          )}

          {embedded && isStacked && onSolo && (
            <button
              type="button"
              onClick={onSolo}
              title={t.inspector.soloSectionTip}
              className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
            >
              <Maximize2 className="h-3 w-3" />
            </button>
          )}
          {embedded && onClose && (
            <button
              type="button"
              onClick={onClose}
              title={t.inspector.closeSectionTip}
              className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-slate-200/70 bg-white/80 px-3 py-1.5 text-[10px]">
        <div className="relative min-w-[130px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2 h-3 w-3 -translate-y-1/2 text-slate-400" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.tree.searchPlaceholder}
            className="w-full rounded-lg border border-slate-200 bg-slate-50/80 py-1 pr-2 pl-6 text-[11px] text-slate-800 outline-none focus:border-sky-400 focus:bg-white"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {(['milestones', 'all', 'issues', 'artifacts'] as TreeFilterMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setFilterMode(mode)}
              className={`rounded-md border px-2 py-0.5 font-medium transition ${
                filterMode === mode
                  ? 'border-cyan-300 bg-cyan-50 text-cyan-800'
                  : 'border-slate-200 bg-white text-slate-500 hover:text-slate-800'
              }`}
            >
              {t.tree.filters[mode]}
            </button>
          ))}
        </div>

        {distinctAgents.length > 1 && (
          <select
            value={agentFilter}
            onChange={(e) => setAgentFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 outline-none focus:border-sky-400"
          >
            <option value="all">{t.tree.allAgents}</option>
            {distinctAgents.map((aid) => (
              <option key={aid} value={aid}>
                {aid}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Optional Branch Comparison Panel */}
      {compareOpen && runs.length >= 2 && (
        <div className="shrink-0 border-b border-violet-200/80 bg-violet-50/50 p-3">
          <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-violet-900">
            <span className="inline-flex items-center gap-1.5">
              <GitCompareArrows className="h-3.5 w-3.5 text-violet-600" />
              {t.tree.compareTitle}
            </span>
            <button
              type="button"
              onClick={() => setCompareOpen(false)}
              className="rounded p-0.5 text-slate-400 hover:bg-white hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {renderCompareCard(runA, t.tree.runA, compareRunA, setCompareRunA)}
            {renderCompareCard(runB, t.tree.runB, compareRunB, setCompareRunB)}
          </div>
        </div>
      )}

      {/* Main Viewport: Compact Pulse Spine OR 2D React Flow Topology */}
      {viewStyle === 'spine' ? (
        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          {runGroups.length === 0 ? (
            <div className="flex h-full items-center justify-center p-6 text-center text-xs text-slate-400">
              {t.tree.noMatches}
            </div>
          ) : (
            <div className="space-y-3">
              {runGroups.map((group, gIdx) => {
                const isRunning = group.run?.status === 'running';
                const totalTokens = (group.run?.inputTokens ?? 0) + (group.run?.outputTokens ?? 0);
                return (
                  <div
                    key={group.runId}
                    className={`rounded-2xl border bg-white/90 p-3 shadow-2xs ${
                      isRunning
                        ? 'border-sky-300 ring-1 ring-sky-400/20'
                        : group.hasError
                          ? 'border-rose-200/90'
                          : 'border-slate-200/85'
                    }`}
                  >
                    {/* Run Telemetry Header */}
                    <div className="mb-2.5 flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-100 pb-2 text-[10px]">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-semibold text-slate-600">
                          #{gIdx + 1}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-800">
                          <AgentBrandIcon agentId={group.agentId} size={11} />
                          {group.agentId}
                        </span>
                        {group.run?.model && (
                          <span className="max-w-[130px] truncate rounded bg-sky-50 px-1.5 py-0.5 font-mono text-sky-700">
                            {group.run.model}
                          </span>
                        )}
                        {group.run?.transportUsed && (
                          <span className="rounded bg-slate-50 px-1 py-0.5 font-mono text-[9px] text-slate-400">
                            {group.run.transportUsed}
                          </span>
                        )}
                        {group.isFork && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-violet-50 px-1.5 py-0.5 font-medium text-violet-700">
                            <GitBranch className="h-2.5 w-2.5" />
                            {t.tree.forkBadge}
                          </span>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-2 font-mono text-[10px] text-slate-500">
                        {group.run && (
                          <span className="inline-flex items-center gap-0.5">
                            <Clock className="h-2.5 w-2.5 text-slate-400" />
                            {formatDuration(group.run.startedAt, group.run.endedAt, tickNow)}
                          </span>
                        )}
                        {totalTokens > 0 && (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] text-slate-600">
                            {totalTokens.toLocaleString()} {t.tree.tokensUnit}
                          </span>
                        )}
                        {group.hasError && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-rose-50 px-1.5 py-0.5 font-sans font-semibold text-rose-700">
                            <AlertTriangle className="h-2.5 w-2.5" />
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Vertical Optical Pulse Spine */}
                    <div className="relative pl-4">
                      <div
                        className={`absolute top-2 bottom-2 left-1.5 w-0.5 rounded-full ${
                          isRunning
                            ? 'bg-gradient-to-b from-sky-400 via-cyan-400 to-violet-500'
                            : 'bg-slate-200'
                        }`}
                      />

                      <div className="space-y-2">
                        {group.items.map((item) => {
                          if (item.kind === 'cluster') {
                            const expanded = Boolean(expandedClusters[item.id]);
                            return (
                              <div key={item.id} className="relative">
                                <span className="absolute top-2.5 -left-[13px] h-2 w-2 rounded-full border-2 border-white bg-slate-400" />
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedClusters((prev) => ({
                                      ...prev,
                                      [item.id]: !prev[item.id]
                                    }))
                                  }
                                  className="flex w-full items-center justify-between gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50/90 px-2.5 py-1.5 text-left text-[11px] transition hover:border-sky-300 hover:bg-sky-50/40"
                                >
                                  <div className="flex min-w-0 items-center gap-1.5">
                                    {expanded ? (
                                      <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                                    ) : (
                                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                                    )}
                                    <span className="shrink-0 rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600 shadow-2xs">
                                      {item.nodes.length}
                                    </span>
                                    <span className="truncate text-slate-600">{item.summary}</span>
                                  </div>
                                  <span className="shrink-0 text-[10px] font-medium text-sky-600">
                                    {expanded ? t.tree.collapseSteps : t.tree.expandSteps}
                                  </span>
                                </button>

                                {expanded && (
                                  <div className="mt-1.5 space-y-1.5 pl-2">
                                    {item.nodes.map((sub) => {
                                      const isSelected = selectedNode?.id === sub.id;
                                      const isHl = highlightedNodeId === sub.id;
                                      const pill = TYPE_PILL[sub.type] ?? TYPE_PILL.status;
                                      return (
                                        <button
                                          key={sub.id}
                                          type="button"
                                          onClick={() => {
                                            setSelectedNode(sub);
                                            setActionMode('none');
                                          }}
                                          className={`block w-full rounded-lg border px-2.5 py-1.5 text-left text-[11px] transition ${
                                            isHl
                                              ? 'border-emerald-400 bg-emerald-50/60'
                                              : isSelected
                                                ? 'border-sky-300 bg-sky-50/50'
                                                : 'border-slate-200/80 bg-white hover:border-sky-200'
                                          }`}
                                        >
                                          <div className="flex items-center justify-between gap-2">
                                            <span
                                              className={`rounded border px-1 py-0 text-[9px] font-semibold uppercase ${pill}`}
                                            >
                                              {sub.type}
                                            </span>
                                            <span className="truncate font-medium text-slate-800">
                                              {sub.title}
                                            </span>
                                          </div>
                                          {sub.content && (
                                            <div className="mt-0.5 line-clamp-1 font-mono text-[10px] text-slate-500">
                                              {sub.content}
                                            </div>
                                          )}
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            );
                          }

                          const ev = item.node;
                          const isSelected = selectedNode?.id === ev.id;
                          const isHl = highlightedNodeId === ev.id;
                          const pill = TYPE_PILL[ev.type] ?? TYPE_PILL.status;
                          const dot = TYPE_STRIP[ev.type] ?? 'bg-slate-400';

                          return (
                            <div key={ev.id} className="relative">
                              <span
                                className={`absolute top-3 -left-[14px] h-2.5 w-2.5 rounded-full border-2 border-white ${dot} ${
                                  isRunning && MILESTONE_TYPES.has(ev.type)
                                    ? 'shadow-[0_0_8px_rgba(14,165,233,0.75)]'
                                    : ''
                                }`}
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedNode(ev);
                                  setActionMode('none');
                                }}
                                onContextMenu={(e) => {
                                  e.preventDefault();
                                  setContextMenu({ x: e.clientX, y: e.clientY, node: ev });
                                }}
                                className={`block w-full rounded-xl border p-2.5 text-left transition ${
                                  isHl
                                    ? 'phasor-node-highlighted border-emerald-400 bg-emerald-50/50'
                                    : isSelected
                                      ? 'border-sky-300 bg-sky-50/40 shadow-2xs'
                                      : 'border-slate-200/80 bg-white hover:border-sky-300'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2 text-[10px]">
                                  <span
                                    className={`rounded border px-1.5 py-0.5 font-semibold uppercase ${pill}`}
                                  >
                                    {ev.type}
                                  </span>
                                  <span className="font-mono text-[10px] text-slate-400">
                                    {new Date(ev.createdAt).toLocaleTimeString([], {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                      second: '2-digit'
                                    })}
                                  </span>
                                </div>
                                <div className="mt-1 truncate text-xs font-semibold text-slate-900">
                                  {ev.title}
                                </div>
                                {ev.content && (
                                  <div className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-slate-500">
                                    {ev.content}
                                  </div>
                                )}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="min-h-0 flex-1">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            fitView
            onPaneClick={() => setContextMenu(null)}
            onNodeClick={(_, node) => {
              setContextMenu(null);
              const payload = node.data as GraphNodeData;
              if (payload.kind === 'cluster') {
                const first = payload.nodes[payload.nodes.length - 1] ?? payload.nodes[0];
                if (first) {
                  setSelectedNode(first);
                  setForkAgentId(first.agentId);
                  setActionMode('none');
                }
                return;
              }
              setSelectedNode(payload.eventNode);
              setForkAgentId(payload.eventNode.agentId);
              setActionMode('none');
            }}
            onNodeContextMenu={(e, node) => {
              e.preventDefault();
              const payload = node.data as GraphNodeData;
              if (payload.kind === 'event') {
                setContextMenu({ x: e.clientX, y: e.clientY, node: payload.eventNode });
              }
            }}
            proOptions={{ hideAttribution: true }}
          >
            <Background color="#cbd5e1" gap={24} size={1.2} />
            <Controls />
            {(!embedded || inspectorMaximized) && (
              <MiniMap
                nodeColor="#0ea5e9"
                maskColor="rgba(241, 245, 249, 0.72)"
                className="!rounded-xl !border !border-slate-200 !bg-white !shadow-md"
              />
            )}
          </ReactFlow>
        </div>
      )}

      {/* Unified Context Menu */}
      <ContextMenu
        open={Boolean(contextMenu)}
        x={contextMenu?.x ?? 0}
        y={contextMenu?.y ?? 0}
        onClose={() => setContextMenu(null)}
        items={
          contextMenu
            ? [
                { kind: 'label', label: `${contextMenu.node.type} · ${contextMenu.node.agentId}` },
                {
                  id: 'pt-locate',
                  label: t.tree.locateInChat,
                  icon: <MessageSquare className="h-3.5 w-3.5 text-sky-600" />,
                  onSelect: () => {
                    if (selectedTaskId) {
                      void focusNodeInChat(
                        selectedTaskId,
                        contextMenu.node.id,
                        contextMenu.node.runId
                      );
                    }
                  }
                },
                {
                  id: 'pt-inspect-file',
                  label: getNodeFilePath(contextMenu.node) ? t.tree.openFile : t.tree.openDiff,
                  icon: <FileCode2 className="h-3.5 w-3.5 text-emerald-600" />,
                  onSelect: () => handleInspectFileOrDiff(contextMenu.node)
                },
                { kind: 'separator' },
                {
                  id: 'pt-fork',
                  label: t.tree.forkBtn,
                  icon: <GitFork className="h-3.5 w-3.5 text-violet-600" />,
                  onSelect: () => openForkOrRetry(contextMenu.node, 'fork')
                },
                {
                  id: 'pt-retry',
                  label: t.tree.retryWithAgent,
                  icon: <RotateCcw className="h-3.5 w-3.5 text-amber-600" />,
                  onSelect: () => openForkOrRetry(contextMenu.node, 'retry')
                },
                { kind: 'separator' },
                {
                  id: 'pt-copy-content',
                  label: locale === 'zh' ? '复制节点内容' : 'Copy Node Content',
                  icon: <Copy className="h-3.5 w-3.5 text-slate-500" />,
                  onSelect: () =>
                    void navigator.clipboard?.writeText(
                      contextMenu.node.content || contextMenu.node.title
                    )
                }
              ]
            : []
        }
      />

      {/* Selected Node Time-Machine Detail Drawer */}
      {selectedNode && (
        <div
          className={`phasor-animate-in shrink-0 overflow-y-auto border-t border-slate-200 bg-white/95 p-3.5 text-xs shadow-[0_-10px_30px_-15px_rgba(15,23,42,0.12)] backdrop-blur-md ${
            embedded ? 'max-h-64' : 'max-h-72'
          }`}
        >
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <span
                className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${TYPE_PILL[selectedNode.type] ?? TYPE_PILL.status}`}
              >
                {selectedNode.type}
              </span>
              <span className="truncate font-semibold text-slate-900">{selectedNode.title}</span>
              <span className="font-mono text-[10px] text-slate-400">({selectedNode.agentId})</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedNode(null);
                setActionMode('none');
              }}
              title={t.tree.close}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Time-Machine Action Bar */}
          <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                void focusNodeInChat(selectedTaskId, selectedNode.id, selectedNode.runId)
              }
              className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2 py-1 text-[11px] font-medium text-sky-700 hover:bg-sky-100"
            >
              <MessageSquare className="h-3 w-3" />
              {t.tree.locateInChat}
            </button>
            <button
              type="button"
              onClick={() => handleInspectFileOrDiff(selectedNode)}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100"
            >
              <FileCode2 className="h-3 w-3" />
              {getNodeFilePath(selectedNode) ? t.tree.openFile : t.tree.openDiff}
            </button>
            <button
              type="button"
              onClick={() =>
                actionMode === 'retry'
                  ? setActionMode('none')
                  : openForkOrRetry(selectedNode, 'retry')
              }
              className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-800 hover:bg-amber-100"
            >
              <ArrowRightLeft className="h-3 w-3" />
              {t.tree.retryWithAgent}
            </button>
            <button
              type="button"
              onClick={() =>
                actionMode === 'fork'
                  ? setActionMode('none')
                  : openForkOrRetry(selectedNode, 'fork')
              }
              className="inline-flex items-center gap-1 rounded-lg border border-violet-200 bg-violet-50 px-2 py-1 text-[11px] font-medium text-violet-700 hover:bg-violet-100"
            >
              <GitFork className="h-3 w-3" />
              {t.tree.forkBtn}
            </button>
          </div>

          {actionMode !== 'none' && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!forkPrompt.trim() || !selectedTaskId || forking) return;
                setForking(true);
                try {
                  await api.forkNode(selectedTaskId, selectedNode.id, {
                    prompt: forkPrompt.trim(),
                    agentId: forkAgentId
                  });
                  setForkPrompt('');
                  setActionMode('none');
                } finally {
                  setForking(false);
                }
              }}
              className="mb-2.5 flex flex-wrap items-center gap-2 rounded-xl border border-sky-200 bg-sky-50/70 p-2"
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-sky-600" />
              <select
                value={forkAgentId}
                onChange={(e) => setForkAgentId(e.target.value as AgentId)}
                className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-800 outline-none focus:border-sky-400"
              >
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label}
                  </option>
                ))}
              </select>
              <input
                value={forkPrompt}
                onChange={(e) => setForkPrompt(e.target.value)}
                placeholder={t.tree.forkPlaceholder}
                className="min-w-[180px] flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-800 outline-none focus:border-sky-400"
                required
              />
              <button
                type="submit"
                disabled={forking || !forkPrompt.trim()}
                className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {actionMode === 'retry' ? t.tree.retrySubmit : t.tree.forkSubmit}
              </button>
              <button
                type="button"
                onClick={() => setActionMode('none')}
                className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-50"
              >
                {t.tree.cancel}
              </button>
            </form>
          )}

          <pre className="whitespace-pre-wrap break-words rounded-xl border border-slate-200/80 bg-slate-50 p-2.5 font-mono text-[11px] leading-relaxed text-slate-700">
            {selectedNode.content}
          </pre>
        </div>
      )}
    </div>
  );
}
