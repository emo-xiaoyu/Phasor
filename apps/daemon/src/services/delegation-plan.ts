export type DelegationMode = 'parallel' | 'pipeline' | 'dag' | 'loop';
export type DelegationSelectionSource = 'explicit' | 'auto';
export type LoopCriticVerdict = 'pass' | 'revise';

export const DEFAULT_LOOP_MAX_ROUNDS = 3;
export const MAX_LOOP_MAX_ROUNDS = 5;

export function clampLoopMaxRounds(raw?: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return DEFAULT_LOOP_MAX_ROUNDS;
  return Math.max(1, Math.min(MAX_LOOP_MAX_ROUNDS, Math.round(raw)));
}

/**
 * Evaluates a critic/reviewer step's output to decide whether a bounded loop
 * has passed or should feed back into another revision round.
 */
export function evaluateLoopCriticVerdict(rawReport: string): LoopCriticVerdict {
  const text = rawReport.trim();
  if (!text) return 'pass';

  // 1. Explicit structured VERDICT markers (prefer the last occurrence in case prompt examples are quoted)
  const verdictMatches = [
    ...text.matchAll(
      /\bVERDICT\s*[:：]\s*(PASS|APPROVED|LGTM|REVISE|FAIL|FAILED|REJECT|NEEDS[_\s-]?CHANGES|FIX)\b/gi
    )
  ];
  if (verdictMatches.length > 0) {
    const lastVerdict = verdictMatches[verdictMatches.length - 1][1].toUpperCase();
    return lastVerdict === 'PASS' || lastVerdict === 'APPROVED' || lastVerdict === 'LGTM'
      ? 'pass'
      : 'revise';
  }

  // 2. Fallback heuristic on the tail conclusion
  const tail = text.slice(-1200);
  const explicitFail =
    /(审查未通过|评审未通过|验收未通过|测试失败|单测失败|未能通过|需要修复|仍存在.{0,8}问题|请修复以下问题|changes requested|tests? failed|needs revision|do not merge)/i.test(
      tail
    );
  const explicitPass =
    /(审查通过|评审通过|验收通过|全部通过|测试通过|单测通过|无问题|没有发现问题|未发现问题|可以合并|\bLGTM\b|\ball tests? pass(?:ed)?\b|\bno issues found\b|\bapproved\b)/i.test(
      tail
    );
  if (explicitFail && !explicitPass) return 'revise';
  if (explicitPass) return 'pass';
  return 'pass';
}

/**
 * Detects unambiguous explicit user topology directives so explicit instructions
 * always take precedence over heuristic or autonomous coordinator guesses.
 */
export function detectExplicitDelegationMode(text: string): DelegationMode | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  // 0. Explicit bounded loop / critic / debate directives
  if (
    /(迭代闭环|对抗审查|循环审查|循环修复|写.{0,8}审.{0,8}循环|回炉修复|交叉互评|多引擎辩论|bounded\s+loop|critic\s+loop|review\s+loop|iterative\s+loop)/i.test(
      trimmed
    )
  ) {
    return 'loop';
  }

  // 1. Explicit mixed fan-out / fan-in / diamond DAG directives (check before pure parallel/pipeline)
  if (
    /(先并后串|先并行.{0,24}(再|然后|最后|汇总|汇聚|合并|总结)|先串后并|先.{0,16}再并行|菱形|阶段汇聚|分阶段.{0,12}(并行|汇聚)|fan[-\s]?out.{0,20}fan[-\s]?in|diamond\s+(?:dag|workflow|convergence|pipeline))/i.test(
      trimmed
    )
  ) {
    return 'dag';
  }

  // 2. Explicit pure parallel directives
  if (
    /(全部并行|纯并行|并行执行|并行运行|并发执行|同时并行|一起并行|同时执行|同时运行|\bin\s+parallel\b|\brun\s+concurrently\b|\ball\s+parallel\b)/i.test(
      trimmed
    )
  ) {
    return 'parallel';
  }

  // 3. Explicit pure sequential pipeline directives (avoid false positives on "CI pipeline")
  if (
    /(严格串行|全部串行|纯串行|串行执行|串行运行|串行|流水线(?:执行|运行|模式|调度|委派)|依次执行|依次|逐个执行|逐个|按顺序|顺序执行|一个接一个|\bsequential(?:ly)?\b|\bin\s+sequence\b|\bone\s+by\s+one\b|\b(?:run|execute|dispatch)\s+(?:as\s+a\s+|in\s+)?pipeline\b)/i.test(
      trimmed
    )
  ) {
    return 'pipeline';
  }

  return null;
}

