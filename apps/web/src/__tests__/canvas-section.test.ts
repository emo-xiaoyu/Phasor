import { describe, expect, it } from 'vitest';
import {
  computeSnapAlignment,
  filterCanvasQuickJumpItems,
  formatPipelinePrompt,
  getContainedTaskIdsInSection,
  isRectCenteredInViewport
} from '../lib/canvas-geometry';

describe('Canvas SectionFrame containment logic', () => {
  it('detects session windows whose center point falls inside the section frame', () => {
    const section = {
      id: 'sec-1',
      kind: 'section' as const,
      title: 'Frontend Track',
      x: 100,
      y: 100,
      width: 1200,
      height: 600,
      accent: 'sky' as const
    };

    const windows = [
      { taskId: 'win-inside', x: 140, y: 160, width: 500, height: 420, minimized: false },
      { taskId: 'win-minimized-inside', x: 700, y: 140, width: 500, height: 420, minimized: true },
      { taskId: 'win-outside', x: 1350, y: 160, width: 500, height: 420, minimized: false },
      { taskId: 'win-center-outside', x: -300, y: 160, width: 500, height: 420, minimized: false }
    ];

    expect(getContainedTaskIdsInSection(section, windows)).toEqual([
      'win-inside',
      'win-minimized-inside'
    ]);
  });
});

describe('Canvas snap alignment guide calculation', () => {
  it('snaps moving node left/top edges to nearest sibling within threshold and emits guide lines', () => {
    const others = [
      { x: 100, y: 200, width: 500, height: 400 },
      { x: 700, y: 200, width: 500, height: 400 }
    ];
    const res = computeSnapAlignment({ x: 106, y: 193, width: 500, height: 400 }, others, 12);
    expect(res.snappedX).toBe(100);
    expect(res.snappedY).toBe(200);
    expect(res.verticalGuides).toEqual([100]);
    expect(res.horizontalGuides).toEqual([200]);
  });

  it('does not snap when distance exceeds threshold', () => {
    const others = [{ x: 100, y: 200, width: 500, height: 400 }];
    const res = computeSnapAlignment({ x: 150, y: 260, width: 500, height: 400 }, others, 12);
    expect(res.snappedX).toBe(150);
    expect(res.snappedY).toBe(260);
    expect(res.verticalGuides).toEqual([]);
    expect(res.horizontalGuides).toEqual([]);
  });
});

describe('Canvas P3 pipeline prompt formatting & Quick-Jump filtering', () => {
  it('formats custom promptPrefix and default pipeline header cleanly', () => {
    expect(formatPipelinePrompt('Design Spec', 'Review security risks:', 'Use JWT')).toBe(
      'Review security risks:\n\n[Upstream: Design Spec]\n\nUse JWT'
    );
    expect(formatPipelinePrompt('Design Spec', undefined, '')).toContain(
      '[Canvas Pipeline ← Design Spec]'
    );
  });

  it('ranks title prefix matches ahead of subtitle matches in Quick-Jump search', () => {
    const items = [
      { id: '1', kind: 'session' as const, title: 'Backend API', subtitle: 'auth module' },
      { id: '2', kind: 'section' as const, title: 'Auth Refactor', subtitle: 'group' },
      {
        id: '3',
        kind: 'browser' as const,
        title: 'Local Preview',
        subtitle: 'http://localhost:5173'
      }
    ];
    const hits = filterCanvasQuickJumpItems('auth', items);
    expect(hits.map((h) => h.id)).toEqual(['2', '1']);
    expect(filterCanvasQuickJumpItems('localhost', items).map((h) => h.id)).toEqual(['3']);
  });
});

describe('Canvas viewport centering check', () => {
  const pane = { left: 200, right: 1200, top: 60, bottom: 860, width: 1000, height: 800 };

  it('returns true when a session card is fully visible, centered, and at comfortable scale', () => {
    const centered = { left: 450, right: 950, top: 140, bottom: 780, width: 500, height: 640 };
    expect(isRectCenteredInViewport(centered, pane)).toBe(true);
  });

  it('returns false when the card is clipped on the left edge, off-center, or zoomed out', () => {
    const clippedLeft = { left: 80, right: 580, top: 140, bottom: 780, width: 500, height: 640 };
    const offCenterRight = {
      left: 680,
      right: 1180,
      top: 140,
      bottom: 780,
      width: 500,
      height: 640
    };
    const zoomedOut = { left: 600, right: 800, top: 360, bottom: 560, width: 200, height: 200 };
    expect(isRectCenteredInViewport(clippedLeft, pane)).toBe(false);
    expect(isRectCenteredInViewport(offCenterRight, pane)).toBe(false);
    expect(isRectCenteredInViewport(zoomedOut, pane)).toBe(false);
  });
});
