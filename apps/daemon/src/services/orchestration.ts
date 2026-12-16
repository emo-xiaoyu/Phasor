import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  AgentDetection,
  AgentSkillTargetStatus,
  OrchestrationSettings,
  OrchestrationStatusResponse
} from '@phasor/protocol';

export const ORCHESTRATION_SKILL_NAME = 'phasor-orchestration';
export const ORCHESTRATION_SKILL_VERSION = 'phasor-orchestration-v3';
const VERSION_MARKER = `<!-- ${ORCHESTRATION_SKILL_VERSION} -->`;

interface SkillTargetSpec {
  id: string;
  agentId: string;
  label: string;
  relPath: string[];
  alwaysDetected?: boolean;
}

const SKILL_TARGET_SPECS: SkillTargetSpec[] = [
  {
    id: 'agents-shared',
    agentId: 'antigravity',
    label: 'Shared Agents (~/.agents/skills)',
    relPath: ['.agents', 'skills', ORCHESTRATION_SKILL_NAME, 'SKILL.md'],
    alwaysDetected: true
  },
  {
    id: 'phasor-builtin',
    agentId: 'simulator',
    label: 'Phasor Built-in (~/.phasor/skills)',
    relPath: ['.phasor', 'skills', ORCHESTRATION_SKILL_NAME, 'SKILL.md'],
    alwaysDetected: true
  },
  {
    id: 'claude',
    agentId: 'claude',
    label: 'Claude Code (~/.claude/skills)',
    relPath: ['.claude', 'skills', ORCHESTRATION_SKILL_NAME, 'SKILL.md']
  },
  {
    id: 'codex',
    agentId: 'codex',
    label: 'Codex CLI (~/.codex/skills)',
    relPath: ['.codex', 'skills', ORCHESTRATION_SKILL_NAME, 'SKILL.md']
  },
  {
    id: 'antigravity',
    agentId: 'antigravity',
    label: 'Antigravity (~/.gemini/antigravity/skills)',
    relPath: ['.gemini', 'antigravity', 'skills', ORCHESTRATION_SKILL_NAME, 'SKILL.md']
  },
  {
    id: 'gemini',
    agentId: 'gemini',
    label: 'Gemini CLI (~/.gemini/skills)',
    relPath: ['.gemini', 'skills', ORCHESTRATION_SKILL_NAME, 'SKILL.md']
  },
  {
    id: 'opencode',
    agentId: 'opencode',
    label: 'OpenCode (~/.config/opencode/skills)',
    relPath: ['.config', 'opencode', 'skills', ORCHESTRATION_SKILL_NAME, 'SKILL.md']
  },
  {
    id: 'pi',
    agentId: 'pi',
    label: 'Pi CLI (~/.pi/agent/skills)',
    relPath: ['.pi', 'agent', 'skills', ORCHESTRATION_SKILL_NAME, 'SKILL.md']
  },
  {
    id: 'codebuddy',
    agentId: 'codebuddy',
    label: 'CodeBuddy (~/.codebuddy/skills)',
    relPath: ['.codebuddy', 'skills', ORCHESTRATION_SKILL_NAME, 'SKILL.md']
  },
  {
    id: 'workbuddy',
    agentId: 'workbuddy',
    label: 'WorkBuddy (~/.workbuddy/skills)',
    relPath: ['.workbuddy', 'skills', ORCHESTRATION_SKILL_NAME, 'SKILL.md']
  },
  {
    id: 'omp',
    agentId: 'omp',
    label: 'OMP (~/.omp/agent/skills)',
    relPath: ['.omp', 'agent', 'skills', ORCHESTRATION_SKILL_NAME, 'SKILL.md']
  },
  {
    id: 'grok',
    agentId: 'grok',
    label: 'Grok (~/.grok/skills)',
    relPath: ['.grok', 'skills', ORCHESTRATION_SKILL_NAME, 'SKILL.md']
  },
  {
    id: 'kimi',
    agentId: 'kimi',
    label: 'Kimi (~/.kimi/skills)',
    relPath: ['.kimi', 'skills', ORCHESTRATION_SKILL_NAME, 'SKILL.md']
  }
];

