import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  extractImagesFromContentBlocks,
  isImageGenerationToolName,
  saveBase64GeneratedImage
} from '../media-helper.js';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-media-helper-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// Valid >64-byte PNG payload encoded as base64
const FAKE_PNG_B64 = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(96, 0x42)
]).toString('base64');

describe('Cross-agent media-helper image extraction', () => {
  it('detects image-generation tool names while ignoring unrelated tools', () => {
    expect(isImageGenerationToolName('ImageGen')).toBe(true);
    expect(isImageGenerationToolName('generate_image')).toBe(true);
    expect(isImageGenerationToolName('mcp__nanobanana__t2i')).toBe(true);
    expect(isImageGenerationToolName('phasor_browser_screenshot')).toBe(false);
    expect(isImageGenerationToolName('read_file')).toBe(false);
  });

  it('extracts and persists ACP, Anthropic, and resource image blocks to disk', () => {
    const dataDir = makeTempDir();
    const saved = extractImagesFromContentBlocks(
      [
        {
          type: 'image',
          data: FAKE_PNG_B64,
          mimeType: 'image/png',
          alt: 'ACP Kitten'
        },
        {
          type: 'image',
          source: {
            type: 'base64',
            media_type: 'image/png',
            data: FAKE_PNG_B64
          }
        },
        {
          type: 'content',
          content: {
            type: 'resource',
            resource: {
              name: 'Wrapped Resource.png',
              mimeType: 'image/png',
              blob: FAKE_PNG_B64
            }
          }
        },
        {
          type: 'resource_link',
          uri: 'file:///C:/Users/test/cat.png',
          title: 'Linked Cat'
        }
      ],
      { prefix: 'test', captionFallback: 'Fallback Image', dataDir }
    );

    expect(saved).toHaveLength(4);
    expect(saved[0].caption).toBe('ACP Kitten');
    expect(fs.existsSync(saved[0].filePath)).toBe(true);
    expect(fs.existsSync(saved[1].filePath)).toBe(true);
    expect(saved[2].caption).toBe('Wrapped Resource.png');
    expect(fs.existsSync(saved[2].filePath)).toBe(true);
    expect(saved[3]).toEqual({
      filePath: 'C:/Users/test/cat.png',
      caption: 'Linked Cat'
    });
  });

  it('rejects tiny invalid base64 strings cleanly', () => {
    const dataDir = makeTempDir();
    expect(
      saveBase64GeneratedImage({
        base64: 'abc',
        prefix: 'test',
        dataDir
      })
    ).toBeNull();
  });
});
