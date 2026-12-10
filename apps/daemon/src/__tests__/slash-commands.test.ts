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

    const claudeNames = getSlashCommandsForAgent('claude').map((c) => c.name);
    expect(claudeNames).toContain('compact');
    expect(claudeNames).toContain('agents');
    expect(claudeNames).toContain('teamwork');
    expect(claudeNames).toContain('security-review');
    expect(claudeNames).toContain('cost');
    expect(claudeNames).not.toContain('ultrathink');
    expect(claudeNames).not.toContain('fast');

    const codexNames = getSlashCommandsForAgent('codex').map((c) => c.name);
    expect(codexNames).toContain('compact');
    expect(codexNames).toContain('new');
    expect(codexNames).toContain('subagent');
    expect(codexNames).toContain('diff');
    expect(codexNames).not.toContain('think');

    const agyNames = getSlashCommandsForAgent('antigravity').map((c) => c.name);
    expect(agyNames).toContain('goal');
    expect(agyNames).toContain('grill-me');
    expect(agyNames).toContain('subagent');
    expect(agyNames).toContain('teamwork');
    expect(agyNames).not.toContain('boost');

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
    const startRunSpy = vi.spyOn(runtime, 'startRun').mockImplementation(() => ({} as never));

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
});