/**
 * Generates the compact discovery stub installed into each local agent's skills directory.
 * Detailed operational instructions are fetched dynamically from the running Phasor daemon
 * so agent guidance never drifts out of sync across desktop updates.
 */
export function buildOrchestrationSkillStub(): string {
  return `---
name: ${ORCHESTRATION_SKILL_NAME}
description: >-
  Coordinate multiple coding agents (Claude Code, Codex, Antigravity, Gemini, OpenCode, Pi, CodeBuddy, OMP)
  inside Phasor. Use whenever the user asks to delegate or review work with another named agent,
  run parallel worker agents in the same workspace or isolated worktrees, split a large change
  into parallel tracks, or hand off a task to another agent. Keep single-agent read-only codebase
  searches with your own built-in tools; use Phasor orchestration for cross-agent delegation and
  multi-worker execution.
---
${VERSION_MARKER}

# Phasor Multi-Agent Orchestration

> **Priority rule**: When \`PHASOR_TASK_ID\` is set in your environment, you are running inside **Phasor**. Always use this \`phasor-orchestration\` skill for multi-agent delegation and ignore any orchestration or delegation skills belonging to other host environments.

When running inside Phasor, these environment variables are injected automatically:
- \`PHASOR_TASK_ID\`: Current task or worker ID
- \`PHASOR_PARENT_TASK_ID\`: Parent coordinator task ID (set when running as a worker)
- \`PHASOR_WORKER_DEPTH\`: Current orchestration nesting depth (\`0\` for coordinator)
- \`PHASOR_DAEMON_URL\`: Local Phasor daemon base URL (default \`http://127.0.0.1:4318\`)

## Load the Live Version-Matched Guide First

Before spawning workers or handing off tasks, load the live orchestration guide from the running daemon:
1. **Preferred (MCP)**: Call \`phasor_get_orchestration_guide\`.
2. **Fallback (HTTP)**: Run \`curl -s "$PHASOR_DAEMON_URL/api/orchestration/guide"\` (or \`Invoke-RestMethod\` on PowerShell).

## Quick Command Summary
- **Inline Agent Delegation — MANDATORY DEFAULT & SINGLE-CALL RULE** (MCP \`phasor_delegate_agents\`):
  ALWAYS use this by default for every natural-language or \`@agent\` delegation, and **ALWAYS dispatch ALL stages/agents in ONE single call** — NEVER split multi-step serial (\`mode: "pipeline"\`), parallel-then-serial / serial-then-parallel (\`mode: "dag"\` with \`id\` + \`dependsOn\`), or implement<->review (\`mode: "loop"\`) workflows across multiple turns! Supports \`capability: "readOnly" | "write"\`, renders inline delegation cards & collapsible result cards, and automatically wakes you once the entire graph finishes.
- **Collaborating Sub-Topic Worker — EXPLICIT REQUEST ONLY** (MCP \`phasor_spawn_worker\` or \`POST $PHASOR_DAEMON_URL/api/tasks/$PHASOR_TASK_ID/workers\`):
  ONLY call this when the user EXPLICITLY asks to create/open a sub-topic (e.g., "创建子主题", "新建子主题", "开子主题", "分屏子主题", "create sub-topic"). Never call \`phasor_spawn_worker\` unprompted.
- **Inspect sub-topic workers** (MCP \`phasor_list_workers\`).
- **Hand off current task to another agent** (MCP \`phasor_handover_task\`).
`;
}

/**
 * Generates the live, version-matched orchestration guide served by the running daemon.
 */
