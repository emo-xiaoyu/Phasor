import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  BrowserWindow: class {},
  screen: {
    getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }),
    getAllDisplays: () => [],
    on: () => {},
    removeListener: () => {}
  }
}));

import { computeMiniHudBounds } from '../mini-hud-window';

describe('computeMiniHudBounds', () => {
  const workArea = { x: 0, y: 0, width: 1920, height: 1040 };

  it('docks cleanly on the right edge centered at offset', () => {
    const b = computeMiniHudBounds(workArea, 'right', 50);
    expect(b.width).toBe(640);
    expect(b.height).toBe(660);
    expect(b.x).toBe(1920 - 640);
    expect(b.y).toBe(Math.round(1040 * 0.5 - 660 / 2));
  });

  it('clamps bounds safely inside workArea on extreme offsets', () => {
    const topRight = computeMiniHudBounds(workArea, 'right', 0);
    expect(topRight.y).toBe(0);
    const bottomRight = computeMiniHudBounds(workArea, 'right', 100);
    expect(bottomRight.y + bottomRight.height).toBe(1040);
  });

  it('respects secondary monitor non-zero workArea origins on top/bottom edges', () => {
    const secondMonitor = { x: 1920, y: 40, width: 1440, height: 860 };
    const topDock = computeMiniHudBounds(secondMonitor, 'top', 50);
    expect(topDock.y).toBe(40);
    expect(topDock.x).toBe(1920 + Math.round(1440 * 0.5 - 820 / 2));
    const bottomDock = computeMiniHudBounds(secondMonitor, 'bottom', 50);
    expect(bottomDock.y).toBe(40 + 860 - 620);
  });
});
