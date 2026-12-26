import WebSocket from 'ws';

// Minimal Protobuf wire codec for Feishu Long-Connection pbbp2.Frame envelope:
//   message Header { string key = 1; string value = 2; }
//   message Frame {
//     uint64 SeqID = 1;
//     uint64 LogID = 2;
//     int32 service = 3;
//     int32 method = 4; // 0 = control (ping/pong), 1 = data (event/card)
//     repeated Header headers = 5;
//     string payload_encoding = 6;
//     string payload_type = 7;
//     bytes payload = 8;
//     string LogIDNew = 9;
//   }

export interface FeishuWsHeader {
  key: string;
  value: string;
}

export interface FeishuWsFrame {
  seqId: bigint;
  logId: bigint;
  service: number;
  method: number;
  headers: FeishuWsHeader[];
  payloadEncoding?: string;
  payloadType?: string;
  payload?: Uint8Array;
  logIdNew?: string;
}

function writeVarint(out: number[], value: bigint): void {
  let v = value < 0n ? BigInt.asUintN(64, value) : value;
  while (v >= 0x80n) {
    out.push(Number((v & 0x7fn) | 0x80n));
    v >>= 7n;
  }
  out.push(Number(v));
}

function readVarint(buf: Uint8Array, offset: number): { value: bigint; nextOffset: number } {
  let result = 0n;
  let shift = 0n;
  let pos = offset;
  while (pos < buf.length) {
    const byte = buf[pos++];
    result |= BigInt(byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) {
      return { value: result, nextOffset: pos };
    }
    shift += 7n;
    if (shift > 64n) {
      throw new Error('Protobuf varint overflow');
    }
  }
  throw new Error('Unexpected EOF reading protobuf varint');
}

function writeBytesField(out: number[], fieldNum: number, bytes: Uint8Array): void {
  writeVarint(out, BigInt((fieldNum << 3) | 2));
  writeVarint(out, BigInt(bytes.length));
  for (let i = 0; i < bytes.length; i += 1) {
    out.push(bytes[i]);
  }
}

function writeStringField(out: number[], fieldNum: number, text: string): void {
  const encoded = new TextEncoder().encode(text);
  writeBytesField(out, fieldNum, encoded);
}

function encodeHeader(h: FeishuWsHeader): Uint8Array {
  const out: number[] = [];
  if (h.key) writeStringField(out, 1, h.key);
  if (h.value) writeStringField(out, 2, h.value);
  return new Uint8Array(out);
}

function decodeHeader(buf: Uint8Array): FeishuWsHeader {
  let key = '';
  let value = '';
  let pos = 0;
  const decoder = new TextDecoder();
  while (pos < buf.length) {
    const tag = readVarint(buf, pos);
    pos = tag.nextOffset;
    const fieldNum = Number(tag.value >> 3n);
    const wireType = Number(tag.value & 7n);
    if (wireType === 2) {
      const len = readVarint(buf, pos);
      pos = len.nextOffset;
      const end = pos + Number(len.value);
      const slice = buf.subarray(pos, end);
      pos = end;
      if (fieldNum === 1) key = decoder.decode(slice);
      else if (fieldNum === 2) value = decoder.decode(slice);
    } else if (wireType === 0) {
      pos = readVarint(buf, pos).nextOffset;
    } else {
      break;
    }
  }
  return { key, value };
}

export function encodeFeishuFrame(frame: FeishuWsFrame): Uint8Array {
  const out: number[] = [];
  if (frame.seqId !== 0n) {
    writeVarint(out, BigInt((1 << 3) | 0));
    writeVarint(out, frame.seqId);
  }
  if (frame.logId !== 0n) {
    writeVarint(out, BigInt((2 << 3) | 0));
    writeVarint(out, frame.logId);
  }
  if (frame.service !== 0) {
    writeVarint(out, BigInt((3 << 3) | 0));
    writeVarint(out, BigInt(frame.service));
  }
  if (frame.method !== 0) {
    writeVarint(out, BigInt((4 << 3) | 0));
    writeVarint(out, BigInt(frame.method));
  }
  for (const h of frame.headers) {
    writeBytesField(out, 5, encodeHeader(h));
  }
  if (frame.payloadEncoding) writeStringField(out, 6, frame.payloadEncoding);
  if (frame.payloadType) writeStringField(out, 7, frame.payloadType);
  if (frame.payload && frame.payload.length > 0) writeBytesField(out, 8, frame.payload);
  if (frame.logIdNew) writeStringField(out, 9, frame.logIdNew);
  return new Uint8Array(out);
}

