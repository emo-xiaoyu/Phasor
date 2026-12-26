import fs from 'node:fs';
import path from 'node:path';
import type {
  Artifact,
  EventNode,
  Run,
  Task,
  UnifiedProvider,
  UsageAgentBreakdown,
  UsageAnalyticsResponse,
  UsageDailyPoint,
  UsageHeatmapCell,
  UsageModelBreakdown,
  UsageRepoBreakdown,
  UsageTimeRange,
  UsageToolKindBreakdown,
  UsageTransportBreakdown
} from '@phasor/protocol';

const USD_TO_CNY_RATE = 7.25;

interface ModelPricePerMillion {
  inputUsd: number;
  outputUsd: number;
}

const MODEL_PRICING_RULES: Array<{ pattern: RegExp; price: ModelPricePerMillion }> = [
  // Anthropic Claude family
  { pattern: /claude.*opus|opus-4/i, price: { inputUsd: 15, outputUsd: 75 } },
  { pattern: /claude.*sonnet|sonnet-4|sonnet-3/i, price: { inputUsd: 3, outputUsd: 15 } },
  { pattern: /claude.*haiku|haiku/i, price: { inputUsd: 0.8, outputUsd: 4 } },
  // OpenAI / Codex family
  { pattern: /gpt-5.*codex|codex|gpt-5/i, price: { inputUsd: 2.5, outputUsd: 10 } },
  { pattern: /\bo3\b|o3-pro/i, price: { inputUsd: 10, outputUsd: 40 } },
  { pattern: /\bo4-mini\b|\bo3-mini\b|\bo1-mini\b/i, price: { inputUsd: 1.1, outputUsd: 4.4 } },
  { pattern: /gpt-4\.1-mini|gpt-4o-mini/i, price: { inputUsd: 0.15, outputUsd: 0.6 } },
  { pattern: /gpt-4\.1|gpt-4o/i, price: { inputUsd: 2.5, outputUsd: 10 } },
  // Google Gemini family
  { pattern: /gemini.*flash-lite/i, price: { inputUsd: 0.1, outputUsd: 0.4 } },
  { pattern: /gemini.*flash/i, price: { inputUsd: 0.3, outputUsd: 2.5 } },
  {
    pattern: /gemini.*pro|gemini.*neon|gemini-3|gemini-4/i,
    price: { inputUsd: 1.25, outputUsd: 10 }
  },
  // DeepSeek family
  { pattern: /deepseek.*r1|deepseek-reasoner/i, price: { inputUsd: 0.55, outputUsd: 2.19 } },
  { pattern: /deepseek/i, price: { inputUsd: 0.27, outputUsd: 1.1 } },
  // Zhipu GLM / Coding Plan family
  { pattern: /glm-5|glm-4\.7|glm-4\.6|glm-4\.5|glm/i, price: { inputUsd: 0.7, outputUsd: 2.8 } },
  // Qwen / Kimi / MiniMax
  { pattern: /qwen/i, price: { inputUsd: 0.4, outputUsd: 1.2 } },
  { pattern: /kimi|moonshot/i, price: { inputUsd: 0.6, outputUsd: 2.4 } },
  { pattern: /minimax/i, price: { inputUsd: 0.3, outputUsd: 1.2 } }
];

const DEFAULT_FALLBACK_PRICE: ModelPricePerMillion = { inputUsd: 2, outputUsd: 8 };

export function resolveReferencePricing(
  agentId: string,
  model: string | null | undefined
): ModelPricePerMillion {
  if (agentId === 'simulator') {
    return { inputUsd: 0, outputUsd: 0 };
  }
  const normalized = (model ?? '').trim();
  if (normalized) {
    for (const rule of MODEL_PRICING_RULES) {
      if (rule.pattern.test(normalized)) {
        return rule.price;
      }
    }
  }
  if (agentId === 'claude') return { inputUsd: 3, outputUsd: 15 };
  if (agentId === 'codex') return { inputUsd: 2.5, outputUsd: 10 };
  if (agentId === 'gemini' || agentId === 'antigravity') return { inputUsd: 1.25, outputUsd: 10 };
  if (agentId === 'dsh') return { inputUsd: 0.27, outputUsd: 1.1 };
  return DEFAULT_FALLBACK_PRICE;
}

