import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  captureGitDiffAsync,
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
