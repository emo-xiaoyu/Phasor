import type { MiniHudSettings } from '@phasor/protocol';
import {
  ArrowUpRight,
  CheckCircle2,
  GitMerge,
  MessageCircle,
  Send,
  ShieldAlert,
  X,
  XCircle
} from 'lucide-react';
import { useState } from 'react';
import { useI18n } from '../../i18n';
import { LivingAgentBot } from './LivingAgentBot';
import { getLivingBotSpec, resolveMiniHudSkinTokens } from './living-bot-meta';

export interface HudActivityBubble {
  id: string;
  taskId: string;
  agentId: string;
  phase: 'running' | 'thinking' | 'approval' | 'completed' | 'failed' | 'delegation' | 'chatroom';
  taskTitle: string;
  detailText: string;
  durationSec?: number | null;
  additions?: number;
  deletions?: number;
  subTopicMergeTaskId?: string | null;
  roomId?: string | null;
  updatedAt: number;
}

export interface MiniHudActivityToastsProps {
  bubbles: HudActivityBubble[];
  settings: MiniHudSettings;
  dark: boolean;
  onOpenTask: (taskId: string, bubbleId: string) => void;
  onOpenRoom?: (roomId: string, bubbleId: string) => void;
  onMergeSubTopic?: (subTaskId: string, bubbleId: string) => Promise<void>;
  onDismiss: (bubbleId: string) => void;
  onHoverChange?: (hovering: boolean) => void;
}