export function estimateRunCostUsd(
  agentId: string,
  model: string | null | undefined,
  inputTokens: number,
  outputTokens: number
): number {
  if (inputTokens <= 0 && outputTokens <= 0) return 0;
  const price = resolveReferencePricing(agentId, model);
  const usd =
    (inputTokens / 1_000_000) * price.inputUsd + (outputTokens / 1_000_000) * price.outputUsd;
  return Number.isFinite(usd) ? usd : 0;
}

function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getRepoName(repoPath: string): string {
  const clean = repoPath.replace(/[\\/]+$/, '');
  if (!clean) return 'Workspace';
  return clean.split(/[\\/]/).pop() || clean;
}

function classifyToolKind(node: EventNode): string {
  const rawAcpKind =
    typeof node.meta?.acpKind === 'string' ? node.meta.acpKind.trim().toLowerCase() : '';
  if (rawAcpKind) return rawAcpKind;
  const title = `${String(node.meta?.toolName ?? '')} ${node.title}`.toLowerCase();
  if (/(read|view|open|cat|ls|list|stat|outline)/.test(title)) return 'read';
  if (/(edit|write|patch|replace|create|delete|modify|save)/.test(title)) return 'edit';
  if (/(exec|run|bash|shell|cmd|command|terminal|powershell|npm|pnpm|git)/.test(title))
    return 'execute';
  if (/(search|grep|find|glob|web|fetch|browse)/.test(title)) return 'search';
  if (/(think|plan|step|focus)/.test(title)) return 'think';
  return 'other';
}

interface CachedRunTreeStats {
  toolKinds: Record<string, number>;
  isDelegation: boolean;
  delegationMode: 'pipeline' | 'parallel' | 'dag' | 'loop' | null;
}

interface CachedTaskTreeFile {
  mtimeMs: number;
  size: number;
  byRunId: Map<string, CachedRunTreeStats>;
}

const taskTreeStatsCache = new Map<string, CachedTaskTreeFile>();

function readTaskTreeStats(treesDir: string, taskId: string): Map<string, CachedRunTreeStats> {
  const filePath = path.join(treesDir, `${taskId}.jsonl`);
  let stat: fs.Stats;
  try {
    stat = fs.statSync(filePath);
  } catch {
    taskTreeStatsCache.delete(taskId);
    return new Map();
  }

  const cached = taskTreeStatsCache.get(taskId);
  if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
    return cached.byRunId;
  }

  const byRunId = new Map<string, CachedRunTreeStats>();
  const ensure = (runId: string): CachedRunTreeStats => {
    let entry = byRunId.get(runId);
    if (!entry) {
      entry = { toolKinds: {}, isDelegation: false, delegationMode: null };
      byRunId.set(runId, entry);
    }
    return entry;
  };

  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const lines = raw.split(/\r?\n/);
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const node = JSON.parse(line) as EventNode;
        if (!node?.runId) continue;
        if (node.type === 'delegation') {
          const st = ensure(node.runId);
          st.isDelegation = true;
          const mode = node.meta?.delegationMode;
          if (mode === 'pipeline' || mode === 'parallel' || mode === 'dag' || mode === 'loop') {
            st.delegationMode = mode;
          }
        } else if (node.type === 'tool_call') {
          const st = ensure(node.runId);
          const kind = classifyToolKind(node);
          st.toolKinds[kind] = (st.toolKinds[kind] ?? 0) + 1;
        }
      } catch {
        // Ignore malformed JSONL lines
      }
    }
  } catch {
    // Ignore read errors
  }

  taskTreeStatsCache.set(taskId, { mtimeMs: stat.mtimeMs, size: stat.size, byRunId });
  return byRunId;
}

