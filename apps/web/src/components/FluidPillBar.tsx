import { motion } from 'motion/react';
import { type ReactNode, useId } from 'react';
import { appleSpring, appleTap } from '../lib/motion';

export interface FluidPillOption<T extends string> {
  id: T;
  label: ReactNode;
  badge?: ReactNode;
  title?: string;
}

export function FluidPillBar<T extends string>({
  options,
  value,
  onChange,
  wrap = false,
  variant = 'subtle',
  groupId,
  className = '',
  buttonClassName = ''
}: {
  options: Array<FluidPillOption<T>>;
  value: T;
  onChange: (id: T) => void;
  wrap?: boolean;
  variant?: 'header' | 'subtle' | 'cards';
  groupId?: string;
  className?: string;
  buttonClassName?: string;
}) {
  const reactId = useId();
  const pillLayoutId = `phasor-pill-${groupId ?? reactId}`;

  const containerChrome =
    variant === 'header'
      ? 'rounded-xl bg-[var(--surface-subtle)]/90 p-1 backdrop-blur-xl ring-[0.5px] ring-[var(--border-subtle)] shadow-[inset_0_0.5px_1px_rgba(31,29,26,0.05)]'
      : variant === 'cards'
        ? 'rounded-2xl bg-[var(--surface-subtle)]/90 p-1.5 backdrop-blur-xl ring-[0.5px] ring-[var(--border-subtle)] shadow-[inset_0_0.5px_1px_rgba(31,29,26,0.05)]'
        : 'rounded-xl bg-[var(--surface-subtle)]/85 p-1 ring-[0.5px] ring-[var(--border-subtle)] shadow-[inset_0_0.5px_1px_rgba(31,29,26,0.04)]';

  const indicatorChrome =
    variant === 'cards'
      ? 'rounded-xl bg-[var(--surface-card)] shadow-[0_1px_3px_rgba(31,29,26,0.07),0_4px_12px_rgba(31,29,26,0.04),inset_0_0.5px_0_rgba(255,255,255,0.9)] ring-[0.5px] ring-[var(--border-subtle)]'
      : 'rounded-[9px] bg-[var(--surface-card)] shadow-[0_1px_3px_rgba(31,29,26,0.07),0_4px_12px_rgba(31,29,26,0.035),inset_0_0.5px_0_rgba(255,255,255,0.9)] ring-[0.5px] ring-[var(--border-subtle)]';

  return (
    <div
      className={`relative ${wrap ? 'flex flex-wrap items-center gap-1.5' : 'inline-flex items-center gap-1'} ${containerChrome} ${className}`}
    >
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <motion.button
            key={opt.id}
            type="button"
            title={opt.title}
            whileTap={appleTap}
            onClick={() => onChange(opt.id)}
            className={`relative z-10 inline-flex items-center gap-1.5 rounded-[9px] px-3 py-1.5 text-xs font-medium transition-colors duration-150 ${
              active ? 'text-slate-950' : 'text-slate-500 hover:text-slate-900'
            } ${buttonClassName}`}
          >
            {active && (
              <motion.span
                layoutId={pillLayoutId}
                transition={appleSpring}
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 -z-10 ${indicatorChrome}`}
              />
            )}
            {opt.label}
            {opt.badge}
          </motion.button>
        );
      })}
    </div>
  );
}
