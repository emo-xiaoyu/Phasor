import type { Transition, Variants } from 'motion/react';

/**
 * Phasor Porcelain Silk Motion System (Crisp & Taut Tier).
 * High-damping, zero-wobble springs and GPU-only opacity/transform curves
 * tuned for high-frequency engineering workflows.
 */

export const SILK_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];
export const SILK_EXIT_EASE: [number, number, number, number] = [0.32, 0, 0.67, 0];

/** Snappy tactile spring for sliding pills, segmented controls, and active row highlights. */
export const silkSnappySpring: Transition = {
  type: 'spring',
  stiffness: 520,
  damping: 38,
  mass: 0.72
};

/** Spatial rail spring for side panels, split panes, and drawers without overshoot. */
export const silkPanelSpring: Transition = {
  type: 'spring',
  stiffness: 410,
  damping: 38,
  mass: 0.82
};

/** Crisp spring for modal dialogs, command palettes, context menus, and popovers. */
export const silkModalSpring: Transition = {
  type: 'spring',
  stiffness: 480,
  damping: 36,
  mass: 0.75
};

/** Softly damped spring for FLIP card reordering and ambient layout settling. */
export const silkGentleSpring: Transition = {
  type: 'spring',
  stiffness: 340,
  damping: 34,
  mass: 0.88
};

/** Crisp physical press feedback for interactive controls. */
export const silkTap = { scale: 0.972 };

/* Backwards-compatible aliases used across existing workbench components */
export const appleSpring: Transition = silkSnappySpring;
export const applePanelSpring: Transition = silkPanelSpring;
export const appleGentleSpring: Transition = silkGentleSpring;
export const appleTap = silkTap;

/** Threshold above which tree folders skip height animation to preserve instant responsiveness. */
export const FOLDER_COLLAPSE_MAX_ITEMS = 80;

function buildVariants(
  startState: Variants[string],
  activeState: Variants[string],
  exitState?: Variants[string]
): Variants {
  return {
    hidden: startState,
    initial: startState,
    visible: activeState,
    animate: activeState,
    ...(exitState ? { exit: exitState } : {})
  };
}

export const modalBackdropVariants: Variants = buildVariants(
  { opacity: 0 },
  { opacity: 1, transition: { duration: 0.15, ease: SILK_EASE } },
  { opacity: 0, transition: { duration: 0.12, ease: SILK_EXIT_EASE } }
);

export const modalPanelVariants: Variants = buildVariants(
  { opacity: 0, scale: 0.972, y: 6 },
  {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: silkModalSpring
  },
  {
    opacity: 0,
    scale: 0.982,
    y: 4,
    transition: { duration: 0.12, ease: SILK_EXIT_EASE }
  }
);

/** Anchored upward popover (composer menus, slash/mention popovers, status bar popovers). */
export const popoverUpVariants: Variants = buildVariants(
  { opacity: 0, scale: 0.96, y: 5 },
  {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: silkModalSpring
  },
  {
    opacity: 0,
    scale: 0.978,
    y: 3,
    transition: { duration: 0.11, ease: SILK_EXIT_EASE }
  }
);

/** Anchored downward popover / context menu. */
export const popoverDownVariants: Variants = buildVariants(
  { opacity: 0, scale: 0.96, y: -4 },
  {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: silkModalSpring
  },
  {
    opacity: 0,
    scale: 0.978,
    y: -2,
    transition: { duration: 0.11, ease: SILK_EXIT_EASE }
  }
);

/** Mobile bottom sheet / action drawer variants. */
export const sheetBottomVariants: Variants = buildVariants(
  { opacity: 0, y: 28 },
  {
    opacity: 1,
    y: 0,
    transition: silkPanelSpring
  },
  {
    opacity: 0,
    y: 22,
    transition: { duration: 0.13, ease: SILK_EXIT_EASE }
  }
);

/** Left slide-over drawer (e.g. mobile navigation sidebar). */
export const drawerLeftVariants: Variants = buildVariants(
  { x: '-100%', opacity: 0.92 },
  {
    x: 0,
    opacity: 1,
    transition: silkPanelSpring
  },
  {
    x: '-100%',
    opacity: 0.92,
    transition: { duration: 0.15, ease: SILK_EXIT_EASE }
  }
);

/** Right slide-over detail drawer (e.g. Board task inspector). */
export const drawerRightVariants: Variants = buildVariants(
  { x: 24, opacity: 0 },
  {
    x: 0,
    opacity: 1,
    transition: silkPanelSpring
  },
  {
    x: 18,
    opacity: 0,
    transition: { duration: 0.13, ease: SILK_EXIT_EASE }
  }
);

/**
 * Crisp zero-blur view cross-glide.
 * Avoids scale transforms so subpixel text rendering stays razor-sharp on high-DPI displays.
 */
export const viewTransitionVariants: Variants = buildVariants(
  { opacity: 0, y: 4 },
  {
    opacity: 1,
    y: 0,
    transition: { duration: 0.15, ease: SILK_EASE }
  },
  {
    opacity: 0,
    y: -2,
    transition: { duration: 0.09, ease: SILK_EXIT_EASE }
  }
);

/** Subtle session/task content switch transition inside ChatView. */
export const taskSwitchVariants: Variants = buildVariants(
  { opacity: 0, y: 3 },
  {
    opacity: 1,
    y: 0,
    transition: { duration: 0.14, ease: SILK_EASE }
  }
);
