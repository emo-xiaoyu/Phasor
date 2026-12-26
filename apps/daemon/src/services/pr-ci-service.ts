import { execFile } from 'node:child_process';
import fs from 'node:fs';
import { promisify } from 'node:util';
import { isGitRepository } from '@phasor/core';
import type {
  CreatePrInput,
  CreatePrResponse,
  FixPrCiInput,
  FixPrCiResponse,
  PrCiCheck,
  PrCiCheckStatus,
  PrDraftResponse,
  PrInfo,
  PrProvider,
  PrStatusResponse,
  Task
} from '@phasor/protocol';
import type { PhasorRuntime } from '../runtime.js';

const execFileAsync = promisify(execFile);
const CLI_TIMEOUT_MS = 45_000;
const MAX_CI_LOG_PER_RUN = 12_000;
const MAX_CI_LOG_TOTAL = 24_000;

async function execCli(
  bin: string,
  args: string[],
  cwd: string,
  timeoutMs = CLI_TIMEOUT_MS
): Promise<{ stdout: string; stderr: string }> {
  const result = await execFileAsync(bin, args, {
    cwd,
    encoding: 'utf8',
    windowsHide: true,
    timeout: timeoutMs,
    maxBuffer: 8 * 1024 * 1024
  });
  return {
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? ''
  };
}

export function detectRemoteProvider(remoteUrl: string): PrProvider {
  const normalized = remoteUrl.trim().toLowerCase();
  if (!normalized) return 'unknown';
  if (normalized.includes('github.com') || normalized.includes('github.')) return 'github';
  if (normalized.includes('gitlab.com') || normalized.includes('gitlab.')) return 'gitlab';
  return 'unknown';
}

export function extractGithubRunId(url: string | null | undefined): string | null {
  if (!url) return null;
  const match = url.match(/\/actions\/runs\/(\d+)/i);
  return match ? match[1] : null;
}

export function normalizeCheckStatus(
  stateOrStatus: string | null | undefined,
  conclusion: string | null | undefined
): PrCiCheckStatus {
  const conc = (conclusion ?? '').trim().toUpperCase();
  const state = (stateOrStatus ?? '').trim().toUpperCase();

  if (conc === 'SUCCESS' || state === 'SUCCESS' || state === 'PASS' || state === 'PASSED') {
    return 'passed';
  }
  if (
    conc === 'FAILURE' ||
    conc === 'TIMED_OUT' ||
    conc === 'ACTION_REQUIRED' ||
    conc === 'STARTUP_FAILURE' ||
    conc === 'CANCELLED' ||
    state === 'FAILURE' ||
    state === 'ERROR' ||
    state === 'FAIL' ||
    state === 'FAILED'
  ) {
    return 'failed';
  }
  if (conc === 'SKIPPED' || state === 'SKIPPED') {
    return 'skipped';
  }
  if (conc === 'NEUTRAL' || state === 'NEUTRAL') {
    return 'neutral';
  }
  if (
    state === 'IN_PROGRESS' ||
    state === 'QUEUED' ||
    state === 'PENDING' ||
    state === 'WAITING' ||
    state === 'REQUESTED' ||
    state === 'RUNNING' ||
    state === 'CREATED'
  ) {
    return 'pending';
  }
  return conc ? 'neutral' : 'pending';
}

export interface RawGithubRollupEntry {
  __typename?: string | null;
  name?: string | null;
  context?: string | null;
  status?: string | null;
  state?: string | null;
  conclusion?: string | null;
  detailsUrl?: string | null;
  targetUrl?: string | null;
  workflowName?: string | null;
  link?: string | null;
  bucket?: string | null;
  workflow?: string | null;
}

export function normalizeGithubChecks(entries: RawGithubRollupEntry[]): PrCiCheck[] {
  const checks: PrCiCheck[] = [];
  for (const item of entries) {
    const name = (item.name || item.context || '').trim();
    if (!name) continue;
    const detailsUrl = item.detailsUrl || item.targetUrl || item.link || null;
    const rawState = item.bucket || item.status || item.state || null;
    const rawConclusion = item.conclusion || null;
    const status = normalizeCheckStatus(rawState, rawConclusion);
    checks.push({
      name,
      status,
      conclusion: rawConclusion ?? rawState,
      detailsUrl,
      workflowName: item.workflowName || item.workflow || null,
      runId: extractGithubRunId(detailsUrl)
    });
  }
  return checks;
}

