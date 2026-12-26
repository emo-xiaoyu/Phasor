import type { EventNode, UserQuestionItem, UserQuestionOption } from '@phasor/protocol';

const ASK_TOOL_NAME_RE =
  /^(ask_question|ask_user|askuserquestion|ask_user_question|request_user_input|confirm_with_user|phasor_ask_user)$/i;

function normalizeOption(raw: unknown): UserQuestionOption | null {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const recommended = /\(recommended\)|\[recommended\]|（推荐）|\(推荐\)|\b推荐\b/i.test(trimmed);
    const cleaned = trimmed
      .replace(/^\[?\d+\]?\s*/i, '')
      .replace(/^\(recommended\)\s*/i, '')
      .replace(/^\[recommended\]\s*/i, '')
      .replace(/（推荐）|\(推荐\)/g, '')
      .trim();
    return {
      label: cleaned || trimmed,
      recommended
    };
  }
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    const rawLabel = String(obj.label ?? obj.title ?? obj.text ?? obj.value ?? '').trim();
    if (!rawLabel) return null;
    const recommended =
      Boolean(obj.recommended) ||
      /\(recommended\)|\[recommended\]|（推荐）|\(推荐\)/i.test(rawLabel);
    const cleaned = rawLabel
      .replace(/^\(recommended\)\s*/i, '')
      .replace(/^\[recommended\]\s*/i, '')
      .replace(/（推荐）|\(推荐\)/g, '')
      .trim();
    const description =
      typeof obj.description === 'string' && obj.description.trim()
        ? obj.description.trim()
        : undefined;
    return {
      label: cleaned || rawLabel,
      description,
      recommended
    };
  }
  return null;
}

function extractFromToolCallNode(node: EventNode): UserQuestionItem[] {
  const rawName = String(node.meta?.toolName ?? node.title ?? '').trim();
  if (!ASK_TOOL_NAME_RE.test(rawName)) return [];

  try {
    const parsed = JSON.parse(node.content) as Record<string, unknown>;
    const params = (
      parsed.parameters && typeof parsed.parameters === 'object'
        ? (parsed.parameters as Record<string, unknown>)
        : parsed.input && typeof parsed.input === 'object'
          ? (parsed.input as Record<string, unknown>)
          : parsed.rawInput && typeof parsed.rawInput === 'object'
            ? (parsed.rawInput as Record<string, unknown>)
            : parsed
    ) as Record<string, unknown>;

    const rawList = Array.isArray(params.questions)
      ? (params.questions as Array<Record<string, unknown>>)
      : typeof params.question === 'string' && Array.isArray(params.options)
        ? [params]
        : [];

    const out: UserQuestionItem[] = [];
    rawList.forEach((item, idx) => {
      const qText = String(item.question ?? item.prompt ?? '').trim();
      const rawOpts = Array.isArray(item.options) ? item.options : [];
      const options = rawOpts
        .map(normalizeOption)
        .filter((o): o is UserQuestionOption => o !== null);
      if (!qText || options.length < 2) return;
      out.push({
        id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `q${idx + 1}`,
        header:
          typeof item.header === 'string' && item.header.trim() ? item.header.trim() : undefined,
        question: qText,
        multiSelect: Boolean(item.multiSelect ?? item.is_multi_select ?? item.multi_select),
        options
      });
    });
    return out;
  } catch {
    return [];
  }
}

export function extractMarkdownQuestions(markdown: string): UserQuestionItem[] {
  const text = markdown.trim();
  if (!text) return [];
  const lines = text.split(/\r?\n/);
  const questions: UserQuestionItem[] = [];

  let currentQuestion: string | null = null;
  let currentOptions: UserQuestionOption[] = [];
  let currentMulti = false;

  const flush = () => {
    if (currentQuestion && currentOptions.length >= 2 && currentOptions.length <= 8) {
      questions.push({
        id: `mq${questions.length + 1}`,
        question: currentQuestion,
        multiSelect: currentMulti,
        options: currentOptions
      });
    }
    currentQuestion = null;
    currentOptions = [];
    currentMulti = false;
  };

  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;

    // Match explicit bracketed/lettered option bullets like:
    // "- [1] (Recommended) ..." or "* [2] ..." or "- A. ..." or "[1] ..."
    const optMatch =
      trimmed.match(/^(?:[-*•]\s+)?\[(\d+|[A-F])\]\s+(.+)$/) ??
      trimmed.match(/^(?:[-*•]\s+)?([A-F])[.)、]\s+(.+)$/);

    if (optMatch && currentQuestion) {
      const opt = normalizeOption(optMatch[2]);
      if (opt) currentOptions.push(opt);
      continue;
    }

    // If we already collected options and hit a non-option line, flush the previous question
    if (currentOptions.length > 0) {
      flush();
    }

    // Detect question header line (ends with ? / ？ / : / ： and is reasonably concise)
    const cleanHeader = trimmed
      .replace(/^#+\s*/, '')
      .replace(/^\*\*|\*\*$/g, '')
      .trim();
    const looksLikeQuestion =
      cleanHeader.length >= 4 &&
      cleanHeader.length <= 200 &&
      (/[?？]/.test(cleanHeader) ||
        /[:：]$/.test(cleanHeader) ||
        /请选择|选择.*方向|哪种|哪一项|which|choose/i.test(cleanHeader));

    if (looksLikeQuestion) {
      currentQuestion = cleanHeader;
      currentOptions = [];
      currentMulti = /多选|可多选|select all|multi.?select/i.test(cleanHeader);
    }
  }
  flush();

  return questions;
}

export function extractTurnQuestions(nodes: EventNode[]): UserQuestionItem[] {
  // 1. Prefer structured tool_call payloads (Antigravity ask_question, Claude AskUserQuestion, Codex request_user_input, MCP phasor_ask_user)
  const toolQuestions: UserQuestionItem[] = [];
  for (const node of nodes) {
    if (node.type !== 'tool_call') continue;
    const found = extractFromToolCallNode(node);
    if (found.length > 0) {
      toolQuestions.push(...found);
    }
  }
  if (toolQuestions.length > 0) {
    return toolQuestions;
  }

  // 2. Fallback: parse structured multiple-choice questions from the final assistant message
  const messages = nodes.filter((n) => n.type === 'message' && n.content.trim().length > 0);
  const lastMsg = messages[messages.length - 1];
  if (!lastMsg) return [];
  return extractMarkdownQuestions(lastMsg.content);
}

export function formatUserQuestionReply(
  questions: UserQuestionItem[],
  answers: Record<string, string[]>,
  isZh: boolean
): string {
  const header = isZh
    ? '针对你的问题，我的选择如下：'
    : 'Here are my selections for your questions:';
  const lines = [header];
  questions.forEach((q, idx) => {
    const key = q.id || `q${idx + 1}`;
    const chosen = answers[key] ?? [];
    const ansText =
      chosen.length > 0 ? chosen.join(isZh ? '；' : '; ') : isZh ? '（未选择）' : '(none)';
    lines.push(`${idx + 1}. ${q.question}\n   → ${ansText}`);
  });
  return lines.join('\n');
}
