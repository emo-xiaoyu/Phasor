import type { EventNode, SavedProject, Task } from '@phasor/protocol';
import { describe, expect, it } from 'vitest';
import {
  buildMiniHudProjectOptions,
  buildRecentTranscriptEntries,
  extractDroppedHudPayload,
  isImageLikeFile
} from '../mini-hud-drop';

function makeNode(partial: Partial<EventNode>): EventNode {
  return {
    id: 'n-1',
    taskId: 't-1',
    runId: 'r-1',
    parentId: null,
    type: 'message',
    agentId: 'claude',
    title: '',
    content: '',
    meta: {},
    createdAt: '2026-12-25T00:00:00.000Z',
    ...partial
  };
}

describe('mini-hud-drop helpers', () => {
  it('routes image and binary files to upload queue while inlining small text files', async () => {
    const pngFile = new File([new Uint8Array([1, 2, 3])], 'design.png', { type: 'image/png' });
    const pdfFile = new File([new Uint8Array([4, 5, 6])], 'spec.pdf', { type: 'application/pdf' });
    const tsFile = new File(['export const x = 42;'], 'math.ts', { type: 'text/plain' });

    const fakeDt = {
      getData: (type: string) => (type === 'text/plain' ? 'Review these please' : ''),
      files: [pngFile, pdfFile, tsFile]
    } as unknown as DataTransfer;

    expect(isImageLikeFile(pngFile)).toBe(true);
    expect(isImageLikeFile(tsFile)).toBe(false);

    const payload = await extractDroppedHudPayload(fakeDt);
    expect(payload.text).toContain('Review these please');
    expect(payload.text).toContain('export const x = 42;');
    expect(payload.files.map((f) => f.name)).toEqual(['design.png', 'spec.pdf']);
  });

  it('builds compact live transcript entries, skips subagent child nodes, and coalesces thoughts', () => {
    const nodes: EventNode[] = [
      makeNode({
        id: 'n-prompt',
        type: 'prompt',
        content: '[Attached Image: shot.png] /tmp/shot.png\n\nFix header alignment'
      }),
      makeNode({ id: 'n-th-1', type: 'thought', content: 'Checking CSS rules' }),
      makeNode({ id: 'n-th-2', type: 'thought', content: 'Found flex gap issue in Header.tsx' }),
      makeNode({
        id: 'n-sub-hidden',
        type: 'tool_call',
        title: 'Internal subagent read',
        meta: { parentToolUseId: 'sub-1' }
      }),
      makeNode({
        id: 'n-tool',
        type: 'tool_call',
        title: 'Edit file',
        meta: {
          locations: [{ path: '/repo/src/Header.tsx', line: 18 }],
          additions: 6,
          deletions: 2
        }
      }),
      makeNode({
        id: 'n-msg',
        type: 'message',
        content: 'Updated Header.tsx alignment and verified.'
      })
    ];

    const entries = buildRecentTranscriptEntries(nodes, 6);
    expect(entries.map((e) => e.role)).toEqual(['user', 'thought', 'tool', 'assistant']);
    expect(entries[0]?.text).toContain('[shot.png]');
    expect(entries[1]?.text).toBe('Found flex gap issue in Header.tsx');
    expect(entries[2]?.target).toBe('Header.tsx#L18');
    expect(entries[2]?.additions).toBe(6);
    expect(entries[2]?.deletions).toBe(2);
    expect(entries[3]?.text).toContain('Updated Header.tsx');
  });

  it('builds deduplicated workspace options from saved projects and tasks without hardcoded paths', () => {
    expect(buildMiniHudProjectOptions([], [])).toEqual([]);

    const saved: SavedProject[] = [
      {
        id: 'p1',
        name: 'Phasor Core',
        repoPath: 'D:\\Workspace\\Phasor',
        defaultPreviewUrl: '',
        defaultAgentId: null
      }
    ];
    const tasks: Task[] = [
      {
        id: 't1',
        repoPath: 'd:/workspace/phasor/',
        updatedAt: '2026-12-25T00:01:00.000Z',
        archived: false
      } as Task,
      {
        id: 't2',
        repoPath: '/Users/dev/demo-app',
        updatedAt: '2026-12-25T00:02:00.000Z',
        archived: false
      } as Task,
      {
        id: 't3',
        repoPath: '/Users/dev/archived-repo',
        updatedAt: '2026-12-25T00:03:00.000Z',
        archived: true
      } as Task
    ];

    const opts = buildMiniHudProjectOptions(saved, tasks);
    expect(opts).toEqual([
      { repoPath: 'D:\\Workspace\\Phasor', label: 'Phasor Core' },
      { repoPath: '/Users/dev/demo-app', label: 'demo-app' }
    ]);
  });
});
