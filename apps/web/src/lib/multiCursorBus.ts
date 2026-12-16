import type { EventNode, MultiCursorMode } from '@phasor/protocol';

export type MultiCursorSurface = 'process' | 'browser' | 'inline-preview' | 'demo';

export type CursorRole =
  | 'primary'
  | 'subagent'
  | 'browser'
  | 'planner'
  | 'coder'
  | 'stylist'
  | 'researcher'
  | 'qa';

export interface CursorActor {
  id: string;
  name: string;
  color: string;
  role: CursorRole;
  badge: string;
  agentId?: string;
  isReal: boolean;
}

export interface BrowserCursorRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface BrowserCursorSignal {
  id: string;
  taskId: string | null;
  action:
    | 'click'
    | 'type'
    | 'hover'
    | 'scroll'
    | 'drag'
    | 'inspect'
    | 'snapshot'
    | 'navigate'
    | 'select';
  x?: number;
  y?: number;
  rect?: BrowserCursorRect;
  label?: string;
  timestamp: number;
}

type BrowserCursorListener = (signal: BrowserCursorSignal) => void;

const browserCursorListeners = new Set<BrowserCursorListener>();
let latestBrowserSignal: BrowserCursorSignal | null = null;

export function emitBrowserCursorSignal(
  signal: Omit<BrowserCursorSignal, 'id' | 'timestamp'>
): void {
  const full: BrowserCursorSignal = {
    ...signal,
    id: `bcur-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: Date.now()
  };
  latestBrowserSignal = full;
  for (const listener of browserCursorListeners) {
    try {
      listener(full);
    } catch {
      // Ignore subscriber errors
    }
  }
}

export function subscribeBrowserCursorSignals(listener: BrowserCursorListener): () => void {
  browserCursorListeners.add(listener);
  return () => {
    browserCursorListeners.delete(listener);
  };
}

export function getLatestBrowserCursorSignal(): BrowserCursorSignal | null {
  return latestBrowserSignal;
}

export interface BrowserSummonTarget {
  id: string;
  taskId: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
  note: string;
  timestamp: number;
}

type BrowserSummonListener = (target: BrowserSummonTarget | null) => void;
const browserSummonListeners = new Set<BrowserSummonListener>();
let activeBrowserSummon: BrowserSummonTarget | null = null;

export function emitBrowserSummonTarget(
  target: Omit<BrowserSummonTarget, 'id' | 'timestamp'> | null
): void {
  activeBrowserSummon = target
    ? {
        ...target,
        id: `bsum-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: Date.now()
      }
    : null;
  for (const listener of browserSummonListeners) {
    try {
      listener(activeBrowserSummon);
    } catch {
      // Ignore subscriber errors
    }
  }
}

export function subscribeBrowserSummonTarget(listener: BrowserSummonListener): () => void {
  browserSummonListeners.add(listener);
  return () => {
    browserSummonListeners.delete(listener);
  };
}

export const CURSOR_PALETTE = [
  '#2563EB', // Cobalt
  '#7C3AED', // Violet
  '#059669', // Emerald
  '#EA580C', // Tangerine
  '#DB2777', // Rose
  '#0891B2' // Cyan
] as const;

export interface ActiveSubagentInput {
  id: string;
  role: string;
  agentId?: string;
  statusText?: string;
}

export interface RealRunTelemetry {
  currentAction: string | null;
  recentActions: string[];
  realNotes: string[];
  realThoughts: string[];
  hasBrowserActivity: boolean;
}

function cleanShortLine(raw: string, maxLen = 30): string {
  const oneLine = raw.replace(/\s+/g, ' ').trim();
  if (!oneLine) return '';
  return oneLine.length > maxLen ? `${oneLine.slice(0, maxLen - 1)}…` : oneLine;
}

function summarizeToolNode(node: EventNode, locale: 'zh' | 'en'): string {
  const isZh = locale === 'zh';
  const meta = (node.meta ?? {}) as Record<string, unknown>;
  const rawTitle = (node.title || '').trim();
  const acpKind = String(meta.acpKind ?? '').toLowerCase();

  // Extract file basename or concise target from title/content
  const filePath =
    (typeof meta.path === 'string' && meta.path) ||
    (typeof meta.filePath === 'string' && meta.filePath) ||
    '';
  const baseName = filePath ? filePath.replace(/\\/g, '/').split('/').pop() || filePath : '';

  if (baseName) {
    if (acpKind === 'edit') return isZh ? `编辑 ${baseName}` : `Edit ${baseName}`;
    if (acpKind === 'read') return isZh ? `读取 ${baseName}` : `Read ${baseName}`;
    if (acpKind === 'delete') return isZh ? `删除 ${baseName}` : `Delete ${baseName}`;
  }

  if (rawTitle) {
    const cleaned = rawTitle
      .replace(/^phasor_browser_/i, isZh ? '浏览器 ' : 'Browser ')
      .replace(/^mcp__[^_]+__/i, '');
    return cleanShortLine(cleaned, 28);
  }

  if (node.content) {
    return cleanShortLine(node.content, 28);
  }

  return isZh ? '执行工具' : 'Running tool';
}

