import type { ApprovalRequest } from '@phasor/protocol';
import { describe, expect, it } from 'vitest';
import { decodeFeishuFrame, encodeFeishuFrame } from '../services/feishu-ws.js';
import {
  buildFeishuApprovalCard,
  buildTelegramApprovalPayload,
  parseFeishuCardApprovalAction,
  parseTelegramApprovalCallback
} from '../services/im-cards.js';

const SAMPLE_APPROVAL: ApprovalRequest = {
  id: 'appr-1001',
  taskId: 'task-42',
  runId: 'run-9',
  agentId: 'claude',
  title: 'Run shell command',
  description: 'rm -rf dist && pnpm build',
  toolName: 'bash',
  options: [],
  status: 'pending',
  selectedOptionId: null,
  createdAt: new Date().toISOString(),
  resolvedAt: null
};

describe('IM interactive approval cards', () => {
  it('builds Telegram inline keyboard and parses callback data', () => {
    const payload = buildTelegramApprovalPayload(SAMPLE_APPROVAL, 'Refactor API');
    expect(payload.text).toContain('Refactor API');
    expect(payload.text).toContain('bash');
    expect(payload.reply_markup.inline_keyboard.length).toBe(2);

    const allowBtn = payload.reply_markup.inline_keyboard[0][0];
    expect(parseTelegramApprovalCallback(allowBtn.callback_data)).toEqual({
      approvalId: 'appr-1001',
      decision: 'allow_once'
    });

    const alwaysBtn = payload.reply_markup.inline_keyboard[0][1];
    expect(parseTelegramApprovalCallback(alwaysBtn.callback_data)).toEqual({
      approvalId: 'appr-1001',
      decision: 'allow_always'
    });

    const rejectBtn = payload.reply_markup.inline_keyboard[1][0];
    expect(parseTelegramApprovalCallback(rejectBtn.callback_data)).toEqual({
      approvalId: 'appr-1001',
      decision: 'reject'
    });

    expect(parseTelegramApprovalCallback('unrelated:foo')).toBeNull();
  });

  it('builds Feishu interactive approval cards and parses v2 & legacy callbacks', () => {
    const pendingCard = buildFeishuApprovalCard(SAMPLE_APPROVAL, { taskTitle: 'Refactor API' });
    expect((pendingCard.header as { template: string }).template).toBe('orange');
    const elements = pendingCard.elements as Array<{
      tag: string;
      actions?: Array<{ value: Record<string, unknown> }>;
    }>;
    const actionEl = elements.find((el) => el.tag === 'action');
    expect(actionEl?.actions?.length).toBe(3);

    // Schema 2.0 callback
    const v2Payload = {
      header: { event_type: 'card.action.trigger' },
      event: {
        action: {
          value: actionEl?.actions?.[0].value
        }
      }
    };
    expect(parseFeishuCardApprovalAction(v2Payload)).toEqual({
      approvalId: 'appr-1001',
      decision: 'allow_once'
    });

    // Legacy callback
    const legacyPayload = {
      action: {
        value: actionEl?.actions?.[2].value
      }
    };
    expect(parseFeishuCardApprovalAction(legacyPayload)).toEqual({
      approvalId: 'appr-1001',
      decision: 'reject'
    });

    // Resolved card locks buttons and switches header color
    const resolvedCard = buildFeishuApprovalCard(SAMPLE_APPROVAL, {
      taskTitle: 'Refactor API',
      resolvedDecision: 'allow_once'
    });
    expect((resolvedCard.header as { template: string }).template).toBe('green');
    expect(
      (resolvedCard.elements as Array<{ tag: string }>).some((el) => el.tag === 'action')
    ).toBe(false);
  });
});

describe('Feishu pbbp2.Frame protobuf codec', () => {
  it('round-trips control ping frames and data event/card frames', () => {
    const ping = encodeFeishuFrame({
      seqId: 1n,
      logId: 2n,
      service: 1001,
      method: 0,
      headers: [{ key: 'type', value: 'ping' }]
    });
    const decodedPing = decodeFeishuFrame(ping);
    expect(decodedPing.seqId).toBe(1n);
    expect(decodedPing.logId).toBe(2n);
    expect(decodedPing.service).toBe(1001);
    expect(decodedPing.method).toBe(0);
    expect(decodedPing.headers).toEqual([{ key: 'type', value: 'ping' }]);

    const eventJson = JSON.stringify({
      header: { event_id: 'evt-1', event_type: 'card.action.trigger' },
      event: {
        action: {
          value: { phasorAction: 'resolve_approval', approvalId: 'appr-1', decision: 'allow_once' }
        }
      }
    });
    const dataFrame = encodeFeishuFrame({
      seqId: 9876543210n,
      logId: 123456n,
      service: 42,
      method: 1,
      headers: [
        { key: 'type', value: 'card' },
        { key: 'message_id', value: 'msg-99' }
      ],
      payloadEncoding: 'utf8',
      payloadType: 'application/json',
      payload: new TextEncoder().encode(eventJson),
      logIdNew: 'log-abc'
    });
    const decodedData = decodeFeishuFrame(dataFrame);
    expect(decodedData.seqId).toBe(9876543210n);
    expect(decodedData.method).toBe(1);
    expect(decodedData.headers).toEqual([
      { key: 'type', value: 'card' },
      { key: 'message_id', value: 'msg-99' }
    ]);
    expect(decodedData.payloadEncoding).toBe('utf8');
    expect(decodedData.payloadType).toBe('application/json');
    expect(decodedData.logIdNew).toBe('log-abc');
    expect(new TextDecoder().decode(decodedData.payload)).toBe(eventJson);
  });
});
