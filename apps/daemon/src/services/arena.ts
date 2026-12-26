import { execFile, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  captureGitDiffAsync,
  isGitRepository,
  listRepoGitBranches,
  mergeWorktreeIntoBranch,
  removeWorktree
} from '@phasor/core';
import {
  type AdoptArenaWinnerInput,
  type AdoptArenaWinnerResponse,
  type ArenaContestant,
  type ArenaContestantStatus,
  type ArenaSession,
  ArenaSessionSchema,
  type CreateArenaInput,
  type WsEvent
} from '@phasor/protocol';
import type { PhasorRuntime } from '../runtime.js';
import { estimateRunCostUsd } from './analytics.js';

const execFileAsync = promisify(execFile);
const ARENA_TEST_TIMEOUT_MS = 120_000;
const MAX_TEST_SUMMARY_CHARS = 6_000;

interface StoredArenaFile {
  version: 1;
  arenas: ArenaSession[];
}

function countDiffLineStats(diffText: string): { additions: number; deletions: number } {
  let additions = 0;
  let deletions = 0;
  for (const line of diffText.split(/\r?\n/)) {
    if (line.startsWith('+++') || line.startsWith('---')) continue;
    if (line.startsWith('+')) additions += 1;
    else if (line.startsWith('-')) deletions += 1;
  }
  return { additions, deletions };
}

async function runGitOutput(args: string[], cwd: string): Promise<string> {
  const { stdout } = await execFileAsync('git', args, {
    cwd,
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 10 * 1024 * 1024
  });
  return stdout;
}

async function buildUntrackedFilePatches(worktreePath: string): Promise<string[]> {
  try {
    const raw = await runGitOutput(
      ['ls-files', '--others', '--exclude-standard', '-z'],
      worktreePath
    );
    const files = raw.split('\0').filter(Boolean).slice(0, 40);
    const patches: string[] = [];
    for (const rel of files) {
      const full = path.join(worktreePath, rel);
      try {
        const st = fs.statSync(full);
        if (!st.isFile() || st.size > 200_000) continue;
        const buf = fs.readFileSync(full);
        if (buf.includes(0)) continue; // skip binary files
        const text = buf.toString('utf8');
        const lines = text.replace(/\r\n/g, '\n').split('\n');
        if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
        const header = [
          `diff --git a/${rel} b/${rel}`,
          'new file mode 100644',
          '--- /dev/null',
          `+++ b/${rel}`,
          `@@ -0,0 +1,${Math.max(lines.length, 1)} @@`
        ];
        const body = lines.map((l) => `+${l}`);
        patches.push([...header, ...body].join('\n'));
      } catch {
        // Ignore unreadable files
      }
    }
    return patches;
  } catch {
    return [];
  }
}

async function captureContestantDiff(
  worktreePath: string,
  baseBranch: string | null
): Promise<{
  stat: string;
  diff: string;
  changedFiles: string[];
  additions: number;
  deletions: number;
}> {
  if (!worktreePath || !fs.existsSync(worktreePath)) {
    return { stat: '', diff: '', changedFiles: [], additions: 0, deletions: 0 };
  }

  // Start with standard working-tree + status snapshot
  const workingSnapshot = await captureGitDiffAsync(worktreePath);
  let stat = workingSnapshot.stat;
  let diff = workingSnapshot.diff;
  const changedFileSet = new Set(workingSnapshot.changedFiles);
  const untrackedPatches = isGitRepository(worktreePath)
    ? await buildUntrackedFilePatches(worktreePath)
    : [];

  // If the contestant also committed changes on its arena branch, include commits relative to baseBranch
  const cleanBase = baseBranch?.trim();
  if (cleanBase && isGitRepository(worktreePath)) {
    try {
      const aheadCountRaw = (
        await runGitOutput(['rev-list', '--count', `${cleanBase}..HEAD`], worktreePath)
      ).trim();
      const aheadCount = Number.parseInt(aheadCountRaw, 10);
      if (Number.isFinite(aheadCount) && aheadCount > 0) {
        const branchStat = (await runGitOutput(['diff', '--stat', cleanBase], worktreePath)).trim();
        const branchDiff = await runGitOutput(['diff', cleanBase], worktreePath);
        const branchFilesRaw = await runGitOutput(['diff', '--name-only', cleanBase], worktreePath);
        for (const f of branchFilesRaw.split(/\r?\n/)) {
          const trimmed = f.trim();
          if (trimmed) changedFileSet.add(trimmed);
        }
        stat = branchStat || stat;
        diff = branchDiff.trimEnd();
      }
    } catch {
      // Fall back to workingSnapshot when baseBranch ref isn't directly comparable
    }
  }

  if (untrackedPatches.length > 0) {
    diff = [diff.trimEnd(), ...untrackedPatches].filter(Boolean).join('\n');
  }

  const { additions, deletions } = countDiffLineStats(diff);
  return {
    stat,
    diff,
    changedFiles: Array.from(changedFileSet),
    additions,
    deletions
  };
}