export function summarizeChecks(checks: PrCiCheck[]): {
  total: number;
  passed: number;
  failed: number;
  pending: number;
} {
  let passed = 0;
  let failed = 0;
  let pending = 0;
  for (const c of checks) {
    if (c.status === 'passed' || c.status === 'skipped' || c.status === 'neutral') passed += 1;
    else if (c.status === 'failed') failed += 1;
    else pending += 1;
  }
  return { total: checks.length, passed, failed, pending };
}

export function buildPrDraftBody(params: {
  taskTitle: string;
  taskDescription: string;
  assistantSummary: string;
  commitSubjects: string[];
  changedFiles: string[];
  diffStat: string;
}): { title: string; body: string } {
  const cleanTitle = params.taskTitle.replace(/^\[Arena\]\s*/i, '').trim() || 'Update';
  const lines: string[] = ['## Summary'];

  if (params.assistantSummary.trim()) {
    lines.push(params.assistantSummary.trim());
  } else if (params.taskDescription.trim()) {
    lines.push(params.taskDescription.trim());
  } else if (params.commitSubjects.length > 0) {
    for (const s of params.commitSubjects.slice(0, 8)) {
      lines.push(`- ${s}`);
    }
  } else {
    lines.push(`- ${cleanTitle}`);
  }

  if (params.commitSubjects.length > 0) {
    lines.push('', '## Commits');
    for (const subject of params.commitSubjects.slice(0, 12)) {
      lines.push(`- ${subject}`);
    }
  }

  if (params.changedFiles.length > 0) {
    lines.push('', `## Changed Files (${params.changedFiles.length})`);
    for (const file of params.changedFiles.slice(0, 25)) {
      lines.push(`- \`${file}\``);
    }
    if (params.changedFiles.length > 25) {
      lines.push(`- ... and ${params.changedFiles.length - 25} more`);
    }
  }

  if (params.diffStat.trim()) {
    lines.push('', '## Diff Stat', '```text', params.diffStat.trim().slice(0, 1200), '```');
  }

  return {
    title: cleanTitle.slice(0, 160),
    body: lines.join('\n')
  };
}

