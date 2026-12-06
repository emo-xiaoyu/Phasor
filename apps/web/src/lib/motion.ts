import type { Transition, Variants } from 'motion/react';

/**
 * Apple HIG-inspired interruptible spring presets.
 * Velocity is inherited automatically across mid-flight interruptions.
 */

/** Crisp tactile spring for segmented pills, buttons, and micro-interactions. */
export const appleSpring: Transition = {
  type: 'spring',
  stiffness: 440,
  damping: 35,
  mass: 0.8
};

/** Fluid morphing spring for panels, drawers, modals, Dynamic Island, and accordion cards. */
export const applePanelSpring: Transition = {
  type: 'spring',
  stiffness: 380,
  damping: 34,
  mass: 0.9
};

/** Gentle, damped spring for viewport focus, view cross-fades, and ambient transitions. */
export const appleGentleSpring: Transition = {
  type: 'spring',
  stiffness: 260,
  damping: 30,
  mass: 1
};

/** Subtle physical press feedback for tactile buttons. */
export const appleTap = { scale: 0.965 };

export const modalBackdropVariants: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: 0.18, ease: 'easeOut' } },
  exit: { opacity: 0, transition: { duration: 0.14, ease: 'easeIn' } }
};

export const modalPanelVariants: Variants = {
  hidden: { opacity: 0, scale: 0.96, y: 8, filter: 'blur(4px)' },
  visible: {
    opacity: 1,
    scale: 1,
    y: 0,
    filter: 'blur(0px)',
    transition: applePanelSpring
  },
  exit: {
    opacity: 0,
    scale: 0.97,
    y: 6,
    filter: 'blur(2px)',
    transition: { duration: 0.15, ease: 'easeIn' }
  }
};

export const viewTransitionVariants: Variants = {
  initial: { opacity: 0, scale: 0.992 },
  animate: {
    opacity: 1,
    scale: 1,
    transition: { duration: 0.2, ease: [0.22, 1, 0.36, 1] }
  },
  exit: {
    opacity: 0,
    scale: 0.995,
    transition: { duration: 0.12, ease: 'easeIn' }
  }
};
