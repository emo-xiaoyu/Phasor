import type { ApprovalRequest, ResolveApprovalInput } from '@phasor/protocol';

export type ApprovalDecision = ResolveApprovalInput['decision'];

export interface ParsedApprovalCallback {
  approvalId: string;
  decision: ApprovalDecision;
}

export function formatDecisionLabel(decision: ApprovalDecision): string {
  switch (decision) {
    case 'allow_once':
      return '✅ 已允许一次 (Allowed Once)';
    case 'allow_always':
      return '🛡️ 已始终允许 (Allowed Always)';
    case 'reject':
    case 'reject_once':
    case 'reject_always':
      return '❌ 已拒绝执行 (Rejected)';
  }
}

export function buildTelegramApprovalPayload(
  approval: ApprovalRequest,
  taskTitle?: string
): {
  text: string;
  reply_markup: {
    inline_keyboard: Array<Array<{ text: string; callback_data: string }>>;
  };
} {
  const lines = [
    '🛡️ Phasor 权限审批请求',
    taskTitle ? `任务：${taskTitle}` : `任务 ID：${approval.taskId}`,
    `Agent：${approval.agentId}`,
    `操作：${approval.title}`,
    approval.toolName ? `工具：${approval.toolName}` : '',
    approval.description ? `说明：${approval.description.slice(0, 600)}` : ''
  ].filter(Boolean);

  return {
    text: lines.join('\n').slice(0, 3900),
    reply_markup: {
      inline_keyboard: [
        [
          { text: '✅ 允许一次', callback_data: `ap:allow_once:${approval.id}` },
          { text: '🛡️ 始终允许', callback_data: `ap:allow_always:${approval.id}` }
        ],
        [{ text: '❌ 拒绝执行', callback_data: `ap:reject:${approval.id}` }]
      ]
    }
  };
}

export function parseTelegramApprovalCallback(callbackData: string): ParsedApprovalCallback | null {
  const match = callbackData.trim().match(/^ap:(allow_once|allow_always|reject):(.+)$/);
  if (!match) return null;
  const decision = match[1] as ApprovalDecision;
  const approvalId = match[2].trim();
  if (!approvalId) return null;
  return { approvalId, decision };
}

export function buildFeishuApprovalCard(
  approval: ApprovalRequest,
  opts?: {
    taskTitle?: string;
    resolvedDecision?: ApprovalDecision;
  }
): Record<string, unknown> {
  const resolved = opts?.resolvedDecision;
  const headerTemplate = resolved ? (resolved === 'reject' ? 'red' : 'green') : 'orange';
  const headerTitle = resolved
    ? `Phasor 审批已处理 · ${formatDecisionLabel(resolved)}`
    : '🛡️ Phasor 权限审批请求';

  const details = [
    `**任务**：${opts?.taskTitle ?? approval.taskId}`,
    `**Agent**：\`${approval.agentId}\``,
    `**操作**：${approval.title}`,
    approval.toolName ? `**工具**：\`${approval.toolName}\`` : '',
    approval.description ? `**详情**：\n${approval.description.slice(0, 900)}` : ''
  ]
    .filter(Boolean)
    .join('\n');

  const elements: Array<Record<string, unknown>> = [
    {
      tag: 'div',
      text: {
        tag: 'lark_md',
        content: details
      }
    }
  ];

  if (resolved) {
    elements.push({ tag: 'hr' });
    elements.push({
      tag: 'note',
      elements: [
        {
          tag: 'plain_text',
          content: `审批状态：${formatDecisionLabel(resolved)}`
        }
      ]
    });
  } else {
    elements.push({ tag: 'hr' });
    elements.push({
      tag: 'action',
      actions: [
        {
          tag: 'button',
          text: { tag: 'plain_text', content: '✅ 允许一次' },
          type: 'primary',
          value: {
            phasorAction: 'resolve_approval',
            approvalId: approval.id,
            decision: 'allow_once'
          }
        },
        {
          tag: 'button',
          text: { tag: 'plain_text', content: '🛡️ 始终允许' },
          type: 'default',
          value: {
            phasorAction: 'resolve_approval',
            approvalId: approval.id,
            decision: 'allow_always'
          }
        },
        {
          tag: 'button',
          text: { tag: 'plain_text', content: '❌ 拒绝执行' },
          type: 'danger',
          value: {
            phasorAction: 'resolve_approval',
            approvalId: approval.id,
            decision: 'reject'
          }
        }
      ]
    });
  }

  return {
    config: {
      wide_screen_mode: true,
      update_multi: true
    },
    header: {
      template: headerTemplate,
      title: {
        tag: 'plain_text',
        content: headerTitle
      }
    },
    elements
  };
}

export function parseFeishuCardApprovalAction(
  body: Record<string, unknown>
): ParsedApprovalCallback | null {
  // Support both Feishu Schema 2.0 (event.action.value) and legacy card callback (action.value)
  const eventObj = body.event as Record<string, unknown> | undefined;
  const actionObj = (eventObj?.action ?? body.action) as Record<string, unknown> | undefined;
  const val = actionObj?.value as Record<string, unknown> | undefined;
  if (val?.phasorAction !== 'resolve_approval') {
    return null;
  }
  const approvalId = typeof val.approvalId === 'string' ? val.approvalId.trim() : '';
  const decision = val.decision;
  if (
    !approvalId ||
    (decision !== 'allow_once' && decision !== 'allow_always' && decision !== 'reject')
  ) {
    return null;
  }
  return { approvalId, decision };
}