async function resolveGitContext(cwd: string): Promise<{
  headBranch: string;
  baseBranch: string;
  provider: PrProvider;
  remoteUrl: string;
}> {
  if (!cwd || !fs.existsSync(cwd) || !isGitRepository(cwd)) {
    throw new Error('Task workspace is not a valid Git repository.');
  }

  let headBranch = 'HEAD';
  try {
    headBranch =
      (await execCli('git', ['rev-parse', '--abbrev-ref', 'HEAD'], cwd)).stdout.trim() || 'HEAD';
  } catch {
    headBranch = 'HEAD';
  }

  let remoteUrl = '';
  try {
    remoteUrl = (await execCli('git', ['remote', 'get-url', 'origin'], cwd)).stdout.trim();
  } catch {
    remoteUrl = '';
  }

  let baseBranch = 'main';
  try {
    const ref = (
      await execCli('git', ['symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD'], cwd)
    ).stdout.trim();
    if (ref) {
      baseBranch = ref.replace(/^origin\//, '');
    }
  } catch {
    try {
      const branches = (
        await execCli('git', ['for-each-ref', '--format=%(refname:short)', 'refs/heads/'], cwd)
      ).stdout
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (branches.includes('main')) baseBranch = 'main';
      else if (branches.includes('master')) baseBranch = 'master';
      else if (branches[0]) baseBranch = branches[0];
    } catch {
      baseBranch = 'main';
    }
  }

  return {
    headBranch,
    baseBranch,
    provider: detectRemoteProvider(remoteUrl),
    remoteUrl
  };
}

export async function generatePrDraft(
  runtime: PhasorRuntime,
  task: Task
): Promise<PrDraftResponse> {
  const cwd = task.worktreePath;
  const ctx = await resolveGitContext(cwd);

  let commitSubjects: string[] = [];
  try {
    const range = ctx.headBranch !== ctx.baseBranch ? `${ctx.baseBranch}..HEAD` : '-n 5';
    const args =
      ctx.headBranch !== ctx.baseBranch
        ? ['log', '--format=%s', range]
        : ['log', '-n', '5', '--format=%s'];
    const raw = (await execCli('git', args, cwd)).stdout;
    commitSubjects = raw
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
  } catch {
    commitSubjects = [];
  }

  const changedSet = new Set<string>();
  let diffStat = '';
  try {
    if (ctx.headBranch !== ctx.baseBranch) {
      const filesRaw = (
        await execCli('git', ['diff', '--name-only', `${ctx.baseBranch}...HEAD`], cwd)
      ).stdout;
      for (const f of filesRaw.split(/\r?\n/)) {
        if (f.trim()) changedSet.add(f.trim());
      }
      diffStat = (
        await execCli('git', ['diff', '--stat', `${ctx.baseBranch}...HEAD`], cwd)
      ).stdout.trim();
    }
  } catch {
    // Ignore when base branch isn't locally resolvable
  }

  try {
    const statusRaw = (
      await execCli('git', ['-c', 'core.quotepath=false', 'status', '--porcelain'], cwd)
    ).stdout;
    for (const line of statusRaw.split(/\r?\n/)) {
      if (line.length < 4) continue;
      const f = line.slice(3).trim();
      if (f) changedSet.add(f);
    }
  } catch {
    // Ignore
  }

  const nodes = runtime.listTreeNodes(task.id);
  let assistantSummary = '';
  for (let i = nodes.length - 1; i >= 0; i -= 1) {
    if (nodes[i].type === 'message' && nodes[i].content.trim()) {
      const clean = nodes[i].content.trim();
      assistantSummary = clean.length > 900 ? `${clean.slice(0, 899)}…` : clean;
      break;
    }
  }

  const changedFiles = Array.from(changedSet);
  const draft = buildPrDraftBody({
    taskTitle: task.title,
    taskDescription: task.description,
    assistantSummary,
    commitSubjects,
    changedFiles,
    diffStat
  });

  return {
    title: draft.title,
    body: draft.body,
    baseBranch: ctx.baseBranch,
    headBranch: ctx.headBranch,
    provider: ctx.provider,
    changedFilesCount: changedFiles.length,
    commitCount: commitSubjects.length
  };
}

export async function createTaskPr(task: Task, input: CreatePrInput): Promise<CreatePrResponse> {
  const cwd = task.worktreePath;
  const ctx = await resolveGitContext(cwd);

  if (ctx.headBranch === 'HEAD') {
    throw new Error(
      'Cannot create a Pull Request from a detached HEAD. Checkout a feature branch first.'
    );
  }
  const targetBase = input.baseBranch?.trim() || ctx.baseBranch;
  if (ctx.headBranch === targetBase) {
    throw new Error(
      `Current branch "${ctx.headBranch}" matches base branch "${targetBase}". Switch to a feature branch before creating a PR.`
    );
  }

  // Push branch upstream first
  await execCli('git', ['push', '-u', 'origin', ctx.headBranch], cwd, 60_000);

  if (ctx.provider === 'gitlab') {
    const args = [
      'mr',
      'create',
      '--title',
      input.title,
      '--description',
      input.body || '',
      '--source-branch',
      ctx.headBranch,
      '--target-branch',
      targetBase,
      '--yes'
    ];
    if (input.draft) args.push('--draft');
    const { stdout, stderr } = await execCli('glab', args, cwd, 60_000);
    const combined = `${stdout}\n${stderr}`;
    const urlMatch = combined.match(/https?:\/\/[^\s)]+\/-\/merge_requests\/(\d+)/i);
    return {
      ok: true,
      url: urlMatch ? urlMatch[0] : stdout.trim(),
      number: urlMatch ? Number.parseInt(urlMatch[1], 10) : null,
      provider: 'gitlab',
      headBranch: ctx.headBranch,
      baseBranch: targetBase,
      pushed: true
    };
  }

  // Default to GitHub CLI (`gh`)
  const args = [
    'pr',
    'create',
    '--title',
    input.title,
    '--body',
    input.body || '',
    '--base',
    targetBase,
    '--head',
    ctx.headBranch
  ];
  if (input.draft) args.push('--draft');
  const { stdout, stderr } = await execCli('gh', args, cwd, 60_000);
  const combined = `${stdout}\n${stderr}`;
  const urlMatch = combined.match(/https?:\/\/[^\s)]+\/pull\/(\d+)/i);
  return {
    ok: true,
    url: urlMatch ? urlMatch[0] : stdout.trim(),
    number: urlMatch ? Number.parseInt(urlMatch[1], 10) : null,
    provider: ctx.provider === 'unknown' ? 'github' : ctx.provider,
    headBranch: ctx.headBranch,
    baseBranch: targetBase,
    pushed: true
  };
}

