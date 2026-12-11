import { describe, expect, it } from 'vitest';
import { computeSnapAlignment, getContainedTaskIdsInSection } from '../lib/canvas-geometry';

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