/**
 * Extracts 100% real, live telemetry from the current run's EventNodes
 * so cursors, sticky notes, and chat bubbles reflect actual operations rather than placeholder text.
 */
export function extractRealRunActivity(
  nodes: EventNode[] | undefined,
  runId: string | null | undefined,
  locale: 'zh' | 'en'
): RealRunTelemetry {
  if (!nodes || nodes.length === 0) {
    return {
      currentAction: null,
      recentActions: [],
      realNotes: [],
      realThoughts: [],
      hasBrowserActivity: false
    };
  }

  const scoped = runId ? nodes.filter((n) => n.runId === runId) : nodes.slice(-40);
  const recent = scoped.slice(-30);

  const recentActions: string[] = [];
  const realNotes: string[] = [];
  const realThoughts: string[] = [];
  let currentAction: string | null = null;
  let hasBrowserActivity = false;
  const nowMs = Date.now();

  for (let i = recent.length - 1; i >= 0; i -= 1) {
    const node = recent[i]!;
    const meta = (node.meta ?? {}) as Record<string, unknown>;
    const titleLower = (node.title || '').toLowerCase();
    const acpKind = String(meta.acpKind ?? '').toLowerCase();

    if (
      node.type === 'tool_call' ||
      node.type === 'tool_result' ||
      node.type === 'delegation'
    ) {
      const isBrowserTool =
        titleLower.includes('browser') ||
        acpKind === 'browser' ||
        (node.content || '').toLowerCase().includes('phasor_browser_');
      if (isBrowserTool) {
        const ts = Date.parse(node.createdAt);
        if (!Number.isFinite(ts) || nowMs - ts < 15000) {
          hasBrowserActivity = true;
        }
      }

      if (node.type === 'tool_call' || node.type === 'delegation') {
        const label = summarizeToolNode(node, locale);
        if (label) {
          if (!currentAction) currentAction = label;
          if (!recentActions.includes(label) && recentActions.length < 5) {
            recentActions.push(label);
          }
        }
      } else if (node.type === 'tool_result') {
        const summary = cleanShortLine(node.title || node.content || '', 32);
        if (summary && !realNotes.includes(summary) && realNotes.length < 4) {
          realNotes.push(summary);
        }
      }
    } else if (node.type === 'thought') {
      const line = cleanShortLine(node.content || node.title || '', 34);
      if (line) {
        if (!currentAction) currentAction = line;
        if (!realThoughts.includes(line) && realThoughts.length < 4) {
          realThoughts.push(line);
        }
      }
    } else if (node.type === 'status') {
      const line = cleanShortLine(node.title || node.content || '', 30);
      if (line && !currentAction) {
        currentAction = line;
      }
    }
  }

  return {
    currentAction,
    recentActions,
    realNotes,
    realThoughts,
    hasBrowserActivity
  };
}

/**
 * Extracts real streaming code progress from an inline preview block (html-preview / svg / mermaid / jsx)
 * so cursors show actual streaming sections & line counts instead of synthetic text.
 */
export function extractStreamingPreviewActivity(
  code: string | undefined,
  locale: 'zh' | 'en'
): { currentAction: string; recentActions: string[]; realNotes: string[] } {
  const isZh = locale === 'zh';
  const text = code ?? '';
  const lineCount = text ? text.split('\n').length : 0;
  const recentActions: string[] = [];
  const realNotes: string[] = [];

  const hasScript = /<script[\s>]|function\s+\w+|const\s+\w+\s*=/i.test(text);
  const hasStyle = /<style[\s>]|background:|display:\s*(flex|grid)/i.test(text);
  const hasSvg = /<svg[\s>]/i.test(text);
  const hasHtml = /<div|<section|<header|<main|<button/i.test(text);

  if (hasScript) {
    recentActions.push(isZh ? '编写交互脚本' : 'Writing script');
  }
  if (hasStyle) {
    recentActions.push(isZh ? '生成页面样式' : 'Writing styles');
  }
  if (hasSvg) {
    recentActions.push(isZh ? '绘制矢量图形' : 'Drawing SVG');
  }
  if (hasHtml) {
    recentActions.push(isZh ? '构建页面结构' : 'Building markup');
  }

  const lineBadge =
    lineCount > 0
      ? isZh
        ? `实时写入 · 第 ${lineCount} 行`
        : `Streaming · line ${lineCount}`
      : isZh
        ? '接收预览源码中'
        : 'Streaming preview';

  if (lineCount > 0) {
    realNotes.push(isZh ? `已生成 ${lineCount} 行预览代码` : `${lineCount} lines streamed`);
  }

  return {
    currentAction: lineBadge,
    recentActions: recentActions.length > 0 ? recentActions : [lineBadge],
    realNotes
  };
}

