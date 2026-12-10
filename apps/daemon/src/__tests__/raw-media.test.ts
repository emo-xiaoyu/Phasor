import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CreateTaskInputSchema } from '@phasor/protocol';
import { PhasorRuntime } from '../runtime.js';
import { createDaemonApp } from '../server.js';
import { TerminalManager } from '../terminal.js';

const cleanups: Array<() => void> = [];

afterEach(() => {
  while (cleanups.length > 0) {
    try {
      cleanups.pop()?.();
    } catch {
      // Ignore Windows cleanup race
    }
  }
});

describe('Daemon Raw Media & Sandboxed File Streaming', () => {
  it('streams workspace images/videos with HTTP Range support and blocks path traversal', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-media-data-'));
    const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-media-repo-'));
    const outsideFile = path.join(os.tmpdir(), `phasor-outside-${Date.now()}.txt`);
    fs.writeFileSync(outsideFile, 'secret', 'utf8');

    const imgBytes = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64'
    );
    const mp4Bytes = Buffer.from('0123456789abcdefghijklmnopqrstuvwxyz');
    fs.writeFileSync(path.join(repoDir, 'preview.png'), imgBytes);
    fs.writeFileSync(path.join(repoDir, 'clip.mp4'), mp4Bytes);

    const runtime = new PhasorRuntime(dataDir);
    const terminals = new TerminalManager();
    const app = createDaemonApp({
      runtime,
      terminals,
      host: '127.0.0.1',
      port: 4318,
      dataDir
    });
    cleanups.push(() => {
      terminals.closeAll();
      runtime.dispose();
      fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
      fs.rmSync(repoDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
      try {
        fs.unlinkSync(outsideFile);
      } catch {
        // Ignore
      }
    });

    const task = runtime.createTask(
      CreateTaskInputSchema.parse({
        title: 'Media Preview Task',
        repoPath: repoDir,
        useWorktree: false
      })
    );

    // 1. Serve PNG image inside workspace
    const pngRes = await app.request(
      `/api/tasks/${encodeURIComponent(task.id)}/raw-file?path=preview.png`
    );
    expect(pngRes.status).toBe(200);
    expect(pngRes.headers.get('content-type')).toBe('image/png');
    expect(Buffer.from(await pngRes.arrayBuffer())).toEqual(imgBytes);

    // 2. Serve MP4 video with HTTP Range (206 Partial Content)
    const rangeRes = await app.request(
      `/api/tasks/${encodeURIComponent(task.id)}/raw-file?path=clip.mp4`,
      { headers: { Range: 'bytes=4-13' } }
    );
    expect(rangeRes.status).toBe(206);
    expect(rangeRes.headers.get('content-type')).toBe('video/mp4');
    expect(rangeRes.headers.get('content-range')).toBe(`bytes 4-13/${mp4Bytes.length}`);
    expect(Buffer.from(await rangeRes.arrayBuffer()).toString('utf8')).toBe('456789abcd');

    // 3. Strictly reject path traversal & arbitrary outside files
    const travRes = await app.request(
      `/api/tasks/${encodeURIComponent(task.id)}/raw-file?path=${encodeURIComponent(outsideFile)}`
    );
    expect(travRes.status).toBe(404);

    const dotdotRes = await app.request(
      `/api/tasks/${encodeURIComponent(task.id)}/raw-file?path=${encodeURIComponent('../../etc/passwd')}`
    );
    expect(dotdotRes.status).toBe(404);
  });
});
