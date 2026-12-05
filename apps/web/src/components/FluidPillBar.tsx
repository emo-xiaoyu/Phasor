import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { type ReactNode, useEffect, useRef } from 'react';
import { usePhasorStore } from '../store';

gsap.registerPlugin(useGSAP);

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
  className = '',
  buttonClassName = ''
}: {
  options: Array<FluidPillOption<T>>;
  value: T;
  onChange: (id: T) => void;
  wrap?: boolean;
  variant?: 'header' | 'subtle' | 'cards';
  className?: string;
  buttonClassName?: string;
}) {
  const laserIntensity = usePhasorStore((s) => s.settings.general.laserIntensity);
  const containerRef = useRef<HTMLDivElement>(null);
  const indicatorRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const didInitRef = useRef(false);

  const syncIndicator = (animate: boolean) => {
    const container = containerRef.current;
    const indicator = indicatorRef.current;
    const activeBtn = btnRefs.current[value];
    if (!container || !indicator || !activeBtn) return;

    const targetX = activeBtn.offsetLeft;
    const targetY = activeBtn.offsetTop;
    const targetW = activeBtn.offsetWidth;
    const targetH = activeBtn.offsetHeight;

    const reduceMotion =
      laserIntensity === 'off' ||
      (typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    if (!animate || reduceMotion) {
      gsap.set(indicator, {
        x: targetX,
        y: targetY,
        width: targetW,
        height: targetH,
        autoAlpha: 1
      });
    } else {
      gsap.to(indicator, {
        x: targetX,
        y: targetY,
        width: targetW,
        height: targetH,
        autoAlpha: 1,
        duration: 0.32,
        ease: 'expo.out',
        overwrite: 'auto'
      });
    }
  };

  useGSAP(
    () => {
      syncIndicator(didInitRef.current);
      didInitRef.current = true;
    },
    { dependencies: [value, options.length, wrap, laserIntensity], scope: containerRef }
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      syncIndicator(false);
    });
    observer.observe(container);
    return () => observer.disconnect();
  });

  const containerChrome =
    variant === 'header'
      ? 'rounded-xl border border-slate-200/80 bg-slate-100/80 p-1'
      : variant === 'cards'
        ? 'rounded-2xl border border-slate-200/90 bg-slate-100/75 p-1.5'
        : 'rounded-xl bg-slate-100 p-1';

  const indicatorChrome =
    variant === 'cards'
      ? 'rounded-xl bg-white shadow-xs ring-1 ring-slate-200/80'
      : 'rounded-lg bg-white shadow-[0_1px_3px_rgba(15,23,42,0.08)]';

  return (
    <div
      ref={containerRef}
      className={`relative ${wrap ? 'flex flex-wrap items-center gap-1.5' : 'inline-flex items-center gap-1'} ${containerChrome} ${className}`}
    >
      <div
        ref={indicatorRef}
        aria-hidden="true"
        className={`pointer-events-none absolute top-0 left-0 opacity-0 ${indicatorChrome}`}
      />
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <button
            key={opt.id}
            ref={(el) => {
              btnRefs.current[opt.id] = el;
            }}
            type="button"
            title={opt.title}
            onClick={() => onChange(opt.id)}
            className={`relative z-10 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              active ? 'text-slate-950' : 'text-slate-500 hover:text-slate-900'
            } ${buttonClassName}`}
          >
            {opt.label}
            {opt.badge}
          </button>
        );
      })}
    </div>
  );
}
