import type { BotErrorCategory } from '@phasor/protocol';

export interface ClassifiedBotError {
  category: BotErrorCategory;
  message: string;
  userMessage: string;
  retryable: boolean;
  needsUserAction: boolean;
}

export function classifyBotError(err: unknown): ClassifiedBotError {
  const raw = err instanceof Error ? err.message : String(err ?? 'Unknown error');
  const lower = raw.toLowerCase();

  if (
    lower.includes('429') ||
    lower.includes('rate limit') ||
    lower.includes('too many requests') ||
    lower.includes('quota exceeded') ||
    lower.includes('限流')
  ) {
    return {
      category: 'rate_limited',
      message: raw,
      userMessage: '引擎触发限流或配额不足，建议稍后重试或切换账号/模型。',
      retryable: true,
      needsUserAction: false
    };
  }

  if (
    lower.includes('401') ||
    lower.includes('403') ||
    lower.includes('unauthenticated') ||
    lower.includes('unauthorized') ||
    lower.includes('invalid api key') ||
    lower.includes('token expired') ||
    lower.includes('login required') ||
    lower.includes('not logged in')
  ) {
    return {
      category: 'auth_expired',
      message: raw,
      userMessage: '引擎认证已失效或未登录，请重新登录后再试。',
      retryable: false,
      needsUserAction: true
    };
  }

  if (
    lower.includes('model not found') ||
    lower.includes('model_not_found') ||
    lower.includes('unsupported model') ||
    lower.includes('model unavailable') ||
    lower.includes('invalid model')
  ) {
    return {
      category: 'model_unavailable',
      message: raw,
      userMessage: '当前配置的模型不可用或无权访问，请在 Bot 配置中切换模型。',
      retryable: false,
      needsUserAction: true
    };
  }

  if (
    lower.includes('context length') ||
    lower.includes('context window') ||
    lower.includes('maximum context') ||
    lower.includes('too many tokens') ||
    lower.includes('prompt is too long')
  ) {
    return {
      category: 'context_overflow',
      message: raw,
      userMessage: '上下文超出模型窗口上限，建议压缩会话或开启新任务。',
      retryable: false,
      needsUserAction: true
    };
  }

  if (
    lower.includes('permission denied') ||
    lower.includes('read-only') ||
    lower.includes('look_around') ||
    lower.includes('memory_upkeep') ||
    lower.includes('approval denied')
  ) {
    return {
      category: 'permission_denied',
      message: raw,
      userMessage: '当前工作模式或权限策略禁止此操作，需要用户审批或调整模式。',
      retryable: false,
      needsUserAction: true
    };
  }

  if (lower.includes('timeout') || lower.includes('timed out') || lower.includes('etimedout')) {
    return {
      category: 'timeout',
      message: raw,
      userMessage: '执行超时，可重试该任务或缩小单次任务范围。',
      retryable: true,
      needsUserAction: false
    };
  }

  if (lower.includes('process_lost') || lower.includes('daemon restart')) {
    return {
      category: 'process_lost',
      message: raw,
      userMessage: 'Daemon 重启导致原执行进程中断，可选择重试或取消。',
      retryable: true,
      needsUserAction: true
    };
  }

  if (
    lower.includes('not found') ||
    lower.includes('invalid') ||
    lower.includes('missing') ||
    lower.includes('required')
  ) {
    return {
      category: 'validation',
      message: raw,
      userMessage: `参数或目标资源无效：${raw}`,
      retryable: false,
      needsUserAction: false
    };
  }

  return {
    category: 'unknown',
    message: raw,
    userMessage: raw || '执行发生未知错误',
    retryable: true,
    needsUserAction: false
  };
}