export async function getTaskPrStatus(task: Task): Promise<PrStatusResponse> {
  const cwd = task.worktreePath;
  const ctx = await resolveGitContext(cwd);

  if (ctx.headBranch === 'HEAD') {
    return {
      provider: ctx.provider,
      cliAvailable: true,
      cliError: null,
      headBranch: ctx.headBranch,
      pr: null,
      checks: [],
      summary: { total: 0, passed: 0, failed: 0, pending: 0 }
    };
  }

  if (ctx.provider === 'gitlab') {
    try {
      const { stdout } = await execCli(
        'glab',
        ['mr', 'view', ctx.headBranch, '--output', 'json'],
        cwd
      );
      const parsed = JSON.parse(stdout) as {
        iid?: number;
        title?: string;
        web_url?: string;
        state?: string;
        draft?: boolean;
        merge_status?: string;
        target_branch?: string;
        source_branch?: string;
        head_pipeline?: { status?: string; web_url?: string };
      };
      const pr: PrInfo | null =
        typeof parsed.iid === 'number' && parsed.web_url
          ? {
              number: parsed.iid,
              title: parsed.title ?? '',
              url: parsed.web_url,
              state: (parsed.state ?? 'OPEN').toUpperCase(),
              isDraft: Boolean(parsed.draft),
              mergeable: parsed.merge_status ?? null,
              baseBranch: parsed.target_branch ?? null,
              headBranch: parsed.source_branch ?? ctx.headBranch
            }
          : null;
      const checks: PrCiCheck[] = parsed.head_pipeline?.status
        ? [
            {
              name: 'GitLab Pipeline',
              status: normalizeCheckStatus(parsed.head_pipeline.status, null),
              conclusion: parsed.head_pipeline.status,
              detailsUrl: parsed.head_pipeline.web_url ?? null,
              workflowName: 'Pipeline',
              runId: null
            }
          ]
        : [];
      return {
        provider: 'gitlab',
        cliAvailable: true,
        cliError: null,
        headBranch: ctx.headBranch,
        pr,
        checks,
        summary: summarizeChecks(checks)
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/no open merge request|not found/i.test(msg)) {
        return {
          provider: 'gitlab',
          cliAvailable: true,
          cliError: null,
          headBranch: ctx.headBranch,
          pr: null,
          checks: [],
          summary: { total: 0, passed: 0, failed: 0, pending: 0 }
        };
      }
      return {
        provider: 'gitlab',
        cliAvailable: !/ENOENT/i.test(msg),
        cliError: msg.slice(0, 260),
        headBranch: ctx.headBranch,
        pr: null,
        checks: [],
        summary: { total: 0, passed: 0, failed: 0, pending: 0 }
      };
    }
  }

  // GitHub (`gh`)
  try {
    const { stdout } = await execCli(
      'gh',
      [
        'pr',
        'view',
        ctx.headBranch,
        '--json',
        'number,title,url,state,isDraft,mergeable,baseRefName,headRefName,statusCheckRollup'
      ],
      cwd
    );
    const parsed = JSON.parse(stdout) as {
      number?: number;
      title?: string;
      url?: string;
      state?: string;
      isDraft?: boolean;
      mergeable?: string;
      baseRefName?: string;
      headRefName?: string;
      statusCheckRollup?: RawGithubRollupEntry[];
    };

    const pr: PrInfo | null =
      typeof parsed.number === 'number' && parsed.url
        ? {
            number: parsed.number,
            title: parsed.title ?? '',
            url: parsed.url,
            state: parsed.state ?? 'OPEN',
            isDraft: Boolean(parsed.isDraft),
            mergeable: parsed.mergeable ?? null,
            baseBranch: parsed.baseRefName ?? null,
            headBranch: parsed.headRefName ?? ctx.headBranch
          }
        : null;

    let checks = normalizeGithubChecks(
      Array.isArray(parsed.statusCheckRollup) ? parsed.statusCheckRollup : []
    );

    // Fallback to `gh pr checks --json` if statusCheckRollup is empty on an open PR
    if (pr && checks.length === 0) {
      try {
        const checksOut = await execCli(
          'gh',
          ['pr', 'checks', String(pr.number), '--json', 'name,state,bucket,link,workflow'],
          cwd
        );
        const rawList = JSON.parse(checksOut.stdout) as RawGithubRollupEntry[];
        if (Array.isArray(rawList)) {
          checks = normalizeGithubChecks(rawList);
        }
      } catch {
        // Ignore when no checks are attached yet
      }
    }

    return {
      provider: ctx.provider === 'unknown' ? 'github' : ctx.provider,
      cliAvailable: true,
      cliError: null,
      headBranch: ctx.headBranch,
      pr,
      checks,
      summary: summarizeChecks(checks)
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const isNoPr = /no pull requests found/i.test(msg);
    const isMissingCli = /ENOENT|not found|not recognized/i.test(msg);
    return {
      provider: ctx.provider === 'unknown' ? 'github' : ctx.provider,
      cliAvailable: !isMissingCli,
      cliError: isNoPr ? null : msg.slice(0, 260),
      headBranch: ctx.headBranch,
      pr: null,
      checks: [],
      summary: { total: 0, passed: 0, failed: 0, pending: 0 }
    };
  }
}

export async function triggerPrCiAutoFix(
  runtime: PhasorRuntime,
  task: Task,
  input: FixPrCiInput
): Promise<FixPrCiResponse> {
  const status = await getTaskPrStatus(task);
  if (!status.pr) {
    throw new Error('No Pull Request found for the current branch.');
  }

  let failedChecks = status.checks.filter((c) => c.status === 'failed');
  if (input.checkName?.trim()) {
    const target = input.checkName.trim().toLowerCase();
    const matched = failedChecks.filter((c) => c.name.toLowerCase().includes(target));
    if (matched.length > 0) failedChecks = matched;
  }

  if (failedChecks.length === 0) {
    throw new Error('No failing CI checks found on this Pull Request.');
  }

  // Pull failing logs via `gh run view <runId> --log-failed` (bounded)
  const logSections: string[] = [];
  let totalLogBytes = 0;
  const seenRunIds = new Set<string>();

  if (status.provider === 'github') {
    for (const check of failedChecks) {
      if (!check.runId || seenRunIds.has(check.runId) || seenRunIds.size >= 3) continue;
      seenRunIds.add(check.runId);
      try {
        const { stdout } = await execCli(
          'gh',
          ['run', 'view', check.runId, '--log-failed'],
          task.worktreePath,
          60_000
        );
        const trimmed = stdout.trim();
        if (!trimmed) continue;
        const slice =
          trimmed.length > MAX_CI_LOG_PER_RUN
            ? `... (truncated)\n${trimmed.slice(-MAX_CI_LOG_PER_RUN)}`
            : trimmed;
        if (totalLogBytes + slice.length > MAX_CI_LOG_TOTAL) {
          const remaining = Math.max(0, MAX_CI_LOG_TOTAL - totalLogBytes);
          if (remaining > 200) {
            logSections.push(
              `### Failed Run #${check.runId} (${check.name})\n\`\`\`text\n${slice.slice(-remaining)}\n\`\`\``
            );
            totalLogBytes += remaining;
          }
          break;
        }
        logSections.push(
          `### Failed Run #${check.runId} (${check.name})\n\`\`\`text\n${slice}\n\`\`\``
        );
        totalLogBytes += slice.length;
      } catch {
        // Continue even if a specific run's logs are expired or inaccessible
      }
    }
  }

  const checkSummaryList = failedChecks
    .map(
      (c) =>
        `- **${c.name}**${c.workflowName ? ` (${c.workflowName})` : ''}: ${c.conclusion ?? 'FAILED'}${
          c.detailsUrl ? ` — ${c.detailsUrl}` : ''
        }`
    )
    .join('\n');

  const fixPrompt = [
    `CI checks failed on Pull Request #${status.pr.number} (${status.pr.url}) for branch \`${status.headBranch}\`.`,
    '',
    '## Failing Checks',
    checkSummaryList,
    '',
    ...(logSections.length > 0
      ? ['## Failing CI Logs', ...logSections, '']
      : [
          '(No raw log tail could be retrieved; inspect the failing check names and reproduce locally.)',
          ''
        ]),
    '## Required Action',
    '1. Diagnose the root cause of every failing CI check above.',
    '2. Implement the minimal, clean fix in this workspace.',
    '3. Run the relevant local build, typecheck, lint, or unit tests to verify the fix passes.',
    '4. Commit the fix with a clear message and push to the current PR branch (`git push`).'
  ].join('\n');

  const run = runtime.startRun(task.id, {
    prompt: fixPrompt,
    agentId: input.agentId ?? task.activeAgentId,
    model: input.model ?? task.activeModel ?? undefined,
    executionMode: 'full-auto'
  });

  return {
    ok: true,
    runId: run.id,
    failedChecksCount: failedChecks.length,
    logBytesCaptured: totalLogBytes,
    message: `Started CI auto-fix run for ${failedChecks.length} failing check(s).`
  };
}
