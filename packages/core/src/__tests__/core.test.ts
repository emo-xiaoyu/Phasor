import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { EventNode, Task } from '@phasor/protocol';
import {
  buildAgentSwitchContextPrompt,
  captureGitDiffAsync,
  collectAgentSwitchContextNodes,
  EventTreeStore,
  LocalSecretVault,
  PhasorStore,
  slugify
} from '../index.js';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-core-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('LocalSecretVault', () => {
  it('encrypts and decrypts secrets round-trip and tolerates legacy plaintext', () => {
    const dir = makeTempDir();
    const vault = new LocalSecretVault(dir);
    const cipher = vault.encrypt('sk-super-secret-123');
    expect(cipher.startsWith('enc:v1:')).toBe(true);
    expect(cipher).not.toContain('sk-super-secret-123');
    expect(vault.decrypt(cipher)).toBe('sk-super-secret-123');
    expect(vault.decrypt('legacy-plaintext')).toBe('legacy-plaintext');

    // Reloading vault from same dataDir decrypts previously persisted secrets
    const reloaded = new LocalSecretVault(dir);
    expect(reloaded.decrypt(cipher)).toBe('sk-super-secret-123');
  });
});

describe('PhasorStore', () => {
  it('encrypts sensitive settings and envOverrides on disk while exposing plaintext in memory', () => {
    const dir = makeTempDir();
    const store = new PhasorStore(dir);
    const settings = store.getSettings();
    settings.channels.accessToken = 'my-lan-secret-token';
    settings.bot.im.telegramBotToken = 'tg-bot-token-xyz';
    store.saveSettings(settings);

    const rawDisk = fs.readFileSync(path.join(dir, 'state.json'), 'utf8');
    expect(rawDisk).not.toContain('my-lan-secret-token');
    expect(rawDisk).not.toContain('tg-bot-token-xyz');
    expect(rawDisk).toContain('enc:v1:');
    expect(rawDisk).toContain('"schemaVersion": 2');

    const reopened = new PhasorStore(dir);
    expect(reopened.getSettings().channels.accessToken).toBe('my-lan-secret-token');
    expect(reopened.getSettings().bot.im.telegramBotToken).toBe('tg-bot-token-xyz');
  });

  it('backs up corrupt state.json instead of silently discarding it', () => {
    const dir = makeTempDir();
    fs.writeFileSync(path.join(dir, 'state.json'), '{ invalid json !!!', 'utf8');

    const store = new PhasorStore(dir);
    expect(store.listTasks()).toEqual([]);

    const files = fs.readdirSync(dir);
    expect(files.some((f) => f.startsWith('state.json.corrupt.'))).toBe(true);
  });

  it('migrates legacy accept-edits defaults to full-auto once while preserving explicit modes', () => {
    const dir = makeTempDir();
    const now = new Date().toISOString();
    fs.writeFileSync(
      path.join(dir, 'state.json'),
      JSON.stringify({
        schemaVersion: 2,
        tasks: [
          {
            id: 't-legacy',
            title: 'Legacy Default Task',
            description: '',
            repoPath: dir,
            branchName: 'main',
            worktreePath: dir,
            useWorktree: false,
            status: 'todo',
            activeAgentId: 'antigravity',
            activeProfileId: null,
            executionMode: 'accept-edits',
            previewUrl: null,
            createdAt: now,
            updatedAt: now
          },
          {
            id: 't-plan',
            title: 'Explicit Plan Task',
            description: '',
            repoPath: dir,
            branchName: 'main',
            worktreePath: dir,
            useWorktree: false,
            status: 'todo',
            activeAgentId: 'claude',
            activeProfileId: null,
            executionMode: 'plan',
            previewUrl: null,
            createdAt: now,
            updatedAt: now
          }
        ],
        runs: [],
        artifacts: [],
        quotaProfiles: [],
        settings: {
          permissions: {
            defaultExecutionMode: 'accept-edits'
          },
          engines: {
            claude: {
              agentId: 'claude',
              defaultExecutionMode: 'accept-edits'
            }
          }
        }
      }),
      'utf8'
    );

    const store = new PhasorStore(dir);
    expect(store.getSettings().permissions.defaultExecutionMode).toBe('full-auto');
    expect(store.getSettings().permissions.defaultExecutionModeVersion).toBe(2);
    expect(store.getSettings().engines.claude?.defaultExecutionMode).toBe('full-auto');
    expect(store.getTask('t-legacy')?.executionMode).toBe('full-auto');
    expect(store.getTask('t-plan')?.executionMode).toBe('plan');

    // Subsequent user opt-in back to accept-edits is preserved across restarts
    const updated = store.getSettings();
    updated.permissions.defaultExecutionMode = 'accept-edits';
    store.saveSettings(updated);
    const reloaded = new PhasorStore(dir);
    expect(reloaded.getSettings().permissions.defaultExecutionMode).toBe('accept-edits');
  });
});

