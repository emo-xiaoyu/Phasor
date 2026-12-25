import type { MiniHudSettings } from '@phasor/protocol';
import { ArrowUpRight, CheckCircle2, ShieldAlert, X, XCircle } from 'lucide-react';
import { useI18n } from '../../i18n';
import { LivingAgentBot } from './LivingAgentBot';
import { getLivingBotSpec } from './living-bot-meta';

export interface HudActivityBubble {
  id: string;
  taskId: string;
  agentId: string;
  phase: 'running' | 'thinking' | 'approval' | 'completed' | 'failed';
  taskTitle: string;
  detailText: string;
  durationSec?: number | null;
  updatedAt: number;
}

export interface MiniHudActivityToastsProps {
  bubbles: HudActivityBubble[];
  settings: MiniHudSettings;
  dark: boolean;
  onOpenTask: (taskId: string, bubbleId: string) => void;
  onDismiss: (bubbleId: string) => void;
  onHoverChange?: (hovering: boolean) => void;
}

export function MiniHudActivityToasts({
  bubbles,
  settings,
  dark,
  onOpenTask,
  onDismiss,
  onHoverChange
}: MiniHudActivityToastsProps) {
  const { t } = useI18n();
  if (bubbles.length === 0) return null;

  return (
    <div
      data-hud-interactive="true"
      onMouseEnter={() => onHoverChange?.(true)}
      onMouseLeave={() => onHoverChange?.(false)}
      className="flex w-[264px] flex-col gap-2"
    >
      {bubbles.slice(0, 2).map((bubble) => {
        const spec = getLivingBotSpec(bubble.agentId);
        const botMood =
          bubble.phase === 'completed'
            ? 'done'
            : bubble.phase === 'failed'
              ? 'error'
              : bubble.phase === 'approval'
                ? 'approval'
                : bubble.phase === 'thinking'
                  ? 'thinking'
                  : 'working';

        const isDone = bubble.phase === 'completed';
        const isFail = bubble.phase === 'failed';
        const isApproval = bubble.phase === 'approval';

        const cardCls = dark
          ? isDone
            ? 'border-emerald-400/35 bg-[#121824]/96 text-slate-100 shadow-[0_14px_34px_rgba(0,0,0,0.5)]'
            : isFail
              ? 'border-rose-400/35 bg-[#19131D]/96 text-slate-100 shadow-[0_14px_34px_rgba(0,0,0,0.5)]'
              : isApproval
                ? 'border-amber-400/40 bg-[#19161D]/96 text-slate-100 shadow-[0_14px_34px_rgba(0,0,0,0.5)]'
                : 'border-sky-400/30 bg-[#121622]/95 text-slate-100 shadow-[0_14px_34px_rgba(0,0,0,0.48)]'
          : isDone
            ? 'border-emerald-200/95 bg-white/97 text-slate-900 shadow-[0_12px_32px_rgba(16,185,129,0.14)]'
            : isFail
              ? 'border-rose-200/95 bg-white/97 text-slate-900 shadow-[0_12px_32px_rgba(244,63,94,0.13)]'
              : isApproval
                ? 'border-amber-200/95 bg-white/97 text-slate-900 shadow-[0_12px_32px_rgba(245,158,11,0.14)]'
                : 'border-sky-200/90 bg-white/96 text-slate-900 shadow-[0_12px_30px_rgba(15,23,42,0.12)]';

        const muted = dark ? 'text-slate-400' : 'text-slate-500';
        const statusText = isDone
          ? t.miniHud.toastCompleted
          : isFail
            ? t.miniHud.toastFailed
            : isApproval
              ? t.miniHud.toastApproval
              : bubble.phase === 'thinking'
                ? t.miniHud.toastThinking
                : t.miniHud.toastRunning;

        const ctaCls = isDone
          ? dark
            ? 'bg-emerald-500/18 text-emerald-200 border-emerald-400/30'
            : 'bg-emerald-50 text-emerald-700 border-emerald-200/90'
          : isFail
            ? dark
              ? 'bg-rose-500/18 text-rose-200 border-rose-400/30'
              : 'bg-rose-50 text-rose-700 border-rose-200/90'
            : isApproval
              ? dark
                ? 'bg-amber-500/18 text-amber-200 border-amber-400/30'
                : 'bg-amber-50 text-amber-700 border-amber-200/90'
              : dark
                ? 'bg-sky-500/16 text-sky-200 border-sky-400/30'
                : 'bg-sky-50 text-sky-700 border-sky-200/90';

        return (
          <div
            key={bubble.id}
            role="button"
            tabIndex={0}
            onClick={() => onOpenTask(bubble.taskId, bubble.id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onOpenTask(bubble.taskId, bubble.id);
              }
            }}
            className={`group relative cursor-pointer rounded-2xl border px-3 py-2.5 backdrop-blur-2xl transition-all duration-200 hover:-translate-y-0.5 ${cardCls}`}
          >
            <div className="flex items-start gap-2.5">
              <div className="mt-0.5 shrink-0">
                <LivingAgentBot
                  agentId={bubble.agentId}
                  mood={botMood}
                  artStyle={settings.artStyle}
                  dark={dark}
                  size={28}
                  deepseekPersona={settings.deepseekPersona}
                  accentColor={spec.accent}
                />
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 pr-4">
                  {isDone ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                  ) : isFail ? (
                    <XCircle className="h-3.5 w-3.5 shrink-0 text-rose-500" />
                  ) : isApproval ? (
                    <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                  ) : (
                    <span className="h-2 w-2 shrink-0 rounded-full bg-sky-500 animate-pulse" />
                  )}
                  <span className="truncate text-xs font-semibold">
                    {spec.name} · {statusText}
                  </span>
                  {typeof bubble.durationSec === 'number' && bubble.durationSec > 0 && (
                    <span className={`shrink-0 font-mono text-[10px] ${muted}`}>
                      {bubble.durationSec}s
                    </span>
                  )}
                </div>

                <div className={`mt-0.5 truncate text-[11px] font-medium ${dark ? 'text-slate-200' : 'text-slate-700'}`}>
                  {bubble.taskTitle}
                </div>

                {bubble.detailText && (
                  <p className={`mt-0.5 line-clamp-2 text-[11px] leading-snug ${muted}`}>
                    {bubble.detailText}
                  </p>
                )}

                <div className="mt-1.5 flex items-center justify-between">
                  <span
                    className={`inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-[10.5px] font-medium transition group-hover:brightness-95 ${ctaCls}`}
                  >
                    <span>
                      {isDone || isFail
                        ? t.miniHud.toastClickToView
                        : isApproval
                          ? t.miniHud.toastClickToReview
                          : t.miniHud.toastClickToWatch}
                    </span>
                    <ArrowUpRight className="h-3 w-3" />
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDismiss(bubble.id);
              }}
              aria-label="Dismiss"
              className={`absolute top-2 right-2 rounded-md p-0.5 opacity-60 transition hover:opacity-100 ${
                dark ? 'text-slate-400 hover:bg-white/10' : 'text-slate-400 hover:bg-slate-100'
              }`}
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
