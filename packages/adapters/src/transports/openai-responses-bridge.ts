import crypto from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { normalizeOpenAiBaseUrl } from '../provider-helper.js';

export interface OpenAiResponsesBridgeOptions {
  upstreamBaseUrl: string;
  apiKey: string;
  /** When true, tries upstream `/responses` first and falls back to `/chat/completions` on 404/405/501. */
  preferResponses: boolean;
  signal?: AbortSignal;
}

export interface OpenAiResponsesBridgeHandle {
  baseUrl: string;
  close: () => Promise<void>;
}

interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content?: string | Array<Record<string, unknown>> | null;
  reasoning_content?: string;
  tool_calls?: Array<{
    id: string;
    type: 'function';
    function: { name: string; arguments: string };
  }>;
  tool_call_id?: string;
}

function appendEndpointToBaseUrl(baseUrl: string, endpoint: string): string {
  try {
    const parsed = new URL(baseUrl);
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    parsed.pathname = cleanPath.endsWith(endpoint) ? cleanPath : `${cleanPath}${endpoint}`;
    return parsed.toString();
  } catch {
    const [beforeQuery, ...rest] = baseUrl.split('?');
    const cleanPath = beforeQuery.replace(/\/+$/, '');
    const withEndpoint = cleanPath.endsWith(endpoint) ? cleanPath : `${cleanPath}${endpoint}`;
    return rest.length > 0 ? `${withEndpoint}?${rest.join('?')}` : withEndpoint;
  }
}

function convertContentParts(content: unknown): string | Array<Record<string, unknown>> {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  const parts: Array<Record<string, unknown>> = [];
  let allText = true;
  for (const raw of content) {
    if (!raw || typeof raw !== 'object') continue;
    const part = raw as Record<string, unknown>;
    const type = String(part.type ?? '');
    if (type === 'input_text' || type === 'output_text' || type === 'text') {
      const text = typeof part.text === 'string' ? part.text : '';
      if (text) parts.push({ type: 'text', text });
    } else if (type === 'input_image' || type === 'image_url') {
      const url =
        typeof part.image_url === 'string'
          ? part.image_url
          : part.image_url && typeof part.image_url === 'object'
            ? String((part.image_url as { url?: unknown }).url ?? '')
            : '';
      if (url) {
        allText = false;
        parts.push({ type: 'image_url', image_url: { url } });
      }
    }
  }
  if (allText) {
    return parts.map((p) => String(p.text ?? '')).join('\n');
  }
  return parts;
}

export interface NamespaceToolTarget {
  namespace: string;
  name: string;
}

export interface TranslatedResponsesRequest {
  chatBody: Record<string, unknown>;
  namespaceMap: Map<string, NamespaceToolTarget>;
}

const MAX_FLATTENED_CHAT_TOOLS = 110;

function sanitizeChatToolName(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_');
  return cleaned.length > 64 ? cleaned.slice(0, 64) : cleaned || 'tool';
}

function isPhasorWorkbenchNamespace(nsName: string): boolean {
  return /^mcp__phasor[_-]workbench(?:$|_)/i.test(nsName);
}

function isCloudAppsNamespace(nsName: string): boolean {
  return /^mcp__codex_apps(?:$|__)/i.test(nsName);
}

