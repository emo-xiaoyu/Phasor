import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DaemonLogger } from '../logger.js';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('DaemonLogger', () => {
  it('persists JSONL logs to disk and rotates files when maxFileBytes is exceeded', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-logger-test-'));
    tempDirs.push(dir);

    const logger = new DaemonLogger(dir, {
      maxEntriesInMemory: 10,
      maxFileBytes: 256,
      maxRotatedFiles: 2
    });

    for (let i = 0; i < 6; i += 1) {
      logger.log('info', 'test', `Log entry #${i} with enough payload to trigger rotation`);
    }
    await logger.flush();

    expect(logger.listRecent()).toHaveLength(6);
    expect(logger.listRecent()[0].message).toContain('#5');

    const logFiles = fs.readdirSync(path.join(dir, 'logs'));
    expect(logFiles.some((f) => f === 'daemon.log.1')).toBe(true);
  });
});