export function decodeFeishuFrame(buf: Uint8Array): FeishuWsFrame {
  const frame: FeishuWsFrame = {
    seqId: 0n,
    logId: 0n,
    service: 0,
    method: 0,
    headers: []
  };
  const decoder = new TextDecoder();
  let pos = 0;
  while (pos < buf.length) {
    const tag = readVarint(buf, pos);
    pos = tag.nextOffset;
    const fieldNum = Number(tag.value >> 3n);
    const wireType = Number(tag.value & 7n);
    if (wireType === 0) {
      const val = readVarint(buf, pos);
      pos = val.nextOffset;
      if (fieldNum === 1) frame.seqId = val.value;
      else if (fieldNum === 2) frame.logId = val.value;
      else if (fieldNum === 3) frame.service = Number(val.value);
      else if (fieldNum === 4) frame.method = Number(val.value);
    } else if (wireType === 2) {
      const len = readVarint(buf, pos);
      pos = len.nextOffset;
      const end = pos + Number(len.value);
      const slice = buf.subarray(pos, end);
      pos = end;
      if (fieldNum === 5) frame.headers.push(decodeHeader(slice));
      else if (fieldNum === 6) frame.payloadEncoding = decoder.decode(slice);
      else if (fieldNum === 7) frame.payloadType = decoder.decode(slice);
      else if (fieldNum === 8) frame.payload = new Uint8Array(slice);
      else if (fieldNum === 9) frame.logIdNew = decoder.decode(slice);
    } else if (wireType === 1) {
      pos += 8;
    } else if (wireType === 5) {
      pos += 4;
    } else {
      break;
    }
  }
  return frame;
}

export interface FeishuLongConnectionOptions {
  appId: string;
  appSecret: string;
  onEventPayload: (payload: Record<string, unknown>) => Promise<Record<string, unknown> | undefined>;
  onStatusChange?: (connected: boolean) => void;
  onLog?: (level: 'info' | 'warn' | 'error', msg: string) => void;
}

export class FeishuLongConnectionClient {
  private readonly opts: FeishuLongConnectionOptions;
  private ws: WebSocket | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;
  private connected = false;
  private backoffMs = 2000;
  private serviceId = 0;
  private connectEpoch = 0;

  constructor(opts: FeishuLongConnectionOptions) {
    this.opts = opts;
  }

  isConnected(): boolean {
    return this.connected;
  }

