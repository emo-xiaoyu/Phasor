import {
  type AgentErrorCategory,
  type AgentId,
  classifyAgentError,
  type EventNode,
  type GroupMessageReaction,
  type GroupReplyQuote,
  type GroupTurnRole,
  type ReasoningEffort,
  type Run,
  resolveProviderEndpointForAgent,
  type Task
} from '@phasor/protocol';
import {
  AlertTriangle,
  ArrowRightLeft,
  ArrowUpRight,
  Bot,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  FileDiff,
  FileOutput,
  GitBranch,
  GitFork,
  GitMerge,
  GripVertical,
  LayoutGrid,
  Loader2,
  MessageCircle,
  MessageSquarePlus,
  Pin,
  Reply,
  RotateCcw,
  ShieldAlert,
  Square,
  StickyNote,
  Terminal,
  Undo2,
  Volume2,
  VolumeX,
  X
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { useI18n } from '../i18n';
import {
  extractEditStepDiff,
  type FileDiffSummary,
  lookupFileGitDiff,
  parseUnifiedGitDiffByFile
} from '../lib/diff-utils';
import { parseFileReference, splitDirAndLeaf } from '../lib/file-ref';
import { extractTurnQuestions, formatUserQuestionReply } from '../lib/hitl-questions';
import { SILK_EXIT_EASE, silkModalSpring, silkPanelSpring } from '../lib/motion';
import { extractSubagentWorkers } from '../lib/subagent-tracker';
import { isBrowserTtsSupported, stopReadAloud, toggleReadAloud } from '../lib/voice';
import { type OpenFileOptions, usePhasorStore } from '../store';
import { AgentBrandIcon, ModelBrandIcon } from './AgentBrandIcon';
import { AskUserQuestionCard } from './AskUserQuestionCard';
import {
  parsePromptWithAttachments,
  type UploadedAttachment,
  UserMessageWithAttachments
} from './AttachmentStrip';
import { GroupReactionPills, GroupReactionQuickPicker } from './GroupReactionEmoji';
import { LatentMatrixLoader, type LatentMediaKind } from './LatentMatrixLoader';
import { type ChatTurnNavItem, ChatTurnNavigator } from './ChatTurnNavigator';
import { ComposerBox } from './ComposerBox';
import { ContextMenu, type ContextMenuEntry, type ContextMenuState } from './ContextMenu';
import {
  DelegationDetailDrawer,
  type DelegationFollowUpTurn,
  DelegationGroupCard,
  DelegationResultGroupCard,
  type DelegationRunEntry
} from './DelegationRunCard';
import { type ActiveSubagentBrief, ExecutionTraceView } from './ExecutionTraceView';
import { GroupWorktreeSpawnModal } from './GroupWorktreeSpawnModal';
import { DispatchedAgentsBanner, LiveSubagentDeck } from './LiveSubagentDeck';
import { MarkdownView } from './MarkdownView';
import { SmoothCollapse } from './ui/SmoothCollapse';

type ChatDisplayItem =
  | { kind: 'single'; node: EventNode }
  | {
      kind: 'delegation_group';
      id: string;
      batchId: string | null;
      delegationMode: 'parallel' | 'pipeline' | 'dag' | 'loop' | null;
      entries: DelegationRunEntry[];
    }
  | {
      kind: 'delegation_result_group';
      id: string;
      batchId: string | null;
      nodes: EventNode[];
    }
  | {
      kind: 'worker_spawn_group';
      id: string;
      nodes: EventNode[];
      reportsByWorkerTaskId: Record<string, EventNode>;
    }
  | {
      kind: 'assistant_turn';
      id: string;
      runId: string;
      run?: Run;
      agentId: AgentId;
      nodes: EventNode[];
    };

type TurnSegment =
  | { kind: 'trace'; id: string; nodes: EventNode[] }
  | { kind: 'message'; node: EventNode }
  | { kind: 'artifact'; node: EventNode }
  | { kind: 'error'; node: EventNode };

const STANDALONE_TYPES = new Set<EventNode['type']>([
  'prompt',
  'delegation',
  'handover',
  'approval'
]);
const EMPTY_NODES: EventNode[] = [];
const EMPTY_RUNS: Run[] = [];
const LEGACY_DELEGATION_GROUP_WINDOW_MS = 5000;

export function detectActiveMediaGeneration(
  nodes: ReadonlyArray<EventNode>
): { kind: LatentMediaKind; subtitle?: string } | null {
  const completedIds = new Set<string>();
  let lastToolResultIdx = -1;
  for (let i = 0; i < nodes.length; i += 1) {
    const n = nodes[i];
    if (n.type === 'tool_result') {
      lastToolResultIdx = i;
      const cid = typeof n.meta?.toolCallId === 'string' ? n.meta.toolCallId : '';
      if (cid) completedIds.add(cid);
    }
  }
  for (let i = nodes.length - 1; i >= 0; i -= 1) {
    const n = nodes[i];
    if (n.type !== 'tool_call') continue;
    const cid = typeof n.meta?.toolCallId === 'string' ? n.meta.toolCallId : '';
    const isResolved = cid ? completedIds.has(cid) : i < lastToolResultIdx;
    if (isResolved) continue;

    const explicit = n.meta?.mediaGenerating;
    if (explicit === 'image' || explicit === 'html' || explicit === 'svg' || explicit === 'excel') {
      return { kind: explicit };
    }
    const toolName = String(n.meta?.toolName ?? '').toLowerCase();
    const title = String(n.title ?? '').toLowerCase();
    const body = String(n.content ?? '').slice(0, 600).toLowerCase();
    const hay = `${toolName} ${title} ${body}`;
    if (
      /image[-_ ]?gen|generate[-_ ]?image|text[-_ ]?to[-_ ]?image|imagen|nanobanana|dall[-_ ]?e|t2i|draw[-_ ]?image|create[-_ ]?image|photo\s*generator|生图|画图|image-generator/.test(
        hay
      ) ||
      (/invoke_subagent|subagent/.test(hay) &&
        /generate\s+(?:a\s+)?[^\n]{0,40}\b(?:photo|photograph|image|picture|illustration)\b/.test(
          hay
        ))
    ) {
      return { kind: 'image' };
    }
    const excelMatch = hay.match(/([a-z0-9_\-/\u4e00-\u9fa5]+\.(?:xlsx|xls|csv|tsv))/i);
    if (
      excelMatch &&
      /write|create|edit|python|openpyxl|xlsxwriter|pandas|csv\.writer|xlsx|save|生成|导出/.test(
        hay
      )
    ) {
      return { kind: 'excel', subtitle: excelMatch[1].split('/').pop() };
    }
    const svgMatch = hay.match(/([a-z0-9_\-/\u4e00-\u9fa5]+\.svg)/i);
    if (svgMatch && /write|create|edit|save|生成/.test(hay)) {
      return { kind: 'svg', subtitle: svgMatch[1].split('/').pop() };
    }
    const htmlMatch = hay.match(/([a-z0-9_\-/\u4e00-\u9fa5]+\.html?)/i);
    if (htmlMatch && /write|create|edit|save|生成/.test(hay)) {
      return { kind: 'html', subtitle: htmlMatch[1].split('/').pop() };
    }
  }
  return null;
}

export function buildChatDisplayItems(
  nodes: EventNode[],
  runsById: Map<string, Run>,
  activeRun?: Run,
  isAgentGroup = false
): ChatDisplayItem[] {
  const items: ChatDisplayItem[] = [];
  const delegationByRunId = new Map<string, DelegationRunEntry>();
  const followUpTurnByRunId = new Map<string, DelegationFollowUpTurn>();
  const groupByBatchId = new Map<string, Extract<ChatDisplayItem, { kind: 'delegation_group' }>>();
  const assistantTurnByRunId = new Map<
    string,
    Extract<ChatDisplayItem, { kind: 'assistant_turn' }>
  >();
  // In Agent Group Chat, buffer turns that only emitted hidden thinking/tool traces so they do not
  // reserve a mid-stream slot above faster speakers; promote them to items[] on first visible output.
  const pendingGroupTurnByRunId = new Map<
    string,
    Extract<ChatDisplayItem, { kind: 'assistant_turn' }>
  >();
  const isVisibleGroupOutputNode = (n: EventNode): boolean => {
    if (n.type === 'artifact') return true;
    if (n.type === 'error') {
      return !(n.meta?.aborted === true || n.title === 'Run Cancelled');
    }
    if (n.type === 'message') {
      return sanitizeGroupReactionTags(n.content).length > 0;
    }
    return false;
  };
  let activeWorkerSpawnGroup: Extract<ChatDisplayItem, { kind: 'worker_spawn_group' }> | null =
    null;
  const workerSpawnGroupByTaskId = new Map<
    string,
    Extract<ChatDisplayItem, { kind: 'worker_spawn_group' }>
  >();
  let activeRunSeenInAssistant = false;

  // Deduplicate paired pending+resolved approval nodes so each approval only shows once
  const resolvedApprovalIds = new Set<string>();
  for (const n of nodes) {
    if (n.type !== 'approval') continue;
    const aid = typeof n.meta?.approvalId === 'string' ? n.meta.approvalId : '';
    const st = typeof n.meta?.status === 'string' ? n.meta.status : '';
    if (
      aid &&
      (st === 'approved' || st === 'rejected' || /^(?:Approved|Rejected)\b/i.test(n.title))
    ) {
      resolvedApprovalIds.add(aid);
    }
  }

  for (const node of nodes) {
    if (node.type === 'approval') {
      const aid = typeof node.meta?.approvalId === 'string' ? node.meta.approvalId : '';
      const st = typeof node.meta?.status === 'string' ? node.meta.status : '';
      const isPending = st === 'pending' || (!st && /^Approval Required\b/i.test(node.title));
      if (aid && isPending && resolvedApprovalIds.has(aid)) {
        continue;
      }
    }
    if (node.type === 'delegation') {
      const entry: DelegationRunEntry = {
        runId: node.runId,
        run: runsById.get(node.runId),
        delegationNode: node,
        executionNodes: [],
        followUpTurns: []
      };
      delegationByRunId.set(node.runId, entry);
      if (activeRun && node.runId === activeRun.id) {
        activeRunSeenInAssistant = true;
      }

      const batchId =
        typeof node.meta?.delegationBatchId === 'string' && node.meta.delegationBatchId
          ? node.meta.delegationBatchId
          : null;
      const delegationMode: 'parallel' | 'pipeline' | 'dag' | 'loop' | null =
        node.meta?.delegationMode === 'loop'
          ? 'loop'
          : node.meta?.delegationMode === 'dag'
            ? 'dag'
            : node.meta?.delegationMode === 'pipeline'
              ? 'pipeline'
              : node.meta?.delegationMode === 'parallel'
                ? 'parallel'
                : null;

      if (batchId && groupByBatchId.has(batchId)) {
        const existingGroup = groupByBatchId.get(batchId)!;
        existingGroup.entries.push(entry);
        if (!existingGroup.delegationMode && delegationMode) {
          existingGroup.delegationMode = delegationMode;
        }
        continue;
      }

      const prev = items[items.length - 1];
      if (!batchId && prev && prev.kind === 'delegation_group' && !prev.batchId) {
        const firstPrevNode = prev.entries[0]?.delegationNode;
        const lastPrevNode = prev.entries[prev.entries.length - 1]?.delegationNode;
        const sameFromAgent =
          (firstPrevNode?.meta?.fromAgentId ?? null) === (node.meta?.fromAgentId ?? null);
        const sameFromModel =
          (firstPrevNode?.meta?.fromModel ?? null) === (node.meta?.fromModel ?? null);
        const prevMs = lastPrevNode ? Date.parse(lastPrevNode.createdAt) : Number.NaN;
        const curMs = Date.parse(node.createdAt);
        const withinWindow =
          !Number.isNaN(prevMs) &&
          !Number.isNaN(curMs) &&
          Math.abs(curMs - prevMs) <= LEGACY_DELEGATION_GROUP_WINDOW_MS;
        if (sameFromAgent && sameFromModel && withinWindow) {
          prev.entries.push(entry);
          continue;
        }
      }

      const group: Extract<ChatDisplayItem, { kind: 'delegation_group' }> = {
        kind: 'delegation_group',
        id: `delegation-group-${batchId ?? node.runId}-${node.id}`,
        batchId,
        delegationMode,
        entries: [entry]
      };
      items.push(group);
      if (batchId) {
        groupByBatchId.set(batchId, group);
      }
      continue;
    }

    // Route follow-up conversation turns inside the delegation detail drawer
    if (
      node.type === 'prompt' &&
      node.meta?.isDelegationFollowUp &&
      typeof node.meta?.delegationThreadRootRunId === 'string'
    ) {
      const rootEntry = delegationByRunId.get(node.meta.delegationThreadRootRunId);
      if (rootEntry) {
        const turn: DelegationFollowUpTurn = {
          runId: node.runId,
          run: runsById.get(node.runId),
          promptNode: node,
          executionNodes: []
        };
        if (!rootEntry.followUpTurns) {
          rootEntry.followUpTurns = [];
        }
        rootEntry.followUpTurns.push(turn);
        followUpTurnByRunId.set(node.runId, turn);
        if (activeRun && node.runId === activeRun.id) {
          activeRunSeenInAssistant = true;
        }
        continue;
      }
    }

    const parentFollowUpTurn = followUpTurnByRunId.get(node.runId);
    if (parentFollowUpTurn) {
      parentFollowUpTurn.executionNodes.push(node);
      if (activeRun && node.runId === activeRun.id) {
        activeRunSeenInAssistant = true;
      }
      continue;
    }

    // Render collapsible inline "Delegation Result Received" cards in chronological flow
    if (node.type === 'status' && node.meta?.kind === 'delegation_result') {
      const batchId =
        typeof node.meta?.delegationBatchId === 'string' && node.meta.delegationBatchId
          ? node.meta.delegationBatchId
          : null;
      const prev = items[items.length - 1];
      if (prev && prev.kind === 'delegation_result_group' && batchId && prev.batchId === batchId) {
        prev.nodes.push(node);
      } else {
        items.push({
          kind: 'delegation_result_group',
          id: `delegation-result-${batchId ?? node.runId}-${node.id}`,
          batchId,
          nodes: [node]
        });
      }
      continue;
    }

    const parentDelegation = delegationByRunId.get(node.runId);
    if (parentDelegation) {
      parentDelegation.executionNodes.push(node);
      if (activeRun && node.runId === activeRun.id) {
        activeRunSeenInAssistant = true;
      }
      continue;
    }

    // Group "delegate agent to spawn sub-topic" status nodes and attach matching worker reports into one unified timeline
    if (node.type === 'status' && node.meta?.workerStarted) {
      if (activeWorkerSpawnGroup) {
        activeWorkerSpawnGroup.nodes.push(node);
      } else {
        activeWorkerSpawnGroup = {
          kind: 'worker_spawn_group',
          id: `worker-spawn-group-${node.id}`,
          nodes: [node],
          reportsByWorkerTaskId: {}
        };
        items.push(activeWorkerSpawnGroup);
      }
      const workerTaskId =
        typeof node.meta?.workerTaskId === 'string' && node.meta.workerTaskId
          ? node.meta.workerTaskId
          : null;
      if (workerTaskId) {
        workerSpawnGroupByTaskId.set(workerTaskId, activeWorkerSpawnGroup);
      }
      continue;
    }

    if (node.type === 'handover' && node.meta?.workerUpdate) {
      const workerTaskId =
        typeof node.meta?.workerTaskId === 'string' && node.meta.workerTaskId
          ? node.meta.workerTaskId
          : null;
      const matchedGroup = workerTaskId ? workerSpawnGroupByTaskId.get(workerTaskId) : undefined;
      if (matchedGroup && workerTaskId) {
        matchedGroup.reportsByWorkerTaskId[workerTaskId] = node;
        continue;
      }
    }

    const isGroupMembershipNode =
      node.type === 'status' &&
      (node.meta?.kind === 'group_members_joined' ||
        node.meta?.kind === 'group_members_left' ||
        node.meta?.kind === 'group_task_claimed');
    const isSlashDisplayNode =
      Boolean(node.meta?.slashCommand) ||
      Boolean(node.meta?.sessionCleared) ||
      Boolean(node.meta?.compacted) ||
      isGroupMembershipNode;
    if (STANDALONE_TYPES.has(node.type) || isSlashDisplayNode) {
      if (node.type === 'prompt' || node.type === 'handover') {
        activeWorkerSpawnGroup = null;
      }
      if (node.type === 'prompt') {
        assistantTurnByRunId.clear();
        pendingGroupTurnByRunId.clear();
        workerSpawnGroupByTaskId.clear();
      }
      items.push({ kind: 'single', node });
      continue;
    }

    if (activeRun && node.runId === activeRun.id) {
      activeRunSeenInAssistant = true;
    }

    const existingTurn = assistantTurnByRunId.get(node.runId);
    const prev = items[items.length - 1];
    if (existingTurn) {
      existingTurn.nodes.push(node);
    } else if (isAgentGroup) {
      let pendingTurn = pendingGroupTurnByRunId.get(node.runId);
      if (!pendingTurn) {
        pendingTurn = {
          kind: 'assistant_turn',
          id: `turn-${node.runId}-${node.id}`,
          runId: node.runId,
          run: runsById.get(node.runId),
          agentId: node.agentId,
          nodes: []
        };
        pendingGroupTurnByRunId.set(node.runId, pendingTurn);
      }
      pendingTurn.nodes.push(node);
      const isActiveMediaGen =
        pendingTurn.run?.status === 'running' &&
        Boolean(detectActiveMediaGeneration(pendingTurn.nodes));
      if (isVisibleGroupOutputNode(node) || isActiveMediaGen) {
        pendingGroupTurnByRunId.delete(node.runId);
        items.push(pendingTurn);
        assistantTurnByRunId.set(node.runId, pendingTurn);
      }
    } else if (prev && prev.kind === 'assistant_turn' && prev.runId === node.runId) {
      prev.nodes.push(node);
      assistantTurnByRunId.set(node.runId, prev);
    } else {
      const nextTurn: Extract<ChatDisplayItem, { kind: 'assistant_turn' }> = {
        kind: 'assistant_turn',
        id: `turn-${node.runId}-${node.id}`,
        runId: node.runId,
        run: runsById.get(node.runId),
        agentId: node.agentId,
        nodes: [node]
      };
      items.push(nextTurn);
      assistantTurnByRunId.set(node.runId, nextTurn);
    }
  }

  // Zero-delay live assistant turn placeholder while activeRun is booting before first CLI event
  // (skipped in Agent Group Chat where the bottom presence strip compactly tracks thinking members)
  if (!isAgentGroup && activeRun && !activeRunSeenInAssistant) {
    items.push({
      kind: 'assistant_turn',
      id: `turn-live-${activeRun.id}`,
      runId: activeRun.id,
      run: activeRun,
      agentId: activeRun.agentId,
      nodes: []
    });
  }

  return items;
}

function buildTurnSegments(nodes: EventNode[]): TurnSegment[] {
  const segments: TurnSegment[] = [];
  for (const node of nodes) {
    const isTraceStatus =
      node.type === 'status' &&
      !node.meta?.slashCommand &&
      !node.meta?.sessionCleared &&
      /compact|压缩上下文|compress_context|summarize_context|retry|重试|rate.?limit|429|backoff/i.test(
        `${node.title} ${node.content}`
      );
    if (
      node.type === 'thought' ||
      node.type === 'tool_call' ||
      node.type === 'tool_result' ||
      node.type === 'approval' ||
      isTraceStatus
    ) {
      const prev = segments[segments.length - 1];
      if (prev && prev.kind === 'trace') {
        prev.nodes.push(node);
      } else {
        segments.push({ kind: 'trace', id: `seg-${node.id}`, nodes: [node] });
      }
    } else if (node.type === 'message') {
      segments.push({ kind: 'message', node });
    } else if (node.type === 'artifact') {
      segments.push({ kind: 'artifact', node });
    } else if (node.type === 'error') {
      segments.push({ kind: 'error', node });
    }
  }
  return segments;
}

function extractActivePlanTitle(nodes: EventNode[]): string | null {
  for (let i = nodes.length - 1; i >= 0; i--) {
    const n = nodes[i];
    if (n.type !== 'tool_call') continue;
    const toolName = String(n.meta?.toolName ?? n.title ?? '').toLowerCase();
    if (!toolName.includes('update_steps') && !toolName.includes('update_focus')) continue;
    try {
      const parsed = JSON.parse(n.content) as {
        parameters?: { steps?: Array<{ title?: string; status?: string }>; focus?: string };
        input?: { steps?: Array<{ title?: string; status?: string }>; focus?: string };
      };
      const params = parsed.parameters ?? parsed.input;
      const active = params?.steps?.find((s) => s.status === 'in_progress')?.title;
      if (active) return active;
      if (typeof params?.focus === 'string' && params.focus.trim()) return params.focus.trim();
    } catch {
      // Ignore unparseable plan payload
    }
  }
  return null;
}

function formatShortTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

function formatTurnDuration(ms: number, locale: 'zh' | 'en'): string {
  const sec = Math.max(1, Math.round(ms / 1000));
  if (sec < 60) {
    return locale === 'zh' ? `${sec} 秒` : `${sec}s`;
  }
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return locale === 'zh' ? `${mins} 分 ${rem} 秒` : `${mins}m ${rem}s`;
}

function formatCompactTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

function sanitizeGroupReactionTags(text: string): string {
  return text
    .replace(
      /<phasor-react(?:\s+emoji=["'][^"']*["'])?\s*(?:\/>|>[\s\S]*?<\/phasor-react>)/gi,
      ''
    )
    .replace(/<phasor-silent\s*\/>/gi, '')
    .replace(/<phasor-floor\b[^>]*(?:\/>|>[\s\S]*?<\/phasor-floor>)/gi, '')
    .replace(/<phasor-(?:react|silent|floor)[^>]*$/i, '')
    .trim();
}

function AssistantTurnCard({
  turn,
  task,
  taskId,
  worktreePath,
  streamingNodeIds,
  onTrace,
  onOpenFile,
  onForkToSubTopic,
  onQuoteReply,
  onToggleReaction,
  onTogglePinDecision,
  onRetryGroupMember,
  isGroupRoundActive,
  onSpawnGroupWorktree
}: {
  turn: Extract<ChatDisplayItem, { kind: 'assistant_turn' }>;
  task?: Task;
  taskId?: string | null;
  worktreePath?: string;
  streamingNodeIds: Record<string, boolean>;
  onTrace: (id: string) => void;
  onOpenFile: (filePath: string, options?: OpenFileOptions) => void;
  onForkToSubTopic?: (nodeId: string) => void;
  onQuoteReply?: (quote: GroupReplyQuote) => void;
  onToggleReaction?: (nodeId: string, emoji: string) => void;
  onTogglePinDecision?: (payload: {
    nodeId: string;
    content: string;
    authorName: string;
    existingDecisionId?: string | null;
  }) => void;
  onRetryGroupMember?: (payload: { memberId: string; failedRunId?: string }) => void;
  isGroupRoundActive?: boolean;
  onSpawnGroupWorktree?: (payload: {
    memberId?: string;
    agentId: AgentId;
    model?: string | null;
    title: string;
    prompt: string;
    sourceNodeId?: string | null;
  }) => void;
}) {
  const { t, locale } = useI18n();
  const isZh = locale === 'zh';
  const [showAllModifiedFiles, setShowAllModifiedFiles] = useState(false);
  const [recoveryBusyNodeId, setRecoveryBusyNodeId] = useState<string | null>(null);
  const [recoveryDoneByNode, setRecoveryDoneByNode] = useState<Record<string, string>>({});
  const openAuthModal = usePhasorStore((s) => s.openAuthModal);
  const openSettings = usePhasorStore((s) => s.openSettings);
  const resolvedTurnTaskId = turn.run?.taskId ?? turn.nodes[0]?.taskId ?? taskId ?? null;
  const taskIdForTurn = resolvedTurnTaskId ?? '';
  const taskDiff = usePhasorStore((s) => (taskIdForTurn ? s.diffByTask[taskIdForTurn] : undefined));
  const turnModifiedFiles = useMemo(() => {
    const gitDiffMap = parseUnifiedGitDiffByFile(taskDiff?.diff ?? '');
    const map = new Map<
      string,
      { path: string; added: number; removed: number; stepDiff: FileDiffSummary | null }
    >();

    for (const n of turn.nodes) {
      if (n.type === 'artifact') {
        const rawFp = typeof n.meta?.filePath === 'string' ? n.meta.filePath : '';
        if (!rawFp) continue;
        const parsedRef = parseFileReference(rawFp, { worktreePath });
        if (!parsedRef.path) continue;
        const gitSummary = lookupFileGitDiff(gitDiffMap, parsedRef.path);
        const existing = map.get(parsedRef.path);
        if (!existing) {
          map.set(parsedRef.path, {
            path: parsedRef.path,
            added: gitSummary?.added ?? 0,
            removed: gitSummary?.removed ?? 0,
            stepDiff: gitSummary
          });
        }
        continue;
      }

      if (n.type !== 'tool_call') continue;
      const acpKind = String(n.meta?.acpKind ?? '').toLowerCase();
      const rawTool = String(n.meta?.toolName ?? n.title ?? '').toLowerCase();
      const isEdit =
        acpKind === 'edit' ||
        acpKind === 'delete' ||
        /write_file|edit_file|replace_file_content|multi_replace_file_content|apply_patch|file_edit|filechange|\bwrite\b|\bedit\b/.test(
          rawTool
        );
      if (!isEdit) continue;

      let parsedPayload: Record<string, unknown> | null = null;
      try {
        const trimmed = n.content.trim();
        if (trimmed.startsWith('{')) {
          parsedPayload = JSON.parse(trimmed) as Record<string, unknown>;
        }
      } catch {
        parsedPayload = null;
      }
      const params =
        (parsedPayload?.parameters as Record<string, unknown> | undefined) ??
        (parsedPayload?.input as Record<string, unknown> | undefined) ??
        (parsedPayload?.rawInput as Record<string, unknown> | undefined) ??
        parsedPayload ??
        {};
      const locs = Array.isArray(n.meta?.locations)
        ? (n.meta?.locations as Array<{ path?: string }>)
        : [];
      const rawFp = String(
        locs.find((l) => typeof l?.path === 'string' && l.path)?.path ??
          params.Path ??
          params.path ??
          params.filePath ??
          params.file_path ??
          params.TargetFile ??
          params.AbsolutePath ??
          ''
      ).trim();
      if (!rawFp) continue;
      const parsedRef = parseFileReference(rawFp, { worktreePath });
      if (!parsedRef.path) continue;
      const stepDiff = extractEditStepDiff(params, n.content, rawTool);
      const gitSummary = lookupFileGitDiff(gitDiffMap, parsedRef.path);
      const prev = map.get(parsedRef.path);
      if (gitSummary) {
        map.set(parsedRef.path, {
          path: parsedRef.path,
          added: gitSummary.added,
          removed: gitSummary.removed,
          stepDiff: stepDiff ?? gitSummary
        });
      } else if (prev) {
        map.set(parsedRef.path, {
          path: parsedRef.path,
          added: prev.added + (stepDiff?.added ?? 0),
          removed: prev.removed + (stepDiff?.removed ?? 0),
          stepDiff: stepDiff ?? prev.stepDiff
        });
      } else {
        map.set(parsedRef.path, {
          path: parsedRef.path,
          added: stepDiff?.added ?? 0,
          removed: stepDiff?.removed ?? 0,
          stepDiff
        });
      }
    }
    return [...map.values()];
  }, [turn.nodes, taskDiff?.diff, worktreePath]);
  const agents = usePhasorStore((s) => s.agents);
  const [copied, setCopied] = useState(false);

  const topLevelNodes = turn.nodes.filter((n) => !n.meta?.parentToolUseId);
  const segments = buildTurnSegments(topLevelNodes);
  const messageNodes = topLevelNodes.filter((n) => n.type === 'message');
  const activePlanTitle = extractActivePlanTitle(topLevelNodes);
  const isTurnRunning = turn.run?.status === 'running';
  const subagentWorkers = extractSubagentWorkers(turn.nodes, !isTurnRunning);
  const activeSubagents: ActiveSubagentBrief[] = isTurnRunning
    ? subagentWorkers
        .filter((w) => w.status === 'running')
        .map((w) => ({ id: w.id, role: w.role, typeName: w.typeName, prompt: w.prompt }))
    : [];

  const agentObj = agents.find((a) => a.id === turn.agentId);
  const groupMemberId =
    turn.run?.groupMemberId ??
    (typeof turn.nodes[0]?.meta?.groupMemberId === 'string'
      ? turn.nodes[0].meta.groupMemberId
      : null);
  const groupMemberName =
    turn.run?.groupMemberName ??
    (typeof turn.nodes[0]?.meta?.groupMemberName === 'string'
      ? turn.nodes[0].meta.groupMemberName
      : null);
  const groupMemberHandle =
    turn.run?.groupMemberHandle ??
    (typeof turn.nodes[0]?.meta?.groupMemberHandle === 'string'
      ? turn.nodes[0].meta.groupMemberHandle
      : null);
  const groupTurnRole = (turn.run?.groupTurnRole ??
    (typeof turn.nodes[0]?.meta?.groupTurnRole === 'string'
      ? turn.nodes[0].meta.groupTurnRole
      : null)) as GroupTurnRole | null;
  const isAgentGroupTurn = Boolean(task?.groupConfig?.enabled || groupMemberId);
  const isBanterTurn = groupTurnRole === 'banter';

  const agentDisplayName = groupMemberName || (agentObj?.label ?? turn.agentId);
  const rawModel =
    turn.run?.model ??
    (typeof turn.nodes[0]?.meta?.model === 'string' ? turn.nodes[0].meta.model : null);
  const friendlyModel = rawModel
    ? (agentObj?.models?.find((m) => m.id === rawModel)?.label ?? rawModel)
    : null;
  const effort = (turn.run?.reasoningEffort ?? null) as ReasoningEffort | null;
  const effortLabel = effort ? t.composer.shortEfforts[effort] : null;
  const timestamp = formatShortTime(turn.nodes[0]?.createdAt ?? turn.run?.startedAt);
  const lastTraceOrMsgId = turn.nodes[turn.nodes.length - 1]?.id ?? null;
  const primaryMsgNodeId =
    messageNodes[messageNodes.length - 1]?.id ?? lastTraceOrMsgId ?? null;
  const turnReactions: GroupMessageReaction[] =
    (primaryMsgNodeId && task?.nodeReactions?.[primaryMsgNodeId]) || [];
  const combinedCopyText = sanitizeGroupReactionTags(
    messageNodes
      .map((m) => m.content)
      .join('\n\n')
      .trim()
  );

  const runStartMs = turn.run?.startedAt ? Date.parse(turn.run.startedAt) : Date.now();
  const runEndMs = turn.run?.endedAt ? Date.parse(turn.run.endedAt) : undefined;
  const lastSeg = segments[segments.length - 1];
  const isStreamingLastMsg =
    lastSeg?.kind === 'message' && Boolean(streamingNodeIds[lastSeg.node.id]);

  const [liveNowMs, setLiveNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (!isTurnRunning) return;
    setLiveNowMs(Date.now());
    const timer = setInterval(() => setLiveNowMs(Date.now()), 250);
    return () => clearInterval(timer);
  }, [isTurnRunning]);

  const liveActivityLabel = (() => {
    if (activeSubagents.length > 0) {
      return activeSubagents.length === 1
        ? t.trace.subagentRunningSingle.replace('{role}', activeSubagents[0].role)
        : t.trace.subagentRunningMulti
            .replace('{n}', String(activeSubagents.length))
            .replace('{roles}', activeSubagents.map((s) => s.role).join('、'));
    }
    if (activePlanTitle) {
      return `${t.trace.executingPlanPrefix}${activePlanTitle}...`;
    }
    const lastNode = turn.nodes[turn.nodes.length - 1];
    if (lastNode?.type === 'tool_call') {
      return t.trace.runningToolsLive;
    }
    if (lastNode?.type === 'thought' || isStreamingLastMsg) {
      return t.trace.thinkingLive;
    }
    return t.trace.processingLive;
  })();

  const totalTurnMs = runEndMs
    ? Math.max(0, runEndMs - runStartMs)
    : Math.max(0, liveNowMs - runStartMs);
  const completedTime = formatShortTime(turn.run?.endedAt);
  const hasTokenTelemetry = Boolean(
    turn.run && (turn.run.inputTokens || turn.run.outputTokens || turn.run.contextUsedTokens)
  );
  const contextPct =
    turn.run?.contextUsedTokens && turn.run?.contextWindowSize
      ? Math.max(1, Math.round((turn.run.contextUsedTokens / turn.run.contextWindowSize) * 100))
      : null;

  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    return () => {
      if (speaking) stopReadAloud();
    };
  }, [speaking]);

  const handleToggleSpeak = () => {
    if (!combinedCopyText) return;
    const started = toggleReadAloud(
      turn.id,
      combinedCopyText,
      locale === 'zh' ? 'zh-CN' : 'en-US',
      () => setSpeaking(false)
    );
    setSpeaking(started);
  };

  const handleCopy = async () => {
    if (!combinedCopyText) return;
    try {
      await navigator.clipboard.writeText(combinedCopyText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Ignore clipboard errors
    }
  };

  const sameEngineMemberCount =
    task?.groupConfig?.enabled
      ? task.groupConfig.members.filter((m) => m.agentId === turn.agentId).length
      : 0;
  const activeMediaGen = isTurnRunning ? detectActiveMediaGeneration(turn.nodes) : null;

  if (isAgentGroupTurn) {
    const groupVisibleSegments = segments.filter((seg) => {
      if (seg.kind === 'trace') return false;
      if (seg.kind === 'error') {
        return !(seg.node.meta?.aborted === true || seg.node.title === 'Run Cancelled');
      }
      if (seg.kind === 'message') {
        return sanitizeGroupReactionTags(seg.node.content).length > 0;
      }
      return true;
    });
    const hasVisibleOutput =
      groupVisibleSegments.length > 0 ||
      turnModifiedFiles.length > 0 ||
      Boolean(activeMediaGen);
    // Never occupy space in the chat stream with an empty "..." placeholder while thinking;
    // thinking members are shown compactly in the bottom live presence pill until they speak
    // (or actively generate visual media like images/HTML/SVG/Excel).
    if (!hasVisibleOutput) {
      return null;
    }

    const avatarTooltip = [
      agentDisplayName,
      groupMemberHandle ? `@${groupMemberHandle}` : null,
      friendlyModel
    ]
      .filter(Boolean)
      .join(' · ');

    return (
      <div className="phasor-animate-in group flex items-start gap-3 py-1.5">
        {/* Clean Frameless Agent Brand Icon (no white box; click to @mention, hover for details) */}
        <button
          type="button"
          onClick={() => {
            if (taskIdForTurn) {
              usePhasorStore
                .getState()
                .insertTextIntoComposer(taskIdForTurn, `@${groupMemberHandle || turn.agentId} `);
            }
          }}
          title={avatarTooltip}
          className={`relative mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-transparent transition-transform hover:scale-105 active:scale-95 ${
            isTurnRunning ? 'drop-shadow-[0_0_8px_rgba(14,165,233,0.45)]' : ''
          }`}
        >
          <AgentBrandIcon agentId={turn.agentId} size={32} className="rounded-lg" />
          {isTurnRunning && (
            <span className="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full bg-sky-500 ring-2 ring-[#FAFBFD]" />
          )}
        </button>

        {/* Clean Message Column — Flat Peer-Level Layout, Zero Thinking / Step Noise */}
        <div className="min-w-0 flex-1 space-y-1.5 pt-0.5">
          {sameEngineMemberCount > 1 && (
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold text-slate-500">{agentDisplayName}</span>
            </div>
          )}

          {groupVisibleSegments.map((seg) => {
            if (seg.kind === 'message') {
              return (
                <div key={seg.node.id}>
                  <MarkdownView
                    content={sanitizeGroupReactionTags(seg.node.content)}
                    isStreaming={Boolean(streamingNodeIds[seg.node.id])}
                    onOpenFile={onOpenFile}
                    taskId={seg.node.taskId || resolvedTurnTaskId}
                  />
                </div>
              );
            }

            if (seg.kind === 'artifact') {
              const filePath =
                typeof seg.node.meta?.filePath === 'string' ? seg.node.meta.filePath : null;
              return (
                <div
                  key={seg.node.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <FileOutput className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    <span className="truncate font-medium text-emerald-900">{seg.node.title}</span>
                    {filePath && (
                      <button
                        type="button"
                        onClick={() => onOpenFile(filePath, { preferDiff: true })}
                        className="truncate font-mono text-[11px] text-emerald-700 underline decoration-emerald-300 hover:text-emerald-900"
                      >
                        {filePath}
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onTrace(seg.node.id)}
                    className="inline-flex shrink-0 items-center gap-1 rounded px-2 py-0.5 text-[10px] font-medium text-emerald-700 hover:bg-emerald-100"
                  >
                    <GitFork className="h-3 w-3" />
                    {t.chat.traceLink}
                  </button>
                </div>
              );
            }

            if (seg.kind === 'error') {
              return (
                <div
                  key={seg.node.id}
                  className="rounded-xl border border-rose-200 bg-rose-50/80 p-3 text-xs text-rose-900"
                >
                  <div className="mb-1 flex items-center justify-between gap-2 font-semibold">
                    <span className="inline-flex items-center gap-1.5">
                      <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />
                      <span>{seg.node.title}</span>
                    </span>
                    <div className="flex items-center gap-2">
                      {groupMemberId && onRetryGroupMember && (
                        <button
                          type="button"
                          disabled={Boolean(isGroupRoundActive)}
                          onClick={() =>
                            onRetryGroupMember({
                              memberId: groupMemberId,
                              failedRunId: turn.run?.id
                            })
                          }
                          title={t.botFleet.group.retryMemberTip}
                          className="inline-flex items-center gap-1 rounded-md border border-rose-200/90 bg-white px-2 py-0.5 text-[10.5px] font-semibold text-rose-700 shadow-2xs transition hover:bg-rose-100/70 disabled:opacity-50"
                        >
                          <RotateCcw className="h-2.5 w-2.5" />
                          <span>{t.botFleet.group.retryMemberBtn}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onTrace(seg.node.id)}
                        className="inline-flex items-center gap-1 text-[10px] font-medium text-rose-700 hover:underline"
                      >
                        <GitFork className="h-3 w-3" />
                        {t.chat.traceLink}
                      </button>
                    </div>
                  </div>
                  <pre className="whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-rose-800">
                    {seg.node.content}
                  </pre>
                </div>
              );
            }
            return null;
          })}

          {activeMediaGen && (
            <LatentMatrixLoader
              kind={activeMediaGen.kind}
              subtitle={activeMediaGen.subtitle}
              framed
              heightClass="h-[196px]"
              isZh={isZh}
            />
          )}

          {turnModifiedFiles.length > 0 && (
            <div className="overflow-hidden rounded-xl border border-slate-200/85 bg-white/95 shadow-2xs">
              <div className="divide-y divide-slate-100">
                {(showAllModifiedFiles ? turnModifiedFiles : turnModifiedFiles.slice(0, 4)).map(
                  (file) => {
                    const { dirPrefix, leaf } = splitDirAndLeaf(file.path);
                    return (
                      <button
                        key={file.path}
                        type="button"
                        onClick={() =>
                          onOpenFile(file.path, {
                            preferDiff: true,
                            stepDiff: file.stepDiff
                          })
                        }
                        className="group/mod flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left text-[12px] transition hover:bg-slate-50"
                      >
                        <span className="flex min-w-0 items-center gap-1.5 font-mono">
                          <FileDiff className="h-3.5 w-3.5 shrink-0 text-slate-400 group-hover/mod:text-sky-600" />
                          <span className="min-w-0 truncate">
                            {dirPrefix && <span className="text-slate-400">{dirPrefix}</span>}
                            <span className="font-medium text-slate-800 group-hover/mod:text-sky-800">
                              {leaf}
                            </span>
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-1.5 font-mono text-[11.5px] font-semibold">
                          <span className="text-emerald-600">+{file.added}</span>
                          <span className="text-rose-500">-{file.removed}</span>
                        </span>
                      </button>
                    );
                  }
                )}
              </div>
            </div>
          )}

          {/* Hover-only subtle action bar + Porcelain 3D animated reactions */}
          {!isTurnRunning && (turnReactions.length > 0 || combinedCopyText) && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <GroupReactionPills
                reactions={turnReactions}
                onToggle={(emoji) => primaryMsgNodeId && onToggleReaction?.(primaryMsgNodeId, emoji)}
              />

              <div className="flex items-center gap-1 text-[10.5px] text-slate-400 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
                {timestamp && <span className="mr-1 font-mono text-[10px]">{timestamp}</span>}
                {combinedCopyText && (
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    title={t.chat.copyTip}
                    className="rounded-md p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
                  >
                    {copied ? (
                      <Check className="h-3 w-3 text-emerald-600" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                  </button>
                )}
                {primaryMsgNodeId && combinedCopyText && onQuoteReply && (
                  <button
                    type="button"
                    onClick={() =>
                      onQuoteReply({
                        messageId: primaryMsgNodeId,
                        senderName: agentDisplayName,
                        senderHandle: groupMemberHandle ?? turn.agentId,
                        senderId: groupMemberId ?? null,
                        excerpt: combinedCopyText.replace(/\s+/g, ' ').slice(0, 200)
                      })
                    }
                    title={t.botFleet.group.quoteReply}
                    className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-sans text-[10px] font-medium text-slate-600 hover:bg-slate-200/60 hover:text-slate-900"
                  >
                    <Reply className="h-3 w-3" />
                    <span>{t.botFleet.group.quoteReply}</span>
                  </button>
                )}
                {primaryMsgNodeId &&
                  combinedCopyText &&
                  onTogglePinDecision &&
                  (() => {
                    const matchedPin = (task?.groupConfig?.pinnedDecisions ?? []).find(
                      (d) => d.sourceNodeId === primaryMsgNodeId
                    );
                    const concisePinText = combinedCopyText
                      .replace(/```[\s\S]*?```/g, ' ')
                      .replace(/[#>*_`~]/g, ' ')
                      .replace(/\s+/g, ' ')
                      .trim()
                      .slice(0, 180);
                    return (
                      <button
                        type="button"
                        onClick={() =>
                          onTogglePinDecision({
                            nodeId: primaryMsgNodeId,
                            content: concisePinText || combinedCopyText.slice(0, 180),
                            authorName: agentDisplayName,
                            existingDecisionId: matchedPin?.id ?? null
                          })
                        }
                        title={
                          matchedPin
                            ? t.botFleet.group.unpinDecision
                            : t.botFleet.group.pinDecision
                        }
                        className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-sans text-[10px] font-medium transition ${
                          matchedPin
                            ? 'bg-amber-50 text-amber-700 hover:bg-amber-100/80'
                            : 'text-slate-500 hover:bg-slate-200/60 hover:text-slate-900'
                        }`}
                      >
                        <Pin className="h-3 w-3" />
                      </button>
                    );
                  })()}
                {groupMemberId && onRetryGroupMember && (
                  <button
                    type="button"
                    disabled={Boolean(isGroupRoundActive)}
                    onClick={() =>
                      onRetryGroupMember({
                        memberId: groupMemberId,
                        failedRunId: turn.run?.id
                      })
                    }
                    title={t.botFleet.group.retryMemberTip}
                    className="rounded-md p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700 disabled:opacity-40"
                  >
                    <RotateCcw className="h-3 w-3" />
                  </button>
                )}
                {lastTraceOrMsgId && (
                  <button
                    type="button"
                    onClick={() => onTrace(lastTraceOrMsgId)}
                    title={t.chat.traceLink}
                    className="rounded-md p-1 text-slate-400 hover:bg-sky-50 hover:text-sky-600"
                  >
                    <GitFork className="h-3 w-3" />
                  </button>
                )}
                {primaryMsgNodeId && onToggleReaction && (
                  <GroupReactionQuickPicker
                    onSelect={(emoji) => onToggleReaction(primaryMsgNodeId, emoji)}
                  />
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`phasor-animate-in group space-y-2 py-1 ${
        isBanterTurn
          ? 'ml-3 rounded-2xl border border-slate-200/75 bg-slate-50/75 px-3.5 py-2.5 sm:ml-7'
          : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5 text-xs sm:gap-2">
          <span
            className={`flex h-6 w-6 shrink-0 items-center justify-center bg-transparent ${
              isTurnRunning ? 'phasor-orb-pulse rounded-lg' : ''
            }`}
          >
            <AgentBrandIcon agentId={turn.agentId} size={18} className="rounded-[4px]" />
          </span>
          <span className="max-w-[140px] truncate font-semibold text-slate-900 sm:max-w-none">
            {agentDisplayName}
          </span>
          {groupMemberHandle && (
            <span className="font-mono text-[10.5px] text-slate-400">@{groupMemberHandle}</span>
          )}
          {isBanterTurn && (
            <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/10 px-2 py-0.5 text-[10px] font-semibold text-violet-700">
              <MessageCircle className="h-2.5 w-2.5" />
              <span>{t.botFleet.group.banterBadge}</span>
            </span>
          )}
          {friendlyModel && !isBanterTurn && (
            <span className="inline-flex min-w-0 items-center gap-1 rounded-full bg-slate-100/90 px-2 py-0.5 text-[10.5px] font-medium text-slate-600">
              <ModelBrandIcon modelId={rawModel} fallbackAgentId={turn.agentId} size={11} />
              <span className="max-w-[96px] truncate sm:max-w-[180px]">{friendlyModel}</span>
            </span>
          )}
          {effortLabel && !isBanterTurn && (
            <span className="hidden text-slate-400 sm:inline">· {effortLabel}</span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {timestamp && <span className="font-mono text-[10.5px] text-slate-400">{timestamp}</span>}
          {isTurnRunning && (
            <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-sky-500 phasor-orb-pulse" />
              <span className="phasor-shimmer-text">{t.trace.runningNow}</span>
            </span>
          )}
        </div>
      </div>

      {segments.map((seg, segIdx) => {
        if (seg.kind === 'trace') {
          const prevSeg = segIdx > 0 ? segments[segIdx - 1] : null;
          const nextSeg = segIdx < segments.length - 1 ? segments[segIdx + 1] : null;
          const segStartMs =
            prevSeg && prevSeg.kind !== 'trace' ? Date.parse(prevSeg.node.createdAt) : runStartMs;
          const segEndMs = nextSeg
            ? Date.parse(
                nextSeg.kind === 'trace' ? nextSeg.nodes[0].createdAt : nextSeg.node.createdAt
              )
            : runEndMs;
          const isSegActive = isTurnRunning && segIdx === segments.length - 1;

          return (
            <ExecutionTraceView
              key={seg.id}
              taskId={resolvedTurnTaskId}
              run={turn.run}
              traceNodes={seg.nodes}
              isActive={isSegActive}
              isTurnRunning={isTurnRunning}
              segmentStartMs={segStartMs}
              segmentEndMs={segEndMs}
              activePlanTitle={isSegActive ? activePlanTitle : null}
              activeSubagents={isSegActive ? activeSubagents : undefined}
              streamingNodeIds={streamingNodeIds}
              worktreePath={worktreePath}
              onTraceNode={onTrace}
              onOpenFile={onOpenFile}
            />
          );
        }

        if (seg.kind === 'message') {
          return (
            <div key={seg.node.id} className={isBanterTurn ? 'pl-0 text-[13px]' : 'pl-0 sm:pl-8'}>
              <MarkdownView
                content={sanitizeGroupReactionTags(seg.node.content)}
                isStreaming={Boolean(streamingNodeIds[seg.node.id])}
                onOpenFile={onOpenFile}
                taskId={seg.node.taskId || resolvedTurnTaskId}
              />
            </div>
          );
        }

        if (seg.kind === 'artifact') {
          const filePath =
            typeof seg.node.meta?.filePath === 'string' ? seg.node.meta.filePath : null;
          return (
            <div
              key={seg.node.id}
              className="ml-8 flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs"
            >
              <div className="flex min-w-0 items-center gap-2">
                <FileOutput className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                <span className="truncate font-medium text-emerald-900">{seg.node.title}</span>
                {filePath && (
                  <button
                    type="button"
                    onClick={() => onOpenFile(filePath, { preferDiff: true })}
                    className="truncate font-mono text-[11px] text-emerald-700 underline decoration-emerald-300 hover:text-emerald-900"
                  >
                    {filePath}
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => onTrace(seg.node.id)}
                className="inline-flex shrink-0 items-center gap-1 rounded px-2 py-0.5 text-[10px] font-medium text-emerald-700 hover:bg-emerald-100"
              >
                <GitFork className="h-3 w-3" />
                {t.chat.traceLink}
              </button>
            </div>
          );
        }

        const rawMetaCat = seg.node.meta?.errorCategory;
        const isAbortedErr = seg.node.meta?.aborted === true;
        const errorCategory: AgentErrorCategory = isAbortedErr
          ? 'generic'
          : rawMetaCat === 'auth_expired' ||
              rawMetaCat === 'context_overflow' ||
              rawMetaCat === 'model_unavailable' ||
              rawMetaCat === 'rate_limited'
            ? rawMetaCat
            : classifyAgentError(seg.node.content);
        const recovery = t.chat.errorRecovery;
        const recoveryBadge =
          errorCategory === 'auth_expired'
            ? recovery.authExpiredTitle
            : errorCategory === 'context_overflow'
              ? recovery.contextOverflowTitle
              : errorCategory === 'model_unavailable'
                ? recovery.modelUnavailableTitle
                : errorCategory === 'rate_limited'
                  ? recovery.rateLimitedTitle
                  : null;
        const recoveryHint =
          errorCategory === 'auth_expired'
            ? recovery.authExpiredHint
            : errorCategory === 'context_overflow'
              ? recovery.contextOverflowHint
              : errorCategory === 'model_unavailable'
                ? recovery.modelUnavailableHint
                : errorCategory === 'rate_limited'
                  ? recovery.rateLimitedHint
                  : null;
        const isRecoveryBusy = recoveryBusyNodeId === seg.node.id;
        const recoveryDoneMsg = recoveryDoneByNode[seg.node.id];

        return (
          <div
            key={seg.node.id}
            className="ml-8 rounded-xl border border-rose-200 bg-rose-50/80 p-3 text-xs text-rose-900"
          >
            <div className="mb-1 flex items-center justify-between gap-2 font-semibold">
              <span className="inline-flex flex-wrap items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />
                {seg.node.title}
                {recoveryBadge && (
                  <span className="rounded-full border border-rose-200 bg-white/90 px-2 py-0.5 text-[10px] font-medium text-rose-700">
                    {recoveryBadge}
                  </span>
                )}
              </span>
              <button
                type="button"
                onClick={() => onTrace(seg.node.id)}
                className="inline-flex items-center gap-1 text-[10px] font-medium text-rose-700 hover:underline"
              >
                <GitFork className="h-3 w-3" />
                {t.chat.traceLink}
              </button>
            </div>
            <pre className="whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-rose-800">
              {seg.node.content}
            </pre>
            {recoveryHint && (
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200/80 bg-white/90 px-2.5 py-2 text-[11px] text-slate-700">
                <span className="leading-snug">{recoveryHint}</span>
                <div className="flex shrink-0 items-center gap-1.5">
                  {recoveryDoneMsg && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-1 text-[11px] font-medium text-emerald-700">
                      <Check className="h-3 w-3" />
                      {recoveryDoneMsg}
                    </span>
                  )}
                  {errorCategory === 'auth_expired' && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          const st = usePhasorStore.getState();
                          const targetAgent = st.agents.find((a) => a.id === seg.node.agentId);
                          const agentQuotas = st.quotas.filter(
                            (q) => q.agentId === seg.node.agentId
                          );
                          const activeProfile =
                            agentQuotas.find((q) => q.isDefault) ?? agentQuotas[0] ?? null;
                          const preferApiKey =
                            !targetAgent?.supportsOAuthLogin ||
                            (activeProfile?.authKind === 'api_key' &&
                              Boolean(targetAgent?.supportsApiKeyInAccounts));
                          const hintHaystack = [
                            turn.run?.model,
                            activeProfile?.planLabel,
                            activeProfile?.accountEmail,
                            activeProfile?.name
                          ]
                            .filter(Boolean)
                            .join(' ')
                            .toLowerCase();
                          const matchedOAuth = targetAgent?.oauthProviders?.find(
                            (p) =>
                              hintHaystack.includes(p.id.toLowerCase()) ||
                              (p.id.toLowerCase().includes('google') &&
                                p.id.toLowerCase().includes('ultra') &&
                                hintHaystack.includes('google ai ultra'))
                          );
                          openAuthModal({
                            agentId: seg.node.agentId,
                            profileId:
                              seg.node.agentId === 'antigravity'
                                ? null
                                : (activeProfile?.id ?? null),
                            createNewSlot: false,
                            initialMode: preferApiKey ? 'apikey' : 'oauth',
                            initialOAuthProvider: matchedOAuth?.id ?? null
                          });
                        }}
                        className="rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white transition hover:bg-slate-800"
                      >
                        {recovery.reloginBtn}
                      </button>
                      <button
                        type="button"
                        onClick={() => openSettings('accounts')}
                        className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 transition hover:bg-slate-50"
                      >
                        {recovery.openAccountsBtn}
                      </button>
                    </>
                  )}
                  {errorCategory === 'context_overflow' && taskIdForTurn && (
                    <button
                      type="button"
                      disabled={isRecoveryBusy}
                      onClick={async () => {
                        setRecoveryBusyNodeId(seg.node.id);
                        try {
                          await api.executeSlashCommand(taskIdForTurn, {
                            input: '/compact'
                          });
                        } finally {
                          setRecoveryBusyNodeId(null);
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white transition hover:bg-slate-800 disabled:opacity-60"
                    >
                      {isRecoveryBusy && <Loader2 className="h-3 w-3 animate-spin" />}
                      {isRecoveryBusy ? recovery.compactingBtn : recovery.compactBtn}
                    </button>
                  )}
                  {errorCategory === 'model_unavailable' && taskIdForTurn && (
                    <button
                      type="button"
                      disabled={isRecoveryBusy}
                      onClick={async () => {
                        setRecoveryBusyNodeId(seg.node.id);
                        try {
                          await api.updateTask(taskIdForTurn, { activeModel: null });
                          setRecoveryDoneByNode((prev) => ({
                            ...prev,
                            [seg.node.id]: recovery.modelResetDone
                          }));
                        } finally {
                          setRecoveryBusyNodeId(null);
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white transition hover:bg-slate-800 disabled:opacity-60"
                    >
                      {isRecoveryBusy && <Loader2 className="h-3 w-3 animate-spin" />}
                      {recovery.resetModelBtn}
                    </button>
                  )}
                  {errorCategory === 'rate_limited' && (
                    <button
                      type="button"
                      onClick={() => openSettings('accounts')}
                      className="rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white transition hover:bg-slate-800"
                    >
                      {recovery.openAccountsBtn}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        );
      })}

      {activeMediaGen && (
        <div className="pl-0 sm:pl-8">
          <LatentMatrixLoader
            kind={activeMediaGen.kind}
            subtitle={activeMediaGen.subtitle}
            framed
            heightClass="h-[196px]"
            isZh={isZh}
          />
        </div>
      )}

      {subagentWorkers.length > 0 && (
        <div className="pl-0 sm:pl-8">
          <LiveSubagentDeck
            taskId={turn.nodes[0]?.taskId ?? ''}
            workers={subagentWorkers}
            isTurnActive={isTurnRunning}
            worktreePath={worktreePath}
            onOpenFile={onOpenFile}
          />
        </div>
      )}

      {/* Modified Files Summary List (+added -removed, click to view inline diff in Files tab) */}
      {turnModifiedFiles.length > 0 && (
        <div className="ml-8 overflow-hidden rounded-xl border border-slate-200/85 bg-white/95 shadow-2xs">
          <div className="divide-y divide-slate-100">
            {(showAllModifiedFiles ? turnModifiedFiles : turnModifiedFiles.slice(0, 4)).map(
              (file) => {
                const { dirPrefix, leaf } = splitDirAndLeaf(file.path);
                return (
                  <button
                    key={file.path}
                    type="button"
                    onClick={() =>
                      onOpenFile(file.path, {
                        preferDiff: true,
                        stepDiff: file.stepDiff
                      })
                    }
                    title={
                      isZh
                        ? `在右侧「文件」面板中查看 ${file.path} 的红绿代码变动`
                        : `Open ${file.path} inline diff in Files panel`
                    }
                    className="group/mod flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left text-[12px] transition hover:bg-slate-50"
                  >
                    <span className="flex min-w-0 items-center gap-1.5 font-mono">
                      <FileDiff className="h-3.5 w-3.5 shrink-0 text-slate-400 group-hover/mod:text-sky-600" />
                      <span className="min-w-0 truncate">
                        {dirPrefix && <span className="text-slate-400">{dirPrefix}</span>}
                        <span className="font-medium text-slate-800 group-hover/mod:text-sky-800">
                          {leaf}
                        </span>
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5 font-mono text-[11.5px] font-semibold">
                      <span className="text-emerald-600">+{file.added}</span>
                      <span className="text-rose-500">-{file.removed}</span>
                    </span>
                  </button>
                );
              }
            )}
          </div>
          {turnModifiedFiles.length > 4 && (
            <button
              type="button"
              onClick={() => setShowAllModifiedFiles((v) => !v)}
              className="flex w-full items-center gap-1 border-t border-slate-100 bg-slate-50/60 px-3 py-1.5 text-[11px] font-medium text-slate-500 transition hover:bg-slate-100/70 hover:text-slate-800"
            >
              <span>
                {showAllModifiedFiles
                  ? isZh
                    ? '收起部分文件'
                    : 'Show fewer files'
                  : isZh
                    ? `再显示 ${turnModifiedFiles.length - 4} 个文件`
                    : `Show ${turnModifiedFiles.length - 4} more files`}
              </span>
              {showAllModifiedFiles ? (
                <ChevronRight className="h-3 w-3 rotate-[-90deg]" />
              ) : (
                <ChevronDown className="h-3 w-3" />
              )}
            </button>
          )}
        </div>
      )}

      {/* Live Bottom Activity Footer while running */}
      {isTurnRunning && (
        <div className="flex items-center gap-2 pl-8 pt-0.5 text-[11.5px] text-slate-500">
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-sky-500" />
          <span className="font-mono text-[11px] text-slate-600">
            {formatTurnDuration(totalTurnMs, locale)}
          </span>
          <span className="text-slate-300">·</span>
          <span className="truncate phasor-shimmer-text font-medium">{liveActivityLabel}</span>
        </div>
      )}

      {/* Completion Telemetry Footer */}
      {!isTurnRunning && turn.run?.status === 'completed' && (
        <div className="flex flex-wrap items-center justify-between gap-2 pl-8 pt-0.5 text-[11px] text-slate-400">
          <div className="flex flex-wrap items-center gap-1.5 font-mono">
            {completedTime && (
              <>
                <span>{completedTime}</span>
                <span className="text-slate-300">·</span>
              </>
            )}
            <span className="font-sans text-slate-500">{t.trace.turnCompleted}</span>
            <span className="text-slate-300">·</span>
            <span>{formatTurnDuration(totalTurnMs, locale)}</span>
            {hasTokenTelemetry && turn.run && (
              <>
                {typeof turn.run.inputTokens === 'number' && turn.run.inputTokens > 0 && (
                  <>
                    <span className="text-slate-300">·</span>
                    <span>↑ {formatCompactTokens(turn.run.inputTokens)}</span>
                  </>
                )}
                {typeof turn.run.outputTokens === 'number' && turn.run.outputTokens > 0 && (
                  <>
                    <span className="text-slate-300">·</span>
                    <span>↓ {formatCompactTokens(turn.run.outputTokens)}</span>
                  </>
                )}
                {contextPct !== null && (
                  <>
                    <span className="text-slate-300">·</span>
                    <span className="font-sans">
                      {t.trace.contextUsed} {contextPct}%
                    </span>
                  </>
                )}
              </>
            )}
          </div>

          <div className="flex items-center gap-1 opacity-100 sm:opacity-0 sm:transition sm:group-hover:opacity-100">
            {combinedCopyText && isBrowserTtsSupported() && (
              <button
                type="button"
                onClick={handleToggleSpeak}
                title={
                  speaking
                    ? locale === 'zh'
                      ? '停止朗读'
                      : 'Stop reading'
                    : locale === 'zh'
                      ? '语音朗读'
                      : 'Read aloud'
                }
                className={`rounded-md p-1 transition ${
                  speaking
                    ? 'bg-sky-50 text-sky-600'
                    : 'text-slate-400 hover:bg-slate-200/60 hover:text-slate-700'
                }`}
              >
                {speaking ? <VolumeX className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />}
              </button>
            )}
            {combinedCopyText && (
              <button
                type="button"
                onClick={() => void handleCopy()}
                title={t.chat.copyTip}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
              >
                {copied ? (
                  <Check className="h-3 w-3 text-emerald-600" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
              </button>
            )}
            {lastTraceOrMsgId && onForkToSubTopic && (
              <button
                type="button"
                onClick={() => onForkToSubTopic(lastTraceOrMsgId)}
                title={t.sidebar.forkToSubTopic}
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-sans text-[10px] font-medium text-violet-600 hover:bg-violet-50"
              >
                <GitFork className="h-3 w-3" />
                {t.sidebar.forkBadge}
              </button>
            )}
            {lastTraceOrMsgId && (
              <button
                type="button"
                onClick={() => onTrace(lastTraceOrMsgId)}
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-sans text-[10px] font-medium text-sky-600 hover:bg-sky-50"
              >
                <GitFork className="h-3 w-3" />
                {t.chat.traceLink}
              </button>
            )}
            {isAgentGroupTurn && primaryMsgNodeId && combinedCopyText && onQuoteReply && (
              <button
                type="button"
                onClick={() =>
                  onQuoteReply({
                    messageId: primaryMsgNodeId,
                    senderName: agentDisplayName,
                    senderHandle: groupMemberHandle ?? turn.agentId,
                    senderId: groupMemberId ?? null,
                    excerpt: combinedCopyText.replace(/\s+/g, ' ').slice(0, 200)
                  })
                }
                title={t.botFleet.group.quoteReply}
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-sans text-[10px] font-medium text-slate-600 hover:bg-slate-200/60 hover:text-slate-900"
              >
                <Reply className="h-3 w-3" />
                <span>{t.botFleet.group.quoteReply}</span>
              </button>
            )}
            {isAgentGroupTurn &&
              primaryMsgNodeId &&
              combinedCopyText &&
              onTogglePinDecision &&
              (() => {
                const matchedPin = (task?.groupConfig?.pinnedDecisions ?? []).find(
                  (d) => d.sourceNodeId === primaryMsgNodeId
                );
                const concisePinText = combinedCopyText
                  .replace(/```[\s\S]*?```/g, ' ')
                  .replace(/[#>*_`~]/g, ' ')
                  .replace(/\s+/g, ' ')
                  .trim()
                  .slice(0, 180);
                return (
                  <button
                    type="button"
                    onClick={() =>
                      onTogglePinDecision({
                        nodeId: primaryMsgNodeId,
                        content: concisePinText || combinedCopyText.slice(0, 180),
                        authorName: agentDisplayName,
                        existingDecisionId: matchedPin?.id ?? null
                      })
                    }
                    title={
                      matchedPin
                        ? t.botFleet.group.unpinDecision
                        : t.botFleet.group.pinDecision
                    }
                    className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-sans text-[10px] font-medium transition ${
                      matchedPin
                        ? 'bg-amber-50 text-amber-700 hover:bg-amber-100/80'
                        : 'text-slate-600 hover:bg-amber-50 hover:text-amber-700'
                    }`}
                  >
                    <Pin className="h-3 w-3" />
                    <span>
                      {matchedPin ? t.botFleet.group.pinnedDone : t.botFleet.group.pinDecision}
                    </span>
                  </button>
                );
              })()}
            {isAgentGroupTurn && combinedCopyText && onSpawnGroupWorktree && !isBanterTurn && (
              <button
                type="button"
                onClick={() =>
                  onSpawnGroupWorktree({
                    memberId: groupMemberId ?? undefined,
                    agentId: turn.agentId,
                    model: rawModel,
                    title: `${agentDisplayName}: ${combinedCopyText
                      .split('\n')[0]
                      .replace(/^[#*>\-\s]+/, '')
                      .slice(0, 48)}`,
                    prompt: isZh
                      ? `请基于你在群聊中的以下方案，在当前独立 Git Worktree 分支中完成代码实现并运行验证：\n\n${combinedCopyText.slice(0, 3000)}`
                      : `Implement and verify the following proposal from our group discussion in this isolated Git Worktree:\n\n${combinedCopyText.slice(0, 3000)}`,
                    sourceNodeId: primaryMsgNodeId
                  })
                }
                title={t.botFleet.group.spawnWorktreeBtn}
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-sans text-[10px] font-medium text-emerald-700 hover:bg-emerald-50"
              >
                <GitBranch className="h-3 w-3" />
                <span>{isZh ? '独立 Worktree' : 'Worktree'}</span>
              </button>
            )}
            {isAgentGroupTurn && primaryMsgNodeId && onToggleReaction && (
              <GroupReactionQuickPicker
                onSelect={(emoji) => onToggleReaction(primaryMsgNodeId, emoji)}
              />
            )}
          </div>
        </div>
      )}

      {turnReactions.length > 0 && primaryMsgNodeId && (
        <GroupReactionPills
          reactions={turnReactions}
          onToggle={(emoji) => onToggleReaction?.(primaryMsgNodeId, emoji)}
          className={isBanterTurn ? 'pt-0.5' : 'pl-8'}
        />
      )}
    </div>
  );
}

function extractCleanUserPromptText(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('[Cross-Agent Context Sync]')) {
    const reqMatch = trimmed.match(/##\s*User Request\s*\r?\n+([\s\S]*)$/i);
    if (reqMatch?.[1]?.trim()) return reqMatch[1].trim();
  }
  if (trimmed.startsWith('[Compacted Context Checkpoint]')) {
    const msgMatch = trimmed.match(/\[User Message\]\s*\r?\n+([\s\S]*)$/i);
    if (msgMatch?.[1]?.trim()) return msgMatch[1].trim();
  }
  if (trimmed.startsWith('You are taking over an active Phasor task via continuous handover.')) {
    const noteMatch = trimmed.match(/##\s*Handover Note\s*\r?\n+([\s\S]*?)(?=\r?\n+##\s|$)/i);
    if (noteMatch?.[1]?.trim()) return noteMatch[1].trim();
  }
  return trimmed;
}

function parseHandoverOrContextPrompt(node: EventNode): {
  isHandover: boolean;
  isInherited: boolean;
  isContextSync: boolean;
  isSynthesisWake: boolean;
  fromAgent: string | null;
  conciseNote: string;
  fullContext: string | null;
} {
  const raw = node.content.trim();
  const isMetaHandover = Boolean(node.meta?.isHandover);
  const isLegacyHandover = raw.startsWith(
    'You are taking over an active Phasor task via continuous handover.'
  );
  const isInheritedContext = raw.startsWith('Context inherited from parent topic');
  const isCrossAgentSync = raw.startsWith('[Cross-Agent Context Sync]');
  const isCompactedSync = raw.startsWith('[Compacted Context Checkpoint]');
  const isSynthesisWake =
    raw.startsWith('[All Delegated Workers Completed]') ||
    /^你是当前主会话的总控\s*Agent/.test(raw) ||
    raw.includes('\n### 委派 1:');

  if (isCrossAgentSync) {
    const fromMatch = raw.match(/switched to you from\s+([a-zA-Z0-9_-]+)/i);
    const reqMatch = raw.match(/##\s*User Request\s*\r?\n+([\s\S]*)$/i);
    return {
      isHandover: false,
      isInherited: false,
      isContextSync: true,
      isSynthesisWake: false,
      fromAgent:
        (typeof node.meta?.contextSyncedFromAgent === 'string' &&
          node.meta.contextSyncedFromAgent) ||
        fromMatch?.[1] ||
        null,
      conciseNote: reqMatch?.[1]?.trim() ?? '',
      fullContext: raw
    };
  }

  if (isCompactedSync) {
    const msgMatch = raw.match(/\[User Message\]\s*\r?\n+([\s\S]*)$/i);
    return {
      isHandover: false,
      isInherited: false,
      isContextSync: true,
      isSynthesisWake: false,
      fromAgent:
        typeof node.meta?.contextSyncedFromAgent === 'string'
          ? node.meta.contextSyncedFromAgent
          : null,
      conciseNote: msgMatch?.[1]?.trim() ?? '',
      fullContext: raw
    };
  }

  if (isSynthesisWake) {
    const origMatch = raw.match(/用户刚才下达了委派指令：([^\r\n]+)/);
    return {
      isHandover: false,
      isInherited: false,
      isContextSync: false,
      isSynthesisWake: true,
      fromAgent: null,
      conciseNote: origMatch?.[1]?.trim() ?? '',
      fullContext: raw
    };
  }

  if (!isMetaHandover && !isLegacyHandover && !isInheritedContext) {
    return {
      isHandover: false,
      isInherited: false,
      isContextSync: false,
      isSynthesisWake: false,
      fromAgent: null,
      conciseNote: raw,
      fullContext: null
    };
  }

  if (isLegacyHandover) {
    const noteMatch = raw.match(/##\s*Handover Note\s*\r?\n+([\s\S]*?)(?=\r?\n+##\s|$)/i);
    const extractedNote = noteMatch?.[1]?.trim() ?? '';
    return {
      isHandover: true,
      isInherited: false,
      isContextSync: false,
      isSynthesisWake: false,
      fromAgent: null,
      conciseNote: extractedNote,
      fullContext: raw
    };
  }

  if (isInheritedContext) {
    const taskMatch = raw.match(/\r?\n---\r?\n+Task:\s*\r?\n+([\s\S]*)$/i);
    const extractedTask = taskMatch?.[1]?.trim() ?? '';
    return {
      isHandover: false,
      isInherited: true,
      isContextSync: false,
      isSynthesisWake: false,
      fromAgent: null,
      conciseNote: extractedTask,
      fullContext: raw
    };
  }

  return {
    isHandover: true,
    isInherited: false,
    isContextSync: false,
    isSynthesisWake: false,
    fromAgent: null,
    conciseNote: raw,
    fullContext: null
  };
}

function formatReadableError(raw: string): string {
  const trimmed = raw.trim();
  const jsonStart = trimmed.indexOf('{');
  if (jsonStart >= 0) {
    try {
      const parsed = JSON.parse(trimmed.slice(jsonStart)) as {
        message?: string;
        error?: { message?: string };
      };
      const msg = parsed.error?.message ?? parsed.message;
      if (typeof msg === 'string' && msg.trim()) {
        return msg.trim();
      }
    } catch {
      // Keep raw text when not valid JSON
    }
  }
  return trimmed;
}

function formatSubtopicClock(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatSubtopicDuration(durationMs: number, isZh: boolean): string | null {
  if (durationMs <= 0) return null;
  if (durationMs >= 60_000) {
    const mins = Math.floor(durationMs / 60_000);
    const secs = Math.round((durationMs % 60_000) / 1000);
    return isZh ? `${mins} 分 ${secs} 秒` : `${mins}m ${secs}s`;
  }
  const secStr = (durationMs / 1000).toFixed(durationMs >= 10_000 ? 0 : 1);
  return isZh ? `${secStr} 秒` : `${secStr}s`;
}

function WorkerSpawnGroupCard({
  spawnNodes,
  reportsByWorkerTaskId,
  onOpenSubTopic,
  onOpenFile
}: {
  spawnNodes: EventNode[];
  reportsByWorkerTaskId: Record<string, EventNode>;
  onOpenSubTopic: (workerTaskId: string) => void;
  onOpenFile: (filePath: string, options?: OpenFileOptions) => void;
}) {
  const { t, locale } = useI18n();
  const isZh = locale === 'zh';
  const agents = usePhasorStore((s) => s.agents);
  const tasks = usePhasorStore((s) => s.tasks);
  const runsByTask = usePhasorStore((s) => s.runsByTask);
  const nodesByTask = usePhasorStore((s) => s.nodesByTask);
  const [expandedReports, setExpandedReports] = useState<Record<string, boolean>>({});
  const [mergingByTask, setMergingByTask] = useState<Record<string, boolean>>({});
  const [mergedByTask, setMergedByTask] = useState<Record<string, boolean>>({});
  const [mergeErrorByTask, setMergeErrorByTask] = useState<Record<string, string | null>>({});
  const [nowMs, setNowMs] = useState(() => Date.now());

  const resolvedItems = useMemo(() => {
    return spawnNodes.map((node) => {
      const meta = (node.meta ?? {}) as Record<string, unknown>;
      const workerTaskId = typeof meta.workerTaskId === 'string' ? meta.workerTaskId : null;
      const workerTitle =
        typeof meta.workerTitle === 'string' && meta.workerTitle.trim()
          ? meta.workerTitle.trim()
          : node.title.replace(/^Started worker\s+/i, '');
      const workerAgentId = (
        typeof meta.workerAgentId === 'string' && meta.workerAgentId
          ? meta.workerAgentId
          : node.agentId
      ) as AgentId;
      const workerTask = workerTaskId ? tasks.find((tk) => tk.id === workerTaskId) : undefined;
      const workerRuns = workerTaskId ? (runsByTask[workerTaskId] ?? EMPTY_RUNS) : EMPTY_RUNS;
      const latestWorkerRun = workerRuns[workerRuns.length - 1];
      const workerNodes = workerTaskId ? (nodesByTask[workerTaskId] ?? EMPTY_NODES) : EMPTY_NODES;
      const reportNode = workerTaskId ? reportsByWorkerTaskId[workerTaskId] : undefined;
      const reportMeta = (reportNode?.meta ?? {}) as Record<string, unknown>;
      const workerAgentObj = agents.find((a) => a.id === workerAgentId);
      const agentLabel = workerAgentObj?.label ?? `@${workerAgentId}`;

      const rawModel =
        (typeof reportMeta.workerModel === 'string' && reportMeta.workerModel
          ? reportMeta.workerModel
          : null) ??
        workerTask?.activeModel ??
        latestWorkerRun?.model ??
        (typeof meta.workerModel === 'string' && meta.workerModel ? meta.workerModel : null);
      const friendlyModel = rawModel
        ? (workerAgentObj?.models?.find((m) => m.id === rawModel)?.label ?? rawModel)
        : null;

      const worktreeMode =
        (typeof reportMeta.worktreeMode === 'string' ? reportMeta.worktreeMode : null) ??
        workerTask?.worktreeMode ??
        (typeof meta.worktreeMode === 'string' ? meta.worktreeMode : null);
      const isIsolated = worktreeMode === 'isolated';
      const workerBranch =
        (typeof reportMeta.workerBranch === 'string' && reportMeta.workerBranch
          ? reportMeta.workerBranch
          : null) ??
        workerTask?.branchName ??
        null;
      const changedFilesCount =
        typeof reportMeta.changedFilesCount === 'number' ? reportMeta.changedFilesCount : 0;

      const reportStatus =
        typeof reportMeta.workerStatus === 'string' ? reportMeta.workerStatus : null;
      const liveRunRunning =
        latestWorkerRun?.status === 'running' ||
        (!latestWorkerRun && !reportNode && workerTask?.status === 'running');
      const status: 'running' | 'done' | 'failed' = liveRunRunning
        ? 'running'
        : reportStatus
          ? reportStatus === 'completed'
            ? 'done'
            : 'failed'
          : latestWorkerRun?.status === 'failed' ||
              latestWorkerRun?.status === 'rate_limited' ||
              workerTask?.status === 'failed'
            ? 'failed'
            : latestWorkerRun?.status === 'completed' ||
                workerTask?.status === 'review' ||
                workerTask?.status === 'done'
              ? 'done'
              : 'running';

      const startedAtMs = Date.parse(latestWorkerRun?.startedAt ?? node.createdAt);
      const endedAtMs = latestWorkerRun?.endedAt ? Date.parse(latestWorkerRun.endedAt) : Number.NaN;
      const durationMs =
        typeof reportMeta.durationMs === 'number' && reportMeta.durationMs > 0
          ? reportMeta.durationMs
          : !Number.isNaN(startedAtMs) && !Number.isNaN(endedAtMs) && endedAtMs > startedAtMs
            ? endedAtMs - startedAtMs
            : 0;
      const stepCount =
        typeof reportMeta.stepCount === 'number' && reportMeta.stepCount > 0
          ? reportMeta.stepCount
          : workerNodes.filter((n) => n.type === 'tool_call' || n.type === 'thought').length;

      // Derive live step preview text while the worker sub-topic is running
      let liveActivityText = '';
      if (status === 'running') {
        const lastActiveNode = [...workerNodes]
          .reverse()
          .find(
            (n) =>
              n.type === 'tool_call' ||
              n.type === 'thought' ||
              n.type === 'status' ||
              n.type === 'message'
          );
        if (lastActiveNode) {
          const candidate =
            lastActiveNode.title?.trim() || lastActiveNode.content.trim().split('\n')[0] || '';
          liveActivityText = candidate.length > 96 ? `${candidate.slice(0, 96)}…` : candidate;
        }
        if (!liveActivityText) {
          const instructionFirstLine = node.content.trim().split('\n')[0] ?? '';
          liveActivityText =
            instructionFirstLine.length > 96
              ? `${instructionFirstLine.slice(0, 96)}…`
              : instructionFirstLine || t.delegationCard.subtopicExecuting;
        }
      }

      return {
        node,
        reportNode,
        workerTaskId,
        workerTitle,
        workerAgentId,
        agentLabel,
        friendlyModel,
        isIsolated,
        workerBranch,
        changedFilesCount,
        status,
        startedAtMs: Number.isNaN(startedAtMs) ? Date.now() : startedAtMs,
        durationMs,
        stepCount,
        liveActivityText,
        promptBody: node.content.trim(),
        reportText: reportNode?.content.trim() ?? ''
      };
    });
  }, [
    spawnNodes,
    tasks,
    runsByTask,
    nodesByTask,
    reportsByWorkerTaskId,
    agents,
    t.delegationCard.subtopicExecuting
  ]);

  const runningCount = resolvedItems.filter((item) => item.status === 'running').length;
  const anyRunning = runningCount > 0;

  useEffect(() => {
    if (!anyRunning) return;
    setNowMs(Date.now());
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [anyRunning]);

  if (resolvedItems.length === 0) return null;

  const summaryPillText =
    runningCount === 0
      ? `${resolvedItems.length} ${t.delegationCard.subtopicsUnit} · ${t.delegationCard.subtopicsAllDone}`
      : runningCount === resolvedItems.length
        ? `${resolvedItems.length} ${t.delegationCard.subtopicsUnit} · ${t.delegationCard.subtopicsRunningParallel}`
        : t.delegationCard.subtopicsProgress
            .replace('{running}', String(runningCount))
            .replace('{total}', String(resolvedItems.length));

  const handleOpenWorkerDiff = async (workerTaskId: string) => {
    await usePhasorStore.getState().selectTask(workerTaskId);
    usePhasorStore.getState().setInspectorTab('diff');
  };

  const handleMergeWorkerBack = async (workerTaskId: string) => {
    if (mergingByTask[workerTaskId] || mergedByTask[workerTaskId]) return;
    setMergingByTask((prev) => ({ ...prev, [workerTaskId]: true }));
    setMergeErrorByTask((prev) => ({ ...prev, [workerTaskId]: null }));
    try {
      await api.mergeSubTopicToParent(workerTaskId, { mergeGitBranch: true });
      setMergedByTask((prev) => ({ ...prev, [workerTaskId]: true }));
    } catch (err) {
      setMergeErrorByTask((prev) => ({
        ...prev,
        [workerTaskId]: err instanceof Error ? err.message : String(err)
      }));
    } finally {
      setMergingByTask((prev) => ({ ...prev, [workerTaskId]: false }));
    }
  };

  return (
    <div className="phasor-animate-in space-y-3 py-1">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-2 px-0.5 text-[11.5px]">
        <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
          <GitFork className="h-3.5 w-3.5 text-indigo-600" />
          <span>{t.delegationCard.spawnSubtopicBadge}</span>
        </span>
        <span className="rounded-full bg-slate-100/90 px-2.5 py-0.5 text-[10.5px] font-medium text-slate-600">
          {summaryPillText}
        </span>
      </div>

      {/* Top Porcelain Capsule Strip (laser border chase when running) */}
      <div className="flex flex-wrap gap-2.5">
        {resolvedItems.map((item) => {
          const liveElapsed = formatSubtopicClock(Math.max(0, nowMs - item.startedAtMs));
          const titleTip = `${item.workerTitle} · ${item.agentLabel}${item.friendlyModel ? ` (${item.friendlyModel})` : ''} · ${
            item.isIsolated ? t.delegationCard.isolatedWorktree : t.delegationCard.sharedWorkspace
          }`;
          return (
            <button
              key={`cap-${item.node.id}`}
              type="button"
              title={titleTip}
              data-status={item.status}
              onClick={() => {
                if (item.workerTaskId) onOpenSubTopic(item.workerTaskId);
              }}
              className={`phasor-subtopic-capsule-wrap text-left ${
                item.workerTaskId ? 'cursor-pointer' : 'cursor-default'
              }`}
            >
              <span className="relative z-[1] inline-flex items-center gap-2 rounded-full bg-white py-1.5 pl-2 pr-3">
                <span className="flex h-[20px] w-[20px] shrink-0 items-center justify-center rounded-md bg-slate-50 ring-1 ring-slate-200/70">
                  <AgentBrandIcon agentId={item.workerAgentId} size={13} />
                </span>
                <span className="max-w-[190px] truncate text-[12.5px] font-semibold text-slate-900">
                  {item.workerTitle}
                </span>
                <span className="hidden font-mono text-[10.5px] text-slate-400 sm:inline">
                  {item.agentLabel}
                </span>
                {item.status === 'running' ? (
                  <>
                    <span className="phasor-radar-dot" />
                    <span className="font-mono text-[11px] font-medium tabular-nums text-indigo-600">
                      {liveElapsed}
                    </span>
                  </>
                ) : item.status === 'failed' ? (
                  <>
                    <span className="h-[7px] w-[7px] shrink-0 rounded-full bg-rose-500" />
                    <span className="font-mono text-[10.5px] text-rose-600">
                      {t.delegationCard.failed}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="h-[7px] w-[7px] shrink-0 rounded-full bg-emerald-500" />
                    <span className="font-mono text-[10.5px] text-slate-500">
                      {t.delegationCard.subtopicDoneShort}
                    </span>
                  </>
                )}
              </span>
            </button>
          );
        })}
      </div>

      {/* Vertical Optical Timeline */}
      <div className="relative space-y-2.5 pl-4">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-1.5 left-[4px] top-1 w-[1.5px] overflow-hidden rounded-full bg-slate-200/90"
        >
          {anyRunning && <div className="phasor-timeline-rail-pulse" />}
        </div>

        {resolvedItems.map((item) => {
          const isRunning = item.status === 'running';
          const isFailed = item.status === 'failed';
          const isDone = item.status === 'done';
          const reportText = item.reportText;
          const isLongReport = reportText.length > 260 || reportText.split('\n').length > 5;
          const isExpanded = Boolean(expandedReports[item.node.id]);
          const formattedDuration = isRunning
            ? formatSubtopicClock(Math.max(0, nowMs - item.startedAtMs))
            : formatSubtopicDuration(item.durationMs, isZh);
          const merging = item.workerTaskId ? Boolean(mergingByTask[item.workerTaskId]) : false;
          const merged = item.workerTaskId ? Boolean(mergedByTask[item.workerTaskId]) : false;
          const mergeErr = item.workerTaskId ? mergeErrorByTask[item.workerTaskId] : null;

          return (
            <div
              key={item.node.id}
              data-node-id={item.reportNode?.id ?? item.node.id}
              className={`relative rounded-xl border px-3.5 py-3 text-xs shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-colors ${
                isRunning
                  ? 'border-indigo-200/80 bg-gradient-to-b from-white to-slate-50/45'
                  : isFailed
                    ? 'border-rose-200/85 bg-white'
                    : 'border-[#E6E9EF] bg-white'
              }`}
            >
              {/* Timeline Item Header */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <span className="flex h-[20px] w-[20px] shrink-0 items-center justify-center rounded-md bg-slate-50 ring-1 ring-slate-200/70">
                    <AgentBrandIcon agentId={item.workerAgentId} size={13} />
                  </span>
                  <span className="truncate text-[12.5px] font-semibold text-slate-900">
                    {item.workerTitle}
                  </span>
                  {item.friendlyModel && (
                    <span className="hidden truncate font-mono text-[10.5px] text-slate-400 sm:inline">
                      {item.friendlyModel}
                    </span>
                  )}
                  {formattedDuration && (
                    <span className="font-mono text-[10.5px] tabular-nums text-slate-400">
                      · {formattedDuration}
                    </span>
                  )}
                  {item.stepCount > 0 && (
                    <span className="hidden text-[10.5px] text-slate-400 md:inline">
                      · {item.stepCount} {t.trace.stepsUnit}
                    </span>
                  )}
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  {item.isIsolated && item.workerBranch && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-slate-200/90 bg-slate-50 px-2 py-0.5 font-mono text-[10px] font-medium text-slate-600">
                      <GitBranch className="h-2.5 w-2.5 text-slate-400" />
                      <span className="max-w-[140px] truncate">{item.workerBranch}</span>
                    </span>
                  )}
                  {item.changedFilesCount > 0 && (
                    <span className="inline-flex items-center rounded-full border border-slate-200/90 bg-slate-50 px-2 py-0.5 font-mono text-[10px] font-medium text-slate-600">
                      ±{item.changedFilesCount} {t.delegationCard.workerFilesChanged}
                    </span>
                  )}
                  <span
                    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10.5px] font-medium ${
                      isRunning
                        ? 'border-indigo-100 bg-indigo-50/90 text-indigo-700'
                        : isFailed
                          ? 'border-rose-200/80 bg-rose-50 text-rose-700'
                          : 'border-emerald-200/70 bg-emerald-50/75 text-emerald-700'
                    }`}
                  >
                    {isRunning
                      ? t.delegationCard.running
                      : isFailed
                        ? t.delegationCard.failed
                        : t.delegationCard.completed}
                  </span>
                  {item.workerTaskId && (
                    <button
                      type="button"
                      onClick={() => onOpenSubTopic(item.workerTaskId!)}
                      className="inline-flex items-center gap-0.5 rounded-lg border border-transparent px-2 py-0.5 text-[11px] font-medium text-slate-500 transition hover:border-indigo-200/80 hover:bg-indigo-50/80 hover:text-indigo-600"
                    >
                      <span>{t.delegationCard.enterSubtopic}</span>
                      <ArrowUpRight className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>

              {/* Body: Live Running Scan OR Porcelain Worker Report */}
              {isRunning ? (
                <div className="mt-2">
                  <div className="flex items-center justify-between gap-3 text-[12px] text-slate-500">
                    <span className="min-w-0 truncate">{item.liveActivityText}</span>
                    <span className="shrink-0 font-mono text-[10.5px] text-slate-400">
                      {item.isIsolated
                        ? t.delegationCard.isolatedWorktree
                        : t.delegationCard.sharedWorkspace}
                    </span>
                  </div>
                  <div className="phasor-scan-bar mt-2" />
                </div>
              ) : reportText ? (
                <div className="mt-2 border-t border-slate-100/90 pt-2">
                  <div className="relative">
                    <div
                      className={`text-[12.5px] leading-relaxed text-slate-700 transition-[max-height] duration-200 ${
                        isLongReport && !isExpanded
                          ? 'max-h-[168px] overflow-hidden'
                          : 'max-h-[520px] overflow-y-auto'
                      }`}
                    >
                      <MarkdownView
                        content={reportText}
                        onOpenFile={onOpenFile}
                        taskId={item.reportNode?.taskId ?? item.node.taskId}
                      />
                    </div>
                    {isLongReport && !isExpanded && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-white via-white/85 to-transparent"
                      />
                    )}
                  </div>
                  {isLongReport && (
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedReports((prev) => ({
                          ...prev,
                          [item.node.id]: !prev[item.node.id]
                        }))
                      }
                      className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 transition hover:text-indigo-600"
                    >
                      <span>
                        {isExpanded
                          ? t.delegationCard.collapseReport
                          : t.delegationCard.expandReport}
                      </span>
                      <ChevronDown
                        className={`h-3.5 w-3.5 transition-transform duration-200 ${
                          isExpanded ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                  )}
                </div>
              ) : item.promptBody ? (
                <p className="mt-2 line-clamp-2 whitespace-pre-wrap break-words border-t border-slate-100/90 pt-2 text-[12px] leading-relaxed text-slate-500">
                  {item.promptBody}
                </p>
              ) : null}

              {/* Isolated Worktree / Changed Files Action Bar */}
              {isDone && item.workerTaskId && (item.isIsolated || item.changedFilesCount > 0) && (
                <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2">
                  <button
                    type="button"
                    onClick={() => void handleOpenWorkerDiff(item.workerTaskId!)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200/90 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 shadow-2xs transition hover:border-indigo-200 hover:bg-indigo-50/50 hover:text-indigo-700"
                  >
                    <FileDiff className="h-3 w-3" />
                    <span>{t.delegationCard.workerViewDiff}</span>
                  </button>
                  {item.isIsolated && (
                    <button
                      type="button"
                      disabled={merging || merged}
                      onClick={() => void handleMergeWorkerBack(item.workerTaskId!)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium shadow-2xs transition disabled:opacity-70 ${
                        merged
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : 'border-slate-900 bg-slate-900 text-white hover:bg-slate-800'
                      }`}
                    >
                      {merging ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : merged ? (
                        <Check className="h-3 w-3" />
                      ) : (
                        <GitMerge className="h-3 w-3" />
                      )}
                      <span>
                        {merging
                          ? t.delegationCard.workerMerging
                          : merged
                            ? t.delegationCard.workerMerged
                            : t.delegationCard.workerMergeBack}
                      </span>
                    </button>
                  )}
                  {mergeErr && (
                    <span className="truncate text-[10.5px] text-rose-600" title={mergeErr}>
                      {mergeErr}
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function EventCard({
  node,
  isStreaming,
  turnIndex,
  reactions,
  onToggleReaction,
  onTrace,
  onUndo,
  onOpenFile
}: {
  node: EventNode;
  isStreaming: boolean;
  turnIndex?: number;
  reactions?: GroupMessageReaction[];
  onToggleReaction?: (nodeId: string, emoji: string) => void;
  onTrace: (id: string) => void;
  onUndo?: (nodeId: string, rawContent: string) => void;
  onOpenFile: (filePath: string, options?: OpenFileOptions) => void;
}) {
  const { t, locale } = useI18n();
  const agents = usePhasorStore((s) => s.agents);
  const chatBubbleStyle = usePhasorStore(
    (s) => s.settings.general.chatBubbleStyle ?? 'porcelain-card'
  );
  const isCollapsible =
    node.type === 'thought' || node.type === 'tool_call' || node.type === 'tool_result';
  const [expanded, setExpanded] = useState(!isCollapsible);
  const [showDetails, setShowDetails] = useState(false);
  const [reportExpanded, setReportExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const [mergingWorker, setMergingWorker] = useState(false);
  const [workerMerged, setWorkerMerged] = useState(false);
  const [workerMergeError, setWorkerMergeError] = useState<string | null>(null);
  const modelLabel =
    typeof node.meta?.model === 'string' && node.meta.model ? node.meta.model : null;
  const agentDisplayName =
    agents.find((a) => a.id === node.agentId)?.label ??
    node.title.replace(/\s+(Response|Output)$/i, '');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(node.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Ignore clipboard errors
    }
  };

  if (node.type === 'prompt') {
    const isZh = locale === 'zh';
    const parsedPrompt = parseHandoverOrContextPrompt(node);
    const timeLabel = formatShortTime(node.createdAt);

    // Compact delegation synthesis wake-up pill (never dump giant aggregated worker prompts)
    if (parsedPrompt.isSynthesisWake) {
      return (
        <div className="phasor-animate-in group flex flex-col items-start gap-1 py-0.5">
          <div className="inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-xl border border-slate-200/80 bg-slate-50/80 px-2.5 py-1 text-[11px] text-slate-600">
            <ArrowRightLeft className="h-3 w-3 shrink-0 text-sky-600" />
            <span className="font-medium text-slate-700">
              {isZh ? '已汇总委派结果，交由主会话整合' : 'Delegation results handed to coordinator'}
            </span>
            {parsedPrompt.conciseNote && (
              <span className="max-w-[260px] truncate text-slate-400">
                · {parsedPrompt.conciseNote}
              </span>
            )}
            {parsedPrompt.fullContext && (
              <button
                type="button"
                onClick={() => setShowDetails((v) => !v)}
                className="inline-flex items-center gap-0.5 rounded px-1 py-0 text-[10px] font-medium text-sky-600 hover:bg-sky-50"
              >
                {showDetails ? (isZh ? '收起' : 'Hide') : isZh ? '原文' : 'Raw'}
              </button>
            )}
          </div>
          {showDetails && parsedPrompt.fullContext && (
            <div className="max-h-52 w-full max-w-2xl overflow-y-auto whitespace-pre-wrap rounded-xl border border-slate-200/70 bg-slate-50/80 p-2.5 font-mono text-[10.5px] leading-relaxed text-slate-600">
              {parsedPrompt.fullContext}
            </div>
          )}
        </div>
      );
    }

    // Compact cross-agent context sync: show tiny sync pill + clean user message only
    if (parsedPrompt.isContextSync) {
      const fromLabel = parsedPrompt.fromAgent
        ? (agents.find((a) => a.id === parsedPrompt.fromAgent)?.label ?? parsedPrompt.fromAgent)
        : null;
      return (
        <div className="phasor-animate-in group flex flex-col items-end gap-1 py-0.5">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-slate-50/90 px-2.5 py-0.5 text-[10.5px] text-slate-500">
            <ArrowRightLeft className="h-2.5 w-2.5 text-sky-600" />
            <span>
              {fromLabel
                ? isZh
                  ? `已同步上下文 · 来自 ${fromLabel}`
                  : `Context synced from ${fromLabel}`
                : isZh
                  ? '已自动同步切换上下文'
                  : 'Context synced'}
            </span>
            {parsedPrompt.fullContext && (
              <button
                type="button"
                onClick={() => setShowDetails((v) => !v)}
                className="font-medium text-sky-600 hover:underline"
              >
                {showDetails ? (isZh ? '收起' : 'Hide') : isZh ? '详情' : 'Details'}
              </button>
            )}
          </div>
          {showDetails && parsedPrompt.fullContext && (
            <div className="max-h-48 w-full max-w-xl overflow-y-auto whitespace-pre-wrap rounded-xl border border-slate-200/70 bg-slate-50/85 p-2.5 font-mono text-[10.5px] leading-relaxed text-slate-600">
              {parsedPrompt.fullContext}
            </div>
          )}
          {parsedPrompt.conciseNote && (
            <div
              className={
                chatBubbleStyle === 'editorial-strip'
                  ? 'w-full rounded-xl rounded-l-[4px] border border-slate-200/80 border-l-[3px] border-l-sky-500 bg-white/95 px-4 py-2.5 text-[13.5px] leading-[1.6] text-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)]'
                  : chatBubbleStyle === 'editorial-quote'
                    ? 'w-full border-b border-slate-200/80 pb-2.5 pt-1 text-[14.5px] font-medium leading-snug text-slate-900'
                    : chatBubbleStyle === 'porcelain-pill'
                      ? 'max-w-[82%] rounded-[18px] rounded-br-[5px] bg-[var(--user-bubble-bg)] px-4 py-2.5 text-[13.5px] leading-[1.6] text-[var(--user-bubble-fg)] ring-[0.5px] ring-[var(--user-bubble-border)]'
                      : 'max-w-[82%] rounded-[16px] rounded-br-[5px] border border-slate-200/90 bg-[var(--surface-card)] px-4 py-2.5 text-[13.5px] leading-[1.6] text-slate-800 shadow-[0_2px_8px_rgba(31,29,26,0.045)]'
              }
            >
              <UserMessageWithAttachments content={parsedPrompt.conciseNote} />
            </div>
          )}
          <div className="flex items-center gap-1 pr-1 text-[10px] text-slate-400 opacity-0 transition group-hover:opacity-100">
            {timeLabel && <span className="font-mono">{timeLabel}</span>}
            {onUndo && (
              <button
                type="button"
                onClick={() => onUndo(node.id, parsedPrompt.conciseNote || node.content)}
                title={t.chat.undoToHere}
                className="rounded p-0.5 text-slate-400 hover:bg-amber-50 hover:text-amber-600"
              >
                <Undo2 className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>
      );
    }

    // Compact handover / inherited-context card instead of dumping raw trace walls
    if (parsedPrompt.isHandover || parsedPrompt.isInherited) {
      const summaryText =
        parsedPrompt.conciseNote ||
        (parsedPrompt.isHandover
          ? isZh
            ? '已自动附带当前任务上下文、变更文件与最近执行摘要'
            : 'Task context, changed files, and recent trace attached automatically'
          : isZh
            ? '已继承父主题上下文并开始执行'
            : 'Inherited parent topic context');

      return (
        <div className="phasor-animate-in group flex flex-col items-end gap-1 py-0.5">
          <div className="w-full max-w-xl rounded-2xl rounded-br-md border border-slate-200/85 bg-gradient-to-br from-slate-50/90 via-white to-sky-50/40 px-3.5 py-2.5 shadow-[0_1px_6px_-2px_rgba(15,23,42,0.06)]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5 text-[11.5px]">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-amber-50 text-amber-600 ring-1 ring-amber-200/70">
                  <ArrowRightLeft className="h-3 w-3" />
                </span>
                <span className="font-semibold text-slate-800">
                  {parsedPrompt.isHandover
                    ? isZh
                      ? '任务交接'
                      : 'Handover'
                    : isZh
                      ? '继承上下文'
                      : 'Inherited Context'}
                </span>
                <span className="text-slate-300">→</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 ring-1 ring-slate-200/80">
                  <AgentBrandIcon agentId={node.agentId} size={12} />
                  <span>{agentDisplayName}</span>
                </span>
                {modelLabel && (
                  <span className="truncate rounded-full bg-sky-50 px-2 py-0.5 font-mono text-[10px] text-sky-700">
                    {modelLabel}
                  </span>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1">
                {parsedPrompt.fullContext && (
                  <button
                    type="button"
                    onClick={() => setShowDetails((v) => !v)}
                    className="inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-medium text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                  >
                    {showDetails ? (
                      <ChevronDown className="h-3 w-3" />
                    ) : (
                      <ChevronRight className="h-3 w-3" />
                    )}
                    <span>
                      {showDetails ? (isZh ? '收起' : 'Hide') : isZh ? '上下文' : 'Context'}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onTrace(node.id)}
                  title={t.chat.treeLink}
                  className="rounded-md p-1 text-slate-400 opacity-0 transition hover:bg-slate-100 hover:text-sky-600 group-hover:opacity-100"
                >
                  <GitFork className="h-3 w-3" />
                </button>
              </div>
            </div>

            <p className="mt-1.5 whitespace-pre-wrap text-[12.5px] leading-relaxed text-slate-600">
              {summaryText}
            </p>

            {showDetails && parsedPrompt.fullContext && (
              <div className="mt-2 max-h-56 overflow-y-auto whitespace-pre-wrap rounded-xl border border-slate-200/70 bg-slate-50/80 p-2.5 font-mono text-[10.5px] leading-relaxed text-slate-600">
                {parsedPrompt.fullContext}
              </div>
            )}
          </div>
          {timeLabel && (
            <span className="pr-1 font-mono text-[10px] text-slate-400">{timeLabel}</span>
          )}
        </div>
      );
    }

    const hoverActions = (
      <div className="flex items-center gap-1 text-[10px] text-slate-400 opacity-0 transition group-hover:opacity-100">
        {timeLabel && <span className="font-mono">{timeLabel}</span>}
        {onUndo && (
          <button
            type="button"
            onClick={() => onUndo(node.id, node.content)}
            title={t.chat.undoToHere}
            className="rounded p-0.5 text-slate-400 hover:bg-amber-50 hover:text-amber-600"
          >
            <Undo2 className="h-3 w-3" />
          </button>
        )}
        <button
          type="button"
          onClick={() => void handleCopy()}
          title={t.chat.copyTip}
          className="rounded p-0.5 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
        >
          {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
        </button>
        <button
          type="button"
          onClick={() => onTrace(node.id)}
          title={t.chat.treeLink}
          className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 font-medium text-slate-500 hover:bg-sky-50 hover:text-sky-600"
        >
          <GitFork className="h-3 w-3" />
          <span>{t.chat.treeLink}</span>
        </button>
      </div>
    );

    const isContinueMarker =
      Boolean(node.meta?.isGroupContinueMarker) ||
      (Boolean(node.meta?.continueGroupDiscussion) &&
        (node.content.trim() === '继续聊一轮' ||
          node.content.trim() === '请各位继续深入讨论一轮，碰撞观点并收敛下一步行动建议。'));
    if (isContinueMarker) {
      return (
        <div className="phasor-animate-in flex items-center justify-center gap-2.5 py-1.5 text-[10.5px] text-slate-400">
          <span className="h-px flex-1 max-w-[96px] bg-slate-200/80" />
          <span className="inline-flex items-center gap-1 rounded-full border border-slate-200/80 bg-slate-50/90 px-2.5 py-0.5 font-medium text-slate-500">
            <MessageCircle className="h-3 w-3 text-sky-500" />
            <span>{t.botFleet.group.continueDivider}</span>
          </span>
          <span className="h-px flex-1 max-w-[96px] bg-slate-200/80" />
        </div>
      );
    }

    if (chatBubbleStyle === 'editorial-strip') {
      return (
        <div className="phasor-animate-in group py-0.5">
          <div className="rounded-xl rounded-l-[4px] border border-slate-200/80 border-l-[3px] border-l-sky-500 bg-white/95 px-4 py-2.5 text-[13.5px] leading-[1.6] text-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <UserMessageWithAttachments content={node.content} />
              </div>
              <div className="shrink-0 pt-0.5">{hoverActions}</div>
            </div>
          </div>
        </div>
      );
    }

    if (chatBubbleStyle === 'editorial-quote') {
      return (
        <div className="phasor-animate-in group border-b border-slate-200/80 pt-1 pb-2.5">
          <div className="mb-1 flex items-center justify-between gap-2 text-[10.5px]">
            <span className="font-mono font-semibold tracking-wider text-sky-600 uppercase">
              {turnIndex ? `Prompt #${turnIndex}` : 'Prompt'}
            </span>
            {hoverActions}
          </div>
          <div className="text-[14.5px] leading-snug font-medium text-slate-900">
            <UserMessageWithAttachments content={node.content} />
          </div>
        </div>
      );
    }

    const rightBubbleCls =
      chatBubbleStyle === 'porcelain-pill'
        ? 'max-w-[82%] rounded-[18px] rounded-br-[5px] bg-[var(--user-bubble-bg)] px-4 py-2.5 text-[13.5px] leading-[1.6] text-[var(--user-bubble-fg)] ring-[0.5px] ring-[var(--user-bubble-border)]'
        : 'max-w-[82%] rounded-[16px] rounded-br-[5px] border border-slate-200/90 bg-[var(--surface-card)] px-4 py-2.5 text-[13.5px] leading-[1.6] text-slate-800 shadow-[0_2px_8px_rgba(31,29,26,0.045)]';

    const rawQuote = node.meta?.replyQuote as GroupReplyQuote | null | undefined;

    return (
      <div className="phasor-animate-in group flex flex-col items-end gap-1 py-0.5">
        {rawQuote?.excerpt && (
          <div className="max-w-[78%] rounded-xl border border-slate-200/80 bg-slate-50/90 px-3 py-1.5 text-[11px] text-slate-600">
            <span className="font-semibold text-sky-700">
              {isZh ? '回复' : 'Reply'} {rawQuote.senderName}
              {rawQuote.senderHandle ? ` (@${rawQuote.senderHandle})` : ''}：
            </span>
            <span className="line-clamp-2 text-slate-500">{rawQuote.excerpt}</span>
          </div>
        )}
        <div className="flex max-w-full items-end justify-end gap-2">
          <div className="mb-1 shrink-0">{hoverActions}</div>
          <div className={rightBubbleCls}>
            <UserMessageWithAttachments content={node.content} />
          </div>
        </div>
        {reactions && reactions.length > 0 && (
          <GroupReactionPills
            reactions={reactions}
            onToggle={(emoji) => onToggleReaction?.(node.id, emoji)}
            align="right"
            className="pr-1"
          />
        )}
      </div>
    );
  }

  if (node.type === 'handover') {
    const noteText = node.content.trim();
    const isWorkerUpdate = Boolean(node.meta?.workerUpdate);
    const workerTaskId =
      typeof node.meta?.workerTaskId === 'string' ? node.meta.workerTaskId : null;
    const workerTitle =
      typeof node.meta?.workerTitle === 'string' ? node.meta.workerTitle : node.title;
    const workerStatus =
      typeof node.meta?.workerStatus === 'string' ? node.meta.workerStatus : 'completed';

    if (isWorkerUpdate) {
      const isZh = locale === 'zh';
      const worktreeMode =
        typeof node.meta?.worktreeMode === 'string' ? node.meta.worktreeMode : null;
      const workerBranch =
        typeof node.meta?.workerBranch === 'string' ? node.meta.workerBranch : null;
      const changedFilesCount =
        typeof node.meta?.changedFilesCount === 'number' ? node.meta.changedFilesCount : 0;
      const isIsolated = worktreeMode === 'isolated';

      const handleOpenWorkerDiff = async () => {
        if (workerTaskId) {
          await usePhasorStore.getState().selectTask(workerTaskId);
        }
        usePhasorStore.getState().setInspectorTab('diff');
      };

      const handleMergeWorkerBack = async () => {
        if (!workerTaskId || mergingWorker || workerMerged) return;
        setMergingWorker(true);
        setWorkerMergeError(null);
        try {
          await api.mergeSubTopicToParent(workerTaskId, { mergeGitBranch: true });
          setWorkerMerged(true);
        } catch (err) {
          setWorkerMergeError(err instanceof Error ? err.message : String(err));
        } finally {
          setMergingWorker(false);
        }
      };

      const workerModel =
        typeof node.meta?.workerModel === 'string' && node.meta.workerModel
          ? node.meta.workerModel
          : null;
      const workerDurationMs = typeof node.meta?.durationMs === 'number' ? node.meta.durationMs : 0;
      const workerStepCount = typeof node.meta?.stepCount === 'number' ? node.meta.stepCount : 0;
      const isLongReport = noteText.length > 260 || noteText.split('\n').length > 5;
      const formattedWorkerDuration =
        workerDurationMs > 0
          ? workerDurationMs >= 60_000
            ? isZh
              ? `${Math.floor(workerDurationMs / 60_000)} 分 ${Math.round((workerDurationMs % 60_000) / 1000)} 秒`
              : `${Math.floor(workerDurationMs / 60_000)}m ${Math.round((workerDurationMs % 60_000) / 1000)}s`
            : isZh
              ? `${(workerDurationMs / 1000).toFixed(workerDurationMs >= 10_000 ? 0 : 1)} 秒`
              : `${(workerDurationMs / 1000).toFixed(workerDurationMs >= 10_000 ? 0 : 1)}s`
          : null;

      return (
        <div className="phasor-animate-in rounded-xl border border-[#E6E9EF] bg-white px-3.5 py-3 text-xs shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                if (workerTaskId) void usePhasorStore.getState().selectTask(workerTaskId);
              }}
              className="group inline-flex min-w-0 items-center gap-2 text-left font-semibold text-slate-900 transition hover:text-indigo-600"
            >
              <span className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-md bg-slate-50 ring-1 ring-slate-200/70">
                <AgentBrandIcon agentId={node.agentId} size={13} />
              </span>
              <span className="truncate text-[12.5px]">
                {t.delegationCard.subtopicReportTitle} · {workerTitle}
              </span>
              {workerModel && (
                <span className="hidden truncate font-mono text-[10.5px] font-normal text-slate-400 sm:inline">
                  {workerModel}
                </span>
              )}
              {formattedWorkerDuration && (
                <span className="hidden font-mono text-[10.5px] font-normal text-slate-400 sm:inline">
                  · {formattedWorkerDuration}
                </span>
              )}
              {workerStepCount > 0 && (
                <span className="hidden text-[10.5px] font-normal text-slate-400 md:inline">
                  · {workerStepCount} {t.trace.stepsUnit}
                </span>
              )}
            </button>
            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
              {isIsolated && workerBranch && (
                <span className="inline-flex items-center gap-1 rounded-full border border-slate-200/90 bg-slate-50 px-2 py-0.5 font-mono text-[10px] font-medium text-slate-600">
                  <GitBranch className="h-2.5 w-2.5 text-slate-400" />
                  <span className="max-w-[160px] truncate">{workerBranch}</span>
                </span>
              )}
              {changedFilesCount > 0 && (
                <span className="inline-flex items-center rounded-full border border-slate-200/90 bg-slate-50 px-2 py-0.5 font-mono text-[10px] font-medium text-slate-600">
                  ±{changedFilesCount} {t.delegationCard.workerFilesChanged}
                </span>
              )}
              <span
                className={`shrink-0 rounded-full border px-2 py-0.5 text-[10.5px] font-medium ${
                  workerStatus === 'completed'
                    ? 'border-emerald-200/70 bg-emerald-50/75 text-emerald-700'
                    : 'border-rose-200/80 bg-rose-50 text-rose-700'
                }`}
              >
                {workerStatus === 'completed'
                  ? t.delegationCard.completed
                  : t.delegationCard.failed}
              </span>
              {workerTaskId && (
                <button
                  type="button"
                  onClick={() => void usePhasorStore.getState().selectTask(workerTaskId)}
                  className="inline-flex items-center gap-0.5 rounded-lg border border-transparent px-2 py-0.5 text-[11px] font-medium text-slate-500 transition hover:border-indigo-200/80 hover:bg-indigo-50/80 hover:text-indigo-600"
                >
                  <span>{t.delegationCard.enterSubtopic}</span>
                  <ArrowUpRight className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

          {noteText && (
            <div className="mt-2 border-t border-slate-100/90 pt-2">
              <div className="relative">
                <div
                  className={`text-[12.5px] leading-relaxed text-slate-700 transition-[max-height] duration-200 ${
                    isLongReport && !reportExpanded
                      ? 'max-h-[168px] overflow-hidden'
                      : 'max-h-[520px] overflow-y-auto'
                  }`}
                >
                  <MarkdownView content={noteText} onOpenFile={onOpenFile} taskId={node.taskId} />
                </div>
                {isLongReport && !reportExpanded && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-white via-white/85 to-transparent"
                  />
                )}
              </div>
              {isLongReport && (
                <button
                  type="button"
                  onClick={() => setReportExpanded((v) => !v)}
                  className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 transition hover:text-indigo-600"
                >
                  <span>
                    {reportExpanded
                      ? t.delegationCard.collapseReport
                      : t.delegationCard.expandReport}
                  </span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform duration-200 ${
                      reportExpanded ? 'rotate-180' : ''
                    }`}
                  />
                </button>
              )}
            </div>
          )}

          {workerTaskId && (isIsolated || changedFilesCount > 0) && (
            <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2">
              <button
                type="button"
                onClick={() => void handleOpenWorkerDiff()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200/90 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 shadow-2xs transition hover:border-indigo-200 hover:bg-indigo-50/50 hover:text-indigo-700"
              >
                <FileDiff className="h-3 w-3" />
                <span>{t.delegationCard.workerViewDiff}</span>
              </button>
              {isIsolated && (
                <button
                  type="button"
                  disabled={mergingWorker || workerMerged}
                  onClick={() => void handleMergeWorkerBack()}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium shadow-2xs transition disabled:opacity-70 ${
                    workerMerged
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-slate-900 bg-slate-900 text-white hover:bg-slate-800'
                  }`}
                >
                  {mergingWorker ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : workerMerged ? (
                    <Check className="h-3 w-3" />
                  ) : (
                    <GitMerge className="h-3 w-3" />
                  )}
                  <span>
                    {mergingWorker
                      ? t.delegationCard.workerMerging
                      : workerMerged
                        ? t.delegationCard.workerMerged
                        : t.delegationCard.workerMergeBack}
                  </span>
                </button>
              )}
              {workerMergeError && (
                <span className="truncate text-[10.5px] text-rose-600" title={workerMergeError}>
                  {workerMergeError}
                </span>
              )}
            </div>
          )}
        </div>
      );
    }

    if (node.meta?.compacted) {
      const isNative = Boolean(node.meta?.nativeCompacted);
      const prevTokens =
        typeof node.meta?.previousContextTokens === 'number' ? node.meta.previousContextTokens : 0;
      const nextTokens =
        typeof node.meta?.estimatedCompactTokens === 'number'
          ? node.meta.estimatedCompactTokens
          : 0;
      const isZh = locale === 'zh';
      return (
        <div
          className={`phasor-animate-in rounded-2xl border px-4 py-3 text-xs shadow-2xs ${
            isNative
              ? 'border-emerald-200/90 bg-gradient-to-br from-emerald-50/75 via-white to-sky-50/35'
              : 'border-violet-200/90 bg-gradient-to-br from-violet-50/75 via-white to-sky-50/35'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border ${
                  isNative
                    ? 'border-emerald-200 bg-emerald-100/80 text-emerald-700'
                    : 'border-violet-200 bg-violet-100/80 text-violet-700'
                }`}
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </span>
              <span
                className={`font-semibold ${isNative ? 'text-emerald-950' : 'text-violet-950'}`}
              >
                {node.title}
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  isNative
                    ? 'border border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border border-violet-200 bg-violet-50 text-violet-700'
                }`}
              >
                {isNative
                  ? isZh
                    ? '原生压缩'
                    : 'Native Compact'
                  : isZh
                    ? 'Phasor 检查点'
                    : 'Phasor Checkpoint'}
              </span>
              {nextTokens > 0 && (
                <span className="rounded-full border border-violet-200 bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-violet-700">
                  {prevTokens > 0 ? `${formatCompactTokens(prevTokens)} → ` : ''}~
                  {formatCompactTokens(nextTokens)} tokens
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowDetails((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg border bg-white px-2 py-0.5 text-[10.5px] font-medium ${
                isNative
                  ? 'border-emerald-200/80 text-emerald-700 hover:bg-emerald-50'
                  : 'border-violet-200/80 text-violet-700 hover:bg-violet-50'
              }`}
            >
              {showDetails ? (
                <>
                  <ChevronRight className="h-3 w-3" />
                  <span>{isZh ? '展开摘要' : 'Expand'}</span>
                </>
              ) : (
                <>
                  <ChevronDown className="h-3 w-3" />
                  <span>{isZh ? '收起摘要' : 'Collapse'}</span>
                </>
              )}
            </button>
          </div>
          {!showDetails && noteText && (
            <div
              className={`mt-2.5 border-t pt-2.5 text-[12.5px] text-slate-700 ${
                isNative ? 'border-emerald-100/80' : 'border-violet-100/80'
              }`}
            >
              <MarkdownView content={noteText} onOpenFile={onOpenFile} />
            </div>
          )}
        </div>
      );
    }

    return (
      <div className="phasor-animate-in group flex items-center gap-3 py-1">
        <div className="h-px flex-1 bg-slate-200/80" />
        <div className="inline-flex max-w-[80%] items-center gap-1.5 rounded-full border border-amber-200/80 bg-amber-50/75 px-3 py-1 text-[11px] text-amber-900 shadow-2xs">
          <ArrowRightLeft className="h-3 w-3 shrink-0 text-amber-600" />
          <span className="shrink-0 font-semibold">{node.title}</span>
          {noteText && (
            <>
              <span className="text-amber-300">·</span>
              <span className="truncate text-amber-800/90" title={noteText}>
                {noteText}
              </span>
            </>
          )}
          <button
            type="button"
            onClick={() => onTrace(node.id)}
            title={t.chat.treeLink}
            className="ml-0.5 shrink-0 rounded p-0.5 text-amber-600/70 opacity-0 transition hover:bg-amber-100 hover:text-amber-900 group-hover:opacity-100"
          >
            <GitFork className="h-3 w-3" />
          </button>
        </div>
        <div className="h-px flex-1 bg-slate-200/80" />
      </div>
    );
  }

  if (node.type === 'status' && node.meta?.kind === 'group_task_claimed') {
    const workerTaskId =
      typeof node.meta?.workerTaskId === 'string' ? node.meta.workerTaskId : null;
    const claimedByName =
      typeof node.meta?.claimedByName === 'string' ? node.meta.claimedByName : node.agentId;
    const claimTitle =
      typeof node.meta?.claimTitle === 'string' ? node.meta.claimTitle : node.title;
    const isZh = locale === 'zh';
    return (
      <div className="phasor-animate-in flex items-center gap-3 py-1.5">
        <div className="h-px flex-1 bg-slate-200/80" />
        <div className="inline-flex max-w-[90%] items-center gap-2 rounded-full border border-emerald-200/90 bg-emerald-50/75 px-3 py-1 text-[11px] font-medium text-emerald-900 shadow-2xs">
          <AgentBrandIcon agentId={node.agentId} size={15} className="rounded-[3px]" />
          <span className="truncate">
            {isZh
              ? `${claimedByName} 认领了任务「${claimTitle}」`
              : `${claimedByName} claimed "${claimTitle}"`}
          </span>
          {workerTaskId && (
            <button
              type="button"
              onClick={() => void usePhasorStore.getState().selectTask(workerTaskId)}
              className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200 transition hover:bg-emerald-600 hover:text-white"
            >
              <GitBranch className="h-2.5 w-2.5" />
              <span>{isZh ? '查看 Worktree' : 'Open Worktree'}</span>
            </button>
          )}
          <span className="shrink-0 font-mono text-[10px] text-emerald-600/75">
            {formatShortTime(node.createdAt)}
          </span>
        </div>
        <div className="h-px flex-1 bg-slate-200/80" />
      </div>
    );
  }

  if (
    node.type === 'status' &&
    (node.meta?.kind === 'group_members_joined' || node.meta?.kind === 'group_members_left')
  ) {
    const isJoined = node.meta?.kind === 'group_members_joined';
    const rawMembers = Array.isArray(node.meta?.members)
      ? (node.meta.members as Array<{
          id?: string;
          name?: string;
          handle?: string;
          agentId?: AgentId;
        }>)
      : [];
    const memberNames = rawMembers
      .map((m) => m.name)
      .filter((n): n is string => Boolean(n?.trim()));
    const suffix = isJoined
      ? t.botFleet.agentGroup.joinedRecordSuffix
      : t.botFleet.agentGroup.leftRecordSuffix;
    const summaryText =
      memberNames.length > 0
        ? locale === 'zh'
          ? `${memberNames.join('、')} ${suffix}`
          : `${memberNames.join(', ')} ${suffix}`
        : node.content;
    return (
      <div className="phasor-animate-in flex items-center gap-3 py-1.5">
        <div className="h-px flex-1 bg-slate-200/80" />
        <div className="inline-flex max-w-[85%] items-center gap-2 rounded-full border border-slate-200/90 bg-slate-50/90 px-3 py-1 text-[11px] font-medium text-slate-600 shadow-2xs">
          {rawMembers.length > 0 && (
            <span className="flex shrink-0 items-center gap-1">
              {rawMembers.slice(0, 5).map((m, idx) => (
                <AgentBrandIcon
                  key={m.id || `${m.agentId}-${idx}`}
                  agentId={m.agentId ?? node.agentId}
                  size={15}
                  className="rounded-[3px]"
                />
              ))}
            </span>
          )}
          <span className="truncate">{summaryText}</span>
          <span className="shrink-0 font-mono text-[10px] text-slate-400">
            {formatShortTime(node.createdAt)}
          </span>
        </div>
        <div className="h-px flex-1 bg-slate-200/80" />
      </div>
    );
  }

  if (node.type === 'status' && node.meta?.kind === 'group_new_topic') {
    const topicTitle =
      typeof node.meta?.topicTitle === 'string' && node.meta.topicTitle.trim()
        ? node.meta.topicTitle.trim()
        : null;
    return (
      <div className="phasor-animate-in flex items-center gap-3 py-2.5">
        <div className="h-px flex-1 bg-gradient-to-r from-transparent via-emerald-200/90 to-emerald-200/90" />
        <div className="inline-flex max-w-[90%] items-center gap-1.5 rounded-full border border-emerald-200/90 bg-emerald-50/80 px-3 py-1 text-[11px] font-medium text-emerald-800 shadow-2xs">
          <MessageSquarePlus className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
          <span className="truncate">
            {topicTitle
              ? locale === 'zh'
                ? `新话题：${topicTitle}`
                : `New Topic: ${topicTitle}`
              : t.botFleet.group.newTopicDivider}
          </span>
          <span className="shrink-0 font-mono text-[10px] text-emerald-600/70">
            {formatShortTime(node.createdAt)}
          </span>
        </div>
        <div className="h-px flex-1 bg-gradient-to-l from-transparent via-emerald-200/90 to-emerald-200/90" />
      </div>
    );
  }

  if (node.type === 'status' && node.meta?.sessionCleared) {
    const isZh = locale === 'zh';
    return (
      <div className="phasor-animate-in flex items-center gap-3 py-2">
        <div className="h-px flex-1 bg-slate-200/90" />
        <div className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-medium text-slate-600 shadow-2xs">
          <RotateCcw className="h-3 w-3 text-sky-600" />
          <span>{node.title}</span>
          <span className="text-slate-300">·</span>
          <span className="text-[10.5px] text-slate-400">
            {isZh ? '以下开始全新对话' : 'Fresh conversation starts below'}
          </span>
        </div>
        <div className="h-px flex-1 bg-slate-200/90" />
      </div>
    );
  }

  if (node.type === 'status' && node.meta?.slashCommand) {
    const cmdToken = String(node.meta?.slashCommand ?? '');
    return (
      <div className="phasor-animate-in rounded-2xl border border-sky-200/85 bg-gradient-to-br from-sky-50/55 via-white to-slate-50/50 px-4 py-3 text-xs shadow-2xs">
        <div className="mb-2 flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-sky-200 bg-sky-50 text-sky-600">
              <Terminal className="h-3.5 w-3.5" />
            </span>
            <span className="rounded-md bg-slate-900 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-white">
              /{cmdToken}
            </span>
            <span className="truncate font-semibold text-slate-800">{node.title}</span>
          </div>
          <span className="shrink-0 font-mono text-[10px] text-slate-400">
            {formatShortTime(node.createdAt)}
          </span>
        </div>
        <div className="text-[12.5px] text-slate-700">
          <MarkdownView content={node.content} onOpenFile={onOpenFile} taskId={node.taskId} />
        </div>
      </div>
    );
  }

  if (node.type === 'status' && node.meta?.workerStarted) {
    const workerTaskId =
      typeof node.meta?.workerTaskId === 'string' ? node.meta.workerTaskId : null;
    const workerTitle =
      typeof node.meta?.workerTitle === 'string' ? node.meta.workerTitle : node.title;
    const isZh = locale === 'zh';
    return (
      <div className="phasor-animate-in">
        <button
          type="button"
          onClick={() => {
            if (workerTaskId) void usePhasorStore.getState().selectTask(workerTaskId);
          }}
          className="inline-flex max-w-full items-center gap-2 rounded-xl border border-slate-200/90 bg-white px-3 py-1.5 text-[11.5px] font-medium text-slate-700 shadow-2xs transition hover:border-sky-300 hover:bg-sky-50/40 hover:text-sky-800"
        >
          <AgentBrandIcon agentId={node.agentId} size={13} />
          <span className="truncate">
            {isZh ? `已拉起协作 Agent：${workerTitle}` : `Started worker ${workerTitle}`}
          </span>
          <ArrowUpRight className="h-3 w-3 shrink-0 text-slate-400" />
        </button>
      </div>
    );
  }

  if (node.type === 'error') {
    const readable = formatReadableError(node.content);
    const hasRawDiff = readable !== node.content.trim();
    return (
      <div className="phasor-animate-in group rounded-2xl border border-rose-200/85 bg-gradient-to-br from-rose-50/80 via-white to-rose-50/40 px-3.5 py-2.5 text-xs shadow-2xs">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-start gap-2">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-semibold text-rose-900">{node.title}</span>
                <span className="rounded-full bg-white px-1.5 py-0 text-[10px] text-rose-600 ring-1 ring-rose-200/70">
                  {agentDisplayName}
                </span>
              </div>
              <p className="mt-1 whitespace-pre-wrap break-words text-[12.5px] leading-relaxed text-rose-800">
                {readable}
              </p>
              {hasRawDiff && (
                <button
                  type="button"
                  onClick={() => setShowDetails((v) => !v)}
                  className="mt-1 inline-flex items-center gap-0.5 text-[10px] font-medium text-rose-500 hover:text-rose-700"
                >
                  {showDetails ? (
                    <ChevronDown className="h-3 w-3" />
                  ) : (
                    <ChevronRight className="h-3 w-3" />
                  )}
                  <span>{locale === 'zh' ? '原始错误详情' : 'Raw error details'}</span>
                </button>
              )}
              {hasRawDiff && showDetails && (
                <pre className="mt-1.5 max-h-40 overflow-auto rounded-lg bg-rose-950/[0.04] p-2 font-mono text-[10px] text-rose-900">
                  {node.content}
                </pre>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleCopy()}
            title={t.chat.copyTip}
            className="rounded-md p-1 text-rose-400 opacity-0 transition hover:bg-rose-100 hover:text-rose-700 group-hover:opacity-100"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>
    );
  }

  if (node.type === 'message') {
    return (
      <div className="phasor-animate-in group py-1">
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2 text-xs">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-slate-200/80 bg-white shadow-2xs">
              <AgentBrandIcon agentId={node.agentId} size={14} />
            </span>
            <span className="font-semibold text-slate-900">{agentDisplayName}</span>
            {modelLabel && (
              <span className="rounded-md border border-sky-200/70 bg-sky-50 px-1.5 py-0.5 font-mono text-[10px] text-sky-700">
                {modelLabel}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1 opacity-0 transition group-hover:opacity-100">
            <button
              onClick={() => void handleCopy()}
              title={t.chat.copyTip}
              className="rounded-md p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </button>
            <button
              onClick={() => onTrace(node.id)}
              className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-medium text-sky-600 hover:bg-sky-50"
            >
              <GitFork className="h-3 w-3" />
              {t.chat.traceLink}
            </button>
          </div>
        </div>
        <div className="pl-8">
          <MarkdownView
            content={node.content}
            isStreaming={isStreaming}
            onOpenFile={onOpenFile}
            taskId={node.taskId}
          />
        </div>
      </div>
    );
  }

  if (node.type === 'approval') {
    const isZh = locale === 'zh';
    const statusMeta = typeof node.meta?.status === 'string' ? node.meta.status : '';
    const isApproved = statusMeta === 'approved' || /^Approved\b/i.test(node.title);
    const isRejected = statusMeta === 'rejected' || /^Rejected\b/i.test(node.title);
    const isAlways = Boolean(node.meta?.rememberAlways) || /\(Always\)/i.test(node.title);
    const cleanAction = node.title
      .replace(/^(?:Approval Required|Approved(?:\s*\(Always\))?|Rejected)\s*:\s*/i, '')
      .trim();
    const statusLabel = isApproved
      ? isAlways
        ? isZh
          ? '始终允许'
          : 'Always Allowed'
        : isZh
          ? '已允许'
          : 'Approved'
      : isRejected
        ? isZh
          ? '已拒绝'
          : 'Rejected'
        : isZh
          ? '待审批'
          : 'Approval';
    const pillTone = isApproved
      ? 'border-emerald-200/75 bg-emerald-50/45 text-emerald-800 hover:bg-emerald-50/80'
      : isRejected
        ? 'border-rose-200/75 bg-rose-50/45 text-rose-800 hover:bg-rose-50/80'
        : 'border-amber-200/80 bg-amber-50/55 text-amber-900 hover:bg-amber-50/90';

    return (
      <div className="phasor-animate-in group flex flex-col items-start gap-1 py-0.5">
        <div className="flex max-w-full items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowDetails((v) => !v)}
            title={node.content ? `${node.title}\n${node.content}` : node.title}
            className={`inline-flex max-w-full items-center gap-1.5 rounded-lg border px-2.5 py-1 text-left text-[11px] transition ${pillTone}`}
          >
            {isApproved ? (
              <Check className="h-3 w-3 shrink-0 text-emerald-600" />
            ) : (
              <ShieldAlert
                className={`h-3 w-3 shrink-0 ${isRejected ? 'text-rose-500' : 'text-amber-600'}`}
              />
            )}
            <span className="shrink-0 font-semibold">{statusLabel}</span>
            {cleanAction && (
              <>
                <span className="opacity-35">·</span>
                <span className="max-w-[360px] truncate font-mono text-[10.5px] opacity-85">
                  {cleanAction}
                </span>
              </>
            )}
            {node.content && (
              <ChevronRight
                className={`h-3 w-3 shrink-0 opacity-45 transition-transform ${
                  showDetails ? 'rotate-90' : ''
                }`}
              />
            )}
          </button>
          <button
            type="button"
            onClick={() => onTrace(node.id)}
            title={t.chat.treeLink}
            className="rounded p-1 text-slate-400 opacity-0 transition hover:bg-slate-100 hover:text-sky-600 group-hover:opacity-100"
          >
            <GitFork className="h-3 w-3" />
          </button>
        </div>
        {showDetails && node.content && (
          <div className="max-h-36 max-w-xl overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-slate-200/75 bg-slate-50/85 px-2.5 py-1.5 font-mono text-[10.5px] leading-relaxed text-slate-600">
            {node.content}
          </div>
        )}
      </div>
    );
  }

  const cardTheme =
    node.type === 'artifact'
      ? 'border-emerald-200 bg-emerald-50/60'
      : isCollapsible
        ? 'border-slate-200/80 bg-slate-50/80'
        : 'border-slate-200/90 bg-white shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)]';

  return (
    <div
      className={`phasor-animate-in group rounded-2xl border p-3.5 text-xs transition ${cardTheme}`}
    >
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => isCollapsible && setExpanded((v) => !v)}
          className={`flex min-w-0 items-center gap-2 text-left font-medium text-slate-800 ${
            isCollapsible ? 'cursor-pointer' : 'cursor-default'
          }`}
        >
          {isCollapsible &&
            (expanded ? (
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            ))}
          {node.type === 'tool_call' || node.type === 'tool_result' ? (
            <Terminal className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
          ) : node.type === 'artifact' ? (
            <FileOutput className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
          ) : (
            <AgentBrandIcon agentId={node.agentId} size={15} />
          )}
          <span className="truncate font-semibold">{node.title}</span>
          <span className="rounded-md border border-slate-200/80 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
            {node.agentId}
          </span>
          {modelLabel && (
            <span className="rounded-md border border-sky-200/70 bg-sky-50 px-1.5 py-0.5 font-mono text-[10px] text-sky-700">
              {modelLabel}
            </span>
          )}
        </button>

        <div className="flex items-center gap-1 opacity-70 transition group-hover:opacity-100">
          <button
            onClick={() => void handleCopy()}
            title={t.chat.copyTip}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            onClick={() => onTrace(node.id)}
            className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-medium text-sky-600 hover:bg-sky-50"
          >
            <GitFork className="h-3 w-3" />
            {t.chat.traceLink}
          </button>
        </div>
      </div>

      {expanded && (
        <pre className="mt-2.5 whitespace-pre-wrap break-words font-sans text-[13px] leading-relaxed text-slate-700">
          {node.content}
          {isStreaming && (
            <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse rounded-xs bg-sky-500 align-middle" />
          )}
        </pre>
      )}
    </div>
  );
}

export function SessionConversationPane({
  task,
  variant = 'full',
  showHandoverExternal,
  onCloseHandoverExternal,
  onForkToSubTopic
}: {
  task: Task;
  variant?: 'full' | 'canvas';
  showHandoverExternal?: boolean;
  onCloseHandoverExternal?: () => void;
  onForkToSubTopic?: (nodeId: string) => void;
}) {
  const {
    tasks,
    nodesByTask,
    runsByTask,
    hydratedTaskIds,
    streamingNodeIds,
    hydrateTasks,
    approvals,
    questions,
    agents,
    quotas,
    settings,
    chatFocusTarget,
    selectTask,
    openProcessTreeInInspector,
    openFileInInspector,
    insertTextIntoComposer,
    pinPreviewToCanvas,
    addCanvasWidget,
    setViewMode,
    agentGroupPresences,
    setPendingReplyQuote,
    continueAgentGroupRound,
    stopAgentGroupRound,
    spawnAgentGroupWorktree,
    toggleTaskNodeReaction
  } = usePhasorStore();
  const { t, locale } = useI18n();
  const isZh = locale === 'zh';
  const [groupWorktreeDraft, setGroupWorktreeDraft] = useState<{
    memberId?: string;
    agentId: AgentId;
    model?: string | null;
    title: string;
    prompt: string;
    sourceNodeId?: string | null;
  } | null>(null);
  const [continuingGroupRound, setContinuingGroupRound] = useState(false);

  const nodes = nodesByTask[task.id] ?? EMPTY_NODES;
  const runs = runsByTask[task.id] ?? EMPTY_RUNS;
  const delegationFollowUpRunIds = useMemo(() => {
    const ids = new Set<string>();
    for (const n of nodes) {
      if (n.type === 'prompt' && n.meta?.isDelegationFollowUp) {
        ids.add(n.runId);
      }
    }
    return ids;
  }, [nodes]);
  const activeRun = runs.find((r) => r.status === 'running' && !delegationFollowUpRunIds.has(r.id));
  const isAgentGroup = Boolean(
    task.groupConfig?.enabled && task.groupConfig.members.length > 0
  );
  const groupPresence = agentGroupPresences[task.id];
  const isGroupRoundActive = Boolean(
    isAgentGroup && ((groupPresence && groupPresence.phase !== 'idle') || activeRun)
  );
  const lastRun = runs.length > 0 ? runs[runs.length - 1] : null;
  const pendingApproval = approvals.find((a) => a.taskId === task.id);
  const pendingQuestion = questions.find((q) => q.taskId === task.id && q.status === 'pending');

  const relatedTopicIds = useMemo(() => {
    if (variant === 'canvas') return [] as string[];
    const rootId = task.parentTaskId ?? task.id;
    return [
      ...(rootId !== task.id ? [rootId] : []),
      ...tasks
        .filter((ct) => ct.parentTaskId === rootId && !ct.archived && ct.id !== task.id)
        .map((ct) => ct.id)
    ];
  }, [variant, task.id, task.parentTaskId, tasks]);
  const relatedTopicKey = relatedTopicIds.join(',');

  useEffect(() => {
    if (!relatedTopicKey) return;
    void hydrateTasks(relatedTopicKey.split(','));
  }, [relatedTopicKey, hydrateTasks]);

  const [showHandoverLocal, setShowHandoverLocal] = useState(false);
  const showHandover = showHandoverExternal ?? showHandoverLocal;
  const setShowHandover = (open: boolean) => {
    if (onCloseHandoverExternal && !open) {
      onCloseHandoverExternal();
    }
    setShowHandoverLocal(open);
  };

  const [sending, setSending] = useState(false);
  const [handoverAgent, setHandoverAgent] = useState<AgentId>(task.activeAgentId);
  const [handoverProfileId, setHandoverProfileId] = useState<string>('');
  const [handoverNote, setHandoverNote] = useState('');
  const [dismissedRunId, setDismissedRunId] = useState<string | null>(null);
  const [showErrorDetail, setShowErrorDetail] = useState(false);
  const [chatCtx, setChatCtx] = useState<ContextMenuState<
    | { kind: 'assistant'; nodeId: string; text: string; agentId: AgentId; selection: string }
    | { kind: 'single'; node: EventNode; selection: string }
  > | null>(null);

  const extractPreviewSnippet = (
    markdown: string
  ): { previewLang: 'html' | 'svg' | 'mermaid'; code: string } | null => {
    const match = markdown.match(/```(html-preview|html|svg|mermaid)\s*\r?\n([\s\S]*?)```/i);
    if (!match?.[2]?.trim()) return null;
    const rawLang = match[1].toLowerCase();
    const previewLang = rawLang === 'svg' ? 'svg' : rawLang === 'mermaid' ? 'mermaid' : 'html';
    return { previewLang, code: match[2].trim() };
  };
  const [approvalBusy, setApprovalBusy] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [selectedDelegationRunId, setSelectedDelegationRunId] = useState<string | null>(null);

  useEffect(() => {
    setSelectedDelegationRunId(null);
  }, [task.id]);

  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const isNearBottomRef = useRef(true);
  const isProgrammaticScrollRef = useRef(false);
  const programmaticRafRef = useRef<number | null>(null);
  const lastScrollTopRef = useRef(0);
  const lastScrollHeightRef = useRef(0);
  const [showScrollDown, setShowScrollDown] = useState(false);
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const [activeTurnFocusKey, setActiveTurnFocusKey] = useState<string | null>(null);
  const [restoredDraft, setRestoredDraft] = useState<{
    text: string;
    attachments: UploadedAttachment[];
    nonce: number;
  } | null>(null);
  const turnNavItemsRef = useRef<ChatTurnNavItem[]>([]);
  const chatTurnNavStyle = usePhasorStore(
    (s) => s.settings.general.chatTurnNavStyle ?? 'tick-minimap'
  );

  const lastContentLen = nodes.length > 0 ? nodes[nodes.length - 1].content.length : 0;
  const hasConversationBody = nodes.length > 0 || Boolean(activeRun);

  const pinToBottom = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    isProgrammaticScrollRef.current = true;
    el.scrollTop = el.scrollHeight;
    lastScrollTopRef.current = el.scrollTop;
    lastScrollHeightRef.current = el.scrollHeight;
    if (programmaticRafRef.current !== null) {
      window.cancelAnimationFrame(programmaticRafRef.current);
    }
    programmaticRafRef.current = window.requestAnimationFrame(() => {
      programmaticRafRef.current = null;
      isProgrammaticScrollRef.current = false;
      const cur = scrollRef.current;
      if (cur) {
        lastScrollTopRef.current = cur.scrollTop;
        lastScrollHeightRef.current = cur.scrollHeight;
      }
    });
  }, []);

  useEffect(() => {
    return () => {
      if (programmaticRafRef.current !== null) {
        window.cancelAnimationFrame(programmaticRafRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setShowErrorDetail(false);
  }, [lastRun?.id]);

  // Reset scroll pin whenever opening or switching to a session (unless jumping to a specific node)
  useLayoutEffect(() => {
    if (chatFocusTarget && chatFocusTarget.taskId === task.id) return;
    isNearBottomRef.current = true;
    setShowScrollDown(false);
    pinToBottom();
    const rafId = window.requestAnimationFrame(() => {
      if (isNearBottomRef.current) {
        pinToBottom();
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [task.id, pinToBottom]);

  // Use container scrollTop instead of scrollIntoView so outer React Flow transforms never shift
  useLayoutEffect(() => {
    if (!isNearBottomRef.current) return;
    pinToBottom();
  }, [nodes.length, lastContentLen, activeRun?.id, task.id, pinToBottom]);

  // Keep pinned to latest message while async Markdown/Mermaid/images/tables finish laying out
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const containerEl = scrollRef.current;
    const bodyEl = contentRef.current;
    if (!containerEl && !bodyEl) return;
    const observer = new ResizeObserver(() => {
      if (!isNearBottomRef.current) return;
      pinToBottom();
    });
    if (bodyEl) observer.observe(bodyEl);
    if (containerEl) observer.observe(containerEl);
    return () => observer.disconnect();
  }, [task.id, hasConversationBody, pinToBottom]);

  // Smoothly locate target node/run when triggered from Process Tree
  useEffect(() => {
    if (!chatFocusTarget || chatFocusTarget.taskId !== task.id) return;
    const container = scrollRef.current;
    if (!container) return;

    const timer = window.setTimeout(() => {
      const targetEl =
        (chatFocusTarget.nodeId
          ? container.querySelector<HTMLElement>(`[data-node-id="${chatFocusTarget.nodeId}"]`)
          : null) ??
        (chatFocusTarget.runId
          ? container.querySelector<HTMLElement>(`[data-run-id="${chatFocusTarget.runId}"]`)
          : null);
      if (!targetEl) return;
      const containerRect = container.getBoundingClientRect();
      const targetRect = targetEl.getBoundingClientRect();
      const targetTop = targetRect.top - containerRect.top + container.scrollTop - 24;
      isNearBottomRef.current = false;
      container.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
      const key =
        targetEl.dataset.focusKey ?? chatFocusTarget.nodeId ?? chatFocusTarget.runId ?? null;
      if (key) {
        setFocusedKey(key);
        window.setTimeout(() => setFocusedKey((cur) => (cur === key ? null : cur)), 2400);
      }
    }, 60);

    return () => window.clearTimeout(timer);
  }, [chatFocusTarget, task.id]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    if (isProgrammaticScrollRef.current) {
      lastScrollTopRef.current = el.scrollTop;
      lastScrollHeightRef.current = el.scrollHeight;
      return;
    }
    const prevTop = lastScrollTopRef.current;
    const prevHeight = lastScrollHeightRef.current;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    // Content grew while pinned to bottom without user scrolling up -> stay pinned
    if (
      isNearBottomRef.current &&
      !near &&
      el.scrollHeight > prevHeight &&
      el.scrollTop >= prevTop - 2
    ) {
      pinToBottom();
      return;
    }
    lastScrollTopRef.current = el.scrollTop;
    lastScrollHeightRef.current = el.scrollHeight;
    isNearBottomRef.current = near;
    setShowScrollDown(!near && nodes.length > 0);

    // Sync active turn highlight for the side quick-jump navigator
    const navItems = turnNavItemsRef.current;
    if (variant !== 'canvas' && chatTurnNavStyle !== 'off' && navItems.length >= 2) {
      const box = el.getBoundingClientRect();
      const anchorY = box.top + box.height * 0.35;
      let closestKey = navItems[0].focusKey;
      let bestDist = Infinity;
      for (const turn of navItems) {
        const nodeEl = el.querySelector<HTMLElement>(`[data-focus-key="${turn.focusKey}"]`);
        if (!nodeEl) continue;
        const r = nodeEl.getBoundingClientRect();
        const dist = Math.abs(r.top - anchorY);
        if (dist < bestDist) {
          bestDist = dist;
          closestKey = turn.focusKey;
        }
      }
      setActiveTurnFocusKey((prev) => (prev === closestKey ? prev : closestKey));
    }
  };

  const handleUndoToNode = useCallback(
    async (nodeId: string, displayContent: string) => {
      try {
        const res = await api.undoTaskToNode(task.id, nodeId);
        usePhasorStore.setState((state) => ({
          tasks: state.tasks.map((tk) => (tk.id === task.id ? res.task : tk)),
          nodesByTask: { ...state.nodesByTask, [task.id]: res.nodes },
          runsByTask: { ...state.runsByTask, [task.id]: res.runs }
        }));
        const parsed = parsePromptWithAttachments(displayContent || res.restoredContent);
        setRestoredDraft({
          text: parsed.text,
          attachments: parsed.attachments,
          nonce: Date.now()
        });
      } catch {
        // Ignore if node already removed or daemon busy
      }
    },
    [task.id]
  );

  const jumpToTurn = useCallback((focusKey: string) => {
    const container = scrollRef.current;
    if (!container) return;
    const targetEl = container.querySelector<HTMLElement>(`[data-focus-key="${focusKey}"]`);
    if (!targetEl) return;
    const containerRect = container.getBoundingClientRect();
    const targetRect = targetEl.getBoundingClientRect();
    const targetTop = targetRect.top - containerRect.top + container.scrollTop - 24;
    isNearBottomRef.current = false;
    isProgrammaticScrollRef.current = false;
    container.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
    setActiveTurnFocusKey(focusKey);
    setFocusedKey(focusKey);
    window.setTimeout(() => setFocusedKey((cur) => (cur === focusKey ? null : cur)), 1800);
  }, []);

  const scrollToBottom = () => {
    isNearBottomRef.current = true;
    setShowScrollDown(false);
    pinToBottom();
  };

  const handleHandover = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    try {
      await api.handoverTask(task.id, {
        targetAgentId: handoverAgent,
        targetProfileId: handoverProfileId || null,
        note: handoverNote.trim() || t.chat.handoverDefaultNote
      });
      setShowHandover(false);
    } finally {
      setSending(false);
    }
  };

  const handleRetryFailed = async () => {
    if (!lastRun || retrying) return;
    setRetrying(true);
    try {
      const originalPromptNode = nodes.find((n) => n.runId === lastRun.id && n.type === 'prompt');
      const cleanPrompt = extractCleanUserPromptText(originalPromptNode?.content ?? lastRun.prompt);
      await api.startRun(task.id, {
        prompt: cleanPrompt,
        profileId: task.activeProfileId ?? lastRun.profileId ?? null,
        model: task.activeModel ?? lastRun.model ?? null,
        executionMode: task.executionMode ?? 'full-auto',
        reasoningEffort: task.reasoningEffort ?? 'medium'
      });
    } finally {
      setRetrying(false);
    }
  };

  const handleResolveApproval = async (decision: 'allow_once' | 'allow_always' | 'reject') => {
    if (!pendingApproval || approvalBusy) return;
    setApprovalBusy(true);
    try {
      await api.resolveApproval(pendingApproval.id, { decision });
    } finally {
      setApprovalBusy(false);
    }
  };

  const handleTrace = (id: string) => {
    void selectTask(task.id).then(() => {
      openProcessTreeInInspector(id);
    });
  };

  const targetProfiles = quotas.filter((q) => q.agentId === handoverAgent);
  const targetProviders = (settings.providers ?? []).filter(
    (p) =>
      p.enabled &&
      (p.hasApiKey || Boolean(p.apiKey)) &&
      p.targetAgents.includes(handoverAgent) &&
      Boolean(resolveProviderEndpointForAgent(p, handoverAgent))
  );
  const runsById = new Map(runs.map((r) => [r.id, r]));
  const displayItems = buildChatDisplayItems(nodes, runsById, activeRun, isAgentGroup);
  const { turnNavItems, turnIndexByNodeId } = (() => {
    const items: ChatTurnNavItem[] = [];
    const idxMap = new Map<string, number>();
    for (let i = 0; i < displayItems.length; i += 1) {
      const item = displayItems[i];
      if (item.kind !== 'single' || item.node.type !== 'prompt') continue;
      const parsed = parseHandoverOrContextPrompt(item.node);
      if (parsed.isSynthesisWake) continue;
      const rawPrompt = (parsed.isContextSync ? parsed.conciseNote : item.node.content).trim();
      if (!rawPrompt) continue;
      const cleanPrompt = rawPrompt
        .replace(/\[Attached\s+(?:image|file):[^\]]+\]/gi, '[附件]')
        .replace(/\s+/g, ' ')
        .trim();
      let replyPreview = '';
      let replyAgentId: string | undefined = item.node.agentId;
      for (let j = i + 1; j < displayItems.length; j += 1) {
        const next = displayItems[j];
        if (next.kind === 'single' && next.node.type === 'prompt') break;
        if (next.kind === 'assistant_turn') {
          replyAgentId = next.agentId;
          const msg = next.nodes.find((n) => n.type === 'message' && n.content.trim());
          if (msg) {
            replyPreview = msg.content
              .replace(/```[\s\S]*?```/g, '[代码块]')
              .replace(/[#>*_`]/g, '')
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, 140);
            break;
          }
        }
      }
      const turnIdx = items.length + 1;
      idxMap.set(item.node.id, turnIdx);
      items.push({
        index: turnIdx,
        focusKey: item.node.id,
        prompt: cleanPrompt.slice(0, 120),
        replyPreview,
        agentId: replyAgentId,
        timeLabel: formatShortTime(item.node.createdAt)
      });
    }
    return { turnNavItems: items, turnIndexByNodeId: idxMap };
  })();
  turnNavItemsRef.current = turnNavItems;
  const selectedDelegationMatch = selectedDelegationRunId
    ? (() => {
        for (const item of displayItems) {
          if (item.kind !== 'delegation_group') continue;
          const found = item.entries.find((entry) => entry.runId === selectedDelegationRunId);
          if (found) return { entry: found, delegationMode: item.delegationMode };
        }
        return null;
      })()
    : null;
  const selectedDelegationItem: DelegationRunEntry | null = selectedDelegationMatch?.entry ?? null;
  const isCanvas = variant === 'canvas';

  return (
    <div className="flex min-h-0 flex-1 overflow-hidden">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {/* Collapsible Handover Panel */}
        <SmoothCollapse open={showHandover}>
          <form
            onSubmit={handleHandover}
            className={`nodrag nowheel grid grid-cols-1 gap-2.5 border-b border-amber-200/80 bg-amber-50/60 text-xs ${
              isCanvas ? 'px-3.5 py-2.5' : 'px-3 py-3 sm:px-5 sm:py-3.5 md:grid-cols-3'
            }`}
          >
            <div>
              <label className="mb-1 block font-medium text-slate-600">{t.chat.targetAgent}</label>
              <select
                value={handoverAgent}
                onChange={(e) => {
                  setHandoverAgent(e.target.value as AgentId);
                  setHandoverProfileId('');
                }}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-800 outline-none focus:border-sky-400"
              >
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label} {a.available ? '' : t.chat.cliMissing}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-600">
                {t.chat.targetProfile}
              </label>
              <select
                value={handoverProfileId}
                onChange={(e) => setHandoverProfileId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-800 outline-none focus:border-sky-400"
              >
                <option value="">{t.chat.defaultProfile}</option>
                {targetProfiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.quotaUsedPercent}
                    {t.chat.usedSuffix})
                  </option>
                ))}
                {targetProviders.map((prov) => (
                  <option key={`prov-${prov.id}`} value={`provider:${prov.id}`}>
                    ☁ {prov.name} ({prov.defaultModelId || prov.models[0]?.id || prov.protocol})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-600">{t.chat.handoverNote}</label>
              <div className="flex gap-1.5">
                <input
                  value={handoverNote}
                  onChange={(e) => setHandoverNote(e.target.value)}
                  placeholder={t.chat.handoverDefaultNote}
                  className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-800 outline-none focus:border-sky-400"
                />
                <button
                  type="submit"
                  disabled={sending}
                  className="rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white hover:bg-slate-800"
                >
                  {t.chat.goBtn}
                </button>
              </div>
            </div>
          </form>
        </SmoothCollapse>

        {/* Dispatched / Sub-Topic Agents Live Panel */}
        {(() => {
          const coordinatorTask =
            !isCanvas && task.parentTaskId
              ? (tasks.find((t) => t.id === task.parentTaskId && !t.archived) ?? null)
              : null;
          const rootId = coordinatorTask?.id ?? task.id;
          const childTasks = tasks.filter((ct) => ct.parentTaskId === rootId && !ct.archived);
          return (
            <DispatchedAgentsBanner
              coordinatorTask={coordinatorTask}
              currentTaskId={task.id}
              childTasks={childTasks}
              runsByTask={runsByTask}
              nodesByTask={nodesByTask}
              hydratedTaskIds={hydratedTaskIds}
              onSelectTask={(id) => {
                if (id === task.id) return;
                void hydrateTasks([id]);
                void selectTask(id);
              }}
            />
          );
        })()}

        {/* Scrollable Conversation Viewport */}
        <div className="relative flex min-h-0 flex-1 flex-col">
          {!isCanvas && (
            <ChatTurnNavigator
              items={turnNavItems}
              activeFocusKey={activeTurnFocusKey}
              style={chatTurnNavStyle}
              onJump={jumpToTurn}
              isZh={isZh}
            />
          )}
          <div
            ref={scrollRef}
            onScroll={handleScroll}
            onWheel={(e) => {
              if (!e.ctrlKey && !e.metaKey && e.deltaY < 0) {
                isProgrammaticScrollRef.current = false;
              }
            }}
            className={`nowheel nodrag flex-1 overflow-y-auto ${
              isCanvas
                ? 'space-y-3 px-4 py-3.5'
                : chatTurnNavStyle !== 'off' && turnNavItems.length >= 2
                  ? 'space-y-3 px-3 py-3.5 sm:py-5 sm:pr-6 sm:pl-14'
                  : 'space-y-3 px-3 py-3.5 sm:px-6 sm:py-5'
            }`}
          >
            {nodes.length === 0 && !activeRun ? (
              isCanvas ? (
                <div className="flex h-full min-h-[140px] flex-col items-center justify-center px-4 text-center text-xs text-slate-400">
                  <span className="mb-2 flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
                    <Bot className="h-4 w-4" />
                  </span>
                  <p className="font-medium text-slate-700">{t.chat.workspaceReady}</p>
                  <p className="mt-1 max-w-full truncate font-mono text-[10px] text-slate-400">
                    {task.worktreePath}
                  </p>
                </div>
              ) : (
                <div className="phasor-card mx-auto mt-10 max-w-lg rounded-2xl p-6 text-center text-xs text-slate-500">
                  <span className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-50 text-sky-600">
                    <Bot className="h-5 w-5" />
                  </span>
                  <p className="text-sm font-semibold text-slate-900">{t.chat.workspaceReady}</p>
                  <p className="mt-1 font-mono text-[11px] text-slate-400">{task.worktreePath}</p>
                  <p className="mt-3 leading-relaxed text-slate-600">
                    {t.chat.composerHintPrefix}{' '}
                    <code className="rounded bg-slate-100 px-1.5 py-0.5 text-violet-700">
                      @claude
                    </code>
                    、
                    <code className="rounded bg-slate-100 px-1.5 py-0.5 text-violet-700">
                      @codex
                    </code>
                    、
                    <code className="rounded bg-slate-100 px-1.5 py-0.5 text-violet-700">@pi</code>
                    、
                    <code className="rounded bg-slate-100 px-1.5 py-0.5 text-violet-700">
                      @simulator
                    </code>{' '}
                    {t.chat.composerHintSuffix}
                  </p>
                </div>
              )
            ) : (
              <div
                ref={contentRef}
                className={isCanvas ? 'space-y-3.5' : 'mx-auto max-w-3xl space-y-4'}
              >
                {displayItems.map((item, itemIdx) =>
                  item.kind === 'delegation_group' ? (
                    <div
                      key={item.id}
                      data-focus-key={item.id}
                      className={`transition-all duration-300 ${
                        !item.entries.some((e) => e.run?.status === 'running') &&
                        focusedKey !== item.id
                          ? 'phasor-turn-cull '
                          : ''
                      }${
                        focusedKey === item.id
                          ? 'rounded-2xl ring-2 ring-sky-400/80 ring-offset-2'
                          : ''
                      }`}
                    >
                      <DelegationGroupCard
                        entries={item.entries}
                        delegationMode={item.delegationMode}
                        mainAgentId={task.activeAgentId}
                        mainModel={task.activeModel ?? null}
                        selectedRunId={selectedDelegationRunId}
                        onOpenDetail={(runId) =>
                          setSelectedDelegationRunId((prev) => (prev === runId ? null : runId))
                        }
                        onTrace={handleTrace}
                      />
                    </div>
                  ) : item.kind === 'worker_spawn_group' ? (
                    <div
                      key={item.id}
                      data-focus-key={item.id}
                      className={`transition-all duration-300 ${
                        focusedKey !== item.id ? 'phasor-turn-cull ' : ''
                      }${
                        focusedKey === item.id
                          ? 'rounded-2xl ring-2 ring-sky-400/80 ring-offset-2'
                          : ''
                      }`}
                    >
                      <WorkerSpawnGroupCard
                        spawnNodes={item.nodes}
                        reportsByWorkerTaskId={item.reportsByWorkerTaskId}
                        onOpenSubTopic={(workerTaskId) => void selectTask(workerTaskId)}
                        onOpenFile={(filePath, opts) =>
                          void openFileInInspector(task.id, filePath, opts)
                        }
                      />
                    </div>
                  ) : item.kind === 'delegation_result_group' ? (
                    <div
                      key={item.id}
                      data-focus-key={item.id}
                      className={`transition-all duration-300 ${
                        focusedKey !== item.id ? 'phasor-turn-cull ' : ''
                      }${
                        focusedKey === item.id
                          ? 'rounded-2xl ring-2 ring-sky-400/80 ring-offset-2'
                          : ''
                      }`}
                    >
                      <DelegationResultGroupCard
                        taskId={task.id}
                        resultNodes={item.nodes}
                        onOpenDetail={(runId) => setSelectedDelegationRunId(runId)}
                        onOpenFile={(filePath, opts) =>
                          void openFileInInspector(task.id, filePath, opts)
                        }
                      />
                    </div>
                  ) : item.kind === 'assistant_turn' ? (
                    (() => {
                      const hasSubsequentPrompt = displayItems
                        .slice(itemIdx + 1)
                        .some((next) => next.kind === 'single' && next.node.type === 'prompt');
                      const isFinishedTurn = item.run?.status !== 'running';
                      const turnQuestions =
                        !activeRun && !pendingQuestion && isFinishedTurn && !hasSubsequentPrompt
                          ? extractTurnQuestions(item.nodes)
                          : [];
                      return (
                        <div
                          key={item.id}
                          data-run-id={item.runId}
                          data-focus-key={item.id}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            const msgNodes = item.nodes.filter(
                              (n) => n.type === 'message' && n.content.trim()
                            );
                            const fullText = msgNodes.map((n) => n.content).join('\n\n');
                            const lastId =
                              msgNodes[msgNodes.length - 1]?.id ??
                              item.nodes[item.nodes.length - 1]?.id ??
                              '';
                            const selection = window.getSelection()?.toString().trim() ?? '';
                            setChatCtx({
                              x: e.clientX,
                              y: e.clientY,
                              data: {
                                kind: 'assistant',
                                nodeId: lastId,
                                text: fullText,
                                agentId: item.agentId,
                                selection
                              }
                            });
                          }}
                          className={`group/dragmsg relative space-y-2.5 transition-all duration-300 ${
                            isFinishedTurn && turnQuestions.length === 0 && focusedKey !== item.id
                              ? 'phasor-turn-cull '
                              : ''
                          }${
                            focusedKey === item.id
                              ? 'rounded-2xl ring-2 ring-sky-400/80 ring-offset-2'
                              : ''
                          }`}
                        >
                          {isCanvas && (
                            <div
                              draggable
                              onDragStart={(e) => {
                                const sel = window.getSelection()?.toString().trim() ?? '';
                                const msgNodes = item.nodes.filter(
                                  (n) => n.type === 'message' && n.content.trim()
                                );
                                const raw =
                                  sel ||
                                  msgNodes
                                    .map((n) => n.content)
                                    .join('\n\n')
                                    .slice(0, 3000);
                                if (!raw) return;
                                const payload = `[${task.title} · @${item.agentId}]\n${raw}\n\n`;
                                e.dataTransfer.setData('application/phasor-message-text', payload);
                                e.dataTransfer.effectAllowed = 'copy';
                              }}
                              title={
                                isZh
                                  ? '拖拽到另一画布窗口传递上下文'
                                  : 'Drag onto another Canvas window to pass context'
                              }
                              className="absolute top-1 right-1 z-10 inline-flex cursor-grab items-center gap-0.5 rounded-md border border-slate-200/80 bg-white/90 px-1.5 py-0.5 text-[10px] font-medium text-slate-400 opacity-0 shadow-2xs transition group-hover/dragmsg:opacity-100 hover:border-sky-300 hover:text-sky-600 active:cursor-grabbing"
                            >
                              <GripVertical className="h-3 w-3" />
                              <span>{isZh ? '拖给他窗' : 'Drag'}</span>
                            </div>
                          )}
                          <AssistantTurnCard
                            turn={item}
                            task={task}
                            taskId={task.id}
                            worktreePath={task.worktreePath}
                            streamingNodeIds={streamingNodeIds}
                            onTrace={handleTrace}
                            onOpenFile={(filePath, opts) =>
                              void openFileInInspector(task.id, filePath, opts)
                            }
                            onForkToSubTopic={onForkToSubTopic}
                            onQuoteReply={(quote) => {
                              setPendingReplyQuote(task.id, quote);
                            }}
                            onToggleReaction={(nodeId, emoji) => {
                              void toggleTaskNodeReaction(task.id, nodeId, emoji);
                            }}
                            onTogglePinDecision={({
                              nodeId,
                              content,
                              authorName,
                              existingDecisionId
                            }) => {
                              if (existingDecisionId) {
                                void api.unpinAgentGroupDecision(task.id, existingDecisionId);
                              } else {
                                void api.pinAgentGroupDecision(task.id, {
                                  content,
                                  sourceNodeId: nodeId,
                                  authorName
                                });
                              }
                            }}
                            onRetryGroupMember={({ memberId, failedRunId }) => {
                              void api.retryAgentGroupMember(task.id, memberId, { failedRunId });
                            }}
                            isGroupRoundActive={isGroupRoundActive}
                            onSpawnGroupWorktree={(payload) => {
                              setGroupWorktreeDraft(payload);
                            }}
                          />
                          {turnQuestions.length > 0 && (
                            <div className="pl-0 sm:pl-8">
                              <AskUserQuestionCard
                                key={`turn-q-${item.id}`}
                                questions={turnQuestions}
                                isZh={isZh}
                                onSubmit={async (answers) => {
                                  const reply = formatUserQuestionReply(
                                    turnQuestions,
                                    answers,
                                    isZh
                                  );
                                  await api.startRun(task.id, {
                                    prompt: reply,
                                    profileId: task.activeProfileId ?? null,
                                    model: task.activeModel ?? null,
                                    executionMode: task.executionMode ?? 'full-auto',
                                    reasoningEffort: task.reasoningEffort ?? 'medium'
                                  });
                                }}
                              />
                            </div>
                          )}
                        </div>
                      );
                    })()
                  ) : (
                    <div
                      key={item.node.id}
                      data-node-id={item.node.id}
                      data-run-id={item.node.runId}
                      data-focus-key={item.node.id}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        const selection = window.getSelection()?.toString().trim() ?? '';
                        setChatCtx({
                          x: e.clientX,
                          y: e.clientY,
                          data: { kind: 'single', node: item.node, selection }
                        });
                      }}
                      className={`group/dragmsg relative transition-all duration-300 ${
                        focusedKey === item.node.id
                          ? 'rounded-2xl ring-2 ring-sky-400/80 ring-offset-2'
                          : ''
                      }`}
                    >
                      {isCanvas && item.node.content.trim() && (
                        <div
                          draggable
                          onDragStart={(e) => {
                            const sel = window.getSelection()?.toString().trim() ?? '';
                            const raw = sel || item.node.content.slice(0, 3000);
                            const payload = `[${task.title}]\n${raw}\n\n`;
                            e.dataTransfer.setData('application/phasor-message-text', payload);
                            e.dataTransfer.effectAllowed = 'copy';
                          }}
                          title={
                            isZh
                              ? '拖拽到另一画布窗口传递上下文'
                              : 'Drag onto another Canvas window'
                          }
                          className="absolute top-1 right-1 z-10 inline-flex cursor-grab items-center gap-0.5 rounded-md border border-slate-200/80 bg-white/90 px-1.5 py-0.5 text-[10px] font-medium text-slate-400 opacity-0 shadow-2xs transition group-hover/dragmsg:opacity-100 hover:border-sky-300 hover:text-sky-600 active:cursor-grabbing"
                        >
                          <GripVertical className="h-3 w-3" />
                          <span>{isZh ? '拖给他窗' : 'Drag'}</span>
                        </div>
                      )}
                      <EventCard
                        node={item.node}
                        isStreaming={Boolean(streamingNodeIds[item.node.id])}
                        turnIndex={turnIndexByNodeId.get(item.node.id)}
                        reactions={task.nodeReactions?.[item.node.id]}
                        onToggleReaction={(nodeId, emoji) => {
                          void toggleTaskNodeReaction(task.id, nodeId, emoji);
                        }}
                        onTrace={handleTrace}
                        onUndo={(nodeId, rawContent) => void handleUndoToNode(nodeId, rawContent)}
                        onOpenFile={(filePath, opts) =>
                          void openFileInInspector(task.id, filePath, opts)
                        }
                      />
                    </div>
                  )
                )}
              </div>
            )}
          </div>

          <AnimatePresence>
            {showScrollDown && (
              <motion.button
                key="scroll-to-bottom-pill"
                type="button"
                initial={{ opacity: 0, y: 8, scale: 0.9 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 6, scale: 0.92, transition: { duration: 0.11 } }}
                transition={silkModalSpring}
                onClick={scrollToBottom}
                title={t.canvas.scrollBottomTip}
                className="nodrag absolute bottom-2.5 left-1/2 z-10 flex h-7 w-7 -translate-x-1/2 items-center justify-center rounded-full border border-slate-200 bg-white/95 text-slate-600 shadow-md backdrop-blur-sm transition-colors hover:border-sky-300 hover:text-sky-600"
              >
                <ChevronDown className="h-4 w-4" />
              </motion.button>
            )}
          </AnimatePresence>
        </div>

        {/* Live Blocking Human-in-the-Loop Question Card (from MCP phasor_ask_user) */}
        <SmoothCollapse open={Boolean(pendingQuestion)}>
          {pendingQuestion && (
            <div
              className={
                isCanvas ? 'nodrag nowheel mx-3 mb-2' : 'mx-auto mb-2 w-full max-w-3xl px-3 sm:px-6'
              }
            >
              <AskUserQuestionCard
                key={pendingQuestion.id}
                title={pendingQuestion.title}
                questions={pendingQuestion.questions}
                isLiveBlocking={true}
                isZh={isZh}
                onSubmit={async (answers) => {
                  await api.answerQuestion(pendingQuestion.id, { answers, cancelled: false });
                }}
                onCancel={async () => {
                  await api.answerQuestion(pendingQuestion.id, { answers: {}, cancelled: true });
                }}
              />
            </div>
          )}
        </SmoothCollapse>

        {/* Inline Window Banners above Composer */}
        <SmoothCollapse open={Boolean(isCanvas && pendingApproval)}>
          {isCanvas && pendingApproval && (
            <div className="nodrag nowheel mx-3 mb-2 rounded-xl border border-amber-300/90 bg-amber-50/90 px-3 py-2 text-[11px] text-amber-950 shadow-2xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5 font-semibold">
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                  <span className="truncate">{pendingApproval.title}</span>
                  {pendingApproval.toolName && (
                    <span className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[10px] text-amber-800">
                      {pendingApproval.toolName}
                    </span>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    disabled={approvalBusy}
                    onClick={() => void handleResolveApproval('reject')}
                    className="rounded-md border border-rose-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                  >
                    {t.approval.reject}
                  </button>
                  <button
                    type="button"
                    disabled={approvalBusy}
                    onClick={() => void handleResolveApproval('allow_always')}
                    className="rounded-md border border-sky-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-sky-700 hover:bg-sky-50 disabled:opacity-50"
                  >
                    {t.approval.allowAlways}
                  </button>
                  <button
                    type="button"
                    disabled={approvalBusy}
                    onClick={() => void handleResolveApproval('allow_once')}
                    className="rounded-md bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    {t.approval.allowOnce}
                  </button>
                </div>
              </div>
            </div>
          )}
        </SmoothCollapse>

        <SmoothCollapse
          open={Boolean(
            !activeRun && lastRun?.status === 'failed' && dismissedRunId !== lastRun.id
          )}
        >
          {!activeRun && lastRun?.status === 'failed' && dismissedRunId !== lastRun.id && (
            <div
              className={`nodrag nowheel ${
                isCanvas
                  ? 'mx-3 mb-2 rounded-xl border border-rose-200/90 bg-rose-50/90 px-3 py-2'
                  : 'border-t border-rose-200 bg-rose-50 px-5 py-2.5'
              } text-[11px] text-rose-950`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <AgentBrandIcon agentId={lastRun.agentId} size={13} />
                  <span className="font-semibold text-rose-900">{t.canvas.errorBannerTitle}</span>
                  <span className="shrink-0 whitespace-nowrap rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                    {t.canvas.failedBadge}
                  </span>
                </div>
                <div className="ml-auto flex shrink-0 items-center gap-1.5">
                  {lastRun.errorMessage && (
                    <button
                      type="button"
                      onClick={() => setShowErrorDetail((v) => !v)}
                      className="whitespace-nowrap text-[10px] font-medium text-rose-700 hover:underline"
                    >
                      {showErrorDetail ? t.canvas.hideErrorDetail : t.canvas.viewErrorDetail}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={retrying}
                    onClick={() => void handleRetryFailed()}
                    className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-rose-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-rose-700 hover:bg-rose-100/60 disabled:opacity-50"
                  >
                    <RotateCcw className="h-2.5 w-2.5" />
                    {t.canvas.retryBtn}
                  </button>
                  {!isAgentGroup && (
                    <button
                      type="button"
                      onClick={() => {
                        setHandoverAgent(task.activeAgentId);
                        setShowHandover(!showHandover);
                      }}
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-amber-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-amber-800 hover:bg-amber-50"
                    >
                      <ArrowRightLeft className="h-2.5 w-2.5" />
                      {t.chat.handoverBtn}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setDismissedRunId(lastRun.id)}
                    title={t.canvas.dismissBtn}
                    className="rounded p-0.5 text-rose-400 hover:bg-rose-100 hover:text-rose-700"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              </div>
              {lastRun.errorMessage && (
                <p
                  className={`mt-1 font-mono text-[10px] text-rose-800/90 ${
                    showErrorDetail ? 'whitespace-pre-wrap break-words' : 'truncate'
                  }`}
                >
                  {lastRun.errorMessage}
                </p>
              )}
            </div>
          )}
        </SmoothCollapse>

        <SmoothCollapse open={Boolean(!isAgentGroup && lastRun?.status === 'rate_limited')}>
          {!isAgentGroup && lastRun?.status === 'rate_limited' && (
            <div
              className={`nodrag nowheel flex items-center justify-between gap-2 text-xs text-amber-900 ${
                isCanvas
                  ? 'mx-3 mb-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px]'
                  : 'border-t border-amber-200 bg-amber-50 px-5 py-2.5'
              }`}
            >
              <div className="flex min-w-0 items-center gap-2">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                <span className="truncate">{t.chat.rateLimitBanner}</span>
              </div>
              <button
                type="button"
                onClick={() => setShowHandover(true)}
                className="shrink-0 rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-white shadow-xs hover:bg-amber-600"
              >
                {t.chat.handoverNow}
              </button>
            </div>
          )}
        </SmoothCollapse>

        {isAgentGroup && (isGroupRoundActive || nodes.length > 0) && (
          <div
            className={
              isCanvas
                ? 'nodrag mx-3 mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]'
                : 'mx-auto mb-1.5 flex w-full max-w-3xl flex-wrap items-center justify-between gap-2 px-3 text-[11px] sm:px-6'
            }
          >
            {isGroupRoundActive ? (
              <>
                <div className="flex min-w-0 flex-wrap items-center gap-1.5 rounded-full border border-slate-200/80 bg-white/90 px-2.5 py-0.5 text-slate-600 shadow-2xs">
                  {groupPresence && groupPresence.speakingMembers.length > 0 ? (
                    <div className="flex items-center gap-1">
                      {groupPresence.speakingMembers.map((s) => (
                        <span
                          key={s.memberId}
                          title={s.activity ? `${s.name} · ${s.activity}` : s.name}
                          className="relative inline-flex h-5 w-5 items-center justify-center bg-transparent"
                        >
                          <AgentBrandIcon agentId={s.agentId} size={15} className="rounded-[3px]" />
                          <span className="absolute -top-0.5 -right-0.5 h-1.5 w-1.5 animate-ping rounded-full bg-sky-500" />
                          <span className="absolute -top-0.5 -right-0.5 h-1.5 w-1.5 rounded-full bg-sky-500" />
                        </span>
                      ))}
                    </div>
                  ) : (
                    <Loader2 className="h-3 w-3 shrink-0 animate-spin text-sky-500" />
                  )}
                  <span className="text-[10.5px] font-medium text-slate-500">
                    {t.botFleet.replying}
                  </span>
                  {groupPresence?.relayStep && (
                    <span className="rounded-full bg-sky-50 px-1.5 py-0 font-mono text-[9.5px] font-semibold text-sky-700">
                      {t.botFleet.group.relayStepLabel} {groupPresence.relayStep.current}/
                      {groupPresence.relayStep.max}
                    </span>
                  )}
                  {groupPresence && groupPresence.listeningMembers.length > 0 && (
                    <span className="inline-flex items-center gap-1 border-l border-slate-200/90 pl-1.5 text-[10px] font-medium text-amber-700">
                      <span>{t.botFleet.group.nextUpListening}</span>
                      <span className="inline-flex items-center gap-0.5">
                        {groupPresence.listeningMembers.slice(0, 3).map((l) => (
                          <span
                            key={l.memberId}
                            title={`${t.botFleet.group.nextUpListening}: ${l.name}`}
                            className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-dashed border-amber-300/90 bg-amber-50/70 opacity-85"
                          >
                            <AgentBrandIcon agentId={l.agentId} size={12} className="rounded-[2px]" />
                          </span>
                        ))}
                        {groupPresence.listeningMembers.length > 3 && (
                          <span className="text-[9.5px] font-semibold text-amber-600">
                            +{groupPresence.listeningMembers.length - 3}
                          </span>
                        )}
                      </span>
                    </span>
                  )}
                  {groupPresence && groupPresence.queuedCount > 0 && (
                    <span className="rounded-full bg-amber-100 px-1.5 py-0 text-[10px] font-semibold text-amber-800">
                      {t.botFleet.group.queuedLabel} {groupPresence.queuedCount}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void stopAgentGroupRound(task.id)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-rose-200/90 bg-white px-2.5 py-0.5 text-[10.5px] font-semibold text-rose-600 shadow-2xs transition hover:bg-rose-50"
                >
                  <Square className="h-2.5 w-2.5 fill-current" />
                  <span>{t.botFleet.group.stopAll}</span>
                </button>
              </>
            ) : (
              <div className="ml-auto flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={continuingGroupRound}
                  onClick={async () => {
                    setContinuingGroupRound(true);
                    try {
                      await continueAgentGroupRound(task.id);
                    } finally {
                      setContinuingGroupRound(false);
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-200/90 bg-white px-3 py-1 text-[11px] font-semibold text-slate-700 shadow-2xs transition hover:border-sky-300 hover:bg-sky-50/50 hover:text-sky-700 disabled:opacity-50"
                >
                  <MessageCircle className="h-3 w-3 text-sky-500" />
                  <span>{t.botFleet.group.continueRound}</span>
                </button>
              </div>
            )}
          </div>
        )}

        <ComposerBox
          task={task}
          activeRun={activeRun}
          variant={variant}
          restoredDraft={restoredDraft}
        />

        {groupWorktreeDraft && task.groupConfig?.enabled && (
          <GroupWorktreeSpawnModal
            assignees={task.groupConfig.members.map((m) => ({
              id: m.id,
              name: m.name,
              handle: m.handle,
              agentId: m.agentId,
              model: m.model
            }))}
            defaultAssigneeId={groupWorktreeDraft.memberId}
            initialTitle={groupWorktreeDraft.title}
            initialPrompt={groupWorktreeDraft.prompt}
            onClose={() => setGroupWorktreeDraft(null)}
            onSubmit={async (payload) => {
              await spawnAgentGroupWorktree(task.id, {
                memberId: payload.assigneeId,
                agentId: payload.agentId,
                model: payload.model,
                title: payload.title,
                prompt: payload.prompt,
                sourceNodeId: groupWorktreeDraft.sourceNodeId
              });
            }}
          />
        )}
      </div>

      <AnimatePresence initial={false}>
        {!isCanvas && selectedDelegationItem && (
          <motion.div
            key="delegation-detail-drawer-rail"
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 'auto', opacity: 1 }}
            exit={{
              width: 0,
              opacity: 0,
              transition: { duration: 0.17, ease: SILK_EXIT_EASE }
            }}
            transition={silkPanelSpring}
            className="flex shrink-0 overflow-hidden"
          >
            <DelegationDetailDrawer
              delegationNode={selectedDelegationItem.delegationNode}
              executionNodes={selectedDelegationItem.executionNodes}
              run={selectedDelegationItem.run}
              followUpTurns={selectedDelegationItem.followUpTurns}
              delegationMode={selectedDelegationMatch?.delegationMode ?? null}
              worktreePath={task.worktreePath}
              streamingNodeIds={streamingNodeIds}
              onClose={() => setSelectedDelegationRunId(null)}
              onTrace={handleTrace}
              onOpenFile={(filePath, opts) => void openFileInInspector(task.id, filePath, opts)}
            />
          </motion.div>
        )}
      </AnimatePresence>
      <ContextMenu
        open={Boolean(chatCtx)}
        x={chatCtx?.x ?? 0}
        y={chatCtx?.y ?? 0}
        onClose={() => setChatCtx(null)}
        minWidth={220}
        items={(() => {
          if (!chatCtx) return [] as ContextMenuEntry[];
          const { data } = chatCtx;
          const availableAgents = agents.filter((a) => a.available);
          if (data.kind === 'assistant') {
            const preview = extractPreviewSnippet(data.text);
            const copyTarget = data.selection || data.text;
            return [
              ...(data.selection
                ? [
                    {
                      id: 'chat-copy-sel',
                      label: isZh ? '复制选中文本' : 'Copy Selection',
                      icon: <Copy className="h-3.5 w-3.5 text-slate-500" />,
                      onSelect: () => void navigator.clipboard?.writeText(data.selection)
                    } as ContextMenuEntry
                  ]
                : []),
              {
                id: 'chat-copy-md',
                label: isZh ? '复制回复 Markdown' : 'Copy Response Markdown',
                icon: <Copy className="h-3.5 w-3.5 text-slate-500" />,
                disabled: !data.text,
                onSelect: () => void navigator.clipboard?.writeText(data.text)
              },
              {
                id: 'chat-quote-composer',
                label: isZh ? '引用内容到输入框追问' : 'Quote in Composer',
                icon: <MessageSquarePlus className="h-3.5 w-3.5 text-violet-600" />,
                disabled: !copyTarget,
                onSelect: () =>
                  insertTextIntoComposer(
                    task.id,
                    `> ${copyTarget.slice(0, 600).replace(/\n/g, '\n> ')}\n\n`
                  )
              },
              ...(preview
                ? [
                    {
                      id: 'chat-pin-preview',
                      label: isZh
                        ? '固定此预览卡片到空间画布'
                        : 'Pin Preview Card to Spatial Canvas',
                      icon: <Pin className="h-3.5 w-3.5 text-violet-600" />,
                      accent: 'violet' as const,
                      onSelect: () =>
                        pinPreviewToCanvas({
                          title: `${task.title} · ${preview.previewLang.toUpperCase()}`,
                          content: preview.code,
                          previewLang: preview.previewLang,
                          sourceTaskId: task.id
                        })
                    } as ContextMenuEntry
                  ]
                : []),
              {
                id: 'chat-sticky-canvas',
                label: isZh ? '摘录为空间画布便签' : 'Save Excerpt as Canvas Sticky Note',
                icon: <StickyNote className="h-3.5 w-3.5 text-amber-600" />,
                disabled: !copyTarget,
                onSelect: () => {
                  addCanvasWidget({
                    kind: 'sticky',
                    title: task.title,
                    content: copyTarget.slice(0, 1500),
                    x: 120,
                    y: 120,
                    width: 320,
                    height: 240,
                    accent: 'amber',
                    sourceTaskId: task.id
                  });
                  setViewMode('canvas');
                }
              },
              { kind: 'separator' },
              ...(!isAgentGroup && data.nodeId && onForkToSubTopic
                ? [
                    {
                      id: 'chat-fork-subtopic',
                      label: isZh ? '从此节点分叉为子主题' : 'Fork to New Sub-Topic',
                      icon: <GitFork className="h-3.5 w-3.5 text-violet-600" />,
                      onSelect: () => onForkToSubTopic(data.nodeId)
                    } as ContextMenuEntry
                  ]
                : []),
              ...(!isAgentGroup
                ? [
                    {
                      id: 'chat-handover',
                      label: isZh ? '交接给其他 Agent 继续' : 'Handover to Agent',
                      icon: <ArrowRightLeft className="h-3.5 w-3.5 text-sky-600" />,
                      children: availableAgents.slice(0, 10).map((ag) => ({
                        id: `c-ho-${ag.id}`,
                        label: ag.label,
                        active: task.activeAgentId === ag.id,
                        onSelect: () =>
                          void api.handoverTask(task.id, {
                            targetAgentId: ag.id,
                            note: isZh
                              ? `从对话回复交接至 ${ag.label}`
                              : `Handover from turn to ${ag.label}`
                          })
                      }))
                    } as ContextMenuEntry
                  ]
                : []),
              ...(data.nodeId
                ? [
                    {
                      id: 'chat-trace',
                      label: isZh ? '在过程树中定位' : 'Locate in Process Tree',
                      icon: <LayoutGrid className="h-3.5 w-3.5 text-slate-500" />,
                      onSelect: () => handleTrace(data.nodeId)
                    } as ContextMenuEntry
                  ]
                : [])
            ];
          }

          const node = data.node;
          const rawText = data.selection || node.content;
          return [
            {
              id: 'msg-copy',
              label: data.selection
                ? isZh
                  ? '复制选中文本'
                  : 'Copy Selection'
                : isZh
                  ? '复制消息内容'
                  : 'Copy Message',
              icon: <Copy className="h-3.5 w-3.5 text-slate-500" />,
              onSelect: () => void navigator.clipboard?.writeText(rawText)
            },
            {
              id: 'msg-reedit',
              label: isZh ? '填入输入框重新编辑' : 'Edit & Resend in Composer',
              icon: <MessageSquarePlus className="h-3.5 w-3.5 text-sky-600" />,
              onSelect: () => insertTextIntoComposer(task.id, node.content)
            },
            { kind: 'separator' },
            ...(!isAgentGroup && onForkToSubTopic
              ? [
                  {
                    id: 'msg-fork-sub',
                    label: isZh ? '从此节点分叉为子主题' : 'Fork to New Sub-Topic',
                    icon: <GitFork className="h-3.5 w-3.5 text-violet-600" />,
                    onSelect: () => onForkToSubTopic(node.id)
                  } as ContextMenuEntry
                ]
              : []),
            {
              id: 'msg-trace',
              label: isZh ? '在过程树中定位' : 'Locate in Process Tree',
              icon: <LayoutGrid className="h-3.5 w-3.5 text-slate-500" />,
              onSelect: () => handleTrace(node.id)
            }
          ];
        })()}
      />
    </div>
  );
}
