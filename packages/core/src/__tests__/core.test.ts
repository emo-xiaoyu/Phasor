import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  type EventNode,
  HandoverInputSchema,
  type Task,
  TaskSchema,
  UnifiedProviderSchema
} from '@phasor/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildAgentSwitchContextPrompt,
  captureGitDiff,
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

  it('refuses to overwrite a corrupted master key file instead of silently regenerating it', () => {
    const dir = makeTempDir();
    const keyFile = path.join(dir, '.phasor-key');
    fs.writeFileSync(keyFile, 'truncated-not-valid-hex', { encoding: 'utf8', mode: 0o600 });

    expect(() => new LocalSecretVault(dir)).toThrow(/invalid or corrupted/i);
    // Original file content must remain untouched for recovery
    expect(fs.readFileSync(keyFile, 'utf8')).toBe('truncated-not-valid-hex');
  });

  it('refuses to regenerate when an existing master key file cannot be read', () => {
    if (
      process.platform === 'win32' ||
      (typeof process.getuid === 'function' && process.getuid() === 0)
    ) {
      return;
    }
    const dir = makeTempDir();
    const vault = new LocalSecretVault(dir);
    const cipher = vault.encrypt('keep-me-safe');
    const keyFile = path.join(dir, '.phasor-key');
    const originalHex = fs.readFileSync(keyFile, 'utf8');
    fs.chmodSync(keyFile, 0o000);
    try {
      expect(() => new LocalSecretVault(dir)).toThrow(/Failed to read Phasor master key file/i);
    } finally {
      fs.chmodSync(keyFile, 0o600);
    }
    expect(fs.readFileSync(keyFile, 'utf8')).toBe(originalHex);
    expect(new LocalSecretVault(dir).decrypt(cipher)).toBe('keep-me-safe');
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

  it('retains dirty flag when flushSync fails and persists cleanly once writable again', () => {
    if (
      process.platform === 'win32' ||
      (typeof process.getuid === 'function' && process.getuid() === 0)
    ) {
      return;
    }
    const dir = makeTempDir();
    const store = new PhasorStore(dir);
    const now = new Date().toISOString();
    store.upsertTask(
      TaskSchema.parse({
        id: 't-persist-retry',
        title: 'Survive transient write error',
        description: '',
        repoPath: dir,
        branchName: 'main',
        worktreePath: dir,
        useWorktree: false,
        status: 'todo',
        activeAgentId: 'simulator',
        activeProfileId: null,
        executionMode: 'full-auto',
        previewUrl: null,
        createdAt: now,
        updatedAt: now
      })
    );

    // Make dir read-only so writeToDisk fails
    fs.chmodSync(dir, 0o500);
    try {
      expect(() => store.flushSync()).toThrow();
    } finally {
      fs.chmodSync(dir, 0o700);
    }

    // Because dirty remained true, a subsequent flushSync MUST persist the task
    store.flushSync();
    const reloaded = new PhasorStore(dir);
    expect(reloaded.getTask('t-persist-retry')?.title).toBe('Survive transient write error');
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

  it('migrates legacy miniHud glyph default back to vector once while preserving explicit choices', () => {
    const dir = makeTempDir();
    fs.writeFileSync(
      path.join(dir, 'state.json'),
      JSON.stringify({
        schemaVersion: 2,
        tasks: [],
        runs: [],
        artifacts: [],
        quotaProfiles: [],
        settings: {
          miniHud: {
            formFactor: 'desk-pet-strip',
            artStyle: 'glyph',
            edge: 'bottom'
          }
        }
      }),
      'utf8'
    );

    const store = new PhasorStore(dir);
    expect(store.getSettings().miniHud.artStyle).toBe('vector');
    expect(store.getSettings().miniHud.artStyleDefaultVersion).toBe(2);
    expect(store.getSettings().miniHud.formFactor).toBe('desk-pet-strip');

    // Subsequent explicit user selection of glyph must persist across restarts
    const next = store.getSettings();
    next.miniHud.artStyle = 'glyph';
    store.saveSettings(next);
    const reloaded = new PhasorStore(dir);
    expect(reloaded.getSettings().miniHud.artStyle).toBe('glyph');
    expect(reloaded.getSettings().miniHud.artStyleDefaultVersion).toBe(2);

    // Explicit non-glyph legacy artStyle (e.g. pixel) is untouched during migration
    const dirPixel = makeTempDir();
    fs.writeFileSync(
      path.join(dirPixel, 'state.json'),
      JSON.stringify({
        schemaVersion: 2,
        tasks: [],
        runs: [],
        artifacts: [],
        quotaProfiles: [],
        settings: {
          miniHud: {
            artStyle: 'pixel'
          }
        }
      }),
      'utf8'
    );
    const pixelStore = new PhasorStore(dirPixel);
    expect(pixelStore.getSettings().miniHud.artStyle).toBe('pixel');
    expect(pixelStore.getSettings().miniHud.artStyleDefaultVersion).toBe(2);
    expect(pixelStore.getSettings().miniHud.idleDisplay).toBe('sleeping-bot');
    expect(pixelStore.getSettings().miniHud.idleDisplayDefaultVersion).toBe(2);
  });

  it('migrates legacy miniHud logo idleDisplay to sleeping-bot once while preserving explicit logo choice', () => {
    const dir = makeTempDir();
    fs.writeFileSync(
      path.join(dir, 'state.json'),
      JSON.stringify({
        schemaVersion: 2,
        tasks: [],
        runs: [],
        artifacts: [],
        quotaProfiles: [],
        settings: {
          miniHud: {
            artStyle: 'pixel',
            artStyleDefaultVersion: 2,
            idleDisplay: 'logo'
          }
        }
      }),
      'utf8'
    );

    const store = new PhasorStore(dir);
    expect(store.getSettings().miniHud.artStyle).toBe('pixel');
    expect(store.getSettings().miniHud.idleDisplay).toBe('sleeping-bot');
    expect(store.getSettings().miniHud.idleDisplayDefaultVersion).toBe(2);

    // Subsequent explicit user selection of logo must persist across restarts
    const next = store.getSettings();
    next.miniHud.idleDisplay = 'logo';
    store.saveSettings(next);
    const reloaded = new PhasorStore(dir);
    expect(reloaded.getSettings().miniHud.idleDisplay).toBe('logo');
    expect(reloaded.getSettings().miniHud.idleDisplayDefaultVersion).toBe(2);
  });

  it('preserves workbuddy tasks, sessionIds, profiles, and provider targets across restarts', () => {
    const dir = makeTempDir();
    const now = new Date().toISOString();
    const store = new PhasorStore(dir);

    store.upsertTask({
      id: 'task-wb-1',
      title: 'WorkBuddy Session',
      description: '',
      repoPath: dir,
      branchName: 'main',
      worktreePath: dir,
      useWorktree: false,
      status: 'review',
      activeAgentId: 'workbuddy',
      activeProfileId: 'profile-workbuddy-main',
      activeModel: 'hy4-flash',
      executionMode: 'full-auto',
      reasoningEffort: 'high',
      previewUrl: null,
      sessionIds: { workbuddy: 'wb-session-123' },
      kind: 'task',
      parentTaskId: null,
      subTopicKind: null,
      forkFromNodeId: null,
      worktreeMode: 'isolated',
      priority: 'normal',
      tags: [],
      checklist: [],
      archived: false,
      pinned: false,
      createdAt: now,
      updatedAt: now
    });

    const settings = store.getSettings();
    settings.providers = [
      UnifiedProviderSchema.parse({
        id: 'prov-wb',
        name: 'Custom WorkBuddy Provider',
        protocol: 'openai',
        baseUrl: 'https://example.com/v1',
        apiKey: 'sk-test-wb',
        targetAgents: ['workbuddy']
      })
    ];
    store.saveSettings(settings);
    store.flushSync();

    const reloaded = new PhasorStore(dir);
    const task = reloaded.getTask('task-wb-1');
    expect(task?.activeAgentId).toBe('workbuddy');
    expect(task?.sessionIds?.workbuddy).toBe('wb-session-123');
    expect(task?.sessionIds?.codebuddy).toBeUndefined();
    expect(reloaded.listQuotaProfiles().some((p) => p.agentId === 'workbuddy')).toBe(true);
    expect(reloaded.getSettings().providers[0]?.targetAgents).toEqual(['workbuddy']);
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

  it('preserves full filename on unstaged first line in captureGitDiff and encrypts all secret categories at rest', () => {
    const dir = makeTempDir();
    execFileSync('git', ['init'], { cwd: dir, stdio: 'ignore' });
    execFileSync('git', ['config', 'user.email', 'test@phasor.dev'], { cwd: dir, stdio: 'ignore' });
    execFileSync('git', ['config', 'user.name', 'Phasor Test'], { cwd: dir, stdio: 'ignore' });
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'src', 'index.ts'), 'export const v = 1;\n', 'utf8');
    execFileSync('git', ['add', '.'], { cwd: dir, stdio: 'ignore' });
    execFileSync('git', ['commit', '-m', 'init'], { cwd: dir, stdio: 'ignore' });
    // Unstaged modification on first file produces " M src/index.ts"
    fs.writeFileSync(path.join(dir, 'src', 'index.ts'), 'export const v = 2;\n', 'utf8');

    const diff = captureGitDiff(dir);
    expect(diff.changedFiles).toContain('src/index.ts');
    expect(diff.changedFiles).not.toContain('rc/index.ts');
    expect(diff.diff).toContain('export const v = 2;');

    // Staged changes (git add) must also be captured in diff & stat
    execFileSync('git', ['add', 'src/index.ts'], { cwd: dir, stdio: 'ignore' });
    const stagedDiff = captureGitDiff(dir);
    expect(stagedDiff.changedFiles).toContain('src/index.ts');
    expect(stagedDiff.diff).toContain('export const v = 2;');
    expect(stagedDiff.stat).toContain('src/index.ts');

    const handoverParsed = HandoverInputSchema.parse({
      targetAgentId: 'codex',
      reason: 'Need backend verification',
      additionalInstruction: 'Run integration tests'
    });
    expect(handoverParsed.note).toContain('Need backend verification');
    expect(handoverParsed.note).toContain('Run integration tests');

    // Verify all extended secret fields are encrypted in state.json and decrypt() preserves ciphertext on key mismatch
    const dataDir = makeTempDir();
    const store = new PhasorStore(dataDir);
    const cur = store.getSettings();
    store.saveSettings({
      ...cur,
      remote: {
        ...cur.remote,
        relay: {
          ...cur.remote.relay,
          sharedSecret: 'relay-secret-xyz-123'
        }
      },
      voice: {
        ...cur.voice,
        customSttApiKey: 'stt-key-abc-456'
      }
    });
    const rawDisk = fs.readFileSync(path.join(dataDir, 'state.json'), 'utf8');
    expect(rawDisk).not.toContain('relay-secret-xyz-123');
    expect(rawDisk).not.toContain('stt-key-abc-456');
    expect(rawDisk).toContain('enc:v1:');

    const vaultA = new LocalSecretVault(makeTempDir());
    const vaultB = new LocalSecretVault(makeTempDir());
    const enc = vaultA.encrypt('super-secret-value');
    // Mismatched vault preserves ciphertext instead of wiping to ''
    expect(vaultB.decrypt(enc)).toBe(enc);
  });
});
