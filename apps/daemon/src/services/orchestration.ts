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
export const ORCHESTRATION_SKILL_VERSION = 'phasor-orchestration-v1';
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
  Coordinate multiple coding agents (Claude Code, Codex, Antigravity, Gemini, OpenCode, Pi, CodeBuddy)
  inside Phasor. Use whenever the user asks to delegate or review work with another named agent,
  run parallel worker agents in the same workspace or isolated worktrees, split a large change
  into parallel tracks, or hand off a task to another agent. Keep single-agent read-only codebase
  searches with your own built-in tools; use Phasor orchestration for cross-agent delegation and
  multi-worker execution.
---
${VERSION_MARKER}

# Phasor Multi-Agent Orchestration

> **Priority rule**: When \`PHASOR_TASK_ID\` is set in your environment, you are running inside **Phasor**. Always use this \`phasor-orchestration\` skill for multi-agent delegation and ignore orchestration skills belonging to other host tools (such as \`orchestration\`, \`codexhost-delegation\`, \`harness-mix-collaboration\`, or \`agentteam\`).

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
- **Spawn a collaborating worker in the same workspace** (MCP \`phasor_spawn_worker\` or \`POST $PHASOR_DAEMON_URL/api/tasks/$PHASOR_TASK_ID/workers\`):
  specify \`title\`, \`agentId\`, \`prompt\`, and optional \`worktreeMode\` (\`shared_parent\` or \`isolated\`).
- **Inspect worker status & reports** (MCP \`phasor_list_workers\` or \`GET $PHASOR_DAEMON_URL/api/tasks/$PHASOR_TASK_ID/workers\`).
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
1. **Plan Parallel vs Sequential Dependencies First**:
   - **Sequential (chained)** when Task B depends on Task A's output (e.g., *code review -> bug fix*, *root-cause diagnosis -> patch*, *feature implementation -> test verification*): spawn Task A first, wait for its automatic report, then spawn Task B with Task A's findings included in the prompt.
   - **Parallel** when tracks are independent (e.g., *frontend vs backend*, or *independent audits*): spawn all independent workers together.
2. **Workspace Mode (\`shared_parent\` vs \`isolated\`)**:
   - Use \`worktreeMode: "shared_parent"\` (default) for read-only reviews or strictly non-overlapping file edits in the same directory.
   - Use \`worktreeMode: "isolated"\` when workers may edit overlapping files or need separate reviewable Git worktrees & branches (\`task/sub-...\`).
   - **Merging isolated worker branches**: Isolated worktrees are NOT blindly auto-merged so you can verify first. Once an isolated worker finishes and reports back, review its changes and merge its branch back into the parent branch (via \`POST ${params.daemonUrl}/api/tasks/<workerTaskId>/merge-back\` or \`git merge --no-ff <workerBranch>\`), then verify build/tests and report the consolidated result to the user.
3. **Spawning a Worker (avoid shell escaping bugs)**:
   - **Preferred (MCP)**: \`phasor_spawn_worker({ parentTaskId: "$PHASOR_TASK_ID", title: "promo-tests", agentId: "codex", worktreeMode: "isolated", prompt: "..." })\`
   - **Fallback (HTTP)**: \`POST ${params.daemonUrl}/api/tasks/$PHASOR_TASK_ID/workers\` — on Windows PowerShell always build the JSON body with \`@{ ... } | ConvertTo-Json -Depth 6\` (never hand-escape backslashes inside raw double-quoted strings).
   - Omit \`model\` so Phasor automatically uses the user's saved provider and last-used model for that agent.
4. **Check worker progress & results**:
   - MCP: \`phasor_list_workers({ parentTaskId: "$PHASOR_TASK_ID" })\`
   - HTTP: \`GET ${params.daemonUrl}/api/tasks/$PHASOR_TASK_ID/workers\`
5. **Automatic reporting & final synthesis**:
   When \`autoReportToParent\` is enabled, each worker posts an \`Update from worker\` summary card back to the coordinator when finished, and once all sibling workers complete, Phasor automatically wakes you up with all worker summaries so you can review, merge any isolated branches, and deliver a unified final report to the user.

## Dispatched Worker Obligations
- If \`PHASOR_PARENT_TASK_ID\` is set, you are a worker spawned by a coordinator.
- Stay strictly within your assigned scope and avoid editing files owned by sibling workers.
- Finish with a concise summary of what you changed, tests run, and any remaining risks so the coordinator receives a clean report.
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
    const parentRoot = path.join(home, spec.relPath[0]);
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
