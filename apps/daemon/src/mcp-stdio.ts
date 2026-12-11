#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';

function resolveDaemonUrl(): string {
  if (process.env.PHASOR_DAEMON_URL?.trim()) {
    return process.env.PHASOR_DAEMON_URL.trim().replace(/\/+$/, '');
  }
  const dataDir = process.env.PHASOR_DATA_DIR ?? path.join(os.homedir(), '.phasor');
  const lockPath = path.join(dataDir, 'daemon.json');
  try {
    if (fs.existsSync(lockPath)) {
      const parsed = JSON.parse(fs.readFileSync(lockPath, 'utf8')) as { url?: string };
      if (parsed.url) return parsed.url.replace(/\/+$/, '');
    }
  } catch {
    // Fallback to default local port
  }
  return `http://127.0.0.1:${process.env.PHASOR_PORT ?? '4318'}`;
}

async function forwardJsonRpcLine(line: string): Promise<void> {
  const trimmed = line.trim();
  if (!trimmed) return;

  let req: { id?: string | number | null };
  try {
    req = JSON.parse(trimmed) as { id?: string | number | null };
  } catch {
    const errRes = {
      jsonrpc: '2.0',
      id: null,
      error: { code: -32700, message: 'Parse error' }
    };
    process.stdout.write(`${JSON.stringify(errRes)}\n`);
    return;
  }

  const daemonUrl = resolveDaemonUrl();
  const token = process.env.PHASOR_ACCESS_TOKEN?.trim();
  const callerTaskId = process.env.PHASOR_TASK_ID?.trim();
  const callerRunId = process.env.PHASOR_RUN_ID?.trim();
  try {
    const res = await fetch(`${daemonUrl}/api/mcp/rpc`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Phasor-Mcp-Bridge': 'stdio',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(callerTaskId ? { 'X-Phasor-Task-Id': callerTaskId } : {}),
        ...(callerRunId ? { 'X-Phasor-Run-Id': callerRunId } : {})
      },
      body: trimmed
    });
    if (res.status === 204) return;
    const text = await res.text();
    if (text.trim()) {
      process.stdout.write(`${text.trim()}\n`);
    }
  } catch (err) {
    if (req.id !== undefined) {
      const errRes = {
        jsonrpc: '2.0',
        id: req.id ?? null,
        error: {
          code: -32000,
          message: `Phasor daemon unreachable at ${daemonUrl}: ${err instanceof Error ? err.message : String(err)}`
        }
      };
      process.stdout.write(`${JSON.stringify(errRes)}\n`);
    }
  }
}

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Number.POSITIVE_INFINITY
});

rl.on('line', (line) => {
  void forwardJsonRpcLine(line);
});