export function translateResponsesRequestToChatWithMap(
  reqBody: Record<string, unknown>
): TranslatedResponsesRequest {
  const namespaceMap = new Map<string, NamespaceToolTarget>();
  const reverseNamespaceMap = new Map<string, string>();
  const fnTools: Array<Record<string, unknown>> = [];
  const usedFlatNames = new Set<string>();

  const registerTool = (
    rawName: string,
    fnDef: Record<string, unknown>,
    namespace?: string
  ): string | null => {
    if (fnTools.length >= MAX_FLATTENED_CHAT_TOOLS) return null;
    let candidate = sanitizeChatToolName(rawName);
    if (usedFlatNames.has(candidate)) {
      if (namespace && isPhasorWorkbenchNamespace(namespace)) {
        // Deduplicate duplicate phasor-workbench namespace copies (e.g. config.toml + CLI override)
        const existingTarget = namespaceMap.get(candidate);
        if (existingTarget && isPhasorWorkbenchNamespace(existingTarget.namespace)) {
          reverseNamespaceMap.set(`${namespace}\0${rawName}`, candidate);
          return candidate;
        }
      }
      const prefix = namespace ? `${sanitizeChatToolName(namespace).slice(0, 28)}__` : '';
      candidate = sanitizeChatToolName(`${prefix}${rawName}`);
      let seq = 2;
      while (usedFlatNames.has(candidate)) {
        const suffix = `_${seq++}`;
        candidate = `${candidate.slice(0, 64 - suffix.length)}${suffix}`;
      }
    }
    usedFlatNames.add(candidate);
    if (namespace) {
      namespaceMap.set(candidate, { namespace, name: rawName });
      reverseNamespaceMap.set(`${namespace}\0${rawName}`, candidate);
    }
    fnTools.push({
      type: 'function',
      function: {
        ...fnDef,
        name: candidate
      }
    });
    return candidate;
  };

  if (Array.isArray(reqBody.tools)) {
    const directFunctions: Array<Record<string, unknown>> = [];
    const phasorNamespaces: Array<{ name: string; tools: Array<Record<string, unknown>> }> = [];
    const otherNamespaces: Array<{ name: string; tools: Array<Record<string, unknown>> }> = [];

    for (const rawTool of reqBody.tools) {
      if (!rawTool || typeof rawTool !== 'object') continue;
      const tool = rawTool as Record<string, unknown>;
      if (tool.type === 'function') {
        directFunctions.push(tool);
      } else if (
        tool.type === 'namespace' &&
        typeof tool.name === 'string' &&
        Array.isArray(tool.tools)
      ) {
        const nsName = tool.name.trim();
        if (!nsName || isCloudAppsNamespace(nsName)) continue;
        const subTools = tool.tools.filter((st): st is Record<string, unknown> =>
          Boolean(st && typeof st === 'object')
        );
        if (subTools.length === 0) continue;
        if (isPhasorWorkbenchNamespace(nsName)) {
          phasorNamespaces.push({ name: nsName, tools: subTools });
        } else {
          otherNamespaces.push({ name: nsName, tools: subTools });
        }
      }
    }

    // 1. Register direct top-level function tools first
    for (const tool of directFunctions) {
      const fnDef =
        tool.function && typeof tool.function === 'object'
          ? (tool.function as Record<string, unknown>)
          : {
              name: tool.name,
              ...(typeof tool.description === 'string' ? { description: tool.description } : {}),
              ...(tool.parameters ? { parameters: tool.parameters } : {})
            };
      if (typeof fnDef.name === 'string' && fnDef.name) {
        registerTool(fnDef.name, fnDef);
      }
    }

    // 2. Flatten Phasor workbench MCP namespace next (prefer non-hashed canonical name first)
    phasorNamespaces.sort((a, b) => a.name.length - b.name.length);
    for (const ns of [...phasorNamespaces, ...otherNamespaces]) {
      for (const st of ns.tools) {
        if (st.type !== 'function') continue;
        const fnDef =
          st.function && typeof st.function === 'object'
            ? (st.function as Record<string, unknown>)
            : {
                name: st.name,
                ...(typeof st.description === 'string' ? { description: st.description } : {}),
                ...(st.parameters ? { parameters: st.parameters } : {})
              };
        if (typeof fnDef.name === 'string' && fnDef.name) {
          registerTool(fnDef.name, fnDef, ns.name);
        }
      }
    }
  }

  const messages: ChatMessage[] = [];

  if (typeof reqBody.instructions === 'string' && reqBody.instructions.trim()) {
    messages.push({ role: 'system', content: reqBody.instructions });
  }

  const input = reqBody.input;
  if (typeof input === 'string') {
    messages.push({ role: 'user', content: input });
  } else if (Array.isArray(input)) {
    let pendingReasoning = '';
    let sawPendingReasoningItem = false;

    for (const rawItem of input) {
      if (!rawItem || typeof rawItem !== 'object') continue;
      const item = rawItem as Record<string, unknown>;
      const itemType = String(item.type ?? '');

      if (itemType === 'reasoning') {
        sawPendingReasoningItem = true;
        const parts: string[] = [];
        for (const src of [item.summary, item.content]) {
          if (typeof src === 'string' && src) {
            parts.push(src);
          } else if (Array.isArray(src)) {
            for (const part of src) {
              if (typeof part === 'string' && part) {
                parts.push(part);
              } else if (
                part &&
                typeof part === 'object' &&
                typeof (part as { text?: unknown }).text === 'string'
              ) {
                const t = (part as { text: string }).text;
                if (t) parts.push(t);
              }
            }
          }
        }
        const extracted = parts.join('\n');
        if (extracted) {
          pendingReasoning = pendingReasoning ? `${pendingReasoning}\n${extracted}` : extracted;
        }
        continue;
      }

      if (itemType === 'message' || (!itemType && typeof item.role === 'string')) {
        const rawRole = String(item.role ?? 'user');
        const role: ChatMessage['role'] =
          rawRole === 'developer' || rawRole === 'system'
            ? 'system'
            : rawRole === 'assistant'
              ? 'assistant'
              : 'user';
        const content = convertContentParts(item.content);
        if (typeof content === 'string' && !content && role !== 'assistant') {
          continue;
        }
        if (role === 'assistant' && sawPendingReasoningItem) {
          messages.push({ role, content, reasoning_content: pendingReasoning });
          pendingReasoning = '';
          sawPendingReasoningItem = false;
        } else {
          if (role !== 'assistant') {
            pendingReasoning = '';
            sawPendingReasoningItem = false;
          }
          messages.push({ role, content });
        }
        continue;
      }

      if (itemType === 'function_call') {
        const callId = String(
          item.call_id ?? item.id ?? `call_${crypto.randomBytes(6).toString('hex')}`
        );
        const rawName = String(item.name ?? '');
        const rawNs = typeof item.namespace === 'string' ? item.namespace : '';
        const name =
          (rawNs ? reverseNamespaceMap.get(`${rawNs}\0${rawName}`) : undefined) ?? rawName;
        const args =
          typeof item.arguments === 'string'
            ? item.arguments
            : JSON.stringify(item.arguments ?? {});
        const toolCall = {
          id: callId,
          type: 'function' as const,
          function: { name, arguments: args }
        };
        const prev = messages[messages.length - 1];
        if (prev && prev.role === 'assistant') {
          prev.tool_calls = [...(prev.tool_calls ?? []), toolCall];
          if (prev.content === undefined) prev.content = null;
          if (sawPendingReasoningItem) {
            prev.reasoning_content = prev.reasoning_content
              ? `${prev.reasoning_content}\n${pendingReasoning}`
              : pendingReasoning;
            pendingReasoning = '';
            sawPendingReasoningItem = false;
          }
        } else {
          const assistantMsg: ChatMessage = {
            role: 'assistant',
            content: null,
            ...(sawPendingReasoningItem ? { reasoning_content: pendingReasoning } : {}),
            tool_calls: [toolCall]
          };
          pendingReasoning = '';
          sawPendingReasoningItem = false;
          messages.push(assistantMsg);
        }
        continue;
      }

      if (itemType === 'function_call_output') {
        pendingReasoning = '';
        sawPendingReasoningItem = false;
        const callId = String(item.call_id ?? '');
        const output =
          typeof item.output === 'string'
            ? item.output
            : Array.isArray(item.output)
              ? item.output
                  .map((p) =>
                    p && typeof p === 'object' && typeof (p as { text?: unknown }).text === 'string'
                      ? (p as { text: string }).text
                      : JSON.stringify(p)
                  )
                  .join('\n')
              : JSON.stringify(item.output ?? '');
        messages.push({
          role: 'tool',
          tool_call_id: callId,
          content: output
        });
      }
    }
  }

  const chatBody: Record<string, unknown> = {
    model: reqBody.model,
    messages,
    stream: true
  };

  if (typeof reqBody.max_output_tokens === 'number' && reqBody.max_output_tokens > 0) {
    chatBody.max_tokens = reqBody.max_output_tokens;
  }
  if (typeof reqBody.temperature === 'number') {
    chatBody.temperature = reqBody.temperature;
  }
  if (typeof reqBody.top_p === 'number') {
    chatBody.top_p = reqBody.top_p;
  }

  if (fnTools.length > 0) {
    chatBody.tools = fnTools;
    if (typeof reqBody.parallel_tool_calls === 'boolean') {
      chatBody.parallel_tool_calls = reqBody.parallel_tool_calls;
    }
    if (reqBody.tool_choice !== undefined) {
      if (typeof reqBody.tool_choice === 'string') {
        chatBody.tool_choice = reqBody.tool_choice;
      } else if (reqBody.tool_choice && typeof reqBody.tool_choice === 'object') {
        const tc = reqBody.tool_choice as Record<string, unknown>;
        if (tc.type === 'function' && typeof tc.name === 'string') {
          const tcNs = typeof tc.namespace === 'string' ? tc.namespace : '';
          const mappedChoiceName =
            (tcNs ? reverseNamespaceMap.get(`${tcNs}\0${tc.name}`) : undefined) ?? tc.name;
          chatBody.tool_choice = { type: 'function', function: { name: mappedChoiceName } };
        }
      }
    }
  }

  return { chatBody, namespaceMap };
}