async function runVerificationCommand(
  command: string,
  cwd: string
): Promise<{ exitCode: number; summary: string }> {
  return new Promise((resolve) => {
    const child = spawn(command, {
      cwd,
      shell: true,
      windowsHide: true,
      env: { ...process.env, CI: 'true', FORCE_COLOR: '0' },
      stdio: ['ignore', 'pipe', 'pipe']
    });

    let output = '';
    let timedOut = false;

    const append = (chunk: Buffer | string) => {
      const text = typeof chunk === 'string' ? chunk : chunk.toString('utf8');
      output += text;
      if (output.length > MAX_TEST_SUMMARY_CHARS * 2) {
        output = output.slice(-MAX_TEST_SUMMARY_CHARS * 2);
      }
    };

    child.stdout?.on('data', append);
    child.stderr?.on('data', append);

    const timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill('SIGTERM');
      } catch {
        // Ignore
      }
      setTimeout(() => {
        try {
          child.kill('SIGKILL');
        } catch {
          // Ignore
        }
      }, 2000).unref();
    }, ARENA_TEST_TIMEOUT_MS);

    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({
        exitCode: 1,
        summary: `Failed to spawn verification command: ${err.message}`.slice(
          0,
          MAX_TEST_SUMMARY_CHARS
        )
      });
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      const trimmed = output.trim();
      const tail =
        trimmed.length > MAX_TEST_SUMMARY_CHARS
          ? `…\n${trimmed.slice(-MAX_TEST_SUMMARY_CHARS)}`
          : trimmed;
      if (timedOut) {
        resolve({
          exitCode: 124,
          summary:
            `Verification timed out after ${Math.round(ARENA_TEST_TIMEOUT_MS / 1000)}s.\n${tail}`.trim()
        });
        return;
      }
      resolve({
        exitCode: typeof code === 'number' ? code : 1,
        summary: tail || (code === 0 ? 'Verification passed (no output).' : 'Verification failed.')
      });
    });
  });
}

function summarizeAssistantConclusion(runtime: PhasorRuntime, taskId: string): string {
  const nodes = runtime.listTreeNodes(taskId);
  for (let i = nodes.length - 1; i >= 0; i -= 1) {
    const node = nodes[i];
    if (node.type === 'message' && node.content.trim()) {
      const clean = node.content.replace(/\s+/g, ' ').trim();
      return clean.length > 280 ? `${clean.slice(0, 279)}…` : clean;
    }
  }
  return '';
}

export class ArenaManager {
  private readonly storePath: string;
  private readonly arenas = new Map<string, ArenaSession>();
  private readonly taskToArena = new Map<string, string>();
  private readonly runningTests = new Set<string>();
  private readonly unsubscribeRuntime: () => void;

  constructor(
    private readonly dataDir: string,
    private readonly runtime: PhasorRuntime
  ) {
    this.storePath = path.join(dataDir, 'arenas.json');
    this.loadFromDisk();
    this.unsubscribeRuntime = this.runtime.subscribe((event) => {
      this.handleRuntimeEvent(event);
    });
  }

  dispose(): void {
    this.unsubscribeRuntime();
  }

  private loadFromDisk(): void {
    if (!fs.existsSync(this.storePath)) return;
    try {
      const raw = JSON.parse(fs.readFileSync(this.storePath, 'utf8')) as StoredArenaFile;
      if (!raw || !Array.isArray(raw.arenas)) return;
      for (const entry of raw.arenas) {
        const parsed = ArenaSessionSchema.safeParse(entry);
        if (!parsed.success) continue;
        this.arenas.set(parsed.data.id, parsed.data);
        for (const c of parsed.data.contestants) {
          this.taskToArena.set(c.taskId, parsed.data.id);
        }
      }
    } catch {
      // Ignore corrupt store and start clean
    }
  }