export interface DelegationStepInput {
  rawMention: string;
  body: string;
  id?: string;
  dependsOn?: string[];
  model?: string | null;
  capability?: 'readOnly' | 'write';
  ref?: string;
}

export interface NormalizedDelegationStep extends DelegationStepInput {
  stepId: string;
  stepIndex: number;
  stageIndex: number;
  dependsOnStepIds: string[];
  dependsOnStepNumbers: number[];
}

export interface NormalizedDelegationPlan {
  mode: DelegationMode;
  steps: NormalizedDelegationStep[];
  stageCount: number;
}

/**
 * Normalizes a delegation batch into an acyclic, stage-indexed dependency plan.
 * Supports:
 * - Pure parallel (all steps stage 0, no dependencies)
 * - Pure sequential pipeline (step i depends on step i-1)
 * - Staged fan-out / fan-in and diamond DAGs via explicit `id` + `dependsOn`
 *
 * Any unknown dependency references are ignored and any accidental cycle edges
 * are deterministically broken so a batch can never deadlock.
 */
export function normalizeDelegationPlan(
  requestedMode: DelegationMode | null | undefined,
  rawSteps: DelegationStepInput[]
): NormalizedDelegationPlan {
  if (rawSteps.length === 0) {
    return { mode: 'parallel', steps: [], stageCount: 0 };
  }

  // 1. Assign stable unique stepIds and build flexible alias lookup
  const usedIds = new Set<string>();
  const stepIds: string[] = [];
  const aliasToIndex = new Map<string, number>();

  for (let i = 0; i < rawSteps.length; i++) {
    const step = rawSteps[i];
    const baseCandidate = (step.id?.trim() || step.ref?.trim() || `step-${i + 1}`).replace(
      /\s+/g,
      '-'
    );
    let canonical = baseCandidate;
    if (usedIds.has(canonical.toLowerCase())) {
      canonical = `${baseCandidate}-${i + 1}`;
    }
    usedIds.add(canonical.toLowerCase());
    stepIds.push(canonical);

    const registerAlias = (alias?: string) => {
      const trimmed = alias?.trim().toLowerCase();
      if (trimmed && !aliasToIndex.has(trimmed)) {
        aliasToIndex.set(trimmed, i);
      }
    };
    registerAlias(canonical);
    registerAlias(step.id);
    registerAlias(step.ref);
    registerAlias(`step-${i + 1}`);
    registerAlias(`step_${i + 1}`);
    registerAlias(`${i + 1}`);
  }

  const hasExplicitDeps = rawSteps.some(
    (s) =>
      Array.isArray(s.dependsOn) &&
      s.dependsOn.some((d) => typeof d === 'string' && d.trim().length > 0)
  );

  // 2. Build dependency index lists
  const depIndicesPerStep: number[][] = rawSteps.map(() => []);

  if (hasExplicitDeps || requestedMode === 'dag') {
    for (let i = 0; i < rawSteps.length; i++) {
      const rawDeps = Array.isArray(rawSteps[i].dependsOn) ? rawSteps[i].dependsOn! : [];
      const seen = new Set<number>();
      for (const depToken of rawDeps) {
        if (typeof depToken !== 'string') continue;
        const normalized = depToken.trim().toLowerCase();
        if (!normalized) continue;
        const targetIdx = aliasToIndex.get(normalized);
        if (targetIdx === undefined || targetIdx === i || seen.has(targetIdx)) continue;
        seen.add(targetIdx);
        depIndicesPerStep[i].push(targetIdx);
      }
      depIndicesPerStep[i].sort((a, b) => a - b);
    }

    // 3. Validate acyclicity via Kahn's topological sort; break any cycle deterministically
    const inDegree = depIndicesPerStep.map((deps) => deps.length);
    const dependents: number[][] = rawSteps.map(() => []);
    for (let i = 0; i < depIndicesPerStep.length; i++) {
      for (const dep of depIndicesPerStep[i]) {
        dependents[dep].push(i);
      }
    }
    const queue: number[] = [];
    for (let i = 0; i < inDegree.length; i++) {
      if (inDegree[i] === 0) queue.push(i);
    }
    let visitedCount = 0;
    const visited = new Set<number>();
    while (queue.length > 0) {
      const cur = queue.shift()!;
      visited.add(cur);
      visitedCount++;
      for (const next of dependents[cur]) {
        inDegree[next]--;
        if (inDegree[next] === 0) queue.push(next);
      }
    }

    if (visitedCount < rawSteps.length) {
      // Break cycles by dropping any dependency pointing to a later step index on unvisited nodes
      for (let i = 0; i < rawSteps.length; i++) {
        if (!visited.has(i)) {
          depIndicesPerStep[i] = depIndicesPerStep[i].filter((depIdx) => depIdx < i);
        }
      }
    }
  } else if ((requestedMode === 'pipeline' || requestedMode === 'loop') && rawSteps.length >= 2) {
    for (let i = 1; i < rawSteps.length; i++) {
      depIndicesPerStep[i] = [i - 1];
    }
  }

  // 4. Compute topological stageIndex for each step (0 = root stage, 1+ = max(dep stage) + 1)
  const stageIndexByStep = new Array<number>(rawSteps.length).fill(-1);
  const computeStage = (idx: number, stack: Set<number>): number => {
    if (stageIndexByStep[idx] >= 0) return stageIndexByStep[idx];
    if (stack.has(idx)) return 0;
    stack.add(idx);
    const deps = depIndicesPerStep[idx];
    let stage = 0;
    for (const depIdx of deps) {
      stage = Math.max(stage, computeStage(depIdx, stack) + 1);
    }
    stack.delete(idx);
    stageIndexByStep[idx] = stage;
    return stage;
  };
  for (let i = 0; i < rawSteps.length; i++) {
    computeStage(i, new Set());
  }

  const normalizedSteps: NormalizedDelegationStep[] = rawSteps.map((step, i) => ({
    ...step,
    stepId: stepIds[i],
    stepIndex: i,
    stageIndex: stageIndexByStep[i],
    dependsOnStepIds: depIndicesPerStep[i].map((depIdx) => stepIds[depIdx]),
    dependsOnStepNumbers: depIndicesPerStep[i].map((depIdx) => depIdx + 1)
  }));

  const maxStage = normalizedSteps.reduce((acc, s) => Math.max(acc, s.stageIndex), 0);
  const stageCount = maxStage + 1;

  // 5. Canonicalize effective mode so pure parallel/pipeline stay crisp & simple
  let effectiveMode: DelegationMode;
  if (normalizedSteps.length <= 1) {
    effectiveMode = 'parallel';
  } else if (requestedMode === 'loop') {
    effectiveMode = 'loop';
  } else {
    const anyDeps = normalizedSteps.some((s) => s.dependsOnStepIds.length > 0);
    if (!anyDeps) {
      effectiveMode = 'parallel';
    } else {
      const isStrictLinearPipeline =
        stageCount === normalizedSteps.length &&
        normalizedSteps.every((s, idx) =>
          idx === 0
            ? s.dependsOnStepIds.length === 0
            : s.dependsOnStepIds.length === 1 &&
              s.dependsOnStepIds[0] === normalizedSteps[idx - 1].stepId
        );
      effectiveMode = isStrictLinearPipeline ? 'pipeline' : 'dag';
    }
  }

  return {
    mode: effectiveMode,
    steps: normalizedSteps,
    stageCount
  };
}