export function translateResponsesRequestToChat(
  reqBody: Record<string, unknown>
): Record<string, unknown> {
  return translateResponsesRequestToChatWithMap(reqBody).chatBody;
}

function writeSseEvent(
  res: http.ServerResponse,
  eventType: string,
  payload: Record<string, unknown>
): void {
  if (res.writableEnded) return;
  res.write(`event: ${eventType}\ndata: ${JSON.stringify(payload)}\n\n`);
}

async function streamChatToResponsesSse(
  upstreamRes: Response,
  res: http.ServerResponse,
  requestedModel: string,
  namespaceMap?: Map<string, NamespaceToolTarget>
): Promise<void> {
  const responseId = `resp_${crypto.randomBytes(12).toString('hex')}`;
  const createdAt = Math.floor(Date.now() / 1000);
  let seq = 0;
  let nextOutputIndex = 0;
  const completedItems: Array<Record<string, unknown>> = [];

  let reasoningItem: { id: string; outputIndex: number; text: string; closed: boolean } | null =
    null;
  let messageItem: { id: string; outputIndex: number; text: string; closed: boolean } | null = null;
  const toolCalls = new Map<
    number,
    {
      id: string;
      outputIndex: number;
      callId: string;
      name: string;
      arguments: string;
      addedEmitted: boolean;
      closed: boolean;
    }
  >();
  let usage: { input_tokens: number; output_tokens: number; total_tokens: number } | undefined;

  const emit = (type: string, data: Record<string, unknown>) => {
    writeSseEvent(res, type, { type, sequence_number: seq++, ...data });
  };

  const ensureToolCallAdded = (tc: {
    id: string;
    outputIndex: number;
    callId: string;
    name: string;
    addedEmitted: boolean;
  }) => {
    if (tc.addedEmitted) return;
    if (tc.outputIndex < 0) {
      tc.outputIndex = nextOutputIndex++;
    }
    tc.addedEmitted = true;
    const nsTarget = namespaceMap?.get(tc.name);
    emit('response.output_item.added', {
      output_index: tc.outputIndex,
      item: {
        id: tc.id,
        type: 'function_call',
        status: 'in_progress',
        call_id: tc.callId,
        ...(nsTarget ? { namespace: nsTarget.namespace, name: nsTarget.name } : { name: tc.name }),
        arguments: ''
      }
    });
  };

  const closeReasoning = () => {
    if (!reasoningItem || reasoningItem.closed) return;
    reasoningItem.closed = true;
    emit('response.reasoning_summary_text.done', {
      item_id: reasoningItem.id,
      output_index: reasoningItem.outputIndex,
      summary_index: 0,
      text: reasoningItem.text
    });
    emit('response.reasoning_summary_part.done', {
      item_id: reasoningItem.id,
      output_index: reasoningItem.outputIndex,
      summary_index: 0,
      part: { type: 'summary_text', text: reasoningItem.text }
    });
    const doneItem = {
      id: reasoningItem.id,
      type: 'reasoning',
      status: 'completed',
      summary: [{ type: 'summary_text', text: reasoningItem.text }]
    };
    completedItems.push(doneItem);
    emit('response.output_item.done', {
      output_index: reasoningItem.outputIndex,
      item: doneItem
    });
  };

  const closeMessage = () => {
    if (!messageItem || messageItem.closed) return;
    messageItem.closed = true;
    emit('response.output_text.done', {
      item_id: messageItem.id,
      output_index: messageItem.outputIndex,
      content_index: 0,
      text: messageItem.text
    });
    emit('response.content_part.done', {
      item_id: messageItem.id,
      output_index: messageItem.outputIndex,
      content_index: 0,
      part: { type: 'output_text', text: messageItem.text, annotations: [] }
    });
    const doneItem = {
      id: messageItem.id,
      type: 'message',
      role: 'assistant',
      status: 'completed',
      content: [{ type: 'output_text', text: messageItem.text, annotations: [] }]
    };
    completedItems.push(doneItem);
    emit('response.output_item.done', {
      output_index: messageItem.outputIndex,
      item: doneItem
    });
  };

  const closeToolCalls = () => {
    for (const tc of toolCalls.values()) {
      if (tc.closed) continue;
      tc.closed = true;
      ensureToolCallAdded(tc);
      emit('response.function_call_arguments.done', {
        item_id: tc.id,
        output_index: tc.outputIndex,
        arguments: tc.arguments
      });
      const nsTarget = namespaceMap?.get(tc.name);
      const doneItem: Record<string, unknown> = {
        id: tc.id,
        type: 'function_call',
        status: 'completed',
        call_id: tc.callId,
        ...(nsTarget ? { namespace: nsTarget.namespace, name: nsTarget.name } : { name: tc.name }),
        arguments: tc.arguments
      };
      completedItems.push(doneItem);
      emit('response.output_item.done', {
        output_index: tc.outputIndex,
        item: doneItem
      });
    }
  };

  const handleReasoningDelta = (chunk: string) => {
    if (!chunk) return;
    closeMessage();
    closeToolCalls();
    if (!reasoningItem || reasoningItem.closed) {
      const id = `rs_${crypto.randomBytes(10).toString('hex')}`;
      const outputIndex = nextOutputIndex++;
      reasoningItem = { id, outputIndex, text: '', closed: false };
      emit('response.output_item.added', {
        output_index: outputIndex,
        item: { id, type: 'reasoning', status: 'in_progress', summary: [] }
      });
      emit('response.reasoning_summary_part.added', {
        item_id: id,
        output_index: outputIndex,
        summary_index: 0,
        part: { type: 'summary_text', text: '' }
      });
    }
    reasoningItem.text += chunk;
    emit('response.reasoning_summary_text.delta', {
      item_id: reasoningItem.id,
      output_index: reasoningItem.outputIndex,
      summary_index: 0,
      delta: chunk
    });
  };

  const handleTextDelta = (chunk: string) => {
    if (!chunk) return;
    closeReasoning();
    closeToolCalls();
    if (!messageItem || messageItem.closed) {
      const id = `msg_${crypto.randomBytes(10).toString('hex')}`;
      const outputIndex = nextOutputIndex++;
      messageItem = { id, outputIndex, text: '', closed: false };
      emit('response.output_item.added', {
        output_index: outputIndex,
        item: { id, type: 'message', role: 'assistant', status: 'in_progress', content: [] }
      });
      emit('response.content_part.added', {
        item_id: id,
        output_index: outputIndex,
        content_index: 0,
        part: { type: 'output_text', text: '', annotations: [] }
      });
    }
    messageItem.text += chunk;
    emit('response.output_text.delta', {
      item_id: messageItem.id,
      output_index: messageItem.outputIndex,
      content_index: 0,
      delta: chunk
    });
  };

  const handleToolCallDelta = (rawTc: Record<string, unknown>) => {
    closeReasoning();
    closeMessage();
    const index = typeof rawTc.index === 'number' ? rawTc.index : 0;
    const fn =
      rawTc.function && typeof rawTc.function === 'object'
        ? (rawTc.function as Record<string, unknown>)
        : {};
    let entry = toolCalls.get(index);
    if (!entry) {
      const id = `fc_${crypto.randomBytes(10).toString('hex')}`;
      const callId =
        typeof rawTc.id === 'string' && rawTc.id
          ? rawTc.id
          : `call_${crypto.randomBytes(8).toString('hex')}`;
      const name = typeof fn.name === 'string' ? fn.name : '';
      entry = {
        id,
        outputIndex: -1,
        callId,
        name,
        arguments: '',
        addedEmitted: false,
        closed: false
      };
      toolCalls.set(index, entry);
    } else {
      if (typeof rawTc.id === 'string' && rawTc.id) entry.callId = rawTc.id;
      if (typeof fn.name === 'string' && fn.name) entry.name += fn.name;
    }
    const argDelta = typeof fn.arguments === 'string' ? fn.arguments : '';
    if (argDelta) {
      ensureToolCallAdded(entry);
      entry.arguments += argDelta;
      emit('response.function_call_arguments.delta', {
        item_id: entry.id,
        output_index: entry.outputIndex,
        delta: argDelta
      });
    }
  };

  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive'
  });

  const baseResp = {
    id: responseId,
    object: 'response',
    created_at: createdAt,
    status: 'in_progress',
    model: requestedModel,
    output: [] as Array<Record<string, unknown>>
  };
  emit('response.created', { response: baseResp });
  emit('response.in_progress', { response: baseResp });

  const contentType = upstreamRes.headers.get('content-type') ?? '';
  if (contentType.includes('application/json') && !contentType.includes('text/event-stream')) {
    const parsed = (await upstreamRes.json()) as Record<string, unknown>;
    const choices = Array.isArray(parsed.choices) ? parsed.choices : [];
    const first = choices[0] as Record<string, unknown> | undefined;
    const msg = first?.message as Record<string, unknown> | undefined;
    if (typeof msg?.reasoning_content === 'string') handleReasoningDelta(msg.reasoning_content);
    if (typeof msg?.content === 'string') handleTextDelta(msg.content);
    if (Array.isArray(msg?.tool_calls)) {
      msg.tool_calls.forEach((tc, idx) => {
        if (tc && typeof tc === 'object') {
          handleToolCallDelta({ index: idx, ...(tc as Record<string, unknown>) });
        }
      });
    }
    const u = parsed.usage as Record<string, unknown> | undefined;
    if (u) {
      const inputTokens = Number(u.prompt_tokens ?? u.input_tokens ?? 0);
      const outputTokens = Number(u.completion_tokens ?? u.output_tokens ?? 0);
      usage = {
        input_tokens: inputTokens,
        output_tokens: outputTokens,
        total_tokens: Number(u.total_tokens ?? inputTokens + outputTokens)
      };
    }
  } else if (upstreamRes.body) {
    const reader = upstreamRes.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    const processSseLine = (line: string) => {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) return;
      const payload = trimmed.slice(5).trim();
      if (!payload || payload === '[DONE]') return;
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(payload) as Record<string, unknown>;
      } catch {
        return;
      }

      const u = parsed.usage as Record<string, unknown> | undefined;
      if (u) {
        const inputTokens = Number(u.prompt_tokens ?? u.input_tokens ?? 0);
        const outputTokens = Number(u.completion_tokens ?? u.output_tokens ?? 0);
        usage = {
          input_tokens: inputTokens,
          output_tokens: outputTokens,
          total_tokens: Number(u.total_tokens ?? inputTokens + outputTokens)
        };
      }

      const choices = Array.isArray(parsed.choices) ? parsed.choices : [];
      const first = choices[0] as Record<string, unknown> | undefined;
      const delta = first?.delta as Record<string, unknown> | undefined;
      if (!delta) return;

      const reasoning =
        typeof delta.reasoning_content === 'string'
          ? delta.reasoning_content
          : typeof delta.reasoning === 'string'
            ? delta.reasoning
            : '';
      if (reasoning) handleReasoningDelta(reasoning);

      if (typeof delta.content === 'string' && delta.content) {
        handleTextDelta(delta.content);
      }

      if (Array.isArray(delta.tool_calls)) {
        for (const rawTc of delta.tool_calls) {
          if (rawTc && typeof rawTc === 'object') {
            handleToolCallDelta(rawTc as Record<string, unknown>);
          }
        }
      }
    };

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        processSseLine(line);
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) {
      for (const line of buffer.split(/\r?\n/)) {
        processSseLine(line);
      }
    }
  }

  closeReasoning();
  closeMessage();
  closeToolCalls();

  emit('response.completed', {
    response: {
      id: responseId,
      object: 'response',
      created_at: createdAt,
      status: 'completed',
      model: requestedModel,
      output: completedItems,
      ...(usage ? { usage } : {})
    }
  });
  res.end();
}

