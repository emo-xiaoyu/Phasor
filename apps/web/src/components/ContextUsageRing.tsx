import type { Run, Task, UnifiedProvider } from '@phasor/protocol';
import { useI18n } from '../i18n';

export interface ContextUsageSummary {
  usedTokens: number;
  windowTokens: number;
  percent: number;
  tier: 'green' | 'yellow' | 'red';
}

function parseWindowSpec(spec?: string | null): number | null {
  if (!spec) return null;
  const trimmed = spec.trim().toLowerCase();
  const match = trimmed.match(/^(\d+(?:\.\d+)?)\s*([km])?$/);
  if (!match) return null;
  const num = Number.parseFloat(match[1]);
  if (!Number.isFinite(num) || num <= 0) return null;
  if (match[2] === 'm') return Math.round(num * 1_000_000);
  if (match[2] === 'k') return Math.round(num * 1_000);
  return Math.round(num);
}

function inferModelWindow(modelId?: string | null): number {
  const raw = (modelId ?? '').trim().toLowerCase();
  if (!raw) return 200_000;
  const slash = raw.lastIndexOf('/');
  const id = slash >= 0 ? raw.slice(slash + 1) : raw;
  if (/gemini|glm-5\.[2-9]|glm-[6-9]|gpt-4\.1|hy4|deepseek-v4|kimi-k3|kimi-k2\.8/.test(id)) return 1_000_000;
  if (/minimax-m3/.test(id)) return 512_000;
  if (/doubao|kimi|qwen3|ark-code/.test(id)) return 256_000;
  if (/claude|sonnet|opus|haiku|glm-5|glm-4\.7|minimax|gpt-5|gpt-6|codex|hy3|o[134]/.test(id)) return 200_000;
  return 128_000;
}

export function formatContextTokens(n: number): string {
  if (n >= 1_000_000) {
    const val = n / 1_000_000;
    return `${val % 1 === 0 ? val.toFixed(0) : val.toFixed(1)}M`;
  }
  if (n >= 1_000) {
    const val = n / 1_000;
    return `${val >= 100 || val % 1 === 0 ? Math.round(val) : val.toFixed(1)}k`;
  }
  return String(n);
}

export function computeTaskContextUsage(
  task: Pick<Task, 'activeModel' | 'contextSummary'>,
  runs: Run[],
  providers?: UnifiedProvider[]
): ContextUsageSummary | null {
  let usedTokens = 0;
  let rawWindowTokens: number | null = null;
  let runModel: string | null = null;

  if (runs && runs.length > 0) {
    for (let i = runs.length - 1; i >= 0; i--) {
      const r = runs[i];
      if (r.id.startsWith('slash-') && r.contextUsedTokens === 0) {
        // Explicit /clear or /new reset boundary — context is clean (0%)
        return null;
      }
      const used =
        typeof r.contextUsedTokens === 'number' && r.contextUsedTokens > 0
          ? r.contextUsedTokens
          : (r.inputTokens ?? 0) + (r.outputTokens ?? 0);
      if (used > 0) {
        usedTokens = used;
        rawWindowTokens =
          typeof r.contextWindowSize === 'number' && r.contextWindowSize > 0
            ? r.contextWindowSize
            : null;
        runModel = r.model ?? null;
        break;
      }
    }
  }

  // Fallback to lightweight daemon-provided context summary when full run history is not yet hydrated
  if (usedTokens <= 0 && task.contextSummary && task.contextSummary.usedTokens > 0) {
    usedTokens = task.contextSummary.usedTokens;
    rawWindowTokens =
      typeof task.contextSummary.windowTokens === 'number' && task.contextSummary.windowTokens > 0
        ? task.contextSummary.windowTokens
        : null;
    runModel = task.contextSummary.model ?? null;
  }

  if (usedTokens <= 0) return null;

  const modelId = runModel ?? task.activeModel ?? null;
  const inferredWindow = inferModelWindow(modelId);
  const isNativeClaudeModel = Boolean(modelId && /(claude|sonnet|opus|haiku)/i.test(modelId));
  let windowTokens: number | null =
    rawWindowTokens !== null
      ? !isNativeClaudeModel &&
        (rawWindowTokens === 128_000 || rawWindowTokens === 200_000) &&
        inferredWindow > rawWindowTokens
        ? inferredWindow
        : rawWindowTokens
      : null;

  if (!windowTokens && modelId && providers && providers.length > 0) {
    for (const p of providers) {
      const matched = p.models.find((m) => m.id === modelId);
      if (matched?.contextWindow) {
        const parsed = parseWindowSpec(matched.contextWindow);
        if (parsed) {
          // Guard against stale '128k' default placeholders downgrading larger models (e.g. glm-5.4 -> 1M)
          windowTokens = parsed === 128_000 && inferredWindow > 128_000 ? inferredWindow : parsed;
          break;
        }
      }
    }
  }

  if (!windowTokens) {
    windowTokens = inferredWindow;
  }

  const percent = Math.min(100, Math.max(1, Math.round((usedTokens / windowTokens) * 100)));
  const tier: ContextUsageSummary['tier'] =
    percent >= 85 ? 'red' : percent >= 60 ? 'yellow' : 'green';

  return {
    usedTokens,
    windowTokens,
    percent,
    tier
  };
}

