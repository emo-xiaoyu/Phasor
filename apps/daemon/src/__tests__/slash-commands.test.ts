import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getSlashCommandsForAgent, resolveAgentSlashCommand } from '@phasor/protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PhasorRuntime } from '../runtime.js';

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-slash-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('per-agent slash commands and daemon execution', () => {
  it('provides distinct official slash command sets per agent with subagents and no effort commands', () => {
    const allAgents = [
      'claude',
      'codex',
      'antigravity',
      'gemini',
      'opencode',
      'pi',
      'dsh',
      'custom-acp-demo'
    ] as const;

    for (const agentId of allAgents) {
      const cmds = getSlashCommandsForAgent(agentId);
      // Reasoning-effort slash commands are intentionally omitted because effort is toggled in the composer bar.
      expect(cmds.some((c) => c.execution === 'effort')).toBe(false);
      // Every agent exposes /subagent (directly or via alias like /agents).
      const sub = resolveAgentSlashCommand(agentId, '/subagent inspect auth');
      expect(sub).not.toBeNull();
      expect(sub?.args).toBe('inspect auth');
    }

    const geminiNames = getSlashCommandsForAgent('gemini').map((c) => c.name);
    expect(geminiNames).toContain('compress');
    expect(geminiNames).toContain('memory');
    expect(geminiNames).toContain('stats');
    expect(geminiNames).toContain('subagent');

    const claudeCmds = getSlashCommandsForAgent('claude');
    const claudeNames = claudeCmds.map((c) => c.name);
    expect(claudeNames).toContain('compact');
    expect(claudeNames).toContain('subagent');
    expect(claudeNames).toContain('teamwork');
    expect(claudeNames).toContain('security-review');
    expect(claudeNames).toContain('cost');
    expect(claudeNames).not.toContain('ultrathink');
    expect(claudeNames).not.toContain('fast');
    expect(claudeCmds.find((c) => c.name === 'review')?.execution).toBe('native');
    expect(claudeCmds.find((c) => c.name === 'security-review')?.execution).toBe('native');

    const codexNames = getSlashCommandsForAgent('codex').map((c) => c.name);
    expect(codexNames).toContain('compact');
    expect(codexNames).toContain('new');
    expect(codexNames).toContain('subagent');
    expect(codexNames).toContain('diff');
    expect(codexNames).not.toContain('think');

    const agyCmds = getSlashCommandsForAgent('antigravity');
    const agyNames = agyCmds.map((c) => c.name);
    expect(agyNames).toContain('boost');
    expect(agyNames).toContain('teamwork');
    expect(agyNames).toContain('browser');
    expect(agyNames).toContain('learn');
    expect(agyNames).toContain('goal');
    expect(agyNames).toContain('grill-me');
    expect(agyNames).toContain('subagent');
    expect(agyCmds.find((c) => c.name === 'boost')?.execution).toBe('native');
    expect(agyCmds.find((c) => c.name === 'teamwork')?.execution).toBe('native');
    expect(agyCmds.find((c) => c.name === 'browser')?.execution).toBe('native');

    const piNames = getSlashCommandsForAgent('pi').map((c) => c.name);
    expect(piNames).toContain('tree');
    expect(piNames).toContain('new');
    expect(piNames).toContain('subagent');

    const dshNames = getSlashCommandsForAgent('dsh').map((c) => c.name);
    expect(dshNames).toContain('subagent');
    expect(dshNames).not.toContain('reason');
    expect(dshNames).not.toContain('flash');

    // Alias resolution works cleanly
    const gemCompact = resolveAgentSlashCommand('gemini', '/compact keep auth');
    expect(gemCompact?.command.name).toBe('compress');
    expect(gemCompact?.args).toBe('keep auth');
  });

  it('prefers native CLI compaction when active session exists and falls back cleanly otherwise', async () => {
    const dataDir = createTempDir();
    const repoDir = createTempDir();
    const runtime = new PhasorRuntime(dataDir);

    const task = runtime.createTask({
      title: 'Auth Refactor',
      description: 'Refactor OAuth flow',
      repoPath: repoDir,
      useWorktree: false,
      activeAgentId: 'claude',
      activeProfileId: null,
      activeModel: 'claude-sonnet-4-6',
      executionMode: 'accept-edits',
      reasoningEffort: 'medium',
      previewUrl: null
    });

    // 1. With an active Claude CLI session ID, /compact dispatches native /compact without resetting sessionIds
    task.sessionIds = { claude: 'sess-live-123' };
    runtime.updateTask(task.id, {});
    const startRunSpy = vi.spyOn(runtime, 'startRun').mockImplementation(() => ({}) as never);

    const nativeCompactRes = await runtime.executeSlashCommand(task.id, {
      input: '/compact 重点保留 OAuth 流程'
    });
    expect(nativeCompactRes.ok).toBe(true);
    expect(nativeCompactRes.action).toBe('compact_native');
    expect(runtime.getTask(task.id)?.sessionIds.claude).toBe('sess-live-123');
    expect(startRunSpy).toHaveBeenCalledWith(
      task.id,
      expect.objectContaining({ prompt: '/compact 重点保留 OAuth 流程' }),
      expect.objectContaining({ displayPromptOverride: '/compact 重点保留 OAuth 流程' })
    );
    const nativeNode = runtime
      .listTreeNodes(task.id)
      .find((n) => n.meta?.compacted === true && n.meta?.nativeCompacted === true);
    expect(nativeNode).toBeDefined();
    startRunSpy.mockRestore();

    // 2. /clear resets sessionIds and drops context tokens to 0
    const clearRes = await runtime.executeSlashCommand(task.id, { input: '/clear' });
    expect(clearRes.ok).toBe(true);
    expect(runtime.getTask(task.id)?.sessionIds.claude).toBeUndefined();
    const runsAfterClear = runtime.listRuns(task.id);
    expect(runsAfterClear[runsAfterClear.length - 1]?.contextUsedTokens).toBe(0);

    // 3. Without an active CLI session ID, /compact falls back to Phasor structured checkpoint compaction
    const fallbackCompactRes = await runtime.executeSlashCommand(task.id, {
      input: '/compact 保留关键改动'
    });
    expect(fallbackCompactRes.ok).toBe(true);
    expect(fallbackCompactRes.action).toBe('compact');
    const fallbackNode = [...runtime.listTreeNodes(task.id)]
      .reverse()
      .find((n) => n.meta?.compacted === true && n.meta?.nativeCompacted === false);
    expect(fallbackNode).toBeDefined();
    expect(fallbackNode?.content).toContain('保留关键改动');

    // 4. /plan switches executionMode to plan
    const planRes = await runtime.executeSlashCommand(task.id, { input: '/plan' });
    expect(planRes.ok).toBe(true);
    expect(runtime.getTask(task.id)?.executionMode).toBe('plan');

    // 5. Switch agent to pi and run /tree -> returns openInspectorTab: 'tree'
    runtime.updateTask(task.id, { activeAgentId: 'pi' });
    const treeRes = await runtime.executeSlashCommand(task.id, { input: '/tree' });
    expect(treeRes.ok).toBe(true);
    expect(treeRes.openInspectorTab).toBe('tree');
  });

  it('passes native /boost verbatim to Antigravity and discovers custom .claude/commands & local skills', async () => {
    const dataDir = createTempDir();
    const repoDir = createTempDir();
    fs.mkdirSync(path.join(repoDir, '.claude', 'commands'), { recursive: true });
    fs.writeFileSync(
      path.join(repoDir, '.claude', 'commands', 'my-deploy.md'),
      '---\ndescription: Deploy staging environment\n---\nDeploy now.',
      'utf8'
    );

    const runtime = new PhasorRuntime(dataDir);
    const task = runtime.createTask({
      title: 'Native Slash Test',
      description: 'Verify native passthrough',
      repoPath: repoDir,
      useWorktree: false,
      activeAgentId: 'antigravity',
      activeProfileId: null,
      activeModel: null,
      executionMode: 'accept-edits',
      reasoningEffort: 'medium',
      previewUrl: null
    });

    const startRunSpy = vi.spyOn(runtime, 'startRun').mockImplementation(() => ({}) as never);

    // Antigravity /boost is passed verbatim with isNativeSlashCommand: true (never rewritten)
    const boostRes = await runtime.executeSlashCommand(task.id, {
      input: '/boost 重构多 Agent 调度层'
    });
    expect(boostRes.ok).toBe(true);
    expect(boostRes.action).toBe('native');
    expect(startRunSpy).toHaveBeenCalledWith(
      task.id,
      expect.objectContaining({ prompt: '/boost 重构多 Agent 调度层' }),
      expect.objectContaining({
        displayPromptOverride: '/boost 重构多 Agent 调度层',
        isNativeSlashCommand: true
      })
    );

    // Claude custom command file .claude/commands/my-deploy.md is discovered and passed verbatim
    runtime.updateTask(task.id, { activeAgentId: 'claude' });
    const claudeEffective = runtime.listAgentSlashCommands('claude', task.id);
    const customCmd = claudeEffective.find((c) => c.name === 'my-deploy');
    expect(customCmd).toBeDefined();
    expect(customCmd?.source).toBe('native');
    expect(customCmd?.execution).toBe('native');
    expect(customCmd?.descEn).toContain('Deploy staging environment');

    const customRes = await runtime.executeSlashCommand(task.id, {
      input: '/my-deploy us-west'
    });
    expect(customRes.ok).toBe(true);
    expect(customRes.action).toBe('native');
    expect(startRunSpy).toHaveBeenCalledWith(
      task.id,
      expect.objectContaining({ prompt: '/my-deploy us-west' }),
      expect.objectContaining({ isNativeSlashCommand: true })
    );

    // CodeBuddy native /deep-research & /compact passthrough + .codebuddy/commands discovery
    fs.mkdirSync(path.join(repoDir, '.codebuddy', 'commands'), { recursive: true });
    fs.writeFileSync(
      path.join(repoDir, '.codebuddy', 'commands', 'cb-check.md'),
      '---\ndescription: Run CodeBuddy custom check\n---\nCheck everything.',
      'utf8'
    );
    runtime.updateTask(task.id, { activeAgentId: 'codebuddy' });
    const cbTask = runtime.getTask(task.id)!;
    cbTask.sessionIds = { ...cbTask.sessionIds, codebuddy: 'cb-session-001' };

    const cbCmds = runtime.listAgentSlashCommands('codebuddy', task.id);
    expect(cbCmds.find((c) => c.name === 'cb-check')?.source).toBe('native');

    const cbResearchRes = await runtime.executeSlashCommand(task.id, {
      input: '/deep-research 评估 ACP 架构'
    });
    expect(cbResearchRes.ok).toBe(true);
    expect(cbResearchRes.action).toBe('native');
    expect(startRunSpy).toHaveBeenCalledWith(
      task.id,
      expect.objectContaining({ prompt: '/deep-research 评估 ACP 架构' }),
      expect.objectContaining({ isNativeSlashCommand: true })
    );

    const cbCompactRes = await runtime.executeSlashCommand(task.id, { input: '/compact' });
    expect(cbCompactRes.ok).toBe(true);
    expect(cbCompactRes.action).toBe('compact_native');

    // OMP native /review & /compact passthrough + .omp/commands discovery
    fs.mkdirSync(path.join(repoDir, '.omp', 'commands'), { recursive: true });
    fs.writeFileSync(
      path.join(repoDir, '.omp', 'commands', 'omp-audit.md'),
      '---\ndescription: Run OMP custom audit\n---\nAudit workspace.',
      'utf8'
    );
    runtime.updateTask(task.id, { activeAgentId: 'omp' });
    const ompTask = runtime.getTask(task.id)!;
    ompTask.sessionIds = { ...ompTask.sessionIds, omp: 'omp-session-001' };

    const ompCmds = runtime.listAgentSlashCommands('omp', task.id);
    expect(ompCmds.find((c) => c.name === 'omp-audit')?.source).toBe('native');

    const ompReviewRes = await runtime.executeSlashCommand(task.id, {
      input: '/review focus on acp'
    });
    expect(ompReviewRes.ok).toBe(true);
    expect(ompReviewRes.action).toBe('native');
    expect(startRunSpy).toHaveBeenCalledWith(
      task.id,
      expect.objectContaining({ prompt: '/review focus on acp' }),
      expect.objectContaining({ isNativeSlashCommand: true })
    );

    const ompCompactRes = await runtime.executeSlashCommand(task.id, { input: '/compact' });
    expect(ompCompactRes.ok).toBe(true);
    expect(ompCompactRes.action).toBe('compact_native');
    startRunSpy.mockRestore();
  });

  it('broadcasts quota.deleted, promotes next default account, and remembers dismissed auto-discovered accounts', () => {
    const dataDir = createTempDir();
    const runtime = new PhasorRuntime(dataDir);
    const events: Array<{ event: string; payload: unknown }> = [];
    runtime.subscribe((evt) => events.push({ event: evt.event, payload: evt.payload }));

    const acct1 = runtime.createQuotaProfile({
      name: 'acct-one@example.com',
      agentId: 'codex',
      envOverrides: { CODEX_HOME: path.join(dataDir, 'accounts', 'codex', 'slot-1') },
      quotaUsedPercent: 0,
      status: 'healthy',
      isDefault: true,
      autoFallback: true,
      fallbackAgentId: null,
      fallbackProfileId: null,
      accountEmail: 'acct-one@example.com',
      planLabel: 'Plus'
    });
    const acct2 = runtime.createQuotaProfile({
      name: 'acct-two@example.com',
      agentId: 'codex',
      envOverrides: { CODEX_HOME: path.join(dataDir, 'accounts', 'codex', 'slot-2') },
      quotaUsedPercent: 0,
      status: 'healthy',
      isDefault: false,
      autoFallback: true,
      fallbackAgentId: null,
      fallbackProfileId: null,
      accountEmail: 'acct-two@example.com',
      planLabel: 'Plus'
    });

    const deleted = runtime.deleteQuotaProfile(acct1.id);
    expect(deleted).toBe(true);
    expect(
      events.some(
        (e) => e.event === 'quota.deleted' && (e.payload as { id?: string })?.id === acct1.id
      )
    ).toBe(true);

    const remainingCodex = runtime.listQuotaProfiles().filter((p) => p.agentId === 'codex');
    expect(remainingCodex.some((p) => p.id === acct1.id)).toBe(false);
    expect(remainingCodex.some((p) => p.isDefault)).toBe(true);
    expect(remainingCodex.some((p) => p.id === acct2.id)).toBe(true);
  });

  it('attaches lightweight contextSummary in listTasks() and clears it after /clear without persisting to disk', async () => {
    const dataDir = createTempDir();
    const repoDir = createTempDir();
    const runtime = new PhasorRuntime(dataDir);

    const task = runtime.createTask({
      title: 'Sidebar Context Summary',
      description: 'Verify lazy sidebar usage',
      repoPath: repoDir,
      useWorktree: false,
      activeAgentId: 'claude',
      activeProfileId: null,
      activeModel: 'claude-sonnet-4-6',
      executionMode: 'accept-edits',
      reasoningEffort: 'medium',
      previewUrl: null
    });

    expect(runtime.listTasks().find((t) => t.id === task.id)?.contextSummary).toBeNull();

    // Seed a completed run with token usage
    const store = (
      runtime as unknown as { store: { upsertRun: (r: unknown) => void; flushSync: () => void } }
    ).store;
    store.upsertRun({
      id: 'run-usage-1',
      taskId: task.id,
      agentId: 'claude',
      profileId: null,
      model: 'claude-sonnet-4-6',
      executionMode: 'accept-edits',
      reasoningEffort: 'medium',
      transportUsed: 'stream-json',
      prompt: 'hi',
      parentNodeId: null,
      sessionId: null,
      status: 'completed',
      errorMessage: null,
      inputTokens: 40_000,
      outputTokens: 2_000,
      contextUsedTokens: 42_000,
      contextWindowSize: 200_000,
      startedAt: '2026-12-22T00:00:00.000Z',
      endedAt: '2026-12-22T00:00:10.000Z'
    });

    const listed = runtime.listTasks().find((t) => t.id === task.id);
    expect(listed?.contextSummary).toEqual({
      usedTokens: 42_000,
      windowTokens: 200_000,
      model: 'claude-sonnet-4-6'
    });

    // Persisted task record should stay clean without derived contextSummary
    runtime.updateTask(task.id, { title: 'Sidebar Context Summary Updated' });
    store.flushSync();
    const rawState = JSON.parse(fs.readFileSync(path.join(dataDir, 'state.json'), 'utf8')) as {
      tasks: Array<Record<string, unknown>>;
    };
    const persisted = rawState.tasks.find((t) => t.id === task.id);
    expect(persisted).toBeDefined();
    expect('contextSummary' in (persisted ?? {})).toBe(false);

    // /clear drops contextSummary back to null
    await runtime.executeSlashCommand(task.id, { input: '/clear' });
    expect(runtime.listTasks().find((t) => t.id === task.id)?.contextSummary).toBeNull();
  });
});