export async function startOpenAiResponsesBridge(
  options: OpenAiResponsesBridgeOptions
): Promise<OpenAiResponsesBridgeHandle> {
  const normalizedBase = normalizeOpenAiBaseUrl(options.upstreamBaseUrl);
  let fallbackToChat = !options.preferResponses;

  const server = http.createServer(async (req, res) => {
    const urlPath = (req.url ?? '/').split('?')[0];
    if (req.method !== 'POST' || !/\/responses$/i.test(urlPath)) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({ error: { message: `Unsupported route: ${req.method} ${urlPath}` } })
      );
      return;
    }

    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const rawBody = Buffer.concat(chunks).toString('utf8');

    const reqAbort = new AbortController();
    const onParentAbort = () => reqAbort.abort();
    options.signal?.addEventListener('abort', onParentAbort, { once: true });
    res.on('close', () => {
      if (!res.writableEnded) reqAbort.abort();
    });

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${options.apiKey}`
      };

      // Try native /responses passthrough first when provider claims Responses support
      if (!fallbackToChat) {
        const directRes = await fetch(appendEndpointToBaseUrl(normalizedBase, '/responses'), {
          method: 'POST',
          headers,
          body: rawBody,
          signal: reqAbort.signal
        });

        if (directRes.status === 404 || directRes.status === 405 || directRes.status === 501) {
          fallbackToChat = true;
          try {
            await directRes.body?.cancel();
          } catch {}
        } else if (directRes.status === 400) {
          const errBody = await directRes.text().catch(() => '');
          const shouldFallbackForUnsupportedTools =
            /"type"\s*:\s*"namespace"/i.test(rawBody) ||
            /namespace|unsupported.*tool|invalid.*tool|tools\[\d+\]|unknown.*type|unrecognized/i.test(
              errBody
            );
          if (shouldFallbackForUnsupportedTools) {
            fallbackToChat = true;
          } else {
            const respHeaders: Record<string, string> = {};
            const ct = directRes.headers.get('content-type');
            if (ct) respHeaders['Content-Type'] = ct;
            res.writeHead(400, respHeaders);
            res.end(errBody);
            return;
          }
        } else {
          const respHeaders: Record<string, string> = {};
          const ct = directRes.headers.get('content-type');
          if (ct) respHeaders['Content-Type'] = ct;
          res.writeHead(directRes.status, respHeaders);
          if (directRes.body) {
            const reader = directRes.body.getReader();
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              if (!res.writableEnded) res.write(Buffer.from(value));
            }
          }
          res.end();
          return;
        }
      }

      // Translate Responses API -> Chat Completions API
      let parsedReq: Record<string, unknown>;
      try {
        parsedReq = JSON.parse(rawBody) as Record<string, unknown>;
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'Invalid JSON request body' } }));
        return;
      }

      const { chatBody, namespaceMap } = translateResponsesRequestToChatWithMap(parsedReq);
      const chatUrl = appendEndpointToBaseUrl(normalizedBase, '/chat/completions');

      const chatRes = await fetch(chatUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(chatBody),
        signal: reqAbort.signal
      });

      if (!chatRes.ok) {
        const errText = await chatRes.text().catch(() => '');
        res.writeHead(chatRes.status, {
          'Content-Type': chatRes.headers.get('content-type') ?? 'application/json'
        });
        res.end(
          errText || JSON.stringify({ error: { message: `Upstream HTTP ${chatRes.status}` } })
        );
        return;
      }

      await streamChatToResponsesSse(chatRes, res, String(parsedReq.model ?? ''), namespaceMap);
    } catch (err) {
      if (!res.headersSent) {
        const message = err instanceof Error ? err.message : String(err);
        res.writeHead(502, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({ error: { message: `Phasor Responses Bridge error: ${message}` } })
        );
      } else if (!res.writableEnded) {
        res.end();
      }
    } finally {
      options.signal?.removeEventListener('abort', onParentAbort);
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.removeListener('error', reject);
      resolve();
    });
  });

  const addr = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}/v1`;

  let closed = false;
  const close = () =>
    new Promise<void>((resolve) => {
      if (closed) {
        resolve();
        return;
      }
      closed = true;
      server.close(() => resolve());
      server.closeAllConnections?.();
    });

  return { baseUrl, close };
}
