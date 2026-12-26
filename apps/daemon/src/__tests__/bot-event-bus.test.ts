import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PhasorStore } from '@phasor/core';
import type { WsEvent } from '@phasor/protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BotEventBus,
  buildBotJobDeepLink,
  verifyHmacSha256Signature
} from '../services/bot-event-bus.js';
import { BotInboxService } from '../services/bot-inbox-service.js';
import { BotJobQueue } from '../services/bot-job-queue.js';

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-bot-events-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('Phase 3 Bot Event Bus & Webhook Connectors', () => {
  it('verifies GitHub/generic HMAC-SHA256 webhook signatures securely', () => {
    const secret = 'phasor-test-secret-123';
    const rawBody = JSON.stringify({ action: 'completed', conclusion: 'failure' });
    const validSig =
      `sha256=${crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex')}`;

    expect(verifyHmacSha256Signature(rawBody, validSig, secret)).toBe(true);
    expect(verifyHmacSha256Signature(`${rawBody} `, validSig, secret)).toBe(false);
    expect(verifyHmacSha256Signature(rawBody, 'sha256=deadbeef', secret)).toBe(false);
    expect(verifyHmacSha256Signature(rawBody, undefined, secret)).toBe(false);
    expect(verifyHmacSha256Signature(rawBody, validSig, '')).toBe(false);
  });

  it('ingests GitHub CI failure -> creates Look Around BotJob, Inbox approval, deep link, deduplicates, and supports replay', async () => {
    const dir = createTempDir();
    const store = new PhasorStore(dir);
    const wsEvents: WsEvent[] = [];
    const inbox = new BotInboxService(
      store,
      { listApprovals: () => [], resolveApproval: () => null },
      (evt) => wsEvents.push(evt)
    );
    const queue = new BotJobQueue(store, dir, inbox, (evt) => wsEvents.push(evt));
    const bus = new BotEventBus(dir, queue, inbox, (evt) => wsEvents.push(evt));
    const notified = vi.fn();
    bus.setNotifyCallback(notified);

    const payload = {
      action: 'completed',
      repository: { full_name: 'acme/phasor' },
      sender: { login: 'octocat' },
      workflow_run: {
        name: 'CI / Unit Tests',
        conclusion: 'failure',
        head_branch: 'main',
        html_url: 'https://github.com/acme/phasor/actions/runs/9001'
      }
    };

    const first = await bus.ingestGitHubWebhook({
      eventType: 'workflow_run',
      deliveryId: 'gh-deliv-9001',
      botId: 'bot-ci',
      payload
    });

    expect(first.ignored).toBe(false);
    expect(first.deduplicated).toBe(false);
    expect(first.job).not.toBeNull();
    expect(first.job?.status).toBe('waiting_user');
    expect(first.job?.policy.workMode).toBe('look_around');
    expect(first.event.untrustedExternal).toBe(true);
    expect(first.event.actor).toBe('octocat');
    expect(first.event.deepLink).toBe(buildBotJobDeepLink('bot-ci', first.job!.id));
    expect(notified).toHaveBeenCalledTimes(1);

    // Inbox should ask user to approve spawning an isolated Worker
    const pendingInbox = inbox.list({ botId: 'bot-ci', status: 'pending' });
    expect(pendingInbox).toHaveLength(1);
    expect(pendingInbox[0].options.some((o) => o.action === 'spawn_worker')).toBe(true);

    // Duplicate deliveryId must be deduplicated
    const dup = await bus.ingestGitHubWebhook({
      eventType: 'workflow_run',
      deliveryId: 'gh-deliv-9001',
      botId: 'bot-ci',
      payload
    });
    expect(dup.deduplicated).toBe(true);
    expect(dup.job?.id).toBe(first.job?.id);
    expect(notified).toHaveBeenCalledTimes(1);

    // Non-failure workflow_run is recorded as ignored with no job
    const okRun = await bus.ingestGitHubWebhook({
      eventType: 'workflow_run',
      deliveryId: 'gh-deliv-9002',
      botId: 'bot-ci',
      payload: {
        ...payload,
        workflow_run: { ...payload.workflow_run, conclusion: 'success' }
      }
    });
    expect(okRun.ignored).toBe(true);
    expect(okRun.job).toBeNull();

    // Replay original CI failure event -> creates a fresh job
    const replayed = await bus.replayEvent(first.event.id);
    expect(replayed).toBeDefined();
    expect(replayed?.event.status).toBe('replayed');
    expect(replayed?.job?.id).not.toBe(first.job?.id);

    const history = bus.listEvents({ botId: 'bot-ci', source: 'github' });
    expect(history.length).toBeGreaterThanOrEqual(3);

    queue.dispose();
  });

  it('normalizes Feishu and Telegram external events with deduplication', async () => {
    const dir = createTempDir();
    const store = new PhasorStore(dir);
    const inbox = new BotInboxService(
      store,
      { listApprovals: () => [], resolveApproval: () => null },
      () => {}
    );
    const queue = new BotJobQueue(store, dir, inbox, () => {});
    const bus = new BotEventBus(dir, queue, inbox, () => {});

    const feishu = await bus.ingestExternalChannelEvent({
      source: 'feishu',
      eventType: 'im.message.receive_v1',
      deliveryId: 'feishu-evt-1',
      botId: 'default-bot',
      actor: 'ou_12345',
      title: '飞书消息：请检查今日失败任务',
      summary: '来自飞书群聊的指令'
    });
    expect(feishu.deduplicated).toBe(false);
    expect(feishu.job?.status).toBe('succeeded');
    expect(feishu.event.deepLink).toContain('phasor://bot/default-bot/job/');

    const feishuDup = await bus.ingestExternalChannelEvent({
      source: 'feishu',
      eventType: 'im.message.receive_v1',
      deliveryId: 'feishu-evt-1',
      botId: 'default-bot',
      actor: 'ou_12345',
      title: '飞书消息：请检查今日失败任务',
      summary: '重复推送'
    });
    expect(feishuDup.deduplicated).toBe(true);

    queue.dispose();
  });
});