export interface DeriveCursorsInput {
  surface: MultiCursorSurface;
  mode: MultiCursorMode;
  locale: 'zh' | 'en';
  primaryAgentId?: string;
  primaryAgentLabel?: string;
  recentActionLabel?: string;
  realActionLabels?: string[];
  activeSubagents?: ActiveSubagentInput[];
}

function formatAgentShortName(agentId?: string, fallback?: string): string {
  if (fallback && fallback.trim()) return fallback.trim();
  if (!agentId) return 'Agent';
  const map: Record<string, string> = {
    antigravity: 'Antigravity',
    claude: 'Claude',
    codex: 'Codex',
    gemini: 'Gemini',
    opencode: 'OpenCode',
    codebuddy: 'CodeBuddy',
    pi: 'Pi',
    omp: 'OMP',
    grok: 'Grok',
    dsh: 'DSH',
    kimi: 'Kimi',
    simulator: 'Simulator'
  };
  return map[agentId] ?? agentId;
}

interface SwarmRoleTemplate {
  id: string;
  role: CursorRole;
  color: string;
  nameZh: string;
  nameEn: string;
  demoBadgesZh: string[];
  demoBadgesEn: string[];
}

const DEMO_PROCESS_ROLES: SwarmRoleTemplate[] = [
  {
    id: 'swarm-planner',
    role: 'planner',
    color: '#7C3AED',
    nameZh: '规划',
    nameEn: 'Planner',
    demoBadgesZh: ['拆解步骤', '推演路径'],
    demoBadgesEn: ['Planning', 'Mapping flow']
  },
  {
    id: 'swarm-coder',
    role: 'coder',
    color: '#059669',
    nameZh: '编码',
    nameEn: 'Coder',
    demoBadgesZh: ['编写逻辑', '调整接口'],
    demoBadgesEn: ['Writing code', 'Patching']
  },
  {
    id: 'swarm-researcher',
    role: 'researcher',
    color: '#0891B2',
    nameZh: '检索',
    nameEn: 'Researcher',
    demoBadgesZh: ['扫描上下文', '定位符号'],
    demoBadgesEn: ['Scanning', 'Locating']
  },
  {
    id: 'swarm-qa',
    role: 'qa',
    color: '#EA580C',
    nameZh: '验收',
    nameEn: 'QA',
    demoBadgesZh: ['校验变更', '确认输出'],
    demoBadgesEn: ['Verifying', 'Reviewing']
  }
];

const DEMO_PREVIEW_ROLES: SwarmRoleTemplate[] = [
  {
    id: 'swarm-stylist',
    role: 'stylist',
    color: '#DB2777',
    nameZh: '样式',
    nameEn: 'Stylist',
    demoBadgesZh: ['调整样式', '校对配色'],
    demoBadgesEn: ['Styling', 'Polishing']
  },
  {
    id: 'swarm-coder',
    role: 'coder',
    color: '#059669',
    nameZh: '布局',
    nameEn: 'Layout',
    demoBadgesZh: ['构建组件', '对齐网格'],
    demoBadgesEn: ['Building DOM', 'Layout']
  },
  {
    id: 'swarm-qa',
    role: 'qa',
    color: '#EA580C',
    nameZh: '验收',
    nameEn: 'QA',
    demoBadgesZh: ['检查渲染', '测试交互'],
    demoBadgesEn: ['Checking UI', 'Testing']
  },
  {
    id: 'swarm-planner',
    role: 'planner',
    color: '#7C3AED',
    nameZh: '交互',
    nameEn: 'Motion',
    demoBadgesZh: ['检查动效', '审视细节'],
    demoBadgesEn: ['Motion', 'Details']
  }
];

