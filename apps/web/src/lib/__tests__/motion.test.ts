import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SmoothCollapse } from '../../components/ui/SmoothCollapse';
import {
  appleGentleSpring,
  applePanelSpring,
  appleSpring,
  appleTap,
  drawerLeftVariants,
  drawerRightVariants,
  FOLDER_COLLAPSE_MAX_ITEMS,
  modalBackdropVariants,
  modalPanelVariants,
  popoverDownVariants,
  popoverUpVariants,
  SILK_EASE,
  SILK_EXIT_EASE,
  sheetBottomVariants,
  silkGentleSpring,
  silkModalSpring,
  silkPanelSpring,
  silkSnappySpring,
  silkTap,
  taskSwitchVariants,
  viewTransitionVariants
} from '../motion';

describe('Porcelain Silk Motion System primitives', () => {
  it('defines high-damping zero-wobble springs in the Crisp & Taut tier', () => {
    for (const spring of [silkSnappySpring, silkPanelSpring, silkModalSpring, silkGentleSpring]) {
      expect(spring).toMatchObject({ type: 'spring' });
      const s = spring as { stiffness: number; damping: number; mass: number };
      expect(s.stiffness).toBeGreaterThanOrEqual(300);
      expect(s.damping).toBeGreaterThanOrEqual(30);
      // Critical damping ratio zeta = c / (2 * sqrt(k * m)) >= 0.85 ensures crisp, non-bouncy settle
      const criticalRatio = s.damping / (2 * Math.sqrt(s.stiffness * s.mass));
      expect(criticalRatio).toBeGreaterThanOrEqual(0.85);
    }

    expect(SILK_EASE).toHaveLength(4);
    expect(SILK_EXIT_EASE).toHaveLength(4);
    expect(silkTap.scale).toBeGreaterThan(0.95);
    expect(silkTap.scale).toBeLessThan(1);
    expect(FOLDER_COLLAPSE_MAX_ITEMS).toBe(80);
  });

  it('preserves backwards-compatible spring and tap aliases', () => {
    expect(appleSpring).toBe(silkSnappySpring);
    expect(applePanelSpring).toBe(silkPanelSpring);
    expect(appleGentleSpring).toBe(silkGentleSpring);
    expect(appleTap).toBe(silkTap);
  });

  it('exposes GPU-only variants without expensive filter blur or view scale blur', () => {
    const exitCapableVariants = [
      modalBackdropVariants,
      modalPanelVariants,
      popoverUpVariants,
      popoverDownVariants,
      sheetBottomVariants,
      drawerLeftVariants,
      drawerRightVariants,
      viewTransitionVariants
    ];

    for (const variants of exitCapableVariants) {
      expect(variants.hidden).toBeDefined();
      expect(variants.initial).toBe(variants.hidden);
      expect(variants.visible).toBeDefined();
      expect(variants.animate).toBe(variants.visible);
      expect(variants.exit).toBeDefined();

      // Ensure zero software blur filter across all states
      for (const state of [variants.hidden, variants.visible, variants.exit]) {
        expect(state).not.toHaveProperty('filter');
      }
    }

    // Main view cross-glides and session switches must never scale text
    expect(viewTransitionVariants.initial).not.toHaveProperty('scale');
    expect(viewTransitionVariants.animate).not.toHaveProperty('scale');
    expect(viewTransitionVariants.exit).not.toHaveProperty('scale');
    expect(taskSwitchVariants.initial).not.toHaveProperty('scale');
    expect(taskSwitchVariants.animate).not.toHaveProperty('scale');
  });

  it('renders SmoothCollapse cleanly in animated and instant large-tree modes', () => {
    const openAnimated = renderToStaticMarkup(
      createElement(SmoothCollapse, { open: true, className: 'inner-pad' }, 'Folder Items')
    );
    expect(openAnimated).toContain('Folder Items');
    expect(openAnimated).toContain('overflow:visible');
    expect(openAnimated).not.toContain('overflow-hidden');
    expect(openAnimated).toContain('inner-pad');

    const closedAnimated = renderToStaticMarkup(
      createElement(SmoothCollapse, { open: false }, 'Hidden Items')
    );
    expect(closedAnimated).toBe('');

    const openInstant = renderToStaticMarkup(
      createElement(
        SmoothCollapse,
        { open: true, instant: true, className: 'instant-tree' },
        '80+ Items'
      )
    );
    expect(openInstant).toBe('<div class="instant-tree">80+ Items</div>');

    const closedInstant = renderToStaticMarkup(
      createElement(SmoothCollapse, { open: false, instant: true }, '80+ Items')
    );
    expect(closedInstant).toBe('');
  });
});