  private persist(): void {
    try {
      fs.mkdirSync(this.dataDir, { recursive: true });
      const payload: StoredArenaFile = {
        version: 1,
        arenas: Array.from(this.arenas.values())
      };
      const tmp = `${this.storePath}.${process.pid}.${Date.now()}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
      fs.renameSync(tmp, this.storePath);
    } catch {
      // Best-effort persistence
    }
  }

  private handleRuntimeEvent(event: WsEvent): void {
    if (event.event !== 'run.updated') return;
    const run = event.payload;
    const arenaId = this.taskToArena.get(run.taskId);
    if (!arenaId) return;
    const arena = this.arenas.get(arenaId);
    if (!arena) return;
    const contestant = arena.contestants.find((c) => c.taskId === run.taskId);
    if (!contestant) return;
    if (contestant.status === 'adopted' || contestant.status === 'discarded') return;

    contestant.runId = run.id;
    contestant.startedAt = run.startedAt;
    contestant.endedAt = run.endedAt;
    if (run.startedAt && run.endedAt) {
      const ms = Date.parse(run.endedAt) - Date.parse(run.startedAt);
      if (Number.isFinite(ms) && ms >= 0) contestant.durationMs = ms;
    }
    if (typeof run.inputTokens === 'number') contestant.inputTokens = run.inputTokens;
    if (typeof run.outputTokens === 'number') contestant.outputTokens = run.outputTokens;
    contestant.estimatedCostUsd = estimateRunCostUsd(
      contestant.agentId,
      contestant.model ?? run.model,
      contestant.inputTokens,
      contestant.outputTokens
    );
    contestant.errorMessage = run.errorMessage ?? null;

    if (run.status === 'running') {
      contestant.status = 'running';
    } else if (run.status === 'completed') {
      contestant.status = 'completed';
      if (arena.testCommand && contestant.testStatus === 'pending') {
        void this.executeContestantTest(arena.id, contestant.taskId);
      }
    } else if (run.status === 'failed') {
      contestant.status = 'failed';
      if (contestant.testStatus === 'pending') contestant.testStatus = 'skipped';
    } else if (run.status === 'cancelled') {
      contestant.status = 'cancelled';
      if (contestant.testStatus === 'pending') contestant.testStatus = 'skipped';
    }

    this.recomputeArenaStatus(arena);
    this.persist();
  }

  private recomputeArenaStatus(arena: ArenaSession): void {
    if (arena.status === 'adopted' || arena.status === 'cancelled') return;
    const anyActive = arena.contestants.some(
      (c) =>
        c.status === 'queued' ||
        c.status === 'running' ||
        c.testStatus === 'running' ||
        (c.status === 'completed' && c.testStatus === 'pending')
    );
    arena.status = anyActive ? 'running' : 'ready';
    arena.updatedAt = new Date().toISOString();
  }

  async executeContestantTest(arenaId: string, taskId: string): Promise<ArenaSession | null> {
    const arena = this.arenas.get(arenaId);
    if (!arena?.testCommand) return arena ?? null;
    const contestant = arena.contestants.find((c) => c.taskId === taskId);
    if (!contestant) return arena;

    const lockKey = `${arenaId}:${taskId}`;
    if (this.runningTests.has(lockKey)) return arena;
    this.runningTests.add(lockKey);

    try {
      contestant.testStatus = 'running';
      arena.updatedAt = new Date().toISOString();
      this.persist();

      const result = await runVerificationCommand(arena.testCommand, contestant.worktreePath);
      contestant.testExitCode = result.exitCode;
      contestant.testSummary = result.summary;
      contestant.testStatus = result.exitCode === 0 ? 'passed' : 'failed';
      this.recomputeArenaStatus(arena);
      this.persist();
      return arena;
    } finally {
      this.runningTests.delete(lockKey);
    }
  }

  createArena(input: CreateArenaInput): ArenaSession {
    const arenaId = `arena-${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();
    const resolvedRepo = path.resolve(input.repoPath);
    const repoGitInfo = listRepoGitBranches(resolvedRepo);
    const resolvedBaseBranch =
      input.baseBranch?.trim() ||
      (repoGitInfo.isGitRepo ? repoGitInfo.currentBranch || null : null);
    const testCommand = input.testCommand?.trim() || null;

    const contestants: ArenaContestant[] = [];
    for (const spec of input.agents) {
      const task = this.runtime.createTask({
        title: `[Arena] ${input.title} · ${spec.agentId}`,
        description: input.prompt,
        repoPath: resolvedRepo,
        useWorktree: true,
        baseBranch: resolvedBaseBranch,
        activeAgentId: spec.agentId,
        activeProfileId: null,
        activeModel: spec.model ?? null,
        executionMode: 'full-auto',
        reasoningEffort: spec.reasoningEffort ?? 'medium',
        previewUrl: null,
        tags: ['arena', arenaId]
      });

      this.taskToArena.set(task.id, arenaId);
      let runId: string | null = null;
      let status: ArenaContestantStatus = 'queued';
      let errorMessage: string | null = null;
      let startedAt: string | null = null;

      try {
        const run = this.runtime.startRun(task.id, {
          prompt: input.prompt,
          agentId: spec.agentId,
          model: spec.model ?? undefined,
          executionMode: 'full-auto',
          reasoningEffort: spec.reasoningEffort
        });
        runId = run.id;
        startedAt = run.startedAt;
        status =
          run.status === 'running'
            ? 'running'
            : run.status === 'completed'
              ? 'completed'
              : 'queued';
      } catch (err) {
        status = 'failed';
        errorMessage = err instanceof Error ? err.message : String(err);
      }

      contestants.push({
        taskId: task.id,
        runId,
        agentId: spec.agentId,
        model: task.activeModel ?? spec.model ?? null,
        reasoningEffort: spec.reasoningEffort,
        branchName: task.branchName,
        worktreePath: task.worktreePath,
        isolated: task.useWorktree,
        status,
        startedAt,
        endedAt: null,
        durationMs: null,
        inputTokens: 0,
        outputTokens: 0,
        estimatedCostUsd: 0,
        changedFilesCount: 0,
        changedFiles: [],
        additions: 0,
        deletions: 0,
        summary: '',
        testStatus: testCommand ? 'pending' : 'skipped',
        testExitCode: null,
        testSummary: null,
        errorMessage
      });
    }

    const session: ArenaSession = {
      id: arenaId,
      title: input.title,
      prompt: input.prompt,
      repoPath: resolvedRepo,
      baseBranch: resolvedBaseBranch,
      testCommand,
      status: 'running',
      winnerTaskId: null,
      mergedCommit: null,
      contestants,
      createdAt: now,
      updatedAt: now
    };

    this.recomputeArenaStatus(session);
    this.arenas.set(arenaId, session);
    this.persist();
    return session;
  }

  private async hydrateArena(arena: ArenaSession, includeDiff: boolean): Promise<ArenaSession> {
    const hydratedContestants = await Promise.all(
      arena.contestants.map(async (c) => {
        const runs = this.runtime.listRuns(c.taskId);
        const latestRun = runs.length > 0 ? runs[runs.length - 1] : null;
        let status = c.status;
        let startedAt = c.startedAt;
        let endedAt = c.endedAt;
        let durationMs = c.durationMs;
        let inputTokens = c.inputTokens;
        let outputTokens = c.outputTokens;
        let errorMessage = c.errorMessage;
        const model = latestRun?.model ?? c.model;

        if (latestRun) {
          startedAt = latestRun.startedAt;
          endedAt = latestRun.endedAt;
          if (latestRun.startedAt) {
            const endTs = latestRun.endedAt ? Date.parse(latestRun.endedAt) : Date.now();
            const ms = endTs - Date.parse(latestRun.startedAt);
            if (Number.isFinite(ms) && ms >= 0) durationMs = ms;
          }
          inputTokens = runs.reduce((acc, r) => acc + (r.inputTokens ?? 0), 0);
          outputTokens = runs.reduce((acc, r) => acc + (r.outputTokens ?? 0), 0);
          errorMessage = latestRun.errorMessage ?? errorMessage;
          if (status !== 'adopted' && status !== 'discarded') {
            if (latestRun.status === 'running') status = 'running';
            else if (latestRun.status === 'completed') status = 'completed';
            else if (latestRun.status === 'failed') status = 'failed';
            else if (latestRun.status === 'cancelled') status = 'cancelled';
          }
        }

        const estimatedCostUsd = estimateRunCostUsd(c.agentId, model, inputTokens, outputTokens);
        const summary = summarizeAssistantConclusion(this.runtime, c.taskId) || c.summary;

        let changedFilesCount = c.changedFilesCount;
        let changedFiles = c.changedFiles;
        let additions = c.additions;
        let deletions = c.deletions;
        let stat = c.stat;
        let diff = c.diff;

        if (c.status !== 'discarded' && fs.existsSync(c.worktreePath)) {
          const snap = await captureContestantDiff(c.worktreePath, arena.baseBranch);
          changedFiles = snap.changedFiles;
          changedFilesCount = snap.changedFiles.length;
          additions = snap.additions;
          deletions = snap.deletions;
          if (includeDiff) {
            stat = snap.stat;
            diff = snap.diff;
          }
        }

        // Keep cached metrics in sync for persistence
        c.status = status;
        c.startedAt = startedAt;
        c.endedAt = endedAt;
        c.durationMs = durationMs;
        c.inputTokens = inputTokens;
        c.outputTokens = outputTokens;
        c.estimatedCostUsd = estimatedCostUsd;
        c.changedFilesCount = changedFilesCount;
        c.changedFiles = changedFiles;
        c.additions = additions;
        c.deletions = deletions;
        c.summary = summary;
        c.errorMessage = errorMessage;

        return {
          ...c,
          model,
          ...(includeDiff
            ? { stat: stat ?? '', diff: diff ?? '' }
            : { stat: undefined, diff: undefined })
        };
      })
    );

    this.recomputeArenaStatus(arena);
    return {
      ...arena,
      contestants: hydratedContestants
    };
  }

  async listArenas(): Promise<ArenaSession[]> {
    const items = Array.from(this.arenas.values()).sort(
      (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
    );
    return Promise.all(items.map((a) => this.hydrateArena(a, false)));
  }

  async getArena(id: string, includeDiff = true): Promise<ArenaSession | null> {
    const arena = this.arenas.get(id);
    if (!arena) return null;
    return this.hydrateArena(arena, includeDiff);
  }

  async adoptWinner(id: string, input: AdoptArenaWinnerInput): Promise<AdoptArenaWinnerResponse> {
    const arena = this.arenas.get(id);
    if (!arena) {
      throw new Error(`Arena not found: ${id}`);
    }
    const winner = arena.contestants.find((c) => c.taskId === input.winnerTaskId);
    if (!winner) {
      throw new Error(`Contestant task not found in arena: ${input.winnerTaskId}`);
    }

    // Cancel any active run on the winner before merging so files are stable
    for (const run of this.runtime.listRuns(winner.taskId)) {
      if (run.status === 'running') {
        this.runtime.cancelRun(run.id);
      }
    }

    const mergeResult = mergeWorktreeIntoBranch({
      repoPath: arena.repoPath,
      targetRepoPath: arena.repoPath,
      worktreePath: winner.worktreePath,
      sourceBranch: winner.branchName,
      targetBranch: input.targetBranch || arena.baseBranch || undefined,
      autoCommitDirty: true,
      commitMessage:
        input.commitMessage || `feat(arena): adopt ${winner.agentId} solution (${arena.title})`,
      cleanupWorktree: true
    });

    winner.status = 'adopted';
    this.runtime.updateTask(winner.taskId, { status: 'done' });

    const cleanedLoserTaskIds: string[] = [];
    const shouldCleanup = input.cleanupLosers !== false;
    for (const contestant of arena.contestants) {
      if (contestant.taskId === winner.taskId) continue;
      for (const run of this.runtime.listRuns(contestant.taskId)) {
        if (run.status === 'running') {
          this.runtime.cancelRun(run.id);
        }
      }
      if (shouldCleanup) {
        if (
          contestant.isolated &&
          path.resolve(contestant.worktreePath) !== path.resolve(arena.repoPath)
        ) {
          removeWorktree(arena.repoPath, contestant.worktreePath);
          // Best-effort cleanup of the discarded arena branch
          if (contestant.branchName && contestant.branchName !== mergeResult.targetBranch) {
            try {
              await runGitOutput(['branch', '-D', contestant.branchName], arena.repoPath);
            } catch {
              // Ignore branch delete failure
            }
          }
        }
        contestant.status = 'discarded';
        this.runtime.updateTask(contestant.taskId, { archived: true });
        cleanedLoserTaskIds.push(contestant.taskId);
      }
    }

    arena.winnerTaskId = winner.taskId;
    arena.mergedCommit = mergeResult.mergedCommit;
    arena.status = 'adopted';
    arena.updatedAt = new Date().toISOString();
    this.persist();

    const hydrated = await this.hydrateArena(arena, true);
    return {
      arena: hydrated,
      mergeResult: {
        ...mergeResult,
        ok: true as const
      },
      cleanedLoserTaskIds
    };
  }

  async deleteArena(id: string): Promise<boolean> {
    const arena = this.arenas.get(id);
    if (!arena) return false;
    for (const contestant of arena.contestants) {
      for (const run of this.runtime.listRuns(contestant.taskId)) {
        if (run.status === 'running') {
          this.runtime.cancelRun(run.id);
        }
      }
      if (
        contestant.status !== 'adopted' &&
        contestant.isolated &&
        path.resolve(contestant.worktreePath) !== path.resolve(arena.repoPath)
      ) {
        removeWorktree(arena.repoPath, contestant.worktreePath);
      }
      this.taskToArena.delete(contestant.taskId);
    }
    this.arenas.delete(id);
    this.persist();
    return true;
  }
}
