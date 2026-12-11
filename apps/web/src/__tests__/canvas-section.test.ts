import { describe, expect, it } from 'vitest';
import { getContainedTaskIdsInSection } from '../lib/canvas-geometry';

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
