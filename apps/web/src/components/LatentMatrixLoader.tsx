import { FileSpreadsheet, Globe, Image as ImageIcon, PenTool } from 'lucide-react';
import type { ReactNode } from 'react';

export type LatentMediaKind = 'html' | 'svg' | 'excel' | 'image';

interface LatentThemeSpec {
  c1: string;
  c2: string;
  c3: string;
  badgeColor: string;
  badgeBg: string;
  tag: string;
  labelZh: string;
  labelEn: string;
  icon: ReactNode;
}

const LATENT_THEMES: Record<LatentMediaKind, LatentThemeSpec> = {
  html: {
    c1: '#0EA5E9',
    c2: '#6366F1',
    c3: '#22D3EE',
    badgeColor: '#0284C7',
    badgeBg: 'rgba(14, 165, 233, 0.12)',
    tag: 'HTML',
    labelZh: '构建交互页面…',
    labelEn: 'Building interactive page…',
    icon: <Globe className="h-3.5 w-3.5" />
  },
  svg: {
    c1: '#8B5CF6',
    c2: '#EC4899',
    c3: '#38BDF8',
    badgeColor: '#7C3AED',
    badgeBg: 'rgba(139, 92, 246, 0.12)',
    tag: 'SVG',
    labelZh: '合成矢量图形…',
    labelEn: 'Synthesizing vector graphic…',
    icon: <PenTool className="h-3.5 w-3.5" />
  },
  excel: {
    c1: '#10B981',
    c2: '#06B6D4',
    c3: '#34D399',
    badgeColor: '#047857',
    badgeBg: 'rgba(16, 185, 129, 0.12)',
    tag: 'EXCEL',
    labelZh: '编排表格数据…',
    labelEn: 'Parsing spreadsheet…',
    icon: <FileSpreadsheet className="h-3.5 w-3.5" />
  },
  image: {
    c1: '#F59E0B',
    c2: '#FB7185',
    c3: '#A855F7',
    badgeColor: '#B45309',
    badgeBg: 'rgba(245, 158, 11, 0.13)',
    tag: 'IMAGE',
    labelZh: '潜空间解码出图…',
    labelEn: 'Decoding image…',
    icon: <ImageIcon className="h-3.5 w-3.5" />
  }
};

const MATRIX_COORDS: ReadonlyArray<{ r: number; c: number; key: string }> = (() => {
  const out: Array<{ r: number; c: number; key: string }> = [];
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 6; c += 1) {
      out.push({ r, c, key: `${r}-${c}` });
    }
  }
  return out;
})();

export function LatentMatrixLoader({
  kind,
  label,
  subtitle,
  isZh = true,
  heightClass = 'h-[200px]',
  framed = false,
  className = ''
}: {
  kind: LatentMediaKind;
  label?: string;
  subtitle?: string | null;
  isZh?: boolean;
  heightClass?: string;
  framed?: boolean;
  className?: string;
}) {
  const theme = LATENT_THEMES[kind];
  const displayLabel = label ?? (isZh ? theme.labelZh : theme.labelEn);

  return (
    <div
      className={`relative w-full overflow-hidden bg-slate-50/95 p-2.5 ${heightClass} ${
        framed ? 'my-2 max-w-[440px] rounded-2xl border border-slate-200/90 shadow-2xs' : ''
      } ${className}`}
    >
      <div className="grid h-full w-full grid-cols-6 grid-rows-4 gap-1.5">
        {MATRIX_COORDS.map(({ r, c, key }) => {
          const delay = ((r + c) * 0.11).toFixed(2);
          const tone = (r + c) % 3 === 0 ? theme.c1 : (r + c) % 3 === 1 ? theme.c2 : theme.c3;
          return (
            <div
              key={key}
              className="phasor-latent-tile rounded-[6px]"
              style={{
                backgroundColor: `${tone}36`,
                border: `1px solid ${tone}42`,
                animationDelay: `${delay}s`
              }}
            />
          );
        })}
      </div>

      <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-3">
        <div className="inline-flex max-w-full flex-col items-center gap-0.5 rounded-2xl border border-slate-200/85 bg-white/92 px-3.5 py-2 shadow-sm backdrop-blur-md">
          <div className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-slate-700">
            <span style={{ color: theme.badgeColor }}>{theme.icon}</span>
            <span>{displayLabel}</span>
            <span
              className="rounded px-1.5 py-0.5 font-mono text-[9.5px] font-bold"
              style={{ backgroundColor: theme.badgeBg, color: theme.badgeColor }}
            >
              {theme.tag}
            </span>
          </div>
          {subtitle && (
            <span className="max-w-[260px] truncate font-mono text-[10px] text-slate-400">
              {subtitle}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

export function LatentRevealShock({ kind }: { kind: LatentMediaKind }) {
  const theme = LATENT_THEMES[kind];
  return (
    <span
      aria-hidden="true"
      className="phasor-latent-shock pointer-events-none absolute top-1/2 left-1/2 -mt-9 -ml-9 h-18 w-18 rounded-full border-2"
      style={{
        borderColor: theme.c1,
        boxShadow: `0 0 20px ${theme.c1}`
      }}
    />
  );
}