export function ContextUsageRing({
  usage,
  variant = 'sidebar',
  compact = false
}: {
  usage: ContextUsageSummary | null;
  variant?: 'sidebar' | 'composer';
  compact?: boolean;
}) {
  const { locale } = useI18n();
  const isZh = locale === 'zh';

  if (!usage) return null;

  const radius = 7;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - usage.percent / 100);

  const palette =
    usage.tier === 'red'
      ? {
          stroke: '#ef4444',
          track: '#fee2e2',
          text: 'text-rose-600',
          pill: 'border-rose-200/80 bg-rose-50/70 text-rose-700',
          statusLabel: isZh ? '占用偏高' : 'High'
        }
      : usage.tier === 'yellow'
        ? {
            stroke: '#f59e0b',
            track: '#fef3c7',
            text: 'text-amber-600',
            pill: 'border-amber-200/80 bg-amber-50/70 text-amber-700',
            statusLabel: isZh ? '偏紧张' : 'Tight'
          }
        : {
            stroke: '#10b981',
            track: '#d1fae5',
            text: 'text-emerald-600',
            pill: 'border-emerald-200/75 bg-emerald-50/60 text-emerald-700',
            statusLabel: isZh ? '充足' : 'Plenty'
          };

  const usedLabel = formatContextTokens(usage.usedTokens);
  const windowLabel = formatContextTokens(usage.windowTokens);
  const tooltip = isZh
    ? `上下文占用 ${usage.percent}%（${usedLabel} / ${windowLabel} tokens · ${palette.statusLabel}）`
    : `Context usage ${usage.percent}% (${usedLabel} / ${windowLabel} tokens · ${palette.statusLabel})`;

  if (variant === 'sidebar') {
    const barTextClass =
      usage.tier === 'red'
        ? 'text-rose-600'
        : usage.tier === 'yellow'
          ? 'text-amber-600'
          : 'text-slate-500';
    return (
      <span
        title={tooltip}
        className="inline-flex w-7 shrink-0 flex-col items-end gap-0.5 py-0.5"
      >
        <span className={`font-mono text-[9.5px] font-semibold leading-none tabular-nums ${barTextClass}`}>
          {usage.percent}%
        </span>
        <span className="h-[3px] w-full overflow-hidden rounded-full bg-slate-200/80">
          <span
            className="block h-full rounded-full transition-all duration-200"
            style={{ width: `${usage.percent}%`, backgroundColor: palette.stroke }}
          />
        </span>
      </span>
    );
  }

  return (
    <span
      title={tooltip}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10.5px] font-medium ${palette.pill}`}
    >
      <svg viewBox="0 0 18 18" className="h-3.5 w-3.5 shrink-0 -rotate-90" aria-hidden="true">
        <circle
          cx="9"
          cy="9"
          r={radius}
          fill="none"
          stroke={palette.track}
          strokeWidth="2.4"
        />
        <circle
          cx="9"
          cy="9"
          r={radius}
          fill="none"
          stroke={palette.stroke}
          strokeWidth="2.4"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          strokeLinecap="round"
        />
      </svg>
      <span className="whitespace-nowrap font-mono text-[10px]">
        {compact ? `${usedLabel}/${windowLabel} · ${usage.percent}%` : `${usedLabel} / ${windowLabel} · ${usage.percent}%`}
      </span>
    </span>
  );
}