  start(): void {
    this.connectEpoch += 1;
    this.stopped = false;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      const old = this.ws;
      this.ws = null;
      try {
        old.close();
      } catch {
        // Ignore close error
      }
    }
    void this.connectOnce(this.connectEpoch);
  }

  stop(): void {
    this.connectEpoch += 1;
    this.stopped = true;
    this.setConnected(false);
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      const old = this.ws;
      this.ws = null;
      try {
        old.close();
      } catch {
        // Ignore close error
      }
    }
  }

  private setConnected(val: boolean): void {
    if (this.connected !== val) {
      this.connected = val;
      this.opts.onStatusChange?.(val);
    }
  }

  private scheduleReconnect(epoch: number): void {
    if (this.stopped || epoch !== this.connectEpoch) return;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    const delay = this.backoffMs;
    this.backoffMs = Math.min(30_000, this.backoffMs * 2);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.connectOnce(epoch);
    }, delay);
  }

  private async connectOnce(epoch: number): Promise<void> {
    if (this.stopped || epoch !== this.connectEpoch) return;
    try {
      const endpointRes = await fetch('https://open.feishu.cn/callback/ws/endpoint', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          locale: 'zh'
        },
        body: JSON.stringify({
          AppID: this.opts.appId,
          AppSecret: this.opts.appSecret
        }),
        signal: AbortSignal.timeout(10_000)
      });
      if (!endpointRes.ok) {
        throw new Error(`Feishu WS endpoint HTTP ${endpointRes.status}`);
      }
      const endpointJson = (await endpointRes.json()) as {
        code?: number;
        msg?: string;
        data?: {
          URL?: string;
          ClientConfig?: { PingInterval?: number };
        };
      };
      const wsUrl = endpointJson.data?.URL;
      if (endpointJson.code !== 0 || !wsUrl) {
        throw new Error(`Feishu WS auth failed: ${endpointJson.msg ?? 'missing URL'}`);
      }

      const parsedUrl = new URL(wsUrl);
      this.serviceId = Number(parsedUrl.searchParams.get('service_id') ?? 0) || 0;
      const pingIntervalSec = Math.max(15, endpointJson.data?.ClientConfig?.PingInterval ?? 120);

      if (this.stopped || epoch !== this.connectEpoch) return;
      const ws = new WebSocket(wsUrl);
      this.ws = ws;

      ws.on('open', () => {
        if (this.stopped || epoch !== this.connectEpoch || this.ws !== ws) {
          try {
            ws.close();
          } catch {
            // Ignore
          }
          return;
        }
        this.backoffMs = 2000;
        this.setConnected(true);
        this.opts.onLog?.('info', 'Feishu WebSocket long connection established');

        if (this.pingTimer) clearInterval(this.pingTimer);
        this.pingTimer = setInterval(() => {
          if (this.ws === ws && ws.readyState === WebSocket.OPEN) {
            const pingFrame = encodeFeishuFrame({
              seqId: 0n,
              logId: 0n,
              service: this.serviceId,
              method: 0,
              headers: [{ key: 'type', value: 'ping' }]
            });
            ws.send(pingFrame);
          }
        }, pingIntervalSec * 1000);
      });

      ws.on('message', (raw) => {
        if (this.stopped || epoch !== this.connectEpoch || this.ws !== ws) return;
        const bytes =
          raw instanceof Uint8Array
            ? raw
            : Buffer.isBuffer(raw)
              ? new Uint8Array(raw)
              : new Uint8Array(raw as ArrayBuffer);
        void this.handleBinaryFrame(bytes);
      });

      ws.on('close', () => {
        if (this.ws !== ws || epoch !== this.connectEpoch) return;
        this.ws = null;
        this.setConnected(false);
        if (this.pingTimer) {
          clearInterval(this.pingTimer);
          this.pingTimer = null;
        }
        this.scheduleReconnect(epoch);
      });

      ws.on('error', (err) => {
        if (this.ws !== ws || epoch !== this.connectEpoch) return;
        this.opts.onLog?.('warn', `Feishu WebSocket error: ${err.message}`);
      });
    } catch (err) {
      if (this.stopped || epoch !== this.connectEpoch) return;
      const message = err instanceof Error ? err.message : String(err);
      this.opts.onLog?.('warn', `Feishu long connection retry scheduled: ${message}`);
      this.setConnected(false);
      this.scheduleReconnect(epoch);
    }
  }

  private async handleBinaryFrame(bytes: Uint8Array): Promise<void> {
    let frame: FeishuWsFrame;
    try {
      frame = decodeFeishuFrame(bytes);
    } catch {
      return;
    }

    // Control frames (ping/pong)
    if (frame.method === 0) return;

    // Data frames (event / card)
    const typeHeader = frame.headers.find((h) => h.key === 'type')?.value ?? '';
    if (typeHeader !== 'event' && typeHeader !== 'card') return;
    if (!frame.payload || frame.payload.length === 0) return;

    let responseData: Record<string, unknown> | undefined;
    try {
      const jsonText = new TextDecoder().decode(frame.payload);
      const parsed = JSON.parse(jsonText) as Record<string, unknown>;
      const res = await this.opts.onEventPayload(parsed);
      if (res && typeof res === 'object') {
        responseData = res;
      }
    } catch (err) {
      this.opts.onLog?.(
        'warn',
        `Feishu frame handler error: ${err instanceof Error ? err.message : String(err)}`
      );
    }

    // Send ACK response frame back to Feishu server
    if (this.ws?.readyState === WebSocket.OPEN) {
      const ackBody: Record<string, unknown> = { code: 200 };
      if (responseData) {
        ackBody.data = Buffer.from(JSON.stringify(responseData), 'utf8').toString('base64');
      }
      const ackFrame = encodeFeishuFrame({
        seqId: frame.seqId,
        logId: frame.logId,
        service: frame.service,
        method: 1,
        headers: [...frame.headers, { key: 'biz_rt', value: '10' }],
        payload: new TextEncoder().encode(JSON.stringify(ackBody))
      });
      this.ws.send(ackFrame);
    }
  }
}