function getRangeCutoffMs(range: UsageTimeRange, now: Date): number | null {
  if (range === 'all') return null;
  if (range === 'today') {
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return startOfDay.getTime();
  }
  const days = range === '7d' ? 7 : 30;
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1));
  return start.getTime();
}

export function computeUsageAnalytics(params: {
  runs: Run[];
  tasks: Task[];
  artifacts: Artifact[];
  providers: UnifiedProvider[];
  treesDir: string;
  range?: UsageTimeRange;
  agentId?: string | null;
  repoPath?: string | null;
  now?: Date;
}): UsageAnalyticsResponse {
  const now = params.now ?? new Date();
  const range: UsageTimeRange = params.range ?? '7d';
  const filterAgent = params.agentId?.trim() || null;
  const filterRepo = params.repoPath?.trim() || null;

  const taskById = new Map<string, Task>();
  for (const t of params.tasks) {
    taskById.set(t.id, t);
  }
  const providerById = new Map<string, UnifiedProvider>();
  for (const p of params.providers) {
    providerById.set(p.id, p);
  }

  // Collect all distinct agents and repos across workspace for filter dropdowns
  const availableAgentSet = new Set<string>();
  const availableRepoMap = new Map<string, string>();
  for (const t of params.tasks) {
    if (t.activeAgentId) availableAgentSet.add(t.activeAgentId);
    if (t.repoPath) availableRepoMap.set(t.repoPath, getRepoName(t.repoPath));
  }
  for (const r of params.runs) {
    if (r.agentId) availableAgentSet.add(r.agentId);
  }

  // Base runs filtered by agent & repo (used for 12-week heatmap regardless of range)
  const dimensionRuns = params.runs.filter((r) => {
    if (filterAgent && r.agentId !== filterAgent) return false;
    if (filterRepo) {
      const task = taskById.get(r.taskId);
      if (!task || task.repoPath !== filterRepo) return false;
    }
    return true;
  });

  // Build 84-day (12-week) heatmap aligned to local calendar days
  const heatmapCounts = new Map<string, { runs: number; totalTokens: number }>();
  for (const r of dimensionRuns) {
    const startedMs = Date.parse(r.startedAt);
    if (!Number.isFinite(startedMs)) continue;
    const key = toLocalDateKey(new Date(startedMs));
    const cur = heatmapCounts.get(key) ?? { runs: 0, totalTokens: 0 };
    cur.runs += 1;
    cur.totalTokens += Math.max(0, r.inputTokens ?? 0) + Math.max(0, r.outputTokens ?? 0);
    heatmapCounts.set(key, cur);
  }

  const heatmapRaw: Array<{ date: string; runs: number; totalTokens: number }> = [];
  let maxHeatmapRuns = 0;
  for (let offset = 83; offset >= 0; offset--) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
    const key = toLocalDateKey(day);
    const bucket = heatmapCounts.get(key) ?? { runs: 0, totalTokens: 0 };
    if (bucket.runs > maxHeatmapRuns) maxHeatmapRuns = bucket.runs;
    heatmapRaw.push({ date: key, runs: bucket.runs, totalTokens: bucket.totalTokens });
  }
  const heatmap: UsageHeatmapCell[] = heatmapRaw.map((cell) => {
    let level = 0;
    if (cell.runs > 0 && maxHeatmapRuns > 0) {
      const ratio = cell.runs / maxHeatmapRuns;
      if (ratio >= 0.75) level = 4;
      else if (ratio >= 0.5) level = 3;
      else if (ratio >= 0.25) level = 2;
      else level = 1;
    }
    return { ...cell, level };
  });

  // Filter runs by selected time range
  const cutoffMs = getRangeCutoffMs(range, now);
  const filteredRuns = dimensionRuns.filter((r) => {
    if (cutoffMs === null) return true;
    const startedMs = Date.parse(r.startedAt);
    return Number.isFinite(startedMs) && startedMs >= cutoffMs;
  });

  // Load tree stats for touched tasks only (mtime-cached)
  const touchedTaskIds = new Set<string>();
  for (const r of filteredRuns) touchedTaskIds.add(r.taskId);
  const treeStatsByTask = new Map<string, Map<string, CachedRunTreeStats>>();
  for (const tid of touchedTaskIds) {
    treeStatsByTask.set(tid, readTaskTreeStats(params.treesDir, tid));
  }

  let completedRuns = 0;
  let failedRuns = 0;
  let rateLimitedRuns = 0;
  let cancelledRuns = 0;
  let runningRuns = 0;
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let runsWithTokenTelemetry = 0;
  let estimatedCostUsd = 0;
  let totalDurationMs = 0;
  let durationSampleCount = 0;
  let contextPctSum = 0;
  let contextPctCount = 0;
  let delegatedRunsCount = 0;
  let pipelineDelegationsCount = 0;
  let parallelDelegationsCount = 0;

  const dailyMap = new Map<string, UsageDailyPoint>();
  const agentMap = new Map<
    string,
    {
      runs: number;
      completedRuns: number;
      failedRuns: number;
      rateLimitedRuns: number;
      inputTokens: number;
      outputTokens: number;
      estimatedCostUsd: number;
      totalDurationMs: number;
      durationCount: number;
    }
  >();
  const modelMap = new Map<
    string,
    {
      model: string;
      agentId: string;
      sourceLabel: string;
      isProvider: boolean;
      runs: number;
      inputTokens: number;
      outputTokens: number;
      estimatedCostUsd: number;
      totalDurationMs: number;
      durationCount: number;
    }
  >();
  const repoMap = new Map<
    string,
    {
      repoPath: string;
      repoName: string;
      taskIds: Set<string>;
      runs: number;
      totalTokens: number;
      estimatedCostUsd: number;
      artifactsCount: number;
    }
  >();
  const toolKindMap = new Map<string, number>();
  const transportMap = new Map<string, number>();

  for (const r of filteredRuns) {
    if (r.status === 'completed') completedRuns += 1;
    else if (r.status === 'failed') failedRuns += 1;
    else if (r.status === 'rate_limited') rateLimitedRuns += 1;
    else if (r.status === 'cancelled') cancelledRuns += 1;
    else if (r.status === 'running' || r.status === 'queued') runningRuns += 1;

    const inTok = Math.max(0, r.inputTokens ?? 0);
    const outTok = Math.max(0, r.outputTokens ?? 0);
    const totTok = inTok + outTok;
    if (totTok > 0) {
      runsWithTokenTelemetry += 1;
      totalInputTokens += inTok;
      totalOutputTokens += outTok;
    }

    const runCost = estimateRunCostUsd(r.agentId, r.model, inTok, outTok);
    estimatedCostUsd += runCost;

    const startMs = Date.parse(r.startedAt);
    const endMs = r.endedAt ? Date.parse(r.endedAt) : Number.NaN;
    const durMs =
      Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs
        ? Math.min(endMs - startMs, 6 * 60 * 60 * 1000)
        : 0;
    if (durMs > 0) {
      totalDurationMs += durMs;
      durationSampleCount += 1;
    }

    if (
      typeof r.contextUsedTokens === 'number' &&
      typeof r.contextWindowSize === 'number' &&
      r.contextWindowSize > 0
    ) {
      const pct = Math.min(100, Math.max(0, (r.contextUsedTokens / r.contextWindowSize) * 100));
      contextPctSum += pct;
      contextPctCount += 1;
    }

    // Daily bucket
    if (Number.isFinite(startMs)) {
      const dayKey = toLocalDateKey(new Date(startMs));
      let dp = dailyMap.get(dayKey);
      if (!dp) {
        dp = {
          date: dayKey,
          runs: 0,
          completedRuns: 0,
          failedRuns: 0,
          inputTokens: 0,
          outputTokens: 0,
          totalTokens: 0,
          estimatedCostUsd: 0,
          durationMs: 0
        };
        dailyMap.set(dayKey, dp);
      }
      dp.runs += 1;
      if (r.status === 'completed') dp.completedRuns += 1;
      if (r.status === 'failed' || r.status === 'rate_limited') dp.failedRuns += 1;
      dp.inputTokens += inTok;
      dp.outputTokens += outTok;
      dp.totalTokens += totTok;
      dp.estimatedCostUsd += runCost;
      dp.durationMs += durMs;
    }

    // Agent breakdown
    let ag = agentMap.get(r.agentId);
    if (!ag) {
      ag = {
        runs: 0,
        completedRuns: 0,
        failedRuns: 0,
        rateLimitedRuns: 0,
        inputTokens: 0,
        outputTokens: 0,
        estimatedCostUsd: 0,
        totalDurationMs: 0,
        durationCount: 0
      };
      agentMap.set(r.agentId, ag);
    }
    ag.runs += 1;
    if (r.status === 'completed') ag.completedRuns += 1;
    if (r.status === 'failed') ag.failedRuns += 1;
    if (r.status === 'rate_limited') ag.rateLimitedRuns += 1;
    ag.inputTokens += inTok;
    ag.outputTokens += outTok;
    ag.estimatedCostUsd += runCost;
    if (durMs > 0) {
      ag.totalDurationMs += durMs;
      ag.durationCount += 1;
    }

    // Model + source breakdown
    const isProvider = Boolean(r.profileId?.startsWith('provider:'));
    const provId = isProvider ? r.profileId!.slice('provider:'.length) : null;
    const provName = provId ? (providerById.get(provId)?.name ?? provId) : 'Native';
    const modelName = r.model?.trim() || 'default';
    const modelKey = `${r.agentId}::${modelName}::${provName}`;
    let md = modelMap.get(modelKey);
    if (!md) {
      md = {
        model: modelName,
        agentId: r.agentId,
        sourceLabel: provName,
        isProvider,
        runs: 0,
        inputTokens: 0,
        outputTokens: 0,
        estimatedCostUsd: 0,
        totalDurationMs: 0,
        durationCount: 0
      };
      modelMap.set(modelKey, md);
    }
    md.runs += 1;
    md.inputTokens += inTok;
    md.outputTokens += outTok;
    md.estimatedCostUsd += runCost;
    if (durMs > 0) {
      md.totalDurationMs += durMs;
      md.durationCount += 1;
    }

    // Repo breakdown
    const task = taskById.get(r.taskId);
    if (task?.repoPath) {
      let rp = repoMap.get(task.repoPath);
      if (!rp) {
        rp = {
          repoPath: task.repoPath,
          repoName: getRepoName(task.repoPath),
          taskIds: new Set<string>(),
          runs: 0,
          totalTokens: 0,
          estimatedCostUsd: 0,
          artifactsCount: 0
        };
        repoMap.set(task.repoPath, rp);
      }
      rp.taskIds.add(task.id);
      rp.runs += 1;
      rp.totalTokens += totTok;
      rp.estimatedCostUsd += runCost;
    }

    // Transport breakdown
    const transportKey = r.transportUsed ?? 'unknown';
    transportMap.set(transportKey, (transportMap.get(transportKey) ?? 0) + 1);

    // Event tree stats (tool calls & delegation counts)
    const runTree = treeStatsByTask.get(r.taskId)?.get(r.id);
    if (runTree) {
      if (runTree.isDelegation) {
        delegatedRunsCount += 1;
        if (
          runTree.delegationMode === 'pipeline' ||
          runTree.delegationMode === 'dag' ||
          runTree.delegationMode === 'loop'
        ) {
          pipelineDelegationsCount += 1;
        } else parallelDelegationsCount += 1;
      }
      for (const [kind, cnt] of Object.entries(runTree.toolKinds)) {
        toolKindMap.set(kind, (toolKindMap.get(kind) ?? 0) + cnt);
      }
    }
  }

  // Filter artifacts within range & dimensions
  const filteredRunIds = new Set(filteredRuns.map((r) => r.id));
  let artifactsCount = 0;
  for (const art of params.artifacts) {
    const task = taskById.get(art.taskId);
    if (filterRepo && task?.repoPath !== filterRepo) continue;
    if (filterAgent && !filteredRunIds.has(art.runId)) continue;
    if (cutoffMs !== null) {
      const createdMs = Date.parse(art.createdAt);
      if (!Number.isFinite(createdMs) || createdMs < cutoffMs) continue;
    }
    artifactsCount += 1;
    if (task?.repoPath) {
      const rp = repoMap.get(task.repoPath);
      if (rp) rp.artifactsCount += 1;
    }
  }

  // Count tasks / sessions / worker sub-topics within range & dimensions
  let activeTasksCount = 0;
  let activeSessionsCount = 0;
  let workerSubTopicsCount = 0;
  let isolatedWorktreeWorkersCount = 0;
  for (const t of params.tasks) {
    if (filterAgent && t.activeAgentId !== filterAgent && !touchedTaskIds.has(t.id)) continue;
    if (filterRepo && t.repoPath !== filterRepo) continue;
    if (cutoffMs !== null) {
      const updatedMs = Date.parse(t.updatedAt);
      const createdMs = Date.parse(t.createdAt);
      const inRange =
        (Number.isFinite(updatedMs) && updatedMs >= cutoffMs) ||
        (Number.isFinite(createdMs) && createdMs >= cutoffMs) ||
        touchedTaskIds.has(t.id);
      if (!inRange) continue;
    }
    if (t.kind === 'session') activeSessionsCount += 1;
    else activeTasksCount += 1;

    if (t.parentTaskId) {
      workerSubTopicsCount += 1;
      if (t.worktreeMode === 'isolated') {
        isolatedWorktreeWorkersCount += 1;
      }
    }
  }

  // Build continuous daily series for fixed windows (7d / 30d / today), sorted chronologically
  const daily: UsageDailyPoint[] = [];
  if (range === 'today' || range === '7d' || range === '30d') {
    const span = range === 'today' ? 1 : range === '7d' ? 7 : 30;
    for (let offset = span - 1; offset >= 0; offset--) {
      const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
      const key = toLocalDateKey(day);
      const existing = dailyMap.get(key);
      daily.push(
        existing
          ? { ...existing, estimatedCostUsd: Number(existing.estimatedCostUsd.toFixed(4)) }
          : {
              date: key,
              runs: 0,
              completedRuns: 0,
              failedRuns: 0,
              inputTokens: 0,
              outputTokens: 0,
              totalTokens: 0,
              estimatedCostUsd: 0,
              durationMs: 0
            }
      );
    }
  } else {
    const sortedKeys = [...dailyMap.keys()].sort();
    for (const key of sortedKeys) {
      const item = dailyMap.get(key)!;
      daily.push({
        ...item,
        estimatedCostUsd: Number(item.estimatedCostUsd.toFixed(4))
      });
    }
  }

  const finishedCount = completedRuns + failedRuns + rateLimitedRuns;
  const successRate =
    finishedCount > 0 ? Number(((completedRuns / finishedCount) * 100).toFixed(1)) : 0;

  const byAgent: UsageAgentBreakdown[] = [...agentMap.entries()]
    .map(([agentId, st]) => {
      const agFinished = st.completedRuns + st.failedRuns + st.rateLimitedRuns;
      return {
        agentId,
        runs: st.runs,
        completedRuns: st.completedRuns,
        failedRuns: st.failedRuns,
        rateLimitedRuns: st.rateLimitedRuns,
        successRate:
          agFinished > 0 ? Number(((st.completedRuns / agFinished) * 100).toFixed(1)) : 0,
        inputTokens: st.inputTokens,
        outputTokens: st.outputTokens,
        totalTokens: st.inputTokens + st.outputTokens,
        estimatedCostUsd: Number(st.estimatedCostUsd.toFixed(4)),
        totalDurationMs: st.totalDurationMs,
        avgDurationMs: st.durationCount > 0 ? Math.round(st.totalDurationMs / st.durationCount) : 0
      };
    })
    .sort((a, b) => b.runs - a.runs || b.totalTokens - a.totalTokens);

  const byModel: UsageModelBreakdown[] = [...modelMap.values()]
    .map((m) => ({
      model: m.model,
      agentId: m.agentId,
      sourceLabel: m.sourceLabel,
      isProvider: m.isProvider,
      runs: m.runs,
      inputTokens: m.inputTokens,
      outputTokens: m.outputTokens,
      totalTokens: m.inputTokens + m.outputTokens,
      estimatedCostUsd: Number(m.estimatedCostUsd.toFixed(4)),
      avgDurationMs: m.durationCount > 0 ? Math.round(m.totalDurationMs / m.durationCount) : 0
    }))
    .sort((a, b) => b.totalTokens - a.totalTokens || b.runs - a.runs)
    .slice(0, 14);

  const byRepo: UsageRepoBreakdown[] = [...repoMap.values()]
    .map((rp) => ({
      repoPath: rp.repoPath,
      repoName: rp.repoName,
      tasksCount: rp.taskIds.size,
      runs: rp.runs,
      totalTokens: rp.totalTokens,
      estimatedCostUsd: Number(rp.estimatedCostUsd.toFixed(4)),
      artifactsCount: rp.artifactsCount
    }))
    .sort((a, b) => b.runs - a.runs || b.totalTokens - a.totalTokens)
    .slice(0, 12);

  const byToolKind: UsageToolKindBreakdown[] = [...toolKindMap.entries()]
    .map(([kind, count]) => ({ kind, count }))
    .sort((a, b) => b.count - a.count);

  const byTransport: UsageTransportBreakdown[] = [...transportMap.entries()]
    .map(([transport, runs]) => ({ transport, runs }))
    .sort((a, b) => b.runs - a.runs);

  const roundedUsd = Number(estimatedCostUsd.toFixed(4));
  const roundedCny = Number((estimatedCostUsd * USD_TO_CNY_RATE).toFixed(2));

  return {
    range,
    generatedAt: now.toISOString(),
    exchangeRateUsdToCny: USD_TO_CNY_RATE,
    availableAgents: [...availableAgentSet].sort(),
    availableRepos: [...availableRepoMap.entries()]
      .map(([repoPath, repoName]) => ({ repoPath, repoName }))
      .sort((a, b) => a.repoName.localeCompare(b.repoName)),
    summary: {
      totalRuns: filteredRuns.length,
      completedRuns,
      failedRuns,
      rateLimitedRuns,
      cancelledRuns,
      runningRuns,
      successRate,
      totalInputTokens,
      totalOutputTokens,
      totalTokens: totalInputTokens + totalOutputTokens,
      runsWithTokenTelemetry,
      estimatedCostUsd: roundedUsd,
      estimatedCostCny: roundedCny,
      totalDurationMs,
      avgDurationMs:
        durationSampleCount > 0 ? Math.round(totalDurationMs / durationSampleCount) : 0,
      avgContextUsagePercent:
        contextPctCount > 0 ? Number((contextPctSum / contextPctCount).toFixed(1)) : null,
      activeTasksCount,
      activeSessionsCount,
      artifactsCount,
      delegatedRunsCount,
      pipelineDelegationsCount,
      parallelDelegationsCount,
      workerSubTopicsCount,
      isolatedWorktreeWorkersCount
    },
    daily,
    heatmap,
    byAgent,
    byModel,
    byRepo,
    byToolKind,
    byTransport
  };
}