describe('EventTreeStore', () => {
  it('appends, lists, caches latest node, and rejects unsafe taskIds', () => {
    const dir = makeTempDir();
    const trees = new EventTreeStore(dir);

    expect(() => trees.list('../escape')).toThrow(/Invalid taskId/);
    expect(trees.getLatestNode('task-1')).toBeNull();

    const n1 = trees.append({
      id: 'node-1',
      taskId: 'task-1',
      runId: 'run-1',
      parentId: null,
      type: 'prompt',
      agentId: 'simulator',
      title: 'Prompt',
      content: 'Hello',
      meta: {},
      createdAt: new Date().toISOString()
    });
    const n2 = trees.append({
      id: 'node-2',
      taskId: 'task-1',
      runId: 'run-1',
      parentId: n1.id,
      type: 'message',
      agentId: 'simulator',
      title: 'Reply',
      content: 'World',
      meta: {},
      createdAt: new Date().toISOString()
    });

    expect(trees.getLatestNode('task-1')?.id).toBe(n2.id);
    expect(trees.list('task-1')).toHaveLength(2);

    trees.remove('task-1');
    expect(trees.getLatestNode('task-1')).toBeNull();
  });
});

describe('worktree helpers', () => {
  it('slugifies titles safely and handles non-git directories asynchronously', async () => {
    expect(slugify('Fix Auth / CORS Middleware!')).toBe('fix-auth-cors-middleware');
    expect(slugify('中文任务')).toBe('task');

    const dir = makeTempDir();
    const snap = await captureGitDiffAsync(dir);
    expect(snap.stat).toBe('Not a Git repository');
    expect(snap.changedFiles).toEqual([]);
  });
});

describe('cross-agent switch context sync', () => {
  const makeNode = (
    id: string,
    agentId: string,
    type: EventNode['type'],
    content: string
  ): EventNode => ({
    id,
    taskId: 'task-1',
    runId: 'run-1',
    parentId: null,
    type,
    agentId,
    title: `${type}-${id}`,
    content,
    meta: {},
    createdAt: new Date().toISOString()
  });

  it('skips injection for empty history or continuous same-agent turns with an active session', () => {
    expect(
      collectAgentSwitchContextNodes({
        nodes: [],
        targetAgentId: 'codex',
        hasResumeSession: false
      }).shouldInject
    ).toBe(false);

    const sameAgentNodes = [
      makeNode('n1', 'codex', 'prompt', 'Implement feature A'),
      makeNode('n2', 'codex', 'message', 'Done implementing feature A')
    ];
    expect(
      collectAgentSwitchContextNodes({
        nodes: sameAgentNodes,
        targetAgentId: 'codex',
        hasResumeSession: true
      }).shouldInject
    ).toBe(false);
  });

  it('injects full recent trajectory when switching to a fresh agent and incremental delta when switching back', () => {
    const nodes = [
      makeNode('n1', 'opencode', 'prompt', 'Create API route'),
      makeNode('n2', 'opencode', 'message', 'Created /api/health'),
      makeNode('n3', 'codex', 'prompt', 'Add validation'),
      makeNode('n4', 'codex', 'message', 'Added Zod validation')
    ];

    // First time switching to claude (no resume session): gets full trajectory
    const toClaude = collectAgentSwitchContextNodes({
      nodes,
      targetAgentId: 'claude',
      hasResumeSession: false
    });
    expect(toClaude.shouldInject).toBe(true);
    expect(toClaude.previousAgentId).toBe('codex');
    expect(toClaude.isIncremental).toBe(false);
    expect(toClaude.contextNodes.map((n) => n.id)).toEqual(['n1', 'n2', 'n3', 'n4']);

    // Switching back to opencode (has resume session): gets only delta after n2
    const backToOpencode = collectAgentSwitchContextNodes({
      nodes,
      targetAgentId: 'opencode',
      hasResumeSession: true
    });
    expect(backToOpencode.shouldInject).toBe(true);
    expect(backToOpencode.previousAgentId).toBe('codex');
    expect(backToOpencode.isIncremental).toBe(true);
    expect(backToOpencode.contextNodes.map((n) => n.id)).toEqual(['n3', 'n4']);

    const prompt = buildAgentSwitchContextPrompt({
      task: {
        id: 'task-1',
        title: 'API Refactor',
        description: 'Refactor endpoints',
        branchName: 'feat/api',
        worktreePath: '/repo/wt'
      } as Task,
      contextNodes: backToOpencode.contextNodes,
      changedFiles: ['src/routes.ts'],
      previousAgentId: backToOpencode.previousAgentId,
      isIncremental: backToOpencode.isIncremental,
      userPrompt: 'Now write unit tests'
    });
    expect(prompt).toContain('[Cross-Agent Context Sync]');
    expect(prompt).toContain('src/routes.ts');
    expect(prompt).toContain('Added Zod validation');
    expect(prompt).toContain('Now write unit tests');
  });

  it('injects prior context when switching to a fresh session slot on the same agent', () => {
    const nodes = [
      makeNode('n1', 'claude', 'prompt', 'Draft architecture'),
      makeNode('n2', 'claude', 'message', 'Here is the architecture')
    ];
    const check = collectAgentSwitchContextNodes({
      nodes,
      targetAgentId: 'claude',
      hasResumeSession: false
    });
    expect(check.shouldInject).toBe(true);
    expect(check.isIncremental).toBe(false);
    expect(check.contextNodes).toHaveLength(2);
  });
});
