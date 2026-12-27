import { AnimatePresence, motion } from 'motion/react';
import type { ReactNode } from 'react';
import { SILK_EASE, SILK_EXIT_EASE } from '../../lib/motion';

export interface SmoothCollapseProps {
  /** Whether the collapsible content is expanded. */
  open: boolean;
  /** Child content rendered inside the animated height wrapper. */
  children?: ReactNode;
  /** Optional className applied to the inner content wrapper. */
  className?: string;
  /** Optional className applied to the outer clipping container. */
  outerClassName?: string;
  /** Skip height interpolation for large trees (> threshold) while keeping identical DOM structure. */
  instant?: boolean;
  /** Duration in seconds for expand transition (defaults to 0.18s crisp silk curve). */
  duration?: number;
}

/**
 * Reusable Porcelain Silk height & opacity accordion primitive.
 * Animates 0 -> auto cleanly on mount/toggle while suppressing initial mount animation.
 */
export function SmoothCollapse({
  open,
  children,
  className,
  outerClassName,
  instant = false,
  duration = 0.18
}: SmoothCollapseProps) {
  if (instant) {
    if (!open) return null;
    return <div className={className}>{children}</div>;
  }

  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          initial={{ height: 0, opacity: 0, overflow: 'hidden' }}
          animate={{
            height: 'auto',
            opacity: 1,
            transition: {
              height: { duration, ease: SILK_EASE },
              opacity: { duration: Math.max(0.12, duration - 0.03), ease: SILK_EASE }
            },
            transitionEnd: { overflow: 'visible' }
          }}
          exit={{
            height: 0,
            opacity: 0,
            overflow: 'hidden',
            transition: {
              height: { duration: Math.max(0.12, duration - 0.05), ease: SILK_EXIT_EASE },
              opacity: { duration: 0.1, ease: SILK_EXIT_EASE }
            }
          }}
          className={outerClassName}
        >
          <div className={className}>{children}</div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
