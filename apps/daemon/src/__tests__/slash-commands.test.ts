import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getSlashCommandsForAgent, resolveAgentSlashCommand } from '@phasor/protocol';
import { afterEach, describe, expect, it } from 'vitest';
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
  it('provides distinct official slash command sets per agent', () => {
    const geminiNames = getSlashCommandsForAgent('gemini').map((c) => c.name);
    expect(geminiNames).toContain('compress');
    expect(geminiNames).toContain('memory');
    expect(geminiNames).toContain('stats');

    const claudeNames = getSlashCommandsForAgent('claude').map((c) => c.name);
    expect(claudeNames).toContain('compact');
    expect(claudeNames).toContain('security-review');
    expect(claudeNames).toContain('cost');
    expect(claudeNames).toContain('ultrathink');

    const codexNames = getSlashCommandsForAgent('codex').map((c) => c.name);
    expect(codexNames).toContain('compact');
    expect(codexNames).toContain('new');
    expect(codexNames).toContain('diff');

    const agyNames = getSlashCommandsForAgent('antigravity').map((c) => c.name);
    expect(agyNames).toContain('goal');
    expect(agyNames).toContain('grill-me');
    expect(agyNames).toContain('boost');

    const piNames = getSlashCommandsForAgent('pi').map((c) => c.name);
    expect(piNames).toContain('tree');
    expect(piNames).toContain('new');

    const dshNames = getSlashCommandsForAgent('dsh').map((c) => c.name);
    expect(dshNames).toContain('reason');
    expect(dshNames).toContain('flash');

    // Alias resolution works cleanly
    const gemCompact = resolveAgentSlashCommand('gemini', '/compact keep auth');
    expect(gemCompact?.command.name).toBe('compress');
    expect(gemCompact?.args).toBe('keep auth');
  });

  it('executes /compact, /clear, /plan, /ultrathink, and /tree on daemon runtime', () => {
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

    // Simulate an existing CLI session ID on the task
    task.sessionIds = { claude: 'sess-old-123' };
    runtime.updateTask(task.id, {});

    // 1. /compact resets session ID and appends a compacted handover checkpoint
    const compactRes = runtime.executeSlashCommand(task.id, {
      input: '/compact 重点保留 OAuth 流程'
    });
    expect(compactRes.ok).toBe(true);
    expect(compactRes.action).toBe('compact');
    const updatedAfterCompact = runtime.getTask(task.id)!;
    expect(updatedAfterCompact.sessionIds.claude).toBeUndefined();
    const nodesAfterCompact = runtime.listTreeNodes(task.id);
    const compactNode = nodesAfterCompact.find((n) => n.meta?.compacted === true);
    expect(compactNode).toBeDefined();
    expect(compactNode?.content).toContain('重点保留 OAuth 流程');

    // 2. /plan switches executionMode to plan
    const planRes = runtime.executeSlashCommand(task.id, { input: '/plan' });
    expect(planRes.ok).toBe(true);
    expect(runtime.getTask(task.id)?.executionMode).toBe('plan');

    // 3. /ultrathink switches reasoningEffort to max
    const effortRes = runtime.executeSlashCommand(task.id, { input: '/ultrathink' });
    expect(effortRes.ok).toBe(true);
    expect(runtime.getTask(task.id)?.reasoningEffort).toBe('max');

    // 4. /clear appends a sessionCleared boundary & drops context tokens to 0
    const clearRes = runtime.executeSlashCommand(task.id, { input: '/clear' });
    expect(clearRes.ok).toBe(true);
    const runs = runtime.listRuns(task.id);
    expect(runs[runs.length - 1]?.contextUsedTokens).toBe(0);

    // 5. Switch agent to pi and run /tree -> returns openInspectorTab: 'tree'
    runtime.updateTask(task.id, { activeAgentId: 'pi' });
    const treeRes = runtime.executeSlashCommand(task.id, { input: '/tree' });
    expect(treeRes.ok).toBe(true);
    expect(treeRes.openInspectorTab).toBe('tree');
  });
});