export function MiniHudActivityToasts({
  bubbles,
  settings,
  dark,
  onOpenTask,
  onOpenRoom,
  onMergeSubTopic,
  onDismiss,
  onHoverChange
}: MiniHudActivityToastsProps) {
  const { t } = useI18n();
  const [mergingId, setMergingId] = useState<string | null>(null);
  const [mergedIds, setMergedIds] = useState<Record<string, boolean>>({});
  const skinTokens = resolveMiniHudSkinTokens(settings.skin, dark);
  const alabaster = skinTokens.alabaster;

  if (bubbles.length === 0) return null;

  return (
    <div
      data-hud-interactive="true"
      onMouseEnter={() => onHoverChange?.(true)}
      onMouseLeave={() => onHoverChange?.(false)}
      className="flex w-[268px] flex-col gap-2"
    >
      {bubbles.slice(0, 2).map((bubble) => {
        const spec = getLivingBotSpec(bubble.agentId);
        const isDone = bubble.phase === 'completed';
        const isFail = bubble.phase === 'failed';
        const isApproval = bubble.phase === 'approval';
        const isChatroom = bubble.phase === 'chatroom';
        const isDelegation = bubble.phase === 'delegation';

        const botMood = isDone
          ? 'done'
          : isFail
            ? 'error'
            : isApproval
              ? 'approval'
              : bubble.phase === 'thinking'
                ? 'thinking'
                : 'working';

        const lightSurface = alabaster
          ? 'bg-[#FFFDF9]/97 text-[#1F1D1A]'
          : 'bg-white/97 text-slate-900';

        const cardCls = dark
          ? isDone
            ? 'border-emerald-400/35 bg-[#121824]/96 text-slate-100 shadow-[0_14px_34px_rgba(0,0,0,0.5)]'
            : isFail
              ? 'border-rose-400/35 bg-[#19131D]/96 text-slate-100 shadow-[0_14px_34px_rgba(0,0,0,0.5)]'
              : isApproval
                ? 'border-amber-400/40 bg-[#19161D]/96 text-slate-100 shadow-[0_14px_34px_rgba(0,0,0,0.5)]'
                : isChatroom
                  ? 'border-indigo-400/35 bg-[#131626]/96 text-slate-100 shadow-[0_14px_34px_rgba(0,0,0,0.5)]'
                  : 'border-sky-400/30 bg-[#121622]/95 text-slate-100 shadow-[0_14px_34px_rgba(0,0,0,0.48)]'
          : isDone
            ? `border-emerald-200/95 ${lightSurface} shadow-[0_12px_32px_rgba(16,185,129,0.13)]`
            : isFail
              ? `border-rose-200/95 ${lightSurface} shadow-[0_12px_32px_rgba(244,63,94,0.12)]`
              : isApproval
                ? `border-amber-200/95 ${lightSurface} shadow-[0_12px_32px_rgba(245,158,11,0.13)]`
                : isChatroom
                  ? `border-indigo-200/95 ${lightSurface} shadow-[0_12px_32px_rgba(99,102,241,0.12)]`
                  : alabaster
                    ? `border-[#E5DEC9] ${lightSurface} shadow-[0_12px_30px_rgba(44,34,24,0.11)]`
                    : `border-sky-200/90 ${lightSurface} shadow-[0_12px_30px_rgba(15,23,42,0.12)]`;

        const muted = skinTokens.mutedCls;
        const statusText = isDone
          ? t.miniHud.toastCompleted
          : isFail
            ? t.miniHud.toastFailed
            : isApproval
              ? t.miniHud.toastApproval
              : isChatroom
                ? t.miniHud.toastChatroom
                : isDelegation
                  ? t.miniHud.toastDelegation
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
              : isChatroom
                ? dark
                  ? 'bg-indigo-500/18 text-indigo-200 border-indigo-400/30'
                  : 'bg-indigo-50 text-indigo-700 border-indigo-200/90'
                : skinTokens.accentBtnCls;

        const handleBubbleClick = () => {
          if (isChatroom && bubble.roomId && onOpenRoom) {
            onOpenRoom(bubble.roomId, bubble.id);
            return;
          }
          onOpenTask(bubble.taskId, bubble.id);
        };

        return (
          <div
            key={bubble.id}
            role="button"
            tabIndex={0}
            onClick={handleBubbleClick}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleBubbleClick();
              }
            }}
            className={`phb-toast-spring group relative cursor-pointer overflow-hidden rounded-2xl border px-3 py-2.5 backdrop-blur-2xl transition-all duration-200 hover:-translate-y-0.5 ${cardCls}`}
          >
            {(bubble.phase === 'running' || bubble.phase === 'thinking') && (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] overflow-hidden bg-current/[0.06]">
                <div
                  className="phb-toast-progress h-full w-2/5 rounded-full"
                  style={{
                    background: `linear-gradient(90deg, transparent, ${spec.accent}, transparent)`
                  }}
                />
              </div>
            )}
            <div className="flex items-start gap-2.5">
              <div className="mt-0.5 shrink-0">
                <LivingAgentBot
                  agentId={bubble.agentId}
                  mood={botMood}
                  artStyle={settings.artStyle}
                  dark={dark}
                  alabaster={alabaster}
                  size={28}
                  animOverride={isChatroom ? 'phb-collab-speak' : undefined}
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
                  ) : isChatroom ? (
                    <MessageCircle className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
                  ) : isDelegation ? (
                    <Send className="h-3 w-3 shrink-0 text-sky-500" />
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
                  {((bubble.additions ?? 0) > 0 || (bubble.deletions ?? 0) > 0) && (
                    <span className="shrink-0 font-mono text-[10px] font-semibold">
                      {(bubble.additions ?? 0) > 0 && (
                        <span className="text-emerald-600 dark:text-emerald-400">
                          +{bubble.additions}
                        </span>
                      )}
                      {(bubble.deletions ?? 0) > 0 && (
                        <span className="ml-0.5 text-rose-600 dark:text-rose-400">
                          -{bubble.deletions}
                        </span>
                      )}
                    </span>
                  )}
                </div>

                <div
                  className={`mt-0.5 truncate text-[11px] font-medium ${dark ? 'text-slate-200' : 'text-slate-700'}`}
                >
                  {bubble.taskTitle}
                </div>

                {bubble.detailText && (
                  <p className={`mt-0.5 line-clamp-2 text-[11px] leading-snug ${muted}`}>
                    {bubble.detailText}
                  </p>
                )}

                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <span
                    className={`inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-[10.5px] font-medium transition group-hover:brightness-95 ${ctaCls}`}
                  >
                    <span>
                      {isChatroom
                        ? t.miniHud.toastEnterChatroom
                        : isDone || isFail
                          ? t.miniHud.toastClickToView
                          : isApproval
                            ? t.miniHud.toastClickToReview
                            : t.miniHud.toastClickToWatch}
                    </span>
                    <ArrowUpRight className="h-3 w-3" />
                  </span>

                  {bubble.subTopicMergeTaskId && onMergeSubTopic && (
                    <button
                      type="button"
                      disabled={mergingId === bubble.id || Boolean(mergedIds[bubble.id])}
                      onClick={(e) => {
                        e.stopPropagation();
                        setMergingId(bubble.id);
                        void onMergeSubTopic(bubble.subTopicMergeTaskId!, bubble.id)
                          .then(() => {
                            setMergedIds((prev) => ({ ...prev, [bubble.id]: true }));
                          })
                          .finally(() => setMergingId(null));
                      }}
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-medium transition ${
                        dark
                          ? 'border-emerald-400/35 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                      }`}
                    >
                      <GitMerge className="h-2.5 w-2.5" />
                      <span>
                        {mergedIds[bubble.id]
                          ? t.miniHud.subTopicMerged
                          : t.miniHud.mergeSubTopicBtn}
                      </span>
                    </button>
                  )}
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