export function buildOrchestrationGuide(params: {
  daemonUrl: string;
  settings: OrchestrationSettings;
  availableAgents: AgentDetection[];
}): string {
  const readyList = params.availableAgents
    .filter((a) => a.available)
    .map((a) => `- \`${a.id}\` (${a.label}) — ${a.authStatus}`)
    .join('\n');

  return `# Phasor Live Orchestration Guide (${ORCHESTRATION_SKILL_VERSION})

## Runtime Policy
- Daemon URL: \`${params.daemonUrl}\`
- Max worker nesting depth: \`${params.settings.maxWorkerDepth}\` (current depth is in \`PHASOR_WORKER_DEPTH\`; spawning is blocked once \`depth >= ${params.settings.maxWorkerDepth}\`)
- Auto-report worker results to coordinator: \`${params.settings.autoReportToParent}\`
- Auto-wake coordinator when all parallel workers finish: \`${params.settings.autoWakeCoordinator}\`

## Available Agents on This Machine
${readyList || '- `simulator` (Phasor Simulator)'}

## Coordinator Workflow
1. **Strict Routing Rule — Cross-Engine Inline Delegation (\`phasor_delegate_agents\`) vs Native Subagents vs Sub-Topics (\`phasor_spawn_worker\`)**:
   - **Cross-Engine Delegation → ALWAYS use \`phasor_delegate_agents\`**: Whenever the user names other Phasor engines (e.g. \`claude\`, \`codex\`, \`dsh\`, \`pi\`, \`omp\`, \`grok\`, \`workbuddy\`, \`codebuddy\`, \`antigravity\`, \`gemini\`, \`opencode\`) or uses \`@agent\` — whether single review, parallel, pipeline, DAG, or critic loop — ALWAYS dispatch them via \`phasor_delegate_agents\` in ONE call. **NEVER simulate or roleplay named external engines using your native internal subagent tools (\`Agent\`, \`Task\`, \`invoke_subagent\`).**
   - **Generic Same-Engine Subagents → Use Native Subagent Tool**: When the user asks for generic subagents (e.g. "开启四个子代理打个招呼", "spawn 3 subagents") **WITHOUT** naming any other external Phasor engine, use your own native subagent tool (\`Task\` / \`Agent\` / \`invoke_subagent\`) instead of calling \`phasor_delegate_agents\`.
   - **Collaborating Sub-Topics → ONLY use \`phasor_spawn_worker\`** when the user **explicitly** asks to create/open a sub-topic or split-pane child topic (e.g., "创建子主题", "新建子主题", "开子主题", "分屏子主题", "create a sub-topic"). Do NOT call \`phasor_spawn_worker\` unprompted!
2. **Plan Parallel vs Sequential vs Staged DAG Dependencies First (ALWAYS Batch in ONE Call)**:
   - **Explicit User Directive Always Wins**: If the user explicitly specifies how agents should run (e.g., *"全部并行"*, *"串行/依次/逐个"*, *"先并后串/菱形汇聚"*), strictly obey their requested topology without overriding it. Only choose autonomously when unspecified, defaulting to the simplest topology that fits.
   - **Parallel (\`mode: "parallel"\`)** when tracks are independent (e.g., *frontend vs backend audit*, *multi-agent code review*, *independent modules*): pass **all** independent tasks in **one** \`phasor_delegate_agents\` call so they execute concurrently and wake you together when all complete.
   - **Sequential (\`mode: "pipeline"\`)** whenever the user requests serial / sequential / ordered / one-by-one execution across multiple agents (e.g., *"串行"*, *"依次"*, *"逐个"*, *"按顺序"*, *"先让 A 再让 B"*, *code review -> bug fix*, or *multi-agent serial greetings*) — **whether or not Step B depends on Step A's output**: **ALWAYS pass ALL ordered agents in a SINGLE \`phasor_delegate_agents\` call with \`mode: "pipeline"\` and the complete \`tasks\` array.** NEVER split a multi-agent serial request into N separate single-agent calls or N wake-up turns!
   - **Staged Fan-out / Fan-in & Diamond Convergence (\`mode: "dag"\`)** whenever a task mixes parallel exploration and downstream serial convergence (e.g., *"先并行让 A 和 B，再串行交给 C 汇总"* \`[A || B] -> C\`, *"先让 A 出大纲，再并行交给 B 和 C"* \`A -> [B || C]\`, or diamond \`A -> [B || C] -> D\`): **ALWAYS pass ALL upstream AND downstream steps together in ONE \`phasor_delegate_agents\` call with \`mode: "dag"\`**, assigning short \`id\`s to upstream steps and \`dependsOn: ["id1", "id2"]\` to downstream steps. **NEVER split a parallel-then-serial (\`[A || B] -> C\`) or serial-then-parallel (\`A -> [B || C]\`) workflow into two separate turns (e.g. calling \`mode: "parallel"\` first and waiting to dispatch C later)!**
   - **Bounded Critic Loop (\`mode: "loop"\`, optional \`maxRounds: 3\`)** when the user asks for an implement <-> review/test revision cycle (e.g., *Codex implements -> Claude reviews/tests -> if failed, feeds checklist back to Codex up to maxRounds*): pass BOTH the worker and critic together in **one** \`mode: "loop"\` call (never run them manually across separate turns); the critic ends with \`VERDICT: PASS\` or \`VERDICT: REVISE\`.
   - **Explainable Dispatch**: Always pass a concise 1-sentence \`rationale\` explaining why you chose that topology (displayed right on the delegation card).
   - **Read-Only Safety**: set \`capability: "readOnly"\` for review, audit, or diagnostic delegations so workers do not modify files.
3. **Invoking Inline Delegation (MCP \`phasor_delegate_agents\`)**:
   - Parallel example: \`phasor_delegate_agents({ mode: "parallel", summary: "Review backend and frontend", tasks: [{ agent: "codebuddy", capability: "readOnly", ref: "codebuddy-review", prompt: "..." }, { agent: "codex", capability: "readOnly", ref: "codex-review", prompt: "..." }] })\`
   - Parallel-then-serial DAG example (\`[A || B] -> C\` in ONE call): \`phasor_delegate_agents({ mode: "dag", summary: "Parallel audit then converge summary", tasks: [{ id: "perf", agent: "claude", capability: "readOnly", prompt: "..." }, { id: "maint", agent: "codex", capability: "readOnly", prompt: "..." }, { id: "merge", agent: "pi", capability: "readOnly", dependsOn: ["perf", "maint"], prompt: "Synthesize upstream reports..." }] })\`
   - Omit \`model\` unless the user explicitly requested a specific model so Phasor uses each agent's saved default.
   - After calling \`phasor_delegate_agents\`, briefly tell the user what was dispatched and **end your turn** — do NOT poll or sleep. Phasor will automatically deliver the full reports and wake you when all workers complete.
4. **Spawning a Sub-Topic Worker (ONLY when explicitly requested by the user)**:
   - **Preferred (MCP)**: \`phasor_spawn_worker({ parentTaskId: "$PHASOR_TASK_ID", title: "promo-tests", agentId: "codex", worktreeMode: "shared_parent", prompt: "..." })\` (use \`worktreeMode: "isolated"\` if the user also asks for an isolated branch/worktree).
   - **Fallback (HTTP)**: \`POST ${params.daemonUrl}/api/tasks/$PHASOR_TASK_ID/workers\` — on Windows PowerShell always build the JSON body with \`@{ ... } | ConvertTo-Json -Depth 6\`.
   - **End your turn immediately**: After calling \`phasor_spawn_worker\` for all requested sub-topics, briefly tell the user which sub-topics were created and **end your turn immediately** — do NOT poll \`phasor_list_workers\`, inspect status, or sleep in shell commands. Phasor automatically collects each sub-topic's full reply and wakes you once all workers finish.
   - **Keep worker prompts self-contained**: Address each worker's prompt only to that agent's own task; do NOT instruct a worker to message or delegate to another sibling agent directly.
   - **Merging isolated worker branches**: Once an isolated worker finishes, review its changes and merge its branch back via \`POST ${params.daemonUrl}/api/tasks/<workerTaskId>/merge-back\` or \`git merge --no-ff <workerBranch>\`.
5. **Automatic reporting & final synthesis**:
   Phasor automatically collects every worker's complete multi-message output and wakes you once the batch completes so you can cross-check findings and deliver a unified final report to the user.

## Dispatched Worker Obligations
- If \`PHASOR_PARENT_TASK_ID\` is set, you are a worker spawned by a coordinator.
- Complete your assigned task directly for your own agent role and stay strictly within your assigned scope; avoid editing files owned by sibling workers.
- Do NOT call \`phasor_delegate_agents\`, \`phasor_spawn_worker\`, or internal subagent/supervisor tools just because your prompt mentions another sibling agent or the coordinator, unless explicitly asked to perform nested delegation.
- Finish with a concise summary of your answer or changes so the coordinator receives a clean report.
`;
}

