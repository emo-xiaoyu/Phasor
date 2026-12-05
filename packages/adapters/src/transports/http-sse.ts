export interface SseEvent {
  event: string;
  data: string;
}

/**
 * Lightweight Server-Sent Events (SSE) consumer for HTTP-based agent daemons.
 */
export async function consumeSseStream(params: {
  url: string;
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: unknown;
  signal: AbortSignal;
  onEvent: (evt: SseEvent) => void;
}): Promise<void> {
  const res = await fetch(params.url, {
    method: params.method ?? 'GET',
    headers: {
      Accept: 'text/event-stream',
      ...(params.body ? { 'Content-Type': 'application/json' } : {}),
      ...(params.headers ?? {})
    },
    body: params.body ? JSON.stringify(params.body) : undefined,
    signal: params.signal
  });

  if (!res.ok || !res.body) {
    throw new Error(`SSE request failed: HTTP ${res.status}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let currentEvent = 'message';
  let dataLines: string[] = [];

  const flush = () => {
    if (dataLines.length > 0) {
      params.onEvent({ event: currentEvent, data: dataLines.join('\n') });
      dataLines = [];
      currentEvent = 'message';
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';

    for (const line of lines) {
      if (line === '') {
        flush();
      } else if (line.startsWith('event:')) {
        currentEvent = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trimStart());
      }
    }
  }
  flush();
}