export function getDemoRoleBadges(
  role: CursorRole,
  surface: MultiCursorSurface,
  locale: 'zh' | 'en'
): string[] {
  const pool = surface === 'process' || surface === 'demo' ? DEMO_PROCESS_ROLES : DEMO_PREVIEW_ROLES;
  const found = pool.find((item) => item.role === role);
  if (found) {
    return locale === 'zh' ? found.demoBadgesZh : found.demoBadgesEn;
  }
  return locale === 'zh' ? ['实时执行中'] : ['Running'];
}

export function getStickyNoteSuggestions(surface: MultiCursorSurface, locale: 'zh' | 'en'): string[] {
  if (surface !== 'demo') return [];
  return locale === 'zh'
    ? ['已对齐 16px 网格', '对比度达标 AA+', '微投影已优化']
    : ['Aligned 16px grid', 'Contrast AA+ ok', 'Soft shadow tuned'];
}

export function getCursorChatPairs(
  surface: MultiCursorSurface,
  locale: 'zh' | 'en'
): Array<[string, string]> {
  if (surface !== 'demo') return [];
  return locale === 'zh'
    ? [
        ['卡片圆角调成 16px？', '收到，顺手加一层微投影'],
        ['标题字重再提一档', '已微调，间距也对齐了']
      ]
    : [
        ['Bump card radius to 16px?', 'Done, added soft shadow too'],
        ['Make heading slightly bolder', 'Updated & spacing aligned']
      ];
}

export function deriveActiveCursors(input: DeriveCursorsInput): CursorActor[] {
  const isZh = input.locale === 'zh';
  const actors: CursorActor[] = [];
  const realActions = (input.realActionLabels ?? []).filter((s) => s.trim().length > 0);

  // 1. Primary Agent cursor — always shows the real current action
  const primaryName = formatAgentShortName(input.primaryAgentId, input.primaryAgentLabel);
  const primaryBadge =
    input.recentActionLabel?.trim() ||
    realActions[0] ||
    (input.surface === 'browser'
      ? isZh
        ? '操作浏览器'
        : 'Driving browser'
      : input.surface === 'inline-preview'
        ? isZh
          ? '流式生成预览'
          : 'Streaming preview'
        : isZh
          ? '执行中'
          : 'Running');

  actors.push({
    id: `real-primary-${input.primaryAgentId || 'agent'}`,
    name: primaryName,
    color: CURSOR_PALETTE[0],
    role: input.surface === 'browser' ? 'browser' : 'primary',
    badge: primaryBadge,
    agentId: input.primaryAgentId,
    isReal: true
  });

  // 2. Real active subagents / delegation workers
  const realSubs = (input.activeSubagents ?? []).slice(0, 4);
  realSubs.forEach((sub, idx) => {
    actors.push({
      id: `real-sub-${sub.id}`,
      name: sub.role.trim() || (isZh ? `子代理 ${idx + 1}` : `Subagent ${idx + 1}`),
      color: CURSOR_PALETTE[(idx + 1) % CURSOR_PALETTE.length],
      role: 'subagent',
      badge: sub.statusText?.trim() || (isZh ? '并行执行中' : 'Running'),
      agentId: sub.agentId,
      isReal: true
    });
  });

  // 3. In 'swarm' mode:
  //    - On 'demo' surface: show demo role cursors for the Settings preview stage
  //    - On real surfaces: ONLY spawn extra cursors backed by real recent/concurrent actions from this run!
  if (input.mode === 'swarm') {
    if (input.surface === 'demo') {
      const templates = DEMO_PROCESS_ROLES;
      for (const tpl of templates) {
        if (actors.length >= 4) break;
        actors.push({
          id: tpl.id,
          name: isZh ? tpl.nameZh : tpl.nameEn,
          color: tpl.color,
          role: tpl.role,
          badge: isZh ? tpl.demoBadgesZh[0]! : tpl.demoBadgesEn[0]!,
          isReal: false
        });
      }
    } else {
      // Back every additional swarm cursor with a real action from this run (no fake labels!)
      const extraActions = realActions.slice(1, 4);
      const templates =
        input.surface === 'process' ? DEMO_PROCESS_ROLES : DEMO_PREVIEW_ROLES;
      extraActions.forEach((actionText, idx) => {
        if (actors.length >= 4) return;
        const tpl = templates[idx % templates.length]!;
        actors.push({
          id: `real-act-${idx}-${tpl.role}`,
          name: `${primaryName} #${idx + 2}`,
          color: tpl.color,
          role: tpl.role,
          badge: actionText,
          agentId: input.primaryAgentId,
          isReal: true
        });
      });
    }
  }

  return actors;
}
