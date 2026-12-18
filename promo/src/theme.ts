export const FONT_SANS =
  '"PingFang SC", "Microsoft YaHei UI", "SF Pro Display", "Segoe UI", system-ui, sans-serif';
export const FONT_MONO =
  '"Cascadia Code", "JetBrains Mono", Consolas, monospace';

export const COLORS = {
  bg: "#04060C",
  porcelain: "#F5F6F8",
  surface: "#FFFFFF",
  ink: "#0F172A",
  muted: "#64748B",
  emerald: "#10B981",
  emeraldGlow: "#34D399",
  cyan: "#0EA5E9",
  cyanGlow: "#38BDF8",
  indigo: "#6366F1",
  indigoGlow: "#818CF8",
  amber: "#FBBF24",
  red: "#EF4444",
  redGlow: "#F87171",
};

export const SPRING_SNAPPY = { damping: 16, stiffness: 180, mass: 0.8 };
export const SPRING_LUXURY = { damping: 20, stiffness: 110, mass: 1.0 };

export const clamp = (v: number, lo = 0, hi = 1) =>
  Math.max(lo, Math.min(hi, v));

export const easeOutQuint = (x: number) => 1 - Math.pow(1 - clamp(x), 5);

export const easeInOutCubic = (x: number) => {
  const t = clamp(x);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};