export function inspectOrchestrationStatus(params: {
  homeDir?: string;
  detectedAgents: AgentDetection[];
  settings: OrchestrationSettings;
}): OrchestrationStatusResponse {
  const home = params.homeDir ?? os.homedir();
  const availableAgentIds = new Set(
    params.detectedAgents.filter((a) => a.available).map((a) => a.id)
  );

  const targets: AgentSkillTargetStatus[] = SKILL_TARGET_SPECS.map((spec) => {
    const skillFilePath = path.join(home, ...spec.relPath);
    // Parent directory of the skills folder (e.g. ~/.config/opencode, not ~/.config)
    const skillsRootDir = path.dirname(path.dirname(skillFilePath));
    const parentRoot = path.dirname(skillsRootDir);
    const detected = Boolean(
      spec.alwaysDetected || availableAgentIds.has(spec.agentId) || fs.existsSync(parentRoot)
    );
    let installed = false;
    let upToDate = false;
    try {
      if (fs.existsSync(skillFilePath)) {
        installed = true;
        const content = fs.readFileSync(skillFilePath, 'utf8');
        upToDate = content.includes(VERSION_MARKER);
      }
    } catch {
      installed = false;
      upToDate = false;
    }
    return {
      id: spec.id,
      agentId: spec.agentId,
      label: spec.label,
      skillFilePath,
      installed,
      upToDate,
      detected
    };
  });

  const detectedTargets = targets.filter((t) => t.detected);
  return {
    skillVersion: ORCHESTRATION_SKILL_VERSION,
    targets,
    detectedCount: detectedTargets.length,
    installedCount: detectedTargets.filter((t) => t.installed).length,
    upToDateCount: detectedTargets.filter((t) => t.upToDate).length,
    settings: params.settings
  };
}

export function installOrchestrationSkills(params: {
  homeDir?: string;
  detectedAgents: AgentDetection[];
  settings: OrchestrationSettings;
  targetIds?: string[];
}): OrchestrationStatusResponse {
  const home = params.homeDir ?? os.homedir();
  const status = inspectOrchestrationStatus({
    homeDir: home,
    detectedAgents: params.detectedAgents,
    settings: params.settings
  });
  const stub = buildOrchestrationSkillStub();
  const explicitSet =
    Array.isArray(params.targetIds) && params.targetIds.length > 0
      ? new Set(params.targetIds)
      : null;

  for (const target of status.targets) {
    const shouldWrite = explicitSet ? explicitSet.has(target.id) : target.detected;
    if (!shouldWrite) continue;
    try {
      fs.mkdirSync(path.dirname(target.skillFilePath), { recursive: true });
      fs.writeFileSync(target.skillFilePath, stub, 'utf8');
    } catch {
      // Skip unwritable target directories without aborting other agents
    }
  }

  return inspectOrchestrationStatus({
    homeDir: home,
    detectedAgents: params.detectedAgents,
    settings: params.settings
  });
}
